/**
 * pollinations.provider.js
 * 
 * FREE tier wrapper around Pollinations.ai (https://image.pollinations.ai)
 * NO API KEY REQUIRED for basic usage!
 * 
 * For advanced features (priority queue, higher limits), you can add:
 *   POLLINATIONS_API_KEY=sk_your_key (optional)
 * 
 * Free tier limits: Rate limited but generous for personal use
 * Models available: flux, flux-realism, flux-anime, flux-3d, turbo, any
 */

const axios = require('axios');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://image.pollinations.ai/prompt';
const IMAGE_GENERATION_TIMEOUT_MS = 120000; // 2 min - generation can be slow

/**
 * Generate an image from a text prompt using Pollinations FREE tier.
 * NO API KEY REQUIRED - just construct the URL!
 * 
 * @param {string} prompt - The image generation prompt
 * @param {object} options
 * @param {string} [options.model='flux'] - flux, flux-realism, flux-anime, flux-3d, turbo, any
 * @param {number} [options.width=1920] - Image width
 * @param {number} [options.height=1080] - Image height  
 * @param {number} [options.seed] - Seed for reproducibility (character consistency)
 * @param {boolean} [options.enhance=false] - Auto-enhance prompt
 * @param {boolean} [options.nologo=true] - Remove Pollinations watermark
 * @returns {Promise<Buffer|null>} - Raw image bytes, or null on failure
 */
async function generateImage(prompt, options = {}) {
  const {
    model = 'flux',
    width = 1920,
    height = 1080,
    seed,
    enhance = false,
    nologo = true,
  } = options;

  try {
    // Construct URL with query parameters
    const params = new URLSearchParams({
      model,
      width: width.toString(),
      height: height.toString(),
      nologo: nologo.toString(),
      enhance: enhance.toString(),
    });

    if (seed !== undefined) {
      params.append('seed', seed.toString());
    }

    const url = `${BASE_URL}/${encodeURIComponent(prompt)}?${params.toString()}`;

    console.log(`[pollinations] Generating image: ${prompt.slice(0, 50)}... (${width}x${height}, seed: ${seed || 'random'})`);

    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: IMAGE_GENERATION_TIMEOUT_MS,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    console.log(`[pollinations] ✅ Image generated successfully (${response.data.length} bytes)`);
    return Buffer.from(response.data);

  } catch (error) {
    logPollinationsError('generateImage', error, { prompt: prompt.slice(0, 100), model, width, height });
    return null;
  }
}

/**
 * Generate and save image directly to disk (convenience wrapper)
 * 
 * @param {string} prompt
 * @param {string} outputPath - Full path where to save the image
 * @param {object} options - Same as generateImage()
 * @returns {Promise<string|null>} - Output path on success, null on failure
 */
async function generateAndSaveImage(prompt, outputPath, options = {}) {
  const imageBuffer = await generateImage(prompt, options);
  
  if (!imageBuffer) {
    return null;
  }

  try {
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(outputPath, imageBuffer);
    console.log(`[pollinations] Saved image to: ${outputPath}`);
    return outputPath;

  } catch (error) {
    console.error('[pollinations] Failed to save image:', error.message);
    return null;
  }
}

/**
 * Get available models and their capabilities
 * This is informational - useful for logging/debugging
 * 
 * @returns {object[]} - Array of model info
 */
function getAvailableModels() {
  return [
    { name: 'flux', description: 'Best quality, balanced speed (DEFAULT)', free: true },
    { name: 'flux-realism', description: 'Photorealistic images', free: true },
    { name: 'flux-anime', description: 'Anime/manga style', free: true },
    { name: 'flux-3d', description: '3D rendered look', free: true },
    { name: 'turbo', description: 'Fastest, lower quality', free: true },
    { name: 'any', description: 'Auto-select best model', free: true },
  ];
}

/**
 * Test if Pollinations API is accessible
 * 
 * @returns {Promise<boolean>}
 */
async function testConnection() {
  try {
    const testPrompt = 'a simple test image';
    const url = `${BASE_URL}/${encodeURIComponent(testPrompt)}?width=256&height=256&nologo=true`;
    
    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 30000,
    });

    console.log('[pollinations] ✅ Connection test successful');
    return response.data.length > 0;

  } catch (error) {
    console.error('[pollinations] ❌ Connection test failed:', error.message);
    return false;
  }
}

function logPollinationsError(fnName, error, context) {
  const status = error.response?.status;
  const statusText = error.response?.statusText;

  console.error(`[pollinations] ${fnName} failed`, {
    status,
    statusText,
    message: error.message,
    context,
  });

  // Specific error guidance
  if (status === 429) {
    console.error('[pollinations] ⚠️ RATE LIMITED - wait a few seconds and retry. Consider adding delays between requests.');
  } else if (status === 400) {
    console.error('[pollinations] ⚠️ BAD REQUEST - check prompt and parameters.');
  } else if (error.code === 'ECONNABORTED') {
    console.error('[pollinations] ⚠️ TIMEOUT - generation took too long. Try a simpler prompt or lower resolution.');
  }
}

module.exports = {
  generateImage,
  generateAndSaveImage,
  getAvailableModels,
  testConnection,
};
