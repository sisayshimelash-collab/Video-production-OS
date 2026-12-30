'use strict';

const fs = require('fs');
const path = require('path');
const { runFFmpeg } = require('../video/ffmpeg.helper');
const { escapeFilterPath, getCaptionFontFamily } = require('../video/font.helper');

/**
 * Caption Service
 *
 * Turns narration text + audio duration into word-timed captions and burns
 * them into a scene clip using FFmpeg's libass (ASS subtitles).
 *
 * Styles:
 *   classic  – phrase chunks, fade in/out
 *   karaoke  – phrase chunks, the spoken word is highlighted (word_by_word)
 *   pop      – phrase chunks, the spoken word pops (scales up) in the accent colour
 *
 * Word timings: if `scene.words` ([{text,start,end}] in seconds, scene-relative)
 * is present (e.g. from TTS boundaries or Whisper) it is used as-is.
 * Otherwise timings are ESTIMATED from word length across `actualDuration`.
 */

const STYLES = ['classic', 'karaoke', 'pop', 'impact'];

// ─── Timing ───────────────────────────────────────────────────────────────────

function tokenize(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/**
 * Estimates per-word timings by distributing `duration` across words in
 * proportion to their length, with extra weight after sentence/clause punctuation
 * (people pause there).
 *
 * @returns {{text:string,start:number,end:number}[]}
 */
function estimateWordTimings(text, duration) {
  const tokens = tokenize(text);
  if (tokens.length === 0 || !(duration > 0)) return [];

  const weights = tokens.map((t) => {
    const letters = t.replace(/[^\p{L}\p{N}]/gu, '').length || 1;
    let w = 1 + letters; // base cost per word + length
    if (/[.!?]["')\]]?$/.test(t)) w += 4;
    else if (/[,;:\u2014-]["')\]]?$/.test(t)) w += 2;
    return w;
  });
  const total = weights.reduce((a, b) => a + b, 0);

  let cursor = 0;
  return tokens.map((t, i) => {
    const start = cursor;
    cursor += (weights[i] / total) * duration;
    return { text: t, start, end: i === tokens.length - 1 ? duration : cursor };
  });
}

/** Validates/normalises externally supplied word timings; null if unusable. */
function normaliseWords(words, duration) {
  if (!Array.isArray(words) || words.length === 0) return null;
  const out = [];
  for (const w of words) {
    if (!w || typeof w.text !== 'string' || !w.text.trim()) return null;
    const start = Number(w.start);
    const end = Number(w.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
    out.push({ text: w.text.trim(), start: Math.max(0, start), end: Math.min(end, duration) });
  }
  return out;
}

function getWordTimings(scene) {
  const duration = scene.actualDuration;
  return normaliseWords(scene.words, duration) || estimateWordTimings(scene.text, duration);
}

// ─── Chunking ─────────────────────────────────────────────────────────────────

// Words a phrase should not END on ("from virtual | assistants", "this is the | power"): they lead into the next word.
const WEAK_END = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'for', 'from', 'with', 'by', 'and', 'or', 'but', 'so', 'as', 'is', 'are', 'was', 'were', 'be', 'that', 'this', 'these', 'those', 'our', 'your', 'their', 'its', 'my', 'his', 'her', 'who', 'which', 'than', 'into', 'about', 'not', 'will', 'can', 'it', 'we', 'you', 'they', 'i']);
// articles / prepositions are the worst place to cut: the very next word completes them
const HARD_END = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'for', 'from', 'with', 'by', 'our', 'your', 'their', 'its', 'my', 'his', 'her']);
const bare = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
const endsClause = (t) => /[,;:\u2014]["')\]]?$/.test(t);
const endsSentence = (t) => /[.!?]["')\]]?$/.test(t);
const textLen = (ws) => ws.reduce((n, w, i) => n + (i ? 1 : 0) + w.text.length, 0);

/**
 * Groups words into on-screen phrases. Sentences always break; inside a sentence the cut points are chosen
 * to read naturally: after a comma, never ending on a lead-in word ("from / the / and"), no lone words,
 * and as few phrases as the limits allow.
 */
function chunkWords(words, { maxWords = 6, maxChars = 32 } = {}) {
  const sentences = [];
  let cur = [];
  for (const w of words) { cur.push(w); if (endsSentence(w.text)) { sentences.push(cur); cur = []; } }
  if (cur.length) sentences.push(cur);

  const chunks = [];
  for (const sent of sentences) {
    const n = sent.length;
    const best = new Array(n + 1).fill(Infinity); // best[i]: cheapest way to chunk the first i words
    const from = new Array(n + 1).fill(0);
    best[0] = 0;
    for (let i = 1; i <= n; i++) {
      for (let len = 1; len <= maxWords && len <= i; len++) {
        const part = sent.slice(i - len, i);
        if (textLen(part) > maxChars && len > 1) break; // a single over-long word still has to go somewhere
        const last = part[part.length - 1].text;
        let cost = 1.2;                                              // each phrase costs a little: fewer is calmer
        if (i < n && WEAK_END.has(bare(last)) && !endsClause(last)) cost += HARD_END.has(bare(last)) ? 16 : 9; // leaves a lead-in word hanging
        if (len === 1 && n > 1) cost += 5;                           // lone words look jumpy
        if (i < n && endsClause(last)) cost -= 1.5;                  // a comma is a natural place to cut
        cost += 0.25 * (maxWords - len);                             // use the room we have
        if (best[i - len] + cost < best[i]) { best[i] = best[i - len] + cost; from[i] = i - len; }
      }
    }
    const parts = [];
    for (let i = n; i > 0; i = from[i]) parts.unshift(sent.slice(from[i], i));
    chunks.push(...parts);
  }
  return chunks;
}

// ─── ASS generation ───────────────────────────────────────────────────────────

/** Converts '#RRGGBB' / 'white' / 'black@0.7' to ASS &HAABBGGRR& (AA: 00 opaque). */
function toAssColour(value, fallback = '#FFFFFF') {
  const named = { white: '#FFFFFF', black: '#000000', yellow: '#FFD400', amber: '#F59E0B' };
  let v = String(value || fallback);
  let alpha = 1;
  const at = v.indexOf('@');
  if (at >= 0) {
    alpha = Math.min(1, Math.max(0, parseFloat(v.slice(at + 1))));
    if (Number.isNaN(alpha)) alpha = 1;
    v = v.slice(0, at);
  }
  v = (named[v.toLowerCase()] || v).replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(v)) v = fallback.replace('#', '');
  const [r, g, b] = [v.slice(0, 2), v.slice(2, 4), v.slice(4, 6)];
  const a = Math.round((1 - alpha) * 255).toString(16).padStart(2, '0');
  return `&H${a}${b}${g}${r}`.toUpperCase();
}

function assTime(sec) {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

function escapeAssText(t) {
  return String(t).replace(/\\/g, '').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\r?\n/g, ' ');
}

/** Maps a mode's animationStyle (or a scene override) to a caption style. */
function resolveStyle(modeCaptions, scene) {
  if (scene && STYLES.includes(scene.captionStyle)) return scene.captionStyle;
  const anim = modeCaptions && modeCaptions.animationStyle;
  if (anim === 'word_by_word' || anim === 'karaoke') return 'karaoke';
  if (anim === 'pop') return 'pop';
  return 'classic';
}

/**
 * Builds the ASS document.
 *
 * @param {{text:string,start:number,end:number}[]} words
 * @param {Object} opts { style, width, height, placement, fontSize, fontWeight,
 *                        textColor, accentColor, backgroundColor, maxCharsPerLine, linesPerScene }
 */
function buildAss(words, opts = {}) {
  const {
    style = 'classic',
    width = 1920,
    height = 1080,
    placement = 'bottom',
    fontSize = 48,
    fontWeight = 'bold',
    textColor = 'white',
    accentColor = '#F59E0B',
    backgroundColor = 'black@0.0',
    maxCharsPerLine = 45,
    linesPerScene = 2,
  } = opts;

  const impact = style === 'impact';
  const portrait = height > width;
  const scale = Math.min(width, height) / 1080;
  // impact: big, heavy, upper-case words that pop - sized up for phones
  const size = Math.round(fontSize * scale * (impact ? (portrait ? 1.55 : 1.3) : 1));
  const alignment = placement === 'top' ? 8 : placement === 'center' && !impact ? 5 : 2;
  const marginV = Math.round(height * (impact && placement !== 'top' ? (portrait ? 0.24 : 0.1) : placement === 'center' ? 0 : 0.08));
  const marginH = Math.round(width * 0.06);
  const bold = fontWeight === 'bold' ? -1 : 0;
  const primary = toAssColour(textColor);
  const accent = toAssColour(accentColor, '#F59E0B');
  const boxed = !impact && backgroundColor && !/@0(\.0+)?$/.test(String(backgroundColor));
  // BorderStyle 3 = opaque box using OutlineColour; 1 = outline + shadow.
  const borderStyle = boxed ? 3 : 1;
  const outlineColour = boxed ? toAssColour(backgroundColor) : toAssColour('black');
  const outline = boxed ? Math.round(10 * scale) : Math.max(2, Math.round((impact ? 8 : 4) * scale));

  // karaoke: Primary = highlight (already spoken), Secondary = not yet spoken
  const isKaraoke = style === 'karaoke';
  const stylePrimary = isKaraoke ? accent : primary;
  const styleSecondary = isKaraoke ? primary : accent;

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${getCaptionFontFamily()},${size},${stylePrimary},${styleSecondary},${outlineColour},&H64000000,${bold},0,0,0,100,100,0,0,${borderStyle},${outline},${boxed ? 0 : impact ? 4 : 2},${alignment},${marginH},${marginH},${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const maxChars = Math.max(12, Math.min(maxCharsPerLine * Math.max(1, linesPerScene), 60));
  const chunks = impact ? chunkWords(words, { maxWords: 3, maxChars: portrait ? 15 : 22 }) : chunkWords(words, { maxWords: 7, maxChars: Math.min(maxChars, 36) });
  const lines = [];
  const dlg = (start, end, text) =>
    lines.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${text}`);

  chunks.forEach((chunk, ci) => {
    const cStart = chunk[0].start;
    const nextStart = chunks[ci + 1] ? chunks[ci + 1][0].start : null;
    // Hold the phrase until the next one begins (no flicker), max +0.4s.
    const cEnd = Math.max(
      chunk[chunk.length - 1].end,
      nextStart !== null ? Math.min(nextStart, chunk[chunk.length - 1].end + 0.4) : chunk[chunk.length - 1].end,
    );

    if (style === 'karaoke') {
      const text = chunk
        .map((w, i) => {
          const until = i < chunk.length - 1 ? chunk[i + 1].start : cEnd;
          const cs = Math.max(1, Math.round((until - w.start) * 100));
          return `{\\kf${cs}}${escapeAssText(w.text)}`;
        })
        .join(' ');
      dlg(cStart, cEnd, `{\\fad(80,60)}${text}`);
    } else if (style === 'pop' || impact) {
      chunk.forEach((cur, wi) => {
        const wEnd = wi < chunk.length - 1 ? chunk[wi + 1].start : cEnd;
        const text = chunk
          .map((w, i) => {
            const t = escapeAssText(impact ? w.text.toUpperCase() : w.text);
            return i === wi
              ? `{\\c${accent}\\fscx80\\fscy80\\t(0,90,\\fscx118\\fscy118)\\t(90,160,\\fscx105\\fscy105)}${t}{\\r}`
              : t;
          })
          .join(' ');
        dlg(cur.start, Math.max(wEnd, cur.start + 0.05), text);
      });
    } else {
      dlg(cStart, cEnd, `{\\fad(120,80)}${chunk.map((w) => escapeAssText(w.text)).join(' ')}`);
    }
  });

  return `${header.join('\n')}\n${lines.join('\n')}\n`;
}

// ─── Burn-in ──────────────────────────────────────────────────────────────────

function captionsEnabled(modeConfig, scene) {
  if (process.env.VPOS_ENABLE_CAPTIONS === 'false') return false;
  if (!modeConfig || !modeConfig.captions || modeConfig.captions.enabled !== true) return false;
  if (scene.captionsEnabled === false) return false;
  return typeof scene.text === 'string' && scene.text.trim().length > 0 && scene.actualDuration > 0;
}

/**
 * Burns captions into an already rendered silent scene clip (in place).
 * NEVER throws: a caption failure must not fail the render; the clip is left untouched.
 *
 * @returns {Promise<boolean>} true if captions were burned
 */
async function burnCaptions(clipPath, scene, modeConfig, log, { width, height, fps }) {
  if (!captionsEnabled(modeConfig, scene)) return false;
  const assPath = clipPath.replace(/\.mp4$/i, '') + '.ass';
  const tmpPath = clipPath.replace(/\.mp4$/i, '') + '.cap.mp4';
  try {
    const words = getWordTimings(scene);
    if (words.length === 0) return false;

    const caps = modeConfig.captions;
    const ass = buildAss(words, {
      style: resolveStyle(caps, scene),
      width,
      height,
      placement: caps.placement,
      fontSize: caps.fontSize,
      fontWeight: caps.fontWeight,
      textColor: caps.textColor,
      accentColor: caps.accentColor,
      backgroundColor: caps.backgroundColor,
      maxCharsPerLine: caps.maxCharsPerLine,
      linesPerScene: caps.linesPerScene,
    });
    fs.writeFileSync(assPath, ass, 'utf8');

    await runFFmpeg(
      [
        '-y',
        '-i', clipPath,
        '-vf', `ass=${escapeFilterPath(path.resolve(assPath))}`,
        '-an',
        '-c:v', 'libx264',
        '-preset', modeConfig.rendering?.preset ?? 'medium',
        '-crf', String(modeConfig.rendering?.crf ?? 23),
        '-r', String(fps),
        '-pix_fmt', 'yuv420p',
        tmpPath,
      ],
      log,
    );
    fs.renameSync(tmpPath, clipPath);
    return true;
  } catch (err) {
    log.warn({ sceneIndex: scene.index, err: err.message }, 'Caption burn-in failed - continuing without captions');
    try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
    return false;
  } finally {
    try { fs.unlinkSync(assPath); } catch { /* ignore */ }
  }
}

module.exports = {
  STYLES,
  estimateWordTimings,
  normaliseWords,
  getWordTimings,
  chunkWords,
  buildAss,
  toAssColour,
  assTime,
  escapeAssText,
  resolveStyle,
  captionsEnabled,
  burnCaptions,
};
