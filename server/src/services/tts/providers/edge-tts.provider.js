'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const config = require('../../../config');
const { TtsError } = require('../../../lib/errors');

/**
 * edge-tts TTS Provider
 *
 * Uses Microsoft Edge's neural TTS engine via the free `edge-tts` Python CLI.
 * No API key required. Requires: pip install edge-tts
 *
 * Produces:
 *   - An MP3 audio file at destPath
 *   - Word-level timing data parsed from a VTT subtitle file
 *
 * CLI used:
 *   python -m edge_tts
 *     --voice  en-US-BrianNeural
 *     --rate=+5%
 *     --volume=+0%
 *     --text   "..."
 *     --write-media  scene_0.mp3
 *     --write-subtitles scene_0.vtt
 *
 * ── Negative value fix (--rate=VALUE syntax) ────────────────────────────────
 *
 * `--rate` and `--volume` are passed to the CLI as single `flag=value` tokens
 * (e.g. `--rate=-5%`) rather than two separate array elements
 * (`'--rate', '-5%'`).
 *
 * This matters because Python's argparse treats any array element starting
 * with `-` as a potential new flag. When `--rate` and its value are two
 * separate elements and the value is negative (e.g. "-5%"), argparse sees
 * `--rate` followed by something that looks like a new option (`-5`) and
 * rejects it with: "argument --rate: expected one argument" — even though a
 * value was in fact supplied.
 *
 * Using `--rate=-5%` as a single token sidesteps this ambiguity entirely,
 * since argparse never has to guess whether the next token is a flag or a
 * value. This is required because VPOS_EDGE_TTS_RATE is commonly set to a
 * negative value (e.g. "-5%") for slower, more natural narration pacing, and
 * per-scene dynamic rate adjustments (e.g. slower delivery on emotional-peak
 * scenes) will also commonly be negative.
 *
 * ── Pacing Sanitizer ────────────────────────────────────────────────────────
 *
 * applyPacingPunctuation() is run on the raw scene text BEFORE it is handed
 * to the CLI. It injects breathing pauses by inserting ", ..." after commas
 * and " -- " for colons / introductory clauses. This exploits the Microsoft
 * neural prosody model's sensitivity to punctuation cadence — commas followed
 * by ellipsis tokens force a longer voiced breath; em-dash sequences trigger
 * a distinct drop in local frequency before the next phrase.
 *
 * The sanitized string is ONLY used for the CLI call. The original scene text
 * is kept untouched for Gemini visual analysis and all metadata storage.
 *
 * ── Voice Model ─────────────────────────────────────────────────────────────
 *
 * The caller (tts.service) may pass options.voiceModel to override the
 * .env default on a per-job basis. This lets the UI voice-model selector
 * take effect without restarting the server.
 */

// ─── Pacing sanitizer ────────────────────────────────────────────────────────

/**
 * Applies smart punctuation padding to inject organic breathing pauses
 * into Microsoft neural TTS output.
 *
 * Rules applied in order:
 *
 * 1. Colon → em-dash pause
 *    "The result: dopamine levels drop"
 *    → "The result -- dopamine levels drop"
 *    Rationale: colons introduce explanations; an em-dash cues the engine to
 *    lower pitch and pause before the clause that follows.
 *
 * 2. Introductory "However / But / Yet / Now / So / And" at sentence start → em-dash
 *    "However, the brain adapts"
 *    → "However -- the brain adapts"
 *    Rationale: these pivots mark a conceptual shift; the em-dash stretches
 *    the natural pause the engine would produce for a comma.
 *
 * 3. Serial comma (comma NOT already followed by "...") → comma + ellipsis pause
 *    "focus, motivation, and energy"
 *    → "focus, ... motivation, ... and energy"
 *    Rationale: mid-clause commas at normal speed feel rushed. The ellipsis
 *    token tells the prosody engine to lengthen the gap and soften the onset
 *    of the next word.
 *
 * 4. Sentence-ending period followed by a capital → double period gap
 *    "levels drop. The reward circuit"
 *    → "levels drop. . The reward circuit"
 *    Rationale: back-to-back dense sentences need a beat of silence. An
 *    extra period forces the engine to hold a voiced rest between sentences.
 *
 * NOTE: The output is intentionally odd-looking text — it is never displayed
 * to the user, only consumed by the CLI subprocess.
 *
 * @param {string} text - Raw narration scene text
 * @returns {string}    - Punctuation-padded text for TTS CLI consumption
 */
