-- Migration: Create custom_voices table
-- Description: Stores user-defined Fish Audio voice IDs and names

CREATE TABLE IF NOT EXISTS custom_voices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL COMMENT 'Display name for the voice (e.g., "Morgan Freeman Clone")',
  voice_id VARCHAR(100) NOT NULL UNIQUE COMMENT 'Fish Audio voice/reference ID',
  provider VARCHAR(50) DEFAULT 'fish-audio' COMMENT 'TTS provider (fish-audio or edge-tts)',
  description TEXT COMMENT 'Optional notes about the voice',
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_provider (provider),
  INDEX idx_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

