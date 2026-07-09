const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth.middleware');
const voicePoolModel = require('../../models/voice-pool.model');
const voiceAssignmentService = require('../../services/voice/voice-assignment.service');
const roleDetector = require('../../services/voice/role-detector.service');
const logger = require('../../lib/logger');

// Protect all voice-pool routes with authentication
router.use(requireAuth);

/**
 * GET /api/voice-pool/:nicheId
 * Get all voices in a niche's voice pool
 */
router.get('/:nicheId', async (req, res) => {
  try {
    const nicheId = parseInt(req.params.nicheId);
    const voices = await voicePoolModel.getVoicePoolByNiche(nicheId, req.userId);
    
    res.json({
      success: true,
      data: voices
    });
  } catch (error) {
    logger.error({ error, nicheId: req.params.nicheId }, 'Error fetching voice pool');
    res.status(500).json({
      success: false,
      error: 'Failed to fetch voice pool'
    });
  }
});

/**
 * POST /api/voice-pool
 * Add a voice to a niche's voice pool
 */
router.post('/', async (req, res) => {
  try {
    const {
      nicheId,
      voiceProvider,
      voiceIdentifier,
      voiceDisplayName,
      voiceRole,
      rolePriority,
      voiceCharacteristics,
      displayOrder
    } = req.body;

    // Validation
    if (!nicheId || !voiceProvider || !voiceIdentifier || !voiceDisplayName) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: nicheId, voiceProvider, voiceIdentifier, voiceDisplayName'
      });
    }

    const voicePoolId = await voicePoolModel.addVoiceToPool({
      nicheId,
      userId: req.userId,
      voiceProvider,
      voiceIdentifier,
      voiceDisplayName,
      voiceRole: voiceRole || 'default',
      rolePriority: rolePriority || 1,
      voiceCharacteristics: voiceCharacteristics || null,
      displayOrder: displayOrder || 0
    });

    logger.info(
      { voicePoolId, nicheId, voiceRole, voiceDisplayName },
      'Voice added to pool'
    );

    res.status(201).json({
      success: true,
      data: { id: voicePoolId }
    });
  } catch (error) {
    logger.error({ error, body: req.body }, 'Error adding voice to pool');
    res.status(500).json({
      success: false,
      error: 'Failed to add voice to pool'
    });
  }
});

/**
 * PUT /api/voice-pool/:id
 * Update a voice in the pool
 */
router.put('/:id', async (req, res) => {
  try {
    const voicePoolId = parseInt(req.params.id);
    const updates = req.body;

    const success = await voicePoolModel.updateVoiceInPool(voicePoolId, req.userId, updates);

    if (!success) {
      return res.status(404).json({
        success: false,
        error: 'Voice not found or no changes made'
      });
    }

    logger.info({ voicePoolId, updates }, 'Voice updated in pool');

    res.json({
      success: true,
      message: 'Voice updated successfully'
    });
  } catch (error) {
    logger.error({ error, id: req.params.id }, 'Error updating voice in pool');
    res.status(500).json({
      success: false,
      error: 'Failed to update voice'
    });
  }
});

/**
 * DELETE /api/voice-pool/:id
 * Remove a voice from the pool (soft delete)
 */
router.delete('/:id', async (req, res) => {
  try {
    const voicePoolId = parseInt(req.params.id);
    const success = await voicePoolModel.removeVoiceFromPool(voicePoolId, req.userId);

    if (!success) {
      return res.status(404).json({
        success: false,
        error: 'Voice not found'
      });
    }

    logger.info({ voicePoolId }, 'Voice removed from pool');

    res.json({
      success: true,
      message: 'Voice removed successfully'
    });
  } catch (error) {
    logger.error({ error, id: req.params.id }, 'Error removing voice from pool');
    res.status(500).json({
      success: false,
      error: 'Failed to remove voice'
    });
  }
});

/**
 * POST /api/voice-pool/preview
 * Preview voice assignments for a script
 */
router.post('/preview', async (req, res) => {
  try {
    const { scriptText, nicheId } = req.body;

    if (!scriptText || !nicheId) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: scriptText, nicheId'
      });
    }

    const preview = await voiceAssignmentService.previewVoiceAssignments(
      scriptText,
      nicheId
    );

    res.json({
      success: true,
      data: preview
    });
  } catch (error) {
    logger.error({ error }, 'Error previewing voice assignments');
    res.status(500).json({
      success: false,
      error: 'Failed to preview voice assignments'
    });
  }
});

/**
 * GET /api/voice-pool/example-script
 * Get an example script with role markers
 */
router.get('/example-script', (req, res) => {
  const exampleScript = roleDetector.getExampleScript();
  
  res.json({
    success: true,
    data: {
      script: exampleScript,
      supportedRoles: ['narrator', 'expert', 'host', 'character', 'questioner', 'default'],
      usage: 'Start any sentence with [ROLE] to assign that role to the scene'
    }
  });
});

module.exports = router;
