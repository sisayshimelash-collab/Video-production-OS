-- Migration: Add custom music override to content library
-- Description: Allow per-content custom background music

ALTER TABLE content_library
  ADD COLUMN custom_music_id INT NULL COMMENT 'FK to music_library - override niche default music',
  ADD CONSTRAINT fk_content_music
    FOREIGN KEY (custom_music_id)
    REFERENCES music_library(id)
    ON DELETE SET NULL;

CREATE INDEX idx_content_music ON content_library(custom_music_id);
