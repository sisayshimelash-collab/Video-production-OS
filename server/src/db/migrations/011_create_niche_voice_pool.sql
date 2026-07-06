-- Migration: Create niche voice pool for role-based multi-voice system
-- Description: Allows niches to have multiple voices assigned to different roles

CREATE TABLE IF NOT EXISTS niche_voice_pool (
  id INT AUTO_INCREMENT PRIMARY KEY,
  niche_id INT NOT NULL,
  
  -- Voice identification
  voice_provider ENUM('edge-tts', 'fish-audio') NOT NULL,
  voice_identifier VARCHAR(255) NOT NULL COMMENT 'Edge-TTS voice name OR Fish Audio voice ID',
  voice_display_name VARCHAR(255) NOT NULL COMMENT 'Friendly name for UI (e.g., "Morgan - Narrator")',
  
  -- Role-based assignment
  voice_role ENUM('narrator', 'expert', 'host', 'character', 'questioner', 'default') DEFAULT 'default',
  role_priority INT DEFAULT 1 COMMENT 'If multiple voices have same role, use highest priority',
  
  -- Optional metadata for future enhancements
  voice_characteristics JSON COMMENT '{"tone": "calm", "energy": "medium", "gender": "male"}',
  
  -- Configuration
  display_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  FOREIGN KEY (niche_id) REFERENCES niches(id) ON DELETE CASCADE,
  INDEX idx_niche_role (niche_id, voice_role),
  INDEX idx_active (is_active),
  INDEX idx_display_order (display_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add scene-level voice tracking to jobs table
-- This will be stored in the job state for each scene
-- No table changes needed - we'll use the existing job JSON structure

-- Create a view for easy voice pool querying
CREATE OR REPLACE VIEW v_niche_voices AS
SELECT 
  nvp.id,
  nvp.niche_id,
  n.name as niche_name,
  nvp.voice_provider,
  nvp.voice_identifier,
  nvp.voice_display_name,
  nvp.voice_role,
  nvp.role_priority,
  nvp.voice_characteristics,
  nvp.is_active
FROM niche_voice_pool nvp
JOIN niches n ON nvp.niche_id = n.id
WHERE nvp.is_active = TRUE
ORDER BY nvp.niche_id, nvp.voice_role, nvp.role_priority DESC, nvp.display_order;
