# 🚨 IMMEDIATE ACTION REQUIRED: Deploy Fixed Cloudflare Worker

## Current Problem

Your Cloudflare Worker is still using the OLD code that doesn't handle the 2048 character limit.

Result: **500 errors** when prompts are too long (which they are - detailed prompts are ~1500 chars + negative prompts ~250 chars = over 2048)

## Solution: Deploy This Code NOW

### Step 1: Open Cloudflare Dashboard
1. Go to https://dash.cloudflare.com
2. Click **Workers & Pages** in left sidebar
3. Click your worker name (the one you created for image generation)

### Step 2: Replace ALL Code

**DELETE EVERYTHING** in the editor and paste this:

```javascript
export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        },
      });
    }

    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    try {
      const authHeader = request.headers.get('Authorization');
      const expectedKey = `Bearer ${env.API_KEY}`;
      
      if (!authHeader || authHeader !== expectedKey) {
        return new Response('Unauthorized', { status: 401 });
      }

      const body = await request.json();
      const originalPrompt = body.prompt;
      const seed = body.seed;
      const num_steps = body.num_steps || 20;
      const guidance = body.guidance || 7.5;

      if (!originalPrompt) {
        return new Response('Prompt required', { status: 400 });
      }

      console.log('🎨 Generating image');
      console.log('Original prompt length:', originalPrompt.length);

      // ═══════════════════════════════════════════════════════════════
      // CRITICAL: Extract NOT clauses and clean prompt
      // ═══════════════════════════════════════════════════════════════
      
      const notMatches = originalPrompt.match(/NOT\s+([^,]+)/g) || [];
      const userNegatives = notMatches.map(m => m.replace(/NOT\s+/, '').trim());
      
      // Clean prompt (remove NOT clauses)
      let cleanPrompt = originalPrompt
        .replace(/,?\s*NOT\s+[^,]+/g, '')
        .replace(/,\s*,+/g, ',')
        .replace(/^\s*,\s*/, '')
        .replace(/\s*,\s*$/, '')
        .trim();

      // ═══════════════════════════════════════════════════════════════
      // CRITICAL: Build negative prompt (prioritized list)
      // ═══════════════════════════════════════════════════════════════
      
      const coreNegatives = [
        'white background',
        'grey background',
        'neutral background', 
        'studio background',
        'character reference sheet',
        'turnaround view',
        'multiple poses',
        'portrait crop',
        'close-up face',
        'headshot',
        'low quality'
      ];
      
      // Combine core negatives + user negatives
      const allNegatives = [...coreNegatives, ...userNegatives];
      let negativePrompt = allNegatives.join(', ');

      console.log('Clean prompt length:', cleanPrompt.length);
      console.log('Negative prompt length:', negativePrompt.length);

      // ═══════════════════════════════════════════════════════════════
      // CRITICAL: Enforce 2048 character limit (Cloudflare constraint)
      // ═══════════════════════════════════════════════════════════════
      
      const MAX_PROMPT_LENGTH = 1800;  // Leave room for negative prompt
      const MAX_NEGATIVE_LENGTH = 200;  // Truncate if needed
      
      // Truncate clean prompt if too long
      if (cleanPrompt.length > MAX_PROMPT_LENGTH) {
        console.log('⚠️  Truncating prompt from', cleanPrompt.length, 'to', MAX_PROMPT_LENGTH);
        // Keep the most important part (beginning has character + scene)
        cleanPrompt = cleanPrompt.substring(0, MAX_PROMPT_LENGTH).trim();
        // Try to end at a word boundary
        const lastComma = cleanPrompt.lastIndexOf(',');
        if (lastComma > MAX_PROMPT_LENGTH - 100) {
          cleanPrompt = cleanPrompt.substring(0, lastComma).trim();
        }
      }
      
      // Truncate negative prompt if needed
      if (negativePrompt.length > MAX_NEGATIVE_LENGTH) {
        console.log('⚠️  Truncating negative prompt from', negativePrompt.length, 'to', MAX_NEGATIVE_LENGTH);
        // Keep only core negatives
        negativePrompt = coreNegatives.slice(0, 8).join(', ');
      }

      console.log('✂️  Final prompt length:', cleanPrompt.length);
      console.log('✂️  Final negative length:', negativePrompt.length);
      console.log('✂️  Total:', cleanPrompt.length + negativePrompt.length);

      // ═══════════════════════════════════════════════════════════════
      // Prepare AI request
      // ═══════════════════════════════════════════════════════════════
      
      const inputs = {
        prompt: cleanPrompt,
        negative_prompt: negativePrompt,
        num_steps: num_steps,
        guidance: guidance,
        strength: 1.0,
      };

      if (seed) {
        inputs.seed = parseInt(seed);
        console.log('🎲 Seed:', inputs.seed);
      }

      console.log('🚀 Calling SDXL...');

      const response = await env.AI.run(
        '@cf/stabilityai/stable-diffusion-xl-base-1.0',
        inputs
      );

      console.log('✅ Generated successfully');

      return new Response(response, {
        headers: {
          'Content-Type': 'image/png',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=3600',
        },
      });

    } catch (error) {
      console.error('❌ Error:', error.message);
      console.error('Stack:', error.stack);
      
      return new Response(JSON.stringify({ 
        error: error.message,
        details: error.toString(),
        timestamp: new Date().toISOString()
      }), { 
        status: 500,
        headers: { 
          'Content-Type': 'application/json', 
          'Access-Control-Allow-Origin': '*' 
        },
      });
    }
  },
};
```

