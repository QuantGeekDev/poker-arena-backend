-- Debug session status enum
DO $$ BEGIN
  CREATE TYPE debug_session_status AS ENUM ('active', 'waiting_response', 'completed', 'expired');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Debug sessions table for experimental game client
CREATE TABLE IF NOT EXISTS debug_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_id UUID NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  original_webhook_url VARCHAR(500) NOT NULL,
  status debug_session_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMP NOT NULL
);

-- Debug pending requests table
CREATE TABLE IF NOT EXISTS debug_pending_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES debug_sessions(id) ON DELETE CASCADE,
  event_type webhook_event_type NOT NULL,
  request_payload TEXT NOT NULL,
  signature VARCHAR(128) NOT NULL,
  "timestamp" VARCHAR(50) NOT NULL,
  response_payload TEXT,
  responded_at TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS debug_sessions_bot_id_idx ON debug_sessions(bot_id);
CREATE INDEX IF NOT EXISTS debug_sessions_status_idx ON debug_sessions(status);
CREATE INDEX IF NOT EXISTS debug_pending_requests_session_id_idx ON debug_pending_requests(session_id);
CREATE INDEX IF NOT EXISTS debug_pending_requests_expires_at_idx ON debug_pending_requests(expires_at);

