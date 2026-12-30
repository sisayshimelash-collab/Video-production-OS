"use strict";

require("dotenv").config();

const path = require("path");

/**
 * Reads and validates all environment variables at startup.
 * Import this module instead of reading process.env directly anywhere else.
 *
 * Throws on startup if required variables are missing.
 * This ensures misconfiguration fails immediately, not mid-job.
 */

function requireEnv(key) {
  const value = process.env[key];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value.trim();
}

function optionalEnv(key, defaultValue = "") {
  const value = process.env[key];
  return value && value.trim() !== "" ? value.trim() : defaultValue;
}

const VALID_TTS_PROVIDERS = ["mock", "elevenlabs", "openai", "edge-tts", "fish-audio"];
const VALID_LOG_LEVELS = ["debug", "info", "warn", "error"];

// Fish Audio is the primary voice. `mock` writes SILENT audio, so it is only the default under test; a real
// run needs a real provider, and the checks below fail fast when its key is missing.
const ttsProvider = optionalEnv("VPOS_TTS_PROVIDER", process.env.NODE_ENV === "test" ? "mock" : "fish-audio");
if (!VALID_TTS_PROVIDERS.includes(ttsProvider)) {
  throw new Error(
    `Invalid VPOS_TTS_PROVIDER: "${ttsProvider}". Must be one of: ${VALID_TTS_PROVIDERS.join(", ")}`,
  );
}

const logLevel = optionalEnv("VPOS_LOG_LEVEL", "info");
if (!VALID_LOG_LEVELS.includes(logLevel)) {
  throw new Error(
    `Invalid VPOS_LOG_LEVEL: "${logLevel}". Must be one of: ${VALID_LOG_LEVELS.join(", ")}`,
  );
}

// Validate API keys for providers that require them
if (ttsProvider === "mock" && process.env.NODE_ENV !== "test") {
  console.warn("[config] VPOS_TTS_PROVIDER=mock: videos will have SILENT narration. Set fish-audio or edge-tts for a real voice.");
}
if (ttsProvider === "elevenlabs" && !process.env.VPOS_ELEVENLABS_API_KEY) {
  throw new Error(
    'VPOS_TTS_PROVIDER is "elevenlabs" but VPOS_ELEVENLABS_API_KEY is not set',
  );
}
if (ttsProvider === "openai" && !process.env.VPOS_OPENAI_API_KEY) {
  throw new Error(
    'VPOS_TTS_PROVIDER is "openai" but VPOS_OPENAI_API_KEY is not set',
  );
}
if (ttsProvider === "fish-audio" && !process.env.FISH_API_KEY) {
  throw new Error(
    'VPOS_TTS_PROVIDER is "fish-audio" but FISH_API_KEY is not set',
  );
}

// JWT secret: a known placeholder lets anyone forge tokens. Production refuses to start with one.
const DEFAULT_JWT_SECRET = "your-secret-key-change-in-production";
const jwtSecret = optionalEnv("JWT_SECRET", DEFAULT_JWT_SECRET);
const jwtSecretWeak = jwtSecret === DEFAULT_JWT_SECRET || jwtSecret.length < 32 || /change[-_ ]?(this|me|in[-_ ]production)/i.test(jwtSecret);
if (jwtSecretWeak) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET is missing or is a placeholder/too short (need 32+ random characters). Refusing to start in production.");
  }
  if (process.env.NODE_ENV !== "test") {
    console.warn("[config] JWT_SECRET is a placeholder or shorter than 32 characters. Fine for local use; production will refuse to start.");
  }
}

const storagePath = optionalEnv("VPOS_STORAGE_PATH", "./storage");

