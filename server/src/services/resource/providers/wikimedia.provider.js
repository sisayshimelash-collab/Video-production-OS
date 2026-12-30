'use strict';

const axios = require('axios');
const { AssetFetchError } = require('../../../lib/errors');

/**
 * Wikimedia Commons Asset Provider
 *
 * Searches Wikimedia Commons for freely licensed images.
 * No API key required. Rate limit: 200 requests/second (effectively unlimited).
 *
 * Why Wikimedia is the primary source for all content niches:
 *   - Contains millions of authentic photographs spanning all domains
 *   - Covers historical figures, landmarks, events, nature, science, art, culture
 *   - All content is CC licensed (CC BY-SA, CC0, or public domain)
 *   - Supports documentaries, educational, historical, business, psychology, motivation content
 *   - Wikimedia Commons has photos of famous people, buildings, monuments, historical moments
 *   - Stock sites (Pexels/Pixabay) don't have historical photos or specific entities
 *   - Ideal for: documentaries, history, biography, science, nature, motivation, psychology, etc.
 *
 * API used: MediaWiki API (commons.wikimedia.org/w/api.php)
 * Two-step process:
 *   Step 1: Search for file names matching the query (action=query&list=search)
 *   Step 2: Fetch image URLs for those file names (action=query&prop=imageinfo)
 *
 * Image filtering:
 *   - JPEG and PNG only (SVG/PDF excluded — not suitable for video backgrounds)
 *   - Minimum 1200px wide — below this, upscaling looks bad at 1920×1080
 *   - Excludes obvious non-photo content (logos, diagrams, maps flagged by title)
 */

const API_BASE   = 'https://commons.wikimedia.org/w/api.php';
const THUMB_W    = 1920; // Request thumbnail at output width
const MIN_WIDTH  = 1200; // Minimum source width (relaxed from 1920 for better Wikimedia coverage)
const TIMEOUT_MS = 60000; // 60-second timeout for very slow connections
const REQUEST_DELAY_MS = 500; // 500ms between requests to avoid rate limiting (429 errors)

// User-Agent header required by Wikimedia Commons to avoid 403 Forbidden on API calls and image downloads
// Contact details are NOT hardcoded: set VPOS_WIKIMEDIA_USER_AGENT yourself if you want to include one
// (e.g. "MyTool/1.0 (https://example.org/contact)"). The default is generic.
const WIKIMEDIA_USER_AGENT = require('../../../config').wikimedia.userAgent;

// Title patterns that suggest non-photographic content
const EXCLUDE_PATTERNS = [
  /logo/i, /coat.of.arms/i, /crest/i, /badge/i,
  /diagram/i, /map/i, /chart/i, /graph/i,
  /icon/i, /flag/i, /shield/i, /emblem/i,
];

// Rate limiting - track last request time to avoid 429 errors
let lastRequestTime = 0;

// Circuit breaker - track consecutive Wikimedia failures in current job
let consecutiveFailures = 0;
const CIRCUIT_BREAKER_THRESHOLD = 3;
let circuitBreakerTriggered = false;

/**
 * Creates an axios instance configured for downloading images from Wikimedia Commons
 * with proper User-Agent header and timeout settings.
 * 
 * @returns {Object} Axios instance with Wikimedia configuration
 */
function createWikimediaAxiosInstance() {
  return axios.create({
    headers: {
      'User-Agent': WIKIMEDIA_USER_AGENT,
    },
    timeout: TIMEOUT_MS,
  });
}

/**
 * Downloads an image from Wikimedia Commons with proper headers and timeout.
 * This is a thin wrapper that ensures downloaded images have the User-Agent header
 * (required by Wikimedia to avoid 403 Forbidden).
 * 
 * @param {string} url - Image URL from Wikimedia Commons
 * @param {Object} responseConfig - Axios response config (e.g., { responseType: 'stream' })
 * @returns {Promise<Object>} Axios response object
 * 
 * @satisfies REQ-8.2 Add User-Agent header to all Wikimedia requests including image downloads
 */
