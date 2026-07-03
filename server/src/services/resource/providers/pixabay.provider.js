'use strict';

const axios = require('axios');
const config = require('../../../config');
const { AssetFetchError } = require('../../../lib/errors');

const PIXABAY_API_BASE = 'https://pixabay.com/api';

/**
 * Pixabay Asset Provider
 *
 * Pixabay API notes:
 *   - Single base URL for both images (/api/) and videos (/api/videos/)
 *   - API key goes as query param `key=`, not in headers
 *   - Free tier: 100 requests/minute, no watermarks on direct URLs
 *   - Videos: hits[].videos contains { tiny, small, medium, large } variants
 *   - Images: hits[].largeImageURL for full resolution
 *   - Must add `safesearch=true` for brand-safe content
 */

/**
 * Searches Pixabay for videos matching a query.
 *
 * Video variant preference: large (1920px) → medium (1280px) → small (960px)
 *
 * @param {string} query
 * @param {number} [count=8]
 * @returns {Promise<AssetRef[]>}
 */
async function searchVideos(query, count = 8) {
  if (!config.assets.pixabay.apiKey) {
    throw new AssetFetchError(
      'Pixabay API key not configured. Set VPOS_PIXABAY_API_KEY in your .env file.'
    );
  }

  try {
    const response = await axios.get(`${PIXABAY_API_BASE}/videos/`, {
      params: {
        key:         config.assets.pixabay.apiKey,
        q:           query,
        per_page:    count,
        video_type:  'film',       // 'film' = real footage, excludes animation
        safesearch:  true,
        orientation: 'horizontal',
      },
      timeout: 90000, // 90 seconds for video downloads (larger files, very slow connection)
    });

    const hits = response.data.hits || [];

    if (hits.length === 0) {
      throw new AssetFetchError(`Pixabay returned no video results for query: "${query}"`);
    }

    const results = [];

    for (const hit of hits) {
      const file = pickBestVideoVariant(hit.videos);
      if (!file) continue;

      results.push({
        type:        'video',
        provider:    'pixabay',
        providerId:  String(hit.id),
        url:         file.url,
        width:       file.width,
        height:      file.height,
        duration:    hit.duration,     // seconds
        alt:         hit.tags || query,
        attribution: `Video by ${hit.user} on Pixabay`,
      });
    }

    if (results.length === 0) {
      throw new AssetFetchError(`No usable video variants found for query: "${query}"`);
    }

    return results;
  } catch (err) {
    if (err instanceof AssetFetchError) throw err;
    const status = err.response?.status;
    if (status === 400) throw new AssetFetchError('Pixabay API key is invalid');
    if (status === 429) throw new AssetFetchError('Pixabay rate limit exceeded. Try again later.');
    throw new AssetFetchError(`Pixabay video request failed: ${err.message}`);
  }
}

/**
 * Searches Pixabay for images matching a query.
 *
 * @param {string} query
 * @param {number} [count=8]
 * @returns {Promise<AssetRef[]>}
 */
async function searchImages(query, count = 8) {
  if (!config.assets.pixabay.apiKey) {
    throw new AssetFetchError(
      'Pixabay API key not configured. Set VPOS_PIXABAY_API_KEY in your .env file.'
    );
  }

  try {
    const response = await axios.get(`${PIXABAY_API_BASE}/`, {
      params: {
        key:         config.assets.pixabay.apiKey,
        q:           query,
        per_page:    count,
        image_type:  'photo',
        orientation: 'horizontal',
        safesearch:  true,
        min_width:   1280,          // Skip tiny images not usable at 1920×1080
      },
      timeout: 60000, // 60 seconds for very slow connections
    });

    const hits = response.data.hits || [];

    if (hits.length === 0) {
      throw new AssetFetchError(`Pixabay returned no image results for query: "${query}"`);
    }

    return hits.map((hit) => ({
      type:        'image',
      provider:    'pixabay',
      providerId:  String(hit.id),
      url:         hit.largeImageURL,
      width:       hit.imageWidth,
      height:      hit.imageHeight,
      alt:         hit.tags || query,
      attribution: `Image by ${hit.user} on Pixabay`,
    }));
  } catch (err) {
    if (err instanceof AssetFetchError) throw err;
    const status = err.response?.status;
    if (status === 400) throw new AssetFetchError('Pixabay API key is invalid');
    if (status === 429) throw new AssetFetchError('Pixabay rate limit exceeded. Try again later.');
    throw new AssetFetchError(`Pixabay image request failed: ${err.message}`);
  }
}

/**
 * Picks the best video variant from Pixabay's hit.videos object.
 *
 * Pixabay video variants: { large, medium, small, tiny }
 * Each has: { url, width, height, size (bytes) }
 *
 * Priority: large (≤1920px) → medium → small
 * Skip variants with no URL.
 *
 * @param {Object} videos - hit.videos from Pixabay API
 * @returns {Object|null}
 */
function pickBestVideoVariant(videos) {
  if (!videos) return null;

  // Ordered preference — large first, tiny last
  const order = ['large', 'medium', 'small', 'tiny'];

  for (const size of order) {
    const variant = videos[size];
    if (variant && variant.url) {
      return variant;
    }
  }

  return null;
}

module.exports = { searchVideos, searchImages };
