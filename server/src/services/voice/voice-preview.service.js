'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../../config');
const logger = require('../../lib/logger');

/**
 * Voice preview — generates a short sample of a voice ONCE and caches it on disk,
 * so previewing is instant afterwards and a paid/rate-limited provider (Fish Audio)
 * is called at most once per voice.
 */

const SAMPLE_TEXT = 'Hello! This is how the narration in your video will sound.';
const PREVIEW_DIR = () => path.join(config.storage.root, 'cache', 'voice-previews');
const inflight = new Map(); // cacheKey -> Promise<string>

function cachePath(provider, voiceId) {
  const key = crypto.createHash('sha1').update(`${provider}|${voiceId}|${SAMPLE_TEXT}`).digest('hex').slice(0, 20);
  return path.join(PREVIEW_DIR(), `${provider}-${key}.mp3`);
}

function loadProvider(provider) {
  if (provider === 'edge-tts') return require('../tts/providers/edge-tts.provider');
  if (provider === 'fish-audio') return require('../tts/providers/fish-audio.provider');
  throw new Error(`Unsupported provider: ${provider}`);
}

/**
 * @param {string} provider  'edge-tts' | 'fish-audio'
 * @param {string} voiceId
 * @param {Object} [deps]    { provider } injectable for tests
 * @returns {Promise<string>} absolute path to an mp3
 */
async function getVoicePreview(provider, voiceId, deps = {}) {
  const dest = cachePath(provider, voiceId);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;

  if (inflight.has(dest)) return inflight.get(dest);

  const job = (async () => {
    fs.mkdirSync(PREVIEW_DIR(), { recursive: true });
    const tmp = dest.replace(/\.mp3$/, `.${process.pid}.${Date.now()}.tmp.mp3`);
    try {
      const impl = deps.provider || loadProvider(provider);
      const result = await impl.generateAudio(SAMPLE_TEXT, tmp, { voiceModel: voiceId });
      const produced = (result && result.audioPath) || tmp;
      if (!fs.existsSync(produced) || fs.statSync(produced).size === 0) {
        throw new Error('Provider produced no audio');
      }
      fs.renameSync(produced, dest);
      logger.info({ provider, voiceId }, 'Voice preview generated');
      return dest;
    } finally {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore */ }
    }
  })();

  inflight.set(dest, job);
  try {
    return await job;
  } finally {
    inflight.delete(dest);
  }
}

module.exports = { getVoicePreview, cachePath, SAMPLE_TEXT };
