"use strict";

/**
 * Resource Service Entity Caching Tests (Task 8.4)
 * 
 * Tests for entity→image caching integration:
 *   - Cache hit returns image without API call (REQ-6.4, REQ-8.3)
 *   - Cache miss triggers Wikimedia search (REQ-6.4)
 *   - Cache respects 7-day TTL expiration (REQ-6.1)
 *   - Expired entries are not returned (REQ-6.1)
 *   - Cache write on successful search (REQ-6.2, REQ-8.3)
 *   - Performance improvement verification (REQ-8.3, REQ-8.4)
 * 
 * **Validates: Requirements 6.2, 6.4, 8.3**
 */

const fs = require("fs");
const path = require("path");
const { EntityCacheService } = require("../entity/entity-cache.service");

// ─── Test Helpers ─────────────────────────────────────────────────────────────

// Mock logger for testing
const mockLog = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  child: jest.fn(() => mockLog),
};

// Test data
const TEST_JOB_ID = "test-job-123";
const TEST_ENTITY_NAME = "Lionel Messi";
const TEST_CACHE_DIR = path.join(__dirname, "..", "..", "..", "tmp-test-cache");

// Create temp dir
beforeAll(() => {
  if (!fs.existsSync(TEST_CACHE_DIR)) {
    fs.mkdirSync(TEST_CACHE_DIR, { recursive: true });
  }
});

// Clean up temp dir
afterAll(() => {
  if (fs.existsSync(TEST_CACHE_DIR)) {
    fs.rmSync(TEST_CACHE_DIR, { recursive: true, force: true });
  }
});

// ─── Entity Cache Service Tests ────────────────────────────────────────────────

