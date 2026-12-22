'use strict';

/**
 * Shot planner — cuts one narrated scene into several short "shots" so the picture changes
 * every few seconds instead of holding (or looping) a single visual for the whole scene.
 *
 * A scene stays the unit for narration and captions; shots only decide what is on screen.
 * Pure functions, no I/O.
 *
 *   planShots(scene, { shotSeconds })  ->  [{ index, start, end, duration, text }]
 *
 * Cuts land on spoken-sentence / clause breaks when one is close to the ideal cut time,
 * so the picture changes with the narration rather than in the middle of a phrase.
 */

const PACE_SECONDS = { calm: 4.5, slow: 4.5, normal: 3.2, medium: 3.2, fast: 2.2 };
const DEFAULT_SHOT_SECONDS = 3.2;
const MIN_SHOT = 1.4;          // never make a shot shorter than this
const MAX_SHOTS_PER_SCENE = 14;

/** 'calm' | 'normal' | 'fast' (or a preset's slow|medium|fast) -> seconds per shot. */
function paceToShotSeconds(pace, fallback = DEFAULT_SHOT_SECONDS) {
  const v = PACE_SECONDS[String(pace || '').toLowerCase()];
  return v || fallback;
}

function toWords(scene) {
  const text = String(scene.text || scene.narration || '').trim();
  return text ? text.split(/\s+/) : [];
}

/** End time (seconds, scene-relative) of every word: real timings when supplied, else estimated. */
function wordEnds(scene, words, duration) {
  const real = scene.words;
  if (Array.isArray(real) && real.length === words.length && real.every((w) => w && Number.isFinite(w.end))) {
    return real.map((w) => Math.min(duration, Math.max(0, w.end)));
  }
  // estimate: time proportional to word length, plus a pause after punctuation
  const weights = words.map((w) => {
    const base = Math.max(2, w.replace(/[^\p{L}\p{N}]/gu, '').length);
    if (/[.!?…]["')\]]*$/.test(w)) return base + 6;
    if (/[,;:—–-]["')\]]*$/.test(w)) return base + 3;
    return base;
  });
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return weights.map((wt) => { acc += wt; return (acc / total) * duration; });
}

function boundaryStrength(word) {
  if (/[.!?…]["')\]]*$/.test(word)) return 2;
  if (/[,;:—–]["')\]]*$/.test(word)) return 1;
  return 0;
}

const EMPHASIS = /^[("'“]*(?:\d[\d,.%$]*|[A-Z]{3,}|\$\d.*)[)"'”.,!?]*$/;

/** Cut times inside [from,to] aiming at ~target seconds per shot, snapped to breaks / emphasised words. */
function rangeCuts(cands, from, to, target, minShot) {
  const span = to - from;
  let n = Math.round(span / target);
  n = Math.max(1, Math.min(n, Math.floor(span / minShot) || 1));
  const cuts = [];
  if (n <= 1) return cuts;
  const slot = span / n;
  let prev = from;
  for (let k = 1; k < n; k++) {
    const ideal = from + (k * span) / n;
    let best = ideal;
    let bestCost = Infinity;
    for (const c of cands) {
      const dist = Math.abs(c.t - ideal);
      if (dist > slot * 0.4) continue;
      const cost = dist - c.s * 0.12 * slot; // prefer sentence > emphasis > clause > plain, then closeness
      if (cost < bestCost) { bestCost = cost; best = c.t; }
    }
    const lo = prev + minShot;
    const hi = to - minShot * (n - k);
    best = Math.min(Math.max(best, lo), Math.max(lo, hi));
    cuts.push(best);
    prev = best;
  }
  return cuts;
}

/**
 * @param {Object} opts
 *   shotSeconds  target seconds per shot
 *   minShot      shortest allowed shot
 *   hook         { seconds, shot } - the first `seconds` are cut into ~`shot`-second shots (opening burst)
 */
function planShots(scene, { shotSeconds = DEFAULT_SHOT_SECONDS, minShot = MIN_SHOT, hook = null } = {}) {
  const duration = Number(scene && scene.actualDuration);
  if (!Number.isFinite(duration) || duration <= 0) return [];

  const target = Math.max(0.6, Number(shotSeconds) || DEFAULT_SHOT_SECONDS);
  const min = Math.max(0.5, Math.min(minShot, target));
  const words = toWords(scene);
  const ends = words.length ? wordEnds(scene, words, duration) : [];
  const cands = [];
  for (let i = 0; i < words.length - 1; i++) {
    const s = Math.max(boundaryStrength(words[i]), EMPHASIS.test(words[i + 1]) ? 1.5 : 0);
    cands.push({ t: ends[i], s });
  }

  let cuts = [];
  const hookLen = hook && hook.seconds > 0 && hook.shot > 0 ? Math.min(hook.seconds, duration * 0.7) : 0;
  if (hookLen >= hook?.shot * 1.5) {
    const hc = rangeCuts(cands, 0, hookLen, hook.shot, Math.min(min, hook.shot));
    const bound = hc.length ? hookLen : 0;
    cuts = [...hc, ...(bound ? [bound] : [])];
    if (duration - bound >= min * 2) cuts.push(...rangeCuts(cands, bound, duration, target, min));
    cuts = cuts.filter((t, i) => t > 0.3 && t < duration - 0.3 && (i === 0 || t - cuts[i - 1] >= 0.3));
  } else {
    cuts = rangeCuts(cands, 0, duration, target, min);
  }
  if (cuts.length + 1 > MAX_SHOTS_PER_SCENE * (hookLen ? 2 : 1)) cuts = cuts.slice(0, MAX_SHOTS_PER_SCENE * (hookLen ? 2 : 1) - 1);

  const bounds = [0, ...cuts, duration];
  const shots = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const start = bounds[i];
    const end = bounds[i + 1];
    const last = i === bounds.length - 2;
    // a word belongs to the shot in which it finishes; the last shot takes any remainder
    const text = words.filter((_, wi) => ends[wi] > start + 1e-6 && (last || ends[wi] <= end + 1e-6)).join(' ');
    shots.push({
      index: i,
      start: Math.round(start * 1000) / 1000,
      end: Math.round(end * 1000) / 1000,
      duration: Math.round((end - start) * 1000) / 1000,
      text,
    });
  }
  return shots;
}

module.exports = { planShots, paceToShotSeconds, DEFAULT_SHOT_SECONDS, MIN_SHOT, MAX_SHOTS_PER_SCENE };
