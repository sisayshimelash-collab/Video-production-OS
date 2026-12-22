'use strict';
const { planShots, paceToShotSeconds } = require('./shot-planner');

const TEXT = 'The rocket stood on the pad. Engineers checked every valve twice, then waited. ' +
  'At dawn the countdown began, and the whole crowd went quiet. Nothing could stop it now.';

describe('paceToShotSeconds', () => {
  it('maps pace names', () => {
    expect(paceToShotSeconds('fast')).toBeLessThan(paceToShotSeconds('normal'));
    expect(paceToShotSeconds('calm')).toBeGreaterThan(paceToShotSeconds('normal'));
    expect(paceToShotSeconds('medium')).toBe(paceToShotSeconds('normal'));
    expect(paceToShotSeconds('nonsense')).toBe(paceToShotSeconds('normal'));
  });
});

describe('planShots', () => {
  it('returns nothing without a duration', () => {
    expect(planShots({ text: 'hi' })).toEqual([]);
  });

  it('keeps a short scene as one shot', () => {
    const shots = planShots({ text: 'Short line.', actualDuration: 3 }, { shotSeconds: 3.2 });
    expect(shots).toHaveLength(1);
    expect(shots[0]).toMatchObject({ start: 0, end: 3 });
  });

  it('cuts a long scene into shots that tile the whole duration', () => {
    const shots = planShots({ text: TEXT, actualDuration: 20 }, { shotSeconds: 3.2 });
    expect(shots.length).toBeGreaterThanOrEqual(5);
    expect(shots[0].start).toBe(0);
    expect(shots[shots.length - 1].end).toBe(20);
    for (let i = 1; i < shots.length; i++) expect(shots[i].start).toBeCloseTo(shots[i - 1].end, 5);
    const sum = shots.reduce((a, s) => a + s.duration, 0);
    expect(sum).toBeCloseTo(20, 2);
  });

  it('never makes a shot shorter than the minimum', () => {
    for (const d of [4.4, 7.7, 12.3, 30]) {
      const shots = planShots({ text: TEXT, actualDuration: d }, { shotSeconds: 2.2 });
      for (const s of shots) expect(s.duration).toBeGreaterThanOrEqual(1.39);
    }
  });

  it('faster pace gives more shots', () => {
    const fast = planShots({ text: TEXT, actualDuration: 20 }, { shotSeconds: 2.2 });
    const calm = planShots({ text: TEXT, actualDuration: 20 }, { shotSeconds: 4.5 });
    expect(fast.length).toBeGreaterThan(calm.length);
  });

  it('prefers cutting at a sentence end near the ideal time', () => {
    // two clear sentences, ideal cut (50%) is right after the first one
    const scene = { text: 'One two three four five six. Seven eight nine ten eleven twelve.', actualDuration: 6 };
    const shots = planShots(scene, { shotSeconds: 3 });
    expect(shots).toHaveLength(2);
    expect(shots[0].text).toBe('One two three four five six.');
    expect(shots[1].text).toBe('Seven eight nine ten eleven twelve.');
  });

  it('uses real word timings when supplied', () => {
    const words = 'alpha beta gamma. delta epsilon zeta.'.split(' ');
    const timed = words.map((w, i) => ({ text: w, start: i * 1, end: i * 1 + 0.9 }));
    // sentence break after word 3 (end 2.9)
    const shots = planShots({ text: words.join(' '), words: timed, actualDuration: 6 }, { shotSeconds: 3 });
    expect(shots).toHaveLength(2);
    expect(shots[0].end).toBeCloseTo(2.9, 1);
  });

  it('caps the shot count', () => {
    const shots = planShots({ text: TEXT, actualDuration: 600 }, { shotSeconds: 2 });
    expect(shots.length).toBeLessThanOrEqual(14);
  });
});
