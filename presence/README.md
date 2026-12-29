# IRONBLOOD online count, shared leaderboard and Discord sign-in

Tiny backend for the main-menu player count, the shared online leaderboard and
optional Discord sign-in. The game is static (GitHub Pages), so it cannot count
open pages, share runs between devices or keep the Discord client secret by
itself. This Cloudflare Worker stores one presence row per connected game page
and finished runs in D1 (GET returns the top 500), and runs Discord OAuth2
source-side.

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
  malformed rows are reset by a second guarded statement.
- `GET /auth/discord/start?origin=<game origin>&nonce=<client nonce>` starts
  Discord sign-in. It requires Worker secrets `DISCORD_CLIENT_ID` and
  `DISCORD_CLIENT_SECRET` (missing or invalid client id = 503
  `discord_disabled`), an allowed game origin and a 16–64 char nonce. It
  creates a one-time D1 state row with a PKCE verifier and redirects to
  Discord's authorize URL with `response_type=code`, `scope=identify` only,
  `state`, and `code_challenge` (`S256`). The redirect URI is always
  `https://<worker-host>/auth/discord/callback`.
- `GET /auth/discord/callback?code=...&state=...` consumes the one-time state
  (600 s TTL), exchanges the code at Discord's token endpoint with the PKCE
  verifier and client secret, reads `GET /users/@me` with the access token,
  stores a one-time login code (120 s TTL) keyed to the numeric Discord id and
  username, and returns a tiny HTML page that posts `{ type:
  "ironblood-discord-auth", ok: true, code, nonce }` to the allowed game origin
  via `window.opener.postMessage` and closes the popup. Tokens never reach the
  browser. A Discord cancel (`error=access_denied`) returns `ok: false, error:
  "cancelled"`; other failures return `ok: false, error: "failed"`. Invalid,
  expired or replayed state returns 400 with no postMessage.
- `POST /auth/discord/session` with a `text/plain` JSON `{ "code": "..." }`
  from an allowed Origin consumes the one-time login code and returns
  `{ "ok": true, "user": { "id": "<numeric>", "username": "..." } }`; replay
  or expiry gives 400 `invalid_code`. No bot token, bot user or extra scopes
  are used.
- `POST` requests must carry an allowed game `Origin`: the GitHub Pages game,
  the Freebuff Sites preview (`*.freebuff.site`) or localhost. Other origins
  and requests with no Origin get HTTP 403. `GET /leaderboard`, `/presence`
  count and auth starts/callbacks are public; `/auth/discord/session` checks
  Origin.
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
- `schema.sql` matches the six tables (`presence`, `runs`, `leaderboard_ips`,
  `leaderboard_names`, `discord_oauth_states`, `discord_login_codes`) and two
  indexes the worker creates on its first request.

Published from `presence/` with Freebuff Sites (preview environment, D1 binding
`PRESENCE_DB`). The client endpoints are the `ENDPOINT` constants in
`js/presence.js` and `js/leaderboard.js`; the Discord client base is
`WORKER_BASE` in `js/discord.js` and the app client id is `CLIENT_ID` there.

## Discord app setup (client-side switch)

Paste this exact redirect URL into the Discord application's OAuth2 Redirects
section:

```
https://ironblood-presence-qga9kt-preview.freebuff.site/auth/discord/callback
```

Then set these values:

| Where | Name | Value |
|---|---|---|
| Worker secret | `DISCORD_CLIENT_ID` | Discord application Client ID (numeric) |
| Worker secret | `DISCORD_CLIENT_SECRET` | Discord application Client Secret |
| Game config | `CLIENT_ID` in `js/discord.js` | the same numeric Client ID |

The button stays hidden and free name entry is unchanged while `CLIENT_ID` is
empty. Never put `DISCORD_CLIENT_SECRET` in `js/discord.js`, a commit or chat.

**Publish status (round 11):** the live service still runs the earlier Worker
source. The atomic quota fix, the guarded cleanup route and the new Discord
OAuth routes in this folder are tested but were **not** published, as
instructed. To make them live, the existing Freebuff Sites project for
`presence/` (site id `b5db6ba3-9c9f-4993-959d-98a89a08cfba`) must receive:

| Item | Exact value to send |
|---|---|
| Worker module | `presence/worker.js`, 33,847 bytes, SHA-256 `5918107d9ac53d0d1916576a777c065d7c551dfcb69447452dd7a6aecf5b951e` |
| Manifest | `presence/manifest.json`, 153 bytes, SHA-256 `fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`; entrypoint `worker.js`, compatibility date `2026-12-01`, ESM module |
| D1 binding | `PRESENCE_DB` (unchanged) |
| Environment variable | `LEADERBOARD_ADMIN_TOKEN` = a long random admin secret (required for cleanup; absent = 503 `cleanup_disabled`) |
| Secrets | `DISCORD_CLIENT_ID` = Discord application Client ID; `DISCORD_CLIENT_SECRET` = Discord application Client Secret |
| Schema | `presence/schema.sql`, 1,408 bytes, SHA-256 `f5f0c3122b3d4b538b98492375361ca4f44fa74a3bba0013a5b5f29567bdf4fe` (six tables and two indexes) |
| Client | set `CLIENT_ID` in `js/discord.js` to switch the Discord button on; leave empty to hide it |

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
Never paste a token or secret into a file, commit or chat.
