'use strict';

const { buildCredits, buildSourceLedger, formatCredits } = require('./credits');

const quoteScene = (i, quote, speaker, context = null, year = null) => ({
  index: i, assets: [{ type: 'primitive', primitive: 'cited_quote', componentData: { quote, speaker, context, year } }],
});

describe('credits', () => {
  it('lists quotations with speaker/context and Wikimedia attributions, ready for a description', () => {
    const scenes = [quoteScene(1, 'We shall never surrender.', 'Winston Churchill', 'House of Commons', '1940'), { index: 2, assets: [{ type: 'image' }] }];
    const attribution = [{ sceneIndex: 2, assetProvider: 'wikimedia', author: 'Jane Doe', licenseType: 'CC BY-SA 4.0',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg', attributionText: 'Jane Doe / Wikimedia Commons (CC BY-SA 4.0)' }];
    const { ledger, text } = buildCredits(scenes, attribution);
    expect(ledger.quotes).toHaveLength(1);
    expect(ledger.images).toHaveLength(1);
    expect(text).toContain('Quotations (excerpts shown for commentary):');
    expect(text).toContain('\u201CWe shall never surrender.\u201D \u2014 Winston Churchill (House of Commons, 1940)');
    expect(text).toContain('Images:');
    expect(text).toContain('Jane Doe / Wikimedia Commons (CC BY-SA 4.0) \u2014 https://commons.wikimedia.org/wiki/File:X.jpg');
  });

  it('does not repeat the year when the context already contains it, and shortens long quotes', () => {
    const long = 'word '.repeat(60).trim();
    const { text } = buildCredits([quoteScene(0, long, 'A. Person', '1969 broadcast', '1969')]);
    expect(text).toContain('(1969 broadcast)');
    expect(text).not.toContain('1969 broadcast, 1969');
    expect(text.split('\n')[1].length).toBeLessThan(200);
  });

  it('is empty when there is nothing to credit and de-duplicates identical image credits', () => {
    expect(buildCredits([{ index: 0, assets: [{ type: 'image' }] }], []).text).toBe('');
    const a = { sceneIndex: 0, assetProvider: 'wikimedia', attributionText: 'Same / Wikimedia Commons (CC0)' };
    const text = formatCredits(buildSourceLedger([], [a, { ...a, sceneIndex: 3 }]));
    expect(text.match(/Same \/ Wikimedia/g)).toHaveLength(1);
  });

  it('credits Wikipedia articles shown as source shots, once each, including ones inside shots', () => {
    const wp = (title, url) => ({ type: 'video', source: 'wikipedia_source', title, sourceUrl: url, license: 'CC BY-SA 4.0' });
    const scenes = [
      { index: 0, assets: [wp('Apollo 11', 'https://en.wikipedia.org/wiki/Apollo_11')] },
      { index: 1, assets: [{ type: 'image' }], shots: [{ assets: [{ type: 'image' }] }, { assets: [wp('Apollo 11', 'https://en.wikipedia.org/wiki/Apollo_11')] }, { assets: [wp('Saturn V', 'https://en.wikipedia.org/wiki/Saturn_V')] }] },
    ];
    const { ledger, text } = buildCredits(scenes);
    expect(ledger.sources.map((x) => x.title)).toEqual(['Apollo 11', 'Saturn V']);
    expect(text).toContain('Sources shown on screen (Wikipedia, text under CC BY-SA 4.0):');
    expect(text).toContain('\u2022 Saturn V \u2014 https://en.wikipedia.org/wiki/Saturn_V');
  });

  it('credits web articles shown as source shots in their own list', () => {
    const scenes = [{ index: 0, assets: [{ type: 'video', source: 'web_source', title: 'How Apollo 11 landed', sourceUrl: 'https://www.space.com/apollo-11', host: 'space.com' }] }];
    const { text, ledger } = buildCredits(scenes);
    expect(ledger.sources[0]).toMatchObject({ kind: 'web', title: 'How Apollo 11 landed' });
    expect(text).toContain('Other sources shown on screen (short excerpts, for commentary):');
    expect(text).toContain('\u2022 How Apollo 11 landed \u2014 https://www.space.com/apollo-11');
    expect(text).not.toContain('CC BY-SA');
  });
});
