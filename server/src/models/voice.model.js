"use strict";

const { pool } = require('../db/connection');

/**
 * Get all active custom voices
 */
async function getAllVoices() {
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
    WHERE is_active = TRUE
    ORDER BY name ASC
  `);

  return voices;
}

/**
 * Get single voice by ID
 */
async function getVoiceById(id) {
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
    WHERE id = ?
  `, [id]);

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
 */
async function createVoice({ name, voiceId, provider, description }) {
  const [result] = await pool.query(
    'INSERT INTO custom_voices (name, voice_id, provider, description) VALUES (?, ?, ?, ?)',
    [name, voiceId, provider || 'fish-audio', description || null]
  );

  return await getVoiceById(result.insertId);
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
