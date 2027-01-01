'use strict';

/**
 * Source recorder - films a Wikipedia article the way a human editor would:
 *   - the page appears with the passage in view,
 *   - the camera eases in on the exact sentence (the browser re-renders text at every zoom, so it stays sharp),
 *   - a highlighter + underline sweep along the sentence, line by line, over the length of the shot,
 *   - a "Source: Wikipedia" tag stays on screen (Wikipedia text is CC BY-SA - credit is part of the picture).
 *
 * Frames are captured one by one with the animation advanced by code (not by wall-clock), so the result
 * is deterministic and never stutters, then piped into FFmpeg.
 *
 * Safety: only Wikipedia/Wikimedia pages are opened, and every other network request from the page
 * (ads, trackers, other sites) is blocked.
 */

const fs = require('fs');
const { spawn } = require('child_process');
const config = require('../../config');
const { isUsableUrl, isPrivateHost } = require('./web-search');
const { newPrivatePage } = require('./private-page');

const WIKI_URL = /^https:\/\/([a-z-]+\.)?wikipedia\.org\/wiki\/[^\s]+$/i;
const ALLOWED_HOST = /(^|\.)(wikipedia|wikimedia)\.org$/i;
const CAPTURE_DEADLINE_MS = 120000;

class SourceRecordError extends Error {
  constructor(message, code) { super(message); this.name = 'SourceRecordError'; this.code = code; }
}

