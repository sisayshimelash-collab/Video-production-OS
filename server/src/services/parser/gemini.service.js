"use strict";

const { buildLocalPrompt } = require("./prompt.service");
const { buildTwoPassPrompt, validateKeywords, stripStyleTerms, STYLE_TERM_BLOCKLIST } = require("./two-pass-prompt");

/**
 * Gemini Scene Intelligence Service (TWO-PASS PIPELINE)
 *
 * Makes ONE API call per job — sends the full script + all scene texts.
 * 
 * NEW ARCHITECTURE: Two-pass keyword generation
 * 
 * PASS 1 (Gemini): Global script understanding → recurring subjects + per-scene keywords
 * - Analyzes FULL script for narrative arc, tone, recurring visual subjects
 * - Generates CANONICAL keywords for recurring subjects (used across all scenes)
 * - Outputs primary + fallback keywords per scene WITH global context
 * - Returns asset_type routing: "stock_photo_video" vs "primitive"
 * 
 * PASS 2 (Pipeline): Scene split + asset resolution (NO additional Gemini calls)
 * - Attaches Pass 1 keywords to each scene object
 * - Routes primitives vs stock search based on asset_type
 * - Falls back from keywords_primary → keywords_fallback if search fails
 * - Validates keywords against abstract/emotion blocklist
 *
 * Returns a structured visual contract per scene, not just a search string.
 *
 * Each scene contract tells the pipeline:
 *   - visualPrimitive: what TYPE of visual to produce
 *   - componentData:   structured data for programmatic primitives
 *   - assetFallback:   search query + style when stock footage is used
 *   - emotionalPeak:   true = graphics-first, never depend on stock footage
 *
 * Visual primitive types:
 *   'stock'            — fetch from Pexels/Pixabay (default narrative scenes)
 *   'stat_card'        — animated number counter (goals, years, wins, etc.)
 *   'comparison_chart' — side-by-side bar chart (player A vs player B)
 *   'quote_card'       — pull-quote with attribution
 *   'timeline_card'    — single milestone on a timeline
 *   'image_pan'        — Ken Burns effect on a fetched image (historical scenes)
 *
 * Fallback chain:
 *   Gemini succeeds  → structured contract per scene
 *   Gemini fails     → local domain engine fills visualPrompt, primitive = 'stock'
 *   Pipeline NEVER fails because of this service.
 */

const GEMINI_MODEL_CHAIN = [
  "gemini-2.5-flash",      // Primary (most capable)
  "gemini-3.1-flash-lite", // Fallback (lighter, more available)
  "gemini-3.5-flash",      // Fallback (alternative)
  "gemini-2.0-flash",      // Fallback (older but reliable)
];

// ─── Prompt builder ───────────────────────────────────────────────────────────

function buildGeminiPrompt(fullScript, scenes, narrativeContext = null, customPrompt = null) {
  const sceneList = scenes
    .map((s, i) => `Scene ${i + 1}: ${s.text}`)
    .join("\n");

  // ═══════════════════════════════════════════════════════════════
  // IF/ELSE: Custom Prompt Mode vs Default System Prompt
  // ═══════════════════════════════════════════════════════════════
  
  console.log('🔍 Gemini Service - buildGeminiPrompt called:', {
    hasCustomPrompt: !!(customPrompt && customPrompt.trim().length > 0),
    customPromptLength: customPrompt?.trim().length || 0,
    customPromptPreview: customPrompt ? customPrompt.trim().substring(0, 100) + '...' : null
  });
  
  if (customPrompt && customPrompt.trim().length > 0) {
    // ────────────────────────────────────────────────────────────
    // CUSTOM PROMPT MODE - Use ONLY user's instructions
    // ────────────────────────────────────────────────────────────
    return `
═══════════════════════════════════════════════════════════════
🎯 CUSTOM PROMPT MODE
═══════════════════════════════════════════════════════════════

You are following USER-PROVIDED INSTRUCTIONS ONLY.
Ignore all default system behaviors and rules.
Follow the user's instructions EXACTLY as written below.

USER INSTRUCTIONS:
${customPrompt.trim()}

═══════════════════════════════════════════════════════════════
SCRIPT CONTEXT:
═══════════════════════════════════════════════════════════════

"""
${fullScript.slice(0, 3000)}${fullScript.length > 3000 ? "\n[...script continues...]" : ""}
"""

═══════════════════════════════════════════════════════════════
SCENES TO PROCESS:
═══════════════════════════════════════════════════════════════

${sceneList}

═══════════════════════════════════════════════════════════════
OUTPUT FORMAT (REQUIRED):
═══════════════════════════════════════════════════════════════

Return ONLY valid JSON array format (no markdown, no code blocks):

[
  {
    "scene": 1,
    "visualPrimitive": "stock",
    "emotionalPeak": false,
    "entityReference": false,
    "entityName": null,
    "assetFallback": {
      "searchKeywords": "your keywords here based on user instructions",
      "searchKeywordsFallback": "fallback keywords",
      "styleProfile": "bright_documentary"
    }
  },
  ...
]

CRITICAL REMINDERS:
- Follow user instructions EXACTLY
- ${customPrompt.includes('NEVER') || customPrompt.includes('Never') ? 'Pay special attention to NEVER rules in user instructions' : ''}
- ${customPrompt.includes('ONLY') || customPrompt.includes('Only') ? 'Pay special attention to ONLY rules in user instructions' : ''}
- Output valid JSON only (no extra text)
`;
  } else {
    // ────────────────────────────────────────────────────────────
    // DEFAULT SYSTEM PROMPT - Simple and Effective
    // ────────────────────────────────────────────────────────────

  return `You are generating stock visual search keywords for a video production system.

Your job is to create searchable keywords that will find relevant images and videos on stock sites (Pexels, Pixabay, Unsplash).

CRITICAL RULES:
1. Use 3-5 words per keyword phrase
2. Be concrete and visual (not abstract)
3. Use terms that stock sites actually have
4. Match the scene's content and mood

FOR EACH SCENE, OUTPUT:
- primaryKeywords: specific, descriptive phrase (NO real names)
- fallbackKeywords: alternative phrase if primary fails (NO real names)
- entityReference: boolean - true if scene mentions a real named person/place/organization
- entityName: string or null - the actual entity name if entityReference is true

AVOID IN KEYWORDS:
- Person names (use "historical figure" instead)
- Place names (use "landmark" or "location" instead)
- Organization names (use "company" or "institution" instead)
- Abstract concepts (use visible elements instead)
- Single words (too broad)
- Phrases longer than 5 words

ENTITY DETECTION RULES:
- Set entityReference=true ONLY for real, notable proper nouns (people, places, organizations)
- Set entityName to the exact name mentioned in the scene
- Examples: "Jeff Bezos" → entityReference=true, entityName="Jeff Bezos"
- Examples: "Kodak" → entityReference=true, entityName="Kodak"
- Examples: "Eiffel Tower" → entityReference=true, entityName="Eiffel Tower"
- If no real entity mentioned → entityReference=false, entityName=null

SCRIPT CONTEXT:
"""
${fullScript.slice(0, 1000)}${fullScript.length > 1000 ? "\n[...script continues...]" : ""}
"""

SCENES TO PROCESS:
${sceneList}

OUTPUT FORMAT (valid JSON only, no markdown):
[
  {
    "scene": 1,
    "visualPrimitive": "stock",
    "emotionalPeak": false,
    "entityReference": false,
    "entityName": null,
    "assetFallback": {
      "searchKeywords": "primary keywords here",
      "searchKeywordsFallback": "fallback keywords here",
      "styleProfile": "bright_documentary"
    }
  }
]

CRITICAL: Always include entityReference and entityName fields in EVERY scene object.

Return ONLY the JSON array. No explanations, no markdown code blocks.
`;
  }
}

