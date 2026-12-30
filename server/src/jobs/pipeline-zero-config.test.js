'use strict';

const os = require('os');
const path = require('path');
const fs = require('fs');

process.env.VPOS_STORAGE_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-zc-'));
process.env.VPOS_TTS_PROVIDER = 'edge-tts';
process.env.VPOS_GEMINI_API_KEY = '';

const mockEnrich = jest.fn();
const mockHasMulti = jest.fn();
const mockRender = jest.fn();
const mockAudio = jest.fn();

jest.mock('../services/parser/parser.service', () => ({
  parseScript: (script) => ({
    scenes: script.split('.').map((t) => t.trim()).filter(Boolean).map((text, index) => ({ index, text, estimatedDuration: 3 })),
  }),
}));
jest.mock('../services/narrative/narrative.service', () => ({
  analyzeNarrative: async (_s, scenes) => ({
    themes: ['t'],
    structure: scenes.map((_, i) => ({ narrativePosition: i / 2, narrativePhase: 'introduction' })),
    emotionalFlow: scenes.map(() => ({ emotionalIntensity: 0.5 })),
  }),
}));
jest.mock('../services/parser/gemini.service', () => ({
  enrichScenesWithGemini: (...args) => mockEnrich(...args),
  enrichScenesWithGeminiTwoPass: (...args) => mockEnrich(...args),
}));
jest.mock('../services/entity/entity-detector.service', () => ({
  batchDetectEntities: async (scenes) => scenes.map((s) => ({ ...s, entityDetection: { entities: [] } })),
}));
jest.mock('../services/tts/tts.service', () => ({ generateAllSceneAudio: (...a) => mockAudio(...a) }));
jest.mock('../services/resource/resource.service', () => ({
  fetchAllSceneAssets: async (scenes) => scenes.map((s) => ({ ...s, assets: [{ type: 'image', localPath: '/x.jpg' }] })),
}));
jest.mock('../services/video/video.service', () => ({
  renderVideo: (...a) => mockRender(...a),
  getVideoDuration: async () => 1,
}));
jest.mock('../services/music/music-selector.service', () => ({ selectMusicForJob: async () => null }));
jest.mock('../services/voice/voice-assignment.service', () => ({ assignVoicesToScenes: async (s) => s }));
jest.mock('../models/voice-pool.model', () => ({ hasMultiVoiceSetup: (...a) => mockHasMulti(...a) }));
jest.mock('../models/video.model', () => ({ createVideo: async () => ({}) }));
jest.mock('../services/image-gen/ai-generation.service', () => ({}));

const jobManager = require('./job.manager');
const { runPipeline } = require('./pipeline');

const SCRIPT =
  'The Roman empire grew through war under a powerful emperor. Each century brought another battle. ' +
  'The legions marched across the ancient world.';

beforeEach(() => {
  jest.clearAllMocks();
  mockEnrich.mockImplementation(async (_script, scenes) =>
    scenes.map((s) => ({ ...s, searchKeywords: 'kw' })));
  mockAudio.mockImplementation(async (scenes) =>
    scenes.map((s) => ({ ...s, audioPath: '/a.mp3', actualDuration: 3 })));
  mockRender.mockResolvedValue(path.join(process.env.VPOS_STORAGE_PATH, 'video.mp4'));
});

