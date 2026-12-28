# IRONBLOOD — Code Review and Quality Plan

Review date: 2026-12-27 (follow-up changes 2026-12-28 are listed in
[CHANGELOG.md](../CHANGELOG.md): charge tint and ready window, real enemy shot
sprites, head-first sky rain, dash attack rule, button icons, Skarn spawn
sprites, scrollable Saga Complete/ledger cards with Quit, guest snapshot list
pooling, six legacy function rewrites, the presence Worker tests, Part E:
charge glow rework, Sigrún double-bit axe, block ring and F4 developer panel,
and Part F: the leaderboard keeps every finished run with a virtualized board).
Part F at the end of this file records the latest state; earlier Part A/B/C/D/E
tables are kept as their original baselines.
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
| `js/art.js` | 4267 | Canvas backdrop, weather, fighters (vector fallback + sprites), FX |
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
| `ironblood.runs.v1` | finished runs for the local leaderboard (the Part A baseline stored the last 50; uncapped since 2026-12-28, see Part F) |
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

### Live verification

The first GitHub Pages deploy was `98e5874` (tree `31206b1`); live SHA-256
matched local files for all 17 checked game files (`index.html`, `style.css`,
`js/settings.js`, `js/devpanel.js`, `js/game.js`, `js/core.js`, `js/art.js`,
`js/sprites.js`, `js/fxart.js`, `js/enemyart.js`, `js/presence.js`,
`assets/sprites/sigrun.png` double-bit `1147a1e6...`, `assets/classes/sigrun.png`,
the three axe boon icons and `assets/sprites/sigrun_sword_base.png`).

