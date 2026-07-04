"use strict";

const { pool } = require('../db/connection');

/**
 * Get all active niches with their active prompts
 */
async function getAllNiches() {
  const [niches] = await pool.query(`
    SELECT 
      n.id,
      n.name,
      n.description,
      n.icon,
      n.voice_provider as voiceProvider,
      n.voice_name as voiceName,
      n.voice_reference_id as voiceReferenceId,
      n.is_active as isActive,
      n.created_at as createdAt,
      n.updated_at as updatedAt
    FROM niches n
    WHERE n.is_active = TRUE
    ORDER BY n.name ASC
  `);

  // Fetch active prompt for each niche
  for (const niche of niches) {
    const [prompts] = await pool.query(`
      SELECT 
        id,
        version,
        prompt_text as promptText,
        notes,
        created_at as createdAt,
        updated_at as updatedAt
      FROM niche_prompts
      WHERE niche_id = ? AND is_active = TRUE
      LIMIT 1
    `, [niche.id]);

    niche.activePrompt = prompts[0] || null;
  }

  return niches;
}

/**
 * Get single niche by ID
 */
async function getNicheById(id) {
  const [niches] = await pool.query(`
    SELECT 
      id,
      name,
      description,
      icon,
      voice_provider as voiceProvider,
      voice_name as voiceName,
      voice_reference_id as voiceReferenceId,
      is_active as isActive,
      created_at as createdAt,
      updated_at as updatedAt
    FROM niches
    WHERE id = ?
  `, [id]);

  if (niches.length === 0) return null;

  const niche = niches[0];

  // Fetch active prompt
  const [prompts] = await pool.query(`
    SELECT 
      id,
      version,
      prompt_text as promptText,
      notes,
      is_active as isActive,
      created_at as createdAt,
      updated_at as updatedAt
    FROM niche_prompts
    WHERE niche_id = ? AND is_active = TRUE
    LIMIT 1
  `, [id]);

  niche.activePrompt = prompts[0] || null;

  return niche;
}

/**
 * Create new niche with initial prompt
 */
async function createNiche({ name, description, icon, voiceProvider, voiceName, voiceReferenceId, initialPrompt, notes }) {
  const connection = await pool.getConnection();
  
  try {
    await connection.beginTransaction();

    // Insert niche
    const [nicheResult] = await connection.query(
      'INSERT INTO niches (name, description, icon, voice_provider, voice_name, voice_reference_id) VALUES (?, ?, ?, ?, ?, ?)',
      [name, description, icon || '📁', voiceProvider || 'edge-tts', voiceName, voiceReferenceId]
    );

    const nicheId = nicheResult.insertId;

    // Insert initial prompt
    await connection.query(
      'INSERT INTO niche_prompts (niche_id, version, prompt_text, is_active, notes) VALUES (?, ?, ?, ?, ?)',
      [nicheId, 'v1.0', initialPrompt, true, notes || 'Initial version']
    );

    await connection.commit();
    connection.release();

    return await getNicheById(nicheId);
  } catch (error) {
    await connection.rollback();
    connection.release();
    throw error;
  }
}

/**
 * Update niche metadata (name, description, icon, voice config)
 */
async function updateNiche(id, { name, description, icon, voiceProvider, voiceName, voiceReferenceId }) {
  await pool.query(
    `UPDATE niches 
     SET name = ?, description = ?, icon = ?, voice_provider = ?, voice_name = ?, voice_reference_id = ?
     WHERE id = ?`,
    [name, description, icon, voiceProvider, voiceName, voiceReferenceId, id]
  );

  return await getNicheById(id);
}

/**
 * Soft delete niche (set is_active = false)
 */
async function deleteNiche(id) {
  await pool.query('UPDATE niches SET is_active = FALSE WHERE id = ?', [id]);
  return true;
}

module.exports = {
  getAllNiches,
  getNicheById,
  createNiche,
  updateNiche,
  deleteNiche
};
