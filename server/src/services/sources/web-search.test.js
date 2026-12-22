'use strict';
const { parseGoogleResults, parseDdgResults, isUsableUrl, looksBlocked } = require('./web-search');

describe('isUsableUrl', () => {
  it('accepts public https articles only', () => {
    expect(isUsableUrl('https://www.bbc.com/news/science-123')).toBe(true);
    expect(isUsableUrl('http://www.bbc.com/news')).toBe(false);
    for (const bad of ['https://localhost/x', 'https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://intranet/x', 'https://printer.local/x', 'https://[::1]/x',
      'https://www.youtube.com/watch?v=1', 'https://en.wikipedia.org/wiki/X', 'https://www.google.com/x', 'https://site.com/file.pdf', 'file:///etc/passwd', 'javascript:alert(1)']) {
      expect(isUsableUrl(bad)).toBe(false);
    }
  });
});

describe('parseGoogleResults', () => {
  const HTML = `<div id="search">
    <div class="g"><a href="https://www.nasa.gov/mission/apollo-11"><h3>Apollo 11 Mission Overview</h3></a></div>
    <div class="g"><a href="/url?q=https%3A%2F%2Fwww.history.com%2Ftopics%2Fapollo-11&sa=U"><h3>Apollo 11 - HISTORY</h3></a></div>
    <div class="g"><a href="https://www.youtube.com/watch?v=abc"><h3>Video</h3></a></div>
    <div class="g"><a href="https://en.wikipedia.org/wiki/Apollo_11"><h3>Wikipedia</h3></a></div>
    <div class="g"><a href="https://www.nasa.gov/mission/apollo-11"><h3>Duplicate</h3></a></div>
    <a href="/preferences">Settings</a>
  </div>`;
  it('extracts usable results, unwraps /url?q=, drops video/wiki/duplicates', () => {
    const r = parseGoogleResults(HTML);
    expect(r.map((x) => x.host)).toEqual(['nasa.gov', 'history.com']);
    expect(r[1].url).toBe('https://www.history.com/topics/apollo-11');
    expect(r[0].title).toBe('Apollo 11 Mission Overview');
  });
});

describe('parseDdgResults', () => {
  it('decodes the uddg redirect target', () => {
    const html = `<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.space.com%2Fapollo-11&rut=abc">Apollo 11 landing</a></div>
      <div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=http%3A%2F%2Finsecure.com%2Fx">Insecure</a></div>`;
    expect(parseDdgResults(html)).toEqual([{ title: 'Apollo 11 landing', url: 'https://www.space.com/apollo-11', host: 'space.com' }]);
  });
});

describe('looksBlocked', () => {
  it('detects the CAPTCHA page', () => {
    expect(looksBlocked('https://www.google.com/sorry/index?continue=x', '')).toBe(true);
    expect(looksBlocked('https://www.google.com/search?q=x', '<p>Our systems have detected unusual traffic from your computer network.</p>')).toBe(true);
    expect(looksBlocked('https://www.google.com/search?q=x', '<div>results</div>')).toBe(false);
  });
});
