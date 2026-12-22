# Custom Video Builder - Quick Overview

## What It Does
Create scene-by-scene videos by uploading your own images/videos with custom narration.

## User Workflow

1. **Add Scenes** (minimum 1)
   - Enter narration text (5-2000 characters)
   - Upload image or video (paste screenshot with Ctrl+V, drag-drop, or click)

2. **Choose Voice** (optional)
   - Select TTS provider: Edge-TTS (Microsoft) or Fish Audio
   - Select voice model from dropdown

3. **Generate Video**
   - Click "Generate Video"
   - Watch progress bar (TTS → Rendering)
   - Video preview appears on same page when complete

4. **Download or Create New**
   - Download MP4 directly
   - Create another video
   - Video saved to Library tab automatically

## Technical Flow

```
User Input (scenes + voice)
    ↓
POST /api/jobs { customScenes: true, scenes: [...], voiceModel, ttsProvider }
    ↓
Backend validates & creates job
    ↓
Pipeline: CREATED → GENERATING_VOICE → RENDERING → COMPLETE
    ↓
- TTS generates audio for each scene (Edge-TTS or Fish Audio)
- FFmpeg renders each scene (image/video + audio)
- FFmpeg concatenates all scenes into final video
- Saves to database with userId, videoMode='custom'
    ↓
Frontend polls /api/jobs/:id for status
    ↓
On complete: Fetch /api/videos/:id and display player
```

## Key Features

- **Paste Upload**: Screenshot → Ctrl+V → Instant upload
- **Drag & Drop**: Drag files from explorer
- **Voice Selection**: Choose TTS provider and voice per video
- **Real-time Preview**: Video plays immediately after generation
- **Persistent Storage**: All videos saved to database (multi-user isolated)
- **In-page Player**: No need to switch tabs to preview

## File Locations

- **Uploads**: `server/storage/custom-scenes/uploads/{userId}/`
- **Generated Videos**: `server/storage/exports/{jobId}/video.mp4`
- **Database**: `videos` table with `video_mode='custom'`, `niche_id=null`

## API Endpoints

- `POST /api/custom-scenes/upload` - Upload image/video (multer + auth)
- `POST /api/jobs` - Create job with `customScenes: true`
- `GET /api/jobs/:id` - Poll progress
- `GET /api/videos/:id` - Get video metadata + URLs
- `GET /api/videos/:id/stream` - Stream video (authenticated)
- `GET /api/videos/:id/download` - Download video

## Supported Formats

- **Images**: JPG, PNG, GIF, WEBP
- **Videos**: MP4, MOV, AVI, MKV, WEBM
- **Max Size**: 500MB per file

## Use Cases

- App/software tutorials with screenshots
- Product demos with custom narration
- Educational content with diagrams
- Social media clips with branded visuals
- Presentations converted to videos
- Step-by-step guides
