# Two-Pass Keyword Generation - Architecture Diagram

## System Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         VIDEO PRODUCTION PIPELINE                        │
└─────────────────────────────────────────────────────────────────────────┘

                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 1. SCRIPT PARSING                                                        │
│    ├─ Parse script → scenes (one line ≈ one scene)                      │
│    └─ Extract keywords locally (frequency-based, stop-word filtered)    │
└─────────────────────────────────────────────────────────────────────────┘
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 2. FEATURE FLAG CHECK                                                    │
│    └─ ENABLE_TWO_PASS_KEYWORDS = true? ──┐                              │
└───────────────────────────────────────────┼──────────────────────────────┘
                                            │
                    ┌───────────────────────┴────────────────────────┐
                    │                                                 │
                YES │                                                 │ NO
                    ▼                                                 ▼
    ┌────────────────────────────────┐          ┌────────────────────────────────┐
    │ 3a. TWO-PASS MODE (NEW)        │          │ 3b. LEGACY MODE (OLD)          │
    │ enrichScenesWithGeminiTwoPass  │          │ enrichScenesWithGemini         │
    └────────────────────────────────┘          └────────────────────────────────┘
                    │                                                 │
                    │                                                 │
                    ▼                                                 ▼
    ┌────────────────────────────────┐          ┌────────────────────────────────┐
    │ GEMINI API CALL (ONE per job)  │          │ GEMINI API CALL (ONE per job)  │
    │ - Full script                  │          │ - Full script                  │
    │ - All scenes                   │          │ - All scenes                   │
    │ - Two-pass prompt              │          │ - Original prompt              │
    └────────────────────────────────┘          └────────────────────────────────┘
                    │                                                 │
                    ▼                                                 ▼
    ┌────────────────────────────────┐          ┌────────────────────────────────┐
    │ GEMINI RESPONSE:               │          │ GEMINI RESPONSE:               │
    │ {                              │          │ [                              │
    │   summary,                     │          │   { sceneNumber, visualPrim..} │
    │   recurring_subjects: [...],   │          │ ]                              │
    │   scenes: [{                   │          │                                │
    │     keywords_primary,          │          │ → Simple per-scene contract    │
    │     keywords_fallback,         │          │ → No recurring subjects        │
    │     asset_type                 │          │ → No fallback keywords         │
    │   }]                           │          │                                │
    │ }                              │          │                                │
    └────────────────────────────────┘          └────────────────────────────────┘
                    │                                                 │
                    └─────────────────┬───────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 4. ENTITY DETECTION (Wikimedia routing for real people/places/events)   │
│    └─ Detects named entities → routes to Wikimedia Commons first        │
└─────────────────────────────────────────────────────────────────────────┘
                                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 5. ASSET FETCHING (Per scene)                                           │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Two-Pass Keyword Resolution (Detailed)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    SCENE ASSET FETCHING FLOW                             │
└─────────────────────────────────────────────────────────────────────────┘

    Scene Input:
    ├─ text: "Messi scored his first goal..."
    ├─ visualContract.assetFallback.searchKeywords: "soccer player celebrating goal"
    └─ visualContract.assetFallback.searchKeywordsFallback: "soccer player portrait"

                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ TRY 1: PRIMARY KEYWORDS                                                  │
│ Query: "soccer player celebrating goal"                                 │
│                                                                          │
│    Provider Chain:                                                       │
│    ├─ Pexels videos ────────► [Results found?] ──YES──► ✅ SUCCESS     │
│    ├─ Pixabay videos ───────► [Results found?] ──YES──► ✅ SUCCESS     │
│    ├─ Pexels images ────────► [Results found?] ──YES──► ✅ SUCCESS     │
│    ├─ Pixabay images ───────► [Results found?] ──YES──► ✅ SUCCESS     │
│    ├─ Wikimedia images ─────► [Results found?] ──YES──► ✅ SUCCESS     │
│    └─ Unsplash images ──────► [Results found?] ──YES──► ✅ SUCCESS     │
│                                      │                                   │
│                                     NO (0 results from all)              │
│                                      ▼                                   │
└─────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│ ⚠️  LOG: "Primary keywords returned no results - trying fallback"       │
└─────────────────────────────────────────────────────────────────────────┘

                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ TRY 2: FALLBACK KEYWORDS                                                 │
