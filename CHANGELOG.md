# Changelog
- 2026-12-31: Audit round 24 (20-minute live soak and multiplayer session resilience). One live page played Halvar / Easy with CRT off and normal keyboard controls for 20:00 of accumulated game time (25:24 wall; two full cycles plus 27 s into cycle 3, 49 upgrades and 18 boon upgrades, score 5,284,662 at the end), across every arena and multiple bosses of game time across two full cycles, every arena and multiple bosses, auto-retrying the victory board. Start / middle / end samples: JS heap 7.78 / 13.69 / 17.15 MB; canvas 1 / 1 canvas at 3.52 MB; app event listeners 149 / 149 / 149; active timeouts 1 / 1 / 1, intervals 0 / 0 / 0; active audio sources 2 → 3 → 4 and gains 6 → 7 → 8; particles, texts, enemies, telegraphs and projectiles stayed inside their caps; frame avg 89.07 / 108.33 / 80.74 ms in headless SwiftShader (the first two samples overlapped a concurrent local two-window probe, not game growth). The first soak run was cut by a runner restart after 22 minutes; its start/middle report is kept as `screenshots/round24/soak-report.pre-restart.json`, and the soak probe now registers its audio `ended` hooks without counting them as app listeners (`oAdd.call`), so listener counts are app-only. A real co-op bug was found and fixed: the 30 s active-play guest silence clock was reset to `now` on every picker/entrance/lobby/pause tick, so a dead guest whose host cleared each wave in under 30 s was never removed (observed in the live probe: 48 s with the guest still in the party). `refreshHostPeerSeen(now, true)` now pauses the clock by shifting `lastSeen` by idle time only, `net.peerHoldAt` tracks the pause, `coopEntranceClock()` uses the same pause, `finishUpgradePhase()` only resets the rival clock in PvP, and `hostNetTick()` calls `hostUpgradeAutoPick(now)` so the decision count stays under 10. Two-window session probe on the fixed build passed all checks: guest reload keeps state with no duplicate, dead guest removed at 30.0 s, late join after the first boss works, host reload returns the guest to the menu with `The host closed the raid.`, guest offline returns to the menu with the offline notice while the host keeps playing, manual rejoin gives two unique players with synced score/position, and at the end the host records one run while the guest button is disabled `WAITING FOR HOST`. Security pass confirmed saves clamp/cap/filter, runs clamp score 0..1e9 and sanitise id/name/party, room codes keep 4-6 uppercase alphanumerics, and roster/party/ledger HTML escapes names and validates colours. New `tests/audit-round24.test.cjs` (6 tests) covers soak caps, audio node cleanup, stale guest close, offline/run ownership, sanitising and active silence carrying across picker pauses; 760 tests pass, core coverage 93.29 % lines / 95.76 % branches / 80.40 % functions, complexity/split guards pass. Docs updated; Presence Worker not redeployed.
- 2026-12-31: Audit round 23 (full solo run and long-run HUD fixes). A full Halvar / Easy solo run on the live build played from wave 1 through boss 10 to SAGA COMPLETE (15:32 wall, 12:06 game time, 39 boon picks, 10 bosses, 11,612,278 points) using normal keyboard controls with CRT off, then posted to the local audit board, which showed the run marked YOUR RUN. Two real long-run bugs were found and fixed. (1) The HUD BEST number did not scale with long values, so a high best score pushed `.score-meta` past the plate and clipped the difficulty chip at 1280x720 and 844x390; `syncHudScores()` now sets `--best-scale` on `#bestNum` with `scoreFitScale(btxt)`, and both desktop and phone `.best-row .best-val` font sizes multiply by it. The same max-value probe showed the phone score line ellipsizing `1,000,000,000` (104/103 px), so `scoreFitScale(txt)` now uses `7.5 / len` instead of `8.2 / len`; 7+ digit totals shrink enough for the phone's 103 px score box, while 7-character and shorter values keep full size. (2) Gold boss upgrades scale smoothly (`1.16^(n-1)`), so Vigor left fractional max health (for example `311/311.0204994559999` and `412/411.7048935188725`) in the HUD and damage math; `statsFor()` now rounds `st.hp` so max health is always a whole number. New `tests/audit-round23.test.cjs` (2 tests); `tests/round15-final.test.cjs` HUD CSS regex updated to accept the `--best-scale` factor. Live checks at 1280x720 and 844x390 confirmed clean console/network, boss 10 wave totals 21/25/29 with the rule, all wave sums and caps, and the phase-2 dodge/answer path. Full suite 754 tests pass; coverage 93.29 % lines / 95.76 % branches / 80.40 % functions; complexity, game-splits and art-splits guards pass.
- 2026-12-31: Audit round 22 (balance and fairness). Wave growth now follows the documented rule: each defeated boss adds one enemy to every later wave, capped at 32 per wave, with 15 on screen at once (`STAGE_LIVE_CAP_MAX = 15`, `stageLiveCap = min(15, 6 + boss)`, `stageWaveTotal = min(32, base + boss)`, `stageWaveRespawns = min(total - opening, 7 + extra + boss)`). Before, boss 10 solo totals were 89 (normal) / 149 (final) with a live cap of 24 and replacements could exceed `total - opening`; after, boss 10 solo totals are 21 / 29 with a live cap of 15, and every wave still sums to `opening + replacements + scheduled`. `idleBossSpeed` now reads `b.speedMul`, so boss-order, cycle, boon speed and difficulty scaling actually apply once to boss chase movement (boss 10 normal chase +28.8% over the old movement; Hard still 1.12x once). Guest local movement and synced guest motion now clamp to the arena floor ellipse (`Core.clampToArenaFloor(..., 22, ARENA)`), not a rectangle/box that let a unit reach a corner outside the arena; `clampToArenaFloor` also returns a point strictly inside to avoid float-edge misses. `saveBest` clamps stored best scores to 0..1e9. Class-only audit: all 10 element runes are offered to all 4 classes and their effects are class-agnostic; the 8 passive Arts (2 per class) and 5 named synergies requiring a single-class Temper (Sweeping Edge/Halvar, Skewer/Astrid, Riposte Master/Bjorn, Giant Feller/Sigrun, Shield Wall/Halvar) are class-exclusive by design and documented. New `tests/audit-round22.test.cjs` (6 tests); wave, Worker mirror, respawn-fill and score-cap tests updated; docs (README, docs/API.md, docs/ARCHITECTURE.md, docs/CODE-REVIEW.md, presence/README.md) match the code.

All notable changes to IRONBLOOD are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- 2026-12-31: Audit round 21 sound and loaded-files pass. The arena entrance now has its own `arenaEntrance` sound (the licensed boss bell at a softer 0.56 gain and 0.92 rate, reusing `sfx/bossSpawn.mp3` so the 13-file audio payload does not grow); it fires once when a new arena entrance starts on the host (`beginArenaEntranceForRound`) and once on the guest's inactive-to-active snapshot transition (`applySnapshotArenaEntrance`), never on repeated snapshots or same-arena rounds. Reduced motion now skips the arena entrance's full-screen white strike flash (`IB.ArenaEntrance.draw` checks `opts.reducedMotion`, passed by `drawArenaEntranceOverlay`); the entrance itself still draws. Turning CRT off now also removes the glass warp/bloom layer (`body.crt-off .glass-frame { display: none !important; }`) and disables pointer unwarping/redirect/touch capture (`glassUnwarpPoint`, `glassRedirectTarget`, `glassTouchEnabled`, `IB.PostFX.glassOn` check `save.crt === false`), so aim and clicks match the unwarped picture. Confirmed in a real browser (local 1280x720 with reduced motion): all 13 audio files decode with zero errors, SOUND/BLOOD/CRT toggles and both sliders save and reload, BLOOD off stays off, muting through in-raid settings during a boss fight stays muted after reload with master gain 0, entrance sound fires once, `swing` plays, and zero console errors or failed asset requests. New `tests/audit-round21-audio.test.cjs` (4 tests) and one new `tests/arena-entrance.test.cjs` reduced-motion flash test; `tests/arena-entrance.test.cjs` helper list includes `arenaEntranceSound`. Docs corrections: `docs/API.md` now describes `syncState(state)` and the real SFX names, the stable `Sound` toggle name, the default 70/85 volumes for old saves, CRT-off glass/pointer rules and the reduced-motion entrance flash skip; `CREDITS.md` notes the `element-icons.json` source sheet is not bundled. Full suite, coverage, complexity, game-splits and art-splits guards pass.
- 2026-12-31: Audit round 20 co-op/multiplayer and desktop pass. A co-op guest who leaves mid-raid has their player row removed from `game.damage`, `game.fightDamage` and `game.fightBoard` in `removePlayerFromRaid()`, so a departed guest no longer appears twice on the end/leaderboard board or carries into a rejoin (damage totals and shares also drop the stale row). A finished run now has an in-flight id guard (`endRunSubmitInFlight`): opening the victory board immediately after `endGame()` no longer sends a second POST of the same run while the first is pending, while a failed post still clears the marker and retries later. Closing the settings panel opened during play now returns focus to the pause card's Resume button (the trigger is remembered before pausing), instead of dropping focus to `body`; menu settings still return focus to their trigger. New `tests/audit-round20-coop.test.cjs` (1 test), `tests/audit-round20-leaderboard.test.cjs` (1 test) and `tests/audit-round20-desktop.test.cjs` (3 tests); `tests/audit-round18.test.cjs` state prefix updated. Two-window live probe covered bad code, room creation, join by code, lobby leave/rejoin, full 1v1 room and freed-slot rejoin, both paused, both boon-pick orders, co-op boss phase 2, guest leave/rejoin mid-boss, shared board after the run, and host leaving; desktop probe at 1280x720 covered movement, attack, dash, P/Escape pause, blur input clearing, settings/leaderboard/saga/quit focus and fullscreen. No visual change. Full suite, coverage, complexity, game-splits and art-splits guards pass.
- 2026-12-31: Round 20 phone fixes. Touch controls are now re-synced from the current play state every frame (`touchControlsWanted()` / `syncTouchControlsVisibility()`), and the existing wave/boss/round transition restores still run, so a boon pick cannot leave them hidden for the rest of a wave. `openSettingsPanel()` only opens from the menu or while playing/paused (playing pauses first), so the settings BLOOD row cannot open over the multiplayer room-code field. Coarse-pointer pause screens show the touch rows through a `(pointer: coarse)` CSS fallback as well as `body.touch`, and touch detection also checks `any-pointer: coarse`, `hover: none` and `ontouchstart`. The rotate-hint panel now uses the menu look: `#130c0c` panel, 3px `#46372d` border, square corners, `8px 8px 0 #000` shadow, VT323 text, a gold `#d9c49b` kicker (`THE SHIELD WALL AWAITS`), bone `#efe2c6` title and bone `#efe2c6` body text. New `tests/phone-fixes-round20.test.cjs` (4 tests); `tests/round6-saga.test.cjs` rotate-token expectations updated. Full suite, coverage, complexity, game-splits and art-splits guards pass.
- 2026-12-31: Audit round 19. Heavy-load frame time and memory pass (15-on-screen cap with late-wave enemies, many boons, blood and spark particles, elements and phase-2 boss together). The phase-2 boss transform no longer reads, pixelates and writes the full 528 px box every frame: per-boss/layer painted extents keep `getImageData`/`putImageData` to the painted rect, the `ImageData` and packed `Uint32Array` block output are cached and reused, and cell averaging writes packed RGBA pixels exactly (`pixelateRGBA(src,w,h)` still returns a fresh buffer; browser parity probe shows 0 differing pixels across 120 boss/layer/face/time cases). Per-frame allocations were removed from element patch damage (shared `patchHitEnemies`/`patchHitBoss` scratch instead of per-target objects), element frame/presence helpers (`_frame` reuse, `Core.elementPresence(list, out)` and `elementIdsForPlayer(p, out)` reusing output arrays), and floating text (cached `fontStr`); particles batch spark/ember/dot fast paths through one canvas state with identical colours. Paired 600-frame local heavy-load benchmark (software headless Chromium, same conditions): average frame 14.683 -> 10.737 ms (-26.9 %), p50 13.2 -> 9.3 ms, p95 24.2 -> 20.0 ms, p99 32.3 -> 31.5 ms, max 64.6 -> 48.6 ms, render 14.258 -> 10.267 ms (-28.0 %), JS heap max 188.59 -> 64.70 MB (-65.7 %) and average 99.04 -> 33.18 MB (-66.5 %), zero page errors. No visual change: particle counts, blood, effects, element patches and boss art are unchanged. New `tests/audit-round19.test.cjs` (7 tests) covers pixel parity/fresh buffer, rect reads and buffer reuse, `elementPresence` output reuse, element frame/passive list scratch reuse, patch target scratch, batched particle fill equivalence and cached font. Full suite 731 tests pass, coverage is 92.10 % lines / 97.53 % branches / 78.39 % functions, and complexity, game-splits and art-splits guards pass.
- 2026-12-31: Audit round 18. Three Rails no longer offers a capped Temper or Art at stack III or an already-owned Rune: `railReadyPick()` only returns under-cap picks, capped Temper/Art rails drop their row instead of repeating, and the all-owned Rune fallback is gone, so offers can have fewer than three rows and never repeat capped/owned boons in solo or co-op. Empty pickers auto-close (`autoFinishEmptyUpgrade`) instead of softlocking and a co-op player with no offer counts as done. Runes are single-copy: legacy duplicate Rune save entries collapse to one on load, `applyBoonStats()` applies one elemental effect per Rune, and crafted `boonUpgrades` without an owned non-passive base (or with passives/duplicates) are rejected on save load. The Permafrost combo card now states bosses are immune, matching Rule A, and Windrider dash hits record a hit so Undercurrent kill healing works within 3 s. The shared ledger guards `pendingEndRun` by run id (`pendingRunMatches`) so a late old submit success/failure cannot clear or overwrite a newer waiting run, and opening the leaderboard retries a signed-in waiting run before refresh. New `tests/audit-round18.test.cjs` (5 tests); `round23-three-rails` and source assertions updated. Full suite 725 tests pass, complexity, game-splits and art-splits guards pass; coverage checked with `npm run test:coverage`.
- 2026-12-31: Audit round 17. Reloading in a solo wave or boss picker no longer replays the cleared fight or drops the reward and score: the picker checkpoint is stored in `ironblood.pending-pick.v1` before the pick is made, the next PLAY restores the same three cards plus run score, kills, time and max combo via `resumeSoloPendingPick()`, the pending pick is cleared once the choice applies, and stale, foreign, malformed or script-like data is rejected. At the 500-boon save cap, `saveSoloWavePick()` and `saveSoloKeptPick()` still advance `save.wave` and `save.highestBoss`, so a reload cannot rewind that progress. `rescaleBossForParty()` calls `checkPhase(boss)` after updating health, so a party-size rescale that rounds the boss onto the exact 50% floor still starts phase 2. A finished run submitted to the shared ledger is written to `ironblood.pending-run.v1` before the network request and retried by `submitPendingEndRun()` on reload with the same run id (the Worker upserts by id, so a late success cannot double-count); a fresh run start clears the waiting slot. All ten bosses enter phase 2 once with mapped rage rotations, all arena transitions and save/reload checkpoints were checked in a local browser, and settings survive the save round trip. New `tests/audit-round17.test.cjs` (7 tests); `round4-audit` cap expectations updated. Full suite 720 tests pass, complexity, game-splits and art-splits guards pass, core coverage unchanged at 92.26 % lines / 97.95 % branches / 78.28 % functions. Updated README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md`.
- 2026-12-31: Audit round 16. Raised the long-frame stall threshold `STALL_FRAME_S` from 0.5 s to 1 s so slow but real play counts full time: steady 2/3/5/10 FPS and a 0.5-1 s frame pattern no longer skip any picker deadline, picker lock or guest silence clock, auto-pick fires at about 30 s real time, and the guest stays in step. Isolated gaps longer than 1 s still count at most 1 s of active time and skip only the excess (`missedMs = (rawDt - 1) * 1000`). The HUD score now scales with its length (`scoreFitScale(txt)` sets `--score-scale`) so 7+ digit totals such as `1,234,567` stay fully visible inside the fixed desktop and phone plates instead of clipping with an ellipsis. Long boon names (for example `STAGGERING CLEAVE UPGRADED`) and long plate details now wrap inside their cards instead of overlapping the stats plate or clipping on phone. New `tests/audit-round16.test.cjs` (4 tests) covers 2/3/5/10 FPS and 0.5-1 s patterns for host picker, lock and guest clocks, isolated gaps over 1 s, the HUD score scale, and the boon wrap rules; round 14/15 stall expectations were updated to the 1 s threshold. Updated README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md`. Full suite 713 tests pass, complexity and game-splits guards pass, core coverage unchanged at 92.26 % lines / 97.95 % branches / 78.28 % functions.
- 2026-12-31: Audit round 15. Long frame stalls now count at most `STALL_FRAME_S` (0.5 s) of active time in `noteLongFrameStall()` and only skip the stalled excess (`missedMs = (rawDt - 0.5) * 1000`). Repeated slow frames (for example 1 FPS) can no longer add their full gap to `game.upgradeAt`, push co-op/PvP peer clocks with `shiftHostPeerSeen()`, reset guest `lastHostSeenAt`/`inputUnackedSince` with `shiftGuestStallClock()`, or hold the 1 s picker lock forward forever: each slow frame still counts 0.5 s of active time, so the 30 s picker deadline, 7 s host-silence timeout and 1 s lock all still expire under sustained slow play. Closing the HOW TO FIGHT guide with Escape now restores focus to its trigger after the browser moves focus to BODY when the focused button hides (`restoreDialogFocusSoon()` queues one next-task focus fallback only when focus is on BODY or unset). New `tests/audit-round15.test.cjs` (4 tests) covers repeated slow host frames and peer clocks, repeated slow guest frames and the picker lock, arena entrance fixed-step and exact deadline behavior, and keyboard focus restore. Updated README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md`. Full suite 709 tests pass, complexity and game-splits guards pass, coverage unchanged.
- 2026-12-31: Audit round 14. Long frame stalls (debugger pause, device sleep, frozen tab, janky phone frame) are now noted in `frame()` before `netTick()` and the picker lock: `noteLongFrameStall(rawDt, now)` treats a gap over 0.5 s as a stall and, for a host, refreshes co-op/PvP peer silence clocks and adds the stall time to `game.upgradeAt` so the 30 s picker deadline cannot be skipped; a guest resets `lastHostSeenAt`, `inputUnackedSince` and `pickerBeatAt` so its own stall does not declare the host lost; any picker open across the stall holds its 1 s lock clock. Hidden time is shifted exactly once: `noteVisibleWake()` now resyncs `lastFrame` after adding hidden time to `upgradeAt`, so the next frame gap is not counted as a second stall. `paintSharedBoard()` now repaints the victory ledger with `sharedBoardRows()` when an open victory screen receives a shared leaderboard refresh, so the rank/note stays in step with the merged rows. New `tests/audit-round14.test.cjs` (5 tests) covers host stall deadline and peer clocks, stalled guest silence/ack/lock, single hidden-time shift, frame ordering, and victory ledger repaint. Updated README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md`. Full suite 705 tests pass, complexity and game-splits guards pass, coverage unchanged.
- 2026-12-31: Audit round 13. `hostFrameSimulation()` now drops its fixed-step accumulator with no catch-up burst whenever the game is not in `playing` (paused, menu, upgrade, ended), so a long pause, picker stay or menu idle can no longer bank time and fire five simulation steps at once on resume or run start into boss timers, burn/chill timers and status effects. While playing, the five-step catch-up cap and the playing/paused/ended HUD sync stay unchanged. Replaced the stale Earthshock assertion in `tests/round23-three-rails.test.cjs` (its message claimed Earthshock staggers bosses, while the helper keeps bosses immune as its runtime test proves) with a direct check that Earthshock never calls `staggerFoe()` itself. New `tests/audit-round13.test.cjs` (3 tests) covers paused/menu/upgrade/ended accumulator clearing, the five-step playing cap and touch joystick pointer ownership (stray moves before, during and after a drag, and second pointer down). Updated README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md`. Full suite 700 tests pass, complexity guard and game-splits guard pass, core coverage unchanged at 92.26 % lines / 97.95 % branches / 78.28 % functions.
- 2026-12-31: Audit round 12. Completed the saved-wave queue reset contract: `enterEndState()` now clears `game.pendingStageWave` and the arena entrance (`arenaIntroActive`, `arenaIntroT`) when a run ends (including a death during the entrance), and `resetPvpRoundState()` clears both when a PvP round starts. This closes the reset paths that could leave a queued saved wave set after a death or duel reset; the saved wave still starts once after the entrance for waves II/III, saved boss wave 3 still goes straight to the boss, and fresh, co-op host/guest, practice, pause and quit paths keep their expected waves. New `tests/audit-round12.test.cjs` (4 tests) covers end-state and PvP reset clearing, single-use saved wave resume, fresh/boss/co-op/practice starts, and pause/quit reset behavior. Updated README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md`. Full suite 697 tests pass, complexity guard and game-splits guard pass.
- 2026-12-31: Audit round 11. A saved solo run that reloads on wave II or III now resumes on its saved wave instead of restarting at wave I: `startRound()` opens the arena entrance while `resumeSavedStageWave()` runs, and `spawnStageEnemies()` returns during the entrance, so the old `beginStageWave(saved)` call was dropped and `releaseArenaEntranceSpawns()` spawned wave 0. `resumeSavedStageWave()` now queues the saved wave in `game.pendingStageWave` while the entrance is active, and `releaseArenaEntranceSpawns()` consumes it with `beginStageWave(saved)` before its normal wave-0 fallback; saved boss wave 3 still goes straight to `beginBossFight()`, and reset/start/boss/clear paths clear the queue. New `tests/audit-round11.test.cjs` (2 tests) covers wave II/III resume after the entrance, normal wave-0 release, boss resume and queue clearing. Updated README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md`. Full suite 693 tests pass, complexity guard and game-splits guard pass.
- 2026-12-31: Audit round 10. Closed connections (`conn.open === false`) are now ignored by the host data listener and rejected by `allowPeerReplace()` and `refuseHostJoin()`, so a closed stale link cannot deliver messages or reclaim a live guest through a late `join`; a valid open replacement connection still replaces a stale link. ICE URL validation now requires a non-empty host and rejects whitespace and control characters (for example `turn:` and `turn:a\u0000b` are rejected), while valid `stun`/`stuns`/`turn`/`turns` URLs remain accepted and the 8-URL, 64-entry, 12-relay and 256-character caps stay unchanged. Updated README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md`. New `tests/audit-round10.test.cjs` (2 tests) covers empty/control/whitespace URL rejection, valid mixed URL arrays, caps, closed-connection data blocking, closed join/replace rejection and open rejoin replacement. Full suite 691 tests pass, complexity guard and game-splits guard pass.
- 2026-12-31: Audit round 9. TURN credential loading now treats non-OK HTTP responses, non-array JSON payloads (for example `{ error: ... }`), and responses with no TURN entries as failures: they fall back to STUN, clear `netIcePromise`, and retry on the next host/guest join attempt instead of caching a STUN-only result until reload. `cloneIceServer()` now keeps valid `stuns:` URLs and rejects URLs with whitespace or newlines; `mergeNetIceServers()` rejects non-array payloads while preserving the 64-entry / 12-relay caps. Live duplicate `join` messages on the live host link refresh `entry.lastSeen` as traffic through `onHostData()` (without weakening the live-connection guard); a real rejoin on a new connection with the same peer id still replaces the stale link through `hostHandleJoin()`/`replaceStaleConn()` and late traffic from the old link stays ignored. Updated README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md`. New `tests/audit-round9.test.cjs` (2 tests) covers HTTP/payload/relay-less retries, valid `stuns:` and newline rejection, real rejoin replacement, stale old-link messages, dropped-guest rejoin and live duplicate join refresh. Full suite 689 tests pass, complexity guard and game-splits guard pass.
- 2026-12-31: Audit round 8. Tightened post-join host message ownership: `onHostData()` now requires the live link (`entry.conn === conn` and a joined player) before refreshing `entry.lastSeen` or changing `entry.guestHidden` or dispatching `in`/`alive`/other messages, while `join` validation still reaches `hostHandleJoin()`; a stale or duplicate connection with the same peer id can no longer refresh a guest clock or away flag. Hardened TURN credential loading: `loadNetIceServers()` aborts a hanging fetch after 5 s, falls back to STUN, and clears `netIcePromise` on failure/timeout so the next host/guest join attempt retries; `mergeNetIceServers()` caps fetched entries at 64 and TURN servers at 12; `cloneIceServer()` keeps only STUN/TURN/TURNS URLs (max 8 per server and 256 characters) and bounded string credentials, dropping bad schemes, fetched STUN duplicates and non-string credentials; `connectAsHost()`, `openGuestPeer()` and `retryGuestJoin()` request a retry when needed. Cleaned leftover boss flash fields from `tests/art-splits.test.cjs` and old screenshot tools, fixed the malformed duplicate boon-picker/VPN fragment in this changelog, and synced README, `docs/API.md`, `docs/ARCHITECTURE.md` and `AGENTS.md` with the picker, TURN and join behavior. New `tests/audit-round8.test.cjs` (3 tests) covers stale/duplicate connection ownership, the `alive` message budget, TURN failure retry, hostile payload filtering/caps and the 5 s timeout retry. Full suite 687 tests pass, complexity guard and game-splits guard pass.
- 2026-12-31: Boss hit flash removal. Bosses no longer glow bright yellow/white when hit in phase 1 or phase 2. Removed the `drawBossFlash` 4 px dithered overlay and its light palette from `js/art.js`, the `drawBoss` flash call, the `bossHitFlash` helper, boss `flashT`/`flashR`/`flashY` fields, timer tick and snapshot flash field from `js/game.js`. Damage numbers, hit sparks, blood, screen shake, hit-stop and the boss health bar are unchanged; boss aura, phase-2 transform, intro and death effects are untouched; regular stage foes keep their hit flash. New `tests/boss-flash-removed.test.cjs` (3 tests) locks the removed overlay out and checks remaining boss hit feedback; updated `tests/fix-turn.test.cjs`, `tests/mockup-ring-fx.test.cjs`, `tests/refactor.test.cjs`, README, API and architecture docs. Full suite 684 tests pass, complexity guard passes.
- 2026-12-31: Boon picker silence fix. A slow host on a boon or boss-upgrade picker no longer kicks co-op guests. Was: the guest's 7 s host-silence check treated `upgrade` as a live screen, so a hidden host on the picker (rAF paused, auto-pick skipped, no snapshots) dropped every guest about 7 s in with "The host connection was lost.". Now picker time never counts as silence in either direction: `isCoopHostSilent()` only applies to `playing` and `lobby`, `finishUpgradePhase()` restarts the host's guest clock fresh on manual pick or auto-pick, and a guest on its own picker sends a 2 s `alive` keepalive so a playing host never drops it. Active-play 30 s host rule, 7 s guest rule, away/hidden rules and PvP rules are unchanged. `tests/picker-silence-fix.test.cjs` (4 tests) covers a long host picker, host auto-pick/manual close reset, guest-picker keepalive and the hostNetTick auto-pick path; updated `tests/audit-r2.test.cjs`. Full suite 681 tests pass, complexity guard passes.
- 2026-12-31: VPN / restrictive-network multiplayer join fix. Host and guest PeerJS peers now use an explicit network config with STUN servers first (direct connections still win) followed by Metered TURN relays fetched at runtime from a browser-safe credential endpoint (global.relay.metered.ca on UDP/TCP 80, UDP 443 and TLS 443), so no TURN username or password is stored in the repo. A failed guest join now shows an honest message that the network blocked the connection, suggests turning off the VPN or trying another network, and reveals a RETRY JOIN button that reopens the same room and class; the existing 650 ms connect retries and 8-attempt cap are unchanged. Host/guest peer construction, relay-only override for test harnesses, config merging, failure message and retry path are covered by `tests/vpn-join-fix.test.cjs` (6 tests). Full suite 677 tests pass, complexity guard passes.
- 2026-12-31: Co-op join fix. A guest whose tab is hidden when the raid starts now stays in the party instead of being kicked as a silent guest and showing "The host closed the raid.". The guest tells the host it is away with a neutral cancel packet (`c: 1`) from the visibility change, blur, the snapshot handler (including entering play while already hidden) and every hidden snapshot, and clears the away flag as soon as it is visible again. The host keeps away guests in every state, still removes a closed link at once, and only kicks a visible co-op guest after 30 s of active play with no traffic of any kind; lobby, upgrade, pause, entrance and away time never count as silence. Returning to visible resets the guest's silent clocks and resyncs to the current snapshot with no host-lost message. `tests/coop-join-fix.test.cjs` (4 tests) covers a hidden guest at raid start, away marking on entering play, the 30 s rule and non-play clock refresh, closed-link removal and returning from hidden; updated `tests/round17-audit.test.cjs`. Full suite 671 tests pass, complexity guard passes.
- 2026-12-31: Respawn fill fix. Stage waves now keep every free slot filled to the wave live cap from one shared reserve (scheduled reinforcements plus replacements, folded together with no timer or spawn gap). One kill refills one slot on the next update; a multi-kill or wave start fills every open slot immediately, up to the cap and remaining reserve. Wave totals, caps, safe spawn planner, host-only multiplayer spawns, wave-clear boon condition, boss waves and scaling are unchanged. `tests/respawn-fill.test.cjs` (4 tests) covers cap 10 with 10 reserve, one-kill refill, three-kill burst, wave clear into the boon choice and spawn safety; full suite 667 tests pass, complexity guard passes.
- 2026-12-31: Audit round 7. Removed dead `maybeRespawnStageFoe`, `spawnStageReplacement`, `stageRespawnKind` and `cancelBossTelegraphs` from `js/game.js`; kills only feed the shared wave timer and boss death clears pending projectiles, telegraphs and rings. `js/game.js` now uses one named `FIGHTER_SCALE = Core.FIGHTER_SCALE` constant (0.85) for every scaled hitbox, reach, projectile, slam, breath, ring and marker. README, AGENTS.md, `docs/API.md` and `docs/ARCHITECTURE.md` now match the code for fighter scale, the shared-timer wave table, the boss stagger/immunity rule, entrance timing and all 12 synergies. New `tests/round7-audit.test.cjs` (5 tests) covers the cleanups, scale constant, idle/guest/PvP timer guards and docs; full suite 663 tests pass, complexity guard passes, and `js/core.js` coverage is 92.26 % lines / 97.95 % branches.
- 2026-12-31: Approved pixel mockup pass across combat art, palette and UI. **Phase-2 boss:** shapes pixelate on the 4 px world grid (at least 42% alpha becomes 4 px solid blocks in six alpha steps, thin glows stay smooth, image smoothing off) in `js/bosstransform.js`. **Health pickup:** the CC0 Leozlk heart (`assets/fx/heart_pickup.png`, top-left 32x32 crop, credited in `CREDITS.md`) draws 1:1 with a 2 px Bayer glow, 13x5 block shadow and 2x2 motes. **Player rune ring:** one 4 px block ring outside the zone ring on the 0.40 squash, one sector per held rune in element order (Ember, Frost, Storm, Earth, Tide), hot every fifth block, rune notch, pulse 0.82-0.98 at 4 rad/s and 6 px backing. **Attack effects:** breath cone, projectile glow/trail/floor shadow, phase-2 aura ring, boss shadow and hit flash become 4 px dithered blocks; smooth light stays only on phase-2 glow and Hrímgrimm's curls. **Arena ground art:** Frozen Pass, Drowned Hall, Doomspire and Storm-Howe hazards are redrawn as 4 px block art at the same `IB.ENV` positions. **VALHALLA WAITS end screen:** exact spec CSS in `style.css` with flat gold NEW HIGHEST SAGA chip and matching ghost leave-party button. **Remaining effects and markers:** player attack swings, particles, projectiles, passive zone marks, element patches, block ground shadows and all ground markers use the shared `floorSquash` (GYS 0.62) axis helper and pixel blocks. Gameplay, numbers, balance, hitboxes, save format and audio are unchanged. New `tests/mockup-boss.test.cjs`, `mockup-heart.test.cjs`, `mockup-ring-fx.test.cjs`, `mockup-ground.test.cjs`, `mockup-end.test.cjs`; full suite 655 tests pass, complexity guard passes.
- 2026-12-31: Combined blood-splat fix, blood-on stress check and exponential enemy rounds. Ground blood splats now anchor to the hit enemy's ground point (enemy x and feet y) with 6-16 px jitter, clamped inside the arena, and the flying drop landing point no longer decides where the floor mark appears. Normal hits leave 0-1 splat, heavy/critical hits 1-2 and boss hits 1-3; drops per hit fall to 3-5 normal / about 7 heavy or crit / max 10, radii fall to 8-13 / 11-17 / 16-24 px, ground blood life is 7-12 s, and player blood stays lighter than enemy blood. Pooling, `save.blood` off and the existing cached splat draw stay unchanged. New repeatable in-page `tools/blood-stress.js` (`IB.bloodStressCheck`) runs real `updateGame` + `render` frames with blood ON at light/heavy/max wave sizes solo and 4-player; before/after p95 loop time at max wave dropped from 2.8 ms to 0.8 ms, and a 2-minute soak kept the drop pool at 96, splat pool at 80 and heap flat (26.3-29.7 MB). Enemy waves now grow exponentially after each boss: `stageWaveTotal = round(min(32, base) * 1.25^b)` (boss 1 solo normal 12, boss 10 89), live cap 6 to 24, spawn gap shortens to a 0.9 s floor, replacement quota rises +2 per boss, opening group stays small. Boss health is multiplied by `1.18^b` and boss damage by `1.09^b`, with cycle, party, difficulty and boon scaling on top; gold boss upgrades grow by `1.16^(n-1)` as more are held and still count in boon power with synergies. Enemy wave HP/dmg/speed multipliers are unchanged. Added numeric boss table coverage and a solo/co-op boss-kill simulation in `tests/combined-turn.test.cjs` (6 tests); full suite 632 tests pass, complexity guard passes. Presence Worker source mirrors the new wave/boss tables but is not redeployed.
- 2026-12-31: Synergies button and read-only Synergies window over the boon pick. A gold `SYNERGIES <n>` chip (four-point spark, hard shadow) sits after the class and weapon chips on every pick, including `SYNERGIES 0`; `n` is `Core.activeSynergies` (boon synergies plus element combos). The window opens over the pick on a dark scrim with the panel title `SYNERGIES`, `ACTIVE n` / `ALL 22` chips and a red `CLOSE ESC` button. Left column lists all 12 `Core.BOON_SYNERGIES` in order with gold star/row/ACTIVE tag when active, hollow diamond otherwise, class-specific names via `boonName` (Björn: WAR PAINT, UNARMED SWEEP, GUARD STANCE, PIERCING BLOW, STAGGERING BLOW, COUNTER STRIKE) and held/need stacks coloured gold (met), bone (held) or iron (missing). Right column lists all 10 `Core.ELEMENT_COMBOS` in order with bright ticked held elements, dim missing elements, ACTIVE tag, effect text and `YOU CARRY` chips. Footer shows the legend and `ESC OR CLOSE = BACK TO THE PICK`. Phone 844x390 uses two tabs (`BOON SYNERGIES n/12`, `ELEMENT COMBOS n/10`) with scrolling rows and a gold scrollbar. ESC, CLOSE and scrim close and return to the same three cards; all pick/strike/move input is blocked while open. `S` is already bound to downward movement in play (`keyAxis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown')`), so no new key was added. Read-only: saves, picks, boons, costs and scores are untouched. New `tests/synergies-window.test.cjs` (11 tests); full suite 626 tests pass, complexity guard passes.
- 2026-12-31: K set class arena spawn entrances replace F2 `THE TWIN CROWNS`. Four class-specific 40-frame (30 fps, 1.333 s, STRIKE 14) code-drawn entrances ported from the approved concepts9 boards into one data-driven `js/entrance.js` set: Halvar H3 `THE BLADE WHEEL` (steel blade ring), Astrið A2 `THE GOLDEN VORTEX` (eight gold orbiting spears), Sigrún S1 `THE EMBER SPIRAL` (two ember arms and forge ticks), Björn B1 `THE DOUBLE SLAM` (two descending fists, mirrored 34-cell hands and heavy 6-frame squash). Each player gets their own class entrance drawn at their real spawn point (solo `[640,606]`, co-op slots `[470,600]`, `[810,600]`, `[640,628]`), with every mark, floor glow, shadow, landing squash, particle and class sprite anchored exactly to that spawn. The HUD plate accent runs frames 14–19 and the `NEW ARENA` plate fades in at frame 18. Co-op draws all 1–4 players' entrances at their own spawns from the host's shared frame through `ai`/`aif`; visual only, no damage, push or collision. Keeps the F2 lifecycle: once per new arena (fresh run or boss arena change), fresh-run marker reset, 40-frame input/spawn hold, TRY AGAIN and later waves skip. TRY AGAIN now consumes its marker-retry flag before the start-of-run state reset (which clears `game.endInfo`), so it keeps the last-arena marker and never replays. Updated `tests/arena-entrance.test.cjs` (24 tests); full suite 615 tests pass, complexity guard passes.
- 2026-12-31: F2 `THE TWIN CROWNS` arena spawn entrance. A new arena now starts with a 40-frame (30 fps, 1.333 s) code-drawn entrance: twin gold crowns draw in opposite directions on the 8 px grid, 16 sparks orbit between them, 12 ticks and rising sparks build, frames 13/14 flash both rings, frame 16 strikes with a dithered full-screen flash and thick double-cell bolt plus two afterbolts, the live class sprite lands in a 4-frame squash, and expanding burst rings, sparks and dust run to frame 34 with the bottom `NEW ARENA` plate on its fade timing. The left player plate border flashes accent on frames 16–21. It plays once per fresh arena (new run, boss arena change) and never on later waves or same-arena rematches/restarts; enemy spawns, wave timers and input are held until frame 39 lands; co-op snapshots carry the active frame so guests stay in sync. New `js/entrance.js` and `IB.Sprites.drawArenaEntrancePlayer()` reuse the live backdrop and class sprite; HUD, CRT overlay and fringe stay on top. No gameplay, balance, save, leaderboard or Worker changes. New `tests/arena-entrance.test.cjs` (10 tests); full suite 601 tests pass, complexity guard passes.

