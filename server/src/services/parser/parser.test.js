'use strict';

const {
  parseScript,
  extractKeywords,
  estimateDuration,
  splitLongText,
  inferTitle,
} = require('./parser.service');

describe('parseScript — input validation', () => {
  test('throws ParseError for null input', () => {
    expect(() => parseScript(null)).toThrow('Script must be a non-empty string');
  });

  test('throws ParseError for empty string', () => {
    expect(() => parseScript('')).toThrow('Script must be a non-empty string');
  });

  test('throws ParseError for too-short script', () => {
    expect(() => parseScript('Hi')).toThrow('Script is too short');
  });
});

describe('parseScript — paragraph-split scripts', () => {
  test('splits a two-paragraph script into two scenes', () => {
    const script = `
The ocean covers more than seventy percent of our planet.
It is the source of most of the oxygen we breathe.

Deep in the ocean, creatures live without any sunlight.
These organisms have adapted to extreme pressure and cold.
    `.trim();

    const result = parseScript(script);
    expect(result.scenes.length).toBe(2);
    expect(result.scenes[0].index).toBe(0);
    expect(result.scenes[1].index).toBe(1);
  });

  test('each scene has required fields', () => {
    const script = `The moon controls ocean tides through gravity.\n\nAncient sailors used the stars for navigation across the seas.`;
    const result = parseScript(script);

    for (const scene of result.scenes) {
      expect(scene).toHaveProperty('index');
      expect(scene).toHaveProperty('text');
      expect(scene).toHaveProperty('visualPrompt');
      expect(scene).toHaveProperty('durationHint');
      expect(scene).toHaveProperty('keywords');
      expect(scene).toHaveProperty('assets');
      expect(scene).toHaveProperty('audioPath');
      expect(scene).toHaveProperty('audioTimings');
    }
  });
});

describe('parseScript — explicit marker scripts', () => {
  test('splits on [SCENE] markers', () => {
    const script = `
[SCENE 1]
The Amazon rainforest produces twenty percent of the world's oxygen.

[SCENE 2]
Deforestation threatens millions of species every year.

[SCENE 3]
Conservation efforts are making a difference in protected areas.
    `.trim();

    const result = parseScript(script);
    expect(result.scenes.length).toBe(3);
  });
});

describe('parseScript — prose fallback', () => {
  test('handles a single-block prose script by splitting into sentence groups', () => {
    const script =
      'Artificial intelligence is transforming industries worldwide. ' +
      'Machine learning models can now recognize images better than humans. ' +
      'Natural language processing enables computers to understand speech. ' +
      'These technologies are being applied in healthcare, finance, and education.';

    const result = parseScript(script);
    expect(result.scenes.length).toBeGreaterThanOrEqual(1);
    expect(result.totalDurationHint).toBeGreaterThan(0);
  });
});

describe('parseScript — manifest output', () => {
  test('returns a title, scenes array, and totalDurationHint', () => {
    const script = `Space exploration has revealed wonders beyond our atmosphere.\n\nThe James Webb telescope has captured images of galaxies billions of light years away.`;
    const result = parseScript(script);

    expect(result).toHaveProperty('title');
    expect(result).toHaveProperty('scenes');
    expect(result).toHaveProperty('totalDurationHint');
    expect(Array.isArray(result.scenes)).toBe(true);
    expect(typeof result.totalDurationHint).toBe('number');
  });

  test('totalDurationHint is the sum of all scene durationHints', () => {
    const script = `The sun is a star at the center of our solar system.\n\nEight planets orbit the sun at different distances.`;
    const result = parseScript(script);
    const expectedTotal = result.scenes.reduce((sum, s) => sum + s.durationHint, 0);
    expect(result.totalDurationHint).toBe(expectedTotal);
  });
});

describe('extractKeywords', () => {
  test('returns meaningful words, excluding stop words', () => {
    const keywords = extractKeywords('The ocean is a vast and mysterious place full of creatures');
    expect(keywords).not.toContain('the');
    expect(keywords).not.toContain('and');
    expect(keywords).not.toContain('is');
    expect(keywords.length).toBeGreaterThan(0);
  });

  test('limits output to maxKeywords', () => {
    const keywords = extractKeywords('ocean waves water fish coral reef deep dark cold temperature pressure', 3);
    expect(keywords.length).toBeLessThanOrEqual(3);
  });
});

describe('estimateDuration', () => {
  test('returns at least MIN_SCENE_DURATION for very short text', () => {
    expect(estimateDuration('Hi there')).toBeGreaterThanOrEqual(3);
  });

  test('returns more seconds for longer text', () => {
    const short = estimateDuration('Hello world');
    const long = estimateDuration(
      'This is a much longer sentence with many more words that should take considerably more time to narrate.'
    );
    expect(long).toBeGreaterThan(short);
  });
});

describe('splitLongText', () => {
  test('keeps short text as single chunk', () => {
    const chunks = splitLongText('Short text here.', 50);
    expect(chunks).toHaveLength(1);
  });

  test('splits long text at sentence boundaries', () => {
    const longText = Array(20).fill('This is a sentence.').join(' ');
    const chunks = splitLongText(longText, 10);
    expect(chunks.length).toBeGreaterThan(1);
  });
});

describe('inferTitle', () => {
  test('extracts first sentence as title', () => {
    const title = inferTitle('Climate change is accelerating. Scientists warn of tipping points.');
    expect(title).toBe('Climate change is accelerating');
  });

  test('truncates very long first sentences', () => {
    const longSentence = 'A'.repeat(200);
    const title = inferTitle(longSentence);
    expect(title.length).toBeLessThanOrEqual(80);
  });
});
