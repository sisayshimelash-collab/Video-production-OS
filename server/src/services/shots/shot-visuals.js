'use strict';

/**
 * Shot visuals — gives every shot of a scene its own picture.
 *
 * Shot 0 keeps the visual the director already chose for the scene. Every further shot searches
 * with the next of the scene's own visual ideas (its comma-separated keywords, then the fallback
 * keywords), takes the best-ranked candidate that is not already used anywhere in the video, and
 * downloads it. If nothing fresh can be found the shot reuses an earlier visual of the scene
 * (the renderer gives it a different camera move) - the video never fails because of this step.
 *
 * Only scenes whose visual is a real photo/clip are split. Generated cards (stat, quote, title),
 * AI-generated images and custom uploads keep a single shot.
 *
 * All I/O is injected so this stays unit-testable:
 *   search(query)                      -> candidates[]  (provider results)
 *   rank(candidates, scene)            -> candidates[]  (best first)
 *   download(candidate, scene, shotIx) -> asset | null  (asset has localPath)
 */

const { planShots } = require('./shot-planner');
const { sceneEnergy, shotSecondsFor } = require('../editing/edit-style');

function splitKeywords(str) {
  return String(str || '')
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
}

/** The scene's visual ideas, most specific first, de-duplicated. */
function shotQueries(scene) {
  const contract = scene.visualContract && scene.visualContract.assetFallback;
  const primary = (contract && contract.searchKeywords) || scene.searchKeywords || scene.visualPrompt;
  const fallback = contract && contract.searchKeywordsFallback;
  const out = [];
  const seen = new Set();
  for (const q of [...splitKeywords(primary), ...splitKeywords(fallback)]) {
    const key = q.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(q); }
  }
  return out;
}

function isSplittable(scene) {
  const a = scene && Array.isArray(scene.assets) ? scene.assets[0] : null;
  if (!a || a.type === 'primitive') return false;
  if (a.source === 'ai_generated' || a.source === 'user_swap' || a.source === 'custom_upload') return false;
  if (!a.localPath) return false;
  return a.type === 'video' || a.type === 'image';
}

const keyOf = (c) => `${c.provider}:${c.providerId}`;

async function buildShotsForScene(scene, ctx) {
  const { shotSeconds, usedIds, search, rank, download, log, style } = ctx;
  let plan;
  if (style) {
    // rhythm: the opening scene is a hook burst, lists burst, quotes/outro breathe
    const energy = sceneEnergy(scene, ctx.sceneIdx ?? 0, ctx.sceneTotal ?? 1);
    const hook = ctx.sceneIdx === 0 && style.hook.seconds > 0 ? style.hook : null;
    plan = planShots(scene, {
      shotSeconds: shotSecondsFor(shotSeconds, style, energy),
      minShot: energy === 'burst' || hook ? 0.7 : undefined,
      hook,
    });
    scene.energy = energy;
  } else {
    plan = planShots(scene, { shotSeconds });
  }
  const base = scene.assets[0];
  if (plan.length <= 1) return null;

  const queries = shotQueries(scene);
  const pickedAssets = [base];
  const shots = [{ ...plan[0], assets: [base] }];

  for (let k = 1; k < plan.length; k++) {
    let asset = null;
    if (queries.length) {
      const query = queries[(k - 1) % queries.length];
      try {
        const found = await search(query);
        const ranked = rank(found || [], { ...scene, searchKeywords: query, visualPrompt: query, visualContract: undefined });
        const fresh = ranked.find((c) => !usedIds.has(keyOf(c)));
        if (fresh) {
          usedIds.add(keyOf(fresh));
          asset = await download(fresh, scene, k);
          if (!asset) usedIds.delete(keyOf(fresh));
        }
      } catch (err) {
        log.warn({ sceneIndex: scene.index, shot: k, err: err.message }, 'Shot visual search failed');
      }
    }
    if (asset) {
      asset.shotQuery = queries.length ? queries[(k - 1) % queries.length] : undefined;
      pickedAssets.push(asset);
    } else {
      // reuse an earlier picture of this scene (renderer varies the camera move per shot)
      asset = { ...pickedAssets[(k - 1) % pickedAssets.length], reusedForShot: true };
    }
    shots.push({ ...plan[k], assets: [asset] });
  }
  return shots;
}

/**
 * @param {Object[]} scenes
 * @param {Object} ctx { shotSeconds, usedIds:Set, search, rank, download, log, concurrency }
 * @returns {Promise<{scenes:Object[], summary:Object}>}
 */
async function addShotVisuals(scenes, ctx) {
  const log = ctx.log;
  const concurrency = Math.max(1, ctx.concurrency || 3);
  const out = scenes.map((s) => ({ ...s }));
  const todo = out.map((s, i) => i).filter((i) => isSplittable(out[i]));
  const summary = { scenesSplit: 0, shots: 0, newVisuals: 0, reused: 0 };

  let cursor = 0;
  async function worker() {
    while (cursor < todo.length) {
      const i = todo[cursor++];
      try {
        const shots = await buildShotsForScene(out[i], { ...ctx, sceneIdx: i, sceneTotal: out.length });
        if (shots) {
          out[i].shots = shots;
          summary.scenesSplit += 1;
          summary.shots += shots.length;
          for (const sh of shots.slice(1)) sh.assets[0].reusedForShot ? (summary.reused += 1) : (summary.newVisuals += 1);
        }
      } catch (err) {
        log.warn({ sceneIndex: out[i].index, err: err.message }, 'Shot planning failed - scene keeps a single visual');
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, worker));
  // scenes without a split count as one shot each in the headline number
  summary.totalShots = out.reduce((n, s) => n + (s.shots ? s.shots.length : 1), 0);
  log.info(summary, 'Shot visuals added');
  return { scenes: out, summary };
}

module.exports = { addShotVisuals, shotQueries, isSplittable, buildShotsForScene };
