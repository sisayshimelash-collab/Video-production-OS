'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const config = require('../../config');
const logger = require('../../lib/logger');
const { TtsError } = require('../../lib/errors');
const { buildSceneWords } = require('./word-timing');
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

/**
 * Loads a TTS provider by name.
 * 
 * @param {string} providerName - Provider name (edge-tts, fish-audio, etc.)
 * @returns {Object} Provider module with generateAudio function
 */
function loadProvider(providerName) {
  switch (providerName) {
    case 'mock':
      return require('./providers/mock.provider');
    case 'edge-tts':
      return require('./providers/edge-tts.provider');
    case 'fish-audio':
      return require('./providers/fish-audio.provider');
    case 'elevenlabs':
      return require('./providers/elevenlabs.provider');
    case 'openai':
      return require('./providers/openai.provider');
    default:
      throw new TtsError(`Unknown TTS provider: "${providerName}"`);
  }
}

const _providerCache = {};

/**
 * Gets a provider instance (cached).
 * 
 * @param {string} providerName - Provider name
 * @returns {Object} Provider module
 */
function getProvider(providerName) {
  if (!_providerCache[providerName]) {
    _providerCache[providerName] = loadProvider(providerName);
    logger.info({ provider: providerName }, 'TTS provider loaded');
  }
  return _providerCache[providerName];
}

/**
 * Generates audio for a single scene and extracts its ACTUAL duration.
 *
 * @param {Object}      scene        - Scene object with text and durationHint
 * @param {string}      jobId        - Job ID (for directory path)
 * @param {Object}      log          - Child logger with jobId context
 * @param {string|null} voiceModel   - Voice override (null = use config default)
 * @param {Object}      modeConfig   - Video mode configuration (optional)
 * @param {string}      ttsProvider  - TTS provider to use (edge-tts, fish-audio, etc.)
 * @returns {Promise<TtsResult & {actualDuration: number}>}
 */
async function generateSceneAudio(scene, jobId, log, voiceModel = null, modeConfig = null, ttsProvider = null) {
  const audioDir = path.join(config.storage.jobs, jobId, 'audio');
  fs.mkdirSync(audioDir, { recursive: true });

  const audioPath = path.join(audioDir, `scene_${scene.index}.mp3`);
  
  // Use job-specific provider or fall back to config default
  const providerName = ttsProvider || config.tts.provider;
  const sceneLog = log.child({ sceneIndex: scene.index, provider: providerName });

  sceneLog.info({ textLength: scene.text.length }, 'Generating audio');

  try {
    const provider = getProvider(providerName);
    
    // Build provider options based on provider type
    const providerOptions = {
      durationHint: scene.durationHint,
      modeConfig, // Pass mode config to provider
    };
    
    // Add voiceModel based on provider
    if (providerName === 'edge-tts' && voiceModel) {
      // Edge-TTS: Use Edge voice ID (e.g., en-US-BrianNeural)
      providerOptions.voiceModel = voiceModel;
    } else if (providerName === 'fish-audio' && voiceModel) {
      // Fish Audio: Use Fish voice reference_id
      providerOptions.voiceModel = voiceModel;
    }
    
    const result = await provider.generateAudio(scene.text, audioPath, providerOptions);

    const actualDuration = await getAudioDuration(audioPath);

    sceneLog.info(
      {
        estimatedDuration: result.durationSeconds,
        actualDuration,
        wordCount: result.timings.length,
        voiceModel: voiceModel || 'default',
        provider: providerName,
      },
      'Audio generated with actual duration extracted'
    );

    // Word timings for captions and shot cuts: the provider's own (Edge), else the real pauses in the audio (Fish).
    // Non-fatal: without them the renderer keeps its length-weighted estimate.
    let words = null; let wordsSource = 'estimate';
    try {
      const built = await buildSceneWords({
        text: scene.text, duration: actualDuration, timings: result.timings, audioPath, ffmpegPath: config.ffmpeg.path,
      });
      if (built) { words = built.words; wordsSource = built.source; }
    } catch (wErr) {
      sceneLog.warn({ err: wErr.message }, 'Word timing failed - captions will use estimated timing');
    }
    sceneLog.info({ wordsSource }, 'Word timing source');

    return { ...result, actualDuration, words, wordsSource };
  } catch (err) {
    if (err instanceof TtsError) throw err;
    throw new TtsError(`Audio generation failed for scene ${scene.index}: ${err.message}`);
  }
}

/**
 * Generates audio for all scenes with multi-voice support.
 *
 * @param {Scene[]}     scenes       - Array of scene objects (may have assignedVoice)
 * @param {string}      jobId        - Job ID
 * @param {Object}      log          - Child logger
 * @param {Function}    onProgress   - Called after each scene completes
 * @param {string|null} voiceModel   - Default voice override (used if scene has no assignedVoice)
 * @param {Object}      modeConfig   - Video mode configuration
 * @param {string}      ttsProvider  - TTS provider to use
 * @returns {Promise<Scene[]>}
 */
async function generateAllSceneAudio(scenes, jobId, log, onProgress, voiceModel = null, modeConfig = null, ttsProvider = null) {
  const updatedScenes = [];
  
  // Use job-specific provider or fall back to config default
  const providerName = ttsProvider || config.tts.provider;

  // Log provider and voice pacing settings
  log.info(
    { 
      provider: providerName,
      videoMode: modeConfig?.id,
      pacingMultiplier: modeConfig?.voice?.pacingMultiplier 
    }, 
    'Starting audio generation with selected TTS provider'
  );

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];

    // Determine which voice to use for this scene
    let sceneVoiceModel = voiceModel;  // Default to job-level voice
    let sceneProvider = providerName;   // Default to job-level provider
    
    // If scene has an assigned voice (multi-voice setup), use that instead
    if (scene.assignedVoice) {
      sceneProvider = scene.assignedVoice.provider;
      sceneVoiceModel = scene.assignedVoice.identifier;
      
      log.info(
        { 
          sceneIndex: scene.index,
          role: scene.detectedRole,
          voice: scene.assignedVoice.displayName,
          provider: sceneProvider
        },
        `Using assigned voice for scene ${i + 1}/${scenes.length}`
      );
    } else {
      log.info(
        { sceneIndex: scene.index, total: scenes.length },
        `Generating audio for scene ${i + 1}/${scenes.length} with default voice`
      );
    }

    // Pass scene-specific provider and voice to generateSceneAudio
    const result = await generateSceneAudio(scene, jobId, log, sceneVoiceModel, modeConfig, sceneProvider);

    updatedScenes.push({
      ...scene,
      audioPath:     result.audioPath,
      audioTimings:  result.timings,
      ...(result.words ? { words: result.words } : {}),
      wordsSource:   result.wordsSource || 'estimate',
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
