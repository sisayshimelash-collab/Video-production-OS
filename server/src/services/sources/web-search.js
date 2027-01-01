'use strict';

/**
 * Web sources - finds news/explainer articles beyond Wikipedia and reads their text.
 *   search(query)         -> [{ title, url, host }]   Google first, DuckDuckGo (plain HTML) when Google blocks us
 *   getArticle(url)       -> { title, url, host, text } | null
 *
 * Both run in the shared headless Chrome (a normal browser session, one request per search, no hammering).
 * If Google shows a CAPTCHA / "unusual traffic" page we stop asking Google for the rest of the run.
 *
 * The parsers are pure (HTML string in, results out) so they can be tested without a network.
 * Anything unsafe is filtered: only https, never IPs / localhost / internal hosts, no social/video sites.
 */

const cheerio = require('cheerio');
const { newPrivatePage } = require('./private-page');

const BLOCKED_HOSTS = /(^|\.)(google\.[a-z.]+|youtube\.com|youtu\.be|facebook\.com|instagram\.com|twitter\.com|x\.com|tiktok\.com|pinterest\.[a-z.]+|linkedin\.com|reddit\.com|amazon\.[a-z.]+|ebay\.[a-z.]+|quora\.com|wikipedia\.org|duckduckgo\.com|bing\.com)$/i;
const MAX_TEXT_CHARS = 120000;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function isPrivateHost(host) {
  return !host || host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || /\.(local|internal|lan|home|corp)$/i.test(host) || !host.includes('.');
}

/** true when `url` is a public https page we are willing to open. */
function isUsableUrl(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  if (isPrivateHost(u.hostname) || BLOCKED_HOSTS.test(u.hostname)) return false;
  if (/\.(pdf|docx?|xlsx?|pptx?|zip|mp4|mp3|jpg|jpeg|png|gif)(\?|$)/i.test(u.pathname)) return false;
  return true;
}

