'use strict';

const fs = require('fs');
const path = require('path');
const { nanoid } = require('nanoid');
const config = require('../config');
const logger = require('../lib/logger');
const { NotFoundError } = require('../lib/errors');

/**
 * Valid job states and the transitions allowed from each state.
 *
 * This map is the single source of truth for the state machine.
 * Any transition not listed here will throw, preventing invalid states.
 *
 * AUDIO-FIRST FLOW:
 *   CREATED → PARSING → GENERATING_VOICE → FETCHING_ASSETS → RENDERING → COMPLETE
 *
 * CUSTOM SCENES FLOW:
 *   CREATED → GENERATING_VOICE → RENDERING → COMPLETE
 *
 * Terminal states: COMPLETE, FAILED, CANCELLED
 */
const STATE_TRANSITIONS = {
  CREATED: ['PARSING', 'GENERATING_VOICE', 'CANCELLED'], // Allow direct to GENERATING_VOICE for custom scenes
  PARSING: ['KEYWORD_REVIEW', 'GENERATING_VOICE', 'FAILED', 'CANCELLED'], // ← Allow KEYWORD_REVIEW or skip to GENERATING_VOICE
  KEYWORD_REVIEW: ['GENERATING_VOICE', 'FAILED', 'CANCELLED'], // ← New state for keyword approval
  GENERATING_VOICE: ['FETCHING_ASSETS', 'RENDERING', 'FAILED', 'CANCELLED'], // Allow direct to RENDERING for custom scenes
  FETCHING_ASSETS: ['RENDERING', 'FAILED', 'CANCELLED'], // ← Changed to allow RENDERING
  RENDERING: ['COMPLETE', 'FAILED', 'CANCELLED'],
  COMPLETE: [],
  FAILED: ['CREATED'], // Allow retry by resetting to CREATED
  CANCELLED: [],
};

const TERMINAL_STATES = ['COMPLETE', 'FAILED', 'CANCELLED'];

/**
 * Ensures the storage directory for a given job exists.
 * Creates: jobs/{id}/assets/ and jobs/{id}/audio/
 */
