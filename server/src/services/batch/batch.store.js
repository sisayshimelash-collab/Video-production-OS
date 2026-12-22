'use strict';

const fs = require('fs');
const path = require('path');
const { nanoid } = require('nanoid');

/**
 * File-backed batch records (the database is optional in this app, so batches
 * live next to jobs under storage/batches/{id}.json). Writes are atomic
 * (temp file + rename) so a crash never leaves half a record.
 */

const ID_RE = /^[A-Za-z0-9_-]{6,40}$/;

function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = (id) => {
    if (!ID_RE.test(String(id))) return null; // never build a path from untrusted input
    return path.join(dir, `${id}.json`);
  };

  function save(batch) {
    const f = file(batch.id);
    batch.updatedAt = new Date().toISOString();
    const tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(batch, null, 2), 'utf8');
    fs.renameSync(tmp, f);
    return batch;
  }

  function get(id) {
    const f = file(id);
    if (!f || !fs.existsSync(f)) return null;
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
  }

  function list() {
    return fs.readdirSync(dir)
      .filter((n) => n.endsWith('.json'))
      .map((n) => get(n.slice(0, -5)))
      .filter(Boolean)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  function create({ userId, name, items, settings }) {
    const now = new Date().toISOString();
    const batch = {
      id: nanoid(12),
      userId: userId == null ? null : userId,
      name: name || null,
      status: 'queued',
      createdAt: now,
      updatedAt: now,
      settings: settings || {},
      items: items.map((it, i) => ({
        index: i,
        topic: it.topic || null,
        script: it.script || null,
        format: it.format || null,
        minutes: it.minutes || null,
        presetId: it.presetId || null,
        title: null,
        status: 'queued',
        attempts: 0,
        jobId: null,
        error: null,
        startedAt: null,
        finishedAt: null,
      })),
    };
    return save(batch);
  }

  return { save, get, list, create };
}

/** queued | running | complete | partial (some failed/cancelled) | failed | cancelled */
function deriveStatus(batch) {
  const st = batch.items.map((i) => i.status);
  const open = st.some((s) => s === 'queued' || s === 'writing_script' || s === 'running');
  if (open) return st.some((s) => s === 'running' || s === 'writing_script') || st.some((s) => s === 'complete' || s === 'failed') ? 'running' : 'queued';
  if (st.every((s) => s === 'complete')) return 'complete';
  if (st.every((s) => s === 'cancelled')) return 'cancelled';
  if (st.every((s) => s === 'failed')) return 'failed';
  return 'partial';
}

module.exports = { createStore, deriveStatus };
