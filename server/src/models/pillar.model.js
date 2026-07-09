"use strict";

const { pool } = require('../db/connection');

/**
 * Get all pillars for a niche (with user ownership check)
 */
async function getPillarsByNiche(nicheId, userId) {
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
    INNER JOIN niches n ON p.niche_id = n.id
    LEFT JOIN content_library c ON p.id = c.pillar_id AND c.is_active = TRUE
    WHERE p.niche_id = ? AND n.user_id = ? AND p.is_active = TRUE
    GROUP BY p.id
    ORDER BY p.sort_order ASC, p.created_at ASC
  `, [nicheId, userId]);

  return pillars;
}

/**
 * Get single pillar by ID (with user ownership check)
 */
async function getPillarById(id, userId) {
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
    INNER JOIN niches n ON p.niche_id = n.id
    WHERE p.id = ? AND n.user_id = ?
  `, [id, userId]);

  return pillars[0] || null;
}

/**
 * Create new pillar
 */
async function createPillar({ nicheId, name, description, sortOrder, userId }) {
  // Verify user owns the niche
  const [niches] = await pool.query(
    'SELECT id FROM niches WHERE id = ? AND user_id = ?',
    [nicheId, userId]
  );
  
  if (niches.length === 0) {
    throw new Error('Niche not found or access denied');
  }
  
  const [result] = await pool.query(
    'INSERT INTO content_pillars (niche_id, name, description, sort_order) VALUES (?, ?, ?, ?)',
    [nicheId, name, description || null, sortOrder || 0]
  );

  return await getPillarById(result.insertId, userId);
}

/**
 * Update pillar
 */
async function updatePillar(id, userId, { name, description, sortOrder }) {
  // Verify user owns the pillar through niche
  const existing = await getPillarById(id, userId);
  if (!existing) {
    throw new Error('Pillar not found or access denied');
  }
  
  await pool.query(
    `UPDATE content_pillars 
     SET name = ?, description = ?, sort_order = ?
     WHERE id = ?`,
    [name, description || null, sortOrder || 0, id]
  );

  return await getPillarById(id, userId);
}

/**
 * Soft delete pillar
 */
async function deletePillar(id, userId) {
  // Verify user owns the pillar through niche
  const existing = await getPillarById(id, userId);
  if (!existing) {
    throw new Error('Pillar not found or access denied');
  }
  
  await pool.query('UPDATE content_pillars SET is_active = FALSE WHERE id = ?', [id]);
  return true;
}

/**
 * Reorder pillars
 */
async function reorderPillars(nicheId, userId, pillarIdsInOrder) {
  // Verify user owns the niche
  const [niches] = await pool.query(
    'SELECT id FROM niches WHERE id = ? AND user_id = ?',
    [nicheId, userId]
  );
  
  if (niches.length === 0) {
    throw new Error('Niche not found or access denied');
  }
  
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
