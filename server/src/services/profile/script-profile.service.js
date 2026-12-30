'use strict';

const { detectQuotes } = require('../quotes/quote-detector');
const { CAPTION_STYLES } = require('../timeline/timeline.service');

/**
 * Script profile — "read the script like an editor".
 *
 * One cheap AI call answers, for the WHOLE script: what form is it (story, list,
 * how-to, news, explainer, opinion, motivational), tone, pace, audience; and, for
 * EACH scene: what the viewer should see (person, place, event, object, action,
 * concept, emotion, data, quote) and the specific subject.
 *
 * Offline heuristics produce the same shape when the model is unavailable or
 * returns garbage, so building a profile NEVER fails a job.
 *
 * Profile:
 *   { form, tone, pace, audience, captionStyle, scenes:[{index,intent,subject,confidence}], source }
 */

const FORMS = ['story', 'list', 'how_to', 'news', 'explainer', 'opinion', 'motivational'];
const INTENTS = ['person', 'place', 'event', 'object', 'action', 'concept', 'emotion', 'data', 'quote'];
const PACES = ['slow', 'medium', 'fast'];
const MODEL_CHAIN = ['gemini-2.5-flash', 'gemini-2.0-flash'];
const MODEL_TIMEOUT_MS = 45000;
const SCRIPT_EXCERPT_CHARS = 8000;
const SCENE_SNIPPET_CHARS = 220;
const MAX_SCENES_IN_PROMPT = 120;

// ─── Heuristics (offline) ──────────────────────────────────────────────────────

const countMatches = (text, re) => (text.match(re) || []).length;

