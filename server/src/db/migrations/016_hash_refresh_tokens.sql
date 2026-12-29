-- Refresh tokens are now stored as a SHA-256 digest instead of the raw JWT.
-- Existing rows hold raw tokens that would never match a digest; remove them so no plaintext token stays in the
-- database. Signed-in users are asked to log in once more.
DELETE FROM user_sessions;
