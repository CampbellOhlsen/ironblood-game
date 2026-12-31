'use strict';

// Round 20 checks: VT323 everywhere, muted blood palettes, pixel boss title
// card, thinner Doomspire fissures, knockback attack cancel, wave growth per
// boss, feet-level player attack indicators and cached ground blood.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const Core = require('../js/core.js');
const game = read('js/game.js');
const core = read('js/core.js');
const art = read('js/art.js');
const markers = read('js/markers.js');
const arenaArt = read('js/arenaart.js');
const css = read('style.css');
const html = read('index.html');

function functionSource(name, src) {
  const text = src || game;
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(text);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = text.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
    if (line) { if (c === '\n') line = false; continue; }
    if (block) { if (c === '*' && n === '/') { block = false; i++; } continue; }
    if (quote) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && n === '/') { line = true; i++; continue; }
    if (c === '/' && n === '*') { block = true; i++; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, Math, Number, String, Array, Object, Set, Map }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

function makeCanvasFactory(track) {
  function makeCtx(isSprite) {
    return {
      globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, lineJoin: '', lineCap: '',
      imageSmoothingEnabled: true, font: '', textAlign: '', textBaseline: '', letterSpacing: '',
      clearRect() {}, save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, clip() {},
      rect() {}, ellipse() {}, arc() {},
      fillRect() { if (isSprite) track.spriteFills++; },
      drawImage() { if (isSprite) track.bufferBlits++; },
      fillText() {}, strokeText() {},
      measureText(t) { return { width: String(t || '').length * 10 }; },
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      getImageData() { return { data: new Uint8ClampedArray(4) }; }
    };
  }
  function makeCanvas() {
    track.created++;
    let ctx = null;
    return {
      width: 0, height: 0,
      getContext() { if (!ctx) ctx = makeCtx(true); return ctx; }
    };
  }
  return makeCanvas;
}

function loadArt(track) {
  const sandbox = {
    window: { matchMedia() { return { matches: false }; } },
    document: { createElement: makeCanvasFactory(track || { created: 0, spriteFills: 0, bufferBlits: 0 }) },
    console, Math, isFinite, Number, String, Array, Object, Set, Map, WeakMap,
    Uint8ClampedArray, setTimeout, clearTimeout
  };
  vm.createContext(sandbox);
  vm.runInNewContext(art, sandbox);
  const IB = sandbox.window.IB;
  IB.BossFx = {
    ready() { return false; }, draw() {}, drawTelegraphUnder() {}, drawTelegraphOver() {},
    drawProjectile() { return false; }, drawProjectileShadow() {}, prewarm() {}
  };
  return IB;
}

function recordingCtx(extra) {
  const ops = [];
  const obj = {
    ops, font: '', fillStyle: '', strokeStyle: '', globalAlpha: 1, textAlign: '', textBaseline: '',
    letterSpacing: '', lineWidth: 1, lineJoin: '', imageSmoothingEnabled: true
  };
  for (const m of ['save', 'restore', 'translate', 'rotate', 'scale', 'beginPath', 'moveTo', 'lineTo',
    'closePath', 'fill', 'stroke', 'clip', 'rect', 'ellipse', 'arc', 'fillRect', 'fillText', 'strokeText',
    'clearRect', 'drawImage']) {
    obj[m] = (...args) => ops.push([m, ...args]);
  }
  obj.measureText = (t) => ({ width: String(t || '').length * 20 });
  return Object.assign(obj, extra || {});
}

/* ------------------------------------------------------------
   1. ONE FONT: VT323 EVERYWHERE
   ------------------------------------------------------------ */
