-- Migration: Create music library table
-- Description: Centralized music library with mood/energy categorization

CREATE TABLE IF NOT EXISTS music_library (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  file_path VARCHAR(500) NOT NULL UNIQUE,
  duration_seconds DECIMAL(10,2) NOT NULL,
  mood VARCHAR(50) DEFAULT 'neutral' COMMENT 'epic, calm, tense, inspiring, energetic, mysterious, uplifting, dark',
  energy_level VARCHAR(20) DEFAULT 'medium' COMMENT 'low, medium, high, very_high',
  tempo_bpm INT COMMENT 'Beats per minute (60-180 typical)',
  genre VARCHAR(50) DEFAULT 'cinematic' COMMENT 'cinematic, ambient, corporate, electronic, orchestral',
  is_loop_friendly BOOLEAN DEFAULT FALSE COMMENT 'TRUE if track can seamlessly loop',
  tags JSON COMMENT 'Array of descriptive tags: ["dramatic", "building", "heroic"]',
  license_type VARCHAR(50) DEFAULT 'royalty-free' COMMENT 'royalty-free, creative-commons, custom',
  attribution TEXT COMMENT 'Required attribution text if applicable',
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_mood (mood),
  INDEX idx_energy (energy_level),
  INDEX idx_genre (genre),
  INDEX idx_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
