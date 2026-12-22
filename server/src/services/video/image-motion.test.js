'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.VPOS_TTS_PROVIDER = 'mock';
const { MOTION_MOVES, pickMotionMove, buildMotionFilter, renderMotionImageClip } = require('./video.service');

const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

describe('motion moves', () => {
  it('neighbouring scenes never share a move, and the choice is deterministic', () => {
    for (let i = 0; i < 30; i++) expect(pickMotionMove(i).name).not.toBe(pickMotionMove(i + 1).name);
    expect(pickMotionMove(5)).toBe(pickMotionMove(5));
    expect(new Set(MOTION_MOVES.map((m) => m.name)).size).toBe(MOTION_MOVES.length);
  });
  it('filters travel the same distance regardless of duration (progress based) and stay inside the image', () => {
    const short = buildMotionFilter(MOTION_MOVES[0], 3, 1920, 1080, 30);
    const long = buildMotionFilter(MOTION_MOVES[0], 20, 1920, 1080, 30);
    expect(short).toContain('d=90');
    expect(long).toContain('d=600');
    expect(short).toContain('on/90');
    expect(short).not.toMatch(/\bN\b/);
    for (const m of MOTION_MOVES) {
      const f = buildMotionFilter(m, 4, 1280, 720, 30);
      expect(f).toContain('s=1280x720');
      expect(f).toMatch(/zoompan=z='[^']+':x='[^']+':y='[^']+'/);
    }
  });
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
(hasFfmpeg ? describe : describe.skip)('renderMotionImageClip (real FFmpeg)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-motion-'));
  const img = path.join(dir, 'src.png');
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  beforeAll(() => spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1600x1000', '-frames:v', '1', img]));

  const frame = (f, t) => spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 }).stdout;
  const dur = (f) => parseFloat(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout);
  const diff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; };

  it.each([['landscape', 640, 360], ['portrait', 360, 640]])('%s: exact duration, correct size, and the picture really moves', async (_n, w, h) => {
    const out = path.join(dir, `m-${w}.mp4`);
    await renderMotionImageClip(img, 2, out, 0, log, w, h, 24);
    expect(dur(out)).toBeGreaterThan(1.9);
    expect(dur(out)).toBeLessThan(2.2);
    const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out], { encoding: 'utf8' }).stdout.trim();
    expect(probe).toBe(`${w},${h}`);
    const first = frame(out, 0.05);
    const last = frame(out, 1.85);
    expect(diff(first, last)).toBeGreaterThan(3); // content shifted/zoomed noticeably
  }, 60000);

  it('is smooth: consecutive frames differ only a little (no jumps)', async () => {
    const out = path.join(dir, 'smooth.mp4');
    await renderMotionImageClip(img, 2, out, 1, log, 640, 360, 24);
    expect(diff(frame(out, 0.5), frame(out, 0.5 + 1 / 24))).toBeLessThan(diff(frame(out, 0.1), frame(out, 1.9)));
  }, 60000);
});
