'use strict';

/**
 * Tier 1 AI cards: the model chooses a card KIND and fills in short data for scenes the rule planner left bare.
 * It never writes code or layout. Everything it returns goes through normalizeSpec(), which drops anything
 * malformed, clips text, clamps numbers, and keeps only the fields the card needs.
 */

const { KINDS } = require('./viz-templates');
const { planExplainer, explainCap } = require('./explainer-plan');

const MODEL_CHAIN = ['gemini-2.5-flash', 'gemini-2.0-flash'];
const MODEL_TIMEOUT_MS = 45000;

const str = (v, n) => String(v == null ? '' : v).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v) => { const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,$%\s]/g, '')); return Number.isFinite(x) ? x : null; };
const list = (v, min, max) => (Array.isArray(v) ? v : []).slice(0, max);

/** One raw model object -> a safe card spec, or null. */
function normalizeSpec(raw) {
  if (!raw || typeof raw !== 'object' || !KINDS.includes(raw.kind)) return null;
  const out = { kind: raw.kind };
  const title = str(raw.title, 34); if (title) out.title = title;
  const aside = str(raw.aside, 28); if (aside) out.aside = aside;
  switch (raw.kind) {
    case 'big_number': {
      const value = str(raw.value, 14);
      if (!/\d/.test(value)) return null;
      out.value = value; const label = str(raw.label, 44); if (label) out.label = label;
      return out;
    }
    case 'bars': {
      const items = list(raw.items, 2, 5).map((x) => {
        const v = num(x && x.value); const label = str(x && x.label, 18);
        return v != null && v >= 0 && label ? { label, value: v, text: str(x.text, 10) || undefined } : null;
      }).filter(Boolean);
      if (items.length < 2) return null;
      out.items = items; return out;
    }
    case 'line': {
      const points = list(raw.points, 3, 12).map(num).filter((x) => x != null);
      if (points.length < 3) return null;
      out.points = points; out.from = str(raw.from, 16); out.to = str(raw.to, 16); return out;
    }
    case 'ring': {
      const p = num(raw.percent); if (p == null || p < 0 || p > 100) return null;
      out.percent = p; const label = str(raw.label, 40); if (label) out.label = label; return out;
    }
    case 'timeline': {
      const events = list(raw.events, 2, 4).map((x) => (x && str(x.label, 30) ? { when: str(x.when, 12), label: str(x.label, 30) } : null)).filter(Boolean);
      if (events.length < 2) return null;
      out.events = events; return out;
    }
    case 'before_after': {
      const before = str(raw.before, 34); const after = str(raw.after, 34);
      if (!before || !after) return null;
      out.before = before; out.after = after; return out;
    }
    case 'icon_row': {
      const items = list(raw.items, 2, 4).map((x) => str(x, 18)).filter(Boolean);
      if (items.length < 2) return null;
      out.items = items; return out;
    }
    case 'flow': {
      const steps = list(raw.steps, 2, 4).map((x) => str(x, 22)).filter(Boolean);
      if (steps.length < 2) return null;
      out.steps = steps; return out;
    }
    default: return null;
  }
}

/** Model text -> array of raw cards. Accepts a bare array, {cards:[...]}, with or without ``` fences. */
function parseCards(text) {
  if (typeof text !== 'string') return [];
  const s = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/i, '').trim();
  const tryParse = (a, b, open, close) => { const i = s.indexOf(open); const j = s.lastIndexOf(close); if (i < 0 || j <= i) return null; try { return JSON.parse(s.slice(i, j + 1)); } catch { return null; } };
  const arr = tryParse(0, 0, '[', ']');
  if (Array.isArray(arr)) return arr;
  const obj = tryParse(0, 0, '{', '}');
  return obj && Array.isArray(obj.cards) ? obj.cards : [];
}

function buildCardPrompt(cands, slots) {
  const lines = cands.map((c) => `${c.n}. (${c.dur.toFixed(1)}s) ${String(c.text).replace(/\s+/g, ' ').slice(0, 300)}`).join('\n');
  return `You pick on-screen data cards for a short vertical video. For each numbered scene decide whether a card would help,
and if so choose ONE kind and fill its data FROM THE NARRATION ONLY.

KINDS and fields (keep every text very short):
- big_number: {kind, value:"$1,250" | "8%" | "3x", label, title?}   one headline figure
- bars: {kind, title?, items:[{label, value:number, text?}]} 2-5 items comparing amounts
- line: {kind, title?, points:[numbers] (3-8), from:"2019", to:"2024"} something rising or falling over time
- ring: {kind, percent:0-100, label}  a share / completion
- timeline: {kind, title?, events:[{when:"1912", label}]} 2-4 dated events in order
- before_after: {kind, title?, before, after}  a change or contrast
- icon_row: {kind, title?, items:[words]} 2-4 parallel things
- flow: {kind, title?, steps:[words]} 2-4 stages in a process

RULES: never invent numbers, dates or facts that are not in the narration. Skip scenes that are only storytelling or opinion.
At most ${slots} cards in total, and vary the kinds. Optional "aside": a 2-3 word handwritten remark.
Return ONLY a JSON array like [{"n":2,"kind":"ring","percent":8,"label":"succeed"}], [] if none fit.

SCENES:
${lines}`;
}

async function defaultCallModel(prompt, apiKey) {
  const { GoogleGenAI } = require('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  let lastErr;
  for (const model of MODEL_CHAIN) {
    let timer;
    try {
      const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('card model timeout')), MODEL_TIMEOUT_MS); });
      return (await Promise.race([ai.models.generateContent({ model, contents: prompt }), timeout])).text;
    } catch (err) { lastErr = err; } finally { clearTimeout(timer); }
  }
  throw lastErr;
}

/**
 * Sets scene.cardSpec on scenes the AI chose a card for. Rule-matched scenes are left to the rule planner.
 * Never throws; with no key / no slots / bad output it leaves the scenes untouched.
 * @returns {Promise<{asked:number, made:number}>}
 */
async function planCardSpecs(scenes, style, apiKey, log, deps = {}) {
  const ex = style && style.explain;
  const stats = { asked: 0, made: 0 };
  if (!apiKey || !ex || !Array.isArray(scenes) || !scenes.length) return stats;
  try {
    const last = scenes.length - 1;
    const ruled = scenes.filter((sc, i) => planExplainer(sc.text, { last: i === last })).length;
    const slots = Math.max(0, explainCap(scenes, ex) - ruled);
    if (!slots) return stats;
    const cands = scenes.map((sc, i) => ({ n: i + 1, i, text: sc.text, dur: Number(sc.actualDuration) || 0 }))
      .filter((c) => c.dur >= ex.minSeconds && !planExplainer(c.text, { last: c.i === last }));
    if (!cands.length) return stats;
    stats.asked = cands.length;
    const arr = parseCards(await (deps.callModel || defaultCallModel)(buildCardPrompt(cands, slots), apiKey));
    const allowed = new Map(cands.map((c) => [c.n, c.i]));
    for (const item of arr) {
      if (stats.made >= slots) break;
      const i = allowed.get(Number(item && item.n));
      const spec = i != null && !scenes[i].cardSpec ? normalizeSpec(item) : null;
      if (spec) { scenes[i].cardSpec = spec; stats.made += 1; }
    }
    if (log) log.info(stats, 'AI card specs planned');
  } catch (err) {
    if (log) log.warn({ err: err.message }, 'AI card planning failed - rule-based cards only');
  }
  return stats;
}

module.exports = { parseCards, normalizeSpec, buildCardPrompt, planCardSpecs };