### Removed

- 2026-12-31: F2 `THE TWIN CROWNS` arena entrance is replaced by the class-specific K set above (Halvar H3, Astrið A2, Sigrún S1, Björn B1); its lifecycle, snapshot fields and fresh-run fix are kept.
- 2026-12-30: round 21 removed the developer menu and its settings panel from the game; today's defaults are baked as normal constants in `js/settings.js` (`IB.Tune`) and boss 50% transformations are always on.

### Fixed

- 2026-12-31: gameplay fixes turn A/B/C. **A:** regular player hits (melee, charged, dash, projectile, passive and boons) never cancel or stop a boss attack; bosses are immune to freeze, Earthshock stagger and telegraph cancels, so wind-up, active and recovery phases, telegraphs, projectiles, slams, breath, charges and expanding rings all continue, while damage and hit flash still land. The rule: bosses never stagger or get interrupted by player damage; only death ends their attack. Regular enemies keep knockback-cancels-mid-attack and a 0.6 s freeze. **B:** replacement foes no longer spawn one per kill; `stageSpawnTick` spends the scheduled pool and then the replacement quota at the wave's normal gap (`stageWaveSpawnGap`), keeps all caps and safe-placement rules, and `stageWavePending` includes the replacement quota so the wave clears only when all quotas are spent. **C:** one shared `Core.FIGHTER_SCALE = 0.85` scales player/enemy/boss sprites and shadows, player `r` and `PLAYER_MID_Y`, enemy radii/ranges/projectile size, weapon reach/width/lunge/block ring, passive zone/rune ring, pickups, element patches, projectiles, slam/breath/dash/ring sizes, boss body/aura/shadow/flash/transform overlays and every ground telegraph on the same values used for damage. New `tests/fix-turn.test.cjs` (A/B/C); full suite 658 tests pass, complexity guard passes.
- 2026-12-31: F2 entrance fresh-run fix. A new solo or co-op run now resets the last-arena marker before `startRound()`, so two fresh runs in a row in the same arena both play F2. TRY AGAIN after death keeps the marker and does not replay; later waves, guest snapshots and tutorial-card dismissal do not start it, and a mid-run boss arena change still plays it. New `tests/arena-entrance.test.cjs` regressions (15 tests in the file); full suite 606 tests pass, complexity guard passes.
- 2026-12-31: audit round 6. Rechecked every round 1–5 fix, then deepened the multiplayer, leaderboard/session, save, audio and long-run checks. A co-op guest who leaves while the host is paused now rescales boss HP to the remaining party. A co-op guest starting a raid no longer resets the shared save when another tab holds an active solo run, and leaving that raid restores the protected save. Expired Discord session tokens are rejected on load so the name unlocks and the sign-in path returns; waiting finished runs are stored in `localStorage` across reloads, a network failure keeps the run queued for retry, and a successful post clears the queue. Co-op guests now hear hit, hurt, enemy/boss death, boss spawn and local pickup cues. A failed audio unlock reports once and stops appending errors on later gestures. Reduced motion freezes arena ground FX animation as well as weather. The draw colour cache is capped at 512 entries and the boss-FX off-plan map at 64. The Presence Worker accepts valid co-op finishes whose party grew during the raid (source updated; production Worker needs owner redeploy). New `tests/audit-r6.test.cjs` (10 tests); full suite 591 tests pass, complexity guard passes.
- 2026-12-31: audit round 5. Rechecked every round 1–4 fix with the full suite and cloud-browser live checks across the classes, enemies, bosses, arenas, spawning and input. Expired burn stacks now drop their old burn power and owner so a weaker fresh burn cannot inherit an earlier upgraded owner. A full-charge stagger keeps its 0.7 s even when Staggering Blow also rolls. Shield Wall reflection skips spawning-immune foes, and Shield Wall and Windrider dash damage now apply Quagmire and Ashen Heart multipliers. Undercurrent restores health on a boss kill within 3 s. Slowed enemies stretch their melee ground marker with their slowed windup instead of firing early, and a frozen or staggered boss cancels pending boss ground markers. Element patches clear when the boon picker or next boss starts. Settings consumes P while a toggle or slider has focus instead of resuming behind the panel. The touch joystick re-reads its rect after a resize or rotation. Arena weather and the low-health pulse respect reduced motion. README and API docs now match the live-foe cap and three wave indices. New `tests/audit-r5.test.cjs` (11 tests); full suite 581 tests pass, complexity guard passes.
- 2026-12-31: audit round 4. Rechecked every round 1–3 fix with the full suite and live two-tab cloud-browser checks for PvE, 1v1 and 2v2 rooms (lobby, join, start, rematch, host leave, late join refused, paused boss rescale). A paused boss now rescales when a guest joins or leaves, and a co-op guest whose first snapshot after the lobby is a paused or upgrade screen now ends their kept solo run instead of carrying it into the raid. Starting a new run clears the sticky cleared-save flag; cross-tab `localStorage.clear()` now resets the menu save, and removing the save key while a newer-build backup exists keeps that backup protected instead of reporting a clear. Sound volume now follows cross-tab save changes live. The join class picker focuses the saved preset card instead of the first card. End, duel-result and upgrade screens are focusable modal dialogs with ARIA labels and join the Tab trap; the quit confirmation uses title/text ids; the lobby Discord sign-out button has a 40 px touch target on 844×390. Audio preloads abort after 8 s and audio load failures show a clear notice while play continues; Discord sign-out/cleanup closes a leftover auth popup safely. New `tests/audit-r4.test.cjs` (10 tests); full suite 570 tests pass, complexity guard passes.
- 2026-12-31: audit round 3. The mode radio group now supports Arrow keys, Home and End, and choosing a mode moves keyboard focus into the shown class picker or back button. The controls guide and Your Saga dialog return focus to a visible control when they close. Ending a saved run now returns focus to the solo mode card when the setup picker is hidden. Your Saga and the quit confirmation have proper modal dialog ARIA, and the 844×390 Your Saga close button now has a 40 px touch target. Corrupt non-numeric `wave` save fields are flagged as damaged. Local run history loading is bounded before cleaning to stop hostile storage stalls. PvP round resets clear stale elemental patches, Surge queues and passive effects; the projectile glow cache and material `tone()` colour cache are bounded; window blur clears stale glass touch targets. The presence Worker now allows only the game origin for GitHub Pages and rate limits OAuth starts and presence writes per IP. Docs and CHANGELOG corrected for the bundled font, script order, save fields and host-silence rules. New `tests/audit-r3.test.cjs` (8 tests); full suite 560 tests pass, complexity guard passes.
- 2026-12-30: audit round 2. Solo wave boons now save the cleared wave in `save.wave` so a reload resumes the next wave or the boss instead of replaying the cleared wave; new cycles clear saved Surges and wave progress. Giant Feller now adds its 20% stagger bonus on normal hits as well as crits, Quagmire's +15% works for every teammate, and a weaker teammate burn no longer overwrites stronger burn dps or ownership. Boss reward phases no longer roll or mark fallback wave boons when real boss upgrades exist. Guest Windrider dashes now damage host-side foes and spawning-immune foes are skipped. Leaving a raid clears that guest's queued Surges and passive projectiles, host-silence detection covers lobby and upgrade screens, and a rejected connection cannot join during the delayed close. Clearing a save from another tab wins over stale solo progress and END RUN waits for the solo run lock; co-op host starts use the same lock. Range sliders let modal Tab and Escape reach the settings dialog. Stale element patches and Surge queues are cleared between runs and menu returns, and practice mode now ignores saved Surges. The presence Worker power tables now mirror the live boons, upgrades, synergies and elemental combos (source updated; production Worker needs redeploy). Architecture docs list the real local font and script load order. New `tests/audit-r2.test.cjs` (10 tests); full suite 552 tests pass, complexity guard passes.
- 2026-12-30: audit round 1. Every boss damage path now obeys the 50% transformation rules: elemental hits (`dealElementDamage`), burn ticks (`tickBossBurn`), molten patches (`damagePatchTarget`), Shield Wall reflection (`reflectBossHit`/`shieldWallCanHitBoss`) and Windrider dash (`dashPassBoss`) apply immunity and the phase-2 0.75x multiplier and phase-1 50% floor through shared `bossFractionalDamage`/`bossTransformDamage` helpers; burn time holds during immunity instead of ticking down. Same-peer reconnect no longer replaces a live connection on socket open: an active PvP room refuses the newcomer with `busy` without ending the duel, and PvE validates the replacement join/name before replacing the old link, so a bad join cannot evict a live guest. Per-frame allocations were cut in `clampObjToArena`, `getLocalPlayer`, `randomAlive`, `updateEnemies`, `drawArenaTint` (cached gradient/RGB) and weather/flame particle colour styles. New `tests/audit-r1.test.cjs` (6 tests); `tests/round9.test.cjs`, `tests/round22-elements.test.cjs` and `tests/feature-turn.test.cjs` updated; full suite 542 tests pass, complexity guard passes.
- 2026-12-30: round 21 gold boss boon shimmer no longer stops on the card; both the wide `::before` shimmer and the `::after` halo travel fully off the card before the 2.75 s loop restarts, with the picker lock and reduced-motion behaviour unchanged.

### Changed

- 2026-12-30: round 21 pixelated all ground markers on a 3 px screen grid with stepped edges, blocky outlines, cached shapes and allocation-free expanding rings; this also covers the player guard ring and floor attack aim outline (per-boss colours and styles, soft alphas and the rim pass kept; shapes, sizes, positions, timing, hit areas and multiplayer sync unchanged).

### Added

