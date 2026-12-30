'use strict';

const { ParseError } = require('../../lib/errors');

/**
 * Parser Engine
 *
 * Converts a raw script string into a structured SceneManifest array.
 * Each scene represents one continuous visual + narration unit.
 *
 * --- Scene Detection Strategy ---
 *
 * The parser uses a multi-signal approach to split scenes:
 *
 * 1. Explicit markers: Lines matching [SCENE], ## Scene, --- etc.
 * 2. Double line breaks: Two or more consecutive blank lines
 * 3. Fallback chunking: If no natural breaks found, split by sentence
 *    groups of ~3 sentences each
 *
 * This means the parser works on raw prose scripts (no markers required)
 * while also supporting structured scripts with explicit scene markers.
 *
 * --- Output Contract ---
 *
 * @typedef {Object} Scene
 * @property {number} index          - Zero-based scene index
 * @property {string} text           - Narration text for this scene
 * @property {string} visualPrompt   - Search query for asset retrieval
 * @property {number} durationHint   - Estimated duration in seconds (word-count based)
 * @property {string[]} keywords     - Extracted keywords for asset search
 *
 * @typedef {Object} SceneManifest
 * @property {Scene[]} scenes
 * @property {number} totalDurationHint  - Sum of all scene duration hints
 * @property {string} title              - Inferred video title (first sentence)
 */

// Approximate narration speed: 150 words per minute → 0.4 seconds per word
const SECONDS_PER_WORD = 0.4;
const MIN_SCENE_DURATION = 3; // seconds
const MAX_SCENE_WORDS = 80;   // Scenes longer than this get split

/**
 * Common English stop words — excluded from keyword extraction.
 */
const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
  'should', 'may', 'might', 'it', 'its', 'this', 'that', 'these', 'those',
  'i', 'you', 'he', 'she', 'we', 'they', 'my', 'your', 'his', 'her',
  'our', 'their', 'not', 'no', 'so', 'if', 'as', 'up', 'out', 'about',
  'into', 'than', 'more', 'also', 'can', 'just', 'over', 'after', 'then',
]);

/**
 * Extracts meaningful keywords from text for use as asset search terms.
 * Returns the top N keywords by frequency, filtered through stop words.
 *
 * @param {string} text
 * @param {number} [maxKeywords=5]
 * @returns {string[]}
 */
function extractKeywords(text, maxKeywords = 5) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w));

  // Count frequency
  const freq = {};
  for (const word of words) {
    freq[word] = (freq[word] || 0) + 1;
  }

  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxKeywords)
    .map(([word]) => word);
}

/**
 * Builds a visual search prompt from scene text.
 * Combines the top keywords into a natural search phrase.
 *
 * @param {string} text
 * @param {string[]} keywords
 * @returns {string}
 */
function buildVisualPrompt(text, keywords) {
  if (keywords.length === 0) return text.slice(0, 50);
  return keywords.slice(0, 3).join(' ');
}

/**
 * Estimates the narration duration of a text block in seconds.
 *
 * @param {string} text
 * @returns {number}
 */
function estimateDuration(text) {
  const wordCount = text.trim().split(/\s+/).length;
  const estimated = wordCount * SECONDS_PER_WORD;
  return Math.max(MIN_SCENE_DURATION, Math.round(estimated));
}

/**
 * Splits a long text block into smaller chunks by sentence boundaries.
 * Used when a "scene" is too long for a single visual.
 *
 * @param {string} text
 * @param {number} maxWords
 * @returns {string[]}
 */
/** Sentences of a text; a "." inside a number (2.9), after an initial (J. R.) or an abbreviation is not an end. */
function sentencesOf(text) {
  const guarded = String(text).replace(/(\d)\.(?=\d)/g, '$1\u0001').replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|etc|Prof|No)\./g, '$1\u0001').replace(/\b([A-Z])\.(?=\s*[A-Z])/g, '$1\u0001');
  return (guarded.match(/[^.!?]+[.!?]+/g) || [guarded]).map((x) => x.replace(/\u0001/g, '.'));
}

