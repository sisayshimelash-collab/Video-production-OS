'use strict';
const { addShotVisuals, shotQueries, isSplittable } = require('./shot-visuals');

const log = { info: () => {}, warn: () => {}, debug: () => {}, error: () => {} };
const TEXT = 'The rocket stood on the pad. Engineers checked every valve twice, then waited. At dawn the countdown began, and the crowd went quiet.';

function scene(over = {}) {
  return {
    index: 0, text: TEXT, actualDuration: 12,
    searchKeywords: 'rocket launch pad, engineers control room, crowd watching',
    visualContract: { assetFallback: { searchKeywords: 'rocket launch pad, engineers control room, crowd watching', searchKeywordsFallback: 'space center, countdown clock' } },
    assets: [{ type: 'video', provider: 'pexels', providerId: 'base', localPath: '/tmp/base.mp4' }],
    ...over,
  };
}

function ctx(extra = {}) {
  let n = 0;
  return {
    shotSeconds: 3,
    usedIds: new Set(['pexels:base']),
    log,
    search: jest.fn(async (q) => [1, 2, 3].map((i) => ({ type: 'image', provider: 'pexels', providerId: `${q}-${i}`, alt: q, url: 'x' }))),
    rank: (c) => c,
    download: jest.fn(async (c, s, k) => ({ ...c, localPath: `/tmp/s${s.index}_${k}_${n++}.jpg` })),
    ...extra,
  };
}

describe('shotQueries', () => {
  it('splits primary then fallback keywords without duplicates', () => {
    expect(shotQueries(scene())).toEqual(['rocket launch pad', 'engineers control room', 'crowd watching', 'space center', 'countdown clock']);
  });
});

describe('isSplittable', () => {
  it('only splits real photos/clips', () => {
    expect(isSplittable(scene())).toBe(true);
    expect(isSplittable(scene({ assets: [{ type: 'primitive', primitive: 'stat_card' }] }))).toBe(false);
    expect(isSplittable(scene({ assets: [{ type: 'image', localPath: '/x.jpg', source: 'ai_generated' }] }))).toBe(false);
    expect(isSplittable(scene({ assets: [] }))).toBe(false);
  });
});

describe('addShotVisuals', () => {
  it('gives each shot its own, never-repeated visual', async () => {
    const c = ctx();
    const { scenes, summary } = await addShotVisuals([scene()], c);
    const shots = scenes[0].shots;
    expect(shots.length).toBeGreaterThanOrEqual(3);
    expect(shots[0].assets[0].providerId).toBe('base');
    const paths = shots.map((s) => s.assets[0].localPath);
    expect(new Set(paths).size).toBe(paths.length);
    expect(summary.newVisuals).toBe(shots.length - 1);
    // each new shot used the next idea from the scene's keywords
    expect(c.search.mock.calls.map((x) => x[0]).slice(0, 3)).toEqual(['rocket launch pad', 'engineers control room', 'crowd watching']);
  });

  it('does not reuse a visual already used elsewhere in the video', async () => {
    const c = ctx({ usedIds: new Set(['pexels:base', 'pexels:rocket launch pad-1', 'pexels:rocket launch pad-2']) });
    const { scenes } = await addShotVisuals([scene()], c);
    expect(scenes[0].shots[1].assets[0].providerId).toBe('rocket launch pad-3');
  });

  it('falls back to reusing an earlier visual when nothing is found', async () => {
    const c = ctx({ search: jest.fn(async () => []) });
    const { scenes, summary } = await addShotVisuals([scene()], c);
    expect(scenes[0].shots.length).toBeGreaterThanOrEqual(3);
    expect(summary.newVisuals).toBe(0);
    expect(scenes[0].shots.slice(1).every((s) => s.assets[0].reusedForShot)).toBe(true);
  });

  it('survives a failing search or download', async () => {
    const c = ctx({ search: jest.fn(async () => { throw new Error('network'); }) });
    const { scenes } = await addShotVisuals([scene()], c);
    expect(scenes[0].shots.every((s) => s.assets.length === 1)).toBe(true);
  });

  it('leaves cards and short scenes alone', async () => {
    const card = scene({ index: 1, assets: [{ type: 'primitive', primitive: 'stat_card' }] });
    const short = scene({ index: 2, actualDuration: 2.5 });
    const { scenes } = await addShotVisuals([card, short], ctx());
    expect(scenes[0].shots).toBeUndefined();
    expect(scenes[1].shots).toBeUndefined();
  });

  it('reports total shots', async () => {
    const { summary } = await addShotVisuals([scene(), scene({ index: 1, assets: [{ type: 'primitive' }] })], ctx());
    expect(summary.totalShots).toBeGreaterThan(2);
  });
});
