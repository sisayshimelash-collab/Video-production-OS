'use strict';
const { parseCards, normalizeSpec, planCardSpecs, buildCardPrompt } = require('./card-spec');
const { planMotion } = require('./motion-pass');
const { STYLES } = require('../editing/edit-style');

const log = { info() {}, warn() {} };

describe('normalizeSpec', () => {
  it('accepts each kind with good data and keeps only the card fields', () => {
    expect(normalizeSpec({ kind: 'big_number', value: '$1,250', label: 'lost', evil: 1 })).toEqual({ kind: 'big_number', value: '$1,250', label: 'lost' });
    expect(normalizeSpec({ kind: 'ring', percent: '8%', label: 'succeed' })).toEqual({ kind: 'ring', percent: 8, label: 'succeed' });
    expect(normalizeSpec({ kind: 'bars', items: [{ label: 'A', value: 3 }, { label: 'B', value: '5' }] }).items).toHaveLength(2);
    expect(normalizeSpec({ kind: 'line', points: [1, 2, 4, 8], from: '2019', to: '2024' }).points).toEqual([1, 2, 4, 8]);
    expect(normalizeSpec({ kind: 'timeline', events: [{ when: '1912', label: 'Sails' }, { when: '1985', label: 'Found' }] }).events).toHaveLength(2);
    expect(normalizeSpec({ kind: 'before_after', before: 'Slow', after: 'Fast' })).toMatchObject({ before: 'Slow', after: 'Fast' });
    expect(normalizeSpec({ kind: 'icon_row', items: ['Money', 'Time'] }).items).toEqual(['Money', 'Time']);
    expect(normalizeSpec({ kind: 'flow', steps: ['Plan', 'Build', 'Ship', 'Learn', 'Extra'] }).steps).toHaveLength(4);
  });
  it('rejects malformed or unknown cards', () => {
    expect(normalizeSpec(null)).toBeNull();
    expect(normalizeSpec({ kind: 'script', code: 'alert(1)' })).toBeNull();
    expect(normalizeSpec({ kind: 'big_number', value: 'lots' })).toBeNull();
    expect(normalizeSpec({ kind: 'ring', percent: 140 })).toBeNull();
    expect(normalizeSpec({ kind: 'bars', items: [{ label: 'A', value: 3 }] })).toBeNull();
    expect(normalizeSpec({ kind: 'line', points: [1, 'x', 3] })).toBeNull();
    expect(normalizeSpec({ kind: 'flow', steps: ['only one'] })).toBeNull();
  });
  it('strips markup and clips long text', () => {
    const s = normalizeSpec({ kind: 'before_after', before: '<img src=x onerror=alert(1)>Slow', after: 'A'.repeat(200) });
    expect(s.before).toBe('Slow');
    expect(s.after.length).toBe(34);
  });
});

describe('parseCards', () => {
  it('reads a bare array, fenced output and {cards:[...]}, and ignores junk', () => {
    expect(parseCards('[{"n":1,"kind":"ring","percent":5}]')).toHaveLength(1);
    expect(parseCards('```json\n[{"n":1}]\n```')).toHaveLength(1);
    expect(parseCards('{"cards":[{"n":1},{"n":2}]}')).toHaveLength(2);
    expect(parseCards('nothing here')).toEqual([]);
    expect(parseCards(null)).toEqual([]);
  });
});

