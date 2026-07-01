"use strict";

const { buildLocalPrompt } = require("./prompt.service");

/**
 * Gemini Scene Intelligence Service
 *
 * Makes ONE API call per job — sends the full script + all scene texts.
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

function buildGeminiPrompt(fullScript, scenes, narrativeContext = null) {
  const sceneList = scenes
    .map((s, i) => `Scene ${i + 1}: ${s.text}`)
    .join("\n");

  // Detect the main niche from the script without hardcoding football
  function detectMainNiche(script) {
    const lower = script.toLowerCase();
    
    // Check for various niches in order of specificity
    if (lower.includes("inventor") || lower.includes("innovation") || lower.includes("invention") || lower.includes("engineer") || lower.includes("technology")) {
      return "technology / innovation";
    }
    if (lower.includes("history") || lower.includes("historical") || lower.includes("century") || lower.includes("era") || lower.includes("past")) {
      return "history / historical events";
    }
    if (lower.includes("scientist") || lower.includes("research") || lower.includes("laboratory") || lower.includes("discovery") || lower.includes("experiment")) {
      return "science / research";
    }
    if (lower.includes("psychology") || lower.includes("behavior") || lower.includes("mind") || lower.includes("human development")) {
      return "psychology / human behavior";
    }
    if (lower.includes("business") || lower.includes("entrepreneur") || lower.includes("startup") || lower.includes("company") || lower.includes("founder")) {
      return "business / entrepreneurship";
    }
    if (lower.includes("nature") || lower.includes("wildlife") || lower.includes("ecosystem") || lower.includes("animal") || lower.includes("environment")) {
      return "nature / documentary";
    }
    if (lower.includes("motivation") || lower.includes("inspiration") || lower.includes("courage") || lower.includes("perseverance") || lower.includes("legacy")) {
      return "motivation / personal development";
    }
    if (lower.includes("art") || lower.includes("artist") || lower.includes("creative") || lower.includes("design") || lower.includes("culture")) {
      return "art / creative culture";
    }
    if (lower.includes("football") || lower.includes("soccer") || lower.includes("goal") || lower.includes("player") || lower.includes("match")) {
      return "sports / football";
    }
    if (lower.includes("sport") || lower.includes("athlete") || lower.includes("championship") || lower.includes("team")) {
      return "sports / general";
    }
    
    // Default to generic documentary if no clear niche detected
    return "documentary / general content";
  }
  
  const mainNiche = narrativeContext?.themes?.niche || detectMainNiche(fullScript);
  
  // Build narrative context section if available
  let narrativeSection = '';
  if (narrativeContext && narrativeContext.themes) {
    const { mainTheme, documentaryTone, recurringEntities } = narrativeContext.themes;
    narrativeSection = `
🧠 NARRATIVE INTELLIGENCE CONTEXT (Use this to enhance your decisions):
────────────────────────────────────────────────────────────────
- Main Theme: ${mainTheme}
- Documentary Tone: ${documentaryTone} (maintain this tone across all scenes)
- Recurring Entities: ${recurringEntities.join(', ') || 'None detected'}
- Content Niche: ${mainNiche}

SCENE IMPORTANCE GUIDANCE:
${narrativeContext.structure ? scenes.map((s, i) => {
  const structure = narrativeContext.structure[i];
  const emotion = narrativeContext.emotionalFlow[i];
  return `Scene ${i+1}: ${structure.narrativePhase} (intensity: ${emotion.emotionalIntensity.toFixed(2)}, position: ${structure.narrativePosition.toFixed(2)})`;
}).join('\n') : 'Not available'}

INSTRUCTIONS FOR USING NARRATIVE CONTEXT:
- Climax scenes (position 0.4-0.65): Use more dramatic visuals, prefer stat_card for key moments
- High intensity scenes (>0.7): Prefer stock VIDEO over static images
- Introduction/resolution: Use calmer, scene-setting visuals
- Match ${documentaryTone} consistently across ALL searchKeywords
- For recurring entities, use entity names in context but NOT in searchKeywords
────────────────────────────────────────────────────────────────

`;
  }
  
  return `You are a universal documentary visualization engine for a YouTube production system.
Your system works across ALL content niches: history, science, technology, business, psychology, sports, nature, art, motivation, and more.

═══════════════════════════════════════════════════════════════
YOUR CRITICAL MISSION
═══════════════════════════════════════════════════════════════
For each scene, you must generate searchKeywords that:
1. ✓ WILL ACTUALLY FIND CONTENT on stock sites (Pexels, Pixabay, Unsplash)
2. ✓ MATCH THE EXACT VOICEOVER NARRATION (not your interpretation)
3. ✓ USE CONCRETE VISUAL TERMS (not abstractions or names)
4. ✓ ARE 2-4 WORDS, SEARCHABLE, AND VISUAL

BAD KEYWORDS = NO VISUALS FOUND = SCENE FALLS BACK TO QUOTE CARD
Your searchKeywords determine whether the video has compelling visuals or boring text cards.

${narrativeSection}
═══════════════════════════════════════════════════════════════
CONTEXT ANALYSIS (Read First)
═══════════════════════════════════════════════════════════════

FULL SCRIPT CONTEXT (understand the topic, tone, narrative arc, and niche):
"""
${fullScript.slice(0, 3000)}${fullScript.length > 3000 ? "\n[...script continues...]" : ""}
"""

DETECTED NICHE: ${mainNiche}
This niche determines your vocabulary, search terms, and visual strategy.

SCENES TO ANALYZE:
${sceneList}

═══════════════════════════════════════════════════════════════
VISUAL PRIMITIVE SELECTION RULES
═══════════════════════════════════════════════════════════════

PRIORITY RULE: If a scene contains ANY specific number (goals, assists, speed, age,
year with a stat, percentage, transfer fee), you MUST use stat_card or comparison_chart.
Do NOT use stock for scenes with numeric statistics. This is mandatory.

Use "stat_card" when the scene contains a specific number, statistic, or record.
Pick the MOST IMPRESSIVE single number from the scene as the value.
  Examples that MUST use stat_card:
    "scored 6 goals in his first 11 matches"     → value: 6,  label: "GOALS IN FIRST 11 MATCHES",    suffix: "GOALS"
    "scoring 4 goals in the tournament"          → value: 4,  label: "WORLD CUP GOALS",               suffix: "GOALS"
    "39 goals and 26 assists in 46 matches"      → value: 39, label: "GOALS IN A SINGLE SEASON",      suffix: "GOALS"
    "scored 8 goals including a hat-trick"       → value: 8,  label: "WORLD CUP GOALS",               suffix: "GOALS"
    "surpassed 350 professional goals"           → value: 350,label: "CAREER PROFESSIONAL GOALS",     suffix: "GOALS"
    "top speed of 38 km/h"                       → value: 38, label: "TOP RECORDED SPEED",            suffix: "KM/H"
    "won 5 titles"                               → value: 5,  label: "TITLES WON",                    suffix: "TITLES"
    "spent £200 million"                         → value: 200,label: "TRANSFER FEE",                  suffix: "MILLION £"
    "became the second teenager after Pelé"      → value: 2,  label: "TEENAGERS TO SCORE IN A WORLD CUP FINAL", suffix: "EVER"
  componentData must include: label (string, ALL CAPS), value (number), suffix (string, ALL CAPS)

Use "comparison_chart" when the scene explicitly compares two or more entities with numbers:
  Examples: "Ronaldo scored 50, Messi scored 48 that season"
  componentData must include: title, metricLabel, entities (array of {name, value, color})
  Use colors: "#f59e0b" for first entity, "#3b82f6" for second, "#10b981" for third

Use "timeline_card" when the scene marks a specific year milestone WITHOUT a strong stat:
  Examples: "In 1992, the Premier League was founded" (no specific number to feature)
  If the scene has BOTH a year AND a strong number, prefer stat_card over timeline_card.
  componentData must include: year (string), event (string), detail (string)

Use "quote_card" when the scene contains a direct quote or famous statement:
  Examples: "Shankly once said: football is not a matter of life and death"
  componentData must include: quote (string), author (string)

Use "image_pan" when the scene is historical (before 1990) AND has no specific statistics:
  Ken Burns pan effect on a fetched photograph.
  assetFallback.styleProfile must be "vintage_grain"

Use "stock" ONLY for pure narrative scenes with NO numbers and NO quotes:
  Examples: "He grew up in the streets of Paris dreaming of football"
  Standard cinematic stock video.
  assetFallback.styleProfile options: "dark_cinematic", "bright_documentary", "vintage_grain"

═══════════════════════════════════════════════════════════════
ASSET FALLBACK SEARCH RULES (for stock and image_pan) - CRITICAL
═══════════════════════════════════════════════════════════════

**MANDATORY CONTEXT ANALYSIS (Read this FIRST):**
1. Study the FULL SCRIPT above to understand the documentary's main subject
2. Identify the DETECTED NICHE: ${mainNiche}
3. Note any specific people, places, time periods, or events mentioned
4. Understand the emotional arc and narrative tone

**SEARCHABILITY IS PARAMOUNT:**
Your searchKeywords MUST return results on stock photo/video sites (Pexels, Pixabay, Unsplash).
Bad keywords that find NOTHING: person names, specific events, abstract concepts
Good keywords that find CONTENT: visual objects, settings, activities, emotions

═══════════════════════════════════════════════════════════════
MANDATORY KEYWORD GENERATION RULES (FOLLOW EXACTLY)
═══════════════════════════════════════════════════════════════

**RULE 1: EXTRACT VISUAL NOUNS FROM THE SCENE TEXT**
Read the scene narration. Identify the CONCRETE VISUAL ELEMENTS being described:
- Objects: "laboratory equipment", "sports stadium", "office desk", "workshop tools"
- Settings: "city street", "forest path", "beach sunset", "mountain landscape"
- People types: "scientist working", "athlete training", "engineer designing", "artist painting"
- Actions: "hands typing", "people running", "crowd celebrating", "person thinking"

**RULE 2: PRIORITIZE WHAT STOCK SITES ACTUALLY HAVE**
Stock sites are RICH in:
✅ workplace scenes (office, laboratory, workshop, studio, factory)
✅ human activities (working, thinking, collaborating, creating, training)
✅ landscapes and nature (mountains, forests, oceans, deserts, cities)
✅ emotions and expressions (celebration, concentration, determination, joy, sadness)
✅ sports and athletics (training, competition, victory, teamwork)
✅ technology and innovation (devices, screens, prototypes, machinery)

Stock sites are POOR in:
❌ historical figures by name (use "historical portrait" or "vintage photograph" instead)
❌ specific events ("Battle of X" → use "historical battle scene" or "military conflict")
❌ famous landmarks (unless generic like "paris eiffel tower" or "london bridge")
❌ abstract concepts ("legacy" → use "inspiring portrait" or "thoughtful expression")

**RULE 3: MATCH THE SCENE'S VOICEOVER CONTENT EXACTLY**
If scene text says: "spent years in his laboratory experimenting"
→ searchKeywords: "scientist laboratory experiment"
NOT: "innovation breakthrough" (too abstract, doesn't match the action described)

If scene text says: "celebrated with teammates on the field"
→ searchKeywords: "athletes celebrating victory"
NOT: "championship trophy" (scene is about PEOPLE celebrating, not objects)

If scene text says: "grew up in the streets dreaming of success"
→ searchKeywords: "young person city street"
NOT: "childhood dreams" (too abstract, not visually searchable)

**RULE 4: USE 2-4 WORDS, CONCRETE & SEARCHABLE**
✅ GOOD: "laboratory scientist working" (2-3 words, visual, searchable)
✅ GOOD: "athlete training stadium" (3 words, specific setting + action)
✅ GOOD: "vintage historical photograph" (for pre-1990 scenes)
❌ BAD: "innovation" (1 word, too broad, abstract)
❌ BAD: "the moment that changed everything" (too long, not searchable)
❌ BAD: "Albert Einstein laboratory" (person name = zero stock results)

**RULE 5: ADAPT TO THE DETECTED NICHE**
Based on DETECTED NICHE: ${mainNiche}, use appropriate vocabulary:

For Technology/Innovation:
- Workshop/laboratory settings: "inventor workspace", "engineering prototype"
- Tools and devices: "mechanical equipment", "technology device"
- Process: "scientist researching", "engineer designing"

For History:
- Time period markers: "1920s photograph", "vintage archive", "historical portrait"
- Generic events: "historical moment", "period photograph", "archival footage"
- Avoid: specific battle names, historical figure names

For Science/Research:
- Lab settings: "laboratory research", "scientist microscope", "chemistry experiment"
- Discovery moments: "researcher discovery", "scientific breakthrough moment"
- Equipment: "laboratory equipment closeup"

For Sports:
- Training: "athlete training", "sports practice session"
- Competition: "sports match action", "championship game"
- Emotion: "victory celebration", "determined athlete portrait"

For Business/Entrepreneurship:
- Settings: "startup office workspace", "business meeting room"
- Actions: "entrepreneur working", "team brainstorming session"
- Growth: "business success moment", "office celebration"

For Psychology/Motivation:
- Emotions: "thoughtful person portrait", "determined expression"
- Moments: "personal breakthrough moment", "inspiring human portrait"
- Settings: "person nature thinking", "contemplative portrait"

For Nature/Wildlife:
- Environments: "forest ecosystem", "ocean wildlife", "mountain landscape"
- Animals: "wildlife animal nature", "bird flying sky"
- Scenes: "nature sunset vista", "wilderness landscape"

For Art/Culture:
- Creative work: "artist studio painting", "creative workspace"
- Cultural elements: "cultural heritage", "artistic creation"
- Museums: "art gallery museum", "cultural exhibition"

**RULE 6: EMOTION AND ACTION MAPPING**
Match the emotional tone of the scene narration:

Triumph/Success/Achievement → "victory celebration", "success moment", "achievement portrait"
Struggle/Hardship/Challenge → "determined portrait", "difficult training", "overcoming obstacle"
Quiet/Reflective/Thoughtful → "thoughtful portrait", "person nature", "contemplative expression"
Intense/Dramatic/Critical → "intense competition", "dramatic moment", "critical decision"
Creative/Innovative → "creative process", "innovation workspace", "artistic creation"

**RULE 7: HISTORICAL SCENES (Pre-1990) GET SPECIAL TREATMENT**
If scene mentions historical period OR dates before 1990:
- Use "vintage" or "historical" prefix: "vintage photograph", "historical portrait"
- Add time period if helpful: "1920s photograph", "1960s archive"
- Generic is better: "historical sports moment" beats "1958 World Cup final"

═══════════════════════════════════════════════════════════════
QUALITY CHECK YOUR OWN OUTPUT
═══════════════════════════════════════════════════════════════
Before finalizing searchKeywords for a scene, ask yourself:
1. ✓ Would this query return results on Pexels/Unsplash/Pixabay?
2. ✓ Does it match what the VOICEOVER describes (not what I imagine)?
3. ✓ Is it 2-4 words, concrete, visual, searchable?
4. ✓ Did I avoid person names, specific events, abstractions?
5. ✓ Does it fit the documentary's niche and tone?

If ANY answer is NO, regenerate the searchKeywords.

═══════════════════════════════════════════════════════════════
EXAMPLES OF STRONG VISUAL-VOICEOVER ALIGNMENT
═══════════════════════════════════════════════════════════════

Scene: "Most people spend their entire lives waiting for the perfect moment."
→ searchKeywords: "person waiting contemplative" 
(matches: person + waiting + reflective mood)

Scene: "He spent countless hours in his laboratory experimenting with different mechanisms."
→ searchKeywords: "scientist laboratory experiment"
(matches: lab setting + experimental work)

Scene: "Scored 6 goals in his first 11 matches for the national team."
→ Use stat_card primitive (not stock - scene has a number!)
→ fallback searchKeywords: "soccer goal celebration"
(matches: soccer + scoring moment)

Scene: "Born in 1987 in a small Argentine town called Rosario."
→ searchKeywords: "small town argentina"
(matches: location + setting, avoids person name)

Scene: "The breakthrough came after years of failed attempts and setbacks."
→ searchKeywords: "scientist breakthrough moment"
(matches: achievement after struggle, niche-specific)

Scene: "Celebrated with his teammates as the crowd erupted in joy."
→ searchKeywords: "athletes celebrating victory"
(matches: group celebration + sports context)

Scene: "In 1962, during the Cold War tensions, the situation was critical."
→ searchKeywords: "1960s historical tension"
(matches: time period + mood, generic enough for stock sites)

═══════════════════════════════════════════════════════════════
EMOTIONAL PEAK DETECTION (Works Across All Niches)
═══════════════════════════════════════════════════════════════
Set emotionalPeak: true when the scene describes:
- A breakthrough moment (scientific discovery, invention revelation, historical turning point)
- A goal/achievement (any domain - sports victory, business milestone, personal triumph, artistic success)
- A moment of triumph or collapse (victory, defeat, success, failure, revelation, downfall)
- A critical decision or consequence
- A specific person's achievement or failure moment
- Any moment where real footage would be expected but cannot be shown
When emotionalPeak is true, prefer stat_card, quote_card, or timeline_card over stock.

═══════════════════════════════════════════════════════════════
OUTPUT FORMAT
═══════════════════════════════════════════════════════════════
Respond with ONLY a valid JSON array. No explanation. No markdown. No code fences.
One object per scene, in order. Array must have exactly ${scenes.length} elements.

[
  {
    "sceneNumber": 1,
    "visualPrimitive": "stock",
    "emotionalPeak": false,
    "componentData": null,
    "assetFallback": {
      "searchKeywords": "stock market crash graph",
      "styleProfile": "dark_cinematic"
    }
  },
  {
    "sceneNumber": 2,
    "visualPrimitive": "stat_card",
    "emotionalPeak": false,
    "componentData": {
      "label": "GOALS IN A SINGLE CALENDAR YEAR",
      "value": 91,
      "suffix": "GOALS"
    },
    "assetFallback": {
      "searchKeywords": "stadium celebration crowd",
      "styleProfile": "dark_cinematic"
    }
  }
]`;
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
  "stat_card",
  "comparison_chart",
  "quote_card",
  "timeline_card",
  "image_pan",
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
 * @param {Object} raw        - Raw contract from Gemini
 * @param {Object} scene      - Original scene (for fallback values)
 * @returns {Object}          - Validated contract
 */
