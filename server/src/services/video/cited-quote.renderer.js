'use strict';

const fs = require('fs');
const path = require('path');
const { runFFmpeg } = require('./ffmpeg.helper');
const { escapeFilterPath, getQuoteFontFamily, getCaptionFontFamily } = require('./font.helper');
const { toAssColour, assTime, escapeAssText, getWordTimings } = require('../captions/caption.service');

/**
 * Cited-quote card — typeset quotation with the speaker clearly credited.
 *
 *  - big decorative quotation mark, quote text settles in (slow push-in)
 *  - the key phrase is highlighted + underlined at the moment it is SPOKEN
 *  - attribution slides up: "— Speaker" with context/year underneath
 *
 * Built as one libass (ASS) script over an animated gradient, so line wrapping,
 * centring and fonts are handled by libass — no text measuring in FFmpeg.
 *
 * The emphasis is a second layer with the SAME text, font, wrapping and scale
 * animation, where only the key phrase is visible. Because layout is identical,
 * it lands exactly on top of the base text.
 */

const SETTLE_END = 1.0; // seconds: end of the initial 94% -> 100% settle
const START_SCALE = 94;
const MID_SCALE = 100;
const END_SCALE = 104;

const ctag = (hexOrName) => `&H${toAssColour(String(hexOrName).replace(/^0x/i, '#')).slice(-6)}&`;
const full = (hexOrName, alpha = 0) => {
  const c = toAssColour(String(hexOrName).replace(/^0x/i, '#')).slice(-6);
  return `&H${alpha.toString(16).padStart(2, '0').toUpperCase()}${c}`;
};

/** Start time (scene-relative seconds) of the first spoken occurrence of `phrase`, or null. */
function locatePhraseTime(scene, phrase) {
  if (!phrase || !scene) return null;
  const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const target = phrase.split(/\s+/).map(norm).filter(Boolean);
  if (!target.length) return null;
  let words;
  try { words = getWordTimings(scene); } catch { return null; }
  const w = words.map((x) => norm(x.text));
  for (let i = 0; i + target.length <= w.length; i++) {
    if (target.every((t, k) => w[i + k] === t)) return words[i].start;
  }
  return null;
}

function quoteFontSize(len, portrait, scale) {
  const base = len <= 70 ? 72 : len <= 120 ? 62 : len <= 180 ? 54 : 46;
  return Math.round(base * (portrait ? 0.9 : 1) * scale);
}

/**
 * Builds the ASS script. `emphasisAt` = seconds from clip start when the phrase is spoken.
 */
