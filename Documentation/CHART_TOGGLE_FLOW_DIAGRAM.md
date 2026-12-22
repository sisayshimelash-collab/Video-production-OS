# Chart Toggle Implementation - Complete Flow Diagram

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                        USER INTERFACE                                │
│                                                                      │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │ Dashboard > Create Tab > JobForm                            │  │
│  │                                                              │  │
│  │ [Script Input Textarea]                                     │  │
│  │                                                              │  │
│  │ [Niche Selector] ─────────────────────────────────────────  │  │
│  │                                                              │  │
│  │ PRODUCTION SETTINGS:                                        │  │
│  │  • Video Mode        [Documentary ▼]                       │  │
│  │  • TTS Provider      [Edge-TTS ▼]                          │  │
│  │  • Voice Model       [Brian ▼]                             │  │
│  │  • Wikimedia Commons [Toggle: ON]                          │  │
│  │  • Quote Cards       [Toggle: OFF]                         │  │
│  │  • Data Charts       [Toggle: ⭐ NEW ⭐] ← useDataCharts   │  │
│  │                                                              │  │
│  │ [Generate Video Button]                                     │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────┐
│                    FORM STATE MANAGEMENT                             │
│                                                                      │
│  JobForm.jsx:                                                       │
│  • useState(useDataCharts = true)                                  │
│  • onClick={() => setUseDataCharts(!useDataCharts)}               │
│  • Passes { ..., useDataCharts, ... } to onSubmit()               │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────┐
│                    REACT HOOK (useJob.js)                            │
│                                                                      │
│  startJob({ script, videoMode, useDataCharts, ... })              │
│  ↓                                                                   │
│  api.post('/jobs', {                                               │
│    script,                                                          │
│    videoMode,                                                       │
│    useWikimedia,                                                    │
│    allowQuoteCards,                                                 │
│    useDataCharts,    ← ⭐ NEW PARAMETER                            │
│    ...                                                              │
│  })                                                                 │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
                              ↓ HTTP POST
┌─────────────────────────────────────────────────────────────────────┐
│                  BACKEND API (jobs.routes.js)                        │
│                                                                      │
│  POST /api/jobs                                                    │
│  ↓                                                                   │
│  Extract: { useDataCharts } from req.body                         │
│  ↓                                                                   │
│  Validate: typeof useDataCharts === 'boolean'                     │
│  ↓                                                                   │
│  Default: useDataCharts = useDataCharts || true                   │
│  ↓                                                                   │
│  Pass to: jobManager.createJob(..., useDataCharts, ...)           │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────┐
│                JOB MANAGER (job.manager.js)                          │
│                                                                      │
│  createJob(...params, useDataCharts = true, ...)                 │
│  ↓                                                                   │
│  const job = {                                                     │
│    ...otherFields,                                                 │
│    useDataCharts,  ← ⭐ STORED IN JOB STATE                       │
│    ...otherFields                                                  │
│  }                                                                  │
│  ↓                                                                   │
│  persistJob(job)  ← Written to disk                               │
│  ↓                                                                   │
│  logger.info({ useDataCharts: true/false }, 'Job created')        │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────┐
│                  PIPELINE ORCHESTRATION                              │
│                         (pipeline.js)                                │
│                                                                      │
│  runPipeline(jobId)                                                │
│  ↓                                                                   │
│  Stage 1: PARSING       ─ ─ ─ ─ (unchanged)                      │
│  Stage 2: GENERATING_VOICE  (unchanged)                           │
│  Stage 3: FETCHING_ASSETS   ↓ ⭐ NEW DECISION POINT               │
│                                                                      │
│  ┌────────────────────────────────────────────────────────────┐   │
│  │ if (initialJob.useDataCharts !== false) {                  │   │
│  │   // PHASE 1: Chart Generation (NEW)                      │   │
│  │   for each scene where assetSource='chart':               │   │
│  │     chartBuffer = generateChart(scene.chartConfig)        │   │
│  │     if (chartBuffer) {                                    │   │
│  │       scene.assets = [{ type: 'image', ... }]             │   │
│  │     } else {                                              │   │
│  │       scene.assetSource = 'stock'  // Fallback           │   │
│  │     }                                                      │   │
│  │ } else {                                                  │   │
│  │   // Charts disabled - skip generation                   │   │
│  │   log.info('Skipping chart generation phase')            │   │
│  │   for each scene where assetSource='chart':              │   │
│  │     scene.assetSource = 'stock'                          │   │
│  │ }                                                          │   │
│  └────────────────────────────────────────────────────────────┘   │
│  ↓                                                                   │
│  // PHASE 2: Stock Assets (existing)                              │
│  for scenes needing stock images:                                 │
│    fetchAllSceneAssets(...)                                       │
│  ↓                                                                   │
│  Stage 4: RENDERING ─ ─ ─ ─ (unchanged)                          │
│  Stage 5: COMPLETE                                                 │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────┐
│                      ASSET GENERATION                                │
│                                                                      │
│  SCENARIO 1: useDataCharts = true (DEFAULT)                        │
│  ─────────────────────────────────────────────                     │
│  Scene with statistics → Chart detected → QuickChart API          │
│  ↓                                                                   │
│  ┌─ Chart Generated? ──────────────────────────────────────────┐   │
│  │ YES → Use PNG image                                        │   │
│  │ NO  → Fall back to stock search keywords                  │   │
│  └──────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  SCENARIO 2: useDataCharts = false (DISABLED)                      │
│  ──────────────────────────────────────────────                    │
│  Scene with statistics → Skip chart detection → Stock search      │
│  ↓                                                                   │
│  Use generic stock keywords → Pexels/Pixabay/Wikimedia           │
│  ↓                                                                   │
│  Standard image asset                                              │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────┐
│                        VIDEO RENDERING                               │
│                                                                      │
│  Scene 1: [Chart PNG] or [Stock Image]                            │
│  Scene 2: [Chart PNG] or [Stock Image]                            │
│  ...                                                                │
│  ↓                                                                   │
│  Render to video frames                                            │
│  Mux with audio                                                    │
│  ↓                                                                   │
│  Final Video Output (MP4)                                          │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Data Flow Detailed

