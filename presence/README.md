# IRONBLOOD online count, shared leaderboard and Discord sign-in

Tiny backend for the main-menu player count, the shared online leaderboard and
Discord sign-in. The game is static (GitHub Pages), so it cannot count open
pages, share runs between devices or keep the Discord client secret by itself.
This Cloudflare Worker stores one presence row per connected game page and
finished runs in D1 (GET returns the top 500), and runs Discord OAuth2
source-side.

The service is live in **production** on Freebuff Sites:
`https://ironblood-presence-qga9kt.freebuff.site` (site id
`b5db6ba3-9c9f-4993-959d-98a89a08cfba`, D1 binding `PRESENCE_DB`). The client
endpoints are the `ENDPOINT` constants in `js/presence.js` and
`js/leaderboard.js`; the Discord client base is `WORKER_BASE` in `js/discord.js`
and the active Client ID is `CLIENT_ID` there.

- `POST /presence` with `{ "id": "<8-64 safe chars>" }` records a heartbeat and
  returns `{ "count": N, "ttlMs": 20000 }`.
- `POST /presence` with `{ "id": "...", "leave": true }` removes that session.
- `GET /presence` returns the current count without adding a session.
- `GET /leaderboard` returns `{ "runs": [...], "limit": 500 }`, the newest
  shared runs ordered by score (highest first), time (newest first) and id.
  Reading the board is public and never needs a sign-in. Only stored runs with
  a non-empty `discord_id` are returned; unsigned rows are hidden.
- `POST /leaderboard` upserts one finished run (`id`, `name`, `cls`, `cycle`,
  `diff`, `score`, `bosses`, `party`, `at`) and returns
  `{ "ok": true, "run": {...}, "count": N }`. It requires a valid Discord
  session token from `/auth/discord/session` as
  `Authorization: Bearer <token>`. A post without a verified token returns
  HTTP 401 `{ "error": "discord_sign_in_required", "message": "Sign in with
  Discord to post a score." }` before the body or limit tables are read. The
  Worker stores the verified numeric Discord id in `runs.discord_id`; it is
  never returned by the board. Stored rows with no Discord id or a blank one
  are hidden by both the SQL query and the `rowHasDiscordLink` check, and are
  deleted during schema setup, so old or manually inserted unsigned rows can
  never show. Rows with a real Discord id are kept. Bodies are capped at 4096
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
  other runs. The CORS allow header includes `authorization`. Schema setup
  also purges every unsigned row (`DELETE FROM runs WHERE discord_id IS NULL
  OR TRIM(discord_id) = ''`) once per database and isolate, while the read
  filter keeps hiding any unsigned row inserted while an isolate is warm.
- Valid run posts are limited to 10 per client IP (`CF-Connecting-IP`, with
  `unknown` fallback) per 10-minute fixed window, and each cleaned player
  name has a 30-second cooldown keyed lowercase. Over-limit posts return HTTP
  429 with `{ "error": "rate_limited" }` or `{ "error": "name_cooldown" }`.
  Updating the same run id with the same cleaned name skips the name cooldown
  but still counts toward the IP window. Origin, token, byte-cap and shape
  checks run before the limit tables, and stale limit rows are cleaned at
  most every 60 s per database. The IP quota is atomic: guarded
  single-statement `INSERT ... ON CONFLICT(ip) DO UPDATE ... WHERE` calls
  checked through `meta.changes` prevent parallel posts from bypassing the
  limit; expired or malformed rows are reset by a second guarded statement.
- `GET /auth/discord/start?origin=<game origin>&nonce=<client nonce>` starts
  Discord sign-in. It requires Worker secrets `DISCORD_CLIENT_ID` and
  `DISCORD_OAUTH2` (missing or invalid client id = 503 `discord_disabled`), an
  allowed game origin and an 8–64 char nonce. It creates a one-time D1 state
  row with a PKCE verifier and redirects to Discord's authorize URL with
  `response_type=code`, `scope=identify` only, `state`, and `code_challenge`
  (`S256`). The redirect URI is always
  `https://<worker-host>/auth/discord/callback`.
- `GET /auth/discord/callback?code=...&state=...` consumes the one-time state
  (600 s TTL), exchanges the code at Discord's token endpoint with the PKCE
  verifier and `DISCORD_OAUTH2`, reads `GET /users/@me` with the access token,
  stores a one-time login code (120 s TTL) keyed to the numeric Discord id and
  username, and returns a tiny HTML page that posts `{ type:
  "ironblood-discord-auth", ok: true, code, nonce }` to the allowed game origin
  via `window.opener.postMessage` and closes the popup. Discord access tokens
  never reach the browser. A Discord cancel (`error=access_denied`) returns
  `ok: false, error: "cancelled"`; other failures return `ok: false, error:
  "failed"`. Invalid, expired or replayed state returns 400 with no
  postMessage.
