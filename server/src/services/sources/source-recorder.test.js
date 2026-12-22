'use strict';

/* Real Chrome + real FFmpeg, against a local page shaped like Wikipedia's markup. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.VPOS_TTS_PROVIDER = 'mock';
const { findChrome } = require('./source-recorder');
const CLI = path.join(__dirname, 'source-recorder.cli.js');
function record(o) {
  const r = spawnSync(process.execPath, [CLI, JSON.stringify(o)], { encoding: 'utf8', timeout: 100000 });
  const line = String(r.stdout).split('@@').pop();
  try { return JSON.parse(line); } catch { throw new Error(`recorder crashed: ${r.stderr || r.stdout}`); }
}

const ready = !!findChrome() && spawnSync('ffmpeg', ['-version']).status === 0;
const describeIf = ready ? describe : describe.skip;
const dur = (f) => parseFloat(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout);

const SENTENCE = 'Commander Neil Armstrong and lunar module pilot Buzz Aldrin landed the Apollo Lunar Module Eagle on July 20, 1969, at 20:17 UTC.';
const HTML = `<!doctype html><html><body style="font:14px sans-serif">
<div id="mw-content-text"><div class="mw-parser-output">
<table class="infobox"><tr><td>Infobox text that must be ignored</td></tr></table>
<p>Apollo 11 was the American spaceflight that first landed humans on the Moon.<sup class="reference">[1]</sup> ${SENTENCE.slice(0, 60)}<a href="#x">${SENTENCE.slice(60, 100)}</a>${SENTENCE.slice(100)}<sup class="reference">[2]</sup> Mission control was in Houston.</p>
<p>${'Filler text about the program. '.repeat(40)}</p>
</div></div></body></html>`;

describeIf('recordSourceClip', () => {
  let dir; let url;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'src-rec-'));
    fs.writeFileSync(path.join(dir, 'wiki.html'), HTML);
    url = `file://${path.join(dir, 'wiki.html')}`;
  });
  afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  const opts = (over = {}) => ({ url, allowFile: true, sentence: SENTENCE, title: 'Apollo 11', duration: 2, width: 640, height: 360, fps: 10, outFps: 30, outPath: path.join(dir, 'out.mp4'), ...over });

  it('records a clip of the requested length', async () => {
    const r = record(opts());
    expect(r.ok).toBe(true);
    expect(fs.statSync(r.path).size).toBeGreaterThan(1000);
    expect(Math.abs(dur(r.path) - 2)).toBeLessThan(0.3);
  }, 60000);

  it('animates: the highlighter is not on screen at the start and is by the end', async () => {
    const r = record(opts({ duration: 2.4, outPath: path.join(dir, 'anim.mp4') }));
    expect(r.ok).toBe(true);
    const yellow = (ss) => {
      const out = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(ss), '-i', r.path, '-frames:v', '1', '-vf', 'scale=160:90', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e7 }).stdout;
      let n = 0;
      for (let i = 0; i + 2 < out.length; i += 3) if (out[i] > 200 && out[i + 1] > 170 && out[i + 2] < 120) n++;
      return n;
    };
    const early = yellow(0.05);
    const late = yellow(2.2);
    expect(early).toBeLessThan(5);
    expect(late).toBeGreaterThan(40);
  }, 60000);

  it('fails clearly when the sentence is not on the page', async () => {
    expect(record(opts({ sentence: 'This sentence is nowhere on that page at all, sorry.' }))).toMatchObject({ ok: false, code: 'SENTENCE_NOT_FOUND' });
  }, 60000);

  it('refuses anything but Wikipedia URLs', () => {
    expect(record({ ...opts(), allowFile: false, url: 'https://example.com/wiki/Foo' })).toMatchObject({ ok: false, code: 'BAD_URL' });
    expect(record({ ...opts(), allowFile: false, url: 'file:///etc/passwd' })).toMatchObject({ ok: false, code: 'BAD_URL' });
  });

  describe('web mode (any public article page)', () => {
    const NEWS = `<!doctype html><html><head><title>Apollo story | Space News</title></head><body style="font:16px sans-serif">
      <header style="position:sticky;top:0;background:#222;color:#fff;height:60px">SITE NAV</header>
      <div class="cookie-banner" style="position:fixed;bottom:0;left:0;right:0;height:120px;background:#000;color:#fff;z-index:9">We use cookies</div>
      <article><h1>Apollo story</h1>
      <p>${SENTENCE}</p>
      <p>${'More reporting about the mission and the crew. '.repeat(30)}</p></article>
      <footer>footer</footer></body></html>`;
    it('records a news-style page, removing cookie walls and sticky bars, with the host as credit', () => {
      fs.writeFileSync(path.join(dir, 'news.html'), NEWS);
      const r = record({ ...opts({ duration: 2.4, outPath: path.join(dir, 'web.mp4') }), url: `file://${path.join(dir, 'news.html')}`, web: true, sub: 'space.com' });
      expect(r.ok).toBe(true);
      const px = (ss) => spawnSync('ffmpeg', ['-v', 'error', '-ss', String(ss), '-i', r.path, '-frames:v', '1', '-vf', 'scale=160:90', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e7 }).stdout;
      const out = px(2.2);
      let yellow = 0;
      for (let i = 0; i + 2 < out.length; i += 3) if (out[i] > 200 && out[i + 1] > 170 && out[i + 2] < 120) yellow++;
      expect(yellow).toBeGreaterThan(30);
      // the black cookie banner (bottom 120px of 360 => bottom third) must be gone: bottom rows are not black
      let dark = 0;
      const rowBytes = 160 * 3;
      for (let y = 70; y < 90; y++) for (let x = 0; x < 160; x++) { const o = y * rowBytes + x * 3; if (out[o] < 25 && out[o + 1] < 25 && out[o + 2] < 25) dark++; }
      expect(dark).toBeLessThan(160 * 20 * 0.5);
    }, 60000);

    it('refuses private or non-https addresses in web mode', () => {
      for (const url of ['http://example.com/a', 'https://127.0.0.1/a', 'https://intranet/a', 'file:///etc/passwd']) {
        expect(record({ ...opts(), allowFile: false, web: true, url })).toMatchObject({ ok: false, code: 'BAD_URL' });
      }
    });
  });
});