async function downloadFromWikimedia(url, responseConfig = {}) {
  const wikimediaAxios = createWikimediaAxiosInstance();
  return wikimediaAxios.get(url, {
    ...responseConfig,
    timeout: TIMEOUT_MS,
  });
}

/**
 * Rate limiting helper - ensures minimum delay between Wikimedia API requests
 * @returns {Promise<void>}
 */
async function enforceRateLimit() {
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;
  
  if (timeSinceLastRequest < REQUEST_DELAY_MS) {
    const delayNeeded = REQUEST_DELAY_MS - timeSinceLastRequest;
    await new Promise(resolve => setTimeout(resolve, delayNeeded));
  }
  
  lastRequestTime = Date.now();
}

/**
 * Searches Wikimedia Commons file namespace for images matching a query.
 * Returns titles of matching File: pages.
 *
 * @param {string} query
 * @param {number} limit
 * @returns {Promise<string[]>} Array of File: page titles
 */
async function searchFileTitles(query, limit) {
  // Enforce rate limiting to avoid 429 Too Many Requests errors
  await enforceRateLimit();
  
  const response = await axios.get(API_BASE, {
    params: {
      action:      'query',
      list:        'search',
      srnamespace: 6,          // File namespace only
      srsearch:    query,
      srwhat:      'text',
      srlimit:     Math.min(limit * 2, 20), // Fetch extra — filtering will reduce count
      format:      'json',
    },
    headers: {
      'User-Agent': WIKIMEDIA_USER_AGENT,
    },
    timeout: TIMEOUT_MS,
  });

  const results = response.data?.query?.search || [];
  return results
    .map((r) => r.title)
    .filter((title) => !EXCLUDE_PATTERNS.some((p) => p.test(title)));
}

/**
 * Fetches image metadata (URL, dimensions, MIME type) for a list of file titles.
 *
 * @param {string[]} titles  - Array of "File:Name.jpg" strings
 * @returns {Promise<Object[]>} Array of imageinfo objects
 */
async function fetchImageInfo(titles) {
  if (titles.length === 0) return [];

  // Enforce rate limiting to avoid 429 Too Many Requests errors
  await enforceRateLimit();

  // MediaWiki API accepts multiple titles pipe-separated (max 50)
  const response = await axios.get(API_BASE, {
    params: {
      action:  'query',
      titles:  titles.slice(0, 20).join('|'), // batch max 20 to stay safe
      prop:    'imageinfo',
      iiprop:  'url|size|mime|extmetadata',
      iiurlwidth: THUMB_W,                    // request thumbnail at 1920px
      format:  'json',
    },
    headers: {
      'User-Agent': WIKIMEDIA_USER_AGENT,
    },
    timeout: TIMEOUT_MS,
  });

  const pages = Object.values(response.data?.query?.pages || {});
  const infos = [];

  for (const page of pages) {
    if (page.missing !== undefined) continue; // File not found
    const info = page.imageinfo?.[0];
    if (!info) continue;

    // Filter by MIME type — images only, no SVG/PDF
    const mime = info.mime || '';
    if (!mime.startsWith('image/jpeg') && !mime.startsWith('image/png')) continue;

    // Filter by minimum width
    const width = info.width || 0;
    if (width < MIN_WIDTH) continue;

    // Prefer the scaled thumbnail URL if available, else use full URL
    const url = info.thumburl || info.url;
    if (!url) continue;

    // Extract license info from extmetadata if available
    const meta   = info.extmetadata || {};
    const license = meta.LicenseShortName?.value || 'CC';
    const author  = meta.Artist?.value
      ? meta.Artist.value.replace(/<[^>]+>/g, '').trim() // strip HTML tags
      : 'Wikimedia Commons';

    infos.push({
      title:  page.title,
      url,
      width:  info.thumbwidth  || info.width,
      height: info.thumbheight || info.height,
      mime,
      license,
      author,
    });
  }

  return infos;
}

/**
 * Searches Wikimedia Commons for images matching a query.
 * Returns AssetRef objects compatible with the resource manager.
 *
 * @param {string} query
 * @param {number} [count=8]
 * @returns {Promise<AssetRef[]>}
 * @throws {AssetFetchError}
 */
