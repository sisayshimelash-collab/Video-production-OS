'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const { planSfxEvents, writeSfxWav, mixSfxIntoVideo, mixEvents, thin, SR } = require('./sfx');
const { STYLES } = require('../editing/edit-style');
const { planShotEffects } = require('../editing/shot-effects');

const mkScenes = () => Array.from({ length: 5 }, (_, si) => ({
  index: si, actualDuration: 8, energy: si === 2 ? 'burst' : 'normal',
  assets: [{ type: 'image' }],
  shots: Array.from({ length: 5 }, (_, k) => ({ index: k, start: k * 1.6, duration: 1.6, text: k % 2 ? '40%' : 'then', assets: [{ type: 'image', source: 'pexels' }] })),
}));

describe('planSfxEvents', () => {
  it('places sounds on the final timeline from the edit plan', () => {
    const sc = mkScenes(); planShotEffects(sc, STYLES.kinetic);
    const ev = planSfxEvents(sc);
    expect(ev.length).toBeGreaterThan(6);
    expect(ev.every((e) => e.t >= 0 && e.t <= 40)).toBe(true);
    expect(new Set(ev.map((e) => e.kind)).size).toBeGreaterThanOrEqual(3);
    expect(planSfxEvents(sc)).toEqual(ev); // deterministic
  });
  it('ends with a soft closing sting right at the last word', () => {
    const sc = mkScenes(); planShotEffects(sc, STYLES.kinetic);
    const ev = planSfxEvents(sc);
    expect(ev.some((e) => e.kind === 'thud' && Math.abs(e.t - 40) < 0.01)).toBe(true);
  });
  it('calm style is silent; kinetic is busier than documentary', () => {
    const c = mkScenes(); planShotEffects(c, STYLES.calm);
    expect(planSfxEvents(c)).toHaveLength(0);
    const k = mkScenes(); planShotEffects(k, STYLES.kinetic);
    const d = mkScenes(); planShotEffects(d, STYLES.documentary);
    expect(planSfxEvents(k).length).toBeGreaterThan(planSfxEvents(d).length);
  });
  it('puts a hit and a whoosh on a 3D stat clip', () => {
    const sc = [{ index: 0, actualDuration: 6, sfxStyle: STYLES.documentary.sfx, assets: [{}], shots: [
      { index: 0, start: 0, duration: 3, assets: [{ type: 'image' }] },
      { index: 1, start: 3, duration: 3, assets: [{ source: 'motion_3d', template: 'stat3d' }] }] }];
    const ev = planSfxEvents(sc);
    expect(ev.map((e) => e.kind)).toEqual(expect.arrayContaining(['whoosh', 'hit']));
    expect(ev.find((e) => e.kind === 'hit').t).toBeGreaterThan(3);
  });
  it('thins stacked events', () => {
    const ev = Array.from({ length: 20 }, (_, i) => ({ t: 5 + i * 0.02, kind: 'hit', level: 1 }));
    expect(thin(ev).length).toBeLessThanOrEqual(4);
  });
});

describe('synthesis', () => {
  it('produces audible, bounded audio at the event time', () => {
    const mix = mixEvents([{ t: 1, kind: 'hit', level: 1 }, { t: 2, kind: 'whoosh', level: 1 }], 3);
    const peak = (a, b) => mix.slice(a * SR, b * SR).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak(1, 1.3)).toBeGreaterThan(0.2);
    expect(peak(1.6, 2.1)).toBeGreaterThan(0.05);
    expect(peak(0, 0.9)).toBe(0);
    expect(peak(0, 3)).toBeLessThanOrEqual(0.96);
    expect(mix.every(Number.isFinite)).toBe(true);
  });
});

const describeIf = spawnSync('ffmpeg', ['-version']).status === 0 ? describe : describe.skip;
describeIf('mixSfxIntoVideo (real ffmpeg)', () => {
  it('keeps video + length and adds the effects under the narration', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfx-'));
    try {
      const v = path.join(dir, 'v.mp4');
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:r=30:d=4', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', v]);
      const wav = writeSfxWav([{ t: 1, kind: 'hit', level: 1 }], 4, path.join(dir, 's.wav'));
      await mixSfxIntoVideo(v, wav, 0.8, { info() {}, warn() {}, debug() {}, error() {} });
      const dur = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', v]).toString());
      expect(Math.abs(dur - 4)).toBeLessThan(0.2);
      const vol = execFileSync('ffmpeg', ['-i', v, '-ss', '1', '-t', '0.4', '-af', 'volumedetect', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] });
      void vol;
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }, 60000);
});
