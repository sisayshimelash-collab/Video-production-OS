# Video Production OS - System Overview

## 🎯 **What It Does**

Video Production OS is an **automated AI-powered video generation system** that transforms plain text scripts into professional documentary-style videos. It handles the complete production pipeline from script to final video.

### **Core Capability**
Input: A plain text script (any topic: sports, history, science, technology, business, psychology, nature, etc.)
Output: A fully rendered MP4 video with:
- ✅ AI-generated voiceover narration (Microsoft Edge-TTS)
- ✅ **6 specialized video production modes** (Documentary, Short, Podcast, Slideshow, Explainer, Timeline)
- ✅ **Narrative intelligence** - analyzes script structure to inform visual decisions
- ✅ Contextually relevant visuals (stock footage or AI-generated graphics)
- ✅ Professional text overlays (statistics, quotes, timelines, comparisons)
- ✅ Smooth transitions and Ken Burns effects
- ✅ Background music synchronization
- ✅ **Multi-format output** - 16:9 landscape (1920×1080) or 9:16 vertical (1080×1920)

---

## 🏗️ **System Architecture**

### **High-Level Architecture**
```
┌─────────────────────────────────────────────────────────────────┐
│                         CLIENT (React SPA)                       │
│  • Job submission interface                                      │
│  • Real-time progress monitoring                                 │
│  • Video preview & download                                      │
└─────────────────────────────┬───────────────────────────────────┘
                              │ HTTP/REST API
┌─────────────────────────────▼───────────────────────────────────┐
│                    SERVER (Node.js + Express)                    │
│                                                                   │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │              JOB PIPELINE (Sequential Stages)            │   │
│  ├─────────────────────────────────────────────────────────┤   │
│  │ 1. PARSING      → Script analysis & scene breakdown      │   │
│  │ 1.5 NARRATIVE   → Analyze story arc & themes (NEW)       │   │
│  │ 2. ENTITY       → Named entity detection (Gemini AI)     │   │
│  │ 3. VOICE        → Text-to-speech (mode-adaptive pacing)  │   │
│  │ 4. ASSETS       → Visual resource fetching               │   │
│  │ 5. RENDERING    → FFmpeg (mode-driven resolution/FX)     │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                   │
└───────────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│  Gemini AI   │    │  Edge-TTS    │    │ Stock APIs   │
│  (Google)    │    │ (Microsoft)  │    │ (Multiple)   │
└──────────────┘    └──────────────┘    └──────────────┘
```

---

## 🔄 **Complete Workflow**

### **Step 1: Script Submission**
- User submits plain text script via web interface
- **User selects video mode** (Documentary, Short, Podcast, Slideshow, Explainer, Timeline)
- User selects voice model (Andrew, Brian, Christopher)
- System assigns unique job ID
- Initial state: `CREATED`

### **Step 2: PARSING Stage**
**Input:** Raw script text + selected video mode
**Process:**
1. Load video mode configuration (aspect ratio, pacing, rendering settings)
2. Split script into individual scenes (by periods/sentences)
3. Generate visual prompts for each scene using local heuristics
4. **[NEW] Analyze complete script narrative structure:**
   - Identify narrative arc phases (introduction → rising → climax → falling → resolution)
   - Extract main theme and sub-themes
   - Detect recurring entities (people, places, events)
   - Determine documentary tone and niche
   - Calculate emotional intensity per scene
   - Enrich each scene with narrative context metadata
5. Call **Gemini AI** (Google) for intelligent visual strategy:
   - Analyze each scene's content and emotional tone
   - **Uses narrative context to improve keyword quality**
   - Decide visual primitive type (stock video, stat card, quote, timeline, etc.)
   - Generate searchable keywords for stock asset providers
   - Extract structured data (numbers, quotes, dates, comparisons)
6. Fallback: If Gemini unavailable, use local prompt generation

**Output:** 
- Array of scene objects with text, visual contracts, component data, and narrative context
- Narrative metadata: theme, tone, niche, sub-themes, key entities
- Typical script: 30-150 scenes

### **Step 3: ENTITY DETECTION Stage**
**Input:** All scene texts
**Process:**
1. Call **Gemini AI** with specialized NER (Named Entity Recognition) prompt
2. Detect people, places, organizations, events across all scenes
3. For each detected entity:
   - Search **Wikimedia Commons** for authentic images
   - Cache entity→image mappings (7-day TTL) to avoid redundant API calls
   - Fall back to stock providers if no Wikimedia results

**Why This Matters:**
- Historical figures → Authentic portraits from Wikimedia
- Geographic locations → Real photographs, not generic stock
- Better visual-voiceover alignment