function findChrome() {
  const candidates = [
    process.env.VPOS_CHROME_PATH,
    config.sources && config.sources.chromePath,
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  for (const c of candidates) { try { if (fs.existsSync(c)) return c; } catch { /* ignore */ } }
  try {
    const p = require('puppeteer').executablePath();
    if (p && fs.existsSync(p)) return p;
  } catch { /* puppeteer has no bundled browser */ }
  return null;
}

const MEMORY_DIR = '/dev/shm';
const MEMORY_DIR_MIN_BYTES = 512 * 1024 * 1024; // small containers give it 64 MB, which Chrome needs for itself

/**
 * Folder for Chrome's throw-away profile: memory when there is room, else undefined (the system temp folder).
 * Chrome waits for profile writes when it starts, draws its first frame and closes; on a slow disk that took
 * a 3 s recording to over a minute.
 */
function profileParentDir({ platform = process.platform, dir = MEMORY_DIR, statfs = fs.statfsSync, access = fs.accessSync } = {}) {
  if (platform !== 'linux') return undefined;
  try {
    access(dir, fs.constants.W_OK);
    const s = statfs(dir);
    return s.bavail * s.bsize >= MEMORY_DIR_MIN_BYTES ? dir : undefined;
  } catch { return undefined; }
}

async function launchBrowser() {
  const executablePath = findChrome();
  if (!executablePath) throw new SourceRecordError('No Chrome/Chromium found (set VPOS_CHROME_PATH)', 'NO_BROWSER');
  const { PuppeteerNode } = require('puppeteer-core');
  // Puppeteer creates the profile folder inside temporaryDirectory and deletes it when the browser closes
  const puppeteer = new PuppeteerNode({ isPuppeteerCore: true, configuration: async () => ({ temporaryDirectory: profileParentDir() }) });
  return puppeteer.launch({
    executablePath,
    headless: true,
    timeout: 60000, // starting Chrome can take over 30 s when the disk is busy
    args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--font-render-hinting=none', '--mute-audio'],
  });
}

// ─── runs inside the page ─────────────────────────────────────────────────────

/* eslint-disable no-undef */
function pagePrepare(sentence, title, vw, vh, web, sub) {
  const clean = (s) => String(s).replace(/\[\d+\]|\[[a-z]\]|\[citation needed\]/gi, '').replace(/\s+/g, ' ').trim();
  const target = clean(sentence).toLowerCase();

  const style = document.createElement('style');
  style.textContent = `
    html { overflow: hidden !important; background: #fff !important; }
    body { margin: 0 !important; transform-origin: 0 0; will-change: transform; }
    ::-webkit-scrollbar { display: none; }
    #siteNotice, #centralNotice, .mw-dismissable-notice, .vector-sticky-header, .cookie-warning,
    .mw-editsection, .vector-page-toolbar, #mw-teleport-target, .mwe-popups, .wmde-banner { display: none !important; }
    .vp-hl { position: absolute; background: rgba(255, 213, 0, 0.55); mix-blend-mode: multiply; border-radius: 4px; pointer-events: none; z-index: 50; }
    .vp-ul { position: absolute; background: #e8590c; border-radius: 2px; pointer-events: none; z-index: 51; }
    #vp-attr { position: fixed; left: 28px; top: 24px; z-index: 99999; display: flex; flex-direction: column; gap: 2px;
      padding: 10px 16px; border-radius: 12px; background: rgba(15, 18, 28, 0.88); color: #fff;
      font: 600 ${Math.round(vw / 70)}px/1.25 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; box-shadow: 0 6px 24px rgba(0,0,0,.35); }
    #vp-attr small { font-weight: 500; opacity: .75; font-size: 0.78em; }
  `;
  document.head.appendChild(style);
  window.scrollTo(0, 0);

  if (web) {
    // other sites: remove what covers the article - cookie walls, pop-ups, sticky bars, fixed overlays
    const junk = '[class*=cookie], [id*=cookie], [class*=consent], [id*=consent], [class*=newsletter], [class*=subscribe], [class*=paywall], [class*=popup], [id*=popup], [class*=modal], [id*=modal], iframe, dialog';
    document.querySelectorAll(junk).forEach((n) => n.remove());
    let seen = 0;
    for (const n of document.querySelectorAll('body *')) {
      if (++seen > 4000) break;
      const pos = getComputedStyle(n).position;
      if (pos === 'fixed' || pos === 'sticky') n.remove();
    }
    document.documentElement.style.setProperty('overflow', 'hidden', 'important');
  }

  const root = web
    ? (document.querySelector('article') || document.querySelector('main, [role=main]') || document.body)
    : (document.querySelector('#mw-content-text .mw-parser-output') || document.querySelector('#mw-content-text'));
  if (!root) return { ok: false, reason: 'NO_CONTENT' };
  const skipNode = (n) => n.parentElement && n.parentElement.closest('sup.reference, .mw-editsection, style, script, .noprint');

  for (const el of root.querySelectorAll('p, li, blockquote')) {
    if (el.closest(web ? 'nav, header, footer, aside, figcaption, form, [class*=related], [class*=comment]' : '.infobox, .navbox, .reflist, .references, .toc, .hatnote, table, .thumbcaption')) continue;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let text = '';
    const map = [];
    let prevSpace = false;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (skipNode(n)) continue;
      const t = n.nodeValue;
      for (let k = 0; k < t.length; k++) {
        let ch = t[k];
        if (/\s/.test(ch)) { if (prevSpace || text === '') continue; ch = ' '; prevSpace = true; } else prevSpace = false;
        text += ch;
        map.push({ node: n, off: k });
      }
    }
    const low = text.toLowerCase();
    let start = low.indexOf(target);
    let end;
    if (start >= 0) {
      end = start + target.length;
    } else {
      const head = target.slice(0, 50);
      const tail = target.slice(-50);
      const hs = low.indexOf(head);
      if (hs < 0) continue;
      const te = low.indexOf(tail, hs);
      if (te < 0) continue;
      start = hs;
      end = te + tail.length;
    }
    if (end <= start || !map[start] || !map[end - 1]) continue;

    const range = document.createRange();
    range.setStart(map[start].node, map[start].off);
    range.setEnd(map[end - 1].node, map[end - 1].off + 1);
    const sx = window.scrollX;
    const sy = window.scrollY;
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 2 && r.height > 2)
      .map((r) => ({ x: r.left + sx, y: r.top + sy, w: r.width, h: r.height }))
      .sort((a, b) => a.y - b.y || a.x - b.x);
    if (!rects.length) continue;
    // merge fragments (links, bold...) that sit on the same line
    const lines = [];
    for (const r of rects) {
      const last = lines[lines.length - 1];
      if (last && Math.abs((r.y + r.h / 2) - (last.y + last.h / 2)) < Math.min(r.h, last.h) * 0.6) {
        const x2 = Math.max(last.x + last.w, r.x + r.w);
        last.x = Math.min(last.x, r.x);
        last.w = x2 - last.x;
        last.y = Math.min(last.y, r.y);
        last.h = Math.max(last.h, r.h);
      } else lines.push({ ...r });
    }
    const x1 = Math.min(...lines.map((l) => l.x));
    const x2 = Math.max(...lines.map((l) => l.x + l.w));
    const y1 = Math.min(...lines.map((l) => l.y));
    const y2 = Math.max(...lines.map((l) => l.y + l.h));
    const pr = el.getBoundingClientRect();
    const para = { x: pr.left + sx, y: pr.top + sy, w: pr.width, h: pr.height };
    const box = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };

    // highlighter + underline layers (page coordinates, inside the transformed body)
    const layer = document.createElement('div');
    layer.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;';
    const hl = lines.map((l) => {
      const h = document.createElement('div');
      h.className = 'vp-hl';
      h.style.cssText = `left:${l.x - 3}px;top:${l.y - 1}px;height:${l.h + 2}px;width:0px;`;
      const u = document.createElement('div');
      u.className = 'vp-ul';
      u.style.cssText = `left:${l.x - 3}px;top:${l.y + l.h}px;height:3px;width:0px;`;
      layer.appendChild(h);
      layer.appendChild(u);
      return { h, u, full: l.w + 6 };
    });
    document.body.appendChild(layer);

    const chip = document.createElement('div');
    chip.id = 'vp-attr';
    chip.innerHTML = '<span></span><small></small>';
    chip.firstChild.textContent = `Source: ${title}`.slice(0, 90);
    chip.lastChild.textContent = sub || '';
    document.documentElement.appendChild(chip);

    // camera + highlighter timeline, p in [0,1]
    const ease = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
    const s0 = 1.12;
    let s1 = Math.min(2.6, Math.max(1.35, (0.7 * vw) / box.w));
    s1 = Math.max(1.2, Math.min(s1, (0.78 * vh) / Math.max(1, box.h)));
    const F0 = { x: para.x + para.w / 2, y: para.y + para.h / 2 };
    const F1 = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const totalW = hl.reduce((a, l) => a + l.full, 0);
    window.__vpFrame = (p) => {
      const z = ease((p - 0.1) / 0.38);
      const s = s0 + (s1 - s0) * z;
      const fx = F0.x + (F1.x - F0.x) * z;
      const fy = F0.y + (F1.y - F0.y) * z;
      document.body.style.transform = `translate(${vw / 2 - s * fx}px, ${vh / 2 - s * fy}px) scale(${s})`;
      let remaining = Math.min(1, Math.max(0, (p - 0.34) / 0.5)) * totalW;
      for (const l of hl) {
        const w = Math.max(0, Math.min(l.full, remaining));
        remaining -= l.full;
        l.h.style.width = `${w}px`;
        l.u.style.width = `${w}px`;
      }
    };
    window.__vpFrame(0);
    return { ok: true, lines: lines.length, scale: s1 };
  }
  return { ok: false, reason: 'SENTENCE_NOT_FOUND' };
}
/* eslint-enable no-undef */

