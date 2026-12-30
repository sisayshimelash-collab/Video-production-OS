'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.VPOS_STORAGE_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-vd-'));
process.env.VPOS_TTS_PROVIDER = 'mock';

const { renderVideo } = require('./video.service');
const { getModeConfig } = require('../../config/modes.config');
const { buildTextCardAsset } = require('../director/scene-director');
// these tests assert picture length == narration length; the ending hold (VPOS_END_HOLD) is covered in grade.test.js
require('../../config').features.endHold = 0;

const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

(hasFfmpeg ? describe : describe.skip)('renderVideo with director fallback assets', () => {
  jest.setTimeout(120000);

  it('renders title-card and legacy black_screen scenes into one video with audio and captions', async () => {
    const dir = process.env.VPOS_STORAGE_PATH;
    const audio = (i, secs) => {
      const p = path.join(dir, `a${i}.mp3`);
      const r = spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', String(secs), p]);
      expect(r.status).toBe(0);
      return p;
    };

    const base = { presetId: 'history', visualContract: { assetFallback: { searchKeywords: 'roman legions marching' } } };
    const s0 = { ...base, index: 0, text: 'The Roman legions marched across the ancient world.', audioPath: audio(0, 3), actualDuration: 3 };
    s0.assets = [buildTextCardAsset(s0, 'test')];
    const s1 = { ...base, index: 1, text: 'Then everything changed forever.', audioPath: audio(1, 2), actualDuration: 2,
      assets: [{ type: 'primitive', primitive: 'black_screen' }] };

    const mode = { ...getModeConfig('documentary'), resolution: { width: 640, height: 360 }, rendering: { preset: 'ultrafast', crf: 32 } };
    const out = await renderVideo([s0, s1], 'job-vd', log, null, mode, null);

    expect(fs.existsSync(out)).toBe(true);
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', out], { encoding: 'utf8' });
    const j = JSON.parse(probe.stdout);
    expect(parseFloat(j.format.duration)).toBeGreaterThan(4.7);
    expect(parseFloat(j.format.duration)).toBeLessThan(5.5);
    expect(j.streams.map((s) => s.codec_type).sort()).toEqual(['audio', 'video']);
  });
});
