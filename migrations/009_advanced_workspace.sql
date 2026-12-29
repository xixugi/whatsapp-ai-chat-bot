ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_reason TEXT;

ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS safe_mode_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  ADD COLUMN IF NOT EXISTS schedule_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS schedule JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS daily_ai_requests_limit INTEGER NOT NULL DEFAULT 500
    CHECK (daily_ai_requests_limit BETWEEN 1 AND 100000),
  ADD COLUMN IF NOT EXISTS daily_ai_tokens_limit INTEGER NOT NULL DEFAULT 500000
    CHECK (daily_ai_tokens_limit BETWEEN 1000 AND 100000000);

ALTER TABLE login_sessions
  ADD COLUMN IF NOT EXISTS user_agent TEXT,
  ADD COLUMN IF NOT EXISTS ip_address TEXT,
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE ai_operations
  ADD COLUMN IF NOT EXISTS input_tokens INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS output_tokens INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS knowledge_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS knowledge_documents_user_idx
  ON knowledge_documents(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_created_idx
  ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  scope TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION is_takeover_scheduled(
  schedule_value JSONB,
  timezone_name TEXT,
  check_time TIMESTAMPTZ
) RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  local_time TIMESTAMP;
  day_number INTEGER;
  day_item JSONB;
  start_minutes INTEGER;
  end_minutes INTEGER;
  minute_number INTEGER;
BEGIN
  IF jsonb_typeof(schedule_value) <> 'array' OR jsonb_array_length(schedule_value) = 0 THEN
    RETURN false;
  END IF;
  local_time := check_time AT TIME ZONE timezone_name;
  day_number := EXTRACT(DOW FROM local_time)::int;
  minute_number := EXTRACT(HOUR FROM local_time)::int * 60 +
    EXTRACT(MINUTE FROM local_time)::int;
  FOR day_item IN SELECT value FROM jsonb_array_elements(schedule_value)
  LOOP
    IF COALESCE((day_item->>'day')::int, -1) = day_number THEN
      start_minutes := split_part(day_item->>'start', ':', 1)::int * 60 +
        split_part(day_item->>'start', ':', 2)::int;
      end_minutes := split_part(day_item->>'end', ':', 1)::int * 60 +
        split_part(day_item->>'end', ':', 2)::int;
      IF (end_minutes > start_minutes AND minute_number >= start_minutes AND minute_number < end_minutes)
         OR (end_minutes < start_minutes AND (minute_number >= start_minutes OR minute_number < end_minutes)) THEN
        RETURN true;
      END IF;
    END IF;
  END LOOP;
  RETURN false;
END;
$$;
