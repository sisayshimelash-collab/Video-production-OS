"use strict";

const fs = require("fs");
const path = require("path");
const config = require("../../config");
const { RenderError } = require("../../lib/errors");
const { runFFmpeg } = require("./ffmpeg.helper");
const { renderPrimitive } = require("./primitive.renderer");
const { FONT_REGULAR, FONT_BOLD } = require("./font.helper");
const { burnCaptions } = require("../captions/caption.service");
const { renderTextCardClip } = require("./textcard.renderer");
const { renderCitedQuoteClip, locatePhraseTime } = require("./cited-quote.renderer");
const { fxFilter } = require("../editing/shot-effects");
const { lumaFix, measureLuma, gradable, addEndHold, adaptiveDim, applyLook } = require("./grade");
const { lookFilter } = require("../editing/looks");

/**
 * Video Compiler — AUDIO-FIRST ARCHITECTURE
 *
 * Produces a finished MP4 from a populated SceneManifest with pre-generated audio.
 *
 * ── Audio-First Timing Strategy ────────────────────────────────────────────────
 *
 * PHASE 1: Audio Generation (upstream, before this service)
 *   - TTS generates all scene audio files first
 *   - Actual duration is extracted from each audio file using ffprobe
 *   - scene.actualDuration contains the real audio length in seconds
 *
 * PHASE 2: Silent Video Rendering (this service, renderVideo function)
 *   - Each scene renders as SILENT video only, using scene.actualDuration
 *   - No audio stream in individual clips — video frames only
 *   - Duration is exact: video has exactly actualDuration seconds of frames
 *   - Animation timings (drawtext enable between(t,X,Y)) calculated from actualDuration
 *
 * PHASE 3: Final Assembly (assembleFinalVideo function)
 *   - Concat all silent video clips using concat demuxer (copy codec, no re-encode)
 *   - Concat all audio files separately
 *   - Map the master audio track onto the silent video timeline
 *   - Output: perfectly synced video where animations align with speech
 *
 * ── Why this works ─────────────────────────────────────────────────────────────
 *
 * Before (Audio + Video per clip):
 *   - Each clip had both audio and video
 *   - Duration mismatches caused sync drift at concat boundaries
 *   - Complex filter_complex needed to reset timestamps
 *
 * After (Audio-First):
 *   - Silent video clips have exact frame counts: actualDuration × fps
 *   - Audio is the master timeline
 *   - Simple concat demuxer works because there's no audio to desync
 *   - Final mux is 1:1 frame-to-sample alignment
 */

const OUTPUT_WIDTH = 1920;
const OUTPUT_HEIGHT = 1080;
const OUTPUT_FPS = 30;

