# IRONBLOOD online player count

Tiny backend for the main-menu player count. The game is static (GitHub Pages),
so it cannot count open pages by itself. This Cloudflare Worker stores one row
per connected game page in D1 and returns how many rows had a heartbeat in the
last 15 seconds.

- `POST /presence` with `{ "id": "<8-64 safe chars>" }` records a heartbeat and
  returns `{ "count": N, "ttlMs": 15000 }`.
- `POST /presence` with `{ "id": "...", "leave": true }` removes that session.
- `GET /presence` returns the current count without adding a session.
- Heartbeats use `text/plain` JSON so the browser sends no CORS preflight.
- Rows older than 15 seconds are deleted on every request, so a closed tab,
  crash or dropped connection stops counting. The menu shows
  `player count unavailable` when the service cannot be reached.
- `schema.sql` matches the table the worker creates on its first request.

Published from `presence/` with Freebuff Sites (preview environment, D1 binding
`PRESENCE_DB`). The client endpoint is the `ENDPOINT` constant in
`js/presence.js`.