- 2026-12-30: round 23 Three Rails offers and Combo Surges. Every boon offer is built as three rails: one Temper (class tempers and common tempers, max stack III), one Art of the owning class (max stack III, falls back to a second Temper row when the class has no Art to offer) and one Rune (the ten elemental boons; unowned runes are preferred and owned runes can appear as stack-ups only after all ten are owned). Art hits count as hits for every elemental on-hit effect, combo and counter while Temper Bonds and Temper counters stay unaffected. Each Rune Combo fires its Combo Surge once per run with the approved values, banner copy and modest flash/shake; fired Surge ids save and reload in `save.surges`, reject unknown ids and reset on a new run. The picker shows a family legend, family kind labels, the RUNE-TOUCHED Art row, gold UNLOCKS and SURGE READY, and the run board shows Tempers, Arts with rune touches, Runes, active Rune Combos, Surges fired and next Temper Bond pips. New `tests/round23-three-rails.test.cjs` (10 tests); full suite 542 tests pass, 0 fail, complexity guard passes.
- 2026-12-30: round 25 setup, multiplayer and leaderboard menu restyle (live main-menu style, mockups approved). **Forge your Viking** (`#menuSetup`, also the join class picker): every label, class name, weapon role, description, difficulty button, lock note and action is VT323; the panel keeps `#130c0c`, 3 px `#46372d` frame and 8 px hard shadow, BACK outline and muted footer hint. Section labels stay gold `#d9c49b` caps. Class cards are flat `#0a0606` with 2 px `#46372d` frames and bone idle names; the picked card gets a 3 px frame in its class colour (Halvar `#a9c4dc`, Astrið `#d9b566`, Sigrún `#d16a38`, Björn `#c9655a`), a 4 px top bar in the same colour, `#1a1214` fill and class-colour name. Locked classes stay locked and the LOCKED IN marker is now a square gold-bordered `#0e0708` tag with gold text. Difficulty buttons are three equal 54 px desktop targets: idle `#0a0606`/2 px `#46372d`/gold text, picked `#8f1418`/3 px `#b5382c`/`#fff3da` with 5 px shadow; the locked greyed look and lock note stay. BEGIN/CONTINUE THE SAGA is the red primary with a larger left weapon icon and MULTIPLAYER is a quiet outline beside it in setup (the existing click paths and ids are unchanged). **Multiplayer** (`#multiplayer`): centred `#130c0c`/3 px/8 px panel, gold PVP/PVE caps with muted subtitles, flat mode cards (`#0a0606`, 2 px `#46372d`; picked/focused `#1f1315`, 3 px `#b5382c`), larger bone VT323 names, square `#0e0708` player-count chips with gold caps (red chip border on the picked card), muted descriptions, one wide left-aligned PVE RAID card, join row with muted label, `#060404` input, 2 px `#46372d` frame and outline JOIN ROOM button with join icon, and a calm outline BACK TO MAIN MENU. `modeJoinCode`, `modeJoinBtn`, focus/Enter and room join logic are unchanged. **Leaderboard** (`#leaderboard`): `#130c0c`/3 px/8 px panel; the sign-in prompt is one `#0a0606` strip with 2 px `#46372d` frame, 4 px gold left bar, gold DISCORD SIGN-IN REQUIRED, muted copy and a blue Discord button on the right with its status line. The ledger header is sticky (`#0e0808`, 2 px `#46372d` bottom border, gold caps), rows are flat alternating `#0e0808`/transparent with 1 px `#2a1f19` dividers and 46 px desktop height, rank and larger right-aligned score in gold, bone caps names, class-colour class names via an additive `data-cls` row attribute, muted remaining values, no red focus frame, and a slim 8 px pixel scrollbar (`#0a0606` track, `#46372d` thumb, no arrows). BACK TO MAIN MENU is the red primary and SAGA SUMMARY stays the secondary. Phone 844x390 fits all three with no sideways scroll, 40 px tap targets, compact readable ledger columns and rows that scroll inside the panel. `tests/round25-ui-restyle.test.cjs` (5 tests) covers fonts, the three screens' states and the join row; the palette test records the approved class colours, fills, divider and Discord blue additions. All ids, ARIA roles, keyboard paths, visible wording, saves, scores, room join, Discord sign-in and gameplay are unchanged.
- 2026-12-30: round 24 Option A main-menu home panel redesign. Left brand keeps the crest, IRONBLOOD title, `A GRIM VIKING BOSS RUSH` tagline, 192x4 deep-red rule and facts, with the save lines removed. The right panel (`#130c0c`, 3 px `#46372d` border, 8 px hard black shadow, 500 px at 1280x720 scaled with `--s`, auto height, vertically centred, 30 px desktop / 18 px phone padding) now carries MAIN MENU / CHOOSE YOUR PATH with 40x40 SETTINGS and FULLSCREEN icon buttons in its header (10 px gap; the HUD and pause copy stays outside the screen). SOLO SAGA and MULTIPLAYER are equal side-by-side radio cards (98 px desktop / 66 px phone, 14 px gap, crossed-weapon icons) inside the existing `#modeCards` radiogroup. A slim CURRENT SAGA card (`#0a0606`, 2 px border, 4 px `#d9c49b` left bar, 104 px desktop / 74 px phone) appears only while a saved run is active, with live cycle/highest-saga/next-boss/arena/class/difficulty/boon values, long desktop and short phone copy, and an END RUN button (`106x34` desktop / `90x40` phone) that opens the unchanged confirm dialog. No run shows one muted `CYCLE 1 · HIGHEST SAGA: 0` line instead. LEADERBOARD and HOW TO FIGHT sit as equal 42 px outline buttons, followed by a 2 px divider, a 218 px name field with the existing Discord button states, and the existing menu status, save warning and presence badge. The main-menu room-code row is removed; joining remains on the multiplayer screen with `#modeJoinCode`, `#modeJoinBtn` and all join logic. Menu home overflow stays visible and fits the phone panel with 40 px tap targets and no sideways scroll. `tests/round24-main-menu.test.cjs` (7 tests) covers the header buttons, radio cards, CURRENT SAGA gating and copy, END RUN confirm, join location and Option A sizes; existing tests updated.
- 2026-12-30: round 22 elemental boons. Five elements (Ember `#e8612e`, Frost `#8fd8ff`, Storm `#f2c94c`, Earth `#9fb56b`, Tide `#5fe0c8`), ten elemental boons in every class common pool (`cinderEdge`, `ashenHeart`, `rimeTouch`, `wintersGrip`, `stormCall`, `thunderhead`, `stoneSkin`, `faultLine`, `tidecall`, `undercurrent`) and ten pair combos (`steamBurst`, `wildfire`, `moltenCore`, `scaldingMist`, `blizzard`, `permafrost`, `blackIce`, `earthshock`, `tempest`, `quagmire`). Each pair turns on with at least one boon of each element; duplicates add nothing and three elements turn on three pairs. Boss values: chill is half strength (10% slow), Permafrost freezes a boss 0.25 s and Quagmire on bosses is damage only. Element cards use the element colour on border, bar, rune well, value plate and sigil chip; kind line reads `ELEMENTAL BOON · <ELEMENT>` or the gold `UNLOCKS ...` / `ACTIVE · ...` line; banners show element requirement chips with sigils (`FROST ×1` + `STORM ×1`). Owner-supplied icons were decoded byte-for-byte into `assets/icons/elements/` and `assets/icons/boons/`. Element boons use unique `element*` stat keys and an empty boss-upgrade map, so existing boon pools and the one-boon-per-stat rule are unchanged. `tests/round22-elements.test.cjs` (24 tests) covers icons, data, pools, pair rules, picker/banner HTML and every boon and combo effect.
- 2026-12-30: round 20 visual pass and fixes. **One pixel font:** every visible text element in the game now uses the bundled VT323 (`--display`, `--serif`, `--cond` and every canvas `c.font` use `PIXEL_FONT`), including native buttons, inputs, selects and textareas; the Google Fonts links and unused font files are removed, leaving only `assets/fonts/VT323-Regular.ttf`. **Muted blood:** ground splats use the approved palette (`#2b0b0a #461210 #5c1714 #6f1d18 #83261f #93352b` for foes and players, boss `#1f0807 #34100e #461512 #551a16 #66211b #762b23`), mid-air drops `#7a1e19,#8f2e24,#661813` (player), `#7a1e19,#8a2820,#5c1512` (foe) and `#5a1714,#6a1f1a,#46110f` (boss), and big 6 px drops keep the `rgba(160,78,60,.45)` highlight. **Pixel boss title cards:** the boss intro card (kicker starting `BOSS `) draws the level pixel band, kicker with flanking diamonds, outlined VT323 title, red/gold divider and subtitle from BOSS-TITLES.md, cached at 1280x180; timing, fade, slide and layer are unchanged, non-boss banners keep the cloth band and tilt, and on 844x390 the score plate and corner buttons step aside for the card. **Wave progression:** each boss index raises the wave total and live cap (`stageBossIndex`, `stageLiveCap = 6 + boss`, max 15, `stageWaveTotal = min(32, 12 + 4*wave + cycleBonus + partyBonus) + boss`, with the boss increment outside the base cap so every boss strictly raises every wave total for every party size and cycle, `stageWaveOpening = min(liveCap, 3 + wave + extra + floor(boss/2))`, `stageWaveSpec(..., bossIndex)` returns `boss` and `liveCap`), keeping party scaling and a fair boss 1. **Player attack markers at the feet:** `drawPlayerAttack` translates to `(p.x, p.y)` before the floor squash so the arc and aim outline line up with the sprite base for all four classes; enemy and boss markers are unchanged. **Thinner Doomspire cracks:** fissure widths drop to outline 8, glow 26, main 3.4, hot 1.4 and branch 1.5, with the same shapes and count. **Knockback cancels regular enemy attacks:** enemy melee telegraphs carry `attackTg`; `cancelEnemyAttackOnKnockback` resets a cancelled windup/recover to idle with a short stagger and resets `cd` to the 0.55 s cancel cooldown (it no longer keeps the rest of the old windup+recover cycle), skips bosses, runs on the host and is not net-gated; PvP has no regular stage foes. **Blood frame time:** each ground mark is stamped once into a cached per-slot sprite, the floor buffer only blits ink-cropped sprites, slot canvases are reused and per-pixel trig is replaced by precomputed axes; `GROUND_BLOOD_STATE.rev` drives redraws. In the headless heavy-fight benchmark (160 active marks, post effects off, software rendering) frame time improved from 2.85 fps / 333.0 ms mean / 466.7 ms max (22 of 23 frames over 50 ms) to 54.76 fps / 18.18 ms mean / 33.4 ms max with 0 frames over 50 ms, matching the 52.9 fps blood-off baseline. `tests/round20.test.cjs` (11 tests) covers fonts, muted palettes, sprite caching/reuse, boss card geometry/scope/tilt, crack widths, knockback cancels, wave counts/live cap, marker origin and planner fit.
- 2026-12-30: round 19 passive boons. Eight class-only passive boons (own-pool weight 3, one projectile and one zone stat per class): Halvar SKALD'S EDGE and WHIRLING STEEL, Astrið GUNGNIR'S SHADE and SPEAR GROVE, Sigrún DANCING AXE and EMBER AXE RING, Björn FENRIR'S FANG and STOMP SHOCKWAVE. Base stats are the brief's values with class colours `#a9c4dc`, `#d9b566`, `#d16a38`, `#c9655a`; stacks and repeatable boss upgrades follow damage `base*(1+0.40*(s-1))`, interval `base*max(0.40,1-0.12*(s-1))`, radius `base*(1+0.07*(s-1))` and knockback `base*(1+0.10*(s-1))`. Homing projectiles use the real 32x32 CC0 fx strips nearest-neighbour (spell_icelance, spell_lightbolt, spell_fireball, crimson palette-mapped spell_arcanebolt), spawn at the weapon hand, wait with no target, steer smoothly, hit through the normal damage/score/knockback path (Ramshead boosts them, bosses resist), die on hit and Gungnir's Shade pierces one extra foe; pools are fixed. Damage zones draw a 0.40-squashed floor pixel ring in the class colour with theme marks (blade strokes, rune spear tips, axe afterimages and embers, broken crack ticks and dust), tick damage and push foes away, follow the player, pulse on tick (static under reduced motion) and draw under blood/markers/fighters while projectiles draw above fighters and the arena tint covers all. Host snapshots carry `pp`/`pz`, guest views rebuild them, and passives clear on stage/boss resets. Eight 32x32 icons sit in `assets/icons/boons/` (generated from the real fx frames by `tools/make_passive_boon_icons.py`); quiet fire/tick/hit sounds reuse existing licensed SFX and volume settings. Passive picker rows reuse the live `#upgrade` card and add only the gold `PASSIVE` tag, stack numeral `II`/`III` on stack 2+, kind line, flavour line, `NOW:` line when owned and next-stack detail in the value plate; normal rows are unchanged. `tests/round19-passive-crt.test.cjs` (7 tests) pins stats/formulas, pools, cards, boss stacks, icons, SFX, zones/projectiles/snapshots and CRT/CA values. **Audit fixes:** a boss killed by a passive projectile or zone tick now defers clearing to the end of `updatePassiveCombat` (`passiveTickActive`/`passiveClearPending`, `clearPassiveEffectsNow`) and stops passive zones while the boss is dying, so fixed pools never get duplicate or stale entries; passive boss cards share the passive-card phone rules, show the gold PASSIVE tag and stack numeral beside UPGRADED, and their plate detail fits at 844x390 (236/236 px); `drawPassiveZone` clips the ring and marks to the ARENA floor ellipse; guest snapshot zone radius clamp is 4096 instead of 420. Audit round 2 reported NOTHING LEFT TO IMPROVE.

### Changed

- 2026-12-30: round 20 Worker balance mirror. `presence/worker.js` `waveSpec` now takes the boss index (`waveBoss` 0..9, `waveLiveCap = min(15, 6 + boss)`, opening `+floor(boss/2)` under the live cap, total `+boss` outside the 32 base cap, so every boss strictly raises each wave total for every party size and cycle) and `waveEnemyHp` passes it through, so shared leaderboard score caps and co-op party-damage bounds match the raised late-boss wave totals. `tests/presence.test.cjs` checks every cycle, party size, wave and boss index against `Core.stageWaveSpec`, plus late-boss co-op ranges and the new boss-10 totals; the balance-cap expectations move to 2,025,687 / 5,593,916 / 117,919,475 (4-player boss 10: 282,010,246). The Worker production was redeployed and published after the formula fix.
- 2026-12-30: round 20 audit and playtest. Audit round 1 found and the round fixed four real gaps: 4-player and late-cycle wave totals plateaued at the 32 cap (boss increment moved outside the base cap, strict +1 per boss tested for cycles 1–12, parties 1–4 and all three waves), cancelled attacks kept their full 1.4–1.8 s cooldown (now reset to 0.55 s and tested from a real 1.8 s cycle), cached blood sprites clipped outer satellite specks on boss hits (bounds now cover 2.96R wide and 4.07R tall), and README/API described the old test count, wave formula, knockback signature and band geometry. Real Freebuff-browser playtest (fixed 544x659 panel viewport; 1280x720 and 844x390 checked with Playwright) sampled all 4 classes × 3 difficulties, ran Halvar Easy to stage 11/12 and Astrið Normal through all 20 stage foes to boss 1 Skarn (82,612 score, 845/869 boss health), and started PvE 2-player, PvP 1v1, 2v2 and 1v1v1v1 rooms from extra tabs (teams A/B for 2v2, no teams for FFA). Inactive Freebuff tabs suspend, so sustained multi-tab fights and real Discord sign-in remain external/two-device checks. Audit round 2 returned NOTHING LEFT TO IMPROVE for round-20 code; `npm test` 492/492 and the complexity guard pass.
- 2026-12-30: round 20 CSS/DOM polish: native `button, input, select, textarea` inherit VT323, the boss card hides the corner settings/fullscreen buttons, and on screens at most 470 px tall the score plate hides for the non-interactive 1.95 s boss intro so pixel titles are never covered.
- 2026-12-30: round 19 CRT glass warp straight-line fix with unchanged strength (`GLASS_K = GLASS_K4 = 0.008`, `glassWarpPoint` unchanged). The post-pass displacement map is now 640x360 (was 160x90) with full-range 8-bit encoding `GLASS_MAP_RANGE = 64` (was reference 192) scaled by `glassMapScale(scaleX, scaleY) = clamp(max(scaleX, scaleY), 0.25, 2)`; `index.html` default scales are 64, phone 844x390 uses `42.188`. Map bytes now span about 3..253 instead of 92..164, quantisation drops from 0.753 px to 0.251 px and reconstruction max error is under 0.26 px; no blur was added and the thin rim/dark glass look is unchanged. The round19 straight-line probe caps the second step on long vertical lines at 0.55 px and verifies the 640x360 map neighbourhood delta stays under 0.6 px.
- 2026-12-30: round 19 chromatic aberration halved again: `FRINGE_MAX_SPLIT = 0.00075` (was 0.0015), SVG split scales `±0.96` px at 1280 wide (was `±1.92`), reduced motion `±0.48` px with the same minimum clamp, zero centre, no bursts, always-on faint, FRINGE toggle unchanged. `tests/round12-crt-fringe.test.cjs`, `tests/round15-final.test.cjs` and `tests/round14-settings-glass-bloom.test.cjs` update their pinned values for the 640x360/map-range-64 glass encoding.

### Changed

- 2026-12-30: glass warp cut by 20% from round 14. `GLASS_K` and `GLASS_K4` are now `0.008` (was `0.010`), so the barrel warp is `f = 1 + k*r^2 + 0.008*r^4`; the centre stays sharp and aim/touch inverse mapping follows the same formula. The dark `#080606` rim, 40 px rounded glass, 42% rim darkening over 26 px, 6% sheen, thin rim lip, bright-only BLOOM (52% threshold, 9 px blur, 60% screen), the GLASS WARP on/off toggle, reduced-motion behaviour and every other game system stay unchanged. `tests/round14-settings-glass-bloom.test.cjs` updates the warp-math expectations and adds a test pinning `0.008` (15 tests); 458 tests pass, 0 fail, complexity guard passes.

### Fixed

- 2026-12-30: round 20 fixes: blood lag (the heavy-fight blood benchmark now holds 54.8 fps with blood on versus 52.9 fps with blood off under headless software rendering, 0 frames over 50 ms versus 22 of 23 before); Doomspire cracks are thinner without changing shapes or count; knocked-back regular enemies lose windup/swing and enter a short recovery/cooldown (bosses immune); every boss raises wave totals and the live cap through all ten bosses; player attack arc and floor aim marker sit at the sprite feet; all menus and labels use VT323 at 1280x720 and 844x390.
- 2026-12-30: audit round 2. **Worker balance:** the score cap and co-op party damage range now mirror `Core.stageWaveSpec` exactly (opening foes, fixed wave totals, replacement quota, timed reinforcements, ranged count, spawn gap and wave multipliers), so valid co-op and late-cycle runs no longer fail with `party_damage_mismatch` or `score_too_high`. `scoreCapValue` stays the crit-free base cap for the `cycle_too_high` cutoff; `runScoreCap` applies the critical/double-hit ceiling `critCapMul(picks) = 1.5 × (3 + 0.5 × max(0, picks − 5))` before the 1% margin. Cutoffs: solo normal rejects cycle 49 (48 accepted), solo hard rejects 38 (37 accepted). **Sign-in run posting:** a finished run posted while signed out, or refused with 401 `discord_sign_in_required`, is kept in `pendingEndRun`; after Discord sign-in, `submitPendingEndRun()` posts it once, and sign-out or a new run start clears it. **Guest-name DoS:** `Core.resolvePlayerName` filters the bounded cleaned name (and `isAllowed` caps its input at 256 chars) instead of the raw wire string. **CSP:** OAuth popup and error pages send a per-response `style-src` nonce and put the same `nonce` on their inline `<style>`. **Account cap:** `accountNewestIds` skips best run ids, so an account keeps its best run plus its newest nine other runs (10 visible) when the best run is also the newest. **Copy:** solo setup hint says `BEGIN THE SAGA`; the replay tag says `SEPARATE FROM THE SOLO SAGA`. **Dead code:** removed eight unused production helpers (`parseSaveRaw`, `nextStagePhase`, `beginHardWave`, `upgradeFootHtml`, `upgradeCardSynergyBadges`, `upgradeCountHtml`, `upgradeNowHtml`, `boonChipHtml`) and updated the tests that loaded them. **Docs:** README, `docs/API.md`, `presence/README.md` and this review now match the live Worker, wave rules, score cap, cleanup error codes, test counts and coverage. Gameplay, balance, sprites, boon colours, crest, arena art, barriers, floors and boss upgrade card styling are unchanged. Tests: 464 pass, 0 fail; complexity guard 8 pass; core coverage 96.66 % lines / 98.80 % branches / 91.36 % functions; loaded-module coverage 97.52 / 91.71 / 91.94.
- 2026-12-30: audit round 1. **Phone HUD type:** the 844x390 score plate CSS now matches the approved compact spec: the BEST row is 11 px with a 35 px label and 13 px value (was 12/36/14), the combo count is 12 px, HITS is 11 px and the `x3` chip is 12 px (was 16/12/11). **Compact mode chips:** the two score-plate chips no longer repeat long practice/PvP labels that spilled outside the plate (36 px past the row at 1280x720, 43 px at 844x390): solo keeps `CYCLE n` + difficulty, practice shows `PRACTICE` + difficulty, and PvP shows `PVP` + mode (`1V1`, `1V1V1V1`, `2V2`), so every live mode and difficulty value stays visible inside the plate. HUD ids, gameplay values, sprites, arena and boss art, the crest file, the settings panel, CRT, GLASS WARP and BLOOM are unchanged. **Docs:** README now describes the current main menu (END CURRENT RUN under SOLO SAGA, settings button, current HUD phone numbers and compact chips) and the CODE-REVIEW intro points to the latest Parts. Tests: updated phone HUD and chip assertions in `tests/round15-final.test.cjs` and `tests/ui.test.cjs`; 457 tests pass and the complexity guard passes.

### Added

- 2026-12-30: approved IRONBLOOD visual set and four gameplay changes (HANDOFF round 18). **A1 arena art:** five 1280x720 arena plates `assets/arena/arena-{0..4}-{ashen,frozen,drowned,doom,storm}.png` rebuilt from the mockup-17 recipe (plain pixel floors, top-rim torches only, mockup-17 barriers, background landmarks) and preloaded by `js/arenaart.js` with the live overlay fallback; arena shapes, hit areas and spawn rules unchanged. **A2 pixel blood:** 3 px grid drops and ground splats in the approved foe (`#4e0908/#8a110d/#c21c12/#ef3320/#ff5a3a`) and boss (`#6e0a09/#9c1613/#b4211a`) palettes, 0.40 floor squash along the hit direction, 80-splat pooled floor layer with stepped fade bands, air layer above fighters. **A3 muted sheets:** all 45 player, enemy and boss sheets rebaked with the HANDOFF muted grade (desaturate 33%, warm dust 16.8%, contrast .94, -2.4 red/green and -3 blue) while pure white hit-flash silhouettes stay pure white; `tools/mute_sprites.js --check` passes with the refreshed manifest. **A4 arena tint:** 18% soft-light plus 6% overlay in the arena accent (`#ff8a45`, `#8fd8ff`, `#5fe0c8`, `#ff6a3a`, `#f2c94c`) and a radial edge wash (accent darkened 55%, 0.72 stop, multiply 34%) drawn on the canvas below the DOM UI, 0.4 s cross-fade and static under reduced motion. **A5 soft markers:** fill/line alpha x0.62, line width x0.55 (min 1.4 px) and rim pass 0.42; hit shapes, timing and damage unchanged. **A6 gold boss boon row:** 4 px gold metal frame, gold glow, moving halo and wide faint shimmer with key "2" kept in place and reduced motion stopping the animation; picker rows open greyed for 1.0 s with no preselection. **B2 picker lock:** `UPGRADE_LOCK_MS = 1000`, `upgradeLock`, held on pause/hidden tab, ignores clicks/taps/1-3/Enter/Space (the game has no gamepad input handler), clears on pick/leave, and the host validates guest picks with the same lock. **B3 melee knockback:** class bases Björn 190, Sigrún 150, Halvar 120, Astrið 90 px, floor-plane decaying push (`KNOCKBACK_DECAY 9.5`, heavy x1.2), bosses resist to 18% capped at 46 px, arena wall clamp + damp, small idle foes stagger 0.12 s (0.28 s with the upgrade), `kx`/`ky` synced for enemies and bosses; new stacking boon `knockback` (Ramshead Charge, +25% per stack, upgrade +60% and stagger, all four class pools, new hand-edited pack icon `assets/icons/boons/knockback.png` credited to Shikashi CC BY 4.0). **B4 one boon per stat:** `BOON_STATS` / `BOON_UPGRADE_STATS` / `BOON_MERGES`, per-class pools deduplicated with weights kept and ≥3 distinct stats, boss upgrades made pure per-stat (fury +45% attack speed, boots +30% move, reach +35% reach/+25% wider, vigor +60 health, wind 45% faster recharge, bane +50% below half health, sweep +35% area/+15% reach, pierce +40% damage, stagger +30% stagger/+15% boss damage/+50% below half health), sweeps/stagger absorb removed class dups; old saves map removed ids to the kept boon with stacks preserved (Halvar reach→sweep and hide→parry, Astrið whetstone→pierce, Sigrún bane→stagger, Björn whetstone→counter) and synergies updated (`shieldWall` parry 4, `whirlwind` sweep 6, `giantFeller` stagger 4, `riposteMaster` counter 4) so all 12 synergies remain reachable; merged stacks use the kept boon's current effect. **B1 enemies:** Roster B sheets verify wired for Pit Hound, Ash Bat, Frost Howler, Wyrm Spawn, Bilge Rat, Armored Golem and Ward Stone, wave counts and difficulty unchanged. Tests: `tests/round18-handoff.test.cjs` (10 tests) added; 474 tests pass, complexity guard passes; browser checks at 1280x720 and 844x390 had no console errors. Screenshots in `screenshots/round18/`; docs (`README.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `CREDITS.md`) updated; arena source packs, authors and licences are recorded in `CREDITS.md` and `assets/arena/licenses/SOURCES.md`.

