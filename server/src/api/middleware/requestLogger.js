'use strict';

const logger = require('../../lib/logger');

/**
 * Request logger middleware.
 * Logs every incoming request with method, path, status code, and duration.
 * Uses pino for structured JSON output.
 */
function requestLogger(req, res, next) {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

    logger[level](
      {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: duration,
      },
      `${req.method} ${req.path} → ${res.statusCode} (${duration}ms)`
    );
  });

  next();
}

module.exports = requestLogger;
