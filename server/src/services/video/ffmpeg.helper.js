'use strict';

const { spawn } = require('child_process');
const config = require('../../config');
const { RenderError } = require('../../lib/errors');

/**
 * FFmpeg Helper
 *
 * Wraps FFmpeg child_process calls with:
 *   - Full stderr capture (for error reporting)
 *   - Structured logging of the exact command run
 *   - Typed error on non-zero exit
 *
 * All FFmpeg command construction lives in video.service.js.
 * This module only handles execution.
 */

/**
 * Executes an FFmpeg command with the given arguments.
 *
 * @param {string[]} args  - FFmpeg CLI arguments (not including the 'ffmpeg' binary itself)
 * @param {Object} log     - Child logger with jobId context
 * @returns {Promise<void>}
 * @throws {RenderError}
 */
function runFFmpeg(args, log) {
  return new Promise((resolve, reject) => {
    const ffmpegPath = config.ffmpeg.path;

    log.debug({ cmd: `${ffmpegPath} ${args.join(' ')}` }, 'Running FFmpeg');

    const proc = spawn(ffmpegPath, args, { windowsHide: true });

    let stderr = '';

    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    proc.stdout.on('data', (data) => {
      // FFmpeg writes most output to stderr, stdout is typically empty
      log.debug({ stdout: data.toString() }, 'FFmpeg stdout');
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        // Include last 800 chars of stderr in the error — enough for diagnosis
        const stderrSnippet = stderr.slice(-800).trim();
        log.error({ code, stderr: stderrSnippet }, 'FFmpeg exited with non-zero code');
        reject(
          new RenderError(
            `FFmpeg exited with code ${code}.\n\nFFmpeg output:\n${stderrSnippet}`
          )
        );
      }
    });

    proc.on('error', (err) => {
      if (err.code === 'ENOENT') {
        reject(
          new RenderError(
            `FFmpeg not found at path: "${ffmpegPath}". ` +
              'Set VPOS_FFMPEG_PATH in your .env or add ffmpeg to your system PATH.'
          )
        );
      } else {
        reject(new RenderError(`Failed to start FFmpeg: ${err.message}`));
      }
    });
  });
}

/**
 * Validates that FFmpeg is accessible by running `ffmpeg -version`.
 * Called at server startup to fail fast on misconfiguration.
 *
 * @returns {Promise<string>} FFmpeg version string
 * @throws {RenderError}
 */
function validateFFmpeg() {
  return new Promise((resolve, reject) => {
    const proc = spawn(config.ffmpeg.path, ['-version'], { windowsHide: true });
    let output = '';

    proc.stdout.on('data', (d) => { output += d.toString(); });
    proc.stderr.on('data', (d) => { output += d.toString(); });

    proc.on('close', (code) => {
      if (code === 0) {
        const versionLine = output.split('\n')[0];
        resolve(versionLine);
      } else {
        reject(new RenderError(`FFmpeg validation failed (exit code ${code})`));
      }
    });

    proc.on('error', (err) => {
      if (err.code === 'ENOENT') {
        reject(
          new RenderError(
            `FFmpeg binary not found at: "${config.ffmpeg.path}". ` +
              'Run: winget install Gyan.FFmpeg  (then restart your terminal)'
          )
        );
      } else {
        reject(new RenderError(`FFmpeg check failed: ${err.message}`));
      }
    });
  });
}

module.exports = { runFFmpeg, validateFFmpeg };