- 2026-12-30: round 15 final visual turn. **Roster B** rebuilds the ten non-boss enemy sets from Enemy Galore I: seven new sheets (`canine_brown`, `canine_black`, `spiked_slime`, `armored_golem`, `pebble`, `ash_bat`, `bilge_rat`) sliced from the 4-column source grids and baked with the approved `tint_grade` (luminance to a single-hue ramp mixed back with the source at strength t, alpha preserved, p99 luminance normalisation so dark sprites reach the hue). Sets in order: Ashen Pit (Pit Hound, Ash Wraith), Cinder Brood (Ash Bat, Hex Seer), Winter Pack (Rime Wolf, Frost Howler), Wyrmfire Brood (Wyrm Spawn, Wyrmfire Kobold), Drowned Court (Bilge Rat, Deep Gazer), Tide and Mist (Brine Slime, Drowned Skull), Crimson Chorus (Crimson Bat, Blood Acolyte), Iron and Forge (Armored Golem, Slag Spitter), The Galebound (Ward Stone, Storm Wraith) and Barrow Swarm (Grave Rat, Howe Archer), each with matching `color`/`dark` tokens, target heights 68/62/62/48/62/48/116/62 per spec and the existing ten unique ranged shots; gameplay multipliers, bosses and arena art are untouched, and `assets/sprites/enemies/licenses/SOURCES.md` and `CREDITS.md` are updated. **Compact HUD Layout A** replaces the score plate markup and CSS: desktop right 12/top 16/width 268/padding 10-12/3 px border/6 px shadow, crest 36x36, SCORE 16 px gold over 40 px bone score with 2 px shadow, 44x44 red pause button (3 px `#b5382c` border, 3 px shadow, two 6x22 bone bars at x+13/x+25 y+11), 3 px deep-red rule, 24 px BEST row at 44 px, 22 px CYCLE/NORMAL chips (EASY `#c9f08a`/`#566b31`, HARD bone/`#2a0d0c`/`#b5382c`), 20 px right-aligned combo line with the `x3` red chip and the icon row 8 px below the plate, right edges aligned; phone 844x390 right 9/top 12/width 209/padding 8-9/border 3/shadow 5, crest 28, SCORE 12, score 31, pause 40x40 with 5x18 bars, rule 2, BEST row 19, chips 17/12, combo 16/12/11 and 40x40 icons 8 px below the plate, clear of touch controls. All HUD ids, live values and `aria-live` remain. **Menu fixes:** END CURRENT RUN sits directly under SOLO SAGA in the solo slot; mode then class then difficulty order stays; class change is blocked while paused/playing/upgrade; controls hint stays first-run only; solo boss replay stays separate from the saga entry; the leaderboard is larger (1049 px desktop, 84% phone), scrolls inside its bounds, shows the Discord sign-in prompt and keeps the fullscreen control in the corner clear of the card; Saga Complete keeps a scrolling body with pinned actions and a Quit button and fits the viewport. **Subtle fringe:** `FRINGE_MAX_SPLIT` drops from 0.0035 to 0.0015 (0.15% edge, scales 1.92/3.84/1.27 at 1280/2560/844), zero at centre, same radial falloff, no blur or bursts; FRINGE toggle and reduced-motion behaviour stay. New `tests/round15-final.test.cjs` (9 tests) and updated superseded roster/HUD/fringe/palette expectations; full suite 457 tests pass, 0 fail, complexity guard passes. Dashboard probe and screenshots are in `screenshots/audit15/` at 1280x720 and 844x390.
- 2026-12-30: round 14 approved OPTIONS / SETTINGS panel with GLASS WARP and BLOOM. The single settings panel (`#settingsOverlay`) now matches the approved mock: 560 px wide at 1280x720 (top 40, centred), 3 px `#46372d` border, `#130c0c` fill, 8 px hard black shadow, no radius and a `rgba(6,4,4,0.74)` scrim; header crest 44x44 pixelated, gold `OPTIONS` 17 px with 4 px tracking, bone `SETTINGS` 38 px, 40x40 close X; AUDIO SOUND row with a 64x32 switch and MUSIC/EFFECTS rows with 280x10 sliders and percent labels (defaults 70% / 85%, click or drag, arrows step 5%, Home/End jump 0/100, both rows hide when SOUND is off); 3 px divider, VISUALS caption and muted `TOGGLE ANY EFFECT LIVE`; five 46 px row cards (BLOOD, CRT SCREEN, COLOUR FRINGE, GLASS WARP, BLOOM) with 64x32 switches (ON `#8f1418` fill, 3 px `#b5382c` border and bone knob; OFF `#0a0606` fill, `#46372d` border and muted knob); footer `CHANGES SAVE ON THIS DEVICE` and gold `ESC TO CLOSE` (`TAP X TO CLOSE` on touch). Every switch applies live without closing the panel and saves through the existing saga save; Esc/X close, Tab stays trapped, hidden sliders leave the tab order and every control has an accessible name and state. On 844x390 touch the panel is 92vw wide, the body scrolls, header and footer stay fixed, targets are 40 px+ and slider tracks are 280 px with no sideways scroll or cut-off. GLASS WARP and BLOOM are one whole-frame SVG `backdrop-filter` post pass (`#glassFrame`, z-index 9997, below FRINGE 9998 and CRT 9999) over canvas and all UI: mild barrel warp k = 0.010 with f = 1 + k*r^2 + 0.010*r^4, rounded 40 px glass corners at 1280x720 scaled with the viewport, 4 px `#080606` bezel, rim darkening to 42% over 26 px, 6% top-left sheen at 24%/18%, thin rim lip, and bloom after the warp (highlights above about 52% brightness, 9 px blur at 1280x720, screen back at 60%). The 160x90 displacement map rebuilds on resize with a 2x resolution cap; the pass runs only when a switch is on; both default on and save as `glass` and `bloom`; mouse aim and touch positions map through the inverse warp and warped UI buttons near the glass edge receive clicks/touches at their painted position; reduced motion keeps static warp and bloom; CRT and FRINGE keep working. New `tests/round14-settings-glass-bloom.test.cjs` (14 tests); full suite 448 tests pass, 0 fail, complexity guard passes. Playwright probe (`screenshots/audit14/probe.cjs`) passed at 1280x720, 2560x1440 and 844x390 touch for panel geometry, focus trap, live toggles, sliders, SOUND-off hiding, reload persistence, warped aim and painted pause-button clicks with zero console errors.

- 2026-12-30: round 13 settings panel and Iron & Ember palette. One pixel SETTINGS button (`#settingsBtn`, 40 px or larger) now sits on the main menu, in play and on pause and opens one settings panel (`#settingsOverlay`, `#130c0c` panel, 3 px `#46372d` border, hard black shadow, VT323): SOUND on/off, MUSIC and EFFECTS sliders shown only while SOUND is on, BLOOD, CRT and FRINGE. The old loose SOUND/BLOOD/CRT/FRINGE buttons are removed from the menu and pause rows; the room-key field, Discord sign-in and FULLSCREEN stay. Opening from play pauses first (host, solo or guest), `body.settings-open` hides the HUD and touch controls so the panel never covers them, targets stay 40 px or larger, and the panel fits 844x390 touch with no cut-off. All settings save across reloads through the existing saga save and muted flag. The approved Iron & Ember palette is applied to every UI surface (menu, mode/class/difficulty, pause, settings, how-to-fight, leaderboard, replay box, boon pick, synergy banner, boss upgrade, trial/round splashes and victory, Saga Complete, rotate screen, HUD plates with the Saga Plates layout, toasts, buttons and chips): background `#060404` with `#0e0808` to `#060404` radial lift, panels `#130c0c`, deep `#0a0606`, panel2 `#1c1212`, border `#46372d`, iron `#8c8377`, red fill `#8f1418`, red edge `#b5382c`, hover/focus borders `#c4402f` (borders only, never text), gold `#d9c49b`, bone `#efe2c6`, muted `#b09e84`, on-primary `#fff3da` and hard black shadows. `#ff6a55` and `#e0705a` are retired from UI CSS and JS tokens; every boon keeps its own colour, and sprites, arena art, boss art and the approved crest file are untouched. All small-text alpha colours were made solid so visible text reaches WCAG AA 4.5:1. New `tests/round13-settings-palette.test.cjs` (6 tests) covers the panel markup, opening from menu/pause/play/guest, every setting saving across reload, sliders hiding with SOUND off, 40 px targets and HUD/touch clearance, the pixel panel style, palette coverage and the retired-hex scan. Full suite: 434 tests pass, 0 fail; complexity guard passes. Local Playwright probe (`screenshots/audit13/probe.cjs`) passed at 1280x720, 2560x1440 and 844x390 touch on all listed screens including boss phase 2, leaderboard, Saga Complete, settings and rotate screen with zero console errors, zero failed requests, no overlap/cut-off and no sub-4.5 small-text contrast.

- 2026-12-30: round 12 CRT overlay and colour fringe. Two fixed full-viewport layers now sit above the game and UI on every screen, with `pointer-events: none` so all clicks and touches pass through. The CRT layer (`#crtOverlay`, z-index 9999) uses pure CSS gradients: 1 px scanlines every 3 px at 18% black, a vignette from 55% radius to 38% black at the edges, a soft top/bottom 40 px shade to 10% black, one 3.5% white roll band 10vh tall drifting down over 9 s (`crtRoll`), and a 1.6% fractal-noise grain that drifts slowly over 12 s and never strobes. The colour fringe (`#fringeOverlay`, z-index 9998) is a static radial RGB channel split through `backdrop-filter: url(#ibFringeFilter)`: three colour-matrix channels, red displaced outward and blue inward by `FRINGE_MAX_SPLIT = 0.0035` of the larger viewport side at the corners (4.48 px at 1280x720, 8.96 px at 2560x1440, 2.95 px at 844x390), with a 128 px radial displacement map rebuilt only on resize and zero displacement at the centre; no blur and no hit burst. Both are on by default and save as `crt` and `fringe` in the saga save (`js/core.js`, `js/game.js`); old saves load both on and wrong types count as save damage. Two icon switches (`#crtToggle`, `#fringeToggle`, `.fx-toggle`) join the existing menu toggle row and the pause row, hidden on the leaderboard, HUD, touch controls and boon pick, with titles and `aria-pressed` state, and all Round 12 CSS is appended in one restyle-friendly section. `prefers-reduced-motion: reduce` stops the roll band and grain while keeping scanlines, vignette and the static fringe. `tests/core.test.cjs` defaults updated and new `tests/round12-crt-fringe.test.cjs` (5 tests) added; 428 tests pass and the complexity guard passes. Local Playwright checks passed at 1280x720, 2560x1440 and 844x390 touch on menu, play, pause and boon pick (defaults on, both switches saved and restored across reload, panes clear, reduced-motion computed states, fringe sharp at centre and split at corners, zero console errors or failed requests). Screenshots: `screenshots/audit12/`. The approved crest logo is unchanged.

- 2026-12-30: round 11 boon selection on open. Boon picks and boss upgrade picks now open with every row idle: dark `#140d0e` fill, secondary dark `CHOOSE n` / `UPGRADE` button and no selected row. `renderUpgradeOptions` no longer marks the first enabled row selected; it resets `upgradeSelIndex = -1` and clears the hover gate. A row becomes selected only when the player hovers it with a mouse or pen (`pointermove` arms hover after a fresh render, so a pointer already resting over a row when the pick opens selects nothing), tabs/focuses onto it, uses arrow keys (from none, Down/Right selects the first row and Up/Left the last, wrapping through enabled rows), presses 1, 2 or 3, or taps/clicks it. Enter, NumpadEnter or Space takes the selected row once (via `takeSelectedUpgradeRow`, routed from focused row buttons through `handleButtonPauseKey`); 1, 2 and 3 still take their row straight away. Touch pointer movement never hover-selects, so on touch no row is selected until tapped, and a tap marks that row selected and keeps the existing immediate pick. Multiplayer co-op pick chips open idle (`choosing...`), have no selected state and only gain `.done` after a real pick. In `style.css` the Rune Rail row, key and CTA highlight selectors now use only `.selected` and `.chosen` (removing the `:hover`/`:focus-visible` duplicates), so the selected look is unchanged and cannot highlight a row from a stationary pointer on open; boon data, stack counts, synergy banner, boss upgrade rows, HTML, the approved crest logo and all other behaviour are unchanged. Added `tests/upgrade-selection.test.cjs` (4 tests); 423 tests pass and the complexity guard passes. Local Playwright checks at 1280x720 and 844x390 touch passed for fresh boon and boss upgrade screens (all rows idle, including reopening with the cursor over a row), hover/arrow/Enter/Space/1-3/tap selection and picks, and co-op chips, with zero console errors or failed requests. Screenshots: `screenshots/audit11/`.

- 2026-12-30: round 10 longer non-boss waves. Non-boss stage waves now use a fixed total instead of an opening group only: `Core.stageWaveTotal` starts at 12/16/20 enemies for waves I/II/III in cycle 1 solo, rises with the wave index, party size (up to +4) and cycle (up to +10) and caps at 32. `Core.stageWaveOpening` keeps the opening group at 3-6 foes, `Core.stageWaveScheduled` spreads the remaining fixed total over the wave clock (`Core.stageWaveSpawnGap` / `firstSpawn`, 1.4-3.4 s gaps, faster in later and denser waves), and `Core.stageWaveRespawns` raises the kill-triggered replacement cap from 6 to 12 (7/8/9 solo cycle 1, up to 12 with wave, party and cycle bonuses). `js/game.js` adds `stageScheduledLeft`, `stageSpawnT` and `stageSpawnSeq` to spawn timed reinforcements during `updateStage`, while every kill still triggers `spawnStageReplacement` until the replacement quota is spent; both pools increment `stageTotal` and stop at the fixed total. The live arena stays capped at 6 (matching the six safe spawn slots): timed spawns wait while full and spawn immediately when the arena is empty, and a wave ends only when no enemies, scheduled spawns or replacements remain. Opening, timed and replacement spawns all use the shared safe planner (inside the arena, 150 px clear of every player, 24 px body gap, clear of floor obstacles and live blockers). Wave stat multipliers, difficulty selection/scaling, class balance, boss fights/scaling and all UI/CSS are unchanged; the approved crest logo is untouched. Updated the superseded wave expectations in `tests/core.test.cjs`, `tests/feature-turn.test.cjs`, `tests/longer-waves.test.cjs`, `tests/refactor.test.cjs`, `tests/round2-audit.test.cjs`, `tests/spawn-safety.test.cjs` and `tests/wave-three.test.cjs`; added `tests/wave-pacing.test.cjs` (5 tests) for fixed totals, replacement spawns/cap, timed spread/live cap/wave end, spawn placement rules and unchanged boss/difficulty/class rules. 419 tests pass and the complexity guard passes. Local Playwright checks passed at 1280x720, 2560x1440 and 844x390 touch for early, late and boss waves with all four classes and zero console errors or failed requests.

- 2026-12-30: round 9 crest logo. Replaced the old menu emblem, page favicon, apple-touch icon and web app manifest icons with the owner-approved crest supplied as `assets/ironblood-crest-option1.png` (1024x1024 PNG, 1,244,377 bytes, SHA-256 `ab4ac580ea428b5f1f6026d0b53949b5608678b2840e83f7864649f54ed653f9`). The black background outside the glowing red rim is cut to transparent, the red rim glow is kept, and the crest is cropped square and tight with a small even margin; all sizes use nearest-neighbour resizing only. New files: `assets/logo-1024.png`, `assets/logo-512.png`, `assets/logo-192.png`, `assets/logo-64.png`, `assets/logo-32.png`, `favicon.ico` (16/32/48 px) and `favicon-32x32.png`. The web app manifest uses 192 and 512 px crest icons for any/maskable, the apple-touch icon uses `assets/logo-192.png`, and the menu centrepiece uses `assets/logo-1024.png` in the same spot with no layout, colour, type or button-position changes. The old `assets/emblem-vikings.png` stays as an archived file and is no longer used by the menu, page icon or manifest. `AGENTS.md` now records that the IRONBLOOD logo and crest are approved owner-supplied files that must never be redrawn, traced, regenerated or recreated. Added `tests/round9-crest.test.cjs` (7 tests) and updated the superseded emblem assertions in `tests/menu-restyle.test.cjs` and `tests/round6-saga.test.cjs`; 414 tests pass and the complexity guard passes. Playwright checks passed at 1280x720, 2560x1440 and 844x390 touch in fresh and signed-in menu states with zero console errors, failed requests, overlap or overflow.

- 2026-12-30: round 8 audit. Boon and boss-upgrade screens now use the approved Rune Rail look: `#070505` background with a soft `#160b0c` to `#050404` radial glow, `#140d0e` panels, `#1f1315` selected rows, `#0e0708` deep wells, 3 px boon-colour borders, hard black shadows, square corners and VT323 wide-spaced type. The header shows the hot-red `TRIAL <X> SURVIVED · TRIAL <Y> AWAITS` kicker, the bone `CHOOSE YOUR BOON` title, the muted `Pick one boon before the next lord wakes.` sub line and chips for the class (selected style, hot-red border), weapon (dark, gold text) and `SYNERGY READY: <NAME>` (gold outline). Each full-width row has the 44x44 key box, 8 px colour bar, 84x84 icon well with the existing boon icon, text column (name, kind line, short flavour), a 460 px values column and a 150x48 button; the selected or hovered row gets `#1f1315`, a 3 px boon-colour border, a 7 px hard black shadow, a key box filled with the boon colour and the red primary button, while other rows keep `#140d0e` and the dark `CHOOSE n` button. All row colours, bar, borders, icon well and big number come from `UPGRADES[].color`. Values show a bold bone current line (`NOW ...` or `CURRENT · ...`) above a stat plate (`#0e0708`, 2 px boon-colour border, ~30 px boon-colour number, gold label and detail line). Active synergies show one gold-outlined banner above the rows with a sparkles icon, `SYNERGY UNLOCKED`, the synergy name and effect in bold bone, and requirement chips in each boon's colour; rows that finish a synergy read `UNLOCKS <NAME>` in gold. Boss upgrades use the same rows with `BOSS UPGRADE · YOUR ×n STACKS`, `CURRENT · <old effect>`, the upgraded plate (for example `4TH / HIT STRIKES TWICE`, `+35% / ATTACK SPEED`, `×3 / CRITICAL DAMAGE`) and the `UPGRADED · ...` detail line and `UPGRADE` button. The footer hint reads `PRESS 1, 2 OR 3 · OR CLICK A ROW`. On 844x390 touch the same three rows fit with no sideways or vertical scroll, shrunk key box/bar/icon well/type, 68 px row and 86x42 button tap targets, and the toggles stay clear of the header. Boon data, stacking, weapon-specific names, upgraded forms, icons, co-op picks and keyboard 1/2/3/click handling are unchanged; no boss scaling numbers appear in the boon UI. Added `tests/round8-rune-rail.test.cjs` (5 tests) for the palette/geometry, row colours, stat plate, synergy banner/UNLOCKS and boss upgrade rows; 407 tests pass and the complexity guard passes.

- 2026-12-30: round 7 audit. Difficulty is now locked while a saved run is in progress, the same way the Viking is locked: `hasRunInProgress()` treats cycles, bosses, carried boons (`upgrades`/`boonUpgrades`) and `runActive` as a run under way (completed sagas still unlock). The title-screen difficulty picker gets `.diff-pick.locked`: EASY/NORMAL/HARD buttons are disabled (`disabled` and `aria-disabled="true"`), non-selected buttons are greyed like the locked class (`opacity .4`, `grayscale(.68)`, `cursor: not-allowed`), each button's tooltip says the difficulty is locked until the run ends, and a gold note `DIFFICULTY LOCKED UNTIL THE RUN ENDS` appears under the buttons (`#diffLockNote`); the difficulty description hides while locked. `setSavedDifficulty()` now checks the new `Core.canChangeDifficulty(state, runInProgress)` rule (menu or lobby only, never while locked) so locked clicks and programmatic calls never write the save or change `game.difficulty`. Multiplayer lobbies follow the same lock: a host opening a lobby with a mid-cycle saved run keeps the fixed difficulty and the lobby badge reads `DIFFICULTY · <X> · LOCKED UNTIL THE RUN ENDS`; host welcome/snapshot messages carry the lock flag (`rl`) and guests in that lobby are locked too, so no player can change it mid-cycle. In a fresh pre-run lobby the host can still change the difficulty, which updates the lobby badge and is sent to guests before the raid starts. Victory, defeat and END CURRENT RUN clear the run and unlock the picker while keeping the chosen difficulty saved across reloads. Added `tests/difficulty-lock.test.cjs` (4 tests: locked during a run, locked in a mid-cycle multiplayer lobby, unlocked after END CURRENT RUN/victory/defeat, fresh player not blocked and saved across reload) and updated the `hasRunInProgress()` assertion in `tests/ui.test.cjs`; 402 tests pass and the complexity guard passes.

- 2026-12-30: round 6 audit. **Phone fullscreen and web app manifest:** a small square fullscreen button (`#fullscreenBtn`, top right on overlays and end/pause screens, under the score plate in play, in the menu bottom row) requests element fullscreen with `navigationUI: 'hide'`, toggles its exit icon and `aria-pressed`, and keeps working through pause and the run end; fullscreen change locks `screen.orientation` to `landscape` on Android and releases it on exit. iPhone Safari and browsers without the Fullscreen API hide the button automatically (`body.no-fullscreen`), and the game keeps its 16:9 stage with `viewport-fit=cover` plus `env(safe-area-inset-*)` stage padding so notches and rounded corners never cover HUD or controls without moving them. `manifest.webmanifest` (name IRONBLOOD, `display: fullscreen`, `orientation: landscape`, theme/background `#070505`, existing `assets/emblem-vikings.png` any/maskable icons) is linked from `index.html` with mobile/apple web-app tags. **Phone pause:** touch devices now hide the desktop `WASD / J / LMB / B / RMB / SHIFT / SPACE` rows and show a two-column touch control list (JOYSTICK, Tap/Hold STRIKE, Hold BLOCK, Tap DASH) with 40 px rows and 40 px action buttons; the card fits 844x390 with no sideways scroll and hides the desktop press hint. SOUND / BLOOD toggles are no longer hidden outside the menu after a mode is picked. **Rotate screen:** the portrait hint now matches the pixel menu (background `#070505`, panel `#140d0e`, 3 px `#4a3229` border, 8 px hard black shadow, square corners, VT323 letter-spaced heading `#ff6a55`, gold `#d9c49b` caption, bone `#efe2c6` pixel phone sigil, same wording and portrait touch behaviour). **Saga Plates HUD:** one top-left plate holds player name, HP text, HP bar, stamina bar, class line and combat state line, with the co-op party list right under it and boon slots below as 48 px square framed icons with stack counts, plus/upgraded and synergy markers and full tooltips; top centre keeps the boss trial line, boss name, boss bar with phase tick, boss title and boon hint; the top-right plate holds SCORE, score number, BEST, cycle and difficulty chips, a 44 px pause button and the combo line. Plates are `#140d0e` with 3 px `#4a3229` borders and hard black shadows, VT323 caps, bars `#a3151a` with `#e0705a` edges, hot `#ff6a55` accents, gold `#d9c49b` and bone `#efe2c6`; phase-2 boss name, low-HP pulses and combat states are kept. On 844x390 touch the plates scale down (left 30%, centre 32%, right 23%, 36 px boon slots on two rows under the plate, 2-column party rows) and stay clear of the joystick, STRIKE, DASH and BLOCK. Added `tests/round6-saga.test.cjs` (7 tests) for fullscreen toggle state/orientation lock/iPhone hiding, the manifest, phone pause touch controls, pixel rotate tokens and Saga Plates markup/CSS/boon slot rendering; updated three superseded assertions in `tests/round3-deep-audit.test.cjs` and `tests/ui.test.cjs`; 398 tests pass and the complexity guard passes.

- 2026-12-29: sprite-middle attack origin and longer non-boss waves. Player attacks and aim rays now start at the middle of the sprite, 64 screen px above the feet anchor (`Core.PLAYER_MID_Y`, `Core.playerMidPoint`): mouse aim, auto-aim, PvP aim, touch auto-aim, guest aim, melee/PvP/skewer/charged hit geometry and the shared attack drawing all use the midpoint in the same frame, and both the attacker and target anchors shift together so reach is unchanged. Ground markers (boss and foe telegraphs, arena hazards and attack area markers) stay anchored at the feet, and the block ring stays at the feet. Every non-boss wave is longer: wave opening counts now start at 4 (plus the existing party 2+, party 4 and cycle 3+ bonuses), and wave respawns start at 4 (plus the existing wave, party and cycle bonuses), both still capped at 6 so a wave ends; solo cycle-1 waves are 4/5/6 opening foes with 4/5/6 respawns (8/10/12 kills, was 6/8/10). Safe placement, the three boon choices after cleared waves, three-wave-to-boss flow and boss scaling from all boons are unchanged. Added `tests/attack-origin.test.cjs` (6 tests) and `tests/longer-waves.test.cjs` (4 tests), and updated existing wave expectations; 362 tests pass and the complexity guard passes. Playwright checks at 1280x720, 2560x1440 and 844x390 touch (touch tap auto-aim and touch hold charge included) verified all four classes hitting an enemy in front and to the side, full charged hits, a boss telegraph drawn at its feet pixels, all three waves clearing 8/10/12 kills to a three-card boon screen and then waking the boss with the three-boon scale, with zero console errors and zero failed requests. Live cache-busted URLs matched local Git blob hashes for `js/core.js` (`7f7412b8c6f89dcf356ec0d6f589464060820cc0`), `js/game.js` (`646e179a860c0249158b5eb8ccf8ea337342086f`) and `js/art.js` (`c2872d00e474a2ad5fb45519df48de37db318370`). Live screenshots: `screenshots/turn19-1280x720-sword-side-light.png`, `turn19-1280x720-sword-front-light.png`, `turn19-1280x720-spear-side-light.png`, `turn19-1280x720-axe-side-light.png`, `turn19-1280x720-fists-side-light.png`, `turn19-1280x720-sword-charge.png`, `turn19-1280x720-boss-telegraph.png`, `turn19-1280x720-wave0.png`, `turn19-1280x720-boon-wave0.png`, `turn19-2560x1440-sword-side-light.png`, `turn19-2560x1440-boss-telegraph.png`, `turn19-2560x1440-wave0.png`, `turn19-844x390-touch-sword-side-light.png`, `turn19-844x390-touch-boss-telegraph.png`, `turn19-844x390-touch-wave0.png` and `turn19-844x390-touch-fists-touch-charge.png`.

- 2026-12-29: pixel menu restyle, third pre-boss wave, arena-rim orb fix and XSS hardening. The main menu and setup screens now follow the approved pixel-art viking mockup: near-black and blood-red panels, bone text, bundled `VT323` pixel font (`assets/fonts/VT323-Regular.ttf`), viking emblem (`assets/emblem-vikings.png`), square corners, 3 px borders and hard black offset shadows. Screen one shows the emblem, title and tagline on the left and the framed panel on the right (SOLO SAGA, MULTIPLAYER, LEADERBOARD, HOW TO FIGHT, name field with the blue SIGN IN WITH DISCORD button, room-code join, SOUND / BLOOD toggles). Screen two shows the smaller emblem and the wide panel with BACK, the four class cards (HALVAR sword, ASTRIÐ spear, SIGRÚN double axe, BJÖRN fists), EASY / NORMAL / HARD chips and BEGIN THE SAGA. Multiplayer, replay, pause, how-to and leaderboard overlays share the pixel styling; the in-game HUD, arena, fighters and boss art are unchanged. Every stage now runs three enemy waves before its boss (`STAGE_WAVES = 3`, `Core.stageWaveIndex` clamps 0..2): the normal wave, a harder middle wave and a final wave, each with capped respawns, safe non-overlapping spawns away from all players, and a boon choice; the first pick starts the next wave and the last pick wakes the boss, and the extra wave and boons count in boss scaling (solo and multiplayer, all cycles). Boss projectiles now despawn at the arena ellipse with their impact burst clamped inside the rim, guest snapshots drop out-of-arena shots, bosses get a wider rim margin (Syldr and Rán 160, others 58), and Syldr's staff head, Rán's held water orb and Syldr's phase-2 orbit wisps clamp to the arena floor. XSS hardening covers every player-text sink and the Discord flow: the Worker strips angle brackets and control characters from run and Discord fields, allowlists auth popup payloads, renders result and error pages with a constant nonce-guarded inline script, strict CSP, and escaped data attributes so attacker text never enters script code; the client validates the message origin, nonce and popup source, and all dynamic names use `escapeHtml`, context-appropriate DOM APIs or `textContent`. Added `tests/menu-restyle.test.cjs` (3 tests), `tests/wave-three.test.cjs` (4 tests), `tests/orb-arena.test.cjs` (4 tests) and `tests/xss.test.cjs` (9 tests); 352 tests pass and the complexity guard passes. Menu checks at 1280x720, 2560x1440 and 844x390 touch found zero console errors, page errors, failed requests, sideways overflow or clipped panels; the in-browser arena scan ran all 10 bosses through both phases at all four rim edges plus live fights with zero out-of-arena bosses, projectiles or orbs.

