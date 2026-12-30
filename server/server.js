'use strict';

// Config and logger must be the first two requires.
// Config validates all env vars and throws immediately if any are missing.
const config = require('./src/config');
const logger = require('./src/lib/logger');
const app = require('./src/app');
const { validateFFmpeg } = require('./src/services/video/ffmpeg.helper');
const { testConnection } = require('./src/db/connection');
const { runPreflight } = require('./src/lib/preflight');
const fs = require('fs');

// ─── Process-level crash guards ───────────────────────────────────────────────
// Prevent a single unhandled exception or rejected promise from killing the
// server mid-job. Log it and keep running — the pipeline's own try/catch
// will mark the job as FAILED via jobManager.failJob().

process.on('uncaughtException', (err) => {
  logger.error({ err: err.message, stack: err.stack }, 'Uncaught exception — server kept alive');
});

process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  const stack = reason instanceof Error ? reason.stack : undefined;
  logger.error({ err: msg, stack }, 'Unhandled promise rejection — server kept alive');
});

async function start() {
  // --- Pre-flight checks ---

  // Ensure all storage directories exist
  fs.mkdirSync(config.storage.jobs, { recursive: true });
  fs.mkdirSync(config.storage.cache.assets, { recursive: true });
  fs.mkdirSync(config.storage.cache.tts, { recursive: true });
  fs.mkdirSync(config.storage.exports, { recursive: true });

  logger.info({ storageRoot: config.storage.root }, 'Storage directories ready');

  // Test MySQL database connection
  try {
    await testConnection();
    logger.info('MySQL database connection validated');
  } catch (err) {
    logger.warn({ err: err.message }, 'MySQL connection failed — niche management will be unavailable');
    // Don't exit - allow server to run without niche management
  }

  // Validate FFmpeg before accepting any jobs
  try {
    const version = await validateFFmpeg();
    logger.info({ version }, 'FFmpeg validated');
  } catch (err) {
    logger.error({ err: err.message }, 'FFmpeg validation failed — server will not start');
    process.exit(1);
  }

  // Render dependencies: FFmpeg encoders, Chrome, writable storage, the voice provider.
  // Production stops on an error-level problem; development logs it with the fix and carries on.
  const preflight = await runPreflight(config);
  app.locals.preflight = preflight;
  for (const c of preflight.checks) {
    if (c.ok) logger.info({ check: c.name }, c.message);
    else logger[c.level === 'error' ? 'error' : 'warn']({ check: c.name, fix: c.fix }, c.message);
  }
  if (!preflight.ok && process.env.NODE_ENV === 'production') {
    logger.error({ errors: preflight.errors.map((e) => e.name) }, 'Pre-flight failed — server will not start in production');
    process.exit(1);
  }

  // Log active providers
  logger.info({ provider: config.tts.provider }, 'TTS provider configured');
  logger.info(
    {
      pexels: !!config.assets.pexels.apiKey,
      unsplash: !!config.assets.unsplash.accessKey,
    },
    'Asset providers configured'
  );

  // --- Start server ---
  const { port } = config.server;
  app.listen(port, () => {
    logger.info({ port }, `Video Production OS server running on http://localhost:${port}`);
    logger.info('Ready to accept jobs. POST /api/jobs to start.');
    // Resume any batch items that were interrupted by the last shutdown.
    try {
      require('./src/services/batch').getBatchService().runner.recover();
    } catch (err) {
      logger.warn({ err: err.message }, 'Batch queue recovery failed');
    }
  });
}

start().catch((err) => {
  // Catches config validation errors and any other startup failures
  console.error('Fatal startup error:', err.message);
  process.exit(1);
});
