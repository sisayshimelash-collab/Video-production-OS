'use strict';

const { tokenize, extractSceneTerms, scoreCandidate, rankCandidates, bestScore, isUninformative } = require('./relevance');

const scene = {
  index: 0,
  text: 'The Roman legions marched across the ancient world.',
  visualContract: { assetFallback: { searchKeywords: 'roman legions marching', searchKeywordsFallback: 'ancient soldiers' }, entityName: 'Roman Empire' },
};

describe('tokenize', () => {
  it('lowercases, stems, drops stopwords/numbers/short words and URL hosts', () => {
    expect(tokenize('The Legions were Marching, 1080p HD stock video!')).toEqual(['legion', 'march']);
    expect(tokenize('https://www.pexels.com/video/man-walking-on-beach-1234/')).toEqual(['man', 'walk', 'beach']);
  });
});

describe('extractSceneTerms', () => {
  it('weights entities above keywords above narration, capped', () => {
    const terms = extractSceneTerms(scene);
    const w = Object.fromEntries(terms.map((t) => [t.term, t.weight]));
    expect(w.roman).toBe(1.5); // entity beats keyword (1.0)
    expect(w.legion).toBe(1.0);
    expect(terms.length).toBeLessThanOrEqual(8);
  });
});

describe('scoreCandidate / rankCandidates', () => {
  const good = { provider: 'pexels', providerId: '1', alt: 'roman legion soldiers marching ancient' };
  const bad = { provider: 'pexels', providerId: '2', alt: 'woman drinking coffee in cafe' };
  const terms = extractSceneTerms(scene);

  it('scores matching descriptions higher', () => {
    expect(scoreCandidate(good, terms)).toBeGreaterThan(0.4);
    expect(scoreCandidate(bad, terms)).toBe(0);
  });

  it('ranks the relevant one first even when it came later', () => {
    const ranked = rankCandidates([bad, good], scene);
    expect(ranked[0]).toBe(good);
  });

  it('keeps provider order for near-ties', () => {
    const a = { provider: 'pexels', providerId: 'a', alt: 'roman legion' };
    const b = { provider: 'pixabay', providerId: 'b', alt: 'roman legion' };
    expect(rankCandidates([a, b], scene).map((c) => c.providerId)).toEqual(['a', 'b']);
  });

  it('treats alt that merely echoes the search query as uninformative (neutral), not perfect', () => {
    const echo = { provider: 'pexels', providerId: 'e', alt: 'roman legions marching' };
    expect(isUninformative(echo, scene)).toBe(true);
    // neutral 0.5 never outranks a genuinely strong match
    const strong = { provider: 'x', providerId: 's', alt: 'roman legion soldiers marching ancient empire' };
    expect(rankCandidates([echo, strong], scene)[0]).toBe(strong);
    // and does not lose to a clearly irrelevant one
    expect(rankCandidates([bad, echo], scene)[0]).toBe(echo);
  });

  it('bestScore is the max over candidates, 0 for none', () => {
    expect(bestScore([bad], scene)).toBe(0);
    expect(bestScore([bad, good], scene)).toBeGreaterThan(0.4);
    expect(bestScore([], scene)).toBe(0);
  });
});
