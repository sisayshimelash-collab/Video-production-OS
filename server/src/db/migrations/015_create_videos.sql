-- Migration: finished videos (library), owned by a user

CREATE TABLE IF NOT EXISTS videos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_id VARCHAR(255) NOT NULL UNIQUE COMMENT 'Job ID from the job manager',
  user_id INT NOT NULL COMMENT 'Owner of this video',
  title VARCHAR(500) NOT NULL,
  script TEXT,
  video_mode VARCHAR(50) DEFAULT 'documentary',
  voice_model VARCHAR(255) COMMENT 'Edge TTS name or Fish Audio reference ID',
  file_size BIGINT UNSIGNED DEFAULT 0 COMMENT 'Bytes',
  duration_seconds DECIMAL(10,2) DEFAULT 0,
  niche_id INT NULL,
  niche_name VARCHAR(200) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (niche_id) REFERENCES niches(id) ON DELETE SET NULL,
  INDEX idx_videos_user (user_id),
  INDEX idx_videos_niche (niche_id),
  INDEX idx_videos_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
