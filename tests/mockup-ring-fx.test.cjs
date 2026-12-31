'use strict';
// Mockup pixel pass: player rune ring sectors, pixelated boss attack effects,
// remaining smooth combat effects and the shared ground-marker floor helper.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const art = read('js/art.js'), fx = read('js/fxart.js'), markers = read('js/markers.js');
const game = read('js/game.js'), enemyart = read('js/enemyart.js');

function functionSource(name, src) {
  const m = src.match(new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'));
  return m ? m[0] : '';
}

test('player rune ring replaces the five smooth arcs with one 4 px sector ring in element order', () => {
  const fn = functionSource('drawPassiveZoneElements', art);
  assert.ok(fn, 'drawPassiveZoneElements present');
  assert.match(art, /const RUNE_RING_ORDER = \['ember', 'frost', 'storm', 'earth', 'tide'\];/);
  assert.match(fn, /const sq = gy \|\| \.40, rad = r > 0 \? r \+ 16 \* FS : 76 \* FS/, 'zone ring + scaled 16, or scaled 76 with no Art zone');
  const sectors = functionSource('runeRingSectors', art);
  assert.match(sectors, /const n = held\.length, span = TAU \/ n - \.24/);
  assert.match(sectors, /const start = -Math\.PI \* \.5 \+ i \* TAU \/ n \+ \.12/);
  assert.match(sectors, /hot: mixHex\(held\[i\]\.color, '#ffffff', \.35\)/, 'hot cell is element mixed 35% with white');
  const backing = functionSource('drawRuneRingBacking', art);
  assert.match(backing, /passiveZoneBlock\(c, cx \+ Math\.cos\(a\) \* rad, cy \+ Math\.sin\(a\) \* rad \* sq \+ 2, 6, 'rgba\(4,5,7,\.5\)'\)/, '6 px dark backing 2 px down');
  const cells = functionSource('drawRuneRingCells', art);
  assert.match(cells, /passiveZoneBlock\(c, cx \+ Math\.cos\(a\) \* rad, cy \+ Math\.sin\(a\) \* rad \* sq, 4, k % 5 === 0 \? sec\.hot : sec\.el\.color\)/, '4 px cells, hot every 5th block');
  assert.match(fn, /const alpha = calm \? \.95 : \.82 \+ \.16 \* \(\.5 \+ \.5 \* Math\.sin\(\(t \|\| 0\) \* 4\)\)/);
  assert.match(fn, /Math\.sin\(\(t \|\| 0\) \* 4\)/, 'pulse at 4 rad/s, static under reduced motion');
  const notch = art.match(/const runeRingNotchPoints = [\s\S]*?\];/)[0];
  assert.match(notch, /rad \+ 2\)[\s\S]*rad \+ 4\)[\s\S]*rad \+ 4\)[\s\S]*rad \+ 7\)/, 'rune notch: pushed centre, two at r+4, one at r+7');
  assert.equal(/\.arc\(|\.ellipse\(|strokeStyle/.test(fn + sectors + backing + cells), false, 'no smooth arcs or strokes remain in the rune ring');
  assert.match(art, /function heldRuneDefs\(els, defs, order\) \{[\s\S]*?els\.indexOf\(order\[i\]\) >= 0 && defs\[order\[i\]\]/, 'sectors follow element order');
  // Draw order: after the zone ring, before class marks.
  const zone = functionSource('drawPassiveZone', art);
  assert.ok(zone.indexOf('drawPassiveZoneElements(c, z, cx, cy, r, gy, t);') > zone.indexOf('passiveZoneRing(c, cx, cy, r, gy, 4'), 'rune ring draws after the zone ring');
  assert.ok(zone.indexOf('drawPassiveZoneElements(c, z, cx, cy, r, gy, t);') < zone.indexOf('passiveZoneMarks('), 'rune ring draws before class marks');
});

test('boss attack effects are reduced to 4 px Bayer-dithered blocks', () => {
  assert.match(art, /const BAYER4 = \[0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5\];/);
  assert.match(art, /function bayer4\(i, j\) \{ return \(BAYER4\[\(j & 3\) \* 4 \+ \(i & 3\)\] \+ \.5\) \/ 16; \}/);
  assert.match(art, /const cell = opts\.cell \|\| 4;/);
  assert.match(art, /ditherAlphaLevels\(img, cw, ch, opts\.levels \|\| 5, opts\.peak == null \? 1 : opts\.peak\);/);
  assert.match(art, /function ditherAlphaLevels\(img, cw, ch, levels, peak\) \{[\s\S]*?const lv = Math\.min\(last, Math\.floor\(a \* last \+ bayer4\(i, j\)\)\);/);
  assert.match(art, /sg\.scale\(1 \/ cell, 1 \/ cell\);/);
  assert.match(art, /c\.imageSmoothingEnabled = false;\n    c\.globalCompositeOperation = opts\.blend \|\| 'source-over';\n    c\.drawImage\(surf\.dst, ax0 \+ box\.x, ay0 \+ box\.y, bw, bh\);/);
  // Breath cone: 1040 x 520 box at the boss feet, pixelated, no direct smooth arcs.
  const breath = functionSource('drawBreath', art);
  assert.match(breath, /pixelateEffect\(c, b\.x, b\.y, \{ x: -520, y: -260, w: 1040, h: 520 \}, function \(sc\)/);
  assert.match(breath, /\{ blend: 'lighter' \}/);
  assert.equal(/c\.scale\(1, GYS\); c\.rotate\(dir\)|createLinearGradient|\.arc\(/.test(breath), false, 'breath cone itself draws no smooth arc or gradient');
  // Projectile look: 192 x 224 box around each shot.
  const proj = fx.slice(fx.indexOf('function drawProjectile(c, p) {'), fx.indexOf('function drawRing(c, r, t) {'));
  assert.match(proj, /const pixelLook = IB\.Draw && IB\.Draw\.pixelateEffect;/);
  assert.match(proj, /pixelLook\(c, sx, sy, \{ x: -96, y: -112, w: 192, h: 224 \}, look/);
  assert.equal(/createRadialGradient|\.ellipse\(/.test(fx), false, 'fxart has no smooth gradient glow or ellipse trail left');
  const stamp = functionSource('paintShadowStamp', fx);
  assert.match(stamp, /g\.fillRect\(i \* 4, j \* 4, 4, 4\);/);
  assert.match(stamp, /if \(a <= bayer4\(i, j\)\) continue;/);
  assert.match(functionSource('projectileShadowStamp', fx), /paintShadowStamp\(g\);/);
  // Phase-2 aura ring: 4 px dither disc + existing 5 px pixelRingBand stroke.
  const aura = functionSource('drawBossAura', art);
  assert.match(aura, /const sq = floorSquash\(\), cx = b\.x, cy = b\.y \+ 3;/);
  assert.match(aura, /drawBossAuraFill\(c, cx, cy, rad, col, sq\);/);
  const auraFill = functionSource('drawBossAuraFill', art);
  assert.match(auraFill, /const cell = 4;/);
  assert.match(auraFill, /c\.fillRect\(i \* cell, j \* cell, cell, cell\);/);
  assert.match(aura, /IB\.Draw\.pixelRingBand\(c, cx, cy, rad \* \.8 \+ Math\.sin\(t \* 3\) \* 6 \* FS, 5 \* FS, col, \.28 \+ \.12 \* Math\.sin\(t \* 6\), 'lighter'\);/);
  assert.equal(/createRadialGradient|\.arc\(|\.stroke\(/.test(aura), false, 'aura has no smooth gradient fill or arc stroke');
});

test('no smooth or vector combat effects or ground markers remain', () => {
  // Hit flash, shadows and player attack effects.
  const flash = functionSource('drawBossFlash', art);
  assert.equal(/createRadialGradient|\.arc\(|\.fill\(\)/.test(flash), false, 'boss hit flash is 4 px blocks');
  assert.match(flash, /c\.fillRect\(i \* cell, j \* cell, cell, cell\);/);
  const shadow = functionSource('drawBossShadow', art);
  assert.equal(/createRadialGradient|\.arc\(|\.ellipse\(/.test(shadow), false, 'boss shadow is block dither');
  assert.match(shadow, /const sq = floorSquash\(\), rx = sw \* 1\.16;/);
  assert.match(shadow, /drawFloorShadowBlocks\(c, 0, 4, rx, rx \* sq, bShOp\);/);
  const atk = functionSource('drawPlayerAttack', art);
  assert.match(atk, /pixelateEffect\(c, p\.x, p\.y, \{ x: -320, y: -260, w: 640, h: 400 \}/);
  assert.equal(/c\.scale\(1, GYS\);/.test(atk), false, 'player attack goes through the 4 px pass');
  const particles = art.slice(art.indexOf('const PARTICLE_DRAW = {'), art.indexOf('function drawParticle(c, p) {'));
  assert.equal(/createRadialGradient|\.arc\(|\.ellipse\(/.test(particles), false, 'particle dots, embers, smoke and shards are blocks');
  assert.match(particles, /c\.fillRect\(snapPx\(p\.x - kx \* l \* t, 4\), snapPx\(p\.y - ky \* l \* t, 4\), 4, 4\);/);
  assert.match(particles, /smokeSprite\(p\.color\)/);
  const paintSmoke = functionSource('paintSmokeBlocks', art);
  assert.match(paintSmoke, /g\.fillRect\(i \* 4, j \* 4, 4, 4\);/);
  const fallback = art.slice(art.indexOf('function drawProjectile(c, p) {'), art.indexOf('function drawParticle(c, p) {'));
  assert.match(fallback, /pixelateEffect\(c, p\.x, sy, \{ x: -96, y: -112, w: 192, h: 224 \}, function \(sc\)/);
  // Markers: the pixel marker module has no vector arc/ellipse drawing.
  assert.equal(/\.arc\(|\.ellipse\(|createRadialGradient|createLinearGradient/.test(markers), false, 'markers.js has no smooth shapes or gradients');
  // Element ground patches in game.js are 4 px Bayer-dithered blocks.
  const patches = functionSource('drawElementPatches', game);
  assert.match(patches, /const sq = D\.floorSquash \? D\.floorSquash\(\) : GYS;/);
  assert.match(patches, /paintElementPatch\(c, patch, patch\.r, sq, k, bayer\);/);
  const paintPatch = functionSource('paintElementPatch', game);
  assert.match(paintPatch, /c\.fillRect\(i \* 4, j \* 4, 4, 4\);/);
  assert.match(paintPatch, /if \(bayer\(i, j\) > \(rim \? \.55 \+ \.3 \* k : \.42\)\) continue;/);
  assert.equal(/\.ellipse\(|\.arc\(|createRadialGradient|\.stroke\(/.test(patches + paintPatch), false, 'element patches are blocks, not smooth ellipse fills');
  // Enemy shadows and spawn mound are block ellipses.
  assert.equal(/D\.ell\(c, 0, 4, rad/.test(enemyart), false, 'old smooth enemy shadow removed');
  assert.match(enemyart, /drawBlockEllipse\(c, 0, 4, rx, rx \* floorSquash\(\), '#000', \.44 \* sh\.op, true\);/);
});

test('every ground marker shares one floor squash and ellipse axis helper', () => {
  assert.match(art, /const W = 1280, H = 720, TAU = Math\.PI \* 2, GYS = 0\.62;/);
  assert.match(art, /function floorSquash\(sq\) \{ return typeof sq === 'number' && isFinite\(sq\) \? sq : GYS; \}/);
  assert.match(art, /function floorPoint\(cx, cy, dx, dy, sq\) \{ return \{ x: cx \+ dx, y: cy \+ dy \* floorSquash\(sq\) \}; \}/);
  assert.match(art, /function floorEllipse\(c, cx, cy, rx, sq, start, end, ccw\) \{\n    c\.ellipse\(cx, cy, rx, rx \* floorSquash\(sq\), 0, start \|\| 0, end == null \? TAU : end, !!ccw\);\n  \}/);
  assert.match(art, /floorSquash, floorPoint, floorEllipse, bayer4, snapPx, pixelateEffect\n  \};/, 'shared helpers exported on IB.Draw');
  // Channel 0.62 is used by markers, telegraphs, rings, guard/aim, shadows, auras, breath and patches.
  const uses = [
    ['markers', markers, /const GYS = D\.floorSquash \? D\.floorSquash\(\) : \(IB\.GYS \|\| \.62\);/],
    ['fxart', fx, /function floorSquash\(\) \{ return IB\.Draw && IB\.Draw\.floorSquash \? IB\.Draw\.floorSquash\(\) : GYS; \}/],
    ['enemyart', enemyart, /function floorSquash\(\) \{ return D\.floorSquash \? D\.floorSquash\(\) : \.62; \}/],
    ['game patches', game, /D\.floorSquash\(\) : GYS/],
    ['boss aura', art, /const sq = floorSquash\(\), cx = b\.x, cy = b\.y \+ 3;/],
    ['boss shadow', art, /const sq = floorSquash\(\), rx = sw \* 1\.16;/],
    ['breath', art, /sc\.scale\(1, floorSquash\(\)\); sc\.rotate\(dir\);/],
    ['player attack', art, /sc\.scale\(1, floorSquash\(\)\);/]
  ];
  for (const [name, src, re] of uses) assert.match(src, re, name + ' uses the shared floor squash helper');
  // fxart telegraph/ring floor planes use the helper too.
  assert.equal(/c\.scale\(1, GYS\)/.test(fx), false, 'fxart floor markers use floorSquash()');
  assert.ok((fx.match(/c\.scale\(1, floorSquash\(\)\)/g) || []).length >= 4, 'portal, line/cone tells and ring blades share the helper');
  // Marker circle predicates read x and y/GYS so circle markers read as ellipses on the arena plane.
  assert.match(markers, /const pixCirclePred = \(r\) => \(px, py\) => \{\n    const dx = px, dy = py \/ GYS;/);
  assert.match(markers, /function pixArcOn\(px, py, ri2, ro2, aim, half\) \{\n    const dx = px, dy = py \/ GYS;/);
});