- 2026-12-29: feature turn. The main menu now asks for the mode first (`SOLO SAGA` or `MULTIPLAYER`); the class and difficulty pickers (`#menuSetup`) stay hidden until a mode is chosen, for solo and multiplayer. A first-run `HOW TO FIGHT` guide shows movement, attack, charged attack, block and dash with keyboard/mouse keys and touch buttons; it closes on dismiss/Enter or when the first fight starts, and `controlsShown` (new saves false, old saves treated as true) remembers that it was shown once. `REPLAY A DEFEATED BOSS` is its own option under PLAY SOLO and lists only beaten bosses; `game.practice` runs leave the saga save, run lock and leaderboard untouched. Enemy waves now send replacements after kills (3 in wave 1, 4 in the hard wave, up to 6 with a larger party or later cycles; capped so the wave ends), placed by `Core.placeStageSpawns` with live enemies as blockers away from every player, inside the arena and without overlap. Clearing either wave opens a boon choice (`WAVE I FELLED · CHOOSE A BOON` / `WAVE II FELLED · CHOOSE A BOON`); the first pick starts the hard wave and the second wakes the boss. Boss rewards now offer `up:<boon>` upgrades for boons the player holds instead of base boons; all 15 boons have upgraded forms (Whetstone +50% weapon damage and every 4th hit hits twice, Bloodthirst party heal 8%, Iron Hide blocks one big hit every 10 s, Rune of Ruin crits x3, plus 11 more) applied into `boonUpgrades`. Twelve named synergies (Grindstone Fury, Red Frenzy, Shield Wall, Kingsbane, Whirlwind, Giant Feller, Windrider, Riposte Master, Skewer, Jarl's Bulwark, Doomgrinder, Last Stand) activate at their listed stack counts; active cards and HUD boons get gold trim and the synergy name, the upgrade screen lists active synergies, and boon choices mark boons that finish a near synergy. Upgrade and synergy power count toward boss scaling in solo and multiplayer. Added `tests/feature-turn.test.cjs` (15 tests); 332 tests pass (317 existing + 15 new) and the complexity guard passes. **Checks:** live sweep at 1280x720, 2560x1440 and 844x390 touch passed 59/59 checks per viewport with zero console errors, page errors, HTTP errors or failed server requests (only browser-cancelled in-flight presence polls on page reload): first-run controls showed once, menu order gates class/difficulty behind mode, all four classes started with the picked class and weapon (touch buttons visible only on touch), boss replay listed only the three beaten bosses and left the save and leaderboard untouched, wave kills spawned capped replacements away from players, wave I and wave II each offered three boon cards, the hard wave followed the first pick and the boss followed the second, boss defeat offered only `up:` upgrades for held boons and the pick saved to `boonUpgrades`, Grindstone Fury showed gold trim and its name on the HUD plus its name on the upgrade screen, near-finish choice cards showed `FINISHES SYNERGY · GRINDSTONE FURY`, all ten phase-2 overlays drew back and front for their boss, the leaderboard opened inside the viewport, and the solo run lock survived reload and cleared through END CURRENT RUN. Cache-busted live URLs matched local Git blob hashes for `index.html` (`7d27e4e9636825944f9ac879d931c261c7f30c98`), `style.css` (`14bf24355bf51a31eb9d9826b612198d128a4aac`), `js/core.js` (`041ed916877593686217c64c3af413797c6dfa44`), `js/game.js` (`11278da2c832e2071d86e790ff2466bcf1a67ec9`) and `tests/feature-turn.test.cjs` (`48ce9b6b85beb2d9c26974ee20eb5a9a176a364b`). Live screenshots: `screenshots/turn-feature-controls.png`, `turn-feature-menu-solo.png`, `turn-feature-menu-multi.png`, `turn-feature-replay-box.png`, `turn-feature-wave-respawn.png`, `turn-feature-wave-boon.png`, `turn-feature-boss-upgrade.png`, `turn-feature-after-upgrade.png`, `turn-feature-synergy-hud.png`, `turn-feature-synergy-upgrade.png`, `turn-feature-near-finish.png`, `turn-feature-touch-controls.png`, `turn-feature-touch-boss-upgrade.png` and `turn-feature-phase2-overlays.jpg`.

- 2026-12-29: round-17 deep audit. `rescaleBossForParty()` now recomputes
  `boss.projMul` with the same capped party-boon formula as `makeBoss()`, so
  a roster shrink or rejoin during a fight scales projectile and dash speeds
  with health, damage, speed and cast time. Co-op guests now acknowledge
  input sequences: every `snapPlayer` record carries `sq` (last accepted
  `netInputSeq`) and `resendWelcome()` sends `ak: 1`. New hosts enable
  `net.ackSupported`; `applySnapshotPlayer()` calls `noteGuestInputAck()` and
  any newer ack clears `net.inputUnackedSince`, even while later packets are
  in flight. `guestSendInput()` calls `noteGuestInputSent()` when a packet is
  actually sent, `guestNetTick()` clears the unacked clock outside `playing`,
  and `noteVisibleWake()` clears it on wake. `isCoopHostSilent()` now also
  fires after 7 s of unacknowledged guest input with snapshots still arriving,
  returning the guest to the menu with `The host connection was lost.` instead
  of a frozen screen. On the host, `onHostData()` records `entry.guestHidden`
  from the round-10 cancel flag (`c: 1`) and clears it on the next regular
  input; `checkSilentCoopGuests()` closes and removes a non-hidden co-op guest
  silent for 7 s while playing, while a sleeping hidden guest is kept. Added
  `tests/round17-audit.test.cjs` (5 tests). **Checks:** 317 tests pass (312
  existing + 5 new); the complexity guard passes; `js/core.js` coverage stays
  100 % lines, 99.36 % branches and 100 % functions. Live round-17 audit:
  guest rejoin during a phase-2 boss cast resumed the same fight with matching
  HP, charge state, boss phase/overlay and one connection; closing a guest
  mid-boss rescaled HP and kept the fight, 3→2→1 roster shrink preserved
  victory/defeat records, leaderboard rows, local runs and solo boss HP 739;
  slow/lossy snapshots and inputs recovered with no stuck movement, a 7 s
  one-way uplink break returned the guest to the menu and cleaned up the host
  (boss 1219→739), a visible silent guest was dropped by the host while a
  hidden guest was kept for 7.8 s, and boon power 0.265 gave `projMul` 1.0106
  before the guest left and 1 after. Final live sweep at 1280×720, 2560×1440
  and 844×390 touch passed every check: all four classes (Bjorn unarmed
  135 HP, Astrið spear 100 HP, Halvar sword 125 HP, Sigrún axe 100 HP) moved
  with real keys or the touch joystick, charged to a ready pulse
  (`chargeReadyFired`, `chargeReadyT > 0`, full `chargeT`), released into an
  attack, paused and resumed; the save/run lock blocked all four class cards
  after a reload mid-run (start label `CONTINUE THE SAGA`, `END CURRENT RUN`
  visible) and cleared cleanly; three defeats and one victory recorded four
  local runs per viewport, with the victory ledger auto-opening and marking one
  row (`aria-current="true"`), and the menu ledger showing all four local rows
  among 14 shared runs. All ten phase-2 boss overlays (`skarn`, `syldr`,
  `vargr`, `fafnir`, `mordred`, `ran`, `eirvig`, `ironblood`, `hrimgrim`,
  `nidhogg`) reported `isOn`, and each backend, front and tint draw path ran
  (counts rose for every boss), with zero console errors, page errors, failed
  requests or HTTP errors at each viewport. Live screenshot:
  `shots/round17-live-sweep.png`. The 30.9-minute phone touch soak ran 287
  real-touch loops: 15.26 min landscape 844×390 gameplay with 90 loops, 90
  phase-2 overlays (all ten bosses every chunk), 180 move, 180 charge, 90
  dash, 90 block, 90 release and 90 neutral checks, 18 touch pause/resume
  pairs, frame average ~16.68 ms, p99 16.8 ms, max 33.5 ms, zero frames over
  50 ms, zero long tasks, zero console or page errors, and heap 8.66–31.3 MB
  ending 14.42 MB; plus 15.64 min portrait 390×844 rotate-hint coverage with
  197 loops, 1,379 taps, 394 swipes, 197 multi-touch gestures and 197 blocked
  start/control attempts, frame average 16.67–16.73 ms, p99 16.8 ms, zero
  errors and 7 initial-paint long tasks (max 163 ms) across 8 fresh launches,
  none in follow-up chunks. Details are recorded in `docs/CODE-REVIEW.md` Part V.
- 2026-12-29: round-16 deep audit. Guest PvP duel end results now use a
  dedicated sanitizer: only the duel fields `{ pvp, abandoned, silent, title,
  text, winnerId, loserId, winnerName, loserName, winnerTeam }` cross the
  wire, with an empty title unless the host sent one, so raid fields
  (`victory`, `practice`, `cycle`, `roundIndex`, score fields, `board`,
  `party`, `runId`) and the placeholder `DUEL ENDED` title no longer leak into
  a guest's duel result; raid results are sanitized separately with
  `pvp:false` and no duel fields. The unused `addDuelEndFields` and
  `clearDuelEndFields` helpers were removed. Added
  `tests/round16-audit.test.cjs` (1 test) and a concurrent one-time OAuth
  consumption test in `tests/discord.test.cjs` (two parallel callbacks with
  the same state yield one 200 and one 400 and one Discord token exchange;
  two parallel logins with the same code yield one 200 and one 400).
  **Checks:** 312 tests pass (310 existing + 2 new); `js/core.js` coverage
  remains 100 % lines, 99.36 % branches and 100 % functions; complexity guard
  passed. Live round-16 audit before the release: PvE co-op round completed by
  two players through both stage waves and Skarn to the upgrade screen, boon
  pick and round 2; 1v1, 2v2 and free-for-all played to their result screens
  with matching winner fields on every tab, rematch from host and guest, and
  an abandoned `OPPONENT LEFT` screen on mid-fight disconnect; mid-fight PvE
  disconnect and rejoin resumed playing with the new guest; production Worker
  reject paths returned 401 (no/bad session), 403 (wrong origin), 400
  (reused OAuth state, invalid login code) without using the owner's Discord
  account; a 30.4-minute live soak (1,826 s, 184 samples) cycled all ten
  phase-2 overlays (281 boss changes), nine full mode-screen/lobby/leaderboard
  cycles (27 Peer sockets created, 27 closed, 0 active/errored) with 103
  listeners throughout, one timeout and one RAF throughout, zero console or
  page errors, only three startup/navigation long tasks (max 75 ms) and a
  post-GC heap of 9.46 MB (below the 16.5 MB first sample); touch-only phone
  play killed Skarn through both waves and the upgrade screen with two-finger
  joystick + held STRIKE, a third-finger dash during charge, and block +
  movement. Full live sweep after the release deploy is recorded in
  `docs/CODE-REVIEW.md` Part U.
- 2026-12-29: round-15 deep audit. `js/bosstransform.js` now caches every radial
  and linear gradient per canvas context (64-key bound, LRU refresh only at
  the cap): ember columns, light shafts, veils, wave ribbons, Syldr orbs and
  the Ironblood core are drawn under transforms with `globalAlpha`, and Rán's
  unit wave gradient is oriented along each ribbon's endpoints. Warm frames
  allocate zero radial and linear gradients across all ten overlays, even on
  one shared canvas (59.67 → 0 per combined frame; 17 → 0 per boss); the
  48-frame tint cache is true LRU and a failed gradient build always restores
  its saved canvas state. In `js/game.js`, the leaderboard renders 40 rows at
  a time and appends the next chunk on scroll near the bottom so all 500 rows
  stay reachable without one long task; shared-board refreshes keep loaded
  rows and scroll position; opening focuses `#lbRows` quietly (or `#lbBackBtn`
  when empty) and closing returns focus to `#leaderboardBtn`; host errors for
  a missing Peer library show in visible `#modeStatus` while the mode screen
  is open; editing the room code clears the error; lobby entry focuses Copy
  Link/Leave and leaving returns focus to MULTIPLAYER. Phone max-height ≤470
  mode screens use clamped readable type (10–19px) and larger touch targets
  (PvP cards 45.8px, join row 29–30px, Back 36px, lobby actions 34–36px)
  without overflow at 844×390. **Checks:** 310 tests pass (303 existing +
  7 new: 5 in `tests/round15-audit.test.cjs`, 2 in
  `tests/bosstransform-draw.test.cjs`); Chromium pixel compare against the
  round-14 renderer showed max channel diff ≤2/255 and zero pixels over 2;
  combined all-ten overlay command time fell from ~9.53ms to ~7.64ms per
  frame with identical draw calls (344 fill, 79 stroke); leaderboard open
  fell from 91.9ms sync + 63ms layout (5537 nodes) to 18–20ms sync with no
  long tasks and 40 rows/477–917 nodes; all 500 rows remained reachable.
- 2026-12-29: round-15 overlay and menu polish. Fáfnir's phase-2 overlay now
  draws only a soft red aura glow and small drifting red embers; the twin
  neck/head, smoke plumes and every code-drawn vector shape are removed, and
  the guard test asserts Fáfnir draws no vector art. Vargr's phase-2 overlay
  is redesigned as a cold pale-blue aura around the body, slow falling snow
  across him and faint icy breath at the muzzle, using soft gradients only
  (no drawn vector shapes, spikes or lines, distinct from his old look and
  every other boss). The leaderboard card matches the main-menu width and type
  scale (`min(94%, 89s)`) at 1280×720 and 2560×1440, keeps the full-width phone
  layout at 844×390, stays clear of the BLOOD and SOUND buttons, keeps the
  Discord sign-in prompt, and scrolls all rows inside its own box. The
  main-menu class picker now stays locked after a page reload whenever the
  saved saga has a run in progress, including cycle 2 or partial progress with
  a stale `runActive: false`; END CURRENT RUN remains the way out and unlocks
  the cards after confirm. Added `tests/class-lock.test.cjs` (2 tests) and two
  soft-only overlay draw tests in `tests/bosstransform-draw.test.cjs`; updated
  the overlay guard and UI tests. **Checks:** 303 tests pass (299 existing +
  4 new). Local Chromium checks at 1280×720, 2560×1440 and phone 844×390 with
  touch covered all four classes locked after reload, blocked class changes,
  END CURRENT RUN cancel/confirm, leaderboard clearance/scroll/Discord prompt,
  and both phase-2 overlays.
- 2026-12-29: round-14 deep audit. New `tests/bosstransform-draw.test.cjs` (5 tests) draws all ten calm phase-2 overlays front and back on a mock canvas, gates phase/dying, freezes reduced motion, checks zero-alpha tint and the bounded 48-entry tint cache, and budgets warm-frame radial gradients; the presence suite grows to 24 tests (ownership, parallel name reservation, stale beat), multiplayer modes to 14, and Discord auth to 10 (299 total). Calm phase-2 overlays now create unit radial gradients once per canvas context and reuse them with translate/scale/alpha (warm frames drop from 139 radial gradients to 4, Hrímgrim from 57 to 0), hoist static boss geometry, avoid per-frame callback/array allocation, and cap the tint canvas cache at 48 entries by zeroing evicted canvases.
- 2026-12-29: calm 50% boss transformation redesign. Syldr's "Ashen Veil"
  phase-2 look (soft purple halo, ring of stars and orbiting wisps) is kept
  exactly as it was and used as the quality reference. The other nine bosses
  were rebuilt in the same calm style with their own shapes and motion:
  Skarn (Molten Core) rising ember columns, furnace glow and molten motes
  around the chest core; Vargr (Shed the Ice) low ground mist, drifting snow
  and soft frost ridges along the back, with no crystal spikes; Fáfnir (Twin
  Maw) red-only grave-fire glow, ash smoke and embers; Mordred (Drowned
  Crown) teal drowned light, slow bubbles and a soft dripping veil; Rán (Tide
  Unbound) flowing blue wave ribbons and a tidal aura; Eirvíg (Wings Aflame)
  a warm crimson-gold halo, drifting feathers and soft flame; The Ironblood
  (Iron Unchained) hot iron inner glow, soft dark halo and a few sparks, with
  the arm chain links removed; Hrímgrim (Stormcrown) an amber storm-cloud
  mass, slow swirls and sparks, with no bolts or zigzags; and Níðhöggr
  (Barrow Bloom) green low fog, rising barrow wisps and soft root shadows,
  with no green crack lines. Every `hotLine` crack stroke, `lightning()` call,
  chain link and crystal spike is gone from the transformation module, and
  the heavy whole-sprite colour wash is cut to a subtle tint (0.12–0.16 wash)
  so the original sprite and colours still read. Gameplay is unchanged: the
  50% trigger, host sync, timing, hit areas, ground markers,
  attack colours and Syldr purple / Fáfnir red are untouched. Added a test in
  `tests/boss-phase2-balance.test.cjs` that the module draws no
  `hotLine`/`lightning`/chain/crystal/crack strokes, keeps the nine non-Syldr
  tints subtle, keeps Fáfnir red and preserves Syldr's overlay and tint.
  **Checks:** 283 tests pass (282 existing + 1 new). Local Chromium checks at
  desktop 1280×720 and phone 844×390 (touch controls visible, no overflow,
  clean console) covered all ten phase-2 overlays; live 10-boss screenshots
  are stored in `shots/` and live deploy verification is recorded in the
  task report.
- 2026-12-29: one Multiplayer button with PvP/PvE mode screen. The title screen
  now has a single `MULTIPLAYER` button in place of the separate PvP and Co-op
  buttons. It opens a mode screen with two groups: PvP `1V1` (2 players),
  `1V1V1V1` free-for-all (4 players) and `2V2` (4 players), plus PvE
  (`PVE RAID`, 1-4 players), which plays exactly like the old co-op raid.
  The chosen class, name and skin survive the menu, the join class picker and
  room creation; the picker starts on the saved Viking with confirm ready.
  All PvP modes reuse the existing room codes, host authority, rematch flow,
  pause handling and disconnect handling. `PVP_MODES` and `lobbyStartAllowed()`
  gate start until the exact player count is in the room and show a plain
  waiting line (`Waiting for players: n / N. Need k more to start.`). 2v2 pairs
  slots 0/1 as TEAM A and 2/3 as TEAM B, spawns teams on opposite sides and
  removes friendly fire from melee, auto-aim and target picking; 1v1v1v1 makes
  every Viking a rival and ends with the last player standing. The mode screen
  fits phone 844×390 and desktop 1280×720 and 2560×1440 with no clipped text,
  overlap or horizontal scrollbar. Added `tests/multiplayer-modes.test.cjs`
  for the mode list, player-count gate, 2v2 team assignment, no-friendly-fire
  rule and chosen class surviving the menu. **Checks:** 282 tests pass
  (275 existing + 7 new). Local Chromium checks at 1280×720, 2560×1440 and
  844×390 showed no clipping, overlap or scrollbar; local multi-tab rooms
  joined and started 1v1, 2v2, 1v1v1v1 and 4-player PvE. `startPvpMatch()` now
  refreshes the rival seen clocks so a long lobby cannot kick the first guest
  as silent at match start. Live deploy verification is recorded in the task
  report.
- 2026-12-29: leaderboard safe layout and visible Discord sign-in prompts.
  The leaderboard now reserves a top safe zone (`6.6s`) above its card and
  caps the card to the remaining height with internal scrolling, so it never
  sits under or over the BLOOD and SOUND buttons at desktop 1280×720,
  desktop 2560×1440 or phone 844×390 with touch; the run-end card shares the
  same top safe zone. The leaderboard and run-end screens now show a clear
  `You need to sign in with Discord to post a score.` prompt with the same
  Discord logo and `Sign in with Discord` button as the name field whenever a
  signed-out player opens the shared board or finishes a run that would post.
  The prompt hides for a signed-in session, after a successful submit or in
  local audit mode, and a 401 `discord_sign_in_required` response shows it
  rather than failing silently. Server-side 401 `discord_sign_in_required`
  behaviour is unchanged. Added UI/state tests for layout safe zones and
  prompt visibility (275 tests pass). Live boss transformation screenshots
  and a labelled 10-boss contact sheet were captured from the live site with
  Chromium at 1280×720. Real Discord OAuth round-trip remains unperformed;
  local browser checks used a stubbed OAuth callback, and the live button was
  checked only for starting the real Discord authorization popup.
- 2026-12-29: unsigned leaderboard rows removed for good. The production
  leaderboard had two pre-sign-in rows with no Discord id (`WE WE`, id
  `my85j6ig-czvpyq`, score 1,060,596; `Sung Jin Woo`, id `my85fpz4-fjdwy8`,
  score 670,124). The Worker now deletes stored rows whose `discord_id` is
  NULL or blank during schema setup, keeps every row with a real Discord id,
  and filters the public read query (`WHERE discord_id IS NOT NULL AND
  TRIM(discord_id) <> ''`) plus a JS row check so a stored unsigned row can
  never show even if inserted while an isolate is warm. `GET /leaderboard`
  returns only linked rows; `countRuns` counts only linked rows and the
  write-side 401 `discord_sign_in_required` check is unchanged. The guarded
  `POST /leaderboard/cleanup` route is unchanged.
  **Checks:** 271 tests pass (presence 21, including a new test where a
  Discord-linked row shows, unsigned/blank rows are hidden and purged,
  unsigned rows do not count, a signed POST still returns and shows the run,
  and a no-token POST still returns 401). The production Worker was deployed
  and published; the first request purged the two unsigned rows and
  `GET /leaderboard` returns `{"runs":[],"limit":500}`. The real Discord
  OAuth sign-in path was not re-run; a signed session token against the
  Worker logic with a fake D1 verified local posting/reading.
- 2026-12-29: 50% boss transformation phase balance. The boss is now immune
  from the moment the 50% trigger fires until the
  transformation cast ends: hits deal no damage, give no combo, score or
  damage numbers, and show a `TRANSFORMING / IMMUNE TO DAMAGE` label over the
  boss plus a small `IMMUNE` hit cue (forwarded to guests as `tfImmune` fx).
  The trigger hit clamps at `floor(maxHp * .5)`, so a huge hit or a burst of
  charged hits on the trigger frame cannot skip or kill through the
  transformation. After the cast, the transformed boss takes 0.75× damage
  (`BOSS_TRANSFORM_TAKEN_MUL`, one choke point for melee, charged hits, boons
  and any damage over time), deals 1.15× damage to players
  (`BOSS_TRANSFORM_DMG_MUL` via `bd()`) and chases 1.06× faster
  (`BOSS_TRANSFORM_SPEED_MUL` only; cast times, attack tells, recovery
  windows and ground markers are unchanged). The host applies all rules and
  sends `im` in `snapBoss` next to `tf`; `applySnapshotBossFields` mirrors
  `im` to guests and guests still never run boss hit or kill code. The rules
  are always on. The 10 transformation looks, art, hit areas and ground
  markers are unchanged.
  **Checks:** 270 tests pass (new `tests/boss-phase2-balance.test.cjs`, 9
  tests; settings/refactor tests updated). Scripted full-fight balance runs
  in Chromium: Skarn 17.6 s (50% at 5.63 s, immune 2.6 s, 3 charged hits on
  the trigger frame left 369 HP unchanged, phase 2 ended at 16.05 s); Fáfnir
  23.8 s (50% at 8.1 s, immune 2.7 s, trigger burst left 541 HP unchanged,
  phase 2 ended at 22.22 s); both reached PRACTICE COMPLETE with zero
  post-transform damage-rule mismatches. Local desktop 1280×720 and phone
  844×390 checks clean; full live verification follows.
- 2026-12-29: 50% boss transformations. Every
  boss now takes its own visual form from the 10-boss study sheet when it
  drops to 50% health: Skarn Molten Core, Syldr Ashen Veil, Vargr Shed the
  Ice, Fáfnir Twin Maw, Mordred Drowned Crown, Rán Tide Unbound, Eirvíg Wings
  Aflame, Ironblood Iron Unchained, Hrímgrim Stormcrown and Níðhöggr Barrow
  Bloom. `js/bosstransform.js` adds behind-body and front overlay layers plus
  a tint wash on the boss sprite; hit areas, timings, damage and boss ground
  markers are unchanged. The host sends the boss state in the snapshot so
  every player in the run sees the same transformation.
  **Checks:** 261 tests pass; local modified build verified in Chromium at
  1280×720 canvas captures for all 10 transformed bosses; no console
  errors. Real Discord OAuth sign-in was not repeated in this check.
- 2026-12-29: small-enemy spawn safety. Stage foes now spawn away from every
  player in the run using each player's live position at spawn time (minimum
  150 px clear), keep at least 24 px beyond both body radii apart so spawns
  never overlap, and stay fully inside the arena ellipse with their own body
  radius plus a 4 px wall pad. On the Storm-Howe, standing ward stones and
  grave slabs are avoided too. `Core.placeStageSpawns` samples open arena
  points for a bounded 48 tries per foe, then falls back to the furthest open
  point from the players instead of spawning near one. The host plans the
  whole wave once at spawn time and the existing snapshot sends those same
  positions to every co-op screen. No boss 50 % transformation work was done.
  **Checks:** 260 tests pass; `js/core.js` coverage 100 % lines, 99.36 %
  branches, 100 % functions. New `tests/spawn-safety.test.cjs` fails on the old
  fixed-spot code and covers the co-op two-moving-player spawn check, obstacle
  clearance, bounded fallback and spawn-time-only planning.
