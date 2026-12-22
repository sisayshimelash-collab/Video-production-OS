# 🚀 Custom Video Builder - Quick Start

## Ready to Use!

Your custom video builder is **complete and ready to use**! 🎉

---

## Start the Application

### 1. Start Backend
```bash
cd server
npm start
```

**Expected:**
```
[INFO] Video Production OS server running on http://localhost:3001
[INFO] Ready to accept jobs
```

### 2. Start Frontend
```bash
cd client
npm run dev
```

**Expected:**
```
VITE ready in XXX ms
➜ Local: http://localhost:5173
```

---

## Create Your First Custom Video

### Step 1: Navigate to Custom Tab
1. Open http://localhost:5173
2. Login with your account
3. Click the **"Custom 🎬"** tab

### Step 2: Add Scenes
For each scene:
1. **Enter text** (your narration)
   - Example: "Welcome to my tutorial on how to use this app"
2. **Upload a file** (image or video)
   - Click the upload area
   - Select an image (jpg, png) or video (mp4)
   - Wait for upload to complete (green checkmark)

### Step 3: Add More Scenes
- Click **"+ Add Scene"** button
- Repeat Step 2 for each new scene
- You can add up to 50 scenes!

### Step 4: Generate Video
1. Review all your scenes
2. Click **"Generate Video"** button
3. Watch the progress bar
4. Wait for completion (usually 1-3 minutes)

### Step 5: View Your Video
1. You'll see: "Video generated successfully! Check the Video Library."
2. Click **"Library 📚"** tab
3. Your custom video is there!
4. Click to preview or download

---

## Example: Create a Tutorial

Let's create a simple "App Tutorial" video:

### Scene 1: Welcome Screen
- **Text:** "Welcome to our app! Let me show you how to get started."
- **Upload:** Screenshot of your app's home screen

### Scene 2: Main Feature
- **Text:** "Here's our main feature. Click this button to create something new."
- **Upload:** Screenshot showing the main button

### Scene 3: Settings
- **Text:** "You can customize everything in the settings menu."
- **Upload:** Screenshot of settings page

### Scene 4: Thank You
- **Text:** "That's it! Thanks for watching this tutorial."
- **Upload:** Thank you image or logo

**Click "Generate Video" → Wait → Done!** 🎬

---

## Tips for Best Results

### ✅ DO:
- Use clear, concise narration text
- Upload high-quality images (1920x1080 recommended)
- Keep each scene's text under 500 characters
- Test with 2-3 scenes first
- Use relevant visuals for each scene

### ❌ DON'T:
- Use very long text (over 2000 characters)
- Upload corrupted or invalid files
- Mix unrelated scenes together
- Upload files larger than 500MB

---

## Supported File Types

### Images ✅
- JPG / JPEG
- PNG
- GIF
- WEBP

### Videos ✅
- MP4
- MOV
- AVI
- MKV
- WEBM

### Max File Size
- 500MB per file

---

## Use Cases

### 🎓 Educational Content
- Tutorial videos
- How-to guides
- Course materials
- Step-by-step instructions

### 💼 Business
- Product demos
- Company presentations
- Training materials
- Marketing videos

### 💻 Tech
- App tutorials
- Software demos
- Feature showcases
- API documentation

### 📱 Social Media
- Instagram stories
- TikTok tutorials
- YouTube shorts
- LinkedIn posts

---

## Troubleshooting

### "Failed to upload file"
- Check file type is supported
- Check file size is under 500MB
- Try a different file
- Check server logs

### "Generation failed"
- Check all scenes have text (minimum 5 characters)
- Check all scenes have uploaded files
- Check server is running
- Review server logs for errors

### Video not appearing in library
- Wait a moment (refresh)
- Check generation completed successfully
- Look for "COMPLETE" status
- Check database connection

### Upload stuck at "Uploading..."
- Check internet connection
- Try smaller file
- Restart server
- Clear browser cache

---

## Advanced Features

### Voice Selection
Before generating, you can optionally:
- Choose TTS voice model
- Select TTS provider
- Configure voice settings

### Database Persistence
- All videos automatically saved
- Access from any device
- Never lose your work
- User isolation (private videos)

### Batch Creation
- Create multiple videos
- Use same scenes with different text
- Duplicate and modify
- Template reuse

---

## Performance

### Generation Time
- **2-3 scenes:** ~1 minute
- **5-10 scenes:** ~2-3 minutes
- **10+ scenes:** ~5-10 minutes

### Factors Affecting Speed
- Number of scenes
- File sizes
- TTS generation
- Server resources

---

## Next Steps

### Once You're Comfortable:
1. **Create longer videos** (10+ scenes)
2. **Try different content types** (tutorials, demos, presentations)
3. **Experiment with voice models** (different narration styles)
4. **Share videos** (download and publish)

### Advanced Users:
1. **Use templates** (save scene arrangements)
2. **Batch operations** (create multiple videos)
3. **API integration** (automate video creation)
4. **Custom workflows** (integrate with your tools)

---

## Support

### Need Help?
- Check the main documentation: `CUSTOM_VIDEO_BUILDER_COMPLETE.md`
- Review server logs: `server/logs/`
- Check browser console for errors
- Test with simple 1-scene video first

### Common Issues
- File upload: Check permissions
- Generation: Check server resources
- Preview: Check video file exists
- Database: Check MySQL connection

---

## 🎉 You're Ready!

Open the app, click "Custom", and start creating amazing videos! 

**Have fun! 🚀**
