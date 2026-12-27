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
