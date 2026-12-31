"use strict";

const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth.middleware');
const nicheModel = require('../../models/niche.model');
const promptModel = require('../../models/prompt.model');
const logger = require('../../lib/logger');

// Protect all niche routes with authentication
router.use(requireAuth);

// ─── GET /api/niches - List all niches ───────────────────────────────────────

router.get('/', async (req, res, next) => {
  try {
    const niches = await nicheModel.getAllNiches(req.userId);
    res.json(niches);
  } catch (error) {
    next(error);
  }
});

// ─── GET /api/niches/:id - Get single niche ─────────────────────────────────

router.get('/:id', async (req, res, next) => {
  try {
    const niche = await nicheModel.getNicheById(req.params.id, req.userId);
    
    if (!niche) {
      return res.status(404).json({ error: 'Niche not found' });
    }
    
    res.json(niche);
  } catch (error) {
    next(error);
  }
});

// ─── POST /api/niches - Create new niche ────────────────────────────────────

router.post('/', async (req, res, next) => {
  try {
    const { 
      name, 
      description, 
      icon, 
      voiceProvider, 
      voiceName, 
      voiceReferenceId, 
      defaultMusicId,
      musicVolume,
      musicFadeInSeconds,
      musicFadeOutSeconds,
      visualMode,
      characterDescription,
      characterModel,
      characterSeed,
      characterStyle,
      characterNegativePrompt,
      consistencyStrength,
      initialPrompt, 
      notes 
    } = req.body;

    console.log('🔍 POST /api/niches validation:');
    console.log('  name:', name);
    console.log('  initialPrompt length:', initialPrompt?.length);
    console.log('  voiceProvider:', voiceProvider);
    console.log('  voiceName:', voiceName);
    console.log('  voiceReferenceId:', voiceReferenceId);

    // Validation
    if (!name || !name.trim()) {
      console.log('❌ Validation failed: name required');
      return res.status(400).json({ error: 'Niche name is required' });
    }

    if (!initialPrompt || !initialPrompt.trim()) {
      console.log('❌ Validation failed: initialPrompt required');
      return res.status(400).json({ error: 'Initial prompt is required' });
    }

    if (initialPrompt.length > 6000) {
      console.log('❌ Validation failed: prompt too long:', initialPrompt.length);
      return res.status(400).json({ error: 'Prompt text too long (max 6000 characters)' });
    }

    // Voice validation
    if (voiceProvider === 'edge-tts' && !voiceName) {
      console.log('❌ Validation failed: edge-tts requires voiceName');
      return res.status(400).json({ error: 'Voice name required for Edge TTS' });
    }

    if (voiceProvider === 'fish-audio' && !voiceReferenceId) {
      console.log('❌ Validation failed: fish-audio requires voiceReferenceId');
      return res.status(400).json({ error: 'Voice reference ID required for Fish Audio' });
    }

    console.log('✅ All validations passed, creating niche...');

    const niche = await nicheModel.createNiche({
      userId: req.userId,  // NEW: Pass user ID from auth middleware
      name: name.trim(),
      description: description?.trim() || '',
      icon: icon || '📁',
      voiceProvider: voiceProvider || 'edge-tts',
      voiceName,
      voiceReferenceId,
      defaultMusicId,
      musicVolume,
      musicFadeInSeconds,
      musicFadeOutSeconds,
      visualMode: visualMode || 'stock',
      characterDescription: characterDescription?.trim() || null,
      characterModel: characterModel || 'flux',
      characterSeed: characterSeed || null,
      characterStyle: characterStyle?.trim() || null,
      characterNegativePrompt: characterNegativePrompt?.trim() || null,
      consistencyStrength: consistencyStrength || 'high',
      initialPrompt: initialPrompt.trim(),
      notes: notes?.trim() || 'Initial version'
    });

    console.log('✅ Niche created successfully:', niche.id);
    res.status(201).json(niche);
  } catch (error) {
    console.log('❌ Error creating niche:', error.message);
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Niche with this name already exists' });
    }
    next(error);
  }
});

// ─── PUT /api/niches/:id - Update niche metadata ────────────────────────────

