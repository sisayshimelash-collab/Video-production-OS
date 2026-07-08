/**
 * gemini-image.provider.js
 * 
 * Google Gemini Nano Banana 2 image generation using Interactions API.
 * 
 * FEATURES:
 * - FREE: 1500 images/day on free tier
 * - High Quality: Nano Banana 2 model (gemini-3.1-flash-image)
 * - Fast: Flash-speed generation
 * - No Extra Setup: Uses existing GEMINI_API_KEY
 * 
 * API DOCS: https://ai.google.dev/gemini-api/docs/image-generation
 * 
 * MODELS:
 * - gemini-3.1-flash-image (Nano Banana 2 - Recommended, up to 4K)
 * - gemini-3.1-flash-lite-image (Nano Banana 2 Lite - Faster, up to 1K)
 */

const { GoogleGenAI } = require('@google/genai');
const fs = require('fs');
const path = require('path');

// Allow separate API key for image generation to avoid quota conflicts
// Falls back to main GEMINI_API_KEY if GEMINI_IMAGE_API_KEY not set
const GEMINI_API_KEY = process.env.GEMINI_IMAGE_API_KEY || process.env.GEMINI_API_KEY;

// Model selection
const MODELS = {
  standard: 'gemini-3.1-flash-image',      // Nano Banana 2 (recommended, up to 4K)
  fast: 'gemini-3.1-flash-lite-image',     // Nano Banana 2 Lite (faster, up to 1K)
  ultra: 'gemini-3.1-flash-image',         // Same as standard (ultra mode uses 4K resolution)
};

/**
 * Generate image using Gemini Nano Banana
 * 
 * @param {string} prompt - Text description of the image
 * @param {object} options - Generation options
 * @param {string} options.model - 'standard', 'ultra', or 'fast' (default: 'standard')
 * @param {string} options.aspectRatio - '1:1', '16:9', '9:16', '4:3', '3:4'
 * @param {string} options.imageSize - '1K', '2K', '4K' (default: '2K')
 * @param {number} options.seed - Random seed for reproducibility
 * @returns {Promise<Buffer>} - Image buffer
 */
async function generateImage(prompt, options = {}) {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not found in environment variables');
  }

  const {
    model = 'standard',
    aspectRatio = '1:1',
    imageSize = '2K',
    seed = null,
  } = options;

  // Select model
  const modelName = MODELS[model] || MODELS.standard;

  // Validate resolution for lite model
  if (modelName === MODELS.fast && imageSize !== '1K') {
    console.log(`[gemini-image] ⚠️  Lite model only supports 1K, using 1K instead of ${imageSize}`);
  }

  const finalImageSize = (modelName === MODELS.fast) ? '1K' : imageSize;

  console.log(`[gemini-image] Generating with model: ${modelName}`);
  console.log(`[gemini-image] Prompt: ${prompt.slice(0, 100)}...`);
  console.log(`[gemini-image] Config: ${aspectRatio}, ${finalImageSize}, seed: ${seed || 'random'}`);

  try {
    // Initialize Gemini client
    const client = new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
    });

    // Build request config
    const requestConfig = {
      model: modelName,
      input: prompt,
      response_format: {
        type: 'image',
        aspect_ratio: aspectRatio,
        image_size: finalImageSize,
      },
    };

    // Add seed if provided (for consistency)
    if (seed !== null) {
      requestConfig.config = {
        seed: seed,
      };
    }

    // Make API request using interactions API
    const interaction = await client.interactions.create(requestConfig);

    // Check response
    if (!interaction.output_image || !interaction.output_image.data) {
      throw new Error('No image data in response');
    }

    // Decode base64 to buffer
    const imageBuffer = Buffer.from(interaction.output_image.data, 'base64');

    console.log(`[gemini-image] ✅ Image generated successfully (${imageBuffer.length} bytes)`);

    return imageBuffer;

  } catch (error) {
    // Handle API errors
    console.error('[gemini-image] ❌ Error:', error.message);
    
    if (error.message && error.message.includes('429')) {
      throw new Error('Gemini rate limit exceeded. Try again later or upgrade to paid tier.');
    } else if (error.message && error.message.includes('403')) {
      throw new Error('Gemini API key invalid or image generation not enabled.');
    } else if (error.message && error.message.includes('400')) {
      throw new Error(`Invalid request: ${error.message}`);
    } else {
      throw new Error(`Gemini API error: ${error.message}`);
    }
  }
}

/**
 * Generate image and save to file
 * 
 * @param {string} prompt - Text description
 * @param {string} outputPath - Full path where to save the image
 * @param {object} options - Same as generateImage()
 * @returns {Promise<string>} - Path to saved image
 */
async function generateAndSaveImage(prompt, outputPath, options = {}) {
  try {
    console.log(`[gemini-image] Generating and saving to: ${outputPath}`);

    // Generate image
    const imageBuffer = await generateImage(prompt, options);

    // Ensure directory exists
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Save to file
    fs.writeFileSync(outputPath, imageBuffer);

    console.log(`[gemini-image] ✅ Saved image to: ${outputPath}`);

    return outputPath;

  } catch (error) {
    console.error(`[gemini-image] ❌ Failed to generate and save image:`, error.message);
    throw error;
  }
}

/**
 * Get appropriate aspect ratio for video mode
 * 
 * @param {string} videoMode - 'documentary', 'short', etc.
 * @returns {string} - Aspect ratio like '16:9'
 */
function getAspectRatioForMode(videoMode) {
  const modes = {
    documentary: '16:9',
    podcast: '16:9',
    slideshow: '16:9',
    explainer: '16:9',
    timeline: '16:9',
    short: '9:16',  // Vertical for shorts
  };

  return modes[videoMode] || '16:9';
}

/**
 * Test connection to Gemini image generation API
 * 
 * @returns {Promise<boolean>} - True if API is accessible
 */
async function testConnection() {
  try {
    console.log('[gemini-image] Testing Gemini Nano Banana API connection...');

    const testPrompt = 'A simple red circle on white background';
    await generateImage(testPrompt, {
      model: 'fast',
      aspectRatio: '1:1',
      imageSize: '1K',
    });

    console.log('[gemini-image] ✅ Connection test successful');
    return true;

  } catch (error) {
    console.error('[gemini-image] ❌ Connection test failed:', error.message);
    return false;
  }
}

module.exports = {
  generateImage,
  generateAndSaveImage,
  getAspectRatioForMode,
  testConnection,
  MODELS,
};
