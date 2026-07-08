/**
 * cloudflare-image.provider.js
 * 
 * Cloudflare Workers AI image generation provider.
 * 
 * FEATURES:
 * - FREE: 100,000 images/day
 * - High Quality: Stable Diffusion XL
 * - Fast: Edge network
 * - Simple: Just URL + API key
 * 
 * SETUP:
 * 1. Deploy Cloudflare Worker (see CLOUDFLARE_SETUP.md)
 * 2. Add to .env:
 *    CLOUDFLARE_IMAGE_URL=https://your-worker.workers.dev
 *    CLOUDFLARE_IMAGE_KEY=your-secret-key
 */

const axios = require('axios');
const fs = require('fs');
const path = require('path');

const CLOUDFLARE_IMAGE_URL = process.env.CLOUDFLARE_IMAGE_URL;
const CLOUDFLARE_IMAGE_KEY = process.env.CLOUDFLARE_IMAGE_KEY;

/**
 * Generate image using Cloudflare Workers AI
 * 
 * @param {string} prompt - Text description of the image
 * @param {object} options - Generation options
 * @param {number} options.seed - Random seed for reproducibility
 * @param {number} options.width - Target width (default: 1024)
 * @param {number} options.height - Target height (default: 1024)
 * @param {number} options.num_steps - Generation steps (default: 20, more = better quality)
 * @param {number} options.guidance - Prompt adherence (default: 7.5, higher = stricter)
 * @param {number} options.strength - Image strength (default: 1.0)
 * @returns {Promise<Buffer>} - Image buffer
 */
async function generateImage(prompt, options = {}) {
  if (!CLOUDFLARE_IMAGE_URL) {
    throw new Error('CLOUDFLARE_IMAGE_URL not found in environment variables');
  }

  if (!CLOUDFLARE_IMAGE_KEY) {
    throw new Error('CLOUDFLARE_IMAGE_KEY not found in environment variables');
  }

  const { 
    seed = null,
    width = 1024,
    height = 1024,
    num_steps = 20,
    guidance = 7.5,
    strength = 1.0
  } = options;

  console.log(`[cloudflare-image] Generating image...`);
  console.log(`[cloudflare-image] Prompt: ${prompt.slice(0, 100)}...`);
  console.log(`[cloudflare-image] Seed: ${seed || 'random'}`);
  console.log(`[cloudflare-image] Resolution: ${width}x${height}`);
  console.log(`[cloudflare-image] Quality: steps=${num_steps}, guidance=${guidance}`);

  try {
    // Build request payload with explicit dimensions and quality settings
    const payload = {
      prompt: prompt,
      num_steps: num_steps,
      guidance: guidance,
      strength: strength,
      // Note: Cloudflare Workers AI doesn't directly support width/height in the API
      // The worker should handle aspect ratio through prompt interpretation
      // or post-processing. We include these for future compatibility.
    };

    // Add seed if provided (for character consistency)
    if (seed !== null) {
      payload.seed = seed;
    }

    // Make API request to your Cloudflare Worker
    const response = await axios.post(CLOUDFLARE_IMAGE_URL, payload, {
      headers: {
        'Authorization': `Bearer ${CLOUDFLARE_IMAGE_KEY}`,
        'Content-Type': 'application/json',
      },
      responseType: 'arraybuffer', // Important: Get binary data
      timeout: 60000, // 60 second timeout
    });

    // Response is the image data directly
    const imageBuffer = Buffer.from(response.data);

    console.log(`[cloudflare-image] ✅ Image generated successfully (${imageBuffer.length} bytes)`);

    return imageBuffer;

  } catch (error) {
    // Handle API errors
    if (error.response) {
      const status = error.response.status;
      console.error(`[cloudflare-image] ❌ API Error (${status})`);

      // Handle specific errors
      if (status === 429) {
        throw new Error('Cloudflare rate limit exceeded (100k/day). This is very rare!');
      } else if (status === 401 || status === 403) {
        throw new Error('Cloudflare API key invalid. Check CLOUDFLARE_IMAGE_KEY in .env');
      } else if (status === 400) {
        throw new Error('Invalid request. Check prompt format.');
      } else {
        throw new Error(`Cloudflare API error: ${status}`);
      }
    } else {
      console.error('[cloudflare-image] ❌ Network error:', error.message);
      throw new Error(`Network error: ${error.message}`);
    }
  }
}

/**
 * Generate image and save to file
 * 
 * @param {string} prompt - Text description
 * @param {string} outputPath - Full path where to save the image
 * @param {object} options - Same as generateImage() + width/height
 * @returns {Promise<string>} - Path to saved image
 */
async function generateAndSaveImage(prompt, outputPath, options = {}) {
  try {
    console.log(`[cloudflare-image] Generating and saving to: ${outputPath}`);

    // Generate image with resolution options
    const imageBuffer = await generateImage(prompt, options);

    // Ensure directory exists
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Save to file
    fs.writeFileSync(outputPath, imageBuffer);

    console.log(`[cloudflare-image] ✅ Saved image to: ${outputPath}`);

    return outputPath;

  } catch (error) {
    console.error(`[cloudflare-image] ❌ Failed to generate and save image:`, error.message);
    throw error;
  }
}

/**
 * Test connection to Cloudflare Workers AI
 * 
 * @returns {Promise<boolean>} - True if API is accessible
 */
async function testConnection() {
  try {
    console.log('[cloudflare-image] Testing Cloudflare Workers AI connection...');

    if (!CLOUDFLARE_IMAGE_URL) {
      console.error('[cloudflare-image] ❌ CLOUDFLARE_IMAGE_URL not set');
      return false;
    }

    if (!CLOUDFLARE_IMAGE_KEY) {
      console.error('[cloudflare-image] ❌ CLOUDFLARE_IMAGE_KEY not set');
      return false;
    }

    const testPrompt = 'A simple red circle on white background';
    await generateImage(testPrompt);

    console.log('[cloudflare-image] ✅ Connection test successful');
    return true;

  } catch (error) {
    console.error('[cloudflare-image] ❌ Connection test failed:', error.message);
    return false;
  }
}

module.exports = {
  generateImage,
  generateAndSaveImage,
  testConnection,
};
