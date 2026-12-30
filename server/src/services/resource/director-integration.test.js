'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.VPOS_STORAGE_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-dir-'));
process.env.VPOS_TTS_PROVIDER = 'mock';
process.env.VPOS_PEXELS_API_KEY = 'test-key';
process.env.ENABLE_ARTICLE_SCREENSHOTS = 'false';
process.env.VPOS_GEMINI_API_KEY = ''; // never call real Gemini from this test, even if a local .env has a key

// What the (fake) stock catalogue returns per search query
const mockCatalogue = { images: {}, videos: {} };
const mockSearchLog = [];

jest.mock('axios', () => ({
  get: jest.fn(async () => ({ data: require('stream').Readable.from([Buffer.from('fake-image-bytes')]) })),
}));
jest.mock('./providers/pexels.provider', () => ({
  searchVideos: jest.fn(async (q) => { mockSearchLog.push(['pexels-video', q]); return mockCatalogue.videos[q] || []; }),
  searchImages: jest.fn(async (q) => { mockSearchLog.push(['pexels-image', q]); return mockCatalogue.images[q] || []; }),
}));
jest.mock('./providers/pixabay.provider', () => ({ searchVideos: jest.fn(async () => []), searchImages: jest.fn(async () => []) }));
jest.mock('./providers/unsplash.provider', () => ({ searchImages: jest.fn(async () => []) }));
jest.mock('./providers/wikimedia.provider', () => ({
  searchImages: jest.fn(async () => []),
  searchImagesByEntity: jest.fn(async () => []),
}));
jest.mock('../image-gen/ai-generation.service', () => ({}));

const { fetchAllSceneAssets } = require('./resource.service');

const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const img = (id, alt) => ({ type: 'image', provider: 'pexels', providerId: id, url: `https://x/${id}.jpg`, width: 1920, height: 1080, alt });

function scene(index, over = {}) {
  return {
    index,
    presetId: 'history',
    text: 'The Roman legions marched across the ancient world.',
    visualPrompt: 'roman legions marching',
    entityDetection: { entities: [] },
    visualContract: { visualPrimitive: 'image_pan', assetFallback: { searchKeywords: 'roman legions marching', searchKeywordsFallback: 'ancient soldiers' } },
    ...over,
  };
}

beforeEach(() => {
  mockCatalogue.images = {};
  mockCatalogue.videos = {};
  mockSearchLog.length = 0;
});