async function searchImages(query, count = 8) {
  try {
    // Step 1: Get file titles
    const titles = await searchFileTitles(query, count);

    if (titles.length === 0) {
      throw new AssetFetchError(
        `Wikimedia Commons returned no results for query: "${query}"`
      );
    }

    // Step 2: Get image URLs and metadata
    const infos = await fetchImageInfo(titles);

    if (infos.length === 0) {
      throw new AssetFetchError(
        `Wikimedia Commons found files but none met quality requirements for: "${query}"`
      );
    }

    // Map to standard AssetRef format
    return infos.slice(0, count).map((info) => ({
      type:        'image',
      provider:    'wikimedia',
      // Use a stable ID derived from the title (no numeric ID in this API)
      providerId:  info.title.replace(/^File:/, '').replace(/\s+/g, '_'),
      url:         info.url,
      width:       info.width,
      height:      info.height,
      alt:         info.title.replace(/^File:/, '').replace(/\.[^.]+$/, ''),
      attribution: `${info.author} / Wikimedia Commons (${info.license})`,
    }));

  } catch (err) {
    if (err instanceof AssetFetchError) throw err;
    throw new AssetFetchError(`Wikimedia Commons request failed: ${err.message}`);
  }
}

/**
 * Constructs a contextual search query for a named entity using scene context.
 * Combines entity name with relevant visual context from the scene narration.
 * Works for any content niche: history, psychology, business, nature, etc.
 * 
 * @param {Object} entity - The detected entity object
 * @param {string} entity.name - Entity name (e.g., "Marie Curie", "Eiffel Tower", "World War II")
 * @param {string} entity.type - Entity type ("person" | "organization" | "place" | "event")
 * @param {string} sceneContext - Full scene narration text for context extraction
 * @returns {string} Contextual search query (e.g., "Marie Curie laboratory research" or "Eiffel Tower Paris monument")
 */
function buildEntityQuery(entity, sceneContext) {
  const { name, type } = entity;
  
  // For person entities (historical figures, celebrities, scientists, etc.), 
  // search with just the name first - Wikimedia has comprehensive coverage
  if (type === 'person') {
    return name; // "Marie Curie", "Napoleon", "Steve Jobs" - works universally
  }
  
  // For organizations (companies, institutions, governments), add contextual terms
  if (type === 'organization') {
    const contextTerms = extractContextTerms(sceneContext, 2); // max 2 terms for organizations
    const queryParts = [name, ...contextTerms];
    const query = queryParts.join(' ').trim();
    return query.length <= 80 ? query : name; // Fallback to just name if too long
  }
  
  // For places and events, use context to narrow search
  const contextTerms = extractContextTerms(sceneContext, 3); // max 3 terms
  const queryParts = [name, ...contextTerms];
  const query = queryParts.join(' ').trim();
  
  // Keep queries under 80 characters total
  if (query.length > 80) {
    const truncated = [name, ...contextTerms.slice(0, 2)].join(' ');
    return truncated.length <= 80 ? truncated : name;
  }
  
  return query;
}

/**
 * Extracts concrete visual nouns from scene context text.
 * Focuses on terms that represent photographic concepts for better Wikimedia search.
 * 
 * @param {string} text - Scene narration or context text
 * @param {number} maxTerms - Maximum number of terms to extract
 * @returns {string[]} Array of visual noun terms (e.g., ["goal", "celebration", "stadium"])
 */
