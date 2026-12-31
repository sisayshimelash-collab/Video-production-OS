"use strict";

const path = require("path");
const fs = require("fs");
const logger = require("../lib/logger");
const config = require("../config");
const jobManager = require("./job.manager");
const { getModeConfig } = require("../config/modes.config");
const { parseScript } = require("../services/parser/parser.service");
const { enrichScenesWithGemini, enrichScenesWithGeminiTwoPass } = require("../services/parser/gemini.service");
const { analyzeNarrative } = require("../services/narrative/narrative.service");
const {
  batchDetectEntities,
} = require("../services/entity/entity-detector.service");
const {
  fetchAllSceneAssets,
} = require("../services/resource/resource.service");
const { generateAllSceneAudio } = require("../services/tts/tts.service");
const { renderVideo } = require("../services/video/video.service");
const { selectMusicForJob } = require("../services/music/music-selector.service");
const { assignVoicesToScenes } = require("../services/voice/voice-assignment.service");
const voicePoolModel = require("../models/voice-pool.model");
const aiGeneration = require("../services/image-gen/ai-generation.service"); // NEW: AI image generation
const { paceToShotSeconds } = require("../services/shots/shot-planner");
const { generateCreativeBrief } = require("../services/brief/creative-brief.service");
const { defaultFishVoice } = require("../services/voice/voice-catalog");
const { buildCredits } = require("../services/quotes/credits");
const { generateMetadata } = require("../services/metadata/metadata.service");
const { resolveStyle } = require("../services/editing/edit-style");
const { generateScriptProfile } = require("../services/profile/script-profile.service");
const { buildGuidance, applyProfileToBrief } = require("../services/profile/profile-strategy");
const { generateThumbnail } = require("../services/thumbnail/thumbnail.service");

/**
 * Pipeline Orchestrator — AUDIO-FIRST ARCHITECTURE
 *
 * Stage flow:
 *   CREATED → PARSING → GENERATING_VOICE → FETCHING_ASSETS → RENDERING → COMPLETE
 *
 * PARSING stage (expanded):
 *   1. parseScript()             — split script into scenes, build local visual prompts
 *   2. enrichScenesWithGemini()  — ONE Gemini call replaces all visualPrompts with
 *                                  context-aware queries (falls back silently if unavailable)
 *   3. batchDetectEntities()     — Detect named entities (people, places, orgs, events) in scenes
 *                                  to enable intelligent Wikimedia Commons routing
 *
 * GENERATING_VOICE stage (NEW POSITION):
 *   1. Generate TTS audio for all scenes
 *   2. Extract ACTUAL duration from each audio file using ffprobe
 *   3. Store actualDuration in each scene (this becomes the source of truth)
 *
 * FETCHING_ASSETS stage:
 *   - Fetches visual assets knowing the exact duration needed
 *   - Can optimize asset selection based on actualDuration
 *   - Routes entity scenes to Wikimedia Commons for real images
 *
 * RENDERING stage:
 *   - Renders SILENT video clips using scene.actualDuration
 *   - Assembles final video by muxing silent clips with audio
 *   - Perfect sync because video frames = actualDuration × fps
 */