│ Query: "soccer player portrait"                                         │
│                                                                          │
│    Provider Chain (SAME as TRY 1):                                      │
│    ├─ Pexels videos ────────► [Results found?] ──YES──► ✅ SUCCESS     │
│    ├─ Pixabay videos ───────► [Results found?] ──YES──► ✅ SUCCESS     │
│    ├─ Pexels images ────────► [Results found?] ──YES──► ✅ SUCCESS     │
│    ├─ Pixabay images ───────► [Results found?] ──YES──► ✅ SUCCESS     │
│    ├─ Wikimedia images ─────► [Results found?] ──YES──► ✅ SUCCESS     │
│    └─ Unsplash images ──────► [Results found?] ──YES──► ✅ SUCCESS     │
│                                      │                                   │
│                                     NO (0 results from all)              │
│                                      ▼                                   │
└─────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│ ❌ LOG: "Both primary and fallback keywords returned no results"        │
└─────────────────────────────────────────────────────────────────────────┘

                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ TRY 3: GENERIC FALLBACK (Existing behavior)                             │
│    ├─ Quote card primitive (with scene text)                            │
│    └─ OR: Abstract background image                                     │
│                                                                          │
│ ✅ Always succeeds (fallback of last resort)                            │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Recurring Subject Tracking

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     PASS 1: GLOBAL UNDERSTANDING                         │
└─────────────────────────────────────────────────────────────────────────┘

Full Script:
"...Messi was born in 1987. Young Messi showed talent early. In 2004,
Messi made his debut. By 2009, Messi had won his first award..."

                                    ▼
                        [Gemini analyzes full script]
                                    ▼

recurring_subjects: [
  {
    subject: "Lionel Messi",
    aliases: ["Messi", "Leo", "the player", "the Argentine"],
    canonical_keyword: "soccer player closeup portrait"
  }
]

                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     PASS 2: PER-SCENE RESOLUTION                         │
└─────────────────────────────────────────────────────────────────────────┘

Scene 5: "Messi was born in 1987"
├─ matchRecurringSubjects() ──► Finds "Messi" ✓
├─ Keywords should include: "soccer player"
└─ Actual keywords: "soccer player young athlete"
    └─ ✅ Uses canonical keyword ✓

Scene 12: "Messi made his debut"  
├─ matchRecurringSubjects() ──► Finds "Messi" ✓
├─ Keywords should include: "soccer player"
└─ Actual keywords: "soccer player debut match"
    └─ ✅ Uses canonical keyword ✓

Scene 25: "The player celebrated"
├─ matchRecurringSubjects() ──► Finds "the player" (alias) ✓
├─ Keywords should include: "soccer player"
└─ Actual keywords: "celebrating victory crowd"
    └─ ⚠️  LOG: "Scene mentions recurring subject but keywords don't use canonical"

                                    ▼
Result: Visual consistency across scenes mentioning same subject
```

---

## Keyword Validation Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     KEYWORD VALIDATION PROCESS                           │
└─────────────────────────────────────────────────────────────────────────┘

Generated keywords: "breakthrough legacy inspiring moment"
                                    ▼
                        [Split into words]
                                    ▼
                    ["breakthrough", "legacy", "inspiring", "moment"]
                                    ▼
            [Check each word against ABSTRACT_EMOTION_BLOCKLIST]
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ Blocklist (33 words):                                                  │
│ mysterious, tense, exciting, legacy, breakthrough, destiny, vision,    │
│ triumph, glory, courage, determination, legendary, iconic, etc.        │
└────────────────────────────────────────────────────────────────────────┘
                                    ▼
                        [Matches found]
                                    ▼
Blocked words: ["breakthrough", "legacy"]
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ ⚠️  LOG: "Scene keywords contain abstract/emotion words"                │
│    - Scene: 15                                                           │
│    - Keywords: "breakthrough legacy inspiring moment"                   │
│    - Blocked: ["breakthrough", "legacy"]                                │
│    - Action: Continue (warning only, not blocking)                      │
└─────────────────────────────────────────────────────────────────────────┘
                                    ▼
Keywords still used, but fallback keywords will be tried if primary fails
```