describe('planCardSpecs', () => {
  const scenes = () => [
    { index: 0, text: 'Almost nobody sticks with it for long enough to see the result.', actualDuration: 5 },
    { index: 1, text: 'Revenue grew from 2 million to 9 million over five years.', actualDuration: 6 },
    { index: 2, text: 'Hi.', actualDuration: 1 },
    { index: 3, text: 'Only 8 percent of founders reach profit in year one.', actualDuration: 5 },
  ];
  const model = (arr) => async () => JSON.stringify(arr);

  it('attaches valid specs to eligible scenes only, within the style cap', async () => {
    const sc = scenes();
    const style = { explain: { max: 2, minSeconds: 3 } };
    const r = await planCardSpecs(sc, style, 'key', log, { callModel: model([
      { n: 2, kind: 'line', points: [2, 4, 6, 9], from: 'Y1', to: 'Y5' },
      { n: 3, kind: 'ring', percent: 50 },                // too short: not offered
      { n: 4, kind: 'ring', percent: 8, label: 'profit' }, // already has a rule-based card: not offered
      { n: 1, kind: 'flow', steps: ['a', 'b'] },          // over the cap (the rule card uses one slot)
    ]) });
    expect(sc[1].cardSpec.kind).toBe('line');
    expect(sc[2].cardSpec).toBeUndefined();
    expect(sc[3].cardSpec).toBeUndefined();
    expect(sc[0].cardSpec).toBeUndefined();
    expect(r.made).toBe(1);
  });
  it('does nothing without a key, with bad output, or when the model throws', async () => {
    const style = { explain: { max: 3, minSeconds: 3 } };
    let sc = scenes();
    expect((await planCardSpecs(sc, style, '', log, { callModel: model([]) })).asked).toBe(0);
    await planCardSpecs(sc, style, 'k', log, { callModel: async () => 'not json at all' });
    await planCardSpecs(sc, style, 'k', log, { callModel: async () => { throw new Error('boom'); } });
    expect(sc.some((x) => x.cardSpec)).toBe(false);
  });
  it('prompt carries the scenes and the never-invent rule', () => {
    const p = buildCardPrompt([{ n: 2, i: 1, text: 'Revenue grew', dur: 6 }], 2);
    expect(p).toMatch(/2\. \(6\.0s\) Revenue grew/);
    expect(p).toMatch(/never invent/i);
  });
});

describe('planMotion with AI specs', () => {
  it('turns a scene cardSpec into a viz overlay job over the scene picture', () => {
    const scenes = [{
      index: 0, text: 'Revenue grew from 2 million to 9 million.', actualDuration: 5,
      cardSpec: { kind: 'line', points: [2, 4, 9], from: 'Y1', to: 'Y5' },
      assets: [{ type: 'video', source: 'pexels', localPath: '/x.mp4', duration: 8 }], shots: [],
    }];
    const jobs = planMotion(scenes, STYLES.explainer, 10);
    expect(jobs.find((j) => j.template === 'viz')).toMatchObject({ scope: 'scene', data: { kind: 'line' } });
  });
});

describe('long videos', () => {
  const mk = (i, text) => ({ index: i, text, actualDuration: 8, assets: [{ type: 'video', source: 'pexels', localPath: '/x.mp4', duration: 9 }], shots: [] });
  it('keep a slot for the closing card and use more than 3 cards in a 2-minute video', () => {
    const scenes = [
      mk(0, 'Most people fail, and only 12 percent are still earning after three years.'),
      mk(1, 'If you search for how to get clients, you will find noise.'),
      mk(2, 'Stop chasing every client, build a few strong relationships instead.'),
      mk(3, 'Here are 3 simple steps: pick a niche, build a portfolio, ask for referrals.'),
      mk(4, 'Why they win is hard work, discipline and consistency.'),
      mk(5, 'Here are 3 simple steps: plan, test and ship.'),
      mk(6, 'Plain storytelling with no pattern in it at all.'),
      mk(7, 'More plain storytelling with no pattern in it either.'),
      mk(8, 'Even more plain storytelling here.'),
      mk(9, 'Start today, and a year from now you will be glad you did.'),
    ];
    scenes.forEach((s) => { s.actualDuration = 14; });  // 140s total
    const jobs = planMotion(scenes, { ...STYLES.documentary }, 10).filter((j) => j.scope === 'scene');
    expect(jobs.length).toBeGreaterThan(3);
    expect(jobs[jobs.length - 1].template).toBe('closer');
  });
});

describe('viz icon picker', () => {
  const { pickIcon } = require('./viz-templates');
  it('matches whole word starts: "learn" is not money, privacy is a lock', () => {
    expect(pickIcon('learn')).toBe('idea');
    expect(pickIcon('Privacy')).toBe('lock');
    expect(pickIcon('Marketing videos')).toBe('idea');
    expect(pickIcon('Job displacement')).toBe('people');
    expect(pickIcon('Income')).toBe('money');
    expect(pickIcon('zebra')).toBe('check');
  });
});
