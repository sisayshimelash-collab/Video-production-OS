'use strict';

process.env.VPOS_TTS_PROVIDER = process.env.VPOS_TTS_PROVIDER || 'mock';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { generateThumbnail, pickThumbnailSource, layoutLines, fontSizeFor } = require('./thumbnail.service');

const log = { debug() {}, info() {}, warn() {}, error() {} };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-thumb-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const mk = (name, bytes = 'x') => { const p = path.join(dir, name); fs.writeFileSync(p, bytes); return p; };

describe('pickThumbnailSource', () => {
  const img = mk('a.jpg'); const img2 = mk('b.jpg'); const vid = mk('c.mp4');
  it('prefers an early real image; skips cards, weak scenes and missing files', () => {
    const scenes = [
      { assets: [{ type: 'primitive', localPath: null }] },
      { visualQA: { status: 'weak' }, assets: [{ type: 'image', localPath: img }] },
      { assets: [{ type: 'image', localPath: path.join(dir, 'missing.jpg') }] },
      { assets: [{ type: 'video', localPath: vid }] },
      { assets: [{ type: 'image', localPath: img2 }] },
    ];
    expect(pickThumbnailSource(scenes)).toMatchObject({ path: img2, kind: 'image' });
  });
  it('falls back to a video, then null', () => {
    expect(pickThumbnailSource([{ assets: [{ type: 'video', localPath: vid }] }])).toMatchObject({ kind: 'video' });
    expect(pickThumbnailSource([{ assets: [{ type: 'primitive' }] }, {}])).toBeNull();
    expect(pickThumbnailSource(undefined)).toBeNull();
  });
});

describe('layout', () => {
  it('uppercases, caps at 3 short lines, and shrinks font for long words', () => {
    expect(layoutLines('the fall of rome')).toEqual(['THE FALL OF', 'ROME']);
    expect(layoutLines('a b c d e f g h').length).toBeLessThanOrEqual(3);
    expect(layoutLines('')).toEqual([]);
    expect(fontSizeFor(['EXTRAORDINARILY'])).toBeLessThan(fontSizeFor(['WAR']));
  });
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
(hasFfmpeg ? describe : describe.skip)('generateThumbnail (real FFmpeg)', () => {
  const dims = (f) => {
    const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' });
    return r.stdout.trim();
  };
  const png = path.join(dir, 'real.png');
  beforeAll(() => spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x336699:s=900x900', '-frames:v', '1', png]));

  it('renders a 1280x720 JPEG from an image, text with hostile characters, no temp files left', async () => {
    const out = path.join(dir, 'out1.jpg');
    const r = await generateThumbnail({ scenes: [{ assets: [{ type: 'image', localPath: png }] }], text: `It's 100%: "bad" {x}`, presetId: 'finance', outPath: out, log });
    expect(r).toMatchObject({ path: out, usedImage: true });
    expect(dims(out)).toBe('1280,720');
    expect(fs.statSync(out).size).toBeLessThan(2 * 1024 * 1024);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.txt'))).toEqual([]);
  });
  it('falls back to the gradient with no source, and when the image is corrupt', async () => {
    const a = path.join(dir, 'out2.jpg');
    expect(await generateThumbnail({ scenes: [], text: 'Hello World', outPath: a, log })).toMatchObject({ usedImage: false });
    const bad = mk('bad.jpg', 'not an image');
    const b = path.join(dir, 'out3.jpg');
    expect(await generateThumbnail({ scenes: [{ assets: [{ type: 'image', localPath: bad }] }], text: 'Hello World', outPath: b, log })).toMatchObject({ usedImage: false });
    expect(dims(b)).toBe('1280,720');
  });
});
