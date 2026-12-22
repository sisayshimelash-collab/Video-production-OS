-- Migration: per-user data isolation for tables that hold user-created data.
-- Tables are empty on a fresh database, so user_id can be NOT NULL straight away.

ALTER TABLE niches
  ADD COLUMN user_id INT NOT NULL AFTER id,
  ADD CONSTRAINT fk_niches_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  DROP INDEX name,
  ADD UNIQUE KEY uq_niches_user_name (user_id, name);

ALTER TABLE custom_voices
  ADD COLUMN user_id INT NOT NULL AFTER id,
  ADD CONSTRAINT fk_custom_voices_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  DROP INDEX voice_id,
  ADD UNIQUE KEY uq_custom_voices_user_voice (user_id, voice_id);

ALTER TABLE music_library
  ADD COLUMN user_id INT NOT NULL AFTER id,
  ADD CONSTRAINT fk_music_library_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  ADD INDEX idx_music_user (user_id);

ALTER TABLE content_library
  ADD COLUMN user_id INT NOT NULL AFTER id,
  ADD CONSTRAINT fk_content_library_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  ADD INDEX idx_content_user (user_id);
