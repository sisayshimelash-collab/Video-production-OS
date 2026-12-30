-- Migration: Create content_library table
-- Description: Stores video ideas and scripts per niche

CREATE TABLE IF NOT EXISTS content_library (
  id INT AUTO_INCREMENT PRIMARY KEY,
  niche_id INT NOT NULL COMMENT 'Link to niches table',
  title VARCHAR(200) NOT NULL COMMENT 'Video idea title',
  description TEXT COMMENT 'Short description of the video idea',
  script TEXT COMMENT 'Full script content (optional until written)',
  is_completed BOOLEAN DEFAULT FALSE COMMENT 'Checkbox: has this been produced?',
  is_active BOOLEAN DEFAULT TRUE COMMENT 'Soft delete flag',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL COMMENT 'When marked as completed',
  
  FOREIGN KEY (niche_id) REFERENCES niches(id) ON DELETE CASCADE,
  INDEX idx_niche_id (niche_id),
  INDEX idx_completed (is_completed),
  INDEX idx_active (is_active),
  INDEX idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

