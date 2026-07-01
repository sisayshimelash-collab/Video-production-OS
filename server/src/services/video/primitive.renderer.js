"use strict";

const fs = require("fs");
const path = require("path");

/**
 * Primitive Renderer
 *
 * Converts visual contract data into PNG images using pure SVG.
 * No browser, no Puppeteer — SVG is generated as a string in Node,
 * then rasterised to PNG by sharp (already installed).
 *
 * Output: 3840×2160 PNG (2× the output resolution).
 * Why 2×: The Ken Burns zoompan filter needs the SOURCE image to be larger
 * than the output frame so it has pixels to zoom into. If source = output,
 * zoompan pans across black borders instead of image content.
 * At 2×, a zoom-in from 1.0 to 1.5× stays fully within image content.
 *
 * Supported primitives:
 *   stat_card        — animated number card (goals, titles, years)
 *   comparison_chart — horizontal bar chart (player A vs B)
 *   quote_card       — pull quote with attribution
 *   timeline_card    — single year milestone
 *
 * Design language: dark documentary aesthetic
 *   Background: #0a0a0a (near-black)
 *   Primary text: #ffffff
 *   Accent: #f59e0b (amber)
 *   Secondary text: #a3a3a3 (neutral-400)
 *   Bar colours: amber, blue, emerald (when not specified)
 */

// Render at 2× so zoompan has content to zoom into (not black borders)
const W = 3840;
const H = 2160;

// ─── Colour palette ───────────────────────────────────────────────────────────

const COLOURS = {
  bg: "#0a0a0a",
  bgCard: "#141414",
  border: "#262626",
  accent: "#f59e0b",
  white: "#ffffff",
  secondary: "#a3a3a3",
  dim: "#525252",
  bars: ["#f59e0b", "#3b82f6", "#10b981", "#ef4444", "#8b5cf6"],
};

// ─── SVG helpers ──────────────────────────────────────────────────────────────

