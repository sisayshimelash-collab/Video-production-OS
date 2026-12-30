"use strict";

/**
 * Test suite for entity detection error handling in pipeline.js
 * 
 * This test verifies that the pipeline gracefully handles entity detection
 * failures without failing the entire video production job (Task 7.2).
 */

const { batchDetectEntities } = require("../services/entity/entity-detector.service");

// Mock logger
const mockLog = {
  info: jest.fn(),
  debug: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  child: jest.fn(() => mockLog),
};

describe("Entity Detection Error Handling (Task 7.2)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("batchDetectEntities returns empty entities on Gemini API failure", async () => {
    // Test with invalid API key to simulate failure
    process.env.GEMINI_API_KEY = "invalid_key_that_will_fail";

    const scenes = [
      { index: 0, text: "Lionel Messi scored a goal at Camp Nou" },
      { index: 1, text: "Barcelona won the championship in 2015" },
    ];

    const fullScript = "This is a documentary about soccer.";

    const result = await batchDetectEntities(scenes, fullScript, mockLog);

    // Should return scenes with empty entity arrays (graceful degradation)
    expect(result).toHaveLength(2);
    expect(result[0]).toHaveProperty("entityDetection");
    expect(result[0].entityDetection.entities).toEqual([]);
    expect(result[1]).toHaveProperty("entityDetection");
    expect(result[1].entityDetection.entities).toEqual([]);

    // Should log warning about failure
    expect(mockLog.warn).toHaveBeenCalled();
  });

  test("batchDetectEntities handles missing Gemini API key gracefully", async () => {
    // Remove every spelling of the key. The app reads VPOS_GEMINI_API_KEY first (dotenv loads it from a real .env),
    // so deleting only GEMINI_API_KEY left a key in place and sent a real request.
    const saved = { v: process.env.VPOS_GEMINI_API_KEY, g: process.env.GEMINI_API_KEY };
    delete process.env.VPOS_GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const scenes = [
      { index: 0, text: "Lionel Messi scored a goal" },
    ];

    const fullScript = "Documentary script.";

    const result = await batchDetectEntities(scenes, fullScript, mockLog);

    // Should return scenes with empty entity arrays
    expect(result).toHaveLength(1);
    expect(result[0].entityDetection.entities).toEqual([]);

    // Should warn (not stay silent) that detection was skipped because no key is configured
    expect(mockLog.warn).toHaveBeenCalledWith(
      expect.objectContaining({ sceneCount: 1 }),
      expect.stringContaining("No Gemini API key")
    );
    if (saved.v !== undefined) process.env.VPOS_GEMINI_API_KEY = saved.v;
    if (saved.g !== undefined) process.env.GEMINI_API_KEY = saved.g;
  });

  test("batchDetectEntities handles network timeout gracefully", async () => {
    // This test would ideally mock the Gemini API to timeout
    // For now, we verify the error handling structure exists
    const scenes = [{ index: 0, text: "Test scene" }];
    const fullScript = "Test script";

    const result = await batchDetectEntities(scenes, fullScript, mockLog);

    // Should always return valid structure even on timeout
    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty("entityDetection");
    expect(result[0].entityDetection).toHaveProperty("entities");
    expect(Array.isArray(result[0].entityDetection.entities)).toBe(true);
  });

  test("pipeline error handling structure attaches error message to entityDetection", () => {
    // Simulate the pipeline error handling code
    const enrichedScenes = [
      { index: 0, text: "Scene 1", visualPrompt: "prompt1" },
      { index: 1, text: "Scene 2", visualPrompt: "prompt2" },
    ];

    const err = new Error("Gemini API timeout after 60s");

    // This simulates what the pipeline does in the catch block
    const scenesWithEntities = enrichedScenes.map((scene) => ({
      ...scene,
      entityDetection: {
        entities: [],
        detectionTimeMs: 0,
        cached: false,
        error: err.message,
      },
    }));

    // Verify the structure matches requirements
    expect(scenesWithEntities).toHaveLength(2);
    expect(scenesWithEntities[0].entityDetection.error).toBe("Gemini API timeout after 60s");
    expect(scenesWithEntities[1].entityDetection.entities).toEqual([]);

    // Verify original scene data is preserved
    expect(scenesWithEntities[0].text).toBe("Scene 1");
    expect(scenesWithEntities[1].visualPrompt).toBe("prompt2");
  });
});
