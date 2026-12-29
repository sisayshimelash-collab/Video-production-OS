"use strict";

/**
 * Entity Detector Service Tests
 *
 * Tests for Gemini-powered named entity detection. Validates entity extraction,
 * confidence filtering, timeout handling, and cache integration.
 */

const { detectEntities, batchDetectEntities } = require("./entity-detector.service");

// Mock logger
const mockLog = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  child: jest.fn(() => mockLog),
};

// These tests must not depend on a developer's .env: with a key present the service would call Gemini for real.
const KEYS = ["VPOS_GEMINI_API_KEY", "GEMINI_API_KEY"];
let savedKeys;
beforeEach(() => {
  jest.clearAllMocks();
  savedKeys = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  KEYS.forEach((k) => delete process.env[k]);
});
afterEach(() => {
  KEYS.forEach((k) => { if (savedKeys[k] === undefined) delete process.env[k]; else process.env[k] = savedKeys[k]; });
});

describe("detectEntities", () => {
  test("returns empty entities array for placeholder implementation", async () => {
    const narration = "Lionel Messi scored a stunning goal in the final match";
    const context = { fullScript: "A documentary about football legends" };

    const result = await detectEntities(narration, context, mockLog);

    expect(result).toHaveProperty("entities");
    expect(result).toHaveProperty("detectionTimeMs");
    expect(result).toHaveProperty("cached");
    expect(Array.isArray(result.entities)).toBe(true);
  });

  test("says so (warn) when it skips detection because no key is configured", async () => {
    const result = await detectEntities("Test narration text", {}, mockLog);

    expect(result.entities).toEqual([]);
    expect(mockLog.warn).toHaveBeenCalledWith(
      expect.objectContaining({ narration: expect.any(String) }),
      expect.stringContaining("No Gemini API key")
    );
  });

  describe("Gemini prompt construction (to be implemented in task 3.1)", () => {
    test("should distinguish named entities from generic concepts", async () => {
      // TODO: Implement in task 3.4
      // This test will validate entity type classification
      expect(true).toBe(true); // Placeholder
    });

    test("should filter entities by confidence score (<0.7)", async () => {
      // TODO: Implement in task 3.4
      // This test will validate confidence filtering
      expect(true).toBe(true); // Placeholder
    });
  });

  describe("Gemini API integration (to be implemented in task 3.2)", () => {
    test("should parse JSON response correctly", async () => {
      // TODO: Implement in task 3.4
      // This test will validate JSON response parsing with mocked Gemini API
      expect(true).toBe(true); // Placeholder
    });

    test("should handle invalid JSON responses gracefully", async () => {
      // TODO: Implement in task 3.4
      // This test will validate error handling for malformed responses
      expect(true).toBe(true); // Placeholder
    });

    test("should timeout after 60 seconds", async () => {
      // TODO: Implement in task 3.4
      // This test will validate timeout protection
      expect(true).toBe(true); // Placeholder
    });
  });

  describe("Cache integration (to be implemented in task 3.2)", () => {
    test("should check cache before making API call", async () => {
      // TODO: Implement in task 3.4
      // This test will validate cache hit scenario
      expect(true).toBe(true); // Placeholder
    });

    test("should store results in cache after API call", async () => {
      // TODO: Implement in task 3.4
      // This test will validate cache storage after detection
      expect(true).toBe(true); // Placeholder
    });
  });
});

describe("batchDetectEntities", () => {
  test("returns scenes with entityDetection property for placeholder implementation", async () => {
    const scenes = [
      { index: 0, text: "Scene one narration" },
      { index: 1, text: "Scene two narration" },
    ];
    const fullScript = "Complete script text";

    const result = await batchDetectEntities(scenes, fullScript, mockLog);

    expect(result).toHaveLength(2);
    expect(result[0]).toHaveProperty("entityDetection");
    expect(result[1]).toHaveProperty("entityDetection");
  });

  test("logs the scene count when it skips the batch for lack of a key", async () => {
    const scenes = [{ index: 0, text: "Test scene" }];

    await batchDetectEntities(scenes, "Test script", mockLog);

    expect(mockLog.warn).toHaveBeenCalledWith(
      expect.objectContaining({ sceneCount: 1 }),
      expect.stringContaining("No Gemini API key")
    );
  });

  describe("Batch processing (to be implemented in task 3.3)", () => {
    test("should make single Gemini API call for all scenes", async () => {
      // TODO: Implement in task 3.4
      // This test will validate batch API call optimization
      expect(true).toBe(true); // Placeholder
    });

    test("should map entities back to correct scenes", async () => {
      // TODO: Implement in task 3.4
      // This test will validate entity-to-scene mapping in batch response
      expect(true).toBe(true); // Placeholder
    });

    test("should check cache for individual scenes in parallel", async () => {
      // TODO: Implement in task 3.4
      // This test will validate parallel cache lookups
      expect(true).toBe(true); // Placeholder
    });
  });
});