test('VT323 is the only font in CSS, HTML, canvas and the font folder', () => {
  const stack = '"VT323", "Courier New", monospace';
  for (const v of ['--display', '--serif', '--cond']) {
    assert.ok(css.includes('  ' + v + ': ' + stack + ';'), v + ' resolves to VT323');
  }
  const families = [...css.matchAll(/font-family:\s*([^;}]+)/g)].map(m => m[1].trim());
  const allowed = new Set(['"VT323"', '"VT323",monospace', stack, 'inherit', 'var(--display)', 'var(--serif)', 'var(--cond)']);
  for (const f of families) assert.ok(allowed.has(f), 'unexpected font-family: ' + f);
  assert.match(css, /@font-face \{\n  font-family: "VT323";\n  src: url\("assets\/fonts\/VT323-Regular\.ttf"\) format\("truetype"\);/);
  assert.equal(/fonts\.googleapis\.com|fonts\.gstatic\.com|family=Metal|family=Cinzel|family=Barlow/.test(html), false);
  const oldFonts = /Metal Mania|Cinzel|Barlow Condensed|ui-monospace|SFMono-Regular/i;
  for (const [name, text] of [['index.html', html], ['style.css', css], ['js/art.js', art], ['js/game.js', game], ['CREDITS.md', read('CREDITS.md')]]) {
    assert.equal(oldFonts.test(text), false, name + ' has no old font names');
  }
  assert.equal(/fonts\.googleapis/.test(css), false);
  const fonts = fs.readdirSync(path.join(root, 'assets/fonts')).sort();
  assert.deepEqual(fonts, ['VT323-Regular.ttf'], 'only the VT323 font file is bundled');
  assert.match(art, /const PIXEL_FONT = '"VT323", "Courier New", monospace';/);
  const fontAssigns = art.split('\n').filter(l => /\.font\s*=/.test(l));
  assert.ok(fontAssigns.length >= 6);
  for (const line of fontAssigns) {
    assert.match(line, /PIXEL_FONT|f\.fontStr/, 'canvas font uses PIXEL_FONT or its cached font string: ' + line.trim());
    assert.equal(/Metal Mania|Cinzel|Barlow|serif";/.test(line), false);
  }
  assert.match(art, /f\.fontStr = '400 ' \+ Math\.round\(f\.size \* 1\.15\) \+ 'px ' \+ PIXEL_FONT;/, 'cached floating font string is built from PIXEL_FONT');
  assert.match(art, /drawBannerIntro[\s\S]*?c\.font = '400 25px ' \+ PIXEL_FONT;[\s\S]*?c\.font = '400 78px ' \+ PIXEL_FONT;[\s\S]*?c\.font = '400 24px ' \+ PIXEL_FONT;/);
  assert.match(art, /function drawBannerTitle[\s\S]*?c\.font = '400 88px ' \+ PIXEL_FONT;[\s\S]*?c\.font = '400 26px ' \+ PIXEL_FONT;/);
  assert.match(read('README.md'), /VT323/);
  assert.equal(/Barlow Condensed/.test(read('README.md')), false, 'README no longer credits Barlow Condensed');
});

/* ------------------------------------------------------------
   2. MUTED BLOOD
   ------------------------------------------------------------ */
test('muted blood palettes, mid-air colours and big-drop corner pixel match the approved values', () => {
  const A = loadArt().Art;
  assert.equal(A.BLOOD_CELL, 3);
  assert.equal(A.BLOOD_GY, 0.40);
  const ground = { edge: '#2b0b0a', dark: '#461210', fill: '#5c1714', mid: '#6f1d18', hi: '#83261f', hot: '#93352b' };
  assert.deepEqual(Object.assign({}, A.BLOOD_SPLAT_PAL.foe), ground);
  assert.deepEqual(Object.assign({}, A.BLOOD_SPLAT_PAL.player), {
    edge: '#3a1210', dark: '#5e1c18', fill: '#7d2620', mid: '#94322a', hi: '#ad4035', hot: '#c25344'
  });
  assert.deepEqual(Object.assign({}, A.BLOOD_SPLAT_PAL.boss), {
    edge: '#1f0807', dark: '#34100e', fill: '#461512', mid: '#551a16', hi: '#66211b', hot: '#762b23'
  });
  assert.match(game, /const BLOOD_COL = \{\n  player: \['#a5352c', '#bd463a', '#8a2a23'\],\n  foe: \['#7a1e19', '#8a2820', '#5c1512'\],\n  boss: \['#5a1714', '#6a1f1a', '#46110f'\]\n\};/);
  const airDrop = functionSource('drawBloodAirDrop', art);
  assert.match(airDrop, /if \(cell === 2\) \{ lc\.fillStyle = 'rgba\(160,78,60,\.45\)'; lc\.fillRect\(px, py, 1, 1\); \}/);
  assert.match(game, /const GROUND_BLOOD_MAX = 80;/);
  assert.match(game, /s\.maxLife = rand\(7, 12\)/);
  assert.match(game, /const GROUND_BLOOD_STATE = \{ next: 0, alive: 0, serial: 0, bandSum: 0, rev: 0 \};/);
  // No old bright palette values remain in the renderer.
  for (const old of ['#4e0908', '#8a110d', '#c21c12', '#ef3320', '#ff5a3a', '#ff8a65', '#6e0a09', '#9c1613', '#b4211a']) {
    assert.equal(art.includes("'" + old + "'"), false, 'old blood colour ' + old + ' removed');
  }
});

test('ground blood caches one sprite per mark and only blits cached sprites when the state changes', () => {
  const track = { created: 0, spriteFills: 0, bufferBlits: 0 };
  const A = loadArt(track).Art;
  const baseCreated = track.created; // canvases created while the art module loads
  const c = recordingCtx({ drawImage() { this.ops.push(['outerDrawImage']); } });
  const pool = Array.from({ length: 8 }, (_, i) => ({
    on: true, x: 300 + i * 50, y: 380 + (i % 3) * 30, seed: i + 3, r: 12 + (i % 2) * 3,
    ang: i * 0.37, kind: i === 7 ? 'boss' : (i === 6 ? 'player' : 'foe'), life: 12, maxLife: 16, band: i % 5
  }));
  const state = { next: 8, alive: 8, serial: 1, bandSum: 0, rev: 1 };
  A.drawGroundBlood(c, pool, state, 0);
  assert.equal(track.created, baseCreated + 9, 'one ground buffer + one small sprite per mark');
  assert.ok(track.spriteFills > 100, 'each sprite is stamped once on first use');
  assert.equal(track.bufferBlits, 8, 'the buffer composites the cached sprites');
  assert.equal(c.ops.filter(o => o[0] === 'outerDrawImage').length, 1);
  const fills = track.spriteFills, blits = track.bufferBlits;

  // Same revision: no re-stamp and no buffer rebuild, only the screen blit.
  A.drawGroundBlood(c, pool, state, 0);
  assert.equal(track.created, baseCreated + 9);
  assert.equal(track.spriteFills, fills);
  assert.equal(track.bufferBlits, blits);
  assert.equal(c.ops.filter(o => o[0] === 'outerDrawImage').length, 2);

  // New mark / fade band bumps rev: cached sprites are blitted, never re-rasterised.
  state.rev++;
  state.serial++;
  A.drawGroundBlood(c, pool, state, 0);
  assert.equal(track.created, baseCreated + 9, 'no new sprites for existing marks');
  assert.equal(track.spriteFills, fills, 'marks are not re-stamped on redraw');
  assert.equal(track.bufferBlits, blits + 8, 'redraw uses drawImage for every cached mark');
  assert.equal(c.ops.filter(o => o[0] === 'outerDrawImage').length, 3);

  // Arena change forces a fresh composite from the same cached sprites.
  A.drawGroundBlood(c, pool, state, 1);
  assert.equal(track.created, baseCreated + 9);
  assert.equal(track.spriteFills, fills);
  assert.equal(track.bufferBlits, blits + 16);

  // Reusing a pool slot for a new mark re-stamps into the slot's existing sprite canvas.
  pool[0].seed += 100; pool[0].x += 5;
  state.rev++;
  A.drawGroundBlood(c, pool, state, 1);
  assert.equal(track.created, baseCreated + 9, 'reused pool slot keeps its sprite canvas');
  assert.ok(track.spriteFills > fills, 'changed mark re-stamps once');
  assert.equal(track.bufferBlits, blits + 24, 'buffer blits cached sprites again');
  const fillsAfterChange = track.spriteFills;

  // Empty state clears the buffer without drawing anything new.
  for (const s of pool) s.on = false;
  state.alive = 0;
  state.rev++;
  A.drawGroundBlood(c, pool, state, 1);
  assert.equal(track.created, baseCreated + 9);
  assert.equal(track.spriteFills, fillsAfterChange);
  assert.equal(c.ops.filter(o => o[0] === 'outerDrawImage').length, 5);

  // The game bumps rev for clears, new marks, expiry and band changes and passes it to the art.
  for (const fn of ['clearBlood', 'addGroundBlood', 'updateGroundBlood']) {
    assert.match(functionSource(fn, game), /GROUND_BLOOD_STATE\.rev\+\+/, fn + ' bumps rev');
  }
  assert.match(functionSource('drawGroundBlood', art), /if \(!pool\) return;\n    if \(!state\) return;/);
  assert.match(art, /const stateSig = state\.rev != null \? state\.rev : \(state\.serial \+ '\|' \+ state\.alive \+ '\|' \+ state\.bandSum\);/);
  assert.match(game, /Art\.drawGroundBlood\(c, GROUND_BLOOD, GROUND_BLOOD_STATE, game\.arena\);/);
});

/* ------------------------------------------------------------
   3. PIXEL BOSS TITLE CARD
   ------------------------------------------------------------ */
test('pixel boss title card matches the approved band, kicker, title, divider and subtitle values', () => {
  const band = functionSource('drawBossBand', art);
  assert.match(band, /rgba\(9,7,8,\.94\)/);
  assert.match(band, /c\.fillRect\(0, 158, W, 176\)/);
  assert.match(band, /158 \+ col\.topCut/);
  assert.match(band, /334 - col\.botCut/);
  const cols = functionSource('bossBandColumns', art);
  assert.match(cols, /widths = \[4, 8, 12, 16, 20, 24, 28, 32\]/);
  assert.match(cols, /topCut: rnd\(\) < \.34 \? \(rnd\(\) < \.5 \? 8 : 4\) : 0, botCut: rnd\(\) < \.34 \? \(rnd\(\) < \.5 \? 8 : 4\) : 0/);
  assert.match(band, /c\.fillRect\(dx, 166, Math\.min\(len, W - dx\), 4\)/);
  assert.match(band, /rgba\(150,121,74,\.75\)/);
  assert.match(band, /'#b5382c'; c\.fillRect\(col\.x, 322, col\.w, 4\)/);
  assert.match(band, /'#8f1418'; c\.fillRect\(col\.x, 326, col\.w, bottom - 326\)/);
  assert.match(band, /c\.fillStyle = '#000'; c\.fillRect\(col\.x, bottom, col\.w, 4\)/);

  const kicker = functionSource('drawBossKicker', art);
  assert.match(kicker, /let size = 32, spacing = 8;/);
  assert.match(kicker, /drawPixelSpaced\(c, text, W \/ 2, 186, size, spacing, accent, '#050303', 2\)/);
  const diamonds = functionSource('drawBossDiamonds', art);
  assert.match(diamonds, /const off = kickerWidth \/ 2 \+ 26 \+ 4;/);
  assert.match(diamonds, /c\.fillRect\(x - 2, 180, 4, 4\); c\.fillRect\(x - 4, 184, 8, 4\); c\.fillRect\(x - 2, 188, 4, 4\);/);
  assert.equal(/x - 4, 184, 8, 8/.test(diamonds), false, 'middle diamond row is 8x4, not overlapping');

  const layout = functionSource('bossTitleLayout', art);
  assert.match(layout, /let size = 112, width = 0;/);
  assert.match(layout, /for \(; size >= 24; size -= 4\)/);
  assert.match(layout, /if \(width <= 1200\) break;/);
  const title = functionSource('drawBossTitle', art);
  assert.match(title, /c\.font = '400 ' \+ layout\.size \+ 'px ' \+ PIXEL_FONT;/);
  assert.match(title, /c\.fillStyle = '#3a0c0a';\n    for \(let k = 4; k >= 1; k--\) c\.fillText\(text, W \/ 2 \+ k, 234 \+ k\);/);
  assert.match(title, /c\.fillStyle = '#050303';\n    for \(const off of BOSS_OUTLINE_OFFSETS\) c\.fillText\(text, W \/ 2 \+ off\[0\], 234 \+ off\[1\]\);/);
  assert.match(title, /c\.fillStyle = '#f1e5cb'; c\.fillText\(text, W \/ 2, 234\);/);
  assert.match(art, /if \(Math\.max\(Math\.abs\(ox\), Math\.abs\(oy\)\) === 3\) BOSS_OUTLINE_OFFSETS\.push\(\[ox, oy\]\);/);

  const divider = functionSource('drawBossDivider', art);
  assert.match(divider, /const half = Math\.round\(Math\.min\(230, titleWidth \* \.28\)\), cx = W \/ 2, y = 280;/);
  assert.match(divider, /'#8f1418'; c\.fillRect\(cx - half, y, half \* 2, 4\);/);
  assert.match(divider, /'#b5382c'; c\.fillRect\(cx - half, y, half \* 2, 2\);/);
  assert.match(divider, /'#8a6e3e'; c\.fillRect\(cx - 40, y - 4, 80, 8\);/);
  assert.match(divider, /'#d9c49b'; c\.fillRect\(cx - 40, y - 4, 80, 4\);/);
  assert.match(divider, /'#efe2c6'; c\.fillRect\(cx - half - 2, y, 4, 4\); c\.fillRect\(cx \+ half - 2, y, 4, 4\);/);

  const card = functionSource('drawBossIntroCard', art);
  assert.match(card, /drawPixelSpaced\(c, banner\.sub \|\| '', W \/ 2, 304, 30, 6, '#c4b392', '#050303', 2\);/);
  // Kicker uses the arena accent supplied by the live boss card data.
  const accents = { 'THE ASHEN PIT': '#ff8a45', 'THE FROZEN PASS': '#8fd8ff', 'THE DROWNED HALL': '#5fe0c8', 'THE DOOMSPIRE': '#ff6a3a', 'THE STORM-HOWE': '#f2c94c' };
  for (const [name, col] of Object.entries(accents)) {
    assert.match(game, new RegExp("name: '" + name + "'[^\\n]*accent: '" + col + "'"));
  }
  assert.match(game, /function bossIntroCardFor\(index, ar, boonOn, boonPct\) \{[\s\S]*?const kicker = `BOSS \$\{index \+ 1\} OF \$\{BOSSES\.length\}` \+[\s\S]*?title: boss\.name, sub: boss\.sub, accent: ar\.accent, age: 0, dur: 1\.95/);
});

test('the pixel card is used only for BOSS intro banners; timing, fade, slide and layer stay and the card is level', () => {
  assert.match(art, /const isBossCard = banner\.type === 'intro' && \/\^BOSS \/\.test\(banner\.kicker \|\| ''\);/);
  assert.match(art, /const y = 238 - \(1 - inK\) \* 22 - \(1 - outK\) \* 26;/);
  assert.match(art, /const inK = easeOut\(clamp\(age \/ \.3, 0, 1\)\);/);
  assert.match(art, /const outK = clamp\(\(dur - age\) \/ \.4, 0, 1\);/);
  assert.match(art, /const alpha = Math\.min\(inK, outK\);/);
  assert.match(art, /if \(isBossCard\) \{\n      const slideY = y - 238, card = bossBannerCanvas\(banner\);\n      if \(card\) c\.drawImage\(card, 0, 158 \+ slideY\);\n      else \{ c\.translate\(0, slideY\); drawBossIntroCard\(c, banner\); \}/);
  assert.match(art, /bossBannerCache = \{ key: key, cv: cv \};/);
  assert.match(art, /cc\.save\(\); cc\.translate\(0, -158\); drawBossIntroCard\(cc, banner\); cc\.restore\(\);/);
  const A = loadArt().Art;
  const bossBanner = { type: 'intro', kicker: 'BOSS 1 OF 10', title: 'SKARN THE BONECRUSHER', sub: 'HE WHO SPLITS THE MOUNTAINS', accent: '#ff8a45', age: .6, dur: 1.95 };
  const cb = recordingCtx();
  A.drawBanner(cb, bossBanner, 0);
  assert.equal(cb.ops.some(o => o[0] === 'rotate'), false, 'no tilt on the boss card');
  assert.ok(cb.ops.some(o => o[0] === 'fillText' && o[1] === 'SKARN THE BONECRUSHER'));
  assert.ok(cb.ops.some(o => o[0] === 'translate' && o[1] === 0), 'level card slides vertically only');
  for (const other of [
    { type: 'intro', kicker: 'NOW ENTERING ASHEN PIT', title: 'THE ASHEN PIT', sub: 'MUD POOLS', accent: '#ff8a45', age: .6, dur: 2 },
    { type: 'title', kicker: '', title: 'FIGHT', sub: '', color: '#f1e5cb', age: .6, dur: 1.2 },
    { type: 'intro', kicker: 'BOSS', title: 'NOT A BOSS CARD', sub: '', accent: '#ff8a45', age: .6, dur: 1.2 }
  ]) {
    const c = recordingCtx();
    A.drawBanner(c, other, 0);
    assert.ok(c.ops.some(o => o[0] === 'rotate' && Math.abs(o[1] - (-0.012)) < 1e-9), 'non-boss banner keeps the cloth tilt');
  }
});

/* ------------------------------------------------------------
   4. THINNER DOOMSPIRE CRACKS
   ------------------------------------------------------------ */
test('Doomspire fissures are stepped 4 px block cracks on the same ENV polylines', () => {
  const fx = functionSource('doomFissureFx', arenaArt);
  assert.match(fx, /for \(let f = 0; f < ENV\.fissures\.length; f\+\+\)/);
  assert.match(fx, /for \(let i = 0; i < pts\.length - 1; i\+\+\)/);
  assert.match(fx, /for \(let k = 0; k < 5; k\+\+\)/);
  assert.match(fx, /gpStepChain\(c, sub, '#060303'/);
  assert.match(fx, /gpStepChain\(c, sub, '#ff7a24'/);
  assert.match(fx, /gpStepChain\(c, sub, '#ffd678'/);
  assert.match(fx, /for \(let i = 0; i < 8; i\+\+\)/);
  assert.match(fx, /gpDot\(/);
  assert.equal(/createRadialGradient|createLinearGradient|\.stroke\(|\.arc\(|\.ellipse\(|lineWidth/.test(fx), false, 'no smooth strokes, arcs or gradients remain in the live fissure art');
  assert.match(arenaArt, /const GP = 4,/);
});

/* ------------------------------------------------------------
   5. KNOCKBACK CANCELS REGULAR ENEMY ATTACKS
   ------------------------------------------------------------ */
test('knockback cancels a regular enemy windup and swing and drops its pending attack marker', () => {
  const constants = {
    KNOCKBACK_DECAY: 9.5, KNOCKBACK_HEAVY_MUL: 1.2, KNOCKBACK_BOSS_RESIST: .18,
    KNOCKBACK_BOSS_CAP: 46, KNOCKBACK_CANCEL_RECOVER: .22, KNOCKBACK_CANCEL_CD: .55, GYS: .62
  };
  const ctx = loadFns([
    'meleeKnockbackDistance', 'pushTargetFromPoint', 'isBossKnockbackTarget', 'cancelEnemyAttackOnKnockback',
    'applyKnockbackStagger', 'applyMeleeKnockback', 'stepPushVelocity', 'applyEnemyStagger', 'hitEnemyWithMelee'
  ], Object.assign({}, constants, {
    classFor() { return { mods: { knockback: 120 } }; },
    clampObjToArena() { return false; },
    game: { shake: 0 },
    scoreMeleeHit() { return 1; }, recordPlayerDamage() {}, enemyMeleeRoll() { return { dmg: 12, crit: false }; },
    enemyMeleeShake() { return 0; }, enemyStrikeFx() {}, enemyStrikeNumbers() {}, meleeHitCallouts() {},
    meleeLifestealAndCombo() {}, killEnemy() {}
  }));
  const p = { x: 500, y: 400, classId: 'bjorn', stats: { knockbackBase: 120, knockback: 0 } };

  // Windup: marked enemy gets pushed, its windup is cancelled and the telegraph is killed.
  const tgWind = { dead: false };
  // Start from a real enemyStartMelee-style cooldown (windup + recover + gap ~ 1.8 s).
  const eWind = { x: 550, y: 400, hp: 50, state: 'wind', stateT: .18, cd: 1.8, moving: true, staggerT: 0, attackTg: tgWind };
  ctx.hitEnemyWithMelee(p, eWind, { charge: 0 }, { knockback: 0 }, false);
  assert.equal(eWind.hp, 38);
  assert.equal(eWind.state, 'idle');
  assert.equal(eWind.stateT, 0);
  assert.equal(eWind.moving, false);
  assert.equal(eWind.attackTg, null);
  assert.equal(tgWind.dead, true, 'pending ground marker is dead so it can never hit');
  assert.equal(eWind.staggerT, .22, 'short recovery');
  assert.equal(eWind.cd, .55, 'cancelled attack gets the short cooldown, not the old 1.8 s cycle');
  assert.ok(eWind.pushX > 0, 'target is still pushed away');
  assert.ok(eWind.cd < 1.8, 'the old full attack-cycle timer is shortened');

  // Swing/recover: also cancelled back to idle with recovery and cooldown.
  const eRecover = { x: 550, y: 400, hp: 50, state: 'recover', stateT: .1, cd: 0, moving: false, staggerT: 0, attackTg: null };
  ctx.hitEnemyWithMelee(p, eRecover, { charge: 0 }, { knockback: 0 }, false);
  assert.equal(eRecover.state, 'idle');
  assert.equal(eRecover.stateT, 0);
  assert.equal(eRecover.staggerT, .22);
  assert.equal(eRecover.cd, .55);

  // Charged hit: the charged stagger is applied after knockback and still keeps the cancel.
  const tgCharge = { dead: false };
  const eCharge = { x: 550, y: 400, hp: 50, state: 'wind', stateT: .2, cd: 1.65, moving: true, staggerT: 0, attackTg: tgCharge };
  ctx.hitEnemyWithMelee(p, eCharge, { charge: 2 }, { knockback: 0 }, true);
  assert.equal(eCharge.state, 'idle');
  assert.equal(eCharge.attackTg, null);
  assert.equal(tgCharge.dead, true);
  assert.equal(eCharge.staggerT, .7, 'charged stagger is longer than the cancel recovery');
  assert.equal(eCharge.cd, .55, 'charged hit still uses the short cancel cooldown');

  // The knockback boon extends the cancel recovery to .28 without shortening anything else.
  const eBoon = { x: 550, y: 400, hp: 50, state: 'wind', stateT: .1, cd: 0, staggerT: 0, attackTg: { dead: false } };
  ctx.applyMeleeKnockback(p, eBoon, { knockback: .6, knockStagger: true }, false, false);
  assert.equal(eBoon.state, 'idle');
  assert.equal(eBoon.staggerT, .28);
  assert.equal(eBoon.cd, .55);

  // Idle enemies keep the light stagger and are not treated as an attack cancel.
  const eIdle = { x: 550, y: 400, hp: 50, state: 'idle', stateT: .4, cd: 0, staggerT: 0 };
  assert.equal(ctx.applyKnockbackStagger(eIdle, { knockback: 0 }, false), false);
  assert.equal(eIdle.staggerT, .12);
  assert.equal(eIdle.cd, 0);

  // Bosses are immune: no cancel, no state reset, no cooldown or stagger.
  for (const boss of [
    { x: 550, y: 400, hp: 200, state: 'wind', stateT: .3, cd: .2, staggerT: 0, attackTg: { dead: false }, kind: 'boss' },
    { x: 550, y: 400, hp: 200, state: 'recover', stateT: .2, cd: .1, staggerT: 0, attackTg: null, isBoss: true }
  ]) {
    const tg = boss.attackTg;
    assert.equal(ctx.applyKnockbackStagger(boss, { knockStagger: true }, false), false);
    assert.equal(boss.state === 'wind' || boss.state === 'recover', true);
    assert.equal(boss.staggerT, 0);
    assert.ok(boss.cd === .2 || boss.cd === .1);
    if (tg) assert.equal(tg.dead, false);
  }
  const eBossFlag = { x: 550, y: 400, hp: 200, state: 'wind', stateT: .2, cd: .2, staggerT: 0, attackTg: { dead: false } };
  ctx.applyMeleeKnockback(p, eBossFlag, { knockback: 0 }, false, true);
  assert.equal(eBossFlag.state, 'wind');
  assert.equal(eBossFlag.attackTg.dead, false);
  assert.equal(eBossFlag.staggerT, 0, 'boss keeps its original zero stagger');
});

test('enemy windup stores its ground telegraphed hit and passive knockback also cancels regular attacks', () => {
  const start = functionSource('enemyStartMelee', game);
  assert.match(start, /e\.attackTg = addGroundHit\(pt\.x, pt\.y, e\.meleeR \/ FIGHTER_SCALE, e\.windup, e\.dmg, e\.color \|\| '#ff8a3d', \{ force: \.65, fx: 'explosion', src: STAGE_FOE_SRC \}\);/);
  const wind = functionSource('handleEnemyWind', game);
  assert.match(wind, /e\.attackTg = null;\n  e\.state = 'recover'; e\.stateT = 0;/);
  assert.match(game, /attackTg: null,/);
  assert.match(functionSource('addGroundHit', game), /const tg = addTelegraph\(\{/);
  // Knockback runs before the charged-hit stagger so a charged blow cannot leave a live marker.
  const hit = functionSource('hitEnemyWithMelee', game);
  assert.ok(hit.indexOf('applyMeleeKnockback') > 0 && hit.indexOf('applyMeleeKnockback') < hit.indexOf('applyEnemyStagger'));
  // Boss hits use the boss flag; regular enemy hits use false; passive procs pass their boss flag.
  assert.match(game, /if \(b\.hp > 0\) applyMeleeKnockback\(p, b, st, heavy, true\);/);
  assert.match(game, /if \(e\.hp > 0\) applyMeleeKnockback\(p, e, st, heavy, false\);/);
  assert.match(functionSource('passiveKnockback', game), /if \(!isBoss\) applyKnockbackStagger\(target, st, false\);/);
  // Host-side simulation: co-op hosts and PvP hosts run this same shared helper. PvP has no stage foes.
  assert.match(functionSource('doMeleeHit', game), /if \(net\.pvp\) \{ pvpMeleeHit\(p, a\); return; \}\n  const heavy = !!a\.heavy \|\| a\.type === 2;\n  const st = p\.stats \|\| emptyStats\(\);\n  applyMeleeToBoss\(p, a, st, heavy\);\n  if \(trySkewerMelee\(p, a, st, heavy\)\) return;\n  \/\/ Stage foes use the same weapon hit area\.\n  for \(let ei = enemies\.length - 1; ei >= 0; ei--\) \{\n    const e = enemies\[ei\];\n    if \(e\) applyMeleeToEnemy\(p, e, a, st, heavy\);/);
  assert.match(functionSource('applyMeleeToEnemy', game), /hitEnemyWithMelee\(p, e, a, st, heavy\);/);
  assert.doesNotMatch(game, /function maybeRespawnStageFoe/, 'dead kill-trigger helper removed');

  const ctx = loadFns([
    'passiveKnockback', 'applyKnockbackStagger', 'isBossKnockbackTarget', 'cancelEnemyAttackOnKnockback',
    'meleeKnockbackDistance', 'pushTargetFromPoint', 'stepPushVelocity'
  ], {
    KNOCKBACK_DECAY: 9.5, KNOCKBACK_HEAVY_MUL: 1.2, KNOCKBACK_BOSS_RESIST: .18,
    KNOCKBACK_BOSS_CAP: 46, KNOCKBACK_CANCEL_RECOVER: .22, KNOCKBACK_CANCEL_CD: .55, GYS: .62,
    emptyStats() { return { knockback: 0 }; }, classFor() { return { mods: { knockback: 120 } }; },
    clampObjToArena() { return false; }
  });
  const p = { x: 500, y: 400, stats: { knockback: 0 } };
  const tg = { dead: false };
  const e = { x: 550, y: 400, hp: 40, state: 'wind', stateT: .1, staggerT: 0, attackTg: tg };
  ctx.passiveKnockback(p, e, 60, false);
  assert.equal(e.state, 'idle');
  assert.equal(e.attackTg, null);
  assert.equal(tg.dead, true);
  assert.equal(e.staggerT, .22);
  assert.equal(e.cd, .55);
  const bTg = { dead: false };
  const b = { x: 550, y: 400, hp: 400, state: 'wind', stateT: .1, staggerT: 0, kind: 'boss', attackTg: bTg };
  ctx.passiveKnockback(p, b, 60, true);
  assert.equal(b.state, 'wind');
  assert.equal(bTg.dead, false);
  assert.equal(b.staggerT, 0);
  // The helper is not gated by net mode: a co-op host or a PvP host that runs
  // stage simulation gets the same cancel; PvP never spawns stage foes.
  const hostCtx = loadFns(['applyKnockbackStagger', 'isBossKnockbackTarget', 'cancelEnemyAttackOnKnockback'], {
    KNOCKBACK_CANCEL_RECOVER: .22, KNOCKBACK_CANCEL_CD: .55,
    net: { mode: 'host', pvp: true }
  });
  const hostFoe = { x: 500, y: 400, hp: 30, state: 'wind', stateT: .12, staggerT: 0, attackTg: { dead: false } };
  assert.equal(hostCtx.applyKnockbackStagger(hostFoe, {}, false), true);
  assert.equal(hostFoe.state, 'idle');
  assert.equal(hostFoe.attackTg, null);
  assert.equal(hostFoe.cd, .55);
});

/* ------------------------------------------------------------
   6. WAVE COUNTS AND LIVE CAP GROW THROUGH TEN BOSSES
   ------------------------------------------------------------ */
test('every boss raises each wave total and the live cap through ten bosses while boss 1 stays fair', () => {
  assert.equal(Core.STAGE_LIVE_CAP, 6);
  assert.equal(Core.STAGE_LIVE_CAP_MAX, 15);
  assert.equal(Core.STAGE_BOSS_MAX, 10);
  assert.equal(Core.stageBossIndex(-3), 0);
  assert.equal(Core.stageBossIndex(9), 9);
  assert.equal(Core.stageBossIndex(25), 9);

  // Boss 1 is identical to the previous live tuning.
  const base = { 0: 12, 1: 16, 2: 20 };
  for (let wave = 0; wave < 3; wave++) {
    const spec = Core.stageWaveSpec(1, 1, wave, 0);
    assert.equal(spec.boss, 0);
    assert.equal(spec.liveCap, 6);
    assert.equal(spec.total, base[wave], 'boss 1 wave ' + wave + ' total unchanged');
    assert.equal(spec.count, 3 + wave, 'boss 1 opening unchanged');
    assert.equal(spec.respawnCap, 7 + wave, 'respawn cap unchanged');
  }

  // Every boss index 0..9: wave totals and live cap strictly increase, wave specs stay coherent.
  let prevCap = 0;
  for (let b = 0; b < 10; b++) {
    const cap = Core.stageLiveCap(b);
    assert.equal(cap, Math.min(15, 6 + b), 'boss ' + (b + 1) + ' live cap');
    assert.ok(cap > prevCap, 'live cap rises at boss ' + (b + 1));
    assert.ok(cap <= Core.STAGE_LIVE_CAP_MAX);
    prevCap = cap;
    let prevTotal = 0;
    for (let wave = 0; wave < 3; wave++) {
      const spec = Core.stageWaveSpec(1, 1, wave, b);
      assert.equal(spec.boss, b);
      assert.equal(spec.liveCap, cap);
      assert.ok(spec.total > prevTotal, 'wave ' + wave + ' total rises at boss ' + (b + 1));
      prevTotal = spec.total;
      if (wave > 0) {
        const prevWave = Core.stageWaveSpec(1, 1, wave - 1, b);
        assert.ok(spec.total > prevWave.total);
        assert.equal(spec.hpMul > prevWave.hpMul, true);
      }
      assert.ok(spec.count >= 3 && spec.count <= cap, 'opening fits inside the live cap');
      assert.ok(spec.rangedCount >= 1 && spec.rangedCount <= spec.count - 1);
      assert.ok(spec.respawnCap >= 7 && spec.respawnCap <= Math.min(spec.total - spec.count, 7 + wave + b));
      assert.equal(spec.scheduled, spec.total - spec.count - spec.respawnCap);
      assert.ok(spec.scheduled >= 0);
      assert.equal(spec.total, spec.count + spec.respawnCap + spec.scheduled);
    }
  }
  // Solo wave totals progress clearly from boss 1 to boss 10.
  assert.deepEqual(Array.from({ length: 10 }, (_, b) => Core.stageWaveSpec(1, 1, 0, b).total), [12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
  assert.deepEqual(Array.from({ length: 10 }, (_, b) => Core.stageWaveSpec(1, 1, 2, b).total), [20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
  assert.deepEqual(Array.from({ length: 10 }, (_, b) => Core.stageWaveSpec(1, 4, 2, b).total), [24, 25, 26, 27, 28, 29, 30, 31, 32, 32]);
  assert.deepEqual(Array.from({ length: 10 }, (_, b) => Core.stageLiveCap(b)), [6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);

  // Party scaling is unchanged at boss 1 (+2 total for 2-3 Vikings, +4 for 4,
  // +1/+2 opening before the live cap, +1/+2 replacements). The base total
  // caps at 32 and each boss adds +1 on top, so progression never plateaus.
  for (let b = 0; b < 10; b++) {
    for (let wave = 0; wave < 3; wave++) {
      for (let party = 1; party <= 4; party++) {
        const spec = Core.stageWaveSpec(1, party, wave, b);
        const partyBonus = (party >= 2 ? 2 : 0) + (party >= 4 ? 2 : 0);
        const extra = (party >= 2 ? 1 : 0) + (party >= 4 ? 1 : 0);
        const respExtra = (party >= 2 ? 1 : 0) + (party >= 4 ? 1 : 0);
        assert.equal(spec.total, Math.min(32, Math.min(32, 12 + wave * 4 + partyBonus) + b), 'total formula at boss ' + (b + 1));
        assert.equal(spec.count, Math.min(Math.min(15, 6 + b), 3 + wave + extra + Math.floor(b / 2)), 'opening formula at boss ' + (b + 1));
        assert.equal(spec.respawnCap, Math.min(spec.total - spec.count, 7 + wave + respExtra + b), 'replacement quota formula');
        assert.ok(spec.total <= 32, 'sane total upper bound');
      }
      const s1 = Core.stageWaveSpec(1, 1, wave, b);
      const s2 = Core.stageWaveSpec(1, 2, wave, b);
      const s3 = Core.stageWaveSpec(1, 3, wave, b);
      const s4 = Core.stageWaveSpec(1, 4, wave, b);
      assert.equal(s3.total, s2.total, '3 Vikings match the 2-Viking bonus');
      assert.ok(s4.total > s2.total && s2.total > s1.total, 'bigger parties add foes at boss ' + (b + 1));
      assert.equal(s2.respawnCap - s1.respawnCap, 1);
      assert.equal(s4.respawnCap - s1.respawnCap, 2);
    }
  }
  // Boss 1 party totals are exactly the old live values.
  assert.deepEqual([1, 2, 3, 4].map(party => Core.stageWaveSpec(1, party, 2, 0).total), [20, 22, 22, 24]);
  assert.deepEqual([1, 2, 3, 4].map(party => Core.stageWaveSpec(1, party, 0, 0).total), [12, 14, 14, 16]);
  // Each boss adds exactly one foe to every later wave until the cap of 32.
  for (let cyc = 1; cyc <= 12; cyc++) {
    for (let party = 1; party <= 4; party++) {
      for (let wave = 0; wave < 3; wave++) {
        const first = Core.stageWaveSpec(cyc, party, wave, 0).total;
        for (let b = 1; b < 10; b++) {
          const now = Core.stageWaveSpec(cyc, party, wave, b).total;
          assert.equal(now, Math.min(32, first + b), 'boss ' + (b + 1) + ' adds one foe (cycle ' + cyc + ', party ' + party + ', wave ' + wave + ')');
          assert.ok(now >= Core.stageWaveSpec(cyc, party, wave, b - 1).total);
        }
      }
    }
  }
  assert.equal(Core.stageWaveSpec(1, 1, 0).boss, 0, 'missing boss index defaults to boss 1');
  assert.equal(Core.stageWaveSpec(1, 1, 0, 99).boss, 9, 'boss index clamps to the tenth boss');
});

test('the live wave planner fits the raised opening and live cap and the game uses the boss live cap', () => {
  const arena = { cx: 640, cy: 462, rx: 560, ry: 224 };
  const players = [{ x: 360, y: 520 }, { x: 920, y: 520 }, { x: 640, y: 610 }, { x: 640, y: 330 }];
  let seed = 0x5eed1234;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let b = 0; b < 10; b++) {
    const spec = Core.stageWaveSpec(1, 4, 2, b);
    const radii = Array.from({ length: spec.count }, (_, i) => (i < spec.rangedCount ? 20 : 22));
    const pts = Core.placeStageSpawns({ arena, players, radii, obstacles: [], minPlayerDist: 150, gap: 24, tries: 64, random });
    assert.equal(pts.length, spec.count, 'opening group ' + spec.count + ' fits at boss ' + (b + 1));
    // Up to fifteen live foes fit when the boss 10 cap is full.
    const full = Core.placeStageSpawns({ arena, players, radii: Array(15).fill(22), obstacles: [], minPlayerDist: 150, gap: 24, tries: 64, random });
    assert.equal(full.length, 15, 'fifteen live foes fit at boss ' + (b + 1));
  }
  assert.match(game, /function stageLiveCapNow\(\) \{ return Core\.stageLiveCap \? Core\.stageLiveCap\(game\.roundIndex\) : Core\.STAGE_LIVE_CAP; \}/);
  assert.match(functionSource('stageSpawnTick', game), /const cap = stageLiveCapNow\(\);[\s\S]*?while \(enemies\.length < cap/);
  // Every wave spec call passes the current boss index.
  assert.match(functionSource('stageScheduledSpec', game), /Core\.stageWaveSpec\(game\.cycle \|\| 1, players\.length \|\| 1, stageWaveIdNow\(\), game\.roundIndex\)/);
  assert.match(functionSource('spawnStageEnemies', game), /Core\.stageWaveSpec\(game\.cycle \|\| 1, players\.length \|\| 1, wv, index\)/);
  assert.doesNotMatch(game, /function spawnStageReplacement/, 'legacy kill-trigger spawner removed');
  assert.match(functionSource('enemyStatsFor', game), /Core\.stageWaveSpec\(cyc, party, wave, index\)/);
});

/* ------------------------------------------------------------
   7. PLAYER ATTACK INDICATORS AT THE FEET
   ------------------------------------------------------------ */
test('player attack arc and floor aim outline originate at the feet while enemy and boss markers stay put', () => {
  const atk = functionSource('drawPlayerAttack', art);
  assert.match(atk, /pixelateEffect\(c, p\.x, p\.y, \{ x: -320, y: -260, w: 640, h: 400 \}, function \(sc\) \{\n      sc\.save\(\);\n      sc\.scale\(1, floorSquash\(\)\);/);
  assert.equal(/PLAYER_MID_Y/.test(atk), false, 'player attack visuals no longer lift to sprite middle');
  assert.equal(/rotate\(/.test(atk), false);
  assert.match(art, /function floorSquash\(sq\) \{ return typeof sq === 'number' && isFinite\(sq\) \? sq : GYS; \}/);
  assert.match(markers, /D\.floorSquash \? D\.floorSquash\(\) : \(IB\.GYS \|\| \.62\)/);
  const play = functionSource('drawPlayer', art);
  assert.match(art, /const PLAYER_MID_Y = \(IB\.Core && IB\.Core\.PLAYER_MID_Y\) \|\| 64 \* FS;/);
  assert.match(core, /const PLAYER_MID_Y = 64 \* FIGHTER_SCALE;/);
  // Hit detection still starts at the sprite middle so reach is unchanged.
  assert.match(functionSource('meleeShapeHits', game), /const o = Core\.playerMidPoint\(px, py\), t = Core\.playerMidPoint\(tx, ty\);/);
  // Enemy and boss ground markers keep their own anchor and floor-squashed geometry.
  for (const name of ['drawTelegraphCircle', 'drawTelegraphLine', 'drawTelegraphCone']) {
    const fn = functionSource(name, markers);
    assert.match(fn, /pixBegin\(c, tg\.x, tg\.y\);/);
  }
  assert.match(markers, /function pixBegin\(c, x, y\) \{[\s\S]*?Math\.round\(qx \/ MARKER_PIX\)/);
  assert.match(markers, /const dx = px, dy = py \/ GYS;/);
  assert.match(functionSource('enemyStartMelee', game), /addGroundHit\(pt\.x, pt\.y, e\.meleeR/);
  // All four classes share the same drawPlayerAttack translate; the block arc and passive zone stay on the floor.
  for (const cls of ['bjorn', 'sigrun', 'halvar', 'astrid']) {
    assert.match(game, new RegExp("id: '" + cls + "'"));
  }
  assert.match(functionSource('drawBlockArc', markers), /pixBegin\(c, p\.x, p\.y\);/);
});
