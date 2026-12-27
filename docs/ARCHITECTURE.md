# IRONBLOOD Architecture

IRONBLOOD is a static HTML5 canvas game: one page, plain scripts, no build
step, no runtime dependencies except the vendored PeerJS client for co-op.
This document explains how the pieces fit together, where state lives, and
which rules apply when you change the code.

## 1. Runtime shape

```
index.html
  ├─ style.css                 page, HUD and menu styles
  ├─ Google Fonts              display + body fonts (graceful fallback)
  └─ <script> in load order:
       1. js/namefilter.js    window.IBNameFilter  (blocked-name check)
       2. js/core.js          window.IB.Core       (pure rules, also CommonJS)
       3. js/vendor/peerjs.min.js                  (co-op transport, MIT)
       4. js/enemysprites.js  window.IB.EnemySpritesData (generated data)
       5. js/sprites.js       window.IB.Sprites    (sprite sheets + animator)
       6. js/fxart.js         window.IB.BossFx     (pixel FX strips)
       7. js/enemyart.js      window.IB.EnemyArt   (stage foes, pickups)
       8. js/bossart.js       window.IB.BossArt    (boss body art)
       9. js/arenaart.js      window.IB.ArenaArt   (arenas, weather)
      10. js/art.js           window.IB.Art / IB.Draw (characters, markers, HUD art)
      11. js/audio.js         window.IB.Audio      (Web Audio sound + music)
      12. js/game.js          simulation, input, UI, co-op, save
```

`js/art.js` must load after the art modules because it reads `IB.BossFx`,
`IB.Sprites` and `IB.ArenaArt` at draw time. `js/game.js` loads last and
expects `IB.Core` to exist.

## 2. Module dependency graph

```
                 ┌──────────────────────┐
                 │       game.js        │  loop, rules, input, DOM, co-op
                 └──┬───┬───┬───┬───┬───┘
        ┌───────────┘   │   │   │   └────────────┐
        ▼               ▼   ▼   ▼                ▼
   IB.Core          IB.Art IB.Audio IB.EnemyArt  IB.BossFx
   (pure rules)        │               │              │
                       ▼               ▼              ▼
                    IB.Sprites    IB.EnemySpritesData IB.Draw helpers
                       │
                       ▼
                  IB.ArenaArt / IB.BossArt / IB.BossFx
                  (draw-only modules, no game state)

   IBNameFilter  ◄── used by game.js and core.js callers for name checks
   PeerJS (vendor) ◄── used by game.js co-op section
```

Rules:
- Dependencies point one way: `game.js` → `IB.*` modules. No module reads
  globals from `game.js`.
- Draw modules never mutate gameplay state. They read an entity and a `time`
  value and paint.
- `IB.Core` has no browser dependencies and is the only file loaded by Node
  tests.

## 3. Game loop

`game.js` runs one `requestAnimationFrame` loop (`frame(now)`):

```
frame(now)
  ├─ dt = clamp((now - last)/1000, 0, 0.05)     (STEP fixed at 1/60 for physics)
  ├─ if host or solo:  updateGame(dt)
  │     ├─ step timers, cooldowns, status flashes
  │     ├─ local input → player intent (solo/host) or apply guest inputs (host)
  │     ├─ players: movement, dash, block, charge, attack, stamina, damage
  │     ├─ stage foes: spawn-in, chase, windup, strike, recover, death
  │     ├─ boss: intro, attack selection, telegraphs, active hit checks, phase 2
  │     ├─ projectiles, pickups, rings, bursts, particles, floating text
  │     ├─ hit shapes: inCircle / inLine / inCone / inRing (IB.Core)
  │     ├─ stage clear → boss spawn; boss dead → upgrade phase or cycle end
  │     └─ host: buildSnapshot() → netSend(snapshot) every SNAP_MS
  ├─ if guest: apply latest snapshot from host (applySnapshot)
  ├─ syncHud()                                  (DOM writes only on change)
  └─ render()                                   (canvas draw, depth-sorted)
```

Physics uses `STEP = 1/60`, clamps `dt` to 50 ms to survive tab switches, and
caps boss attack starts at one per `attackGap` (1.7–2.6 s by difficulty,
never under 1.5 s).

## 4. Game state machine

`game.state` drives which overlay is visible and which loop branch runs:

```
          ┌──────────┐  start solo / host       ┌────────────┐
          │  'menu'  ├─────────────────────────►│  'lobby'   │ (co-op host)
          └────┬─────┘                          └─────┬──────┘
               │ guest joined / solo start            │ host starts
               ▼                                       ▼
          ┌──────────────────────────────────────────────────┐
          │                    'playing'                     │
          │  stage foes ──clear──► boss intro ──► boss fight  │
          └───────┬───────────────────────┬──────────────────┘
                  │ boss dead             │ all players dead
                  ▼                       ▼
          ┌───────────────┐        ┌────────────┐
          │  'upgrade'    │        │  'ended'   │
          │ 3 boon cards  │        │ results    │
          └───────┬───────┘        └─────┬──────┘
                  │ pick              │ play again / menu
                  ▼                   ▼
          next stage/boss/cycle   'playing' or 'menu'

  'paused' overlays 'playing' (Esc / P). Resuming returns to the same state.
```

Pausing is a flag (`game.paused`) plus a `'paused'` state for input routing;
the simulation does not advance while paused.

## 5. Co-op model (host-authoritative)

