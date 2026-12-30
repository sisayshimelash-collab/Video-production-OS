'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { rankCandidates } = require('./relevance');
const { buildTextCardAsset, genericQueriesFor } = require('./scene-director');

/**
 * Director v2 — vision check.
 *
 * After assets are chosen, Gemini LOOKS at one frame per scene next to the
 * narration and scores how well it illustrates it (0-10). Scenes that score
 * poorly are re-picked once or twice with the model's suggested search query;
 * if nothing better turns up and the visual is clearly wrong, the scene gets a
 * title card instead of misleading footage.
 *
 * Failure policy: ANY error (no key, quota, timeout, bad JSON, ffmpeg) skips the
 * check and keeps the existing visuals. It never fails the pipeline.
 *
 * Cost: one multi-image call per BATCH_SIZE scenes, plus <= 2 single-image
 * verification calls per repaired scene, capped by maxRepairs.
 */

const BATCH_SIZE = 6;
const PASS_SCORE = 6; // >= acceptable illustration
const BAD_SCORE = 2; //  <= misleading / unrelated -> card if it cannot be repaired
const MIN_IMPROVEMENT = 2; // a replacement must beat the original by this much
const MODEL_CHAIN = ['gemini-2.5-flash', 'gemini-2.0-flash'];
const MODEL_TIMEOUT_MS = 45000;
const MAX_FRAME_PX = 768;

// ─── Frame extraction ──────────────────────────────────────────────────────────

/** One downscaled JPEG frame (image: the picture, video: ~1s in). Resolves true on success. */
function extractFrame(inputPath, outPath, isVideo = false, at = 1) {
  const attempt = (ss) =>
    new Promise((resolve) => {
      const args = ['-y', '-v', 'error'];
      if (isVideo) args.push('-ss', String(ss));
      args.push(
        '-i', inputPath, '-frames:v', '1',
        '-vf', `scale='min(${MAX_FRAME_PX},iw)':-2`, '-q:v', '5', outPath,
      );
      const p = spawn(process.env.VPOS_FFMPEG_PATH || 'ffmpeg', args, { windowsHide: true });
      p.on('error', () => resolve(false));
      p.on('close', (code) => resolve(code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 0));
    });
  return (async () => (await attempt(at)) || (isVideo ? attempt(0) : false))();
}

// ─── Prompt + parsing ──────────────────────────────────────────────────────────

function clip(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

function buildVisionPrompt(items) {
  const list = items
    .map((it, i) => `IMAGE ${i + 1}: narration = "${clip(it.scene.text, 280)}"` +
      (it.scene.searchKeywords || it.scene.visualContract?.assetFallback?.searchKeywords
        ? ` | intended visual = "${clip(it.scene.searchKeywords || it.scene.visualContract.assetFallback.searchKeywords, 80)}"`
        : ''))
    .join('\n');
  return `You are the visual QA reviewer for a faceless YouTube video. For each image below (given in order), judge how well it illustrates the narration spoken over it.

Score 0-10:
- 9-10: shows exactly what the narration describes
- 6-8: clearly relevant or an appropriate generic illustration of the topic
- 3-5: loosely related, generic or vague
- 0-2: unrelated, misleading, wrong era/place, or dominated by text, a watermark or a logo

Also give "betterQuery": 2-5 words, a concrete stock-photo search phrase that would find a better image (describe what to SHOW, not abstract ideas).

Return ONLY a JSON array, one object per image, in order, no markdown:
[{"image": 1, "score": 7, "reason": "max 12 words", "betterQuery": "roman soldiers marching road"}]

${list}`;
}

function parseVisionResponse(text, expected) {
  if (typeof text !== 'string') return null;
  const stripped = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/i, '').trim();
  const a = stripped.indexOf('[');
  const b = stripped.lastIndexOf(']');
  if (a < 0 || b <= a) return null;
  let arr;
  try {
    arr = JSON.parse(stripped.slice(a, b + 1));
  } catch {
    return null;
  }
  if (!Array.isArray(arr)) return null;
  const out = new Array(expected).fill(null);
  for (const row of arr) {
    const idx = Number(row && row.image) - 1;
    const score = Number(row && row.score);
    if (!Number.isInteger(idx) || idx < 0 || idx >= expected || !Number.isFinite(score)) continue;
    out[idx] = {
      score: Math.max(0, Math.min(10, Math.round(score))),
      reason: clip(row.reason, 120) || null,
      betterQuery: clip(row.betterQuery, 60) || null,
    };
  }
  return out;
}

