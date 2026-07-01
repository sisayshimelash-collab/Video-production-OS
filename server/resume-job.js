'use strict';

/**
 * resume-job.js
 *
 * Resumes a crashed / stuck pipeline job from wherever it stopped.
 *
 * Usage (from server/ directory):
 *   node resume-job.js upCvFfvjWuFultqzGmXdv
 *
 * What it does:
 *   1. Reads the existing job state.json from disk
 *   2. Detects which scenes already have audio files on disk
 *   3. Generates TTS only for the missing scenes (skips completed ones)
 *   4. Runs FETCHING_ASSETS and RENDERING as normal
 *   5. Marks the job COMPLETE
 *
 * Safe to re-run: already-completed audio files are never re-generated.
 */

const path   = require('path');
const fs     = require('fs');
const config = require('./src/config');
const logger = require('./src/lib/logger');
const jobManager = require('./src/jobs/job.manager');
const { generateSceneAudio }  = require('./src/services/tts/tts.service');
const { fetchAllSceneAssets } = require('./src/services/resource/resource.service');
const { renderVideo }         = require('./src/services/video/video.service');

const JOB_ID = process.argv[2];

if (!JOB_ID) {
  console.error('Usage: node resume-job.js <jobId>');
  process.exit(1);
}

async function resume() {
  const log = logger.child({ jobId: JOB_ID });

  // ── 1. Load existing job ──────────────────────────────────────────────────
  let job;
  try {
    job = jobManager.getJob(JOB_ID);
  } catch (err) {
    console.error(`Job not found: ${JOB_ID}`);
    process.exit(1);
  }

  log.info({ status: job.status, sceneCount: job.scenes.length }, 'Loaded job');

  if (job.status === 'COMPLETE') {
    log.info('Job is already COMPLETE — nothing to do.');
    process.exit(0);
  }

  const scenes = job.scenes;
  if (!scenes || scenes.length === 0) {
    log.error('Job has no scenes — cannot resume. The PARSING stage may not have completed.');
    process.exit(1);
  }

  const voiceModel = job.voiceModel || null;

  // ── 2. Resume / complete TTS stage ───────────────────────────────────────
  log.info('Resuming TTS stage — checking which scenes already have audio...');

  // Force job into GENERATING_VOICE so state machine accepts transitions
  if (!['GENERATING_VOICE', 'FETCHING_ASSETS', 'RENDERING'].includes(job.status)) {
    // If stuck in PARSING we need to force the state
    const raw = JSON.parse(fs.readFileSync(
      path.join(config.storage.jobs, JOB_ID, 'state.json'), 'utf8'
    ));
    raw.status = 'GENERATING_VOICE';
    raw.updatedAt = new Date().toISOString();
    fs.writeFileSync(
      path.join(config.storage.jobs, JOB_ID, 'state.json'),
      JSON.stringify(raw, null, 2),
      'utf8'
    );
    job = jobManager.getJob(JOB_ID);
  }

  const scenesWithAudio = [];
  let generatedCount = 0;
  let skippedCount   = 0;

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const expectedAudioPath = path.join(
      config.storage.jobs, JOB_ID, 'audio', `scene_${scene.index}.mp3`
    );

    // Check if this scene's audio already exists and is non-empty
    if (fs.existsSync(expectedAudioPath) && fs.statSync(expectedAudioPath).size > 0) {
      // Audio already done — re-extract actual duration via ffprobe
      let actualDuration = scene.actualDuration;
      if (!actualDuration || actualDuration <= 0) {
        // Re-measure from file
        try {
          actualDuration = await measureDuration(expectedAudioPath, log);
        } catch {
          actualDuration = scene.durationHint || 5;
        }
      }

      scenesWithAudio.push({
        ...scene,
        audioPath:    expectedAudioPath,
        audioTimings: scene.audioTimings || [],
        actualDuration,
      });
      skippedCount++;

      if ((i + 1) % 10 === 0 || i === scenes.length - 1) {
        log.info(`  Audio check: ${i + 1}/${scenes.length} (${skippedCount} cached, ${generatedCount} generated)`);
      }
      continue;
    }

    // Generate missing audio
    log.info({ sceneIndex: scene.index }, `Generating audio for scene ${scene.index} (${i + 1}/${scenes.length})`);
    try {
      const result = await generateSceneAudio(scene, JOB_ID, log, voiceModel);
      scenesWithAudio.push({
        ...scene,
        audioPath:     result.audioPath,
        audioTimings:  result.timings,
        durationHint:  result.durationSeconds,
        actualDuration: result.actualDuration,
      });
      generatedCount++;
    } catch (err) {
      log.error({ sceneIndex: scene.index, err: err.message }, 'TTS failed for scene — using silence placeholder');
      // Create a 5-second silent MP3 as a fallback so the pipeline can continue
      const silentPath = path.join(config.storage.jobs, JOB_ID, 'audio', `scene_${scene.index}.mp3`);
      await createSilentAudio(silentPath, scene.durationHint || 5, log);
      scenesWithAudio.push({
        ...scene,
        audioPath:     silentPath,
        audioTimings:  [],
        actualDuration: scene.durationHint || 5,
      });
      generatedCount++;
    }
  }

  log.info(
    { total: scenes.length, generated: generatedCount, cached: skippedCount },
    'TTS stage complete'
  );

  // Persist updated scenes to job state
  {
    const raw = JSON.parse(fs.readFileSync(
      path.join(config.storage.jobs, JOB_ID, 'state.json'), 'utf8'
    ));
    raw.scenes    = scenesWithAudio;
    raw.status    = 'FETCHING_ASSETS';
    raw.updatedAt = new Date().toISOString();
    raw.progress  = { stage: 'fetching_assets', percent: 0, message: 'Fetching visual assets...' };
    fs.writeFileSync(
      path.join(config.storage.jobs, JOB_ID, 'state.json'),
      JSON.stringify(raw, null, 2),
      'utf8'
    );
  }

  // ── 3. Fetch assets ───────────────────────────────────────────────────────
  log.info('Starting FETCHING_ASSETS stage...');

  let scenesWithAssets;
  try {
    scenesWithAssets = await fetchAllSceneAssets(
      scenesWithAudio,
      JOB_ID,
      log,
      (p) => {
        if (p.percent % 20 === 0) log.info(p, 'Asset fetch progress');
      }
    );
  } catch (err) {
    log.error({ err: err.message }, 'FETCHING_ASSETS failed');
    process.exit(1);
  }

  // Persist
  {
    const raw = JSON.parse(fs.readFileSync(
      path.join(config.storage.jobs, JOB_ID, 'state.json'), 'utf8'
    ));
    raw.scenes    = scenesWithAssets;
    raw.status    = 'RENDERING';
    raw.updatedAt = new Date().toISOString();
    raw.progress  = { stage: 'rendering', percent: 0, message: 'Rendering video...' };
    fs.writeFileSync(
      path.join(config.storage.jobs, JOB_ID, 'state.json'),
      JSON.stringify(raw, null, 2),
      'utf8'
    );
  }

  // ── 4. Render ─────────────────────────────────────────────────────────────
  log.info('Starting RENDERING stage...');

  let outputPath;
  try {
    outputPath = await renderVideo(
      scenesWithAssets,
      JOB_ID,
      log,
      (p) => {
        if (p.percent % 10 === 0) log.info(p, 'Render progress');
      }
    );
  } catch (err) {
    log.error({ err: err.message }, 'RENDERING failed');
    process.exit(1);
  }

  // ── 5. Mark complete ──────────────────────────────────────────────────────
  const assetAttribution   = jobManager.extractAssetAttribution(scenesWithAssets);
  const resourceUsageSummary = jobManager.buildResourceUsageSummary(scenesWithAssets);

  {
    const raw = JSON.parse(fs.readFileSync(
      path.join(config.storage.jobs, JOB_ID, 'state.json'), 'utf8'
    ));
    raw.status              = 'COMPLETE';
    raw.updatedAt           = new Date().toISOString();
    raw.outputPath          = outputPath;
    raw.scenes              = scenesWithAssets;
    raw.assetAttribution    = assetAttribution;
    raw.resourceUsageSummary = resourceUsageSummary;
    raw.progress            = { stage: 'complete', percent: 100, message: 'Video ready!' };
    raw.error               = null;
    fs.writeFileSync(
      path.join(config.storage.jobs, JOB_ID, 'state.json'),
      JSON.stringify(raw, null, 2),
      'utf8'
    );
  }

  log.info({ outputPath }, '✓ Job resumed and completed successfully');
  console.log(`\n✓ Done! Video saved to: ${outputPath}\n`);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Measures audio duration via ffprobe (mirrors tts.service implementation).
 */
