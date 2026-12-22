'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../../config');
const logger = require('../../lib/logger');
const { requireAuth } = require('../middleware/auth.middleware');
const { generateScript } = require('../../services/scriptwriter/script-writer.service');

const router = express.Router();
router.use(requireAuth);

const limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: (req) => String(req.userId || req.ip),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: { code: 'RATE_LIMITED', message: 'Too many script requests, try again in a minute.' } },
});

/**
 * POST /api/scripts/generate
 * Body: { topic, format?: 'short'|'long', minutes?: number, presetId?, tone? }
 * Returns the script for the user to review/edit, plus title/description/tags.
 */
router.post('/generate', limiter, async (req, res, next) => {
  try {
    const { topic, format, minutes, presetId, tone } = req.body || {};
    const result = await generateScript(
      { topic, format, minutes, presetId, tone },
      config.gemini.apiKey,
      logger.child ? logger.child({ route: 'scripts' }) : logger,
      req.app && req.app.locals && req.app.locals.scriptDeps,
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
