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

  it('overlay mode records a TRANSPARENT card (alpha), small on disk', () => {
    const out = path.join(dir, 'ov.webm');
    const r = run({ template: 'stat3d', overlay: true, data: { headline: '40%', subline: 'grew' }, duration: 1, width: 360, height: 640, fps: 12, outPath: out });
    expect(r.ok).toBe(true);
    // decode with libvpx (the native vp9 decoder drops alpha) and read a corner pixel: fully transparent
    const px = execFileSync('ffmpeg', ['-loglevel', 'error', '-c:v', 'libvpx-vp9', '-i', out, '-frames:v', '1', '-vf', 'format=rgba,crop=1:1:2:2', '-f', 'rawvideo', '-']);
    expect(px[3]).toBeLessThan(40); // background is (near) fully transparent
    expect(fs.statSync(out).size).toBeLessThan(2 * 1024 * 1024);
  }, 120000);

  it.each([
    ['big_number', { kind: 'big_number', value: '$1,250', label: 'lost in a day' }],
    ['bars', { kind: 'bars', title: 'Revenue', items: [{ label: 'Q1', value: 3 }, { label: 'Q2', value: 5 }, { label: 'Q3', value: 9, text: '$9M' }] }],
    ['line', { kind: 'line', title: 'Growth', points: [2, 3, 5, 4, 9], from: '2019', to: '2024' }],
    ['ring', { kind: 'ring', percent: 8, label: 'reach profit' }],
    ['timeline', { kind: 'timeline', events: [{ when: '1912', label: 'Sets sail' }, { when: '1985', label: 'Wreck found' }] }],
    ['before_after', { kind: 'before_after', before: 'Slow and manual', after: 'Fast and automatic' }],
    ['icon_row', { kind: 'icon_row', items: ['Money', 'Time', 'People', 'Ideas'] }],
    ['flow', { kind: 'flow', steps: ['Plan', 'Build', 'Ship'] }],
  ])('AI data card %s records transparent, with content in it', (kind, data) => {
    const out = path.join(dir, `viz_${kind}.webm`);
    const r = run({ template: 'viz', overlay: true, data, duration: 3, width: 360, height: 640, fps: 10, outPath: out });
    expect(r.ok).toBe(true);
    const buf = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', '2.8', '-c:v', 'libvpx-vp9', '-i', out, '-frames:v', '1', '-vf', 'format=rgba', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 50e6 });
    let opaque = 0; let top = 0; const w = 360;
    for (let k = 3, px = 0; k < buf.length; k += 4, px++) if (buf[k] > 40) { opaque += 1; if (Math.floor(px / w) > 640 * 0.62) top += 1; }
    expect(opaque).toBeGreaterThan(500);
    expect(top).toBe(0);                                   // nothing in the caption zone
  }, 120000);

  it.each(['search_type', 'people_grid', 'checklist', 'compare_strike', 'steps', 'closer'])('explainer card %s records transparent, portrait, with content in it', (tpl) => {
    const data = {
      search_type: { query: 'Online business' }, people_grid: { many: 'Many start', few: 'A few win', keep: 3 },
      checklist: { title: 'Why they win', items: ['Hard work'], question: 'not the only reason' },
      compare_strike: { old: 'Work harder', new: 'Build systems' }, steps: { title: 'Start today', rows: ['Business grows faster', 'Life gets easier'] },
      closer: { headline: 'Start today', subline: 'Your business grows faster' },
    }[tpl];
    const out = path.join(dir, `${tpl}.webm`);
    const r = run({ template: tpl, overlay: true, data, duration: 3, width: 360, height: 640, fps: 10, outPath: out });
    expect(r.ok).toBe(true);
    const frame = (t, vf) => execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', String(t), '-c:v', 'libvpx-vp9', '-i', out, '-frames:v', '1', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 50e6 });
    const buf = frame(2.8, 'format=rgba');
    let opaque = 0; for (let k = 3; k < buf.length; k += 4) if (buf[k] > 40) opaque += 1;
    expect(opaque).toBeGreaterThan(500);                       // the card drew something
    expect(opaque).toBeLessThan((360 * 640) * 0.7);            // and the rest is see-through, so footage shows
    expect(buf[3]).toBeLessThan(40);                           // top-left corner is empty
  }, 120000);
});
