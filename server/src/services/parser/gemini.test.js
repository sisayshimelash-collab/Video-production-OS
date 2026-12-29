"use strict";

jest.mock("@google/genai", () => {
  const mockGenerateContent = jest.fn();
  return {
    GoogleGenAI: jest.fn().mockImplementation(() => ({
      models: { generateContent: mockGenerateContent },
    })),
    _mockGenerateContent: mockGenerateContent,
  };
});

const { _mockGenerateContent } = require("@google/genai");
const {
  enrichScenesWithGemini,
  parseGeminiResponse,
  validateContract,
} = require("./gemini.service");

function makeScenes(texts) {
  return texts.map((text, i) => ({
    index: i,
    text,
    visualPrompt: `local_fallback_${i}`,
    assets: [],
    audioPath: null,
    audioTimings: [],
    durationHint: 5,
    keywords: [],
  }));
}

const mockLog = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  child: jest.fn(() => mockLog),
};

beforeEach(() => jest.clearAllMocks());

// ─── validateContract ─────────────────────────────────────────────────────────

describe("validateContract", () => {
  const scene = { index: 0, visualPrompt: "fallback query" };

  test("accepts valid stock contract", () => {
    const result = validateContract(
      {
        visualPrimitive: "stock",
        emotionalPeak: false,
        assetFallback: {
          searchKeywords: "stadium crowd",
          styleProfile: "dark_cinematic",
        },
      },
      scene,
    );
    expect(result.visualPrimitive).toBe("stock");
    expect(result.assetFallback.searchKeywords).toBe("stadium crowd");
  });

  // Programmatic primitives are disabled by design: the model may still suggest them, and each one is forced to
  // "stock" with no componentData (see FORBIDDEN_PRIMITIVES in gemini.service.js).
  test("converts a stat_card suggestion to stock (primitives are disabled)", () => {
    const result = validateContract(
      {
        visualPrimitive: "stat_card",
        emotionalPeak: false,
        componentData: { label: "GOALS", value: 91, suffix: "GOALS" },
        assetFallback: {
          searchKeywords: "stadium",
          styleProfile: "dark_cinematic",
        },
      },
      scene,
    );
    expect(result.visualPrimitive).toBe("stock");
    expect(result.componentData).toBeNull();
    expect(result.assetFallback.searchKeywords).toBe("stadium");
  });

  test("falls back to stock when stat_card has invalid componentData", () => {
    const result = validateContract(
      {
        visualPrimitive: "stat_card",
        componentData: { label: "GOALS" }, // missing value
        assetFallback: {
          searchKeywords: "stadium",
          styleProfile: "dark_cinematic",
        },
      },
      scene,
    );
    expect(result.visualPrimitive).toBe("stock");
  });

  test("converts a quote_card suggestion to stock", () => {
    const result = validateContract(
      {
        visualPrimitive: "quote_card",
        componentData: { quote: "Football is life", author: "Shankly" },
        assetFallback: {
          searchKeywords: "stadium",
          styleProfile: "dark_cinematic",
        },
      },
      scene,
    );
    expect(result.visualPrimitive).toBe("stock");
    expect(result.componentData).toBeNull();
  });

  test("converts a timeline_card suggestion to stock", () => {
    const result = validateContract(
      {
        visualPrimitive: "timeline_card",
        componentData: {
          year: "1992",
          event: "Premier League founded",
          detail: "Changed football forever",
        },
        assetFallback: {
          searchKeywords: "stadium",
          styleProfile: "dark_cinematic",
        },
      },
      scene,
    );
    expect(result.visualPrimitive).toBe("stock");
    expect(result.componentData).toBeNull();
  });

  test("falls back to local prompt when searchKeywords is missing", () => {
    const result = validateContract(
      {
        visualPrimitive: "stock",
        assetFallback: { styleProfile: "dark_cinematic" }, // no searchKeywords
      },
      scene,
    );
    expect(result.assetFallback.searchKeywords).toBe("fallback query");
  });

  test("rejects unknown primitive and uses stock", () => {
    const result = validateContract(
      {
        visualPrimitive: "alien_primitive",
        assetFallback: {
          searchKeywords: "stadium",
          styleProfile: "dark_cinematic",
        },
      },
      scene,
    );
    expect(result.visualPrimitive).toBe("stock");
  });

  test("emotionalPeak is boolean", () => {
    const a = validateContract(
      {
        visualPrimitive: "stock",
        emotionalPeak: true,
        assetFallback: { searchKeywords: "x", styleProfile: "dark_cinematic" },
      },
      scene,
    );
    const b = validateContract(
      {
        visualPrimitive: "stock",
        emotionalPeak: false,
        assetFallback: { searchKeywords: "x", styleProfile: "dark_cinematic" },
      },
      scene,
    );
    expect(a.emotionalPeak).toBe(true);
    expect(b.emotionalPeak).toBe(false);
  });
});