function toResult(title, url) {
  if (!title || !isUsableUrl(url)) return null;
  const u = new URL(url);
  return { title: String(title).replace(/\s+/g, ' ').trim().slice(0, 160), url: u.toString(), host: u.hostname.replace(/^www\./, '') };
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((r) => { const k = r.host + new URL(r.url).pathname; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Google result page. Markup changes often, so rely on the one stable shape: <a href><h3>title</h3></a>. */
function parseGoogleResults(html) {
  const $ = cheerio.load(html);
  const out = [];
  $('a').each((_, a) => {
    const h3 = $(a).find('h3').first();
    if (!h3.length) return;
    let href = $(a).attr('href') || '';
    if (href.startsWith('/url?')) {
      try { href = new URL(`https://www.google.com${href}`).searchParams.get('q') || ''; } catch { href = ''; }
    }
    const r = toResult(h3.text(), href);
    if (r) out.push(r);
  });
  return dedupe(out);
}

/** DuckDuckGo "html" endpoint: <a class="result__a" href="//duckduckgo.com/l/?uddg=<encoded url>">. */
function parseDdgResults(html) {
  const $ = cheerio.load(html);
  const out = [];
  $('a.result__a').each((_, a) => {
    let href = $(a).attr('href') || '';
    if (href.startsWith('//')) href = `https:${href}`;
    try {
      const u = new URL(href);
      if (u.hostname.endsWith('duckduckgo.com')) href = u.searchParams.get('uddg') || '';
    } catch { href = ''; }
    const r = toResult($(a).text(), href);
    if (r) out.push(r);
  });
  return dedupe(out);
}

function looksBlocked(url, html) {
  return /google\.[a-z.]+\/sorry\//i.test(url) || /unusual traffic|detected unusual|not a robot/i.test(String(html).slice(0, 20000));
}

// ─── runs inside the page ─────────────────────────────────────────────────────
/* eslint-disable no-undef */
function pageExtract() {
  const root = document.querySelector('article') || document.querySelector('main, [role=main]') || document.body;
  const skip = 'nav, header, footer, aside, form, figure, figcaption, script, style, noscript, [class*=comment], [class*=related], [class*=newsletter], [class*=subscribe]';
  const parts = [];
  for (const el of root.querySelectorAll('p, li, blockquote, h2, h3')) {
    if (el.closest(skip)) continue;
    const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
    if (t.length >= 25) parts.push(t);
  }
  const og = document.querySelector('meta[property="og:title"]');
  return { title: (og && og.content) || document.title || '', text: parts.join('\n') };
}
/* eslint-enable no-undef */

function createWebSearch({ getBrowser, log }) {
  let googleBlocked = false;
  const textCache = new Map();

  async function withPage(fn, { blockHeavy = true } = {}) {
    const browser = await getBrowser();
    const page = await newPrivatePage(browser);
    try {
      await page.setUserAgent(UA);
      await page.setViewport({ width: 1280, height: 900 });
      await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const t = req.resourceType();
        let ok = true;
        try {
          const u = new URL(req.url());
          if (u.protocol === 'http:' || u.protocol === 'https:') { if (isPrivateHost(u.hostname)) ok = false; } else if (u.protocol !== 'data:') ok = false;
        } catch { ok = false; }
        if (!ok || (blockHeavy && (t === 'image' || t === 'media' || t === 'font'))) req.abort().catch(() => {}); else req.continue().catch(() => {});
      });
      return await fn(page);
    } finally {
      try { await page.close(); } catch { /* ignore */ }
    }
  }

  async function googleSearch(query) {
    return withPage(async (page) => {
      await page.goto(`https://www.google.com/search?q=${encodeURIComponent(query)}&hl=en&num=8`, { waitUntil: 'domcontentloaded', timeout: 20000 });
      if (/consent\.google\./.test(page.url())) {
        // EU consent wall: decline everything, then continue
        const clicked = await page.evaluate(() => {
          const b = [...document.querySelectorAll('button, input[type=submit]')].find((x) => /reject all|decline|accept all|i agree/i.test(x.innerText || x.value || ''));
          if (b) { b.click(); return true; }
          return false;
        });
        if (clicked) await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
      }
      const html = await page.content();
      if (looksBlocked(page.url(), html)) { googleBlocked = true; return []; }
      return parseGoogleResults(html);
    });
  }

  async function ddgSearch(query) {
    return withPage(async (page) => {
      await page.goto(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
      return parseDdgResults(await page.content());
    });
  }

  async function search(query) {
    const q = String(query || '').trim().slice(0, 140);
    if (!q) return [];
    let results = [];
    if (!googleBlocked) {
      try { results = await googleSearch(q); } catch (err) { log.warn({ err: err.message }, 'Google search failed'); }
      if (googleBlocked) log.warn('Google asked for a CAPTCHA - using DuckDuckGo for the rest of this run');
    }
    if (!results.length) {
      try { results = await ddgSearch(q); } catch (err) { log.warn({ err: err.message }, 'DuckDuckGo search failed'); }
    }
    return results.slice(0, 4);
  }

  async function getArticle(url) {
    if (!isUsableUrl(url)) return null;
    if (textCache.has(url)) return textCache.get(url);
    let out = null;
    try {
      out = await withPage(async (page) => {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 5000 }).catch(() => {});
        const r = await page.evaluate(pageExtract);
        if (!r.text || r.text.length < 300) return null;
        const finalUrl = page.url();
        if (!isUsableUrl(finalUrl)) return null; // a redirect to somewhere we would not open
        const host = new URL(finalUrl).hostname.replace(/^www\./, '');
        const title = String(r.title).replace(/\s*[|\u2013\u2014-]\s*[^|\u2013\u2014-]{2,40}$/, '').replace(/\s+/g, ' ').trim().slice(0, 140) || host;
        return { title, url: finalUrl, host, text: r.text.slice(0, MAX_TEXT_CHARS) };
      });
    } catch (err) {
      log.warn({ err: err.message, url }, 'Reading article failed');
    }
    textCache.set(url, out);
    return out;
  }

  return { search, getArticle };
}

module.exports = { createWebSearch, parseGoogleResults, parseDdgResults, isUsableUrl, isPrivateHost, looksBlocked };
