# 🎬 Video Production OS

An AI-powered automated video generation system that transforms plain text scripts into professional documentary-style videos with narration, visuals, and effects.

[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-blue.svg)](https://reactjs.org/)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-8.1+-orange.svg)](https://ffmpeg.org/)
[![License](https://img.shields.io/badge/License-Proprietary-red.svg)](LICENSE.md)

---

## ✨ Features

### 🧠 Narrative Intelligence
- Analyzes complete script structure before processing
- Identifies narrative arc (introduction → climax → resolution)
- Tracks themes, entities, and emotional intensity
- Context-aware visual selection

### 🎥 6 Video Production Modes
- **Documentary**: Cinematic 16:9 for YouTube (1920×1080)
- **Short**: Vertical 9:16 for TikTok/Reels (1080×1920)
- **Podcast**: Audio-focused with static visuals
- **Slideshow**: High-quality photo essays
- **Explainer**: Educational content
- **Timeline**: Historical documentaries

### 🎤 Voice Generation
- Microsoft Edge-TTS integration (free, no API key)
- 3 voice options (Andrew, Brian, Christopher)
- Adaptive voice pacing per mode (0.9× to 1.2× speed)
- Automatic audio-video sync

### 🖼️ Visual Assets
- Auto-downloads from Pexels, Pixabay, Unsplash, Wikimedia Commons
- Ken Burns effect with mode-specific intensity
- Vertical video full-screen fill (no letterboxing)
- Animated primitives (stat cards, charts, quotes, timelines)

### 🎨 Smart Scene Processing
- AI-powered visual keyword generation (Google Gemini)
- Entity detection for authentic historical images
- Context-aware asset selection
- Graceful degradation if APIs unavailable

---

## 🚀 Quick Start

### Prerequisites

- **Node.js** 18+ ([Download](https://nodejs.org/))
- **Python** 3.8+ ([Download](https://www.python.org/))
- **FFmpeg** 4.4+ ([Download](https://ffmpeg.org/))

### Installation

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd video-production-os
   ```

2. **Install Python dependencies**:
   ```bash
   pip install edge-tts
   ```

3. **Setup server**:
   ```bash
   cd server
   npm install
   cp .env.example .env
   # Edit .env with your API keys
   ```

4. **Setup client**:
   ```bash
   cd ../client
   npm install
   ```

### Running

**Terminal 1 - Backend**:
```bash
cd server
npm run dev
# Starts on http://localhost:3001
```

**Terminal 2 - Frontend**:
```bash
cd client
npm run dev
# Starts on http://localhost:5173
```

**Browser**: Open http://localhost:5173

---

## 📖 Usage

1. **Select video mode** (Documentary, Short, Podcast, etc.)
2. **Choose voice** (Andrew, Brian, or Christopher)
3. **Paste your script** (any topic, any length)
4. **Click "Generate Video"**
5. **Monitor progress** through the pipeline stages
6. **Preview and download** your final video!

### Example Script

```
The Amazon rainforest covers over five million square kilometers.

It is home to more species of plants and animals than any other ecosystem on Earth.

Scientists estimate that the rainforest produces twenty percent of the world's oxygen.

This makes it critical for global climate stability.
```

---

## 🎯 Video Modes Comparison

| Mode | Resolution | Aspect | Voice | Ken Burns | Best For |
|------|------------|--------|-------|-----------|----------|
| **Documentary** | 1920×1080 | 16:9 | Normal | Moderate (30s) | YouTube long-form |
| **Short** | 1080×1920 | 9:16 | 20% faster | Intense (10s) | TikTok/Reels |
| **Podcast** | 1920×1080 | 16:9 | 10% slower | None (static) | Audio-focused |
| **Slideshow** | 1920×1080 | 16:9 | 5% slower | Light (15s) | Photo essays |
| **Explainer** | 1920×1080 | 16:9 | 5% faster | Light (20s) | Educational |
| **Timeline** | 1920×1080 | 16:9 | 5% slower | Moderate (25s) | Historical |

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────┐
│        CLIENT (React SPA)               │
│  • Job submission interface             │
│  • Real-time progress monitoring        │
│  • Video preview & download             │
└────────────────┬────────────────────────┘
                 │ HTTP/REST API
┌────────────────▼────────────────────────┐
│      SERVER (Node.js + Express)         │
│                                          │
│  Pipeline Stages:                       │
│  1. PARSING → Script analysis           │
│  2. NARRATIVE → Story arc detection     │
│  3. VOICE → TTS generation              │
│  4. ASSETS → Visual fetching            │
│  5. RENDERING → FFmpeg compilation      │
└────────────────┬────────────────────────┘
                 │
    ┌────────────┼────────────┐
    ▼            ▼            ▼
┌────────┐  ┌────────┐  ┌────────┐
│Gemini  │  │Edge-   │  │Stock   │
│AI      │  │TTS     │  │APIs    │
└────────┘  └────────┘  └────────┘
```

---

## 🔧 Configuration

### Environment Variables

Create `server/.env`:

```bash
# Server
VPOS_PORT=3001
VPOS_STORAGE_PATH=./storage

# TTS Configuration
VPOS_EDGE_TTS_VOICE=en-US-BrianNeural
VPOS_EDGE_TTS_RATE=-5%
VPOS_EDGE_TTS_TIMEOUT=120

# Stock Asset Providers (API Keys)
VPOS_PEXELS_API_KEY=your_key_here
VPOS_PIXABAY_API_KEY=your_key_here
VPOS_UNSPLASH_ACCESS_KEY=your_key_here

# AI Services (Optional)
VPOS_GEMINI_API_KEY=your_key_here
```

### Getting API Keys

- **Pexels**: https://www.pexels.com/api/
- **Pixabay**: https://pixabay.com/api/docs/
- **Unsplash**: https://unsplash.com/developers
- **Gemini AI**: https://ai.google.dev/

---

## 📂 Project Structure

```
video-production-os/
├── client/                 # React frontend
│   ├── src/
│   │   ├── features/       # Feature modules
│   │   │   ├── job/        # Job submission & status
│   │   │   ├── preview/    # Video preview
│   │   │   └── visualizer/ # Contract visualization
│   │   └── lib/            # API client
│   └── package.json
│
├── server/                 # Node.js backend
│   ├── src/
│   │   ├── api/            # Express routes & middleware
│   │   ├── config/         # Configuration files
│   │   │   └── modes.config.js  # Video mode definitions
│   │   ├── jobs/           # Job management & pipeline
│   │   ├── lib/            # Utilities & errors
│   │   └── services/       # Core services
│   │       ├── entity/     # Entity detection
│   │       ├── narrative/  # Narrative intelligence
│   │       ├── parser/     # Script parsing & Gemini
│   │       ├── resource/   # Asset fetching
│   │       ├── tts/        # Text-to-speech
│   │       └── video/      # Video rendering (FFmpeg)
│   ├── storage/            # Generated content (gitignored)
│   ├── clean-all.js        # Storage cleanup script
│   └── package.json
│
├── .gitignore
├── README.md               # This file
└── SYSTEM_OVERVIEW.md      # Comprehensive documentation
```

---

## 🛠️ Utility Scripts

### Storage Management

```bash
cd server

# Show storage usage
node cleanup-cache.js --status

# Remove old jobs (30+ days)
node cleanup-cache.js

# Remove ALL storage (fresh start)
node clean-all.js --force
```

### Job Recovery

```bash
cd server

# Resume a failed job
node resume-job.js <jobId>
```

---

## 📊 Performance

### Typical Processing Times
- **Script length**: 30-150 scenes
- **Voice generation**: 5-15 minutes (slowest stage)
- **Asset fetching**: 3-8 minutes
- **Rendering**: 5-12 minutes
- **Total**: 15-45 minutes

### Storage Usage per Job
- Audio: 50-100 MB
- Assets: 200-800 MB
- Video segments: 300-1000 MB
- Final video: 150-400 MB
- **Total**: 500 MB - 2 GB

---

## 🐛 Troubleshooting

### Server Won't Start

**Check**:
- Node.js 18+ installed: `node --version`
- Dependencies installed: `npm install`
- Port 3001 available

### Video Generation Fails

**Check**:
- FFmpeg installed: `ffmpeg -version`
- Python + edge-tts installed: `edge-tts --version`
- API keys configured in `.env`
- Sufficient disk space (2+ GB free)

### No Assets Found

**Check**:
- API keys valid and have quota remaining
- Network connection stable
- Gemini AI available (or falls back to local prompts)

---

## 📚 Documentation

- **SYSTEM_OVERVIEW.md** - Complete system documentation (v2.0)
- **server/CLEANUP_SCRIPTS.md** - Storage management guide
- **QUICK_REFERENCE.md** - Quick start commands (if exists)

---

## 🔄 Pipeline Flow

```
User submits script
        ↓
1. PARSING
   - Break into scenes
   - Generate local visual prompts
        ↓
2. NARRATIVE INTELLIGENCE (NEW)
   - Analyze story arc
   - Extract themes & entities
   - Calculate intensity
        ↓
3. GEMINI ENRICHMENT
   - Generate better keywords
   - Determine visual strategies
   - Use narrative context
        ↓
4. ENTITY DETECTION
   - Find people, places, events
   - Route to Wikimedia Commons
        ↓
5. VOICE GENERATION
   - TTS with mode-adaptive pacing
   - Extract actual duration
        ↓
6. ASSET FETCHING
   - Download images/videos
   - Respect mode preferences
        ↓
7. RENDERING
   - FFmpeg with mode settings
   - Vertical fill for Short mode
   - Audio-first sync
        ↓
Final video ready!
```

---

## 🌟 Key Features Explained

### Audio-First Architecture
- TTS generates audio first
- Extracts actual duration with FFmpeg
- Video renders to match audio exactly
- Perfect sync, no drift

### Vertical Video Fill (Short Mode)
- Fills entire vertical space (1080×1920)
- No black bars top/bottom
- Crops horizontally if needed
- Perfect for TikTok/Reels

### Narrative Intelligence
- Analyzes complete script before processing
- Assigns narrative phase to each scene
- Provides context for better visual selection
- Tracks emotional intensity

### Mode System
- Configuration-driven (no hardcoded values)
- Easy to add new modes
- Each mode controls: resolution, pacing, quality, effects
- Extensible architecture

---

## 🚧 Known Limitations

- Narrative analysis is English-only
- Free Gemini API has quota limits (20 requests/day per model)
- Ken Burns effect CPU-intensive (capped at 30s per clip)
- One job at a time (sequential processing)

---

## 🔮 Future Enhancements

- [ ] Background music layer
- [ ] Multi-voice support
- [ ] Subtitle generation (SRT/VTT)
- [ ] Custom color palettes
- [ ] Batch job processing
- [ ] Real-time preview
- [ ] User-uploaded assets
- [ ] More animated primitives

---

## 📄 License

Proprietary software. All rights reserved.

---

## 🤝 Credits

### AI Services
- Google Gemini AI for scene analysis
- Microsoft Edge-TTS for voiceover

### Stock Providers
- Pexels, Pixabay, Unsplash, Wikimedia Commons

### Technologies
- FFmpeg, React, Node.js, Express, Sharp

---

## 📞 Support

- **Email**: sisayshimelash@gmail.com
- **Version**: 2.0 (Narrative Intelligence + Video Modes)
- **Last Updated**: July 2026

---

## 🎉 Getting Started

```bash
# Quick start
git clone <repo>
cd video-production-os

# Server
cd server && npm install
cp .env.example .env
npm run dev

# Client (new terminal)
cd client && npm install
npm run dev

# Browser
# Open http://localhost:5173
```

**Generate your first video in minutes!**

---

**Made with ❤️ for content creators**
