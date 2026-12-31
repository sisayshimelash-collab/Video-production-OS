"use strict";

const { pool } = require('../db/connection');

/**
 * Get all active music tracks for a user
 * @param {number} userId - User ID
 */
async function getAllMusic(userId) {
  const [music] = await pool.query(`
    SELECT 
      id,
      name,
      file_path as filePath,
      duration_seconds as durationSeconds,
      mood,
      energy_level as energyLevel,
      tempo_bpm as tempoBpm,
      genre,
      is_loop_friendly as isLoopFriendly,
      tags,
      license_type as licenseType,
      attribution,
      is_active as isActive,
      created_at as createdAt,
      updated_at as updatedAt
    FROM music_library
    WHERE is_active = TRUE AND user_id = ?
    ORDER BY name ASC
  `, [userId]);

  // Tags are already parsed by mysql2 driver
  return music.map(track => ({
    ...track,
    tags: Array.isArray(track.tags) ? track.tags : (track.tags ? JSON.parse(track.tags) : [])
  }));
}

/**
 * Get single music track by ID
 * @param {number} id - Music ID
 * @param {number} userId - User ID for ownership verification
 */
async function getMusicById(id, userId) {
  const [music] = await pool.query(`
    SELECT 
      id,
      name,
      file_path as filePath,
      duration_seconds as durationSeconds,
      mood,
      energy_level as energyLevel,
      tempo_bpm as tempoBpm,
      genre,
      is_loop_friendly as isLoopFriendly,
      tags,
      license_type as licenseType,
      attribution,
      is_active as isActive,
      created_at as createdAt,
      updated_at as updatedAt
    FROM music_library
    WHERE id = ? AND user_id = ?
  `, [id, userId ?? null]);

  if (music.length === 0) return null;

  const track = music[0];
  // Tags are already parsed by mysql2 driver
  track.tags = Array.isArray(track.tags) ? track.tags : (track.tags ? JSON.parse(track.tags) : []);
  
  return track;
}

/**
 * Get one of the user's tracks by mood and energy level
 */
async function getMusicByMoodAndEnergy(mood, energyLevel, userId) {
  const [music] = await pool.query(`
    SELECT 
      id,
      name,
      file_path as filePath,
      duration_seconds as durationSeconds,
      mood,
      energy_level as energyLevel,
      tempo_bpm as tempoBpm,
      genre,
      is_loop_friendly as isLoopFriendly,
      tags,
      license_type as licenseType,
      attribution
    FROM music_library
    WHERE is_active = TRUE
      AND mood = ?
      AND energy_level = ?
      AND user_id = ?
    ORDER BY RAND()
    LIMIT 1
  `, [mood, energyLevel, userId ?? null]);

  if (music.length === 0) return null;

  const track = music[0];
  // Tags are already parsed by mysql2 driver
  track.tags = Array.isArray(track.tags) ? track.tags : (track.tags ? JSON.parse(track.tags) : []);
  
  return track;
}

/**
 * Get recommended music for narrative phase and emotional intensity
 */
async function getMusicForNarrativeContext(narrativePhase, emotionalIntensity, userId) {
  const [music] = await pool.query(`
    SELECT 
      ml.id,
      ml.name,
      ml.file_path as filePath,
      ml.duration_seconds as durationSeconds,
      ml.mood,
      ml.energy_level as energyLevel,
      ml.tempo_bpm as tempoBpm,
      ml.genre,
      ml.is_loop_friendly as isLoopFriendly,
      ml.tags,
      ml.license_type as licenseType,
      ml.attribution,
      smm.priority
    FROM scene_music_mapping smm
    JOIN music_library ml ON smm.recommended_music_id = ml.id
    WHERE smm.narrative_phase = ?
      AND smm.emotional_intensity = ?
      AND ml.is_active = TRUE
      AND ml.user_id = ?
    ORDER BY smm.priority DESC, RAND()
    LIMIT 1
  `, [narrativePhase, emotionalIntensity, userId ?? null]);

  if (music.length === 0) return null;

  const track = music[0];
  // Tags are already parsed by mysql2 driver
  track.tags = Array.isArray(track.tags) ? track.tags : (track.tags ? JSON.parse(track.tags) : []);
  
  return track;
}

/**
 * Create new music track
 * @param {number} userId - User ID who owns this music
 */
async function createMusic({ 
  userId,  // NEW: Required user_id
  name, 
  filePath, 
  durationSeconds, 
  mood = 'neutral', 
  energyLevel = 'medium', 
  tempoBpm = null, 
  genre = 'cinematic', 
  isLoopFriendly = false, 
  tags = [], 
  licenseType = 'royalty-free', 
  attribution = null 
}) {
  const [result] = await pool.query(
    `INSERT INTO music_library 
    (user_id, name, file_path, duration_seconds, mood, energy_level, tempo_bpm, genre, is_loop_friendly, tags, license_type, attribution)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, name, filePath, durationSeconds, mood, energyLevel, tempoBpm, genre, isLoopFriendly, JSON.stringify(tags), licenseType, attribution]
  );

  return await getMusicById(result.insertId, userId);
}

/**
 * Update music track metadata
 */
async function updateMusic(id, userId, { 
  name, 
  mood, 
  energyLevel, 
  tempoBpm, 
  genre, 
  isLoopFriendly, 
  tags, 
  licenseType, 
  attribution 
}) {
  await pool.query(
    `UPDATE music_library 
     SET name = ?, mood = ?, energy_level = ?, tempo_bpm = ?, genre = ?, 
         is_loop_friendly = ?, tags = ?, license_type = ?, attribution = ?
     WHERE id = ? AND user_id = ?`,
    [name, mood, energyLevel, tempoBpm, genre, isLoopFriendly, JSON.stringify(tags), licenseType, attribution, id, userId]
  );

  return await getMusicById(id, userId);
}

/**
 * Soft delete music track
 */
async function deleteMusic(id) {
  await pool.query('UPDATE music_library SET is_active = FALSE WHERE id = ?', [id]);
  return true;
}

/**
 * Get music statistics grouped by mood and genre
 */
async function getMusicStats(userId) {
  const [moodStats] = await pool.query(`
    SELECT mood, COUNT(*) as count
    FROM music_library
    WHERE is_active = TRUE AND user_id = ?
    GROUP BY mood
    ORDER BY count DESC
  `, [userId]);

  const [genreStats] = await pool.query(`
    SELECT genre, COUNT(*) as count
    FROM music_library
    WHERE is_active = TRUE AND user_id = ?
    GROUP BY genre
    ORDER BY count DESC
  `, [userId]);

  const [energyStats] = await pool.query(`
    SELECT energy_level as energyLevel, COUNT(*) as count
    FROM music_library
    WHERE is_active = TRUE AND user_id = ?
    GROUP BY energy_level
    ORDER BY FIELD(energy_level, 'low', 'medium', 'high', 'very_high')
  `, [userId]);

  const [totals] = await pool.query(`
    SELECT 
      COUNT(*) as totalTracks,
      SUM(duration_seconds) as totalDurationSeconds,
      AVG(duration_seconds) as avgDurationSeconds
    FROM music_library
    WHERE is_active = TRUE AND user_id = ?
  `, [userId]);

  return {
    byMood: moodStats,
    byGenre: genreStats,
    byEnergyLevel: energyStats,
    totals: totals[0]
  };
}

module.exports = {
  getAllMusic,
  getMusicById,
  getMusicByMoodAndEnergy,
  getMusicForNarrativeContext,
  createMusic,
  updateMusic,
  deleteMusic,
  getMusicStats,
};