function measureDuration(audioPath, log) {
  const { spawn } = require('child_process');
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      audioPath,
    ]);
    let out = '';
    proc.stdout.on('data', d => { out += d.toString(); });
    proc.on('close', code => {
      if (code !== 0) return reject(new Error(`ffprobe failed on ${audioPath}`));
      const d = parseFloat(out.trim());
      if (isNaN(d) || d <= 0) return reject(new Error(`Invalid duration: ${out}`));
      resolve(d);
    });
    proc.on('error', reject);
  });
}

/**
 * Creates a silent MP3 of the given duration using FFmpeg lavfi nullsrc.
 * Used when TTS fails for a scene so the render can still complete.
 */
async function createSilentAudio(destPath, durationSecs, log) {
  const { spawn } = require('child_process');
  const { runFFmpeg } = require('./src/services/video/ffmpeg.helper');
  await runFFmpeg([
    '-y',
    '-f', 'lavfi',
    '-i', `anullsrc=r=44100:cl=mono`,
    '-t', String(durationSecs),
    '-acodec', 'libmp3lame',
    '-q:a', '4',
    destPath,
  ], log);
  log.info({ destPath, durationSecs }, 'Silent audio placeholder created');
}

resume().catch(err => {
  console.error('Resume failed:', err.message);
  console.error(err.stack);
  process.exit(1);
});
