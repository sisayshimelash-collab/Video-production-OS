'use strict';

const fs = require('fs');
const { execFile } = require('child_process');
const config = require('../../config');
const { runFFmpeg } = require('./ffmpeg.helper');

/**
 * Cohesion helpers: stock clips come in at wildly different exposure, so cuts jump and captions lose contrast.
 * measureLuma() reads a clip's average brightness (0-255); lumaFix() turns that into a small, capped
 * `eq` brightness offset that pulls it toward a common level. Never a hard grade: at most +-0.07.
 */
const TARGET_LUMA = 112;
const MAX_FIX = 0.07;
const MIN_FIX = 0.015;

function lumaFix(luma, target = TARGET_LUMA) {
  if (!Number.isFinite(luma)) return 0;
  const d = ((target - luma) / 255) * 0.5;
  const c = Math.max(-MAX_FIX, Math.min(MAX_FIX, d));
  return Math.abs(c) < MIN_FIX ? 0 : Math.round(c * 1000) / 1000;
}

/**
 * How much to darken a picture before a card goes over it. Bright footage needs the full dim so the card
 * reads; footage that is already dark would turn black, so it gets less (none below luma ~25).
 */
function adaptiveDim(dim, luma) {
  if (!Number.isFinite(dim) || dim <= 0) return 0;
  if (!Number.isFinite(luma) || luma >= 100) return dim;
  const k = Math.max(0, (luma - 25) / 75);
  return Math.round(dim * k * 1000) / 1000;
}

/** Average luma of the frame at `at` seconds (1x1 area-scaled gray byte). null when it cannot be read. */
function measureLuma(file, at = 0.3) {
  return new Promise((resolve) => {
    execFile(config.ffmpeg.path, ['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-'],
      { encoding: 'buffer', timeout: 20000, maxBuffer: 1 << 16 }, (err, out) => {
        resolve(err || !out || !out.length ? null : out[0]);
      });
  });
}

/** Stock footage / photos only: source screenshots, cards and AI pictures keep their own look. */
function gradable(asset) {
  if (!asset) return false;
  const LOCKED = new Set(['ai_generated', 'user_swap', 'custom_upload', 'wikipedia_source', 'web_source', 'motion_3d']);
  return (asset.type === 'video' || asset.type === 'image') && !LOCKED.has(asset.source);
}

/**
 * Holds the last picture (and silence) for `seconds` after the final word, so the video does not end mid-breath.
 * Re-encodes once; on any failure the original file is left as it was (non-fatal).
 */
async function addEndHold(videoPath, seconds, log, { preset = 'veryfast', crf = 20 } = {}) {
  if (!(seconds > 0.05)) return false;
  const tmp = `${videoPath}.hold.mp4`;
  try {
    await runFFmpeg([
      '-y', '-i', videoPath,
      '-vf', `tpad=stop_mode=clone:stop_duration=${seconds}`,
      '-af', `apad=pad_dur=${seconds}`,
      '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp,
    ], log);
    fs.renameSync(tmp, videoPath);
    return true;
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    if (log) log.warn({ err: err.message }, 'End hold failed - video keeps its original ending');
    return false;
  }
}

/**
 * Applies a colour/texture filter chain to a finished scene clip, in place. Non-fatal: any failure leaves the
 * clip exactly as it was. The picture length is kept (-t) so audio sync is never touched.
 */
async function applyLook(clipPath, filter, log, { preset = 'veryfast', crf = 20, duration = null } = {}) {
  if (!filter) return false;
  const tmp = `${clipPath}.look.mp4`;
  try {
    const args = ['-y', '-i', clipPath, '-vf', `${filter},format=yuv420p`];
    if (duration) args.push('-t', String(duration));
    args.push('-an', '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), tmp);
    await runFFmpeg(args, log);
    fs.renameSync(tmp, clipPath);
    return true;
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    if (log) log.warn({ err: err.message }, 'Look failed - scene keeps its original colour');
    return false;
  }
}

module.exports = { applyLook, adaptiveDim, lumaFix, measureLuma, gradable, addEndHold, TARGET_LUMA };