function buildScaleFilter(width = OUTPUT_WIDTH, height = OUTPUT_HEIGHT, fillVertical = false) {
  // ═══════════════════════════════════════════════════════════════
  // TASK 3 FIX: Use non-destructive padding instead of aggressive crop
  // ═══════════════════════════════════════════════════════════════
  // 
  // OLD BEHAVIOR: 
  // - scale with force_original_aspect_ratio=increase (zooms IN to fill)
  // - crop to canvas (cuts off edges)
  // - Result: Character zoomed in, environment cut off
  // 
  // NEW BEHAVIOR:
  // - scale with force_original_aspect_ratio=decrease (fits entire image)
  // - pad to canvas (adds black bars if needed)
  // - Result: Full image visible, no cropping
  // 
  // For AI-generated images, this ensures the full scene is visible
  // including environment, horizons, and background details.
  
  const aspectRatio = width / height;
  
  if (fillVertical && aspectRatio < 1) {
    // Vertical video (9:16 - shorts/reels): Blur background method
    // Returns complex filter for use with -filter_complex
    return {
      isComplex: true,
      filter: (
        `[0:v]split=2[bg][fg];` +
        `[bg]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=luma_radius=20:chroma_radius=20[blurred];` +
        `[fg]scale=-2:${height}[sharp];` +
        `[blurred][sharp]overlay=(W-w)/2:(H-h)/2:format=auto`
      )
    };
  } else {
    // Horizontal video (16:9) or square: FIT image with padding (no cropping)
    // Use decrease to fit entire image, then pad with black bars if needed
    return {
      isComplex: false,
      filter: (
        `scale=${width}:${height}:force_original_aspect_ratio=decrease,` +
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`
      )
    };
  }
}

// ─── FFmpeg text sanitizer ────────────────────────────────────────────────────

/**
 * Sanitizes a string for safe use as a drawtext `text=` value in an
 * FFmpeg filter_complex string.
 *
 * FFmpeg's libavfilter drawtext parser treats these characters specially
 * and will cause a non-zero exit (crashing the render) if they appear
 * unescaped in the text value:
 *
 *   '  :  ,  \  [  ]  (  )  =  %  {  }  #  @  !  &  |  "  ;  <  >  `  ^  ~
 *
 * Strategy: strip the entire character rather than escape it, since our
 * text is already short display labels — losing a punctuation mark is
 * far better than crashing the whole 131-scene render at scene 74.
 *
 * @param {string} text        - Raw label / suffix / quote text
 * @param {number} [maxLen=40] - Maximum characters to keep
 * @returns {string}
 */
function sanitizeForFFmpeg(text, maxLen = 40) {
  return String(text)
    .substring(0, maxLen)
    // Remove every character that FFmpeg's filter parser treats as special
    .replace(/['"\\:,\[\]()\=\%\{\}#@!&|;<>`^~]/g, ' ')
    // Collapse runs of spaces produced by the above
    .replace(/\s{2,}/g, ' ')
    .trim();
}


// ─── Audio duration extraction ────────────────────────────────────────────────

/**
 * Extracts the precise duration of an audio file using ffprobe.
 * This is the source of truth for all video rendering.
 *
 * @param {string} audioPath - Path to audio file
 * @param {Object} log - Logger instance
 * @returns {Promise<number>} Duration in seconds (float)
 */
async function getAudioDuration(audioPath, log) {
  const { spawn } = require("child_process");
  
  return new Promise((resolve, reject) => {
    const ffprobe = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      audioPath
    ]);

    let output = "";
    ffprobe.stdout.on("data", (data) => {
      output += data.toString();
    });

    ffprobe.on("close", (code) => {
      if (code !== 0) {
        reject(new RenderError(`ffprobe failed to read audio duration: ${audioPath}`));
      } else {
        const duration = parseFloat(output.trim());
        if (isNaN(duration) || duration <= 0) {
          reject(new RenderError(`Invalid audio duration from ffprobe: ${output}`));
        } else {
          resolve(duration);
        }
      }
    });
  });
}

/**
 * Extracts the precise duration of a video file using ffprobe.
 * Used for custom video uploads to enable proper looping.
 *
 * @param {string} videoPath - Path to video file
 * @param {Object} log - Logger instance
 * @returns {Promise<number>} Duration in seconds (float)
 */
async function getVideoDuration(videoPath, log) {
  const { spawn } = require("child_process");
  
  return new Promise((resolve, reject) => {
    const ffprobe = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      videoPath
    ]);

    let output = "";
    ffprobe.stdout.on("data", (data) => {
      output += data.toString();
    });

    ffprobe.on("close", (code) => {
      if (code !== 0) {
        reject(new RenderError(`ffprobe failed to read video duration: ${videoPath}`));
      } else {
        const duration = parseFloat(output.trim());
        if (isNaN(duration) || duration <= 0) {
          reject(new RenderError(`Invalid video duration from ffprobe: ${output}`));
        } else {
          resolve(duration);
        }
      }
    });
  });
}

// ─── Ken Burns effect ─────────────────────────────────────────────────────────

/**
 * Four motion presets for the Ken Burns effect.
 * Assigned by scene index so consecutive scenes always use different motions.
 *
 * zoompan filter parameters:
 * z — zoom expression evaluated per frame
 * x — horizontal position of the crop window
 * y — vertical position of the crop window
 * d — duration in frames
 * s — output size
 *
 * Starting zoom for pan presets is 1.2 — 20% zoomed in gives room to pan
 * without hitting the image edge.
 *
 * NOTE: zoompan is CPU-intensive. For clips over 30s we fall back to
 * static renderImageClip to prevent excessive render times.
 */
const KEN_BURNS_PRESETS = [
  {
    name: "zoom_in",
    // Slowly push into the centre of the image
    z: "min(zoom+0.0008,1.5)",
    x: "iw/2-(iw/zoom/2)",
    y: "ih/2-(ih/zoom/2)",
  },
  {
    name: "zoom_out",
    // Start zoomed in and slowly pull back
    z: "if(eq(on,1),1.4,max(zoom-0.0008,1.0))",
    x: "iw/2-(iw/zoom/2)",
    y: "ih/2-(ih/zoom/2)",
  },
  {
    name: "pan_right",
    // Pan slowly from left to right at constant zoom
    z: "1.2",
    x: "min(iw-(iw/zoom),x+1.2)",
    y: "ih/2-(ih/zoom/2)",
  },
  {
    name: "pan_left",
    // Pan slowly from right to left at constant zoom
    z: "1.2",
    x: "max(0,if(eq(on,1),iw-(iw/zoom),x-1.2))",
    y: "ih/2-(ih/zoom/2)",
  },
];

// zoompan max duration — beyond this, static image is used (performance)
const KB_MAX_DURATION_SECONDS = 30;

/**
 * Builds the zoompan + scale filter string for a given preset and duration.
 *
 * @param {Object} preset       - One of KEN_BURNS_PRESETS
 * @param {number} durationSecs - Clip duration in seconds
 * @returns {string}            - FFmpeg -vf filter string
 */
function buildKenBurnsFilter(preset, durationSecs, width = OUTPUT_WIDTH, height = OUTPUT_HEIGHT, fps = OUTPUT_FPS) {
  const frames = Math.ceil(durationSecs * fps);

  // For vertical videos, zoompan should fill the entire height
  // The 's' parameter sets the output size, which zoompan will fill
  const zoompan =
    `zoompan=z='${preset.z}':x='${preset.x}':y='${preset.y}'` +
    `:d=${frames}:s=${width}x${height}:fps=${fps}`;

  // fps filter after zoompan ensures exactly target FPS throughout
  // format ensures pixel format is compatible with libx264
  return `${zoompan},fps=${fps},format=yuv420p`;
}

/**
 * Renders a still image with a Ken Burns (slow zoom/pan) effect as SILENT video.
 * Used for image_pan strategy scenes — historical photographs, archival images.
 *
 * Falls back to static renderImageClip for very long clips.
 *
 * @param {string} imagePath
 * @param {number} videoDuration - Exact duration in seconds (from audio)
 * @param {string} clipPath
 * @param {number} sceneIndex - used to pick motion preset deterministically
 * @param {Object} log
 */
async function renderKenBurnsClip(
  imagePath,
  videoDuration,
  clipPath,
  sceneIndex,
  log,
  width = OUTPUT_WIDTH,
  height = OUTPUT_HEIGHT,
  fps = OUTPUT_FPS,
  modeConfig = null,
) {
  // Get Ken Burns max duration from mode config if available
  const kbMaxDuration = modeConfig?.visual?.kenBurnsMaxDuration ?? KB_MAX_DURATION_SECONDS;
  
  // Performance guard — zoompan is O(frames) CPU cost
  if (videoDuration > kbMaxDuration) {
    log.info(
      { sceneIndex, videoDuration, limit: kbMaxDuration },
      "Clip too long for Ken Burns — using static image",
    );
    return renderImageClip(imagePath, videoDuration, clipPath, log, width, height, fps);
  }

  const preset = KEN_BURNS_PRESETS[sceneIndex % KEN_BURNS_PRESETS.length];
  const vf = buildKenBurnsFilter(preset, videoDuration, width, height, fps);

  log.info(
    { sceneIndex, preset: preset.name, videoDuration },
    "Rendering Ken Burns clip (silent)",
  );

  // SILENT VIDEO ONLY — no audio input, no audio codec
  const args = [
    "-y",
    "-loop",
    "1",
    "-i",
    imagePath,
    "-t",
    String(videoDuration),
    "-an", // NO AUDIO STREAM
    "-c:v",
    "libx264",
    "-r",
    String(fps),
    "-vf",
    vf,
    "-pix_fmt",
    "yuv420p",
    clipPath,
  ];

  await runFFmpeg(args, log);
  log.info({ sceneIndex, preset: preset.name }, "Ken Burns clip rendered (silent)");
}

// ─── Eased image motion (Ken Burns v2) ────────────────────────────────────────

/**
 * Motion moves for still images. Every move is a function of progress p = on/N
 * (0..1) so a 3 s scene and a 20 s scene travel the same distance, eased with
 * smoothstep so motion starts and ends gently. Window = (iw/zoom x ih/zoom).
 */
const EASE = "(on/N)*(on/N)*(3-2*(on/N))";
const MOTION_MOVES = [
  { name: "push_in",       z: `1+0.12*${EASE}`,    x: "(iw-iw/zoom)/2",                 y: "(ih-ih/zoom)/2" },
  { name: "pan_right",     z: "1.12",              x: `(iw-iw/zoom)*${EASE}`,           y: "(ih-ih/zoom)/2" },
  { name: "pull_out",      z: `1.14-0.12*${EASE}`, x: "(iw-iw/zoom)/2",                 y: "(ih-ih/zoom)/2" },
  { name: "drift_up",      z: "1.12",              x: "(iw-iw/zoom)/2",                 y: `(ih-ih/zoom)*(1-${EASE})` },
  { name: "pan_left",      z: "1.12",              x: `(iw-iw/zoom)*(1-${EASE})`,       y: "(ih-ih/zoom)/2" },
  { name: "diagonal_push", z: `1+0.10*${EASE}`,    x: `(iw-iw/zoom)*(0.7-0.5*${EASE})`, y: `(ih-ih/zoom)*(0.7-0.5*${EASE})` },
  { name: "drift_down",    z: "1.12",              x: "(iw-iw/zoom)/2",                 y: `(ih-ih/zoom)*${EASE}` },
];

/** Deterministic per scene, and never the same move for two neighbouring scenes. */
function pickMotionMove(sceneIndex) {
  return MOTION_MOVES[Math.abs(Number(sceneIndex) || 0) % MOTION_MOVES.length];
}

function buildMotionFilter(move, durationSecs, width, height, fps) {
  const N = Math.max(2, Math.ceil(durationSecs * fps));
  // Oversampled canvas (cover-cropped to the output aspect) keeps sub-pixel motion smooth.
  const cw = Math.round((width * 1.5) / 2) * 2;
  const ch = Math.round((height * 1.5) / 2) * 2;
  const sub = (e) => e.replace(/\bN\b/g, String(N));
  return (
    `scale=${cw}:${ch}:force_original_aspect_ratio=increase,crop=${cw}:${ch},setsar=1,` +
    `zoompan=z='${sub(move.z)}':x='${sub(move.x)}':y='${sub(move.y)}':d=${N}:s=${width}x${height}:fps=${fps},` +
    `format=yuv420p`
  );
}

/**
 * Still image -> SILENT clip with eased, varied camera motion.
 * Falls back to the static renderer for very long clips (zoompan cost is O(frames)).
 */
async function renderMotionImageClip(imagePath, videoDuration, clipPath, sceneIndex, log, width = OUTPUT_WIDTH, height = OUTPUT_HEIGHT, fps = OUTPUT_FPS, modeConfig = null) {
  const maxDuration = modeConfig?.visual?.kenBurnsMaxDuration ?? KB_MAX_DURATION_SECONDS;
  if (videoDuration > maxDuration) {
    return renderImageClip(imagePath, videoDuration, clipPath, log, width, height, fps);
  }
  const move = pickMotionMove(sceneIndex);
  log.info({ sceneIndex, move: move.name, videoDuration }, "Rendering image clip with motion (silent)");
  await runFFmpeg([
    "-y", "-loop", "1", "-i", imagePath,
    "-t", String(videoDuration),
    "-an", "-c:v", "libx264", "-r", String(fps),
    "-vf", buildMotionFilter(move, videoDuration, width, height, fps),
    "-pix_fmt", "yuv420p",
    clipPath,
  ], log);
}

/** AI-generated images keep the non-cropping static layout (their composition must stay fully visible). */
function isAiGeneratedAsset(asset) {
  return asset.source === "ai_generated" || /^(pollinations|cloudflare|ai)/i.test(String(asset.provider || ""));
}

// ─── Static image clip ────────────────────────────────────────────────────────

/**
 * Renders a static image as SILENT video with exact duration.
 *
 * @param {string} imagePath
 * @param {number} videoDuration - Exact duration in seconds
 * @param {string} clipPath
 * @param {Object} log
 */
async function renderImageClip(
  imagePath,
  videoDuration,
  clipPath,
  log,
  width = OUTPUT_WIDTH,
  height = OUTPUT_HEIGHT,
  fps = OUTPUT_FPS,
) {
  // Check if vertical aspect ratio (width < height)
  const fillVertical = width < height;
  const scaleFilter = buildScaleFilter(width, height, fillVertical);
  
  const baseArgs = [
    "-y",
    "-loop",
    "1",
    "-i",
    imagePath,
    "-t",
    String(videoDuration),
    "-an", // NO AUDIO STREAM
    "-c:v",
    "libx264",
    "-tune",
    "stillimage",
    "-r",
    String(fps),
    "-pix_fmt",
    "yuv420p",
  ];
  
  // Use -filter_complex for complex filters (blur background), -vf for simple filters
  const filterArgs = scaleFilter.isComplex
    ? ["-filter_complex", scaleFilter.filter]
    : ["-vf", scaleFilter.filter];
  
  const args = [...baseArgs, ...filterArgs, clipPath];
  
  await runFFmpeg(args, log);
}

// ─── Video clip ───────────────────────────────────────────────────────────────

/**
 * Renders stock footage as SILENT video with exact duration.
 * Loops the video if it's shorter than required duration.
 * Supports speed adjustment and trimming for custom videos.
 *
 * @param {string} videoPath
 * @param {number} stockDuration - Duration of the stock footage file
 * @param {number} targetDuration - Target duration (from audio)
 * @param {string} clipPath
 * @param {Object} log
 * @param {number} width
 * @param {number} height
 * @param {number} fps
 * @param {Object} editOptions - { speed, trimStart, trimEnd } for custom videos
 */
async function renderVideoClip(
  videoPath,
  stockDuration,
  targetDuration,
  clipPath,
  log,
  width = OUTPUT_WIDTH,
  height = OUTPUT_HEIGHT,
  fps = OUTPUT_FPS,
  editOptions = null
) {
  const fillVertical = width < height;
  const scaleFilter = buildScaleFilter(width, height, fillVertical);

  // Apply video editing options if provided (for custom videos)
  let effectiveDuration = stockDuration;
  let inputArgs = [];
  let filterArgs = [];

  if (editOptions) {
    const { speed = 1.0, trimStart = 0, trimEnd = null } = editOptions;

    // Apply trimming
    if (trimStart > 0 || trimEnd !== null) {
      const actualTrimEnd = trimEnd || stockDuration;
      effectiveDuration = actualTrimEnd - trimStart;
      
      log.info({ 
        trimStart, 
        trimEnd: actualTrimEnd, 
        originalDuration: stockDuration, 
        trimmedDuration: effectiveDuration 
      }, 'Applying video trim');

      inputArgs.push('-ss', String(trimStart));
      if (trimEnd !== null) {
        inputArgs.push('-to', String(actualTrimEnd));
      }
    }

    // Apply speed adjustment (affects duration)
    if (speed !== 1.0) {
      const speedFilter = `setpts=${1/speed}*PTS`;
      effectiveDuration = effectiveDuration / speed;
      
      log.info({ 
        speed, 
        originalDuration: stockDuration, 
        adjustedDuration: effectiveDuration 
      }, 'Applying video speed adjustment');

      // Combine speed filter with scale filter
      if (scaleFilter.isComplex) {
        filterArgs = ["-filter_complex", scaleFilter.filter + `,${speedFilter}`];
      } else {
        filterArgs = ["-vf", scaleFilter.filter + `,${speedFilter}`];
      }
    } else {
      // No speed change, use scale filter as-is
      filterArgs = scaleFilter.isComplex
        ? ["-filter_complex", scaleFilter.filter]
        : ["-vf", scaleFilter.filter];
    }
  } else {
    // No editing options, use scale filter as-is
    filterArgs = scaleFilter.isComplex
      ? ["-filter_complex", scaleFilter.filter]
      : ["-vf", scaleFilter.filter];
  }

  const needsLoop = effectiveDuration < targetDuration;

  if (needsLoop) {
    log.info(
      { effectiveDuration, targetDuration, gap: targetDuration - effectiveDuration },
      "Video shorter than target — looping",
    );
  }

  // With -filter_complex the graph output must be labelled AND mapped; mapping 0:v:0 as well would add the raw,
  // unscaled input as a second video stream (which players/concat may pick instead of the scaled one).
  const complexIdx = filterArgs.indexOf("-filter_complex");
  const isComplexGraph = complexIdx !== -1;
  if (isComplexGraph) filterArgs[complexIdx + 1] = `${filterArgs[complexIdx + 1]}[vout]`;

  const baseArgs = [
    "-y",
    ...(needsLoop ? ["-stream_loop", "-1"] : []),
    ...inputArgs,  // Add trim args here (before -i)
    "-i",
    videoPath,
    "-t",
    String(targetDuration),
    "-an", // NO AUDIO STREAM
    "-map",
    isComplexGraph ? "[vout]" : "0:v:0",
    "-c:v",
    "libx264",
    "-r",
    String(fps),
    "-pix_fmt",
    "yuv420p",
  ];
  
  const args = [...baseArgs, ...filterArgs, clipPath];

  await runFFmpeg(args, log);
}

// ─── Cinematic Animated Primitives ───────────────────────────────────────────

/**
 * Renders an animated stat card with counter effect as SILENT video.
 *
 * Animations:
 * - Clear background video or solid color with dark transparent overlay
 * - Number appears and counts when mentioned in speech (around 35% of scene duration)
 * - Glow effect with pulsing
 * - Numbers disappear after a few seconds
 *
 * @param {Object} componentData - {label, value, suffix}
 * @param {number} videoDuration - Exact duration from audio
 * @param {string} clipPath - Output path for silent video
 * @param {string|null} backgroundVideoPath - Optional background video
 * @param {Object} log
 */
async function renderAnimatedStatCard(
  componentData,
  videoDuration,
  clipPath,
  backgroundVideoPath,
  log,
  width = OUTPUT_WIDTH,
  height = OUTPUT_HEIGHT,
  fps = OUTPUT_FPS,
) {
  const { label = "STAT", value = 0, suffix = "" } = componentData;

  const cleanLabel  = sanitizeForFFmpeg(label, 30);
  const cleanSuffix = sanitizeForFFmpeg(suffix, 20);

  const targetValue = Number(value);
  const duration = videoDuration;

  // Timing: Numbers appear at 35% into scene for 3.5 seconds  
  const appearTime = Math.round(duration * 0.35 * 10) / 10;
  const disappearTime = Math.round((duration * 0.35 + 3.5) * 10) / 10;
  
  // Counter expression
  const counterExpr = `floor(${targetValue}*min(1\\,pow(max(0\\,t-${appearTime})/2\\,0.6)))`;

  let filterComplex;
  let inputArgs;

  if (backgroundVideoPath && fs.existsSync(backgroundVideoPath)) {
    // With background video: crystal clear with light overlay
    inputArgs = [
      "-y",
      "-stream_loop", "-1",
      "-i", backgroundVideoPath,
    ];

    filterComplex = 
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}[bg];` +
      `[bg]drawbox=x=0:y=0:w=iw:h=ih:color=black@0.2:t=fill,` +
      `drawbox=x=(iw-80)/2:y=60:w=80:h=5:color=0xf59e0b:t=fill:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_REGULAR}:text=${cleanLabel}:fontcolor=0xf59e0b:fontsize=32:x=(w-text_w)/2:y=120:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_BOLD}:text='%{eif\\:${counterExpr}\\:d}':fontcolor=0xf59e0b@0.4:fontsize=184:x=(w-text_w)/2-2:y=(h-text_h)/2-2:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_BOLD}:text='%{eif\\:${counterExpr}\\:d}':fontcolor=0xffffff:fontsize=180:x=(w-text_w)/2:y=(h-text_h)/2:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_REGULAR}:text=${cleanSuffix}:fontcolor=0xa3a3a3:fontsize=48:x=(w-text_w)/2:y=(h/2)+140:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `trim=duration=${duration},setpts=PTS-STARTPTS[v]`;
  } else {
    // Fallback: solid black background
    inputArgs = [
      "-y",
      "-f", "lavfi",
      "-i", `color=c=0x0a0a0a:s=${OUTPUT_WIDTH}x${OUTPUT_HEIGHT}:d=${duration}:r=${fps}`,
    ];

    filterComplex = 
      `[0:v]` +
      `drawbox=x=(iw-80)/2:y=60:w=80:h=5:color=0xf59e0b:t=fill:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_REGULAR}:text=${cleanLabel}:fontcolor=0xf59e0b:fontsize=32:x=(w-text_w)/2:y=120:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_BOLD}:text='%{eif\\:${counterExpr}\\:d}':fontcolor=0xf59e0b@0.4:fontsize=184:x=(w-text_w)/2-2:y=(h-text_h)/2-2:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_BOLD}:text='%{eif\\:${counterExpr}\\:d}':fontcolor=0xffffff:fontsize=180:x=(w-text_w)/2:y=(h-text_h)/2:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_REGULAR}:text=${cleanSuffix}:fontcolor=0xa3a3a3:fontsize=48:x=(w-text_w)/2:y=(h/2)+140:enable='between(t\\,${appearTime}\\,${disappearTime})'` +
      `[v]`;
  }

  const args = [
    ...inputArgs,
    "-t", String(duration),
    "-filter_complex", filterComplex,
    "-map", "[v]",
    "-an", // NO AUDIO - silent video only
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "23",
    "-r", String(fps),
    "-pix_fmt", "yuv420p",
    clipPath,
  ];

  await runFFmpeg(args, log);
}