**Output:**
- Enriched scenes with `entityDetection` metadata
- Cached entity images for reuse

### **Step 4: GENERATING_VOICE Stage**
**Input:** Scene texts + video mode configuration
**Process:**
1. Apply pacing punctuation enhancements (commas → pauses, colons → ellipsis)
2. For each scene, call **Microsoft Edge-TTS** (free, no API key):
   - Voice model: User-selectable (Andrew, Brian, Christopher)
   - **Speech rate: Base -5% × mode pacing multiplier**
     - Documentary: 1.0× = normal (-5%)
     - Short: 1.2× = 20% faster (-6%)
     - Podcast: 0.9× = 10% slower (-4.5%)
     - Slideshow: 0.95× = 5% slower (-4.75%)
     - Explainer: 1.05× = 5% faster (-5.25%)
     - Timeline: 0.95× = 5% slower (-4.75%)
   - Output: MP3 audio + VTT subtitle file (word-level timings)
3. Extract actual audio duration using FFmpeg `ffprobe`
4. Store audio files in job directory

**Audio-First Architecture:**
- Video duration is driven by actual TTS audio duration (not estimates)
- Prevents audio-video desync issues

**Retry Logic:**
- Network errors: Retry 3× with backoff (5s, 15s, 30s)
- Timeouts: Fail immediately (no retry)
- Timeout: 120 seconds per scene (configurable)

**Output:**
- `scene_0.mp3`, `scene_1.mp3`, ... (one per scene)
- Actual duration stored in scene metadata

### **Step 5: FETCHING_ASSETS Stage**
**Input:** Scenes with visual contracts
**Process:**
1. For each scene, route to appropriate asset strategy:

**Strategy A: PRIMITIVE (No Download)**
- Stat cards (animated numbers)
- Quote cards (pull quotes with attribution)
- Comparison charts (bar charts)
- Timeline cards (year milestones)
→ Returns marker object, rendered later in FFmpeg stage

**Strategy B: IMAGE_PAN**
- Historical scenes (pre-1990)
- Search providers in order:
  1. **Wikimedia Commons** (authentic historical photos)
  2. **Pexels** (stock images)
  3. **Pixabay** (stock images)
  4. **Unsplash** (stock images)
- Download highest-quality image
- Will be used with Ken Burns pan/zoom effect

**Strategy C: STOCK**
- Modern narrative scenes
- Try video first: **Pexels Videos** → **Pixabay Videos**
- Fall back to images: **Pexels** → **Pixabay** → **Wikimedia** → **Unsplash**
- Download to local cache

2. Graceful degradation:
   - If ALL providers fail → generate `quote_card` placeholder
   - Single scene failure never kills entire job

3. De-duplication:
   - Track used asset IDs across entire job
   - Avoid repeating same visual

**Output:**
- Downloaded images/videos in `assets/` directory
- Or primitive markers for programmatic rendering

### **Step 6: RENDERING Stage**
**Input:** Audio files + Asset files + Scene metadata + **Video mode configuration**
**Process:**
1. **Load mode-specific rendering settings:**
   - **Resolution:** Documentary 1920×1080 | Short 1080×1920 (vertical) | Others 1920×1080
   - **FPS:** All modes use 30fps
   - **Rendering preset:** fast/medium/slow (encoding speed vs file size)
   - **CRF quality:** 20-26 (lower = better quality, 20=excellent, 26=acceptable)
   - **Ken Burns max duration:** 0s (static) to 30s (slow cinematic)

2. **Primitive Rendering** (if scene uses stat_card, quote_card, etc.):
   - Generate SVG with data
   - Rasterize SVG → PNG using `sharp` library
   - Output: 2× resolution for zoom headroom (e.g., 3840×2160 for 1920×1080)

3. **Per-Scene Video Segment Creation**:
   For each scene, create a video segment matching audio duration:
   
   **If Visual = Primitive (stat_card, quote_card, etc.):**
   ```
   [Primitive PNG] → [Mode-adaptive scale filter] → [Scene segment MP4]
   ```
   
   **If Visual = Image:**
   ```
   [Downloaded image] → [Mode-adaptive Ken Burns effect] → [Scene segment MP4]
   Duration = audio duration
   Podcast mode: Static (no Ken Burns)
   Short mode: 10s max = intense, fast zoom/pan
   Slideshow mode: 15s max = gentle movement
   Documentary mode: 30s max = slow cinematic
   ```
   
   **If Visual = Video:**
   ```
   [Downloaded video] → [Mode-adaptive scale + trim/loop] → [Scene segment MP4]
   If video shorter than audio → loop seamlessly
   ```

