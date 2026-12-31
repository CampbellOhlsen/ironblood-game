# IRONBLOOD — approved mockups to build (exact specs)

All of these were approved on the live game (build ba22507). Build them to look the same as the approved mockups. Colours, positions, sizes and timing are the same as the live game unless a value is given here. Use only the 4 px world grid for the new pixel art.

Attached panels (for reference; the left side is the live game, the right side is the approved look):
- `brief-bosses.png`: phase-2 boss art, shapes pixelated and glow smooth, panels for all 10 bosses.
- `pick-panel2.png`: health pickup, live on the left, approved on the right (5x zoom).
- `oga-hearts32.png`: the CC0 heart sprite sheet (96 x 128, 32 px hearts); the cropped sprite is the top-left 32 x 32 red heart.
- `attack-panel.png`: boss attack effects, live on the left, approved on the right (breath cone, four projectiles and their shadows).
- `ground-panel-1.png`: Frozen Pass. `ground-panel-2.png`: Drowned Hall. `brief-ground-34.png`: Doomspire on the left, Storm-Howe on the right.
- The VALHALLA WAITS screen is CSS only; its exact CSS is at the end of this file.

---

## 1. Phase-2 boss art: shapes pixelated, glow smooth

- Each phase-2 overlay (`IB.BossTransform.drawBack` and `drawFront`) keeps drawing exactly what it draws now, into an offscreen canvas covering the same 528 x 528 world-px box around the boss anchor (x -264..264, y -312..216).
- Only the shapes are pixelated. Every 4 px world cell whose average transparency is 42% or more becomes one solid block: its cell colour at full block alpha (6 steps). Halo rims, orbs, wings, clouds, feathers and spikes become crisp 4 x 4 px squares on the world grid.
- The glow stays smooth. Cells under 42% transparency keep the untouched smooth drawing, so soft light, haze and the aura stay exactly as they look now. No dither, no block halo.
- The block shapes are blitted over the smooth layer with image smoothing off. Same effect code, same colours, same motion. Hitboxes, timings and memory are untouched.
- Hrímgrimm's storm curls are soft stroked gradients and stay smooth under the 42% rule. His crown spikes and halo bits go to blocks.
- Touch: `js/bosstransform.js` only. No gameplay, numbers or audio changes.

## 2. Health pack: Leozlk CC0 heart + soft 2 px glow

- The medallion and the hand-drawn heart are gone. The pickup is the red pixel heart from "Hearts [32x32] & [16x16]" by Leozlk on OpenGameArt (CC0), drawn 1:1 at 32 x 32 world px in place of the smooth vector medallion in `drawPickup`. Same bob (+-4 px at 3.1 rad/s) and same size on screen.
- The sprite file is `hearts32x32.png` from the pack (attached as `oga-hearts32.png`); the build crops the top-left 32 x 32 heart (red) and saves it as `assets/fx/heart_pickup.png`.
- Ground shadow: 2 px cell ellipse, 13 x 5 cells, at the pickup ground point, dark alpha 0.40.
- Motes: three 2 x 2 px squares `#dcff96` rising around the heart, as today.
- Glow, softer: glow blocks are 2 px world squares. Two lobes: a round halo of radius 32 world px around the heart, and a ground ellipse 44 x 18 world px at the pickup ground point. Each block computes its strength (1 - distance) and takes one of 8 alpha steps through an ordered 4 x 4 Bayer threshold, peak alpha 0.50. The falloff is gentle, so there is no hard checker edge. Colour: pickup green `#b7ff5a`. No blur, no soft gradient. The pulse keeps its timing: strength scales 0.75 to 1.0, so the glow brightens in small steps.
- Credit: add the sprite to `CREDITS.md` as CC0 art by Leozlk (OpenGameArt). No attribution is required, the credit is a courtesy.
- Touch: `js/enemyart.js` (`drawPickup` body), new `assets/fx/heart_pickup.png`, `CREDITS.md`. Nothing else.

## 3. Player rune ring: one pixel ring, one sector per rune

Five soft arcs become one pixel ring just outside the zone ring. Each rune you hold owns one sector of that ring, in its element colour.

