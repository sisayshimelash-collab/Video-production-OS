'use strict';

/* Real FFmpeg: a scene with several shots renders as ONE clip of exactly the scene duration. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const describeIf = hasFfmpeg ? describe : describe.skip;

process.env.VPOS_TTS_PROVIDER = 'mock';
const { renderShotsClip, renderSceneClip } = require('./video.service');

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

  it('renders camera moves on video shots and a colour look, at the exact duration', async () => {
    const sc = mk([2, 2.4, 2, 3]);
    sc.shots[3].fx = { cam: 'roll', camAmp: 0.08, camDur: 3 };
    sc.shots[3].transitionOut = undefined;
    sc.shots.forEach((s, k) => { if (k < 3) s.transitionOut = { name: 'fade', dur: 0.2 }; });
    sc.look = 'teal_orange';
    const out = path.join(dir, 'cam.mp4');
    await renderShotsClip(sc, out, log, 640, 360, 30, null);
    const { applyLook } = require('./grade');
    const { lookFilter } = require('../editing/looks');
    expect(await applyLook(out, lookFilter(sc.look, 640, 360), log)).toBe(true);
    expect(Math.abs(dur(out) - 9.4)).toBeLessThan(0.15);
  }, 180000);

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

  it('keeps the FULL scene length when every cut is a ~1-frame (0.04s) transition, over mixed-fps video', async () => {
    // a 1-frame xfade used to silently end the whole join early (9.4s scene came out 1.4s)
    const v60 = path.join(dir, 'v60.mp4');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=60:d=5', '-pix_fmt', 'yuv420p', v60]);
    const sc = mk([1.1, 1.2, 0.9, 1.0, 1.2, 1.1, 1.0]);
    sc.shots[2].assets = [{ type: 'video', localPath: v60, duration: 5 }];
    sc.shots[5].assets = [{ type: 'video', localPath: v60, duration: 5 }];
    sc.shots.forEach((s, k) => { if (k < 6) s.transitionOut = { name: 'fade', dur: 0.04, kind: 'cut' }; });
    sc.shots[1].fx = { punch: 0.1 };
    const out = path.join(dir, 'frame-cuts.mp4');
    await renderShotsClip(sc, out, log, 640, 360, 30, null);
    expect(Math.abs(dur(out) - 7.5)).toBeLessThan(0.2);
  }, 180000);

  it('lays a transparent 3D card OVER the shot footage (footage stays visible, length unchanged)', async () => {
    const card = path.join(dir, 'card.webm');
    // an opaque white square on a fully transparent background
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=200x120:r=30:d=1,format=rgba,pad=640:360:220:120:color=0x00000000',
      '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', card]);
    const sc = mk([2, 2, 2]);
    sc.shots[1].overlay = { path: card, template: 'stat3d', duration: 1 };
    const out = path.join(dir, 'overlay.mp4');
    await renderShotsClip(sc, out, log, 640, 360, 30, null);
    expect(Math.abs(dur(out) - 6)).toBeLessThan(0.2);
    const px = (t, x, y) => execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', String(t), '-i', out, '-frames:v', '1', '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).toString('latin1').split('').map((c) => c.charCodeAt(0));
    const inCard = px(3.0, 320, 180); // inside the white square, during the overlay shot: R,G,B all high
    const outside = px(3.0, 20, 20);  // around it the shot's own (green, dimmed) picture still shows
    expect(Math.min(...inCard)).toBeGreaterThan(200);
    expect(outside[1]).toBeGreaterThan(120); // green footage present
    expect(outside[0]).toBeLessThan(60);     // not white, not the card
  }, 180000);

  it('a scene-level explainer card is laid over ONE dimmed, softened background at the exact scene length even when the card clip is LONGER (it carries a margin)', async () => {
    const card = path.join(dir, 'scard.webm');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=200x120:r=30:d=6,format=rgba,pad=640:360:220:120:color=0x00000000',
      '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', card]);
    const audio = path.join(dir, 'a.mp3');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=4', audio]);
    const scene = { index: 0, audioPath: audio, actualDuration: 4, shots: [], assets: [{ type: 'image', localPath: imgs[1] }],
      sceneOverlay: { path: card, template: 'people_grid', duration: 4, dim: 0.45, blur: 4 } };
    const out = path.join(dir, 'scene-ov.mp4');
    await renderSceneClip(scene, out, log, 640, 360, 30, null);
    expect(Math.abs(dur(out) - 4)).toBeLessThan(0.2);
    const px = (x, y) => [...execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', '2', '-i', out, '-frames:v', '1', '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])];
    const card2 = px(320, 180); const bgPx = px(20, 20);
    expect(Math.min(...card2)).toBeGreaterThan(200);        // card on top
    expect(bgPx[1]).toBeGreaterThan(60); expect(bgPx[1]).toBeLessThan(200); // the green picture, visibly dimmed (not 255)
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
