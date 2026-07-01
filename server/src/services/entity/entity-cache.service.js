"use strict";

const crypto = require("crypto");
const fs = require("fs").promises;
const path = require("path");

/**
 * Entity Cache Service
 *
 * Caches entity detection results and entity→image mappings to avoid redundant
 * API calls to Gemini and Wikimedia Commons. Uses file-based JSON storage with
 * 7-day TTL (time-to-live) expiration.
 *
 * Cache Structure:
 *   {
 *     "entities": {
 *       "hash_abc123": {
 *         "narration": "Original scene text",
 *         "entities": [...detected entities...],
 *         "detectedAt": "2024-01-15T10:30:00Z",
 *         "expiresAt": "2024-01-22T10:30:00Z"
 *       }
 *     },
 *     "images": {
 *       "Lionel Messi": {
 *         "url": "https://upload.wikimedia.org/...",
 *         "attribution": "Author / Source (License)",
 *         "width": 1920,
 *         "height": 1080,
 *         "cachedAt": "2024-01-15T10:31:00Z",
 *         "expiresAt": "2024-01-22T10:31:00Z"
 *       }
 *     }
 *   }
 *
 * @module entity-cache.service
 */

// 7-day TTL in milliseconds
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Entity cache service for storing detection results and image mappings.
 */
class EntityCacheService {
  /**
   * Creates an entity cache service instance.
   *
   * @param {string} cacheFilePath - Path to the cache JSON file
   * @param {Object} log - Logger instance
   */
  constructor(cacheFilePath, log) {
    this.cacheFilePath = cacheFilePath;
    this.log = log;
    this.cache = { entities: {}, images: {} };
    this.loaded = false;
  }

  /**
   * Retrieves cached entity detection results.
   *
   * @param {string} narration - Scene narration text
   * @returns {Promise<Entity[]|null>} Cached entities or null if not found/expired
   */
  async getEntityDetection(narration) {
    await this.ensureLoaded();

    const hash = this.hashText(narration);
    const cached = this.cache.entities[hash];

    if (!cached) {
      this.log.debug({ hash }, "Entity detection cache miss");
      return null;
    }

    // Check if expired
    if (new Date(cached.expiresAt) < new Date()) {
      this.log.debug({ hash, expiresAt: cached.expiresAt }, "Entity detection cache expired");
      delete this.cache.entities[hash];
      await this.save();
      return null;
    }

    this.log.debug({ hash, entityCount: cached.entities.length }, "Entity detection cache hit");
    return cached.entities;
  }

  /**
   * Stores entity detection results with 7-day TTL.
   *
   * @param {string} narration - Scene narration text
   * @param {Entity[]} entities - Detected entities
   * @returns {Promise<void>}
   */
  async setEntityDetection(narration, entities) {
    await this.ensureLoaded();

    const hash = this.hashText(narration);
    const now = new Date();
    const expires = new Date(now.getTime() + TTL_MS);

    this.cache.entities[hash] = {
      narration,
      entities,
      detectedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    };

    this.log.debug({ hash, entityCount: entities.length }, "Entity detection cached");
    await this.save();
  }

  /**
   * Retrieves cached image URL for an entity.
   *
   * @param {string} entityName - Name of the entity
   * @returns {Promise<Object|null>} Cached image data or null if not found/expired/failed
   */
  async getEntityImage(entityName) {
    await this.ensureLoaded();

    const cached = this.cache.images[entityName];

    if (!cached) {
      this.log.debug({ entityName }, "Entity image cache miss");
      return null;
    }

    // Check if expired
    if (new Date(cached.expiresAt) < new Date()) {
      this.log.debug({ entityName, expiresAt: cached.expiresAt }, "Entity image cache expired");
      delete this.cache.images[entityName];
      await this.save();
      return null;
    }

    // Check if this is a failed lookup - return null to skip searching again
    if (cached.failed) {
      this.log.debug({ entityName, failedAt: cached.failedAt }, "Entity image cache hit (failed - will skip retry)");
      return null;
    }

    this.log.debug({ entityName, url: cached.url }, "Entity image cache hit");
    return cached;
  }

