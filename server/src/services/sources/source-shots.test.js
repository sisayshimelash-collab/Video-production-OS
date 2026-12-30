'use strict';
const { addSourceShots, namedPhrases, pickCandidates, factualScore, webQuery } = require('./source-shots');

const log = { info() {}, warn() {}, debug() {} };
const ARTICLE = {
  title: 'Apollo 11', pageid: 11, url: 'https://en.wikipedia.org/wiki/Apollo_11',
  text: 'Commander Neil Armstrong and lunar module pilot Buzz Aldrin landed the Apollo Lunar Module Eagle on July 20, 1969, at 20:17 UTC. The mission was the fifth crewed flight of the program.',
};

const img = { type: 'image', provider: 'pexels', providerId: 'x', localPath: '/x.jpg' };
const mk = (i, text, extra = {}) => ({ index: i, text, actualDuration: 6, assets: [img], ...extra });
const FACT = 'Neil Armstrong and Buzz Aldrin landed the lunar module Eagle on the Moon in July 1969.';
const PLAIN = 'It was a very long and quiet day for everyone involved in the whole thing really.';

function ctx(over = {}) {
  return {
    log, outDir: '/tmp/out', share: 0.5, max: 8,
    wiki: { search: jest.fn(async () => [{ title: 'Apollo 11', pageid: 11 }]), getArticle: jest.fn(async () => ARTICLE) },
    record: jest.fn(async (o) => ({ path: o.outPath, duration: o.duration })),
    ...over,
  };
}

describe('namedPhrases: sentence openers are not names', () => {
  it('ignores a capitalised word that only starts a sentence, and AI-powered', () => {
    expect(namedPhrases('Imagine a student in a rural village. With AI-powered learning tools, that student can learn.')).toEqual([]);
    expect(namedPhrases('Questions about privacy are rising.')).toEqual([]);
  });
  it('still finds real names, including single-word ones mid-sentence', () => {
    expect(namedPhrases('Neil Armstrong walked on the Moon with Apollo 11.')).toEqual(expect.arrayContaining(['Neil Armstrong', 'Moon', 'Apollo 11']));
  });
});

describe('namedPhrases', () => {
  it('finds proper-noun phrases and skips sentence starters', () => {
    expect(namedPhrases('Then Neil Armstrong walked on the Moon near Apollo 11 in July.')).toEqual(expect.arrayContaining(['Neil Armstrong', 'Moon', 'Apollo 11']));
    expect(namedPhrases('The day was long. When it ended we slept.')).toEqual([]);
  });
});

describe('pickCandidates', () => {
  it('caps the share and prefers factual scenes', () => {
    const scenes = [mk(0, PLAIN), mk(1, FACT), mk(2, PLAIN), mk(3, PLAIN), mk(4, PLAIN), mk(5, PLAIN), mk(6, PLAIN), mk(7, PLAIN)];
    const { cap, order } = pickCandidates(scenes, { share: 0.12, max: 8 });
    expect(cap).toBe(1);
    expect(order).toEqual([1]);
  });
  it('factualScore rewards names and numbers', () => {
    expect(factualScore(mk(0, FACT))).toBeGreaterThan(factualScore(mk(0, PLAIN)));
  });
});

