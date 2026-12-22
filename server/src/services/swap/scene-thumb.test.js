'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.VPOS_STORAGE_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-thumbs-'));
process.env.VPOS_TTS_PROVIDER = 'mock';
const { getSceneThumbnail } = require('./scene-thumb');

const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
afterAll(() => fs.rmSync(process.env.VPOS_STORAGE_PATH, { recursive: true, force: true }));

(hasFfmpeg ? describe : describe.skip)('getSceneThumbnail', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-thsrc-'));
  const img = path.join(dir, 'a.png');
  const vid = path.join(dir, 'v.mp4');
  beforeAll(() => {
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720', '-frames:v', '1', img]);
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=1', '-pix_fmt', 'yuv420p', vid]);
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const size = (f) => spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim();

  it('makes a 480px preview for images and videos, cached by file + mtime', async () => {
    const a = await getSceneThumbnail('j1', { index: 2, assets: [{ type: 'image', localPath: img }] }, log);
    expect(size(a)).toBe('480,270');
    const again = await getSceneThumbnail('j1', { index: 2, assets: [{ type: 'image', localPath: img }] }, log);
    expect(again).toBe(a);
    const v = await getSceneThumbnail('j1', { index: 3, assets: [{ type: 'video', localPath: vid }] }, log);
    expect(size(v)).toBe('480,270');
  });

  it('a swapped (changed) file gets a fresh thumbnail and the stale one is removed', async () => {
    const a = await getSceneThumbnail('j2', { index: 0, assets: [{ type: 'image', localPath: img }] }, log);
    const img2 = path.join(dir, 'b.png');
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=640x480', '-frames:v', '1', img2]);
    const b = await getSceneThumbnail('j2', { index: 0, assets: [{ type: 'image', localPath: img2 }] }, log);
    expect(b).not.toBe(a);
    expect(fs.existsSync(a)).toBe(false);
  });

  it('returns null for generated cards, missing files and empty scenes', async () => {
    expect(await getSceneThumbnail('j3', { index: 0, assets: [{ type: 'primitive', primitive: 'text_card' }] }, log)).toBeNull();
    expect(await getSceneThumbnail('j3', { index: 0, assets: [{ type: 'image', localPath: '/nope.jpg' }] }, log)).toBeNull();
    expect(await getSceneThumbnail('j3', { index: 0 }, log)).toBeNull();
  });
});
