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
const { hash01, LIST_OPENER } = require('../editing/edit-style');
const { extractStatToken } = require('../profile/profile-strategy');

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

const firstWords = (text, n) => String(text || '').replace(/\s+/g, ' ').trim().split(' ').slice(0, n).join(' ').replace(/[,;:.]+$/, '');

/** Decide the jobs (pure - easy to test). */
function planMotion(scenes, style, max = 10) {
  const m = style && style.motion3d;
  if (!m) return [];
  const jobs = [];
  scenes.forEach((scene, si) => {
    const idx = scene.index ?? si;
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
    const openerTitle = LIST_OPENER.test(String(scene.text || '')) ? firstWords(String(scene.text).split(/(?<=[.!?])\s/)[0], 6) : null;
    shots.forEach((shot, k) => {
      const asset = shot.assets && shot.assets[0];
      let picked = false;
      const free = shot.duration >= MIN_UNIT && asset && !LOCKED_SOURCES.has(asset.source) && !(shot.match && shot.match.action === 'locked');
      if (free) {
        const stat = m.stat3d ? statOf(shot.text) : null;
        if (stat) {
          // KEY LINE with a number: the number itself becomes the picture
          jobs.push({ si, shot: k, template: 'stat3d', prio: 0, duration: shot.duration, data: { headline: stat, subline: clip(shot.text, 70) }, key: `s${idx}_${k}` });
          picked = true;
        } else if (m.stat3d && openerTitle && k === 0) {
          // list opener ("Number two: the crew") gets a flipping title
          jobs.push({ si, shot: k, template: 'kinetic_title', prio: 0, duration: shot.duration, data: { headline: openerTitle.replace(/[:\u2014-]+\s*/g, ' ').replace(/[.!?]+$/, '') }, key: `s${idx}_${k}` });
          picked = true;
        } else if (prevPicked) {
          // never two decorative moves in a row
        } else if (m.kineticHook && si === 0 && k === 0 && imageEligible(asset, shot)) {
          jobs.push({ si, shot: k, template: 'kinetic_title', prio: 1, duration: shot.duration, data: { headline: firstWords(shot.text || scene.text, 5) }, key: `s${idx}_${k}` });
          picked = true;
        } else if (imageEligible(asset, shot) && hash01('p3d', idx, k) < m.photo3dShare) {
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
  const keep = new Set([...jobs].sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(0, max)));
  return jobs.filter((j) => keep.has(j));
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
      const outPath = path.join(outDir, `motion_${j.key}_${j.template}.mp4`);
      const res = await record({ template: j.template, data: j.data, duration: j.duration + MARGIN, outPath });
      const base = j.shot == null ? scene.assets[0] : scene.shots[j.shot].assets[0];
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

module.exports = { statOf, planMotion, applyMotionPass, imageEligible };
