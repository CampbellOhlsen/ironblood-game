# IRONBLOOD API Reference

Modules are plain scripts that publish one object on `window.IB` (except
`IBNameFilter`, which publishes on `window` directly). Load order is listed in
`docs/ARCHITECTURE.md`. `IB.Core` and the helpers in `js/presence.js` are
usable from Node for tests.

## 1. `IB.Core` (`js/core.js`)

Pure rules and helpers: no DOM, no canvas, no timers, no audio. Loaded in the
browser as `IB.Core` and in Node with `require('./js/core.js')`.

### Constants

| Name | Value | Meaning |
|---|---|---|
| `GYS` | `0.62` | Ground-marker ellipse squash (y = x · GYS) |
| `NAME_MAX` | `14` | Default player-name length cap |
| `CHARGE_HOLD_DELAY` | `0.18` | Seconds the attack input must be held before charging starts |
| `CHARGE_READY_WINDOW` | `4` | Seconds a full charge stays ready before it fades |
| `CHARGE_WARN_TIME` | `2` | Last seconds of the ready window that flash as a warning |
| `BOON_SCALE` | `{ hp: 0.40, dmg: 0.28, speed: 0.07 }` | Boss gain per point of party boon power |
| `VOLUME_DEFAULT` | `100` | Generic fallback volume percent; `MUSIC_VOLUME_DEFAULT` is `70` and `SFX_VOLUME_DEFAULT` is `85` for a missing or invalid saved level |
| `SAVE_VERSION` | `4` | Current save schema version written by `writeSave`; older or missing versions migrate, newer versions are reported as `future` |
| `BOON_POOLS` | object | Per-class `{ own: [[id, weight], ...], common: [id, ...] }` pools. Every pool has at most one boon per stat (`BOON_STATS`) and keeps at least three distinct stats; all four pools include `knockback`. |
| `BOON_STATS` / `BOON_UPGRADE_STATS` | object | Stat keys each base boon and upgrade grants (`damage`, `reach`, `area`, `armour`, `attackSpeed`, `moveSpeed`, `maxHealth`, `dashRecharge`, `healing`, `criticalChance`, `bossDamage`, `stagger`, `knockback`). Upgrades keep the same stat set as their base boon. |
| `BOON_MERGES` | object | Class-specific old-id -> kept-id merge map used by `parseSave` (halvar reach->sweep, hide->parry; astrid whetstone->pierce; sigrun bane->stagger; bjorn whetstone->counter). |
| `boonStats(id)` | string[] | Stat keys for a boon id (empty array when unknown). |
| `remapBoonId(classId, id)` / `remapBoonList(classId, list)` | string / string[] | Map a removed/merged boon id to its replacement for that class, keeping other ids unchanged. |
| `SAVE_UPGRADES_MAX` | `500` | Cap on carried boon entries kept by `parseSave` and the solo save paths (`saveSoloKeptPick`/`saveSoloWavePick`), so a long session stops growing the save at the same point as a reload. At the cap a refused boon is dropped, but `save.wave` and `save.highestBoss` still advance |
| `BOON_POOLS` | `{ bjorn, astrid, halvar, sigrun }` | `{ own: [[id, weight], ...], common: [id, ...] }` |

### Math and formatting

| Function | Signature | Notes |
|---|---|---|
| `clamp(v, a, b)` | number | `Math.max(a, Math.min(b, v))`. |
| `lerp(a, b, t)` | number | Linear interpolation; `t` is not clamped. |
| `angDiff(a, b)` | radians | Shortest signed angle from `b` to `a`, in `(-π, π]`. |
| `formatScore(n)` | string | Thousands separators; rounds to a whole number; non-finite or non-numeric input → `'0'`. |
| `formatTime(sec)` | string | `m:ss` with zero-padded seconds (60:00 for 3600). |
| `escapeHtml(s)` | string | Escapes `& < > " '`; `null`/`undefined` → `''`. |
| `safeColor(value, fallback = '#c65a3a')` | string | Returns `value` only when it is a plain `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa` hex colour; otherwise returns a validated fallback. Used at every roster/party/ledger inline-style sink. |
| `cleanPlayerName(raw, maxLen = NAME_MAX)` | string | Drops control chars, bidi and zero-width format characters (U+200B–200F, U+202A–202E, U+2060–206F, U+FEFF) and `< >`, collapses spaces, trims, caps length. A cap that is negative, `NaN` or zero returns `''`. |
| `normalizeRoomCode(raw)` | string | Upper-case A–Z and 0–9 only, first 6 characters. |
| `projectileFlight(age, seed)` | `{ lift, shadow }` | Visual-only projectile height and shadow scale from age and seed (`lift` 38–62 px, `shadow` 0.58–0.94). Combat hit tests still use the floor point `(x, y)`. |
| `projectileShadowSpec(radius, age, seed)` | `{ lift, scale, radius, alpha }` | Shared floor-shadow geometry for the sprite and vector fallback renderers: `radius = max(10, (radius + 4) · shadow)` and `alpha = clamp(0.56 − (lift − 38) · 0.004, 0.36, 0.56)`; invalid radius falls back to 12. |

### Cycle scaling

| Function | Signature | Notes |
|---|---|---|
| `cycleHpMul(cycle)` | number | `1 + 0.5 · (cycle − 1)`. |
| `cycleDmgMul(cycle)` | number | `1 + 0.3 · (cycle − 1)`. |
| `cycleSpeedMul(cycle)` | number | `1 + 0.08 · (cycle − 1)`, capped at `1.45`. |
| `cycleUpText(cycle)` | string | Banner text that announces the next cycle's gains. |
| `coopVictoryCopy(total)` | object | Host co-op victory copy: `{ text, next, again }`. `total` is the boss count (default 10, non-positive or non-finite falls back to 10) and appears in "All N cursed lords lie broken in the mud". States that the next raid starts fresh at Cycle 1 with no boons carried. |
| `partyKey(list)` | string | Co-op party HUD cache key; changes with member, name, class, HP, max HP, down state and local marker. |
| `leaderboardRunNote(rows, highlightId, maxRuns)` | string | Victory banner note: run marked, missed the top 50, or could not be saved on this device. |
| `fxPrewarmPlan(styleColors, pal)` | array | Complete diagnostic plan: unique `[sheetId, color]` pairs across every boss/foe marker, projectile, burst, aura, stage shot and hazard (includes the ten real `spell_*` shot strips). |
| `fxFightPlan(styleColors, pal, info)` | array | Per-round plan (8–17 unique pairs) for `info = { key, aura, arena, stageColor }`: active boss markers and attacks, stage-foe bursts and the current arena's hazard tints. Invalid or sparse inputs return an empty or reduced list safely. |

### Elemental boons, Three Rails and Combo Surges

| Name | Value / signature | Meaning |
|---|---|---|
| `ELEMENTS` | object | The five elements (`ember`, `frost`, `storm`, `earth`, `tide`) with their name, colour and plate data. |
| `ELEMENT_ORDER` | string[] | Stable display order of the five element ids. |
| `ELEMENT_BOONS` / `ELEMENT_BOON_IDS` | object / string[] | Ten rune-touched elemental boons (`cinderEdge`, `ashenHeart`, `rimeTouch`, `wintersGrip`, `stormCall`, `thunderhead`, `stoneSkin`, `faultLine`, `tidecall`, `undercurrent`) and their ids. |
| `ELEMENT_COMBOS` | array | Ten pair combos (`steamBurst`, `wildfire`, `moltenCore`, `scaldingMist`, `blizzard`, `permafrost`, `blackIce`, `earthshock`, `tempest`, `quagmire`) with `req` chips and `elementCombo: true`. |
| `ELEMENT_SURGES` | object | One-shot Combo Surge tuning per combo id (burst damage, radius, boss effect and banner copy). |
| `elementBoonDef(id)` / `elementBoonOf(id)` | object / string | Element boon definition, or its element id (null for non-element boons). |
| `elementCounts(list)` / `elementPresence(list, out?)` | object / string[] | Boon counts by element and the elements present on a build; `elementPresence` can fill a caller-owned `out` array to avoid per-frame allocation. |
| `elementComboById(id)` / `elementSurgeById(id)` | object / null | Lookup helpers for a combo or its Surge definition. |
| `BOON_FAMILIES` / `TEMPER_BOON_IDS` / `TEMPER_STACK_CAP` / `ART_STACK_CAP` | object / string[] / numbers | Three Rails families: Temper, Art (class arts, stack cap 3) and Rune (elemental boons; one copy each, never offered once owned). |
| `classArtIds(classId)` / `boonFamily(id)` / `classTemperIds(classId)` | string[] / string | Class Art ids, family of a boon id and the Temper pool for a class. |
| `rollThreeRailsFor(classId, n, rng, seen, upgrades)` | string[] | Build an offer row: one Temper, one class Art and one Rune; the Art row falls back to a second Temper when a class has no Art to offer. |
| `weightedPick(entries, rand)` / `rollPool(pool, rand, seenSet)` / `rollUpgradesFor(...)` | mixed | Base weighted rollers used by the Three Rails builder. |

### Boon scaling

Boon "power" is the sum of each boon's `power` in the upgrade table (unknown
ids add 0; boons without a `power` field use `0.15`).

| Function | Signature | Notes |
|---|---|---|
| `boonPowerOf(upgrades, upgradeById)` | number | Sum of power for one player. `null`/`[]` → `0`. |
| `boonScaleFor(players, upgradeById)` | `{ power, stacks, hpMul, dmgMul, speedMul }` | Average across players (`(sum power)/(count)` and `(sum stacks)/(count)`); multipliers use `BOON_SCALE`. Empty list → neutral. |
| `boonScalePct(scale)` | `{ hp, dmg, speed }` | Whole percents (`Math.round((mul − 1) · 100)`). |
| `hasBoonScale(scale)` | boolean | True when `scale.power >= 0.02` (HUD hint threshold). |

### Boon rolls

| Function | Signature | Notes |
|---|---|---|
| `weightedPick(entries, rng)` | id or `null` | `entries` is `[id, weight]`; `rng()` returns `[0, 1)`. Returns `null` for empty or all-zero weights. |
| `rollPool(ids, n, rng)` | string[] | Up to `n` distinct ids sampled uniformly (`rng` optional). |
| `rollUpgradesFor(classId, n, rng, seen)` | string[] | The first card is a weighted pick from the class's own pool; while at least two cards are still to draw the next card is own too; the last card is common 1 time in 4. Capped by the available ids. `seen` is an optional list of boon ids already offered to this player: unseen entries get weight × `BOON_UNSEEN_MULT` (2), while base weights, pools, common odds and distinctness are unchanged. Unknown class → `halvar` pool. `rng` defaults to `Math.random`. |
| `BOON_UNSEEN_MULT` | number | 2. Weight multiplier for a boon id not in the player's seen list. |
| `boonSet(list)` | `Set` | Set of valid boon ids from a list. |
| `cleanBoonList(raw, validIds, cap)` | string[] | Unique valid boon ids in first-seen order, capped (used for saved offered/picked history and guest history validation). |

`parseSave` resolves `class` before `upgrades` and `boonUpgrades`, then maps both lists through `BOON_MERGES` for that class, keeping duplicate stacks under the merged id and dropping unknown ids. `boonsSeen`/`boonsPicked` are not remapped. Co-op snapshot player records carry `kx`/`ky` push velocity for enemies and bosses; knockback constants live in `js/game.js`.

### Stage waves

| Function / value | Meaning |
|---|---|
| `STAGE_WAVES` | 3: every stage has a normal wave, a harder middle wave and a final wave before its boss. |
| `stageWaveSpec(cycle, partySize, wave, bossIndex)` | Wave spec for a stage. Opening foes = 3 + wave + 1 for 2+ players + 1 for 4 players + 1 for cycle 4+ + floor(bossIndex/2), capped at the boss live cap `min(15, 6 + bossIndex)` (15 on screen at once). Fixed wave total = `min(32, base + bossIndex)` where `base = min(32, 12 + 4×wave + min(10, 2×(cycle−1)) + 2 for 2+ players + 2 for 4 players)`: each defeated boss adds exactly one enemy to every later wave, capped at 32, so boss 1 solo normal is 12 and boss 10 solo normal is 21 (final wave 29). Replacements = `stageWaveRespawns`; timed reinforcements = total − opening − replacements (never below 0), with ranged foes every third scheduled spawn. Timed reinforcements and replacements are folded into one shared reserve (`scheduled + respawnCap`): `stageSpawnTick` fills every free slot up to the wave live cap immediately from that reserve (scheduled spent first), with no spawn gap or timer. One kill refills one slot on the next update; a multi-kill or a wave start fills every open slot at once. `spawnGap` and `firstSpawn` remain in the spec for compatibility but no longer pace spawns. Wave 0 keeps base multipliers, wave 1 applies `hpMul 1.24`, `dmgMul 1.12`, `speedMul 1.08`, `windupMul 0.88`, `recoverMul 0.92`, `gapMul 0.85`, and wave 2 applies `1.46`, `1.22`, `1.14`, `0.8`, `0.86`, `0.74`. |
| `stageWaveRespawns(cycle, partySize, wave, bossIndex)` | Replacements allowed in one wave: base 7, +1 for wave 1+, +1 for wave 2+, +1 for 2+ players, +1 for 4 players, +1 for cycle 3+, +1 for cycle 6+, plus +1 per defeated boss, capped at `total − opening` so a wave can never spawn past its planned total (and never past the 32 cap). The replacement quota and scheduled reinforcements share the same immediate-fill reserve. A wave ends only after its opening foes and the whole reserve are spent and no foe is alive. |
| `placeStageSpawns(opts)` | Picks spawn points in spawn order from the arena's open floor. `opts`: `{ arena, players, radii, obstacles?, blockers?, minPlayerDist?, gap?, tries?, random? }`; defaults are clear `150` px from every player, `24` px beyond both enemy body radii between spawns and from live `blockers`, `48` random tries per enemy and `Math.random`. Candidates stay inside the ellipse inset by the enemy radius plus a 4 px wall pad, clear of static `obstacles` (`{ x, y, r? }`) by both body radii, and clear of live enemy `blockers` (`{ x, y, r? }`) by both radii plus the gap. If the bounded tries fail, a grid search picks the open point furthest from all players instead of a point near one. Used for every stage wave and for the shared-timer replacements on the host; the snapshot sends those positions to every co-op screen. |

### Charge hold and ready window

`chargeHoldStep(holdT, dt, delay = CHARGE_HOLD_DELAY)` returns `{ holdT, started }`:
while the attack input is held before charging, `holdT` accumulates and `started`
becomes `true` once it reaches `delay`. A release before `started` is a light
tap attack with no charge. Once charging starts, the class's normal charge time,
stamina drain and full-charge rules apply unchanged.

`chargeReadyStep(readyT, dt, window = CHARGE_READY_WINDOW, warn = CHARGE_WARN_TIME)`
returns `{ readyT, remaining, warning, expired }`: it advances the time a full
charge has been held, caps `readyT` at `window` (4 s), reports `warning: true`
when `remaining <= warn` (last 2 s) and `expired: true` at the end. On expiry
the caller clears the charge and sets the expired-hold flag so the held input
is ignored until release; a new tap then starts a normal light attack.

`chargeReadyFlashAlpha(age, ms = 220, strength = 1)` returns the ready-pulse
alpha for a sprite `age` seconds after the ready moment: `strength * (1 -
age / len)^2` while `0 <= age < len`, otherwise `0`. Strength 0, non-positive
or non-finite length/age and negative age return 0. Used by
`IB.Draw.chargeStateFor` with `charge.readyFlashMs` and `charge.readyFlash`.

`chargeReadyFlashStart(fired, prevReadyT, nextReadyT, expired)` returns `true`
only on the step that opens the ready window (`!fired`, `!expired`,
`prevReadyT <= 0`, `nextReadyT > 0`). The caller sets `chargeReadyFired` and
the `chargeReadyFlashAt` timestamp once per charge cycle, so holding through
the window never repeats the pulse.

### Ground hit shapes and floor-plane combat

Player aiming, attacks, charge/dash, blocks and hit tests use floor-plane
azimuths. The arena floor is squashed vertically by `GYS`, so screen-space
vectors differ from floor vectors.

All coordinates are arena units. Shapes use the squashed ground ellipse
(vertical scale `GYS`).

