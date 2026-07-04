"use strict";

const express = require('express');
const router = express.Router();
const nicheModel = require('../../models/niche.model');
const promptModel = require('../../models/prompt.model');

// ─── GET /api/niches - List all niches ───────────────────────────────────────

router.get('/', async (req, res, next) => {
  try {
    const niches = await nicheModel.getAllNiches();
    res.json(niches);
  } catch (error) {
    next(error);
  }
});

// ─── GET /api/niches/:id - Get single niche ─────────────────────────────────

router.get('/:id', async (req, res, next) => {
  try {
    const niche = await nicheModel.getNicheById(req.params.id);
    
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
    const { name, description, icon, voiceProvider, voiceName, voiceReferenceId, initialPrompt, notes } = req.body;

    // Validation
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Niche name is required' });
    }

    if (!initialPrompt || !initialPrompt.trim()) {
      return res.status(400).json({ error: 'Initial prompt is required' });
    }

    if (initialPrompt.length > 5000) {
      return res.status(400).json({ error: 'Prompt text too long (max 5000 characters)' });
    }

    // Voice validation
    if (voiceProvider === 'edge-tts' && !voiceName) {
      return res.status(400).json({ error: 'Voice name required for Edge TTS' });
    }

    if (voiceProvider === 'fish-audio' && !voiceReferenceId) {
      return res.status(400).json({ error: 'Voice reference ID required for Fish Audio' });
    }

    const niche = await nicheModel.createNiche({
      name: name.trim(),
      description: description?.trim() || '',
      icon: icon || '📁',
      voiceProvider: voiceProvider || 'edge-tts',
      voiceName,
      voiceReferenceId,
      initialPrompt: initialPrompt.trim(),
      notes: notes?.trim() || 'Initial version'
    });

    res.status(201).json(niche);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Niche with this name already exists' });
    }
    next(error);
  }
});

// ─── PUT /api/niches/:id - Update niche metadata ────────────────────────────

router.put('/:id', async (req, res, next) => {
  try {
    const { name, description, icon, voiceProvider, voiceName, voiceReferenceId } = req.body;

    // Check if niche exists
    const existing = await nicheModel.getNicheById(req.params.id);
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
      voiceReferenceId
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
    const existing = await nicheModel.getNicheById(req.params.id);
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

    // Check if niche exists
    const niche = await nicheModel.getNicheById(req.params.id);
    if (!niche) {
      return res.status(404).json({ error: 'Niche not found' });
    }

    // Validation
    if (!version || !version.trim()) {
      return res.status(400).json({ error: 'Version is required' });
    }

    if (!promptText || !promptText.trim()) {
      return res.status(400).json({ error: 'Prompt text is required' });
    }

    if (promptText.length > 5000) {
      return res.status(400).json({ error: 'Prompt text too long (max 5000 characters)' });
    }

    const prompt = await promptModel.createPrompt({
      nicheId: req.params.id,
      version: version.trim(),
      promptText: promptText.trim(),
      notes: notes?.trim() || '',
      createdBy: 'user',
      setAsActive: setAsActive === true
    });

    res.status(201).json(prompt);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Prompt version already exists for this niche' });
    }
    next(error);
  }
});

// ─── PUT /api/niches/:nicheId/prompts/:promptId/activate ─────────────────────

router.put('/:nicheId/prompts/:promptId/activate', async (req, res, next) => {
  try {
    await promptModel.activatePrompt(req.params.nicheId, req.params.promptId);
    res.json({ message: 'Prompt activated successfully' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
