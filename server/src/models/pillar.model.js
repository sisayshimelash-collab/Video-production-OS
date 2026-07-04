"use strict";

const { pool } = require('../db/connection');

/**
 * Get all pillars for a niche
 */
async function getPillarsByNiche(nicheId) {
  const [pillars] = await pool.query(`
    SELECT 
      p.id,
      p.niche_id as nicheId,
      p.name,
      p.description,
      p.sort_order as sortOrder,
      p.is_active as isActive,
      p.created_at as createdAt,
      p.updated_at as updatedAt,
      COUNT(c.id) as contentCount
    FROM content_pillars p
    LEFT JOIN content_library c ON p.id = c.pillar_id AND c.is_active = TRUE
    WHERE p.niche_id = ? AND p.is_active = TRUE
    GROUP BY p.id
    ORDER BY p.sort_order ASC, p.created_at ASC
  `, [nicheId]);

  return pillars;
}

/**
 * Get single pillar by ID
 */
async function getPillarById(id) {
  const [pillars] = await pool.query(`
    SELECT 
      p.id,
      p.niche_id as nicheId,
      p.name,
      p.description,
      p.sort_order as sortOrder,
      p.is_active as isActive,
      p.created_at as createdAt,
      p.updated_at as updatedAt,
      n.name as nicheName,
      n.icon as nicheIcon
    FROM content_pillars p
    LEFT JOIN niches n ON p.niche_id = n.id
    WHERE p.id = ?
  `, [id]);

  return pillars[0] || null;
}

/**
 * Create new pillar
 */
async function createPillar({ nicheId, name, description, sortOrder }) {
  const [result] = await pool.query(
    'INSERT INTO content_pillars (niche_id, name, description, sort_order) VALUES (?, ?, ?, ?)',
    [nicheId, name, description || null, sortOrder || 0]
  );

  return await getPillarById(result.insertId);
}

/**
 * Update pillar
 */
async function updatePillar(id, { name, description, sortOrder }) {
  await pool.query(
    `UPDATE content_pillars 
     SET name = ?, description = ?, sort_order = ?
     WHERE id = ?`,
    [name, description || null, sortOrder || 0, id]
  );

  return await getPillarById(id);
}

/**
 * Soft delete pillar
 */
async function deletePillar(id) {
  await pool.query('UPDATE content_pillars SET is_active = FALSE WHERE id = ?', [id]);
  return true;
}

/**
 * Reorder pillars
 */
async function reorderPillars(nicheId, pillarIdsInOrder) {
  const connection = await pool.getConnection();
  
  try {
    await connection.beginTransaction();
    
    for (let i = 0; i < pillarIdsInOrder.length; i++) {
      await connection.query(
        'UPDATE content_pillars SET sort_order = ? WHERE id = ? AND niche_id = ?',
        [i, pillarIdsInOrder[i], nicheId]
      );
    }
    
    await connection.commit();
    connection.release();
    return true;
  } catch (error) {
    await connection.rollback();
    connection.release();
    throw error;
  }
}

module.exports = {
  getPillarsByNiche,
  getPillarById,
  createPillar,
  updatePillar,
  deletePillar,
  reorderPillars
};
