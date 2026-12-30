'use strict';

/**
 * Motion pass - turns some of the final shots into 3D / motion-graphic clips, in the video's edit style.
 *   - stock stills            -> photo3d (floats in 3D space, camera orbit)           share = style.motion3d.photo3dShare
 *   - stat cards (a number)   -> stat3d (extruded number counting up)                 when style.motion3d.stat3d
 *   - concept cards           -> kinetic_title (words flip in, in 3D)                 when style.motion3d.stat3d
 *   - the opening shot        -> kinetic_title of the first words (style 'kinetic')   when style.motion3d.kineticHook
 * Never touches: Wikipedia/web source clips, AI or custom pictures, user swaps, picks the user locked.
 * Every failure leaves the original visual in place. Capped per video (CPU: every frame is a browser screenshot).
 */

const path = require('path');
const { hashS, LIST_OPENER } = require('../editing/edit-style');
const { extractStatToken } = require('../profile/profile-strategy');
const { planExplainer, explainCap } = require('./explainer-plan');

const LOCKED_SOURCES = new Set(['ai_generated', 'user_swap', 'custom_upload', 'wikipedia_source', 'web_source', 'motion_3d']);
const MIN_UNIT = 1.4;
const MARGIN = 0.5; // recorded a little longer than the slot so transitions never run out of picture

function imageEligible(asset, shot) {
  if (!asset || asset.type !== 'image' || !asset.localPath) return false;
  if (LOCKED_SOURCES.has(asset.source)) return false;
  if (shot && shot.match && shot.match.action === 'locked') return false;
  return true;
}

const UNIT = /\b\d[\d,]*(?:\.\d+)?\s?(?:km|kilometers?|kilometres?|meters?|metres?|miles?|feet|kg|kilograms?|tons?|tonnes?|pounds?|years?|days?|hours?|minutes?|degrees?|people|percent|mph|km\/h)\b/i;
/** The key number of a line, ready for a big headline ("40%", "$2 million", "110 meters"), or null. */
function statOf(text) {
  const t = String(text || '');
  const tok = extractStatToken(t) || (t.match(UNIT) || [null])[0];
  return tok ? tok.replace(/\s+/g, ' ').trim() : null;
}
const clip = (t, n) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length <= n ? x : `${x.slice(0, n - 1).replace(/\s+\S*$/, '')}\u2026`; };