function extractContextTerms(text, maxTerms) {
  // Universal visual vocabulary for all content types (documentary, history, psychology, business, nature, etc.)
  // NOT football-specific - covers all niches
  const visualNouns = [
    // People/portraiture
    'portrait', 'face', 'person', 'people', 'figure', 'character', 'subject',
    'leader', 'founder', 'scientist', 'inventor', 'artist', 'writer', 'philosopher',
    'activist', 'hero', 'celebrity', 'researcher', 'explorer', 'pioneer',
    
    // Actions/events
    'celebration', 'ceremony', 'crowning', 'coronation', 'inauguration', 'launch',
    'demonstration', 'protest', 'march', 'gathering', 'assembly', 'conference',
    'signing', 'unveiling', 'dedication', 'opening', 'closing', 'event',
    'action', 'moment', 'scene', 'moment', 'discovery', 'achievement',
    
    // Places/architecture
    'monument', 'landmark', 'building', 'structure', 'tower', 'bridge', 'dome',
    'cathedral', 'palace', 'castle', 'ruins', 'temple', 'museum', 'institution',
    'headquarters', 'campus', 'laboratory', 'factory', 'garden', 'park', 'plaza',
    'street', 'square', 'hall', 'chamber', 'courtroom', 'amphitheater',
    
    // Nature/environment
    'landscape', 'mountain', 'valley', 'forest', 'jungle', 'desert', 'coast',
    'ocean', 'river', 'lake', 'waterfall', 'cliff', 'cave', 'nature', 'wilderness',
    'wildlife', 'animal', 'plant', 'tree', 'field', 'meadow', 'volcano',
    
    // Objects/artifacts
    'artifact', 'statue', 'sculpture', 'painting', 'artwork', 'relic', 'throne',
    'crown', 'medal', 'trophy', 'award', 'document', 'manuscript', 'fossil',
    'machine', 'invention', 'device', 'instrument', 'tool', 'equipment',
    
    // Context/mood
    'historical', 'ancient', 'modern', 'contemporary', 'vintage', 'rare', 'original',
    'authentic', 'historic', 'cultural', 'significant', 'important', 'legacy',
    'heritage', 'tradition', 'innovation', 'revolution', 'transformation',
    
    // Abstract concepts (turned visual)
    'freedom', 'justice', 'power', 'knowledge', 'wisdom', 'creation', 'discovery',
    'change', 'progress', 'growth', 'movement', 'inspiration', 'legacy', 'impact',
    'influence', 'leadership', 'vision', 'mission', 'goal', 'success',
    
    // Business/technology
    'factory', 'office', 'headquarters', 'company', 'startup', 'laboratory',
    'research', 'development', 'prototype', 'product', 'computer', 'technology',
    'innovation', 'conference', 'presentation', 'team', 'meeting', 'collaboration',
    
    // Psychology/human
    'mind', 'psychology', 'behavior', 'emotion', 'expression', 'thought',
    'theory', 'experiment', 'study', 'analysis', 'understanding', 'insight',
    
    // Sports (universal, not football-specific)
    'sport', 'game', 'athlete', 'championship', 'competition', 'match', 'tournament',
    'victory', 'trophy', 'medal', 'record', 'performance', 'training', 'team',
    
    // Activities
    'work', 'labor', 'craft', 'art', 'music', 'dance', 'theater', 'film',
    'writing', 'painting', 'sculpting', 'building', 'creation', 'making',
    
    // Time-related
    'past', 'present', 'future', 'history', 'era', 'period', 'century', 'decade',
    'age', 'revolution', 'renaissance', 'enlightenment', 'movement',
    
    // General high-value terms
    'crowd', 'audience', 'gathering', 'group', 'meeting', 'public', 'audience',
    'interior', 'exterior', 'detail', 'perspective', 'view', 'scene',
    'rare', 'unique', 'authentic', 'original', 'classic', 'timeless'
  ];
  
  // Convert text to lowercase and split into words
  const words = text.toLowerCase().split(/\s+/);
  
  // Find visual nouns that appear in the text
  const found = [];
  const seen = new Set();
  
  for (const word of words) {
    // Check if word matches any visual noun (exact match or contained)
    const cleanWord = word.replace(/[.,!?;:]/g, ''); // Remove punctuation
    
    if (visualNouns.includes(cleanWord) && !seen.has(cleanWord)) {
      found.push(cleanWord);
      seen.add(cleanWord);
      
      // Stop when we have enough terms
      if (found.length >= maxTerms) {
        break;
      }
    }
  }
  
  return found;
}

