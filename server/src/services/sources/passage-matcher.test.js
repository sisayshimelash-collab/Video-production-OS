'use strict';
const { findBestPassage, splitSentences } = require('./passage-matcher');

const ARTICLE = `Apollo 11 was the American spaceflight that first landed humans on the Moon. Commander Neil Armstrong and lunar module pilot Buzz Aldrin landed the Apollo Lunar Module Eagle on July 20, 1969, at 20:17 UTC.

== Background ==
In 1961, President John F. Kennedy challenged the nation to land a man on the Moon before the end of the decade.[12] The Apollo program cost about $25.4 billion, or roughly $257 billion in 2020 dollars.[3] Dr. Wernher von Braun led the team that designed the Saturn V rocket.

Short line.`;

describe('splitSentences', () => {
  it('drops headings, refs and fragments; keeps abbreviations intact', () => {
    const s = splitSentences(ARTICLE);
    expect(s.length).toBe(5);
    expect(s.some((x) => x.includes('Background'))).toBe(false);
    expect(s.some((x) => /\[12\]/.test(x))).toBe(false);
    expect(s.find((x) => x.startsWith('Dr. Wernher'))).toBeTruthy(); // not split after "Dr."
    expect(s.find((x) => x.includes('John F. Kennedy'))).toBeTruthy();
  });
});

describe('findBestPassage', () => {
  it('finds the sentence that backs a paraphrased claim', () => {
    const r = findBestPassage('Armstrong and Aldrin landed the lunar module Eagle on the Moon in July 1969.', ARTICLE);
    expect(r.sentence).toMatch(/^Commander Neil Armstrong/);
    expect(r.score).toBeGreaterThan(0.45);
  });

  it('uses numbers as evidence', () => {
    const r = findBestPassage('The Apollo program cost about 25.4 billion dollars.', ARTICLE);
    expect(r.sentence).toMatch(/\$25\.4 billion/);
  });

  it('returns null when the article does not say it', () => {
    expect(findBestPassage('Pizza was invented in Naples by hungry fishermen long ago.', ARTICLE)).toBeNull();
  });

  it('returns null for narration with too little content', () => {
    expect(findBestPassage('It was big.', ARTICLE)).toBeNull();
  });

  it('a wrong number lowers the score', () => {
    const right = findBestPassage('Kennedy challenged the nation in 1961 to land a man on the Moon.', ARTICLE);
    const wrong = findBestPassage('Kennedy challenged the nation in 1975 to land a man on the Moon.', ARTICLE, { threshold: 0 });
    expect(right.score).toBeGreaterThan(wrong.score);
  });
});
