'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore, deriveStatus } = require('./batch.store');
const { createBatchRunner } = require('./batch.runner');
const { ValidationError } = require('../../lib/errors');

const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
let dirs = [];
let dir;
const newDir = () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-batch-')); dirs.push(dir); return dir; };
beforeEach(() => { dirs = []; newDir(); });
afterEach(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

function harness(over = {}) {
  const store = createStore(newDir()); // own directory per harness so runners never see each other's batches
  const jobs = new Map();
  let n = 0;
  const calls = { scripts: [], pipelines: [] };
  const maxParallel = { v: 0, cur: 0 };
  const deps = {
    store, log,
    generateScript: jest.fn(async (input) => { calls.scripts.push(input.topic); return { script: `Script about ${input.topic} `.repeat(3), title: `T:${input.topic}` }; }),
    createJob: jest.fn((script, settings, userId) => { const id = `job${++n}`; jobs.set(id, { id, status: 'CREATED', script, userId }); return jobs.get(id); }),
    runPipeline: jest.fn(async (id) => {
      maxParallel.cur += 1; maxParallel.v = Math.max(maxParallel.v, maxParallel.cur);
      calls.pipelines.push(id);
      await new Promise((r) => setTimeout(r, 5));
      maxParallel.cur -= 1;
      jobs.get(id).status = 'COMPLETE';
    }),
    getJob: (id) => { if (!jobs.has(id)) throw new Error('nf'); return jobs.get(id); },
    ...over,
  };
  const runner = createBatchRunner(deps);
  return { store, runner, deps, jobs, calls, maxParallel };
}

const settle = async (store, id, pred = (b) => !['queued', 'running'].includes(b.status), ms = 3000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const b = store.get(id);
    if (pred(b)) return b;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timeout: ${JSON.stringify(store.get(id).items.map((i) => i.status))}`);
};

describe('batch queue', () => {
  it('writes scripts for topics, keeps pasted scripts, completes all items in order', async () => {
    const h = harness();
    const b = h.store.create({ userId: 1, items: [{ topic: 'Rome' }, { script: 'A pasted script that is long enough.' }, { topic: 'Mars' }], settings: {} });
    h.runner.enqueue();
    const done = await settle(h.store, b.id);
    expect(done.status).toBe('complete');
    expect(done.items.map((i) => i.status)).toEqual(['complete', 'complete', 'complete']);
    expect(h.calls.scripts).toEqual(['Rome', 'Mars']); // pasted script never sent to the writer
    expect(done.items.every((i) => i.jobId)).toBe(true);
    expect(h.deps.createJob.mock.calls[1][0]).toBe('A pasted script that is long enough.');
  });

  it('respects concurrency (default 1) and can run N in parallel', async () => {
    const one = harness();
    const b1 = one.store.create({ userId: 1, items: [{ topic: 'a b c' }, { topic: 'd e f' }, { topic: 'g h i' }], settings: {} });
    one.runner.enqueue(); await settle(one.store, b1.id);
    expect(one.maxParallel.v).toBe(1);
    const two = harness({ concurrency: 2 });
    const b2 = two.store.create({ userId: 1, items: [{ topic: 'a b c' }, { topic: 'd e f' }, { topic: 'g h i' }], settings: {} });
    two.runner.enqueue(); await settle(two.store, b2.id);
    expect(two.maxParallel.v).toBe(2);
  });

  it('retries a failed render with a new job, then gives up at maxAttempts', async () => {
    let calls = 0;
    const h = harness({
      maxAttempts: 2,
      runPipeline: jest.fn(async (id) => { calls += 1; h.jobs.get(id).status = calls === 1 ? 'FAILED' : 'COMPLETE'; }),
    });
    const b = h.store.create({ userId: 1, items: [{ topic: 'Rome' }], settings: {} });
    h.runner.enqueue();
    const done = await settle(h.store, b.id);
    expect(done.items[0]).toMatchObject({ status: 'complete', attempts: 2 });
    expect(new Set(h.jobs.keys()).size).toBe(2);

    const h2 = harness({ maxAttempts: 2, runPipeline: jest.fn(async (id) => { h2.jobs.get(id).status = 'FAILED'; h2.jobs.get(id).error = { message: 'ffmpeg exploded' }; }) });
    const b2 = h2.store.create({ userId: 1, items: [{ topic: 'Rome' }], settings: {} });
    h2.runner.enqueue();
    const d2 = await settle(h2.store, b2.id);
    expect(d2.items[0]).toMatchObject({ status: 'failed', attempts: 2, error: 'ffmpeg exploded' });
    expect(d2.status).toBe('failed');
  });

  it('does not retry configuration errors, and one failure does not stop the rest', async () => {
    const h = harness({
      generateScript: jest.fn(async (input) => { if (input.topic === 'bad topic') throw new ValidationError('needs Gemini key'); return { script: 'ok script text here', title: 'x' }; }),
    });
    const b = h.store.create({ userId: 1, items: [{ topic: 'bad topic' }, { topic: 'good one' }], settings: {} });
    h.runner.enqueue();
    const done = await settle(h.store, b.id);
    expect(done.items[0]).toMatchObject({ status: 'failed', attempts: 1, error: 'needs Gemini key' });
    expect(done.items[1].status).toBe('complete');
    expect(done.status).toBe('partial');
  });

  it('is fair across users', async () => {
    const h = harness();
    const a = h.store.create({ userId: 'A', items: [{ topic: 'a1 a1' }, { topic: 'a2 a2' }, { topic: 'a3 a3' }], settings: {} });
    await new Promise((r) => setTimeout(r, 5));
    const b = h.store.create({ userId: 'B', items: [{ topic: 'b1 b1' }], settings: {} });
    h.runner.enqueue();
    await settle(h.store, a.id); await settle(h.store, b.id);
    const order = h.calls.scripts;
    expect(order[0]).toBe('a1 a1');
    expect(order.indexOf('b1 b1')).toBeLessThan(order.indexOf('a3 a3')); // B isn't starved behind A's whole batch
  });

  it('cancel stops unstarted items but lets the running one finish; retryItem re-queues', async () => {
    const h = harness();
    const b = h.store.create({ userId: 1, items: [{ topic: 'one one' }, { topic: 'two two' }, { topic: 'three three' }], settings: {} });
    h.runner.enqueue();
    await settle(h.store, b.id, (x) => x.items[0].status === 'running' || x.items[0].status === 'writing_script');
    h.runner.cancel(b.id);
    const done = await settle(h.store, b.id);
    expect(done.items.map((i) => i.status)).toEqual(['complete', 'cancelled', 'cancelled']);
    const re = h.runner.retryItem(b.id, 1);
    expect(['queued', 'writing_script']).toContain(re.items[1].status);
    const again = await settle(h.store, b.id, (x) => x.items[1].status === 'complete');
    expect(again.items[2].status).toBe('cancelled');
    expect(h.runner.retryItem(b.id, 0)).toBeNull(); // complete items can't be retried
  });

  it('recover(): adopts finished jobs, re-queues interrupted ones without burning an attempt', async () => {
    const h = harness();
    const b = h.store.create({ userId: 1, items: [{ topic: 'done done' }, { topic: 'cut off' }, { topic: 'writing now' }], settings: {} });
    h.jobs.set('jobA', { id: 'jobA', status: 'COMPLETE', metadata: { title: 'Final Title' } });
    h.jobs.set('jobB', { id: 'jobB', status: 'RENDERING' });
    const rec = h.store.get(b.id);
    Object.assign(rec.items[0], { status: 'running', attempts: 1, jobId: 'jobA' });
    Object.assign(rec.items[1], { status: 'running', attempts: 1, jobId: 'jobB' });
    Object.assign(rec.items[2], { status: 'writing_script', attempts: 1 });
    h.store.save(rec);
    expect(h.runner.recover()).toBe(3);
    const done = await settle(h.store, b.id);
    expect(done.items[0]).toMatchObject({ status: 'complete', title: 'Final Title', attempts: 1 });
    expect(done.items[1].status).toBe('complete');
    expect(done.items[1].attempts).toBe(1); // re-run counted once, not twice
    expect(h.calls.pipelines).toHaveLength(2); // item 0 was adopted, not re-rendered
  });
});

describe('store', () => {
  it('round-trips, lists newest first, and rejects path-like ids', () => {
    const s = createStore(dir);
    const a = s.create({ userId: 1, items: [{ topic: 'x y z' }], settings: {} });
    expect(s.get(a.id).items[0]).toMatchObject({ status: 'queued', attempts: 0 });
    expect(s.get('../../etc/passwd')).toBeNull();
    expect(s.list()).toHaveLength(1);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
  it('derives batch status', () => {
    const mk = (...st) => ({ items: st.map((status) => ({ status })) });
    expect(deriveStatus(mk('queued', 'queued'))).toBe('queued');
    expect(deriveStatus(mk('complete', 'queued'))).toBe('running');
    expect(deriveStatus(mk('complete', 'failed'))).toBe('partial');
    expect(deriveStatus(mk('cancelled', 'cancelled'))).toBe('cancelled');
  });
});
