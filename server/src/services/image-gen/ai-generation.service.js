/**
 * ai-generation.service.js
 * 
 * Orchestrates AI image generation for video scenes with character consistency.
 * Uses Pollinations.ai FREE tier (no API key required).
 * 
 * WORKFLOW:
 * 1. Generate character reference once per job (cached)
 * 2. Use consistent seed + detailed prompts for all scenes
 * 3. Maintain character consistency through prompt engineering
 * 
 * INTEGRATION POINTS:
 * - Called from pipeline.js when job.assetSource === 'ai_generated'
 * - Requires scene.imagePrompt (from Gemini in image-gen mode)
 * - Returns same asset shape as resource.service.js (stock mode)
 */

const path = require('path');
const fs = require('fs');
const pollinations = require('./pollinations.provider');
const cloudflareImage = require('./cloudflare-image.provider'); // Cloudflare Workers AI (100k/day FREE)
const { buildDetailedScenePrompt } = require('./scene-prompt-builder'); // NEW: Detailed prompt builder

// Character reference cache directory
const CHARACTER_CACHE_DIR = path.join(__dirname, '../../../storage/character-refs');

if (!fs.existsSync(CHARACTER_CACHE_DIR)) {
  fs.mkdirSync(CHARACTER_CACHE_DIR, { recursive: true });
}

/**
 * Ensures a character reference image exists for this job.
 * Generates once and caches for consistency across all scenes.
 * 
 * @param {object} job - Expects job.id, job.characterDescription, job.characterSeed
 * @returns {Promise<{seed: number, description: string, imagePath: string|null}>}
 */
async function ensureCharacterReference(job) {
  const cachePath = path.join(CHARACTER_CACHE_DIR, `${job.id}.json`);
  
  // Check cache first (for job resume/retry)
  if (fs.existsSync(cachePath)) {
    const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
    console.log(`[ai-generation] ♻️  Reusing cached character for job ${job.id}`);
    return cached;
  }

  if (!job.characterDescription) {
    console.error('[ai-generation] ❌ job.characterDescription required for AI generation');
    return { seed: null, description: null, imagePath: null };
  }

  // Generate character seed (consistent across all scenes in this job)
  const seed = job.characterSeed || Math.floor(Math.random() * 2147483647);
  
  console.log(`[ai-generation] 🎨 Generating character reference for job ${job.id}...`);
  console.log(`[ai-generation]    Description: ${job.characterDescription.slice(0, 100)}...`);
  console.log(`[ai-generation]    Seed: ${seed}`);
  console.log(`[ai-generation]    Model: ${job.characterModel || 'cloudflare'}`);

  // Generate character reference image
  const characterImagePath = path.join(CHARACTER_CACHE_DIR, `${job.id}_character.png`);
  
  let savedPath = null;

  // Choose provider based on model
  const model = job.characterModel || 'cloudflare';
  
  // Get resolution for character reference (use square for character refs)
  const charRefSize = 1024;
  
  if (model.startsWith('cloudflare') || model === 'stable-diffusion') {
    // Use Cloudflare Workers AI (100k/day FREE)
    try {
      console.log('[ai-generation] Using Cloudflare Workers AI for character reference');
      
      savedPath = await cloudflareImage.generateAndSaveImage(
        job.characterDescription,
        characterImagePath,
        {
          seed: seed,
          width: charRefSize,
          height: charRefSize,
          num_steps: 20,   // High quality for character reference
          guidance: 7.5,
          strength: 1.0
        }
      );
    } catch (error) {
      console.error(`[ai-generation] ⚠️  Cloudflare failed, falling back to Pollinations: ${error.message}`);
      // Fallback to Pollinations
      savedPath = await pollinations.generateAndSaveImage(
        job.characterDescription,
        characterImagePath,
        {
          model: 'flux',
          width: charRefSize,
          height: charRefSize,
          seed: seed,
          nologo: true,
        }
      );
    }
  } else {
    // Use Pollinations (original provider)
    savedPath = await pollinations.generateAndSaveImage(
      job.characterDescription,
      characterImagePath,
      {
        model: job.characterModel || 'flux',
        width: charRefSize,
        height: charRefSize,
        seed: seed,
        nologo: true,
      }
    );
  }

  if (!savedPath) {
    console.error(`[ai-generation] ❌ Character generation failed for job ${job.id}`);
    return { seed, description: job.characterDescription, imagePath: null };
  }

  // Cache character info
  const characterInfo = {
    seed,
    description: job.characterDescription,
    imagePath: savedPath,
    generatedAt: Date.now(),
  };

  fs.writeFileSync(cachePath, JSON.stringify(characterInfo, null, 2));
  console.log(`[ai-generation] ✅ Character reference ready: ${savedPath}`);

  return characterInfo;
}