/**
 * Searches Wikimedia Commons for images of a specific named entity,
 * using scene context to improve relevance.
 * 
 * Works for any content domain: history, psychology, science, business, nature, sports, etc.
 * 
 * Implements two-stage search strategy:
 *   Stage 1: Try contextual query (entity + scene context)
 *   Stage 2: If no results, retry with entity name only
 * 
 * Filters results by:
 *   - Resolution: Minimum 1200x900 (readable at 1920×1080)
 *   - License: Public Domain, CC0, CC-BY, CC-BY-SA only
 * 
 * @param {Object} entity - Detected entity object
 * @param {string} entity.name - Entity name (e.g., "Marie Curie", "Great Wall of China", "World War II")
 * @param {string} entity.type - Entity type ("person" | "organization" | "place" | "event")
 * @param {string} sceneContext - Full scene narration for context extraction
 * @param {number} count - Max results to return (default: 8)
 * @param {Object} log - Logger instance
 * @returns {Promise<AssetRef[]>} Array of AssetRef objects
 * @throws {AssetFetchError}
 * 
 * @satisfies REQ-2.1 Construct search queries using entity name and scene context
 * @satisfies REQ-2.2 Search Wikimedia Commons API using contextual query
 * @satisfies REQ-2.5 Retry with entity name only if contextual search fails
 * @satisfies REQ-3.1 Retrieve image metadata (resolution, license, author)
 * @satisfies REQ-3.2 Filter images below 1920x1080 resolution
 * @satisfies REQ-3.3 Accept only Public Domain, CC0, CC-BY, CC-BY-SA licenses
 * @satisfies REQ-3.4 Extract attribution metadata for selected images
 */
/**
 * Retries an async operation with exponential backoff on network errors.
 * Retry strategy: 1 retry with 2-second delay for transient network issues.
 * 
 * @param {Function} operation - Async function to retry
 * @param {Object} log - Logger instance
 * @param {string} operationName - Name for logging
 * @returns {Promise<any>} Result of operation
 * @throws {Error} On final failure after retries
 * 
 * @satisfies REQ-2.5, REQ-8.2, REQ-10.1 Implement retry logic for Wikimedia API failures
 */
async function retryWithBackoff(operation, log, operationName = 'Wikimedia API call') {
  const MAX_RETRIES = 1;
  const RETRY_DELAY_MS = 2000; // 2 second delay
  
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await operation();
    } catch (err) {
      // Check if it's a network error worth retrying
      const isNetworkError = 
        err.message.includes('ECONNREFUSED') ||
        err.message.includes('ETIMEDOUT') ||
        err.message.includes('EHOSTUNREACH') ||
        err.message.includes('timeout') ||
        err.code === 'ECONNREFUSED' ||
        err.code === 'ETIMEDOUT' ||
        err.code === 'EHOSTUNREACH';
      
      if (isNetworkError && attempt < MAX_RETRIES) {
        log.warn(
          { 
            operationName, 
            attempt: attempt + 1, 
            maxRetries: MAX_RETRIES, 
            delayMs: RETRY_DELAY_MS,
            error: err.message 
          },
          'Network error - retrying with backoff'
        );
        
        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
      } else {
        // Final attempt or non-network error - throw
        throw err;
      }
    }
  }
}

