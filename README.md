# IRONBLOOD

A grim Viking boss-rush arena game for 1–4 players, built with plain HTML5 canvas and JavaScript. It needs no build step and no game server.

**Play now:** https://campbellohlsen.github.io/ironblood-game/

**Render address (after the Blueprint deploy):** https://ironblood.onrender.com

## How to play

- **Move:** W A S D. The player model turns to face the way it walks (8 directions), keeps that facing when it stops and during attacks.
- **Strike:** J or left mouse button. Hold to charge and release to attack: a quick tap is the normal light attack, a shorter hold gives a medium hit, and a full charge gives a heavy hit with more damage, more reach and a bigger hit reaction. A ring near the player fills as the attack charges; at full charge it turns bright gold and stays ready while you keep holding (it does not auto attack). Charging slowly drains stamina, shown by an inner ring; if stamina runs out, the charge cancels into a normal light attack. Charged hits keep the weapon shape (a spear thrust stays a thrust, an axe chop stays an overhead chop), and each weapon has its own charge time: unarmed is fastest and the axe is slowest.
- **Dash (passes through danger):** Shift or Space
- **Block:** hold the right mouse button (or hold the BLOCK button on a phone) to guard the front, and release to drop the block. A hit from the front loses 75% of its damage and causes no knockback, hurt flash or red screen flash; a hit from behind ignores the block. Each blocked hit costs a little stamina (12, or 18 for a heavy hit); when stamina runs out the guard breaks and drops until you release and press block again. Blocking cancels a charge, and you cannot start a charge while the block is held. The guarded front is about 200 degrees around where you aim. A blocked hit shows a clang spark and a light gold screen pulse; blocking a heavy (charged) hit shows a bigger burst and a stronger pulse. In co-op the host decides every blocked hit, and the snapshot sends each player's block state, stamina and the blocked-hit effect so every screen shows the same guard.
- On a phone, turn the screen sideways and use the on-screen stick, BLOCK, DASH and weapon (STRIKE / SWORD / SPEAR) buttons. Hold BLOCK to guard the front, and hold the STRIKE button to charge and release it to strike.
- **Solo:** press PLAY SOLO (or Enter) on the title screen.
- **Co-op:** press HOST CO-OP and share the room code or invite link, or join with a code. In the raid lobby (host or join) each player can type a username: it is checked by the name filter ("That name is not allowed. Please pick another." if refused), the last good name is remembered in the save, and an empty field uses the class name. Your name shows above your character for every player in the raid. A guest picks their class before joining. Each player keeps their own class, sprite, weapon and weapon boons. Co-op uses the public PeerJS broker, so the game itself is still a static site. Co-op keeps 60 fps by sending snapshots at most 20 times a second with only the data that changed (a full refresh once a second) and guest input at most 20 times a second plus a 5 Hz heartbeat, with no per-frame allocations in the update and draw loops. When the whole party loses, every player's boons, health, stamina, score, kills and leftover boon picks clear on every screen; the same fresh state applies when the host starts a new run or cycle, quits, or a guest leaves and rejoins. A solo run keeps its boons only when it resumes a saga still in progress.
- **PvP 1v1 duel:** press PVP 1V1 on the title screen to open a duel room, then share its code or invite link. The same room flow as co-op is used: the host creates the room, the rival joins with the code or link and picks a class and name. A duel has exactly two fighters (a third joiner is refused). Both fighters start apart in the Ashen Pit with their class's normal attacks, charge, block and dash, no boons and no arena hazards. The HUD shows both names and health bars: your bar at top left, your rival's bar at top centre, both rows in the party list, and name tags over both fighters. The host runs the fight; the first fighter to reach 0 HP loses the round. The round-over screen shows VICTORY or DEFEAT, both names, a REMATCH button (Enter) and RETURN TO MAIN MENU (Esc). Either fighter can press REMATCH: the guest asks the host and the host starts the next round. If a fighter leaves or drops, the other sees a clear OPPONENT LEFT or THE HOST LEFT screen and can return to the menu. Duels never touch the solo saga, boons, best score or leaderboards. In a duel the host's pause also pauses the guest, while the guest's pause only offers LEAVE THE DUEL.
- **Pick a class** on the title screen before you start: Bjorn (unarmed brawler), Astrið (spear huntress), Halvar (sword-skald) or Sigrún (axe rune-knight). Each class has its own sprite, weapon, strengths and weapon boons. The chosen class is saved with your saga. You can also change class in the co-op lobby; the sprite, weapon and weapon boons update at once. The class is locked while a run is in progress or paused, and the pause screen has no class picker.
- **Difficulty:** choose Easy, Normal or Hard on the title screen. Easy bosses are slower, weaker and attack less often; Hard bosses are faster, stronger and attack more often. The choice is saved, shown in the HUD and in the co-op lobby, and the host's choice sets the raid difficulty.
- **Stages and pickups:** every boss is preceded by a stage of small foes with two waves. Wave 1 is the normal set; after it clears, a short HARD WAVE starts with the same boss-themed foe set, one more foe (up to 6) and tougher stats: 24% more health, 12% more damage, 8% faster movement, faster attacks and a shorter gap between attacks. It is a clear step up, not an unfair jump. The HUD wave marker shows `WAVE 1 OF 2 · HARD WAVE NEXT` and then `WAVE 2 OF 2 · HARD WAVE`, and a HARD WAVE banner announces the extra wave. Each stage has its own melee and ranged foe set, themed to the boss that waits at the end: Ashen Draugr, Cinder Brood, Winter Pack, Wyrmfire Brood, Drowned Court, Tide and Mist, Crimson Chorus, then Iron and Forge. Clear both waves to reach the boss. The new set and its foe names are announced on the stage banner and the stage HUD. Health pickups appear now and then when Vikings are hurt; more players get more pickups, up to a cap, so the game does not get too easy. The pickup timer carries across both waves, and boons still come once per boss. In co-op the host runs both waves and the snapshot sends the current wave so every screen shows the same foes and marker.
- Beat a boss to pick a boon. Boons stack (for example `SPEAR WHETSTONE ×3`) and each copy adds its full effect. Weapon boons match your class's weapon (sword, axe, spear or unarmed).
- **Unseen boons:** each player has their own offered and picked boon history, saved in the saga save (`boonsSeen` and `boonsPicked`) and kept when a co-op guest joins. A boon you have not seen yet gets double weight in the roll, so fresh players see more variety while experienced players still see repeats sometimes. Base weights, class pools, the common-card rule, stacking and the rule that a choice never shows the same boon twice are unchanged. The history survives reloads and is synced by the host for each player in co-op.
- Each class draws most of its three cards from its own boon pool: Halvar leans to wide-arc and parry boons, Astrið to reach and piercing boons, Sigrún to heavy-hit and stagger boons, and Björn to speed and counter boons. Common boons that suit every weapon can still appear (about one card in four). Every boon works with every weapon. The pick screen shows your class mark above the cards. In co-op each player gets their own three cards from their own class pool.
- **Weapons:** each weapon has its own attack animation, hit area and timing. The spear is a quick forward thrust with a long, narrow hit area. The sword is a wide swing arc across the front with medium reach. The axe is a slower, heavier overhead chop with a short, wide hit area. Unarmed strikes are fast, short jabs. Tapping the attack chains a light hit and a second hit. Each class has its own attack look: Halvar's sword leaves a pale steel arc, Astrið's spear a thin gold thrust line, Sigrún's axe a heavy ember-orange chop, and Björn's jabs short red-white impacts. A charged hit uses the same class colour, brighter and larger. In co-op every player sees each charge ring and the released hit.
- **Arena floor attacks:** for all four classes, the swing arc, charge direction, dash direction, block facing, shield arc and attack effect follow the arena floor plane (the squashed ellipse of the arena), not the raw flat screen. Mouse aim is measured from your feet on that floor plane, auto-aim and touch use the same floor angle, and hit detection matches the drawn swing on the floor. A strike aimed at a point lands along that same line. Boss attacks, enemy movement and their ground markers are unchanged.
- Press Escape or P to pause. In the pause menu you can change your name, return to battle, or quit the run back to the main menu (with a confirmation step). You cannot change class while the game is paused: the pause screen has no class picker, and the class stays the same after you unpause or reload. Quitting a run or dying ends the saga: cycle, boons and boss progress reset to the start. Your name, class, difficulty and all-time best score stay.
- Each boss has its own ground-marker style (Skarn bone, Syldr violet embers, Vargr frost claws, Fáfnir deep-red scales, Mordred chains, Rán frost, Eirvíg runes, The Ironblood cracked iron). Syldr's attacks, effects and markers use a violet family (`#b45cff`); Fáfnir's use a deep-red family (`#d62828`), including the flame in his cast frames. Shapes and timings are the same, and the host sends the attack colour so every co-op screen shows the same colour. Colour, outline, fill pattern and rim marks suit the boss, so its attacks are recognisable at a glance. The marker shape, size and timing are unchanged, so the damage area is the same. A bright rim is drawn again above the fighters so the danger edge stays readable, and the style is part of the co-op snapshot so every player sees the same marker. Stage foes and arena hazards keep the default orange look.
- Stage foes claw up out of the ground with dirt (about 0.55 s) and stay immune and harmless until the spawn-in ends. Every boss has its own short spawn animation (about 1.35 s, same timing as before) that suits its theme: Skarn grave dirt and bones, Syldr embers and ash, Vargr frost and ice shards, Fáfnir scales and acid, Mordred chains and kelp, Rán water and frost, Eirvíg runes, The Ironblood cracked iron and rivets. Bosses stay immune and harmless during the entrance, with only a SPAWNING label (no ward or sphere, no fire ring and no hot ground ring). No fire ring plays when an enemy or boss dies. In co-op the host's snapshot drives the boss key and spawn clock, so every player sees the same animation. With the OS/browser reduced-motion setting, spawn-ins are a plain fade with no shake or spawn effects. Bosses grow stronger with the number and power of boons your party carries, and with each New Cycle. The HUD shows the boon bonus at the start of every fight. Boss attack rate is capped at one attack start every 1.5 seconds, even in phase 2, with boons or in later cycles; health, damage and projectiles still scale. Attack damage areas match the ground indicators exactly. Teleporting bosses wait at least 6 seconds between teleports (8.5 second cooldown).
- Set your Viking name on the title screen, in a co-op lobby or in the pause screen. It is saved and shown on the HUD, above your character in co-op, and on the end-of-run damage board. Names are checked against a blocked-word list (`js/namefilter.js`): rude words, slurs, and spaced, stretched or letter-swapped tricks are refused with "That name is not allowed. Please pick another." The field keeps the typed text and stays focused so the name can be edited, and class and other choices do not change. Normal names, non-English names and names with numbers work. The co-op host checks guest names too, so a guest cannot get around the filter. An old save with a refused name drops it and asks for a new name before you can start. The blocked list is never shown in the game; edit `js/namefilter.js` to update it.
- **Leaderboard of past runs:** the LEADERBOARD button on the title screen opens one screen of your finished runs, highest score first: player name, class, cycle, difficulty, score, bosses cleared and the date. A run played in co-op is shown as WARBAND with a PARTY OF N badge, the party's classes, and each player on his own line with his class and damage under ONE PARTY · EACH VIKING'S DAMAGE; solo entries look the same as before. Column headers sit exactly over their columns on desktop and phone. The same screen opens by itself after you beat the final boss, with your run marked YOUR RUN. The screen says "Runs on this device": the site has no server, so runs are saved in this browser only (localStorage, next to the save and the best score) and are not shared between devices or players. An empty board shows a clear message, and a back button returns to the main menu. Practice runs and runs you quit early are not recorded. The end-of-run damage board still shows on the saga result screen (SAGA SUMMARY after a win).
- **Charged attack:** hold the attack button (left mouse, J/K, or the phone STRIKE button) to charge. The compact ring around the player fills and an inner ring shows stamina; both are sized to stay readable and clear of the HUD at 1280×720 and 844×390. Release before the tap window for a normal light attack, release after a part charge for a medium hit, or hold to full charge for a heavy hit. At full charge the ring turns gold and pulses, and the hit stays ready for as long as you hold. Charging drains stamina slowly; if it reaches zero, the charge cancels into a normal light attack. Charged hits use the weapon's heavy shape and add damage, reach and a bigger hit reaction (a full charged hit always staggers a stage foe). In co-op the host simulates the charge and the released hit, and the snapshot sends each player's charge ring, stamina and hit so every screen shows them.
- **Blood and sound toggles:** the BLOOD and SOUND buttons (top right on the title screen, beside Pause in a fight) turn hit blood and sound on or off. SOUND stays the mute. On the title screen and the pause screen, two sliders below SOUND set the MUSIC level and the EFFECTS (sound effects) level from 0 to 100 %; changes apply at once, also while you drag, and both levels are saved with your saga. The sliders show only while SOUND is on: when SOUND is off they hide and the layout closes up, and the saved levels come back when SOUND is turned on again. On a phone each slider is a 44 px tall strip with a large thumb for a finger. The blood setting is saved with your saga. Blood drops are pooled and short-lived, and they draw under the fighters, attack markers and HUD.
- Beat all 8 bosses to finish the cycle, then start a harder New Cycle.

