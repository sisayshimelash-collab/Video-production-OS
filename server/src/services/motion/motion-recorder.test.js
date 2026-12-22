'use strict';

/* Real Chrome + FFmpeg through the helper process (Jest cannot load the ESM-only puppeteer). */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const { findChrome } = require('../sources/source-recorder');

const ok = spawnSync('ffmpeg', ['-version']).status === 0 && !!findChrome();
const describeIf = ok ? describe : describe.skip;

function run(opts) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'motion-recorder.cli.js'), JSON.stringify(opts)], { encoding: 'utf8', timeout: 110000 });
  return JSON.parse(r.stdout.split('@@').pop());
}
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', f]).toString());

describeIf('recordMotionClip (real browser)', () => {
  let dir; let photo;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-'));
    photo = path.join(dir, 'p.jpg');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=800x450', '-frames:v', '1', photo]);
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it.each([
    ['photo3d', () => ({ imagePath: photo })],
    ['kinetic_title', () => ({ headline: 'The fall of Rome in 476', subline: 'An empire ends' })],
    ['stat3d', () => ({ headline: '$1,250.5', subline: 'lost' })],
  ])('renders %s at the requested size and length', (template, data) => {
    const out = path.join(dir, `${template}.mp4`);
    const r = run({ template, data: data(), duration: 1.5, width: 640, height: 360, outPath: out });
    expect(r.ok).toBe(true);
    const p = probe(out);
    expect(p.streams[0].width).toBe(640);
    expect(Math.abs(parseFloat(p.format.duration) - 1.5)).toBeLessThan(0.2);
  }, 120000);

  it('refuses a missing image', () => {
    const r = run({ template: 'photo3d', data: { imagePath: path.join(dir, 'nope.jpg') }, duration: 1, width: 640, height: 360, outPath: path.join(dir, 'x.mp4') });
    expect(r.ok).toBe(false);
  }, 60000);
});