async function runPipeline(jobId) {
  const log = logger.child({ jobId });
  
  // Get job to access video mode configuration
  let initialJob = jobManager.getJob(jobId);
  
  // ═══════════════════════════════════════════════════════════════
  // CUSTOM SCENES MODE - Simplified Pipeline
  // ═══════════════════════════════════════════════════════════════
  if (initialJob.customScenes === true) {
    log.info({ 
      sceneCount: initialJob.scenes.length,
      customScenes: true 
    }, "Custom scenes pipeline started");
    
    // Skip: PARSING, KEYWORD_REVIEW, FETCHING_ASSETS
    // Run: GENERATING_VOICE → RENDERING → COMPLETE
    
    try {
      // --- Stage 1: TTS Generation ---
      jobManager.transitionJob(jobId, "GENERATING_VOICE", {
        progress: { 
          stage: "generating_voice", 
          percent: 0, 
          message: "Generating narration for custom scenes..." 
        }
      });
      
      const job = jobManager.getJob(jobId);
      const modeConfig = getModeConfig('documentary'); // Use default mode config
      
      const scenesWithAudio = await generateAllSceneAudio(
        job.scenes,
        jobId,
        log,
        (progress) => jobManager.updateProgress(jobId, progress),
        job.voiceModel || null,
        modeConfig,
        job.ttsProvider || null
      );
      
      // Move uploaded files to job directory and extract video durations
      for (const scene of scenesWithAudio) {
        if (scene.customAsset) {
          const sourcePath = path.join(config.storage.root, scene.customAsset.filePath);
          const targetDir = path.join(config.storage.jobs, jobId, 'assets');
          const fileName = `scene-${scene.index}.${scene.customAsset.fileType === 'video' ? 'mp4' : 'jpg'}`;
          const targetPath = path.join(targetDir, fileName);
          
          // Copy file to job directory
          if (fs.existsSync(sourcePath)) {
            fs.copyFileSync(sourcePath, targetPath);
            
            // For videos, extract actual duration to enable looping
            let videoDuration = null;
            if (scene.customAsset.fileType === 'video') {
              try {
                const { getVideoDuration } = require('../services/video/video.service');
                videoDuration = await getVideoDuration(targetPath, log);
                log.info({ 
                  sceneIndex: scene.index, 
                  videoDuration,
                  audioDuration: scene.actualDuration 
                }, 'Custom video duration extracted');
              } catch (err) {
                log.warn({ sceneIndex: scene.index, error: err.message }, 'Failed to extract video duration, will assume full length');
              }
            }
            
            // Update scene with new path, duration, and video editing options
            scene.assets = [{
              type: scene.customAsset.fileType,
              localPath: targetPath,
              source: 'custom_upload',
              duration: videoDuration,  // ← CRITICAL: This enables looping if video < audio
              // Video editing options (passed through from client)
              speed: scene.customAsset.speed || 1.0,
              trimStart: scene.customAsset.trimStart || 0,
              trimEnd: scene.customAsset.trimEnd || null
            }];
          } else {
            log.warn({ sceneIndex: scene.index, sourcePath }, 'Custom asset file not found');
            scene.assets = []; // Will use black background
          }
        }
      }
      
      jobManager.transitionJob(jobId, "RENDERING", {
        scenes: scenesWithAudio,
        progress: {
          stage: "rendering",
          percent: 0,
          message: "Rendering custom video...",
        },
      });
      
      // --- Stage 2: Rendering ---
      const jobForRendering = jobManager.getJob(jobId);
      
      const outputPath = await renderVideo(
        jobForRendering.scenes,
        jobId,
        log,
        (progress) => jobManager.updateProgress(jobId, progress),
        modeConfig,
        null // No background music for custom scenes
      );
      
      jobManager.transitionJob(jobId, "COMPLETE", {
        outputPath,
        scenes: jobForRendering.scenes,
        progress: { stage: "complete", percent: 100, message: "Custom video ready!" },
      });
      
      // Save to database
      try {
        const fs = require('fs');
        const videoModel = require('../models/video.model');
        
        const videoPath = outputPath;
        const stats = fs.existsSync(videoPath) ? fs.statSync(videoPath) : null;
        
        if (stats && jobForRendering.userId) {
          const totalDuration = jobForRendering.scenes.reduce((sum, scene) => {
            return sum + (scene.actualDuration || scene.estimatedDuration || 0);
          }, 0);
          
          const title = 'Custom Video - ' + new Date().toLocaleDateString();
          
          await videoModel.createVideo({
            jobId: jobId,
            userId: jobForRendering.userId,
            title: title,
            script: 'Custom scene-by-scene video',
            videoMode: 'custom',
            voiceModel: jobForRendering.voiceModel,
            fileSize: stats.size,
            durationSeconds: Math.round(totalDuration),
            nicheId: null,
            nicheName: null
          });
          
          log.info({ jobId, userId: jobForRendering.userId }, 'Custom video saved to database');
        }
      } catch (dbErr) {
        log.error({ jobId, error: dbErr.message }, 'Failed to save custom video to database');
      }
      
      log.info({ outputPath, sceneCount: jobForRendering.scenes.length }, "Custom scenes pipeline complete");
      return;
      
    } catch (err) {
      log.error({ err }, "Custom scenes pipeline failed");
      jobManager.failJob(jobId, err);
      return;
    }
  }
  
  // ═══════════════════════════════════════════════════════════════
  // STANDARD SCRIPT-BASED MODE (EXISTING)
  // ═══════════════════════════════════════════════════════════════
  
  // ═══════════════════════════════════════════════════════════════
  // ZERO-CONFIG: derive a creative brief from the script
  // (replaces niches / hand-written prompts / manual mode+voice choice).
  // Only runs once, on a fresh job. Never fails the pipeline.
  // ═══════════════════════════════════════════════════════════════
  if (initialJob.autoMode === true && !initialJob.brief && initialJob.status === 'CREATED') {
    const brief = await generateCreativeBrief(initialJob.script, config.gemini?.apiKey || '', log);
    const updates = { brief };

    // Only fill what the user did not set explicitly.
    if (brief.videoMode) updates.videoMode = brief.videoMode;
    if (!initialJob.customPrompt) updates.customPrompt = brief.keywordGuidance;
    const effectiveProvider = initialJob.ttsProvider || config.tts.provider;
    if (!initialJob.voiceModel) {
      if (effectiveProvider === 'edge-tts') updates.voiceModel = brief.voice;
      else if (effectiveProvider === 'fish-audio') updates.voiceModel = defaultFishVoice(brief.presetId);
    }

    jobManager.updateJob(jobId, updates);
    initialJob = jobManager.getJob(jobId);
    log.info(
      { presetId: brief.presetId, videoMode: brief.videoMode, voice: updates.voiceModel || initialJob.voiceModel, captionStyle: brief.captionStyle },
      'Zero-config brief applied'
    );
  }

  const modeConfig = getModeConfig(initialJob.videoMode || 'documentary');
  
  log.info({ videoMode: initialJob.videoMode, modeConfig: modeConfig.label }, "Pipeline started with video mode");

  // If resuming from KEYWORD_REVIEW, skip parsing stage
  if (initialJob.status === 'KEYWORD_REVIEW') {
    log.info({ 
      sceneCount: initialJob.scenes.length,
      sampleKeywords: initialJob.scenes[0]?.searchKeywords 
    }, "Resuming pipeline from KEYWORD_REVIEW - using approved keywords");
    
    // Important: Preserve the edited scenes when transitioning
    jobManager.transitionJob(jobId, "GENERATING_VOICE", {
      scenes: initialJob.scenes, // ← Preserve edited keywords!
      narrativeContext: initialJob.narrativeContext, // ← Preserve narrative context
      progress: {
        stage: "generating_voice",
        percent: 0,
        message: "Generating narration...",
      },
    });
    // Continue to GENERATING_VOICE stage below
  } else {
    // --- Stage 1: PARSING + PROMPT ENRICHMENT ---
    try {
    const job = jobManager.transitionJob(jobId, "PARSING", {
      progress: { stage: "parsing", percent: 0, message: "Parsing script..." },
      modeConfig, // Store mode config in job for downstream access
    });

    // Step 1a: Parse script into scenes with local visual prompts
    const manifest = parseScript(job.script);
    log.info({ sceneCount: manifest.scenes.length }, "Script parsed");

    jobManager.updateProgress(jobId, {
      stage: "parsing",
      percent: 20,
      message: "Analyzing narrative structure...",
    });

    // Step 1b: NARRATIVE INTELLIGENCE - Analyze complete script structure
    // This provides context for all downstream decisions
    const narrativeContext = await analyzeNarrative(
      job.script,
      manifest.scenes,
      config.gemini?.apiKey || "",
      log
    );

    jobManager.updateProgress(jobId, {
      stage: "parsing",
      percent: 40,
      message: "Generating visual search queries...",
    });

    // Step 1b+: SCRIPT PROFILE (zero-config jobs): read the script's form and each scene's visual
    // intent, then adapt guidance, caption style and pace. Never fails the pipeline.
    let scriptProfile = null;
    if (job.autoMode === true && config.features?.adaptiveProfile !== false) {
      try {
        scriptProfile = await generateScriptProfile(job.script, manifest.scenes, config.gemini?.apiKey || "", log);
        const guidance = buildGuidance(scriptProfile);
        const brief = job.brief ? applyProfileToBrief(job.brief, scriptProfile) : job.brief;
        // Append to the brief's own guidance only. A prompt the user wrote themselves is respected as-is.
        const promptIsDerived = !job.customPrompt || job.customPrompt === (job.brief && job.brief.keywordGuidance);
        if (promptIsDerived) job.customPrompt = [job.customPrompt, guidance].filter(Boolean).join("\n\n") || null;
        job.brief = brief;
        const byIndex = new Map(scriptProfile.scenes.map((s) => [s.index, s]));
        manifest.scenes = manifest.scenes.map((sc, i) => {
          const p = byIndex.get(sc.index != null ? sc.index : i);
          return p ? { ...sc, intent: p.intent, intentSubject: p.subject || null, intentConfidence: p.confidence } : sc;
        });
        jobManager.updateJob(jobId, { scriptProfile, brief });
      } catch (err) {
        log.warn({ err: err.message }, "Script profile step failed - continuing without it");
      }
    }

    // Step 1c: Enrich all scene visual prompts in one Gemini call
    // Now with narrative context to improve prompt quality
    // Falls back to local prompts silently if Gemini is unavailable
    // 
    // TWO-PASS MODE: Feature flag for gradual rollout of improved keyword generation
    const USE_TWO_PASS_KEYWORDS = process.env.ENABLE_TWO_PASS_KEYWORDS === 'true' || false;
    
    // Pass custom prompt to Gemini if provided
    const customPromptInstructions = job.customPrompt || null; // includes script-profile guidance when available
    
    if (customPromptInstructions) {
      log.info({ 
        customPromptLength: customPromptInstructions.length,
        customPromptPreview: customPromptInstructions.substring(0, 100) + '...'
      }, "🎯 Pipeline - Using custom AI prompt for keyword generation");
      console.log('🎯 Pipeline - Custom prompt:', customPromptInstructions.substring(0, 200));
    } else {
      console.log('⚠️ Pipeline - No custom prompt found in job state');
    }
    
    const enrichedScenes = USE_TWO_PASS_KEYWORDS
      ? await enrichScenesWithGeminiTwoPass(
          job.script,
          manifest.scenes,
          config.gemini?.apiKey || "",
          log,
          narrativeContext,      // Pass narrative context to Gemini
          customPromptInstructions  // Pass custom prompt to Gemini
        )
      : await enrichScenesWithGemini(
          job.script,
          manifest.scenes,
          config.gemini?.apiKey || "",
          log,
          narrativeContext,      // Pass narrative context to Gemini
          customPromptInstructions  // Pass custom prompt to Gemini
        );
    
    if (USE_TWO_PASS_KEYWORDS) {
      log.info({ twoPassMode: true }, "Using TWO-PASS keyword generation (experimental)");
    }

    jobManager.updateProgress(jobId, {
      stage: "parsing",
      percent: 70,
      message: "Detecting named entities...",
    });

    // Step 1d: Entity detection pass - identify real entities (people, places, orgs, events)
    // This enables intelligent routing to Wikimedia Commons for actual images
    // CRITICAL: Entity detection must never fail the pipeline - graceful degradation to stock providers
    // OPTIMIZATION: Skip entity detection entirely if Wikimedia is disabled (saves time and API calls)
    let scenesWithEntities;
    
    if (initialJob.useWikimedia === false) {
      // Wikimedia disabled - skip entity detection entirely
      log.info(
        {
          sceneCount: enrichedScenes.length,
          reason: "wikimedia_disabled",
        },
        "Skipping entity detection - Wikimedia disabled by user"
      );
      
      // Attach empty entityDetection to all scenes
      scenesWithEntities = enrichedScenes.map((scene) => ({
        ...scene,
        entityDetection: {
          entities: [],
          confidence: 0,
          skipped: true,
          reason: "wikimedia_disabled",
        },
      }));
    } else {
      // Wikimedia enabled - perform entity detection
      try {
        const startEntityDetection = Date.now();
        scenesWithEntities = await batchDetectEntities(
          enrichedScenes,
          job.script,
          log,
        );
        const entityDetectionTime = Date.now() - startEntityDetection;

        // Count detected entities for logging
        const totalEntities = scenesWithEntities.reduce((sum, scene) => {
          return sum + (scene.entityDetection?.entities?.length || 0);
        }, 0);

        log.info(
          {
            sceneCount: scenesWithEntities.length,
            totalEntities,
            timeMs: entityDetectionTime,
            avgPerScene: Math.round(entityDetectionTime / scenesWithEntities.length),
          },
          "Entity detection phase completed"
        );
      } catch (err) {
        // Entity detection failed - set empty entityDetection and continue with stock providers
        log.warn(
          {
            err: err.message,
            stack: err.stack,
            sceneCount: enrichedScenes.length,
          },
          "Entity detection failed - continuing with stock providers"
        );

        // Attach empty entityDetection to all scenes to indicate no entities found
        scenesWithEntities = enrichedScenes.map((scene) => ({
          ...scene,
          entityDetection: {
            entities: [],
            detectionTimeMs: 0,
            cached: false,
            error: err.message,
          },
        }));
      }
    }

    // Enrich scenes with narrative context metadata
    const scenesWithNarrative = scenesWithEntities.map((scene, index) => ({
      ...scene,
      // Zero-config: caption style chosen by the creative brief (scene override for the renderer)
      ...((job.brief || initialJob.brief)?.captionStyle ? { captionStyle: (job.brief || initialJob.brief).captionStyle } : {}),
      ...(initialJob.brief?.presetId ? { presetId: initialJob.brief.presetId } : {}),
      narrativeContext: {
        position: narrativeContext.structure[index].narrativePosition,
        phase: narrativeContext.structure[index].narrativePhase,
        emotionalIntensity: narrativeContext.emotionalFlow[index].emotionalIntensity
      }
    }));

    // ZERO-CONFIG: auto-approve — go straight to narration, no human checkpoint.
    if (initialJob.autoApprove === true) {
      jobManager.transitionJob(jobId, "GENERATING_VOICE", {
        scenes: scenesWithNarrative,
        narrativeContext: narrativeContext.themes,
        progress: { stage: "generating_voice", percent: 0, message: "Generating narration..." },
      });
      log.info({ sceneCount: scenesWithNarrative.length }, "Keywords auto-approved (zero-config) - continuing");
    } else {
    // KEYWORD REVIEW CHECKPOINT - Pause for user approval
    // User can review and edit keywords before assets are fetched
    jobManager.transitionJob(jobId, "KEYWORD_REVIEW", {
      scenes: scenesWithNarrative,
      narrativeContext: narrativeContext.themes, // Store themes at job level
      progress: {
        stage: "keyword_review",
        percent: 100,
        message: "Keywords ready for review",
      },
    });

    // Pipeline pauses here - user must approve/edit via PATCH /api/jobs/:id/keywords
    // The endpoint will transition to GENERATING_VOICE and call runPipeline again
    log.info({ sceneCount: scenesWithNarrative.length }, "Pipeline paused at KEYWORD_REVIEW - waiting for user approval");
    return;
    }
    } catch (err) {
      log.error({ err }, "Pipeline failed at PARSING stage");
      jobManager.failJob(jobId, err);
      return;
    }
  }

  // --- Stage 2: GENERATING VOICE (MOVED BEFORE ASSETS) ---
  let scenesWithAudio;
  try {
    const job = jobManager.getJob(jobId);

    // Check if niche has multi-voice setup
    // No niche (zero-config) => no voice pool; skip the DB lookup entirely.
    const hasMultiVoice = job.nicheId ? await voicePoolModel.hasMultiVoiceSetup(job.nicheId) : false;
    
    let scenesForAudio = job.scenes;
    
    if (hasMultiVoice) {
      log.info({ nicheId: job.nicheId }, 'Multi-voice setup detected - assigning voices to scenes');
      
      // Assign voices based on role detection
      scenesForAudio = await assignVoicesToScenes(job.scenes, job.nicheId, { log });
      
      // Update job with voice assignments
      jobManager.updateJob(jobId, { scenes: scenesForAudio });
      
      // Log assignment summary
      const roleCount = scenesForAudio.filter(s => s.detectedRole).length;
      log.info(
        { 
          totalScenes: scenesForAudio.length,
          scenesWithRoles: roleCount,
          scenesWithoutRoles: scenesForAudio.length - roleCount
        },
        'Voice assignment complete'
      );
    } else {
      log.info({ nicheId: job.nicheId }, 'Single-voice or legacy setup - using niche default voice');
    }

    scenesWithAudio = await generateAllSceneAudio(
      scenesForAudio,
      jobId,
      log,
      (progress) => jobManager.updateProgress(jobId, progress),
      job.voiceModel || null,   // per-job voice override from the UI
      modeConfig,               // Pass mode config for voice pacing
      job.ttsProvider || null,  // per-job TTS provider from the UI
    );

    jobManager.transitionJob(jobId, "FETCHING_ASSETS", {
      scenes: scenesWithAudio,
      progress: {
        stage: "fetching_assets",
        percent: 0,
        message: "Fetching visual assets...",
      },
    });
  } catch (err) {
    log.error({ err }, "Pipeline failed at GENERATING_VOICE stage");
    jobManager.failJob(jobId, err);
    return;
  }

  // --- Stage 3: FETCHING ASSETS (NOW AFTER AUDIO) ---
  let scenesWithAssets;
  try {
    // BRANCH: AI Image Generation vs Stock Assets vs CHART GENERATION
    if (initialJob.assetSource === 'ai_generated') {
      // AI GENERATION PATH
      log.info({ 
        assetSource: 'ai_generated', 
        characterModel: initialJob.characterModel,
        hasCharacterDescription: !!initialJob.characterDescription 
      }, 'Using AI image generation for assets');

      // Ensure character reference exists once per job
      const characterInfo = await aiGeneration.ensureCharacterReference(initialJob);
      
      if (!characterInfo.seed) {
        throw new Error('Failed to generate character reference for AI image generation');
      }

      // Generate assets for all scenes with progress updates
      let completedCount = 0;
      for (const scene of scenesWithAudio) {
        const asset = await aiGeneration.generateSceneAsset(scene, characterInfo, initialJob);
        
        // Convert AI asset format to renderer-expected format
        // Renderer expects scene.assets = [{ type, localPath }]
        if (asset && asset.path) {
          scene.assets = [{
            type: asset.type || 'image',
            localPath: asset.path,
            source: 'ai_generated',
          }];
        } else {
          log.warn({ sceneIndex: scene.index }, 'AI generation returned no asset for scene');
          scene.assets = []; // Will trigger black frame fallback in renderer
        }
        
        completedCount++;
        jobManager.updateProgress(jobId, {
          stage: "fetching_assets",
          percent: Math.floor((completedCount / scenesWithAudio.length) * 100),
          message: `Generating AI image ${completedCount}/${scenesWithAudio.length}...`,
        });

        // Rate limit protection
        if (completedCount < scenesWithAudio.length) {
          await new Promise(resolve => setTimeout(resolve, 2000)); // 2 second delay
        }
      }

      scenesWithAssets = scenesWithAudio;
      
    } else {
      // STOCK ASSETS PATH - standard flow
      log.info(
        { scenesToFetch: scenesWithAudio.length },
        'Fetching stock assets for all scenes'
      );

      const currentJobForPace = jobManager.getJob(jobId) || initialJob;
      const assetsFromStock = await fetchAllSceneAssets(
        scenesWithAudio,
        jobId,
        log,
        (progress) => jobManager.updateProgress(jobId, progress),
        modeConfig,
        initialJob.useWikimedia,
        initialJob.allowQuoteCards,
        {
          shotSeconds: paceToShotSeconds(currentJobForPace.pace || (currentJobForPace.brief && currentJobForPace.brief.pace)),
          matchMode: currentJobForPace.matchMode || null,
          editStyle: resolveStyle(currentJobForPace.editStyle, currentJobForPace.brief, currentJobForPace.scriptProfile || null),
        },
      );

      scenesWithAssets = assetsFromStock;
      if (assetsFromStock.directorSummary) {
        jobManager.updateJob(jobId, { directorReport: assetsFromStock.directorSummary });
      }
    }

    jobManager.transitionJob(jobId, "RENDERING", {
      scenes: scenesWithAssets,
      progress: {
        stage: "rendering",
        percent: 0,
        message: "Selecting background music...",
      },
    });
  } catch (err) {
    log.error({ err }, "Pipeline failed at FETCHING_ASSETS stage");
    jobManager.failJob(jobId, err);
    return;
  }

  // --- Stage 3.5: SELECT BACKGROUND MUSIC ---
  let musicSelection = null;
  try {
    const job = jobManager.getJob(jobId);
    
    // Select music based on content, niche, narrative, or mode
    musicSelection = await selectMusicForJob(
      {
        contentId: job.contentId || null,
        nicheId: job.nicheId || null,
        userId: job.userId ?? null,
        narrativeContext: musicNarrative(job),
        videoMode: job.videoMode || 'documentary',
      },
      log
    );

    if (musicSelection) {
      log.info(
        {
          musicId: musicSelection.music.id,
          musicName: musicSelection.music.name,
          source: musicSelection.source,
          volume: musicSelection.config.volume,
        },
        'Background music selected'
      );

      // Prepare music config for video renderer
      // Remove leading slash from filePath if present (for cross-platform compatibility)
      const relativeFilePath = musicSelection.music.filePath.replace(/^\//, '');
      const musicPath = require('path').join(
        __dirname,
        '../../..',  // Go to project root
        'server',    // Then into server directory
        relativeFilePath
      );

      log.info({
        dbFilePath: musicSelection.music.filePath,
        relativeFilePath,
        resolvedPath: musicPath,
        fileExists: require('fs').existsSync(musicPath)
      }, 'Music path resolution');

      // Store music selection in job state
      jobManager.updateJob(jobId, {
        musicSelection: {
          id: musicSelection.music.id,
          name: musicSelection.music.name,
          source: musicSelection.source,
          path: musicPath,
          config: musicSelection.config,
        },
      });
    } else {
      log.info('No background music selected - video will render without music');
    }

    jobManager.updateProgress(jobId, {
      stage: "rendering",
      percent: 5,
      message: "Rendering video...",
    });
  } catch (err) {
    log.warn({ err }, 'Music selection failed - continuing without music');
    musicSelection = null;
  }

  // --- Stage 4: RENDERING ---
  try {
    const job = jobManager.getJob(jobId);
    
    // Prepare music config for renderer (null if no music)
    const musicConfig = job.musicSelection
      ? {
          path: job.musicSelection.path,
          volume: job.musicSelection.config.volume,
          fadeIn: job.musicSelection.config.fadeIn,
          fadeOut: job.musicSelection.config.fadeOut,
        }
      : null;

    const outputPath = await renderVideo(
      scenesWithAssets,
      jobId,
      log,
      (progress) => jobManager.updateProgress(jobId, progress),
      modeConfig, // Pass mode config for rendering settings
      musicConfig, // Pass music configuration
    );

    // Extract and store attribution metadata for legal compliance (REQ-7.1, REQ-7.2, REQ-7.3, REQ-7.4)
    const assetAttribution = jobManager.extractAssetAttribution(scenesWithAssets);
    
    // Build resource usage summary for resource visualization (Task 2)
    const resourceUsageSummary = jobManager.buildResourceUsageSummary(scenesWithAssets);
    
    // Credits for the video description: quotations + Wikimedia image attributions
    const { ledger: sourceLedger, text: creditsText } = buildCredits(scenesWithAssets, assetAttribution);

    // YouTube metadata + thumbnail (best effort: never blocks or fails the job)
    let metadata = null;
    let thumbnailPath = null;
    try {
      metadata = await generateMetadata(
        { script: job.script, brief: job.brief, scenes: scenesWithAssets, creditsText },
        config.gemini.apiKey,
        log,
      );
      const thumb = await generateThumbnail({
        scenes: scenesWithAssets,
        text: metadata.thumbnailText,
        presetId: job.brief && job.brief.presetId,
        outPath: path.join(path.dirname(outputPath), "thumbnail.jpg"),
        log,
      });
      thumbnailPath = thumb ? thumb.path : null;
    } catch (err) {
      log.warn({ err: err.message }, "Metadata/thumbnail step failed - continuing without it");
    }

    jobManager.transitionJob(jobId, "COMPLETE", {
      outputPath,
      scenes: scenesWithAssets,
      metadata,
      thumbnailPath,
      sourceLedger,
      creditsText,
      assetAttribution,  // Store attribution metadata for final video output (REQ-7.4)
      resourceUsageSummary,  // Store resource usage summary for frontend visualization (Task 2)
      progress: { stage: "complete", percent: 100, message: "Video ready!" },
    });

    // ═══════════════════════════════════════════════════════════════
    // DATABASE PERSISTENCE: Save video record to database
    // ═══════════════════════════════════════════════════════════════
    try {
      const fs = require('fs');
      const videoModel = require('../models/video.model');
      
      // Get video file stats
      const videoPath = outputPath;
      const stats = fs.existsSync(videoPath) ? fs.statSync(videoPath) : null;
      
      if (stats && job.userId) {
        // Calculate total video duration from all scenes
        const totalDuration = scenesWithAssets.reduce((sum, scene) => {
          return sum + (scene.actualDuration || scene.estimatedDuration || 0);
        }, 0);
        
        // Create title from script (first 50 chars)
        const title = job.script?.substring(0, 50) + (job.script?.length > 50 ? '...' : '') || 'Generated Video';
        
        // Save to database
        await videoModel.createVideo({
          jobId: jobId,
          userId: job.userId,
          title: title,
          script: job.script,
          videoMode: job.videoMode || 'documentary',
          voiceModel: job.voiceModel,
          fileSize: stats.size,
          durationSeconds: Math.round(totalDuration),
          nicheId: job.nicheId || null,
          nicheName: job.nicheName || null
        });
        
        log.info({ 
          jobId, 
          userId: job.userId, 
          fileSize: stats.size,
          durationSeconds: Math.round(totalDuration)
        }, 'Video saved to database');
      } else if (!job.userId) {
        log.warn({ jobId }, 'Cannot save video to database - job has no userId');
      } else {
        log.warn({ jobId, videoPath }, 'Cannot save video to database - video file not found');
      }
    } catch (dbErr) {
      // Don't fail the job if database save fails - video file still exists
      log.error({ 
        jobId, 
        userId: job.userId,
        error: dbErr.message,
        stack: dbErr.stack 
      }, 'Failed to save video to database - video file still available');
    }

    log.info(
      { 
        outputPath, 
        wikimediaImagesCount: assetAttribution.length,
        resourceUsageSummary,  // Log resource usage summary (Task 2)
      }, 
      "Pipeline complete"
    );
  } catch (err) {
    log.error({ err }, "Pipeline failed at RENDERING stage");
    jobManager.failJob(jobId, err);
  }
}

/**
 * The narrative analysis in the shape the music selector needs. The job stores only the themes at the top
 * level; each scene carries its own phase and intensity. Null when no scene was analysed.
 */
function musicNarrative(job) {
  const analysed = (job.scenes || []).map((s) => s.narrativeContext).filter((n) => n && Number.isFinite(n.emotionalIntensity));
  if (!analysed.length) return null;
  return {
    themes: job.narrativeContext || null,
    structure: analysed.map((n) => ({ narrativePhase: n.phase })),
    emotionalFlow: analysed.map((n) => ({ emotionalIntensity: n.emotionalIntensity })),
  };
}

module.exports = { runPipeline, musicNarrative };
