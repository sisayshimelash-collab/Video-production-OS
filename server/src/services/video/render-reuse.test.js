'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.VPOS_STORAGE_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-reuse-'));
process.env.VPOS_TTS_PROVIDER = 'mock';
process.env.VPOS_ENABLE_CAPTIONS = 'false';

const config = require('../../config');
const { renderVideo } = require('./video.service');
// these tests assert picture length == narration length; the ending hold (VPOS_END_HOLD) is covered in grade.test.js
require('../../config').features.endHold = 0;

const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

(hasFfmpeg ? describe : describe.skip)('renderVideo clip reuse (real FFmpeg)', () => {
  const jobId = 'reuse-job';
  const audio = path.join(process.env.VPOS_STORAGE_PATH, 'a.mp3');
  const card = (headline) => ({ type: 'primitive', primitive: 'text_card', componentData: { headline, subline: 'sub', palette: {} }, localPath: null });
  const scene = (i, headline) => ({ index: i, text: `Scene ${i}`, audioPath: audio, actualDuration: 1.2, assets: [card(headline)] });
  const mode = { resolution: { width: 320, height: 180 }, fps: 15, rendering: { preset: 'ultrafast', crf: 35 } };
  const dur = (f) => parseFloat(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout);

  beforeAll(() => spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.2', audio]));
  afterAll(() => fs.rmSync(process.env.VPOS_STORAGE_PATH, { recursive: true, force: true }));

  it('keeps clips, then re-renders only the dirty scene and writes the requested output name', async () => {
    const first = await renderVideo([scene(0, 'ONE'), scene(1, 'TWO')], jobId, log, null, mode, null);
    expect(path.basename(first)).toBe('video.mp4');
    const clips = path.join(config.storage.jobs, jobId, 'clips');
    const c0 = path.join(clips, 'clip_0.mp4');
    const c1 = path.join(clips, 'clip_1.mp4');
    expect(fs.existsSync(c0) && fs.existsSync(c1)).toBe(true); // kept for fast swaps
    const m0 = fs.statSync(c0).mtimeMs;
    const m1 = fs.statSync(c1).mtimeMs;
    await new Promise((r) => setTimeout(r, 30));

    const second = await renderVideo([scene(0, 'ONE'), scene(1, 'SWAPPED')], jobId, log, null, mode, null, { onlyScenes: [1], outputName: 'next.mp4' });
    expect(path.basename(second)).toBe('next.mp4');
    expect(fs.statSync(c0).mtimeMs).toBe(m0);            // reused, untouched
    expect(fs.statSync(c1).mtimeMs).toBeGreaterThan(m1); // re-rendered
    expect(dur(second)).toBeGreaterThan(2.2);
    expect(dur(second)).toBeLessThan(2.7);
  }, 60000);

  it('re-renders a "reused" scene when its clip is missing', async () => {
    const clips = path.join(config.storage.jobs, jobId, 'clips');
    fs.rmSync(path.join(clips, 'clip_0.mp4'));
    await renderVideo([scene(0, 'ONE'), scene(1, 'SWAPPED')], jobId, log, null, mode, null, { onlyScenes: [1], outputName: 'again.mp4' });
    expect(fs.existsSync(path.join(clips, 'clip_0.mp4'))).toBe(true);
  }, 60000);
});
