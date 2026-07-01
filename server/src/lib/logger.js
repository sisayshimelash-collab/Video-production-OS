'use strict';

const pino = require('pino');
const config = require('../config');

/**
 * Application logger.
 *
 * Usage:
 *   const logger = require('../lib/logger');
 *   logger.info('Server started');
 *   logger.error({ err }, 'Something went wrong');
 *
 * For job-scoped logging, create a child logger:
 *   const log = logger.child({ jobId });
 *   log.info({ stage: 'parsing' }, 'Starting parse');
 *
 * This passes jobId into every log line automatically,
 * making it trivial to filter all logs for a specific job.
 */

const isDevelopment = process.env.NODE_ENV !== 'production';

const logger = pino({
  level: config.logging.level,
  // In development, use pino-pretty for human-readable output.
  // In production, raw JSON is better for log aggregators.
  transport: isDevelopment
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss',
          ignore: 'pid,hostname',
          messageFormat: '{msg}',
        },
      }
    : undefined,
});

module.exports = logger;
