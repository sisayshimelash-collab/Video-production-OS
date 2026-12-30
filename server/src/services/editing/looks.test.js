'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const config = require('../../config');
const { LOOK_IDS, resolveLook, lookFilter, STYLE_LOOKS } = require('./looks');
const { STYLES } = require('./edit-style');
const { applyLook, measureLuma } = require('../video/grade');
const { fxFilter, camFilter, CAM_MOVES, planShotEffects } = require('./shot-effects');

const log = { info() {}, warn() {}, error() {}, debug() {} };

describe('resolveLook', () => {
  it('is stable per seed and comes from the style list', () => {
    const a = resolveLook(STYLES.documentary, 'abc');
    expect(a).toBe(resolveLook(STYLES.documentary, 'abc'));
    expect(STYLE_LOOKS.documentary).toContain(a);
  });
  it('differs between scripts sometimes', () => {
    const seen = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((s) => resolveLook(STYLES.cinematic, s)));
    expect(seen.size).toBeGreaterThan(1);
  });
  it('honours an explicit look and none', () => {
    expect(resolveLook(STYLES.documentary, 's', 'vhs')).toBe('vhs');
    expect(resolveLook(STYLES.documentary, 's', 'none')).toBe('');
    expect(resolveLook(STYLES.documentary, 's', 'nonsense')).not.toBe('nonsense');
  });
  it('every style look exists', () => {
    for (const list of Object.values(STYLE_LOOKS)) for (const id of list) expect(LOOK_IDS).toContain(id);
  });
});

describe('camera moves', () => {
  const shots = (n) => Array.from({ length: n }, () => ({ duration: 2.5, assets: [{ type: 'video', source: 'pexels', localPath: '/x' }], text: 'plain words' }));

  it('every move yields filters that scale/crop to the output size', () => {
    for (const m of CAM_MOVES) {
      const f = camFilter({ cam: m, camAmp: 0.06, camDur: 3 }, 1920, 1080).join(',');
      expect(f).toMatch(/crop=/);
    }
  });
  it('plans moves on video shots, never together with a punch-in, never on stills', () => {
    const scenes = Array.from({ length: 30 }, (_, i) => ({ index: i, text: `scene ${i} text`, shots: shots(4) }));
    scenes[0].shots = scenes[0].shots.map((s) => ({ ...s, assets: [{ type: 'image', source: 'pexels' }] }));
    const sum = planShotEffects(scenes, STYLES.cinematic);
    expect(sum.cam).toBeGreaterThan(5);
    for (const sc of scenes) for (const s of sc.shots) {
      if (s.fx.cam) expect(s.fx.punch).toBeUndefined();
    }
    expect(scenes[0].shots.every((s) => !s.fx.cam)).toBe(true);
  });
  it('can be switched off', () => {
    config.features.camMoves = false;
    try {
      const scenes = [{ index: 0, text: 'x', shots: shots(6) }];
      expect(planShotEffects(scenes, STYLES.cinematic).cam).toBe(0);
    } finally { config.features.camMoves = true; }
  });
  it('fxFilter includes the move', () => {
    expect(fxFilter({ cam: 'push', camAmp: 0.06, camDur: 3 }, 1280, 720)).toMatch(/eval=frame/);
  });
});

describe('real FFmpeg', () => {
  jest.setTimeout(240000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'looks-'));
  const src = path.join(dir, 'src.mp4');
  beforeAll(() => {
    execFileSync(config.ffmpeg.path, ['-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=2', '-pix_fmt', 'yuv420p', src], { stdio: 'ignore' });
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it.each(LOOK_IDS)('look %s renders, keeps size and length', async (id) => {
    const out = path.join(dir, `${id}.mp4`);
    fs.copyFileSync(src, out);
    const ok = await applyLook(out, lookFilter(id, 640, 360), log, { duration: 2 });
    expect(ok).toBe(true);
    const probe = execFileSync(config.ffmpeg.path.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-show_entries', 'stream=width,height,duration', '-of', 'csv=p=0', out]).toString().trim();
    expect(probe).toMatch(/^640,360,/);
    expect(Math.abs(parseFloat(probe.split(',')[2]) - 2)).toBeLessThan(0.15);
  });

  it.each(CAM_MOVES)('cam %s renders at full size with no black corners', async (m) => {
    const out = path.join(dir, `cam-${m}.mp4`);
    const vf = [...camFilter({ cam: m, camAmp: 0.09, camDur: 2 }, 640, 360), 'setsar=1'].join(',');
    execFileSync(config.ffmpeg.path, ['-y', '-i', src, '-vf', vf, '-t', '2', '-pix_fmt', 'yuv420p', out], { stdio: 'ignore' });
    const probe = execFileSync(config.ffmpeg.path.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-show_entries', 'stream=width,height,nb_frames', '-of', 'csv=p=0', out]).toString().trim();
    expect(probe).toMatch(/^640,360,/);
    // corner pixel of the last frame must not be black (testsrc2 corners are never pure black)
    const luma = await measureLuma(out, 1.9);
    expect(luma).toBeGreaterThan(20);
  });
});
