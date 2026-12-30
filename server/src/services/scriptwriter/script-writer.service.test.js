'use strict';

const { generateScript, cleanScript, splitModelOutput, resolveLength, buildScriptPrompt, normalizeTopic } = require('./script-writer.service');
const { getPreset } = require('../brief/style-presets');

const log = { debug() {}, info() {}, warn() {}, error() {} };
const body = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ') + '.';
const meta = '\n###META###\n{"title":"Why Rome Fell","description":"A look at it.","tags":["rome","history"]}';

describe('resolveLength', () => {
  it('short = ~150 words; long clamps minutes 1..20 and defaults sensibly', () => {
    expect(resolveLength({ format: 'short' })).toMatchObject({ format: 'short', targetWords: 150 });
    expect(resolveLength({ minutes: 8 })).toMatchObject({ format: 'long', targetWords: 1200 });
    expect(resolveLength({ minutes: 999 }).minutes).toBe(20);
    expect(resolveLength({ minutes: -3 }).minutes).toBe(5);
    expect(resolveLength({}).minutes).toBe(5);
  });
});

describe('cleanScript', () => {
  it('keeps only spoken narration', () => {
    const raw = [
      '# Why Rome Fell', '**Narrator:** In 476, an empire ended.', '[SFX: drums]', 'Scene 1:', '- It had lasted _centuries_ 🏛️.',
      'Armies [B-ROLL: legions] marched.', '', '', '```', 'Final line.',
    ].join('\n');
    const out = cleanScript(raw);
    expect(out).toBe('In 476, an empire ended.\n\nIt had lasted centuries.\nArmies marched.\n\nFinal line.');
  });
  it('is safe on empty input', () => {
    expect(cleanScript(null)).toBe('');
  });
});

describe('splitModelOutput', () => {
  it('separates script and metadata; tolerates bad metadata', () => {
    const ok = splitModelOutput(`Hello there world.${meta}`);
    expect(ok.script).toBe('Hello there world.');
    expect(ok.meta).toMatchObject({ title: 'Why Rome Fell', tags: ['rome', 'history'] });
    expect(splitModelOutput('Text only.\n###META###\nnot json').meta).toBeNull();
    expect(splitModelOutput('Text only.').meta).toBeNull();
  });
});

describe('buildScriptPrompt', () => {
  it('states the safety rules and length, and only narration output', () => {
    const p = buildScriptPrompt({ topic: 'Rome', preset: getPreset('history'), length: resolveLength({ minutes: 4 }), tone: null });
    expect(p).toContain('about 600 words');
    expect(p).toMatch(/Do NOT invent statistics/);
    expect(p).toMatch(/attribute it by full name/);
    expect(p).toMatch(/Output ONLY the words the narrator will say/);
  });
});

describe('generateScript', () => {
  it('rejects bad topics and a missing key (this feature needs the model)', async () => {
    await expect(generateScript({ topic: ' ' }, 'k', log)).rejects.toThrow(/topic/i);
    await expect(generateScript({ topic: 'Roman Empire' }, '', log)).rejects.toThrow(/Gemini API key/);
    expect(() => normalizeTopic(42)).toThrow();
  });

  it('returns script + metadata + estimates, picking a preset from the topic', async () => {
    const callModel = jest.fn().mockResolvedValue(body(600) + meta);
    const r = await generateScript({ topic: 'How the Roman Empire and its emperors and legions fell in war', minutes: 4 }, 'k', log, { callModel });
    expect(r).toMatchObject({ presetId: 'history', format: 'long', wordCount: 600, estimatedSeconds: 240, title: 'Why Rome Fell', tags: ['rome', 'history'] });
    expect(callModel).toHaveBeenCalledTimes(1);
    expect(callModel.mock.calls[0][0]).toContain('TOPIC: How the Roman Empire');
  });

  it('honours an explicit preset and short format', async () => {
    const callModel = jest.fn().mockResolvedValue(body(140));
    const r = await generateScript({ topic: 'Compound interest', format: 'short', presetId: 'finance' }, 'k', log, { callModel });
    expect(r).toMatchObject({ presetId: 'finance', format: 'short', title: 'Compound interest' });
  });

  it('retries once when output is off-length, then succeeds', async () => {
    const callModel = jest.fn().mockResolvedValueOnce(body(10)).mockResolvedValueOnce(body(150));
    const r = await generateScript({ topic: 'Black holes', format: 'short' }, 'k', log, { callModel });
    expect(r.wordCount).toBe(150);
    expect(callModel).toHaveBeenCalledTimes(2);
  });

  it('survives one model failure, but gives a friendly error after two', async () => {
    const flaky = jest.fn().mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce(body(150));
    await expect(generateScript({ topic: 'Black holes', format: 'short' }, 'k', log, { callModel: flaky })).resolves.toBeTruthy();
    const dead = jest.fn().mockRejectedValue(new Error('boom: secret detail'));
    await expect(generateScript({ topic: 'Black holes', format: 'short' }, 'k', log, { callModel: dead })).rejects.toThrow(/try again/i);
    await expect(generateScript({ topic: 'Black holes', format: 'short' }, 'k', log, { callModel: dead })).rejects.not.toThrow(/secret/);
  });
});
