'use strict';

const { detectQuotes, pickKeyPhrase, planCitedQuotes, buildCitedQuoteAsset, MAX_QUOTE_CHARS } = require('./quote-detector');
const { PALETTES } = require('../director/scene-director');

describe('detectQuotes — named attribution only', () => {
  it('after-quote: "…," said Name', () => {
    const [q] = detectQuotes('"That is one small step for man, one giant leap for mankind," said Neil Armstrong.');
    expect(q).toMatchObject({ speaker: 'Neil Armstrong', quote: 'That is one small step for man, one giant leap for mankind' });
  });
  it('after-quote: dash attribution', () => {
    const [q] = detectQuotes('\u201CSuccess is not final, failure is not fatal, it is the courage to continue that counts.\u201D \u2014 Winston Churchill');
    expect(q.speaker).toBe('Winston Churchill');
  });
  it('before-quote: According to Dr. Name, "…"', () => {
    const [q] = detectQuotes('According to Dr. Jane Goodall, "The greatest danger to our future is apathy about the world around us."');
    expect(q.speaker).toBe('Dr. Jane Goodall');
  });
  it('before-quote: Name told Audience: "…" and sentence starters are not part of the name', () => {
    expect(detectQuotes('Churchill told Parliament: "We shall fight on the beaches, we shall fight on the landing grounds."')[0].speaker).toBe('Churchill');
    expect(detectQuotes('Then Marie Curie wrote in a 1911 letter "Nothing in life is to be feared, it is only to be understood."')[0])
      .toMatchObject({ speaker: 'Marie Curie', year: '1911', context: '1911 letter' });
  });
  it('captures context and year when present', () => {
    const [q] = detectQuotes('"Ask not what your country can do for you, ask what you can do for your country," said John F. Kennedy in his 1961 inaugural address.');
    expect(q.year).toBe('1961');
    expect(q.context).toMatch(/inaugural address/);
  });

  describe('SAFETY: never fabricate or guess an attribution', () => {
    it.each([
      ['pronoun only', 'He said "this is a long enough quote without any named speaker at all" and left.'],
      ['no attribution at all', 'The sign read "this is a long enough quote with nobody credited anywhere".'],
      ['too short', 'The report said "short quote" and moved on.'],
      ['too few words', 'He wrote "supercalifragilisticexpialidocious_long_word_without_spaces" quickly.'],
      ['scare quotes', 'It was a so-called "miracle cure" according to the ads.'],
    ])('%s -> no card', (_n, text) => {
      expect(detectQuotes(text)).toEqual([]);
    });
    it('does not turn a pronoun into a person from earlier context', () => {
      expect(detectQuotes('Armstrong landed first. "That is one small step for man, one giant leap for mankind," he said.')).toEqual([]);
    });
  });

  it('keeps excerpts short: over-long quotes are cut to a usable first sentence or dropped', () => {
    const long = `${'Words and more words that go on. '.repeat(12)}`.trim();
    const res = detectQuotes(`"${long}" said Ada Lovelace.`);
    for (const q of res) expect(q.quote.length).toBeLessThanOrEqual(MAX_QUOTE_CHARS);
    const noSentence = detectQuotes(`"${'x'.repeat(300).replace(/x/g, 'word ')}" said Ada Lovelace.`);
    expect(noSentence).toEqual([]);
  });
});

describe('pickKeyPhrase', () => {
  it('picks a content-heavy phrase within one clause, never starting/ending on a stopword', () => {
    const p = pickKeyPhrase('The greatest danger to our future is apathy about the world around us.');
    expect(p).toBeTruthy();
    expect('The greatest danger to our future is apathy about the world around us.').toContain(p);
    expect(p.split(/\s+/).length).toBeGreaterThanOrEqual(2);
    expect(p.split(/\s+/).length).toBeLessThanOrEqual(4);
    expect(/^(the|to|our|is|about|us)\b/i.test(p)).toBe(false);
  });
  it('favours numbers and does not cross punctuation', () => {
    const p = pickKeyPhrase('We waited, and then 1969 changed everything for us.');
    expect(p).toMatch(/1969/);
    expect(p).not.toMatch(/,/);
  });
  it('returns null when there is nothing to pick', () => {
    expect(pickKeyPhrase('Hi there')).toBeNull();
  });
});

describe('planCitedQuotes', () => {
  const quoteScene = (n) => ({ text: `"Quote number ${n} is long enough to count as a quotation," said Person${String.fromCharCode(65 + n)} Smith.` });
  const plain = { text: 'Just narration here without any quote at all.' };

  it('caps the share of scenes and never uses adjacent scenes', () => {
    const scenes = Array.from({ length: 12 }, (_, i) => quoteScene(i)); // every scene has a quote
    const plan = planCitedQuotes(scenes); // 25% of 12 = 3
    expect(plan).toHaveLength(3);
    for (let i = 1; i < plan.length; i++) expect(plan[i].sceneIndex - plan[i - 1].sceneIndex).toBeGreaterThanOrEqual(2);
  });
  it('always allows at least one on short videos and skips scenes with data graphics', () => {
    expect(planCitedQuotes([plain, quoteScene(1)])).toHaveLength(1);
    const withStat = { ...quoteScene(0), visualContract: { visualPrimitive: 'stat_card' } };
    expect(planCitedQuotes([withStat, plain])).toHaveLength(0);
  });
  it('returns nothing without quotes', () => {
    expect(planCitedQuotes([plain, plain])).toEqual([]);
  });
});

describe('buildCitedQuoteAsset', () => {
  it('produces a cited_quote primitive with citation and the preset palette', () => {
    const q = detectQuotes('"The only thing we have to fear is fear itself," said Franklin Roosevelt.')[0];
    const a = buildCitedQuoteAsset({ presetId: 'history' }, q);
    expect(a).toMatchObject({ type: 'primitive', primitive: 'cited_quote', source: 'cited_quote', citation: { speaker: 'Franklin Roosevelt' } });
    expect(a.componentData.palette).toEqual(PALETTES.history);
  });
});
