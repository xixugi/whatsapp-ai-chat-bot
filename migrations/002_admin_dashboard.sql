ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS audit_events_created_idx
  ON audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS messages_created_idx
  ON messages(created_at DESC);
