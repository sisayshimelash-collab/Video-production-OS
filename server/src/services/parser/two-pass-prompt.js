'use strict';

/**
 * Two-Pass Keyword Generation System
 * 
 * PASS 1: Global script understanding (ONE Gemini call per video)
 * - Narrative summary
 * - Recurring visual subjects with canonical keywords
 * - Per-scene keyword + primitive routing with full narrative context
 * 
 * PASS 2: Scene split + asset resolution (existing logic, NO additional Gemini calls)
 */

/**
 * Blocklist of abstract/emotion words that should NEVER be primary keywords.
 * These words don't correspond to photographable subjects and cause poor stock results.
 */
const ABSTRACT_EMOTION_BLOCKLIST = new Set([
  'mysterious', 'tense', 'exciting', 'thrilling', 'dramatic', 'intense',
  'legacy', 'destiny', 'vision', 'breakthrough', 'revolution', 'innovation',
  'triumph', 'glory', 'courage', 'determination', 'perseverance', 'resilience',
  'passion', 'ambition', 'excellence', 'greatness', 'legendary', 'iconic',
  'historic', 'monumental', 'extraordinary', 'remarkable', 'incredible',
  'amazing', 'stunning', 'spectacular', 'phenomenal', 'magnificent'
]);

/**
 * Blocklist of photography/camera style terms that should NEVER be in keywords or canonical_keyword.
 * These are technical camera/lighting descriptors, not searchable subjects.
 */
const STYLE_TERM_BLOCKLIST = new Set([
  'cinematic', 'slow motion', 'shallow depth of field', 'atmospheric',
  'bokeh', 'depth of field', 'dof', '4k', '8k', 'uhd', 'hd',
  'dramatic lighting', 'golden hour', 'blue hour', 'soft light', 'hard light',
  'backlit', 'backlighting', 'silhouette', 'low angle', 'high angle',
  'wide angle', 'telephoto', 'macro', 'closeup', 'extreme closeup',
  'establishing shot', 'aerial shot', 'drone shot', 'pov', 'point of view',
  'handheld', 'steadicam', 'tracking shot', 'dolly', 'crane shot',
  'film grain', 'vintage grain', 'lens flare', 'vignette', 'color grade',
  'cinematic color', 'moody', 'atmospheric lighting'
]);

/**
 * Strips style terms from a keyword string.
 * Returns cleaned keyword string with style terms removed.
 */
function stripStyleTerms(keywords) {
  if (!keywords || typeof keywords !== 'string') return keywords;
  
  let cleaned = keywords.toLowerCase();
  
  // Remove each style term
  for (const term of STYLE_TERM_BLOCKLIST) {
    // Remove the term whether it's at the start, middle, or end
    // Also handle comma-separated lists
    const patterns = [
      new RegExp(`^${term},\\s*`, 'gi'),  // At start with comma
      new RegExp(`,\\s*${term},\\s*`, 'gi'),  // In middle with commas
      new RegExp(`,\\s*${term}\\s*$`, 'gi'),  // At end with comma
      new RegExp(`^${term}\\s*$`, 'gi'),  // Entire string
      new RegExp(`\\b${term}\\b`, 'gi')  // As a word
    ];
    
    for (const pattern of patterns) {
      cleaned = cleaned.replace(pattern, ' ');
    }
  }
  
  // Clean up multiple spaces and commas
  cleaned = cleaned
    .replace(/,\s*,+/g, ',')  // Multiple commas
    .replace(/^\s*,\s*/, '')  // Leading comma
    .replace(/\s*,\s*$/, '')  // Trailing comma
    .replace(/\s+/g, ' ')     // Multiple spaces
    .trim();
  
  return cleaned;
}

/**
 * Validates that keywords don't contain blocklisted abstract/emotion words.
 * Returns { valid: boolean, blockedWords: string[] }
 */
