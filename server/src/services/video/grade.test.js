'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { lumaFix, measureLuma, gradable, addEndHold } = require('./grade');

const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const describeIf = hasFfmpeg ? describe : describe.skip;
const log = { debug() {}, info() {}, warn() {}, error() {} };

describe('lumaFix', () => {
  it('brightens dark clips, darkens bright ones, and is capped', () => {
    expect(lumaFix(40)).toBeGreaterThan(0);
    expect(lumaFix(230)).toBeLessThan(0);
    expect(lumaFix(0)).toBeLessThanOrEqual(0.07);
    expect(lumaFix(255)).toBeGreaterThanOrEqual(-0.07);
  });
  it('leaves clips that are already close alone', () => {
    expect(lumaFix(112)).toBe(0);
    expect(lumaFix(118)).toBe(0);
    expect(lumaFix(null)).toBe(0);
  });
});

describe('gradable', () => {
  it('grades stock only; sources, cards and AI pictures keep their look', () => {
    expect(gradable({ type: 'video', source: 'pexels' })).toBe(true);
    expect(gradable({ type: 'image' })).toBe(true);
    expect(gradable({ type: 'video', source: 'wikipedia_source' })).toBe(false);
    expect(gradable({ type: 'video', source: 'motion_3d' })).toBe(false);
    expect(gradable({ type: 'primitive' })).toBe(false);
    expect(gradable(null)).toBe(false);
  });
});

describeIf('real ffmpeg', () => {
  let dir;
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-')); });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const make = (name, color, d = 1) => {
    const f = path.join(dir, name);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=160x90:d=${d}:r=10`, '-f', 'lavfi', '-i', `sine=d=${d}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', f]);
    return f;
  };
  it('measures dark vs bright', async () => {
    const dark = await measureLuma(make('dark.mp4', '0x202020'), 0.2);
    const bright = await measureLuma(make('bright.mp4', '0xe0e0e0'), 0.2);
    expect(dark).toBeLessThan(60);
    expect(bright).toBeGreaterThan(190);
  }, 60000);
  it('holds the last picture and adds silence after the final word', async () => {
    const f = make('hold.mp4', '0x336699', 2);
    const dur = (p) => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p]).toString());
    const before = dur(f);
    expect(await addEndHold(f, 0.6, log)).toBe(true);
    expect(dur(f)).toBeGreaterThan(before + 0.5);
    expect(await addEndHold(f, 0, log)).toBe(false);
  }, 60000);
});

describe('adaptiveDim', () => {
  const { adaptiveDim } = require('./grade');
  it('keeps the full dim on bright footage and fades it out on dark footage', () => {
    expect(adaptiveDim(0.45, 140)).toBe(0.45);
    expect(adaptiveDim(0.45, 62)).toBeGreaterThan(0.1);
    expect(adaptiveDim(0.45, 62)).toBeLessThan(0.3);
    expect(adaptiveDim(0.45, 20)).toBe(0);
    expect(adaptiveDim(0.45, null)).toBe(0.45);
    expect(adaptiveDim(0, 10)).toBe(0);
  });
});
