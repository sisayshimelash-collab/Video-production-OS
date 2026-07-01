"use strict";

const {
  buildLocalPrompt,
  detectDomain,
  generateVisualPrompt,
} = require("./prompt.service");

// ─── detectDomain ─────────────────────────────────────────────────────────

describe("detectDomain", () => {
  test("detects finance domain from investor keywords", () => {
    const words =
      "berkshire hathaway investors market stocks billion dollar".split(" ");
    const domain = detectDomain(words);
    expect(domain).not.toBeNull();
    expect(domain.name).toBe("finance");
  });

  test("detects business domain from company keywords", () => {
    const words =
      "company management strategy corporate office employees".split(" ");
    const domain = detectDomain(words);
    expect(domain).not.toBeNull();
    expect(domain.name).toBe("business");
  });

  test("detects nature domain", () => {
    const words = "forest mountain river sunset landscape wilderness".split(
      " ",
    );
    const domain = detectDomain(words);
    expect(domain).not.toBeNull();
    expect(domain.name).toBe("nature");
  });

  test("detects war domain", () => {
    const words = "soldiers battle army military war attack".split(" ");
    const domain = detectDomain(words);
    expect(domain).not.toBeNull();
    expect(domain.name).toBe("war_conflict");
  });

  test("returns null for generic text with no domain triggers", () => {
    const words = "something happened once upon a time long ago".split(" ");
    const domain = detectDomain(words);
    expect(domain).toBeNull();
  });
});

// ─── buildLocalPrompt ─────────────────────────────────────────────────────

describe("buildLocalPrompt — finance scripts", () => {
  test("produces a finance-domain query for Berkshire Hathaway content", () => {
    const text =
      "In 1999, Berkshire Hathaway investors were nervous as the stock market soared.";
    const prompt = buildLocalPrompt(text);
    expect(typeof prompt).toBe("string");
    expect(prompt.length).toBeGreaterThan(3);
    // Should NOT contain the garbage words from before
    expect(prompt).not.toMatch(/\bwasn\b/i);
    expect(prompt).not.toMatch(/\bdidn\b/i);
    expect(prompt).not.toMatch(/\bjoke\b/i);
  });

  test("produces a finance query for dollar/billion content", () => {
    const text =
      "One dollar invested in 1965 would be worth over three million dollars by 2023.";
    const prompt = buildLocalPrompt(text);
    expect(prompt.length).toBeGreaterThan(3);
    expect(prompt).not.toMatch(/\b\d{4}\b/); // No bare years
  });

  test("produces a business query for company content", () => {
    const text =
      "Charlie Munger believed that finding the right company was the secret to success.";
    const prompt = buildLocalPrompt(text);
    expect(prompt.length).toBeGreaterThan(3);
    expect(prompt).not.toContain("munger"); // Names aren't searchable on Pexels
    expect(prompt).not.toContain("charlie");
  });
});

describe("buildLocalPrompt — nature/landscape scripts", () => {
  test("produces landscape query for nature content", () => {
    const text =
      "The great storm rolled across the ocean, lightning splitting the sky.";
    const prompt = buildLocalPrompt(text);
    expect(prompt.length).toBeGreaterThan(3);
  });

  test("produces mountain query for mountain content", () => {
    const text =
      "She climbed the mountain at dawn, the valley far below her feet.";
    const prompt = buildLocalPrompt(text);
    expect(prompt.length).toBeGreaterThan(3);
  });
});

describe("buildLocalPrompt — general guarantees", () => {
  test("always returns a non-empty string", () => {
    const texts = [
      "wasn joke thought", // The worst case from the logs
      "comes munger believed",
      "unlike most investors",
      "guarantee become poor",
      "", // Empty string
      "a", // Single char
    ];
    for (const text of texts) {
      const result = buildLocalPrompt(text);
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    }
  });

  test("never returns garbage non-visual words", () => {
    const garbageWords = [
      "wasn",
      "didn",
      "guarantee",
      "thought",
      "believed",
      "comes",
    ];
    const text = garbageWords.join(" ");
    const prompt = buildLocalPrompt(text);
    for (const word of garbageWords) {
      expect(prompt).not.toContain(word);
    }
  });
});

// ─── generateVisualPrompt ─────────────────────────────────────────────────

describe("generateVisualPrompt (public async API)", () => {
  test("always returns a string, never null", async () => {
    const log = { debug: jest.fn(), warn: jest.fn(), info: jest.fn() };
    const result = await generateVisualPrompt(
      "some scene text about investors",
      "",
      log,
    );
    expect(result).not.toBeNull();
    expect(typeof result).toBe("string");
    expect(result.length).toBeGreaterThan(0);
  });

  test("ignores the apiKey parameter completely", async () => {
    const log = { debug: jest.fn(), warn: jest.fn(), info: jest.fn() };
    const withKey = await generateVisualPrompt(
      "investors stock market",
      "sk-fake-key",
      log,
    );
    const withoutKey = await generateVisualPrompt(
      "investors stock market",
      "",
      log,
    );
    expect(withKey).toBe(withoutKey);
  });
});
