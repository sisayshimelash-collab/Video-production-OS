-- Migration: Create niches table
-- Description: Stores channel/niche definitions (Sleep Stories, Sports, Tech, etc.)

CREATE TABLE IF NOT EXISTS niches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  icon VARCHAR(50) DEFAULT '📁',
  voice_provider VARCHAR(50) DEFAULT 'edge-tts' COMMENT 'edge-tts or fish-audio',
  voice_name VARCHAR(100) COMMENT 'Edge TTS voice name (e.g., en-US-AndrewNeural)',
  voice_reference_id VARCHAR(100) COMMENT 'Fish Audio reference ID (e.g., 3cd5d89dd17a4709903c79ee8f6334ec)',
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_name (name),
  INDEX idx_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