function validateContract(raw, scene) {
  const primitive = VALID_PRIMITIVES.includes(raw?.visualPrimitive)
    ? raw.visualPrimitive
    : "stock";

  const styleProfile = STYLE_PROFILES.includes(raw?.assetFallback?.styleProfile)
    ? raw.assetFallback.styleProfile
    : "dark_cinematic";

  const searchKeywords =
    typeof raw?.assetFallback?.searchKeywords === "string" &&
    raw.assetFallback.searchKeywords.trim().length > 2
      ? raw.assetFallback.searchKeywords.trim().toLowerCase().slice(0, 80)
      : scene.visualPrompt; // fall back to locally-generated prompt

  // Validate componentData per primitive type
  let componentData = null;

  if (primitive === "stat_card") {
    const d = raw?.componentData || {};
    componentData =
      d.label && d.value != null
        ? {
            label: String(d.label),
            value: Number(d.value),
            suffix: String(d.suffix || ""),
          }
        : null;
    // If componentData is invalid, fall back to stock
    if (!componentData)
      return validateContract({ ...raw, visualPrimitive: "stock" }, scene);
  }

  if (primitive === "comparison_chart") {
    const d = raw?.componentData || {};
    componentData =
      d.title && Array.isArray(d.entities) && d.entities.length >= 2
        ? {
            title: String(d.title),
            metricLabel: String(d.metricLabel || ""),
            entities: d.entities,
          }
        : null;
    if (!componentData)
      return validateContract({ ...raw, visualPrimitive: "stock" }, scene);
  }

  if (primitive === "quote_card") {
    const d = raw?.componentData || {};
    componentData = d.quote
      ? { quote: String(d.quote), author: String(d.author || "") }
      : null;
    if (!componentData)
      return validateContract({ ...raw, visualPrimitive: "stock" }, scene);
  }

  if (primitive === "timeline_card") {
    const d = raw?.componentData || {};
    componentData =
      d.year && d.event
        ? {
            year: String(d.year),
            event: String(d.event),
            detail: String(d.detail || ""),
          }
        : null;
    if (!componentData)
      return validateContract({ ...raw, visualPrimitive: "stock" }, scene);
  }

  return {
    visualPrimitive: primitive,
    emotionalPeak: Boolean(raw?.emotionalPeak),
    componentData,
    assetFallback: { searchKeywords, styleProfile },
  };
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
 * Scans a scene's text for numeric statistics.
 * Returns a stat_card contract if found, null otherwise.
 * Only fires when Gemini returned 'stock' — never overrides genuine primitives.
 *
 * Logic:
 *   1. Skip if scene has strong narrative signals (story > stat)
 *   2. Skip incidental numbers (ages, years, scorelines, match counts as context)
 *   3. Only upgrade if the stat value is genuinely impressive (> 5 for goals etc.)
 *
 * @param {Object} scene
 * @param {Object} existingContract
 * @returns {Object|null} upgraded contract or null
 */
function detectLocalStat(scene, existingContract) {
  // Only upgrade 'stock' scenes — never touch a genuine primitive Gemini assigned
  if (existingContract.visualPrimitive !== "stock") return null;

  const text = scene.text || "";

  // Count narrative signals — if 2+ present, this is a story scene, keep as stock
  const narrativeCount = NARRATIVE_SIGNALS.filter((p) => p.test(text)).length;
  if (narrativeCount >= 2) return null;

  for (const { pattern, extract } of STAT_PATTERNS) {
    const match = text.match(pattern);
    if (!match) continue;

    // Check if this match is just incidental context, not the headline fact
    const isIncidental = INCIDENTAL_PATTERNS.some((p) => {
      const incidentalMatch = text.match(p);
      return incidentalMatch && incidentalMatch[0].includes(match[1]);
    });
    if (isIncidental) continue;

    const data = extract(match, text);
    if (!data || data.value <= 0) continue;

    // Minimum threshold — small numbers in context are not stat cards
    // (e.g. "scored 2 goals" is not impressive enough to warrant a card
    //  unless it's clearly a record like "World Cup final goals")
    const isWorldRecord =
      /world cup|tournament|final|career|record|history/i.test(text);
    const minValue = isWorldRecord ? 1 : 5;
    if (data.value < minValue) continue;

    return {
      visualPrimitive: "stat_card",
      emotionalPeak: existingContract.emotionalPeak,
      componentData: {
        label: data.label,
        value: data.value,
        suffix: data.suffix,
      },
      assetFallback: existingContract.assetFallback,
    };
  }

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
async function enrichScenesWithGemini(fullScript, scenes, apiKey, log, narrativeContext = null) {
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

      const prompt = buildGeminiPrompt(fullScript, chunk, narrativeContext);
      log.debug({ promptLength: prompt.length, chunkIndex, hasNarrativeContext: !!narrativeContext }, "Calling Gemini for chunk");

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

module.exports = {
  enrichScenesWithGemini,
  parseGeminiResponse,
  validateContract,
};