## Bosses

| # | Boss | Arena |
|---|------|-------|
| 1 | Skarn the Bonecrusher | Ashen Pit |
| 2 | Syldr Ash-Priestess | Ashen Pit |
| 3 | Vargr Winter-Fang | Frostfjord |
| 4 | Fáfnir Gravewyrm | Frostfjord |
| 5 | Mordred the Drowned King | Drowned Deep |
| 6 | Rán Tide-Weaver | Drowned Deep |
| 7 | Eirvíg Crimson Valkyrie | Doomspire |
| 8 | The Ironblood | Doomspire |

## Run locally

No install and no build. Serve the folder with any static file server
(Python 3 is used in the examples; any static server works):

```sh
python3 -m http.server 8080
```

Then open http://localhost:8080.

## Project layout

```
index.html            page, HUD, menus (loads the scripts in order)
style.css             page and UI styles
js/core.js            pure rules and helpers (IB.Core, also loaded by Node tests)
js/game.js            game loop, fight rules, co-op, PvP duels, save data, input, DOM HUD
js/audio.js           Web Audio sound effects and music (IB.Audio)
js/namefilter.js      blocked player names (the one file to edit to update the list)
js/enemysprites.js    generated stage-foe sprite data
js/enemyart.js        pixel-art stage foes, death animations and health pickups
js/art.js             runtime character drawing (IB.Art, IB.Draw)
js/sprites.js         sprite sheet frame data and animator (IB.Sprites)
js/fxart.js           pixel-art boss attack effects (IB.BossFx)
js/bossart.js         boss art (IB.BossArt)
js/arenaart.js        arena backgrounds and weather (IB.ArenaArt)
js/vendor/peerjs.min.js  online co-op transport (MIT)
assets/               sprites, FX strips, class portraits, audio
tests/                Node tests (core.test.cjs, perf.test.cjs, ui.test.cjs)
tools/                asset build scripts, browser-perf.js, post_discord.sh
docs/                 CODE-REVIEW.md, ARCHITECTURE.md, API.md, STYLE.md
package.json          npm test / test:coverage / serve (no dependencies)
CHANGELOG.md          release history and breaking changes
CONTRIBUTING.md       how to contribute, test and check in a browser
CREDITS.md            art sources, authors and licences
render.yaml           Render Blueprint (static site named "ironblood")
```

