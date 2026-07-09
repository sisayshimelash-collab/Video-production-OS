'use strict';

const express = require('express');
const { ValidationError } = require('../../lib/errors');
const { requireAuth } = require('../middleware/auth.middleware');
const voiceModel = require('../../models/voice.model');

const router = express.Router();

// Protect all voice routes with authentication
router.use(requireAuth);

/**
 * GET /api/voices
 * List all custom voices
 */
router.get('/', async (req, res, next) => {
  try {
    const voices = await voiceModel.getAllVoices(req.userId);  // Pass userId
    res.json({ voices });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/voices/:id
 * Get single custom voice
 */
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const voice = await voiceModel.getVoiceById(id, req.userId);  // Pass userId
    
    if (!voice) {
      throw new ValidationError('Voice not found');
    }
    
    res.json({ voice });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/voices
 * Create new custom voice
 * 
 * Body: {
 *   name: string (required),
 *   voiceId: string (required),
 *   provider: string (optional, default: fish-audio),
 *   description: string (optional)
 * }
 */
router.post('/', async (req, res, next) => {
  try {
    const { name, voiceId, provider, description } = req.body;
    
    // Validation
    if (!name || !name.trim()) {
      throw new ValidationError('Voice name is required');
    }
    
    if (!voiceId || !voiceId.trim()) {
      throw new ValidationError('Voice ID is required');
    }
    
    // Check if voice ID already exists
    const existing = await voiceModel.getVoiceByVoiceId(voiceId);
    if (existing) {
      throw new ValidationError(`Voice ID "${voiceId}" already exists with name "${existing.name}"`);
    }
    
    const voice = await voiceModel.createVoice({
      userId: req.userId,  // Pass userId
      name: name.trim(),
      voiceId: voiceId.trim(),
      provider: provider || 'fish-audio',
      description: description?.trim() || null
    });
    
    res.status(201).json({ 
      voice,
      message: 'Custom voice created successfully' 
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/voices/:id
 * Update custom voice
 * 
 * Body: {
 *   name: string,
 *   voiceId: string,
 *   provider: string,
 *   description: string
 * }
 */
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, voiceId, provider, description } = req.body;
    
    const existing = await voiceModel.getVoiceById(id, req.userId);  // Pass userId
    if (!existing) {
      throw new ValidationError('Voice not found');
    }
    
    // Validation
    if (!name || !name.trim()) {
      throw new ValidationError('Voice name is required');
    }
    
    if (!voiceId || !voiceId.trim()) {
      throw new ValidationError('Voice ID is required');
    }
    
    // Check if new voice ID conflicts with another voice
    if (voiceId !== existing.voiceId) {
      const conflict = await voiceModel.getVoiceByVoiceId(voiceId);
      if (conflict) {
        throw new ValidationError(`Voice ID "${voiceId}" already exists with name "${conflict.name}"`);
      }
    }
    
    const voice = await voiceModel.updateVoice(id, {
      name: name.trim(),
      voiceId: voiceId.trim(),
      provider: provider || 'fish-audio',
      description: description?.trim() || null
    });
    
    res.json({ 
      voice,
      message: 'Custom voice updated successfully' 
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/voices/:id
 * Delete custom voice (soft delete)
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    
    const existing = await voiceModel.getVoiceById(id, req.userId);  // Pass userId
    if (!existing) {
      throw new ValidationError('Voice not found');
    }
    
    await voiceModel.deleteVoice(id);
    
    res.json({ 
      success: true,
      message: 'Custom voice deleted successfully' 
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
