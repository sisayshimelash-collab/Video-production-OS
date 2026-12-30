'use strict';

process.env.VPOS_TTS_PROVIDER = process.env.VPOS_TTS_PROVIDER || 'mock';

const {
  generateCreativeBrief,
  heuristicBrief,
  classifyPreset,
  briefFromModelOutput,
  extractJson,
  ALLOWED_VOICES,
} = require('./creative-brief.service');
const { PRESETS } = require('./style-presets');
const { isValidMode } = require('../../config/modes.config');

const log = { debug() {}, info() {}, warn() {}, error() {} };
const long = (s) => Array(40).fill(s).join(' '); // > 170 words => long-form

describe('presets are internally valid', () => {
  it.each(Object.values(PRESETS))('$id uses a real mode, caption style and voice', (p) => {
    expect(isValidMode(p.videoMode)).toBe(true);
    expect(['classic', 'karaoke', 'pop']).toContain(p.captionStyle);
    expect(ALLOWED_VOICES).toContain(p.voice);
  });
});

describe('classifyPreset (offline)', () => {
  it('detects niches from vocabulary', () => {
    expect(classifyPreset('The Roman empire fell after a century of war under the emperor.')).toBe('history');
    expect(classifyPreset('Inflation hit the stock market and investors moved their money to crypto.')).toBe('finance');
    expect(classifyPreset('Police opened an investigation after the suspect went missing; the case is unsolved.')).toBe('true_crime');
    expect(classifyPreset('AI and machine learning are changing software and the chip industry.')).toBe('tech');
  });
  it('stays general with weak signal', () => {
    expect(classifyPreset('Today we talk about my favourite bakery in town.')).toBe('general');
  });
  it('does not match substrings (ai in "said", ad in "had")', () => {
    expect(classifyPreset('She said that he had a plan and then said it again.')).toBe('general');
  });
});

describe('heuristicBrief', () => {
  it('long scripts use the preset mode; short scripts become Shorts', () => {
    const longB = heuristicBrief(long('The Roman empire and its emperor fought a long war in the century before.'));
    expect(longB).toMatchObject({ presetId: 'history', format: 'long', videoMode: 'documentary', source: 'heuristic' });
    const shortB = heuristicBrief('Discipline beats motivation. Build a habit and focus on your goal every day.');
    expect(shortB).toMatchObject({ format: 'short', videoMode: 'short' });
  });
  it('a preset whose default is short (motivation) maps to explainer for long scripts', () => {
    const b = heuristicBrief(long('Discipline and habit and focus and mindset build success and confidence.'));
    expect(b.presetId).toBe('motivation');
    expect(b.videoMode).toBe('explainer');
  });
});

describe('model output handling', () => {
  const script = long('The Roman empire and its emperor fought a long war.');

  it('extracts JSON from fenced output', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('nope')).toBeNull();
    expect(extractJson('{bad json}')).toBeNull();
  });

  it('accepts valid fields and overrides preset defaults', () => {
    const b = briefFromModelOutput({
      presetId: 'science', topic: 'Rome', title: 'How Rome Fell', tone: 'grave', pace: 'fast',
      captionStyle: 'pop', voice: 'en-US-JennyNeural', musicMood: 'epic',
      keywordGuidance: 'Use maps and ruins.',
    }, script);
    expect(b).toMatchObject({ presetId: 'science', pace: 'fast', captionStyle: 'pop', voice: 'en-US-JennyNeural', source: 'ai' });
    expect(b.keywordGuidance).toContain('Use maps and ruins.');
    expect(b.keywordGuidance).toContain(PRESETS.science.keywordGuidance);
  });

  it('rejects hallucinated enum values and falls back to preset/heuristic', () => {
    const b = briefFromModelOutput({ presetId: 'cooking', pace: 'ludicrous', captionStyle: 'rainbow', voice: 'en-US-Evil' }, script);
    expect(b.presetId).toBe('history'); // classified from script
    expect(b.captionStyle).toBe('classic');
    expect(ALLOWED_VOICES).toContain(b.voice);
    expect(['slow', 'medium', 'fast']).toContain(b.pace);
  });

  it('returns null for non-objects', () => {
    expect(briefFromModelOutput(null, script)).toBeNull();
  });
});

describe('generateCreativeBrief', () => {
  const script = long('The Roman empire and its emperor fought a long war.');

  it('uses the model when available', async () => {
    const callModel = async () => JSON.stringify({ presetId: 'history', title: 'Rome', keywordGuidance: 'maps' });
    const b = await generateCreativeBrief(script, 'key', log, { callModel });
    expect(b.source).toBe('ai');
  });

  it('falls back to heuristic on model error, garbage, or no key', async () => {
    const boom = async () => { throw new Error('429'); };
    const junk = async () => 'I cannot help with that';
    expect((await generateCreativeBrief(script, 'key', log, { callModel: boom })).source).toBe('heuristic');
    expect((await generateCreativeBrief(script, 'key', log, { callModel: junk })).source).toBe('heuristic');
    let called = false;
    const spy = async () => { called = true; return '{}'; };
    expect((await generateCreativeBrief(script, '', log, { callModel: spy })).source).toBe('heuristic');
    expect(called).toBe(false);
  });
});