- `POST /auth/discord/session` with a `text/plain` JSON `{ "code": "..." }`
  from an allowed Origin consumes the one-time login code and returns
  `{ "ok": true, "user": { "id": "<numeric>", "username": "..." }, "token":
  "<signed session token>" }`; replay or expiry gives 400 `invalid_code`. The
  session token is HMAC-SHA-256 signed by the Worker with a key derived from
  `DISCORD_OAUTH2` and lasts 30 days; it is the bearer token for posting
  scores. No bot token, bot user or extra scopes are used.
- `POST` requests must carry an allowed game `Origin`: the GitHub Pages game,
  the Freebuff Sites preview (`*.freebuff.site`) or localhost. Other origins
  and requests with no Origin get HTTP 403. `GET /leaderboard`, `/presence`
  count and auth starts/callbacks are public; `/auth/discord/session` checks
  Origin, and `POST /leaderboard` checks the Discord session token.
- Requests use `text/plain` JSON for simple posts; the leaderboard POST adds
  `Authorization` (allowed in CORS with an `OPTIONS` preflight), and so does
  cleanup.
- The presence client sends a heartbeat every 5 s while the menu is visible and
  every 15 s during a run or in a hidden tab. Rows older than 20 s are ignored
  and deleted at most every 30 s. Closing a tab removes its session at once.
- The menu shows `0 playing now` when the service returns zero, and
  `player count unavailable` when the service cannot be reached.
- The shared leaderboard client (`js/leaderboard.js`) fetches on boot and when
  the leaderboard opens, sends the signed-in Discord session token on posts,
  and merges shared runs with local runs by id. Signed-out players keep their
  run on this device and see `SIGN IN WITH DISCORD TO POST A SCORE TO THE
  SHARED LEDGER.`; the board copy says `Sign in with Discord to post a score.`
  If the service is unreachable the board keeps showing this device's runs and
  the status line says so. Known audit/soak ids (`probe-` prefix and the
  recorded test ids) are filtered out of shared replies on the client. Audits
  and soak checks can opt into a local board with `?board=local`,
  `window.IRONBLOOD_LOCAL_BOARD = true`,
  `window.IRONBLOOD_BOARD_MODE = 'local'` or
  `localStorage.ironblood.boardMode = 'local'`: the status line reads
  `LOCAL BOARD · AUDIT MODE — NOT SHARED`, runs stay on the device and no
  shared GET or POST is made.
- `schema.sql` matches the six tables (`presence`, `runs` with `discord_id`,
  `leaderboard_ips`, `leaderboard_names`, `discord_oauth_states`,
  `discord_login_codes`) and two indexes the worker creates on its first
  request. An older `runs` table gains `discord_id` on first request through a
  guarded `ALTER TABLE`, then rows without a non-empty `discord_id` are
  deleted while signed rows stay.

## Discord app setup (active)

Paste this exact redirect URL into the Discord application's OAuth2 Redirects
section (validation rules may require it exactly):

```
https://ironblood-presence-qga9kt.freebuff.site/auth/discord/callback
```

| Where | Name | Value |
|---|---|---|
| Worker secret | `DISCORD_CLIENT_ID` | `1587314860222324758` |
| Worker secret | `DISCORD_OAUTH2` | Discord application Client Secret (saved in project secret settings, set on production; never in code, a file, a commit or chat) |
| Worker secret | `LEADERBOARD_ADMIN_TOKEN` | long random admin secret for cleanup |
| Game config | `CLIENT_ID` in `js/discord.js` | `1587314860222324758` |

**Production status (2026-12-29):** `presence/worker.js` (38,537 bytes,
SHA-256 `6439b7b1fdf7a574873f43ffbd1741dbb87976faaacc5e2767a5583fc98dec32`)
and `presence/manifest.json` (153 bytes, SHA-256
`fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`) are
deployed to the **production** environment and published. `presence/schema.sql`
is 1,447 bytes, SHA-256
`8f8f239f1dbeecdf6cd89856576dd290971069539002b0d3db5e3c1fb80c2d9d`.
The production D1 database `PRESENCE_DB` was seeded from the preview board,
then the known 30 audit/soak rows were removed with
`presence/cleanup-round8.json` (reply `{"ok":true,"deleted":30,"count":2}`).
The Worker was redeployed on 2026-12-29 with the read-side filter and
schema-setup purge; the two unsigned rows (`WE WE`, id `my85j6ig-czvpyq`;
`Sung Jin Woo`, id `my85fpz4-fjdwy8`) were deleted, and `GET /leaderboard`
returns `{"runs":[],"limit":500}`. No signed-in score has been posted yet.
The production Worker still verifies `DISCORD_CLIENT_ID` and `DISCORD_OAUTH2`
on `/auth/discord/start` (302 to Discord with this exact production redirect
URL) and refuses unverified leaderboard posts with 401
`discord_sign_in_required`. A local fake-D1 Worker test with a valid signed
session token posted and returned a signed run while hiding unsigned rows; a
real signed-in score and sign-out round-trip is still waiting on a Discord
login from Campbell.
