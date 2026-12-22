'use strict';

const { PALETTES } = require('../director/scene-director');

/**
 * Cited-quote detection.
 *
 * SAFETY RULE: a quote card is only produced when the SCRIPT ITSELF contains a
 * quotation with a NAMED attribution ("... said Neil Armstrong", "According to
 * NASA, '...'"). The system never invents a quote or a speaker, never resolves
 * pronouns ("he said") into a guessed person, and never makes a card from an
 * unattributed quotation. Whether the script's quote is accurate remains the
 * author's responsibility.
 *
 * Fair-use posture: excerpts are short (<= MAX_QUOTE_CHARS), always show who said
 * it, and the share of scenes using quote cards is capped.
 */

const MIN_QUOTE_CHARS = 20;
const MAX_QUOTE_CHARS = 240;
const MIN_QUOTE_WORDS = 4;
const MAX_SHARE = 0.25; // at most a quarter of the scenes
const MIN_SPACING = 2; // never in adjacent scenes

const VERBS = 'said|says|wrote|writes|stated|states|noted|notes|added|adds|declared|argued|explained|warned|' +
  'told|insisted|remarked|observed|replied|announced|tweeted|admitted|concluded|claimed|asserted|put it';
const TITLES = '(?:Dr|Mr|Mrs|Ms|Prof|Sir|Dame|President|General|Gen|Senator|Sen|Captain|King|Queen|Pope|Saint|St)';
const NAME = `(?:${TITLES}\\.?\\s+)?[\\p{Lu}][\\p{L}.'’-]*(?:\\s+(?:(?:of|de|del|van|von|der|la|bin|al|the|for)\\s+)?[\\p{Lu}][\\p{L}.'’-]*){0,4}`;
const NOT_A_NAME = new Set(['he', 'she', 'they', 'it', 'we', 'i', 'you', 'the', 'this', 'that', 'there', 'then',
  'and', 'but', 'as', 'so', 'when', 'while', 'his', 'her', 'their', 'its', 'one', 'someone', 'everyone', 'who']);

