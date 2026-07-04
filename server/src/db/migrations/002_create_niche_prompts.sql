-- Migration: Create niche_prompts table
-- Description: Stores Gemini prompts for each niche (versioned, one-to-many)

CREATE TABLE IF NOT EXISTS niche_prompts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  niche_id INT NOT NULL,
  version VARCHAR(20) NOT NULL DEFAULT 'v1.0',
  prompt_text TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_by VARCHAR(100) DEFAULT 'system',
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (niche_id) REFERENCES niches(id) ON DELETE CASCADE,
  INDEX idx_niche_active (niche_id, is_active),
  UNIQUE KEY unique_niche_version (niche_id, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
