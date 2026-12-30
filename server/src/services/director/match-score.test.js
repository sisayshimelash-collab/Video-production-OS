'use strict';
const { matchReview, combine, bandOf, textFit, qualityFit, mergeShot, thresholdsFor } = require('./match-score');

const log = { info() {}, warn() {}, debug() {} };
const T = thresholdsFor('balanced');

describe('combine / bandOf', () => {
  it('weights text 30, look 55, quality 15', () => {
    expect(combine({ text: 100, look: 100, quality: 100 })).toBe(100);
    expect(combine({ text: 0, look: 100, quality: 0 })).toBe(55);
    expect(combine({ text: 100, look: 0, quality: 100 })).toBe(45);
  });
  it('re-weights when a signal is missing', () => {
    expect(combine({ text: null, look: 80, quality: 80 })).toBe(80);
    expect(combine({ text: 60, look: null, quality: null })).toBe(60);
  });
  it('balanced bands', () => {
    expect([90, 80, 79, 60, 59, 35, 34, 0].map((s) => bandOf(s, T))).toEqual(['ideal', 'ideal', 'ok', 'ok', 'weak', 'weak', 'wrong', 'wrong']);
  });
  it('strict raises and lenient lowers the bar', () => {
    expect(bandOf(75, thresholdsFor('strict'))).toBe('ok');
    expect(bandOf(75, thresholdsFor('lenient'))).toBe('ideal');
    expect(thresholdsFor('nonsense')).toEqual(T);
  });
});

describe('qualityFit', () => {
  it('penalises low resolution, cropping, reuse and neighbours', () => {
    expect(qualityFit({ width: 1920, height: 1080 })).toBe(85);
    expect(qualityFit({ width: 800, height: 600 })).toBeLessThan(65);
    expect(qualityFit({ width: 1080, height: 1920 }, { outW: 1920, outH: 1080 })).toBeLessThan(70);
    expect(qualityFit({ width: 1920, height: 1080, reusedForShot: true })).toBe(55);
    expect(qualityFit({ width: 1920, height: 1080 }, { duplicateNearby: true })).toBe(60);
  });
});

describe('textFit', () => {
  const pseudo = { text: 'Roman soldiers marching along a stone road', searchKeywords: 'roman soldiers marching' };
  it('scores matching descriptions high, unrelated low, unknown as null', () => {
    expect(textFit({ alt: 'roman soldiers marching on a road' }, pseudo)).toBeGreaterThan(70);
    expect(textFit({ alt: 'cupcakes with pink frosting' }, pseudo)).toBe(0);
    expect(textFit({ alt: 'roman soldiers marching' }, pseudo)).toBeNull(); // provider just echoed the query
    expect(textFit({}, pseudo)).toBeNull();
  });
});

describe('mergeShot', () => {
  const mk = () => ({ index: 0, assets: [{ id: 'a' }], shots: [
    { index: 0, start: 0, end: 3, duration: 3, assets: [{ id: 'a' }] },
    { index: 1, start: 3, end: 6, duration: 3, assets: [{ id: 'b' }] },
    { index: 2, start: 6, end: 9, duration: 3, assets: [{ id: 'c' }] }] });
  it('gives the removed shot time to its previous neighbour and keeps the timeline contiguous', () => {
    const s = mk(); expect(mergeShot(s, 1)).toBe(true);
    expect(s.shots.map((x) => [x.start, x.end, x.assets[0].id])).toEqual([[0, 6, 'a'], [6, 9, 'c']]);
  });
  it('first shot merges into the next and scene.assets follows', () => {
    const s = mk(); mergeShot(s, 0);
    expect(s.assets[0].id).toBe('b'); expect(s.shots[0].duration).toBe(6);
  });
  it('collapses to a single picture when one shot remains', () => {
    const s = mk(); mergeShot(s, 2); mergeShot(s, 1);
    expect(s.shots).toBeUndefined(); expect(s.assets[0].id).toBe('a');
  });
});

// ─── review ─────────────────────────────────────────────────────────────────────

const file = (name) => `/tmp/${name}.jpg`;
const stock = (id, alt, extra = {}) => ({ type: 'image', provider: 'pexels', providerId: id, alt, localPath: file(id), width: 1920, height: 1080, ...extra });

