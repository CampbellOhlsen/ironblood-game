# IRONBLOOD — art and audio credits

The characters, small stage foes and boss attack effects in IRONBLOOD use
free pixel-art sprite packs from these sources. All packs are CC0 or CC BY
4.0 (commercial use allowed). Arena backdrops, hazards, particles, UI,
health pickups and the old code-drawn fighters and attack shapes (kept only
as a fallback) are drawn by this project. Every player, boss, small stage
foe and boss attack sprite comes from the packs listed below; none of them
are drawn by game code or by a generator.

All music and sound effects are real recordings or tracks from free online
sources with CC0 1.0 or CC-BY 4.0 licences. They are listed in the music and
sound effects section below. License texts are in `assets/audio/licenses/`.

| In-game character | Art used | Author | Source | Licence |
|---|---|---|---|---|
| Bjorn (player look) | Medieval Warrior Pack 2 (`Idle`, `Run`, `Attack1-3` edited to remove the weapons so the attacks are bare-fisted, `Take Hit`, `Death`) | LuizMelo | https://luizmelo.itch.io/medieval-warrior-pack-2 | CC0 1.0 |
| Astrið (player look) | Huntress (`Idle`, `Run`, `Attack1-3`, `Take hit`, `Death`) | LuizMelo | https://luizmelo.itch.io/huntress | CC0 1.0 |
| Halvar (player look) | Free Knight, all 8 directions (`idle`, `run`, `attack`, `attack2`, `hurt`, `death`) | Sova Digital | https://sovdigital.itch.io/free-top-down-asset-pack (free item: https://sovdigital.itch.io/free-knight) | Free pack licence (see below) |
| Sigrún (player look) | Free Knight, red/gold colour variation, all 8 directions (same rows) | Sova Digital | https://sovdigital.itch.io/free-top-down-asset-pack | Free pack licence (see below) |
| Skarn the Bonecrusher | Free Hellhound, all 8 directions (`idle`, `run`, `attack`, `death`) | Sova Digital | https://sovdigital.itch.io/free-top-down-asset-pack (free item: https://sovdigital.itch.io/free-hellhound) | Free pack licence (see below) |
| Syldr the Ash-Priestess | Evil Wizard 3 (`Idle`, `Run`, `Attack`, `Get hit`, `Death`) | LuizMelo | https://luizmelo.itch.io/evil-wizard-3 | CC0 1.0 |
| Vargr the Winter-Fang | Free Spectral Wolf, all 8 directions (`idle`, `run`, `attack`, `death`) | Sova Digital | https://sovdigital.itch.io/free-top-down-asset-pack | Free pack licence (see below) |
| Fáfnir the Gravewyrm | Grotto-escape-2 boss dragon (`idle`, `breath`, `tail`) from *Sideview Fantasy Patreon Collection* | ansimuz | https://opengameart.org/content/sideview-fantasy-patreon-collection | CC0 1.0 |
| Mordred the Drowned King | Medieval King Pack 2 (`Idle`, `Run`, `Attack1-3`, `Take Hit`, `Death`) | LuizMelo | https://luizmelo.itch.io/medieval-king-pack-2 | CC0 1.0 |
| Rán the Tide-Weaver | Elementals: Water Priestess, free set (`01_idle`, `02_walk`, `07_1_atk`, `13_take_hit`, `14_death`) | chierit | https://chierit.itch.io/elementals-water-priestess | CC BY 4.0 |
| Eirvíg the Crimson Valkyrie | Free Blade Assassin (base form), all 8 directions (`idle`, `run`, `attack`, `attack2`, `attack3`, `death`) | Sova Digital | https://sovdigital.itch.io/free-top-down-asset-pack (free item: https://sovdigital.itch.io/free-blade-assassin) | Free pack licence (see below) |
| The Ironblood | Demon (`demon-idle`, `demon-attack-no-breath`) from *Gothicvania Patreon's Collection* | ansimuz | https://opengameart.org/content/gothicvania-patreons-collection | CC0 1.0 |

## Sova Digital free top-down pack (8-direction art)

