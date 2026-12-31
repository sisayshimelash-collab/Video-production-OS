"use strict";

const { getMusicById, getMusicByMoodAndEnergy, getMusicForNarrativeContext } = require('../../models/music.model');
const { getNicheById } = require('../../models/niche.model');
const { getContentById } = require('../../models/content.model');
const musicPoolModel = require('../../models/music-pool.model');

/**
 * Music Selector Service
 * 
 * Intelligent music selection based on:
 * 1. Content-specific custom music (highest priority)
 * 2. Niche default music
 * 3. Narrative-driven selection (uses narrative intelligence)
 * 4. Mode fallback (based on video mode)
 */

/**
 * Select background music for a job
 * 
 * Priority order:
 * 1. Content custom music (if contentId provided and has custom_music_id)
 * 2. Niche default music (if nicheId provided and has default_music_id)
 * 3. Narrative-driven selection (if narrativeContext provided)
 * 4. Mode-based fallback (based on videoMode)
 * 
 * @param {Object} options
 * @param {number} options.userId - Owner of the job; only this user's music is considered
 * @param {number} options.contentId - Optional content ID
 * @param {number} options.nicheId - Optional niche ID
 * @param {Object} options.narrativeContext - Optional narrative analysis
 * @param {string} options.videoMode - Video mode (documentary, short, etc.)
 * @param {Object} log - Logger instance
 * @returns {Promise<Object|null>} Selected music track with config, or null if no music
 */
async function selectMusicForJob({ userId, contentId, nicheId, narrativeContext, videoMode }, log) {
  try {
    // Priority 1: Content-specific custom music
    if (contentId) {
      const content = await getContentById(contentId, userId);
      if (content && content.customMusicId) {
        const music = await getMusicById(content.customMusicId, userId);
        if (music) {
          log.info({ 
            musicId: music.id, 
            name: music.name, 
            source: 'content_custom' 
          }, "Selected content custom music");
          
          return {
            music,
            config: {
              volume: 0.20,
              fadeIn: 2.0,
              fadeOut: 3.0,
            },
            source: 'content_custom',
          };
        }
      }
    }

    // Priority 2: Niche default music
    if (nicheId) {
      const niche = await getNicheById(nicheId, userId);
      if (niche && niche.defaultMusicId) {
        const music = await getMusicById(niche.defaultMusicId, userId);
        if (music) {
          log.info({ 
            musicId: music.id, 
            name: music.name, 
            nicheName: niche.name,
            source: 'niche_default' 
          }, "Selected niche default music");
          
          return {
            music,
            config: {
              volume: niche.musicVolume || 0.20,
              fadeIn: niche.musicFadeInSeconds || 2.0,
              fadeOut: niche.musicFadeOutSeconds || 3.0,
            },
            source: 'niche_default',
          };
        }
      }
    }

    // Priority 3: Narrative-driven selection
    if (narrativeContext && narrativeContext.emotionalFlow && narrativeContext.emotionalFlow.length > 0) {
      const music = await selectMusicByNarrative(narrativeContext, nicheId, userId, log);
      if (music) {
        // If music came from pool, it already has config
        if (music.config) {
          log.info({ 
            musicId: music.id, 
            name: music.name, 
            mood: music.mood,
            energy: music.energyLevel,
            source: 'narrative_driven_pool' 
          }, "Selected narrative-driven music from pool");
          
          return {
            music,
            config: music.config,
            source: 'narrative_driven_pool',
          };
        }
        
        // Otherwise use mode-based config
        log.info({ 
          musicId: music.id, 
          name: music.name, 
          mood: music.mood,
          energy: music.energyLevel,
          source: 'narrative_driven_global' 
        }, "Selected narrative-driven music from global library");
        
        return {
          music,
          config: getMusicConfigForMode(videoMode),
          source: 'narrative_driven_global',
        };
      }
    }

    // Priority 4: Mode-based fallback
    const music = await selectMusicByMode(videoMode, userId, log);
    if (music) {
      log.info({ 
        musicId: music.id, 
        name: music.name, 
        videoMode,
        source: 'mode_fallback' 
      }, "Selected mode fallback music");
      
      return {
        music,
        config: getMusicConfigForMode(videoMode),
        source: 'mode_fallback',
      };
    }

    log.info("No music selected - will render without background music");
    return null;

  } catch (err) {
    log.warn({ err }, "Music selection failed - continuing without music");
    return null;
  }
}

/**
 * Select music based on narrative context with multi-music pool support
 * Uses emotional flow analysis to determine mood and energy
 * 
 * @param {Object} narrativeContext - Narrative analysis data
 * @param {number|null} nicheId - Optional niche ID for music pool
 * @param {number|null} userId - Owner of the job
 * @param {Object} log - Logger instance
 * @returns {Promise<Object|null>} Selected music track
 */
