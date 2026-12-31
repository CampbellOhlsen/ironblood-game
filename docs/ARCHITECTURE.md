# IRONBLOOD Architecture

IRONBLOOD is a static HTML5 canvas game: one page, plain scripts, no build
step, and no runtime dependencies except the vendored PeerJS client for co-op
and PvP duels. The main-menu player count calls a tiny Cloudflare Worker + D1
service in `presence/` so the static page can show a real live count.
This document explains how the pieces fit together, where state lives, and
which rules apply when you change the code.

## 1. Runtime shape

```
index.html
  ├─ style.css                 page, HUD and menu styles
  │    └─ @font-face           local VT323 display + body font (assets/fonts/VT323-Regular.ttf)
  └─ <script> in load order:
       1. js/vendor/peerjs.min.js                  (co-op/PvP transport, MIT)
       2. js/namefilter.js    window.IBNameFilter  (blocked-name check)
       3. js/core.js          window.IB.Core       (pure rules, also CommonJS)
       4. js/settings.js      window.IB.Tune (fixed tuning constants, no storage)
       5. js/art.js           window.IB.Art / IB.Draw (characters, blood, HUD art)
       6. js/markers.js       window.IB.Markers (pixel ground markers; extends IB.Art / IB.Draw)
       7. js/sprites.js       window.IB.Sprites    (sprite sheets + animator)
       8. js/fxart.js         window.IB.BossFx     (pixel FX strips, shot shadows)
       9. js/bossart.js       window.IB.BossArt    (boss body art)
      10. js/bosstransform.js window.IB.BossTransform (boss 50% transformation art)
      11. js/arenaart.js      window.IB.ArenaArt   (arenas, weather)
      12. js/enemysprites.js  window.IB.EnemySpritesData (generated data)
      13. js/enemyart.js      window.IB.EnemyArt   (stage foes, pickups)
      14. js/audio.js         window.IB.Audio      (Web Audio sound + music)
      15. js/presence.js      window.IB.Presence   (online count heartbeat + menu badge)
      16. js/discord.js       window.IB.Discord    (Discord sign-in client)
      17. js/leaderboard.js   window.IB.Leaderboard (shared online leaderboard client)
      18. js/game.js          simulation, input, UI, co-op, shared board, save
```

`js/art.js` loads before the art modules it calls at draw time (it reads
`IB.BossFx`, `IB.Sprites`, `IB.BossArt` and `IB.ArenaArt` lazily inside draw
functions), and `js/game.js` loads last and expects `IB.Core` and the art
audio/presence/leaderboard modules to exist.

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
   PeerJS (vendor) ◄── used by game.js online co-op + PvP sections
   IB.Presence   ◄── menu badge; game.js calls refreshNow() on run start/menu return
   presence/worker.js (Cloudflare Worker + D1) ◄── called by IB.Presence
   IB.Tune ◄── fixed constants read by game.js, art.js, sprites.js, fxart.js, enemyart.js
```

Rules:
- Dependencies point one way: `game.js` → `IB.*` modules. No module reads
  globals from `game.js`.
- Draw modules never mutate gameplay state. They read an entity and a `time`
  value and paint.
- `IB.Core` has no browser dependencies and is the only file loaded by Node
  tests.
- `IB.Presence` is independent of the PeerJS co-op transport. It sends a
  heartbeat (5 s while the menu is visible, 15 s otherwise) to
  `presence/worker.js` (D1 table `presence`, 20 s expiry, allowed game origins
  only, stale-row cleanup at most every 30 s) and shows the returned count in
  `#menuPresence`. No count is invented; a dropped connection shows `player
  count unavailable`, and an unchanged count never rewrites the live region.
  Overlapping refreshes collapse to one pending beat, a reply landing after
  `stop()` is ignored, and bad HTTP/JSON/network/timeout replies mark offline.
- **Projectiles** stay floor-point hit circles in combat; only their drawing
  is lifted. `IB.Core.projectileFlight(age, seed)` supplies the visual lift
  and shadow scale, `IB.BossFx.drawProjectile`/`drawProjectileShadow` draw the
  sprite at height with a soft floor shadow underneath (vector fallback in
  `art.js` matches), and sky-rain `FALL_ART` keeps its down-travel rotation
  with a growing falling shadow. No hitbox, damage, speed, timing or arena
  value reads `projectileFlight`.
- **Boss death anchor:** `IB.Art.drawBoss` translates once to `(b.x, b.y)`
  with no dying offset; the Skarn death frames in `assets/sprites/skarn.png`
  were shifted by `tools/build_sprites.py` (`nudges.death` source pixels
  `(4, 93)`) so they sit on the same feet row as his idle frames.
- **Sigrún double-bit axe:** the live `assets/sprites/sigrun.png` (and the
  class portrait `assets/classes/sigrun.png`) now carry the double-bit axe,
  built by `tools/make_sigrun_axes.py` from the original sword source
  `assets/sprites/sigrun_sword_base.png`. All 50 frames (idle, run, three
  attacks, hit, hit-flash and death) were rebuilt with the axe in hand; charge,
  dash and block reuse these poses. `assets/icons/boons/axe/{whetstone,fury,
  thirst}.png` (built by `tools/make_axe_boon_icons.py`) are the axe variants
  shown on Sigrún upgrade cards and HUD boons; other weapons keep the shared
  pack icons. The bearded and dane sheets in `assets/sprites/candidates/` are
  previews only and no runtime module references them or the sword base file.
- `IB.Sprites` builds and caches charge tint frames (`chargeTintFrame`) and
  silhouette-punched rim frames (`chargeRimFrame`) from `IB.Draw.chargeStateFor`
  and layers them over the normal player pose as a toned-down additive tint,
  a cached colour rim and (only when the optional orb is enabled) a radial
  glow (no silhouette or pose swap); at the ready moment one short
  weapon-colour rim/hot pulse (`chg.readyFlash`, default 220 ms, weighted by
  `charge.readyFlash`, fired once by `Core.chargeReadyFlashStart`) lights the
  sprite itself with no ground circle or orb; full charge emits small
  weapon-colour rising particles and the last 2 s flash hard on and off.
  Blocking draws a
  weapon-colour ring with a bright front arc at the player's feet
  (`Art.drawPlayerBlockArc` in the `drawPlayer` path); the old shield sprite is
  removed. Both read fixed tuning constants through `IB.Tune`.
- **Shared online leaderboard:** `js/leaderboard.js` (`IB.Leaderboard`)
  fetches `GET /leaderboard` on boot and when the board opens, posts each
  finished solo/host run through `recordRun`/`submitRun`, and merges local
  `ironblood.runs.v1` runs with shared runs by id (shared wins duplicates).
  Offline, the board shows local runs and the status line reports the service
  unavailable. The Worker stores finished runs in D1 `runs` next to
  `presence` and `GET /leaderboard` returns the top 500 linked runs, requiring
  a non-empty `discord_id` in SQL and in the row check; schema setup also
  deletes unsigned rows while keeping signed rows. `GET /leaderboard` is
  public and `POST /leaderboard` requires an allowed game origin, a valid id,
  a body of at most 4096 bytes and a Worker-signed Discord session token. The
  client hides known audit/soak ids and
  supports an opt-in local board (`?board=local` or localStorage
  `ironblood.boardMode = 'local'`) that skips all shared requests and shows
  `LOCAL BOARD · AUDIT MODE — NOT SHARED`. The Worker source also has
  `POST /leaderboard/cleanup`, guarded by `Authorization: Bearer
  <LEADERBOARD_ADMIN_TOKEN>`, for deleting explicitly listed run ids.
- **Fixed tuning constants:** `js/settings.js` defines the frozen 55-key
  `IB.Tune` table. Values are today's defaults and nothing here reads or writes
  storage. `IB.Tune` is read by `game.js`, `art.js`, `sprites.js`, `fxart.js`
  and `enemyart.js` (`tuneNum`/`tuneOn`/`tuneColor`/`tuneAuto`). Boss 50%
  transformations are always on: `bossTfActive`/`bossTfImmune` have no toggle,
  `snapBoss` still sends `tf: 1` for wire compatibility and `im` carries the
  immunity state, and `applySnapshotBossFields` ignores old `sb.tf` values.
  `IB.BossFx` owns the real enemy shot strips
  (`spell_*`), Skarn's bone/skeleton strips and `FALL_ART` (head-first sky-rain
  rotation). `art.js`'s `spawnSkarn` draws those real sprites with a vector
  fallback. In `game.js`, `setBtnText` keeps button icons; `.end-scroll` +
  `.end-actions` and `.board-scroll` + `.lb-actions` keep end/ledger cards
  scrollable with pinned buttons. The leaderboard paints 40 rows at a time and
  appends more as the scroll approaches the bottom (`LB_ROW_CHUNK`), keeping
  loaded rows and scroll position across a shared-board refresh. `js/bosstransform.js`
  caches every radial and linear gradient per canvas context (64-key bound)
  and draws them under transforms with `globalAlpha`, so warm frames allocate
  no gradients for any boss or for all ten overlays on one shared canvas; its
  48-frame tint canvas cache is LRU.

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
  │     └─ host: hostSendSnapshot() at most every SNAP_MS (50 ms); full when
  │              IB.Core.needsFullSnapshot() says so (structure change or 1 s)
  ├─ if guest: data handler → applySnapshot (players, boss, entities, screen)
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
          │  'menu'  ├─────────────────────────►│  'lobby'   │ (co-op or PvP host)
          └────┬─────┘                          └─────┬──────┘
               │ solo start / guest joins             │ host starts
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
          └───────┬───────┘        │ or #duelEnd│
                  │ pick           └─────┬──────┘
                  ▼                      │ play again / rematch / menu
          next stage/boss/cycle          ▼
                                    'playing' or 'menu'

  'paused' overlays 'playing' (Esc / P). Resuming returns to the same state.
  PvP rooms use the same states but skip 'upgrade': the host runs two or four
  fighters in arena A, and 'ended' opens #duelEnd with VICTORY/DEFEAT/OPPONENT
  LEFT/THE HOST LEFT and a rematch or safe menu exit. The Multiplayer screen
  picks PvE (the old co-op raid, `net.modeId = 'pve'`) or a PvP mode (`1v1`,
  `2v2`, `ffa` = 1v1v1v1).
```

Pausing is a flag (`game.paused`) plus a `'paused'` state for input routing;
the simulation does not advance while paused.

## 5. Online model (host-authoritative co-op and PvP)

One player is the host and owns the whole simulation. Guests send input
packets; the host sends snapshots. This removes lockstep drift and keeps one
source of truth for damage, pickups, boss phases and duel hits.

