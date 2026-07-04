-- Migration: Create prompt_usage_log table
-- Description: Tracks which prompts were used for which jobs (analytics)

CREATE TABLE IF NOT EXISTS prompt_usage_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_id VARCHAR(50) NOT NULL,
  niche_id INT NOT NULL,
  prompt_id INT NOT NULL,
  script_preview TEXT,
  keywords_sample JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (niche_id) REFERENCES niches(id) ON DELETE CASCADE,
  FOREIGN KEY (prompt_id) REFERENCES niche_prompts(id) ON DELETE CASCADE,
  INDEX idx_job (job_id),
  INDEX idx_niche (niche_id),
  INDEX idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