router.put('/:id', async (req, res, next) => {
  try {
    const { 
      name, 
      description, 
      icon, 
      voiceProvider, 
      voiceName, 
      voiceReferenceId,
      defaultMusicId,
      musicVolume,
      musicFadeInSeconds,
      musicFadeOutSeconds,
      visualMode,
      characterDescription,
      characterModel,
      characterSeed,
      characterStyle,
      characterNegativePrompt,
      consistencyStrength
    } = req.body;

    // Check if niche exists
    const existing = await nicheModel.getNicheById(req.params.id, req.userId);
    if (!existing) {
      return res.status(404).json({ error: 'Niche not found' });
    }

    // Validation
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Niche name is required' });
    }

    // Voice validation
    if (voiceProvider === 'edge-tts' && !voiceName) {
      return res.status(400).json({ error: 'Voice name required for Edge TTS' });
    }

    if (voiceProvider === 'fish-audio' && !voiceReferenceId) {
      return res.status(400).json({ error: 'Voice reference ID required for Fish Audio' });
    }

    const niche = await nicheModel.updateNiche(req.params.id, {
      name: name.trim(),
      description: description?.trim() || '',
      icon: icon || '📁',
      voiceProvider: voiceProvider || 'edge-tts',
      voiceName,
      voiceReferenceId,
      defaultMusicId,
      musicVolume,
      musicFadeInSeconds,
      musicFadeOutSeconds,
      visualMode: visualMode || 'stock',
      characterDescription: characterDescription?.trim() || null,
      characterModel: characterModel || 'flux',
      characterSeed: characterSeed || null,
      characterStyle: characterStyle?.trim() || null,
      characterNegativePrompt: characterNegativePrompt?.trim() || null,
      consistencyStrength: consistencyStrength || 'high'
    });

    res.json(niche);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Niche with this name already exists' });
    }
    next(error);
  }
});

// ─── DELETE /api/niches/:id - Soft delete niche ─────────────────────────────

router.delete('/:id', async (req, res, next) => {
  try {
    const existing = await nicheModel.getNicheById(req.params.id, req.userId);
    if (!existing) {
      return res.status(404).json({ error: 'Niche not found' });
    }

    await nicheModel.deleteNiche(req.params.id);
    res.json({ message: 'Niche deleted successfully' });
  } catch (error) {
    next(error);
  }
});

// ─── GET /api/niches/:id/prompts - Get all prompts for a niche ──────────────

router.get('/:id/prompts', async (req, res, next) => {
  try {
    if (!(await nicheModel.getNicheById(req.params.id, req.userId))) {
      return res.status(404).json({ error: 'Niche not found' });
    }
    const prompts = await promptModel.getPromptsByNicheId(req.params.id);
    res.json(prompts);
  } catch (error) {
    next(error);
  }
});

// ─── POST /api/niches/:id/prompts - Create new prompt version ───────────────

router.post('/:id/prompts', async (req, res, next) => {
  try {
    const { version, promptText, notes, setAsActive } = req.body;

    logger.info({ 
      nicheId: req.params.id, 
      hasVersion: !!version,
      hasPromptText: !!promptText,
      promptTextLength: promptText?.length,
      body: req.body 
    }, 'Creating prompt - validation check');

    // Check if niche exists
    const niche = await nicheModel.getNicheById(req.params.id, req.userId);
    if (!niche) {
      logger.warn({ nicheId: req.params.id }, 'Niche not found');
      return res.status(404).json({ error: 'Niche not found' });
    }

    // Validation
    if (!version || !version.trim()) {
      logger.warn({ version }, 'Version validation failed');
      return res.status(400).json({ error: 'Version is required' });
    }

    if (!promptText || !promptText.trim()) {
      logger.warn({ promptText: promptText?.substring(0, 50) }, 'Prompt text validation failed');
      return res.status(400).json({ error: 'Prompt text is required' });
    }

    if (promptText.length > 6000) {
      logger.warn({ promptTextLength: promptText.length }, 'Prompt text too long');
      return res.status(400).json({ error: 'Prompt text too long (max 6000 characters)' });
    }

    const prompt = await promptModel.createPrompt({
      nicheId: req.params.id,
      version: version.trim(),
      promptText: promptText.trim(),
      notes: notes?.trim() || '',
      createdBy: 'user',
      setAsActive: setAsActive === true
    });

    logger.info({ promptId: prompt.id, version: prompt.version }, 'Prompt created successfully');
    res.status(201).json(prompt);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      logger.warn({ nicheId: req.params.id, version: req.body.version }, 'Duplicate prompt version');
      return res.status(409).json({ error: 'Prompt version already exists for this niche' });
    }
    logger.error({ error, nicheId: req.params.id }, 'Error creating prompt');
    next(error);
  }
});

// ─── PUT /api/niches/:nicheId/prompts/:promptId/activate ─────────────────────

router.put('/:nicheId/prompts/:promptId/activate', async (req, res, next) => {
  try {
    if (!(await nicheModel.getNicheById(req.params.nicheId, req.userId))) {
      return res.status(404).json({ error: 'Niche not found' });
    }
    await promptModel.activatePrompt(req.params.nicheId, req.params.promptId);
    res.json({ message: 'Prompt activated successfully' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
