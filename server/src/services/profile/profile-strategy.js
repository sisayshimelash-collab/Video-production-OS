'use strict';

const { keyPhrase, isGrounded, firstSentence, paletteFor } = require('../director/scene-director');

/**
 * Turns a script profile into decisions:
 *   - guidance text for the visual-keyword AI (form-specific + per-scene subjects)
 *   - brief tweaks (caption style, pace, tone, audience)
 *   - which scenes should be a typeset STAT card or CONCEPT card instead of a stock search
 *
 * Cards are capped and never adjacent, so a video stays varied.
 */

const FORM_GUIDANCE = {
  story: 'This is a narrative. Illustrate the story literally and in order: the people, places and objects being described, in a consistent era and look. Avoid generic stock that could belong to any story.',
  list: 'This is a list video. Give every item its own distinct, specific subject so no two consecutive scenes look alike. Show the item being discussed, not the list itself.',
  how_to: 'This is a how-to. Show the actual action, tool or ingredient being described, close up and clear. Prefer footage of hands, process and results over mood shots.',
  news: 'This is a news-style recap. Prefer real photographs of the named people, places and events. Use neutral, factual imagery and avoid dramatic stock.',
  explainer: 'This is an explainer. Use clear, literal visuals of the thing being explained; use diagrams or simple objects for abstract mechanisms.',
  opinion: 'This is an opinion piece. Use clean, supportive visuals of the subject discussed; avoid imagery that contradicts the speaker or editorialises.',
  motivational: 'This is motivational. Use cinematic, human, aspirational imagery (effort, journeys, sunrise, perseverance). Avoid text-heavy images.',
};

const INTENT_HINT = {
  person: 'a real photo of this person',
  place: 'a real photo of this place',
  event: 'archival or news imagery of this event',
  object: 'a clear shot of this object',
  action: 'footage of this action being done',
  concept: 'a simple symbolic visual (not text)',
  emotion: 'mood footage matching the feeling (no faces needed)',
  data: 'a graphic or relevant context image',
  quote: 'a portrait or neutral background',
};

const MAX_GUIDANCE_CHARS = 1500;
const MAX_SCENE_LINES = 40;

/** Guidance appended to the visual-keyword prompt. Never throws; '' without a profile. */
function buildGuidance(profile) {
  if (!profile) return '';
  const parts = [FORM_GUIDANCE[profile.form] || ''];
  if (profile.tone) parts.push(`Tone: ${profile.tone}.`);
  const lines = [];
  for (const s of profile.scenes || []) {
    if (lines.length >= MAX_SCENE_LINES) break;
    if (s.confidence != null && s.confidence < 0.5) continue; // only pass on confident calls
    if (!s.subject && (s.intent === 'object' || s.intent === 'concept')) continue;
    lines.push(`Scene ${Number(s.index) + 1} (${s.intent}${s.subject ? `: ${s.subject}` : ''}) - ${INTENT_HINT[s.intent] || ''}`);
  }
  if (lines.length) parts.push(`Per-scene visual intent:\n${lines.join('\n')}`);
  return parts.filter(Boolean).join('\n').slice(0, MAX_GUIDANCE_CHARS);
}

/** Merges profile decisions into the creative brief without discarding it. */
function applyProfileToBrief(brief, profile) {
  if (!brief || !profile) return brief;
  return {
    ...brief,
    captionStyle: profile.captionStyle || brief.captionStyle,
    pace: profile.pace || brief.pace,
    tone: brief.tone || profile.tone,
    audience: brief.audience || profile.audience,
    contentForm: profile.form,
  };
}

// ─── Intent cards ──────────────────────────────────────────────────────────────

/** The most prominent number in a sentence, formatted for a big headline. */
function extractStatToken(text) {
  const t = String(text || '');
  let m = t.match(/[$€£]\s?\d[\d,.]*(?:\s?(?:million|billion|trillion|thousand|k|m|bn))?\b/i);
  if (m) return m[0].replace(/\s+/g, ' ').trim();
  m = t.match(/\d[\d,.]*\s?(?:%|percent|per cent)/i);
  if (m) return m[0].replace(/\s*(?:percent|per cent)/i, '%').replace(/\s+%/, '%').trim();
  m = t.match(/\d[\d,.]*\s?(?:million|billion|trillion|thousand)\b/i);
  if (m) return m[0].replace(/\s+/g, ' ').trim();
  return null;
}

function isGraphicAlready(scene) {
  const p = scene.visualContract && scene.visualContract.visualPrimitive;
  return !!p && p !== 'stock' && p !== 'image_pan';
}

/**
 * Chooses scenes that become typeset cards.
 * data  -> STAT card (big number)         concept/emotion -> CONCEPT card (key phrase)
 * @returns {{sceneIndex:number, kind:'stat'|'concept', headline:string}[]}
 */
function planIntentCards(scenes, { maxShare = 0.2, minSpacing = 2, skip = new Set() } = {}) {
  const list = Array.isArray(scenes) ? scenes : [];
  if (list.length < 4) return [];
  const cap = Math.max(1, Math.floor(list.length * maxShare));

  const candidates = [];
  list.forEach((scene, i) => {
    if (skip.has(i) || isGraphicAlready(scene) || !scene.intent) return;
    const conf = scene.intentConfidence == null ? 0.5 : scene.intentConfidence;
    if (conf < 0.5) return;
    if (scene.intent === 'data') {
      const token = extractStatToken(scene.text);
      if (token) candidates.push({ sceneIndex: i, kind: 'stat', headline: token, rank: 2 + conf });
    } else if ((scene.intent === 'concept' || scene.intent === 'emotion') && i > 0) {
      // only when nothing real was found to show (no detected entity)
      const hasEntity = scene.entityDetection && scene.entityDetection.entities && scene.entityDetection.entities.length;
      if (hasEntity) return;
      // the model's "subject" is only trusted when it is made of the narration's own words (it can be a picture description)
      const headline = scene.intentSubject && isGrounded(scene.intentSubject, scene.text) ? scene.intentSubject : keyPhrase(scene);
      if (headline) candidates.push({ sceneIndex: i, kind: 'concept', headline, rank: conf });
    }
  });

  candidates.sort((a, b) => b.rank - a.rank || a.sceneIndex - b.sceneIndex);
  const chosen = [];
  for (const c of candidates) {
    if (chosen.length >= cap) break;
    if (chosen.some((x) => Math.abs(x.sceneIndex - c.sceneIndex) < minSpacing)) continue;
    chosen.push(c);
  }
  return chosen.sort((a, b) => a.sceneIndex - b.sceneIndex).map(({ sceneIndex, kind, headline }) => ({ sceneIndex, kind, headline }));
}

function buildIntentCardAsset(scene, plan) {
  let subline = firstSentence(scene.text, 120);
  if (subline.toLowerCase().startsWith(String(plan.headline).toLowerCase().replace(/…$/, ''))) subline = '';
  return {
    type: 'primitive',
    primitive: 'text_card',
    componentData: { headline: String(plan.headline).slice(0, 60), subline, palette: paletteFor(scene) },
    fallbackReason: plan.kind === 'stat' ? 'intent_stat' : 'intent_concept',
    source: 'intent_card',
    localPath: null,
  };
}

module.exports = { FORM_GUIDANCE, buildGuidance, applyProfileToBrief, extractStatToken, planIntentCards, buildIntentCardAsset };
