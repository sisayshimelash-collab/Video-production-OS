-- Migration: Create niche music pool for mood-based multi-music system
-- Description: Allows niches to have multiple music tracks with intelligent selection based on emotional tone

CREATE TABLE IF NOT EXISTS niche_music_pool (
  id INT AUTO_INCREMENT PRIMARY KEY,
  niche_id INT NOT NULL,
  music_id INT NOT NULL,
  
  -- Selection priority and weighting
  selection_priority INT DEFAULT 1 COMMENT 'Higher priority = more likely to be selected when multiple tracks match',
  is_default BOOLEAN DEFAULT FALSE COMMENT 'Use this as fallback if no mood match',
  
  -- Optional mood/energy overrides for this niche context
  -- (NULL = use music_library values)
  mood_override VARCHAR(50) DEFAULT NULL COMMENT 'Override mood for this niche context',
  energy_override VARCHAR(20) DEFAULT NULL COMMENT 'Override energy level for this niche context',
  
  -- Usage tracking
  times_used INT DEFAULT 0 COMMENT 'Track how many times this music was selected',
  last_used_at TIMESTAMP NULL COMMENT 'Last time this music was used for this niche',
  
  -- Configuration
  volume_override DECIMAL(3,2) DEFAULT NULL COMMENT 'Override default volume (0.15-0.35)',
  fade_in_override DECIMAL(4,2) DEFAULT NULL COMMENT 'Override fade in seconds',
  fade_out_override DECIMAL(4,2) DEFAULT NULL COMMENT 'Override fade out seconds',
  
  display_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  FOREIGN KEY (niche_id) REFERENCES niches(id) ON DELETE CASCADE,
  FOREIGN KEY (music_id) REFERENCES music_library(id) ON DELETE CASCADE,
  UNIQUE KEY unique_niche_music (niche_id, music_id),
  INDEX idx_niche_active (niche_id, is_active),
  INDEX idx_priority (selection_priority),
  INDEX idx_default (is_default)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Create a view for easy music pool querying with music details
CREATE OR REPLACE VIEW v_niche_music_pool AS
SELECT 
  nmp.id as pool_id,
  nmp.niche_id,
  n.name as niche_name,
  nmp.music_id,
  ml.name as music_name,
  ml.file_path,
  ml.duration_seconds,
  COALESCE(nmp.mood_override, ml.mood) as effective_mood,
  COALESCE(nmp.energy_override, ml.energy_level) as effective_energy,
  ml.tempo_bpm,
  ml.genre,
  ml.is_loop_friendly,
  ml.tags,
  nmp.selection_priority,
  nmp.is_default,
  nmp.times_used,
  nmp.last_used_at,
  COALESCE(nmp.volume_override, 0.20) as effective_volume,
  COALESCE(nmp.fade_in_override, 2.00) as effective_fade_in,
  COALESCE(nmp.fade_out_override, 3.00) as effective_fade_out,
  nmp.is_active
FROM niche_music_pool nmp
JOIN niches n ON nmp.niche_id = n.id
JOIN music_library ml ON nmp.music_id = ml.id
WHERE nmp.is_active = TRUE AND ml.is_active = TRUE
ORDER BY nmp.niche_id, nmp.selection_priority DESC, nmp.display_order;
