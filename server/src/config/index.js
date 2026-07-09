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

const ttsProvider = optionalEnv("VPOS_TTS_PROVIDER", "mock");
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
    secret: optionalEnv("JWT_SECRET", "your-secret-key-change-in-production"),
    expiresIn: optionalEnv("JWT_EXPIRES_IN", "15m"),
    refreshExpiresIn: optionalEnv("JWT_REFRESH_EXPIRES_IN", "7d"),
  },
};

module.exports = config;
