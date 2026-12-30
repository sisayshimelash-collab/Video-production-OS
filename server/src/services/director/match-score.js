'use strict';

/**
 * Match Score - how well does each picture fit the words spoken over it? Measured BEFORE rendering.
 *
 * A "unit" is one shot of a scene (or the scene itself when it was not cut into shots). Each unit gets a
 * score 0-100 from three signals:
 *
 *   text    (30%)  the visual's description vs the unit's own narration + intended keywords   (free, offline)
 *   look    (55%)  Gemini looks at a frame and scores how well it illustrates THAT line       (batched, ~1 call / 6)
 *   quality (15%)  resolution, orientation, re-used / duplicate picture                       (free, offline)
 *
 * Missing signals are left out and the others re-weighted (no Gemini key => text + quality only).
 *
 * Bands (Balanced): ideal >= 80, ok >= 60, weak >= 35, wrong < 35. What happens:
 *   ideal  keep
 *   ok     keep; one cheap improvement attempt if budget is left
 *   weak   search again (Gemini's better query + the shot's own idea + generic), replace only if it wins by >= 10
 *   wrong  replace if anything reaches "ok"; otherwise never show misleading footage: merge the shot into its
 *          neighbour (or a title card when the scene is a single picture). Removing footage needs the Gemini look;
 *          without a key only a clearly better replacement is applied.
 *
 * Never touched: generated cards, Wikipedia/web source clips (scored by the passage matcher), AI/custom visuals,
 * and anything the user picked by hand (scored, but locked).
 * Failure policy: any error keeps the current visuals - this step can never fail a job.
 */

const fs = require('fs');
const path = require('path');
const { extractSceneTerms, scoreCandidate, isUninformative, rankCandidates } = require('./relevance');
const { buildVisionPrompt, parseVisionResponse, extractFrame, defaultCallModel, usableFile, BATCH_SIZE } = require('./vision-check');
const { buildTextCardAsset, genericQueriesFor } = require('./scene-director');

const WEIGHTS = { text: 0.30, look: 0.55, quality: 0.15 };
const MODES = {
  lenient: { ideal: 70, ok: 50, weak: 30, improve: 12 },
  balanced: { ideal: 80, ok: 60, weak: 35, improve: 10 },
  strict: { ideal: 85, ok: 70, weak: 45, improve: 8 },
};
const MAX_VISION_UNITS = 120; // beyond this the rest are scored on text + quality only

function thresholdsFor(mode) { return MODES[mode] || MODES.balanced; }

// ─── Signals ───────────────────────────────────────────────────────────────────

/** Pseudo scene for ONE unit: its own narration, its own search idea, the scene's names. */
function unitScene(scene, unit) {
  return {
    ...scene,
    text: unit.text || scene.text,
    searchKeywords: unit.query || scene.searchKeywords,
    visualPrompt: unit.query || scene.visualPrompt,
    visualContract: unit.query ? undefined : scene.visualContract,
  };
}

/** 0-100, or null when the provider gave no real description (nothing to compare). */
function textFit(asset, pseudo) {
  if (!asset || isUninformative(asset, pseudo)) return null;
  const f = scoreCandidate(asset, extractSceneTerms(pseudo));
  return Math.round(Math.min(1, f / 0.5) * 100);
}

/** 0-100 from facts we know without looking at pixels. */
function qualityFit(asset, { outW = 1920, outH = 1080, duplicateNearby = false } = {}) {
  let q = 85;
  const w = Number(asset.width);
  const h = Number(asset.height);
  if (w > 0 && h > 0) {
    if (Math.max(w, h) < 1000) q -= 25;
    else if (Math.max(w, h) < 1600) q -= 10;
    const assetLandscape = w >= h;
    if (assetLandscape !== (outW >= outH) && Math.abs(w / h - 1) > 0.1) q -= 20; // will be heavily cropped
  }
  if (asset.reusedForShot) q -= 30;
  if (duplicateNearby) q -= 25;
  return Math.max(0, Math.min(100, q));
}

function combine({ text, look, quality }) {
  const parts = [['text', text], ['look', look], ['quality', quality]].filter(([, v]) => v != null);
  const wsum = parts.reduce((a, [k]) => a + WEIGHTS[k], 0);
  if (!wsum) return 0;
  return Math.round(parts.reduce((a, [k, v]) => a + v * WEIGHTS[k], 0) / wsum);
}

function bandOf(score, t) {
  if (score >= t.ideal) return 'ideal';
  if (score >= t.ok) return 'ok';
  if (score >= t.weak) return 'weak';
  return 'wrong';
}

