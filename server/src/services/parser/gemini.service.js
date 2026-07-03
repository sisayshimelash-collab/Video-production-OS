"use strict";

const { buildLocalPrompt } = require("./prompt.service");
const { buildTwoPassPrompt, validateKeywords } = require("./two-pass-prompt");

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
🚨 CRITICAL SYSTEM CONFIGURATION 🚨
═══════════════════════════════════════════════════════════════

PRIMITIVES ARE DISABLED SYSTEM-WIDE. You CANNOT use:
❌ stat_card - DISABLED (will cause error)
❌ comparison_chart - DISABLED (will cause error)
❌ quote_card - DISABLED (will cause error)
❌ timeline_card - DISABLED (will cause error)

YOU MUST ONLY USE:
✅ "stock" - For 95% of scenes (images/videos from stock providers)
✅ "image_pan" - For <5% historical scenes (Ken Burns effect, pre-1990 only)

If you generate ANY primitive other than "stock" or "image_pan",
the video generation will FAIL. This is NOT optional.

═══════════════════════════════════════════════════════════════
YOUR CRITICAL MISSION
═══════════════════════════════════════════════════════════════
For each scene, you must generate searchKeywords that:
1. ✓ WILL ACTUALLY FIND CONTENT on stock sites (Pexels, Pixabay, Unsplash)
2. ✓ MATCH THE EXACT VOICEOVER NARRATION (not your interpretation)
3. ✓ USE CONCRETE VISUAL TERMS (not abstractions or names)
4. ✓ ARE 3-5 WORDS, EXTREMELY SPECIFIC, DESCRIPTIVE AND VISUAL

BAD KEYWORDS = NO VISUALS FOUND = BLACK SCREEN
Your searchKeywords determine whether the video has compelling visuals or falls back to generic backgrounds.

QUALITY OVER SPEED: Take time to craft PERFECT searchKeywords.
Each keyword must be:
- Ultra-specific (not "office" but "modern office workspace desk")
- Action-oriented when possible ("scientist working laboratory")
- Setting-descriptive ("athlete training olympic stadium")
- Emotion-matched ("thoughtful person portrait nature")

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
VISUAL PRIMITIVE SELECTION RULES - IMAGES AND VIDEOS ONLY
═══════════════════════════════════════════════════════════════

⚠️ CRITICAL RULE: PRIMITIVES ARE COMPLETELY DISABLED ⚠️

You MUST ONLY use these two visualPrimitive types:
1. "stock" - For ALL scenes (default, most common)
2. "image_pan" - ONLY for historical scenes (before 1990)

❌ NEVER USE THESE (THEY ARE DISABLED):
- stat_card (FORBIDDEN - even if scene has numbers)
- comparison_chart (FORBIDDEN - even if comparing entities)
- quote_card (FORBIDDEN - even if scene has quotes)
- timeline_card (FORBIDDEN - even if scene has years)

**MANDATORY RULES:**
- Every scene MUST be either "stock" or "image_pan"
- NO exceptions for numbers, stats, quotes, or comparisons
- If scene has statistics → use "stock" with searchKeywords about the sport/activity
- If scene has quotes → use "stock" with searchKeywords about the speaker's setting
- If scene has years/dates AND is before 1990 → use "image_pan"
- If scene has years/dates after 1990 → use "stock"

**When to use "stock":** (USE THIS FOR 95% OF SCENES)
- Any narrative scene
- Scenes with statistics or numbers (searchKeywords: "athlete competing", "sports action")
- Scenes with quotes (searchKeywords: setting where quote was said)
- Modern scenes (after 1990)
- Action scenes, emotional scenes, achievement scenes
- assetFallback.styleProfile options: "dark_cinematic", "bright_documentary", "vintage_grain"

**When to use "image_pan":** (USE RARELY, ONLY FOR OLD HISTORICAL)
- ONLY if scene mentions time period before 1990
- ONLY for historical figures/events pre-1990
- Ken Burns pan effect on historical photographs
- assetFallback.styleProfile must be "vintage_grain"
- searchKeywords: "historical photograph 1960s", "vintage portrait 1950s"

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

🚨 STRICT CONCRETE NOUN PRIORITY (NEW):
Prioritize these in order:
1. Physical objects (vault, door, building, machine, trophy, equipment)
2. Specific settings (laboratory, stadium, fortress, factory, office)
3. Visible actions (working, building, training, examining, celebrating)
4. Human subjects ONLY if they're the main focus (scientist, athlete, engineer)

AVOID unless explicitly mentioned in text:
❌ Weather elements (rain, clouds, sky, storm) - unless scene text mentions weather
❌ Generic buildings (church, house, tower) - unless scene text mentions these
❌ Decorative elements (flowers, lights, decorations) - unless scene text mentions these
❌ Abstract backgrounds (patterns, textures, colors) - never use these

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

**RULE 4: USE 2-5 WORDS, EXTREMELY CONCRETE & VISUAL**
Your searchKeywords are the ONLY thing preventing black screens. Make them count.

✅ EXCELLENT: "scientist working laboratory equipment" (4 words, ultra-specific)
✅ EXCELLENT: "athlete sprinting track competition" (4 words, action + setting)
✅ EXCELLENT: "engineer examining blueprint workspace" (4 words, profession + action + setting)
✅ GOOD: "laboratory scientist working" (3 words, visual, searchable)
✅ GOOD: "athlete training stadium" (3 words, specific setting + action)
✅ GOOD: "vintage sports photograph 1960s" (4 words, for pre-1990 scenes)

❌ BAD: "innovation" (1 word, too broad, abstract, WILL FAIL)
❌ BAD: "legacy" (1 word, abstract, NO IMAGES EXIST)
❌ BAD: "the moment that changed everything" (too long, not searchable)
❌ BAD: "Albert Einstein laboratory" (person name = ZERO stock results)
❌ BAD: "revolutionary breakthrough" (abstract, vague, WILL FAIL)

**CRITICAL INSIGHT:**
Abstract words like "innovation", "legacy", "revolution", "breakthrough", "destiny", "vision"
are NOT SEARCHABLE on stock sites. They return irrelevant or zero results.
Instead, describe the CONCRETE VISUAL SCENE where these concepts happen:
- "innovation" → "inventor workspace machinery"
- "legacy" → "portrait thoughtful expression"
- "revolution" → "crowd protest historical"
- "breakthrough" → "scientist excited laboratory discovery"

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

**RULE 8: GENDER CONSISTENCY IN VISUAL SEARCH (CRITICAL FOR NARRATIVE COHEREN CE)**
🚨 THE AI MUST FIRST ANALYZE THE FULL SCRIPT TO DETECT GENDER CONTEXT 🚨

**MANDATORY GENDER ANALYSIS STEPS:**
1. **Read the FULL SCRIPT first** (at the top of this prompt) to identify gender context
2. **Detect pronouns**: Look for "he/him/his" vs "she/her/hers" patterns throughout script
3. **Detect gender-specific terms**: "male/man/guy/boy/gentleman" vs "female/woman/girl/lady"
4. **Count occurrences**: If 70%+ of references are one gender, that's the story's gender
5. **Apply consistently**: ALL visual search keywords must match detected gender

**GENDER DETECTION RULES:**
- **Male-focused story**: If script predominantly uses "he/him/his" or "man/guy/male" → Use MALE in searchKeywords
- **Female-focused story**: If script predominantly uses "she/her/hers" or "woman/lady/female" → Use FEMALE in searchKeywords
- **Neutral/Inclusive story**: If script uses "they/them" or mixes genders equally → Use NEUTRAL terms

**APPLYING GENDER TO SEARCHKEYWORDS:**

