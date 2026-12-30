'use strict';

const { generateScriptProfile, heuristicProfile, heuristicIntent, detectForm, profileFromModelOutput, buildProfilePrompt, hasStat, properNouns, FORMS, INTENTS } = require('./script-profile.service');

const log = { debug() {}, info() {}, warn() {}, error() {} };
const scenesOf = (script) => script.split(/(?<=[.!?])\s+/).map((text, i) => ({ index: i, text }));

describe('heuristic form detection', () => {
  const cases = [
    ['list', 'Number 5: the cheapest car. Number 4: the fastest car. Number 3: the safest car. Number 2: the biggest car. Number 1: the best car.'],
    ['story', 'Once upon a time, in 1850, a girl named Mary Smith lived in London. She was born poor and had nothing. One day she decided to leave.'],
    ['motivational', 'You can do this. Never give up on your dreams. Your mindset is your power. Keep going, you will rise.'],
    ['how_to', 'Step 1. Take two eggs. Add the flour. Mix well. Pour it into the pan. Make sure the heat is low.'],
    ['news', 'Officials announced the new policy this week. According to a government statement, police said the report is accurate. Authorities reported the figures yesterday.'],
    ['opinion', 'Honestly, I think this movie is overrated. In my opinion the ending fails. I believe the review scores are inflated.'],
  ];
  it.each(cases)('detects %s', (form, script) => {
    expect(detectForm(script, scenesOf(script))).toBe(form);
  });
  it('defaults to explainer and always returns a known form', () => {
    expect(FORMS).toContain(detectForm('Hello.', scenesOf('Hello.')));
  });
});

describe('heuristic scene intent', () => {
  const t = (text) => heuristicIntent(text);
  it.each([
    ['Napoleon Bonaparte lost at Waterloo in 1815.', 'event'],
    ['Prices rose 40% in two years.', 'data'],
    ['Sales fell from 5 to 3 units.', 'data'],
    ['As Churchill said, "We shall never surrender," in Parliament.', 'quote'],
    ['Fear can stop you from living.', 'emotion'],
    ['Mix the flour and water.', 'action'],
    ['Dr. Jane Goodall studied chimpanzees.', 'person'],
    ['Freedom is an idea people fight for.', 'concept'],
    ['It was a quiet afternoon.', 'object'],
  ])('%s -> %s', (text, intent) => expect(t(text).intent).toBe(intent));

  it('does not count years or list markers as statistics', () => {
    expect(hasStat('In 1815 it happened')).toBe(false);
    expect(hasStat('Number 3: the best car')).toBe(false);
    expect(hasStat('It cost $5 million')).toBe(true);
  });
  it('finds names at sentence start and mid-sentence, not stopwords', () => {
    expect(properNouns('Napoleon Bonaparte lost at Waterloo.')).toEqual(['Napoleon Bonaparte', 'Waterloo']);
    expect(properNouns('The Roman Empire fell.')).toEqual(['Roman Empire']);
  });
});

describe('profileFromModelOutput', () => {
  const scenes = scenesOf('Napoleon lost at Waterloo. Prices rose 40% in two years. Fear can stop you.');
  const raw = {
    form: 'story', tone: 'serious and dramatic', pace: 'slow', audience: 'history fans',
    scenes: [{ n: 1, intent: 'event', subject: 'Battle of Waterloo', confidence: 0.9 }, { n: 2, intent: 'bogus', subject: 'x' }],
  };
  it('keeps valid AI calls, fills invalid/missing scenes heuristically, validates enums', () => {
    const p = profileFromModelOutput(raw, '', scenes);
    expect(p).toMatchObject({ form: 'story', pace: 'slow', source: 'ai', captionStyle: 'classic' });
    expect(p.scenes[0]).toMatchObject({ intent: 'event', subject: 'Battle of Waterloo', confidence: 0.9 });
    expect(p.scenes[1].intent).toBe('data');     // model's "bogus" rejected -> heuristic
    expect(p.scenes[2].intent).toBe('emotion');  // model skipped it -> heuristic
    for (const s of p.scenes) expect(INTENTS).toContain(s.intent);
  });
  it('rejects unusable output', () => {
    expect(profileFromModelOutput({ form: 'nonsense' }, '', scenes)).toBeNull();
    expect(profileFromModelOutput(null, '', scenes)).toBeNull();
  });
  it('clamps confidence and fixes pace', () => {
    const p = profileFromModelOutput({ form: 'list', pace: 'warp', scenes: [{ n: 1, intent: 'object', confidence: 9 }] }, '', scenes);
    expect(p.pace).toBe('fast');
    expect(p.scenes[0].confidence).toBe(1);
    expect(p.captionStyle).toBe('pop');
  });
});

describe('generateScriptProfile', () => {
  const script = 'Prices rose 40% in two years. Fear can stop you from living. Mix the flour and water.';
  const scenes = scenesOf(script);

  it('uses the model when it answers well and the prompt lists every scene', async () => {
    const callModel = jest.fn().mockResolvedValue('```json\n' + JSON.stringify({ form: 'explainer', scenes: [{ n: 1, intent: 'data', subject: null, confidence: 0.9 }] }) + '\n```');
    const p = await generateScriptProfile(script, scenes, 'k', log, { callModel });
    expect(p.source).toBe('ai');
    const prompt = callModel.mock.calls[0][0];
    expect(prompt).toContain('1. Prices rose 40%');
    expect(prompt).toContain('3. Mix the flour');
    expect(prompt).toMatch(/Never invent people or places/);
  });

  it.each([
    ['no key', '', jest.fn()],
    ['throws', 'k', jest.fn().mockRejectedValue(new Error('503'))],
    ['garbage', 'k', jest.fn().mockResolvedValue('I cannot help')],
    ['bad form', 'k', jest.fn().mockResolvedValue('{"form":"poem"}')],
  ])('falls back to heuristics: %s', async (_n, key, callModel) => {
    const p = await generateScriptProfile(script, scenes, key, log, { callModel });
    expect(p.source).toBe('heuristic');
    expect(p.scenes).toHaveLength(3);
  });

  it('handles empty scenes', async () => {
    const p = await generateScriptProfile('x', [], 'k', log, { callModel: jest.fn() });
    expect(p.scenes).toEqual([]);
  });

  it('prompt caps very long scene lists', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ index: i, text: `Scene ${i}.` }));
    expect(buildProfilePrompt('x', many)).not.toContain('121. ');
  });
});