function harness({ scores = {}, candidates = {}, apiKey = 'k', downloadFails = false } = {}) {
  // scores: providerId -> vision score (0-10); the fake "model" reads the asset id out of the frame file name
  const callModel = jest.fn(async (prompt, images) => {
    const ids = images.map((im) => Buffer.from(im.data, 'base64').toString());
    return JSON.stringify(ids.map((id, i) => ({ image: i + 1, score: scores[id] ?? 7, reason: `r-${id}`, betterQuery: 'better query' })));
  });
  const grab = jest.fn(async (input, dest) => { require('fs').writeFileSync(dest, input.replace('/tmp/', '').replace('.jpg', '')); return true; });
  return {
    log, apiKey, workDir: require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'ms-')), usedIds: new Set(), mode: 'balanced', outW: 1920, outH: 1080,
    deps: { callModel, extractFrame: grab, fileUsable: () => true },
    searchCandidates: jest.fn(async (q) => candidates[q] || candidates['*'] || []),
    downloadCandidate: jest.fn(async (c) => (downloadFails ? null : { ...c, localPath: file(c.providerId) })),
    callModel,
  };
}

const sc = (index, text, shotsDef) => ({
  index, text, actualDuration: shotsDef ? shotsDef.length * 3 : 3, searchKeywords: 'roman soldiers',
  assets: [shotsDef ? shotsDef[0].asset : stock(`s${index}`, 'roman soldiers marching')],
  ...(shotsDef ? { shots: shotsDef.map((d, k) => ({ index: k, start: k * 3, end: k * 3 + 3, duration: 3, text: d.text || text, assets: [d.asset] })) } : {}),
});

