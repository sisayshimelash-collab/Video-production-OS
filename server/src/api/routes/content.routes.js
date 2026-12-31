'use strict';

const express = require('express');
const { ValidationError } = require('../../lib/errors');
const { requireAuth } = require('../middleware/auth.middleware');
const contentModel = require('../../models/content.model');
const nicheModel = require('../../models/niche.model');
const jobManager = require('../../jobs/job.manager');
const { runPipeline } = require('../../jobs/pipeline');
const logger = require('../../lib/logger');

const router = express.Router();

// Protect all content routes with authentication
router.use(requireAuth);

/**
 * GET /api/content/stats
 * Get content statistics per niche
 */
router.get('/stats', async (req, res, next) => {
  try {
    const stats = await contentModel.getContentStats(req.userId);  // Pass userId
    res.json({ stats });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/content?nicheId=X&pillarId=Y
 * List all content items (optionally filtered by niche and/or pillar)
 */
router.get('/', async (req, res, next) => {
  try {
    const { nicheId, pillarId } = req.query;
    
    let items;
    if (nicheId) {
      items = await contentModel.getContentByNiche(
        parseInt(nicheId),
        pillarId ? parseInt(pillarId) : null,
        req.userId  // Pass userId
      );
    } else {
      items = await contentModel.getAllContent(req.userId);  // Pass userId
    }
    
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/content/:id
 * Get single content item
 */
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const item = await contentModel.getContentById(id, req.userId);  // Pass userId
    
    if (!item) {
      throw new ValidationError('Content item not found');
    }
    
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/content
 * Create new content item
 * 
 * Body: {
 *   nicheId: number (required),
 *   pillarId: number (optional),
 *   title: string (required),
 *   description: string (optional),
 *   script: string (optional)
 * }
 */
router.post('/', async (req, res, next) => {
  try {
    const { nicheId, pillarId, title, description, script, customMusicId } = req.body;
    
    // Validation
    if (!nicheId) {
      throw new ValidationError('Niche ID is required');
    }
    
    if (!title || !title.trim()) {
      throw new ValidationError('Title is required');
    }
    
    // Verify niche exists and user owns it
    const niche = await nicheModel.getNicheById(nicheId, req.userId);
    if (!niche) {
      throw new ValidationError(`Niche with ID ${nicheId} not found`);
    }
    
    const item = await contentModel.createContent({
      userId: req.userId,  // Pass userId
      nicheId,
      pillarId: pillarId || null,
      title: title.trim(),
      description: description?.trim() || null,
      script: script?.trim() || null,
      customMusicId: customMusicId || null
    });
    
    logger.info({ contentId: item.id, nicheId, pillarId, title: item.title }, 'Content item created');
    
    res.status(201).json({ 
      item,
      message: 'Content item created successfully' 
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/content/:id
 * Update content item
 * 
 * Body: {
 *   title: string,
 *   description: string,
 *   script: string,
 *   pillarId: number
 * }
 */
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title, description, script, pillarId, customMusicId } = req.body;
    
    const existing = await contentModel.getContentById(id, req.userId);  // Pass userId
    if (!existing) {
      throw new ValidationError('Content item not found');
    }
    
    // Validation
    if (!title || !title.trim()) {
      throw new ValidationError('Title is required');
    }
    
    const item = await contentModel.updateContent(id, req.userId, {  // Pass userId
      title: title.trim(),
      description: description?.trim() || null,
      script: script?.trim() || null,
      pillarId: pillarId || null,
      customMusicId: customMusicId || null
    });
    
    logger.info({ contentId: id, title: item.title }, 'Content item updated');
    
    res.json({ 
      item,
      message: 'Content item updated successfully' 
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/content/:id/toggle
 * Toggle completion status
 */
router.patch('/:id/toggle', async (req, res, next) => {
  try {
    const { id } = req.params;
    
    const existing = await contentModel.getContentById(id, req.userId);  // Pass userId
    if (!existing) {
      throw new ValidationError('Content item not found');
    }
    
    const newStatus = !existing.isCompleted;
    const item = await contentModel.toggleCompletion(id, newStatus);
    
    logger.info({ 
      contentId: id, 
      title: item.title, 
      isCompleted: newStatus 
    }, 'Content item completion toggled');
    
    res.json({ 
      item,
      message: `Content item marked as ${newStatus ? 'completed' : 'pending'}` 
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/content/:id/generate
 * Generate video from content item
 * 
 * This creates a job using the content's script and niche
 */
router.post('/:id/generate', async (req, res, next) => {
  try {
    const { id } = req.params;
    
    const item = await contentModel.getContentById(id, req.userId);  // Pass userId
    if (!item) {
      throw new ValidationError('Content item not found');
    }
    
    // Validation: script must exist
    if (!item.script || !item.script.trim()) {
      throw new ValidationError('Cannot generate video: script is empty. Please add a script first.');
    }
    
    // Get niche configuration
    const niche = await nicheModel.getNicheById(item.nicheId, req.userId);  // Pass userId
    if (!niche) {
      throw new ValidationError('Associated niche not found');
    }
    
    // Get active prompt
    if (!niche.activePrompt) {
      throw new ValidationError(`Niche "${niche.name}" has no active prompt`);
    }
    
    // Determine voice configuration
    let ttsProvider = niche.voiceProvider || 'edge-tts';
    let voiceModel;
    
    if (ttsProvider === 'edge-tts') {
      voiceModel = niche.voiceName || 'en-US-AndrewNeural';
    } else if (ttsProvider === 'fish-audio') {
      voiceModel = niche.voiceReferenceId;
      if (!voiceModel) {
        throw new ValidationError('Fish Audio voice ID not configured for this niche');
      }
    }
    
    // Create job
    const job = jobManager.createJob(
      item.script.trim(),
      voiceModel,
      'documentary', // Default mode
      ttsProvider,
      false, // useWikimedia
      false, // allowQuoteCards
      niche.activePrompt.promptText,
      niche.id,
      niche.name,
      niche, // AI image settings (visualMode, character*)
      req.userId,
      {
        autoApprove: true, // the Ideas tab has no keyword review screen, so a pause would never end
        contentId: item.id,
        contentTitle: item.title,
      }
    );

    // Runs in the background; failures are recorded on the job by the pipeline
    runPipeline(job.id).catch(() => {});
    
    logger.info({ 
      jobId: job.id,
      contentId: item.id,
      nicheId: niche.id,
      title: item.title 
    }, 'Video generation started from content library');
    
    res.status(201).json({ 
      job: {
        id: job.id,
        status: job.status,
        contentId: item.id,
        contentTitle: item.title,
        nicheName: niche.name
      },
      message: `Video generation started for "${item.title}"` 
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/content/:id
 * Delete content item (soft delete)
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    
    const existing = await contentModel.getContentById(id, req.userId);  // Pass userId
    if (!existing) {
      throw new ValidationError('Content item not found');
    }
    
    await contentModel.deleteContent(id);
    
    logger.info({ contentId: id, title: existing.title }, 'Content item deleted');
    
    res.json({ 
      success: true,
      message: 'Content item deleted successfully' 
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