PvP deltas on this model:
- The title screen has one `MULTIPLAYER` button in place of the old separate
  PvP and Co-op buttons. It opens `#multiplayer`, which lists the PvP modes
  (`1v1`, `2v2`, `ffa` = 1v1v1v1) and PvE (`pve`). `PVP_MODES` holds each
  mode's label, required players and lobby/intro copy. `net.modeId` is
  `'pve' | '1v1' | '2v2' | 'ffa'` and `net.pvp` is true for all PvP modes.
  `normalizePvpMode()` falls back to `1v1`, `pvpRequiredPlayers()` returns 2
  or 4, and `maxPlayers()` returns it only in PvP (4 for PvE). `pvpOpen(modeId)`
  opens a PvP host room; `hostOpen()` opens the unchanged PvE raid room.
  If `Peer` is missing, `setRoomOpenError()` puts the error in the visible
  `#modeStatus` while the mode screen is open (or `#menuStatus` on the menu),
  and typing a room code clears the mode error. Opening the mode screen or a
  room never changes `save.class`, `save.name` or the selected Viking;
  `armJoinClassPicker()` starts on `save.class` with the confirm button
  enabled and the guest can still switch class before joining. Entering a
  lobby focuses Copy Link (host) or Leave (guest); leaving the lobby returns
  focus to the MULTIPLAYER button.
- Lobby start is gated by `lobbyStartAllowed(isHost, count)`: the host needs
  `net.status === 'ready'` and every PvP mode needs `count >=
  pvpRequiredPlayers()`. `pvpLobbyStatus()` returns the plain `Waiting for
  players: n / N. Need k more to start.` or full-room line. `renderLobby()`
  disables `#lobbyStartBtn` with that rule, and `startPvpMatch()` plus the host
  rematch handler repeat the count check. `welcome` carries `pv` and `md`; a
  full room gets `full` with `pv` and `md`, and a joiner during a match gets
  `busy`. `joinRoom()` does not reset the saga immediately: a PvE guest resets
  on its welcome (`!net.pvp`), while a PvP guest keeps the solo saga.
  `goToMenu()` resets through `shouldResetSagaOnLeave()`, which never resets
  for PvP or an unstarted PvE lobby.
- `startPvpMatch()` resets fighters to class base stats (no boons) and starts
  the normal `updatePlayer` loop without stage, boss, pickups or hazards
  (`inMud` / `onIce` return false in PvP). 1v1 keeps the two spots at
  `ARENA.cx ± 190` in arena A. 2v2 pairs slots 0/1 as TEAM A and slots 2/3 as
  TEAM B, spawning left and right through `pvpSpawnSpot()`; ffa uses the same
  four spots with every Viking alone. All player combat rules are the shared
  ones: class attacks, charge, block, dash and the floor-plane tests in
  `Core.floorMeleeHits` / `Core.floorBlockFaces`. `startPvpMatch()` calls
  `refreshHostPeerSeen()` so rivals who waited through a long lobby are not
  treated as silent on the first match tick.
- `pvpTeamFor(p)` maps a slot to team 0/1 in 2v2 and returns null otherwise;
  `pvpSameTeam(a, b)` and `pvpValidTargets(p)` exclude dead players and (in
  2v2) teammates from auto-aim, the centre HUD rival pick and melee swings.
  `pvpMeleeHit()` loops over `pvpValidTargets(p)` through
  `pvpApplyMeleeHit()` (using `meleeShapeHits` on the floor plane and
  `hurtPlayer()` for front block, armor, parry, dash i-frames, stamina and
  knockback; post-hit invulnerability is shortened to 0.16 s), so friendly
  fire cannot hurt a teammate even when the swing overlaps them.
  `pvpCheckRoundEnd()` ends 1v1/ffa when one Viking remains and 2v2 when no
  enemy-team Viking is alive. `endPvpRound()` sets `game.state = 'ended'` and
  sends `en = { pvp, winnerId, winnerName, loserId, loserName, winnerTeam }`
  (`winnerTeam` only in 2v2); `pvpLocalWon()` lets both members of the winning
  2v2 team see VICTORY. The guest `applySnapshotEnded()` routes PvP results
  through `applyGuestDuelEnded()`, which shows `#duelEnd` and never resets the
  saga; other results go through `applyGuestRaidEnded()`.
- `HOST_HANDLERS.rematch` calls `startPvpMatch()` on the host; a guest's
  REMATCH sends `{ t: 'rematch' }`. `onPvpGuestLeftMatch()` shows OPPONENT LEFT
  and removes the rival (`onPvpGuestLeft()` chooses the lobby or match path);
  `onGuestConnClosed()` and a 7 s silent-peer timeout
  show THE HOST LEFT. Round 9 limits that timeout to `playing`
  (`isPvpHostSilent()`), so a host tab hidden while the guest is paused does
  not end the duel; resuming the host calls `refreshHostPeerSeen()` to restart
  both peers' seen clocks. A co-op guest gets the same 7 s protection during
  play through `isCoopHostSilent()`/`handleCoopHostLost()`, returning to the
  menu with `The host connection was lost.`; on return to visible the guest
  resets its silent clocks and sends a normal packet that clears the host's
  away flag. A hidden guest (`document.visibilityState === 'hidden'`) tells the
  host it is away with `c: 1` from the visibility change, blur, `guestHandleSnap`
  (including entering play while already hidden) and every snapshot received
  while hidden; the host keeps `entry.guestHidden` guests in the party in every
  state and still removes a closed link at once through `onHostConnClosed()`.
  `checkSilentCoopGuests()` only kicks a visible guest after 30 s of active
  play with no traffic of any kind; lobby, upgrade, pause, entrance and away
  time refresh or skip the silence clock. Picker time never counts as silence:
  `isCoopHostSilent()` only runs in `playing`/`lobby`, `finishUpgradePhase()`
  refreshes peer clocks on pick or auto-pick, and a guest on its own picker
  sends `{ t: 'alive' }` every 2 s (`guestPickerKeepalive()` /
  `net.pickerBeatAt`) to the no-op `hostHandleAlive` handler, which still
  refreshes `entry.lastSeen`   only for the live link (`entry.conn === conn`). A live duplicate `join`
  refreshes `entry.lastSeen`; a new validated connection from the same peer
  still replaces a stale link via `hostHandleJoin()`/`replaceStaleConn()` while
  old-link traffic stays ignored. Closed connections (`conn.open === false`)
  are ignored by the data listener and rejected by `allowPeerReplace()` and
  `refuseHostJoin()`, so a closed stale link cannot reclaim a live guest.
  Host and guest peers use STUN first plus runtime-fetched Metered TURN relays
  (`loadNetIceServers()` with a 5 s abort and retry after failure; HTTP errors,
  malformed payloads and relay-less responses count as failures and never
  cache STUN-only; validated, bounded entries in `mergeNetIceServers()` with
  non-empty host URLs and no whitespace/control characters); a blocked join
  shows `JOIN_BLOCKED_NOTE` with RETRY JOIN. `registerHostConn()` replaces a
  closing stale link from the same peer via `replaceStaleConn()`. Guest pause
  classes and the quit label are cleared by `showGuestPause(false)` and
  `hideAllOverlays()`. `#duelEnd` buttons and Enter/Escape call `duelRematch()`
  or `goToMenu()`. Duel paths never call `recordEndRun`, `saveBest`,
  `applyFreshSaga` or `resetSagaProgress`.
- HUD in PvP: left bar is the local fighter, centre bar (`syncHudCentre` ->
  `syncHudCentrePvp`) shows the nearest valid rival's name and HP (`PVP DUEL ·
  ...` in 1v1, `PVP <label> · ...` otherwise), `renderPartyList()` lists all
  fighters (with TEAM A/TEAM B tags in 2v2), and `updateDiffText` uses `PVP ·
  <mode label>`. Host pause snapshots pause the guests; guest local pause only
  offers LEAVE THE DUEL.

```
   GUEST                              HOST
     │  in {x, y, a, atk, blk, tap, d}  │
     │  urgent taps/dashes at once;     │
     │  held input ≤20 Hz + 5 Hz beat    │
     ├─────────────────────────────────►│  HOST_HANDLERS → hostHandleInput
     │                                  │  updateGame(dt)
     │                                  │  structSigNow() + Core.needsFullSnapshot()
     │  snap compact ≤20 Hz             │  buildSnapshot(full) → safeSend
     │  full on structure change / 1 s  │
     │◄─────────────────────────────────┤  snap { t: 'snap', s }
     │  applySnapshot(s)                │
     │   ├─ meta, players (reused)      │  render()
     │   ├─ boss, enemies (reused)      │
     │   ├─ entity buffers refilled     │
     │   └─ SNAPSHOT_SCREENS[st]        │
     │  render()                        │
     │                                  │
     │  pick / name / class / bye       │  host handlers; name filter both sides
     ├─────────────────────────────────►│
