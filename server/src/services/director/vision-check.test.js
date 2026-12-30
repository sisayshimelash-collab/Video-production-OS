'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseVisionResponse, buildVisionPrompt, visionReview, BATCH_SIZE } = require('./vision-check');

const log = { debug() {}, info() {}, warn() {}, error() {} };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-vc-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const mkScene = (i, over = {}) => ({
  index: i,
  presetId: 'history',
  text: `Narration for scene ${i} about Roman legions marching.`,
  visualContract: { assetFallback: { searchKeywords: 'roman legions marching' } },
  assets: [{ type: 'image', provider: 'pexels', providerId: `p${i}`, alt: 'roman legion', localPath: path.join(dir, `s${i}.jpg`) }],
  visualQA: { status: 'ok' },
  ...over,
});

// "model" that answers from a script: sequence of arrays of scores per call
function fakeModel(scores) {
  const calls = [];
  const fn = async (prompt, images) => {
    calls.push({ prompt, n: images.length });
    const next = scores.shift();
    if (next instanceof Error) throw next;
    if (typeof next === 'string') return next;
    return JSON.stringify(next.map((s, k) => ({ image: k + 1, score: s.score ?? s, reason: s.reason || 'r', betterQuery: s.q || 'roman soldiers marching' })));
  };
  fn.calls = calls;
  return fn;
}

const deps = (callModel) => ({
  callModel,
  fileUsable: () => true,
  extractFrame: async (_in, out) => { fs.writeFileSync(out, Buffer.from('jpegbytes')); return true; },
});

function ctx(over = {}) {
  const downloaded = [];
  return {
    apiKey: 'k', log, workDir: path.join(dir, `w${Math.random().toString(36).slice(2)}`),
    usedIds: new Set(), maxRepairs: 8,
    searchCandidates: async () => [{ type: 'image', provider: 'pexels', providerId: 'new1', url: 'u', alt: 'roman legion soldiers marching ancient' }],
    downloadCandidate: async (c, scene) => {
      const p = path.join(dir, `dl_${scene.index}_${c.providerId}.jpg`);
      fs.writeFileSync(p, 'x');
      downloaded.push(p);
      return p;
    },
    _downloaded: downloaded,
    ...over,
  };
}

describe('parseVisionResponse', () => {
  it('parses fenced JSON, clamps scores, tolerates missing rows', () => {
    const r = parseVisionResponse('```json\n[{"image":1,"score":12,"reason":"ok","betterQuery":"x y"},{"image":3,"score":-4}]\n```', 3);
    expect(r[0]).toEqual({ score: 10, reason: 'ok', betterQuery: 'x y' });
    expect(r[1]).toBeNull();
    expect(r[2].score).toBe(0);
  });
  it('rejects garbage and out-of-range image numbers', () => {
    expect(parseVisionResponse('sorry', 2)).toBeNull();
    expect(parseVisionResponse('[not json]', 2)).toBeNull();
    expect(parseVisionResponse('[{"image":9,"score":5}]', 2)).toEqual([null, null]);
    expect(parseVisionResponse(undefined, 1)).toBeNull();
  });
});

describe('buildVisionPrompt', () => {
  it('lists each image with its narration and intended visual', () => {
    const p = buildVisionPrompt([{ scene: mkScene(0) }, { scene: mkScene(1) }]);
    expect(p).toContain('IMAGE 1: narration = "Narration for scene 0');
    expect(p).toContain('IMAGE 2:');
    expect(p).toContain('intended visual = "roman legions marching"');
  });
});

