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
  it('replaces stills with photo3d (keeping the original as baseAsset), lays titles OVER the footage, survives failures', async () => {
    let n = 0;
    const calls = [];
    const record = async (o) => { n += 1; calls.push(o); if (n === 2) throw new Error('boom'); return { path: `/m/${n}.${o.overlay ? 'webm' : 'mp4'}`, duration: o.duration }; };
    const { scenes: out, summary } = await applyMotionPass(scenes(), { style: STYLES.kinetic, record, outDir: '/m', log, max: 4 });
    expect(summary).toMatchObject({ planned: 4, made: 3, failed: 1 });
    const shots = out.flatMap((s) => s.shots);
    const moved = shots.filter((sh) => sh.assets[0].source === 'motion_3d');
    expect(moved.length).toBeGreaterThan(0);
    expect(moved[0].assets[0]).toMatchObject({ type: 'video', template: 'photo3d' });
    expect(moved[0].assets[0].baseAsset.type).toBe('image');
    // the hook title is an overlay: the shot keeps its own picture and gets a transparent card on top
    const over = shots.filter((sh) => sh.overlay);
    expect(over.length + moved.length).toBe(3);
    over.forEach((sh) => { expect(sh.assets[0].source).not.toBe('motion_3d'); expect(sh.overlay.path).toMatch(/\.webm$/); });
    expect(calls.filter((c) => c.overlay).every((c) => c.template !== 'photo3d')).toBe(true);
  });
  it('stat and list cards are overlays over the shot footage, never replacements', async () => {
    const sc = [{ index: 0, text: 'The ship was 269 meters long. It sank fast.', actualDuration: 6, assets: [img(0)],
      shots: [{ index: 0, duration: 3, text: 'The ship was 269 meters long.', assets: [{ type: 'video', localPath: '/x/a.mp4', source: 'stock' }] }, { index: 1, duration: 3, text: 'It sank fast.', assets: [{ type: 'video', localPath: '/x/b.mp4', source: 'stock' }] }] }];
    const record = async (o) => ({ path: `/m/${o.template}.webm`, duration: o.duration });
    const { scenes: out } = await applyMotionPass(sc, { style: STYLES.documentary, record, outDir: '/m', log, max: 4 });
    expect(out[0].shots[0].assets[0].localPath).toBe('/x/a.mp4');
    expect(out[0].shots[0].overlay).toMatchObject({ template: 'stat3d', path: '/m/stat3d.webm' });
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
    expect(jobs[0].data.headline).toBe('Number two');
    expect(jobs[0].data.subline).toBe('the crew');
  });
  it('a long list opener keeps a short headline and a clipped subline (never a 5-line title)', () => {
    const t = 'Number three: the wreck was found on September 1, 1985, lying 3,800 meters below the surface. About 90% of the hull is still there.';
    const jobs = planMotion(mk(['Number three:', 'the wreck was found on', 'September 1,'], t), STYLES.documentary, 9);
    expect(jobs[0].data.headline).toBe('Number three');
    expect(jobs[0].data.subline.length).toBeLessThanOrEqual(45);
    expect(jobs[0].data.subline).toMatch(/^the wreck was found/);
  });
  it('a stat card subline is the whole sentence with the number, not a fragment', () => {
    const t = 'The Titanic was 269 meters long and weighed 52,000 tons. Yet it sank in just 2 hours and 40 minutes.';
    const jobs = planMotion(mk(['The Titanic was', '269 meters long and', 'weighed 52,000'], t), STYLES.documentary, 9);
    const stat = jobs.find((j) => j.template === 'stat3d');
    expect(stat.data.headline).toMatch(/269/);
    expect(stat.data.subline.startsWith('The Titanic was 269')).toBe(true);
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

describe('explainer cards (scene level)', () => {
  const vid = (k) => ({ type: 'video', localPath: `/x/${k}.mp4`, source: 'stock' });
  const scene = (index, text, extra = {}) => ({
    index, text, actualDuration: 6, assets: [vid(index)],
    shots: [{ index: 0, duration: 3, text, assets: [vid(index)], match: { score: 40 } }, { index: 1, duration: 3, text: 'more', assets: [vid(index + 10)], match: { score: 80 } }],
    ...extra,
  });
  it('plans one card per matching scene, up to the style cap, and spares plain narration', () => {
    const sc = [
      scene(0, 'Most people fail, only 8% ever make it.'),
      scene(1, 'The ship was big.'),
      scene(2, 'Stop working harder, build systems.'),
      scene(3, 'Go and search for online business ideas today.'),
      scene(4, 'Here are 3 simple steps: plan, test and ship.'),
    ];
    const jobs = planMotion(sc, STYLES.explainer, 10);
    expect(jobs.filter((j) => j.scope === 'scene').map((j) => j.template)).toEqual(['people_grid', 'compare_strike', 'search_type', 'steps']);
    expect(planMotion(sc, STYLES.documentary, 10).filter((j) => j.scope === 'scene')).toHaveLength(3); // documentary cap
    expect(planMotion(sc, { ...STYLES.explainer, explain: null }, 10).filter((j) => j.scope === 'scene')).toHaveLength(0);
  });
  it('a card scene gets no extra 3D cards, and short scenes / locked sources are skipped', () => {
    const s1 = scene(0, 'Most people fail, only 8% ever make it, about 40 percent quit.');
    const jobs = planMotion([s1], STYLES.explainer, 10);
    expect(jobs).toHaveLength(1);
    const short = { ...scene(1, 'Most people fail, only 8% ever make it.'), actualDuration: 1.5 };
    expect(planMotion([short], STYLES.explainer, 10).filter((j) => j.scope === 'scene')).toHaveLength(0);
    const locked = scene(2, 'Most people fail, only 8% ever make it.');
    locked.shots.forEach((x) => { x.assets[0].source = 'wikipedia_source'; });
    locked.assets[0].source = 'wikipedia_source';
    expect(planMotion([locked], STYLES.explainer, 10).filter((j) => j.scope === 'scene')).toHaveLength(0);
  });
  it('applies as an overlay on the BEST shot picture, collapsing the scene to one calm shot', async () => {
    const record = async (o) => ({ path: `/m/${o.template}.${o.overlay ? 'webm' : 'mp4'}`, duration: o.duration });
    const { scenes: out, summary } = await applyMotionPass([scene(0, 'Most people fail, only 8% ever make it.')], { style: STYLES.explainer, record, outDir: '/m', log: { warn() {}, info() {} }, max: 10 });
    expect(summary.made).toBe(1);
    expect(out[0].sceneOverlay).toMatchObject({ path: '/m/people_grid.webm', template: 'people_grid', dim: 0.45, blur: 6 });
    expect(out[0].assets).toHaveLength(1);
    expect(out[0].assets[0].localPath).toBe('/x/10.mp4'); // the 80-score shot, not the 40
    expect(out[0].shots).toEqual([]);
  });
  it('a plain text-card scene gets the card WITH its own background (nothing to overlay)', async () => {
    const sc = [{ index: 0, text: 'Stop working harder, build systems.', actualDuration: 5, assets: [{ type: 'primitive', primitive: 'text_card' }] }];
    const calls = [];
    const record = async (o) => { calls.push(o); return { path: '/m/c.mp4', duration: o.duration }; };
    const { scenes: out } = await applyMotionPass(sc, { style: STYLES.explainer, record, outDir: '/m', log: { warn() {}, info() {} }, max: 10 });
    expect(calls[0].overlay).toBe(false);
    expect(out[0].assets[0]).toMatchObject({ source: 'motion_3d', template: 'compare_strike' });
    expect(out[0].sceneOverlay).toBeUndefined();
  });
});
