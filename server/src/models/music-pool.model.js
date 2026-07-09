const { pool } = require('../db/connection');

/**
 * Music Pool Model
 * Manages multiple music tracks per niche with mood-based selection
 */

/**
 * Get all music in a niche's music pool (with user ownership check)
 * @param {number} nicheId - Niche ID
 * @param {number} userId - User ID
 * @returns {Promise<Array>} - Array of music configurations
 */
async function getMusicPoolByNiche(nicheId, userId) {
  const [rows] = await pool.query(
    `SELECT 
      nmp.id as pool_id,
      nmp.niche_id,
      n.name as niche_name,
      nmp.music_id,
      ml.name as music_name,
      ml.file_path,
      ml.duration_seconds,
      COALESCE(nmp.mood_override, ml.mood) as effective_mood,
      COALESCE(nmp.energy_override, ml.energy_level) as effective_energy,
      ml.tempo_bpm,
      ml.genre,
      ml.is_loop_friendly,
      ml.tags,
      nmp.selection_priority,
      nmp.is_default,
      nmp.times_used,
      nmp.last_used_at,
      COALESCE(nmp.volume_override, 0.20) as effective_volume,
      COALESCE(nmp.fade_in_override, 2.00) as effective_fade_in,
      COALESCE(nmp.fade_out_override, 3.00) as effective_fade_out,
      nmp.is_active
    FROM niche_music_pool nmp
    INNER JOIN niches n ON nmp.niche_id = n.id
    INNER JOIN music_library ml ON nmp.music_id = ml.id
    WHERE nmp.niche_id = ? AND n.user_id = ? AND nmp.is_active = TRUE AND ml.is_active = TRUE
    ORDER BY nmp.selection_priority DESC, nmp.display_order`,
    [nicheId, userId]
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
 * Get music tracks by mood and energy for a niche (with user ownership check)
 * @param {number} nicheId - Niche ID
 * @param {number} userId - User ID
 * @param {string} mood - Mood (epic, calm, tense, inspiring, etc.)
 * @param {string} energy - Energy level (low, medium, high, very_high)
 * @returns {Promise<Array>} - Array of matching music tracks
 */
async function getMusicByMoodAndEnergy(nicheId, userId, mood, energy) {
  const [rows] = await pool.query(
    `SELECT 
      nmp.id as pool_id,
      nmp.music_id,
      ml.name as music_name,
      ml.file_path,
      ml.duration_seconds,
      COALESCE(nmp.mood_override, ml.mood) as effective_mood,
      COALESCE(nmp.energy_override, ml.energy_level) as effective_energy,
      ml.tempo_bpm,
      ml.genre,
      ml.is_loop_friendly,
      ml.tags,
      nmp.selection_priority,
      nmp.times_used,
      COALESCE(nmp.volume_override, 0.20) as effective_volume,
      COALESCE(nmp.fade_in_override, 2.00) as effective_fade_in,
      COALESCE(nmp.fade_out_override, 3.00) as effective_fade_out
    FROM niche_music_pool nmp
    INNER JOIN niches n ON nmp.niche_id = n.id
    INNER JOIN music_library ml ON nmp.music_id = ml.id
    WHERE nmp.niche_id = ? AND n.user_id = ?
      AND COALESCE(nmp.mood_override, ml.mood) = ?
      AND COALESCE(nmp.energy_override, ml.energy_level) = ?
      AND nmp.is_active = TRUE AND ml.is_active = TRUE
    ORDER BY nmp.selection_priority DESC, nmp.times_used ASC
    LIMIT 5`,
    [nicheId, userId, mood, energy]
  );

  return rows.map(row => ({
    ...row,
    tags: row.tags && typeof row.tags === 'string' 
      ? JSON.parse(row.tags) 
      : row.tags || []
  }));
}

/**
 * Get default music for niche (fallback when no mood match) with user ownership check
 * @param {number} nicheId - Niche ID
 * @param {number} userId - User ID
 * @returns {Promise<Object|null>} - Default music or null
 */
async function getDefaultMusic(nicheId, userId) {
  // Try to get music marked as default
  const [defaultRows] = await pool.query(
    `SELECT 
      nmp.id as pool_id,
      nmp.music_id,
      ml.name as music_name,
      ml.file_path,
      ml.duration_seconds,
      COALESCE(nmp.mood_override, ml.mood) as effective_mood,
      COALESCE(nmp.energy_override, ml.energy_level) as effective_energy,
      ml.tempo_bpm,
      ml.genre,
      ml.is_loop_friendly,
      ml.tags,
      nmp.selection_priority,
      COALESCE(nmp.volume_override, 0.20) as effective_volume,
      COALESCE(nmp.fade_in_override, 2.00) as effective_fade_in,
      COALESCE(nmp.fade_out_override, 3.00) as effective_fade_out
    FROM niche_music_pool nmp
    INNER JOIN niches n ON nmp.niche_id = n.id
    INNER JOIN music_library ml ON nmp.music_id = ml.id
    WHERE nmp.niche_id = ? AND n.user_id = ? AND nmp.is_default = TRUE 
      AND nmp.is_active = TRUE AND ml.is_active = TRUE
    LIMIT 1`,
    [nicheId, userId]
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
  const [anyRows] = await pool.query(
    `SELECT 
      nmp.id as pool_id,
      nmp.music_id,
      ml.name as music_name,
      ml.file_path,
      ml.duration_seconds,
      COALESCE(nmp.mood_override, ml.mood) as effective_mood,
      COALESCE(nmp.energy_override, ml.energy_level) as effective_energy,
      ml.tempo_bpm,
      ml.genre,
      ml.is_loop_friendly,
      ml.tags,
      nmp.selection_priority,
      COALESCE(nmp.volume_override, 0.20) as effective_volume,
      COALESCE(nmp.fade_in_override, 2.00) as effective_fade_in,
      COALESCE(nmp.fade_out_override, 3.00) as effective_fade_out
    FROM niche_music_pool nmp
    INNER JOIN niches n ON nmp.niche_id = n.id
    INNER JOIN music_library ml ON nmp.music_id = ml.id
    WHERE nmp.niche_id = ? AND n.user_id = ? 
      AND nmp.is_active = TRUE AND ml.is_active = TRUE
    ORDER BY nmp.selection_priority DESC, nmp.times_used ASC
    LIMIT 1`,
    [nicheId, userId]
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
 * Add music to niche's music pool (with user ownership check)
 * @param {Object} data - Pool configuration
 * @returns {Promise<number>} - Inserted pool ID
 */
async function addMusicToPool(data) {
  const {
    nicheId,
    userId,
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

  // Verify user owns both the niche and the music
  const [niches] = await pool.query(
    'SELECT id FROM niches WHERE id = ? AND user_id = ?',
    [nicheId, userId]
  );
  
  const [music] = await pool.query(
    'SELECT id FROM music_library WHERE id = ? AND user_id = ?',
    [musicId, userId]
  );
  
  if (niches.length === 0 || music.length === 0) {
    throw new Error('Niche or music not found or access denied');
  }

  const [result] = await pool.query(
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
 * Update music in pool (with user ownership check)
 * @param {number} poolId - Pool entry ID
 * @param {number} userId - User ID
 * @param {Object} updates - Fields to update
 * @returns {Promise<boolean>} - Success status
 */
async function updateMusicInPool(poolId, userId, updates) {
  // Verify user owns the music pool entry through niche
  const [entries] = await pool.query(
    `SELECT nmp.id FROM niche_music_pool nmp
     INNER JOIN niches n ON nmp.niche_id = n.id
     WHERE nmp.id = ? AND n.user_id = ?`,
    [poolId, userId]
  );
  
  if (entries.length === 0) {
    throw new Error('Music pool entry not found or access denied');
  }
  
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

  const [result] = await pool.query(
    `UPDATE niche_music_pool SET ${updateFields.join(', ')} WHERE id = ?`,
    values
  );

  return result.affectedRows > 0;
}

/**
 * Remove music from pool (soft delete with user ownership check)
 * @param {number} poolId - Pool entry ID
 * @param {number} userId - User ID
 * @returns {Promise<boolean>} - Success status
 */
async function removeMusicFromPool(poolId, userId) {
  // Verify user owns the music pool entry through niche
  const [entries] = await pool.query(
    `SELECT nmp.id FROM niche_music_pool nmp
     INNER JOIN niches n ON nmp.niche_id = n.id
     WHERE nmp.id = ? AND n.user_id = ?`,
    [poolId, userId]
  );
  
  if (entries.length === 0) {
    throw new Error('Music pool entry not found or access denied');
  }
  
  const [result] = await pool.query(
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
  await pool.query(
    `UPDATE niche_music_pool 
     SET times_used = times_used + 1, last_used_at = NOW() 
     WHERE id = ?`,
    [poolId]
  );
}

/**
 * Check if niche has multi-music setup (with user ownership check)
 * @param {number} nicheId - Niche ID
 * @param {number} userId - User ID
 * @returns {Promise<boolean>} - True if niche has multiple active music tracks
 */
async function hasMultiMusicSetup(nicheId, userId) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) as count FROM niche_music_pool nmp
     INNER JOIN niches n ON nmp.niche_id = n.id
     WHERE nmp.niche_id = ? AND n.user_id = ? AND nmp.is_active = TRUE`,
    [nicheId, userId]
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
