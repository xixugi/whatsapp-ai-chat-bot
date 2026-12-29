ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS message_retention_days INTEGER NOT NULL DEFAULT 30
    CHECK (message_retention_days IN (7, 30, 90, 365));

CREATE INDEX IF NOT EXISTS messages_created_at_idx ON messages(created_at);
