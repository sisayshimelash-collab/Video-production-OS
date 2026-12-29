'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const config = require('../../config');
const { fromProviderTimings, fromSilences, detectSilences, buildSceneWords, tokensOf } = require('./word-timing');

const monotonic = (ws) => ws.every((w, i) => w.end >= w.start && (i === 0 || w.start >= ws[i - 1].end - 1e-9));

describe('fromProviderTimings', () => {
  const text = 'Hello, brave new world.';
  it('maps one to one when the counts match, keeping the script punctuation', () => {
    const t = [{ word: 'Hello', startTime: 0.1, endTime: 0.5 }, { word: 'brave', startTime: 0.7, endTime: 1.0 }, { word: 'new', startTime: 1.0, endTime: 1.2 }, { word: 'world', startTime: 1.2, endTime: 1.8 }];
    const ws = fromProviderTimings(text, t, 2);
    expect(ws.map((w) => w.text)).toEqual(['Hello,', 'brave', 'new', 'world.']);
    expect(ws[1]).toMatchObject({ start: 0.7, end: 1.0 });
  });
  it('maps by character position when the voice text had a different word count', () => {
    const spoken = [{ word: 'Hello', startTime: 0, endTime: 1 }, { word: 'braveneworld', startTime: 1, endTime: 3 }];
    const ws = fromProviderTimings(text, spoken, 3);
    expect(ws).toHaveLength(4);
    expect(monotonic(ws)).toBe(true);
    expect(ws[0].start).toBeCloseTo(0, 1);
    expect(ws[3].end).toBeCloseTo(3, 1);
  });
  it('returns null with no or far too few timings', () => {
    expect(fromProviderTimings(text, [], 2)).toBeNull();
    expect(fromProviderTimings(text, undefined, 2)).toBeNull();
    expect(fromProviderTimings('one two three four five six', [{ word: 'one', startTime: 0, endTime: 1 }], 6)).toBeNull();
  });
  it('clamps to the duration', () => {
    const ws = fromProviderTimings('a b', [{ word: 'a', startTime: 0, endTime: 1 }, { word: 'b', startTime: 1, endTime: 9 }], 2);
    expect(ws[1].end).toBe(2);
  });
});

describe('fromSilences', () => {
  const text = 'This is the first sentence. And here comes the second one, with a comma.';
  it('puts the sentence break at the real pause', () => {
    // 6s of audio, 0.4s lead-in, a clear 0.5s pause at 2.2-2.7, 0.3s tail
    const ws = fromSilences(text, 6, [{ start: 0, end: 0.4 }, { start: 2.2, end: 2.7 }, { start: 5.7, end: null }]);
    const iBreak = tokensOf(text).findIndex((t) => t === 'sentence.');
    expect(ws).toHaveLength(tokensOf(text).length);
    expect(ws[iBreak].end).toBeCloseTo(2.2, 1);
    expect(ws[iBreak + 1].start).toBeCloseTo(2.7, 1);
    expect(ws[0].start).toBeCloseTo(0.4, 1);
    expect(ws[ws.length - 1].end).toBeCloseTo(5.7, 1);
    expect(monotonic(ws)).toBe(true);
  });
  it('ignores a pause that is nowhere near a boundary', () => {
    const plain = fromSilences(text, 6, []);
    const stray = fromSilences(text, 6, [{ start: 0.9, end: 1.5 }]); // inside "This is the first"
    expect(stray.map((w) => Math.round(w.end * 10))).toEqual(plain.map((w) => Math.round(w.end * 10)));
  });
  it('with no pauses it still spans the speech and stays ordered', () => {
    const ws = fromSilences(text, 6, []);
    expect(ws[0].start).toBe(0);
    expect(ws[ws.length - 1].end).toBeCloseTo(6, 5);
    expect(monotonic(ws)).toBe(true);
  });
  it('is null for silent audio or empty text', () => {
    expect(fromSilences(text, 4, [{ start: 0, end: null }])).toBeNull();
    expect(fromSilences('', 4, [])).toBeNull();
  });
  it('several boundaries map to the right pauses in order', () => {
    const t = 'One two three. Four five six. Seven eight nine.';
    const ws = fromSilences(t, 9, [{ start: 2.9, end: 3.4 }, { start: 5.9, end: 6.4 }]);
    expect(ws[2].end).toBeCloseTo(2.9, 1);
    expect(ws[3].start).toBeCloseTo(3.4, 1);
    expect(ws[5].end).toBeCloseTo(5.9, 1);
    expect(ws[6].start).toBeCloseTo(6.4, 1);
  });
});

describe('buildSceneWords', () => {
  it('prefers provider timings, then silences, then null', async () => {
    const detect = jest.fn(async () => [{ start: 0, end: 0.2 }]);
    const a = await buildSceneWords({ text: 'a b', duration: 2, timings: [{ word: 'a', startTime: 0, endTime: 1 }, { word: 'b', startTime: 1, endTime: 2 }], audioPath: 'x', detect });
    expect(a.source).toBe('provider'); expect(detect).not.toHaveBeenCalled();
    const b = await buildSceneWords({ text: 'a b', duration: 2, timings: [], audioPath: 'x', detect });
    expect(b.source).toBe('silence');
    expect(await buildSceneWords({ text: 'a b', duration: 2, timings: [], detect })).toBeNull();
    expect(await buildSceneWords({ text: 'a b', duration: 2, timings: [], audioPath: 'x', detect: async () => null })).toBeNull();
  });
});

describe('detectSilences (real FFmpeg)', () => {
  jest.setTimeout(60000);
  it('finds the pause in generated audio', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-'));
    const f = path.join(dir, 'a.wav');
    // 1s tone, 0.6s silence, 1s tone
    execFileSync(config.ffmpeg.path, ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
      '-filter_complex', '[1:a]atrim=duration=0.6[s];[0:a][s][2:a]concat=n=3:v=0:a=1', f], { stdio: 'ignore' });
    const sil = await detectSilences(config.ffmpeg.path, f);
    fs.rmSync(dir, { recursive: true, force: true });
    expect(sil.length).toBeGreaterThanOrEqual(1);
    const mid = sil.find((s) => s.start > 0.8 && s.start < 1.3);
    expect(mid).toBeTruthy();
    expect(mid.end - mid.start).toBeGreaterThan(0.4);
  });
});