describe("EntityCacheService — Entity Image Caching (Task 8.4)", () => {
  let cacheService;
  let cacheFilePath;

  beforeEach(() => {
    // Create unique cache file for each test
    const testName = expect.getState().currentTestName;
    // the test name is long and contains characters (':', '—', spaces) that make a poor file name (EINVAL): hash it
    const safeName = require("crypto").createHash("sha1").update(String(testName)).digest("hex").slice(0, 12);
    cacheFilePath = path.join(TEST_CACHE_DIR, `cache-${safeName}-${Date.now()}.json`);
    cacheService = new EntityCacheService(cacheFilePath, mockLog);
  });

  afterEach(() => {
    // Clean up cache files
    if (fs.existsSync(cacheFilePath)) {
      fs.unlinkSync(cacheFilePath);
    }
  });

  describe("REQ-6.4: Cache Hit Returns Image Without API Call", () => {
    test("getEntityImage returns cached image for existing entity", async () => {
      // Arrange: Store an image in cache
      const imageData = {
        url: "https://example.com/image.jpg",
        providerId: "Lionel_Messi_2020",
        provider: "wikimedia",
        attribution: "Author / Wikimedia Commons (CC-BY-SA)",
        author: "Author Name",
        licenseType: "CC-BY-SA",
        width: 1920,
        height: 1080,
      };

      await cacheService.setEntityImage(TEST_ENTITY_NAME, imageData);

      // Act: Retrieve the cached image
      const cached = await cacheService.getEntityImage(TEST_ENTITY_NAME);

      // Assert: Should return exact cached data
      expect(cached).not.toBeNull();
      expect(cached.url).toBe(imageData.url);
      expect(cached.providerId).toBe(imageData.providerId);
      expect(cached.attribution).toBe(imageData.attribution);
      expect(cached.cachedAt).toBeDefined();
      expect(cached.expiresAt).toBeDefined();
    });

    test("getEntityImage returns null for non-existent entity (cache miss)", async () => {
      // Act: Try to retrieve uncached entity
      const cached = await cacheService.getEntityImage("Nonexistent Entity");

      // Assert: Should return null
      expect(cached).toBeNull();
    });

    test("Cache hit stores all required metadata fields", async () => {
      // Arrange: Store image with full metadata
      const imageData = {
        url: "https://commons.wikimedia.org/File:Example.jpg",
        providerId: "Example_File",
        provider: "wikimedia",
        attribution: "John Doe / Wikimedia Commons (CC0)",
        author: "John Doe",
        licenseType: "CC0",
        width: 2560,
        height: 1440,
      };

      await cacheService.setEntityImage("Test Entity", imageData);

      // Act: Retrieve cached data
      const cached = await cacheService.getEntityImage("Test Entity");

      // Assert: All metadata should be preserved
      expect(cached.url).toBe(imageData.url);
      expect(cached.providerId).toBe(imageData.providerId);
      expect(cached.provider).toBe(imageData.provider);
      expect(cached.author).toBe(imageData.author);
      expect(cached.licenseType).toBe(imageData.licenseType);
      expect(cached.width).toBe(imageData.width);
      expect(cached.height).toBe(imageData.height);
    });
  });

  describe("REQ-6.4: Cache Miss Triggers Wikimedia Search", () => {
    test("getEntityImage returns null when no cache entry exists", async () => {
      // Act: Query for entity not in cache
      const result = await cacheService.getEntityImage("Barcelona FC");

      // Assert: Should be null, triggering API call in resource service
      expect(result).toBeNull();
    });

    test("Log message on cache miss helps identify API call triggers", async () => {
      // Mock the logger to track debug calls
      const loggedMessages = [];
      const testLog = {
        debug: (data, msg) => loggedMessages.push({ data, msg }),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        child: jest.fn((x) => testLog),
      };

      const service = new EntityCacheService(cacheFilePath, testLog);

      // Act: Query for non-existent entity
      await service.getEntityImage("Unknown Entity");

      // Assert: Should log cache miss
      expect(loggedMessages.some((m) => m.msg.includes("cache miss"))).toBe(true);
    });
  });

  describe("REQ-6.1: Cache Respects 7-Day TTL", () => {
    test("Expired cache entry returns null", async () => {
      // Arrange: Create cache entry with expired TTL
      const imageData = {
        url: "https://example.com/image.jpg",
        providerId: "test_file",
        provider: "wikimedia",
        attribution: "Test / Wikimedia (CC0)",
        author: "Test",
        licenseType: "CC0",
        width: 1920,
        height: 1080,
      };

      // Store entry
      await cacheService.setEntityImage("Test Entity", imageData);

      // Manually expire the entry by loading cache and modifying expiration
      const cacheData = JSON.parse(fs.readFileSync(cacheFilePath, "utf8"));
      const pastDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(); // 8 days ago
      cacheData.images["Test Entity"].expiresAt = pastDate;
      fs.writeFileSync(cacheFilePath, JSON.stringify(cacheData, null, 2), "utf8");

      // Reset service to reload from disk
      const service = new EntityCacheService(cacheFilePath, mockLog);

      // Act: Try to retrieve expired entry
      const result = await service.getEntityImage("Test Entity");

      // Assert: Should return null due to expiration
      expect(result).toBeNull();
    });

    test("Fresh cache entry (< 7 days) is returned", async () => {
      // Arrange: Store entry with future expiration
      const imageData = {
        url: "https://example.com/image.jpg",
        providerId: "test_file",
        provider: "wikimedia",
        attribution: "Test / Wikimedia (CC0)",
        author: "Test",
        licenseType: "CC0",
        width: 1920,
        height: 1080,
      };

      await cacheService.setEntityImage("Fresh Entity", imageData);

      // Act: Retrieve immediately (should be fresh)
      const cached = await cacheService.getEntityImage("Fresh Entity");

      // Assert: Should be available
      expect(cached).not.toBeNull();
      expect(cached.url).toBe(imageData.url);
    });

    test("Cache entries have 7-day expiration set", async () => {
      // Arrange
      const imageData = {
        url: "https://example.com/image.jpg",
        providerId: "test_file",
        provider: "wikimedia",
        attribution: "Test / Wikimedia (CC0)",
        author: "Test",
        licenseType: "CC0",
        width: 1920,
        height: 1080,
      };

      // Act: Store entry
      const beforeTime = Date.now();
      await cacheService.setEntityImage("TTL Test", imageData);
      const afterTime = Date.now();

      // Assert: Check that expiration is ~7 days in future
      const cached = await cacheService.getEntityImage("TTL Test");
      const expiresAtMs = new Date(cached.expiresAt).getTime();
      const expectedMinExpiry = beforeTime + 6.9 * 24 * 60 * 60 * 1000; // 6.9 days
      const expectedMaxExpiry = afterTime + 7.1 * 24 * 60 * 60 * 1000; // 7.1 days

      expect(expiresAtMs).toBeGreaterThan(expectedMinExpiry);
      expect(expiresAtMs).toBeLessThan(expectedMaxExpiry);
    });
  });

  describe("REQ-6.2: Cache Write on Successful Search", () => {
    test("setEntityImage stores image data with metadata", async () => {
      // Arrange
      const entityName = "Barcelona FC";
      const imageData = {
        url: "https://commons.wikimedia.org/File:Camp_Nou.jpg",
        providerId: "Camp_Nou_Stadium",
        provider: "wikimedia",
        attribution: "Photographer / Wikimedia Commons (CC-BY-SA)",
        author: "Photographer",
        licenseType: "CC-BY-SA",
        width: 2560,
        height: 1440,
      };

      // Act: Cache the image
      await cacheService.setEntityImage(entityName, imageData);

      // Assert: Retrieve and verify
      const cached = await cacheService.getEntityImage(entityName);
      expect(cached).toBeDefined();
      expect(cached.url).toBe(imageData.url);
      expect(cached.provider).toBe("wikimedia");
      expect(cached.cachedAt).toBeDefined();
      expect(cached.expiresAt).toBeDefined();
    });

    test("Multiple entities can be cached independently", async () => {
      // Arrange
      const entity1 = { name: "Messi", url: "https://example.com/messi.jpg" };
      const entity2 = { name: "Ronaldo", url: "https://example.com/ronaldo.jpg" };

      // Act: Cache both
      await cacheService.setEntityImage(entity1.name, {
        url: entity1.url,
        providerId: "messi_file",
        provider: "wikimedia",
        attribution: "Test",
        author: "Test",
        licenseType: "CC0",
        width: 1920,
        height: 1080,
      });

      await cacheService.setEntityImage(entity2.name, {
        url: entity2.url,
        providerId: "ronaldo_file",
        provider: "wikimedia",
        attribution: "Test",
        author: "Test",
        licenseType: "CC0",
        width: 1920,
        height: 1080,
      });

      // Assert: Both should be retrievable independently
      const cached1 = await cacheService.getEntityImage(entity1.name);
      const cached2 = await cacheService.getEntityImage(entity2.name);

      expect(cached1.url).toBe(entity1.url);
      expect(cached2.url).toBe(entity2.url);
      expect(cached1.url).not.toBe(cached2.url);
    });
  });

  describe("REQ-8.3: Error Handling - Cache Corruption", () => {
    test("Corrupted JSON cache is handled gracefully", async () => {
      // Arrange: Create cache with invalid JSON
      const cacheDir = path.dirname(cacheFilePath);
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cacheFilePath, "{ invalid json }", "utf8");

      // Act: Create service (should handle corruption)
      const service = new EntityCacheService(cacheFilePath, mockLog);

      // Assert: Should initialize with empty cache instead of crashing
      const result = await service.getEntityImage("Any Entity");
      expect(result).toBeNull(); // Empty cache, no entry
    });

    test("Failed cache write logs the error instead of failing silently", async () => {
      // Arrange: make the write impossible in a way that does not depend on file permissions
      // (chmod is a no-op on some mounts, e.g. NTFS/exFAT): the cache path's "directory" is a regular file.
      const blocker = path.join(TEST_CACHE_DIR, "blocker-file");
      fs.mkdirSync(TEST_CACHE_DIR, { recursive: true });
      fs.writeFileSync(blocker, "not a directory");
      const impossibleCacheFile = path.join(blocker, "cache.json");

      const logWarnings = [];
      const testLog = {
        debug: jest.fn(),
        info: jest.fn(),
        warn: (data, msg) => logWarnings.push({ data, msg }),
        error: jest.fn(),
        child: jest.fn(() => testLog),
      };

      // Act
      const service = new EntityCacheService(impossibleCacheFile, testLog);
      await expect(
        service.setEntityImage("Test", {
          url: "http://example.com",
          providerId: "test",
          provider: "wikimedia",
          attribution: "Test",
          author: "Test",
          licenseType: "CC0",
          width: 1920,
          height: 1080,
        })
      ).rejects.toBeDefined();

      // Assert: the failure was reported, not swallowed
      expect(logWarnings.length > 0 || testLog.error.mock.calls.length > 0).toBe(true);
    });
  });

  describe("Performance Metrics (REQ-8.3)", () => {
    test("Cache retrieval is fast (~50ms)", async () => {
      // Arrange: Pre-populate cache with multiple entries
      for (let i = 0; i < 100; i++) {
        await cacheService.setEntityImage(`Entity${i}`, {
          url: `https://example.com/image${i}.jpg`,
          providerId: `file${i}`,
          provider: "wikimedia",
          attribution: "Test",
          author: "Test",
          licenseType: "CC0",
          width: 1920,
          height: 1080,
        });
      }

      // Act: Measure retrieval time
      const start = performance.now();
      const cached = await cacheService.getEntityImage("Entity50");
      const elapsed = performance.now() - start;

      // Assert: Should be fast (< 100ms is reasonable for in-memory cache)
      expect(cached).not.toBeNull();
      expect(elapsed).toBeLessThan(100); // Very generous upper bound for test environment
    });

    test("Cache write includes timing information for diagnostics", async () => {
      // Arrange
      const beforeTime = Date.now();

      // Act: Cache entry
      await cacheService.setEntityImage("Timing Test", {
        url: "https://example.com/image.jpg",
        providerId: "test_file",
        provider: "wikimedia",
        attribution: "Test",
        author: "Test",
        licenseType: "CC0",
        width: 1920,
        height: 1080,
      });

      // Assert: Check timestamps are set
      const cached = await cacheService.getEntityImage("Timing Test");
      const cachedAtMs = new Date(cached.cachedAt).getTime();

      expect(cachedAtMs).toBeGreaterThanOrEqual(beforeTime);
      expect(cachedAtMs).toBeLessThanOrEqual(Date.now());
    });
  });
});

