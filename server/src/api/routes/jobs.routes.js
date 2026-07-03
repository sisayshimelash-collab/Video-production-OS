'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const config = require('../../config');
const { ValidationError } = require('../../lib/errors');
const jobManager = require('../../jobs/job.manager');
const { runPipeline } = require('../../jobs/pipeline');
const { isValidMode, getAvailableModes } = require('../../config/modes.config');

const router = express.Router();

/**
 * Valid edge-tts voice IDs the client is allowed to request.
 * Anything outside this list is rejected — prevents arbitrary CLI injection.
 */
const ALLOWED_EDGE_VOICES = [
  'en-US-AndrewNeural',
  'en-US-BrianNeural',
  'en-US-ChristopherNeural',
]

/**
 * Valid Fish Audio voice reference IDs
 */
const ALLOWED_FISH_VOICES = [
  '3cd5d89dd17a4709903c79ee8f6334ec', // Nightmare
  'c5f56a6cc2ec4fa8920cb4c5889a3fb7', // SLAX
  '5b5fab5900434a559c1a510dfba9289a', // Explainer
  '5ff8e1e9dca74af9979d00e126b52cbe', // Engaging Narrator
  '1d52151a55eb4878a997bd06e816b5f6', // Alex
]

const ALLOWED_TTS_PROVIDERS = ['edge-tts', 'fish-audio']

/**
 * POST /api/jobs
 * Create a new video generation job and start the pipeline.
 *
 * Body: { script: string, voiceModel?: string, videoMode?: string, ttsProvider?: string }
 * Returns: Job object (status: CREATED)
 *
 * The pipeline runs asynchronously — the client should poll
 * GET /api/jobs/:id to track progress.
 */
router.post('/', (req, res, next) => {
  try {
    const { script, voiceModel, videoMode, ttsProvider, useWikimedia, allowQuoteCards } = req.body;

    if (!script || typeof script !== 'string') {
      throw new ValidationError('Request body must include a "script" string field');
    }

    const trimmed = script.trim();
    if (trimmed.length < 10) {
      throw new ValidationError('Script must be at least 10 characters long');
    }

    if (trimmed.length > 50000) {
      throw new ValidationError('Script exceeds maximum length of 50,000 characters');
    }

    // Validate TTS provider — fall back to config default if not supplied
    const resolvedProvider = ttsProvider && typeof ttsProvider === 'string'
      ? ttsProvider.trim()
      : config.tts.provider;

    if (!ALLOWED_TTS_PROVIDERS.includes(resolvedProvider)) {
      throw new ValidationError(
        `Invalid ttsProvider "${resolvedProvider}". Allowed: ${ALLOWED_TTS_PROVIDERS.join(', ')}`
      );
    }

    // Validate voice model based on selected provider
    const resolvedVoice = voiceModel && typeof voiceModel === 'string'
      ? voiceModel.trim()
      : null;

    if (resolvedVoice) {
      if (resolvedProvider === 'edge-tts' && !ALLOWED_EDGE_VOICES.includes(resolvedVoice)) {
        throw new ValidationError(
          `Invalid voiceModel "${resolvedVoice}" for Edge-TTS. Allowed: ${ALLOWED_EDGE_VOICES.join(', ')}`
        );
      } else if (resolvedProvider === 'fish-audio' && !ALLOWED_FISH_VOICES.includes(resolvedVoice)) {
        throw new ValidationError(
          `Invalid voiceModel "${resolvedVoice}" for Fish Audio. Allowed: ${ALLOWED_FISH_VOICES.join(', ')}`
        );
      }
    }

    // Validate video mode — fall back to 'documentary' if not supplied
    const resolvedMode = videoMode && typeof videoMode === 'string'
      ? videoMode.trim()
      : 'documentary';

    if (!isValidMode(resolvedMode)) {
      throw new ValidationError(
        `Invalid videoMode "${resolvedMode}". Use GET /api/modes to see available modes.`
      );
    }

    // Validate useWikimedia — default to true if not specified
    const resolvedUseWikimedia = typeof useWikimedia === 'boolean' 
      ? useWikimedia 
      : true;

    // Validate allowQuoteCards — default to false if not specified
    const resolvedAllowQuoteCards = typeof allowQuoteCards === 'boolean'
      ? allowQuoteCards
      : false;

    const job = jobManager.createJob(
      trimmed, 
      resolvedVoice, 
      resolvedMode, 
      resolvedProvider,
      resolvedUseWikimedia,
      resolvedAllowQuoteCards
    );

    // Start pipeline in the background — do NOT await
    // The client polls for updates
    runPipeline(job.id).catch(() => {
      // Errors are handled inside runPipeline (via jobManager.failJob)
      // This catch prevents unhandled promise rejection warnings
    });

    res.status(201).json(job);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/jobs
 * List all jobs, sorted by creation date (newest first).
 *
 * Returns: Job summary array
 */
router.get('/', (req, res, next) => {
  try {
    const jobs = jobManager.listJobs();
    res.json(jobs);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/jobs/modes
 * Get list of available video modes with metadata.
 * 
 * Returns: Array of mode objects with id, label, description, aspectRatio
 */
router.get('/modes', (req, res, next) => {
  try {
    const modes = getAvailableModes();
    res.json(modes);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/jobs/:id
 * Get a single job by ID.
 *
 * Returns: Full job object including scenes, progress, outputPath
 */
router.get('/:id', (req, res, next) => {
  try {
    const job = jobManager.getJob(req.params.id);
    res.json(job);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/jobs/:id/video
 * Stream the rendered video file to the client.
 *
 * Supports HTTP range requests so the browser video player
 * can seek without downloading the full file.
 */
router.get('/:id/video', (req, res, next) => {
  try {
    const job = jobManager.getJob(req.params.id);

    if (job.status !== 'COMPLETE') {
      return res.status(409).json({
        error: {
          code: 'JOB_NOT_COMPLETE',
          message: `Job is not complete yet (current status: ${job.status})`,
        },
      });
    }

    if (!job.outputPath || !fs.existsSync(job.outputPath)) {
      return res.status(404).json({
        error: {
          code: 'VIDEO_NOT_FOUND',
          message: 'Output video file not found on disk',
        },
      });
    }

    const stat = fs.statSync(job.outputPath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
      // Support range requests for video seeking
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;

      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': 'video/mp4',
      });

      fs.createReadStream(job.outputPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': 'video/mp4',
        'Content-Disposition': `inline; filename="video_${job.id}.mp4"`,
      });

      fs.createReadStream(job.outputPath).pipe(res);
    }
  } catch (err) {
    next(err);
  }
});

module.exports = router;
