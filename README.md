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
- **Co-op:** press HOST CO-OP and share the room code or invite link, or join with a code. A guest picks their class before joining. Each player keeps their own class, sprite, weapon and weapon boons. Co-op uses the public PeerJS broker, so the game itself is still a static site.
- **Pick a class** on the title screen before you start: Bjorn (unarmed brawler), Astrið (spear huntress), Halvar (sword-skald) or Sigrún (axe rune-knight). Each class has its own sprite, weapon, strengths and weapon boons. The chosen class is saved with your saga. You can also change class in the co-op lobby and from the pause menu; the sprite, weapon and weapon boons update at once.
- **Difficulty:** choose Easy, Normal or Hard on the title screen. Easy bosses are slower, weaker and attack less often; Hard bosses are faster, stronger and attack more often. The choice is saved, shown in the HUD and in the co-op lobby, and the host's choice sets the raid difficulty.
- **Stages and pickups:** every boss is preceded by a short stage of small foes. Each stage has its own melee and ranged foe set, themed to the boss that waits at the end: Ashen Draugr, Cinder Brood, Winter Pack, Wyrmfire Brood, Drowned Court, Tide and Mist, Crimson Chorus, then Iron and Forge. Clear the stage to reach the boss. The new set and its foe names are announced on the stage banner and the stage HUD. Health pickups appear now and then when Vikings are hurt; more players get more pickups, up to a cap, so the game does not get too easy.
- Beat a boss to pick a boon. Boons stack (for example `SPEAR WHETSTONE ×3`) and each copy adds its full effect. Weapon boons match your class's weapon (sword, axe, spear or unarmed).
- Each class draws most of its three cards from its own boon pool: Halvar leans to wide-arc and parry boons, Astrið to reach and piercing boons, Sigrún to heavy-hit and stagger boons, and Björn to speed and counter boons. Common boons that suit every weapon can still appear (about one card in four). Every boon works with every weapon. The pick screen shows your class mark above the cards. In co-op each player gets their own three cards from their own class pool.
- **Weapons:** each weapon has its own attack animation, hit area and timing. The spear is a quick forward thrust with a long, narrow hit area. The sword is a wide swing arc across the front with medium reach. The axe is a slower, heavier overhead chop with a short, wide hit area. Unarmed strikes are fast, short jabs. Tapping the attack chains a light hit and a second hit. Each class has its own attack look: Halvar's sword leaves a pale steel arc, Astrið's spear a thin gold thrust line, Sigrún's axe a heavy ember-orange chop, and Björn's jabs short red-white impacts. A charged hit uses the same class colour, brighter and larger. In co-op every player sees each charge ring and the released hit.
- Press Escape or P to pause. In the pause menu you can change your name or class, return to battle, or quit the run back to the main menu (with a confirmation step). Quitting a run or dying ends the saga: cycle, boons and boss progress reset to the start. Your name, class, difficulty and all-time best score stay.
- Each boss has its own ground-marker style (Skarn bone, Syldr embers, Vargr frost claws, Fáfnir scales, Mordred chains, Rán frost, Eirvíg runes, The Ironblood cracked iron). Colour, outline, fill pattern and rim marks suit the boss, so its attacks are recognisable at a glance. The marker shape, size and timing are unchanged, so the damage area is the same. A bright rim is drawn again above the fighters so the danger edge stays readable, and the style is part of the co-op snapshot so every player sees the same marker. Stage foes and arena hazards keep the default orange look.
- Stage foes claw up out of the ground with dirt (about 0.55 s) and stay immune and harmless until the spawn-in ends. Every boss has its own short spawn animation (about 1.35 s, same timing as before) that suits its theme: Skarn grave dirt and bones, Syldr embers and ash, Vargr frost and ice shards, Fáfnir scales and acid, Mordred chains and kelp, Rán water and frost, Eirvíg runes, The Ironblood cracked iron and rivets. Bosses stay immune and harmless during the entrance, with only a SPAWNING label (no ward or sphere, no fire ring and no hot ground ring). No fire ring plays when an enemy or boss dies. In co-op the host's snapshot drives the boss key and spawn clock, so every player sees the same animation. With the OS/browser reduced-motion setting, spawn-ins are a plain fade with no shake or spawn effects. Bosses grow stronger with the number and power of boons your party carries, and with each New Cycle. The HUD shows the boon bonus at the start of every fight. Boss attack rate is capped at one attack start every 1.5 seconds, even in phase 2, with boons or in later cycles; health, damage and projectiles still scale. Attack damage areas match the ground indicators exactly. Teleporting bosses wait at least 6 seconds between teleports (8.5 second cooldown).
- Set your Viking name on the title screen or in the pause screen. It is saved and shown on the HUD and the end-of-run damage board. Names are checked against a blocked-word list (`js/namefilter.js`): rude words, slurs, and spaced, stretched or letter-swapped tricks are refused with "That name is not allowed. Please pick another." The field keeps the typed text and stays focused so the name can be edited, and class and other choices do not change. Normal names, non-English names and names with numbers work. The co-op host checks guest names too, so a guest cannot get around the filter. An old save with a refused name drops it and asks for a new name before you can start. The blocked list is never shown in the game; edit `js/namefilter.js` to update it.
- **Leaderboard of past runs:** the LEADERBOARD button on the title screen opens one screen of your finished runs, highest score first: player name, class, cycle, difficulty, score, bosses cleared and the date. The same screen opens by itself after you beat the final boss, with your run marked YOUR RUN. The screen says "Runs on this device": the site has no server, so runs are saved in this browser only (localStorage, next to the save and the best score) and are not shared between devices or players. An empty board shows a clear message, and a back button returns to the main menu. Practice runs and runs you quit early are not recorded. The end-of-run damage board still shows on the saga result screen (SAGA SUMMARY after a win).
- **Charged attack:** hold the attack button (left mouse, J/K, or the phone STRIKE button) to charge. The ring around the player fills and an inner ring shows stamina. Release before the tap window for a normal light attack, release after a part charge for a medium hit, or hold to full charge for a heavy hit. At full charge the ring turns gold and pulses, and the hit stays ready for as long as you hold. Charging drains stamina slowly; if it reaches zero, the charge cancels into a normal light attack. Charged hits use the weapon's heavy shape and add damage, reach and a bigger hit reaction (a full charged hit always staggers a stage foe). In co-op the host simulates the charge and the released hit, and the snapshot sends each player's charge ring, stamina and hit so every screen shows them.
- **Blood and sound toggles:** the BLOOD and SOUND buttons (top right on the title screen, beside Pause in a fight) turn hit blood and sound on or off. The blood setting is saved with your saga. Blood drops are pooled and short-lived, and they draw under the fighters, attack markers and HUD.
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

