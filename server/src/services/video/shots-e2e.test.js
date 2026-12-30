'use strict';

/* Real FFmpeg, whole pipeline step: scene with shots + narration + captions -> one video in sync with the audio. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.VPOS_STORAGE_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-shots-e2e-'));
process.env.VPOS_TTS_PROVIDER = 'mock';

const { renderVideo } = require('./video.service');
const { planShots } = require('../shots/shot-planner');
// these tests assert picture length == narration length; the ending hold (VPOS_END_HOLD) is covered in grade.test.js
require('../../config').features.endHold = 0;

const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const dur = (f) => parseFloat(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout);

(hasFfmpeg ? describe : describe.skip)('fast-cut scene end to end', () => {
  const root = process.env.VPOS_STORAGE_PATH;
  const audio = path.join(root, 'a.mp3');
  const TEXT = 'The rocket stood on the pad. Engineers checked every valve twice, then waited. At dawn the countdown began, and the whole crowd went quiet.';
  let imgs;

  beforeAll(() => {
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=9', audio]);
    imgs = ['0xc0392b', '0x27ae60', '0x2980b9', '0xf39c12'].map((c, i) => {
      const p = path.join(root, `i${i}.jpg`);
      spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${c}:s=640x360`, '-frames:v', '1', p]);
      return p;
    });
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it('renders several shots per scene and stays exactly as long as the narration', async () => {
    const scene = { index: 0, text: TEXT, audioPath: audio, actualDuration: 9, captionsEnabled: true };
    const plan = planShots(scene, { shotSeconds: 2.5 });
    expect(plan.length).toBeGreaterThanOrEqual(3);
    scene.assets = [{ type: 'image', provider: 'x', providerId: '0', localPath: imgs[0] }];
    scene.shots = plan.map((p, k) => ({ ...p, assets: [{ type: 'image', provider: 'x', providerId: String(k), localPath: imgs[k % 4] }] }));

    const mode = { resolution: { width: 320, height: 180 }, fps: 15, rendering: { preset: 'ultrafast', crf: 35 } };
    const out = await renderVideo([scene], 'shots-e2e', log, null, mode, null);
    expect(Math.abs(dur(out) - 9)).toBeLessThan(0.25);
  }, 120000);
});