  /**
   * Stores entity→image mapping with 7-day TTL.
   *
   * @param {string} entityName - Name of the entity
   * @param {Object} imageData - Image data (url, attribution, dimensions, etc.)
   * @returns {Promise<void>}
   */
  async setEntityImage(entityName, imageData) {
    await this.ensureLoaded();

    const now = new Date();
    const expires = new Date(now.getTime() + TTL_MS);

    this.cache.images[entityName] = {
      ...imageData,
      cachedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    };

    this.log.debug({ entityName, url: imageData.url }, "Entity image cached");
    await this.save();
  }

  /**
   * Stores failed entity search result to avoid retrying same failed lookup.
   *
   * @param {string} entityName - Name of the entity
   * @returns {Promise<void>}
   */
  async setEntitySearchFailed(entityName) {
    await this.ensureLoaded();

    const now = new Date();
    const expires = new Date(now.getTime() + TTL_MS);

    this.cache.images[entityName] = {
      url: null,
      failed: true,
      failedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    };

    this.log.debug({ entityName }, "Failed entity search cached to avoid retry");
    await this.save();
  }

  /**
   * Generates a hash for cache key generation.
   *
   * @param {string} text - Text to hash
   * @returns {string} Hash string
   * @private
   */
  hashText(text) {
    return crypto.createHash("sha256").update(text).digest("hex");
  }

  /**
   * Saves cache to disk.
   *
   * @returns {Promise<void>}
   * @private
   */
  async save() {
    try {
      // Ensure directory exists
      const dir = path.dirname(this.cacheFilePath);
      await fs.mkdir(dir, { recursive: true });

      // Write cache to file
      await fs.writeFile(
        this.cacheFilePath,
        JSON.stringify(this.cache, null, 2),
        "utf8"
      );

      this.log.debug({ path: this.cacheFilePath }, "Entity cache saved");
    } catch (err) {
      this.log.error(
        { err: err.message, path: this.cacheFilePath },
        "Failed to save entity cache"
      );
      throw err;
    }
  }

  /**
   * Loads cache from disk.
   *
   * @returns {Promise<void>}
   * @private
   */
  async load() {
    try {
      const data = await fs.readFile(this.cacheFilePath, "utf8");
      this.cache = JSON.parse(data);

      // Ensure cache has required structure
      if (!this.cache.entities) {
        this.cache.entities = {};
      }
      if (!this.cache.images) {
        this.cache.images = {};
      }

      this.log.info(
        {
          path: this.cacheFilePath,
          entityHashes: Object.keys(this.cache.entities).length,
          imageEntities: Object.keys(this.cache.images).length,
        },
        "Entity cache loaded"
      );
      this.loaded = true;
    } catch (err) {
      if (err.code === "ENOENT") {
        // Cache file doesn't exist yet - this is normal for first run
        this.log.info(
          { path: this.cacheFilePath },
          "No existing cache file - starting with empty cache"
        );
        this.cache = { entities: {}, images: {} };
        this.loaded = true;
      } else if (err instanceof SyntaxError) {
        // Corrupted JSON - log warning and start fresh
        this.log.warn(
          { path: this.cacheFilePath, err: err.message },
          "Cache file corrupted - starting with empty cache"
        );
        this.cache = { entities: {}, images: {} };
        this.loaded = true;
      } else {
        // Unexpected error
        this.log.error(
          { err: err.message, path: this.cacheFilePath },
          "Failed to load entity cache"
        );
        throw err;
      }
    }
  }

  /**
   * Ensures cache is loaded before operations.
   * Lazy loads the cache on first use.
   *
   * @returns {Promise<void>}
   * @private
   */
  async ensureLoaded() {
    if (!this.loaded) {
      await this.load();
    }
  }
}

// Export after class definition
module.exports = {
  EntityCacheService,
};