```

Timeline and teardown rules:
- Room codes are 6 characters, normalised by `IB.Core.normalizeRoomCode`.
- `net.conn` / `net.peer` are dropped through `disposePeer()` (removes
  listeners, then destroys) so stale events cannot fire after a retry or a
  return to the menu. `net.conns` is a `Map` keyed by peer id (`{ conn, player }`).
- Timers live in named fields: `net.retryTimer`, `net.timeoutTimer`,
  `copyLinkTimer` and `net.closeTimers` (a `Set` of 160 / 220 ms hot-join
  closes added by `closeConnSoon()` and cleared by `clearCloseTimers()`, which
  `clearPeerTimers()` calls from `destroyPeer()`). `pagehide` sends `bye` through `safeSend()`, flushes a
  valid focused name through `flushPendingNameSave()` and `writeSave()`, then calls
  `destroyPeer()`. A persisted `pageshow` (`onPageShow`) resets input and returns
  host/guest sessions to a clean menu with `The online session ended while the
  page was away.` because a bfcache restore has no live peer link. Hidden host
  upgrades pause the 30 s auto-pick deadline (`net.hiddenAt` shifted into
  `game.upgradeAt` on wake); a waking guest refreshes `net.lastHostSeenAt`.
- Input and pause rules: blur/hidden calls `resetInput()`, then a guest sends one
  neutral `c: 1` cancel packet (`guestSendInput(true, true)`) so the host drops
  its remote movement, block, taps and held charge without releasing an attack
  (`hostHandleInput` calls `clearPlayerHeldInput`). `pauseHostGame()` calls
  `clearPartyHeldInput()` for the same reason. `finishBossDeath()` requires
  `game.state === 'playing'`, and `updateAllDownState()` waits while the boss is
  dying so a kill resolves even if the last player quits during the animation.
- Every network send goes through `safeSend(conn, msg)` or `sendGuest(msg)`;
  a null, closed or throwing connection is ignored instead of throwing. Host
  validates guest names with `IB.Core.resolvePlayerName(..., nameAllowed)` in
  `hostHandleJoin`, `hostHandleName` and `hostHandleClass` and clamps every
  wire value in `hostHandleInput`; the guest renders names through
  `escapeHtml` / `textContent`.
- Guest input: `guestSendInput(force)` calls `guestUpdateAim()`, builds the
  packet with `buildGuestInput()`, stamps the monotonic `sq` field (`net.inputSeq`)
  and sends when `guestInputDue()` is true (urgent tap/dash, 200 ms heartbeat,
  or a changed `IB.Core.inputSignature(msg)`, which ignores `sq`). Held input
  is capped by `INPUT_MS = 50 ms` (20 Hz). `hostHandleInput` calls
  `inputSeqStale(p, data)` (added round 3) and drops a duplicate or older
  `sq` for that player; packets without a finite numeric `sq` are accepted.
- Host snapshots: `hostSendSnapshot()` returns early when `hasOpenGuest()` is
  false, uses `IB.Core.needsFullSnapshot(structSigNow(), net.structSig, now,
  net.lastFullSnapAt, FULL_SNAP_MS)` (`FULL_SNAP_MS = 1000 ms`) to choose a
  full snapshot (state, players, boons, picks, upgrade choices) or a compact
  one, stamps `q: ++net.snapSeq`, and sends at most once per `SNAP_MS = 50 ms`
  (20 Hz). `guestHandleSnap` drops a snapshot whose finite `q` is at or below
  `net.lastSnapSeq`, so a delayed or duplicated snapshot cannot rewind newer
  state; packets without `q` are accepted. Both counters reset on welcome,
  new host/guest peer, restart and rejoin.
- Name, class and lobby rules: the lobby name row is `#lobbyName`;
  `setSavedName()` validates raw and cleaned drafts (`nameDraftAllowed`),
  updates local fields (`syncNameFields`), the local player (`applyLocalName`)
  and the guest lobby row (`updateGuestRoster`). Lobby class picks go through
  `publishLobbyClass`; the pause screen has no class picker and
  `IB.Core.canChangeClass(state, runInProgress)` locks the class while playing,
  paused, picking a boon, or while a saved solo run is in progress. The title
  cards are disabled and labelled locked; `#endRunBtn` in the CYCLE row opens
  the `#endRunConfirm` alert dialog, and `confirmEndRun()` calls
  `resetSagaProgress()` only (no leaderboard, best score or run record write). Leaderboard co-op records add an optional `party` array rendered by
  `runRowHtml` / `runNameCell` / `runPartyHtml` with every name escaped.
- The volume panel shows only on the title or pause screen while SOUND is on
  (`IB.Core.volumePanelKey`); `audio.js` caches `#volPanel`, `#menu` and
  `#pause` once in `initVolumeControls()` so the per-frame `syncPanel()` call
  does no DOM lookups.
- Snapshot format is defined by `buildSnapshot()` via `snapEnemy`,
  `snapPlayer`, `snapBoss`, `snapTelegraph`, `snapRing`, `snapProjectile`,
  `snapPickup`, `snapBurst`, `snapText` (see `docs/API.md`). The 2026-12-27
  pass kept the wire fields unchanged; 2026-12-28 audit round 3 adds only the
  optional monotonic sequence fields `sq` (guest input) and `q` (host snapshot).

Shared leaderboard limits: `POST /leaderboard` checks the allowed Origin, the
4096-byte body cap and the run shape before it touches the limit tables. Each
valid run POST then consumes one slot in a fixed 10-minute window of 10 per
client IP (`CF-Connecting-IP`, 64-character cap, `unknown` fallback) stored in
`leaderboard_ips(ip, window_start, count)`; a cleaned player name has a
30-second cooldown stored lowercase in `leaderboard_names(name, last_at)`.
Over-limit posts return HTTP 429 (`rate_limited` / `name_cooldown`). Updating
the same run id with the same cleaned name skips the name cooldown but still
consumes an IP slot. Accepted posts upsert `runs`, update the name timestamp,
and delete stale limit rows at most every 60 s per database (`WeakMap`). The
Worker creates all four tables and both indexes on first request (also kept
in `presence/schema.sql`). Leaderboard reads never touch the limit tables.
Round 6 replaces the non-atomic SELECT-then-upsert IP quota with guarded
single-statement `INSERT ... ON CONFLICT ... WHERE` updates checked through
`meta.changes`; a parallel 20-post same-IP test accepts exactly 10 and returns
429 for the other 10. The Worker source is fixed and tested, while its
production publish was intentionally left untouched.

Round-6 wire and input bounds: guest data/effect maps dispatch only own
properties (`guestDataHandler`, `guestFxHandler`), both sides enforce a
per-connection message budget (`allowNetMessage`: 120/s host, 240/s guest),
and `snapList` caps players 4, enemies 64, pickups 24, telegraphs 64, rings 48,
projectiles 160, bursts 96, texts 96, guest fx 32 and trail points 12. Guest
player identity, motion, dash, charge, block and attack fields pass through
`finiteOr`/`cleanPlayerName`/`Core.cleanBoonList` with arena coordinate clamps.
The shared board caps raw, merged and incrementally added rows at
`SHARED_RUNS_MAX = 500`. `Core.parseSave` bounds array scans and name scans and
clamps the best score to 0–1e9; `loadBest` applies the same clamp.

Round-9 save layer: an explicit null or unparseable save version is damaged
(`saveFieldsDamaged`), while a missing version still migrates from v1/v2 to
v3. A cross-tab `storage` event with a corrupt save goes through
`handleExternalParseFailure()`/`applyExternalDamagedSave()`: the menu resets
to a fresh saga, removes the bad key and shows `SAVED PROGRESS WAS DAMAGED`; a
live run keeps its state.

Round-7 failure layer: `Core.parseSaveState` reports `{ value, damaged }` so
`loadSave()` can reset a damaged save, remove the bad key, set `saveDamaged`
and show `#saveWarning` without blocking boot. A fixed `#gameNotice` toast
(`role="status"`) renders one priority notice (save failure > offline >
transient flash) above the active screen; `#menuStatus` carries the storage
note on a visible menu and `#saveWarning` is separate (`role="alert"`).
`onBrowserOffline`/`onBrowserOnline` keep solo and host fights playable with
offline/back-online notices, close an offline host lobby, and return an
offline co-op or duel guest to a playable menu with a specific message; the
online event refreshes presence and the shared board. `submitSharedRun`
failures flash a saved-on-device notice. PeerJS host setup uses an 8-second
open watchdog (`clearHostOpenTimer`, `onHostOpenTimeout`, `hostOpenFailed`,
`failHostPeer`), unavailable-id exhaustion fails immediately, and guest
broker errors (`isRetryableHostError`/`BROKER_FAIL_NOTE`) exit to a playable
menu; all timers are cleared on teardown. A long soak and a fresh-profile
first-run check found no unbounded listener, timer, DOM or heap growth and no
hidden dependence on old save state; details are in `docs/CODE-REVIEW.md`
Part M.

## 6. Data structures and memory

- **Players** (`players[]`, 1–4 co-op, 2 in PvP): plain objects with runtime fields plus
  `upgrades[]` (ids), `boonsSeen[]`, `boonsPicked[]`, `slot`, `netId`, `isLocal`.
  `aimAngle` is a floor-plane azimuth; `aimX`/`aimY` are its projected screen
  direction. Player attacks, blocks, dashes and lunge use the floor plane.
- **Enemies** (`enemies[]`), **projectiles**, **telegraphs**, **rings**,
  **pickups**, **bursts**, **texts**, **afterimages**, **particles**: plain
  arrays of plain objects.
- **Hot-path collections** remove items by in-place compaction (write index +
  `length = n`) or swap-pop, never by allocating a filtered array each frame.
- **Round-18 rules:** `BOON_STATS` / `BOON_UPGRADE_STATS` enforce one boon per stat in each class pool (with `BOON_MERGES` and `remapBoonId` mapping old saves by class while keeping stacks), and the new stacking `knockback` boon sits in every common pool. Melee knockback is host-authoritative: `applyMeleeKnockback` sets floor-plane decaying `pushX`/`pushY` on enemies and bosses (bosses resist and are capped, enemies stagger), `stepPushVelocity` integrates and arena-clamps it, and `kx`/`ky` are synced in snapshots. Wave and boss pickers open with `beginUpgradeLock(now)` for 1,000 ms of visible unpaused time (`tickUpgradeLock` holds on pause/hidden tab); `upgradeInputLocked` gates clicks and keys (the game has no gamepad input handler), while `hostPickChoice` enforces the same lock for guest picks. Synergies refitted for the merged pools: `giantFeller` requires stagger 4 (`stagger` absorbs Sigrún's Giant's Bane) and `riposteMaster` requires counter 4 (block parry chance scales with Counter stacks).
- **Rule tables** are constants: `BOON_POOLS`, `BOON_SCALE`, `UPGRADES`,
  `BOSSES`, `ARENAS`, `DIFFICULTIES`, `ENEMY_BASE`.
- **Scratch objects** are reused between frames: `drawList`, `labelOptsOn`,
  `labelOptsOff`, `PARTICLE_DEFAULTS`, `BLOOD_POOL`, and round 3's
  `cameraView()` view object used by both the screen transform and pointer
  projection.
- **HUD** is cached behind `hudCache` string/number keys (`partyKeyOf()` builds
  the party key without allocating an array). A frame with no changes performs
  zero DOM writes. Round 3 adds fast paths for the HUD cycle/difficulty text
  (`syncHudCycle`, `updateDiffText`, `updateCycleText`) so unchanged values do
  no formatting or DOM work. Round 6 adds `hudCache.combat` and
  `#combatState` (`role="status"`, `aria-live="polite"`) so charge/guard/down
  state reaches the DOM only when the state label changes.
- **Round-3 allocation cuts**: `Art` caches parsed hex colours (`rgbaRgbCache`)
  and marker colour parts (`colorPartsCache`, capped at 512), reuses marker
  `baseColor` and `globalAlpha` instead of per-draw parse/reset, and draws
  smoke particles from a bounded `smokeSpriteCache` (64 colour sprites) instead
  of creating a radial gradient per particle per frame. The arena background
  draw operations are deliberately unchanged so the golden draw-count/hash
  test (`tests/boss-arena-splits.test.cjs`) stays valid.
- **Guest snapshot buffers and object pools**: `snapPlayerBufs` and
  `snapEnemyBufs` swap each snapshot so the previous list stays readable while
  the next is built. The six entity lists (pickups, telegraphs, rings,
  projectiles, bursts, texts) each use two swap buffers plus a free pool
  (`snapPickupBufs`/`snapPickupFree`, etc.; `snapTrailPointFree` for trail
  points). `takeSnapItem` pops a reused wrapper (or makes one on first use)
  and `releaseSnapTail` returns unused wrappers to the pool, so counts stay
  steady and no per-item wrapper is allocated at 20 Hz. Player objects and
  `dashDir`, a same-key/same-cycle/same-party/same-difficulty boss, and
  enemies by id + kind are reused; rings clear their `hitIds` set in place
  and line telegraphs keep one reusable `lineDir` vector across shape flips.
  `fafnirFlameFrame` recolours and counts flame pixels in one pass and caches
  the tinted frame per sheet frame.
