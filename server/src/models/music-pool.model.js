const { pool } = require('../db/connection');

/**
 * Music Pool Model
 * Manages multiple music tracks per niche with mood-based selection
 */

/**
 * Get all music in a niche's music pool
 * @param {number} nicheId - Niche ID
 * @returns {Promise<Array>} - Array of music configurations
 */
async function getMusicPoolByNiche(nicheId) {
  const [rows] = await db.query(
    `SELECT 
      pool_id,
      niche_id,
      niche_name,
      music_id,
      music_name,
      file_path,
      duration_seconds,
      effective_mood,
      effective_energy,
      tempo_bpm,
      genre,
      is_loop_friendly,
      tags,
      selection_priority,
      is_default,
      times_used,
      last_used_at,
      effective_volume,
      effective_fade_in,
      effective_fade_out,
      is_active
    FROM v_niche_music_pool
    WHERE niche_id = ?
    ORDER BY selection_priority DESC, display_order`,
    [nicheId]
  );

  // Parse JSON tags
  return rows.map(row => ({
    ...row,
    tags: row.tags && typeof row.tags === 'string' 
      ? JSON.parse(row.tags) 
      : row.tags || []
  }));
}

/**
 * Get music tracks by mood and energy for a niche
 * @param {number} nicheId - Niche ID
 * @param {string} mood - Mood (epic, calm, tense, inspiring, etc.)
 * @param {string} energy - Energy level (low, medium, high, very_high)
 * @returns {Promise<Array>} - Array of matching music tracks
 */
async function getMusicByMoodAndEnergy(nicheId, mood, energy) {
  const [rows] = await db.query(
    `SELECT 
      pool_id,
      music_id,
      music_name,
      file_path,
      duration_seconds,
      effective_mood,
      effective_energy,
      tempo_bpm,
      genre,
      is_loop_friendly,
      tags,
      selection_priority,
      times_used,
      effective_volume,
      effective_fade_in,
      effective_fade_out
    FROM v_niche_music_pool
    WHERE niche_id = ? 
      AND effective_mood = ?
      AND effective_energy = ?
    ORDER BY selection_priority DESC, times_used ASC
    LIMIT 5`,
    [nicheId, mood, energy]
  );

  return rows.map(row => ({
    ...row,
    tags: row.tags && typeof row.tags === 'string' 
      ? JSON.parse(row.tags) 
      : row.tags || []
  }));
}

/**
 * Get default music for niche (fallback when no mood match)
 * @param {number} nicheId - Niche ID
 * @returns {Promise<Object|null>} - Default music or null
 */
async function getDefaultMusic(nicheId) {
  // Try to get music marked as default
  const [defaultRows] = await db.query(
    `SELECT 
      pool_id,
      music_id,
      music_name,
      file_path,
      duration_seconds,
      effective_mood,
      effective_energy,
      tempo_bpm,
      genre,
      is_loop_friendly,
      tags,
      selection_priority,
      effective_volume,
      effective_fade_in,
      effective_fade_out
    FROM v_niche_music_pool
    WHERE niche_id = ? AND is_default = TRUE
    LIMIT 1`,
    [nicheId]
  );

  if (defaultRows.length > 0) {
    const row = defaultRows[0];
    return {
      ...row,
      tags: row.tags && typeof row.tags === 'string' 
        ? JSON.parse(row.tags) 
        : row.tags || []
    };
  }

  // Fallback: get any active music (highest priority, least used)
  const [anyRows] = await db.query(
    `SELECT 
      pool_id,
      music_id,
      music_name,
      file_path,
      duration_seconds,
      effective_mood,
      effective_energy,
      tempo_bpm,
      genre,
      is_loop_friendly,
      tags,
      selection_priority,
      effective_volume,
      effective_fade_in,
      effective_fade_out
    FROM v_niche_music_pool
    WHERE niche_id = ?
    ORDER BY selection_priority DESC, times_used ASC
    LIMIT 1`,
    [nicheId]
  );

  if (anyRows.length > 0) {
    const row = anyRows[0];
    return {
      ...row,
      tags: row.tags && typeof row.tags === 'string' 
        ? JSON.parse(row.tags) 
        : row.tags || []
    };
  }

  return null;
}

/**
 * Add music to niche's music pool
 * @param {Object} data - Pool configuration
 * @returns {Promise<number>} - Inserted pool ID
 */
async function addMusicToPool(data) {
  const {
    nicheId,
    musicId,
    selectionPriority = 1,
    isDefault = false,
    moodOverride = null,
    energyOverride = null,
    volumeOverride = null,
    fadeInOverride = null,
    fadeOutOverride = null,
    displayOrder = 0
  } = data;

  const [result] = await db.query(
    `INSERT INTO niche_music_pool 
    (niche_id, music_id, selection_priority, is_default, mood_override, energy_override, 
     volume_override, fade_in_override, fade_out_override, display_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      nicheId,
      musicId,
      selectionPriority,
      isDefault,
      moodOverride,
      energyOverride,
      volumeOverride,
      fadeInOverride,
      fadeOutOverride,
      displayOrder
    ]
  );

  return result.insertId;
}

/**
 * Update music in pool
 * @param {number} poolId - Pool entry ID
 * @param {Object} updates - Fields to update
 * @returns {Promise<boolean>} - Success status
 */
async function updateMusicInPool(poolId, updates) {
  const allowedFields = [
    'selection_priority',
    'is_default',
    'mood_override',
    'energy_override',
    'volume_override',
    'fade_in_override',
    'fade_out_override',
    'display_order',
    'is_active'
  ];

  const updateFields = [];
  const values = [];

  for (const [key, value] of Object.entries(updates)) {
    const snakeKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
    if (allowedFields.includes(snakeKey)) {
      updateFields.push(`${snakeKey} = ?`);
      values.push(value);
    }
  }

  if (updateFields.length === 0) {
    return false;
  }

  values.push(poolId);

  const [result] = await db.query(
    `UPDATE niche_music_pool SET ${updateFields.join(', ')} WHERE id = ?`,
    values
  );

  return result.affectedRows > 0;
}

/**
 * Remove music from pool (soft delete)
 * @param {number} poolId - Pool entry ID
 * @returns {Promise<boolean>} - Success status
 */
async function removeMusicFromPool(poolId) {
  const [result] = await db.query(
    `UPDATE niche_music_pool SET is_active = FALSE WHERE id = ?`,
    [poolId]
  );

  return result.affectedRows > 0;
}

/**
 * Track music usage (increment counter, update timestamp)
 * @param {number} poolId - Pool entry ID
 * @returns {Promise<void>}
 */
async function trackMusicUsage(poolId) {
  await db.query(
    `UPDATE niche_music_pool 
     SET times_used = times_used + 1, last_used_at = NOW() 
     WHERE id = ?`,
    [poolId]
  );
}

/**
 * Check if niche has multi-music setup
 * @param {number} nicheId - Niche ID
 * @returns {Promise<boolean>} - True if niche has multiple active music tracks
 */
async function hasMultiMusicSetup(nicheId) {
  const [rows] = await db.query(
    `SELECT COUNT(*) as count FROM niche_music_pool WHERE niche_id = ? AND is_active = TRUE`,
    [nicheId]
  );

  return rows[0].count > 1;
}

module.exports = {
  getMusicPoolByNiche,
  getMusicByMoodAndEnergy,
  getDefaultMusic,
  addMusicToPool,
  updateMusicInPool,
  removeMusicFromPool,
  trackMusicUsage,
  hasMultiMusicSetup
};
