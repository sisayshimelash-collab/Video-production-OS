"use strict";

const { pool } = require('../db/connection');

/**
 * Get all active custom voices for a user
 * @param {number} userId - User ID
 */
async function getAllVoices(userId) {
  const [voices] = await pool.query(`
    SELECT 
      id,
      name,
      voice_id as voiceId,
      provider,
      description,
      is_active as isActive,
      created_at as createdAt,
      updated_at as updatedAt
    FROM custom_voices
    WHERE is_active = TRUE AND user_id = ?
    ORDER BY name ASC
  `, [userId]);

  return voices;
}

/**
 * Get single voice by ID
 * @param {number} id - Voice ID
 * @param {number} userId - User ID for ownership verification
 */
async function getVoiceById(id, userId) {
  const [voices] = await pool.query(`
    SELECT 
      id,
      name,
      voice_id as voiceId,
      provider,
      description,
      is_active as isActive,
      created_at as createdAt,
      updated_at as updatedAt
    FROM custom_voices
    WHERE id = ? AND user_id = ?
  `, [id, userId]);

  return voices[0] || null;
}

/**
 * Get voice by voice_id (for lookup)
 */
async function getVoiceByVoiceId(voiceId) {
  const [voices] = await pool.query(`
    SELECT 
      id,
      name,
      voice_id as voiceId,
      provider,
      description,
      is_active as isActive,
      created_at as createdAt,
      updated_at as updatedAt
    FROM custom_voices
    WHERE voice_id = ? AND is_active = TRUE
  `, [voiceId]);

  return voices[0] || null;
}

/**
 * Create new custom voice
 * @param {number} userId - User ID who owns this voice
 */
async function createVoice({ userId, name, voiceId, provider, description }) {
  const [result] = await pool.query(
    'INSERT INTO custom_voices (user_id, name, voice_id, provider, description) VALUES (?, ?, ?, ?, ?)',
    [userId, name, voiceId, provider || 'fish-audio', description || null]
  );

  return await getVoiceById(result.insertId, userId);
}

/**
 * Update custom voice
 */
async function updateVoice(id, { name, voiceId, provider, description }) {
  await pool.query(
    `UPDATE custom_voices 
     SET name = ?, voice_id = ?, provider = ?, description = ?
     WHERE id = ?`,
    [name, voiceId, provider, description, id]
  );

  return await getVoiceById(id);
}

/**
 * Soft delete voice (set is_active = false)
 */
async function deleteVoice(id) {
  await pool.query('UPDATE custom_voices SET is_active = FALSE WHERE id = ?', [id]);
  return true;
}

module.exports = {
  getAllVoices,
  getVoiceById,
  getVoiceByVoiceId,
  createVoice,
  updateVoice,
  deleteVoice
};
