-- Add user_id foreign key to all tables for multi-user support
-- Run this migration to enable per-user data isolation

-- Add user_id to niches table
ALTER TABLE niches 
ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
ADD INDEX idx_user_id (user_id),
ADD CONSTRAINT fk_niches_user 
  FOREIGN KEY (user_id) REFERENCES users(id) 
  ON DELETE CASCADE;

-- Add user_id to prompts table
ALTER TABLE prompts 
ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
ADD INDEX idx_user_id (user_id),
ADD CONSTRAINT fk_prompts_user 
  FOREIGN KEY (user_id) REFERENCES users(id) 
  ON DELETE CASCADE;

-- Add user_id to custom_voices table
ALTER TABLE custom_voices 
ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
ADD INDEX idx_user_id (user_id),
ADD CONSTRAINT fk_custom_voices_user 
  FOREIGN KEY (user_id) REFERENCES users(id) 
  ON DELETE CASCADE;

-- Add user_id to music_library table
ALTER TABLE music_library 
ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
ADD INDEX idx_user_id (user_id),
ADD CONSTRAINT fk_music_library_user 
  FOREIGN KEY (user_id) REFERENCES users(id) 
  ON DELETE CASCADE;

-- Add user_id to content_library table
ALTER TABLE content_library 
ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
ADD INDEX idx_user_id (user_id),
ADD CONSTRAINT fk_content_library_user 
  FOREIGN KEY (user_id) REFERENCES users(id) 
  ON DELETE CASCADE;

-- Add user_id to pillars table
ALTER TABLE pillars 
ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
ADD INDEX idx_user_id (user_id),
ADD CONSTRAINT fk_pillars_user 
  FOREIGN KEY (user_id) REFERENCES users(id) 
  ON DELETE CASCADE;

-- Add user_id to voice_pool table
ALTER TABLE voice_pool 
ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
ADD INDEX idx_user_id (user_id),
ADD CONSTRAINT fk_voice_pool_user 
  FOREIGN KEY (user_id) REFERENCES users(id) 
  ON DELETE CASCADE;

-- Add user_id to music_pool table  
ALTER TABLE music_pool 
ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
ADD INDEX idx_user_id (user_id),
ADD CONSTRAINT fk_music_pool_user 
  FOREIGN KEY (user_id) REFERENCES users(id) 
  ON DELETE CASCADE;

-- Add user_id to videos table (if it exists)
ALTER TABLE videos 
ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
ADD INDEX idx_user_id (user_id),
ADD CONSTRAINT fk_videos_user 
  FOREIGN KEY (user_id) REFERENCES users(id) 
  ON DELETE CASCADE;

-- Update existing records to belong to user with id=1 (sisufr@gmail.com)
UPDATE niches SET user_id = 1 WHERE user_id IS NULL;
UPDATE prompts SET user_id = 1 WHERE user_id IS NULL;
UPDATE custom_voices SET user_id = 1 WHERE user_id IS NULL;
UPDATE music_library SET user_id = 1 WHERE user_id IS NULL;
UPDATE content_library SET user_id = 1 WHERE user_id IS NULL;
UPDATE pillars SET user_id = 1 WHERE user_id IS NULL;
UPDATE voice_pool SET user_id = 1 WHERE user_id IS NULL;
UPDATE music_pool SET user_id = 1 WHERE user_id IS NULL;
UPDATE videos SET user_id = 1 WHERE user_id IS NULL;

-- Make user_id NOT NULL after migrating existing data
ALTER TABLE niches MODIFY user_id INT UNSIGNED NOT NULL;
ALTER TABLE prompts MODIFY user_id INT UNSIGNED NOT NULL;
ALTER TABLE custom_voices MODIFY user_id INT UNSIGNED NOT NULL;
ALTER TABLE music_library MODIFY user_id INT UNSIGNED NOT NULL;
ALTER TABLE content_library MODIFY user_id INT UNSIGNED NOT NULL;
ALTER TABLE pillars MODIFY user_id INT UNSIGNED NOT NULL;
ALTER TABLE voice_pool MODIFY user_id INT UNSIGNED NOT NULL;
ALTER TABLE music_pool MODIFY user_id INT UNSIGNED NOT NULL;
ALTER TABLE videos MODIFY user_id INT UNSIGNED NOT NULL;

-- Migration complete
-- All existing data now belongs to user_id=1 (sisufr@gmail.com)
-- New users will have their own isolated data