| Part | Value |
| --- | --- |
| Floor squash | 0.40, the same as the zone ring |
| Radius | zone ring + 16, or 76 when you hold runes and no Art zone (zone ring radii: 80 Astrið, 105 Sigrún, 145 Björn, 210 Halvar) |
| Cells | 4 px blocks snapped to the 4 px grid, like the zone ring |
| Backing | 6 px dark block (rgba(4,5,7,.5)) offset 2 px down under every cell |
| Sector | span 2π/n minus 0.24 rad, start at -π/2 + i·2π/n + 0.12 rad, element order Ember, Frost, Storm, Earth, Tide |
| Colour | element colour, hot cell every 5th block (element colour mixed 35% with white), alpha 0.95 |
| Rune notch | bright notch in the middle of each sector: centre block pushed out, two blocks at r+4, one at r+7, in the hot colour |
| Pulse | alpha 0.82 to 0.98 at 4 rad/s, static under reduced motion |
| Draw order | inside `drawPassiveZone` after the zone ring, before the class marks. Guard ring, attack outlines and boss tells keep drawing above it |
| Cost | about 120 to 200 fills per player per frame, less than the zone ring |
| Code | replace `drawPassiveZoneElements` in `js/art.js`. No change to zone data, rules or gameplay. Guest view uses the same zone data (els), so both sides match |

## 4. Boss attack effects: pixelated

Everything else in the attack kit is already pixel (projectile and impact sprites, wind-blade rings, burst sprites, ground markers).

- Rule: draw the effect into an offscreen canvas at full size, reduce it to 4 px world cells, quantise transparency to 5 levels with an ordered 4 x 4 Bayer dither, blit back with smoothing off.
- Breath cone (Fáfnir and any breathing boss, `Art.drawBreath` in `js/art.js`): offscreen box 1040 x 520 world px anchored at the boss feet. The cone keeps its shape, colours, length and fade; its soft gradient turns into a dither that gets sparser toward the tip.
- Projectile look (`js/fxart.js`: `projectileGlow`, `drawProjectileTrail`, `projectileShadowStamp`): offscreen box 192 x 224 world px around each shot. The glow becomes a block halo, the trail becomes block dots, and the soft floor shadow becomes a dither block shadow. Keep the sprite drawing as it is.
- Phase-2 aura ring (`Art.drawBossAura` in `js/art.js`): 4 px dither disc for the fill, and the existing `pixelRingBand` blocks for the 5 px ring stroke, so it matches the other ground rings.

## 5. Arena ground art: pixelated

The animated ground layer drawn by `js/arenaart.js` (`drawGroundFx`). Ashen Pit has no live ground layer, its floor is the painted arena image.

- Rule: redraw each piece as blocks on the 4 px world grid. Positions come straight from `IB.ENV` (`ice`, `vents`, `fissures`, `stormstones`), so every piece sits where the live one sits. Radii, squash and pulse timing stay as they are now. Glows, mist and filled areas use ordered dither in 4 px blocks. Rims, rune marks, cracks and sparks are block strokes: chains of 4 px blocks, never thin smooth lines. Dashes are made by skipping blocks.

Frozen Pass (`snowIceFx`, `IB.ENV.ice`): ice floes at the same two ellipses. Dither fill in pale blue, brighter toward the centre; dashed rim of 4 px blocks with a darker block drop shadow one cell below; stepped block cracks in `#245c8c`; a few white block glints.

Drowned Hall (`drownedVentFx`, `IB.ENV.vents`): five vents at the same spots, squashed ellipses. Dark block rim, dithered disc, a block rune glyph in the centre (`#96ffeb`), 4 px dither glow halo around, dashed block ring that expands outward, and short block wave dashes drifting on the floor.

Doomspire (`doomFissureFx`, `IB.ENV.fissures`): two lava cracks on the same polylines. A one-cell bright core (`#ff7a24`), hot blocks `#ffd678` every sixth cell, a dark scar block on each side, sparse dither glow at distance two, and rising 4 px spark blocks.

