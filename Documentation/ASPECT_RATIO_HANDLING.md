# Mixed Aspect Ratio Handling - Already Fixed! ✅

## The Problem

When users upload different screenshots (landscape, portrait, square) in Custom Video Builder, FFmpeg would crash or distort videos during concatenation if Scene 1 is 1920×1080 landscape and Scene 2 is a vertical mobile screenshot.

## The Solution (Already Implemented!)

The system **already handles this correctly** using FFmpeg's `scale` + `pad` filters to force uniform canvas resolution.

### How It Works

**Location:** `server/src/services/video/video.service.js` → `buildScaleFilter()`

```javascript
// For horizontal/square videos (16:9 or 1:1):
scale=1920:1080:force_original_aspect_ratio=decrease,
pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=black
```

**What this does:**
1. **`scale=1920:1080:force_original_aspect_ratio=decrease`**
   - Scales image to FIT INSIDE 1920×1080 canvas
   - Preserves aspect ratio
   - Will be SMALLER than canvas if aspect doesn't match

2. **`pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=black`**
   - Adds black bars (letterbox/pillarbox) to fill remaining space
   - Centers the image: `(ow-iw)/2` = horizontal center, `(oh-ih)/2` = vertical center
   - Final output is ALWAYS exactly 1920×1080

### Example Scenarios

#### Scenario 1: Landscape Screenshot (1920×1080)
- Input: 1920×1080 → Scale: no change → Pad: no bars needed
- Output: 1920×1080 (perfect fit)

#### Scenario 2: Vertical Phone (1080×1920)
- Input: 1080×1920 → Scale: 608×1080 → Pad: +656px black bars on sides
- Output: 1920×1080 with pillarbox

#### Scenario 3: Square Instagram (1080×1080)
- Input: 1080×1080 → Scale: 1080×1080 → Pad: +420px black bars on sides
- Output: 1920×1080 with pillarbox

#### Scenario 4: Ultrawide (2560×1080)
- Input: 2560×1080 → Scale: 1920×810 → Pad: +135px black bars top/bottom
- Output: 1920×1080 with letterbox

### Where It's Applied

1. **`renderImageClip()`** - Static images
2. **`renderVideoClip()`** - Video files  
3. **`renderKenBurnsClip()`** - Images with pan/zoom
4. **`renderPrimitiveClip()`** - Graphics (stats, charts, quotes)

**All scene types** go through this normalization before concatenation!

### FFmpeg Concat Flow

```
Scene 1 (1920×1080 landscape) → normalize → 1920×1080.mp4
Scene 2 (1080×1920 portrait)  → normalize → 1920×1080.mp4 (with pillarbox)
Scene 3 (1080×1080 square)    → normalize → 1920×1080.mp4 (with pillarbox)
                                    ↓
                    FFmpeg concat demuxer (copy codec)
                                    ↓
                            Final video: 1920×1080
                          (no re-encoding needed!)
```

## Why It Doesn't Crash

✅ **Every clip is exactly 1920×1080** before concat
✅ **Same frame rate** (30fps default)
✅ **Same pixel format** (yuv420p)
✅ **Same codec** (libx264)
✅ **Concat demuxer uses copy mode** (no re-encoding, just file concatenation)

## Vertical Video Mode (9:16)

For vertical videos (TikTok/Reels/Shorts), the system uses a **different strategy**:

```javascript
// Blur background + overlay sharp foreground
[bg]scale=1080:1920:force_original_aspect_ratio=increase,
    crop=1080:1920,
    boxblur=luma_radius=20:chroma_radius=20[blurred];
[fg]scale=-2:1920[sharp];
[blurred][sharp]overlay=(W-w)/2:(H-h)/2
```

This fills the entire 9:16 canvas without black bars by using a blurred version of the image as background.

## Configuration

Aspect ratio and resolution are controlled by **video mode config**:

### Documentary Mode (Default)
- Resolution: 1920×1080 (16:9)
- FPS: 30
- Preset: medium
- CRF: 23

### Shorts Mode (Vertical)
- Resolution: 1080×1920 (9:16)  
- FPS: 30
- Preset: medium
- CRF: 23

## Custom Video Builder Support

**Custom uploads automatically normalized:**
- User uploads 1080×1920 phone screenshot → normalized to 1920×1080 with black bars
- User uploads 3840×2160 4K image → scaled down to 1920×1080
- User uploads 640×480 old photo → scaled up to fit, padded to 1920×1080

**No crashes, no distortion, no manual work required!** ✅

## Testing

To verify this works:
1. Create custom video with mixed aspect ratios:
   - Scene 1: Landscape screenshot (1920×1080)
   - Scene 2: Portrait phone screenshot (1080×1920)
   - Scene 3: Square image (1000×1000)
2. Generate video
3. Result: Smooth playback, all scenes normalized to 1920×1080

## Technical Notes

### Why "decrease" instead of "increase"?

- **`decrease`**: Fits ENTIRE image inside canvas (may add black bars)
  - ✅ No cropping, full image visible
  - ✅ Works for all aspect ratios
  - ⚠️ May have black bars

- **`increase`**: Zooms to FILL canvas (crops edges)
  - ❌ Crops important content
  - ❌ Loses context
  - ✅ No black bars

For user-uploaded screenshots, **showing the full image is more important than avoiding black bars**.

### Alternative: Blur Background (Like Shorts Mode)

Could be added as an option:
```javascript
// Use blurred version as background
[bg]scale=1920:1080:force_original_aspect_ratio=increase,
    crop=1920:1080,
    boxblur=luma_radius=20:chroma_radius=20[blurred];
[fg]scale=-2:1080[sharp];
[blurred][sharp]overlay=(W-w)/2:(H-h)/2
```

This would eliminate black bars while showing full image.

## Status

✅ **ALREADY IMPLEMENTED AND WORKING**

No changes needed! The system already handles mixed aspect ratios correctly through uniform canvas normalization with padding.

## Future Enhancements

Optional additions:
- [ ] User choice: "Black bars" vs "Blur background"
- [ ] Auto-detect if blur looks better (no black bars for portraits)
- [ ] Smart crop for specific content types (faces, objects)
- [ ] Per-scene aspect ratio override
