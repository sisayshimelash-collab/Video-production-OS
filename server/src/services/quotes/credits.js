'use strict';

/**
 * Source ledger + description-ready credits.
 *
 * Collects everything in a finished video that needs crediting:
 *   - quotations shown on cited-quote cards (speaker, context, year)
 *   - Wikimedia Commons images (author / licence / source URL) from jobManager.extractAssetAttribution
 *
 * `formatCredits()` returns plain text to paste into the YouTube description.
 */

const MAX_QUOTE_IN_CREDITS = 140;

function clip(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

function buildSourceLedger(scenes, assetAttribution = []) {
  const quotes = [];
  for (const scene of scenes || []) {
    for (const a of scene.assets || []) {
      if (a.primitive === 'cited_quote' && a.componentData) {
        const c = a.componentData;
        quotes.push({
          sceneIndex: scene.index,
          quote: c.quote,
          speaker: c.speaker,
          context: c.context || null,
          year: c.year || null,
        });
      }
    }
  }
  const images = (assetAttribution || []).map((x) => ({
    sceneIndex: x.sceneIndex,
    provider: x.assetProvider || 'wikimedia',
    author: x.author || null,
    license: x.licenseType || null,
    sourceUrl: x.sourceUrl || null,
    text: x.attributionText || null,
  }));
  return { quotes, images };
}

function formatCredits(ledger) {
  const lines = [];
  if (ledger.quotes.length) {
    lines.push('Quotations (excerpts shown for commentary):');
    for (const q of ledger.quotes) {
      const where = [q.context, q.year && !(q.context || '').includes(q.year) ? q.year : null].filter(Boolean).join(', ');
      lines.push(`• \u201C${clip(q.quote, MAX_QUOTE_IN_CREDITS)}\u201D \u2014 ${q.speaker}${where ? ` (${where})` : ''}`);
    }
  }
  const seen = new Set();
  const imgLines = [];
  for (const i of ledger.images) {
    const text = i.text || [i.author, i.provider === 'wikimedia' ? 'Wikimedia Commons' : i.provider, i.license && `(${i.license})`].filter(Boolean).join(' ');
    const line = `• ${text}${i.sourceUrl ? ` \u2014 ${i.sourceUrl}` : ''}`;
    if (text && !seen.has(line)) { seen.add(line); imgLines.push(line); }
  }
  if (imgLines.length) {
    if (lines.length) lines.push('');
    lines.push('Images:');
    lines.push(...imgLines);
  }
  return lines.join('\n');
}

function buildCredits(scenes, assetAttribution = []) {
  const ledger = buildSourceLedger(scenes, assetAttribution);
  return { ledger, text: formatCredits(ledger) };
}

module.exports = { buildSourceLedger, formatCredits, buildCredits };
