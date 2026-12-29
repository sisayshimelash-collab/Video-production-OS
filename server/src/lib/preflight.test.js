'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkFfmpeg, checkChrome, checkStorage, checkVoice, runPreflight } = require('./preflight');

const cfg = (over = {}) => ({
  ffmpeg: { path: 'ffmpeg' },
  features: { motion3d: true, sourceShots: true },
  storage: { root: '/x', jobs: '/x/j', exports: '/x/e', cache: { assets: '/x/a', tts: '/x/t' } },
  tts: { provider: 'fish-audio', fishAudio: { apiKey: 'k' }, edgeTts: { pythonPath: 'python3' } },
  ...over,
});

describe('preflight', () => {
  it('ffmpeg: missing binary, missing encoders, all present', async () => {
    expect((await checkFfmpeg(cfg(), async () => ({ err: new Error('ENOENT'), out: '' })))[0]).toMatchObject({ ok: false, name: 'ffmpeg' });
    const r = (await checkFfmpeg(cfg(), async () => ({ err: null, out: ' V..... libx264 ' })))[0];
    expect(r.ok).toBe(false); expect(r.message).toContain('libvpx-vp9');
    expect((await checkFfmpeg(cfg(), async () => ({ err: null, out: 'libx264 libvpx-vp9' })))[0].ok).toBe(true);
  });

  it('chrome: missing is an error when cards are on, a warning when they are off', () => {
    expect(checkChrome(cfg(), () => null)[0]).toMatchObject({ ok: false, level: 'error' });
    expect(checkChrome(cfg({ features: { motion3d: false, sourceShots: false } }), () => null)[0]).toMatchObject({ ok: false, level: 'warn' });
    expect(checkChrome(cfg(), () => '/usr/bin/chrome')[0].ok).toBe(true);
  });

  it('storage: writable folder passes, unwritable fails', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-'));
    const good = { root: d, jobs: path.join(d, 'j'), exports: path.join(d, 'e'), cache: { assets: path.join(d, 'a'), tts: path.join(d, 't') } };
    expect(checkStorage(cfg({ storage: good }))[0].ok).toBe(true);
    const f = path.join(d, 'file'); fs.writeFileSync(f, '');
    const bad = { ...good, jobs: path.join(f, 'sub') };
    expect(checkStorage(cfg({ storage: bad }))[0].ok).toBe(false);
    fs.rmSync(d, { recursive: true, force: true });
  });

  it('voice: mock warns, fish needs a key, edge needs the python package', async () => {
    expect((await checkVoice(cfg({ tts: { provider: 'mock' } })))[0]).toMatchObject({ ok: false, level: 'warn' });
    expect((await checkVoice(cfg({ tts: { provider: 'fish-audio', fishAudio: { apiKey: '' } } })))[0]).toMatchObject({ ok: false, level: 'error' });
    const edge = cfg({ tts: { provider: 'edge-tts', edgeTts: { pythonPath: 'py' } } });
    expect((await checkVoice(edge, async () => ({ err: new Error('x'), out: '' })))[0].ok).toBe(false);
    expect((await checkVoice(edge, async () => ({ err: null, out: '' })))[0].ok).toBe(true);
  });

  it('runPreflight aggregates and separates errors from warnings', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-'));
    const storage = { root: d, jobs: path.join(d, 'j'), exports: path.join(d, 'e'), cache: { assets: path.join(d, 'a'), tts: path.join(d, 't') } };
    const out = await runPreflight(cfg({ storage, tts: { provider: 'mock' } }), { exec: async () => ({ err: null, out: 'libx264 libvpx-vp9' }), findChrome: () => null });
    expect(out.ok).toBe(false);
    expect(out.errors.map((e) => e.name)).toEqual(['chrome']);
    expect(out.warnings.map((e) => e.name)).toEqual(['voice']);
    fs.rmSync(d, { recursive: true, force: true });
  });
});