function validateKeywords(keywords) {
  const words = keywords.toLowerCase().split(/\s+/);
  const blockedWords = words.filter(w => ABSTRACT_EMOTION_BLOCKLIST.has(w));
  
  return {
    valid: blockedWords.length === 0,
    blockedWords
  };
}

/**
 * Builds the PASS 1 prompt for global script understanding.
 * This is sent ONCE per video to Gemini, replacing the current per-scene keyword generation.
 * 
 * @param {string} fullScript - Complete script text
 * @param {Array} scenes - Array of scene objects
 * @param {string|null} customPrompt - Optional custom prompt from niche (overrides default behavior)
 */
function buildTwoPassPrompt(fullScript, scenes, customPrompt = null) {
  const sceneList = scenes
    .map((s, i) => `LINE ${i + 1}: ${s.text}`)
    .join('\n\n');

  // ═══════════════════════════════════════════════════════════════
  // IF/ELSE: Custom Prompt Mode vs Default Two-Pass Prompt
  // ═══════════════════════════════════════════════════════════════
  
  if (customPrompt && customPrompt.trim().length > 0) {
    // ────────────────────────────────────────────────────────────
    // CUSTOM PROMPT MODE - Use ONLY user's instructions
    // ────────────────────────────────────────────────────────────
    return `
═══════════════════════════════════════════════════════════════
🎯 CUSTOM PROMPT MODE (TWO-PASS)
═══════════════════════════════════════════════════════════════

You are following USER-PROVIDED INSTRUCTIONS ONLY.
Ignore all default system behaviors and rules.
Follow the user's instructions EXACTLY as written below.

USER INSTRUCTIONS:
${customPrompt.trim()}

═══════════════════════════════════════════════════════════════
SCRIPT CONTEXT:
═══════════════════════════════════════════════════════════════

${fullScript.slice(0, 3000)}${fullScript.length > 3000 ? "\n[...script continues...]" : ""}

═══════════════════════════════════════════════════════════════
SCENES TO PROCESS (${scenes.length} scenes):
═══════════════════════════════════════════════════════════════

${sceneList}

═══════════════════════════════════════════════════════════════
OUTPUT FORMAT (REQUIRED - Two-Pass Schema):
═══════════════════════════════════════════════════════════════

You MUST return a JSON object with this exact structure (no markdown, no code blocks):

{
  "summary": {
    "subject": "Brief subject description following user rules",
    "narrative_arc": "Story structure summary",
    "tone": "Emotional tone following user requirements"
  },
  "recurring_subjects": [
    {
      "subject": "Recurring visual element (following user rules)",
      "aliases": ["alternative names"],
      "canonical_keyword": "keyword phrase following user instructions (NO style terms like 'cinematic', 'slow motion', 'atmospheric')",
      "explanation": "why this works with user requirements"
    }
  ],
  "scenes": [
    {
      "scene": 1,
      "entity_reference": false,
      "entity_name": null,
      "keywords_primary": "primary keywords following user rules",
      "keywords_fallback": "fallback keywords",
      "asset_type": "stock_photo_video",
      "visual_notes": "brief explanation"
    }
  ]
}

MANDATORY FIELDS FOR EVERY SCENE:
- entity_reference (boolean): true if scene mentions Jeff Bezos, Kodak, Eiffel Tower, or any real notable person/place/organization
- entity_name (string or null): the actual name if entity_reference is true, otherwise null
- keywords_primary (string): generic visual terms, NEVER include real entity names OR style terms (no "cinematic", "slow motion", "atmospheric", "shallow depth of field")
- keywords_fallback (string): broader fallback terms, NEVER include real entity names OR style terms

CRITICAL: Do NOT add photography/camera style terms like "cinematic", "slow motion", "shallow depth of field", "atmospheric", "bokeh", "4k" to ANY keywords or canonical_keyword fields. User wants ONLY subject matter, not camera/style descriptors.

EXAMPLES OF ENTITY DETECTION:
- Scene: "Jeff Bezos quit his job" → entity_reference: true, entity_name: "Jeff Bezos", keywords_primary: "business entrepreneur"
- Scene: "Kodak faced a problem" → entity_reference: true, entity_name: "Kodak", keywords_primary: "vintage camera company"
- Scene: "A person made a choice" → entity_reference: false, entity_name: null, keywords_primary: "person contemplating decision"

EXAMPLE OF CORRECT RECURRING SUBJECT (NO STYLE TERMS):
{
  "subject": "Calm Water Scenes",
  "canonical_keyword": "still water, calm lake",  ← CORRECT: Just the subject
  NOT: "cinematic, slow motion, atmospheric, still water"  ← WRONG: Has style terms!
}

CRITICAL REMINDERS:
- Follow user instructions EXACTLY
- ALWAYS include entity_reference and entity_name fields for EVERY scene
- If scene mentions a real person/place/organization: entity_reference=true, entity_name="Name"
- If no real entity: entity_reference=false, entity_name=null
- NEVER put real entity names in keywords_primary or keywords_fallback
- NEVER add style terms like "cinematic", "slow motion", "atmospheric", "shallow depth of field" to keywords or canonical_keyword fields
- ${customPrompt.includes('NEVER') || customPrompt.includes('Never') ? 'Pay special attention to NEVER rules in user instructions' : ''}
- ${customPrompt.includes('ONLY') || customPrompt.includes('Only') ? 'Pay special attention to ONLY rules in user instructions' : ''}
- ${customPrompt.includes('BAN') || customPrompt.includes('forbidden') ? 'Strictly enforce all ban lists and forbidden elements' : ''}
- Output valid JSON only (no extra text)
`;
  }

  // ────────────────────────────────────────────────────────────
  // DEFAULT TWO-PASS PROMPT
  // ────────────────────────────────────────────────────────────

  return `You are a visual asset keyword generator for a YouTube documentary production pipeline.

Your task is to analyze the COMPLETE script and generate a global understanding that will be used to select stock photos/videos for EVERY scene in the documentary.

═══════════════════════════════════════════════════════════════
🎯 YOUR MISSION: TWO-PASS KEYWORD GENERATION
═══════════════════════════════════════════════════════════════

**WHY THIS MATTERS:**
Currently, each scene is keyworded INDEPENDENTLY, causing:
- Same subject (e.g., "Lionel Messi") gets different keywords across scenes → visual inconsistency
- Abstract keywords (e.g., "legacy", "breakthrough") that don't match photographable subjects → black screens
- No awareness of narrative arc or recurring themes → poor stock selection

**YOUR SOLUTION:**
Generate ONE JSON response containing:
1. A narrative summary (subject, arc, tone)
2. A list of recurring visual subjects with CANONICAL keywords (used every time)
3. Per-scene keywords that already incorporate context from #1 and #2

═══════════════════════════════════════════════════════════════
📖 FULL SCRIPT CONTEXT (Read this FIRST to understand the narrative)
═══════════════════════════════════════════════════════════════

${fullScript}

═══════════════════════════════════════════════════════════════
📋 SCENES TO ANALYZE (${scenes.length} scenes, one per line)
═══════════════════════════════════════════════════════════════

${sceneList}

═══════════════════════════════════════════════════════════════
📦 OUTPUT SCHEMA (MUST MATCH EXACTLY)
═══════════════════════════════════════════════════════════════

{
  "summary": {
    "subject": "What is this documentary about? (1-2 sentences)",
    "narrative_arc": "What is the story structure? (beginning/middle/end summary)",
    "tone": "What is the emotional/documentary tone? (e.g., 'inspirational sports biography', 'historical documentary', 'scientific exploration')"
  },
  
  "recurring_subjects": [
    {
      "subject": "Main person, place, or entity mentioned 2+ times",
      "aliases": ["Alternative names/references for this subject"],
      "canonical_keyword": "Stock-searchable keyword phrase to use EVERY time (3-5 words, concrete, visual)",
      "explanation": "Why this keyword works for stock search"
    }
  ],
  
  "scenes": [
    {
      "scene_number": 1,
      "asset_type": "stock_photo_video" or "primitive",
      "primitive_hint": "stat_card" | "quote_card" | "chart" | "timeline" | null,
      "entity_reference": false,
      "entity_name": null,
      "keywords_primary": "PRIMARY searchable keywords (3-5 words, concrete, NO abstract emotions, NO real entity names)",
      "keywords_fallback": "BROADER/SAFER fallback keywords if primary finds nothing (2-3 words, more generic, NO real entity names)",
      "visual_notes": "Brief explanation of why these keywords match the scene narration"
    }
  ]
}

═══════════════════════════════════════════════════════════════
🚫 CRITICAL KEYWORD RULES (FOLLOW EXACTLY OR PIPELINE FAILS)
═══════════════════════════════════════════════════════════════

**RULE 1: NO ABSTRACT/EMOTION WORDS AS PRIMARY KEYWORDS**

❌ FORBIDDEN primary keywords (these find NOTHING on stock sites):
- Emotions: mysterious, tense, exciting, thrilling, dramatic, intense
- Abstractions: legacy, destiny, vision, breakthrough, revolution, innovation
- Superlatives: legendary, iconic, extraordinary, remarkable, incredible, amazing

✅ INSTEAD, use CONCRETE VISUALS:
- "mysterious" → "person shadows dark alley" or "foggy landscape night"
- "legacy" → "elderly person portrait reflective" or "historical photograph vintage"
- "breakthrough" → "scientist excited laboratory discovery" or "inventor workshop machinery"
- "dramatic" → "athlete intense competition closeup" or "stormy sky landscape"

**RULE 2: MATCH PHOTOGRAPHABLE SUBJECTS, NOT INTERPRETATIONS**

Read the scene text LITERALLY and identify what is VISUALLY happening:

Scene: "Spent years in his laboratory experimenting with different mechanisms"
✅ keywords_primary: "scientist laboratory equipment experiment"
✅ keywords_fallback: "laboratory workspace"
❌ keywords_primary: "innovation breakthrough" ← too abstract, not in the narration

Scene: "Celebrated with his teammates on the field after the victory"
✅ keywords_primary: "athletes celebrating victory field"
✅ keywords_fallback: "sports team celebration"
❌ keywords_primary: "triumph glory" ← abstract, not photographable

Scene: "The decision that would change everything"
✅ keywords_primary: "person thoughtful serious portrait"
✅ keywords_fallback: "contemplative portrait"
❌ keywords_primary: "destiny moment" ← not searchable

**RULE 3: USE CANONICAL KEYWORDS FOR RECURRING SUBJECTS**

If a subject appears in recurring_subjects, the scene's keywords_primary MUST include or be heavily influenced by that subject's canonical_keyword.

Example:
recurring_subjects: [{"subject": "Lionel Messi", "canonical_keyword": "soccer player closeup portrait"}]

Scene 5: "Messi's breakthrough came in 2005"
✅ keywords_primary: "soccer player training breakthrough moment"
✅ keywords_fallback: "soccer player portrait"
❌ keywords_primary: "young athlete training" ← doesn't use canonical keyword

Scene 12: "Messi celebrated with his teammates"
✅ keywords_primary: "soccer player celebrating team victory"
✅ keywords_fallback: "soccer celebration"

**RULE 4: ENTITY DETECTION (NEW - FOR WIKIMEDIA COMMONS)**

When a scene mentions a REAL, NOTABLE named entity (person, place, organization, landmark):
- Set entity_reference: true
- Set entity_name: "Exact Name" (e.g., "Jeff Bezos", "Kodak", "Eiffel Tower")
- DO NOT put the entity name in keywords_primary or keywords_fallback
- Instead, use GENERIC descriptive terms

Examples:

Scene: "Jeff Bezos founded Amazon in 1994"
✅ entity_reference: true
✅ entity_name: "Jeff Bezos"
✅ keywords_primary: "business entrepreneur startup founder"
✅ keywords_fallback: "executive office workspace"
❌ keywords_primary: "jeff bezos office" ← Will fail on stock sites!

Scene: "Kodak invented the digital camera but buried it"
✅ entity_reference: true
✅ entity_name: "Kodak"
✅ keywords_primary: "vintage camera photography equipment"
✅ keywords_fallback: "analog camera technology"
❌ keywords_primary: "kodak camera" ← Company name should be in entity_name

Scene: "The Eiffel Tower stood as a symbol of progress"
✅ entity_reference: true
✅ entity_name: "Eiffel Tower"
✅ keywords_primary: "famous landmark iron structure"
✅ keywords_fallback: "architectural monument"

Scene: "A company grew rapidly in the tech sector" (NO specific entity named)
✅ entity_reference: false
✅ entity_name: null
✅ keywords_primary: "modern office technology workspace"
✅ keywords_fallback: "business growth"

**WHY THIS MATTERS:**
- entity_name triggers Wikimedia Commons search for REAL photos
- keywords stay generic so stock sites (Pexels/Pixabay) can find fallback images
- Prevents failed searches like "Jeff Bezos office" on sites without celebrity photos

**RULE 5: PRIMARY VS FALLBACK KEYWORDS**

- **keywords_primary**: Specific to the scene's action/setting/emotion (3-5 words, NO entity names)
  - Example: "scientist excited laboratory breakthrough discovery"
  
- **keywords_fallback**: Broader, more generic, guaranteed to return SOME results (2-3 words, NO entity names)
  - Example: "laboratory scientist"
  - Think: "If primary finds nothing, this MUST work"

**RULE 6: ASSET_TYPE ROUTING**

Use "stock_photo_video" for 95% of scenes:
- Narrative scenes
- Action/emotion scenes
- Settings/locations
- People/activities

Use "primitive" ONLY for:
- Explicit statistics with numbers ("39 goals in 46 matches")
  - primitive_hint: "stat_card"
- Direct quotes ("He said: '...'")
  - primitive_hint: "quote_card"
- Comparisons with data ("Player A vs Player B")
  - primitive_hint: "chart"
- Timeline events with dates ("In 1987...")
  - primitive_hint: "timeline"

⚠️ IMPORTANT: Even primitive scenes need keywords_primary + keywords_fallback in case the primitive renderer fails (fallback to stock).

═══════════════════════════════════════════════════════════════
✅ QUALITY CHECKLIST (Validate your output before returning)
═══════════════════════════════════════════════════════════════

For EVERY scene, verify:
1. ✓ keywords_primary contains 3-5 concrete, visual, photographable words
2. ✓ keywords_primary contains NO words from the abstract/emotion blocklist
3. ✓ keywords_primary contains NO real entity names (put those in entity_name instead)
4. ✓ keywords_primary matches what the NARRATION describes (not your interpretation)
5. ✓ keywords_fallback is broader/safer and WILL return stock results
6. ✓ keywords_fallback contains NO real entity names
7. ✓ If scene mentions a real notable entity, entity_reference=true and entity_name="Name"
8. ✓ If scene mentions a recurring subject, keywords use that subject's canonical_keyword
9. ✓ asset_type is "stock_photo_video" unless scene explicitly has stats/quotes/data
10. ✓ If asset_type is "primitive", primitive_hint is one of: stat_card, quote_card, chart, timeline

═══════════════════════════════════════════════════════════════
📤 RESPONSE FORMAT
═══════════════════════════════════════════════════════════════

Return ONLY valid JSON matching the schema above.
NO markdown. NO code fences. NO explanations.
Just the JSON object starting with { and ending with }.

The "scenes" array MUST have exactly ${scenes.length} entries, one per line in the script.
`;
}

module.exports = {
  buildTwoPassPrompt,
  validateKeywords,
  stripStyleTerms,
  ABSTRACT_EMOTION_BLOCKLIST,
  STYLE_TERM_BLOCKLIST
};
