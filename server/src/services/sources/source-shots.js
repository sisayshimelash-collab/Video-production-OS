'use strict';

/**
 * Source shots - "show the source" moments.
 *
 * For a capped share of scenes that state a checkable fact about a named subject, find the Wikipedia
 * article (or, failing that, a public web article found through Google / DuckDuckGo) that actually says it, locate the exact sentence, and film it (zoom + highlighter, see
 * source-recorder.js). The recording REPLACES the picture of that scene (or of the one shot whose narration
 * matches best) and carries a CC BY-SA credit that also goes into the description credits.
 *
 * Rules that keep it honest and varied:
 *   - only when the article's own sentence matches the narration (passage-matcher threshold)
 *   - at most `share` of the scenes (and `max` overall), never in neighbouring scenes
 *   - never replaces generated cards (stat / quote / title) or AI/custom visuals
 *   - any failure (no network, no Chrome, no match) just leaves the scene as it was
 *
 * All I/O is injected: wiki (search/getArticle), record(opts), so it is unit-testable.
 */

const path = require('path');
const { findBestPassage } = require('./passage-matcher');
const { tokenize } = require('../director/relevance');

const MIN_WORDS = 8;
const CLIP_MARGIN = 0.5; // recorded clip is a bit longer than the shot so the renderer never has to loop it