async function selectMusicByNarrative(narrativeContext, nicheId, userId, log) {
  try {
    const { emotionalFlow, themes, structure } = narrativeContext;

    // Calculate average emotional intensity
    const avgIntensity = emotionalFlow.reduce((sum, f) => 
      sum + f.emotionalIntensity, 0
    ) / emotionalFlow.length;

    // Map emotional intensity to energy level
    let energyLevel;
    if (avgIntensity > 0.7) energyLevel = 'very_high';
    else if (avgIntensity > 0.5) energyLevel = 'high';
    else if (avgIntensity > 0.3) energyLevel = 'medium';
    else energyLevel = 'low';

    // Map themes to mood
    const themeMoodMap = {
      'innovation': 'inspiring',
      'conflict': 'tense',
      'triumph': 'epic',
      'reflection': 'calm',
      'discovery': 'mysterious',
      'success': 'uplifting',
      'struggle': 'dark',
      'journey': 'epic',
      'transformation': 'uplifting',
      'victory': 'epic',
      'challenge': 'tense',
      'achievement': 'inspiring',
      'crisis': 'dark',
      'peaceful': 'calm',
    };

    // Detect mood from themes or use documentary tone
    let mood = 'cinematic'; // Default
    
    if (themes && themes.documentaryTone) {
      const toneToMood = {
        'dark_cinematic': 'dark',
        'bright_educational': 'uplifting',
        'inspirational': 'inspiring',
        'investigative': 'mysterious',
      };
      mood = toneToMood[themes.documentaryTone] || 'cinematic';
    } else if (themes && Array.isArray(themes) && themes.length > 0) {
      // Try each theme until we find a mood mapping
      for (const theme of themes.slice(0, 3)) {
        const themeLower = theme.toLowerCase();
        for (const [key, mappedMood] of Object.entries(themeMoodMap)) {
          if (themeLower.includes(key)) {
            mood = mappedMood;
            break;
          }
        }
        if (mood !== 'cinematic') break;
      }
    }

    log.info({ 
      avgIntensity, 
      energyLevel, 
      mood,
      documentaryTone: themes?.documentaryTone
    }, "Calculated mood and energy from narrative analysis");

    // If nicheId provided, try music pool first
    if (nicheId) {
      const hasPool = await musicPoolModel.hasMultiMusicSetup(nicheId, userId);
      
      if (hasPool) {
        log.info({ nicheId, mood, energyLevel }, "Niche has multi-music pool - selecting from pool");
        
        // Get music from pool matching mood and energy
        const poolTracks = await musicPoolModel.getMusicByMoodAndEnergy(nicheId, userId, mood, energyLevel);
        
        if (poolTracks.length > 0) {
          // Select track with highest priority and least usage
          const selectedTrack = poolTracks[0];
          
          // Track usage
          await musicPoolModel.trackMusicUsage(selectedTrack.pool_id);
          
          log.info({
            musicId: selectedTrack.music_id,
            musicName: selectedTrack.music_name,
            mood: selectedTrack.effective_mood,
            energy: selectedTrack.effective_energy,
            timesUsed: selectedTrack.times_used,
            source: 'music_pool_mood_match'
          }, "Selected music from pool (mood match)");
          
          return {
            id: selectedTrack.music_id,
            name: selectedTrack.music_name,
            filePath: selectedTrack.file_path,
            durationSeconds: selectedTrack.duration_seconds,
            mood: selectedTrack.effective_mood,
            energyLevel: selectedTrack.effective_energy,
            tempoBpm: selectedTrack.tempo_bpm,
            genre: selectedTrack.genre,
            isLoopFriendly: selectedTrack.is_loop_friendly,
            tags: selectedTrack.tags,
            config: {
              volume: selectedTrack.effective_volume,
              fadeIn: selectedTrack.effective_fade_in,
              fadeOut: selectedTrack.effective_fade_out
            }
          };
        }
        
        // No exact mood/energy match - try relaxing constraints
        log.info({ nicheId, mood, energyLevel }, "No exact mood/energy match - trying relaxed constraints");
        
        // Try just mood match (any energy)
        const allPoolTracks = await musicPoolModel.getMusicPoolByNiche(nicheId, userId);
        const moodMatches = allPoolTracks.filter(t => t.effective_mood === mood);
        
        if (moodMatches.length > 0) {
          const selectedTrack = moodMatches.sort((a, b) => 
            (b.selection_priority - a.selection_priority) || (a.times_used - b.times_used)
          )[0];
          
          await musicPoolModel.trackMusicUsage(selectedTrack.pool_id);
          
          log.info({
            musicId: selectedTrack.music_id,
            musicName: selectedTrack.music_name,
            mood: selectedTrack.effective_mood,
            source: 'music_pool_mood_only'
          }, "Selected music from pool (mood only match)");
          
          return {
            id: selectedTrack.music_id,
            name: selectedTrack.music_name,
            filePath: selectedTrack.file_path,
            durationSeconds: selectedTrack.duration_seconds,
            mood: selectedTrack.effective_mood,
            energyLevel: selectedTrack.effective_energy,
            tempoBpm: selectedTrack.tempo_bpm,
            genre: selectedTrack.genre,
            isLoopFriendly: selectedTrack.is_loop_friendly,
            tags: selectedTrack.tags,
            config: {
              volume: selectedTrack.effective_volume,
              fadeIn: selectedTrack.effective_fade_in,
              fadeOut: selectedTrack.effective_fade_out
            }
          };
        }
        
        // Still no match - use default from pool
        const defaultTrack = await musicPoolModel.getDefaultMusic(nicheId, userId);
        if (defaultTrack) {
          await musicPoolModel.trackMusicUsage(defaultTrack.pool_id);
          
          log.info({
            musicId: defaultTrack.music_id,
            musicName: defaultTrack.music_name,
            source: 'music_pool_default'
          }, "Selected default music from pool (no mood match)");
          
          return {
            id: defaultTrack.music_id,
            name: defaultTrack.music_name,
            filePath: defaultTrack.file_path,
            durationSeconds: defaultTrack.duration_seconds,
            mood: defaultTrack.effective_mood,
            energyLevel: defaultTrack.effective_energy,
            tempoBpm: defaultTrack.tempo_bpm,
            genre: defaultTrack.genre,
            isLoopFriendly: defaultTrack.is_loop_friendly,
            tags: defaultTrack.tags,
            config: {
              volume: defaultTrack.effective_volume,
              fadeIn: defaultTrack.effective_fade_in,
              fadeOut: defaultTrack.effective_fade_out
            }
          };
        }
      }
    }

    // Fallback to global music library (original behavior)
    log.info({ mood, energyLevel }, "No music pool or no matches - falling back to global library");
    
    // Try scene music mapping first (narrative phase + intensity)
    const phaseCount = {};
    structure.forEach(scene => {
      phaseCount[scene.narrativePhase] = (phaseCount[scene.narrativePhase] || 0) + 1;
    });
    const dominantPhase = Object.keys(phaseCount).reduce((a, b) => 
      phaseCount[a] > phaseCount[b] ? a : b
    );
    
    let music = await getMusicForNarrativeContext(dominantPhase, energyLevel, userId);
    
    // Try mood-based selection from global library
    if (!music) {
      music = await getMusicByMoodAndEnergy(mood, energyLevel, userId);
    }

    return music;

  } catch (err) {
    log.warn({ err }, "Narrative-driven music selection failed");
    return null;
  }
}