describe('visionReview', () => {
  it('is disabled without an API key', async () => {
    const { vision, scenes } = await visionReview([mkScene(0)], ctx({ apiKey: '' }));
    expect(vision.enabled).toBe(false);
    expect(scenes[0].assets[0].providerId).toBe('p0');
  });

  it('keeps visuals that pass and records scores; one call for up to BATCH_SIZE scenes', async () => {
    const scenes = Array.from({ length: BATCH_SIZE }, (_, i) => mkScene(i));
    const model = fakeModel([scenes.map(() => 8)]);
    const { scenes: out, vision } = await visionReview(scenes, { ...ctx(), deps: deps(model) });
    expect(model.calls).toHaveLength(1);
    expect(model.calls[0].n).toBe(BATCH_SIZE);
    expect(vision).toMatchObject({ checked: BATCH_SIZE, passed: BATCH_SIZE, weak: 0, repaired: 0 });
    expect(out[0].visualQA.vision).toMatchObject({ score: 8, action: 'kept' });
  });

  it('batches beyond BATCH_SIZE into several calls', async () => {
    const scenes = Array.from({ length: BATCH_SIZE + 2 }, (_, i) => mkScene(i));
    const model = fakeModel([scenes.slice(0, BATCH_SIZE).map(() => 7), [7, 7]]);
    await visionReview(scenes, { ...ctx(), deps: deps(model) });
    expect(model.calls.map((c) => c.n)).toEqual([BATCH_SIZE, 2]);
  });

  it('replaces a weak visual when the candidate scores clearly better, and cleans up', async () => {
    const c = ctx();
    const model = fakeModel([[{ score: 2, q: 'roman soldiers marching' }], [9]]);
    const { scenes: out, vision } = await visionReview([mkScene(0)], { ...c, deps: deps(model) });
    expect(out[0].assets[0]).toMatchObject({ providerId: 'new1', repairedByVision: true, panEffect: true });
    expect(out[0].visualQA).toMatchObject({ status: 'ok', vision: { score: 9, action: 'replaced', previousScore: 2 } });
    expect(vision).toMatchObject({ repaired: 1, replacedWithCard: 0, repairedScenes: [0] });
    expect(c.usedIds.has('pexels:new1')).toBe(true);
  });

  it('keeps a mediocre original (3-5) when the replacement is not clearly better, and deletes the rejected download', async () => {
    const c = ctx();
    const model = fakeModel([[4], [5]]); // 5 < 4 + MIN_IMPROVEMENT
    const { scenes: out, vision } = await visionReview([mkScene(0)], { ...c, deps: deps(model) });
    expect(out[0].assets[0].providerId).toBe('p0');
    expect(out[0].visualQA.status).toBe('weak');
    expect(vision).toMatchObject({ repaired: 0, replacedWithCard: 0, weak: 1 });
    expect(c._downloaded.every((f) => !fs.existsSync(f))).toBe(true);
  });

  it('uses a title card when the visual is clearly wrong and nothing better is found', async () => {
    const c = ctx({ searchCandidates: async () => [] });
    const model = fakeModel([[{ score: 1, reason: 'unrelated cat photo' }]]);
    const { scenes: out, vision } = await visionReview([mkScene(0)], { ...c, deps: deps(model) });
    expect(out[0].assets[0]).toMatchObject({ primitive: 'text_card', fallbackReason: 'vision_rejected' });
    expect(out[0].visualQA).toMatchObject({ status: 'fallback_card', vision: { action: 'card' } });
    expect(vision).toMatchObject({ replacedWithCard: 1, cardScenes: [0] });
  });

  it('does not re-pick the same stock item or one already used elsewhere', async () => {
    const c = ctx({
      searchCandidates: async () => [
        { type: 'image', provider: 'pexels', providerId: 'p0', alt: 'roman legion' }, // current
        { type: 'image', provider: 'pexels', providerId: 'taken', alt: 'roman legion' }, // used by another scene
      ],
    });
    c.usedIds.add('pexels:taken');
    const model = fakeModel([[{ score: 5 }]]);
    const { vision } = await visionReview([mkScene(0)], { ...c, deps: deps(model) });
    expect(c._downloaded).toHaveLength(0);
    expect(vision.repaired).toBe(0);
  });

  it('caps repairs at maxRepairs, worst scenes first', async () => {
    const scenes = [mkScene(0), mkScene(1), mkScene(2)];
    const c = ctx({ maxRepairs: 1 });
    const model = fakeModel([[4, 1, 3], [9]]); // scene 1 is worst
    const { scenes: out, vision } = await visionReview(scenes, { ...c, deps: deps(model) });
    expect(vision.repairedScenes).toEqual([1]);
    expect(out[0].assets[0].providerId).toBe('p0');
    expect(out[2].assets[0].providerId).toBe('p2');
  });

  it('skips primitives, title cards, AI-generated and custom uploads', async () => {
    const scenes = [
      mkScene(0, { assets: [{ type: 'primitive', primitive: 'text_card' }] }),
      mkScene(1, { assets: [{ type: 'image', source: 'ai_generated', localPath: '/x' }] }),
      mkScene(2, { assets: [{ type: 'video', source: 'custom_upload', localPath: '/x' }] }),
    ];
    const model = fakeModel([]);
    const { vision } = await visionReview(scenes, { ...ctx(), deps: deps(model) });
    expect(model.calls).toHaveLength(0);
    expect(vision.checked).toBe(0);
  });

  it('never throws and keeps visuals when the model errors or returns junk', async () => {
    for (const bad of [new Error('429 RESOURCE_EXHAUSTED'), 'I cannot do that']) {
      const { scenes: out, vision } = await visionReview([mkScene(0)], { ...ctx(), deps: deps(fakeModel([bad])) });
      expect(out[0].assets[0].providerId).toBe('p0');
      expect(vision.errors).toBe(1);
      expect(vision.checked).toBe(0);
    }
  });

  it('removes its temporary frames', async () => {
    const c = ctx();
    await visionReview([mkScene(0)], { ...c, deps: deps(fakeModel([[8]])) });
    expect(fs.existsSync(c.workDir)).toBe(false);
  });
});