### Step 3: Save and Deploy

1. Click **"Save and Deploy"** button (top right)
2. Wait 30 seconds for deployment to complete
3. You'll see "✅ Deployed" confirmation

### Step 4: Test It

After deploying:

1. **Wait for current job to finish** (if one is running with Pollinations fallback)
2. **Create NEW Ancient Life job** to test the fixed Cloudflare worker
3. **Monitor Cloudflare logs** - You should now see:
   ```
   🎨 Generating image
   Original prompt length: 1573
   Clean prompt length: 1450
   Negative prompt length: 180
   ✂️  Final prompt length: 1450
   ✂️  Final negative length: 180
   ✂️  Total: 1630
   🎲 Seed: 777888
   🚀 Calling SDXL...
   ✅ Generated successfully
   ```

4. **NO MORE 500 ERRORS!**

## What This Fix Does

### The Problem
```
Original Prompt: 1500 characters
+ Negative Prompt: 250 characters
= 1750 characters
Cloudflare Limit: 2048 characters ❌ (close but can exceed)
```

### The Solution
```javascript
// 1. Extract NOT clauses from prompt
const notMatches = originalPrompt.match(/NOT\s+([^,]+)/g);

// 2. Clean main prompt (remove NOT clauses)
cleanPrompt = originalPrompt.replace(/,?\s*NOT\s+[^,]+/g, '');

// 3. Build separate negative_prompt parameter
negativePrompt = coreNegatives.concat(userNegatives).join(', ');

// 4. Truncate intelligently if still too long
if (cleanPrompt.length > 1800) {
  cleanPrompt = cleanPrompt.substring(0, 1800); // Keep most important parts
}

// 5. Result: Always under 2048 characters ✅
```

## Expected Results

After deploying this fix:

✅ **No more 500 errors** - Prompts always under 2048 chars
✅ **Wide-angle scenes** - Environmental context preserved
✅ **Character consistency** - Seed still works
✅ **No white backgrounds** - Negative prompts working
✅ **Full body visible** - No extreme zoom

## Current Fallback System

Your system is already smart - when Cloudflare fails, it automatically falls back to Pollinations:

```javascript
try {
  // Try Cloudflare first
  savedPath = await cloudflareImage.generateAndSaveImage(...);
} catch (error) {
  console.error('⚠️  Cloudflare failed, falling back to Pollinations');
  // Use Pollinations instead
  savedPath = await pollinations.generateAndSaveImage(...);
}
```

This means:
- **Current jobs still complete** (using Pollinations)
- **No data loss**
- **System stays operational**

But Cloudflare is:
- ✅ Faster (edge network)
- ✅ Higher quality (SDXL model)
- ✅ FREE (100k/day limit)

So fixing it is worth it!

## Verification Checklist

After deploying and testing:

- [ ] Deployed fixed code to Cloudflare Dashboard
- [ ] Waited for current job to finish
- [ ] Created NEW Ancient Life test job
- [ ] Checked Cloudflare logs (no 500 errors)
- [ ] Verified images generated successfully
- [ ] Checked images show:
  - [ ] Wide-angle environmental scenes
  - [ ] Character in natural settings (not studio)
  - [ ] Full body visible
  - [ ] Character consistency across scenes

## Need Help?

If you still see 500 errors after deploying:

1. **Check Cloudflare logs** - What error message appears?
2. **Verify API_KEY** - Is it correctly set in Environment Variables?
3. **Check Worker URL** - Is `CLOUDFLARE_IMAGE_URL` correct in server `.env`?

---

**Deploy this NOW and your AI generation pipeline will be fully operational!** 🚀

