# 🎬 Visual Video Editor - Quick Start Guide

## What's New?

You can now **visually edit videos** with a timeline and draggable handles - just like professional video editors!

---

## How to Use

### 1. Upload a Video
1. Go to **Custom Videos** tab
2. Add narration text to a scene
3. Upload a video file (MP4, MOV, etc.)
4. 🎬 **Visual editor appears automatically!**

### 2. Preview Your Video
- Click the ▶️ **Play button** to watch
- Click anywhere on the **timeline** to jump to that moment
- The **amber line** shows current playback position

### 3. Trim Your Video

**Drag the Handles:**
- 🟢 **Green handle (left)** = Trim start
  - Everything before this is cut out
- 🔴 **Red handle (right)** = Trim end
  - Everything after this is cut out

**Visual Feedback:**
- Gray areas = Trimmed out (won't appear in final video)
- Colored area = What you keep
- Handles show bracket icons `[` and `]` when hovered

### 4. Adjust Playback Speed
- Use the **speed slider** below timeline
- 0.5x = Slow motion (half speed)
- 1.0x = Normal speed
- 2.0x = Fast forward (double speed)

### 5. Quick Navigation
- ⏪ **Jump to Start** - Go to trim start point
- ⏩ **Jump to End** - Go to trim end point
- Current time display shows **MM:SS** format

### 6. Generate Your Video
- Settings are saved automatically as you edit
- Click **Generate Video** when ready
- Trim and speed applied during rendering!

---

## Tips & Tricks

### For Best Results
✅ **Watch first** - Play video once to see what needs trimming
✅ **Drag handles slowly** - Video updates in real-time as you drag
✅ **Use jump buttons** - Quickly verify trim points
✅ **Combine with speed** - Trim unwanted parts + speed up slow sections

### Common Tasks

**Remove intro/outro:**
- Drag 🟢 green handle to skip intro
- Drag 🔴 red handle to remove outro

**Extract a clip:**
- Drag 🟢 to where clip starts
- Drag 🔴 to where clip ends
- Only this section will be used!

**Speed up boring parts:**
- Set trim points if needed
- Adjust speed slider to 1.5x or 2.0x
- Perfect for tutorials and walkthroughs!

**Slow motion effect:**
- Keep full video (no trim)
- Set speed to 0.5x or 0.7x
- Creates dramatic slow-mo effect

---

## Visual Guide

```
Timeline Structure:
┌────────────────────────────────────────────────┐
│ [GRAY]  │  [COLORED ACTIVE REGION]  │ [GRAY]  │
│  CUT   │      KEEP THIS PART       │  CUT    │
│ ▲ 🟢         ● Current Time       🔴 ▲         │
│  START                              END        │
└────────────────────────────────────────────────┘
   0:00    Time markers show trim values   0:30
```

**Color Meanings:**
- 🟢 Green = Trim start point
- 🔴 Red = Trim end point
- 🟡 Amber = Current playback position
- 🎨 Colored = Active region (what you keep)
- ⬛ Gray = Trimmed out (removed from final video)

---

## Keyboard & Mouse

### Mouse Actions
- **Click timeline** - Seek to that position
- **Click handle** - Start dragging
- **Drag handle** - Adjust trim point
- **Release mouse** - Stop dragging
- **Click video overlay** - Play/pause

### Works Great With:
- 🖱️ Mouse
- 🖐️ Trackpad  
- 🖊️ Touch screen
- 🎮 Graphics tablet

---

## Examples

### Example 1: Tutorial Video
**Goal:** Remove silent intro and speed up demo

**Steps:**
1. Upload tutorial video
2. Play to find where talking starts (e.g., 3 seconds)
3. Drag 🟢 green handle to 3 second mark
4. Set speed to 1.3x for pacing
5. Generate!

**Result:** No dead air, better pacing ✅

---

### Example 2: Product Demo
**Goal:** Extract only the best 10 seconds

**Steps:**
1. Upload product video
2. Find perfect moment (e.g., 15-25 seconds)
3. Drag 🟢 to 15 seconds
4. Drag 🔴 to 25 seconds
5. Keep speed at 1.0x
6. Generate!

**Result:** Perfect 10-second showcase ✅

---

### Example 3: Action Sequence
**Goal:** Slow motion highlight reel

**Steps:**
1. Upload action footage
2. Trim to key moments
3. Set speed to 0.5x (half speed)
4. Generate!

**Result:** Epic slow-mo effect ✅

---

## Multiple Scenes

Each scene has its **own video editor**:
- Scene 1: Trim intro video
- Scene 2: Speed up middle section
- Scene 3: Slow motion finale
- All independent controls!

---

## What Gets Applied

### During Editing
- ✅ Visual preview updates
- ✅ Playback controls work
- ✅ Real-time feedback
- ❌ **NOT** applied to file yet

### During Generation
- ✅ FFmpeg processes trim
- ✅ FFmpeg applies speed
- ✅ Final video has edits baked in
- ✅ Original file unchanged

**Your uploaded files are never modified!**

---

## Troubleshooting

### Video Won't Load
**Problem:** Black screen or loading spinner

**Solutions:**
1. Wait 5-10 seconds (large files take time)
2. Check file format (MP4 works best)
3. Ensure file is under 500MB
4. Try re-uploading the file

---

### Can't Drag Handles
**Problem:** Handles don't move

**Solutions:**
1. Make sure video loaded first (wait for preview)
2. Don't drag while video is generating
3. Click handle directly (not timeline)
4. Try refreshing page

---

### Wrong Trim Applied
**Problem:** Final video has different trim than expected

**Solutions:**
1. Check time markers on timeline (shows actual values)
2. Use jump buttons to verify trim points
3. Watch preview before generating
4. Values are in seconds (not frames)

---

### Speed Sounds Weird
**Problem:** Audio pitch changes with speed

**This is normal FFmpeg behavior:**
- Faster speed → Higher pitch
- Slower speed → Lower pitch
- Can be adjusted in advanced settings (future feature)

---

## Technical Details

### Supported Formats
**Video:**
- MP4 (recommended)
- MOV, AVI, MKV, WEBM

**Codecs:**
- H.264 (best compatibility)
- H.265, VP8, VP9

### File Limits
- Max size: 500MB per video
- Max duration: No limit (tested up to 2 hours)
- Max scenes: 50 scenes per video

### Processing
- Trim: Cuts video at exact timestamps
- Speed: Multiplies frame rate and playback
- Quality: Original quality preserved
- Audio: Speed affects audio pitch

---

## Comparison: Before vs After

### Before (Numeric Inputs Only)
❌ Type numbers blindly
❌ No preview
❌ Guess and check
❌ Multiple attempts needed
❌ Frustrating workflow

### After (Visual Timeline)
✅ See what you're doing
✅ Real-time preview
✅ Drag to edit
✅ Get it right first time
✅ Professional experience

---

## Advanced Usage

### Precise Control
**Want exact timestamps?**
- Timeline provides visual editing
- Speed slider gives 0.1x precision
- Both work together!

### Workflow Tips
1. **First pass:** Use handles to roughly trim
2. **Second pass:** Fine-tune with number inputs (if needed)
3. **Final check:** Watch preview once more
4. **Generate:** Confident in your edit!

### Power User Shortcuts
- Jump buttons = Quick verification
- Timeline click = Fast seeking
- Handle drag = Visual precision
- All together = Maximum efficiency!

---

## FAQ

**Q: Does this replace the old trim inputs?**
A: No! Both exist. Timeline for visual editing, speed slider for precision.

**Q: Can I trim images too?**
A: No, only videos need trimming. Images are always full duration.

**Q: Is my original video modified?**
A: Never! Edits only apply during rendering. Original files untouched.

**Q: Can I undo handle dragging?**
A: Yes! Drag handles back or reload page to reset.

**Q: Does trim affect audio?**
A: Yes, trimmed video portions also remove that audio section.

**Q: Can I trim multiple sections?**
A: Not in one scene, but use multiple scenes for multiple clips!

**Q: Will this slow down my browser?**
A: No, video loads as blob and plays natively. Very efficient!

---

## Getting Help

### In the UI
- 💡 Tips section shows helpful hints
- 📝 Tooltips on buttons explain actions
- ⚠️ Error messages guide troubleshooting

### Documentation
- `VISUAL_TIMELINE_EDITOR_COMPLETE.md` - Full technical guide
- `CUSTOM_VIDEO_WORKFLOW.md` - Overall workflow guide
- `CUSTOM_VIDEO_EDITING_FEATURES.md` - Feature details

---

## Summary

### You Can Now:
✅ Upload videos to any scene
✅ Watch preview with playback controls
✅ Drag timeline handles to trim visually
✅ See real-time updates as you edit
✅ Adjust speed with slider
✅ Generate with precise control

### No More:
❌ Blind guessing
❌ Trial and error
❌ Multiple render attempts
❌ Frustration!

---

**Ready to Create?**

Go to **Custom Videos** → Upload a video → Start editing! 🎬✨

The visual editor appears automatically - no setup needed.

**Happy Editing!** 🚀
