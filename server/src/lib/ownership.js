'use strict';

/**
 * Who may touch what. One place for the rules so every route applies the same ones.
 *
 * Reading:  the job's owner. A job with no owner (created before accounts existed) is not locked.
 * Deleting: the owner only. An ownerless job counts as yours when your video library lists it.
 */

const path = require('path');
const config = require('../config');

const same = (a, b) => a != null && b != null && String(a) === String(b);

const canReadJob = (job, userId) => !!job && (job.userId == null || same(job.userId, userId));

/** @param {Set<string>} libraryJobIds job ids in this user's video library */
const canDeleteFromJob = (job, userId, libraryJobIds) =>
  !!job && (job.userId == null ? libraryJobIds.has(job.id) : same(job.userId, userId));

/** A single path segment: no separators, no "..", no hidden files. */
const isSafeSegment = (s) => typeof s === 'string' && /^[^./\\\0][^/\\\0]*$/.test(s);

/**
 * Absolute path of a file this user uploaded for a custom scene (storage-relative input),
 * or null when it points anywhere else.
 */
function resolveOwnUpload(filePath, userId) {
  if (typeof filePath !== 'string' || !filePath || filePath.includes('\0') || userId == null) return null;
  const own = path.resolve(config.storage.root, 'custom-uploads', String(userId));
  const abs = path.resolve(config.storage.root, filePath.replace(/\\/g, '/'));
  return abs.startsWith(own + path.sep) ? abs : null;
}

module.exports = { canReadJob, canDeleteFromJob, isSafeSegment, resolveOwnUpload };
