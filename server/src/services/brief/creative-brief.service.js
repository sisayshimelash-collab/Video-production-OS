'use strict';

const { PRESETS, PRESET_IDS, getPreset } = require('./style-presets');
const { isValidMode } = require('../../config/modes.config');
const { CAPTION_STYLES } = require('../timeline/timeline.service');

/**
 * Creative Brief — zero-config replacement for niches and hand-written prompts.
 *
 * One cheap AI call reads the script and returns a brief (preset, tone, pace,
 * format, caption style, voice, music mood, visual guidance). If the model is
 * unavailable or returns garbage, an offline keyword heuristic produces a
 * sensible brief — generating a brief NEVER fails the pipeline.
 *
 * Brief shape:
 *   { presetId, label, topic, title, tone, audience, pace, format('long'|'short'),
 *     videoMode, captionStyle, voice, musicMood, keywordGuidance, source('ai'|'heuristic') }
 */

const ALLOWED_VOICES = [
  'en-US-AndrewNeural',
  'en-US-BrianNeural',
  'en-US-ChristopherNeural',
  'en-US-AriaNeural',
  'en-US-JennyNeural',
];
const PACES = ['slow', 'medium', 'fast'];
const SHORT_FORM_MAX_WORDS = 170; // ≈ 60-70 s of narration
const SCRIPT_EXCERPT_CHARS = 6000;
const MODEL_CHAIN = ['gemini-2.5-flash', 'gemini-2.0-flash'];
const MODEL_TIMEOUT_MS = 30000;

// ─── Heuristic (offline) ────────────────────────────────────────────────────────

