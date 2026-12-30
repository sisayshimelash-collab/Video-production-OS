'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

let mockUser = 1;
jest.mock('../middleware/auth.middleware', () => ({ requireAuth: (req, _res, next) => { req.userId = mockUser; next(); } }));
jest.mock('../../config', () => ({ tts: { provider: 'edge-tts' }, logging: { level: 'silent' }, env: 'test' }));

const batchesRoutes = require('./batches.routes');
const errorHandler = require('../middleware/errorHandler');
const { createStore } = require('../../services/batch/batch.store');

let server; let base; let store; let runner; let dir;
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-broutes-'));
  store = createStore(dir);
  runner = { enqueue: jest.fn(), cancel: jest.fn((id) => store.get(id)), retryItem: jest.fn(() => null) };
  const app = express();
  app.use(express.json());
  app.locals.batchService = { store, runner };
  app.use('/api/batches', batchesRoutes);
  app.use(errorHandler);
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api/batches`;
});
afterAll(() => new Promise((r) => server.close(() => { fs.rmSync(dir, { recursive: true, force: true }); r(); })));
beforeEach(() => { mockUser = 1; runner.enqueue.mockClear(); for (const b of store.list()) fs.unlinkSync(path.join(dir, `${b.id}.json`)); });

const post = (p, b) => fetch(`${base}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });

describe('batches routes', () => {
  it('creates from items or a newline-separated topics string, skips blank lines, starts the runner', async () => {
    const res = await post('', { name: 'Week 1', topics: 'Roman Empire\n\n  Black holes  \n' });
    expect(res.status).toBe(201);
    const b = await res.json();
    expect(b.items.map((i) => i.topic)).toEqual(['Roman Empire', 'Black holes']);
    expect(b.userId).toBe(1);
    expect(runner.enqueue).toHaveBeenCalled();
  });

  it.each([
    [{ items: [] }, /at least one/],
    [{ items: [{ topic: 'ab' }] }, /too short/],
    [{ items: [{ script: 'short' }] }, /script must be/],
    [{ items: [{ topic: 'Fine topic', minutes: 99 }] }, /minutes/],
    [{ items: [{ foo: 'bar' }] }, /topic or a script/],
    [{ items: Array.from({ length: 51 }, () => ({ topic: 'Some topic' })) }, /at most 50/],
    [{ topics: 'Some topic', ttsProvider: 'evil' }, /ttsProvider/],
    [{ topics: 'Some topic', voiceModel: 'not-a-voice' }, /voiceModel/],
  ])('rejects bad input %#', async (body, msg) => {
    const res = await post('', body);
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toMatch(msg);
  });

  it('limits active batches per user', async () => {
    for (let i = 0; i < 5; i++) expect((await post('', { topics: `Topic number ${i}` })).status).toBe(201);
    expect((await post('', { topics: 'One too many' })).status).toBe(400);
    mockUser = 2;
    expect((await post('', { topics: 'Other user is fine' })).status).toBe(201);
  });

  it("isolates users: others' batches are 404 and absent from the list", async () => {
    const b = await (await post('', { topics: 'Private topic' })).json();
    mockUser = 2;
    expect((await fetch(`${base}/${b.id}`)).status).toBe(404);
    expect((await post(`/${b.id}/cancel`, {})).status).toBe(404);
    expect(await (await fetch(base)).json()).toEqual([]);
    mockUser = 1;
    const list = await (await fetch(base)).json();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: b.id, total: 1, counts: { queued: 1 } });
    expect((await fetch(`${base}/${b.id}`)).status).toBe(200);
  });

  it('cancel and retry go through the runner; invalid retry is a 400', async () => {
    const b = await (await post('', { topics: 'Some topic' })).json();
    expect((await post(`/${b.id}/cancel`, {})).status).toBe(200);
    expect(runner.cancel).toHaveBeenCalledWith(b.id);
    expect((await post(`/${b.id}/items/0/retry`, {})).status).toBe(400);
  });
});
