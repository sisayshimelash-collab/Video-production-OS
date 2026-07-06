-- Migration: Create scene music mapping for narrative-driven selection
-- Description: Maps narrative phases and emotional intensity to recommended music

CREATE TABLE IF NOT EXISTS scene_music_mapping (
  id INT AUTO_INCREMENT PRIMARY KEY,
  narrative_phase VARCHAR(50) NOT NULL COMMENT 'introduction, rising_action, climax, falling_action, resolution',
  emotional_intensity VARCHAR(20) NOT NULL COMMENT 'low, medium, high, very_high',
  recommended_music_id INT NOT NULL,
  priority INT DEFAULT 1 COMMENT 'Higher priority = preferred choice when multiple matches',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (recommended_music_id) REFERENCES music_library(id) ON DELETE CASCADE,
  INDEX idx_narrative_phase (narrative_phase),
  INDEX idx_emotional_intensity (emotional_intensity),
  INDEX idx_priority (priority),
  UNIQUE KEY unique_phase_intensity (narrative_phase, emotional_intensity, recommended_music_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
