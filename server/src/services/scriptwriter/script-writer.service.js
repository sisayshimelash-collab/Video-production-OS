'use strict';

const { PRESETS, PRESET_IDS, getPreset } = require('../brief/style-presets');
const { classifyPreset } = require('../brief/creative-brief.service');
const { ValidationError } = require('../../lib/errors');

/**
 * Topic → narration script.
 *
 * The user gives a topic (and optionally length/preset); one model call writes a
 * ready-to-voice script. The output is cleaned so nothing but spoken narration
 * remains (no markdown, headings, stage directions or scene labels).
 *
 * Safety: the prompt forbids invented statistics, quotes and sources. Quotes are
 * only allowed when famous, verifiable and attributed by full name — the same
 * rule the cited-quote detector enforces downstream.
 */

const WORDS_PER_MINUTE = 150; // matches typical Edge/Fish narration pace
const SHORT_WORDS = 150;      // ≈ 60 s vertical Short
const MIN_MINUTES = 1;
const MAX_MINUTES = 20;
const MODEL_CHAIN = ['gemini-2.5-flash', 'gemini-2.0-flash'];
const MODEL_TIMEOUT_MS = 90000;
const MAX_TOPIC_CHARS = 300;

function countWords(text) {
  return (String(text).match(/\S+/g) || []).length;
}

/** Resolves length: { format, targetWords, minutes }. */
function resolveLength({ format, minutes } = {}) {
  if (format === 'short') return { format: 'short', targetWords: SHORT_WORDS, minutes: 1 };
  let m = Number(minutes);
  if (!Number.isFinite(m) || m <= 0) m = format === 'long' ? 8 : 5;
  m = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(m)));
  return { format: 'long', targetWords: m * WORDS_PER_MINUTE, minutes: m };
}

function normalizeTopic(topic) {
  const t = typeof topic === 'string' ? topic.replace(/\s+/g, ' ').trim() : '';
  if (t.length < 3) throw new ValidationError('Please enter a topic (at least 3 characters)');
  return t.slice(0, MAX_TOPIC_CHARS);
}

function buildScriptPrompt({ topic, preset, length, tone }) {
  const structure = length.format === 'short'
    ? `Structure: a one-sentence hook in the first 3 seconds, 4-6 punchy facts or beats, and a closing line that makes people want to follow. Short sentences.`
    : `Structure: a strong hook (a surprising fact or question, no greeting), a one-paragraph promise of what the viewer will learn, ${length.minutes >= 6 ? '4-7' : '3-4'} clearly separated sections that build on each other, a re-hook before the middle, and a short conclusion with one takeaway.`;
  return `You are a senior scriptwriter for faceless YouTube channels. Write the narration script for a video about:

TOPIC: ${topic}
CHANNEL STYLE: ${preset.label}${tone ? `; tone: ${tone}` : ''}
LENGTH: about ${length.targetWords} words (${length.format === 'short' ? 'a vertical Short, about a minute' : `about ${length.minutes} minutes spoken`}).

${structure}

Hard rules:
- Output ONLY the words the narrator will say, as plain paragraphs. No title, headings, markdown, bullet points, emojis, scene numbers, camera directions, sound cues or text in brackets.
- Write for the ear: conversational, concrete, varied sentence length, numbers written so they are easy to speak.
- Every paragraph should describe something that can be SHOWN (people, places, objects, events, data) so visuals can be found for it. Name real people, places and events specifically.
- Do NOT invent statistics, dates, studies, sources or quotes. If you are not certain of a fact, leave it out or phrase it carefully ("around", "reportedly").
- A direct quotation is allowed only if it is famous and you are confident it is accurate. Always attribute it by full name right next to the quote, e.g. "...," said Neil Armstrong. Never attribute quotes with a pronoun.
- Do not mention that you are an AI or ask the viewer to read anything on screen.

After the script, on a new line write exactly "###META###" followed by a JSON object: {"title": "compelling YouTube title, max 80 chars", "description": "2-3 sentence YouTube description", "tags": ["up to 10 short tags"]}.`;
}

