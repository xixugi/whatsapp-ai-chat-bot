ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS default_reply_mode TEXT NOT NULL DEFAULT 'auto'
    CHECK (default_reply_mode IN ('auto', 'manual', 'approval'));

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS reply_mode TEXT NOT NULL DEFAULT 'inherit'
    CHECK (reply_mode IN ('inherit', 'auto', 'manual', 'approval')),
  ADD COLUMN IF NOT EXISTS custom_persona TEXT,
  ADD COLUMN IF NOT EXISTS knowledge_document_ids UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS reply_interval_seconds INTEGER NOT NULL DEFAULT 0
    CHECK (reply_interval_seconds BETWEEN 0 AND 86400),
  ADD COLUMN IF NOT EXISTS last_ai_decision TEXT,
  ADD COLUMN IF NOT EXISTS last_ai_decision_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_ai_decision_detail JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS ai_reply_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  incoming_message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  model TEXT NOT NULL,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ai_reply_drafts_pending_idx
  ON ai_reply_drafts(user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS escalations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'handled', 'ignored')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS escalations_open_idx
  ON escalations(user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, endpoint)
);
