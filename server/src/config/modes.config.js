'use strict';

/**
 * Video Mode Configuration System
 * 
 * Defines production presets for different video types.
 * Each mode controls:
 * - Aspect ratio and resolution
 * - Scene pacing and duration
 * - Visual style and transitions
 * - Animation intensity
 * - Caption/subtitle styling
 * - Asset selection preferences
 * - Voice pacing
 * - Rendering presets
 * 
 * NEW MODES can be added by creating a new configuration object.
 * The rendering pipeline reads these settings instead of using hardcoded values.
 */

const VIDEO_MODES = {
  /**
   * DOCUMENTARY MODE
   * Cinematic, slow-paced, Netflix-style documentaries
   * Optimized for: Educational content, historical narratives, in-depth analysis
   */
  documentary: {
    id: 'documentary',
    label: 'Documentary',
    description: 'Cinematic, slow-paced production with dramatic visuals',
    
    // Video format
    aspectRatio: '16:9',
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    
    // Scene timing
    timing: {
      averageSceneDuration: 8, // seconds (baseline, audio determines actual)
      minSceneDuration: 4,
      maxSceneDuration: 20,
      pacingMultiplier: 1.0, // 1.0 = normal, >1.0 = slower
    },
    
    // Visual style
    visual: {
      transitionStyle: 'crossfade', // crossfade, hard_cut, fade_to_black
      transitionDuration: 0.8, // seconds
      kenBurnsIntensity: 'moderate', // none, light, moderate, intense
      kenBurnsMaxDuration: 30, // seconds (beyond this, use static)
      zoomSpeed: 0.0008, // Ken Burns zoom speed per frame
      cameraMovement: 'slow_pan', // static, slow_pan, dynamic
      colorGrading: 'cinematic', // neutral, cinematic, vibrant, muted
    },
    
    // Asset preferences
    assets: {
      preferVideo: true, // Prefer video over images when available
      preferWikimedia: true, // Prefer real entity images when available
      videoToImageRatio: 0.6, // 60% video, 40% images (target)
      allowPrimitives: false, // DISABLED - No graphics (stat cards, charts, etc.)
      primitiveFrequency: 0, // No primitives
    },
    
    // Captions/Subtitles
    captions: {
      enabled: true,
      placement: 'bottom', // bottom, top, center
      fontSize: 48, // base font size in pixels
      fontWeight: 'bold',
      backgroundColor: 'black@0.7',
      textColor: 'white',
      maxCharsPerLine: 45,
      linesPerScene: 2,
      animationStyle: 'fade_in', // none, fade_in, slide_up, word_by_word
    },
    
    // Voice/Audio
    voice: {
      pacingMultiplier: 1.0, // 1.0 = default TTS speed
      recommendedVoices: ['en-US-BrianNeural', 'en-US-ChristopherNeural'],
      pauseBetweenScenes: 0.5, // seconds of silence between scenes
    },
    
    // Rendering
    rendering: {
      preset: 'medium', // ultrafast, superfast, veryfast, faster, fast, medium, slow, slower, veryslow
      crf: 23, // Constant Rate Factor (lower = better quality, 18-28 typical)
      pixelFormat: 'yuv420p',
      audioBitrate: '192k',
      outputFormat: 'mp4',
    },
  },

  /**
   * SHORT MODE
   * Fast-paced, vertical videos for social media (TikTok, Reels, Shorts)
   * Optimized for: Quick consumption, mobile viewing, high engagement
   */
  short: {
    id: 'short',
    label: 'Short',
    description: 'Fast-paced vertical video for social media (9:16)',
    
    aspectRatio: '9:16',
    resolution: { width: 1080, height: 1920 },
    fps: 30,
    
    timing: {
      averageSceneDuration: 3, // Much faster cuts
      minSceneDuration: 1.5,
      maxSceneDuration: 6,
      pacingMultiplier: 1.3, // 30% faster pacing
    },
    
    visual: {
      transitionStyle: 'hard_cut', // No crossfades - pure cuts
      transitionDuration: 0, // Instant cuts
      kenBurnsIntensity: 'intense', // Maximum zoom movement
      kenBurnsMaxDuration: 10,
      zoomSpeed: 0.0015, // Much faster zooms
      cameraMovement: 'dynamic', // More energy
      colorGrading: 'vibrant', // Punchy colors
    },
    
    assets: {
      preferVideo: true, // Lots of motion
      preferWikimedia: false, // Stock more reliable for fast pace
      videoToImageRatio: 0.8, // 80% video for maximum energy
      allowPrimitives: false, // DISABLED - No graphics
      primitiveFrequency: 0, // No primitives
    },
    
    captions: {
      enabled: true,
      placement: 'center', // Center for mobile readability
      fontSize: 72, // Much larger for mobile
      fontWeight: 'black', // Extra bold
      backgroundColor: 'black@0.8',
      textColor: 'white',
      maxCharsPerLine: 25, // Shorter lines for vertical
      linesPerScene: 3,
      animationStyle: 'word_by_word', // High engagement
    },
    
    voice: {
      pacingMultiplier: 1.2, // 20% faster speech
      recommendedVoices: ['en-US-AndrewNeural'],
      pauseBetweenScenes: 0.2, // Minimal pauses
    },
    
    rendering: {
      preset: 'fast',
      crf: 25, // Slightly lower quality for faster encoding
      pixelFormat: 'yuv420p',
      audioBitrate: '128k',
      outputFormat: 'mp4',
    },
  },

  /**
   * PODCAST MODE
   * Audio-focused with minimal visuals
   * Optimized for: Interviews, discussions, audio content with video wrapper
   */
  podcast: {
    id: 'podcast',
    label: 'Podcast',
    description: 'Audio-focused with static or minimal visuals',
    
    aspectRatio: '16:9',
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    
    timing: {
      averageSceneDuration: 15, // Long scenes
      minSceneDuration: 10,
      maxSceneDuration: 60,
      pacingMultiplier: 0.8, // Slower, relaxed
    },
    
    visual: {
      transitionStyle: 'fade_to_black',
      transitionDuration: 1.2,
      kenBurnsIntensity: 'none', // Mostly static
      kenBurnsMaxDuration: 0,
      zoomSpeed: 0,
      cameraMovement: 'static',
      colorGrading: 'muted', // Subtle, not distracting
    },
    
    assets: {
      preferVideo: false, // Mostly static images
      preferWikimedia: false,
      videoToImageRatio: 0.1, // 90% images, minimal video
      allowPrimitives: false, // No graphics - audio is focus
      primitiveFrequency: 0,
    },
    
    captions: {
      enabled: true,
      placement: 'bottom',
      fontSize: 42,
      fontWeight: 'normal',
      backgroundColor: 'black@0.5',
      textColor: 'white',
      maxCharsPerLine: 50,
      linesPerScene: 2,
      animationStyle: 'none', // No animation distraction
    },
    
    voice: {
      pacingMultiplier: 0.9, // Slightly slower, conversational
      recommendedVoices: ['en-US-ChristopherNeural'],
      pauseBetweenScenes: 0.8, // Natural breathing room
    },
    
    rendering: {
      preset: 'medium',
      crf: 26, // Lower video quality - audio is priority
      pixelFormat: 'yuv420p',
      audioBitrate: '256k', // Higher audio quality
      outputFormat: 'mp4',
    },
  },

  /**
   * SLIDESHOW MODE
   * Images only with smooth transitions
   * Optimized for: Photo essays, travel content, portfolios
   */
  slideshow: {
    id: 'slideshow',
    label: 'Slideshow',
    description: 'Images only with smooth Ken Burns transitions',
    
    aspectRatio: '16:9',
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    
    timing: {
      averageSceneDuration: 6,
      minSceneDuration: 4,
      maxSceneDuration: 12,
      pacingMultiplier: 1.0,
    },
    
    visual: {
      transitionStyle: 'crossfade',
      transitionDuration: 1.5, // Long, smooth crossfades
      kenBurnsIntensity: 'light', // Subtle movement
      kenBurnsMaxDuration: 15,
      zoomSpeed: 0.0005, // Slow, elegant zoom
      cameraMovement: 'slow_pan',
      colorGrading: 'neutral', // Keep photo colors authentic
    },
    
    assets: {
      preferVideo: false, // NO VIDEO - images only
      preferWikimedia: true, // Real photos
      videoToImageRatio: 0, // 100% images
      allowPrimitives: false, // Pure photo slideshow
      primitiveFrequency: 0,
    },
    
    captions: {
      enabled: true,
      placement: 'bottom',
      fontSize: 52,
      fontWeight: 'normal',
      backgroundColor: 'transparent', // Clean overlay
      textColor: 'white',
      maxCharsPerLine: 40,
      linesPerScene: 2,
      animationStyle: 'fade_in',
    },
    
    voice: {
      pacingMultiplier: 0.95, // Slightly slower, contemplative
      recommendedVoices: ['en-US-BrianNeural'],
      pauseBetweenScenes: 0.7,
    },
    
    rendering: {
      preset: 'slow', // High quality for photos
      crf: 20, // Better quality for images
      pixelFormat: 'yuv420p',
      audioBitrate: '192k',
      outputFormat: 'mp4',
    },
  },

  /**
   * EXPLAINER MODE
   * Educational content with frequent graphics
   * Optimized for: Tutorials, how-tos, educational videos
   */
  explainer: {
    id: 'explainer',
    label: 'Explainer',
    description: 'Educational content with statistics and diagrams',
    
    aspectRatio: '16:9',
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    
    timing: {
      averageSceneDuration: 6,
      minSceneDuration: 3,
      maxSceneDuration: 12,
      pacingMultiplier: 1.1, // Slightly faster, engaging
    },
    
    visual: {
      transitionStyle: 'crossfade',
      transitionDuration: 0.5,
      kenBurnsIntensity: 'light',
      kenBurnsMaxDuration: 20,
      zoomSpeed: 0.0006,
      cameraMovement: 'slow_pan',
      colorGrading: 'vibrant', // Clear, bright
    },
    
    assets: {
      preferVideo: false, // Images and graphics
      preferWikimedia: false,
      videoToImageRatio: 0.3, // 30% video, 70% images/graphics
      allowPrimitives: false, // DISABLED - No graphics
      primitiveFrequency: 0, // No primitives
    },
    
    captions: {
      enabled: true,
      placement: 'bottom',
      fontSize: 50,
      fontWeight: 'bold',
      backgroundColor: 'black@0.7',
      textColor: 'white',
      maxCharsPerLine: 42,
      linesPerScene: 2,
      animationStyle: 'slide_up',
    },
    
    voice: {
      pacingMultiplier: 1.05, // Slightly faster, informative
      recommendedVoices: ['en-US-AndrewNeural', 'en-US-BrianNeural'],
      pauseBetweenScenes: 0.4,
    },
    
    rendering: {
      preset: 'medium',
      crf: 23,
      pixelFormat: 'yuv420p',
      audioBitrate: '192k',
      outputFormat: 'mp4',
    },
  },

  /**
   * TIMELINE MODE
   * Historical/chronological narratives with dates
   * Optimized for: History content, biographies, event sequences
   */
  timeline: {
    id: 'timeline',
    label: 'Timeline',
    description: 'Chronological narratives with dates and historical context',
    
    aspectRatio: '16:9',
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    
    timing: {
      averageSceneDuration: 7,
      minSceneDuration: 4,
      maxSceneDuration: 15,
      pacingMultiplier: 1.0,
    },
    
    visual: {
      transitionStyle: 'crossfade',
      transitionDuration: 0.7,
      kenBurnsIntensity: 'moderate',
      kenBurnsMaxDuration: 25,
      zoomSpeed: 0.0007,
      cameraMovement: 'slow_pan',
      colorGrading: 'cinematic', // Dramatic, historical feel
    },
    
    assets: {
      preferVideo: false, // Historical images
      preferWikimedia: true, // PRIORITY: Real historical images
      videoToImageRatio: 0.2, // 80% images (historical photos)
      allowPrimitives: false, // DISABLED - No graphics
      primitiveFrequency: 0, // No primitives
    },
    
    captions: {
      enabled: true,
      placement: 'bottom',
      fontSize: 46,
      fontWeight: 'bold',
      backgroundColor: 'black@0.7',
      textColor: 'white',
      maxCharsPerLine: 45,
      linesPerScene: 2,
      animationStyle: 'fade_in',
    },
    
    voice: {
      pacingMultiplier: 0.95, // Deliberate, historical narration
      recommendedVoices: ['en-US-BrianNeural', 'en-US-ChristopherNeural'],
      pauseBetweenScenes: 0.6,
    },
    
    rendering: {
      preset: 'medium',
      crf: 23,
      pixelFormat: 'yuv420p',
      audioBitrate: '192k',
      outputFormat: 'mp4',
    },
  },

  /**
   * NOSTALGIA MODE
   * "Vanished Everyday Life" documentaries for mature audiences (40+ Tier-1 countries)
   * Optimized for: Wistful reflection, historical accuracy, slower pacing for mature demographic
   */
  nostalgia: {
    id: 'nostalgia',
    label: 'Nostalgia',
    description: 'Wistful period documentaries with authentic vintage aesthetics for mature audiences',
    
    aspectRatio: '16:9',
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    
    // Timing - SLOWER for mature demographic
    timing: {
      averageSceneDuration: 9, // Longer than standard documentary (8s)
      minSceneDuration: 4.5, // UP from standard 3-4s - allows mature audience to process nostalgic imagery
      maxSceneDuration: 25, // Extended for reflective moments
      pacingMultiplier: 0.85, // 15% slower than standard - deliberate, contemplative
    },
    
    // Visual style - Authentic period aesthetic
    visual: {
      transitionStyle: 'crossfade', // Smooth, nostalgic transitions
      transitionDuration: 1.2, // Longer, more gentle transitions
      kenBurnsIntensity: 'light', // Subtle movement - let the nostalgia speak
      kenBurnsMaxDuration: 35, // Longer holds on period images
      zoomSpeed: 0.0005, // Very slow, contemplative zoom
      cameraMovement: 'slow_pan', // Gentle, reflective
      colorGrading: 'vintage', // Warm tones, slight grain, period feel
    },
    
    // Asset preferences - STRICT vintage/archival focus
    assets: {
      preferVideo: false, // Archival photos more authentic than stock video
      preferWikimedia: true, // PRIORITY: Real historical/vintage images
      videoToImageRatio: 0.3, // 70% images (vintage photos), 30% video (archival footage)
      allowPrimitives: false, // DISABLED - Pure vintage authenticity
      primitiveFrequency: 0,
      // SPECIAL: Temporal filtering enabled (enforces vintage/archival keywords)
      temporalFiltering: true,
      requireVintageQualifiers: true, // Force "vintage", "1970s", etc. in ALL searches
    },
    
    // Captions - Mature, readable
    captions: {
      enabled: true,
      placement: 'bottom',
      fontSize: 50, // Slightly larger for mature eyes
      fontWeight: 'normal', // Not bold - softer, more elegant
      backgroundColor: 'black@0.6', // Subtle, not harsh
      textColor: 'white',
      maxCharsPerLine: 40, // Shorter lines, easier reading
      linesPerScene: 2,
      animationStyle: 'fade_in', // Gentle, not jarring
    },
    
    // Voice/Audio - CINEMATIC VOICE PROFILE for mature demographic
    voice: {
      pacingMultiplier: 0.85, // 15% slower speech - deliberate, reflective
      recommendedVoices: ['en-US-ChristopherNeural', 'en-US-BrianNeural'], // Warm, mature voices
      pauseBetweenScenes: 0.9, // Longer pauses for reflection
      pauseAtSentenceBoundaries: true, // Natural narrative breathing
      // AUDIO MASTERING PROFILE
      audioMastering: {
        warmthBoost: 150, // Hz - Boost warm frequencies for nostalgic tone
        bassEnhancement: +3, // dB - Richer, fuller voice
        trebleRolloff: -1, // dB - Softer highs, less harsh
        compressionRatio: 2.5, // Gentle compression for consistent warmth
        addSubtleReverb: true, // Light reverb for cinematic depth
      },
    },
    
    // Rendering - High quality for mature, discerning audience
    rendering: {
      preset: 'slow', // Higher quality - this demographic values authenticity
      crf: 21, // Better quality than standard (23)
      pixelFormat: 'yuv420p',
      audioBitrate: '256k', // Higher audio quality for voice clarity
      outputFormat: 'mp4',
    },
    
    // SPECIAL RULES FOR THIS MODE
    specialRules: {
      nostalgiaMode: true, // Activates RULE 18 in Gemini prompt
      eraDetection: true, // Auto-detect era from script (1950s, 1970s, etc.)
      modernTechExclusion: true, // Forbid smartphones, modern cars, etc.
      authenticityPriority: 'high', // Prioritize archival over modern stock
      demographicTarget: '40+', // Mature audience
      emotionalTone: 'wistful_reflection', // Guide visual selection
    },
  },
};

/**
 * Get mode configuration by ID.
 * Falls back to 'documentary' if mode not found.
 * 
 * @param {string} modeId - Mode identifier
 * @returns {Object} Mode configuration object
 */
function getModeConfig(modeId) {
  const mode = VIDEO_MODES[modeId];
  if (!mode) {
    console.warn(`Unknown video mode "${modeId}", falling back to documentary`);
    return VIDEO_MODES.documentary;
  }
  return mode;
}

/**
 * Get list of all available modes for frontend display.
 * 
 * @returns {Array} Array of mode metadata objects
 */
function getAvailableModes() {
  return Object.values(VIDEO_MODES).map(mode => ({
    id: mode.id,
    label: mode.label,
    description: mode.description,
    aspectRatio: mode.aspectRatio,
  }));
}

/**
 * Validate that a mode ID is valid.
 * 
 * @param {string} modeId - Mode identifier to validate
 * @returns {boolean} True if valid
 */
function isValidMode(modeId) {
  return Object.keys(VIDEO_MODES).includes(modeId);
}

module.exports = {
  VIDEO_MODES,
  getModeConfig,
  getAvailableModes,
  isValidMode,
};