After the single audit pass and its fixes, the final code deploy is
`1da44d0` (tree `da7d1a3`, identical to local commit `fc05b0f`'s tree). With a
cache-busting query, live SHA-256 matched local files for all 15 files changed
since the first deploy: `js/art.js`, `js/devpanel.js`, `js/game.js`,
`js/settings.js`, `js/sprites.js`, `tests/settings.test.cjs`, `tests/ui.test.cjs`,
`README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `CREDITS.md`, `docs/API.md`,
`docs/ARCHITECTURE.md`, `docs/CODE-REVIEW.md` and
`assets/icons/licenses/SOURCES.md`; the other 17 game files are unchanged. Zero
console or page errors on `https://campbellohlsen.github.io/ironblood-game/`
at 1280×720 desktop and 844×390 phone landscape/touch:

- Entered name `RUNE`, F4: `IB.DevPanel.isBuilt() === false`, `isOpen() ===
  false`, no `#devPanel` DOM, no hint, no reload. With name `Cam` on the menu,
  F4 opened the panel; editing the name field to `RUNE` closed it
  (`hidden: true`, `isOpen() === false`) and F4 afterwards stayed closed; with
  the name back at `Cam`, Sigrún was selected and started.
- Sigrún live: `weapon: "axe"`, `charge.orbSize: 0`, 53 settings definitions,
  `IB.Art.drawPlayerShield` undefined, goal aim reticle at `#ffffff` (auto =
  weapon colour); hold J reached part charge (`k: 0.57`) and full charge
  (`ready: true`, `k: 1`), release produced the charged hit (`charge: 2`).
  Right mouse (desktop) and BLOCK (phone) set `blocking: true` then `false`.
- Phone live: full charge via STRIKE showed `orb: 0` and 5 weapon-colour ember
  particles, release produced the charged hit (`charge: 2`).
- Final F4 panel live: 53 controls and 53 value readouts on desktop and phone;
  desktop panel 430×720, scrollHeight 3656; phone panel 420×390 inside the
  844×390 viewport, scrollHeight 3291, scrolled to the bottom (`scrollTop`
  2901 = max). Changing `markers.aimColor` to `#ff33aa` updated `IB.Tune`,
  `#devJson` and localStorage to the exact changed-only JSON; Reset restored
  `#ffffff`, readout `#ffffff · auto` and `{}` in storage/JSON. Changing
  `charge.orbSize` to `1.25` on phone updated Tune and the exact JSON
  (`{ "charge.orbSize": { "default": 0, "value": 1.25 } }`), Reset restored 0.
  F4 closed the panel, hid it and resumed play; navigation entries stayed 1
  (no reload).
- Audit-fix runtime checks live: `startRound(0, true)` with
  `fx.levelUpColor: #ff00ff` emitted 34 particles including `#ff00ff`;
  `spawnDeathBurst` with `fx.deathBurstColor: #00ff00` emitted `#00ff00`
  particles (separate from level-up keys). At a frozen warning flash, canvas
  mean luminance around the player was 50.07 / 54.61 / 55.64 for
  `charge.flashStrength` 0 / 1 / 2 on live. Local browser checks in the same
  committed files confirmed: `fx.trailSize` 1 draws the attack trail and 0
  hides it (large pixel difference, no canvas error); the aim reticle ring is
  visible ahead of the player and changes to cyan with `markers.aimColor:
  #00e5ff`; the block ring is clear on Sigrún at desktop and phone on all five
  arena floors (Ashen Pit, Frostfjord, Drowned Deep, Doomspire, Storm-Howe);
  the raise to `dist = 150` keeps the reticle off the player's body.
- Earlier local preview checks (same code paths, before the audit fixes):
  full F4 panel flow (live tint/slider changes, pause freeze during W/J hold,
  slider drag not attacking, reset, clipboard, 143-byte download JSON),
  full-charge particles on desktop/phone, every Sigrún frame, and blocking
  with the ring on Bjorn, Halvar, Astrið and Sigrún on both desktop and phone
  with zero errors. No online co-op/PvP smoke was rerun in this follow-up;
  those checks remain from the previous pass and the wire format is unchanged.
- Screenshots: `shots/20-sigrun-class-menu-desktop.png`,
  `shots/23-sigrun-upgrade-desktop.png`, `shots/24-sigrun-battle-desktop.png`,
  `shots/sigrun-double-axe-contact-sheet.png`,
  `shots/31-charge-part-desktop.png`, `shots/32-charge-full-desktop.png`,
  `shots/51-charge-part-phone.png`, `shots/52-charge-full-phone.png`,
  `shots/33-block-before-desktop.png`, `shots/34-block-after-desktop.png`,
  `shots/53-block-before-phone.png`, `shots/54-block-after-phone.png`,
  `shots/block-all-classes-review.png`, `shots/block-all-arenas-review.png`,
  `shots/block-arena-desktop-0..4.png`, `shots/block-arena-phone-0..4.png`,
  `shots/70-aim-marker-default.png`, `shots/71-aim-marker-cyan.png`,
  `shots/72-flash-0.png`, `shots/72-flash-1.png`, `shots/72-flash-2.png`,
  `shots/75-trail-1.png`, `shots/75-trail-0.png`,
  `shots/41-dev-panel-desktop.png`, `shots/42-dev-panel-top-desktop.png`,
  `shots/55-dev-panel-phone.png`, `shots/56-dev-panel-phone-bottom.png`,
  `shots/62-live-dev-desktop.png`, `shots/63-live-dev-phone.png`,
  `shots/63b-live-dev-phone-bottom.png`, `shots/64-live-aim-marker.png`,
  `shots/66-live-block-phone.png`, `shots/67-live-charge-full-phone.png`.


---

## Part F. 2026-12-28 leaderboard: every score of every player

Baseline: `b663147` (after Part E docs). Code commits: `bf2a4f8` (uncapped
store and virtualized board) and `fe31189` (first-paint fix and regression
tests after the single audit pass).

### Limit trace (client, API/Worker, store, per-player)

| Layer | Finding | Action |
|---|---|---|
| Client display (`js/game.js`) | `openLeaderboard` passed `RUNS_MAX` to `leaderboardRunNote`; the note had a `THIS RUN DID NOT REACH THE TOP 50` branch | Removed; the board receives all sorted rows and the note is `Core.leaderboardRunNote(rows, highlightId)` |
| Client storage (`js/game.js`) | `const RUNS_MAX = 50`; `loadRuns()` and `saveRuns()` both ended with `.slice(0, RUNS_MAX)` | Removed the constant and both slices; `loadRuns()` returns `sortRuns(out)` and `saveRuns()` writes `JSON.stringify(sortRuns(list))` |
| Data store / per-player | `ironblood.runs.v1` in browser localStorage; `recordRun()` appends one cleaned row per finished run across all player names (not one best row per player); host co-op raids are one row with optional `party`; guests do not write | Kept every run. No per-player best-only store exists. Browser localStorage quota is the only remaining limit; a refused write keeps the old list and returns `false` |
| API / Worker | No leaderboard endpoint or server storage. `presence/worker.js` + D1 count live players only; PvP duels never write runs | No change |
| Unrelated damage board | `sanitizeBoard()` in `js/game.js` bounds co-op end-of-run damage-board rows to 64 for the SAGA SUMMARY wire data; it is not the leaderboard | Left unchanged |

### Changes

- `js/core.js`: `leaderboardRunNote(rows, highlightId)` checks only whether the
  highlighted run is in `rows` (`YOUR RUN IS MARKED BELOW`) and otherwise says
  `THIS RUN COULD NOT BE SAVED ON THIS DEVICE`; a third argument is ignored.
- `js/game.js`: removed `RUNS_MAX`; long boards paint a virtual window in
  `renderRunBoard()` / `paintRunBoardWindow()`. `LB_ROWS_OVERSCAN = 16` rows
  sit around the visible range, `LB_ROWS_KEEP = 4` rows near an edge trigger
  a recenter, and `rowHeightProbe()` measures solo and party shapes (2–4
  members) offscreen. `buildRunOffsets()` + `runRowIndexAt()` give exact
  top/bottom padding for the full scroll height. Scroll, window resize and
  `document.fonts.ready` callbacks run once per animation frame; `stopRunBoardRender()`
  clears state and padding on close. `openLeaderboard()` resets the scroll
  position before rendering. The first paint repeats until the grown scroll
  port is covered (large desktop viewports). `runRowHtml()` adds `.odd` from
  whole-list rank parity plus `aria-posinset`/`aria-setsize`.
- `style.css`: `.lb-entry.odd` replaces `:nth-child(odd)`; `.lb-head` stays
  sticky at the scroll-port top (desktop and phone max-height 470 rule).
- `index.html`: the note reads “Saved in this browser only. Every finished run
  is listed; the board is not shared between devices.”
- Tests/docs: `tests/leaderboard.test.cjs` (new, 5 tests) with real store
  snippets, virtual-window renderer tests, growing-port first paint and resize
  cancellation; `tests/core.test.cjs` long-list note test; `tests/ui.test.cjs`
  static checks for no cap/top-50 text, virtual-window helpers, listeners,
  sticky header and parity class; README, CHANGELOG, CONTRIBUTING, API,
  ARCHITECTURE and this Part F.

### Tests and coverage

- `npm test`: **165 tests pass, 0 fail** — core 73, perf 6, presence 12,
  UI 50, refactor 8, settings 11, leaderboard 5.
- `npm run test:coverage`: `js/core.js` 100 % lines, 94.76 % branches,
  100 % functions.
- Static security/style scan: no `RUNS_MAX`, `TOP 50` or `nth-child(odd)` left
  in `js/`, `index.html`, `style.css` or tests except the negative assertions;
  no `Campbell` or `Ohlsen` in `index.html`, `style.css`, `js/` or `tests/`.

### Local browser verification (Chromium, clean console)

- **Desktop 1280×720, 160 runs / 7 player names:** initial window 21 rows
  (later windows 15–50 rows in the DOM), every rank 1–160 reachable, order and
  scores unchanged, co-op WARBAND party rows and member damage shown, lowest
  score `8,212` at rank 160 visible at the bottom, sticky header `top = 0`,
  header/row column alignment diff 0 for all 8 columns, action buttons visible,
  no document or scroll-port overflow.
- **Real save flow:** `recordRun` with a low score added run 161 (stored 161,
  rank 161 marked, visible at the bottom, note `YOUR RUN IS MARKED BELOW`, no
  top-50 text). With `Storage.prototype.setItem` throwing, `recordRun` still
  returned the run, the old 161 rows stayed intact (top score 30,000), and the
  victory note read `THIS RUN COULD NOT BE SAVED ON THIS DEVICE`.
- **Desktop 3000 runs:** first paint 0 long tasks, initial DOM 21 rows after
  the first-paint loop, total height 96,565.19 px for 3000 mixed rows; wheel
  scroll 70 steps stayed smooth (median 16.7 ms, p95 33.4 ms, 0 long tasks),
  DOM 21–56 rows; jumps to 50 %, bottom and top painted covered windows;
  bottom showed rank 3000 (`267,202`) visible with `paddingBottom: 0px`.
  Resize 1280→960 recomputed offsets with diff 0, alignment 0 for all
  columns, and rank 3000 still visible at the bottom.
- **Large viewports (after the audit fix):** 2560×1440 with 30 runs painted
  all 30 rows with `paddingBottom: 0px` and no scroll needed; 31 runs painted
  all 31; 3000 runs painted 56 rows covering visible ranks 1–40; 160 runs
  painted 54 rows covering visible ranks 1–38 and reached rank 160 at the
  bottom. 1920×1080 with 3000 runs painted 46 rows covering visible ranks
  1–30. Header/row alignment 0, sticky header `top = 0`, no overflow.
- **Phone 844×390 touch, 160 runs:** card 666×374 at (89, 8); initial window
  19 rows; real touch swipes (touchStart/touchMove/touchEnd) moved the board
  to `scrollTop 153` with visible rank 5, then `scrollTop 768`; bottom showed
  rank 160 visible, sticky header `top = 0`, alignment 0, no horizontal or
  document overflow, zero errors. (Playwright `Input.synthesizeScrollGesture`
  did not scroll in this headless setup, so touch events were sent directly.)

### Single audit pass and fixes

One audit pass reviewed `bf2a4f8`. It found one correctness bug: the first
paint read the empty board's collapsed scroll-port height, so on 2560×1440
with 26–31 runs the lowest rows were never painted and could not be reached
(no scroll existed), and taller lists left a blank area under row 25 until
the first scroll. Fixed in `fe31189` by repainting until the grown scroll port
is covered; a regression test simulates a port growing 124→1223 px (30-row
board all painted, 600-row window covers the grown viewport plus overscan)
and tests resize repaint/cancellation and party-size 3/4 probe heights. The
audit also noted missing Part F docs and the historical “last 50” line; both
are addressed here. Suggested refactors (extracting the virtualizer into its
own module, reducing fake-DOM test scaffolding) were left as follow-ups to
keep this pass scoped; the existing helpers are single-purpose and tested.

### Deployment and live verification

- Local commits: `bf2a4f8`, `fe31189` and `995db68` (docs); local HEAD tree
  `797542ee695ab14d8560bb06a76fc83eff05d597`.
- GitHub Pages deploy: remote `main` commit
  `3944ff694da41497b06460b8c379a79c5ac76a37` (tree identical to local HEAD,
  parent `5cefe71fc84ea672e7b08f3f9c45492525e7e9e8`), built at
  2026-12-28T14:37:55Z. The remote tree has 188 files and 24 directories with
  all base blobs present (no missing assets). Cache-busted live SHA-256 matched
  local files for `js/game.js`, `js/core.js`, `style.css`, `index.html`,
  `tests/leaderboard.test.cjs`, `tests/ui.test.cjs`, `docs/CODE-REVIEW.md` and
  `README.md`; spot checks of `js/audio.js`, `js/settings.js`,
  `js/devpanel.js`, `js/vendor/peerjs.min.js`, `assets/classes/sigrun.png`
  and `presence/worker.js` were 200 with matching hashes.
- **Live desktop** `https://campbellohlsen.github.io/ironblood-game/`
  1280×720, 160 runs / 7 names: `LB_ROWS_OVERSCAN === 16`,
  `LB_ROWS_KEEP === 4`, new note text; initial window 21 rows (visible rank 1),
  mid-scroll window 50 rows at `scrollTop 1200` (visible rank 34, sticky header
  `top = 0`), bottom window 29 rows at `scrollTop 4997` with rank 160
  (`8,212`) visible, `aria-posinset` 160, `aria-setsize` 160,
  `paddingBottom: 0px`, order intact, no `TOP 50` text, alignment diff 0 for
  all 8 columns, actions visible, no document or scroll-port overflow.
  `recordRun` with score 5 added run 161: stored 161, rank 161 marked and
  visible at the bottom, victory note `YOUR RUN IS MARKED BELOW`. Zero console
  errors, zero page errors, zero failed requests.
- **Live phone** 844×390 touch, 160 runs: top visible rank 1 with 19 DOM rows;
  real touch swipes moved to `scrollTop 153` with visible rank 5 and sticky
  header `top = 0`; bottom at `scrollTop 4852` (max) showed rank 160 (`8,212`)
  visible, `paddingBottom: 0px`, alignment 0 on all 8 columns, actions visible,
  no document or scroll-port overflow. Zero errors and zero failed requests.
- **Live 3000 runs desktop:** stored 3000, total height 102,650.59 px (party
  rows every 19 entries), first paint 23.8 ms synchronous, 21 DOM rows covering
  the visible ranks, 0 long tasks; 50 wheel steps gave median 16.7 ms, p95
  16.8 ms, max 50.1 ms, 23/500 frames over 25 ms, 0 long tasks, DOM 50 rows at
  `scrollTop 15000` (ranks 417–466); bottom at max `scrollTop 102196` showed
  rank 3000 visible with sticky header `top = 0` and `paddingBottom: 0px`.
  Zero errors and zero failed requests.
- **Live large viewports:** 2560×1440 with 30 runs painted all 30 rows
  (ranks 1–30, `paddingBottom: 0px`); 31 runs painted all 31; 3000 runs
  painted 54 DOM rows covering visible ranks 1–38 (`paddingBottom: 102941px`).
  Zero page errors. This confirms the audit fix on the deployed site.
- **Live screenshots:** `shots/87-live-leaderboard-desktop.png` (top),
  `shots/88-live-leaderboard-sticky-desktop.png` (mid scroll),
  `shots/89-live-leaderboard-desktop-bottom.png` (rank 160),
  `shots/90-live-leaderboard-phone.png` (top),
  `shots/91-live-leaderboard-phone-sticky.png` (touch scrolled),
  `shots/92-live-leaderboard-phone-bottom.png` (rank 160),
  `shots/93-live-leaderboard-3000-bottom.png` (rank 3000). All were viewed.
- This Part F update was published in a docs-only follow-up commit after the
  code deploy; its live SHA-256 was rechecked against the local file.
