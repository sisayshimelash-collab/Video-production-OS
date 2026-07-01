"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

/**
 * Primitive renderer tests.
 *
 * We test SVG output directly without calling sharp (no file I/O needed).
 * The renderPrimitive() function is tested indirectly through the
 * internal SVG builders which we expose for testing.
 *
 * Tests verify:
 *   - Each primitive produces valid SVG markup
 *   - componentData values appear in the output
 *   - XML-unsafe characters are escaped
 *   - Missing/malformed data doesn't crash the renderer
 */

// Extract internal functions for testing by requiring the module
// and checking SVG output shape via a thin wrapper
const { renderPrimitive } = require("./primitive.renderer");

// Mock sharp so tests don't need the native binary
jest.mock("sharp", () => {
  return jest.fn(() => ({
    png: jest.fn().mockReturnThis(),
    toFile: jest.fn().mockResolvedValue({}),
  }));
});

const mockLog = { info: jest.fn(), debug: jest.fn(), warn: jest.fn() };

// Helper: call renderPrimitive and capture the SVG passed to sharp
async function captureSvg(primitive, componentData) {
  const sharp = require("sharp");
  sharp.mockClear();

  const tmpPath = path.join(os.tmpdir(), `test_${Date.now()}.png`);
  await renderPrimitive(primitive, componentData, tmpPath);

  // sharp was called with a Buffer containing the SVG
  const callArg = sharp.mock.calls[0]?.[0];
  if (!callArg) throw new Error("sharp was not called");
  return callArg.toString("utf8");
}

// ─── stat_card ────────────────────────────────────────────────────────────────

describe("renderPrimitive — stat_card", () => {
  test("includes the value in the SVG output", async () => {
    const svg = await captureSvg("stat_card", {
      label: "GOALS",
      value: 91,
      suffix: "GOALS",
    });
    expect(svg).toContain("91");
  });

  test("includes the label in the SVG output", async () => {
    const svg = await captureSvg("stat_card", {
      label: "GOALS IN A SEASON",
      value: 50,
      suffix: "",
    });
    expect(svg).toContain("GOALS IN A SEASON");
  });

  test("includes the suffix", async () => {
    const svg = await captureSvg("stat_card", {
      label: "TITLES",
      value: 13,
      suffix: "TROPHIES",
    });
    expect(svg).toContain("TROPHIES");
  });

  test("formats large numbers with commas", async () => {
    const svg = await captureSvg("stat_card", {
      label: "TRANSFER FEE",
      value: 222000000,
      suffix: "EUR",
    });
    expect(svg).toContain("222,000,000");
  });

  test("produces valid SVG root element at 2x resolution", async () => {
    const svg = await captureSvg("stat_card", {
      label: "X",
      value: 1,
      suffix: "Y",
    });
    expect(svg).toMatch(/^<svg /);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    // Rendered at 2× (3840×2160) so zoompan has content to zoom into
    expect(svg).toContain('width="3840"');
    expect(svg).toContain('height="2160"');
  });

  test("escapes XML-unsafe characters in label", async () => {
    const svg = await captureSvg("stat_card", {
      label: "A & B < C >",
      value: 5,
      suffix: "",
    });
    expect(svg).not.toContain("A & B");
    expect(svg).toContain("&amp;");
    expect(svg).toContain("&lt;");
  });
});

// ─── comparison_chart ─────────────────────────────────────────────────────────

describe("renderPrimitive — comparison_chart", () => {
  const data = {
    title: "Season Goals",
    metricLabel: "Goals scored",
    entities: [
      { name: "Ronaldo", value: 50, color: "#f59e0b" },
      { name: "Messi", value: 48, color: "#3b82f6" },
    ],
  };

  test("includes title", async () => {
    const svg = await captureSvg("comparison_chart", data);
    expect(svg).toContain("Season Goals");
  });

  test("includes entity names", async () => {
    const svg = await captureSvg("comparison_chart", data);
    expect(svg).toContain("Ronaldo");
    expect(svg).toContain("Messi");
  });

  test("includes entity values", async () => {
    const svg = await captureSvg("comparison_chart", data);
    expect(svg).toContain("50");
    expect(svg).toContain("48");
  });

  test("includes metric label", async () => {
    const svg = await captureSvg("comparison_chart", data);
    expect(svg).toContain("Goals scored");
  });

  test("handles 3 entities without crashing", async () => {
    const svg = await captureSvg("comparison_chart", {
      title: "Top Scorers",
      metricLabel: "Goals",
      entities: [
        { name: "A", value: 30 },
        { name: "B", value: 25 },
        { name: "C", value: 20 },
      ],
    });
    expect(svg).toContain("Top Scorers");
  });
});

