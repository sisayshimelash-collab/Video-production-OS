"use strict";

const { buildEntityDetectionPrompt } = require("./entity-detector.service");

describe("Entity Detector Service", () => {
  describe("buildEntityDetectionPrompt", () => {
    test("builds prompt with narration and context", () => {
      const narration = "Lionel Messi scored his first goal for Barcelona at Camp Nou";
      const context = "This documentary explores the career of Lionel Messi, one of the greatest footballers of all time.";

      const prompt = buildEntityDetectionPrompt(narration, context);

      expect(prompt).toContain(narration);
      expect(prompt).toContain(context);
      expect(prompt).toContain("named entity recognition system");
      expect(prompt).toContain("Wikimedia Commons");
    });

    test("truncates context to 500 characters", () => {
      const narration = "Test narration";
      const context = "a".repeat(1000); // 1000 characters

      const prompt = buildEntityDetectionPrompt(narration, context);

      // Should contain truncated context (500 chars)
      expect(prompt).toContain("a".repeat(500));
      // Should NOT contain full 1000 chars
      expect(prompt).not.toContain("a".repeat(501));
    });

    test("handles empty context", () => {
      const narration = "Neil Armstrong walked on the Moon";

      const prompt = buildEntityDetectionPrompt(narration);

      expect(prompt).toContain(narration);
      expect(prompt).toContain("Additional Context");
    });

    test("includes all entity types", () => {
      const prompt = buildEntityDetectionPrompt("test", "");

      expect(prompt).toContain("PERSON");
      expect(prompt).toContain("ORGANIZATION");
      expect(prompt).toContain("PLACE");
      expect(prompt).toContain("EVENT");
    });

    test("includes precision over recall emphasis", () => {
      const prompt = buildEntityDetectionPrompt("test", "");

      expect(prompt).toContain("PRECISION OVER RECALL");
      expect(prompt).toContain("SPECIFIC and NOTABLE");
      expect(prompt).toContain("proper nouns");
    });

    test("includes response format instructions", () => {
      const prompt = buildEntityDetectionPrompt("test", "");

      expect(prompt).toContain("JSON array");
      expect(prompt).toContain("name");
      expect(prompt).toContain("type");
      expect(prompt).toContain("confidence");
      expect(prompt).toContain("contextSnippet");
    });

    test("includes good vs bad examples", () => {
      const prompt = buildEntityDetectionPrompt("test", "");

      expect(prompt).toContain("GOOD:");
      expect(prompt).toContain("BAD:");
      // the prompt is niche-neutral (people, places, events, organizations), so it teaches with these examples
      expect(prompt).toContain("Marie Curie");
      expect(prompt).toContain("World War II");
      expect(prompt).toContain("the scientist");
    });

    test("specifies confidence scoring guidance", () => {
      const prompt = buildEntityDetectionPrompt("test", "");

      expect(prompt).toContain("0.0 and 1.0");
      expect(prompt).toContain("0.9+ for obvious entities");
      expect(prompt).toContain("0.7-0.9 for less certain");
    });
  });
});
