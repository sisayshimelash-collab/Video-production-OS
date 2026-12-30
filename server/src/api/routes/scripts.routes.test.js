'use strict';

const express = require('express');
const mockGenerate = jest.fn();

jest.mock('../middleware/auth.middleware', () => ({ requireAuth: (req, _res, next) => { req.userId = 7; next(); } }));
jest.mock('../../services/scriptwriter/script-writer.service', () => ({ generateScript: (...a) => mockGenerate(...a) }));
jest.mock('../../config', () => ({ gemini: { apiKey: 'test-key' }, logging: { level: 'silent' }, env: 'test' }));

const scriptsRoutes = require('./scripts.routes');
const errorHandler = require('../middleware/errorHandler');
const { ValidationError } = require('../../lib/errors');

let server; let base;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/scripts', scriptsRoutes);
  app.use(errorHandler);
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api/scripts`;
});
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => mockGenerate.mockReset());

const post = (b) => fetch(`${base}/generate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });

describe('POST /api/scripts/generate', () => {
  it('passes only whitelisted fields plus the server-side key, returns the result', async () => {
    mockGenerate.mockResolvedValue({ script: 'hello', wordCount: 1 });
    const res = await post({ topic: 'Rome', minutes: 4, format: 'long', apiKey: 'attacker', evil: 1 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ script: 'hello', wordCount: 1 });
    const [input, key] = mockGenerate.mock.calls[0];
    expect(input).toEqual({ topic: 'Rome', format: 'long', minutes: 4, presetId: undefined, tone: undefined });
    expect(key).toBe('test-key');
  });
  it('maps validation errors to a 4xx', async () => {
    mockGenerate.mockRejectedValue(new ValidationError('Please enter a topic'));
    const res = await post({ topic: '' });
    expect(res.status).toBe(400);
  });
});