/**
 * Renders an animated timeline as SILENT video.
 * 
 * Animations:
 * - Clear background video or solid color with minimal overlay
 * - Timeline appears when year is mentioned in speech
 * - Year, event, and detail text with timed visibility
 *
 * @param {Object} componentData - {year, event, detail}
 * @param {number} videoDuration - Exact duration from audio
 * @param {string} clipPath
 * @param {string|null} backgroundVideoPath
 * @param {Object} log
 */
async function renderAnimatedTimeline(
  componentData,
  videoDuration,
  clipPath,
  backgroundVideoPath,
  log,
  width = OUTPUT_WIDTH,
  height = OUTPUT_HEIGHT,
  fps = OUTPUT_FPS,
) {
  const { year = "2024", event = "EVENT", detail = "" } = componentData;

  const cleanYear   = sanitizeForFFmpeg(year, 10);
  const cleanEvent  = sanitizeForFFmpeg(event, 40);
  const cleanDetail = sanitizeForFFmpeg(detail, 60);

  const duration = videoDuration;
  const lineWidth = Math.floor(width - 320);

  // Timeline appears at 25% into scene for 4 seconds
  const appearTime = Math.round(duration * 0.25 * 10) / 10;
  const disappearTime = Math.round((duration * 0.25 + 4.0) * 10) / 10;

  let filterComplex;
  let inputArgs;

  if (backgroundVideoPath && fs.existsSync(backgroundVideoPath)) {
    inputArgs = [
      "-y",
      "-stream_loop", "-1",
      "-i", backgroundVideoPath,
    ];

    filterComplex =
      `[0:v]scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=increase,crop=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}[bg];` +
      `[bg]drawbox=x=0:y=0:w=iw:h=ih:color=black@0.2:t=fill,` +
      `drawbox=x=160:y=${OUTPUT_HEIGHT / 2 - 110}:w=${lineWidth}:h=2:color=0x525252@0.8:t=fill:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawbox=x=(iw-24)/2:y=${OUTPUT_HEIGHT / 2 - 122}:w=24:h=24:color=0xf59e0b@0.9:t=fill:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_BOLD}:text=${cleanYear}:fontcolor=0xf59e0b:fontsize=120:x=(w-text_w)/2:y=${OUTPUT_HEIGHT / 2 - 50}:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_BOLD}:text=${cleanEvent}:fontcolor=0xffffff:fontsize=56:x=(w-text_w)/2:y=${OUTPUT_HEIGHT / 2 + 80}:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_REGULAR}:text=${cleanDetail}:fontcolor=0xa3a3a3:fontsize=32:x=(w-text_w)/2:y=${OUTPUT_HEIGHT / 2 + 160}:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `trim=duration=${duration},setpts=PTS-STARTPTS[v]`;
  } else {
    inputArgs = [
      "-y",
      "-f", "lavfi",
      "-i", `color=c=0x0a0a0a:s=${OUTPUT_WIDTH}x${OUTPUT_HEIGHT}:d=${duration}:r=${fps}`,
    ];

    filterComplex =
      `[0:v]` +
      `drawbox=x=160:y=${OUTPUT_HEIGHT / 2 - 110}:w=${lineWidth}:h=2:color=0x525252:t=fill:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawbox=x=(iw-24)/2:y=${OUTPUT_HEIGHT / 2 - 122}:w=24:h=24:color=0xf59e0b:t=fill:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_BOLD}:text=${cleanYear}:fontcolor=0xf59e0b:fontsize=120:x=(w-text_w)/2:y=${OUTPUT_HEIGHT / 2 - 50}:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_BOLD}:text=${cleanEvent}:fontcolor=0xffffff:fontsize=56:x=(w-text_w)/2:y=${OUTPUT_HEIGHT / 2 + 80}:enable='between(t\\,${appearTime}\\,${disappearTime})',` +
      `drawtext=fontfile=${FONT_REGULAR}:text=${cleanDetail}:fontcolor=0xa3a3a3:fontsize=32:x=(w-text_w)/2:y=${OUTPUT_HEIGHT / 2 + 160}:enable='between(t\\,${appearTime}\\,${disappearTime})'` +
      `[v]`;
  }

  const args = [
    ...inputArgs,
    "-t", String(duration),
    "-filter_complex", filterComplex,
    "-map", "[v]",
    "-an", // NO AUDIO
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "23",
    "-r", String(fps),
    "-pix_fmt", "yuv420p",
    clipPath,
  ];

  await runFFmpeg(args, log);
}

/**
 * Renders an animated comparison chart as SILENT video.
 * 
 * Animations:
 * - Clear background video with minimal dark overlay
 * - Bars appear and counters animate when mentioned in speech
 *
 * @param {Object} componentData - {title, metricLabel, entities}
 * @param {number} videoDuration - Exact duration from audio
 * @param {string} clipPath
 * @param {string|null} backgroundVideoPath
 * @param {Object} log
 */
async function renderAnimatedChart(
  componentData,
  videoDuration,
  clipPath,
  backgroundVideoPath,
  log,
  width = OUTPUT_WIDTH,
  height = OUTPUT_HEIGHT,
  fps = OUTPUT_FPS,
) {
  const { title = "COMPARISON", metricLabel = "", entities = [] } = componentData;

  const cleanTitle = sanitizeForFFmpeg(title, 40);

  const duration = videoDuration;

  const safeEntities = entities.slice(0, 4);
  const maxValue = Math.max(...safeEntities.map((e) => Number(e.value) || 0), 1);

  const BAR_COLORS = ["0xf59e0b", "0x3b82f6", "0x10b981", "0xef4444"];
  const BAR_HEIGHT = 80;
  const BAR_GAP = 60;
  const BAR_AREA_LEFT = 320;
  const BAR_AREA_WIDTH = width - 160 - BAR_AREA_LEFT;

  const startY = (height - safeEntities.length * (BAR_HEIGHT + BAR_GAP)) / 2 + 80;

  // Chart appears at 40% into scene for 4 seconds
  const appearTime = Math.round(duration * 0.4 * 10) / 10;
  const disappearTime = Math.round((duration * 0.4 + 4.0) * 10) / 10;

  let inputArgs;
  let filterStart;

  if (backgroundVideoPath && fs.existsSync(backgroundVideoPath)) {
    inputArgs = ["-y", "-stream_loop", "-1", "-i", backgroundVideoPath];
    filterStart = `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}[bg];[bg]drawbox=x=0:y=0:w=iw:h=ih:color=black@0.2:t=fill,`;
  } else {
    inputArgs = ["-y", "-f", "lavfi", "-i", `color=c=0x0a0a0a:s=${width}x${height}:d=${duration}:r=${fps}`];
    filterStart = `[0:v]`;
  }

  // Build filter chain with timed animations
  let filterComplex = `${filterStart}drawtext=fontfile=${FONT_BOLD}:text=${cleanTitle}:fontcolor=0xffffff:fontsize=48:x=(w-text_w)/2:y=100:enable='between(t\\,${appearTime}\\,${disappearTime})'`;

  // Add bars with counters
  safeEntities.forEach((entity, i) => {
    const barY = startY + i * (BAR_HEIGHT + BAR_GAP);
    const targetWidth = Math.round((Number(entity.value) / maxValue) * BAR_AREA_WIDTH);
    const color = entity.color
      ? `0x${entity.color.replace("#", "")}`
      : BAR_COLORS[i % BAR_COLORS.length];

    // Escape and truncate entity name for FFmpeg
    const cleanName = sanitizeForFFmpeg(entity.name, 30);
      
    const entityValue = Number(entity.value);

    // Animated counter for this bar's value
    const valueCounter = `floor(${entityValue}*min(1\\,pow(max(0\\,t-${appearTime})/2\\,0.6)))`;

    // Background track with visibility
    filterComplex += `,drawbox=x=${BAR_AREA_LEFT}:y=${barY}:w=${BAR_AREA_WIDTH}:h=${BAR_HEIGHT}:color=0x262626@0.7:t=fill:enable='between(t\\,${appearTime}\\,${disappearTime})'`;

    // Bar with visibility
    filterComplex += `,drawbox=x=${BAR_AREA_LEFT}:y=${barY}:w=${targetWidth}:h=${BAR_HEIGHT}:color=${color}@0.9:t=fill:enable='between(t\\,${appearTime}\\,${disappearTime})'`;

    // Entity name with visibility
    filterComplex += `,drawtext=fontfile=${FONT_BOLD}:text=${cleanName}:fontcolor=0xffffff:fontsize=36:x=${BAR_AREA_LEFT - 280}:y=${barY + BAR_HEIGHT / 2 - 18}:enable='between(t\\,${appearTime}\\,${disappearTime})'`;

    // Animated value counter with visibility
    filterComplex += `,drawtext=fontfile=${FONT_BOLD}:text='%{eif\\:${valueCounter}\\:d}':fontcolor=0xffffff:fontsize=40:x=${BAR_AREA_LEFT + targetWidth + 16}:y=${barY + BAR_HEIGHT / 2 - 20}:enable='between(t\\,${appearTime}\\,${disappearTime})'`;
  });

  // Add trim filter before closing the filter chain
  if (backgroundVideoPath && fs.existsSync(backgroundVideoPath)) {
    filterComplex += `,trim=duration=${duration},setpts=PTS-STARTPTS[v]`;
  } else {
    filterComplex += "[v]";
  }

  const args = [
    ...inputArgs,
    "-t", String(duration),
    "-filter_complex", filterComplex,
    "-map", "[v]",
    "-an", // NO AUDIO
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "23",
    "-r", String(fps),
    "-pix_fmt", "yuv420p",
    clipPath,
  ];

  await runFFmpeg(args, log);
}

/**
 * Renders an animated quote card as SILENT video.
 * 
 * Animations:
 * - Large decorative quote mark
 * - Accent bar slides in from top
 * - Quote text and author name
 *
 * @param {Object} componentData - {quote, author}
 * @param {number} videoDuration - Exact duration from audio
 * @param {string} clipPath
 * @param {string|null} backgroundVideoPath
 * @param {Object} log
 */
async function renderAnimatedQuote(
  componentData,
  videoDuration,
  clipPath,
  backgroundVideoPath,
  log,
  width = OUTPUT_WIDTH,
  height = OUTPUT_HEIGHT,
  fps = OUTPUT_FPS,
) {
  const { quote = "Quote", author = "" } = componentData;

  // Truncate and sanitize for FFmpeg
  const maxQuoteLength = 120;
  const rawQuote = String(quote).substring(0, maxQuoteLength) + (quote.length > maxQuoteLength ? '...' : '');
  const cleanQuote  = sanitizeForFFmpeg(rawQuote, 125);
  const cleanAuthor = sanitizeForFFmpeg(author, 40);

  const duration = videoDuration;

  let filterComplex;
  let inputArgs;

  if (backgroundVideoPath && fs.existsSync(backgroundVideoPath)) {
    inputArgs = ["-y", "-stream_loop", "-1", "-i", backgroundVideoPath];
    filterComplex =
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}[bg];` +
      `[bg]drawbox=x=0:y=0:w=iw:h=ih:color=black@0.65:t=fill,` +
      `drawtext=fontfile=${FONT_BOLD}:text=QUOTE:fontcolor=0xf59e0b@0.15:fontsize=280:x=120:y=300,` +
      `drawbox=x=80:y=0:w=6:h=400:color=0xf59e0b@0.8:t=fill,` +
      `drawtext=fontfile=${FONT_REGULAR}:text=${cleanQuote}:fontcolor=0xffffff:fontsize=52:x=160:y=(h-text_h)/2,` +
      `drawtext=fontfile=${FONT_BOLD}:text=${cleanAuthor}:fontcolor=0xf59e0b:fontsize=32:x=(w-text_w)/2:y=(h+200),` +
      `trim=duration=${duration},setpts=PTS-STARTPTS[v]`;
  } else {
    inputArgs = ["-y", "-f", "lavfi", "-i", `color=c=0x0a0a0a:s=${width}x${height}:d=${duration}:r=${fps}`];
    filterComplex =
      `[0:v]drawtext=fontfile=${FONT_BOLD}:text=QUOTE:fontcolor=0xf59e0b@0.15:fontsize=280:x=120:y=300,` +
      `drawbox=x=80:y=0:w=6:h=400:color=0xf59e0b:t=fill,` +
      `drawtext=fontfile=${FONT_REGULAR}:text=${cleanQuote}:fontcolor=0xffffff:fontsize=52:x=160:y=(h-text_h)/2,` +
      `drawtext=fontfile=${FONT_BOLD}:text=${cleanAuthor}:fontcolor=0xf59e0b:fontsize=32:x=(w-text_w)/2:y=(h+200)[v]`;
  }

  const args = [
    ...inputArgs,
    "-t", String(duration),
    "-filter_complex", filterComplex,
    "-map", "[v]",
    "-an", // NO AUDIO
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "23",
    "-r", String(fps),
    "-pix_fmt", "yuv420p",
    clipPath
  ];
  
  await runFFmpeg(args, log);
}

