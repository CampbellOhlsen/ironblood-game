# IRONBLOOD — Code Review and Quality Plan

Review date: 2026-12-27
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
| F13 | M | `updatePlayer`, `updateBoss`, `updateEnemies`, `applySnapshot`, `onKeyDown`, `syncHud`, `onHostData`, `bindEvents`, `renderUpgradeScreen` | Decision counts above 10: the largest are `applySnapshot` (~118), `bindEvents` (~101), `onKeyDown` (~74), `updatePlayer` (~68) | Extract helpers where safe without changing rules (stage 4) |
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
| `bindEvents` | 101 | 189 | Many independent listener wirings |
| `onKeyDown` | 74 | 62 | Keyboard state machine |
| `updatePlayer` | 68 | 141 | Input, charge, block, dash, attack states |
| `onHostData` | 57 | 89 | Join/name/input/pick/bye handling |
| `syncHud` | 53 | 115 | Cached DOM sync |
| `buildSnapshot` | 51 | 56 | Wire format definition |
| `renderUpgradeScreen` | 49 | 67 | Upgrade cards markup |
| `guestLocalUpdate` | 44 | 57 | Guest prediction |
| `updateBoss` | 42 | 91 | Boss state machine |

69 of 312 functions have a heuristic count above 10. Most are dispatch-style
code, so stage 4 extracts only pure, low-risk helpers (see section 10).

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

- Large dispatch functions in `js/game.js` (`updateGame`, `applySnapshot`,
  `onKeyDown`, `bindEvents`) still exceed the 10-decision target by design:
  they are the game's rule table and event map. Low-risk helpers were
  extracted; further splitting needs gameplay regression checks beyond this
  pass and is listed as follow-up work.
- Art-only modules (`js/art.js`, `js/bossart.js`, `js/arenaart.js`,
  `js/fxart.js`, `js/sprites.js`, `js/enemyart.js`) were reviewed for
  structure and resource use but not reformatted, to keep visuals identical.
- Asset build Python tools (`tools/build_*.py`) keep their original style:
  PEP 8 is out of scope for this JavaScript pass.
- No CSP header is set by the repo (GitHub Pages default); OWASP review found
  no injection sinks, no secrets and one pinned vendored dependency.
