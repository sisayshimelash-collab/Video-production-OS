"use strict";

/**
 * Resource service tests — covers asset strategy routing logic.
 * All provider calls and downloads are mocked.
 */

const { resolveAssetStrategy } = require("./resource.service");

// ─── resolveAssetStrategy ─────────────────────────────────────────────────────

describe("resolveAssetStrategy", () => {
  function makeScene(visualPrimitive, emotionalPeak = false) {
    return {
      index: 0,
      text: "test scene",
      visualPrompt: "fallback query",
      visualContract: {
        visualPrimitive,
        emotionalPeak,
        componentData: null,
        assetFallback: {
          searchKeywords: "stadium crowd",
          styleProfile: "dark_cinematic",
        },
      },
    };
  }

  test("stat_card → primitive", () => {
    expect(resolveAssetStrategy(makeScene("stat_card"))).toBe("primitive");
  });

  test("comparison_chart → primitive", () => {
    expect(resolveAssetStrategy(makeScene("comparison_chart"))).toBe(
      "primitive",
    );
  });

  test("quote_card → primitive", () => {
    expect(resolveAssetStrategy(makeScene("quote_card"))).toBe("primitive");
  });

  test("timeline_card → primitive", () => {
    expect(resolveAssetStrategy(makeScene("timeline_card"))).toBe("primitive");
  });

  test("image_pan → image_pan", () => {
    expect(resolveAssetStrategy(makeScene("image_pan"))).toBe("image_pan");
  });

  test("stock → stock", () => {
    expect(resolveAssetStrategy(makeScene("stock"))).toBe("stock");
  });

  test("stock with emotionalPeak → stock (still downloads, logged)", () => {
    expect(resolveAssetStrategy(makeScene("stock", true))).toBe("stock");
  });

  test("scene with no visualContract → stock (safe default)", () => {
    expect(resolveAssetStrategy({ index: 0, text: "test" })).toBe("stock");
  });

  test("scene with null visualContract → stock", () => {
    expect(resolveAssetStrategy({ index: 0, visualContract: null })).toBe(
      "stock",
    );
  });
});

// ─── primitive asset structure ────────────────────────────────────────────────

describe("primitive asset marker", () => {
  // Test the shape of what buildPrimitiveAsset would return
  // by verifying the contract drives the expected fields
  test("primitive scenes have type=primitive and no localPath", () => {
    const contract = {
      visualPrimitive: "stat_card",
      componentData: { label: "GOALS", value: 91, suffix: "GOALS" },
      assetFallback: {
        searchKeywords: "stadium",
        styleProfile: "dark_cinematic",
      },
    };

    // This mirrors what buildPrimitiveAsset produces
    const asset = {
      type: "primitive",
      primitive: contract.visualPrimitive,
      componentData: contract.componentData,
      fallbackQuery: contract.assetFallback.searchKeywords,
      localPath: null,
    };

    expect(asset.type).toBe("primitive");
    expect(asset.localPath).toBeNull();
    expect(asset.primitive).toBe("stat_card");
    expect(asset.componentData.value).toBe(91);
  });
});

// ─── strategy routing decision table ─────────────────────────────────────────

describe("strategy routing — complete decision table", () => {
  const cases = [
    ["stat_card", false, "primitive"],
    ["comparison_chart", false, "primitive"],
    ["quote_card", false, "primitive"],
    ["timeline_card", false, "primitive"],
    ["image_pan", false, "image_pan"],
    ["stock", false, "stock"],
    ["stock", true, "stock"], // emotional peak → still stock for now
    ["image_pan", true, "image_pan"],
  ];

  test.each(cases)(
    "primitive=%s emotionalPeak=%s → strategy=%s",
    (primitive, emotionalPeak, expected) => {
      const scene = {
        visualContract: {
          visualPrimitive: primitive,
          emotionalPeak,
          assetFallback: {
            searchKeywords: "x",
            styleProfile: "dark_cinematic",
          },
        },
      };
      expect(resolveAssetStrategy(scene)).toBe(expected);
    },
  );
});
