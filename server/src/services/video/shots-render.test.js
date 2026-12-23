'use strict';

/* Real FFmpeg: a scene with several shots renders as ONE clip of exactly the scene duration. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const describeIf = hasFfmpeg ? describe : describe.skip;

process.env.VPOS_TTS_PROVIDER = 'mock';
const { renderShotsClip } = require('./video.service');

const log = { info() {}, warn() {}, debug() {}, error() {}, child() { return this; } };
const dur = (f) => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());

describeIf('renderShotsClip', () => {
  let dir;
  const imgs = [];
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
    ['0xff0000', '0x00ff00', '0x0000ff'].forEach((c, i) => {
      const p = path.join(dir, `i${i}.jpg`);
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${c}:s=640x360`, '-frames:v', '1', p]);
      imgs.push(p);
    });
    const v = path.join(dir, 'v.mp4');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=6', '-pix_fmt', 'yuv420p', v]);
    imgs.push(v);
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const mk = (durs) => ({
    index: 0,
    shots: durs.map((d, k) => ({
      index: k, duration: d,
      assets: [k === 3 ? { type: 'video', localPath: imgs[3], duration: 6 } : { type: 'image', localPath: imgs[k % 3] }],
    })),
  });

  it('crossfades shots into a clip of exactly the planned duration', async () => {
    const out = path.join(dir, 'fade.mp4');
    await renderShotsClip(mk([3, 2.5, 3.2, 2.8]), out, log, 640, 360, 30, null);
    expect(dur(out)).toBeCloseTo(11.5, 0);
    expect(Math.abs(dur(out) - 11.5)).toBeLessThan(0.15);
    expect(fs.readdirSync(dir).filter((f) => f.includes('_shot'))).toHaveLength(0); // temp segments cleaned up
  }, 120000);

  it('hard-cuts when a shot is too short to fade', async () => {
    const out = path.join(dir, 'cut.mp4');
    await renderShotsClip(mk([3, 0.6, 2]), out, log, 640, 360, 30, null);
    expect(Math.abs(dur(out) - 5.6)).toBeLessThan(0.15);
  }, 120000);

  it('executes a planned edit (varied transitions + punch/shake/flash + vignette) at the exact duration', async () => {
    const sc = mk([1.2, 0.9, 2.5, 1.0, 2.2]);
    const trs = [
      { name: 'fade', dur: 0.04 }, { name: 'zoomin', dur: 0.28 }, { name: 'smoothleft', dur: 0.22 }, { name: 'fadewhite', dur: 0.28 },
    ];
    sc.shots.forEach((s, k) => { if (k < 4) s.transitionOut = trs[k]; });
    sc.shots[0].fx = { punch: 0.1 };
    sc.shots[1].fx = { shake: 1 };
    sc.shots[2].fx = { flash: 0.35, punch: 0.06 };
    sc.editPost = 'vignette=PI/5';
    const out = path.join(dir, 'planned.mp4');
    await renderShotsClip(sc, out, log, 640, 360, 30, null);
    expect(Math.abs(dur(out) - 7.8)).toBeLessThan(0.15);
    const fx = require('../editing/shot-effects');
    for (const f of [{ punch: 0.1 }, { shake: 1 }, { flash: 0.35 }]) expect(fx.fxFilter(f, 640, 360)).toContain('setsar=1');
  }, 180000);

  it('survives a shot whose picture file is missing by reusing a neighbour (no black scene)', async () => {
    const sc = mk([2.5, 2.5, 2.5]);
    sc.shots[1].assets[0].localPath = path.join(dir, 'gone.jpg');
    const out = path.join(dir, 'missing.mp4');
    await renderShotsClip(sc, out, log, 640, 360, 30, null);
    expect(Math.abs(dur(out) - 7.5)).toBeLessThan(0.15);
  }, 120000);

  it('portrait output from a landscape video has ONE video stream at the output size', async () => {
    const out = path.join(dir, 'portrait.mp4');
    const sc = { index: 0, shots: [{ index: 0, duration: 2.5, assets: [{ type: 'video', localPath: imgs[3], duration: 6 }] }, { index: 1, duration: 2.5, assets: [{ type: 'video', localPath: imgs[3], duration: 6, reusedForShot: true }] }] };
    await renderShotsClip(sc, out, log, 360, 640, 30, null);
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'json', out]).toString());
    expect(info.streams).toEqual([{ width: 360, height: 640 }]);
  }, 120000);
});