### Request Payload Evolution

```
Frontend Form:
{
  script: "Bitcoin surpassed...",
  videoMode: "documentary",
  useWikimedia: true,
  allowQuoteCards: false,
  useDataCharts: true,          ← ⭐ NEW
  nicheId: 2                    (Decision Principles)
}
       ↓ HTTP POST /api/jobs
Backend Route:
{
  script: "Bitcoin surpassed...",
  videoMode: "documentary",
  useWikimedia: true,
  allowQuoteCards: false,
  useDataCharts: true,          ← Extracted
  nicheId: 2
}
       ↓ jobManager.createJob()
Job Object in Memory:
{
  id: "job-abc123",
  status: "CREATED",
  script: "Bitcoin surpassed...",
  videoMode: "documentary",
  useWikimedia: true,
  allowQuoteCards: false,
  useDataCharts: true,          ← ⭐ STORED
  nicheId: 2,
  scenes: [],
  ...
}
       ↓ persistJob()
Job JSON File:
{
  "id": "job-abc123",
  "status": "CREATED",
  "script": "Bitcoin surpassed...",
  "videoMode": "documentary",
  "useWikimedia": true,
  "allowQuoteCards": false,
  "useDataCharts": true,        ← ⭐ PERSISTED
  "nicheId": 2,
  "scenes": [],
  ...
}
       ↓ runPipeline()
Pipeline reads from job state:
if (initialJob.useDataCharts !== false) {
  // Generate charts
} else {
  // Skip charts
}
```

---

## Decision Tree in Pipeline

```
FETCHING_ASSETS Stage Entry
        ↓
    Is assetSource = 'stock'?
        ↓
    ┌───────────────────────────┐
    │ NO: Skip to AI/Custom    │
    └─────────────┬─────────────┘
                  ↓ YES
        ┌─────────────────────────────────────┐
        │ Is useDataCharts !== false?         │
        └─────────────┬───────────────────────┘
                ┌─────────────────────────────┐
        YES ────│  For each scene:             │
                │  Has assetSource='chart'?   │
                │  Has chartConfig?           │
                └────────────┬────────────────┘
                      ┌──────────────────────────────┐
                      │ Try to generateChart()       │
                      └──────┬───────────────────────┘
                         ┌───────────────┬───────────────┐
                    Success           Failure
                         ↓                 ↓
                  Use PNG image      Set assetSource
                  in scene.assets    to 'stock'
                         ↓                 ↓
                         └──────────┬──────┘
                                    ↓
                         Continue to Phase 2
                         (Stock Asset Fetch)
        ┌──────────────────────────────────┐
        │ NO: Skip chart generation         │
        │     Convert chart scenes          │
        │     to assetSource='stock'        │
        └─────────────┬────────────────────┘
                      ↓
                Proceed to Phase 2
                (Stock Asset Fetch)
                      ↓
        Phase 2: Fetch stock images
        for any scene needing assets
                      ↓
        Render video with available
        assets (charts or stock)
```

---

## State Transitions

```
User enables/disables toggle
            ↓
JobForm state updated
            ↓
Submit button clicked
            ↓
useDataCharts sent to API
            ↓
Backend validates (true/false)
            ↓
Job created with flag
            ↓
Pipeline reads flag
            ↓
Decision: Generate charts or skip
            ↓
Video rendered accordingly
            ↓
COMPLETE ✓
```