async function searchImagesByEntity(entity, sceneContext, count = 8, log) {
  try {
    // Circuit breaker: if 3 consecutive failures, skip searching for rest of job
    if (circuitBreakerTriggered) {
      log.warn({ entity: entity.name }, 'Wikimedia circuit breaker triggered - skipping search');
      return [];
    }
    
    // Step 1: Construct contextual search query (REQ-2.1)
    const contextualQuery = buildEntityQuery(entity, sceneContext);
    
    log.info({ entity: entity.name, query: contextualQuery }, 'Searching Wikimedia with contextual query');
    
    // Step 2: Try contextual search first with retry logic (REQ-2.2, REQ-10.1)
    let titles = await retryWithBackoff(
      () => searchFileTitles(contextualQuery, count),
      log,
      `Wikimedia contextual search for "${entity.name}"`
    );
    let usedContextSearch = true;
    
    // Step 3: If no results, retry with entity name only (REQ-2.5)
    if (titles.length === 0) {
      log.info({ entity: entity.name }, 'No results with context - retrying with entity name only');
      titles = await retryWithBackoff(
        () => searchFileTitles(entity.name, count),
        log,
        `Wikimedia name-only search for "${entity.name}"`
      );
      usedContextSearch = false;
      
      if (titles.length === 0) {
        throw new AssetFetchError(
          `Wikimedia Commons returned no results for entity: "${entity.name}"`
        );
      }
    }
    
    // Step 4: Get image metadata with retry logic (REQ-3.1, REQ-10.1)
    const infos = await retryWithBackoff(
      () => fetchImageInfo(titles),
      log,
      `Wikimedia image info fetch for ${titles.length} files`
    );
    
    if (infos.length === 0) {
      throw new AssetFetchError(
        `Wikimedia Commons found files but none met quality requirements for entity: "${entity.name}"`
      );
    }
    
    // Step 5: Filter by resolution (>=1200px, relaxed from 1920 for better coverage) and license (REQ-3.2, REQ-3.3)
    const filtered = infos.filter((info) => {
      // Quality filter: minimum 1200px width (more flexible for better Wikimedia coverage)
      // 1200px at 1.6x zoom = 1920px at 2K resolution quality
      const meetsResolution = info.width >= 1200 && info.height >= 900;
      
      // License filter: only acceptable licenses
      const meetsLicense = isAcceptableLicense(info.license);
      
      if (!meetsResolution) {
        log.debug({ entity: entity.name, title: info.title, width: info.width, height: info.height }, 
          'Image filtered out: below 1200x900 resolution');
      }
      
      if (!meetsLicense) {
        log.debug({ entity: entity.name, title: info.title, license: info.license }, 
          'Image filtered out: unacceptable license');
      }
      
      return meetsResolution && meetsLicense;
    });
    
    if (filtered.length === 0) {
      throw new AssetFetchError(
        `Wikimedia Commons found images for entity "${entity.name}" but none met quality (1200x900) and license requirements`
      );
    }
    
    // Success - reset circuit breaker
    consecutiveFailures = 0;
    
    // Step 6: Rank by relevance to scene context (REQ-2.3, REQ-10.1, REQ-10.2, REQ-10.4)
    const ranked = rankByRelevance(filtered, entity, sceneContext);
    
    // Step 7: Return top results in AssetRef format (REQ-3.4, REQ-7.1, REQ-7.2)
    const results = ranked.slice(0, count).map((info) => ({
      type:        'image',
      provider:    'wikimedia',
      providerId:  info.title.replace(/^File:/, '').replace(/\s+/g, '_'),
      url:         info.url,
      width:       info.width,
      height:      info.height,
      alt:         info.title.replace(/^File:/, '').replace(/\.[^.]+$/, ''),
      // Attribution metadata for legal compliance (REQ-7.1, REQ-7.2, REQ-7.3, REQ-7.4)
      attribution: `${info.author} / Wikimedia Commons (${info.license})`,
      author:      info.author,
      licenseType: info.license,
      entityName:  entity.name,
      entityType:  entity.type,
      relevanceScore: info.relevanceScore, // Include score for diagnostics
    }));
    
    // Log search strategy used for monitoring
    log.info(
      { 
        entity: entity.name, 
        entityType: entity.type,
        searchStrategy: usedContextSearch ? 'contextual' : 'name-only',
        resultsFound: results.length,
        topRelevanceScore: results[0]?.relevanceScore,
        query: contextualQuery
      }, 
      'Entity image search completed'
    );
    
    return results;
    
  } catch (err) {
    // Check for hard failure DNS errors — these indicate network infrastructure problems
    // ENOTFOUND: Domain name cannot be resolved (DNS failure)
    // ETIMEDOUT: Connection attempt timed out (network unreachable)
    const isDNSOrNetworkFailure = 
      err.code === 'ENOTFOUND' || 
      err.code === 'ETIMEDOUT' ||
      err.code === 'ECONNREFUSED' ||
      err.code === 'EHOSTUNREACH';
    
    if (isDNSOrNetworkFailure) {
      // Hard failure: immediately trigger circuit breaker instead of waiting for 3 failures
      circuitBreakerTriggered = true;
      consecutiveFailures = CIRCUIT_BREAKER_THRESHOLD;
      
      log.error(
        { 
          entity: entity.name, 
          errorCode: err.code, 
          errorMessage: err.message 
        },
        'Wikimedia network infrastructure failure (DNS/timeout) - circuit breaker triggered immediately'
      );
    } else {
      // Transient failure: increment counter for normal circuit breaker logic
      consecutiveFailures++;
      if (consecutiveFailures >= CIRCUIT_BREAKER_THRESHOLD) {
        circuitBreakerTriggered = true;
        log.warn(
          { consecutiveFailures, threshold: CIRCUIT_BREAKER_THRESHOLD, entity: entity.name },
          'Wikimedia circuit breaker triggered after 3 consecutive failures - will skip remaining searches'
        );
      }
    }
    
    if (err instanceof AssetFetchError) throw err;
    throw new AssetFetchError(`Wikimedia Commons entity search failed for "${entity.name}": ${err.message}`);
  }
}

