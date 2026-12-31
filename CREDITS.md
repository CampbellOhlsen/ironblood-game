# IRONBLOOD — art and audio credits

## Discord sign-in branding

- `assets/discord-logo.svg`: Discord logo (Clyde mark), official Discord brand
  asset used unmodified in shape and colour (`#5865F2`) on the
  "Sign in with Discord" button, following Discord's brand guidelines.
  Discord and the Discord logo are trademarks of Discord Inc.

## Logo, menu emblem and pixel font

- `assets/ironblood-crest-option1.png`: owner-approved IRONBLOOD crest source
  (1024x1024 PNG, SHA-256 `ab4ac580ea428b5f1f6026d0b53949b5608678b2840e83f7864649f54ed653f9`).
  The logo and icon set are derived from this exact file with image operations
  only (black background cut outside the red rim glow, square tight crop,
  nearest-neighbour resizes). Do not redraw or regenerate it.
- `assets/logo-1024.png`, `assets/logo-512.png`, `assets/logo-192.png`,
  `assets/logo-64.png`, `assets/logo-32.png`, `favicon.ico` (16/32/48) and
  `favicon-32x32.png`: IRONBLOOD crest logo, menu centrepiece, page icon,
  install icons and apple-touch icon made from the approved crest.
- `assets/emblem-vikings.png`: earlier pixel-art Viking emblem (horned helmet,
  crossed axes and blood-red flames on a transparent background); kept as an
  archived asset, no longer used by the menu, page icon or manifest.
- `assets/fonts/VT323-Regular.ttf`: VT323 by Peter Hull, distributed under the
  SIL Open Font License 1.1; bundled locally and used for every visible menu,
  HUD, canvas and native-control text in the game, with no network request.
  The earlier decorative display fonts are no longer bundled or referenced.

The characters, small stage foes, boss attack effects and arena backdrops
in IRONBLOOD use free pixel-art packs from these sources. All packs are
CC0, CC BY or a free public licence that allows commercial use and edits.
Arena hazards, the procedural arena floors, particles, UI and the old
code-drawn fighters and attack shapes (kept only as a fallback) are drawn
by this project. Every player, boss, small stage foe, boss attack
sprite and arena backdrop layer comes from the packs listed below; none of
them are drawn by game code or by a generator.

## Arena backdrops

The five 1280x720 arena plates (`assets/arena/arena-0-ashen.png` through
`arena-4-storm.png`) are baked by `tools/arena-build/gen_bg17.js` and
`gen_arena_c.js` from graded pixel-art layers, plus procedural floor and
lighting passes. Source packs are not vendored; licence records live in
`assets/arena/licenses/SOURCES.md`.

| Used for | Pack / asset | Author | Source | Licence |
| --- | --- | --- | --- | --- |
| Statues, ruined columns, wall strips, dead trees (`statue_*`, `crumbled_column_*`, `orcish_idol_new`, `hell_*`, `lair_*`, `shoals_*`, `orc_*`, `catacombs_*`, `tree_*`) | *Dungeon Crawl Stone Soup* 32x32 tiles team (Eino Keskitalo, David Lawrence Ramsey, Enne Walker, ontoclasm and many more) | Dungeon Crawl Stone Soup team | https://opengameart.org/content/dungeon-crawl-32x32-tiles and https://opengameart.org/content/dungeon-crawl-32x32-tiles-supplemental | CC0 1.0 |
| Stone pillar tiles and wall torches (`tiles_stone.png`, `anim_torch.png`) | *Stonecrypt Free* | callmenath | https://callmenath.itch.io/stonecrypt | CC0 1.0 |
| Frozen Pass exterior mountain background (`exterior-parallaxBG1.png`) | *castle platformer* | Jetrel | https://opengameart.org/content/castle-platformer | CC0 1.0 |
| Ashen Pit background cloud/mountain layers (`back.png`, `middle.png`, `near.png`) | *Gothicvania Rocky Pass Environment* | Luis Zuno (@ansimuz) | https://opengameart.org/content/gothicvania-rocky-pass-environment | Free public licence (commercial use, edits and redistribution allowed; credit appreciated) |
| Castle, house and tree props (`castle.png`, `house.png`, `tree.png`) | *Gothicvania Bridge Expansion Pack 1* | Luis Zuno (@ansimuz) | https://opengameart.org/content/gothicvania-bridge-expansion-pack-1 | Free public licence (commercial use, edits and redistribution allowed; credit appreciated) |
| Drowned Depth and Storm-Howe night-town background layers (`night-town-background-*.png`) | *Gothicvania Patreon's Collection* | Luis Zuno (@ansimuz) | https://opengameart.org/content/gothicvania-patreons-collection | CC0 1.0 |
| Drowned Depth underwater background (`underwater-diving-files/.../background.png`) | *Underwater Diving Pack* | Luis Zuno (@ansimuz) | https://opengameart.org/content/underwater-diving-pack | Public domain (credit appreciated) |
| Doomspire background and middleground (`background.png`, `middleground.png`) | *WARPED* | Luis Zuno (@ansimuz) | https://opengameart.org/content/warped | CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/) |