- **Co-op lookup tables**: `HOST_HANDLERS` maps post-join message types to
  handlers and `SNAPSHOT_SCREENS` maps `game.state` values to guest screen
  handlers, replacing long if/else chains. `net.closeTimers` is a `Set`.
  The PvP silence check in `netTick()` walks `net.conns.values()` directly and
  stops after the single rival link, with no per-frame `Array.from` copy.
- **Shared leaderboard cache**: `sharedRuns` holds only the accepted shared
  rows while `sharedBoardState` is `online`; a failed fetch clears the cache
  so offline rows always come from local storage. `sharedFetchSeq` drops late
  responses from an older request, and submit success refreshes the full list.
- **Request bodies in the Worker**: `readBodyLimited()` streams undeclared
  bodies through `readStreamBody()` and cancels the reader as soon as the
  byte cap is exceeded; declared oversized bodies are refused first. POST
  `/leaderboard` counts linked rows with one aggregate query.
- **Audio**: two gain buses (`musicBus`, `sfxBus`) are created once in
  `setupGraph()`; slider changes only write gain values. `#volPanel`, `#menu`
  and `#pause` are cached once in `initVolumeControls()`.
- **Image caches**: `flameFrames` (one entry per Fafnir frame, `null` cached
  when no flame pixels), `tints` in `fxart.js` (keyed by sheet + colour) and
  `IB.Sprites` sheets are bounded and never re-created per frame.
- **Save data** lives in `localStorage`: `ironblood.save.v2` (saga save,
  including per-player boon history `boonsSeen` / `boonsPicked` and the
  active-run flag `runActive`, set on solo run start and cleared on death,
  Saga Complete, quit/end run and co-op reset),
  `ironblood.best` (best score) and `ironblood.runs.v1` (local run history,
  capped at 50 and sorted by `IB.Core.sortRuns`: score desc, newest first, id;
  merged with shared online runs on the leaderboard). PvP never writes run,
  best or saga data. A failed save write (throwing storage or a false return)
  marks `saveWriteFailed`; the title screen shows `SAVE_FAIL_NOTE` (`SAVE
  UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS
  DEVICE.`), an active run shows the same text in `#gameNotice`, and a later
  successful write clears it. A damaged save detected by
  `Core.parseSaveState` is reset to defaults, its bad key is removed, and
  `#saveWarning` explains that saved progress was damaged and started a fresh
  saga. `bindStorageSync()` listens
  for cross-tab `storage` events on `ironblood.save.v2`, parses the new raw
  value with `applyExternalSave()` and applies it (including the local name)
  without a reload.
- **Audio** nodes are short-lived Web Audio nodes created per sound; music
  tracks cross-fade and the outgoing source is stopped.

## 7. Rendering pipeline

`render()` draws in this order (all on one canvas, logical 1280×720 scaled
by DPR):

1. `Art.drawBackdrop` (arena) and `Art.drawGroundFx`
2. `Art.drawBlood` (pooled drops under everything)
3. Ground markers: `Art.drawTelegraph`, `Art.drawRing`
4. `Art.drawGhost` (dash afterimages), `Art.drawProjectile` (soft floor shadow at `(p.x,p.y)` plus sprite lifted by `projectileFlight`), pickups
5. `drawFighters()` — players, stage foes and the boss sorted by feet `y`
6. `Art.drawMarkerRim` / `Art.drawMarkerRingRim` (danger edge stays visible)
7. `Art.drawBreath`, `IB.BossFx.drawBursts`
8. `Art.drawParticles`, `Art.drawFloatingTexts`, `Art.drawBanner`
9. `Art.drawWeather` (rain, low-HP vignette, flashes)

Screen shake is a canvas translate around steps 1–8. The HUD is DOM, not
canvas, so it scales cleanly on phones.

Ground markers (`js/markers.js`, published as `Art.drawTelegraph`,
`Art.drawRing`, `Art.drawMarkerRim`, `Art.drawMarkerRingRim` and
`Art.drawAttackOutline`, plus the player guard ring) rasterise onto a fixed
3 px screen-cell grid anchored at the snapped marker
origin, with stepped cell runs and blocky one-cell outlines. Fill bands,
per-boss motifs, the collapsing timer ring, cone dynamics and rim ticks are
built once into `Path2D` layers cached per style and geometry
(`markerLayerCache` 256, `markerAnimCache` 256, `markerRimCache` 96) and
looked up through small fixed-slot numeric memos, so steady frames allocate
no cache keys. Expanding ring bands are drawn directly as allocation-free
horizontal cell spans per row (`pixAnnulusRow` / `pixAnnulus`), using the
wire-rounded radius and age so host and guest clients choose the same cells
and animation frame (`fxart.drawRing` uses the same rounded ring geometry).
The player guard ring, its dashed cue and chevron, and the floor attack aim
wedge/line use the same 3 px row-span cells (`pixArcBand`, `pixDashedRing`,
`pixSectorFill`, `pixRectFill`, `pixStroke`) with the approved soft alpha and
width scaling. On a canvas without `Path2D` the same cached cells fall back
to `fillRect` runs. Shapes, sizes, timing, colours, soft alphas, rim pass and
hit areas stay unchanged. A cloud-browser draw benchmark with 20 active
markers, 10 expanding rings, 50 blood splats, fighters and the player's floor
cues measured about 1.1 ms per canvas frame on the 1280x720 canvas.

`js/arenaart.js` caches every live radial gradient per canvas context in a
`WeakMap` (`cachedGrad`) keyed by shape, colour and radius (`radialGrad`).
Moving glows translate the context to their centre; animated brightness uses
`globalAlpha` with fixed stops. Static backdrops and the one-time
`drawWeatherGrade` bake stay uncached, so only the first live frame per
context creates gradients and later frames create none.

Static grade notes in `tests/boss-arena-splits.test.cjs` keep the build
golden (`[2836, 8539, 2956, 2654]`, hash `b5748a4d`) and intentionally record
the round-4 live golden update (`3591`, hash `a1afc5eb`, previously `3531` /
`b82df4d4`) with assertions that later live frames allocate zero gradients.

`js/art.js` applies the same idea to arena 0 (the menu and Ashen Pit
backdrop): `hotGradCaches` is a per-context `WeakMap` of `Map` caches used by
`cachedGrad` / `cachedRadial` for torch glow, torch flame, fog, mud (keyed by
radius), low-HP wash and block wash. The low-HP wash uses a fresh gradient
when `red > 1`, and a full cache (32 keys) is cleared before a new key is
added. Build-time gradients stay uncached. The first live frame builds 5
gradients, the first wash frame builds 2 and later live frames build 0
(measured with 200 frames: 1,800 gradients before, 0 after).
`tests/art-splits.test.cjs` covers cache reuse and the 32-key eviction, and
the arena pixel diff records only rounding-level differences (max 3/255).

## 8. Testing boundary

```
  js/core.js  ──► tests/core.test.cjs   (unit, edge, integration)
              ──► tests/perf.test.cjs   (micro-benchmarks with time ceilings)
  js/presence.js ──► tests/presence.test.cjs (client + worker logic, leaderboard routes)
  js/leaderboard.js ──► tests/leaderboard.test.cjs (merge, fetch, submit)
  shared board state ──► tests/leaderboard-state.test.cjs (offline clear, submit refresh)
  charge-ready helpers + sprite ready pulse ──► tests/readyflash.test.cjs
  refactor helpers ──► tests/refactor.test.cjs (structure, VM behaviour)
  save failure/recovery, multi-tab sync, stale co-op input/snapshot, touch ownership ──► tests/round3-integration.test.cjs
  round-9 save/network/rematch regressions ──► tests/round9.test.cjs (7 tests)
  js/settings.js ──► tests/settings.test.cjs (frozen IB.Tune defaults, no storage)
  split helpers ──► tests/art-splits, boss-arena-splits, game-splits, small-splits, sprite-fx-splits
  all shipped JS + Worker ──► tests/complexity.test.cjs (every named function < 10 decisions)
  Worker limits ──► tests/presence.test.cjs (IP window, name cooldown, cleanup)
  static wiring ──► tests/ui.test.cjs   (DOM/script wiring + security checks)
  browser only ──► manual + scripted checks at 1280×720 and 844×390
              ──► tools/browser-perf.js (rAF frame sampling via DevTools)
```

The split is deliberate: pure rules (scaling, boon rolls, hit shapes, save
parsing, formatting, sanitising, co-op input signature and snapshot refresh
rule, class lock and volume-panel rule) live in `js/core.js` and must stay
free of browser globals so Node can test them with no dependencies.
Everything that needs a DOM, canvas, audio context or RTCPeerConnection is
verified in the browser.