// ─── Cinematic Animated Primitives End ───────────────────────────────────────

// ─── Primitive renderer ───────────────────────────────────────────────────────

/**
 * Renders a graphic primitive with cinematic animations as SILENT video.
 *
 * Strategy:
 * - Stat cards: Animated counter with glow effects
 * - Timeline: Animated timeline with zoom and reveal
 * - Comparison: Animated bar chart growth
 * - Quote: Text reveal with fade-in
 *
 * All use FFmpeg's drawtext and color filters for pure-FFmpeg animation.
 * No static PNG — everything is generated dynamically during encoding.
 *
 * AUDIO-FIRST: Renders silent video using videoDuration from actual audio measurement.
 *
 * @param {Object} asset - Primitive asset descriptor
 * @param {number} videoDuration - Exact duration from audio (source of truth)
 * @param {string} clipPath - Final silent MP4 output
 * @param {Object} scene - Full scene object (for background asset access)
 * @param {Object} log
 */
async function renderPrimitiveClip(
  asset,
  videoDuration,
  clipPath,
  scene,
  log,
  width = OUTPUT_WIDTH,
  height = OUTPUT_HEIGHT,
  fps = OUTPUT_FPS,
) {
  log.info(
    { sceneIndex: scene.index, primitive: asset.primitive, videoDuration },
    `Rendering ${asset.primitive} as silent video`,
  );

  const { primitive, componentData } = asset;
  
  // Check if scene has a stock video/image asset for background
  const backgroundAsset = scene.assets?.find(
    a => (a.type === 'video' || a.type === 'image') && a.localPath && fs.existsSync(a.localPath)
  );
  const backgroundPath = backgroundAsset?.localPath || null;

  switch (primitive) {
    case "stat_card":
      await renderAnimatedStatCard(
        componentData,
        videoDuration,
        clipPath,
        backgroundPath,
        log,
        width,
        height,
        fps,
      );
      break;

    case "timeline_card":
      await renderAnimatedTimeline(
        componentData,
        videoDuration,
        clipPath,
        backgroundPath,
        log,
        width,
        height,
        fps,
      );
      break;

    case "comparison_chart":
      await renderAnimatedChart(
        componentData,
        videoDuration,
        clipPath,
        backgroundPath,
        log,
        width,
        height,
        fps,
      );
      break;

    case "cited_quote":
      await renderCitedQuoteClip(componentData, videoDuration, clipPath, log, width, height, fps, {
        emphasisAt: locatePhraseTime(scene, componentData.keyPhrase),
      });
      break;

    case "text_card":
      await renderTextCardClip(componentData, videoDuration, clipPath, log, width, height, fps);
      break;

    case "black_screen":
      await runFFmpeg(
        ["-y", "-f", "lavfi", "-i", `color=c=black:s=${width}x${height}:r=${fps}`, "-t", String(videoDuration),
          "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", clipPath],
        log,
      );
      break;

    case "quote_card":
      await renderAnimatedQuote(
        componentData,
        videoDuration,
        clipPath,
        backgroundPath,
        log,
        width,
        height,
        fps,
      );
      break;

    default:
      // Fallback: render as static with Ken Burns
      const clipsDir = path.dirname(clipPath);
      const pngPath = path.join(clipsDir, `primitive_${scene.index}.png`);
      await renderPrimitive(asset.primitive, asset.componentData, pngPath);
      await renderKenBurnsClip(
        pngPath,
        videoDuration,
        clipPath,
        scene.index,
        log,
        width,
        height,
        fps,
      );
      try {
        fs.unlinkSync(pngPath);
      } catch {
        /* non-fatal */
      }
  }

  log.info(
    { sceneIndex: scene.index, primitive: asset.primitive },
    "Primitive rendered as silent video",
  );
}

