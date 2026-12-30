'use strict';

const svc = require('./metadata.service');
const { generateMetadata, heuristicMetadata, chapterCandidates, formatTimestamp, normalizeTags, toHashtags, buildMetadataPrompt } = svc;

const log = { debug() {}, info() {}, warn() {}, error() {} };
const scene = (text, d) => ({ text, actualDuration: d });
const longScenes = () => [
  scene('Rome began as a small city on the Tiber river.', 40),
  scene('Its legions conquered the Mediterranean world.', 40),
  scene('Emperors rose and fell in constant civil war.', 40),
  scene('Economic troubles and inflation weakened the empire.', 40),
  scene('In 476 the last western emperor was deposed.', 40),
];
const script = 'Rome began as a small city. Its legions conquered everything. Inflation and civil war weakened the empire until 476.';

describe('helpers', () => {
  it('formats timestamps like YouTube expects', () => {
    expect(formatTimestamp(0)).toBe('0:00');
    expect(formatTimestamp(65)).toBe('1:05');
    expect(formatTimestamp(3725)).toBe('1:02:05');
  });
  it('normalizes tags: dedupes, strips #, fits the budget', () => {
    expect(normalizeTags(['#Rome', 'rome', ' empire ', '', 5, 'a<b'])).toEqual(['Rome', 'empire']);
    const many = Array.from({ length: 200 }, (_, i) => `tag-number-${i}-xxxxxxxxxx`);
    expect(normalizeTags(many).join(',').length).toBeLessThanOrEqual(500);
  });
  it('makes at most 3 clean hashtags', () => {
    expect(toHashtags(['Roman Empire', 'history', 'ab', 'war', 'extra'])).toEqual(['#RomanEmpire', '#history', '#war']);
  });
});

describe('chapterCandidates', () => {
  it('returns none for short videos', () => {
    expect(chapterCandidates([scene('a', 20), scene('b', 20)])).toEqual([]);
  });
  it('starts at 0:00, has >=3 spaced chapters on long videos', () => {
    const c = chapterCandidates(longScenes());
    expect(c.length).toBeGreaterThanOrEqual(3);
    expect(c[0].start).toBe(0);
    for (let i = 1; i < c.length; i++) expect(c[i].start - c[i - 1].start).toBeGreaterThanOrEqual(30);
  });
});

describe('heuristicMetadata (offline)', () => {
  it('always yields a usable result and appends credits verbatim', () => {
    const m = heuristicMetadata({ script, brief: { title: 'The Fall of Rome', label: 'History', topic: 'the fall of Rome' }, scenes: longScenes(), creditsText: 'Images:\n- X / Wikimedia' });
    expect(m).toMatchObject({ source: 'heuristic', title: 'The Fall of Rome' });
    expect(m.description).toContain('0:00 Introduction');
    expect(m.description).toContain('Images:\n- X / Wikimedia');
    expect(m.tags.length).toBeGreaterThan(0);
    expect(m.thumbnailText.length).toBeGreaterThan(0);
  });
  it('works with an empty brief', () => {
    expect(heuristicMetadata({ script, scenes: [] }).title).toMatch(/Rome began/);
  });
});

describe('generateMetadata', () => {
  const ai = {
    titles: ['Why Rome Really Fell', 'The Collapse of Rome Explained', 'How an Empire Ended'],
    summary: 'Rome fell slowly, not overnight. Here is what actually happened.',
    tags: ['Roman Empire', 'history', 'fall of rome'],
    thumbnailText: 'rome collapses',
    chapterTitles: ['Origins', 'Conquest', 'Civil war', 'Inflation', 'The end'],
  };

  it('uses the model output, builds chapters, keeps credits as ours', async () => {
    const callModel = jest.fn().mockResolvedValue('```json\n' + JSON.stringify(ai) + '\n```');
    const m = await generateMetadata({ script, scenes: longScenes(), creditsText: 'CREDITS-LINE' }, 'k', log, { callModel });
    expect(m).toMatchObject({ source: 'ai', title: 'Why Rome Really Fell', thumbnailText: 'ROME COLLAPSES' });
    expect(m.titleOptions).toHaveLength(3);
    expect(m.chapters[0]).toMatchObject({ time: '0:00', title: 'Origins' });
    expect(m.description).toMatch(/^Rome fell slowly/);
    expect(m.description).toContain('CREDITS-LINE');
    expect(m.description).toMatch(/#RomanEmpire/);
  });

  it('prompt demands honesty and lists chapter starts', () => {
    const p = buildMetadataPrompt({ script, brief: { label: 'History' }, candidates: chapterCandidates(longScenes()) });
    expect(p).toMatch(/HONEST/);
    expect(p).toMatch(/never promise things the video does not show/);
    expect(p).toContain('CHAPTER STARTS');
  });

  it('de-shouts all-caps titles and ignores mismatched chapter titles', async () => {
    const callModel = jest.fn().mockResolvedValue(JSON.stringify({ ...ai, titles: ['THE FALL OF ROME EXPLAINED'], chapterTitles: ['only one'] }));
    const m = await generateMetadata({ script, scenes: longScenes() }, 'k', log, { callModel });
    expect(m.title).toBe('The Fall Of Rome Explained');
    expect(m.chapters[0].title).toBe('Introduction'); // heuristic titles used
  });

  it.each([
    ['no key', '', jest.fn()],
    ['model throws', 'k', jest.fn().mockRejectedValue(new Error('boom'))],
    ['garbage', 'k', jest.fn().mockResolvedValue('sorry I cannot')],
    ['missing fields', 'k', jest.fn().mockResolvedValue('{"tags":["a"]}')],
  ])('falls back to heuristic: %s', async (_n, key, callModel) => {
    const m = await generateMetadata({ script, scenes: longScenes() }, key, log, { callModel });
    expect(m.source).toBe('heuristic');
  });
});
