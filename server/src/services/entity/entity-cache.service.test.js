"use strict";

const { describe, it, expect, beforeEach, afterEach } = require("@jest/globals");
const fs = require("fs").promises;
const path = require("path");
const { EntityCacheService } = require("./entity-cache.service");

describe("EntityCacheService", () => {
  let cacheService;
  let testCachePath;
  let mockLog;

  beforeEach(() => {
    // Create a test cache path in a temp directory
    testCachePath = path.join(__dirname, "test-cache", `cache-${Date.now()}.json`);
    
    // Mock logger
    mockLog = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };

    cacheService = new EntityCacheService(testCachePath, mockLog);
  });

  afterEach(async () => {
    // Clean up test cache file
    try {
      await fs.unlink(testCachePath);
      await fs.rmdir(path.dirname(testCachePath));
    } catch (err) {
      // Ignore errors if file/dir doesn't exist
    }
  });

  describe("hashText", () => {
    it("should generate consistent hashes for same text", () => {
      const text = "Lionel Messi scored a goal";
      const hash1 = cacheService.hashText(text);
      const hash2 = cacheService.hashText(text);

      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64); // SHA-256 produces 64 hex characters
    });

    it("should generate different hashes for different text", () => {
      const text1 = "Lionel Messi scored a goal";
      const text2 = "Cristiano Ronaldo scored a goal";
      const hash1 = cacheService.hashText(text1);
      const hash2 = cacheService.hashText(text2);

      expect(hash1).not.toBe(hash2);
    });
  });

  describe("Entity Detection Cache", () => {
    it("should return null for cache miss", async () => {
      const result = await cacheService.getEntityDetection("Unknown narration");
      expect(result).toBeNull();
    });

    it("should cache and retrieve entity detection results", async () => {
      const narration = "Lionel Messi scored his first goal for Barcelona";
      const entities = [
        { name: "Lionel Messi", type: "person", confidence: 0.95 },
        { name: "Barcelona", type: "organization", confidence: 0.92 },
      ];

      // Set cache
      await cacheService.setEntityDetection(narration, entities);

      // Retrieve cache
      const retrieved = await cacheService.getEntityDetection(narration);

      expect(retrieved).toEqual(entities);
    });

    it("should return null for expired entity detection cache", async () => {
      const narration = "Test narration";
      const entities = [{ name: "Test Entity", type: "person", confidence: 0.9 }];

      // Set cache
      await cacheService.setEntityDetection(narration, entities);

      // Manually expire the cache entry
      const hash = cacheService.hashText(narration);
      cacheService.cache.entities[hash].expiresAt = new Date(Date.now() - 1000).toISOString();

      // Try to retrieve expired cache
      const retrieved = await cacheService.getEntityDetection(narration);

      expect(retrieved).toBeNull();
    });

    it("should distinguish between similar narrations", async () => {
      const narration1 = "Lionel Messi scored a goal";
      const narration2 = "Lionel Messi scored two goals";
      const entities1 = [{ name: "Lionel Messi", type: "person", confidence: 0.95 }];
      const entities2 = [
        { name: "Lionel Messi", type: "person", confidence: 0.95 },
        { name: "Barcelona", type: "organization", confidence: 0.9 },
      ];

      await cacheService.setEntityDetection(narration1, entities1);
      await cacheService.setEntityDetection(narration2, entities2);

      const retrieved1 = await cacheService.getEntityDetection(narration1);
      const retrieved2 = await cacheService.getEntityDetection(narration2);

      expect(retrieved1).toEqual(entities1);
      expect(retrieved2).toEqual(entities2);
    });
  });

  describe("Entity Image Cache", () => {
    it("should return null for cache miss", async () => {
      const result = await cacheService.getEntityImage("Unknown Entity");
      expect(result).toBeNull();
    });

    it("should cache and retrieve entity image data", async () => {
      const entityName = "Lionel Messi";
      const imageData = {
        url: "https://upload.wikimedia.org/wikipedia/commons/test.jpg",
        attribution: "Test Author / Wikimedia Commons (CC BY-SA 3.0)",
        width: 1920,
        height: 1080,
      };

      // Set cache
      await cacheService.setEntityImage(entityName, imageData);

      // Retrieve cache
      const retrieved = await cacheService.getEntityImage(entityName);

      expect(retrieved.url).toBe(imageData.url);
      expect(retrieved.attribution).toBe(imageData.attribution);
      expect(retrieved.width).toBe(imageData.width);
      expect(retrieved.height).toBe(imageData.height);
      expect(retrieved.cachedAt).toBeDefined();
      expect(retrieved.expiresAt).toBeDefined();
    });

    it("should return null for expired entity image cache", async () => {
      const entityName = "Test Entity";
      const imageData = {
        url: "https://example.com/image.jpg",
        attribution: "Test",
        width: 1920,
        height: 1080,
      };

      // Set cache
      await cacheService.setEntityImage(entityName, imageData);

      // Manually expire the cache entry
      cacheService.cache.images[entityName].expiresAt = new Date(Date.now() - 1000).toISOString();

      // Try to retrieve expired cache
      const retrieved = await cacheService.getEntityImage(entityName);

      expect(retrieved).toBeNull();
    });

    it("should handle multiple entity images independently", async () => {
      const entity1 = "Lionel Messi";
      const entity2 = "Camp Nou";
      const imageData1 = {
        url: "https://example.com/messi.jpg",
        attribution: "Author 1",
        width: 1920,
        height: 1080,
      };
      const imageData2 = {
        url: "https://example.com/campnou.jpg",
        attribution: "Author 2",
        width: 2560,
        height: 1440,
      };

      await cacheService.setEntityImage(entity1, imageData1);
      await cacheService.setEntityImage(entity2, imageData2);

      const retrieved1 = await cacheService.getEntityImage(entity1);
      const retrieved2 = await cacheService.getEntityImage(entity2);

      expect(retrieved1.url).toBe(imageData1.url);
      expect(retrieved2.url).toBe(imageData2.url);
    });
  });

  describe("Persistence", () => {
    it("should persist cache to file on save", async () => {
      const narration = "Test narration";
      const entities = [{ name: "Test", type: "person", confidence: 0.9 }];

      await cacheService.setEntityDetection(narration, entities);

      // Check that file exists
      const fileExists = await fs.access(testCachePath).then(() => true).catch(() => false);
      expect(fileExists).toBe(true);

      // Verify file content
      const fileContent = await fs.readFile(testCachePath, "utf8");
      const parsedContent = JSON.parse(fileContent);

      expect(parsedContent.entities).toBeDefined();
      expect(Object.keys(parsedContent.entities).length).toBeGreaterThan(0);
    });

    it("should load cache from existing file", async () => {
      const narration = "Persistent test";
      const entities = [{ name: "Persistent Entity", type: "place", confidence: 0.88 }];

      // Create first cache instance and save data
      const cache1 = new EntityCacheService(testCachePath, mockLog);
      await cache1.setEntityDetection(narration, entities);

      // Create second cache instance (should load from file)
      const cache2 = new EntityCacheService(testCachePath, mockLog);
      const retrieved = await cache2.getEntityDetection(narration);

      expect(retrieved).toEqual(entities);
    });

    it("should handle missing cache file gracefully", async () => {
      const nonExistentPath = path.join(__dirname, "test-cache", "nonexistent.json");
      const cache = new EntityCacheService(nonExistentPath, mockLog);

      // Should not throw error
      const result = await cache.getEntityDetection("Test");
      expect(result).toBeNull();

      // Clean up
      try {
        await fs.unlink(nonExistentPath);
        await fs.rmdir(path.dirname(nonExistentPath));
      } catch (err) {
        // Ignore
      }
    });

    it("should handle corrupted cache file gracefully", async () => {
      // Write corrupted JSON to cache file
      await fs.mkdir(path.dirname(testCachePath), { recursive: true });
      await fs.writeFile(testCachePath, "{ invalid json }", "utf8");

      const cache = new EntityCacheService(testCachePath, mockLog);

      // Should not throw error and should start with empty cache
      const result = await cache.getEntityDetection("Test");
      expect(result).toBeNull();
      expect(mockLog.warn).toHaveBeenCalled();
    });
  });

  describe("TTL Expiration", () => {
    it("should set expiration 7 days in future for entity detection", async () => {
      const narration = "Test narration";
      const entities = [{ name: "Test", type: "person", confidence: 0.9 }];

      await cacheService.setEntityDetection(narration, entities);

      const hash = cacheService.hashText(narration);
      const cached = cacheService.cache.entities[hash];

      const expiresAt = new Date(cached.expiresAt);
      const detectedAt = new Date(cached.detectedAt);
      const diffMs = expiresAt.getTime() - detectedAt.getTime();
      const expectedTTL = 7 * 24 * 60 * 60 * 1000; // 7 days in ms

      expect(diffMs).toBe(expectedTTL);
    });

    it("should set expiration 7 days in future for entity images", async () => {
      const entityName = "Test Entity";
      const imageData = {
        url: "https://example.com/image.jpg",
        attribution: "Test",
        width: 1920,
        height: 1080,
      };

      await cacheService.setEntityImage(entityName, imageData);

      const cached = cacheService.cache.images[entityName];
      const expiresAt = new Date(cached.expiresAt);
      const cachedAt = new Date(cached.cachedAt);
      const diffMs = expiresAt.getTime() - cachedAt.getTime();
      const expectedTTL = 7 * 24 * 60 * 60 * 1000; // 7 days in ms

      expect(diffMs).toBe(expectedTTL);
    });
  });
});