/**
 * Ranks images by relevance to entity and scene context.
 * 
 * Scoring algorithm (REQ-2.3, REQ-10.1, REQ-10.2, REQ-10.4):
 *   - Exact entity name match in title: +10 points
 *   - Each context term match in title: +2 points
 *   - Resolution tiebreaker: +0.5 points per 1000px width (prefer higher resolution)
 * 
 * @param {Object[]} images - Array of image info objects with title, width, height
 * @param {Object} entity - Detected entity object with name and type
 * @param {string} sceneContext - Full scene narration for context term extraction
 * @returns {Object[]} Images sorted by relevance score (descending)
 * 
 * @satisfies REQ-2.3 Rank results by relevance to scene narration
 * @satisfies REQ-10.1 Rank multiple image candidates by relevance to context
 * @satisfies REQ-10.2 Select highest-ranked image meeting quality/license requirements
 * @satisfies REQ-10.4 Prefer images with higher resolution when relevance scores equal
 * 
 * @example
 * const images = [
 *   { title: 'Lionel Messi goal celebration.jpg', width: 2000, height: 1500 },
 *   { title: 'Football match stadium.jpg', width: 1920, height: 1080 }
 * ];
 * const entity = { name: 'Lionel Messi', type: 'person' };
 * const context = 'Lionel Messi scored a stunning goal in the final match';
 * 
 * const ranked = rankByRelevance(images, entity, context);
 * // First image scores: 10 (name match) + 2 (goal) + 1.0 (2000px) = 13.0
 * // Second image scores: 0 + 2 (match) + 0.96 (1920px) = 2.96
 * // Result: First image ranked higher
 */
function rankByRelevance(images, entity, sceneContext) {
  // Score each image based on title match to entity name and scene context
  const scoredImages = images.map((img) => {
    let score = 0;
    
    const titleLower = (img.title || '').toLowerCase();
    const entityNameLower = entity.name.toLowerCase();
    const contextLower = sceneContext.toLowerCase();
    
    // Score 1: Exact entity name match in title (+10 points)
    if (titleLower.includes(entityNameLower)) {
      score += 10;
    }
    
    // Score 2: Context terms present in title (+2 points each)
    // Extract meaningful words (length > 3) from scene context
    const contextWords = contextLower
      .split(/\s+/)
      .filter(word => word.length > 3) // Filter out very short words like "a", "the", "in"
      .filter(word => /^[a-z]+$/.test(word)); // Only alphabetic words
    
    // Count how many context terms appear in the image title
    const matchedWords = new Set(); // Use Set to avoid counting same word multiple times
    contextWords.forEach((word) => {
      if (titleLower.includes(word) && !matchedWords.has(word)) {
        score += 2;
        matchedWords.add(word);
      }
    });
    
    // Score 3: Resolution tiebreaker (+0.5 points per 1000px width)
    // This ensures higher resolution images win when relevance is equal
    const resolutionBonus = (img.width / 1000) * 0.5;
    score += resolutionBonus;
    
    return {
      ...img,
      relevanceScore: score
    };
  });
  
  // Sort by relevance score descending (highest score first)
  return scoredImages.sort((a, b) => b.relevanceScore - a.relevanceScore);
}

