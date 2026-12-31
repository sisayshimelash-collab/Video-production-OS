'use strict';

/* Real models and SQL text; only the connection is faked. A query whose "?" count differs from its values fails here as in MySQL. */
const mockCalls = [];
let mockAnswer = () => [];
jest.mock('../../db/connection', () => ({
  pool: {
    query: async (sql, params = []) => {
      const holes = (sql.match(/\?/g) || []).length;
      if (holes !== params.length || params.includes(undefined)) throw new Error(`bad parameters: ${holes} placeholders, got ${JSON.stringify(params)}`);
      mockCalls.push({ sql, params });
      return [mockAnswer(sql, params)];
    },
  },
}));

const music = require('../../models/music.model');
const { selectMusicForJob } = require('./music-selector.service');
const { musicNarrative } = require('../../jobs/pipeline');

const log = { info() {}, warn: jest.fn() };
const track = { id: 5, name: 'T', filePath: '/storage/music/library/t.mp3', tags: [] };
beforeEach(() => { mockCalls.length = 0; mockAnswer = () => []; log.warn.mockClear(); });
afterEach(() => expect(log.warn).not.toHaveBeenCalled());

it('getMusicById asks for the id AND the owner', async () => {
  mockAnswer = () => [{ ...track }];
  expect(await music.getMusicById(5, 7)).toMatchObject({ id: 5 });
  expect(mockCalls[0].params).toEqual([5, 7]);
});

it('update and stats are limited to the user', async () => {
  await music.updateMusic(5, 7, { name: 'n', mood: 'calm', energyLevel: 'low', tempoBpm: null, genre: 'g', isLoopFriendly: false, tags: [], licenseType: 'x', attribution: null });
  expect(mockCalls[0].sql).toMatch(/WHERE id = \? AND user_id = \?/);
  mockCalls.length = 0;
  await music.getMusicStats(7);
  expect(mockCalls.map((c) => c.params)).toEqual([[7], [7], [7], [7]]);
});

it('uses the track chosen for the Ideas item', async () => {
  mockAnswer = (sql) => (/content_library/.test(sql) ? [{ customMusicId: 5 }] : /music_library/.test(sql) ? [{ ...track }] : []);
  expect(await selectMusicForJob({ userId: 7, contentId: 9 }, log)).toMatchObject({ source: 'content_custom', music: { id: 5 } });
});

it('uses the niche default track', async () => {
  mockAnswer = (sql) => (/FROM niches/.test(sql) ? [{ id: 3, defaultMusicId: 5 }] : /music_library/.test(sql) ? [{ ...track }] : []);
  expect(await selectMusicForJob({ userId: 7, nicheId: 3 }, log)).toMatchObject({ source: 'niche_default', music: { id: 5 } });
});

describe('mood matching from the job state', () => {
  const job = {
    narrativeContext: { documentaryTone: 'dark_cinematic' },
    scenes: [0.8, 0.9].map((emotionalIntensity) => ({ narrativeContext: { phase: 'climax', emotionalIntensity } })),
  };

  it('picks by the script\'s mood and energy, from the owner\'s library', async () => {
    mockAnswer = (sql) => (/AND mood = \?/.test(sql) ? [{ ...track }] : []);
    expect(await selectMusicForJob({ userId: 7, narrativeContext: musicNarrative(job), videoMode: 'documentary' }, log)).toMatchObject({ source: 'narrative_driven_global' });
    expect(mockCalls.map((c) => c.params)).toEqual([['climax', 'very_high', 7], ['dark', 'very_high', 7]]);
  });

  it('uses the niche music pool with its own volume', async () => {
    mockAnswer = (sql) => {
      if (/COUNT\(\*\)/.test(sql)) return [{ count: 2 }];
      if (/effective_mood/.test(sql)) return [{ pool_id: 1, music_id: 5, music_name: 'T', file_path: 'f', effective_volume: '0.30', tags: [] }];
      return [];
    };
    const r = await selectMusicForJob({ userId: 7, nicheId: 3, narrativeContext: musicNarrative(job) }, log);
    expect(r).toMatchObject({ source: 'narrative_driven_pool', config: { volume: '0.30' } });
    expect(mockCalls.find((c) => /effective_mood/.test(c.sql)).params).toEqual([3, 7, 'dark', 'very_high']);
  });

  it('falls back to the video mode when scenes were not analysed', async () => {
    expect(musicNarrative({ scenes: [{}] })).toBeNull();
    mockAnswer = () => [{ ...track }];
    expect(await selectMusicForJob({ userId: 7, narrativeContext: null, videoMode: 'documentary' }, log)).toMatchObject({ source: 'mode_fallback' });
  });
});
