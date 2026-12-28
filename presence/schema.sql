-- IRONBLOOD online player count (D1).
-- The worker also creates this table on its first request.
CREATE TABLE IF NOT EXISTS presence (
  id TEXT PRIMARY KEY,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_presence_last_seen ON presence(last_seen);

-- Shared online leaderboard runs from every player.
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cls TEXT NOT NULL,
  cycle INTEGER NOT NULL,
  diff TEXT NOT NULL,
  score INTEGER NOT NULL,
  bosses INTEGER NOT NULL,
  party TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_board ON runs(score DESC, at DESC, id ASC);