const config = {
  server: {
    port: parseInt(optionalEnv("VPOS_PORT", "3001"), 10),
  },

  storage: {
    root: path.resolve(storagePath),
    jobs: path.resolve(storagePath, "jobs"),
    cache: {
      assets: path.resolve(storagePath, "cache", "assets"),
      tts: path.resolve(storagePath, "cache", "tts"),
    },
    exports: path.resolve(storagePath, "exports"),
  },

  ffmpeg: {
    path: optionalEnv("VPOS_FFMPEG_PATH", "ffmpeg"),
  },

  tts: {
    provider: ttsProvider,
    elevenlabs: {
      apiKey: optionalEnv("VPOS_ELEVENLABS_API_KEY"),
      voiceId: optionalEnv("VPOS_ELEVENLABS_VOICE_ID", "21m00Tcm4TlvDq8ikWAM"),
    },
    openai: {
      apiKey: optionalEnv("VPOS_OPENAI_API_KEY"),
      voice: optionalEnv("VPOS_OPENAI_VOICE", "alloy"),
    },
    edgeTts: {
      // 'python' on Windows, 'python3' on Mac/Linux
      pythonPath: optionalEnv("VPOS_EDGE_TTS_PYTHON", "python"),
      voice: optionalEnv("VPOS_EDGE_TTS_VOICE", "en-US-AndrewNeural"),
      rate: optionalEnv("VPOS_EDGE_TTS_RATE", "+5%"),
      volume: optionalEnv("VPOS_EDGE_TTS_VOLUME", "+0%"),
      timeout: parseInt(optionalEnv("VPOS_EDGE_TTS_TIMEOUT", "60"), 10),
    },
    fishAudio: {
      apiKey: optionalEnv("FISH_API_KEY"),
      model: optionalEnv("FISH_MODEL", "s2.1-pro-free"), // Free tier by default!
      voices: {
        nightmare: optionalEnv("FISH_VOICE_NIGHTMARE"),
        slax: optionalEnv("FISH_VOICE_SLAX"),
      },
    },
  },

  assets: {
    pexels: {
      apiKey: optionalEnv("VPOS_PEXELS_API_KEY"),
    },
    pixabay: {
      apiKey: optionalEnv("VPOS_PIXABAY_API_KEY"),
    },
    unsplash: {
      accessKey: optionalEnv("VPOS_UNSPLASH_ACCESS_KEY"),
    },
  },

  // Wikimedia asks API clients to send a descriptive User-Agent. Contact details are optional and
  // must be supplied by the operator via env — never hardcode personal addresses in source.
  wikimedia: {
    userAgent: optionalEnv("VPOS_WIKIMEDIA_USER_AGENT", "VideoProductionOS/1.0 (self-hosted video tool) axios"),
  },

  // Optional — enables Gemini-powered visual prompts (1 call per job, not per scene)
  // Free tier: 1500 requests/day. Get a key at https://aistudio.google.com/apikey
  gemini: {
    apiKey: optionalEnv("VPOS_GEMINI_API_KEY"),
  },

  // Optional — Anthropic API key (kept for future use)
  anthropic: {
    apiKey: optionalEnv("VPOS_ANTHROPIC_API_KEY"),
  },

  logging: {
    level: logLevel,
  },

  // MySQL database configuration (for authentication)
  mysql: {
    host: optionalEnv("MYSQL_HOST", "localhost"),
    user: optionalEnv("MYSQL_USER", "root"),
    password: optionalEnv("MYSQL_PASSWORD", ""),
    database: optionalEnv("MYSQL_DATABASE", "visay_db"),
  },

  // JWT configuration
  jwt: {
    secret: jwtSecret,
    expiresIn: optionalEnv("JWT_EXPIRES_IN", "7d"), // Changed from 15m to 7d for persistent login
    refreshExpiresIn: optionalEnv("JWT_REFRESH_EXPIRES_IN", "30d"), // Extended to 30 days
  },

  // Feature flags
  // Source-shot recorder (headless Chrome). Leave chromePath empty to auto-detect.
  sources: {
    chromePath: optionalEnv("VPOS_CHROME_PATH", ""),
    fps: parseInt(optionalEnv("VPOS_SOURCE_FPS", "24"), 10),
  },

  features: {
    // Scene director v2: Gemini looks at each chosen visual and re-picks mismatches.
    // Needs VPOS_GEMINI_API_KEY; costs ~1 small vision call per 6 scenes (+ a few for repairs).
    visionCheck: optionalEnv("VPOS_VISION_CHECK", "true") === "true",
    // Cited-quote cards: only for quotations WITH a named speaker in the script (capped share of scenes).
    citedQuotes: optionalEnv("VPOS_CITED_QUOTES", "true") === "true",
    // Script profile: the AI reads the script's form/tone and each scene's visual intent, then adapts
    // pacing, caption style, keyword guidance and stat/concept cards. Falls back to heuristics offline.
    adaptiveProfile: optionalEnv("VPOS_ADAPTIVE_PROFILE", "true") === "true",
    // Keep per-scene clips after rendering so "swap this visual" re-renders one scene instead of the whole video.
    keepClips: optionalEnv("VPOS_KEEP_CLIPS", "true") === "true",
    // Eased, varied camera motion on still images (instead of static slides).
    imageMotion: optionalEnv("VPOS_IMAGE_MOTION", "true") === "true",
    // Fast cutting: long scenes are split into short shots, each with its own visual (VPOS_SHOTS=false = one visual per scene).
    shots: optionalEnv("VPOS_SHOTS", "true") === "true",
    // Match Score: every shot is scored 0-100 (text fit + Gemini look + quality) before rendering; weak ones are re-picked.
    matchScore: optionalEnv("VPOS_MATCH_SCORE", "true") === "true",
    matchMode: optionalEnv("VPOS_MATCH_MODE", "balanced"), // lenient | balanced | strict
    matchMaxRepairs: parseInt(optionalEnv("VPOS_MATCH_MAX_REPAIRS", "20"), 10),
    // "Show the source": film the Wikipedia passage that backs a fact (zoom + highlighter), CC BY-SA credited.
    sourceShots: optionalEnv("VPOS_SOURCE_SHOTS", "true") === "true",
    // Also look for the passage in public web articles (Google, falling back to DuckDuckGo) when Wikipedia has none.
    webSources: optionalEnv("VPOS_WEB_SOURCES", "true") === "true",
    sourceShotShare: parseFloat(optionalEnv("VPOS_SOURCE_SHOT_SHARE", "0.12")), // max share of scenes
    sourceShotMax: parseInt(optionalEnv("VPOS_SOURCE_SHOT_MAX", "8"), 10),      // max per video
    // 3D / motion-graphic clips (photo3d, stat3d, kinetic titles) made with headless Chrome; capped per video.
    motion3d: optionalEnv("VPOS_MOTION_3D", "true") === "true",
    motionMax: parseInt(optionalEnv("VPOS_MOTION_MAX", "10"), 10),
    // Sound design: synthesized whooshes / hits / ticks on cuts and 3D moves (level per edit style).
    sfx: optionalEnv("VPOS_SFX", "true") === "true",
    sfxVolume: parseFloat(optionalEnv("VPOS_SFX_VOLUME", "0.55")),
    // Stock clips are nudged toward a common brightness (capped +-0.07) so cuts stay cohesive and captions readable.
    grade: optionalEnv("VPOS_GRADE", "true") === "true",
    // Seconds the last picture is held after the final spoken word.
    endHold: parseFloat(optionalEnv("VPOS_END_HOLD", "0.6")),
    // AI-chosen data cards (numbers, bars, rings, timelines...) for scenes the rule planner skipped.
    aiCards: optionalEnv("VPOS_AI_CARDS", "true") === "true",
    // Camera moves on stock footage shots, and a colour look per script (auto | none | teal_orange | warm | cool | faded_film | bleach | mono_tint | vhs | glow | grain | vignette).
    camMoves: optionalEnv("VPOS_CAM_MOVES", "true") === "true",
    look: optionalEnv("VPOS_LOOK", "auto"),
    // Crossfade length between shots, seconds (0 = hard cuts).
    shotFade: parseFloat(optionalEnv("VPOS_SHOT_FADE", "0.2")),
    visionMaxRepairs: parseInt(optionalEnv("VPOS_VISION_MAX_REPAIRS", "8"), 10),
  },

  // Batch queue: videos rendered in a row without anyone watching.
  // Rendering is CPU-heavy, so the default is one at a time.
  batch: {
    concurrency: Math.max(1, parseInt(optionalEnv("VPOS_BATCH_CONCURRENCY", "1"), 10) || 1),
    maxAttempts: Math.max(1, parseInt(optionalEnv("VPOS_BATCH_MAX_ATTEMPTS", "2"), 10) || 2),
  },
};

module.exports = config;