// ─── Response parser ──────────────────────────────────────────────────────────

// ─── Chunk size ───────────────────────────────────────────────────────────────

/**
 * Maximum scenes per Gemini call.
 *
 * 131 scenes in one shot overflows the model's output token budget, producing
 * truncated JSON that fails to parse. Splitting into chunks of ≤20 scenes
 * keeps each response well within the ~8 192-token output limit for Flash
 * models while still being far more efficient than one call per scene.
 *
 * The full script context is still sent with every chunk so the model has the
 * complete narrative arc when deciding visual strategy for that slice.
 */
const GEMINI_CHUNK_SIZE = 30;

// ─── Per-chunk API caller ────────────────────────────────────────────────────

/**
 * Calls Gemini for a single chunk of scenes, with the full model fallback
 * chain and per-model retry logic.
 *
 * @param {Object}   ai         - GoogleGenAI instance
 * @param {string}   prompt     - Built prompt for this chunk
 * @param {number}   chunkSize  - Number of scenes in this chunk (for validation)
 * @param {Object}   log
 * @returns {Promise<string>}   - Raw response text
 */
async function callGeminiChunk(ai, prompt, chunkSize, log) {
  let lastError;

  for (let modelIndex = 0; modelIndex < GEMINI_MODEL_CHAIN.length; modelIndex++) {
    const model = GEMINI_MODEL_CHAIN[modelIndex];

    log.info(
      { model, modelIndex: modelIndex + 1, totalModels: GEMINI_MODEL_CHAIN.length, chunkSize },
      `Trying model ${modelIndex + 1}/${GEMINI_MODEL_CHAIN.length}: ${model}`
    );

    const maxRetries = 3;
    let modelSuccess = false;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Gemini API timeout after 60s')), 60000)
        );

        const apiPromise = ai.models.generateContent({
          model,
          contents: prompt,
        });

        const response = await Promise.race([apiPromise, timeoutPromise]);

        log.info(
          { model, attempt, totalAttempts: maxRetries },
          `Model ${model} succeeded on attempt ${attempt}/${maxRetries}`
        );
        modelSuccess = true;
        return response.text;

      } catch (err) {
        lastError = err;
        const errorMsg = err.message || String(err);

        const shouldTryNextModel =
          errorMsg.includes("429") ||
          errorMsg.includes("RESOURCE_EXHAUSTED") ||
          errorMsg.includes("MODEL_NOT_FOUND") ||
          errorMsg.includes("UNAVAILABLE");

        if (shouldTryNextModel && modelIndex < GEMINI_MODEL_CHAIN.length - 1) {
          log.warn(
            { model, attempt, error: errorMsg, nextModel: GEMINI_MODEL_CHAIN[modelIndex + 1] },
            `Model ${model} failed — trying next model`
          );
          break;
        }

        const isRetryable =
          errorMsg.includes("503") ||
          errorMsg.includes("UNAVAILABLE") ||
          errorMsg.includes("timeout") ||
          errorMsg.includes("temporarily") ||
          errorMsg.includes("429") ||
          errorMsg.includes("RESOURCE_EXHAUSTED");

        if (!isRetryable || attempt === maxRetries) {
          if (modelIndex < GEMINI_MODEL_CHAIN.length - 1) {
            log.warn(
              { model, error: errorMsg, nextModel: GEMINI_MODEL_CHAIN[modelIndex + 1] },
              `Model ${model} failed — trying next model: ${GEMINI_MODEL_CHAIN[modelIndex + 1]}`
            );
            break;
          }
          throw err;
        }

        const delayMs = attempt === 1 ? 5000 : attempt === 2 ? 15000 : 30000;
        log.warn(
          { model, attempt, maxRetries, delayMs, error: errorMsg },
          `Model ${model} attempt ${attempt}/${maxRetries} failed — retrying in ${delayMs}ms`
        );
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }

    if (modelSuccess) break;
  }

  throw lastError;
}

/**
 * Sanitizes a raw Gemini response string to fix common JSON corruption
 * patterns before attempting to parse.
 *
 * Gemini occasionally produces:
 *   - Unescaped double-quotes inside string values
 *   - Literal newlines inside string values (JSON strings must use \n)
 *   - Trailing commas before ] or }
 *   - Unicode control characters
 *
 * Strategy: walk character-by-character through the JSON, and inside string
 * boundaries fix unescaped quotes and literal newlines. This is safer than
 * broad regex replacements which can corrupt valid escape sequences.
 *
 * @param {string} text - Cleaned (no markdown fences) response text
 * @returns {string}    - Sanitized JSON string
 */