---

## Logging Trail

```
Frontend (Browser Console):
  [useJob] Submitting job with useDataCharts: true/false

Backend (Server Logs):
  [jobs.routes] Creating job with resolved useDataCharts: true/false
  [job.manager] Job created with useDataCharts: true/false
  [pipeline] FETCHING_ASSETS stage
  [pipeline] "Data charts disabled by user" (if false)
  [pipeline] "📊 Chart generation complete: X success, Y fallback" (if true)

Success Case:
  ✅ Chart generation: PHASE 1 → PHASE 2 → RENDERING → COMPLETE

Failure Case:
  ⚠️ Chart failed → Fallback to stock → PHASE 2 → RENDERING → COMPLETE
```

---

## Impact Matrix

| Scenario | Charts Enabled | Charts Disabled |
|----------|---|---|
| Decision Principles + Stats | 📊 Charts generated | 📷 Stock images |
| Decision Principles + No Stats | 📷 Stock images | 📷 Stock images |
| Documentary (No chart support) | 📷 Stock images | 📷 Stock images |
| All other niches | 📷 Stock images | 📷 Stock images |
| Chart API fails | 📷 Stock fallback | 📷 Stock images |
| No images found | 🎨 Quote cards or black | 🎨 Quote cards or black |

---

## Code Touchpoints

```
Frontend:
  JobForm.jsx ─────────► useDataCharts state
                       │
                       ├─► Toggle UI
                       │
                       └─► submit handler

  useJob.js ──────────► startJob() parameter
                       │
                       └─► api.post() payload

Backend API:
  jobs.routes.js ─────► POST /api/jobs
                       │
                       ├─► Extract useDataCharts
                       │
                       ├─► Validate
                       │
                       └─► Pass to jobManager

  job.manager.js ─────► createJob() parameter
                       │
                       ├─► Store in job object
                       │
                       └─► Log for debugging

  pipeline.js ────────► runPipeline()
                       │
                       ├─► FETCHING_ASSETS stage
                       │
                       ├─► Check initialJob.useDataCharts
                       │
                       ├─► Chart generation logic
                       │
                       └─► Conditional branch
```

---

## Complete Integration Points

```
┌──────────────────────────────────────────────────────────────┐
│ FRONTEND                                                     │
│ ┌────────────────────────────────────────────────────────┐  │
│ │ JobForm                                                │  │
│ │ • State: useDataCharts                                 │  │
│ │ • UI: Toggle switch                                   │  │
│ │ • Output: { useDataCharts: boolean }                  │  │
│ └──────────────────────────────────────────────────────┘  │
│          ↓ handleSubmit() → onSubmit(jobData)              │
│ ┌────────────────────────────────────────────────────────┐  │
│ │ Dashboard                                              │  │
│ │ • calls: useJob().startJob(jobData)                   │  │
│ └──────────────────────────────────────────────────────┘  │
│          ↓ startJob() → api.post('/jobs', jobData)         │
└──────────────────────────────────────────────────────────────┘
                       ↓
┌──────────────────────────────────────────────────────────────┐
│ BACKEND API                                                  │
│ ┌────────────────────────────────────────────────────────┐  │
│ │ POST /api/jobs                                         │  │
│ │ • Extract: useDataCharts                              │  │
│ │ • Validate: typeof === 'boolean'                      │  │
│ │ • Default: true                                       │  │
│ │ • Pass: jobManager.createJob(..., useDataCharts)     │  │
│ └──────────────────────────────────────────────────────┘  │
│          ↓                                                  │
│ ┌────────────────────────────────────────────────────────┐  │
│ │ Job Manager                                            │  │
│ │ • Store: job.useDataCharts = useDataCharts           │  │
│ │ • Persist: persistJob(job)                            │  │
│ │ • Return: Job object                                  │  │
│ │ • Trigger: runPipeline(jobId)                         │  │
│ └──────────────────────────────────────────────────────┘  │
│          ↓                                                  │
│ ┌────────────────────────────────────────────────────────┐  │
│ │ Pipeline                                               │  │
│ │ • Read: initialJob = jobManager.getJob(jobId)         │  │
│ │ • Check: initialJob.useDataCharts !== false           │  │
│ │ • Branch: Generate charts OR skip charts              │  │
│ │ • Continue: Standard asset fetching                   │  │
│ │ • Output: Video with/without charts                   │  │
│ └──────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

---

## Summary

The chart toggle feature flows seamlessly from frontend UI through API validation, job persistence, and pipeline decision logic, providing users with fine-grained control while maintaining backward compatibility and graceful degradation.

✅ **Implementation complete and integrated.**