function countWords(text) {
  return (String(text).match(/\S+/g) || []).length;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Scores presets by keyword hits (whole-word / phrase match). */
function classifyPreset(script) {
  const text = ` ${String(script).toLowerCase()} `;
  let best = { id: 'general', score: 0 };
  for (const id of PRESET_IDS) {
    const { keywords } = PRESETS[id];
    if (!keywords.length) continue;
    let score = 0;
    for (const kw of keywords) {
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(kw.trim())}(?:$|[^a-z0-9])`, 'g');
      const hits = text.match(re);
      if (hits) score += Math.min(hits.length, 3); // cap so one repeated word can't dominate
    }
    if (score > best.score) best = { id, score };
  }
  // Require a minimum signal, otherwise stay general.
  return best.score >= 2 ? best.id : 'general';
}

function pickFormat(script) {
  return countWords(script) <= SHORT_FORM_MAX_WORDS ? 'short' : 'long';
}

function firstSentence(script, max = 90) {
  const s = String(script).replace(/\s+/g, ' ').trim();
  const m = s.match(/^(.+?[.!?])(\s|$)/);
  const t = (m ? m[1] : s).slice(0, max);
  return t.length < s.length && !m ? `${t}…` : t;
}

function composeBrief({ preset, format, overrides = {}, source }) {
  const videoMode = format === 'short' ? 'short' : preset.videoMode === 'short' ? 'explainer' : preset.videoMode;
  const extra = overrides.keywordGuidance ? ` Video-specific direction: ${overrides.keywordGuidance}` : '';
  return {
    presetId: preset.id,
    label: preset.label,
    topic: overrides.topic || null,
    title: overrides.title || null,
    tone: overrides.tone || null,
    audience: overrides.audience || null,
    pace: overrides.pace || preset.pace,
    format,
    videoMode: isValidMode(videoMode) ? videoMode : 'documentary',
    captionStyle: overrides.captionStyle || preset.captionStyle,
    voice: overrides.voice || preset.voice,
    musicMood: overrides.musicMood || preset.musicMood,
    keywordGuidance: `${preset.keywordGuidance}${extra}`.slice(0, 1800),
    source,
  };
}

function heuristicBrief(script) {
  const preset = getPreset(classifyPreset(script));
  return composeBrief({
    preset,
    format: pickFormat(script),
    overrides: { title: firstSentence(script) },
    source: 'heuristic',
  });
}

// ─── AI brief ───────────────────────────────────────────────────────────────────

function buildBriefPrompt(script) {
  const excerpt = String(script).slice(0, SCRIPT_EXCERPT_CHARS);
  return `You are the creative director for a faceless YouTube channel video. Read the narration script and decide how the video should be made.

Return ONLY a JSON object (no markdown) with exactly these keys:
{
  "presetId": one of ${JSON.stringify(PRESET_IDS)},
  "topic": "5-12 word description of what the video is about",
  "title": "a compelling YouTube title, max 80 chars",
  "tone": "2-4 words, e.g. 'dramatic and serious'",
  "audience": "who this is for, max 8 words",
  "pace": one of ${JSON.stringify(PACES)},
  "captionStyle": one of ${JSON.stringify(CAPTION_STYLES)},
  "voice": one of ${JSON.stringify(ALLOWED_VOICES)},
  "musicMood": "short phrase describing background music",
  "keywordGuidance": "2-4 sentences telling a visual researcher what kinds of images/footage fit THIS script specifically (subjects, settings, eras, things to avoid). Max 500 chars."
}

Preset meanings: ${PRESET_IDS.map((id) => `${id}=${PRESETS[id].label}`).join('; ')}.
Pick the best-fitting preset; use "general" if none clearly fits.

SCRIPT:
"""
${excerpt}
"""`;
}

function extractJson(text) {
  if (typeof text !== 'string') return null;
  const stripped = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/i, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(stripped.slice(start, end + 1));
  } catch {
    return null;
  }
}

function cleanStr(v, max) {
  return typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null;
}

/** Validates model output against allowed values; invalid fields fall back to the preset. */
function briefFromModelOutput(raw, script) {
  if (!raw || typeof raw !== 'object') return null;
  const preset = getPreset(PRESET_IDS.includes(raw.presetId) ? raw.presetId : classifyPreset(script));
  return composeBrief({
    preset,
    format: pickFormat(script),
    overrides: {
      topic: cleanStr(raw.topic, 140),
      title: cleanStr(raw.title, 100) || firstSentence(script),
      tone: cleanStr(raw.tone, 60),
      audience: cleanStr(raw.audience, 80),
      pace: PACES.includes(raw.pace) ? raw.pace : null,
      captionStyle: CAPTION_STYLES.includes(raw.captionStyle) ? raw.captionStyle : null,
      voice: ALLOWED_VOICES.includes(raw.voice) ? raw.voice : null,
      musicMood: cleanStr(raw.musicMood, 100),
      keywordGuidance: cleanStr(raw.keywordGuidance, 600),
    },
    source: 'ai',
  });
}

async function defaultCallModel(prompt, apiKey) {
  const { GoogleGenAI } = require('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  let lastErr;
  for (const model of MODEL_CHAIN) {
    try {
      let timer;
      const timeout = new Promise((_, rej) => {
        timer = setTimeout(() => rej(new Error('brief model timeout')), MODEL_TIMEOUT_MS);
      });
      try {
        const res = await Promise.race([ai.models.generateContent({ model, contents: prompt }), timeout]);
        return res.text;
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

/**
 * @param {string} script
 * @param {string} apiKey  Gemini key ('' → heuristic only)
 * @param {Object} log
 * @param {Object} [deps]  { callModel(prompt, apiKey) } — injectable for tests
 * @returns {Promise<Object>} brief (never throws)
 */
async function generateCreativeBrief(script, apiKey, log, deps = {}) {
  const callModel = deps.callModel || defaultCallModel;
  if (apiKey) {
    try {
      const text = await callModel(buildBriefPrompt(script), apiKey);
      const brief = briefFromModelOutput(extractJson(text), script);
      if (brief) {
        log.info({ presetId: brief.presetId, videoMode: brief.videoMode, format: brief.format }, 'Creative brief generated (AI)');
        return brief;
      }
      log.warn('Creative brief: model returned unusable output - using heuristic');
    } catch (err) {
      log.warn({ err: err.message }, 'Creative brief: model call failed - using heuristic');
    }
  }
  const brief = heuristicBrief(script);
  log.info({ presetId: brief.presetId, videoMode: brief.videoMode, format: brief.format }, 'Creative brief generated (heuristic)');
  return brief;
}

module.exports = {
  ALLOWED_VOICES,
  generateCreativeBrief,
  heuristicBrief,
  classifyPreset,
  pickFormat,
  briefFromModelOutput,
  buildBriefPrompt,
  extractJson,
};
