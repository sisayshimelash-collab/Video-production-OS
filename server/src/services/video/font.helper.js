'use strict';

const fs = require('fs');

/**
 * Cross-platform font resolution for FFmpeg drawtext / ASS captions.
 *
 * Override with VPOS_FONT_REGULAR / VPOS_FONT_BOLD (absolute paths).
 * Otherwise the first existing candidate for the current OS is used.
 */

const CANDIDATES = {
  regular: [
    'C:/Windows/Fonts/arial.ttf',
    '/System/Library/Fonts/Supplemental/Arial.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    '/usr/share/fonts/truetype/freefont/FreeSans.ttf',
    '/usr/share/fonts/dejavu/DejaVuSans.ttf',
  ],
  bold: [
    'C:/Windows/Fonts/arialbd.ttf',
    '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
    '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf',
  ],
};

const FAMILY = { regular: 'Arial', bold: 'Arial' };

function resolveFontPath(weight) {
  const envKey = weight === 'bold' ? 'VPOS_FONT_BOLD' : 'VPOS_FONT_REGULAR';
  const fromEnv = process.env[envKey];
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const found = CANDIDATES[weight].find((p) => fs.existsSync(p));
  // Last resort: return the first candidate; FFmpeg will report a clear error.
  return found || CANDIDATES[weight][0];
}

/**
 * Escapes a filesystem path for use as a value inside an FFmpeg filter graph
 * (`fontfile=...`, `ass=...`). Backslashes and ':' must be escaped, and
 * single quotes would terminate quoting.
 */
function escapeFilterPath(p) {
  return p
    .replace(/\\/g, '/')
    .replace(/:/g, '\\\\:')
    .replace(/'/g, "\\\\'");
}

const FONT_REGULAR = escapeFilterPath(resolveFontPath('regular'));
const FONT_BOLD = escapeFilterPath(resolveFontPath('bold'));

/** Font family name to use inside ASS subtitles (libass resolves via fontconfig). */
function getCaptionFontFamily() {
  const fromEnv = process.env.VPOS_CAPTION_FONT;
  if (fromEnv) return fromEnv;
  return process.platform === 'linux' ? 'DejaVu Sans' : FAMILY.bold;
}

/** Serif family for quotations inside ASS subtitles. */
function getQuoteFontFamily() {
  const fromEnv = process.env.VPOS_QUOTE_FONT;
  if (fromEnv) return fromEnv;
  return process.platform === 'linux' ? 'DejaVu Serif' : 'Georgia';
}

module.exports = {
  getQuoteFontFamily,
  FONT_REGULAR,
  FONT_BOLD,
  escapeFilterPath,
  resolveFontPath,
  getCaptionFontFamily,
};