/**
 * Generates a single scene's image with character consistency.
 * 
 * CRITICAL FIX: For AI generation mode, we ALWAYS use scene-prompt-builder.js
 * to create detailed environmental scene descriptions (50-150 words).
 * We NEVER use short keywords for AI generation - those are for stock photo search only.
 * 
 * @param {object} scene - Expects scene.text, scene.index
 * @param {object} characterInfo - From ensureCharacterReference()
 * @param {object} job - For resolution and model settings
 * @returns {Promise<{type: string, path: string}|null>}
 */
async function generateSceneAsset(scene, characterInfo, job) {
  // ═══════════════════════════════════════════════════════════════
  // CRITICAL FIX: ALWAYS use scene-prompt-builder for AI generation
  // ═══════════════════════════════════════════════════════════════
  // 
  // Problem: Gemini outputs short keywords (3-5 words) for stock photo search,
  // not detailed prompts (50-150 words) for AI image generation.
  // 
  // Solution: Bypass Gemini keywords entirely. Use scene-prompt-builder.js
  // to generate detailed environmental prompts from scene text + character info.
  // 
  // This ensures:
  // - Wide-angle environmental scenes (not zoomed portraits)
  // - Character IN environment (not on grey studio background)
  // - Detailed context (weather, lighting, setting, action)
  
  const scenePrompt = buildDetailedScenePrompt(scene.text, characterInfo, job);
  
  if (!scenePrompt) {
    console.error(`[ai-generation] ❌ Scene ${scene.index} has no prompt`);
    return null;
  }
  
  const wordCount = scenePrompt.split(' ').length;
  console.log(`[ai-generation] 🎯 Using scene-prompt-builder (${wordCount} words)`);
  
  // Log first scene prompt for debugging
  if (scene.index === 0) {
    console.log(`[ai-generation] 📝 Sample scene prompt:\n${scenePrompt.slice(0, 300)}...`);
  }

  const { width, height } = getResolutionForMode(job.videoMode);
  const model = job.characterModel || job.assetModel || 'cloudflare';

  // ═══════════════════════════════════════════════════════════════
  // TASK 2 FIX: Add explicit aspect ratio and resolution to prompts
  // ═══════════════════════════════════════════════════════════════
  // Add composition instructions directly to prompt to enforce framing
  const aspectRatioHint = width > height 
    ? 'widescreen 16:9 horizontal composition' 
    : (width < height ? 'vertical 9:16 portrait' : 'square 1:1');
  
  const enhancedPrompt = `${scenePrompt}, ${aspectRatioHint}, full environment visible, subject small in wide frame`;

  // Build full prompt with character consistency
  const fullPrompt = buildConsistentPrompt(enhancedPrompt, characterInfo, job);

  console.log(`[ai-generation] 🎬 Generating scene ${scene.index}/${job.scenes?.length || '?'}...`);
  console.log(`[ai-generation]    Model: ${model}`);
  console.log(`[ai-generation]    Prompt: ${fullPrompt.slice(0, 150)}...`);

  const assetDir = path.join(__dirname, `../../../storage/jobs/${job.id}/assets`);
  if (!fs.existsSync(assetDir)) {
    fs.mkdirSync(assetDir, { recursive: true });
  }

  const outputPath = path.join(assetDir, `scene_${String(scene.index).padStart(3, '0')}_ai.png`);

  let savedPath = null;

  // Choose provider based on model
  if (model.startsWith('cloudflare') || model === 'stable-diffusion') {
    // Use Cloudflare Workers AI for scene
    try {
      console.log('[ai-generation] Using Cloudflare Workers AI for scene generation');
      
      savedPath = await cloudflareImage.generateAndSaveImage(
        fullPrompt,
        outputPath,
        {
          seed: characterInfo.seed,
          width: width,    // Pass exact target width
          height: height,  // Pass exact target height
          num_steps: 20,   // Higher quality
          guidance: 7.5,   // Strict prompt adherence
          strength: 1.0    // Full render
        }
      );
    } catch (error) {
      console.error(`[ai-generation] ⚠️  Cloudflare failed for scene ${scene.index}, falling back to Pollinations: ${error.message}`);
      // Fallback to Pollinations
      savedPath = await pollinations.generateAndSaveImage(
        fullPrompt,
        outputPath,
        {
          model: 'flux',
          width,
          height,
          seed: characterInfo.seed,
          nologo: true,
        }
      );
    }
  } else {
    // Use Pollinations (original provider)
    savedPath = await pollinations.generateAndSaveImage(
      fullPrompt,
      outputPath,
      {
        model,
        width,
        height,
        seed: characterInfo.seed,
        nologo: true,
      }
    );
  }

  if (!savedPath) {
    console.error(`[ai-generation] ❌ Scene ${scene.index} generation failed`);
    return null;
  }

  console.log(`[ai-generation] ✅ Scene ${scene.index} generated: ${path.basename(savedPath)}`);

  return {
    type: 'image',
    path: savedPath,
  };
}

/**
 * Builds a prompt that maintains character consistency across scenes.
 * Combines character description with scene-specific details.
 * 
 * ENHANCED: Now handles detailed prompts from scene-prompt-builder.js
 * 
 * @param {string} scenePrompt - Scene-specific prompt (can be detailed or keywords)
 * @param {object} characterInfo - Character reference info
 * @param {object} job - Job context with consistency settings
 * @returns {string} - Full prompt for image generation
 */
