'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../../config');
const { NotFoundError, ValidationError } = require('../../lib/errors');
const { buildTextCardAsset } = require('../director/scene-director');

/**
 * "Swap this visual" — change ONE scene of a finished video.
 *
 *   1. listAlternatives(): search the providers for other visuals for that scene (or for text the
 *      user typed) and remember the candidates SERVER-SIDE under opaque ids for 15 minutes.
 *   2. swapScene(): the client sends only a candidate id (or 'card'). The server downloads from the
 *      URL it already holds — a client can never make the server fetch an arbitrary URL.
 *   3. The video is re-rendered for just that scene (other scene clips are reused) and the job's
 *      video is replaced when it finishes. The job stays COMPLETE; progress is in `job.swap`.
 *
 * All collaborators are injectable so the logic is testable without FFmpeg or the network.
 */

const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_QUERY_CHARS = 120;

function createSwapService(deps) {
  const {
    jobManager,
    findAlternativeCandidates,
    downloadCandidateAsset,
    renderVideo,
    getModeConfig,
    logger,
    now = () => Date.now(),
  } = deps;

  const cache = new Map(); // `${jobId}:${sceneIndex}` -> { at, candidates: Map(id -> candidate), query }
  const busy = new Set();  // jobIds currently swapping

  const keyOf = (jobId, sceneIndex) => `${jobId}:${sceneIndex}`;
  const gc = () => { for (const [k, v] of cache) if (now() - v.at > CACHE_TTL_MS) cache.delete(k); };

  function loadScene(jobId, sceneIndex) {
    const job = jobManager.getJob(jobId);
    if (job.status !== 'COMPLETE') throw new ValidationError('Visuals can only be swapped on a finished video');
    const pos = (job.scenes || []).findIndex((s) => s.index === sceneIndex);
    if (pos < 0) throw new NotFoundError(`Scene ${sceneIndex} not found`);
    return { job, pos, scene: job.scenes[pos] };
  }

  const keyForAsset = (a) => (a && a.provider && a.providerId ? `${a.provider}:${a.providerId}` : null);

  /** Public view of a candidate (no server-side details beyond what the browser needs to preview it). */
  const publicView = (id, c) => ({
    id, type: c.type, provider: c.provider, previewUrl: c.url, alt: c.alt || null,
    width: c.width || null, height: c.height || null, duration: c.duration || null, attribution: c.attribution || null,
  });

  async function listAlternatives(jobId, sceneIndex, { query = null } = {}) {
    gc();
    const { job, scene } = loadScene(jobId, sceneIndex);
    const q = typeof query === 'string' && query.trim() ? query.trim().slice(0, MAX_QUERY_CHARS) : null;
    const exclude = new Set();
    for (const s of job.scenes) for (const a of s.assets || []) { const k = keyForAsset(a); if (k) exclude.add(k); }
    for (const k of scene.swapHistory || []) exclude.add(k);

    const found = await findAlternativeCandidates(scene, {
      query: q, useWikimedia: job.useWikimedia !== false, excludeKeys: exclude,
      log: logger.child ? logger.child({ jobId, sceneIndex }) : logger,
    });
    const map = new Map();
    for (const c of found) map.set(crypto.randomBytes(6).toString('hex'), c);
    cache.set(keyOf(jobId, sceneIndex), { at: now(), candidates: map, query: q });
    return { query: q, candidates: [...map].map(([id, c]) => publicView(id, c)) };
  }

  /**
   * @param {{candidateId?:string, mode?:'card'}} choice
   * @returns {Promise<{started:true}>} resolves once the swap has been accepted; rendering continues in the background
   */
  async function swapScene(jobId, sceneIndex, choice = {}) {
    gc();
    const { scene } = loadScene(jobId, sceneIndex); // throws if not COMPLETE / no such scene
    if (busy.has(jobId)) throw Object.assign(new ValidationError('A swap is already in progress for this video'), { code: 'SWAP_BUSY' });

    let picked = null;
    if (choice.mode !== 'card') {
      const entry = cache.get(keyOf(jobId, sceneIndex));
      picked = entry && entry.candidates.get(String(choice.candidateId || ''));
      if (!picked) throw new ValidationError('That option has expired - load the alternatives again');
    }

    busy.add(jobId);
    jobManager.updateJob(jobId, { swap: { status: 'working', sceneIndex, startedAt: new Date().toISOString(), error: null } });
    // fire and forget: failures are reported through job.swap
    run(jobId, sceneIndex, picked, choice.mode === 'card').catch(() => {});
    return { started: true, sceneTitle: scene.text ? String(scene.text).slice(0, 60) : null };
  }

  async function run(jobId, sceneIndex, candidate, asCard) {
    const log = logger.child ? logger.child({ jobId, sceneIndex, swap: true }) : logger;
    try {
      const { job, pos, scene } = loadScene(jobId, sceneIndex);
      const asset = asCard
        ? buildTextCardAsset(scene, 'user_swap')
        : await downloadCandidateAsset(scene, candidate, jobId, log, 'swap');

      const newScene = {
        ...scene,
        assets: [asset],
        captionsEnabled: scene.captionsEnabled === false && scene.assets?.[0]?.primitive === 'cited_quote' ? true : scene.captionsEnabled,
        visualQA: { status: 'user_swapped', score: null },
        swapHistory: [...(scene.swapHistory || []), keyForAsset(scene.assets && scene.assets[0])].filter(Boolean),
        swapCount: (scene.swapCount || 0) + 1,
      };
      const scenes = job.scenes.slice();
      scenes[pos] = newScene;

      const modeConfig = job.modeConfig || getModeConfig(job.videoMode || 'documentary');
      const musicConfig = job.musicSelection
        ? { path: job.musicSelection.path, volume: job.musicSelection.config.volume, fadeIn: job.musicSelection.config.fadeIn, fadeOut: job.musicSelection.config.fadeOut }
        : null;

      // render to a temp name, then replace atomically so the player never sees a half-written file
      const nextName = `video.swap-${Date.now()}.mp4`;
      const nextPath = await renderVideo(scenes, jobId, log, null, modeConfig, musicConfig, { onlyScenes: [sceneIndex], outputName: nextName });
      const finalPath = job.outputPath && path.dirname(job.outputPath) === path.dirname(nextPath) ? job.outputPath : path.join(path.dirname(nextPath), 'video.mp4');
      fs.renameSync(nextPath, finalPath);

      jobManager.updateJob(jobId, {
        scenes,
        outputPath: finalPath,
        videoRevision: (job.videoRevision || 0) + 1,
        swap: { status: 'done', sceneIndex, finishedAt: new Date().toISOString(), error: null },
      });
      cache.delete(keyOf(jobId, sceneIndex));
      log.info('Scene visual swapped');
    } catch (err) {
      log.warn({ err: err.message }, 'Swap failed');
      try {
        jobManager.updateJob(jobId, { swap: { status: 'failed', sceneIndex, error: String(err.message).slice(0, 200), finishedAt: new Date().toISOString() } });
      } catch { /* job vanished */ }
    } finally {
      busy.delete(jobId);
    }
  }

  return { listAlternatives, swapScene, _cache: cache, _busy: busy };
}

let singleton = null;
function getSwapService() {
  if (singleton) return singleton;
  const logger = require('../../lib/logger');
  const jobManager = require('../../jobs/job.manager');
  const { getModeConfig } = require('../../config/modes.config');
  const { renderVideo } = require('../video/video.service');
  const { findAlternativeCandidates, downloadCandidateAsset } = require('../resource/resource.service');
  singleton = createSwapService({ jobManager, findAlternativeCandidates, downloadCandidateAsset, renderVideo, getModeConfig, logger });
  return singleton;
}

module.exports = { createSwapService, getSwapService, CACHE_TTL_MS };
