const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth.middleware');
const musicPoolModel = require('../../models/music-pool.model');
const logger = require('../../lib/logger');

// Protect all music-pool routes with authentication
router.use(requireAuth);

/**
 * GET /api/music-pool/:nicheId
 * Get all music in a niche's music pool
 */
router.get('/:nicheId', async (req, res) => {
  try {
    const nicheId = parseInt(req.params.nicheId);
    const musicPool = await musicPoolModel.getMusicPoolByNiche(nicheId, req.userId);
    
    res.json({
      success: true,
      data: musicPool
    });
  } catch (error) {
    logger.error({ error, nicheId: req.params.nicheId }, 'Error fetching music pool');
    res.status(500).json({
      success: false,
      error: 'Failed to fetch music pool'
    });
  }
});

/**
 * POST /api/music-pool
 * Add music to a niche's music pool
 */
router.post('/', async (req, res) => {
  try {
    const {
      nicheId,
      musicId,
      selectionPriority,
      isDefault,
      moodOverride,
      energyOverride,
      volumeOverride,
      fadeInOverride,
      fadeOutOverride,
      displayOrder
    } = req.body;

    // Validation
    if (!nicheId || !musicId) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: nicheId, musicId'
      });
    }

    const poolId = await musicPoolModel.addMusicToPool({
      nicheId,
      musicId,
      userId: req.userId,
      selectionPriority: selectionPriority || 1,
      isDefault: isDefault || false,
      moodOverride: moodOverride || null,
      energyOverride: energyOverride || null,
      volumeOverride: volumeOverride || null,
      fadeInOverride: fadeInOverride || null,
      fadeOutOverride: fadeOutOverride || null,
      displayOrder: displayOrder || 0
    });

    logger.info(
      { poolId, nicheId, musicId, isDefault },
      'Music added to pool'
    );

    res.status(201).json({
      success: true,
      data: { id: poolId }
    });
  } catch (error) {
    logger.error({ error, body: req.body }, 'Error adding music to pool');
    
    // Handle duplicate entry
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        error: 'This music is already in the niche pool'
      });
    }
    
    res.status(500).json({
      success: false,
      error: 'Failed to add music to pool'
    });
  }
});

/**
 * PUT /api/music-pool/:id
 * Update music in the pool
 */
router.put('/:id', async (req, res) => {
  try {
    const poolId = parseInt(req.params.id);
    const updates = req.body;

    const success = await musicPoolModel.updateMusicInPool(poolId, req.userId, updates);

    if (!success) {
      return res.status(404).json({
        success: false,
        error: 'Music pool entry not found or no changes made'
      });
    }

    logger.info({ poolId, updates }, 'Music pool entry updated');

    res.json({
      success: true,
      message: 'Music pool entry updated successfully'
    });
  } catch (error) {
    logger.error({ error, id: req.params.id }, 'Error updating music pool entry');
    res.status(500).json({
      success: false,
      error: 'Failed to update music pool entry'
    });
  }
});

/**
 * DELETE /api/music-pool/:id
 * Remove music from the pool (soft delete)
 */
router.delete('/:id', async (req, res) => {
  try {
    const poolId = parseInt(req.params.id);
    const success = await musicPoolModel.removeMusicFromPool(poolId, req.userId);

    if (!success) {
      return res.status(404).json({
        success: false,
        error: 'Music pool entry not found'
      });
    }

    logger.info({ poolId }, 'Music removed from pool');

    res.json({
      success: true,
      message: 'Music removed successfully'
    });
  } catch (error) {
    logger.error({ error, id: req.params.id }, 'Error removing music from pool');
    res.status(500).json({
      success: false,
      error: 'Failed to remove music from pool'
    });
  }
});

/**
 * GET /api/music-pool/:nicheId/mood/:mood/energy/:energy
 * Get music by mood and energy level for a niche
 */
router.get('/:nicheId/mood/:mood/energy/:energy', async (req, res) => {
  try {
    const nicheId = parseInt(req.params.nicheId);
    const { mood, energy } = req.params;

    const tracks = await musicPoolModel.getMusicByMoodAndEnergy(nicheId, req.userId, mood, energy);

    res.json({
      success: true,
      data: tracks
    });
  } catch (error) {
    logger.error({ error, params: req.params }, 'Error fetching music by mood/energy');
    res.status(500).json({
      success: false,
      error: 'Failed to fetch music by mood/energy'
    });
  }
});

/**
 * GET /api/music-pool/:nicheId/default
 * Get default music for a niche
 */
router.get('/:nicheId/default', async (req, res) => {
  try {
    const nicheId = parseInt(req.params.nicheId);
    const defaultMusic = await musicPoolModel.getDefaultMusic(nicheId, req.userId);

    if (!defaultMusic) {
      return res.status(404).json({
        success: false,
        error: 'No default music found for this niche'
      });
    }

    res.json({
      success: true,
      data: defaultMusic
    });
  } catch (error) {
    logger.error({ error, nicheId: req.params.nicheId }, 'Error fetching default music');
    res.status(500).json({
      success: false,
      error: 'Failed to fetch default music'
    });
  }
});

/**
 * GET /api/music-pool/:nicheId/stats
 * Get usage statistics for niche's music pool
 */
router.get('/:nicheId/stats', async (req, res) => {
  try {
    const nicheId = parseInt(req.params.nicheId);
    const musicPool = await musicPoolModel.getMusicPoolByNiche(nicheId, req.userId);

    const stats = {
      totalTracks: musicPool.length,
      totalUsage: musicPool.reduce((sum, track) => sum + track.times_used, 0),
      moodDistribution: {},
      energyDistribution: {},
      mostUsed: null,
      leastUsed: null,
      hasDefault: musicPool.some(track => track.is_default),
    };

    musicPool.forEach(track => {
      stats.moodDistribution[track.effective_mood] = 
        (stats.moodDistribution[track.effective_mood] || 0) + 1;
      stats.energyDistribution[track.effective_energy] = 
        (stats.energyDistribution[track.effective_energy] || 0) + 1;
    });

    if (musicPool.length > 0) {
      stats.mostUsed = musicPool.reduce((max, track) => 
        track.times_used > max.times_used ? track : max
      );
      stats.leastUsed = musicPool.reduce((min, track) => 
        track.times_used < min.times_used ? track : min
      );
    }

    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error({ error, nicheId: req.params.nicheId }, 'Error fetching music pool stats');
    res.status(500).json({
      success: false,
      error: 'Failed to fetch music pool stats'
    });
  }
});

module.exports = router;
