'use strict';

/**
 * YouTube metadata: title (+ alternatives), description, tags, hashtags,
 * chapters and short thumbnail text.
 *
 * One cheap model call; an offline heuristic is used when the model is
 * unavailable or returns garbage, so generating metadata NEVER fails a job.
 *
 * Result:
 *   { title, titleOptions[], description, tags[], hashtags[], chapters[{time,seconds,title}],
 *     thumbnailText, source('ai'|'heuristic') }
 *
 * Honesty rules (prompted + enforced): titles must not promise things the video
 * doesn't deliver; credits for quotes/images are appended verbatim by us, never
 * written by the model.
 */

const MODEL_CHAIN = ['gemini-2.5-flash', 'gemini-2.0-flash'];
const MODEL_TIMEOUT_MS = 30000;
const SCRIPT_EXCERPT_CHARS = 6000;
const TITLE_MAX = 100;
const TITLE_GOOD = 70;
const TAGS_MAX_CHARS = 450; // YouTube limit is 500 including separators
const MIN_CHAPTER_VIDEO_SECONDS = 120;
const MIN_CHAPTER_GAP_SECONDS = 30;
const MAX_CHAPTERS = 10;
const STOPWORDS = new Set(('a an and are as at be but by for from has have he her his how i in is it its of on or she that the their ' +
  'they this to was we were what when where which who why will with you your not no so than then there these those if about into over ' +
  'more most just also can could would should been being do does did them our out up one all').split(' '));

// ─── helpers ───────────────────────────────────────────────────────────────────

function clean(v, max) {
  return typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null;
}

function words(text) {
  return String(text || '').toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) || [];
}

function firstSentence(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(.+?[.!?])(\s|$)/);
  const t = (m ? m[1] : s);
  return t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : t;
}

