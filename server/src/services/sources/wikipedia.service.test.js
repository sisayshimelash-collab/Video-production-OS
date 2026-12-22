'use strict';
const { createWikipediaService } = require('./wikipedia.service');

const log = { warn() {} };
function svc(handler) {
  const http = { get: jest.fn(async (url, opts) => ({ data: handler(opts.params) })) };
  return { w: createWikipediaService({ http, userAgent: 'TestAgent/1.0', log }), http };
}

describe('wikipedia service', () => {
  it('search returns title/pageid and sends the user agent', async () => {
    const { w, http } = svc(() => ({ query: { search: [{ title: 'Apollo 11', pageid: 1 }, { title: 'Moon landing', pageid: 2 }] } }));
    expect(await w.search('apollo 11 moon')).toEqual([{ title: 'Apollo 11', pageid: 1 }, { title: 'Moon landing', pageid: 2 }]);
    expect(http.get.mock.calls[0][1].headers['User-Agent']).toBe('TestAgent/1.0');
    expect(http.get.mock.calls[0][1].params.srsearch).toBe('apollo 11 moon');
  });

  it('search swallows network errors', async () => {
    const http = { get: jest.fn(async () => { throw new Error('down'); }) };
    const w = createWikipediaService({ http, userAgent: 'x', log });
    expect(await w.search('x')).toEqual([]);
  });

  it('getArticle returns text and url, null for missing pages', async () => {
    const { w } = svc((p) => (p.titles === 'Nope'
      ? { query: { pages: [{ title: 'Nope', missing: true }] } }
      : { query: { pages: [{ title: 'Apollo 11', pageid: 1, extract: 'Text here.', fullurl: 'https://en.wikipedia.org/wiki/Apollo_11' }] } }));
    expect(await w.getArticle('Apollo 11')).toEqual({ title: 'Apollo 11', pageid: 1, url: 'https://en.wikipedia.org/wiki/Apollo_11', text: 'Text here.' });
    expect(await w.getArticle('Nope')).toBeNull();
  });

  it('caches identical calls', async () => {
    const { w, http } = svc(() => ({ query: { search: [] } }));
    await w.search('same'); await w.search('same');
    expect(http.get).toHaveBeenCalledTimes(1);
  });
});
