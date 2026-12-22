'use strict';

/**
 * Passage matcher - finds the sentence of an article that says what the narration says.
 * Pure functions, no I/O.
 *
 * Narration is a paraphrase, so we compare content words (stemmed) and numbers:
 *   score = share of the narration's content words found in the sentence
 *           + bonus when numbers/years from the narration appear in it
 *           - penalty when the narration has numbers but the sentence has none of them
 * A match must clear a threshold; below it we return null and the scene simply gets no source shot
 * (we never show an article that does not actually back the claim).
 */

const { tokenize } = require('../director/relevance');

const MIN_SENTENCE = 40;
const MAX_SENTENCE = 380;
const MIN_MATCHED_WORDS = 3;
const DEFAULT_THRESHOLD = 0.45;

const ABBREV = /\b(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|No|Inc|Ltd|Co|Mt|Gen|Col|Sen|Rep|Gov|Capt|Lt|U\.S|U\.K|e\.g|i\.e|etc|ca|c)\./g;

/** Plain-text article -> clean sentences (headings, refs and tiny fragments removed). */
function splitSentences(articleText) {
  const out = [];
  const paragraphs = String(articleText || '').split(/\n+/);
  for (let para of paragraphs) {
    para = para.trim();
    if (!para || /^=+.*=+$/.test(para)) continue; // == Heading ==
    para = para.replace(/\[\d+\]|\[[a-z]\]|\[citation needed\]/gi, '').replace(/\s+/g, ' ');
    const guarded = para
      .replace(ABBREV, (m) => m.replace(/\./g, '\u0001'))
      .replace(/\b([A-Z])\.(?=\s+[A-Z])/g, '$1\u0001'); // initials: John F. Kennedy
    const parts = guarded.split(/(?<=[.!?])["')\]]*\s+(?=["'(\[]?[A-Z0-9])/);
    for (const p of parts) {
      const s = p.replace(/\u0001/g, '.').trim();
      if (s.length >= MIN_SENTENCE && s.length <= MAX_SENTENCE) out.push(s);
    }
  }
  return out;
}

function numbersIn(text) {
  const nums = String(text || '').toLowerCase().replace(/,(?=\d{3}\b)/g, '').match(/\b\d+(?:\.\d+)?\b/g) || [];
  return new Set(nums);
}

function scoreSentence(narrationTerms, narrationNumbers, sentence) {
  if (!narrationTerms.size) return { score: 0, matched: [] };
  const sTerms = new Set(tokenize(sentence));
  const matched = [...narrationTerms].filter((t) => sTerms.has(t));
  let score = matched.length / narrationTerms.size;
  if (narrationNumbers.size) {
    const sNums = numbersIn(sentence);
    const hit = [...narrationNumbers].filter((n) => sNums.has(n)).length;
    if (hit) score += Math.min(0.3, 0.15 * hit);
    else score -= 0.1;
  }
  return { score, matched };
}

/**
 * @param {string} narration  text spoken over the shot
 * @param {string} articleText  plain text of the article
 * @param {{threshold?:number}} opts
 * @returns {{sentence:string, score:number, matched:string[]}|null}
 */
function findBestPassage(narration, articleText, { threshold = DEFAULT_THRESHOLD } = {}) {
  const terms = new Set(tokenize(narration));
  const numbers = numbersIn(narration);
  if (terms.size < 3) return null;
  let best = null;
  for (const sentence of splitSentences(articleText)) {
    const { score, matched } = scoreSentence(terms, numbers, sentence);
    if (matched.length < MIN_MATCHED_WORDS) continue;
    if (!best || score > best.score) best = { sentence, score: Math.round(score * 1000) / 1000, matched };
  }
  return best && best.score >= threshold ? best : null;
}

module.exports = { findBestPassage, splitSentences, scoreSentence, numbersIn, DEFAULT_THRESHOLD };
