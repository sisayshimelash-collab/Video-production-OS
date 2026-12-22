'use strict';

const fs = require('fs');
const path = require('path');
const { runFFmpeg } = require('./ffmpeg.helper');
const { FONT_BOLD, FONT_REGULAR } = require('./font.helper');

/**
 * Animated title card rendered with FFmpeg only (no sharp / no browser):
 * gradient background, accent bar that wipes in, headline that rises and fades
 * in, subline that fades in later. Text goes through `textfile=` so quotes,
 * colons and other special characters in narration can never break the filter.
 */

function wrap(text, maxChars, maxLines) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > maxChars) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[.,;:!?…]+$/, '')}…`;
    return kept;
  }
  return lines;
}

/** Strips control characters. (drawtext runs with expansion=none, so `%`, quotes etc. print verbatim.) */
function safeText(t) {
  return String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

async function renderTextCardClip(componentData, duration, clipPath, log, width, height, fps) {
  const { headline = '', subline = '', palette = {} } = componentData || {};
  const bg = palette.bg || '0x0b1220';
  const bg2 = palette.bg2 || '0x1b2740';
  const accent = palette.accent || '0xf59e0b';

  const scale = Math.min(width, height) / 1080;
  const portrait = height > width;
  const headSize = Math.round((portrait ? 92 : 100) * scale);
  const subSize = Math.round(40 * scale);
  const headLines = wrap(headline, portrait ? 14 : 22, 3);
  const subLines = wrap(subline, portrait ? 30 : 56, 3);

  const dir = path.dirname(clipPath);
  const base = path.basename(clipPath, '.mp4');
  const headFile = path.join(dir, `${base}.head.txt`);
  const subFile = path.join(dir, `${base}.sub.txt`);
  fs.writeFileSync(headFile, safeText(headLines.join('\n')), 'utf8');
  fs.writeFileSync(subFile, safeText(subLines.join('\n')), 'utf8');

  const fp = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\\\:');
  const barW = Math.round(180 * scale);
  const barH = Math.max(6, Math.round(8 * scale));
  const headBlockH = headLines.length * headSize * 1.2;
  const headY = `(h-${Math.round(headBlockH)})/2-${Math.round(40 * scale)}+${Math.round(36 * scale)}*max(0\\,1-t/0.7)`;
  const barY = `(in_h-${Math.round(headBlockH)})/2-${Math.round(40 * scale) + Math.round(40 * scale)}`;
  const subY = `(h+${Math.round(headBlockH)})/2+${Math.round(10 * scale)}`;

  const filters = [
    // accent bar: stepped wipe-in (drawbox cannot animate by time, so three timed segments)
    ...[0, 1, 2].map((i) => {
      const seg = Math.round(barW / 3);
      const x0 = `(in_w-${barW})/2+${i * seg}`;
      return `drawbox=x=${x0}:y=${barY}:w=${i === 2 ? barW - 2 * seg : seg}:h=${barH}:color=${accent}@1:t=fill:enable='gte(t\\,${(0.1 + i * 0.12).toFixed(2)})'`;
    }),
    `drawtext=fontfile=${FONT_BOLD}:textfile='${fp(headFile)}':expansion=none:text_align=center:fontcolor=white:fontsize=${headSize}` +
      `:line_spacing=${Math.round(headSize * 0.2)}:x=(w-text_w)/2:y=${headY}:alpha='min(1\\,max(0\\,(t-0.15)/0.6))'` +
      `:borderw=${Math.max(1, Math.round(2 * scale))}:bordercolor=black@0.35`,
  ];
  if (subLines.length) {
    filters.push(
      `drawtext=fontfile=${FONT_REGULAR}:textfile='${fp(subFile)}':expansion=none:text_align=center:fontcolor=0xd4d4d8:fontsize=${subSize}` +
        `:line_spacing=${Math.round(subSize * 0.3)}:x=(w-text_w)/2:y=${subY}:alpha='min(1\\,max(0\\,(t-0.7)/0.6))'`,
    );
  }
  filters.push('format=yuv420p');

  try {
    await runFFmpeg(
      [
        '-y',
        '-f', 'lavfi',
        '-i', `gradients=s=${width}x${height}:c0=${bg}:c1=${bg2}:x0=0:y0=0:x1=${width}:y1=${height}:d=${duration}:r=${fps}`,
        '-vf', filters.join(','),
        '-t', String(duration),
        '-an',
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-r', String(fps),
        clipPath,
      ],
      log,
    );
  } finally {
    for (const f of [headFile, subFile]) {
      try { fs.unlinkSync(f); } catch { /* ignore */ }
    }
  }
}

module.exports = { renderTextCardClip, wrap };
