'use strict';

/**
 * Renders a motion template to a silent MP4 with the same frame-stepping engine as the source recorder:
 * headless Chrome, animation advanced by code, JPEG screenshots piped to FFmpeg.
 * The page may only load its own HTML and (for photo3d) one local image; everything else is blocked.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const config = require('../../config');
const { spawn } = require('child_process');
const { launchBrowser, startEncoder, SourceRecordError } = require('../sources/source-recorder');
const { newPrivatePage } = require('../sources/private-page');
const { buildHtml } = require('./templates');

const DEADLINE_MS = 240000;
const MAX_ANIM_SECONDS = 4.5; // the animation itself never needs longer; the last frame is held for the rest
const MAX_EXPLAINER_SECONDS = 7; // explainer cards tell a small story over a whole scene
const { EXPLAINER } = require('./explainer-templates');

/**
 * @param {Object} o { template, data:{headline,subline,palette,imagePath}, duration, width, height, outPath, fps?, outFps?, browser?, log? }
 */
/** Encoder for transparent frames: PNG in, PNG-in-MOV with alpha out (mostly-empty frames deflate to almost nothing). */
function startAlphaEncoder(outPath, captureFps, outFps) {
  const args = ['-y', '-f', 'image2pipe', '-framerate', String(captureFps), '-c:v', 'png', '-i', '-', '-r', String(outFps),
    '-c:v', 'png', '-pix_fmt', 'rgba', '-an', outPath];
  const proc = spawn(config.ffmpeg.path, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
  const done = new Promise((resolve, reject) => {
    proc.on('error', (e) => reject(new SourceRecordError(`ffmpeg failed to start: ${e.message}`, 'FFMPEG')));
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new SourceRecordError(`ffmpeg exited ${code}: ${stderr.slice(-300)}`, 'FFMPEG'))));
  });
  done.catch(() => {});
  return { proc, done };
}

async function recordMotionClip(o) {
  const log = o.log || { debug() {}, info() {}, warn() {} };
  const width = Math.max(320, Math.round(o.width / 2) * 2);
  const height = Math.max(180, Math.round(o.height / 2) * 2);
  const isExplainer = EXPLAINER.includes(o.template);
  const fps = o.fps || (isExplainer ? 20 : (config.sources && config.sources.fps) || 24);
  const outFps = o.outFps || 30;
  const animSeconds = Math.min(o.duration, isExplainer ? MAX_EXPLAINER_SECONDS : MAX_ANIM_SECONDS);
  const frames = Math.max(2, Math.round(animSeconds * fps));
  const overlay = !!o.overlay;
  const holdSeconds = overlay ? 0 : Math.max(0, o.duration - animSeconds); // overlays hold their last frame in the compositor
  const data = { ...(o.data || {}), overlay };

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-motion-'));
  const allowed = new Set();
  const htmlPath = path.join(dir, 'index.html');
  allowed.add(htmlPath);
  if (data.imagePath) {
    if (!fs.existsSync(data.imagePath)) throw new SourceRecordError('Image for the motion clip is missing', 'NO_IMAGE');
    allowed.add(path.resolve(data.imagePath));
    data.imageUrl = require('url').pathToFileURL(path.resolve(data.imagePath)).href;
  }
  fs.writeFileSync(htmlPath, buildHtml(o.template, data, width, height));

  const ownBrowser = !o.browser;
  const browser = o.browser || await launchBrowser();
  let page;
  let encoder;
  const deadline = setTimeout(() => { try { if (page) page.close(); } catch { /* ignore */ } }, DEADLINE_MS);
  try {
    page = await newPrivatePage(browser);
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      let ok = false;
      try {
        const u = new URL(req.url());
        ok = u.protocol === 'data:' || (u.protocol === 'file:' && allowed.has(path.resolve(decodeURIComponent(u.pathname))));
      } catch { ok = false; }
      if (ok) req.continue().catch(() => {}); else req.abort().catch(() => {});
    });
    await page.goto(require('url').pathToFileURL(htmlPath).href, { waitUntil: 'load', timeout: 20000 });
    await page.evaluate(() => window.__ready); // eslint-disable-line no-undef

    fs.mkdirSync(path.dirname(o.outPath), { recursive: true });
    const animPath = overlay ? `${o.outPath}.raw.mov` : (holdSeconds > 0 ? `${o.outPath}.anim.mp4` : o.outPath);
    encoder = overlay ? startAlphaEncoder(animPath, fps, outFps) : startEncoder(animPath, fps, outFps, log);
    for (let i = 0; i < frames; i++) {
      await page.evaluate((p) => window.__vpFrame(p), i / (frames - 1)); // eslint-disable-line no-undef
      const buf = overlay
        ? await page.screenshot({ type: 'png', omitBackground: true })
        : await page.screenshot({ type: 'jpeg', quality: 85, optimizeForSpeed: true });
      if (!encoder.proc.stdin.writable) break;
      await new Promise((resolve) => { if (!encoder.proc.stdin.write(buf)) encoder.proc.stdin.once('drain', resolve); else resolve(); });
    }
    encoder.proc.stdin.end();
    await encoder.done;
    if (overlay) {
      // big lossless frames -> small VP9-with-alpha (the compositor decodes it with libvpx and holds the last frame)
      const { runFFmpeg } = require('../video/ffmpeg.helper');
      try {
        await runFFmpeg(['-y', '-i', animPath, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '34', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-auto-alt-ref', '0', '-an', o.outPath], log);
      } finally { try { fs.unlinkSync(animPath); } catch { /* ignore */ } }
    } else if (holdSeconds > 0) {
      // hold the finished frame (fast: a static tail, no browser frames)
      const { runFFmpeg } = require('../video/ffmpeg.helper');
      try {
        const enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p'];
        await runFFmpeg(['-y', '-i', animPath, '-vf', `tpad=stop_mode=clone:stop_duration=${holdSeconds.toFixed(3)}`, '-r', String(outFps), ...enc, '-an', o.outPath], log);
      } finally { try { fs.unlinkSync(animPath); } catch { /* ignore */ } }
    }
    if (!fs.existsSync(o.outPath) || fs.statSync(o.outPath).size === 0) throw new SourceRecordError('Encoded motion clip is empty', 'FFMPEG');
    log.info({ outPath: o.outPath, template: o.template, frames }, 'Motion clip recorded');
    return { path: o.outPath, duration: o.duration };
  } catch (err) {
    try { if (encoder) encoder.proc.kill('SIGKILL'); } catch { /* ignore */ }
    try { fs.unlinkSync(o.outPath); } catch { /* ignore */ }
    try { fs.unlinkSync(`${o.outPath}.anim.mp4`); } catch { /* ignore */ }
    try { fs.unlinkSync(`${o.outPath}.raw.mov`); } catch { /* ignore */ }
    throw err;
  } finally {
    clearTimeout(deadline);
    try { if (page) await page.close(); } catch { /* ignore */ }
    if (ownBrowser) { try { await browser.close(); } catch { /* ignore */ } }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

module.exports = { recordMotionClip };