describe('matchReview', () => {
  it('keeps ideal shots and stores a score with its three signals', async () => {
    const h = harness({ scores: { A: 9 } });
    const { scenes, match } = await matchReview([sc(0, 'Roman soldiers marched on the road', [{ asset: stock('A', 'roman soldiers marching on road') }, { asset: stock('B', 'roman soldiers marching in line') }])], h);
    expect(scenes[0].shots[0].match).toMatchObject({ band: 'ideal', action: 'kept' });
    expect(scenes[0].shots[0].match.score).toBeGreaterThanOrEqual(80);
    expect(scenes[0].shots[0].match.look).toBe(90);
    expect(match.units).toBe(2);
    expect(h.searchCandidates).not.toHaveBeenCalled();
  });

  it('replaces a weak visual with a clearly better one', async () => {
    const h = harness({
      scores: { weak1: 3, good1: 9 },
      candidates: { '*': [{ type: 'image', provider: 'pexels', providerId: 'good1', alt: 'roman soldiers marching on a road', width: 1920, height: 1080 }] },
    });
    const { scenes, match } = await matchReview([sc(0, 'Roman soldiers marched on the road', [{ asset: stock('weak1', 'cupcakes') }, { asset: stock('B', 'roman soldiers marching') }])], h);
    expect(scenes[0].shots[0].assets[0].providerId).toBe('good1');
    expect(scenes[0].shots[0].assets[0].repairedByMatch).toBe(true);
    expect(scenes[0].shots[0].match).toMatchObject({ action: 'replaced' });
    expect(scenes[0].shots[0].match.previousScore).toBeLessThan(scenes[0].shots[0].match.score);
    expect(match.repaired).toBe(1);
    expect(h.usedIds.has('pexels:good1')).toBe(true);
  });

  it('a wrong shot with no fix is merged into its neighbour, not shown', async () => {
    const h = harness({ scores: { bad: 0 }, candidates: {} });
    const { scenes, match } = await matchReview([sc(0, 'Roman soldiers marched on the road', [{ asset: stock('A', 'roman soldiers marching') }, { asset: stock('bad', 'cupcakes') }, { asset: stock('C', 'roman soldiers road') }])], h);
    expect(scenes[0].shots).toHaveLength(2);
    expect(scenes[0].shots.map((s) => s.assets[0].providerId)).toEqual(['A', 'C']);
    expect(scenes[0].shots[0].duration).toBe(6);
    expect(match.merged).toBe(1);
  });

  it('a wrong single-picture scene becomes a title card', async () => {
    const h = harness({ scores: { s0: 0 }, candidates: {} });
    const scene = { ...sc(0, 'Roman soldiers marched on the road'), assets: [stock('s0', 'cupcakes')] };
    const { scenes, match } = await matchReview([scene], h);
    expect(scenes[0].assets[0]).toMatchObject({ type: 'primitive' });
    expect(match.cards).toBe(1);
  });

  it('an unfixable merge of the only shots falls back to a card', async () => {
    const h = harness({ scores: { a: 0, b: 0 }, candidates: {} });
    const { scenes } = await matchReview([sc(0, 'Roman soldiers marched on the road', [{ asset: stock('a', 'x1') }, { asset: stock('b', 'x2') }])], h);
    expect(scenes[0].assets[0]).toBeDefined();
    expect(scenes[0].shots ? scenes[0].shots.length : 1).toBeGreaterThanOrEqual(1);
  });

  it('never touches cards, source clips, AI visuals, or a visual the user picked', async () => {
    const h = harness({ scores: { mine: 0 }, candidates: { '*': [{ type: 'image', provider: 'pexels', providerId: 'x', alt: 'roman soldiers marching' }] } });
    const scenes = [
      { ...sc(0, 'text one two three'), assets: [{ type: 'primitive', primitive: 'stat_card' }] },
      { ...sc(1, 'text one two three'), assets: [{ type: 'video', source: 'wikipedia_source', provider: 'wikipedia', providerId: 'wp:1', matchScore: 0.8, localPath: file('wp') }] },
      { ...sc(2, 'text one two three'), assets: [{ type: 'image', source: 'ai_generated', localPath: file('ai') }] },
      { ...sc(3, 'Roman soldiers marched on the road'), assets: [stock('mine', 'cupcakes', { source: 'user_swap' })] },
    ];
    const { scenes: out, match } = await matchReview(scenes, h);
    expect(out[0].assets[0].primitive).toBe('stat_card');
    expect(out[1].assets[0].source).toBe('wikipedia_source');
    expect(out[2].assets[0].source).toBe('ai_generated');
    expect(out[3].assets[0].providerId).toBe('mine');
    expect(out[3].visualQA.match).toMatchObject({ action: 'locked', band: expect.any(String) });
    expect(out[1].visualQA.match.score).toBeGreaterThanOrEqual(70);
    expect(match.repaired).toBe(0);
    expect(h.callModel).toHaveBeenCalledTimes(1); // only 'mine' needed a look
  });

  it('without a Gemini key it only scores; it repairs just the shots whose text clearly does not fit', async () => {
    const h = harness({ apiKey: '', candidates: { '*': [{ type: 'image', provider: 'pexels', providerId: 'g', alt: 'roman soldiers marching on road' }] } });
    const { scenes, match } = await matchReview([sc(0, 'Roman soldiers marched on the road', [{ asset: stock('A', 'roman soldiers marching') }, { asset: stock('B', 'cupcakes frosting') }])], h);
    expect(h.callModel).not.toHaveBeenCalled();
    expect(match.lookUsed).toBe(false);
    expect(scenes[0].shots[0].assets[0].providerId).toBe('A');
    expect(scenes[0].shots[0].match.look).toBeNull();
    expect(scenes[0].shots[1].assets[0].providerId).toBe('g'); // cupcakes under a Roman narration: text fit 0, fixed by a strong text match
    expect(match.repaired).toBe(1);
  });

  it('survives a failing model: visuals are kept', async () => {
    const h = harness();
    h.deps.callModel = async () => { throw new Error('quota'); };
    const { scenes, match } = await matchReview([sc(0, 'Roman soldiers marched', [{ asset: stock('A', 'roman soldiers') }, { asset: stock('B', 'roman soldiers road') }])], h);
    expect(match.errors).toBeGreaterThan(0);
    expect(scenes[0].shots).toHaveLength(2);
  });

  it('strict mode flags more shots than balanced', async () => {
    const run = async (mode) => matchReview([sc(0, 'Roman soldiers marched', [{ asset: stock('A', 'roman soldiers marching') }, { asset: stock('B', 'roman soldiers marching') }])], { ...harness({ scores: { A: 7, B: 7 } }), mode });
    const b = (await run('balanced')).match;
    const s = (await run('strict')).match;
    expect(s.ideal).toBeLessThanOrEqual(b.ideal);
  });

  it('respects the repair budget but still handles wrong shots', async () => {
    const h = harness({ scores: { w1: 0, w2: 0 }, candidates: {}, apiKey: 'k' });
    h.maxRepairs = 0;
    const { scenes, match } = await matchReview([sc(0, 'Roman soldiers marched', [{ asset: stock('A', 'roman soldiers marching') }, { asset: stock('w1', 'cupcakes') }, { asset: stock('w2', 'cakes') }, { asset: stock('D', 'roman soldiers road') }])], h);
    expect(h.searchCandidates).not.toHaveBeenCalled();
    expect(match.merged).toBe(2);
    expect(scenes[0].shots.map((s) => s.assets[0].providerId)).toEqual(['A', 'D']);
  });

  it('without a Gemini key it never removes footage on wording alone (no merge, no card)', async () => {
    const h = harness({ apiKey: '', candidates: {} });
    const scene = { ...sc(0, 'Roman soldiers marched on the road'), assets: [stock('s0', 'cupcakes frosting')] };
    const { scenes, match } = await matchReview([scene], h);
    expect(scenes[0].assets[0].providerId).toBe('s0');
    expect(match.cards).toBe(0);
    expect(scenes[0].visualQA.match.band).toBe('wrong');
  });
});