## Testing

The test suite uses Node's built-in runner (Node 20+) and needs no install:

```sh
npm test                # 92 tests: unit, edge, integration, UI wiring/security and perf budgets
npm run test:coverage   # line/branch coverage for js/core.js
```

`tests/core.test.cjs` covers every `IB.Core` helper: cycle scaling, boon
power and boss scaling, weighted boon rolls (all four classes, fixed RNG),
ground hit shapes at centre/edge/outside points, run sorting, save parsing,
name/HTML sanitising, co-op name resolution, party run records and fresh
saga state, the co-op input signature and full-snapshot refresh rules, the
class lock and volume-panel rules, boundary and malformed-input cases, plus
integration tests from a saved run to the boss scale and from a finished
party to a cleaned leaderboard record. `tests/ui.test.cjs` holds static
wiring and security checks (pause class lock, volume panel, snapshot
buffers, timer cleanup, guarded sends, escaped leaderboard rows, single
boss palette export, single-pass Fafnir flame, per-round FX plan and prewarm
eviction/release, no inline handlers, external scripts, unsafe sinks or
webhook URLs). `tests/perf.test.cjs` keeps the hot pure helpers and the 20 Hz
co-op helpers inside generous time budgets.

The suite also covers the extra hard wave rules, unseen-boon weighting and saved history, floor-plane aim/hit/block helpers, and the PvP room, host-authoritative combat, HUD, rematch and disconnect wiring.