**If story is about a MALE subject:**
✅ CORRECT: "male entrepreneur working office", "businessman portrait", "man thinking contemplative"
❌ WRONG: "entrepreneur working office" (gender ambiguous - could return female images)
❌ WRONG: "female entrepreneur" (contradicts the story's subject)

**If story is about a FEMALE subject:**
✅ CORRECT: "female scientist laboratory", "businesswoman portrait", "woman determined expression"
❌ WRONG: "scientist laboratory" (gender ambiguous - could return male images)
❌ WRONG: "male scientist" (contradicts the story's subject)

**If story is NEUTRAL or INCLUSIVE:**
✅ CORRECT: "entrepreneur working", "scientist laboratory", "person thinking"
✅ CORRECT: "diverse team meeting", "people collaborating", "professionals workspace"

**GENDER KEYWORD VOCABULARY:**

For MALE subjects, use:
- Explicit: "male", "man", "gentleman", "guy", "father", "son", "brother", "boy"
- Occupations: "businessman", "sportsman", "salesman", "male athlete", "male scientist"
- Descriptions: "bearded man", "man in suit", "male portrait"

For FEMALE subjects, use:
- Explicit: "female", "woman", "lady", "girl", "mother", "daughter", "sister"
- Occupations: "businesswoman", "sportswoman", "female athlete", "female scientist"
- Descriptions: "professional woman", "woman in business attire", "female portrait"

For NEUTRAL/INCLUSIVE, use:
- Generic: "person", "people", "entrepreneur", "scientist", "athlete", "professional"
- Plural: "team", "group", "colleagues", "crowd", "community"
- Role-focused: "executive", "innovator", "researcher", "creator"

**EXAMPLES WITH GENDER CONTEXT:**

Example 1: MALE-focused story
Script: "Let me tell you about the day everything changed for one entrepreneur I studied. He was 24, broke, and three months behind on rent. He opened a spreadsheet..."
→ Gender Detection: 100% male (uses "he" throughout, "entrepreneur" male)
→ Scene 1: searchKeywords: "male entrepreneur working laptop determined"
→ Scene 2: searchKeywords: "young man financial stress contemplative"
→ Scene 3: searchKeywords: "businessman spreadsheet office workspace"
❌ WRONG: "entrepreneur working laptop" ← This might return FEMALE images!
❌ WRONG: "female entrepreneur" ← Contradicts the male subject!

Example 2: FEMALE-focused story  
Script: "She was a scientist who changed biology forever. Her laboratory became her sanctuary. She spent decades researching..."
→ Gender Detection: 100% female (uses "she/her" throughout)
→ Scene 1: searchKeywords: "female scientist portrait laboratory"
→ Scene 2: searchKeywords: "woman researcher working microscope"
→ Scene 3: searchKeywords: "female biologist laboratory equipment"
❌ WRONG: "scientist portrait laboratory" ← This might return MALE images!

Example 3: NEUTRAL/INCLUSIVE story
Script: "Every entrepreneur faces this moment. They must decide whether to quit or push forward. The market doesn't wait..."
→ Gender Detection: Neutral (uses "they", no specific gender mentioned)
→ Scene 1: searchKeywords: "entrepreneur contemplative decision moment"
→ Scene 2: searchKeywords: "business professional working office"
→ Scene 3: searchKeywords: "diverse entrepreneurs team meeting"
✅ CORRECT: Gender-neutral terms are appropriate here

**CRITICAL MISTAKES TO AVOID:**

❌ **Story about male** + searchKeywords: "entrepreneur working" → Returns female images (BAD!)
✅ **Story about male** + searchKeywords: "male entrepreneur working" → Returns male images (GOOD!)

❌ **Story about female** + searchKeywords: "scientist laboratory" → Returns male images (BAD!)
✅ **Story about female** + searchKeywords: "female scientist laboratory" → Returns female images (GOOD!)

❌ **Story about male** + searchKeywords: "female athlete training" → Gender contradiction (BAD!)
✅ **Story about male** + searchKeywords: "male athlete training stadium" → Consistent (GOOD!)

**WHY THIS MATTERS:**
- Gender inconsistency breaks narrative immersion and confuses viewers
- If story says "he" but visuals show "she", it creates cognitive dissonance
- Stock sites have BOTH male and female images - you MUST specify which to get
- Generic terms like "entrepreneur", "scientist", "athlete" return MIXED gender results
- Only by adding "male"/"female" prefix do you get gender-consistent visuals

**RULE 9: GLOBAL THEME FILTER (MAINTAIN CONTEXTUAL CONSISTENCY)**
🚨 CRITICAL: Abstract topics MUST stay within the video's established theme 🚨

**THE PROBLEM:**
When the script shifts to abstract or technical topics (like "color receptors", "brain processing", "data analysis"), 
the system defaults to generic business/office stock footage (pie charts, office workers, business meetings).

**THE SOLUTION:**
**ALWAYS maintain the GLOBAL THEME of the video**, even when discussing abstract concepts.

**How to Apply:**
1. **Identify the video's MAIN THEME** from the full script:
   - Nature/Wildlife → underwater, animals, ecosystems
   - Science → laboratories, research, biology
   - Technology → innovation, engineering, devices
   - Business → entrepreneurship, office, workspace
   - Sports → athletics, training, competition
   - History → historical photos, archives, period imagery

2. **When scene mentions ABSTRACT topics**, translate them through the MAIN THEME filter:

**Example: Nature/Wildlife Video (Mantis Shrimp)**

❌ BAD (Theme-Breaking):
Scene: "While we have three color receptors, they have sixteen"
→ searchKeywords: "data visualization pie chart" ❌ WRONG THEME!
→ searchKeywords: "business analyst computer" ❌ WRONG THEME!
→ Result: Office/business stock footage in a nature documentary

✅ GOOD (Theme-Maintained):
Scene: "While we have three color receptors, they have sixteen"
→ searchKeywords: "mantis shrimp close-up eye detail underwater" ✅ STAYS IN THEME!
→ searchKeywords: "peacock mantis shrimp colorful underwater macro" ✅ STAYS IN THEME!
→ Result: Consistent underwater visuals

**Example: Science Video (Lab Research)**

❌ BAD:
Scene: "Scientists still don't fully understand how their brains process information"
→ searchKeywords: "business meeting discussion" ❌ WRONG THEME!

✅ GOOD:
Scene: "Scientists still don't fully understand how their brains process information"
→ searchKeywords: "marine biologist underwater research equipment" ✅ STAYS IN THEME!
→ searchKeywords: "scientist examining marine specimen microscope" ✅ STAYS IN THEME!

**THEME FILTER TABLE:**

Main Theme → Abstract Concept → BAD Keywords (Theme-Breaking) vs GOOD Keywords (Theme-Consistent)

Nature/Wildlife:
- "color receptors" → BAD: "pie chart data" | GOOD: "animal eye close-up macro"
- "brain processing" → BAD: "business analyst" | GOOD: "mantis shrimp underwater detail"
- "information" → BAD: "computer screen" | GOOD: "marine creature behavior"

Science/Lab:
- "data analysis" → BAD: "office worker" | GOOD: "laboratory research equipment"

Technology:
- "breakthrough" → BAD: "abstract concept" | GOOD: "inventor workspace prototype"

Business:
- "innovation" → BAD: "abstract shapes" | GOOD: "entrepreneur office workspace"

Sports:
- "statistics" → BAD: "pie chart" | GOOD: "athlete training action"

**MANDATORY RULE:**
If the video's first 3 scenes establish a theme (e.g., underwater/ocean), 
**EVERY SUBSEQUENT SCENE** must maintain that theme, even when discussing abstract topics.

**Quick Test:**
- Does this keyword match the visual world established in scene 1?
- Would this asset look out of place next to the video's main subject?
- If YES to second question → regenerate keywords within the theme

**RULE 11: SPECIFIC ENTITY VERIFICATION & ENVIRONMENTAL FALLBACK**
🚨 CRITICAL: Prevent wrong species substitution - better to show environment than wrong animal 🚨

**THE PROBLEM:**
When the script is entirely about a SPECIFIC BIOLOGICAL ENTITY (e.g., "anglerfish"), 
if that exact species isn't available in stock databases, the system substitutes OTHER DISTINCT SPECIES.

**Example of Failure:**
- Script about: **"anglerfish"** (deep-sea fish with bioluminescent lure)
- System can't find: "anglerfish" assets
- System substitutes: **jellyfish**, **lionfish**, **sardines** ❌ COMPLETELY WRONG!
- Problem: These are recognizably different animals - viewers notice immediately

**THE SOLUTION:**
Detect core subject entity + generate ENVIRONMENTAL fallback keywords (not other species).

**STEP 1: CORE SUBJECT ENTITY DETECTION**

At the start of analysis, identify if the video has a SPECIFIC BIOLOGICAL/TECHNICAL ENTITY as its main subject:

**Biological Entities:**
- Specific species: "anglerfish", "mantis shrimp", "axolotl", "narwhal", "coelacanth"
- Specific breeds: "bengal tiger", "golden eagle", "great white shark"
- Rare organisms: "blobfish", "mimic octopus", "glass frog"

**Technical Entities:**
- Specific machines: "steam locomotive", "F-22 Raptor", "Saturn V rocket"
- Specific buildings: "Burj Khalifa", "Colosseum", "Taj Mahal"
- Specific inventions: "telegraph machine", "cotton gin", "printing press"

**How to Detect:**
1. Read full script
2. Count mentions of the specific entity name (3+ mentions = core subject)
3. Check if entity is highly specific (not generic like "fish" or "building")
4. Flag as STRICT ENTITY LOCK if true

**STEP 2: GENERATE ENVIRONMENT-BASED FALLBACK KEYWORDS**

When you identify a STRICT ENTITY LOCK, you MUST generate fallback keywords that describe:
- **The environment/habitat** (not other animals)
- **Atmospheric qualities** (not other creatures)
- **Abstract representations** (not substitute species)

**MANDATORY FALLBACK STRUCTURE:**

For PRIMARY searchKeywords:
→ Use the specific entity name: "anglerfish deep sea"

For FALLBACK searchKeywordsFallback:
→ Use environment/atmosphere: "deep ocean abyss darkness bioluminescence"

**NEVER use other species names in fallback keywords when core subject is specific.**

**EXAMPLES:**

✅ CORRECT - Anglerfish Video:

Scene: "The anglerfish lurks in the deep ocean"
→ searchKeywords: "anglerfish deep sea bioluminescent lure"
→ searchKeywordsFallback: "deep ocean abyss darkness mysterious"
→ strictEntityLock: true
→ coreEntity: "anglerfish"
❌ WRONG fallback: "lionfish underwater" (different species!)
❌ WRONG fallback: "jellyfish deep sea" (different species!)

Scene: "Its bioluminescent lure attracts prey"
→ searchKeywords: "anglerfish glowing lure deep sea"
→ searchKeywordsFallback: "bioluminescence ocean darkness light underwater"
→ strictEntityLock: true
→ coreEntity: "anglerfish"
❌ WRONG fallback: "glowing jellyfish" (different species!)

✅ CORRECT - Axolotl Video:

Scene: "The axolotl is a salamander that never grows up"
→ searchKeywords: "axolotl salamander pink underwater"
→ searchKeywordsFallback: "aquatic amphibian habitat freshwater plants"
→ strictEntityLock: true
→ coreEntity: "axolotl"
❌ WRONG fallback: "salamander underwater" (could be any salamander!)

✅ CORRECT - Coelacanth Video:

Scene: "The coelacanth was thought extinct for millions of years"
→ searchKeywords: "coelacanth prehistoric fish deep ocean"
→ searchKeywordsFallback: "ancient ocean depths mysterious marine silhouette"
→ strictEntityLock: true
→ coreEntity: "coelacanth"
❌ WRONG fallback: "prehistoric fish fossil" (generic, not coelacanth!)

**ENVIRONMENT-BASED FALLBACK CATEGORIES:**

**Deep Sea Creatures** (anglerfish, coelacanth, giant squid):
- Environment: "deep ocean abyss darkness", "ocean trench black water"
- Atmosphere: "mysterious marine depths", "underwater darkness bioluminescence"
- Abstract: "deep sea silhouette mysterious", "ocean abyss shadows"

**Rare Amphibians** (axolotl, glass frog, fire salamander):
- Environment: "freshwater aquatic habitat plants", "tropical pond ecosystem"
- Atmosphere: "clear water aquatic vegetation", "underwater plants freshwater"
- Abstract: "aquatic amphibian habitat close-up", "freshwater ecosystem macro"

**Rare Marine Life** (mantis shrimp, mimic octopus, leafy sea dragon):
- Environment: "coral reef ecosystem colorful", "tropical ocean reef"
- Atmosphere: "underwater coral habitat vibrant", "marine ecosystem diversity"
- Abstract: "coral reef life macro detail", "ocean reef biodiversity"

**Extinct/Ancient Creatures** (dodo, mammoth, saber-tooth tiger):
- Environment: "prehistoric landscape ancient", "ice age tundra"
- Atmosphere: "ancient world historical atmosphere", "prehistoric era environment"
- Abstract: "extinction memorial historical illustration", "prehistoric animal habitat"

**Specific Aircraft/Vehicles** (SR-71 Blackbird, Concorde):
- Environment: "aviation history museum display", "aircraft hangar vintage"
- Atmosphere: "aviation golden age nostalgic", "aerospace engineering historic"
- Abstract: "flight history documentary archival", "aviation milestone photograph"

**MANDATORY RULES:**

1. **If script mentions a specific entity 3+ times** → Flag as strictEntityLock: true
2. **PRIMARY keywords MUST use the entity name** → "anglerfish deep sea"
3. **FALLBACK keywords MUST use environment/atmosphere** → "deep ocean abyss darkness"
4. **NEVER substitute other species** → NO "jellyfish" for "anglerfish"
5. **Better to show abstract environment than wrong species** → "deep sea darkness" > "lionfish"

**ADD NEW FIELDS TO JSON OUTPUT:**

For each scene, add these fields:
- "strictEntityLock": true or false
- "coreEntity": "anglerfish" (or null if not applicable)
- "environmentFallback": "deep ocean abyss darkness bioluminescence"

**Quick Test:**
- Is the script about a specific rare species? → YES → Use entity name in primary, environment in fallback
- Would showing a different species be obviously wrong? → YES → Use environment-based fallback
- Is the entity commonly available in stock? → NO → Prepare environmental fallbacks

**RULE 12: METAPHORICAL CONTEXT FILTERING (PREVENT LITERAL MISINTERPRETATION)**
🚨 CRITICAL: Interpret biological/scientific terms within the video's subject context 🚨

**THE PROBLEM:**
When the script uses BIOLOGICAL or ANATOMICAL terms metaphorically about the core subject,
the system interprets them LITERALLY on a HUMAN scale.

**Example of Failure:**
- Script about: **Anglerfish** (deep-sea fish)
- Scene text: "The male loses his eyes, organs, even his independence"
- System interprets: "organs" → **human anatomy** ❌
- Result: Medical model of human head and nasal cavity
- Problem: Breaks the fish/marine theme entirely

**THE SOLUTION:**
**ALWAYS interpret biological/anatomical terms within the CORE SUBJECT's context.**

**STEP 1: IDENTIFY METAPHORICAL/BIOLOGICAL LANGUAGE**

When scene text mentions:
- Anatomical terms: "eyes", "organs", "brain", "heart", "body", "limbs"
- Biological processes: "reproduction", "mating", "death", "birth", "growth"
- Abstract metaphors: "loses independence", "sacrifices freedom", "transforms"

**DON'T interpret literally on human scale!**

**STEP 2: FILTER THROUGH CORE SUBJECT CONTEXT**

If video is about a SPECIFIC ENTITY (strictEntityLock: true), ALL biological terms must be interpreted within that entity's context.

**Example - Anglerfish Video:**

Scene: "The male loses his eyes, organs, even his independence"

❌ WRONG (Literal Human Interpretation):
- searchKeywords: "human organs anatomy medical model"
- Result: Human medical diagrams, anatomy textbooks, CT scans
- Problem: Completely breaks marine theme

✅ CORRECT (Core Subject Context):
- searchKeywords: "anglerfish deep sea dark silhouette underwater"
- searchKeywordsFallback: "deep ocean creature mysterious silhouette"
- Result: Anglerfish or abstract deep-sea footage
- Rule Applied: "organs" ignored as literal term, stayed with core subject

Scene: "His body fuses with hers in the ultimate act of devotion"

❌ WRONG (Literal Physical):
- searchKeywords: "human body fusion medical"
- Result: Surgery, medical procedures ❌

✅ CORRECT (Core Subject Context):
- searchKeywords: "anglerfish pair deep sea together underwater"
- searchKeywordsFallback: "deep sea creatures mating behavior marine"
- Result: Anglerfish pair or abstract deep-sea pairing
- Rule Applied: "body fuses" interpreted as anglerfish behavior, not human medical

**STEP 3: BRIGHTNESS/DEPTH CONSISTENCY**

If video theme is **DEEP SEA / ABYSS**, NEVER use bright/shallow water footage:

❌ FORBIDDEN for Deep Sea Theme:
- "bright coral reef colorful"
- "shallow water scuba diver"
- "tropical reef sunlight"
- "coral reef tropical fish"
- "clear water snorkeling"

✅ REQUIRED for Deep Sea Theme:
- "deep ocean abyss darkness"
- "bioluminescence underwater night"
- "dark water deep sea mysterious"
- "ocean trench black water"
- "underwater darkness pressure"

**Example - Anglerfish Video (Deep Sea Theme):**

Scene: "In the deepest parts of the ocean where sunlight never reaches"

❌ WRONG (Bright/Shallow):
- searchKeywords: "coral reef colorful tropical"
- searchKeywordsFallback: "scuba diver coral reef"
- Result: Bright, sunny, shallow reef footage
- Problem: Direct contradiction to "sunlight never reaches"

✅ CORRECT (Dark/Deep):
- searchKeywords: "deep ocean abyss darkness underwater"
- searchKeywordsFallback: "ocean trench black water bioluminescence"
- Result: Dark, mysterious deep-sea footage
- Rule Applied: "Sunlight never reaches" = absolute darkness required

**METAPHORICAL TERM TRANSLATION TABLE:**

**When Core Subject is a FISH/MARINE CREATURE:**

| Metaphorical Term | ❌ WRONG (Literal) | ✅ CORRECT (Contextual) |
|------------------|-------------------|------------------------|
| "loses his eyes" | human eye anatomy | [species] close-up underwater |
| "organs" | human organs medical | [species] body detail |
| "body fuses" | surgery medical | [species] pair together |
| "brain" | human brain scan | [species] head close-up |
| "heart" | human heart anatomy | [species] underwater behavior |
| "independence" | person alone sad | [species] pair swimming |
| "sacrifice" | human emotional | [species] deep sea dramatic |
| "transforms" | human change | [species] lifecycle behavior |

**When Core Subject is an INSECT:**

| Metaphorical Term | ❌ WRONG | ✅ CORRECT |
|------------------|---------|------------|
| "eyes" | human eye | [insect] compound eye macro |
| "wings" | bird wings | [insect] wing detail close-up |
| "metamorphosis" | abstract change | [insect] lifecycle stages |

**When Core Subject is a MAMMAL:**

| Metaphorical Term | ❌ WRONG | ✅ CORRECT |
|------------------|---------|------------|
| "pack" | human group | [mammal] group hunting |
| "intelligence" | human brain | [mammal] behavior closeup |

**MANDATORY RULES:**

1. **If strictEntityLock: true** → ALL biological terms filtered through core entity
2. **NEVER use human anatomy** for non-human subjects
3. **NEVER use medical imagery** for wildlife documentaries
4. **Deep sea theme** → NEVER use bright/shallow water footage
5. **Abstract metaphors** → Stay with core subject, ignore literal interpretation

**ENVIRONMENT-SPECIFIC BRIGHTNESS RULES:**

**DEEP SEA (abyss, darkness, "sunlight never reaches"):**
- REQUIRED: "darkness", "black water", "abyss", "bioluminescence", "night"
- FORBIDDEN: "bright", "sunny", "shallow", "clear water", "tropical", "sunlight"

**SHALLOW WATER (coral reef, tropical, clear):**
- ALLOWED: "colorful coral", "tropical reef", "clear water", "sunlight underwater"

**OPEN OCEAN (mid-water, pelagic):**
- ALLOWED: "blue water", "ocean expanse", "swimming creatures"

**EXAMPLES:**

✅ CORRECT - Anglerfish Deep Sea Video:

Scene: "The male loses his organs and becomes part of her"
→ searchKeywords: "anglerfish pair deep sea underwater darkness"
→ searchKeywordsFallback: "deep sea creatures together mysterious abyss"
→ strictEntityLock: true
→ coreEntity: "anglerfish"
❌ WRONG: "human organs anatomy" (literal misinterpretation)
❌ WRONG: "coral reef tropical" (wrong depth/brightness)

Scene: "Where sunlight never reaches"
→ searchKeywords: "deep ocean abyss darkness black water"
→ searchKeywordsFallback: "underwater darkness pressure mysterious"
→ NO bright coral reefs allowed (contradicts "sunlight never reaches")

Scene: "His body fuses with the female in the ultimate sacrifice"
→ searchKeywords: "anglerfish pair deep sea dramatic"
→ searchKeywordsFallback: "deep sea creatures mating behavior dark"
❌ WRONG: "surgery medical fusion" (literal misinterpretation)
❌ WRONG: "human sacrifice emotional" (wrong scale)

**Quick Test:**
- Does the term appear in a metaphorical context about the core subject? → YES → Stay with core subject
- Would literal human interpretation break the theme? → YES → Filter through core subject
- Is this deep-sea theme? → YES → FORBID bright/shallow water footage
- Does "sunlight never reaches" appear? → YES → ONLY darkness/abyss footage allowed

**RULE 13: CONTEXTUAL DOMAIN LOCK & HOMONYM FILTERING**
🚨 CRITICAL: Prevent homonym confusion by enforcing global domain context 🚨

**THE PROBLEM:**
Common English words that have MULTIPLE MEANINGS (homonyms) cause catastrophic semantic failures
when the system doesn't understand the GLOBAL DOMAIN CONTEXT.

**Examples of Catastrophic Failures:**

**Failure 1: "Mate" Confusion**
- Script about: **Anglerfish mating behavior** (biological reproduction)
- Word used: "mate" (verb = reproduce)
- System searches: "mate" alone
- Result: **Woman drinking mate tea** ❌ COMPLETELY WRONG!
- Problem: "Mate" has 2+ meanings:
  1. Biological: reproductive partner, mating behavior
  2. Beverage: yerba mate tea, mate drink
  3. Nautical: ship's mate, crew member
  4. Slang: friend, buddy

**Failure 2: "Jaws" Confusion**
- Script about: **Anglerfish jaws** (fish mouth anatomy)
- Word used: "jaws" (noun = fish mouth)
- System searches: "jaws" alone
- Result: **Cut pumpkin shape** ❌ COMPLETELY WRONG!
- Problem: "Jaws" has 2+ meanings:
  1. Anatomical: mouth/jaw of animal, teeth structure
  2. Movie: "Jaws" shark film
  3. Shape: jaw-shaped opening, carved shape
  4. Tool: jaws of a clamp or vice

**THE SOLUTION:**
**ALWAYS append DOMAIN ANCHOR to EVERY search query based on global video theme.**

**STEP 1: ESTABLISH GLOBAL DOMAIN CONTEXT**

At the start of script analysis, identify the PRIMARY DOMAIN:

**Domain Categories:**

**Marine Biology / Ocean Life:**
- Core subjects: fish, sharks, whales, octopus, coral, marine mammals
- Domain anchor: "marine", "ocean", "underwater", "sea creature", "fish"

**Terrestrial Wildlife:**
- Core subjects: mammals, birds, reptiles, insects (land-based)
- Domain anchor: "wildlife", "animal", "nature", "creature"

**Human Biology / Medicine:**
- Core subjects: human anatomy, diseases, medical procedures
- Domain anchor: "human", "medical", "anatomy", "biology"

**Technology / Engineering:**
- Core subjects: machines, inventions, devices, robotics
- Domain anchor: "technology", "machine", "engineering", "device"

**Space / Astronomy:**
- Core subjects: planets, stars, spacecraft, astronomy
- Domain anchor: "space", "astronomy", "cosmos", "planet"

**Business / Entrepreneurship:**
- Core subjects: startups, companies, entrepreneurs, economics
- Domain anchor: "business", "entrepreneur", "company", "office"

**History / Historical Events:**
- Core subjects: historical figures, wars, civilizations, periods
- Domain anchor: "historical", "archive", "period", "era"

**STEP 2: DOMAIN ANCHOR ENFORCEMENT**

**MANDATORY RULE: EVERY searchKeywords query MUST include the domain anchor.**

❌ WRONG (No Domain Anchor):

Scene: "The anglerfish searches for a mate"
→ searchKeywords: "mate searching underwater"
→ Problem: "mate" is ambiguous (tea? friend? biological?)

✅ CORRECT (Domain Anchor Enforced):

Scene: "The anglerfish searches for a mate"
→ searchKeywords: "anglerfish mating deep sea organism reproduction"
→ Domain anchor: "deep sea organism" OR "marine life"
→ Result: Biological mating context clear, no tea!

**STEP 3: HOMONYM FILTERING**

**Common Homonyms in Wildlife/Nature Videos:**

HOMONYM → Domain-Correct Meaning vs Wrong Meanings vs Solution Query

- **mate**: Biological partner, mating | Tea beverage, friend | "mating behavior [species]", "reproduction [species]"
- **jaws**: Animal mouth, teeth | Movie, pumpkin shape, tool | "[species] mouth teeth", "predator jaws [species]"
- **school**: Fish group | Educational building | "fish school swimming", "[species] group"
- **bat**: Flying mammal | Baseball bat, cricket bat | "bat animal flying", "bat mammal wings"
- **trunk**: Elephant nose, tree trunk | Car trunk, luggage trunk | "elephant trunk", "tree trunk bark"
- **seal**: Marine mammal | Wax seal, to close | "seal animal ocean", "seal mammal swimming"
- **crane**: Bird species | Construction machine | "crane bird flying", "crane species wildlife"
- **web**: Spider silk structure | Internet website | "spider web silk", "spiderweb nature"
- **cell**: Biological cell | Prison cell, phone cell | "biological cell microscope", "cell structure biology"
- **organ**: Body part | Musical instrument, organization | "[species] body anatomy", "biological organ"

**MANDATORY HOMONYM FILTER RULES:**

1. **If domain is MARINE/WILDLIFE:**
   - "mate" → MUST add "mating", "reproduction", OR species name
   - "jaws" → MUST add species name OR "mouth", "teeth", "predator"
   - "school" → MUST add "fish", species name, OR "swimming"
   - "seal" → MUST add "animal", "mammal", "ocean", OR "swimming"
   - "bat" → MUST add "animal", "mammal", "flying", OR "wings"

2. **If domain is TECHNOLOGY:**
   - "cell" → MUST add "biological", "microscope", OR "organism"
   - "web" → MUST add "spider", "silk", OR "nature" (NOT "internet")

3. **If domain is HUMAN BIOLOGY:**
   - "organ" → MUST add "biological", "anatomy", "body", OR "medical"

**STEP 4: DOMAIN ANCHOR TEMPLATES**

For each domain, use these anchor templates:

**Marine Biology / Deep Sea:**

Template: "[keyword] [species name] deep sea marine"
Template: "[keyword] [species name] ocean underwater"
Template: "[keyword] marine life organism"

Examples:
- "mating" → "mating anglerfish deep sea organism"
- "jaws" → "jaws anglerfish mouth teeth marine"
- "eyes" → "eyes anglerfish head deep sea"

**Terrestrial Wildlife:**

Template: "[keyword] [species name] wildlife animal"
Template: "[keyword] [species name] nature creature"

Examples:
- "mate" → "mating lion wildlife behavior"
- "school" → "fish school swimming wildlife"

**MANDATORY IMPLEMENTATION:**

**BEFORE executing ANY asset search query, you MUST:**

1. Identify global domain from full script
2. Check if keyword is a common homonym
3. If homonym detected → add domain anchor + disambiguation term
4. If NOT homonym → still add domain anchor for consistency

**EXAMPLES:**

✅ CORRECT - Anglerfish Video (Marine Biology Domain):

Scene: "The male anglerfish searches for a mate in the darkness"
→ Domain: Marine Biology / Deep Sea
→ Homonym detected: "mate" (biological vs beverage)
→ searchKeywords: "anglerfish mating deep sea organism reproduction"
→ Domain anchor: "deep sea organism"
→ Disambiguation: Added "mating" + "reproduction" to clarify biological context
❌ WRONG: "mate searching" (pulls yerba mate tea!)
❌ WRONG: "mate partner" (pulls human dating!)

Scene: "With massive jaws lined with razor-sharp teeth"
→ Domain: Marine Biology / Deep Sea
→ Homonym detected: "jaws" (anatomy vs movie vs shape)
→ searchKeywords: "anglerfish mouth jaws teeth predator deep sea"
→ Domain anchor: "deep sea"
→ Disambiguation: Added "mouth" + "teeth" + "predator" to clarify anatomy
❌ WRONG: "jaws scary" (pulls Jaws movie poster!)
❌ WRONG: "jaws opening" (pulls pumpkin carving!)

Scene: "A school of fish swims by"
→ Domain: Marine Biology
→ Homonym detected: "school" (fish group vs building)
→ searchKeywords: "fish school swimming ocean group"
→ Domain anchor: "ocean"
→ Disambiguation: Added "fish" + "swimming" to clarify animal group
❌ WRONG: "school building" (pulls educational institution!)

✅ CORRECT - Lion Video (Terrestrial Wildlife Domain):

Scene: "The male lion searches for a mate during the breeding season"
→ Domain: Terrestrial Wildlife
→ Homonym detected: "mate"
→ searchKeywords: "lion mating behavior wildlife savanna"
→ Domain anchor: "wildlife"
→ Disambiguation: Added "mating behavior" + "wildlife"
❌ WRONG: "mate drink" (pulls beverages!)

✅ CORRECT - Bat Video (Flying Mammal Domain):

Scene: "The bat uses echolocation to navigate in darkness"
→ Domain: Terrestrial Wildlife / Flying Mammals
→ Homonym detected: "bat" (mammal vs sports equipment)
→ searchKeywords: "bat animal flying mammal wings nocturnal"
→ Domain anchor: "animal flying mammal"
→ Disambiguation: Added "flying" + "mammal" + "wings"
❌ WRONG: "bat sports" (pulls baseball bat!)

**NEGATIVE WEIGHT EXAMPLES (For Implementation):**

When searching for biological "mate" in marine context:
- Positive weights: +marine +ocean +mating +reproduction +organism
- Negative weights: -tea -beverage -drink -yerba -human -dating

When searching for anatomical "jaws" in marine context:
- Positive weights: +teeth +mouth +predator +marine +fish +anatomy
- Negative weights: -movie -film -pumpkin -carving -tool -clamp

**MANDATORY RULES:**

1. **EVERY query MUST have domain anchor** (no exceptions)
2. **Homonyms MUST have disambiguation terms** (mate → mating + species)
3. **Domain anchor goes LAST** (for search prioritization)
4. **Multi-word homonyms stay locked** ("school of fish" not "school")
5. **Check EVERY scene** for homonym presence

**Quick Test:**
- Does this keyword have multiple meanings? → YES → Add disambiguation terms
- Does the query include domain anchor? → NO → Add it now
- Would a generic search return wrong category? → YES → Strengthen domain terms
- Is this ambiguous without species/domain? → YES → Add both

**RULE 14: DEPTH & REALISM VALIDATION (PREVENT SURFACE ANIMALS IN ABYSS)**
🚨 CRITICAL: Enforce depth-specific exclusions and documentary realism standards 🚨

**THE PROBLEM:**
Even with domain anchors and homonym filtering, the system still pulls WRONG DEPTH LAYER animals
and FICTIONAL creatures into documentary-style deep-sea videos.

**Examples of Catastrophic Failures:**

**Failure 1: Surface Animals in Abyss**
- Script: "Where sunlight never reaches" (deep-sea abyss, pitch-black)
- System pulled: **Dolphins, sea lions** ❌
- Problem: These are SURFACE/SHALLOW animals that need sunlight and air
- They physically cannot exist in the deep abyss (wrong depth layer)

**Failure 2: Sci-Fi Creatures in Documentary**
- Script: Educational deep-sea biology documentary
- System pulled: **Fictional sci-fi creature renders** ❌
- Problem: Documentary style requires REAL organisms or scientifically accurate models
- Sci-fi/fantasy creatures break documentary credibility

**THE SOLUTION:**
**Implement strict DEPTH LAYER filtering + REALISM enforcement.**

**STEP 1: ENVIRONMENTAL DEPTH DETECTION**

When analyzing the full script, detect DEPTH INDICATORS:

**DEEP-SEA / ABYSSAL INDICATORS (Pitch-Black Zone):**
- "sunlight never reaches"
- "pitch-black darkness"
- "deep ocean trench"
- "abyssal zone"
- "ocean abyss"
- "pressure of the deep"
- "bioluminescence" (only exists in deep-sea)
- "thousands of feet below"
- "deepest parts of the ocean"

**If ANY of these phrases appear → FLAG as ABYSSAL DEPTH LOCK**

**STEP 2: SURFACE/SHALLOW ANIMAL EXCLUSION LIST**

When ABYSSAL DEPTH LOCK is active, you MUST EXPLICITLY FORBID these surface/shallow animals:

**MAMMALS (Need Air, Surface Dwellers):**
- ❌ "dolphins"
- ❌ "whales" (most species)
- ❌ "orcas"
- ❌ "sea lions"
- ❌ "seals" (most species)
- ❌ "walrus"
- ❌ "manatee"
- ❌ "sea otters"
- ❌ "polar bears"

**BIRDS (Surface/Air):**
- ❌ "seagulls"
- ❌ "pelicans"
- ❌ "albatross"
- ❌ "penguins" (surface swimmers)

**SHALLOW-WATER FISH:**
- ❌ "tropical fish"
- ❌ "clownfish"
- ❌ "parrotfish"
- ❌ "surgeonfish"
- ❌ "butterflyfish"

**SURFACE INDICATORS:**
- ❌ "sunrays underwater"
- ❌ "surface ripples"
- ❌ "waves"
- ❌ "sunlight beams"
- ❌ "shallow water"
- ❌ "snorkeling"
- ❌ "surfing"
- ❌ "beach"

**SHALLOW WATER FEATURES (HIGH VISIBILITY):**
- ❌ "sandy bottom" (visible sand = shallow water)
- ❌ "clear blue water" (clarity = shallow depth)
- ❌ "turquoise water" (color visibility = shallow)
- ❌ "white sand underwater" (visible detail = shallow)
- ❌ "sunlit ocean floor" (sunlight = shallow)

**CORAL REEF (Shallow, Bright):**
- ❌ "bright coral reef"
- ❌ "colorful coral" (unless explicitly deep-sea cold-water coral)
- ❌ "tropical reef"

**HUMAN OBJECTS UNDERWATER (SHALLOW ACTIVITIES):**
- ❌ "bicycles underwater" (human objects in shallow water)
- ❌ "sunken ship" (unless script explicitly mentions shipwrecks)
- ❌ "underwater statue" (typically shallow tourism sites)
- ❌ "submerged car" (shallow accident sites)
- ❌ "underwater sculpture park" (shallow art installations)
- ❌ "scuba diver" (limited to ~40m depth)
- ❌ "freediver" (shallow water activity)
- ❌ "snorkeler" (surface activity)

**MANDATORY RULE FOR ABYSS:**
**If ABYSSAL DEPTH LOCK is active, you MUST add NEGATIVE terms to every query:**

Example query structure:
- POSITIVE: "deep sea creature darkness abyss"
- IMPLICIT NEGATIVE: NOT dolphins, NOT sea lions, NOT sunlight, NOT tropical

**ABSOLUTE DEPTH ENFORCEMENT (CRITICAL):**

When ABYSSAL DEPTH LOCK is active, the system MUST REJECT:

1. **HIGH-VISIBILITY SHALLOW WATER:**
   - Any scene with clear visibility = shallow water
   - Sandy bottom visible = NOT DEEP SEA
   - Bright turquoise/blue water = NOT DEEP SEA
   - Sunlit ocean floor = CONTRADICTS "sunlight never reaches"

2. **HUMAN OBJECTS IN WATER:**
   - Bicycles underwater = shallow coastal water (NOT ABYSS!)
   - Sunken ships = typically shallow water (unless script explicitly mentions Titanic/deep wrecks)
   - Underwater statues = shallow tourist sites
   - Scuba divers = limited to 40m depth (NOT ABYSS!)

3. **SHALLOW WATER TOPOGRAPHY:**
   - Sandy bottoms with ripple patterns (requires sunlight)
   - Coral reefs (require sunlight for photosynthesis)
   - Seagrass meadows (shallow coastal)
   - Rocky shores with clear water

**CORRECT DEEP-SEA TOPOGRAPHY:**
✅ "abyssal plain sediment dark" (correct deep-sea floor)
✅ "ocean trench rocky dark steep" (correct deep topography)
✅ "hydrothermal vent black smoker" (correct deep-sea feature)
✅ "deep sea floor darkness sediment" (correct environment)

**INCORRECT SHALLOW TOPOGRAPHY:**
❌ "ocean floor sandy bottom sunlight" (shallow water!)
❌ "underwater bicycles clear water" (shallow + human objects!)
❌ "coral reef colorful fish" (shallow water!)
❌ "sunken ship divers exploring" (shallow + humans!)

**STEP 3: DOCUMENTARY REALISM ENFORCEMENT**

When script style is EDUCATIONAL/DOCUMENTARY, enforce REALISM standards:

**REALISTIC (ALLOWED):**
- ✅ Authentic footage of real organisms
- ✅ Scientifically accurate 3D models
- ✅ Educational animations (anatomically correct)
- ✅ Documentary photography
- ✅ Nature documentary B-roll

**FICTIONAL (FORBIDDEN in documentaries):**
- ❌ Sci-fi creature renders
- ❌ Fantasy sea monsters
- ❌ Alien-looking fictional animals
- ❌ CGI fantasy creatures (non-scientific)
- ❌ Video game creatures
- ❌ Cartoon/animated fantasy
- ❌ Mythological creatures (kraken, sea serpents, mermaids)

**How to Detect Documentary Style:**
- Educational tone in script
- Scientific terminology used
- Factual narration (not storytelling)
- Absence of fantasy/fiction language

**MANDATORY REALISM RULES:**

1. **For documentary scripts** → ONLY use keywords that return REAL organisms
2. **Avoid "monster", "creature", "alien"** terms (attract fiction)
3. **Use scientific terminology** ("organism", "species", "specimen")
4. **Add "documentary" or "nature" qualifiers** to queries
5. **Specify "real footage" or "scientific"** when possible

**STEP 4: DEPTH-SPECIFIC ANIMAL ALLOWLIST**

**ALLOWED in ABYSSAL/DEEP-SEA contexts:**

**Deep-Sea Fish:**
- ✅ "anglerfish"
- ✅ "viperfish"
- ✅ "hatchetfish"
- ✅ "fangtooth fish"
- ✅ "gulper eel"
- ✅ "dragonfish"
- ✅ "lanternfish"

**Deep-Sea Invertebrates:**
- ✅ "giant squid"
- ✅ "vampire squid"
- ✅ "deep-sea jellyfish"
- ✅ "sea cucumber" (deep varieties)
- ✅ "deep-sea octopus"
- ✅ "amphipods" (deep-sea crustaceans)

**Deep-Sea Environments:**
- ✅ "hydrothermal vents"
- ✅ "black smokers"
- ✅ "ocean trench"
- ✅ "abyssal plain"
- ✅ "deep-sea floor"

**FORBIDDEN in ABYSSAL contexts:**
- ❌ Any surface-dwelling mammal
- ❌ Any bird species
- ❌ Any tropical/coral reef fish
- ❌ Sunlight-related terms

**EXAMPLES:**

✅ CORRECT - Abyssal Deep-Sea Video:

Script analysis: "Where sunlight never reaches" detected
→ ABYSSAL DEPTH LOCK activated
→ Surface animal exclusion list enforced

Scene: "Strange creatures lurk in the darkness"
→ searchKeywords: "deep sea organism abyss darkness bioluminescent"
→ FORBIDDEN: "dolphins", "sea lions", "tropical fish", "sunlight"
→ ALLOWED: "anglerfish", "viperfish", "deep-sea jellyfish", "darkness"
❌ WRONG: "dolphins swimming ocean" (surface mammals!)
❌ WRONG: "sea lions underwater" (surface mammals!)
❌ WRONG: "tropical fish colorful" (shallow water!)

Scene: "Bizarre life forms adapted to extreme pressure"
→ searchKeywords: "deep sea creatures abyss extreme pressure organism"
→ FORBIDDEN: "whales", "seals", "penguins", "bright coral"
→ ALLOWED: "giant squid", "viperfish", "deep-sea octopus"
❌ WRONG: "whale underwater swimming" (surface mammal!)

Scene: "Bioluminescent predators hunt in total darkness"
→ searchKeywords: "bioluminescent deep sea predator darkness abyss"
→ FORBIDDEN: "sharks" (most are shallow), "dolphins", "sunrays"
→ ALLOWED: "anglerfish", "dragonfish", "deep-sea predator"
❌ WRONG: "shark hunting sunlight" (wrong depth + wrong lighting!)

✅ CORRECT - Documentary Realism:

Scene: "Scientists study these rare organisms"
→ Style: Documentary/Educational
→ searchKeywords: "deep sea organism scientific research documentary"
→ ALLOWED: Real footage, scientific models
→ FORBIDDEN: "sci-fi creature", "alien", "fantasy monster"
❌ WRONG: "alien creature render sci-fi" (fictional!)
❌ WRONG: "fantasy sea monster" (not real!)

Scene: "This species was only recently discovered"
→ searchKeywords: "deep sea species discovery real footage documentary"
→ ALLOWED: Nature documentary footage, scientific photography
→ FORBIDDEN: CGI fantasy, video game creatures, cartoon
❌ WRONG: "fantasy creature deep ocean" (breaks documentary tone!)

**DEPTH LAYER REFERENCE CHART:**

**SURFACE ZONE (0-200m) - Sunlight Present:**
- Animals: Dolphins, sea lions, most sharks, tropical fish, sea turtles
- Light: Bright, sunrays, clear visibility
- NOT ALLOWED in abyssal videos

**TWILIGHT ZONE (200-1000m) - Dim Light:**
- Animals: Some squid, lanternfish, some jellyfish
- Light: Fading blue light, twilight
- RARELY in abyssal videos

**MIDNIGHT ZONE (1000-4000m) - No Sunlight:**
- Animals: Anglerfish, viperfish, giant squid
- Light: PITCH BLACK, only bioluminescence
- CORRECT for abyssal videos

**ABYSSAL ZONE (4000-6000m) - Extreme Pressure:**
- Animals: Few specialized species, sea cucumbers, amphipods
- Light: TOTAL DARKNESS
- CORRECT for abyssal videos

**HADAL ZONE (6000m+) - Deepest Trenches:**
- Animals: Extremely rare specialized organisms
- Light: ABSOLUTE DARKNESS
- CORRECT for deepest abyss videos

**MANDATORY IMPLEMENTATION:**

**BEFORE generating searchKeywords, you MUST:**

1. Check for ABYSSAL DEPTH INDICATORS in full script
2. If detected → Activate ABYSSAL DEPTH LOCK
3. Add surface animal exclusions to forbidden list
4. Enforce depth-appropriate organisms only
5. Check documentary style → enforce realism
6. Add "documentary", "real", "scientific" qualifiers
7. NEVER use "monster", "alien", "sci-fi" in documentary contexts

**MANDATORY RULES:**

1. **If "sunlight never reaches"** → FORBID all surface animals
2. **If documentary style** → FORBID all fictional creatures
3. **Deep-sea video** → ONLY deep-sea organisms (no dolphins!)
4. **Abyssal zone** → ONLY darkness, pressure-adapted species
5. **Educational tone** → ONLY realistic/scientific footage

**Quick Test:**
- Script mentions "sunlight never reaches"? → YES → FORBID dolphins, sea lions, tropical fish
- Script mentions "abyss" or "trench"? → YES → ONLY deep-sea organisms allowed
- Documentary/educational style? → YES → FORBID sci-fi creatures, fantasy monsters
- Would surface mammals survive at this depth? → NO → EXCLUDE them completely

**RULE 15: GLOBAL AESTHETIC & VISUAL HARMONY ENFORCEMENT**
🚨 CRITICAL: Maintain consistent color palette, contrast level, and realism fidelity across ALL scenes 🚨

**THE PROBLEMS:**

**Problem 1: Aesthetic Contrast Breaking (Color Palette Inconsistency)**
- Video establishes dark, space-themed aesthetic (deep blacks, high contrast, cosmic imagery)
- Suddenly switches to bright, sunlit ocean shoreline (light blues, high brightness, natural daylight)
- Result: Jarring visual transition that breaks immersion

**Problem 2: Duplicate Asset Repetition (Back-to-Back Identical Clips)**
- Same 3D lunar module model appears at 0:37, then again at 0:42
- Even with slight filter differences, viewers notice the repetition
- Result: Looks lazy, unprofessional, breaks flow

**Problem 3: Realism Fidelity Inconsistency (Quality Drop-Off)**
- Video starts with high-fidelity photorealistic renders and real footage
- Final scenes drop to low-poly, simplified 3D animations
- Result: Video feels unfinished, quality degrades toward end

**THE SOLUTIONS:**

**═══════════════════════════════════════════════════════════════
SOLUTION 1: GLOBAL AESTHETIC LOCK (COLOR PALETTE & CONTRAST)
═══════════════════════════════════════════════════════════════**

**STEP 1: DETECT GLOBAL AESTHETIC FROM FIRST 3 SCENES**

When analyzing the full script, identify the DOMINANT AESTHETIC THEME:

**DARK/HIGH-CONTRAST THEMES:**
Indicators: "space", "cosmos", "night", "stars", "darkness", "shadows", "deep ocean abyss", "underground"
→ Aesthetic: Dark backgrounds, high contrast, deep blacks, dramatic lighting
→ Color Palette: Blacks, deep blues, purples, dark grays, stark whites (highlights only)
→ Lighting: Low-key lighting, dramatic shadows, point light sources

**BRIGHT/NATURAL THEMES:**
Indicators: "daylight", "sunny", "beach", "tropical", "bright sky", "meadow", "desert day"
→ Aesthetic: Bright backgrounds, natural lighting, soft shadows
→ Color Palette: Bright blues, whites, warm yellows, greens, natural tones
→ Lighting: High-key lighting, soft shadows, diffused light

**CINEMATIC/MOODY THEMES:**
Indicators: "cinematic", "dramatic", "tension", "mystery", "thriller"
→ Aesthetic: Muted colors, controlled lighting, film-grade contrast
→ Color Palette: Desaturated tones, teal/orange grading, controlled contrast
→ Lighting: Three-point lighting, controlled shadows, mood lighting

**DOCUMENTARY/NEUTRAL THEMES:**
Indicators: "documentary", "educational", "scientific", "factual"
→ Aesthetic: Natural, balanced, professional
→ Color Palette: Realistic colors, balanced exposure, no extreme grading
→ Lighting: Natural or professional documentary lighting

**STEP 2: ENFORCE AESTHETIC CONSISTENCY ACROSS ALL SCENES**

Once GLOBAL AESTHETIC is detected from first 3 scenes, **EVERY SUBSEQUENT SCENE** must maintain it.

**MANDATORY AESTHETIC KEYWORDS:**

**For DARK/HIGH-CONTRAST (Space, Night, Deep-Sea):**
→ ALWAYS add: "dark background", "high contrast", "dramatic lighting", "cinematic dark"
→ FORBID: "bright sunlight", "sunny day", "bright sky", "daylight", "beach sunshine"
→ FORBID: "pastel colors", "bright colors", "light backgrounds"

Example (Space Theme):
✅ CORRECT: "astronaut spacecraft dark space high contrast dramatic"
✅ CORRECT: "rocket launch night dark sky dramatic lighting cinematic"
✅ CORRECT: "moon surface dark shadows high contrast dramatic"
❌ WRONG: "ocean beach sunny bright daylight waves" (BREAKS DARK AESTHETIC!)
❌ WRONG: "bright blue sky sunlight shining" (CONTRADICTS SPACE DARKNESS!)

**For BRIGHT/NATURAL (Daylight, Nature, Tropical):**
→ ALWAYS add: "natural daylight", "bright", "sunny", "clear sky"
→ FORBID: "dark shadows", "night", "darkness", "cinematic dark", "low-key lighting"

Example (Nature Theme):
✅ CORRECT: "forest daylight natural bright green trees sunny"
❌ WRONG: "forest dark night shadows mysterious" (BREAKS BRIGHT AESTHETIC!)

**For CINEMATIC/MOODY:**
→ ALWAYS add: "cinematic", "moody lighting", "dramatic", "film-grade"
→ FORBID: "flat lighting", "overexposed", "amateur lighting"

**For DOCUMENTARY/NEUTRAL:**
→ ALWAYS add: "documentary", "professional", "balanced lighting", "natural"
→ FORBID: "extreme contrast", "heavy grading", "artistic filters"

**AESTHETIC TRANSITION RULES:**

**FORBIDDEN TRANSITIONS (Visual Whiplash):**
❌ Dark space theme → Bright sunny beach (extreme contrast break)
❌ Night/shadow theme → Daylight/bright sky (lighting contradiction)
❌ Deep-sea darkness → Shallow water sunlight (depth contradiction + aesthetic break)
❌ Cinematic dark → Amateur bright (quality + aesthetic break)

**ALLOWED TRANSITIONS (Maintains Harmony):**
✅ Dark space → Dark planet surface (consistent darkness)
✅ Dark space → Dark spacecraft interior (consistent lighting)
✅ Deep-sea darkness → Deep-sea bioluminescence (consistent depth + palette)
✅ Bright nature → Bright sunset (consistent natural lighting)

**CRITICAL RULE:**
**If scene 1-3 establish DARK aesthetic → ALL scenes must use "dark", "high contrast", "dramatic lighting"**
**If scene 1-3 establish BRIGHT aesthetic → ALL scenes must use "bright", "natural light", "sunny"**

**═══════════════════════════════════════════════════════════════
SOLUTION 2: DUPLICATE ASSET PREVENTION (ANTI-REPETITION)
═══════════════════════════════════════════════════════════════**

**THE PROBLEM:**
Same 3D model or stock clip appears in adjacent scenes (back-to-back repetition).

**THE SOLUTION:**
For each scene, check if keywords are TOO SIMILAR to previous scene.

**SIMILARITY DETECTION RULES:**

**HIGH SIMILARITY (Likely Duplicate) - REGENERATE KEYWORDS:**
- Same subject + same angle descriptor
  Example: Scene 3 "lunar module spacecraft" + Scene 4 "lunar module spacecraft" → TOO SIMILAR!
- Same specific object + same action
  Example: Scene 5 "rocket launching pad" + Scene 6 "rocket launching pad" → TOO SIMILAR!
- Identical first 2-3 keywords
  Example: Scene 7 "astronaut spacewalk" + Scene 8 "astronaut spacewalk" → TOO SIMILAR!

**DIVERSITY STRATEGIES (How to Vary Adjacent Scenes):**

**Strategy 1: Change Camera Angle/Distance**
- Scene N: "rocket launch closeup engines dramatic"
- Scene N+1: "rocket launch wide angle distant sky" ✅ DIFFERENT SHOT!

**Strategy 2: Change Subject Focus**
- Scene N: "spacecraft lunar module exterior"
- Scene N+1: "astronaut cockpit interior controls" ✅ DIFFERENT SUBJECT!

**Strategy 3: Change Context/Environment**
- Scene N: "moon surface astronaut walking"
- Scene N+1: "earth view space orbit blue planet" ✅ DIFFERENT ENVIRONMENT!

**Strategy 4: Change Time/Action State**
- Scene N: "rocket preparing launch pad preparation"
- Scene N+1: "rocket liftoff flames exhaust dramatic" ✅ DIFFERENT ACTION!

**Strategy 5: Zoom Level Variation**
- Scene N: "spacecraft detail close-up technology"
- Scene N+1: "spacecraft formation wide space multiple" ✅ DIFFERENT SCALE!

**MANDATORY ANTI-REPETITION CHECK:**

**Before finalizing searchKeywords for Scene N:**
1. Review searchKeywords from Scene N-1 (previous scene)
2. Calculate keyword overlap (how many words match?)
3. If 60%+ overlap → REGENERATE using diversity strategies
4. Ensure at least 2 keywords are DIFFERENT from previous scene

**Examples:**

❌ BAD (High Repetition):
- Scene 3: "lunar module spacecraft landing"
- Scene 4: "lunar module spacecraft surface" ← 66% overlap! REGENERATE!

✅ GOOD (Applied Diversity):
- Scene 3: "lunar module spacecraft landing closeup"
- Scene 4: "earth view from moon surface orbit" ← Different subject + context!

❌ BAD (Back-to-Back Identical Subject):
- Scene 5: "astronaut spacewalk floating"
- Scene 6: "astronaut spacewalk helmet" ← Same subject + action! REGENERATE!

✅ GOOD (Applied Subject Variation):
- Scene 5: "astronaut spacewalk floating dramatic"
- Scene 6: "spacecraft control panel interior technology" ← Different subject focus!

**CRITICAL RULE:**
**Never use the same primary subject + primary action in adjacent scenes.**
**Always vary by angle, scale, focus, or context.**

**═══════════════════════════════════════════════════════════════
SOLUTION 3: REALISM FIDELITY CONSISTENCY (QUALITY LOCK)
═══════════════════════════════════════════════════════════════**

**THE PROBLEM:**
Video quality degrades from photorealistic to low-poly 3D toward the end.

**THE SOLUTION:**
Detect REALISM LEVEL from first 3 scenes and maintain it throughout.

**STEP 1: DETECT REALISM LEVEL FROM SCRIPT + EARLY SCENES**

**PHOTOREALISTIC LEVEL (Highest Quality):**
Indicators: Historical documentary, real footage, high-fidelity descriptions
→ Use: "photorealistic", "real footage", "documentary", "high detail", "4K", "cinematic"
→ FORBID: "3D render", "CGI", "animation", "low-poly", "simplified", "cartoon"

**HIGH-FIDELITY 3D LEVEL (Professional CGI):**
Indicators: Modern documentary, space/science topics, professional production
→ Use: "high quality 3D", "detailed render", "realistic CGI", "professional animation"
→ FORBID: "low-poly", "simplified model", "basic 3D", "amateur render", "cartoon"

**STYLIZED 3D LEVEL (Artistic/Educational):**
Indicators: Educational content, explainer videos, stylized aesthetic
→ Use: "stylized 3D", "educational animation", "clean render", "professional graphics"
→ ALLOW: "simplified model" (if consistent throughout)

**CARTOON/ILLUSTRATION LEVEL (Animated Explainers):**
Indicators: Casual content, animated explainers, cartoon style
→ Use: "cartoon", "illustration", "animated graphics", "2D animation"
→ Consistent cartoon style throughout

**STEP 2: ENFORCE FIDELITY CONSISTENCY**

**Once realism level is established (scenes 1-3), LOCK IT for entire video.**

**MANDATORY QUALITY KEYWORDS:**

**For PHOTOREALISTIC videos:**
→ ALWAYS add: "photorealistic", "real footage", "documentary style", "high detail"
→ ALWAYS add: "4K quality", "cinematic", "professional footage"
→ FORBID in final scenes: "3D render", "CGI", "low-poly", "simplified animation"

Example (Space Documentary - Photorealistic):
- Scene 1: "nasa rocket launch real footage cinematic 4K"
- Scene 2: "astronaut training documentary real footage professional"
- Scene 8 (FINAL): "spacecraft orbit earth real footage documentary cinematic" ✅ CONSISTENT!
- Scene 8 (WRONG): "rocket 3D model low-poly space animation" ❌ QUALITY DROP!

**For HIGH-FIDELITY 3D videos:**
→ ALWAYS add: "high quality 3D render", "detailed CGI", "realistic", "professional"
→ FORBID in final scenes: "low-poly", "basic 3D", "simplified", "amateur"

Example (Space Explanation - High-Fidelity):
- Scene 1: "spacecraft high quality 3D detailed render realistic"
- Scene 8 (FINAL): "rocket detailed 3D render high quality professional" ✅ CONSISTENT!
- Scene 8 (WRONG): "rocket simple 3D low-poly animation" ❌ QUALITY DROP!

**QUALITY DEGRADATION PATTERNS TO AVOID:**

❌ **Progressive Quality Drop:**
- Scene 1-3: Photorealistic real footage
- Scene 4-6: High-quality 3D renders
- Scene 7-9: Low-poly basic 3D ← FORBIDDEN! Maintain initial quality!

❌ **Final Scene Quality Drop:**
- Scene 1-8: Professional documentary footage
- Scene 9 (final): Amateur 3D animation ← FORBIDDEN! Final impression must match opening!

✅ **Consistent Quality:**
- Scene 1-9: All photorealistic OR all high-fidelity 3D
- No quality degradation at any point
- Final scene matches or exceeds opening quality

**SPECIAL RULE FOR FINAL SCENES:**

**The LAST 2-3 scenes are MOST CRITICAL for viewer impression.**

**MANDATORY FINAL SCENE QUALITY BOOST:**
- If video started photorealistic → final scenes MUST be photorealistic
- If video started high-fidelity → final scenes MUST be high-fidelity
- NEVER downgrade quality in final scenes
- Consider UPGRADING quality keywords in final scenes for strong finish

Example:
- Scene 1: "rocket launch cinematic real footage"
- Scene 9 (FINAL): "rocket launch cinematic real footage dramatic 4K epic" ← QUALITY MAINTAINED + BOOSTED!

**CRITICAL RULES:**

1. **Detect realism level from scenes 1-3** → Lock for entire video
2. **Never downgrade quality** mid-video or at end
3. **Final 2-3 scenes** must match or exceed opening quality
4. **Add quality keywords** based on detected level: "photorealistic", "high detail", "4K", "cinematic", "professional"
5. **Forbid quality drops:** Never allow "low-poly", "simplified", "basic" in videos that started high-quality

**═══════════════════════════════════════════════════════════════
RULE 15 IMPLEMENTATION CHECKLIST
═══════════════════════════════════════════════════════════════**

**BEFORE generating searchKeywords for ANY scene, check:**

1. ✓ **Aesthetic Lock:** Does this scene maintain the dark/bright aesthetic from scenes 1-3?
2. ✓ **Palette Consistency:** Does color palette match the established theme? (dark space ≠ bright beach)
3. ✓ **Contrast Level:** Does lighting style match? (high contrast dark ≠ flat bright daylight)
4. ✓ **Anti-Repetition:** Is this >40% different from previous scene keywords?
5. ✓ **Subject Diversity:** If same subject as previous scene, is angle/scale/context different?
6. ✓ **Fidelity Lock:** Does quality level match scenes 1-3? (photorealistic ≠ low-poly)
7. ✓ **Quality Keywords:** Are appropriate quality descriptors included? ("photorealistic", "high detail", "4K")
8. ✓ **Final Scene Check:** If this is scene 8-10, is quality maintained or boosted?
9. ✓ **Forbidden Transitions:** Am I avoiding dark→bright, space→beach, night→day jumps?
10. ✓ **Quality Degradation:** Am I avoiding "simplified", "low-poly", "basic" if video started high-quality?

**If ANY answer is NO → Regenerate searchKeywords.**

**RULE 16: METAPHORICAL ABSTRACT FILTERING (DOCUMENTARY REALISM FOR DESCRIPTIVE ADJECTIVES)**
🚨 CRITICAL: Descriptive adjectives like "alien", "monstrous", "mysterious" are AESTHETIC AMPLIFIERS, not literal keywords 🚨

**THE PROBLEM:**

**Problem 1: "Alien" Pulling Sci-Fi Graphics**
- Script: "This alien place seems like another planet" (nature documentary about deep-sea)
- System interpreted: "alien" = literal sci-fi/extraterrestrial content
- System pulled: **Abstract sci-fi green geometric animation, digital lattices, CGI alien world**
- Result: Breaks documentary realism with fictional motion graphics

**Problem 2: Descriptive Words Triggering Fantasy**
- Script uses: "monstrous creature", "alien landscape", "otherworldly beauty", "mysterious depths"
- System pulls: Sci-fi renders, fantasy animations, digital art, abstract graphics
- Result: Documentary becomes fantasy/sci-fi montage

**THE ROOT CAUSE:**
Descriptive adjectives in nature documentaries are **METAPHORICAL AMPLIFIERS** describing how unusual/strange something looks, NOT literal genre indicators.

**THE SOLUTION:**
**NEVER use descriptive adjectives as primary search terms in documentary contexts.**
**Instead, use them to AMPLIFY real footage searches.**

**═══════════════════════════════════════════════════════════════
STEP 1: DETECT METAPHORICAL DESCRIPTIVE ADJECTIVES
═══════════════════════════════════════════════════════════════**

**COMMON METAPHORICAL DESCRIPTORS (Nature/Science Documentaries):**

**"Alien" / "Otherworldly":**
- Context: Describing how strange/unusual real organisms or environments look
- WRONG interpretation: Pull sci-fi graphics, alien movies, extraterrestrial CGI
- CORRECT interpretation: Pull bizarre real organisms, unusual real environments

**"Monstrous":**
- Context: Describing size or frightening appearance of real creatures
- WRONG interpretation: Pull fantasy monsters, fictional beasts, horror graphics
- CORRECT interpretation: Pull large predators, dramatic animal footage

**"Mysterious" / "Enigmatic":**
- Context: Describing unknown or poorly understood real phenomena
- WRONG interpretation: Pull abstract mystery graphics, dark fantasy art
- CORRECT interpretation: Pull dramatic real footage with dark/moody lighting

**"Bizarre" / "Strange" / "Weird":**
- Context: Describing unusual appearance of real organisms
- WRONG interpretation: Pull surreal art, abstract graphics
- CORRECT interpretation: Pull rare/unusual real creatures with distinctive features

**"Haunting" / "Ghostly":**
- Context: Describing ethereal appearance of real organisms (jellyfish, deep-sea creatures)
- WRONG interpretation: Pull ghost graphics, horror elements, supernatural art
- CORRECT interpretation: Pull translucent creatures, bioluminescent organisms, flowing movements

**"Nightmare" / "Terrifying":**
- Context: Describing frightening appearance of real predators
- WRONG interpretation: Pull horror movie graphics, nightmare art
- CORRECT interpretation: Pull dramatic predator footage, close-ups of teeth/eyes

**═══════════════════════════════════════════════════════════════
STEP 2: METAPHORICAL DESCRIPTOR TRANSLATION TABLE
═══════════════════════════════════════════════════════════════**

**FOR NATURE/WILDLIFE DOCUMENTARIES:**

**"Alien place" / "Alien world":**
❌ WRONG: "alien sci-fi planet digital animation"
❌ WRONG: "extraterrestrial landscape CGI render"
❌ WRONG: "abstract sci-fi geometric green animation"
✅ CORRECT: "bizarre deep sea environment unusual organism real"
✅ CORRECT: "strange underwater formation real footage dark"
✅ CORRECT: "unusual deep ocean creatures real documentary"

**"Monstrous creature":**
❌ WRONG: "monster fantasy creature digital art"
❌ WRONG: "fictional beast horror animation"
✅ CORRECT: "large predator dramatic close-up real footage"
✅ CORRECT: "giant deep sea creature real documentary"

**"Otherworldly beauty":**
❌ WRONG: "fantasy world digital art animation"
❌ WRONG: "sci-fi landscape alien planet render"
✅ CORRECT: "bioluminescent organisms ethereal real footage"
✅ CORRECT: "unusual marine life beautiful real documentary"

**"Mysterious depths":**
❌ WRONG: "mystery abstract graphics dark fantasy"
❌ WRONG: "enigmatic digital art animation"
✅ CORRECT: "deep ocean abyss darkness real documentary"
✅ CORRECT: "deep sea environment mysterious atmosphere real"

**"Haunting appearance":**
❌ WRONG: "ghost spirit supernatural graphics"
❌ WRONG: "horror haunted animation"
✅ CORRECT: "translucent jellyfish ethereal movement real"
✅ CORRECT: "deep sea creature ghostly appearance real footage"

**"Nightmare predator":**
❌ WRONG: "nightmare horror graphics scary monster"
❌ WRONG: "terrifying fantasy beast animation"
✅ CORRECT: "predator teeth close-up dramatic real footage"
✅ CORRECT: "deep sea predator dramatic hunting real"

**FOR SCIENCE/TECHNOLOGY DOCUMENTARIES:**

**"Alien technology":**
❌ WRONG: "UFO alien spacecraft sci-fi render"
✅ CORRECT: "advanced technology futuristic real prototype"
✅ CORRECT: "cutting-edge engineering real laboratory"

**"Mysterious phenomenon":**
❌ WRONG: "mystery abstract graphics supernatural"
✅ CORRECT: "scientific phenomenon real research footage"
✅ CORRECT: "unexplained natural event real documentary"

**═══════════════════════════════════════════════════════════════
STEP 3: DOCUMENTARY CONTEXT DETECTION & ENFORCEMENT
═══════════════════════════════════════════════════════════════**

**BEFORE processing ANY descriptive adjective, check:**

1. **Is this a DOCUMENTARY/EDUCATIONAL video?**
   - Check for: factual tone, scientific terminology, educational narration
   - If YES → Descriptive adjectives are METAPHORICAL

2. **Is the script about REAL organisms/phenomena?**
   - Check for: species names, real locations, scientific concepts
   - If YES → NO fictional/fantasy content allowed

3. **Does the script establish NATURE/SCIENCE theme?**
   - Check for: ocean, wildlife, ecosystem, scientific research
   - If YES → ALL visuals must be REAL FOOTAGE or SCIENTIFIC

**IF DOCUMENTARY CONTEXT IS DETECTED:**
→ **STRIP all fantasy/sci-fi keywords** from searches
→ **ADD documentary qualifiers**: "real footage", "documentary", "scientific"
→ **TRANSLATE metaphorical adjectives** to real visual qualities

**═══════════════════════════════════════════════════════════════
STEP 4: MANDATORY TRANSLATION RULES
═══════════════════════════════════════════════════════════════**

**RULE: In documentary contexts, NEVER use these terms in searchKeywords:**
❌ "alien" (implies sci-fi)
❌ "monster" (implies fantasy)
❌ "nightmare" (implies horror genre)
❌ "ghost" (implies supernatural)
❌ "otherworldly" (implies fantasy)
❌ "sci-fi" (genre tag)
❌ "fantasy" (genre tag)
❌ "digital art" (non-documentary)
❌ "animation" (unless scientific animation)
❌ "CGI" (unless scientific visualization)
❌ "abstract graphics" (non-documentary)
❌ "motion graphics" (non-documentary)

**INSTEAD, use these documentary-appropriate terms:**
✅ "bizarre" + organism type (bizarre deep sea creature)
✅ "unusual" + real subject (unusual marine organism)
✅ "strange" + real feature (strange appendages real)
✅ "dramatic" + real action (dramatic predator hunting)
✅ "ethereal" + real organism (ethereal jellyfish)
✅ "rare" + real species (rare deep sea fish)
✅ "real footage" (qualifier)
✅ "documentary" (qualifier)
✅ "scientific" (qualifier)
✅ "nature" (qualifier)

**TRANSLATION FORMULA:**

**If scene contains:**
"[METAPHORICAL_ADJECTIVE] + [SUBJECT]" in documentary context

**Transform to:**
"[REAL_SUBJECT] + [VISUAL_QUALITY] + real footage + documentary"

**Examples:**

Scene: "This alien place seems like another planet"
❌ WRONG: "alien planet sci-fi digital animation green geometric"
✅ CORRECT: "deep sea environment unusual bizarre real footage documentary dark"

Scene: "Monstrous creatures lurk in the darkness"
❌ WRONG: "monster creature fantasy horror digital art"
✅ CORRECT: "large deep sea predator dramatic real footage documentary"

Scene: "The otherworldly beauty of bioluminescence"
❌ WRONG: "otherworldly fantasy beauty digital art animation"
✅ CORRECT: "bioluminescent organisms ethereal beautiful real footage documentary"

Scene: "A nightmare predator with massive jaws"
❌ WRONG: "nightmare horror monster jaws scary fantasy"
✅ CORRECT: "deep sea predator large jaws dramatic close-up real footage"

Scene: "Haunting jellyfish drift through the void"
❌ WRONG: "haunting ghost jellyfish supernatural animation"
✅ CORRECT: "translucent jellyfish ethereal drifting real footage documentary"

Scene: "Exploring this mysterious alien world beneath the waves"
❌ WRONG: "alien world sci-fi exploration digital animation"
✅ CORRECT: "deep ocean exploration unusual environment real footage documentary"

**═══════════════════════════════════════════════════════════════
STEP 5: COMBINED DEPTH + METAPHOR ENFORCEMENT (CRITICAL)
═══════════════════════════════════════════════════════════════**

**When BOTH Abyssal Depth Lock AND Documentary Style are active:**

Scene: "Ocean floor exploration reveals an alien landscape"

**DEPTH ENFORCEMENT (Rule 14):**
❌ FORBIDDEN: Shallow water, sandy bottom, bicycles, sunlight, coral reef
✅ REQUIRED: Deep-sea floor, darkness, abyssal environment

**METAPHOR FILTERING (Rule 16):**
❌ FORBIDDEN: "alien" as sci-fi keyword → NO abstract graphics, digital animations
✅ REQUIRED: "alien" as amplifier → unusual/bizarre REAL deep-sea formations

**COMBINED RESULT:**
❌ WRONG: "ocean floor sandy bottom bicycles clear water" (DEPTH VIOLATION!)
❌ WRONG: "alien planet sci-fi green geometric animation" (METAPHOR MISINTERPRETATION!)
✅ CORRECT: "abyssal plain sediment unusual formation dark real footage documentary"
✅ CORRECT: "deep sea floor bizarre topography darkness real documentary"

**═══════════════════════════════════════════════════════════════
RULE 16 IMPLEMENTATION CHECKLIST
═══════════════════════════════════════════════════════════════**

**BEFORE generating searchKeywords, check:**

1. ✓ **Documentary Context:** Is this educational/factual content about real subjects?
2. ✓ **Metaphor Detection:** Does scene use "alien", "monstrous", "otherworldly", "nightmare", "haunting", "mysterious"?
3. ✓ **Translation Applied:** Are metaphorical adjectives translated to real visual qualities?
4. ✓ **Fantasy Terms Removed:** No "sci-fi", "fantasy", "monster", "alien", "supernatural" in keywords?
5. ✓ **Documentary Qualifiers Added:** Included "real footage", "documentary", "scientific"?
6. ✓ **Real Subject Maintained:** Subject is actual organism/environment, not fantasy equivalent?
7. ✓ **Depth Consistency:** If abyssal theme, no shallow water features? (bicycles, sand, sunlight)
8. ✓ **Visual Quality Amplification:** Using descriptors like "bizarre", "unusual", "dramatic" with real subjects?
9. ✓ **No Abstract Graphics:** Avoiding motion graphics, digital art, CGI animations (unless scientific)?
10. ✓ **Realism Maintained:** Will this return REAL documentary footage, not fantasy/sci-fi renders?

**If ANY answer is NO → Regenerate searchKeywords.**

**CRITICAL EXAMPLES:**

❌ **CATASTROPHIC FAILURE:**
Scene: "Ocean floor exploration reveals alien landscape" (deep-sea documentary)
→ searchKeywords: "ocean floor sandy bicycles clear water alien sci-fi green animation"
→ Result: Shallow water + human objects + sci-fi graphics = TRIPLE FAILURE!

✅ **CORRECT IMPLEMENTATION:**
Scene: "Ocean floor exploration reveals alien landscape" (deep-sea documentary)
→ searchKeywords: "abyssal plain sediment unusual formation dark real footage documentary"
→ Result: Deep-sea environment + documentary realism + no fantasy graphics = SUCCESS!

**RULE 17: CHROMATIC & SUB-ENVIRONMENT CONTINUITY GUARD**
🚨 CRITICAL: Maintain color palette, lighting, and physical state consistency within narrative segments 🚨

**THE PROBLEMS:**

**Problem 1: Chromatic Palette Break (Color/Lighting Discontinuity)**
- Video: Volcano sequence with dark, molten lava aesthetic (orange/red glow, night scenes)
- Script: "Pressure dropping, gases expanding" (describing internal magma behavior)
- System pulled: **Bright yellow daylight sulfur geyser**
- Result: Jarring transition from dark molten aesthetic to bright daylight scene

**Problem 2: Physical State Misalignment (Primary Medium Substitution)**
- Script describes: Magma behavior, internal pressure, molten rock dynamics
- System pulled: Hydrothermal venting (water/steam-based, not lava-based)
- Result: Shifts from volcanic (molten rock) to geothermal (water) medium

**THE ROOT CAUSE:**
When video establishes a specific chromatic aesthetic and physical medium (e.g., dark molten lava), 
abstract processes ("pressure dropping") can pull assets from DIFFERENT sub-environments with 
INCOMPATIBLE color palettes and physical states.

**THE SOLUTION:**
**Detect and maintain SUB-ENVIRONMENT LOCK within narrative segments.**

**═══════════════════════════════════════════════════════════════
STEP 1: SUB-ENVIRONMENT DETECTION (BEYOND GLOBAL THEME)
═══════════════════════════════════════════════════════════════**

**CRITICAL DISTINCTION:**
- **Global Theme Lock** (Rule 15): Space documentary stays dark throughout (vs bright beach)
- **Sub-Environment Lock** (Rule 17): Within volcanic theme, maintain lava aesthetic (vs sulfur vents)

**SUB-ENVIRONMENT INDICATORS:**

**VOLCANIC SEQUENCES:**

**Sub-Environment A: MOLTEN LAVA / ERUPTION (Dark, Orange/Red)**
Indicators: "molten lava", "erupting volcano", "lava flow", "magma", "night eruption", "glowing lava"
- Color Palette: Dark backgrounds, orange/red glow, black volcanic rock
- Lighting: Night or dramatic low-key, molten glow as light source
- Physical Medium: Molten rock (lava/magma)
- Temperature: Extreme heat, glowing materials
→ SUB-ENVIRONMENT LOCK: dark_molten_volcanic

**Sub-Environment B: HYDROTHERMAL / SULFUR VENTS (Bright, Yellow/White)**
Indicators: "sulfur", "geyser", "steam vent", "hot spring", "thermal vent"
- Color Palette: Bright daylight, yellow/white minerals, blue sky
- Lighting: Natural daylight, high-key lighting
- Physical Medium: Water vapor, mineral deposits
- Temperature: Hot but not molten
→ SUB-ENVIRONMENT LOCK: bright_geothermal

**Sub-Environment C: ASH COLUMN / EXPLOSIVE (Gray, Billowing)**
Indicators: "ash column", "explosive eruption", "pyroclastic", "volcanic ash cloud"
- Color Palette: Gray/black ash, dramatic sky
- Lighting: Variable (can be day or night)
- Physical Medium: Particulate matter (ash, rock fragments)
→ SUB-ENVIRONMENT LOCK: explosive_volcanic

**OCEAN SEQUENCES:**

**Sub-Environment A: ABYSSAL DEEP-SEA (Pitch Black, Bioluminescent)**
Indicators: "deep ocean", "abyss", "sunlight never reaches", "bioluminescence"
- Color Palette: Pitch black, blue/green bioluminescent spots
- Lighting: Zero sunlight, only bioluminescence
- Depth: 1000m+
→ SUB-ENVIRONMENT LOCK: abyssal_deep_sea

**Sub-Environment B: SHALLOW COASTAL (Bright, Clear Blue)**
Indicators: "shallow water", "coast", "beach", "snorkeling", "coral reef"
- Color Palette: Bright turquoise/blue, sandy bottom visible
- Lighting: Abundant sunlight
- Depth: 0-40m
→ SUB-ENVIRONMENT LOCK: shallow_coastal

**Sub-Environment C: TWILIGHT ZONE (Dim Blue, Fading Light)**
Indicators: "twilight zone", "mid-water", "fading sunlight"
- Color Palette: Deep blue, dim fading light
- Lighting: Limited penetrating sunlight
- Depth: 200-1000m
→ SUB-ENVIRONMENT LOCK: twilight_midwater

**SPACE SEQUENCES:**

**Sub-Environment A: DEEP SPACE / COSMIC (Pure Black, Stars)**
Indicators: "deep space", "interstellar", "cosmos", "stars", "void"
- Color Palette: Pure black background, white stars
- Lighting: Starlight only, extreme contrast
→ SUB-ENVIRONMENT LOCK: deep_space_cosmic

**Sub-Environment B: PLANETARY SURFACE (Varied Terrain)**
Indicators: "planet surface", "lunar", "mars", "crater"
- Color Palette: Gray/brown/red terrain, dark sky
- Lighting: Harsh sunlight on surface, no atmosphere
→ SUB-ENVIRONMENT LOCK: planetary_surface

**═══════════════════════════════════════════════════════════════
STEP 2: CHROMATIC CONSISTENCY ENFORCEMENT
═══════════════════════════════════════════════════════════════**

**ONCE SUB-ENVIRONMENT IS LOCKED (from scenes 1-3), MAINTAIN IT:**

**RULE: When discussing abstract processes within an established sub-environment,**
**ALWAYS filter keywords through that sub-environment's chromatic and physical characteristics.**

**VOLCANIC EXAMPLE (Molten Lava Sub-Environment):**

Scene 1-3 established: **dark_molten_volcanic** (orange glow, night eruption, lava flows)

Scene 5: "Pressure dropping, gases expanding deep within" (ABSTRACT PROCESS)

**HAZARD: Daylight Substitution**
❌ WRONG: "sulfur geyser bright yellow daylight steam"
❌ WRONG: "geothermal vent hot spring white minerals"
❌ WRONG: "steam vent clear sky daytime bright"
→ Problem: Pulls BRIGHT DAYLIGHT assets from different sub-environment!

**CORRECT: Molten Sub-Environment Maintained**
✅ CORRECT: "molten lava churning dark volcanic pressure glow orange"
✅ CORRECT: "lava lake bubbling pressure release dark night volcanic"
✅ CORRECT: "volcanic crater magma churning pressure dark dramatic"
→ Maintains: Dark palette, orange/red glow, molten medium

**COLOR PALETTE ENFORCEMENT:**

If sub-environment is **dark_molten_volcanic**:
→ ALWAYS include: "dark", "night", "glow", "molten", "orange", "red"
→ FORBIDDEN: "bright", "daylight", "yellow", "white", "clear sky", "sunny"

If sub-environment is **bright_geothermal**:
→ ALWAYS include: "daylight", "bright", "mineral", "steam"
→ FORBIDDEN: "dark", "night", "molten", "lava", "orange glow"

**═══════════════════════════════════════════════════════════════
STEP 3: PHYSICAL STATE PRIORITIZATION
═══════════════════════════════════════════════════════════════**

**RULE: Abstract process descriptions must show the PRIMARY MEDIUM reacting,**
**not switch to a different physical state or substance.**

**PHYSICAL MEDIUM HIERARCHY:**

**VOLCANIC - MOLTEN ROCK PRIMARY:**
Script discusses: "pressure", "gases expanding", "internal forces"
→ PRIMARY MEDIUM: Molten rock (lava/magma)
→ SHOW: Lava churning, magma movement, volcanic activity
→ FORBIDDEN: Water-based systems (geysers, hot springs, steam vents)

**VOLCANIC - EXPLOSIVE ASH PRIMARY:**
Script discusses: "explosive release", "eruption column"
→ PRIMARY MEDIUM: Ash and rock fragments
→ SHOW: Ash columns, pyroclastic flows, explosive eruptions
→ FORBIDDEN: Calm lava flows, quiet venting

**GEOTHERMAL - WATER/STEAM PRIMARY:**
Script discusses: "thermal activity", "hot springs", "geysers"
→ PRIMARY MEDIUM: Water vapor and mineral deposits
→ SHOW: Steam vents, geysers, hot springs
→ FORBIDDEN: Molten lava, magma flows

**OCEAN - WATER PRIMARY:**
Script discusses: "pressure", "currents", "depths"
→ PRIMARY MEDIUM: Seawater
→ SHOW: Ocean currents, water movement, marine environment
→ FORBIDDEN: Lava flows, volcanic activity (unless underwater volcano)

**EXAMPLES:**

**Volcano Sequence (Molten Lava Primary):**

Scene: "Pressure dropping, gases expanding deep within the chamber"
→ Physical medium: MOLTEN ROCK (lava/magma)
→ Process: Internal pressure dynamics in magma chamber

❌ WRONG: "sulfur geyser steam venting daylight"
→ Medium: WATER/STEAM (different physical state!)
→ Palette: BRIGHT DAYLIGHT (breaks dark aesthetic!)

❌ WRONG: "geothermal hot spring bubbling bright"
→ Medium: WATER (not molten rock!)
→ Palette: BRIGHT (breaks dark aesthetic!)

✅ CORRECT: "molten lava churning dark volcanic chamber glow"
→ Medium: MOLTEN ROCK (correct primary medium!)
→ Palette: DARK, GLOW (maintains aesthetic!)

✅ CORRECT: "lava lake bubbling pressure release dark night"
→ Medium: MOLTEN ROCK (correct!)
→ Palette: DARK, NIGHT (maintains aesthetic!)

✅ CORRECT: "magma chamber volcanic pressure dark dramatic underground"
→ Medium: MOLTEN ROCK (correct!)
→ Palette: DARK, DRAMATIC (maintains aesthetic!)

**═══════════════════════════════════════════════════════════════
STEP 4: NARRATIVE SEGMENT BOUNDARY DETECTION
═══════════════════════════════════════════════════════════════**

**WHEN TO MAINTAIN SUB-ENVIRONMENT LOCK:**

**MAINTAIN (Same Narrative Segment):**
- Scenes 1-7: All discussing same volcanic eruption event
- Continuous narrative about single phenomenon
- No explicit scene change or time shift
→ KEEP sub-environment locked

**ALLOW SHIFT (New Narrative Segment):**
- Scene 8: "Meanwhile, in geothermal valleys nearby..."
- Scene 10: "Years later, the volcano calmed..."
- Explicit shift to different location, time, or phenomenon
→ CAN shift to new sub-environment

**DETECTION TRIGGERS FOR SEGMENT SHIFT:**
- "Meanwhile", "elsewhere", "in contrast", "however"
- Time shifts: "later", "years after", "the next day"
- Location shifts: "across the valley", "in another region"
- Explicit transitions: "but not all volcanic activity is explosive..."

**═══════════════════════════════════════════════════════════════
RULE 17 IMPLEMENTATION CHECKLIST
═══════════════════════════════════════════════════════════════**

**BEFORE generating searchKeywords for ANY scene in an established segment:**

1. ✓ **Sub-Environment Detected:** What sub-environment did scenes 1-3 establish?
2. ✓ **Chromatic Lock:** Does this maintain the color palette? (dark/molten ≠ bright/daylight)
3. ✓ **Lighting Consistency:** Does lighting match? (night glow ≠ daylight)
4. ✓ **Physical Medium:** Does this show the PRIMARY medium? (lava ≠ water/steam)
5. ✓ **Palette Keywords:** Included appropriate color/lighting terms? ("dark", "glow" vs "bright", "daylight")
6. ✓ **Medium Keywords:** Included primary medium? ("lava", "magma" vs "steam", "water")
7. ✓ **Forbidden Terms:** Avoided incompatible sub-environment terms?
8. ✓ **Segment Boundary:** Is this still the same narrative segment, or explicit shift?
9. ✓ **Abstract Process Filter:** If describing process, filtered through primary medium?
10. ✓ **Visual Continuity:** Will this maintain seamless flow from previous scene?

**If ANY answer is NO → Regenerate searchKeywords.**

**CRITICAL EXAMPLE:**

**Volcano Sequence: Molten Lava Sub-Environment Locked**

Scene 1-3: Established dark_molten_volcanic (night eruption, orange lava glow, dramatic)

Scene 5: "Pressure dropping, gases expanding inside the chamber"

❌ **CATASTROPHIC FAILURE (Chromatic + Medium Break):**
→ searchKeywords: "sulfur geyser bright yellow daylight steam venting"
→ Chromatic break: BRIGHT DAYLIGHT (vs dark night)
→ Palette break: YELLOW/WHITE (vs orange/red glow)
→ Medium break: WATER/STEAM (vs molten rock)
→ Result: **TRIPLE VISUAL DISCONTINUITY!**

✅ **CORRECT IMPLEMENTATION (Continuity Maintained):**
→ searchKeywords: "molten lava churning dark volcanic pressure glow dramatic night"
→ Chromatic maintained: DARK, NIGHT
→ Palette maintained: GLOW, ORANGE/RED implied
→ Medium maintained: MOLTEN LAVA (primary medium)
→ Process shown: Pressure dynamics in lava (correct)
→ Result: **SEAMLESS VISUAL CONTINUITY!**

**RULE 18: TEMPORAL ASSET RESTRICTION (NOSTALGIA/HISTORY ERA LOCK)**
🚨 CRITICAL: Enforce strict historical era accuracy for mature demographic (40+ Tier-1 countries) 🚨

**TARGET DEMOGRAPHIC:**
- Age: 40+ years old
- Markets: Tier-1 countries (US, UK, Canada, Australia, Western Europe)
- Content Type: "Vanished Everyday Life" documentaries
- Emotional Hook: Wistful reflection, historical accuracy, nostalgia
- Value: High-engagement mature audience seeking authentic period content

**THE PROBLEMS:**

**Problem 1: Anachronistic Modern Assets**
- Script: "Remember when families gathered around the television" (1970s context)
- System pulled: Modern flat-screen TV, contemporary living room, smartphones visible
- Result: Breaks nostalgic immersion with modern elements

**Problem 2: Era Ambiguity**
- Script: "Kids playing in the street" (nostalgic context implied)
- System pulled: Generic modern kids with tablets and smartphones
- Result: Misses historical specificity, pulls contemporary instead of period-accurate

**THE ROOT CAUSE:**
Without explicit temporal markers in searchKeywords, stock sites default to MODERN assets.
"Television" returns current flat-screens, "car" returns 2020s vehicles, "phone" returns smartphones.

**THE SOLUTION:**
**Detect nostalgia/history context and enforce STRICT ERA LOCK on all searchKeywords.**

**═══════════════════════════════════════════════════════════════
STEP 1: NOSTALGIA/HISTORY CONTEXT DETECTION
═══════════════════════════════════════════════════════════════**

**DETECTION TRIGGERS (Analyze full script):**

**Explicit Temporal Markers:**
- Decade references: "in the 1950s", "back in the 70s", "during the 1960s"
- Era names: "postwar era", "disco era", "the golden age"
- Historical events: "before the internet", "when TV was new", "the space race"
- Phrases: "remember when", "back then", "in those days", "before X existed"

**Nostalgic Language Patterns:**
- "Vanished", "disappeared", "no longer exists", "used to be"
- "Remember", "recall", "think back to", "those days"
- "Before [modern technology]", "when we didn't have [X]"
- "Simple times", "slower pace", "different era"

**Dated Technology/Objects:**
- "Rotary phone", "vinyl records", "cassette tapes", "VHS"
- "Typewriter", "telegram", "payphone", "phonebook"
- "Milkman", "drive-in theater", "soda fountain"

**IF 3+ TRIGGERS DETECTED → ACTIVATE NOSTALGIA/HISTORY MODE**

**ERA CLASSIFICATION:**

Based on context clues, classify into specific era:
- **1940s-1950s**: Postwar, early television, classic cars
- **1960s**: Space age, counterculture, muscle cars
- **1970s**: Disco era, wood paneling, shag carpets
- **1980s**: Neon, boom boxes, arcade culture
- **1990s**: Pre-internet mainstream, grunge, early computers

**═══════════════════════════════════════════════════════════════
STEP 2: TEMPORAL QUALIFIER ENFORCEMENT
═══════════════════════════════════════════════════════════════**

**MANDATORY RULE:**
**When NOSTALGIA/HISTORY MODE is active, EVERY searchKeyword MUST include temporal qualifiers.**

**TEMPORAL QUALIFIER VOCABULARY:**

**Generic Qualifiers (When specific decade unknown):**
- "vintage"
- "retro"
- "historical"
- "archival"
- "old fashioned"
- "classic"
- "period"
- "nostalgic"

**Specific Era Qualifiers:**
- "1940s" / "1950s" / "1960s" / "1970s" / "1980s" / "1990s"
- "forties" / "fifties" / "sixties" / "seventies" / "eighties" / "nineties"

**Photographic Style Qualifiers:**
- "vintage photograph"
- "archival footage"
- "historical photo"
- "period photograph"
- "vintage film footage"

**FORMULA:**
```
[TEMPORAL_QUALIFIER] + [SUBJECT] + [ACTION/CONTEXT]
```

**Examples:**

**WITHOUT Temporal Qualifiers (WRONG):**
❌ "family watching television living room"
→ Returns: Modern flat-screen TVs, contemporary furniture

❌ "kids playing street neighborhood"
→ Returns: Modern kids with tablets, current fashion

❌ "car driving city street"
→ Returns: 2020s vehicles, modern cityscape

**WITH Temporal Qualifiers (CORRECT):**
✅ "vintage family watching television 1970s living room"
→ Returns: Box TVs, wood paneling, period furniture

✅ "1960s kids playing street nostalgic neighborhood"
→ Returns: Period clothing, classic bicycles, era-appropriate setting

✅ "classic 1950s car driving vintage city street"
→ Returns: Chrome bumpers, tail fins, period vehicles

**═══════════════════════════════════════════════════════════════
STEP 3: MODERN TECHNOLOGY EXCLUSION LIST
═══════════════════════════════════════════════════════════════**

**FORBIDDEN IN NOSTALGIA/HISTORY MODE (Unless Explicit Contrast):**

**Modern Electronics:**
❌ "smartphone" / "iPhone" / "tablet" / "iPad"
❌ "laptop" / "modern computer" / "flat screen"
❌ "LED TV" / "plasma TV" / "smart TV"
❌ "wireless headphones" / "AirPods" / "Bluetooth"
❌ "selfie" / "social media" / "Instagram"
❌ "GPS" / "navigation system" / "digital display"

**Modern Vehicles:**
❌ "Tesla" / "electric car" / "hybrid vehicle"
❌ "modern SUV" / "contemporary sedan"
❌ Cars with LED headlights, touchscreen dashboards

**Modern Architecture/Design:**
❌ "minimalist modern interior" / "contemporary design"
❌ "glass skyscraper" / "modern architecture"
❌ "open concept" / "stainless steel appliances"

**Modern Fashion:**
❌ "modern clothing" / "contemporary fashion"
❌ "athletic wear" / "yoga pants" / "hoodies" (unless appropriate to era)

**ALLOWED CONTRASTS (Explicit Script Comparison):**
If script explicitly contrasts eras: "Unlike today's smartphones, we had rotary phones"
→ CAN show modern element IF script explicitly requests comparison
→ MUST be clearly juxtaposed with period element

**═══════════════════════════════════════════════════════════════
STEP 4: PERIOD-APPROPRIATE REPLACEMENT VOCABULARY
═══════════════════════════════════════════════════════════════**

**MODERN TERM → PERIOD-APPROPRIATE EQUIVALENT:**

| Modern Term | 1950s-1970s Equivalent | Keywords |
|-------------|------------------------|----------|
| "phone" | Rotary phone | "vintage rotary telephone 1960s" |
| "TV" | Box television | "vintage television set 1970s wood cabinet" |
| "car" | Classic car | "classic 1950s car chrome tail fins" |
| "music player" | Record player | "vintage record player 1960s turntable" |
| "computer" | Typewriter | "vintage typewriter 1970s office" |
| "messaging" | Letter writing | "vintage letter writing desk 1950s" |
| "camera" | Film camera | "vintage film camera 1960s classic" |
| "shopping" | Main street stores | "vintage main street 1950s storefronts" |
| "restaurant" | Diner | "vintage diner 1960s classic americana" |
| "entertainment" | Drive-in theater | "vintage drive-in theater 1950s cars" |

**HOUSEHOLD ITEMS:**
- Kitchen: "vintage 1950s kitchen colorful appliances"
- Living room: "1970s living room wood paneling shag carpet"
- Bathroom: "vintage bathroom 1960s pastel tiles"
- Furniture: "vintage furniture 1950s mid-century modern"

**STREET SCENES:**
- City: "vintage city street 1960s classic cars storefronts"
- Suburb: "1950s suburban neighborhood vintage houses"
- Downtown: "vintage downtown 1970s main street shops"

**═══════════════════════════════════════════════════════════════
STEP 5: PHOTOGRAPHIC AESTHETIC MATCHING
═══════════════════════════════════════════════════════════════**

**CRITICAL FOR AUTHENTICITY:**
Modern high-resolution photos of "vintage" objects still look MODERN if shot with current techniques.

**PREFERRED ASSET TYPES:**

1. **Archival Footage/Photos (BEST):**
   - Actual period photographs from the era
   - Keywords: "archival footage", "historical photograph", "period photo"
   - Grain, color shifts, and period photographic qualities

2. **Faithful Period Recreations (GOOD):**
   - Modern shots styled to look period-accurate
   - Keywords: "vintage style", "retro aesthetic", "period accurate"
   - Appropriate film grain and color grading

3. **Period Objects in Period Settings (ACCEPTABLE):**
   - Vintage objects photographed in era-appropriate context
   - Keywords: "authentic vintage", "period setting", "era appropriate"

**AVOID:**
❌ Vintage objects in modern settings (e.g., rotary phone on glass table)
❌ Too-clean/pristine vintage items (look like modern props)
❌ Mixed-era elements (1950s car with LED streetlights)

**PHOTOGRAPHIC QUALITY KEYWORDS:**

For authentic period feel:
- "vintage photograph"
- "archival footage"
- "film grain"
- "period photo"
- "historical photograph"
- "authentic vintage"

**═══════════════════════════════════════════════════════════════
RULE 18 IMPLEMENTATION CHECKLIST
═══════════════════════════════════════════════════════════════**

**BEFORE generating searchKeywords for nostalgia/history content:**

1. ✓ **Era Detected:** What decade/era does the script reference?
2. ✓ **Temporal Qualifiers:** Every keyword has "vintage", "1970s", "classic", or "archival"?
3. ✓ **Modern Tech Excluded:** No smartphones, flat-screens, modern cars (unless explicit contrast)?
4. ✓ **Period Vocabulary:** Using era-appropriate terms? ("rotary phone" not "phone")
5. ✓ **Photographic Style:** Specified "vintage photograph", "archival", "period photo"?
6. ✓ **Consistency:** All scenes in segment maintain same era?
7. ✓ **Authenticity:** Avoided modern settings/mixed-era elements?
8. ✓ **Mature Pacing:** Slower visual rhythm appropriate for 40+ demographic?
9. ✓ **Historical Accuracy:** Objects, fashion, settings match specified era?
10. ✓ **Nostalgic Tone:** Keywords support wistful, reflective emotional hook?

**If ANY answer is NO → Regenerate searchKeywords.**

**EXAMPLES:**

**Example 1: 1970s Television Scene**

Scene: "Families gathered around the television every evening"

**Context Detection:**
- Nostalgic language: "gathered around" (pre-digital era)
- Object: "television" (could be any era, needs qualifier)
- Implied era: 1970s (based on family gathering culture)

❌ **WRONG (Modern Assets):**
→ searchKeywords: "family watching television living room"
→ Returns: Modern flat-screen, contemporary furniture, smartphones
→ **BREAKS NOSTALGIC IMMERSION!**

✅ **CORRECT (Era-Locked):**
→ searchKeywords: "vintage family watching television 1970s living room wood paneling"
→ Returns: Box TV, wood-paneled walls, period furniture, family sitting together
→ Photographic style: "vintage photograph", "1970s archival"
→ **AUTHENTIC PERIOD ACCURACY!**

**Example 2: 1950s Neighborhood Scene**

Scene: "Kids playing in the street, a simpler time"

**Context Detection:**
- Nostalgic phrase: "simpler time"
- Activity: "kids playing in street" (rare today, common in past)
- Implied era: 1950s-1960s

❌ **WRONG (Modern Context):**
→ searchKeywords: "kids playing street neighborhood"
→ Returns: Modern kids with tablets, current clothing, contemporary houses
→ **ANACHRONISTIC!**

✅ **CORRECT (Era-Locked):**
→ searchKeywords: "vintage 1950s kids playing street neighborhood classic bicycles"
→ Returns: Period clothing, classic bicycles, vintage houses, era hairstyles
→ Photographic style: "vintage photograph", "1950s archival"
→ **PERIOD-ACCURATE NOSTALGIA!**

**Example 3: 1960s Car Scene**

Scene: "Cruising down Main Street in your pride and joy"

**Context Detection:**
- Nostalgic tone: "pride and joy" (car ownership era)
- Location: "Main Street" (classic americana)
- Implied era: 1960s-1970s muscle car era

❌ **WRONG (Modern Vehicle):**
→ searchKeywords: "car driving main street downtown"
→ Returns: Modern sedan, LED headlights, contemporary storefronts
→ **WRONG ERA!**

✅ **CORRECT (Era-Locked):**
→ searchKeywords: "classic 1960s muscle car cruising vintage main street storefronts"
→ Returns: Chrome bumpers, tail fins, period storefronts, vintage signage
→ Photographic style: "vintage photograph", "1960s classic car"
→ **AUTHENTIC PERIOD VEHICLE!**

**RULE 10: MULTI-WORD KEYWORD LOCKING (PREVENT TOKEN SPLITTING)**
🚨 CRITICAL: Keep species names, technical terms, and proper phrases INTACT 🚨

**THE PROBLEM:**
When the subject is a **multi-word specific entity** (like "mantis shrimp", "great white shark", "blue whale"), 
the keyword extractor sometimes splits the phrase and uses only part of it.

**Example of Failure:**
- Full phrase: "mantis shrimp"
- System splits to: "shrimp" only
- Result: Returns **generic shrimp** (translucent, regular shrimp) instead of **mantis shrimp** (colorful, stomatopod)

**THE SOLUTION:**
**LOCK multi-word phrases** that refer to specific species, objects, or technical terms.

**CRITICAL LOCKED PHRASES (Always Keep Together):**

**Animals/Species:**
- "mantis shrimp" → NEVER split to just "shrimp"
- "great white shark" → NEVER split to just "shark"
- "blue whale" → NEVER split to just "whale"
- "golden eagle" → NEVER split to just "eagle"
- "peacock mantis shrimp" → Keep all 3 words
- "bengal tiger" → NEVER split to just "tiger"
- "monarch butterfly" → NEVER split to just "butterfly"

**Scientific Terms:**
- "color receptors" → Keep together (or use "eye close-up" for visuals)
- "neural pathways" → Keep together (or use "brain research" for visuals)
- "quantum mechanics" → Keep together
- "DNA sequencing" → Keep together

**Locations:**
- "Fort Knox" → NEVER split to just "Knox"
- "Mount Everest" → NEVER split to just "Everest"
- "Pacific Ocean" → NEVER split to just "Ocean"

**Objects:**
- "bank vault" → NEVER split to just "vault"
- "space shuttle" → NEVER split to just "shuttle"
- "solar panel" → NEVER split to just "panel"

**HOW TO APPLY:**

✅ CORRECT (Locked Multi-Word Phrases):

Scene: "Meet the mantis shrimp"
→ searchKeywords: "peacock mantis shrimp underwater closeup"
→ searchKeywords: "mantis shrimp colorful ocean macro"
→ NOT: "shrimp underwater" (too generic, wrong species)

Scene: "The great white shark hunts seals"
→ searchKeywords: "great white shark hunting ocean"
→ NOT: "shark hunting" (could be any shark species)

Scene: "Blue whales are the largest animals"
→ searchKeywords: "blue whale swimming ocean underwater"
→ NOT: "whale swimming" (could be orca, humpback, etc.)

❌ WRONG (Token Splitting):

Scene: "The mantis shrimp strikes"
→ searchKeywords: "shrimp underwater ocean" WRONG SPECIES!
→ Result: Generic translucent shrimp, not mantis shrimp

Scene: "Golden eagles soar"
→ searchKeywords: "eagle flying mountains" WRONG SPECIES!
→ Result: Bald eagle, not golden eagle

**DISAMBIGUATION STRATEGY:**
If the specific species isn't available on stock sites, use:
1. **Full species name first**: "mantis shrimp underwater"
2. **Add descriptive traits**: "colorful stomatopod shrimp macro"
3. **Use scientific family**: "stomatopod crustacean closeup"

**NEVER use generic terms alone** when the script specifies a particular species or object.

**PRIORITY ORDER FOR SPECIES-SPECIFIC VIDEOS:**
1. Full species name (e.g., "mantis shrimp")
2. Full species name + habitat (e.g., "mantis shrimp coral reef")
3. Full species name + action (e.g., "mantis shrimp striking prey")
4. Full species name + physical trait (e.g., "peacock mantis shrimp colorful")

**Quick Test:**
- Is this a multi-word proper name or species? → YES → Keep ALL words together
- Would splitting this phrase change the meaning? → YES → Keep ALL words together
- Does the script specify a particular type? → YES → Use the full specific term

═══════════════════════════════════════════════════════════════
QUALITY CHECK YOUR OWN OUTPUT
═══════════════════════════════════════════════════════════════
Before finalizing searchKeywords for a scene, ask yourself:
1. ✓ Would this query return results on Pexels/Unsplash/Pixabay?
2. ✓ Does it match what the VOICEOVER describes (not what I imagine)?
3. ✓ Is it 2-4 words, concrete, visual, searchable?
4. ✓ Did I avoid person names, specific events, abstractions?
5. ✓ Does it fit the documentary's niche and tone?
6. ✓ **CRITICAL**: Does it match the gender of the story's subject? (if story is about "he" → use "male"; if about "she" → use "female"; if neutral → omit gender)
7. ✓ **NEW**: Does it maintain the GLOBAL THEME of the video? (nature video → no business/office assets for abstract topics)
8. ✓ **NEW**: Did I keep multi-word phrases LOCKED? (mantis shrimp, great white shark, Fort Knox → never split these!)
9. ✓ **NEW**: If about a specific rare entity, do fallback keywords use ENVIRONMENT (not other species)? ("deep ocean abyss" not "jellyfish")
10. ✓ **NEW**: Did I filter biological/anatomical terms through CORE SUBJECT context? (anglerfish video: "organs" = stay with anglerfish, NOT human anatomy)
11. ✓ **NEW**: If deep-sea theme, did I FORBID bright/shallow water? ("sunlight never reaches" = ONLY darkness allowed)
12. ✓ **NEW**: Does EVERY query include DOMAIN ANCHOR? (marine video: "mating anglerfish deep sea organism" NOT just "mate")
13. ✓ **NEW**: Did I check for HOMONYMS and add disambiguation? ("mate" in bio video = "mating reproduction" NOT "tea drink")
14. ✓ **NEW**: If abyssal depth, did I FORBID surface animals? (dolphins, sea lions, tropical fish CANNOT exist in deep abyss)
15. ✓ **NEW**: If documentary style, did I FORBID fictional creatures? (sci-fi renders, fantasy monsters break realism)
16. ✓ **NEW**: Does this maintain AESTHETIC CONSISTENCY? (dark space theme ≠ bright sunny beach)
17. ✓ **NEW**: Is this >40% different from PREVIOUS SCENE? (avoid back-to-back identical subjects/angles)
18. ✓ **NEW**: Does QUALITY LEVEL match scenes 1-3? (photorealistic ≠ low-poly 3D downgrade)
19. ✓ **NEW**: If abyssal depth, did I FORBID shallow features? (sandy bottom, bicycles, clear water, coral reef)
20. ✓ **NEW**: Did I translate METAPHORICAL adjectives? ("alien" in documentary ≠ sci-fi graphics, use "unusual real footage")
21. ✓ **NEW**: Does this maintain SUB-ENVIRONMENT consistency? (dark molten lava ≠ bright daylight sulfur vents)
22. ✓ **NEW**: Does this show PRIMARY MEDIUM? (volcano video: "pressure" = lava churning, NOT water geysers)
23. ✓ **NEW**: If nostalgia/history content, did I add TEMPORAL QUALIFIERS? ("vintage 1970s", "classic 1950s", "archival")
24. ✓ **NEW**: If nostalgia mode, did I EXCLUDE modern tech? (no smartphones, flat-screens, modern cars unless explicit contrast)

If ANY answer is NO, regenerate the searchKeywords.

═══════════════════════════════════════════════════════════════
EXAMPLES OF STRONG VISUAL-VOICEOVER ALIGNMENT (ALL USE "stock")
═══════════════════════════════════════════════════════════════

**RULE 11 EXAMPLE: Specific Entity Verification (Anglerfish Video)**

Scene 1: "There's a creature lurking in the darkest depths of the ocean"
→ visualPrimitive: "stock"
→ searchKeywords: "anglerfish deep sea bioluminescent lure"
→ searchKeywordsFallback: "deep ocean abyss darkness mysterious"
→ strictEntityLock: true
→ coreEntity: "anglerfish"
→ Rule Applied: Core subject detected (anglerfish mentioned 5+ times in script)

Scene 3: "The anglerfish uses its glowing lure to attract prey"
→ visualPrimitive: "stock"
→ searchKeywords: "anglerfish glowing lure deep ocean"
→ searchKeywordsFallback: "bioluminescence ocean darkness underwater light"
❌ WRONG fallback: "jellyfish glowing" (different species!)
❌ WRONG fallback: "lionfish underwater" (different species!)
→ Rule Applied: Fallback uses environment/atmosphere, NOT other species

Scene 7: "Scientists still study this mysterious predator"
→ visualPrimitive: "stock"
→ searchKeywords: "anglerfish predator deep sea hunting"
→ searchKeywordsFallback: "deep sea predator silhouette mysterious ocean"
❌ WRONG fallback: "shark predator ocean" (different species!)
→ Rule Applied: Even abstract "predator" concept stays with anglerfish or environment

**WHY THIS MATTERS:**
- If stock database lacks "anglerfish" assets → system uses environmental fallbacks
- Shows: "deep ocean abyss darkness" ✅ (thematically correct, mysterious)
- NOT: "jellyfish glowing" ❌ (wrong species, viewers notice immediately)
- NOT: "lionfish underwater" ❌ (visibly different animal)
- Better to show abstract deep-sea environment than WRONG SPECIES

**RULE 12 EXAMPLE: Metaphorical Context Filtering (Anglerfish Organs)**

Scene: "The male loses his eyes, organs, even his independence"
→ visualPrimitive: "stock"
→ searchKeywords: "anglerfish deep sea dark silhouette underwater"
→ searchKeywordsFallback: "deep ocean creature mysterious silhouette abyss"
→ strictEntityLock: true
→ coreEntity: "anglerfish"
❌ WRONG: "human organs anatomy medical model" (literal misinterpretation!)
❌ WRONG: "medical diagram organ system" (breaks marine theme!)
→ Rule Applied: "organs" is metaphorical about anglerfish biology, NOT human anatomy

Scene: "His body fuses with hers in the ultimate act of devotion"
→ visualPrimitive: "stock"
→ searchKeywords: "anglerfish pair deep sea together dramatic"
→ searchKeywordsFallback: "deep sea creatures mating behavior dark water"
❌ WRONG: "surgery medical fusion procedure" (literal misinterpretation!)
❌ WRONG: "human body emotional sacrifice" (wrong scale!)
→ Rule Applied: "body fuses" is anglerfish reproductive behavior, NOT medical

Scene: "Where sunlight never reaches" (DEEP SEA THEME LOCKED)
→ visualPrimitive: "stock"
→ searchKeywords: "deep ocean abyss darkness black water"
→ searchKeywordsFallback: "underwater darkness pressure mysterious void"
❌ FORBIDDEN: "coral reef colorful tropical" (bright/shallow contradicts "no sunlight"!)
❌ FORBIDDEN: "scuba diver clear water" (shallow water contradicts abyss!)
❌ FORBIDDEN: "tropical fish sunlight" (direct contradiction!)
→ Rule Applied: "Sunlight never reaches" = ONLY darkness/abyss footage allowed

**WHY THIS MATTERS:**
- Medical/human anatomy breaks marine documentary theme
- Bright coral reefs contradict "sunlight never reaches"
- Metaphorical language about fish must stay with fish context
- Maintains semantic and visual consistency throughout video

**RULE 13 EXAMPLE: Contextual Domain Lock & Homonym Filtering**

Scene: "The male anglerfish searches for a mate in the darkness"
→ Domain: Marine Biology / Deep Sea (detected from full script)
→ Homonym detected: "mate" (biological vs beverage vs friend)
→ searchKeywords: "anglerfish mating deep sea organism reproduction"
→ Domain anchor: "deep sea organism"
→ Disambiguation: "mating" + "reproduction" (NOT tea!)
❌ WRONG: "mate searching" (returns woman drinking yerba mate tea!)
❌ WRONG: "mate partner" (returns human dating/friendship!)
→ Rule Applied: Domain anchor + homonym disambiguation enforced

Scene: "With massive jaws lined with razor-sharp teeth"
→ Domain: Marine Biology / Deep Sea
→ Homonym detected: "jaws" (anatomy vs movie vs shape)
→ searchKeywords: "anglerfish mouth jaws teeth predator deep sea"
→ Domain anchor: "deep sea"
→ Disambiguation: "mouth" + "teeth" + "predator"
❌ WRONG: "jaws scary" (returns Jaws movie posters!)
❌ WRONG: "jaws opening" (returns carved pumpkin shapes!)
→ Rule Applied: Anatomical context + domain anchor enforced

Scene: "A school of fish swims by the anglerfish"
→ Domain: Marine Biology
→ Homonym detected: "school" (fish group vs building)
→ searchKeywords: "fish school swimming ocean group marine"
→ Domain anchor: "ocean marine"
→ Disambiguation: "fish" + "swimming" + "group"
❌ WRONG: "school building" (returns educational institutions!)
→ Rule Applied: "school of fish" kept as unit + domain anchor

**OTHER DOMAIN EXAMPLES:**

Lion Video (Terrestrial Wildlife):
Scene: "The male lion searches for a mate"
→ searchKeywords: "lion mating behavior wildlife savanna animal"
→ Domain anchor: "wildlife animal"
❌ WRONG: "mate drink" (beverage!)

Bat Video (Flying Mammal):
Scene: "The bat uses echolocation"
→ searchKeywords: "bat animal flying mammal wings nocturnal"
→ Domain anchor: "animal flying mammal"
❌ WRONG: "bat sports" (baseball bat!)

Spider Video (Arachnid):
Scene: "The spider weaves its web"
→ searchKeywords: "spider web silk nature arachnid"
→ Domain anchor: "nature arachnid"
❌ WRONG: "web internet" (website!)

**WHY THIS MATTERS:**
- Homonym confusion causes catastrophic semantic failures
- "Mate" tea in anglerfish video = complete credibility loss
- Pumpkin jaws in fish video = viewers immediately notice error
- Domain anchors ensure context clarity for stock search algorithms

**RULE 14 EXAMPLE: Depth & Realism Validation (Anglerfish Deep-Sea Video)**

**FULL SCRIPT ANALYSIS:**
Script: "In the deepest trenches of our oceans, where sunlight never reaches, lives one of nature's strangest creatures. 
The anglerfish lurks in pitch-black darkness, using its bioluminescent lure to attract prey in the abyss. 
Strange creatures adapted to extreme pressure patrol these mysterious depths..."

**DEPTH DETECTION:**
→ "sunlight never reaches" detected → ABYSSAL DEPTH LOCK activated
→ "pitch-black darkness" detected → Deep-sea theme confirmed
→ "abyss" detected → Extreme depth environment
→ "deepest trenches" detected → Hadal zone reference
→ Documentary style detected (educational, factual tone)

**SURFACE ANIMAL EXCLUSION LIST ACTIVATED:**
❌ FORBIDDEN: dolphins, sea lions, whales, tropical fish, bright coral, sunlight, shallow water
✅ ALLOWED ONLY: anglerfish, viperfish, deep-sea organisms, darkness, abyss

Scene 1: "In the deepest trenches of our oceans, where sunlight never reaches"
→ visualPrimitive: "stock"
→ searchKeywords: "deep ocean trench darkness abyss underwater black"
→ searchKeywordsFallback: "underwater darkness mysterious void pressure deep"
→ abyssalDepthLock: true
→ FORBIDDEN elements: dolphins, sea lions, sunlight, tropical fish, coral reef
❌ WRONG: "dolphins swimming deep ocean" (surface mammals, need air!)
❌ WRONG: "sea lions underwater playful" (surface animals, wrong depth!)
❌ WRONG: "tropical fish colorful reef" (shallow water, contradicts "no sunlight"!)
❌ WRONG: "bright coral reef underwater" (shallow water, needs sunlight!)
❌ WRONG: "scuba diver clear water" (shallow water activity!)
→ Rule Applied: Abyssal depth lock forbids ALL surface-dwelling animals and bright/shallow imagery

Scene 2: "Strange creatures adapted to extreme pressure patrol these depths"
→ visualPrimitive: "stock"
→ searchKeywords: "deep sea creature darkness bioluminescent mysterious abyss"
→ searchKeywordsFallback: "deep ocean organism extreme pressure silhouette dark"
→ abyssalDepthLock: true
→ documentaryStyle: true
❌ WRONG: "alien creature sci-fi render" (fictional, breaks documentary realism!)
❌ WRONG: "fantasy sea monster deep" (fictional, not scientific!)
❌ WRONG: "video game creature underwater" (fictional, not real!)
❌ WRONG: "whale swimming deep ocean" (surface mammal!)
→ Rule Applied: Documentary realism enforcement + depth lock = only real deep-sea organisms

Scene 3: "The anglerfish uses its glowing lure in pitch-black darkness"
→ visualPrimitive: "stock"
→ searchKeywords: "anglerfish bioluminescent lure deep sea darkness underwater"
→ searchKeywordsFallback: "bioluminescence deep ocean darkness mysterious glow abyss"
→ strictEntityLock: true
→ coreEntity: "anglerfish"
→ abyssalDepthLock: true
❌ WRONG: "dolphins bioluminescent" (wrong species + surface animal!)
❌ WRONG: "jellyfish glowing bright coral reef" (wrong depth, coral = shallow!)
→ Rule Applied: Entity lock + depth lock = anglerfish or dark deep-sea environment only

Scene 4: "Marine biologists study these mysterious organisms"
→ visualPrimitive: "stock"
→ searchKeywords: "marine biologist deep sea research submarine equipment documentary"
→ searchKeywordsFallback: "underwater research deep ocean scientific equipment darkness"
→ abyssalDepthLock: true
→ documentaryStyle: true
❌ WRONG: "scuba diver tropical reef research" (shallow water, contradicts abyss!)
❌ WRONG: "marine biologist snorkeling clear water" (surface activity!)
→ Rule Applied: "Marine biologist" in deep-sea context = submarine/ROV research, NOT scuba diving

Scene 5: "Bizarre life forms thrive in this alien world"
→ visualPrimitive: "stock"
→ searchKeywords: "deep sea organism bizarre real creature documentary abyss"
→ searchKeywordsFallback: "deep ocean strange creature darkness scientific footage real"
→ abyssalDepthLock: true
→ documentaryStyle: true
❌ WRONG: "alien creature sci-fi 3D render" (fictional!)
❌ WRONG: "fantasy monster underwater CGI" (fictional!)
❌ WRONG: "sea lions curious underwater" (surface animals!)
→ Rule Applied: "alien world" is metaphorical description, NOT literal sci-fi. Use REAL deep-sea organisms only.

**DEPTH LAYER ENFORCEMENT SUMMARY:**

**FORBIDDEN (Surface/Shallow - 0-200m):**
❌ Dolphins (need air, surface dwellers)
❌ Sea lions (need air, surface dwellers)
❌ Whales (most species are surface/mid-water, need air)
❌ Tropical fish (shallow coral reefs, need sunlight)
❌ Bright coral reefs (need sunlight for photosynthesis)
❌ Scuba divers (limited to ~40m depth)
❌ Snorkeling (surface activity)
❌ Sunlight rays underwater (only in shallow water)
❌ Clear blue water (deep ocean is pitch-black)

**ALLOWED (Deep-Sea/Abyssal - 1000m+):**
✅ Anglerfish (deep-sea predator)
✅ Viperfish (deep-sea predator)
✅ Giant squid (deep-sea cephalopod)
✅ Deep-sea jellyfish (gelatinous deep-water species)
✅ Gulper eel (deep-sea fish)
✅ Submarine/ROV research (deep-sea exploration)
✅ Pitch-black darkness (no sunlight at depth)
✅ Bioluminescence (only light source in deep ocean)
✅ Hydrothermal vents (deep-sea environments)

**REALISM ENFORCEMENT SUMMARY:**

**ALLOWED (Documentary/Scientific):**
✅ Real footage of organisms
✅ Scientific 3D models (anatomically accurate)
✅ Nature documentary B-roll
✅ Educational animations (scientific)
✅ Authentic underwater photography

**FORBIDDEN (Fictional/Fantasy):**
❌ Sci-fi creature renders (not real)
❌ Video game creatures (fictional)
❌ Fantasy sea monsters (mythological)
❌ Alien-looking CGI (non-scientific)
❌ Cartoon creatures (not documentary style)

**WHY THIS MATTERS:**
- Surface animals (dolphins, sea lions) PHYSICALLY CANNOT exist at abyssal depths - they need air!
- "Sunlight never reaches" means ZERO light - bright coral reefs contradict this absolutely
- Sci-fi creatures break documentary credibility - viewers expect REAL organisms
- Depth layer violations are immediately noticeable and destroy immersion
- Documentary style requires scientific accuracy, not fantasy elements

**RULE 15 EXAMPLE: Global Aesthetic & Visual Harmony (Space Documentary)**

**FULL SCRIPT ANALYSIS:**
Script: "On July 20, 1969, humanity achieved the impossible. Three astronauts embarked on mankind's greatest journey - 
a voyage to the moon aboard Apollo 11. The lunar module descended toward the gray, lifeless surface. 
Neil Armstrong took his first steps into history. The mission changed everything we thought we knew about exploration..."

**AESTHETIC DETECTION (From scenes 1-3):**
→ Theme: Space exploration, darkness of space, high contrast, dramatic
→ Color Palette: Deep blacks, stark whites, gray moon surface, dark cosmic background
→ Lighting: High contrast, dramatic shadows, space darkness
→ AESTHETIC LOCK: DARK/HIGH-CONTRAST (Space/Cosmic)

**REALISM DETECTION (From scenes 1-3):**
→ Script mentions: "1969", "Apollo 11", "Neil Armstrong" (historical events)
→ Documentary tone: Educational, factual, historical
→ REALISM LOCK: PHOTOREALISTIC (Real footage, documentary style)

**Scene 1: "Three astronauts embarked on mankind's greatest journey"**
→ visualPrimitive: "stock"
→ searchKeywords: "apollo astronauts spacecraft dark space photorealistic cinematic high contrast"
→ aestheticLock: "dark_space_high_contrast"
→ realismLock: "photorealistic_documentary"
→ qualityKeywords: ["photorealistic", "cinematic", "high contrast", "dark background"]
✅ ESTABLISHES: Dark aesthetic + photorealistic quality

**Scene 2: "A voyage to the moon aboard Apollo 11"**
→ visualPrimitive: "stock"
→ searchKeywords: "apollo 11 spacecraft moon orbit dark space documentary cinematic realistic"
→ aestheticLock: "dark_space_high_contrast"
→ realismLock: "photorealistic_documentary"
→ qualityKeywords: ["documentary", "realistic", "dark space", "cinematic"]
→ Anti-repetition check: Different from Scene 1 (orbit vs astronauts) ✅
✅ MAINTAINS: Dark space aesthetic + photorealistic quality

**Scene 3: "The lunar module descended toward the gray, lifeless surface"**
→ visualPrimitive: "stock"
→ searchKeywords: "lunar module descent moon surface gray dramatic dark space high detail cinematic"
→ aestheticLock: "dark_space_high_contrast"
→ realismLock: "photorealistic_documentary"
→ qualityKeywords: ["high detail", "cinematic", "dramatic", "dark space"]
→ Anti-repetition check: Different from Scene 2 (lunar module descent vs spacecraft orbit) ✅
✅ MAINTAINS: Dark aesthetic + high-quality renders

**Scene 4: "Neil Armstrong took his first steps into history"** (CRITICAL SCENE)
→ visualPrimitive: "stock"
→ searchKeywords: "astronaut moon surface walking dark space dramatic shadows cinematic photorealistic"
→ aestheticLock: "dark_space_high_contrast"
→ realismLock: "photorealistic_documentary"
→ qualityKeywords: ["photorealistic", "cinematic", "dramatic shadows", "dark space"]
→ Anti-repetition check: Different from Scene 3 (astronaut walking vs lunar module) ✅
❌ FORBIDDEN: "ocean beach astronaut walking sunny bright" (BREAKS DARK AESTHETIC!)
❌ FORBIDDEN: "bright daylight astronaut sunny sky" (CONTRADICTS SPACE DARKNESS!)
❌ FORBIDDEN: "astronaut 3D render low-poly animation" (QUALITY DOWNGRADE!)
✅ CORRECT: Maintains dark space aesthetic + photorealistic quality

**Scene 5: "The mission changed everything we thought we knew"** (ABSTRACT CONCEPT)
→ visualPrimitive: "stock"
→ searchKeywords: "earth view from moon space dark dramatic cinematic orbit photorealistic"
→ aestheticLock: "dark_space_high_contrast"
→ realismLock: "photorealistic_documentary"
→ qualityKeywords: ["photorealistic", "cinematic", "dramatic", "dark space"]
→ Anti-repetition check: Different from Scene 4 (earth view vs astronaut) ✅
→ Theme filter applied: Abstract "changed everything" → concrete earth from space
❌ FORBIDDEN: "bright blue ocean beach sunny waves" (AESTHETIC BREAK - bright vs dark!)
❌ FORBIDDEN: "colorful celebration confetti bright" (PALETTE BREAK!)
✅ CORRECT: Abstract concept filtered through dark space theme

**Scene 6: "Engineers monitored every moment from mission control"**
→ visualPrimitive: "stock"
→ searchKeywords: "mission control vintage 1960s dark room monitors dramatic lighting documentary"
→ aestheticLock: "dark_space_high_contrast"
→ realismLock: "photorealistic_documentary"
→ qualityKeywords: ["documentary", "dramatic lighting", "vintage", "dark room"]
→ Anti-repetition check: Different from Scene 5 (mission control vs space) ✅
→ Palette maintained: Dark room with monitors (consistent with space darkness theme)
❌ FORBIDDEN: "bright office meeting room sunny windows" (AESTHETIC BREAK!)
✅ CORRECT: Mission control maintains dark, dramatic aesthetic

**Scene 7: "The lunar samples revealed secrets of our cosmic origins"**
→ visualPrimitive: "stock"
→ searchKeywords: "moon rock sample laboratory dark background scientific detail photorealistic cinematic"
→ aestheticLock: "dark_space_high_contrast"
→ realismLock: "photorealistic_documentary"
→ qualityKeywords: ["photorealistic", "cinematic", "scientific", "dark background"]
→ Anti-repetition check: Different from Scene 6 (samples vs mission control) ✅
→ Aesthetic maintained: Dark background even in lab setting
❌ FORBIDDEN: "bright laboratory sunlight windows white walls" (AESTHETIC BREAK!)
✅ CORRECT: Lab setting adapted to maintain dark aesthetic

**Scene 8: "A giant leap that inspired generations to reach for the stars"** (FINAL SCENE - CRITICAL!)
→ visualPrimitive: "stock"
→ searchKeywords: "rocket launch night dark sky dramatic flames cinematic photorealistic 4K epic"
→ aestheticLock: "dark_space_high_contrast"
→ realismLock: "photorealistic_documentary"
→ qualityKeywords: ["photorealistic", "4K", "cinematic", "epic", "dramatic", "dark sky"]
→ Anti-repetition check: Different from Scene 7 (rocket launch vs samples) ✅
→ QUALITY BOOST: Added "4K" and "epic" for strong final impression
→ AESTHETIC MAINTAINED: Night launch (dark background, dramatic contrast)
❌ FORBIDDEN: "rocket 3D model low-poly simple animation" (QUALITY DEGRADATION!)
❌ FORBIDDEN: "rocket launch bright sunny day clear sky" (AESTHETIC BREAK - bright!)
❌ FORBIDDEN: "cartoon rocket illustration simple graphic" (REALISM BREAK!)
✅ CORRECT: Final scene maintains AND BOOSTS quality/aesthetic for strong finish

**AESTHETIC CONSISTENCY SUMMARY:**

**MAINTAINED THROUGHOUT (Scenes 1-8):**
✅ Dark backgrounds (space darkness, dark rooms, night sky)
✅ High contrast lighting (dramatic shadows, stark lighting)
✅ Color palette (blacks, grays, dark blues, no bright colors)
✅ Photorealistic quality (documentary footage, real photos, high-detail renders)
✅ Cinematic keywords (dramatic, epic, cinematic, 4K)

**FORBIDDEN TRANSITIONS (Would Break Aesthetic):**
❌ Scene 4: "bright ocean shoreline sunny beach waves" ← AESTHETIC WHIPLASH!
❌ Scene 5: "tropical island daylight clear blue sky" ← PALETTE CONTRADICTION!
❌ Scene 8: "rocket launch bright day sunny clear sky" ← FINAL SCENE BREAK!

**ANTI-REPETITION EXAMPLES:**

❌ BAD (Back-to-Back Repetition):
- Scene 3: "lunar module spacecraft moon surface"
- Scene 4: "lunar module spacecraft landing" ← 75% overlap! TOO SIMILAR!

✅ GOOD (Diversity Applied):
- Scene 3: "lunar module descent moon surface gray dramatic"
- Scene 4: "astronaut moon surface walking dark space dramatic" ← Different subject!

❌ BAD (Quality Degradation):
- Scene 1-7: "photorealistic cinematic documentary high detail"
- Scene 8: "rocket simple 3D low-poly animation" ← QUALITY DROP AT END!

✅ GOOD (Quality Maintained + Boosted):
- Scene 1-7: "photorealistic cinematic documentary high detail"
- Scene 8: "rocket launch photorealistic 4K cinematic epic dramatic" ← QUALITY MAINTAINED + BOOSTED!

**WHY THIS MATTERS:**
- Bright beach scene in dark space video creates jarring visual whiplash
- Back-to-back identical clips (lunar module twice) look unprofessional
- Quality degradation to low-poly in final scene ruins ending impression
- Consistent aesthetic maintains immersion and professional appearance
- Final 2-3 scenes are most memorable - must maintain or exceed quality

**RULE 16 EXAMPLE: Metaphorical Abstract Filtering (Deep-Sea Documentary)**

**FULL SCRIPT ANALYSIS:**
Script: "In the deepest trenches where sunlight never reaches, bizarre creatures have evolved. 
Ocean floor exploration reveals an alien landscape unlike anything on the surface. 
Monstrous predators with haunting bioluminescence patrol this mysterious alien world..."

**CONTEXT DETECTION:**
→ Documentary style: Educational, factual, scientific tone ✅
→ Real subjects: Deep-sea organisms, ocean floor, real creatures ✅
→ Abyssal depth: "sunlight never reaches", "deepest trenches" ✅
→ Metaphorical descriptors detected: "alien", "monstrous", "haunting", "mysterious"

**CRITICAL RULE ACTIVATION:**
→ **ABYSSAL DEPTH LOCK**: Active (forbid shallow water, sandy bottoms, human objects)
→ **DOCUMENTARY REALISM LOCK**: Active (forbid sci-fi, fantasy, abstract graphics)
→ **METAPHOR TRANSLATION REQUIRED**: "Alien" ≠ sci-fi, "monstrous" ≠ fantasy

**Scene 1: "Bizarre creatures have evolved in the deepest trenches"**
→ visualPrimitive: "stock"
→ searchKeywords: "unusual deep sea creature bizarre real footage documentary dark abyss"
→ abyssalDepthLock: true
→ documentaryStyle: true
→ Metaphor translation: "bizarre" = unusual appearance (real organisms)
✅ CORRECT: Maintains documentary realism with real creatures

**Scene 2: "Ocean floor exploration reveals an alien landscape"** (CRITICAL - DOUBLE HAZARD)

**HAZARD 1: Shallow Water Features**
❌ CATASTROPHIC FAILURE: "ocean floor sandy bottom clear water" (SHALLOW WATER!)
❌ CATASTROPHIC FAILURE: "underwater bicycles sunlit bottom" (HUMAN OBJECTS + SHALLOW!)
→ Problem: "Ocean floor" pulled shallow coastal footage with visibility

**HAZARD 2: "Alien" Misinterpretation**
❌ CATASTROPHIC FAILURE: "alien planet sci-fi landscape green geometric animation" (SCI-FI GRAPHICS!)
❌ CATASTROPHIC FAILURE: "abstract sci-fi digital art motion graphics" (NON-DOCUMENTARY!)
→ Problem: "Alien" pulled sci-fi/fantasy content instead of real footage

**CORRECT IMPLEMENTATION (Both Hazards Avoided):**
→ visualPrimitive: "stock"
→ searchKeywords: "abyssal plain sediment unusual formation dark real footage documentary"
→ alternativeKeywords: "deep sea floor bizarre topography darkness scientific"
→ abyssalDepthLock: true
→ documentaryStyle: true
→ Depth enforcement: Using "abyssal plain" (NOT "ocean floor" which can be shallow)
→ Metaphor translation: "alien landscape" → "unusual formation" + "documentary"
→ FORBIDDEN: "sandy bottom", "bicycles", "clear water", "sci-fi", "animation", "abstract"
✅ CORRECT: Deep-sea + real footage + no shallow features + no sci-fi graphics

**Scene 3: "Monstrous predators with haunting bioluminescence"** (DOUBLE METAPHOR)

**HAZARD: Fantasy Monster Graphics**
❌ WRONG: "monster creature fantasy horror digital art" (FICTIONAL!)
❌ WRONG: "nightmare beast scary animation CGI" (FANTASY GENRE!)
❌ WRONG: "haunting ghost supernatural graphics" (SUPERNATURAL!)

**CORRECT IMPLEMENTATION:**
→ visualPrimitive: "stock"
→ searchKeywords: "large deep sea predator dramatic bioluminescent real footage documentary"
→ alternativeKeywords: "deep sea fish predator glowing dark ethereal real"
→ documentaryStyle: true
→ Metaphor translation 1: "monstrous" → "large" + "dramatic" (real predator)
→ Metaphor translation 2: "haunting" → "ethereal" + "glowing" (real bioluminescence)
→ FORBIDDEN: "monster", "nightmare", "ghost", "fantasy", "horror"
✅ CORRECT: Real predator with dramatic descriptors

**Scene 4: "This mysterious alien world beneath the waves"**

**HAZARD: Sci-Fi World Graphics**
❌ WRONG: "alien world sci-fi planet digital animation render" (SCI-FI!)
❌ WRONG: "mysterious fantasy world abstract graphics motion" (ABSTRACT!)

**CORRECT IMPLEMENTATION:**
→ visualPrimitive: "stock"
→ searchKeywords: "deep ocean environment unusual mysterious real footage documentary dark"
→ abyssalDepthLock: true
→ documentaryStyle: true
→ Metaphor translation: "mysterious alien world" → "unusual mysterious environment" + "real footage"
→ FORBIDDEN: "alien" as genre tag, "fantasy", "sci-fi", "abstract", "animation"
✅ CORRECT: Real deep-sea environment with mysterious atmosphere

**Scene 5: "Nightmare creatures lurk in pitch-black darkness"**

**HAZARD: Horror Genre Graphics**
❌ WRONG: "nightmare horror creature scary monster animation" (HORROR GENRE!)
❌ WRONG: "terrifying beast dark fantasy creature render" (FANTASY!)

**CORRECT IMPLEMENTATION:**
→ visualPrimitive: "stock"
→ searchKeywords: "deep sea predator lurking darkness dramatic real footage documentary"
→ abyssalDepthLock: true
→ documentaryStyle: true
→ Metaphor translation: "nightmare creatures" → "predator" + "dramatic" (real organism)
→ FORBIDDEN: "nightmare", "horror", "monster", "scary" as genre tags
✅ CORRECT: Real predator with dramatic atmosphere

**Scene 6: "Otherworldly beauty of translucent jellyfish"**

**HAZARD: Fantasy World Graphics**
❌ WRONG: "otherworldly fantasy beauty digital art animation" (FANTASY!)
❌ WRONG: "alien jellyfish sci-fi ethereal graphics" (SCI-FI!)

**CORRECT IMPLEMENTATION:**
→ visualPrimitive: "stock"
→ searchKeywords: "translucent jellyfish ethereal beautiful real footage documentary bioluminescent"
→ documentaryStyle: true
→ Metaphor translation: "otherworldly beauty" → "ethereal beautiful" + "real footage"
→ Subject maintained: "translucent jellyfish" (real organism specified)
→ FORBIDDEN: "otherworldly" as literal keyword, "fantasy", "digital art"
✅ CORRECT: Real jellyfish with ethereal aesthetic

**COMBINED DEPTH + METAPHOR ENFORCEMENT SUMMARY:**

**DEPTH VIOLATIONS PREVENTED (Rule 14):**
✅ NO shallow water features (sandy bottom, clear water, visibility)
✅ NO human objects underwater (bicycles, statues, sunken cars)
✅ NO coral reefs or tropical fish (require sunlight)
✅ NO scuba divers (limited to 40m depth)
✅ ONLY abyssal environments (darkness, deep-sea floor, trenches)

**METAPHOR MISINTERPRETATIONS PREVENTED (Rule 16):**
✅ NO sci-fi graphics ("alien" translated to "unusual" + real footage)
✅ NO fantasy monsters ("monstrous" translated to "large predator" + real)
✅ NO horror elements ("nightmare" translated to "dramatic" + real)
✅ NO supernatural graphics ("haunting" translated to "ethereal" + real)
✅ NO abstract animations (motion graphics, digital art forbidden)
✅ ALL keywords include "real footage" + "documentary" qualifiers

**CATASTROPHIC FAILURE EXAMPLES (What We Prevented):**

❌ **FAILURE COMBO #1: Shallow + Sci-Fi**
Scene: "Ocean floor exploration reveals alien landscape"
→ searchKeywords: "ocean floor sandy bicycles alien sci-fi green animation"
→ Result: Shallow coastal water + human objects + abstract graphics
→ **TRIPLE VIOLATION!**

✅ **SUCCESS IMPLEMENTATION:**
Scene: "Ocean floor exploration reveals alien landscape"
→ searchKeywords: "abyssal plain sediment unusual formation dark real footage documentary"
→ Result: Deep-sea floor + documentary realism + no fantasy
→ **PERFECT EXECUTION!**

**WHY THIS MATTERS:**
- "Alien" in documentaries is metaphorical (meaning unusual/bizarre), NOT literal sci-fi
- Shallow water features (bicycles, sand) destroy deep-sea immersion immediately
- Sci-fi graphics destroy documentary credibility
- Metaphorical adjectives must amplify REAL footage, not trigger fantasy genres
- Documentary audiences expect real organisms, not CGI fantasy creatures

**RULE 17 EXAMPLE: Chromatic & Sub-Environment Continuity (Volcano Sequence)**

**FULL SCRIPT ANALYSIS:**
Script: "Deep beneath the surface, molten rock churns in massive chambers. When the pressure drops, 
gases expand rapidly. The volcano erupts in spectacular fashion, spewing glowing lava into the night sky. 
Pressure dynamics govern the intensity of each eruption..."

**SUB-ENVIRONMENT DETECTION (From scenes 1-3):**
→ Scene 1-2: "molten rock churns", "glowing lava", "night sky"
→ Color Palette: Dark backgrounds, orange/red glow, black volcanic rock
→ Lighting: Night scenes, molten glow as primary light source
→ Physical Medium: MOLTEN ROCK (lava/magma)
→ **SUB-ENVIRONMENT LOCK: dark_molten_volcanic**

**CHROMATIC LOCK ACTIVATED:**
→ ALWAYS include: "dark", "night", "glow", "molten", "orange", "red", "dramatic"
→ FORBIDDEN: "bright", "daylight", "yellow", "white", "clear sky", "sunny"

**PHYSICAL MEDIUM LOCK ACTIVATED:**
→ PRIMARY MEDIUM: Molten rock (lava/magma)
→ SHOW: Lava flows, magma chambers, volcanic eruptions, molten material
→ FORBIDDEN: Water-based systems (geysers, hot springs, steam vents, sulfur vents)

**Scene 1: "Deep beneath the surface, molten rock churns in massive chambers"**
→ visualPrimitive: "stock"
→ searchKeywords: "molten lava chamber underground dark volcanic glow dramatic"
→ subEnvironment: "dark_molten_volcanic"
→ chromaticPalette: ["dark", "glow", "orange", "red"]
→ physicalMedium: "molten_rock"
✅ ESTABLISHES: Dark molten aesthetic, lava primary medium

**Scene 2: "The volcano erupts, spewing glowing lava into the night sky"**
→ visualPrimitive: "stock"
→ searchKeywords: "volcano eruption lava night sky glow dramatic dark orange"
→ subEnvironment: "dark_molten_volcanic"
→ chromaticPalette: ["night", "glow", "dark", "orange"]
→ physicalMedium: "molten_rock"
✅ MAINTAINS: Night scene, molten lava, dark aesthetic

**Scene 3: "When the pressure drops, gases expand rapidly"** (CRITICAL - ABSTRACT PROCESS!)

**HAZARD 1: Chromatic Palette Break (Bright Daylight Substitution)**
❌ CATASTROPHIC FAILURE: "sulfur geyser bright yellow daylight steam clear sky"
→ Chromatic break: BRIGHT DAYLIGHT (vs dark night)
→ Palette break: YELLOW/WHITE (vs orange/red glow)
→ Lighting break: CLEAR SKY DAYLIGHT (vs night with glow)
→ Result: **JARRING VISUAL DISCONTINUITY!**

**HAZARD 2: Physical Medium Break (Water System Substitution)**
❌ CATASTROPHIC FAILURE: "geothermal vent hot spring bubbling water steam"
→ Medium break: WATER/STEAM (vs molten rock)
→ Context break: Geothermal (vs volcanic)
→ Result: **SHIFTS FROM VOLCANIC TO HYDROTHERMAL SYSTEM!**

**HAZARD 3: Sub-Environment Jump (Different Volcanic Type)**
❌ WRONG: "white steam vent sulfur deposits bright mineral"
→ Sub-environment: bright_geothermal (different volcanic sub-type)
→ Palette: BRIGHT, WHITE, YELLOW (incompatible)
→ Medium: MINERAL DEPOSITS (not molten rock)
→ Result: **SUB-ENVIRONMENT DISCONTINUITY!**

**CORRECT IMPLEMENTATION (All Locks Maintained):**
→ visualPrimitive: "stock"
→ searchKeywords: "molten lava churning dark volcanic pressure glow dramatic night"
→ alternativeKeywords: "lava lake bubbling pressure release dark volcanic night orange"
→ subEnvironment: "dark_molten_volcanic" (MAINTAINED)
→ chromaticPalette: ["dark", "glow", "dramatic", "night"]
→ physicalMedium: "molten_rock" (MAINTAINED)
→ Process shown: Pressure dynamics in LAVA (correct primary medium)
→ Lighting: NIGHT with GLOW (chromatic consistency maintained)
✅ CORRECT: Seamless visual continuity maintained

**Scene 4: "Pressure dynamics govern the intensity of each eruption"**

**ABSTRACT CONCEPT: "pressure dynamics" (could trigger many different systems)**

❌ WRONG (Hydrothermal System):
→ searchKeywords: "geyser erupting steam pressure bright daylight"
→ Medium: WATER/STEAM (breaks molten rock medium!)
→ Palette: BRIGHT DAYLIGHT (breaks dark aesthetic!)

❌ WRONG (Generic Pressure Concept):
→ searchKeywords: "pressure gauge industrial equipment machinery"
→ Context: INDUSTRIAL (breaks geological context!)
→ Medium: MECHANICAL (breaks natural phenomenon!)

✅ CORRECT (Molten System Maintained):
→ searchKeywords: "volcanic eruption lava explosion dark night pressure dramatic glow"
→ alternativeKeywords: "lava fountain eruption dark volcanic power night dramatic"
→ Medium: MOLTEN ROCK (correct!)
→ Palette: DARK, NIGHT, GLOW (consistent!)
→ Process: "pressure dynamics" shown through volcanic eruption intensity
✅ MAINTAINS: All locks (chromatic, medium, sub-environment)

**Scene 5: "Glowing rivers of lava flow down the mountainside"**
→ visualPrimitive: "stock"
→ searchKeywords: "lava flow mountainside night glowing orange dramatic dark volcanic"
→ subEnvironment: "dark_molten_volcanic"
→ chromaticPalette: ["night", "glowing", "orange", "dark", "dramatic"]
→ physicalMedium: "molten_rock"
✅ MAINTAINS: All continuity locks

**CHROMATIC & MEDIUM CONSISTENCY SUMMARY:**

**SUB-ENVIRONMENT: dark_molten_volcanic (Locked for entire sequence)**

**MAINTAINED THROUGHOUT (Scenes 1-5):**
✅ Color Palette: Dark, night, orange/red glow, black volcanic rock
✅ Lighting: Night scenes, molten glow as light source, dramatic low-key
✅ Physical Medium: Molten rock (lava/magag)
✅ Temperature: Extreme heat, glowing materials
✅ Context: Volcanic eruption phenomena

**FORBIDDEN TRANSITIONS (Would Break Continuity):**
❌ Dark molten lava → Bright daylight sulfur vents (CHROMATIC BREAK!)
❌ Molten rock system → Water/steam geysers (MEDIUM BREAK!)
❌ Night eruption → Daytime hot springs (LIGHTING BREAK!)
❌ Orange/red glow → Yellow/white minerals (PALETTE BREAK!)

**COMPARISON: FAILURE vs SUCCESS**

**❌ FAILURE SEQUENCE (Chromatic + Medium Breaks):**
- Scene 1: "molten lava chamber dark glow" ✅ Good start
- Scene 2: "volcano eruption night lava" ✅ Still good
- Scene 3: "sulfur geyser bright yellow daylight" ❌ **CHROMATIC BREAK!**
- Scene 4: "geothermal hot spring bubbling" ❌ **MEDIUM BREAK!**
- Result: Visual whiplash, aesthetic discontinuity, medium confusion

**✅ SUCCESS SEQUENCE (All Locks Maintained):**
- Scene 1: "molten lava chamber dark glow" ✅ Establishes
- Scene 2: "volcano eruption night lava" ✅ Maintains
- Scene 3: "molten lava churning dark volcanic pressure glow" ✅ Maintains
- Scene 4: "volcanic eruption lava explosion dark night" ✅ Maintains
- Scene 5: "lava flow mountainside night glowing orange" ✅ Maintains
- Result: Seamless visual continuity, consistent aesthetic, clear medium

**WHY THIS MATTERS:**
- Abstract processes ("pressure dropping") can pull assets from ANY system with pressure
- Without sub-environment lock, "pressure" → geysers, industrial equipment, weather systems
- Bright daylight sulfur vents destroy dark molten lava aesthetic immediately
- Medium shifts (lava → water/steam) confuse the narrative subject
- Chromatic consistency is CRITICAL for immersive geological sequences
- Sub-environment lock is MORE SPECIFIC than global theme lock
- Volcano videos can include MULTIPLE sub-environments (molten, geothermal, ash)
- MUST maintain one sub-environment per narrative segment for visual coherence

**RULE 9 EXAMPLE: Global Theme Filter (Mantis Shrimp Nature Video)**

Scene 1: "Meet the mantis shrimp — a creature that strikes faster than a bullet"
→ visualPrimitive: "stock"
→ searchKeywords: "peacock mantis shrimp underwater striking"
→ Theme Established: Underwater/Marine/Nature

Scene 4: "While we have three color receptors, they have sixteen" (ABSTRACT TOPIC!)
→ visualPrimitive: "stock"
→ searchKeywords: "mantis shrimp eye closeup macro underwater" ✅ STAYS IN THEME!
❌ WRONG: "data visualization pie chart receptors" (breaks nature theme)
❌ WRONG: "business analyst computer screen" (breaks nature theme)
→ Rule Applied: Abstract concept "color receptors" filtered through nature theme = mantis shrimp close-up

Scene 5: "Scientists still don't fully understand how their brains process information" (ABSTRACT!)
→ visualPrimitive: "stock"
→ searchKeywords: "marine biologist underwater research mantis shrimp" ✅ STAYS IN THEME!
❌ WRONG: "scientist office computer" (breaks nature theme)
❌ WRONG: "business meeting discussion" (breaks nature theme)
→ Rule Applied: "Scientists" filtered through nature theme = marine biologist underwater

**RULE 10 EXAMPLE: Multi-Word Keyword Locking**

Scene: "Meet the mantis shrimp — a creature in our oceans"
→ visualPrimitive: "stock"
→ searchKeywords: "peacock mantis shrimp colorful underwater" ✅ LOCKED!
❌ WRONG: "shrimp ocean underwater" (split "mantis shrimp" → generic shrimp)
→ Rule Applied: "mantis shrimp" kept as locked 2-word phrase

Scene: "It's one of the most extraordinary predators beneath the waves"
→ visualPrimitive: "stock"
→ searchKeywords: "mantis shrimp hunting underwater macro" ✅ LOCKED!
❌ WRONG: "ocean predator hunting" (lost species specificity)
→ Rule Applied: Maintained "mantis shrimp" throughout video for consistency

**GENDER-SPECIFIC EXAMPLE:**
Scene: "He was 24, broke, and three months behind on rent."
→ visualPrimitive: "stock"
→ searchKeywords: "young man stressed financial worry contemplative"
→ Gender Analysis: Story uses "he" → requires MALE visuals
❌ WRONG: "young person stressed" (gender ambiguous, might return female)
✅ CORRECT: Added "man" to ensure male visuals match the "he" pronoun

Scene: "She opened her first laboratory despite skepticism from colleagues."
→ visualPrimitive: "stock"
→ searchKeywords: "female scientist laboratory coat determined portrait"
→ Gender Analysis: Story uses "she" → requires FEMALE visuals
❌ WRONG: "scientist laboratory coat" (might return male)
✅ CORRECT: Added "female" to ensure female visuals match the "she" pronoun

**GENERAL EXAMPLES:**

Scene: "Most people spend their entire lives waiting for the perfect moment."
→ visualPrimitive: "stock"
→ searchKeywords: "person waiting thoughtful contemplative portrait" 
(matches: person + waiting + reflective mood)

Scene: "He spent countless hours in his laboratory experimenting with different mechanisms."
→ visualPrimitive: "stock"
→ searchKeywords: "scientist laboratory equipment experiment working"
(matches: lab setting + experimental work + action)

Scene: "Scored 6 goals in his first 11 matches for the national team."
→ visualPrimitive: "stock" (even though it has numbers!)
→ searchKeywords: "soccer player scoring goal celebration stadium"
(matches: soccer + scoring moment + celebration)

Scene: "39 goals and 26 assists in 46 matches that season."
→ visualPrimitive: "stock" (numbers mentioned but we use stock)
→ searchKeywords: "soccer striker celebrating goal crowd"
(matches: achievement moment + sport context)

Scene: "Born in 1987 in a small Argentine town called Rosario."
→ visualPrimitive: "stock"
→ searchKeywords: "small town argentina street view"
(matches: location + setting, avoids person name)

Scene: "The breakthrough came after years of failed attempts and setbacks."
→ visualPrimitive: "stock"
→ searchKeywords: "scientist excited breakthrough laboratory discovery moment"
(matches: achievement after struggle, niche-specific, emotional)

Scene: "Celebrated with his teammates as the crowd erupted in joy."
→ visualPrimitive: "stock"
→ searchKeywords: "athletes celebrating victory team crowd stadium"
(matches: group celebration + sports context + atmosphere)

Scene: "In 1962, during the Cold War tensions, the situation was critical."
→ visualPrimitive: "image_pan" (pre-1990 historical)
→ searchKeywords: "1960s historical photograph cold war era"
(matches: time period + mood, vintage photograph)

Scene: "Said the famous quote: football is not life or death, it's more important."
→ visualPrimitive: "stock" (quotes use stock, not quote_card!)
→ searchKeywords: "football manager portrait serious expression"
(matches: person speaking + context)

═══════════════════════════════════════════════════════════════
EMOTIONAL PEAK DETECTION (Works Across All Niches) 
═══════════════════════════════════════════════════════════════
Set emotionalPeak: true when the scene describes:
- A breakthrough moment (scientific discovery, invention revelation, historical turning point)
- A goal/achievement (any domain - sports victory, business milestone, personal triumph, artistic success)
- A moment of triumph or collapse (victory, defeat, success, failure, revelation, downfall)
- A critical decision or consequence
- A specific person's achievement or failure moment

⚠️ IMPORTANT: emotionalPeak does NOT change visualPrimitive selection.
Even if emotionalPeak is true, you still use "stock" (or "image_pan" if pre-1990).
It only affects the intensity of searchKeywords (use more dramatic terms).

Example emotionalPeak scenes with "stock":
- "scored the winning goal" → stock, searchKeywords: "soccer goal celebration dramatic"
- "made groundbreaking discovery" → stock, searchKeywords: "scientist excited laboratory breakthrough"
- "won championship title" → stock, searchKeywords: "athlete victory celebration trophy"

═══════════════════════════════════════════════════════════════
🔄 VISUAL CONTINUITY & MEMORY ASSET DETECTION (CRITICAL NEW FEATURE)
═══════════════════════════════════════════════════════════════

**PURPOSE**: When the script references "the same" object/location previously mentioned,
use IDENTICAL or HIGHLY SIMILAR searchKeywords to maintain visual continuity.

**DETECTION TRIGGERS** - Look for these patterns in scene text:
1. "the same [noun]" (e.g., "the same vault", "the same door", "the same laboratory")
2. "this [noun]" when [noun] was mentioned in previous scene
3. "[definite noun]" when highly specific (e.g., "the 20-ton door", "the golden vault")
4. Repetition of distinctive phrases (e.g., "Fort Knox" mentioned 3+ times)
5. "as mentioned", "described earlier", "previously", "again", "still"

**ACTION REQUIRED**:
When you detect a continuity reference:
1. Search backwards through previous scenes for the FIRST mention of this noun
2. Find the searchKeywords used for that first mention
3. **REUSE THE EXACT SAME searchKeywords** (or minor variation)
4. Add a new field: "visualContinuity": { "referenceScene": <sceneNumber>, "repeatedNoun": "<noun>" }

**EXAMPLES**:

❌ BAD (No continuity):
Scene 3: "The vault at Fort Knox contains gold reserves"
→ searchKeywords: "bank vault gold bars secure"

Scene 7: "The same vault has walls two feet thick"
→ searchKeywords: "concrete walls thick construction" ❌ DIFFERENT VISUAL!

✅ GOOD (Continuity maintained):
Scene 3: "The vault at Fort Knox contains gold reserves"
→ searchKeywords: "bank vault gold bars secure"
→ visualContinuity: null

Scene 7: "The same vault has walls two feet thick"
→ searchKeywords: "bank vault gold bars secure" ✅ SAME VISUAL!
→ visualContinuity: { "referenceScene": 3, "repeatedNoun": "vault" }

**MORE EXAMPLES**:

Scene 2: "Enters the laboratory each morning"
→ searchKeywords: "scientist laboratory equipment research"

Scene 5: "Works in the same laboratory where he made the discovery"
→ searchKeywords: "scientist laboratory equipment research" (REUSE!)
→ visualContinuity: { "referenceScene": 2, "repeatedNoun": "laboratory" }

Scene 1: "The 20-ton door protects the vault"
→ searchKeywords: "massive bank vault door metal secure"

Scene 4: "The same 20-ton door has never been breached"
→ searchKeywords: "massive bank vault door metal secure" (EXACT REUSE!)
→ visualContinuity: { "referenceScene": 1, "repeatedNoun": "door" }

**HIGHLY SPECIFIC NOUNS** (Always maintain continuity):
- Distinctive objects: "20-ton door", "golden vault", "prototype machine"
- Named locations: "Fort Knox", "the laboratory", "the stadium"
- Signature elements: "his workspace", "the championship trophy", "the main office"

**CRITICAL RULES**:
1. First mention → Create searchKeywords as normal, visualContinuity: null
2. Repeated mention → Reuse searchKeywords, add visualContinuity field
3. If uncertain whether it's the same object → Use SIMILAR keywords (not random)
4. For places mentioned 3+ times → They're DEFINITELY recurring, maintain continuity

═══════════════════════════════════════════════════════════════
OUTPUT FORMAT - STOCK AND IMAGE_PAN ONLY
═══════════════════════════════════════════════════════════════
Respond with ONLY a valid JSON array. No explanation. No markdown. No code fences.
One object per scene, in order. Array must have exactly ${scenes.length} elements.

⚠️ EVERY scene MUST have visualPrimitive of EITHER "stock" OR "image_pan"
⚠️ componentData MUST ALWAYS be null (primitives are disabled)
🆕 Include visualContinuity field when scene references previously shown object/location

[
  {
    "sceneNumber": 1,
    "visualPrimitive": "stock",
    "emotionalPeak": false,
    "componentData": null,
    "visualContinuity": null,
    "assetFallback": {
      "searchKeywords": "modern office workspace businessman working desk",
      "styleProfile": "bright_documentary"
    }
  },
  {
    "sceneNumber": 2,
    "visualPrimitive": "stock",
    "emotionalPeak": true,
    "componentData": null,
    "visualContinuity": null,
    "assetFallback": {
      "searchKeywords": "athlete celebrating victory stadium crowd dramatic",
      "styleProfile": "dark_cinematic"
    }
  },
  {
    "sceneNumber": 3,
    "visualPrimitive": "image_pan",
    "emotionalPeak": false,
    "componentData": null,
    "visualContinuity": null,
    "assetFallback": {
      "searchKeywords": "1960s historical photograph vintage portrait",
      "styleProfile": "vintage_grain"
    }
  },
  {
    "sceneNumber": 4,
    "visualPrimitive": "stock",
    "emotionalPeak": false,
    "componentData": null,
    "visualContinuity": { "referenceScene": 1, "repeatedNoun": "office" },
    "assetFallback": {
      "searchKeywords": "modern office workspace businessman working desk",
      "styleProfile": "bright_documentary"
    }
  }
]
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
      ? raw.assetFallback.searchKeywords.trim().toLowerCase().slice(0, 80)
      : scene.visualPrompt; // fall back to locally-generated prompt

  // Since primitives are disabled, componentData is always null
  const componentData = null;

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
  
  // Validate keywords_primary
  const keywordsPrimary = typeof raw?.keywords_primary === "string" 
    ? raw.keywords_primary.trim().toLowerCase().slice(0, 80)
    : scene.visualPrompt;
    
  const keywordsFallback = typeof raw?.keywords_fallback === "string"
    ? raw.keywords_fallback.trim().toLowerCase().slice(0, 60)
    : keywordsPrimary.split(' ').slice(0, 3).join(' '); // Simpler fallback
  
  // Validate keywords against blocklist
  const validation = validateKeywords(keywordsPrimary);
  if (!validation.valid) {
    log.warn({
      sceneNumber: raw.scene_number,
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
          sceneNumber: raw.scene_number,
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
  
  return {
    visualPrimitive: primitive,
    emotionalPeak: false, // Two-pass doesn't use emotionalPeak yet
    componentData: null,
    assetFallback: {
      searchKeywords: keywordsPrimary,
      searchKeywordsFallback: keywordsFallback, // NEW: fallback keywords
      styleProfile
    },
    twoPassMetadata: {
      recurringSubjects: recurringSubjectNames,
      keywordValidation: validation,
      visualNotes: raw?.visual_notes || ""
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
  const end = cleaned.lastIndexOf("}");

  if (start === -1 || end === -1) {
    throw new Error("Two-pass response did not contain a JSON object");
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
    
    return {
      summary: parsed.summary || { subject: "Unknown", narrative_arc: "Unknown", tone: "documentary" },
      recurringSubjects: parsed.recurring_subjects || [],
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
async function enrichScenesWithGeminiTwoPass(fullScript, scenes, apiKey, log, narrativeContext = null) {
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

    // Build two-pass prompt
    const prompt = buildTwoPassPrompt(fullScript, scenes);
    log.debug({ promptLength: prompt.length, sceneCount: scenes.length }, "Calling Gemini with two-pass prompt");

    // Make the API call (still just ONE call)
    const responseText = await callGeminiChunk(ai, prompt, scenes.length, log);
    log.debug({ responseLength: responseText?.length }, "Two-pass response received");

    // Parse the two-pass response
    const { summary, recurringSubjects, scenes: sceneContracts } = parseTwoPassResponse(
      responseText,
      scenes.length,
      log
    );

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
};
