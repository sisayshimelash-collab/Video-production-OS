'use strict';

const fs = require('fs');
const path = require('path');
const { runFFmpeg } = require('../video/ffmpeg.helper');
const { FONT_BOLD } = require('../video/font.helper');
const { PALETTES } = require('../director/scene-director');

/**
 * Thumbnail generator (FFmpeg only — no browser / sharp).
 *
 * 1280×720 JPEG: the best real visual from the video as the backdrop (darkened
 * on the text side), 2–4 words of big outlined text with the last line in the
 * preset accent colour, and a short accent bar. With no usable image it falls
 * back to the preset's gradient so a thumbnail is ALWAYS produced.
 */

const W = 1280;
const H = 720;
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

function exists(p) {
  try { return !!p && fs.statSync(p).size > 0; } catch { return false; }
}

/**
 * Picks the backdrop: the first real image from the opening scenes (the hook
 * scene is usually the strongest), then any image, then a video frame.
 * Generated cards (primitives) and text cards are never used.
 * @returns {{path:string, kind:'image'|'video', sceneIndex:number}|null}
 */
function pickThumbnailSource(scenes) {
  const list = Array.isArray(scenes) ? scenes : [];
  const usable = [];
  list.forEach((scene, i) => {
    const asset = Array.isArray(scene.assets) ? scene.assets[0] : null;
    if (!asset || asset.type === 'primitive' || !exists(asset.localPath)) return;
    const status = scene.visualQA && scene.visualQA.status;
    if (status === 'fallback_card' || status === 'weak') return;
    const isImage = asset.type === 'image' || IMAGE_EXT.test(asset.localPath);
    usable.push({ path: asset.localPath, kind: isImage ? 'image' : 'video', sceneIndex: i });
  });
  const early = Math.max(3, Math.ceil(list.length * 0.4));
  return (
    usable.find((u) => u.kind === 'image' && u.sceneIndex < early) ||
    usable.find((u) => u.kind === 'image') ||
    usable.find((u) => u.kind === 'video') ||
    null
  );
}

/** Splits text into ≤3 short lines (balanced by word count, ≤14 chars where possible). */
function layoutLines(text) {
  const ws = String(text || '').replace(/[\u0000-\u001f]/g, ' ').toUpperCase().split(/\s+/).filter(Boolean).slice(0, 5);
  if (!ws.length) return [];
  const lines = [];
  let cur = '';
  for (const w of ws) {
    if (cur && (cur + ' ' + w).length > 14 && lines.length < 2) { lines.push(cur); cur = w; }
    else cur = cur ? `${cur} ${w}` : w;
  }
  lines.push(cur);
  return lines;
}

function fontSizeFor(lines) {
  const longest = Math.max(...lines.map((l) => l.length), 1);
  const byWidth = Math.floor((W * 0.58) / (longest * 0.66)); // DejaVu Bold ≈ 0.66em per char
  const byHeight = Math.floor((H * 0.7) / (lines.length * 1.15));
  return Math.max(60, Math.min(190, byWidth, byHeight));
}

/**
 * @param {Object} opts
 * @param {{path:string, kind:string}|null} opts.source
 * @param {string} opts.text            thumbnail hook text
 * @param {string} [opts.presetId]
 * @param {string} opts.outPath         .jpg to write
 * @param {Object} opts.log
 * @returns {Promise<string>} outPath
 */
async function renderThumbnail({ source, text, presetId, outPath, log }) {
  const palette = PALETTES[presetId] || PALETTES.general;
  const accent = palette.accent;
  const lines = layoutLines(text);
  const size = fontSizeFor(lines.length ? lines : ['X']);
  const lineH = Math.round(size * 1.12);
  const dir = path.dirname(outPath);
  const base = path.basename(outPath, path.extname(outPath));
  fs.mkdirSync(dir, { recursive: true });

  const textFiles = lines.map((l, i) => {
    const f = path.join(dir, `${base}.line${i}.txt`);
    fs.writeFileSync(f, l, 'utf8');
    return f;
  });

  const blockH = lines.length * lineH;
  const top = Math.round((H - blockH) / 2) - 20;
  const x = 70;
  const filters = [];

  // backdrop → 1280×720, slightly punchier, then a left-heavy dark scrim for text legibility
  if (source) {
    filters.push(`[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},eq=contrast=1.1:saturation=1.25:brightness=-0.04,setsar=1[bg]`);
  } else {
    filters.push(`[0:v]setsar=1[bg]`);
  }
  filters.push(`[1:v]format=rgba[scrim]`);
  filters.push(`[bg]format=rgba[bgrgba]`);
  filters.push(`[bgrgba][scrim]overlay=0:0:format=auto[scrimmed]`);

  let prev = 'scrimmed';
  textFiles.forEach((f, i) => {
    const isLast = i === textFiles.length - 1 && textFiles.length > 1;
    const color = isLast ? accent : 'white';
    const out = `t${i}`;
    filters.push(
      `[${prev}]drawtext=fontfile='${FONT_BOLD.replace(/\\/g, '/').replace(/:/g, '\\:')}':textfile='${f.replace(/\\/g, '/').replace(/:/g, '\\:')}':expansion=none:` +
      `fontsize=${size}:fontcolor=${color}:borderw=${Math.max(5, Math.round(size / 18))}:bordercolor=black:x=${x}:y=${top + i * lineH}[${out}]`,
    );
    prev = out;
  });
  // accent bar under the text
  filters.push(`[${prev}]drawbox=x=${x}:y=${top + blockH + 14}:w=${Math.round(size * 2.2)}:h=14:color=${accent}:t=fill,format=yuvj420p[outv]`);

  const args = ['-y'];
  if (source) {
    if (source.kind === 'video') args.push('-ss', '1');
    args.push('-i', source.path);
  } else {
    args.push('-f', 'lavfi', '-i', `gradients=s=${W}x${H}:c0=${palette.bg}:c1=${palette.bg2}:x0=0:y0=0:x1=${W}:y1=${H}:d=1:r=1`);
  }
  // left-to-right transparent-black scrim as its own input
  args.push('-f', 'lavfi', '-i', `gradients=s=${W}x${H}:c0=0x000000cc:c1=0x00000000:x0=0:y0=0:x1=${Math.round(W * 0.75)}:y1=0:d=1:r=1,format=rgba`);
  args.push('-filter_complex', filters.join(';'), '-map', '[outv]', '-frames:v', '1', '-q:v', '3', outPath);

  try {
    await runFFmpeg(args, log);
  } finally {
    for (const f of textFiles) { try { fs.unlinkSync(f); } catch { /* ignore */ } }
  }
  return outPath;
}

/**
 * Pipeline entry point. Tries the best image; if that fails to decode, falls
 * back to the gradient so a thumbnail is always produced. Returns null only if
 * even the gradient render fails (never throws).
 */
async function generateThumbnail({ scenes, text, presetId, outPath, log }) {
  const source = pickThumbnailSource(scenes);
  const attempts = source ? [source, null] : [null];
  for (const s of attempts) {
    try {
      await renderThumbnail({ source: s, text, presetId, outPath, log });
      log.info({ source: s ? s.path : 'gradient' }, 'Thumbnail generated');
      return { path: outPath, usedImage: !!s };
    } catch (err) {
      log.warn({ err: err.message, source: s ? s.path : 'gradient' }, 'Thumbnail render failed');
    }
  }
  return null;
}

module.exports = { generateThumbnail, renderThumbnail, pickThumbnailSource, layoutLines, fontSizeFor, W, H };
