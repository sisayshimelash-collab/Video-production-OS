'use strict';

/**
 * /api/storage - generated files, behind authentication and ownership checks.
 *
 *   GET  /api/storage/<path>                 Bearer token + ownership, OR a signed link (?exp=&sig=)
 *   POST /api/storage/sign { path }          Bearer token + ownership -> { url } valid for 15 minutes
 *
 * Signed links exist because <audio>, <img> and <video> tags cannot send an Authorization header.
 * What may be read (everything else is a 404):
 *   jobs/<jobId>/...     the job's owner
 *   exports/<jobId>/...  the job's owner
 *   music/library/...    any signed-in user (the music library is shared)
 */

const crypto = require('crypto');
const path = require('path');
const express = require('express');
const config = require('../../config');
const jobManager = require('../../jobs/job.manager');
const { requireAuth } = require('../middleware/auth.middleware');

const router = express.Router();
const LINK_TTL_MS = 15 * 60 * 1000;

const secret = () => crypto.createHash('sha256').update(`storage-link:${config.jwt.secret}`).digest();
const sign = (relPath, exp) => crypto.createHmac('sha256', secret()).update(`${relPath}\n${exp}`).digest('hex');

function validSignature(relPath, exp, sig) {
  if (!/^\d{10,16}$/.test(String(exp)) || !/^[0-9a-f]{64}$/.test(String(sig))) return false;
  if (Number(exp) < Date.now()) return false;
  const want = Buffer.from(sign(relPath, exp), 'hex');
  const got = Buffer.from(String(sig), 'hex');
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** Normalises a user-supplied path to storage-relative form, or null if it is unsafe. */
function cleanRelPath(input) {
  let p = String(input || '').replace(/\\/g, '/');
  try { p = decodeURIComponent(p); } catch { return null; }
  p = p.replace(/^\/+/, '').replace(/^(api\/)?storage\//, '');
  if (!p || p.includes('\0')) return null;
  const parts = p.split('/');
  if (parts.some((s) => s === '..' || s === '.' || s === '' || s.startsWith('.'))) return null;
  return parts.join('/');
}

/** Is this user allowed to read this storage-relative path? */
function authorize(relPath, userId, getJob = jobManager.getJob) {
  const parts = relPath.split('/');
  if ((parts[0] === 'jobs' || parts[0] === 'exports') && parts.length >= 3) {
    let job;
    try { job = getJob(parts[1]); } catch { return false; }
    if (!job) return false;
    // same rule as the jobs routes: a job with no owner (created before accounts existed) is not locked
    return job.userId == null || String(job.userId) === String(userId);
  }
  if (parts[0] === 'music' && parts[1] === 'library' && parts.length >= 3) return true;
  return false;
}

function resolveInside(relPath) {
  const root = path.resolve(config.storage.root);
  const abs = path.resolve(root, relPath);
  return abs.startsWith(root + path.sep) ? abs : null;
}

router.post('/sign', requireAuth, (req, res) => {
  const rel = cleanRelPath(req.body && req.body.path);
  if (!rel || !authorize(rel, req.userId)) return res.status(404).json({ error: 'Not found' });
  const exp = Date.now() + LINK_TTL_MS;
  res.json({ url: `/api/storage/${rel.split('/').map(encodeURIComponent).join('/')}?exp=${exp}&sig=${sign(rel, exp)}`, expiresAt: exp });
});

router.get(/^\/(.+)$/, (req, res, next) => {
  const rel = cleanRelPath(req.params[0]);
  if (!rel) return res.status(404).json({ error: 'Not found' });
  const send = () => {
    const abs = resolveInside(rel);
    if (!abs) return res.status(404).json({ error: 'Not found' });
    res.sendFile(abs, { dotfiles: 'deny', headers: { 'Cache-Control': 'private, max-age=300' } }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: 'Not found' });
    });
  };
  if (req.query.sig && validSignature(rel, req.query.exp, req.query.sig)) return send();
  requireAuth(req, res, (err) => {
    if (err) return next(err);
    if (!authorize(rel, req.userId)) return res.status(404).json({ error: 'Not found' });
    send();
  });
});

module.exports = router;
module.exports._test = { cleanRelPath, authorize, sign, validSignature, resolveInside };