- 2026-12-29: audit round 11: production Worker publish, Discord sign-in live,
  signed-score leaderboard and cleanup. The production Worker at
  `https://ironblood-presence-qga9kt.freebuff.site` now serves the presence,
  leaderboard, cleanup and Discord OAuth routes with its own D1 database and
  the secrets `DISCORD_CLIENT_ID`, `DISCORD_OAUTH2` and
  `LEADERBOARD_ADMIN_TOKEN`. `CLIENT_ID` in `js/discord.js` is
  `1587314860222324758` and the live game uses the production endpoints, so
  the "Sign in with Discord" button is visible on desktop and phone. The one
  redirect URL for the Discord app is
  `https://ironblood-presence-qga9kt.freebuff.site/auth/discord/callback`.
  **Leaderboard sign-in:** `POST /leaderboard` now requires a Worker-signed
  Discord session token from `/auth/discord/session`; a post without one gets
  HTTP 401 `discord_sign_in_required` (`Sign in with Discord to post a
  score.`). `GET /leaderboard` stays open. The verified numeric id is stored in
  `runs.discord_id` and never returned publicly; older guest rows still list.
  **Cleanup:** the production board was seeded with the preview board, then
  `presence/cleanup-round8.json` returned `{"ok":true,"deleted":30,"count":2}`;
  the 2 remaining runs are real guest scores (`WE WE`, `Sung Jin Woo`).
  **Checks:** 252 tests pass; `js/core.js` coverage 100 % lines, 99.29 %
  branches, 100 % functions. Live Chromium 1280×720 and 844×390 touch: button
  visible, production endpoints, leaderboard shows 2 real runs, no console
  errors and no layout overflow. The real Discord sign-in/sign-out round-trip
  could not be completed without Campbell's Discord account; the production
  start route returns 302 to Discord with the exact production callback.
  No audio or arena art was changed.
- 2026-12-29: round 11: Discord sign-in beside the name field (start menu and
  co-op lobby) with the official Discord logo and "Sign in with Discord"
  wording. The button is hidden by default until `CLIENT_ID` is set in
  `js/discord.js`; free name entry is unchanged while it is empty. After a
  successful OAuth2 popup sign-in the Discord username fills both name fields,
  which become read-only with `NAME FROM DISCORD · LOCKED`; the Sign out
  control clears the link and unlocks free entry. The verified numeric Discord
  id is saved next to the name as `discordId`; `Core.SAVE_VERSION` is now 4 and
  older saves migrate with `discordId: ""`. The Worker source adds
  `GET /auth/discord/start`, `GET /auth/discord/callback` and `POST
  /auth/discord/session` using the authorization-code flow with one-time state
  (D1), PKCE `S256`, scope `identify` only, no bot token/user and one-time login
  codes. Discord application redirect URL:
  `https://ironblood-presence-qga9kt-preview.freebuff.site/auth/discord/callback`;
  Worker secrets: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`. The Worker and
  its two new D1 tables remain source-only and were **not** published; the
  existing cleanup route is also still source-only. **Checks:** 251 tests pass;
  `js/core.js` coverage 100 % lines, 99.29 % branches, 100 % functions. Live
  Chromium 1280×720 and 844×390 touch: default hidden button, configured
  sign-in popup (simulated reply on the preview host, no real Discord app yet),
  auto-filled locked name that rejects real typing, reload lock persistence,
  sign-out and free rename, lobby lock, no console errors and no layout
  overflow. The real Discord OAuth round-trip was not run because no Discord
  client id/secret exist yet.
- 2026-12-29: audit round 10: 30-minute two-player co-op soak, visibility/sleep
  and pause input fixes, tab-close name flush, bfcache online reset, boss-death
  races and all-five-arena real-fight performance.
  **Network and visibility:** hidden or blurred guests now send one neutral
  `c: 1` cancel packet (`guestSendInput(true, true)`, `flushGuestNeutralInput`)
  and `hostHandleInput()` clears their remote movement, block, taps and charge
  through `clearPlayerHeldInput()` without firing a charged attack; a waking
  guest refreshes `net.lastHostSeenAt` through `noteVisibleWake()` (visible and
  window focus) so the 7 s host-silence check does not kick a sleeping phone,
  and a hidden host upgrade no longer auto-picks on wake (`hostNetTick()` skips
  while hidden; `net.hiddenAt` time shifts `game.upgradeAt` on wake).
  **Pause and end states:** `pauseHostGame()` calls `clearPartyHeldInput()` so a
  guest charge held at the pause is not released on resume. `pagehide` flushes
  a valid focused name through `flushPendingNameSave()` and writes only when
  the name changed; a persisted `pageshow` (`onPageShow`) returns host/guest
  sessions to a clean menu with `The online session ended while the page was
  away.`. `finishBossDeath()` requires `playing` and `updateAllDownState()`
  defers defeat while the boss is dying, so a killed boss resolves even if a
  teammate quits or every player is down during the death animation; two lethal
  `killBoss()` calls in one frame score once. **Checks:** 242 tests pass;
  `js/core.js` coverage 100 % lines, 99.46 % branches, 100 % functions. Live
  Chromium 1280×720, 2560×1440 and 844×390 touch: every class, all 10 practice
  chips/5 arenas, charge-ready light-up (desktop and touch), saves (RUNE v3 survives a focused tab reload), local leaderboard, co-op
  rooms `UK837G`/`SR9RHJ`/`YWTKSD`/`QBEBAX`, PvP rooms
  `PGKM5V`/`AKZCFF`/`F44QM8`, solo defeat/victory rematch and menu, zero game
  console errors or failed requests. A full 1800 s two-player co-op raid soak
  (31 samples, room `N5F795`) stayed in play with 2 players and boss HP 952,
  zero errors and zero long tasks; weighted rAF average 17.93 ms, p95 worst
  33.3 ms, max 66.7 ms (two games in one renderer), shared JS heap 16.2–45.6 MB,
  pending timers 0–3, listener adds/removes 2/0; host hidden for 20 s at 540 s
  paused both screens and recovered to `playing` in 20,424 ms. All-five-arena
  real fights: worst rAF average 16.95 ms (arena 4), max frame 33.4 ms, 0 long
  tasks, draw calls 1,102–1,553/frame, worst tracked movement latency 21.4 ms
  and tap-release-to-attack 10.8 ms. Code commit
  `ebb7f5b6e967c95b7361cf59462c366992d4230e`; docs follow-up commit separate.
  Worker publish still waits (20,406-byte source, SHA-256
  `41102abb9bc4fdc84cc52b652093f8dd41b83d00bd4f263572200659bec4f9fa`);
  Firefox 1589 and WebKit 2413 remain unverifiable here. Full notes in
  `docs/CODE-REVIEW.md` Part P.
- 2026-12-29: audit round 9: host silence, pause-card, reconnect and save
  edge fixes, live co-op/PvP stress and real-fight performance.
  **Network and pause:** `isPvpHostSilent()` now fires only while the guest is
  `playing`, so a paused duel whose host tab is hidden no longer shows a false
  `THE HOST LEFT`; a silent co-op host during play now ends the raid cleanly
  with `The host connection was lost.` after 7 s (`isCoopHostSilent`,
  `handleCoopHostLost`). Resuming a duel calls `refreshHostPeerSeen()` so the
  host's rival silence clock restarts and does not kick the paused rival.
  `showGuestPause(false)` and `hideAllOverlays()` clear stale `guest` and
  `local-pause` classes and reset the quit label so the next guest pause opens
  cleanly. A fresh connection from the same peer replaces a closing stale link
  through `replaceStaleConn()` in `registerHostConn()`. **Saves:** an explicit
  null or unreadable version counts as damaged (`saveFieldsDamaged`); a corrupt
  save written by another tab while the title screen is open resets the menu to
  a fresh saga with `SAVED PROGRESS WAS DAMAGED` while a live run keeps
  playing (`applyExternalDamagedSave`, `handleExternalParseFailure`).
  **Checks:** 235 tests pass; `js/core.js` coverage 100 % lines, 99.46 %
  branches, 100 % functions. Live Chromium 1280×720, 2560×1440 and 844×390
  touch: every class, all 10 practice rounds/5 arenas, charge-ready light-up,
  save v1/v2→v3, null/corrupt/quota/two-tab saves, co-op room
  `GS8A9C` (third player, leave/rejoin, silent host), PvP room `4622AD`
  (third-joiner refusal, pause/resume with hidden host, silent host, win/loss
  and both rematch directions), zero console errors or failed requests. A 50 s
  two-player raid soak kept 32 window listeners on each page and 6–12 MB heap
  with zero errors; an 8 s real fight sampled 16.67 ms average rAF (p95 16.7
  ms, 0 long tasks), ~1,158 canvas calls/frame, movement latency median 2.6 ms
  and tap-release-to-attack 4–9.8 ms. Code commits
  `2c4f98b2fa6d0a1dd3f5a000ed6fb34ae59a5ffc` and
  `c47750cc9e32571c244c43f49bde6aa5b189752f`; docs follow-up commit separate.
  Worker publish still waits for approval (20,406-byte source, SHA-256
  `41102abb9bc4fdc84cc52b652093f8dd41b83d00bd4f263572200659bec4f9fa`);
  Firefox 1589 and WebKit 2413 remain unverifiable here. Full notes in
  `docs/CODE-REVIEW.md` Part O.
- 2026-12-29: audit round 8: clean shared board (guarded cleanup source,
  local-board opt-in and client test filter), save versioning, storage-cleared
  handling, focus-loss pause, audio resume/persistence and docs/code sweep.
  **Shared board:** the Worker source adds token-guarded
  `POST /leaderboard/cleanup` (`LEADERBOARD_ADMIN_TOKEN`, `{ "ids": [...] }`,
  body cap 8192 bytes, 1–500 valid unique ids, chunks of 100, idempotent,
  returns `{ ok, deleted, count }`, 503/403/400/413/405 errors); it is
  source-only and was not published. `js/leaderboard.js` hides the 30 known
  audit/soak ids plus any `probe-` id and supports an opt-in local board
  (`?board=local`, window flags or `localStorage.ironblood.boardMode =
  'local'`) that skips shared GET/POST and shows `LOCAL BOARD · AUDIT MODE —
  NOT SHARED`. Live default board showed `SHARED ONLINE · 0 RUNS` with 0
  rows; local mode made no shared requests (`shots/r8-leaderboard-clean.png`).
  **Saves:** `Core.SAVE_VERSION = 3`; old/version-less saves migrate and
  writes carry the version; a newer-version save is backed up under
  `ironblood.save.future` (or left untouched and protected if backup fails)
  and shows `SAVE FROM A NEWER VERSION`; storage cleared in another tab
  resets the menu with `SAVED PROGRESS WAS CLEARED`, resets a cleared best
  score to 0, and leaves a live run playable with a warning notice. Live
  checks covered old save RUNE/sigrun/boss 3/version 3, future v99 backup and
  warning, and two-tab clear in menu and mid-run (`shots/r8-future-save.png`,
  `shots/r8-cleared-save.png`). **Audio/focus:** audio starts locked before
  the first click, resumes on gesture/focus, pauses duck music to 0.45 and
  resume to 1, mute/volume (37/62) persist across reload; blur/visibility
  loss resets input and pauses solo/host play (not guests). Live window blur
  paused, P resumed, SOUND OFF and 37/62 persisted across reload. **Sweep:**
  removed dead `openEndRunFromMenu` and unused ids `diffPick`,
  `lobbyClassPick`, `endBoard`, `lbBoard`; fixed Worker store/limit wording,
  publish status, test counts and Round-4 rank claim; added
  `presence/cleanup-round8.json`. **Checks:** 228 tests pass; `js/core.js`
  coverage 100 % lines, 99.46 % branches, 100 % functions. Live Chromium
  1280×720, 2560×1440 and 844×390 touch: every class, all 10 practice
  rounds/5 arenas, charge-ready light-up, clean board, saves,
  co-op room `23XRXM` and PvP room `W2C7KJ`, zero console errors/failed
  requests. Firefox 1589 and WebKit 2413 could not launch here (missing
  `libgtk-3` / `libatk-1.0.so.0` OS libraries, no root), so they remain
  unverified. Code commit `2b96cf1f80d15cc03a2255275d3b0567d5317cca`; Worker
  publish awaits approval (20,406-byte source, SHA-256
  `41102abb9bc4fdc84cc52b652093f8dd41b83d00bd4f263572200659bec4f9fa`,
  `LEADERBOARD_ADMIN_TOKEN`, cleanup payload file). Full notes in
  `docs/CODE-REVIEW.md` Part N.
- 2026-12-29: audit round 7: corrupt-save warning, play-time failure handling,
  dead-broker hardening, an 8-hour soak and a clean-profile first-run check.
  **Damaged-save warning:** `Core.parseSaveState(raw, opts)` now returns
  `{ value, damaged }` and `parseSave` calls it; arrays and wrong field types
  are flagged while valid saves stay clean. `loadSave` resets a damaged save
  to defaults, removes the bad `ironblood.save.v2` key, sets `saveDamaged` and
  shows the title-screen `#saveWarning` alert: `SAVED PROGRESS WAS DAMAGED —
  Your saved saga could not be read and was reset. Old progress was lost, so
  the game has started a fresh saga.` A clean profile stays quiet. Five live
  damaged variants (bad JSON, truncation, array, type swaps) reset with the
  warning, and no throw; screenshots cover 1280×720 and 844×390.
  **Play-time failures:** a new `#gameNotice` toast shows save-quota failures
  inside an active run and clears after the next successful save; storage
  errors still keep the title-screen note. Going offline shows `OFFLINE — NO
  CONNECTION. PROGRESS SAVES ON THIS DEVICE.` while a solo or host run keeps
  playing, and `BACK ONLINE.` on return; offline co-op/duel guests exit to a
  playable menu with specific messages (`OFFLINE — THE RAID ENDED. YOU CAN
  PLAY SOLO UNTIL YOU RECONNECT.` / `OFFLINE — THE DUEL ENDED. YOUR SOLO SAGA
  IS UNCHANGED.`), and an offline host lobby closes cleanly. Presence and
  leaderboard errors/timeouts keep the normal unavailable status and local
  rows; failed run submits show `SHARED LEDGER UNAVAILABLE — THIS RUN IS SAVED
  ON THIS DEVICE.` and keep the run saved. PeerJS hosts now have an 8-second
  broker watchdog (`onHostOpenTimeout` → `hostOpenFailed`), unavailable-id
  exhaustion fails instead of hanging, guest broker errors return to the menu
  with `BROKER_FAIL_NOTE`, and all temporary timers are cleared. A silent
  broker showed the clear failure after 8 s with the start button disabled
  and PLAY SOLO still working; a real co-op room and real PvP duel survived
  guest offline transitions with the host fight continuing or showing
  OPPONENT LEFT as appropriate. **Soak:** around 28,920 simulated seconds
  (8.03 h) across 661 runs, all 4 classes, 3 difficulties, 10 boss start
  indexes and 5 arenas produced zero page errors; listeners stayed at 83 in
  play, active timers at 1 in the menu and 1–15 transient in play, DOM nodes
  stayed bounded (~2,200 after the capped leaderboard rendered once), and
  heap after GC plateaued at 11.59 → 11.63 → 11.63 MB across three 600 s
  blocks, so no leak fix was needed. **Fresh profile:** a new browser context
  with no save, best or run data loaded the live site, started with the first
  real click, finished a run in 27.4 s, showed VALHALLA WAITS, reset the saga,
  recorded one local run and synced `SHARED ONLINE · 30 RUNS` with zero
  errors or failed requests. **Checks:** 221 tests pass; `js/core.js` coverage
  is 100 % lines, 99.63 % branches and 100 % functions; `tests/round7.test.cjs`
  adds 8 tests. Live at 1280×720, 2560×1440 and 844×390 touch: every class,
  all 10 bosses across all 5 arenas, real co-op and PvP, saves,
  online leaderboard, charged-attack ready cue on desktop and phone touch,
  and zero console errors or failed requests. The Worker atomic quota fix is
  still source-only and was not published. Full notes are in
  `docs/CODE-REVIEW.md` Part M.
- 2026-12-28: audit round 6: hostile save and wire hardening, atomic
  leaderboard quota, keyboard and accessibility fixes. **Save and input
  abuse:** `Core.parseSave` now scans upgrades and boon arrays only up to
  bounded prefixes (`parseSaveUpgrades`, `cleanBoonList`, `cleanParty`),
  `cleanPlayerName` bounds its regex scan for multi-megabyte strings, and
  `parseSaveBestScore` / `loadBest` clamp to 0–1,000,000,000 with non-finite
  values dropping to 0. Corrupt, truncated, empty, array/type-swapped,
  1.5 MB-name and 200k-array saves all cold-load in about 1 s with zero
  errors and no markup in the DOM; the highest score from 400 nines shows 0.
  **Shared board and presence:** `cleanSharedRuns`, `sharedBoardRows` and
  `addSharedRun` cap the shared ledger at 500 runs (`SHARED_RUNS_MAX`), so a
  hostile 20,000-run reply now renders at most 500 rows and stays fast; the
  earlier 20k-row test took 7.28 s. `presence.js` rejects counts above
  1,000,000 (`MAX_PRESENCE_COUNT`), so hostile counts show the normal
  unavailable text. **Co-op and PvP wire security:** guest data and effect
  lookups use own-property checks (`guestDataHandler`, `guestFxHandler`), so
  `__proto__`, `constructor` and `toString` message types no longer hit
  `TypeError`; per-connection message budgets (`allowNetMessage`, 120/s host,
  240/s guest) drop floods; snapshot lists are capped (`SNAP_PLAYERS_MAX` 4,
  enemies 64, pickups 24, telegraphs 64, rings 48, projectiles 160, bursts
  96, texts 96, fx 32, trail 12); guest player names, classes, slots, boons,
  coordinates, health and attack fields are sanitised and clamped
  (`applySnapPlayer*`, `snapFallback`, `finiteOr`). Live checks on the real
  PeerJS channel sent prototype keys, a spoofed join, HTML names, 150 name
  floods and a 300-enemy/100-fx snapshot with zero errors: the guest kept 4
  players, 64 enemies, 24 pickups, 64 telegraphs, 48 rings, 100 projectiles,
  96 bursts/texts, sanitised names and cleaned boons. **Atomic quota:**
  `presence/worker.js` replaces the non-atomic SELECT-then-upsert IP quota
  with guarded single-statement `INSERT ... ON CONFLICT ... WHERE` updates
  checked through `meta.changes`; a new test fires 20 parallel posts from one
  IP and confirms exactly 10 succeed and 10 return 429. The Worker source is
  fixed and tested, but its production publish was left untouched as
  requested. **Accessibility:** interactive controls get a 3 px bone-white
  `:focus-visible` outline; the class, difficulty, join and lobby radio
  groups support Arrow/Home/End navigation with focus kept; B blocks on the
  keyboard; P/Escape work while a pause button has focus; opening pause
  focuses Resume and closing the quit confirm restores a safe focus; the
  canvas has `role="img"`, fallback text and an `aria-describedby` arena help
  paragraph; the HUD gains `#combatState` (`role="status"`, `aria-live`);
  charge-ready and guard states get bone-white non-colour marks (above-head
  chevrons/diamond, dashed inner block ring and front chevron); the menu and
  pause controls show `B or RMB BLOCK`; `prefers-reduced-motion` disables all
  CSS animation/transitions, filters, screen shake and screen flashes, turns
  off the ready sprite pulse (`chargeReadyFlashFor`) and makes
  `chargeWarningFlash` steady. **Checks:** 213 tests pass; `js/core.js`
  coverage is 100 % lines, 99.62 % branches and 100 % functions; new
  `tests/round6.test.cjs` covers save/wire/board/presence caps and
  accessibility wiring. Live after deploy at 1280×720, 2560×1440 and 844×390
  touch: all four classes, all ten bosses across five arena themes (bosses
  spawned per practice index), real co-op and PvP matches, hostile
  leaderboard/presence
  replies, save persistence, 21 live leaderboard rows, charged-ready state at
  all three viewports and zero console errors or failed requests; a 1 s rAF
  sample ran at 60 fps. Full notes are in `docs/CODE-REVIEW.md` Part L.