// ─── recording ────────────────────────────────────────────────────────────────

function startEncoder(outPath, captureFps, outFps, log) {
  const args = [
    '-y', '-f', 'image2pipe', '-framerate', String(captureFps), '-c:v', 'mjpeg', '-i', '-',
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-r', String(outFps),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-an', '-movflags', '+faststart', outPath,
  ];
  const proc = spawn(config.ffmpeg.path, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
  const done = new Promise((resolve, reject) => {
    proc.on('error', (e) => reject(new SourceRecordError(`ffmpeg failed to start: ${e.message}`, 'FFMPEG')));
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new SourceRecordError(`ffmpeg exited ${code}: ${stderr.slice(-300)}`, 'FFMPEG'))));
  });
  done.catch(() => {}); // surfaced where awaited
  if (log && log.debug) log.debug({ outPath }, 'Source clip encoder started');
  return { proc, done };
}

/**
 * @param {Object} o
 * @param {string} o.url       Wikipedia article URL
 * @param {string} o.sentence  exact sentence to find, highlight and zoom to
 * @param {string} o.title     article title (for the on-screen credit)
 * @param {number} o.duration  clip length in seconds
 * @param {number} o.width,o.height  output size
 * @param {number} [o.fps]     capture frame rate (default config.sources.fps or 24)
 * @param {number} [o.outFps]  output frame rate (default 30)
 * @param {string} o.outPath
 * @param {Object} [o.browser] re-use a running browser
 * @param {boolean} [o.web]    record a non-Wikipedia public article (any usable https page)
 * @param {string} [o.sub]     second line of the on-screen credit (default: licence / host)
 * @param {boolean} [o.allowFile] tests only: accept file:// URLs
 * @returns {Promise<{path:string, duration:number}>}
 */
