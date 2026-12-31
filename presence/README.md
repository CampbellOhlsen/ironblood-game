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
  a bad body 400 `bad_body`, `bad_json` or `bad_ids`, an oversize body 413
  `too_large`, and other
  methods 405 `method_not_allowed`. Re-running the same list is idempotent
  with `deleted: 0`. It deletes in chunks of 100 and never reads or returns
  other runs. The CORS allow header includes `authorization`. Schema setup
  also purges every unsigned row (`DELETE FROM runs WHERE discord_id IS NULL
  OR TRIM(discord_id) = ''`) once per database and isolate, while the read
  filter keeps hiding any unsigned row inserted while an isolate is warm.
- Each run id belongs to the Discord user who first posted it. Another
  signed-in user posting the same id gets HTTP 403 `{ "error": "run_owned" }`,
  and the upsert SQL itself only updates where `runs.discord_id =
  excluded.discord_id`. The same-id-name exemption therefore applies only to
  your own run.
- Valid run posts are limited to 10 per client IP (`CF-Connecting-IP`, with
  `unknown` fallback) per 10-minute fixed window, and each cleaned player
  name has a 30-second cooldown keyed lowercase. Over-limit posts return HTTP
  429 with `{ "error": "rate_limited" }` or `{ "error": "name_cooldown" }`.
  The name slot is reserved atomically with a guarded single-statement
  `INSERT ... ON CONFLICT(name) DO UPDATE ... WHERE` checked through
  `meta.changes`, so parallel posts from different IPs cannot both claim the
  same name. Updating the same run id with the same cleaned name skips the
  name cooldown but still counts toward the IP window. Origin, token, byte-cap
  and shape checks run before the limit tables, and stale limit rows are
  cleaned at most every 60 s per database. The IP quota is atomic: guarded
  single-statement `INSERT ... ON CONFLICT(ip) DO UPDATE ... WHERE` calls
  checked through `meta.changes` prevent parallel posts from bypassing the
  limit; expired or malformed rows are reset by a second guarded statement.
- `GET /auth/discord/start?origin=<game origin>&nonce=<client nonce>` starts
  Discord sign-in. It requires Worker secrets `DISCORD_CLIENT_ID` and
  `DISCORD_OAUTH2` (missing or invalid client id = 503 `discord_disabled`), an
  allowed game origin and an 8–64 char nonce. OAuth start and session use a
  stricter origin list than presence/leaderboard: only
  `https://campbellohlsen.github.io` and localhost/127.0.0.1. It creates a
  one-time D1 state row with a PKCE verifier and redirects to Discord's
  authorize URL with `response_type=code`, `scope=identify` only, `state`, and
  `code_challenge` (`S256`). The redirect URI is always
  `https://<worker-host>/auth/discord/callback`.
- `GET /auth/discord/callback?code=...&state=...` consumes the one-time state
  (600 s TTL), exchanges the code at Discord's token endpoint with the PKCE
  verifier and `DISCORD_OAUTH2`, reads `GET /users/@me` with the access token,
  stores a one-time login code (120 s TTL) keyed to the numeric Discord id and
  username, bound to the state's issuing origin, and returns a tiny HTML page
  that posts `{ type:
  "ironblood-discord-auth", ok: true, code, nonce }` to the allowed game origin
  via `window.opener.postMessage` and closes the popup. Discord access tokens
  never reach the browser. A Discord cancel (`error=access_denied`) returns
  `ok: false, error: "cancelled"`; other failures return `ok: false, error:
  "failed"`. Invalid, expired or replayed state returns 400 with no
  postMessage.
- `POST /auth/discord/session` with a `text/plain` JSON `{ "code": "..." }`
  from an allowed Origin consumes the one-time login code and returns
  `{ "ok": true, "user": { "id": "<numeric>", "username": "..." }, "token":
  "<signed session token>" }`; replay, expiry or a different Origin gives 400
  `invalid_code` without burning a code issued to another origin. The
  session token is HMAC-SHA-256 signed by the Worker with a key derived from
  `DISCORD_OAUTH2` and lasts 30 days; it is the bearer token for posting
  scores. No bot token, bot user or extra scopes are used.
