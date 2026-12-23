'use strict';
const { planMotion, applyMotionPass } = require('./motion-pass');
const { STYLES } = require('../editing/edit-style');

const img = (i) => ({ type: 'image', localPath: `/x/${i}.jpg`, source: 'pexels' });
const scenes = () => Array.from({ length: 8 }, (_, si) => ({
  index: si, text: 'The fall of Rome came in 476 after decades of decline', actualDuration: 8,
  assets: [img(si)],
  shots: Array.from({ length: 4 }, (_, k) => ({ index: k, duration: 2, text: 'words', assets: [img(`${si}_${k}`)] })),
}));

describe('planMotion', () => {
  it('picks a share of eligible stills, never two in a row, deterministic', () => {
    const a = planMotion(scenes(), STYLES.kinetic, 50); const b = planMotion(scenes(), STYLES.kinetic, 50);
    expect(a.map((j) => j.key)).toEqual(b.map((j) => j.key));
    expect(a.length).toBeGreaterThan(2);
    a.forEach((j) => expect(j.duration).toBeGreaterThanOrEqual(1.4));
    const byScene = {}; a.forEach((j) => { (byScene[j.si] = byScene[j.si] || []).push(j.shot); });
    Object.values(byScene).forEach((ks) => ks.forEach((k, i) => { if (i) expect(k - ks[i - 1]).toBeGreaterThan(1); }));
  });
  it('kinetic opens with a kinetic title; documentary does not', () => {
    expect(planMotion(scenes(), STYLES.kinetic, 50)[0]).toMatchObject({ template: 'kinetic_title', si: 0, shot: 0 });
    expect(planMotion(scenes(), STYLES.documentary, 50).some((j) => j.template === 'kinetic_title')).toBe(false);
  });
  it('respects the cap and never touches locked or source visuals', () => {
    expect(planMotion(scenes(), STYLES.kinetic, 3)).toHaveLength(3);
    const s = scenes(); s.forEach((sc) => sc.shots.forEach((sh) => { sh.assets[0].source = 'wikipedia_source'; }));
    expect(planMotion(s, STYLES.kinetic, 50)).toHaveLength(0);
    const s2 = scenes(); s2.forEach((sc) => sc.shots.forEach((sh) => { sh.match = { action: 'locked' }; }));
    expect(planMotion(s2, STYLES.kinetic, 50)).toHaveLength(0);
  });
  it('turns stat/concept cards into stat3d / kinetic_title', () => {
    const card = (r) => ({ type: 'primitive', primitive: 'text_card', fallbackReason: r, componentData: { headline: '40%', subline: 's' } });
    const s = [{ index: 0, actualDuration: 4, assets: [card('intent_stat')] }, { index: 1, actualDuration: 4, assets: [card('intent_concept')] }, { index: 2, actualDuration: 4, assets: [card('other')] }];
    expect(planMotion(s, STYLES.documentary, 9).map((j) => j.template)).toEqual(['stat3d', 'kinetic_title']);
    expect(planMotion(s, STYLES.calm, 9)).toHaveLength(0);
  });
});

describe('applyMotionPass', () => {
  const log = { warn() {}, info() {} };
  it('replaces the visual, keeps the original as baseAsset, survives failures', async () => {
    let n = 0;
    const record = async (o) => { n += 1; if (n === 2) throw new Error('boom'); return { path: `/m/${n}.mp4`, duration: o.duration }; };
    const { scenes: out, summary } = await applyMotionPass(scenes(), { style: STYLES.kinetic, record, outDir: '/m', log, max: 4 });
    expect(summary).toMatchObject({ planned: 4, made: 3, failed: 1 });
    const moved = out.flatMap((s) => s.shots).filter((sh) => sh.assets[0].source === 'motion_3d');
    expect(moved).toHaveLength(3);
    expect(moved[0].assets[0]).toMatchObject({ type: 'video', localPath: '/m/1.mp4' });
    expect(moved[0].assets[0].baseAsset.type).toBe('image');
    expect(out[0].assets[0].source).toBe('motion_3d'); // shot 0 keeps scene.assets[0] in sync
  });
});

describe('key lines', () => {
  const mk = (texts, sceneText) => [{
    index: 0, text: sceneText || texts.join(' '), actualDuration: 3 * texts.length,
    assets: [img(0)],
    shots: texts.map((t, k) => ({ index: k, duration: 3, text: t, assets: [{ type: 'video', localPath: `/x/${k}.mp4`, source: 'stock' }] })),
  }];
  it('a shot with a number becomes a 3D stat (even over stock video)', () => {
    const jobs = planMotion(mk(['It began quietly.', 'The rocket stood 110 meters tall', 'and then it flew.']), STYLES.documentary, 9);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ template: 'stat3d', shot: 1, data: { headline: '110 meters' } });
  });
  it('a list opener gets a flipping title built from its first sentence', () => {
    const jobs = planMotion(mk(['Number two: the crew.', 'They trained for years.'], 'Number two: the crew. They trained for years.'), STYLES.documentary, 9);
    expect(jobs[0]).toMatchObject({ template: 'kinetic_title', shot: 0 });
    expect(jobs[0].data.headline).toBe('Number two the crew');
  });
  it('key lines win over decorative photo moves when the cap is tight', () => {
    const s = scenes();
    s[3].shots[1].text = 'It cost $40 billion in total';
    const jobs = planMotion(s, STYLES.kinetic, 2);
    expect(jobs.some((j) => j.template === 'stat3d')).toBe(true);
  });
  it('calm style makes no cards; source clips and locked picks are left alone', () => {
    expect(planMotion(mk(['The rocket stood 110 meters tall', 'x']), STYLES.calm, 9)).toHaveLength(0);
    const s = mk(['The rocket stood 110 meters tall', 'x']); s[0].shots[0].assets[0].source = 'wikipedia_source';
    expect(planMotion(s, STYLES.documentary, 9)).toHaveLength(0);
  });
});