async function defaultCallModel(prompt, images, apiKey) {
  const { GoogleGenAI } = require('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  const parts = [{ text: prompt }, ...images.map((im) => ({ inlineData: { mimeType: im.mimeType, data: im.data } }))];
  let lastErr;
  for (const model of MODEL_CHAIN) {
    let timer;
    try {
      const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('vision timeout')), MODEL_TIMEOUT_MS); });
      const res = await Promise.race([ai.models.generateContent({ model, contents: [{ role: 'user', parts }] }), timeout]);
      return res.text;
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

// ─── Review ────────────────────────────────────────────────────────────────────

function isCheckable(scene, usable) {
  const a = scene.assets && scene.assets[0];
  if (!a || a.type === 'primitive') return false;
  if (a.source === 'ai_generated' || a.source === 'custom_upload') return false; // not stock-matched
  return usable(a.localPath);
}

function usableFile(p) {
  try { return !!p && fs.existsSync(p) && fs.statSync(p).size > 0; } catch { return false; }
}

function b64(file) {
  return { mimeType: 'image/jpeg', data: fs.readFileSync(file).toString('base64') };
}

/**
 * @param {Object[]} scenes  after reviewScenes()
 * @param {Object} ctx
 *   apiKey, log, workDir
 *   usedIds: Set<string>
 *   searchCandidates(query, scene) -> Promise<Candidate[]>   (must not throw)
 *   downloadCandidate(candidate, scene) -> Promise<string|null>  local path
 *   maxRepairs (default 8)
 *   deps: { callModel(prompt, images, apiKey), extractFrame(input, out, isVideo) }
 * @returns {Promise<{scenes: Object[], vision: Object}>}
 */