function buildConsistentPrompt(scenePrompt, characterInfo, job) {
  const parts = [];
  
  // Check if scenePrompt is already a detailed prompt (contains framing/environment)
  const isDetailedPrompt = scenePrompt && (
    scenePrompt.split(' ').length > 40 || 
    scenePrompt.includes('wide') || 
    scenePrompt.includes('establishing') ||
    scenePrompt.includes('full body visible')
  );
  
  if (isDetailedPrompt) {
    // Detailed prompt from scene-prompt-builder.js or custom Gemini response
    // Already includes character + scene + environment + framing
    parts.push(scenePrompt);
    
    // Add consistency reinforcement
    const strength = job.consistencyStrength || 'high';
    if (strength === 'high' || strength === 'maximum') {
      parts.push('same character throughout, consistent appearance');
    }
    
  } else {
    // Short keywords - build from scratch (legacy path)
    // 1. Character description (core identity)
    if (characterInfo.description) {
      parts.push(characterInfo.description);
    }
    
    // 2. Scene-specific action/setting
    if (scenePrompt) {
      parts.push(scenePrompt);
    }
    
    // 3. Add style keywords for consistency
    if (job.characterStyle) {
      parts.push(job.characterStyle);
    }
    
    // 4. Add consistency strength modifiers
    const strength = job.consistencyStrength || 'high';
    const strengthModifiers = {
      'low': '',
      'medium': 'consistent character design',
      'high': 'consistent character design, same character, exact same appearance',
      'maximum': 'consistent character design, same character, exact same appearance, identical character, character reference sheet style, model sheet',
    };
    
    if (strengthModifiers[strength]) {
      parts.push(strengthModifiers[strength]);
    }
  }
  
  // Always add negative prompt hints if present
  if (job.characterNegativePrompt) {
    parts.push(`NOT: ${job.characterNegativePrompt}`);
  }
  
  // Join all parts
  const fullPrompt = parts.filter(p => p && p.trim()).join(', ');
  
  return fullPrompt;
}

/**
 * Generate all scene assets sequentially (to avoid rate limits).
 * 
 * @param {object} job - Expects job.scenes[]
 * @param {function} progressCallback - Optional callback(current, total)
 * @returns {Promise<void>} - Mutates job.scenes[].asset in place
 */
async function generateAllSceneAssets(job, progressCallback = null) {
  console.log(`[ai-generation] 🚀 Starting AI generation for ${job.scenes.length} scenes`);

  // Ensure character reference exists
  const characterInfo = await ensureCharacterReference(job);
  
  if (!characterInfo.seed) {
    console.error('[ai-generation] ❌ Cannot proceed without character reference');
    throw new Error('Character reference generation failed');
  }

  // Generate each scene sequentially (avoid rate limits)
  for (let i = 0; i < job.scenes.length; i++) {
    const scene = job.scenes[i];
    
    if (progressCallback) {
      progressCallback(i + 1, job.scenes.length);
    }

    const asset = await generateSceneAsset(scene, characterInfo, job);
    scene.asset = asset;

    // Small delay to avoid rate limiting
    if (i < job.scenes.length - 1) {
      await delay(2000); // 2 second delay between requests
    }
  }

  console.log(`[ai-generation] ✅ All ${job.scenes.length} scenes generated successfully`);
}

/**
 * Get resolution based on video mode (matches your existing modes).
 * 
 * @param {string} videoMode
 * @returns {{width: number, height: number}}
 */
function getResolutionForMode(videoMode) {
  const modes = {
    documentary: { width: 1920, height: 1080 },
    short: { width: 1080, height: 1920 },
    podcast: { width: 1920, height: 1080 },
    slideshow: { width: 1920, height: 1080 },
    explainer: { width: 1920, height: 1080 },
    timeline: { width: 1920, height: 1080 },
  };

  return modes[videoMode] || modes.documentary;
}

/**
 * Utility: Promise-based delay
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Clean up character cache for a specific job (optional, for cleanup)
 * 
 * @param {string} jobId
 */
function clearCharacterCache(jobId) {
  const cachePath = path.join(CHARACTER_CACHE_DIR, `${jobId}.json`);
  const imagePath = path.join(CHARACTER_CACHE_DIR, `${jobId}_character.png`);

  try {
    if (fs.existsSync(cachePath)) fs.unlinkSync(cachePath);
    if (fs.existsSync(imagePath)) fs.unlinkSync(imagePath);
    console.log(`[ai-generation] 🗑️  Cleared character cache for job ${jobId}`);
  } catch (error) {
    console.error(`[ai-generation] Failed to clear cache for job ${jobId}:`, error.message);
  }
}

module.exports = {
  ensureCharacterReference,
  generateSceneAsset,
  generateAllSceneAssets,
  clearCharacterCache,
};