// ─── parseGeminiResponse ──────────────────────────────────────────────────────

describe("parseGeminiResponse", () => {
  test("parses a valid JSON array of contract objects", () => {
    const raw = JSON.stringify([
      {
        sceneNumber: 1,
        visualPrimitive: "stock",
        emotionalPeak: false,
        componentData: null,
        assetFallback: {
          searchKeywords: "stadium",
          styleProfile: "dark_cinematic",
        },
      },
      {
        sceneNumber: 2,
        visualPrimitive: "stat_card",
        emotionalPeak: false,
        componentData: { label: "GOALS", value: 91, suffix: "GOALS" },
        assetFallback: {
          searchKeywords: "crowd",
          styleProfile: "dark_cinematic",
        },
      },
    ]);
    const result = parseGeminiResponse(raw, 2);
    expect(result).toHaveLength(2);
    expect(result[0].visualPrimitive).toBe("stock");
    // parseGeminiResponse only parses; forcing disabled primitives to stock happens in validateContract
    expect(result[1].visualPrimitive).toBe("stat_card");
  });

  test("strips markdown code fences", () => {
    const raw =
      '```json\n[{"sceneNumber":1,"visualPrimitive":"stock","emotionalPeak":false,"componentData":null,"assetFallback":{"searchKeywords":"stadium","styleProfile":"dark_cinematic"}}]\n```';
    const result = parseGeminiResponse(raw, 1);
    expect(result).toHaveLength(1);
  });

  test("a short answer is padded with nulls so the good entries survive (scenes with null get defaults)", () => {
    const raw = JSON.stringify([
      {
        visualPrimitive: "stock",
        assetFallback: { searchKeywords: "x", styleProfile: "dark_cinematic" },
      },
    ]);
    const result = parseGeminiResponse(raw, 3);
    expect(result).toHaveLength(3);
    expect(result[0].assetFallback.searchKeywords).toBe("x");
    expect(result[1]).toBeNull();
    expect(result[2]).toBeNull();
  });

  test("throws when the answer has no JSON array at all", () => {
    expect(() => parseGeminiResponse("sorry, I cannot help", 3)).toThrow("did not contain a JSON array");
  });
});

// ─── enrichScenesWithGemini ───────────────────────────────────────────────────

describe("enrichScenesWithGemini — no API key", () => {
  test("attaches default stock contracts when no key", async () => {
    const scenes = makeScenes(["scene one", "scene two"]);
    const result = await enrichScenesWithGemini("script", scenes, "", mockLog);
    expect(result[0].visualContract.visualPrimitive).toBe("stock");
    expect(result[1].visualContract.visualPrimitive).toBe("stock");
    expect(_mockGenerateContent).not.toHaveBeenCalled();
  });

  test("default contract uses local visualPrompt as fallback keywords", async () => {
    const scenes = makeScenes(["scene one"]);
    const result = await enrichScenesWithGemini("script", scenes, "", mockLog);
    expect(result[0].visualContract.assetFallback.searchKeywords).toBe(
      "local_fallback_0",
    );
  });
});

