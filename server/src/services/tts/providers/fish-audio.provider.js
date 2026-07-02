'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const config = require('../../../config');
const { TtsError } = require('../../../lib/errors');

/**
 * Fish Audio TTS Provider
 *
 * Uses Fish Audio's API for high-quality neural TTS.
 * Requires: npm install fish-audio
 * API Key: Set FISH_API_KEY in .env
 * 
 * FREE MODEL: Uses s2.1-pro-free by default (no cost!)
 * Set FISH_MODEL=s2.1-pro-free in .env to use the free tier
 *
 * Produces:
 *   - An MP3 audio file at destPath
 *   - Duration calculated from audio file metadata
 *
 * Features:
 *   - High-quality neural voices
 *   - FREE tier available (s2.1-pro-free)
 *   - Custom voice models via reference_id
 *   - MP3 format output
 *   - Streaming audio chunks
 */

/**
 * Gets the duration of an MP3 file using ffprobe.
 * Falls back to word-count estimate if ffprobe fails.
 *
 * @param {string} audioPath - Path to MP3 file
 * @param {string} text - Original text (for fallback estimation)
 * @returns {Promise<number>} Duration in seconds
 */
async function getAudioDuration(audioPath, text) {
  return new Promise((resolve) => {
    const { spawn } = require('child_process');
    
    // Try to get actual duration using ffprobe
    const ffprobe = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      audioPath
    ], { windowsHide: true });

    let stdout = '';
    ffprobe.stdout.on('data', (data) => { stdout += data.toString(); });

    ffprobe.on('close', (code) => {
      if (code === 0 && stdout.trim()) {
        const duration = parseFloat(stdout.trim());
        if (!isNaN(duration) && duration > 0) {
          resolve(duration);
          return;
        }
      }
      
      // Fallback: estimate from word count (2.5 words per second)
      const wordCount = text.trim().split(/\s+/).length;
      const estimatedDuration = Math.max(3, wordCount / 2.5);
      resolve(estimatedDuration);
    });

    ffprobe.on('error', () => {
      // Fallback on error
      const wordCount = text.trim().split(/\s+/).length;
      const estimatedDuration = Math.max(3, wordCount / 2.5);
      resolve(estimatedDuration);
    });
  });
}

/**
 * Sleep helper for retry delays.
 * @param {number} ms
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Generates audio for the given text using Fish Audio API with retry logic.
 *
 * @param {string} text        - Narration text
 * @param {string} destPath    - Output audio file path (.mp3)
 * @param {Object} [options]
 * @param {string} [options.voiceModel]  - Fish Audio reference_id (voice model)
 * @param {Object} [options.modeConfig]  - Video mode configuration (not used by Fish Audio)
 * @returns {Promise<TtsResult>}
 */
async function generateAudio(text, destPath, options = {}) {
  const maxRetries  = 3;
  const retryDelays = [5000, 15000, 30000];

  // Get API key from config
  const apiKey = config.tts.fishAudio?.apiKey;
  if (!apiKey) {
    throw new TtsError(
      'Fish Audio API key not configured. Set FISH_API_KEY in .env'
    );
  }

  // Get model (for free tier)
  // Use s2.1-pro-free for FREE usage (no cost!)
  const model = config.tts.fishAudio?.model || 's2.1-pro-free';

  // Get voice model (reference_id) - optional
  // Free model DOES support reference_id for custom voices
  // Priority: options.voiceModel (from UI) > config voices > undefined
  const referenceId = options.voiceModel?.trim() || undefined;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      // Use REST API directly for full control over headers (including free model)
      const apiUrl = new URL('https://api.fish.audio/v1/tts');
      
      // Build request body - include reference_id if defined
      const requestBody = {
        text: text,
        format: 'mp3',
      };
      
      // Add reference_id if provided (both free and paid models support it)
      if (referenceId) {
        requestBody.reference_id = referenceId;
      }
      
      const postData = JSON.stringify(requestBody);

      const options = {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData),
          'model': model, // FREE model: s2.1-pro-free
        },
      };

      const audioBuffer = await new Promise((resolve, reject) => {
        const protocol = apiUrl.protocol === 'https:' ? https : http;
        
        const req = protocol.request(apiUrl, options, (res) => {
          if (res.statusCode !== 200) {
            let errorBody = '';
            res.on('data', (chunk) => { errorBody += chunk.toString(); });
            res.on('end', () => {
              reject(new Error(
                `Fish Audio API error: Status ${res.statusCode}\nBody: ${errorBody}`
              ));
            });
            return;
          }

          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => resolve(Buffer.concat(chunks)));
        });

        req.on('error', (err) => reject(err));
        req.write(postData);
        req.end();
      });

      // Ensure output path ends with .mp3
      const mp3Path = destPath.replace(/\.\w+$/, '.mp3');

      // Write to file
      fs.writeFileSync(mp3Path, audioBuffer);

      // Verify file was created
      if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size === 0) {
        throw new TtsError(
          `Fish Audio generated audio but file is empty at: ${mp3Path}`
        );
      }

      // Get actual duration from audio file
      const durationSeconds = await getAudioDuration(mp3Path, text);

      // Fish Audio doesn't provide word-level timings
      // Return empty array for timings
      return { 
        audioPath: mp3Path, 
        durationSeconds, 
        timings: [] 
      };

    } catch (error) {
      lastError = error;

      // Check if it's a network/API error that should be retried
      const isNetworkError =
        error.message?.includes('network') ||
        error.message?.includes('ECONNREFUSED') ||
        error.message?.includes('ECONNRESET') ||
        error.message?.includes('ETIMEDOUT') ||
        error.message?.includes('timeout') ||
        error.message?.includes('socket hang up') ||
        error.message?.includes('read ECONNRESET') ||
        error.code === 'ECONNREFUSED' ||
        error.code === 'ECONNRESET' ||
        error.code === 'ETIMEDOUT';

      // Don't retry on auth errors or if we're on the last attempt
      const isAuthError = 
        error.message?.includes('API key') ||
        error.message?.includes('unauthorized') ||
        error.message?.includes('401');

      if (isAuthError) {
        throw new TtsError(
          `Fish Audio authentication failed. Check FISH_API_KEY in .env. Error: ${error.message}`
        );
      }

      if (!isNetworkError || attempt === maxRetries) {
        throw new TtsError(
          `Fish Audio TTS failed: ${error.message}`
        );
      }

      const delay = retryDelays[attempt];
      console.warn(
        `[fish-audio] Network error on attempt ${attempt + 1}/${maxRetries + 1}. ` +
        `Retrying in ${delay / 1000}s... Error: ${error.message?.slice(0, 100)}`
      );
      await sleep(delay);
    }
  }

  throw lastError;
}

module.exports = { generateAudio };
