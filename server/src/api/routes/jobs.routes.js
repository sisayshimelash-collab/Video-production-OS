'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const config = require('../../config');
const logger = require('../../lib/logger');
const { ValidationError, NotFoundError } = require('../../lib/errors');
const { canReadJob, resolveOwnUpload } = require('../../lib/ownership');
const { requireAuth } = require('../middleware/auth.middleware');
const jobManager = require('../../jobs/job.manager');
const { runPipeline } = require('../../jobs/pipeline');
const { isValidMode, getAvailableModes } = require('../../config/modes.config');

const { builtinIds } = require('../../services/voice/voice-catalog');
const router = express.Router();

// Protect all job routes with authentication
router.use(requireAuth);

// Every /:id route: the job must belong to the signed-in user. Same 404 as a job that does not exist.
router.param('id', (req, res, next, id) => {
  try {
    if (!canReadJob(jobManager.getJob(id), req.userId)) throw new NotFoundError(`Job not found: ${id}`);
    next();
  } catch (err) {
    next(err);
  }
});

/**
 * Valid edge-tts voice IDs the client is allowed to request.
 * Anything outside this list is rejected — prevents arbitrary CLI injection.
 */
const ALLOWED_EDGE_VOICES = builtinIds('edge-tts')

/**
 * Valid Fish Audio voice reference IDs
 */
const ALLOWED_FISH_VOICES = builtinIds('fish-audio')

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
    const { 
      script, 
      voiceModel, 
      videoMode, 
      ttsProvider, 
      useWikimedia, 
      allowQuoteCards, 
      customPrompt, 
      nicheId,
      auto,          // zero-config flag (default: true when no manual settings are supplied)
      reviewKeywords, // opt back in to the keyword review pause
      customScenes,  // NEW: Custom scene-by-scene mode
      scenes         // NEW: Array of { text, filePath, fileType }
    } = req.body;

    // ═══════════════════════════════════════════════════════════════
    // CUSTOM SCENES MODE (NEW)
    // ═══════════════════════════════════════════════════════════════
    if (customScenes === true) {
      // Validate custom scenes
      if (!scenes || !Array.isArray(scenes) || scenes.length === 0) {
        throw new ValidationError('Custom scenes mode requires a "scenes" array with at least one scene');
      }

      if (scenes.length > 50) {
        throw new ValidationError('Maximum 50 custom scenes allowed');
      }

      // Validate each scene
      for (let i = 0; i < scenes.length; i++) {
        const scene = scenes[i];
        
        if (!scene.text || typeof scene.text !== 'string' || scene.text.trim().length < 5) {
          throw new ValidationError(`Scene ${i + 1}: Text must be at least 5 characters`);
        }
        
        if (scene.text.length > 2000) {
          throw new ValidationError(`Scene ${i + 1}: Text exceeds 2000 characters`);
        }
        
        if (!scene.filePath || typeof scene.filePath !== 'string') {
          throw new ValidationError(`Scene ${i + 1}: File path is required`);
        }

        if (!resolveOwnUpload(scene.filePath, req.userId)) {
          throw new ValidationError(`Scene ${i + 1}: File must be one of your uploads`);
        }
        
        if (!scene.fileType || !['image', 'video'].includes(scene.fileType)) {
          throw new ValidationError(`Scene ${i + 1}: File type must be "image" or "video"`);
        }

        // Validate video editing options (optional)
        if (scene.fileType === 'video') {
          if (scene.speed !== undefined) {
            const speed = parseFloat(scene.speed);
            if (isNaN(speed) || speed < 0.5 || speed > 2) {
              throw new ValidationError(`Scene ${i + 1}: Speed must be between 0.5 and 2.0`);
            }
          }

          if (scene.trimStart !== undefined) {
            const trimStart = parseFloat(scene.trimStart);
            if (isNaN(trimStart) || trimStart < 0) {
              throw new ValidationError(`Scene ${i + 1}: Trim start must be >= 0`);
            }
          }

          if (scene.trimEnd !== undefined && scene.trimEnd !== null) {
            const trimEnd = parseFloat(scene.trimEnd);
            if (isNaN(trimEnd) || trimEnd < 0) {
              throw new ValidationError(`Scene ${i + 1}: Trim end must be >= 0`);
            }
            
            const trimStart = parseFloat(scene.trimStart || 0);
            if (trimEnd <= trimStart) {
              throw new ValidationError(`Scene ${i + 1}: Trim end must be greater than trim start`);
            }
          }
        }
      }

      // Validate voice settings if provided
      let validatedProvider = null;
      let validatedVoice = null;

      if (ttsProvider) {
        if (!ALLOWED_TTS_PROVIDERS.includes(ttsProvider)) {
          throw new ValidationError(`Invalid TTS provider: "${ttsProvider}". Must be one of: ${ALLOWED_TTS_PROVIDERS.join(', ')}`);
        }
        validatedProvider = ttsProvider;
      }

      if (voiceModel) {
        if (validatedProvider === 'fish-audio') {
          if (!ALLOWED_FISH_VOICES.includes(voiceModel)) {
            throw new ValidationError(`Invalid Fish Audio voice: "${voiceModel}". Must be one of the allowed Fish Audio voices.`);
          }
        } else {
          // Assume edge-tts if no provider or edge-tts provider
          if (!ALLOWED_EDGE_VOICES.includes(voiceModel)) {
            throw new ValidationError(`Invalid edge-tts voice: "${voiceModel}". Must be one of: ${ALLOWED_EDGE_VOICES.join(', ')}`);
          }
        }
        validatedVoice = voiceModel;
      }

      // Custom scenes mode uses a simplified job creation
      const job = jobManager.createCustomScenesJob(
        scenes,
        validatedVoice,
        validatedProvider,
        req.userId
      );

      // Start pipeline
      runPipeline(job.id).catch(() => {
        // Errors handled inside runPipeline
      });

      return res.status(201).json(job);
    }

    // ═══════════════════════════════════════════════════════════════
    // STANDARD SCRIPT-BASED MODE (EXISTING)
    // ═══════════════════════════════════════════════════════════════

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
        nicheData = await nicheModel.getNicheById(nicheId, req.userId);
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

    // ZERO-CONFIG: if the user supplied no manual settings (or asked for auto),
    // the pipeline derives everything from the script and does not pause for review.
    // Picking a voice/provider is allowed in auto mode (the AI decides everything else).
    const hasManualSettings = !!(nicheId || customPrompt || videoMode);
    const autoMode = typeof auto === 'boolean' ? auto : !hasManualSettings;
    const autoApprove = autoMode ? reviewKeywords !== true : false;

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
      aiSettings,  // Pass AI settings from niche
      req.userId,  // Pass userId for database persistence
      { autoMode, autoApprove, pace: ['calm', 'normal', 'fast'].includes(req.body.pace) ? req.body.pace : null, matchMode: ['lenient', 'balanced', 'strict'].includes(req.body.matchMode) ? req.body.matchMode : null, editStyle: ['documentary', 'kinetic', 'cinematic', 'calm', 'explainer'].includes(req.body.editStyle) ? req.body.editStyle : null }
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
 * List the signed-in user's jobs, sorted by creation date (newest first).
 *
 * Returns: Job summary array
 */
