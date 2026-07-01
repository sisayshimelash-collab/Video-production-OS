'use strict';

/**
 * Base error for all Video Production OS errors.
 * All pipeline errors extend this class so they can be
 * caught and handled uniformly in the pipeline orchestrator.
 */
class VposError extends Error {
  constructor(message, code) {
    super(message);
    this.name = this.constructor.name;
    this.code = code || 'VPOS_ERROR';
    // Maintains proper stack trace in V8
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

/** Thrown when the parser cannot process the input script */
class ParseError extends VposError {
  constructor(message) {
    super(message, 'PARSE_ERROR');
  }
}

/** Thrown when asset providers fail or return no results */
class AssetFetchError extends VposError {
  constructor(message) {
    super(message, 'ASSET_FETCH_ERROR');
  }
}

/** Thrown when TTS generation fails */
class TtsError extends VposError {
  constructor(message) {
    super(message, 'TTS_ERROR');
  }
}

/** Thrown when FFmpeg rendering fails */
class RenderError extends VposError {
  constructor(message) {
    super(message, 'RENDER_ERROR');
  }
}

/** Thrown on invalid API request input */
class ValidationError extends VposError {
  constructor(message) {
    super(message, 'VALIDATION_ERROR');
  }
}

/** Thrown when a job is not found */
class NotFoundError extends VposError {
  constructor(message) {
    super(message, 'NOT_FOUND');
  }
}

module.exports = {
  VposError,
  ParseError,
  AssetFetchError,
  TtsError,
  RenderError,
  ValidationError,
  NotFoundError,
};