All music and sound effects are real recordings or tracks from free online
sources with CC0 1.0 or CC-BY 4.0 licences. They are listed in the music and
sound effects section below. License texts are in `assets/audio/licenses/`.

| In-game character | Art used | Author | Source | Licence |
|---|---|---|---|---|
| Bjorn (player look) | Medieval Warrior Pack 2 (`Idle`, `Run`, `Attack1-3` edited to remove the weapons so the attacks are bare-fisted, `Take Hit`, `Death`) | LuizMelo | https://luizmelo.itch.io/medieval-warrior-pack-2 | CC0 1.0 |
| Astrið (player look) | Huntress (`Idle`, `Run`, `Attack1-3`, `Take hit`, `Death`) | LuizMelo | https://luizmelo.itch.io/huntress | CC0 1.0 |
| Halvar (player look) | Medieval Warrior Pack 3 (`Idle`, `Run`, `Attack1-3`, `Get Hit`, `Death`) | LuizMelo | https://luizmelo.itch.io/medieval-warrior-pack-3 | CC0 1.0 |
| Sigrún (player look) | Hero Knight 2 (`Idle`, `Run`, `Attack`, `Take Hit`, `Death`); three axe-swap candidates derived from the same CC0 frames are in `assets/sprites/candidates/` | LuizMelo | https://luizmelo.itch.io/hero-knight-2 | CC0 1.0 |
| Skarn the Bonecrusher | Hell Beast (`hell-beast-idle`, `hell-beast-breath`, `hell-beast-burn`) from *Gothicvania Patreon's Collection* | ansimuz | https://opengameart.org/content/gothicvania-patreons-collection | CC0 1.0 |
| Syldr the Ash-Priestess | Evil Wizard 3 (`Idle`, `Run`, `Attack`, `Get hit`, `Death`) | LuizMelo | https://luizmelo.itch.io/evil-wizard-3 | CC0 1.0 |
| Vargr the Winter-Fang | Canine White (`Idle`, `Run`, `Attack`, `Hit`, `Death`) from *Enemy Galore I* | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| Fáfnir the Gravewyrm | Grotto-escape-2 boss dragon (`idle`, `breath`, `tail`) from *Sideview Fantasy Patreon Collection* | ansimuz | https://opengameart.org/content/sideview-fantasy-patreon-collection | CC0 1.0 |
| Mordred the Drowned King | Medieval King Pack 2 (`Idle`, `Run`, `Attack1-3`, `Take Hit`, `Death`) | LuizMelo | https://luizmelo.itch.io/medieval-king-pack-2 | CC0 1.0 |
| Rán the Tide-Weaver | Elementals: Water Priestess, free set (`01_idle`, `02_walk`, `07_1_atk`, `13_take_hit`, `14_death`) | chierit | https://chierit.itch.io/elementals-water-priestess | CC BY 4.0 |
| Eirvíg the Crimson Valkyrie | Angel (`idle`, `angel-attack`) from *GothicVania Church Pack* | ansimuz | https://opengameart.org/content/gothicvania-church-pack | CC0 1.0 |
| The Ironblood | Demon (`demon-idle`, `demon-attack-no-breath`) from *Gothicvania Patreon's Collection* | ansimuz | https://opengameart.org/content/gothicvania-patreons-collection | CC0 1.0 |
| Hrímgrim the Storm-Smith | Boss: Frost Guardian, FREE v1.0 (`idle`, `walk`, `1_atk`, `take_hit`, `death`) | chierit | https://chierit.itch.io/boss-frost-guardian | CC BY 4.0 |
| Níðhöggr the Barrow-God | FREE Cthulu (`idle`, `walk`, `1atk`, `hurt`, `death`) | chierit | https://chierit.itch.io/free-cthulu | CC BY 4.0 |