function buildQuoteAss({ quote, speaker, context, year, keyPhrase, palette = {}, width, height, duration, emphasisAt = null }) {
  const accent = palette.accent || '0xf59e0b';
  const portrait = height > width;
  const scale = Math.min(width, height) / 1080;
  const size = quoteFontSize(quote.length, portrait, scale);
  const cx = Math.round(width / 2);
  const marginH = Math.round(width * (portrait ? 0.09 : 0.12));
  const quoteY = Math.round(height * 0.46);
  const attrY = Math.round(height * 0.80);
  const start = 0.1;
  const end = Math.max(duration, start + 0.5);

  const serif = getQuoteFontFamily();
  const sans = getCaptionFontFamily();
  const total = (end - start) * 1000;
  const segment2 = Math.max(1, total - SETTLE_END * 1000);

  const styles = [
    `Style: Quote,${serif},${size},${full('#FFFFFF')},${full('#FFFFFF')},${full('#000000', 0x66)},&H64000000,0,0,0,0,100,100,0,0,1,${Math.max(1, Math.round(2 * scale))},${Math.max(1, Math.round(2 * scale))},5,${marginH},${marginH},0,1`,
    `Style: Mark,${serif},${Math.round(380 * scale)},${full(accent, 0x70)},${full(accent, 0x70)},&HFF000000,&HFF000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: Attr,${sans},${Math.round(40 * scale)},${full('#FFFFFF')},${full('#FFFFFF')},${full('#000000', 0x66)},&H64000000,0,0,0,0,100,100,0,0,1,${Math.max(1, Math.round(2 * scale))},0,5,${marginH},${marginH},0,1`,
  ];

  const header = [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${width}`, `PlayResY: ${height}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styles, '',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const ev = [];
  const dlg = (layer, s, e, style, text) =>
    ev.push(`Dialogue: ${layer},${assTime(s)},${assTime(e)},${style},,0,0,0,,${text}`);

  // decorative opening mark
  dlg(0, start, end, 'Mark', `{\\pos(${Math.round(width * 0.07)},${Math.round(height * 0.04)})\\fad(600,300)}\u201C`);

  // base quote: fade in, settle 94->100%, then slow push-in to 104%
  const q = escapeAssText(quote);
  dlg(1, start, end, 'Quote',
    `{\\an5\\pos(${cx},${quoteY})\\fad(450,300)\\fscx${START_SCALE}\\fscy${START_SCALE}` +
    `\\t(0,${SETTLE_END * 1000},\\fscx${MID_SCALE}\\fscy${MID_SCALE})` +
    `\\t(${SETTLE_END * 1000},${total},\\fscx${END_SCALE}\\fscy${END_SCALE})}${q}`);

  // emphasis overlay (same layout, only the key phrase visible)
  const idx = keyPhrase ? quote.indexOf(keyPhrase) : -1;
  if (idx >= 0 && duration > 2.2) {
    const te = Math.min(Math.max(emphasisAt ?? duration * 0.45, start + SETTLE_END), end - 0.9);
    const rel = te - start; // seconds since the base event began (>= SETTLE_END)
    const s0 = MID_SCALE + (END_SCALE - MID_SCALE) * ((rel - SETTLE_END) / Math.max(0.001, (end - start) - SETTLE_END));
    const remaining = (end - te) * 1000;
    const pre = escapeAssText(quote.slice(0, idx));
    const phrase = escapeAssText(keyPhrase);
    const post = escapeAssText(quote.slice(idx + keyPhrase.length));
    dlg(2, te, end, 'Quote',
      `{\\an5\\pos(${cx},${quoteY})\\fad(220,300)\\fscx${s0.toFixed(2)}\\fscy${s0.toFixed(2)}\\t(0,${remaining},\\fscx${END_SCALE}\\fscy${END_SCALE})` +
      `\\bord0\\shad0}{\\alpha&HFF&}${pre}{\\alpha&H00&\\1c${ctag(accent)}\\u1}${phrase}{\\alpha&HFF&\\u0}${post}`);
  }

  // attribution
  const meta = [context, year && !(context || '').includes(year) ? year : null].filter(Boolean).join(', ');
  const ruleW = Math.round(180 * scale);
  dlg(3, start + 0.8, end, 'Attr',
    `{\\an7\\pos(${Math.round(cx - ruleW / 2)},${attrY - Math.round(64 * scale)})\\fad(400,250)\\fscx${(scale * 100).toFixed(0)}\\fscy${(scale * 100).toFixed(0)}\\1c${ctag(accent)}\\bord0\\shad0\\p1}m 0 0 l 180 0 180 6 0 6{\\p0}`);
  dlg(3, start + 0.8, end, 'Attr',
    `{\\an5\\move(${cx},${attrY + Math.round(26 * scale)},${cx},${attrY},0,500)\\fad(500,250)\\1c${ctag(accent)}\\b1}\u2014 ${escapeAssText(speaker)}`);
  if (meta) {
    dlg(3, start + 1.0, end, 'Attr',
      `{\\an5\\move(${cx},${attrY + Math.round(80 * scale)},${cx},${attrY + Math.round(54 * scale)},0,500)\\fad(500,250)\\1c${ctag('#B4B4B4')}\\fs${Math.round(32 * scale)}}${escapeAssText(meta)}`);
  }

  return `${header.join('\n')}\n${ev.join('\n')}\n`;
}

async function renderCitedQuoteClip(componentData, duration, clipPath, log, width, height, fps, { emphasisAt = null } = {}) {
  const { palette = {} } = componentData;
  const bg = palette.bg || '0x0b1220';
  const bg2 = palette.bg2 || '0x1b2740';
  const assPath = clipPath.replace(/\.mp4$/i, '') + '.quote.ass';
  fs.writeFileSync(assPath, buildQuoteAss({ ...componentData, width, height, duration, emphasisAt }), 'utf8');
  try {
    await runFFmpeg(
      [
        '-y',
        '-f', 'lavfi',
        '-i', `gradients=s=${width}x${height}:c0=${bg}:c1=${bg2}:x0=0:y0=0:x1=${width}:y1=${height}:d=${duration}:r=${fps}`,
        '-vf', `ass=${escapeFilterPath(path.resolve(assPath))},format=yuv420p`,
        '-t', String(duration),
        '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', String(fps),
        clipPath,
      ],
      log,
    );
  } finally {
    try { fs.unlinkSync(assPath); } catch { /* ignore */ }
  }
}

module.exports = { buildQuoteAss, renderCitedQuoteClip, locatePhraseTime, quoteFontSize };
