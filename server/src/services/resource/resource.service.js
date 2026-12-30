"use strict";

const fs = require("fs");
const path = require("path");
const axios = require("axios");
const config = require("../../config");
const logger = require("../../lib/logger");
const { AssetFetchError } = require("../../lib/errors");
const pexelsProvider = require("./providers/pexels.provider");
const pixabayProvider = require("./providers/pixabay.provider");
const unsplashProvider = require("./providers/unsplash.provider");
const wikimediaProvider = require("./providers/wikimedia.provider");
const { EntityCacheService } = require("../entity/entity-cache.service");
const aiGeneration = require("../image-gen/ai-generation.service"); // NEW: AI generation
const { rankCandidates, bestScore, WEAK_THRESHOLD } = require("../director/relevance");
const { buildTextCardAsset, genericQueriesFor, reviewScenes } = require("../director/scene-director");
const { visionReview } = require("../director/vision-check");
const { matchReview } = require("../director/match-score");
const { planShotEffects } = require("../editing/shot-effects");
const { planCitedQuotes, buildCitedQuoteAsset } = require("../quotes/quote-detector");
const { planIntentCards, buildIntentCardAsset } = require("../profile/profile-strategy");
const { addShotVisuals } = require("../shots/shot-visuals");
const { addSourceShots } = require("../sources/source-shots");
const { createWikipediaService } = require("../sources/wikipedia.service");
const { createWebSearch } = require("../sources/web-search");

/**
 * Resource Manager — Asset Router
 *
 * Task 2 upgrade: reads scene.visualContract and routes each scene to
 * one of three asset strategies:
 *
 *   PRIMITIVE  — stat_card, quote_card, timeline_card, comparison_chart
 *                No download. Returns a marker object.
 *                video.service renders this as a graphic (Task 3).
 *
 *   IMAGE_PAN  — fetches a STILL IMAGE from stock providers.
 *                Marked for Ken Burns effect in video.service (Task 4).
 *                Used for historical/image_pan primitive scenes.
 *
 *   STOCK      — existing behaviour. Tries video providers first,
 *                falls back through image providers.
 *
 * The video compiler reads asset.type to decide rendering strategy:
 *   'primitive' → render graphic (Task 3)
 *   'image'     → Ken Burns or static (Task 4)
 *   'video'     → trim/loop stock clip (existing)
 *
 * ── Graceful degradation (no-throw candidate fetchers) ──────────────────────
 *
 * fetchStandardImageCandidates, fetchHistoricalImageCandidates, and
 * fetchAssetCandidates / fetchImageCandidates NEVER throw when providers
 * return no results or are unreachable (DNS failure, rate limit, outage,
 * etc). Every provider in these chains catches its own error and falls
 * through to the next provider. If ALL providers in a chain fail, the
 * function returns an empty array [] rather than throwing.
 *
 * This means every call site that consumes these functions' return value
 * MUST check candidates.length === 0 before calling pickUnusedCandidate(),
 * since pickUnusedCandidate() on an empty array returns undefined, which
 * would otherwise crash a few lines later on `chosen.provider`.
 *
 * When a candidate list comes back empty, the calling code falls back to
 * a `quote_card` primitive placeholder so that ONE scene's failed image
 * search degrades that single scene only — it never kills the rest of
 * the job. This was the root cause of a production incident where an
 * Unsplash DNS failure (ENOTFOUND api.unsplash.com) on scene 2/131 threw
 * all the way up through fetchSceneAssets → fetchAllSceneAssets →
 * runPipeline and aborted a job where 131/131 TTS scenes had already
 * completed successfully.
 */

const CANDIDATE_POOL_SIZE = 8;

// Primitives that never need a stock asset download
const GRAPHIC_PRIMITIVES = [
  "stat_card",
  "comparison_chart",
  "quote_card",
  "timeline_card",
];

// ─── Niche Detection & Query Enhancement ──────────────────────────────────────

/**
 * TWO-PASS FALLBACK CHAIN: Try primary keywords, then fallback keywords.
 * 
 * This implements REQ-5 from the two-pass specification:
 * - TRY 1: Primary keywords → full provider chain
 * - TRY 2: Fallback keywords → full provider chain (if primary fails)
 * - TRY 3: Generic fallback (if both fail)
 * 
 * @param {Object} scene - Scene with visualContract
 * @param {Object} log - Logger instance
 * @returns {Promise<Array>} - Asset candidates (may be empty)
 */
async function fetchCandidatesWithFallbackKeywords(scene, log) {
  const contract = scene.visualContract;
  
  // Extract primary and fallback keywords
  const primaryKeywords = contract?.assetFallback?.searchKeywords || scene.visualPrompt;
  const fallbackKeywords = contract?.assetFallback?.searchKeywordsFallback;
  
  const hasFallback = fallbackKeywords && fallbackKeywords !== primaryKeywords;
  
  log.info({ 
    primaryKeywords, 
    fallbackKeywords: hasFallback ? fallbackKeywords : '(none)',
    hasFallbackKeywords: hasFallback 
  }, "Starting asset search with keyword fallback chain");
  
  // TRY 1: Primary keywords
  log.debug({ query: primaryKeywords }, "TRY 1: Searching with primary keywords");
  let candidates = await fetchAssetCandidates(primaryKeywords, log);
  
  if (candidates.length > 0) {
    log.info({ 
      query: primaryKeywords, 
      count: candidates.length,
      providers: [...new Set(candidates.map(c => c.provider))]
    }, "Primary keywords found assets");

    // DIRECTOR: results exist but none look relevant -> also search the fallback
    // keywords and rank everything together (one extra call, only for weak results).
    if (hasFallback && bestScore(candidates, scene) < WEAK_THRESHOLD) {
      log.info({ primaryKeywords, fallbackKeywords }, "Director: primary results look weak - widening with fallback keywords");
      const extra = await fetchAssetCandidates(fallbackKeywords, log);
      if (extra.length > 0) {
        const seen = new Set(candidates.map((c) => `${c.provider}:${c.providerId}`));
        const merged = [...candidates, ...extra.filter((c) => !seen.has(`${c.provider}:${c.providerId}`))];
        return { candidates: merged, keywordsUsed: 'primary+fallback', fallbackAttempted: true };
      }
    }
    return { candidates, keywordsUsed: 'primary', fallbackAttempted: false };
  }
  
  // TRY 2: Fallback keywords (if available and different from primary)
  if (hasFallback) {
    log.warn({ 
      primaryKeywords, 
      fallbackKeywords 
    }, "Primary keywords returned no results - trying fallback keywords");
    
    candidates = await fetchAssetCandidates(fallbackKeywords, log);
    
    if (candidates.length > 0) {
      log.info({ 
        query: fallbackKeywords, 
        count: candidates.length,
        providers: [...new Set(candidates.map(c => c.provider))]
      }, "Fallback keywords found assets");
      return { candidates, keywordsUsed: 'fallback', fallbackAttempted: true };
    }
    
    log.warn({ 
      primaryKeywords, 
      fallbackKeywords 
    }, "Both primary and fallback keywords returned no results - will use generic fallback");
  } else {
    log.warn({ 
      primaryKeywords 
    }, "No fallback keywords available and primary returned no results");
  }
  
  // TRY 3: Return empty array - caller will use generic fallback
  return { candidates: [], keywordsUsed: 'none', fallbackAttempted: hasFallback };
}

/**
 * Detects the content niche from scene text and enhances fallback search query.
 * Used when no named entities are found but we still need relevant visuals.
 *
 * @param {string} fallbackQuery - Original search query
 * @param {string} sceneText - Full scene narration text
 * @returns {string} Enhanced query with niche-specific terms
 */
