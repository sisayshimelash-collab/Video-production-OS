const { pool } = require('../db/connection');

/**
 * Voice Pool Model
 * Manages multiple voices per niche with role-based assignment
 */

/**
 * Get all voices in a niche's voice pool
 * @param {number} nicheId - Niche ID
 * @returns {Promise<Array>} - Array of voice configurations
 */
async function getVoicePoolByNiche(nicheId) {
  const [rows] = await pool.query(
    `SELECT 
      id,
      niche_id,
      voice_provider,
      voice_identifier,
      voice_display_name,
      voice_role,
      role_priority,
      voice_characteristics,
      display_order,
      is_active,
      created_at,
      updated_at
    FROM niche_voice_pool
    WHERE niche_id = ? AND is_active = TRUE
    ORDER BY voice_role, role_priority DESC, display_order`,
    [nicheId]
  );

  // Parse JSON fields
  return rows.map(row => ({
    ...row,
    voice_characteristics: row.voice_characteristics && typeof row.voice_characteristics === 'string'
      ? JSON.parse(row.voice_characteristics)
      : row.voice_characteristics || null
  }));
}

/**
 * Get voices by role for a niche
 * @param {number} nicheId - Niche ID
 * @param {string} role - Voice role (narrator, expert, host, character, questioner, default)
 * @returns {Promise<Array>} - Array of matching voices
 */
async function getVoicesByRole(nicheId, role) {
  const [rows] = await pool.query(
    `SELECT 
      id,
      niche_id,
      voice_provider,
      voice_identifier,
      voice_display_name,
      voice_role,
      role_priority,
      voice_characteristics,
      display_order,
      is_active
    FROM niche_voice_pool
    WHERE niche_id = ? AND voice_role = ? AND is_active = TRUE
    ORDER BY role_priority DESC, display_order
    LIMIT 1`,
    [nicheId, role]
  );

  if (rows.length === 0) return null;

  const voice = rows[0];
  return {
    ...voice,
    voice_characteristics: voice.voice_characteristics && typeof voice.voice_characteristics === 'string'
      ? JSON.parse(voice.voice_characteristics)
      : voice.voice_characteristics || null
  };
}

/**
 * Add a voice to niche's voice pool
 * @param {Object} voiceData - Voice configuration
 * @returns {Promise<number>} - Inserted voice pool ID
 */
async function addVoiceToPool(voiceData) {
  const {
    nicheId,
    voiceProvider,
    voiceIdentifier,
    voiceDisplayName,
    voiceRole = 'default',
    rolePriority = 1,
    voiceCharacteristics = null,
    displayOrder = 0
  } = voiceData;

  const [result] = await pool.query(
    `INSERT INTO niche_voice_pool 
    (niche_id, voice_provider, voice_identifier, voice_display_name, voice_role, role_priority, voice_characteristics, display_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      nicheId,
      voiceProvider,
      voiceIdentifier,
      voiceDisplayName,
      voiceRole,
      rolePriority,
      voiceCharacteristics ? JSON.stringify(voiceCharacteristics) : null,
      displayOrder
    ]
  );

  return result.insertId;
}

/**
 * Update a voice in the pool
 * @param {number} voicePoolId - Voice pool entry ID
 * @param {Object} updates - Fields to update
 * @returns {Promise<boolean>} - Success status
 */
async function updateVoiceInPool(voicePoolId, updates) {
  const allowedFields = [
    'voice_display_name',
    'voice_role',
    'role_priority',
    'voice_characteristics',
    'display_order',
    'is_active'
  ];

  const updateFields = [];
  const values = [];

  for (const [key, value] of Object.entries(updates)) {
    const snakeKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
    if (allowedFields.includes(snakeKey)) {
      updateFields.push(`${snakeKey} = ?`);
      values.push(
        snakeKey === 'voice_characteristics' && value 
          ? JSON.stringify(value) 
          : value
      );
    }
  }

  if (updateFields.length === 0) {
    return false;
  }

  values.push(voicePoolId);

  const [result] = await pool.query(
    `UPDATE niche_voice_pool SET ${updateFields.join(', ')} WHERE id = ?`,
    values
  );

  return result.affectedRows > 0;
}

/**
 * Remove a voice from the pool (soft delete)
 * @param {number} voicePoolId - Voice pool entry ID
 * @returns {Promise<boolean>} - Success status
 */
async function removeVoiceFromPool(voicePoolId) {
  const [result] = await pool.query(
    `UPDATE niche_voice_pool SET is_active = FALSE WHERE id = ?`,
    [voicePoolId]
  );

  return result.affectedRows > 0;
}

/**
 * Get default voice for niche (fallback when no role match)
 * @param {number} nicheId - Niche ID
 * @returns {Promise<Object|null>} - Default voice or null
 */
async function getDefaultVoice(nicheId) {
  // Try to get a voice with 'default' role
  const defaultVoice = await getVoicesByRole(nicheId, 'default');
  if (defaultVoice) return defaultVoice;

  // Fallback: get any active voice
  const [rows] = await pool.query(
    `SELECT 
      id,
      niche_id,
      voice_provider,
      voice_identifier,
      voice_display_name,
      voice_role,
      role_priority
    FROM niche_voice_pool
    WHERE niche_id = ? AND is_active = TRUE
    ORDER BY role_priority DESC, display_order
    LIMIT 1`,
    [nicheId]
  );

  return rows.length > 0 ? rows[0] : null;
}

/**
 * Check if niche has multi-voice setup
 * @param {number} nicheId - Niche ID
 * @returns {Promise<boolean>} - True if niche has multiple active voices
 */
async function hasMultiVoiceSetup(nicheId) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) as count FROM niche_voice_pool WHERE niche_id = ? AND is_active = TRUE`,
    [nicheId]
  );

  return rows[0].count > 1;
}

module.exports = {
  getVoicePoolByNiche,
  getVoicesByRole,
  addVoiceToPool,
  updateVoiceInPool,
  removeVoiceFromPool,
  getDefaultVoice,
  hasMultiVoiceSetup
};