async function recordSourceClip(o) {
  const log = o.log || { debug() {}, info() {}, warn() {} };
  const isFile = o.allowFile === true && /^file:\/\//.test(o.url);
  const web = o.web === true;
  if (!isFile && !(web ? isUsableUrl(o.url) : WIKI_URL.test(o.url || ''))) {
    throw new SourceRecordError(web ? 'That page cannot be recorded (not a public https article)' : 'Only Wikipedia article URLs can be recorded', 'BAD_URL');
  }
  const sub = o.sub || (web ? (() => { try { return new URL(o.url).hostname.replace(/^www\./, ''); } catch { return ''; } })() : 'Wikipedia \u00b7 CC BY-SA 4.0');
  const width = Math.max(320, Math.round(o.width / 2) * 2);
  const height = Math.max(180, Math.round(o.height / 2) * 2);
  const fps = o.fps || (config.sources && config.sources.fps) || 24;
  const outFps = o.outFps || 30;
  const frames = Math.max(2, Math.round(o.duration * fps));

  const ownBrowser = !o.browser;
  const browser = o.browser || await launchBrowser();
  let page;
  let encoder;
  const deadline = setTimeout(() => { try { if (page) page.close(); } catch { /* ignore */ } }, CAPTURE_DEADLINE_MS);
  try {
    page = await newPrivatePage(browser);
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      let ok = false;
      try {
        const u = new URL(req.url());
        const hostOk = web ? !isPrivateHost(u.hostname) : ALLOWED_HOST.test(u.hostname); // other sites: any PUBLIC host (CDNs, fonts...)
        ok = u.protocol === 'data:' || u.protocol === 'blob:' || (isFile && u.protocol === 'file:') || (u.protocol === 'https:' && hostOk);
      } catch { ok = false; }
      if (!ok || req.resourceType() === 'media') req.abort().catch(() => {}); else req.continue().catch(() => {});
    });

    await page.goto(o.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector(web ? 'body' : '#mw-content-text', { timeout: 15000 }).catch(() => { throw new SourceRecordError('Article content did not load', 'NO_CONTENT'); });
    await page.waitForNetworkIdle({ idleTime: 400, timeout: 6000 }).catch(() => {});

    const prep = await page.evaluate(pagePrepare, o.sentence, o.title || '', width, height, web, sub);
    if (!prep.ok) throw new SourceRecordError(`Could not place the passage on the page (${prep.reason})`, prep.reason);

    fs.mkdirSync(require('path').dirname(o.outPath), { recursive: true });
    encoder = startEncoder(o.outPath, fps, outFps, log);
    for (let i = 0; i < frames; i++) {
      await page.evaluate((p) => window.__vpFrame(p), i / (frames - 1)); // eslint-disable-line no-undef
      const buf = await page.screenshot({ type: 'jpeg', quality: 82, optimizeForSpeed: true });
      if (!encoder.proc.stdin.writable) break;
      await new Promise((resolve) => { if (!encoder.proc.stdin.write(buf)) encoder.proc.stdin.once('drain', resolve); else resolve(); });
    }
    encoder.proc.stdin.end();
    await encoder.done;
    if (!fs.existsSync(o.outPath) || fs.statSync(o.outPath).size === 0) throw new SourceRecordError('Encoded clip is empty', 'FFMPEG');
    log.info({ outPath: o.outPath, frames, lines: prep.lines, scale: Math.round(prep.scale * 100) / 100 }, 'Source clip recorded');
    return { path: o.outPath, duration: frames / fps };
  } catch (err) {
    try { if (encoder) encoder.proc.kill('SIGKILL'); } catch { /* ignore */ }
    try { fs.unlinkSync(o.outPath); } catch { /* ignore */ }
    throw err;
  } finally {
    clearTimeout(deadline);
    try { if (page) await page.close(); } catch { /* ignore */ }
    if (ownBrowser) { try { await browser.close(); } catch { /* ignore */ } }
  }
}

module.exports = { recordSourceClip, launchBrowser, profileParentDir, findChrome, startEncoder, SourceRecordError, WIKI_URL };