- `POST` requests must carry an allowed game `Origin`: the GitHub Pages game,
  the Freebuff Sites preview (`*.freebuff.site`) or localhost for presence and
  leaderboard posts. Other origins and requests with no Origin get HTTP 403.
  Discord OAuth start/session accept only the GitHub Pages game and
  localhost/127.0.0.1. `GET /leaderboard`, `/presence` count and auth
  starts/callbacks are public; `/auth/discord/session` checks Origin and code
  binding, and `POST /leaderboard` checks the Discord session token.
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
  `discord_login_codes` with `origin`) and two indexes the worker creates on
  its first request. An older `runs` table gains `discord_id` and an older
  `discord_login_codes` table gains `origin` on first request through guarded
  `ALTER TABLE` statements, then rows without a non-empty `discord_id` are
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

**Production status (2026-12-31, round 3 audit):** the local
`presence/worker.js` source (59,973 bytes, SHA-256
`036c47c8cd71c011cfe84b916bab0bf8cb94fb5a110d4f0d8f1f2d0b20fd8ed1`) adds the
exact GitHub Pages origin allowlist and per-IP limits for OAuth starts and
presence writes; production still runs the earlier 56,237-byte build, SHA-256
`a6ccda2bdd0f397b3593e3d58730804e3d82b9e62dd34bd08fa038641057d7e0`, until the
owner redeploys the Worker. `presence/schema.sql` (1,482 bytes, SHA-256
`11719bb89f5c32219630a4b728a7019c440fd486eea8340ccc2e124a2cb4e06f`) and
`presence/manifest.json` (153 bytes, SHA-256
`fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`) are
published with the production environment. The production D1
database `PRESENCE_DB` holds the signed runs; the known audit/soak rows were
removed with `presence/cleanup-round8.json` and unsigned rows were purged
during schema setup. `GET /leaderboard` returns the signed runs (limit 500).
The Worker verifies `DISCORD_CLIENT_ID` and `DISCORD_OAUTH2` on
`/auth/discord/start` (302 to Discord with this exact production redirect
URL), refuses an unlisted origin with 400, returns 403 `origin_not_allowed`
for an unlisted origin on `/auth/discord/session`, returns 400 `invalid_code`
for an unknown code from the game origin, and refuses unverified leaderboard
posts with 401 `discord_sign_in_required`.

The audit round 3 Worker mirrors `Core.stageWaveSpec` exactly (opening,
fixed totals, replacement quota, timed reinforcements, ranged count, spawn
gap and wave multipliers) for score caps and co-op party damage ranges.
Round 20 extends the mirror with the boss index: `waveBoss` clamps 0..9,
`waveLiveCap` is `min(15, 6 + boss)`, the opening adds `floor(boss/2)` under
the live cap, the total is `min(32, base + boss)` (one extra enemy per defeated boss, capped at 32) and replacements are `min(total − opening, 7 + extra + boss)`; preview and
production were redeployed and published on 2026-12-30. Round 22 synced the local Worker source to these rules (production Worker was not redeployed).
`scoreCapValue` is the crit-free base cap (checked against the 1e9 clamp for
`cycle_too_high`); `runScoreCap` applies the critical/double-hit ceiling
`critCapMul(picks) = 1.5 × (3 + 0.5 × max(0, picks − 5))` before the 1%
margin, so valid crit-heavy runs pass. Co-op party damage bounds use the same
full wave totals. Cutoffs now: solo normal rejects cycle 49 (48 accepted),
solo hard rejects 38 (37 accepted), solo easy 63, four-player normal 185 and
four-player hard 144. An account keeps 10 visible runs (its best plus its
newest nine other runs, even when the best run is also the newest). OAuth
popup and error pages send per-response nonces for both `script-src` and
`style-src`, and the inline style carries that nonce. A local fake-D1 Worker
test covers signed posting, ownership, atomic name reservation and hiding
unsigned rows. A real signed-in sign-out round-trip is still waiting on a
Discord login from the owner.