Eight-direction sprites for Halvar, Sigrún, Skarn, Vargr, Eirvíg and four
stage foes (Draugr Thrall, Rime Wolf, Frost Howler, Wyrmfire Kobold) come from
the free **Free Top-Down Asset Pack** by **Sova Digital**:
https://sovdigital.itch.io/free-top-down-asset-pack

- Licence (pack page and LICENSE.txt in each ZIP): free for unlimited personal
  and commercial games; modify freely; credit appreciated but not required.
  No reselling or sharing the sprites as assets, original or modified, and no
  use in datasets or NFTs. Copies of the licence texts: `assets/sprites/licenses/sova-free-*-LICENSE.txt`.
- **itch.io AI disclosure line on the pack page:** the pack page shows the
  **AI Disclosure** badges **AI Assisted** and **AI Graphics** (tags "AI Assisted",
  "AI Graphics"). Earlier tasks asked for no AI art; this pack is used now on the
  owner's explicit request. The disclosure is recorded here as asked.
- Used sheets: Free Knight (base + red/gold colour variation), Free Hellhound,
  Free Spectral Wolf, Free Blade Assassin (base form), Free Skeleton, Free
  Goblin Scout, Free Wolf (arctic and black colour variations). Each source
  sheet has 8 rows in the order S, SE, E, NE, N, NW, W, SW, with frame size,
  feet pivot and FPS in its JSON. `tools/build_sprites.py` and
  `tools/build_enemy_sprites.py` cut the frames and repack them into 8 columns
  (E, SE, S, SW, W, NW, N, NE) with a `dirs` map per animation row, keeping the
  pack's feet pivot and a small darkening tint for the muted arena palette.
- Full pack record: `assets/sprites/licenses/SOURCES.md`.

### 8-direction coverage

Facing snaps to the nearest of 8 directions (E, SE, S, SW, W, NW, N, NE). A
sheet with a `dirs` row map is drawn as it is; when a direction row is missing
the current side-view sprite is used (mirrored / widened / leaned).

| Fighter | True 8-direction art from Sova Digital | Missing directions (current sprite kept) |
|---|---|---|
| Halvar, Sigrún | yes (Free Knight, base and red/gold) | none |
| Björn, Astrið | none | all 8: E, SE, S, SW, W, NW, N, NE |
| Skarn, Vargr, Eirvíg | yes (Hellhound, Spectral Wolf, Blade Assassin) | none |
| Syldr, Fáfnir, Mordred, Rán, The Ironblood | none | all 8 |
| Draugr Thrall (skel), Wyrmfire Kobold (goblin), Rime Wolf (wolfwhite), Frost Howler (wolfgray) | yes | none |
| Other 12 stage foes | none | all 8 |

The pack's Footsoldier is a modern rifleman (helmet, rifle, modern kit), so it
is not used for the Viking classes. The pack's Villager has no attack or
death clips. Both Björn (unarmed brawler) and Astrið (spear huntress) keep
their current sprites. The pack's effects (Effects Sampler, Blood Splash,
Ground Decals and the spell/projectile effect packs) now replace the old
combat effects; see "Sova Digital effect packs" below.

## Small stage foes

Every stage before a boss has its own melee and ranged foe set, themed to
that boss. `tools/build_enemy_sprites.py` repacks the source frames into 16
sheets under `assets/sprites/enemies/`, one per enemy. Each sheet has idle,
move, attack and death rows from its source pack. Licence files for these
packs are in `assets/sprites/enemies/licenses/`.

