'use strict';

process.env.VPOS_TTS_PROVIDER = 'edge-tts';
const fs = require('fs');
const os = require('os');
const path = require('path');
const mockRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-content-'));
process.env.VPOS_STORAGE_PATH = mockRoot;

jest.mock('../middleware/auth.middleware', () => ({ requireAuth: (req, _res, next) => { req.userId = 7; next(); } }));
jest.mock('../../jobs/pipeline', () => ({ runPipeline: jest.fn(async () => {}) }));
jest.mock('../../models/content.model', () => ({ getContentById: async () => ({ id: 9, nicheId: 3, title: 'Rome', script: '  The fall of Rome.  ' }) }));
jest.mock('../../models/niche.model', () => ({
  getNicheById: async () => ({ id: 3, name: 'History', voiceProvider: 'edge-tts', voiceName: 'en-US-BrianNeural', visualMode: 'ai_generated', characterDescription: 'a monk', activePrompt: { promptText: 'old maps' } }),
}));

const express = require('express');
const jobManager = require('../../jobs/job.manager');
const { runPipeline } = require('../../jobs/pipeline');

let server;
afterAll(async () => { await new Promise((r) => server.close(r)); fs.rmSync(mockRoot, { recursive: true, force: true }); });

it('Ideas tab: creates a complete job for the user and starts it without a review pause', async () => {
  const app = express();
  app.use(express.json());
  app.use('/content', require('./content.routes'));
  await new Promise((r) => { server = app.listen(0, r); });
  const res = await fetch(`http://127.0.0.1:${server.address().port}/content/9/generate`, { method: 'POST' });
  expect(res.status).toBe(201);
  const { job: { id } } = await res.json();
  expect(runPipeline).toHaveBeenCalledWith(id);
  expect(jobManager.getJob(id)).toMatchObject({
    script: 'The fall of Rome.', userId: 7, voiceModel: 'en-US-BrianNeural', ttsProvider: 'edge-tts', customPrompt: 'old maps',
    nicheId: 3, nicheName: 'History', contentId: 9, contentTitle: 'Rome', autoMode: false, autoApprove: true,
    useWikimedia: false, assetSource: 'ai_generated', characterDescription: 'a monk',
  });
});