function enhanceFallbackQueryWithNicheTerms(fallbackQuery, sceneText) {
  const textLower = sceneText.toLowerCase();

  // Niche detection patterns
  const niches = {
    technology: {
      keywords: ['inventor', 'innovation', 'machine', 'invention', 'technology', 'engineer', 'workshop', 'experiment', 'prototype', 'device'],
      searchTerms: ['innovation workshop', 'inventor laboratory', 'technology workshop', 'engineering innovation']
    },
    history: {
      keywords: ['history', 'historical', 'century', 'era', 'past', 'ancient', 'period', 'revolution', 'war', 'dynasty'],
      searchTerms: ['historical moment', 'historical figure', 'historical event', 'history archive']
    },
    science: {
      keywords: ['scientist', 'research', 'laboratory', 'experiment', 'discovery', 'science', 'study', 'analysis', 'theory'],
      searchTerms: ['scientific research', 'scientist portrait', 'laboratory work', 'scientific discovery']
    },
    business: {
      keywords: ['business', 'entrepreneur', 'startup', 'company', 'founder', 'enterprise', 'corporate', 'industry', 'organization'],
      searchTerms: ['business entrepreneur', 'startup founder', 'office workspace', 'business innovation']
    },
    psychology: {
      keywords: ['psychology', 'mind', 'behavior', 'emotion', 'human', 'mental', 'development', 'learning', 'thought'],
      searchTerms: ['psychology study', 'human behavior', 'learning development', 'psychology research']
    },
    nature: {
      keywords: ['nature', 'environment', 'climate', 'wildlife', 'animal', 'forest', 'ecosystem', 'landscape', 'species'],
      searchTerms: ['nature landscape', 'wildlife nature', 'ecosystem nature', 'natural world']
    },
    motivation: {
      keywords: ['inspiration', 'inspire', 'courage', 'perseverance', 'dream', 'passion', 'purpose', 'legacy', 'impact', 'change'],
      searchTerms: ['inspirational portrait', 'human achievement', 'personal success', 'life journey']
    },
    art: {
      keywords: ['artist', 'art', 'creative', 'design', 'painting', 'sculpture', 'cultural', 'creative', 'masterpiece'],
      searchTerms: ['artist studio', 'creative work', 'artistic creation', 'art masterpiece']
    }
  };

  // Detect niche by matching keywords
  let detectedNiche = null;
  let maxMatches = 0;

  for (const [niche, config] of Object.entries(niches)) {
    const matches = config.keywords.filter(keyword => textLower.includes(keyword)).length;
    if (matches > maxMatches) {
      maxMatches = matches;
      detectedNiche = niche;
    }
  }

  // If no niche detected or very few matches, use generic enhancement
  if (!detectedNiche || maxMatches < 2) {
    return `${fallbackQuery} portrait scene`;
  }

  // Enhance query with niche-specific terms
  const nicheTerms = niches[detectedNiche].searchTerms;
  const randomNicheTerm = nicheTerms[Math.floor(Math.random() * nicheTerms.length)];

  return `${fallbackQuery} ${randomNicheTerm}`;
}

// ─── Route decision ───────────────────────────────────────────────────────────

/**
 * Determines the asset strategy for a scene based on its visual contract.
 *
 * @param {Object} scene
 * @returns {'primitive' | 'image_pan' | 'stock'}
 */
function resolveAssetStrategy(scene) {
  const contract = scene.visualContract;

  if (!contract) return "stock";

  const { visualPrimitive, emotionalPeak } = contract;

  // Graphic primitives — never fetch stock
  if (GRAPHIC_PRIMITIVES.includes(visualPrimitive)) return "primitive";

  // image_pan explicitly requested — fetch image (not video)
  if (visualPrimitive === "image_pan") return "image_pan";

  // Emotional peak scenes get stock video but we log the flag
  // (Task 3 will eventually force quote_card here when possible)
  return "stock";
}

// ─── Primitive asset builder ──────────────────────────────────────────────────

/**
 * Returns a primitive asset descriptor.
 * No download — just a marker object the video compiler reads in Task 3.
 *
 * @param {Object} scene
 * @returns {AssetRef}
 */
function buildPrimitiveAsset(scene) {
  const { visualPrimitive, componentData, assetFallback } =
    scene.visualContract;
  return {
    type: "primitive",
    primitive: visualPrimitive,
    componentData,
    // Keep fallback keywords in case Task 3 renderer needs context
    fallbackQuery: assetFallback?.searchKeywords || scene.visualPrompt,
    localPath: null, // No file — renderer generates this at video compile time
  };
}

/**
 * Builds a fallback image asset when specific search fails.
 * Instead of using a quote_card primitive (black screen), we'll search
 * for a generic relevant image based on the scene content.
 *
 * @param {Object} scene
 * @param {string} query - The search query that ultimately found nothing
 * @param {string} fallbackReason - Short machine-readable reason code
 * @param {Object} log - Logger instance
 * @param {boolean} useWikimedia - Whether to use Wikimedia Commons
 * @returns {Promise<AssetRef|Object>} Generic image asset or quote card as last resort
 */
async function buildFallbackAsset(scene, query, fallbackReason, log, useWikimedia = true, allowQuoteCards = false) {
  // DIRECTOR: relaxed versions of THIS scene first, then style-themed generics.
  // (Previously a fixed list of unrelated stock like "ocean water waves".)
  const genericQueries = genericQueriesFor(scene);

  for (const genericQuery of genericQueries) {
    try {
      const candidates = await fetchStandardImageCandidates(genericQuery, log, useWikimedia);
      if (candidates.length > 0) {
        const chosen = rankCandidates(candidates, scene)[0];
        log.info(
          { originalQuery: query, fallbackQuery: genericQuery, provider: chosen.provider },
          "Found generic fallback image - attempting download"
        );
        return {
          type: "image",
          provider: chosen.provider,
          providerId: chosen.providerId,
          url: chosen.url,
          width: chosen.width,
          height: chosen.height,
          alt: chosen.alt,
          source: "stock_generic_fallback",
          fallbackReason,
          originalQuery: query,
          fallbackQuery: genericQuery,
        };
      }
    } catch (err) {
      log.debug({ genericQuery, err: err.message }, "Generic fallback failed, trying next");
    }
  }

  // GUARANTEED LAST RESORT: an animated title card with the scene's key phrase.
  // Never a black screen (and independent of the legacy allowQuoteCards flag).
  log.warn(
    { query, fallbackReason, attemptedQueries: genericQueries.length },
    "All fallback searches failed - using generated title card"
  );
  return buildTextCardAsset(scene, `${fallbackReason}_all_generic_failed`);
}

/**
 * Helper function to download a fallback asset if it's not a primitive
 * @private
 */
async function downloadFallbackAsset(scene, fallbackAsset, assetDir, sceneLog) {
  // If fallbackAsset is a primitive (black_screen or quote_card), return as-is
  if (fallbackAsset.type === "primitive") {
    return fallbackAsset;
  }
  
  // Otherwise, it's an image candidate that needs downloading
  const fallbackPath = path.join(assetDir, `scene_${scene.index}_fallback.jpg`);
  try {
    await downloadAsset(fallbackAsset.url, fallbackPath, sceneLog, IMAGE_DOWNLOAD_TIMEOUT_MS);
    sceneLog.info({ fallbackPath, fallbackQuery: fallbackAsset.fallbackQuery }, "Fallback asset downloaded successfully");
    return { ...fallbackAsset, localPath: fallbackPath };
  } catch (downloadErr) {
    sceneLog.error({ err: downloadErr.message }, "Fallback asset download failed - using generated title card");
    return buildTextCardAsset(scene, "fallback_download_failed");
  }
}

// ─── Provider chain ───────────────────────────────────────────────────────────

/**
 * Fetches video candidates from Pexels then Pixabay.
 * Returns empty array (not throw) if neither has results — caller decides fallback.
 */
async function fetchVideoCandidates(query, log) {
  if (config.assets.pexels.apiKey) {
    try {
      const refs = await pexelsProvider.searchVideos(
        query,
        CANDIDATE_POOL_SIZE,
      );
      log.info(
        { query, provider: "pexels", type: "video", count: refs.length },
        "Video assets found",
      );
      return refs;
    } catch {
      log.info({ query }, "Pexels videos: no results");
    }
  }

  if (config.assets.pixabay.apiKey) {
    try {
      const refs = await pixabayProvider.searchVideos(
        query,
        CANDIDATE_POOL_SIZE,
      );
      log.info(
        { query, provider: "pixabay", type: "video", count: refs.length },
        "Video assets found",
      );
      return refs;
    } catch {
      log.info({ query }, "Pixabay videos: no results");
    }
  }

  return [];
}

/**
 * Fetches image candidates for HISTORICAL scenes (image_pan strategy).
 *
 * Provider order:
 *   1. Wikimedia Commons  ← PRIMARY: authentic CC-licensed historical photos
 *   2. Pexels images      ← fallback
 *   3. Pixabay images     ← fallback
 *   4. Unsplash images    ← last resort
 *
 * Wikimedia is tried first because it has the most authentic historical
 * football/sports photographs that stock sites simply don't carry.
 *
 * Never throws — falls through to fetchStandardImageCandidates, which
 * itself never throws (see module-level comment on graceful degradation).
 * Returns [] if every provider in the full chain comes up empty.
 *
 * @param {string} query
 * @param {Object} log
 * @returns {Promise<AssetRef[]>}
 */