- 2026-12-28: audit round 5: arena 0 hot-path gradient cache, long-task
  timeline, full arena pixel baseline and relay-only co-op under loss.
  **Arena 0 hot path:** `js/art.js` now reuses torch glow, torch flame, fog,
  mud, low-HP wash and block-wash gradients through a per-context
  `WeakMap`/`Map` (`hotGradCaches`, `cachedGrad`, `cachedRadial`), with the
  exact fresh low-HP wash fallback when red > 1 and eviction at 32 keys. A
  live arena 0 frame drops from **9 to 0** radial gradients (1,800 over 200
  frames to 0); the first frame builds 5 and the first wash frame 2. Two new
  tests in `tests/art-splits.test.cjs` cover reuse and eviction (suite grows
  to **205 tests**; core coverage stays 100 % lines, 99.81 % branches, 100 %
  functions). **Long Tasks:** a 20m 18.9s real-input session (12 chunks,
  Halvar Easy cycle-2 all-ten clear, score 606,868) recorded **3** session
  long tasks, longest **52 ms**, p95 **52 ms**, avg 51.33 ms, total 154 ms;
  page-load 2 tasks (101/80 ms) excluded; no recurring frame task, so no fix
  was indicated. **Pixel diff:** all 75 deterministic frames (15 per arena,
  t=0–8 s) across arenas 0–4 were compared with the stored pre-round-4
  baseline: 2,875,068 / 69,120,000 pixels differ (4.16 %), max channel delta
  **3/255**, no regression above the expected alpha-quantisation rounding
  from cached gradients (arena 0 max 1, arena 1 max 2, arena 2 max 1,
  arena 3 max 2, arena 4 max 3). **Co-op mobile conditions:** a real
  relay-only TURN path through two rstream evaluation credentials used a
  nominated relay/relay UDP pair on both peers; sustained 20 % data-channel
  message loss for 20 s and a 9 s mid-fight blackout both recovered with
  matching health, score and positions, no send errors and no console/page
  errors. Physical phone and real mobile radio/SCTP loss were unavailable;
  loss/blackout were injected at the data-channel layer. **Live checks:**
  all four classes (unarmed/spear/sword/axe), ready flash
  (600 ms), 1280×720, 2560×1440, 844×390 touch, all five practice arenas,
  leaderboard (21 runs, rank #1), PvP duel (pause sync and guest leave) and
  zero console errors or failed requests. Remaining gaps and evidence are in
  `docs/CODE-REVIEW.md` Part K and `shots/_audit5-*.json`.
- 2026-12-28: audit round 4: cached live arena gradients and deeper live checks.
  **Arena hot path:** `js/arenaart.js` now reuses one radial gradient per
  shape, colour and size in a per-context `WeakMap`/`Map` (`cachedGrad` /
  `radialGrad`) instead of creating 9 / 18 / 17 / 25 radial gradients every
  frame in arenas 1–4. Moving glows use context `translate`; animated
  brightness uses `globalAlpha` with fixed stops. Build-time paintings and
  the one-time `drawWeatherGrade` bake are unchanged. The golden live
  draw-call count/hash in `tests/boss-arena-splits.test.cjs` was updated on
  purpose from `3531` / `b82df4d4` to `3591` / `a1afc5eb` with the reason in
  the test; the build golden (`[2836, 8539, 2956, 2654]`, `b5748a4d`) is
  unchanged, later live frames allocate zero gradients, and a new test covers
  the per-context cache (suite grows to **203 tests**; core coverage stays
  100 % lines, 99.81 % branches, 100 % functions). **Live verification:** a
  real-input 20+ minute solo session (deaths and TRY AGAIN, mid-run reload,
  pause/quit reset, no leak), a real-input Halvar Easy clear of all ten bosses
  (score 344,182, rank #1, 10/10 on the shared board), 4×/6× CPU throttle
  frame-time checks, Slow 3G asset load and real-input play, flaky co-op
  join/drop checks, and ~3-minute title/paused idle measurements with no timer
  or memory growth. No new functional defect was found; Worker/D1 production
  publish was left untouched.
- 2026-12-28: audit round 3 fixes. **Save reliability:** a failed save write
  (storage full, blocked or throwing) now sets a failure flag and shows
  `SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON
  THIS DEVICE.` on the title screen while the game stays playable; a later
  successful save clears the note. Open tabs now sync `ironblood.save.v2` via
  the `storage` event and apply another tab's save without a reload (the
  local name is preserved). **Touch and input:** each on-screen axe/block
  pointer is owned by the finger that started it, so extra fingers and other
  fingers' releases cannot cancel a held action; window blur releases
  pointer capture and clears the joystick pointer id so the stick cannot
  stick after focus returns. **Co-op ordering:** guest input carries a
  monotonic `sq` and host snapshots carry `q`; the host ignores stale/duplicate
  input and the guest ignores stale/duplicate snapshots. **Allocations:**
  cached parsed colours and marker colour parts, marker `baseColor`/alpha
  reuse, a bounded smoke sprite cache, a reused camera view object and HUD
  text fast paths cut per-frame allocations without changing arena draw
  operations. `js/core.js` dead branches were removed. New
  `tests/round3-integration.test.cjs` covers save failure/recovery, multi-tab
  sync, stale input/snapshot rejection and touch pointer ownership. Tests grow
  to 202 (core 77, round-3 integration 4); `js/core.js` coverage is 100 %
  lines, 99.81 % branches and 100 % functions. Audit round 3 also verified all
  ten bosses on desktop and phone landscape, long-session stability, network
  error/drop paths, co-op/PvP disconnect screens and 4x CPU throttling.
- 2026-12-28: audit round 2: function splits, complexity guard and Worker
  leaderboard limits. **Complexity:** every named function in `js/*.js` and
  `presence/worker.js` now stays under 10 decisions by the Part A heuristic
  (1 + `if`/`for`/`while`/`case`/`catch` + `&&`/`||`/`?`), with no change to
  behaviour, RNG/update/DOM order, save/wire formats or public names. Split
  helpers were added across `js/game.js`, `js/art.js`, `js/bossart.js`,
  `js/arenaart.js`, `js/sprites.js`, `js/fxart.js`, `js/enemyart.js`,
  `js/audio.js`, `js/presence.js`, `js/leaderboard.js`, `js/settings.js`,
  `js/core.js` and `presence/worker.js`. `tests/game-splits.test.cjs`,
  `tests/art-splits.test.cjs`, `tests/boss-arena-splits.test.cjs`,
  `tests/sprite-fx-splits.test.cjs`, `tests/small-splits.test.cjs` and
  `tests/complexity.test.cjs` guard the splits, behaviour and complexity.
  **Worker spam protection:** valid `POST /leaderboard` runs are limited to 10
  per IP per 10-minute fixed window and player names have a 30-second cooldown
  keyed case-insensitively; over-limit replies are HTTP 429 (`rate_limited` /
  `name_cooldown`). Updating the same run id with the same cleaned name skips
  the name cooldown but still counts toward the IP window; origin, byte-cap
  and shape checks run before the limit tables, and stale limit rows are
  cleaned at most every 60 s. New D1 tables `leaderboard_ips` and
  `leaderboard_names` are in `presence/schema.sql` and are auto-created by the
  Worker. UI static checks were updated to the new helper structure while
  keeping their assertions. Docs were swept for the new limits and helper
  boundaries. Tests grow to 197 (core 76, leaderboard 4, leaderboard state 2,
  ready flash 3, perf 6, presence 18, UI 50, refactor 8, settings 8, art 4,
  boss/arena 3, game 7, small modules 3, sprite/fx 4, complexity 1);
  `js/core.js` coverage is 100 % lines, 95.93 % branches and 100 % functions.
- 2026-12-28: audit round 1 fixes. **Shared leaderboard:** a failed fetch now
  clears stale shared rows so the offline label never sits over old online
  runs; a successful run submit reloads the full shared list so other runs and
  the real count appear even after an offline boot. Local run cleaning uses
  the server's finite 0–1e9 score clamp. **Worker:** undeclared request bodies
  are streamed and cancelled as soon as they pass the byte cap (presence 256,
  leaderboard 4096), with multi-byte UTF-8 split safely across chunks; POST
  `/leaderboard` returns an aggregate `COUNT(*)` count instead of reading up to
  500 rows. **Quality:** the duplicate boss tint-extra table is shared between
  `fxFightPlan` and `fxPrewarmPlan`; the PvP silent-link check no longer copies
  the connection map every frame; `formatTime` handles bad or negative input;
  `fallbackCopy` removes its temporary textarea even when copy throws; the
  settings storage probe no longer relies on an exception when `window` is
  absent. Tests grow to 172 (core 75, leaderboard 4, leaderboard state 2,
  ready flash 3, perf 6, presence 16, UI 50, refactor 8, settings 8); core
  coverage stays 100 % lines, 95.00 % branches and 100 % functions.
- 2026-12-28: charge-ready sprite pulse and shared online leaderboard live.
  **Live baseline:** the current build was committed to GitHub Pages main and
  verified live (build `built`, live SHA-256 matched local for the changed
  files). **Ready pulse:** when the 4 s
  ready window opens, the player sprite gives one quick pulse in its class
  weapon colour (Halvar `#cfe4f7`, Astrið `#ffd76a`, Sigrún `#ff7a33`, Björn
  `#ff6a5a`; the existing charge colours) with a fast quadratic fade (default
  220 ms, once per charge, no ground circle or orb). It works on desktop,
  phone touch, every class and on the guest's own sprite in co-op; charge
  timing, damage, stamina, indicators, block ring and the final-2 s flash are
  unchanged. The ready pulse uses the fixed `charge.readyFlash` (1) and
  `charge.readyFlashMs` (220 ms) constants.
  New helpers `Core.chargeReadyFlashAlpha` / `Core.chargeReadyFlashStart` and
  sprite-only ready rendering in `js/sprites.js` and `js/art.js`.
  **Shared leaderboard:** every finished solo or host run is still saved
  locally and is now also posted to the presence Worker/D1
  (`POST /leaderboard`); the title-screen board fetches up to 500 shared runs
  (`GET /leaderboard`) and merges them with local runs by id, so all online
  players on any device see each other's runs. The status line shows
  `SHARED ONLINE · N RUNS` or the local-only fallback when offline. The client
  is `js/leaderboard.js`; the Worker and `schema.sql` are updated in
  `presence/` and deployed live. Tests grow to 168 (core 75, leaderboard 4,
  ready flash 3, perf 6, presence 14, UI 50, refactor 8, settings 8); core
  coverage is 100 % lines, 95.00 % branches and 100 % functions.
- 2026-12-28: charge glow rework, Sigrún double-bit axe and block ring.
  **Charge:** the giant charge orb is gone by default (fixed `charge.orbSize`
  constant 0) and the weapon-colour tint and bright
  edge are toned down; at full charge small weapon-colour particles drift up
  and fade off the player, and the 4 s ready window with its hard last-2 s
  flash is unchanged. **Sigrún:** the live `assets/sprites/sigrun.png` sheet
  and `assets/classes/sigrun.png` portrait now use the double-bit axe built by
  `tools/make_sigrun_axes.py` from the original sword source
  `assets/sprites/sigrun_sword_base.png`; every one of the 50 frames carries
  the axe (including the hit-flash silhouette), charge/dash/block reuse those
  poses, and `assets/icons/boons/axe/{whetstone,fury,thirst}.png` (built by
  `tools/make_axe_boon_icons.py`) give Sigrún's axe boons matching icons on
  upgrade cards and HUD boons. Class, stats and attacks are unchanged.
  **Blocking:** the shield sprite is removed; blocking keeps the same input and
  75% front damage reduction, and a clear weapon-colour ring with a bright
  front arc now sits at the player's feet on every arena floor. The 52 tuning
  defaults from this round are fixed constants in `js/settings.js` (`IB.Tune`)
  covering charge effects, marker colours/shadows, effect colours/sizes,
  projectile height/shadow/speed/size, camera/scene, and player/dash/attack/
  enemy/boss/projectile speeds plus spawn timing. Tests grow to 156 (73 core,
  6 perf, 12 presence, 49 UI, 8 refactor, 8 settings); the Cloudflare Worker,
  wire format and game balance are untouched.
- 2026-12-28: legacy gameplay refactor, guest snapshot object pooling and
  presence Worker hardening. Six documented exception functions —
  `bindEvents`, `onKeyDown`, `updatePlayer`, `updateBoss`, `updateEnemies`
  and `renderUpgradeScreen` — are split into single-purpose helpers under 10
  heuristic decisions each (now 1, 8, 5, 5, 2 and 5) and removed from the
  exception list in `docs/CODE-REVIEW.md`; 61 of 545 functions remain above
  10, with the reasons listed in Part D. Guest snapshots for pickups,
  telegraphs, rings, projectiles, bursts and texts now reuse pooled wrapper
  objects and trail points through double buffers plus free pools, clearing
  rings and line directions on reuse, with no per-item allocation at 20 Hz.
  `presence/worker.js` gets per-database schema/cleanup state, a 256-byte
  UTF-8 body cap (enforced by `TextEncoder` as well as `content-length`),
  `nosniff`, safer body/count handling and `__test` exports; its deployed copy
  was not redeployed because the new code can only be live-tested after a
  redeploy. Tests grow to 147 (73 core, 6 perf, 12 presence, 48 UI, 8
  refactor): new VM/behaviour tests cover charging, class attacks, boss
  phases, enemy waves, upgrade buying/refusals, snapshot pool steady counts,
  keyboard repeat/action guards, and worker validation.
- 2026-12-28: airborne projectile rendering. Every enemy/boss shot is drawn at
  a visual height above its floor point (`Core.projectileFlight(age, seed)`:
  `lift` 38–62 px, shadow scale 0.58–1) along the arena's floor camera axis,
  with a soft squashed floor shadow that moves with the shot and shrinks as
  the shot rises. Real shot sprites and facing are kept, sky-rain shots still
  point down along travel and get a growing falling shadow, and the vector
  fallback matches. Combat still uses the floor point `(p.x, p.y)`: hitboxes,
  damage, speed, timing and arena size are unchanged. `IB.BossFx` adds
  `drawProjectileShadow(c, x, y, radius, alpha)`; the trail and kill embers are
  lifted with the shot.
- 2026-12-28: three Sigrún axe-swap candidates for the owner to choose from,
  built by `tools/make_sigrun_axes.py` from the same CC0 Hero Knight 2 frames
  (LuizMelo): broad bearded axe, long-handled dane axe and double-bit axe in
  `assets/sprites/candidates/sigrun_axe_{bearded,dane,double}.png` (90×3250,
  same 50-frame grid). Side-by-side scene and battle-pose comparison:
  `shots/sigrun-axe-candidates.png`. The dane axe is recommended for its clear
  long haft and classic Viking silhouette. The live
  `assets/sprites/sigrun.png` (sha256 unchanged), class, stats and attacks are
  untouched until the owner picks one.
- 2026-12-28: main-menu **END CURRENT RUN** option while a saved run is in
  progress. It states that it clears saved progress so you can pick a new
  Viking, asks for confirmation in a plain dialog (`END CURRENT RUN?`), then
  clears the saved cycle, bosses, boons and active-run flag. The leaderboard,
  best score, name, difficulty and boon history stay untouched; the ended
  run's score is not recorded. More menu room: the button and its plain helper
  text sit in the CYCLE row only while a run exists.
- 2026-12-28: saved solo runs lock their Viking. The save gains `runActive`
  (set when a real solo run starts and cleared on death, Saga Complete, quit
  or END CURRENT RUN). While it is set, the title class cards are disabled
  with a `VIKING LOCKED FOR THIS RUN` label and the chosen card reads
  `LOCKED IN`; `Core.canChangeClass(state, runInProgress)` blocks changes,
  `pickLobbyClass` and `confirmJoinPick` do not overwrite the locked solo
  class from a duel lobby, unstarted co-op lobby or join picker. Opening or
  joining a co-op lobby no longer resets the solo saga before the raid starts,
  so leaving it keeps the saved run and its locked Viking; the picked raid
  class saves when the raid begins and the solo run ends. Old saves migrate by inferring
  an active run from boss progress or a later cycle (never from a completed
  cycle at `highestBoss === bossCount`).
- 2026-12-28: charge sprites now brighten clearly as the charge builds: a
  stronger additive tint, an 8-way colour rim, and a wide radial glow in the
  weapon colour grow with `chargeStateFor(p, t).k`. The ready state pulses the
  same glow; the last 2 s of the 4 s ready window flash hard at 5 Hz between
  white-hot (`colA 1`, `hotA .9`, full glow) and dim (`colA .14`, `hotA .02`).
  The vector fallback matches. Charge timing, ready cue, expiry and co-op
  snapshot fields are unchanged; no pose or stance change.
- 2026-12-28: main-menu online player count (`3 playing now`) from real open
  connections. `js/presence.js` keeps a session heartbeat every 5 s while the
  menu is visible (15 s during a run or in a hidden tab) with the tiny
  Cloudflare Worker + D1 service in `presence/` (20 s expiry; leave on page
  hide; allowed game origins only for POSTs). Unchanged counts do not rewrite
  the live region. The count updates live while the menu is open, refreshes on
  page load, run start and menu return, shows `0 playing now` for a real zero,
  and shows `player count unavailable` when the connection drops without
  blocking play. Digits use the pixel font with tabular numerals.
- 2026-12-28: charge shown as a colour/brightness tint on the normal-stance
  player sprite in the weapon's colours (no crouch, glow pose or halo). A full
  charge is ready for 4 s (`Core.CHARGE_READY_WINDOW`) and the last 2 s
  (`Core.CHARGE_WARN_TIME`) flash a warning. On expiry the sprite returns to
  normal, CHARGE FADED shows, and the held input is ignored until release; a
  new light tap then gives a normal light hit. `Core.chargeReadyStep` is the
  pure timer, `IB.Draw.chargeStateFor` the state helper and
  `chargeTintFrame` the cached per-pixel tint. Co-op snapshots carry `crt` and
  `cex`.
- 2026-12-28: real CC0 enemy shot sprites from DevWizard's *Pixelart Spells*
  (`spell_orb`, `spell_fireball`, `spell_icelance`, `spell_firebomb`,
  `spell_darkorb`, `spell_waterorb`, `spell_arcanebolt`, `spell_rocksling`,
  `spell_lightbolt`, `spell_plantmissile`), mapped per ranged foe set with the
  same colour language, radius (9), speed, damage and hit area. Built by
  `tools/build_fx.py`; credited in `CREDITS.md` and licence records.
- 2026-12-28: sky rain projectiles face head-first down along their travel in
  every boss rain attack (`FALL_ART`: fireball, firebomb, water comet/spear,
  lightning, dark bolt), while each ground marker and hit circle is unchanged.
- 2026-12-28: dashing keeps an attack already in progress (it finishes during
  the dash) and no new attack or charge can start while the dash is active.
- 2026-12-28: every title, pause, end and ledger button carries an inline SVG
  icon; dynamic labels (`setBtnText`) keep it. Skarn's spawn now draws real
  CC0 skeleton and bone sprites from r0ar's *Skeleton Sprite* with the old
  vector shapes kept as a fallback.
- 2026-12-28: Saga Complete and the victory ledger fit the screen and scroll
  inside their card on desktop and phone with action buttons pinned and
  visible. Both offer QUIT TO MAIN MENU (the ledger's back button and a new
  visible Quit button on Saga Complete); online end screens also show LEAVE
  THE RAID / CLOSE THE LONGHOUSE with an icon. The old `#end` overflow and
  clipped ledger rows are replaced by `.end-scroll` + `.end-actions` and
  `.board-scroll` + `.lb-actions`.
- 2026-12-28: ten-boss saga and the fifth arena, **The Storm-Howe**. Two new
  bosses follow The Ironblood in arena 4: **Hrímgrim the Storm-Smith** (boss 9,
  storm-gold markers with ward bolts, lightning smite, gale cone, spark fan,
  storm line, anvil rings and the rage-only Thunderdome) and **Níðhöggr the
  Barrow-God** (boss 10, final lord; barrow-moss markers with roots, root
  bursts, gnaw cone, dark-bolt rings, sink ring, barrow line and the rage-only
  World-Root rows). Each has its own spawn animation, attack-effect strips,
  idle/move/attack/hit/death pixel sprites and a themed stage: The Galebound
  (Storm Skull melee, Gale Seer ranged) and Barrow Swarm (Grave Rat melee,
  Howe Archer ranged), with the same spawn-in, hard-wave and pickup rules. The
  Storm-Howe's ward stones strike lightning on a timer with the storm-gold
  Hrímgrim marker style as its arena hazard.
  Boss counts, cycle finish/New Cycle trigger, title, HUD, co-op victory copy,
  end/leaderboard records, README table, arena/spawn lists and tests all use
  10. Old 8-boss saves load unchanged and keep their progress; the new bosses
  come after index 8.
- 2026-12-28: charged attacks now begin after a 0.18 s hold delay
  (`Core.CHARGE_HOLD_DELAY`, `Core.chargeHoldStep`). A shorter tap is a
  normal light attack with no charge and no stamina drain; all classes use
  the same delay with their own charge times. The on-model charge ring is
  removed; the player model now shows charging (crouched pose, weapon/body
  glow) and full-charge ready (taller pulsing pose, halo) in the class's
  weapon colours, and returns to normal immediately on release or cancel.
  A co-op guest's predicted charge state also clears at once on release
  while the host snapshot settles the hit.
- 2026-12-28: stamina bar directly under the health bar (`#stamFill`), same
  width and style, smooth drain/refill, red below 25%, usable in solo, co-op
  and PvP. The old stamina circle on the player model is removed.
- 2026-12-28: every enemy and boss attack and ground marker now follows the
  arena floor plane. New pure helpers `Core.inFloorLine` and
  `Core.inFloorCone` match the squashed floor markers; projectiles, breaths,
  cones, lines, circles, waves and falling attacks start at feet positions,
  use floor-axis aim and land where their floor marker shows. Looks, colours,
  timings, sizes and phases are unchanged; the host still decides hits.
- 2026-12-28: the pause menu no longer has a name field (`#pauseName` and its
  error line removed). Names can still be set on the title screen and in the
  co-op lobby; pause keeps return to battle, volume/toggles and quit.

- 2026-12-28: extra HARD WAVE before every boss. `Core.STAGE_WAVES = 2` and
  `Core.stageWaveSpec(cycle, partySize, wave)` keep wave 1 unchanged and make
  wave 2 tougher (one more foe up to 6, 24% health, 12% damage, 8% speed,
  faster attacks and gaps). The HUD wave marker (`#waveMarker`) shows
  `WAVE 1 OF 2 · HARD WAVE NEXT` then `WAVE 2 OF 2 · HARD WAVE`, the banner
  announces HARD WAVE, pickups carry across waves and boons stay once per
  boss. Co-op syncs the wave through `sg.wv`.
- 2026-12-28: unseen boons get double chance. `Core.BOON_UNSEEN_MULT = 2`,
  `Core.boonSet()`, `Core.cleanBoonList()` and the optional `seen` argument to
  `Core.rollUpgradesFor(classId, n, rng, seen)` weight unseen cards ×2 while
  keeping base weights, class pools, the common-card rule, stacking and
  uniqueness. Each save stores offered/picked history in `boonsSeen` and
  `boonsPicked`; old saves default to empty lists. The history survives
  reloads and is kept per player in co-op (`bs`/`bp` on join and full
  snapshots).
- 2026-12-28: arena floor-plane combat for players. `Core.aimScreenDir()`,
  `Core.screenToFloorAngle()`, `Core.floorToScreenAngle()`,
  `Core.floorMeleeHits()` and `Core.floorBlockFaces()` align all four classes'
  swing arcs, charge/dash direction, block facing and shield arc, weapon pose,
  attack effect and hit detection to the squashed arena floor. Mouse, auto-aim
  and touch use the same floor angle. Boss attacks, enemy movement and their
  markers are unchanged.
- 2026-12-28: online PvP 1v1 duel mode. `PVP 1V1` on the title screen uses the
  co-op room flow (host creates a room, rival joins by code or invite link and
  picks a class/name; third joiners are refused; `welcome` carries `pv: 1`).
  Two fighters use normal class attacks, charge, block and dash on the floor
  plane with no boons or hazards. The HUD shows both names and health bars
  (local bar, rival centre bar, both party rows and name tags). The host runs
  the round; first to 0 HP ends it with VICTORY/DEFEAT, a REMATCH button and
  RETURN TO MAIN MENU. Either fighter can request a rematch. Drops show
  OPPONENT LEFT or THE HOST LEFT and a safe return to the menu; host pause
  syncs, guest pause only offers LEAVE THE DUEL. Duels never write leaderboard
  runs, best scores or reset the solo saga. Tests cover the room flow, match
  rules, HUD, rematch and disconnect wiring (92 tests total).
- Music and effects volume sliders, shown below the SOUND button on the title
  screen and the pause screen. The SOUND button stays the mute. Each level is
  0–100 % and applies at once, also while dragging; the music track moves
  while the player drags. On phones each slider is a 44 px tall strip with a
  large thumb and the page does not scroll.
- `IB.Audio.setVolumes(music, sfx)`, `IB.Audio.getVolumes()` and the
  `IB.Audio.onVolumeChange` callback; `IB.Audio.state()` now reports
  `musicVol`, `sfxVol` and `musicDuck`, and `musicGain` / `sfxGain` report the
  two volume buses.
- `IB.Core.parseVolume(v)` and `IB.Core.VOLUME_DEFAULT` (100); `parseSave()`
  reads and clamps `musicVol` and `sfxVol`.
- Tests for volume parsing and save defaults (34 tests total).
- Co-op username field in the raid lobby (`#lobbyName`) for host and guest.
  Names go through the existing `IBNameFilter`; a refused name shows
  "That name is not allowed. Please pick another." and keeps the typed text.
  The last good name is saved in `ironblood.save.v2` and the field starts
  empty → default class name. Names show above the character in co-op.
- `IB.Core.resolvePlayerName(raw, fallback, isAllowed)`,
  `IB.Core.cleanParty(list, classIds, maxPlayers)`,
  `IB.Core.partyFromRun(playerList, board)` and `IB.Core.freshSaga()`;
  5 new tests (39 tests total).
- Leaderboard co-op entries: a game played as a party is shown as WARBAND
  with a `PARTY OF N` badge, the class list, and each member's name, class
  and own damage under `ONE PARTY · EACH VIKING'S DAMAGE`. Run records in
  `ironblood.runs.v1` gain an optional `party` array; old solo records show
  the same as before.
- `IB.BOSS_PAL` colour families: Syldr violet (`#b45cff`) and Fáfnir deep
  red (`#d62828`), shared by boss art, attacks, ground markers and effects.
- `IB.Core.inputSignature(msg)` and
  `IB.Core.needsFullSnapshot(sig, lastSig, now, lastFullAt, refreshMs)`: pure,
  tested wire rules for guest input change detection and the host full-snapshot
  refresh choice.
- Quality-pass tests: co-op helper boundary and malformed-input cases,
  over-cap party records, rejected saved names, static wiring checks and static
  security checks (inline handlers, external scripts, unsafe sinks, webhook
  URLs). The suite is now 63 tests (`tests/core.test.cjs`, `tests/perf.test.cjs`,
  `tests/ui.test.cjs`); `js/core.js` is at 100 % lines, 94.01 % branches and
  100 % functions.

### Changed

- 2026-12-29: round-14 UX and validation fixes. Multiplayer join errors now show in visible `#modeStatus` (role `status`) and focus `#modeJoinCode`; opening Multiplayer focuses the first mode card and closing it or pressing Escape returns focus to `#multiplayerBtn`; Escape also closes the mode screen; PvP host-offline/disconnect/abandon text says DUEL for 1v1 and MATCH for 2v2/ffa; settings reject unknown toggle values instead of coercing them; presence heartbeats carry a session generation so a stale reply cannot disturb a stop/start cycle; run ids accept 48 characters in both client and Worker.
- 2026-12-28: pre-boss wave popups and progress bars removed. `syncHudCentre`
  hides the centre HUD (stage name, wave marker, stage bar, trial line) for
  the whole stage; the pre-boss waves no longer queue a HARD WAVE banner or
  stage intro popup. Boss popup/intro banner and boss health bar/trial line
  stay. Co-op still syncs `sg.wv` for foe stats; no wire field changed.
- 2026-12-28: full quality pass (Part C in `docs/CODE-REVIEW.md`): bounded
  charge tint/rim caches (evicting correctly at 400 entries, with a
  behavioural test) and precomputed boss attack variants in `js/sprites.js`;
  shared `Core.projectileShadowSpec` geometry, a pre-rendered projectile
  shadow stamp and cached projectile glow gradient in `js/fxart.js`; no
  per-frame enemy animation object or health-bar gradient allocation in
  `js/enemyart.js`; pooled audio buffers cleared after decode and audio nodes
  disconnected on `ended`; dead HUD cache fields, dead `xOff`/`yOff` boss sway
  and unused `fxart.glow()` removed; `browser-perf.js` guards invalid/empty
  samples; `build_sprites.py` writes its manifest under `OUT`; Sigrún
  candidate hit-flash frame 38 rebuilt as an axe silhouette (the other 49
  frames unchanged); `tests/` expanded to 136 tests (core 100 % lines,
  94.80 % branches, 100 % functions).
- 2026-12-28: boss sigil/PAL additions: `IB.BOSS_PAL.hrimgrim` (storm gold)
  and `IB.BOSS_PAL.nidhogg` (barrow moss), new marker fills `galeward` and
  `barrow`, new rim ticks `bolt` and `root`, new FX strips
  `assets/fx/lightning.png` (11 frames) and `assets/fx/darkbolt.png`
  (12 frames), and 5-tint arena/FX prewarm plans (`fxPrewarmPlan` 97 keys,
  rounds 9 and 10 are 13 keys each). Arena art gains `buildStorm`,
  `stormLive`, `stormStoneFx`, `weatherStorm` and `weatherStormGrade`.
- Round 3 repeat pass (memory): the boot FX prewarm no longer builds all 80
  tinted strips. `IB.Core.fxFightPlan(styleColors, pal, info)` warms only the
  current round's boss, stage-foe and arena-hazard tints (13 keys at boot,
  9–19 keys per round). At the upgrade screen the next round's plan is warmed
  one tint per task, and the previous round's strips have their canvas
  backing store released (`width = height = 0`) before eviction. Co-op hosts
  warm at the same points and guests sync the plan from snapshots. Canvas
  memory fell from 106.5 MiB (85 canvases) at boot to 45.9 MiB (22 canvases);
  peak across a full 8-boss cycle is 50.2 MiB (28 canvases) and 50.3 MiB
  during long desktop, phone and two-context co-op Ironblood fights. JS heap
  stayed at about 2.2–4.7 MB (CDP used) and 7.5–10.4 MB
  (`performance.memory`); no growth or off-plan tint builds were seen. First-use
  FX draw calls measured 0.2–0.8 ms (max 0.9 ms, no calls over 2 ms); a clean
  desktop Ironblood bot fight ran at 59.7 fps with 2 frames over 25 ms and 0
  over 50 ms. Arena backdrops, overlays, timings, colours and visuals are
  unchanged.
