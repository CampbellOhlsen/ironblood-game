# Contributing to IRONBLOOD

Thanks for helping. IRONBLOOD is a static site: plain HTML, CSS and browser
JavaScript, no build step, no package dependencies. Keep it that way.

## Set up

1. Install Node 20 or newer (only for tests) and Python 3 (only for the
   local static server and the optional art tools).
2. Clone the repo. There is nothing to install; there is no `node_modules`.
3. Start the local server:

   ```sh
   python3 -m http.server 8080
   ```

   Open http://localhost:8080.

## Run the tests

```sh
npm test                # node --test tests/*.test.cjs
npm run test:coverage   # coverage for js/core.js
```

Both call Node's built-in test runner and need no network.

- Put pure rules in `js/core.js` and test them in `tests/core.test.cjs`.
- Static markup, asset-anchor and security wiring checks go in
  `tests/ui.test.cjs`; the live Sigrún double-bit axe sheet, axe boon icons,
  PNG feet anchors and wire sanitising helpers are covered there. Frozen
  `IB.Tune` defaults, no-storage and F4 normal-key tests live in
  `tests/settings.test.cjs`; always-on boss transformation tests live in
  `tests/boss-phase2-balance.test.cjs`. Shared leaderboard client and Worker run tests
  live in `tests/leaderboard.test.cjs`; game-side shared board state tests live
  in `tests/leaderboard-state.test.cjs`; ready-flash helper, state and renderer
  tests live in `tests/readyflash.test.cjs`. The Worker presence and leaderboard
  tests live in `tests/presence.test.cjs` (24 tests, including the read-side
  Discord-id filter/purge, IP/name limits and the parallel same-IP atomic
  quota and atomic name-reservation tests, run ownership, stale presence-beat
  protection, plus the token-guarded admin cleanup route). `tests/discord.test.cjs`
  (10 tests) also covers strict OAuth origins and login-code origin binding.
  `tests/bosstransform-draw.test.cjs` (9 tests) draws all ten calm phase-2
  overlays on a mock canvas, checks phase/dying gates,
  reduced-motion freezing, zero-alpha tint, the 48-entry LRU tint cache and
  zero warm-frame radial/linear gradient allocations on per-boss and shared
  all-ten contexts, and asserts Fáfnir draws only soft glow and embers while
  Vargr draws only aura, snow and breath. `tests/class-lock.test.cjs`
  (2 tests) runs the menu in a VM with saved mid-run cycle-2 and stale
  `runActive:false` saves for all four classes and covers the lock and END
  CURRENT RUN unlock.
  Round-6 abuse and accessibility regressions live in
  `tests/round6.test.cjs` (7 tests); round-7 failure/save-warning and round-8
  save-versioning, storage-clear, focus and audio regressions live in
  `tests/round7.test.cjs` (8 tests) and `tests/round8.test.cjs` (3 tests).
  Round-9 save-migration, host-silence, pause-card, reconnect, rematch and
  pagehide regressions live in `tests/round9.test.cjs` (7 tests).
  Round-15 leaderboard chunking/focus, mode-screen error and lobby focus
  regressions live in `tests/round15-audit.test.cjs` (5 tests).
- Split-helper tests live in `tests/art-splits.test.cjs`,
  `tests/boss-arena-splits.test.cjs`, `tests/game-splits.test.cjs`,
  `tests/small-splits.test.cjs` and `tests/sprite-fx-splits.test.cjs`.
  `tests/complexity.test.cjs` enforces that every named function in `js/*.js`
  (except generated data-only `js/enemysprites.js`) and `presence/worker.js`
  stays under 10 decisions by the Part A heuristic.
- Never put the project owner's real name in game text, placeholders, tests
  or new documentation prose. Keep names in-world (Vikings, gods and places).
- Performance budgets live in `tests/perf.test.cjs`. If a change makes one
  fail, fix the code; do not raise the ceiling without a measured reason.
