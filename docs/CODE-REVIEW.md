# IRONBLOOD — Code Review and Quality Plan

Review date: 2026-12-27 (follow-up changes 2026-12-28 are listed in
[CHANGELOG.md](../CHANGELOG.md): charge tint and ready window, real enemy shot
sprites, head-first sky rain, dash attack rule, button icons, Skarn spawn
sprites, scrollable Saga Complete/ledger cards with Quit, guest snapshot list
pooling, six legacy function rewrites, the presence Worker tests, and Part E:
charge glow rework, Sigrún double-bit axe and block ring).
Part AN at the end of this file records the latest state (audit round 2:
Worker wave model and crit score cap, sign-in pending run post, bounded guest
name check, CSP style nonce, account best-plus-newest-nine cap, dead helper
removal and docs, 2026-12-30), after Part AM (glass warp strength cut by 20%
to 0.008), Part AL (audit round 1: compact HUD phone type and mode-chip fit,
plus doc updates) and Part AK (round 15 final visual turn). Part R records audit round 11 (production
publish, live Discord sign-in button and signed-score leaderboard), Part Q
records the round-11 Discord/save build and Part P records audit round 10;
earlier Part A/B/C tables and inventory counts are kept as their original
baselines. Later splits added `js/core.js` and `js/settings.js` after the baseline snapshot.
Baseline: commit `655848d` (tree identical to `7f66d8b`)
Scope: every project file (HTML, CSS, JavaScript, Python build tools, docs).

This document is stage 1 of the quality pass. It records the audit only. Code
changes start in stage 2 and are listed in [CHANGELOG.md](../CHANGELOG.md).

---

## 1. Method

- Read every source file and mapped its role, dependencies and entry points.
- Measured function length and a heuristic decision count (approximate
  cyclomatic complexity: 1 + `if` / `for` / `while` / `case` / `catch` / `&&` /
  `||` / ternary) for `js/game.js`.
- Searched for unused symbols, DOM sinks, timers, listeners and per-frame
  allocations.
- Ran the game in a real browser (Chromium) at 1280×720 and 844×390, played a
  solo run with movement and attacks, sampled `requestAnimationFrame` deltas
  and collected console errors.

## 2. Inventory

| File | Lines | Role |
|---|---:|---|
| `index.html` | 310 | Page shell, HUD, menus, overlays, script load order |
| `style.css` | 2139 | All layout, HUD, screens, touch controls |
| `js/game.js` | 5983 | Game loop, rules, input, UI state, save data, co-op host/guest |
| `js/art.js` | 5382 | Canvas backdrop, weather, fighters (vector fallback + sprites), player attack/block, FX |
| `js/markers.js` | 1165 | Pixel ground markers: styles, rasteriser, caches, telegraphs, rings, player floor cues |
| `js/bossart.js` | 1169 | Boss and stage art helpers |
| `js/arenaart.js` | 928 | Arena backgrounds and ground effects |
| `js/audio.js` | 324 | Web Audio music and effect playback, mute toggle |
| `js/fxart.js` | 331 | Pixel-art boss hit bursts |
| `js/enemyart.js` | 237 | Stage foe drawing and health pickups |
| `js/sprites.js` | 191 | Sprite sheet metadata and loader |
| `js/namefilter.js` | 192 | Blocked-name filter (`IBNameFilter`) |
| `js/enemysprites.js` | 7 | Enemy sheet metadata |
| `js/vendor/peerjs.min.js` | min | WebRTC transport (MIT, vendored) |
| `tools/*.py`, `tools/post_discord.sh` | 1061 | Offline asset builders and the Discord release post |
| `README.md`, `CREDITS.md`, `AGENTS.md` | 366 | Usage, licences, project rules |

`js/game.js` holds 312 top-level functions (median 12 lines, mean 19 lines;
10 functions are longer than 80 lines).

## 3. Architecture

### 3.1 Module boundaries and load order

```
index.html
  ├─ js/vendor/peerjs.min.js   window.Peer
  ├─ js/namefilter.js          IBNameFilter.isAllowed(name)
  ├─ js/art.js                 IB.W, IB.H, IB.TAU, IB.GYS, IB.ARENA, IB.Art, IB.Draw
  ├─ js/markers.js             IB.Markers (pixel ground markers; extends IB.Art, IB.Draw)
  ├─ js/sprites.js             IB.Sprites (data, ready, drawPlayer)
  ├─ js/fxart.js               IB.BossFx
  ├─ js/bossart.js             boss drawing helpers on IB.Art
  ├─ js/arenaart.js            arena drawing helpers on IB.Art
  ├─ js/enemysprites.js        enemy sheet data
  ├─ js/enemyart.js            IB.EnemyArt
  ├─ js/audio.js               IB.Audio (music, sfx, mute)
  ├─ js/core.js (new, stage 2) IB.Core pure helpers (no DOM, testable in Node)
  └─ js/game.js                rules, loop, UI, save, co-op (uses all above)
```

Dependency direction is one way: `game.js` → `IB.*` modules. No module
imports `game.js`. Every module publishes on the global `window.IB` namespace
(classic scripts, no bundler, no build step).

### 3.2 Runtime data flow

```
 window events ─► input / UI handlers (game.js)
                        │
                        ▼
 requestAnimationFrame(frame)
   ├─ netTick()             host: snapshot every 50 ms; guest: input every 33 ms
   ├─ updateGame(STEP)      fixed 60 Hz simulation (host and solo only)
   │    updatePlayer → updateEnemies → updateBoss → updateArena →
   │    updateTelegraphs → updateRings → updateProjectiles → updateStage →
   │    updatePickups → updateBursts → win/loss check
   ├─ syncHud()             DOM writes only when a cached value changes
   ├─ Sound.syncState()     music track + pause ducking
   └─ render()              Art.draw* → canvas
```

### 3.3 Co-op (host-authoritative)

```
 GUEST                          HOST                          OTHER GUESTS
   │  join {name, cl}             │                                 │
   ├─────────────────────────────►│ validate name, slot, class      │
   │◄─────────────────────────────┤ welcome {id, slot, code, ...}   │
   │                              │ snapshot (state, boss, foes,    │
   │◄─────────────────────────────┤ markers, players, FX) ─────────►│
   │  in {x, y, aim, atk, blk,    │                                 │
   ├─────────────────────────────►│ host applies input to guest     │
   │  tap, dash} every ~33 ms     │ player, runs simulation         │
   │  pick {i} on upgrade screen  │                                 │
   ├─────────────────────────────►│ hostSetPick → finish when all   │
   │  bye on leave / pagehide     │ remove player, rescale boss     │
```

- Simulation and damage are host-side only. A guest runs cosmetic local
  prediction for movement, guard pose and the charge ring.
- Snapshots are reliable and ordered (PeerJS `reliable: true`), so no sequence
  number is needed for ordering; each snapshot carries full state.
- Host and guests exchange rounds through `net.conns` (`Map<peerId, entry>`).

### 3.4 Save data (localStorage)

| Key | Content |
|---|---|
| `ironblood.save.v2` | `{cycle, upgrades[], highestBoss, bestScore, name, class, difficulty, blood}` |
| `ironblood.best` | all-time best score (separate so resets keep it) |
| `ironblood.runs.v1` | last 50 finished runs for the local leaderboard |
| `ironblood.muted` | sound toggle |

## 4. Findings

Severity: **H** = correctness or risk, **M** = maintainability or waste,
**L** = nit. Stage = where it is handled.

| ID | Sev | Location | Finding | Fix / stage |
|---|---|---|---|---|
| F01 | M | `game.js` top | Unused symbols: `easeOut`, `ROMAN`, `netFxSink`, `rollUpgrades`, `hasAttackTargets`, `syncClassPicker` | Remove (stage 4) |
| F02 | M | `rollUpgradesFor` | Rebuilds `new Map`, filters arrays and rescans `out` on every card draw; ~CC 24 and 130 lines with mixed pool logic | Move to `js/core.js` with plain arrays/weights, injectable RNG (stage 2) |
| F03 | M | `render` | Builds a new `{y, kind, ref}` wrapper per fighter and sorts a fresh array every frame; allocates `{showLabel}` options per player | Reuse one module-level array of refs; cache option objects (stage 2) |
| F04 | M | `updateParticles`, `updateTexts`, `updateAfterimages`, `updateTelegraphs`, `updateRings`, `updateProjectiles` | Removal uses `splice` inside a loop (O(n) per removal → O(n²) worst case, particle cap is 680) or `filter` (new array each tick) | In-place compaction / swap-pop (stage 2) |
| F05 | M | `addParticle` | Three object allocations per particle (`defaults`, `opt`, `{life}`) through `Object.assign` | Single literal + copy (stage 2) |
| F06 | M | `alivePlayers()` | Allocates a filtered array; used in the per-frame all-down check and inside boss attack loops | Add allocation-free `anyAlive()`; keep list version for places that need the array (stage 2) |
| F07 | M | Pure helpers embedded in `game.js` | Cycle maths, boon rolls, geometry tests, name cleaning, room code, run sorting, save parsing are untestable without a browser | Extract `js/core.js` with JSDoc, delegate from `game.js` (stage 2) |
| F08 | M | `loadSave` | Validation mixed with `localStorage` and game registries | `Core.parseSave` pure function, tested (stage 2 and 5) |
| F09 | L | `syncHud` | Rebuilds `partyKey` with `players.map().join()` every frame | Build with a loop, no array (stage 2) |
| F10 | M | `connectAsHost`, `joinRoom`, `onHostPeerError` | Retry paths destroy the peer without removing listeners; `pagehide` destroys the peer but leaves timers armed | Remove listeners, call `destroyPeer()` on `pagehide`, clear the invite-copy timer (stage 3) |
| F11 | L | `hostSendSnapshot` | Snapshot is rebuilt and serialised again for each guest | Keep one payload object (already shared); guard when no open guest (already present) — document (stage 3) |
| F12 | L | `audio.js` | `sfx()` runs while `sfxBus` gain is 0; `unlock()` listeners stay after unlock to resume suspended contexts (intentional for mobile) | Keep behaviour, document; add `IB.Audio.state()` fields for tests (stage 3) |
| F13 | M | `applySnapshot`, `syncHud`, `onHostData` and other dispatch helpers | Baseline decision counts above 10 (six old dispatch functions were later split in Part D; current counts and remaining list are in Part D) | Extract helpers where safe without changing rules (stage 4); six dispatch exceptions closed in Part D |
| F14 | L | `js/game.js` formatting | Mixed styles: single-line `if` chains with `;`, long lines, arrow helpers mixed with function declarations | Style guide + `.editorconfig`; normalise touched code (stage 4) |
| F15 | M | Tests | No automated tests, no coverage, no test command | `js/core.js` unit + edge + perf tests via `node --test` (stage 5) |
| F16 | M | Docs | README has no testing section, no architecture notes, no API reference, no changelog, no contribution guide | Stage 6 |
| F17 | L | `js/game.js` size | 5983 lines in one file; UI, net, rules and data share one scope | Document boundaries; split only pure logic (`core.js`) to avoid churn risk (stage 2 and 6) |
| F18 | L | `index.html` | Inline `onclick` absent (good); all handlers bound in `bindEvents` | Keep (verified) |

### Verified safe (no change needed)

- **XSS / HTML sinks**: every dynamic string written with `innerHTML` goes
  through `escapeHtml` or `cleanPlayerName` (which strips `<`, `>`, control
  characters) or is numeric (`formatScore`, percentages). Names from the wire
  are validated on the host and on the guest.
- **Secrets**: no keys or webhooks in the repo. `tools/post_discord.sh` reads
  `DISCORD_WEBHOOK_URL` from the environment.
- **Third-party code**: only vendored `peerjs.min.js` (MIT) and the licensed
  art/audio assets listed in `CREDITS.md`. No CDN scripts at runtime.
- **Network input**: host validates `join` (name filter, class, slot, full
  room) and clamps every numeric field in `onHostData` and `applySnapshot`.
- **Peer teardown**: `destroyPeer()` clears both timers and all connections.

## 5. Complexity hotspots (heuristic)

| Function | ~Decisions | Lines | Note |
|---|---:|---:|---|
| `applySnapshot` | 118 | 164 | Field-by-field state copy; grouped by domain would read better |
| `onHostData` | 57 | 89 | Join/name/input/pick/bye handling |
| `syncHud` | 53 | 115 | Cached DOM sync |
| `buildSnapshot` | 51 | 56 | Wire format definition |
| `guestLocalUpdate` | 44 | 57 | Guest prediction |

Six baseline rows (`bindEvents`, `onKeyDown`, `updatePlayer`, `updateBoss`,
`updateEnemies`, `renderUpgradeScreen`) are removed from this table because
Part D split them under 10 decisions; Part D records their baseline counts
(98, 89, 70, 42, 38, 40) and current counts (1, 8, 5, 5, 2, 5).

69 of 312 functions have a heuristic count above 10 at this baseline. Most
are dispatch-style code, so stage 4 extracts only pure, low-risk helpers (see
section 10). The current count and remaining list are in Part D.

## 6. Performance assessment

### 6.1 Hot-path complexity (current)

| Path | Frequency | Complexity |
|---|---|---|
| `updateGame` | 60 Hz | O(P + E + B + T + R + J + X) linear in fighters, markers, projectiles, particles |
| `updateEnemies` | 60 Hz per foe | O(E·P) distance checks (E ≤ 6, P ≤ 4) |
| `updatePlayer` | 60 Hz per player | O(1) plus one attack-shape test |
| `updateTelegraphs`/`updateRings` | 60 Hz | O(T·P) and O(R·P) |
| `render` | display rate | O(F log F) depth sort of ≤ 11 fighters + draw calls |
| `syncHud` | display rate | O(P) key build, DOM writes only on change |
| `buildSnapshot` | 20 Hz with guests | O(P + E + T + R + J + particles text), allocations per send |
| `guestSendInput` | ~30 Hz | O(1) |
| `rollUpgradesFor` | per upgrade screen | O(K²) in pool size (K ≤ 13), negligible but moved to core |
| `inGround*` | per hit test | O(1) |

### 6.2 Measured baseline (local server, Chromium)

| Viewport | Scenario | Avg rAF | p95 | Max | Console |
|---|---|---:|---:|---:|---|
| 1280×720 | Solo Halvar, 4 s move + attack | 17.1 ms (~58 fps) | 16.8 ms | 50 ms (one hitch) | clean |
| 844×390 | Solo Sigrún, same input | 16.7 ms (~60 fps) | 16.7 ms | 33 ms | clean |

### 6.3 Memory and allocation notes

- Particle / text / blood pools are capped (680 / 28 / 480 entries).
- Blood uses a preallocated fixed pool object (good).
- Per-frame allocations: depth-sort wrappers and options object (F03), `map`
  key strings (F09), splice-induced array shifts (F04), `Object.assign` in
  `addParticle` (F05), `alivePlayers()` arrays (F06).
- No DOM node churn in `syncHud` thanks to `hudCache`.
- No retained image handles beyond the sprite sheets loaded once at start.

## 7. Concurrency and async patterns (no threads)

- **Loop**: `requestAnimationFrame` drives everything. Simulation uses an
  accumulator capped at 5 steps per frame; `dt` clamped to 0.1 s.
- **Timers**: PeerJS connect/retry timers live in `net.retryTimer` and
  `net.timeoutTimer`; `destroyPeer()` clears both. Untracked timers: invite copy
  reset and button blur (harmless, one-shot).
- **Event ordering**: reliable ordered data channel; `welcome` is sent before
  the first snapshot. Handlers check `net.peer === peer` / `net.conn === conn`
  so late events from replaced peers are ignored.
- **Race risk**: `pagehide` destroys the peer without the full cleanup path
  (F10).
- **No threads / no shared workers / no Atomics** are used or needed.

## 8. Resource management

| Resource | Owner | Status |
|---|---|---|
| Web Audio context, music/effect nodes | `js/audio.js` | One context per page; sources auto-stop; track cross-fade 0.6 s |
| Audio buffers (13 files) | `js/audio.js` | Decoded once, kept for the session (by design) |
| Sprite images | `js/sprites.js` | Loaded once, never replaced |
| Offscreen backgrounds | `js/art.js` `Art.build()` | Built once at boot |
| PeerJS peer and connections | `js/game.js` | Destroyed in `destroyPeer()`; gap on `pagehide` (F10) |
| Timers | `js/game.js` | Clear path exists except two one-shot UI timers and `pagehide` (F10) |
| Canvas | `index.html` | Fixed 1280×720 backing store, DPR transform |

## 9. Data structures

- `Map` for `net.conns` (peerId → entry) and `input.keys` (Set of codes).
- Fixed object pool for blood drops (`BLOOD_POOL`), ring buffer via `bloodNext`.
- Upgrade stats are dense objects rebuilt on pick (`statsFor`), cheap (≤ 500
  boons, normally < 20).
- Leaderboard boards: nested plain objects keyed by source; sorted on render.
- Good fit overall. After stage 2 the upgrade pool uses plain arrays and weight
  sums instead of rebuilding `Map` entries per card.

## 10. Security review (OWASP mapping for a static site)

| Risk | Applies? | Status |
|---|---|---|
| A03 Injection (DOM XSS) | Yes | All `innerHTML` paths escape or sanitise names; numeric values formatted. No `eval`, no `new Function`. |
| A05 Security misconfiguration | Partly | Static site, no headers config in repo; no server code. |
| A06 Vulnerable components | Partly | Only vendored peerjs (pinned); no npm deps. |
| A07 Auth failures | No | No accounts. Room code is a shared secret, not auth; host validates joins. |
| A08 Data integrity | Yes | Save data validated on load; stage 2 moves this to tested `Core.parseSave`. Run records sanitised by `cleanRun`. |
| A09 Logging | No | No logging of secrets; release script prints no webhook. |
| A01/A02/A04/A10 | No / minimal | Static page, no access control, no SSRF; CSP not set by repo. |

## 11. Testing plan (stage 5)

- **Runner**: Node built-in `node --test` (no install, no network).
- **Unit tests** (`tests/core.test.cjs`) on `js/core.js`:
  - cycle scaling and text boundaries; boon power and scaling;
  - weighted pick and `rollUpgradesFor` (all classes, uniqueness, counts,
    boundaries n = 0..3, deterministic RNG);
  - fixed-shape geometry tests (`circle`, `line`, `cone`, `ring`) at centre,
    edge and outside points, degenerate radius 0 and negative;
  - `cleanPlayerName`, `escapeHtml`, `formatScore`, `formatTime`,
    `normalizeRoomCode` (null, empty, unicode, control chars, length cap);
  - `sortRuns` ordering and stability, empty/null input;
  - `parseSave` with null, broken JSON, wrong types, out-of-range values,
    blocked names, unknown upgrades/class/difficulty.
- **Edge cases**: null/undefined/empty inputs, boundary values, repeated calls.
- **Integration**: `parseSave` → `sortRuns` → leaderboard record flow on core
  data.
- **Performance tests** (`tests/perf.test.cjs`): hot helpers benchmarked with
  fixed iteration counts and generous time ceilings; browser frame sampling
  (update/draw loop) recorded before and after each stage in this document.
- **Coverage**: `node --test --experimental-test-coverage tests/core.test.cjs`;
  target ≥ 80 % of `js/core.js` (the browser-only code is covered by manual
  browser checks listed in section 12).

## 12. Per-stage browser verification

Every stage ends with a real-browser check on the local server:

1. 1280×720: title loads, solo run starts, player moves and attacks, pause
   opens and resumes, console has no errors, screenshot taken.
2. 844×390 (touch): title, solo run, touch controls visible, console clean,
   screenshot taken.
3. After the final stage: co-op room host + guest smoke test.

## 13. Stage plan

| Stage | Scope | Files | Status |
|---|---|---|---|
| 1 | Audit only: this document | `docs/CODE-REVIEW.md` | done |
| 2 | Algorithmic + memory: `js/core.js` extraction, render sort reuse, in-place array compaction, single-object particle factory, `anyAlive()`, `partyKey` loop, removed dead helpers | `js/core.js`, `js/game.js`, `index.html` | done |
| 3 | Resource + async: `disposePeer()` listener cleanup, `pagehide` full teardown, timer tracking (`copyLinkTimer`, retry/timeout timers), guest stale-connection close, audio state accessors | `js/game.js`, `js/audio.js` | done |
| 4 | Quality + formatting: removed unused symbols, extracted `drawFighters()`, `partyKeyOf()`, `syncHudCentre()` and the `snap*` snapshot mappers; added JSDoc; `.editorconfig` + `docs/STYLE.md` | `js/game.js`, `docs/STYLE.md`, `.editorconfig` | done |
| 5 | Tests: unit, edge, integration and performance tests; coverage run; browser frame probe | `tests/core.test.cjs`, `tests/perf.test.cjs`, `tools/browser-perf.js`, `package.json` | done |
| 6 | Documentation: README usage/testing/layout, architecture + diagrams, API reference, changelog, contribution guide, JSDoc module headers | `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `CONTRIBUTING.md`, `CHANGELOG.md` | done |

Out of scope: gameplay balance, visuals, audio mix, track choice, art assets,
asset-build Python tools (their Python style is not part of this pass).

## 14. Risks and guardrails

- The game has no build step, so every change is live as soon as the script
  loads; each stage keeps the page working and is committed separately.
- Pure-helper extraction keeps the public call sites in `game.js` unchanged
  (thin delegates), so rules and visuals stay identical.
- Visual drawing code in `art.js`, `bossart.js`, `arenaart.js` is left alone
  apart from verified allocation fixes in `game.js`; no colour, size or timing
  changes are allowed unless a bug fix needs one.

## 15. Results after stage 6

### Tests and coverage

- `npm test` (`node --test tests/*.test.cjs`): **32 tests, 32 pass, 0 fail**
  (28 unit/edge/integration in `tests/core.test.cjs`, 4 performance budgets in
  `tests/perf.test.cjs`).
- `npm run test:coverage`: `js/core.js` **99.76 % lines, 89.63 % branches,
  100 % functions**. The one uncovered line is a defensive guard that cannot
  be reached through the public API.
- Browser-only code (canvas drawing, Web Audio, PeerJS, DOM HUD) is not
  covered by Node tests; it is verified in the browser checks below.

### Frame time (update + draw loop, `IRONBLOOD_PERF(3000)`)

Measured in the same cloud browser VM at 1280×720 (desktop) and 844×390
(phone, touch) during an active solo stage. 60 Hz vsync sets a 16.7 ms floor,
so averages near 16.7 ms mean the loop is not the bottleneck.

| Point | Desktop avg / p95 / max (ms) | Phone avg / p95 / max (ms) |
|---|---|---|
| Baseline (stage 1) | 17.1 / 16.8 / 50.0 | 16.7 / 16.7 / 33.4 |
| After stage 2 | 17.7 / n/a / n/a | 17.3 / n/a / n/a |
| After stage 5 | 16.8 / 16.8 / 33.4 (59.7 fps) | 16.7 / 16.7 / 16.8 (60.0 fps) |

Single-run samples on a shared VM vary by about one frame; the numbers show
no regression and stay at the vsync floor.

### Resource and async fixes verified

- Host room open → `goToMenu()`: `net.peer === null`, `net.conn === null`,
  no retry/timeout timers left.
- `pagehide` sends `bye` and runs `destroyPeer()` (listener removal through
  `disposePeer()` before destroy).
- Guest connect retries close a stale half-open connection first.
- Invite copy reset timer is stored in `copyLinkTimer` and cleared.

### Browser checks (local server)

Every stage was checked with a clean console at 1280×720 and 844×390:

- Stage 2: save with bogus boon filtered on load, three upgrade cards rolled
  and picked, pause/resume, solo play.
- Stage 3: host room open and teardown, solo desktop and phone, touch
  controls visible, audio state fields present.
- Stage 4: stage HUD text and bar, boss HUD (name, spawning title, trial
  line), upgrade screen and boon HUD after pick.
- Stage 5: solo play with real key/mouse input, frame probe, 32 tests pass.
- Stage 6: solo desktop and phone, host + guest co-op smoke test, live site
  check with cache off (see the release notes).

### Remaining notes and exceptions

- Large functions in `js/game.js` that were not part of the Part D rewrites
  (`guestLocalUpdate`, `endGame`, `startGame`, `applyGuestFx`, `syncHud`,
  `applySnapshotPlayers` and other legacy handlers) still exceed
  the 10-decision target. Part D lists the current 61 of 545 count, the
  six exceptions that were removed from this list, and why the rest remain.
- Art-only modules (`js/art.js`, `js/bossart.js`, `js/arenaart.js`,
  `js/fxart.js`, `js/sprites.js`, `js/enemyart.js`) were reviewed for
  structure and resource use but not reformatted, to keep visuals identical.
- Asset build Python tools (`tools/build_*.py`) keep their original style:
  PEP 8 is out of scope for this JavaScript pass.
- No CSP header is set by the repo (GitHub Pages default); OWASP review found
  no injection sinks, no secrets and one pinned vendored dependency.
---

# Part B — Quality pass on the 2026-12-27 feature set

Review date: 2026-12-27
Baseline: commit `4ccdc64` (after volume sliders, co-op usernames/reset rules, boss colours, smaller charge HUD, co-op leaderboard and the pause class lock).
Scope: the code added or changed by commits `14c9ac7`, `3286059` and `4ccdc64` in every project file, plus the files those changes touch (`js/core.js`, `js/game.js`, `js/audio.js`, `js/art.js`, `js/fxart.js`, `js/sprites.js`, `index.html`, `style.css`, `tests/*`, docs).
Method: the same as Part A. No gameplay, balance, look, colour, HUD size, leaderboard layout or pause rule may change in this pass.

## B1. Inventory of the new code

| File | Lines | New / changed in this feature set |
|---|---:|---|
| `index.html` | 330 | Co-op lobby name row + error line, volume panel markup, no pause class picker |
| `style.css` | 2307 | Lobby name row, volume panel (+ phone rules), leaderboard `.lb-entry` / `.lb-party*` / header fixes, removed pause class picker rules |
| `js/game.js` | 6158 | Lobby name flow, `resetPlayerRunState` / `clearPartyRunState` / reset rules, boss colour constants from `IB.BOSS_PAL`, snapshot `full` / compact split, `structSigNow`, `hostSendSnapshot` full-snapshot choice, guest input rate cap + signature, leaderboard party rows, pause class lock, `initVolumeControls` save hook |
| `js/core.js` | 527 | `resolvePlayerName`, `cleanParty`, `partyFromRun`, `freshSaga`, `canChangeClass`, `volumePanelKey` |
| `js/audio.js` | 451 | Music/effects buses, sliders, `setVolumes` / `getVolumes`, `syncPanel` gated by SOUND, `state()` extra fields |
| `js/art.js` | 4282 | `IB.BOSS_PAL`, Syldr/Fāfnir colour uses, smaller `drawPlayerCharge` ring |
| `js/fxart.js` | 334 | Stronger effect tint for `#b45cff` and `#d62828` |
| `js/sprites.js` | 228 | `fafnirFlameFrame` baked flame recolour for Fāfnir cast frames |
| `tests/core.test.cjs` | 500 | New helpers: name, party, fresh saga, class lock, volume panel |
| `tests/ui.test.cjs` | 38 | Static checks for the pause class lock and volume panel wiring |
| `tests/perf.test.cjs` | 77 | Performance budgets for pure helpers (unchanged) |
| Docs | — | README, CHANGELOG, `docs/API.md` updated; `docs/ARCHITECTURE.md` still describes the old 33 ms input / full-snapshot wire format (to fix in stage 6) |

`js/game.js` has 283 top-level functions (median 12 lines). 66 functions have a heuristic decision count above 10 (same measure as Part A: 1 + `if` / `for` / `while` / `case` / `catch` / `&&` / `||` / ternary).

## B2. Dependencies and patterns

- Same one-way classic-script graph as Part A: `game.js` uses `IB.*` modules; the new code adds no library, no module loader, no build step and no dependency.
- `IB.BOSS_PAL` (in `js/art.js`) is now a shared constant: `game.js` copies `SYL` / `FAF` from it at load, and `art.js` uses it for markers, bosses and effects. `js/fxart.js` still hard-codes the two palette hex values for its tint strength (see B10).
- Co-op wire format is still host-authoritative, one reliable ordered channel per guest. New rule: the host sends a **full** snapshot only when `structSigNow()` changes (state, players, boons, picks) or at least once per 1000 ms, at most every `SNAP_MS` (50 ms, 20 Hz); other snapshots are compact (empty effect lists and `up` / `pk` / `uc` omitted). Guest input is change-detected, capped at `INPUT_MS` (50 ms, 20 Hz) with a 200 ms (5 Hz) heartbeat; taps and dashes go at once.
- Save format is unchanged (`ironblood.save.v2` adds only `musicVol` / `sfxVol`, both optional with default 100). Run records add optional `party`.
- `IB.Core` now also holds the class-lock rule and the volume-panel rule, so both are unit-tested in Node and called by the browser code.

## B3. Findings (new code only)

Severity **H** = correctness or risk, **M** = maintainability or waste, **L** = nit. Stage is where it is handled.

| ID | Sev | Location | Finding | Fix / stage |
|---|---|---|---|---|
| B01 | M | `game.js` `applySnapshot` | Grew to 172 lines and ~128 decisions; mixes player sync, boss sync, entity rebuild, effects and screen transitions | Extract `applySnapshotPlayers`, `applySnapshotBoss`, `applySnapshotEntities`, `applySnapshotScreen` with the same returns (stage 4) |
| B02 | M | `game.js` `onHostData` | ~48 decisions; `join` / `name` / `class` share name validation, `namebad` reply and close timers; each message type is inline | Extract `hostHandleJoin`, `hostHandleInput`, `hostHandlePick`, `hostHandleName`, `hostHandleClass`, `sendNameBad`, `closeConnSoon` (stage 4) |
| B03 | M | `game.js` `setSavedName` | ~26 decisions; nested guest/host branches; repeats `nameAllowed(raw) && nameAllowed(clean)` and the guest roster `map` + `Object.assign` pattern also used in `pickLobbyClass` | Extract `nameIsAllowed`, `applyLocalName`, `syncGuestRosterName` (stage 4) |
| B04 | M | `game.js` `guestSendInput` | ~29 decisions; aim update, message build and signature inline; signature string is wire logic that should be testable | Extract `guestAimAngle`, `buildGuestInput`, `Core.inputSignature(msg)` (stage 2 + 4) |
| B05 | M | `game.js` `hostSendSnapshot` | ~15 decisions; the full-snapshot condition (`sig changed || >= 1000 ms`) is inline and untested | `Core.needsFullSnapshot(sig, lastSig, now, lastFullAt, 1000)`, extract `hasOpenGuest()` (stage 2 + 4) |
| B06 | M | `game.js` `applySnapshot` | Allocates new arrays and objects every snapshot (~17/s): `players`, `enemies`, boss via `makeBoss`, pickups, telegraphs, rings, projectiles, bursts, texts, `dashDir`, projectile trail points | Reuse module-level buffers; keep player objects; reuse same-key boss and enemy objects by id; reuse `dashDir` (stage 2) |
| B07 | M | `game.js` `snapProjectile` | `p.trail.slice(-6).map(...)` allocates a slice array and a closure result per projectile per snapshot | Build the array in one loop over the last six points (stage 2) |
| B08 | L | `game.js` `structSigNow` | Builds a long signature string on every host snapshot (20 Hz); bounded and small, so no structural change | Keep, document in API; maybe array join only if measured (stage 2 note) |
| B09 | L | `sprites.js` `fafnirFlameFrame` | Scans every pixel twice (count pass, then recolour pass) | One pass with a `changed` flag (stage 2) |
| B10 | L | `art.js`, `fxart.js` | `IB.BOSS_PAL` is assigned twice in `art.js` (top and `PUBLIC API` block); `fxart.js` hard-codes `#b45cff` / `#d62828` and the mix values inline | Remove the duplicate assignment; name the strong-tint table and document it (stage 4) |
| B11 | M | `core.js` `cleanParty` | Boundary bug: `maxPlayers = 0` (or negative) still returns one member, because the cap is checked after `push` | Check `if (out.length >= cap) break;` before pushing; return `[]` for cap ≤ 0; add boundary tests (stage 2 + 5) |
| B12 | L | `core.js` `partyFromRun` | Does not guard against a non-object `board.players` (e.g. a string or number from a bad record) | Use an object check for `board.players`; add edge test (stage 2 + 5) |
| B13 | M | `audio.js` `syncPanel` | Runs every animation frame from `Sound.syncState()` and calls `document.getElementById('menu')` and `('pause')` every frame | Cache the panel, menu and pause elements once in `initVolumeControls()` (stage 3) |
| B14 | M | `game.js` co-op sends | `try { conn.send(...) } catch (err) {}` and `try { net.conn.send(...) } catch (err) {}` repeat across join, name, class, lobby class, guest name, guest leave and lobby copies | Add `safeSend(conn, msg)` and `sendGuest(msg)` (stage 4) |
| B15 | L | `game.js` | Untracked 160 ms / 220 ms `setTimeout` closes in `onHostData`; `destroyPeer()` does not clear them. One-shot 0 ms blur timer in `bindEvents` | Track close timers in `net.closeTimers` and clear them in `destroyPeer()`; leave the 0 ms blur timer as a no-op one-shot and document it (stage 3) |
| B16 | L | `game.js` | `hideBoonHud()` logic (`boonsEl.classList.add('hidden'); boonsEl.innerHTML = ''` + party list) is duplicated in `clearPartyRunState` and `showEndScreen` | Extract `hideBoonHud()` (stage 4) |
| B17 | L | `game.js` | Repeated `const fresh = freshSaga()` copy into `save.cycle` / `upgrades` / `highestBoss` + `writeSave()` in `hostOpen`, `startGame`, `onNewCycle`, `resetSagaProgress` | Extract `applyFreshSaga()` helper (stage 4) |
| B18 | L | `game.js`, `audio.js` | Two different functions named `initVolumeControls` (audio controls vs save hook) | Rename the `game.js` one to `bindVolumeSave()`; JSDoc both (stage 4) |
| B19 | L | `game.js` | `[menuNameEl, pauseNameEl, lobbyNameEl]` array is rebuilt in `syncNameInputs` and `setSavedName`; `renderRunBoard` inlines two row builders | Hoist `NAME_INPUTS`; extract `runRowHtml` / `runPartyHtml` (stage 4) |
| B20 | L | `game.js` `applySnapshot` | A snapshot with missing or malformed `ps`, `dd`, `tr` or `b` fields could throw before the screen updates (host always sends valid data, but a guest should not crash on a bad packet) | Defensive defaults: `Array.isArray(s.ps) ? s.ps : []`, `o.dd || [0, 0]`, `p.tr || []` (stage 2), verified with a malformed-snapshot browser check |
| B21 | L | `game.js` `renderRunBoard` | Party row uses inline `style="background:${acc}"` from `PALETTES`; member names and class names are escaped, `score` / `bosses` / `cycle` are numeric from `cleanRun` | Verified safe (see B7); keep inline colour to leave the look unchanged |
| B22 | L | `game.js` `netTick` / `guestSendInput` | `lastInputAt` is only updated for held input; urgent packets skip the cap by design, so a guest could send at most one packet per change event (no runaway loop in game code) | Verified; document the rule in `docs/API.md` (stage 6) |
| B23 | L | `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `CHANGELOG.md` | Architecture diagram and wire-format notes still describe 33 ms input and full snapshots every 50 ms; API lacks `inputSignature` / `needsFullSnapshot` rows (planned); README test count is 44 before new tests | Update all four (stage 6) |

New-code strengths (no change needed):

- `IB.Core` helpers are pure, null-safe, JSDoc'd and covered (Core line coverage 99.81 %, branch 90.27 % before this pass).
- Every new dynamic HTML path escapes names (`escapeHtml`) or uses numeric formatting; lobby and party rows use palette constants, not wire-supplied colours.
- `resolvePlayerName` is used on host `join`, `name`, `class` and on guest lobby flows, so a modified client cannot bypass the name filter.
- Class lock is enforced twice: UI picker removed and `canChangeClass` guard on `setSavedClass` and host `class` handling.
- Snapshot compaction, guest input change detection and the heartbeat are already in place; message rates measured at 16.7 snapshots/s (host) and 15.7 inputs/s (guest) with no full snapshots in a steady 3.8 s fight.
- `fafnirFlameFrame` caches recoloured frames and never touches the sheet; `buildTint` results are cached by `fxart.js`.

## B4. Complexity hotspots after the new features (heuristic)

| Function | ~Decisions | Lines | New code? |
|---|---:|---:|---|
| `applySnapshot` | 128 | 172 | grew |
| `onHostData` | 48 | 89 | grew |
| `guestLocalUpdate` | 45 | 56 | old |
| `applyGuestFx` | 32 | 26 | old |
| `hurtPlayer` | 30 | 64 | old |
| `guestSendInput` | 29 | 39 | new |
| `setSavedName` | 26 | 39 | grew |
| `syncHudCentre` | 26 | 58 | old |
| `syncHud` | 22 | 60 | old |
| `hostSendSnapshot` | 15 | 19 | new |
| `renderRunBoard` | 9 | 47 | new |

Six B4 baseline rows (`bindEvents`, `onKeyDown`, `updatePlayer`, `renderUpgradeScreen`, `updateBoss`, `updateEnemies`) are removed from this table because Part D split them under 10 decisions; their pre-refactor heuristic counts were 98, 89, 70, 40, 42 and 38, and their current counts are in Part D.

Target for this pass: bring the new / grown functions (`applySnapshot` top level, `onHostData` top level, `guestSendInput`, `setSavedName`, `hostSendSnapshot`) under 10 decisions by extracting helpers. Old dispatch functions (`guestLocalUpdate`, `applyGuestFx`, `hurtPlayer` and others) were left as follow-up in that pass; Part D later splits six of the old dispatch functions and gives the current list.

## B5. Performance and memory baseline (before stage 2)

Measured on the local server in the cloud Chromium browser (same VM as Part A), 1280×720 desktop and 844×390 touch, cache-busting query, clean console:

| Case | Frames / seconds | Avg fps | Avg ms | p95 ms | p99 ms | Max ms | >20 ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| Solo desktop (moving + attacking) | 187 / 3.12 | 60.0 | 16.67 | 16.7 | 16.8 | 16.8 | 0 |
| Solo phone (touch hold) | 175 / 2.93 | 59.7 | 16.76 | 16.8 | 16.8 | 33.3 | 1 |
| Co-op desktop host (2 contexts) | 198 / 3.65 | 54.2 | 18.43 | 33.3 | 33.4 | 50.0 | 20 |
| Co-op desktop guest (2 contexts) | 194 / 3.70 | 52.4 | 19.07 | 33.4 | 49.9 | 49.9 | 26 |

Co-op traffic in the same 3.8 s window (both players moving and attacking):

| Sender | Packets/s | Bytes/s | Snapshot size | Full snapshots |
|---|---:|---:|---:|---:|
| Host → guest | 16.7 snapshots/s | ~30.5 KB/s | ~1.8 KB avg | 0 |
| Guest → host | 15.7 inputs/s | ~1.1 KB/s | ~73 B avg | — |

Notes:
- Solo sits at the 60 Hz vsync floor. The two-context co-op sample (two full game clients in one browser on a shared VM) is below 60 fps, with frame drops on the guest as well as the host. The host sends 16.7 snapshots/s, and each guest snapshot rebuilds every entity list. These allocations are the main target for stage 2 (B06, B07).
- Per-snapshot host signature, JSON encode and per-entity mappers are bounded at 20 Hz; no per-frame allocations were added by the new features (verified in the earlier pass: `drawList`, `MOVE_IN`, `STILL`, `weatherOpts`).
- New DOM work is event-driven: `renderLobby`, `renderRunBoard`, `syncNameInputs`, `setSavedName` and HUD cache writes only run on state or data changes. `syncPanel` is the exception: two `getElementById` calls per frame (B13).
- Memory: new caches are bounded: `flameFrames` (≤ 27 Fafnir frames), `buildTint` cache (per colour), no new timers except the two hot-join close timers (B15), no retained audio nodes beyond the two new gain buses (created once), and `net` stores only signature strings.

## B6. Async, concurrency, resource and data-structure notes

- **Co-op message path**: all guest messages are handled in arrival order on the host; the host clamps every numeric field. Full snapshots trigger on `structSigNow()` changes; `net.structSig` resets in `goToMenu()` and `hostOpen()`. Compact snapshots omit `up` / `pk` / `uc`; `applySnapshot` keeps local choices unless `uc` is present (`hasOwnProperty` check). `hostSendSnapshot()` builds one payload object and sends it to every open guest (shared, no per-guest copy).
- **Full-snapshot trigger**: recomputed on every host snapshot; pure rule to extract as `Core.needsFullSnapshot` for tests (B05).
- **Guest input**: `net.lastInputAt` gates held input; urgent packets (tap, dash, force) bypass the gate and reset the signature; `net.lastInputSentAt` drives the 200 ms heartbeat. No timers are used for input, so nothing can run away after leaving the room.
- **Timers**: `retryTimer`, `timeoutTimer`, `copyLinkTimer` are tracked and cleared. The two new close timers in `onHostData` are not (B15). The 0 ms blur timer in `bindEvents` is a one-shot UI callback.
- **Peers / connections**: `destroyPeer()` removes PeerJS listeners through `disposePeer()` and closes every connection; new sends all happen through `net.conn` / `net.conns` entries that are checked for `open`.
- **Audio nodes**: music and effects volume buses are created once in `setupGraph()`; `applyVolumes()` only writes `.gain.value`; `setVolumes()` is called once at boot and on slider input. No new nodes are created per input event.
- **Data structures**: `net.conns` is a `Map` keyed by peer id; `input.keys` is a `Set`; particles, blood and trails are capped arrays (`trail` ≤ 12 points, snapshot trail ≤ 6). Leaderboard run records are plain objects with a clean `party` array (≤ 4 members). Palette lookup uses `PALETTES[cls.palette]`; classes use `CLASS_BY_ID`.
- **Boundary bug**: `cleanParty` with `maxPlayers <= 0` (B11); malformed `board.players` (B12).

## B7. Security review of the new code (static site)

| Check | Result |
|---|---|
| New DOM sinks | `renderRunBoard`: `r.name`, `m.name`, class names escaped; `r.cycle`, `r.bosses`, `r.score` numeric from `cleanRun`; `diff.id` from `DIFFICULTY_BY_ID`; member dot colour from `PALETTES` constants. `renderLobby` / party list / boons: escaped names, palette colours. `volPanel` and leaderboard labels are static markup. No new `eval`, `new Function`, `document.write`, inline event handlers. |
| New wire inputs | Host: `join` name/class pass `resolvePlayerName` + `CLASS_BY_ID`; `in` numbers clamped (`x`, `y` to [-1, 1], angle finite, taps 0–3); `pick` integer; `class` only accepted in lobby and valid class; `name` via `resolvePlayerName`. Guest: `applySnapshot` now uses defensive defaults for `ps` / `dd` / `tr` and entity lists (stage 2, B20). No HTML from wire goes unescaped. |
| Save / run records | `cleanRun` sanitises `id` (alphanumeric + `-`, 32 chars), `name` via `cleanPlayerName`, `cls` / `diff` via lookup, numeric clamps, `party` via `cleanParty`. Old records without `party` load and render as solo rows. |
| Secrets | No keys, tokens or webhook URLs in tracked files. `tools/post_discord.sh` reads `DISCORD_WEBHOOK_URL` from the environment and the docs describe it without values. |
| Third-party scripts | Only vendored `js/vendor/peerjs.min.js` (MIT) at runtime; no CDN scripts. `tools/post_discord.sh` is the only network script and is not loaded by the page. |
| Other | No duplicate element ids; no `localStorage` of secrets; room code is a shared code, not authentication. |

## B8. Testing plan for this pass

- Keep all 44 tests passing at every stage.
- Add unit tests for the extracted pure rules:
  - `Core.inputSignature(msg)`: same values give the same signature; every field change alters it; booleans and numbers are normalised.
  - `Core.needsFullSnapshot(sig, lastSig, now, lastFullAt, refreshMs)`: changed signature gives true; unchanged before refresh gives false; exactly 1000 ms gives true; first snapshot (`lastFullAt = 0`) gives true; custom refresh value.
  - `Core.cleanParty` boundaries: `maxPlayers = 0`, negative, `1`, `4`, fractional, non-array, missing names, invalid classes, negative/fractional damage.
  - `Core.partyFromRun`: malformed `board.players` (string, number, null), missing players, more than 4 players (capped by caller `cleanParty`).
  - Existing `resolvePlayerName`, `freshSaga`, `canChangeClass`, `volumePanelKey` tests stay.
- Static UI wiring tests in `tests/ui.test.cjs`: add checks for the new helper calls in `game.js` (`inputSignature`, `needsFullSnapshot`) and the cached menu / pause elements in `audio.js`.
- Error scenarios: malformed snapshot in a browser check (`ps` missing, `dd` missing, `tr` missing) must not throw and must keep the game running.
- Integration: existing `parseSave` → `sortRuns` → `partyFromRun` → `cleanParty` flow; browser co-op two-context run after every stage.
- Performance: `tests/perf.test.cjs` budgets stay; add a budget for `inputSignature` / `needsFullSnapshot` (hot path at 20 Hz, negligible) if it stays fast; browser rAF probe on solo desktop, solo phone and two-context co-op desktop after every stage. Target: co-op host and guest at or near 60 fps with fewer dropped frames than the B5 baseline.
- Coverage: `npm run test:coverage` target ≥ 80 % lines and branches for `js/core.js` (current 99.81 % lines, 90.27 % branches); report the result after stage 5.
- Browser matrix after every stage: 1280×720 desktop (solo + two-context co-op host/guest) and 844×390 touch (solo), clean console; boss colours, charge ring, co-op leaderboard, pause class lock and SOUND/volume panel spot checks to prove nothing changed.

## B9. Stage plan

| Stage | Scope | Status |
|---|---|---|
| 1 | Audit only: this section, no code changes | done |
| 2 | Algorithmic + memory: `cleanParty` cap and `partyFromRun` guard, `Core.inputSignature` + `Core.needsFullSnapshot` with tests, single-pass `fafnirFlameFrame`, loop-built projectile trail, guest snapshot reuse (players array, same-key boss, enemies by id, `dashDir`, reusable entity buffers), defensive snapshot defaults | done (`4ee351b`) |
| 3 | Resource + async: cache DOM refs in `audio.js` `syncPanel`/`initVolumeControls`, track host close timers in `net.closeTimers` and clear in `destroyPeer()` | done (`cbe14fd`) |
| 4 | Code quality: split `applySnapshot`, `onHostData`, `guestSendInput`, `setSavedName`; `safeSend` / `sendGuest`; `hideBoonHud`, `applyFreshSaga`, `NAME_INPUTS`, `runRowHtml`/`runPartyHtml`; remove duplicate `IB.BOSS_PAL` assignment; name `fxart.js` tint table; rename `bindVolumeSave`; JSDoc on new helpers; keep remaining large dispatch functions documented | done (`ae3fb26`) |
| 5 | Tests: new unit / edge / integration / static checks, coverage, perf budgets, browser malformed-snapshot and co-op checks | done (`49e607c`) |
| 6 | Docs: README usage/test count, ARCHITECTURE diagram and wire format, API (`inputSignature`, `needsFullSnapshot`, snapshot/input rates, data structures), CHANGELOG, CONTRIBUTING/STYLE notes if needed; final browser verification and release | done (docs commit after `49e607c`; see B11) |

## B10. Risks and guardrails

- No visual, timing, balance, colour, HUD-size or layout changes; extracted drawing code must produce the same calls in the same order.
- Snapshot reuse must keep identical field values and reset any reused object field that the host omitted (compact vs full fields: `up`, `pk`, `uc` are only changed when present).
- Any change to the wire format is additive only; old behaviour for solo saves and old run records stays.
- Each stage is committed on its own so the game can be checked at every point; browser checks run after each stage at both widths, with a two-context co-op run.
## B11. Results (completed 2026-12-27)

### Commits

| Stage | Commit | Summary |
|---|---|---|
| 1 | `a144c00` | Audit only: Part B findings, baseline measurements and plan |
| 2 | `4ee351b` | Algorithmic and memory work (`cleanParty`, `partyFromRun`, `Core.inputSignature`, `Core.needsFullSnapshot`, snapshot reuse, trail loop, single-pass flame) |
| 3 | `cbe14fd` | Resource and async cleanup (audio DOM cache, tracked close timers) |
| 4 | `ae3fb26` | Code quality and formatting (split functions, lookup tables, DRY helpers, `safeSend`/`sendGuest`, duplicate palette export, named tint table, JSDoc) |
| 5 | `49e607c` | Tests (boundary, integration, perf and static wiring/security checks, `cleanParty` finite damage) |
| 6 | docs commit on top of `49e607c` | Documentation refresh and final results |

### Findings closed

| ID | Result |
|---|---|
| B01 | Closed in stage 4: `applySnapshot` split into meta, players, boss, enemies, entity-list mappers, events and `SNAPSHOT_SCREENS` handlers; top-level decisions 128 → 6. |
| B02 | Closed in stage 4: `onHostData` split into `hostHandleJoin/Input/Pick/Name/Class/Bye` with `HOST_HANDLERS`, `rejectFullConn`, `rejectGuestName`, `replaceStaleConn`, `refreshLobbyStatus`; decisions 48 → 8; dead non-lobby branch in the class handler removed. |
| B03 | Closed in stage 4: `setSavedName` split into `nameDraftAllowed`, `syncNameFields`, `applyLocalName`, `updateGuestRoster`; decisions 26 → 8. |
| B04 | Closed in stages 2 and 4: `guestSendInput` split into `guestCanSend`, `guestUpdateAim`, `buildGuestInput`, `guestInputDue`, `guestInputUrgent`; signature uses `Core.inputSignature`; decisions 29 → 8. |
| B05 | Closed in stages 2 and 4: `Core.needsFullSnapshot` + `FULL_SNAP_MS = 1000` + `hasOpenGuest()`; decisions 15 → 8. |
| B06 | Closed in stage 2: player/enemy buffer swap, player and `dashDir` reuse, same-boss reuse, enemies by id + kind, entity buffers refilled in place. Browser checks confirmed identical object references across snapshots. |
| B07 | Closed in stage 2: `snapProjectile` builds the last six trail points in one loop (no `slice`/`map`). |
| B08 | Accepted: `structSigNow` stays a simple string builder at 20 Hz; bounded and documented in `docs/API.md`. |
| B09 | Closed in stage 2: `fafnirFlameFrame` recolours and counts in one pixel pass; static test enforces one `for` loop. |
| B10 | Closed in stage 4: duplicate `IB.BOSS_PAL` assignment removed (single export; static test); `STRONG_TINT` table named in `fxart.js` and documented. |
| B11 | Closed in stage 2 (code) and stage 5 (tests): cap checked before push; 0, negative and `NaN` caps return `[]`; fractional caps round down; non-finite damage becomes 0. |
| B12 | Closed in stage 2/5: `partyFromRun` tolerates a malformed `board.players` and non-object entries; edge tests added. |
| B13 | Closed in stage 3: `#volPanel`, `#menu`, `#pause` cached in `initVolumeControls()`; `syncPanel` has no `getElementById` (static test). |
| B14 | Closed in stage 4: all sends use `safeSend(conn, msg)` or `sendGuest(msg)`; static test enforces one `conn.send` call site (inside `safeSend`). |
| B15 | Closed in stage 3: `closeConnSoon` records timers in `net.closeTimers`; `destroyPeer` calls `clearCloseTimers`. The 0 ms blur timer stays a one-shot UI callback. Browser test with a fake delayed close confirmed `pending: 1 → 0` and no close after teardown. |
| B16 | Closed in stage 4: `hideBoonHud()` shared by `clearPartyRunState` and `showEndScreen`. |
| B17 | Closed in stage 4: `applyFreshSaga()` used by `resetSagaProgress`, `hostOpen`, `startGame` (host) and `onNewCycle` (host). |
| B18 | Closed in stage 4: `game.js` `initVolumeControls` renamed `bindVolumeSave()`, JSDoc added; `audio.js` keeps `initVolumeControls`. |
| B19 | Closed in stage 4: `NAME_FIELDS` hoisted; `renderRunBoard` split into `runRowHtml`, `runNameCell`, `runPartyClasses`, `runPartyHtml`. |
| B20 | Closed in stage 2: `snapList`, `dd` and `tr` defaults. Browser checks in stages 2, 3 and 5 and the final run sent snapshots with `ps: null`, `dd: 'bad'`, `tr: 'bad'` and null list entries: no throw, players restored (2), state stayed `playing`. |
| B21 | Verified safe (stage 5 static test checks `escapeHtml` on member and class names and palette-only accent colour); inline accent kept to leave the look unchanged. |
| B22 | Verified and documented: urgent taps/dashes bypass the rate cap by design; held input is change-detected with a 200 ms heartbeat; no timer drives input. |
| B23 | Closed in stage 6: README usage/test count, `docs/API.md`, `docs/ARCHITECTURE.md`, `CHANGELOG.md`, `docs/STYLE.md`, `CONTRIBUTING.md` and this section updated; module file headers converted to `@file` JSDoc blocks. |

### Complexity (same heuristic as B4)

| Function | Before | After | Lines after |
|---|---:|---:|---:|
| `applySnapshot` | 128 | 6 | 18 |
| `onHostData` | 48 | 8 | 8 |
| `guestSendInput` | 29 | 8 | 19 |
| `setSavedName` | 26 | 8 | 19 |
| `hostSendSnapshot` | 15 | 8 | 17 |
| `renderRunBoard` | 9 | 3 | 9 |

New split helpers under 10: `hostHandleJoin` 8, `hostHandleInput` 9, `hostHandleName` 3, `hostHandleClass` 4, `guestInputDue` 3, `guestUpdateAim` 5, `runRowHtml` 7, `runNameCell` 3, `runPartyHtml` 2, `publishLobbyClass` 7, `pickLobbyClass` 5, `applyLocalName` 9, `updateGuestRoster` 7, `applyFreshSaga` 1, `hideBoonHud` 3, `safeSend` 3, `closeConnSoon` 2, `hasOpenGuest` 5, `applySnapshotScreen` 2.

Remaining functions above 10 at the end of Part B: **62 of 359** (baseline 66 of 283; the new count includes the new single-purpose helpers). New helpers above 10 were single-purpose wire mappers where inline defaults and `||` / `?:` inflate the heuristic: `applySnapshotPlayers` (51, 53 lines), `applySnapshotTelegraphs` (17), `applySnapshotEnemies` (14), `applySnapshotMeta` (13), `applySnapshotBoss` (11). They are safe and readable; split further only when changing them. Old dispatch and gameplay functions left as follow-up by that pass included `endGame` 36, `applyGuestFx` 32, `hurtPlayer` 30, `hitBossWithMelee` 29, `hitEnemyWithMelee` 28, `startGame` 28, `syncHudCentre` 26, `syncHud` 22, `handleGuestData` 22. Part D later split six of the old dispatch exceptions (`bindEvents`, `onKeyDown`, `updatePlayer`, `updateBoss`, `updateEnemies`, `renderUpgradeScreen`); see Part D for the current 61 of 545 count.

### Tests and coverage

- `npm test`: **63 tests pass, 0 fail** — `tests/core.test.cjs` 47, `tests/perf.test.cjs` 5, `tests/ui.test.cjs` 11.
- `npm run test:coverage`: 47 core tests; `js/core.js` **100 % lines, 94.01 % branches, 100 % functions** (from 99.82 % / 92.13 % / 100 % before stage 5). Remaining uncovered branches are defensive fallbacks (for example non-positive refresh, odd caps, non-finite inputs).
- All 44 existing tests stayed green at every stage (48 after stage 2, 63 after stage 5).
- New coverage: `weightedPick` roll-equals-total fallback, `cleanParty` cap/non-finite boundaries, malformed party boards, `inputSignature` normalisation, `needsFullSnapshot` boundaries, over-cap party record integration, rejected saved-name flow, unknown states for `canChangeClass`, muted/pause precedence for `volumePanelKey`, null/odd helper inputs, 200k-call perf budget for the two new co-op helpers, and static wiring/security checks.

### Browser verification

Local server, cloud Chromium, cache-busting URL, clean console. After every stage: 1280×720 desktop solo and two-context co-op (host + guest in separate contexts), and 844×390 touch solo.

| Case | Before (B5) | Final (stage 6) |
|---|---|---|
| Solo desktop | 187 frames / 3.12 s, 60.0 fps, p95 16.7, max 16.8, 0 > 20 ms | 192 frames / 3.21 s, 59.8 fps, p95 16.8, max 16.8, 0 > 20 ms |
| Solo phone (touch hold) | 175 / 2.93 s, 59.7 fps, p95 16.8, max 33.3, 1 > 20 ms | 180 / 3.01 s, 59.8 fps, p95 16.8, max 16.8, 0 > 20 ms; scrollY 0, page height 390 |
| Co-op desktop host | 198 / 3.65 s, 54.2 fps, p95 33.3, max 50.0, 20 > 20 ms | 191 / 3.20 s, 59.6 fps, p95 16.8, max 33.3, 1 > 20 ms |
| Co-op desktop guest | 194 / 3.70 s, 52.4 fps, p95 33.4, max 49.9, 26 > 20 ms | 191 / 3.21 s, 59.5 fps, p95 16.7, max 33.3, 1 > 20 ms |

Per-stage co-op probes (host / guest fps): stage 2 59.2 / 59.5, stage 3 60.0 / 59.8, stage 4 60.0 / 59.4, stage 5 59.8 / 59.2, stage 6 59.6 / 59.5. All stages had clean consoles and no page errors.

Behaviour checks at both widths and in co-op:

- **Solo desktop and phone:** start, move, attack, pause/resume; pause screen has 0 class cards; desktop pause shows the volume panel, phone pause keeps its existing hidden state; SOUND off hides the panel and SOUND on brings it back; phone has no scroll and touch movement works.
- **Co-op:** host/guest names (`RAGNAR`, `FREYA`), guest jump-in class picker, lobby class change to Sigrún updates the host roster (`cl: 'sigrun'`), lobby name change to `BRYNJA` updates the host roster, start raid with 2 players, both moving and attacking; player and enemy object identity preserved across snapshots; malformed snapshots ignored without throwing and state restored; host pause shows the guest pause screen (`.pause-card.guest`, 0 class cards), resume returns both to `playing`; host menu exit returns both to menu with `conns: 0`, `closeTimers: 0`.
- **Boss colours and HUD:** Syldr colour `#b45cff` on host and guest, Fáfnir colour `#d62828` on host and guest, both matching `IB.BOSS_PAL`; the guest reuses the Fáfnir boss object across snapshots; charge ring, party HUD, stage banner and boss HUD screenshots show no visual change.
- **Leaderboard flow (stage 5):** forced co-op loss recorded one run on the host only (`party`: RAGNAR bjorn 0 dmg, FREYA astrid 0 dmg), guest wrote no run; end screens appeared on both; ledger rendered `WARBAND`, `PARTY OF 2`, 2 member rows; leave/back returned both to the menu with a clean console.
- **Volume panel rule:** verified on menu, pause, SOUND off/on, desktop and phone; `syncPanel` no longer performs DOM lookups.

### Residual follow-ups

- Single-purpose snapshot mappers above 10 decisions (`applySnapshotPlayers` 55, `applySnapshotEnemies` 15, `applySnapshotBoss` 11 after Part D; `applySnapshotTelegraphs` and `applySnapshotMeta` are now under 10) are readable and tested in the browser; split them only if they need changes.
- The old dispatch/gameplay functions left by Part B were followed up in Part D: six were split under 10 decisions and the remaining 61 functions above 10 are listed there.
- `applyVolumes()` still cancels scheduled gain values on each slider input; documented, no issue measured.
- No change to look, gameplay, balance, boss colours, charge HUD size, leaderboard layout, pause rules, wire format or save format. Old saves and old solo run records keep working (covered by `parseSave` tests and browser save flows).

## Part C. 2026-12-28 feature and quality pass

Baseline: Part B end state, 124 tests (69 core, 5 perf, 7 presence, 43 UI),
`js/core.js` 100 % lines / 94.20 % branches / 100 % functions. This pass added
the five requested changes, then read every shipped file, tool, test and
doc, and fixed the findings below. No new runtime dependency was added.

### Features delivered

1. **Airborne projectiles.** `IB.Core.projectileFlight(age, seed)` gives the
   visual `lift` (38–62 px) and shadow scale (0.58–1). `IB.BossFx.drawProjectile`
   and the `IB.Art.drawProjectile` vector fallback draw a soft squashed floor
   shadow at the shot's floor point, then the licensed sprite lifted by `lift`
   with facing from the screen travel angle; trail points are lifted with it.
   Sky-rain `FALL_ART` rotations stay head-first down-travel and get a falling
   shadow that grows as it drops. Combat still reads only the floor point:
   hitboxes, damage, speed, timing, colours and arena size are unchanged.
2. **Sigrún axe candidates.** `tools/make_sigrun_axes.py` builds three
   distinct 90×3250 (50-frame) sheets from the same CC0 Hero Knight 2 frames
   into `assets/sprites/candidates/`: broad bearded, long-handled dane and
   double-bit axes. `shots/sigrun-axe-candidates.png` shows all three side by
   side in the game scene and in a battle pose. The dane axe is recommended:
   long haft, classic Viking silhouette, readable in idle/run/overhead, and
   the slim head suits the lean rune-knight. The live
   `assets/sprites/sigrun.png` hash is unchanged, no runtime file references
   the candidates, and class stats/attacks are untouched.
3. **Pre-boss wave UI removed.** `syncHudCentre` hides the whole centre HUD
   (stage title, wave marker, stage bar, trial line) while `stageActive`;
   pre-boss stages no longer queue a HARD WAVE banner or intro popup. Boss
   intro banner, boss popup title/bar/trial line and PvP rival bar stay.
4. **Boss death anchor.** Skarn's death frames sat low in their 74×160 source
   cells (bottom row ~160 vs idle ~67). `tools/build_sprites.py` shifts them
   into the 60×162 sheet cells by `(-4, -93)` and records
   `"nudges": {"death": (4, 93)}` in Skarn's spec; the shipped sheet's idle and
   death feet all end at row 66–67. `IB.Art.drawBoss` now translates once to
   `(b.x, b.y)` with no dying `xOff` hop/sway. All ten bosses were rendered at
   a fixed point through `dieT` 0 → 0.9 and their bounding boxes stayed
   centred on that point.

### Findings fixed (quality, performance, security, resources)

| ID | Area | Fix |
|---|---|---|
| C01 | Memory | `IB.Sprites` tint and rim caches bounded to 400 entries (oldest evicted); boss attack frame variants precomputed per sheet instead of rebuilt every draw. |
| C02 | Memory | `js/enemyart.js` `liveAnim()` fills one scratch object instead of allocating per enemy per frame; health-bar gradients cached per canvas context by kind/colour. |
| C03 | Memory/resources | `js/audio.js` clears pooled raw buffers after decode and disconnects one-shot and outgoing music nodes on `ended`. |
| C04 | Robustness | `Core.safeColor` allows only hex colours; `formatScore` rounds and returns `'0'` for non-finite input; `cleanPlayerName` rejects negative/NaN/0 caps; `parseSave` falls back to 10 for invalid `bossCount`; `partyFromRun` uses a separate damage map and tolerates malformed boards; boon-scale helpers tolerate bad `upgrades`/`power`. |
| C05 | Security (XSS) | Guest wire data passed through `finiteOr`, `sanitizeBoardRow`, `sanitizeBoard`, `sanitizeRoster`, `sanitizeEndInfo`; snapshot `st` validated against `SNAPSHOT_SCREENS`; every roster/party/upgrade/ledger colour goes through `Core.safeColor` before an inline style sink. |
| C06 | Concurrency/teardown | Host closes the socket after a `bye`; guest destroys PeerJS when the host leaves a duel or times out (7 s); guest combat timers only advance while `game.state === 'playing'` (host pause freezes them). |
| C07 | Security/tooling | `tools/post_discord.sh` sends `payload_json` with `allowed_mentions: {"parse":[]}` (Discord multipart requires nested JSON in `payload_json`; the earlier plain form-string got HTTP 400) and attaches `files[0]`; `tools/browser-perf.js` guards invalid/empty samples; `tools/build_sprites.py` writes `sprites_manifest.json` under `OUT`; `js/vendor/peerjs.LICENSE.txt` added and credited. |
| C08 | Accessibility | Viewport no longer blocks pinch zoom; pause/touch buttons have explicit `type="button"`; hidden HUD pause button leaves tab order; SOUND/BLOOD toggles keep stable names with `aria-pressed`. |
| C09 | Dead code/quality | Removed dead `hudCache` fields (`bossPhase`, `stagePct`, `wave`), dead `xOff`/`yOff` in `drawBoss`, unused `fxart.glow()`; refreshed stale `syncHudCentre` docstring; fixed missing checks in party/board helpers. |
| C10 | Tests | 136 tests (core 73, perf 6, presence 9, UI 48); core coverage 100 % lines / 94.80 % branches / 100 % functions. Added core edge tests, projectile shadow spec tests, flight/safeColor perf budget, presence error/timeout/in-flight/late-reply tests, Sigrún candidate hashes + live hash + hit-flash frame 38 pixel test, Skarn RGBA PNG feet-anchor decoder test, charge cache eviction VM test, wire-sanitising and hardening static checks. |
| C11 | Docs | README gameplay/architecture/testing examples, CHANGELOG entries and security/breaking notes, API helpers and fixed malformed `isMuted()` row, ARCHITECTURE true script load order and projectile/boss/candidate notes, CONTRIBUTING/STYLE owner-name and test rules, this Part C. |

No new helper exceeds the 10-decision target: `finiteOr`, `safeColor`,
`projectileFlight`, `liveAnim`, `healthBarGradient`, `sanitize*` and
`drawProjectileShadow` are simple guard/loop helpers. The legacy functions
that pass left above 10 were not rewritten in Part C because that pass was
scoped to the feature fixes; Part D then split six of them (`bindEvents`,
`onKeyDown`, `updatePlayer`, `updateBoss`, `updateEnemies`,
`renderUpgradeScreen`) with behaviour tests and records the current 61 of 545
remaining functions.

### Local browser verification (desktop + phone, clean console)

Desktop 1280×720, isolated context, cache-busted local preview:

- Pre-boss stage: `state: playing`, `stageActive: true`, `stageWave: 0`,
  3 foes, centre HUD hidden, no banner, no boss. Screenshot
  `shots/local-stage-nohud.png`.
- Projectiles: 3 real sprite sheets drawn, shadow + lift visible
  (`shots/local-projectiles.png`; crop inspection confirmed floor shadows at
  all three shots, shrinking with age).
- Boss arrival (`beginBossFight(0)`): centre HUD visible, boss `skarn` in
  `intro`, title `SPAWNING · IMMUNE TO DAMAGE`, banner `THE ASHEN PIT`.
  Screenshot `shots/local-boss-hud.png`.
- Sigrún charge: holding J 1.15 s gives `charging: true`, `chargeT: 0.96`
  (full), `chargeReadyT: 0.10`, stamina 74.87, bright glow visible in
  `shots/local-charge.png`; release clears `charging`.

Phone 844×390 (landscape, touch, isolated context): body `.touch`, touch UI
visible, centre HUD hidden, `scrollY 0`, scrollHeight 390 = innerHeight;
tapping AXE starts a light attack (`type: 0, charge: 0`); holding AXE 1.1 s
reaches `chargeT: 0.96`; release produces `charge: 2` (full charged chop) and
clears charging; pause shows the pause screen and hides touch UI. Screenshot
`shots/local-phone.png`. Zero console errors or page errors in both contexts
(apart from the filtered local Cloudflare beacon request).

### Audit follow-up (single audit pass)

A single independent audit read the changed code, checked the live site at
desktop width, reran the 134-test suite and compared the candidate sheets
frame by frame. Its worthwhile findings were fixed in a follow-up commit:

- **Charge cache bound:** callers used to pre-insert `null` placeholders in
  `tintCache`/`rimCache` before `cacheStore`, so the new key already existed
  and eviction never ran on a new 401st key. The placeholders are removed and
  a behavioural Node test loads `js/sprites.js` in a VM, draws 410 distinct
  charge colours and checks old canvases are released and live canvases stay
  at or below 800 (400 tint + 400 rim).
- **Sigrún hit-flash frame 38:** the old candidate left frame 38 (the white
  hit flash) unchanged, so it still showed the sword silhouette. The tool now
  builds frame 38 from frame 39's pose with the candidate axe applied, then
  washes it to a full white silhouette. Only frame 38 changed in each sheet;
  the other 49 frames are byte-identical. A PNG pixel test checks frame 38's
  mask differs from the live sword sheet by at least 20 pixels and stays all
  white.
- **Projectile shadow allocation and duplication:** the shadow radius/alpha
  formula now lives once in `Core.projectileShadowSpec(radius, age, seed)` and
  both render paths call it. `IB.BossFx.drawProjectileShadow` paints one
  pre-rendered 64×64 soft shadow stamp with `drawImage` (no per-shot radial
  gradient), and the main projectile glow gradient is cached per canvas
  context/colour/radius. The README's broad "no per-frame allocations" claim
  was replaced with the accurate "buffers, gradients and scratch objects"
  wording.
- **Stale docs:** `CONTRIBUTING.md` now states 136 tests and 94.80 % core
  branch coverage, matching the suite (README updated too).
- **Deliberately not done in Part C:** the large legacy dispatch/gameplay
  functions were not rewritten under that pass; Part D followed up with the
  six documented exceptions and behaviour tests. The game still stays in one
  `js/game.js` shell; splitting HUD/transport modules is the recommended next
  structural pass.

### Live verification (GitHub Pages)

Game code deployed in `3053765`; docs/screenshot notes and the Discord
`payload_json` fix followed in `c0edcd5`, `076bede` and `a54139d`, and the
audit fixes above in the final main commit. GitHub Pages reported `built` for
each deployed commit; live hashes were checked again after the final deploy.
SHA-256 of the live `index.html`, `style.css`, `js/core.js`, `js/game.js`,
`js/art.js`, `js/fxart.js`, `js/enemyart.js`, `js/audio.js`, `js/sprites.js`,
`assets/sprites/skarn.png`, `assets/sprites/sigrun.png` (unchanged
`5a982b6...`), `assets/sprites/candidates/sigrun_axe_dane.png` and
`js/vendor/peerjs.LICENSE.txt` all matched local files. Zero console errors or
page errors in every desktop, phone, co-op and PvP live check. Live
screenshots are in `shots/live-01…09-*.png`.

Desktop 1280×720 live checks:

- Pre-boss stage: `state: playing`, `stageActive: true`, `stageWave: 0`, 3
  foes, `centerHidden: true`, no banner, no boss -> `live-02`.
- Projectiles: 3 real sprite sheets loaded and drawn, shadows and lift visible
  -> `live-01`.
- Boss arrival: centre HUD visible, `SKARN THE BONECRUSHER`, title
  `SPAWNING · IMMUNE TO DAMAGE`, banner `THE ASHEN PIT` -> `live-03`.
- Skarn death at fixed `(640, 480)`: pixel-diff bounding boxes over dieT
  0, 0.2, 0.45, 0.7, 0.9 all end on the same ground row `y1 = 505`, X centre
  634–647 (falling pose shift only), never jumping away -> `live-04`.
- Class lock after reload: `runActive: true`, all 4 class cards disabled,
  Sigrún marked on/LOCKED IN, END CURRENT RUN visible -> `live-06`.
- END CURRENT RUN confirm opens `END CURRENT RUN?` -> `live-07`; confirming
  clears `runActive`, cycle to 1, bosses and boons to 0, hides the button and
  unlocks all 4 cards while seeded best (`777`) and leaderboard (1 run) stay.
- Charge glow on a fresh run after ending: `charging: true`, `chargeT: 0.96`
  (full), `chargeReadyT: 0.12`, stamina 75; release gives `attack.charge: 2`
  -> `live-05`.

Phone 844×390 (landscape, touch) live checks:

- Stage: `.touch`, touch UI visible, centre HUD hidden, `scrollY 0`, scroll
  height 390; tap AXE gives light hit (`type: 0, charge: 0`); hold 1.12 s
  reaches `chargeT: 0.96`, release gives `charge: 2`; screenshot `live-08`.
- Reload with active run: all 4 cards disabled, END CURRENT RUN visible
  (`live-09`), confirm opens and clears/unlocks with scroll still 0.

Online live smoke (separate browser contexts, public PeerJS broker):

- Co-op: host room created, guest joined by code, lobby showed both classes,
  host started raid, both screens `playing` with 2 players, pre-boss centre HUD
  hidden on both; host moved x 640 → 810 and guest saw host at 810; zero
  errors.
- PvP: host created duel room, guest joined, lobby showed `PVP DUEL 1V1` /
  `START THE DUEL`, match started with 2 players in arena 0, both centre HUDs
  showed `PVP DUEL · 125 / 125 HP`, `pvp: true` on both, solo `runActive`
  stayed false; zero errors.

### Remaining trade-offs after Part D

- The six legacy dispatch/gameplay exceptions named in Part C were split into
  helpers under 10 decisions in Part D; the current remaining list (61 of
  545 functions above 10) and why are in Part D.
- Guest snapshot wrapper objects for pickups/telegraphs/rings/projectiles/
  bursts/texts are now pooled and reused in Part D (double buffers plus free
  pools), so the 20 Hz snapshot no longer allocates new wrappers per item.
- The presence Worker was hardened and covered by tests in Part D; its
  deployed copy was left alone because a live test or redeploy is outside
  this workspace.
- Still open: all ten arena canvases are prebuilt at boot (bounded, prevents a
  first-frame hitch), and `js/game.js` remains one shell. See Part D.
- The live Sigrún sprite now uses the double-bit axe (see Part E); the bearded
  and dane candidate sheets stay previews only.

## Part D. 2026-12-28 legacy refactor, snapshot pooling and Worker pass

Baseline: Part C final state. This pass keeps all features, balance, art,
audio, save format and wire format the same. The live Sigrún sprite and the
three axe candidate sheets in `assets/sprites/candidates/` were untouched in
Part D (the double-bit swap followed in Part E).

### Legacy functions rewritten (exception list updated)

- `bindEvents`: 1 decision (was 98). Listener wiring is split into named
  binders (`bindKeyboardAndMouse`, `bindPrimaryMenuButtons`,
  `bindDuelResultButtons`, `bindEndRunButtons`, `bindLobbyScreenButtons`,
  `bindPauseAndEndButtons`, `bindDocumentClickBlur`, `bindPageHide`,
  `bindTouchJoystick`, `bindTouchAttackButtons`, `bindNameInputs`).
- `onKeyDown`: 8 decisions (was 89). Key handling is split into guard and
  screen helpers (`handleTextFieldKey`, `handleLeaderboardKey`,
  `handleDuelEndKey`, `handleGuestPauseKey`, `handleUpgradeChoiceKey`,
  `handleNonPlayingKey`, `handlePlayingRepeat`, `handlePlayingKey`).
- `updatePlayer`: 5 decisions (was 70). Simulation is split into
  `tickPlayerTimers`, `updatePlayerAim`, `updatePlayerBlock`,
  `advancePlayerAttack`, `stepPlayerChargeInput`, `regenPlayerStamina`,
  `updateDashMotion`, `updateWalkMotion` and their small helpers.
- `updateBoss`: 5 decisions (was 42). State machine steps are
  `tickBossTimers`, `updateBossIntro`, `updateBossIdle`, `updateBossCast`,
  `updateBossRecover`, `updateBossBreath`, `updateBossDying`,
  `tryStartPendingRage`.
- `updateEnemies`: 2 decisions (was 38). Per-foe work is split into
  `updateEnemy`, `tickEnemyTimers`, `advanceEnemySpawn`,
  `updateEnemyCombat`, `steerMeleeEnemy`, `steerRangedEnemy`,
  `moveEnemyBySteer`, `separateEnemy`, `enemyStartMelee`, `enemyStartShot`,
  `enemyFireShot`.
- `renderUpgradeScreen`: 5 decisions (was 40). Markup is built by
  `upgradeRenderStateKey`, `renderUpgradeHeader`, `renderUpgradeOptions`,
  `renderUpgradePicks`, `renderUpgradeBoard`, `renderUpgradeHint`.
- All six names are removed from the exception lists. A new structural test
  in `tests/refactor.test.cjs` asserts every rewritten function and every
  extracted helper has fewer than 10 decisions.

The current heuristic count (same measure as Part A) is **61 of 545 named
functions above 10**. Reasons the rest remain: this pass was scoped to the six
documented exceptions; the largest untouched functions are legacy monoliths
whose rules are already covered and whose split would add regression risk
without a measured problem — `guestLocalUpdate` 61 (guest prediction loop),
`applySnapshotPlayers` 55 (wire field copy with inline defaults),
`endGame` 42, `startGame` 37, `applyGuestFx` 34, `syncHud` 32,
`handleGuestData` 31, `syncHudCentre` 31, `hurtPlayer` 30,
`hitBossWithMelee` 29, `hitEnemyWithMelee` 28, `updateArena` 28. The other 49
are 11–24 decision single-purpose handlers, HUD builders, net setup and
snapshot mappers; they are readable and covered by the browser/static tests,
so they are left for a future pass that changes them.

### Guest snapshot object reuse

- Pickups, telegraphs, rings, projectiles, bursts and texts now use double
  buffers plus free pools: `snapPickupBufs`/`snapPickupFree`,
  `snapTelegraphBufs`/`snapTelegraphFree`, `snapRingBufs`/`snapRingFree`,
  `snapProjectileBufs`/`snapProjectileFree`, `snapBurstBufs`/`snapBurstFree`,
  `snapTextBufs`/`snapTextFree`, and `snapTrailPointFree` for trail points.
- `takeSnapItem` reuses a pooled object (or allocates only on first use) and
  `releaseSnapTail` returns the unused tail after a shorter snapshot. Live
  lists hold only live objects, both buffers hold only live references, and
  rings clear `hitIds` in place. `snapDirForTelegraph` keeps one reusable
  `lineDir` vector per telegraph across line/cone shape flips.
- `tests/refactor.test.cjs` runs 120 snapshots with counts cycling through
  5/2/0/4/1/3 plus null entries and non-array inputs, asserting live lengths,
  buffer totals and that the distinct wrapper/trail-point object sets stay
  bounded by the largest live count; a reset to five proves every wrapper is
  reused from the existing set.

### Tests and coverage

- `node --test tests/*.test.cjs`: **147 tests, 147 pass, 0 fail** (at the end
  of Part D) — core 73, perf 6, presence 12, UI 48, refactor 8.
- `npm run test:coverage`: 73 core tests; `js/core.js` 100 % lines, 94.80 %
  branches, 100 % functions (unchanged).
- `tests/refactor.test.cjs` (new) proves the refactors keep behaviour: class
  attack shapes/damage/timing/charge tiers/counters, charging hold/release/
  fade/out-of-breath/stamina/block/dash, boss intro/idle/cast/recover/rage/
  breath/dying timing and anchored position, enemy spawn order/hard wave/
  timers/melee and ranged steering/shots/separation, upgrade buying/
  co-op sync/guest refusal/solo save/practice no-save/auto-pick rules, and
  keyboard repeat/action guard `preventDefault` rules (`handlePlayingRepeat`
  no longer swallows held Shift, matching the pre-refactor rule).
- Presence Worker V8 coverage through `tests/presence.test.cjs`: **73/73
  ranges and 11/11 functions** (`NODE_V8_COVERAGE` on the exact worker source
  loaded as a temporary `.mjs`). All tests use one imported worker module;
  per-database `WeakSet`/`WeakMap` state keeps separate fake D1 databases
  isolated. New cases cover malformed/negative/fractional count rows and the
  worker hardening (early `content-length` 413 before reading the body, body
  stream failure -> 400, 256 UTF-8 byte cap enforced with `TextEncoder` so
  multi-byte bodies cannot slip under the code-unit check, method/path
  separation, per-database schema/cleanup, `nosniff`, `__test` helpers, odd
  cleanup intervals).
- Worker deployment: the deployed Worker was **not** redeployed. The live
  endpoint is reachable, but the hardened code can only be live-tested after
  a redeploy, so per the request its deployment was left alone; hardening and
  coverage are local-only. The browser client continues to be tested for
  HTTP, JSON, network, timeout and late replies.

### Live verification (GitHub Pages)

Deployed build checked on `https://campbellohlsen.github.io/ironblood-game/`
with cache-busting query. Live SHA-256 matched local files for `index.html`,
`style.css`, `js/game.js`, `js/core.js`, `js/presence.js`, `js/art.js`,
`assets/sprites/sigrun.png` (unchanged `5a982b67...` at the end of Part D;
swapped to the double-bit sheet in Part E) and the three axe candidate sheets
(unchanged `13837e42...`, `faeb3652...`, `1147a1e6...`); zero console or page
errors in every check.

**All ten boss deaths, desktop 1280×720 and phone 844×390 touch.** On the live
page each boss was created with `makeBoss`, placed at a fixed death point
`(640, 455)`, killed with `killBoss()` and advanced through the live
`updateBossDying` animation to `dieT = 0.85` (before the finisher); `b.x` and
`b.y` were checked every 1/60 s step and never changed (`moved: false` for all
ten). The live `Art.drawBoss` path was rendered on a transparent probe canvas
at `dieT` 0, 0.2, 0.45, 0.7 and 0.9 and the opaque bounding box measured:
every boss kept a constant ground row across all samples, and the horizontal
centre stayed within the death pose (largest shift 40.5 px, Níðhöggr).

| Boss | Ground row (all samples) | Centre range (px) | Desktop shot | Phone shot |
|---|---:|---:|---|---|
| Skarn | 481 | 633.5–647 | `live-death-01-skarn.png` | `live-death-phone-01-skarn.png` |
| Syldr | 471 | 628–646 | `live-death-02-syldr.png` | `live-death-phone-02-syldr.png` |
| Vargr | 483 | 651.5–670 | `live-death-03-vargr.png` | `live-death-phone-03-vargr.png` |
| Fáfnir | 488 | 639.5–642 | `live-death-04-fafnir.png` | `live-death-phone-04-fafnir.png` |
| Mordred | 477 | 600–639.5 | `live-death-05-mordred.png` | `live-death-phone-05-mordred.png` |
| Rán | 473 | 637.5–653 | `live-death-06-ran.png` | `live-death-phone-06-ran.png` |
| Eirvíg | 477 | 639.5–640 | `live-death-07-eirvig.png` | `live-death-phone-07-eirvig.png` |
| The Ironblood | 488 | 639.5–646.5 | `live-death-08-ironblood.png` | `live-death-phone-08-ironblood.png` |
| Hrímgrim | 486 | 639.5–649.5 | `live-death-09-hrimgrim.png` | `live-death-phone-09-hrimgrim.png` |
| Níðhöggr | 490 | 646–686.5 | `live-death-10-nidhogg.png` | `live-death-phone-10-nidhogg.png` |

Phone checks also confirmed the `.touch` layout, touch controls visible,
`scrollY 0`, scroll height 390, viewport 844×390 and canvas box 693.3×390.
The desktop and phone pixel ranges were identical. Sheets:
`shots/live-death-desktop-sheet.png`, `shots/live-death-phone-sheet.png`.
Separately, each boss was advanced through the full live death clock until
`finishBossDeath` fired at 1.55 s: `finisher` became true, the game moved to
`upgrade` for bosses 1–9 and `ended` for boss 10, and `b.x`/`b.y` stayed at
`(640, 455)` on every step; zero console errors.

**Fresh live co-op (host and guest, public PeerJS broker).** Host RAGNAR
created a room, picked Halvar; guest FREYA joined by code, picked Astrið and
saw the 2/4 lobby with `BEGIN THE RAID` disabled for the guest. Host started
the raid; both entered `playing` with two players (`RAGNAR` local on host,
`FREYA` slot 1) and the same stage wave/foes. Host moved right from x 640 to
x 893.7; the guest saw the host at x 893.7 (difference 0). No errors.
Screenshots: `shots/live-coop-host.png`, `shots/live-coop-guest.png`.

**Fresh live PvP (host and guest).** Host RAGNAR created a duel room, guest
FREYA joined by code; lobby showed `PVP DUEL 1V1`, `START THE DUEL` and
`Your rival is here`. Host started the duel; both entered `playing` with
`pvp: true`, two players in arena 0 (Ragnar Bjorn 135 HP, Freya Sigrún
100 HP), `runActive: false`, and the centre HUD read `PVP DUEL 1V1 · BOTH BARS
ABOVE · LAST VIKING STANDING WINS`. Guest moved left from x 830 to x 640.8;
the host-authoritative simulation reported x 640.8 back (difference 0). No
errors. Screenshots: `shots/live-pvp-host.png`, `shots/live-pvp-guest.png`.

**Final deploy note.** All checks and screenshots above were repeated on the
final GitHub Pages deploy after this pass's code, tests and docs commit. Live
SHA-256 of the game files, worker source, tests, docs, Sigrún sprite and axe
candidates matched the committed files; co-op and PvP were fresh rooms on
that final deploy, and the `js/game.js` change since the earlier build was
only the repeated-Shift keyboard guard fix (no visual change).

## Part E. 2026-12-28 charge glow, Sigrún double-bit axe and block ring

Baseline: Part D final state. Every other feature, class stat, attack, balance
number, co-op wire field and the Cloudflare Worker are unchanged. No code or
asset uses the project owner's name in game text, placeholders or tests (the
presence worker test now uses `https://ironblood-game.github.io`).

### Changes

1. **Charge glow.** The giant orb is removed by default (`charge.orbSize`
   fixed constant 0). The normal-stance tint
   and bright rim are toned down (new weights in `js/sprites.js`
   `drawChargeTint`); the vector fallback in `js/art.js` matches. Once the
   charge is full, `spawnChargeParticlesFor` emits small weapon-colour
   particles (3.6–6.4 px, rising and fading) from the player. The 4 s ready
   window and 5 Hz hard flash in the last 2 s are unchanged.
2. **Sigrún double-bit axe.** `tools/make_sigrun_axes.py` now reads the
   original sword sheet kept at `assets/sprites/sigrun_sword_base.png`, writes
   the three candidates, the live `assets/sprites/sigrun.png` (double-bit,
   sha256 `1147a1e6...`) and the class portrait crop
   `assets/classes/sigrun.png` (34×41). All 50 frames have the axe in hand;
   frame 38 is the white hit-flash silhouette built from frame 39. New
   `tools/make_axe_boon_icons.py` builds `assets/icons/boons/axe/
   {whetstone,fury,thirst}.png` (32×32, CC BY 4.0 pixel edits of the pack
   icons); `AXE_BOON_ICONS`/`boonIconSrc`/`boonIconHtml` in `js/game.js`
   select them for Sigrún's axe upgrades/boons only. Class, stats and attacks
   are unchanged.
3. **Blocking.** `Art.drawPlayerShield` and its shield asset path are removed.
   `drawBlockRing` draws a clear ring with a bright front arc at the feet in
   the player's weapon colour (with a dark backing for contrast) for every
   playable class; block mechanics, right-click/touch input and 75% front
   damage reduction are unchanged. The ring colour is the fixed
   `markers.blockColor` constant.
### Tests and coverage

- `node --test tests/*.test.cjs`: **156 tests, 156 pass, 0 fail** — core 73,
  perf 6, presence 12, UI 49, refactor 8, settings 8.
- `tests/settings.test.cjs` covers the fixed `IB.Tune` defaults and every key
  wired to its consumer.
- `tests/ui.test.cjs` (49 tests) adds the live double-bit sheet hash, an
  every-frame axe diff check, the axe boon icon variants and updated charge,
  block-ring, particle and projectile-shadow checks. `js/core.js` coverage is
  unchanged at 100 % lines, 94.80 % branches and 100 % functions.

### Live verification

_Part E baseline was deployed and verified live before Part F; the follow-up
ready pulse and shared leaderboard live checks are recorded in Part F._

## Part F. 2026-12-28 live build, charge-ready sprite pulse and shared online leaderboard

Baseline: Part E final state committed and deployed first to GitHub Pages
main, with build `built` and cache-busted live SHA-256 matching local for
`index.html`, `style.css`, `js/game.js`, `js/settings.js` and `README.md`.

### Changes

1. **Charge-ready sprite pulse.** When the full-charge window opens, the
   player sprite pulses once in its class weapon colour (existing
   `CHARGE_WEAPON` values: Halvar `#cfe4f7`, Astrið `#ffd76a`, Sigrún
   `#ff7a33`, Björn `#ff6a5a`). `Core.chargeReadyFlashAlpha` gives a fast
   quadratic fade (default 220 ms); `Core.chargeReadyFlashStart` makes it fire
   exactly once per charge while the window stays open. `markChargeReady` and
   `advanceChargeReadyWindow` are shared by host simulation, guest local
   prediction and snapshot rebuilds. `chargeStateFor` reports `readyFlash`
   from `charge.readyFlash` and `charge.readyFlashMs`, and `drawChargeTint`
   draws a thick weapon-colour rim plus hot/colour copies on the sprite only
   (no ground circle, orb, pose change or new transform). Charge timing,
   damage, stamina, indicators, block ring and the 5 Hz final-2 s flash are
   unchanged. The ready-pulse values are fixed constants: `charge.readyFlash`
   1 and `charge.readyFlashMs` 220.
2. **Shared online leaderboard.** `presence/worker.js` and `schema.sql` add a
   D1 `runs` table with `GET /leaderboard` (up to 500 runs) and origin-checked
   `POST /leaderboard` (body cap 4096 bytes, sanitised/clamped fields). New
   `js/leaderboard.js` (`IB.Leaderboard`) fetches, posts and merges runs by id.
   `js/game.js` records/posts finished solo and host runs, prefetches on boot,
   refreshes when the board opens and merges shared runs with local runs;
   offline the board shows local runs with the unavailable status. The Worker
   was deployed with the updated schema and verified live.
3. **Boot status fix.** `paintSharedBoard` now updates the ledger status line
   even while the leaderboard is closed, so the boot fetch replaces the
   initial loading text.

### Tests and browser checks

- `node --test tests/*.test.cjs`: **168 tests, 168 pass, 0 fail** — core 75,
  leaderboard 4, ready flash 3, perf 6, presence 14, UI 50, refactor 8,
  settings 8. `js/core.js` coverage: 100 % lines, 95.00 % branches, 100 %
  functions.
- New `tests/readyflash.test.cjs` checks one pulse at ready, none on repeat,
  expiry no refire, reset on a new charge, off at strength 0, `readyFlashMs`
  lengths, all four existing weapon colours, and sprite-only drawing.
- New `tests/leaderboard.test.cjs` checks merging, ordering, reply parsing,
  fetch and submit. `tests/presence.test.cjs` now covers leaderboard routes,
  sanitising, size caps and origin rules.
- Local desktop 1280×720: all four classes pulsed once at ready (peak 1, zero
  by ~0.233 s with 220 ms), released as heavy charged hits, and the fixed
  ready-pulse constants produced the same pulse at default strength. Local
  phone 844×390 touch: all four
  classes pulsed from the STRIKE button and released charged hits. Local
  two-context co-op: the guest's own Sigrún sprite pulsed (peak 1, colour
  `#ff7a33`) with no page errors. Shared board: a run posted from one context
  appeared in a fresh context with empty localStorage; blocking the service
  showed the unavailable fallback.

### Live verification

- Deployed commit `f291939c2dc6db3eec69851c84a4ebe0ff1294e8` (tree
  `f6dc5a5d5055d01adf8ef095de8025994d2843ae`, matching local HEAD) to GitHub
  Pages main. The Pages build for that commit reported `built`, and
  cache-busted live SHA-256 matched local for all 23 changed/new files.
- Live desktop 1280×720 (fresh browser context): all four classes showed one
  ready pulse at the ready moment (peak 1, zero by 0.233 s with default
  220 ms; colours Halvar `#cfe4f7`, Sigrún `#ff7a33`, Astrið `#ffd76a`,
  Björn `#ff6a5a`) and released as heavy charged hits (`charge: 2`);
  screenshot `shots/99-live-ready-desktop.png`. The shared board showed
  `SHARED ONLINE · 5 RUNS` with zero local runs and five rows;
  screenshot `shots/100-live-leaderboard.png`. Console errors: none.
- Live phone 844×390 touch (fresh context): all four classes pulsed from the
  on-screen STRIKE hold and released charged hits; screenshot
  `shots/101-live-ready-phone.png`. The shared status line showed
  `SHARED ONLINE · 5 RUNS` with zero local runs. Console errors: none.
- The same checks passed locally before deploy, plus a two-context co-op
  check where the guest's own Sigrún sprite pulsed (peak 1, `#ff7a33`) with
  no page errors, and an offline fallback check where blocking the service
  showed `SHARED LEDGER UNAVAILABLE — SHOWING SAVED RUNS ON THIS DEVICE`.

## Part G. 2026-12-28 audit round 1: shared state, Worker resources and quality debt

Scope: algorithms, memory, concurrency, resources and data structures first;
then complexity/naming/unused code/DRY/formatting; then tests, coverage,
edge/integration/performance/error handling and OWASP Top 10; then docs. No
gameplay, balance, art, audio, save format or wire format changed, and the
boss under-50 % transformation work was not started.

### Problems found and fixed

1. **Stale shared rows under an offline label.** `refreshSharedBoard()` kept
   the previous `sharedRuns` array when a later fetch failed, so the board
   could show online rows while the status said `SHARED LEDGER UNAVAILABLE —
   SHOWING SAVED RUNS ON THIS DEVICE`. It also left stale rows on a
   synchronous fetch throw or a non-promise return. `sharedBoardOffline()`
   now clears `sharedRuns`, sets state `offline` and repaints. Covered by
   `tests/leaderboard-state.test.cjs` (online → failed fetch → offline empty;
   sync throw and non-promise cases included).
2. **Submit success did not reload the shared list.** `submitSharedRun()`
   merged only the accepted run and forced state `online`. After an offline
   boot, the board showed the new run alone with a count of 1 and lost other
   players' runs. It now adds the accepted run optimistically and calls
   `refreshSharedBoard()`, so the full list and real count return; failed
   submits leave the list alone. Covered by `tests/leaderboard-state.test.cjs`.
3. **Worker read unbounded bodies before enforcing byte caps.** The 256-byte
   presence and 4096-byte leaderboard caps were checked only after
   `await request.text()`, so an upload without `content-length` could be
   buffered in full. `readBodyLimited()` now streams `request.body` through
   `readStreamBody()`, tracks UTF-8 bytes, cancels the reader on the first
   chunk over the cap and returns 413; split multi-byte characters decode
   correctly; a declared oversized body is still refused before reading; a
   broken stream or stream error is 400 `bad_body`. Covered in
   `tests/presence.test.cjs` with an endless stream (cancel called once, lock
   released, two chunks only), the 4096-byte board cap, a valid body split
   into 3-byte chunks including a split `é`, and the `.text()` fallback.
4. **Leaderboard POST read and sanitised up to 500 rows just to count them.**
   `POST /leaderboard` called `listRuns()` (full `SELECT ... LIMIT 500`, JSON
   party parse and sanitising per row) only to return `runs.length`.
   `countRuns()` now runs one `SELECT COUNT(*) AS n FROM runs` aggregate with
   the same malformed-count fallback and the reply stays `{ ok, run, count }`.
   Covered by `tests/presence.test.cjs` (new fake-D1 aggregate query plus
   `countRuns` malformed count cases) and the existing count assertions.
5. **Local run score accepted `Infinity` and did not match the server cap.**
   `cleanRun()` used `Math.max(0, Math.round(Number(r.score) || 0))`, where
   `Infinity` stayed `Infinity` and could win sorting or persist as `null`.
   `cleanRunScore()` now returns 0 for non-finite input and clamps finite
   scores to `0..1e9`, matching the Worker. Covered in `tests/ui.test.cjs`
   (`Infinity`, `NaN`, `1e12`, fractional rounding).
6. **Duplicate boss FX tables (DRY).** `fxFightPlan()` and
   `fxPrewarmPlan()` in `js/core.js` each repeated the ten-boss extra-strip
   map and the `add()` dedupe closure. `FX_BOSS_EXTRA`, `FX_FOE_EXTRA` and
   `addFxPair()` are now shared; the full-plan and per-round tests in
   `tests/core.test.cjs` keep the exact key coverage and bounds.
7. **Per-frame array allocation in PvP host silence checks.** `netTick()`
   called `Array.from(net.conns.values())` every frame during a duel. A
   duel has one rival, so it now walks the map values directly and breaks
   after closing the silent link. No behaviour change.
8. **Bad time input printed `NaN:NaN` or a backwards clock.** `Core.formatTime`
   now treats negative, non-numeric and non-finite input as `0:00` while
   keeping the exact `m:ss` output for valid seconds. Covered in
   `tests/core.test.cjs`.
### Quality, security and coverage notes

- New and split helpers (`cleanRunScore`, `cleanRunId`, `cleanRunName`,
  `cleanRun`, `readStreamBody`, `readBodyLimited`, `bodyChunkBytes`,
  `cancelBodyReader`, `countRuns`, `sharedBoardOffline`, `fallbackCopy`,
  `formatTime`, `addFxPair`) are under 10 decisions by the Part A heuristic.
  Existing larger functions that were touched but not split stay at their
  legacy counts (`netTick` 22, `fxFightPlan` in `core.js` 29,
  `fxPrewarmPlan` 13), alongside the Part D debt (`guestLocalUpdate`, the
  snapshot appliers, the large draw functions and boss art builders,
  `startGame`, `syncHud`, `syncHudCentre`, the melee hit functions and
  `updateArena`).
  Splitting those is still left for a later round because each changes hot
  combat/render code; no unused exports, inline handlers, `eval`, secrets or
  new network endpoints were introduced.
- OWASP checks: shared/remote rows still pass `escapeHtml` and `Core.safeColor`
  on every DOM sink; Worker SQL stays parameterised; origin allow-list checks
  remain on both POST routes; new body streaming enforces byte caps before
  buffering; no credential or webhook value is in the repo; tests use only
  in-world names. Known limits left for a future round: the public
  leaderboard has no rate limit or authentication beyond its origin check
  and byte caps, and the Worker/D1 remain a Freebuff Sites preview deployment
  rather than a separate production environment.- `node --test tests/*.test.cjs`: **170 tests, 170 pass, 0 fail**; `js/core.js`
  coverage 100 % lines, 95.00 % branches, 100 % functions.

### Local checks before deploy

- Browser checks on the local preview host with fresh storage and console/log
  listeners: all four classes started with the right class, weapon and
  player colour; all ten bosses spawned in their five arenas (Skarn/Syldr
  Ashen Pit, Vargr/Fafnir Frozen Pass, Mordred/Rán Drowned Hall,
  Eirvíg/Ironblood Doomspire, Hrímgrimm/Níðhöggr Storm-howe); desktop
  charging held for 1.15 s opened the ready window once (`chargeReadyFired`
  true, `chargeReadyT` 0.93 s, `chargeReadyFlashAt` set); leaderboard opened
  with 5 rows and `SHARED ONLINE · 5 RUNS`; name/class save survived a reload;
  a two-tab co-op room
  reached lobby with `HOST`/`GUEST` and started a two-player stage with the
  guest receiving welcome and players; a PvP room reached lobby with
  `HOST`/`RIVAL` and started a two-player duel with `pvp: true`. Console
  errors and failed requests: none.
- Performance sampling during a live Níðhöggr fight after a 2.5 s warm-up,
  with Canvas 2D draw calls counted by wrapping the context methods and long
  tasks captured with `PerformanceObserver`:
  - 1280×720: 60.4 fps, avg 16.54 ms, p95 16.8 ms, max 16.8 ms, 268.1 draw
    calls/frame, JS heap 14 MB, 0 long tasks.
  - 2560×1440: 60.2 fps, avg 16.62 ms, p95 16.7 ms, max 33.3 ms, 267.1 draw
    calls/frame, JS heap 15 MB, 0 long tasks.
  - Phone 844×390 touch: 60.1 fps, avg 16.64 ms, p95 16.8 ms, max 33.4 ms,
    252.1 draw calls/frame, JS heap 7 MB, 0 long tasks; `.touch` body class,
    touch UI visible with block/dash/attack buttons.

### Live verification (2026-12-28)

- **Deploy:** code commit `04cbd0a15c9b5a3afa2ceb56a0d82d8593c4e2fb` (tree
  `ad255968a8010b727e2e37d761398220f295cea6`) was committed to GitHub Pages
  `main`; the Pages build for that commit reported `built`. Cache-busted live
  SHA-256 matched local for all 16 changed/new files plus `index.html`,
  `style.css`, `js/leaderboard.js` and `js/presence.js` (20/20). The Worker was
  redeployed on Freebuff Sites preview and checked live: `GET /presence`
  answered with a real count, `GET /leaderboard` returned 5 runs with limit
  500, and a 5000-byte POST from the game Origin returned 413 `too_large`.
  A docs-only follow-up commit records this section; the live code and Worker
  are the ones checked here.
- **Live desktop 1280×720:** boot title, all four classes started with their
  class/weapon (Björn unarmed, Astrið spear, Halvar sword, Sigrún axe), all ten
  bosses spawned in all five arenas, the held charge lit the ready window once
  (`chargeReadyFired` true, timestamp set), the shared board showed
  `SHARED ONLINE · 5 RUNS` with 5 rows, name/class save survived a reload. Console errors and failed requests:
  none.
- **Live desktop 2560×1440:** same class/boss/arena coverage, ready charge,
  shared board and save reload. During
  the live Níðhöggr fight: 60.2 fps, avg 16.59 ms, p95 16.7 ms, max 16.8 ms,
  282.5 draw calls/frame, JS heap 7 MB, 0 long tasks. Console errors and failed
  requests: none.
- **Live phone 844×390 touch:** `.touch` body class, touch UI visible for all
  four classes, all ten bosses/arenas, shared board 5 rows online, touch hold
  on the attack button lit the ready window once (`chargeReadyFired` true).
  Console errors and failed requests: none.
- **Live co-op:** two isolated fresh contexts on the live URL created room
  `V4P4G4`, reached the CO-OP RAID lobby with `HOST`/`GUEST`, started with
  both pages in `playing`, 2 players, `stage` true and the guest welcomed.
- **Live PvP:** two isolated fresh contexts created room `F5MW4X`, reached
  `PVP DUEL 1V1` with `HOST`/`GUEST`, started with both pages `playing`,
  2 players and `pvp` true. No console errors or failed requests in either
  room.
- **Screenshot:** `shots/102-live-audit1-leaderboard.png` (live URL,
  cache-busted, 1280×720, `SHARED ONLINE · 5 RUNS`).
- **What is left for round 2:** split the remaining legacy high-decision
  functions listed above, add a rate limit or write key for the public
  leaderboard if spam becomes a concern, and promote the Worker/D1 service
  from the Freebuff Sites preview to a named production environment if
  wanted. No new functional defect remains from this round's checks.

## Part H. 2026-12-28 audit round 2: complexity, leaderboard limits and sweep

### Findings and fixes

- **High-decision functions.** Every remaining named function with 10 or more
  decisions under the Part A heuristic (1 + `if`/`for`/`while`/`case`/`catch`
  + `&&`/`||`/`?`, comments and strings stripped by a proper lexer) was split
  into small internal helpers with no behaviour change: RNG calls, update
  order, DOM order, save keys, wire formats and public globals are unchanged.
  The work covered `js/game.js` (`endGame` and its copy/save/record helpers,
  snapshot appliers, telegraph shapes, boss patterns and UI renderers),
  `js/art.js`, `js/bossart.js`, `js/arenaart.js`, `js/sprites.js`,
  `js/fxart.js`, `js/enemyart.js`, `js/core.js`, `js/audio.js`,
  `js/presence.js`, `js/leaderboard.js`, `js/settings.js` and
  `presence/worker.js` (`sanitizeRun` split into `isRunObject`, `clampedInt`,
  `clampedScore`, `runAtTime` and `sanitizeRun`). New split tests
  `tests/game-splits.test.cjs` (7), `tests/art-splits.test.cjs` (4),
  `tests/boss-arena-splits.test.cjs` (3), `tests/sprite-fx-splits.test.cjs`
  (4) and `tests/small-splits.test.cjs` (3) cover helper behaviour and
  boundaries. `tests/complexity.test.cjs` scans every named function in
  `js/*.js` (except generated data-only `js/enemysprites.js`) and
  `presence/worker.js`: 0 functions at 10 or more decisions (maximum 9).
  Existing UI static assertions were adapted to the new helper structure
  while keeping their checks.
- **Cheap leaderboard spam protection.** The public `POST /leaderboard` route
  now applies limits after the existing Origin allow-list, 4096-byte body cap
  and run-shape checks. Each valid post consumes one slot in a fixed
  10-minute window of 10 per client IP (`CF-Connecting-IP`, 64-character cap,
  fallback `unknown`) in `leaderboard_ips`; each cleaned player name has a
  30-second cooldown keyed lowercase in `leaderboard_names`. Over-limit
  replies are HTTP 429 `{ "error": "rate_limited" }` or
  `{ "error": "name_cooldown" }`. Re-posting the same run id with the same
  cleaned name skips the name cooldown but still consumes an IP slot, so a
  real retry can update its run at once. Accepted posts upsert the run, mark
  the name timestamp, and stale limit rows are deleted at most every 60 s per
  database (`WeakMap`). Malformed stored limit rows reset to a fresh quota or
  do not block the post. `presence/schema.sql` and the Worker's first-request
  schema now hold four tables (`presence`, `runs`, `leaderboard_ips`,
  `leaderboard_names`) and two indexes. `tests/presence.test.cjs` grows to 18
  tests covering the IP window, name cooldown, same-id exemption,
  case-insensitive names, window reset, malformed rows, ordering before the
  limits, cleanup/throttling and streamed oversize requests not touching the
  limit tables. `GET` routes and the game client are unchanged; the local run
  is still saved when a shared post is refused.
- **Code/docs sweep.** `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`,
  `docs/API.md`, `docs/ARCHITECTURE.md`, `presence/README.md`,
  `presence/schema.sql` and the Worker docstrings were updated for the new
  helper boundaries, rate limits, 429 errors, four D1 tables, test counts and
  coverage. `docs/ARCHITECTURE.md` now names the current split helpers
  (`shouldResetSagaOnLeave()`, `applyGuestDuelEnded()` /
  `applyGuestRaidEnded()`, `onPvpGuestLeftMatch()`, `clearPeerTimers()`).
  No real person's name was added to game text or tests.
- `node --test tests/*.test.cjs`: **197 tests, 197 pass, 0 fail** — core 76,
  leaderboard 4, leaderboard state 2, ready flash 3, perf 6, presence 18,
  UI 50, refactor 8, settings 8, art splits 4, boss/arena splits 3, game
  splits 7, small-module splits 3, sprite/fx splits 4, complexity 1.
  `npm run test:coverage`: `js/core.js` 100 % lines, 95.93 % branches, 100 %
  functions.

### Live verification (2026-12-28)

- **Deploy:** local commit `d178cfb0db5f7b816555b6c02e5577ed4e9ade34` (tree
  `2ec64861ef6964fe472d864b8b975c67335ee4cc`) was published as GitHub Pages
  `main` commit `d3de5530753692bb86a063235309111298c0a489`; the Pages build
  for that commit reported `built` at 18:49:02Z. Cache-busted live SHA-256
  matched local for all 31 changed/new files plus `index.html` (32/32).
- **Worker preview:** redeployed through Freebuff Sites preview (request
  `ib-r2-worker-20261228-a1`, succeeded 18:45:08Z) and checked live with the
  game Origin: `GET /presence` 200, `GET /leaderboard` 200 with 5 runs and
  limit 500; a same-id/same-name run update returned 200; a new id with the
  same name returned 429 `name_cooldown`; eight more same-id updates returned
  200; the next valid post returned 429 `rate_limited`; a bad Origin returned
  403 `origin_not_allowed`; a 5000-byte body returned 413 `too_large`. The
  board still had 5 rows after the checks (no new row was created).
- **Live desktop 1280×720:** all four classes started with the right class,
  weapon and player colour (Björn unarmed `#ffb066`, Astrið spear `#b7e36b`,
  Halvar sword `#ffd166`, Sigrún axe `#7fd6ff`). Each held charge fired the
  ready window once (`chargeReadyFired` true, `chargeReadyFlashAt` set,
  `chargeReadyT` 0.73 / 0.58 / 0.42 / 0.20 s) and released as a heavy tier-2
  attack. All ten bosses spawned in their five arenas. The shared board showed
  `SHARED ONLINE · 5 RUNS` with 5 rows. A `SKADI`/Sigrún save survived a
  reload. Clean load: 0 console errors and 0 failed requests. During the live
  Níðhöggr fight: 57.0 fps, avg 17.55 ms, p95 33.2 ms, max 33.4 ms, 293.6
  draw calls/frame, JS heap 19.2 MB, 0 long tasks.
- **Live desktop 2560×1440:** same four-class, ten-boss/five-arena, ready
  charge (Sigrún `chargeReadyFired` true, `chargeReadyT` 0.20 s, heavy tier
  2), shared board (5 rows, `SHARED ONLINE · 5 RUNS`) and save reload.
  Console errors and failed requests: none. During the live Níðhöggr fight:
  57.3 fps, avg 17.45 ms, p95 16.8 ms, max 33.4 ms, 292.2 draw calls/frame,
  JS heap 25.1 MB, 0 long tasks.
- **Live phone 844×390 touch:** `.touch` body class, touch UI visible and
  touch buttons sized (AXE / BLOCK / DASH). All four classes started correctly;
  holding the AXE touch button lit the ready window once for each class
  (`chargeReadyFired` true, `chargeReadyFlashAt` set, `chargeReadyT` 0.73 /
  0.58 / 0.42 / 0.20 s, `.down` and `touchAttack` true while held) and released
  as a heavy tier-2 attack. All ten bosses spawned in their five arenas. The
  shared board showed 5 rows online. The save survived a reload.
  Console errors and failed requests:
  none. During the live Níðhöggr fight: 58.3 fps, avg 17.14 ms, p95 16.8 ms,
  max 33.4 ms, 294.9 draw calls/frame, JS heap 25.1 MB, 0 long tasks.
- **Live co-op:** two isolated fresh contexts created room `B4VK6J`, reached
  `CO-OP RAID` on both (roster `BJORN HOST` / `HALVAR`, guest marked YOU),
  started with both pages in `playing`, 2 players, `stage` true and the guest
  welcomed. No console errors or failed requests.
- **Live PvP:** two isolated fresh contexts created room `MFR7NL`, reached
  `PVP DUEL 1V1` on both (roster `BJORN HOST` / `ASTRIÐ`), started with both
  pages in `playing`, 2 players, `pvp` true, no stage and no boss. No console
  errors or failed requests.
- **Screenshot:** `shots/103-live-audit2-leaderboard.png` (live URL,
  cache-busted, 1280×720, 5 rows and `SHARED ONLINE · 5 RUNS`). There is no
  visual UI change in round 2; the screenshot is used for the Discord audit
  post.
- **What is left:** the Worker/D1 service is still the Freebuff Sites preview
  deployment, not a separate production environment; the Worker/D1 production
  publish item was deliberately left unchanged for this round. The boss
  under-50% transformation work was also left unstarted as requested. No new
  functional defect remains from this round's checks.

## Part I. 2026-12-28 audit round 3: long sessions, all bosses, save/input/network edges and allocation cuts

### Findings and fixes

- **Save failure was silent and multi-tab saves could lose the name.**
  `writeSave()` now returns a boolean, tracks `saveWriteFailed` and shows a
  visible title-screen warning
  (`SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON
  THIS DEVICE.`) while keeping the game playable. A later successful write
  clears the warning. `bindStorageSync()` listens for `storage` events on
  `ironblood.save.v2` and applies another tab's save through the raw
  parse/apply helpers without a reload, preserving the name entered locally.
  The fix was verified live: a patched `Storage.prototype.setItem` quota throw
  left memory at `QUOTA`, disk unchanged and the exact warning on screen;
  restoring `setItem` and saving cleared the note. Two live tabs shared
  `highestBoss`/upgrades and kept `SKADI` when either tab wrote. Screenshot:
  `shots/_r3-save-warning.png`.
- **Touch input had no finger ownership and blur could leave the joystick
  stuck.** Each axe/block touch now records its `pointerId` in
  `touchPointerIds`; a second finger is ignored and a non-owner release cannot
  clear a held action. `resetInput()` releases joystick pointer capture and
  clears `joyState.id`. Live checks confirmed second-finger and other-finger
  releases are ignored, the owner release clears the action, and window blur
  clears the stick so a new pointer works while the old pointer's release does
  nothing.
- **Stale network input and snapshots were accepted.** Guest input now carries
  a monotonic `sq` (`net.inputSeq`) and host snapshots carry `q`
  (`net.snapSeq`). `hostHandleInput` drops stale input through
  `inputSeqStale(p, data)`; `guestHandleSnap` drops stale/duplicate snapshots
  through `lastSnapSeq`. Packets without these fields (older peers) are still
  accepted, and counters reset on welcome/new peer/restart/rejoin. Live co-op
  room `26SUZA` confirmed stale `sq:1` ignored and newer input accepted, stale
  snapshot `q:1` ignored, newer applied and a duplicate ignored.
- **Per-frame allocation cuts (no arena draw-operation changes).** `rgbaRgb`
  and `colorParts` caches, marker `baseColor`/`globalAlpha` reuse, a bounded
  smoke sprite cache (no radial gradient per smoke particle per frame), a
  reused `cameraView` object, and HUD text fast paths (`syncHudCycle`,
  `updateDiffText`, `updateCycleText`). `js/core.js` dead branches were removed
  in `boonTakeLastCard` and `aimScreenDir`. `js/arenaart.js` live draw
  operations were left unchanged so `tests/boss-arena-splits.test.cjs` keeps
  its exact golden count/hash (`3531`, `b82df4d4`).
- **Tests.** `tests/core.test.cjs` grew to 77 tests and new
  `tests/round3-integration.test.cjs` (4 tests) covers save failure/recovery,
  multi-tab sync, stale co-op input/snapshot rejection and touch pointer
  ownership/blur. Full suite: **202 tests, 202 pass, 0 fail** (core 77,
  leaderboard 4, leaderboard state 2, ready flash 3, perf 6, presence 18,
  UI 50, refactor 8, settings 8, art splits 4, boss/arena splits 3, game
  splits 7, small-module splits 3, sprite/fx splits 4, round-3 integration 4,
  complexity 1). `npm run test:coverage`: `js/core.js` **100 % lines, 99.81 %
  branches, 100 % functions**.

### All-ten-boss check (fixed build, 1280×720 and 844×390 phone landscape)

Every boss from Skarn through Níðhöggr was spawned with `intro`, `hudSpawn`
and `idle` active on both viewports. Every expected attack pattern was seen:
Skarn slam/charge, Syldr fan/meteor/nova, Vargr pounce/howl/spikes/breath,
Fáfnir breath/sweep/eruption/flamewave, Mordred cleave/anchor/tidewave/graves,
Rán trident/tidal/volley/tentacles, Eirvíg dive/spears/sweep/gust, The
Ironblood cleave/rings/rain/charge/barrage, Hrímgrim smite/gale/sparks/
stormline, Níðhöggr rootburst/gnaw/darkbolts/sinkring. Hit shake was 13, kill
shake 26, the `dying` state ran and `stayed`/`spotSame` were true. Samples
were about 0.267 s, 0.75 s, 1.133 s (finisher) and 1.183 s. Each non-last boss
saved `highestBoss = index + 1` with `index + 1` upgrades; the last boss ended
the run with the victory board (`highestBoss: 10`, `runActive: false`, 9
upgrades, saved run `SKADI`, 10 bosses, posted once, `SHARED ONLINE · 1 RUN`,
row `SKADI / YOUR RUN / 1 / 1,000,000,000 / 10 / 10`, title `SAGA COMPLETE`).
The board's 1e9 score is the harness's clamped test value. Page errors: none.
Screenshots: `shots/_r3-boss-victory-desktop.png` and
`shots/_r3-boss-victory-phone.png`.

### Long-session numbers (old `f4e8f15` vs fixed build, same harness)

Harness: Níðhöggr arena 4, invulnerable player, 4 chunks × 18,000
`updateGame(1/60)` steps (about 1,205 s game time) and 1,500 `render()` calls
per chunk, plus real idle menu measurement. Old and new ran in the same cloud
browser session with old JS files served by route interception.

- Boot: old heap 13,852 KB, 76 listeners, 1 timeout `[5000]`, 1 canvas, 15
  cached FX; new heap 15,424 KB, 77 listeners (one additional permanent
  `storage` listener), 1 timeout `[5000]`, 1 canvas, 15 cached FX.
- After 20 minutes of simulated play, heap per chunk: old **10,703 / 10,957 /
  10,772 / 10,351 KB**; new **10,487 / 10,390 / 12,982 / 12,948 KB**. Both
  stayed bounded with no monotonic growth (variation follows GC timing).
- Listeners: old **76 every chunk** (76 added / 0 removed); new **77 every
  chunk** (77 added / 0 removed) — the extra listener is the intentional
  storage sync listener.
- Timers: after play old left `[7000, 0]` then `[15000, 0]` / `[15000]`
  (including a lingering 0 ms pending timer); new left `[7000]` then
  `[15000, 15000, 15000]` with no 0 ms timer and one interval set.
- Effects cache/particles: old FX settled 15 and churned 13→15 during chunks;
  new stayed **15 every chunk** (no eviction churn). Maximum particles per
  chunk: old 184 / 157 / 161 / 156; new 190 / 170 / 154 / 158. Max
  telegraphs 10 / 10 / 8 / 8 on both; max projectiles 11 on both; canvases 1
  throughout.
- Real idle menu (8 s): old heap 10,963 → 12,248 KB (one 5000 ms timer, 76
  listeners, 1 canvas); new heap 10,107 → 11,279 KB (one 5000 ms timer, 77
  listeners, 1 canvas). No page errors in either run.

### 4× CPU throttled frame time (old vs new, 1280×720, 8 s sample)

Run through CDP `Emulation.setCPUThrottlingRate { rate: 4 }` during a live
Níðhöggr fight with the same harness. Draw-call counts wrap the common
`CanvasRenderingContext2D` draw methods.

| Build | FPS | Avg ms | p95 ms | Max ms | Draw calls/frame | Long tasks (max/avg ms) | Heap KB |
|---|---:|---:|---:|---:|---:|---|---:|
| Old `f4e8f15` | 17.8 | 56.1 | 83.4 | 133.4 | 325.1 | 91 (133 / 65.2) | 10,527 |
| Fixed build | 17.0 | 58.7 | 99.9 | 116.8 | 331.5 | 89 (121 / 68.7) | 10,691 |

This run did **not** show a measurable frame-time speedup from the allocation
cuts; old and new are close within run-to-run noise at 4× CPU throttle. The
allocation reductions are verified by the cache/sprite code, the steady FX
cache and the long-session numbers above, not by an FPS claim. The earlier
baseline in this round measured 13.6 fps on the same old code in a different
VM sample, which shows the VM noise; the table above is the apples-to-apples
same-session comparison.

### Save, input and network edge verification (live fixed build)

- **Save/data:** corrupt raw save fell back to default menu/save; an old
  partial save with junk fields normalized and dropped junk, loading
  `highestBoss: 3` and `runActive: true`; reloading mid-run restored the
  active run and END CURRENT RUN control; pause/quit ended the run, reset the
  saga but kept `SKADI`, and persisted after reload. Quota failure left the
  menu warning visible after `setMenuStatus('')` and cleared on a successful
  save.
- **Input edges:** holding attack charged, dash cancelled charging during the
  dash and resumed after, release fired a charged attack with `tapQueued: 0`;
  right-mouse block cancelled charge; releasing attack while blocking produced
  no attack or tap; blur cleared charge and keys; resizing 900×600, 390×844
  and 1280×720 kept the 1280×720 backing store and finite aim while
  `playing`; CDP zoom 1.5 kept finite aim; 120 touch events and 80 key events
  stayed bounded with no NaN in active fields (`vx`/`vy` are `undefined` in
  JSON, not NaN).
- **Network errors:** mocked presence/leaderboard HTTP 500, offline abort and
  a slow >7 s timeout all recovered: presence showed `player count
  unavailable` / offline state, the board showed `SHARED LEDGER UNAVAILABLE —
  SHOWING SAVED RUNS ON THIS DEVICE` with saved rows, and the game could
  start. Slow calls moved through checking/loading to unavailable with no
  page errors.
- **Co-op and PvP drops:** co-op `26SUZA` handshake and gameplay worked
  (roster HOSTA/SKADI, host remote seq 63, guest `inputSeq: 69`,
  `lastSnapSeq: 3`); closing the guest left the host with 1 player and 0
  connections, and a drop run showed floating `SKADI LEFT`. PvP `3PRA7M`:
  closing the host gave the guest `ended`, title `THE HOST LEFT`, kicker
  `PVP DUEL · ABANDONED`, text `The host left the duel.`; closing the guest
  gave the host `OPPONENT LEFT`, same kicker, text `SKADI left the duel.`
- **Rendering/visual check:** both victory screenshots and the save-warning
  screenshot were viewed and show the stated UI text. No console/page errors
  were seen in the checked runs.

### Deploy and live verification

- **Code deploy:** local commit
  `d93706bc994cb7446da20370b6946f8763b99600` was published as GitHub Pages
  `main`; the Pages build for that commit reported `built` at 19:46:10Z.
  Cache-busted live SHA-256 matched local for all changed code files plus
  `index.html`: `js/core.js` `4aca2ab59d0b…`, `js/art.js` `8713c0d3082f…`,
  `js/game.js` `ad194c4e550c…`, `js/arenaart.js`, `js/fxart.js` and
  `index.html`.
- **Documentation follow-up:** README, CONTRIBUTING, CHANGELOG, API,
  architecture and this review are published in a separate docs commit so the
  already-verified code build is not mixed with doc-only changes.
- **What is left:** a full 20-minute *real-time* solo play session was not run
  end to end in this round (20 minutes was simulated at fixed 1/60 steps with
  1,500 renders per chunk, and the real idle menu was measured for 8 s only);
  real low-end phones and real flaky mobile networks were not available (the
  checks used desktop Chromium, phone viewport/touch emulation and mocked
  network failures); `js/arenaart.js` hot-path gradient allocations were left
  untouched to preserve its golden test; Worker/D1 production publish and
  boss under-50% work remain out of scope as requested. No new functional
  defect remains from this round's checks.

  ## Part J. 2026-12-28 audit round 4: real-input long session, all-ten clear, cached arena gradients and weak-hardware checks

  ### Findings and fixes

  - **Arena hot-path gradients were allocated every frame.** `js/arenaart.js`
    now reuses one radial gradient per shape, colour and size in a per-context
    `WeakMap`/`Map` (`gradCaches`, `cachedGrad`, `radialGrad`). Moving glows
    translate the context to their centre; animated brightness uses
    `globalAlpha` with fixed stops. Build-time paintings and the one-time
    `drawWeatherGrade` bake keep their direct gradients. A live frame before the
    change created **9 / 18 / 17 / 25** radial gradients in arenas 1–4; after the
    change a later live frame allocates **0**, and the first frame builds the
    cached set.
  - **Golden test updated on purpose.** In `tests/boss-arena-splits.test.cjs`
    the build golden stays `[2836, 8539, 2956, 2654]` / `b5748a4d`. The live
    golden changes from `3531` / `b82df4d4` to **`3591` / `a1afc5eb`** because
    cached-gradient frames issue a few extra `save`/`translate`/`globalAlpha`
    operations and far fewer `createRadialGradient` calls. The reason is written
    next to the assertion. A new test checks that each canvas context builds its
    own cached gradients and that later frames allocate none; the static grades
    keep their 5 one-time gradients (doom has a linear horizon plus a vignette).
  - **No new functional defect, leak or timer growth was found.** A fresh
    context listener control (below) and the ~3.7-minute idle run found no
    monotonic growth. Worker/D1 production publish, new features and
    boss under-50% work were left untouched.
  - **Tests.** Full suite: **203 tests, 203 pass, 0 fail** (core 77, leaderboard 4,
    leaderboard state 2, ready flash 3, perf 6, presence 18, UI 50, refactor 8,
    settings 8, art splits 4, boss/arena splits 4, game splits 7, small-module
    splits 3, sprite/fx splits 4, round-3 integration 4, complexity 1).
    `npm run test:coverage`: `js/core.js` **100 % lines, 99.81 % branches, 100 %
    functions**.

  ### Real 20-minute real-input session (live site)

  Real keyboard and mouse events only (`KeyW/A/S/D`, `KeyJ`, `Space`, right-mouse
  block, real menu clicks and Enter/digit picks), with state read-only. The
  session log has **38.71 minutes** of active real-input play in 30 chunks from
  20:18:30Z to 21:21:15Z, after an earlier ~11.9-minute real-input block from
  20:15:55Z (~50.6 minutes active real play over 65 minutes wall time). The
  first passive no-input run died at 31.9 s (`VALHALLA WAITS`, stage wave);
  9 further deaths were logged during the Astrid/Halvar attempts (`VALHALLA
  WAITS` at Vargr, Syldr, Mordred, Eirvíg and other rounds) and each was
  retried with a real TRY AGAIN click. Mid-run reload showed CONTINUE THE SAGA
  with the saved round and boons; pause → QUIT RUN → YES reset
  `highestBoss`/`runActive`/boons while keeping SKADI / Astrið / Easy, and a
  reload kept that identity and PLAY SOLO. No page errors were seen.

  - **Start metrics (20:15:55Z, playing):** CDP listeners 211, DOM nodes 1188,
    documents 2, JS heap 5,233 KB, 1 canvas. Audited timers: 1 timeout 15,000 ms,
    0 intervals.
  - **Middle samples:** 20:52Z listeners 323, heap 12,590 KB; 20:59Z 351 /
    18,257 KB; 21:16Z 367 / 25,855 KB; nodes grew with opened UI/leaderboard
    rows while heap stayed bounded.
  - **End metrics (21:22:01Z, victory leaderboard):** listeners 362, heap 19,475
    KB, nodes 1,920, documents 3, frames 3; layoutCount 0 / recalcStyleCount 0
    on the settled overlay; 1 canvas.
  - **Listener control (fresh context, live build):** loaded 188 listeners;
    start 202, pause 202, quit 202; cycle 2 205 / 205 / 204; cycle 3 207 / 207 /
    210; leaderboard open 201, closed 202. The small lazy boot/UI change and
    GC/detached cleanup explain the fluctuation; there is no growth per run.
    Earlier `presence.js` "Unexpected token ':'" entries were the test route
    `**/presence*` also matching `js/presence.js`; with the real file loaded
    there were no window or page errors.

  ### Manual ten-boss real-input clear (Halvar, Easy, 1280×720, live site)

  One fresh run after a real class/difficulty click; run time 1,037 s, score
  **344,182**, 10 kills, 9 boons carried, final `highestBoss: 10`,
  `runActive: false`, title **SAGA COMPLETE**, 10/10 and **rank #1 (YOUR RUN)**
  on the shared board (`SHARED ONLINE · 20 RUNS`, 28 Dec 2026). Each boss
  spawn had its name and health bar; circle/line/cone/shot telegraphs were
  dodged, dashed or blocked with the real right mouse button, and each kill
  reached HP 0 and moved to the boon/victory screen (the final snapshot caught
  Níðhöggr in `dying`). One line per boss:

  1. **Skarn the Bonecrusher** (round 1, 577 HP): spawned at 19.5 s; slam/charge
     patterns blocked and dodged; died to sword and parry (player 106/125);
     reward choices reach/sweep/ruin → **parry**; save `highestBoss: 1`
     `[parry]`; final board rank #1.
  2. **Syldr the Ash-Priestess** (round 2, 691 HP): spawned with ash embers;
     fan/meteor/nova telegraphs; died after ~73 s (player 64/125); choices
     sweep/ruin/bane → **ruin**; save `highestBoss: 2` `[parry, ruin]`; final
     rank #1.
  3. **Vargr the Winter-Fang** (round 3, 836 HP): frost pounce/howl/spikes/
     breath patterns; died with player 87/125; choices ruin/sweep/whetstone →
     **whetstone**; save `highestBoss: 3` `[parry, ruin, whetstone]`; final
     rank #1.
  4. **Fáfnir the Gravewyrm** (round 4, 1,037 HP): deep-red breath/sweep/
     eruption/flamewave; died with player 15/125; choices reach/ruin/sweep →
     **reach**; save `highestBoss: 4` with reach added; final rank #1.
  5. **Mordred the Drowned King** (round 5, 1,253 HP): tide/chain telegraphed
     cleave, anchor, tidewave and graves; died with player 28/125; choices
     sweep/parry/thirst → **thirst**; save `highestBoss: 5` with thirst added;
     final rank #1.
  6. **Rán the Tide-Weaver** (round 6, 1,471 HP): trident/tidal/volley/
     tentacle patterns; died with player 125/125; choices sweep/parry/whetstone
     → **parry**; save `highestBoss: 6` with parry added; final rank #1.
  7. **Eirvíg the Crimson Valkyrie** (round 7, 1,725 HP): dive/spears/sweep/
     gust patterns; died with player 88/125; choices sweep/parry/reach →
     **parry**; save `highestBoss: 7` with parry added; final rank #1.
  8. **The Ironblood** (round 8, 2,156 HP): cleave/rings/rain/charge/barrage
     patterns; died with player 68/125; choices parry/reach/sweep → **parry**;
     save `highestBoss: 8` with parry added; final rank #1.
  9. **Hrímgrim the Storm-Smith** (round 9, 2,458 HP): smite/gale/sparks/
     stormline patterns; died with player 49/125; choices ruin/sweep/whetstone
     → **whetstone**; save `highestBoss: 9` with whetstone added; final rank #1.
  10. **Níðhöggr the Barrow-God** (round 10, 3,032 HP): rootburst/gnaw/
      darkbolts/sinkring; died with player 100/125, snapshot `dying`; SAGA
      COMPLETE, 9 boons carried, `highestBoss: 10`, `runActive: false`, score
      344,182, 10 kills; shared board rank **#1**, 10/10, YOUR RUN.

  Screenshots viewed: `shots/_r4-victory-leaderboard-desktop.png` and
  `shots/_r4-victory-leaderboard-phone.png` show the rank #1 row, score 344,182,
  HALVAR, EASY, 10/10, and the board fits 844×390 phone landscape.

  ### Performance: arena draw frame time and 4×/6× CPU throttle (old vs cached build)

  Controlled 1280×720 `IB.ArenaArt` backdrop + weather + ground-FX draw loop,
  30 frames per arena after 3 warm-up frames, on the old live build and the new
  cache-busted live build; CPU throttle through CDP
  `Emulation.setCPUThrottlingRate`. Gameplay rAF samples are 4.5 s in a live
  run.

  | Check | Before (round-3 live) | After (round-4 live) |
  |---|---:|---:|
  | Radial gradients per live frame, arenas 1/2/3/4 | 9 / 18 / 17 / 25 | **0 / 0 / 0 / 0** (later frames) |
  | Arena draw avg ms, 1× (arenas 1/2/3/4) | .187 / .207 / .197 / .203 | **.157 / .187 / .180 / .187** |
  | Arena draw avg ms, 4× | 1.067 / 1.567 / 1.017 / .927 | .593 / .957 / 1.303 / 1.937 |
  | Arena draw avg ms, 6× | 1.203 / 1.280 / 1.290 / 1.237 | 1.353 / 1.343 / 1.237 / 1.210 |
  | Gameplay rAF avg ms, 1× / 4× / 6× | 16.63 / 24.43 / 36.19 | 16.61 / 24.81 / 36.53 |
  | Live golden draw calls / hash | 3531 / b82df4d4 | **3591 / a1afc5eb** |
  | Build golden draw calls / hash | 2836,8539,2956,2654 / b5748a4d | unchanged |

  The 1× controlled arena draw time fell about 8–16 % per arena and gradient
  allocations are zero. Under 4×/6× the VM's single-run timings are noisy
  (individual arenas moved both ways), so this round does **not** claim an FPS
  speedup under throttling; gameplay rAF stayed within the same range and no
  regression was seen. Raw numbers: `shots/_audit4-perf-before.json` and
  `shots/_audit4-perf-after.json`.

  ### Real network throttling

  - **Slow 3G asset load (400 ms RTT, 400 kbps down/up, cache disabled):** live
    game ready in **27.4 s**; 54 resources, 569 KB transferred; slowest
    `js/game.js` 26.6 s, then class/boss sprites. A real click on PLAY SOLO,
    right-move + J + Space started playing in **5.0 s** (state `playing`, HP 117,
    x 683, `runActive: true`), with no page errors or failed requests. The
    presence badge was still `checking players...` while its slow request was
    pending. Screenshot: `shots/_r4-slow3g-play.png` (viewed).
  - **Flaky co-op (live PeerJS room YTXHAE):** host opened the lobby, guest
    joined, both played (2 players, guest moved and attacked, host saw the same
    positions). With the guest on 1,500 ms / 20 KB/s for 3.5 s and then offline
    for 3.5 s, the WebRTC data channel stayed open and both HUDs kept the same
    health (90/99 → 54/66) with no page errors. A second room (WAPLJM) blocked
    the PeerJS broker on the guest for 4 s while joining: the guest showed
    `Reaching room WAPLJM...`, then after restoring the network showed the clear
    message `Could not reach that room. Check the code and try again.`; a real
    re-join over the restored network reached `Vikings gathered: 2 / 4` on both
    screens, host count 2, no errors. CDP network emulation does not cut an
    already-open WebRTC data channel, so the broker block is the real signalling
    failure test. Raw data: `shots/_audit4-coop-flaky.json`.

  ### Longer idle (~3.7 minutes, real presence service, 1280×720)

  Title screen and a paused fight (started with a real click, paused with real
  Escape) were left idle from 21:42:25Z to 21:46:09Z with no input and the live
  presence heartbeat running. Both pages showed `3 playing now`; page errors
  were none.

  - **Title screen:** listeners **208 → 208 → 208**, heap **3,070 → 2,957 →
    3,196 KB**, nodes 1,151 → 1,151, docs 2; active timeouts kept exactly one
    `[15000]`, 0 intervals; timeout creations 22 → 34 → 50 (presence heartbeat
    and its request abort timers clearing normally); state `menu`.
  - **Paused fight:** listeners **222 → 221 → 221**, heap **7,411 → 5,843 →
    5,668 KB**, nodes 1,280 → 1,242, docs 6 → 3; active timeouts kept exactly
    one `[15000]`, 0 intervals; `game.time` froze at **2.65** and HP at 125
    across all three samples. Raw data: `shots/_audit4-idle-long.json`.

  ### Deploy and live verification

  - **Code deploy:** commit `a39182f02226b75afe64deeafa34a31d8d03f30a`
    (`js/arenaart.js` + `tests/boss-arena-splits.test.cjs`) was published to
    GitHub Pages `main`; the build for that commit reported `built` at
    21:28:14Z. Cache-busted live SHA-256 matched local for `js/arenaart.js`
    (`06a25e7d6d6e…`).
  - **Documentation follow-up:** README, CONTRIBUTING, CHANGELOG, API,
    architecture and this review are published in a separate docs commit so the
    verified code build is not mixed with doc-only changes.
  - **What is left for round 5:** physical low-end phones and real mobile radio
    packet loss/TURN relays were not available (desktop Chromium with CDP CPU
    and network emulation, viewport/touch layout and a blocked PeerJS broker
    were used); arena art was checked by the golden operation test, screenshots
    and live play, not by a pixel-by-pixel diff of every animated arena frame;
    the Worker/D1 production publish and any work on bosses below 50% are left
    alone as requested. No new functional defect remains from this round's
    checks.

## Part K. 2026-12-28 audit round 5: arena 0 gradient cache, long-task timeline, full arena pixel baseline and relay-only co-op under loss

### Findings and fixes

- **Arena 0 live gradients were allocated every frame.** `js/art.js` now
  reuses torch glow, torch flame, fog, mud (keyed by mud radius), low-HP wash
  and block wash in a per-context `WeakMap`/`Map` (`hotGradCaches`,
  `cachedGrad`, `cachedRadial`). Moving glows translate the context to their
  centre and animated brightness uses `globalAlpha` with fixed stops; the
  low-HP wash keeps an exact fresh-gradient fallback when `red > 1`. A full
  cache clears at 32 keys. Controlled arena 0 draw (200 frames): **1,800**
  gradients before (9/frame), **0** after (0/frame); the first live frame
  builds 5 gradients and the first wash frame builds 2. The controlled draw
  timing was 0.220 ms before and 0.249 ms after, so this round claims no
  speedup; the gain is the removed per-frame gradient allocations. Two new
  tests in `tests/art-splits.test.cjs` cover reuse and the 32-key eviction;
  the suite grows to **205 tests**.
- **No recurring frame task in the 20-minute timeline.** The Long Tasks API
  recorded only 3 session tasks (51, 51 and 52 ms), none recurring and none
  tied to a single frame path; no fix was indicated. The two page-load tasks
  are excluded from the session numbers and are reported below.
- **Every animated arena frame was pixel-diffed against the stored baseline.**
  All 75 frames (15 times per arena, arenas 0–4) differ only by the expected
  rounding from cached radial gradients: 2,875,068 / 69,120,000 pixels
  (4.16 %) differ, maximum channel delta **3/255**, and no frame exceeds 3.
  Arena 0 was cached in this round (max delta 1); arenas 1–4 were cached in
  round 4 (max deltas 1–3). No visual regression or structural art change
  was found, so no art fix was needed.
- **Co-op relay, sustained loss and long dropout passed.** A real
  relay-only TURN path through the rstream evaluation service selected a
  nominated relay/relay UDP candidate pair on both peers. With 20 % data
  channel message loss injected both ways for 20 s and a 9 s mid-fight total
  blackout, both peers stayed `playing`, recovered matching health, score and
  positions, kept the relay connection, and logged no send errors or page,
  console or request errors. Physical phones and real mobile radio/SCTP loss
  were not available; the loss and blackout were injected at the
  data-channel layer on the real relay path (gap listed below).
- **Tests.** Full suite: **205 tests, 205 pass, 0 fail** (core 77, leaderboard 4,
  leaderboard state 2, ready flash 3, perf 6, presence 18, UI 50, refactor 8,
  settings 8, art splits 6, boss/arena splits 4, game splits 7, small-module
  splits 3, sprite/fx splits 4, round-3 integration 4, complexity 1).
  `npm run test:coverage`: `js/core.js` **100 % lines, 99.81 % branches, 100 %
  functions**; the complexity guard passes.

### Long Tasks API timeline (live site, 20-minute real-input session)

Real keyboard and mouse input only, 12 chunks, active **1,218,902 ms
(20m 18.9s)**, Halvar Easy cycle-2 clear of all 10 bosses, score **606,868**,
18 boons; the shared board then showed 21 runs with this run at #1. The
session completed with 0 page errors and 0 console errors. Raw data:
`shots/_audit5-session.json` and `shots/_audit5-longtasks.json`.

| Set | Tasks | Longest | p95 | Avg | Total |
|---|---:|---:|---:|---:|---:|
| Session (active input) | **3** | **52 ms** | **52 ms** | 51.33 ms | 154 ms |
| Page load (excluded) | 2 | 101 ms | 101 ms | 90.5 ms | 181 ms |
| All observed | 5 | 101 ms | 101 ms | 67 ms | 335 ms |

The 3 session tasks were 51 ms near the round-4 transition and 51/52 ms
during Níðhöggr in window 10; all attribution was `self` / `window` /
`unknown`. There was no repeating per-frame or per-round pattern, so no
performance fix was indicated. A separate 1280×720 live perf context showed
two buffered page-load tasks (118/96 ms), matching the page-load-only
pattern; see Performance below.

### Pixel-by-pixel arena diff against the stored baseline

Stored baseline: 15 deterministic frames per arena at `t = 0, 0.25, 0.5, 0.75,
1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8` for arenas 0–4 in
`shots/_arena-baseline/` (pre-round-4 arena art; round-3 source saved in
`shots/_arenaart-round3-baseline.js`). Captured from the cache-busted live
build after deploy with `tools/_audit5-frames.cjs`
(`IB.Art.build`, `drawBackdrop`, `drawGroundFx`, `drawWeather` with
`lowHp:false, redFlash:0, blockFlash:0`).

| Arena | Frames | Pixels checked | Diff pixels | Diff % | Max channel delta |
|---|---:|---:|---:|---:|---:|
| 0 (Ashen Pit) | 15 | 13,824,000 | 184,311 | 1.333 % | 1/255 |
| 1 | 15 | 13,824,000 | 1,193,106 | 8.631 % | 2/255 |
| 2 | 15 | 13,824,000 | 336,127 | 2.431 % | 1/255 |
| 3 | 15 | 13,824,000 | 344,210 | 2.490 % | 2/255 |
| 4 | 15 | 13,824,000 | 817,314 | 5.912 % | 3/255 |
| **All** | **75** | **69,120,000** | **2,875,068** | **4.160 %** | **3/255** |

The differences are expected: arenas 1–4 use cached live radial gradients
introduced on purpose in round 4, and arena 0 now uses the same cache from
this round. Reusing a gradient changes only alpha-composited colour rounding
by 1–3 channel values; there are no moved shapes, missing elements, colour
changes or other regressions above the 3/255 threshold. A pre-deploy check of
local patched `js/art.js` against the old live arena 0 art also showed max
delta 1/255 (`shots/_audit5-pixel-arena0-local-vs-live.json`). Raw final
results: `shots/_audit5-pixel-live-final-arena01.json`,
`...arena23.json`, `...arena4.json` and `...-all.json`; arena 1–4 pre-deploy
results are in `shots/_audit5-pixel-live-round4-arena*.json`.

### Co-op under real relay conditions, sustained loss and long dropout

Two separate fresh browser contexts on the live site; host and guest joined
through the public PeerJS broker, then played a real-input co-op raid with
two separate rstream evaluation TURN credentials (one per peer; the
one-credential attempt gave the host no relay candidates because the
public evaluation allocation was already in use). Both peers ran with
`iceTransportPolicy:'relay'`; their only local candidates were
`relay:udp:turn:aws-global-1.c.rstream.io:3478?transport=udp`, and both
connections had a nominated, succeeded candidate pair with
`localType: relay` and `remoteType: relay`. Raw data:
`shots/_audit5-coop-relay-loss-dropout.json`.

- **Start:** both pages `playing`; 2 players (HOSTA Bjorn 135 HP, GUESTB
  Halvar 125 HP); host and guest start positions and HP matched exactly
  (max deltas 0).
- **Sustained 20 % loss for 20 s:** message drop was injected into both
  directions at the data-channel layer (send wrapper and incoming PeerJS
  handler; 20 % independent draw per message). Both peers stayed `playing`
  at every 5 s sample; HP and score stayed in sync (host and guest
  `[90,51]`, score 1,722 after the wait); the largest sampled position delta
  during the loss run was 10.2 px, and after settling it was 0.0 / 0.1 / 0.3
  px. Observed drops were 17–21 % per side/direction (expected for 20 %
  random dropping). No send errors.
- **9 s mid-fight blackout:** all application messages were dropped both
  ways for 9 s while both pages received real input. Both pages stayed
  `playing`; host and guest health diverged while isolated (host `[78,41]`,
  guest `[90,51]` at the 9.7 s sample). After the blackout ended and 3 s of
  normal messages, both showed `[72,36]`, score 1,722, and player position
  deltas 0.0; the relay connections remained connected. No send errors.
- **Errors:** 0 page errors, 0 console errors and 0 failed requests on host
  and guest across both phases.

### Deploy and live checks after deploy

- **Code deploy:** commit `3dd37b9cde807a947caddba908e92cf54b2b7232`
  (`js/art.js` + `tests/art-splits.test.cjs`) is on `main`; the GitHub Pages
  build reported `built`. Cache-busted live `js/art.js` SHA-256
  `8687f17d99f309f5c8a0fd03550966ab9d2624b95ec4d1d2ffdac28ac5b8c6f2`
  matched local. Documentation is published in a separate follow-up docs
  commit.
- **Desktop 1280×720, all four classes (fresh contexts, real clicks/keys):**
  Bjorn/RUNE unarmed reached 0.42, Astrid/BRYN spear 0.58, Halvar/SKADI sword
  0.74 and Sigrun/TORA axe 0.96; all reached full charge, the ready window
  and flash marker, and attacked after release. Halvar's reload showed
  `CONTINUE THE SAGA`, `runActive:true`, and clicking resumed `playing`. No
  errors or failed requests. Saved in `shots/_audit5-live-classes-f4.json`.
- **Live ready flash:** on the live run with a 600 ms flash,
  `readyFlash=1.106` at age 0.067 s and 0 later; screenshot
  `shots/_r5-ready-flash-600ms.png` (viewed; bright glow on the player).
- **2560×1440:** viewport 2560×1440, page scroll size 2560×1440, canvas
  2560×1440; Astrid started playing. Screenshots
  `shots/_r5-menu-2560x1440.png` and `shots/_r5-live-2560x1440.png`.
- **Leaderboard live:** opened with 21 runs, header `SHARED ONLINE · 21
  RUNS`, #1 `SKADI HALVAR 2 EASY 606,868 10/10 28 Dec 2026`; screenshot
  `shots/_r5-leaderboard.png`.
- **Phone 844×390 touch:** touch controls visible and inside the viewport
  (no scroll); a real CDP touch moved x 640 → 859.7; BLOCK went `true` →
  `false`; STRIKE held to `chargeT 0.96`, `readyT 0.1`, `readyFlash 0.386`
  at age 0.083 s, and release attacked (`attack:true`, state `playing`).
  Screenshots `shots/_r5-ready-flash-phone.png` and
  `shots/_r5-live-phone.png` (viewed). No errors. Saved in
  `shots/_audit5-live-phone-arenas.json`.
- **All five practice arenas:** seeding `save.name='QA'`,
  `save.highestBoss=10`, `save.runActive=false`, `save.upgrades=[]` and real
  clicks on `.practice-chip[data-practice="0|2|4|6|8"]` produced `game.arena`
  0–4 and `game.practice` 0/2/4/6/8, state `playing`, round index matching
  the practice boss, and the `NORMAL · PRACTICE` HUD row on arena 0. The
  boss appears only after the two pre-boss stage waves, so a harness that
  waits for the boss too early times out; the arena itself is already set
  and rendered at start. Screenshots: `shots/_r5-arena0-desktop.png` through
  `shots/_r5-arena4-desktop.png`.
- **PvP live:** two contexts created and joined a duel room
  (`PVP DUEL 1V1` / `START THE DUEL`), started in arena 0 with both
  `pvp:true`, 2 players (HOSTP Bjorn 135 HP, GUESTP Halvar 125 HP), solo
  `runActive` stayed false. Real movement/attack inputs hurt the host to 106
  HP with host and guest positions matching (within 0.1 px); Escape paused
  both pages and resumed both; closing the guest context ended the duel
  cleanly. Zero page/console errors and failed requests. Screenshot:
  `shots/_r5-pvp.png`; raw data: `shots/_audit5-live-pvp.json`.

### Performance (live after deploy)

- **Live gameplay, 1280×720, 6 s real-input run:** 354 rAF frames, average
  **16.85 ms**, p50 **16.7 ms**, p95 **16.7 ms**, max 33.4 ms, **59.3 fps**;
  424.5 2D canvas draw operations per frame (clearRect, drawImage, fill,
  stroke, fillRect, strokeRect, fillText/strokeText; this is a Canvas 2D
  game, so there are no WebGL draw calls). JS heap sampled 6,294–14,525 KB
  (last 8,288 KB) across the run; two buffered long tasks (118/96 ms) were
  page-load tasks. State stayed `playing`, `runActive:true`, no page errors,
  console errors or failed requests. Raw data:
  `shots/_audit5-live-perf.json`.
- **Arena 0 controlled draw:** 200 frames before/after, 1,800 → 0 radial
  gradients; average draw 0.220 → 0.249 ms (timing unchanged within noise;
  no speedup claimed). Raw data: `shots/_audit5-arena0-perf.json`.
- **Long tasks:** the 20-minute real-input session recorded 3 tasks
  (max 52 ms, p95 52 ms) with no recurring frame task; see the timeline
  above and `shots/_audit5-longtasks.json`.

### What is left for round 6

- Physical low-end phones and real mobile radio/SCTP packet loss were not
  available. Relay-only TURN was real and selected relay/relay UDP pairs;
  the 20 % loss and 9 s blackout were injected at the app data-channel layer
  because the cloud Linux Chromium environment cannot impair an already-open
  WebRTC UDP flow with CDP network emulation. Touch at 844×390 was real CDP
  touch input in that desktop Chromium, not mobile hardware.
- Temporary rstream TURN credentials expire after one hour; they were used
  only for the live test and are not stored in the repository.
- The Worker/D1 production publish and any work on bosses under 50 % were
  left untouched as requested. No new functional defect, art regression,
  leak, long-task pattern or co-op recovery failure remains from this
  round's checks.

---

## Part L — 2026-12-28 audit round 6 (save/input abuse, OWASP, accessibility)

### Scope and result

Round 6 went deeper on the areas not previously stressed: corrupt and hostile
localStorage saves, hostile leaderboard/presence replies, co-op/PvP wire abuse,
the Worker quota race, keyboard-only play, focus visibility, screen-reader
state, non-colour charge/guard cues and reduced motion. Nine real defects were
fixed, the full suite grew to **213 tests** (all pass), and `js/core.js`
coverage became **100 % lines, 99.62 % branches, 100 % functions**. The code
was deployed at **`2926fb60c758ab4910d603d1ea49fdd03e26d272`**; the
cache-busted live SHA-256 for `js/game.js` matched local
**`793a613d425031155d947fe1fd30984f34f5a90bca5e7645c5c8a832eca4997e`**.

### Problems found and fixed

1. **Prototype-key message handlers threw `TypeError`.**
   `GUEST_DATA_HANDLERS['__proto__']` and `GUEST_FX_HANDLERS['__proto__']`
   resolved inherited `Object.prototype` properties, so `handleGuestData({t:
   '__proto__'})` and `applyGuestFx([{t:'__proto__'}])` called non-functions.
   Fixed with own-property lookups (`guestDataHandler`, `guestFxHandler`) and
   typeof checks. Live direct calls for `__proto__`, `constructor` and
   `toString` now return no handler and throw nothing; the same keys were sent
   over a real PeerJS co-op channel with zero errors.
2. **Uncapped snapshot lists, names and fields.** A hostile host could push
   8,000 enemies and 4,000 of every other entity, non-finite numbers, negative
   or huge slots, bad boon ids and HTML names. `snapList` and the
   `SNAP_*` constants now cap players 4, enemies 64, pickups 24, telegraphs 64,
   rings 48, projectiles 160, bursts 96, texts 96, guest fx 32 and trails 12;
   `applySnapPlayerIdentity/Motion/Dash/Charge/Block/Attack` clean names and
   boons, clamp coordinates to the arena and replace non-finite numbers. Live
   direct snapshot (8,000 enemies / 4,000 each list, 100 players, 1,000 fx)
   took **4 ms**, kept 4 / 64 / 24 / 64 / 48 / 160 / 96 / 96 items, clamped
   x/y to 1280/0, cleaned the name to `img src=x oner`, and removed duplicate
   or invalid boons. A real co-op hostile snapshot confirmed the same caps.
3. **No per-connection flood budget.** Both peers now call `allowNetMessage`
   (`WeakMap` window): host 120 messages/s, guest 240/s. Live direct checks
   showed a limit of 5 accepting 5 and refusing 2; a 130-message host flood
   accepted 120; 300 guest messages only passed 240 handlers. A real guest
   flood of 150 name messages reached the host as a sanitized name with no
   crash; the host stayed at 2 players and `playing`.
4. **20,000-row shared leaderboard DoS.** A bad `/leaderboard` reply of 20,000
   runs rendered 20,000 `.lb-entry` rows and took 7.28 s in the baseline.
   `cleanSharedRuns`, `sharedBoardRows` and `addSharedRun` now cap at
   `SHARED_RUNS_MAX = 500`. Live with a 20,000-run hostile reply (including `<img
   onerror>` and `<script>` names, missing/bad fields): **499 rows** after one
   invalid row was dropped, **1.8 s** total, `window.__xss` undefined,
   0 injected `img`/`script` elements, no page or console errors.
5. **Absurd presence count.** `presence.js` accepted any finite non-negative
   number, so `1e300` produced an absurd badge. `MAX_PRESENCE_COUNT=
   1,000,000` now bounds both `parsePresenceResponse` and `formatPresence`.
   Live mocked `1e300` showed `player count unavailable`; a valid `7` showed
   `7 playing now`; the real service showed `2 playing now`.
6. **Non-atomic IP quota race in the Worker.** `consumeIpQuota` did a SELECT
   then a blind upsert, so parallel posts could read the same count and all
   pass. It now uses a guarded single-statement `INSERT ... ON CONFLICT ...
   WHERE` increment checked through `meta.changes`, plus a guarded reset for
   expired/out-of-range/malformed rows only (never a live row at the limit).
   New test fires 20 parallel same-IP posts: exactly **10 accepted, 10 × 429
   `rate_limited`**, stored count 10; malformed count `'bad'` resets to 1.
   **The Worker source and tests are fixed; production publish was left
   untouched by instruction.**
7. **Unbounded save parsing and non-finite best score.** Huge arrays and names
   could force long scans, and `ironblood.best` of 400 nines displayed 0 but
   could hold `Infinity` internally. `parseSaveUpgrades`, `cleanBoonList`,
   `cleanParty` and `cleanPlayerName` now scan only bounded prefixes;
   `parseSaveBestScore` and `loadBest` clamp finite values to 0–1e9 and map
   non-finite values to 0. Live cold loads of corrupt, truncated, empty, array,
   number/string type-swaps, 1.5 MB name, 50k boon arrays and 400-nine best all
   recovered in **0.96–1.12 s** with no errors, no markup in the DOM and the
   menu usable. A type-swapped `bestScore: 1e12` now displays
   `1,000,000,000`; the 400-nine best displays `0`.
8. **Keyboard, focus and colour-only accessibility gaps.** Baseline had no
   keyboard block, no visible focus outline (`outline: none`), arrow keys did
   nothing in radio groups, pause did not move focus, and the canvas had only
   a short label. Fixed: B blocks (`blockHeldLocal` checks `KeyB`); all four
   radio groups support Arrow/Home/End navigation with focus kept; a 3 px
   bone-white `:focus-visible` ring applies to controls; pause focuses Resume
   and P/Escape work while a pause button has focus; closing quit confirm
   restores safe focus; `#game` has `role="img"`, fallback text and
   `aria-describedby="arenaHelp"`; `#combatState` is a polite `role="status"`
   live region; ready charge and guard ring gain bone-white shape cues
   (above-head chevrons/diamond; dashed inner ring and front chevron). Live
   keyboard-only pass: Tab → name → class radios (ArrowRight moved BJORN →
   ASTRIÐ and kept focus) → difficulty radios → Enter start; focused controls
   reported `solid 3px rgb(255, 230, 176)`; W moved 94.6 px; holding B gave
   `blocking:true` and HUD `GUARDING FRONT`; holding J gave ready state and HUD
   `CHARGE READY · RELEASE`; P paused with focus on `resumeBtn`, P resumed even
   with that button focused; quit confirmation focused `quitNoBtn`, Shift+Tab
   reached `quitYesBtn` with a visible ring, Enter returned to menu with name
   `RUNE` saved. Screenshots `shots/r6-block.png`, `shots/r6-ready.png`,
   `shots/r6-quit.png` (viewed).
9. **Reduced motion gaps.** CSS only disabled a handful of animations, the
   ready sprite pulse stayed active and the 5 Hz warning flash kept running.
   The global reduced-motion rule now disables animations/transitions,
   filters and the rotate transform; `chargeWarningFlash` returns a steady
   warning; `chargeReadyFlashFor` returns 0; `blockArcGeometry` keeps a steady
   guard; screen shake and screen flashes are gated by `reducedMotion()`. Live
   with `reducedMotion:'reduce'`: media true, animationName `none`, transition
   1e-06 s, ready state true with readyFlash 0, warning flash true at both
   t=0 and 0.15 s (steady), `reducedMotion()` true, zero errors.

### Checks and evidence

- **All classes (1280×720):** real clicks started each class with matching
  live state — BJORN unarmed 135 HP, ASTRIÐ spear 100 HP, HALVAR sword
  125 HP, SIGRÚN axe 100 HP; zero errors.
- **All arenas and bosses:** all 10 practice chips started `playing` with the
  matching `roundIndex`; after `beginBossFight` each boss spawned with the
  expected theme — skarn/syldr Ashen Pit, vargr/fafnir Frozen Pass,
  mordred/rán Drowned Hall, eirvig/ironblood Doomspire,
  hrímgrim/níðhöggr Storm-Howe (all 5 `ARENAS`, all 10 bosses), zero errors.
- **Viewports:** 2560×1440 canvas 2560×1440, HUD `CHARGE READY · RELEASE`,
  Sigrún ready; phone 844×390 touch: menu fits with no scroll overflow
  (844×390), touch UI visible with 3 buttons, HUD ready text, touch layout
  within viewport. Screenshots viewed: `shots/r6-2560-ready.png`,
  `shots/r6-phone-menu.png`, `shots/r6-phone-ready.png`.
- **Real co-op:** room 59NHWA connected (host RUNE + guest ASTRIÐ), started
  with 2 players, guest W moved 85.1 px, guest snapSeq 53; hostile real
  messages and a 300-enemy/100-fx snapshot produced zero errors and the caps
  above. **Real PvP:** room BV2GJN, both `pvp:true`, RUNE + SIGRÚN, started
  with 2 players (135/100 HP), guest attack and hostile types, host move,
  zero errors.
- **Saves, leaderboard, performance:** valid UI save persisted name RUNE,
  class sigrun, difficulty hard across reload; real shared board showed
  `SHARED ONLINE · 21 RUNS` in 1.7 s; real presence `2 playing now`; 1 s rAF
  sample on a live solo run was **60 fps**. Live boot about 1.37 s. No
  console errors or failed requests in any clean check.

### What is left after round 6

- The Worker/D1 production publish was intentionally untouched, so the live
  Worker still runs its previous source; the atomic quota fix is in the repo
  and tests only until that publish is allowed. Bosses under 50 % were also
  left untouched.
- Physical phone hardware and real mobile radio/SCTP loss remain untested in
  this cloud environment, as accepted in round 5.
- Corrupt localStorage saves recover silently to defaults (no on-screen
  warning); the game does not hang or throw.
- The next deeper pass could add a corrupt-save warning UX and real-device
  Worker/radio testing when the environment permits.

## Part M. 2026-12-29 audit round 7: corrupt-save warning, play-time failure handling, 8-hour soak and clean-profile first run

### Findings and fixes

1. **A damaged save recovered silently.** `Core.parseSaveState(raw, opts)`
   now returns `{ value, damaged }`; `parseSave` uses it so arrays are rejected
   and wrong field types are flagged while healthy saves (including numeric
   strings) stay clean. `loadSave()` resets a damaged save to defaults, removes
   the bad `ironblood.save.v2` key, sets `saveDamaged` and shows `#saveWarning`
   (`role="alert"`) with `SAVED PROGRESS WAS DAMAGED` and: `Your saved saga
   could not be read and was reset. Old progress was lost, so the game has
   started a fresh saga.` A missing key or empty object stays quiet. Live at
   1280×720 and 844×390: corrupt JSON, truncated JSON, an array, a string root
   and type-swapped fields each reset, removed the key and showed the complete
   warning text that fit the viewport; pressing PLAY SOLO started a normal run
   with zero console errors or failed requests. Screenshots
   `shots/r7-save-warning.png` and `shots/r7-save-warning-phone.png` (both
   viewed).
2. **A storage quota failure was only visible on the title screen.** The new
   `#gameNotice` toast (`role="status"`, prefixed `game-notice`) carries one
   priority notice (save failure > offline > transient flash) above the active
   screen. During a run, `writeSave()` failure shows `SAVE UNAVAILABLE —
   STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS DEVICE.` inside
   the fight and clears after the next successful write; the title note stays
   in `#menuStatus` with no duplicate. Live with a patched `setItem` quota
   throw: the notice appeared during play, the player still moved 118 px,
   the notice cleared after restoring storage, and there were zero errors.
   Screenshot `shots/r7-save-fail-notice.png`.
3. **Offline mid-run and mid-co-op had no handling.** `onBrowserOffline()`
   and `onBrowserOnline()` now keep a solo or host run playable with `OFFLINE
   — NO CONNECTION. PROGRESS SAVES ON THIS DEVICE.`, close an offline host
   lobby to the menu, and return an offline co-op or duel guest to a playable
   menu with `OFFLINE — THE RAID ENDED. YOU CAN PLAY SOLO UNTIL YOU RECONNECT.`
   or `OFFLINE — THE DUEL ENDED. YOUR SOLO SAGA IS UNCHANGED.`; reconnecting
   flashes `BACK ONLINE.` and refreshes presence and the board. Live solo
   offline: player moved 92 px and stayed `playing`; real co-op room `7WUK9L`
   (real PeerJS broker): guest offline exited to the menu message while the
   host stayed `playing` with 1 player and kept moving; guest back online
   started a solo run. Real PvP: guest offline showed the duel message, host
   showed `OPPONENT LEFT`, the duel ended without touching the solo saga.
   Screenshots `shots/r7-offline-solo.png`, `shots/r7-coop-live.png`,
   `shots/r7-coop-host-continues.png`, `shots/r7-pvp-live.png`,
   `shots/r7-pvp-host-after-offline.png`.
4. **Presence, leaderboard and submit failures needed clearer paths.** Live
   presence 503 showed `player count unavailable`; a leaderboard GET delayed
   7.8 s timed out to `SHARED LEDGER UNAVAILABLE — SHOWING SAVED RUNS ON THIS
   DEVICE` while the local row stayed visible and PLAY SOLO still started;
   `submitSharedRun` failures now flash `SHARED LEDGER UNAVAILABLE — THIS RUN
   IS SAVED ON THIS DEVICE.`. Online, the real board showed `SHARED ONLINE ·
   30 RUNS` with 30 rows. Screenshot `shots/r7-leaderboard-offline.png`.
5. **A dead PeerJS broker could hang host setup.** Host setup now has an
   8-second `onHostOpenTimeout` watchdog (`clearHostOpenTimer`,
   `hostOpenFailed`, `failHostPeer`), unavailable-id exhaustion fails instead
   of hanging, guest broker errors use `BROKER_FAIL_NOTE` (`Could not reach
   the online service. Check your connection and leave to try again.`) and
   exit to a playable menu, and temporary timers are cleared on teardown. Live
   with the PeerJS script blocked: `Could not load the co-op library. Check
   your connection and reload.`; with a silent Peer stub: after 8 s the
   failure message appeared, the start button was disabled, the peer was
   destroyed, leaving returned to the menu and PLAY SOLO worked; a guest
   server-error stub returned to the menu with the failure message. Zero page
   errors. Screenshot `shots/r7-broker-failure.png`.
6. **Long soak (live deployed code).** Instrumentation wrapped
   `EventTarget` add/remove, timer functions and `requestAnimationFrame`, with
   CDP GC + `Runtime.getHeapUsage` and DOM node counts. Total simulated
   **28,920 s (8.03 h)** across **661 runs** covering all 4 classes, all 3
   difficulties, all 10 boss start indexes and all 5 arenas, 568+ boons,
   40+ victories and 396+ defeats, with **zero page errors**. Listener count
   was 81 at baseline and stable at 83 during play; active timers were 1 in
   the menu and 1–15 transient in play; DOM nodes were 496 at baseline, about
   550 in play and about 2,200 after the fixed 100-row hidden leaderboard
   rendered once, then stayed bounded (about 2,261–2,307 at the menu). Heap
   after GC climbed from about 4.0 MB baseline to a warm 8.5–11.6 MB (JIT and
   engine caches) and then plateaued across three 600 s blocks:
   **11,588,628 → 11,626,916 → 11,631,272 bytes used** with total heap stable
   at about 12.78 MB. No unbounded listener, timer, DOM or heap growth was
   found, so no leak fix was made. The hidden `#lbRows` keeps up to 500 shared
   and 50 local rendered entries, which is bounded; the soak page intercepted
   `/leaderboard` with a fixed 100-run reply after an early local-soak posting
   touched the real board.
7. **Clean-profile first run.** A fresh browser context with no save, best or
   run data loaded the live site, started with the first real click on
   PLAY SOLO, moved and struck with real input, and finished on defeat in
   **27.4 s** with `VALHALLA WAITS`, the reset copy, the saga reset (`runActive
   false`, cycle 1, no boons), one local run record, `SHARED ONLINE · 30 RUNS`
   and zero console errors or failed requests. Nothing depended on old state.
   Screenshot `shots/r7-fresh-end.png`.

### Live checks and test evidence

- **Classes (1280×720):** real card clicks and starts produced BJORN unarmed
  135 HP, ASTRIÐ spear 100 HP, HALVAR sword 125 HP and SIGRÚN axe 100 HP, each
  leaving cleanly through pause/quit. **Arenas/bosses:** all 10 practice chips
  started `playing` with the matching `roundIndex` and the five `ARENAS`
  names (Ashen Pit ×2, Frozen Pass ×2, Drowned Hall ×2, Doomspire ×2,
  Storm-Howe ×2); five arena screenshots `shots/r7-arena-0.png` to
  `shots/r7-arena-4.png`. **Charge ready:** holding J on Bjorn gave
  `CHARGE READY · RELEASE`, `charging:true`, `chargeReadyT 0.65` and the
  ready mark; release fired the attack (`attacking:true`); screenshots
  `shots/r7-charge-ready.png`. **Saves:** name RUNE, class sigrun and
  difficulty hard survived a reload. **Leaderboard:** real online board
  showed `SHARED ONLINE · 30 RUNS`, 30 rows; unavailable timeout and submit
  failure behaved as above.
- **Viewports:** 2560×1440 had no scroll overflow (2560×1440 page and stage),
  start and save rows visible, and played Astrið with the HUD shown
  (`shots/r7-2560-menu.png`, `shots/r7-2560-run.png`, viewed). Phone 844×390
  touch: no overflow, menu start button inside the viewport, touch UI shown
  with BLOCK/DASH/STRIKE in play, and holding STRIKE reached `CHARGE READY ·
  RELEASE` with `readyT 0.63` (`shots/r7-phone-play.png`,
  `shots/r7-phone-ready.png`, viewed). Zero console errors and failed
  requests in all clean checks.
- **Tests:** full suite **221 tests, 221 pass, 0 fail**; `npm run
  test:coverage`: `js/core.js` **100 % lines, 99.63 % branches, 100 %
  functions**; `node --check` passed for `js/core.js`, `js/game.js`,
  `js/presence.js`, `js/leaderboard.js` and `presence/worker.js`; the
  complexity guard passes. New `tests/round7.test.cjs` has 8 tests; updated
  `tests/core.test.cjs` (array save rejected, parse damage flags) and
  `tests/round3-integration.test.cjs` (new helper names in the VM list).
- **Deploy:** code commit
  `84dcce65f7a1d4fa6ff6cc880910e696bdf68142` deployed through GitHub Pages;
  cache-busted live `js/game.js` SHA-256 matched the local
  `1dc8275a605075c6f2b42c64ca5726c510660c17402a20b0e990b74de20fee46`. Docs
  are published in a separate follow-up commit so the verified code build is
  kept separate.

### Worker publish payload (not sent, left for approval)

The live Worker still runs its previous source; the round-6 atomic quota fix
is source-only. To make it live, send the exact workspace bytes to the
existing Freebuff Sites project for `presence/` (site id
`b5db6ba3-9c9f-4993-959d-98a89a08cfba`):

| Item | Value |
|---|---|
| Worker module | `presence/worker.js`, 17,050 bytes, SHA-256 `f7581f07458d77a39fd1739d7424ed6c73e21730234af880145588f91129602f` |
| Manifest | `presence/manifest.json`, 153 bytes, SHA-256 `fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`; entrypoint `worker.js`, compatibility date `2026-12-01`, one ESM module `worker.js` |
| D1 binding | `PRESENCE_DB` (unchanged) |
| Schema | `presence/schema.sql`, 987 bytes, SHA-256 `6a57f4d0372bfb5624f7c8065eea0e6afa9b2d84d79fd8866bc5aaf6c8c9b46f`; four tables and two indexes, also ensured on first request |
| Client | no change; `js/presence.js` and `js/leaderboard.js` endpoints unchanged |

### What is left after round 7

- The Worker production publish still needs an explicit yes; until then the
  live service runs the pre-round-6 quota SQL. Bosses under 50 % were left
  untouched as instructed.
- Physical phone hardware and real mobile radio/SCTP loss were not available
  in this environment, as accepted in round 5.
- The live shared board contains run entries created by earlier audit/soak
  checks as well as player runs; the Worker has no delete endpoint, so those
  entries were not removed.
- No new functional defect remained after the round-7 checks.

## Part N. 2026-12-29 audit round 8: clean shared board, cleanup source, save versioning, audio/focus and sweep

### Findings and fixes

1. **Shared board held 30 audit/soak entries.** The Worker source now has a
guarded admin route `POST /leaderboard/cleanup` (`handleLeaderboardCleanup`,
`cleanupAuthorized`, `cleanupIdsList`, `parseCleanupBody`, `deleteRunsByIds`):
`Authorization: Bearer <env.LEADERBOARD_ADMIN_TOKEN>` is compared in constant
time, bodies are capped at 8192 bytes, 1–500 unique ids matching
`^[A-Za-z0-9-]{4,48}$` are validated, only those ids are deleted in chunks of
100, and the reply is `{ ok: true, deleted, count }`. Missing token = 503
`cleanup_disabled`, wrong token = 403 `forbidden`, bad body = 400
`bad_request`, oversize = 413 `too_large`, other methods = 405
`method_not_allowed`; re-runs are idempotent. The route is source-only and
was not published. On the client, `js/leaderboard.js` filters the 30 known
audit/soak ids plus any `probe-` id (`KNOWN_TEST_RUN_IDS`, `isKnownTestRun`,
`filterTestRuns`) from shared replies and merges, and adds an opt-in local
board (`?board=local`, `window.IRONBLOOD_LOCAL_BOARD = true`,
`window.IRONBLOOD_BOARD_MODE = 'local'` or
`localStorage.ironblood.boardMode = 'local'`): `fetchRuns` returns `[]` and
`submitRun` echoes the cleaned run without any shared GET/POST, and the status
line reads `LOCAL BOARD · AUDIT MODE — NOT SHARED`. `js/game.js` uses
`localBoardOnly`, `beginSharedFetch`, `submitLocalRun` and `submitRemoteRun`
to keep every function under 10 decisions. Live: default board showed
`SHARED ONLINE · 0 RUNS` with 0 rows (no known junk entries); `?board=local`
showed `LOCAL BOARD · AUDIT MODE — NOT SHARED` with zero requests to the
shared endpoint (`shots/r8-leaderboard-clean.png`).
2. **Save versioning, future saves and storage cleared while open.**
`Core.SAVE_VERSION = 3`; `parseSaveVersion`/`parseSaveState` report a newer
version as `{ value: null, damaged: false, future: true }`; older or
version-less saves migrate. `writeSave` appends `version: 3`. A future save is
backed up raw under `ironblood.save.future`, the main key is removed, fresh
defaults load and the title alert shows `SAVE FROM A NEWER VERSION`; if the
backup write fails the main key stays and `saveFutureProtected` blocks
overwrite. A `storage` event with a `null` save key resets the menu through
`freshSaveAfterClear`, sets `saveCleared` and shows `SAVED PROGRESS WAS
CLEARED`; a live run keeps playing and shows `SAVED PROGRESS WAS CLEARED IN
ANOTHER TAB. THIS RUN CONTINUES; SAVED PROGRESS WILL RESET WHEN IT ENDS.`; a
cleared best-score key resets the best to 0. Live: old save loaded RUNE /
sigrun / boss 3 / best 450 without warning and wrote version 3; future save
(v99) backed up intact, left the main key empty, loaded fresh defaults and
showed the alert; clearing save and best from a second tab reset the menu
(`name: ''`, `class: bjorn`, best 0) and showed `SAVED PROGRESS WAS CLEARED`,
while clearing during a run left `game.state: playing` with the notice
visible. Screenshots `shots/r8-future-save.png`, `shots/r8-cleared-save.png`.
3. **Audio and focus behaviour.** Audio starts locked before any gesture
(`unlocked: false`, `context: none`, loaded 0); the first real click unlocks
it and starts the `fight` track; pausing sets `musicDuck` 0.45 and resuming
returns it to 1; blur resets input and pauses solo/host play (guests stay
running); `resumeAudioContext()` on focus/visible
resumes a suspended context and mute state syncs through `storage`. Live:
window blur during a solo fight paused the game; P resumed it; SOUND OFF set
master gain 0; music 37 and effects 62 plus SOUND OFF survived a reload with
sliders at 37/62. Live checks had zero console errors and zero failed
requests.
4. **Docs and code sweep.** Removed dead `openEndRunFromMenu` and the unused
`diffPick`, `lobbyClassPick`, `endBoard` and `lbBoard` ids; fixed the Worker
wording (D1 stores runs, GET returns the top 500); documented cleanup, local
board mode, save versioning, storage clear, focus loss and audio; added `presence/cleanup-round8.json` with the exact 30-id payload; updated
the live Round-4 rank note and Part references; updated test counts and
coverage.

### Live checks (Chromium, 2026-12-29)

- **Desktop 1280×720:** clean board (`SHARED ONLINE · 0 RUNS`, 0 rows);
  all four classes (unarmed 135 HP, spear 100 HP, sword 125 HP, axe 100 HP);
  Bjorn charge ready (`charging: true`, `chargeReadyT: 0.45`,
  `chargeReadyFired: true`, status `CHARGE READY · RELEASE`, release attack);
  all 10 practice rounds across arenas 0–4. Zero console errors/failed
  requests.
- **Desktop 2560×1440:** no scroll overflow (2560×1440), start visible, board
  clean, all four classes, Sigrún charge ready (`chargeReadyT: 0.57`,
  `chargeReadyFired: true`), all 10 rounds/5 arenas, save RUNE/sigrun/hard/version 3 survived
  reload. Zero console errors/failed requests.
- **Phone 844×390 touch:** `.touch` active, no overflow (844×390), start inside
  viewport; all four classes with STRIKE/SPEAR/SWORD/AXE labels; touch STRIKE
  hold gave `touchAttack: true`, `.down`, `charging: true`, `chargeReadyT:
  0.067`, `chargeReadyFired: true`, release attacked; all 10 rounds/5 arenas
  with touch UI visible; clean board. Screenshot `shots/r8-phone-ready.png`. Zero console errors or
  failed requests.
- **Co-op:** two fresh contexts (local board mode) created room `23XRXM`,
  reached `CO-OP RAID` with both rosters (`BJORN HOST` / `HALVAR`), host
  started, both pages `playing`, 2 players, stage active, guest mode. Zero
  errors. **PvP:** room `W2C7KJ`, both reached `PVP DUEL 1V1` (`BJORN HOST` /
  `ASTRIÐ`), host started, both `playing`, `pvp: true`, 2 players, no stage
  and no boss. Zero errors.
- **Cross-browser:** Firefox 1589 and WebKit 2413 could not launch in this VM:
  Firefox fails with `libmozgtk.so` / missing GTK libraries and WebKit with
  `libatk-1.0.so.0: cannot open shared object file`; no root/sudo is available
  to install OS libraries. Firefox/WebKit live runs remain unverified.
- **Tests:** `node --test tests/*.test.cjs` → **228 tests, 228 pass, 0 fail**;
  `npm run test:coverage` → `js/core.js` **100 % lines, 99.46 % branches,
  100 % functions**; `node --check` passed on `js/core.js`, `js/game.js`,
  `js/audio.js`, `js/leaderboard.js` and `presence/worker.js`. New
  `tests/round8.test.cjs` (3 tests); updated core, leaderboard,
  leaderboard-state, presence, round3-integration, round7 and refactor tests.
- **Deploy:** code commit
  `2b96cf1f80d15cc03a2255275d3b0567d5317cca` (tree
  `bfc232f538c3a2e348e2bfbbbe7171b816f8d1fc`) published to GitHub Pages;
  Pages build `built` at 2026-12-29T01:44:35Z. Cache-busted live SHA-256
  matched local for `index.html`, `js/game.js`, `js/core.js`, `js/audio.js`,
  `js/leaderboard.js` and `presence/worker.js`. Docs and the cleanup payload
  are published in a separate follow-up commit.

### Worker publish payload (not sent, left for approval)

The live Worker still runs its earlier source; the round-6 atomic quota fix
and round-8 guarded cleanup route are source-only. Send the exact workspace
bytes to the existing Freebuff Sites project for `presence/` (site id
`b5db6ba3-9c9f-4993-959d-98a89a08cfba`):

| Item | Value |
|---|---|
| Worker module | `presence/worker.js`, 20,406 bytes, SHA-256 `41102abb9bc4fdc84cc52b652093f8dd41b83d00bd4f263572200659bec4f9fa` |
| Manifest | `presence/manifest.json`, 153 bytes, SHA-256 `fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`; entrypoint `worker.js`, compatibility date `2026-12-01`, one ESM module `worker.js` |
| D1 binding | `PRESENCE_DB` (unchanged) |
| Environment variable | `LEADERBOARD_ADMIN_TOKEN` = long random admin secret (missing gives 503 `cleanup_disabled`) |
| Schema | `presence/schema.sql`, 987 bytes, SHA-256 `6a57f4d0372bfb5624f7c8065eea0e6afa9b2d84d79fd8866bc5aaf6c8c9b46f` (unchanged) |
| Cleanup payload | `presence/cleanup-round8.json` (`{"ids":[...30 known audit ids...]}`) |

After publishing and setting the secret, remove the 30 known junk rows:

```sh
curl -sS -X POST https://ironblood-presence-qga9kt-preview.freebuff.site/leaderboard/cleanup \
  -H "Authorization: Bearer $LEADERBOARD_ADMIN_TOKEN" \
  -H "Origin: https://campbellohlsen.github.io" \
  -H "Content-Type: text/plain" \
  --data-binary @presence/cleanup-round8.json
```

Expected reply `{"ok":true,"deleted":30,"count":0}` when no other runs
exist. Until then the client filter hides the known ids from players.

### What is left after round 8

- The Worker production publish still needs an explicit yes; until then the
  live service runs the pre-round-6 quota SQL and has no cleanup route. The
  client filter already hides the known audit entries from players.
- Firefox and WebKit live runs are blocked by missing OS shared libraries in
  this VM (`libgtk-3` / `libatk-1.0`); they could not be verified here.
- Bosses under 50 % and physical phone hardware were left untouched as
  instructed.
- No new functional defect remained in the Chromium live checks.

---

## Part O. 2026-12-29 audit round 9: host silence, pause cards, reconnect, save edges and real-fight performance

Round 9 went past the round-8 smoke checks into live co-op/PvP stress, save
migration chains, reconnect and rematch flows, and measured fight frame time.
It found and fixed six real bugs. The fixes follow the quality order: network
silence rules first (concurrency), then guest overlay state (resources), then
save validation (data edges). No rebalance or gameplay change was made.

### Problems found and fixed

1. **Paused PvP guest falsely saw `THE HOST LEFT`.** A host tab hidden or
   paused for more than 7 s while the guest was paused looked like a dead host.
   `isPvpHostSilent()` now returns true only when `game.state === 'playing'`.
   Live evidence (room `4622AD`): host snapshots stopped for 7.8 s while the
   guest was paused; the guest stayed paused with `duelEnd` hidden and
   `lastHostSeenAgo` 7912; restoring snapshots and resuming the host put both
   players back in play. With snapshots still stopped while playing, the guest
   ended with `THE HOST LEFT` / `PVP DUEL · ABANDONED` / `The host connection
   was lost.`, the rematch button hidden and `net.conn` null; the host saw
   `OPPONENT LEFT`.
2. **Co-op guest had no silent-host timeout.** A host that stopped sending
   snapshots left the guest in a dead raid forever. Added
   `isCoopHostSilent()` and `handleCoopHostLost()`, which return a playing
   guest to the menu with `The host connection was lost.` after 7 s. Live
   evidence: suppressing host snapshots in room `GS8A9C` moved the guest to the
   menu with the error-coloured message while the host listed 1 player.
3. **Resuming a paused duel could kick the paused rival as silent.** The host's
   rival `lastSeen` entry aged during the pause. `refreshHostPeerSeen()` is now
   called from `resumeHostGame()` to reset the seen clock for every peer. Live
   evidence: after a 7.8 s paused-host gap, host resume returned both pages to
   `playing` instead of dropping the rival; covered by the seventh round-9 test.
4. **Stale guest pause card and quit label.** After an overlay closed or a
   guest left a raid, the next guest local pause could reopen with wrong
   classes or an old quit label. `showGuestPause(false)` now removes both
   `guest` and `local-pause` classes, and `hideAllOverlays()` clears them and
   resets the quit label. Live evidence: third player in `GS8A9C` left through
   the guest pause (`LEAVE THE RAID`), the pause card returned clean
   (`['pause-card']`) and the quit label reset to `QUIT RUN`; a guest whose
   host ended the raid left the end screen with the pause card hidden.
5. **Same-peer reconnect rejected while the old socket was closing.** The host
   treated the closing link as still current. `registerHostConn()` now replaces
   it through `replaceStaleConn()` and installs the fresh entry. Live evidence:
   the third player in room `GS8A9C` left mid-fight and rejoined the same room;
   both pages returned to 3 players and slots `[0,1,2]`. Covered by unit and
   live tests.
6. **Save edges: explicit null version and corrupt cross-tab save in the menu.**
   `{"version":null}` was accepted as healthy; `saveFieldsDamaged()` now marks
   an explicit null or unparseable version as damaged while a missing version
   still migrates. A corrupt save written by another tab while the title screen
   was open was silently ignored; `applyExternalDamagedSave()` and
   `handleExternalParseFailure()` now reset the menu to a fresh saga with
   `SAVED PROGRESS WAS DAMAGED` and remove the bad key, while a live run keeps
   playing. Live evidence: v1 and v2 saves loaded with all fields and wrote
   version 3; corrupt v2 and null version reset the menu, removed the key and
   showed the damaged alert; a quota failure left the raw save unchanged and
   showed the storage note on the menu and the in-fight notice in a live run,
   clearing after recovery; two tabs synced valid name/class/difficulty changes,
   then a corrupt write from tab B reset tab A to a fresh saga with the damaged
   warning and tab B showed `SAVED PROGRESS WAS CLEARED`. Existing saves keep
   working and migrate.

### Live checks (Chromium, 2026-12-29, local board mode for audit actions)

- **Default board:** `SHARED ONLINE · 0 RUNS` with 0 rows; no audit run posted
  to the shared board.
- **Desktop 1280×720:** all four classes (Bjorn 135 HP unarmed, Astrið 100 HP
  spear, Halvar 125 HP sword, Sigrún 100 HP axe); Bjorn movement delta 99.3;
  all classes reached `CHARGE READY · RELEASE`, fired the ready pulse and
  released a charged hit; save `RUNE`/sigrun/hard/version 3 survived reload
  without warning. Zero console errors/failed requests.
- **Desktop 2560×1440:** no scroll overflow, all 10 practice rounds mapped
  arenas 0,0,1,1,2,2,3,3,4,4 with active stage/HUD, all four classes, Sigrún
  charge ready. Zero errors.
- **Phone 844×390 touch:** `.touch` active, no overflow, start inside viewport;
  all four classes showed STRIKE/SPEAR/SWORD/AXE; real CDP touch hold gave
  `touchAttack: true`, `.down`, `charging: true`, `readyT 0.35`,
  `chargeReadyFired: true`, status ready and a release attack; all 10 rounds/5
  arenas showed touch UI. Screenshot
  `shots/r9-phone-ready.png`. Zero errors.
- **Co-op stress (room `GS8A9C`):** host and guest reached `CO-OP RAID`, both
  entered play; a third player joined late and all three screens showed 3
  players in slots `[0,1,2]`; the third opened local pause (`local-pause`,
  `guest`, `LEAVE THE RAID`), resumed cleanly, then left through pause and the
  host/guest returned to 2 players with the host status `You left the raid.`,
  the third's pause card clean and quit label reset to `QUIT RUN`; the third
  rejoined mid-fight and all screens returned to 3 players; a guest local pause
  followed by host `endGame(true)` left the guest's SAGA COMPLETE end screen
  with the pause card hidden and clean; closing the host victory leaderboard
  through `#lbBackBtn` returned to the menu. A second room's host left mid-fight
  and the guest reached the menu with `The host closed the raid.`; in a third
  room a silent host sent the guest to the menu with `The host connection was
  lost.` in error colour while the host listed 1 player. Zero errors.
- **PvP stress (room `4622AD`):** lobby showed `PVP DUEL 1V1`; both entered
  play with `pvp: true`, 2 players, no boss/stage and arena 0; a third joiner
  was refused with `That duel is already in progress.`; host pause paused the
  guest with the guest pause card visible; 7.8 s without host snapshots while
  the guest was paused did not end the duel; snapshots restored and host resume
  put both back in play; silence while playing ended the guest with
  `THE HOST LEFT` / `PVP DUEL · ABANDONED`, rematch hidden and `net.conn` null,
  while the host saw `OPPONENT LEFT`; both returned to a clean menu. A fresh
  duel then tested rematch both ways: host `endPvpRound` gave the guest DEFEAT
  with `BJORN vs SIGRÚN`; guest REMATCH put both in play at HP 135/100, time
  0.6; host ending a guest win gave the guest VICTORY `SIGRÚN vs BJORN`; host
  REMATCH restarted play; host `duelMenuBtn` returned both to the menu with the
  rival status `The host left the duel.`. Zero errors.
- **Save and storage chain:** v1 legacy save loaded `RUNE`/sigrun/boss 2/cycle
  2/upgrades `["vigor"]`/hard/volumes 40/70 with the warning hidden and wrote
  version 3; v2 save loaded `SKADI`/boss 5 and wrote version 3; corrupt v2
  (`upgrades: "not-array"`) and `{"version":null}` both reset, removed the
  key and showed `SAVED PROGRESS WAS DAMAGED`; quota failure on the menu set
  `saveWriteFailed`, kept the raw save unchanged and showed the storage note,
  then cleared and wrote version 3 after recovery; inside a live run the
  quota notice appeared in `#gameNotice` and cleared after a successful write;
  two tabs synced `SKADI`/sigrun/hard then astrid/easy; a corrupt write from
  tab B reset tab A to a fresh saga with the damaged warning and tab B showed
  `SAVED PROGRESS WAS CLEARED`. Zero errors.
- **Real-fight performance (8 s live solo fight, 1280×720):** 1,244 rAF frames,
  average 16.67 ms, p50 16.7 ms, p95 16.7 ms, p99 16.8 ms, max 16.8 ms, 0
  frames over 33 ms, 0 long tasks; 1,440,996 2D canvas calls = 1,158.4 per
  frame (top: beginPath 336,053, fill 180,448, stroke 160,262, arc 156,481);
  JS heap 11.5 MB at start to 8.0 MB at end; movement keydown-to-move median
  2.6 ms; tap release-to-attack 4.0–9.8 ms. (The keydown-to-keyup span in the
  harness was 105–116 ms due to CDP event delivery, so keydown-to-attack
  111–125 ms including that synthetic hold is not a game-side delay.) Zero
  errors.
- **Two-player raid soak (50 s, room `DM4C8F`):** 20 real-input movement/attack
  cycles per page; window listeners stayed 32 on both host and guest for every
  sample; CDP JS heap used stayed 5.1–11.7 MB on the host and 4.5–6.3 MB on the
  guest; host `net.conns` 1, guest 0, `closeTimers` 0; both screens remained
  `playing` with 2 players and no errors. This was a 50 s sample, not a full
  30-minute raid soak.
- **Tests:** `npm test` → **235 tests, 235 pass, 0 fail**; `npm run
  test:coverage` → `js/core.js` **100 % lines, 99.46 % branches, 100 %
  functions**; `node --check` passed on the changed JavaScript files. Added
  `tests/round9.test.cjs` (7 tests); updated
  `tests/round3-integration.test.cjs` (corrupt other-tab save on the menu now
  resets; extended loaded-helper list) and docs counts.
- **Deploy:** code commits
  `2c4f98b2fa6d0a1dd3f5a000ed6fb34ae59a5ffc` and
  `c47750cc9e32571c244c43f49bde6aa5b189752f` were pushed to `main`; cache-busted
  live SHA-256 matched the local `js/game.js` (`403071` bytes,
  `c68737b4703de8e0...`) and `js/core.js` (`57039` bytes,
  `98db8f8d...`) on the live Pages site. Docs are published in a separate
  follow-up commit.

### Worker publish payload (not sent, left for approval)

The live Worker still runs its earlier source; the round-6 atomic quota fix
and round-8 guarded cleanup route remain source-only. The round-9 code did not
change `presence/worker.js` (20,406 bytes, SHA-256
`41102abb9bc4fdc84cc52b652093f8dd41b83d00bd4f263572200659bec4f9fa`). See Part
N for the exact manifest, schema, `LEADERBOARD_ADMIN_TOKEN` secret and cleanup
payload (`presence/cleanup-round8.json`). Until approval and publish, the
client filter hides the known audit entries.

### What is left after round 9

- The Worker production publish still needs an explicit yes; until then the
  live service runs the pre-round-6 quota SQL and has no cleanup route. The
  client filter already hides the known audit entries from players.
- Firefox and WebKit live runs are blocked by missing OS shared libraries in
  this VM (`libgtk-3` / `libatk-1.0`); they could not be verified here.
- The two-player raid soak was 50 s, not the full 30 minutes suggested in the
  round-9 brief; listeners and heap were stable in the sample, but a full
  30-minute real-input soak was not run here.
- Bosses under 50 % and physical phone hardware were left untouched as
  instructed.
- No new functional defect remained in the Chromium live checks.

---

## Part P. 2026-12-29 audit round 10: 30-minute co-op soak, visibility/sleep input, tab-close saves, boss-death races and all-arena performance

Round 10 went past round 9 with a full 30-minute two-player co-op raid soak,
edge cases around pausing, sleeping tabs, tab close, boss death animation and
game-over rematch/menu paths, plus real-fight measurements on all five arenas.
It found and fixed six real bugs plus two boss-death races. Fixes followed the
quality order: concurrency/input state first, then resources/lifecycle, then
save edges and end-state guards. No rebalance or feature change was made.

### Problems found and fixed

1. **Hidden or blurred guest left stale input and could fire a held charge on
   the host.** A phone that slept while holding a direction or attack stopped
   sending frames, so the host kept moving or charging the remote fighter; a
   later neutral packet could release that stale charge as an unrequested
   attack. Hidden/blur now calls `resetInput()` then `flushGuestNeutralInput()`,
   which sends `guestSendInput(true, true)` with a `c: 1` cancel flag.
   `hostHandleInput()` handles a non-stale `c` packet as neutral movement plus
   `clearPlayerHeldInput()`, clearing charge, block, taps, dash and remote flags
   without starting an attack. Live evidence (co-op room `UK837G`): guest held
   `KeyJ`, host remote guest showed `charging: true, netAtk: true`; guest
   `visibilityState` hidden + `visibilitychange` gave host remote guest
   `charging: false, netAtk: false, blocking: false, attack: false, mvx: 0,
   mvy: 0`, guest local charging false and `net.hiddenAt > 0`; waking refreshed
   host-seen (`performance.now() - net.lastHostSeenAt < 2000`) and no attack
   fired. Host pause while the guest held a charge showed the same clean clear
   (`charging: false, netAtk: false, attack: false`), and resume put both back
   in `playing` with no attack.
2. **Host pause kept a remote guest charge that was released on resume.**
   `resetInput()` deliberately clears only the local fighter, so the host's
   remote guest kept `charging`/`netAtk` across a pause and fired on the first
   resumed frame when the guest sent neutral input. `pauseHostGame()` now calls
   `clearPartyHeldInput()` (built on `clearPlayerHeldInput()`), clearing every
   fighter's held charge/block/taps and remote input flags. Covered by unit and
   live room `UK837G`.
3. **Hidden host upgrade auto-picked on wake.** The 30 s upgrade auto-pick
   clock kept running while the page was hidden. `onVisibilityChange()` records
   `net.hiddenAt`; `hostNetTick()` skips auto-pick while `detailDocHidden()`, and
   `noteVisibleWake()` (visible plus window `focus`) adds the hidden time to
   `game.upgradeAt`. Live evidence (co-op room `QBEBAX`): with a deadline expired
   29 s earlier, 800 ms hidden kept `game.state === 'upgrade'` and
   `picks: [null, null]`; after wake `upgradeAt` shifted by 973.1 ms
   (`hiddenAt 0`) and the state stayed `upgrade` without an auto-pick.
4. **A waking guest could be kicked as a silent-host loss.** `lastHostSeenAt`
   aged during a long sleep, so the first wake frame could run the 7 s silence
   check before fresh snapshots arrived. `noteVisibleWake()` (called from
   `onVisibilityChange()` and the new `focus` listener `onWindowFocus()`) now
   sets `net.lastHostSeenAt = now` for a welcomed guest. Live evidence: room
   `UK837G` guest stayed `playing` after wake with a fresh host-seen delta.
5. **A valid name focused when the tab closed was lost.** Names saved only on
   change/blur/Enter. `pagehide` now runs `flushPendingNameSave()`: a focused
   `menuNameEl` or `lobbyNameEl` with an allowed, cleaned name that differs from
   `save.name` sets `nameMustPick = false`, updates `save.name`, syncs the other
   field and calls `writeSave()` once before `destroyPeer()`. Invalid, unchanged
   or non-name focus skips the write; `tests/round9.test.cjs` still sees its
   pagehide call list unchanged. Live evidence: focused `#menuName` typed `RUNE`
   then reloaded without blurring; after reload the save was `{name: 'RUNE',
   version: 3}` and the field showed `RUNE`. Unit covers invalid, unchanged,
   lobby-field and non-name focus cases.
6. **A bfcache restore of an online page left a frozen session.** `pagehide`
   destroys the peer; a persisted `pageshow` restored the old host/guest state
   with no live link. `onPageShow(e)` now resets input for solo and calls
   `goToMenu('The online session ended while the page was away.', '')` for host
   or guest when `e.persisted` is true. Covered by the round-10 unit test and
   pageshow binding check. (No real bfcache round-trip was forced in the live
   browser; the handler and binding are unit-tested.)
7. **Boss-death races.** Two `killBoss()` calls in one frame are idempotent
   (the second returns while `dying`), and `finishBossDeath()` now also requires
   `game.state === 'playing'` so a second resolve cannot reopen the upgrade or
   end screen. `updateAllDownState()` defers defeat while `boss.state ===
   'dying'`, so a killed boss still resolves if every player is down or the
   last teammate quits during the death animation. Live evidence (room
   `UK837G`): `killBoss(); killBoss();` gave `scoreDelta: 1500, killsDelta: 1,
   bossState: 'dying', slainTexts: 1`; with host dead and the guest quitting
   during the animation the host reached `game.state === 'upgrade'` (not
   `ended`) with 1 player.

### Live checks (Chromium, 2026-12-29, local board mode for audit actions)

- **Desktop 1280×720:** menu loaded, all four class cards; all four classes
  reached `CHARGE READY · RELEASE` with ready pulse fired (Bjorn 135 HP,
  Astrið 100, Halvar 125, Sigrún 100); leaderboard opened and closed; name save `RUNE`/version 3 survived focused reload; zero console
  errors/failed requests.
- **Desktop 2560×1440:** no scroll overflow (2560×1440); all 10 practice chips
  present mapping arena indexes 0–4 as rounds 0,2,4,6,8; all four classes ready
  at 135/100/125/100 HP; leaderboard showed `LOCAL
  BOARD · AUDIT MODE — NOT SHARED`; save `RUNE`/version 3; zero errors.
- **Phone 844×390 touch:** `.touch` active, scroll size 844×390, start button
  inside viewport, four classes, touch UI visible; CDP touch hold on AXE gave
  `charging: true`, `readyT: 0.917`, `chargeReadyFired: true`, `.down`,
  `touchAttack: true`, status `CHARGE READY · RELEASE`; release started an
  attack. Screenshot `shots/r10-phone-ready.png` viewed. Zero errors.
- **Co-op live rooms:** `UK837G` covered guest hidden/held charge cancel, wake
  host-seen refresh, host pause clear/resume, double boss kill and dead-host /
  guest-quit during boss dying; `SR9RHJ` defeat end screen (`TRY AGAIN` / `LEAVE
  THE RAID`), host `againBtn` rematch returned both to `playing` with 2 players,
  guest `leaveEndBtn` + host `endMenuBtn` returned both to `menu`; `YWTKSD`
  victory auto-opened the host ledger (`lbSummaryBtn` visible), summary showed
  `SAGA COMPLETE` / `NEW CYCLE`, host `againBtn` rematch returned both to
  `playing`, guest leave + host menu both reached `menu`; `QBEBAX` covered hidden
  upgrade auto-pick grace. Zero game errors.
- **PvP live rooms:** `PGKM5V` host win showed guest `DEFEAT` with rematch
  visible; guest REMATCH returned both to `playing` at HP 100/125; host win
  again and host REMATCH returned both to `playing`; host `duelMenuBtn` returned
  both to `menu` with guest status `The host left the duel.`; `AKZCFF` guest quit
  mid-fight gave host `OPPONENT LEFT`, rematch hidden/disabled, host menu clean;
  `F44QM8` host quit mid-fight gave guest `THE HOST LEFT` / `PVP DUEL ·
  ABANDONED`, rematch hidden, guest menu clean. Zero errors.
- **Solo game-over and visibility:** defeat screen `VALHALLA WAITS` / `TRY
  AGAIN`, rematch returned to `playing` with a fresh run (`runActive true`), menu
  button returned to `menu`; victory auto-opened ledger, summary showed `SAGA
  COMPLETE` / `NEW CYCLE`, rematch started `cycle: 2` with `highestBoss: 0`, menu
  returned clean; holding `KeyJ` to charge then hiding paused the game and
  cleared the charge/keys (`charging: false, keys: 0`) with no auto-attack on
  wake or resume; zero errors.
- **Per-arena real fights (1280×720, real movement/tap input, boss fight active
  on each arena; draw calls counted separately in a 700 ms wrapped pass):**

  | Arena / boss | Frames | Avg rAF | p95 / max | Long tasks | Draw calls/frame | Heap start→end | Move latency worst | Attack latency worst |
  |---|---|---|---|---|---|---|---|---|
  | 0 Skarn | 160 | 16.67 ms | 16.8 / 16.8 ms | 0 | 1,102 | 28.7→30.7 MB | 21.4 ms | 10.8 ms |
  | 1 Vargr | 163 | 16.87 ms | 16.8 / 33.4 ms | 0 | 1,542 | 40.1→28.8 MB | 8.5 ms | 9.0 ms |
  | 2 Mordred | 159 | 16.67 ms | 16.8 / 16.8 ms | 0 | 1,553 | 31.1→34.0 MB | 10.1 ms | 9.9 ms |
  | 3 Eirvíg | 164 | 16.67 ms | 16.8 / 16.8 ms | 0 | 1,170 | 43.2→34.5 MB | 6.7 ms | 8.3 ms |
  | 4 Hrímgrim | 177 | 16.95 ms | 16.8 / 33.4 ms | 0 | 1,150 | 44.2→31.2 MB | 7.1 ms | 8.8 ms |

  Worst arena average 16.95 ms (arena 4), worst single frame 33.4 ms
  (arenas 1 and 4), worst draw calls 1,553/frame (arena 2), worst tracked
  movement latency 21.4 ms and tap-release-to-attack 10.8 ms (both arena 0).
  Each arena recorded 2 tracked KeyD movement samples (the loop alternated
  `KeyA`/`KeyD` and only `KeyD` was instrumented) and 4 tap-attack samples;
  this is a small latency sample per arena, not a full distribution.
- **Two-player co-op raid soak (full 1800 s, room `N5F795`, two same-origin
  game iframes in one tab with real PeerJS host/guest and real key events,
  60 s samples, 31 samples; host `visibilityState` hidden for 20 s at elapsed
  540 s then restored and resumed with `KeyP`):** both pages stayed `playing`
  with 2 players and boss HP 952/952 intact across the run (guest paused only
  during the hidden test); host and guest each recorded 100,403 / 100,398 rAF
  frames, weighted average 17.93 ms, worst p95 33.3 ms, max 66.7 ms, 7,431
  frames over 33.3 ms (~7.4%), 31 over 50 ms, 0 long tasks, 0 errors; shared
  JS heap 16,182,745–45,565,623 bytes (16.2–45.6 MB), pending timers 0–3,
  listener adds/removes 2/0 (final sample 0/0), host `net.conns` 1, guest 0,
  `closeTimers` 0, guest `snapSeq` 31,301, guest `lastHostSeenAgo` 37 ms at the
  end. Hidden test: before both `playing`; after hide host `paused`, guest
  `paused`; after show both `playing`, `recovered: true`, `recoverMs: 20,424`,
  after-recover boss 952/952, 2 players, snapSeq 9,762, errors `[]`. **Caveat:**
  the two iframes share one renderer, so `performance.memory` heap and rAF
  timing are identical per side and cannot be attributed separately to host or
  guest; listener/timer/state/network counters are per iframe. A separate
  device or separate renderer process was not available in this VM.
- **Tests:** `npm test` → **242 tests, 242 pass, 0 fail**; `npm run
  test:coverage` → `js/core.js` **100 % lines, 99.46 % branches, 100 %
  functions**; `node --check js/game.js` passed; all named functions stay under
  10 decisions. Added `tests/round10.test.cjs` (7 tests) and updated
  `tests/round8.test.cjs` to load the new visibility helpers in its sandbox;
  `tests/round9.test.cjs` needed no change.
- **Deploy:** code commit
  `ebb7f5b6e967c95b7361cf59462c366992d4230e` pushed to `main`; GitHub Pages
  build for that commit reached `built`; cache-busted live `js/game.js` matched
  the local file (`406,617` bytes, SHA-256 `e978b53d32028c192c1b670d...`).
  Docs are published in a separate follow-up commit.

### Worker publish payload (not sent, left for approval)

The live Worker still runs its earlier source; the round-6 atomic quota fix
and round-8 guarded cleanup route remain source-only. Round 10 did not change
`presence/worker.js` (20,406 bytes, SHA-256
`41102abb9bc4fdc84cc52b652093f8dd41b83d00bd4f263572200659bec4f9fa`). See Part
N for the exact manifest, schema, `LEADERBOARD_ADMIN_TOKEN` secret and cleanup
payload (`presence/cleanup-round8.json`). Until approval and publish, the
client filter hides the known audit entries.

### What is left after round 10

- The Worker/D1 production publish still waits for an explicit yes; until then
  the live service runs the pre-round-6 quota SQL and has no cleanup route.
  Round 10 did not publish it.
- Firefox and WebKit live runs remain unverified (missing OS shared libraries
  in this VM).
- The 30-minute soak ran two iframes in one renderer, so host/guest heap and
  frame timing are shared; a two-device / two-renderer soak and a real phone
  OS sleep test remain unverified. `onPageShow` bfcache reset is unit-tested
  only, not forced with a real bfcache round-trip; the phone sleep/wake and
  hidden-upgrade tests used visibility overrides.
- Per-arena latency samples were small (2 tracked movement + 4 attack samples
  per arena); a larger sample and both movement directions would tighten the
  worst-case figures.
- Bosses under 50 % and physical phone hardware were left untouched as
  instructed.
- No new functional defect remained in the Chromium live checks of the changed
  paths.

## Part Q. 2026-12-29 round 11: Discord sign-in, save v4 and source-only Worker OAuth

- **Client UI:** a "Sign in with Discord" button sits beside the Viking name
  field on the title screen and co-op lobby, with the unmodified official
  Discord logo shape and `#5865F2` colour in `assets/discord-logo.svg`. The
  button carries `hidden` by default and is shown only when `CLIENT_ID` in
  `js/discord.js` is a valid numeric id; while empty, free name entry is
  unchanged. No secret or token is in the client.
- **OAuth2 in the Worker (source-only):** `/auth/discord/start`,
  `/auth/discord/callback` and `/auth/discord/session` use the authorization
  code flow, one-time D1 state (600 s), PKCE `S256`, scope `identify` only,
  no bot token/bot user/extra scopes, one-time login codes (120 s), an allowed
  Origin check for the session exchange and a popup HTML reply with an escaped
  `postMessage` target origin. Access tokens stay in the Worker; secrets are
  `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`; redirect URL is
  `https://ironblood-presence-qga9kt-preview.freebuff.site/auth/discord/callback`.
  The live Worker was **not** published; the cleanup route remains source-only
  too. `presence/README.md` lists the new source bytes/hashes and payload.
- **Lock and save:** after sign-in the cleaned Discord username fills both name
  fields, which become `readOnly` with `NAME FROM DISCORD · LOCKED` and a Sign
  out control. Input/beforeinput/change handlers, `setSavedName`,
  `checkNameInput`, `flushPendingNameSave` and `syncNameInputs` all keep the
  locked value; the verified numeric id is saved as `discordId` beside `name`.
  `Core.SAVE_VERSION = 4`; v3 and older saves migrate with `discordId: ""`,
  malformed ids drop to `""`, and a rejected name cannot keep a Discord lock.
  Sign out clears `discordId`, unlocks the fields and keeps the current name
  as free-entry text. A Discord username that fails the game filter is refused
  instead of locked in.
- **Checks:** `npm test` → **251 tests, 251 pass, 0 fail**; `npm run
  test:coverage` → `js/core.js` **100 % lines, 99.29 % branches, 100 %
  functions**; `node --check` passed on the changed scripts and Worker; all
  named functions stay under 10 decisions. Added `tests/discord.test.cjs`
  (9 tests) and updated core/presence/round-9 test expectations for save v4
  and six D1 tables. Live Chromium on the local preview at 1280×720 and
  844×390 touch: default hidden button, configured button and popup start URL,
  simulated Worker reply through the real client code, filled read-only name
  that rejects typing, reload persistence, sign-out and free rename, lobby lock
  and lobby sign-in button, no console errors and no layout overflow. The real
  Discord round-trip and real phone hardware remain unverified because no
  Discord application id/secret exists yet.
- **What is left before switching the button on:** create the Discord
  application, paste the redirect URL above, set Worker secrets
  `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`, put the numeric client id in
  `CLIENT_ID` in `js/discord.js`, approve and publish the Worker source
  (including the cleanup route and two new tables), then test one real sign-in
  and sign-out on the live site.

---

## Part R. 2026-12-29 audit round 11: production publish, signed-score leaderboard and cleanup

Campbell approved the production publish. No audio or arena art was changed.

### What changed

- **Production Worker:** `presence/worker.js` (37,441 bytes, SHA-256
  `1ab7fc4c5a6da267bd7da26c9d3173e7df26874a1e92f9befa7a5962f05f976e`)
  and `presence/manifest.json` (SHA-256
  `fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`) are
  deployed and published on the production environment of site
  `b5db6ba3-9c9f-4993-959d-98a89a08cfba` at
  `https://ironblood-presence-qga9kt.freebuff.site` (the domain differs from
  the old preview `ironblood-presence-qga9kt-preview.freebuff.site`). The
  production D1 binding `PRESENCE_DB` and the secrets `DISCORD_CLIENT_ID`,
  `DISCORD_OAUTH2` and `LEADERBOARD_ADMIN_TOKEN` are set. The Worker reads the
  Discord Client Secret from `DISCORD_OAUTH2`, not `DISCORD_CLIENT_SECRET`.
- **Discord app:** `CLIENT_ID` in `js/discord.js` is
  `1587314860222324758`; `WORKER_BASE`, `js/leaderboard.js` `ENDPOINT` and
  `js/presence.js` `ENDPOINT` point at the production Worker. The one redirect
  URL for the Discord app is
  `https://ironblood-presence-qga9kt.freebuff.site/auth/discord/callback`.
- **Leaderboard requires Discord sign-in:** `POST /leaderboard` verifies an
  HMAC-signed 30-day session token returned by `POST /auth/discord/session`
  (key derived from `DISCORD_OAUTH2`). Missing, malformed, expired or
  tampered tokens get HTTP 401 `discord_sign_in_required` with the clear
  message `Sign in with Discord to post a score.` and never touch the body or
  limit tables. `GET /leaderboard` stays open to everyone.
  `runs.discord_id` stores the verified id and is never returned publicly;
  older guest rows have no id and still list. The client stores the token
  under `ironblood.discord.session`, sends it only on score posts, shows a
  sign-in notice for signed-out or expired sessions, and clears it on sign-out.
- **Data and cleanup:** the production D1 was seeded with the preview board
  (32 runs), then `POST /leaderboard/cleanup` with
  `presence/cleanup-round8.json` returned
  `{"ok":true,"deleted":30,"count":2}`. The remaining runs are the real guest
  scores `WE WE` (1,060,596) and `Sung Jin Woo` (670,124). The temporary import
  route used for seeding was removed before the final Worker deploy and
  returns 404 in production.

### Findings and fixes

1. **Score posts trusted the client.** Before this pass a browser could post
   any run with no sign-in. Fixed with the signed Worker session token and
   server-side 401 refusal; guest rows were kept readable through a guarded
   `ALTER TABLE`/default `discord_id` migration. Covered by new Worker assertions
   for 401, bad/tampered/expired tokens, stored `discord_id`, hidden public id,
   legacy guest rows and untouched limit tables.
2. **Production had no database or secrets.** Fixed by adding production D1,
   migrating the 32 runs, setting the three secrets and checking the live
   routes (`/health` 200, start 302 with production callback, bad callback
   400, bad session `invalid_code`, no-auth post 401, cleanup without token
   403, removed import 404).
3. **Complexity after the auth additions.** `validUser`, `requestJson`,
   `handleLeaderboard` and `verifyDiscordSession` reached the 10-decision
   guard; split into small helpers and the guard passes again.
4. **No new functional defect remained in the live Chromium checks.** Live
   desktop 1280×720 and phone 844×390 showed the real button and logo, the
   production endpoints, the 2 real scores, no console errors and no layout
   overflow. No dependencies were added (`package.json` unchanged).

### Checks and remaining item

- `npm test` → **252 tests, 252 pass, 0 fail**; `npm run test:coverage` →
  `js/core.js` **100 % lines, 99.29 % branches, 100 % functions**. `node
  --check` passed on the changed scripts and Worker.
- Code commit `39661a85f4f5d9bb24b36722ec8d8455f0f7f13a` is deployed to GitHub
  Pages (`built`); cache-busted live SHA-256 matched local for `index.html`,
  `js/discord.js`, `js/game.js`, `js/leaderboard.js` and `js/presence.js`.
- **Real sign-in not completed:** the production start route reaches Discord's
  login page with the exact production callback, but a real sign-in, score
  post and sign-out need Campbell's Discord account and confirmation that the
  redirect URL is saved in the Discord app. This is blocked on Campbell for the
  next turn; nothing was guessed or simulated as a live sign-in.

## Part S — Round 14 deep audit (2026-12-29)

### Scope

Re-read the multi-mode Multiplayer menu and PvP/PvE room paths, the rewritten
calm phase-2 overlays in `js/bosstransform.js`, the presence client, settings
validation, run-id handling and the Worker auth/leaderboard routes with the
new tests. Fix order: overlay algorithms and memory, PvP/presence concurrency
and data structures, then UX/quality, tests and docs.

### Findings and fixes

1. **Phase-2 overlay draw cost.** Before this pass each overlay built new
   radial gradients for clouds, mist, wisps, halos and glows every frame (mock
   frame: 139 radial gradients total; Hrímgrim 57, Níðhöggr 19, Fáfnir 18,
   Syldr 12; 14 linear gradients). Overlays now create unit radial gradients
   once per canvas context and draw them with `translate`/`scale`/`globalAlpha`
   (warm frames: 4 radial gradients total, all boss overlays warm at 0 except
   Syldr's three orb glows and the Ironblood halo; linear unchanged), cache hex
   RGB and the reduced-motion `MediaQueryList`, hoist static boss geometry, cut
   per-frame callback/array allocation, and cap the tint canvas cache at 48
   entries with canvas zeroing. Syldr overlay/tint design and the first lines
   of `syldrBack`/`syldrFront` are unchanged. New
   `tests/bosstransform-draw.test.cjs` (5 tests) draws all ten overlays on a
   mock canvas and checks phase/dying gates, reduced motion,
   zero-alpha tint, eviction/reuse and warm radial budgets. Real-browser phone
   844×390 (dpr 2, touch) baseline averaged 18.38 ms/frame; under 4× CPU
   throttling phase-2 overlays averaged 65.08 ms/frame, with mean overlay delta
   −3.51 ms versus phase 1, max boss delta +32.36 ms (Skarn warmup) and 3–6
   new radial gradients per frame including non-overlay effects; heap was
   12.77 MB used and console/network stayed clean. No boss overlay produced a
   sustained frame-rate drop.
2. **Escape did not close the mode screen from the room-code input.** Found in
   the real desktop browser check: `onKeyDown` returned early for text fields,
   so focus in `#modeJoinCode` sent Escape to `handleTextFieldKey` and the mode
   screen stayed open. Added `handleTextFieldEscape` (closes modes and cancels
   joining) and a unit test; real browser check now closes modes and restores
   focus to `#multiplayerBtn`. Complexity guard stays green.
3. **PvP room edge cases.** Fixed stale same-peer reconnect routing (delete
   old map entry, then route by mode instead of raid removal), preserved a
   finished result when a guest leaves and hid/disabled REMATCH below the
   required room count, refreshed rematch availability on guest leave, sent an
   abandoned snapshot on active leave, and made host-offline/leave wording
   mode-aware (`duel` vs `match`). Added multiplayer-mode regressions.
4. **Mode-screen accessibility and messages.** Join errors now show in visible
   `#modeStatus` (`role="status"`) and focus `#modeJoinCode`; opening
   Multiplayer focuses the first mode card; closing or Escape restores focus
   to `#multiplayerBtn`. Settings `normalizeToggle` rejects unknown values
   instead of coercing, presence generation guard ignores stale in-flight
   beats after stop/start, and client run ids accept the Worker's 48-character
   range.
5. **Worker security and atomicity.** Discord OAuth start/session accept only
   `https://campbellohlsen.github.io` and localhost/127.0.0.1; login codes
   carry the issuing origin through additive `discord_login_codes.origin`
   migration and cannot be redeemed or burned from another origin. Run ids are
   owned by their first Discord author (403 `run_owned`, guarded upsert); name
   cooldown is reserved atomically with a guarded `INSERT ... ON CONFLICT(name)
   DO UPDATE ... WHERE` checked through `meta.changes`; per-IP quota stays
   atomic. `presence/worker.js` (40,556 bytes, SHA-256
   `43cbc61e5561d6d54ff5f99301581d119ae6ffea921ce41898f93ede7c375264`),
   `presence/schema.sql` (1,482 bytes, SHA-256
   `11719bb89f5c32219630a4b728a7019c440fd486eea8340ccc2e124a2cb4e06f`) and
   manifest (SHA-256 `fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`)
   were deployed to production and published on 2026-12-29. Live checks:
   `/health` 200, unlisted OAuth start origin 400, game origin start 302,
   unlisted session origin 403 `origin_not_allowed`, unknown code from game
   origin 400 `invalid_code` (origin-column migration succeeded), signed-out
   leaderboard POST 401 `discord_sign_in_required`, and GET returned the signed
   board.

### Checks

- `node --test tests/*.test.cjs` → **299 tests, 299 pass, 0 fail**; new tests:
  `bosstransform-draw` 5, `presence` 24, `discord` 10,
  `multiplayer-modes` 14. `npm run test:coverage` → `js/core.js` 100 % lines,
  99.36 % branches, 100 % functions (80 tests). `node --check` passed on all
  changed scripts and Worker. Complexity guard passed.
- Local real-browser checks (desktop 1280×720, phone 844×390 touch 2x): all
  four classes selectable and saved across reload; all ten bosses across all
  five arenas rendered phase-2 overlays with no console errors or failed
  requests; charged attack held to full readiness (`chargeReadyFired` true,
  ready flash decays, release produced a heavy attack); leaderboard opened;
  mode screen error/focus/Escape passed; touch STRIKE/DASH controls worked.
- Live GitHub Pages deployment, cache-busted hash match and live desktop
  1280×720, desktop 2560×1440 and phone 844×390 checks are completed in the
  round-14 release verification; the only remaining external item is a real
  Discord sign-in/sign-out round-trip with the owner's account.

## Part T — Round 15 deep audit (2026-12-29)

Scope: the files changed in the previous turns — `js/bosstransform.js`
soft-overlay drawing, gradient and tint caches and per-boss draw cost; the
leaderboard scaling, scrolling and rendering; the main-menu class lock; and
the Multiplayer mode screens.

### Problems found and fixed

1. **Warm overlay frames still allocated 17 gradients per boss.** Only the
   radial glow/mist/halo gradients were shared; Syldr's three orbs, the
   Ironblood core, Skarn's three ember columns, Mordred's two shafts and three
   veils, and Rán's five wave ribbons still called
   `createRadialGradient`/`createLinearGradient` every frame (4 radial + 13
   linear). All of them now use a per-context bounded gradient cache
   (`GRADIENT_CACHE_MAX = 64`) and draw under transforms with `globalAlpha`;
   Rán's cached unit wave gradient is oriented with a local transform along
   each ribbon's endpoints, and the orb and core gradients are reused under
   translate/scale. A failed gradient build restores canvas state in
   `finally`, and eviction is oldest-first instead of clearing the whole map.
   **Evidence:** mock tests assert zero radial and zero linear gradients on
   warm frames for every boss and for all ten bosses on one shared context.
   Real Chromium across all ten overlays on one 1280×720 canvas: old
   46.67 radial + 13 linear per combined frame → new 0 + 0; command time
   9.55/9.52 ms → 7.61/7.67 ms per combined frame with identical draw calls
   (344 fill, 79 stroke). Pixel comparison against the round-14 renderer at
   T=2.7, 6.2, rage-half and flipped: max channel diff ≤2/255, zero pixels
   over 2 (Syldr 1 pixel by 1; six bosses exact).
2. **Tint cache was FIFO, not LRU.** `cacheTint` returned a hit without
   refreshing insertion order, so a frame used every animation loop could be
   evicted while older untouched frames stayed. `getTint` now refreshes hits
   and releases evicted canvases (`width = height = 0`). **Evidence:** new
   test touches frame 0 in a full 48-entry cache, adds frame 48 and asserts
   frame 0 is kept while frame 1 is released.
3. **Leaderboard blocked the main thread for 500 rows and lost focus.**
   Opening with 500 merged rows took 91.9 ms synchronously plus a 63 ms layout
   task and built 5,537 DOM nodes; focus fell to `body` on open and again on
   close. The board now renders 40-row chunks and appends the next chunk with
   `insertAdjacentHTML` when the scroll comes within 1.5 viewports of the
   bottom; shared refreshes preserve loaded rows and scroll position; the dead
   `lbRowsEl.scrollTop` reset was removed. Opening focuses `#lbRows` with
   `preventScroll` (or `#lbBackBtn` when empty); `closeLeaderboard` returns
   focus to `#leaderboardBtn`. **Evidence:** local desktop open 19.6 ms sync
   with no long tasks, 40 rows / 477 DOM nodes (after shared refresh still 40
   rows); phone 844×390 open 18.3 ms sync, 27.9 ms to two frames, 2.5 ms per
   chunk append, no long tasks, 40 → 80 rows; scripting scroll to the bottom
   reached all 500 rows and the last row was visible. Focus checks return
   `lbRows` on open, `leaderboardBtn` on Escape.
4. **Missing-Peer host error was written to the hidden menu.** While
   `#multiplayer` was open (`game.state === 'modes'`), `pvpOpen()` and
   `hostOpen()` called `setMenuStatus()`, so the visible `#modeStatus` stayed
   empty. `setRoomOpenError()` now writes `#modeStatus` on the mode screen and
   `#menuStatus` only on the menu. Typing in `#modeJoinCode` also clears the
   stale mode error. **Evidence:** live/local browser probe with `Peer`
   undefined: `#modeStatus` shows "Could not load the multiplayer library…"
   while `#menuStatus` stays empty and the mode screen stays open; VM tests
   cover both host flows, menu fallback and input clearing.
5. **Lobby entry/leave dropped keyboard focus.** Selecting a mode card hid
   the focused card and left focus on `body`. `showLobby()` now focuses Copy
   Link for the host and Leave for a guest; leaving via the lobby Leave button
   runs `onLobbyLeaveClick()` and returns focus to `#multiplayerBtn`.
   **Evidence:** local browser focus checks returned `copyLinkBtn` in the 2v2
   lobby and `multiplayerBtn` after leaving; VM test covers both host/guest
   focus targets.
6. **Phone 844×390 mode screen had sub-5px text and 15–24px tap targets.**
   The max-height 470px rules scaled all mode type by `--s` (~6.9px on a
   390px-high stage): description text rendered at 4.7px, room-code input was
   14.5px high, Join Room 17.7px, Back 21.1px, PvP cards 31.2px. Clamped
   minimum type and minimum heights in the same media query now render
   readable labels (10–19px), PvP cards at 45.8px, PvE at 34.7px, room code
   and Join Room at 29–30px, Back at 36.1px, and lobby actions at 34.6–36.2px,
   all inside the 390px stage with no overflow. **Evidence:** local Chromium
   844×390 metrics and screenshots; card 637.9×256 at y=67 (bottom 323),
   lobby card bottom 340.

### Checks

- `node --test tests/*.test.cjs` → **310 tests, 310 pass, 0 fail** (303
  existing + 7 new: 5 in `tests/round15-audit.test.cjs`, 2 in
  `tests/bosstransform-draw.test.cjs`). `npm run test:coverage` →
  `js/core.js` 100 % lines, 99.36 % branches, 100 % functions (80 tests).
  Complexity guard passed.
- Local real-browser checks (desktop 1280×720, phone 844×390): chunked
  leaderboard open/scroll/refresh/focus; missing-Peer error, join error clear,
  lobby entry/leave focus; overlay pixel comparison; combined all-ten overlay
  benchmark; per-boss draw counts, memory, frame times and long-task cycling
  (no long tasks); phone mode/lobby layout and screenshots. A temporary
  comparison page flagged only its own `/favicon.ico` 404, not the game.
- Live release checks after deployment: recorded in the release report
  (cache-busted hash match, 1280×720, 2560×1440 and 844×390 touch checks for
  all classes, arenas, ten phase-2 bosses, co-op, PvP, saves,
  leaderboard, charged-attack ready light-up, console and network).
- Remaining external check: a real Discord sign-in/sign-out round-trip and
  signed score post still need the owner's Discord account; the Worker paths
  are covered by tests and curl.

## Part U — Round 16 deep audit (2026-12-29)

Scope: real-tab co-op and PvP matches to their result screens, mid-fight
reconnect, production Worker OAuth reject paths, a 30+ minute memory soak
across all ten phase-2 overlays, multi-touch/touch-only phone play, and the
full desktop/phone sweep.

### Findings and fixes

1. **Guest duel result payload mixed raid fields into PvP results.**
   Observed live in the 1v1, 2v2 and free-for-all guest tabs: `game.endInfo`
   carried the correct duel winner fields plus `victory:false`,
   `practice:false`, `newBest:false`, `cycle:1`, `roundIndex:0`,
   `title:"DUEL ENDED"`, `kicker:""`, `text:""`, `next:""`, zeroed raid score
   fields, `board:null`, `party:[]` and a `runId`; the host's payload had only
   the PvP fields. The result screen rendered correctly, but the guest shape
   could feed raid-only logic and gave normal duels a title meant for an
   abandoned result. `sanitizeEndInfo` now dispatches to a dedicated
   `sanitizeDuelEndInfo` with exactly `{ pvp, abandoned, silent, title, text,
   winnerId, loserId, winnerName, loserName, winnerTeam }` (title stays empty
   unless the host sent one, so `duelEndTitleText` keeps its `DUEL ENDED`
   fallback for an untitled abandoned result); raid results use
   `sanitizeEndCore` with `pvp:false` and no duel fields. The now-unused
   `addDuelEndFields` and `clearDuelEndFields` helpers were removed.
   **Evidence:** `tests/round16-audit.test.cjs` asserts the exact key sets for
   normal duel, abandoned duel and raid payloads, plus clamping of title,
   text, names, winner id and winner team; live guest tabs after the release
   deploy are checked below.
2. **One-time OAuth callback and login-code redemption had no concurrency
   test.** Sequential replay was already covered (reused state 400, reused
   login code 400 `invalid_code`) and production curl verified the reject
   paths, but simultaneous requests were untested. Added a Worker test that
   launches two callbacks with the same state (statuses `[200, 400]`, one
   Discord token exchange, state removed, one login code stored) and two
   session redeems with the same login code (statuses `[200, 400]`, the
   losing reply `invalid_code`, the winning reply `ok:true`, code removed).
   **Evidence:** `tests/discord.test.cjs` now has 11 tests, all passing.

### Verified live before the release deploy

- **PvE co-op round (Easy, two real tabs, real keyboard):** both players
  cleared stage wave 0 and hard wave 1, Skarn spawned and died, both reached
  the upgrade screen for round 0 with three cards, both picked card 1 and
  entered round 1 as `playing` with their boons; closing the guest mid-round
  left the host playing.
- **1v1 (room `389TKR`, 1280×720):** both players started, the fight ended
  with host DEFEAT and guest VICTORY, both tabs held the same
  `winnerId:1 winnerName:HALVAR loserId:0 loserName:BJORN`, rematch was
  visible and enabled, and a guest rematch click reset both to `playing`.
  Closing the guest mid-fight produced `OPPONENT LEFT` / `HALVAR left the
  duel.` on the host with rematch hidden and disabled. Zero errors, bad
  responses or failed requests.
- **2v2 (room `PHW3ZZ`, four tabs):** Bjorn + Astrið vs Halvar + Sigrun;
  team A VICTORY, team B DEFEAT, all four tabs held the same `winnerTeam:0`
  and winner fields; host rematch reset all four to `playing`. Zero errors.
- **Free-for-all (room `U2GY2V`, four tabs):** lobby kicker `FOUR VIKINGS ·
  ONE SURVIVOR`, 4/4 players; guest Bjorn won, the other three saw DEFEAT
  with the same `winnerId:1`; a guest rematch reset all four. Zero errors.
- **Mid-fight PvE rejoin (room `GS8V3E`):** guest closed during stage wave 0
  (host stayed `playing` with one player); a new guest tab joined the same
  room as Halvar and resumed `playing` with `welcome:true`, 2 players, one
  connection, the correct slot/class and lobby/touch hidden. Zero errors.
- **Production Worker `https://ironblood-presence-qga9kt.freebuff.site`:**
  `/health` 200; `POST /leaderboard` with no auth 401
  `discord_sign_in_required` and with `Bearer bad.token` 401; `POST
  /presence` and `POST /leaderboard` from `https://evil.example` 403
  `origin_not_allowed`; `/auth/discord/start` wrong origin 400 and allowed
  origin 302 to Discord with state/PKCE/identify; `/auth/discord/session`
  wrong origin 403 and unknown code 400 `invalid_code`; a fresh allowed
  state with a fake Discord code returned the popup `ok:false,error:"failed"`
  and a second callback with the same state returned 400 expired-link.
- **30.4-minute soak (`?r16soak`, 1,826 s, 184 samples):** all ten phase-2
  overlays cycled (281 boss changes, overlay on for every sample), nine full
  modes/PvE lobby/leaderboard/2v2 lobby/1v1 lobby cycles (27 Peer sockets
  created, 27 closed, 0 active, 0 errored), page listener total 103 for every
  sample, one pending timeout and one RAF throughout, zero page or console
  errors, three long tasks only at startup and the t≈381–383 s mode churn
  (max 75 ms). Heap sawtoothed 10.4–29.19 MB with buckets 13.09 → 15.38 →
  15.71 → 17.97 → 20.56 → 19.63 MB; after CDP `HeapProfiler.collectGarbage`
  the heap was 9.46 MB (runtime) / 9.22 MB (performance metric), below the
  16.5 MB first sample, so no leak or monotonic drift.
- **Multi-touch and touch-only boss (phone 844×390, touch, CDP touch
  events):** joystick + held STRIKE with two fingers produced
  `touchMoveX:-0.94`, `touchAttack:true`, `charging:true`, axe down; a third
  finger during charge started DASH (`dashT:0.067`, joystick still
  `-0.94`), and holding STRIKE resumed charging after the dash; block +
  movement worked with two fingers. A solo touch-only Easy run cleared both
  waves and Skarn in 35.45 s, reached the upgrade screen with three cards,
  tapped a card, started round 2 with one boon and the touch controls still
  visible; zero errors.

### Sweep and live release checks

After the release deploy the full sweep is repeated on the final live commit
in the release report: every class, every arena, all ten transformed bosses,
saves, leaderboard, charged-attack ready light-up, console errors and failed
requests at 1280×720, 2560×1440 and phone 844×390 touch, plus a live PvP guest
check of the slimmed duel `endInfo` and a cache-busted hash match.

### Remaining external check

A real Discord OAuth sign-in, signed score post and sign-out still need the
owner's own Discord account. The Worker's reject paths, one-time state/code
handling (including concurrency) and production endpoints are verified; no
valid Discord login code can be created without that account.

## Part V — Round 17 deep audit (2026-12-29)

### What changed

1. **Boss projectile speed drifted from the party boon average after a roster
   change.** `rescaleBossForParty()` updated HP, `dmgMul`, `speedMul`, `pace`
   and `castMul` when a player joined, left or rejoined mid-fight, but left
   `boss.projMul` at the old party average, so projectile and dash speeds
   stayed tuned for players who were gone. It now recomputes `boss.projMul`
   with the same capped `1 + .015·(order−1) + .04·(cycle−1) + .04·power`
   formula as `makeBoss()`. **Evidence:** `tests/round17-audit.test.cjs` covers
   shrink and cap cases; live host with a boon guest at power 0.265 showed
   `projMul 1.0106` and after the guest left `projMul 1` (power 0).
2. **A one-way guest→host message loss left a frozen guest and a host ghost.**
   Live loss testing on the round-16 build showed 2.4 s of dropped guest input
   recovered and a 7.7 s host→guest snapshot blackout returned the guest to the
   menu with `The host connection was lost.` and cleaned up the host, but 8.8 s
   of dropped guest→host input while host snapshots kept flowing left the guest
   `playing` with almost no movement and no message, while the host kept a
   stopped player with a frozen `netInputSeq`. Fix: snapshots now carry `sq`
   (last accepted input seq) in each player record; `resendWelcome()` sends
   `ak: 1`; a guest enables `net.ackSupported` only from a host that sends
   `ak`, so older hosts are unaffected. `applySnapshotPlayer()` calls
   `noteGuestInputAck()`, and any newer acknowledgment clears
   `net.inputUnackedSince` (even while newer packets are still in flight, so
   continuous aiming/movement never trips the timeout). `guestSendInput()`
   calls `noteGuestInputSent()` only for packets actually sent; leaving play and
   waking clear the clock. `isCoopHostSilent()` now also fires after 7 s of
   unacknowledged guest input with snapshots still arriving, returning the
   guest to the menu with the same clear `The host connection was lost.`
   message. On the host, `onHostData()` records `entry.guestHidden` from the
   cancel packet (`c: 1`) and clears it on the next regular input;
   `checkSilentCoopGuests()` closes and removes a non-hidden co-op guest silent
   for 7 s while playing, while a hidden/sleeping guest keeps its exemption.
   **Evidence:** 5 new tests in `tests/round17-audit.test.cjs` (now 317 total,
   all passing; complexity guard passes; `js/core.js` remains 100 % lines,
   99.36 % branches, 100 % functions). Live on `e87463f`: 8.2 s continuous
   movement + aiming stayed `playing`; a 2.4 s input blackout recovered with
   `unacked` returning to 0 and the host player moving again; a 7.6 s uplink
   break returned the guest to the menu and removed the guest on the host with
   boss HP 1219→739; a hidden guest marked by a real cancel packet was kept
   past 7.8 s while a visible silent guest was dropped after 7.6 s with the
   guest showing `The host closed the raid.`; zero console/page errors and zero
   failed requests.

### Verified live before the release deploy

- **Guest rejoin during an active boss phase (room `W362KT`, 1280×720):**
  host AUDIT + guest RIVAL on Skarn phase 2 (rage cast `castT 1.83/3`, boss
  548/1219, overlay on). Closing RIVAL mid-charge rescaled the host's boss to
  739 max HP (same 45 % ratio), `partySize 1`, `dmgMul 1.02`. A new guest
  SIGNE (Sigrún) joined while the host held the boss in a phase-2 `slam` cast;
  SIGNE entered `playing` immediately with `welcome:true`, `myId:2`, exactly
  two unique players (`AUDIT` Bjorn 91/135 preserved, `SIGNE` Sigrún 100/100),
  one connection, boss `skarn` 548/1219 phase 2 overlay on and `castT` aligned
  with the host, zero enemies/telegraphs on the guest, and no old RIVAL
  player. Holding `KeyJ` produced guest charging true on both tabs
  (`chargeT 0.58` on the host's copy) and release sent one host attack packet
  `{type:2,charge:1}`; no console or page errors, bad responses or failed
  requests.
- **Roster shrink, records and fair solo fight (room `9JA3NH`):** 3-player
  start (AUDIT/RIVAL/SIGNE) on Skarn phase 2 (765/1700, ratio 0.45); closing
  RIVAL mid-boss left AUDIT+SIGNE, one connection, boss 549/1219 (ratio 0.45)
  and overlay on. Jumping to the final boss and killing it produced the same
  SAGA COMPLETE result on host and guest (score 31,045, 2-player party),
  one local run with the 2-player party, one highlighted leaderboard row,
  save cycle 1 / runActive false, and the guest waiting `WAITING FOR HOST` /
  `THE HOST STARTS THE NEXT RAID`. Host rematch (summary → NEW RAID) put both
  in a fresh 2-player raid (boss 1219 max, upgrades cleared). Closing SIGNE in
  that boss left the host solo with boss max 739 (ratio 0.599); a solo loss
  showed the solo `VALHALLA WAITS` copy, board row `SKARN 10`, fresh save,
  two local runs (victory with party of 2, defeat with empty party) and a
  sign-in prompt; TRY AGAIN started a solo boss with max 739 equal to
  `expectedMax`, party size 1 and overlay on. Zero errors, bad responses or
  failed requests.
- **Throttled and lossy network:** the pre-fix round-16 build recovered from
  4 s of 130 ms-delayed + every-third-dropped snapshots (boss x/HP/phase/
  overlay matched, seq caught up) and from 2.4 s of dropped inputs (held and
  released movement settled, no stale walking); 7.7 s host→guest silence
  returned the guest to the menu with `The host connection was lost.` and
  left the host playing with one player and boss 739. The one-way break above
  was the gap that led to the ack/hidden-guest fix; all post-fix checks passed
  with zero errors/failures.
- **Final live sweep (live `e87463f`, Chromium 161, 1280×720, 2560×1440 and
  844×390 touch):** every viewport passed all checks with zero console errors,
  page errors, failed requests or HTTP errors. Title cards listed BJORN,
  ASTRIÐ, HALVAR and SIGRÚN; each class was picked with a real click/tap,
  started, moved with `KeyD` or the touch joystick (`input.touchMoveX −0.99`),
  held Strike until the ready pulse (`chargeReadyFired` true, full `chargeT`
  for unarmed 0.42 / spear 0.58 / sword 0.74 / axe 0.96, `chargeReadyT > 0`),
  released into an attack, and paused/resumed via Escape or the touch pause
  and resume buttons. The save/run lock survived a real reload mid-run: all
  four class cards were disabled (`classPick.locked`), `END CURRENT RUN` was
  visible, the start label read `CONTINUE THE SAGA`, and the name `AUDIT`
  stayed; confirming end-run cleared the save and enabled all cards again.
  Three defeats (`VALHALLA WAITS`) and one victory (`SAGA COMPLETE`, ledger
  auto-open, one `.lb-entry.mine` with `aria-current="true"`, `SAGA SUMMARY`
  to the result screen) recorded four local runs per viewport; the menu
  leaderboard showed all four local rows (SIGRÚN, HALVAR, ASTRIÐ, BJORN) among
  14 shared runs (`SHARED ONLINE · 14 RUNS`). All ten phase-2 overlays
  (`skarn`, `syldr`, `vargr`, `fafnir`, `mordred`, `ran`, `eirvig`,
  `ironblood`, `hrimgrim`, `nidhogg`) reported `isOn`, with rising back,
  front and tint draw counts for each boss (8–15 draws per 220 ms sample).
  Fresh live screenshot at 1280×720: `shots/round17-live-sweep.png` (Ironblood
  phase 2, overlay on, charged ready light and `CHARGE READY · RELEASE`).
- **30-minute phone touch soak (live `e87463f`, Chromium 161, real CDP touch
  input, 1,853.7 s / 30.9 min total):** landscape 844×390 ran 9 chunks /
  915.4 s (15.26 min): 90 loops, 90 phase-2 overlays covering all ten bosses in
  every chunk, 180 joystick-move, 180 STRIKE-charge (including 90 third-finger
  DASH), 90 BLOCK, 90 release, 90 neutral-release checks, and 18
  touch pause/resume pairs, all passing. Frames averaged ~16.68 ms with p99
  16.8 ms and max 33.5 ms; zero frames over 50 ms, zero long tasks, zero
  console or page errors and zero failed requests; heap stayed 8.66–31.3 MB
  and ended at 14.42 MB. Portrait 390×844 is intentionally the rotate-hint
  screen (`TURN YOUR PHONE SIDEWAYS` / `The raid needs a wider shield wall.`);
  it ran 9 chunks / 938.3 s (15.64 min): 197 loops, 1,379 taps, 394 swipes, 197
  multi-touch pinch/drags, and 197 blocked start-button and 197 blocked
  control attempts with the full-viewport overlay covering 390×844 every
  loop. Frames averaged 16.67–16.73 ms with p99 16.8 ms; zero errors, zero
  failed requests and zero fails; seven initial-paint long tasks (max 163 ms)
  occurred across eight fresh browser launches, none in follow-up chunks, and
  heap stayed flat (no growth).

### Remaining external check

A real Discord OAuth sign-in, signed score post and sign-out still need the
owner's own Discord account.

## Part W — Audit round 1 (code health, 2026-12-29)

Scope: algorithms, memory, concurrency, resources, data structures, then code
quality (complexity, names, dead code, DRY, formatting). No look, balance or
feature change.

### Findings and fixes

1. **Wave replacements ignored the spawn gap against live enemies.**
   `spawnStageReplacement` passed live enemies into `planStageSpawns`, which
   concatenated them into `Core.placeStageSpawns`'s static `obstacles` list.
   Static obstacles are only checked by the two body radii, so a replacement
   could spawn almost touching an existing enemy even though `gap` is 24 px;
   the longer-waves test asserted the 24 px gap and passed only by random
   placement. `Core.placeStageSpawns` now takes a separate `blockers` option
   checked with `r + blocker.r + gap` in both random tries and the grid
   fallback; `planStageSpawns` passes `blockers` through the new option while
   ward stones and grave slabs stay static `obstacles`.
2. **Presence stop left the heartbeat request and its timeout open.**
   `stopPresence` bumped the generation and cleared the schedule timer, but an
   in-flight `sendPresence` kept its fetch and 7 s abort timer until it timed
   out. The active heartbeat request is now tracked on the client state;
   `stopPresence` clears its timer and aborts its controller before sending the
   keepalive leave request. A request identity check keeps a late aborted beat's
   cleanup from touching a new request after `start()`, and the leave request
   stays untracked and best-effort.
3. **Dead duplicate wave normalizer.** `normalizeStageWave` in `js/game.js` had
   no callers; every caller uses `Core.stageWaveIndex`. Removed it.
   `sendPresence` was split with `newPresenceRequest` / `finishPresenceRequest`
   helpers to stay under the 10-decision complexity guard after the fix, and an
   outdated "six spawn spots" comment in `js/core.js` now says the six-foe cap.

### Tests and checks

`tests/audit-r1.test.cjs` adds 5 tests: deterministic blocker-gap placement,
the planner's blockers wiring, stop aborting the in-flight heartbeat and
clearing its timer, stop/restart isolation, and absence of the dead normalizer.
`tests/longer-waves.test.cjs` now passes live enemies through `blockers`
instead of the old static `obstacles` misuse. Full suite: 367 pass / 0 fail.
Complexity guard: pass. `npm run test:coverage`: 96.70% lines, 98.60% branches,
91.67% functions in `js/core.js`. `docs/API.md` documents the `blockers`
option and presence stop cleanup.

## Part X — Audit round 2 (2026-12-29)

### Scope

Deeper pass over tests, error handling, OWASP top 10 checks, performance,
memory, deployed size, complexity, naming, dead code and docs. No gameplay,
balance, wire-format, save-format or visual change.

### Findings and fixes

1. **Malformed guest snapshot crashed the guest.** `applySnapPlayerIdentity`
   copied an untrusted `sl` slot straight into `SPAWN_POINTS[slot][0]` inside
   `createPlayer`; a fuzzer of 600 hostile snapshots hit 50 uncaught
   `TypeError`s. Added `safeSpawnSlot(slot)` (integer clamp to
   `0..SPAWN_POINTS.length - 1`, safe for NaN, strings and negatives) and used
   it in `createPlayer` and `applySnapPlayerIdentity`. The same fuzzer now
   reports 0 errors.
2. **Untrusted snapshot fields reached simulation and rendering.** All
   snapshot entity lists (boss, enemies, pickups, telegraphs, rings,
   projectiles, bursts, texts) now use `finiteOr` for numbers and `snapColor`
   for colours, with `snapColor` falling back safely in sandboxes without
   `Core`. Boss phase is clamped 1–2, state is checked as a string, cast
   duration has a 0.05 s floor, `chargeDir` is accepted only as an array of
   two finite numbers, trails are bounded and out-of-arena projectiles are
   dropped. `buildSnapEnemy` sanitises x/y/seed before `createEnemyVisual`.
3. **A throwing packet handler could break the net callback.**
   `handleGuestData` wraps its screen handler in `try/catch`, and the host
   side extracted `dispatchHostMessage(conn, p, data)` with its own
   `try/catch`, keeping `onHostData` under the complexity guard.
4. **Discord sign-in could half-save when storage was full or blocked.**
   `applyDiscordSignIn` now calls `writeDiscordToken(info.token)` before it
   changes save state. If token storage fails it returns `false`, shows
   `Could not save the Discord session on this device. Free name entry still
   works.`, leaves the typed name in place and writes no `discordId`.

### Error handling, security and missing assets

- Snapshot fuzz: 0 errors in 600 hostile snapshots (before fix: 50).
- Browser simulation with every sprite, enemy sheet, FX sheet and audio file
  aborted (71 failed requests): 0 page errors, game reached `playing`, time
  advanced, vector frames drew, 13 audio load errors were recorded and 0
  decode errors occurred.
- Existing XSS, Worker name sanitisation, OAuth popup/session, leaderboard
  write, CSP, room-code and stored-name tests all pass; new regression tests
  cover hostile snapshots and storage failure. No secret is printed or logged.

### Performance, memory and size

Headless Chromium local measurement over 5 s windows:

| Scenario | Frames | Avg | p50 | p95 | Max | >33 ms | >50 ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| Wave 2 (6 enemies) | 276 | 18.12 ms | 16.7 ms | 33.3 ms | 66.6 ms | 4 | 1 |
| Skarn phase 2 (recover) | 276 | 18.11 ms | 16.7 ms | 33.3 ms | 33.4 ms | 2 | 0 |

Long run: 100 stage spawn/fight cycles in 4 batches; heap after warmup was
7.27–7.31 MB (+42 KB over the last 50 waves), entity arrays stayed at 0–2,
no page errors. No stutter or growth fix was needed.

Deployed tree: 213 served files, about 10.46 MB = 9.98 MiB (assets 7.28 MB,
scripts 1.30 MB, docs 376 KB, tests 919 KB; dotfiles and `screenshots/` are
not served). Largest files are menu music (2.51 MB),
fight music (1.69 MB), `assets/emblem-vikings.png` (0.65 MB), `js/game.js`
(0.46 MB) and `js/art.js` (0.30 MB); `screenshots/` and `shots/` are skipped
from the deploy. No change made: music and art are licensed gameplay assets.

### Tests and checks

- Added `tests/round2-audit.test.cjs` (4 tests): full-stage integration from
  `showMenu()` through three waves, boons, Skarn, boss reward and next stage;
  malformed snapshot clamping and sanitisation; missing sprite/FX/audio
  fallback wiring; isolated `snapColor` fallback.
- `tests/discord.test.cjs` extends the sign-in test with a throwing
  `localStorage.setItem`; `tests/refactor.test.cjs`, `tests/round6.test.cjs`,
  `tests/boss-phase2-balance.test.cjs`, `tests/settings.test.cjs`,
  `tests/ui.test.cjs` and `tests/round17-audit.test.cjs` updated for the new
  helpers and sanitised snapshot lines.
- Full suite: 371 pass / 0 fail; complexity guard passes; full coverage:
  `js/core.js` 100/98.33/100, `js/discord.js` 91.85/75.54/75.44,
  `js/leaderboard.js` 99.12/80.18/95.65, `js/presence.js` 87.87/80.62/83.02,
  all files 97.26/91.54/91.89 (lines/branches/functions).
- `docs/API.md` documents `safeSpawnSlot`, snapshot sanitising, quiet packet
  handling and the Discord storage-failure guard.

### Still open

Real Discord OAuth sign-in against the live Discord service remains an
external check; it cannot be completed in the sandbox.

## Part Y — Audit round 3 (2026-12-29)

### Scope

Last deeper pass over input/devices, audio, saving, leaderboard, offline and
slow network, accessibility, then quality and docs. No look, balance, save
format or wire-format change. Every fix got a test or a browser probe.

### Findings and fixes

1. **Two-tab solo runs overwrote each other.** Starting a solo run in two tabs
   of one browser let the second tab write its fresh save over the first tab's
   running saga. The main menu and Enter starter now use `withSoloRunLock`, a
   Web Lock on `ironblood-solo-run` requested with `ifAvailable: true`. A busy
   tab shows `A run is already active in another tab. Close that tab to
   continue here.` and does not start. Practice runs, host lobby starts and
   browsers without Web Locks bypass the lock. `endGame()` and `goToMenu()`
   release it; reload and tab close release it automatically.
2. **Discord sign-in hung on a slow Worker code exchange.** `redeemCode` had
   no timeout, so a stalled `POST /auth/discord/session` kept `pending` true and
   blocked future sign-ins. `redeemWithTimeout` now races the request against
   `REDEEM_TIMEOUT_MS` (8000 ms, `redeemTimeoutMs` option), aborts the fetch with
   an `AbortController`, clears pending state and the message listener, and
   settles `{ ok: false, error: 'failed' }`.
3. **844×390 text and controls were too small.** Menu copy was 9.5–11 px, HUD
   labels 5.4–10 px, touch labels 7–11 px and upgrade/end copy 4.4–9.9 px. The
   existing short-screen block and a new `(max-width: 980px),
   (max-height: 470px)` block raise menu, how-to, pause, leaderboard, upgrade
   and end copy to at least 12 px and HUD labels/boons to at least 11 px. The
   setup panel can no longer shrink and clip the start button; practice chips
   scroll horizontally in one row with no clipping; mode group headings clear
   the cards; pause, sound and blood controls are 40×40 px and no longer
   overlap the pause button, difficulty badge, upgrade text or volume panel
   (play row left of pause, pause row inside the card bottom, upgrade row in
   the right margin, end and leaderboard row above the card; menu still 40 px).
   The locked-class badge is 12 px.
4. **Modal dialogs let Tab escape.** `controlsIntro`, `quitConfirm` and
   `endRunConfirm` declared `aria-modal` but Tab walked into the page behind.
   `handleModalTabKey` is now the first `KEY_GUARDS` entry; it wraps Tab and
   Shift+Tab between the first and last visible modal controls and pulls focus
   back inside when it is outside.
5. **Format-control characters survived name cleaning.** Bidi and zero-width
   characters U+200B–200F, U+202A–202E, U+2060–206F and U+FEFF could make the
   same visible name compare differently. They are now stripped in
   `Core.cleanPlayerName`, Worker `CONTROL_ANGLE_RE` (run, party, Discord
   username) and client `cleanDiscordUsername`; accents and emoji stay.

### Checks and browser probes

- No gamepad handler exists in the code, so a Bluetooth controller cannot be
  used and was not tested; real iPhone Safari cannot be driven in the sandbox.
- Keyboard and mouse: WASD/arrows, J/LMB tap and charge, B/RMB block,
  Space/Shift dash, opposite keys, key repeat, blur reset and pause, release
  after pause. Desktop keyboard walk reaches every control with a visible 3 px
  focus outline.
- Real CDP touch plus synthetic multi-touch at 844×390: joystick drag/release,
  axe tap/hold charge/release, block hold, dash, joystick + axe + block together,
  pointercancel/lostpointercapture reset, blur reset and pause, pause button
  40×40. Pause focus trap cycles `quitNoBtn` ↔ `quitYesBtn`; how-to and end-run
  confirm traps and outside-focus Tab/Shift+Tab were confirmed in Chromium.
- Audio probe: one looping source across menu → fight → pause duck → resume →
  boss → restart → quit → second fight; SFX cooldowns; mute persists
  `ironblood.muted`; reload/unmute unlocks and loads 13/13 files.
- Save and leaderboard probes: same-device reload, old/junk/future saves, class
  lock, two-tab blocked start, practice still allowed, closing owner releases
  the lock; signed-in post, 401 refusal, repeated idempotent post, 14-char name
  cap, HTML/odd characters stripped, guest with no sign-in sends 0 POSTs, bad
  reply and 7 s slow post show the offline notice instead of hanging.
- Network: offline after first load still starts, moves and pauses with zero
  console or page errors (only intentional offline audio/presence requests
  fail); slow Worker boot stays in the menu, starts in 242 ms and the board
  falls back to offline instead of hanging.
- 844×390 screenshots: `screenshots/audit3/a11y-844-menu.png`, `setup`, `modes`,
  `howto`, `leaderboard`, `leaderboard-rows`, `pause`, `play`, `play-boons`,
  `upgrade-before` (after-state capture), `end-before` (after-state capture)
  and `end-signin`. All menu, HUD and overlay copy measured at 12 px or more
  (HUD labels and boons 11 px). Desktop 1280×720 and 2560×1440 layout comes
  from the unchanged base rules.
- Local full suite: 378 pass / 0 fail; complexity guard passes; coverage:
  `js/core.js` 100/98.33/100, `js/discord.js` 92.63/74.51/76.92,
  `js/leaderboard.js` 99.12/80.18/95.65, `js/presence.js` 87.87/80.62/83.02,
  all files 97.30/91.19/91.78 (lines/branches/functions).
- `docs/API.md` documents the run lock, modal helpers, `redeemTimeoutMs` and
  the expanded name cleaning.

### Still open

Real Discord OAuth sign-in against the live Discord service, real iPhone
Safari and a Bluetooth controller remain external checks; none can be
completed in the sandbox (the game has no gamepad handler).

## Part Z — Audit round 4 (2026-12-29)

### Scope

Round 4 covered the ground round 1–3 did not: all ten bosses played solo in
order through phase 2 with their boon rewards, all ten practice replays, full
multiplayer end to end, a regression test for each earlier fix, and a long
session. No look, balance, save-format or wire-format change.

### Findings and fixes

1. **Practice replays wrote the saga save.** `markBoonOffered` and
   `markBoonPicked` called `saveBoonHistory` during a practice replay, so a
   replay made 5–12 `writeSave()` calls and changed `save.boonsSeen` /
   `save.boonsPicked` (the real boon weighting history) in localStorage. A
   `game.practice != null` guard at the top of `saveBoonHistory` now returns
   `false` before touching the save. The replay still updates its own player's
   in-memory history, so its offers behave the same. All ten replays now make
   0 `writeSave` calls and leave the raw save and runs storage unchanged.
2. **Format-control characters survived in damage-board and end copy.** Round 3
   cleaned player names everywhere, but `sanitizeBoardRow` still used its own
   regex without bidi/zero-width ranges and `endCopyText` stripped only C0/C1,
   line separators and angle brackets. A hostile host snapshot could send
   spoofed board rows or end copy with U+202E/U+200B. `sanitizeBoardRow` now
   uses `Core.cleanPlayerName(name, 80)` and `endCopyText` strips the same
   U+200B–200F, U+202A–202E, U+2060–206F and U+FEFF ranges as names.
3. **Carried boon list grew without a runtime cap.** Solo wave and boss picks
   appended to `save.upgrades` forever, while `Core.parseSave` caps the list at
   500 on reload. A long session therefore grew the save every cycle and
   diverged from a reload (322 entries / 3149 bytes by 45 minutes). Core now
   exports `SAVE_UPGRADES_MAX` (500) and `pushSavedUpgrade` stops runtime
   appends at that cap in both `saveSoloKeptPick` and `saveSoloWavePick`;
   boss progress and `up:` boon upgrades still record. In a 90-minute soak the
   list reached 500 at cycle 14 and the save stayed at 4651 bytes for the rest
   of the run; `players[0].upgrades` peaked at 539 (500 saved plus picks from
   the current run). Normal play is unchanged (45 minutes reached 322).
4. All-boss and multiplayer probes found no further app bugs after harness
   timing was fixed; the bot-side findings above were the only code changes.

### Checks and browser probes

- **All ten bosses solo, in order** (browser probe): fresh solo saga,
  three waves and three boon picks per stage, boss intro banner, phase-2
  transition at the 50% cap plus immune hit, real pending rage and rage overlay
  text, transform flag, every rage-pattern attack executed (projectiles,
  telegraphs, ground hits), boss inside the arena edge, boon reward pick and
  next stage. All ten passed with 0 failures, 0 console errors and no
  out-of-arena boss/projectile/telegraph. Screenshots:
  `screenshots/audit4/boss-01-skarn.png` through `boss-10-nidhogg.png`.
- **All ten practice replays** (browser probe): replay chips list only
  beaten bosses, each starts the right boss with the `PRACTICE` HUD, waves,
  boon pick and boss kill, `PRACTICE COMPLETE` copy names the boss and says
  `No spoils were won, and your saga is unchanged.`; 0 `writeSave`, 0
  `recordRun`/`recordEndRun`, 0 `openLeaderboard`, 0 fetch/XHR/beacon posts,
  leaderboard closed, and raw save/runs storage unchanged each replay.
- **Multiplayer end to end** (browser probe): host + guest full stage
  (join, lobby roster, start, guest input moving the host player and mirrored,
  three waves with both players picking boons, Skarn party-2 HP scaling, boss
  reward pick, next stage, host quit returning the guest cleanly to the menu),
  lobby leave/rejoin, guest leave mid-run and hot rejoin, host tab close
  (guest menu notice in 70–146 ms), short and bad room codes, full 4-Viking
  room refusing a fifth, and guest tab close mid-boss (host removes the guest
  in 57 ms and rescales the boss from party 2 to party 1). All scenarios
  passed with 0 console errors. Real PeerJS cloud broker host-open was
  verified, but browser-to-browser WebRTC data channels are blocked in this
  sandbox (`Could not reach that room`), so the multiplayer probe injects a
  fake PeerJS transport over an in-process Node relay through
  `context.exposeBinding('__ibRelay')` and blocks `peerjs.min.js`; the real
  game host/guest handlers and wire messages run unchanged.
- **Long run** (browser probe): 90 minutes of game time in one browser
  session (5400 s, fixed 1/60 s `updateGame` steps, 16 victories, all 10 bosses
  in phase 2, 655 picks; the 45-minute marker had 8 victories, cycle 9, 327
  picks). Post-GC JS heap 3.2 MB → 6.97 MB (6.4 MB at 45 minutes); effects
  peaked at 398 particles, 24 projectiles, 22 telegraphs, 21 texts, 15 bursts,
  2 rings, 6 enemies and a full 96-drop blood pool; DOM nodes grew only with
  the bounded run-history/leaderboard rows (1541 → 2186) while HUD and body
  children stayed fixed; real rAF frame average 17–31 ms (headless 60 Hz,
  p95 33–66 ms, max 67 ms), `render()` cost 0.4–4.5 ms, zero console/page
  errors. Save size plateaued at 4651 bytes once the 500 cap was reached;
  local run history held 16 entries.
- **Round 1–3 regression tests** (`tests/round4-audit.test.cjs`, 8 tests):
  practice save guard, 500 carried-boon cap and reload consistency, spawn
  planner gap/player clear/blockers/arena edge across cycles 1–3, parties 1–4
  and all three waves including the degenerate-random fallback, hostile
  snapshot board/end/roster sanitising with format controls and list caps,
  two-tab shared lock model (second tab blocked until release, early-backout
  release), default 8 s Discord redeem timeout with abort and timer cleanup,
  name cleaning across room resolution, save parsing, Worker runs and Discord,
  and modal Tab trap priority, empty dialogs, outside focus, disabled items
  and non-Tab pass-through. Full suite: 386 pass / 0 fail; complexity guard
  passes. `docs/API.md` documents `SAVE_UPGRADES_MAX`, the practice boon guard,
  the carried-boon cap and the expanded board/end sanitising.
- **Local three-viewport check** (`/tmp/r19_check.cjs`): 1280×720 (31 s),
  2560×1440 (34 s) and 844×390 touch (27 s) passed with 0 failures, 0 console
  errors, 0 page errors, 0 failed requests and 0 HTTP errors; all four classes'
  light, front and charged attacks hit, touch tap auto-aim and hold charge hit,
  all three waves cleared 8/10/12 kills to three-card boons and the boss woke
  with three boons. The live build check repeats the same script after deploy.

### Still open

Real Discord OAuth sign-in against the live Discord service, real iPhone
Safari, a Bluetooth controller (no gamepad handler exists) and real
browser-to-browser WebRTC transport remain external checks that cannot be
completed in the sandbox.

## Part AA — Audit round 5 (2026-12-29)

Three jobs: stop easy fake scores on the Worker, keep mobile touch controls
after the first boon, and move the BLOOD toggle out of the room key field.

### 1. Worker plausibility and per-account limit

- `presence/worker.js` adds a server-side score cap from the real game
  balance. Health and score tables mirror the game (`BOSS_HP`, `KILL_BONUS`,
  enemy wave health, difficulty/wave multipliers, boon power, synergies and
  whetstone upgrades); `BOON_POWER_LIMIT` is built once at module load for all
  540 saved-boon counts (`12` synergy subsets each), giving `maxBoonPower(n)`
  and health growth `1 + .4 x power`. `runScoreCap(cycle, partySize, bosses,
  diff)` takes the larger of the solo scenarios (start at any boss from 0 to
  `10 - bosses` at the saved cycle, or the matching later-cycle start for a
  victory) and the co-op scenarios (start at boss 1, victory only after 10
  bosses), sums 3 waves x 30 x full foe health + 50 x boss health + 5 x kill
  bonus per stage, adds the survivor bonus 20 x health on victory, adds the 1%
  rounding margin (`SCORE_CAP_MARGIN`), rounds up and clamps to 1e9. Cycle 1
  solo normal caps: 843,401 (0 bosses), 1,587,882 (1), 3,463,543 (5),
  4,271,513 (9), 4,369,584 (10); easy/hard at 9 bosses: 3,378,430 / 5,407,167;
  co-op 4 players at 10 bosses: 10,964,308; cycle 2 at 10 bosses: 10,446,703;
  cycle 14: 299,322,550. All 17 soak checkpoints from round 4 stay below their
  caps (for example c1 k9 2,768,720; c14 k10 171,771,892; c17 k7 139,009,870).
- Unverifiable high cycles: once the margined balance cap reaches the game's
  1e9 score clamp, every possible score would pass the check (a signed-in
  player could post 1e9 with `cycle: 999`, the shape of the old fake rows).
  `scoreCapValue` returns the cap before the clamp; when it is >= 1e9 the run
  is refused with `cycle_too_high` on POST and hidden on GET. Crossing cycles
  (first unverifiable cycle): solo normal 9-10 bosses 50, solo hard 9-10
  bosses 39, co-op 4 hard 164, co-op 2 normal 9-10 bosses 363; cycle 49 solo
  normal still verifies (cap 994,679,452). This also hid the old cycle-999
  1e9 rows on the production board.
- Other checks in `runRejectError(run, now)`, in order: `cycle_too_high`,
  `score_too_high`,
  `score_mismatch` (score below `minKillScore(bosses)` = sum of `KILL_BONUS`,
  56,000 for 10 bosses), `time_mismatch` (`runAtTime` no longer clamps future
  timestamps; `at` must lie in `MIN_RUN_AT_MS` = 2026-12-01 UTC through
  `now + 300000`) and `party_damage_mismatch` (co-op party of 2+; total party
  damage must lie inside `coopDamageRange(cycle, partySize, diff, bosses)`,
  computed from the minimum/maximum wave health for cleared stages and the
  boss health range for the cleared or failed boss). POST returns HTTP 422
  `{ error }` after the `run_owned` 403 check and before IP/name limits, so a
  rejected run is never stored and never consumes a quota slot.
- GET applies the same checks to stored rows (hidden if they fail) and keeps
  at most `ACCOUNT_RUNS_MAX` = 10 visible runs per Discord account: the best
  run (`accountBestIds`) plus the newest nine others (`accountNewestIds`),
  merged by `boardVisibleEntries`. GET scans at most `LEADERBOARD_SCAN_MAX` =
  5000 linked rows. New posts are still accepted and stored; older rows past
  the limit stay hidden until they become best or recent again. Board stays
  signed-in only, ownership and schema are unchanged.
- Tests: `tests/presence.test.cjs` fixtures updated to valid runs, plus two
  new tests covering huge score (1e12 clamped then refused), one point over
  the cap (refused) and the exact cap (accepted), wrong cycle, unverifiable
  cycle 999 refused (`cycle_too_high`) while cycle 49 still verifies, score
  below the kill-bonus minimum, low/high co-op party damage and a valid
  co-op run, future and pre-game timestamps, rejected runs consuming no IP
  slot, stored invalid rows including a cycle-999 1e9 row hidden on GET, and
  the per-account limit with 12 seeded runs
  (best + newest nine visible, other account untouched, a new post hiding the
  oldest non-best run). `tests/round5-audit.test.cjs` checks the cap mirrors
  the balance tables and the soak samples.

### 2. Touch controls after the first boon

- `beginStageWave` and `beginBossFight` now call `setTouchVisible(true)`
  before `syncHud()`. `beginUpgradePhase` still hides the controls while the
  boon screen is open; the next wave or the boss phase 1 shows them again
  (`isTouch` keeps desktop unchanged). Resume from pause already called
  `setTouchVisible(true)` in `resumeHostGame`.
- Playwright at 844x390 touch for all four classes (bjorn, astrid, halvar,
  sigrun): touch UI visible, `aria-hidden="false"`, all four controls inside
  the viewport and the top element at their centres, and real taps/holds
  worked (STRIKE tap started an attack, DASH tap dashed, BLOCK hold guarded,
  joystick drag moved) after wave 1 start, after boon picks 1 and 2 (waves 2
  and 3), after boon pick 3 (boss phase 1 after the intro), in boss phase 2
  (real rage trigger below half health), after pause and resume, and in a
  practice boss replay (after its boon pick and when the boss arrived). Zero
  console errors and failed requests. Screenshots:
  `screenshots/audit5/touch-844x390-<class>-*.png`.

### 3. BLOOD toggle and the room key field

- The pixel menu's `.menu-home` used to fill the panel and pad its bottom so
  the SOUND/BLOOD band sat over the panel's last row; on 844x390 the BLOOD
  toggle and its expanded hit area crossed the room key field. `#menu
  .menu-home` now ends above the toggle band (`height: calc(100% - var(--s)
  * 4.2)`), keeps its old content width and position with matching negative
  margin and padding, and scrolls (`overflow-y: auto`, `overflow-x: hidden`,
  thin scrollbar, `overscroll-behavior: contain`). The phone rule uses
  `height: calc(100% - 46px)` and drops the old bottom padding.
- Playwright at 1280x720, 2560x1440 and 844x390 touch across fresh,
  signed-in with progress, empty room-code error and signed-in error states:
  no leaf element inside the menu home intersects either toggle at any size
  (16-69 px clear gap), elementFromPoint on both toggles resolves to the
  toggles, the room key field at its visible centre and the join button
  resolve to themselves, and all checks had zero console errors and failed
  requests. On 844x390 signed-in progress the extra content scrolls inside
  the menu home (17 px) instead of running under the toggles. Screenshots:
  `screenshots/audit5/menu-fixed-*.png`.

### Verification

- Full suite: 391 tests pass, 0 fail; complexity guard passes (every named
  function under 10 decisions; `runRejectError` and `listRuns` included).
- Worker deployed to production on Freebuff Sites and checked live; the live
  site commit and cache-busted file hashes were compared with local.

### Still open

Real Discord OAuth sign-in against the live Discord service, a real signed
score post from a logged-in player, real iPhone Safari, a Bluetooth
controller (no gamepad handler exists) and real browser-to-browser WebRTC
transport remain external checks that cannot be completed in the sandbox.

## Part AB — Round 6 (2026-12-30)

Four jobs: phone fullscreen with a web app manifest and safe areas, a touch
control list in the phone pause menu, a pixel-style portrait rotate screen,
and the approved option A "Saga Plates" HUD.

### 1. Fullscreen, manifest and safe areas

- `#fullscreenBtn` is a square pixel button outside the screens (so it stays
  mounted on the menu, in play, in pause and on the run-end screen), hidden by
  default and shown by `initFullscreenButton()` only when fullscreen is
  available. It calls `requestFullscreen({ navigationUI: 'hide' })` (or the
  WebKit-prefixed request) and `exitFullscreen` on the next tap; `fullscreenchange`
  and `webkitfullscreenchange` keep `aria-pressed`, the `.on` exit icon,
  `body.is-fullscreen` and the title in sync. Entering fullscreen calls
  `screen.orientation.lock('landscape')` (promise rejection caught); exiting
  calls `unlock()`.
- iPhone/iPod user agents and browsers without a working Fullscreen API hide
  the button (`body.no-fullscreen`, `hidden` class) and skip listeners; the
  game keeps the same layout. `viewport-fit=cover`, four `env(safe-area-inset-*)`
  custom properties and body padding with a matching stage width cap keep the
  16:9 stage inside notch and rounded-corner safe areas without shifting the
  HUD or touch controls relative to the stage. In fullscreen the stage stays
  at the same place and size and the button switches to its exit icon.
- `manifest.webmanifest` carries `name`/`short_name` IRONBLOOD, `display:
  fullscreen` plus `display_override`, `orientation: landscape`, `#070505`
  theme/background, `./` start/scope and the existing licensed
  `assets/emblem-vikings.png` (540x540) as any/maskable icons; `index.html`
  links it with theme-color, mobile-web-app, Apple web-app and touch-icon tags.
  This also fixed a round-5 menu bug where `#menu.menu-mode-on ~ .audio-toggle`
  hid the SOUND/BLOOD toggles in play, pause and other overlays: the selector is
  now `#menu:not(.hidden).menu-mode-on ~ ...`, so they only hide while the menu
  setup screen is visible.

### 2. Phone pause menu touch controls

- The pause card's desktop key rows are marked `.desktop-keys`; a second
  `.touch-keys` grid (JOYSTICK drag, Tap STRIKE, Hold STRIKE and release, Hold
  BLOCK, Tap DASH) shows only under `body.touch`, with the desktop list hidden
  and the keyboard press hint hidden. The touch rows use 40 px minimum height,
  the resume and quit buttons stay 40 px targets, and the card hides
  horizontal overflow. At 844x390 the card is 610x242 px with 40 px rows in two
  columns, no vertical or sideways scroll, and the toggles/buttons at top right
  clear the card.

### 3. Pixel rotate screen

- `.rotate-hint` and `.rotate-inner` now use the menu tokens: `#070505` page,
  `#140d0e` panel, `3px solid #4a3229` border, `8px 8px 0 #000` shadow, square
  corners, VT323 letter-spaced heading in `#ff6a55`, gold `#d9c49b` caption,
  bone `#efe2c6` colour and a small CSS pixel-phone sigil in place of the rune
  glyph (the rune stays in markup). Wording, `aria-hidden`, the portrait
  coarse-pointer media query and reduced-motion rule are unchanged.

### 4. Saga Plates HUD

- Top left is one `#140d0e` plate (3 px `#4a3229` border, hard black shadow,
  VT323 caps) with the player name, HP text, HP bar, stamina bar, class line
  and combat state line; the co-op party list sits in compact menu-style rows
  right under it. Boon slots below are 48 px square framed icons with a stack
  count badge, plus/upgraded border, synergy ring and the same full tooltip
  text (8-9 distinct boons fit in two rows; 36 px slots on the phone). The old
  `boonChipHtml` helper stays for the upgrade tests.
- Top centre keeps the boss trial line, boss name (hot red `.rage` in phase
  2), boss bar with `#a3151a` fill, `#e0705a` edge and phase tick, boss title
  and the boon hint chip; PvP and boss replay reuse the same centre markup.
- Top right is one plate with SCORE, the score number, BEST, cycle and
  difficulty chips, a 44 px pause button and the combo line. HP, stamina and
  boss bars are square `#a3151a` fills with `#e0705a` edges, stamina gold, and
  low-HP/low-stamina pulses and combat states (`GUARDING FRONT`, `GUARD BROKEN`,
  `CHARGING`, `CHARGE READY · RELEASE`, `DOWN`) are kept.
- At 1280x720 and 2560x1440 the plates are 25s / 37s / 20s wide with the
  toggles row below the score plate. At 844x390 the columns are 30% / 32% / 23%
  of the 693 px stage, the boss trial and name can wrap for long co-op labels,
  party rows use two columns and boons use two rows of 36 px slots; play
  toggles sit at 188 px top (right 63/109/155 px). Playwright geometry checks
  at 1280x720, 2560x1440 and 844x390 touch with boons, a three-player party,
  boon hint, phase-2 boss and low HP found no overlap between plates, party,
  boons, toggles and the joystick/STRIKE/DASH/BLOCK, and zero console errors
  or failed requests.

### Verification

- Upgrade screen follow-up: with the SOUND/BLOOD toggles now visible outside the
  menu, Playwright found them overlapping the third boon card at 1280x720 and
  844x390. On `#upgrade` the three toggles now sit in a small top-right row
  (desktop `calc(var(--s) * 1.4)` from the top, phone 40 px squares at top 8 px,
  right 16/62/108 px), clear of the boon cards and heading, and the toggles are
  hidden while the first-run HOW TO FIGHT guide is open. Re-probe at both sizes
  shows no overlap.
- Full suite: 398 tests pass, 0 fail; the complexity guard passes (every named
  function under 10 decisions, including the new fullscreen helpers and
  `boonSlotHtml`). New `tests/round6-saga.test.cjs` (7 tests) covers fullscreen
  toggle/lock/exit state, WebKit prefix, iPhone/API-missing hiding, the
  manifest and head tags, phone pause touch controls, pixel rotate tokens and
  copy, Saga Plates markup/CSS/phone geometry rules and boon slot rendering.
  Three superseded assertions were updated (`round3-deep-audit` pause button
  44 px, UI viewport `viewport-fit=cover`).
- Playwright local checks at 1280x720, 2560x1440 and 844x390 touch: menu,
  solo setup (fullscreen hidden while setup is open), boss HUD with party,
  boons, hint and phase-2/low-HP state, pause (desktop keys on desktop, touch
  controls on phone, fit and no sideways scroll), fullscreen toggle from menu,
  pause, play and run end (real request/exit, exit icon, orientation lock
  called), iPhone UA hiding the button, portrait 390x844 rotate screen tokens,
  plus zero console errors and failed requests.

### Still open

Real iPhone Safari (fullscreen button hiding and safe-area insets on a real
notch), real Android Chrome home-screen install and orientation lock, and a
real Discord sign-in remain external checks that cannot be completed in the
sandbox.

## Part AC — Round 7 (2026-12-30)

Job: lock the difficulty while a run is active, in the menu and in a mid-cycle
multiplayer lobby, the same way the class is locked.

### Changes

- `hasRunInProgress()` now counts carried boons as a run under way, not only
  cycles, bosses and the stale-safe `runActive` flag: after the completed-saga
  guard (`highestBoss >= BOSS_COUNT`), it returns true for `runActive`,
  `highestBoss > 0`, `cycle > 1`, a non-empty `upgrades` list or a non-empty
  `boonUpgrades` list. The existing class lock uses the same check, so both
  locks move together. Completed sagas and fresh saves stay unlocked.
- New `difficultyLocked()` returns true while `hasRunInProgress()` or, for a
  guest, while the host's lobby lock flag (`net.hostRunLocked`) is set.
  `Core.canChangeDifficulty(state, runInProgress)` allows changes only in
  `menu` and `lobby` and never while a run is in progress; `setSavedDifficulty`
  checks it, so locked clicks and programmatic calls cannot write the save or
  change `game.difficulty`. Solo and host difficulties are kept in sync.
- Title-screen picker: `syncDifficultyLock()` adds `.diff-pick.locked`, sets
  `disabled` and `aria-disabled` on all three buttons, greys non-selected
  buttons exactly like the locked class (`opacity .4`, `grayscale(.68)`,
  `cursor: not-allowed`), keeps the chosen button highlighted, sets button
  tooltips ("Locked until the run ends..."), hides the difficulty description
  and shows `#diffLockNote` ("DIFFICULTY LOCKED UNTIL THE RUN ENDS") in gold.
  `syncRunControls()`, `syncDifficultyPicker()`, storage sync and menu refresh
  all re-apply the lock. `onDiffButtonsClick` also ignores disabled buttons.
- Multiplayer: `renderLobby()` calls `syncLobbyDifficultyLock()`, which shows
  `DIFFICULTY · <LABEL> · LOCKED UNTIL THE RUN ENDS` on the lobby badge while a
  saved run is mid-cycle (host) or the host flag is set (guest) and leaves the
  normal badge otherwise. Welcome messages and snapshots carry `rl` (host run
  locked), reset on `resetNetToSolo()`. In a pre-run fresh host lobby
  `setSavedDifficulty` still works before the raid starts, updates the host's
  `game.difficulty`, re-renders the lobby and sends a snapshot; once the raid
  is playing, paused, upgrading or ended, no state allows a change.
- Run end: END CURRENT RUN (`confirmEndRun` -> `resetSagaProgress` ->
  `refreshBestLabels` -> `syncRunControls`), victory (`highestBoss = BOSS_COUNT`)
  and defeat (`resetSagaProgress`) all clear the run and unlock the picker,
  while `save.difficulty` stays saved; a new choice writes normally and
  persists after reload.

### Tests and checks

- Full suite: 402 tests pass, 0 fail; the complexity guard passes.
- New `tests/difficulty-lock.test.cjs` (4 tests) covers: difficulty locked while
  a saved run is mid-cycle (cycles, bosses, boons, `boonUpgrades` or
  `runActive`, UI greyed/disabled/note/tooltip, refused writes, class lock
  shared); locked in a mid-cycle multiplayer lobby for host and guest (badge,
  title, refused writes) with a fresh host lobby still able to change before
  the raid and blocked once playing, plus the `Core.canChangeDifficulty` state
  table; unlocked after END CURRENT RUN, victory and defeat with the chosen
  difficulty kept; fresh players not blocked, saving a new difficulty and
  keeping it across reload.
- Updated the `hasRunInProgress()` source assertion in `tests/ui.test.cjs` for
  the added boon checks; existing class-lock tests pass unchanged.
- Playwright local checks at 1280x720 and 844x390 touch: fresh setup shows
  EASY/NORMAL/HARD enabled and the lock note hidden, a real click sets HARD and
  it survives reload; mid-run setup shows `.diff-pick.locked`, disabled greyed
  non-selected buttons, HARD selected, gold lock note inside the picker with no
  overlap and no page scroll, class picker still locked, END CURRENT RUN
  visible on menu home, forced clicks/calls do not change the save; END CURRENT
  RUN confirm unlocks the picker, keeps HARD saved, and choosing EASY persists
  after reload; a simulated mid-cycle host lobby and mid-cycle guest lobby show
  `DIFFICULTY · HARD/NORMAL · LOCKED UNTIL THE RUN ENDS` with refused changes
  and no overflow, while a fresh host lobby changes NORMAL -> HARD -> EASY
  before the run and is blocked once playing; a solo defeat reaches the end
  screen and the menu setup is unlocked with HARD saved. Zero console errors
  and zero failed requests. Screenshots: `screenshots/audit7/`.

### Still open

Real Discord sign-in, real peer-to-peer multiplayer rooms across two devices
(the lobby lock was checked with the host/guest lobby state in the page and the
protocol fields in VM tests), real Android fullscreen/orientation lock and real
iPhone Safari remain external checks that cannot be completed in the sandbox.


## Part AD — Round 8 (2026-12-30)

Job: restyle the boon and boss-upgrade screens to the approved Rune Rail look
without changing boon data, stacking, weapon names, upgraded forms, icons,
co-op picks or keyboard 1/2/3/click behaviour.

### Changes

- `index.html`: the upgrade section now has a two-sided header (kicker and
  `CHOOSE YOUR BOON` title on the left; muted sub line and chip row on the
  right), the synergy banner slot, the three-row options rail, co-op pick chips,
  the damage board and the centred `PRESS 1, 2 OR 3 · OR CLICK A ROW` hint.
- `js/game.js`: `upgradeHeaderKicker` uses `TRIAL <X> SURVIVED · TRIAL <Y>
  AWAITS` (roman numerals from the boss index), `upgradeHeaderSub` uses the
  approved short sub line, `renderUpgradeHeader` renders the class chip,
  weapon chip and conditional `SYNERGY READY: <NAME>` gold chip. New
  display-only maps (`BOON_FLAVOUR`, `BOON_PLATE_LABELS`,
  `BOON_PLATE_DETAILS`, `BOON_UPGRADE_PLATES`) and small helpers build the
  stat plate (`boonBasePlateFor`, `boonUpgradePlateFor`, `boonBigFromText`)
  and row parts (`upgradeKindHtml`, `upgradeRowTitle`, `upgradeNowLine`,
  `upgradeCtaHtml`). `upgradeOptionHtml` and `upgradeFormOptionHtml` now emit
  Rune Rail rows (key box, colour bar, `upgrade-rune` icon well, text column,
  values column with current line and stat plate, CTA) while keeping every
  boon id, name, description, upgrade definition and icon call unchanged.
  `renderUpgradeSynergies` renders gold-outlined banners with a sparkles SVG,
  `SYNERGY UNLOCKED`, the synergy name, effect text and requirement chips in
  each boon's colour. Near-finish rows show `UNLOCKS <NAME>` in gold and keep
  the old `FINISHES SYNERGY · ...` tooltip; active rows show `ACTIVE · ...`.
  `renderUpgradeOptions` marks the first enabled row selected and mouseover /
  focusin move the selected style; the click handler and keyboard 1/2/3 handler
  are untouched. Boss upgrade rows keep the `UPGRADE OF ... · BOSS REWARD ·
  PERMANENT UPGRADE` tooltip and `upgrade-new-effect`/`upgrade-new-tag` classes
  for compatibility while showing `BOSS UPGRADE · YOUR ×n STACKS`,
  `CURRENT · ...`, the upgraded plate and `UPGRADED · ...` detail line.
- `style.css`: appended the Rune Rail section (desktop 1280x720 sizes through
  `--s`, so they scale at 2560x1440): `#070505`/`#160b0c`/`#050404` glow,
  `#140d0e` rows, `#1f1315` selected/hover rows, `#0e0708` wells, 3 px
  boon-colour borders, 7 px hard black shadows, square corners, VT323 wide
  spacing, 44x44 key box, 8 px bar, 84x84 icon well, 460 px values column,
  150x48 button and 14 px row gaps. Phone media block keeps the three rows on
  844x390 with 26px key, 5px bar, 46px icon well, 228px values, 86x42 button,
  68px rows and a 150px right header reserve so the 40px toggles never overlap.
  Old toggle placement rules and difficulty lock rules stay untouched.
- Boss scaling numbers (for example the old +30% power bonus) are not rendered
  anywhere in the upgrade UI.

### Tests and checks

- Full suite: 407 tests pass, 0 fail; the complexity guard passes.
- New `tests/round8-rune-rail.test.cjs` (5 tests): palette, sizing and phone
  fit CSS; all 15 `UPGRADES[].color` values used for bar/border/icon well/big
  number and weapon-specific names/stacking kept; stat plate values/labels/
  details and bold current line; synergy banner text, coloured requirement
  chips, `SYNERGY READY`, `UNLOCKS` kind line and no boss scaling text; boss
  upgrade rows' stack kind line, `CURRENT`, upgraded plate and `UPGRADE`
  button.
- Updated one superseded text assertion in `tests/feature-turn.test.cjs` for
  the new uppercased boss-upgrade plate (still checks the new effect is shown).
- Local Playwright checks at 1280x720, 2560x1440 and 844x390 touch in the
  normal pick, synergy-unlocked pick and boss upgrade pick: 3 rows, correct
  boon colours on row border/bar/icon well/plate, selected row `#1f1315` with
  3 px border and 7 px black shadow, red selected CTA, dark unselected CTA,
  exact header/banner/hint text, no sideways or vertical scroll, rows and
  toggles inside the stage without overlap, 40 px+ tap targets on phone, no
  boss scaling text, zero console errors and zero failed requests.
  Screenshots: `screenshots/audit8/`.

### Still open

Real Discord sign-in, real peer-to-peer multiplayer rooms across two devices,
real Android fullscreen/orientation lock and real iPhone Safari remain
external checks that cannot be completed in the sandbox.


## Part AE — Round 9 (2026-12-30)

Job: replace the game logo and emblem with the owner-approved crest from
`assets/ironblood-crest-option1.png` (1024x1024 PNG, 1,244,377 bytes, SHA-256
`ab4ac580ea428b5f1f6026d0b53949b5608678b2840e83f7864649f54ed653f9`) using
exact image operations only, and add a standing rule against redrawing or
regenerating the logo.

### Changes

- Added the exact source `assets/ironblood-crest-option1.png`; byte size and
  SHA-256 matched the owner-supplied file before any image operation ran.
- `assets/logo-1024.png`: black background outside the outer red rim component
  cut to transparent; the solid crest inside the rim (including dark interior
  pixels) is opaque; the red rim glow outside the rim is kept with alpha from
  its red brightness; cropped square and tight around the visible crest with a
  small even transparent margin. The 512, 192, 64 and 32 px files are
  nearest-neighbour resizes of the 1024 px crest (no smoothing or blur).
- `favicon.ico`: 16, 32 and 48 px frames made with nearest-neighbour resizing
  and packed as 32-bit BMP icon frames; `favicon-32x32.png` is the 32 px crest.
- `index.html`: the old inline SVG favicon and old emblem references are gone;
  the head links `favicon.ico` (16/32/48), `favicon-32x32.png` and
  `<link rel="apple-touch-icon" sizes="192x192" href="assets/logo-192.png">`;
  the menu image is `<img class="menu-emblem" src="assets/logo-1024.png" alt="Ironblood crest" width="1024" height="1024">`.
  No menu CSS, layout, colour, type or button positions changed.
- `manifest.webmanifest`: icons are `assets/logo-192.png` and
  `assets/logo-512.png`, each listed for `any` and `maskable`; the old emblem
  is removed from the manifest. `assets/emblem-vikings.png` remains stored as
  an archived file but is no longer referenced by the game UI, manifest or
  page icon. No separate header, splash or social-preview image exists to
  replace.
- `AGENTS.md`: added the exact approved-logo rule: the IRONBLOOD logo and crest
  are approved owner-supplied files; always use the existing files as they
  are; never redraw, trace, regenerate or recreate them with code, shapes or
  image generation; resize missing sizes with nearest neighbour; stop and ask
  if a logo file is missing.
- `CREDITS.md`, `README.md` and `CHANGELOG.md` record the approved source,
  derived files and asset rule.

### Tests and checks

- Full suite: 414 tests pass, 0 fail; the complexity guard passes.
- New `tests/round9-crest.test.cjs` (7 tests): exact approved source byte size,
  SHA-256 and 1024x1024 dimensions; logo files at 1024/512/192/64/32 px with
  transparent corners, opaque crest body, kept soft red rim glow and small even
  margins; exact nearest-neighbour pixel equality for the 512, 64 and 32 px
  files; `favicon.ico` 16/32/48 px frames with transparent corners and pixel
  checks, plus PNG favicon matching `assets/logo-32.png`; manifest, page icon,
  apple-touch icon and menu references with the old emblem absent; no JS, CSS,
  HTML or tool code draws or regenerates the crest; the AGENTS.md rule text.
- Updated the superseded emblem assertions in `tests/menu-restyle.test.cjs` and
  `tests/round6-saga.test.cjs` for the crest logo paths and manifest icons.
- Local Playwright checks at 1280x720, 2560x1440 and 844x390 touch in fresh and
  signed-in menu states, on both the home menu and setup screens: the crest
  loads `assets/logo-1024.png` at 1024 natural size with pixelated/crisp-edges
  rendering, stays inside the stage without overlapping the title or panel,
  no page scroll overflow, signed-in state shows the locked Discord name row
  and read-only name field, all logo/favicon/manifest assets return HTTP 200
  with the expected bytes, and zero console errors, page errors or failed
  requests. Screenshots: `screenshots/audit9/`.

### Still open

Real Discord sign-in, real peer-to-peer multiplayer rooms across two devices,
real Android fullscreen/orientation lock and real iPhone Safari remain
external checks that cannot be completed in the sandbox.


## Part AF — Round 10 (2026-12-30)

Job: make non-boss enemy waves longer and keep sending enemies for more of
the wave, while keeping boss fights, difficulty, class balance, boss scaling,
UI/CSS and the approved crest logo unchanged.

### Changes

- `js/core.js`: added `STAGE_LIVE_CAP = 6`; added `stageWaveOpening`,
  `stageWaveTotal`, `stageWaveScheduled`, `stageWaveSpawnGap` and exported
  them with the existing wave helpers. The opening group stays 3-6 foes.
  Fixed totals start at 12/16/20 (waves I/II/III, cycle 1 solo), add party
  bonuses (up to +4) and cycle bonuses (up to +10) and cap at 32.
  Replacement caps (`stageWaveRespawns`) start at 7/8/9 solo cycle 1, rise
  with wave index, party size and cycle, and cap at 12 (higher than the old
  cap of 6). Timed spawn gaps fall from 3.4 s toward 1.4 s in later, denser
  waves; `stageWaveSpec` now exposes `total`, `respawnCap`, `scheduled`,
  `spawnGap` and `firstSpawn` alongside the unchanged wave stat multipliers.
- `js/game.js`: added `stageScheduledLeft`, `stageSpawnT` and `stageSpawnSeq`
  state and resets at round/boss/menu transitions. `spawnStageEnemies` now
  arms the opening group, replacement quota and scheduled quota.
  `spawnStageScheduledFoe` / `stageSpawnTick` spawn timed reinforcements during
  `updateStage` (host/solo only, not guest/PvP), alternating ranged/melee;
  timed spawns respect the six-foe live cap, spawn immediately when the arena
  is empty, and wait when the arena is full. Every kill still calls
  `spawnStageReplacement` while the raised replacement quota lasts. Both
  pools increment `stageTotal` and decrement their own budget, so each wave
  has a fixed total and ends only after all enemies, scheduled spawns and
  replacements are spent. All opening, timed and replacement spawns use the
  shared safe planner (inside the arena, 150 px from every player, 24 px body
  gap, clear of obstacles and live blockers).
- Unchanged: wave health/damage/speed/attack multipliers, difficulty list and
  scaling, class balance, boss fights and boss scaling, all HTML/CSS and the
  approved crest files.
- Tests: updated superseded wave expectations in `tests/core.test.cjs`,
  `tests/feature-turn.test.cjs`, `tests/longer-waves.test.cjs`,
  `tests/refactor.test.cjs`, `tests/round2-audit.test.cjs`,
  `tests/spawn-safety.test.cjs` and `tests/wave-three.test.cjs`. Added
  `tests/wave-pacing.test.cjs` (5 tests).
- Docs: updated `README.md`, `CHANGELOG.md` and this part.

### Tests and checks

- Full suite: 419 tests pass, 0 fail; the complexity guard passes.
- `tests/wave-pacing.test.cjs` covers the fixed wave totals and run ramp
  (wave, cycle, party, caps), replacement triggers and raised cap (7-9 solo,
  up to 12), timed reinforcement spread over the clock, live cap of 6,
  fixed-total wave end, guest/PvP blocking, spawn placement rules for
  opening/timed/replacement spawns, and unchanged wave multipliers,
  difficulty/class hooks and boss scaling hooks.
- Local Playwright checks at 1280x720, 2560x1440 and 844x390 touch: all four
  classes (BJORN, ASTRIÐ, HALVAR, SIGRÚN) started, early wave opened with 3
  foes and a timed reinforcement arrived later (4 total, scheduled counter
  ticked), cycle-5 wave III opened with 6 foes / 28 fixed total and a kill
  spawned a replacement back to 6 live (total 7, replacement budget 10 → 9),
  boss wave cleared stage foes and started SKARN THE BONECRUSHER with stage
  inactive, touch controls showed only on the 844x390 phone viewport, and
  there were zero console errors, page errors, HTTP errors or failed
  requests. Screenshots: `screenshots/audit10/`.

### Still open

Real Discord sign-in, real peer-to-peer multiplayer rooms across two devices,
real Android fullscreen/orientation lock and real iPhone Safari remain
external checks that cannot be completed in the sandbox.

## Part AG — Round 11 (2026-12-30)

Job: fix boon picks and boss upgrade picks opening with row 1 already
selected. Both must open with every row idle (dark fill, secondary
`CHOOSE n`/`UPGRADE` button, no highlighted row); a row becomes selected only
on hover, Tab/focus, arrows, 1/2/3 or tap; Enter/Space takes the selected row
and 1/2/3 still take their row immediately; touch selects nothing until
tapped; co-op pick chips follow the same rule; Rune Rail look, boon data,
stack counts, synergy banner and boss upgrade rows stay unchanged.

### Root cause

`renderUpgradeOptions` added `.selected` to `rows[0]` (the first enabled row)
after building the rows, so every fresh pick rendered row 1 in selected style
with the red primary CTA. CSS `:hover`/`:focus-visible` rules could also
highlight a row under a stationary pointer when the pick appeared, even
without the JS class.

### Changes

- `js/game.js`: removed auto-selection from `renderUpgradeOptions`; it now
  sets `upgradeSelIndex = -1` and removes the `hover-armed` gate on the
  options list. Added row helpers `upgradeRowList`, `upgradeRowCanSelect`,
  `upgradeEnabledRows`, `upgradeRowChoiceIndex`, `upgradeSelectedRowPos`,
  `wrapRowIndex`, `selectUpgradeRowByIndex`, `moveUpgradeSelection`,
  `takeSelectedUpgradeRow`, `upgradeArrowStep` and `isUpgradeTakeKey`.
  `markUpgradeRowSelected` is the only place that toggles `.selected`.
  Hover is handled by `onUpgradeOptionsPointerMove` (ignores touch pointers,
  arms `hover-armed` on the options list, then selects the row under the
  pointer) and `onUpgradeOptionsMouseOver` (ignored until armed, so a
  stationary cursor over a row when the pick opens selects nothing).
  `focusin` keeps using `onUpgradeOptionsHover`, so Tab still selects a row.
  `beginUpgradePhase` resets `upgradeSelIndex = -1`.
  `handleUpgradeChoiceKey` handles digits 1/2/3 and Numpad 1/2/3 (select the
  row, then pick it at once, ignoring key repeats), arrows (from no
  selection, Down/Right picks the first enabled row and Up/Left the last;
  wraps through enabled rows and focuses the selected row) and
  Enter/NumpadEnter/Space (take the selected row, prevent default, no
  double pick). `handleButtonPauseKey` routes a focused row button during
  `game.state === 'upgrade'` through `handleUpgradeChoiceKey`, so Enter/Space
  on a tabbed row works without a double native click.
  `onUpgradeOptionsClick` marks the clicked/tapped row selected before the
  existing immediate `pickUpgrade`; co-op chips (`upgradePickChipHtml` /
  `renderUpgradePicks`) already render idle (`choosing...`) with `.done` only
  after a real pick.
- `style.css`: in the Rune Rail block, the row, key and CTA highlight rules
  (desktop and phone) now list only `.selected` and `.chosen`; the duplicate
  `:hover:not(:disabled)` and `:focus-visible:not(:disabled)` selectors were
  removed. The selected look is unchanged because JS adds `.selected` on
  real hover, focus, arrow and tap; a stationary pointer on open can no
  longer trigger a hover style. No palette, geometry, type or layout change.
- Unchanged: `index.html`, boon data, stack counts, synergy banner, boss
  upgrade rows, co-op pick chips look, all other CSS, and the approved crest
  files (`assets/ironblood-crest-option1.png` untouched).
- Tests: added `tests/upgrade-selection.test.cjs` (4 tests): fresh boon and
  boss upgrade rows idle with no `.selected`/`.chosen` and `upgradeSelIndex
  === -1`; hover/focus/arrows/digits/Enter/Space and key-repeat/focused
  button routing; pointer gating (unarmed mouseover and touch pointer move
  select nothing, armed mouse pointer move/mouseover selects, re-render
  disarms); tap marks the row selected before the pick; co-op chips idle and
  `.done` only after a real pick.
- Docs: updated `README.md`, `CHANGELOG.md` and this part.

### Tests and checks

- Full suite: 423 tests pass, 0 fail; the complexity guard passes.
- Local Playwright checks at 1280x720 and 844x390 touch: freshly opened boon
  pick and boss upgrade pick had all three rows idle (computed background
  `rgb(20, 13, 14)`, CTA `rgb(14, 7, 8)`, no `.selected`/`.chosen`, focus on
  body), including reopening the boon pick with the mouse resting over a
  row; hover moved selection and `.selected` style; ArrowDown moved from
  hovered row 2 to row 3 and Enter took row 3; ArrowDown + Space took boss
  upgrade row 1; Digit2 took boon row 2 at once; touch tap took the tapped
  boon and boss rows; co-op chips showed two idle `choosing...` chips and
  only the picked chip became `.done`; zero console errors, page errors,
  HTTP errors or failed requests. Screenshots:
  `screenshots/audit11/local-1280x720-fresh-boon.png`,
  `screenshots/audit11/local-1280x720-fresh-boss-upgrade.png`,
  `screenshots/audit11/local-844x390-fresh-boon.png`,
  `screenshots/audit11/local-844x390-fresh-boss-upgrade.png`.

### Still open

Real Discord sign-in, real peer-to-peer multiplayer rooms across two devices,
real Android fullscreen/orientation lock and real iPhone Safari remain
external checks that cannot be completed in the sandbox.

## Part AH — Round 12 (2026-12-30)

Round 12 adds a faint full-viewport CRT overlay and a subtle radial colour fringe as two fixed layers above the game and UI, each with its own saved on/off switch.

### Changes

- `index.html`: added `#crtToggle` and `#fringeToggle` (`audio-toggle fx-toggle crt-toggle` / `fringe-toggle`, on/off SVG icons, `aria-label`, `aria-pressed`, `title`, hidden `.audio-toggle-label` for the later settings panel) in the existing toggle row after fullscreen and before `#volPanel`. Added after `</main>`: `#fringeOverlay`, the zero-size SVG `.fx-defs` holding `#ibFringeFilter` (feImage `#ibFringeMap`, red/green/blue `feColorMatrix` channels, `feDisplacementMap` `#ibFringeRed` +4.48 and `#ibFringeBlue` -4.48 with duplicate edges, two arithmetic `feComposite` merges, no blur) and `#crtOverlay` with `.crt-roll` and `.crt-grain`. The approved crest files and all existing markup are unchanged.
- `style.css`: appended one restyle-friendly `ROUND 12 — CRT OVERLAY + COLOUR FRINGE` section. `#fringeOverlay` is fixed inset 0, z-index 9998, `pointer-events: none`, `backdrop-filter: url(#ibFringeFilter)`, no animation. `#crtOverlay` is fixed inset 0, z-index 9999 (topmost; existing max z-index is below 9998), `pointer-events: none`, `overflow: hidden`, with CSS backgrounds: top/bottom 40 px `rgba(0,0,0,.10)` edge shade, 1 px black 18% scanlines every 3 px, and a radial vignette clear to 55% then `rgba(0,0,0,.38)` at 100%. `.crt-roll` is 10vh tall, 3.5% white gradient, `crtRoll 9s linear infinite` from -10vh to 110vh. `.crt-grain` is an inline SVG fractal-noise data URI at opacity 0.016 with a slow 12 s linear alternate transform drift (`crtGrain`), no step/strobe animation. A reduced-motion block stops the roll (opacity 0, animation none) and hides the grain, and disables animation on both layers, while scanlines, vignette and the static fringe stay. `.fx-toggle` is hidden by default and shown only by the menu and pause sibling rules; menu switches are 40x40 icon buttons after fullscreen using a `max()` left so they never collide with fullscreen or each other at any aspect (phone overrides at `calc(100% - 260px)` and `calc(100% - 62px)`), pause switches are icon buttons at `right: calc(var(--s) * 15.15)` / `18.35` (phone `154px` / `200px`, `top: 8px`), all hidden on the leaderboard, HUD, touch controls, boon pick and run end. `body.crt-off #crtOverlay` and `body.fringe-off #fringeOverlay` hide the layers; `body.crt-off`/`fringe-off` also switch the icons and muted state.
- `js/core.js`: `defaultSave`/`buildParsedSave` output `crt: true, fringe: true`; `saveFieldsDamaged` treats non-boolean saved `crt`/`fringe` as damage; old saves without the fields load both on. `js/game.js`: `defaultSave` and `applyParsedSave` carry `crt`/`fringe`; active-run storage sync copies both fields, and `refreshMenuAfterStorageSync` reflects the overlays and switches when present. New helpers: `FRINGE_MAX_SPLIT = 0.0035`, `fringeMapDataUrl(cw, ch)` (builds the 128 px-wide radial PNG map: R/G are the outward vector from the centre, normalised by `Math.SQRT1_2`, 128/128 at the centre), `updateFringeFilter()` (sets map href, red scale `+split`, blue `-split`, `data-split` and `body.fringe-ready`; split is `max(innerWidth, innerHeight) * 0.0035` to 2 dp), `reflectFxToggleBtn`, `reflectCrtOverlay`, `reflectFringeOverlay`, `bindFxToggle`, `initCrtToggle`, `initFringeToggle`, `initFxToggles` (calls both inits, builds the map and adds a resize listener). `boot()` calls `initFxToggles` after `initBloodToggle`. No per-frame redraw and no hit/damage hook touches the fringe, so heavy hits never burst it.
- `tests/core.test.cjs`: expected defaults for an empty save now include `crt: true, fringe: true`.
- New `tests/round12-crt-fringe.test.cjs` (5 tests): defaults/saved/damaged values for both fields and save round-trip; fixed topmost layer order, `pointer-events: none`, exact scanline/vignette/edge-shade/roll/grain recipe and no fixed image/strobe; radial displacement map pixels, 0.35% scale at 1280/2560/844, static no-blur filter, no hit burst; reduced-motion stop/keep rules; switch markup, menu/pause-only visibility, geometry and click-to-save labels/aria/classes.
- Docs: updated `README.md`, `CHANGELOG.md` and this part.

### Tests and checks

- Full suite: 428 tests pass, 0 fail; the complexity guard passes (every named function in `js/*.js` and `presence/worker.js` under 10 decisions; `applyExternalSave` stays at 8).
- Local Playwright probe (`screenshots/audit12/probe.cjs`) passed at 1280x720, 2560x1440 and 844x390 touch on the menu, play, pause and boon pick: defaults on, both switches in the menu/pause rows within the panel and non-overlapping (on and off states), hidden on the leaderboard, HUD/touch controls and boon pick, click pass-through (elementFromPoint hits the real buttons), off/on labels/aria/classes saved to `ironblood.save.v2` and restored across reload, overlays active on play/pause/boon pick, pause card clear of the switches, boon rows idle, fringe scales 4.48/8.96/2.95 and updates to 3.58 after resizing to 1024x576, reduced-motion computed roll animation none/opacity 0, grain display none, scanlines/vignette/fringe backdrop still active; zero console errors, page errors, HTTP errors or failed requests. Fringe pixel diff (CRT off, fringe on vs off at 1280x720): centre 64x64 max 1 (0 pixels above 8), top-left 90x90 1484 pixels above 8, right edge 1919 above 8.
- Screenshots: `screenshots/audit12/local-1280x720-menu-on.png`, `local-1280x720-menu-off.png`, `local-1280x720-play-on.png`, `local-1280x720-play-off.png`, `local-1280x720-pause-on.png`, `local-1280x720-pause-off.png`, `local-1280x720-boon-on.png`, `local-2560x1440-menu-on.png`, `local-2560x1440-play-on.png`, `local-844x390-menu-on.png`, `local-844x390-play-on.png`, `local-844x390-pause-on.png`, `local-844x390-boon-on.png`.

### Still open

Real Discord sign-in, real peer-to-peer multiplayer rooms across two devices, real Android fullscreen/orientation lock and real iPhone Safari remain external checks that cannot be completed in the sandbox. The SVG `backdrop-filter` fringe was verified in Chromium; Safari and Firefox rendering of an SVG url() backdrop filter was not tested here.

## Part AI — Round 13 (2026-12-30)

Round 13 adds one settings panel for menu, play and pause and recolours every UI surface in the approved Iron & Ember palette.

### Changes

- `index.html`: moved the existing `#audioToggle`, `#bloodToggle`, `#crtToggle`, `#fringeToggle` and `#volPanel` (`#musicVol`, `#sfxVol` and value labels) inside one `#settingsOverlay` / `.settings-card` dialog (`#130c0c`, 3 px `#46372d` border, hard shadow, VT323) with a `#settingsCloseBtn`. Added one `#settingsBtn` (`settings-toggle`, 40 px+, labelled SETTINGS) after the overlay and kept `#fullscreenBtn`, the room-code row, Discord sign-in and `#rotate-hint` in place. Removed the loose SOUND/BLOOD/CRT/FRINGE buttons from the menu and pause rows. Meta theme colour is `#060404`; `manifest.webmanifest` matches.
- `style.css`: appended the Round 13 settings section (pixel panel, 44 px switches, 42 px phone toggles, 44–60 px slider strips, 40 px+ targets, panel visibility on menu/play/pause only, hidden during setup/boon/leaderboard/end/rotate, `body.settings-open` clearing HUD and touch controls, 844x390 fit rules) and mapped every UI colour to the approved palette (`#060404`, `#0e0808`, `#0a0606`, `#130c0c`, `#1c1212`, `#46372d`, `#8c8377`, `#8f1418`, `#b5382c`, `#c4402f` borders/outlines only, `#d9c49b`, `#efe2c6`, `#b09e84`, `#fff3da`, black shadows). Every text colour using alpha was made solid so small text reaches WCAG AA 4.5:1. `#ff6a55` and `#e0705a` no longer appear in UI CSS/JS tokens; per-boon colours, sprites and art files are untouched.
- `js/game.js`: added `settingsPanelOpen`, `hideSettingsPanel`, `openSettingsPanel`, `syncSettingsSoundPanel`, `closeSettingsPanel`, `handleSettingsKey`, `onSettingsScrimClick` and `bindSettingsPanel`; `openSettingsPanel` pauses first for host/solo (`pauseHostGame`) and guest (`openGuestLocalPause`), sets `body.settings-open`, reflects toggles and calls `Sound.syncState(game.state)` so the sliders appear at once. `hideAllOverlays` and `modalDialogEl` account for the panel; Escape closes it and returns focus; keyboard passthrough is kept for focused buttons and range inputs while game keys are blocked. Updated inline UI tokens/fallbacks to palette colours and changed the HUD player name to bone.
- `tests/round13-settings-palette.test.cjs` (6 tests): one settings button/panel replace loose toggles; opens from menu, pause and live play/guest; SOUND, music/effects, BLOOD, CRT and FRINGE save across reload with existing storage; sliders show only while SOUND is on; pixel style, 40 px targets, HUD/touch clearance and 844x390 fit rules; palette coverage for every surface, `#c4402f` border-only scan and retired-hex scan excluding per-boon colours, sprites and art. Updated superseded palette expectations in `tests/difficulty-lock.test.cjs`, `feature-turn.test.cjs`, `menu-restyle.test.cjs`, `round4-audit.test.cjs`, `round6-saga.test.cjs`, `round6.test.cjs`, `round8-rune-rail.test.cjs`, `round12-crt-fringe.test.cjs` and `ui.test.cjs`.
- Docs: updated `README.md`, `CHANGELOG.md` and this part.

### Tests and checks

- Full suite: 434 tests pass, 0 fail; the complexity guard passes (every named function in `js/*.js` and `presence/worker.js` under 10 decisions; `openSettingsPanel` stays at 8).
- Local and live Playwright probes (`screenshots/audit13/probe.cjs`) passed at 1280x720, 2560x1440 and 844x390 touch on the main menu, mode/class/difficulty setup, play HUD, pause, settings panel from menu/play/pause, how-to-fight, leaderboard, replay box, boon pick, synergy banner, boss upgrade, boss intro splash, boss phase-2 fight, Saga Complete and portrait rotate screen: zero console errors, zero failed requests, no overlap or cut-off, settings persistence across reload, sliders hidden with SOUND off, 40 px targets, no small-text contrast under 4.5:1 and no retired colours in computed styles.
- Screenshots saved under `screenshots/audit13/` (`local-*` and `live-*`): settings panel, main menu, boon pick, leaderboard, HUD in the new palette, plus all other checked screens.

### Still open

Real Discord sign-in, real peer-to-peer multiplayer rooms across two devices, real Android fullscreen/orientation lock and real iPhone Safari remain external checks that cannot be completed in the sandbox. The SVG `backdrop-filter` fringe was verified in Chromium; Safari and Firefox rendering of an SVG reference in `backdrop-filter` is still unverified.

## Part AJ — Round 14 (2026-12-30)

Owner-approved settings panel rework plus GLASS WARP and BLOOM, with no changes to gameplay, balance, sprites, arena art, boss art, boon colours or the crest.

### What changed

- `index.html`: replaced the Round 13 settings card with the approved OPTIONS / SETTINGS markup (`#audioToggle`, `#volPanel`, `#musicVol`, `#sfxVol`, `#bloodToggle`, `#crtToggle`, `#fringeToggle`, `#glassToggle`, `#bloomToggle`, fixed header/scroll body/fixed footer), moved `#settingsOverlay` outside `<main>` as a fixed full-viewport layer (z-index 9996), added `#glassFrame` (z-index 9997) and the three SVG backdrop filters `#ibGlassWarpBloom`, `#ibGlassWarp`, `#ibGlassBloom`.
- `style.css`: appended one Round 14 section with the panel styles scoped under `.settings-card` (560 px wide at 1280, top 40, centred, 3 px `#46372d` border, `#130c0c` fill, 8 px hard black shadow, no radius, `rgba(6,4,4,0.74)` scrim), 64x32 switches, 280x10 sliders with 16x26 knobs, five 46 px row cards, footer hints, 844x390 touch rules (92vw panel, scrolling body, fixed header/footer, 40 px+ targets, no sideways scroll) and glass frame CSS (full-viewport pass, bezel, glass radius, rim darkening 42% over 26 px, 6% sheen, rim lip).
- `js/core.js`: added `MUSIC_VOLUME_DEFAULT = 70`, `SFX_VOLUME_DEFAULT = 85`, glass constants (`GLASS_K = 0.010`, quartic term, inset, radius, bezel) and `glassWarpPoint(x, y, w, h)` (inverse sample map, centre sharp); `glass` and `bloom` default on in saves; volume parsing falls back per field.
- `js/game.js`: save load/save and external-save sync keep `glass` and `bloom`; `initGlassToggle` / `initBloomToggle` / `reflectGlassWarp` / `reflectBloom` apply live; `updateGlassPost` and `glassPostMapDataUrl` build the 160x90 displacement map viewport-relative on resize with a 2x render cap and select the active filter by body classes; `glassUnwarpPoint` and `glassPointerGamePoint` map mouse aim and touch positions through the inverse warp; `glassRedirectTarget`, `onGlassClickCapture` and the touch pointer forwarder route clicks/touches at a painted button near the glass edge to that button; `IB.PostFX` exposes the mapping for diagnostics/tests. `openSettingsPanel` reflects glass/bloom; slider keys step 5% and jump 0/100; SOUND off hides `#volPanel` and leaves it out of the tab order.
- `js/audio.js`: slider defaults 70/85, key handling (`ArrowLeft/Right/Up/Down`, `Home`, `End`), and true on/off SOUND semantics (`aria-pressed` true when sound is on).
- Tests: added `tests/round14-settings-glass-bloom.test.cjs` (14 tests: panel copy/CSS, open/close from menu, pause, X, scrim and Escape, Tab trap and hidden sliders, live glass/bloom toggles saving, slider arrow/Home/End saving, SOUND off hiding rows, defaults and persistence, warp maths, single post-pass numbers, glass CSS, map builder/resize/2x cap, inverse input mapping, phone rules, palette/retired hex scans). Updated superseded Round 13 expectations in `tests/round13-settings-palette.test.cjs`, `round12-crt-fringe.test.cjs`, `round3-integration.test.cjs`, `core.test.cjs` and others.

### Tests and checks

- Full suite: 448 tests pass, 0 fail; complexity guard passes (every named function in `js/*.js` and `presence/worker.js` under 10 decisions).
- Local Playwright probe (`screenshots/audit14/probe.cjs`) passed at 1280x720, 2560x1440 and 844x390 touch: panel geometry and surface tokens, scrim, footer key/touch hints, Tab wrap through close/sound/sliders/five visual toggles, SOUND off hides both slider rows and removes them from the tab order, slider arrows/Home/End and click/drag save, GLASS WARP off alone runs the bloom-only filter, BLOOM off with glass on runs warp-only, both off hides the pass and survives reload, sliders reload with saved values, warped aim maps outward edge points through the inverse warp, clicking the painted HUD pause button pauses even at 2560x1440 where the painted point lands on `#game` layout, CRT and FRINGE toggles still apply and save, zero console errors. Phone checks: panel 776.5 px (92vw) inside the viewport, body scrolls (429 > 291), header/footer fixed, close 44x44, sound 64x40, slider 280 px, touch hint shown, no sideways document scroll.
- Screenshots saved under `screenshots/audit14/r14-local-*`: 1280x720 settings, menu on/off, fight on/off, settings off; 2560x1440 menu, settings, fight on/off; 844x390 settings, menu on/off, fight on/off, pause.

### Still open

Headless software rendering cannot measure a true 60 fps on a real GPU; the pass stays one SVG backdrop-filter with a capped 160x90 map and 2x max scale. The SVG `backdrop-filter` warp/bloom was verified in Chromium; Safari and Firefox rendering of an SVG displacement/blur chain in `backdrop-filter` remains unverified. Touch pointer forwarding was verified for the painted pause tap path and the mapping helpers; real-device Safari joystick drag feel remains an external check.

## Part AK — Round 15 final visual turn (2026-12-30)

Owner-approved Roster B enemy sprites, compact HUD Layout A, seven menu fixes and the subtler colour fringe, with gameplay numbers, balance, boss art, arena art, boon colours and the approved crest file unchanged.

### What changed

- Roster B (`tools/build_enemy_sprites.py`, `assets/sprites/enemies/`, `js/enemysprites.js`, `js/game.js`): seven new sheets (`canine_brown`, `canine_black`, `spiked_slime`, `armored_golem`, `pebble`, `ash_bat`, `bilge_rat`) sliced from the Enemy Galore I source grids with the approved `tint_grade` (luminance mapped to a single-hue ramp, mixed back with the source at strength t, alpha preserved, p99 luminance normalisation). `ENEMY_SETS` now uses the ten approved set names in order with matching `art` ids, `color`/`dark` tokens, target heights (68/62/68/62/48/62/48/116/62) and the existing unique ranged shots; multipliers are untouched. `assets/sprites/enemies/licenses/SOURCES.md` and `CREDITS.md` document the new sheets, roster mapping, tint values and credit to Admurin (Enemy Galore I, CC BY 4.0).
- Compact HUD Layout A (`index.html`, `style.css`): the top-right score plate is rebuilt with the crest image, `.score-main`, `.score-label` + `#scoreNum`, `.hud-pause` with two `.pause-bar` spans, `.score-rule`, `.score-meta` (`BEST` + value and `#hudCycle`/`#hudDiff`), and `.combo` (`#comboCount`, `.combo-hits`, `#comboMult`). Appended Round 15 CSS implements exact desktop and phone 844x390 numbers from `SPEC_HUD_COMPACT.md`; the icon row stays 8 px under the plate with right edges aligned and no overlap with settings or fullscreen. Every HUD id, live value, `aria-live` region and pause handler remains.
- Menu fixes (`index.html`, `style.css`, `js/game.js`): `#endRunBtn` and `#menuEndNote` moved into the `.mode-solo-slot` wrapper directly under `#soloModeBtn` and above `#multiModeBtn`; menu order remains mode → class → difficulty; paused class changes remain blocked; controls hint stays first-run only; solo boss replay stays separate; leaderboard card is larger (1049.59 px desktop, 84% phone) with in-card scroll, sign-in prompt and fullscreen corner clearance; Saga Complete/run-end card scrolls its body with pinned actions and a `#endMenuBtn` QUIT TO MAIN MENU button that fits the viewport.
- Subtle fringe (`js/game.js`, `index.html`): `FRINGE_MAX_SPLIT` is `0.0015` (0.15% of the larger viewport side at the edge: 1.92 px at 1280x720, 3.84 px at 2560x1440, 1.27 px at 844x390), zero at centre, same radial map falloff, no blur and no hit bursts; the SVG scales are 1.92 / -1.92. `FRINGE` toggle, save field and reduced-motion behaviour are unchanged.
- Tests: new `tests/round15-final.test.cjs` (9 tests) covers Roster B names/art ids/colours/multipliers/shots, sheet existence/manifest dims/SOURCES/CREDITS, Python `tint_grade` range/alpha/clamp/p99, HUD Layout A markup/ids/functions, desktop and phone HUD CSS values, menu order/END RUN slot/controls hint/Saga Complete, paused class lock, leaderboard bounds/scroll/prompt/clearance, and the 0.15% fringe maximum/scale/map/no-blur/toggles. Superseded expectations were updated in `tests/round12-crt-fringe.test.cjs`, `tests/round13-settings-palette.test.cjs`, `tests/round14-settings-glass-bloom.test.cjs` and `tests/ui.test.cjs`.

### Tests and checks

- Full suite: 457 tests pass, 0 fail; complexity guard passes (8 checks in `tests/complexity.test.cjs` + `tests/game-splits.test.cjs`).
- Local Playwright probe (`screenshots/audit15/probe.cjs`) at 1280x720 and 844x390 touch: menu geometry (END CURRENT RUN directly under SOLO SAGA, gap/alignment, note between button and MULTIPLAYER), leaderboard card inside viewport with 50 seeded rows, scroll > 400 and sign-in prompt, HUD Layout A measured geometry/styles against the spec, fight through stage 1 (three waves + boss boons) to stage 2 wave 1 (fourth wave) with the new enemies, combo HUD, fringe on/off toggle and scale, boss-10 Saga Complete screen inside the viewport with Quit, and zero console errors.
- Screenshots saved under `screenshots/audit15/r15-local-{1280x720,844x390}-*`: menu, leaderboard, HUD fresh, HUD combo, fight wave 1, upgrade, fight wave 4, fringe on, settings fringe and fringe off.

### Still open

Real Discord sign-in, real peer-to-peer multiplayer, real Android fullscreen/orientation lock and real iPhone Safari remain external checks. Headless Chromium verifies the compact HUD geometry, fringe rendering path and touch layout at 844x390, but real-device touch feel, notch safe-area insets and the Safari backdrop-filter rendering of the fringe remain unverified.

## Part AL — Audit round 1 (2026-12-30)

Correctness, code quality, tests and docs pass after round 15. Two HUD defects were confirmed and fixed, with no gameplay, art, palette, settings or visual-effect changes.

### What changed

- Correctness / HUD (`style.css`, `js/game.js`): the 844x390 score plate type now follows the approved compact spec: BEST row 11 px with a 35 px label and 13 px value, combo count 12 px, HITS 11 px and `x3` chip 12 px. The old practice and PvP chip strings (`HARD · PRACTICE`, `PVP · 1V1V1V1` plus `PVP 1V1V1V1`) overflowed the 238 px desktop meta row to x=1289 and the 185 px phone row to x=790, past the plate edge. `updateDiffText` now shows `pvpModeInfo().label` in PvP and `diff.label` otherwise, and `updateCycleText` shows `PVP`, `PRACTICE` or `CYCLE n`; the two chips keep every live mode and difficulty value inside the plate. The unused `prac` parameter of `updateDiffText` was removed.
- Tests (`tests/round15-final.test.cjs`, `tests/ui.test.cjs`): the phone HUD test now asserts the exact 11/35/13 px BEST values, 12 px combo count, 11 px HITS and 12 px chip, plus the compact chip formulas. The stale exact-string regexes in `ui.test.cjs` were updated. Test count stays 457.
- Docs (`README.md`, `CHANGELOG.md`, `docs/CODE-REVIEW.md`): README now describes the current main menu (END CURRENT RUN under SOLO SAGA, settings button, current HUD phone numbers and compact chips) and its test summary mentions the audit; the CODE-REVIEW intro points to Part AK/AL; this part records the round.

### Checks

- `npm test`: 457 pass, 0 fail. Complexity guard (`tests/complexity.test.cjs` and `tests/game-splits.test.cjs`): 8 pass, 0 fail. Full-suite coverage: 97.51 % lines, 91.72 % branches, 91.94 % functions.
- Local Playwright probe with layout measurements at 1280x720 and 844x390 touch: solo, practice and PvP chip combinations stay inside the meta row with no overlap; fresh HUD and practice screenshots saved under `screenshots/audit1/`.
- Live verification after deploy: file hash check 0 mismatches, live Playwright probe passes at both viewport sizes, Discord post confirmed.

### Still open

Real Discord sign-in, real peer-to-peer multiplayer rooms across two devices, real Android fullscreen/orientation lock and real iPhone Safari remain external checks. Headless Chromium verifies the compact HUD type and chip fit, but real-device touch feel and the Safari/Firefox rendering of the SVG backdrop-filter glass/bloom/fringe chain remain unverified.

## Part AM — Glass warp 20% cut (2026-12-30)

The live glass warp is slightly less curved. Nothing else in the game changes.

### What changed

- Correctness / warp strength (`js/core.js`): `GLASS_K` and `GLASS_K4` drop from `0.010` to `0.008` (20% lower), so the barrel formula is `f = 1 + k*r^2 + 0.008*r^4` and the mid-right edge sample at (960, 360) moves from 963.034137 to 962.829825. The centre stays fixed; the map builder and mouse/touch inverse mapping use the same `Core.glassWarpPoint` formula.
- Settings spec and docs (`README.md`, `CHANGELOG.md`, this file): the GLASS WARP and BLOOM spec line now records `GLASS_K = 0.008`, `GLASS_K4 = 0.008`, `f = 1 + k*r^2 + 0.008*r^4` (20% below the earlier 0.010 value), with README test counts updated to 458. The GLASS WARP on/off toggle, panel copy, phone layout and settings persistence are unchanged.
- Tests (`tests/round14-settings-glass-bloom.test.cjs`): the warp-math test now expects `0.008` and edge 962.829825; the inverse warp test uses the new edge; a new test pins `GLASS_K = 0.008` and `GLASS_K4 = 0.008` and checks the warp pull is 80% of the earlier 0.010 value. 15 tests in the file, 458 total.

### Unchanged

- Dark bezel `#080606` (4 px at 1280x720), 40 px rounded glass corners (scaled with the viewport), 42% rim darkening over 26 px, 6% top-left sheen at 24%/18%, thin rim lip, bright-only BLOOM (52% threshold, 9 px blur at 1280x720, 60% screen), FRINGE/CRT overlay layering, the GLASS WARP switch and reduced-motion static warp/bloom behaviour.

### Checks

- `npm test`: 458 pass, 0 fail. Complexity guard (`tests/complexity.test.cjs`, `tests/game-splits.test.cjs`): 8 pass, 0 fail.
- Local Playwright probe (`screenshots/warp20/probe.cjs`) at 1280x720 and 844x390 touch: `IB.Core.GLASS_K/K4 = 0.008`, edge sample 962.829825, active `ibGlassWarpBloom` filter, bezel 4 px at desktop (2 px at phone), 40 px/21.67 px glass radius, data-post matches viewport, settings panel shows GLASS WARP on inside the glass z-order, toggle off switches to bloom-only `ibGlassBloom` and saves `glass:false`, toggle on restores `ibGlassWarpBloom` and saves `glass:true`, reduced motion keeps the static pass, fight/combo action and zero console errors. Screenshots saved under `screenshots/warp20/` and `screenshots/warp20-live/`.
- Live verification after deploy: file hashes match with 0 mismatches, live Playwright probe passes at both sizes, Discord post confirmed.

### Still open

Real-device touch feel, notch safe-area insets and Safari/Firefox rendering of the SVG backdrop-filter glass/bloom/fringe chain remain external checks, as do real Discord sign-in, two-device multiplayer, Android fullscreen/orientation lock and iPhone Safari.

## Part AN — Audit round 2 (2026-12-30)

Full audit round in fix order: algorithms/memory/concurrency/resources/data
structures, code quality, tests and docs. Arena art, arena backgrounds,
barriers, floors, boss upgrade card styling, mockups, gameplay balance,
sprites, boon colours and the crest were not touched. The only visible change
is two text labels (`BEGIN THE SAGA` setup hint and `SEPARATE FROM THE SOLO
SAGA` replay tag); fresh screenshots at 1280x720 and 844x390 are stored under
`screenshots/audit16/`.

### Fixed

- **Worker balance drift (`presence/worker.js`):** `waveSpec` / `waveEnemyHp` now mirror `Core.stageWaveSpec` for every cycle, party size and wave (opening 3 + wave + extra capped 6; fixed total 12 + 4×wave + min(10, 2×(cycle−1)) + party bonus capped 32; respawns 7 + extras capped 12; timed = total − opening − respawns with a ranged foe every third scheduled spawn; hpMul 1 / 1.24 / 1.46). Co-op party damage bounds now use those full wave totals, so valid co-op and late-cycle runs pass. New parity test compares the Worker with `Core.stageWaveSpec` for every wave shape.
- **Score cap crit model:** `scoreCapValue` stays the crit-free base cap for the `cycle_too_high` cutoff; `runScoreCap` applies `critCapMul(picks) = 1.5 × (3 + 0.5 × max(0, picks − 5))` before the 1% margin and the 1e9 clamp. Cutoffs: solo normal rejects cycle 49 (48 accepted), solo hard rejects 38 (37 accepted); soak runs stay below the cap.
- **Sign-in pending run (`js/game.js`):** `submitSharedRun` saves a finished run in `pendingEndRun` when signed out; a 401 `discord_sign_in_required` keeps it and shows the prompt; `applyDiscordSignIn` calls `submitPendingEndRun()`, which posts the waiting run once. Sign-out and a new run start clear it. Tests cover the signed-out queue, the 401 retry, the prompt hide and the sign-in wiring.
- **Remote guest name cost (`js/core.js`, `js/namefilter.js`):** `resolvePlayerName` runs the filter on the bounded cleaned name; `isAllowed` caps input at 256 chars. Regression test uses a 200,000-char wire name.
- **CSP style block (`presence/worker.js`):** popup and auth-error pages send a per-response `style-src 'nonce-…'` and carry the same `nonce` on their inline `<style>`. CSP nonce test added.
- **Account cap off-by-one (`presence/worker.js`):** `accountNewestIds` skips best run ids and keeps the newest nine other runs, so `boardVisibleEntries` returns ten runs when the best run is also the newest.
- **UI copy (`js/game.js`, `index.html`):** solo hint says `Class and difficulty chosen. Press BEGIN THE SAGA to begin the saga.`; replay tag says `SEPARATE FROM THE SOLO SAGA`. Tests updated.

### Code quality

- Removed eight unused production helpers in `js/game.js`: `parseSaveRaw`, `nextStagePhase`, `beginHardWave`, `upgradeFootHtml`, `upgradeCardSynergyBadges`, `upgradeCountHtml`, `upgradeNowHtml`, `boonChipHtml`. Tests that loaded them were narrowed to the live helpers (`resumeAfterWaveUpgrade`, `beginStageWave`, `boonSlotHtml`, `upgradeOptionHtml`); the 464-test suite and complexity guard pass, and no named function reaches 10 decisions.
- Dead CSS classes were left in place in this round because style.css is shared with pending visual mockup work owned separately.

### Docs

- `README.md`: test count 464, core 81 / presence 29 / leaderboard-state 8, core coverage 96.66 / 98.80 / 91.36, loaded-module coverage 97.52 / 91.71 / 91.94 (game/art drawing modules are not instrumented), leaderboard width `min(94%, 82s)` and 96% phone width, current settings/audio controls, cleanup route live in production, optional Render note, audit round 2 summary.
- `docs/API.md`: current `stageWaveSpec` / `stageWaveRespawns` rules, crit-aware `runScoreCap` and crit-free `scoreCapValue` cutoff examples (cycle 48 accepted / 49 rejected solo normal), coop damage wave totals, account best-plus-newest-nine rule, cleanup error codes (`bad_body`, `bad_json`, `bad_ids`), pending run post after sign-in, CSP style nonce.
- `presence/README.md`: one current production status block (Worker 57,913 bytes, SHA-256 `a21e161c611f552e373434d64532def6e842a26a3d7be26d310173875b469bd2`), no conflicting round-14/round-5 blocks, current wave/cap/account/CSP notes, cleanup error codes.

### Tests and checks

- `npm test`: 464 pass, 0 fail. Complexity guard (`tests/complexity.test.cjs`, `tests/game-splits.test.cjs`): 8 pass, 0 fail.
- `npm run test:coverage` (core only): 96.66 % lines, 98.80 % branches, 91.36 % functions. Full-suite instrumentation (loaded modules only): 97.52 % lines, 91.71 % branches, 91.94 % functions.
- Browser probe at 1280x720 and 844x390 with zero console errors, screenshots under `screenshots/audit16/`.
- Live deploy: GitHub Pages hashes match with 0 mismatches; production Worker redeployed and checked for CSP `style-src` nonce and `/health`; Discord update posted.

### Still open

Real Discord sign-in/sign-out round-trip with the owner's account, two-device multiplayer, real-device touch feel, Safari/Firefox glass/bloom/fringe rendering, Android fullscreen/orientation lock and iPhone Safari remain external checks. Dead CSS cleanup waits for the owner's pending mockup work so the stylesheet is not touched twice.


## Round 19 (2026-12-30): passive boons, glass map and halved fringe

**Scope:** eight class-only passive boons (four homing projectiles, four damage zones), passive picker rows on the live `#upgrade` card, boss passive upgrades, the 640x360 full-range CRT glass displacement map (same `GLASS_K = 0.008` strength) and halved chromatic aberration (`FRINGE_MAX_SPLIT = 0.00075`, SVG scales ±0.96 at 1280, ±0.48 reduced motion).

**Audit round 1 findings fixed:**
- Passive boss kill inside `updatePassiveProjectiles` / zone tick no longer clears the fixed pools mid-iteration: `clearPassivesOnBossDeath` defers to `clearPassiveEffectsNow` at the end of `updatePassiveCombat` while `passiveTickActive`; `updatePassiveCombat` also stops and clears passive zones while the boss is dying. Browser probes confirmed Skald's Edge, Gungnir's Shade and Whirling Steel boss kills leave `passiveProjectiles = 0`, `passiveZones = 0`, `passiveProjPool = 1` with no duplicate or active object in the pool.
- Passive boss cards now carry `passive-card passive-upgrade`, the gold `PASSIVE` tag and stack numeral (`II`, `III`, ...) beside `UPGRADED`, and their plate detail no longer repeats a `NEXT STACK` prefix. At 844x390 the detail fits its box exactly (236/236 px) and rows match normal boss rows (70 px); desktop rows are 112 px.
- Zone art `drawPassiveZone` clips its ring, marks and interior shadow to the `ARENA` floor ellipse, so it never draws over the rim; projectiles already die when leaving `inArenaFloor`.
- Guest snapshot zone radius clamp raised from 420 to 4096 so high-stack host/guest zones match.

**Audit round 2:** re-ran the suite, complexity guard and a fresh Playwright probe of the passive boss cards and boss-kill lifecycle (Skald's Edge, Gungnir's Shade, Whirling Steel) at 844x390 and 1280x720. Result: **NOTHING LEFT TO IMPROVE**; the only remaining notes are pre-existing structural size/duplication in `js/game.js`/`js/art.js`.

**Checks:** `npm test` 481/481 pass; `node tests/complexity.test.cjs` passes; browser probes at 1280x720 and 844x390 confirmed passive picker/boss rows, in-flight projectiles and zone rings for all four classes, real click pick saving `skaldsEdge`, Gungnir's one extra pierce, zone tick damage and knockback, zone following the player, snapshot fields, reduced-motion fringe `0.48`, and zero console/page errors. Screenshots are in `screenshots/round19/`.

## Round 20 — pixel mockups, combat fixes, blood performance and playtest (2026-12-30)

Round 20 applied the three approved mockups (muted blood, VT323 everywhere, pixel boss titles) and six fixes on top of round 19 without removing passive boons, CRT/CA, arena art, tints, soft markers, the gold boss frame, enemy themes, picker lock, knockback, one-boon-per-stat, blood grid or settings.

### Changed

- **Muted blood:** `Art.BLOOD_SPLAT_PAL` and `BLOOD_COL` carry the exact foe/player and boss palettes from `BLOOD-MUTED.md`; grid (3 px), shape, sizes, fade life, pools (80 ground / 160 air) and BLOOD toggle are unchanged. Ground sprites are sized for the outer satellite specks (`2.96R` wide, `4.07R` tall in cells) so boss splats are not clipped.
- **VT323 everywhere:** `assets/fonts/` contains only `VT323-Regular.ttf`; CSS variables and native controls use the same stack, all canvas text uses `PIXEL_FONT`, and the unused decorative fonts/links were removed. Font credit and docs updated.
- **Pixel boss title card:** only `banner.type === 'intro'` banners whose kicker starts `BOSS ` use the cached 1280x180 pixel card; band, kicker/diamonds, title, divider and subtitle follow `BOSS-TITLES.md`, with the level band and no tilt. Timings, fade, slide and draw layer are unchanged; other banners keep the cloth tilt. At 844x390 the score plate and corner buttons step aside while the card is up.
- **Thinner Doomspire cracks:** fissure outline/glow/main/hot/branch widths are 8 / 26 / 3.4 / 1.4 / 1.5, with the same shapes and counts.
- **Knockback cancels regular enemy attacks:** enemy melee ground telegraphs are stored on `e.attackTg`; `cancelEnemyAttackOnKnockback` kills the pending telegraph, clears it, resets a windup/recover enemy to idle with `.22 s` stagger (`.28 s` with `knockStagger`) and resets its cooldown to the short `0.55 s` cancel value. Bosses are skipped. The host-side `hitEnemyWithMelee` path runs knockback before charged stagger, and passive knockback uses the same helper. PvP has no regular stage foes; the shared host-side helper is covered for host context.
- **Boss wave progression:** `Core.stageWaveTotal = min(32, min(32, 12 + 4*wave + cycleBonus + partyBonus) + bossIndex)`; each defeated boss adds exactly one foe to every later wave, capped at 32 per wave (audit round 22 corrected the earlier exponential total of up to 149 and live cap of 24). `stageLiveCap = min(15, 6 + bossIndex)`, opening = `min(liveCap, 3 + wave + extra + floor(boss/2))`; `stageWaveSpec(..., bossIndex)` returns `boss` and `liveCap`. Party scaling and boss 1 totals are unchanged. The presence Worker mirrors the same formula.
- **Player markers at the feet:** `drawPlayerAttack` translates to `(p.x, p.y)` before the floor squash; enemy and boss markers keep their anchors. Hit detection still uses the sprite middle, so reach is unchanged.
- **Blood frame time:** each ground mark stamps once into a per-slot cached sprite (`s._bloodSprite`) with ink-cropped blits, reused slot canvas, precomputed trig and `GROUND_BLOOD_STATE.rev` invalidation. Headless heavy-fight benchmark (160 active marks, post effects off, software rendering): before 2.85 fps / 333.0 ms mean / 466.7 ms max with 22 of 23 frames over 50 ms; after 54.76 fps / 18.18 ms mean / 33.4 ms max, 0 frames over 50 ms; blood-off baseline 52.9 fps. The test browser's fixed viewport and software GL prevent measuring hardware GPU frame time here.
- **Docs:** README, CREDITS, CHANGELOG, API, Architecture and presence README updated; the old test count (481) is now 492 and the API knockback/band descriptions match the code.

### Audit round 1 findings fixed

- Boss wave progression no longer plateaus at four players or later cycles (`min(32, base) + boss`); strict +1 per boss is tested for cycles 1–12, parties 1–4 and all three waves. Worker and score-cap tests updated (`runScoreCap(1,1,10,normal) = 117919475`, `runScoreCap(1,4,10,normal) = 282010246`).
- Cancelled attacks now set `cd = 0.55` instead of preserving a real 1.4–1.8 s attack cycle; the test starts from a real 1.8 s cooldown.
- Blood sprite bounds now include outer satellite specks.
- Docs: corrected `applyKnockbackStagger(target, st, isBoss)`, the boss band geometry (y158–334 ragged band, y322 red line), the wave formula, test count and frame-time wording; PvP coverage is described accurately (no stage enemies in duels).

### Playtest and balance (real Freebuff browser + required-size probes)

- **Environment:** the Freebuff browser panel's viewport is fixed at `544x659` (portrait, 16:9 letterboxed stage) with no resize control. Desktop `1280x720` and phone `844x390` were checked with Playwright probes/screenshots against the live and local site; the real browser was used for solo play, room creation/joining and match starts. Inactive Freebuff tabs are suspended by the panel, so a multi-tab fight cannot keep running once the panel switches tabs; sustained multiplayer needs a second real device/browser window.
- **Solo runs in the real browser:** fresh reload first; Halvar Easy idle death, then bot-assisted run reached 11/12 stage kills before dying on the last foe (score 7,242). Astrid Normal bot run cleared all 20 stage foes, took three wave boons (`spearGrove`, `ruin`, `gungnirsShade`) and reached boss 1 Skarn at 845/869 health with 82,612 score before falling. A 12-combination sample (all four classes × EASY/NORMAL/HARD, 26 s each) ran through the same real-browser input loop: every combination entered wave 2 alive with an applied boon except Sigrun HARD, which died at stage 11/12; Bjorn and Sigrun played through their class boons (`thirst`, `fury`, `emberAxeRing`) without errors. No unwinnable or trivial fight, dead boon, broken boon or runaway scaling appeared in these samples; HARD is clearly lethal to a non-dodging bot and EASY is forgiving. The bot does not dodge or block like a human, so this is a smoke-and-balance sample, not a human skill verdict.
- **Modes:** in the real Freebuff browser, PvE RAID (2 tabs) filled 2/4, started with 2 players and 4 opening enemies at a live cap of 6; PvP 1V1 (2 tabs) filled 2/2 and started with FIGHT; PvP 2V2 (4 tabs) filled 4/4, started and assigned Team A (ids 0,1) and Team B (ids 2,3); PvP 1V1V1V1 (4 tabs) filled 4/4, started with 4 players and no teams. The Playwright environment in the workspace could not complete PeerJS guest handshakes (sandbox WebRTC), so full-length multi-tab fights and 3–4 player PvE raids were not played to completion here; they remain covered by the existing host-authority, snapshot, mode and rematch tests and need two real devices for a live confirmation. Real Discord sign-in was not exercised (same external OAuth limitation as prior rounds).

### Checks

- `npm test`: 492/492 pass; `node tests/complexity.test.cjs`: pass.
- Real-browser localStorage restored to the original save and single run after testing; the live tab was reloaded to a clean main menu.
- Screenshots at 1280x720 and 844x390 are committed in `screenshots/round20/` (56 images: 8 menus, 10 boss titles, muted blood after, cracks before/after and close-ups, four class markers).

### Audit round 2

Re-ran the focused suites (`tests/round20.test.cjs`, `tests/round5-audit.test.cjs`, `tests/presence.test.cjs`, `tests/complexity.test.cjs`) 44/44 and confirmed the three code fixes plus corrected docs. Result: **NOTHING LEFT TO IMPROVE** for round-20 code. Remaining items are release mechanics (commit, Pages + Worker deploy, live-hash check, Discord post) and external human/two-device validation. `npm test` 492/492 pass and complexity guard pass after the fixes.


## Part AO — Audit round 7 (2026-12-31)

- **Dead code removed:** `maybeRespawnStageFoe`, `spawnStageReplacement`, `stageRespawnKind` and the unused `cancelBossTelegraphs` helper are gone from `js/game.js`. Kills only increment the wave kill count; the single `stageSpawnTick` timer feeds scheduled reinforcements and then the replacement quota at the wave gap. `killBoss` already clears projectiles, telegraphs and rings on death.
- **Named scale constant:** every scaling `0.85` in `js/game.js` is now the named `FIGHTER_SCALE = Core.FIGHTER_SCALE` (0.85); draw modules read `IB.Core.FIGHTER_SCALE` with the same fallback. The only remaining raw `0.85` is the unrelated alpha-step threshold.
- **Resources and guards:** stage spawns stay bounded by the live cap, quota and host/PvP/guest guard; particle, text, burst, afterimage, element patch, netFx and blood pools keep their existing fixed caps; Discord auth timers and listeners are cleared by `discordCleanup`; stage spawn timer idle ticks are covered by a perf guard.
- **Docs and tests:** README, AGENTS.md, `docs/API.md` and `docs/ARCHITECTURE.md` now describe the scale, timed replacement table, boss attack rule, entrance timing and synergies consistently. `tests/round7-audit.test.cjs` (5 tests) adds regressions; full suite 663 tests pass, complexity guard passes, `js/core.js` coverage 92.26 % lines / 97.95 % branches.


## Part AP — Respawn fill fix (2026-12-31)

- **Immediate cap fill:** `stageSpawnTick` in `js/game.js` no longer uses `game.stageSpawnT`, `stageSpawnGapNow` or a per-gap spawn. It loops while the arena is below the wave live cap and the shared reserve (`stageScheduledLeft + stageRespawnsLeft`) has enemies, spawning until every free slot is filled. One kill refills one slot on the next update; a multi-kill or wave start fills all open slots at once.
- **Timed pool folded in:** scheduled reinforcements and replacements remain part of the same fixed wave total and the same reserve, spent scheduled-first, but there is no separate timed clock anymore. Wave totals, live caps, safe placement planner, host-only multiplayer spawn guards, wave clear into the boon choice, boss waves and scaling are unchanged.
- **Tests and docs:** `tests/respawn-fill.test.cjs` (4 tests) covers cap 10 with 10 reserve, one-kill refill, three-kill burst, wave clear/boon and spawn safety; updated wave-pacing, fix-turn, round7-audit and round20 tests. README, AGENTS.md, `docs/API.md`, `docs/ARCHITECTURE.md` and CHANGELOG match the new rule. Full suite 667 tests pass and the complexity guard passes.


## Part AQ — Co-op join fix (2026-12-31)

- **Root cause:** a guest only sent `c: 1` from `flushGuestNeutralInput()` on `visibilitychange` or blur while `game.state === 'playing'`. A tab already hidden when the host pressed BEGIN THE RAID entered play without another visibility event and sent no input frames, so the host's 7 s `checkSilentCoopGuests()` kick removed it and the guest later showed `The host closed the raid.`.
- **Guest away flag:** `flushGuestNeutralInput()` now sends a neutral cancel packet in every guest state; `guestHandleSnap()` answers every snapshot with `guestSendAway()` while `detailDocHidden()`, including the snapshot that enters play while hidden; `guestNetTick()` sends cancel frames while hidden. `noteVisibleWake()` resets the silent clocks, keeps sent input acknowledged and sends a normal packet without `c` to clear the host away flag.
- **Host keep and hardened kick:** hidden/away guests (`entry.guestHidden`) and links closed by the peer are handled as before (closed links are removed at once); a visible co-op guest is only kicked after 30 s of active play with no traffic of any kind. `hostNetTick()` refreshes the guest clock outside active play and during the arena entrance, and `checkSilentCoopGuests()` skips entrance/away time. PvP keeps its 7 s rival timeout.
- **Tests and docs:** new `tests/coop-join-fix.test.cjs` (4 tests); updated `tests/round17-audit.test.cjs`. README, AGENTS.md, `docs/API.md`, `docs/ARCHITECTURE.md` and CHANGELOG updated. Full suite 671 tests pass and the complexity guard passes.

## Part AR — Audit round 22 balance and fairness (2026-12-31)

- **Wave growth:** the live code used exponential totals (`round(base × 1.25^b)` up to 240/149) and a live cap of 24 while the round-20 notes and the requested rule said one extra enemy per defeated boss, 32 per wave and 15 on screen. Fixed in `js/core.js` and mirrored in `presence/worker.js`: live cap `min(15, 6 + b)`, total `min(32, base + b)`, replacements `min(total − opening, 7 + extra + b)`; boss 10 solo wave totals go from 89 (normal) / 149 (final) to 21 / 29 (final 29) and no wave spawns past total.
- **Boss chase speed:** `b.speedMul` was computed and stored but never read; `idleBossSpeed` used only `b.diffMoveMul`, so order, cycle and boon speed steps never moved the boss. It now uses `b.speedMul || BOSS_SPEED_TUNE × b.diffMoveMul` once, so boss 10 normal chase is +28.8% over the old value and Hard keeps 1.12x once.
- **Arena edge:** `guestMoveLocal` used a rectangle and `applySnapPlayerMotion` clamped to the screen box; both now use `Core.clampToArenaFloor(..., 22, ARENA)`, and the helper pulls 1e-9 inside so the same-frame `inArenaFloor` check passes.
- **Class-only audit:** all 10 element runes are common to every class with class-agnostic effects; the 8 passive Arts and 5 named Temper synergies are class-exclusive by design (reported, not changed).
- **Security:** save loading and score paths rechecked: `cleanRun`, `loadBest`, `parseSave`, `cleanParty`, escaped innerHTML and URL use unchanged; `saveBest` now clamps to 0..1e9 before writing. Presence/worker not redeployed.
- **Tests:** `tests/audit-round22.test.cjs` (6 tests) plus updated wave/Worker/respawn/score-cap tests. Full suite, coverage, complexity, game-splits and art-splits guards pass.

## Part AS — Audit round 23 full-run HUD fixes (2026-12-31)

- **Live full solo run:** Halvar on Easy with CRT off (normal Settings option; headless software GL runs ~20 FPS with CRT post effects, ~60 FPS with CRT off). Normal keyboard controls only (`W/A/S/D`, `J` taps, `Space` dash) and card clicks; no runtime state changes. The run finished all 10 bosses through Nidhogg phase 2 at 12:06 game time / 15:32 wall, 39 single boon picks (30 wave + 9 boss, no repeated picker), 11,612,278 score, then opened the board. Local audit board mode (`?board=local`) was used because no Discord sign-in was available; the row showed `YOUR RUN` with all 10 bosses. Wave starts were immediate on the same arena; wave I after a boss reward on a new arena starts as soon as the arena entrance ends (existing tested entrance rule). No slow-down over time beyond picker/transition pauses.
- **HUD BEST clipping and phone score ellipsis:** with a 1e9 best, `#bestNum` did not shrink and `.score-meta` overflowed its plate (264/238 desktop, 211/185 phone), clipping the HARD chip. `syncHudScores()` now sets `--best-scale` from `scoreFitScale(btxt)`; desktop and phone `.best-row .best-val` multiply their font-size by it. The same probe showed the phone `#scoreNum` ellipsized `1,000,000,000` (scroll 104 / client 103). `scoreFitScale(txt)` now uses `7.5 / len` instead of `8.2 / len`, so 7+ digit values fit the phone box and shorter values keep full size. Re-probe showed equal scroll/client widths, no ellipsis, and the difficulty chip inside the viewport at both sizes.
- **Fractional max health:** `BOON_UPGRADE_EFFECTS.vigor` adds `60 * g` with fractional `g = 1.16^(n-1)`, so the HUD showed long decimals (`311/311.0204994559999`, `412/411.7048935188725`). `statsFor()` now rounds `st.hp` before return, so all `100 + p.stats.hp` max-HP paths stay integer.
- **Tests and docs:** `tests/audit-round23.test.cjs` (2 tests) covers `scoreFitScale`/`--best-scale` and integer Vigor max health; `tests/round15-final.test.cjs` HUD CSS match updated. Full suite 754 tests pass; coverage 93.29 % lines / 95.76 % branches / 80.40 % functions; complexity, game-splits and art-splits guards pass. README, docs/API.md, docs/ARCHITECTURE.md and CHANGELOG updated.

## Part AT — Audit round 24 soak and multiplayer resilience (2026-12-31)

- **Live soak:** one live page played 20:00 of accumulated game time (25:24 wall; two full cycles plus 27 s into cycle 3, 49 upgrades and 18 boon upgrades, score 5,284,662 at the end), across every arena and multiple bosses of game time (Halvar / Easy, CRT off, normal controls) through two cycles, every arena and multiple bosses. Heap 7.78 → 13.69 → 17.15 MB; canvas 3.52 MB, 1 canvas; app event listeners 149 → 149 → 149; timeouts 1 → 1 → 1; intervals 0 → 0 → 0; active audio sources 2 → 3 → 4, gains 6 → 7 → 8; particle/text/netFx/burst/element-patch/teleport arrays stayed capped; frame avg 89.07 → 108.33 → 80.74 ms in headless SwiftShader (start/middle samples overlapped a concurrent local two-window probe). No JS or canvas leak, unbounded array, retained timer, listener growth or audio node build-up was found.
- **Real co-op bug fixed:** in the earlier live two-window run a dead guest was still in the part 48 s after its page closed, because `hostNetTick()` called `refreshHostPeerSeen()` (reset `lastSeen = now`) on every upgrade picker tick; quick waves kept resetting the 30 s active-play silence clock. `refreshHostPeerSeen(now, pause)` with `pause = true` now shifts `lastSeen` by idle delta only (`net.peerHoldAt`), `coopEntranceClock()` uses the pause, `finishUpgradePhase()` resets only PvP rivals, and active ticks clear the hold. A silent guest now drops after 30 s of total active play even across pickers; idle time still never counts. `hostUpgradeAutoPick(now)` extracted from `hostNetTick()` keeps complexity under 10 decisions.
- **Two-window session proof:** fixed build local probe passed all 10 checks: lobby 2 players; guest reload mid-run sees state and no duplicate; dead guest removed 30015 ms (state playing, 1 player, 0 conns); join after first boss (host round 1 time 241) sees 2 players; host reload returns guest to menu `The host closed the raid.`; guest offline returns to menu with the offline notice while host stays playing alone; rejoin gives 2 unique players with matching score/round and mirrored movement (guest x 470→366, host sees 366); end records 1 host run, 0 guest runs, host board 1 row, guest board 0 rows, guest button disabled `WAITING FOR HOST`; zero unexpected errors.
- **Security:** save loading clamping/capping/filtering, score clamp 0..1e9, run id/name/party sanitising, 4-6 char uppercase alphanumeric room codes, escaped roster/party/ledger HTML and safe colours all rechecked with no new unsafe sink. Presence Worker untouched.
- **Tests and docs:** `tests/audit-round24.test.cjs` (6 tests) plus updated round14/16/17/picker tests and load lists; full suite 760 pass, core coverage 93.29 / 95.76 / 80.40 %, complexity and split guards pass. README, AGENTS, CHANGELOG, docs/API and docs/ARCHITECTURE updated.

