'use strict';

const fs = require('fs');
const { tokenize, extractSceneTerms, scoreCandidate, isUninformative, WEAK_THRESHOLD } = require('./relevance');

/**
 * Scene Director
 *
 *  1. buildTextCardAsset(scene)  – the GUARANTEED last resort: an animated title
 *     card with the scene's key phrase. Never a black screen, never unrelated stock.
 *  2. genericQueriesFor(scene)   – relaxed, scene-aware search queries, then
 *     style-preset themed ones, used when specific keywords find nothing.
 *  3. reviewScenes(scenes)       – final self-check: files exist, relevance,
 *     duplicates, fallback share. Repairs unusable assets with a text card.
 */

// ─── Palettes (accent colour per style preset) ─────────────────────────────────

const PALETTES = {
  general: { bg: '0x0b1220', bg2: '0x1b2740', accent: '0xf59e0b' },
  finance: { bg: '0x06130f', bg2: '0x10352a', accent: '0x34d399' },
  history: { bg: '0x14100a', bg2: '0x3a2d17', accent: '0xe0a63a' },
  science: { bg: '0x050d1c', bg2: '0x12315e', accent: '0x60a5fa' },
  tech: { bg: '0x090a1a', bg2: '0x23205a', accent: '0x22d3ee' },
  true_crime: { bg: '0x120707', bg2: '0x3b1111', accent: '0xef4444' },
  motivation: { bg: '0x120a04', bg2: '0x4a2108', accent: '0xfb923c' },
  health: { bg: '0x06140f', bg2: '0x14443a', accent: '0x2dd4bf' },
};

/** Generic, theme-appropriate searches per preset (used AFTER scene-specific relaxations). */
const PRESET_GENERICS = {
  general: ['abstract background', 'cinematic scene'],
  finance: ['stock market trading screen', 'city skyline business', 'money banknotes'],
  history: ['old map parchment', 'ancient ruins', 'historic architecture'],
  science: ['laboratory research', 'space nebula', 'microscope cells'],
  tech: ['circuit board technology', 'data center servers', 'futuristic digital interface'],
  true_crime: ['dark alley night', 'police tape', 'old case files documents'],
  motivation: ['sunrise mountain', 'runner training', 'city hustle'],
  health: ['healthy food fresh', 'yoga calm nature', 'doctor medical'],
};

function paletteFor(scene) {
  return PALETTES[scene.presetId] || PALETTES.general;
}

// ─── Text card ─────────────────────────────────────────────────────────────────

