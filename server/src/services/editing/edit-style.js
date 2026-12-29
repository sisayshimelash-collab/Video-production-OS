'use strict';

/**
 * Edit styles - how a video is CUT, MOVED and DRESSED. Presets so every kind of content gets the right feel;
 * 'auto' picks one from the script, and the user can override per video.
 *
 *   documentary  punchy YouTube documentary (default): quick cuts, mostly hard cuts with occasional punchy
 *                transitions, punch-ins on key words, a hook burst, some 3D moves
 *   kinetic      TikTok/Shorts energy: very short shots, frequent punchy transitions, lots of motion + 3D
 *   cinematic    slower, soft transitions, subtle motion, very little 3D
 *   calm         relaxed explainers, long shots, soft fades only, almost no effects
 *
 * Everything is a plain number/list so it can be tuned, and `energy` scales a scene up or down inside a style.
 */

const STYLES = {
  documentary: {
    captions: 'impact',
    id: 'documentary', label: 'Punchy documentary',
    shotScale: 0.9,                                 // x the pace's seconds-per-shot
    hook: { seconds: 4, shot: 1.3 },                // opening burst
    burst: { shot: 1.0 },                           // lists / climaxes
    transitions: { cutShare: 0.55, punchyShare: 0.18, soft: ['fade', 'smoothleft', 'smoothright'], punchy: ['zoomin', 'fadewhite', 'slideleft', 'wipeleft', 'circleopen', 'radial'], softDur: 0.22, punchyDur: 0.28, cutDur: 0.07 },
    fx: { punchInShare: 0.35, shakeShare: 0.1, flashShare: 0.08, grain: false, vignette: true, cam: { share: 0.3, amp: 0.06 } },
    motion3d: { photo3dShare: 0.18, stat3d: true, kineticHook: false },
    explain: { max: 3, minSeconds: 3, dim: 0.4, blur: 4 },                     // animated explainer cards over a dimmed stock background
    sfx: { enabled: true, whoosh: true, hit: true, tick: false, level: 1, sceneWhooshShare: 0.35 },
  },
  kinetic: {
    captions: 'impact',
    id: 'kinetic', label: 'Kinetic (shorts)',
    shotScale: 0.7,
    hook: { seconds: 3, shot: 0.9 },
    burst: { shot: 0.8 },
    transitions: { cutShare: 0.35, punchyShare: 0.4, soft: ['fade', 'smoothleft'], punchy: ['zoomin', 'fadewhite', 'slideleft', 'slideright', 'wipeleft', 'circleopen', 'radial', 'pixelize', 'hblur'], softDur: 0.18, punchyDur: 0.24, cutDur: 0.07 },
    fx: { punchInShare: 0.55, shakeShare: 0.18, flashShare: 0.15, grain: false, vignette: true, cam: { share: 0.45, amp: 0.09 } },
    motion3d: { photo3dShare: 0.3, stat3d: true, kineticHook: true },
    explain: { max: 2, minSeconds: 2.6, dim: 0.4, blur: 4 },                     // animated explainer cards over a dimmed stock background
    sfx: { enabled: true, whoosh: true, hit: true, tick: true, level: 1, sceneWhooshShare: 0.7 },
  },
  cinematic: {
    captions: 'classic',
    id: 'cinematic', label: 'Cinematic',
    shotScale: 1.25,
    hook: { seconds: 0, shot: 0 },
    burst: { shot: 1.6 },
    transitions: { cutShare: 0.25, punchyShare: 0.03, soft: ['fade', 'fadeblack', 'smoothleft', 'smoothright'], punchy: ['zoomin', 'fadewhite'], softDur: 0.45, punchyDur: 0.35, cutDur: 0.07 },
    fx: { punchInShare: 0.1, shakeShare: 0, flashShare: 0, grain: true, vignette: true, cam: { share: 0.55, amp: 0.05 } },
    motion3d: { photo3dShare: 0.08, stat3d: true, kineticHook: false },
    explain: { max: 1, minSeconds: 3.5, dim: 0.4, blur: 5 },                     // animated explainer cards over a dimmed stock background
    sfx: { enabled: true, whoosh: true, hit: true, tick: false, level: 0.6, sceneWhooshShare: 0.15 },
  },
  explainer: {
    captions: 'impact',
    id: 'explainer', label: 'Explainer (animated cards)',
    shotScale: 1.3,                                 // the cards carry the picture: calmer, longer stock shots behind them
    hook: { seconds: 0, shot: 0 },
    burst: { shot: 1.3 },
    transitions: { cutShare: 0.3, punchyShare: 0, soft: ['fade', 'smoothleft', 'smoothright'], punchy: ['fade'], softDur: 0.3, punchyDur: 0.3, cutDur: 0.07 },
    fx: { punchInShare: 0.15, shakeShare: 0, flashShare: 0, grain: false, vignette: true, cam: { share: 0.2, amp: 0.04 } },
    motion3d: { photo3dShare: 0, stat3d: true, kineticHook: false },
    explain: { max: 8, minSeconds: 2.4, dim: 0.45, blur: 6 },
    sfx: { enabled: true, whoosh: true, hit: true, tick: true, level: 0.8, sceneWhooshShare: 0.2 },
  },
  calm: {
    captions: 'classic',
    id: 'calm', label: 'Calm',
    shotScale: 1.35,
    hook: { seconds: 0, shot: 0 },
    burst: { shot: 2.0 },
    transitions: { cutShare: 0.1, punchyShare: 0, soft: ['fade', 'smoothleft'], punchy: ['fade'], softDur: 0.4, punchyDur: 0.4, cutDur: 0.07 },
    fx: { punchInShare: 0, shakeShare: 0, flashShare: 0, grain: false, vignette: false, cam: { share: 0.25, amp: 0.04 } },
    motion3d: { photo3dShare: 0.04, stat3d: false, kineticHook: false },
    explain: { max: 3, minSeconds: 3.5, dim: 0.4, blur: 5 },                     // animated explainer cards over a dimmed stock background
    sfx: { enabled: false, whoosh: false, hit: false, tick: false, level: 0, sceneWhooshShare: 0 },
  },
};

