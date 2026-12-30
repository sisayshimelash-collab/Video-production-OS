'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

let mockUser = 1;
jest.mock('../middleware/auth.middleware', () => ({
  requireAuth: (req, res, next) => {
    if (mockUser == null) return res.status(401).json({ error: 'No token provided' });
    req.userId = mockUser; next();
  },
}));
const mockJobs = { j1: { id: 'j1', userId: 1 }, j2: { id: 'j2', userId: 2 }, legacy: { id: 'legacy', userId: null } };
jest.mock('../../jobs/job.manager', () => ({ getJob: (id) => { if (!mockJobs[id]) throw new Error('nf'); return mockJobs[id]; } }));

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-storage-'));
jest.mock('../../config', () => ({ storage: { root: require('path').join(require('os').tmpdir(), 'vpos-storage-fixed') }, jwt: { secret: 'test-secret' } }));
const config = require('../../config');

const router = require('./storage.routes');
const { cleanRelPath, authorize, sign, validSignature } = router._test;

let server; let base;
const put = (rel, body = 'data') => { const f = path.join(config.storage.root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };

beforeAll(async () => {
  fs.rmSync(config.storage.root, { recursive: true, force: true });
  put('jobs/j1/assets/a.txt', 'one'); put('jobs/j2/assets/a.txt', 'two'); put('exports/j1/video.mp4', 'vid1'); put('exports/j2/video.mp4', 'vid2');
  put('jobs/legacy/assets/a.txt', 'old'); put('music/library/song.mp3', 'song'); put('cache/assets/secret.txt', 'cache'); put('batches/b.json', '{}');
  fs.writeFileSync(path.join(path.dirname(config.storage.root), 'outside-secret.txt'), 'nope');
  const app = express(); app.use(express.json()); app.use('/api/storage', router);
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api/storage`;
});
afterAll(() => new Promise((r) => server.close(() => { fs.rmSync(config.storage.root, { recursive: true, force: true }); fs.rmSync(path.join(path.dirname(config.storage.root), 'outside-secret.txt'), { force: true }); fs.rmSync(root, { recursive: true, force: true }); r(); })));
beforeEach(() => { mockUser = 1; });

const get = (p) => fetch(`${base}/${p}`);

describe('cleanRelPath', () => {
  it('accepts normal paths and strips the url prefix', () => {
    expect(cleanRelPath('/storage/music/library/a.mp3')).toBe('music/library/a.mp3');
    expect(cleanRelPath('/api/storage/jobs/j1/x.png')).toBe('jobs/j1/x.png');
  });
  it('rejects traversal, dotfiles, empty and null bytes', () => {
    for (const bad of ['../x', 'jobs/../x', 'jobs/j1/%2e%2e/x', 'jobs//x', '.env', 'jobs/.hidden/x', '', 'a\0b', '%zz']) expect(cleanRelPath(bad)).toBeNull();
  });
});

describe('GET /api/storage', () => {
  it('serves the owner their job files and export', async () => {
    expect(await (await get('jobs/j1/assets/a.txt')).text()).toBe('one');
    expect(await (await get('exports/j1/video.mp4')).text()).toBe('vid1');
  });
  it('401 without a token', async () => { mockUser = null; expect((await get('jobs/j1/assets/a.txt')).status).toBe(401); });
  it('404 for another user\'s job and export', async () => {
    expect((await get('jobs/j2/assets/a.txt')).status).toBe(404);
    expect((await get('exports/j2/video.mp4')).status).toBe(404);
  });
  it('404 for unknown jobs, caches, batches and anything outside the allowed folders', async () => {
    for (const p of ['jobs/nope/assets/a.txt', 'cache/assets/secret.txt', 'batches/b.json', 'jobs/j1', 'music']) expect((await get(p)).status).toBe(404);
  });
  it('blocks traversal, encoded or not', async () => {
    for (const p of ['jobs/j1/../../outside-secret.txt', 'jobs/j1/%2e%2e/%2e%2e/outside-secret.txt', '..%2foutside-secret.txt']) {
      const r = await get(p); expect(r.status).toBe(404); expect(await r.text()).not.toContain('nope');
    }
  });
  it('legacy ownerless jobs stay readable by signed-in users; the music library is shared', async () => {
    expect((await get('jobs/legacy/assets/a.txt')).status).toBe(200);
    expect(await (await get('music/library/song.mp3')).text()).toBe('song');
  });
});

describe('signed links', () => {
  const sig = (rel, exp) => sign(rel, exp);
  it('POST /sign returns a link that works without a token', async () => {
    const r = await fetch(`${base}/sign`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: '/storage/music/library/song.mp3' }) });
    const { url } = await r.json();
    mockUser = null;
    const f = await fetch(`http://127.0.0.1:${server.address().port}${url}`);
    expect(f.status).toBe(200); expect(await f.text()).toBe('song');
  });
  it('will not sign another user\'s file', async () => {
    const r = await fetch(`${base}/sign`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: 'jobs/j2/assets/a.txt' }) });
    expect(r.status).toBe(404);
  });
  it('rejects expired, tampered and wrong-path signatures', async () => {
    mockUser = null;
    const good = Date.now() + 60000; const expired = Date.now() - 1000;
    expect((await get(`music/library/song.mp3?exp=${expired}&sig=${sig('music/library/song.mp3', expired)}`)).status).toBe(401);
    expect((await get(`music/library/song.mp3?exp=${good}&sig=${'0'.repeat(64)}`)).status).toBe(401);
    expect((await get(`jobs/j2/assets/a.txt?exp=${good}&sig=${sig('music/library/song.mp3', good)}`)).status).toBe(401);
    expect(validSignature('music/library/song.mp3', good, sig('music/library/song.mp3', good))).toBe(true);
  });
});

describe('authorize', () => {
  it('denies short or unknown shapes', () => {
    const gj = (id) => ({ id, userId: 1 });
    expect(authorize('jobs/j1', 1, gj)).toBe(false);
    expect(authorize('other/x/y', 1, gj)).toBe(false);
    expect(authorize('music/library', 1, gj)).toBe(false);
  });
});