describe('zero-config pipeline', () => {
  it('runs script -> video with no review pause, applying the creative brief', async () => {
    const job = jobManager.createJob(SCRIPT, null, 'documentary', null, true, false, null, null, null, null, 7,
      { autoMode: true, autoApprove: true });
    await runPipeline(job.id);

    const done = jobManager.getJob(job.id);
    expect(done.status).toBe('COMPLETE');
    expect(done.brief).toMatchObject({ presetId: 'history', source: 'heuristic' });

    // Brief drove the settings the user never chose
    expect(done.videoMode).toBe(done.brief.videoMode);
    expect(done.voiceModel).toBe(done.brief.voice);
    // customPrompt = the brief's guidance + the script profile's form guidance (appended, never replacing)
    expect(mockEnrich.mock.calls[0][5].startsWith(done.brief.keywordGuidance)).toBe(true);
    expect(mockEnrich.mock.calls[0][5]).toContain('This is a');
    expect(done.scriptProfile).toMatchObject({ source: 'heuristic' });
    expect(done.brief.contentForm).toBe(done.scriptProfile.form);
    expect(done.scenes.every((s) => typeof s.intent === 'string')).toBe(true);
    expect(done.scenes.every((s) => s.captionStyle === done.brief.captionStyle)).toBe(true);

    // No niche / DB lookups, and the renderer actually ran
    expect(mockHasMulti).not.toHaveBeenCalled();
    expect(mockRender).toHaveBeenCalledTimes(1);
  });

  it('never overrides a voice or custom prompt the user set explicitly', async () => {
    const job = jobManager.createJob(SCRIPT, 'en-US-AriaNeural', 'documentary', 'edge-tts', true, false, 'MY PROMPT',
      null, null, null, 7, { autoMode: true, autoApprove: true });
    await runPipeline(job.id);
    const done = jobManager.getJob(job.id);
    expect(done.voiceModel).toBe('en-US-AriaNeural');
    expect(mockEnrich.mock.calls[0][5]).toBe('MY PROMPT');
  });

  it('skips the script profile when disabled by config and for non-auto jobs', async () => {
    const config = require('../config');
    config.features.adaptiveProfile = false;
    try {
      const job = jobManager.createJob(SCRIPT, null, 'documentary', null, true, false, null, null, null, null, 7,
        { autoMode: true, autoApprove: true });
      await runPipeline(job.id);
      const done = jobManager.getJob(job.id);
      expect(done.scriptProfile).toBeUndefined();
      expect(mockEnrich.mock.calls[0][5]).toBe(done.brief.keywordGuidance);
    } finally {
      config.features.adaptiveProfile = true;
    }
  });

  it('Fish Audio chosen without a voice gets a preset-appropriate Fish voice (not an Edge voice)', async () => {
    const job = jobManager.createJob(SCRIPT, null, 'documentary', 'fish-audio', true, false, null, null, null, null, 7,
      { autoMode: true, autoApprove: true });
    await runPipeline(job.id);
    const done = jobManager.getJob(job.id);
    expect(done.brief.presetId).toBe('history');
    expect(done.voiceModel).toBe('5ff8e1e9dca74af9979d00e126b52cbe'); // Engaging Narrator
    expect(mockAudio.mock.calls[0][6]).toBe('fish-audio');
  });

  it('a user-picked Fish voice is kept as-is', async () => {
    const job = jobManager.createJob(SCRIPT, '3cd5d89dd17a4709903c79ee8f6334ec', 'documentary', 'fish-audio', true, false,
      null, null, null, null, 7, { autoMode: true, autoApprove: true });
    await runPipeline(job.id);
    expect(jobManager.getJob(job.id).voiceModel).toBe('3cd5d89dd17a4709903c79ee8f6334ec');
  });

  it('non-auto jobs still pause at KEYWORD_REVIEW (existing behaviour preserved)', async () => {
    const job = jobManager.createJob(SCRIPT, null, 'documentary', null, true, false, null, null, null, null, 7);
    await runPipeline(job.id);
    expect(jobManager.getJob(job.id).status).toBe('KEYWORD_REVIEW');
    expect(jobManager.getJob(job.id).brief).toBeNull();
    expect(mockRender).not.toHaveBeenCalled();
  });

  it('auto mode without autoApprove (reviewKeywords opt-in) pauses but still builds the brief', async () => {
    const job = jobManager.createJob(SCRIPT, null, 'documentary', null, true, false, null, null, null, null, 7,
      { autoMode: true, autoApprove: false });
    await runPipeline(job.id);
    const j = jobManager.getJob(job.id);
    expect(j.status).toBe('KEYWORD_REVIEW');
    expect(j.brief).toBeTruthy();
  });
});