function svgWrap(content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <style>
      text { font-family: 'Arial', 'Helvetica', sans-serif; }
    </style>
  </defs>
  <!-- Background -->
  <rect width="${W}" height="${H}" fill="${COLOURS.bg}"/>
  ${content}
</svg>`;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Wraps long text into multiple SVG tspan lines.
 * maxChars: max characters per line before breaking.
 */
function wrapText(text, x, y, maxChars, lineHeight, attrs = "") {
  const words = String(text).split(" ");
  const lines = [];
  let current = "";

  for (const word of words) {
    if ((current + " " + word).trim().length > maxChars) {
      if (current) lines.push(current.trim());
      current = word;
    } else {
      current = current ? current + " " + word : word;
    }
  }
  if (current) lines.push(current.trim());

  return lines
    .map(
      (line, i) =>
        `<text x="${x}" y="${y + i * lineHeight}" ${attrs}>${escapeXml(line)}</text>`,
    )
    .join("\n");
}

// ─── STAT CARD ────────────────────────────────────────────────────────────────

/**
 * Renders a high-impact numerical stat.
 *
 * componentData: { label: string, value: number, suffix: string }
 *
 * Layout:
 *   - Amber accent line top-centre
 *   - Label (small caps, amber, top)
 *   - Giant number (centre)
 *   - Suffix (medium, dim, below number)
 */
function renderStatCard(componentData) {
  const { label = "", value = 0, suffix = "" } = componentData;

  // Format number with commas for large values
  const formatted = Number(value).toLocaleString("en-US");

  // Scale font size based on number length
  const numLen = String(formatted).length;
  const numFontSize =
    numLen <= 3 ? 280 : numLen <= 5 ? 220 : numLen <= 7 ? 180 : 140;
  const numY = H / 2 + numFontSize * 0.35;

  const content = `
  <!-- Accent bar -->
  <rect x="${W / 2 - 40}" y="80" width="80" height="5" rx="2" fill="${COLOURS.accent}"/>

  <!-- Label -->
  <text
    x="${W / 2}" y="140"
    text-anchor="middle"
    font-size="28" font-weight="700" letter-spacing="6"
    fill="${COLOURS.accent}"
  >${escapeXml(label.toUpperCase())}</text>

  <!-- Main number -->
  <text
    x="${W / 2}" y="${numY}"
    text-anchor="middle"
    font-size="${numFontSize}" font-weight="900"
    fill="${COLOURS.white}"
  >${escapeXml(formatted)}</text>

  <!-- Suffix -->
  <text
    x="${W / 2}" y="${numY + 80}"
    text-anchor="middle"
    font-size="48" font-weight="300" letter-spacing="4"
    fill="${COLOURS.secondary}"
  >${escapeXml(suffix.toUpperCase())}</text>

  <!-- Bottom rule -->
  <rect x="${W / 2 - 40}" y="${H - 80}" width="80" height="2" fill="${COLOURS.border}"/>
  `;

  return svgWrap(content);
}

// ─── COMPARISON CHART ─────────────────────────────────────────────────────────

/**
 * Renders a horizontal bar chart comparing 2-4 entities.
 *
 * componentData: {
 *   title: string,
 *   metricLabel: string,
 *   entities: Array<{ name: string, value: number, color?: string }>
 * }
 */
function renderComparisonChart(componentData) {
  const { title = "", metricLabel = "", entities = [] } = componentData;

  const safeEntities = entities.slice(0, 4); // max 4 bars
  const maxValue = Math.max(
    ...safeEntities.map((e) => Number(e.value) || 0),
    1,
  );

  const BAR_AREA_LEFT = 320;
  const BAR_AREA_RIGHT = W - 160;
  const BAR_AREA_WIDTH = BAR_AREA_RIGHT - BAR_AREA_LEFT;
  const BAR_HEIGHT = 64;
  const BAR_GAP = 48;
  const totalBarsHeight =
    safeEntities.length * (BAR_HEIGHT + BAR_GAP) - BAR_GAP;
  const startY = (H - totalBarsHeight) / 2 + 40;

  const bars = safeEntities
    .map((entity, i) => {
      const barWidth = Math.max(
        8,
        (Number(entity.value) / maxValue) * BAR_AREA_WIDTH,
      );
      const barColour = entity.color || COLOURS.bars[i % COLOURS.bars.length];
      const y = startY + i * (BAR_HEIGHT + BAR_GAP);

      return `
    <!-- Entity ${i}: ${escapeXml(entity.name)} -->
    <text
      x="${BAR_AREA_LEFT - 20}" y="${y + BAR_HEIGHT / 2 + 10}"
      text-anchor="end" font-size="32" font-weight="600"
      fill="${COLOURS.white}"
    >${escapeXml(String(entity.name))}</text>

    <!-- Background track -->
    <rect x="${BAR_AREA_LEFT}" y="${y}" width="${BAR_AREA_WIDTH}" height="${BAR_HEIGHT}"
      rx="4" fill="${COLOURS.border}"/>

    <!-- Filled bar -->
    <rect x="${BAR_AREA_LEFT}" y="${y}" width="${barWidth}" height="${BAR_HEIGHT}"
      rx="4" fill="${barColour}"/>

    <!-- Value label -->
    <text
      x="${BAR_AREA_LEFT + barWidth + 16}" y="${y + BAR_HEIGHT / 2 + 10}"
      font-size="32" font-weight="700"
      fill="${COLOURS.white}"
    >${escapeXml(String(entity.value))}</text>
    `;
    })
    .join("");

  const content = `
  <!-- Title -->
  <text
    x="${W / 2}" y="120"
    text-anchor="middle" font-size="40" font-weight="700" letter-spacing="2"
    fill="${COLOURS.white}"
  >${escapeXml(title)}</text>

  <!-- Metric label -->
  <text
    x="${W / 2}" y="168"
    text-anchor="middle" font-size="24" font-weight="400"
    fill="${COLOURS.secondary}"
  >${escapeXml(metricLabel)}</text>

  <!-- Accent line under title -->
  <rect x="${W / 2 - 30}" y="185" width="60" height="3" rx="1" fill="${COLOURS.accent}"/>

  ${bars}
  `;

  return svgWrap(content);
}

// ─── QUOTE CARD ───────────────────────────────────────────────────────────────

/**
 * Renders a pull quote with attribution.
 *
 * componentData: { quote: string, author: string }
 * 
 * Intelligent text wrapping system:
 * - Dynamically scales font size based on quote length
 * - Wraps text to fit within safe margins (200px from edges)
 * - Centers vertically accounting for author attribution
 * - Handles very long quotes (up to ~500 characters)
 */
function renderQuoteCard(componentData) {
  const { quote = "", author = "" } = componentData;

  const quoteLen = String(quote).length;
  
  // Aggressive font size scaling for long quotes
  // Canvas is 3840x2160, safe text area is ~3440px wide (200px margins each side)
  let fontSize, maxLineWidth, lineSpacing;
  
  if (quoteLen < 60) {
    // Short quote: large, impactful
    fontSize = 84;
    maxLineWidth = 2800;
    lineSpacing = 1.5;
  } else if (quoteLen < 120) {
    // Medium quote: readable
    fontSize = 68;
    maxLineWidth = 3000;
    lineSpacing = 1.45;
  } else if (quoteLen < 200) {
    // Long quote: compact but clear
    fontSize = 56;
    maxLineWidth = 3200;
    lineSpacing = 1.4;
  } else if (quoteLen < 300) {
    // Very long quote: smaller but still legible
    fontSize = 48;
    maxLineWidth = 3300;
    lineSpacing = 1.35;
  } else {
    // Extremely long quote: minimum readable size
    fontSize = 42;
    maxLineWidth = 3400;
    lineSpacing = 1.3;
  }
  
  const lineHeight = fontSize * lineSpacing;

  // ── Intelligent word wrapping ──────────────────────────────────────────────
  // Average character width at this font size (italic light font ≈ 0.52 * fontSize)
  const avgCharWidth = fontSize * 0.52;
  const maxCharsPerLine = Math.floor(maxLineWidth / avgCharWidth);

  const words = String(quote).split(/\s+/);
  const lines = [];
  let currentLine = "";

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const estimatedWidth = testLine.length * avgCharWidth;

    if (estimatedWidth > maxLineWidth && currentLine) {
      // Current line is full, start a new line
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = testLine;
    }
  }
  
  if (currentLine) {
    lines.push(currentLine);
  }

  // ── Vertical centering with author attribution ────────────────────────────
  const totalQuoteHeight = lines.length * lineHeight;
  const authorSpacing = 80; // space between quote and author
  const authorHeight = 40; // approximate height of author text + rule
  
  // Center the entire block (quote + spacing + author) vertically
  const totalBlockHeight = totalQuoteHeight + authorSpacing + authorHeight;
  const blockStartY = (H - totalBlockHeight) / 2;
  
  const textStartY = blockStartY + fontSize; // first baseline

  // ── Render quote lines ─────────────────────────────────────────────────────
  const quoteLines = lines
    .map((line, i) => {
      const y = textStartY + (i * lineHeight);
      return `<text x="${W / 2}" y="${y}"
        text-anchor="middle" 
        font-size="${fontSize}" 
        font-weight="300" 
        font-style="italic"
        fill="${COLOURS.white}"
        letter-spacing="0.5"
      >${escapeXml(line)}</text>`;
    })
    .join("\n");

  // ── Author positioning ─────────────────────────────────────────────────────
  const authorY = textStartY + (lines.length * lineHeight) + authorSpacing;

  // ── Decorative elements ────────────────────────────────────────────────────
  const accentBarHeight = totalQuoteHeight + 40;
  const accentBarY = blockStartY - 20;

  const content = `
  <!-- Large quotation mark decoration -->
  <text x="200" y="${blockStartY + 120}"
    font-size="240" 
    font-weight="900" 
    fill="${COLOURS.accent}" 
    opacity="0.12"
  >"</text>

  <!-- Accent bar left -->
  <rect x="140" y="${accentBarY}" width="8" height="${accentBarHeight}"
    rx="4" fill="${COLOURS.accent}"/>

  <!-- Quote text (wrapped) -->
  ${quoteLines}

  ${author ? `
  <!-- Author rule -->
  <rect x="${W / 2 - 80}" y="${authorY - 28}" width="160" height="2.5" 
    fill="${COLOURS.border}" opacity="0.6"/>

  <!-- Author attribution -->
  <text x="${W / 2}" y="${authorY + 10}"
    text-anchor="middle" 
    font-size="32" 
    font-weight="600" 
    letter-spacing="3"
    fill="${COLOURS.accent}"
  >${escapeXml(String(author).toUpperCase())}</text>
  ` : ''}
  `;

  return svgWrap(content);
}

// ─── TIMELINE CARD ────────────────────────────────────────────────────────────

/**
 * Renders a single timeline milestone.
 *
 * componentData: { year: string, event: string, detail: string }
 */
function renderTimelineCard(componentData) {
  const { year = "", event = "", detail = "" } = componentData;

  const CX = W / 2; // centre X
  const CY = H / 2; // centre Y

  // Wrap event text
  const eventWords = String(event).split(" ");
  const eventLines = [];
  let cur = "";
  for (const w of eventWords) {
    if ((cur + " " + w).trim().length > 36 && cur) {
      eventLines.push(cur.trim());
      cur = w;
    } else {
      cur = cur ? cur + " " + w : w;
    }
  }
  if (cur) eventLines.push(cur.trim());

  const eventStartY = CY + 20;
  const eventSvg = eventLines
    .map(
      (line, i) =>
        `<text x="${CX}" y="${eventStartY + i * 72}"
      text-anchor="middle" font-size="64" font-weight="700"
      fill="${COLOURS.white}">${escapeXml(line)}</text>`,
    )
    .join("\n");

  const detailY = eventStartY + eventLines.length * 72 + 48;

  const content = `
  <!-- Horizontal timeline line -->
  <line x1="160" y1="${CY - 110}" x2="${W - 160}" y2="${CY - 110}"
    stroke="${COLOURS.border}" stroke-width="2"/>

  <!-- Timeline dot -->
  <circle cx="${CX}" cy="${CY - 110}" r="12" fill="${COLOURS.accent}"/>
  <circle cx="${CX}" cy="${CY - 110}" r="24" fill="none"
    stroke="${COLOURS.accent}" stroke-width="2" opacity="0.4"/>

  <!-- Connector line from dot to year -->
  <line x1="${CX}" y1="${CY - 86}" x2="${CX}" y2="${CY - 30}"
    stroke="${COLOURS.accent}" stroke-width="2" stroke-dasharray="6 4"/>

  <!-- Year -->
  <text x="${CX}" y="${CY - 20}"
    text-anchor="middle" font-size="100" font-weight="900" letter-spacing="-2"
    fill="${COLOURS.accent}"
  >${escapeXml(String(year))}</text>

  <!-- Event -->
  ${eventSvg}

  <!-- Detail -->
  <text x="${CX}" y="${detailY}"
    text-anchor="middle" font-size="30" font-weight="300"
    fill="${COLOURS.secondary}"
  >${escapeXml(String(detail))}</text>
  `;

  return svgWrap(content);
}

// ─── Main renderer ────────────────────────────────────────────────────────────

/**
 * Renders a visual primitive to a PNG file.
 *
 * @param {string} primitive     - 'stat_card' | 'comparison_chart' | 'quote_card' | 'timeline_card'
 * @param {Object} componentData - Data object for the primitive
 * @param {string} outputPath    - Absolute path to write the PNG
 * @returns {Promise<string>}    - outputPath (for chaining)
 */
async function renderPrimitive(primitive, componentData, outputPath) {
  let svgContent;

  switch (primitive) {
    case "stat_card":
      svgContent = renderStatCard(componentData);
      break;
    case "comparison_chart":
      svgContent = renderComparisonChart(componentData);
      break;
    case "quote_card":
      svgContent = renderQuoteCard(componentData);
      break;
    case "timeline_card":
      svgContent = renderTimelineCard(componentData);
      break;
    default:
      // Unknown primitive — render a neutral dark card
      svgContent = svgWrap(`
        <text x="${W / 2}" y="${H / 2}"
          text-anchor="middle" font-size="48" fill="${COLOURS.secondary}"
        >${escapeXml(primitive)}</text>
      `);
  }

  // Lazy-load sharp — already installed in server dependencies
  let sharp;
  try {
    sharp = require("sharp");
  } catch {
    throw new Error("sharp not installed. Run: npm install sharp");
  }

  const svgBuffer = Buffer.from(svgContent, "utf8");
  await sharp(svgBuffer).png().toFile(outputPath);

  return outputPath;
}

module.exports = { renderPrimitive };
