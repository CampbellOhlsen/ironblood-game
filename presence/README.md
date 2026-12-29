# IRONBLOOD online count and shared leaderboard

Tiny backend for the main-menu player count and the shared online leaderboard.
The game is static (GitHub Pages), so it cannot count open pages or share runs
between devices by itself. This Cloudflare Worker stores one presence row per
connected game page and up to 500 finished runs in D1, and returns how many
presence rows had a heartbeat in the last 20 seconds.

- `POST /presence` with `{ "id": "<8-64 safe chars>" }` records a heartbeat and
  returns `{ "count": N, "ttlMs": 20000 }`.
- `POST /presence` with `{ "id": "...", "leave": true }` removes that session.
- `GET /presence` returns the current count without adding a session.
- `GET /leaderboard` returns `{ "runs": [...], "limit": 500 }`, the newest
  shared runs ordered by score (highest first), time (newest first) and id.
- `POST /leaderboard` upserts one finished run (`id`, `name`, `cls`, `cycle`,
  `diff`, `score`, `bosses`, `party`, `at`) and returns
  `{ "ok": true, "run": {...}, "count": N }`. Bodies are capped at 4096
  UTF-8 bytes and fields are sanitised/clamped.
- Valid run posts are limited to 10 per client IP (`CF-Connecting-IP`, with
  `unknown` fallback) per 10-minute fixed window, and each cleaned player
  name has a 30-second cooldown keyed lowercase. Over-limit posts return HTTP
  429 with `{ "error": "rate_limited" }` or `{ "error": "name_cooldown" }`.
  Updating the same run id with the same cleaned name skips the name cooldown
  but still counts toward the IP window. Origin, byte-cap and run-shape checks
  run before the limit tables, and stale limit rows are cleaned at most every
  60 s per database. The IP quota is atomic: guarded single-statement
  `INSERT ... ON CONFLICT(ip) DO UPDATE ... WHERE` calls checked through
  `meta.changes` prevent parallel posts from bypassing the limit; expired or
  malformed rows are reset by a second guarded statement. Round 6 fixed and
  tested this source, but did not publish the Worker to production.
- `POST` requests must carry an allowed game `Origin`: the GitHub Pages game,
  the Freebuff Sites preview (`*.freebuff.site`) or localhost. Other origins
  and requests with no Origin get HTTP 403. `GET /leaderboard` is public.
- Requests use `text/plain` JSON so the browser sends no CORS preflight.
- The presence client sends a heartbeat every 5 s while the menu is visible and
  every 15 s during a run or in a hidden tab. Rows older than 20 s are ignored
  and deleted at most every 30 s. Closing a tab removes its session at once.
- The menu shows `0 playing now` when the service returns zero, and
  `player count unavailable` when the service cannot be reached.
- The shared leaderboard client (`js/leaderboard.js`) fetches on boot and when
  the leaderboard opens, posts each finished solo/host run, and merges shared
  runs with local runs by id. If the service is unreachable the board keeps
  showing this device's runs and the status line says so.
- `schema.sql` matches the four tables (`presence`, `runs`, `leaderboard_ips`,
  `leaderboard_names`) and two indexes the worker creates on its first
  request.

Published from `presence/` with Freebuff Sites (preview environment, D1 binding
`PRESENCE_DB`). The client endpoints are the `ENDPOINT` constants in
`js/presence.js` and `js/leaderboard.js`.

**Publish status (round 7):** the live service still runs the earlier Worker
source. The atomic quota fix in this folder is tested but was not published,
as instructed. To make it live, the existing Freebuff Sites project for
`presence/` (site id `b5db6ba3-9c9f-4993-959d-98a89a08cfba`) must receive the
exact `presence/worker.js` bytes (17,050 bytes, SHA-256
`f7581f07458d77a39fd1739d7424ed6c73e21730234af880145588f91129602f`) with
`presence/manifest.json` (153 bytes, SHA-256
`fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`;
entrypoint `worker.js`, compatibility date `2026-12-01`, ESM module), keeping
the D1 binding `PRESENCE_DB`. `presence/schema.sql` (SHA-256
`6a57f4d0372bfb5624f7c8065eea0e6afa9b2d84d79fd8866bc5aaf6c8c9b46f`) matches
the tables and indexes the Worker ensures on first request; no client files
change.
