# Player, boss and enemy art sources and licences

Character art in `assets/sprites/*.png` and `assets/sprites/enemies/*.png` is
repacked from licensed online sprite packs. This folder holds the licence
texts and pack records.

## Sova Digital — Free Top-Down Asset Pack — 8-direction sprites

- Author: Sova Digital (SovDigital)
- Pack page: https://sovdigital.itch.io/free-top-down-asset-pack
- Individual free pages: https://sovdigital.itch.io/free-knight ,
  https://sovdigital.itch.io/free-wolf , https://sovdigital.itch.io/free-skeleton ,
  https://sovdigital.itch.io/free-hellhound , https://sovdigital.itch.io/free-blade-assassin
  (Goblin Scout and Spectral Wolf are listed on the pack page).
- Licence: free for personal and commercial games; modify freely; credit
  appreciated but not required; no reselling or sharing the sprites as assets,
  original or modified; no use in datasets or NFTs. Full text:
  https://sovdigital.itch.io/free-top-down-asset-pack (LICENSE.txt in each ZIP)
  Copies of the LICENSE.txt files: `sova-free-*-LICENSE.txt` in this folder.
- itch.io AI Disclosure line on the pack page (checked 2026-12-27):
  **AI Assisted** and **AI Graphics** (tags "AI Assisted" and "AI Graphics").
  The pack page marks the art as AI-assisted / AI graphics; earlier tasks
  asked for no AI art, and this pack is used on the owner's explicit request.
- Pack format: one PNG sheet per animation, 8 rows in the order S, SE, E, NE,
  N, NW, W, SW, N frame columns; JSON with frame size, feet pivot and FPS.
  Used the `_sizes/128` sheets (and 128x-equivalent downscales of the red
  Knight and arctic/black Wolf colour variations).

Used in IRONBLOOD:
- `assets/sprites/halvar.png` — Free Knight (base colour), all 8 directions:
  idle, run, attack, attack2, hurt, death.
- `assets/sprites/sigrun.png` — Free Knight, red/gold colour variation, same rows.
- `assets/sprites/skarn.png` — Free Hellhound, all 8 directions: idle, run,
  attack, death.
- `assets/sprites/vargr.png` — Free Spectral Wolf, all 8 directions: idle, run,
  attack, death.
- `assets/sprites/eirvig.png` — Free Blade Assassin (base form), all 8
  directions: idle, run, attack, attack2, attack3, death.
- `assets/sprites/enemies/skel.png` — Free Skeleton, all 8 directions: idle,
  run, attack, death.
- `assets/sprites/enemies/goblin.png` — Free Goblin Scout, all 8 directions:
  idle, run, attack, death.
- `assets/sprites/enemies/wolfwhite.png` — Free Wolf, arctic colour variation.
- `assets/sprites/enemies/wolfgray.png` — Free Wolf, black colour variation.
- `assets/classes/halvar.png`, `assets/classes/sigrun.png` — class portraits
  cropped from the same sheets.

How the pack art was changed: frames repacked by `tools/build_sprites.py` and
`tools/build_enemy_sprites.py` into 8-column sheets (columns E, SE, S, SW, W,
NW, N, NE) with the pack's own frame pixels, feet pivot and frame counts; a
small darkening tint was applied so the art sits in the muted arena palette.
No sprite pixel was drawn, traced or generated.

## Sova Digital free effect packs — combat, blood and spell effects

All effect ZIPs below are free downloads inside the same **Free Top-Down Asset
Pack** page: https://sovdigital.itch.io/free-top-down-asset-pack
Their art is repacked into `assets/fx/sova/*.png` by `tools/build_sovafx.py`
and drawn by `js/sovafx.js`. AI disclosure on the pack page (checked
2026-12-27): **AI Assisted** and **AI Graphics**. No military-themed art from
the pack is used.

Common licence line (LICENSE.txt in each ZIP, copies in this folder):
free for unlimited personal and commercial games; modify freely; credit
appreciated but not required; no reselling, redistributing, sublicensing or
sharing the graphics as assets, original or modified; no use in machine-learning
datasets or models; no use in NFTs.

