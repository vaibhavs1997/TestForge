-- Run using the migration role before enabling shared rate limits.
CREATE TABLE IF NOT EXISTS testforge.rate_limits (
  key_hash text PRIMARY KEY,
  count integer NOT NULL CHECK (count > 0),
  reset_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_expiry ON testforge.rate_limits(reset_at);

CREATE TABLE IF NOT EXISTS testforge.worker_heartbeats (
  worker_id text PRIMARY KEY,
  active integer NOT NULL,
  succeeded bigint NOT NULL,
  failed bigint NOT NULL,
  seen_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS worker_heartbeats_seen ON testforge.worker_heartbeats(seen_at);