function splitLongText(text, maxWords) {
  const sentences = sentencesOf(text);
  const chunks = [];
  let current = '';

  for (const sentence of sentences) {
    const combined = current ? `${current} ${sentence}` : sentence;
    const wordCount = combined.trim().split(/\s+/).length;

    if (wordCount > maxWords && current) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = combined;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks.length > 0 ? chunks : [text];
}

/**
 * Detects explicit scene markers in a script.
 * Supports common conventions: [SCENE X], ## Scene, ---
 *
 * @param {string} script
 * @returns {boolean}
 */
function hasExplicitMarkers(script) {
  return /(\[SCENE|\[scene|##\s*scene|##\s*Scene|^---$)/im.test(script);
}

/**
 * Splits a script with explicit scene markers.
 *
 * @param {string} script
 * @returns {string[]}
 */
function splitByMarkers(script) {
  return script
    .split(/\[SCENE[^\]]*\]|##\s*[Ss]cene\s*\d*|^---$/im)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Splits a script by double line breaks (paragraph-style).
 *
 * @param {string} script
 * @returns {string[]}
 */
function splitByParagraphs(script) {
  return script
    .split(/\n{2,}/)
    .map((s) => s.trim().replace(/\n/g, ' '))
    .filter((s) => s.length > 10);
}

/**
 * Splits a prose script into sentence groups as a fallback.
 * Groups every N sentences together as one scene.
 *
 * @param {string} script
 * @param {number} [sentencesPerScene=3]
 * @returns {string[]}
 */
function splitBySentenceGroups(script, sentencesPerScene = 3) {
  const sentences = sentencesOf(script);
  const chunks = [];

  for (let i = 0; i < sentences.length; i += sentencesPerScene) {
    const group = sentences
      .slice(i, i + sentencesPerScene)
      .join(' ')
      .trim();
    if (group.length > 0) {
      chunks.push(group);
    }
  }

  return chunks.length > 0 ? chunks : [script];
}

/** Bold / italic / code / blockquote marks are formatting, not narration. */
function stripMarkdownMarks(text) {
  return String(text).replace(/(\*\*|__|`)/g, '').replace(/(^|\s)[*_](?=\S)|(?<=\S)[*_](?=\s|$|[.,!?;:])/g, '$1').replace(/^\s{0,3}>\s?/gm, '');
}

const SHORT_BLOCK_WORDS = 6; // a paragraph this short is a beat, not a scene: ~2s of narration cannot carry its own visual
const LIST_OPENER_RE = /^\s*(?:number\s+\w+|#\s?\d+|\d{1,2}[.):]\s|(?:first|second|third|fourth|fifth|next|finally|lastly)\b)/i;

/**
 * Folds very short paragraphs into the paragraph before them ("And the most exciting part?" + "We are only
 * getting started.") so the video does not flash a new visual every 1.5 seconds. List openers stay separate.
 */
function mergeShortBlocks(blocks) {
  const wc = (t) => t.trim().split(/\s+/).length;
  const isShort = (t) => wc(t) < SHORT_BLOCK_WORDS && !LIST_OPENER_RE.test(t);
  const out = []; // { text, merged }
  blocks.forEach((block, i) => {
    const prev = out[out.length - 1];
    if (isShort(block) && prev && !prev.merged && wc(prev.text) + wc(block) <= MAX_SCENE_WORDS) {
      // two short beats pair up with each other; a lone short beat joins the paragraph before it
      const pairsWithNext = !isShort(prev.text) && blocks[i + 1] !== undefined && isShort(blocks[i + 1]);
      if (!pairsWithNext) { prev.text = `${prev.text.trim()} ${block.trim()}`; prev.merged = true; return; }
    }
    out.push({ text: block, merged: false });
  });
  return out.map((x) => x.text);
}

/**
 * Converts a raw text block array into Scene objects.
 * Handles long blocks by splitting them further.
 *
 * @param {string[]} textBlocks
 * @returns {Scene[]}
 */
function buildScenes(textBlocks) {
  const scenes = [];
  let index = 0;

  for (const block of textBlocks) {
    const wordCount = block.trim().split(/\s+/).length;

    // Split long blocks so visuals can change mid-narration
    const chunks =
      wordCount > MAX_SCENE_WORDS ? splitLongText(block, MAX_SCENE_WORDS) : [block];

    for (const chunk of chunks) {
      const cleanText = chunk.trim();
      if (!cleanText) continue;

      const keywords = extractKeywords(cleanText);
      const visualPrompt = buildVisualPrompt(cleanText, keywords);
      const durationHint = estimateDuration(cleanText);

      scenes.push({
        index,
        text: cleanText,
        visualPrompt,
        durationHint,
        keywords,
        // These will be populated by downstream services:
        assets: [],
        audioPath: null,
        audioTimings: [],
      });

      index++;
    }
  }

  return scenes;
}

/**
 * Infers a video title from the first sentence of the script.
 *
 * @param {string} script
 * @returns {string}
 */
function inferTitle(script) {
  const firstSentence = script.match(/^[^.!?\n]+[.!?]?/);
  if (!firstSentence) return 'Untitled Video';
  return firstSentence[0].trim().replace(/[.!?]$/, '').slice(0, 80);
}

/**
 * Main parse function.
 * Takes a raw script string and returns a structured SceneManifest.
 *
 * @param {string} script
 * @returns {SceneManifest}
 * @throws {ParseError} If the script is empty or cannot be parsed
 */
function parseScript(script) {
  if (!script || typeof script !== 'string') {
    throw new ParseError('Script must be a non-empty string');
  }

  let trimmed = script.trim();
  if (trimmed.length < 10) {
    throw new ParseError('Script is too short to parse (minimum 10 characters)');
  }

  // A markdown heading on the first line ("# My Title") is the video's TITLE, not narration: it must not
  // become a spoken, captioned scene. Other markdown marks are formatting, not words.
  let headingTitle = null;
  const heading = trimmed.match(/^\s{0,3}#{1,6}[ \t]+([^\n]+)\n+/);
  if (heading && trimmed.slice(heading[0].length).trim().length >= 10) {
    headingTitle = heading[1].replace(/[*_`]+/g, '').trim();
    trimmed = trimmed.slice(heading[0].length).trim();
  }
  trimmed = stripMarkdownMarks(trimmed);

  // Detect split strategy
  let rawBlocks;
  if (hasExplicitMarkers(trimmed)) {
    rawBlocks = splitByMarkers(trimmed);
  } else {
    const paragraphs = splitByParagraphs(trimmed);
    rawBlocks = paragraphs.length >= 2 ? paragraphs : splitBySentenceGroups(trimmed);
  }

  if (rawBlocks.length === 0) {
    throw new ParseError('Could not extract any scenes from the provided script');
  }

  const scenes = buildScenes(mergeShortBlocks(rawBlocks));

  if (scenes.length === 0) {
    throw new ParseError('Script produced no valid scenes after parsing');
  }

  const totalDurationHint = scenes.reduce((sum, s) => sum + s.durationHint, 0);
  const title = headingTitle ? headingTitle.slice(0, 80) : inferTitle(trimmed);

  return {
    title,
    scenes,
    totalDurationHint,
  };
}

module.exports = {
  parseScript,
  // Exported for testing:
  extractKeywords,
  estimateDuration,
  splitLongText,
  inferTitle,
  mergeShortBlocks,
  stripMarkdownMarks,
};
