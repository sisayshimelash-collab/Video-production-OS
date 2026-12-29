'use strict';

/**
 * Startup and /health/ready dependency checks. Each check returns
 *   { name, ok, level: 'error' | 'warn', message, fix }
 * so the operator sees exactly which dependency is missing and how to fix it, before a user submits a job.
 * Everything touching the machine is injected so the checks can be tested.
 */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const run = (cmd, args, timeout = 15000) => new Promise((resolve) => {
  execFile(cmd, args, { timeout, maxBuffer: 8 << 20, windowsHide: true }, (err, stdout, stderr) => resolve({ err, out: `${stdout || ''}${stderr || ''}` }));
});

async function checkFfmpeg(config, exec = run) {
  const { err, out } = await exec(config.ffmpeg.path, ['-encoders']);
  if (err) {
    return [{ name: 'ffmpeg', ok: false, level: 'error', message: `FFmpeg not runnable at "${config.ffmpeg.path}"`, fix: 'Install FFmpeg 6+ and put it on PATH, or set VPOS_FFMPEG_PATH.' }];
  }
  const missing = ['libx264', 'libvpx-vp9'].filter((e) => !out.includes(e));
  if (missing.length) {
    return [{ name: 'ffmpeg-encoders', ok: false, level: 'error', message: `FFmpeg is missing encoder(s): ${missing.join(', ')}`, fix: 'Install a full FFmpeg build (libx264 for video, libvpx-vp9 for transparent cards).' }];
  }
  return [{ name: 'ffmpeg', ok: true, level: 'error', message: 'FFmpeg with libx264 and libvpx-vp9' }];
}

function checkChrome(config, findChrome) {
  const needs = config.features && (config.features.motion3d !== false || config.features.sourceShots !== false);
  const found = findChrome();
  if (found) return [{ name: 'chrome', ok: true, level: 'warn', message: `Chrome at ${found}` }];
  return [{
    name: 'chrome', ok: false, level: needs ? 'error' : 'warn',
    message: 'Chrome/Chromium not found: animated cards and "show the source" recordings will fail',
    fix: 'Install Google Chrome or Chromium, or set VPOS_CHROME_PATH. Or turn the features off: VPOS_MOTION_3D=false VPOS_SOURCE_SHOTS=false.',
  }];
}

function checkStorage(config) {
  const dirs = [config.storage.jobs, config.storage.exports, config.storage.cache.assets, config.storage.cache.tts];
  const bad = [];
  for (const d of dirs) {
    try { fs.mkdirSync(d, { recursive: true }); fs.accessSync(d, fs.constants.W_OK); } catch (e) { bad.push(`${d} (${e.code || e.message})`); }
  }
  return bad.length
    ? [{ name: 'storage', ok: false, level: 'error', message: `Storage not writable: ${bad.join(', ')}`, fix: 'Fix permissions or set VPOS_STORAGE_PATH to a writable folder.' }]
    : [{ name: 'storage', ok: true, level: 'error', message: `Storage ready at ${config.storage.root}` }];
}

async function checkVoice(config, exec = run) {
  const p = config.tts.provider;
  if (p === 'mock') return [{ name: 'voice', ok: false, level: 'warn', message: 'TTS provider is "mock": narration will be SILENT', fix: 'Set VPOS_TTS_PROVIDER=fish-audio (with FISH_API_KEY) or edge-tts.' }];
  if (p === 'fish-audio') {
    return config.tts.fishAudio.apiKey
      ? [{ name: 'voice', ok: true, level: 'error', message: 'Fish Audio key present' }]
      : [{ name: 'voice', ok: false, level: 'error', message: 'Fish Audio selected but FISH_API_KEY is empty', fix: 'Set FISH_API_KEY (https://fish.audio).' }];
  }
  if (p === 'edge-tts') {
    const { err } = await exec(config.tts.edgeTts.pythonPath, ['-c', 'import edge_tts']);
    return err
      ? [{ name: 'voice', ok: false, level: 'error', message: `edge-tts is not importable with "${config.tts.edgeTts.pythonPath}"`, fix: 'pip install edge-tts, and set VPOS_EDGE_TTS_PYTHON=python3 on Linux/macOS.' }]
      : [{ name: 'voice', ok: true, level: 'error', message: 'edge-tts available' }];
  }
  return [{ name: 'voice', ok: true, level: 'error', message: `TTS provider ${p}` }];
}

async function runPreflight(config, deps = {}) {
  const exec = deps.exec || run;
  const findChrome = deps.findChrome || (() => require('../services/sources/source-recorder').findChrome());
  const groups = await Promise.all([checkFfmpeg(config, exec), Promise.resolve(checkChrome(config, findChrome)), Promise.resolve(checkStorage(config)), checkVoice(config, exec)]);
  const checks = groups.flat();
  return { checks, ok: checks.every((c) => c.ok || c.level !== 'error'), errors: checks.filter((c) => !c.ok && c.level === 'error'), warnings: checks.filter((c) => !c.ok && c.level === 'warn') };
}

module.exports = { runPreflight, checkFfmpeg, checkChrome, checkStorage, checkVoice, run };