function applyPacingPunctuation(text) {
  let out = text;

  // 1. Colons → ellipsis pause (NOT em-dash: " -- " triggers Python argparse
  //    to treat it as end-of-options, causing "--rate: expected one argument")
  out = out.replace(/:\s+/g, ' ... ');

  // 2. Sentence-opening pivot words → ellipsis pause (same reason — no em-dash)
  out = out.replace(
    /\b(However|But|Yet|Now|So|And|Therefore|Thus|Hence|Meanwhile|Still|Instead|Rather),\s+/g,
    '$1 ... '
  );

  // 3. Serial commas → comma + ellipsis breath
  out = out.replace(/,(?!\s*\.\.\.|\s*["')])\s+/g, ', ... ');

  // 4. Inter-sentence period gap (". Capital") → ". . Capital"
  out = out.replace(/\.\s+(?!\.)([A-Z])/g, '. . $1');

  return out;
}

// ─── VTT parser ──────────────────────────────────────────────────────────────

/**
 * Parses a VTT subtitle file produced by edge-tts into WordTiming objects.
 *
 * @param {string} vttPath - Path to the .vtt file
 * @returns {WordTiming[]}
 */
function parseVtt(vttPath) {
  if (!fs.existsSync(vttPath)) return [];

  const content = fs.readFileSync(vttPath, 'utf8');
  const timings = [];

  // Split into cue blocks (separated by blank lines)
  const blocks = content.split(/\n\s*\n/).filter(Boolean);

  for (const block of blocks) {
    const lines = block.trim().split('\n');

    // Find the timestamp line: "00:00:00.000 --> 00:00:00.325"
    const timeLine = lines.find((l) => l.includes('-->'));
    if (!timeLine) continue;

    const match = timeLine.match(
      /(\d{2}:\d{2}:\d{2}\.\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}\.\d{3})/
    );
    if (!match) continue;

    const startTime = vttTimeToSeconds(match[1]);
    const endTime   = vttTimeToSeconds(match[2]);

    // The word is the last non-empty line after the timestamp
    const word = lines
      .slice(lines.indexOf(timeLine) + 1)
      .join(' ')
      .trim();

    if (word) {
      timings.push({ word, startTime, endTime });
    }
  }

  return timings;
}

/**
 * Converts a VTT timestamp string to seconds.
 * "00:01:23.456" → 83.456
 *
 * @param {string} ts - "HH:MM:SS.mmm"
 * @returns {number}
 */
function vttTimeToSeconds(ts) {
  const [hh, mm, ss] = ts.split(':');
  return (
    parseInt(hh, 10) * 3600 +
    parseInt(mm, 10) * 60 +
    parseFloat(ss)
  );
}

/**
 * Gets the actual duration of an MP3 file by reading the last timing entry
 * from the VTT file. Falls back to word-count estimate if VTT is empty.
 *
 * @param {WordTiming[]} timings
 * @param {string} text
 * @returns {number} duration in seconds
 */
function getDuration(timings, text) {
  if (timings.length > 0) {
    return timings[timings.length - 1].endTime;
  }
  return Math.max(3, text.trim().split(/\s+/).length / 2.5);
}

// ─── CLI runner ───────────────────────────────────────────────────────────────

/**
 * Runs the edge-tts CLI as a child process.
 *
 * @param {string[]} args - CLI arguments
 * @returns {Promise<void>}
 * @throws {TtsError}
 */
function runEdgeTts(args) {
  return new Promise((resolve, reject) => {
    const pythonBin = config.tts.edgeTts.pythonPath;
    const proc = spawn(pythonBin, ['-m', 'edge_tts', ...args], {
      windowsHide: true,
      timeout: config.tts.edgeTts.timeout * 1000,
    });

    let stderr = '';
    let stdout = '';
    
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.stdout.on('data', (d) => { stdout += d.toString(); });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        // code === null means timeout killed the process
        if (code === null) {
          const timeoutSec = config.tts.edgeTts.timeout;
          reject(new TtsError(
            `edge-tts timed out after ${timeoutSec}s. ` +
            `This may indicate a network issue or the text is very long. ` +
            `Try increasing VPOS_EDGE_TTS_TIMEOUT in .env (current: ${timeoutSec}s).` +
            (stderr ? `\n\nLast output:\n${stderr.slice(-400)}` : '')
          ));
        } else {
          const snippet = stderr.slice(-600).trim();
          reject(new TtsError(
            `edge-tts exited with code ${code}.\n${snippet}`
          ));
        }
      }
    });

    proc.on('error', (err) => {
      if (err.code === 'ENOENT') {
        reject(new TtsError(
          `Python not found at "${pythonBin}". ` +
          'Set VPOS_EDGE_TTS_PYTHON in .env (e.g. python or python3). ' +
          'Also run: pip install edge-tts'
        ));
      } else if (err.code === 'ETIMEDOUT') {
        const timeoutSec = config.tts.edgeTts.timeout;
        reject(new TtsError(
          `edge-tts process timed out after ${timeoutSec}s. ` +
          `Increase VPOS_EDGE_TTS_TIMEOUT in .env (current: ${timeoutSec}s).`
        ));
      } else {
        reject(new TtsError(`edge-tts spawn failed: ${err.message}`));
      }
    });
  });
}