// ─── Units ─────────────────────────────────────────────────────────────────────

const isSource = (a) => a && (a.source === 'wikipedia_source' || a.source === 'web_source');
const isLocked = (a) => a && a.source === 'user_swap';
const isUnmatchable = (a) => !a || a.type === 'primitive' || a.source === 'ai_generated' || a.source === 'custom_upload';

function unitsOf(scene) {
  if (Array.isArray(scene.shots) && scene.shots.length > 1) {
    return scene.shots.map((sh, k) => ({
      shot: k, asset: sh.assets && sh.assets[0], text: sh.text || scene.text,
      query: sh.assets && sh.assets[0] && sh.assets[0].shotQuery, duration: sh.duration,
    }));
  }
  return [{ shot: null, asset: scene.assets && scene.assets[0], text: scene.text, query: null, duration: scene.actualDuration }];
}

function setAsset(scene, unit, asset) {
  if (unit.shot == null) { scene.assets = [asset]; return; }
  scene.shots = scene.shots.map((sh, k) => (k === unit.shot ? { ...sh, assets: [asset] } : sh));
  if (unit.shot === 0) scene.assets = [asset];
}

function setMatch(scene, unit, match) {
  if (unit.shot == null) scene.visualQA = { ...(scene.visualQA || {}), match };
  else scene.shots = scene.shots.map((sh, k) => (k === unit.shot ? { ...sh, match } : sh));
}

/** Remove shot k by giving its time to a neighbour. Returns false when it is the only shot. */
function mergeShot(scene, k) {
  const shots = scene.shots;
  if (!Array.isArray(shots) || shots.length < 2) return false;
  const into = k > 0 ? k - 1 : 1;
  const merged = shots.map((s) => ({ ...s }));
  merged[into].duration = Math.round((merged[into].duration + merged[k].duration) * 1000) / 1000;
  merged.splice(k, 1);
  let t = 0;
  merged.forEach((s, i) => { s.index = i; s.start = Math.round(t * 1000) / 1000; t += s.duration; s.end = Math.round(t * 1000) / 1000; });
  if (merged.length === 1) { scene.assets = [merged[0].assets[0]]; delete scene.shots; } else { scene.shots = merged; scene.assets = [merged[0].assets[0]]; }
  return true;
}

// ─── Main ──────────────────────────────────────────────────────────────────────

/**
 * @param {Object[]} scenes  after shots + source shots were added
 * @param {Object} ctx
 *   apiKey, log, workDir, usedIds:Set, mode:'lenient'|'balanced'|'strict', maxRepairs (20),
 *   outW/outH, searchCandidates(query, pseudoScene)->Candidate[], downloadCandidate(candidate, scene, tag)->asset|null,
 *   deps: { callModel, extractFrame, fileUsable }
 * @returns {Promise<{scenes:Object[], match:Object}>}
 */
