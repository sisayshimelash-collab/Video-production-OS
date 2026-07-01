'use strict';

/**
 * Narration Style Service
 *
 * Uses Gemini to classify the emotional tone of each scene, then maps
 * that tone onto edge-tts --rate and --pitch adjustments.
 *
 * ONE Gemini call per job — sends all scene texts, receives one tone label
 * per scene. Completely independent of the visual contract classification
 * already done by gemini.service.js (which handles visuals, not voice).
 *
 * Tone labels and their delivery intent:
 *
 *   neutral      → standard delivery, no adjustment
 *   reflective   → slower, lower pitch (introspective, philosophical)
 *   intense      → slightly faster, lower pitch (urgent, high-stakes)
 *   warm         → slightly slower, neutral pitch (empathetic, supportive)
 *   analytical   → matter-of-fact, slightly higher pitch (explaining facts/data)
 *   dramatic     → slowest, lowest pitch (peak emotional moment)
 *
 * Fallback: if Gemini is unavailable or fails, every scene gets "neutral"
 * which means rate = BASE_RATE (-5%) and pitch = +0Hz — still better than
 * the previous flat +0% rate.
 */

const BASE_RATE_PERCENT = -5; // baseline rate (all scenes start here)

// ─── Tone → delivery mapping ──────────────────────────────────────────────────

const TONE_STYLES = {
  neutral:    { rateDelta: 0,   pitchHz: 0   },
  reflective: { rateDelta: -5,  pitchHz: -2  },
  intense:    { rateDelta: +3,  pitchHz: -3  },
  warm:       { rateDelta: -3,  pitchHz: 0   },
  analytical: { rateDelta: +2,  pitchHz: +2  },
  dramatic:   { rateDelta: -8,  pitchHz: -4  },
};

const VALID_TONES = Object.keys(TONE_STYLES);

/**
 * Returns the edge-tts rate and pitch strings for a given tone label.
 *
 * @param {string} tone - One of the VALID_TONES
 * @returns {{ rate: string, pitch: string }}
 */
function styleFromTone(tone) {
  const style = TONE_STYLES[tone] || TONE_STYLES.neutral;
  const ratePercent = BASE_RATE_PERCENT + style.rateDelta;
  const rateStr  = ratePercent >= 0 ? `+${ratePercent}%` : `${ratePercent}%`;
  const pitchStr = style.pitchHz >= 0 ? `+${style.pitchHz}Hz` : `${style.pitchHz}Hz`;
  return { rate: rateStr, pitch: pitchStr };
}

// ─── Gemini tone classifier ───────────────────────────────────────────────────

/**
 * Builds the Gemini prompt for tone classification.
 * Sends all scene texts at once — one API call for the whole job.
 *
 * @param {Object[]} scenes - Array of scene objects with .text
 * @returns {string}
 */
function buildTonePrompt(scenes) {
  const sceneList = scenes
    .map((s, i) => `Scene ${i + 1}: "${s.text.slice(0, 200)}"`)
    .join('\n');

  return `You are a voice-over tone classifier for documentary narration.

For each scene below, assign ONE tone label that best describes how a narrator should deliver it.

TONE LABELS (pick exactly one per scene):
- neutral     → standard informational delivery
- reflective  → slow, introspective, philosophical — invites the listener to think
- intense     → urgent, high-stakes, building tension — something important is happening
- warm        → empathetic, supportive, direct personal address to the viewer
- analytical  → clear, matter-of-fact explanation of data, concepts, or mechanisms
- dramatic    → peak emotional moment, revelation, or turning point in the narrative

RULES:
- Return ONLY a JSON array of strings, one per scene, in order
- Array length must be exactly ${scenes.length}
- Each string must be one of: neutral, reflective, intense, warm, analytical, dramatic
- No explanation, no markdown, no code fences

SCENES:
${sceneList}

Your response (JSON array only):`;
}

/**
 * Calls Gemini to classify the tone of every scene in one API call.
 * Returns an array of tone strings aligned with the input scenes array.
 * Falls back to all-neutral on any error.
 *
 * @param {Object[]} scenes   - Array of scene objects
 * @param {string}   apiKey   - Gemini API key
 * @param {Object}   log      - Logger
 * @returns {Promise<string[]>} - Array of tone labels (same length as scenes)
 */
async function classifySceneTones(scenes, apiKey, log) {
  const fallback = scenes.map(() => 'neutral');

  if (!apiKey || apiKey.trim() === '') {
    log.info('No Gemini key — using neutral tone for all scenes');
    return fallback;
  }

  try {
    let GoogleGenAI;
    try {
      ({ GoogleGenAI } = require('@google/genai'));
    } catch {
      log.warn('@google/genai not available — using neutral tone for all scenes');
      return fallback;
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = buildTonePrompt(scenes);

    log.info({ sceneCount: scenes.length }, 'Classifying scene tones via Gemini');

    // Retry with backoff for rate limit errors (429) — tone classification runs
    // right after entity detection so quota may be briefly exhausted
    const MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];
    const DELAYS = [60000, 30000]; // wait 60s on first 429, 30s on second

    let response;
    let lastErr;

    outer: for (const model of MODELS) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const timeout = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Tone classification timed out')), 45000)
          );
          response = await Promise.race([
            ai.models.generateContent({ model, contents: prompt }),
            timeout,
          ]);
          break outer; // success
        } catch (err) {
          lastErr = err;
          const msg = err.message || '';
          const is429 = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
          if (is429 && attempt < 2) {
            const delay = DELAYS[attempt] || 30000;
            log.warn({ model, attempt, delayMs: delay }, `Tone classification 429 — waiting ${delay / 1000}s`);
            await new Promise(r => setTimeout(r, delay));
          } else {
            break; // try next model
          }
        }
      }
    }

    if (!response) throw lastErr || new Error('All models failed for tone classification');

    const raw = (response.text || '')
      .replace(/```(?:json)?\s*/gi, '')
      .replace(/```\s*/g, '')
      .trim();

    const start = raw.indexOf('[');
    const end   = raw.lastIndexOf(']');
    if (start === -1 || end === -1) throw new Error('No JSON array in response');

    const parsed = JSON.parse(raw.slice(start, end + 1));
    if (!Array.isArray(parsed)) throw new Error('Response was not an array');

    // Validate and sanitize — unknown labels fall back to neutral
    const tones = scenes.map((_, i) => {
      const t = String(parsed[i] || '').toLowerCase().trim();
      return VALID_TONES.includes(t) ? t : 'neutral';
    });

    // Log distribution for visibility
    const dist = tones.reduce((acc, t) => { acc[t] = (acc[t] || 0) + 1; return acc; }, {});
    log.info({ distribution: dist }, 'Scene tone classification complete');

    return tones;

  } catch (err) {
    log.warn({ err: err.message }, 'Tone classification failed — using neutral for all scenes');
    return fallback;
  }
}

// ─── Exports ──────────────────────────────────────────────────────────────────

module.exports = { classifySceneTones, styleFromTone, VALID_TONES };
