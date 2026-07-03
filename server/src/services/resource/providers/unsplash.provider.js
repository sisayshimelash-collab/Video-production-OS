'use strict';

const axios = require('axios');
const config = require('../../../config');
const { AssetFetchError } = require('../../../lib/errors');

const UNSPLASH_API_BASE = 'https://api.unsplash.com';

/**
 * Searches Unsplash for images matching a query.
 *
 * @param {string} query - Search term
 * @param {number} [count=3] - Number of images to return
 * @returns {Promise<AssetRef[]>}
 * @throws {AssetFetchError}
 */
async function searchImages(query, count = 3) {
  if (!config.assets.unsplash.accessKey) {
    throw new AssetFetchError(
      'Unsplash access key not configured. Set VPOS_UNSPLASH_ACCESS_KEY in your .env file.'
    );
  }

  try {
    const response = await axios.get(`${UNSPLASH_API_BASE}/search/photos`, {
      headers: { Authorization: `Client-ID ${config.assets.unsplash.accessKey}` },
      params: {
        query,
        per_page: count,
        orientation: 'landscape',
      },
      timeout: 60000, // 60 seconds for very slow connections
    });

    const results = response.data.results || [];

    if (results.length === 0) {
      throw new AssetFetchError(`Unsplash returned no results for query: "${query}"`);
    }

    return results.map((photo) => ({
      type: 'image',
      provider: 'unsplash',
      providerId: photo.id,
      url: photo.urls.regular,
      width: photo.width,
      height: photo.height,
      alt: photo.alt_description || query,
      attribution: `Photo by ${photo.user.name} on Unsplash`,
    }));
  } catch (err) {
    if (err instanceof AssetFetchError) throw err;

    const status = err.response?.status;
    if (status === 401) {
      throw new AssetFetchError('Unsplash access key is invalid or expired');
    }
    if (status === 403) {
      throw new AssetFetchError('Unsplash API rate limit exceeded. Try again later.');
    }

    throw new AssetFetchError(`Unsplash request failed: ${err.message}`);
  }
}

module.exports = { searchImages };