async function visionReview(scenes, ctx) {
  const { apiKey, log, workDir, usedIds = new Set(), maxRepairs = 8 } = ctx;
  const callModel = ctx.deps?.callModel || defaultCallModel;
  const grab = ctx.deps?.extractFrame || extractFrame;
  const usable = ctx.deps?.fileUsable || usableFile;
  const vision = { enabled: true, checked: 0, passed: 0, weak: 0, repaired: 0, replacedWithCard: 0, errors: 0, repairedScenes: [], cardScenes: [] };

  if (!apiKey) return { scenes, vision: { ...vision, enabled: false } };

  fs.mkdirSync(workDir, { recursive: true });
  const out = scenes.map((s) => ({ ...s, visualQA: { ...(s.visualQA || {}) } }));
  const eligible = out.map((s, i) => i).filter((i) => isCheckable(out[i], usable));

  // frame per eligible scene
  const frames = new Map(); // sceneArrayIndex -> jpg path
  for (const i of eligible) {
    const a = out[i].assets[0];
    const dest = path.join(workDir, `frame_${out[i].index}.jpg`);
    if (await grab(a.localPath, dest, a.type === 'video')) frames.set(i, dest);
  }

  const checkedIdx = eligible.filter((i) => frames.has(i));
  const results = new Map(); // arrayIndex -> {score, reason, betterQuery}

  for (let off = 0; off < checkedIdx.length; off += BATCH_SIZE) {
    const batch = checkedIdx.slice(off, off + BATCH_SIZE);
    try {
      const text = await callModel(
        buildVisionPrompt(batch.map((i) => ({ scene: out[i] }))),
        batch.map((i) => b64(frames.get(i))),
        apiKey,
      );
      const parsed = parseVisionResponse(text, batch.length);
      if (!parsed) throw new Error('unparseable vision response');
      batch.forEach((i, k) => { if (parsed[k]) results.set(i, parsed[k]); });
    } catch (err) {
      vision.errors += 1;
      log.warn({ err: err.message, batch: batch.map((i) => out[i].index) }, 'Vision check failed for batch - keeping visuals as-is');
    }
  }

  for (const i of checkedIdx) {
    const r = results.get(i);
    if (!r) continue;
    vision.checked += 1;
    out[i].visualQA.vision = { score: r.score, reason: r.reason, action: 'kept' };
    if (r.score >= PASS_SCORE) vision.passed += 1;
    else { vision.weak += 1; out[i].visualQA.status = 'weak'; }
  }

  // ── Repair the worst scenes first, within budget ─────────────────────────────
  const weak = checkedIdx
    .filter((i) => results.has(i) && results.get(i).score < PASS_SCORE)
    .sort((a, b) => results.get(a).score - results.get(b).score)
    .slice(0, maxRepairs);

  for (const i of weak) {
    const scene = out[i];
    const before = results.get(i);
    const currentKey = `${scene.assets[0].provider}:${scene.assets[0].providerId}`;
    const queries = [...new Set([before.betterQuery, ...genericQueriesFor(scene, { includeThemed: false }).slice(0, 2)]
      .filter(Boolean).map((q) => q.toLowerCase()))].slice(0, 2);

    let replaced = false;
    for (const q of queries) {
      let cands = [];
      try { cands = await ctx.searchCandidates(q, scene); } catch { cands = []; }
      const next = rankCandidates(cands, scene)
        .find((c) => { const k = `${c.provider}:${c.providerId}`; return k !== currentKey && !usedIds.has(k); });
      if (!next) continue;

      const localPath = await ctx.downloadCandidate(next, scene);
      if (!localPath) continue;
      const key = `${next.provider}:${next.providerId}`;
      usedIds.add(key);

      const frame = path.join(workDir, `frame_${scene.index}_v2.jpg`);
      let after = null;
      try {
        if (await grab(localPath, frame, next.type === 'video')) {
          const text = await callModel(buildVisionPrompt([{ scene }]), [b64(frame)], apiKey);
          after = (parseVisionResponse(text, 1) || [null])[0];
        }
      } catch (err) {
        vision.errors += 1;
        log.warn({ err: err.message, sceneIndex: scene.index }, 'Vision verification of replacement failed');
      }

      if (after && after.score >= before.score + MIN_IMPROVEMENT) {
        scene.assets = [{ ...next, localPath, panEffect: next.type === 'image', repairedByVision: true }];
        scene.visualQA.status = after.score >= PASS_SCORE ? 'ok' : 'weak';
        scene.visualQA.vision = { score: after.score, reason: after.reason, action: 'replaced', previousScore: before.score, query: q };
        vision.repaired += 1;
        vision.repairedScenes.push(scene.index);
        replaced = true;
        log.info({ sceneIndex: scene.index, from: before.score, to: after.score, query: q }, 'Vision check: visual replaced');
        break;
      }
      try { fs.unlinkSync(localPath); } catch { /* ignore */ }
    }

    if (!replaced && before.score <= BAD_SCORE) {
      scene.assets = [buildTextCardAsset(scene, 'vision_rejected')];
      scene.visualQA.status = 'fallback_card';
      scene.visualQA.reason = 'vision check: visual unrelated to narration';
      scene.visualQA.vision = { ...scene.visualQA.vision, action: 'card' };
      vision.replacedWithCard += 1;
      vision.cardScenes.push(scene.index);
      log.warn({ sceneIndex: scene.index, score: before.score, reason: before.reason }, 'Vision check: unrelated visual replaced by title card');
    }
  }

  // Frames are temporary
  try { fs.rmSync(workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  return { scenes: out, vision };
}

module.exports = {
  defaultCallModel,
  usableFile,
  PASS_SCORE,
  BAD_SCORE,
  BATCH_SIZE,
  extractFrame,
  buildVisionPrompt,
  parseVisionResponse,
  visionReview,
};
