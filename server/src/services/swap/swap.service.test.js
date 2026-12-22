'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSwapService, CACHE_TTL_MS } = require('./swap.service');

const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

function setup(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-swap-'));
  const out = path.join(dir, 'video.mp4');
  fs.writeFileSync(out, 'old');
  const state = {
    job: {
      id: 'j1', status: 'COMPLETE', userId: 7, videoMode: 'documentary', outputPath: out, useWikimedia: true,
      scenes: [
        { index: 0, text: 'Romans marched.', assets: [{ type: 'image', provider: 'pexels', providerId: 'A', localPath: '/a.jpg' }], captionsEnabled: true },
        { index: 1, text: 'Caesar spoke.', assets: [{ type: 'image', provider: 'pexels', providerId: 'B', localPath: '/b.jpg' }] },
      ],
    },
  };
  let t = 0;
  const jobManager = {
    getJob: jest.fn(() => JSON.parse(JSON.stringify(state.job))),
    updateJob: jest.fn((id, u) => { state.job = { ...state.job, ...u }; return state.job; }),
  };
  const found = [
    { type: 'image', provider: 'pexels', providerId: 'C', url: 'https://x/c.jpg', alt: 'c' },
    { type: 'video', provider: 'pexels', providerId: 'D', url: 'https://x/d.mp4', alt: 'd', duration: 8 },
  ];
  const deps = {
    jobManager, logger: log, now: () => t,
    getModeConfig: () => ({ id: 'documentary' }),
    findAlternativeCandidates: jest.fn(async () => found),
    downloadCandidateAsset: jest.fn(async (scene, c) => ({ ...c, localPath: `/dl/${c.providerId}`, source: 'user_swap' })),
    renderVideo: jest.fn(async (scenes, jobId, _l, _p, _m, _mu, options) => {
      const p = path.join(dir, options.outputName); fs.writeFileSync(p, 'new'); return p;
    }),
    ...over,
  };
  return { svc: createSwapService(deps), deps, state, dir, out, tick: (ms) => { t += ms; } };
}
const settle = async (state, pred, ms = 1000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (pred(state.job)) return; await new Promise((r) => setTimeout(r, 5)); } throw new Error('timeout'); };

describe('listAlternatives', () => {
  it('excludes visuals already used anywhere in the video, hides internals, supports a typed query', async () => {
    const { svc, deps } = setup();
    const r = await svc.listAlternatives('j1', 0, { query: '  roman soldiers  ' });
    const arg = deps.findAlternativeCandidates.mock.calls[0];
    expect(arg[0].index).toBe(0);
    expect(arg[1].query).toBe('roman soldiers');
    expect([...arg[1].excludeKeys].sort()).toEqual(['pexels:A', 'pexels:B']);
    expect(r.candidates).toHaveLength(2);
    expect(r.candidates[0]).toMatchObject({ type: 'image', provider: 'pexels', previewUrl: 'https://x/c.jpg' });
    expect(r.candidates[0].id).toMatch(/^[0-9a-f]{12}$/);
    expect(JSON.stringify(r)).not.toMatch(/localPath/);
  });
  it('only works on finished videos and existing scenes', async () => {
    const { svc, state } = setup();
    await expect(svc.listAlternatives('j1', 99)).rejects.toThrow(/not found/i);
    state.job.status = 'RENDERING';
    await expect(svc.listAlternatives('j1', 0)).rejects.toThrow(/finished video/);
  });
});