describe('addSourceShots', () => {
  it('records the matching passage and replaces the scene visual with a credited clip', async () => {
    const c = ctx();
    const { scenes, summary } = await addSourceShots([mk(0, PLAIN), mk(1, FACT)], c);
    expect(summary.recorded).toBe(1);
    const a = scenes[1].assets[0];
    expect(a).toMatchObject({ type: 'video', source: 'wikipedia_source', provider: 'wikipedia', title: 'Apollo 11', license: 'CC BY-SA 4.0' });
    expect(a.passage).toMatch(/^Commander Neil Armstrong/);
    expect(c.record.mock.calls[0][0]).toMatchObject({ url: ARTICLE.url, sentence: a.passage });
    expect(c.record.mock.calls[0][0].duration).toBeCloseTo(6.5, 3);
    expect(scenes[0].assets[0]).toBe(img);
  });

  it('skips when the article does not back the narration', async () => {
    const c = ctx({ wiki: { search: async () => [{ title: 'Pizza', pageid: 1 }], getArticle: async () => ({ ...ARTICLE, title: 'Pizza', text: 'Pizza is a dish of Italian origin consisting of a flat base of dough with toppings.' }) } });
    const { summary, scenes } = await addSourceShots([mk(0, FACT)], c);
    expect(summary.recorded).toBe(0);
    expect(c.record).not.toHaveBeenCalled();
    expect(scenes[0].assets[0]).toBe(img);
  });

  it('never picks neighbouring scenes', async () => {
    const c = ctx();
    const { scenes } = await addSourceShots([mk(0, FACT), mk(1, FACT), mk(2, PLAIN)], c);
    const rec = scenes.filter((s) => s.sourceShot).map((s) => s.index);
    expect(rec).toEqual([0]);
  });

  it('leaves cards and swapped/AI visuals alone', async () => {
    const card = mk(0, FACT, { assets: [{ type: 'primitive', primitive: 'stat_card' }] });
    const ai = mk(2, FACT, { assets: [{ ...img, source: 'ai_generated' }] });
    const { summary } = await addSourceShots([card, mk(1, PLAIN), ai], ctx());
    expect(summary.recorded).toBe(0);
  });

  it('survives recorder failures and stops cleanly without a browser', async () => {
    const boom = ctx({ record: jest.fn(async () => { throw new Error('crash'); }) });
    const r1 = await addSourceShots([mk(0, FACT)], boom);
    expect(r1.summary.recorded).toBe(0);
    const noChrome = ctx({ record: jest.fn(async () => { throw Object.assign(new Error('x'), { code: 'NO_BROWSER' }); }) });
    const r2 = await addSourceShots([mk(0, FACT), mk(2, FACT), mk(4, FACT)], noChrome);
    expect(noChrome.record).toHaveBeenCalledTimes(1);
    expect(r2.summary.recorded).toBe(0);
  });

  it('for a scene cut into shots, replaces only the shot whose narration matches', async () => {
    const shots = [
      { index: 0, duration: 3, text: 'A long and quiet day for everyone involved in the whole thing.', assets: [img] },
      { index: 1, duration: 3, text: FACT, assets: [img] },
    ];
    const scene = mk(0, `${shots[0].text} ${FACT}`, { shots });
    const c = ctx();
    const { scenes } = await addSourceShots([scene], c);
    expect(scenes[0].shots[1].assets[0].source).toBe('wikipedia_source');
    expect(scenes[0].shots[0].assets[0]).toBe(img);
    expect(scenes[0].assets[0]).toBe(img);
    expect(c.record.mock.calls[0][0].duration).toBeCloseTo(3.5, 3);
    expect(scenes[0].sourceShot.shot).toBe(1);
  });

  describe('web fallback (Google / DuckDuckGo articles)', () => {
    const WEB = { title: 'How Apollo 11 landed', url: 'https://www.space.com/apollo-11', host: 'space.com',
      text: 'Neil Armstrong and Buzz Aldrin landed the lunar module Eagle on the Moon in July 1969, while Michael Collins orbited above.' };
    const noWiki = { search: jest.fn(async () => []), getArticle: jest.fn(async () => null) };

    it('is tried only when Wikipedia has nothing, and records a web_source clip', async () => {
      const web = { search: jest.fn(async () => [{ title: WEB.title, url: WEB.url, host: WEB.host }]), getArticle: jest.fn(async () => WEB) };
      const c = ctx({ wiki: noWiki, web, webDelayMs: 0 });
      const { scenes, summary } = await addSourceShots([mk(0, FACT)], c);
      const a = scenes[0].assets[0];
      expect(a).toMatchObject({ source: 'web_source', provider: 'web', host: 'space.com', sourceUrl: WEB.url });
      expect(a.license).toBeUndefined();
      expect(c.record.mock.calls[0][0]).toMatchObject({ web: true, sub: 'space.com', url: WEB.url });
      expect(summary.web).toBe(1);
      expect(scenes[0].sourceShot.kind).toBe('web');
    });

    it('does not search the web when Wikipedia already backs the claim', async () => {
      const web = { search: jest.fn(async () => []), getArticle: jest.fn() };
      await addSourceShots([mk(0, FACT)], ctx({ web, webDelayMs: 0 }));
      expect(web.search).not.toHaveBeenCalled();
    });

    it('skips pages that do not back the narration, and survives a dead search', async () => {
      const other = { ...WEB, text: 'A completely different article about gardening tools and how to sharpen shears properly every spring.' };
      const web = { search: async () => [{ url: WEB.url }], getArticle: async () => other };
      expect((await addSourceShots([mk(0, FACT)], ctx({ wiki: noWiki, web, webDelayMs: 0 }))).summary.recorded).toBe(0);
      const dead = { search: async () => { throw new Error('captcha'); }, getArticle: jest.fn() };
      expect((await addSourceShots([mk(0, FACT)], ctx({ wiki: noWiki, web: dead, webDelayMs: 0 }))).summary.recorded).toBe(0);
    });
  });
});

describe('webQuery', () => {
  it('combines the names with the most distinctive words', () => {
    const q = webQuery(mk(0, FACT));
    expect(q).toMatch(/Neil Armstrong/);
    expect(q).toMatch(/Eagle|lunar|landed/);
  });
});
