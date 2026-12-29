'use strict';
const { STYLES, resolveStyle, sceneEnergy, shotSecondsFor, hash01 } = require('./edit-style');

describe('resolveStyle', () => {
  it('uses the explicit choice, else infers from the script, defaulting to punchy documentary', () => {
    expect(resolveStyle('kinetic').id).toBe('kinetic');
    expect(resolveStyle('nonsense').id).toBe('documentary');
    expect(resolveStyle(null).id).toBe('documentary');
    expect(resolveStyle(null, { pace: 'slow' }).id).toBe('calm');
    expect(resolveStyle(null, {}, { form: 'motivational' }).id).toBe('kinetic');
    expect(resolveStyle(null, { pace: 'fast' }).id).toBe('kinetic');
    expect(resolveStyle(null, { presetId: 'travel' }).id).toBe('cinematic');
    // how-tos and explainers get animated cards, even under a motivation preset
    expect(resolveStyle(null, { presetId: 'motivation' }, { form: 'how_to' }).id).toBe('explainer');
    expect(resolveStyle(null, {}, { form: 'explainer' }).id).toBe('explainer');
    expect(resolveStyle('kinetic', {}, { form: 'how_to' }).id).toBe('kinetic'); // explicit choice still wins
  });
  it('every style can be reached automatically (no dead rule)', () => {
    const reach = {
      documentary: resolveStyle(null, { presetId: 'finance' }, { form: 'news', pace: 'medium' }),
      kinetic: resolveStyle(null, { presetId: 'motivation' }),
      cinematic: resolveStyle(null, { presetId: 'history', pace: 'slow' }),
      explainer: resolveStyle(null, {}, { form: 'how_to' }),
      calm: resolveStyle(null, { presetId: 'health', pace: 'slow' }),
    };
    for (const [id, got] of Object.entries(reach)) expect(got.id).toBe(id);
    // and Cinematic from a slow story form, from the profile alone
    expect(resolveStyle(null, {}, { form: 'story', pace: 'slow' }).id).toBe('cinematic');
    // a slow script that is not story-like stays Calm
    expect(resolveStyle(null, { presetId: 'general', pace: 'slow' }).id).toBe('calm');
  });
  it('every style is complete', () => {
    for (const s of Object.values(STYLES)) {
      expect(s.shotScale).toBeGreaterThan(0);
      expect(s.transitions.soft.length).toBeGreaterThan(0);
      expect(s.transitions.cutShare + s.transitions.punchyShare).toBeLessThanOrEqual(1);
    }
  });
});

describe('sceneEnergy', () => {
  it('bursts on list openers, speeds up on action, calms quotes and the outro', () => {
    expect(sceneEnergy({ text: 'Number three: the pyramid of Giza.' }, 2, 10)).toBe('burst');
    expect(sceneEnergy({ text: 'First, we need flour.' }, 1, 10)).toBe('burst');
    expect(sceneEnergy({ text: 'The engine exploded on the launch pad.' }, 1, 10)).toBe('fast');
    expect(sceneEnergy({ text: 'He said hello.', intent: 'quote' }, 1, 10)).toBe('calm');
    expect(sceneEnergy({ text: 'Thanks for watching, see you next time.' }, 9, 10)).toBe('calm');
    expect(sceneEnergy({ text: 'The city has a long history.' }, 1, 10)).toBe('normal');
  });
});

describe('shotSecondsFor', () => {
  it('scales by style and energy', () => {
    const d = STYLES.documentary;
    expect(shotSecondsFor(3.2, d, 'normal')).toBeCloseTo(2.88, 2);
    expect(shotSecondsFor(3.2, d, 'burst')).toBe(1.0);
    expect(shotSecondsFor(3.2, d, 'fast')).toBeLessThan(shotSecondsFor(3.2, d, 'normal'));
    expect(shotSecondsFor(3.2, d, 'calm')).toBeGreaterThan(shotSecondsFor(3.2, d, 'normal'));
    expect(shotSecondsFor(3.2, STYLES.kinetic, 'normal')).toBeLessThan(shotSecondsFor(3.2, STYLES.calm, 'normal'));
  });
});

describe('hash01', () => {
  it('is deterministic and spread over 0..1', () => {
    expect(hash01('a', 1)).toBe(hash01('a', 1));
    const v = Array.from({ length: 200 }, (_, i) => hash01('x', i));
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0); expect(Math.max(...v)).toBeLessThan(1);
    expect(v.filter((x) => x < 0.5).length).toBeGreaterThan(70);
  });
});
