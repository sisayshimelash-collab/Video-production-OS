# Quick Start - Multi-User Visay

## 🚀 Start the Application

```bash
# Terminal 1: Start backend
cd server
npm start

# Terminal 2: Start frontend
cd client
npm run dev
```

## 👥 User Access

### First Time Setup
1. Open browser → `http://localhost:5173`
2. Click "Get Started" or "Sign Up"
3. Fill registration form:
   - Email
   - Username
   - Full Name
   - Password (min 8 chars, uppercase, lowercase, number, special char)
4. Click "Create Account"
5. Automatically logged in → Dashboard

### Existing User Login
1. Open browser → `http://localhost:5173`
2. Click "Sign In"
3. Enter email and password
4. Click "Sign In" → Dashboard

### Primary User Credentials
```
Email: sisufr@gmail.com
Username: sis
Password: [your existing password]
```
This user owns all the pre-existing data (18 niches, 54 content, etc.)

## 🎯 What to Expect

### New User Experience
When you register a new account, you'll see:
- ✅ Empty Dashboard (no videos)
- ✅ "Create Your First Niche" prompt
- ✅ No content in Content Library
- ✅ No music in Music Library
- ✅ No custom voices
- ✅ Complete blank slate to build your own workspace

### Existing User (sisufr@gmail.com)
When primary user logs in, they'll see:
- ✅ 18 existing niches
- ✅ 54 content items
- ✅ 14 music tracks
- ✅ 7 custom voices
- ✅ Video generation history
- ✅ All their previous work intact

## 📝 Common Workflows

### Create Your First Niche
1. Dashboard → Click "Niches" or "+" button
2. Fill in:
   - Name (e.g., "AI Technology")
   - Icon (emoji, e.g., 🤖)
   - Description
   - Video mode (documentary/dynamic/podcast)
   - Prompts (script, themes, sources)
3. Save → Niche created!

### Upload Music
1. Dashboard → Click "Music Library"
2. Click "Upload Music" button
3. Select MP3/WAV file
4. Fill in metadata:
   - Name
   - Genre
   - Mood (epic/calm/tense/inspiring)
   - Energy (low/medium/high/very_high)
   - BPM (optional)
5. Save → Music available for videos

### Create Custom Voice
1. Dashboard → Click "Voice Management"
2. Click "Add Custom Voice"
3. Choose provider:
   - Edge TTS (free, many options)
   - Fish Audio (requires API key)
4. Select voice from dropdown
5. Test voice with preview
6. Save → Voice available for videos

### Generate Video
1. Dashboard → Click "Generate Video" or Job Manager
2. Select your niche
3. Choose content pillar (optional)
4. Script generation will use:
   - Your niche's prompts
   - Your custom voice (if configured)
   - Your music (if linked to niche)
5. Monitor progress in Job Status
6. View completed video in Video Library

## 🔑 API Token Management

### Automatic Token Refresh
- Access tokens expire after 15 minutes
- System automatically refreshes before expiry
- You stay logged in seamlessly

### Manual Logout
- Click user menu (top right)
- Click "Logout"
- Tokens cleared, redirected to landing page

### Session Persistence
- Login survives page refresh
- Tokens stored in localStorage
- Automatic re-authentication on app load

## 🔒 Security Features Active

- ✅ All API endpoints require authentication
- ✅ Passwords hashed with bcrypt
- ✅ JWT tokens with expiry
- ✅ Rate limiting on login/register
- ✅ User data completely isolated
- ✅ Cannot access other users' data
- ✅ Secure video streaming with auth

## ⚠️ Troubleshooting

### "Authentication required" Error
**Solution**: Token expired or invalid
1. Logout
2. Login again
3. If persists, clear localStorage and retry

### Can't See My Data
**Solution**: Verify you're logged in as correct user
1. Check user email in top-right menu
2. Logout and login with correct credentials

### New User Sees Old Data
**Solution**: This should NOT happen (it's a bug if it does)
1. Check browser localStorage → should have your token
2. Clear localStorage and login again
3. If still seeing wrong data, report issue

### Video Won't Play/Download
**Solution**: Authentication issue
1. Ensure you're logged in
2. Token must be valid (check console for errors)
3. Try logout → login → retry

### Page Refresh Logs Me Out
**Solution**: This should NOT happen (it's a bug if it does)
1. Check AuthContext initialization
2. Verify localStorage has refreshToken
3. Check console for errors during token refresh

## 📊 Data Isolation Verification

### Test 1: Register Two Users
```
User A: alice@example.com
User B: bob@example.com

Alice creates niche "Tech News"
Bob should NOT see "Tech News"

Bob creates niche "Fitness Tips"
Alice should NOT see "Fitness Tips"
```

### Test 2: API Direct Access
```bash
# Login as Alice, get her niche ID (e.g., id=5)
# Copy Alice's niche ID

# Login as Bob
# Try to access Alice's niche via API
GET /api/niches/5
→ Should return 404 or "Not Found"
```

### Test 3: Video Access
```
Alice generates video → Bob cannot play/download it
Bob generates video → Alice cannot play/download it
Each user only sees their own videos
```

## 🎉 Success Indicators

You know multi-user is working correctly when:
1. ✅ New users start with empty workspace
2. ✅ Each user's data is private and isolated
3. ✅ Cannot access other users' resources via API
4. ✅ Videos require authentication to view/download
5. ✅ Page refresh doesn't log you out
6. ✅ Token auto-refreshes transparently

## 📞 Need Help?

Check these docs:
- `COMPLETE_MULTI_USER_IMPLEMENTATION.md` - Full technical details
- `MULTI_USER_ISOLATION_COMPLETE.md` - Data isolation architecture
- `TEST_MULTI_USER_ISOLATION.md` - Detailed testing guide
- `AUTH_IMPLEMENTATION_STATUS.md` - Authentication system details

---

**You're all set! Enjoy your multi-user Visay experience! 🚀**
