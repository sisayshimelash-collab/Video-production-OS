"use strict";

const { pool } = require('../db/connection');

/**
 * Get all prompt versions for a niche
 */
async function getPromptsByNicheId(nicheId) {
  const [prompts] = await pool.query(`
    SELECT 
      id,
      niche_id as nicheId,
      version,
      prompt_text as promptText,
      is_active as isActive,
      created_by as createdBy,
      notes,
      created_at as createdAt,
      updated_at as updatedAt
    FROM niche_prompts
    WHERE niche_id = ?
    ORDER BY created_at DESC
  `, [nicheId]);

  return prompts;
}

/**
 * Get active prompt for a niche
 */
async function getActivePrompt(nicheId) {
  const [prompts] = await pool.query(`
    SELECT 
      id,
      niche_id as nicheId,
      version,
      prompt_text as promptText,
      notes,
      created_at as createdAt,
      updated_at as updatedAt
    FROM niche_prompts
    WHERE niche_id = ? AND is_active = TRUE
    LIMIT 1
  `, [nicheId]);

  return prompts[0] || null;
}

/**
 * Create new prompt version for a niche
 */
async function createPrompt({ nicheId, version, promptText, notes, createdBy, setAsActive = false }) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // If setting as active, deactivate all other prompts for this niche
    if (setAsActive) {
      await connection.query(
        'UPDATE niche_prompts SET is_active = FALSE WHERE niche_id = ?',
        [nicheId]
      );
    }

    // Insert new prompt
    const [result] = await connection.query(
      'INSERT INTO niche_prompts (niche_id, version, prompt_text, is_active, created_by, notes) VALUES (?, ?, ?, ?, ?, ?)',
      [nicheId, version, promptText, setAsActive, createdBy || 'system', notes]
    );

    await connection.commit();
    connection.release();

    return await getPromptById(result.insertId);
  } catch (error) {
    await connection.rollback();
    connection.release();
    throw error;
  }
}

/**
 * Set a specific prompt as active (deactivates others)
 */
async function activatePrompt(nicheId, promptId) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // Deactivate all prompts for this niche
    await connection.query(
      'UPDATE niche_prompts SET is_active = FALSE WHERE niche_id = ?',
      [nicheId]
    );

    // Activate the specified prompt
    await connection.query(
      'UPDATE niche_prompts SET is_active = TRUE WHERE id = ? AND niche_id = ?',
      [promptId, nicheId]
    );

    await connection.commit();
    connection.release();

    return true;
  } catch (error) {
    await connection.rollback();
    connection.release();
    throw error;
  }
}

/**
 * Get prompt by ID
 */
async function getPromptById(id) {
  const [prompts] = await pool.query(`
    SELECT 
      id,
      niche_id as nicheId,
      version,
      prompt_text as promptText,
      is_active as isActive,
      created_by as createdBy,
      notes,
      created_at as createdAt,
      updated_at as updatedAt
    FROM niche_prompts
    WHERE id = ?
  `, [id]);

  return prompts[0] || null;
}

/**
 * Log prompt usage (for analytics)
 */
async function logPromptUsage({ jobId, nicheId, promptId, scriptPreview, keywordsSample }) {
  await pool.query(
    'INSERT INTO prompt_usage_log (job_id, niche_id, prompt_id, script_preview, keywords_sample) VALUES (?, ?, ?, ?, ?)',
    [jobId, nicheId, promptId, scriptPreview, JSON.stringify(keywordsSample)]
  );
}

module.exports = {
  getPromptsByNicheId,
  getActivePrompt,
  createPrompt,
  activatePrompt,
  getPromptById,
  logPromptUsage
};