Current result: 92 tests pass; `js/core.js` is at 100 % lines, 93.70 %
branches and 100 % functions.

The browser-only code (loop, canvas, audio, PeerJS, DOM) is checked in a real
browser at 1280×720 and 844×390 (touch) with the console open, including a
host + guest co-op smoke test and a two-context PvP duel through the public
PeerJS broker (create room, join by code and invite link, fight to a win,
rematch, pause sync, and both disconnect directions). `tools/browser-perf.js` adds an
`IRONBLOOD_PERF(ms)` frame-time probe to the page for the update/draw loop:

```js
// paste tools/browser-perf.js in DevTools, then during a run:
await IRONBLOOD_PERF(3000); // { frames, avgMs, p50Ms, p95Ms, maxMs, fps }
```

## Usage examples (code)

Rules live in `js/core.js` and work identically in the browser and in Node:

```js
// Node
const Core = require('./js/core.js');
Core.formatScore(1234567);                 // '1,234,567'
Core.normalizeRoomCode('ab-cd 12');        // 'ABCD12'
Core.rollUpgradesFor('halvar', 3);         // three distinct boon ids
Core.rollUpgradesFor('halvar', 3, Math.random, ['sweep']); // unseen boons get double weight
Core.stageWaveSpec(1, 1, 1);               // harder wave 2 spec
Core.aimScreenDir(Math.PI / 4);            // floor azimuth projected onto the arena
Core.floorMeleeHits({ shape: 'cone', angle: 0, arc: 0.9, range: 110 }, 0, 0, 90, 60 * Core.GYS, 20); // true
Core.inCone(px, py, x, y, angle, half, reach); // hit test for a cone marker
Core.resolvePlayerName('  RAGNAR ', 'ASTRID', isAllowed); // { name: 'RAGNAR', rejected: false }
Core.cleanParty([{ name: '<b>FREYA</b>', cls: 'astrid', dmg: 42.6 }], ['bjorn', 'astrid']); // [{ name: 'bFREYA/b', cls: 'astrid', dmg: 43 }]
Core.inputSignature({ x: 0.5, y: 0, a: 1.57, atk: true, blk: false, tap: 0, d: false }); // '0.5|0|1.57|1|0|0|0'
Core.needsFullSnapshot('party', 'party', 1500, 500, 1000); // true (1 s refresh)
Core.canChangeClass('paused');             // false
Core.volumePanelKey('paused', false, false, true); // 'pause'

// Browser console on the game page
IB.Core.boonScaleFor([{ upgrades: ['vigor', 'sweep'] }], { vigor: { power: .3 }, sweep: { power: .14 } });
game.state;                                 // 'menu' | 'playing' | 'upgrade' | 'paused' | 'ended'
```

See [docs/API.md](docs/API.md) for every module boundary, the co-op snapshot
fields, and the debug globals. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
has the load order, game loop, state machine and co-op diagrams;
[docs/CODE-REVIEW.md](docs/CODE-REVIEW.md) is the audit and stage log;
[docs/STYLE.md](docs/STYLE.md) and [CONTRIBUTING.md](CONTRIBUTING.md) cover
code style and how to contribute; [CHANGELOG.md](CHANGELOG.md) lists breaking
changes.

## Hosting

- **GitHub Pages** serves this repo from `main`, root folder: https://campbellohlsen.github.io/ironblood-game/
- **Render** can serve the same repo as a free static site from `render.yaml`: service name `ironblood`, publish path `.`, no build command.
  If the name `ironblood` is already taken on Render, change `name:` in `render.yaml` to `ironblood-game` and push; the address becomes https://ironblood-game.onrender.com.

## Credits

Character and stage-foe art, authors and licences are listed in [CREDITS.md](CREDITS.md). The only CC BY 4.0 sources are Admurin (*Enemy Galore I*), chierit (*Water Priestess*) and spuispuin (win jingle); the rest are CC0. Fonts load from Google Fonts. Online co-op and PvP duels use PeerJS (MIT).