4. **Text Overlay Rendering**:
   - Parse scene text into words
   - Sync words with VTT timings from TTS
   - Render word-by-word using FFmpeg `drawtext` filter
   - Fade in/out animations for each word
   - Text sanitization (escape FFmpeg special characters)

5. **Scene Assembly**:
   - Visual layer (image/video/primitive) scaled to mode resolution
   - Text overlay layer (word-by-word with timings)
   - Audio layer (TTS voiceover)
   → Output: `scene_0.mp4`, `scene_1.mp4`, ...

6. **Final Video Concatenation**:
   - Create FFmpeg concat demuxer file listing all scenes
   - Merge all scene segments into single video
   - Add fade transitions between scenes (if configured)
   - **Apply mode-specific encoding:**
     - Preset: Short uses "fast" (40% quicker), Slideshow uses "slow" (best compression)
     - CRF: Slideshow uses 20 (excellent), Podcast uses 26 (acceptable for static visuals)
   - Output: `final.mp4` (mode resolution, H.264, AAC audio)

7. **Export & Cleanup**:
   - Copy final video to `exports/` directory
   - Keep job directory for debugging/resume
   - Update job state to `COMPLETE`

**FFmpeg Commands Used:**
- `ffprobe`: Duration extraction
- `ffmpeg`: Video manipulation, filters, encoding
- Key filters: `scale`, `zoompan`, `drawtext`, `fade`, `concat`
- **Mode-driven parameters:** Width, height, FPS, preset, CRF

**Output:**
- Final video: `exports/{jobId}_final.mp4`
  - Documentary/Podcast/Slideshow/Explainer/Timeline: 1920×1080 (landscape)
  - Short: 1080×1920 (vertical portrait)
- Scene segments: `jobs/{jobId}/video/scene_*.mp4`

---

## 💻 **Technology Stack**

### **Frontend (Client)**
- **React 18** - UI framework
- **Vite 8** - Build tool and dev server
- **Tailwind CSS 4** - Styling framework
- **Axios** - HTTP client for API communication
- **Real-time Polling** - Job status updates every 2-3 seconds

**Client Features:**
- Script text input with character counter
- **Video mode selector** (6 modes with descriptions and aspect ratios)
- Voice model dropdown (Andrew, Brian, Christopher)
- Real-time progress bar with stage indicators
- Job status display (PARSING → NARRATIVE → VOICE → ASSETS → RENDERING → COMPLETE)
- **Narrative intelligence display** (theme, tone, niche, sub-themes, key entities)
- **Scene-level narrative context** (phase badges, intensity indicators)
- Video preview player
- Download final video button
- Error state handling

### **Backend (Server)**
- **Node.js 18+** - Runtime environment
- **Express 4** - Web framework
- **FFmpeg 8.1** - Video processing engine
- **Sharp** - Image processing (SVG → PNG conversion)
- **Axios** - HTTP client for external APIs
- **Pino** - Structured JSON logging
- **Nodemon** - Development auto-reload

### **AI & Machine Learning**
- **Google Gemini AI** (via `@google/genai` SDK):
  - Models: `gemini-2.5-flash`, `gemini-3.1-flash-lite`, `gemini-3.5-flash`, `gemini-2.0-flash`
  - Use cases: Scene analysis, visual strategy, entity detection
  - Quota: Free tier (20 requests/day per model)
  - Fallback chain: 4 models with automatic failover

- **Microsoft Edge-TTS** (via `edge-tts` Python CLI):
  - Voices: Andrew, Brian, Christopher (en-US neural voices)
  - Speech rate: Configurable (-5% default for documentary tone)
  - Output: MP3 + VTT word-level timings
  - No API key required (free unlimited usage)

### **External APIs & Services**
1. **Wikimedia Commons API**
   - Purpose: Authentic historical images and entity photos
   - Authentication: None (public API)
   - Rate limits: 200 requests/second (generous)

2. **Pexels API**
   - Purpose: Stock videos and images
   - Authentication: API key required
   - Free tier: 200 requests/hour

3. **Pixabay API**
   - Purpose: Stock videos and images
   - Authentication: API key required
   - Free tier: 5,000 requests/day

4. **Unsplash API**
   - Purpose: Stock images (fallback)
   - Authentication: Access key required
   - Free tier: 50 requests/hour

