-- Phase 2: Enhanced Character Consistency Fields
-- Adds style keywords and negative prompts for better consistency

USE video_production;

-- Add character consistency fields to niches table
ALTER TABLE niches 
ADD COLUMN character_style VARCHAR(500) NULL 
  COMMENT 'Style keywords for character (e.g., "geometric minimalist, flat colors, vector art")'
  AFTER character_description;

ALTER TABLE niches 
ADD COLUMN character_negative_prompt TEXT NULL 
  COMMENT 'Things to avoid (e.g., "multiple characters, variations, different design, realistic, 3D")'
  AFTER character_style;

ALTER TABLE niches 
ADD COLUMN consistency_strength ENUM('low', 'medium', 'high', 'maximum') DEFAULT 'high'
  COMMENT 'How aggressively to enforce character consistency'
  AFTER character_negative_prompt;

-- Show updated schema
DESCRIBE niches;

-- Success message
SELECT '✅ Character consistency fields added successfully!' AS status;