const NAME_STOP = new Set(['The', 'This', 'That', 'These', 'Those', 'When', 'While', 'After', 'Before', 'But', 'And', 'Then', 'Now', 'Today', 'Yet', 'Still', 'In', 'It', 'He', 'She', 'They', 'We', 'You', 'There', 'Here', 'What', 'Why', 'How', 'Who', 'If', 'As', 'At', 'On', 'By', 'For', 'With', 'From', 'His', 'Her', 'Their', 'Its', 'One', 'Some', 'Many', 'Most', 'Every', 'Each', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);

function wordCount(t) { return String(t || '').trim().split(/\s+/).filter(Boolean).length; }

/** Proper-noun phrases in the narration ("Neil Armstrong", "Apollo 11"). */
function namedPhrases(text) {
  const out = [];
  const re = /\b([A-Z][\p{L}'’-]+(?:\s+(?:of|the|de|von|van)\s+)?(?:\s*[A-Z0-9][\p{L}0-9'’-]*)*)/gu;
  let m;
  const t = String(text || '');
  while ((m = re.exec(t))) {
    let phrase = m[1].trim();
    const words = phrase.split(/\s+/);
    while (words.length && NAME_STOP.has(words[0])) words.shift();
    phrase = words.join(' ');
    // a lone capitalised word that merely OPENS a sentence ("Imagine", "Questions") is not a name, nor is "AI-powered"
    const atSentenceStart = m.index === 0 || /[.!?]["')\]]?\s+$/.test(t.slice(0, m.index));
    if (words.length === 1 && (atSentenceStart || /^[A-Z]{2,}-/.test(phrase))) continue;
    if (phrase.length > 2 && !NAME_STOP.has(phrase) && !out.includes(phrase)) out.push(phrase);
  }
  return out;
}

function sceneNames(scene) {
  const names = [];
  const contract = scene.visualContract || {};
  if (contract.entityName) names.push(contract.entityName);
  for (const e of (scene.entityDetection && scene.entityDetection.entities) || []) if (e && e.name) names.push(e.name);
  for (const p of namedPhrases(scene.text)) names.push(p);
  const seen = new Set();
  return names.filter((n) => { const k = String(n).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

function factualScore(scene) {
  const names = sceneNames(scene);
  const nums = (String(scene.text || '').match(/\b\d[\d,.]*\b/g) || []).length;
  return Math.min(names.length, 4) * 2 + Math.min(nums, 3);
}

function eligible(scene) {
  const a = scene.assets && scene.assets[0];
  if (!a || a.type === 'primitive' || !a.localPath) return false;
  if (a.source === 'ai_generated' || a.source === 'custom_upload' || a.source === 'user_swap') return false;
  return wordCount(scene.text) >= MIN_WORDS;
}

/** Highest-priority scenes first, never two neighbours, within the cap. */
function pickCandidates(scenes, { share, max }) {
  const cap = Math.min(max, Math.floor(scenes.length * share + 0.5));
  if (cap <= 0) return { cap, order: [] };
  const ranked = scenes
    .map((s, i) => ({ i, score: eligible(s) ? factualScore(s) : -1 }))
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score || a.i - b.i);
  return { cap, order: ranked.map((x) => x.i) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A search query for the open web: the names plus the longest distinctive words of the narration. */
function webQuery(scene) {
  const names = sceneNames(scene).slice(0, 2).join(' ');
  const words = [...new Set(String(scene.text || '').split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}'-]/gu, '')).filter((w) => w.length > 5 && tokenize(w).length))]
    .sort((x, y) => y.length - x.length).slice(0, 4);
  return `${names} ${words.join(' ')}`.trim();
}

function targetsOf(scene) {
  return Array.isArray(scene.shots) && scene.shots.length > 1
    ? scene.shots.map((sh, k) => ({ shot: k, text: sh.text || '', duration: sh.duration }))
    : [{ shot: null, text: scene.text, duration: scene.actualDuration }];
}

function bestOver(targets, article, threshold, current) {
  let best = current;
  for (const t of targets) {
    if (wordCount(t.text) < 5) continue;
    const m = findBestPassage(t.text, article.text, { threshold });
    if (m && (!best || m.score > best.match.score)) best = { match: m, article, target: t };
  }
  return best;
}

async function findPassageForScene(scene, ctx) {
  const queries = sceneNames(scene).slice(0, 3);
  const targets = targetsOf(scene);
  let best = null;
  const tried = new Set();
  for (const q of queries) {
    const hits = await ctx.wiki.search(q, 2);
    for (const h of hits) {
      if (tried.has(h.title)) continue;
      tried.add(h.title);
      const article = await ctx.wiki.getArticle(h.title);
      if (!article) continue;
      best = bestOver(targets, { ...article, kind: 'wikipedia' }, ctx.threshold, best);
    }
    if (best && best.match.score >= 0.7) break; // clearly good, stop searching
    if (tried.size >= 4) break;
  }
  if (best || !ctx.web) return best;

  // nothing on Wikipedia backs it: try the open web (Google, then DuckDuckGo)
  if (ctx.state.webSearches > 0 && ctx.webDelayMs) await sleep(ctx.webDelayMs);
  ctx.state.webSearches += 1;
  const q = webQuery(scene);
  if (!q) return null;
  const hits = await ctx.web.search(q);
  for (const h of hits.slice(0, 3)) {
    const article = await ctx.web.getArticle(h.url);
    if (!article) continue;
    best = bestOver(targets, { ...article, kind: 'web' }, ctx.webThreshold ?? 0.55, best);
    if (best && best.match.score >= 0.7) break;
  }
  return best;
}

async function addSourceShots(scenes, ctx) {
  const log = ctx.log;
  const summary = { cap: 0, tried: 0, recorded: 0, scenes: [] };
  const { cap, order } = pickCandidates(scenes, { share: ctx.share ?? 0.12, max: ctx.max ?? 8 });
  summary.cap = cap;
  const out = scenes.map((s) => ({ ...s }));
  if (!cap || !order.length) return { scenes: out, summary };

  const taken = new Set();
  ctx.state = { webSearches: 0 };
  let attempts = 0;
  for (const i of order) {
    if (summary.recorded >= cap || attempts >= cap * 3) break;
    if (taken.has(i - 1) || taken.has(i + 1)) continue; // never neighbours
    attempts += 1;
    summary.tried += 1;
    const scene = out[i];
    try {
      const found = await findPassageForScene(scene, ctx);
      if (!found) continue;
      const { match, article, target } = found;
      const outPath = path.join(ctx.outDir, `scene_${scene.index}_src.mp4`);
      const isWeb = article.kind === 'web';
      const rec = await ctx.record({
        url: article.url, sentence: match.sentence, title: article.title,
        duration: (target.duration || scene.actualDuration) + CLIP_MARGIN, outPath,
        ...(isWeb ? { web: true, sub: article.host } : {}),
      });
      const asset = isWeb
        ? {
          type: 'video', provider: 'web', providerId: `web:${article.host}`, source: 'web_source',
          localPath: rec.path, duration: rec.duration, alt: article.title,
          title: article.title, sourceUrl: article.url, host: article.host, passage: match.sentence, matchScore: match.score,
        }
        : {
          type: 'video', provider: 'wikipedia', providerId: `wp:${article.pageid}`, source: 'wikipedia_source',
          localPath: rec.path, duration: rec.duration, alt: article.title,
          title: article.title, sourceUrl: article.url, passage: match.sentence, matchScore: match.score,
          license: 'CC BY-SA 4.0',
        };
      if (target.shot == null) {
        scene.assets = [asset];
      } else {
        scene.shots = scene.shots.map((sh, k) => (k === target.shot ? { ...sh, assets: [asset] } : sh));
        if (target.shot === 0) scene.assets = [asset];
      }
      scene.sourceShot = { shot: target.shot, title: article.title, url: article.url, score: match.score, kind: article.kind || 'wikipedia' };
      taken.add(i);
      summary.recorded += 1;
      summary.scenes.push({ scene: scene.index, shot: target.shot, title: article.title, score: match.score, kind: article.kind || 'wikipedia' });
      if (isWeb) summary.web = (summary.web || 0) + 1;
    } catch (err) {
      if (err && err.code === 'NO_BROWSER') { log.warn('No Chrome found - source shots skipped'); break; }
      log.warn({ sceneIndex: scene.index, err: err && err.message }, 'Source shot failed - scene keeps its visual');
    }
  }
  log.info({ cap, tried: summary.tried, recorded: summary.recorded }, 'Source shots done');
  return { scenes: out, summary };
}

module.exports = { addSourceShots, webQuery, pickCandidates, sceneNames, namedPhrases, factualScore, eligible };
