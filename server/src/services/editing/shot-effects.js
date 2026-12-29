'use strict';

/**
 * Per-shot edit decisions: which transition leaves each shot, and which in-shot effects it gets.
 * Decisions are deterministic (hash of scene/shot) so re-rendering gives the same cut, and are stored on
 * the shot (`transitionOut`, `fx`) so the renderer only executes them.
 *
 *   planShotEffects(scenes, style)  mutates scene.shots[*] and returns a small summary
 *   fxFilter(fx, w, h)              FFmpeg filter chain for one shot ('' when none)
 *   clampTransition(tr, dPrev, dThis)  makes a transition fit the shots on both sides
 */

const { hashS, scriptSeed, pickFrom } = require('./edit-style');
const { gradable } = require('../video/grade');

// Camera moves for stock VIDEO shots (stills already get their own Ken Burns). Each is a function of the
// shot's own progress, so a 2s and an 8s shot travel the same distance.
const CAM_MOVES = ['push', 'pull', 'pan_l', 'pan_r', 'tilt_up', 'tilt_down', 'roll'];

const EMPH = /\d|\b[A-Z]{3,}\b|!/;
const MIN_TRANSITION = 0.07; // xfade silently truncates the whole join when a transition is ~1 frame (0.04s)
const MIN_HOLD = 0.2; // seconds of a shot that must stay un-overlapped

function chooseTransition(style, sceneIdx, shotIdx, energy, isScene0Hook, seed = '') {
  const t = style.transitions;
  const r = hashS(seed, 'tr', sceneIdx, shotIdx);
  // bursts and the hook are mostly hard cuts: the rhythm is the effect
  const cutShare = (energy === 'burst' || isScene0Hook) ? Math.min(0.85, t.cutShare + 0.3) : t.cutShare;
  if (r < cutShare) return { name: 'fade', dur: t.cutDur, kind: 'cut' };
  const r2 = hashS(seed, 'tk', sceneIdx, shotIdx);
  if (r2 < t.punchyShare / Math.max(0.0001, 1 - cutShare) && t.punchy.length) {
    return { name: pickFrom(t.punchy, hashS(seed, 'tp', sceneIdx, shotIdx)), dur: t.punchyDur, kind: 'punchy' };
  }
  return { name: pickFrom(t.soft, hashS(seed, 'ts', sceneIdx, shotIdx)), dur: t.softDur, kind: 'soft' };
}

function chooseFx(style, shot, sceneIdx, shotIdx, energy, seed = '') {
  const f = style.fx;
  const fx = {};
  const emph = EMPH.test(shot.text || '');
  const boost = energy === 'burst' ? 1.4 : energy === 'calm' ? 0.4 : 1;
  if (hashS(seed, 'pi', sceneIdx, shotIdx) < Math.min(1, f.punchInShare * boost * (emph ? 1.8 : 1))) fx.punch = emph ? 0.1 : 0.06;
  if (shotIdx > 0 && hashS(seed, 'sh', sceneIdx, shotIdx) < f.shakeShare * boost * (emph ? 2 : 1)) fx.shake = 1;
  if (shotIdx > 0 && hashS(seed, 'fl', sceneIdx, shotIdx) < f.flashShare * boost) fx.flash = 0.35;
  // a camera move on moving footage; never together with a punch-in (two zooms fight)
  const cam = f.cam;
  const a0 = shot.assets && shot.assets[0];
  const movable = !a0 || (a0.type === 'video' && gradable(a0));
  if (cam && cam.share > 0 && require('../../config').features?.camMoves !== false && !fx.punch && movable && shot.duration >= 1.2 && hashS(seed, 'cm', sceneIdx, shotIdx) < Math.min(1, cam.share * (energy === 'calm' ? 0.6 : 1))) {
    fx.cam = pickFrom(CAM_MOVES, hashS(seed, 'cn', sceneIdx, shotIdx));
    fx.camAmp = cam.amp;
    fx.camDur = Math.round(shot.duration * 100) / 100;
  }
  return fx;
}

/** Fit a transition inside both neighbours: each side may use at most (duration - MIN_HOLD)/2. */
function clampTransition(tr, dPrev, dNext) {
  const room = Math.max(0, (Math.min(dPrev, dNext) - MIN_HOLD) / 2);
  const dur = Math.min(tr.dur, room);
  if (dur < MIN_TRANSITION) return { ...tr, name: 'fade', dur: MIN_TRANSITION, kind: 'cut' };
  if (!tr.kind) tr = { ...tr, kind: tr.dur <= 0.08 ? 'cut' : 'soft' };
  return { ...tr, dur: Math.round(dur * 1000) / 1000 };
}