### **Storage & Data Management**
- **File-based job storage** (no database):
  - `storage/jobs/{jobId}/` - Job workspace
    - `state.json` - Job metadata and progress
    - `audio/` - TTS-generated MP3 files
    - `assets/` - Downloaded images/videos
    - `video/` - Rendered scene segments
    - `entity-cache.json` - Entity→image mappings (7-day TTL)
  - `storage/cache/` - Shared cache across jobs
    - `tts/` - Reusable TTS audio (currently unused)
    - `assets/` - Reusable stock assets (currently unused)
  - `storage/exports/` - Final videos ready for download

- **Entity Cache System**:
  - Per-job JSON file storing entity→image mappings
  - 7-day TTL (time-to-live)
  - Reduces Wikimedia API calls for repeated entities
  - Graceful degradation if cache corrupted

### **Development Tools**
- **ESLint** - Code linting
- **Jest** - Unit testing framework
- **Nodemon** - Auto-restart on file changes
- **dotenv** - Environment variable management
- **Git** - Version control

---

---

## 🎯 **New Features (2026)**

### **1. Narrative Intelligence Layer**

The system now analyzes complete script structure before processing scenes, providing context-aware visual generation.

**What It Does:**
- Analyzes entire script to understand narrative arc (5 phases)
- Identifies main theme, sub-themes, and emotional flow
- Detects recurring entities (people, places, events)
- Assigns each scene a narrative position and intensity
- Enriches Gemini prompts with narrative context

**Benefits:**
- More coherent visual selection across the video
- Better keyword quality for stock asset searches
- Narrative progression visible in UI (phase badges)
- Climax scenes get more dramatic visuals

**UI Display:**
- Purple "🧠 Narrative Intelligence" card in job status
- Shows theme, tone, niche, sub-themes, key entities
- Color-coded phase badges on scene cards
- Intensity indicators (0.0 to 1.0)

### **2. Video Mode System (6 Production Presets)**

Users can select from 6 specialized video modes, each optimized for different platforms and content types.

| Mode | Resolution | Aspect | Voice Speed | Ken Burns | Quality | Best For |
|------|------------|--------|-------------|-----------|---------|----------|
| **Documentary** | 1920×1080 | 16:9 | Normal | Moderate (30s) | Medium | YouTube docs |
| **Short** | 1080×1920 | 9:16 | 20% faster | Intense (10s) | Fast encode | TikTok/Reels |
| **Podcast** | 1920×1080 | 16:9 | 10% slower | None (static) | Lower quality | Audio-first |
| **Slideshow** | 1920×1080 | 16:9 | 5% slower | Light (15s) | High quality | Photo essays |
| **Explainer** | 1920×1080 | 16:9 | 5% faster | Light (20s) | Medium | Education |
| **Timeline** | 1920×1080 | 16:9 | 5% slower | Moderate (25s) | Medium | History |

**What Each Mode Controls:**

1. **Aspect Ratio & Resolution**
   - Short mode: Vertical 9:16 (1080×1920) for social media
   - All others: Horizontal 16:9 (1920×1080)

2. **Voice Pacing**
   - Multiplier applied to edge-tts rate parameter
   - Short: 1.2× (energetic, fast-paced)
   - Podcast: 0.9× (deliberate, thoughtful)

3. **Ken Burns Animation**
   - Podcast: 0s = completely static (no distraction)
   - Short: 10s = fast, intense movement
   - Documentary: 30s = slow, cinematic pan/zoom

4. **Rendering Quality (FFmpeg)**
   - Preset: fast/medium/slow (encoding speed)
   - CRF: 20-26 (quality level, lower=better)
   - Slideshow: CRF 20 + slow preset = excellent quality
   - Short: CRF 25 + fast preset = 40% quicker encoding

**Configuration System:**
- Mode settings defined in `modes.config.js`
- New modes can be added without code changes
- All rendering services read from configuration
- No hardcoded values in pipeline

---

## 🔑 **Key Design Decisions & Patterns**

### **1. Audio-First Architecture**
**Problem:** Audio-video desync if using estimated durations
**Solution:** 
- Generate TTS audio first
- Extract actual duration with FFmpeg `ffprobe`
- Drive all video timing from real audio duration
- Result: Perfect audio-video sync

### **2. Graceful Degradation**
**Problem:** External API failures shouldn't kill entire job
**Solution:**
- Multi-provider fallback chains (4-5 providers deep)
- Never throw on provider failure, return empty array
- Final fallback: Generate quote_card primitive placeholder
- Single scene failure → degraded scene, job continues

