'use strict';

/**
 * Offline visual relevance scoring.
 *
 * Every provider candidate carries a human-readable description in `alt`
 * (Pexels: photo alt / video URL slug, Pixabay: tags, Unsplash: alt_description,
 * Wikimedia: file title). We compare it with what the scene is about:
 *   - the AI search keywords (primary + fallback)  weight 1.0
 *   - detected entities (people/places/orgs)       weight 1.5
 *   - salient words from the narration             weight 0.5
 *
 * score = matched weight / total weight of the scene's top terms   (0..1)
 *
 * No network, no model call — cheap enough to run on every candidate.
 */

const STOPWORDS = new Set((
  'a an the and or but if then than that this these those with without into onto from over under about above ' +
  'after before again against between through during each other some such only own same very can will just ' +
  'should now are was were been being have has had having does did doing for not you your yours they them their ' +
  'its our ours his her hers him she who whom which what when where why how all any both few more most many much ' +
  'also been could would might must shall because while there here out off down up in on at by of to as is it ' +
  'we i me my so no nor too s t one two three four five new first last next every even still ever never often ' +
  'like make made makes get got says said say sees seen see look looks came come goes went going take took ' +
  'photo image video stock footage clip free hd 4k 1080p'
).split(' '));

const WEAK_THRESHOLD = 0.2;
const MAX_TERMS = 8;

function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/https?:\/\/[^\s/]+/g, ' ') // drop host, keep the slug words
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w))
    .map(stem);
}

/** Terms describing what the scene wants to show, with weights. */
function extractSceneTerms(scene) {
  const weights = new Map();
  const add = (words, w) => {
    for (const t of words) if (!weights.has(t) || weights.get(t) < w) weights.set(t, w);
  };
  const contract = scene.visualContract || {};
  add(tokenize(contract.assetFallback?.searchKeywords), 1.0);
  add(tokenize(contract.assetFallback?.searchKeywordsFallback), 0.8);
  add(tokenize(scene.searchKeywords), 1.0);
  add(tokenize(scene.visualPrompt), 0.8);
  const entities = [
    contract.entityName,
    ...((scene.entityDetection && scene.entityDetection.entities) || []).map((e) => e.name),
  ].filter(Boolean);
  for (const e of entities) add(tokenize(e), 1.5);
  add(tokenize(scene.text), 0.5);

  return [...weights.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_TERMS)
    .map(([term, weight]) => ({ term, weight }));
}

function candidateText(candidate) {
  return [candidate.alt, candidate.title, candidate.pageUrl, candidate.sourceUrl].filter(Boolean).join(' ');
}

/** @returns {number} 0..1 */
function scoreCandidate(candidate, terms) {
  if (!terms.length) return 0;
  const words = new Set(tokenize(candidateText(candidate)));
  if (words.size === 0) return 0;
  let matched = 0;
  let total = 0;
  for (const { term, weight } of terms) {
    total += weight;
    if (words.has(term)) matched += weight;
  }
  return total === 0 ? 0 : matched / total;
}

/** A provider that had no real description falls back to `alt: query` — that says nothing. */
function isUninformative(candidate, scene) {
  const alt = (candidate.alt || '').trim().toLowerCase();
  if (!alt) return true;
  const queries = [
    scene.visualContract?.assetFallback?.searchKeywords,
    scene.visualContract?.assetFallback?.searchKeywordsFallback,
    scene.visualPrompt,
    scene.searchKeywords,
  ].filter(Boolean).map((q) => String(q).trim().toLowerCase());
  return queries.includes(alt);
}

/**
 * Ranks candidates best-first. Scores are quantised to 0.1 so that provider
 * order (which encodes provider priority) still breaks near-ties.
 * Uninformative candidates get a neutral 0.5 so they are neither favoured nor punished.
 */
function rankCandidates(candidates, scene) {
  const terms = extractSceneTerms(scene);
  const scored = candidates.map((c, i) => {
    const raw = isUninformative(c, scene) ? 0.5 : scoreCandidate(c, terms);
    return { c, i, score: Math.round(raw * 10) / 10, raw };
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.map((s) => s.c);
}

function bestScore(candidates, scene) {
  const terms = extractSceneTerms(scene);
  let best = 0;
  for (const c of candidates) {
    if (isUninformative(c, scene)) { best = Math.max(best, 0.5); continue; }
    best = Math.max(best, scoreCandidate(c, terms));
  }
  return best;
}

module.exports = {
  WEAK_THRESHOLD,
  tokenize,
  extractSceneTerms,
  scoreCandidate,
  rankCandidates,
  bestScore,
  isUninformative,
};