// ─── quote_card ───────────────────────────────────────────────────────────────

describe("renderPrimitive — quote_card", () => {
  test("includes the quote text", async () => {
    const svg = await captureSvg("quote_card", {
      quote:
        "Football is not a matter of life and death, it is more important than that.",
      author: "Bill Shankly",
    });
    expect(svg).toContain("Football is not a matter");
  });

  test("includes the author", async () => {
    const svg = await captureSvg("quote_card", {
      quote: "We shall fight on the beaches.",
      author: "Sir Matt Busby",
    });
    expect(svg).toContain("MATT BUSBY"); // rendered uppercase
  });

  test("escapes quotes in author name", async () => {
    const svg = await captureSvg("quote_card", {
      quote: "A short quote.",
      author: 'John "The Legend" Smith',
    });
    expect(svg).not.toContain('"The Legend"');
    expect(svg).toContain("&quot;");
  });

  test("handles very short quote", async () => {
    const svg = await captureSvg("quote_card", {
      quote: "Simple.",
      author: "Nobody",
    });
    expect(svg).toContain("Simple.");
  });
});

// ─── timeline_card ────────────────────────────────────────────────────────────

describe("renderPrimitive — timeline_card", () => {
  test("includes the year prominently", async () => {
    const svg = await captureSvg("timeline_card", {
      year: "1992",
      event: "Premier League Founded",
      detail: "Twenty clubs broke away from the Football League",
    });
    expect(svg).toContain("1992");
  });

  test("includes event text", async () => {
    const svg = await captureSvg("timeline_card", {
      year: "1999",
      event: "The Treble",
      detail: "United won the league, FA Cup, and Champions League",
    });
    expect(svg).toContain("The Treble");
  });

  test("includes detail text", async () => {
    const svg = await captureSvg("timeline_card", {
      year: "2004",
      event: "Arsenal Invincibles",
      detail: "Unbeaten in all 38 league games",
    });
    expect(svg).toContain("Unbeaten in all 38 league games");
  });
});

// ─── unknown primitive ────────────────────────────────────────────────────────

describe("renderPrimitive — unknown primitive", () => {
  test("renders without crashing for unknown primitive type", async () => {
    // Should not throw — renders a neutral fallback card
    await expect(
      captureSvg("unknown_future_type", { anything: "here" }),
    ).resolves.toContain("<svg");
  });
});

// ─── sharp integration ────────────────────────────────────────────────────────

describe("renderPrimitive — sharp integration", () => {
  test("calls sharp with a Buffer", async () => {
    const sharp = require("sharp");
    sharp.mockClear();

    const tmpPath = path.join(os.tmpdir(), `test_sharp_${Date.now()}.png`);
    await renderPrimitive(
      "stat_card",
      { label: "TEST", value: 42, suffix: "X" },
      tmpPath,
    );

    expect(sharp).toHaveBeenCalledTimes(1);
    expect(sharp.mock.calls[0][0]).toBeInstanceOf(Buffer);
  });

  test("calls .png().toFile() on the sharp instance", async () => {
    const sharp = require("sharp");
    const mockInstance = {
      png: jest.fn().mockReturnThis(),
      toFile: jest.fn().mockResolvedValue({}),
    };
    sharp.mockReturnValue(mockInstance);

    const tmpPath = path.join(os.tmpdir(), `test_chain_${Date.now()}.png`);
    await renderPrimitive(
      "quote_card",
      { quote: "Test quote", author: "Author" },
      tmpPath,
    );

    expect(mockInstance.png).toHaveBeenCalled();
    expect(mockInstance.toFile).toHaveBeenCalledWith(tmpPath);
  });
});