// ─── Scene dispatcher ─────────────────────────────────────────────────────────

// ─── One visual for a stretch of time (a whole scene, or one shot of it) ──────

/**
 * Renders a single photo/clip asset as a SILENT clip of exactly `duration` seconds.
 * `motionKey` picks the camera move for stills; `shotIndex` > 0 on a re-used clip starts it at a
 * different point so two shots from one clip do not look identical.
 */
async function renderAssetSegment(asset, duration, segPath, motionKey, shotIndex, log, outputWidth, outputHeight, outputFps, modeConfig) {
  if (asset.type === "video") {
    const stockDuration = asset.duration || duration;
    let editOptions = asset.speed || asset.trimStart || asset.trimEnd ? {
      speed: asset.speed || 1.0,
      trimStart: asset.trimStart || 0,
      trimEnd: asset.trimEnd || null
    } : null;
    if (!editOptions && asset.reusedForShot && asset.duration && asset.duration > duration + 1) {
      const room = asset.duration - duration - 0.2;
      editOptions = { speed: 1.0, trimStart: Math.round(((shotIndex * duration) % room) * 10) / 10, trimEnd: null };
    }
    await renderVideoClip(asset.localPath, stockDuration, duration, segPath, log, outputWidth, outputHeight, outputFps, editOptions);
  } else if (asset.panEffect || (config.features?.imageMotion !== false && !isAiGeneratedAsset(asset))) {
    // Every real still image moves: eased, varied camera moves (VPOS_IMAGE_MOTION=false for static)
    await renderMotionImageClip(asset.localPath, duration, segPath, motionKey, log, outputWidth, outputHeight, outputFps, modeConfig);
  } else {
    await renderImageClip(asset.localPath, duration, segPath, log, outputWidth, outputHeight, outputFps);
  }
}

const SHOT_TRANSITIONS = ["fade", "smoothleft", "fade", "zoomin", "fade", "smoothright"];

/**
 * Joins shot clips into one scene clip with short crossfades.
 * Each shot (except the last) was rendered `fade` seconds longer; every crossfade eats exactly that
 * overlap, so the result is exactly the sum of the planned shot durations (audio stays in sync).
 */
async function joinShotClips(segPaths, durations, fade, outPath, log, outputWidth, outputHeight, outputFps, presetKey = 0, edit = null) {
  const n = segPaths.length;
  const total = durations.reduce((a, b) => a + b, 0);
  const inputs = segPaths.flatMap((p) => ["-i", p]);
  const filters = [];
  // in-shot effects (punch-in / shake / flash) are applied per input, inside the same encode
  const labels = [];
  for (let k = 0; k < n; k++) {
    const fxChain = edit && edit.fx ? fxFilter(edit.fx[k], outputWidth, outputHeight) : "";
    const bright = edit && edit.bright && edit.bright[k] ? `eq=brightness=${edit.bright[k]}` : "";
    const chain = [bright, fxChain].filter(Boolean).join(",");
    if (chain) { filters.push(`[${k}:v]${chain}[f${k}]`); labels.push(`[f${k}]`); } else labels.push(`[${k}:v]`);
  }
  let label = labels[0];
  let offset = 0;
  for (let k = 1; k < n; k++) {
    offset += durations[k - 1];
    const last = k === n - 1;
    const post = last && edit && edit.post ? edit.post : "";
    const out = last && !post ? "[vout]" : last ? "[xlast]" : `[x${k}]`;
    const tr = edit && edit.transitions && edit.transitions[k - 1]
      ? edit.transitions[k - 1]
      : { name: SHOT_TRANSITIONS[(presetKey + k) % SHOT_TRANSITIONS.length], dur: fade };
    filters.push(`${label}${labels[k]}xfade=transition=${tr.name}:duration=${tr.dur}:offset=${offset.toFixed(3)}${out}`);
    label = out;
    if (last && post) { filters.push(`[xlast]${post}[vout]`); label = "[vout]"; }
  }
  if (n === 1) filters.push(`${label}null[vout]`);
  await runFFmpeg([
    "-y", ...inputs,
    "-filter_complex", filters.join(";"),
    "-map", "[vout]", "-an",
    "-t", String(total),
    "-r", String(outputFps),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    outPath,
  ], log);
}

