'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const config = require('../../config');
const logger = require('../../lib/logger');
const { ValidationError } = require('../../lib/errors');
const { requireAuth } = require('../middleware/auth.middleware');
const jobManager = require('../../jobs/job.manager');
const { runPipeline } = require('../../jobs/pipeline');
const { isValidMode, getAvailableModes } = require('../../config/modes.config');

const router = express.Router();

// Protect all job routes with authentication
router.use(requireAuth);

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
router.post('/', async (req, res, next) => {
  try {
    const { script, voiceModel, videoMode, ttsProvider, useWikimedia, allowQuoteCards, customPrompt, nicheId } = req.body;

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

    // ═══════════════════════════════════════════════════════════════
    // NICHE-BASED CONFIGURATION (NEW)
    // ═══════════════════════════════════════════════════════════════
    let resolvedNicheId = null;
    let nicheData = null;
    let resolvedCustomPrompt = null;
    let resolvedProvider = ttsProvider;
    let resolvedVoice = voiceModel;

    console.log('🔍 jobs.routes.js - Received request:', {
      nicheId,
      nicheIdType: typeof nicheId,
      customPrompt: customPrompt ? `${customPrompt.substring(0, 50)}...` : null,
      voiceModel,
      ttsProvider
    });

    // Check if user selected a niche
    if (nicheId && typeof nicheId === 'number') {
      const nicheModel = require('../../models/niche.model');
      
      try {
        console.log('📦 jobs.routes.js - Loading niche from DB:', nicheId);
        nicheData = await nicheModel.getNicheById(nicheId);
        console.log('✅ jobs.routes.js - Niche loaded:', {
          id: nicheData?.id,
          name: nicheData?.name,
          hasActivePrompt: !!nicheData?.activePrompt,
          promptLength: nicheData?.activePrompt?.promptText?.length || 0
        });
        
        if (!nicheData) {
          throw new ValidationError(`Niche with ID ${nicheId} not found`);
        }

        if (!nicheData.isActive) {
          throw new ValidationError(`Niche "${nicheData.name}" is not active`);
        }

        if (!nicheData.activePrompt) {
          throw new ValidationError(`Niche "${nicheData.name}" has no active prompt`);
        }

        resolvedNicheId = nicheId;
        resolvedCustomPrompt = nicheData.activePrompt.promptText;
        
        console.log('✅ jobs.routes.js - Resolved custom prompt from DB:', {
          promptLength: resolvedCustomPrompt.length,
          promptPreview: resolvedCustomPrompt.substring(0, 100) + '...'
        });
        
        // Use niche's voice configuration (unless explicitly overridden)
        if (!ttsProvider) {
          resolvedProvider = nicheData.voiceProvider || config.tts.provider;
        }
        
        if (!voiceModel) {
          if (nicheData.voiceProvider === 'fish-audio') {
            resolvedVoice = nicheData.voiceReferenceId;
          } else {
            resolvedVoice = nicheData.voiceName;
          }
        }

        console.log('🎤 jobs.routes.js - Resolved voice config:', {
          provider: resolvedProvider,
          voice: resolvedVoice
        });

        logger.info({ 
          nicheId, 
          nicheName: nicheData.name, 
          promptVersion: nicheData.activePrompt.version,
          voiceProvider: resolvedProvider,
          voice: resolvedVoice
        }, 'Job created with niche configuration');

      } catch (error) {
        if (error instanceof ValidationError) throw error;
        throw new ValidationError(`Failed to load niche: ${error.message}`);
      }
    } 
    // If no niche selected, check for one-time custom prompt
    else if (customPrompt && typeof customPrompt === 'string') {
      const trimmedPrompt = customPrompt.trim();
      if (trimmedPrompt.length > 0) {
        if (trimmedPrompt.length > 2000) {
          throw new ValidationError('Custom prompt exceeds maximum length of 2,000 characters');
        }
        resolvedCustomPrompt = trimmedPrompt;
        logger.info('Job created with one-time custom prompt');
      }
    }

    // Validate TTS provider — fall back to config default if not supplied
    if (!resolvedProvider) {
      resolvedProvider = config.tts.provider;
    }

    if (!ALLOWED_TTS_PROVIDERS.includes(resolvedProvider)) {
      throw new ValidationError(
        `Invalid ttsProvider "${resolvedProvider}". Allowed: ${ALLOWED_TTS_PROVIDERS.join(', ')}`
      );
    }

    // Validate voice model based on selected provider (if provided)
    if (resolvedVoice) {
      if (resolvedProvider === 'edge-tts' && !ALLOWED_EDGE_VOICES.includes(resolvedVoice)) {
        throw new ValidationError(
          `Invalid voiceModel "${resolvedVoice}" for Edge-TTS. Allowed: ${ALLOWED_EDGE_VOICES.join(', ')}`
        );
      }
      // Fish Audio: Accept any voice reference ID (users can add custom voices)
      // No validation needed - Fish Audio API will return error if voice doesn't exist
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

    console.log('🚀 jobs.routes.js - Creating job with:', {
      resolvedCustomPrompt: resolvedCustomPrompt ? `${resolvedCustomPrompt.substring(0, 50)}...` : null,
      resolvedCustomPromptLength: resolvedCustomPrompt?.length || 0,
      resolvedNicheId,
      nicheName: nicheData?.name || null,
      resolvedProvider,
      resolvedVoice,
      assetSource: nicheData?.visualMode || 'stock'
    });

    // Prepare AI generation settings from niche (if available)
    const aiSettings = nicheData ? {
      visualMode: nicheData.visualMode || 'stock',
      characterDescription: nicheData.characterDescription,
      characterModel: nicheData.characterModel || 'flux',
      characterSeed: nicheData.characterSeed,
      characterStyle: nicheData.characterStyle,
      characterNegativePrompt: nicheData.characterNegativePrompt,
      consistencyStrength: nicheData.consistencyStrength || 'high'
    } : null;

    const job = jobManager.createJob(
      trimmed, 
      resolvedVoice, 
      resolvedMode, 
      resolvedProvider,
      resolvedUseWikimedia,
      resolvedAllowQuoteCards,
      resolvedCustomPrompt,
      resolvedNicheId,
      nicheData ? nicheData.name : null,
      aiSettings  // NEW: Pass AI settings from niche
    );
    
    console.log('✅ jobs.routes.js - Job created:', {
      jobId: job.id,
      customPromptInState: job.customPrompt ? `${job.customPrompt.substring(0, 50)}...` : null,
      customPromptLengthInState: job.customPrompt?.length || 0,
      assetSource: job.assetSource,
      hasCharacterDescription: !!job.characterDescription
    });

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

/**
 * PATCH /api/jobs/:id/keywords
 * Approve or edit keywords after Gemini generates them.
 * 
 * Body: { 
 *   scenes?: [{ index: number, searchKeywords?: string, searchKeywordsFallback?: string }],
 *   approved: boolean 
 * }
 * 
 * If approved=true with no scene edits, continues pipeline with original keywords.
 * If scenes provided, updates those specific scenes then continues pipeline.
 * 
 * Returns: Updated job object
 */
router.patch('/:id/keywords', (req, res, next) => {
  try {
    const job = jobManager.getJob(req.params.id);
    
    if (job.status !== 'KEYWORD_REVIEW') {
      return res.status(409).json({
        error: {
          code: 'INVALID_STATUS',
          message: `Job must be in KEYWORD_REVIEW status to edit keywords (current: ${job.status})`,
        },
      });
    }

    const { scenes, approved } = req.body;

    // Validate input
    if (typeof approved !== 'boolean') {
      throw new ValidationError('Request body must include "approved" boolean field');
    }

    // If user provided scene edits, validate and apply them
    if (scenes && Array.isArray(scenes) && scenes.length > 0) {
      for (const sceneEdit of scenes) {
        const { index, searchKeywords, searchKeywordsFallback } = sceneEdit;
        
        if (typeof index !== 'number' || index < 0 || index >= job.scenes.length) {
          throw new ValidationError(`Invalid scene index: ${index}`);
        }

        // Update keywords in BOTH locations:
        // 1. Top-level scene properties (for backward compatibility)
        if (searchKeywords && typeof searchKeywords === 'string') {
          job.scenes[index].searchKeywords = searchKeywords.trim();
        }

        if (searchKeywordsFallback && typeof searchKeywordsFallback === 'string') {
          job.scenes[index].searchKeywordsFallback = searchKeywordsFallback.trim();
        }

        // 2. Visual contract (this is what the asset fetching actually uses!)
        if (job.scenes[index].visualContract && job.scenes[index].visualContract.assetFallback) {
          if (searchKeywords && typeof searchKeywords === 'string') {
            job.scenes[index].visualContract.assetFallback.searchKeywords = searchKeywords.trim();
          }

          if (searchKeywordsFallback && typeof searchKeywordsFallback === 'string') {
            job.scenes[index].visualContract.assetFallback.searchKeywordsFallback = searchKeywordsFallback.trim();
          }
        }
      }
      
      // Save scene edits to disk BEFORE resuming pipeline
      jobManager.updateJob(job.id, { scenes: job.scenes });
      
      // Log to verify edits were applied
      logger.info({
        jobId: job.id,
        editedSceneCount: scenes.length,
        sampleEdit: {
          index: scenes[0].index,
          primaryKeywords: job.scenes[scenes[0].index].visualContract?.assetFallback?.searchKeywords || 'N/A',
          fallbackKeywords: job.scenes[scenes[0].index].visualContract?.assetFallback?.searchKeywordsFallback || 'N/A',
        }
      }, 'Keyword edits applied to visualContract and saved to disk');
    } else {
      logger.info({
        jobId: job.id,
        message: 'No edits provided - using original Gemini keywords'
      }, 'Keywords approved without changes');
    }

    // Resume pipeline from KEYWORD_REVIEW status
    // Pipeline will detect KEYWORD_REVIEW status and continue to GENERATING_VOICE
    runPipeline(job.id).catch(() => {
      // Errors handled inside runPipeline
    });

    res.json(jobManager.getJob(job.id));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