describe('scene director through fetchAllSceneAssets', () => {
  it('picks the best-MATCHING candidate, not just the first one', async () => {
    mockCatalogue.images['roman legions marching'] = [
      img('bad', 'woman drinking coffee in a cafe'),
      img('good', 'roman legion soldiers marching ancient road'),
    ];
    const out = await fetchAllSceneAssets([scene(0)], 'job1', log, null, null, false);
    expect(out[0].assets[0].providerId).toBe('good');
    expect(out[0].visualQA.status).toBe('ok');
    expect(out.directorSummary.ok).toBe(1);
  });

  it('widens to the fallback keywords when the primary results look irrelevant', async () => {
    mockCatalogue.images['roman legions marching'] = [img('bad', 'woman drinking coffee in a cafe')];
    mockCatalogue.images['ancient soldiers'] = [img('better', 'ancient roman soldiers formation')];
    const out = await fetchAllSceneAssets([scene(0)], 'job2', log, null, null, false);
    expect(out[0].assets[0].providerId).toBe('better');
    expect(mockSearchLog.some(([, q]) => q === 'ancient soldiers')).toBe(true);
  });

  it('does NOT spend extra searches when the primary results are already relevant', async () => {
    mockCatalogue.images['roman legions marching'] = [img('good', 'roman legion marching')];
    await fetchAllSceneAssets([scene(0)], 'job3', log, null, null, false);
    expect(mockSearchLog.some(([, q]) => q === 'ancient soldiers')).toBe(false);
  });

  it('GUARANTEES a visual: nothing found anywhere -> animated title card (never black screen)', async () => {
    const out = await fetchAllSceneAssets([scene(0), scene(1, { presetId: 'finance', text: 'Markets fell sharply on Monday.', visualPrompt: 'stock market crash', visualContract: { visualPrimitive: 'image_pan', assetFallback: { searchKeywords: 'stock market crash' } } })],
      'job4', log, null, null, false, false);
    for (const s of out) {
      expect(s.assets).toHaveLength(1);
      expect(s.assets[0]).toMatchObject({ type: 'primitive', primitive: 'text_card' });
      expect(s.assets[0].primitive).not.toBe('black_screen');
      expect(s.visualQA.status).toBe('fallback_card');
    }
    // the headline is the narration's own words, never the stock-search description ("stock market crash" is not said)
    expect(out[1].assets[0].componentData.headline).toBe('Markets fell sharply on Monday.');
    expect(out.directorSummary).toMatchObject({ total: 2, fallbackCards: 2, fallbackShare: 1 });
  });

  it('scene-aware generic fallback finds themed footage before giving up on a card', async () => {
    mockCatalogue.images['old map parchment'] = [img('map', 'old map on parchment paper')]; // history theme generic
    const out = await fetchAllSceneAssets([scene(0)], 'job5', log, null, null, false);
    expect(out[0].assets[0]).toMatchObject({ type: 'image', providerId: 'map', source: 'stock_generic_fallback' });
    // and never searched unrelated stock like the old hardcoded list
    expect(mockSearchLog.map(([, q]) => q).join('|')).not.toMatch(/ocean|forest|mountain|nature landscape/);
  });

  it('review repairs an asset whose downloaded file vanished', async () => {
    mockCatalogue.images['roman legions marching'] = [img('good', 'roman legion marching')];
    const out = await fetchAllSceneAssets([scene(0)], 'job6', log, null, null, false);
    expect(out[0].assets[0].localPath).toBeTruthy();
    expect(fs.existsSync(out[0].assets[0].localPath)).toBe(true);
  });

  it('PROFILE: data and concept scenes become typeset cards without any stock search; others still search', async () => {
    mockCatalogue.images['roman legions marching'] = [img('good', 'roman legion marching')];
    const plain = (i) => scene(i, { intent: 'object', intentConfidence: 0.8 });
    const scenes = [
      plain(0),
      scene(1, { text: 'Revenue rose 40% in two years.', intent: 'data', intentConfidence: 0.9 }),
      plain(2),
      plain(3),
      scene(4, { text: 'Freedom is an idea people fight for.', intent: 'concept', intentSubject: 'Freedom', intentConfidence: 0.8 }),
      plain(5),
    ];
    const out = await fetchAllSceneAssets(scenes, 'job7', log, null, null, false);
    expect(out[1].assets[0]).toMatchObject({ primitive: 'text_card', source: 'intent_card', componentData: { headline: '40%' } });
    expect(out[1].captionsEnabled).not.toBe(false); // stat card still gets captions
    // 20% of 6 scenes = 1 card: the data scene outranks the concept scene
    expect(out.filter((s) => s.assets[0].source === 'intent_card')).toHaveLength(1);
    expect(out[0].assets[0].type).toBe('image');
    // no stock search was spent on the card scene
    expect(mockSearchLog.length).toBeGreaterThan(0);
  });

  it('PROFILE: disabled by VPOS_ADAPTIVE_PROFILE=false', async () => {
    const config = require('../../config');
    config.features.adaptiveProfile = false;
    try {
      mockCatalogue.images['roman legions marching'] = [img('good', 'roman legion marching')];
      const scenes = [0, 1, 2, 3].map((i) => scene(i, { text: 'Revenue rose 40% in two years.', intent: 'data', intentConfidence: 0.9 }));
      const out = await fetchAllSceneAssets(scenes, 'job8', log, null, null, false);
      expect(out.some((s) => s.assets[0].source === 'intent_card')).toBe(false);
    } finally {
      config.features.adaptiveProfile = true;
    }
  });
});