router.get('/', (req, res, next) => {
  try {
    const jobs = jobManager.listJobs().filter((job) => canReadJob(job, req.userId));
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
/**
 * "Swap this visual" - change one scene of a finished video.
 *   GET  /api/jobs/:id/scenes/:index/alternatives?q=optional+search+words
 *   POST /api/jobs/:id/scenes/:index/swap   { candidateId } | { mode: 'card' }   -> 202
 * Progress is reported in job.swap ({status: working|done|failed}) and job.videoRevision.
 */
function swapService(req) {
  return (req.app.locals && req.app.locals.swapService) || require('../../services/swap/swap.service').getSwapService();
}

router.get('/:id/scenes/:index/alternatives', async (req, res, next) => {
  try {
    const out = await swapService(req).listAlternatives(req.params.id, Number(req.params.index), { query: req.query.q, shot: req.query.shot });
    res.json(out);
  } catch (err) { next(err); }
});

router.get('/:id/scenes/:index/thumb', async (req, res, next) => {
  try {
    const job = jobManager.getJob(req.params.id);
    const scene = (job.scenes || []).find((s) => s.index === Number(req.params.index));
    if (!scene) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Scene not found' } });
    const { getSceneThumbnail } = require('../../services/swap/scene-thumb');
    // ?shot=k previews one shot of a scene (its own picture) instead of the scene's first visual
    const shotIx = req.query.shot != null ? Number(req.query.shot) : null;
    const shot = shotIx != null && Array.isArray(scene.shots) ? scene.shots[shotIx] : null;
    if (shotIx != null && !shot) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Shot not found' } });
    const target = shot ? { index: `${scene.index}s${shotIx}`, assets: shot.assets } : scene;
    const file = await getSceneThumbnail(job.id, target, logger.child({ jobId: job.id }));
    if (!file) return res.status(404).json({ error: { code: 'NO_THUMBNAIL', message: 'This scene has no image file (generated card)' } });
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=300');
    fs.createReadStream(file).pipe(res);
  } catch (err) { next(err); }
});

router.post('/:id/scenes/:index/swap', async (req, res, next) => {
  try {
    const body = req.body || {};
    const choice = body.mode === 'card' ? { mode: 'card' } : { candidateId: body.candidateId, shot: body.shot };
    const out = await swapService(req).swapScene(req.params.id, Number(req.params.index), choice);
    res.status(202).json(out);
  } catch (err) {
    if (err && err.code === 'SWAP_BUSY') return res.status(409).json({ error: { code: 'SWAP_BUSY', message: err.message } });
    next(err);
  }
});

router.get('/:id/thumbnail', (req, res, next) => {
  try {
    const job = jobManager.getJob(req.params.id);
    if (!job.thumbnailPath || !fs.existsSync(job.thumbnailPath)) {
      return res.status(404).json({ error: { code: 'THUMBNAIL_NOT_FOUND', message: 'No thumbnail for this job' } });
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=300');
    fs.createReadStream(job.thumbnailPath).pipe(res);
  } catch (err) {
    next(err);
  }
});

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
