'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// Keep config import happy without a real .env
process.env.VPOS_TTS_PROVIDER = process.env.VPOS_TTS_PROVIDER || 'mock';

const {
  estimateWordTimings,
  normaliseWords,
  chunkWords,
  buildAss,
  toAssColour,
  resolveStyle,
  captionsEnabled,
  burnCaptions,
} = require('./caption.service');

const silentLog = { debug() {}, info() {}, warn() {}, error() {} };

describe('estimateWordTimings', () => {
  it('covers the full duration with contiguous, ordered words', () => {
    const w = estimateWordTimings('Hello world, this is a test.', 6);
    expect(w).toHaveLength(6);
    expect(w[0].start).toBe(0);
    expect(w[w.length - 1].end).toBeCloseTo(6, 5);
    for (let i = 1; i < w.length; i++) {
      expect(w[i].start).toBeCloseTo(w[i - 1].end, 5);
      expect(w[i].end).toBeGreaterThan(w[i].start);
    }
  });

  it('gives longer words more time and pauses after punctuation', () => {
    const [a, b] = estimateWordTimings('a extraordinarily', 3);
    expect(b.end - b.start).toBeGreaterThan(a.end - a.start);
    const w = estimateWordTimings('no. no', 2);
    expect(w[0].end - w[0].start).toBeGreaterThan(w[1].end - w[1].start);
  });

  it('returns [] for empty text or bad duration', () => {
    expect(estimateWordTimings('', 5)).toEqual([]);
    expect(estimateWordTimings('hi', 0)).toEqual([]);
  });
});

describe('normaliseWords', () => {
  it('accepts valid timings and clamps to duration', () => {
    const r = normaliseWords([{ text: 'hi', start: 0, end: 9 }], 2);
    expect(r).toEqual([{ text: 'hi', start: 0, end: 2 }]);
  });
  it('rejects malformed input', () => {
    expect(normaliseWords([{ text: 'x', start: 2, end: 1 }], 5)).toBeNull();
    expect(normaliseWords([], 5)).toBeNull();
    expect(normaliseWords(null, 5)).toBeNull();
  });
});

describe('chunkWords', () => {
  it('splits at sentence ends and respects char budget', () => {
    const words = estimateWordTimings('One two three. Four five six seven eight nine ten eleven', 10);
    const chunks = chunkWords(words, { maxWords: 6, maxChars: 24 });
    expect(chunks[0].map((w) => w.text)).toEqual(['One', 'two', 'three.']);
    for (const c of chunks) {
      expect(c.map((w) => w.text).join(' ').length).toBeLessThanOrEqual(24);
    }
    expect(chunks.flat()).toHaveLength(words.length);
  });
});

describe('toAssColour', () => {
  it('converts hex to BGR with alpha', () => {
    expect(toAssColour('#F59E0B')).toBe('&H000B9EF5');
    expect(toAssColour('white')).toBe('&H00FFFFFF');
    expect(toAssColour('black@0.7')).toBe('&H4D000000');
  });
});
describe('buildAss', () => {
  const words = estimateWordTimings('Dopamine drives motivation and focus.', 4);

  it('emits valid structure for each style', () => {
    for (const style of ['classic', 'karaoke', 'pop']) {
      const ass = buildAss(words, { style, width: 1920, height: 1080 });
      expect(ass).toContain('[Script Info]');
      expect(ass).toContain('PlayResX: 1920');
      expect(ass).toContain('[Events]');
      expect(ass).toMatch(/Dialogue: 0,0:00:00\.00,/);
    }
  });

  it('karaoke uses \\kf tags per word; pop emits one event per word', () => {
    const k = buildAss(words, { style: 'karaoke' });
    expect((k.match(/\\kf\d+/g) || []).length).toBe(words.length);
    const p = buildAss(words, { style: 'pop' });
    expect((p.match(/^Dialogue:/gm) || []).length).toBe(words.length);
  });

  it('strips ASS override characters from user text', () => {
    const ass = buildAss([{ text: '{\\an8}evil', start: 0, end: 1 }], { style: 'classic' });
    expect(ass).not.toContain('{\\an8}evil');
  });

  it('scales font and uses top alignment for placement=top', () => {
    const ass = buildAss(words, { width: 1080, height: 1920, placement: 'top', fontSize: 48 });
    expect(ass).toMatch(/Style: Default,[^,]+,48,/);
    expect(ass).toMatch(/,8,\d+,\d+,\d+,1\n/);
  });
});