async function fetchHistoricalImageCandidates(query, log, useWikimedia = true) {
  // 1. Wikimedia Commons — primary for historical content (if enabled)
  if (useWikimedia) {
    try {
      const refs = await wikimediaProvider.searchImages(
        query,
        CANDIDATE_POOL_SIZE,
      );
      if (refs.length > 0) {
        log.info(
          { query, provider: "wikimedia", count: refs.length },
          "Historical images found",
        );
        return refs;
      }
      log.info({ query }, "Wikimedia: no results — trying stock providers");
    } catch {
      log.info({ query }, "Wikimedia: no results — trying stock providers");
    }
  }

  // 2-4. Fall through to standard image chain (never throws — returns [] at worst)
  return fetchStandardImageCandidates(query, log, useWikimedia);
}

/**
 * Fetches image candidates from stock providers (standard chain).
 *
 * Provider order:
 *   1. Pexels images
 *   2. Pixabay images
 *   3. Wikimedia Commons
 *   4. Unsplash images    ← last resort
 *
 * IMPORTANT: This function NEVER throws. Every provider catches its own
 * error and falls through to the next. If all four providers fail or are
 * unconfigured, this returns an empty array []. Callers MUST check
 * candidates.length === 0 before calling pickUnusedCandidate() on the
 * result — see module-level comment for why.
 *
 * @param {string} query
 * @param {Object} log
 * @returns {Promise<AssetRef[]>}
 */
async function fetchStandardImageCandidates(query, log, useWikimedia = true) {
  if (config.assets.pexels.apiKey) {
    try {
      const refs = await pexelsProvider.searchImages(
        query,
        CANDIDATE_POOL_SIZE,
      );
      if (refs.length > 0) {
        log.info(
          { query, provider: "pexels", type: "image", count: refs.length },
          "Image assets found",
        );
        return refs;
      }
      log.info({ query }, "Pexels images: no results");
    } catch {
      log.info({ query }, "Pexels images: no results");
    }
  }

  if (config.assets.pixabay.apiKey) {
    try {
      const refs = await pixabayProvider.searchImages(
        query,
        CANDIDATE_POOL_SIZE,
      );
      if (refs.length > 0) {
        log.info(
          { query, provider: "pixabay", type: "image", count: refs.length },
          "Image assets found",
        );
        return refs;
      }
      log.info({ query }, "Pixabay images: no results");
    } catch {
      log.info({ query }, "Pixabay images: no results");
    }
  }

  // Wikimedia as general image fallback (if enabled)
  if (useWikimedia) {
    try {
      const refs = await wikimediaProvider.searchImages(
        query,
        CANDIDATE_POOL_SIZE,
      );
      if (refs.length > 0) {
        log.info(
          { query, provider: "wikimedia", count: refs.length },
          "Image assets found",
        );
        return refs;
      }
      log.info({ query }, "Wikimedia: no results");
    } catch {
      log.info({ query }, "Wikimedia: no results");
    }
  }

  if (config.assets.unsplash.accessKey) {
    try {
      const refs = await unsplashProvider.searchImages(
        query,
        CANDIDATE_POOL_SIZE,
      );
      if (refs.length > 0) {
        log.info(
          { query, provider: "unsplash", type: "image", count: refs.length },
          "Image assets found",
        );
        return refs;
      }
      log.info({ query }, "Unsplash images: no results");
    } catch (err) {
      // FIX: previously this re-threw, which crashed the entire job since
      // Unsplash is last in the chain and had nowhere to fall through to.
      // Now it matches every other provider in this chain: log and fall
      // through. A single provider being unreachable (DNS failure, rate
      // limit, outage) should never kill scenes that have nothing to do
      // with it.
      log.info({ query, err: err.message }, "Unsplash images: no results");
    }
  }

  // All providers exhausted or unconfigured — return [] instead of throwing.
  // fetchSceneAssets has placeholder fallback logic for exactly this case;
  // let it degrade gracefully rather than crashing the whole job.
  log.warn(
    { query },
    "All image providers returned no results or are unconfigured",
  );
  return [];
}

// Keep fetchImageCandidates as an alias for standard chain (used by stock strategy)
const fetchImageCandidates = fetchStandardImageCandidates;

/**
 * Full provider chain: try videos first, fall back to images.
 * Never throws (relies on fetchVideoCandidates / fetchImageCandidates,
 * neither of which throw). Returns [] if everything fails.
 */
async function fetchAssetCandidates(query, log) {
  const hasPexels = !!config.assets.pexels.apiKey;
  const hasPixabay = !!config.assets.pixabay.apiKey;
  const hasUnsplash = !!config.assets.unsplash.accessKey;

  if (!hasPexels && !hasPixabay && !hasUnsplash) {
    log.warn({ query }, "No asset providers configured — returning empty candidate list");
    return [];
  }

  const videos = await fetchVideoCandidates(query, log);
  if (videos.length > 0) return videos;

  log.info({ query }, "No videos found — falling back to images");
  return fetchImageCandidates(query, log);
}

// ─── De-duplication ───────────────────────────────────────────────────────────

function pickUnusedCandidate(candidates, usedIds, scene = null) {
  // With scene context, best-matching candidates come first (provider order breaks near-ties).
  const ranked = scene ? rankCandidates(candidates, scene) : candidates;
  const fresh = ranked.find(
    (ref) => !usedIds.has(`${ref.provider}:${ref.providerId}`),
  );
  return fresh || ranked[0];
}

// ─── Downloader ───────────────────────────────────────────────────────────────

/**
 * Downloads an asset from a URL to a local file.
 *
 * Three fixes over the naive implementation:
 *
 * 1. responseType: 'stream' + manual timeout on the STREAM (not just connection).
 *    axios `timeout` only covers the initial connection handshake.
 *    We add a hard kill timer that destroys the stream if the total download
 *    takes longer than DOWNLOAD_TIMEOUT_MS.
 *
 * 2. response.data error forwarded to reject.
 *    If the TCP connection drops mid-download, response.data emits 'error'.
 *    Without this handler the promise hangs forever.
 *
 * 3. Explicit writer.close() before resolving.
 *    On Windows, fs.createWriteStream sometimes buffers data after 'finish'
 *    is emitted before flushing to disk. close() guarantees the file is
 *    fully flushed and the handle released before FFmpeg tries to read it.
 *
 * @param {string} url
 * @param {string} destPath
 * @param {Object} log
 * @param {number} [timeoutMs=60000]
 */
// Separate timeouts for different asset types to handle slow internet connections
const VIDEO_DOWNLOAD_TIMEOUT_MS = 300000; // 5 minutes for large video files (10-100MB+)
const IMAGE_DOWNLOAD_TIMEOUT_MS = 120000; // 2 minutes for images (usually <5MB)
const DOWNLOAD_TIMEOUT_MS = VIDEO_DOWNLOAD_TIMEOUT_MS; // Default to video timeout for safety

async function downloadAsset(
  url,
  destPath,
  log,
  timeoutMs = DOWNLOAD_TIMEOUT_MS,
  provider = null, // Optional provider for special handling (e.g., 'wikimedia')
) {
  log.debug({ url, destPath, provider }, "Downloading asset");

  // Create axios config with proper headers
  const axiosConfig = {
    responseType: "stream",
    timeout: 10000, // connection + first-byte timeout only
    headers: {},
  };

  // Add User-Agent header for Wikimedia downloads to avoid 403 Forbidden
  // This is critical: Wikimedia blocks requests without User-Agent
  if (provider === 'wikimedia' || url.includes('wikimedia.org')) {
    axiosConfig.headers['User-Agent'] = config.wikimedia.userAgent;
  }

  const response = await axios.get(url, axiosConfig);

  await new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(destPath);
    let settled = false;

    function done(err) {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      if (err) {
        // Clean up partial file on failure
        writer.destroy();
        try {
          fs.unlinkSync(destPath);
        } catch {
          /* ignore */
        }
        reject(err);
      } else {
        resolve();
      }
    }

    // Hard kill timer — fires if the full download takes too long
    const killTimer = setTimeout(() => {
      response.data.destroy();
      done(new Error(`Download timed out after ${timeoutMs / 1000}s: ${url}`));
    }, timeoutMs);

    // Forward stream errors to reject — without this, mid-stream TCP drops hang forever
    response.data.on("error", (err) => done(err));
    writer.on("error", (err) => done(err));

    writer.on("finish", () => {
      // close() flushes OS buffers and releases the file handle before we resolve.
      // Critical on Windows where 'finish' fires before the handle is released.
      writer.close((err) => {
        if (err) return done(err);
        done(null);
      });
    });

    response.data.pipe(writer);
  });

  // Verify the file was actually written and has content
  const stat = fs.statSync(destPath);
  if (stat.size === 0) {
    fs.unlinkSync(destPath);
    throw new AssetFetchError(`Downloaded file is empty: ${url}`);
  }

  log.info({ destPath, bytes: stat.size }, "Asset downloaded");
}

