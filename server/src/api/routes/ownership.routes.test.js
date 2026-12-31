'use strict';

/* Another user's jobs, assets, uploads and niches must look like they do not exist. */
process.env.VPOS_TTS_PROVIDER = 'edge-tts';
const fs = require('fs');
const os = require('os');
const path = require('path');
const mockRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-own-'));
process.env.VPOS_STORAGE_PATH = mockRoot;

let mockUser = 7;
let mockLibrary = [];
jest.mock('../middleware/auth.middleware', () => ({ requireAuth: (req, _res, next) => { req.userId = mockUser; next(); } }));
jest.mock('../../jobs/pipeline', () => ({ runPipeline: jest.fn(async () => {}) }));
jest.mock('../../db/connection', () => ({ pool: { query: jest.fn(async () => [mockLibrary.map((job_id) => ({ job_id }))]) } }));
jest.mock('../../models/niche.model', () => ({ getNicheById: jest.fn(async () => null) }));
jest.mock('../../models/prompt.model', () => ({ getPromptsByNicheId: jest.fn(async () => []), activatePrompt: jest.fn() }));

const express = require('express');
const jobManager = require('../../jobs/job.manager');
const { runPipeline } = require('../../jobs/pipeline');
const nicheModel = require('../../models/niche.model');
const promptModel = require('../../models/prompt.model');

let server; let base; let mine; let theirs; let legacy;
const assetOf = (job, name = 'a.jpg') => path.join(mockRoot, 'jobs', job.id, 'assets', name);
const make = (userId) => {
  const job = jobManager.createJob('A script long enough.', null, 'documentary', 'edge-tts', true, false, null, null, null, null, userId);
  fs.writeFileSync(assetOf(job), 'x');
  return job;
};
const call = (method, p, body) => fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/jobs', require('./jobs.routes'));
  app.use('/assets', require('./assets.routes'));
  app.use('/custom', require('./custom-scenes.routes'));
  app.use('/niches', require('./niches.routes'));
  app.use(require('../middleware/errorHandler'));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => { await new Promise((r) => server.close(r)); fs.rmSync(mockRoot, { recursive: true, force: true }); });
beforeEach(() => {
  mockUser = 7; mockLibrary = []; jest.clearAllMocks();
  fs.rmSync(path.join(mockRoot, 'jobs'), { recursive: true, force: true });
  mine = make(7); theirs = make(8); legacy = make(null);
});

describe('jobs', () => {
  it('lists my jobs and ownerless ones, not other users\'', async () => {
    const ids = (await (await call('GET', '/jobs')).json()).map((j) => j.id);
    expect(ids.sort()).toEqual([mine.id, legacy.id].sort());
  });

  it('answers 404 on every route of another user\'s job, with the same message as a missing one', async () => {
    jobManager.updateJob(theirs.id, { status: 'KEYWORD_REVIEW' });
    for (const p of ['', '/video', '/thumbnail', '/scenes/0/thumb', '/scenes/0/alternatives']) {
      expect((await call('GET', `/jobs/${theirs.id}${p}`)).status).toBe(404);
    }
    const res = await call('PATCH', `/jobs/${theirs.id}/keywords`, { approved: true });
    expect(res.status).toBe(404);
    expect(runPipeline).not.toHaveBeenCalled();
    expect((await res.json()).error.message).toBe(`Job not found: ${theirs.id}`);
    expect((await (await call('GET', '/jobs/nope')).json()).error.message).toBe('Job not found: nope');
  });

  it('still serves my own job and the modes list', async () => {
    expect((await call('GET', `/jobs/${mine.id}`)).status).toBe(200);
    expect((await call('GET', '/jobs/modes')).status).toBe(200);
  });

  it('loads a niche only for its owner', async () => {
    expect((await call('POST', '/jobs', { script: 'A script long enough.', nicheId: 3 })).status).toBe(400);
    expect(nicheModel.getNicheById).toHaveBeenCalledWith(3, 7);
  });

  it('custom scenes accept only my own uploads', async () => {
    const send = (filePath) => call('POST', '/jobs', { customScenes: true, scenes: [{ text: 'hello there', filePath, fileType: 'image' }] });
    for (const bad of ['custom-uploads/8/a.jpg', 'custom-uploads/7/../8/a.jpg', '../../etc/passwd', '/etc/passwd', `jobs/${theirs.id}/assets/a.jpg`]) {
      expect((await send(bad)).status).toBe(400);
    }
    expect(runPipeline).not.toHaveBeenCalled();
    expect((await send('custom-uploads/7/a.jpg')).status).toBe(201);
    expect((await send('custom-uploads\\7\\a.jpg')).status).toBe(201);
  });
});

describe('custom upload preview', () => {
  it('cannot climb out of my folder', async () => {
    for (const u of ['7', '8']) {
      fs.mkdirSync(path.join(mockRoot, 'custom-uploads', u), { recursive: true });
      fs.writeFileSync(path.join(mockRoot, 'custom-uploads', u, 'a.jpg'), 'x');
    }
    expect((await call('GET', '/custom/preview?path=custom-uploads/7/a.jpg')).status).toBe(200);
    expect((await call('GET', '/custom/preview?path=custom-uploads/7/../8/a.jpg')).status).toBe(400);
  });
});

describe('assets', () => {
  it('reads mine, not theirs', async () => {
    expect((await call('GET', `/assets/${mine.id}/a.jpg`)).status).toBe(200);
    expect((await call('GET', `/assets/${theirs.id}/a.jpg`)).status).toBe(404);
    expect((await call('GET', `/assets/${theirs.id}/a.jpg/download`)).status).toBe(404);
  });

  it('deletes mine, not theirs, even through ../ in the file name', async () => {
    expect((await call('DELETE', `/assets/${theirs.id}/a.jpg`)).status).toBe(404);
    const climb = encodeURIComponent(`../../${theirs.id}/assets/a.jpg`);
    expect((await call('GET', `/assets/${mine.id}/${climb}`)).status).toBe(404);
    expect((await call('DELETE', `/assets/${mine.id}/${climb}`)).status).toBe(404);
    expect(fs.existsSync(assetOf(theirs))).toBe(true);
    expect((await call('DELETE', `/assets/${mine.id}/a.jpg`)).status).toBe(200);
    expect(fs.existsSync(assetOf(mine))).toBe(false);
  });

  it('"clear all" clears only mine; an ownerless job only when it is in my library', async () => {
    expect((await (await call('DELETE', '/assets/clear/all')).json()).deletedCount).toBe(1);
    expect([mine, theirs, legacy].map((j) => fs.existsSync(assetOf(j)))).toEqual([false, true, true]);
    mockLibrary = [legacy.id, theirs.id];
    expect((await (await call('DELETE', '/assets/clear/all')).json()).deletedCount).toBe(1);
    expect([theirs, legacy].map((j) => fs.existsSync(assetOf(j)))).toEqual([true, false]);
  });
});

describe('niches', () => {
  it('another user\'s niche and its prompts are a 404', async () => {
    expect((await call('PUT', '/niches/3', { name: 'x' })).status).toBe(404);
    expect((await call('DELETE', '/niches/3')).status).toBe(404);
    expect((await call('GET', '/niches/3/prompts')).status).toBe(404);
    expect((await call('PUT', '/niches/3/prompts/1/activate')).status).toBe(404);
    expect(promptModel.activatePrompt).not.toHaveBeenCalled();
    for (const args of nicheModel.getNicheById.mock.calls) expect(args[1]).toBe(7);
  });
});
