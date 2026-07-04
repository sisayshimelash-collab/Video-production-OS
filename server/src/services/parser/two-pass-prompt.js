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
      "canonical_keyword": "keyword phrase following user instructions",
      "explanation": "why this works with user requirements"
    }
  ],
  "scenes": [
    {
      "scene": 1,
      "keywords_primary": "primary keywords following user rules",
      "keywords_fallback": "fallback keywords",
      "asset_type": "stock_photo_video",
      "visual_notes": "brief explanation"
    }
  ]
}

CRITICAL REMINDERS:
- Follow user instructions EXACTLY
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
      "keywords_primary": "PRIMARY searchable keywords (3-5 words, concrete, NO abstract emotions)",
      "keywords_fallback": "BROADER/SAFER fallback keywords if primary finds nothing (2-3 words, more generic)",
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

**RULE 4: PRIMARY VS FALLBACK KEYWORDS**

- **keywords_primary**: Specific to the scene's action/setting/emotion (3-5 words)
  - Example: "scientist excited laboratory breakthrough discovery"
  
- **keywords_fallback**: Broader, more generic, guaranteed to return SOME results (2-3 words)
  - Example: "laboratory scientist"
  - Think: "If primary finds nothing, this MUST work"

**RULE 5: ASSET_TYPE ROUTING**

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
3. ✓ keywords_primary matches what the NARRATION describes (not your interpretation)
4. ✓ keywords_fallback is broader/safer and WILL return stock results
5. ✓ If scene mentions a recurring subject, keywords use that subject's canonical_keyword
6. ✓ asset_type is "stock_photo_video" unless scene explicitly has stats/quotes/data
7. ✓ If asset_type is "primitive", primitive_hint is one of: stat_card, quote_card, chart, timeline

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
  ABSTRACT_EMOTION_BLOCKLIST
};
