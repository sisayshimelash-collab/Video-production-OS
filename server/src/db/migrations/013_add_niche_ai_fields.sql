-- Migration: AI image generation / character consistency columns used by niche.model.js

ALTER TABLE niches
  ADD COLUMN visual_mode VARCHAR(30) NOT NULL DEFAULT 'stock' COMMENT 'stock | ai_generated | hybrid',
  ADD COLUMN character_description TEXT NULL COMMENT 'Recurring character description for AI image generation',
  ADD COLUMN character_model VARCHAR(50) NOT NULL DEFAULT 'flux',
  ADD COLUMN character_seed BIGINT NULL,
  ADD COLUMN character_style VARCHAR(500) NULL COMMENT 'Style keywords, e.g. "geometric minimalist, flat colors"',
  ADD COLUMN character_negative_prompt TEXT NULL COMMENT 'Things to avoid in generated images',
  ADD COLUMN consistency_strength ENUM('low', 'medium', 'high', 'maximum') NOT NULL DEFAULT 'high';
