'use strict';

const express = require('express');
const { ValidationError, NotFoundError } = require('../../lib/errors');
const { requireAuth } = require('../middleware/auth.middleware');
const { builtinIds } = require('../../services/voice/voice-catalog');

const router = express.Router();
router.use(requireAuth);

const MAX_ITEMS = 50;
const MAX_ACTIVE_BATCHES_PER_USER = 5;
const MAX_TOPIC = 300;
const MAX_SCRIPT = 50000;
const PROVIDERS = ['edge-tts', 'fish-audio'];

/** Injectable for tests: app.locals.batchService = { store, runner } */
function svc(req) {
  return (req.app.locals && req.app.locals.batchService) || require('../../services/batch').getBatchService();
}

function owned(req, id) {
  const b = svc(req).store.get(id);
  if (!b || b.userId !== req.userId) throw new NotFoundError(`Batch ${id} not found`);
  return b;
}

function summarize(b) {
  const counts = {};
  for (const i of b.items) counts[i.status] = (counts[i.status] || 0) + 1;
  return { id: b.id, name: b.name, status: b.status, createdAt: b.createdAt, updatedAt: b.updatedAt, total: b.items.length, counts };
}

function normalizeItems(body) {
  let raw = Array.isArray(body.items) ? body.items : [];
  // convenience: "topics" as a newline-separated string
  if (!raw.length && typeof body.topics === 'string') {
    raw = body.topics.split('\n').filter((t) => t.trim()).map((t) => ({ topic: t }));
  }
  const items = [];
  for (const [n, r] of raw.entries()) {
    const x = typeof r === 'string' ? { topic: r } : r || {};
    const topic = typeof x.topic === 'string' ? x.topic.replace(/\s+/g, ' ').trim() : '';
    const script = typeof x.script === 'string' ? x.script.trim() : '';
    if (!topic && !script && (typeof r === 'string' ? !r.trim() : !Object.keys(x).length)) continue; // ignore blank entries
    if (!topic && !script) throw new ValidationError(`Item ${n + 1}: provide a topic or a script`);
    if (topic.length > MAX_TOPIC) throw new ValidationError(`Item ${n + 1}: topic is longer than ${MAX_TOPIC} characters`);
    if (script && (script.length < 10 || script.length > MAX_SCRIPT)) throw new ValidationError(`Item ${n + 1}: script must be 10-${MAX_SCRIPT} characters`);
    if (!script && topic.length < 3) throw new ValidationError(`Item ${n + 1}: topic is too short`);
    const minutes = x.minutes == null ? null : Number(x.minutes);
    if (minutes != null && (!Number.isFinite(minutes) || minutes < 1 || minutes > 20)) throw new ValidationError(`Item ${n + 1}: minutes must be 1-20`);
    items.push({
      topic: topic || null,
      script: script || null,
      format: x.format === 'short' || x.format === 'long' ? x.format : null,
      minutes,
      presetId: typeof x.presetId === 'string' ? x.presetId : null,
    });
  }
  if (!items.length) throw new ValidationError('Add at least one topic or script');
  if (items.length > MAX_ITEMS) throw new ValidationError(`A batch can have at most ${MAX_ITEMS} items`);
  return items;
}

/** POST /api/batches  { name?, items:[{topic|script, format?, minutes?, presetId?}] | topics:"a\nb", ttsProvider?, voiceModel? } */
router.post('/', (req, res, next) => {
  try {
    const body = req.body || {};
    const items = normalizeItems(body);
    const settings = {};
    if (body.ttsProvider != null) {
      if (!PROVIDERS.includes(body.ttsProvider)) throw new ValidationError(`Invalid ttsProvider. Allowed: ${PROVIDERS.join(', ')}`);
      settings.ttsProvider = body.ttsProvider;
    }
    if (body.voiceModel != null) {
      const provider = settings.ttsProvider || require('../../config').tts.provider;
      if (provider === 'edge-tts' && !builtinIds('edge-tts').includes(body.voiceModel)) throw new ValidationError('Invalid voiceModel for Edge-TTS');
      if (typeof body.voiceModel !== 'string' || body.voiceModel.length > 200) throw new ValidationError('Invalid voiceModel');
      settings.voiceModel = body.voiceModel;
    }
    const { store, runner } = svc(req);
    const active = store.list().filter((b) => b.userId === req.userId && (b.status === 'queued' || b.status === 'running')).length;
    if (active >= MAX_ACTIVE_BATCHES_PER_USER) throw new ValidationError(`You already have ${active} active batches. Wait for one to finish or cancel it.`);
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : null;
    const batch = store.create({ userId: req.userId, name, items, settings });
    runner.enqueue();
    res.status(201).json(batch);
  } catch (err) { next(err); }
});

router.get('/', (req, res, next) => {
  try {
    res.json(svc(req).store.list().filter((b) => b.userId === req.userId).map(summarize));
  } catch (err) { next(err); }
});

router.get('/:id', (req, res, next) => {
  try { res.json(owned(req, req.params.id)); } catch (err) { next(err); }
});

/** Stops items that have not started; a render in progress finishes. */
router.post('/:id/cancel', (req, res, next) => {
  try {
    owned(req, req.params.id);
    res.json(svc(req).runner.cancel(req.params.id));
  } catch (err) { next(err); }
});

router.post('/:id/items/:index/retry', (req, res, next) => {
  try {
    owned(req, req.params.id);
    const updated = svc(req).runner.retryItem(req.params.id, Number(req.params.index));
    if (!updated) throw new ValidationError('Only failed or cancelled items can be retried');
    res.json(updated);
  } catch (err) { next(err); }
});

module.exports = router;