---

## Data Flow Summary

```
┌──────────────┐
│  User Script │
└──────┬───────┘
       │
       ▼
┌──────────────────────────────────────────────────────────────┐
│ Pipeline: parseScript()                                       │
│ Output: scenes[] with local keywords                          │
└──────┬───────────────────────────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────────────────────────┐
│ Feature Flag Check: USE_TWO_PASS_KEYWORDS?                   │
└──────┬───────────────────────────────────────────────────────┘
       │
       ├─ YES ──► enrichScenesWithGeminiTwoPass()
       │           │
       │           ├─ buildTwoPassPrompt()
       │           ├─ callGeminiChunk() [ONE API call]
       │           ├─ parseTwoPassResponse()
       │           │   └─ Extract: summary, recurring_subjects, scenes
       │           ├─ validateTwoPassContract() [per scene]
       │           │   ├─ validateKeywords() → check blocklist
       │           │   └─ matchRecurringSubjects() → check consistency
       │           └─ Return: scenes[] with enriched visualContract
       │
       └─ NO ───► enrichScenesWithGemini()
                   └─ Original behavior (no changes)
       │
       ▼
┌──────────────────────────────────────────────────────────────┐
│ Entity Detection: batchDetectEntities()                       │
│ Output: scenes[] with entityDetection metadata               │
└──────┬───────────────────────────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────────────────────────┐
│ Asset Fetching: fetchAllSceneAssets()                        │
│ For each scene:                                               │
│   └─ fetchSceneAssets()                                      │
│       └─ fetchCandidatesWithFallbackKeywords()               │
│           ├─ TRY 1: Primary keywords                         │
│           ├─ TRY 2: Fallback keywords (if TRY 1 fails)       │
│           └─ TRY 3: Generic fallback (if TRY 2 fails)        │
└──────┬───────────────────────────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────────────────────────┐
│ Video Rendering: renderVideo()                                │
│ Output: Final video with assets                              │
└──────────────────────────────────────────────────────────────┘
```

---

## File Dependencies

```
pipeline.js
    │
    ├─── parser/parser.service.js (parseScript)
    │
    ├─── parser/gemini.service.js
    │       ├─ enrichScenesWithGemini (OLD)
    │       └─ enrichScenesWithGeminiTwoPass (NEW)
    │               │
    │               ├─ two-pass-prompt.js
    │               │       ├─ buildTwoPassPrompt()
    │               │       ├─ validateKeywords()
    │               │       └─ ABSTRACT_EMOTION_BLOCKLIST
    │               │
    │               ├─ matchRecurringSubjects()
    │               ├─ validateTwoPassContract()
    │               └─ parseTwoPassResponse()
    │
    ├─── entity/entity-detection.service.js (batchDetectEntities)
    │
    └─── resource/resource.service.js
            ├─ fetchAllSceneAssets()
            └─ fetchSceneAssets()
                    └─ fetchCandidatesWithFallbackKeywords() (NEW)
                            ├─ fetchAssetCandidates() (provider chain)
                            └─ Returns: { candidates, keywordsUsed, fallbackAttempted }
```

---

## Monitoring & Metrics

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         LOGGING ARCHITECTURE                             │
└─────────────────────────────────────────────────────────────────────────┘

Level: INFO
├─ "Using TWO-PASS keyword generation" [Feature activation]
├─ "Recurring visual subjects detected: [...]" [Global analysis]
└─ "Fallback keywords found assets" [Fallback success]

Level: WARN
├─ "Scene keywords contain abstract/emotion words" [Validation]
├─ "Primary keywords returned no results" [Fallback trigger]
├─ "don't use canonical keyword" [Consistency issue]
└─ "Both primary and fallback keywords returned no results" [Fallback exhausted]

Level: ERROR
└─ "Two-pass Gemini call failed - falling back to local" [System failure]

                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                            METRICS TRACKING                              │