Storm-Howe (`stormStoneFx`, `IB.ENV.stormstones`): five ward stones at the same spots. Scorched dark block ring, dashed gold rune ring, five short block arms as the sigil, dither glow inside, dashed block ring expanding outward, and a light block-dither mist drifting across the floor.

---

## 6. VALHALLA WAITS end screen in the new UI style

Restyle the `#end` screen to the new UI. The markup, wording, stats, board rows and buttons stay the same; this is CSS. The SAGA COMPLETE, practice and co-op end screens use the same card, so they get the same look for free. Title colour stays bone on all of them.

Also restyle the two smaller pieces on this screen to match: the NEW HIGHEST SAGA chip becomes a flat gold tag (`#d9c49b` background, `#130c0c` text, weight 700, letter-spacing .2em, no tilt, `3px 3px 0 #000` shadow, pulse animation off) and the leave-party ghost button follows the QUIT TO MAIN MENU button style below.

```css
#end .end-card{width:min(80%,calc(var(--s)*64));background:#130c0c;border:3px solid #46372d;border-radius:0;box-shadow:8px 8px 0 #000;clip-path:none;animation:none;padding:0;overflow:hidden;max-height:94%}
#end .end-card::before{display:none}
#end .end-scroll{padding:calc(var(--s)*1.25) calc(var(--s)*3.2) calc(var(--s)*.8)}
#end .end-kicker{color:#d9c49b;font-weight:700;letter-spacing:.24em;font-size:clamp(12px,calc(var(--s)*1.0),24px);text-shadow:none;padding-left:.24em}
#end .end-title{background:none;-webkit-background-clip:border-box;background-clip:border-box;-webkit-text-fill-color:#efe2c6;color:#efe2c6;filter:none;transform:none;text-shadow:2px 2px 0 #000;font-size:clamp(28px,calc(var(--s)*4.4),80px);letter-spacing:.05em;line-height:.95;margin:.04em 0 .22em;font-weight:400}
#end .end-title.defeat{filter:none}
#end .end-text{color:#b09e84;font-weight:400;font-size:clamp(12px,calc(var(--s)*1.0),24px);line-height:1.28;letter-spacing:.04em;margin:0 auto calc(var(--s)*.45);text-shadow:none;max-width:94%}
#end .end-text b{color:#efe2c6}
#end .end-next{display:inline-block;position:relative;margin:0 auto calc(var(--s)*.55);padding:calc(var(--s)*.34) calc(var(--s)*.9) calc(var(--s)*.34) calc(var(--s)*1.1);background:#0a0606;border:2px solid #46372d;border-radius:0;box-shadow:inset 4px 0 0 #d9c49b,3px 3px 0 #000;color:#d9c49b;font-family:"VT323",monospace;font-weight:700;font-size:clamp(12px,calc(var(--s)*.95),22px);letter-spacing:.14em;transform:none;max-width:96%;line-height:1.1;text-transform:uppercase;text-shadow:none}
#end .end-score{margin:calc(var(--s)*.25) auto calc(var(--s)*.55)}
#end .end-score-label{font-size:clamp(11px,calc(var(--s)*.85),22px);letter-spacing:.28em;color:#d9c49b;font-weight:700}
#end .end-score-num{font-weight:400;font-size:clamp(34px,calc(var(--s)*4.7),80px);color:#efe2c6;text-shadow:3px 3px 0 #000;line-height:1.0}
#end .new-best{transform:none;border-radius:0;box-shadow:3px 3px 0 #000;background:#d9c49b;color:#130c0c;font-weight:700;letter-spacing:.2em;animation:none}
#end .stats{gap:calc(var(--s)*.55);background:none;border:0;max-width:100%;margin-bottom:calc(var(--s)*.7)}
#end .stats div{background:#0a0606;border:2px solid #46372d;border-radius:0;box-shadow:3px 3px 0 #000;padding:calc(var(--s)*.5) calc(var(--s)*.4);gap:calc(var(--s)*.1)}
#end .stats span{color:#d9c49b;font-weight:700;letter-spacing:.14em;font-size:clamp(10px,calc(var(--s)*.8),20px)}
#end .stats b{color:#efe2c6;font-weight:700;font-size:clamp(15px,calc(var(--s)*1.4),30px)}
#end .end-board{background:#0a0606;border:2px solid #46372d;border-radius:0;box-shadow:none;margin-bottom:0}
#end .board-head{background:#0e0808;border-bottom:2px solid #46372d;color:#d9c49b;font-weight:700;letter-spacing:.09em;padding:.42em .8em .36em;text-align:left;text-shadow:none;font-size:clamp(11px,calc(var(--s)*.88),22px)}
#end .board-head b{color:#d9c49b;font-size:inherit;letter-spacing:inherit}
#end .board-rows{display:flex;flex-direction:column}
#end .board-row{align-items:center;min-height:calc(var(--s)*2.15);padding:.24em .8em .2em;gap:calc(var(--s)*.45);color:#efe2c6;font-family:"VT323",monospace;font-size:clamp(12px,calc(var(--s)*.92),22px);letter-spacing:.04em;text-shadow:none}
#end .board-row + .board-row{border-top:1px solid #2a1f19}
#end .board-row:nth-child(odd){background:#0e0808}
#end .board-row.players{background:#1c1212;box-shadow:inset 3px 0 0 #d9c49b}
#end .board-rank{color:#d9c49b;font-weight:700}
#end .board-name{color:#efe2c6;font-weight:700;text-transform:uppercase}
#end .board-name em{color:#d9c49b}
#end .board-dmg{color:#d9c49b;font-weight:700}
#end .board-pct{color:#b09e84}
#end .end-actions{border-top:2px solid #2a1f19;background:none;gap:calc(var(--s)*.6) calc(var(--s)*.8);padding:calc(var(--s)*.65) calc(var(--s)*2.2) calc(var(--s)*.75)}
#end .end-actions .btn{border-radius:0;clip-path:none;transform:none;font-family:"VT323",monospace;font-weight:700}
#end #againBtn{background:#8f1418;border:3px solid #b5382c;color:#fff3da;box-shadow:5px 5px 0 #000;font-size:clamp(20px,calc(var(--s)*2.0),44px);letter-spacing:.06em;padding:calc(var(--s)*.5) calc(var(--s)*1.6) calc(var(--s)*.4)}
#end #againBtn .btn-ico{width:1.1em;height:1.1em}
#end #againBtn:hover,#end #againBtn:focus-visible{background:#b5382c;border-color:#c4402f;color:#fff3da}
#end #endMenuBtn{background:#0a0606;border:2px solid #46372d;color:#d9c49b;box-shadow:4px 4px 0 #000;font-size:clamp(15px,calc(var(--s)*1.45),32px);letter-spacing:.06em;padding:calc(var(--s)*.5) calc(var(--s)*1.4) calc(var(--s)*.4);min-height:0}
#end #endMenuBtn:hover{background:#130c0c;border-color:#d9c49b;color:#efe2c6}
#end .end-actions .press-hint{color:#b09e84;font-family:"VT323",monospace;letter-spacing:.2em;margin-top:calc(var(--s)*.1)}
```

Notes: the mock was checked at 1024 x 760 and fits all four board rows with no scrollbar. The old `#end` responsive rules in `style.css` (around lines 2200 and 4950) still assume the old paddings and the old `end-next` bar. Give them a matching pass so the card stays clean on phone widths (for example 2 x 2 stat tiles and a smaller title).

## 7 and 8 (owner additions)

7. Find every remaining smooth or vector drawing in the combat effects and ground markers (for example soft gradient glows, anti-aliased arcs and circles, blur shadows, particle dots) and pixelate them on the 4 px grid so they match the pass above. Keep gameplay, hitboxes and timing the same. Smooth soft light stays smooth only where the spec says so (the phase-2 glow and Hrímgrimm's curls). No smooth shapes are left in markers or attack effects.
8. Ground markers must follow the axis of the arena's ground: every ground marker (telegraphs, attack area markers, zone and rune rings, boss tells, shadows, pickups) uses the same floor squash and ellipse axis as the arena floor (the existing ground ellipse, GYS 0.62 style), so all of them look consistent on the tilted floor. Markers that are circles today must read as ellipses on the arena plane, and all of them share one helper.
