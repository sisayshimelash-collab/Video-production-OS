const { pool } = require('../db/connection');

/**
 * Voice Pool Model
 * Manages multiple voices per niche with role-based assignment
 */

/**
 * Get all voices in a niche's voice pool (with user ownership check)
 * @param {number} nicheId - Niche ID
 * @param {number} userId - User ID
 * @returns {Promise<Array>} - Array of voice configurations
 */
async function getVoicePoolByNiche(nicheId, userId) {
  const [rows] = await pool.query(
    `SELECT 
      nvp.id,
      nvp.niche_id,
      nvp.voice_provider,
      nvp.voice_identifier,
      nvp.voice_display_name,
      nvp.voice_role,
      nvp.role_priority,
      nvp.voice_characteristics,
      nvp.display_order,
      nvp.is_active,
      nvp.created_at,
      nvp.updated_at
    FROM niche_voice_pool nvp
    INNER JOIN niches n ON nvp.niche_id = n.id
    WHERE nvp.niche_id = ? AND n.user_id = ? AND nvp.is_active = TRUE
    ORDER BY nvp.voice_role, nvp.role_priority DESC, nvp.display_order`,
    [nicheId, userId]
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
 * Get voices by role for a niche (with user ownership check)
 * @param {number} nicheId - Niche ID
 * @param {number} userId - User ID
 * @param {string} role - Voice role (narrator, expert, host, character, questioner, default)
 * @returns {Promise<Array>} - Array of matching voices
 */
async function getVoicesByRole(nicheId, userId, role) {
  const [rows] = await pool.query(
    `SELECT 
      nvp.id,
      nvp.niche_id,
      nvp.voice_provider,
      nvp.voice_identifier,
      nvp.voice_display_name,
      nvp.voice_role,
      nvp.role_priority,
      nvp.voice_characteristics,
      nvp.display_order,
      nvp.is_active
    FROM niche_voice_pool nvp
    INNER JOIN niches n ON nvp.niche_id = n.id
    WHERE nvp.niche_id = ? AND n.user_id = ? AND nvp.voice_role = ? AND nvp.is_active = TRUE
    ORDER BY nvp.role_priority DESC, nvp.display_order
    LIMIT 1`,
    [nicheId, userId, role]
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
 * Add a voice to niche's voice pool (with user ownership check)
 * @param {Object} voiceData - Voice configuration
 * @returns {Promise<number>} - Inserted voice pool ID
 */
async function addVoiceToPool(voiceData) {
  const {
    nicheId,
    userId,
    voiceProvider,
    voiceIdentifier,
    voiceDisplayName,
    voiceRole = 'default',
    rolePriority = 1,
    voiceCharacteristics = null,
    displayOrder = 0
  } = voiceData;

  // Verify user owns the niche
  const [niches] = await pool.query(
    'SELECT id FROM niches WHERE id = ? AND user_id = ?',
    [nicheId, userId]
  );
  
  if (niches.length === 0) {
    throw new Error('Niche not found or access denied');
  }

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
 * Update a voice in the pool (with user ownership check)
 * @param {number} voicePoolId - Voice pool entry ID
 * @param {number} userId - User ID
 * @param {Object} updates - Fields to update
 * @returns {Promise<boolean>} - Success status
 */
async function updateVoiceInPool(voicePoolId, userId, updates) {
  // Verify user owns the voice through niche
  const [voices] = await pool.query(
    `SELECT nvp.id FROM niche_voice_pool nvp
     INNER JOIN niches n ON nvp.niche_id = n.id
     WHERE nvp.id = ? AND n.user_id = ?`,
    [voicePoolId, userId]
  );
  
  if (voices.length === 0) {
    throw new Error('Voice not found or access denied');
  }
  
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
 * Remove a voice from the pool (soft delete with user ownership check)
 * @param {number} voicePoolId - Voice pool entry ID
 * @param {number} userId - User ID
 * @returns {Promise<boolean>} - Success status
 */
async function removeVoiceFromPool(voicePoolId, userId) {
  // Verify user owns the voice through niche
  const [voices] = await pool.query(
    `SELECT nvp.id FROM niche_voice_pool nvp
     INNER JOIN niches n ON nvp.niche_id = n.id
     WHERE nvp.id = ? AND n.user_id = ?`,
    [voicePoolId, userId]
  );
  
  if (voices.length === 0) {
    throw new Error('Voice not found or access denied');
  }
  
  const [result] = await pool.query(
    `UPDATE niche_voice_pool SET is_active = FALSE WHERE id = ?`,
    [voicePoolId]
  );

  return result.affectedRows > 0;
}

/**
 * Get default voice for niche (fallback when no role match) with user ownership check
 * @param {number} nicheId - Niche ID
 * @param {number} userId - User ID
 * @returns {Promise<Object|null>} - Default voice or null
 */
async function getDefaultVoice(nicheId, userId) {
  // Try to get a voice with 'default' role
  const defaultVoice = await getVoicesByRole(nicheId, userId, 'default');
  if (defaultVoice) return defaultVoice;

  // Fallback: get any active voice
  const [rows] = await pool.query(
    `SELECT 
      nvp.id,
      nvp.niche_id,
      nvp.voice_provider,
      nvp.voice_identifier,
      nvp.voice_display_name,
      nvp.voice_role,
      nvp.role_priority
    FROM niche_voice_pool nvp
    INNER JOIN niches n ON nvp.niche_id = n.id
    WHERE nvp.niche_id = ? AND n.user_id = ? AND nvp.is_active = TRUE
    ORDER BY nvp.role_priority DESC, nvp.display_order
    LIMIT 1`,
    [nicheId, userId]
  );

  return rows.length > 0 ? rows[0] : null;
}

/**
 * Check if niche has multi-voice setup (with user ownership check)
 * @param {number} nicheId - Niche ID
 * @param {number} userId - User ID
 * @returns {Promise<boolean>} - True if niche has multiple active voices
 */
async function hasMultiVoiceSetup(nicheId, userId) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) as count FROM niche_voice_pool nvp
     INNER JOIN niches n ON nvp.niche_id = n.id
     WHERE nvp.niche_id = ? AND n.user_id = ? AND nvp.is_active = TRUE`,
    [nicheId, userId]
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
