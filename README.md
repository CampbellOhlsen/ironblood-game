# IRONBLOOD

A grim Viking boss-rush arena game for 1–4 players, built with plain HTML5 canvas and JavaScript. It needs no build step. Co-op and PvP use the public PeerJS broker. The main-menu online player count, the shared online leaderboard and optional Discord sign-in use a tiny Cloudflare Worker + D1 service in `presence/`.

**Play now:** https://campbellohlsen.github.io/ironblood-game/

**Render address (after the Blueprint deploy):** https://ironblood.onrender.com

The fifth arena, **The Storm-Howe**, holds the last two lords. Its ward stones call down lightning on a timer, and the barrow's roots stir while Hrímgrim forges thunder and Níðhöggr wakes beneath the howe.

## How to play

- **Move:** W A S D. The player model turns to face the way it walks (8 directions), keeps that facing when it stops and during attacks.
- **Strike:** J or left mouse button. A quick tap is the normal light attack with no charge at all. Hold the button for 0.18 s before a charge begins; after that a shorter hold gives a medium hit, and a full charge gives a heavy hit with more damage, more reach and a bigger hit reaction. The player keeps the normal stance and is shown by a toned-down weapon-colour tint and a bright edge on the sprite (no orb and no pose change): the tint grows as the charge builds and pulses while ready. Once full, small weapon-colour particles rise off the player and fade (the orb is off by default; both are tunable in the developer panel), and the glow pulses brightly while ready. The moment the 4 s ready window opens, the player sprite itself gives one short bright pulse in its class weapon colour (about 0.22 s, fast fade, tunable in the developer panel) so the ready moment is clear without a ground circle or orb. A full charge stays ready for 4 s; the last 2 s flash hard between white-hot and dim as a warning. The charge timing, damage, stamina, charge indicator, block ring and existing ready cue are unchanged. If the window runs out, the tint returns to normal, CHARGE FADED shows, and you must release the button before a new light tap or hold works. The HUD shows a non-colour combat status (`CHARGING`, `CHARGE READY · RELEASE`, `GUARDING FRONT`, `GUARD BROKEN`, `DOWN`), and bone-white chevrons above the fighter mark a ready charge (a hollow diamond during the closing warning window), so the state is readable without relying on hue. With reduced motion the ready sprite pulse and the 5 Hz warning flash become a steady ready mark and steady warning. Release before expiry returns the sprite to normal and fires the charged hit; a light tap fires only after the button is released. Charging slowly drains stamina, shown by the stamina bar directly under the health bar; if stamina runs out, the charge cancels into a normal light attack. Charged hits keep the weapon shape (a spear thrust stays a thrust, an axe chop stays an overhead chop), and each weapon has its own charge time: unarmed is fastest and the axe is slowest.
- **Dash (passes through danger):** Shift or Space. Dashing keeps any attack already in progress and lets it finish; no new attack or charge starts while the dash is active (a press during the dash waits until it ends).
- **Block:** hold B, the right mouse button (or hold the BLOCK button on a phone) to guard the front, and release to drop the block. A hit from the front loses 75% of its damage and causes no knockback, hurt flash or red screen flash; a hit from behind ignores the block. Each blocked hit costs a little stamina (12, or 18 for a heavy hit); when stamina runs out the guard breaks and drops until you release and press block again. Blocking cancels a charge, and you cannot start a charge while the block is held. The guarded front is about 200 degrees around where you aim. While blocking, a clear ring with a bright front arc in the player's weapon colour sits at the feet on the arena floor; a bone-white dashed inner ring and a bone-white chevron at the guarded front add a non-colour cue, and the old shield sprite is gone. A blocked hit shows a clang spark and a light gold screen pulse; blocking a heavy (charged) hit shows a bigger burst and a stronger pulse. In co-op the host decides every blocked hit, and the snapshot sends each player's block state, stamina and the blocked-hit effect so every screen shows the same guard.
- **Keyboard and accessibility:** the whole game can be played with the keyboard alone: Tab and Enter start a run, arrow keys change the selected class and difficulty in their radio groups (also in the join and lobby pickers), B blocks, J/K strikes and charges, Space or Shift dashes, and P or Escape pauses/resumes even while a pause button has focus. Focused controls show a 3 px bone-white outline, opening the pause menu moves focus to Resume, and closing the quit confirmation returns focus safely. Class and difficulty choices expose radio roles. The canvas is labelled as an image with fallback text and a screen-reader-only arena help paragraph; the combat HUD includes a polite live status region with the charge/block state. With `prefers-reduced-motion: reduce`, CSS animations, transforms/filters, screen shake, screen flashes, the ready sprite pulse and the 5 Hz warning flash are disabled or held steady.
- On a phone, turn the screen sideways and use the on-screen stick, BLOCK, DASH and weapon (STRIKE / SWORD / SPEAR) buttons. Hold BLOCK to guard the front, and hold the STRIKE button to charge and release it to strike.
- **Online player count:** the main menu shows `N playing now` (for example `3 playing now`) from real open game connections. Each open page sends a heartbeat every 5 s while the menu is visible (every 15 s during a run or in a hidden tab) to the tiny presence service in `presence/`; sessions older than 20 s are dropped, and closing a tab removes its session at once. Heartbeats must come from an allowed game origin (`https://...github.io` game page, `*.freebuff.site` previews or localhost). The count updates live while the menu is open and refreshes on page load, on run start and on return to the menu. A real zero shows `0 playing now`; if the service cannot be reached the badge shows `player count unavailable` and the game stays playable. The digits use Barlow Condensed with tabular numerals so `3` reads clearly as a number.
- **Solo:** press PLAY SOLO (or Enter) on the title screen.
- **Co-op:** press HOST CO-OP and share the room code or invite link, or join with a code. In the raid lobby (host or join) each player can type a username: it is checked by the name filter ("That name is not allowed. Please pick another." if refused), the last good name is remembered in the save, and an empty field uses the class name. Your name shows above your character for every player in the raid. A guest picks their class before joining. Each player keeps their own class, sprite, weapon and weapon boons. Co-op uses the public PeerJS broker, so the game itself is still a static site. Co-op keeps 60 fps by sending snapshots at most 20 times a second with only the data that changed (a full refresh once a second) and guest input at most 20 times a second plus a 5 Hz heartbeat, with hot loops reusing buffers, gradients, scratch objects, and pooled snapshot item objects and trail points to keep allocations low. When the whole party loses, every player's boons, health, stamina, score, kills and leftover boon picks clear on every screen; the same fresh state applies when the host starts a new run or cycle, quits, or a guest leaves and rejoins. A solo run keeps its boons only when it resumes a saga still in progress. A guest whose host goes silent for 7 seconds while the raid is in play returns to the menu with "The host connection was lost."; joining again from the same peer replaces a stale link.
- **PvP 1v1 duel:** press PVP 1V1 on the title screen to open a duel room, then share its code or invite link. The same room flow as co-op is used: the host creates the room, the rival joins with the code or link and picks a class and name. A duel has exactly two fighters (a third joiner is refused). Both fighters start apart in the Ashen Pit with their class's normal attacks, charge, block and dash, no boons and no arena hazards. The HUD shows both names and health bars: your bar at top left, your rival's bar at top centre, both rows in the party list, and name tags over both fighters. The host runs the fight; the first fighter to reach 0 HP loses the round. The round-over screen shows VICTORY or DEFEAT, both names, a REMATCH button (Enter) and RETURN TO MAIN MENU (Esc). Either fighter can press REMATCH: the guest asks the host and the host starts the next round. If a fighter leaves or drops, the other sees a clear OPPONENT LEFT or THE HOST LEFT screen and can return to the menu. Duels never touch the solo saga, boons, best score or leaderboards. In a duel the host's pause also pauses the guest, while the guest's pause only offers LEAVE THE DUEL. A hidden host tab while the guest is paused no longer ends the duel; the 7-second silent-host exit only runs while the duel is in play, and resuming the host restarts the rival's silence timer. A guest's old pause card and quit label clear when an overlay closes or the guest returns to the menu.
- **Pick a class** on the title screen before you start: Bjorn (unarmed brawler), Astrið (spear huntress), Halvar (sword-skald) or Sigrún (axe rune-knight). Each class has its own sprite, weapon, strengths and weapon boons. The chosen class is saved with your saga. You can also change class in the co-op lobby before a raid; the sprite, weapon and weapon boons update at once. Once a solo run starts, the chosen Viking is locked for the whole run: the title-screen cards are disabled and the pause screen has no class picker. The lock lifts after a death, after Saga Complete, or when you end the run yourself. To end a saved run from the main menu, press END CURRENT RUN (shown while a run is in progress), read the confirm, and choose YES, END CURRENT RUN. This clears the saved cycle, bosses and boons back to the start so you can pick a new Viking and start fresh. Your leaderboard, best score and boon history stay as they are; the score of the ended run is not recorded. Ending a run from the pause menu's QUIT RUN also clears the saved run.
- **Difficulty:** choose Easy, Normal or Hard on the title screen. Easy bosses are slower, weaker and attack less often; Hard bosses are faster, stronger and attack more often. The choice is saved, shown in the HUD and in the co-op lobby, and the host's choice sets the raid difficulty.
- **Stages and pickups:** every boss is preceded by a stage of small foes with two waves. Wave 1 is the normal set; after it clears, a short HARD WAVE starts with the same boss-themed foe set, one more foe (up to 6) and tougher stats: 24% more health, 12% more damage, 8% faster movement, faster attacks and a shorter gap between attacks. It is a clear step up, not an unfair jump. The pre-boss waves have no popup titles, no banners and no progress bars: the centre HUD stays hidden from the start of the stage until the boss arrives. The boss popup title and boss health bar are unchanged. Each stage has its own melee and ranged foe set, themed to the boss that waits at the end: Ashen Draugr, Cinder Brood, Winter Pack, Wyrmfire Brood, Drowned Court, Tide and Mist, Crimson Chorus, Iron and Forge, The Galebound, then Barrow Swarm. Clear both waves to reach the boss. Health pickups appear now and then when Vikings are hurt; more players get more pickups, up to a cap, so the game does not get too easy. The pickup timer carries across both waves, and boons still come once per boss. Small foes always spawn away from every player's live position (at least 150 px clear), never overlap each other (24 px beyond both body sizes), and stay inside the arena floor with their own size allowed for and clear of floor obstacles. The host plans each wave once at spawn time and the snapshot sends the same positions to every screen. In co-op the host runs both waves and the snapshot sends the current wave so every screen shows the same foes.
- Beat a boss to pick a boon. Boons stack (for example `SPEAR WHETSTONE ×3`) and each copy adds its full effect. Weapon boons match your class's weapon (sword, axe, spear or unarmed).
- **Enemy shots, sky rain and boss spawns:** every ranged stage foe fires its own real CC0 spell sprite in its set colour (orb, fireball, ice lance, firebomb, dark orb, water orb, arcane bolt, rock sling, light bolt, plant missile). Projectiles are drawn in the air above the arena floor along the same squashed camera axis the arena uses: the sprite is lifted off its ground point and a small soft shadow sits on the floor under it, shifts with the shot and shrinks as the shot rises. The real sprites and their facing are kept, and the hit area, radius, speed, damage, timing and colour are unchanged. Every boss sky-rain attack uses a real falling sprite turned head-first along its travel, with a falling shadow that grows as it drops; the ground marker and hit circle are unchanged. Skarn the Bonecrusher's spawn raises a real skeleton and scattered bones (vector shapes remain only as a fallback when images cannot load).
- **Unseen boons:** each player has their own offered and picked boon history, saved in the saga save (`boonsSeen` and `boonsPicked`) and kept when a co-op guest joins. A boon you have not seen yet gets double weight in the roll, so fresh players see more variety while experienced players still see repeats sometimes. Base weights, class pools, the common-card rule, stacking and the rule that a choice never shows the same boon twice are unchanged. The history survives reloads and is synced by the host for each player in co-op.
- **Sigrún's double-bit axe:** the live Sigrún sheet `assets/sprites/sigrun.png` now uses the double-bit axe (all 50 frames: idle, run, three attacks, hit flash and death; charge, dash and block reuse these poses with the axe held), built by `tools/make_sigrun_axes.py` from the same CC0 Hero Knight 2 frames. The original sword sheet is kept as the tool source `assets/sprites/sigrun_sword_base.png`; the bearded and dane candidates remain previews in `assets/sprites/candidates/`. The class portrait `assets/classes/sigrun.png` shows the axe too, and `assets/icons/boons/axe/` adds matching axe variants of the Whetstone, Fury and Thirst boon icons (`whetstone.png`, `fury.png`, `thirst.png`) so axe upgrades show on her upgrade cards and HUD boons. A 50-frame contact sheet is in `shots/sigrun-double-axe-contact-sheet.png`. Her class, stats and attacks are unchanged.
- Each class draws most of its three cards from its own boon pool: Halvar leans to wide-arc and parry boons, Astrið to reach and piercing boons, Sigrún to heavy-hit and stagger boons, and Björn to speed and counter boons. Common boons that suit every weapon can still appear (about one card in four). Every boon works with every weapon. The pick screen shows your class mark above the cards. In co-op each player gets their own three cards from their own class pool.
- **Weapons:** each weapon has its own attack animation, hit area and timing. The spear is a quick forward thrust with a long, narrow hit area. The sword is a wide swing arc across the front with medium reach. The axe is a slower, heavier overhead chop with a short, wide hit area. Unarmed strikes are fast, short jabs. Tapping the attack chains a light hit and a second hit. Each class has its own attack look: Halvar's sword leaves a pale steel arc, Astrið's spear a thin gold thrust line, Sigrún's axe a heavy ember-orange chop, and Björn's jabs short red-white impacts. A charged hit uses the same class colour, brighter and larger. In co-op every player sees each player's charge tint, warning flash, expiry and released hit.
- **Arena floor attacks:** for all four classes, the swing arc, charge direction, dash direction, block facing, block ring and attack effect follow the arena floor plane (the squashed ellipse of the arena), not the raw flat screen. Mouse aim is measured from your feet on that floor plane, auto-aim and touch use the same floor angle, and hit detection matches the drawn swing on the floor. A strike aimed at a point lands along that same line. Every enemy and boss attack follows the same floor plane: ground markers are flat on the floor, projectiles, cones, lines, circles, waves and falling attacks start at feet positions, travel along the floor axes and land where their marker shows, and the damage area matches the drawn floor shape. Boss and ranged-foe aim is measured on the floor plane. Looks, colours, timings, sizes and phases are unchanged; the host still decides hits and every co-op screen shows the same marker and hit.
- Press Escape or P to pause. In the pause menu you can return to battle, change the volume and toggles, or quit the run back to the main menu (with a confirmation step). The pause screen has no name field and no class picker: the name is set on the title screen and in the co-op lobby, and the class stays the same after you unpause or reload. Quitting a run or dying ends the saga: cycle, boons and boss progress reset to the start. Your name, class, difficulty and all-time best score stay.
- Each boss has its own ground-marker style (Skarn bone, Syldr violet embers, Vargr frost claws, Fáfnir deep-red scales, Mordred chains, Rán frost, Eirvíg runes, The Ironblood cracked iron, Hrímgrim storm-gold ward bolts, Níðhöggr barrow-moss roots). Syldr's attacks, effects and markers use a violet family (`#b45cff`); Fáfnir's use a deep-red family (`#d62828`), including the flame in his cast frames. Shapes and timings are the same, and the host sends the attack colour so every co-op screen shows the same colour. Colour, outline, fill pattern and rim marks suit the boss, so its attacks are recognisable at a glance. The marker shape, size and timing are unchanged, so the damage area is the same. A bright rim is drawn again above the fighters so the danger edge stays readable, and the style is part of the co-op snapshot so every player sees the same marker. Stage foes and the Ashen/Frozen/Drowned/Doomspire arena hazards keep the default orange look; the Storm-Howe's ward-stone lightning uses its storm-gold family.
- **50% boss transformations:** with the F4 toggle ON (default), the boss is immune from the moment its 50% trigger fires until the transformation cast ends. Hits in that window deal no damage and give no combo or score; the boss shows `TRANSFORMING / IMMUNE TO DAMAGE` and each hit shows a small `IMMUNE` cue. The trigger hit can only bring the boss down to the 50% threshold, so a burst of charged hits on the trigger frame cannot kill it. After the transformation the boss takes 0.75× damage (`BOSS_TRANSFORM_TAKEN_MUL`, used by melee, charged attacks, boons and any damage over time), deals 1.15× damage to players (`BOSS_TRANSFORM_DMG_MUL`) and chases 1.06× faster (`BOSS_TRANSFORM_SPEED_MUL`). Cast times, attack tells, recovery windows and ground markers are unchanged. The host applies the rules and sends the immunity state in the boss snapshot (`im`, next to `tf`), so every co-op client agrees when the boss can be hurt. Toggle OFF removes all of it: no immunity, no threshold clamp, no reduced damage, no damage or speed buff, while the pre-existing phase-2 pattern still runs.
- Stage foes claw up out of the ground with dirt (about 0.55 s) and stay immune and harmless until the spawn-in ends. Every boss has its own short spawn animation (about 1.35 s, same timing as before) that suits its theme: Skarn grave dirt with a rising skeleton and scattered bones (real CC0 sprites), Syldr embers and ash, Vargr frost and ice shards, Fáfnir scales and acid, Mordred chains and kelp, Rán water and frost, Eirvíg runes, The Ironblood cracked iron and rivets, Hrímgrim forked gold lightning and ring-fragments, Níðhöggr gnarled roots and mossy spores. Bosses stay immune and harmless during the entrance, with only a SPAWNING label (no ward or sphere, no fire ring and no hot ground ring). No fire ring plays when an enemy or boss dies. In co-op the host's snapshot drives the boss key and spawn clock, so every player sees the same animation. With the OS/browser reduced-motion setting, spawn-ins are a plain fade with no shake or spawn effects. Bosses grow stronger with the number and power of boons your party carries, and with each New Cycle. The HUD shows the boon bonus at the start of every fight. Boss attack rate is capped at one attack start every 1.5 seconds, even in phase 2, with boons or in later cycles; health, damage and projectiles still scale. Attack damage areas match the ground indicators exactly. Teleporting bosses wait at least 6 seconds between teleports (8.5 second cooldown).
- **Discord sign-in (active):** a "Sign in with Discord" button sits beside the Viking name field on the title screen and in the co-op lobby, with the official unmodified Discord logo (`#5865F2`) inside the game's dark iron style. The live Client ID is `CLIENT_ID = '1587314860222324758'` in `js/discord.js`; if it is emptied the button hides and free name entry works as before. Sign-in uses a popup and the production presence Worker's OAuth2 authorization-code flow with state, PKCE (`S256`) and scope `identify` only (no bot token, bot user or extra scopes). The Worker secrets are `DISCORD_CLIENT_ID` and `DISCORD_OAUTH2` (the Discord application Client Secret), and the Discord application redirect URL is `https://ironblood-presence-qga9kt.freebuff.site/auth/discord/callback`. After sign-in the Discord username is cleaned to the game's 14-character limit, filled into both name fields, saved next to the verified numeric `discordId` (`version: 4`), and locked read-only with the line `NAME FROM DISCORD · LOCKED`; typing, paste and save paths cannot change it. A signed Worker session token is kept in `localStorage` under `ironblood.discord.session` and sent only when posting a score. The Sign out control clears `discordId` and the token, unlocks the field and returns to free name entry (the current name stays as a starting point). A Discord username that fails the game name filter is refused instead of locked in. The OAuth Worker source is **published to production** at `https://ironblood-presence-qga9kt.freebuff.site`; see `presence/README.md` for live status.
- Set your Viking name on the title screen or in a co-op lobby. It cannot be changed from the pause menu. It is saved and shown on the HUD, above your character in co-op, and on the end-of-run damage board. Names are checked against a blocked-word list (`js/namefilter.js`): rude words, slurs, and spaced, stretched or letter-swapped tricks are refused with "That name is not allowed. Please pick another." The field keeps the typed text and stays focused so the name can be edited, and class and other choices do not change. Normal names, non-English names and names with numbers work. The co-op host checks guest names too, so a guest cannot get around the filter. An old save with a refused name drops it and asks for a new name before you can start. The blocked list is never shown in the game; edit `js/namefilter.js` to update it.
- **Developer settings panel (F4):** pressing F4 opens or closes a developer settings panel without reloading the page. It is gated on the configured developer gate name; for every other name F4 does nothing, shows no hint, and the panel DOM is never built. The panel has 54 setting controls (sliders, colour pickers and toggles) plus Reset, Copy and Download buttons and a read-only JSON box (59 live controls in total) grouped into charge effects, markers/shadow, effects, projectiles, camera/scene and timings/speeds/spawning, each showing its current value beside the control. Under charge settings, `charge.readyFlash` sets the ready-pulse strength (0 turns it off) and `charge.readyFlashMs` sets its length; both update live while the panel is open and save with the other F4 settings. The charge orb is off by default (slider at 0) and can be turned back on. Changes apply at once and last until reload; the fight pauses and input is blocked while the panel is open, so dragging a slider cannot attack or move the player. Reset to defaults, Copy changed JSON and Download JSON buttons sit at the top, with a read-only JSON box showing the same text; there is no JSON import path, and malformed stored `ironblood.devSettings` is discarded on boot before the panel opens. Only settings that differ from defaults are saved in `localStorage` as one JSON object under `ironblood.devSettings`, in the form `{ "charge.orbSize": { "default": 0, "value": 1.5 } }`. The panel scrolls in phone landscape and fits the 844×390 viewport.
- **Leaderboard of past runs:** the LEADERBOARD button on the title screen opens the shared online ledger of finished runs from every online player, highest score first: player name, class, cycle, difficulty, score, bosses cleared and the date. Each finished solo or host run is saved on this device (localStorage, next to the save and the best score) and also posted to the shared leaderboard service in `presence/`, so all online players on any device see the same runs. The board merges this device's runs with up to 500 shared runs by run id (the shared copy wins a duplicate) and shows a status line: `SHARED ONLINE · N RUNS` while the service answers, or `SHARED LEDGER UNAVAILABLE — SHOWING SAVED RUNS ON THIS DEVICE` when offline; the game stays playable. A run played in co-op is shown as WARBAND with a PARTY OF N badge, the party's classes, and each player on his own line with his class and damage under ONE PARTY · EACH VIKING'S DAMAGE; solo entries look the same as before. Column headers sit exactly over their columns on desktop and phone. To slow spam, valid run posts are limited to 10 per IP in a 10-minute window and each player name has a 30-second cooldown (case-insensitive); over-limit posts get HTTP 429, while the completed run is still saved on this device. Reposting the same run id with the same name updates that run at once without waiting for the name cooldown. The same screen opens by itself after you beat the final boss, with your run marked YOUR RUN. An empty board shows a clear message, and a back button returns to the main menu. Audit and soak checks can opt in to a local board with `?board=local` (or `localStorage.ironblood.boardMode = 'local'`): the status line reads `LOCAL BOARD · AUDIT MODE — NOT SHARED`, runs stay on the device and no shared fetch or post is made. Known audit runs (`probe-` ids and the earlier recorded test ids) are hidden from the shared board on the client; the Worker source adds a token-guarded `POST /leaderboard/cleanup` route for permanent removal once published. Practice runs and runs you quit early are not recorded. The end-of-run damage board still shows on the saga result screen (SAGA SUMMARY after a win). Both the victory ledger and the Saga Complete card fit the screen and scroll inside their card on desktop and phone while the action buttons stay pinned and visible: the ledger footer has QUIT TO MAIN MENU and SAGA SUMMARY, and Saga Complete has NEW CYCLE (or TRY AGAIN) and QUIT TO MAIN MENU; online players also get LEAVE THE RAID / CLOSE THE LONGHOUSE. Every title, lobby, join-pick, pause, duel-result, end and ledger button carries an inline icon (the HUD pause button is a pause icon too), and dynamic labels keep it.
- **Charged attack:** hold the attack button (left mouse, J/K, or the phone STRIKE button) for 0.18 s before charging begins; a tap shorter than that is a normal light attack with no charge and no stamina drain. After the hold delay the character stays in the normal stance and a colour/brightness tint builds in the weapon's colours; at full charge the tint pulses bright and stays ready for 4 s (`CHARGE_READY_WINDOW`), and the sprite gives one quick weapon-colour ready pulse as that window opens. The last 2 s (`CHARGE_WARN_TIME`, 5 Hz) flash as a warning. If the window expires the tint drops to normal, CHARGE FADED shows, and the held button does nothing more until it is released; a fresh light tap then gives a normal light hit. Release before expiry returns the sprite to normal and fires the charged hit. Charging drains stamina slowly; if it reaches zero, the charge cancels into a normal light attack. Charged hits use the weapon's heavy shape and add damage, reach and a bigger hit reaction (a full charged hit always staggers a stage foe). The same hold-delay and ready rules apply to every class with its own charge time. In co-op the host simulates the charge and the released hit, and the snapshot sends each player's charge tint state, ready-window timer (`crt`), expired-hold flag (`cex`), stamina and hit so every screen shows them.
- **Stamina bar:** your stamina is shown as a green bar directly under the health bar at top left, matching its width and style. It drains smoothly while charging and refills after a short pause; below 25% it turns red. It is readable on desktop and phone and works in solo, co-op and PvP, where it always shows your own stamina. Other players keep their own party health bars as before. There is no stamina circle on the player model.
- **Blood and sound toggles:** the BLOOD and SOUND buttons (top right on the title screen, beside Pause in a fight) turn hit blood and sound on or off. SOUND stays the mute. On the title screen and the pause screen, two sliders below SOUND set the MUSIC level and the EFFECTS (sound effects) level from 0 to 100 %; changes apply at once, also while you drag, and both levels are saved with your saga. The sliders show only while SOUND is on: when SOUND is off they hide and the layout closes up, and the saved levels come back when SOUND is turned on again. On a phone each slider is a 44 px tall strip with a large thumb for a finger. The blood setting is saved with your saga. Blood drops are pooled and short-lived, and they draw under the fighters, attack markers and HUD.
- **Saved progress:** your saga, name, class, difficulty, volumes and blood setting save on this device. If storage is full or blocked, the title screen shows `SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS DEVICE.` and the game stays playable without saving; a later successful save clears the note. Corrupt, truncated, oversize or type-swapped saved data is recovered safely to defaults on a cold load without throwing or freezing; oversized arrays and names are scanned only up to bounded prefixes, and the stored best score is clamped from 0 to 1,000,000,000. When the stored save was damaged and reset, the title screen shows a clear `SAVED PROGRESS WAS DAMAGED` warning explaining that the saved saga could not be read, old progress was lost, and a fresh saga was started; the bad key is removed and the fresh save is written. Open tabs share save changes as they happen. Saved data carries `version: 4`; older saves without a version (or with an older one) are migrated in place. Version 4 adds `discordId` (`""` for unlinked saves, or a verified numeric Discord user id when signed in). A save from a newer version is backed up under `ironblood.save.future`, the main key is removed and the game starts fresh with a `SAVE FROM A NEWER VERSION` title alert; if the backup cannot be written the newer save is left untouched and protected from overwrite. If storage is cleared in another tab while the game is open, the menu resets to a fresh saga and shows `SAVED PROGRESS WAS CLEARED`; a run in progress stays playable with a warning notice, and the saved best score resets if its key is removed. An explicit null or unreadable version counts as damaged. If another tab writes a corrupt save while the title screen is open, the menu resets to a fresh saga with `SAVED PROGRESS WAS DAMAGED`; a run in progress keeps playing.
- **Connection and service failures during play:** a storage quota error while a run is active shows a clear notice inside the fight and the run stays playable; the notice clears after the next successful save. Going offline mid-run shows `OFFLINE — NO CONNECTION. PROGRESS SAVES ON THIS DEVICE.` while the solo or host fight keeps running, and coming back online shows `BACK ONLINE.`. A co-op or duel guest who loses the browser connection returns to a playable menu with a specific message (`OFFLINE — THE RAID ENDED. YOU CAN PLAY SOLO UNTIL YOU RECONNECT.` or `OFFLINE — THE DUEL ENDED. YOUR SOLO SAGA IS UNCHANGED.`). A presence or leaderboard error or timeout shows the normal unavailable status, keeps saved runs visible and leaves the game playable; a finished run that fails to post still stays saved on this device with `SHARED LEDGER UNAVAILABLE — THIS RUN IS SAVED ON THIS DEVICE.`. A dead or silent PeerJS broker fails cleanly: hosts time out after 8 seconds with `Could not reach the online service. Check your connection and leave to try again.`, the host button is disabled, and leaving returns to a playable menu; guests see the same clear failure and return to the menu.
- Beat all 10 bosses to finish the cycle, then start a harder New Cycle.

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
| 9 | Hrímgrim the Storm-Smith | The Storm-Howe |
| 10 | Níðhöggr the Barrow-God | The Storm-Howe |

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
js/settings.js        developer settings registry and live tuning store (IB.Settings, IB.Tune)
js/devpanel.js        lazy F4 developer settings panel (IB.DevPanel)
js/game.js            game loop, fight rules, co-op, PvP duels, save data, input, DOM HUD
js/audio.js           Web Audio sound effects and music (IB.Audio)
js/presence.js        live online player count heartbeat + menu badge (IB.Presence)
js/discord.js         Discord sign-in client: popup start, origin/nonce check, one-time code redeem (IB.DiscordAuth)
js/leaderboard.js     shared online leaderboard client: fetch, merge and submit runs (IB.Leaderboard)
js/namefilter.js      blocked player names (the one file to edit to update the list)
js/enemysprites.js    generated stage-foe sprite data
js/enemyart.js        pixel-art stage foes, death animations and health pickups
js/art.js             runtime character drawing (IB.Art, IB.Draw)
js/sprites.js         sprite sheet frame data and animator (IB.Sprites)
js/fxart.js           pixel-art boss attack effects (IB.BossFx)
js/bossart.js         boss art (IB.BossArt)
js/arenaart.js        arena backgrounds and weather (IB.ArenaArt)
js/vendor/peerjs.min.js  online co-op transport (MIT)
assets/               sprites, FX strips, class portraits, axe boon icons (assets/icons/boons/axe/), Discord logo (discord-logo.svg), audio
tests/                Node tests (core, leaderboard, leaderboard-state, readyflash, presence, discord, perf, ui, refactor, settings, art-splits, boss-arena-splits, game-splits, small-splits, sprite-fx-splits, round-3/6/7/8/9/10 regressions, complexity)
presence/             tiny Cloudflare Worker + D1 service for the online player count and shared leaderboard
tools/                asset build scripts (including make_sigrun_axes.py and make_axe_boon_icons.py), browser-perf.js, post_discord.sh
assets/sprites/candidates/  three Sigrún axe candidate sheets (previews; the double-bit sheet is live in sigrun.png)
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
npm test                # 270 tests: unit, edge, integration, leaderboard, ready flash, presence, Discord sign-in, spawn safety, boss phase-2 balance, UI wiring/security, refactor, settings, split helpers, round-3/6/7/8/9/10 regressions, complexity and perf budgets
npm run test:coverage   # line/branch coverage for js/core.js
```

`tests/core.test.cjs` (80 tests) covers every `IB.Core` helper: cycle
scaling, boon power and boss scaling, weighted boon rolls (all four classes,
fixed RNG), ground hit shapes at centre/edge/outside points, run sorting,
save parsing, name/HTML/colour sanitising, co-op name resolution, party run
records and fresh saga state, the co-op input signature and full-snapshot
refresh rules, projectile flight, the charge ready-pulse envelope and once-per-charge start rule, the class lock and volume-panel rules,
boundary and malformed-input cases (bad `bossCount`, negative/NaN caps,
non-finite numbers, malformed parties and boon lists), plus integration tests
from a saved run to the boss scale and from a finished party to a cleaned
leaderboard record. `tests/leaderboard.test.cjs` (5 tests) covers shared run merging and ordering, reply parsing, fetching and posting finished runs, hiding known audit/soak run ids and the opt-in local board mode (no shared fetch or post); `tests/leaderboard-state.test.cjs` (3 tests) covers the game-side shared board state: a failed fetch clears stale shared runs and shows the offline status, a successful submit reloads the full shared list so the count includes every run, and local board mode keeps the audit status; `tests/readyflash.test.cjs` (3 tests) covers the ready pulse firing once at the ready moment, not repeating while the window stays open, resetting for a new charge, turning off at strength 0, respecting `readyFlashMs`, using each class's existing weapon colour, and drawing only on the sprite (no ground circle or orb). `tests/ui.test.cjs` (50 tests) holds static wiring and
security checks (pause class lock, volume panel, snapshot buffers, timer
cleanup, guarded sends, escaped leaderboard rows, guest wire sanitising,
colour sinks through `Core.safeColor`, single boss palette export,
single-pass Fafnir flame, per-round FX plan and prewarm eviction/release,
no inline handlers, external scripts, unsafe sinks or webhook URLs, the
Sigrún live double-bit axe sheet hash and every-frame axe check, the three
axe boon icon variants, and the shipped Skarn death-frame anchor decoded
from the PNG, the axe hit-flash frame 38 silhouette, and the 400-entry charge
tint/rim cache eviction behaviour, and the shared online leaderboard wiring). `tests/settings.test.cjs` (9 tests) covers
the verified Discord developer gate (exact username `_king_pigeon_`, no panel DOM or code for other names or typed names without a linked account), the 55-key
settings registry (defaults, ranges and colours, every key wired to its
consumer, live ready-flash strength/length updates, `boss.transformations` host-to-guest sync and 10-boss overlay hooks), the changed-only JSON export and localStorage shape, reset and
reload behaviour, and the lazy panel controls, copy/download/reset buttons,
slider isolation and F4 handling. `tests/refactor.test.cjs`
(8 tests) checks the six rewritten functions and their helpers stay under 10
decisions, guest snapshot lists and trail points reuse objects with steady
counts across changing sizes and shape flips, class attacks keep their
shapes/damage/charge tiers/counters, host player simulation covers charging,
release, stamina, block, attacks, movement and dash, boss phases cover intro,
cast/recover, rage, breath and dying anchoring, enemy waves cover spawn
order/hard waves/timers/steering/shots/separation, upgrade buying covers
solo, practice, co-op sync and refusals, and keyboard repeat/action guards
keep their preventDefault rules. `tests/spawn-safety.test.cjs` (6 tests) covers
the co-op two-moving-player spawn rule, obstacle clearance in the Storm-Howe,
single/co-op placement across live player movement, bounded tries with the
furthest-open fallback, separated fallback spawns and spawn-time-only planning.
`tests/presence.test.cjs`
(20 tests) covers the menu count text and fallback words,
heartbeat/leave/error behaviour, HTTP/JSON/network/timeout failures,
in-flight refresh collapsing and late replies after stop, hidden-menu
cadence, no repeat announcements for an unchanged count, and the real
`presence/worker.js` logic against a fake D1 database (heartbeats, leave,
stale-row expiry, bad ids, origin checks, CORS, per-database schema/cleanup
state, malformed bodies/headers/count rows, 413/405/503, shared leaderboard
GET/POST, run sanitising, size caps and origin rules), plus streamed request-body caps that cancel oversized uploads mid-stream, UTF-8 chunks split across reads, and the aggregate `COUNT(*)` reply on POST. `tests/presence.test.cjs` (21 tests) also covers the read-side Discord-id filter and schema-setup purge (a signed row shows, unsigned/blank rows are hidden and deleted, and a signed POST still works), the atomic per-IP fixed-window quota (20 parallel posts accept exactly 10), per-name cooldown limits, the same-id update exemption, limit-table cleanup and throttling, malformed stored limit rows, and origin/size/shape checks running before the limit tables, plus the token-guarded `POST /leaderboard/cleanup` admin route (503 when no token is set, 403 for a bad token, 400/413 bad bodies, 405 for other methods, only listed ids deleted and idempotent re-runs). `tests/round8.test.cjs` (3 tests) covers old-save migration with versioned writes, future-save backup/protection, storage cleared while open in the menu and mid-run, focus-loss pause/reset rules and audio resume wiring. `tests/round9.test.cjs` (7 tests) covers save v1/v2 to v3 migration chains, explicit null version, corrupt mid-migration, quota failure and recovery, two-tab valid/damaged storage sync, PvP and co-op host-silence rules, guest pause-card cleanup, duplicate/out-of-order packets and same-peer reconnect, rematch/restart/menu and pagehide timer cleanup, and the host resume rival-silence clock. `tests/round10.test.cjs` (7 tests) covers hidden/blurred guest neutral cancel input, waking guest host-silence grace, host pause clearing remote charges and input flags, hidden upgrade auto-pick guard and deadline shift, focused-name flush on pagehide, bfcache pageshow online reset, double boss-kill and all-down races during the death animation, and game-over summary/menu handlers. `tests/perf.test.cjs` (6 tests) keeps the hot pure helpers, projectile flight
and the 20 Hz co-op helpers inside generous time budgets. The round-2 split
guards cover the extracted helpers and their behaviour: `tests/art-splits.test.cjs`
(6 tests), `tests/boss-arena-splits.test.cjs` (3), `tests/game-splits.test.cjs`
(7), `tests/small-splits.test.cjs` (3) and `tests/sprite-fx-splits.test.cjs`
(4). `tests/complexity.test.cjs` (1 test) scans every named function in
`js/*.js` (except the generated data-only `js/enemysprites.js`) and
`presence/worker.js` and fails if any function reaches 10 decisions under the
Part A heuristic (1 + `if`/`for`/`while`/`case`/`catch` + `&&`/`||`/`?`).

The suite also covers the extra hard wave rules, unseen-boon weighting and saved history, floor-plane aim/hit/block helpers, the new 0.18 s charge hold delay, `inFloorLine`/`inFloorCone` floor-plane enemy markers, the stamina bar and pause-name rules, the ten-boss rotation/scaling/cycle and leaderboard counts, the two new lords and stages, the run-in-progress class lock and main-menu end-run confirm, and the PvP room, host-authoritative combat, HUD, rematch and disconnect wiring.

Current result: 271 tests pass (core 80, leaderboard 5, leaderboard state 4,
ready flash 3, perf 6, presence 21, discord 9, UI 50, refactor 8, spawn safety 6, boss phase-2 balance 9, settings 9, art splits 6,
boss/arena splits 4, game splits 7, small-module splits 3, sprite/fx splits 4,
round-3 integration 4, round-6 abuse/accessibility 7, round-7 failure and save
warning 8, round-8 save/storage/focus 3, round-9 save/network/rematch 7,
round-10 visibility/sleep/save/race 7, complexity 1); `js/core.js` is at 100 % lines, 99.36 % branches and
100 % functions. Round 6 added `tests/round6.test.cjs` for corrupt/oversize
saves, presence count caps, the 500-row shared board cap, best-score clamping,
prototype-key/flood rejection, snapshot field sanitisation and
keyboard/focus/reduced-motion wiring. Round 7 added
`tests/round7.test.cjs` for damaged-save detection and recovery, the title
warning, quota/offline notices, guest offline exits, dead-broker timeout and
errors, and failed shared-run submits. The Worker and D1 schema are live
on Freebuff Sites **production** with `/presence`, `/leaderboard`, the guarded
`POST /leaderboard/cleanup` route and the round-11 Discord OAuth routes; every
named function in the shipped JavaScript and Worker is under 10 decisions.
Production now requires a signed-in Discord session to post a score; reading
the board stays open, and stored runs without a Discord id are hidden on read
and purged during schema setup. The public board currently returns zero runs. Round 8 added `tests/round8.test.cjs` and
updated the core, leaderboard, presence and integration tests. Round 9 added
`tests/round9.test.cjs` and updated `tests/round3-integration.test.cjs` so a
corrupt other-tab save on the menu now resets to a fresh saga instead of being
ignored. Round 10 added `tests/round10.test.cjs` and updated the round-8
focus/visibility sandbox for the new hidden-input and wake helpers. Round 11
added `tests/discord.test.cjs` (9 tests) for config-hidden behaviour, the
official logo/wording, save v4 `discordId` migration, popup origin/nonce and
one-time-code redemption, Worker auth start/callback/session with state, PKCE
and `identify` only, and the name lock/sign-out paths. The round-8 cleanup route
and round-11 Discord auth routes are published in production; the leaderboard
POST now also requires a Worker-verified Discord session token (401
`discord_sign_in_required` without one).

`tests/boss-phase2-balance.test.cjs` (9 tests) covers the transformation
immunity window (including a two-player burst on the trigger frame), the
0.75× damage-taken multiplier for light, charged and boon/DoT raw damage,
the 1.15× damage-dealt and 1.06× chase-speed multipliers, unchanged tells and
recovery, the host snapshot `tf`/`im` sync, guest handling and the F4
toggle-off path. `npm run test:coverage` keeps `js/core.js` at 100 % lines.

The browser-only code (loop, canvas, audio, PeerJS, DOM) is checked in a real
browser at 1280×720 and 844×390 (touch) with the console open. The 2026-12-28
follow-up also checked the F4 name gate, live settings, JSON export/reset,
charge particles, Sigrún's axe frames, the block ring on all four classes on
desktop and phone, the ready flash on desktop and phone touch for all four
classes, the F4 live ready-flash controls, the shared leaderboard across two
browser contexts (including offline fallback), the guest's own ready pulse in
co-op, and the online co-op/PvP smoke checks, including a
host + guest co-op smoke test, a two-context PvP duel through the public
PeerJS broker (create room, join by code and invite link, fight to a win,
rematch, pause sync, and both disconnect directions), and a live player-count
check with two and three open pages going up and back down, zero and dropped
connection fallback text, and the count badge at desktop and phone widths. Audit round 4 repeated the live browser checks with a real-input 20+ minute solo session, a real-input ten-boss clear under the Halvar class (rank #1 on the live board at the time of the round-4 check), 4× and 6× CPU throttling, Slow 3G asset loading, flaky co-op join/drop recovery, a ~3-minute title/paused idle run, and a cache-busted check of the arena gradient cache. Audit round 5 added the arena 0 live gradient cache (0 gradients per later frame), a 20-minute real-input Long Tasks timeline, a 75-frame pixel diff of all five arenas against the stored baseline, relay-only co-op with 20 % data-channel loss and a 9 s blackout, a PvP duel smoke check, and live perf, desktop, 2560×1440 and phone touch checks. Audit rounds 6, 7 and 8 added the save/wire abuse pass, corrupt-save warning and play-time failure handling, and the round-8 update: guarded Worker cleanup source, opt-in local board and client test filter, save versioning, storage-cleared/future-save handling, focus-loss pause and audio resume. Audit round 9 added live co-op/PvP stress (third player, pause/resume, silent host, rematch), save migration/quota/two-tab checks, a 50 s two-player raid soak, and a real-fight frame-time, draw-call, heap, long-task and input-latency sample. Audit round 10 added a full 30-minute two-player co-op raid soak with a host-hidden recovery test, edge-case checks for rematches/menus, quitting during boss death, double boss kills, tab-close name saves, sleep/wake visibility changes and held charges, and per-arena real-fight frame-time, draw-call, heap, long-task and input-latency measurements across all five arenas. See `docs/CODE-REVIEW.md` Parts J, K, L, M, N, O and P. `tools/browser-perf.js` adds an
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
Core.chargeHoldStep(0.1, 0.05);             // { holdT: 0.15, started: false } (0.18 s delay)
Core.chargeReadyStep(3.7, 0.2);             // { readyT: 3.9, remaining: 0.1, warning: true, expired: false }
Core.inFloorLine(px, py, x, y, angle, length, width);   // floor-plane line marker hit test
Core.inFloorCone(px, py, x, y, angle, half, reach);     // floor-plane cone marker hit test
Core.floorMeleeHits({ shape: 'cone', angle: 0, arc: 0.9, range: 110 }, 0, 0, 90, 60 * Core.GYS, 20); // true
Core.inCone(px, py, x, y, angle, half, reach); // hit test for a cone marker
Core.resolvePlayerName('  RAGNAR ', 'ASTRID', isAllowed); // { name: 'RAGNAR', rejected: false }
Core.cleanParty([{ name: '<b>FREYA</b>', cls: 'astrid', dmg: 42.6 }], ['bjorn', 'astrid']); // [{ name: 'bFREYA/b', cls: 'astrid', dmg: 43 }]
Core.safeColor('#ff8a3a', '#c65a3a');        // '#ff8a3a' (only #rgb/#rgba/#rrggbb/#rrggbbaa pass)
Core.projectileFlight(0.5, 2);               // { lift, shadow } visual height and floor-shadow scale
Core.projectileShadowSpec(9, 0.5, 2);       // { lift, scale, radius, alpha } shared floor shadow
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
- **Online player count and shared leaderboard:** a tiny Cloudflare Worker with D1 tables, hosted on Freebuff Sites **production** at https://ironblood-presence-qga9kt.freebuff.site. Source and manifest are in `presence/` (`worker.js`, `manifest.json`, `schema.sql`, D1 binding `PRESENCE_DB`, Worker secrets `DISCORD_CLIENT_ID`, `DISCORD_OAUTH2` and `LEADERBOARD_ADMIN_TOKEN`); the client endpoints are the `ENDPOINT` constants in `js/presence.js` and `js/leaderboard.js`. `GET /presence` returns the current live count; `POST /presence` records a heartbeat or leaves with `{"id":"...","leave":true}`. `GET /leaderboard` returns up to 500 shared runs and stays open to everyone. `POST /leaderboard` now requires `Authorization: Bearer <Worker-signed Discord session token>` from `/auth/discord/session`; without one it returns HTTP 401 `{ "error": "discord_sign_in_required", "message": "Sign in with Discord to post a score." }`. The verified Discord id is stored in `runs.discord_id` and never returned publicly; stored rows with no/blank Discord id are hidden on read and deleted during schema setup, so unsigned rows can never show. A valid post upserts one finished run, returns the aggregate run count without re-reading the board, and keeps the 10-per-IP / 30-second-name limits. Request bodies are streamed and cancelled as soon as they pass the byte cap (256 bytes for presence, 4096 for leaderboard). Presence sessions expire after 20 s and stale rows are cleaned at most every 30 s. `POST /leaderboard/cleanup` is guarded by `Authorization: Bearer <LEADERBOARD_ADMIN_TOKEN>` (deletes only listed run ids; `presence/cleanup-round8.json` holds the 30 known audit/test ids). The production cleanup reply was `{"ok":true,"deleted":30,"count":2}`; the two unsigned rows (`WE WE`, `Sung Jin Woo`) were then deleted by the schema-setup purge, and `GET /leaderboard` returns `{"runs":[],"limit":500}`. Production `presence/worker.js` is 38,537 bytes, SHA-256 `6439b7b1fdf7a574873f43ffbd1741dbb87976faaacc5e2767a5583fc98dec32`; manifest `presence/manifest.json` is SHA-256 `fe16b247f5c4312c34f4d4acf85fbb2629332a7bf76d7a8bba38b50b1375607d`. A real Discord sign-in/sign-out round-trip is waiting on Campbell's Discord login and redirect URL confirmation.
- **Render** can serve the same repo as a free static site from `render.yaml`: service name `ironblood`, publish path `.`, no build command.
  If the name `ironblood` is already taken on Render, change `name:` in `render.yaml` to `ironblood-game` and push; the address becomes https://ironblood-game.onrender.com.

## Credits

Character and stage-foe art, authors and licences are listed in [CREDITS.md](CREDITS.md). Enemy shot and sky-rain spell strips come from DevWizard (*Pixelart Spells*, CC0) and Skarn's spawn skeleton and bones from r0ar (*Skeleton Sprite*, CC0). The only CC BY 4.0 sources are Admurin (*Enemy Galore I*), chierit (*Elementals: Water Priestess*, *Boss: Frost Guardian* and *FREE Cthulu*), spuispuin (win jingle) and Matt Firth (shikashipx) / game-icons.net (boon icons); the rest are CC0. Fonts load from Google Fonts. Online co-op and PvP duels use PeerJS (MIT; licence text in `js/vendor/peerjs.LICENSE.txt`). The Sigrún live sheet, class portrait and axe candidates use frames from LuizMelo's *Hero Knight 2* (CC0); the three axe boon icons in `assets/icons/boons/axe/` are edits of Matt Firth's (shikashipx) pack icons under CC BY 4.0 and are listed in [CREDITS.md](CREDITS.md).