// ─── Per-scene asset resolver ─────────────────────────────────────────────────

/**
 * Resolves the asset for a single scene using its visual contract.
 *
 * Strategy routing:
 *   'primitive'  → returns primitive marker, no download
 *   'image_pan'  → fetches still image only (no video attempt)
 *   'stock'      → tries video first, falls back to image
 *
 * @param {Object}    scene
 * @param {string}    jobId
 * @param {Set}       usedIds
 * @param {Object}    log
 * @returns {Promise<AssetRef[]>}
 */
async function fetchSceneAssets(scene, jobId, usedIds, log, modeConfig = null, useWikimedia = true, allowQuoteCards = false) {
  const sceneLog = log.child({ sceneIndex: scene.index });
  const strategy = resolveAssetStrategy(scene);
  const contract = scene.visualContract;

  // Initialize tracking object for this scene (Task 2)
  const sceneTracking = {
    index: scene.index,
    provider: null,
    entities: [],
    fallbackReason: null,
  };

  sceneLog.info(
    {
      strategy,
      primitive: contract?.visualPrimitive,
      emotionalPeak: contract?.emotionalPeak,
      hasEntityDetection: !!scene.entityDetection,
      entityCount: scene.entityDetection?.entities?.length || 0,
    },
    "Asset strategy resolved",
  );

  // ── ENTITY-AWARE ROUTING: Check for detected entities (REQ-4.1, REQ-4.2, REQ-4.3) ──
  // NEW: Support both batchDetectEntities (scene.entityDetection) and Gemini-provided entities (scene.visualContract)
  
  // Priority 1: Check Gemini-provided entity fields (fast, no separate API call needed)
  let entityDetection = null;
  if (contract?.entityReference && contract?.entityName && useWikimedia) {
    // Convert Gemini format to entityDetection format
    entityDetection = {
      entities: [{
        name: contract.entityName,
        type: 'unknown', // Gemini doesn't classify type yet
        confidence: 0.9,  // High confidence since Gemini explicitly flagged it
        source: 'gemini_keyword_generation'
      }],
      source: 'gemini_inline'
    };
    
    sceneLog.info(
      { 
        entityName: contract.entityName,
        source: 'gemini_inline'
      },
      "Entity detected during Gemini keyword generation (inline mode)"
    );
  }
  // Priority 2: Fall back to separate entity detection (scene.entityDetection)
  else if (scene.entityDetection) {
    entityDetection = scene.entityDetection;
  }

  sceneLog.info(
    {
      hasEntityDetection: !!entityDetection,
      entityCount: entityDetection?.entities?.length || 0,
      entityNames: entityDetection?.entities?.map(e => e.name) || [],
      entitySource: entityDetection?.source || 'batch_detection'
    },
    "Entity detection status for this scene"
  );

  if (entityDetection && entityDetection.entities && entityDetection.entities.length > 0 && useWikimedia) {
    // Track entities for this scene (Task 2)
    sceneTracking.entities = entityDetection.entities.map(e => e.name);

    sceneLog.info(
      { entityCount: entityDetection.entities.length },
      "Detected entities - attempting Wikimedia search before stock providers"
    );

    // Initialize entity cache for this job (REQ-6.2, REQ-6.4, REQ-8.3)
    const cacheFilePath = path.join(config.storage.jobs, jobId, "entity-cache.json");
    const entityCache = new EntityCacheService(cacheFilePath, sceneLog);

    // Try Wikimedia for each detected entity (REQ-2.1, REQ-4.1)
    for (const entity of entityDetection.entities) {
      try {
        // Add 500ms delay between entity searches to avoid 429 rate limit errors
        if (entityDetection.entities.indexOf(entity) > 0) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }

        sceneLog.info(
          { entityName: entity.name, entityType: entity.type, confidence: entity.confidence },
          "Checking entity image cache"
        );

        // ── CACHE CHECK: Before calling Wikimedia API (REQ-6.4, REQ-8.3) ──
        let cachedImage = null;
        let fromCache = false;

        try {
          cachedImage = await entityCache.getEntityImage(entity.name);
          if (cachedImage) {
            fromCache = true;
            sceneLog.info(
              { entityName: entity.name, url: cachedImage.url },
              "Cache hit - using cached entity image URL (7-day TTL)"
            );
          }
        } catch (cacheErr) {
          // If cache retrieval fails, log warning but continue with API call (REQ-6.4 error handling)
          sceneLog.warn(
            { entityName: entity.name, cacheError: cacheErr.message },
            "Cache retrieval failed - proceeding with Wikimedia API call"
          );
        }

        // Use cached image if available (REQ-6.4)
        let candidates;
        if (fromCache) {
          // Convert cached image to candidates format for download (REQ-6.4)
          candidates = [{
            type: "image",
            provider: cachedImage.provider || "wikimedia",
            providerId: cachedImage.providerId || entity.name.replace(/\s+/g, "_"),
            url: cachedImage.url,
            width: cachedImage.width,
            height: cachedImage.height,
            attribution: cachedImage.attribution,
            author: cachedImage.author,
            licenseType: cachedImage.licenseType,
            entityName: entity.name,
            entityType: entity.type,
            cachedAt: cachedImage.cachedAt,
            expiresAt: cachedImage.expiresAt,
          }];
        } else {
          // Cache miss - search Wikimedia (REQ-2.1, REQ-8.3)
          sceneLog.info(
            { entityName: entity.name },
            "Cache miss - searching Wikimedia Commons API"
          );

          candidates = await wikimediaProvider.searchImagesByEntity(
            entity,
            scene.text, // Pass scene narration as context (REQ-2.1)
            CANDIDATE_POOL_SIZE,
            sceneLog
          );
        }

        if (candidates.length > 0) {
          // Success! Download the Wikimedia image (REQ-4.1)
          const assetDir = path.join(config.storage.jobs, jobId, "assets");
          fs.mkdirSync(assetDir, { recursive: true });

          const chosen = pickUnusedCandidate(candidates, usedIds, scene);
          const chosenKey = `${chosen.provider}:${chosen.providerId}`;
          usedIds.add(chosenKey);

          // Track provider for this scene (Task 2)
          sceneTracking.provider = chosen.provider;

          const localPath = path.join(assetDir, `scene_${scene.index}_0.jpg`);
          await downloadAsset(chosen.url, localPath, sceneLog, IMAGE_DOWNLOAD_TIMEOUT_MS, chosen.provider);

          // ── CACHE WRITE: Store successful mapping with 7-day TTL (REQ-6.2, REQ-6.4, REQ-8.3) ──
          if (!fromCache) {
            try {
              await entityCache.setEntityImage(entity.name, {
                url: chosen.url,
                providerId: chosen.providerId,
                provider: chosen.provider,
                attribution: chosen.attribution,
                author: chosen.author,
                licenseType: chosen.licenseType,
                width: chosen.width,
                height: chosen.height,
              });
              sceneLog.info(
                { entityName: entity.name, cacheKey: entity.name },
                "Entity→image mapping cached with 7-day TTL"
              );
            } catch (cacheWriteErr) {
              // If cache write fails, log warning but don't fail the video (REQ-6.4 error handling)
              sceneLog.warn(
                { entityName: entity.name, cacheError: cacheWriteErr.message },
                "Failed to cache entity→image mapping - continuing anyway"
              );
            }
          }

          sceneLog.info(
            {
              entityName: entity.name,
              entityType: entity.type,
              provider: chosen.provider,
              providerId: chosen.providerId,
              attribution: chosen.attribution,
              fromCache,
              cacheTimings: fromCache ? "~50ms cache" : "~1500ms API call",
            },
            "Entity image downloaded from Wikimedia"
          );

          // Return with entity metadata and attribution (REQ-7.1, REQ-7.2, REQ-7.3, REQ-7.4, REQ-8.2)
          return [{
            ...chosen,
            localPath,
            entitySource: true,      // Flag this as an entity-sourced image (REQ-4.4)
            entityName: entity.name,
            entityType: entity.type,
            // Attribution fields for legal compliance and metadata tracking
            author: chosen.author,                                              // REQ-7.1
            licenseType: chosen.licenseType,                                    // REQ-7.1
            sourceUrl: `https://commons.wikimedia.org/wiki/File:${chosen.providerId}`, // REQ-7.2
            // Attribution string already set by wikimedia provider (REQ-7.1, REQ-7.3)
            // Format: "Author / Wikimedia Commons (License)"
            fromCache,  // Track whether this came from cache (REQ-10.2)
            sceneTracking,  // Add tracking metadata (Task 2)
          }];
        }

        sceneLog.info(
          { entityName: entity.name },
          "Wikimedia returned no suitable images for entity - trying next entity"
        );

      } catch (err) {
        sceneLog.warn(
          { entityName: entity.name, error: err.message },
          "Wikimedia search failed for entity - trying next entity or fallback"
        );

        // Cache the failed lookup to avoid retrying in same job (REQ-6.2, REQ-8.3)
        try {
          await entityCache.setEntitySearchFailed(entity.name);
        } catch (cacheErr) {
          sceneLog.debug(
            { entityName: entity.name, cacheError: cacheErr.message },
            "Failed to cache failed entity search - continuing"
          );
        }
      }
    }

    // All entities tried, none succeeded - fall back to stock providers (REQ-4.1, REQ-4.2)
    sceneLog.info(
      { entityCount: entityDetection.entities.length },
      "No Wikimedia images found for any detected entity - falling back to stock providers"
    );

    // ── FALLBACK CHAIN: Try stock providers when Wikimedia fails ─────────────────
    // Step 2-4: Try Pexels, then Pixabay, then primitive placeholder (REQ-4.1, 4.2, 4.3)
    // NEW: Two-pass keyword fallback - try primary keywords, then fallback keywords
    const assetDir = path.join(config.storage.jobs, jobId, "assets");
    fs.mkdirSync(assetDir, { recursive: true });

    sceneLog.info("Attempting stock provider fallback with two-pass keywords");

    // Use two-pass fallback chain: primary → fallback → generic
    const { candidates, keywordsUsed, fallbackAttempted } = await fetchCandidatesWithFallbackKeywords(scene, sceneLog);

    if (candidates.length > 0) {
      const chosen = pickUnusedCandidate(candidates, usedIds, scene);
      const chosenKey = `${chosen.provider}:${chosen.providerId}`;
      usedIds.add(chosenKey);

      const ext = chosen.type === "video" ? "mp4" : "jpg";
      const localPath = path.join(assetDir, `scene_${scene.index}_0.${ext}`);

      try {
        await downloadAsset(chosen.url, localPath, sceneLog, chosen.type === "video" ? VIDEO_DOWNLOAD_TIMEOUT_MS : IMAGE_DOWNLOAD_TIMEOUT_MS);

        sceneLog.info(
          {
            fallbackSource: "stock_provider",
            provider: chosen.provider,
            providerId: chosen.providerId,
            type: chosen.type,
            source: "stock",  // Track source (REQ-4.4)
            keywordsUsed,     // NEW: Track which keywords succeeded
            fallbackAttempted // NEW: Track if fallback was needed
          },
          "Stock provider fallback successful after Wikimedia failure"
        );

        return [{
          ...chosen,
          localPath,
          source: "stock",  // Add source tracking (REQ-4.4)
          fallbackReason: "wikimedia_no_results",
          keywordsUsed,     // NEW: Add to asset metadata
          sceneTracking: { ...sceneTracking, provider: chosen.provider, fallbackReason: "wikimedia_search_returned_0_results" },
        }];
      } catch (downloadErr) {
        sceneLog.warn(
          { err: downloadErr.message, provider: chosen.provider },
          "Stock provider download failed - trying image-only fallback"
        );

        // Step 3.5: If video download failed, try image fallback
        if (chosen.type === "video") {
          // fetchStandardImageCandidates never throws — returns [] at worst.
          const fallbackQuery = contract?.assetFallback?.searchKeywords || scene.visualPrompt;
          const imageCandidates = await fetchStandardImageCandidates(
            fallbackQuery,
            sceneLog,
            useWikimedia,
          );

          if (imageCandidates.length > 0) {
            const imageChosen = pickUnusedCandidate(imageCandidates, usedIds, scene);
            const imageKey = `${imageChosen.provider}:${imageChosen.providerId}`;
            usedIds.add(imageKey);

            const imagePath = path.join(assetDir, `scene_${scene.index}_0.jpg`);

            try {
              await downloadAsset(imageChosen.url, imagePath, sceneLog, IMAGE_DOWNLOAD_TIMEOUT_MS);

              sceneLog.info(
                {
                  fallbackSource: "stock_provider_image",
                  provider: imageChosen.provider,
                  source: "stock",
                },
                "Stock image fallback successful"
              );

              return [{
                ...imageChosen,
                localPath: imagePath,
                source: "stock",  // Track source (REQ-4.4)
                fallbackReason: "wikimedia_no_results_then_video_failed",
                sceneTracking: { ...sceneTracking, provider: imageChosen.provider, fallbackReason: "wikimedia_search_returned_0_results" },
              }];
            } catch (imageFallbackErr) {
              sceneLog.warn(
                { err: imageFallbackErr.message },
                "Image fallback also failed - proceeding to primitive placeholder"
              );
            }
          } else {
            sceneLog.warn(
              { query: fallbackQuery },
              "Image fallback returned no candidates - proceeding to primitive placeholder"
            );
          }
        }
      }
    } else {
      sceneLog.warn(
        { query: contract?.assetFallback?.searchKeywords || scene.visualPrompt },
        "Stock provider search returned no candidates - using primitive placeholder"
      );
    }

    // Step 5: Final fallback - use primitive placeholder (REQ-4.3)
    sceneLog.error(
      { fallbackChain: "wikimedia → stock → primitive" },
      "All fallback attempts exhausted - using primitive placeholder"
    );

    const fallbackQuery = contract?.assetFallback?.searchKeywords || scene.visualPrompt;
    const fallbackAsset = await buildFallbackAsset(scene, fallbackQuery, "all_providers_failed", log, useWikimedia, allowQuoteCards);
    return [
      {
        ...fallbackAsset,
        sceneTracking: { ...sceneTracking, provider: fallbackAsset.provider || "primitive", fallbackReason: "all_providers_failed" },
      },
    ];
  } else if (entityDetection && entityDetection.entities && entityDetection.entities.length > 0 && !useWikimedia) {
    // Entities detected but Wikimedia is disabled by user
    sceneLog.info(
      { entityCount: entityDetection.entities.length, entityNames: entityDetection.entities.map(e => e.name) },
      "Entities detected but Wikimedia disabled by user - skipping entity search, using stock providers"
    );
  }

  // ── PRIMITIVE: fetch background asset + return primitive ────────────────
  if (strategy === "primitive") {
    sceneLog.info(
      { primitive: contract.visualPrimitive },
      "Using graphic primitive with background asset",
    );

    const primitiveAsset = buildPrimitiveAsset(scene);

    // Also fetch a stock video/image for the background
    const assetDir = path.join(config.storage.jobs, jobId, "assets");
    fs.mkdirSync(assetDir, { recursive: true });

    const query = contract?.assetFallback?.searchKeywords || scene.visualPrompt;
    sceneLog.info({ query }, "Fetching background asset for primitive overlay");

    // fetchAssetCandidates never throws — returns [] at worst.
    const candidates = await fetchAssetCandidates(query, sceneLog);

    if (candidates.length === 0) {
      sceneLog.warn(
        { query },
        "No background candidates found — using primitive only",
      );
      return [primitiveAsset];
    }

    const chosen = pickUnusedCandidate(candidates, usedIds, scene);
    const chosenKey = `${chosen.provider}:${chosen.providerId}`;
    usedIds.add(chosenKey);

    const ext = chosen.type === "video" ? "mp4" : "jpg";
    const localPath = path.join(assetDir, `scene_${scene.index}_bg.${ext}`);

    try {
      await downloadAsset(chosen.url, localPath, sceneLog, chosen.type === "video" ? VIDEO_DOWNLOAD_TIMEOUT_MS : IMAGE_DOWNLOAD_TIMEOUT_MS);
      sceneLog.info(
        { query, provider: chosen.provider, type: chosen.type },
        "Background asset downloaded for primitive",
      );

      // Return primitive asset FIRST, then background asset
      return [primitiveAsset, { ...chosen, localPath }];
    } catch (err) {
      sceneLog.warn({ err: err.message }, "Failed to fetch background — using primitive only");
      return [primitiveAsset];
    }
  }

  const assetDir = path.join(config.storage.jobs, jobId, "assets");
  fs.mkdirSync(assetDir, { recursive: true });

  // ── IMAGE_PAN: Wikimedia-first historical image fetch ────────────────────
  if (strategy === "image_pan") {
    sceneLog.info("Image pan strategy — fetching historical image with two-pass keywords");

    // Use two-pass fallback chain
    const { candidates, keywordsUsed, fallbackAttempted } = await fetchCandidatesWithFallbackKeywords(scene, sceneLog);

    if (candidates.length === 0) {
      sceneLog.warn("Image pan: No candidates found — using generic fallback");
      const fallbackAsset = await buildFallbackAsset(
        scene,
        contract?.assetFallback?.searchKeywords || scene.visualPrompt,
        "no_historical_images",
        log,
        useWikimedia,
        allowQuoteCards
      );
      const downloadedAsset = await downloadFallbackAsset(scene, fallbackAsset, assetDir, sceneLog);
      return [downloadedAsset];
    }

    const chosen = pickUnusedCandidate(candidates, usedIds, scene);
    const chosenKey = `${chosen.provider}:${chosen.providerId}`;
    usedIds.add(chosenKey);

    const localPath = path.join(assetDir, `scene_${scene.index}_0.jpg`);
    const query = contract?.assetFallback?.searchKeywords || scene.visualPrompt;

    try {
      await downloadAsset(chosen.url, localPath, sceneLog, IMAGE_DOWNLOAD_TIMEOUT_MS);

      sceneLog.info(
        { query, provider: chosen.provider, providerId: chosen.providerId },
        "Historical image downloaded for Ken Burns effect",
      );
      return [{ ...chosen, localPath, panEffect: true }];
    } catch (err) {
      sceneLog.error(
        { err: err.message, query },
        "Historical image download failed — using fallback image",
      );
      const fallbackAsset = await buildFallbackAsset(scene, query, "image_pan_download_failed", sceneLog, useWikimedia, allowQuoteCards);
      const downloadedAsset = await downloadFallbackAsset(scene, fallbackAsset, assetDir, sceneLog);
      return [downloadedAsset];
    }
  }

  // ── STOCK: video first, image fallback ───────────────────────────────────
  sceneLog.info("Stock strategy — fetching video or image with two-pass keywords");

  // Use two-pass fallback chain: primary → fallback → generic
  const { candidates, keywordsUsed, fallbackAttempted } = await fetchCandidatesWithFallbackKeywords(scene, sceneLog);

  if (candidates.length === 0) {
    sceneLog.error(
      { 
        primaryKeywords: contract?.assetFallback?.searchKeywords || scene.visualPrompt,
        fallbackKeywords: contract?.assetFallback?.searchKeywordsFallback || '(none)',
        fallbackAttempted
      },
      "No stock candidates found across any provider (all keywords exhausted) — using fallback image"
    );
    const fallbackQuery = contract?.assetFallback?.searchKeywords || scene.visualPrompt;
    const fallbackAsset = await buildFallbackAsset(scene, fallbackQuery, "stock_no_candidates", sceneLog, useWikimedia, allowQuoteCards);
    const downloadedAsset = await downloadFallbackAsset(scene, fallbackAsset, assetDir, sceneLog);
    return [downloadedAsset];
  }

  const chosen = pickUnusedCandidate(candidates, usedIds, scene);
  const chosenKey = `${chosen.provider}:${chosen.providerId}`;

  if (usedIds.has(chosenKey)) {
    sceneLog.warn(
      { chosenId: chosen.providerId },
      "All candidates used — reusing",
    );
  }
  usedIds.add(chosenKey);

  const ext = chosen.type === "video" ? "mp4" : "jpg";
  const localPath = path.join(assetDir, `scene_${scene.index}_0.${ext}`);

  // Attempt download — if video download fails/hangs, fall back to image
  try {
    const timeout = chosen.type === "video" ? VIDEO_DOWNLOAD_TIMEOUT_MS : IMAGE_DOWNLOAD_TIMEOUT_MS;
    await downloadAsset(chosen.url, localPath, sceneLog, timeout);
    sceneLog.info(
      {
        providerId: chosen.providerId,
        provider: chosen.provider,
        type: chosen.type,
        keywordsUsed,         // NEW: Track which keywords succeeded
        fallbackAttempted     // NEW: Track if fallback was needed
      },
      "Asset downloaded"
    );
    return [{ ...chosen, localPath, keywordsUsed }]; // Add metadata
  } catch (downloadErr) {
    sceneLog.warn(
      {
        err: downloadErr.message,
        type: chosen.type,
        provider: chosen.provider,
      },
      "Asset download failed — trying image fallback",
    );

    // If it was a video that failed, try fetching an image instead
    if (chosen.type === "video") {
      // fetchStandardImageCandidates never throws — returns [] at worst.
      const query = contract?.assetFallback?.searchKeywords || scene.visualPrompt;
      const imageCandidates = await fetchStandardImageCandidates(
        query,
        sceneLog,
        useWikimedia,
      );

      if (imageCandidates.length === 0) {
        sceneLog.error(
          { query },
          "Image fallback returned no candidates — using fallback image",
        );
        
        const fallbackAsset = await buildFallbackAsset(scene, query, "video_failed_no_image_candidates", sceneLog, useWikimedia, allowQuoteCards);
        const downloadedAsset = await downloadFallbackAsset(scene, fallbackAsset, assetDir, sceneLog);
        return [downloadedAsset];
      }

      const imageChosen = pickUnusedCandidate(imageCandidates, usedIds, scene);
      const imageKey = `${imageChosen.provider}:${imageChosen.providerId}`;
      usedIds.add(imageKey);

      const imagePath = path.join(assetDir, `scene_${scene.index}_0.jpg`);

      try {
        await downloadAsset(imageChosen.url, imagePath, sceneLog, IMAGE_DOWNLOAD_TIMEOUT_MS);

        sceneLog.info(
          {
            query,
            provider: imageChosen.provider,
            providerId: imageChosen.providerId,
          },
          "Image fallback downloaded successfully",
        );
        return [{ ...imageChosen, localPath: imagePath }];
      } catch (fallbackErr) {
        sceneLog.error(
          { err: fallbackErr.message },
          "Image fallback also failed — using fallback image",
        );
        // Return a fallback image so the pipeline doesn't crash
        const fallbackAsset = await buildFallbackAsset(scene, query, "video_and_image_download_failed", sceneLog, useWikimedia, allowQuoteCards);
        const downloadedAsset = await downloadFallbackAsset(scene, fallbackAsset, assetDir, sceneLog);
        return [downloadedAsset];
      }
    }

    // Non-video download failed — also fall back to fallback image
    const query = contract?.assetFallback?.searchKeywords || scene.visualPrompt;
    sceneLog.error(
      { err: downloadErr.message },
      "Download failed — using fallback image",
    );
    const fallbackAsset = await buildFallbackAsset(scene, query, "download_failed", sceneLog, useWikimedia, allowQuoteCards);
    const downloadedAsset = await downloadFallbackAsset(scene, fallbackAsset, assetDir, sceneLog);
    return [downloadedAsset];
  }
}

