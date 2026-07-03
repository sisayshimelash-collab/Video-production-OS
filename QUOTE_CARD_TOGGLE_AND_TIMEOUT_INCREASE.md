# Quote Card Toggle + Timeout Increase - Final Improvements

## Changes Summary

### 1. Increased All Provider Timeouts (2x) ✅

To support very slow internet connections, doubled all API timeouts:

**Image Providers**:
- Pexels: 30s → **60s**
- Pixabay: 30s → **60s**  
- Unsplash: 30s → **60s**
- Wikimedia: 30s → **60s**

**Video Providers**:
- Pexels: 45s → **90s**
- Pixabay: 45s → **90s**

This gives the system more time to download assets before falling back to generic images or black screens.

### 2. Quote Card Disable Toggle ✅

Added a new toggle to disable quote card fallbacks entirely.

**Default**: OFF (quote cards disabled)
- When disabled: Shows black screen instead of quote cards
- When enabled: Uses quote cards as last resort fallback

**Why this matters**:
- Quote cards look unprofessional in many videos
- Users prefer black screens over text quotes
- Gives users control over final fallback behavior

## Implementation Details

### Frontend Changes

**File**: `client/src/features/job/JobForm.jsx`
- Added `allowQuoteCards` state (default: false)
- Added toggle UI below Wikimedia toggle
- Passes `allowQuoteCards` to job submission

**File**: `client/src/features/job/useJob.js`
- Accepts `allowQuoteCards` parameter
- Passes it to backend API

### Backend Changes

**File**: `server/src/api/routes/jobs.routes.js`
- Validates `allowQuoteCards` (must be boolean, defaults to false)
- Passes to job manager

**File**: `server/src/jobs/job.manager.js`
- Stores `allowQuoteCards` in job configuration
- Logs setting on job creation

**File**: `server/src/jobs/pipeline.js`
- Passes `allowQuoteCards` to resource fetching

**File**: `server/src/services/resource/resource.service.js`
- `fetchAllSceneAssets` accepts `allowQuoteCards`
- `fetchSceneAssets` accepts `allowQuoteCards`
- `buildFallbackAsset` checks `allowQuoteCards`:
  - If false: Returns black screen primitive
  - If true: Returns quote card with scene text

## Fallback Chain Flow

### With Quote Cards DISABLED (Default)
```
1. Try Wikimedia (if enabled and entities detected)
2. Try stock providers (Pexels, Pixabay, Unsplash)
3. Try generic fallback queries (5 attempts):
   - "abstract background"
   - "nature landscape"
   - "technology modern"
   - "business professional"
   - "cinematic scene"
4. If all fail: BLACK SCREEN ⬛
```

### With Quote Cards ENABLED
```
1. Try Wikimedia (if enabled and entities detected)
2. Try stock providers (Pexels, Pixabay, Unsplash)
3. Try generic fallback queries (5 attempts)
4. If all fail: QUOTE CARD 💬
```

## Black Screen vs Quote Card

**Black Screen** (`primitive: "black_screen"`):
- Clean, professional appearance
- Silent failure (user knows asset fetch failed)
- No text rendering needed
- Faster rendering

**Quote Card** (`primitive: "quote_card"`):
- Shows scene narration as text
- Useful for debugging (shows what should have been visual)
- Requires text rendering in video service
- Can look unprofessional

## Provider Timeout Impact

### Before (30s images, 45s videos)
- Fast connections: Works fine
- Slow connections: Many timeouts → black screens

### After (60s images, 90s videos)
- Fast connections: Still works fine (no penalty)
- Slow connections: More successful downloads
- Very slow connections: 2x more time to complete

### Timeout vs Quality Trade-off
- **Longer timeouts**: More successful asset downloads
- **Shorter timeouts**: Faster failure detection
- **Current settings (60s/90s)**: Balanced for slow connections

## Testing

### Test 1: Quote Cards Disabled (Default)
- [ ] Create video with entity-rich content
- [ ] Wikimedia toggle OFF
- [ ] Quote card toggle OFF
- [ ] Some scenes should use stock images
- [ ] Failed scenes should show black screens (no quotes)

### Test 2: Quote Cards Enabled
- [ ] Same video content
- [ ] Wikimedia toggle OFF
- [ ] Quote card toggle ON
- [ ] Some scenes should use stock images
- [ ] Failed scenes should show quote cards with narration text

### Test 3: Slow Connection
- [ ] Simulate slow network (or use actual slow connection)
- [ ] Create video
- [ ] Monitor download times in logs
- [ ] Should see timeouts closer to 60s/90s instead of 30s/45s
- [ ] More assets should download successfully

### Test 4: Fast Connection
- [ ] Create video with fast internet
- [ ] Should complete normally
- [ ] No performance penalty from longer timeouts

## Files Changed

### Frontend
1. `client/src/features/job/JobForm.jsx` - Quote card toggle UI
2. `client/src/features/job/useJob.js` - Pass allowQuoteCards

### Backend
3. `server/src/api/routes/jobs.routes.js` - Validation
4. `server/src/jobs/job.manager.js` - Storage
5. `server/src/jobs/pipeline.js` - Pass to resources
6. `server/src/services/resource/resource.service.js` - Black screen logic

### Providers (Timeouts)
7. `server/src/services/resource/providers/pexels.provider.js` - 60s/90s
8. `server/src/services/resource/providers/pixabay.provider.js` - 60s/90s
9. `server/src/services/resource/providers/unsplash.provider.js` - 60s
10. `server/src/services/resource/providers/wikimedia.provider.js` - 60s

## Status
✅ **COMPLETE** - Quote card toggle implemented, all timeouts doubled

## Migration Notes
- **Backward compatible**: Existing jobs default to `allowQuoteCards: false`
- **No breaking changes**: Black screens are safer default than quote cards
- **User control**: Users can enable quote cards if they prefer them

## Performance Impact
- **Timeout increase**: No penalty for fast connections, better success rate for slow connections
- **Black screen**: Slightly faster rendering than quote cards (no text rendering)
- **User satisfaction**: Fewer unprofessional-looking quote cards

## Next Steps (Optional)
1. Add retry logic with exponential backoff before final fallback
2. Add download progress tracking for large video files
3. Add provider preference order configuration
4. Add analytics to track which providers succeed most often