- **Free Effects Sampler** (EffectsSamplerFree_v1.1.3) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack — licence line: free for
  personal and commercial games, modify freely, credit appreciated not required,
  no reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-effects-sampler-LICENSE.txt`. Used: knight_attack_trail_steel,
  knight_attack_spark_steel, knight_attack2_trail_fire, knight_attack2_spark_fire,
  fire_explosion_medium, teleport_in_cyan, pickup-burst, ripple-medium.
- **Free Ground Decals Sampler** (GroundDecalsSamplerFree_v1.0.1) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack — licence line: free for
  personal and commercial games, modify freely, credit appreciated not required,
  no reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-ground-decals-sampler-LICENSE.txt`. Used: scorch-mark-embers,
  ground-cracks-fine, blood-pool, rune-circle-violet-burned, frost-patch (decals).
- **Free Blood Splash** (FreeBloodSplash_v1.1.0) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack (full set:
  https://sovdigital.itch.io/blood-and-gore-effects) — licence line: free for
  personal and commercial games, modify freely, credit appreciated not required,
  no reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-blood-splash-LICENSE.txt`. Used: blood_splash_medium, blood_droplets,
  blood-pierce-spurt.
- **Free Projectile Effects** (ProjectileEffectsFree_v1.2.0) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack (full set:
  https://sovdigital.itch.io/projectile-impact-effects) — licence line: free for
  personal and commercial games, modify freely, credit appreciated not required,
  no reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-projectile-effects-LICENSE.txt`. Used: fire flight (8 headings),
  fire impact preview.
- **Free Spell Effects** (SpellEffectsFree_v1.2.1) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack (full set:
  https://sovdigital.itch.io/boss-spell-effects) — licence line: free for
  personal and commercial games, modify freely, credit appreciated not required,
  no reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-spell-effects-LICENSE.txt`. Used: energy_burst, shadow_orb, frost cast.
- **Free Magic Effects** (MagicEffectsFree_v1.2.2) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack (full set:
  https://sovdigital.itch.io/magic-ability-effects-set) — licence line: free for
  personal and commercial games, modify freely, credit appreciated not required,
  no reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-magic-effects-LICENSE.txt`. Used: portal_arcane_open, portal_arcane_loop,
  portal_arcane_close, frost_explosion_medium.
- **Free Spell Patterns** (FreeSpellPatterns_v1.1.2) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack (full set:
  https://sovdigital.itch.io/spell-patterns-set) — licence line: free for
  personal and commercial games, modify freely, credit appreciated not required,
  no reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-spell-patterns-LICENSE.txt`. Used: fire_nova_8.
- **Free Tornado Effects** (TornadoEffectsFree_v1.1.1) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack — licence line: free for
  personal and commercial games, modify freely, credit appreciated not required,
  no reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-tornado-effects-LICENSE.txt`. Used: fire_tornado.
- **Free Haunted Effects** (HauntedEffectsFree_v1.2.3) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack (full set:
  https://sovdigital.itch.io/haunted-effects) — licence line: free for personal
  and commercial games, modify freely, credit appreciated not required, no
  reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-haunted-effects-LICENSE.txt`. Used: spectral_spawn, ghost_mist,
  necrotic impact.
- **Free Ambient Effects** (AmbientEffectsFree_v1.1.2) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack (full set:
  https://sovdigital.itch.io/ambient-effects) — licence line: free for personal
  and commercial games, modify freely, credit appreciated not required, no
  reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-ambient-effects-LICENSE.txt`. Used: sparks_burst, ember_burst,
  dust_swirl, steam_vent.
- **Free Weather Effects** (WeatherEffectsFree_v1.3.1) — page:
  https://sovdigital.itch.io/free-top-down-asset-pack (full set:
  https://sovdigital.itch.io/weather-atmosphere-set) — licence line: free for
  personal and commercial games, modify freely, credit appreciated not required,
  no reselling or sharing as assets, no datasets or NFTs. Licence copy:
  `sova-fx-weather-effects-LICENSE.txt`. Used: wind_gust (8 headings),
  lightning_strike.

How the effect art was changed: frames cropped, long clips thinned to at most
every second frame and large cells scaled down so each sheet stays small;
128-colour palette. At runtime effects are tinted by luminance to the player
class or boss colour. No effect pixel is drawn, traced or generated by a script.
