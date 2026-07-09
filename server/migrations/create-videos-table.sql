-- Migration: Create videos table for persistent video storage
-- Description: Store video metadata with user ownership for multi-user support

CREATE TABLE IF NOT EXISTS videos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_id VARCHAR(255) NOT NULL UNIQUE COMMENT 'Job ID from job manager',
  user_id INT NOT NULL COMMENT 'Owner of this video',
  title VARCHAR(500) NOT NULL COMMENT 'Video title',
  script TEXT COMMENT 'Video script/content',
  video_mode VARCHAR(50) DEFAULT 'documentary' COMMENT 'Video generation mode',
  voice_model VARCHAR(255) COMMENT 'Voice model used (Edge TTS name or Fish Audio ID)',
  file_size BIGINT UNSIGNED DEFAULT 0 COMMENT 'Video file size in bytes',
  duration_seconds DECIMAL(10,2) DEFAULT 0 COMMENT 'Video duration in seconds',
  niche_id INT NULL COMMENT 'Associated niche (if any)',
  niche_name VARCHAR(200) NULL COMMENT 'Niche name for quick access',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (niche_id) REFERENCES niches(id) ON DELETE SET NULL,
  
  INDEX idx_user_id (user_id),
  INDEX idx_job_id (job_id),
  INDEX idx_niche_id (niche_id),
  INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add some helpful comments
ALTER TABLE videos COMMENT = 'Stores metadata for generated videos with multi-user support';