function sanitizeJsonString(text) {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }

    if (ch === '\\') {
      out += ch;
      escaped = true;
      continue;
    }

    if (ch === '"') {
      if (!inString) {
        inString = true;
        out += ch;
      } else {
        // Peek ahead: if next non-whitespace char is a JSON structural character,
        // this is a legitimate closing quote. Otherwise it's an unescaped inner quote.
        let j = i + 1;
        while (j < text.length && (text[j] === ' ' || text[j] === '\t')) j++;
        const next = text[j];
        const isClosing = next === ':' || next === ',' || next === '}' ||
                          next === ']' || next === '\n' || next === '\r' ||
                          j >= text.length;
        if (isClosing) {
          inString = false;
          out += ch;
        } else {
          // Unescaped inner quote — escape it
          out += '\\"';
        }
      }
      continue;
    }

    if (inString) {
      // Literal newline/carriage-return inside a JSON string value — escape it
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') { out += '\\r'; continue; }
      // Unicode control characters
      if (ch.charCodeAt(0) < 0x20) { out += ' '; continue; }
    }

    out += ch;
  }

  // Remove trailing commas before ] or } (another common Gemini quirk)
  out = out.replace(/,(\s*[}\]])/g, '$1');

  return out;
}

/**
 * Parses and validates Gemini's structured JSON array response.
 *
 * Three-tier recovery:
 *   1. Direct JSON.parse on the cleaned text
 *   2. JSON.parse after sanitizeJsonString (fixes unescaped quotes / newlines)
 *   3. Object-by-object extraction via regex — recovers as many valid
 *      contracts as possible from a partially-truncated or corrupted response,
 *      filling missing slots with null so the caller can substitute defaults.
 *
 * @param {string} rawText
 * @param {number} expectedCount
 * @returns {Object[]} array of scene contracts (length === expectedCount)
 */