/** The sentence of `text` that contains `token` (clean start, unlike a shot fragment). */
function sentenceWith(text, token) {
  const parts = String(text || '').split(/(?<=[.!?])\s+(?=[A-Z"'\u201c])/);
  return parts.find((x) => x.includes(token)) || '';
}

/** "Number three: the wreck was found on..." -> { headline: 'Number three', subline: 'the wreck was found on September 1\u2026' } */
function openerCard(text) {
  const first = String(text || '').split(/(?<=[.!?])\s+(?=[A-Z"'\u201c])/)[0].replace(/\s+/g, ' ').trim();
  const m = first.match(/^([^:\u2014\u2013-]{2,26}?)\s*[:\u2014\u2013-]\s*(.+)$/);
  if (m) return { headline: m[1].replace(/[.!?,;]+$/, ''), subline: clip(m[2].replace(/[.!?]+$/, ''), 44) };
  return { headline: firstWords(first, 4), subline: '' };
}

const firstWords = (text, n) => String(text || '').replace(/\s+/g, ' ').trim().split(' ').slice(0, n).join(' ').replace(/[,;:.]+$/, '');

/**
 * The picture an explainer card goes OVER: the best-matching shot's visual, else the scene's own.
 * Returns { asset, overlay } - overlay=false means there is nothing worth keeping (plain text card): the card brings its own background.
 */
function sceneBase(scene) {
  const shots = Array.isArray(scene.shots) ? scene.shots : [];
  const withAsset = shots.filter((x) => x.assets && x.assets[0] && x.assets[0].localPath);
  const best = withAsset.slice().sort((a, b) => ((b.match && b.match.score) || 0) - ((a.match && a.match.score) || 0) || b.duration - a.duration)[0];
  const asset = (best && best.assets[0]) || (scene.assets && scene.assets[0]) || null;
  if (!asset) return { asset: null, overlay: false, ok: true };
  if (LOCKED_SOURCES.has(asset.source)) return { asset, overlay: false, ok: false }; // sources / swaps / AI pictures stay as they are
  if ((asset.type === 'video' || asset.type === 'image') && asset.localPath) return { asset, overlay: true, ok: true };
  const plain = asset.type === 'primitive' && (asset.primitive === 'text_card' || asset.primitive === 'black_screen');
  return { asset, overlay: false, ok: plain };
}

/** Decide the jobs (pure - easy to test). */
function planMotion(scenes, style, max = 10) {
  const m = style && style.motion3d;
  if (!m) return [];
  const jobs = [];
  const ex = style && style.explain;
  let explained = 0;
  const cap = explainCap(scenes, ex);
  const lastScene = scenes[scenes.length - 1];
  const reserveCloser = !!(ex && lastScene && (lastScene.actualDuration || 0) >= ex.minSeconds && (planExplainer(lastScene.text, { last: true }) || {}).template === 'closer');
  scenes.forEach((scene, si) => {
    const idx = scene.index ?? si;
    // EXPLAINER card: the narration is acted out by an animated card over a calm, dimmed stock background
    // the closing card is reserved a slot, so earlier scenes cannot use up the cap before the last one is reached
    const isLast = si === scenes.length - 1;
    if (ex && explained < cap - (!isLast && reserveCloser ? 1 : 0) && (scene.actualDuration || 0) >= ex.minSeconds) {
      const plan = planExplainer(scene.text, { last: isLast }) || (scene.cardSpec ? { template: 'viz', data: scene.cardSpec } : null);
      const base = plan ? sceneBase(scene) : null;
      if (plan && base.ok) {
        jobs.push({ si, shot: null, scope: 'scene', template: plan.template, prio: -1, overlay: base.overlay, dim: ex.dim, blur: ex.blur, duration: scene.actualDuration, data: plan.data, key: `s${idx}_x` });
        explained += 1;
        return; // this scene's picture is the card: no extra 3D cards on top of it
      }
    }
    const shots = Array.isArray(scene.shots) && scene.shots.length > 1 ? scene.shots : null;
    // whole-scene cards
    if (!shots) {
      const a = scene.assets && scene.assets[0];
      if (m.stat3d && a && a.type === 'primitive' && a.primitive === 'text_card' && a.componentData && /^intent_(stat|concept)$/.test(a.fallbackReason || '')) {
        jobs.push({ si, shot: null, template: a.fallbackReason === 'intent_stat' ? 'stat3d' : 'kinetic_title', duration: scene.actualDuration, data: { headline: a.componentData.headline, subline: a.componentData.subline, palette: a.componentData.palette }, key: `s${idx}` });
      }
      return;
    }
    let prevPicked = false;
    const openerTitle = LIST_OPENER.test(String(scene.text || '')) ? openerCard(scene.text) : null;
    shots.forEach((shot, k) => {
      const asset = shot.assets && shot.assets[0];
      let picked = false;
      const free = shot.duration >= MIN_UNIT && asset && !LOCKED_SOURCES.has(asset.source) && !(shot.match && shot.match.action === 'locked');
      if (free) {
        const stat = m.stat3d ? statOf(shot.text) : null;
        if (stat) {
          // KEY LINE with a number: the number itself becomes the picture
          jobs.push({ si, shot: k, template: 'stat3d', prio: 0, overlay: true, duration: shot.duration, data: { headline: stat, subline: clip(sentenceWith(scene.text, stat) || shot.text, 46) }, key: `s${idx}_${k}` });
          picked = true;
        } else if (m.stat3d && openerTitle && k === 0) {
          // list opener ("Number two: the crew") gets a flipping title
          jobs.push({ si, shot: k, template: 'kinetic_title', prio: 0, overlay: true, duration: shot.duration, data: { headline: openerTitle.headline, subline: openerTitle.subline }, key: `s${idx}_${k}` });
          picked = true;
        } else if (prevPicked) {
          // never two decorative moves in a row
        } else if (m.kineticHook && si === 0 && k === 0) {
          jobs.push({ si, shot: k, template: 'kinetic_title', prio: 1, overlay: true, duration: shot.duration, data: { headline: firstWords(shot.text || scene.text, 5) }, key: `s${idx}_${k}` });
          picked = true;
        } else if (imageEligible(asset, shot) && hashS(scene.fxSeed, 'p3d', idx, k) < m.photo3dShare) {
          jobs.push({ si, shot: k, template: 'photo3d', prio: 2, duration: shot.duration, data: { imagePath: asset.localPath }, key: `s${idx}_${k}` });
          picked = true;
        }
      }
      prevPicked = picked;
    });
    // a key-line card next to a decorative move: the decorative one goes
    const mine = jobs.filter((j) => j.si === si);
    const cardShots = new Set(mine.filter((j) => j.prio === 0).map((j) => j.shot));
    for (const j of mine) if (j.prio !== 0 && (cardShots.has(j.shot - 1) || cardShots.has(j.shot + 1))) jobs.splice(jobs.indexOf(j), 1);
  });
  // over the cap: key lines first (numbers, list titles), then the hook, then decorative photo moves; keep video order
  const rank = (j) => (j.prio == null ? 0 : j.prio);
  const others = jobs.filter((j) => j.scope !== 'scene'); // explainer cards have their own cap (style.explain.max)
  const keep = new Set([...others].sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(0, max)));
  return jobs.filter((j) => j.scope === 'scene' || keep.has(j));
}

/**
 * @param {Object[]} scenes
 * @param {Object} ctx { style, record:(o)=>Promise<{path,duration}>, outDir, log, max }
 */
async function applyMotionPass(scenes, ctx) {
  const { style, record, outDir, log } = ctx;
  const out = scenes.map((s) => ({ ...s, shots: Array.isArray(s.shots) ? s.shots.map((x) => ({ ...x })) : s.shots }));
  const jobs = planMotion(out, style, ctx.max ?? 10);
  const summary = { planned: jobs.length, made: 0, failed: 0, byTemplate: {} };
  for (const j of jobs) {
    const scene = out[j.si];
    try {
      if (j.scope === 'scene') {
        const { asset: base } = sceneBase(scene);
        const out0 = path.join(outDir, `explain_${j.key}_${j.template}.${j.overlay ? 'webm' : 'mp4'}`);
        const r = await record({ template: j.template, data: j.data, duration: j.duration + MARGIN, outPath: out0, overlay: !!j.overlay });
        if (j.overlay) {
          // card on top of ONE calm background picture (the best of the scene's shots), dimmed and softened at render time
          scene.assets = [base];
          scene.shots = [];
          scene.sceneOverlay = { path: r.path, template: j.template, source: 'motion_3d', duration: r.duration, dim: j.dim, blur: j.blur };
        } else {
          scene.assets = [{ type: 'video', source: 'motion_3d', template: j.template, localPath: r.path, duration: r.duration, provider: 'motion', providerId: j.key, baseAsset: base, attribution: null }];
          scene.shots = [];
        }
        summary.made += 1;
        summary.byTemplate[j.template] = (summary.byTemplate[j.template] || 0) + 1;
        continue;
      }
      const outPath = path.join(outDir, `motion_${j.key}_${j.template}.${j.overlay ? 'webm' : 'mp4'}`);
      const res = await record({ template: j.template, data: j.data, duration: j.duration + MARGIN, outPath, overlay: !!j.overlay });
      const base = j.shot == null ? scene.assets[0] : scene.shots[j.shot].assets[0];
      if (j.overlay && j.shot != null) {
        // laid OVER the shot's own footage: the visual stays, the card floats on top
        scene.shots[j.shot].overlay = { path: res.path, template: j.template, source: 'motion_3d', duration: res.duration };
        summary.made += 1;
        summary.byTemplate[j.template] = (summary.byTemplate[j.template] || 0) + 1;
        continue;
      }
      const asset = { type: 'video', source: 'motion_3d', template: j.template, localPath: res.path, duration: res.duration, provider: 'motion', providerId: j.key, baseAsset: base, attribution: null };
      if (j.shot == null) scene.assets = [asset, ...scene.assets.slice(1)];
      else {
        scene.shots[j.shot].assets = [asset];
        delete scene.shots[j.shot].fx; // no punch/shake on top of a 3D move
        if (j.shot === 0) scene.assets = [asset, ...scene.assets.slice(1)];
      }
      summary.made += 1;
      summary.byTemplate[j.template] = (summary.byTemplate[j.template] || 0) + 1;
    } catch (err) {
      summary.failed += 1;
      log.warn({ key: j.key, template: j.template, err: err.message }, 'Motion clip failed - keeping the original visual');
    }
  }
  return { scenes: out, summary };
}

module.exports = { statOf, planMotion, applyMotionPass, imageEligible, sceneBase };