describe('swapScene', () => {
  it('downloads the server-held candidate, re-renders ONLY that scene, replaces the video atomically', async () => {
    const { svc, deps, state, out, dir } = setup();
    const { candidates } = await svc.listAlternatives('j1', 0);
    const res = await svc.swapScene('j1', 0, { candidateId: candidates[0].id });
    expect(res.started).toBe(true);
    expect(state.job.swap.status).toBe('working');
    await settle(state, (j) => j.swap.status === 'done');

    expect(deps.downloadCandidateAsset.mock.calls[0][1].providerId).toBe('C');
    const opts = deps.renderVideo.mock.calls[0][6];
    expect(opts.onlyScenes).toEqual([0]);
    expect(state.job.scenes[0].assets[0]).toMatchObject({ providerId: 'C', source: 'user_swap' });
    expect(state.job.scenes[0].swapHistory).toEqual(['pexels:A']);
    expect(state.job.scenes[0].visualQA.status).toBe('user_swapped');
    expect(state.job.scenes[1].assets[0].providerId).toBe('B'); // untouched
    expect(state.job.videoRevision).toBe(1);
    expect(state.job.status).toBe('COMPLETE');
    expect(fs.readFileSync(out, 'utf8')).toBe('new');
    expect(fs.readdirSync(dir).filter((f) => f.startsWith('video.swap-'))).toEqual([]);
  });

  it('SECURITY: refuses ids the server did not issue (no client-supplied URLs are ever fetched)', async () => {
    const { svc, deps } = setup();
    await svc.listAlternatives('j1', 0);
    await expect(svc.swapScene('j1', 0, { candidateId: 'http://169.254.169.254/latest' })).rejects.toThrow(/expired/);
    await expect(svc.swapScene('j1', 0, {})).rejects.toThrow(/expired/);
    await expect(svc.swapScene('j1', 1, { candidateId: 'deadbeef0000' })).rejects.toThrow(/expired/); // other scene's cache
    expect(deps.downloadCandidateAsset).not.toHaveBeenCalled();
  });

  it('candidate ids expire after 15 minutes', async () => {
    const { svc, tick } = setup();
    const { candidates } = await svc.listAlternatives('j1', 0);
    tick(CACHE_TTL_MS + 1);
    await expect(svc.swapScene('j1', 0, { candidateId: candidates[0].id })).rejects.toThrow(/expired/);
  });

  it('card mode builds a headline card without any download', async () => {
    const { svc, deps, state } = setup();
    await svc.swapScene('j1', 1, { mode: 'card' });
    await settle(state, (j) => j.swap.status === 'done');
    expect(deps.downloadCandidateAsset).not.toHaveBeenCalled();
    expect(state.job.scenes[1].assets[0]).toMatchObject({ type: 'primitive', primitive: 'text_card' });
  });

  it('one swap at a time per video', async () => {
    let release;
    const { svc, state } = setup({ renderVideo: jest.fn(() => new Promise((r) => { release = r; })) });
    await svc.swapScene('j1', 0, { mode: 'card' });
    await expect(svc.swapScene('j1', 1, { mode: 'card' })).rejects.toMatchObject({ code: 'SWAP_BUSY' });
    const p = path.join(os.tmpdir(), `vpos-x-${Date.now()}.mp4`); fs.writeFileSync(p, 'x');
    release(p);
    await settle(state, (j) => j.swap.status !== 'working').catch(() => {});
    fs.rmSync(p, { force: true });
  });

  it('a failing render leaves the old video and scenes intact and reports the error', async () => {
    const { svc, state, out } = setup({ renderVideo: jest.fn(async () => { throw new Error('ffmpeg exploded'); }) });
    await svc.swapScene('j1', 0, { mode: 'card' });
    await settle(state, (j) => j.swap.status === 'failed');
    expect(state.job.swap.error).toMatch(/ffmpeg exploded/);
    expect(state.job.scenes[0].assets[0].providerId).toBe('A');
    expect(fs.readFileSync(out, 'utf8')).toBe('old');
    // and the lock is released: a retry is accepted
    await expect(svc.swapScene('j1', 0, { mode: 'card' })).resolves.toMatchObject({ started: true });
  });
});

describe('swapping one shot of a fast-cut scene', () => {
  function withShots() {
    const h = setup();
    h.state.job.scenes[0].shots = [
      { index: 0, start: 0, end: 3, duration: 3, assets: [h.state.job.scenes[0].assets[0]] },
      { index: 1, start: 3, end: 6, duration: 3, assets: [{ type: 'image', provider: 'pexels', providerId: 'S1', localPath: '/s1.jpg', shotQuery: 'roman forum' }] },
      { index: 2, start: 6, end: 9, duration: 3, assets: [{ type: 'image', provider: 'pexels', providerId: 'S2', localPath: '/s2.jpg' }] },
    ];
    return h;
  }

  it('searches with the shot idea and excludes every visual of every shot', async () => {
    const { svc, deps } = withShots();
    await svc.listAlternatives('j1', 0, { shot: 1 });
    const o = deps.findAlternativeCandidates.mock.calls[0][1];
    expect(o.query).toBe('roman forum');
    expect([...o.excludeKeys].sort()).toEqual(['pexels:A', 'pexels:B', 'pexels:S1', 'pexels:S2']);
  });

  it('replaces only that shot and keeps the others', async () => {
    const { svc, state } = withShots();
    const { candidates } = await svc.listAlternatives('j1', 0, { shot: 1 });
    await svc.swapScene('j1', 0, { candidateId: candidates[0].id, shot: 1 });
    await settle(state, (j) => j.swap.status === 'done');
    const shots = state.job.scenes[0].shots;
    expect(shots).toHaveLength(3);
    expect(shots[1].assets[0]).toMatchObject({ providerId: 'C', source: 'user_swap', shotQuery: 'roman forum' });
    expect(shots[0].assets[0].providerId).toBe('A');
    expect(shots[2].assets[0].providerId).toBe('S2');
    expect(state.job.swap.shot).toBe(1);
  });

  it('candidates for one shot cannot be used for another', async () => {
    const { svc } = withShots();
    const { candidates } = await svc.listAlternatives('j1', 0, { shot: 1 });
    await expect(svc.swapScene('j1', 0, { candidateId: candidates[0].id, shot: 2 })).rejects.toThrow(/expired/);
  });

  it('rejects a shot that does not exist', async () => {
    const { svc } = withShots();
    await expect(svc.listAlternatives('j1', 0, { shot: 9 })).rejects.toThrow(/Shot 9/);
  });

  it('a title card replaces the whole scene and drops its shots', async () => {
    const { svc, state } = withShots();
    await svc.swapScene('j1', 0, { mode: 'card', shot: 1 });
    await settle(state, (j) => j.swap.status === 'done');
    expect(state.job.scenes[0].shots).toBeUndefined();
    expect(state.job.scenes[0].assets[0].type).toBe('primitive');
  });
});