/** Most frequent content words, for tags and fallback thumbnail text. */
function topTerms(text, n) {
  const freq = new Map();
  for (const w of words(text)) {
    if (w.length < 4 || STOPWORDS.has(w) || /^\d+$/.test(w)) continue;
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map(([w]) => w);
}

function titleCase(s) {
  return s.replace(/\b([a-z])([a-z']*)/g, (_, a, b) => a.toUpperCase() + b);
}

function formatTimestamp(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

/** Fits tags into YouTube's character budget; drops duplicates and junk. */
function normalizeTags(tags) {
  const out = [];
  const seen = new Set();
  let total = 0;
  for (const t of Array.isArray(tags) ? tags : []) {
    const tag = clean(typeof t === 'string' ? t.replace(/^#/, '') : '', 40);
    if (!tag || /[<>]/.test(tag)) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    if (total + tag.length + 1 > TAGS_MAX_CHARS) break;
    seen.add(key);
    out.push(tag);
    total += tag.length + 1;
  }
  return out;
}

function toHashtags(tags, n = 3) {
  return tags
    .map((t) => t.replace(/[^A-Za-z0-9]+/g, ''))
    .filter((t) => t.length >= 3 && t.length <= 25)
    .slice(0, n)
    .map((t) => `#${t}`);
}

// ─── chapters ──────────────────────────────────────────────────────────────────

/**
 * Candidate chapter starts at scene boundaries, spaced ≥30 s apart.
 * Returns [] for short videos (YouTube needs ≥3 chapters, first at 0:00, each ≥10 s).
 */
function chapterCandidates(scenes) {
  const list = Array.isArray(scenes) ? scenes : [];
  let t = 0;
  const starts = list.map((s) => {
    const start = t;
    t += Number(s.actualDuration || s.estimatedDuration || 0);
    return { start, scene: s };
  });
  if (t < MIN_CHAPTER_VIDEO_SECONDS) return [];
  const target = Math.max(MIN_CHAPTER_GAP_SECONDS, t / MAX_CHAPTERS);
  const picks = [];
  for (const c of starts) {
    if (!picks.length) { picks.push(c); continue; }
    const last = picks[picks.length - 1];
    if (c.start - last.start >= target && t - c.start >= 10) picks.push(c);
  }
  return picks.length >= 3 ? picks.slice(0, MAX_CHAPTERS) : [];
}

function fallbackChapterTitle(scene, i) {
  if (i === 0) return 'Introduction';
  const terms = topTerms(scene.text, 3);
  return terms.length ? titleCase(terms.join(' ')) : `Part ${i + 1}`;
}

function buildChapters(candidates, aiTitles) {
  const useAi = Array.isArray(aiTitles) && aiTitles.length === candidates.length && aiTitles.every((t) => clean(t, 60));
  return candidates.map((c, i) => ({
    seconds: Math.round(c.start),
    time: formatTimestamp(c.start),
    title: useAi ? clean(aiTitles[i], 60) : fallbackChapterTitle(c.scene, i),
  }));
}

// ─── description ───────────────────────────────────────────────────────────────

function assembleDescription({ summary, chapters, hashtags, creditsText }) {
  const parts = [summary.trim()];
  if (chapters.length) parts.push(chapters.map((c) => `${c.time} ${c.title}`).join('\n'));
  if (creditsText && creditsText.trim()) parts.push(creditsText.trim());
  if (hashtags.length) parts.push(hashtags.join(' '));
  return parts.join('\n\n').slice(0, 5000); // YouTube limit
}

// ─── heuristic ─────────────────────────────────────────────────────────────────

function heuristicMetadata({ script, brief, scenes, creditsText }) {
  const b = brief || {};
  const title = clean(b.title, TITLE_MAX) || firstSentence(script, TITLE_GOOD) || 'Untitled video';
  const terms = topTerms(script, 12);
  const tags = normalizeTags([...(b.label ? [b.label] : []), ...terms]);
  const hashtags = toHashtags(tags);
  const candidates = chapterCandidates(scenes);
  const chapters = buildChapters(candidates, null);
  const summary = firstSentence(script, 200) + (b.topic ? ` A look at ${b.topic}.` : '');
  const thumb = terms.slice(0, 2).map((t) => t.toUpperCase()).join(' ');
  return {
    title,
    titleOptions: [title],
    description: assembleDescription({ summary, chapters, hashtags, creditsText }),
    tags,
    hashtags,
    chapters,
    thumbnailText: thumb || title.split(/\s+/).slice(0, 3).join(' ').toUpperCase(),
    source: 'heuristic',
  };
}

// ─── AI ────────────────────────────────────────────────────────────────────────

function buildMetadataPrompt({ script, brief, candidates }) {
  const b = brief || {};
  const chapterBlock = candidates.length
    ? `\nCHAPTER STARTS (write a short, specific title for each, in order, max 5 words):\n${candidates
        .map((c, i) => `${i + 1}. [${formatTimestamp(c.start)}] ${firstSentence(c.scene.text, 140)}`).join('\n')}\n`
    : '';
  return `You are a YouTube growth specialist for a faceless channel. Write the metadata for the video whose narration is below.

Channel style: ${b.label || 'General'}${b.tone ? `; tone: ${b.tone}` : ''}${b.audience ? `; audience: ${b.audience}` : ''}.

Return ONLY a JSON object (no markdown) with exactly these keys:
{
  "titles": ["3 distinct title options, each max ${TITLE_GOOD} characters, curiosity-driven but HONEST"],
  "summary": "2-3 sentence description for the top of the video description. First sentence must hook and contain the main keyword.",
  "tags": ["8-15 search tags: mix of specific phrases and broad topics, no hashtags"],
  "thumbnailText": "2-4 words, ALL CAPS, max 24 characters, high-contrast hook that complements (not repeats) the title"${candidates.length ? ',\n  "chapterTitles": ["one per chapter start, same order"]' : ''}
}

Rules: titles and thumbnail text must accurately reflect the script - never promise things the video does not show, no fake urgency, no all-caps titles, no emojis. Do not mention AI. Do not invent facts that are not in the script.
${chapterBlock}
SCRIPT:
"""
${String(script).slice(0, SCRIPT_EXCERPT_CHARS)}
"""`;
}

function extractJson(text) {
  if (typeof text !== 'string') return null;
  const stripped = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/i, '').trim();
  const a = stripped.indexOf('{');
  const z = stripped.lastIndexOf('}');
  if (a < 0 || z <= a) return null;
  try { return JSON.parse(stripped.slice(a, z + 1)); } catch { return null; }
}

function metadataFromModelOutput(raw, ctx) {
  if (!raw || typeof raw !== 'object') return null;
  const titles = (Array.isArray(raw.titles) ? raw.titles : [raw.title])
    .map((t) => clean(t, TITLE_MAX))
    .filter((t) => t && t.length >= 8 && !/[<>]/.test(t))
    .map((t) => (t === t.toUpperCase() && /[A-Z]{4}/.test(t) ? titleCase(t.toLowerCase()) : t)); // no SHOUTING titles
  const summary = clean(raw.summary, 600);
  if (!titles.length || !summary) return null;

  const tags = normalizeTags(raw.tags);
  const hashtags = toHashtags(tags);
  const candidates = chapterCandidates(ctx.scenes);
  const chapters = buildChapters(candidates, raw.chapterTitles);
  const thumb = clean(raw.thumbnailText, 24);
  return {
    title: titles[0],
    titleOptions: [...new Set(titles)].slice(0, 3),
    description: assembleDescription({ summary, chapters, hashtags, creditsText: ctx.creditsText }),
    tags,
    hashtags,
    chapters,
    thumbnailText: (thumb || titles[0].split(/\s+/).slice(0, 3).join(' ')).toUpperCase(),
    source: 'ai',
  };
}

async function defaultCallModel(prompt, apiKey) {
  const { GoogleGenAI } = require('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  let lastErr;
  for (const model of MODEL_CHAIN) {
    let timer;
    try {
      const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('metadata model timeout')), MODEL_TIMEOUT_MS); });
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
 * @param {{script:string, brief?:Object, scenes?:Object[], creditsText?:string}} input
 * @param {string} apiKey  '' → heuristic only
 * @param {Object} log
 * @param {{callModel?:Function}} [deps]
 * @returns {Promise<Object>} never throws
 */
async function generateMetadata(input, apiKey, log, deps = {}) {
  const ctx = { script: String((input && input.script) || ''), brief: input && input.brief, scenes: (input && input.scenes) || [], creditsText: (input && input.creditsText) || '' };
  if (apiKey && ctx.script.trim()) {
    try {
      const callModel = deps.callModel || defaultCallModel;
      const prompt = buildMetadataPrompt({ script: ctx.script, brief: ctx.brief, candidates: chapterCandidates(ctx.scenes) });
      const meta = metadataFromModelOutput(extractJson(await callModel(prompt, apiKey)), ctx);
      if (meta) {
        log.info({ source: 'ai', chapters: meta.chapters.length }, 'Metadata generated');
        return meta;
      }
      log.warn('Metadata: model returned unusable output - using heuristic');
    } catch (err) {
      log.warn({ err: err.message }, 'Metadata: model call failed - using heuristic');
    }
  }
  const meta = heuristicMetadata(ctx);
  log.info({ source: 'heuristic', chapters: meta.chapters.length }, 'Metadata generated');
  return meta;
}

module.exports = {
  generateMetadata, heuristicMetadata, metadataFromModelOutput, buildMetadataPrompt, chapterCandidates,
  formatTimestamp, normalizeTags, toHashtags, topTerms, extractJson,
};