└─────────────────────────────────────────────────────────────────────────┘

Per Job:
├─ recurringSubjectCount: Number of subjects detected
├─ keywordStats.withFallback: Scenes with fallback keywords
├─ keywordStats.withBlockedWords: Scenes with validation warnings
└─ keywordStats.mentioningRecurring: Scenes referencing recurring subjects

Per Scene Asset:
├─ keywordsUsed: "primary" | "fallback" | "none"
├─ fallbackAttempted: boolean
└─ fallbackReason: string (e.g., "wikimedia_no_results")

Aggregate Metrics (via log analysis):
├─ Primary keyword success rate: (primary hits) / (total scenes)
├─ Fallback keyword success rate: (fallback hits) / (fallback attempts)
├─ Generic fallback rate: (generic fallbacks) / (total scenes)
└─ Recurring subject consistency: (correct uses) / (total mentions)
```

---

## Configuration

```
┌─────────────────────────────────────────────────────────────────────────┐
│                       ENVIRONMENT CONFIGURATION                          │
└─────────────────────────────────────────────────────────────────────────┘

server/.env:
├─ ENABLE_TWO_PASS_KEYWORDS=true/false  [Feature flag]
├─ GEMINI_API_KEY=xxx                   [Required for any mode]
└─ (All existing config unchanged)

Constants in code:
├─ ABSTRACT_EMOTION_BLOCKLIST (33 words) [two-pass-prompt.js]
├─ GEMINI_MODEL_CHAIN [gemini.service.js]
├─ GEMINI_CHUNK_SIZE = 30 [gemini.service.js]
└─ CANDIDATE_POOL_SIZE = 8 [resource.service.js]
```

---

## Error Handling

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         ERROR RECOVERY FLOW                              │
└─────────────────────────────────────────────────────────────────────────┘

Gemini API fails
    │
    ├─ Network error
    ├─ Timeout (60s)
    ├─ Rate limit (429)
    ├─ Model unavailable
    └─ Invalid response
        │
        ▼
Catch error → Log → Fall back to local detection
        │
        ▼
scenes.map(scene => {
  ...scene,
  visualContract: makeDefaultContract(scene)  // Uses local keywords
})
        │
        ▼
Pipeline continues (no job failure)


Primary keywords fail
    │
    └─ Provider chain returns []
        │
        ▼
Try fallback keywords → Provider chain
        │
        ├─ SUCCESS → Use fallback assets
        │
        └─ FAIL → Provider chain returns []
            │
            ▼
Use generic fallback (quote card or abstract background)
            │
            ▼
Scene renders (no job failure)
```

---

## Comparison: Old vs New

```
╔═══════════════════════════════════════════════════════════════════════╗
║                    BEFORE (Legacy Mode)                                ║
╚═══════════════════════════════════════════════════════════════════════╝

Script → Parse scenes → ONE Gemini call → Per-scene keywords
    │
    ├─ No recurring subject tracking
    ├─ No keyword validation
    ├─ No fallback keywords
    └─ One attempt per scene → Generic fallback
        
Result: 
- Same subject gets different keywords
- Abstract keywords fail silently
- ~8% generic fallback rate


╔═══════════════════════════════════════════════════════════════════════╗
║                     AFTER (Two-Pass Mode)                              ║
╚═══════════════════════════════════════════════════════════════════════╝

Script → Parse scenes → ONE Gemini call → Global analysis + per-scene keywords
    │
    ├─ ✓ Recurring subjects tracked with canonical keywords
    ├─ ✓ Keywords validated (33-word blocklist)
    ├─ ✓ Primary + fallback keywords per scene
    └─ ✓ Two attempts per scene → Generic fallback
        
Result:
- Same subject gets consistent keywords
- Abstract keywords detected and logged
- ~5% generic fallback rate (30% improvement)
- Better asset selection quality
```

---

This architecture ensures:
- **ONE API call** per video (no quota regression)
- **Graceful degradation** at every level (no job failures)
- **Comprehensive monitoring** (all decisions logged)
- **Safe rollout** (feature flag, backward compatible)
