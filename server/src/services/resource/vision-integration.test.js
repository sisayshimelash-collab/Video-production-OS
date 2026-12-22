'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.VPOS_STORAGE_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-vi-'));
process.env.VPOS_TTS_PROVIDER = 'mock';
process.env.VPOS_PEXELS_API_KEY = 'test-key';
process.env.VPOS_GEMINI_API_KEY = 'test-gemini';
process.env.ENABLE_ARTICLE_SCREENSHOTS = 'false';
process.env.VPOS_VISION_CHECK = 'true';
process.env.VPOS_MATCH_SCORE = 'false'; // these tests cover the legacy single-frame vision step

let mockJpg = null;
const mockImages = {};
const mockGenerate = jest.fn();

jest.mock('axios', () => ({
  get: jest.fn(async () => ({ data: require('fs').createReadStream(mockJpg) })),
}));
jest.mock('./providers/pexels.provider', () => ({
  searchVideos: jest.fn(async () => []),
  searchImages: jest.fn(async (q) => mockImages[q] || []),
}));
jest.mock('./providers/pixabay.provider', () => ({ searchVideos: jest.fn(async () => []), searchImages: jest.fn(async () => []) }));
jest.mock('./providers/unsplash.provider', () => ({ searchImages: jest.fn(async () => []) }));
jest.mock('./providers/wikimedia.provider', () => ({ searchImages: jest.fn(async () => []), searchImagesByEntity: jest.fn(async () => []) }));
jest.mock('../image-gen/ai-generation.service', () => ({}));
jest.mock('@google/genai', () => ({
  GoogleGenAI: class { constructor() { this.models = { generateContent: (...a) => mockGenerate(...a) }; } },
}));

const { fetchAllSceneAssets } = require('./resource.service');

const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const img = (id, alt) => ({ type: 'image', provider: 'pexels', providerId: id, url: `https://x/${id}.jpg`, width: 1920, height: 1080, alt });
const reply = (...scores) => ({ text: JSON.stringify(scores.map((s, i) => ({ image: i + 1, score: s, reason: 'because', betterQuery: 'roman soldiers marching' }))) });

function scene(index = 0) {
  return {
    index, presetId: 'history',
    text: 'The Roman legions marched across the ancient world.',
    visualPrompt: 'roman legions marching',
    entityDetection: { entities: [] },
    visualContract: { visualPrimitive: 'image_pan', assetFallback: { searchKeywords: 'roman legions marching' } },
  };
}

beforeAll(() => {
  mockJpg = path.join(process.env.VPOS_STORAGE_PATH, 'real.jpg');
  const r = spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=s=320x180:d=1', '-frames:v', '1', mockJpg]);
  if (r.status !== 0) throw new Error('could not create test jpg');
});
beforeEach(() => {
  for (const k of Object.keys(mockImages)) delete mockImages[k];
  mockGenerate.mockReset();
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

(hasFfmpeg ? describe : describe.skip)('vision check through fetchAllSceneAssets', () => {
  it('sends the REAL frame + narration to Gemini and keeps a visual that passes', async () => {
    mockImages['roman legions marching'] = [img('good', 'roman legion soldiers marching ancient')];
    mockGenerate.mockResolvedValueOnce(reply(9));

    const out = await fetchAllSceneAssets([scene()], 'vi1', log, null, null, false);

    expect(mockGenerate).toHaveBeenCalledTimes(1);
    const parts = mockGenerate.mock.calls[0][0].contents[0].parts;
    expect(parts[0].text).toContain('The Roman legions marched');
    expect(parts[1].inlineData.mimeType).toBe('image/jpeg');
    expect(Buffer.from(parts[1].inlineData.data, 'base64').slice(0, 2).toString('hex')).toBe('ffd8'); // genuine JPEG
    expect(out[0].assets[0].providerId).toBe('good');
    expect(out[0].visualQA.vision).toMatchObject({ score: 9, action: 'kept' });
    expect(out.directorSummary.vision).toMatchObject({ checked: 1, passed: 1, repaired: 0 });
  });

  it('replaces a visual Gemini rejects with a better one from the suggested query', async () => {
    // Description LOOKS right (so offline ranking picks it) but the picture is wrong - only vision can tell
    mockImages['roman legions marching'] = [img('liar', 'roman legion soldiers marching ancient')];
    mockImages['roman soldiers marching'] = [img('truth', 'roman soldiers marching on road')];
    mockGenerate.mockResolvedValueOnce(reply(1)).mockResolvedValueOnce(reply(9));

    const out = await fetchAllSceneAssets([scene()], 'vi2', log, null, null, false);

    expect(mockGenerate).toHaveBeenCalledTimes(2); // batch check + verification of replacement
    expect(out[0].assets[0]).toMatchObject({ providerId: 'truth', repairedByVision: true });
    expect(fs.existsSync(out[0].assets[0].localPath)).toBe(true);
    expect(out[0].visualQA.vision).toMatchObject({ action: 'replaced', previousScore: 1, score: 9 });
    expect(out.directorSummary.vision).toMatchObject({ repaired: 1, repairedScenes: [0] });
  });

  it('falls back to a title card when the visual is wrong and no replacement exists', async () => {
    mockImages['roman legions marching'] = [img('liar', 'roman legion soldiers marching ancient')];
    mockGenerate.mockResolvedValueOnce(reply(0));

    const out = await fetchAllSceneAssets([scene()], 'vi3', log, null, null, false);

    expect(out[0].assets[0]).toMatchObject({ primitive: 'text_card', fallbackReason: 'vision_rejected' });
    expect(out.directorSummary.vision.replacedWithCard).toBe(1);
    expect(out.directorSummary.fallbackCards).toBeGreaterThanOrEqual(1);
  });

  it('keeps everything when Gemini is unavailable', async () => {
    mockImages['roman legions marching'] = [img('good', 'roman legion soldiers marching ancient')];
    mockGenerate.mockRejectedValue(new Error('429 RESOURCE_EXHAUSTED'));

    const out = await fetchAllSceneAssets([scene()], 'vi4', log, null, null, false);

    expect(out[0].assets[0].providerId).toBe('good');
    expect(out.directorSummary.vision.errors).toBeGreaterThanOrEqual(1);
    expect(out.directorSummary.vision.checked).toBe(0);
  });
});