/** Lays a transparent 3D card clip over a rendered shot segment (in place). Non-fatal: the plain shot stays if it fails. */
async function overlayCard(segPath, cardPath, w, h, fps, log, opts = {}) {
  const dim = Number.isFinite(opts.dim) ? opts.dim : 0.2;
  const blur = Number.isFinite(opts.blur) && opts.blur > 0 ? opts.blur : 0;
  const tmp = `${segPath}.ov.mp4`;
  try {
    // the card may be longer than the picture (it carries a safety margin): the result must keep the PICTURE's length
    const baseDur = await getVideoDuration(segPath, log);
    // footage that is already dark must not be dimmed to black behind the card
    const useDim = adaptiveDim(dim, await measureLuma(segPath, Math.min(0.5, baseDur / 2)));
    await runFFmpeg([
      "-y", "-i", segPath, "-c:v", "libvpx-vp9", "-i", cardPath,
      "-filter_complex", `[1:v]scale=${w}:${h},format=argb[c];[0:v]eq=brightness=-${useDim}:saturation=0.85${blur ? `,gblur=sigma=${blur}` : ""}[d];[d][c]overlay=0:0:format=auto:eof_action=repeat,format=yuv420p[v]`,
      "-map", "[v]", "-an", "-t", String(baseDur), "-r", String(fps), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", tmp,
    ], log);
    fs.renameSync(tmp, segPath);
  } catch (err) {
    log.warn({ err: err.message }, "3D card overlay failed - keeping the plain shot");
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

/** Hard-cut join (no re-encode) used when crossfades are off or a shot is too short to fade. */
async function concatShotClips(segPaths, outPath, log) {
  const listPath = `${outPath}.shots.txt`;
  fs.writeFileSync(listPath, segPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"));
  try {
    await runFFmpeg(["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", outPath], log);
  } finally {
    try { fs.unlinkSync(listPath); } catch { /* ignore */ }
  }
}

/** Renders every shot of a scene and joins them into the scene's silent clip. */
async function renderShotsClip(scene, clipPath, log, outputWidth, outputHeight, outputFps, modeConfig) {
  const shots = scene.shots;
  const fadeCfg = Number(config.features?.shotFade);
  let fade = Number.isFinite(fadeCfg) ? Math.max(0, Math.min(fadeCfg, 0.5)) : 0.2;
  // a crossfade needs room: skip it when any shot is too short to host one at both ends
  // edit-style plan: per-boundary transitions + in-shot effects (absent => legacy uniform crossfade)
  const planned = shots.slice(0, -1).every((s) => s.transitionOut);
  if (!planned && shots.some((s) => s.duration < fade * 2 + 0.4)) fade = 0;
  // never below ~2 frames: a ~1-frame xfade silently cuts the rest of the scene off
  const transitions = planned ? shots.slice(0, -1).map((s) => ({ ...s.transitionOut, dur: Math.max(0.07, Number(s.transitionOut.dur) || 0.07) })) : null;
  const edit = {
    transitions,
    fx: shots.map((s) => s.fx || null),
    post: scene.editPost || "",
  };
  if (planned) fade = 1; // marker: "use the planned join"

  const segDir = path.dirname(clipPath);
  const durations = shots.map((x) => x.duration);
  // a shot whose picture file has gone missing borrows a neighbour's picture instead of blacking out the scene
  const okAsset = (a) => a && a.localPath && fs.existsSync(a.localPath);
  const firstOk = shots.map((x) => x.assets[0]).find(okAsset);
  if (!firstOk) throw new RenderError(`Scene ${scene.index}: no shot has a usable picture`);
  shots.forEach((x, k) => {
    if (okAsset(x.assets[0])) return;
    log.warn({ sceneIndex: scene.index, shot: k, missing: x.assets[0] && x.assets[0].localPath }, "Shot picture missing - reusing a neighbour");
    const near = [shots[k - 1], shots[k + 1]].filter(Boolean).map((y) => y.assets[0]).find(okAsset) || firstOk;
    x.assets = [{ ...near, reusedForShot: true }];
  });

  async function attempt(useFade) {
    const segPaths = [];
    edit.bright = [];
    try {
      for (let k = 0; k < shots.length; k++) {
        const asset = shots[k].assets[0];
        const segPath = path.join(segDir, `clip_${scene.index}_shot${k}.mp4`);
        if (!asset.localPath || !fs.existsSync(asset.localPath)) {
          throw new RenderError(`Scene ${scene.index} shot ${k} missing asset file: ${asset.localPath}`);
        }
        const tail = useFade > 0 && k < shots.length - 1 ? (planned ? transitions[k].dur : useFade) : 0;
        const dur = shots[k].duration + tail;
        await renderAssetSegment(asset, dur, segPath, scene.index * 3 + k, k, log, outputWidth, outputHeight, outputFps, modeConfig);
        segPaths.push(segPath);
        // cohesion: nudge each stock shot toward a common exposure (small, capped; applied in the join)
        edit.bright[k] = config.features?.grade !== false && gradable(asset) ? lumaFix(await measureLuma(segPath, Math.min(0.3, dur / 2))) : 0;
        const ov = shots[k].overlay;
        if (ov && ov.path && fs.existsSync(ov.path)) await overlayCard(segPath, ov.path, outputWidth, outputHeight, outputFps, log);
      }
      if (useFade > 0) {
        await joinShotClips(segPaths, durations, useFade, clipPath, log, outputWidth, outputHeight, outputFps, scene.index, edit);
        // safety net: a join that came out short would desync voice and picture - fall back to hard cuts
        const want = durations.reduce((a, b) => a + b, 0);
        const got = await getVideoDuration(clipPath).catch(() => want);
        if (got < want - 0.25) throw new RenderError(`Scene ${scene.index}: joined clip is ${got.toFixed(2)}s, expected ${want.toFixed(2)}s`);
      } else await concatShotClips(segPaths, clipPath, log);
    } finally {
      for (const p of segPaths) { try { fs.unlinkSync(p); } catch { /* ignore */ } }
    }
  }

  try {
    await attempt(fade);
  } catch (err) {
    if (!(fade > 0)) throw err;
    log.warn({ sceneIndex: scene.index, err: err.message }, "Crossfade render failed - retrying with hard cuts");
    fade = 0;
    await attempt(0);
  }
  log.info({ sceneIndex: scene.index, shots: shots.length, fade: planned ? "planned" : fade }, "Scene rendered as multiple shots");
}

/**
 * Renders a single scene as SILENT video using actualDuration from audio.
 *
 * AUDIO-FIRST: Uses scene.actualDuration (extracted from audio file) as the
 * exact duration for video rendering. Video will have exactly actualDuration × fps frames.
 *
 * @param {Object} scene - Scene with actualDuration, audioPath, and assets
 * @param {string} clipPath - Output path for silent video clip
 * @param {Object} log
 */
/** Renders one scene's silent clip; an explainer card (scene.sceneOverlay) is laid over the finished background. */
async function renderSceneClip(scene, clipPath, log, outputWidth, outputHeight, outputFps, modeConfig = null) {
  await renderSceneClipBase(scene, clipPath, log, outputWidth, outputHeight, outputFps, modeConfig);
  // camera move for a one-picture scene (multi-shot scenes get theirs per shot, inside the join)
  if (scene.cam && !(scene.shots && scene.shots.length > 1)) {
    const { camFilter } = require("../editing/shot-effects");
    const chain = [...camFilter(scene.cam, outputWidth, outputHeight), "setsar=1"].join(",");
    await applyLook(clipPath, chain, log, { duration: scene.actualDuration });
  }
  // colour look: stock footage only, applied before any card so cards keep their own colours
  if (scene.look && (scene.shots || [scene]).some((x) => (x.assets || []).some(gradable))) {
    await applyLook(clipPath, lookFilter(scene.look, outputWidth, outputHeight), log);
  }
  const ov = scene.sceneOverlay;
  if (ov && ov.path && fs.existsSync(ov.path)) {
    await overlayCard(clipPath, ov.path, outputWidth, outputHeight, outputFps, log, { dim: ov.dim, blur: ov.blur });
  }
}

async function renderSceneClipBase(scene, clipPath, log, outputWidth, outputHeight, outputFps, modeConfig = null) {
  if (!scene.assets || scene.assets.length === 0) {
    throw new RenderError(`Scene ${scene.index} has no assets`);
  }
  if (!scene.audioPath || !fs.existsSync(scene.audioPath)) {
    throw new RenderError(
      `Scene ${scene.index} missing audio: ${scene.audioPath}`,
    );
  }
  
  // CRITICAL: Use actualDuration from audio (source of truth)
  if (!scene.actualDuration || scene.actualDuration <= 0) {
    throw new RenderError(
      `Scene ${scene.index} missing actualDuration - audio must be generated with duration extraction`
    );
  }

  const asset = scene.assets[0];
  const videoDuration = scene.actualDuration; // ← Source of truth

  // ── Primitive asset → render graphic as silent video ─────────────────────
  if (asset.type === "primitive") {
    await renderPrimitiveClip(
      asset,
      videoDuration, // ← Changed from audioPath, audioDuration
      clipPath,
      scene,  // Pass full scene for background asset access
      log,
      outputWidth,
      outputHeight,
      outputFps,
    );
    
    // Validate the rendered clip
    if (!fs.existsSync(clipPath)) {
      throw new RenderError(`Scene ${scene.index} primitive clip was not created: ${clipPath}`);
    }
    const stats = fs.statSync(clipPath);
    if (stats.size === 0) {
      throw new RenderError(`Scene ${scene.index} primitive clip is empty (0 bytes): ${clipPath}`);
    }
    log.info({ sceneIndex: scene.index, clipPath, sizeKB: Math.round(stats.size / 1024) }, "Primitive clip validated");
    return;
  }

  // ── Several shots (fast cutting): each shot has its own visual ─────────────
  if (config.features?.shots !== false && Array.isArray(scene.shots) && scene.shots.length > 1
      && scene.shots.every((sh) => sh.assets && sh.assets[0] && sh.assets[0].localPath && sh.assets[0].type !== "primitive")) {
    await renderShotsClip(scene, clipPath, log, outputWidth, outputHeight, outputFps, modeConfig);
    return;
  }

  // ── Stock / image asset ─────────────────────────────────────────────────── 
  if (!fs.existsSync(asset.localPath)) {
    throw new RenderError(
      `Scene ${scene.index} missing asset file: ${asset.localPath}`,
    );
  }

  log.info(
    { sceneIndex: scene.index, assetType: asset.type, videoDuration },
    "Rendering scene clip (silent)",
  );

  await renderAssetSegment(asset, videoDuration, clipPath, scene.index, 0, log, outputWidth, outputHeight, outputFps, modeConfig);

  log.info({ sceneIndex: scene.index, clipPath }, "Scene clip done (silent)");
}

// ─── Final video assembly (Audio-First) ──────────────────────────────────────

/**
 * Assembles final video with background music.
 * Extends assembleFinalVideo to add music mixing layer.
 * 
 * AUDIO MIXING APPROACH:
 * 1. Concat all silent video clips (copy codec - fast)
 * 2. Concat all audio files (narration)
 * 3. Add background music as 3rd input with looping
 * 4. Mix narration (100%) + music (15-25%) with fading
 * 5. Output with mixed audio
 *
 * @param {string[]} silentClipPaths - Silent video clips
 * @param {string[]} audioPaths - Narration audio files
 * @param {Object} musicConfig - { path, volume, fadeIn, fadeOut } or null
 * @param {string} outputPath - Final video output
 * @param {Object} log
 */
async function assembleFinalVideoWithMusic(
  silentClipPaths,
  audioPaths,
  musicConfig,
  outputPath,
  log,
  preset = 'medium',
  crf = 23
) {
  // If no music, use standard assembly
  if (!musicConfig || !musicConfig.path || !fs.existsSync(musicConfig.path)) {
    log.warn({ musicConfig }, 'No background music or file not found - using standard assembly');
    return await assembleFinalVideo(silentClipPaths, audioPaths, outputPath, log, preset, crf);
  }

  log.info(
    {
      musicPath: musicConfig.path,
      musicExists: fs.existsSync(musicConfig.path),
      volume: musicConfig.volume,
      fadeIn: musicConfig.fadeIn,
      fadeOut: musicConfig.fadeOut,
      audioCount: audioPaths.length,
      videoCount: silentClipPaths.length,
    },
    'Assembling video with background music'
  );

  // Verify all audio files exist
  const missingAudio = audioPaths.filter(p => !fs.existsSync(p));
  if (missingAudio.length > 0) {
    log.error({ missingAudio }, 'Some audio files are missing!');
    throw new Error(`Missing audio files: ${missingAudio.join(', ')}`);
  }

  // Verify all video clips exist
  const missingVideo = silentClipPaths.filter(p => !fs.existsSync(p));
  if (missingVideo.length > 0) {
    log.error({ missingVideo }, 'Some video clips are missing!');
    throw new Error(`Missing video clips: ${missingVideo.join(', ')}`);
  }

  // Special case: single scene with music
  if (silentClipPaths.length === 1) {
    log.info('Single scene — muxing video + audio + music directly');

    // Get narration duration for fade-out timing
    const narrationDuration = await getAudioDuration(audioPaths[0], log);
    const fadeOutStart = Math.max(0, narrationDuration - musicConfig.fadeOut);

    await runFFmpeg(
      [
        '-y',
        '-i', silentClipPaths[0], // Video
        '-stream_loop', '-1', // Loop music infinitely
        '-i', musicConfig.path, // Background music
        '-i', audioPaths[0], // Narration
        '-filter_complex',
        `[2:a]volume=1.0[narration];` +
          `[1:a]volume=${musicConfig.volume},` +
          `afade=t=in:st=0:d=${musicConfig.fadeIn},` +
          `afade=t=out:st=${fadeOutStart}:d=${musicConfig.fadeOut}[music];` +
          `[narration][music]amix=inputs=2:duration=first:dropout_transition=2[audio_out]`,
        '-map', '0:v', // Video from input 0
        '-map', '[audio_out]', // Mixed audio
        '-c:v', 'copy', // Copy video (already encoded)
        '-c:a', 'aac', // Encode mixed audio to AAC
        '-b:a', '192k',
        '-shortest',
        outputPath,
      ],
      log
    );

    log.info({ outputPath }, 'Single scene video with music assembled');
    return;
  }

  // Multi-scene assembly with music
  const tempDir = path.dirname(outputPath);
  const videoListPath = path.join(tempDir, '_video_concat.txt');
  const audioListPath = path.join(tempDir, '_audio_concat.txt');
  const concatVideoPath = path.join(tempDir, '_concat_video.mp4');
  const concatAudioPath = path.join(tempDir, '_concat_audio.mp3');

  try {
    // Step 1: Create concat list files
    const videoList = silentClipPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n');
    fs.writeFileSync(videoListPath, videoList, 'utf8');

    const audioList = audioPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n');
    fs.writeFileSync(audioListPath, audioList, 'utf8');

    log.info({ clipCount: silentClipPaths.length }, 'Concatenating silent video clips');

    // Step 2: Concat silent videos
    await runFFmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', videoListPath, '-c', 'copy', concatVideoPath], log);

    log.info({ audioCount: audioPaths.length }, 'Concatenating audio files');

    // Step 3: Concat audio files
    await runFFmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', audioListPath, '-c', 'copy', concatAudioPath], log);

    // Step 4: Get total duration for music fade-out
    const totalDuration = await getAudioDuration(concatAudioPath, log);
    const fadeOutStart = Math.max(0, totalDuration - musicConfig.fadeOut);

    log.info({ totalDuration, fadeOutStart }, 'Mixing video + narration + background music');

    // Step 5: Mux video + audio + music with mixing
    await runFFmpeg(
      [
        '-y',
        '-i', concatVideoPath, // Video
        '-stream_loop', '-1', // Loop music infinitely
        '-i', musicConfig.path, // Background music
        '-i', concatAudioPath, // Narration
        '-filter_complex',
        `[2:a]volume=1.0[narration];` +
          `[1:a]volume=${musicConfig.volume},` +
          `afade=t=in:st=0:d=${musicConfig.fadeIn},` +
          `afade=t=out:st=${fadeOutStart}:d=${musicConfig.fadeOut}[music];` +
          `[narration][music]amix=inputs=2:duration=first:dropout_transition=2[audio_out]`,
        '-map', '0:v', // Video from input 0
        '-map', '[audio_out]', // Mixed audio
        '-c:v', 'copy', // Copy video (already encoded)
        '-c:a', 'aac', // Encode mixed audio to AAC
        '-b:a', '192k',
        '-shortest',
        outputPath,
      ],
      log
    );

    log.info({ outputPath }, 'Final video with background music assembled');
  } finally {
    // Cleanup temp files
    const tempFiles = [videoListPath, audioListPath, concatVideoPath, concatAudioPath];
    for (const file of tempFiles) {
      try {
        if (fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
      } catch (e) {
        log.warn({ file, err: e.message }, 'Cleanup of temp file failed (non-fatal)');
      }
    }
  }
}

/**
 * Assembles final video from silent clips + audio files.
 * Uses concat demuxer for fast copy-codec concatenation.
 *
 * AUDIO-FIRST APPROACH:
 * 1. Concat all silent video clips (copy codec - fast)
 * 2. Concat all audio files (copy codec - fast)
 * 3. Mux final video + audio together
 * 4. Perfect sync because video was rendered to exact audio duration
 *
 * @param {string[]} silentClipPaths - Silent video clips (video stream only)
 * @param {string[]} audioPaths - Audio files (in same order)
 * @param {string} outputPath - Final video output
 * @param {Object} log
 */
async function assembleFinalVideo(silentClipPaths, audioPaths, outputPath, log, preset = 'medium', crf = 23) {
  // Special case: single scene
  if (silentClipPaths.length === 1) {
    log.info("Single scene — muxing video + audio directly");
    
    await runFFmpeg([
      "-y",
      "-i", silentClipPaths[0],
      "-i", audioPaths[0],
      "-c:v", "copy",  // Copy video stream (already encoded)
      "-c:a", "aac",   // Encode audio to AAC for MP4 container
      "-b:a", "192k",
      "-shortest",
      outputPath
    ], log);
    
    log.info({ outputPath }, "Single scene video assembled");
    return;
  }

  const tempDir = path.dirname(outputPath);
  const videoListPath = path.join(tempDir, "_video_concat.txt");
  const audioListPath = path.join(tempDir, "_audio_concat.txt");
  const concatVideoPath = path.join(tempDir, "_concat_video.mp4");
  const concatAudioPath = path.join(tempDir, "_concat_audio.mp3");

  try {
    // Step 1: Create concat list files
    const videoList = silentClipPaths
      .map(p => `file '${p.replace(/\\/g, '/')}'`)
      .join("\n");
    fs.writeFileSync(videoListPath, videoList, "utf8");

    const audioList = audioPaths
      .map(p => `file '${p.replace(/\\/g, '/')}'`)
      .join("\n");
    fs.writeFileSync(audioListPath, audioList, "utf8");

    log.info({ clipCount: silentClipPaths.length }, "Concatenating silent video clips");

    // Step 2: Concat silent videos (copy codec - no re-encode)
    await runFFmpeg([
      "-y",
      "-f", "concat",
      "-safe", "0",
      "-i", videoListPath,
      "-c", "copy",
      concatVideoPath
    ], log);

    log.info({ audioCount: audioPaths.length }, "Concatenating audio files");

    // Step 3: Concat audio files (copy codec)
    await runFFmpeg([
      "-y",
      "-f", "concat",
      "-safe", "0",
      "-i", audioListPath,
      "-c", "copy",
      concatAudioPath
    ], log);

    log.info("Muxing final video + audio");

    // Step 4: Mux video + audio together
    await runFFmpeg([
      "-y",
      "-i", concatVideoPath,
      "-i", concatAudioPath,
      "-c:v", "copy",  // Copy video stream (already encoded)
      "-c:a", "aac",   // Re-encode audio to AAC for MP4 container
      "-b:a", "128k",
      "-shortest",     // Stop at shorter stream (should be equal)
      outputPath
    ], log);

    log.info({ outputPath }, "Final video assembled");

  } finally {
    // Cleanup temp files
    const tempFiles = [videoListPath, audioListPath, concatVideoPath, concatAudioPath];
    for (const file of tempFiles) {
      try {
        if (fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
      } catch (e) {
        log.warn({ file, err: e.message }, "Cleanup of temp file failed (non-fatal)");
      }
    }
  }
}

// ─── Main entry point ─────────────────────────────────────────────────────────

async function renderVideo(scenes, jobId, log, onProgress, modeConfig = null, musicConfig = null, options = {}) {
  // options.onlyScenes: scene indexes to (re)render; every other scene reuses its kept clip when present.
  // options.outputName: file name inside the job's export folder (default video.mp4).
  const onlyScenes = Array.isArray(options.onlyScenes) ? new Set(options.onlyScenes) : null;
  // Use mode config resolution if available, fallback to defaults
  const OUTPUT_WIDTH_DYNAMIC = modeConfig?.resolution?.width ?? 1920;
  const OUTPUT_HEIGHT_DYNAMIC = modeConfig?.resolution?.height ?? 1080;
  const OUTPUT_FPS_DYNAMIC = modeConfig?.fps ?? 30;
  const RENDERING_PRESET = modeConfig?.rendering?.preset ?? 'medium';
  const RENDERING_CRF = modeConfig?.rendering?.crf ?? 23;
  
  // Log mode-specific rendering settings
  if (modeConfig) {
    log.info(
      {
        videoMode: modeConfig.id,
        resolution: `${OUTPUT_WIDTH_DYNAMIC}x${OUTPUT_HEIGHT_DYNAMIC}`,
        aspectRatio: modeConfig.aspectRatio,
        fps: OUTPUT_FPS_DYNAMIC,
        preset: RENDERING_PRESET,
        crf: RENDERING_CRF,
      },
      'Using rendering settings from video mode configuration'
    );
  }
  
  const clipsDir = path.join(config.storage.jobs, jobId, "clips");
  const exportsDir = path.join(config.storage.exports, jobId);

  fs.mkdirSync(clipsDir, { recursive: true });
  fs.mkdirSync(exportsDir, { recursive: true });

  const silentClipPaths = [];
  const audioPaths = [];

  // Phase 2: Render silent video for each scene
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    
    // Validate scene has actual duration from audio
    if (!scene.actualDuration || scene.actualDuration <= 0) {
      throw new RenderError(
        `Scene ${i} missing actualDuration - audio must be generated first`
      );
    }
    if (!scene.audioPath || !fs.existsSync(scene.audioPath)) {
      throw new RenderError(
        `Scene ${i} missing audio file: ${scene.audioPath}`
      );
    }
    
    const clipPath = path.join(clipsDir, `clip_${scene.index}.mp4`);

    // Fast path for "swap this visual": untouched scenes reuse their finished clip (captions already burned in).
    if (onlyScenes && !onlyScenes.has(scene.index) && fs.existsSync(clipPath) && fs.statSync(clipPath).size > 0) {
      silentClipPaths.push(clipPath);
      audioPaths.push(scene.audioPath);
      if (onProgress) {
        onProgress({ stage: "rendering", percent: Math.round(((i + 1) / scenes.length) * 90), message: `Reused scene ${i + 1} of ${scenes.length}` });
      }
      continue;
    }

    // Per-scene error isolation: a single scene failing (e.g. FFmpeg chokes on
    // unusual characters in a drawtext filter) must NOT abort the whole render.
    // Fall back to a solid black clip of the correct duration so the final
    // video keeps all its audio and timing intact.
    try {
      await renderSceneClip(scene, clipPath, log, OUTPUT_WIDTH_DYNAMIC, OUTPUT_HEIGHT_DYNAMIC, OUTPUT_FPS_DYNAMIC, modeConfig);
    } catch (sceneErr) {
      log.error(
        { sceneIndex: scene.index, err: sceneErr.message },
        `Scene ${scene.index} render failed — substituting black frame clip`
      );
      // Render a plain black silent clip of the exact correct duration
      await runFFmpeg([
        "-y",
        "-f", "lavfi",
        "-i", `color=c=black:s=${OUTPUT_WIDTH_DYNAMIC}x${OUTPUT_HEIGHT_DYNAMIC}:r=${OUTPUT_FPS_DYNAMIC}`,
        "-t", String(scene.actualDuration),
        "-an",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        clipPath,
      ], log);
    }

    // Burn word-timed captions into the clip (non-fatal on failure)
    await burnCaptions(clipPath, scene, modeConfig, log, {
      width: OUTPUT_WIDTH_DYNAMIC,
      height: OUTPUT_HEIGHT_DYNAMIC,
      fps: OUTPUT_FPS_DYNAMIC,
    });

    silentClipPaths.push(clipPath);
    audioPaths.push(scene.audioPath);

    if (onProgress) {
      onProgress({
        stage: "rendering",
        percent: Math.round(((i + 1) / scenes.length) * 90),
        message: `Rendered scene ${i + 1} of ${scenes.length}`,
      });
    }
  }

  const outputPath = path.join(exportsDir, options.outputName || "video.mp4");
  
  // Phase 3: Assemble final video with background music
  log.info({ sceneCount: scenes.length, hasMusic: !!musicConfig }, "Assembling final video");
  
  if (musicConfig && musicConfig.path) {
    // Assemble with background music
    await assembleFinalVideoWithMusic(
      silentClipPaths,
      audioPaths,
      musicConfig,
      outputPath,
      log,
      RENDERING_PRESET,
      RENDERING_CRF
    );
  } else {
    // Standard assembly without music
    await assembleFinalVideo(silentClipPaths, audioPaths, outputPath, log, RENDERING_PRESET, RENDERING_CRF);
  }

  // Sound design: whooshes / hits laid under the finished audio (non-fatal)
  if (config.features?.sfx !== false) {
    try {
      const { planSfxEvents, writeSfxWav, mixSfxIntoVideo } = require("../audio/sfx");
      const events = planSfxEvents(scenes);
      if (events.length) {
        const total = scenes.reduce((n, sc) => n + (Number(sc.actualDuration) || 0), 0) + 1;
        const wav = path.join(exportsDir, "_sfx.wav");
        writeSfxWav(events, total, wav);
        try { await mixSfxIntoVideo(outputPath, wav, config.features.sfxVolume, log); } finally { try { fs.unlinkSync(wav); } catch { /* ignore */ } }
        log.info({ events: events.length }, "Sound design mixed in");
      }
    } catch (sfxErr) {
      log.warn({ err: sfxErr.message }, "Sound design failed - video keeps its original audio");
    }
  }

  // Ending hold: the last picture stays a beat after the final word (VPOS_END_HOLD seconds, 0 = off)
  await addEndHold(outputPath, Number(config.features?.endHold) || 0, log, { preset: RENDERING_PRESET, crf: RENDERING_CRF });

  if (onProgress) {
    onProgress({
      stage: "rendering",
      percent: 100,
      message: "Video rendering complete",
    });
  }

  // Intermediate clips are KEPT (VPOS_KEEP_CLIPS, default on) so "swap this visual" only re-renders one scene.
  if (config.features?.keepClips === false) {
    for (const clipPath of silentClipPaths) {
      try {
        fs.unlinkSync(clipPath);
      } catch {
        /* non-fatal */
      }
    }
  }

  return outputPath;
}

module.exports = { renderVideo, renderShotsClip, renderSceneClip, getVideoDuration, MOTION_MOVES, pickMotionMove, buildMotionFilter, renderMotionImageClip };
