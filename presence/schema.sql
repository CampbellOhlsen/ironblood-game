-- IRONBLOOD online player count and shared leaderboard (D1).
-- The worker also creates these tables on its first request.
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
  at INTEGER NOT NULL,
  discord_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_runs_board ON runs(score DESC, at DESC, id ASC);

-- Cheap leaderboard spam protection: per-IP fixed window and per-name cooldown.
CREATE TABLE IF NOT EXISTS leaderboard_ips (
  ip TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS leaderboard_names (
  name TEXT PRIMARY KEY,
  last_at INTEGER NOT NULL
);

-- Short-lived Discord OAuth2 state + PKCE records and one-time login codes.
CREATE TABLE IF NOT EXISTS discord_oauth_states (
  state TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  origin TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS discord_login_codes (
  code TEXT PRIMARY KEY,
  discord_id TEXT NOT NULL,
  username TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  origin TEXT NOT NULL DEFAULT ''
);