function planShotEffects(scenes, style) {
  const summary = { cuts: 0, soft: 0, punchy: 0, punch: 0, shake: 0, flash: 0, cam: 0 };
  if (!style) return summary;
  const seed = scriptSeed(scenes);
  scenes.forEach((scene, si) => {
    scene.fxSeed = seed; // motion + sound design read this so every part of the edit varies per script
    scene.sfxStyle = style.sfx || null; // sound design reads this at render time
    if (style.captions && !scene.captionStyleLocked) scene.captionStyle = style.captions;
    const shots = scene.shots;
    if (!Array.isArray(shots) || shots.length < 2) {
      // one picture for the whole scene: it can still get a camera move, applied to the finished scene clip
      delete scene.cam;
      const cam = style.fx && style.fx.cam;
      const a0 = (shots && shots[0] && shots[0].assets && shots[0].assets[0]) || (scene.assets && scene.assets[0]);
      const dur = Number(scene.actualDuration) || Number(shots && shots[0] && shots[0].duration) || 0;
      if (cam && cam.share > 0 && require('../../config').features?.camMoves !== false && a0 && a0.type === 'video' && gradable(a0) && dur >= 1.2
        && hashS(seed, 'cm1', scene.index ?? si) < Math.min(1, cam.share * 0.8)) {
        scene.cam = { cam: pickFrom(CAM_MOVES, hashS(seed, 'cn1', scene.index ?? si)), camAmp: cam.amp, camDur: Math.round(dur * 100) / 100 };
        summary.cam += 1;
      }
      return;
    }
    const energy = scene.energy || 'normal';
    shots.forEach((shot, k) => {
      const hook = si === 0 && k < 4;
      shot.fx = chooseFx(style, shot, scene.index ?? si, k, energy, seed);
      if (k < shots.length - 1) {
        const tr = clampTransition(chooseTransition(style, scene.index ?? si, k, energy, hook, seed), shot.duration, shots[k + 1].duration);
        shot.transitionOut = tr;
        summary[tr.kind === 'cut' ? 'cuts' : tr.kind] += 1;
      } else {
        delete shot.transitionOut;
      }
      for (const key of ['punch', 'shake', 'flash', 'cam']) if (shot.fx[key]) summary[key] += 1;
    });
  });
  return summary;
}

/** Scale+crop (and rotate) steps for one camera move; progress is smoothstep over the shot's duration. */
function camFilter(fx, w, h) {
  const a = Math.max(0.02, Math.min(0.15, Number(fx.camAmp) || 0.06));
  const D = Math.max(0.5, Number(fx.camDur) || 3);
  const P = `min(t/${D},1)`;
  const E = `(${P}*${P}*(3-2*${P}))`;
  const zoomTo = (z) => `scale=w='trunc(${w}*(${z})/2)*2':h='trunc(${h}*(${z})/2)*2':eval=frame`;
  const cropXY = (x, y) => `crop=${w}:${h}:x='(iw-${w})*(${x})':y='(ih-${h})*(${y})'`;
  switch (fx.cam) {
    case 'push': return [zoomTo(`1+${a}*${E}`), cropXY('0.5', '0.5')];
    case 'pull': return [zoomTo(`1+${a}*(1-${E})`), cropXY('0.5', '0.5')];
    case 'pan_l': return [zoomTo(`1+${a}`), cropXY(`1-${E}`, '0.5')];
    case 'pan_r': return [zoomTo(`1+${a}`), cropXY(E, '0.5')];
    case 'tilt_up': return [zoomTo(`1+${a}`), cropXY('0.5', `1-${E}`)];
    case 'tilt_down': return [zoomTo(`1+${a}`), cropXY('0.5', E)];
    case 'roll': {
      // up to ~2.4 degrees; the 1.16 oversize keeps the rotated corners outside the crop
      const deg = Math.min(2.4, a * 30);
      return [
        `scale=${Math.round(w * 1.16 / 2) * 2}:${Math.round(h * 1.16 / 2) * 2}`,
        `rotate=a='${deg}*PI/180*(2*${E}-1)':ow=iw:oh=ih:c=black`,
        `crop=${w}:${h}`,
      ];
    }
    default: return [];
  }
}

/** FFmpeg filter chain for the in-shot effects. `t` restarts at 0 for each shot input. */
function fxFilter(fx, w, h) {
  if (!fx) return '';
  const parts = [];
  if (fx.punch) {
    const a = Number(fx.punch);
    // fast zoom-in that eases out over the first ~0.5s, held afterwards
    const z = `(1+${a}*exp(-t*5))`;
    parts.push(`scale=w='trunc(${w}*${z}/2)*2':h='trunc(${h}*${z}/2)*2':eval=frame`, `crop=${w}:${h}`);
  }
  if (fx.cam && CAM_MOVES.includes(fx.cam)) parts.push(...camFilter(fx, w, h));
  if (fx.shake) {
    const m = Math.max(6, Math.round(w * 0.012));
    parts.push(
      `scale=${Math.round(w * 1.04 / 2) * 2}:${Math.round(h * 1.04 / 2) * 2}`,
      `crop=${w}:${h}:x='(iw-${w})/2+${m}*sin(t*55)*exp(-t*6)':y='(ih-${h})/2+${m}*cos(t*47)*exp(-t*6)'`,
    );
  }
  if (fx.flash) parts.push(`eq=brightness='${Number(fx.flash)}*exp(-t*12)':eval=frame`);
  if (parts.length) parts.push('setsar=1');
  return parts.join(',');
}

module.exports = { CAM_MOVES, camFilter, MIN_TRANSITION, planShotEffects, fxFilter, clampTransition, chooseTransition, chooseFx };
