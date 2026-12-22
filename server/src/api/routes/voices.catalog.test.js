'use strict';

process.env.VPOS_TTS_PROVIDER = 'mock';

const express = require('express');
const mockGetAll = jest.fn();
const mockPreview = jest.fn();

jest.mock('../middleware/auth.middleware', () => ({
  requireAuth: (req, _res, next) => { req.userId = 42; next(); },
}));
jest.mock('../../models/voice.model', () => ({
  getAllVoices: (...a) => mockGetAll(...a),
  getVoiceById: jest.fn(), getVoiceByVoiceId: jest.fn(),
  createVoice: jest.fn(), updateVoice: jest.fn(), deleteVoice: jest.fn(),
}));
jest.mock('../../services/voice/voice-preview.service', () => ({
  getVoicePreview: (...a) => mockPreview(...a),
}));

const fs = require('fs');
const os = require('os');
const path = require('path');
const voicesRoutes = require('./voices.routes');
const errorHandler = require('../middleware/errorHandler');

let server;
let base;
const mp3 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-route-')), 'p.mp3');

beforeAll(async () => {
  fs.writeFileSync(mp3, Buffer.from('ID3fake'));
  const app = express();
  app.use('/api/voices', voicesRoutes);
  app.use(errorHandler);
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api/voices`;
});
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => { jest.clearAllMocks(); mockGetAll.mockResolvedValue([]); mockPreview.mockResolvedValue(mp3); });

describe('GET /catalog', () => {
  it('returns built-in voices without touching custom ones when none exist', async () => {
    const res = await fetch(`${base}/catalog`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.providers.map((p) => p.provider)).toEqual(['edge-tts', 'fish-audio']);
  });

  it("merges the user's custom Fish voices and tags them", async () => {
    mockGetAll.mockResolvedValue([{ voiceId: 'custom-1', name: 'My Voice', provider: 'fish-audio', description: null }]);
    const body = await (await fetch(`${base}/catalog`)).json();
    const fish = body.providers.find((p) => p.provider === 'fish-audio').voices;
    expect(fish.find((v) => v.id === 'custom-1')).toMatchObject({ name: 'My Voice', custom: true, tags: ['custom'] });
    expect(mockGetAll).toHaveBeenCalledWith(42);
  });

  it('still works when the database is down', async () => {
    mockGetAll.mockRejectedValue(new Error('ECONNREFUSED'));
    const res = await fetch(`${base}/catalog`);
    expect(res.status).toBe(200);
    expect((await res.json()).providers).toHaveLength(2);
  });
});

describe('GET /preview', () => {
  it('streams audio for a built-in voice', async () => {
    const res = await fetch(`${base}/preview?provider=edge-tts&voice=en-US-BrianNeural`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('audio/mpeg');
    expect(mockPreview).toHaveBeenCalledWith('edge-tts', 'en-US-BrianNeural');
  });

  it('allows the user\'s own custom voice', async () => {
    mockGetAll.mockResolvedValue([{ voiceId: 'custom-1', provider: 'fish-audio' }]);
    const res = await fetch(`${base}/preview?provider=fish-audio&voice=custom-1`);
    expect(res.status).toBe(200);
  });

  it('rejects unknown providers, unknown voices and missing params (no provider spend)', async () => {
    for (const q of ['provider=elevenlabs&voice=x', 'provider=fish-audio&voice=not-in-catalog', 'provider=edge-tts', '']) {
      const res = await fetch(`${base}/preview?${q}`);
      expect(res.status).toBe(400);
    }
    expect(mockPreview).not.toHaveBeenCalled();
  });

  it('does not allow another provider\'s voice id', async () => {
    const res = await fetch(`${base}/preview?provider=fish-audio&voice=en-US-BrianNeural`);
    expect(res.status).toBe(400);
  });
});