/**
 * Sleep helper for retry delays.
 * @param {number} ms
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Main entry point ─────────────────────────────────────────────────────────

/**
 * Generates audio for the given text using edge-tts with retry logic.
 *
 * The text is run through applyPacingPunctuation() before being handed to
 * the CLI, injecting organic breathing pauses suitable for science /
 * documentary narration. The original text is unchanged in the scene object.
 *
 * @param {string} text        - Raw narration text (used for analysis / metadata)
 * @param {string} destPath    - Output audio file path (.mp3)
 * @param {Object} [options]
 * @param {string} [options.voiceModel]  - Override the .env default voice
 * @param {Object} [options.modeConfig]  - Video mode configuration for voice pacing
 * @returns {Promise<TtsResult>}
 */
async function generateAudio(text, destPath, options = {}) {
  const maxRetries  = 3;
  const retryDelays = [5000, 15000, 30000];

  // ── Voice selection ──────────────────────────────────────────────────────
  const voice = (options.voiceModel && options.voiceModel.trim())
    ? options.voiceModel.trim()
    : config.tts.edgeTts.voice;

  // ── Rate calculation with mode config pacing multiplier ──────────────────
  // Base rate from config (e.g., "-5%")
  let baseRate = config.tts.edgeTts.rate;
  
  // Apply mode-specific pacing multiplier if available
  if (options.modeConfig?.voice?.pacingMultiplier) {
    const multiplier = options.modeConfig.voice.pacingMultiplier;
    
    // Parse the rate percentage (e.g., "-5%" → -5)
    const rateMatch = baseRate.match(/^([+-]?\d+(?:\.\d+)?)%?$/);
    if (rateMatch) {
      const baseRateValue = parseFloat(rateMatch[1]);
      
      // Apply multiplier:
      // multiplier < 1.0 = slower (reduce rate further)
      // multiplier > 1.0 = faster (increase rate)
      // multiplier = 1.0 = no change
      //
      // For negative base rates (slower), we adjust proportionally:
      // e.g., -5% with 0.8 multiplier → -11% (even slower)
      // e.g., -5% with 1.2 multiplier → +1% (faster, approaching normal)
      const adjustedRate = baseRateValue + (baseRateValue * (1 - multiplier));
      baseRate = `${adjustedRate >= 0 ? '+' : ''}${Math.round(adjustedRate)}%`;
    }
  }
  
  const rate = baseRate;

  // ── Pacing sanitization ──────────────────────────────────────────────────
  const pacedText = applyPacingPunctuation(text);

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const mp3Path = destPath.replace(/\.\w+$/, '.mp3');
      const vttPath = mp3Path.replace(/\.mp3$/, '.vtt');

      const { volume } = config.tts.edgeTts;

      // ── --rate and --volume use the `flag=value` single-token form ──────
      // This avoids Python argparse misinterpreting a negative value
      // (e.g. "-5%") as a new flag instead of the value for --rate.
      // See module-level comment "Negative value fix" above for details.
      const args = [
        '--voice',                 voice,
        `--rate=${rate}`,
        `--volume=${volume}`,
        '--write-media',           mp3Path,
        '--write-subtitles',       vttPath,
        '--text',                  pacedText,
      ];

      await runEdgeTts(args);

      if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size === 0) {
        throw new TtsError(
          `edge-tts ran but produced no audio file at: ${mp3Path}`
        );
      }

      const timings         = parseVtt(vttPath);
      const durationSeconds = getDuration(timings, text);

      try { fs.unlinkSync(vttPath); } catch { /* non-fatal */ }

      return { audioPath: mp3Path, durationSeconds, timings };

    } catch (error) {
      lastError = error;

      // Timeout errors should NOT be retried - if it timed out once, it will timeout again
      // Only retry actual network connectivity issues
      const isTimeout = 
        error.message.includes('timed out after') ||
        error.message.includes('ETIMEDOUT');
      
      const isNetworkError =
        error.message.includes('Cannot connect') ||
        error.message.includes('network')        ||
        error.message.includes('ECONNREFUSED');

      // Don't retry timeouts or if we're on the last attempt
      if (isTimeout || !isNetworkError || attempt === maxRetries) {
        throw error;
      }

      const delay = retryDelays[attempt];
      console.warn(
        `[edge-tts] Network error on attempt ${attempt + 1}/${maxRetries + 1}. ` +
        `Retrying in ${delay / 1000}s... Error: ${error.message.slice(0, 100)}`
      );
      await sleep(delay);
    }
  }

  throw lastError;
}

module.exports = { generateAudio, parseVtt, vttTimeToSeconds, applyPacingPunctuation };