### **3. Chunked Gemini Processing**
**Problem:** 131 scenes in one Gemini call → output token overflow → truncated JSON
**Solution:**
- Split into chunks of 30 scenes
- Process chunks sequentially with 500ms delay
- Merge results into full scene array
- Three-tier JSON parser handles corruption

### **4. Intelligent Visual Prompt Generation**
**Problem:** Generic keywords like "innovation" return no stock results
**Solution:**
- Detect content niche from full script (sports, history, science, etc.)
- Generate 2-4 word concrete visual keywords
- Prioritize what stock sites actually have (workplaces, emotions, landscapes)
- Avoid person names, specific events, abstract concepts
- Match voiceover content exactly (not creative interpretation)

### **5. Entity-Aware Asset Routing**
**Problem:** Historical figures need authentic photos, not stock actors
**Solution:**
- Detect entities with Gemini NER
- Route to Wikimedia Commons FIRST for entity searches
- Cache entity→image mappings (7-day TTL)
- Fall back to stock providers if Wikimedia empty
- Result: Authentic historical photos instead of generic stock

### **6. Timeout vs Network Error Differentiation**
**Problem:** TTS timeouts were being retried as "network errors" (wasted 3× timeout duration)
**Solution:**
- Separate timeout detection from network error detection
- Network errors: Retry 3× with backoff
- Timeouts: Fail immediately (no retry)
- Clear error messages explain how to increase timeout

### **7. Primitive Rendering for Data Visualization**
**Problem:** Stock sites don't have "Messi scored 91 goals in 2012" visuals
**Solution:**
- Detect scenes with statistics/quotes/dates
- Classify as primitive type (stat_card, quote_card, timeline_card, comparison_chart)
- Generate SVG programmatically with actual data
- Render SVG → PNG at 2× resolution for zoom headroom
- Result: Professional data visualizations instead of unrelated stock footage

### **8. Text Wrapping for Quote Cards**
**Problem:** Long quotes cut off horizontally at screen edges
**Solution:**
- Intelligent word wrapping based on pixel width (not character count)
- Aggressive font scaling for long quotes (84px → 42px)
- Dynamic line spacing based on quote length
- Proper vertical centering including author attribution
- Safe margins (200px from edges)
- Result: Quotes up to 500 characters fit perfectly on screen

### **9. Narrative-Aware Visual Generation**
**Problem:** Scenes processed in isolation lack broader context
**Solution:**
- Analyze complete script first to understand narrative arc
- Assign each scene a phase (introduction → climax → resolution)
- Calculate emotional intensity per scene
- Pass narrative context to Gemini for better keyword generation
- Result: Climax scenes get more dramatic keywords, intro scenes are calmer

### **10. Mode-Driven Rendering Pipeline**
**Problem:** Single production style doesn't fit all content types
**Solution:**
- Configuration-based mode system (6 presets)
- Each mode defines: resolution, pacing, quality, animation intensity
- All rendering functions accept dynamic parameters (no hardcoded values)
- Easy to add new modes by editing configuration only
- Result: Vertical videos for TikTok, high-quality slideshows, static podcast visuals

---

## 📊 **Performance & Scalability**

### **Typical Job Metrics**
- **Script length:** 30-150 scenes
- **Processing time:** 15-45 minutes (depends on scene count and asset downloads)
- **Storage per job:** 500MB - 2GB
  - Audio: ~50MB (131 MP3 files @ ~400KB each)
  - Assets: 200-800MB (images/videos)
  - Video segments: 300-1GB (scene MP4s)
  - Final video: 150-400MB (full HD H.264)