describe("enrichScenesWithGemini — successful Gemini response", () => {
  function mockGemini(contracts) {
    _mockGenerateContent.mockResolvedValue({ text: JSON.stringify(contracts) });
  }

  test("attaches validated contracts to scenes", async () => {
    const scenes = makeScenes([
      "Messi scored 91 goals in 2012",
      "Barcelona dominated Europe",
    ]);
    mockGemini([
      {
        sceneNumber: 1,
        visualPrimitive: "stat_card",
        emotionalPeak: false,
        componentData: { label: "GOALS", value: 91, suffix: "GOALS" },
        assetFallback: {
          searchKeywords: "stadium celebration",
          styleProfile: "dark_cinematic",
        },
      },
      {
        sceneNumber: 2,
        visualPrimitive: "stock",
        emotionalPeak: false,
        componentData: null,
        assetFallback: {
          searchKeywords: "football training",
          styleProfile: "dark_cinematic",
        },
      },
    ]);

    const result = await enrichScenesWithGemini(
      "script",
      scenes,
      "fake-key",
      mockLog,
    );
    // stat_card is a disabled primitive: it arrives as stock with no componentData, keywords kept
    expect(result[0].visualContract.visualPrimitive).toBe("stock");
    expect(result[0].visualContract.componentData).toBeNull();
    expect(result[0].visualContract.assetFallback.searchKeywords).toContain("stadium");
    expect(result[1].visualContract.visualPrimitive).toBe("stock");
  });

  test("marks emotional peak scenes", async () => {
    const scenes = makeScenes([
      "Liverpool won the Champions League final in Istanbul",
    ]);
    mockGemini([
      {
        sceneNumber: 1,
        visualPrimitive: "quote_card",
        emotionalPeak: true,
        componentData: { quote: "This is our city", author: "Gerrard" },
        assetFallback: {
          searchKeywords: "stadium celebration",
          styleProfile: "dark_cinematic",
        },
      },
    ]);

    const result = await enrichScenesWithGemini(
      "script",
      scenes,
      "fake-key",
      mockLog,
    );
    expect(result[0].visualContract.emotionalPeak).toBe(true);
    expect(result[0].visualContract.visualPrimitive).toBe("stock");
  });

  test("does not mutate original scenes", async () => {
    const scenes = makeScenes(["scene one"]);
    const original = scenes[0].visualPrompt;
    mockGemini([
      {
        sceneNumber: 1,
        visualPrimitive: "stock",
        emotionalPeak: false,
        componentData: null,
        assetFallback: {
          searchKeywords: "new query",
          styleProfile: "dark_cinematic",
        },
      },
    ]);
    await enrichScenesWithGemini("script", scenes, "fake-key", mockLog);
    expect(scenes[0].visualPrompt).toBe(original);
  });
});

describe("enrichScenesWithGemini — failure fallback", () => {
  test("returns default contracts on API error", async () => {
    const scenes = makeScenes(["scene one"]);
    _mockGenerateContent.mockRejectedValue(new Error("API quota exceeded"));
    const result = await enrichScenesWithGemini(
      "script",
      scenes,
      "fake-key",
      mockLog,
    );
    expect(result[0].visualContract.visualPrimitive).toBe("stock");
    expect(mockLog.warn).toHaveBeenCalled();
  });

  test("returns default contracts on count mismatch", async () => {
    const scenes = makeScenes(["s1", "s2", "s3"]);
    _mockGenerateContent.mockResolvedValue({
      text: JSON.stringify([
        {
          visualPrimitive: "stock",
          assetFallback: {
            searchKeywords: "x",
            styleProfile: "dark_cinematic",
          },
        },
      ]),
    });
    const result = await enrichScenesWithGemini(
      "script",
      scenes,
      "fake-key",
      mockLog,
    );
    expect(result[0].visualContract.visualPrimitive).toBe("stock");
    expect(result[0].visualContract.assetFallback.searchKeywords).toBe(
      "local_fallback_0",
    );
  });
});

describe('literalKeywords', () => {
  const { literalKeywords } = require('./gemini.service');
  it('drops generic backdrop words while real subject words remain', () => {
    expect(literalKeywords('artificial intelligence data flow abstract graphics')).toBe('artificial intelligence data flow');
    expect(literalKeywords('privacy padlock digital shield symbol')).toBe('privacy padlock digital shield');
  });
  it('leaves a query alone when it would be left with fewer than two words', () => {
    expect(literalKeywords('abstract graphics')).toBe('abstract graphics');
    expect(literalKeywords('city skyline')).toBe('city skyline');
  });
});