| Function | Signature | Notes |
|---|---|---|
| `inCircle(px, py, x, y, r)` | boolean | Inside ellipse of radius `r`; `r <= 0` → `false`. |
| `inLine(px, py, x, y, dir, len, width)` | boolean | Inside a rectangle from `(x, y)` along unit vector `dir`, `len` long, `width` wide (half-width each side). |
| `inCone(px, py, x, y, dir, half, range)` | boolean | Inside wedge from `(x, y)` with direction angle `dir`, half-angle `half` (rad), reach `range`. |
| `inFloorLine(px, py, x, y, angle, length, width)` | boolean | Floor-plane line marker: `(x, y)` start, floor azimuth `angle`, `length` along the floor axes, `width` across. Enemy and boss line attacks test with this. |
| `inFloorCone(px, py, x, y, angle, half, length)` | boolean | Floor-plane cone marker: `(x, y)` apex, floor azimuth `angle`, half-angle `half`, floor reach `length`. Enemy and boss cleaves and breaths test with this. |
| `inRing(px, py, x, y, r, thickness)` | boolean | Inside the band `r − thickness ≤ d ≤ r` of the squashed ellipse; `r <= 0` → `false`. |
| `aimScreenDir(angle)` | `{ x, y }` | Unit floor azimuth projected to screen direction `(cos a, sin a · GYS)` (normalised). |
| `screenToFloorAngle(dx, dy)` | number | Floor azimuth from a screen delta: `atan2(dy / GYS, dx)`. |
| `floorToScreenAngle(angle)` | number | Screen angle for 8-way sprite facing: `atan2(sin a · GYS, cos a)`. |
| `FIGHTER_SCALE` | 0.85 | Shared size factor for players, enemies, bosses, their hit radii, reach, projectiles, slams, breath, rings and ground markers; `js/game.js` binds it once as `const FIGHTER_SCALE = Core.FIGHTER_SCALE;`. |
| `PLAYER_MID_Y` | 54.4 (`64 × FIGHTER_SCALE`) | Screen pixels from a player's feet anchor up to the middle of the sprite; used for attack drawing, mouse/guest/auto aim rays and melee hit anchors. Boss and foe ground telegraphs keep their feet anchor. |
| `playerMidPoint(x, y)` | `{ x, y }` | Sprite-middle point for a player at feet point `(x, y)`: `{ x, y: y − PLAYER_MID_Y }`. |
| `floorMeleeHits(attack, px, py, tx, ty, tr)` | boolean | Attack's drawn floor-plane cone or line against a target ground circle; un-squashes `(ty − py)` by `GYS`. Callers pass ground points; `meleeShapeHits` passes both player and target via `playerMidPoint`, while telegraph markers and `addGroundHit` keep feet points. |
| `floorBlockFaces(angle, halfArc, px, py, sx, sy)` | boolean | True when the hit source is inside the guarded front arc around the floor aim angle. |

### Saves and records

| Function | Signature | Notes |
|---|---|---|
| `sortRuns(list)` | new array | Sort by `score` desc, then `at` desc, then `id` asc. Input is not mutated. |
| `parseVolume(v)` | number | Saved volume percent: whole number 0–100; missing or invalid input gives `VOLUME_DEFAULT` (100). |
| `parseSaveState(raw, opts)` | `{ value, damaged, future? }` | Parse a stored save JSON string and report whether it was damaged or from a newer version. `null` or a missing key gives `{ value: null, damaged: false }`; an empty object is a valid fresh save. Bad JSON, arrays, a non-object root or wrong field types set `damaged: true` while `value` still holds the normalised save (or `null` for unreadable input). A numeric `version` greater than `SAVE_VERSION` sets `future: true` with `value: null`; missing or older versions migrate normally; an explicit null or unparseable version field is damaged. Numeric strings accepted by `parseSave` still count as valid. `loadSave()` uses `damaged` to reset the save and show the title warning, and backs up a future save under `ironblood.save.future` before resetting. |
| `parseSave(raw, opts)` | object or `null` | Parse a save JSON string and return only its normalised value (`parseSaveState(raw, opts).value`). `null` for missing, unreadable, array or non-object input. `opts`: `{ upgradeIds, classIds, difficultyIds, bossCount, nameAllowed }` (`bossCount` must be a positive integer; invalid values fall back to 10). Output: `{ cycle, highestBoss, wave, runActive, upgrades, name, nameRejected, discordId, class, difficulty, blood, crt, fringe, glass, bloom, controlsShown, bestScore, musicVol, sfxVol, boonsSeen, boonsPicked, boonUpgrades, surges }`. `discordId` is the verified numeric Discord user id beside `name` (`""` when unlinked, malformed, or when the name was rejected); version-3 and older saves migrate with `discordId: ""`. Clamps `cycle` 1–999, `highestBoss` 0–`bossCount`, `wave` 0–3, caps `upgrades` at `SAVE_UPGRADES_MAX` (500), drops unknown ids, sets `nameRejected` and clears `name` if `nameAllowed(name)` is false. A wrong-type `wave` (for example an object or array) marks the save as damaged; numeric strings are accepted like other numeric save fields. Arrays are rejected; wrong field types fall back to defaults and are reported as `damaged` by `parseSaveState`. `runActive` is true only below `bossCount`; an explicit boolean is kept, a missing or non-boolean flag falls back to old-save inference (`highestBoss > 0`, or `cycle > 1` with `highestBoss === 0`; a completed cycle at `highestBoss === bossCount` is inactive). Missing volume fields load as `musicVol` 70 and `sfxVol` 85; missing boon history loads as `[]`. |
| `resolvePlayerName(raw, fallback, isAllowed)` | `{ name, rejected }` | Lobby name rule. Cleans `raw`; an empty field returns the cleaned `fallback` (or `'VIKING'`). If `isAllowed` is given and refuses the raw or cleaned name, returns the fallback with `rejected: true`. |
| `cleanParty(list, classIds, maxPlayers = 4)` | array | Copies co-op party members as `{ name, cls, dmg }` with a clean name (`'VIKING'` fallback), a valid class id (first id or `'bjorn'`) and whole damage ≥ 0 (non-finite damage becomes 0). Non-arrays give `[]`. A cap of `0`, a negative number or `NaN` gives `[]`; fractional caps round down; `Infinity` means no cap. |
| `partyFromRun(playerList, board)` | array | Party list for a finished run from the players and the damage board. Fewer than two players gives `[]` (solo). A missing or malformed `board.players` (non-object) counts as zero damage for everyone; non-object player entries are skipped. Names are cleaned by `cleanParty()` when stored. |
| `inputSignature(msg)` | string | Signature of a guest input packet: `x`, `y`, `a`, `atk`, `blk`, `tap`, `d`. Booleans normalise to `0`/`1`, a missing `tap` counts as `0`, and non-object input gives `''`. The round-3 sequence field `sq` and the round-10 optional `c` cancel flag are not part of the signature, so a pure sequence or cancel change does not count as changed held input. Used by `guestSendInput()` to detect changed held input. |
| `needsFullSnapshot(sig, lastSig, now, lastFullAt, refreshMs = 1000)` | boolean | Full-snapshot rule for the host: true when `sig !== lastSig`, or when `now - lastFullAt >= refreshMs` (calls with no `refreshMs` use 1000 ms; a non-positive or non-finite refresh never forces a refresh on an unchanged signature). `now`/`lastFullAt` are milliseconds. |
| `freshSaga()` | object | Fresh saga progress: `{ cycle: 1, upgrades: [], highestBoss: 0 }` with new arrays. Used after a lost or quit run and on co-op start, restart, new cycle and rejoin. |
| `canChangeClass(state, runInProgress)` | boolean | False when `runInProgress` is true; otherwise false for `'paused'`, `'playing'` and `'upgrade'`, and true for `'menu'`, `'lobby'` and `'joining'`. A saved solo run in progress (`save.runActive`) locks the title picker through this rule; the pause screen has no class picker, `setSavedClass()` checks this rule, and the co-op host ignores guest `class` messages outside the lobby. `pickLobbyClass` and `confirmJoinPick` keep the locked `save.class` during a PvP lobby or join. |
| `volumePanelKey(state, muted, menuOpen, pauseOpen)` | `'menu'`, `'pause'` or `''` | Which volume panel to show. `muted` (SOUND off) always gives `''`. Otherwise a visible pause screen gives `'pause'`, a visible title screen in state `'menu'` gives `'menu'`, and a fight or lobby gives `''`. Hidden sliders keep their saved levels. |

The round-3 co-op wire additions are monotonic counters: every guest input packet carries `sq` (`net.inputSeq`) and every host snapshot carries `q` (`net.snapSeq`). The host drops an input with `sq` at or below the last accepted value for that player, and the guest drops a snapshot with `q` at or below `net.lastSnapSeq`. Packets without `sq`/`q` (an older peer) are still accepted. The host and guest reset these counters on welcome, new peer, restart and rejoin. `writeSave()` returns false and the title screen keeps `SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS DEVICE.` when a save write fails; a later successful save clears the note, and a `storage` event for `ironblood.save.v2` applies another tab's save without a reload.

Round-10 visibility, sleep and save layer: `onVisibilityChange()` records the first hidden time in `net.hiddenAt`; on wake `noteVisibleWake()` (also called from the window `focus` listener) refreshes `net.lastHostSeenAt` for a guest with `net.welcome`, so the 7 s host-silence check gives a sleeping guest fresh snapshots instead of kicking the raid, and shifts `game.upgradeAt` by the hidden time for a host in the upgrade phase. `hostNetTick()` skips the 30 s upgrade auto-pick while `detailDocHidden()` is true. Hidden or blurred inputs call `resetInput()`, then `flushGuestNeutralInput()` sends `guestSendInput(true, true)`, whose packet carries `c: 1`; `hostHandleInput()` treats a non-stale cancel packet as neutral movement plus `clearPlayerHeldInput()`, clearing charge, block, taps and remote flags without releasing a charged attack. `pauseHostGame()` calls `clearPartyHeldInput()` for the whole party. `pagehide` sends `bye`, flushes a valid focused `menuNameEl`/`lobbyNameEl` through `flushPendingNameSave()` and calls `writeSave()` only when the name changed, then destroys the peer; a persisted `pageshow` (`onPageShow`) resets input and sends host/guest sessions to the menu with `The online session ended while the page was away.`. `finishBossDeath()` only resolves while `game.state === 'playing'`, and `updateAllDownState()` defers defeat while `boss.state === 'dying'`, so a killed boss resolves even if every player is down or quits during the animation.

Round-17 network and party layer: every snapshot player record carries `sq` (the last accepted guest input sequence for that player), and `resendWelcome()` advertises `ak: 1`. A guest stores `net.ackSupported = data.ak === 1` so an older host without `ak` never triggers the new timeout; `applySnapshotPlayer()` calls `noteGuestInputAck(o.sq)` for the local player, and any newer acknowledgment clears `net.inputUnackedSince` (even while later input packets are still in flight). `guestSendInput()` calls `noteGuestInputSent()` when a packet is actually sent; `guestNetTick()` clears the unacked clock whenever the game is not `playing`; `noteVisibleWake()` clears it on wake. `isCoopHostSilent()` now also fires after 7 s of unacknowledged guest input while snapshots still arrive, so a one-way guest uplink break returns the guest to the menu with `The host connection was lost.`. On the host, `onHostData()` sets `entry.guestHidden` from the round-10 cancel flag (`c: 1`) and clears it on the next regular input; `checkSilentCoopGuests()` closes and removes a non-hidden co-op guest whose `lastSeen` is over 30 s old while `game.state === 'playing'` and `net.pvp` is false, skipping hidden guests and refreshing the clock during the arena entrance. `hostNetTick()` calls `refreshHostPeerSeen()` whenever the host is not in active play (lobby, upgrade, pause, ended) or the entrance is running, so that time never counts as silence.

Co-op join fix (2026-12-31): a hidden guest (`detailDocHidden()`) tells the host it is away with a neutral cancel packet (`c: 1`) from `flushGuestNeutralInput()` on `visibilitychange` and blur in every guest state, from `guestHandleSnap()` after every snapshot (including the snapshot that enters `playing` while the tab is already hidden), and from `guestNetTick()` while hidden. `guestSendAway()`/`guestIsAway()` hold that rule. On return to visible, `noteVisibleWake()` resets `net.lastHostSeenAt` and `net.inputUnackedSince`, keeps the last sent input acknowledged and sends a normal packet without `c`, which clears `entry.guestHidden` on the host. Hidden guests stay in the party and receive the same start, entrance and snapshots; only a closed connection (`onHostConnClosed()`/`bye`) is removed at once, and a visible guest is dropped only after 30 s of active play with no traffic of any kind. `rescaleBossForParty()` now also recomputes `boss.projMul` from the party boon average with the same capped formula as `makeBoss()`, so projectile and dash speeds shrink with the roster like health, damage, speed and cast time.

Boon picker silence fix (2026-12-31): picker time never counts as silence in either direction. `isCoopHostSilent()` only checks `playing` and `lobby`; `finishUpgradePhase()` calls `refreshHostPeerSeen()` on a manual pick or auto-pick; `guestPickerKeepalive(now)` sends `{ t: 'alive' }` through `sendGuest()` at most once every 2 s from `guestNetTick()` while the guest is on its own `upgrade` picker and stores the send time in `net.pickerBeatAt`. The host `HOST_HANDLERS.alive` entry is `hostHandleAlive()`, a no-op handler; `onHostData()` refreshes `entry.lastSeen` for `alive` only when `entry.conn === conn` and `entry.player` exists, so a stale or duplicate connection cannot refresh a live guest's clock or change its away flag. A duplicate `join` on the live link still refreshes `entry.lastSeen` as traffic, and a new validated connection from the same peer still replaces a stale link through `hostHandleJoin()`/`replaceStaleConn()` while late messages from the old link stay ignored. Closed connections (`conn.open === false`) are rejected by the host data path, `allowPeerReplace()` and `refuseHostJoin()`, so a closed stale link cannot deliver messages or reclaim a live guest. `guestNetTick()` clears `net.inputUnackedSince` during the picker, `hostNetTick()` skips the 30 s auto-pick while `detailDocHidden()` is true, and a waking host shifts `game.upgradeAt` by `net.hiddenAt`; active-play 30 s and 7 s rules, hidden/away flags and PvP rules are unchanged. The host `alive` path shares the 120 messages/s per-connection budget.

VPN / TURN join fix (2026-12-31): `NET_TURN_CREDENTIALS_URL` points at the browser-safe Metered credential endpoint (overridable through `window.IRONBLOOD_TURN_CREDENTIALS_URL`). `loadNetIceServers()` fetches it once (cached after success), aborts after 5 s (`AbortController`), falls back to STUN on failure/timeout (including a non-OK HTTP status, a non-array JSON payload, or a response with no TURN entries) and clears `netIcePromise` so the next host/guest join attempt retries the fetch without caching a STUN-only result. Valid `stuns:` URLs are kept; URLs need a non-empty host and no whitespace or control characters, and non-string credentials are rejected. `mergeNetIceServers()` puts `NET_STUN_SERVERS` first and appends up to 12 validated STUN/TURN/TURNS entries from at most 64 fetched entries, with TLS 443 TCP relays sorted first. `cloneIceServer()` keeps only valid STUN/TURN/TURNS URLs (at most 8 per server, 256 characters each) and bounded string credentials; fetched STUN duplicates, bad schemes and non-string credentials are dropped. `netPeerOptions(relayOnly)` uses the merged list and supports `relayOnly` or `window.IRONBLOOD_FORCE_RELAY` for a relay-only test harness. Failed guest joins show `JOIN_BLOCKED_NOTE` and `retryGuestJoin()` reopens `lastJoinCode`/`lastJoinClass`; retries stay at 650 ms and 8 attempts with a 12 s watchdog.

Round-9 save and network layer: `Core.parseSaveState` treats an explicit null or unparseable version field as damaged while a missing version still migrates. Cross-tab `storage` events use `handleExternalParseFailure`/`applyExternalDamagedSave`: a corrupt save from another tab resets the menu to a fresh saga with `SAVED PROGRESS WAS DAMAGED` and removes the bad key, while a live run keeps its state. In a duel, `isPvpHostSilent()` fires after 7 s without host snapshots while the guest is in `playing`, `lobby` or `upgrade`; hiding the host tab during the guest's pause (`paused`/`ended`) does not end the duel, and resuming the host calls `refreshHostPeerSeen()` to restart both peers' silence clocks. In a co-op raid, `isCoopHostSilent()`/`handleCoopHostLost()` return a guest to the menu with `The host connection was lost.` after 7 seconds without host snapshots in `playing` or `lobby` (`upgrade` picker time never counts); the separate unacknowledged-input timeout applies only while `playing` because lobby and upgrade screens do not send input frames. `showGuestPause(false)` and `hideAllOverlays()` clear stale `guest`/`local-pause` classes and reset the quit label so the next guest pause opens cleanly. `registerHostConn()` replaces a closing stale link from the same peer through `replaceStaleConn()`.