async function matchReview(scenes, ctx) {
  const { apiKey, log, workDir, usedIds = new Set() } = ctx;
  const T = thresholdsFor(ctx.mode);
  const maxRepairs = ctx.maxRepairs ?? 20;
  const callModel = ctx.deps?.callModel || defaultCallModel;
  const grab = ctx.deps?.extractFrame || extractFrame;
  const usable = ctx.deps?.fileUsable || usableFile;
  const summary = {
    mode: ctx.mode || 'balanced', thresholds: T, units: 0, scored: 0, average: null,
    ideal: 0, ok: 0, weak: 0, wrong: 0, idealShare: null,
    repaired: 0, merged: 0, cards: 0, errors: 0, lookUsed: false,
  };
  const out = scenes.map((s) => ({ ...s }));

  // 1. every unit that can be judged
  const units = [];
  const seenKeys = [];
  out.forEach((scene, si) => {
    for (const unit of unitsOf(scene)) {
      const a = unit.asset;
      if (!a) continue;
      if (isUnmatchable(a)) continue;
      const key = a.provider && a.providerId ? `${a.provider}:${a.providerId}` : null;
      const dupNearby = !!(key && seenKeys.slice(-4).includes(key) && !a.reusedForShot);
      if (key) seenKeys.push(key);
      units.push({ si, unit, scene, asset: a, key, dupNearby, pseudo: null, text: null, look: null, lookReason: null, betterQuery: null, quality: null });
    }
  });
  summary.units = units.length;
  if (!units.length) return { scenes: out, match: summary };

  // 2. offline signals
  for (const u of units) {
    u.pseudo = unitScene(out[u.si], u.unit);
    if (isSource(u.asset)) {
      const m = Math.round(Math.min(1, Number(u.asset.matchScore) || 0.6) * 100);
      u.text = Math.max(70, m);
      u.quality = 90;
      u.look = u.text; // matched sentence-by-sentence already; no vision call needed
      u.source = true;
      continue;
    }
    u.text = textFit(u.asset, u.pseudo);
    u.quality = qualityFit(u.asset, { outW: ctx.outW, outH: ctx.outH, duplicateNearby: u.dupNearby });
  }

  // 3. look: Gemini sees a frame of each unit next to ITS narration line
  if (apiKey) {
    fs.mkdirSync(workDir, { recursive: true });
    const lookable = [];
    for (const u of units) {
      if (u.source || lookable.length >= MAX_VISION_UNITS) continue;
      if (!usable(u.asset.localPath)) continue;
      const dest = path.join(workDir, `m_${u.scene.index}_${u.unit.shot == null ? 'x' : u.unit.shot}.jpg`);
      const at = u.asset.type === 'video' ? Math.min(Math.max(0.5, (u.unit.duration || 2) / 2), 4) : 0;
      if (await grab(u.asset.localPath, dest, u.asset.type === 'video', at)) { u.frame = dest; lookable.push(u); }
    }
    for (let off = 0; off < lookable.length; off += BATCH_SIZE) {
      const batch = lookable.slice(off, off + BATCH_SIZE);
      try {
        const text = await callModel(
          buildVisionPrompt(batch.map((u) => ({ scene: u.pseudo }))),
          batch.map((u) => ({ mimeType: 'image/jpeg', data: fs.readFileSync(u.frame).toString('base64') })),
          apiKey,
        );
        const parsed = parseVisionResponse(text, batch.length);
        if (!parsed) throw new Error('unparseable vision response');
        batch.forEach((u, k) => { if (parsed[k]) { u.look = parsed[k].score * 10; u.lookReason = parsed[k].reason; u.betterQuery = parsed[k].betterQuery; summary.lookUsed = true; } });
      } catch (err) {
        summary.errors += 1;
        log.warn({ err: err.message }, 'Match score: vision batch failed - those shots use text + quality only');
      }
    }
  }

  // 4. score + band
  for (const u of units) {
    u.score = combine(u);
    u.band = bandOf(u.score, T);
    u.confident = u.look != null;
  }

  // 5. repairs, worst first, within budget
  const lockedOrSource = (u) => u.source || isLocked(u.asset);
  const wantsRepair = (u) => !lockedOrSource(u) && (u.band === 'weak' || u.band === 'wrong' || u.band === 'ok')
    && (u.confident || (u.text != null && u.text < 20));
  const queue = units.filter(wantsRepair).sort((a, b) => a.score - b.score);
  let budget = maxRepairs;
  const mergeLater = [];

  for (const u of queue) {
    const canSearch = budget > 0;
    if (!canSearch && u.band !== 'wrong') continue;                          // out of budget: only still handle the clearly wrong ones
    if (u.band === 'ok' && budget <= Math.ceil(maxRepairs / 2)) continue;    // keep half the budget for real problems
    const scene = out[u.si];
    const queries = !canSearch ? [] : [...new Set([u.betterQuery, u.unit.query, ...genericQueriesFor(scene, { includeThemed: false }).slice(0, 2)]
      .filter(Boolean).map((q) => String(q).toLowerCase()))].slice(0, u.band === 'ok' ? 1 : 2);
    let best = null;

    for (const [qi, q] of queries.entries()) {
      let cands = [];
      try { cands = await ctx.searchCandidates(q, u.pseudo); } catch { cands = []; }
      const next = rankCandidates(cands, u.pseudo).find((c) => { const k = `${c.provider}:${c.providerId}`; return k !== u.key && !usedIds.has(k); });
      if (!next) continue;
      let asset = null;
      try { asset = await ctx.downloadCandidate(next, scene, `m${scene.index}_${u.unit.shot == null ? 'x' : u.unit.shot}_${qi}`); } catch { asset = null; }
      if (!asset || !usable(asset.localPath)) continue;
      usedIds.add(`${asset.provider}:${asset.providerId}`);

      // verify the replacement with the same three signals
      const nt = textFit(asset, u.pseudo);
      const nq = qualityFit(asset, { outW: ctx.outW, outH: ctx.outH });
      let nl = null;
      if (apiKey) {
        try {
          const frame = path.join(workDir, `m_${scene.index}_${u.unit.shot == null ? 'x' : u.unit.shot}_v2.jpg`);
          const at = asset.type === 'video' ? Math.min(Math.max(0.5, (u.unit.duration || 2) / 2), 4) : 0;
          if (await grab(asset.localPath, frame, asset.type === 'video', at)) {
            const text = await callModel(buildVisionPrompt([{ scene: u.pseudo }]), [{ mimeType: 'image/jpeg', data: fs.readFileSync(frame).toString('base64') }], apiKey);
            const r = (parseVisionResponse(text, 1) || [null])[0];
            if (r) nl = r.score * 10;
          }
        } catch (err) { summary.errors += 1; log.warn({ err: err.message }, 'Match score: verification failed'); }
      }
      const ns = combine({ text: nt, look: nl, quality: nq });
      // with a model: it must have looked; keyless: only trust a strong text fit
      const trusted = nl != null || (!apiKey && nt != null && nt >= 60);
      if (trusted && (!best || ns > best.score)) {
        if (best) { try { fs.unlinkSync(best.asset.localPath); } catch { /* ignore */ } }
        best = { asset, score: ns, text: nt, look: nl, quality: nq, query: q };
      } else { try { fs.unlinkSync(asset.localPath); } catch { /* ignore */ } }
      if (best && best.score >= T.ideal) break;
    }
    if (canSearch) budget -= 1; // budget counts units worked on, not queries

    const beats = best && best.score >= u.score + T.improve;
    const good = best && best.score >= T.ok;
    // wrong: only a real fix (reaches "ok") is accepted; weak/ok: must win by the improvement margin
    if (best && (u.band === 'wrong' ? good : beats)) {
      const prev = u.score;
      setAsset(scene, u.unit, { ...best.asset, shotQuery: u.unit.query || best.query, repairedByMatch: true });
      Object.assign(u, { score: best.score, text: best.text, look: best.look, quality: best.quality, band: bandOf(best.score, T), action: 'replaced', previousScore: prev });
      summary.repaired += 1;
      log.info({ sceneIndex: scene.index, shot: u.unit.shot, from: prev, to: best.score }, 'Match score: visual replaced');
      continue;
    }
    if (best) { try { fs.unlinkSync(best.asset.localPath); } catch { /* ignore */ } }

    if (u.band === 'wrong' && u.confident) {
      // never show misleading footage (only on evidence from an actual look - alt-text wording alone is too noisy to remove footage)
      if (u.unit.shot != null) { mergeLater.push(u); u.action = 'merged'; }
      else { setAsset(scene, u.unit, buildTextCardAsset(scene, 'match_rejected')); scene.visualQA = { ...(scene.visualQA || {}), status: 'fallback_card', reason: 'match score: visual unrelated to narration' }; u.action = 'card'; summary.cards += 1; }
      log.warn({ sceneIndex: scene.index, shot: u.unit.shot, score: u.score, reason: u.lookReason }, `Match score: wrong visual -> ${u.action}`);
    }
  }

  // 6. store scores, then apply merges (highest shot index first so earlier indexes stay valid)
  for (const u of units) {
    const scene = out[u.si];
    if (u.action === 'merged') continue;
    setMatch(scene, u.unit, {
      score: u.score, band: u.band, text: u.text, look: u.look, quality: u.quality,
      reason: u.lookReason || null, action: u.action || (lockedOrSource(u) ? 'locked' : 'kept'), previousScore: u.previousScore ?? null,
    });
  }
  for (const u of mergeLater.sort((a, b) => b.unit.shot - a.unit.shot)) {
    if (mergeShot(out[u.si], u.unit.shot)) summary.merged += 1;
    else { setAsset(out[u.si], { shot: null }, buildTextCardAsset(out[u.si], 'match_rejected')); summary.cards += 1; }
  }

  // 7. headline numbers (final bands, merged units excluded)
  const final = units.filter((u) => u.action !== 'merged');
  for (const u of final) summary[u.band] += 1;
  summary.scored = final.length;
  summary.average = final.length ? Math.round(final.reduce((a, u) => a + u.score, 0) / final.length) : null;
  summary.idealShare = final.length ? Math.round((summary.ideal / final.length) * 100) / 100 : null;
  try { fs.rmSync(workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  log.info({ ...summary, thresholds: undefined }, 'Match score review complete');
  return { scenes: out, match: summary };
}

module.exports = { matchReview, combine, bandOf, textFit, qualityFit, unitsOf, mergeShot, thresholdsFor, MODES, WEIGHTS };
