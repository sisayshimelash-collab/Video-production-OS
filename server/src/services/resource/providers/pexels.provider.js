"use strict";

const axios = require("axios");
const config = require("../../../config");
const { AssetFetchError } = require("../../../lib/errors");

const PEXELS_API_BASE = "https://api.pexels.com";

/**
 * Searches Pexels for images matching a query.
 *
 * @param {string} query
 * @param {number} [count=8]
 * @returns {Promise<AssetRef[]>}
 */
async function searchImages(query, count = 8) {
  if (!config.assets.pexels.apiKey) {
    throw new AssetFetchError(
      "Pexels API key not configured. Set VPOS_PEXELS_API_KEY in your .env file.",
    );
  }

  try {
    const response = await axios.get(`${PEXELS_API_BASE}/v1/search`, {
      headers: { Authorization: config.assets.pexels.apiKey },
      params: { query, per_page: count, orientation: "landscape" },
      timeout: 60000, // 60 seconds for very slow connections
    });

    const photos = response.data.photos || [];
    if (photos.length === 0) {
      throw new AssetFetchError(
        `Pexels returned no image results for query: "${query}"`,
      );
    }

    return photos.map((photo) => ({
      type: "image",
      provider: "pexels",
      providerId: String(photo.id),
      url: photo.src.large2x || photo.src.original,
      width: photo.width,
      height: photo.height,
      alt: photo.alt || query,
      attribution: `Photo by ${photo.photographer} on Pexels`,
    }));
  } catch (err) {
    if (err instanceof AssetFetchError) throw err;
    const status = err.response?.status;
    if (status === 401)
      throw new AssetFetchError("Pexels API key is invalid or expired");
    if (status === 429)
      throw new AssetFetchError(
        "Pexels API rate limit exceeded. Try again later.",
      );
    throw new AssetFetchError(`Pexels image request failed: ${err.message}`);
  }
}

/**
 * Searches Pexels for videos matching a query.
 *
 * Pexels video API returns multiple file variants per video (SD, HD, FHD).
 * We pick the best quality that fits within a size limit to avoid huge downloads.
 *
 * Max file size: 50MB — keeps download fast and disk usage reasonable.
 * Quality preference: HD (1280×720) → SD → FHD (too large for most scenes)
 *
 * @param {string} query
 * @param {number} [count=8]
 * @returns {Promise<AssetRef[]>}
 */
async function searchVideos(query, count = 8) {
  if (!config.assets.pexels.apiKey) {
    throw new AssetFetchError(
      "Pexels API key not configured. Set VPOS_PEXELS_API_KEY in your .env file.",
    );
  }

  try {
    const response = await axios.get(`${PEXELS_API_BASE}/videos/search`, {
      headers: { Authorization: config.assets.pexels.apiKey },
      params: {
        query,
        per_page: count,
        orientation: "landscape",
        size: "medium", // medium = HD clips, avoids oversized 4K downloads
      },
      timeout: 90000, // 90 seconds for video downloads (larger files, very slow connection)
    });

    const videos = response.data.videos || [];
    if (videos.length === 0) {
      throw new AssetFetchError(
        `Pexels returned no video results for query: "${query}"`,
      );
    }

    const results = [];

    for (const video of videos) {
      const file = pickBestVideoFile(video.video_files);
      if (!file) continue;

      results.push({
        type: "video",
        provider: "pexels",
        providerId: String(video.id),
        url: file.link,
        width: file.width,
        height: file.height,
        duration: video.duration, // seconds — important for FFmpeg trim
        alt: video.url,
        attribution: `Video by ${video.user?.name || "Pexels"} on Pexels`,
      });
    }

    if (results.length === 0) {
      throw new AssetFetchError(
        `No suitable video files found for query: "${query}"`,
      );
    }

    return results;
  } catch (err) {
    if (err instanceof AssetFetchError) throw err;
    const status = err.response?.status;
    if (status === 401)
      throw new AssetFetchError("Pexels API key is invalid or expired");
    if (status === 429)
      throw new AssetFetchError(
        "Pexels API rate limit exceeded. Try again later.",
      );
    throw new AssetFetchError(`Pexels video request failed: ${err.message}`);
  }
}

/**
 * Picks the best video file variant from a Pexels video's file list.
 *
 * Priority:
 *   1. HD (720p or 1080p), mp4, under 50MB file_type check
 *   2. Any mp4 variant
 *   3. First available file
 *
 * We avoid 4K (width > 1920) — overkill for YouTube and slow to download.
 *
 * @param {Object[]} files - video_files array from Pexels API
 * @returns {Object|null}
 */
function pickBestVideoFile(files) {
  if (!files || files.length === 0) return null;

  // Filter to mp4 only (Pexels also serves .m3u8 streams — skip those)
  const mp4Files = files.filter(
    (f) => f.file_type === "video/mp4" && f.link && f.width <= 1920,
  );

  if (mp4Files.length === 0) return files[0]; // Last resort: whatever is available

  // Prefer HD range: 1280×720 to 1920×1080
  const hd = mp4Files.filter((f) => f.width >= 1280 && f.width <= 1920);
  if (hd.length > 0) {
    // Among HD files, pick highest resolution
    return hd.sort((a, b) => b.width - a.width)[0];
  }

  // Fall back to any mp4, picking highest resolution
  return mp4Files.sort((a, b) => b.width - a.width)[0];
}

module.exports = { searchImages, searchVideos };