No install and no build. Serve the folder with any static file server:

```sh
python3 -m http.server 8080
```

Then open http://localhost:8080.

## Project layout

```
index.html            page, HUD, menus
style.css             page and UI styles
js/game.js            game loop, fight rules, co-op, save data
js/namefilter.js      blocked player names (the one file to edit to update the list)
js/enemysprites.js    generated stage-foe sprite data
js/enemyart.js        pixel-art stage foes, death animations and health pickups
assets/sprites/enemies/*.png  stage-foe sprite sheets
tools/build_enemy_sprites.py  rebuilds the stage-foe sheets from source packs
js/art.js             runtime character drawing (sprite hook + vector fallback)
js/sprites.js         sprite sheet frame data and animator
js/fxart.js           pixel-art boss attack effects (with vector fallback)
js/sovafx.js          pooled Sova Digital combat effects (trails, sparks, blood, decals, charge glow, spawns, spells)
js/sovafxdata.js      generated Sova effect sheet data
js/bossart.js         boss art
assets/fx/*.png       old boss attack effect strips (Cethiel, CodeManu, DevWizard; CC0; earth and water geyser still used)
assets/fx/sova/*.png  Sova Digital effect sheets
tools/build_sovafx.py rebuilds the Sova effect sheets and js/sovafxdata.js from the unpacked Sova effect packs
assets/classes/*.png  class portraits for the title screen picker
tools/build_fx.py     rebuilds the FX strips from the source packs
js/arenaart.js        arena backgrounds
js/vendor/peerjs.min.js  online co-op transport (MIT)
assets/sprites/*.png  character sprite sheets (Halvar, Sigrún, Skarn, Vargr and Eirvíg have 8 direction columns)
tools/build_sprites.py  rebuilds the sprite sheets from the source packs
screenshots/          gameplay captures
CREDITS.md            art sources, authors, licences and 8-direction coverage per fighter
render.yaml           Render Blueprint (static site named "ironblood")
```

## Hosting

- **GitHub Pages** serves this repo from `main`, root folder: https://campbellohlsen.github.io/ironblood-game/
- **Render** can serve the same repo as a free static site from `render.yaml`: service name `ironblood`, publish path `.`, no build command.
  If the name `ironblood` is already taken on Render, change `name:` in `render.yaml` to `ironblood-game` and push; the address becomes https://ironblood-game.onrender.com.

## Credits

Character and stage-foe art, authors and licences are listed in [CREDITS.md](CREDITS.md). The only CC BY 4.0 sources are Admurin (*Enemy Galore I*), chierit (*Water Priestess*) and spuispuin (win jingle); the rest are CC0. Fonts load from Google Fonts. Online co-op uses PeerJS (MIT).