/**
 * Select music based on video mode
 */
async function selectMusicByMode(videoMode, userId, log) {
  const modeMusicMap = {
    'documentary': { mood: 'cinematic', energy: 'medium' },
    'short': { mood: 'energetic', energy: 'very_high' },
    'podcast': { mood: 'calm', energy: 'low' },
    'explainer': { mood: 'inspiring', energy: 'medium' },
    'tutorial': { mood: 'uplifting', energy: 'medium' },
    'story': { mood: 'mysterious', energy: 'medium' },
  };

  const modePreference = modeMusicMap[videoMode] || { mood: 'cinematic', energy: 'medium' };
  
  return await getMusicByMoodAndEnergy(modePreference.mood, modePreference.energy, userId);
}

/**
 * Get music volume/fade config based on video mode
 */
function getMusicConfigForMode(videoMode) {
  const modeConfigs = {
    'documentary': { volume: 0.15, fadeIn: 3.0, fadeOut: 5.0 },
    'short': { volume: 0.25, fadeIn: 0.5, fadeOut: 1.0 },
    'podcast': { volume: 0.10, fadeIn: 2.0, fadeOut: 4.0 },
    'explainer': { volume: 0.18, fadeIn: 2.0, fadeOut: 3.0 },
    'tutorial': { volume: 0.15, fadeIn: 2.0, fadeOut: 3.0 },
    'story': { volume: 0.20, fadeIn: 2.5, fadeOut: 4.0 },
  };

  return modeConfigs[videoMode] || { volume: 0.20, fadeIn: 2.0, fadeOut: 3.0 };
}

module.exports = {
  selectMusicForJob,
  selectMusicByNarrative,
  selectMusicByMode,
};