const STYLE_IDS = Object.keys(STYLES);

/** Explicit choice wins; otherwise infer from the script (brief + profile). Never throws. */
function resolveStyle(explicit, brief = null, profile = null) {
  if (explicit && STYLES[explicit]) return STYLES[explicit];
  const pace = String((profile && profile.pace) || (brief && brief.pace) || '').toLowerCase();
  const form = String((profile && profile.form) || (brief && brief.contentForm) || '').toLowerCase();
  const preset = String((brief && brief.presetId) || '').toLowerCase();
  if (pace === 'slow' || pace === 'calm') {
    // slow storytelling (a story form, or a history / true-crime / science brief) is what Cinematic is for;
    // other slow scripts (sleep, relaxation, health) stay Calm
    const storyLike = form === 'story' || ['history', 'true_crime', 'science'].includes(preset);
    return storyLike ? STYLES.cinematic : STYLES.calm;
  }
  // how-tos and explainers are best acted out by animated cards
  if (form === 'how_to' || form === 'explainer') return STYLES.explainer;
  if (form === 'motivational' || form === 'opinion' || preset === 'motivation' || pace === 'fast') return STYLES.kinetic;
  if (preset === 'travel' || preset === 'nature') return STYLES.cinematic;
  return STYLES.documentary;
}

// ─── deterministic "randomness" so a re-render gives the same edit ─────────────────

function hash01(...parts) {
  let h = 2166136261;
  for (const ch of parts.join('|')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}
/** Per-script salt: same script => same edit on every re-render, different script => different rhythm. */
function scriptSeed(scenes) {
  const text = (scenes || []).map((sc) => String((sc && sc.text) || '')).join('|');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
/** hash01 with an optional seed; no seed gives the unseeded value (old behaviour). */
const hashS = (seed, ...parts) => (seed ? hash01(seed, ...parts) : hash01(...parts));
const pickFrom = (list, r) => list[Math.floor(r * list.length) % list.length];

// ─── energy ───────────────────────────────────────────────────────────────────────

const LIST_OPENER = /^\s*(?:number\s+\w+|#\s?\d+|\d{1,2}[.):]\s|(?:first|second|third|fourth|fifth|next|finally|lastly)\b)/i;
const EMOTIVE = /\b(?:war|kill|died|dead|crash|exploded?|explosion|attack|escape|fear|terrif|shock|scream|fire|collapse|disaster|battle|chase|danger|never|impossible|incredible|insane|massive|huge)\w*/i;

/**
 * 'calm' | 'normal' | 'fast' | 'burst' for one scene.
 * Burst = lists, climaxes; fast = action/emotion; calm = quotes and the outro.
 */
function sceneEnergy(scene, index, total) {
  const text = String((scene && scene.text) || '');
  const intent = scene && scene.intent;
  if (index === total - 1 && total > 3) return 'calm';
  if (LIST_OPENER.test(text)) return 'burst';
  if (intent === 'quote') return 'calm';
  if (intent === 'action' || intent === 'emotion' || EMOTIVE.test(text)) return 'fast';
  return 'normal';
}

/** Seconds per shot for a scene: pace x style x energy. Burst/hook use the style's own short shot. */
function shotSecondsFor(baseSeconds, style, energy) {
  const s = baseSeconds * style.shotScale;
  if (energy === 'burst') return Math.min(s, style.burst.shot);
  if (energy === 'fast') return s * 0.8;
  if (energy === 'calm') return s * 1.3;
  return s;
}

module.exports = { LIST_OPENER, STYLES, STYLE_IDS, resolveStyle, sceneEnergy, shotSecondsFor, hash01, hashS, scriptSeed, pickFrom };
