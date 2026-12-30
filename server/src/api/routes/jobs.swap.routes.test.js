'use strict';

process.env.VPOS_TTS_PROVIDER = 'mock';
const express = require('express');

let mockUser = 7;
const mockJobs = new Map();
jest.mock('../middleware/auth.middleware', () => ({ requireAuth: (req, _res, next) => { req.userId = mockUser; next(); } }));
jest.mock('../../jobs/pipeline', () => ({ runPipeline: jest.fn() }));
jest.mock('../../jobs/job.manager', () => ({
  getJob: (id) => { const j = mockJobs.get(id); if (!j) { const { NotFoundError } = require('../../lib/errors'); throw new NotFoundError(`Job ${id} not found`); } return j; },
}));

const jobsRoutes = require('./jobs.routes');
const errorHandler = require('../middleware/errorHandler');
const { ValidationError } = require('../../lib/errors');

const swap = { listAlternatives: jest.fn(), swapScene: jest.fn() };
let server; let base;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.locals.swapService = swap;
  app.use('/api/jobs', jobsRoutes);
  app.use(errorHandler);
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api/jobs`;
});
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => {
  mockUser = 7; swap.listAlternatives.mockReset(); swap.swapScene.mockReset(); mockJobs.clear();
  mockJobs.set('j1', { id: 'j1', userId: 7, status: 'COMPLETE', scenes: [{ index: 0, assets: [{ type: 'primitive' }] }] });
});
const post = (p, b) => fetch(`${base}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });

describe('swap routes', () => {
  it('lists alternatives (with the typed query) for the owner', async () => {
    swap.listAlternatives.mockResolvedValue({ query: 'roman', candidates: [{ id: 'abc' }] });
    const res = await fetch(`${base}/j1/scenes/0/alternatives?q=roman`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ candidates: [{ id: 'abc' }] });
    expect(swap.listAlternatives).toHaveBeenCalledWith('j1', 0, { query: 'roman' });
  });

  it('accepts a swap with 202 and passes only candidateId / mode (never URLs)', async () => {
    swap.swapScene.mockResolvedValue({ started: true });
    const res = await post('/j1/scenes/0/swap', { candidateId: 'abc', url: 'http://evil', localPath: '/etc/passwd' });
    expect(res.status).toBe(202);
    expect(swap.swapScene).toHaveBeenCalledWith('j1', 0, { candidateId: 'abc' });
    await post('/j1/scenes/0/swap', { mode: 'card' });
    expect(swap.swapScene).toHaveBeenLastCalledWith('j1', 0, { mode: 'card' });
  });

  it("another user's job is a 404 on every swap endpoint", async () => {
    mockUser = 99;
    expect((await fetch(`${base}/j1/scenes/0/alternatives`)).status).toBe(404);
    expect((await post('/j1/scenes/0/swap', { mode: 'card' })).status).toBe(404);
    expect((await fetch(`${base}/j1/scenes/0/thumb`)).status).toBe(404);
    expect(swap.listAlternatives).not.toHaveBeenCalled();
    expect(swap.swapScene).not.toHaveBeenCalled();
  });

  it('maps a busy video to 409 and validation errors to 400', async () => {
    swap.swapScene.mockRejectedValueOnce(Object.assign(new ValidationError('A swap is already in progress'), { code: 'SWAP_BUSY' }));
    expect((await post('/j1/scenes/0/swap', { mode: 'card' })).status).toBe(409);
    swap.swapScene.mockRejectedValueOnce(new ValidationError('That option has expired'));
    expect((await post('/j1/scenes/0/swap', { candidateId: 'x' })).status).toBe(400);
  });

  it('generated-card scenes have no thumbnail (404 with a clear code)', async () => {
    const res = await fetch(`${base}/j1/scenes/0/thumb`);
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe('NO_THUMBNAIL');
    expect((await fetch(`${base}/j1/scenes/9/thumb`)).status).toBe(404);
  });
});