// ─── All scenes ───────────────────────────────────────────────────────────────

/**
 * Fetches assets for all scenes sequentially.
 *
 * fetchSceneAssets() never throws under normal failure conditions — every
 * provider failure, empty result set, or download failure degrades to a
 * quote_card placeholder for that single scene. A scene that needed a
 * placeholder still allows the rest of the job to complete normally.
 *
 * If fetchSceneAssets() throws for a reason OUTSIDE the handled cases
 * above (e.g. a programming error, disk full, etc.), that error is still
 * allowed to propagate here — this loop does not blanket-swallow
 * unexpected errors, only the specific "no assets found" failure mode
 * that previously had no graceful path.
 */
async function fetchAllSceneAssets(scenes, jobId, log, onProgress, modeConfig = null, useWikimedia = true, allowQuoteCards = false, options = {}) {
  const usedIds = new Set();
  const updatedScenes = [];

  // Summary counters for logging
  const counts = { primitive: 0, image_pan: 0, stock: 0 };
  let placeholderCount = 0;

  // Log mode-specific asset preferences
  if (modeConfig) {
    log.info(
      {
        videoMode: modeConfig.id,
        preferVideo: modeConfig.assets.preferVideo,
        videoToImageRatio: modeConfig.assets.videoToImageRatio,
        allowPrimitives: modeConfig.assets.allowPrimitives,
        useWikimedia,
        primitiveFrequency: modeConfig.assets.primitiveFrequency,
      },
      'Using asset preferences from video mode configuration'
    );
  }

  // CITED QUOTES: quotations with a NAMED speaker in the script become typeset quote cards
  // (capped share, never adjacent). No stock search needed for those scenes.
  const citedPlan = new Map(
    config.features?.citedQuotes === false
      ? []
      : planCitedQuotes(scenes).map((p) => [p.sceneIndex, p.quote]),
  );
  if (citedPlan.size) log.info({ scenes: [...citedPlan.keys()] }, "Cited-quote cards planned");

  // SCRIPT PROFILE: scenes about DATA become a big-number stat card, abstract CONCEPT/EMOTION scenes
  // with nothing concrete to show become a headline card (capped share, never adjacent).
  const intentPlan = new Map(
    config.features?.adaptiveProfile === false
      ? []
      : planIntentCards(scenes, { skip: new Set(citedPlan.keys()) }).map((p) => [p.sceneIndex, p]),
  );
  if (intentPlan.size) log.info({ scenes: [...intentPlan.keys()] }, "Intent cards planned");

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];

    if (citedPlan.has(i)) {
      const q = citedPlan.get(i);
      counts.cited_quote = (counts.cited_quote || 0) + 1;
      updatedScenes.push({
        ...scene,
        assets: [buildCitedQuoteAsset(scene, q)],
        captionsEnabled: false, // the card already shows the words; captions would collide with it
      });
      if (onProgress) {
        onProgress({
          stage: "fetching_assets",
          percent: Math.round(((i + 1) / scenes.length) * 100),
          message: `Scene ${i + 1}/${scenes.length} — quote card`,
        });
      }
      continue;
    }

    if (intentPlan.has(i)) {
      const plan = intentPlan.get(i);
      counts.intent_card = (counts.intent_card || 0) + 1;
      updatedScenes.push({ ...scene, assets: [buildIntentCardAsset(scene, plan)] });
      if (onProgress) {
        onProgress({
          stage: "fetching_assets",
          percent: Math.round(((i + 1) / scenes.length) * 100),
          message: `Scene ${i + 1}/${scenes.length} — ${plan.kind} card`,
        });
      }
      continue;
    }

    const strategy = resolveAssetStrategy(scene);
    counts[strategy] = (counts[strategy] || 0) + 1;

    log.info(
      { sceneIndex: scene.index, total: scenes.length, strategy },
      `Processing scene ${i + 1}/${scenes.length}`,
    );

    // 🔄 VISUAL CONTINUITY CHECK - Reuse assets from referenced scenes
    let assets;
    
    if (scene.visualContract?.visualContinuity && scene.visualContract.visualContinuity.referenceScene) {
      const refSceneNum = scene.visualContract.visualContinuity.referenceScene;
      const repeatedNoun = scene.visualContract.visualContinuity.repeatedNoun;
      
      // Find the referenced scene in updatedScenes (already processed)
      const refScene = updatedScenes.find(s => s.index === refSceneNum - 1);
      
      if (refScene && refScene.assets && refScene.assets.length > 0) {
        // Reuse the asset from the referenced scene for visual continuity
        log.info(
          {
            currentScene: scene.index,
            referenceScene: refSceneNum,
            repeatedNoun,
            reusingAsset: refScene.assets[0].provider,
          },
          `🔄 Visual continuity detected - reusing "${repeatedNoun}" asset from scene ${refSceneNum}`
        );
        
        // Clone the asset but keep the original metadata
        assets = refScene.assets.map(asset => ({
          ...asset,
          visualContinuity: {
            reused: true,
            originalScene: refSceneNum,
            repeatedNoun,
          }
        }));
      } else {
        // Reference scene not found or has no assets - fetch normally
        log.warn(
          {
            currentScene: scene.index,
            referenceScene: refSceneNum,
            repeatedNoun,
          },
          `⚠️ Visual continuity reference to scene ${refSceneNum} failed - fetching new asset`
        );
        assets = await fetchSceneAssets(scene, jobId, usedIds, log, modeConfig, useWikimedia, allowQuoteCards);
      }
    } else {
      // No visual continuity - fetch assets normally
      assets = await fetchSceneAssets(scene, jobId, usedIds, log, modeConfig, useWikimedia, allowQuoteCards);
    }

    const usedPlaceholder = assets.some(
      (a) => a.type === "primitive" && a.primitive === "quote_card" && a.fallbackReason,
    );
    if (usedPlaceholder) {
      placeholderCount += 1;
      log.warn(
        { sceneIndex: scene.index },
        "Scene used a placeholder asset instead of a fetched image/video",
      );
    }

    updatedScenes.push({ ...scene, assets });

    if (onProgress) {
      onProgress({
        stage: "fetching_assets",
        percent: Math.round(((i + 1) / scenes.length) * 100),
        message: `Scene ${i + 1}/${scenes.length} — ${strategy}`,
      });
    }
  }

  log.info(
    { ...counts, placeholderCount },
    "Asset routing complete",
  );

  // DIRECTOR: final self-check (files exist, relevance, duplicates, repair with title cards)
  const { scenes: reviewed, summary } = reviewScenes(updatedScenes, log);

  // DIRECTOR v2: Gemini looks at each chosen visual and re-picks clear mismatches.
  // Skipped without a key / when disabled; any failure keeps the visuals as they are.
  let finalScenes = reviewed;
  // (superseded by the per-shot Match Score pass below unless that is switched off)
  if (config.features?.visionCheck !== false && config.features?.matchScore === false && config.gemini?.apiKey) {
    try {
      const assetDir = path.join(config.storage.jobs, jobId, "assets");
      fs.mkdirSync(assetDir, { recursive: true });
      const { scenes: checked, vision } = await visionReview(reviewed, {
        apiKey: config.gemini.apiKey,
        log,
        workDir: path.join(config.storage.jobs, jobId, "vision"),
        usedIds,
        maxRepairs: config.features?.visionMaxRepairs ?? 8,
        searchCandidates: (query) => fetchStandardImageCandidates(query, log, useWikimedia),
        downloadCandidate: async (candidate, scn) => {
          const localPath = path.join(assetDir, `scene_${scn.index}_v2.jpg`);
          try {
            await downloadAsset(candidate.url, localPath, log, IMAGE_DOWNLOAD_TIMEOUT_MS, candidate.provider);
            return localPath;
          } catch {
            return null;
          }
        },
      });
      finalScenes = checked;
      summary.vision = vision;
      // fold vision outcomes into the headline counters
      summary.fallbackCards += vision.replacedWithCard;
      summary.fallbackScenes.push(...vision.cardScenes);
      summary.fallbackShare = Math.round(((summary.fallbackCards + summary.repaired) / Math.max(1, summary.total)) * 100) / 100;
      log.info(vision, "Vision check complete");
    } catch (err) {
      log.warn({ err: err.message }, "Vision check failed - keeping visuals as selected");
    }
  }

  // FAST CUTTING: split long scenes into short shots, each with its own visual (never loops one picture).
  if (config.features?.shots !== false && options.shotSeconds > 0) {
    try {
      const assetDir = path.join(config.storage.jobs, jobId, "assets");
      fs.mkdirSync(assetDir, { recursive: true });
      const { scenes: shotted, summary: shotSummary } = await addShotVisuals(finalScenes, {
        shotSeconds: options.shotSeconds,
        style: options.editStyle || null,
        usedIds,
        log,
        concurrency: 3,
        search: (query) => fetchAssetCandidates(query, log),
        rank: (cands, scn) => rankCandidates(cands, scn),
        download: async (candidate, scn, shotIndex) => {
          const ext = candidate.type === "video" ? "mp4" : "jpg";
          const localPath = path.join(assetDir, `scene_${scn.index}_shot${shotIndex}.${ext}`);
          try {
            await downloadAsset(
              candidate.url,
              localPath,
              log,
              candidate.type === "video" ? VIDEO_DOWNLOAD_TIMEOUT_MS : IMAGE_DOWNLOAD_TIMEOUT_MS,
              candidate.provider,
            );
            return { ...candidate, localPath };
          } catch {
            return null;
          }
        },
      });
      finalScenes = shotted;
      summary.shots = shotSummary;
      if (onProgress) onProgress({ stage: "fetching_assets", percent: 100, message: `${shotSummary.totalShots} shots planned` });
    } catch (err) {
      log.warn({ err: err.message }, "Shot planning failed - keeping one visual per scene");
    }
  }

  // SHOW THE SOURCE: film the Wikipedia sentence that backs a fact (zoom + highlighter). Optional, never blocks.
  if (config.features?.sourceShots !== false && config.features?.sourceShotShare > 0) {
    let browser = null;
    try {
      const recorder = require("../sources/source-recorder");
      const outDir = path.join(config.storage.jobs, jobId, "assets");
      fs.mkdirSync(outDir, { recursive: true });
      const width = modeConfig?.resolution?.width ?? 1920;
      const height = modeConfig?.resolution?.height ?? 1080;
      const getBrowser = async () => { browser = browser || (await recorder.launchBrowser()); return browser; };
      const { scenes: sourced, summary: srcSummary } = await addSourceShots(finalScenes, {
        log,
        outDir,
        share: config.features.sourceShotShare,
        max: config.features.sourceShotMax,
        wiki: createWikipediaService({ http: axios, userAgent: config.wikimedia.userAgent, log }),
        // open web (Google, then DuckDuckGo) when Wikipedia has nothing that backs the narration
        web: config.features.webSources === false ? null : createWebSearch({ getBrowser, log }),
        webDelayMs: 1500,
        record: async (o) => {
          const b = await getBrowser();
          return recorder.recordSourceClip({ ...o, browser: b, width, height, outFps: modeConfig?.fps ?? 30, log });
        },
      });
      finalScenes = sourced;
      summary.sourceShots = srcSummary;
      if (srcSummary.recorded) log.info(srcSummary, "Source shots added");
    } catch (err) {
      log.warn({ err: err.message }, "Source shots failed - continuing without them");
    } finally {
      if (browser) { try { await browser.close(); } catch { /* ignore */ } }
    }
  }

  // MATCH SCORE: judge every shot against the words spoken over it, BEFORE anything is rendered; re-pick weak ones.
  if (config.features?.matchScore !== false) {
    try {
      const assetDir = path.join(config.storage.jobs, jobId, "assets");
      fs.mkdirSync(assetDir, { recursive: true });
      const { scenes: matched, match } = await matchReview(finalScenes, {
        apiKey: config.gemini?.apiKey,
        log,
        workDir: path.join(config.storage.jobs, jobId, "match"),
        usedIds,
        mode: options.matchMode || config.features.matchMode,
        maxRepairs: config.features.matchMaxRepairs,
        outW: modeConfig?.resolution?.width ?? 1920,
        outH: modeConfig?.resolution?.height ?? 1080,
        searchCandidates: (query) => fetchAssetCandidates(query, log),
        downloadCandidate: async (candidate, scn, tag) => {
          const ext = candidate.type === "video" ? "mp4" : "jpg";
          const localPath = path.join(assetDir, `scene_${tag}.${ext}`);
          try {
            await downloadAsset(candidate.url, localPath, log, candidate.type === "video" ? VIDEO_DOWNLOAD_TIMEOUT_MS : IMAGE_DOWNLOAD_TIMEOUT_MS, candidate.provider);
            return { ...candidate, localPath };
          } catch {
            return null;
          }
        },
      });
      finalScenes = matched;
      summary.match = match;
      if (onProgress) onProgress({ stage: "fetching_assets", percent: 100, message: `Match check: average ${match.average ?? "-"}, ${Math.round((match.idealShare || 0) * 100)}% ideal` });
    } catch (err) {
      log.warn({ err: err.message }, "Match score failed - keeping visuals as selected");
    }
  }

  // EDIT STYLE: transitions, in-shot effects and (next) 3D/motion graphics, decided once the visuals are final.
  if (options.editStyle) {
    try {
      summary.edit = { style: options.editStyle.id, ...planShotEffects(finalScenes, options.editStyle) };
      const post = [options.editStyle.fx.vignette ? "vignette=PI/6" : "", options.editStyle.fx.grain ? "noise=alls=7:allf=t" : ""].filter(Boolean).join(",");
      if (post) finalScenes.forEach((sc) => { if (Array.isArray(sc.shots) && sc.shots.length > 1) sc.editPost = post; });
      // one colour look per script, so every scene matches (VPOS_LOOK=none to turn off, or a look id to force one)
      const { resolveLook } = require("../editing/looks");
      const lookId = resolveLook(options.editStyle, finalScenes[0]?.fxSeed || "", config.features?.look === "auto" ? "" : config.features?.look);
      if (lookId) { finalScenes.forEach((sc) => { sc.look = lookId; }); summary.edit.look = lookId; }
      log.info(summary.edit, "Edit style applied");

      // 3D / motion graphics (stills floating in 3D, counting numbers, flipping titles)
      if (config.features?.motion3d !== false && config.features?.motionMax > 0) {
        let mBrowser = null;
        try {
          const recorder = require("../sources/source-recorder");
          const { recordMotionClip } = require("../motion/motion-recorder");
          const { applyMotionPass } = require("../motion/motion-pass");
          // Tier 1 AI cards: the model picks a data card (number, bars, ring, timeline...) for scenes the rules left bare
          if (config.features?.aiCards !== false) await require("../motion/card-spec").planCardSpecs(finalScenes, options.editStyle, config.gemini?.apiKey || "", log);
          const outDir = path.join(config.storage.jobs, jobId, "assets");
          fs.mkdirSync(outDir, { recursive: true });
          const mw = modeConfig?.resolution?.width ?? 1920;
          const mh = modeConfig?.resolution?.height ?? 1080;
          const { scenes: moved, summary: mSummary } = await applyMotionPass(finalScenes, {
            style: options.editStyle,
            log,
            outDir,
            max: config.features.motionMax,
            record: async (o) => {
              mBrowser = mBrowser || (await recorder.launchBrowser());
              return recordMotionClip({ ...o, browser: mBrowser, width: mw, height: mh, outFps: modeConfig?.fps ?? 30, log });
            },
          });
          moved.directorSummary = finalScenes.directorSummary;
          finalScenes = moved;
          summary.edit.motion = mSummary;
          if (mSummary.made) log.info(mSummary, "3D / motion clips added");
        } catch (err) {
          log.warn({ err: err.message }, "Motion pass failed - continuing without 3D clips");
        } finally {
          if (mBrowser) { try { await mBrowser.close(); } catch { /* ignore */ } }
        }
      }
    } catch (err) {
      log.warn({ err: err.message }, "Edit style failed - using default cuts");
    }
  }

  finalScenes.directorSummary = summary;
  return finalScenes;
}

