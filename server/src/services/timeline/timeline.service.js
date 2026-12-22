'use strict';

/**
 * Scene Timeline — the single JSON document shared by:
 *   - the AI director (produces/edits it),
 *   - the editor UI (renders a live preview from it),
 *   - the renderer (turns it into the final MP4).
 *
 * v1 is DERIVED from the existing pipeline output (job scenes + mode config),
 * so it is purely additive: nothing in the current pipeline depends on it yet.
 */

const TIMELINE_VERSION = 1;

const VISUAL_TYPES = ['stock_image', 'stock_video', 'ai_image', 'primitive', 'custom_upload', 'none'];
const MOTION_TYPES = ['none', 'ken_burns', 'zoom_in', 'zoom_out', 'pan_left', 'pan_right'];
const CAPTION_STYLES = ['classic', 'karaoke', 'pop'];
const TRANSITION_TYPES = ['cut', 'crossfade', 'fade_to_black'];

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function deriveVisual(scene) {
  const asset = scene.assets && scene.assets[0];
  if (!asset) return { type: 'none', motion: { type: 'none' } };

  let type;
  if (asset.type === 'primitive') type = 'primitive';
  else if (asset.source === 'custom_upload') type = 'custom_upload';
  else if (asset.source === 'ai_generated') type = 'ai_image';
  else if (asset.type === 'video') type = 'stock_video';
  else type = 'stock_image';

  const visual = {
    type,
    source: asset.source || null,
    path: asset.localPath || null,
    query: scene.visualPrompt || null,
    motion: { type: asset.panEffect ? 'ken_burns' : 'none' },
  };
  if (type === 'primitive') visual.primitive = asset.primitive || asset.contract || null;
  if (asset.type === 'video') {
    visual.video = {
      speed: asset.speed || 1,
      trimStart: asset.trimStart || 0,
      trimEnd: asset.trimEnd || null,
    };
  }
  return visual;
}

/**
 * @param {Object[]} scenes  Pipeline scenes (need actualDuration for a real timeline)
 * @param {Object} ctx       { jobId, modeConfig, musicConfig, voiceModel }
 */
function buildTimeline(scenes, ctx = {}) {
  const { jobId = null, modeConfig = null, musicConfig = null, voiceModel = null } = ctx;
  const caps = (modeConfig && modeConfig.captions) || {};
  const transition = {
    type: (modeConfig && modeConfig.visual && modeConfig.visual.transitionStyle) || 'cut',
    duration: (modeConfig && modeConfig.visual && modeConfig.visual.transitionDuration) || 0,
  };

  let cursor = 0;
  const out = (scenes || []).map((scene, i) => {
    const duration = scene.actualDuration || scene.estimatedDuration || 0;
    const start = cursor;
    cursor += duration;
    return {
      id: `scene-${scene.index ?? i}`,
      index: scene.index ?? i,
      start: round3(start),
      duration: round3(duration),
      text: scene.text || '',
      narration: {
        audioPath: scene.audioPath || null,
        voice: scene.voiceModel || voiceModel,
        words: Array.isArray(scene.words) ? scene.words : null, // null = estimate at render
      },
      visual: deriveVisual(scene),
      captions: {
        enabled: caps.enabled === true && scene.captionsEnabled !== false,
        style: CAPTION_STYLES.includes(scene.captionStyle)
          ? scene.captionStyle
          : caps.animationStyle === 'word_by_word'
            ? 'karaoke'
            : 'classic',
        placement: caps.placement || 'bottom',
      },
      graphics: [],
      transition,
    };
  });

  return {
    version: TIMELINE_VERSION,
    meta: {
      jobId,
      videoMode: (modeConfig && modeConfig.id) || null,
      width: (modeConfig && modeConfig.resolution && modeConfig.resolution.width) || 1920,
      height: (modeConfig && modeConfig.resolution && modeConfig.resolution.height) || 1080,
      fps: (modeConfig && modeConfig.fps) || 30,
      duration: round3(cursor),
    },
    audio: {
      music: musicConfig
        ? {
            path: musicConfig.path,
            volume: musicConfig.volume,
            fadeIn: musicConfig.fadeIn,
            fadeOut: musicConfig.fadeOut,
          }
        : null,
    },
    scenes: out,
  };
}

/**
 * Structural validation (no external deps). Used on every timeline that
 * crosses a trust boundary (AI output, editor PATCH).
 *
 * @returns {{valid:boolean, errors:string[]}}
 */
function validateTimeline(t) {
  const errors = [];
  const err = (m) => errors.push(m);

  if (!t || typeof t !== 'object') return { valid: false, errors: ['timeline must be an object'] };
  if (t.version !== TIMELINE_VERSION) err(`version must be ${TIMELINE_VERSION}`);

  const m = t.meta;
  if (!m || typeof m !== 'object') err('meta is required');
  else {
    for (const k of ['width', 'height', 'fps']) {
      if (!Number.isFinite(m[k]) || m[k] <= 0) err(`meta.${k} must be a positive number`);
    }
  }

  if (!Array.isArray(t.scenes) || t.scenes.length === 0) {
    err('scenes must be a non-empty array');
    return { valid: false, errors };
  }

  let expectedStart = 0;
  t.scenes.forEach((s, i) => {
    const p = `scenes[${i}]`;
    if (!s || typeof s !== 'object') return err(`${p} must be an object`);
    if (!(s.duration > 0)) err(`${p}.duration must be > 0`);
    if (typeof s.text !== 'string') err(`${p}.text must be a string`);
    if (Math.abs((s.start ?? NaN) - expectedStart) > 0.01) {
      err(`${p}.start (${s.start}) must equal the end of the previous scene (${round3(expectedStart)})`);
    }
    expectedStart += s.duration || 0;

    if (!s.visual || !VISUAL_TYPES.includes(s.visual.type)) {
      err(`${p}.visual.type must be one of ${VISUAL_TYPES.join(', ')}`);
    } else if (s.visual.motion && !MOTION_TYPES.includes(s.visual.motion.type)) {
      err(`${p}.visual.motion.type must be one of ${MOTION_TYPES.join(', ')}`);
    }
    if (!s.captions || typeof s.captions.enabled !== 'boolean') err(`${p}.captions.enabled must be boolean`);
    else if (!CAPTION_STYLES.includes(s.captions.style)) {
      err(`${p}.captions.style must be one of ${CAPTION_STYLES.join(', ')}`);
    }
    if (s.transition && !TRANSITION_TYPES.includes(s.transition.type) && s.transition.type !== undefined) {
      // Mode configs may use other names (e.g. hard_cut); only flag clearly bad types.
      if (typeof s.transition.type !== 'string') err(`${p}.transition.type must be a string`);
    }
    if (s.narration && s.narration.words != null) {
      const ws = s.narration.words;
      if (!Array.isArray(ws)) err(`${p}.narration.words must be an array or null`);
      else if (ws.some((w) => !w || typeof w.text !== 'string' || !(w.end >= w.start))) {
        err(`${p}.narration.words contains an invalid entry`);
      }
    }
  });

  if (m && Number.isFinite(m.duration) && Math.abs(m.duration - expectedStart) > 0.05) {
    err(`meta.duration (${m.duration}) does not match the sum of scene durations (${round3(expectedStart)})`);
  }

  return { valid: errors.length === 0, errors };
}

module.exports = {
  TIMELINE_VERSION,
  VISUAL_TYPES,
  MOTION_TYPES,
  CAPTION_STYLES,
  buildTimeline,
  validateTimeline,
};