Latest full suite: 626 tests pass, 0 fail, with the per-file counts in
[README.md](../README.md#testing); `js/core.js` coverage is 96.66 % lines,
98.80 % branches and 91.36 % functions (`npm run test:coverage`, 81 core
tests). The full-suite instrumentation covers only the loaded modules
(`core.js`, `discord.js`, `leaderboard.js`, `presence.js`); the drawing and
game-loop modules in `js/game.js` and `js/art.js` are checked by browser
probes. The complexity guard (`tests/complexity.test.cjs`,
`tests/game-splits.test.cjs`) adds 8 tests and keeps every named function
under 10 decisions.
`tests/round3-integration.test.cjs` covers save failure and recovery, cross-tab
save syncing, stale guest input and snapshot rejection, and touch pointer
ownership/release including window blur. `tests/round7.test.cjs` covers
damaged-save detection and reset, the title warning, play-time quota and
offline notices, guest offline exits, dead-broker timeouts/errors, failed
shared-run submits and the DOM/CSS wiring. `tests/round8.test.cjs` covers
old-save migration with versioned writes, future-save backup/protection,
storage cleared while the page is open (menu and mid-run), focus-loss pause
rules and audio resume wiring. `tests/round9.test.cjs` covers save v1/v2 to v3
migration chains, explicit null version, corrupt mid-migration, quota failure
and recovery, two-tab valid/damaged storage sync, PvP and co-op host-silence
rules, guest pause-card cleanup, duplicate/out-of-order packets and same-peer
reconnect, rematch/restart/menu and pagehide timer cleanup, and the host
resume rival-silence clock. `tests/round10.test.cjs` covers hidden/blurred guest
neutral cancel packets and waking host-silence grace, host pause clearing
remote charges, hidden upgrade auto-pick grace, focused-name save flushing on
pagehide, bfcache pageshow online reset, double boss-kill and all-down races
during the death animation, and game-over summary/menu handlers;
`tests/round3-integration.test.cjs` expects a corrupt other-tab save on the
menu to reset. `tests/leaderboard.test.cjs` covers the
known-test run filter and opt-in local board mode. `tests/round6.test.cjs` covers
corrupt/oversized/type-swapped saves, presence count caps, the 500-row shared
board cap, best-score clamping, prototype-key and flood rejection, snapshot
field sanitisation and the keyboard/focus/screen-reader/reduced-motion wiring;
`tests/presence.test.cjs` adds the parallel same-IP atomic quota test, atomic
name reservation, run ownership, stale presence-beat protection and the
strict OAuth-origin/login-code binding checks shared with `tests/discord.test.cjs`.
`tests/bosstransform-draw.test.cjs` (9 tests) exercises every calm phase-2
overlay on a mock canvas and checks zero warm-frame radial/linear gradient
allocations on per-boss and shared all-ten canvas contexts plus the bounded
LRU tint cache; `tests/round15-audit.test.cjs` (5 tests) covers 40-row
leaderboard chunks and scroll append, scroll-preserving shared refresh,
leaderboard focus handoff, visible mode-screen Peer errors, room-code error
clearing and lobby focus. `tests/multiplayer-modes.test.cjs` covers mode join
errors/focus, PvP reconnect and leave-result handling and the rematch room
gate.
`tests/presence.test.cjs` checks the count text, fallback words,
heartbeat/leave/error handling, HTTP/JSON/network/timeout failures, in-flight
refresh collapsing, late replies after stop, hidden-menu cadence, no repeat
announcements for an unchanged count and the worker logic with a fake D1
binding (origin checks, per-database schema/cleanup state, body/header/count
validation, 413/405/503 included, plus the per-IP fixed window, atomic
per-name reservation, author-owned run updates (`run_owned` otherwise),
same-id update exemption, limit-table cleanup/throttling, malformed stored
limit rows and pre-limit origin/size/shape ordering), plus the round-8
guarded admin cleanup route. OAuth `/auth/discord/*` only accepts the game and
localhost origins and binds login codes to their issuing origin through the
additive `discord_login_codes.origin` column. V8 coverage of `presence/worker.js`
comes from those tests. The Worker build is deployed live on
Freebuff Sites production (`https://ironblood-presence-qga9kt.freebuff.site`)
with `/presence`, `/leaderboard`, `/leaderboard/cleanup` and `/auth/discord/*`.
`POST /leaderboard` requires a Worker-signed Discord session token; `GET
/leaderboard` stays public and returns only rows with a non-empty Discord id,
while schema setup purges stored unsigned rows. The presence tests cover the
read-side filter and purge. The calm phase-2 overlays keep their per-context
radial gradients cached by profile and colour, with a bounded 48-frame tint
cache; the draw tests verify warm frames allocate no cloud radial gradients.
`tests/complexity.test.cjs` enforces every named function in `js/*.js` (except
generated data-only `js/enemysprites.js`) and `presence/worker.js` stays under
10 decisions; the split test files check the extracted helpers preserve
behaviour. `tests/refactor.test.cjs` covers the six rewritten
functions and their helpers, the snapshot object pools, class attacks,
charging, boss phases, enemy waves, upgrade buying/refusals and keyboard
guards. `tests/ui.test.cjs` checks the
pause class lock, volume panel rule, snapshot buffers, timer cleanup, guarded
sends, escaped leaderboard rows, guest wire sanitising and `Core.safeColor`
sinks, single `IB.BOSS_PAL` export, single-pass Fafnir flame, per-round FX
planning and prewarm eviction (including canvas release and on-demand
fallback), the live double-bit axe sheet hash and every-frame axe presence,
the axe boon icon variants, the Skarn sheet feet anchor,
connection/audio/accessibility hardening, and static security checks (no
inline handlers, external scripts, `eval`, `new Function`, `document.write`
or webhook URLs). `tests/settings.test.cjs` covers the frozen
55-key `IB.Tune` defaults and consumer wiring, that F4 behaves as a normal
key, and that no developer settings are read from or written to storage;
`tests/boss-phase2-balance.test.cjs` covers the always-on 50% boss
transformation rules and the host-to-guest `tf` and immunity `im` sync. See `docs/CODE-REVIEW.md` Part B for the
2026-12-27 stage log, Part C for the 2026-12-28 quality pass, Part I for the
2026-12-28 audit round 3, Part J for audit round 4 and Part K for audit
round 5 (long tasks, arena pixel diff and relay-only co-op under loss) and
Part L for round 6 (save/wire abuse, atomic quota, keyboard and accessibility)
Part M for round 7 (corrupt-save warning, play-time failure handling,
8-hour soak and clean-profile first-run check), Part N for round 8
(guarded Worker cleanup source, opt-in local board and test filter, save
versioning, storage-cleared handling, focus-loss pause, audio resume and the
docs/code sweep), Part O for round 9 (host silence, pause-card, reconnect
and save edge fixes, live co-op/PvP stress, save migration checks and
real-fight performance) and Part P for round 10 (30-minute two-player co-op
soak with host-hidden recovery, visibility/sleep and pause input fixes,
tab-close name flush, bfcache reset, boss-death races and all-five-arena
real-fight performance), and Part Q for round 11 (Discord sign-in, save v4 and
source-only Worker OAuth).

## 9. Where to make common changes

| Change | Files |
|---|---|
| Gameplay number (speed, damage, cooldown) | constants at top of `js/game.js` |
| New boon | `UPGRADES` / `BOON_POOLS` (`js/core.js`) plus its effect in `game.js` |
| New stage/boss tuning | `BOSSES`, `ARENAS`, `ENEMY_SETS` in `js/game.js` |
| Blocked names | `js/namefilter.js` |
| HUD layout or menu text | `index.html`, `style.css` |
| Online player count | `js/presence.js`, `presence/worker.js`, `presence/manifest.json` |
| Discord sign-in | `js/discord.js` (`CLIENT_ID`, popup + one-time code client), `js/game.js` (`discordLocked`, `applyDiscordSignIn`, `signOutDiscord`, `syncDiscordUi`), `presence/worker.js` (`/auth/discord/*`), `presence/schema.sql`, `assets/discord-logo.svg`; tests in `tests/discord.test.cjs` |
| Shared online leaderboard | `js/leaderboard.js`, shared helpers in `js/game.js`, `presence/worker.js` (`/leaderboard`), `presence/schema.sql`; tests in `tests/leaderboard.test.cjs` and `tests/presence.test.cjs` |
| Save format | `js/core.js` `parseSave` + `SAVE_OPTS` in `js/game.js` |
| Projectile visuals | `IB.Core.projectileFlight`, `js/fxart.js` `drawProjectile`/`drawProjectileShadow`, vector fallback in `js/art.js` |
| Sigrún axe (double-bit is live) | `tools/make_sigrun_axes.py` writes the live `assets/sprites/sigrun.png` and portrait from `assets/sprites/sigrun_sword_base.png`; `tools/make_axe_boon_icons.py` writes `assets/icons/boons/axe/`; `CREDITS.md`/`CHANGELOG.md` note |
| 50% boss transformations | `js/bosstransform.js` (10 calm boss-specific back/front overlays and subtle sprite tints; Syldr Ashen Veil kept as reference; no crack/bolt/chain/crystal strokes), hooks in `js/art.js` (incl. `drawTransformShield`/`drawBossImmuneLabel` IMMUNE cue) and `js/sprites.js`, always on, with `snapBoss` fields `tf` (fixed 1 for wire compatibility) and `im` sent to guests; balance constants/functions in `js/game.js` (`BOSS_TRANSFORM_TAKEN_MUL` 0.75, `BOSS_TRANSFORM_DMG_MUL` 1.15, `BOSS_TRANSFORM_SPEED_MUL` 1.06, `bossTfImmune`, `bossTransformDamage`, `bossBlockedByTransform`, `bossTransformOutMul`, guest fx `tfImmune`); tests in `tests/boss-phase2-balance.test.cjs` |
| Wire format | `snap*` helpers, `hostHandle*` / `HOST_HANDLERS` and `applySnapshot*` / `SNAPSHOT_SCREENS` in `js/game.js`, then `docs/API.md` |
| Class lock / end current run / volume panel | `IB.Core.canChangeClass` / `volumePanelKey`; `hasRunInProgress`, `syncClassLock`, `syncRunControls`, `confirmEndRun`, `setSavedClass`, `hostHandleClass`, `js/audio.js` `syncPanel` |
| Co-op name / lobby rules | `IB.Core.resolvePlayerName` / `cleanParty` / `partyFromRun`; `setSavedName`, `hostHandleJoin/Name/Class`, `renderRunBoard` |


## Round 19 additions (2026-12-30)

- **Passive boons** live in `IB.Core.PASSIVE_BOONS` and the per-class `BOON_POOLS` (own weight 3). `statsFor()` computes `passiveProjectile`/`passiveZone`/`passiveStacks` with the stack formulas; boss upgrades append a copy of the base id to `p.upgrades` and stay repeatable through `bossUpgradeChoicesFor`.
- **Simulation:** `updatePassiveCombat(dt)` runs after player updates on the host only. Projectiles use the fixed `passiveProjectiles` pool (cap 32): spawn at the weapon hand (`passiveSpawnPoint`, 26 px forward), retarget the nearest living enemy in range when the current target dies or leaves, steer with `Core.angDiff` (turn rate 8.5 rad/s), move on the 0.62 floor plane (renderer lifts 52 px), hit within 16 px + target radius, call `passiveDamageEnemy`/`passiveDamageBoss` (score, damage record, boss transform resistance, shared knockback with `st.knockback`), die on hit and leave one extra target for Gungnir's Shade. Zones use the fixed `passiveZones` pool (cap 8): tick once per interval, damage and push every foe inside the 0.40-squashed ellipse, follow the player and pulse on tick.
- **Rendering:** `drawPassiveZone` runs in the ground layer under ground blood, telegraphs, markers and fighters; `drawPassiveProjectile` runs in the overlay above fighters; `drawArenaTint` runs after the overlay and before DOM UI. Zones are drawn pixel rings in the class colour with marks and a faint interior shadow; projectiles are the real 32x32 CC0 fx strips nearest-neighbour (Fenrir's Fang uses a cached crimson palette map).
- **Multiplayer/saves:** snapshots carry `pp`/`pz`; guests apply them in `applySnapshot`; solo wave picks and passive boss rewards push into `save.upgrades` (cap 500); stage and boss resets call `clearPassiveEffects`.
- **Picker:** `passiveOptionHtml` reuses `upgradeCardOpenHtml`, `upgradeCardClass`, `upgradeNowLine`, `upgradeCtaHtml` and the live CSS classes; only the gold PASSIVE tag, stack numeral, kind/flavour lines, NOW line and next-stack value plate differ. `passiveUpgradeOptionHtml` builds boss passive rows.
- **Post effects:** the glass post pass (`updateGlassPost`) builds a 640x360 full-range displacement map (`GLASS_MAP_RANGE = 64`, `glassMapScale` 0.25..2) and writes `scale`/blur to the three SVG filters; the barrel math in `Core.glassWarpPoint` is unchanged. `updateFringeFilter` sets `FRINGE_MAX_SPLIT = 0.00075` on the fresnel map with `fringeSplitScale` halving it under reduced motion.
- **Tests:** `tests/round19-passive-crt.test.cjs` (7 tests) covers values/formulas, pools, cards, boss stacks, icons/SFX, simulation markup/order, and both post passes; `tests/round14-settings-glass-bloom.test.cjs`, `round12-crt-fringe.test.cjs`, `round15-final.test.cjs`, `round2-audit.test.cjs`, `core.test.cjs`, `feature-turn.test.cjs`, `round4-audit.test.cjs`, `round8-rune-rail.test.cjs` and `round10.test.cjs` were updated for 24 boons, the new map encoding and passive boss rewards.


## Round 20 additions (2026-12-30)

- **Single font and palette:** every `c.font` in `js/art.js` uses `PIXEL_FONT`; `style.css` routes all three font variables and native controls to VT323; only `assets/fonts/VT323-Regular.ttf` remains. `Art.BLOOD_SPLAT_PAL` and `BLOOD_COL` carry the muted palettes; ground splats are stamped once into per-slot cached sprites (`bloodMarkSprite`, `bloodInkRect`, `groundBloodRedraw`) and invalidated by `GROUND_BLOOD_STATE.rev`.
- **Boss card and cracks:** `drawBossIntroCard` (band, kicker, diamonds, title, divider, subtitle) runs only for intro kickers starting with `BOSS `, is cached at 1280x180, and is the only banner without cloth tilt. `doomFissureFx` keeps the same shapes/count with thinner outline (8), glow (26), main (3.4), hot (1.4) and branch (1.5) strokes. `drawOverlayLayer` toggles `#stage.boss-card-up` so the score plate and corner buttons do not cover the card on short screens.
- **Combat rules:** `Core.stageBossIndex`, `stageLiveCap`, `stageWaveTotal`, `stageWaveRespawns`, `stageWaveSpawnGap`, `stageWaveOpening` and `stageWaveSpec(..., bossIndex)` grow wave size linearly from boss 1 to boss 10: wave total = `min(32, base + bossIndex)` (one extra enemy per defeated boss, capped at 32), live cap 6 to 15 (`6 + bossIndex`, 15 on screen at once), spawn gap shortens by 0.28 s per boss with a 0.9 s floor, and the replacement quota rises +1 per boss (capped at `total − opening`), while keeping the wave spread, party scaling and the 32 total cap. Bosses multiply base health by `1.18^bossIndex` and base damage by `1.09^bossIndex` under cycle and boon scaling; gold boss upgrades grow in strength as more are held (`1.16^(n-1)`) and their power still counts in `boonExtraPowerFor` with synergies. Enemy melee telegraphs are stored on `e.attackTg`; `cancelEnemyAttackOnKnockback` / `applyKnockbackStagger` cancel regular enemy windup/recover to idle with stagger and the short 0.55 s cooldown reset (bosses skipped) on the host. `drawPlayerAttack` draws the pixel floor aim wedge/line first at the feet, then translates to the player's feet before the floor squash for the weapon swing FX; enemy and boss markers are untouched (the charged release glow stroke is weapon FX, not a ground marker). The shared `Core.FIGHTER_SCALE = 0.85` factor (named `FIGHTER_SCALE` in `js/game.js`, read from `IB.Core.FIGHTER_SCALE` in `art.js`/`sprites.js`/`enemyart.js`) scales players, foes, bosses, hitboxes, reach, projectiles, slams, breath, rings and markers together. Stage replacements are no longer kill-triggered or gap-paced: on every update `stageSpawnTick` fills every free slot up to the wave live cap from the shared reserve, spending `stageScheduledLeft` first and then `stageRespawnsLeft`; one kill refills one slot on the next tick, and a multi-kill or wave start fills every open slot at once. The timed reinforcement pool no longer has a separate clock and is folded into that reserve. The dead `maybeRespawnStageFoe`/`spawnStageReplacement`/`stageRespawnKind` helpers are gone. Regular hits never cancel, stagger or freeze a running boss attack; bosses keep their attack phase and telegraphs while damage and flash land, regular foes still cancel on knockback, and only boss death clears pending projectiles, telegraphs and rings (`cancelBossTelegraphs` removed). Stage foes spawn in about 0.55 s and bosses about 1.35 s, staying immune and harmless during the entrance; the host snapshot `ai`/`aif` drives the co-op entrance. All 12 named synergies remain documented in `README.md` and `docs/API.md`.
- **Worker mirror:** `presence/worker.js` mirrors the boss-index wave scaling for score caps and co-op damage bounds; preview and production were redeployed and published on 2026-12-30.
- **Tests:** `tests/round20.test.cjs` (11 tests) plus updated `attack-origin`, `ui`, `round18-handoff`, `boss-arena-splits`

## Round 22 elemental boons and Combo Surges

- **Rules (`js/core.js`):** five elements, ten elemental boons, ten pair combos and one-shot Surges live in `ELEMENTS`, `ELEMENT_BOONS`, `ELEMENT_COMBOS` and `ELEMENT_SURGES` with lookup helpers (`elementBoonDef`, `elementBoonOf`, `elementCounts`, `elementPresence`, `elementComboById`, `elementSurgeById`). Element boons sit in every class common pool; element pairs activate combos through `activeSynergies`; fired Surge ids are validated and saved in `save.surges` and reset on a new run.
- **Combat (`js/game.js`):** host-authoritative on-hit effects cover burn, chill, freeze, quagmire, steam burst, storm call and surge bursts; Art hits count as hits for elemental counters and surges. Every boss damage path uses `bossFractionalDamage`/`bossTransformDamage` so the phase-1 50% floor and phase-2 0.75x multiplier still hold.
- **UI:** the picker shows element colour, sigil chip and gold combo lines; the synergy banner shows requirement chips; the run board lists Tempers, Arts, Runes, active Rune Combos and Surges fired.

## Round 23 Three Rails and audit round 1

- **Three Rails (`js/core.js`):** `BOON_FAMILIES`, `TEMPER_BOON_IDS`, `TEMPER_STACK_CAP`, `ART_STACK_CAP`, `classArtIds`, `boonFamily`, `classTemperIds` and `rollThreeRailsFor` build each offer as one Temper, one class Art and one Rune; a class with no Art gets a second Temper. Each rail offers only boons under its cap (Tempers/Arts below III, Runes unowned); a capped/owned rail is dropped, so the picker never offers a capped or owned boon.
- **Audit round 1 (`js/game.js`, `js/art.js`):** `bossFractionalDamage`/`bossTransformDamage` cover elemental hits, burn ticks (`bossBurnTickRaw`), molten patches (`patchDamageAmount`/`patchDamageFx`/`finishPatchDamage`), Shield Wall reflection and Windrider dash; burn time holds during transform immunity. `allowPeerReplace` validates same-peer reconnects before `replaceStaleConn`: active PvP rooms answer `busy`, and PvE validates the join/name before replacing the old link. Hot helpers avoid per-frame allocations (`clampObjToArena`, `getLocalPlayer`, `randomAlive`, `updateEnemies`), and arena tint/particle colours are cached. `tests/audit-r1.test.cjs` covers the regressions.

## Audit round 11

- **Saved wave resume (`js/game.js`):** `startRound()` opens the arena entrance before `resumeSavedStageWave()` runs, and `spawnStageEnemies()` returns while the entrance is active, so a saved solo wave II/III call was dropped and `releaseArenaEntranceSpawns()` spawned wave 0. `resumeSavedStageWave()` now checks `arenaEntranceActive()` and stores the saved wave in `game.pendingStageWave`; `releaseArenaEntranceSpawns()` consumes it through `beginStageWave(saved)` before the normal `spawnStageEnemies(game.roundIndex, 0)` fallback. Saved boss wave 3 still calls `beginBossFight()` directly, and `resetStartRunState`, `startRound`, `beginBossFight` and `clearRaidVisuals` clear the queue. `tests/audit-round11.test.cjs` covers the resume and reset paths.

## Audit round 12

- **Queue reset contract (`js/game.js`):** `enterEndState()` clears `game.pendingStageWave` and the arena entrance (`arenaIntroActive`, `arenaIntroT`) so a death during the entrance cannot leave a queued save wave or overlay behind; `resetPvpRoundState()` clears the same fields when a duel round starts. `tests/audit-round12.test.cjs` (4 tests) covers these resets, single-use saved wave resume, fresh/boss/co-op/practice starts, and pause/quit behavior.

## Audit round 13

- **Pause/end frame contract (`js/game.js`):** `hostFrameSimulation(dt)` only accumulates fixed-step time while `game.state === 'playing'`; paused, menu, upgrade and ended frames reset `acc = 0` and skip `updateGame`, so resuming or starting a run cannot run five catch-up steps into boss timers, burn/chill timers or status effects. Playing frames keep the five-step cap, and playing/paused/ended frames still call `syncHud()`. `tests/audit-round13.test.cjs` (3 tests) covers this contract plus touch joystick pointer ownership (the joystick only accepts moves from the owning pointer and ignores a second pointer down).

## Audit round 14

- **Long-frame stall contract (`js/game.js`):** `frame(now)` computes the raw frame gap and calls `noteLongFrameStall(rawDt, now)` before `netTick()` and `tickUpgradeLock(now)`. A gap over `STALL_FRAME_S` (1 s; round 16 raised it from 0.5 s so 2-10 FPS and 0.5-1 s play count real time) pauses the 1 s picker lock, refreshes host peer silence clocks (`refreshHostPeerSeen(now)`), shifts the host 30 s picker deadline by the stall time, and resets a stalled guest's host-silence, input-ack and picker keepalive clocks. Hidden time stays counted once: `noteVisibleWake()` adds hidden time to `game.upgradeAt` and resyncs `lastFrame` to wake time. Fixed-step play still clamps frame dt to 0.1 s and caps catch-up at five 1/60 s steps, so a stall cannot skip boss phases, wave transition timers or the arena entrance. `paintSharedBoard()` repaints an open victory ledger from the merged rows when the shared board refresh lands. `tests/audit-round14.test.cjs` (5 tests) covers these rules.

## Audit round 15

- **Stall active-time contract (`js/game.js`):** `noteLongFrameStall(rawDt, now)` treats each frame gap as at most `STALL_FRAME_S` (1 s) of active time and skips only the stalled excess (`missedMs = (rawDt - STALL_FRAME_S) * 1000`). A host adds `missedMs` to `game.upgradeAt` during the picker and shifts peer silence clocks with `shiftHostPeerSeen(missedMs)`; a stalled guest shifts `lastHostSeenAt` and any pending `inputUnackedSince` with `shiftGuestStallClock(missedMs, now)`; the picker lock clock is held at `now - STALL_FRAME_S * 1000`. Frames up to 1 s count full real time, so 30 s auto-pick, 7 s host-silence timeouts and the 1 s lock still fire on time under sustained 1 FPS play. A stall during the arena entrance or boss phases does not touch the picker deadline; fixed-step play keeps the 0.1 s dt clamp and five-step cap. Exact 30 s deadlines stay un-picked until past 30 s.
- **Controls guide focus (`js/game.js`):** `restoreDialogFocusSoon(back)` queues one next-task focus fallback when `document.activeElement` is BODY or unset after closing; `hideControlsIntro(mark)` calls it after its immediate focus return, so Escape on HOW TO FIGHT returns focus to the trigger even when the browser moves focus to BODY as the focused dismiss button hides. Clicking dismiss still returns focus at once. `tests/audit-round15.test.cjs` (4 tests) covers these rules.

## Audit round 16

- **Stall threshold (`js/game.js`):** `STALL_FRAME_S = 1` (was 0.5 s). Steady 2/3/5/10 FPS and a 0.5-1 s frame pattern all count full real time, so the 30 s picker auto-pick, the 1 s picker lock and guest silence clocks stay exact and the guest stays in step. Isolated gaps over 1 s still count at most 1 s of active time and skip only `missedMs = (rawDt - 1) * 1000`. `tests/audit-round16.test.cjs` covers these patterns, isolated gaps, and updated round 14/15 expectations.
- **HUD score fit (`js/game.js`, `style.css`):** `scoreFitScale(txt)` returns `min(1, 7.5 / len)`; `syncHudScores()` writes it to `--score-scale` on `#scoreNum` and to `--best-scale` on `#bestNum`, and both desktop and phone font-size rules for `.score-num` and `.best-row .best-val` multiply by those variables. `1,234,567` and longer scores, and long BEST totals up to the 1e9 clamp, stay fully visible in the fixed HUD plate instead of clipping or shoving the cycle/difficulty chips past the plate edge.
- **Boon card wrapping (`style.css`):** `#upgrade .upgrade-name` and `#upgrade .upgrade-plate-detail` use `white-space: normal; overflow-wrap: anywhere` with `overflow: visible; text-overflow: clip`, so long names such as `STAGGERING CLEAVE UPGRADED` wrap under the name and long plate details wrap inside the plate on phone instead of overlapping the stats column or truncating.
- **Tests and docs:** `tests/audit-round16.test.cjs` (4 tests) covers the frame-rate patterns, gap cap, score scale and wrap rules; README, `CHANGELOG.md`, `docs/API.md`, this file and `AGENTS.md` match the 1 s threshold and visual fixes.

## Audit round 17

- **Picker reload checkpoint (`js/game.js`):** `beginUpgradePhase()` calls `rememberSoloPicker()` for solo non-practice runs, storing a validated `{ kind, round, wave, choices, cycle, score, kills, runTime, maxCombo }` object in localStorage key `ironblood.pending-pick.v1` before the card is picked. On the next PLAY, `finishStartGame()` calls `resumeSoloPendingPick()`, which checks the save cycle/round/wave and reopens the same three cards with the restored run totals, setting `arenaIntroLast` to the current arena so the next boss in the same arena does not replay the entrance. The checkpoint is cleared by the wave/boss pick handlers, `enterEndState()` and `applyFreshSaga()`; corrupt, stale, mismatched or unknown-boon data is rejected and removed. `tests/audit-round17.test.cjs` covers exact restore, validation and clearing.
- **Save-cap progress (`js/game.js`):** `saveSoloWavePick()` and `saveSoloKeptPick()` stop appending boons at `Core.SAVE_UPGRADES_MAX` (500) but still advance `save.wave` and `save.highestBoss`, so a reload cannot replay cleared progress.
- **Rescale phase trigger (`js/game.js`):** `rescaleBossForParty()` calls `checkPhase(boss)` after updating hp/maxHp; a party-size rescale that rounds a phase-1 boss onto the exact 50% floor starts phase 2 instead of waiting for another hit.
- **Shared ledger write-ahead (`js/game.js`):** `submitRemoteRun()` calls `setPendingEndRun(run)` before the request starts, persisting the cleaned run in `ironblood.pending-run.v1`. `boot()` calls `submitPendingEndRun()` so a reload just after victory retries the same run id; the Worker upserts by run id, so a late success cannot duplicate the ledger row. `resetStartRunState()` clears the waiting run on a fresh run start. `tests/audit-round17.test.cjs` (7 tests total) covers this retry, all ten boss phase-2 tables and once-only starts, the cap progress, the rescale trigger and the settings save round trip.
- **Boss and arena loop check:** all ten `BOSSES` entries have rage rotations mapped in `BOSS_ATTACKS` and `startRage()`/`checkPhase()` enter phase 2 once; a local browser pass over all ten bosses and the arena entrance/clear transitions found no stalls, skipped waves or lost rewards. Settings (`musicVol`, `sfxVol`, `crt`, `fringe`, `glass`, `bloom`, `blood`, `difficulty`, `class`, `name`, `controlsShown`) survive a parse/rewrite round trip.

## Pixel mockup pass (2026-12-31)

- **Shared grid helpers (`js/art.js`, `IB.Draw`):** `floorSquash()` returns the one floor-plane axis (GYS 0.62); `floorPoint`, `floorEllipse`, `bayer4`, `snapPx` and `pixelateEffect` (quarter-scale offscreen surface, 5 alpha levels through a 4x4 Bayer matrix, smoothing off) back every ground marker, telegraph, ring, zone/rune ring, shadow, aura, breath cone, projectile and element patch. Zone and rune rings keep the explicit 0.40 squash; pickups keep the spec 13x5 2 px shadow.
- **Art passes:** `js/bosstransform.js` pixelates phase-2 boss shapes on the 4 px grid while glow stays smooth; `js/arenaart.js` redraws Frozen Pass, Drowned Hall, Doomspire and Storm-Howe hazards as 4 px block art at the same `IB.ENV` positions; `js/enemyart.js` draws the 32x32 CC0 Leozlk heart with block glow, shadow and motes; `js/fxart.js` and `js/art.js` pixelate projectiles, breath, aura, regular-foe hit flash, particles and player attack swings (the boss hit flash overlay and its timer were removed; boss aura, phase-2 transform, intro and death effects are unchanged); `js/game.js` draws element patches as blocks.
- **Rune ring:** `drawPassiveZoneElements` draws one 4 px sector per held rune in `RUNE_RING_ORDER` order outside the zone ring, hot every fifth block, with rune notches and a 6 px dark backing 2 px down.
- **End screen:** the exact spec `#end` CSS block in `style.css` restyles VALHALLA WAITS, SAGA COMPLETE, practice and co-op end cards, the flat gold NEW HIGHEST SAGA chip and the ghost leave-party button.

## Rounds 24 and 25 menu restyle

- **Round 24:** Option A home panel with the 500 px right panel, header icon buttons, SOLO SAGA / MULTIPLAYER cards, CURRENT SAGA save card, equal LEADERBOARD / HOW TO FIGHT actions, name field and Discord sign-in strip.
- **Round 25:** VT323-only setup, multiplayer and leaderboard restyle with class-colour cards, square gold LOCKED IN tag, red-picked difficulty buttons, flat multiplayer cards and square chips, join class picker, sticky ledger header, class-colour rows and 40 px phone targets; ids, ARIA roles, keyboard paths and gameplay stay unchanged., `wave-pacing`, `refactor`, `longer-waves` and `wave-three` tests.


## Audit round 18

- **Three Rails picker caps (`js/core.js`, `js/game.js`):** `railReadyPick()` returns only under-cap choices (null when none); `rollRailTemper()` no longer falls back to all Tempers, `rollRailArt()` falls back only to under-cap Tempers, and `rollRailRune()` returns only unowned Runes. `autoFinishEmptyUpgrade()` closes an empty picker rather than softlocking, and `hostCheckUpgradeDone()` counts a player with no offer as done. Runes are single-copy: `applyBoonStats()` applies one elemental effect per id and `parseSaveUpgrades()` collapses legacy duplicate Rune ids; `parseSaveBoonUpgrades()` keeps only unique upgrades whose base boon the save owns and rejects passives.
- **Boon fixes:** `permafrost` combo copy states bosses are immune, matching `applyFreeze()`'s Rule A immunity. `dashPassEnemies()`/`dashPassBoss()` call `recordElementHit()` so Windrider dash hits count for Undercurrent kills within 3 s.
- **Shared ledger concurrency (`js/game.js`):** `pendingRunMatches(run)` checks the pending run id before a submit success clears `pendingEndRun` or a failure restores it, so a late old request cannot erase or replace a newer waiting run; `retryPendingRunFromBoard()` retries a signed-in waiting run when the leaderboard opens. `tests/audit-round18.test.cjs` (5 tests) covers these fixes; full suite 725 tests pass, complexity, game-splits and art-splits guards pass.

## Audit round 19

- **Heavy-load measurement (`tools/_r19_bench.cjs`):** software headless Chromium at 1280x720, 600 frames with the on-screen cap filled (late-wave foes plus the full post-boss count), many boons, blood/sparks, elemental patches and a phase-2 boss. Paired baseline (live `js/bosstransform.js` route override) vs current code: average frame 14.683 -> 10.737 ms, p50 13.2 -> 9.3 ms, p95 24.2 -> 20.0 ms, p99 32.3 -> 31.5 ms, max 64.6 -> 48.6 ms, render 14.258 -> 10.267 ms, update 0.426 -> 0.47 ms, JS heap max 188.59 -> 64.70 MB, average heap 99.04 -> 33.18 MB, zero page errors. The dominant cost was the phase-2 boss transform pixel pass (`getImageData` + `pixelateRGBA` + `putImageData` + allocations each frame).
- **Boss transform (`js/bosstransform.js`):** each boss/layer pair caches its `ImageData` (`pair.img`) and packed `Uint32Array` output (`pair.out32`) on the block canvas object; `PIX_EXTENTS` gives the painted rect per boss/layer (measured with `tools/_r19_bounds.cjs`, parity checked by `tools/_r19_parity.cjs`: 120 cases, zero differing pixels), so `getImageData` reads only that rect and the cached full-block `putImageData` overwrites the block canvas without `clearRect`. `pixelateInto`/`pixelateRect` average 4x4 cells into packed RGBA and paint only 4 px blocks; `pixelateRGBA(src,w,h)` still returns a fresh buffer for tests/API, and `willReadFrequently` is not set because a local test gave faster readback without it. Particles, blood, effects and boss art look the same.
- **Per-frame allocation cuts (`js/game.js`, `js/core.js`, `js/art.js`):** `stepIcePatch`/`stepMoltenPatch` use shared `patchHitEnemies`/`patchHitBoss` scratch arrays and helpers (`patchBossHittable`, `collectPatchHits`, `patchDamageForTarget`, `finishPatchDamage`) instead of per-target objects; `enemyElementFrame`/`bossElementFrame` reuse a result object on `._frame`; `Core.elementPresence(list, out)` and `elementIdsForPlayer(p, out)` fill caller-owned arrays without temporary counts objects, and `syncPassiveZoneView` reuses `v.els`; patch fill colours come from precomputed `ELEMENT_PATCH_FILL` strings. `drawFloatingTexts` caches `fontStr`; `drawParticles` batches spark/ember/dot particles through `drawSparkFast`/`drawEmberFast`/`drawDotFast` with one `save`/`restore` and identical fills, with the smoke/shard fallback unchanged.
- **Bounds and resources checked:** player blood pools, particles, floating texts, bursts, afterimages, element patches and coin/effect arrays have existing caps and expire or are pooled; timers/listeners are added once at boot with removal on teardown/hidden paths; solo saves keep boon lists capped at 500 entries with duplicate/orphan filtering, and no unbounded save growth or long-run slowdown was found beyond the per-frame allocation and pixel-pass costs above. No save format change; old saves still load.
- **Tests and docs:** `tests/audit-round19.test.cjs` (7 tests) covers boss pixel parity and fresh `pixelateRGBA` buffer, rect-sized reads and cached buffer reuse, `elementPresence` output reuse, frame/passive scratch reuse, patch target scratch, batched particle fill equivalence and cached floating font. `tests/fix-turn.test.cjs` and `tests/round7-audit.test.cjs` source regexes now match `f.stop = false` in `bossElementFrame`; `README.md`, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md` were updated. Full suite 731 tests pass; coverage 92.10 % lines / 97.53 % branches / 78.39 % functions; complexity, game-splits and art-splits guards pass.

## Round 20 phone fixes

- **Touch controls after a boon pick (`js/game.js`):** controls were hidden when the picker opened and restored only by scattered transition helpers, so a missed or overlapping transition could leave them hidden for the rest of the wave. `touchControlsWanted()` derives visibility from `game.state === 'playing'`, `isTouch` and the closed pause/saga/settings/controls overlays; `syncTouchControlsVisibility()` runs every frame and toggles only on change. The existing `beginStageWave`, `beginBossFight` and `startRound` restores stay; together with the frame sync they cover wave and boss picks, pause/resume and arena entrance. Desktop is unchanged.
- **Settings panel and the room-code field (`js/game.js`):** `openSettingsPanel()` had no game-state guard and could open over the multiplayer/modes/lobby/join screens where `#modeJoinCode` lives, letting the BLOOD row cover the field. It now opens only when `game.state` is `menu`, `playing` (pauses first) or `paused`; opening multiplayer/lobby/join overlays already calls `hideAllOverlays()` and closes settings.
- **Phone pause controls (`style.css`, `js/game.js`):** `body.touch` rules already swapped the desktop key list for touch rows, but a phone that missed the JS class still saw desktop keys. A `@media (pointer: coarse)` block now hides `.desktop-keys`, shows `.touch-keys` as the same 2-column 40 px grid and hides the keyboard press hint; `isTouch` also checks `any-pointer: coarse`, `hover: none` and `ontouchstart`.
- **Rotate screen look (`index.html`, `style.css`):** added the `.rotate-kicker` line (`THE SHIELD WALL AWAITS`) in gold `#d9c49b`, changed `.rotate-title` and `.rotate-sub` to bone `#efe2c6`, and kept the menu panel `#130c0c`, 3px `#46372d` border, square corners, `8px 8px 0 #000` shadow and VT323 text. The existing heading/caption wording, rune markup, portrait coarse-pointer media query and reduced-motion rule stay.
- **Tests:** `tests/phone-fixes-round20.test.cjs` (4 tests) covers each fix; `tests/round6-saga.test.cjs` rotate token expectations updated. Full suite 735 tests pass; coverage 92.10 % lines / 97.53 % branches / 78.39 % functions; complexity, game-splits and art-splits guards pass.

## Audit round 20 co-op and desktop

- **Co-op board cleanup (`js/game.js`):** `removePlayerFromRaid()` deletes the departing player's key from `game.damage.players`, `game.fightDamage.players` and `game.fightBoard.players` before sending the next snapshot. The end board and party list therefore count only current players, and a rejoining guest starts with no stale duplicate row from the earlier connection.
- **Shared ledger concurrency (`js/game.js`):** `endRunSubmitInFlight` holds the run id of the POST already in flight. `submitRemoteRun()` and `submitPendingEndRun()` ignore a duplicate request for that same id, and `finishSharedSubmit()` plus the failure/catch paths clear the marker. The victory board's `retryPendingRunFromBoard()` no longer double-posts the run just started by `endGame()`, while a failed post still stays in `ironblood.pending-run.v1` for a later retry.
- **Desktop focus (`js/game.js`):** `openSettingsPanel()` remembers the trigger before pausing play, and `closeSettingsPanel()` returns focus to the visible pause card's Resume button when the pause overlay is open; from the menu it still returns focus to the settings trigger.
- **Tests and browser checks:** `tests/audit-round20-coop.test.cjs`, `tests/audit-round20-leaderboard.test.cjs` and `tests/audit-round20-desktop.test.cjs` (5 tests total). A two-window live probe covered bad code, room creation, join by code, full room, lobby leave/rejoin, freed-slot rejoin, both paused, both pick orders, boss phase 2, guest leave/rejoin mid-boss, shared board after the run and host leaving. A 1280x720 desktop probe covered movement, attack, dash, P/Escape pause, blur input clearing, fullscreen and focus after closing settings, leaderboard, saga and quit-confirm panels.

## Audit round 23 full-run HUD fixes

- **Full live solo run:** Halvar / Easy, CRT off, normal keyboard controls, wave 1 through Nidhogg phase 2 to SAGA COMPLETE (12:06 game time, 39 single boon picks), then the local audit board showed the row marked `YOUR RUN` with 10/10 bosses. All wave starts were immediate except wave I after a new-arena boss reward, which begins when the arena entrance ends (existing `spawnStageEnemies`/`releaseArenaEntranceSpawns` rule). No repeated picker, stalled boon, progressive slow-down or failed request was seen.
- **HUD BEST fit and phone score fit:** `syncHudScores()` sets `--best-scale` on `#bestNum` from `scoreFitScale(btxt)`; desktop and phone `.best-row .best-val` font sizes multiply by it so a 1e9 BEST value leaves `.score-meta` equal to its plate width and keeps the difficulty chip in view. The 7.5 numerator also keeps `1,000,000,000` inside the phone's 103 px score box without the ellipsis seen at 104/103 px.
- **Integer max health:** `statsFor()` ends with `st.hp = Math.round(st.hp);`, so gold boss upgrades never leave fractional `maxHp` (`100 + p.stats.hp`) in the HUD or health math.
- **Tests:** `tests/audit-round23.test.cjs` (2 tests) and the updated `tests/round15-final.test.cjs` CSS match; 754 tests pass, coverage 93.29 % lines / 95.76 % branches / 80.40 % functions, guards 14/14.

## Audit round 24 soak and multiplayer resilience

- **Soak numbers:** the live page ran 20:00 of accumulated game time (25:24 wall; two full cycles plus 27 s into cycle 3, 49 upgrades and 18 boon upgrades, score 5,284,662 at the end), across every arena and multiple bosses of game time in one tab with normal keyboard controls (Halvar / Easy, CRT off, sound on), across two full cycles, all arenas and multiple bosses, auto-retrying after the victory board. Samples: heap 7.78 → 13.69 → 17.15 MB; canvas 3.52 MB with 1 canvas; app listeners 149 → 149 → 149; timeouts 1 → 1 → 1; intervals 0 → 0 → 0; active audio sources 2 → 3 → 4, active gains 6 → 7 → 8; particles, texts, netFx, bursts, element patches and teleport log stayed under their fixed caps; frame avg 89.07 → 108.33 → 80.74 ms (headless SwiftShader; start/middle overlapped a concurrent local probe). The earlier 22-minute run cut by a runner restart is in `screenshots/round24/soak-report.pre-restart.json`.
- **Dead guest clock pause fix (`js/game.js`):** `refreshHostPeerSeen(now, pause)` adds only the idle delta to each `entry.lastSeen` when `pause` is true and stores the tick in `net.peerHoldAt`; `hostNetTick()` calls it for idle/lobby/upgrade/pause states and `coopEntranceClock(now)` calls it during arena entrances. Active ticks clear `net.peerHoldAt` in `checkSilentCoopGuests()` / `hostNetTick()`. `finishUpgradePhase()` calls `refreshHostPeerSeen()` only for PvP; co-op keeps earlier active silence, so a silent guest still drops after 30 s of total active play across waves and pickers. `hostUpgradeAutoPick(now)` holds the picker auto-pick condition used by `hostNetTick()`.
- **Session resilience verified in two windows:** host starts a run, guest joins, guest reloads mid-run and sees the same round/time with one player slot, dead guest removed at 30.0 s active play, guest joins after the first boss, host reload returns the guest to the menu with `The host closed the raid.`, guest offline returns to the menu with `OFFLINE — THE RAID ENDED. YOU CAN PLAY SOLO UNTIL YOU RECONNECT.` while the host continues alone, manual room rejoin restores two unique players with synced score/position, and both-submit records one host run while the guest button is disabled `WAITING FOR HOST`.
- **Security pass:** `Core.parseSaveState` clamps numeric fields and drops unknown upgrades/classes/difficulties and caps upgrade lists; `cleanRun*` clamps score 0..1e9, sanitises id/name/party and clamps cycle/bosses; `roomCodeFromUrl` / `normalizeRoomCode` keep 4-6 uppercase alphanumerics; roster/party/ledger HTML escapes text and uses `Core.safeColor`; no new unsafe sink found.
- **Tests:** `tests/audit-round24.test.cjs` (6 tests) covers soak caps, audio node cleanup, stale guest close, offline guest/run ownership, sanitising and active silence carrying across pickers. Updated picker/round14/16/17 tests and added `hostUpgradeAutoPick` to their load lists. Full suite 760 tests pass; core coverage 93.29 % lines / 95.76 % branches / 80.40 % functions; complexity, game-splits and art-splits guards pass.

