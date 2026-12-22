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

function planShots(scene, { shotSeconds = DEFAULT_SHOT_SECONDS, minShot = MIN_SHOT } = {}) {
  const duration = Number(scene && scene.actualDuration);
  if (!Number.isFinite(duration) || duration <= 0) return [];

  const target = Math.max(1.2, Number(shotSeconds) || DEFAULT_SHOT_SECONDS);
  let n = Math.round(duration / target);
  n = Math.max(1, Math.min(n, Math.floor(duration / minShot) || 1, MAX_SHOTS_PER_SCENE));

  const words = toWords(scene);
  const cuts = [];

  if (n > 1) {
    const ends = words.length ? wordEnds(scene, words, duration) : [];
    const cands = [];
    for (let i = 0; i < words.length - 1; i++) {
      cands.push({ t: ends[i], s: boundaryStrength(words[i]) });
    }
    const slot = duration / n;
    let prev = 0;
    for (let k = 1; k < n; k++) {
      const ideal = (k * duration) / n;
      let best = ideal;
      let bestCost = Infinity;
      for (const c of cands) {
        const dist = Math.abs(c.t - ideal);
        if (dist > slot * 0.4) continue;
        const cost = dist - c.s * 0.12 * slot; // prefer sentence > clause > plain, then closeness
        if (cost < bestCost) { bestCost = cost; best = c.t; }
      }
      // keep every shot at least minShot long (and leave room for the rest)
      const lo = prev + minShot;
      const hi = duration - minShot * (n - k);
      best = Math.min(Math.max(best, lo), Math.max(lo, hi));
      cuts.push(best);
      prev = best;
    }
  }

  const bounds = [0, ...cuts, duration];
  const ends = words.length ? wordEnds(scene, words, duration) : [];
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