function detectForm(script, scenes) {
  const text = String(script);
  const starts = scenes.map((s) => String(s.text || '').trim());
  const scores = Object.fromEntries(FORMS.map((f) => [f, 0]));

  // list: "Number 3", "Top 10", "5 ways/things/reasons", ordinal openers
  scores.list += 3 * Math.min(countMatches(text, /\b(?:number|no\.?|#)\s*\d+\b/gi), 4);
  if (/\b(?:top\s+)?\d{1,2}\s+(?:ways|things|reasons|tips|facts|mistakes|secrets|signs|habits|rules|lessons|books|places)\b/i.test(text)) scores.list += 6;
  scores.list += starts.filter((t) => /^(?:first|second|third|fourth|fifth|next|finally|last(?:ly)?|number\s+\w+|\d+[.)])\b/i.test(t)).length;

  // how_to: imperatives and "you"
  const imperative = starts.filter((t) => /^(?:start|take|make|add|open|click|mix|use|go|set|put|choose|cut|pour|press|select|install|create|write|build|check|remove|place|turn)\b/i.test(t)).length;
  scores.how_to += imperative * 2 + countMatches(text, /\bstep\s*\d+\b|\bhow to\b|\bmake sure\b/gi) * 2;

  // news: reporting language
  scores.news += countMatches(text, /\b(?:announced|reported|according to|officials?|this week|yesterday|breaking|spokesperson|authorities|statement|government|police said)\b/gi) * 2;

  // story: narrative past tense, years, "once", named people
  scores.story += countMatches(text, /\b(?:was|were|had|began|died|born|lived|found|decided|discovered|arrived|escaped)\b/gi) * 0.6;
  scores.story += countMatches(text, /\b(?:once upon|years ago|in\s+(?:1[0-9]{3}|20[0-2][0-9])|that night|the next day|one day)\b/gi) * 2;

  // motivational: second person + exhortation
  const you = countMatches(text, /\b(?:you|your|you're|yours)\b/gi);
  scores.motivational += you * 0.5 + countMatches(text, /\b(?:never give up|believe in|keep going|your dreams?|discipline|mindset|success|comeback|rise|grind|stop making excuses)\b/gi) * 3;

  // opinion
  scores.opinion += countMatches(text, /\b(?:i think|i believe|in my opinion|in my view|honestly|i'?d argue|my take|overrated|underrated|review)\b/gi) * 3;

  // explainer: questions and mechanism words
  scores.explainer += countMatches(text, /\b(?:why|how does|what is|what are|because|means that|works by|the reason|explained|so what)\b/gi) * 1.5 + 1;

  let best = 'explainer';
  let top = -1;
  for (const f of FORMS) if (scores[f] > top) { top = scores[f]; best = f; }
  return best;
}

const PLACE_WORDS = /\b(?:city|river|mountain|mount|island|sea|ocean|kingdom|empire|republic|valley|desert|bay|lake|village|town|state|country|continent|capital|street|bridge|castle|forest|coast|border|airport|station)\b/i;
const EVENT_WORDS = /\b(?:war|battle|election|crash|revolution|attack|summit|disaster|treaty|invasion|assassination|trial|riot|protest|earthquake|pandemic|siege|coup|launch|landing|collapse)\b/i;
const ACTION_START = /^(?:start|take|make|add|open|click|mix|use|go|set|put|choose|cut|pour|press|select|install|create|write|build|check|remove|place|turn|walk|run|cook|drive|climb|lift)\b/i;
const ACTION_WORDS = /\b(?:mix|stir|chop|build|climb|lift|drive|cook|train|practice|walk|run|swim|dig|carry|assemble|plant)\w*\b/i;
const EMOTION_WORDS = /\b(?:fear|afraid|love|hope|pain|lonely|loneliness|joy|anger|angry|dream|heart|grief|anxiety|proud|shame|courage|hurt|happy|sad|worry|regret)\w*\b/i;
const CONCEPT_WORDS = /\b(?:idea|freedom|success|strategy|economy|system|mindset|power|time|life|meaning|future|society|culture|truth|knowledge|habit|growth|progress|risk|trust|value|purpose)\b/i;
const TITLE_NAME = /\b(?:Dr|Mr|Mrs|Ms|Prof|President|General|King|Queen|Pope|Sir|Captain|Senator)\.?\s+[A-Z][a-z]+/;

const STARTERS = new Set(['the', 'in', 'it', 'this', 'that', 'these', 'those', 'when', 'after', 'before', 'then', 'but', 'and', 'so',
  'as', 'at', 'on', 'for', 'with', 'by', 'if', 'while', 'once', 'one', 'there', 'here', 'number', 'first', 'second', 'third', 'next', 'finally']);

/** Capitalised multi-word names (2+ words; a leading sentence-starter word is dropped). */
function properNouns(text) {
  const out = [];
  const re = /\b([A-Z][a-z]+(?:\s+(?:of|de|van|von|the)\s+[A-Z][a-z]+|\s+[A-Z][a-z]+)+)\b/g;
  for (const m of String(text).matchAll(re)) {
    let words = m[1].split(/\s+/);
    while (words.length && STARTERS.has(words[0].toLowerCase())) words = words.slice(1);
    if (words.length >= 2) out.push(words.join(' '));
    else if (words.length === 1 && m.index > 0 && !/[.!?]\s*$/.test(String(text).slice(0, m.index))) out.push(words[0]);
  }
  // single capitalised words in the middle of a sentence ("lost at Waterloo")
  for (const m of String(text).matchAll(/(?<=[a-z,]\s)([A-Z][a-z]{2,})\b/g)) if (!STARTERS.has(m[1].toLowerCase()) && !out.some((n) => n.includes(m[1]))) out.push(m[1]);
  return out;
}

function hasStat(text) {
  const t = String(text);
  if (/\d[\d,.]*\s?(?:%|(?:percent|per cent|million|billion|trillion|thousand|times)\b)/i.test(t)) return true;
  if (/[$€£]\s?\d/.test(t)) return true;
  // two or more plain numbers, ignoring years and list markers like "Number 3"
  const nums = (t.match(/\b\d[\d,.]*\b/g) || []).filter((n) => !/^(?:1[0-9]{3}|20[0-9]{2})$/.test(n));
  const withoutMarkers = t.replace(/\b(?:number|no\.?|#|step)\s*\d+/gi, '');
  const plain = (withoutMarkers.match(/\b\d[\d,.]*\b/g) || []).filter((n) => !/^(?:1[0-9]{3}|20[0-9]{2})$/.test(n));
  return nums.length >= 2 && plain.length >= 2;
}

function heuristicIntent(text) {
  const t = String(text || '');
  if (detectQuotes(t).length) return { intent: 'quote', subject: null, confidence: 0.8 };
  if (hasStat(t)) return { intent: 'data', subject: null, confidence: 0.7 };
  const names = properNouns(t);
  if (TITLE_NAME.test(t)) return { intent: 'person', subject: names[0] || null, confidence: 0.6 };
  if (names.length) {
    const first = names[0];
    if (PLACE_WORDS.test(t) && PLACE_WORDS.test(first + ' ' + t.slice(t.indexOf(first), t.indexOf(first) + first.length + 20))) return { intent: 'place', subject: first, confidence: 0.5 };
    if (EVENT_WORDS.test(t) || /\b(?:1[0-9]{3}|20[0-2][0-9])\b/.test(t)) return { intent: 'event', subject: first, confidence: 0.5 };
    return { intent: 'person', subject: first, confidence: 0.45 };
  }
  if (EVENT_WORDS.test(t) && /\b(?:1[0-9]{3}|20[0-2][0-9])\b/.test(t)) return { intent: 'event', subject: null, confidence: 0.5 };
  if (ACTION_START.test(t.trim()) || ACTION_WORDS.test(t)) return { intent: 'action', subject: null, confidence: 0.5 };
  if (EMOTION_WORDS.test(t)) return { intent: 'emotion', subject: null, confidence: 0.5 };
  if (CONCEPT_WORDS.test(t)) return { intent: 'concept', subject: null, confidence: 0.45 };
  return { intent: 'object', subject: null, confidence: 0.3 };
}

function paceFor(form) {
  return { list: 'fast', how_to: 'medium', news: 'medium', story: 'slow', explainer: 'medium', opinion: 'medium', motivational: 'fast' }[form] || 'medium';
}

const FORM_CAPTIONS = { list: 'pop', motivational: 'karaoke', how_to: 'classic', news: 'classic', story: 'classic', explainer: 'classic', opinion: 'classic' };

function finish(profile) {
  const captionStyle = CAPTION_STYLES.includes(profile.captionStyle) ? profile.captionStyle : (FORM_CAPTIONS[profile.form] || 'classic');
  return { ...profile, captionStyle };
}

function heuristicProfile(script, scenes) {
  const list = Array.isArray(scenes) ? scenes : [];
  const form = detectForm(script, list);
  return finish({
    form,
    tone: null,
    pace: paceFor(form),
    audience: null,
    scenes: list.map((s, i) => ({ index: s.index != null ? s.index : i, ...heuristicIntent(s.text) })),
    source: 'heuristic',
  });
}

// ─── AI ────────────────────────────────────────────────────────────────────────

function buildProfilePrompt(script, scenes) {
  const list = scenes.slice(0, MAX_SCENES_IN_PROMPT)
    .map((s, i) => `${i + 1}. ${String(s.text || '').replace(/\s+/g, ' ').slice(0, SCENE_SNIPPET_CHARS)}`).join('\n');
  return `You are the editor of a faceless YouTube channel. Read this narration script and plan the visuals.

Return ONLY a JSON object (no markdown):
{
  "form": one of ${JSON.stringify(FORMS)},
  "tone": "2-4 words, e.g. 'serious and dramatic'",
  "pace": one of ${JSON.stringify(PACES)},
  "audience": "max 8 words",
  "scenes": [ { "n": <scene number>, "intent": one of ${JSON.stringify(INTENTS)}, "subject": "the specific thing to show (a real named person/place/event, or the key object), max 6 words, or null", "confidence": 0-1 } ]
}

Intent meanings: person=a real, named person; place=a real location; event=a historical/news event; object=a physical thing; action=a physical activity or process; concept=an abstract idea; emotion=a feeling or mood; data=statistics, numbers, comparisons; quote=someone is quoted.
Rules: include EVERY scene number exactly once. Never invent people or places that the scene does not mention. Use "person"/"place"/"event" only when the scene actually names one.

SCENES:
${list}

FULL SCRIPT (for context):
"""
${String(script).slice(0, SCRIPT_EXCERPT_CHARS)}
"""`;
}

function extractJson(text) {
  if (typeof text !== 'string') return null;
  const s = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/i, '').trim();
  const a = s.indexOf('{');
  const z = s.lastIndexOf('}');
  if (a < 0 || z <= a) return null;
  try { return JSON.parse(s.slice(a, z + 1)); } catch { return null; }
}

const cleanStr = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);

/** Validates model output; any scene the model skipped or garbled is filled heuristically. */
function profileFromModelOutput(raw, script, scenes) {
  if (!raw || typeof raw !== 'object' || !FORMS.includes(raw.form)) return null;
  const byN = new Map();
  for (const s of Array.isArray(raw.scenes) ? raw.scenes : []) {
    if (s && Number.isInteger(s.n) && INTENTS.includes(s.intent)) byN.set(s.n, s);
  }
  const outScenes = scenes.map((scene, i) => {
    const m = byN.get(i + 1);
    const index = scene.index != null ? scene.index : i;
    if (!m) return { index, ...heuristicIntent(scene.text) };
    const conf = Number(m.confidence);
    return {
      index,
      intent: m.intent,
      subject: cleanStr(m.subject, 60),
      confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0.6,
    };
  });
  return finish({
    form: raw.form,
    tone: cleanStr(raw.tone, 60),
    pace: PACES.includes(raw.pace) ? raw.pace : paceFor(raw.form),
    audience: cleanStr(raw.audience, 80),
    scenes: outScenes,
    source: 'ai',
  });
}

async function defaultCallModel(prompt, apiKey) {
  const { GoogleGenAI } = require('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  let lastErr;
  for (const model of MODEL_CHAIN) {
    let timer;
    try {
      const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('profile model timeout')), MODEL_TIMEOUT_MS); });
      const res = await Promise.race([ai.models.generateContent({ model, contents: prompt }), timeout]);
      return res.text;
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

/**
 * @param {string} script
 * @param {Object[]} scenes  parsed scenes ({index?, text})
 * @param {string} apiKey    '' → heuristics only
 * @param {Object} log
 * @param {{callModel?:Function}} [deps]
 * @returns {Promise<Object>} never throws
 */
async function generateScriptProfile(script, scenes, apiKey, log, deps = {}) {
  const list = Array.isArray(scenes) ? scenes : [];
  if (apiKey && list.length) {
    try {
      const callModel = deps.callModel || defaultCallModel;
      const profile = profileFromModelOutput(extractJson(await callModel(buildProfilePrompt(script, list), apiKey)), script, list);
      if (profile) {
        log.info({ form: profile.form, pace: profile.pace, source: 'ai' }, 'Script profile generated');
        return profile;
      }
      log.warn('Script profile: model returned unusable output - using heuristics');
    } catch (err) {
      log.warn({ err: err.message }, 'Script profile: model call failed - using heuristics');
    }
  }
  const profile = heuristicProfile(script, list);
  log.info({ form: profile.form, pace: profile.pace, source: 'heuristic' }, 'Script profile generated');
  return profile;
}

module.exports = {
  FORMS, INTENTS, generateScriptProfile, heuristicProfile, heuristicIntent, detectForm, profileFromModelOutput, buildProfilePrompt,
  hasStat, properNouns, extractJson,
};
