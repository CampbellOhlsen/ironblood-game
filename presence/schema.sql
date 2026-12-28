-- IRONBLOOD online player count (D1).
-- The worker also creates this table on its first request.
CREATE TABLE IF NOT EXISTS presence (
  id TEXT PRIMARY KEY,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_presence_last_seen ON presence(last_seen);
