"use strict";

const { pool } = require('../db/connection');

/**
 * Get all content items for a niche (optionally filtered by pillar)
 * @param {number} nicheId - Niche ID
 * @param {number|null} pillarId - Optional pillar ID filter
 * @param {number} userId - User ID for ownership verification
 */
async function getContentByNiche(nicheId, pillarId = null, userId) {
  let query = `
    SELECT 
      c.id,
      c.niche_id as nicheId,
      c.pillar_id as pillarId,
      c.title,
      c.description,
      c.script,
      c.custom_music_id as customMusicId,
      c.is_completed as isCompleted,
      c.is_active as isActive,
      c.created_at as createdAt,
      c.updated_at as updatedAt,
      c.completed_at as completedAt,
      n.name as nicheName,
      n.icon as nicheIcon,
      p.name as pillarName
    FROM content_library c
    LEFT JOIN niches n ON c.niche_id = n.id
    LEFT JOIN content_pillars p ON c.pillar_id = p.id
    WHERE c.niche_id = ? AND c.is_active = TRUE AND c.user_id = ?
  `;
  
  const params = [nicheId, userId];
  
  if (pillarId) {
    query += ' AND c.pillar_id = ?';
    params.push(pillarId);
  }
  
  query += ' ORDER BY c.is_completed ASC, c.created_at DESC';
  
  const [items] = await pool.query(query, params);
  return items;
}

/**
 * Get all content items (all niches) for a user
 * @param {number} userId - User ID
 */
async function getAllContent(userId) {
  const [items] = await pool.query(`
    SELECT 
      c.id,
      c.niche_id as nicheId,
      c.pillar_id as pillarId,
      c.title,
      c.description,
      c.script,
      c.custom_music_id as customMusicId,
      c.is_completed as isCompleted,
      c.is_active as isActive,
      c.created_at as createdAt,
      c.updated_at as updatedAt,
      c.completed_at as completedAt,
      n.name as nicheName,
      n.icon as nicheIcon,
      p.name as pillarName
    FROM content_library c
    LEFT JOIN niches n ON c.niche_id = n.id
    LEFT JOIN content_pillars p ON c.pillar_id = p.id
    WHERE c.is_active = TRUE AND c.user_id = ?
    ORDER BY c.is_completed ASC, c.created_at DESC
  `, [userId]);

  return items;
}

/**
 * Get single content item by ID
 * @param {number} id - Content ID
 * @param {number} userId - User ID for ownership verification
 */
async function getContentById(id, userId) {
  const [items] = await pool.query(`
    SELECT 
      c.id,
      c.niche_id as nicheId,
      c.pillar_id as pillarId,
      c.title,
      c.description,
      c.script,
      c.custom_music_id as customMusicId,
      c.is_completed as isCompleted,
      c.is_active as isActive,
      c.created_at as createdAt,
      c.updated_at as updatedAt,
      c.completed_at as completedAt,
      n.name as nicheName,
      p.name as pillarName
    FROM content_library c
    LEFT JOIN niches n ON c.niche_id = n.id
    LEFT JOIN content_pillars p ON c.pillar_id = p.id
    WHERE c.id = ? AND c.user_id = ?
  `, [id, userId]);

  return items[0] || null;
}

/**
 * Create new content item
 * @param {number} userId - User ID who owns this content
 */
async function createContent({ userId, nicheId, pillarId, title, description, script, customMusicId }) {
  const [result] = await pool.query(
    'INSERT INTO content_library (user_id, niche_id, pillar_id, title, description, script, custom_music_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [userId, nicheId, pillarId || null, title, description || null, script || null, customMusicId || null]
  );

  return await getContentById(result.insertId, userId);
}

/**
 * Update content item
 * @param {number} id - Content ID
 * @param {number} userId - User ID for ownership verification
 */
async function updateContent(id, userId, { title, description, script, pillarId, customMusicId }) {
  await pool.query(
    `UPDATE content_library 
     SET title = ?, description = ?, script = ?, pillar_id = ?, custom_music_id = ?
     WHERE id = ? AND user_id = ?`,
    [title, description || null, script || null, pillarId || null, customMusicId || null, id, userId]
  );

  return await getContentById(id, userId);
}

/**
 * Toggle completion status
 */
async function toggleCompletion(id, isCompleted) {
  const completedAt = isCompleted ? new Date() : null;
  
  await pool.query(
    `UPDATE content_library 
     SET is_completed = ?, completed_at = ?
     WHERE id = ?`,
    [isCompleted, completedAt, id]
  );

  return await getContentById(id);
}

/**
 * Soft delete content item
 */
async function deleteContent(id) {
  await pool.query('UPDATE content_library SET is_active = FALSE WHERE id = ?', [id]);
  return true;
}

/**
 * Get content statistics per niche (filtered by user)
 * @param {number} userId - User ID
 */
async function getContentStats(userId) {
  const [stats] = await pool.query(`
    SELECT 
      n.id as nicheId,
      n.name as nicheName,
      n.icon as nicheIcon,
      COUNT(c.id) as totalIdeas,
      SUM(CASE WHEN c.is_completed = TRUE THEN 1 ELSE 0 END) as completedIdeas,
      SUM(CASE WHEN c.is_completed = FALSE THEN 1 ELSE 0 END) as pendingIdeas
    FROM niches n
    LEFT JOIN content_library c ON n.id = c.niche_id AND c.is_active = TRUE AND c.user_id = ?
    WHERE n.is_active = TRUE AND n.user_id = ?
    GROUP BY n.id, n.name, n.icon
    ORDER BY n.name ASC
  `, [userId, userId]);

  return stats;
}

module.exports = {
  getContentByNiche,
  getAllContent,
  getContentById,
  createContent,
  updateContent,
  toggleCompletion,
  deleteContent,
  getContentStats
};