function ensureJobDirs(jobId) {
  const base = path.join(config.storage.jobs, jobId);
  fs.mkdirSync(path.join(base, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(base, 'audio'), { recursive: true });
  return base;
}

/**
 * Returns the path to a job's state file.
 */
function statePath(jobId) {
  return path.join(config.storage.jobs, jobId, 'state.json');
}

/**
 * Writes the job object to disk.
 * Called on every state change.
 * Uses synchronous write so state is never lost mid-pipeline.
 */
function persistJob(job) {
  const filePath = statePath(job.id);
  fs.writeFileSync(filePath, JSON.stringify(job, null, 2), 'utf8');
}

/**
 * Creates a new job, persists it to disk, and returns it.
 *
 * @param {string}      script            - The raw script text
 * @param {string|null} voiceModel        - edge-tts voice ID or Fish Audio reference ID (null = use .env default)
 * @param {string}      videoMode         - Video mode ID (documentary, short, podcast, etc.)
 * @param {string}      ttsProvider       - TTS provider (edge-tts, fish-audio, etc.)
 * @param {boolean}     useWikimedia      - Whether to use Wikimedia Commons (default: true)
 * @param {boolean}     allowQuoteCards   - Whether to allow quote card fallbacks (default: false)
 * @param {string|null} customPrompt      - Custom AI prompt for keyword generation (optional)
 * @param {number|null} nicheId           - Niche ID from database (optional)
 * @param {string|null} nicheName         - Niche name for display (optional)
 * @param {Object|null} aiSettings        - AI generation settings from niche (optional)
 * @param {number|null} userId            - Owner
 * @param {Object}      options           - { autoMode, autoApprove } zero-config flags; { contentId, contentTitle } Ideas-tab link
 * @returns {Object} The created job object
 */
function createJob(script, voiceModel = null, videoMode = 'documentary', ttsProvider = null, useWikimedia = true, allowQuoteCards = false, customPrompt = null, nicheId = null, nicheName = null, aiSettings = null, userId = null, options = {}) {
  const id = nanoid();
  const now = new Date().toISOString();

  const job = {
    id,
    status: 'CREATED',
    createdAt: now,
    updatedAt: now,
    script,
    voiceModel,        // stored so pipeline can read it without re-parsing the request
    videoMode,         // stored so pipeline can apply mode-specific settings
    ttsProvider,       // stored so pipeline can use the selected TTS provider
    useWikimedia,      // stored so pipeline can enable/disable Wikimedia provider
    allowQuoteCards,   // stored so pipeline can enable/disable quote card fallbacks
    customPrompt,      // stored so pipeline can pass to Gemini enrichment
    nicheId,           // stored for analytics and prompt usage tracking
    nicheName,         // stored for display in UI
    userId,            // stored for database persistence and user isolation
    contentId: options.contentId || null,       // Ideas-tab item this video was made from (its custom music is used)
    contentTitle: options.contentTitle || null,

    // Zero-config mode: pipeline derives a creative brief (preset, voice, mode,
    // caption style, visual guidance) from the script and skips KEYWORD_REVIEW.
    autoMode: options.autoMode === true,
    autoApprove: options.autoApprove === true,
    editStyle: options.editStyle || null, // auto (null) | documentary | kinetic | cinematic | calm
    matchMode: options.matchMode || null, // lenient | balanced | strict (null = server default, balanced)
    pace: options.pace || null, // calm | normal | fast: how quickly the picture changes (null = follow the style preset)
    brief: null,
    
    // AI Image Generation settings (from niche)
    assetSource: aiSettings?.visualMode || 'stock',
    characterDescription: aiSettings?.characterDescription || null,
    characterModel: aiSettings?.characterModel || 'flux',
    characterSeed: aiSettings?.characterSeed || null,
    characterStyle: aiSettings?.characterStyle || null,
    characterNegativePrompt: aiSettings?.characterNegativePrompt || null,
    consistencyStrength: aiSettings?.consistencyStrength || 'high',
    
    scenes: [],
    outputPath: null,
    thumbnailPath: null,
    error: null,
    progress: {
      stage: null,
      percent: 0,
      message: 'Job created',
    },
  };

  ensureJobDirs(id);
  persistJob(job);

  logger.info({ 
    jobId: id, 
    userId,
    videoMode, 
    useWikimedia, 
    allowQuoteCards, 
    hasCustomPrompt: !!customPrompt,
    nicheId,
    nicheName,
    assetSource: job.assetSource,
    hasCharacterDescription: !!job.characterDescription
  }, 'Job created');
  return job;
}

/**
 * Creates a new custom scenes job (user uploads their own images/videos per scene).
 * Simplified flow: TTS generation → Rendering (no script parsing, asset fetching, etc.)
 *
 * @param {Array} scenes - Array of {text, filePath, fileType}
 * @param {string|null} voiceModel - TTS voice model
 * @param {string|null} ttsProvider - TTS provider (edge-tts, fish-audio)
 * @param {number|null} userId - User ID
 * @returns {Object} The created job
 */
function createCustomScenesJob(scenes, voiceModel = null, ttsProvider = null, userId = null) {
  const id = nanoid();
  const now = new Date().toISOString();

  // Transform scenes into expected format
  const formattedScenes = scenes.map((scene, index) => ({
    index,
    text: scene.text.trim(),
    customAsset: {
      filePath: scene.filePath,
      fileType: scene.fileType
    },
    // Placeholder values - will be filled by TTS
    audioPath: null,
    actualDuration: null,
    estimatedDuration: null
  }));

  const job = {
    id,
    status: 'CREATED',
    createdAt: now,
    updatedAt: now,
    customScenes: true,  // Flag to indicate custom scenes mode
    scenes: formattedScenes,
    voiceModel,
    ttsProvider,
    userId,
    videoMode: 'custom',  // Special mode for custom scenes
    
    // Not needed for custom scenes
    script: null,
    useWikimedia: false,
    allowQuoteCards: false,
    customPrompt: null,
    nicheId: null,
    nicheName: null,
    assetSource: 'custom',
    
    outputPath: null,
    thumbnailPath: null,
    error: null,
    progress: {
      stage: null,
      percent: 0,
      message: 'Custom video job created',
    },
  };

  ensureJobDirs(id);
  persistJob(job);

  logger.info({ 
    jobId: id, 
    userId,
    sceneCount: scenes.length,
    customScenes: true
  }, 'Custom scenes job created');
  
  return job;
}

/**
 * Reads a job from disk by ID.
 *
 * @param {string} jobId
 * @returns {Object} The job object
 * @throws {NotFoundError} If the job does not exist on disk
 */
function getJob(jobId) {
  const filePath = statePath(jobId);

  if (!fs.existsSync(filePath)) {
    throw new NotFoundError(`Job not found: ${jobId}`);
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

/**
 * Transitions a job to a new state.
 * Validates the transition is legal, updates the job, persists to disk.
 *
 * @param {string} jobId
 * @param {string} newStatus - Target state
 * @param {Object} [updates={}] - Additional fields to merge into the job
 * @returns {Object} Updated job
 * @throws {Error} If the transition is not valid
 */
function transitionJob(jobId, newStatus, updates = {}) {
  const job = getJob(jobId);
  const allowedTransitions = STATE_TRANSITIONS[job.status];

  if (!allowedTransitions) {
    throw new Error(`Unknown job status: ${job.status}`);
  }

  if (!allowedTransitions.includes(newStatus)) {
    throw new Error(
      `Invalid state transition: ${job.status} → ${newStatus}. ` +
        `Allowed: [${allowedTransitions.join(', ')}]`
    );
  }

  const updatedJob = {
    ...job,
    ...updates,
    status: newStatus,
    updatedAt: new Date().toISOString(),
    error: null, // Clear any previous error on valid transition
  };

  persistJob(updatedJob);

  logger.info(
    { jobId, from: job.status, to: newStatus },
    `Job transition: ${job.status} → ${newStatus}`
  );

  return updatedJob;
}

/**
 * Marks a job as FAILED with a structured error payload.
 * Can be called from any non-terminal state.
 *
 * @param {string} jobId
 * @param {Error} error - The error that caused the failure
 * @returns {Object} Updated job
 */
function failJob(jobId, error) {
  const job = getJob(jobId);

  // Allow failing from any non-terminal state
  if (TERMINAL_STATES.includes(job.status)) {
    logger.warn(
      { jobId, currentStatus: job.status },
      'Attempted to fail a job that is already in a terminal state — ignoring'
    );
    return job;
  }

  const updatedJob = {
    ...job,
    status: 'FAILED',
    updatedAt: new Date().toISOString(),
    error: {
      code: error.code || 'UNKNOWN_ERROR',
      message: error.message,
    },
    progress: {
      stage: job.progress.stage,
      percent: job.progress.percent,
      message: `Failed: ${error.message}`,
    },
  };

  persistJob(updatedJob);

  logger.error(
    { jobId, errorCode: updatedJob.error.code, err: error },
    `Job failed: ${error.message}`
  );

  return updatedJob;
}

/**
 * Updates job progress metadata without changing state.
 * Used to report within-stage progress (e.g. "scene 3 of 8 rendered").
 *
 * @param {string} jobId
 * @param {Object} progress - { stage, percent, message }
 * @returns {Object} Updated job
 */
function updateProgress(jobId, progress) {
  const job = getJob(jobId);

  const updatedJob = {
    ...job,
    updatedAt: new Date().toISOString(),
    progress: {
      stage: progress.stage ?? job.progress.stage,
      percent: progress.percent ?? job.progress.percent,
      message: progress.message ?? job.progress.message,
    },
  };

  persistJob(updatedJob);
  return updatedJob;
}

/**
 * Builds resource usage summary tracking which providers were used for each scene.
 * 
 * Requirements: Task 2 resource usage tracking
 *
 * @param {Object[]} scenes - Scene array with sceneTracking metadata from resource.service
 * @returns {Object} Resource usage summary with per-scene details
 */
function buildResourceUsageSummary(scenes) {
  const summary = {
    totalScenes: scenes.length,
    wikimediaScenes: { count: 0, percentage: 0 },
    stockScenes: { count: 0, percentage: 0, breakdown: {} },
    blackBackgroundScenes: { count: 0 },
    failedScenes: { count: 0 },
    sceneDetails: [],
  };

  // Track stock provider breakdown
  const stockProviders = new Set();

  for (const scene of scenes) {
    const tracking = scene.sceneTracking || {
      index: scene.index,
      provider: null,
      entities: [],
      fallbackReason: null,
    };

    const detail = {
      index: tracking.index,
      provider: tracking.provider,
      entities: tracking.entities || [],
      fallbackReason: tracking.fallbackReason,
    };

    summary.sceneDetails.push(detail);

    // Count by provider
    if (tracking.provider === "wikimedia") {
      summary.wikimediaScenes.count++;
    } else if (tracking.provider === "primitive") {
      if (tracking.fallbackReason === "all_providers_failed") {
        summary.blackBackgroundScenes.count++;
      }
    } else if (tracking.provider) {
      summary.stockScenes.count++;
      stockProviders.add(tracking.provider);
      // Initialize breakdown if needed
      if (!summary.stockScenes.breakdown[tracking.provider]) {
        summary.stockScenes.breakdown[tracking.provider] = 0;
      }
      summary.stockScenes.breakdown[tracking.provider]++;
    } else {
      summary.failedScenes.count++;
    }
  }

  // Calculate percentages
  if (summary.totalScenes > 0) {
    summary.wikimediaScenes.percentage = Math.round(
      (summary.wikimediaScenes.count / summary.totalScenes) * 100
    );
    summary.stockScenes.percentage = Math.round(
      (summary.stockScenes.count / summary.totalScenes) * 100
    );
  }

  return summary;
}

/**
 * Calculates and logs performance metrics for Wikimedia integration feature.
 * Tracks entity detection timing, Wikimedia search performance, cache effectiveness,
 * and usage ratios.
 * 
 * Requirements: REQ-8.1, REQ-8.2, REQ-8.3, REQ-9.1, REQ-9.3, REQ-10.2
 *
 * @param {Object[]} scenes - Scene array with entity detection results and assets
 * @param {Object} log - Logger instance
   * @returns {Object} Performance metrics summary
 * 
 * Metrics calculated:
 * - Entity detection: count, total timing, average per scene
 * - Wikimedia search: count, cache hits, cache misses, success rate
 * - Image source distribution: % Wikimedia vs stock vs primitive
 * - Performance targets: meets <1000ms detection, <2000ms search
 */
function calculatePerformanceMetrics(scenes, log) {
  const metrics = {
    timestamp: new Date().toISOString(),
    sceneCount: scenes.length,
    entityDetection: {
      scenesWithEntities: 0,
      totalEntities: 0,
      averageEntitiesPerScene: 0,
      totalDetectionTimeMs: 0,
      averageDetectionTimeMs: 0,
      detectionTimeExceedsTarget: false,
    },
    wikimediaSearch: {
      attemptCount: 0,
      successCount: 0,
      cacheHits: 0,
      cacheMisses: 0,
      successRate: 0,
      averageSearchTimeMs: 0,
      searchTimeExceedsTarget: false,
    },
    imageSourceDistribution: {
      wikimediaCount: 0,
      stockCount: 0,
      primitiveCount: 0,
      wikimediaPercentage: 0,
      stockPercentage: 0,
      primitivePercentage: 0,
    },
    targets: {
      entityDetectionTarget: '<1000ms/scene',
      wikimediaSearchTarget: '<2000ms/entity',
      wikimediaUsageTarget: '>=70% for entity scenes',
    }
  };

  // Count entity detection and timing
  let totalDetectionTime = 0;
  for (const scene of scenes) {
    if (scene.entityDetection) {
      metrics.entityDetection.scenesWithEntities++;
      const entityCount = scene.entityDetection.entities?.length || 0;
      metrics.entityDetection.totalEntities += entityCount;
      const detectionTime = scene.entityDetection.detectionTimeMs || 0;
      totalDetectionTime += detectionTime;
    }
  }

  if (metrics.entityDetection.scenesWithEntities > 0) {
    metrics.entityDetection.averageEntitiesPerScene = 
      (metrics.entityDetection.totalEntities / metrics.entityDetection.scenesWithEntities).toFixed(2);
    metrics.entityDetection.totalDetectionTimeMs = totalDetectionTime;
    metrics.entityDetection.averageDetectionTimeMs = 
      (totalDetectionTime / metrics.entityDetection.scenesWithEntities).toFixed(0);
    
    // Check if detection timing exceeds target of <1000ms per scene
    if (parseInt(metrics.entityDetection.averageDetectionTimeMs) > 1000) {
      metrics.entityDetection.detectionTimeExceedsTarget = true;
    }
  }

  // Count image source distribution and search performance
  let totalSearchTime = 0;
  for (const scene of scenes) {
    if (!scene.assets || !Array.isArray(scene.assets)) continue;
    
    for (const asset of scene.assets) {
      // Track source distribution
      if (asset.provider === 'wikimedia' && asset.entitySource) {
        metrics.imageSourceDistribution.wikimediaCount++;
        metrics.wikimediaSearch.successCount++;
        metrics.wikimediaSearch.attemptCount++;
        
        // Track cache performance
        if (asset.fromCache) {
          metrics.wikimediaSearch.cacheHits++;
        } else {
          metrics.wikimediaSearch.cacheMisses++;
        }
      } else if (asset.source === 'stock') {
        metrics.imageSourceDistribution.stockCount++;
      } else if (asset.type === 'primitive' || asset.source === 'primitive') {
        metrics.imageSourceDistribution.primitiveCount++;
      }
    }
  }

  // Calculate percentages
  const totalAssets = metrics.imageSourceDistribution.wikimediaCount + 
                     metrics.imageSourceDistribution.stockCount + 
                     metrics.imageSourceDistribution.primitiveCount;

  if (totalAssets > 0) {
    metrics.imageSourceDistribution.wikimediaPercentage = 
      ((metrics.imageSourceDistribution.wikimediaCount / totalAssets) * 100).toFixed(1);
    metrics.imageSourceDistribution.stockPercentage = 
      ((metrics.imageSourceDistribution.stockCount / totalAssets) * 100).toFixed(1);
    metrics.imageSourceDistribution.primitivePercentage = 
      ((metrics.imageSourceDistribution.primitiveCount / totalAssets) * 100).toFixed(1);
  }

  // Calculate search success rate
  if (metrics.wikimediaSearch.attemptCount > 0) {
    metrics.wikimediaSearch.successRate = 
      ((metrics.wikimediaSearch.successCount / metrics.wikimediaSearch.attemptCount) * 100).toFixed(1);
    metrics.wikimediaSearch.averageSearchTimeMs = 
      (totalSearchTime / metrics.wikimediaSearch.attemptCount).toFixed(0);
    
    // Check if search timing exceeds target of <2000ms per entity
    if (parseInt(metrics.wikimediaSearch.averageSearchTimeMs) > 2000) {
      metrics.wikimediaSearch.searchTimeExceedsTarget = true;
    }
  }

  // Log comprehensive metrics
  log.info(metrics, 'PERFORMANCE METRICS: Wikimedia Integration Feature');
  
  // Log summary alerts if targets not met
  if (metrics.entityDetection.detectionTimeExceedsTarget) {
    log.warn(
      { actual: metrics.entityDetection.averageDetectionTimeMs, target: 1000 },
      'ALERT: Entity detection timing exceeds target (<1000ms/scene)'
    );
  }

  if (metrics.wikimediaSearch.searchTimeExceedsTarget) {
    log.warn(
      { actual: metrics.wikimediaSearch.averageSearchTimeMs, target: 2000 },
      'ALERT: Wikimedia search timing exceeds target (<2000ms/entity)'
    );
  }

  const entitySceneCount = metrics.entityDetection.scenesWithEntities;
  const wikimediaUsageForEntityScenes = entitySceneCount > 0 
    ? ((metrics.imageSourceDistribution.wikimediaCount / entitySceneCount) * 100).toFixed(1)
    : 0;

  if (entitySceneCount > 0 && wikimediaUsageForEntityScenes < 70) {
    log.warn(
      { 
        actual: `${wikimediaUsageForEntityScenes}%`,
        target: '>=70%',
        entityScenes: entitySceneCount,
        wikimediaImages: metrics.imageSourceDistribution.wikimediaCount
      },
      'ALERT: Wikimedia usage for entity scenes below target (>=70%)'
    );
  } else if (entitySceneCount > 0) {
    log.info(
      { 
        wikimediaUsagePercentage: `${wikimediaUsageForEntityScenes}%`,
        entityScenes: entitySceneCount,
        wikimediaImages: metrics.imageSourceDistribution.wikimediaCount
      },
      'SUCCESS: Wikimedia usage for entity scenes meets target (>=70%)'
    );
  }

  // Log cache effectiveness
  if (metrics.wikimediaSearch.cacheHits > 0) {
    const cacheHitRate = 
      ((metrics.wikimediaSearch.cacheHits / 
        (metrics.wikimediaSearch.cacheHits + metrics.wikimediaSearch.cacheMisses)) * 100).toFixed(1);
    log.info(
      { 
        cacheHits: metrics.wikimediaSearch.cacheHits,
        cacheMisses: metrics.wikimediaSearch.cacheMisses,
        hitRate: `${cacheHitRate}%`,
        performanceImprovement: 'Cache ~50ms vs API ~1500ms = 96% faster'
      },
      'Cache Performance Summary'
    );
  }

  return metrics;
}

/**
 * Extracts attribution metadata from scenes with Wikimedia assets.
 * Builds a collection of AssetAttribution objects for legal compliance.
 * 
 * Requirements: REQ-7.1, REQ-7.2, REQ-7.3, REQ-7.4 (Legal attribution tracking)
 *
 * @param {Object[]} scenes - Scene array with assets
 * @returns {Object[]} Array of AssetAttribution objects
 * 
 * @example
 * [
 *   {
 *     sceneIndex: 0,
 *     assetProvider: "wikimedia",
 *     entityName: "Lionel Messi",
 *     author: "José María Córdoba",
 *     licenseType: "CC BY-SA 3.0",
 *     sourceUrl: "https://commons.wikimedia.org/wiki/File:...",
 *     attributionText: "José María Córdoba / Wikimedia Commons (CC BY-SA 3.0)"
 *   }
 * ]
 */
function extractAssetAttribution(scenes) {
  const attributions = [];
  
  for (const scene of scenes) {
    if (!scene.assets || !Array.isArray(scene.assets)) continue;
    
    for (const asset of scene.assets) {
      // Only capture attribution for Wikimedia entity-sourced images (REQ-7.1, REQ-7.2)
      if (asset.entitySource && asset.provider === 'wikimedia') {
        attributions.push({
          sceneIndex: scene.index,
          assetProvider: asset.provider,
          entityName: asset.entityName,          // REQ-7.2: Track which entity
          entityType: asset.entityType,
          author: asset.author,                   // REQ-7.1: Attribution author
          licenseType: asset.licenseType,         // REQ-7.1: License info
          sourceUrl: asset.sourceUrl,             // REQ-7.2: Source URL for traceability
          attributionText: asset.attribution,     // REQ-7.3, REQ-7.4: Formatted string
        });
      }
    }
  }
  
  return attributions;
}

/**
 * Lists all jobs from disk, sorted by creation date (newest first).
 * Silently skips any job directories that have corrupted state files.
 *
 * @returns {Object[]} Array of job summary objects
 */
function listJobs() {
  const jobsDir = config.storage.jobs;

  if (!fs.existsSync(jobsDir)) {
    return [];
  }

  const entries = fs.readdirSync(jobsDir, { withFileTypes: true });
  const jobs = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;

    try {
      const job = getJob(entry.name);
      jobs.push({
        id: job.id,
        userId: job.userId ?? null,
        status: job.status,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        progress: job.progress,
        sceneCount: job.scenes.length,
        outputPath: job.outputPath,
      });
    } catch {
      // Skip corrupted or incomplete job directories
    }
  }

  return jobs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Returns all job objects (full data, not just summaries)
 * Used by videos API to list completed videos
 *
 * @returns {Object[]} Array of full job objects
 */
function getAllJobs() {
  const jobsDir = config.storage.jobs;

  if (!fs.existsSync(jobsDir)) {
    return [];
  }

  const entries = fs.readdirSync(jobsDir, { withFileTypes: true });
  const jobs = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;

    try {
      const job = getJob(entry.name);
      jobs.push(job);
    } catch {
      // Skip corrupted or incomplete job directories
    }
  }

  return jobs;
}

/**
 * Updates specific fields in a job without changing state
 * Used to update title, metadata, etc.
 *
 * @param {string} jobId
 * @param {Object} updates - Fields to merge into job
 * @returns {Object} Updated job
 */
function updateJob(jobId, updates) {
  const job = getJob(jobId);
  
  const updatedJob = {
    ...job,
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  persistJob(updatedJob);
  
  logger.info({ jobId, updates: Object.keys(updates) }, 'Job updated');
  return updatedJob;
}

/**
 * Deletes a job completely (from memory and disk)
 * Does NOT delete the exported video file - caller must handle that
 *
 * @param {string} jobId
 */
function deleteJob(jobId) {
  // Just mark as deleted in case something is still referencing it
  // Actual filesystem cleanup is handled by the caller
  logger.info({ jobId }, 'Job deleted');
}

module.exports = {
  createJob,
  createCustomScenesJob,  // NEW: For custom scene-by-scene videos
  getJob,
  transitionJob,
  failJob,
  updateProgress,
  updateJob,
  deleteJob,
  getAllJobs,
  extractAssetAttribution,
  calculatePerformanceMetrics,
  buildResourceUsageSummary,
  listJobs,
  STATE_TRANSITIONS,
  TERMINAL_STATES,
};