## Small stage foes

Every stage before a boss has its own melee and ranged foe set, themed to
that boss. `tools/build_enemy_sprites.py` repacks the source frames into 23
sheets under `assets/sprites/enemies/`, one per enemy. Each sheet has idle,
move, attack and death rows from its source pack. Licence files for these
packs are in `assets/sprites/enemies/licenses/`.

| Stage / boss theme | Foe set, role and in-game name | Art used (pack and animations) | Author | Source | Licence |
|---|---|---|---|---|---|
| 1 · Skarn the Bonecrusher (Ashen Pit) | Ashen Pit — Pit Hound (melee) | *Enemy Galore I* — Canine Brown (`Idle`, `Run`, `Attack`, `Death`), tint-baked `#ff8a3d` at 0.72 | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 1 · Skarn the Bonecrusher (Ashen Pit) | Ashen Pit — Ash Wraith (ranged) | *Gothicvania Patreon's Collection* — Ghost (`ghost-idle`, `ghost-appears`, `ghost-shriek`, `ghost-vanish`) | ansimuz | https://opengameart.org/content/gothicvania-patreons-collection | CC0 1.0 |
| 2 · Syldr the Ash-Priestess (Ashen Pit) | Cinder Brood — Ash Bat (melee) | *Enemy Galore I* — Bat (`Fly`, `Attack`, `Death`), tint-baked `#b45cff` at 0.78 | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 2 · Syldr the Ash-Priestess (Ashen Pit) | Cinder Brood — Hex Seer (ranged) | *Wizard Pack* — Idle, Run, Attack1, Death | LuizMelo | https://luizmelo.itch.io/wizard-pack | CC0 1.0 |
| 3 · Vargr the Winter-Fang (Frozen Pass) | Winter Pack — Rime Wolf (melee) | *Enemy Galore I* — Canine White (`Idle`, `Run`, `Attack`, `Death`) | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 3 · Vargr the Winter-Fang (Frozen Pass) | Winter Pack — Frost Howler (ranged) | *Enemy Galore I* — Canine Black (`Idle`, `Run`, `Attack`, `Death`), tint-baked `#8fd8ff` at 0.76 | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 4 · Fáfnir the Gravewyrm (Frozen Pass) | Wyrmfire Brood — Wyrm Spawn (melee) | *Enemy Galore I* — Spiked Slime (`Idle`, `Run`, `Jump` attack, `Death`), tint-baked `#e04030` at 0.76 | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 4 · Fáfnir the Gravewyrm (Frozen Pass) | Wyrmfire Brood — Wyrmfire Kobold (ranged) | *Monsters Creatures Fantasy* (version 1.3 update) — Goblin (`Idle`, `Run`, `Attack3` bomb throw, `Death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy | CC0 1.0 |
| 5 · Mordred the Drowned King (Drowned Hall) | Drowned Court — Bilge Rat (melee) | *Enemy Galore I* — Rat (`Idle`, `Run`, `Attack`, `Death`), tint-baked `#5fe0c8` at 0.72 | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 5 · Mordred the Drowned King (Drowned Hall) | Drowned Court — Deep Gazer (ranged) | *Monsters Creatures Fantasy* — Flying Eye (`Flight`, `Attack`, `Death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy | CC0 1.0 |
| 6 · Rán the Tide-Weaver (Drowned Hall) | Tide and Mist — Brine Slime (melee) | *Monsters Creatures Fantasy 2* — Slime (`idle`, `walk`, `attack`, `death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy-2 | CC0 1.0 |
| 6 · Rán the Tide-Weaver (Drowned Hall) | Tide and Mist — Drowned Skull (ranged) | *Enemy Galore I* — Skull (`Idle`, `Fly` used for move and lunge attack, `Death`) | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 7 · Eirvíg the Crimson Valkyrie (Doomspire) | Crimson Chorus — Crimson Bat (melee) | *Monsters Creatures Fantasy 2* — Bat (`fly`, `attack`, `death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy-2 | CC0 1.0 |
| 7 · Eirvíg the Crimson Valkyrie (Doomspire) | Crimson Chorus — Blood Acolyte (ranged) | *Evil Wizard* — Idle, Move, Attack, Death | LuizMelo | https://luizmelo.itch.io/evil-wizard | CC0 1.0 |
| 8 · The Ironblood (Doomspire) | Iron and Forge — Armored Golem (melee) | *Enemy Galore I* — Armored Golem (`Idle`, `Run`, `Attack A`, `Armor Break` death), tint-baked `#ff9a4a` at 0.55 | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 8 · The Ironblood (Doomspire) | Iron and Forge — Slag Spitter (ranged) | *Enemy Galore I* — Spiked Slime (`Idle`, `Run`, `Ability`, `Death`; `Ability` used as its ranged strike) | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 9 · Hrímgrim the Storm-Smith (Storm-Howe) | The Galebound — Ward Stone (melee) | *Enemy Galore I* — Pebble (`Idle`, `Run` lunge attack, `Death`), tint-baked `#ffd76a` at 0.74 | Admurin | https://opengameart.org/content/enemy-galore-i | CC BY 4.0 |
| 9 · Hrímgrim the Storm-Smith (Storm-Howe) | The Galebound — Storm Wraith (ranged) | *Evil Wizard 2* — Idle, Run, Attack 1, Death | LuizMelo | https://luizmelo.itch.io/evil-wizard-2 | CC0 1.0 |
| 10 · Níðhöggr the Barrow-God (Storm-Howe) | Barrow Swarm — Grave Rat (melee) | *Monsters Creatures Fantasy 2* — Rat (`idle`, `run`, `attack_bite`, `rat-death`) | LuizMelo | https://luizmelo.itch.io/monsters-creatures-fantasy-2 | CC0 1.0 |
| 10 · Níðhöggr the Barrow-God (Storm-Howe) | Barrow Swarm — Howe Archer (ranged) | *Huntress 2* — Idle, Run, Attack, Death | LuizMelo | https://luizmelo.itch.io/huntress-2 | CC0 1.0 |

## Boss attack effects, stage-foe projectiles and Skarn's spawn bones

All effect sprites are original pixel-art artwork from free packs.
They are CC0 1.0, so no credit is required; the authors are listed here as
thanks.

| In-game use | Art used | Author | Source | Licence |
|---|---|---|---|---|
| Fire projectiles and falling fire (`fireball`) | *Fireball Effect* (`Effects_Fire_0_01` ... `_28`, every second frame) | Cethiel | https://opengameart.org/content/fireball-effect | CC0 1.0 |
| Water orbs, water comet lances and geysers (`water`, `spear`, `geyser`) | *Water Magic Effect* (effects `01`, `02` and `03`, 5 frames each) | Cethiel | https://opengameart.org/content/water-magic-effect | CC0 1.0 |
| Earth spikes and falling rocks (`earth_spike`, `rocks`) | *Earth Impact Magic Effect* (effects `01` and `05`, 5 frames each) | Cethiel | https://opengameart.org/content/earth-impact-magic-effect | CC0 1.0 |
| Explosions, maelstrom vortexes and the telegraphed portal ring (`explosion`, `tornado`, `portal`) | *Free Pixel Effects Pack* (`16_sunburn`, `13_vortex`, `8_protectioncircle`, 100x100 cells) | CodeManu (Davit Masia) | https://opengameart.org/content/free-pixel-effects-pack | CC0 1.0 |
| Passive boon projectiles (`spell_icelance`, `spell_lightbolt`, `spell_fireball`, `spell_arcanebolt` crimson palette map) and icons | Pixel Art Spells strips and frames | DevWizard | https://opengameart.org/content/pixel-art-spells | CC0 1.0 |
| Wind blades on waves, lines and cones (`wind`) | *Pixel Art Spells* (`Wind Bolt.png`, 6 frames of 16x16) | DevWizard | https://opengameart.org/content/pixel-art-spells | CC0 1.0 |
| Stage-foe ranged shots: Ash Wraith orb (`spell_orb`), Hex Seer light bolt (`spell_lightbolt`), Frost Howler ice lance (`spell_icelance`), Wyrmfire Kobold firebomb (`spell_firebomb`), Deep Gazer dark orb (`spell_darkorb`), Drowned Skull water orb (`spell_waterorb`), Blood Acolyte arcane bolt (`spell_arcanebolt`), Slag Spitter sling stone (`spell_rocksling`), Storm Wraith fireball (`spell_fireball`), Howe Archer plant missile (`spell_plantmissile`) | *Pixel Art Spells* — `Magic Orb.png`, `Fireball.png`, `Ice Lance.png`, `Firebomb.png`, `Darkness Orb.png`, `Water Orb.png`, `Arcane Bolt.png`, `Rock Sling.png` (single stone), `Light Bolt.png` and `Plant Missle.png` (16x16 frames, all flight frames; source filenames as shipped) | DevWizard | https://opengameart.org/content/pixel-art-spells | CC0 1.0 |
| Falling rock preview for Skarn and The Ironblood (`spell_firebomb` fall frame) | *Pixel Art Spells* — `Firebomb.png` (16x16 flight frames), turned head-first toward the ground | DevWizard | https://opengameart.org/content/pixel-art-spells | CC0 1.0 |
| Skarn the Bonecrusher's spawn bones and skeleton omen (`skarn_bone`, `skarn_skeleton`) | *Skeleton Sprite* — `bone0000..0003.png` (4 frames of 10x10) and `throw_right0000..0008.png` (9 frames of 50x50) | r0ar | https://opengameart.org/content/skeleton-sprite | CC0 1.0 |
| Hrímgrim's lightning bolts, sparks and storm strikes (`lightning`) | *Gothicvania Magic Pack 9* — Lightning (`Lightning1..11.png`, 11 frames of 64x128) | ansimuz | https://opengameart.org/content/gothicvania-magic-pack-9 | CC0 1.0 |
| Níðhöggr's dark bolts, curses and barrow bursts (`darkbolt`) | *Gothicvania Magic Pack 9* — Dark Bolt (`Dark-Bolt1..12.png`, 12 frames of 64x88) | ansimuz | https://opengameart.org/content/gothicvania-magic-pack-9 | CC0 1.0 |

- The original frames are cropped, put in order and packed side by side into
  `assets/fx/*.png` strips by `tools/build_fx.py`. No effect pixel is drawn,
traced or generated by a script.
- At runtime each strip is recoloured by luminance to match the boss attack
  colour (fire, ice, acid, water, blood). Stage-foe shots keep their own
  attack colour (`e.color` / `e.dark`) and the same ember projectile hit
  area (radius 9), speed and life as before; only the sprite changed. The
  bone and skeleton strips are drawn in their own packed colours for Skarn's
  spawn effect and are not recoloured.
- Sky rain sprites are rotated once at draw time to point head-first at the
  ground along their travel: Fireball, the water comet (spear) and Fire Bomb
  (all native right) +90°, Lightning (native down) 0°, Dark Bolt (native
  up-right) +135°. The flight frames stay inside the flying part of
  each strip. Floor markers and hit areas are unchanged.
- Hitboxes, damage, timings and the vector ground tells are unchanged.
- The vector bones in `spawnSkarn` remain only as a fallback if the bone
  strips fail to load; without the skeleton strip the skeleton omen is
  skipped. The old vector charge pose and outer glow ring are removed; the
  charge is now a tint on the normal-stance sprite.
- If an FX strip fails to load, the game falls back to the original vector
  attack shapes in `js/art.js`.

## Health pickup

| In-game use | Art used | Author | Source | Licence |
|---|---|---|---|---|
| Health pickup heart (`assets/fx/heart_pickup.png`) | *Hearts [32x32] & [16x16]* (`hearts32x32.png`, top-left 32x32 red heart cropped) | Leozlk | https://opengameart.org/content/hearts-32x32-16x16 | CC0 1.0 |

The licence is CC0 1.0, so no attribution is required; the credit is a
courtesy. The sprite is drawn at 1:1 (32 x 32 px) with a code-drawn pixel
block glow, shadow and motes; no gradient or vector shape is used.

## Boon icons

The sixteen default boon icons are 32x32 pixel-art cells cropped from
*Shikashi's Fantasy Icons Pack v2* (sheet `#1 - Transparent Icons.png`) by Matt
Firth (shikashipx), CC BY 4.0. In addition, `assets/icons/boons/axe/` holds
three 32x32 axe variants (`whetstone.png`, `fury.png`, `thirst.png`) for
Sigrún's double-bit axe: they are pixel edits of those three pack cells made
by `tools/make_axe_boon_icons.py` under the same CC BY 4.0 terms, reusing the
pack palettes and, for Fury, the original yellow lightning pixels. The sixteen
default icons are fifteen unchanged crops plus one pixel edit for Ramshead Charge
(`knockback.png`), built by `tools/make_knockback_boon_icon.py` from the same
pack's Fist hit cell with hand-placed gold push streaks in the pack palette.
No icon pixel is drawn, traced or generated by game code or by an AI tool; the pack page carries the "No generative AI was
used" tag. The previous rune letters and hand-coded SVG weapon shapes are
removed.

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
| Ramshead Charge (melee knockback) | `assets/icons/boons/knockback.png` | Fist hit, pixel edit with gold push streaks | derived from row 3, column 11 |
| Skald's Edge (passive homing projectile) | `assets/icons/boons/skaldsEdge.png` | CC0 fx `spell_icelance.png` frame 1 (DevWizard) | n/a |
| Whirling Steel (passive damage zone) | `assets/icons/boons/whirlingSteel.png` | CC0 fx `geyser.png` frame 2, steel grade (Cethiel) | n/a |
| Gungnir's Shade (passive homing projectile) | `assets/icons/boons/gungnirsShade.png` | CC0 fx `spell_lightbolt.png` frame 2 (DevWizard) | n/a |
| Spear Grove (passive damage zone) | `assets/icons/boons/spearGrove.png` | CC0 fx `earth_spike.png` frame 3, gold grade (Cethiel) | n/a |
| Dancing Axe (passive homing projectile) | `assets/icons/boons/dancingAxe.png` | CC0 fx `spell_fireball.png` frame 4 (DevWizard) | n/a |
| Ember Axe Ring (passive damage zone) | `assets/icons/boons/emberAxeRing.png` | CC0 fx `tornado.png` frame 0 (CodeManu) | n/a |
| Fenrir's Fang (passive homing projectile) | `assets/icons/boons/fenrirsFang.png` | CC0 fx `spell_arcanebolt.png` frame 3, crimson grade (DevWizard) | n/a |
| Stomp Shockwave (passive damage zone) | `assets/icons/boons/stompShockwave.png` | CC0 fx `rocks.png` frame 3, crimson grade (Cethiel) | n/a |

- Source: https://shikashipx.itch.io/shikashis-fantasy-icons-pack, archive `Shikashi's Fantasy Icons Pack v2.zip`.
- Terms on the pack page: "You can use and edit these icons for commercial games and projects. Many of these icons were based on the designs over at game-icons.net which are CC BY 4.0. Credit 'Matt Firth (shikashipx)' and 'game-icons.net'." Licence: Creative Commons Attribution v4.0 International.
- Changes: fifteen of the sixteen default 32x32 cells were cropped unchanged from the transparent sheet and saved as PNG. The sixteenth, `knockback.png`, is a pixel edit of the Fist hit cell by `tools/make_knockback_boon_icon.py` (CC BY 4.0, credit Matt Firth (shikashipx) and game-icons.net), reusing the pack palette. The three axe variants under `assets/icons/boons/axe/` are pixel edits of the Whetstone, Fury and Thirst cells for Sigrún's double-bit axe, built by `tools/make_axe_boon_icons.py`.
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
LuizMelo Huntress, Halvar: LuizMelo Medieval Warrior Pack 3, Sigrún:
LuizMelo Hero Knight 2, all CC0 1.0).

## Attribution required (CC BY 4.0)

- **Admurin** — *Enemy Galore I* (Vargr boss wolf, plus Rime Wolf, Drowned Skull, Slag Spitter and the Roster B tint-baked sheets Pit Hound, Ash Bat, Frost Howler, Wyrm Spawn, Bilge Rat, Armored Golem and Ward Stone stage-foe sprites; frames repacked and recoloured), https://opengameart.org/content/enemy-galore-i — CC BY 4.0.
- **chierit** — *Elementals: Water Priestess* (Rán), https://chierit.itch.io/elementals-water-priestess — CC BY 4.0. Credit "chierit" and link the itch page.
- **chierit** — *Boss: Frost Guardian* FREE v1.0 (Hrímgrim the Storm-Smith; frames repacked and palette-graded), https://chierit.itch.io/boss-frost-guardian — CC BY 4.0. Credit "chierit" and link the itch page.
- **chierit** — *FREE Cthulu* (`free_cthulu_v1.zip`; Níðhöggr the Barrow-God; frames repacked and palette-graded), https://chierit.itch.io/free-cthulu — CC BY 4.0. Credit "chierit" and link the itch page.
- **ansimuz** — *Gothicvania Magic Pack 9* (Lightning and Dark Bolt effect strips, https://opengameart.org/content/gothicvania-magic-pack-9) — CC0 1.0. Credit given as thanks.
- **DevWizard** — *Pixel Art Spells* (Wind Bolt plus the ten stage-foe projectile strips and the falling rock preview, https://opengameart.org/content/pixel-art-spells) — CC0 1.0. Credit given as thanks.
- **r0ar** — *Skeleton Sprite* (Skarn's spawn bones and skeleton omen, https://opengameart.org/content/skeleton-sprite) — CC0 1.0. Credit given as thanks.
- **spuispuin** — *Won! (Orchestral winning jingle)* (win screen sound), https://opengameart.org/content/won-orchestral-winning-jingle — CC BY 4.0. Converted from WAV to MP3.
- **Matt Firth (shikashipx)** and **game-icons.net** — *Shikashi's Fantasy Icons Pack (FREE)* v2 (fifteen of the sixteen default boon icons cropped unchanged, `knockback.png` edited from its Fist hit cell, plus three axe-variant edits for Sigrún), https://shikashipx.itch.io/shikashis-fantasy-icons-pack — CC BY 4.0. Many icons in the pack are based on designs from https://game-icons.net (CC BY 4.0).

CC0 packs need no credit; the authors are listed above as thanks.

## How the packs were changed

- Frames were cropped into one uniform cell per character, anchored on the
  ground contact point, and repacked as `assets/sprites/<id>.png`.
  `tools/build_sprites.py` rebuilds them from the unpacked source packs.
- Runtime scale is chosen so each sprite matches the size of the fighter it
  replaces. Hitboxes, reach, speeds and attack timings are unchanged.
- Some sheets were colour-graded in the build script to fit the character and
  arena palette: Skarn (warmer molten red), Mordred (cold blue-green "drowned"
  grade), Eirvíg (crimson grade), The Ironblood (lifted out of pure black so
  the armour reads on the dark Doomspire), Hrímgrim (warmer steel-cyan storm
  grade), Níðhöggr (lifted moss/barrow green), and the four stage-foe sheets
  for the Storm-Howe (pale storm-bone skull, storm-gold seer, grave-green rat
  and bone-green archer).
- Hrímgrim uses all frames of chierit's Boss: Frost Guardian FREE set: idle,
  walk (as `run`), 1_atk (as `attack`), take_hit (as `hit`) and death.
  Níðhöggr uses idle, walk (as `run`), 1atk (as `attack`), hurt (as `hit`)
  and death from chierit's FREE Cthulu. Storm-Howe stage foes use Idle, Run
  or Fly, Attack and Death frames; Skull's Fly strip is used for both its
  move and lunge attack because the pack has no separate Skull attack strip.
- Skarn uses the `without-stroke` files of the Hell Beast set (the fuller body).
  The burn strip's death frames sit low in their source cells, so
  `tools/build_sprites.py` nudges them back onto the idle feet anchor; Skarn's
  death animation therefore plays at the exact spot where he dies.
- Sigrún uses the double-bit axe sprite sheet chosen from the three candidates.
  The live `assets/sprites/sigrun.png`, its matching class portrait
  `assets/classes/sigrun.png` and the candidate previews
  (`assets/sprites/candidates/sigrun_axe_bearded.png`, `sigrun_axe_dane.png`,
  `sigrun_axe_double.png`) are edits of the CC0 Hero Knight 2 frames made by
  `tools/make_sigrun_axes.py`: the sword blade is removed and a broad bearded,
  long-handled dane or double-bit axe is drawn in its place. The original sword
  sheet is kept as the tool source at `assets/sprites/sigrun_sword_base.png`.
  No AI image generator is used for these edits.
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
- Lightning and Dark Bolt effect strips are packed from numbered 64px source
  frames of ansimuz's Gothicvania Magic Pack 9 into `assets/fx/lightning.png`
  (11 frames, 64x128) and `assets/fx/darkbolt.png` (12 frames, 64x88).
- Stage-foe projectile strips (`spell_orb`, `spell_fireball`, `spell_icelance`, `spell_firebomb`, `spell_darkorb`, `spell_waterorb`, `spell_arcanebolt`, `spell_rocksling`, `spell_lightbolt`, `spell_plantmissile`) are packed unchanged from DevWizard's *Pixel Art Spells* into `assets/fx/spell_*.png` by `tools/build_fx.py` (one strip per spell, 16x16 frames, flight frames only; Rock Sling is its single stone frame spun in flight). In the game they are tinted with the existing enemy attack colours, and `spell_firebomb` is also used for the rock-rain sky preview.
- Skarn's spawn strips are packed unchanged by `tools/build_fx.py` from r0ar's *Skeleton Sprite*: `assets/fx/skarn_bone.png` (4 frames of 10x10 from `bone0000..0003.png`) and `assets/fx/skarn_skeleton.png` (9 frames of 50x50 from `throw_right0000..0008.png`). The spawn effect rises on the real bone frames and a throwing skeleton rises beside Skarn; no bone pixel is drawn by code when the strips load.
- Menu button icons are hand-written inline SVG paths in `index.html` (sword for Play Solo, two fighters for Host Co-op, crossed swords for PvP 1v1, trophy for Leaderboard, door arrow for Join Room, triangle for Return to Battle, exit door for Quit and Quit confirmation, shield for Keep Fighting, cycle arrow for Again/New Cycle, ledger page for Saga Summary). They are UI line icons in the existing gold-and-ink style and are not third-party art.
- The sixteen standard boon icons are single 32x32 cells cropped from the transparent sheet of *Shikashi's Fantasy Icons Pack v2* into `assets/icons/boons/<id>.png`; fifteen are unchanged crops and the sixteenth, `assets/icons/boons/knockback.png`, is a pixel edit of the pack's Fist hit cell built by `tools/make_knockback_boon_icon.py`. The three axe variants in `assets/icons/boons/axe/` are edits of those cells built by `tools/make_axe_boon_icons.py`. The eight round-19 passive boon icons (`skaldsEdge`, `whirlingSteel`, `gungnirsShade`, `spearGrove`, `dancingAxe`, `emberAxeRing`, `fenrirsFang`, `stompShockwave`) are 32x32 nearest-neighbour crops of one frame from each boon's own CC0 fx strip with optional palette grades, built by `tools/make_passive_boon_icons.py` (see `assets/icons/licenses/SOURCES.md`). No boon-icon pixel is drawn by game code.
- The round-22 element sigils (`assets/icons/elements/{ember,frost,storm,earth,tide}.png`, 16x16) and ten elemental boon icons (`assets/icons/boons/{cinderEdge,ashenHeart,rimeTouch,wintersGrip,stormCall,thunderhead,stoneSkin,faultLine,tidecall,undercurrent}.png`) are original pixel art supplied by the project owner (source sheet `element-icons.json`, not bundled) and decoded byte-for-byte with no redraw, tint or regeneration.
- No generative AI was used to make the sprites in this project. The source
  pages for the used packs state hand-made pixel art; the LuizMelo and
  chierit pages carry itch.io's "No generative AI was used" tag, and no
  README or licence file for the used Admurin or ansimuz packs mentions
  AI-assisted art.

## Licences of the packs

- PeerJS (vendored at `js/vendor/peerjs.min.js`, co-op and PvP transport):
  MIT License, Copyright (c) 2015 Michelle Bu and Eric Zhang. Full text in
  `js/vendor/peerjs.LICENSE.txt`.
- CC0 1.0 Universal: https://creativecommons.org/publicdomain/zero/1.0/
- CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
- Enemy art licence texts and pack records: `assets/sprites/enemies/licenses/`
  (`CC0-1.0.txt`, `CC-BY-4.0.txt`, LuizMelo pack licences, the Admurin
  CC BY 4.0 record, the ansimuz public licence and `SOURCES.md`).
- Audio licence texts: `assets/audio/licenses/`.
- Boss art licence records: `assets/sprites/licenses/` (`SOURCES.md`, `CC-BY-4.0.txt`, chierit pack records, LuizMelo Huntress 2 licence).
- Effect strip licence records: `assets/fx/licenses/` (`SOURCES.md`, ansimuz Magic Pack 9 public licence, DevWizard Pixel Art Spells CC0 record, r0ar Skeleton Sprite CC0 record, `CC0-1.0.txt`).
- Boon icon licence texts and pack records: `assets/icons/licenses/`
  (`CC-BY-4.0.txt`, the Shikashi pack readme and `SOURCES.md`).
- Arena backdrop source records: `assets/arena/licenses/SOURCES.md`
  (pack names, authors, source links and licence terms).
