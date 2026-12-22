'use strict';

const path = require('path');
const config = require('../../config');
const logger = require('../../lib/logger');
const jobManager = require('../../jobs/job.manager');
const { runPipeline } = require('../../jobs/pipeline');
const { generateScript } = require('../scriptwriter/script-writer.service');
const { createStore } = require('./batch.store');
const { createBatchRunner } = require('./batch.runner');

let singleton = null;

/** Lazily wires the real collaborators (config, Gemini, pipeline). */
function getBatchService() {
  if (singleton) return singleton;
  const store = createStore(path.join(config.storage.root, 'batches'));
  const runner = createBatchRunner({
    store,
    log: logger.child({ component: 'batch' }),
    concurrency: config.batch.concurrency,
    maxAttempts: config.batch.maxAttempts,
    generateScript: (input, log) => generateScript(input, config.gemini.apiKey, log),
    // Zero-config job: the pipeline derives style, voice and visuals from the script.
    createJob: (script, settings, userId) =>
      jobManager.createJob(
        script,
        settings.voiceModel || null,
        'documentary',
        settings.ttsProvider || config.tts.provider,
        true, false, null, null, null, null,
        userId,
        { autoMode: true, autoApprove: true },
      ),
    runPipeline,
    getJob: (id) => jobManager.getJob(id),
  });
  singleton = { store, runner };
  return singleton;
}

module.exports = { getBatchService };