- New tests use `node:test` and `node:assert/strict`. Prefer deterministic
  inputs (fixed RNG seeds) over timing or random values.
- Static wiring and security checks live in `tests/ui.test.cjs` (pause class
  lock, volume panel rule, snapshot buffers, timer cleanup, guarded sends,
  escaped leaderboard rows, no inline handlers, no external scripts, no
  `eval` / `new Function` / `document.write`, no webhook URLs). Keep them in
  sync when you move a helper or rename a constant.
- The suite currently has 317 tests (core 80, leaderboard 5, leaderboard state
  6, ready flash 3, perf 6, presence 24, discord 11, UI 52, refactor 8, spawn
  safety 6, boss phase-2 balance 10, boss overlay drawing 9, class lock 2, settings 9, art
  splits 6, boss/arena splits 4, game splits 7, multiplayer modes 14, small-module splits 3,
  sprite/fx splits 4, round-3 integration 4, round-6 7, round-7 failure and
  save warning 8, round-8 save/storage/focus 3, round-9 save/network/rematch 7,
  round-10 visibility/sleep/save/race 7, round-15 audit 5, round-16 audit 1, round-17 audit 5, complexity 1); `js/core.js` coverage is 100 % lines,
  99.36 % branches and 100 % functions. `tests/presence.test.cjs` exercises
  the Worker's presence, leaderboard and Discord OAuth routes against a fake D1
  database; `tests/discord.test.cjs` covers the config switch, client popup
  flow, Worker auth callbacks, save v4 migration, name lock and sign-out. The
  Worker and schema are live on Freebuff Sites production
  (`https://ironblood-presence-qga9kt.freebuff.site`) with the cleanup route,
  round-11 Discord auth routes and round-14 strict OAuth origins, origin-bound
  login codes, run ownership (`run_owned`) and atomic name reservation;
  `POST /leaderboard` requires the signed Worker session token; stored
  unsigned rows are hidden on read and purged at schema setup. `presence/README.md` lists the exact bytes, hashes, redirect
  URL, secrets and cleanup result. `tests/round7.test.cjs` covers
  damaged-save detection and reset, the title warning, save-quota and offline
  notices, guest offline exits, dead-broker timeouts/errors and failed
  leaderboard submits. `tests/round8.test.cjs` covers old-save migration and
  versioned writes, future-save backup/protection, storage cleared while open,
  focus-loss pause/reset and audio resume. `tests/round9.test.cjs` covers save
  v1/v2 to v3 migration chains, explicit null version, corrupt mid-migration,
  quota failure and recovery, two-tab valid/damaged storage sync, PvP and co-op
  host-silence rules, guest pause-card cleanup, duplicate/out-of-order packets
  and same-peer reconnect, rematch/restart/menu and pagehide timer cleanup, and
  the host resume rival-silence clock. `tests/round10.test.cjs` covers hidden
  and blurred guest neutral cancel input, waking guest host-silence grace, host
  pause clearing remote charges and input flags, hidden upgrade auto-pick grace,
  tab-close focused-name flush, bfcache pageshow online reset, double
  boss-kill/all-down races and game-over summary/menu handlers;
  `tests/round3-integration.test.cjs` now
  expects a corrupt other-tab save on the menu to reset to a fresh saga.
  `tests/leaderboard.test.cjs` covers
  the known-test filter and opt-in local board mode.
  `npm run test:coverage` must stay above the 80 % line and branch target.

## Check in a real browser

Every change that touches `game.js`, `index.html`, `style.css` or a draw or
audio module needs a browser check before you open a pull request:

