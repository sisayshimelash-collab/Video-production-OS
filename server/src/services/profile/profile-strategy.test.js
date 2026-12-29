'use strict';

const { buildGuidance, applyProfileToBrief, extractStatToken, planIntentCards, buildIntentCardAsset, FORM_GUIDANCE } = require('./profile-strategy');

const sc = (text, intent, extra = {}) => ({ index: 0, text, intent, intentConfidence: 0.8, presetId: 'finance', visualContract: { visualPrimitive: 'stock' }, ...extra });

describe('extractStatToken', () => {
  it.each([
    ['Prices rose 40% in two years.', '40%'],
    ['It grew by 12 percent last year.', '12%'],
    ['The company is worth $2.5 trillion.', '$2.5 trillion'],
    ['About 5 million people watched.', '5 million'],
    ['Nothing numeric here.', null],
    ['In 1815 it happened.', null],
  ])('%s -> %s', (text, tok) => expect(extractStatToken(text)).toBe(tok));
});

describe('buildGuidance', () => {
  const profile = {
    form: 'story', tone: 'serious and dramatic',
    scenes: [
      { index: 0, intent: 'person', subject: 'Napoleon Bonaparte', confidence: 0.9 },
      { index: 1, intent: 'object', subject: null, confidence: 0.9 },     // nothing specific -> omitted
      { index: 2, intent: 'place', subject: 'Waterloo', confidence: 0.3 }, // low confidence -> omitted
      { index: 3, intent: 'data', subject: null, confidence: 0.8 },
    ],
  };
  it('combines form guidance, tone and confident per-scene intents (1-based scene numbers)', () => {
    const g = buildGuidance(profile);
    expect(g).toContain(FORM_GUIDANCE.story);
    expect(g).toContain('Tone: serious and dramatic');
    expect(g).toContain('Scene 1 (person: Napoleon Bonaparte)');
    expect(g).toContain('Scene 4 (data)');
    expect(g).not.toContain('Waterloo');
    expect(g).not.toContain('Scene 2');
  });
  it('is bounded and safe without a profile', () => {
    expect(buildGuidance(null)).toBe('');
    const big = { form: 'list', scenes: Array.from({ length: 300 }, (_, i) => ({ index: i, intent: 'person', subject: 'Some Person Name Here', confidence: 1 })) };
    expect(buildGuidance(big).length).toBeLessThanOrEqual(1500);
  });
});

describe('applyProfileToBrief', () => {
  it('overrides caption style and pace, keeps explicit brief values, records the form', () => {
    const b = applyProfileToBrief({ presetId: 'finance', captionStyle: 'classic', pace: 'medium', tone: 'calm' }, { form: 'list', captionStyle: 'pop', pace: 'fast', tone: 'x', audience: 'investors' });
    expect(b).toMatchObject({ presetId: 'finance', captionStyle: 'pop', pace: 'fast', tone: 'calm', audience: 'investors', contentForm: 'list' });
    expect(applyProfileToBrief(null, {})).toBeNull();
  });
});

describe('planIntentCards', () => {
  const mk = (n, f) => Array.from({ length: n }, (_, i) => ({ ...sc(`Plain scene ${i}.`, 'object'), index: i, ...(f ? f(i) : {}) }));

  it('turns data scenes into stat cards and abstract scenes into concept cards, capped and never adjacent', () => {
    const scenes = mk(10, (i) => (i % 2 === 1 ? { text: `Revenue rose ${i}0% this year.`, intent: 'data' } : i === 4 ? { intent: 'concept', intentSubject: 'Compound Growth' } : {}));
    const plan = planIntentCards(scenes);
    expect(plan.length).toBeLessThanOrEqual(2); // 20% of 10
    for (let i = 1; i < plan.length; i++) expect(plan[i].sceneIndex - plan[i - 1].sceneIndex).toBeGreaterThanOrEqual(2);
    expect(plan.every((p) => p.kind === 'stat')).toBe(true); // data outranks concept
    expect(plan[0].headline).toMatch(/%$/);
  });

  it('concept cards need nothing real to show, are never the first scene, and respect skip + existing graphics', () => {
    const scenes = mk(8, (i) => ({ intent: 'concept', intentSubject: `Idea ${i}` }));
    scenes[3].entityDetection = { entities: [{ name: 'X' }] };
    scenes[5].visualContract = { visualPrimitive: 'stat_card' };
    const plan = planIntentCards(scenes, { skip: new Set([2]) });
    expect(plan.every((p) => p.kind === 'concept')).toBe(true);
    const idx = plan.map((p) => p.sceneIndex);
    expect(idx).not.toContain(0);
    expect(idx).not.toContain(2);
    expect(idx).not.toContain(3);
    expect(idx).not.toContain(5);
  });

  it('ignores low-confidence calls and short videos', () => {
    expect(planIntentCards(mk(10, () => ({ text: 'Up 40% now.', intent: 'data', intentConfidence: 0.3 })))).toEqual([]);
    expect(planIntentCards(mk(3, () => ({ text: 'Up 40% now.', intent: 'data' })))).toEqual([]);
    expect(planIntentCards(undefined)).toEqual([]);
  });

  it('builds a text_card asset with the headline, the sentence as subline, and the preset palette', () => {
    const a = buildIntentCardAsset(sc('Revenue rose 40% this year.', 'data'), { kind: 'stat', headline: '40%' });
    expect(a).toMatchObject({ type: 'primitive', primitive: 'text_card', source: 'intent_card', fallbackReason: 'intent_stat', componentData: { headline: '40%', subline: 'Revenue rose 40% this year.' } });
    expect(a.componentData.palette.accent).toBeTruthy();
    const c = buildIntentCardAsset(sc('Growth compounds.', 'concept'), { kind: 'concept', headline: 'Growth compounds' });
    expect(c.componentData.subline).toBe(''); // headline already says it
  });
});

describe('concept cards ignore an ungrounded model "subject"', () => {
  const mk = (i, intentSubject) => ({ index: i, text: i === 2 ? 'Welcome to the age of Artificial Intelligence.' : `Scene number ${i} talks about something else entirely.`, intent: i === 2 ? 'concept' : 'object', intentConfidence: 0.9, intentSubject, keywords: ['welcome', 'artificial', 'intelligence'] });
  it('uses the narration\'s words when the subject is a picture description', () => {
    const scenes = [0, 1, 2, 3, 4].map((i) => mk(i, i === 2 ? 'artificial intelligence text and digital graphics' : undefined));
    const plan = planIntentCards(scenes, { maxShare: 0.5 });
    expect(plan).toHaveLength(1);
    expect(plan[0].headline).toBe('Artificial Intelligence');
  });
  it('keeps a subject made of the narration\'s own words', () => {
    const scenes = [0, 1, 2, 3, 4].map((i) => mk(i, i === 2 ? 'artificial intelligence' : undefined));
    expect(planIntentCards(scenes, { maxShare: 0.5 })[0].headline).toBe('artificial intelligence');
  });
});
