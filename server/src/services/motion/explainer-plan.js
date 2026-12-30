'use strict';

/**
 * Chooses an explainer card for a scene from what its narration SAYS (pure, no network, deterministic):
 *
 *   "Many start, few win"                       -> people_grid
 *   "Don't work harder, build systems"          -> compare_strike
 *   "Search for online business"                -> search_type
 *   "Five simple steps: plan, test, ship"       -> steps
 *   "Why they win: hard work, discipline..."    -> checklist
 *
 * Returns { template, data } or null. A language model could pick better; this is the always-available base.
 */

const cap = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim().replace(/^[,;:.\-\u2014\s]+|[,;:.\-\u2014\s]+$/g, ''); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const STOP_TAIL = /\b(?:and|or|to|the|a|an|of|in|on|for|with|that|which|so|then|but|is|are|was|were)\s*$/i;

/** "hard work, discipline and consistency" -> ['Hard work','Discipline','Consistency'] */
function listItems(text, max = 4) {
  const t = String(text || '');
  const after = t.split(/:|\bare\b|\bis\b|\binclude[s]?\b|\u2014/i);
  const body = after.length > 1 ? after.slice(1).join(' ') : t;
  return body
    .split(/[.!?]\s|,|;|\s+and\s+|\s+&\s+|\s+then\s+/i)
    .map((x) => x.replace(/^(?:and|or|then|also|first|second|third|next|finally)\b[,:]?\s*/i, '').replace(STOP_TAIL, '').trim())
    .filter((x) => x.length >= 3 && x.length <= 30 && words(x).length <= 5)
    .slice(0, max)
    .map(cap);
}

function peopleGrid(text) {
  const t = text;
  const pct = t.match(/\bonly\s+(\d{1,2})\s*(?:%|percent)/i);
  const ratio = t.match(/\b(\d{1,2})\s+(?:out of|in)\s+(\d{1,2})\b/i);
  const contrast = /\b(most|many|majority|millions|everyone)\b[^.!?]{0,80}\b(few|handful|minority|some|one in|only)\b/i.test(t)
    || /\b(few|handful)\b[^.!?]{0,60}\b(most|many|majority)\b/i.test(t);
  if (!pct && !ratio && !contrast) return null;
  let keep = 3;
  if (pct) keep = Math.max(1, Math.round(25 * Number(pct[1]) / 100));
  else if (ratio) { const a = Number(ratio[1]); const b = Number(ratio[2]); if (b > 0 && a <= b) keep = Math.max(1, Math.min(6, Math.round(25 * (b - a) / b))); }
  const fail = /\b(fail|quit|give up|drop out|lose)\b/i.test(t);
  return { template: 'people_grid', data: { many: fail ? 'Most fail' : 'Many start', few: 'A few win', keep, aside: /\b(quit|give up|drop)/i.test(t) ? 'quit' : (fail ? 'give up' : '') } };
}

