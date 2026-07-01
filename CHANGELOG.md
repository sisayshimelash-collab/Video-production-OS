# Changelog

All notable changes to Video Production OS will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.1.0] - 2026-07-01

### Added

#### Narrative Intelligence Layer
- Complete script analysis system that runs before scene processing
- 5 narrative phase tracking (introduction → rising → climax → falling → resolution)
- Theme and sub-theme extraction
- Recurring entity detection across scenes
- Emotional intensity calculation per scene
- Frontend UI with purple narrative intelligence card showing theme, tone, niche, entities
- Color-coded phase badges on scene cards
- Narrative context passed to Gemini for better visual keyword generation

#### Video Mode System
- 6 specialized production presets: Documentary, Short, Podcast, Slideshow, Explainer, Timeline
- Configuration-driven mode system (`modes.config.js`)
- Vertical video support (1080×1920 for Short mode)
- Mode-specific voice pacing (0.9× to 1.2× multiplier)
- Mode-specific Ken Burns intensity (0s to 30s max duration)
- Mode-specific quality settings (FFmpeg preset + CRF)
- Dynamic resolution support (all rendering functions accept width/height/fps)
- Mode selector dropdown in frontend
- Mode badge display on job status page

#### Vertical Video Full-Screen Fill
- Images and videos in Short mode now fill entire vertical space (no letterboxing)
- Smart scaling logic: `force_original_aspect_ratio=increase` + `crop` for vertical videos
- Horizontal cropping when needed to maintain aspect ratio
- Perfect for TikTok, Instagram Reels, YouTube Shorts

#### Storage Management Tools
- `clean-all.js` - Complete storage cleanup script with force mode
- Enhanced `cleanup-cache.js` with directory creation and better error handling
- Comprehensive cleanup documentation in `CLEANUP_SCRIPTS.md`

#### Documentation
- `README.md` - Complete project documentation with quick start guide
- `SYSTEM_OVERVIEW.md` - Updated to v2.0 with new features
- `CHANGELOG.md` - This file

### Changed

- **Video Service**: Refactored all rendering functions to accept dynamic width/height/fps parameters
- **Build Scale Filter**: Now supports `fillVertical` parameter for vertical video full-height fill
- **Render Image Clip**: Auto-detects vertical aspect ratio and fills height
- **Render Video Clip**: Auto-detects vertical aspect ratio and fills height
- **TTS Provider**: Voice pacing now reads from mode config and applies multiplier to base rate
- **Pipeline**: Loads mode config at start and passes to all services
- **Job Manager**: Stores `videoMode` in job state for pipeline access
- **Frontend**: Job form now includes video mode selector with descriptions

### Fixed

- Duplicate `fps` variable declarations in 3 animated rendering functions
- Hardcoded `OUTPUT_WIDTH`/`OUTPUT_HEIGHT` references replaced with dynamic parameters
- Missing directory handling in cleanup scripts

### Infrastructure

- **.gitignore**: Updated to exclude:
  - All generated assets (*.mp4, *.mp3, *.jpg, *.png, etc.)
  - Storage directories
  - Generated documentation markdown files (status/completion docs)
  - Temporary files and caches
  - Editor/IDE directories
  - OS-specific files
- **Exception**: Keeps README.md, CHANGELOG.md, SYSTEM_OVERVIEW.md, and essential docs

---

## [1.0.0] - 2026-06-01

### Added
- Initial release
- Audio-first video generation pipeline
- TTS integration with Microsoft Edge-TTS
- Stock asset fetching from Pexels, Pixabay, Unsplash, Wikimedia Commons
- Entity detection with Wikimedia routing
- Gemini AI visual keyword generation
- FFmpeg-based video rendering
- Ken Burns effect for images
- Animated primitives (stat cards, timelines, quotes, charts)
- React frontend with real-time progress monitoring
- Job state management and persistence
- Resume job capability
- Storage cleanup utilities

### Features
- Script parsing with scene detection
- Text-to-speech with word-level timing
- Multi-provider asset fallback
- Graceful degradation
- Entity caching (7-day TTL)
- Silent video rendering with audio-first sync
- Professional text overlays
- Full HD output (1920×1080)

---

## Version History

- **v2.1.0** (2026-07-01) - Narrative Intelligence + Video Modes + Vertical Fill
- **v2.0.0** (2026-06-15) - Mode System Foundation
- **v1.0.0** (2026-06-01) - Initial Release

---

## Upgrade Notes

### From v1.x to v2.1.0

#### Required Changes
- Update `.env` with new configuration (no breaking changes to existing keys)
- Run `npm install` in both server and client directories
- Clear old storage: `node clean-all.js --force`

#### New Features Available
- Select video mode when creating jobs (defaults to Documentary for backward compatibility)
- View narrative intelligence in job status UI
- Generate vertical videos for social media using Short mode

#### Backward Compatibility
- All existing functionality preserved
- Jobs without mode specified default to Documentary mode
- Gemini API optional (falls back to local prompts if unavailable)

---

## Notes

### Semantic Versioning

- **MAJOR** (X.0.0): Breaking changes
- **MINOR** (0.X.0): New features, backward compatible
- **PATCH** (0.0.X): Bug fixes, backward compatible

### Deprecated Features

None at this time.

### Security Updates

- Environment variables properly isolated
- API keys never committed to repository
- Storage directory excluded from version control

---

**For detailed technical documentation, see SYSTEM_OVERVIEW.md**
