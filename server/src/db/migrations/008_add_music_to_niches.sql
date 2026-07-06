-- Migration: Add music configuration to niches table
-- Description: Allow per-niche default background music with volume/fade settings

ALTER TABLE niches 
  ADD COLUMN default_music_id INT NULL COMMENT 'FK to music_library - default background music for this niche',
  ADD COLUMN music_volume DECIMAL(3,2) DEFAULT 0.20 COMMENT 'Music volume (0.00-1.00, typically 0.15-0.30)',
  ADD COLUMN music_fade_in_seconds DECIMAL(4,2) DEFAULT 2.00 COMMENT 'Music fade-in duration in seconds',
  ADD COLUMN music_fade_out_seconds DECIMAL(4,2) DEFAULT 3.00 COMMENT 'Music fade-out duration in seconds',
  ADD CONSTRAINT fk_niches_music 
    FOREIGN KEY (default_music_id) 
    REFERENCES music_library(id) 
    ON DELETE SET NULL;

CREATE INDEX idx_niches_music ON niches(default_music_id);