1. Desktop: 1280×720. Title, solo run, move, attack, charge with the ready
   pulse, block (B and right mouse), dash, pause/resume, boon pick, boss HUD,
   end screen. Console must have no errors. Run one keyboard-only pass: Tab and
   Enter through title/class/difficulty/start, arrow keys in radio groups,
   focus ring visible, B block, P/Escape with a pause button focused, pause
   focus on Resume, quit confirm returns focus safely. Check
   `prefers-reduced-motion: reduce`: no CSS animations, steady charge warning,
   no ready sprite pulse or screen shake, and non-colour ready/guard cues.
2. Phone: 844×390 (landscape, touch). Title, solo run, touch controls visible
   and working (including hold-to-charge ready pulse), console clean.
3. Co-op: use two separate browser contexts (not two tabs of one profile,
   because tabs share `localStorage`). Host a room in one, join with the code
   in the other, pick classes in the jump-in picker, start the run, confirm
   both screens show both players, the guest's own sprite pulses at ready, and
   the lobby name/class updates, check a host pause shows the guest pause
   screen, then return to the menu and confirm no console errors.
4. Shared leaderboard: finish or submit a run in one context and confirm a
   fresh context (localStorage empty) shows the same entry and the online
   status line; confirm offline fallback shows local runs.
5. Frame time probe (optional): paste `tools/browser-perf.js` in the DevTools
   console during a run and call `await IRONBLOOD_PERF(3000)`.

## Code style

Follow [docs/STYLE.md](docs/STYLE.md). Key points:

- 2-space indent, single quotes, semicolons, `.editorconfig` handles editors.
- Pure rules go in `js/core.js` with JSDoc and no browser globals.
- Keep every named function under 10 decisions; extract helpers. `tests/complexity.test.cjs` enforces this.
- Do not allocate objects in per-frame loops when a scratch value will do. In
  `js/arenaart.js` live passes, reuse the per-context cached radial gradients
  (`radialGrad`/`cachedGrad`), use context `translate` for moving glows and
  `globalAlpha` for animated brightness; build-time art and the one-time
  `drawWeatherGrade` bake keep their direct gradients. Update the golden live
  draw-call count/hash in `tests/boss-arena-splits.test.cjs` only on purpose,
  with the reason written next to it.
- Never write untrusted text with `innerHTML`; use `textContent`,
  `escapeHtml` or `cleanPlayerName`.
- Do not reformat untouched code; keep diffs focused.

## Documentation

Update these when your change affects them:

- `docs/API.md` for module exports or the co-op snapshot fields.
- `docs/ARCHITECTURE.md` for new modules, load-order changes or new data
  flows.
- `docs/CODE-REVIEW.md` for audit findings, fixes and live verification logs.
- `presence/README.md` for Worker routes, limits or D1 schema changes.
- `CHANGELOG.md` under `Unreleased` for player-visible or breaking changes.
- `README.md` for controls, rules or how to play.

## Pull requests

- Branch from `main`, keep one topic per pull request.
- Rebase or merge `main` locally so the branch applies cleanly.
- Describe what changed and why, and list the checks you ran (tests and
  browser viewports).
- Include a screenshot for visual changes.
- Do not commit save data, secrets or generated screenshots outside the
  existing `screenshots/` folder.
- Use short imperative commit subjects and end the message with:

```
🤖 Generated with Freebuff
Co-Authored-By: Freebuff <noreply@freebuff.com>
```

## Adding a boon

1. Add the boon to `UPGRADES` in `js/game.js` (`id`, `name`, `desc`,
   `rarity`, `power`).
2. Add the id to the right class pool(s) in `BOON_POOLS` in `js/core.js`.
3. Implement its effect where the upgrade stats are computed in `js/game.js`.
4. Add or update tests in `tests/core.test.cjs` (pool rolls, scaling) and
   check the pick screen in the browser.

## Art and licence rules

- Only CC0 or CC BY assets. Record every source in `CREDITS.md`.
- Do not edit generated sheets by hand; change the Python tool and rebuild.
- Do not commit secrets. The Discord release script reads its webhook from
  the environment (`DISCORD_WEBHOOK_URL`).
