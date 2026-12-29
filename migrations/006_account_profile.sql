ALTER TABLE users
  ADD COLUMN IF NOT EXISTS avatar TEXT,
  ADD COLUMN IF NOT EXISTS pending_email TEXT;

CREATE INDEX IF NOT EXISTS users_pending_email_idx
  ON users(lower(pending_email))
  WHERE pending_email IS NOT NULL;