| Stage / boss theme | Foe set, role and in-game name | Art used (pack and animations) | Author | Source | Licence |
|---|---|---|---|---|---|
| 1 · Skarn the Bonecrusher (Ashen Pit) | Ashen Draugr — Draugr Thrall (melee) | Free Skeleton, all 8 directions (`idle`, `run`, `attack`, `death`) | Sova Digital | https://sovdigital.itch.io/free-top-down-asset-pack (free item: https://sovdigital.itch.io/free-skeleton) | Free pack licence (see below) |
| 1 · Skarn the Bonecrusher (Ashen Pit) | Ashen Draugr — Ash Wraith (ranged) | *Gothicvania Patreon's Collection* — Ghost (`ghost-idle`, `ghost-appears`, `ghost-shriek`, `ghost-vanish`) | ansimuz | https://opengameart.org/content/gothicvania-patreons-collection | CC0 1.0 |
| 2 · Syldr the Ash-Priestess (Ashen Pit) | Cinder Brood — Cinder Worm (melee) | *Fire Worm* — Worm (`Idle`, `Walk`, `Attack`, `Death`) | LuizMelo | https://luizmelo.itch.io/fire-worm | CC0 1.0 |
| 2 · Syldr the Ash-Priestess (Ashen Pit) | Cinder Brood — Ember Spore (ranged) | *Monsters Creatures Fantasy* — Mushroom (`Idle`, `Run`, `Attack`, `Death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy | CC0 1.0 |
| 3 · Vargr the Winter-Fang (Frozen Pass) | Winter Pack — Rime Wolf (melee) | Free Wolf, arctic colour variation, all 8 directions (`idle`, `run`, `attack`, `death`) | Sova Digital | https://sovdigital.itch.io/free-top-down-asset-pack (free item: https://sovdigital.itch.io/free-wolf) | Free pack licence (see below) |
| 3 · Vargr the Winter-Fang (Frozen Pass) | Winter Pack — Frost Howler (ranged) | Free Wolf, black colour variation, all 8 directions (`idle`, `run`, `attack`, `death`) | Sova Digital | https://sovdigital.itch.io/free-top-down-asset-pack (free item: https://sovdigital.itch.io/free-wolf) | Free pack licence (see below) |
| 4 · Fáfnir the Gravewyrm (Frozen Pass) | Wyrmfire Brood — Magma Maw (melee) | *Monsters Creatures Fantasy 2* — Mimic (`idle_transformed`, `walk`, `attack_1`, `death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy-2 | CC0 1.0 |
| 4 · Fáfnir the Gravewyrm (Frozen Pass) | Wyrmfire Brood — Wyrmfire Kobold (ranged) | Free Goblin Scout, all 8 directions (`idle`, `run`, `attack`, `death`) | Sova Digital | https://sovdigital.itch.io/free-top-down-asset-pack | Free pack licence (see below) |
| 5 · Mordred the Drowned King (Drowned Hall) | Drowned Court — Drowned Claw (melee) | *Enemy Galore I* — Crab (`Idle`, `Run`, `Attack A`, `Death`) | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 5 · Mordred the Drowned King (Drowned Hall) | Drowned Court — Deep Gazer (ranged) | *Monsters Creatures Fantasy* — Flying Eye (`Flight`, `Attack`, `Death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy | CC0 1.0 |
| 6 · Rán the Tide-Weaver (Drowned Hall) | Tide and Mist — Brine Slime (melee) | *Monsters Creatures Fantasy 2* — Slime (`idle`, `walk`, `attack`, `death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy-2 | CC0 1.0 |
| 6 · Rán the Tide-Weaver (Drowned Hall) | Tide and Mist — Mist Wraith (ranged) | *Evil Wizard 2* — Idle, Run, Attack 1, Death | LuizMelo | https://luizmelo.itch.io/evil-wizard-2 | CC0 1.0 |
| 7 · Eirvíg the Crimson Valkyrie (Doomspire) | Crimson Chorus — Crimson Bat (melee) | *Monsters Creatures Fantasy 2* — Bat (`fly`, `attack`, `death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy-2 | CC0 1.0 |
| 7 · Eirvíg the Crimson Valkyrie (Doomspire) | Crimson Chorus — Blood Acolyte (ranged) | *Evil Wizard* — Idle, Move, Attack, Death | LuizMelo | https://luizmelo.itch.io/evil-wizard | CC0 1.0 |
| 8 · The Ironblood (Doomspire) | Iron and Forge — Forge Golem (melee) | *Enemy Galore I* — Golem, No Armor (`Idle A`, `Run`, `Attack A`, `Death A`) | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 8 · The Ironblood (Doomspire) | Iron and Forge — Slag Spitter (ranged) | *Enemy Galore I* — Spiked Slime (`Idle`, `Run`, `Ability`, `Death`; `Ability` used as its ranged strike) | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |

## Sova Digital effect packs (combat, blood and spell effects)

All combat effects now come from the free Sova Digital effect packs that are
downloaded from the **Free Top-Down Asset Pack** page:
https://sovdigital.itch.io/free-top-down-asset-pack
Each pack's `LICENSE.txt` is in `assets/sprites/licenses/sova-fx-*-LICENSE.txt`.
Sheets are built into `assets/fx/sova/` by `tools/build_sovafx.py` and drawn by
`js/sovafx.js` (pooled: at most 64 front effects and 44 ground effects on
screen; no new objects during play). The art is kept, with a tint to the class
or boss colour where the effect needs it; hit areas, damage and timings are the
same as before.

| Free pack used (downloaded from the Free Top-Down Asset Pack page) | Pack page link | Used for | Licence line |
|---|---|---|---|
| Free Effects Sampler (`EffectsSamplerFree_v1.1.3`) | https://sovdigital.itch.io/free-top-down-asset-pack (items from: https://sovdigital.itch.io/effects-set , https://sovdigital.itch.io/explosion-effects , https://sovdigital.itch.io/portal-teleport-effects , https://sovdigital.itch.io/loot-pickup-effects) | Steel and fire weapon trails (8 headings) and hit sparks (8 headings), fire explosion, teleport-in spawn burst, pickup burst, ripple (charge glow), ghost mist | Free for unlimited personal and commercial games; modify freely; credit appreciated, not required; no reselling or sharing the art as assets; no datasets or NFTs |
| Free Ground Decals Sampler (`GroundDecalsSamplerFree_v1.0.1`) | https://sovdigital.itch.io/free-top-down-asset-pack | Ground decals on impacts: scorch mark embers, ground cracks, blood pool, rune circle, frost patch | same free licence line |
| Free Blood Splash (`FreeBloodSplash_v1.1.0`) | https://sovdigital.itch.io/free-top-down-asset-pack (set: https://sovdigital.itch.io/blood-and-gore-effects) | Hit blood: directional spurt (blood-pierce-spurt), blood splash medium, blood droplets | same free licence line |
| Free Projectile Effects (`ProjectileEffectsFree_v1.2.0`) | https://sovdigital.itch.io/free-top-down-asset-pack (set: https://sovdigital.itch.io/projectile-impact-effects) | Fire projectiles in flight and falling fire (8 headings, `fire/flight`), fire impact preview | same free licence line |
| Free Spell Effects (`SpellEffectsFree_v1.2.1`) | https://sovdigital.itch.io/free-top-down-asset-pack (set: https://sovdigital.itch.io/boss-spell-effects) | Energy burst (full-charge glow and release), shadow orb (water orb projectile), frost cast | same free licence line |
| Free Magic Effects (`MagicEffectsFree_v1.2.2`) | https://sovdigital.itch.io/free-top-down-asset-pack (set: https://sovdigital.itch.io/magic-ability-effects-set) | Arcane portal open/loop/close (ground teleport ring), frost explosion | same free licence line |
| Free Spell Patterns (`FreeSpellPatterns_v1.1.2`) | https://sovdigital.itch.io/free-top-down-asset-pack (set: https://sovdigital.itch.io/spell-patterns-set) | Fire nova (full-charge release burst) | same free licence line |
| Free Tornado Effects (`TornadoEffectsFree_v1.1.1`) | https://sovdigital.itch.io/free-top-down-asset-pack | Boss vortex (`fire_tornado`, tinted to the boss colour) | same free licence line |
| Free Haunted Effects (`HauntedEffectsFree_v1.2.3`) | https://sovdigital.itch.io/free-top-down-asset-pack (set: https://sovdigital.itch.io/haunted-effects) | Spectral spawn (stage-foe spawn), ghost mist (boss spawn), necrotic impact | same free licence line |
| Free Ambient Effects (`AmbientEffectsFree_v1.1.2`) | https://sovdigital.itch.io/free-top-down-asset-pack (set: https://sovdigital.itch.io/ambient-effects) | Sparks burst, ember burst, dust swirl, steam vent (smoke) | same free licence line |
| Free Weather Effects (`WeatherEffectsFree_v1.3.1`) | https://sovdigital.itch.io/free-top-down-asset-pack (set: https://sovdigital.itch.io/weather-atmosphere-set) | Wind gust rows (8 headings) for wind rings, wave lines and cone previews; lightning strike | same free licence line |

- **itch.io AI disclosure line on the pack page:** the Free Top-Down Asset Pack
  page shows the **AI Disclosure** badges **AI Assisted** and **AI Graphics**.
  That disclosure line is kept here as asked.
- No military-themed art from the pack is used (no Footsoldier, Combat Drone or
  similar); effects only, characters are as before.
- Old effects kept because the pack has no matching effect: falling rocks,
  earth spikes and water geysers (`rocks`, `earth_spike`, `geyser`), the vector
  debris shards, the dash afterimage ghost, and the code-drawn charge ring,
  stamina ring and ground hit-area outlines. See "Boss attack effects" below.

## Boss attack effects

These effect sprites are original pixel-art artwork from free packs on
OpenGameArt. They are CC0 1.0, so no credit is required; the authors are
listed here as thanks. Several of these strips are now replaced at runtime by
the Sova Digital sheets above; the ones still drawn are the earth and water
ones (rocks, earth spikes, geysers) and the vector fallbacks when a sheet is
not loaded.

| In-game use | Art used | Author | Source | Licence |
|---|---|---|---|---|
| Fire projectiles and falling fire (`fireball`, `judge`) | *Fireball Effect* (`Effects_Fire_0_01` ... `_28`, every second frame). Replaced by Sova `fire_fly` when loaded. | Cethiel | https://opengameart.org/content/fireball-effect | CC0 1.0 |
| Water orbs and geysers (`water`, `geyser`) | *Water Magic Effect* (effects `01`, `02` and `03`, 5 frames each). The water orb is replaced by Sova `shadow_orb`; the geyser strip is still drawn. | Cethiel | https://opengameart.org/content/water-magic-effect | CC0 1.0 |
| Earth spikes and falling rocks (`earth_spike`, `rocks`) | *Earth Impact Magic Effect* (effects `01` and `05`, 5 frames each). Still drawn (no earth effect in the Sova pack). | Cethiel | https://opengameart.org/content/earth-impact-magic-effect | CC0 1.0 |
| Explosions, maelstrom vortexes and the telegraphed portal ring (`explosion`, `tornado`, `portal`) | *Free Pixel Effects Pack* (`16_sunburn`, `13_vortex`, `8_protectioncircle`, 100x100 cells). Replaced by Sova `fire_explosion`, `fire_tornado` and `portal_loop` when loaded. | CodeManu (Davit Masia) | https://opengameart.org/content/free-pixel-effects-pack | CC0 1.0 |
| Wind blades on waves, lines and cones (`wind`) | *Pixel Art Spells* (`Wind Bolt.png`, 6 frames of 16x16). Replaced by Sova `wind_gust` when loaded. | DevWizard | https://opengameart.org/content/pixel-art-spells | CC0 1.0 |

- The original frames are cropped, put in order and packed side by side into
  `assets/fx/*.png` strips by `tools/build_fx.py`. No effect pixel is drawn,
traced or generated by a script.
- At runtime each strip is recoloured by luminance to match the boss attack
  colour (fire, ice, acid, water, blood). Hitboxes, damage, timings and the
  vector ground tells are unchanged.
- If an FX strip fails to load, the game falls back to the original vector
  attack shapes in `js/art.js`.

## Boon icons

The fifteen boon icons are 32x32 pixel-art cells cropped from *Shikashi's Fantasy
Icons Pack v2* (sheet `#1 - Transparent Icons.png`) by Matt Firth (shikashipx),
CC BY 4.0. No icon pixel is drawn, traced or generated by game code or by an
AI tool; the pack page carries the "No generative AI was used" tag. The
previous rune letters and hand-coded SVG weapon shapes are removed.

| Boon in game | File | Pack icon | Sheet cell (row, column) |
|---|---|---|---|
| Sword/Spear Whetstone, War Paint (weapon damage) | `assets/icons/boons/whetstone.png` | Longsword | row 5, column 1 |
| Berserker Fury (attack speed) | `assets/icons/boons/fury.png` | Lightning attack (sword with lightning) | row 3, column 2 |
| Wolfhide Boots (movement speed) | `assets/icons/boons/boots.png` | Leather boots | row 8, column 2 |
| Long Reach (reach and wider swings) | `assets/icons/boons/reach.png` | Raining arrows | row 3, column 4 |
| Jarl's Vigor (max health) | `assets/icons/boons/vigor.png` | Heart (pink heart) | row 0, column 6 |
| Second Wind (dash recharge) | `assets/icons/boons/wind.png` | Gust of air | row 3, column 12 |
| Bloodthirst (heal on hit) | `assets/icons/boons/thirst.png` | Dripping blade | row 3, column 0 |
| Rune of Ruin (critical hits) | `assets/icons/boons/ruin.png` | Fist hit (red impact burst) | row 3, column 11 |
| Iron Hide (less damage taken) | `assets/icons/boons/hide.png` | Iron armour | row 7, column 4 |
| Giant's Bane (bonus damage to a wounded boss) | `assets/icons/boons/bane.png` | Skull and bones | row 0, column 0 |
| Sweeping Edge / Sweep (wider attack area) | `assets/icons/boons/sweep.png` | Saber slash | row 3, column 1 |
| Sword Parry / Guard Stance (less damage taken) | `assets/icons/boons/parry.png` | Guard | row 3, column 8 |
| Piercing Thrust / Piercing Blow (bonus damage) | `assets/icons/boons/pierce.png` | Sai | row 5, column 8 |
| Staggering Cleave / Staggering Blow (stagger, boss damage) | `assets/icons/boons/stagger.png` | Dizzy | row 0, column 5 |
| Counter Strike / Riposte (damage after a hit) | `assets/icons/boons/counter.png` | Repeat arrow | row 2, column 6 |

- Source: https://shikashipx.itch.io/shikashis-fantasy-icons-pack, archive `Shikashi's Fantasy Icons Pack v2.zip`.
- Terms on the pack page: "You can use and edit these icons for commercial games and projects. Many of these icons were based on the designs over at game-icons.net which are CC BY 4.0. Credit 'Matt Firth (shikashipx)' and 'game-icons.net'." Licence: Creative Commons Attribution v4.0 International.
- Changes: each 32x32 cell was cropped unchanged from the transparent sheet and saved as PNG. No pixel was redrawn or recoloured.
- Licence and pack records: `assets/icons/licenses/` (`CC-BY-4.0.txt`, the pack readme and `SOURCES.md`).

## Music and sound effects

All music and sound effects are static MP3 files under `assets/audio/` and
are played with the Web Audio API in `js/audio.js`. No music or sound is
made by game code. The original audio files were converted to MP3 for
browser playback; `bossDeath.mp3` mixes two Kenney impact sounds.

| In-game use | Track or sound | File in repo | Author | Source | Licence |
|---|---|---|---|---|---|
| Menu, class pick, upgrade and end-screen music | *Medieval: Harvest Season* (`harvestseason_2.mp3`) | `assets/audio/music/menu.mp3` | RandomMind | https://opengameart.org/content/medieval-harvest-season | CC0 1.0 |
| Fight and boss music | *Heavy Boss Battle 1* (`heavy_boss_battle_1_bpm200_0.ogg`) | `assets/audio/music/fight.mp3` | MintoDog | https://opengameart.org/content/heavy-boss-battle-1 | CC0 1.0 |
| Weapon swings | `knifeSlice.ogg` from *RPG Audio* | `assets/audio/sfx/swing.mp3` | Kenney (Kenney Vleugels) | https://kenney.nl/assets/rpg-audio | CC0 1.0 |
| Hits taken | `impactPunch_heavy_000.ogg` from *Impact Sounds* | `assets/audio/sfx/hurt.mp3` | Kenney (Kenney Vleugels) | https://kenney.nl/assets/impact-sounds | CC0 1.0 |
| Enemy hits | `impactMetal_medium_002.ogg` from *Impact Sounds* | `assets/audio/sfx/enemyHit.mp3` | Kenney (Kenney Vleugels) | https://kenney.nl/assets/impact-sounds | CC0 1.0 |
| Enemy deaths | `impactPunch_heavy_002.ogg` from *Impact Sounds* | `assets/audio/sfx/enemyDeath.mp3` | Kenney (Kenney Vleugels) | https://kenney.nl/assets/impact-sounds | CC0 1.0 |
| Health pickup | `confirmation_002.ogg` from *Interface Sounds* | `assets/audio/sfx/healthPickup.mp3` | Kenney (Kenney Vleugels) | https://kenney.nl/assets/interface-sounds | CC0 1.0 |
| Boon pickup | `handleCoins.ogg` from *RPG Audio* | `assets/audio/sfx/boonPickup.mp3` | Kenney (Kenney Vleugels) | https://kenney.nl/assets/rpg-audio | CC0 1.0 |
| Boss spawn | `impactBell_heavy_001.ogg` from *Impact Sounds* | `assets/audio/sfx/bossSpawn.mp3` | Kenney (Kenney Vleugels) | https://kenney.nl/assets/impact-sounds | CC0 1.0 |
| Boss death | `impactBell_heavy_002.ogg` and `impactPunch_heavy_000.ogg` from *Impact Sounds*, mixed together | `assets/audio/sfx/bossDeath.mp3` | Kenney (Kenney Vleugels) | https://kenney.nl/assets/impact-sounds | CC0 1.0 |
| Menu buttons | `click_001.ogg` from *Interface Sounds* | `assets/audio/sfx/menuClick.mp3` | Kenney (Kenney Vleugels) | https://kenney.nl/assets/interface-sounds | CC0 1.0 |
| Win screen | *Won! (Orchestral winning jingle)* (`Won!.wav`) | `assets/audio/sfx/win.mp3` | spuispuin | https://opengameart.org/content/won-orchestral-winning-jingle | CC-BY 4.0 |
| Death screen | *Game Over* (`gameover_2.mp3`) | `assets/audio/sfx/death.mp3` | GreyFrogGames | https://opengameart.org/content/game-over-10 | CC0 1.0 |

## Class portraits

`assets/classes/<id>.png` are single idle frames cropped from the player
sprite sheets above (Bjorn: LuizMelo Medieval Warrior Pack 2, Astrið:
LuizMelo Huntress, both CC0 1.0; Halvar and Sigrún: Sova Digital Free Knight,
base and red/gold colour variation, front idle frame).

## Attribution required (CC BY 4.0)

- **Admurin** — *Enemy Galore I* (Vargr boss wolf, plus Rime Wolf, Frost Howler, Drowned Claw, Forge Golem and Slag Spitter stage-foe sprites; frames repacked and recoloured), https://opengameart.org/content/enemy-galore-i — CC BY 4.0.
- **chierit** — *Elementals: Water Priestess* (Rán), https://chierit.itch.io/elementals-water-priestess — CC BY 4.0. Credit "chierit" and link the itch page.
- **spuispuin** — *Won! (Orchestral winning jingle)* (win screen sound), https://opengameart.org/content/won-orchestral-winning-jingle — CC BY 4.0. Converted from WAV to MP3.
- **Matt Firth (shikashipx)** and **game-icons.net** — *Shikashi's Fantasy Icons Pack (FREE)* v2 (all fifteen boon icons; 32x32 cells cropped unchanged), https://shikashipx.itch.io/shikashis-fantasy-icons-pack — CC BY 4.0. Many icons in the pack are based on designs from https://game-icons.net (CC BY 4.0).

CC0 packs need no credit; the authors are listed above as thanks.

## How the packs were changed

- Frames were cropped into one uniform cell per character, anchored on the
  ground contact point, and repacked as `assets/sprites/<id>.png`.
  `tools/build_sprites.py` rebuilds them from the unpacked source packs.
- Runtime scale is chosen so each sprite matches the size of the fighter it
  replaces. Hitboxes, reach, speeds and attack timings are unchanged.
- Some sheets were colour-graded in the build script to fit the character and
  arena palette: Mordred (cold blue-green "drowned" grade) and The Ironblood
  (lifted out of pure black so the armour reads on the dark Doomspire). Sova
  Digital sheets (Halvar, Sigrún, Skarn, Vargr, Eirvíg and the four Sova stage
  foes) get a small darkening tint only; the pack art is kept.
- Sova Digital 8-direction sheets are repacked by `tools/build_sprites.py` and
  `tools/build_enemy_sprites.py`: 8 columns in the order E, SE, S, SW, W, NW,
  N, NE (from the pack rows S, SE, E, NE, N, NW, W, SW), one stack of
  animation rows per column, the pack's feet pivot (ax, ay), and a `dirs` map
  per animation for the renderer. Halvar and Sigrún use the `_sizes/128` Free
  Knight sheets; the red/gold Knight and arctic/black Wolf colour variations
  ship at full resolution and are scaled to the same 128 px cell height.
- Skarn uses the `without-stroke` files of the Hell Beast set (the fuller body).
- Mordred's attack uses frames 1, 2 and 4 of `Attack1-3` (the baked oversized
  slash frame is skipped; the game draws its own slash and tell).
- Animations are chosen at runtime from the existing game state: idle, run,
  attack (per attack type on players, per cast on bosses), hit and death.
- Small stage foes are repacked by `tools/build_enemy_sprites.py` into 16
  sheets under `assets/sprites/enemies/`. Every sheet has idle, move, attack
  and death rows, anchored on the ground contact point and scaled to a
  consistent small-enemy height. Hit radii stay at 20 (ranged) / 22 (melee),
  and the melee, shot and hit areas are unchanged.
- Stage-foe sheets are palette-graded to fit their boss theme: ember red for
  Syldr's Cinder Brood, frost blue for Vargr's Winter Pack, magma red for
  Fáfnir's Wyrmfire Brood, sea-blue for Mordred's Deep Gazer, sea-green for
  Rán's Tide and Mist, crimson for Eirvíg's Crimson Chorus, and iron with
  ember orange for Ironblood's Iron and Forge.
- Goblin's ranged attack uses the `Attack3` bomb-throw file from the
  *Monsters Creatures Fantasy* version 1.3 update. Ghost's `appears` row is
  its move cycle, `shriek` its attack and `vanish` its death. Spiked Slime's
  `Ability` row is used as its ranged attack. Flying enemies hover above
  their ground shadow; hitboxes stay on the ground.
- Boon icons are single 32x32 cells cropped unchanged from the transparent sheet of *Shikashi's Fantasy Icons Pack v2* into `assets/icons/boons/<id>.png`. No boon-icon pixel is drawn by code.
- No generative AI was used to make the sprites in this project. The source
  pages for the used packs state hand-made pixel art; the LuizMelo and
  chierit pages carry itch.io's "No generative AI was used" tag, and no
  README or licence file for the used Admurin or ansimuz packs mentions
  AI-assisted art.

## Licences of the packs

- CC0 1.0 Universal: https://creativecommons.org/publicdomain/zero/1.0/
- CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
- Player/boss art licence texts and pack record: `assets/sprites/licenses/`
  (Sova Digital `LICENSE.txt` copies and `SOURCES.md`).
- Enemy art licence texts and pack records: `assets/sprites/enemies/licenses/`
  (`CC0-1.0.txt`, `CC-BY-4.0.txt`, LuizMelo pack licences, the Admurin
  CC BY 4.0 record, the ansimuz public licence and `SOURCES.md`).
- Audio licence texts: `assets/audio/licenses/`.
- Boon icon licence texts and pack records: `assets/icons/licenses/`
  (`CC-BY-4.0.txt`, the Shikashi pack readme and `SOURCES.md`).
