-- Migration: Create pillars table
-- Description: Add content pillars/categories within niches for better organization

CREATE TABLE IF NOT EXISTS content_pillars (
  id INT AUTO_INCREMENT PRIMARY KEY,
  niche_id INT NOT NULL COMMENT 'Link to niches table',
  name VARCHAR(200) NOT NULL COMMENT 'Pillar name (e.g., Mental Models, Decision Frameworks)',
  description TEXT COMMENT 'What this pillar covers',
  sort_order INT DEFAULT 0 COMMENT 'Display order within niche',
  is_active BOOLEAN DEFAULT TRUE COMMENT 'Soft delete flag',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  FOREIGN KEY (niche_id) REFERENCES niches(id) ON DELETE CASCADE,
  INDEX idx_niche_id (niche_id),
  INDEX idx_active (is_active),
  INDEX idx_sort_order (sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add pillar_id to content_library (nullable for backward compatibility)
ALTER TABLE content_library 
ADD COLUMN pillar_id INT NULL COMMENT 'Optional: link to content_pillars' AFTER niche_id,
ADD FOREIGN KEY (pillar_id) REFERENCES content_pillars(id) ON DELETE SET NULL,
ADD INDEX idx_pillar_id (pillar_id);

-- Seed example pillars for Decision Principles niche (assuming niche_id = 1)
INSERT IGNORE INTO content_pillars (niche_id, name, description, sort_order) VALUES
(1, 'Mental Models', 'Core mental frameworks for better decision-making', 1),
(1, 'Decision Frameworks', 'Structured approaches to making choices', 2),
(1, 'Corporate Lessons', 'Real-world business decisions and their outcomes', 3),
(1, 'Psychology of Decisions', 'Understanding cognitive biases and mental traps', 4),
(1, 'Strategic Thinking', 'Long-term planning and systems thinking', 5);

-- Example: Update existing content to assign to pillars (optional)
-- UPDATE content_library SET pillar_id = 3 WHERE title LIKE '%Kodak%';
