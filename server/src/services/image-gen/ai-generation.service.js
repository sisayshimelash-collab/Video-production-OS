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

  // Generate character reference image
  const characterImagePath = path.join(CHARACTER_CACHE_DIR, `${job.id}_character.png`);
  
  const savedPath = await pollinations.generateAndSaveImage(
    job.characterDescription,
    characterImagePath,
    {
      model: job.characterModel || 'flux',
      width: 1024,
      height: 1024,
      seed: seed,
      nologo: true,
    }
  );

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
 * @param {object} scene - Expects scene.imagePrompt OR scene.visualPrompt, scene.index
 * @param {object} characterInfo - From ensureCharacterReference()
 * @param {object} job - For resolution and model settings
 * @returns {Promise<{type: string, path: string}|null>}
 */
async function generateSceneAsset(scene, characterInfo, job) {
  // Use imagePrompt if available (from Gemini image mode), otherwise fall back to visualPrompt
  const scenePrompt = scene.imagePrompt || scene.visualPrompt || scene.text;
  
  if (!scenePrompt) {
    console.error(`[ai-generation] ❌ Scene ${scene.index} has no prompt`);
    return null;
  }

  const { width, height } = getResolutionForMode(job.videoMode);
  const model = job.characterModel || job.assetModel || 'flux';

  // Build full prompt with character consistency
  const fullPrompt = buildConsistentPrompt(scenePrompt, characterInfo, job);

  console.log(`[ai-generation] 🎬 Generating scene ${scene.index}/${job.scenes?.length || '?'}...`);
  console.log(`[ai-generation]    Model: ${model}, Resolution: ${width}x${height}`);
  console.log(`[ai-generation]    Prompt: ${fullPrompt.slice(0, 100)}...`);

  const assetDir = path.join(__dirname, `../../../storage/jobs/${job.id}/assets`);
  if (!fs.existsSync(assetDir)) {
    fs.mkdirSync(assetDir, { recursive: true });
  }

  const outputPath = path.join(assetDir, `scene_${String(scene.index).padStart(3, '0')}_ai.png`);

  const savedPath = await pollinations.generateAndSaveImage(
    fullPrompt,
    outputPath,
    {
      model,
      width,
      height,
      seed: characterInfo.seed, // CRITICAL: Same seed for character consistency
      nologo: true,
    }
  );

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
 * PHASE 2: Enhanced with style keywords and negative prompts
 * 
 * @param {string} scenePrompt - Scene-specific prompt from Gemini
 * @param {object} characterInfo - Character reference info
 * @param {object} job - Job context with consistency settings
 * @returns {string} - Full prompt for image generation
 */
function buildConsistentPrompt(scenePrompt, characterInfo, job) {
  const parts = [];
  
  // 1. Character description (core identity)
  if (characterInfo.description) {
    parts.push(characterInfo.description);
  }
  
  // 2. Scene-specific action/setting
  parts.push(scenePrompt);
  
  // 3. PHASE 2: Add style keywords for consistency
  if (job.characterStyle) {
    parts.push(job.characterStyle);
  }
  
  // 4. PHASE 2: Add consistency strength modifiers
  const strength = job.consistencyStrength || 'high';
  const strengthModifiers = {
    'low': '',  // No extra modifiers
    'medium': 'consistent character design',
    'high': 'consistent character design, same character, exact same appearance',
    'maximum': 'consistent character design, same character, exact same appearance, identical character, character reference sheet style, model sheet',
  };
  
  if (strengthModifiers[strength]) {
    parts.push(strengthModifiers[strength]);
  }
  
  // 5. PHASE 2: Add negative prompt hints (Pollinations doesn't have negative prompts yet, but include in main prompt)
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