- Round 2 repeat pass (performance): all 76 tinted FX strips (boss and foe
  ground markers, projectiles, impact bursts, auras and hazards) are warmed
  during loading by a boot queue (`IB.Core.fxPrewarmPlan()` →
  `IB.BossFx.prewarm()`), one tint per task, and reused from `BossFx`. The
  arena backdrops were already built at boot by `Art.build()`; fixed 16-marker
  Ironblood first-frame cost fell from 37.7 ms to 5.3–7.5 ms (portal tint
  20.3 → 0.1 ms, `drawTelegraph` 32 → 2.2 ms), and mid-fight tint build
  spikes (4.5–6.3 ms) are gone. Static arena weather grades and the grunge
  layer are now baked into one overlay per arena at boot (`Art.build()` →
  `buildGrungeOverlays()`) and drawn as one image per frame; the arena weather
  pass fell from 1.37 → 0.22 ms (arena 1), 1.96 → 0.83 ms (arena 2) and
  1.59 → 0.19 ms (arena 3) on a software-raster flush, with a mean pixel
  difference of 0.44–0.61/255 from 8-bit layer rounding and no change to
  particles, colours or arena art.
- Round 1 repeat pass (bug, co-op and performance): ground markers now draw
  from cached `Path2D` layers keyed by style, shape, radius or length/width,
  with the plain-context path kept as a fallback. `drawTelegraph` calls fell
  from 0.15 to 0.06 ms on desktop and 0.14 to 0.07 ms on phone; render fell
  from 1.32 to 0.97 ms (desktop), 1.27 to 0.99 ms (phone), 1.53 to 1.22 ms
  (co-op host) and 1.38 to 1.08 ms (co-op guest) in the Ironblood boss fight.
  Frame gaps over 25 ms fell from 50 to 25 (desktop), 45 to 26 (phone),
  79 to 50 (co-op host) and 74 to 45 (co-op guest). Marker shapes, colours,
  positions and animation are unchanged; only subpixel antialiasing of
  rotated rivets differs.
- The saga save (`ironblood.save.v2`) now stores `musicVol` and `sfxVol`.
  Old saves without these fields load with both at 100 %; no migration step
  is needed. The music track, sound effects, track gains and compressor are
  unchanged, and at 100 % the mix is identical to the previous release.
- Syldr's attacks, effects and ground markers use a new violet palette
  instead of the old red tint; Fáfnir's use a deep-red palette, including
  his cast-frame flame. Shapes and timings are unchanged, and the host sends
  the attack colour in the snapshot so every co-op screen matches.
- Charged attack ring is smaller (radius 40, was 50) with a smaller inner
  stamina ring; still clear of the HUD at 1280×720 and 844×390.
- Leaderboard column headers now sit exactly over their columns on desktop
  and phone: shared column widths, ellipsis on header text, hidden scrollbar
  on the row list and a wider DIFFICULTY column.
- Co-op traffic: guest input is change-detected, capped at 20 Hz with a
  5 Hz heartbeat, and urgent taps/dashes send at once. Host snapshots omit
  empty effect lists, include boons/picks only on full snapshots, and send
  a full snapshot only when state, players, boons or picks change (or once a
  second), at most 20 Hz.
- Hot loops reuse their objects and buffers (input, projectile trail, weather
  options, melee hit pass) to avoid per-frame allocations.
- 2026-12-27 quality pass on the new co-op feature set: split `applySnapshot`,
  `onHostData`, `guestSendInput`, `setSavedName`, `pickLobbyClass` and
  `renderRunBoard` into small helpers with `SNAPSHOT_SCREENS` / `HOST_HANDLERS`
  lookup tables; guest snapshots reuse player, enemy and boss objects and fixed
  buffers; `snapProjectile` builds its trail in a loop; `fafnirFlameFrame`
  recolours in one pixel pass; `audio.js` caches the volume panel, menu and
  pause elements; every send goes through `safeSend` / `sendGuest`;
  `IB.BOSS_PAL` is exported once; `fxart.js` names its `STRONG_TINT` table;
  `game.js` `initVolumeControls` is renamed `bindVolumeSave`. No look,
  gameplay, balance, wire-format or save-format change.

### Fixed

- 2026-12-29: audit round 5. The Worker now checks every leaderboard run against the real game balance: a score cap built from boss and wave health, kill bonuses, difficulty and the boon power bound (1% rounding margin) rejects scores above the cap with HTTP 422 `score_too_high`; runs whose balance cap reaches the game's 1e9 score clamp can no longer be checked and are refused with `cycle_too_high` (cycle 50 solo normal with 10 bosses, 39 solo hard, 164 four-player hard, so old cycle-999 1e9 rows are hidden); scores below the minimum kill bonuses (`score_mismatch`), timestamps before 2026-12-01 UTC or more than 5 minutes ahead (`time_mismatch`) and co-op party damage outside the stage health range (`party_damage_mismatch`) get HTTP 422, and stored rows that fail any check are hidden on GET. Each Discord account shows at most 10 runs on the board (best + newest nine; extras stay stored but hidden). Mobile touch controls stay visible and usable after every wave boon pick and when the boss arrives (`setTouchVisible(true)` in `beginStageWave` and `beginBossFight`); the pixel menu home now stops above the SOUND/BLOOD toggle band and scrolls inside its own box so BLOOD never overlaps the room key field. Added `tests/round5-audit.test.cjs` (3 tests), Worker plausibility and per-account tests in `tests/presence.test.cjs`, and updated `tests/wave-three.test.cjs`; 391 tests pass and the complexity guard passes. Playwright checks at 1280x720, 2560x1440 and 844x390 touch: menu fresh/signed-in/progress/error states show no toggle overlap at any size, and all four classes keep touch controls visible and usable (STRIKE, DASH, BLOCK and joystick drag) after each wave boon pick, in boss phase 1 and 2, after pause/resume and in a practice boss replay, with zero console errors and failed requests. Screenshots: `screenshots/audit5/menu-fixed-*.png` and `screenshots/audit5/touch-844x390-*.png`.

- 2026-12-29: audit round 4. Practice replays no longer write the saga save: `saveBoonHistory` returns `false` immediately while `game.practice != null`, so replay offers and picks stay in memory and never change `save.boonsSeen`/`save.boonsPicked` or call `writeSave()` (all ten replays now make 0 writes and leave raw save and runs storage unchanged, while still never posting to the leaderboard). Hostile snapshot damage-board rows and end copy now strip the same bidi/zero-width format controls as names: `sanitizeBoardRow` uses `Core.cleanPlayerName(name, 80)` and `endCopyText` removes U+200B–200F, U+202A–202E, U+2060–206F and U+FEFF. A very long session no longer grows the carried boon list without limit: Core exports `SAVE_UPGRADES_MAX` (500) and `pushSavedUpgrade` caps `save.upgrades` in `saveSoloKeptPick`/`saveSoloWavePick` at the same 500 entries `parseSave` keeps on reload (a 90-minute soak plateaued at 500 entries / 4651 bytes from cycle 14). All ten bosses were played solo in order through phase 2 (50% cap, immune hit, rage overlay, every rage attack, projectiles/telegraphs/ground hits, arena edge, boon reward), all ten replays were checked, and multiplayer ran end to end (host + guest full stage, leave/reconnect, guest drop mid-boss, bad/full room codes, host tab close) with no app bugs found; real browser-to-browser WebRTC data channels are blocked in the sandbox, so the multiplayer probe used an in-process relay with the real game handlers. A 90-minute game-time soak passed with bounded arrays, 3.2 → 6.97 MB post-GC heap, 17–31 ms average rAF frames, zero console errors and a save that plateaued at 4651 bytes. Added `tests/round4-audit.test.cjs` (8 tests: practice save guard, 500 cap, spawn gap for every wave/cycle/party plus fallback, hostile snapshot sanitising, shared two-tab run lock, 8 s Discord redeem timeout abort, name cleaning paths, modal Tab trap priority). Full suite: 386 tests pass, complexity guard passes. Local 1280×720, 2560×1440 and 844×390 touch checks passed with zero failures, console errors, page errors, failed requests or HTTP errors. No look or balance change.

- 2026-12-29: audit round 3. A saved solo run now has one owning tab: `withSoloRunLock` holds the Web Lock `ironblood-solo-run` with `ifAvailable: true`, a second tab gets `A run is already active in another tab. Close that tab to continue here.` in `#menuStatus` instead of overwriting the first tab's save, and practice runs, host lobby starts and browsers without Web Locks still start normally; `endGame`, `goToMenu`, reload and tab close release the lock. Discord sign-in no longer hangs on a slow Worker: code redemption aborts its fetch after `REDEEM_TIMEOUT_MS` (8000 ms, `redeemTimeoutMs` option) and settles `{ ok: false, error: 'failed' }` while clearing pending sign-in and the message listener. At 844×390 every menu, how-to, pause, leaderboard, upgrade and end-screen text is now at least 12 px (HUD labels and boons at least 11 px), the setup panel no longer shrinks and clips BEGIN/CONTINUE, practice chips scroll horizontally in one row, mode group headings clear the cards below, and the pause, sound and blood controls are 40×40 px with no overlap (play row left of pause, pause row inside the card bottom, upgrade row in the right margin, end/leaderboard row above the card; menu still 40 px). Tab and Shift+Tab stay inside the `controlsIntro`, `quitConfirm` and `endRunConfirm` aria-modal dialogs and return focus inside when it is outside. Bidi and zero-width format characters (U+200B–200F, U+202A–202E, U+2060–206F, U+FEFF) are stripped from player names, Worker run/party/Discord names and client Discord usernames. Added `tests/round3-deep-audit.test.cjs` (7 tests) covering the short-screen CSS, Web Lock helpers, modal Tab trap, redeem timeout abort and format-character stripping. **Checks:** 378 tests pass, the complexity guard passes; coverage `js/core.js` 100/98.33/100, `js/discord.js` 92.63/74.51/76.92, `js/leaderboard.js` 99.12/80.18/95.65, `js/presence.js` 87.87/80.62/83.02, all files 97.30/91.19/91.78 (lines/branches/functions). Browser probes passed with zero page or console errors: two-tab lock (blocked tab stays in menu, practice still runs, closing owner releases the lock for the other tab), modal Tab traps and outside-focus return, real touch joystick/axe/block/dash/multi-touch/cancel/blur/pause with 40 px pause target, offline load/play/pause and slow Worker boot/start/board timeout, guest with no sign-in posts nothing, refused/repeated/long/odd-character posts and end/leaderboard sign-in prompts at 844×390.

- 2026-12-29: audit round 2. Malformed guest snapshots can no longer crash a guest: a bad player spawn slot (`sl`) now clamps to a real spawn point through `safeSpawnSlot` in both `createPlayer` and `applySnapPlayerIdentity` (the snapshot fuzzer found 50 uncaught TypeErrors in 600 bad snapshots before the fix, 0 after). Every snapshot entity list now sanitises untrusted numbers, strings and colours: `finiteOr` keeps coordinates, health, timers, radii and seeds finite; `snapColor` falls back to a safe hex colour even when `Core` is not loaded; boss phase is clamped to 1–2, state is a string, cast duration is at least 0.05 s and `chargeDir` is only read from a real array; out-of-arena projectiles are dropped, trails are bounded and no NaN reaches rendering. Host and guest message dispatchers (`handleGuestData`, `dispatchHostMessage`) catch handler errors so one bad packet never breaks the frame, and `applyDiscordSignIn` now refuses the sign-in quietly, keeping the typed name and no session token, when `localStorage` cannot save the Discord token. Added `tests/round2-audit.test.cjs` (4 tests), including one integration test that uses the real `js/core.js` and `js/game.js` to play from the menu through three waves, boon picks and the Skarn boss to the reward screen and next stage, plus malformed-snapshot and missing-asset fallback regressions; `tests/discord.test.cjs` adds the storage-failure case. **Checks:** 371 tests pass, the complexity guard passes; coverage stays 97.26% lines / 91.54% branches / 91.89% functions across the covered `js/` files (lowest file line coverage 87.87% in `js/presence.js`). Frame time in the 6-enemy wave was 18.12 ms average (95th percentile 33.3 ms) and in Skarn phase 2 was 18.11 ms average (95th percentile 33.3 ms); after 100 stage-spawn cycles heap held at 7.27–7.31 MB with bounded entity arrays. Deployed size is 213 served files / 9.98 MiB (10.46 MB decimal; assets 7.28 MB, scripts 1.30 MB, docs 376 KB, tests 919 KB, no screenshots). Blocking sprites, enemies, FX and all audio left the game playing with zero page errors (13 audio load errors handled, 0 decode errors).
- 2026-12-29: audit round 1 code health. Wave replacement spawns now keep the full 24 px gap from every live enemy: `Core.placeStageSpawns` accepts a separate `blockers` list checked with both body radii plus `gap`, while static `obstacles` keep only the no-overlap check; `planStageSpawns` passes live blockers through that option (same placement, no balance change). `IB.Presence` now aborts an in-flight heartbeat fetch and clears its timeout when `stop()` runs, keeping the best-effort keepalive leave request separate so a later `start()` is not cleared by the old beat's cleanup. Removed the unused `normalizeStageWave` duplicate in `js/game.js` (all callers use `Core.stageWaveIndex`). Added `tests/audit-r1.test.cjs` (5 tests); 367 tests pass, the complexity guard passes and `Core` coverage is 96.70% lines / 98.60% branches / 91.67% functions.
- 2026-12-29: PvP room edge cases. Replacing a stale connection removes the old map entry and routes by mode, so a reconnect cannot be treated as a raid removal; a guest leaving after a completed round keeps the finished result, and REMATCH is hidden/disabled with a main-menu hint when the room is below its start count; an abandoned active leave sends an abandoned snapshot to remaining guests; guests leaving after a result refresh host rematch availability.
- 2026-12-28: Skarn the Bonecrusher's death plays where he was killed. The
  death frames in `assets/sprites/skarn.png` were sitting low in the 74×160
  source cells; `tools/build_sprites.py` now shifts them by source pixels
  `(-4, -93)` into the 60×162 sheet cells and records `nudges.death` in
  Skarn's spec. `IB.Art.drawBoss` no longer adds a dying `xOff`/`yOff` hop, so
  all ten bosses stay exactly where they die for the whole death animation
  (verified by canvas pixel checks for every boss and a PNG feet-anchor test
  for Skarn's shipped sheet).
- 2026-12-28: guest wire data is sanitised before use: `sanitizeRoster`,
  `sanitizeBoard`, `sanitizeEndInfo` and snapshot `st` validation in
  `js/game.js`, and every roster/party/upgrade/ledger colour passes through
  `Core.safeColor` (hex colours only) before it reaches an inline style sink.
  Malformed counts/cycles become finite integers; malformed effect/telegraph
  arrays are skipped safely.
- 2026-12-28: connection, timer and accessibility fixes: host closes the
  socket after a `bye`; guest destroys the PeerJS handle when the host leaves
  a duel or goes silent; guest combat timers freeze while the host has the
  game paused; pinch zoom is no longer blocked; HUD/touch controls are
  explicit `type="button"`; hidden HUD pause button leaves the tab order;
  SOUND and BLOOD toggles keep stable accessible names with `aria-pressed`.
- 2026-12-28: `Core.formatScore` never prints `NaN`, `Core.cleanPlayerName`
  handles negative/NaN caps, `partyFromRun` tolerates malformed boards,
  `parseSave` ignores bad `bossCount`, and boon-scale helpers accept malformed
  inputs.
- The cold first-use strip builds missed by the round 2 full plan are now
  covered by the per-round plan: the dash-end burst colours for Vargr
  (`#c8d8e8`), Eirvíg (`#c88a7a`) and the Ironblood (`#b08a7a`), plus Mordred's
  geyser ground-marker preview (`#a8c060`). The diagnostic
  `IB.Core.fxPrewarmPlan()` now has 80 complete keys.
- Co-op host handlers now accept only string names: a malformed guest name
  (object, number or array) uses the class fallback on join, is ignored on
  name updates, and cannot overwrite the name during a lobby class change.
  Before, such a message renamed the player to "[object Object]" truncated to
  14 characters.
- Co-op guests now keep held keys, charge, block and their local pause panel
  while play snapshots arrive: `applySnapshotPlaying` takes the snapshot and
  the previous state, so a 20 Hz snapshot no longer resets input every tick.
- Host handlers and style/screen lookups now use own-property checks, so
  malformed messages such as `{t:'hasOwnProperty'}` or a class named
  `__proto__` are ignored without errors. A room now rejects a fifth Viking
  with "That warband is full (4 Vikings max)." and returns to the menu.
- Co-op victory screens say the host's next raid starts fresh at Cycle 1
  with boons cleared and names/classes kept (`NEW RAID`, `CYCLE 1 · NO BOONS
  CARRIED · NAMES AND CLASSES STAY`), instead of promising a harder Cycle 2
  with carried boons. The phrase now comes from `IB.Core.coopVictoryCopy`.
- A finished victory run that does not reach the top 50 leaderboard now
  shows "THIS RUN DID NOT REACH THE TOP 50" (or the save-failure note),
  not "YOUR RUN IS MARKED BELOW". `IB.Core.leaderboardRunNote` decides it.
- The party HUD now refreshes when a co-op name, health, death state or other
  partner field changes; `IB.Core.partyKey` builds the cache key.
- Added tests for all fixes above and the round 2 changes (76 tests total);
  `js/core.js` is at 100 % lines, 93.68 % branches and 100 % functions.
- Added round 3 tests for the per-round plan (all 8 boss/arena/stage plans,
  exclusions, sparse and invalid inputs) and for prewarm eviction/release,
  on-demand fallback and off-plan tracking (78 tests total); `js/core.js` is
  at 100 % lines, 94.19 % branches and 100 % functions.
- A player can no longer change class from the pause screen. The pause class
  picker and its `setRunClass` path are removed on desktop and phone, solo
  and co-op; the co-op host also ignores guest class messages outside the
  lobby. The class stays the same after unpausing and after a reload. Class
  picks still work on the title screen before a run and in the co-op lobby.
- The MUSIC and EFFECTS sliders show only while SOUND is on. When SOUND is off
  the volume panel is hidden on the title and pause screens and the layout
  closes with no gap; the saved `musicVol` / `sfxVol` levels are kept and
  come back when SOUND is turned on again. `IB.Core.volumePanelKey()` and
  `IB.Core.canChangeClass()` hold the rules (5 new tests, 44 total).
- Co-op whole-party loss now clears every player's boons, health, stamina,
  score, kills and leftover boon picks for all players on every screen. The
  same fresh state applies when the host starts a new run or new cycle,
  quits the run, or a guest leaves and rejoins. A solo run keeps its boons
  only when it resumes a saga still in progress.
- `cleanParty` with a cap of 0, a negative number or `NaN` now returns `[]`
  instead of one member, and non-finite damage becomes 0; `partyFromRun`
  tolerates a malformed damage board and non-object player entries.
- A guest snapshot with missing or malformed `ps`, `dd`, `tr`, `fo`, `pk`,
  `tg`, `rg`, `pj`, `bs` or `tx` no longer throws; missing lists count as
  empty and bad vectors fall back to zero.
- Delayed host connection closes (full room 160 ms, refused name 220 ms) are
  tracked in `net.closeTimers` and cleared on teardown, so a closed room cannot
  close a reused connection later.

### Security

- 2026-12-29: Worker and schema hardening deployed to production. Discord `/auth/discord/start` and `/auth/discord/session` accept only `https://campbellohlsen.github.io` and localhost origins; login codes are bound to their issuing origin via additive `discord_login_codes.origin` migration; run ids are owned by their first Discord author (403 `run_owned`, guarded upsert); name cooldown is reserved atomically with a guarded `INSERT ... ON CONFLICT(name) DO UPDATE ... WHERE` + `meta.changes`; `presence/worker.js` is 40,556 bytes SHA-256 `43cbc61e5561d6d54ff5f99301581d119ae6ffea921ce41898f93ede7c375264` and `presence/schema.sql` is 1,482 bytes SHA-256 `11719bb89f5c32219630a4b728a7019c440fd486eea8340ccc2e124a2cb4e06f`, redeployed and published on 2026-12-29.
- 2026-12-28: OWASP-style hardening: guest-controlled strings/colours are
  validated at the rendering sink (no raw `style` injection), Discord webhook
  posts send a `payload_json` payload with `allowed_mentions: {"parse":[]}` so
  game text cannot ping roles or users, and the vendored PeerJS MIT licence text now ships at
  `js/vendor/peerjs.LICENSE.txt` with a `CREDITS.md` entry.

### Breaking changes

- None for players. Airborne projectiles, removed pre-boss wave HUD and the
  Skarn death anchor are visual/UI fixes with no save, wire or API breaking
  change; the Sigrún candidates are preview files only. Save keys (`ironblood.save.v2`, `ironblood.runs.v1`,
  `ironblood.best`), controls, pause / volume rules and existing balance are
  unchanged. The save gains additive `boonsSeen` / `boonsPicked` lists (old
  saves load them as `[]`), and the co-op/PvP wire adds `sg.wv`, `welcome.pv`,
  the `rematch` guest message and the `busy` refusal; no existing field was
  renamed or removed. `IB.Core.inputSignature`,
  `IB.Core.needsFullSnapshot`, `stageWaveSpec`, `aimScreenDir`,
  `screenToFloorAngle`, `floorToScreenAngle`, `floorMeleeHits`,
  `floorBlockFaces`, `boonSet` and `cleanBoonList` are additive exports; the
  PvP helpers in `js/game.js` are internal. Round 14 adds one additive column
  (`discord_login_codes.origin` with default `''`, guarded `ALTER TABLE` on
  existing D1) and widens the client run-id slice from 32 to 48 characters to
  match the Worker; no save, wire or public API field was renamed or removed.

## [1.0.0] - 2026-12-27

Code quality pass on the 7f66d8b baseline. Gameplay, visuals, audio mix and
the co-op wire format are unchanged.

### Added

- `js/core.js`: pure game rules and helpers published as `IB.Core` and usable
  from Node (`module.exports`). Covers cycle scaling, boon power and scaling,
  weighted boon rolls, ground hit shapes (`inCircle`, `inLine`, `inCone`,
  `inRing`), run sorting, save parsing and name/HTML sanitising.
- `tests/core.test.cjs` and `tests/perf.test.cjs`: 32 tests with the Node
  built-in runner; 99.76 % line coverage of `js/core.js`.
- `tools/browser-perf.js`: `IRONBLOOD_PERF(ms)` frame-time probe for the
  update/draw loop.
- `package.json` with `test`, `test:coverage` and `serve` scripts (no
  dependencies).
- Documentation: `docs/ARCHITECTURE.md` (with diagrams), `docs/API.md`,
  `docs/STYLE.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, and a rewritten README
  section on running, testing and extending the game.
- `.editorconfig`.

### Changed

- Hot paths in `js/game.js` reuse scratch objects and compact entity lists in
  place instead of allocating new arrays and closures every frame.
- `render()` draws fighters through `drawFighters()`; `syncHud()` splits out
  `partyKeyOf()` and `syncHudCentre()`; `buildSnapshot()` builds each entity
  through a named `snap*` mapper.
- `pagehide` now runs the full peer teardown after sending `bye`.

### Fixed

- Co-op teardown: PeerJS listeners are removed through `disposePeer()` before
  destroy, including on host retry paths; a guest retry closes a stale
  half-open connection first.
- The invite-link copy reset timer is tracked and cleared on teardown.
- Save loading rejects malformed values through the tested `parseSave`
  (cycles, boss progress, boon ids, class, difficulty, blocked names).

### Breaking changes

- None for players. Internal helpers that previously lived only in
  `js/game.js` (boon roll, save parsing, hit shapes, formatting) now come from
  `IB.Core`; `docs/STYLE.md` documents the new module boundary.
- `IB.Audio.state()` returns three extra fields (`sfxGain`, `musicGain`,
  `trackGain`). Existing fields are unchanged.

## [0.9.0] - 2026-12-26

- Rollback to commit `7f66d8b` as the baseline for the quality pass.

[Unreleased]: https://github.com/CampbellOhlsen/ironblood-game/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/CampbellOhlsen/ironblood-game/releases/tag/v1.0.0
