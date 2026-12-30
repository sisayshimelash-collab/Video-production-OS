'use strict';

/**
 * Wikipedia client (public MediaWiki API, no key, free).
 *   search(query)        -> [{ title, pageid }]
 *   getArticle(title)    -> { title, pageid, url, text } | null     (plain text, redirects followed)
 * `http` is injectable (axios-like: get(url, { params, headers, timeout }) -> { data }).
 * Wikipedia text is CC BY-SA 4.0: callers must credit it (the renderer shows it on screen and
 * the credits list carries the URL).
 */

const API = 'https://en.wikipedia.org/w/api.php';
const MAX_TEXT_CHARS = 120000;

function createWikipediaService({ http, userAgent, log }) {
  const headers = { 'User-Agent': userAgent, 'Api-User-Agent': userAgent };
  const cache = new Map();

  async function call(params) {
    const key = JSON.stringify(params);
    if (cache.has(key)) return cache.get(key);
    const { data } = await http.get(API, { params: { format: 'json', formatversion: 2, ...params }, headers, timeout: 12000 });
    cache.set(key, data);
    return data;
  }

  async function search(query, limit = 3) {
    const q = String(query || '').trim().slice(0, 120);
    if (!q) return [];
    try {
      const data = await call({ action: 'query', list: 'search', srsearch: q, srlimit: limit, srprop: '' });
      return ((data.query && data.query.search) || []).map((r) => ({ title: r.title, pageid: r.pageid }));
    } catch (err) {
      if (log) log.warn({ err: err.message, query: q }, 'Wikipedia search failed');
      return [];
    }
  }

  async function getArticle(title) {
    try {
      const data = await call({
        action: 'query', prop: 'extracts|info', explaintext: 1, exsectionformat: 'plain',
        inprop: 'url', redirects: 1, titles: title,
      });
      const page = data.query && data.query.pages && data.query.pages[0];
      if (!page || page.missing || !page.extract) return null;
      return { title: page.title, pageid: page.pageid, url: page.fullurl, text: String(page.extract).slice(0, MAX_TEXT_CHARS) };
    } catch (err) {
      if (log) log.warn({ err: err.message, title }, 'Wikipedia article fetch failed');
      return null;
    }
  }

  return { search, getArticle };
}

module.exports = { createWikipediaService };