const QUOTE_RE = /["“]([^"“”]{15,600})["”]/gu;

const AFTER_RES = [
  new RegExp(`^\\s*[,.]?\\s*[—–-]{1,2}\\s*(${NAME})`, 'u'),
  new RegExp(`^\\s*,?\\s*(?:${VERBS})\\s+(${NAME})`, 'u'),
  new RegExp(`^\\s*,?\\s*(${NAME})\\s+(?:${VERBS})\\b`, 'u'),
];
const BEFORE_RES = [
  new RegExp(`(?:[Aa]ccording to|[Aa]s)\\s+(${NAME})(?:\\s+(?:put it|wrote|said|noted|explained|famously said))?\\s*[,:]?\\s*$`, 'u'),
  new RegExp(`(${NAME})\\s+(?:${VERBS})(?:\\s+(?:that|(?:in|at|to|on|during) [^,"“:]{2,40}|\\p{Lu}[\\p{L}]*(?:\\s+\\p{Lu}[\\p{L}]*)?))?\\s*[,:]?\\s*$`, 'u'),
];

const STOP = new Set(('a an the and or but if then than that this these those with without into onto from over under about ' +
  'after before again against between through during each other some such only own same very can will just should now are ' +
  'was were been being have has had having does did doing for not you your they them their its our his her him she who ' +
  'what when where why how all any both few more most many much also could would might must shall because while there ' +
  'here out off down up in on at by of to as is it we i me my so no nor too').split(' '));

function cleanName(raw) {
  if (!raw) return null;
  let tokens = raw.trim().replace(/[.,;:]+$/, '').split(/\s+/);
  // sentence starters swallowed by the name pattern ("Then Marie Curie") are dropped, not trusted
  while (tokens.length && NOT_A_NAME.has(tokens[0].toLowerCase().replace(/[.']/g, ''))) tokens.shift();
  // trailing connectors the pattern may have swallowed
  while (tokens.length && /^(?:of|de|del|van|von|der|la|bin|al|the|for)$/u.test(tokens[tokens.length - 1])) tokens.pop();
  const name = tokens.join(' ');
  if (!name || name.length < 2 || name.length > 60) return null;
  return name;
}

function matchFirst(res, text) {
  for (const re of res) {
    const m = re.exec(text);
    if (m) {
      const name = cleanName(m[1]);
      if (name) return { name, end: m.index + m[0].length };
    }
  }
  return null;
}

/** Optional context ("in a 1969 speech", "in his memoir") and year from the words right after the speaker. */
function parseContext(rest) {
  const window = rest.slice(0, 80);
  const year = (/\b(1[5-9]\d\d|20\d\d)\b/.exec(window) || [])[1] || null;
  const m = /\b(?:in|at|during|from|on)\s+(?:(?:an?|the|his|her|their)\s+)?([^,.;:"“”]{3,40})/i.exec(window);
  let context = m ? m[1].trim() : null;
  if (context && /^(that|which|what|an?|the)\b/i.test(context)) context = null;
  return { context, year };
}

function tokensOf(text) {
  const out = [];
  const re = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
  let m;
  while ((m = re.exec(text))) out.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

/** The 2-4 word span worth underlining: content-word heavy, numbers and proper nouns favoured. */
function pickKeyPhrase(quote) {
  const toks = tokensOf(quote);
  if (toks.length < 3) return null;
  let best = null;
  for (let size = 4; size >= 2; size--) {
    for (let i = 0; i + size <= toks.length; i++) {
      const win = toks.slice(i, i + size);
      if (STOP.has(win[0].word.toLowerCase()) || STOP.has(win[size - 1].word.toLowerCase())) continue;
      const between = quote.slice(win[0].start, win[size - 1].end);
      if (/[,;:.!?—–]/.test(between)) continue; // stay within one clause
      let score = 0;
      for (const t of win) {
        if (STOP.has(t.word.toLowerCase())) continue;
        score += Math.min(t.word.length, 9);
        if (/\d/.test(t.word)) score += 4;
        if (/^\p{Lu}/u.test(t.word) && t.start > 0) score += 2;
      }
      if (size === 3) score += 2;
      if (!best || score > best.score) best = { score, text: between };
    }
  }
  return best ? best.text : null;
}

function trimQuote(raw) {
  let q = raw.replace(/\s+/g, ' ').trim().replace(/[,;:]+$/, ''); // typographic trailing comma inside the quote marks
  if (q.length > MAX_QUOTE_CHARS) {
    // keep only the first sentence if it is a usable excerpt on its own
    const m = /^(.+?[.!?])(\s|$)/.exec(q);
    q = m && m[1].length >= MIN_QUOTE_CHARS && m[1].length <= MAX_QUOTE_CHARS ? m[1] : '';
  }
  return q;
}

/**
 * @param {string} text  narration of one scene
 * @returns {{quote:string, speaker:string, context:string|null, year:string|null, keyPhrase:string|null}[]}
 */
function detectQuotes(text) {
  const src = String(text || '');
  const found = [];
  QUOTE_RE.lastIndex = 0;
  let m;
  while ((m = QUOTE_RE.exec(src))) {
    const quote = trimQuote(m[1]);
    if (quote.length < MIN_QUOTE_CHARS || quote.split(/\s+/).length < MIN_QUOTE_WORDS) continue;

    const before = src.slice(Math.max(0, m.index - 100), m.index);
    const afterStart = m.index + m[0].length;
    const after = src.slice(afterStart, afterStart + 110);

    const hit = matchFirst(AFTER_RES, after);
    let speaker;
    let ctx = { context: null, year: null };
    if (hit) {
      speaker = hit.name;
      ctx = parseContext(after.slice(hit.end));
    } else {
      const pre = matchFirst(BEFORE_RES, before);
      if (!pre) continue; // no NAMED attribution -> never a card
      speaker = pre.name;
      ctx = parseContext(before.slice(before.lastIndexOf(speaker) + speaker.length));
    }
    found.push({ quote, speaker, context: ctx.context, year: ctx.year, keyPhrase: pickKeyPhrase(quote) });
  }
  return found;
}

/**
 * Chooses which scenes get a quote card: capped share, never adjacent, never
 * over scenes that already carry a data graphic.
 * @returns {{sceneIndex:number, quote:Object}[]} sceneIndex = position in `scenes`
 */
function planCitedQuotes(scenes, { maxShare = MAX_SHARE, minSpacing = MIN_SPACING } = {}) {
  const DATA_PRIMITIVES = ['stat_card', 'timeline_card', 'comparison_chart'];
  const cap = Math.max(1, Math.floor(scenes.length * maxShare));
  const picks = [];
  for (let i = 0; i < scenes.length && picks.length < cap; i++) {
    const s = scenes[i];
    if (DATA_PRIMITIVES.includes(s.visualContract?.visualPrimitive)) continue;
    if (picks.length && i - picks[picks.length - 1].sceneIndex < minSpacing) continue;
    const q = detectQuotes(s.text)[0];
    if (q) picks.push({ sceneIndex: i, quote: q });
  }
  return picks;
}

function paletteFor(scene) {
  return PALETTES[scene.presetId] || PALETTES.general;
}

function buildCitedQuoteAsset(scene, q) {
  return {
    type: 'primitive',
    primitive: 'cited_quote',
    componentData: {
      quote: q.quote,
      speaker: q.speaker,
      context: q.context,
      year: q.year,
      keyPhrase: q.keyPhrase,
      palette: paletteFor(scene),
    },
    source: 'cited_quote',
    citation: { speaker: q.speaker, context: q.context, year: q.year },
    localPath: null,
  };
}

module.exports = {
  MAX_QUOTE_CHARS,
  MAX_SHARE,
  detectQuotes,
  pickKeyPhrase,
  planCitedQuotes,
  buildCitedQuoteAsset,
};