One player is the host and owns the whole simulation. Guests send input
packets; the host sends full snapshots. This removes lockstep drift and keeps
one source of truth for damage, pickups and boss phases.

```
   GUEST                              HOST
     │  input {seq, mx, my, atk, ...}   │
     ├─────────────────────────────────►│  applyGuestInput(netId, input)
     │                                  │  updateGame(dt)
     │                                  │  buildSnapshot()
     │  snapshot every SNAP_MS (50 ms)  │
     │◄─────────────────────────────────┤  netSend(JSON)
     │  applySnapshot(snap)             │
     │  render()                        │  render()
     │                                  │
     │  guest events (fx: hit, death)   │
     ├─────────────────────────────────►│  netFx queue → snapshot.fx
```

Timeline and teardown rules:
- Room codes are 6 characters, normalised by `IB.Core.normalizeRoomCode`.
- `net.conn` / `net.peer` are dropped through `disposePeer()` (removes
  listeners, then destroys) so stale events cannot fire after a retry or a
  return to the menu.
- Every timer (`net.retryTimer`, `net.timeoutTimer`, `copyLinkTimer`) is a
  named field and is cleared on teardown. `pagehide` sends `bye` and calls
  `destroyPeer()`.
- Host validates guest names with `IBNameFilter.isAllowed` and clamps every
  wire value on receive; guest re-validates what it renders (all names go
  through `escapeHtml` or `textContent`).
- Snapshot format is defined in `buildSnapshot()` via `snapEnemy`,
  `snapPlayer`, `snapBoss`, `snapTelegraph`, `snapRing`, `snapProjectile`,
  `snapPickup`, `snapBurst`, `snapText` (see `docs/API.md`).

## 6. Data structures and memory

- **Players** (`players[]`, 1–4): plain objects with runtime fields plus
  `upgrades[]` (ids), `slot`, `netId`, `isLocal`.
- **Enemies** (`enemies[]`), **projectiles**, **telegraphs**, **rings**,
  **pickups**, **bursts**, **texts**, **afterimages**, **particles**: plain
  arrays of plain objects.
- **Hot-path collections** remove items by in-place compaction (write index +
  `length = n`) or swap-pop, never by allocating a filtered array each frame.
- **Rule tables** are constants: `BOON_POOLS`, `BOON_SCALE`, `UPGRADES`,
  `BOSSES`, `ARENAS`, `DIFFICULTIES`, `ENEMY_BASE`.
- **Scratch objects** are reused between frames: `drawList`, `labelOptsOn`,
  `labelOptsOff`, `PARTICLE_DEFAULTS`, `BLOOD_POOL`.
- **HUD** is cached behind `hudCache` string/number keys (`partyKeyOf()` builds
  the party key without allocating an array). A frame with no changes performs
  zero DOM writes.
- **Save data** lives in `localStorage`: `ironblood.save.v2` (saga save),
  `ironblood.best` (best score) and `ironblood.runs.v1` (leaderboard, capped
  and sorted by `IB.Core.sortRuns`: score desc, newest first, id).
- **Audio** nodes are short-lived Web Audio nodes created per sound; music
  tracks cross-fade and the outgoing source is stopped.

## 7. Rendering pipeline

`render()` draws in this order (all on one canvas, logical 1280×720 scaled
by DPR):

1. `Art.drawBackdrop` (arena) and `Art.drawGroundFx`
2. `Art.drawBlood` (pooled drops under everything)
3. Ground markers: `Art.drawTelegraph`, `Art.drawRing`
4. `Art.drawGhost` (dash afterimages), `Art.drawProjectile`, pickups
5. `drawFighters()` — players, stage foes and the boss sorted by feet `y`
6. `Art.drawMarkerRim` / `Art.drawMarkerRingRim` (danger edge stays visible)
7. `Art.drawBreath`, `IB.BossFx.drawBursts`
8. `Art.drawParticles`, `Art.drawFloatingTexts`, `Art.drawBanner`
9. `Art.drawWeather` (rain, low-HP vignette, flashes)

Screen shake is a canvas translate around steps 1–8. The HUD is DOM, not
canvas, so it scales cleanly on phones.

## 8. Testing boundary

```
  js/core.js  ──► tests/core.test.cjs   (unit, edge, integration)
              ──► tests/perf.test.cjs   (micro-benchmarks with time ceilings)
  browser only ──► manual + scripted checks at 1280×720 and 844×390
              ──► tools/browser-perf.js (rAF frame sampling via DevTools)
```

The split is deliberate: pure rules (scaling, boon rolls, hit shapes, save
parsing, formatting, sanitising) live in `js/core.js` and must stay free of
browser globals so Node can test them with no dependencies. Everything that
needs a DOM, canvas, audio context or RTCPeerConnection is verified in the
browser.

## 9. Where to make common changes

| Change | Files |
|---|---|
| Gameplay number (speed, damage, cooldown) | constants at top of `js/game.js` |
| New boon | `UPGRADES` / `BOON_POOLS` (`js/core.js`) plus its effect in `game.js` |
| New stage/boss tuning | `BOSSES`, `ARENAS`, `ENEMY_SETS` in `js/game.js` |
| Blocked names | `js/namefilter.js` |
| HUD layout or menu text | `index.html`, `style.css` |
| Save format | `js/core.js` `parseSave` + `SAVE_OPTS` in `js/game.js` |
| Wire format | `snap*` helpers + `applySnapshot` in `js/game.js`, then `docs/API.md` |
