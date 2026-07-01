'use strict';

const logger = require('../../lib/logger');
const {
  VposError,
  ValidationError,
  NotFoundError,
  ParseError,
} = require('../../lib/errors');

/**
 * Global Express error handler.
 * Must be registered LAST, after all routes.
 *
 * Maps VposError subclasses to appropriate HTTP status codes.
 * Always returns a consistent JSON error envelope:
 *
 *   { error: { code: string, message: string } }
 *
 * Never exposes stack traces to the client.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = 500;

  if (err instanceof ValidationError || err instanceof ParseError) {
    status = 400;
  } else if (err instanceof NotFoundError) {
    status = 404;
  } else if (err instanceof VposError) {
    // All other typed VPOS errors are 422 (unprocessable / pipeline failure)
    status = 422;
  }

  // Log server errors at error level, client errors at warn level
  if (status >= 500) {
    logger.error({ err, path: req.path, method: req.method }, err.message);
  } else {
    logger.warn({ code: err.code, path: req.path }, err.message);
  }

  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: err.message || 'An unexpected error occurred',
    },
  });
}

module.exports = errorHandler;