/** Strips anything that is not spoken narration. */
function cleanScript(raw) {
  let text = String(raw || '').replace(/\r/g, '');
  text = text.replace(/```[a-z]*\n?/gi, '');
  const lines = text.split('\n').map((line) => {
    let l = line.trim();
    if (!l) return '';
    if (/^#{1,6}\s/.test(l)) return '';                               // markdown heading
    if (/^(\*\*|__)?\s*(scene|section|part|chapter|intro|outro|hook|narrator|voice[- ]?over|b-?roll|visual|music|sfx)\b[^.!?]{0,40}[:\-–—]\s*$/i.test(l)) return '';
    if (/^[\[(].*[\])]$/.test(l)) return '';                          // whole-line [stage direction]
    l = l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '');                    // list markers
    l = l.replace(/(\*\*|__|\*|_|`)/g, '');                           // emphasis markers
    l = l.replace(/^(narrator|voice[- ]?over|vo)\s*:\s*/i, '');       // speaker label
    l = l.replace(/\s*\[[^\]]{0,80}\]\s*/g, ' ');                     // inline [cues]
    l = l.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '');    // emoji
    return l.replace(/\s{2,}/g, ' ').replace(/\s+([.,!?;:])/g, '$1').trim();
  });
  return lines.filter((l, i, a) => l || (i > 0 && a[i - 1])).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function parseMeta(metaText) {
  if (!metaText) return null;
  const start = metaText.indexOf('{');
  const end = metaText.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const m = JSON.parse(metaText.slice(start, end + 1));
    const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
    const tags = Array.isArray(m.tags)
      ? m.tags.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 40)).slice(0, 10)
      : [];
    return { title: str(m.title, 100), description: str(m.description, 600), tags };
  } catch {
    return null;
  }
}

/** Splits model output into script text and optional metadata. */
function splitModelOutput(text) {
  const raw = String(text || '');
  const idx = raw.indexOf('###META###');
  const scriptPart = idx >= 0 ? raw.slice(0, idx) : raw;
  const meta = idx >= 0 ? parseMeta(raw.slice(idx + '###META###'.length)) : null;
  return { script: cleanScript(scriptPart), meta };
}

async function defaultCallModel(prompt, apiKey) {
  const { GoogleGenAI } = require('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  let lastErr;
  for (const model of MODEL_CHAIN) {
    let timer;
    try {
      const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('script model timeout')), MODEL_TIMEOUT_MS); });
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
 * @param {{topic:string, format?:'short'|'long', minutes?:number, presetId?:string, tone?:string}} input
 * @param {string} apiKey
 * @param {Object} log
 * @param {{callModel?:Function}} [deps]
 * @returns {Promise<{script, title, description, tags, presetId, format, wordCount, estimatedSeconds, targetWords}>}
 * @throws ValidationError for bad input / missing key / unusable output (this feature needs the model)
 */
async function generateScript(input, apiKey, log, deps = {}) {
  const topic = normalizeTopic(input && input.topic);
  if (!apiKey) throw new ValidationError('Topic-to-script needs a Gemini API key (VPOS_GEMINI_API_KEY)');
  const callModel = deps.callModel || defaultCallModel;
  const presetId = PRESET_IDS.includes(input.presetId) ? input.presetId : classifyPreset(topic);
  const preset = getPreset(presetId);
  const length = resolveLength(input);
  const tone = typeof input.tone === 'string' ? input.tone.trim().slice(0, 60) || null : null;
  const prompt = buildScriptPrompt({ topic, preset, length, tone });

  let out = null;
  for (let attempt = 1; attempt <= 2 && !out; attempt++) {
    try {
      const parsed = splitModelOutput(await callModel(prompt, apiKey));
      const words = countWords(parsed.script);
      // accept anything within a wide band; reject near-empty or wildly off-length output
      if (words >= Math.max(40, length.targetWords * 0.4) && words <= length.targetWords * 1.8) out = parsed;
      else log.warn({ attempt, words, target: length.targetWords }, 'Script writer: output length unusable');
    } catch (err) {
      log.warn({ attempt, err: err.message }, 'Script writer: model call failed');
    }
  }
  if (!out) throw new ValidationError('Could not generate a script right now. Please try again.');

  const wordCount = countWords(out.script);
  const result = {
    script: out.script,
    title: (out.meta && out.meta.title) || topic.slice(0, 80),
    description: (out.meta && out.meta.description) || null,
    tags: (out.meta && out.meta.tags) || [],
    presetId,
    format: length.format,
    targetWords: length.targetWords,
    wordCount,
    estimatedSeconds: Math.round((wordCount / WORDS_PER_MINUTE) * 60),
  };
  log.info({ presetId, format: result.format, wordCount }, 'Script generated from topic');
  return result;
}

module.exports = { generateScript, buildScriptPrompt, cleanScript, splitModelOutput, resolveLength, normalizeTopic, countWords, WORDS_PER_MINUTE };
