'use strict';

const { buildTextCardAsset, keyPhrase, genericQueriesFor, reviewScenes, PALETTES } = require('./scene-director');

const log = { debug() {}, info() {}, warn() {}, error() {} };
const mk = (over = {}) => ({
  index: 0, presetId: 'history',
  text: 'The Roman legions marched across the ancient world. They never stopped.',
  visualContract: { assetFallback: { searchKeywords: 'roman legions marching' } },
  ...over,
});

describe('text card (guaranteed fallback)', () => {
  it('builds a primitive text_card with a key phrase, subline and the preset palette', () => {
    const a = buildTextCardAsset(mk(), 'x');
    expect(a).toMatchObject({ type: 'primitive', primitive: 'text_card', fallbackReason: 'x', localPath: null });
    expect(a.componentData.headline).toBe('Roman Legions Marching');
    expect(a.componentData.subline).toContain('Roman legions marched');
    expect(a.componentData.palette).toEqual(PALETTES.history);
  });
  it('prefers the entity name and falls back to the first sentence', () => {
    expect(keyPhrase(mk({ visualContract: { entityName: 'Julius Caesar' } }))).toBe('Julius Caesar');
    // no entity/keywords: first sentence, capped at 48 chars and cut on a word boundary
    const phrase = keyPhrase(mk({ visualContract: undefined }));
    expect(phrase.length).toBeLessThanOrEqual(48);
    expect(phrase.endsWith('…')).toBe(true);
    expect('The Roman legions marched across the ancient world.').toContain(phrase.slice(0, -1));
    // a short sentence is kept whole
    expect(keyPhrase({ index: 0, text: 'Rome fell. Then what?' })).toBe('Rome fell.');
  });
  it('drops a subline that just repeats the headline', () => {
    const a = buildTextCardAsset({ index: 1, text: 'Big news.', visualContract: undefined });
    expect(a.componentData.subline).toBe('');
  });
  it('unknown preset uses the general palette', () => {
    expect(buildTextCardAsset(mk({ presetId: 'nope' })).componentData.palette).toEqual(PALETTES.general);
  });
});

describe('genericQueriesFor', () => {
  it('starts with relaxations of THIS scene, then themed generics, no duplicates', () => {
    const q = genericQueriesFor(mk());
    expect(q[0]).toMatch(/roman/);
    expect(q).toContain('old map parchment'); // history theme
    expect(new Set(q).size).toBe(q.length);
    expect(q.join(' ')).not.toMatch(/ocean|forest|mountain/); // no unrelated stock
  });
  it('can omit themed generics', () => {
    expect(genericQueriesFor(mk(), { includeThemed: false })).not.toContain('old map parchment');
  });
});

describe('reviewScenes', () => {
  const file = (ok) => ({ fileUsable: () => ok });
  const stock = (i, alt, id = String(i)) => mk({
    index: i,
    assets: [{ type: 'image', provider: 'pexels', providerId: id, alt, localPath: `/a${i}.jpg` }],
  });

  it('classifies ok / weak / graphic / fallback card and summarises', () => {
    const scenes = [
      stock(0, 'roman legion soldiers marching ancient'),
      stock(1, 'woman drinking coffee in cafe'),
      mk({ index: 2, assets: [{ type: 'primitive', primitive: 'stat_card' }] }),
      mk({ index: 3, assets: [buildTextCardAsset(mk({ index: 3 }), 'no_candidates')] }),
    ];
    const { scenes: out, summary } = reviewScenes(scenes, log, file(true));
    expect(out.map((s) => s.visualQA.status)).toEqual(['ok', 'weak', 'graphic', 'fallback_card']);
    expect(summary).toMatchObject({ total: 4, ok: 1, weak: 1, graphic: 1, fallbackCards: 1, weakScenes: [1], fallbackScenes: [3] });
    expect(out[0].visualQA.relevance).toBeGreaterThan(0.4);
  });

  it('repairs missing files, missing assets and black screens with a title card', () => {
    const scenes = [
      stock(0, 'roman legion'),
      mk({ index: 1, assets: [] }),
      mk({ index: 2, assets: [{ type: 'primitive', primitive: 'black_screen' }] }),
    ];
    const { scenes: out, summary } = reviewScenes(scenes, log, file(false));
    expect(out.every((s) => s.assets[0].primitive === 'text_card')).toBe(true);
    expect(out.map((s) => s.visualQA.status)).toEqual(['repaired', 'repaired', 'repaired']);
    expect(summary.repaired).toBe(3);
    expect(summary.fallbackShare).toBe(1);
  });

  it('flags the same stock item reused within 4 scenes, but not deliberate continuity reuse', () => {
    const a = stock(0, 'roman legion', 'same');
    const b = stock(1, 'roman legion', 'same');
    const c = { ...stock(2, 'roman legion', 'same') };
    c.assets[0].visualContinuity = { reused: true };
    const { scenes: out, summary } = reviewScenes([a, b, c], log, file(true));
    expect(out[1].visualQA.duplicateOfScene).toBe(0);
    expect(out[2].visualQA.duplicateOfScene).toBeUndefined();
    expect(summary.duplicates).toBe(1);
  });

  it('marks echo-only descriptions as unscored instead of guessing', () => {
    const s = stock(0, 'roman legions marching');
    const { scenes: out } = reviewScenes([s], log, file(true));
    expect(out[0].visualQA.status).toBe('unscored');
  });
});

describe('on-screen headlines come from the narration, never from a picture description', () => {
  const { keyPhrase, isGrounded, narrationPhrase } = require('./scene-director');
  const scene = {
    text: 'Welcome to the age of Artificial Intelligence.', keywords: ['welcome', 'artificial', 'intelligence'],
    visualContract: { assetFallback: { searchKeywords: 'artificial intelligence data flow abstract graphics' } },
  };
  it('a stock-search description is not grounded; the narration\'s own words are', () => {
    expect(isGrounded('artificial intelligence text and digital graphics', scene.text)).toBe(false);
    expect(isGrounded('Artificial Intelligence', scene.text)).toBe(true);
    expect(isGrounded('privacy shield symbol', 'Questions about privacy are rising.')).toBe(false);
  });
  it('keyPhrase falls back to a capitalised name in the narration', () => {
    expect(narrationPhrase(scene)).toBe('Artificial Intelligence');
    expect(keyPhrase(scene)).toBe('Artificial Intelligence');
  });
  it('never puts descriptor words on a card even when the keywords are all the scene has', () => {
    const s = { text: 'Questions about privacy and misinformation are growing.', keywords: ['questions', 'privacy', 'misinformation'], searchKeywords: 'privacy padlock digital shield symbol' };
    expect(keyPhrase(s)).not.toMatch(/symbol|digital|graphics|abstract|padlock/i);
  });
});