Round-8 save layer: `writeSave()` appends `version: Core.SAVE_VERSION` (now 4); old saves without a version migrate in place. `loadSave()` calls `Core.parseSaveState`; when `future` is true it backs up the raw value under `ironblood.save.future` (preserving any existing back-up is not overwritten; if the write fails the main key stays and `saveFutureProtected` blocks `writeSave` from overwriting it), removes the main key, resets to defaults, sets `saveFuture` and shows a `SAVE FROM A NEWER VERSION` title alert. Cross-tab `storage` events apply a future save as protected, and a `null` new value for the save key resets the menu via `freshSaveAfterClear`, sets `saveCleared` and shows `SAVED PROGRESS WAS CLEARED`; during an active run the run stays playable and a warning notice tells the player progress was cleared elsewhere. `onWindowBlur` and hidden `visibilitychange` call `resetInput()` and `pauseOnFocusLoss()` (pauses solo/host play, not guests). Audio adds `resumeAudioContext()` on focus/visible and keeps mute state in sync across tabs.

Round-7 save and failure layer: `loadSave()` calls `Core.parseSaveState`; when `damaged` is true it resets to defaults, removes `ironblood.save.v2`, sets `saveDamaged` and shows `#saveWarning` (`role="alert"`) with `SAVED PROGRESS WAS DAMAGED` and the plain-language reset copy. `writeSave()` still sets `saveWriteFailed` on quota/blocked storage; `#gameNotice` (`role="status"`, prefixed `game-notice`) now shows priority save failure > offline > transient flash. During play the quota message is `SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS DEVICE.` and clears after the next successful write; on a visible menu the note sits in `#menuStatus` instead. `onBrowserOffline()` / `onBrowserOnline()` drive `browserOffline`, `offlineMessage` and notices: solo and host play keep going with `OFFLINE — NO CONNECTION. PROGRESS SAVES ON THIS DEVICE.`; a guest lobby/raid/duel returns to the menu with `guestOfflineMessage()` (`OFFLINE — THE RAID ENDED. YOU CAN PLAY SOLO UNTIL YOU RECONNECT.`, `OFFLINE — THE DUEL ENDED. YOUR SOLO SAGA IS UNCHANGED.` or the joining variant); reconnecting flashes `BACK ONLINE.` and refreshes presence/board. `submitSharedRun` failures flash `SHARED LEDGER UNAVAILABLE — THIS RUN IS SAVED ON THIS DEVICE.`. When the end-of-run post is made while signed out, or the Worker refuses the session with `discord_sign_in_required`, the cleaned run stays in `pendingEndRun`; after a successful Discord sign-in, `applyDiscordSignIn` calls `submitPendingEndRun()` and posts that waiting run once. Sign-out and a fresh run start clear `pendingEndRun`. PeerJS host setup has an 8-second `onHostOpenTimeout` watchdog (`clearHostOpenTimer`, `hostOpenFailed`, `failHostPeer`), unavailable-id exhaustion fails instead of hanging, guest broker errors use `BROKER_FAIL_NOTE` (`Could not reach the online service. Check your connection and leave to try again.`) and exit to a playable menu. `onHostOpenTimeout`, `guestOfflineMessage`, `activeNotice`, `renderGameNotice` and `flashGameNotice` are internal helpers checked by `tests/round7.test.cjs`.

### Example (Node)

```js
const Core = require('./js/core.js');
const upgradeById = { vigor: { power: 0.30 }, sweep: { power: 0.14 } };
const saved = Core.parseSave('{"cycle":2,"upgrades":["vigor","bogus"]}', {
  upgradeIds: ['vigor', 'sweep'], classIds: ['bjorn'], difficultyIds: ['normal'], bossCount: 10
});
// saved.upgrades → ['vigor']
const scale = Core.boonScaleFor([{ upgrades: saved.upgrades }], upgradeById);
Core.boonScalePct(scale); // { hp: 12, dmg: 8, speed: 2 }
Core.rollUpgradesFor('halvar', 3); // e.g. ['sweep', 'whetstone', 'vigor']
```

## 2. `IB.Audio` (`js/audio.js`)

Web Audio wrapper. All calls are safe before unlock: sounds are queued or
skipped until a user gesture unlocks the context.

| Method | Notes |
|---|---|
| `unlock()` | Resume/create the audio context after a user gesture. |
| `syncState(state)` | Match music track and pause duck to the game state, and show or hide the volume panel. |
| `sfx(name)` | Play a one-shot sound (`'swing'`, `'enemyHit'`, `'bossSpawn'`, `'arenaEntrance'`, `'menuClick'`, ...). Unknown names are ignored and a muted or unloaded context returns false. |
| `toggleMute()` | Flip the global mute flag and persist it. |
| `isMuted()` | boolean | True while sound is muted. The `#audioToggle` button keeps the stable accessible name `Sound` and reflects state through `aria-pressed` and `#audioToggle .audio-toggle-label`. |
| `setVolumes(music, sfx)` | Set the music and effects levels as whole percent 0–100 (clamped). Applies to the audio buses at once, updates the sliders, does not save. Returns `{ music, sfx }`. |
| `getVolumes()` | Current levels as `{ music, sfx }` (percent 0–100). |
| `onVolumeChange` | Optional callback `(music, sfx) => {}` called when the player moves a slider. `game.js` uses it to save the levels in the saga save. |
| `state()` | Debug snapshot: `{ unlocked, ready, context, track, wantedTrack, muted, musicVol, sfxVol, masterGain, sfxGain, musicGain, musicDuck, trackGain, loaded, totalFiles, loadErrors, decodeErrors, totalPlays, plays }`. `musicGain` is the music volume bus (percent / 100), `sfxGain` the effects volume bus, `musicDuck` the pause duck gain (1 or 0.45), `masterGain` the mute bus. Gains are rounded linear values. |

Audio graph: `track gain -> duck gain (musicDuck) -> music bus (musicGain) -> master (mute) -> compressor -> destination`; effects go `sound gain -> effects bus (sfxGain) -> master`. At 100 % both buses are 1.0, so the mix is the same as before the sliders existed. The sliders live in `#volPanel` (`#musicVol`, `#sfxVol`) and show only while SOUND is on and the title screen or the pause screen is open. `syncPanel()` asks `IB.Core.volumePanelKey(state, muted, menuOpen, pauseOpen)`; when SOUND is off the panel gets `.hidden` (display none), so the layout closes up, and the saved levels stay in the save until SOUND is on again. The save fields are `musicVol` and `sfxVol` (percent 0–100) inside `ironblood.save.v2`; old saves without them load as 70 / 85. `initVolumeControls()` caches `#volPanel`, `#menu` and `#pause` once; `syncPanel()` runs from `syncState()` every animation frame without DOM lookups and only writes classes when the panel key changes. SOUND off persists separately in `ironblood.muted` (`'1'` / `'0'`) and applies the master gain; the sliders keep their saved levels. With CRT off, `body.crt-off` hides the CRT overlay and the glass warp/bloom layer, and pointer unwarping is disabled so aim matches the unwarped picture. Reduced motion also skips the arena entrance's full-screen white strike flash (`IB.ArenaEntrance.draw({ reducedMotion: true })`).

## 3. `IB.Art`, `IB.Draw` (`js/art.js`) and `IB.Markers` (`js/markers.js`)

`IB.Draw` holds low-level helpers: `W, H, TAU, GYS, ARENA, OUT, clamp, lerp,
easeOut, easeInOut, mulberry32, reducedMotion, rgba, ell, line, tone, lgrad,
rgrad, steel, rivet, stitch, chargeStateFor`, plus `markerStyle`,
`pixelRingBand` and `MARKER_PIX` added by `js/markers.js`. `IB.Markers` owns
the pixelated ground marker subsystem: marker styles, rasteriser/caches/memos,
`drawTelegraph`, `drawRing`, `drawMarkerRim`, `drawMarkerRingRim`,
`pixelRingBand`, `drawAttackOutline` and `drawBlockArc`. `js/markers.js` loads
after `js/art.js` and before `js/fxart.js`, and extends `IB.Art` with those
public marker functions and constants. Player guard/attack geometry and
weapon palettes stay in `js/art.js`; its `drawPlayerBlockArc` wrapper computes
`aim`, `blockArcGeometry(p)` and `blockRingPalette(p)` and passes them to
`IB.Markers.drawBlockArc`.
Shared floor and pixel helpers exported on `IB.Draw`: `floorSquash()` (the single ground-plane squash constant, GYS 0.62), `floorPoint`, `floorEllipse`, `bayer4`, `snapPx` and `pixelateEffect(c, x, y, box, drawFn, opts)` (draws a box offscreen at quarter scale, dithers alpha to 5 levels with the 4x4 Bayer matrix, smoothing off, optional `blend`). Every ground marker, telegraph, ring, zone/rune ring, shadow, aura, breath cone, projectile and element patch uses these helpers. `RUNE_RING_ORDER` is `['ember', 'frost', 'storm', 'earth', 'tide']`; `drawPassiveZoneElements` draws one 4 px sector per held rune at zone radius + 16 (76 with no Art zone). `js/fxart.js` keeps its own `floorSquash` wrapper reading `IB.Draw.floorSquash`.
`chargeStateFor(p, t)` returns `null` unless the player is charging; otherwise
`{ wid, k, ready, pal, weaponCol, pulse, readyT, remaining, warn, flash, readyFlash }`.
`weaponCol` is the class's existing base charge weapon colour (`CHARGE_WEAPON`,
not a custom tint). `warn` is true in the last 2 s of the 4 s ready window and
`flash` toggles at 5 Hz (half-second parity; `Math.floor(t * 10) % 2`).
`readyFlash` is the 0–2 strength weighted pulse from `p.chargeReadyFlashAt`
through `Core.chargeReadyFlashAlpha(age, charge.readyFlashMs,
charge.readyFlash)`; it is 0 when the ready window is closed, `readyFlashMs`
is 0 or `readyFlash` is 0. It does not change the player's pose.

`IB.BOSS_PAL` (defined once in `js/art.js` and read by `js/game.js`) holds the boss colour families:
Syldr violet (`#b45cff`, mid `#8b3dff`, deep `#5a1fb8`, dark `#37136b`,
hot `#f1ddff`), Fáfnir deep red (`#d62828`, mid `#ff5a47`, deep
`#8f1414`, dark `#4d0b0b`, hot `#ffb3a3`), Hrímgrim storm gold (`#f2c94c`,
mid `#ffe07a`, hot `#fff6d0`) and Níðhöggr barrow moss (`#9fce58`, mid
`#c8ea7a`, hot `#f4ffd0`). Boss art, attacks, ground markers (styles
`syldr`, `fafnir`, `hrimgrim` and `nidhogg`) and FX tinting use these
colours. The host sends the attack colour in the snapshot (`c`, `hc`, `sm`),
so every co-op screen shows the same colour. Shapes and timings are unchanged.

`IB.Art` is the drawing facade used by `game.js`. Arena 0 (the menu and
Ashen Pit backdrop) reuses one gradient per shape and canvas context in a
`WeakMap`/`Map` (`hotGradCaches`, `cachedGrad`, `cachedRadial`): torch glow,
torch flame, fog, mud (keyed by mud radius), low-HP wash and block wash. The
low-HP wash falls back to a fresh gradient when `red > 1`; the cache clears at
32 keys. Build-time gradients stay uncached. The first live arena 0 frame
builds 5 gradients, the first wash frame builds 2, and later frames build 0.
Arenas 1–4 use the `IB.ArenaArt` gradient cache described in section 7.

| Method | Notes |
|---|---|
| `build()` | Builds offscreen background/grunge layers, the five arena layers, then the five per-arena grade+grunge overlays (`buildGrungeOverlays()`). Call once at boot. |
| `drawBackdrop(c, t, arena)` | Arena background for elapsed `t`. |
| `drawGroundFx(c, arena, t)` | Animated ground details (embers, water, runes). |
| `drawWeather(c, t, opts)` | Moving rain/snow/ember overlay; `opts = { lowHp, redFlash, blockFlash, arena }`. Then draws the pre-baked arena overlay (static colour grade + grunge) as one image, or grunge alone with the menu backdrop. |
| `drawTelegraph(c, tg)` / `drawMarkerRim(c, tg)` | Ground danger marker fill and its crisp outline pass, rasterised on the 3 px screen grid with cached per-style `Path2D` layers and wire-quantised geometry memos. |
| `drawRing(c, r, t)` / `drawMarkerRingRim(c, r)` | Expanding ring markers; bands draw as allocation-free stepped row spans at wire-rounded x/y/radius/age. |
| `drawGhost(c, ghost)` | Dash afterimage. |
| `drawPlayer(c, p, t, opts)` | Player body and weapon in the normal stance; `opts.showLabel` draws the co-op name tag. When the player is charging, the sprite receives the `chargeStateFor(p, t)` toned-down tint and colour rim through `IB.Sprites.drawPlayer` (an optional big orb is drawn only when `charge.orbSize > 0`; the vector fallback matches), so there is no pose change or ring. When `readyFlash > 0`, the sprite itself gets a brief brighter weapon-colour rim and hot tint (no ground circle, no orb, no pose change; the vector fallback brightens the torso only). While blocking, a weapon-colour ring and bright front arc are drawn at the feet (`drawPlayerBlockArc`); no shield sprite is drawn. |
| `drawPlayerAttack(c, p)` | Draws the stepped 3 px floor aim wedge or line first at the feet (`drawAttackOutline`), then the weapon arc/thrust/chop effect in the floor-squashed context. The charged release glow stroke is weapon swing FX on top of the aim wedge, not a ground marker. |
| `drawAttackOutline(c, a, o, p)` | Pixel floor aim wedge/line and blocky outline at the feet; quantises angle/time/charge to the snapshot's 0.01 precision for host/guest cell parity. |
| `drawPlayerBlockArc(c, p, t)` | Pixel guard ring, dashed cue, front arc, notches and chevron at the feet with the approved soft alpha/0.55 width scaling and a one-cell minimum thickness. |
| `drawBoss(c, b, t)` / `drawBreath(c, b, t)` | Boss body and breath attack. The boss is translated exactly to `(b.x, b.y)`; there is no dying offset sway or hop, so death frames play in place. |
| `drawBossSpawnFx(...)` | Boss spawn-in effect. |
| `drawProjectile(c, p)` | Vector fallback when `IB.BossFx` has no strip. Draws the floor shadow at `(p.x, p.y)`, then the shot lifted by `Core.projectileFlight(p.age, p.seed).lift`; older trail points are lifted too. |
| `drawParticle(s)`, `drawParticles(c, list)`, `drawBlood(c, pool)` | Particles and pooled blood. |
| `drawFloatingTexts(c, list)`, `drawBanner(c, banner, t)` | Combat text and banners. |

## 4. `IB.Sprites` (`js/sprites.js`)

Sprite-sheet animator for players and bosses. `data`, `ready(id)`,
`playerReady(p)`, `drawPlayer(c, p, t)` (returns `false` if no sheet),
`drawBoss(c, b, t)`. Fáfnir's cast frames pass through `fafnirFlameFrame(a, idx)`,
which recolours the orange breath flame pixels to his deep red in one pixel
pass, caches the tinted frame per sheet frame, and caches `null` when a frame
has no flame or cannot be read. `chargeTintFrame(id, frameImg, f, color)` is
the private per-pixel multiplier: it copies frame `f` of sheet `id` (or the
clean attack frame `frameImg`) and multiplies every opaque pixel by the weapon
colour, keeping the frame's shading and alpha. Results (or `null`) are cached
in the module-level `tintCache` keyed by `id`, clean/raw frame and colour;
`chargeRimFrame` caches an 8-direction rim copy with the original silhouette
punched out (`destination-out`), so the cost of the rim does not grow with
charge. Both tint and rim caches are capped at 400 entries (oldest evicted),
and boss attack frame variants are precomputed once per sheet rather than
rebuilt on each draw. `drawChargeTint` composites the cached colour rim plus colour and white-hot
copies with `'lighter'`, using alpha weights from `chargeStateFor`; the big
orb (a radial gradient in the weapon colours) is drawn only when
`charge.orbSize > 0` (default 0 = off). Building charge grows colour alpha
from `.14` to `.48`, hot `.03` to `.16`, rim `.30` to `.62` and rim thickness
from `.6` to `1.9` source px (toned down from the earlier glow). Ready pulses
colour `.55–.65`, hot `.18–.28`, rim `.62–.72`, thickness `1.7–2.2` source px;
the last 2 s warn flash is hard 5 Hz: lit beat `colA 1`, `hotA .78`, rim `1`
at `3.2` source px, dark beat `colA .06`, `hotA .01`, rim `.02` at `.5`
source px. Fixed tuning constants `charge.glowOpacity`, `charge.glowStrength`,
`charge.edgeBrightness`, `charge.flashStrength` and `charge.tintColor` scale
these values. On the ready moment (`chg.readyFlash > 0`), `drawChargeTint`
adds a brief thick weapon-colour rim plus hot/colour copies on the sprite
using the same cached rim/tint frames and `'lighter'` compositing; the ready
pulse is weighted by `charge.readyFlash` and lasts `charge.readyFlashMs`
(default 220 ms, 0 disables it). It draws no ground circle or orb and adds no
transform, pose, scale or position change. Full-charge particles are spawned
from the player in the weapon colour (`charge.particles`, size, speed, count,
lifetime, colour) by `game.js`. It never replaces the sprite with a flat
silhouette and never changes pose, scale or position.

