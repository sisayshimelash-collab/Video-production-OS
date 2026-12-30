'use strict';
const { planExplainer, listItems, explainCap } = require('./explainer-plan');

describe('planExplainer', () => {
  it('many vs few becomes a people grid', () => {
    const r = planExplainer('Many people start an online business, but only a few win in most places.');
    expect(r.template).toBe('people_grid');
    expect(r.data.keep).toBeGreaterThanOrEqual(1);
  });
  it('"only 8%" sizes the highlighted share of the grid', () => {
    const r = planExplainer('Most people fail, only 8% ever make it.');
    expect(r.template).toBe('people_grid');
    expect(r.data.keep).toBe(2);
    expect(r.data.many).toBe('Most fail');
  });
  it('"9 out of 10" leaves one in ten', () => {
    const r = planExplainer('Nine reasons? No: 9 out of 10 startups quit within a year.');
    expect(r.template).toBe('people_grid');
    expect(r.data.keep).toBe(3);
  });
  it("don't X, do Y becomes a strike-through compare", () => {
    const r = planExplainer("Stop working harder, build systems that run without you.");
    expect(r).toMatchObject({ template: 'compare_strike', data: { old: 'Working harder', new: 'Systems that run without you' } });
  });
  it('not X but Y compares', () => {
    const r = planExplainer('Success is not talent but systems.');
    expect(r).toMatchObject({ template: 'compare_strike' });
    expect(r.data.old.toLowerCase()).toBe('talent');
  });
  it('search wording becomes a typed search bar', () => {
    const r = planExplainer('Go and search for online business ideas, and you will find thousands of results.');
    expect(r.template).toBe('search_type');
    expect(r.data.query.toLowerCase()).toMatch(/^online business ideas/);
  });
  it('"N steps/tips" becomes a steps card with the listed items', () => {
    const r = planExplainer('Here are 3 simple steps: pick a niche, build an offer and find customers.');
    expect(r).toMatchObject({ template: 'steps' });
    expect(r.data.title).toBe('3 simple steps');
    expect(r.data.rows).toEqual(['Pick a niche', 'Build an offer', 'Find customers']);
  });
  it('"why they win" becomes a checklist, with a ? row when it is not the only reason', () => {
    const r = planExplainer('Why they win is hard work, discipline and consistency, but that is not the only reason.');
    expect(r.template).toBe('checklist');
    expect(r.data.items).toEqual(expect.arrayContaining(['Hard work', 'Discipline']));
    expect(r.data.question).toBe('not the only reason');
  });
  it('closing scene "Start today, and ..." gets a closer card, only when it is the last scene', () => {
    const t = 'Start today, and your business grows faster and your life gets easier.';
    const r = planExplainer(t, { last: true });
    expect(r.template).toBe('closer');
    expect(r.data.headline).toBe('Start today');
    expect(r.data.subline).toMatch(/^Your business grows faster/);
    expect(planExplainer(t)).toBeNull();
  });
  it('plain narration gets no card', () => {
    expect(planExplainer('The Titanic was 269 meters long and weighed 52,000 tons.')).toBeNull();
    expect(planExplainer('Hello')).toBeNull();
    expect(planExplainer('')).toBeNull();
  });
  it('listItems trims, drops fillers and caps the list', () => {
    expect(listItems('are: speed, quality, price, trust and luck', 3)).toEqual(['Speed', 'Quality', 'Price']);
  });
});

describe('explainCap', () => {
  const sc = (secs) => [{ actualDuration: secs }];
  it('grows with length for styles that allow 3+, never shrinks, and leaves tight styles alone', () => {
    expect(explainCap(sc(29), { max: 3 })).toBe(3);
    expect(explainCap(sc(124), { max: 3 })).toBe(7);
    expect(explainCap(sc(124), { max: 8 })).toBe(8);
    expect(explainCap(sc(300), { max: 2 })).toBe(2);
    expect(explainCap(sc(300), { max: 1 })).toBe(1);
    expect(explainCap(sc(30), null)).toBe(0);
  });
});
