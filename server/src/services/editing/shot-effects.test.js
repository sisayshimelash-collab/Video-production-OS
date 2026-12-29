'use strict';
const { planShotEffects, fxFilter, clampTransition } = require('./shot-effects');
const { STYLES } = require('./edit-style');

const mkScenes = () => Array.from({ length: 6 }, (_, si) => ({
  index: si, energy: si === 2 ? 'burst' : 'normal',
  shots: Array.from({ length: 6 }, (_, k) => ({ index: k, duration: 1.6, text: k % 3 === 0 ? 'In 1969 it grew 40%' : 'and then it ended' })),
}));

describe('per-script variety', () => {
  const withText = (t) => mkScenes().map((sc, i) => ({ ...sc, text: `${t} scene ${i}` }));
  const sig = (sc) => JSON.stringify(sc.map((x) => x.shots.map((s) => [s.fx, s.transitionOut && s.transitionOut.name])));
  it('different scripts with the same shape get a different edit; the same script never changes', () => {
    const a = withText('alpha'); const b = withText('bravo'); const a2 = withText('alpha');
    planShotEffects(a, STYLES.kinetic); planShotEffects(b, STYLES.kinetic); planShotEffects(a2, STYLES.kinetic);
    expect(sig(a)).toBe(sig(a2));
    expect(sig(a)).not.toBe(sig(b));
    expect(a[0].fxSeed).toBeTruthy();
  });
});

describe('planShotEffects', () => {
  it('is deterministic and follows the style mix', () => {
    const a = mkScenes(); const b = mkScenes();
    const sa = planShotEffects(a, STYLES.documentary); planShotEffects(b, STYLES.documentary);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(sa.cuts).toBeGreaterThan(sa.punchy);
    expect(sa.cuts + sa.soft + sa.punchy).toBe(6 * 5);
    expect(a[0].shots[5].transitionOut).toBeUndefined();
  });
  it('kinetic is busier than calm', () => {
    const k = planShotEffects(mkScenes(), STYLES.kinetic); const c = planShotEffects(mkScenes(), STYLES.calm);
    expect(k.punchy + k.punch + k.flash).toBeGreaterThan(c.punchy + c.punch + c.flash);
    expect(c.shake + c.flash + c.punchy).toBe(0);
  });
  it('every transition fits inside its neighbours', () => {
    const sc = mkScenes(); sc[0].shots[1].duration = 0.5;
    planShotEffects(sc, STYLES.cinematic);
    sc.forEach((s) => s.shots.slice(0, -1).forEach((sh, k) => {
      const room = (Math.min(sh.duration, s.shots[k + 1].duration) - 0.2) / 2;
      expect(sh.transitionOut.dur).toBeLessThanOrEqual(Math.max(0.04, room) + 1e-6);
    }));
  });
});

describe('fxFilter / clampTransition', () => {
  it('builds filters only for requested effects', () => {
    expect(fxFilter(null, 1280, 720)).toBe('');
    expect(fxFilter({}, 1280, 720)).toBe('');
    expect(fxFilter({ punch: 0.1 }, 1280, 720)).toMatch(/scale=.*eval=frame.*crop=1280:720/);
    expect(fxFilter({ flash: 0.3 }, 1280, 720)).toMatch(/eq=brightness/);
  });
  it('turns an impossible transition into a cut', () => {
    expect(clampTransition({ name: 'zoomin', dur: 0.3 }, 0.25, 2).kind).toBe('cut');
  });
});


describe('camera moves on one-picture scenes', () => {
  const { STYLES } = require('./edit-style');
  const video = { type: 'video', source: 'pexels', localPath: '/x.mp4' };
  const mk = (n, asset) => Array.from({ length: n }, (_, i) => ({ index: i, text: `scene ${i}`, actualDuration: 3, assets: [asset] }));

  it('plans a scene-level move for stock video, never for stills or locked sources', () => {
    const scenes = mk(40, video);
    const stills = mk(40, { type: 'image', source: 'pexels' });
    const locked = mk(40, { type: 'video', source: 'web_source' });
    planShotEffects(scenes, STYLES.cinematic); planShotEffects(stills, STYLES.cinematic); planShotEffects(locked, STYLES.cinematic);
    expect(scenes.filter((s) => s.cam).length).toBeGreaterThan(5);
    expect(stills.some((s) => s.cam)).toBe(false);
    expect(locked.some((s) => s.cam)).toBe(false);
    for (const s of scenes.filter((x) => x.cam)) expect(['push', 'pull', 'pan_l', 'pan_r', 'tilt_up', 'tilt_down', 'roll']).toContain(s.cam.cam);
  });
  it('skips scenes that are too short and clears an old plan on re-plan', () => {
    const scenes = mk(10, video).map((s) => ({ ...s, actualDuration: 0.8 }));
    planShotEffects(scenes, STYLES.cinematic);
    expect(scenes.some((s) => s.cam)).toBe(false);
    const again = mk(1, video); again[0].cam = { cam: 'push' }; again[0].actualDuration = 0.5;
    planShotEffects(again, STYLES.cinematic);
    expect(again[0].cam).toBeUndefined();
  });
});
