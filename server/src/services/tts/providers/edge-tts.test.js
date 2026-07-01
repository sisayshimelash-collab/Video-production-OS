'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseVtt, vttTimeToSeconds } = require('./edge-tts.provider');

describe('vttTimeToSeconds', () => {
  test('converts HH:MM:SS.mmm correctly', () => {
    expect(vttTimeToSeconds('00:00:00.000')).toBe(0);
    expect(vttTimeToSeconds('00:00:01.500')).toBeCloseTo(1.5);
    expect(vttTimeToSeconds('00:01:00.000')).toBe(60);
    expect(vttTimeToSeconds('00:01:23.456')).toBeCloseTo(83.456);
    expect(vttTimeToSeconds('01:00:00.000')).toBe(3600);
  });
});

describe('parseVtt', () => {
  let tmpFile;

  afterEach(() => {
    if (tmpFile && fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  });

  function writeTmp(content) {
    tmpFile = path.join(os.tmpdir(), `vpos-test-${Date.now()}.vtt`);
    fs.writeFileSync(tmpFile, content, 'utf8');
    return tmpFile;
  }

  test('parses a standard edge-tts VTT file correctly', () => {
    const vtt = `WEBVTT

00:00:00.000 --> 00:00:00.325
The

00:00:00.325 --> 00:00:00.700
Amazon

00:00:00.700 --> 00:00:01.200
rainforest
`;
    const f = writeTmp(vtt);
    const timings = parseVtt(f);

    expect(timings).toHaveLength(3);

    expect(timings[0]).toEqual({ word: 'The',        startTime: 0,     endTime: 0.325 });
    expect(timings[1]).toEqual({ word: 'Amazon',     startTime: 0.325, endTime: 0.700 });
    expect(timings[2]).toEqual({ word: 'rainforest', startTime: 0.700, endTime: 1.200 });
  });

  test('returns empty array for non-existent file', () => {
    expect(parseVtt('/tmp/does-not-exist.vtt')).toEqual([]);
  });

  test('returns empty array for VTT with no cues', () => {
    const f = writeTmp('WEBVTT\n\n');
    expect(parseVtt(f)).toEqual([]);
  });

  test('skips WEBVTT header line without crashing', () => {
    const vtt = `WEBVTT

00:00:00.000 --> 00:00:00.400
Hello
`;
    const f = writeTmp(vtt);
    const timings = parseVtt(f);
    expect(timings).toHaveLength(1);
    expect(timings[0].word).toBe('Hello');
  });

  test('last entry endTime gives total audio duration', () => {
    const vtt = `WEBVTT

00:00:00.000 --> 00:00:00.500
word

00:00:00.500 --> 00:00:04.250
longer
`;
    const f = writeTmp(vtt);
    const timings = parseVtt(f);
    const duration = timings[timings.length - 1].endTime;
    expect(duration).toBeCloseTo(4.25);
  });
});