function firstSentence(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(.+?[.!?])(\s|$)/);
  const sent = m ? m[1] : s;
  if (sent.length <= max) return sent;
  const cut = sent.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 20 ? cut.lastIndexOf(' ') : cut.length)}…`;
}

function titleCase(s) {
  return s.replace(/\b([a-z])([a-z']*)/gi, (_, a, b) => a.toUpperCase() + b.toLowerCase());
}

// Words that describe the PICTURE we want ("abstract digital graphics"), not what the narration says.
// They belong in a stock search, never on screen.
const DESCRIPTOR = /^(abstract|background|backgrounds|concept|conceptual|stock|footage|cinematic|4k|hd|texture|generic|illustration|aesthetic|graphic|graphics|digital|symbol|symbols|icon|icons|glowing|futuristic|text|visual|visuals|imagery|animation|shot|nodes?)$/i;
const FILLER = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'on', 'at', 'for', 'from', 'with', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be', 'it', 'its', 'this', 'that', 'these', 'those', 'we', 'our', 'us', 'you', 'your', 'they', 'their', 'i', 'my', 'me', 'he', 'she', 'his', 'her', 'as', 'by', 'not', 'will', 'can', 'has', 'have', 'had', 'do', 'does', 'just', 'only', 'more', 'than', 'who', 'what', 'how', 'why', 'when', 'where', 'there', 'here', 'every', 'each', 'into', 'about']);
const stem = (w) => String(w).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(ing|ed|es|s)$/, '');
const plainWords = (t) => String(t || '').split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));

/**
 * True when every meaningful word of `phrase` is something the narration actually says and none of them is a
 * picture-description word. Only grounded phrases may become on-screen text.
 */
function isGrounded(phrase, text) {
  const words = plainWords(phrase).filter((w) => !FILLER.has(w.toLowerCase().replace(/[^a-z0-9]/g, '')));
  if (!words.length) return false;
  if (words.some((w) => DESCRIPTOR.test(w.replace(/[^a-z0-9]/gi, '')))) return false;
  const have = new Set(plainWords(text).map(stem));
  return words.every((w) => have.has(stem(w)));
}

/** A short headline taken from the narration itself: a capitalised name mid-sentence, else its key words. */
function narrationPhrase(scene) {
  const text = String(scene.text || '').replace(/\s+/g, ' ').trim();
  const tokens = text.split(' ');
  let best = [];
  let run = [];
  tokens.forEach((tk, i) => {
    const clean = tk.replace(/[^\p{L}\p{N}'-]/gu, '');
    const startsSentence = i === 0 || /[.!?]["')\]]?$/.test(tokens[i - 1]);
    if (/^[A-Z][a-z]/.test(clean) && !startsSentence && !FILLER.has(clean.toLowerCase())) run.push(clean);
    else { if (run.length > best.length) best = run; run = []; }
    if (/[,;:.!?]$/.test(tk)) { if (run.length > best.length) best = run; run = []; }
  });
  if (run.length > best.length) best = run;
  if (best.length >= 2) return best.slice(0, 4).join(' ');
  const pos = new Map(); plainWords(text).forEach((w, i) => { const k = stem(w); if (!pos.has(k)) pos.set(k, i); });
  const kws = (Array.isArray(scene.keywords) ? scene.keywords : [])
    .filter((k) => !FILLER.has(String(k).toLowerCase()) && !DESCRIPTOR.test(String(k)) && pos.has(stem(k)))
    .sort((a, b) => pos.get(stem(a)) - pos.get(stem(b)))
    .slice(0, 3);
  if (kws.length >= 2) return titleCase(kws.join(' '));
  return firstSentence(text, 48);
}

/** The short phrase that headlines a fallback card. Always words the narration actually uses. */
function keyPhrase(scene) {
  const contract = scene.visualContract || {};
  if (contract.entityName) return String(contract.entityName).trim().slice(0, 60);
  const kw = contract.assetFallback?.searchKeywords || scene.searchKeywords || scene.visualPrompt;
  if (kw) {
    const words = plainWords(kw).filter((w) => !DESCRIPTOR.test(w.replace(/[^a-z0-9]/gi, ''))).slice(0, 4);
    if (words.length >= 2 && isGrounded(words.join(' '), scene.text)) return titleCase(words.join(' '));
  }
  return narrationPhrase(scene);
}

function buildTextCardAsset(scene, reason = 'no_suitable_visual') {
  const headline = keyPhrase(scene);
  let subline = firstSentence(scene.text, 120);
  if (subline.toLowerCase().startsWith(headline.toLowerCase().replace(/…$/, ''))) subline = '';
  return {
    type: 'primitive',
    primitive: 'text_card',
    componentData: { headline, subline, palette: paletteFor(scene) },
    fallbackReason: reason,
    source: 'generated_card',
    localPath: null,
  };
}

// ─── Scene-aware generic queries ───────────────────────────────────────────────

/** Relaxed versions of what the scene is about, best first, de-duplicated. */
function genericQueriesFor(scene, { includeThemed = true } = {}) {
  const out = [];
  const push = (q) => {
    const t = String(q || '').trim().toLowerCase();
    if (t && !out.includes(t)) out.push(t);
  };
  const terms = extractSceneTerms(scene);
  const top = terms.map((t) => t.term);
  // Relaxations of THIS scene (entity/keywords first, because terms are weight-sorted)
  if (top.length >= 3) push(top.slice(0, 3).join(' '));
  if (top.length >= 2) push(top.slice(0, 2).join(' '));
  if (top.length >= 1) push(top[0]);
  if (includeThemed) {
    for (const q of PRESET_GENERICS[scene.presetId] || PRESET_GENERICS.general) push(q);
  }
  return out;
}

// ─── Final review ──────────────────────────────────────────────────────────────

function fileUsable(p) {
  try {
    return !!p && fs.existsSync(p) && fs.statSync(p).size > 0;
  } catch {
    return false;
  }
}

/**
 * @returns {{scenes: Object[], summary: Object}}
 *  scene.visualQA = { status, relevance, reason?, duplicateOfScene? }
 *  status: ok | weak | graphic | fallback_card | repaired | unscored
 */
function reviewScenes(scenes, log, deps = {}) {
  const usable = deps.fileUsable || fileUsable;
  const seen = []; // [{ key, sceneIndex }]
  const summary = {
    total: scenes.length, ok: 0, weak: 0, graphic: 0, fallbackCards: 0,
    repaired: 0, unscored: 0, duplicates: 0, weakScenes: [], fallbackScenes: [], repairedScenes: [],
  };

  const reviewed = scenes.map((scene) => {
    const assets = scene.assets || [];
    const primary = assets[0];
    const qa = { status: 'ok', relevance: null };
    let outAssets = assets;

    if (!primary) {
      outAssets = [buildTextCardAsset(scene, 'no_asset')];
      Object.assign(qa, { status: 'repaired', reason: 'scene had no asset' });
    } else if (primary.type === 'primitive') {
      if (primary.primitive === 'text_card') {
        qa.status = 'fallback_card';
        qa.reason = primary.fallbackReason || null;
      } else if (primary.primitive === 'black_screen') {
        outAssets = [buildTextCardAsset(scene, 'black_screen_replaced')];
        Object.assign(qa, { status: 'repaired', reason: 'black screen replaced by title card' });
      } else {
        qa.status = 'graphic';
      }
    } else if (!usable(primary.localPath)) {
      outAssets = [buildTextCardAsset(scene, 'asset_file_missing')];
      Object.assign(qa, { status: 'repaired', reason: 'downloaded file missing/empty' });
    } else if (isUninformative(primary, scene)) {
      qa.status = 'unscored';
    } else {
      const rel = scoreCandidate(primary, extractSceneTerms(scene));
      qa.relevance = Math.round(rel * 100) / 100;
      if (rel < WEAK_THRESHOLD) qa.status = 'weak';
    }

    // Duplicate detection (same stock item reused within the last 4 scenes)
    const key = primary && primary.provider && primary.providerId ? `${primary.provider}:${primary.providerId}` : null;
    if (key && !primary.visualContinuity?.reused) {
      const dup = seen.slice(-4).find((s) => s.key === key);
      if (dup) {
        qa.duplicateOfScene = dup.sceneIndex;
        summary.duplicates += 1;
      }
      seen.push({ key, sceneIndex: scene.index });
    }

    switch (qa.status) {
      case 'ok': summary.ok += 1; break;
      case 'weak': summary.weak += 1; summary.weakScenes.push(scene.index); break;
      case 'graphic': summary.graphic += 1; break;
      case 'fallback_card': summary.fallbackCards += 1; summary.fallbackScenes.push(scene.index); break;
      case 'repaired': summary.repaired += 1; summary.repairedScenes.push(scene.index); break;
      default: summary.unscored += 1;
    }
    return { ...scene, assets: outAssets, visualQA: qa };
  });

  const cardShare = summary.total ? (summary.fallbackCards + summary.repaired) / summary.total : 0;
  summary.fallbackShare = Math.round(cardShare * 100) / 100;
  if (log) {
    const level = cardShare > 0.4 || summary.weak / Math.max(1, summary.total) > 0.4 ? 'warn' : 'info';
    log[level](summary, 'Scene director review complete');
  }
  return { scenes: reviewed, summary };
}

module.exports = {
  PALETTES,
  PRESET_GENERICS,
  keyPhrase,
  isGrounded,
  narrationPhrase,
  firstSentence,
  paletteFor,
  buildTextCardAsset,
  genericQueriesFor,
  reviewScenes,
};