// ─── "Swap this visual" helpers ───────────────────────────────────────────────

const ALTERNATIVES_MAX = 12;

/**
 * Ranked alternative visuals for one scene (images + videos), best match first.
 * `query` overrides the scene's own keywords (user typed what they want to see).
 * Never throws; returns [] when nothing is found or no providers are configured.
 */
async function findAlternativeCandidates(scene, { query = null, useWikimedia = true, excludeKeys = new Set(), log }) {
  const contract = scene.visualContract;
  const queries = query
    ? [String(query).trim().slice(0, 120)]
    : [contract?.assetFallback?.searchKeywords || scene.visualPrompt, contract?.assetFallback?.searchKeywordsFallback]
        .filter(Boolean)
        .filter((q, i, a) => a.indexOf(q) === i);
  const pool = [];
  const seen = new Set(excludeKeys);
  for (const q of queries) {
    const [videos, images] = await Promise.all([
      fetchVideoCandidates(q, log).catch(() => []),
      fetchStandardImageCandidates(q, log, useWikimedia).catch(() => []),
    ]);
    for (const c of [...images, ...videos]) {
      const key = `${c.provider}:${c.providerId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pool.push(c);
    }
  }
  const ranked = rankCandidates(pool, query ? { ...scene, searchKeywords: query, visualPrompt: query, visualContract: undefined } : scene);
  return ranked.slice(0, ALTERNATIVES_MAX);
}

/** Downloads a chosen candidate for a scene and returns a ready-to-render asset. */
async function downloadCandidateAsset(scene, candidate, jobId, log, tag = "swap") {
  const assetDir = path.join(config.storage.jobs, jobId, "assets");
  fs.mkdirSync(assetDir, { recursive: true });
  const ext = candidate.type === "video" ? "mp4" : "jpg";
  const localPath = path.join(assetDir, `scene_${scene.index}_${tag}_${Date.now()}.${ext}`);
  await downloadAsset(
    candidate.url,
    localPath,
    log,
    candidate.type === "video" ? VIDEO_DOWNLOAD_TIMEOUT_MS : IMAGE_DOWNLOAD_TIMEOUT_MS,
    candidate.provider,
  );
  return { ...candidate, localPath, source: "user_swap" };
}

module.exports = {
  fetchSceneAssets,
  fetchAllSceneAssets,
  resolveAssetStrategy,
  findAlternativeCandidates,
  downloadCandidateAsset,
};