function compare(text) {
  const reg = [
    /\b(?:stop|don'?t|do not|quit|forget|never)\s+([a-z][a-z' -]{2,26}?)\s*[,.;\u2014-]\s*(?:and\s+)?(?:start|build|try|focus on|do|use|learn|go|choose|create)\s+([a-z][a-z' -]{2,28})/i,
    /\b(?:instead of|rather than)\s+([a-z][a-z' -]{2,26}?)\s*[,;\u2014-]\s*([a-z][a-z' -]{2,28})/i,
    /\bnot\s+([a-z][a-z' -]{2,24}?)\s*(?:,\s*)?(?:but|it'?s|its)\s+([a-z][a-z' -]{2,28})/i,
  ];
  for (const r of reg) {
    const m = text.match(r);
    if (m) {
      const clean = (x) => cap(x.replace(STOP_TAIL, '').split(/[.,;!?]/)[0]);
      const o = clean(m[1]); const n = clean(m[2]);
      if (o && n && words(o).length <= 5 && words(n).length <= 5 && o.toLowerCase() !== n.toLowerCase()) return { template: 'compare_strike', data: { old: o, new: n, aside: '' } };
    }
  }
  return null;
}

function search(text) {
  const m = text.match(/\b(?:search(?:ing|ed)?(?:\s+for)?|google(?:d)?|look(?:ing|ed)?\s+up|type(?:d)?\s+in|typing)\s+["\u201c']?([a-z0-9][a-z0-9' -]{2,30})/i);
  if (!m) return null;
  const q = cap(m[1].split(/[.,;!?"\u201d]/)[0].replace(STOP_TAIL, '').trim());
  if (!q || words(q).length > 5) return null;
  return { template: 'search_type', data: { query: q, aside: '' } };
}

function steps(text) {
  const m = text.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s+((?:simple|easy|quick|key|main|powerful|proven)\s+)?(steps?|ways?|tips?|reasons?|rules?|habits?|things?|mistakes?|lessons?|secrets?|principles?)\b/i);
  if (!m) return null;
  const n = NUM[String(m[1]).toLowerCase()] || Number(m[1]);
  if (!(n >= 2 && n <= 9)) return null;
  const title = cap(`${m[1]} ${(m[2] || '').trim()} ${m[3]}`.replace(/\s+/g, ' '));
  const rest = text.slice(text.indexOf(m[0]) + m[0].length);
  let rows = listItems(rest);
  if (rows.length < 2) rows = text.split(/(?<=[.!?])\s+/).slice(1).map((x) => cap(x.replace(/[.!?]+$/, ''))).filter((x) => x.length >= 3 && x.length <= 30).slice(0, 3);
  if (rows.length < 2) return null;
  return { template: 'steps', data: { title, rows, aside: '' } };
}

function whyList(text) {
  const m = text.match(/\bwhy\s+(they|people|some|most|you|we|he|she)\s+(win|succeed|fail|work|lose|quit)\b/i);
  if (!m) return null;
  const items = listItems(text.slice(text.search(m[0]) + m[0].length), 3);
  if (!items.length) return null;
  const q = /\bnot\s+(?:the\s+)?only\b|\bmore than\b|\bbut also\b/i.test(text) ? 'not the only reason' : '';
  return { template: 'checklist', data: { title: cap(`Why ${m[1]} ${m[2]}`), items, question: q } };
}

/** @param {string} text a scene's narration */
/** Last scene: "Start today, and your business grows faster" -> big "Start today" + the payoff line */
const CLOSER = /\b(start(?:ing)?\s+(?:today|now)|begin\s+today|get\s+started|take\s+the\s+first\s+step|your\s+turn|don'?t\s+wait)\b/i;
function closer(text) {
  const m = text.match(CLOSER);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length).replace(/^[\s,;:.\-\u2014]+(?:and\s+)?/i, '').replace(/[.!?\s]+$/, '');
  let sub = cap(rest);
  if (sub.length > 56) sub = cap(sub.slice(0, 56).replace(/\s+\S*$/, ''));
  return { template: 'closer', data: { headline: cap(m[0]), subline: sub, aside: '' } };
}

function planExplainer(text, opts = {}) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length < 12) return null;
  // most specific / most visual first
  if (opts.last) { const c = closer(t); if (c) return c; }
  return whyList(t) || steps(t) || peopleGrid(t) || compare(t) || search(t) || null;
}

/**
 * How many explainer cards a video may carry: the style's cap, growing with length for styles that allow 3+
 * (about one card per 18s), so a 2-minute video is not stuck with the 3 cards a 30s short gets.
 */
function explainCap(scenes, ex) {
  if (!ex) return 0;
  if (ex.max < 3) return ex.max;
  const total = (scenes || []).reduce((n, sc) => n + (Number(sc && sc.actualDuration) || 0), 0);
  return Math.max(ex.max, Math.ceil(total / 18));
}

module.exports = { planExplainer, listItems, explainCap };