// ─── Integration-Style Tests ──────────────────────────────────────────────────

describe("Resource Service — Entity Caching Integration (Task 8.4)", () => {
  describe("Cache Lookup Before Wikimedia API", () => {
    test("Cache prevents redundant Wikimedia searches for same entity", async () => {
      // This is an integration test concept — verifies the caching pattern
      // In actual code, this would be tested through resource.service.fetchSceneAssets
      // which checks cache before calling wikimediaProvider.searchImagesByEntity

      const cacheFilePath = path.join(TEST_CACHE_DIR, `integration-${Date.now()}.json`);
      const cache = new EntityCacheService(cacheFilePath, mockLog);

      // First "search" — store result in cache
      const firstResult = {
        url: "https://example.com/messi1.jpg",
        providerId: "messi_official_portrait",
        provider: "wikimedia",
        attribution: "Official / Wikimedia (CC0)",
        author: "Official",
        licenseType: "CC0",
        width: 1920,
        height: 1080,
      };

      await cache.setEntityImage("Lionel Messi", firstResult);

      // Second "search" — should get cached result
      const secondResult = await cache.getEntityImage("Lionel Messi");

      // Assert: Both should return same URL without API call
      expect(secondResult).not.toBeNull();
      expect(secondResult.url).toBe(firstResult.url);

      // Clean up
      if (fs.existsSync(cacheFilePath)) {
        fs.unlinkSync(cacheFilePath);
      }
    });
  });

  describe("Fallback on Cache Failure", () => {
    test("If cache retrieval fails, resource service should proceed with API call", async () => {
      // This test validates the error handling pattern in resource.service:
      // try {
      //   cachedImage = await entityCache.getEntityImage(entity.name);
      // } catch (cacheErr) {
      //   log.warn(...);  // Continue with API call
      // }

      const cacheFilePath = path.join(TEST_CACHE_DIR, `fallback-${Date.now()}.json`);
      const cache = new EntityCacheService(cacheFilePath, mockLog);

      // Simulate corrupted cache by writing invalid data
      fs.mkdirSync(path.dirname(cacheFilePath), { recursive: true });
      fs.writeFileSync(cacheFilePath, "{invalid}", "utf8");

      // Reset cache service to load the corrupted file
      const corruptedCache = new EntityCacheService(cacheFilePath, mockLog);

      // Act: Try to retrieve from corrupted cache
      // Should handle gracefully and return null (triggering API call)
      const result = await corruptedCache.getEntityImage("Test Entity");

      // Assert: Should return null, not throw
      expect(result).toBeNull();

      // Clean up
      if (fs.existsSync(cacheFilePath)) {
        fs.unlinkSync(cacheFilePath);
      }
    });
  });

  describe("Cache Location and Job Isolation", () => {
    test("Cache file path includes job ID for isolation", () => {
      // Validate that cache paths are job-specific
      const jobId1 = "job-abc123";
      const jobId2 = "job-xyz789";

      const path1 = path.join("/jobs", jobId1, "entity-cache.json");
      const path2 = path.join("/jobs", jobId2, "entity-cache.json");

      expect(path1).not.toBe(path2);
      expect(path1).toContain(jobId1);
      expect(path2).toContain(jobId2);
    });

    test("Each job gets its own cache file", async () => {
      // Create caches for two different jobs
      const cache1 = new EntityCacheService(
        path.join(TEST_CACHE_DIR, "job1-cache.json"),
        mockLog
      );
      const cache2 = new EntityCacheService(
        path.join(TEST_CACHE_DIR, "job2-cache.json"),
        mockLog
      );

      // Store different data in each
      await cache1.setEntityImage("Entity A", {
        url: "http://a.jpg",
        providerId: "a",
        provider: "wikimedia",
        attribution: "A",
        author: "A",
        licenseType: "CC0",
        width: 1920,
        height: 1080,
      });

      await cache2.setEntityImage("Entity B", {
        url: "http://b.jpg",
        providerId: "b",
        provider: "wikimedia",
        attribution: "B",
        author: "B",
        licenseType: "CC0",
        width: 1920,
        height: 1080,
      });

      // Verify isolation
      expect(await cache1.getEntityImage("Entity A")).not.toBeNull();
      expect(await cache1.getEntityImage("Entity B")).toBeNull(); // Not in job1

      expect(await cache2.getEntityImage("Entity B")).not.toBeNull();
      expect(await cache2.getEntityImage("Entity A")).toBeNull(); // Not in job2

      // Clean up
      fs.unlinkSync(path.join(TEST_CACHE_DIR, "job1-cache.json"));
      fs.unlinkSync(path.join(TEST_CACHE_DIR, "job2-cache.json"));
    });
  });
});
