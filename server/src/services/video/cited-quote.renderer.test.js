'use strict';

process.env.VPOS_TTS_PROVIDER = process.env.VPOS_TTS_PROVIDER || 'mock';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { buildQuoteAss, renderCitedQuoteClip, locatePhraseTime, quoteFontSize } = require('./cited-quote.renderer');
const { PALETTES } = require('../director/scene-director');

const log = { debug() {}, info() {}, warn() {}, error() {} };
const data = {
  quote: 'The greatest danger to our future is apathy about the world around us.',
  speaker: 'Dr. Jane Goodall', context: '1996 interview', year: '1996',
  keyPhrase: 'apathy about the world', palette: PALETTES.history,
};

describe('buildQuoteAss', () => {
  const ass = buildQuoteAss({ ...data, width: 1920, height: 1080, duration: 6, emphasisAt: 2.6 });
  const events = ass.split('\n').filter((l) => l.startsWith('Dialogue:'));

  it('has the mark, base quote, emphasis overlay and attribution layers', () => {
    expect(ass).toContain('PlayResX: 1920');
    expect(events.length).toBeGreaterThanOrEqual(5); // mark, quote, emphasis, rule, speaker, meta
    expect(ass).toContain('\u2014 Dr. Jane Goodall');
    expect(ass).toContain('1996 interview');
  });

  it('emphasis overlay: same text/position, only the key phrase visible, underlined, starting when spoken', () => {
    const base = events.find((l) => l.includes('Quote,,') && !l.includes('\\alpha&HFF&'));
    const over = events.find((l) => l.includes('\\u1'));
    expect(over).toBeTruthy();
    // identical anchor/position as the base text, so layout lines up
    const pos = (l) => /\\pos\((\d+),(\d+)\)/.exec(l).slice(1).join(',');
    expect(pos(over)).toBe(pos(base));
    expect(over).toMatch(/Dialogue: 2,0:00:02\.60,/); // at emphasisAt
    // visible region is exactly the phrase: invisible, then visible phrase, then invisible
    expect(over).toMatch(/\{\\alpha&HFF&\}The greatest danger to our future is \{\\alpha&H00&[^}]*\\u1\}apathy about the world\{\\alpha&HFF&\\u0\} around us\./);
  });

  it('skips the overlay when the phrase is absent or the clip is too short', () => {
    expect(buildQuoteAss({ ...data, keyPhrase: 'not in the quote', width: 1920, height: 1080, duration: 6 })).not.toContain('\\u1');
    expect(buildQuoteAss({ ...data, width: 1920, height: 1080, duration: 2 })).not.toContain('\\u1');
  });

  it('clamps emphasis timing into the clip and escapes ASS override characters from the quote', () => {
    const late = buildQuoteAss({ ...data, width: 1920, height: 1080, duration: 6, emphasisAt: 99 });
    const t = /Dialogue: 2,(\d+):(\d+):(\d+\.\d+)/.exec(late);
    expect(parseFloat(t[3])).toBeLessThan(6);
    const evil = buildQuoteAss({ ...data, quote: 'A {\\an8\\fs300}hostile quote with braces and enough words.', keyPhrase: null, speaker: 'X {\\p1}', width: 640, height: 360, duration: 4 });
    expect(evil).not.toContain('{\\an8\\fs300}hostile');
    expect(evil).not.toContain('{\\p1}');
  });

  it('shrinks the font for longer quotes and portrait', () => {
    expect(quoteFontSize(60, false, 1)).toBeGreaterThan(quoteFontSize(200, false, 1));
    expect(quoteFontSize(100, true, 1)).toBeLessThan(quoteFontSize(100, false, 1));
  });
});

describe('locatePhraseTime', () => {
  const scene = { text: 'As Goodall said the greatest danger to our future is apathy about the world around us. Remarkable.', actualDuration: 10 };
  it('finds when the phrase is spoken using estimated word timings', () => {
    const t = locatePhraseTime(scene, 'apathy about the world');
    expect(t).toBeGreaterThan(2);
    expect(t).toBeLessThan(8);
  });
  it('prefers real word timings when provided', () => {
    const s = { ...scene, words: [{ text: 'apathy', start: 3.3, end: 3.8 }, { text: 'about', start: 3.8, end: 4 }, { text: 'the', start: 4, end: 4.1 }, { text: 'world', start: 4.1, end: 4.6 }], actualDuration: 10 };
    expect(locatePhraseTime(s, 'Apathy about the world!')).toBe(3.3);
  });
  it('returns null when the phrase is not in the narration', () => {
    expect(locatePhraseTime(scene, 'completely different words')).toBeNull();
    expect(locatePhraseTime(scene, null)).toBeNull();
  });
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
(hasFfmpeg ? describe : describe.skip)('renderCitedQuoteClip (real FFmpeg)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-cq-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const info = (f) => JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,codec_name:format=duration', '-of', 'json', f], { encoding: 'utf8' }).stdout);
  const luma = (f, t) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 });
    let s = 0; for (const v of r.stdout) s += v; return s / r.stdout.length;
  };

  it('renders landscape at the exact duration; text and emphasis appear over time', async () => {
    const out = path.join(dir, 'land.mp4');
    await renderCitedQuoteClip(data, 5, out, log, 640, 360, 30, { emphasisAt: 2 });
    const i = info(out);
    expect(i.streams[0]).toMatchObject({ width: 640, height: 360, codec_name: 'h264' });
    expect(parseFloat(i.format.duration)).toBeGreaterThan(4.9);
    expect(parseFloat(i.format.duration)).toBeLessThan(5.2);
    expect(luma(out, 3)).toBeGreaterThan(luma(out, 0.05) + 1); // text has faded in
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.ass'))).toEqual([]); // temp cleaned
  });

  it('renders portrait with hostile text and no context line', async () => {
    const out = path.join(dir, 'port.mp4');
    await renderCitedQuoteClip(
      { quote: 'It\'s "quoted" {\\an8} 100% sure: a very long quotation that needs several lines to wrap properly in portrait.', speaker: 'A. B. Person', context: null, year: null, keyPhrase: null, palette: {} },
      3, out, log, 360, 640, 30,
    );
    expect(info(out).streams[0]).toMatchObject({ width: 360, height: 640 });
  });
});
