'use strict';

const { deriveStatus } = require('./batch.store');

/**
 * Batch runner — works through queued batch items, N at a time (default 1).
 *
 * Per item:  [topic → script (Gemini)] → createJob (zero-config) → runPipeline → COMPLETE/FAILED
 *
 * - Failed renders are retried (new job) up to maxAttempts; configuration errors
 *   (e.g. no Gemini key for a topic item) fail immediately — retrying cannot help.
 * - Fair across users: the next item goes to the user with the fewest running items.
 * - Survives restarts: recover() re-queues interrupted items or adopts finished jobs.
 * - Cancel only stops items that have not started; a render in progress is allowed to finish.
 *
 * All collaborators are injected so the runner is testable without FFmpeg/Gemini.
 */

const NON_RETRYABLE = new Set(['VALIDATION_ERROR']);

function createBatchRunner({ store, generateScript, createJob, runPipeline, getJob, concurrency = 1, maxAttempts = 2, log, onIdle }) {
  let running = 0;
  const runningByUser = new Map();
  const servedByUser = new Map(); // items started so far - keeps one user's big batch from starving others
  const inFlight = new Set(); // "batchId:index"
  let pumping = false;

  const now = () => new Date().toISOString();
  const bump = (m, k, d) => m.set(k, Math.max(0, (m.get(k) || 0) + d));

  function refresh(batch) {
    batch.status = deriveStatus(batch);
    return store.save(batch);
  }

  function pickNext() {
    let batches;
    try {
      batches = store.list();
    } catch (err) {
      log.warn({ err: err.message }, 'Batch queue: could not read batches');
      return null;
    }
    const candidates = [];
    for (const b of batches) {
      const item = b.items.find((i) => i.status === 'queued' && !inFlight.has(`${b.id}:${i.index}`));
      if (item && !b.cancelRequested) candidates.push({ b, item });
    }
    if (!candidates.length) return null;
    candidates.sort((x, y) =>
      (runningByUser.get(x.b.userId) || 0) - (runningByUser.get(y.b.userId) || 0) ||
      (servedByUser.get(x.b.userId) || 0) - (servedByUser.get(y.b.userId) || 0) ||
      (x.b.createdAt < y.b.createdAt ? -1 : 1) ||
      x.item.index - y.item.index);
    return candidates[0];
  }

  async function processItem(batchId, index) {
    let batch = store.get(batchId);
    let item = batch.items[index];
    const reload = () => { batch = store.get(batchId); item = batch.items[index]; };
    const l = log.child ? log.child({ batchId, item: index }) : log;

    item.attempts += 1;
    item.startedAt = now();
    item.error = null;

    try {
      if (!item.script) {
        item.status = 'writing_script';
        refresh(batch);
        const r = await generateScript(
          { topic: item.topic, format: item.format || undefined, minutes: item.minutes || undefined, presetId: item.presetId || undefined },
          l,
        );
        reload();
        item.script = r.script;
        item.title = r.title || item.title;
      }
      item.status = 'running';
      const job = createJob(item.script, batch.settings, batch.userId);
      item.jobId = job.id;
      refresh(batch);

      await runPipeline(job.id);

      reload();
      const final = getJob(item.jobId);
      if (final.status === 'COMPLETE') {
        item.status = 'complete';
        item.title = (final.metadata && final.metadata.title) || item.title;
        item.finishedAt = now();
      } else {
        const e = new Error((final.error && (final.error.message || final.error)) || `Job ended in ${final.status}`);
        e.code = 'JOB_FAILED';
        throw e;
      }
    } catch (err) {
      reload();
      const retryable = !NON_RETRYABLE.has(err.code) && item.attempts < maxAttempts && !batch.cancelRequested;
      item.error = String(err.message || err).slice(0, 300);
      if (retryable) {
        item.status = 'queued';
        item.script = item.topic ? null : item.script; // a topic item re-writes; a pasted script is kept
        l.warn({ err: item.error, attempt: item.attempts }, 'Batch item failed - will retry');
      } else {
        item.status = 'failed';
        item.finishedAt = now();
        l.warn({ err: item.error }, 'Batch item failed');
      }
    }
    refresh(batch);
  }

  function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (running < concurrency) {
        const next = pickNext();
        if (!next) break;
        const { b, item } = next;
        const key = `${b.id}:${item.index}`;
        inFlight.add(key);
        running += 1;
        bump(runningByUser, b.userId, 1);
        bump(servedByUser, b.userId, 1);
        processItem(b.id, item.index)
          .catch((err) => log.error({ err: err.message }, 'Batch runner internal error'))
          .finally(() => {
            inFlight.delete(key);
            running -= 1;
            bump(runningByUser, b.userId, -1);
            setImmediate(pump);
            if (running === 0 && !pickNext() && onIdle) onIdle();
          });
      }
    } finally {
      pumping = false;
    }
  }

  /** Re-queues interrupted work after a restart. Safe to call once at startup. */
  function recover() {
    let n = 0;
    for (const batch of store.list()) {
      let changed = false;
      for (const item of batch.items) {
        if (item.status !== 'running' && item.status !== 'writing_script') continue;
        changed = true;
        n += 1;
        const job = item.jobId ? safeGet(item.jobId) : null;
        if (job && job.status === 'COMPLETE') {
          item.status = 'complete';
          item.finishedAt = now();
          item.title = (job.metadata && job.metadata.title) || item.title;
        } else if (job && job.status === 'FAILED') {
          item.status = item.attempts < maxAttempts ? 'queued' : 'failed';
          item.error = 'Render failed';
          if (item.status === 'failed') item.finishedAt = now();
        } else {
          item.status = 'queued'; // interrupted by the restart - doesn't count as an attempt
          item.attempts = Math.max(0, item.attempts - 1);
        }
      }
      if (changed) refresh(batch);
    }
    if (n) log.info({ recovered: n }, 'Batch queue recovered interrupted items');
    pump();
    return n;
  }

  function safeGet(id) { try { return getJob(id); } catch { return null; } }

  function enqueue() { pump(); }

  /** Stops items that have not started. A render already in progress finishes. */
  function cancel(batchId) {
    const batch = store.get(batchId);
    if (!batch) return null;
    batch.cancelRequested = true;
    for (const item of batch.items) if (item.status === 'queued') { item.status = 'cancelled'; item.finishedAt = now(); }
    return refresh(batch);
  }

  /** Re-queues one failed/cancelled item with a fresh attempt budget. */
  function retryItem(batchId, index) {
    const batch = store.get(batchId);
    const item = batch && batch.items[index];
    if (!item || (item.status !== 'failed' && item.status !== 'cancelled')) return null;
    item.status = 'queued';
    item.attempts = 0;
    item.error = null;
    item.finishedAt = null;
    if (item.topic) item.script = null;
    batch.cancelRequested = false;
    refresh(batch);
    pump();
    return store.get(batchId);
  }

  return { enqueue, recover, cancel, retryItem, pump, stats: () => ({ running, concurrency }) };
}

module.exports = { createBatchRunner };