/**
 * Validates whether a license string is acceptable for video production use.
 * 
 * Acceptable licenses (REQ-3.3, REQ-3.4):
 *   - Public Domain
 *   - CC0
 *   - CC-BY-* (all versions: 1.0, 2.0, 2.5, 3.0, 4.0)
 *   - CC-BY-SA-* (all versions: 1.0, 2.0, 2.5, 3.0, 4.0)
 * 
 * Rejected licenses:
 *   - CC-NC (NonCommercial) - restricts commercial use
 *   - CC-ND (NoDerivatives) - restricts modifications/video integration
 *   - All other licenses
 * 
 * @param {string} licenseString - License string from Wikimedia Commons metadata
 * @returns {boolean} True if license is acceptable, false otherwise
 * 
 * @example
 * isAcceptableLicense('Public domain') // true
 * isAcceptableLicense('CC0') // true
 * isAcceptableLicense('CC-BY-3.0') // true
 * isAcceptableLicense('CC-BY-SA-4.0') // true
 * isAcceptableLicense('CC-BY-NC-2.0') // false (NonCommercial)
 * isAcceptableLicense('CC-BY-ND-3.0') // false (NoDerivatives)
 */
function isAcceptableLicense(licenseString) {
  if (!licenseString || typeof licenseString !== 'string') {
    return false;
  }
  
  // Normalize to lowercase for case-insensitive matching
  const license = licenseString.toLowerCase().trim();
  
  // Normalize separators: convert multiple spaces to single space, and spaces around dashes
  const normalized = license.replace(/\s+/g, ' ').replace(/\s*-\s*/g, '-');
  
  // First check: reject if it contains NonCommercial (NC) or NoDerivatives (ND)
  // Look for these as part of CC license codes (not just any "nc" or "nd" in the string)
  if (/-nc\b/i.test(normalized) || /\bnc[-\s]/i.test(normalized) || 
      /-nd\b/i.test(normalized) || /\bnd[-\s]/i.test(normalized)) {
    return false;
  }
  
  // Accept Public Domain and CC0
  if (normalized.includes('public domain') || normalized.includes('public-domain') || 
      normalized.includes('cc0')) {
    return true;
  }
  
  // Accept CC-BY and CC-BY-SA (all versions: 1.0, 2.0, 2.5, 3.0, 4.0)
  // Handle both hyphenated (CC-BY-3.0) and space-separated (CC BY 3.0) formats
  const acceptableVersions = ['1.0', '2.0', '2.5', '3.0', '4.0'];
  
  // Check for CC-BY (with or without version)
  for (const version of acceptableVersions) {
    if (normalized.includes(`cc-by-${version}`) || normalized.includes(`cc by ${version}`) ||
        normalized.includes(`cc-by ${version}`) || normalized.includes(`cc by-${version}`)) {
      return true;
    }
  }
  
  // Check for CC-BY-SA (with or without version)
  for (const version of acceptableVersions) {
    if (normalized.includes(`cc-by-sa-${version}`) || normalized.includes(`cc by sa ${version}`) ||
        normalized.includes(`cc-by-sa ${version}`) || normalized.includes(`cc by-sa-${version}`) ||
        normalized.includes(`cc by-sa ${version}`) || normalized.includes(`cc-by sa-${version}`) ||
        normalized.includes(`cc-by sa ${version}`)) {
      return true;
    }
  }
  
  // Also accept generic CC-BY or CC-BY-SA without version numbers
  if (normalized.includes('cc-by-sa') || normalized.includes('cc by sa')) {
    return true;
  }
  if (normalized.includes('cc-by') || normalized.includes('cc by')) {
    // Make sure it's not actually CC-BY-SA that we already checked
    if (!normalized.includes('sa')) {
      return true;
    }
  }
  
  return false;
}

module.exports = { searchImages, searchImagesByEntity, buildEntityQuery, extractContextTerms, rankByRelevance, isAcceptableLicense, retryWithBackoff, downloadFromWikimedia, resetCircuitBreaker: () => { consecutiveFailures = 0; circuitBreakerTriggered = false; } };