`tintRgba(hex, a)` is the private helper that turns a `#rrggbb` charge colour
and alpha into a canvas `rgba()` string for the optional orb gradient.

## 5. `IB.EnemyArt` (`js/enemyart.js`)

Stage foes and pickups, backed by `IB.EnemySpritesData` and
`assets/sprites/enemies/*.png`. Health-bar gradients are cached per canvas
context by foe kind/colour, and `liveAnim()` fills one scratch object per
call instead of allocating an animation wrapper per enemy per frame.

| Method | Notes |
|---|---|
| `drawEnemy(c, e, t)` | Animated foe with spawn-in, attack and flash. |
| `death(e)` / `clearDeaths()` / `drawDeaths(c)` | Death animation queue, cleared on run reset. |
| `drawPickup(c, k, t)` | Health pickup. |
| `ready()` / `state()` / `data` | Diagnostics for sprite loading. |

## 6. `IB.BossFx` (`js/fxart.js`)

Pixel-art boss FX strips and telegraph styles. `sheets`, `sheet(id)`,
`ready(id)`, `draw(...)`, `drawProjectile(c, p)`, `drawProjectileShadow(c, x, y, radius, alpha)`,
`drawRing(c, r, t)`,
`drawTelegraphUnder(c, tg)`, `drawTelegraphOver(c, tg)`,
`drawBursts(c, bursts)`, plus the round warmer: `warm(id, color)` builds one
tinted strip on demand, `prewarm(plan)` runs the queue one tint per task
after the images load, skips keys already cached, and for an array plan
releases and drops cached tints outside that plan (`width = height = 0`
before eviction). `prewarmStatus()` returns
`{ total, done, active, ready, cached, offPlan }`; `offPlan` counts tint keys
built on demand that were not in the active plan. Game boot warms round 0,
the upgrade screen warms the next round, and co-op guests sync the plan from
each snapshot. `sheets` includes the ten CC0 enemy shot strips (`spell_*` from
DevWizard's *Pixelart Spells*) plus `skarn_bone` (4 frames, 10×10) and
`skarn_skeleton` (9 frames, 50×50) from r0ar's *Skeleton Sprite*. `FALL_ART`
turns sky-rain strips head-first down (`fireball`, `spell_firebomb`, `spear`,
`lightning`, `darkbolt`); `TELL.rock.fall` and `TELL.judge.fall` map the rock
and judge tells to those strips while the circle marker and hit test are
unchanged. `drawProjectile` takes the shared shadow geometry from
`Core.projectileShadowSpec(r, age, seed)` and paints it with
`drawProjectileShadow(c, x, y, radius, alpha)`, which reuses one pre-rendered
64×64 shadow stamp (`projectileShadowStamp()`) instead of allocating a
gradient per shot. The additive glow gradient is cached per canvas context,
colour and radius (`projectileGlow()`). The sprite is lifted by `spec.lift`
along screen-up; facing follows the screen travel angle. Sky-rain `FALL_ART`
shots keep their down-travel rotation and get a falling shadow that grows as
they drop. `drawProjectile` uses `vr = sh.proj ? max(r, 15) : r` only for the
visual radius of real shot sprites; projectile hit radius stays `r`. Each draw returns a truthy value
when it drew, so the caller can fall back to vector art. `buildTint()` uses the named `STRONG_TINT`
table (`'#b45cff'`: 0.42 Syldr, `'#d62828'`: 0.18 Fáfnir) for the high-tone
white mix, so both boss families keep their hue in projectiles and bursts.

## 7. `IB.ArenaArt` (`js/arenaart.js`)

`buildAll()`, `drawBackdrop(c, arena, t)`, `drawGroundFx(c, arena, t)`,
`drawWeather(c, arena, t, opts)` (moving weather only) and
`drawWeatherGrade(c, arena)` (static vignette/horizon grade, called once per
arena by `Art.build()` to bake the overlay). Called from `IB.Art` with arena
index > 0. Arena 4 is THE STORM-HOWE: `buildStorm`, `stormLive`,
`stormStoneFx`, `weatherStorm`, `weatherStormGrade` and `stormCorner` draw
its bog floor, ward stones and storm weather. Live passes (`frozenLive`,
`drownedLive`, `doomLive`, `stormLive`, `drawWeather`, `drawGroundFx`) reuse
one radial gradient per shape, colour and size from a per-context
`WeakMap`/`Map` (`cachedGrad`/`radialGrad`). Moving glows `translate` the
context to their centre, and animated brightness uses `globalAlpha` with
fixed stops. Build-time paintings and the one-time `drawWeatherGrade` bake
keep their direct gradients; later live frames allocate no gradients.

## 8. `IB.BossArt` (`js/bossart.js`)

Named boss drawing functions: `vargr`, `mordred`, `ran`, `eirvig`,
`ironblood`. Used by the boss drawing code in `IB.Art`.

## 9. `IBNameFilter` (`js/namefilter.js`)

`window.IBNameFilter.isAllowed(raw)` → boolean. Normalises case, lookalike
characters and stretched letters and checks against the private blocked list.
`null`/`undefined` → `true`. The lists are not exported.

## 10. `IB.EnemySpritesData` (`js/enemysprites.js`)

Generated sprite metadata per foe id: `{ anims: { idle, move, attack, death },
hover, targetH, shadowR, id, sheet, cw, ch, ax, ay, s, frames, idleH }`.
Regenerate with `tools/build_enemy_sprites.py`.

## 10a. `IB.DiscordAuth` (`js/discord.js`)

Discord sign-in client (also a CommonJS export). `CLIENT_ID` is
`1587314860222324758`; empty hides the button. `WORKER_BASE` is
`https://ironblood-presence-qga9kt.freebuff.site`. No client secret or Discord
access token is kept client-side; the signed game session token returned by
`redeemCode` is kept in `localStorage` under `ironblood.discord.session` and
sent only on leaderboard POST requests.

| Export | Meaning |
|---|---|
| `CLIENT_ID` | Discord application Client ID from config; empty hides the button |
| `WORKER_BASE` | Presence Worker base URL |
| `isConfigured(clientId)` | True only for a numeric Discord id (`1–25` digits); default checks `CLIENT_ID` |
| `startUrl(workerBase, origin, nonce)` | Builds `<worker>/auth/discord/start?origin=...&nonce=...` or `''` for bad input |
| `parseAuthMessage(event, nonce, workerBase)` | Checks Worker origin, message type `ironblood-discord-auth`, matching nonce and code shape; returns `{ ok: true, code }` or `{ ok: false, error }` (`cancelled` or `failed`) |
| `redeemCode(workerBase, code, fetchFn, controller)` | `POST /auth/discord/session` as `text/plain` JSON `{ code }`; optional `AbortController` passes its signal to `fetchFn`; returns `{ id, username, token }` (the Worker-signed session token) or `null` |
| `createDiscordAuth(opts)` | Injectable popup client (`clientId`, `workerBase`, `fetchFn`, `openPopup`, `addListener`, `removeListener`, `timeoutMs`, `redeemTimeoutMs` default `8000`, `pollMs`); returns `signIn(origin)`, `cancel()`, `isPending()`. Messages with the wrong origin/nonce are ignored; timeout, closed popup or a timed-out code redemption returns `{ ok: false, error }` (`timeout` for sign-in, `failed` for the redeem timeout). A slow Worker code exchange aborts its fetch and clears the pending sign-in instead of hanging. |

Browser object `IB.DiscordAuth` adds `signIn()` using the page origin. The
game saves the verified user id as `discordId` beside `name` and passes the
username through the same `cleanPlayerName`/`nameAllowed` rules as typed names.
`applyDiscordSignIn` saves the session token with `writeDiscordToken` before it
changes state; if storage fails it keeps the typed name, sets an error status
(`Could not save the Discord session on this device. Free name entry still works.`)
and returns `false` without writing `save.discordId`.
Worker routes `/auth/discord/start`, `/auth/discord/callback` and
`/auth/discord/session` are documented in `presence/README.md`; they use state,
PKCE `S256`, scope `identify` only and D1 tables `discord_oauth_states` and
`discord_login_codes`. Sign-in start and session use a narrower origin list
than presence/leaderboard: only `https://campbellohlsen.github.io` and
localhost/127.0.0.1. Each login code stores and checks the issuing origin, so a
code issued to one origin cannot be redeemed or burned by another. The Worker secret names are `DISCORD_CLIENT_ID` and
`DISCORD_OAUTH2` (the Discord Client Secret); the session token is HMAC signed
with a key derived from `DISCORD_OAUTH2`.

## 11. `IB.Presence` (`js/presence.js`)

The main-menu online player count. `js/presence.js` can also be loaded with
`require()` in Node for its pure helpers and the injectable client.

| Export | Meaning |
|---|---|
| `ENDPOINT` | `https://ironblood-presence-qga9kt.freebuff.site/presence` |
| `HEARTBEAT_MS` | `5000` ms between heartbeats while the menu is visible |
| `HIDDEN_HEARTBEAT_MS` | `15000` ms between heartbeats during a run or in a hidden tab |
| `formatPresence(state, count)` | `online` with a whole number ≥ 0 → `"<n> playing now"`; `checking` → `"checking players..."`; anything else (including online with no usable count) → `"player count unavailable"`. |
| `parsePresenceResponse(data)` | Whole count from `{ count }` replies (0–1,000,000), or `null` for malformed, negative, non-number or absurd (`> 1,000,000`) replies. |
| `validSessionId(id)` | True for 8–64 characters of `A–Z a–z 0–9 _ -`. |
| `createPresence({ endpoint, heartbeatMs, hiddenHeartbeatMs, timeoutMs, fetch, onChange, sessionId, isActive })` | Injectable client returning `start()`, `stop()`, `refreshNow()`, `getState()` (`checking`/`online`/`offline`), `getCount()`, `getText()`, `getSessionId()`. `start()` sends immediately, schedules heartbeats (slower when `isActive()` is false, default: menu hidden or page hidden), refreshes on focus/pageshow/visible, and sends `{ id, leave: true }` on pagehide/stop. `stop()` aborts an in-flight heartbeat request and clears its timeout before sending the best-effort leave; a later `start()` is unaffected by the aborted beat's cleanup. `onChange` fires only when the label, state or number changes. |

Browser object `IB.Presence`: `start()`, `stop()`, `refreshNow()`, `state()`,
`count()`, `text()` plus the helpers above. Each beat is tied to a session
generation; stop/start invalidates in-flight replies so an old beat cannot
overwrite the new session's state or schedule extra heartbeats. On load it binds `#menuPresence`
and `#menuPresenceText`, sets `data-state` to `checking`, `online` or
`offline`, and changes the text only when the real service reply changes.
`game.js` `refreshPresence()` calls `IB.Presence.refreshNow()` from
`startGame()` and `showMenu()`. The worker (`presence/worker.js`) stores rows in
D1 `presence(id, last_seen)` (with a `last_seen` index), serves `POST
/presence` (heartbeat / leave; allowed game Origin required), `GET /presence`
(count) and CORS, ignores rows older than 20 s and deletes stale rows at most
every 30 s. Schema/cleanup state is kept per database (`WeakSet`/`WeakMap`),
request bodies are capped at 256 UTF-8 bytes: a declared oversized body is
refused before reading, and an undeclared body is read as a stream and its
reader cancelled as soon as the UTF-8 byte total passes the cap (so an
endless upload is never buffered); `TextEncoder` and a streaming
`TextDecoder` enforce the cap across split multi-byte characters. Responses
carry `nosniff`, and malformed database rows count as zero.
The Worker also creates two limit tables on first request:
`leaderboard_ips(ip, window_start, count)` and
`leaderboard_names(name, last_at)`. `presence/worker.js` exports `__test`
helpers for the Node tests (including `clientIp`,
`leaderboardLimitError`, `cleanupRateTables` and the limit constants).
`consumeIpQuota` is atomic: it runs guarded single-statement
`INSERT ... ON CONFLICT(ip) DO UPDATE ... WHERE` calls and checks
`meta.changes`, so parallel posts from one IP cannot all read the same count
and bypass the limit; expired, out-of-range or malformed rows are reset by a
second guarded statement, never a live row at the limit. The Worker source
and tests include this fix. The Worker and D1 schema are deployed on Freebuff
Sites **production** (`https://ironblood-presence-qga9kt.freebuff.site`) with
`PRESENCE_DB`; the source ensures six tables (including `runs.discord_id`) plus
the two indexes on first request and matches `presence/schema.sql`. On that
first request per database and isolate it also deletes rows whose `discord_id`
is NULL or blank, keeping every row with a real Discord id.

### Shared leaderboard client (`js/leaderboard.js`)

`IB.Leaderboard` (also a CommonJS export) exposes:

| Export | Meaning |
|---|---|
| `ENDPOINT` | `https://ironblood-presence-qga9kt.freebuff.site/leaderboard` |
| `mergeRuns(local, remote)` | Merge local and shared runs by `id` (shared wins duplicates), sorted score desc, newest `at` first, then `id`. Returns a new array. |
| `parseRunsResponse(data)` | Returns `data.runs` when it is an array, else `null`. |
| `fetchRuns(opts)` | `GET` the shared list (`no-store`, credentials omitted, 7 s timeout); rejects on HTTP/network/JSON errors. Known test runs are filtered out and local mode returns `[]` without network. |
| `submitRun(run, opts)` | `POST` a run as `text/plain` JSON; optional `opts.token` adds `Authorization: Bearer <token>`. Rejects invalid input, HTTP errors (`err.code` carries the Worker error, including `discord_sign_in_required`) or a reply without the saved run. In local mode it echoes the cleaned run without posting. |
| `BOARD_MODE_KEY` | localStorage key `ironblood.boardMode`; value `'local'` enables the opt-in local board. |
| `LOCAL_STATUS` | Status line text in local mode: `LOCAL BOARD · AUDIT MODE — NOT SHARED`. |
| `KNOWN_TEST_RUN_IDS`, `isKnownTestRun(runOrId)`, `filterTestRuns(list)` | Known audit/soak ids (`probe-` prefix or recorded test ids), predicate and list filter. |
| `isLocalMode(opts)` | True when `?board=local`, `window.IRONBLOOD_LOCAL_BOARD === true`, `window.IRONBLOOD_BOARD_MODE === 'local'` or localStorage `ironblood.boardMode === 'local'`; `opts.localMode` overrides. |

The Worker serves `GET /leaderboard` as `{ runs, limit: 500 }` and origin-checked
`POST /leaderboard`. POST requires a valid Worker-signed Discord session token
from `POST /auth/discord/session` in `Authorization: Bearer <token>`; without
one it returns HTTP 401 `{ "error": "discord_sign_in_required", "message":
"Sign in with Discord to post a score." }` before reading the body or limit
tables. POST bodies are streamed with the same cancellation above and capped
at 4096 UTF-8 bytes; run ids must match `^[A-Za-z0-9-]{4,48}$`, and names,
class, cycle, difficulty, score, bosses, party and time are sanitised/clamped
before upserting into `runs(id, name, cls, cycle, diff, score, bosses, party,
at, discord_id)`. The verified Discord id comes from the token and is stored
in `runs.discord_id`; it is never returned by GET or the POST reply. `GET`
only selects rows with a non-empty `discord_id`, and `rowHasDiscordLink`
checks the same rule in JS, so old or manually inserted unsigned rows never
show. Schema setup also purges unsigned rows while keeping all linked rows.
The POST reply is `{ ok: true, run, count }`, where `count` comes from one
`SELECT COUNT(*) AS n FROM runs WHERE discord_id IS NOT NULL AND
TRIM(discord_id) <> ''` query instead of reading and sanitising the whole
board. `GET` is public with CORS `*`.
Spam limits run after the origin, byte-cap and run-shape checks: each valid
run POST consumes one slot in a fixed 10-minute window of 10 per client IP
(`CF-Connecting-IP`, capped at 64 characters, fallback `unknown`), and each
cleaned player name has a 30-second submission cooldown keyed lowercase.
Over-limit posts return HTTP 429 `{ "error": "rate_limited" }` (IP window) or
`{ "error": "name_cooldown" }` (name cooldown). The name slot is reserved
atomically with a guarded `INSERT ... ON CONFLICT(name) DO UPDATE ... WHERE`
statement checked through `meta.changes`, so parallel posts from different IPs
cannot both claim one name. A run id is owned by its first Discord author:
attempting to overwrite another author's run (or an unsigned row) returns 403
`{ "error": "run_owned" }`, and the upsert itself only updates a row whose
`discord_id` matches the verified author. Re-posting your own run id with the
same cleaned name skips the name cooldown but still consumes an IP slot, so a
real retry can update its run at once. Stale rows in
`leaderboard_ips` and `leaderboard_names` are deleted at most every 60 s per
database (`WeakMap`); malformed stored limit rows reset to a fresh quota or
do not block the post. Accepted posts refresh the name timestamp after the run
upsert.

Run plausibility checks run after ownership (403 `run_owned`) and before the
spam limits; an impossible run is rejected with HTTP 422 and nothing is
stored or counted against the IP or name limits. The score cap
`scoreCapValue(cycle, partySize, bosses, diff)` comes from the game's own
balance tables (`KILL_BONUS`, boss and wave enemy health, difficulty and wave
multipliers, boon power). It mirrors `Core.stageWaveSpec`: every wave uses its
full opening, replacement and timed-reinforcement total, and every wave shape
(cycle, party size, wave index) matches the game's own numbers. The model
covers the most score a run can reach from its saved state (solo start at the
saved boss, or co-op from boss 1; failed or cleared boss stages; 3 waves × 30 ×
full foe health, 50 × boss health + 5 × kill bonus, plus the victory survivor
bonus 20 × remaining health), bounds health growth with `maxBoonPower`
(whetstone picks, carried boons and boon upgrades) and adds the
`SCORE_CAP_MARGIN` 1% rounding margin, rounds up and never exceeds the client
1e9 clamp. `runScoreCap` additionally applies the critical-hit and double-hit
ceiling `critCapMul(picks) = 1.5 × (3 + 0.5 × max(0, picks − 5))` before the
1% margin and the clamp, so valid crit-heavy runs are accepted. The base
crit-free `scoreCapValue` is checked against the 1e9 clamp: once it reaches
1e9, every possible score would pass, so that cycle cannot be verified.
Examples (10 bosses cleared): solo normal reaches 1e9 at cycle 49 (cycle 48 is
accepted), solo hard at cycle 38 (37 accepted), four-player hard at cycle 144
(143 accepted), solo easy at cycle 63 and four-player normal at cycle 185.
Such runs are refused with `cycle_too_high`; cycles with a verifiable base cap
below 1e9 are accepted as usual. Error codes returned with HTTP 422:
`cycle_too_high` (the base balance cap for the cycle has reached the score
clamp, so no score can be checked), `score_too_high` (score above
`runScoreCap` for the run's cycle, bosses, party size and difficulty),
`score_mismatch` (score below `minKillScore` for its bosses),
`time_mismatch` (run time before `MIN_RUN_AT_MS` = 2026-12-01 UTC or more than
5 minutes in the future; `runAtTime` no longer clamps future timestamps so
this check can see them), and `party_damage_mismatch` (co-op party damage
total outside `coopDamageRange` for the cleared stages and the failed or
cleared boss; both bounds use the same full wave totals). `GET /leaderboard`
applies the same checks to stored rows and hides any row that fails them. One
Discord account keeps at most `ACCOUNT_RUNS_MAX` (10) runs on the board: its
best run plus its newest nine other runs (`boardVisibleEntries`,
`accountBestIds`, `accountNewestIds`; the newest list skips the best ids, so
an account still has 10 visible runs when its best run is also its newest).
New posts are still accepted and stored, and older rows past the limit stay
hidden until they become the best or one of the newest nine again. GET scans
at most `LEADERBOARD_SCAN_MAX` (5000) linked rows before applying the limit
and returns the top 500. The plausibility and per-account helpers are exported
on `__test` (`runScoreCap`, `scoreCapValue`, `critCapMul`, `maxBoonPower`,
`minKillScore`, `runRejectError`, `coopDamageRange`, `boardVisibleEntries`,
`ACCOUNT_RUNS_MAX`, `LEADERBOARD_SCAN_MAX`, `SCORE_CAP_MARGIN`,
`MIN_RUN_AT_MS`, ...).

`POST /leaderboard/cleanup` requires `Authorization: Bearer
<env.LEADERBOARD_ADMIN_TOKEN>` and a JSON `{ "ids": [...] }` body (1–500
unique ids matching `^[A-Za-z0-9-]{4,48}$`, body up to 8192 UTF-8 bytes),
deletes only those ids in chunks of 100 and returns `{ ok: true, deleted,
count }`. Missing token = 503 `cleanup_disabled`, wrong token = 403
`forbidden`, bad body = 400 `bad_body`, `bad_json` or `bad_ids`, oversize = 413
`too_large`, other methods = 405 `method_not_allowed`; it is idempotent. The route is live in
production; cleanup of `presence/cleanup-round8.json` returned `{"ok":true,
"deleted":30,"count":2}`, and the schema-setup purge then removed the 2
unsigned rows (`WE WE`, `Sung Jin Woo`).

OAuth popup and error pages send a Content-Security-Policy with a per-response
nonce for both `script-src` and `style-src`; the inline `<style>` block carries
the same `nonce` attribute, so the styled popup renders under CSP without
`unsafe-inline`.

In `js/game.js`, a failed shared fetch clears the cached shared runs and shows
`SHARED LEDGER UNAVAILABLE — SHOWING SAVED RUNS ON THIS DEVICE`, so stale
online rows never sit under the offline label. A successful submit merges the
accepted run at once and then reloads the full shared list so other players'
runs and the real count appear even when the boot fetch was offline. Local `cleanRun` uses the same finite score clamp as the server (0 through 1e9).
Hostile shared-list replies are capped at 500 runs (`SHARED_RUNS_MAX`) by
`cleanSharedRuns`, `sharedBoardRows` and `addSharedRun` before any DOM row is
built; `js/presence.js` rejects counts above 1,000,000 so a hostile presence
reply shows the normal unavailable text instead of an absurd number.

Snapshot wire abuse limits in `js/game.js`: player lists are capped at 4, enemies
at 64, pickups at 24, telegraphs at 64, rings at 48, projectiles at 160, bursts
at 96, texts at 96, guest effects at 32 and trail points at 12 (`SNAP_*`
constants and `snapList`). Each connection has a per-second message budget
(`allowNetMessage`, 120/s host, 240/s guest) checked before state changes.
Guest message and effect maps use own-property lookups (`guestDataHandler`,
`guestFxHandler`), so prototype keys such as `__proto__`, `constructor` and
`toString` are ignored. `applySnapPlayerIdentity` cleans/caps guest names,
slots and boon lists; `applySnapPlayerMotion`, `applySnapPlayerDash`,
`applySnapPlayerCharge`, `applySnapPlayerBlock` and `applySnapPlayerAttack`
replace non-finite numbers with safe defaults and clamp coordinates to the
arena. The HUD's `#combatState` is a polite `role="status"` live region;
`#game` has `role="img"`, fallback text and `aria-describedby="arenaHelp"`.

## 12. `js/game.js` boundaries

`game.js` is the application shell. It exposes a few globals that debugging
and browser checks rely on:

| Global | Notes |
|---|---|
| `game` | Live state: `state`, `time`, `roundIndex`, `arena`, `cycle`, `score`, `difficulty`, `practice`, `paused`, `stageActive`, `stageTotal`, ... |
| `players`, `enemies`, `boss`, `telegraphs`, `rings`, `projectiles`, `pickups`, `particles`, `texts`, `bursts` | Active entity lists. |
| `save`, `writeSave()`, `loadSave()` | Save data (keys: `ironblood.save.v2`, `ironblood.best`, `ironblood.runs.v1`). `loadSave()` sets `saveDamaged` (or `saveFuture` / `saveFutureProtected` for a newer version) and shows `#saveWarning`; `writeSave()` writes `version: Core.SAVE_VERSION`, sets `saveWriteFailed` and updates `#menuStatus`/`#gameNotice`. Storage cleared in another tab is handled by `freshSaveAfterClear`/`handleExternalSaveCleared` with `saveCleared`; a corrupt save from another tab is handled by `handleExternalParseFailure`/`applyExternalDamagedSave`. `saveBoonHistory()` returns `false` without writing while `game.practice != null`, so practice replays keep their offers/picks in memory only and never change `save.boonsSeen`/`save.boonsPicked`. `saveSoloKeptPick()` and `saveSoloWavePick()` stop appending to `save.upgrades` at `Core.SAVE_UPGRADES_MAX` (500), matching what a reload keeps, while still advancing `save.highestBoss` and `save.wave` so caps never rewind progress. Reload checkpoints: a solo wave or boss picker writes `ironblood.pending-pick.v1` (`kind`, `round`, `wave`, `choices`, `cycle`, `score`, `kills`, `runTime`, `maxCombo`); after reload, PLAY calls `resumeSoloPendingPick()` when the checkpoint matches the saved cycle, round and wave, restoring the same three cards and run totals with `arenaIntroLast` set to the current arena so the entrance does not replay; the checkpoint clears once the choice applies, on a fresh saga, or at run end, and invalid or foreign checkpoints are removed. A finished run's shared post is written to `ironblood.pending-run.v1` before the request starts, retried once by `submitPendingEndRun()` on boot with the same run id, and cleared by a fresh run start. |
| `sharedRuns`, `sharedBoardState`, `sharedBoardRows()`, `refreshSharedBoard()`, `recordRun(entry)` | Shared online leaderboard state and actions: boot/open fetch, merged local+shared rows, and finished-run save plus POST. |
| `beginUpgradePhase()` | Opens the boon pick screen (used by tests). |
| `net` | Online transport state: `{ peer, conn, conns, mode, code, status, welcome, myId, retryTimer, timeoutTimer, closeTimers, lastSnapAt, lastFullSnapAt, structSig, lastInputAt, lastInputSig, lastInputSentAt, pvp, modeId, lastHostSeenAt, hiddenAt, ackSupported, lastAckedInputSeq, lastInputSentSeq, inputUnackedSince, pickerBeatAt, ... }`. `conns` is a `Map` keyed by peer id (entries also track `lastSeen` for the PvP and silent co-op guest timeouts and `guestHidden` for a hidden guest's cancel packet); `closeTimers` is a `Set` of pending delayed connection closes. `pvp` is true for every PvP mode; `modeId` is `'pve' | '1v1' | '2v2' | 'ffa'` and selects the mode rules and player count. |
| `hostSendSnapshot()`, `guestSendInput(force, cancel)`, `applySnapshot(s)`, `safeSpawnSlot(slot)` | Online send/receive entry points; `applySnapshot` validates `s`, `s.st` against `SNAPSHOT_SCREENS` and sanitises roster/board/end data before it reaches state or HTML; player slots go through `safeSpawnSlot` (0–3) in `createPlayer` and `applySnapPlayerIdentity`; snapshot numbers/colours/trails use `finiteOr`/`snapColor`, boss `chargeDir` requires an array and out-of-arena projectiles are dropped. `handleGuestData` and `dispatchHostMessage` catch handler errors so malformed packets fail quietly. `hostSendSnapshot` runs at most every `SNAP_MS` (50 ms), `guestSendInput` at most every `INPUT_MS` (50 ms) plus urgent taps/dashes. A second `cancel` argument adds `c: 1` to the input packet so the host clears the remote held charge without firing it. |
| `PVP_MODES`, `PVP_MODE_IDS`, `normalizePvpMode(id)`, `pvpModeId()`, `pvpModeInfo()` | PvP mode table and lookups (`1v1`, `ffa` = 1v1v1v1, `2v2`), with required player counts (2, 4, 4). Unknown ids fall back to `1v1`. |
| Mode screen status | `#modeStatus` (role `status`) shows join errors and missing-Peer host errors while `#multiplayer` is open (`setRoomOpenError` picks `#modeStatus` on the mode screen and `#menuStatus` only on the menu) and join errors focus `#modeJoinCode`; typing a room code clears the error. Opening Multiplayer focuses the first mode card, closing or Escape returns focus to `#multiplayerBtn`. Entering a lobby focuses Copy Link (host) or Leave (guest), and leaving the lobby returns focus to `#multiplayerBtn`. PvP disconnect/abandon text uses `duel` for 1v1 and `match` for 2v2/ffa. A guest leaving after a completed round keeps the result and disables REMATCH when the room is below its required count; active leaves send an abandoned snapshot to remaining guests. |
| `pvpRequiredPlayers()`, `maxPlayers()`, `lobbyStartAllowed(isHost, count)`, `pvpLobbyStatus(n, guest)` | PvP count gate: host start needs `net.status === 'ready'` and `count >= pvpRequiredPlayers()`; PvE returns true for the host. `pvpLobbyStatus` builds the plain waiting (`Waiting for players: n / N. Need k more to start.`) or full-room line. |
| `pvpOpen(modeId)`, `hostOpen()`, `openMultiplayer()`, `closeMultiplayer()` | Multiplayer mode-screen and room creation. `pvpOpen` sets `net.modeId` and `net.pvp = true`; `hostOpen` opens the PvE raid room (`modeId: 'pve'`). If `Peer` is missing, `setRoomOpenError()` reports to `#modeStatus` on the mode screen or `#menuStatus` on the menu without leaving the screen. None of these reset `save.class`, `save.name` or the skin; `armJoinClassPicker()` presets `save.class` and enables confirm immediately. |
| `pvpTeamFor(p)`, `pvpSameTeam(a, b)`, `pvpValidTargets(p)`, `pvpMeleeHit(p, a)`, `pvpCheckRoundEnd(p, fallen)` | 2v2 teams are slots 0/1 (TEAM A) and 2/3 (TEAM B); `pvpValidTargets` and `pvpMeleeHit` exclude teammates (no friendly fire), and ffa makes every other living player a rival. `pvpCheckRoundEnd` ends ffa/1v1 on the last Viking standing and 2v2 when no enemy-team Viking is alive. |
| `startPvpMatch()`, `duelRematch()`, `showDuelEnd(info, guest)` | Host PvP round start (repeats the count gate), rematch request/start and the duel result overlay (`#duelEnd`). `showDuelEnd` never records runs or touches the save saga; `pvpLocalWon()` handles 2v2 team wins. |
| `SOLO_RUN_LOCK`, `withSoloRunLock(start)`, `releaseSoloRunLock()` | Browser Web Locks key `ironblood-solo-run`: a saved solo run has one owning tab. `withSoloRunLock` requests the lock with `{ ifAvailable: true }`; a busy lock calls `showSoloRunLockBusy()` and does not start. Practice runs, host lobby starts and browsers without Web Locks call `start` directly. `endGame()` and `goToMenu()` release the lock; closing or reloading the tab releases it automatically. |

End/UI helpers: `refreshPresence()` refreshes the main-menu online count;
`setBtnText(btn, labelEl, text)` writes only a button's
`.btn-label` span so its inline `.btn-ico` icon survives dynamic labels
(`startBtnLabel`, `againBtnLabel`, `quitBtnLabel`, `lbBackLabel`,
`leaveEndLabel`). `#end .end-card` holds `.end-scroll` (scrolling body) plus a
pinned `.end-actions` footer (`againBtn`, `endMenuBtn`, `endHint`,
`leaveEndBtn`); `#leaderboard .board-card` holds `.board-scroll` plus pinned
`.lb-actions` (`lbBackBtn`, `lbSummaryBtn`). Both scroll areas reset to the top
when opened. `renderRunBoard()` paints the first 40 rows and
`onLeaderboardScroll()` appends the next 40 rows when the board is within 1.5
viewports of the bottom, so all up to 500 rows stay reachable without one
long task; `paintSharedBoard()` keeps the loaded row count and scroll position
on refresh. Opening the board focuses `#lbRows` with `preventScroll` (or
`#lbBackBtn` when empty), and `closeLeaderboard()` restores focus to
`#leaderboardBtn`. `showEndScreen(info, guest)` keeps `endMenuBtn` visible for every
non-guest, hides it for guests and shows `leaveEndBtn` (`LEAVE THE RAID` or
`CLOSE THE LONGHOUSE`). `IB.Art` / `IB.Draw` also export `chargeStateFor`;
`art.js`'s `spawnSkarn` uses `skarn_skeleton` and `skarn_bone` with the old
vector shapes as fallback.

Internal helpers added in the 2026-12-27 pass (not exported, used by the
globals above; stable for browser checks): `safeSend(conn, msg)` and
`sendGuest(msg)` (the only places that call `conn.send`), `closeConnSoon(conn, ms)`
and `clearCloseTimers()`, `applyFreshSaga()`, `hideBoonHud()`, `hasOpenGuest()`,
`guestCanSend()`, `guestUpdateAim()`, `buildGuestInput()`, `guestInputDue()`,
`applySnapshotMeta/Players/Boss/Enemies/Pickups/Telegraphs/Rings/Projectiles/Bursts/Texts/Events/Screen`,
`findReusableSnapEnemy()`, `snapList()`, `HOST_HANDLERS` (join is handled first;
`in`, `pick`, `name`, `class`, `bye`, `rematch` map to `hostHandleInput/Pick/Name/Class/Bye/Rematch`),
`SNAPSHOT_SCREENS` (`lobby`, `playing`, `upgrade`, `paused`, `ended`),
`finiteOr(v, fallback)`, `sanitizeBoardRow(r)`, `sanitizeBoard(b)`
(`sanitizeBoardRow` cleans names with `Core.cleanPlayerName`, and `endCopyText`
strips the same bidi/zero-width format controls as names),
`sanitizeRoster(list)`, `sanitizeEndInfo(info)` (guest wire sanitising,
including `Core.safeColor` for every colour sink), `hostHandleBye()` closes the
host connection after teardown, `onGuestConnClosed()` and the silent-host
branch of `netTick()` call `destroyPeer()` when a duel host leaves, and
guest combat timers only advance inside `if (game.state === 'playing')`,
`refreshLobbyStatus()`, `runRowHtml()`, `runNameCell()`, `runPartyClasses()`,
`runPartyHtml()`, `nameDraftAllowed()`, `syncNameFields()`, `applyLocalName()`,
`updateGuestRoster()`, `publishLobbyClass()`, `replaceStaleConn()`, and
`bindVolumeSave()` (renamed from the old duplicate `initVolumeControls`).
Round-9 helpers: `isPvpHostSilent()`, `isCoopHostSilent()`,
`handleCoopHostLost()`, `refreshHostPeerSeen()`, `showGuestPause()`,
`hideAllOverlays()`, `applyExternalDamagedSave()` and
`handleExternalParseFailure()`; `registerHostConn()` now hands a same-peer
closing link to `replaceStaleConn()` and installs the fresh entry.
Round-10 helpers: `clearPlayerHeldInput()`, `clearPartyHeldInput()`,
`flushGuestNeutralInput()`, `noteVisibleWake()`, `onWindowFocus()`,
`flushPendingNameSave()` and `onPageShow()`; `guestSendInput()` accepts the
`cancel` flag and `hostHandleInput()` clears a cancelled guest without
attacking.
Round-13 helpers: `hostFrameSimulation(dt)` runs fixed 1/60 s host steps only
while `game.state === 'playing'`, resets its accumulator on menu, upgrade,
paused and ended frames, caps a playing frame at five steps, and syncs the HUD
on playing, paused and ended frames; `joyStart`/`joyMove`/`joyEnd` keep the
first joystick pointer as the only owner (stray moves, a second pointer down
and moves after release are ignored).
Round-14 helpers: `STALL_FRAME_S = 1` and `noteLongFrameStall(rawDt, now)` run
first in `frame(now)`: a frame gap over 1 s is a stall. Round 16 sets the
threshold to 1 s so steady 2/3/5/10 FPS and a 0.5-1 s frame pattern count full
real time; longer gaps count at most 1 s of active time and skip only the
stalled excess (`missedMs = (rawDt - STALL_FRAME_S) * 1000`), so repeated
multi-second stalls cannot hold deadlines or silence timeouts forever. For a host it adds
`missedMs` to `game.upgradeAt` while the picker is open and shifts peer clocks
with `shiftHostPeerSeen(missedMs)`; a stalled guest shifts `lastHostSeenAt` and
any pending `inputUnackedSince` with `shiftGuestStallClock(missedMs, now)` and
sets `pickerBeatAt` to `now`; an open picker holds its lock clock at
`now - STALL_FRAME_S * 1000` so the active part of the frame still counts.
`refreshHostPeerSeen(now)` still accepts an optional clock for pause/lobby
refreshes. `noteVisibleWake()` resyncs `lastFrame` after shifting hidden time so
the same gap is not counted twice. `paintSharedBoard()` calls
`renderVictoryLedger(sharedBoardRows(), true)` when the open board is the
victory ledger. Round-15 UI helper: `restoreDialogFocusSoon(back)` queues one
next-task focus fallback when a dialog closed by keydown loses focus to BODY;
`hideControlsIntro(mark)` uses it so Escape on HOW TO FIGHT returns focus to
the trigger while still focusing immediately on click.
Round-16 helpers: `scoreFitScale(txt)` returns `min(1, 7.5 / txt.length)` and
`syncHudScores()` stores it in `--score-scale` on the score number and in
`--best-scale` on the BEST number, used by both desktop and phone
`.hud-score-plate .score-num` and `.best-row .best-val` font-size rules so
7+ digit totals and long best scores stay inside the fixed plate without
pushing the cycle or difficulty chip past its edge. `#upgrade .upgrade-name` and
`#upgrade .upgrade-plate-detail` use `white-space: normal; overflow-wrap:
anywhere` (with `text-overflow: clip`) so long boon names and plate details
wrap instead of overlapping the stats plate or clipping on phone.
Round-17 helpers: `PENDING_PICK_KEY = 'ironblood.pending-pick.v1'`, `clearPendingPick()`, `cleanPendingPickChoice()`, `cleanPendingPickChoices()`, `pendingPickNumber()`, `pendingPickNumbers()`, `pendingPickObject()`, `pendingPickKind()`, `pendingPickMatchesSave()`, `normalizePendingPick()`, `storePendingPick()`, `rememberSoloPicker()`, `readPendingPick()` and `resumeSoloPendingPick()` checkpoint and restore solo pickers; `beginUpgradePhase()` calls `rememberSoloPicker()`. `PENDING_RUN_KEY = 'ironblood.pending-run.v1'`, `readStoredPendingRun()`, `writeStoredPendingRun()` and `setPendingEndRun()` write the waiting shared post ahead of the request, and `submitRemoteRun()`/`submitPendingEndRun()` retry it. `rescaleBossForParty()` calls `checkPhase(boss)` after health is updated.
Round-3 helpers: `soloRunLockAvailable()`, `soloRunLockNeeded()`, `showSoloRunLockBusy()`, `beginHeldSoloRun(resolve, start)`, `modalDialogEl()`, `modalFocusableItems(dialog)`, `modalTabTarget(dialog, active, items, backwards)` and `handleModalTabKey(e)` (the first `KEY_GUARDS` entry; it traps Tab and Shift+Tab inside `controlsIntro`, `quitConfirm` and `endRunConfirm`). `js/discord.js` adds `REDEEM_TIMEOUT_MS` (8000), `redeemRequestInit()`, `redeemResponseOk()`, `redeemPayloadOk()` and `redeemWithTimeout()`. Worker and Discord username cleaning strip the same bidi/zero-width ranges as `Core.cleanPlayerName`.
Each has a one-line JSDoc block. The 2026-12-28 audit round 2 split the
remaining high-decision functions into named internal helpers (for example
`endScreenCopy` / `victoryEndCopy` / `defeatEndCopy`, `applySnapPlayerBoons`,
`spawnSkarnSkeleton` / `spawnSkarnBones`, `weaponAttackPose`, the telegraph
shape helpers, and the Worker limit helpers above); public globals, save keys
and wire formats are unchanged.

### Co-op wire format

Host → guest snapshot built by `buildSnapshot()`:

| Field | Meaning |
|---|---|
| `st, t, ri, sc, be, nb, ki, co, ct, mc, rt` | state, time, round index, score, best, new-best flag, kills, combo, combo timer, max combo, run time |
| `shake, rf, bf` | screen shake, red flash, block flash |
| `cy, ar, pr, df` | cycle, arena, practice index (`-1` = none), difficulty id |
| `sg` | stage block `{ a: active, tot, kil, cl: clear timer, wv: wave (0 normal, 1 hard, 2 final) }`; `wv` drives foe stats, while the pre-boss wave HUD/popups are hidden on every screen |
| `fo, pk, ps` | stage foes (`snapEnemy`), pickups (`snapPickup`), players (`snapPlayer`, including `sq` last accepted input sequence) |
| `b` | boss (`snapBoss`) or `null`; includes `tf` (transformation toggle 1/0) and `im` (immune during the 50% transformation window 1/0) |
| `tg, rg, pj` | telegraphs (`snapTelegraph`), rings (`snapRing`), projectiles (`snapProjectile`) |
| `bs, tx` | bursts (`snapBurst`), floating text (`snapText`) |
| `bn` | banner `{ ty, k, ti, sb, a, d }` or `null` |
| `fb, ro, en` | leaderboard rows (upgrade phase), lobby roster, end-run info |
| `fx` | queued guest→host→guest one-shot effects |
| `ai, aif` | arena spawn entrance active flag (`1`/`0`) and current frame `0..39`; the guest holds local input and draws the same frame until the host clears it |

`snapPlayer` carries the charge state for every screen: `cg` (charging), `cgt`
(charge time), `chd` (hold delay timer), `crt` (ready-window timer, 0–4 s) and
`cex` (expired-hold flag). `applySnapshotPlayers()` copies them onto the remote
player so the same tint, warning flash, expiry and normal-stance return show in
co-op and PvP.

Guest → host messages: `join` (name, class, boon history `bs`/`bp`), input packets
(movement, aim, attack/charge/block, dash, and the optional round-10 `c: 1`
cancel flag), `pick`, `name`, `class`, `bye`
and PvP `rematch`, plus one-shot effects. The host clamps and validates every
value. Host → guest control messages: `welcome` (`id`, `slot`, `code`, `name`,
`cl`, `df`, `pv` where `pv: 1` marks a PvP mode, `md` with the room
mode, and `ak: 1` for input-ack support), `full` (`pv`, `md`), `busy` (PvP match in progress), `namebad` and
`snap`.

PvP deltas: the welcome's `pv: 1` keeps the solo saga and sets `net.modeId`
from `md`; `startPvpMatch()` resets fighters to class base stats, spawns 1v1
apart in arena A (`ARENA.cx ± 190`) and 2v2/ffa in the four team-side spots,
with no boons/hazards, and the host runs `updatePlayer` for all of them.
`pvpTeamFor` pairs slots 0/1 as TEAM A and 2/3 as TEAM B; `pvpValidTargets`
and `pvpMeleeHit()` skip teammates (no friendly fire) and use
`Core.floorMeleeHits` / `hurtPlayer()` block/armor/parry rules. `pvpCheckRoundEnd()`
ends ffa/1v1 on the last Viking standing and 2v2 when a whole team falls;
`endPvpRound()` sends `en` with `{ pvp: true, winnerId, winnerName, loserId,
loserName, winnerTeam }` (`winnerTeam` only in 2v2). A dropped rival triggers
the `abandoned` form of `en` on the host or the `THE HOST LEFT` overlay on
the guest. The guest sanitizer keeps exactly the duel fields `{ pvp,
abandoned, silent, title, text, winnerId, loserId, winnerName, loserName,
winnerTeam }` (empty `title` unless the host sent one, so the abandoned
fallback stays `DUEL ENDED`), and no raid end fields (`victory`, `board`,
`party`, `runId`, `score`) enter a duel result; raid results are sanitized
separately with `pvp: false` and no duel fields. PvP results never call
`recordEndRun`, `saveBest`, `resetSagaProgress` or `applyFreshSaga`.

Sending rates and omission rules:

- `buildSnapshot(full)` omits empty effect lists (`fo, pk, tg, rg, pj, bs, tx`,
  `fx`). `up` (boons), `pk` (picks) and `uc` (upgrade choices) are included
  only on full snapshots. `applySnapshot()` keeps the current value when a
  field is omitted; an explicit `null` clears it (`applySnapshot` uses a
  `hasOwnProperty` check for `uc`).
- `hostSendSnapshot()` compares `structSigNow()` (state, players, boons,
  picks) with the last full snapshot using
  `IB.Core.needsFullSnapshot(structSigBuf, net.structSig, now, net.lastFullSnapAt, FULL_SNAP_MS)`
  (`FULL_SNAP_MS = 1000`). On a change, or at least once every 1000 ms, it
  sends a full snapshot; otherwise it sends a compact one. The host sends
  snapshots at most once per `SNAP_MS` (50 ms, 20 Hz) and never from the
  draw loop. `hostSendSnapshot()` calls `hasOpenGuest()` first and skips the
  build when no guest connection is open.
- `guestSendInput()` sends urgent taps and dashes at once. Hidden/blurred
  guests also force one neutral cancel packet (`c: 1`) at once. Changed held
  input is capped at one packet per `INPUT_MS` (50 ms, 20 Hz), with a 5 Hz
  heartbeat (200 ms) so the host does not drift. A repeated unchanged input
  is not sent: `Core.inputSignature(msg)` decides whether the held packet
  changed. `guestUpdateAim()` handles mouse / auto aim and `buildGuestInput()`
  builds the packet; `c` is added only for a cancel packet.
- Guest snapshots reuse memory without changing the wire format:
  `applySnapshotPlayers()` swaps two buffers (`snapPlayerBufs`) and reuses
  player objects and their `dashDir`; `applySnapshotBoss()` reuses the boss
  object while key, cycle, party size and difficulty match;
  `applySnapshotEnemies()` swaps two buffers (`snapEnemyBufs`) and reuses an
  enemy with the same id and kind. Pickups, telegraphs, rings, projectiles,
  bursts and texts each use two swap buffers plus a free pool
  (`snapPickupBufs`/`snapPickupFree`, `snapTelegraphBufs`/`snapTelegraphFree`,
  `snapRingBufs`/`snapRingFree`, `snapProjectileBufs`/`snapProjectileFree`,
  `snapBurstBufs`/`snapBurstFree`, `snapTextBufs`/`snapTextFree`, and
  `snapTrailPointFree` for projectile trail points). `takeSnapItem` reuses a
  pooled wrapper or creates one only on first use; `releaseSnapTail` returns
  the unused tail to the pool so live lengths and pool sizes stay bounded.
  Reused rings clear `hitIds` in place, and line telegraphs keep one
  `lineDir` object across shape flips. Missing lists count as empty
  (`snapList`), a bad `dd` falls back to `[0, 0]`, a bad projectile `tr` to an
  empty trail, and a missing `uc` keeps the previous upgrade choices.
  Every reused snapshot record is overwritten only with sanitised values:
  `finiteOr` for numbers, `snapColor` for colours (it falls back without
  `Core`), finite trail points capped by the trail pool, boss `chargeDir`
  only from an array, and players/enemies clamp spawn slots and seeds.
  Projectiles outside the arena are dropped. `SNAPSHOT_SCREENS` maps `st` to
  the lobby / playing / upgrade / paused / ended handler.
- Delayed connection closes (160 ms for a full room, 220 ms for a refused
  name) are tracked in `net.closeTimers` via `closeConnSoon()` and cleared by
  `destroyPeer()` through `clearCloseTimers()`. Every send goes through
  `safeSend()` or `sendGuest()`.
- The co-op lobby name field is `#lobbyName` with error line
  `#lobbyNameError`. Host `join`, `name` and `class` handlers and the guest
  flows all use `IB.Core.resolvePlayerName(raw, fallback, isAllowed)`; the
  last accepted name is stored in `save.name` (`ironblood.save.v2`). A
  refused name shows `NAME_REJECT_MSG` and leaves the save and class as they
  were.
- Run records in `ironblood.runs.v1` carry an optional `party` array of
  `{ name, cls, dmg }` (host co-op runs with two or more players only). Old
  records without `party` are solo entries and render the same as before.
  `cleanRun()` rebuilds `party` with `IB.Core.cleanParty()`.

Snapshot versioning: fields are only added, never renamed without updating
`applySnapshot()`, `buildSnapshot()` and this table.


## 13. `IB.Tune` (`js/settings.js`)

`js/settings.js` defines the frozen 55-key `IB.Tune` table. Values are the
approved defaults (charge effects, marker/shadow colours, effect colours and
sizes, projectile height/shadow/speed/size, camera/scene, speeds and spawn
timing); the table is read-only, nothing in the file reads or writes storage,
and there is no settings session or override registry. `tuneNum`, `tuneOn`,
`tuneColor` and `tuneAuto` read the constants and fall back to defaults when
`IB.Tune` is not loaded.

Boss transformations are always on. `bossTfActive(b)` is phase 2 for a live
boss and `bossTfImmune(b)` is true from the pending 50% trigger until the rage
cast ends (never while dying). `snapBoss` still sends `tf: 1` for wire
compatibility and sends `im: bossTfImmune(b) ? 1 : 0`;
`applySnapshotBossFields` ignores the legacy `sb.tf` flag and sets
`b.tfImmune = sb.im === 1` (missing `im` is not immune). Guests mirror the host
state and never run boss hit or kill code locally. `js/bosstransform.js` draws
calm `drawBack` overlays before and `drawFront` overlays after the boss body,
and `tintSprite` applies a subtle tint (0.12–0.16 wash for the nine non-Syldr
bosses; Syldr's Ashen Veil reference is unchanged) only when `phase === 2` and
not dying. The overlays use soft glows, mist, smoke, bubbles, ribbons,
feathers and drifting motes; no `hotLine` cracks, `lightning()` bolts, chain
links or crystal spikes are drawn. Each of the ten bosses has its own thematic
calm design, and the overlays never change hit areas, timing or ground markers.
Every radial and linear gradient is built once per canvas context in a 64-key
bounded cache (`cachedGradient`, shared by the glow, mist, halo, orb/core and
ember/shaft/veil/wave stores) and reused under translate/scale/transform with
`globalAlpha`; Rán's cached unit wave gradient is rotated and scaled along each
ribbon's moving endpoints. Warm frames therefore allocate zero radial and
linear gradients for every boss and for all ten overlays drawn on one shared
canvas context. The 48-frame tint canvas cache (`tintCache`) refreshes hits to
true LRU order and zeroes evicted canvases. Gradient caches refresh hits only
when full, and a failed gradient build restores the saved canvas state in
`finally`.

50% transformation balance constants live together near the boss tuning in
`js/game.js`: `BOSS_TRANSFORM_TAKEN_MUL = 0.75` (damage the transformed boss
takes), `BOSS_TRANSFORM_DMG_MUL = 1.15` (damage the transformed boss deals)
and `BOSS_TRANSFORM_SPEED_MUL = 1.06` (chase speed only). `bossTfActive(b)`
is phase 2; `bossTfImmune(b)` is true from the pending 50% trigger until the
rage cast ends (never while dying). `bossTransformDamage(b, raw)` is the single
damage-taken choke point for melee, charged hits, boons and any damage over
time: immune hits return 0, transformed hits use 0.75× rounded down to at
least 1, and phase-1 hits clamp at `floor(maxHp * .5)` so a trigger-frame burst
cannot skip or kill through the transformation. `hitBossWithMelee()` blocks
immune hits with only the `IMMUNE` floating cue (`tfImmune` guest fx), no
health, score, combo or damage-number change. `bossTransformOutMul(b)` feeds
`bd()`, and `idleBossSpeed()` applies the 1.06× chase speed; cast times,
attack tells, recovery windows and ground markers are untouched.
`tests/boss-phase2-balance.test.cjs` also guards the calm overlay style: the
module contains no `hotLine`, `lightning`, chain, crystal or crack drawing,
keeps the nine non-Syldr tints at 0.2 wash or below, keeps Fáfnir in red tones,
and leaves Syldr's reference overlay and tint intact. `js/art.js` draws
`TRANSFORMING / IMMUNE TO DAMAGE` via `drawTransformShield()` /
`drawBossImmuneLabel()` while `b.tfImmune` is set. Tests live in
`tests/boss-phase2-balance.test.cjs`.

## 14. Round 19 passive boons, glass map and fringe constants

- `IB.Core.PASSIVE_BOONS`, `PASSIVE_BOON_IDS`, `passiveBoonIs(id)`, `passiveBoonBase(id)`, `passiveBoonStats(id, stack)`, `passiveBoonStacks(list)`: the eight class-only passive boons (`skaldsEdge`, `whirlingSteel`, `gungnirsShade`, `spearGrove`, `dancingAxe`, `emberAxeRing`, `fenrirsFang`, `stompShockwave`), their class, type, fx strip, colour, flavour, base stats and stack formulas. `BOON_POOLS[class].own` has weight 3 for each own passive and no passive appears in another class or in `common`.
- `js/game.js`: `statsFor(...)` returns `passiveProjectile`, `passiveZone` and `passiveStacks`; `passiveOptionHtml`, `passiveNameHtml`, `passiveNowLineHtml`, `passiveUpgradeOptionHtml`, `trialNumeral` build passive picker/boss cards. `passiveProjectiles` / `passiveZones` are fixed pools, snapshotted as `s.pp` (`x,y,an,fx,c,tn,a,sd,r,id`) and `s.pz` (`o,id,x,y,r,pu`); guest views apply them via `applySnapshotPassiveProjectiles` / `applySnapshotPassiveZones`. `PASSIVE_PROJ_MAX = 32`, `PASSIVE_ZONE_MAX = 8`, `PASSIVE_HIT_R = 16`, `PASSIVE_DRAW_LIFT = 52`, `PASSIVE_ZONE_GY = 0.40`.
- `js/art.js`: `drawPassiveZone(c, z, t)` draws the floor ring, dark interior tint, 0.40 ellipse and theme marks (`passiveZoneBladeMarks`, `passiveZoneSpearMarks`, `passiveZoneAxeMarks`, `passiveZoneCrackMarks`); reduced motion forces `pulse = 0` and static marks.
- `js/fxart.js`: `drawPassiveProjectile(c, p)` draws the real 32x32 strip nearest-neighbour with optional cached `tint` palette map; no glow, trail or extra shape.
- `js/audio.js`: three SFX entries `passiveFire` (`swing.mp3`, quiet), `passiveTick` (`menuClick.mp3`), `passiveHit` (`enemyHit.mp3`), routed through `Sound.sfx` and the normal volume settings.
- CRT glass: `GLASS_K = GLASS_K4 = 0.008`, `GLASS_RADIUS = 40`, `GLASS_BEZEL = 4`, `GLASS_MAP_W = 640`, `GLASS_MAP_H = 360`, `GLASS_MAP_RANGE = 64`, `glassMapScale(scaleX, scaleY) = max(0.25, min(2, max(scaleX, scaleY)))`. `updateGlassPost()` writes the displacement map data URL and sets the SVG `scale` to `(64 * glassMapScale).toFixed(3)` (`64.000` at 1280x720, `42.188` at 844x390, `128.000` at 2560x1440).
- Chromatic aberration: `FRINGE_MAX_SPLIT = 0.00075` (0.075% of viewport width), SVG scales `±0.96` at 1280 wide, `±0.63` at 844, reduced motion halves the split (`±0.48` at 1280) with the 0.25 minimum clamp; `fringeReducedMotion`, `fringeSplitScale`, `fringeMapDataUrl`, `updateFringeFilter` and `bindFringeReducedMotionListener` keep it edge-only, zero at centre and always-on while the existing FRINGE toggle stays unchanged.

## 15. Round 20 fonts, muted blood, boss card, wave scaling and knockback cancels

- **Fonts:** `PIXEL_FONT = '"VT323", "Courier New", monospace'` is used by every `c.font` assignment in `js/art.js`; `style.css` sets `--display`, `--serif` and `--cond` to the same stack, every `font-family` resolves through those variables, and `button, input, select, textarea` inherit `var(--cond)`. `index.html` has no Google Fonts links and `assets/fonts/` contains only `VT323-Regular.ttf`.
- **Muted blood:** `Art.BLOOD_SPLAT_PAL` holds the exact foe/player (`#2b0b0a`, `#461210`, `#5c1714`, `#6f1d18`, `#83261f`, `#93352b`) and boss (`#1f0807`, `#34100e`, `#461512`, `#551a16`, `#66211b`, `#762b23`) palettes. `BLOOD_COL` in `js/game.js` holds mid-air drops: player `['#7a1e19','#8f2e24','#661813']`, foe `['#7a1e19','#8a2820','#5c1512']`, boss `['#5a1714','#6a1f1a','#46110f']`; big 6 px drops use `rgba(160,78,60,.45)` for the top-left corner cell.
- **Ground blood cache:** `bloodMarkSprite(s)` stamps a mark once into a cached `OffscreenCanvas`/canvas stored on the pool slot (`s._bloodSprite`) keyed by seed/radius/angle/kind/x/y and records the opaque ink rectangle (`bloodInkRect`); the sprite is sized to the pixel body plus outer satellite specks (`max(R*1.9+8, R*2.96+2)` wide and `max(R*1.9+8, R*4.07+2)` tall in 3 px cells) so large and boss splats are not clipped. `groundBloodRedraw(lc, pool)` clears the 427x240 floor buffer and blits only each sprite's ink rectangle with `groundBloodAlpha(s)`; `bloodSpriteSurface` reuses the slot canvas across reuses. `drawGroundBlood` invalidates from `GROUND_BLOOD_STATE.rev` (incremented on clear, landing, expiry and fade-band change) plus the arena index. Pool limits are unchanged (`GROUND_BLOOD_MAX = 80`, `BLOOD_MAX = 160`).
- **Pixel boss card:** `drawBossIntroCard(c, banner)` is a 1280x180 layer drawn at the banner origin, cached by `bossBannerCache` when an OffscreenCanvas is available, and is used only when `banner.type === 'intro' && /^BOSS /.test(banner.kicker)`. `drawBossBand` paints the level ragged band from y158 to y334 (columns cut by 4/8 px top/bottom teeth, 4 px black shadow strip below), a broken 4 px `rgba(150,121,74,.75)` line at y166, a 4 px `#b5382c` line at y322 and a `#8f1418` strip to the cut bottom; `drawBossKicker` draws the 32 px kicker at y186, `drawBossDiamonds` draws 4x4/8x4/4x4 diamonds offset by `kickerWidth/2 + 26 + 4`, `bossTitleLayout` fits the title to 1200 px at 112 px down to 24 px in 4 px steps, `drawBossTitle` centres it at y234 with `#3a0c0a` 4 px drop shadow, `#050303` outline and `#f1e5cb` fill, `drawBossDivider` draws the `#8f1418`/`#b5382c` rule with gold block at y280, and `drawBossSubtitle` draws 30 px `#c4b392` text at y304. Non-boss banners keep `drawBannerCloth` and the cloth tilt with VT323 text.
- **Wave progression:** `Core.STAGE_LIVE_CAP_MAX = 15`, `Core.STAGE_BOSS_MAX = 10`, `Core.stageBossIndex(index)`, `Core.stageLiveCap(bossIndex) = min(15, 6 + bossIndex)`, `Core.stageWaveTotal(cycle, partySize, wave, bossIndex) = min(32, min(32, 12 + 4*wave + cycleBonus + partyBonus) + bossIndex)`, `Core.stageWaveOpening(cycle, partySize, wave, bossIndex) = min(liveCap, 3 + wave + extra + floor(bossIndex/2))`; `Core.stageWaveSpec(cycle, partySize, wave, bossIndex)` returns `boss` and `liveCap` beside the existing fields. Each defeated boss adds exactly one enemy to every later wave until the cap of 32 (audit round 22 corrected the earlier exponential formula and live cap of 24). `js/game.js` passes the current stage boss index at every call site and `stageLiveCapNow()` clamps all live caps. A solo save resumed on wave 1 or 2 queues `save.wave` in `game.pendingStageWave` while the opening arena entrance blocks spawning; `releaseArenaEntranceSpawns()` consumes it with `beginStageWave(saved)` so the saved wave starts when the entrance ends (wave 3 goes straight to `beginBossFight()`; reset/start/boss/clear paths clear the queue, `enterEndState()` clears the queue and arena entrance when a run ends, and `resetPvpRoundState()` clears both when a duel round starts).
- **Knockback cancel:** enemy melee telegraphs from `addGroundHit` are stored on `e.attackTg`; `isBossKnockbackTarget(target, isBoss)` excludes bosses; `cancelEnemyAttackOnKnockback(target, st)` marks a live windup/recover telegraph dead, clears `e.attackTg`, sets the enemy to idle with `staggerT >= 0.22` (`0.28` with `knockStagger`) and resets `cd` to the short `0.55` s cancel cooldown (not the rest of its windup+recover cycle); `applyKnockbackStagger(target, st, isBoss)` calls it for non-boss foes. `hitEnemyWithMelee` applies melee knockback before `applyEnemyStagger`; passive knockback uses the same helper. The host hit path applies it in co-op; PvP has no regular stage foes, so there is no enemy windup to cancel in a duel. Regular hits never cancel, stagger or freeze a running boss attack: damage, damage numbers, hit sparks and screen shake land while the boss phase and its telegraphs continue; bosses have no hit flash overlay in phase 1 or phase 2, while regular stage foes keep their hit flash. Only boss death clears pending projectiles, telegraphs and rings (`killBoss`). `js/game.js` uses one named `FIGHTER_SCALE = Core.FIGHTER_SCALE` constant for every scaled hitbox, reach, projectile, slam, breath, ring and marker. `tests/round20.test.cjs` covers a real 1.8 s enemy cooldown dropping to 0.55 s, bosses staying immune, and the host-side helper.
- **Player attack markers:** Round 20 put the attack arc and aim outline at the sprite feet. Round 21 supersedes the aim outline with the pixel floor wedge/line in section 16; the weapon swing FX still translates to `(p.x, p.y)` before `c.scale(1, GYS)`, and enemy/boss ground markers are unchanged.
- **Doomspire cracks:** `doomFissureFx` in `js/arenaart.js` uses outline 8, glow 26, main 3.4, hot 1.4 and branch 1.5 px widths with the same fissure shapes and count; `tests/boss-arena-splits.test.cjs` pins the new render hash `1a75c6e4`.
- **Boss intro DOM:** `drawOverlayLayer` toggles `#stage.boss-card-up` while a boss intro card is showing; CSS hides `.settings-toggle` and `.fullscreen-toggle` then, and hides `.hud-right` during the card at `max-height: 470px`.
- **Worker mirror:** `presence/worker.js` `waveBoss(value)`, `waveLiveCap(bossIndex)` and `waveSpec(cycle, partySize, wave, bossIndex)` now mirror `Core.stageWaveSpec`, returning `liveCap` and `boss`; `waveEnemyHp` passes its boss index through so leaderboard score caps and co-op damage bounds include the raised wave totals. `tests/presence.test.cjs` compares every cycle/party/wave/boss shape and the late-boss range.
- **Tests:** `tests/round20.test.cjs` (11 tests) covers the single font, muted palettes, ground sprite caching/reuse, boss card spec/scope/tilt, cracks, knockback cancel (including host/PvP context, passive knockback and boss immunity), wave totals/live caps at every boss, planner fit and player marker origin.

## 16. Round 21 developer menu removal, boon upgrade shimmer and pixel ground markers

- **Developer menu removed:** `js/devpanel.js`, its script tag, the F4 handler/guards and dev CSS/name gate are gone. `js/settings.js` is only the frozen `IB.Tune` table (55 defaults); F4 is a normal key with no `preventDefault`, and no developer settings are read from or written to storage. `tests/settings.test.cjs` covers the frozen defaults, normal F4 key and no dev storage key; `tests/boss-phase2-balance.test.cjs` covers the always-on 50% boss transformation rules and `tf`/`im` sync.
- **Gold boon-upgrade shimmer:** `#upgrade .upgrade-card.boon-upgrade::before` uses `background-position: calc(var(--p) * 300% - 80%) 0` and `::after` `calc(var(--p) * 300% - 100%) 50%`; both passes are fully off the card at `--p = 0` and `--p = 1`, keeping the 2.75 s loop, 4 px gold frame, glow, lock and reduced-motion behaviour. `tests/round18-handoff.test.cjs` checks the sweep geometry.
- **Pixel ground markers (`js/markers.js`):** `IB.Art.MARKER_PIX = 3`. The marker subsystem lives in `js/markers.js` (`IB.Markers`), loaded after `js/art.js` and before `js/fxart.js`. Enemy/boss circles, cones and lines rasterise into cached `Path2D`/run layers (`markerLayerCache` 256, `markerAnimCache` 256, `markerRimCache` 96) looked up through 8-slot preallocated numeric memos; expanding rings use allocation-free row spans (`pixAnnulusRow`/`pixAnnulus`), and the player guard ring/aim wedge use `pixArcBand`, `pixDashedRing`, `pixSectorFill`, `pixRectFill` and `pixStroke`. All marker draw geometry uses wire precision (x/y/radius 0.1, time/age/angle/dir/charge 0.01, line length rounded) and `fxart.drawRing` rounds the same way, so host and guest choose identical cells/frames; `snapPlayer` also carries `bt` (blockT 0.01) and `drawAttackOutline`/`blockArcGeometry` quantise their inputs. Colours, per-boss fills/ticks, soft alphas (`MARKER_ALPHA_SCALE = 0.62`), rim alpha `0.42` and hit geometry are unchanged; the old vector `softMarkerCtx` proxy is removed. Pixel cells have a deliberate one-cell minimum thickness (4.8 floor units for guard rings, 4.2 px for outlines). `tests/round21.test.cjs` covers stepped cells/no smooth ops, cache reuse, allocation-free expanding rings, host/guest parity (enemy/boss shapes, rings, guard ring, aim wedge/line), cone-style cache isolation, player floor cues, fxart winding rounding, block timer snapshot round-trip, all 11 styles/hit geometry and a 15-marker + 8-ring + player-cue stress run. A cloud-browser draw benchmark measured about 1.1 ms/frame at 1280x720 with 20 markers, 10 expanding rings, 50 blood splats and fighters.

## 17. Round 22 elemental boons and Combo Surges

- **Core exports (`js/core.js`):** `ELEMENTS`, `ELEMENT_ORDER`, `ELEMENT_BOONS`, `ELEMENT_BOON_IDS`, `ELEMENT_COMBOS`, `ELEMENT_SURGES`, `elementBoonDef`, `elementBoonOf`, `elementCounts`, `elementPresence`, `elementComboById`, `elementSurgeById`, `classArtIds`, `boonFamily`, `rollThreeRailsFor`. `ELEMENT_COMBOS` entries carry `req` chips and `elementCombo: true`; `ELEMENT_SURGES` maps each combo id to its one-shot Surge values.
- **Rules (`js/game.js`):** element boons live in every class common pool; element pairs add their combo id to `activeSynergies`; Surges fire once per run and save their fired ids in `save.surges` (`parseSave` rejects unknown ids and resets them on a new run). Elemental damage, burn ticks, patches, reflections and Windrider dashes all go through the boss transform helpers.
- **Tests:** `tests/round22-elements.test.cjs` (24 tests) and `tests/round23-three-rails.test.cjs` (10 tests).

## 18. Round 23 Three Rails and audit round 1

- **Three Rails (`js/core.js`):** `BOON_FAMILIES`, `TEMPER_BOON_IDS`, `TEMPER_STACK_CAP`, `ART_STACK_CAP`, `classTemperIds`, `classArtIds` and `rollThreeRailsFor` build each offer as one Temper, one class Art and one Rune; the Art row falls back to a second Temper when a class has no Art. Each rail offers only boons under its cap (Tempers/Arts below III, Runes unowned); a capped/owned rail is omitted instead of repeating a capped boon, so fewer than three rows can be offered. Each Rune Combo fires its Surge once per run.
- **Audit round 1 (`js/game.js`, `js/art.js`):** shared `bossFractionalDamage`/`bossTransformDamage` helpers cover every boss damage path (element hits, burn ticks via `bossBurnTickRaw`, molten patches via `patchDamageAmount`/`patchDamageFx`/`finishPatchDamage`, Shield Wall reflection and Windrider dash); burn time holds during transform immunity; `allowPeerReplace` validates same-peer reconnects before `replaceStaleConn`, active PvP rooms answer `busy`, and PvE joins/names are checked before the old link is replaced. `clampObjToArena`, `getLocalPlayer`, `randomAlive` and `updateEnemies` avoid per-frame allocations; `drawArenaTint` caches gradients via `cachedGrad` and RGB parsing via `tintRgbCache`; weather and flame particle colours are precomputed. `tests/audit-r1.test.cjs` (6 tests) covers the regressions.

## 19. Rounds 24 and 25 menu restyle

- **Round 24:** the Option A home panel keeps the crest, title, tagline, red rule and facts, with the 500 px right panel carrying header icon buttons, SOLO SAGA / MULTIPLAYER cards, CURRENT SAGA save card, equal LEADERBOARD / HOW TO FIGHT actions, name field and Discord sign-in strip.
- **Round 25:** setup, multiplayer and leaderboard use the VT323-only Iron & Ember restyle: class-colour cards, square gold LOCKED IN tag, red-picked difficulty buttons, flat multiplayer cards and square chips, join class picker, sticky ledger header, class-colour rows and 40 px phone targets; ids, ARIA roles, keyboard paths and gameplay are unchanged.


## Audit round 18

- **Three Rails caps (`js/core.js`, `js/game.js`):** `railReadyPick()` no longer falls back to capped ids; `rollRailTemper()` and `rollRailArt()` drop a capped row, and `rollRailRune()` omits owned Runes. Runes are single-copy: `parseSaveUpgrades()` keeps only the first copy of a legacy duplicate Rune and `applyBoonStats()` applies an elemental boon once. `parseSaveBoonUpgrades()` rejects orphan upgrades (base boon not owned), passives and duplicates. If every rail is capped/owned, `autoFinishEmptyUpgrade()` closes the picker without a softlock; co-op treats a player with no offer as done.
- **Boon copy and hits:** `permafrost` combo text says `BOSSES ARE IMMUNE.` matching the boss-freeze rule. Windrider dash hits record a hit (`recordElementHit`) so an Undercurrent kill within 3 s heals.
- **Shared ledger pending race (`js/game.js`):** `pendingRunMatches(run)` guards late successes/failures from an older in-flight submit so they cannot clear or overwrite a newer waiting run in `ironblood.pending-run.v1`; opening the leaderboard retries a waiting signed-in run through `retryPendingRunFromBoard()` before the refresh.
- **Tests:** `tests/audit-round18.test.cjs` (5 tests) covers capped/owned Three Rails in every class and co-op-capable builder, legacy Rune collapse and orphan upgrades, Permafrost copy, Windrider + Undercurrent, and the pending run race.

## Audit round 19

- **Boss transform (`js/bosstransform.js`):** phase-2 pixel transform caches `pair.img`/`pair.out32` per boss/layer, reads `getImageData` only from the per-boss painted rect in `PIX_EXTENTS` (clipped to the 528 px box) and writes the full cached block `ImageData` with `putImageData` without `clearRect`. `pixelateRGBA(src,w,h)` keeps its existing signature and returns a fresh `Uint8ClampedArray`; `pixelateInto`/`pixelateRect` write into supplied buffers. Exact output matches the old full-box pass (0 differing pixels across 120 cases); look is unchanged.
- **Per-frame allocation cuts (`js/game.js`, `js/core.js`, `js/art.js`):** `Core.elementPresence(list, out?)` reuses an optional output array; `elementIdsForPlayer(p, out)` and `syncPassiveZoneView` reuse `v.els`; `enemyElementFrame`/`bossElementFrame` reuse `._frame`; ice/molten patch ticks use shared `patchHitEnemies`/`patchHitBoss` arrays (`patchBossHittable`, `collectPatchHits`, `patchDamageForTarget`, `finishPatchDamage`) and `ELEMENT_PATCH_FILL` strings; floating text caches `fontStr`; `drawParticles` batches spark/ember/dot fills through `drawSparkFast`/`drawEmberFast`/`drawDotFast`.
- **Measured before/after:** paired 600-frame heavy-load benchmark (software headless Chromium, 15-on-screen cap, late-wave foes, many boons, blood/sparks, elements, phase-2 boss): average frame 14.683 -> 10.737 ms, p95 24.2 -> 20.0 ms, p99 32.3 -> 31.5 ms, render 14.258 -> 10.267 ms, JS heap max 188.59 -> 64.70 MB, average heap 99.04 -> 33.18 MB, zero page errors.
- **Tests:** `tests/audit-round19.test.cjs` (7 tests) covers pixel parity/fresh `pixelateRGBA` buffer, rect-sized reads and cached buffer reuse, `elementPresence` out reuse, element frame and passive list scratch reuse, patch target scratch, batched particle fill equivalence and cached font. Existing particle/blood/element/save caps and security tests are unchanged; no new save, score, innerHTML or URL path was added.

## Audit round 20 co-op and desktop

- **Departed guest rows (`js/game.js`):** `removePlayerFromRaid()` removes the departed player's row from `game.damage.players`, `game.fightDamage.players` and `game.fightBoard.players`; `leaderboardRows()` then totals and shares only live players and enemies.
- **Shared post in-flight guard (`js/game.js`):** `endRunSubmitInFlight` stores the run id of the active POST. A duplicate `submitRemoteRun(run)` or `submitPendingEndRun()` for that same run returns without a second request; success and failure both clear the marker. Failed runs stay queued in `ironblood.pending-run.v1`.
- **Settings panel focus (`js/game.js`):** opening settings during play remembers the trigger before pausing, and closing it focuses the visible pause card's `resumeBtn`; from the menu it focuses the saved trigger or `settingsBtn`.
- **Tests:** `tests/audit-round20-coop.test.cjs` (stale board rows), `tests/audit-round20-leaderboard.test.cjs` (no double post while in flight, retry after failure) and `tests/audit-round20-desktop.test.cjs` (pause Resume focus, menu trigger focus, trigger remembered before pause).

## Round 20 phone fixes

- **Touch controls (`js/game.js`):** `setTouchVisible(on)` still owns the `hidden` class and `aria-hidden`; `touchControlsWanted()` returns true only when `isTouch` and `game.state === 'playing'` with the pause, saga, settings and controls overlays closed. `syncTouchControlsVisibility()` runs each frame in `frame()` and toggles only on change. Wave/boss transitions (`beginStageWave`, `beginBossFight`, `startRound`) still call `setTouchVisible(true)`, and the per-frame sync restores controls after the picker closes or pause ends even if a transition call is missed.
- **Settings panel guard (`js/game.js`):** `openSettingsPanel()` returns early unless `game.state` is `menu`, `playing` or `paused`; playing still pauses first. It cannot open over the multiplayer/modes/lobby/join screens, so the BLOOD row cannot sit over `#modeJoinCode`.
- **Coarse-pointer pause screen (`style.css`, `js/game.js`):** `@media (pointer: coarse)` hides `#pause .pause-keys.desktop-keys`, shows the touch-key grid (2 columns, 40 px rows, `#060404` rows with `2px #46372d` border and hard shadow) and hides the keyboard press hint. `body.touch` selectors remain. `isTouch` uses `(pointer: coarse)`, `(any-pointer: coarse)`, `(hover: none)`, `navigator.maxTouchPoints > 0` or `ontouchstart in window`.
- **Rotate hint (`index.html`, `style.css`):** `.rotate-kicker` is `THE SHIELD WALL AWAITS` in gold `#d9c49b`; `.rotate-title` (`TURN YOUR PHONE SIDEWAYS`) and `.rotate-sub` (`The raid needs a wider shield wall.`) are bone `#efe2c6`; the panel is `#130c0c`, 3px `#46372d`, square corners, `8px 8px 0 #000` shadow and VT323.
- **Tests:** `tests/phone-fixes-round20.test.cjs` (4 tests) covers the four fixes; `tests/round6-saga.test.cjs` updated to the new rotate colours and kicker.

## Audit round 22 balance and fairness

- **Wave rule:** `STAGE_LIVE_CAP_MAX = 15`, `stageLiveCap(b) = min(15, 6 + b)`, `stageWaveTotal = min(32, base + b)` and `stageWaveRespawns = max(0, min(total − opening, 7 + extra + b))`. Boss 10 solo totals are 21 (normal) / 25 (hard) / 29 (final) in cycle 1; no wave exceeds 32 total or 15 live and no wave can spawn past its planned total. `presence/worker.js` mirrors the same formulas.
- **Boss chase speed:** `idleBossSpeed(b)` reads `b.speedMul` (boss order, cycle, boon and difficulty speed scaling including `BOSS_SPEED_TUNE`, applied once) with `BOSS_SPEED_TUNE × b.diffMoveMul` as the fallback for bare bosses.
- **Arena floor clamps:** `guestMoveLocal` and `applySnapPlayerMotion` clamp with `Core.clampToArenaFloor(..., 22, ARENA)` so local guest movement and host snapshots cannot place a player at a rectangular corner outside the arena ellipse. `clampToArenaFloor` returns a point 1e-9 inside the rim when it clamps, so `inArenaFloor` is true on the same frame.
- **Class-only audit:** all 10 element runes are in every class's common pool and their effects are class-agnostic. The 8 passive Arts (2 per class) and 5 named synergies whose Temper is offered to one class only (`sweep`/Halvar, `pierce`/Astrid, `counter`/Bjorn, `stagger`/Sigrun, `parry`/Halvar) are intentional class-exclusive design, documented in `README.md` and section 14.
- **Tests:** `tests/audit-round22.test.cjs` (6 tests) plus updated wave, Worker mirror, respawn and score-cap tests.

## Audit round 23 full-run HUD fixes

- **BEST fit and phone score fit:** `syncHudScores()` writes `scoreFitScale(btxt)` to `--best-scale` on `#bestNum`; both desktop `.hud-score-plate .best-row .best-val` (`calc(var(--u) * 16 * var(--best-scale, 1))`) and phone (`calc(13px * var(--best-scale, 1))`) use it, so long best scores stay inside the fixed plate and the difficulty chip stays inside the viewport. `scoreFitScale(txt)` uses `7.5 / txt.length` so 7+ digit totals, including `1,000,000,000`, fit the phone's 103 px score box without an ellipsis; 7-character and shorter values keep full size.
- **Integer max health:** `statsFor()` rounds `st.hp` before return (`st.hp = Math.round(st.hp)`), so gold boss upgrade scaling (`1.16^(n-1)`) no longer leaves fractional max HP in the HUD (`100 + p.stats.hp`) or health math.
- **Tests:** `tests/audit-round23.test.cjs` (2 tests); `tests/round15-final.test.cjs` HUD CSS regex updated. Full suite 754 tests pass.

## Audit round 24 soak and multiplayer resilience

- **Soak numbers:** the live page ran 20:00 of accumulated game time (25:24 wall; two full cycles plus 27 s into cycle 3, 49 upgrades and 18 boon upgrades, score 5,284,662 at the end), across every arena and multiple bosses of game time in one tab with normal keyboard controls (Halvar / Easy, CRT off, sound on), across two full cycles, all arenas and multiple bosses, auto-retrying after the victory board. Samples: heap 7.78 → 13.69 → 17.15 MB; canvas 3.52 MB with 1 canvas; app listeners 149 → 149 → 149; timeouts 1 → 1 → 1; intervals 0 → 0 → 0; active audio sources 2 → 3 → 4, active gains 6 → 7 → 8; particles, texts, netFx, bursts, element patches and teleport log stayed under their fixed caps; frame avg 89.07 → 108.33 → 80.74 ms (headless SwiftShader; start/middle overlapped a concurrent local probe). The earlier 22-minute run cut by a runner restart is in `screenshots/round24/soak-report.pre-restart.json`.
- **Dead guest clock pause fix (`js/game.js`):** `refreshHostPeerSeen(now, pause)` adds only the idle delta to each `entry.lastSeen` when `pause` is true and stores the tick in `net.peerHoldAt`; `hostNetTick()` calls it for idle/lobby/upgrade/pause states and `coopEntranceClock(now)` calls it during arena entrances. Active ticks clear `net.peerHoldAt` in `checkSilentCoopGuests()` / `hostNetTick()`. `finishUpgradePhase()` calls `refreshHostPeerSeen()` only for PvP; co-op keeps earlier active silence, so a silent guest still drops after 30 s of total active play across waves and pickers. `hostUpgradeAutoPick(now)` holds the picker auto-pick condition used by `hostNetTick()`.
- **Session resilience verified in two windows:** host starts a run, guest joins, guest reloads mid-run and sees the same round/time with one player slot, dead guest removed at 30.0 s active play, guest joins after the first boss, host reload returns the guest to the menu with `The host closed the raid.`, guest offline returns to the menu with `OFFLINE — THE RAID ENDED. YOU CAN PLAY SOLO UNTIL YOU RECONNECT.` while the host continues alone, manual room rejoin restores two unique players with synced score/position, and both-submit records one host run while the guest button is disabled `WAITING FOR HOST`.
- **Security pass:** `Core.parseSaveState` clamps numeric fields and drops unknown upgrades/classes/difficulties and caps upgrade lists; `cleanRun*` clamps score 0..1e9, sanitises id/name/party and clamps cycle/bosses; `roomCodeFromUrl` / `normalizeRoomCode` keep 4-6 uppercase alphanumerics; roster/party/ledger HTML escapes text and uses `Core.safeColor`; no new unsafe sink found.
- **Tests:** `tests/audit-round24.test.cjs` (6 tests) covers soak caps, audio node cleanup, stale guest close, offline guest/run ownership, sanitising and active silence carrying across pickers. Updated picker/round14/16/17 tests and added `hostUpgradeAutoPick` to their load lists. Full suite 760 tests pass; core coverage 93.29 % lines / 95.76 % branches / 80.40 % functions; complexity, game-splits and art-splits guards pass.

