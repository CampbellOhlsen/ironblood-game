# IRONBLOOD online count and shared leaderboard

Tiny backend for the main-menu player count and the shared online leaderboard.
The game is static (GitHub Pages), so it cannot count open pages or share runs
between devices by itself. This Cloudflare Worker stores one presence row per
connected game page and finished runs in D1 (GET returns the top 500), and
returns how many presence rows had a heartbeat in the last 20 seconds.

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
- `POST /leaderboard/cleanup` deletes only the listed run ids. It requires
  `Authorization: Bearer <LEADERBOARD_ADMIN_TOKEN>` (the Worker secret
  `LEADERBOARD_ADMIN_TOKEN`), a JSON body `{ "ids": [...] }` with 1–500
  unique ids matching `^[A-Za-z0-9-]{4,48}$`, and a body of at most 8192
  UTF-8 bytes. It returns `{ "ok": true, "deleted": N, "count": REMAINING }`;
  missing token gives 503 `cleanup_disabled`, a wrong token 403 `forbidden`,
  a bad body 400 `bad_request`, an oversize body 413 `too_large`, and other
  methods 405 `method_not_allowed`. Re-running the same list is idempotent
  with `deleted: 0`. It deletes in chunks of 100 and never reads or returns
  other runs. The CORS allow header includes `authorization`.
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
- Requests use `text/plain` JSON so the browser sends no CORS preflight;
  the admin cleanup route adds an Authorization header (and allows it in CORS).
- The presence client sends a heartbeat every 5 s while the menu is visible and
  every 15 s during a run or in a hidden tab. Rows older than 20 s are ignored
  and deleted at most every 30 s. Closing a tab removes its session at once.
- The menu shows `0 playing now` when the service returns zero, and
  `player count unavailable` when the service cannot be reached.
- The shared leaderboard client (`js/leaderboard.js`) fetches on boot and when
  the leaderboard opens, posts each finished solo/host run, and merges shared
  runs with local runs by id. If the service is unreachable the board keeps
  showing this device's runs and the status line says so. Known audit/soak
  ids (`probe-` prefix and the recorded test ids) are filtered out of shared
  replies on the client. Audits and soak checks can opt into a local board
  with `?board=local`, `window.IRONBLOOD_LOCAL_BOARD = true`,
  `window.IRONBLOOD_BOARD_MODE = 'local'` or
  `localStorage.ironblood.boardMode = 'local'`: the status line reads
  `LOCAL BOARD · AUDIT MODE — NOT SHARED`, runs stay on the device and no
  shared GET or POST is made.
- `schema.sql` matches the four tables (`presence`, `runs`, `leaderboard_ips`,
  `leaderboard_names`) and two indexes the worker creates on its first
  request.

Published from `presence/` with Freebuff Sites (preview environment, D1 binding
`PRESENCE_DB`). The client endpoints are the `ENDPOINT` constants in
`js/presence.js` and `js/leaderboard.js`.

**Publish status (round 8):** the live service still runs the earlier Worker
source. The atomic quota fix and the new guarded cleanup route in this folder
are tested but were not published, as instructed. To make them live, the
existing Freebuff Sites project for `presence/` (site id
`b5db6ba3-9c9f-4993-959d-98a89a08cfba`) must receive:

| Item | Exact value to send |
|---|---|
| Worker module | `presence/worker.js`, 20,406 bytes, SHA-256 `41102abb9bc4fdc84cc52b652093f8dd41b83d00bd4f263572200659bec4f9fa` |
| Manifest | `presence/manifest.json`, 153 bytes, SHA-256 `fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`; entrypoint `worker.js`, compatibility date `2026-12-01`, ESM module |
| D1 binding | `PRESENCE_DB` (unchanged) |
| Environment variable | `LEADERBOARD_ADMIN_TOKEN` = a long random admin secret (required for cleanup; absent = 503 `cleanup_disabled`) |
| Schema | `presence/schema.sql`, 987 bytes, SHA-256 `6a57f4d0372bfb5624f7c8065eea0e6afa9b2d84d79fd8866bc5aaf6c8c9b46f` (unchanged; four tables and two indexes) |
| Client | no change; `js/presence.js` and `js/leaderboard.js` endpoints unchanged |

After the publish and after setting `LEADERBOARD_ADMIN_TOKEN`, remove the 30
known audit/soak rows with the exact payload in `presence/cleanup-round8.json`:

```sh
curl -sS -X POST https://ironblood-presence-qga9kt-preview.freebuff.site/leaderboard/cleanup \
  -H "Authorization: Bearer $LEADERBOARD_ADMIN_TOKEN" \
  -H "Origin: https://campbellohlsen.github.io" \
  -H "Content-Type: text/plain" \
  --data-binary @presence/cleanup-round8.json
```

Expected reply: `{"ok":true,"deleted":30,"count":0}` when no other runs exist.
Never paste the token into a file, commit or chat.
