'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const config = require('../../config');
const logger = require('../../lib/logger');
const { TtsError } = require('../../lib/errors');
// Tone classification temporarily disabled due to edge-tts CLI arg parsing issues on Windows
// const { classifySceneTones, styleFromTone } = require('./narrationStyle.service');

/**
 * TTS Service — AUDIO-FIRST ARCHITECTURE
 *
 * Routes TTS requests to the configured provider.
 * All providers implement the same interface:
 *
 *   generateAudio(text, destPath, options) → Promise<TtsResult>
 *
 * CRITICAL: After audio generation, this service extracts the ACTUAL duration
 * using ffprobe. This actual duration becomes the source of truth for video rendering.
 *
 * To add a new TTS provider:
 *   1. Create providers/{name}.provider.js implementing generateAudio
 *   2. Add the name to the switch statement below
 *   3. Add it to VALID_TTS_PROVIDERS in config/index.js
 *   4. Set VPOS_TTS_PROVIDER={name} in .env
 */

/**
 * Extracts the precise duration of an audio file using ffprobe.
 * This is the source of truth for all video rendering.
 *
 * @param {string} audioPath - Path to audio file
 * @returns {Promise<number>} Duration in seconds (float)
 */
async function getAudioDuration(audioPath) {
  return new Promise((resolve, reject) => {
    const ffprobe = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      audioPath
    ]);

    let output = "";
    ffprobe.stdout.on("data", (data) => {
      output += data.toString();
    });

    ffprobe.on("close", (code) => {
      if (code !== 0) {
        reject(new TtsError(`ffprobe failed to read audio duration: ${audioPath}`));
      } else {
        const duration = parseFloat(output.trim());
        if (isNaN(duration) || duration <= 0) {
          reject(new TtsError(`Invalid audio duration from ffprobe: ${output}`));
        } else {
          resolve(duration);
        }
      }
    });

    ffprobe.on("error", (err) => {
      reject(new TtsError(`ffprobe spawn error: ${err.message}`));
    });
  });
}

function loadProvider() {
  const providerName = config.tts.provider;

  switch (providerName) {
    case 'mock':
      return require('./providers/mock.provider');
    case 'edge-tts':
      return require('./providers/edge-tts.provider');
    case 'elevenlabs':
      return require('./providers/elevenlabs.provider');
    case 'openai':
      return require('./providers/openai.provider');
    default:
      throw new TtsError(`Unknown TTS provider: "${providerName}"`);
  }
}

let _provider = null;
function getProvider() {
  if (!_provider) {
    _provider = loadProvider();
    logger.info({ provider: config.tts.provider }, 'TTS provider loaded');
  }
  return _provider;
}

/**
 * Generates audio for a single scene and extracts its ACTUAL duration.
 *
 * @param {Object}      scene       - Scene object with text and durationHint
 * @param {string}      jobId       - Job ID (for directory path)
 * @param {Object}      log         - Child logger with jobId context
 * @param {string|null} voiceModel  - edge-tts voice override (null = use config default)
 * @param {Object}      modeConfig  - Video mode configuration (optional)
 * @returns {Promise<TtsResult & {actualDuration: number}>}
 */
async function generateSceneAudio(scene, jobId, log, voiceModel = null, modeConfig = null) {
  const audioDir = path.join(config.storage.jobs, jobId, 'audio');
  fs.mkdirSync(audioDir, { recursive: true });

  const audioPath = path.join(audioDir, `scene_${scene.index}.mp3`);
  const sceneLog = log.child({ sceneIndex: scene.index, provider: config.tts.provider });

  sceneLog.info({ textLength: scene.text.length }, 'Generating audio');

  try {
    const provider = getProvider();
    const result = await provider.generateAudio(scene.text, audioPath, {
      durationHint: scene.durationHint,
      voiceModel,
      modeConfig, // Pass mode config to provider
    });

    const actualDuration = await getAudioDuration(audioPath);

    sceneLog.info(
      {
        estimatedDuration: result.durationSeconds,
        actualDuration,
        wordCount: result.timings.length,
        voiceModel: voiceModel || config.tts.edgeTts.voice,
        rate: config.tts.edgeTts.rate,
      },
      'Audio generated with actual duration extracted'
    );

    return { ...result, actualDuration };
  } catch (err) {
    if (err instanceof TtsError) throw err;
    throw new TtsError(`Audio generation failed for scene ${scene.index}: ${err.message}`);
  }
}

/**
 * Generates audio for all scenes (tone classification disabled).
 *
 * @param {Scene[]}     scenes       - Array of scene objects
 * @param {string}      jobId        - Job ID
 * @param {Object}      log          - Child logger
 * @param {Function}    onProgress   - Called after each scene completes
 * @param {string|null} voiceModel   - edge-tts voice override
 * @param {Object}      modeConfig   - Video mode configuration
 * @returns {Promise<Scene[]>}
 */
async function generateAllSceneAudio(scenes, jobId, log, onProgress, voiceModel = null, modeConfig = null) {
  const updatedScenes = [];

  // Log voice pacing settings from mode config
  if (modeConfig?.voice?.pacingMultiplier) {
    log.info(
      { 
        videoMode: modeConfig.id,
        pacingMultiplier: modeConfig.voice.pacingMultiplier 
      }, 
      'Using voice pacing from video mode configuration'
    );
  }

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];

    log.info(
      { sceneIndex: scene.index, total: scenes.length },
      `Generating audio for scene ${i + 1}/${scenes.length}`
    );

    // Pass modeConfig to generateSceneAudio
    const result = await generateSceneAudio(scene, jobId, log, voiceModel, modeConfig);

    updatedScenes.push({
      ...scene,
      audioPath:     result.audioPath,
      audioTimings:  result.timings,
      durationHint:  result.durationSeconds,
      actualDuration: result.actualDuration,
    });

    if (onProgress) {
      onProgress({
        stage: 'generating_voice',
        percent: Math.round(((i + 1) / scenes.length) * 100),
        message: `Audio generated for scene ${i + 1} of ${scenes.length}`,
      });
    }
  }

  return updatedScenes;
}

module.exports = {
  generateSceneAudio,
  generateAllSceneAudio,
};