### **Bottlenecks & Optimizations**
1. **TTS Generation** (Slowest stage):
   - Sequential processing: 4-8 seconds per scene
   - Network-dependent (Microsoft's TTS servers)
   - Cannot parallelize (rate limits)
   - **Optimization:** Cache TTS for repeated text (not yet implemented)

2. **Asset Downloads**:
   - Network-dependent
   - 8 parallel downloads (CANDIDATE_POOL_SIZE)
   - **Optimization:** Reuse assets across scenes (de-duplication implemented)

3. **FFmpeg Rendering**:
   - CPU-intensive
   - Sequential scene rendering (4-10 seconds per scene)
   - **Optimization:** Could parallelize scene rendering (not yet implemented)

4. **Gemini API Calls**:
   - 4-6 API calls per job (chunked processing)
   - Free tier quota limits (20 requests/day per model)
   - **Optimization:** 4-model fallback chain + local prompt generation fallback

### **Concurrency**
- **Current:** One job at a time (sequential pipeline)
- **Reason:** FFmpeg CPU usage, TTS rate limits
- **Future:** Could support 2-3 concurrent jobs with resource pooling

---

## 🛡️ **Error Handling & Resilience**

### **Crash Recovery**
- **Server crash mid-job** → Job state saved in `state.json`
- **Resume script** (`resume-job.js`):
  - Detects last completed stage
  - Skips already-generated audio files
  - Resumes from failure point
  - Safe to re-run multiple times

### **API Failure Handling**
- **Gemini quota exceeded** → Fall back to local prompt generation
- **TTS timeout** → Clear error message with fix instructions
- **Stock provider down** → Try next provider in chain
- **All providers fail** → Generate quote_card placeholder

### **Data Validation**
- Scene text sanitization (FFmpeg special characters)
- JSON parsing with 3-tier recovery (direct → sanitize → object-by-object)
- Primitive contract validation (missing fields → fallback to stock)
- File existence checks before FFmpeg operations

---

## 🔧 **Configuration**

### **Environment Variables (.env)**
```bash
# Server
VPOS_PORT=3001
VPOS_STORAGE_PATH=./storage
VPOS_FFMPEG_PATH=ffmpeg

# TTS Configuration
VPOS_TTS_PROVIDER=edge-tts
VPOS_EDGE_TTS_PYTHON=python  # or full path to python.exe
VPOS_EDGE_TTS_VOICE=en-US-AndrewNeural  # or Brian, Christopher
VPOS_EDGE_TTS_RATE=-5%  # Speech rate adjustment
VPOS_EDGE_TTS_VOLUME=+0%
VPOS_EDGE_TTS_TIMEOUT=120  # Seconds

# Stock Asset Providers (API Keys)
VPOS_PEXELS_API_KEY=your_key_here
VPOS_PIXABAY_API_KEY=your_key_here
VPOS_UNSPLASH_ACCESS_KEY=your_key_here

# AI Services
VPOS_GEMINI_API_KEY=your_key_here  # Optional, fallback if missing

# Logging
VPOS_LOG_LEVEL=info  # debug, info, warn, error
```

### **System Requirements**
- **Node.js:** 18.x or higher
- **Python:** 3.8+ (for edge-tts CLI)
- **FFmpeg:** 4.4+ (8.1 recommended)
- **RAM:** 4GB minimum, 8GB recommended
- **Disk:** 10GB+ free space for jobs
- **Internet:** Stable connection for API calls and asset downloads

### **Python Dependencies**
```bash
pip install edge-tts
```

---

## 📁 **Project Structure**

```
video-production-os/
├── client/                      # React frontend
│   ├── src/
│   │   ├── App.jsx              # Main component with job form
│   │   ├── components/          # Reusable UI components
│   │   ├── features/            # Feature-specific components
│   │   │   ├── job/             # Job submission & status
│   │   │   ├── preview/         # Video preview player
│   │   │   └── visualizer/      # Contract visualization
│   │   └── lib/
│   │       └── api.js           # API client
│   └── package.json
│
├── server/                      # Node.js backend
│   ├── src/
│   │   ├── api/                 # Express routes & middleware
│   │   │   ├── routes/
│   │   │   │   └── jobs.routes.js
│   │   │   └── middleware/
│   │   │       ├── errorHandler.js
│   │   │       └── requestLogger.js
│   │   ├── config/
│   │   │   ├── index.js         # Environment config loader
│   │   │   └── modes.config.js  # Video mode presets (NEW)
│   │   ├── jobs/
│   │   │   ├── job.manager.js   # Job state management
│   │   │   └── pipeline.js      # Pipeline orchestrator
│   │   ├── lib/
│   │   │   ├── errors.js        # Custom error classes
│   │   │   └── logger.js        # Pino logger setup
│   │   └── services/
│   │       ├── entity/          # Entity detection & caching
│   │       │   ├── entity-detector.service.js
│   │       │   └── entity-cache.service.js
│   │       ├── narrative/       # Narrative intelligence (NEW)
│   │       │   └── narrative.service.js
│   │       ├── parser/          # Script parsing & Gemini
│   │       │   ├── parser.service.js
│   │       │   ├── gemini.service.js
│   │       │   └── prompt.service.js
│   │       ├── tts/             # Text-to-speech
│   │       │   ├── tts.service.js
│   │       │   └── providers/
│   │       │       ├── edge-tts.provider.js
│   │       │       ├── elevenlabs.provider.js
│   │       │       └── mock.provider.js
│   │       ├── resource/        # Asset fetching
│   │       │   ├── resource.service.js
│   │       │   └── providers/
│   │       │       ├── pexels.provider.js
│   │       │       ├── pixabay.provider.js
│   │       │       ├── unsplash.provider.js
│   │       │       └── wikimedia.provider.js
│   │       └── video/           # Video rendering
│   │           ├── video.service.js
│   │           └── primitive.renderer.js
│   ├── storage/                 # Job data & cache
│   │   ├── jobs/                # Per-job workspaces
│   │   ├── cache/               # Shared cache
│   │   └── exports/             # Final videos
│   ├── .env                     # Environment configuration
│   ├── server.js                # Express app entry point
│   ├── cleanup-cache.js         # Storage cleanup utility
│   └── resume-job.js            # Job resume utility
│
└── SYSTEM_OVERVIEW.md           # This document
```

---

## 🚀 **Setup & Deployment**

### **Installation Steps**

1. **Clone repository:**
```bash
git clone <repository-url>
cd video-production-os
```

2. **Install Python dependencies:**
```bash
pip install edge-tts
```

3. **Install FFmpeg:**
- Windows: Download from https://www.gyan.dev/ffmpeg/builds/
- Mac: `brew install ffmpeg`
- Linux: `sudo apt install ffmpeg`

4. **Setup server:**
```bash
cd server
npm install
cp .env.example .env
# Edit .env with your API keys
```

5. **Setup client:**
```bash
cd client
npm install
```

6. **Run development servers:**

Terminal 1 (Server):
```bash
cd server
npm run dev  # Starts on http://localhost:3001
```

Terminal 2 (Client):
```bash
cd client
npm run dev  # Starts on http://localhost:5173
```

### **Production Deployment Considerations**

1. **Process Management:**
   - Use PM2 or systemd for server process
   - Enable process restart on crash
   - Set up log rotation

2. **Storage:**
   - Mount external volume for `storage/` directory
   - Implement automated cleanup (30-day retention)
   - Consider S3 for final video exports

3. **Security:**
   - API key rotation policy
   - Rate limiting on job submission endpoint
   - Input sanitization (already implemented)
   - HTTPS/TLS for production

4. **Monitoring:**
   - Structured JSON logs (Pino) → centralized logging
   - Job failure alerts
   - Storage capacity alerts
   - API quota monitoring

5. **Scaling:**
   - Horizontal scaling: Job queue + worker pool
   - Separate TTS/rendering workers
   - CDN for video delivery

---

## 🧰 **Utility Scripts**

### **1. Cleanup Cache** (`cleanup-cache.js`)
Remove old jobs and cached data to free disk space.

```bash
# Show storage usage (no deletion)
node cleanup-cache.js --status

# Remove jobs older than 30 days + all cache
node cleanup-cache.js

# Remove ALL jobs and cache (fresh start)
node cleanup-cache.js --all

# Remove only cache, keep jobs
node cleanup-cache.js --cache-only
```

### **2. Resume Job** (`resume-job.js`)
Resume a failed or interrupted job from its last successful stage.

```bash
node resume-job.js <jobId>

# Example:
node resume-job.js hGbSh3-LZMlNJICKJY1LD
```

**What it does:**
- Detects last completed stage from `state.json`
- Skips already-generated audio files
- Re-runs asset fetching and rendering
- Safe to run multiple times (idempotent)

---

## 🐛 **Common Issues & Troubleshooting**

### **Issue 1: TTS Timeout**
**Symptom:** `edge-tts timed out after 120s`
**Cause:** Slow network to Microsoft's TTS servers, or very long text
**Fix:**
```bash
# Increase timeout in .env
VPOS_EDGE_TTS_TIMEOUT=180  # 3 minutes
```

### **Issue 2: Gemini Quota Exceeded**
**Symptom:** `You exceeded your current quota` (429 error)
**Cause:** Free tier limit reached (20 requests/day per model)
**Fix:**
- System automatically falls back to local prompt generation
- Wait 24 hours for quota reset
- Or upgrade to paid Gemini API plan

### **Issue 3: FFmpeg Not Found**
**Symptom:** `FFmpeg validation failed`
**Cause:** FFmpeg not installed or not in PATH
**Fix:**
```bash
# Option 1: Add to PATH
export PATH=$PATH:/path/to/ffmpeg/bin

# Option 2: Specify in .env
VPOS_FFMPEG_PATH=/full/path/to/ffmpeg
```

### **Issue 4: Python/edge-tts Not Found**
**Symptom:** `Python not found at "python"`
**Cause:** Python not installed or wrong path
**Fix:**
```bash
# Install edge-tts
pip install edge-tts

# If python is "python3" on your system:
VPOS_EDGE_TTS_PYTHON=python3

# Or use full path:
VPOS_EDGE_TTS_PYTHON=/usr/bin/python3
```

### **Issue 5: All Stock Providers Return No Results**
**Symptom:** Most scenes become quote cards
**Cause:** Bad search keywords or provider API issues
**Fix:**
- Check API keys are valid and have quota remaining
- Review Gemini prompt improvements (focus on concrete visual nouns)
- Manually test keywords on Pexels/Pixabay websites

### **Issue 6: Audio-Video Desync**
**Symptom:** Voiceover doesn't match visuals timing
**Cause:** Should not happen with current audio-first architecture
**Fix:**
- Check if FFmpeg version is up to date (8.1 recommended)
- Verify `actualDuration` is being extracted correctly in logs
- Report as bug if persistent

### **Issue 7: Server Crash Mid-Job**
**Symptom:** Job stuck in `GENERATING_VOICE` or `RENDERING`
**Fix:**
```bash
# Resume from last successful stage
node resume-job.js <jobId>
```

---

## 📈 **Future Enhancements**

### **Planned Features**
1. **Background Music Layer**
   - Sync music to emotional tone
   - Fade in/out with voiceover
   - Royalty-free music library integration

2. **Multi-Voice Support**
   - Different voices for different speakers
   - Male/female voice detection from script

3. **Subtitle Generation**
   - SRT/VTT export
   - Multiple languages

4. **Template System**
   - Pre-designed visual styles (dark documentary, bright educational, etc.)
   - Custom color palettes
   - Font customization

5. **Batch Processing**
   - Queue system for multiple jobs
   - Priority scheduling

6. **Advanced Primitives**
   - Animated line charts
   - World maps with location pins
   - Progress bars
   - Split-screen comparisons

7. **Real-time Preview**
   - Scene-by-scene preview before full render
   - Edit individual scene visuals

8. **Asset Upload**
   - User-provided images/videos
   - Priority over stock assets

9. **Performance Optimizations**
   - Parallel scene rendering
   - TTS result caching
   - Asset CDN integration

10. **Analytics Dashboard**
    - Job processing metrics
    - API usage tracking
    - Cost monitoring

---

## 📚 **Additional Resources**

### **API Documentation**
- **Gemini AI:** https://ai.google.dev/gemini-api/docs
- **Edge-TTS:** https://github.com/rany2/edge-tts
- **Pexels API:** https://www.pexels.com/api/
- **Pixabay API:** https://pixabay.com/api/docs/
- **Unsplash API:** https://unsplash.com/documentation
- **Wikimedia Commons API:** https://www.mediawiki.org/wiki/API:Main_page

### **FFmpeg Resources**
- **Official Docs:** https://ffmpeg.org/documentation.html
- **Filter Guide:** https://ffmpeg.org/ffmpeg-filters.html
- **Zoompan Filter:** https://ffmpeg.org/ffmpeg-filters.html#zoompan

### **Project Dependencies**
- **React:** https://react.dev/
- **Express:** https://expressjs.com/
- **Sharp:** https://sharp.pixelplumbing.com/
- **Pino Logger:** https://getpino.io/

---

## 🤝 **Contributing Guidelines**

### **Code Style**
- JavaScript: ESLint configuration in `eslint.config.js`
- Indentation: 2 spaces
- Strings: Single quotes preferred
- Async: Use async/await (not promises)

### **Commit Messages**
```
<type>: <subject>

<body>

<footer>
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`

### **Testing**
```bash
# Run all tests
npm test

# Run specific test file
npm test -- resource.service.test.js

# Watch mode
npm test -- --watch
```

### **Pull Request Process**
1. Create feature branch from `main`
2. Write tests for new features
3. Update documentation
4. Submit PR with clear description
5. Await code review

---

## 📄 **License**

This system is proprietary software. All rights reserved.

---

## 👥 **Credits & Acknowledgments**

**AI Services:**
- Google Gemini AI for intelligent scene analysis
- Microsoft Edge-TTS for high-quality voiceover

**Stock Asset Providers:**
- Pexels, Pixabay, Unsplash, Wikimedia Commons

**Open Source Libraries:**
- FFmpeg team for video processing
- React team for frontend framework
- Express team for web framework
- Sharp team for image processing
- And all npm package maintainers

---

## 📞 **Support & Contact**

For issues, questions, or feature requests:
- Email: sisayshimelash@gmail.com
- System Version: 2.0 (with Narrative Intelligence & Video Modes)
- Last Updated: July 2026

---

**End of System Overview**

