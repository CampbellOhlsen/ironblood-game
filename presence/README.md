# IRONBLOOD online player count

Tiny backend for the main-menu player count. The game is static (GitHub Pages),
so it cannot count open pages by itself. This Cloudflare Worker stores one row
per connected game page in D1 and returns how many rows had a heartbeat in the
last 20 seconds.

- `POST /presence` with `{ "id": "<8-64 safe chars>" }` records a heartbeat and
  returns `{ "count": N, "ttlMs": 20000 }`.
- `POST /presence` with `{ "id": "...", "leave": true }` removes that session.
- `GET /presence` returns the current count without adding a session.
- `POST` requests must carry an allowed game `Origin`: the GitHub Pages game,
  the Freebuff Sites preview (`*.freebuff.site`) or localhost. Other origins
  and requests with no Origin get HTTP 403.
- Heartbeats use `text/plain` JSON so the browser sends no CORS preflight.
- The client sends a heartbeat every 5 s while the menu is visible and every
  15 s during a run or in a hidden tab. Rows older than 20 s are ignored and
  deleted at most every 30 s. Closing a tab removes its session at once.
- The menu shows `0 playing now` when the service returns zero, and
  `player count unavailable` when the service cannot be reached.
- `schema.sql` matches the table and index the worker creates on its first
  request.

Published from `presence/` with Freebuff Sites (preview environment, D1 binding
`PRESENCE_DB`). The client endpoint is the `ENDPOINT` constant in
`js/presence.js`.