function parseGeminiResponse(rawText, expectedCount) {
  let cleaned = rawText
    .replace(/```(?:json)?\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");

  if (start === -1) {
    throw new Error("Gemini response did not contain a JSON array");
  }

  // Use up to the last ] if present, otherwise try to parse what we have
  const jsonSlice = end !== -1 ? cleaned.slice(start, end + 1) : cleaned.slice(start);

  // ── Tier 1: direct parse ──────────────────────────────────────────────────
  try {
    const contracts = JSON.parse(jsonSlice);
    if (Array.isArray(contracts) && contracts.length === expectedCount) {
      return contracts;
    }
  } catch (_) { /* fall through */ }

  // ── Tier 2: sanitized parse ───────────────────────────────────────────────
  try {
    const sanitized = sanitizeJsonString(jsonSlice);
    const contracts = JSON.parse(sanitized);
    if (Array.isArray(contracts)) {
      if (contracts.length === expectedCount) return contracts;
      // Partial success — pad missing entries with null
      if (contracts.length > 0 && contracts.length < expectedCount) {
        while (contracts.length < expectedCount) contracts.push(null);
        return contracts;
      }
    }
  } catch (_) { /* fall through */ }

  // ── Tier 3: object-by-object extraction ──────────────────────────────────
  // Gemini truncation often leaves a valid prefix. Extract individual objects
  // by scanning for balanced braces and attempt to parse each one.
  const extracted = [];
  let depth = 0;
  let objStart = -1;

  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '{') {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && objStart !== -1) {
        const candidate = cleaned.slice(objStart, i + 1);
        try {
          extracted.push(JSON.parse(candidate));
        } catch (_) {
          try {
            extracted.push(JSON.parse(sanitizeJsonString(candidate)));
          } catch (_2) {
            extracted.push(null); // keep slot aligned
          }
        }
        objStart = -1;
      }
    }
  }

  if (extracted.length > 0) {
    // Pad or trim to expected length
    while (extracted.length < expectedCount) extracted.push(null);
    return extracted.slice(0, expectedCount);
  }

  throw new Error(`Gemini response JSON parse failed after all recovery attempts. Raw snippet: ${cleaned.slice(start, start + 200)}`);
}


// ─── Contract validator ───────────────────────────────────────────────────────

const VALID_PRIMITIVES = [
  "stock",
  "image_pan",
];

// FORBIDDEN primitives - automatically converted to "stock"
const FORBIDDEN_PRIMITIVES = [
  "stat_card",
  "comparison_chart",
  "quote_card",
  "timeline_card",
];

const STYLE_PROFILES = [
  "dark_cinematic",
  "bright_documentary",
  "vintage_grain",
];

/**
 * Validates and sanitises a single scene contract from Gemini.
 * Returns a safe default if anything is missing or malformed.
 * 
 * CRITICAL: All forbidden primitives are automatically converted to "stock"
 * NEW: Extracts entityReference and entityName for Wikimedia routing
 *
 * @param {Object} raw        - Raw contract from Gemini
 * @param {Object} scene      - Original scene (for fallback values)
 * @returns {Object}          - Validated contract
 */
function validateContract(raw, scene) {
  // FORCE CONVERSION: Any forbidden primitive becomes "stock"
  let primitive = raw?.visualPrimitive;
  
  if (FORBIDDEN_PRIMITIVES.includes(primitive)) {
    console.warn(
      `[gemini] Scene ${scene.index}: Gemini generated forbidden primitive "${primitive}" - converting to "stock"`
    );
    primitive = "stock";
  } else if (!VALID_PRIMITIVES.includes(primitive)) {
    primitive = "stock";
  }

  const styleProfile = STYLE_PROFILES.includes(raw?.assetFallback?.styleProfile)
    ? raw.assetFallback.styleProfile
    : "dark_cinematic";

  const searchKeywords =
    typeof raw?.assetFallback?.searchKeywords === "string" &&
    raw.assetFallback.searchKeywords.trim().length > 2
      ? literalKeywords(raw.assetFallback.searchKeywords.trim().toLowerCase().slice(0, 200))
      : scene.visualPrompt; // fall back to locally-generated prompt

  // NEW: Extract entity information for Wikimedia routing
  const entityReference = Boolean(raw?.entityReference);
  const entityName = entityReference && typeof raw?.entityName === "string" 
    ? raw.entityName.trim() 
    : null;

  // Since primitives are disabled, componentData is always null
  const componentData = null;

  return {
    visualPrimitive: primitive,
    emotionalPeak: Boolean(raw?.emotionalPeak),
    componentData,
    assetFallback: { searchKeywords, styleProfile },
    entityReference,  // NEW: Pass through to scene
    entityName,       // NEW: Pass through to scene
  };
}

/**
 * Words like "abstract" / "graphics" / "symbols" make stock search return the same generic backdrops for every
 * scene. Drop them while at least two real subject words remain, so the query names what the scene is about.
 */
const GENERIC_SEARCH_WORDS = /^(abstract|graphic|graphics|symbol|symbols|icon|icons|concept|conceptual|illustration|texture|backdrop)$/;
function literalKeywords(query) {
  const words = String(query || "").split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => !GENERIC_SEARCH_WORDS.test(w));
  return kept.length >= 2 ? kept.join(" ") : words.join(" ");
}

// ─── Default contract (local fallback) ───────────────────────────────────────

function makeDefaultContract(scene) {
  return {
    visualPrimitive: "stock",
    emotionalPeak: false,
    componentData: null,
    assetFallback: {
      searchKeywords: scene.visualPrompt,
      styleProfile: "dark_cinematic",
    },
  };
}

// ─── Local stat detector (post-processor) ────────────────────────────────────

/**
 * Patterns that strongly indicate a scene should be a stat_card.
 * Works across ALL niches: football, science, history, business, technology, etc.
 * Each entry: { pattern, extract } where extract pulls label/value/suffix
 * from the matched scene text.
 */
const STAT_PATTERNS = [
  // "X goals" / "X achievements" / "X discoveries" (works for any metric)
  {
    pattern: /(\d+)\s+(?:goals?|achievements?|discoveries?|inventions?|publications?|records?|breakthroughs?)\b/i,
    extract: (m, text) => ({
      label: inferStatLabel(text, "major metrics"),
      value: parseInt(m[1]),
      suffix: inferStatSuffix(m[1], "METRICS"),
    }),
  },
  // "X years" / "X decades" (duration)
  {
    pattern: /(\d+)\s+(?:years?|decades?|centuries?)\s+(?:of|in|developing|researching|building)/i,
    extract: (m, text) => ({
      label: "YEARS OF DEDICATION",
      value: parseInt(m[1]),
      suffix: "YEARS",
    }),
  },
  // "X assists" / "X contributions" / "X collaborations"
  {
    pattern: /(\d+)\s+(?:assists?|contributions?|collaborations?|partnerships?|citations?)\b/i,
    extract: (m) => ({
      label: "KEY CONTRIBUTIONS",
      value: parseInt(m[1]),
      suffix: "CONTRIBUTIONS",
    }),
  },
  // "X km/h" / "X mph" speed (universal measurement)
  {
    pattern: /(\d+[\.,]?\d*)\s*(?:km\/h|mph|m\/s|knots?)/i,
    extract: (m) => ({
      label: "TOP RECORDED SPEED",
      value: parseFloat(m[1]),
      suffix: "KM/H",
    }),
  },
  // "X matches" / "X games" / "X experiments" / "X tests"
  {
    pattern: /(\d+)\s+(?:matches|games|experiments?|tests?|trials?|attempts?|iterations?)\b/i,
    extract: (m, text) => ({
      label: inferStatLabel(text, "attempts/trials"),
      value: parseInt(m[1]),
      suffix: "ATTEMPTS",
    }),
  },
  // "£X million" / "$X million" / "€X million" (transfer fees, funding, investment)
  {
    pattern: /[£$€](\d+)\s*(?:million|billion|thousand)?/i,
    extract: (m) => ({
      label: "INVESTMENT VALUE",
      value: parseInt(m[1]),
      suffix: "MILLION",
    }),
  },
  // "X titles" / "X trophies" / "X awards" / "X patents" / "X publications"
  {
    pattern: /(\d+)\s+(?:titles?|trophies?|awards?|patents?|publications?|papers?|books?|accolades?)\b/i,
    extract: (m) => ({
      label: "MAJOR ACHIEVEMENTS",
      value: parseInt(m[1]),
      suffix: "AWARDS",
    }),
  },
  // "over X" / "surpassed X" / "exceeded X" (career totals)
  {
    pattern:
      /(?:over|surpassed?|more than|exceeded?|beyond|reached|totaled?)\s+(\d+)\s+(?:professional\s+)?(?:goals?|achievements?|records?|breakthroughs?|discoveries?)\b/i,
    extract: (m, text) => ({
      label: inferStatLabel(text, "career totals"),
      value: parseInt(m[1]),
      suffix: "TOTAL",
    }),
  },
  // "first X" / "only X" (superlatives)
  {
    pattern: /(?:first|only|youngest|oldest|greatest)\s+(?:to|at|in|with)\s+(\d+)/i,
    extract: (m, text) => ({
      label: "HISTORIC ACHIEVEMENT",
      value: parseInt(m[1]),
      suffix: "MILESTONE",
    }),
  },
];

/**
 * Infers a clean ALL-CAPS label from the surrounding scene text.
 * Works across all niches - detects context dynamically.
 */
function inferStatLabel(text, defaultLabel) {
  const lower = text.toLowerCase();
  
  // Career/professional context
  if (lower.includes("career") || lower.includes("professional") || lower.includes("lifetime"))
    return "CAREER " + defaultLabel.toUpperCase();
  
  // Achievement/record context
  if (lower.includes("record") || lower.includes("breakthrough") || lower.includes("achievement"))
    return "RECORD " + defaultLabel.toUpperCase();
  
  // Competitive/championship context
  if (lower.includes("world cup") || lower.includes("championship") || lower.includes("tournament") || lower.includes("competition"))
    return "CHAMPIONSHIP " + defaultLabel.toUpperCase();
  
  // Research/scientific context
  if (lower.includes("research") || lower.includes("study") || lower.includes("experiment") || lower.includes("discovery"))
    return "RESEARCH " + defaultLabel.toUpperCase();
  
  // Business/startup context
  if (lower.includes("founded") || lower.includes("startup") || lower.includes("business") || lower.includes("entrepreneur"))
    return "BUSINESS " + defaultLabel.toUpperCase();
  
  // Single season/period context
  if (lower.includes("season") || lower.includes("year") || lower.includes("period") || lower.includes("era"))
    return "SEASON " + defaultLabel.toUpperCase();
  
  // Historical/milestone context
  if (lower.includes("history") || lower.includes("historical") || lower.includes("milestone") || lower.includes("moment"))
    return "HISTORIC " + defaultLabel.toUpperCase();
  
  // Final/culminating context
  if (lower.includes("final")) return "FINAL " + defaultLabel.toUpperCase();
  
  return defaultLabel.toUpperCase();
}

/**
 * Infers the appropriate suffix based on context.
 */
function inferStatSuffix(value, defaultSuffix) {
  // If it's a large number, might be a total or record
  if (parseInt(value) > 100) return "TOTAL";
  return defaultSuffix;
}

/**
 * Words that signal the scene is telling a STORY around the number,
 * not presenting the number as the main point.
 * When these dominate the scene, keep it as stock footage.
 */
const NARRATIVE_SIGNALS = [
  /\b(debut|born|grew up|childhood|career began|started|founded|established)\b/i,
  /\b(helped his nation|national team|representing|played for|joined|signed for)\b/i,
  /\b(attracting attention|became known|rise to fame|making him one of)\b/i,
  /\b(instantly|quickly|soon|suddenly|eventually|ultimately)\b/i,
];

/**
 * The stat must be "headline-worthy" — a round number or clearly the main fact.
 * Small incidental numbers (like "first 11 matches", "aged 17") are not stat cards.
 */
const INCIDENTAL_PATTERNS = [
  /first\s+\d+\s+(?:league\s+)?matches/i, // "first 11 matches" — context, not stat
  /\d+\s*(?:years?\s+old|year-old)/i, // age mentions
  /\d{4}\s*(?:world cup|season|–)/i, // years and seasons
  /every\s+\d+\s+minutes/i, // "every 67 minutes" — context
  /after\s+a\s+\d+[–-]\d+\s+draw/i, // "3-3 draw" — scoreline context
  /\d+\s+(?:nations?|countries|clubs?|teams?)\b/i, // team counts
];

/**
 * DISABLED: Local stat detection
 * Primitives are completely disabled, so this always returns null.
 *
 * @param {Object} scene
 * @param {Object} existingContract
 * @returns {Object|null} always null (primitives disabled)
 */
function detectLocalStat(scene, existingContract) {
  // PRIMITIVES DISABLED - never upgrade to stat_card
  return null;
}

// ─── Main enrichment function ─────────────────────────────────────────────────

/**
 * Enriches scenes with Gemini-generated visual contracts.
 * ONE API call for the entire script.
 *
 * Each scene gets a `visualContract` object added to it.
 * The contract drives all downstream routing decisions.
 *
 * @param {string}   fullScript
 * @param {Scene[]}  scenes
 * @param {string}   apiKey
 * @param {Object}   log
 * @param {Object}   narrativeContext - Optional narrative analysis context
 * @returns {Promise<Scene[]>}
 */
async function enrichScenesWithGemini(fullScript, scenes, apiKey, log, narrativeContext = null, customPrompt = null) {
  // Always attach a default contract first — guarantees pipeline never breaks
  const withDefaults = scenes.map((scene) => ({
    ...scene,
    visualContract: makeDefaultContract(scene),
  }));

  if (!apiKey || apiKey.trim() === "") {
    log.info("No Gemini key — using local stat detection only");
    return withDefaults.map((scene) => {
      const upgraded = detectLocalStat(scene, scene.visualContract);
      return upgraded ? { ...scene, visualContract: upgraded } : scene;
    });
  }

  log.info(
    { sceneCount: scenes.length, chunkSize: GEMINI_CHUNK_SIZE, chunks: Math.ceil(scenes.length / GEMINI_CHUNK_SIZE), modelChain: GEMINI_MODEL_CHAIN },
    "Generating visual contracts via Gemini (chunked)",
  );

  try {
    let GoogleGenAI;
    try {
      ({ GoogleGenAI } = require("@google/genai"));
    } catch (requireErr) {
      log.warn({ err: requireErr.message }, "@google/genai package not found — falling back to local detection");
      throw new Error(
        "@google/genai not installed. Run: npm install @google/genai",
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    // ── Split scenes into chunks and call Gemini once per chunk ──────────────
    // This prevents output-token truncation on large scripts (e.g. 131 scenes).
    // The full script context is still included in every chunk prompt so the
    // model retains narrative awareness when assigning visual strategy.

    const allRawContracts = [];

    for (let offset = 0; offset < scenes.length; offset += GEMINI_CHUNK_SIZE) {
      const chunk      = scenes.slice(offset, offset + GEMINI_CHUNK_SIZE);
      const chunkIndex = Math.floor(offset / GEMINI_CHUNK_SIZE) + 1;
      const totalChunks = Math.ceil(scenes.length / GEMINI_CHUNK_SIZE);

      log.info(
        { chunkIndex, totalChunks, sceneOffset: offset, chunkSize: chunk.length },
        `Processing chunk ${chunkIndex}/${totalChunks} (scenes ${offset + 1}–${offset + chunk.length})`
      );

      console.log(`🎯 Gemini Service - Calling buildGeminiPrompt with:`, {
        chunkIndex,
        hasCustomPrompt: !!(customPrompt && customPrompt.trim().length > 0),
        customPromptLength: customPrompt?.trim().length || 0
      });

      const prompt = buildGeminiPrompt(fullScript, chunk, narrativeContext, customPrompt);
      log.debug({ 
        promptLength: prompt.length, 
        chunkIndex, 
        hasNarrativeContext: !!narrativeContext,
        usingCustomPrompt: !!(customPrompt && customPrompt.trim().length > 0)
      }, customPrompt && customPrompt.trim().length > 0 ? "Using custom AI prompt for keyword generation" : "Using default system prompt");

      const responseText = await callGeminiChunk(ai, prompt, chunk.length, log);
      log.debug({ responseLength: responseText?.length, chunkIndex }, "Gemini chunk response received");

      const chunkContracts = parseGeminiResponse(responseText, chunk.length);
      allRawContracts.push(...chunkContracts);

      // Small delay between chunks to avoid rate limiting
      if (offset + GEMINI_CHUNK_SIZE < scenes.length) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    // ── Map contracts back onto scenes ────────────────────────────────────────
    const enriched = withDefaults.map((scene, i) => {
      try {
        const contract = validateContract(allRawContracts[i], scene);
        const upgraded = detectLocalStat(scene, contract);
        return { ...scene, visualContract: upgraded || contract };
      } catch {
        log.warn(
          { sceneIndex: scene.index },
          "Invalid contract — using default",
        );
        return scene;
      }
    });

    // Log sample for visibility
    const sample = enriched.slice(0, 6).map((s) => ({
      scene: s.index + 1,
      primitive: s.visualContract.visualPrimitive,
      peak: s.visualContract.emotionalPeak,
      keywords: s.visualContract.assetFallback.searchKeywords,
    }));
    log.info({ sample }, "Visual contracts generated — sample");

    // Summary stats
    const primitiveCounts = enriched.reduce((acc, s) => {
      const p = s.visualContract.visualPrimitive;
      acc[p] = (acc[p] || 0) + 1;
      return acc;
    }, {});
    const peakCount = enriched.filter(
      (s) => s.visualContract.emotionalPeak,
    ).length;
    log.info({ primitiveCounts, peakCount }, "Contract distribution");

    return enriched;
  } catch (err) {
    log.warn({ 
      err: err.message, 
      stack: err.stack?.split('\n').slice(0, 3).join('\n'),
      apiKeyPresent: !!apiKey,
      apiKeyPrefix: apiKey?.substring(0, 10) + '...'
    }, "Gemini failed — using default contracts");
    return withDefaults.map((scene) => {
      const upgraded = detectLocalStat(scene, scene.visualContract);
      return upgraded ? { ...scene, visualContract: upgraded } : scene;
    });
  }
}

// ─── Two-Pass Keyword Generation ─────────────────────────────────────────────

/**
 * Matches recurring subjects in scene text.
 * Returns array of matched subjects from the global recurring_subjects list.
 */
function matchRecurringSubjects(sceneText, recurringSubjects) {
  const matches = [];
  const lowerText = sceneText.toLowerCase();
  
  for (const subject of recurringSubjects) {
    // Check if any alias appears in scene text
    const found = subject.aliases && subject.aliases.some(alias => 
      lowerText.includes(alias.toLowerCase())
    );
    
    if (found) {
      matches.push(subject);
    }
  }
  
  return matches;
}

/**
 * Validates a two-pass contract and converts it to the standard visualContract format.
 * 
 * @param {Object} raw - Raw scene contract from two-pass Gemini response
 * @param {Object} scene - Original scene object
 * @param {Array} recurringSubjects - Global recurring subjects list
 * @param {Object} log - Logger instance
 * @returns {Object} - Standard visualContract
 */
function validateTwoPassContract(raw, scene, recurringSubjects, log) {
  // Map asset_type to visualPrimitive
  let primitive = "stock"; // Default
  
  if (raw?.asset_type === "primitive") {
    // Map primitive_hint to visualPrimitive
    const hint = raw.primitive_hint;
    if (hint === "stat_card" || hint === "quote_card" || hint === "chart" || hint === "timeline") {
      // These are still disabled, so force to stock
      log.warn(
        { sceneNumber: raw.scene_number, primitiveHint: hint },
        "Gemini suggested primitive but primitives are disabled - using stock"
      );
      primitive = "stock";
    }
  } else if (raw?.asset_type === "stock_photo_video") {
    primitive = "stock";
  }
  
  // Validate keywords_primary (support both snake_case and camelCase for compatibility)
  // INCREASED LIMITS: 80→200 for primary, 60→150 for fallback to prevent truncation
  // STRIP STYLE TERMS: Remove camera/lighting jargon that Gemini sometimes adds
  const rawPrimary = typeof raw?.keywords_primary === "string" 
    ? raw.keywords_primary
    : typeof raw?.primaryKeywords === "string"
    ? raw.primaryKeywords
    : scene.visualPrompt;
  
  const rawFallback = typeof raw?.keywords_fallback === "string"
    ? raw.keywords_fallback
    : typeof raw?.fallbackKeywords === "string"
    ? raw.fallbackKeywords
    : rawPrimary.split(' ').slice(0, 3).join(' '); // Simpler fallback
  
  // Strip style terms BEFORE truncation (so we don't waste characters on banned terms)
  const keywordsPrimary = stripStyleTerms(rawPrimary).trim().toLowerCase().slice(0, 200);
  const keywordsFallback = stripStyleTerms(rawFallback).trim().toLowerCase().slice(0, 150);
  
  // Log if we stripped anything
  if (rawPrimary !== keywordsPrimary && keywordsPrimary.length < rawPrimary.length - 10) {
    log.warn({
      sceneNumber: raw.scene_number || raw.scene,
      original: rawPrimary.slice(0, 100),
      cleaned: keywordsPrimary.slice(0, 100)
    }, "Stripped style terms from Gemini-generated keywords");
  }
  
  // Validate keywords against blocklist
  const validation = validateKeywords(keywordsPrimary);
  if (!validation.valid) {
    log.warn({
      sceneNumber: raw.scene_number || raw.scene,
      keywords: keywordsPrimary,
      blockedWords: validation.blockedWords
    }, "Scene keywords contain abstract/emotion words (likely to fail stock search)");
  }
  
  // Check if scene mentions recurring subjects but keywords don't use canonical
  const matchedSubjects = matchRecurringSubjects(scene.text, recurringSubjects);
  const recurringSubjectNames = matchedSubjects.map(s => s.subject);
  
  if (matchedSubjects.length > 0) {
    for (const subject of matchedSubjects) {
      const firstKeyword = subject.canonical_keyword.split(' ')[0].toLowerCase();
      const keywordsIncludeCanonical = keywordsPrimary.includes(firstKeyword);
      
      if (!keywordsIncludeCanonical) {
        log.warn({
          sceneNumber: raw.scene_number || raw.scene,
          sceneText: scene.text.slice(0, 100),
          subject: subject.subject,
          canonicalKeyword: subject.canonical_keyword,
          actualKeywords: keywordsPrimary
        }, "Scene mentions recurring subject but keywords don't use canonical keyword");
      }
    }
  }
  
  // Determine style profile (same logic as before)
  const styleProfile = STYLE_PROFILES.includes(raw?.styleProfile)
    ? raw.styleProfile
    : "dark_cinematic";
  
  // NEW: Extract entity information for Wikimedia routing (support both formats)
  const entityReference = Boolean(raw?.entity_reference || raw?.entityReference);
  const entityName = entityReference && typeof (raw?.entity_name || raw?.entityName) === "string" 
    ? (raw.entity_name || raw.entityName).trim() 
    : null;
  
  // NEW: Extract AI image generation prompt if present (for ai_generated visual mode)
  // Custom prompts can output image_prompt field for detailed scene descriptions
  const imagePrompt = typeof (raw?.image_prompt || raw?.imagePrompt) === "string"
    ? (raw.image_prompt || raw.imagePrompt).trim()
    : null;
  
  return {
    visualPrimitive: primitive,
    emotionalPeak: false, // Two-pass doesn't use emotionalPeak yet
    componentData: null,
    assetFallback: {
      searchKeywords: keywordsPrimary,
      searchKeywordsFallback: keywordsFallback, // NEW: fallback keywords
      styleProfile
    },
    entityReference,  // NEW: Pass through to scene
    entityName,       // NEW: Pass through to scene
    imagePrompt,      // NEW: AI image generation prompt (if present)
    twoPassMetadata: {
      recurringSubjects: recurringSubjectNames,
      keywordValidation: validation,
      visualNotes: raw?.visual_notes || raw?.visual_consistency_notes || ""
    }
  };
}

/**
 * Parses two-pass Gemini response with new schema.
 * Expected schema: { summary, recurring_subjects, scenes[] }
 * 
 * @param {string} rawText - Raw Gemini response
 * @param {number} expectedCount - Expected number of scenes
 * @param {Object} log - Logger instance
 * @returns {Object} - { summary, recurringSubjects, scenes }
 */
function parseTwoPassResponse(rawText, expectedCount, log) {
  let cleaned = rawText
    .replace(/```(?:json)?\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  const start = cleaned.indexOf("{");
  
  if (start === -1) {
    throw new Error("Two-pass response did not contain a JSON object");
  }

  // Find the matching closing brace by counting braces
  let braceCount = 0;
  let end = -1;
  
  for (let i = start; i < cleaned.length; i++) {
    if (cleaned[i] === '{') braceCount++;
    if (cleaned[i] === '}') braceCount--;
    
    if (braceCount === 0) {
      end = i;
      break;
    }
  }
  
  if (end === -1) {
    throw new Error("Two-pass response has unclosed JSON object");
  }

  const jsonSlice = cleaned.slice(start, end + 1);

  // Try direct parse
  try {
    const parsed = JSON.parse(jsonSlice);
    
    if (!parsed.summary || !Array.isArray(parsed.scenes)) {
      throw new Error("Two-pass response missing required fields (summary or scenes)");
    }
    
    if (parsed.scenes.length !== expectedCount) {
      log.warn(
        { expected: expectedCount, received: parsed.scenes.length },
        "Two-pass scene count mismatch"
      );
    }
    
    // CRITICAL FIX: Strip style terms from canonical_keyword in recurring_subjects
    const cleanedRecurringSubjects = (parsed.recurring_subjects || []).map(subject => {
      const originalCanonical = subject.canonical_keyword || '';
      const cleanedCanonical = stripStyleTerms(originalCanonical);
      
      if (cleanedCanonical !== originalCanonical) {
        log.warn({
          subject: subject.subject,
          originalCanonical: originalCanonical.slice(0, 100),
          cleanedCanonical: cleanedCanonical.slice(0, 100)
        }, "⚠️ Gemini added style terms to canonical_keyword - stripped automatically");
      }
      
      return {
        ...subject,
        canonical_keyword: cleanedCanonical
      };
    });
    
    return {
      summary: parsed.summary || { subject: "Unknown", narrative_arc: "Unknown", tone: "documentary" },
      recurringSubjects: cleanedRecurringSubjects,
      scenes: parsed.scenes || []
    };
  } catch (err) {
    log.error({ err: err.message, responsePreview: jsonSlice.slice(0, 500) }, "Failed to parse two-pass response");
    throw err;
  }
}

/**
 * TWO-PASS KEYWORD GENERATION
 * 
 * Makes ONE API call per job (same as enrichScenesWithGemini).
 * Uses new two-pass prompt that generates:
 * - Global narrative summary
 * - Recurring visual subjects with canonical keywords
 * - Per-scene keywords with primary + fallback
 * 
 * @param {string} fullScript
 * @param {Scene[]} scenes
 * @param {string} apiKey
 * @param {Object} log
 * @param {Object} narrativeContext - Optional narrative intelligence data
 * @returns {Promise<Scene[]>}
 */
async function enrichScenesWithGeminiTwoPass(fullScript, scenes, apiKey, log, narrativeContext = null, customPrompt = null) {
  // Always attach a default contract first — guarantees pipeline never breaks
  const withDefaults = scenes.map((scene) => ({
    ...scene,
    visualContract: makeDefaultContract(scene),
  }));

  if (!apiKey || apiKey.trim() === "") {
    log.info("No Gemini key — using local stat detection only (two-pass disabled)");
    return withDefaults.map((scene) => {
      const upgraded = detectLocalStat(scene, scene.visualContract);
      return upgraded ? { ...scene, visualContract: upgraded } : scene;
    });
  }

  log.info(
    { sceneCount: scenes.length, mode: "two-pass", chunkSize: GEMINI_CHUNK_SIZE },
    "Generating visual contracts via Gemini TWO-PASS mode"
  );

  try {
    let GoogleGenAI;
    try {
      ({ GoogleGenAI } = require("@google/genai"));
    } catch (requireErr) {
      log.warn({ err: requireErr.message }, "@google/genai package not found — falling back to local detection");
      throw new Error("@google/genai not installed. Run: npm install @google/genai");
    }

    const ai = new GoogleGenAI({ apiKey });

    // Build two-pass prompt (with custom prompt if provided)
    const prompt = buildTwoPassPrompt(fullScript, scenes, customPrompt);
    log.debug({ promptLength: prompt.length, sceneCount: scenes.length, hasCustomPrompt: !!(customPrompt && customPrompt.trim().length > 0) }, "Calling Gemini with two-pass prompt");
    
    // Log a snippet of the prompt to verify entity instructions are included
    if (prompt.includes('entity_reference')) {
      log.info("✅ Two-pass prompt includes entity detection instructions");
    } else {
      log.warn("⚠️ Two-pass prompt MISSING entity detection instructions!");
    }
    
    // DEBUG: Log first 500 chars of prompt to diagnose style prefix issue
    if (customPrompt && customPrompt.includes('Quiet Mind')) {
      log.info({ 
        promptPreview: prompt.substring(0, 1000),
        customPromptPreview: customPrompt.substring(0, 500)
      }, "Quiet Mind niche - prompt preview for diagnosis");
    }

    // Make the API call (still just ONE call)
    const responseText = await callGeminiChunk(ai, prompt, scenes.length, log);
    log.debug({ responseLength: responseText?.length }, "Two-pass response received");

    // Parse the two-pass response
    const { summary, recurringSubjects, scenes: sceneContracts } = parseTwoPassResponse(
      responseText,
      scenes.length,
      log
    );
    
    // Log sample raw response to diagnose entity field issue
    if (sceneContracts && sceneContracts.length > 0) {
      const firstScene = sceneContracts[0];
      log.info({
        sampleScene: {
          hasEntityReference: 'entity_reference' in firstScene || 'entityReference' in firstScene,
          hasEntityName: 'entity_name' in firstScene || 'entityName' in firstScene,
          hasKeywordsPrimary: 'keywords_primary' in firstScene,
          hasPrimaryKeywords: 'primaryKeywords' in firstScene,
          fields: Object.keys(firstScene)
        }
      }, "Sample Gemini response structure");
    }

    log.info({ summary, recurringSubjectCount: recurringSubjects.length }, "Two-pass global analysis complete");

    // Log recurring subjects for visibility
    if (recurringSubjects.length > 0) {
      const subjectSummary = recurringSubjects.map(s => ({
        subject: s.subject,
        canonicalKeyword: s.canonical_keyword,
        aliasCount: s.aliases?.length || 0
      }));
      log.info({ recurringSubjects: subjectSummary }, "Recurring visual subjects detected");
    }

    // Map contracts back onto scenes
    const enriched = withDefaults.map((scene, i) => {
      try {
        const rawContract = sceneContracts[i];
        if (!rawContract) {
          log.warn({ sceneIndex: i }, "Missing contract in two-pass response - using default");
          return scene;
        }

        const contract = validateTwoPassContract(rawContract, scene, recurringSubjects, log);
        const upgraded = detectLocalStat(scene, contract);
        
        return { 
          ...scene, 
          visualContract: upgraded || contract,
          imagePrompt: contract.imagePrompt || null, // NEW: Extract image prompt for AI generation
          twoPassSummary: i === 0 ? summary : undefined // Attach summary to first scene only
        };
      } catch (err) {
        log.warn(
          { sceneIndex: scene.index, err: err.message },
          "Invalid two-pass contract — using default"
        );
        return scene;
      }
    });

    // Log sample for visibility
    const sample = enriched.slice(0, 4).map((s) => ({
      scene: s.index + 1,
      keywords: s.visualContract.assetFallback.searchKeywords,
      fallback: s.visualContract.assetFallback.searchKeywordsFallback,
      recurringSubjects: s.visualContract.twoPassMetadata?.recurringSubjects || []
    }));
    log.info({ sample }, "Two-pass contracts generated — sample");

    // Summary stats
    const keywordStats = {
      withFallback: enriched.filter(s => s.visualContract.assetFallback.searchKeywordsFallback).length,
      withBlockedWords: enriched.filter(s => 
        s.visualContract.twoPassMetadata?.keywordValidation?.valid === false
      ).length,
      mentioningRecurring: enriched.filter(s =>
        s.visualContract.twoPassMetadata?.recurringSubjects?.length > 0
      ).length
    };
    log.info({ keywordStats }, "Two-pass keyword quality metrics");

    return enriched;
  } catch (err) {
    log.error(
      { err: err.message, stack: err.stack },
      "Two-pass Gemini call failed — falling back to local detection"
    );
    return withDefaults.map((scene) => {
      const upgraded = detectLocalStat(scene, scene.visualContract);
      return upgraded ? { ...scene, visualContract: upgraded } : scene;
    });
  }
}

// ─── Exports ──────────────────────────────────────────────────────────────────

module.exports = {
  enrichScenesWithGemini,
  enrichScenesWithGeminiTwoPass, // NEW: Two-pass keyword generation
  parseGeminiResponse,
  validateContract,
  literalKeywords,
};