describe('resolveStyle / captionsEnabled', () => {
  it('maps animationStyle and honours scene override', () => {
    expect(resolveStyle({ animationStyle: 'word_by_word' }, {})).toBe('karaoke');
    expect(resolveStyle({ animationStyle: 'fade_in' }, {})).toBe('classic');
    expect(resolveStyle({ animationStyle: 'fade_in' }, { captionStyle: 'pop' })).toBe('pop');
  });

  it('is off without mode config, text or duration', () => {
    const mode = { captions: { enabled: true } };
    expect(captionsEnabled(null, { text: 'hi', actualDuration: 1 })).toBe(false);
    expect(captionsEnabled(mode, { text: '', actualDuration: 1 })).toBe(false);
    expect(captionsEnabled(mode, { text: 'hi', actualDuration: 1, captionsEnabled: false })).toBe(false);
    expect(captionsEnabled(mode, { text: 'hi', actualDuration: 1 })).toBe(true);
  });
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

(hasFfmpeg ? describe : describe.skip)('burnCaptions (real FFmpeg)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-cap-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const mode = {
    rendering: { preset: 'ultrafast', crf: 30 },
    captions: { enabled: true, placement: 'bottom', fontSize: 48, fontWeight: 'bold',
      textColor: 'white', backgroundColor: 'black@0.0', animationStyle: 'word_by_word' },
  };

  async function frameMeanLuma(clip, t) {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', clip, '-frames:v', '1',
      '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0 || !r.stdout.length) return -1;
    let sum = 0;
    for (const v of r.stdout) sum += v;
    return sum / r.stdout.length; // black frame => 0; any text => > 0
  }

  for (const style of ['karaoke', 'classic', 'pop']) {
    it(`burns ${style} captions onto a black clip`, async () => {
      const clip = path.join(dir, `clip_${style}.mp4`);
      const gen = spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:r=30',
        '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
      expect(gen.status).toBe(0);

      const ok = await burnCaptions(
        clip,
        { index: 0, text: 'Dopamine drives motivation and focus.', actualDuration: 3, captionStyle: style },
        mode, silentLog, { width: 640, height: 360, fps: 30 },
      );
      expect(ok).toBe(true);
      expect(fs.existsSync(clip.replace('.mp4', '.ass'))).toBe(false); // temp cleaned
      expect(await frameMeanLuma(clip, 2.5)).toBeGreaterThan(0.05); // text pixels exist
    });
  }

  it('returns false and leaves clip untouched when captions are disabled', async () => {
    const clip = path.join(dir, 'clip_off.mp4');
    spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=30', '-t', '1',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
    const before = fs.statSync(clip).size;
    const ok = await burnCaptions(clip, { text: 'hi', actualDuration: 1 },
      { captions: { enabled: false } }, silentLog, { width: 320, height: 180, fps: 30 });
    expect(ok).toBe(false);
    expect(fs.statSync(clip).size).toBe(before);
  });
});

describe('impact caption style', () => {
  it('is upper-case, short phrases, bigger and set above the bottom edge', () => {
    const { buildAss } = require('./caption.service');
    const words = 'in nineteen sixty nine a man walked on the moon'.split(' ').map((t, i) => ({ text: t, start: i * 0.4, end: i * 0.4 + 0.35 }));
    const ass = buildAss(words, { style: 'impact', width: 1080, height: 1920, fontSize: 72 });
    expect(ass).toContain('NINETEEN');
    expect(ass).not.toMatch(/Dialogue:.*,[^{}]*\bnineteen\b/);
    const size = Number(ass.match(/Style: Default,[^,]*,(\d+),/)[1]);
    expect(size).toBeGreaterThan(100);
    const dialogs = ass.split('\n').filter((l) => l.startsWith('Dialogue'));
    expect(dialogs.length).toBeGreaterThanOrEqual(words.length);
  });
});

describe('chunkWords reads naturally', () => {
  const phrases = (text, opts) => chunkWords(estimateWordTimings(text, 12), opts).map((c) => c.map((w) => w.text).join(' '));
  const HANGING = /\b(the|a|an|of|to|in|on|at|for|from|with|by|and|or|our|your|their)$/i;
  const texts = [
    'From virtual assistants that understand our voices to intelligent systems that help doctors detect diseases, AI is becoming part of our everyday lives.',
    'This is the power of artificial intelligence: making powerful technology accessible to more people.',
    'The future will not simply belong to those who use AI. It will belong to those who understand how to use it wisely.',
  ];
  it.each([[3, 22], [3, 15]])('no phrase ends on a lead-in word (maxWords %i, maxChars %i)', (maxWords, maxChars) => {
    for (const t of texts) {
      for (const p of phrases(t, { maxWords, maxChars })) expect(p).not.toMatch(HANGING);
    }
  });
  it('keeps every word, in order, within the limits, and breaks at sentence ends', () => {
    for (const t of texts) {
      const words = estimateWordTimings(t, 12);
      const chunks = chunkWords(words, { maxWords: 3, maxChars: 22 });
      expect(chunks.flat().map((w) => w.text)).toEqual(words.map((w) => w.text));
      chunks.forEach((c) => { expect(c.length).toBeLessThanOrEqual(3); expect(c.map((w) => w.text).join(' ').length).toBeLessThanOrEqual(22); });
      chunks.slice(0, -1).forEach((c, i) => { if (/[.!?]$/.test(c[c.length - 1].text)) expect(chunks[i + 1][0]).not.toBe(c[0]); });
      chunks.forEach((c) => c.slice(0, -1).forEach((w) => expect(w.text).not.toMatch(/[.!?]$/))); // a sentence end is always a phrase end
    }
  });
  it('prefers to cut after a comma', () => {
    expect(phrases('Privacy, misinformation, and job losses matter.', { maxWords: 3, maxChars: 40 })[0]).toBe('Privacy, misinformation,');
  });
});
