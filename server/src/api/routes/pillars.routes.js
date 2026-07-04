'use strict';

const express = require('express');
const { ValidationError } = require('../../lib/errors');
const pillarModel = require('../../models/pillar.model');
const nicheModel = require('../../models/niche.model');

const router = express.Router();

/**
 * GET /api/pillars?nicheId=X
 * List all pillars for a niche
 */
router.get('/', async (req, res, next) => {
  try {
    const { nicheId } = req.query;
    
    if (!nicheId) {
      throw new ValidationError('nicheId query parameter is required');
    }
    
    const pillars = await pillarModel.getPillarsByNiche(parseInt(nicheId));
    res.json({ pillars });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/pillars/:id
 * Get single pillar
 */
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const pillar = await pillarModel.getPillarById(id);
    
    if (!pillar) {
      throw new ValidationError('Pillar not found');
    }
    
    res.json({ pillar });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/pillars
 * Create new pillar
 * 
 * Body: {
 *   nicheId: number (required),
 *   name: string (required),
 *   description: string (optional),
 *   sortOrder: number (optional)
 * }
 */
router.post('/', async (req, res, next) => {
  try {
    const { nicheId, name, description, sortOrder } = req.body;
    
    // Validation
    if (!nicheId) {
      throw new ValidationError('Niche ID is required');
    }
    
    if (!name || !name.trim()) {
      throw new ValidationError('Pillar name is required');
    }
    
    // Verify niche exists
    const niche = await nicheModel.getNicheById(nicheId);
    if (!niche) {
      throw new ValidationError(`Niche with ID ${nicheId} not found`);
    }
    
    const pillar = await pillarModel.createPillar({
      nicheId,
      name: name.trim(),
      description: description?.trim() || null,
      sortOrder: sortOrder || 0
    });
    
    res.status(201).json({ 
      pillar,
      message: 'Pillar created successfully' 
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/pillars/:id
 * Update pillar
 * 
 * Body: {
 *   name: string,
 *   description: string,
 *   sortOrder: number
 * }
 */
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, description, sortOrder } = req.body;
    
    const existing = await pillarModel.getPillarById(id);
    if (!existing) {
      throw new ValidationError('Pillar not found');
    }
    
    // Validation
    if (!name || !name.trim()) {
      throw new ValidationError('Pillar name is required');
    }
    
    const pillar = await pillarModel.updatePillar(id, {
      name: name.trim(),
      description: description?.trim() || null,
      sortOrder: sortOrder !== undefined ? sortOrder : existing.sortOrder
    });
    
    res.json({ 
      pillar,
      message: 'Pillar updated successfully' 
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/pillars/reorder
 * Reorder pillars within a niche
 * 
 * Body: {
 *   nicheId: number,
 *   pillarIds: number[] (in desired order)
 * }
 */
router.post('/reorder', async (req, res, next) => {
  try {
    const { nicheId, pillarIds } = req.body;
    
    if (!nicheId) {
      throw new ValidationError('Niche ID is required');
    }
    
    if (!Array.isArray(pillarIds) || pillarIds.length === 0) {
      throw new ValidationError('pillarIds must be a non-empty array');
    }
    
    await pillarModel.reorderPillars(nicheId, pillarIds);
    
    res.json({ 
      success: true,
      message: 'Pillars reordered successfully' 
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/pillars/:id
 * Delete pillar (soft delete)
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    
    const existing = await pillarModel.getPillarById(id);
    if (!existing) {
      throw new ValidationError('Pillar not found');
    }
    
    await pillarModel.deletePillar(id);
    
    res.json({ 
      success: true,
      message: 'Pillar deleted successfully' 
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
