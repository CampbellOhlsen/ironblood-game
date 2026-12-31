'use strict';

// Round 18 HANDOFF checks: approved arena art (A1), pixel blood (A2), muted
// sheets (A3), arena tint (A4), soft markers (A5), gold boss row (A6), enemy
// retheme wiring (B1), 1.0 s picker lock (B2), melee knockback (B3) and one
// boon per stat with save merges (B4).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));
const game = read('js/game.js');
const core = read('js/core.js');
const art = read('js/art.js');
const markers = read('js/markers.js');
const css = read('style.css');
const Core = require('../js/core.js');

function pngSize(rel) {
  const b = fs.readFileSync(path.join(root, rel));
  assert.equal(b.slice(1, 4).toString('ascii'), 'PNG', rel + ' is a PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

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
  const ctx = Object.assign({ console, Math }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

function fakeEl() {
  const classes = new Set();
  return {
    classList: {
      contains(c) { return classes.has(c); },
      toggle(c, on) { if (on) classes.add(c); else classes.delete(c); }
    }
  };
}

function loadArt() {
  function makeCanvas() {
    const grad = { addColorStop() {} };
    const t = {};
    return {
      width: 0, height: 0,
      getContext() {
        return new Proxy(t, {
          get(targetObj, p) {
            if (p in targetObj) return targetObj[p];
            return function () {
              if (p === 'createLinearGradient' || p === 'createRadialGradient') return grad;
              if (p === 'getImageData') return { data: new Uint8ClampedArray(4) };
              if (p === 'measureText') return { width: 10 };
              return undefined;
            };
          },
          set(targetObj, p, v) { targetObj[p] = v; return true; }
        });
      }
    };
  }
  const sandbox = {
    window: { matchMedia() { return { matches: false }; } },
    document: { createElement: makeCanvas },
    console, Math, isFinite, Number, String, Array, Object, Set, Map, WeakMap,
    Uint8ClampedArray, setTimeout, clearTimeout
  };
  vm.createContext(sandbox);
  vm.runInNewContext(art, sandbox);
  vm.runInNewContext(markers, sandbox);
  const IB = sandbox.window.IB;
  IB.BossFx = {
    ready() { return false; }, draw() {}, drawTelegraphUnder() {}, drawTelegraphOver() {},
    drawProjectile() { return false; }, drawProjectileShadow() {}, prewarm() {}
  };
  return IB;
}

test('A1: five 1280x720 arena plates exist, preload and fall back to live art', () => {
  const names = ['ashen', 'frozen', 'drowned', 'doom', 'storm'];
  names.forEach((name, i) => {
    const rel = `assets/arena/arena-${i}-${name}.png`;
    assert.ok(exists(rel), rel + ' exists');
    assert.deepEqual(pngSize(rel), { w: 1280, h: 720 }, rel + ' is 1280x720');
  });
  const arena = read('js/arenaart.js');
  assert.match(arena, /const ARENA_FILES = \['ashen', 'frozen', 'drowned', 'doom', 'storm'\];/);
  assert.match(arena, /function arenaImgSrc\(id\) \{ return 'assets\/arena\/arena-' \+ id \+ '-' \+ ARENA_FILES\[id\] \+ '\.png'; \}/);
  assert.match(arena, /function arenaImageReady\(id\) \{ return !!\(arenaImgs\[id\] && arenaImgs\[id\]\.complete !== false\); \}/);
  assert.match(arena, /if \(arenaImageReady\(id\)\) \{\n      c\.drawImage\(arenaImgs\[id\], 0, 0\);\n      return true;\n    \}/);
  assert.match(arena, /c\.drawImage\(canvases\[id\], 0, 0\);\n    drawLiveOverlay\(c, id, t\);/);
});

test('A2: pixel blood uses 3 px cells, 0.40 floor squash, approved palettes and an 80-splat pool', () => {
  const IB = loadArt();
  const A = IB.Art;
  assert.equal(A.BLOOD_CELL, 3);
  assert.equal(A.BLOOD_GY, 0.40);
  assert.equal(A.BLOOD_SPLAT_PAL.foe.edge, '#2b0b0a');
  assert.equal(A.BLOOD_SPLAT_PAL.foe.dark, '#461210');
  assert.equal(A.BLOOD_SPLAT_PAL.foe.fill, '#5c1714');
  assert.equal(A.BLOOD_SPLAT_PAL.foe.mid, '#6f1d18');
  assert.equal(A.BLOOD_SPLAT_PAL.foe.hi, '#83261f');
  assert.equal(A.BLOOD_SPLAT_PAL.boss.dark, '#34100e');
  assert.equal(A.BLOOD_SPLAT_PAL.boss.fill, '#461512');
  assert.equal(A.BLOOD_SPLAT_PAL.boss.mid, '#551a16');
  assert.match(game, /const GROUND_BLOOD_MAX = 80;/);
  assert.match(game, /s\.maxLife = rand\(12, 20\)/);
  const calls = [];
  const lc = { globalAlpha: 1, fillStyle: '', fillRect(x, y, w, h) { calls.push({ x, y, w, h, style: this.fillStyle }); } };
  const pal = A.BLOOD_SPLAT_PAL.foe;
  A.stampBloodSplat(lc, 640, 420, 34, 0, 7, pal, 1);
  assert.ok(calls.length > 40, 'splat stamps many pixels');
  const allowed = new Set(Object.values(pal));
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const c of calls) {
    assert.equal(c.w, 1); assert.equal(c.h, 1);
    assert.ok(c.x >= 0 && c.y >= 0, 'buffer cell inside bounds');
    assert.ok(allowed.has(c.style), 'palette colour ' + c.style);
    minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
  }
  assert.ok(calls.some(c => c.x === Math.floor(640 / 3) || c.x === Math.floor(640 / 3) + 1), 'snapped near hit x');
  assert.match(art, /const cu = dx \* ca \+ dy \* sa, cv = \(-dx \* sa \+ dy \* ca\) \/ BLOOD_GY;/);
  const band = loadFns(['groundBloodBand']).groundBloodBand;
  assert.equal(band(100, 100), 0);
  assert.equal(band(70, 100), 1);
  assert.equal(band(55, 100), 2);
  assert.equal(band(40, 100), 3);
  assert.equal(band(20, 100), 4);
  assert.equal(band(5, 100), 5);
  assert.match(art, /function drawGroundBlood\(c, pool, state, arena\)/);
  assert.match(art, /getContext\('2d'\);[\s\S]*?groundBloodRedraw/);
});

test('A3: all 45 muted sheets pass the manifest check and keep pure white pixels', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'tools/mute_sprites.js'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stdout, /muted sprite check OK: 45 sheets/);
  const man = JSON.parse(read('assets/sprites/muted-manifest.json'));
  assert.equal(Object.keys(man.files).length, 45);
  assert.match(read('tools/mute_sprites.js'), /if \(p\[i\] === 255 && p\[i \+ 1\] === 255 && p\[i \+ 2\] === 255\) continue;/);
});

test('A4: arena tint draws 18% soft-light, 6% overlay and a darkened 0.72 radial multiply after the frame', () => {
  const IB = loadArt();
  const A = IB.Art;
  assert.deepEqual(Array.from(A.ARENA_TINT_ACCENTS), ['#ff8a45', '#8fd8ff', '#5fe0c8', '#ff6a3a', '#f2c94c']);
  assert.equal(A.TINT_ALPHA_SOFT, 0.18);
  assert.equal(A.TINT_ALPHA_OVERLAY, 0.06);
  assert.equal(A.TINT_FADE_MS, 400);
  assert.equal(A.TINT_EDGE_STOP, 0.72);
  assert.equal(A.TINT_EDGE_ALPHA, 0.34);
  assert.equal(A.TINT_EDGE_DARKEN, 0.55);
  const ops = [];
  const stops = [];
  const c = {
    globalAlpha: 1, globalCompositeOperation: '', fillStyle: '',
    save() {}, restore() {},
    createRadialGradient() { return { addColorStop(k, col) { stops.push([k, col]); } }; },
    fillRect() { ops.push([this.globalCompositeOperation, this.fillStyle]); }
  };
  A.drawArenaTint(c, '#ff8a45');
  assert.equal(ops[0][0], 'soft-light');
  assert.equal(ops[0][1], 'rgba(255,138,69,0.18)');
  assert.equal(ops[1][0], 'overlay');
  assert.equal(ops[1][1], 'rgba(255,138,69,0.06)');
  assert.equal(ops[2][0], 'multiply');
  assert.equal(stops.length, 3);
  assert.equal(stops[0][0], 0);
  assert.equal(stops[1][0], 0.72);
  assert.equal(stops[2][0], 1);
  assert.equal(stops[2][1], 'rgba(115,62,31,0.34)');
  assert.match(game, /Art\.drawGroundBlood\(c, GROUND_BLOOD, GROUND_BLOOD_STATE, game\.arena\);/);
  assert.match(game, /drawWeatherOverlay\(ctx\);\n  drawArenaTint\(ctx\);\n  drawArenaEntranceOverlay\(ctx, entranceOn\);\n\}/);
});

test('A5: soft markers keep alpha 0.62, width 0.55, rim alpha 0.42 and pixel floors use them', () => {
  const IB = loadArt();
  const A = IB.Art;
  assert.equal(A.MARKER_ALPHA_SCALE, 0.62);
  assert.equal(A.MARKER_WIDTH_SCALE, 0.55);
  assert.equal(A.MARKER_MIN_WIDTH, 1.4);
  assert.equal(A.MARKER_RIM_ALPHA, 0.42);
  // The old vector soft-marker proxy is gone; pixel markers bake the same constants.
  assert.equal(/softMarkerCtx|softMarkerColor|softMarkerGet|softMarkerSet|softMarkerGradFn/.test(art), false);
  assert.match(markers, /const PIX_SOFT = MARKER_ALPHA_SCALE;/);
  assert.match(markers, /function drawMarkerRim\(c, tg\) \{[\s\S]*?drawPixelLayers\(c, layers, p, MARKER_RIM_ALPHA\);/);
  assert.match(art, /function drawPlayerBlockArc\(c, p, t\) \{[\s\S]*?IB\.Markers\.drawBlockArc\(c, p, aim, blockArcGeometry\(p\), blockRingPalette\(p\)\);/);
  assert.match(markers, /function drawBlockArc\(c, p, aim, geo, pal\) \{[\s\S]*?pixBegin\(c, p\.x, p\.y\);[\s\S]*?MARKER_WIDTH_SCALE[\s\S]*?MARKER_ALPHA_SCALE/);
  assert.match(markers, /function drawAttackOutline\(c, a, o, p\) \{[\s\S]*?pixBegin\(c, p\.x, p\.y\);[\s\S]*?pixSectorFill\(c, len, half, angle, mkGlow, fillA\);/);
  assert.match(markers, /drawPixelLayers\(c, layers, p, MARKER_RIM_ALPHA\);/);
  // Hit geometry lives in core.js and keeps its original shape math.
  assert.equal(Core.inCircle(10, 0, 0, 0, 20), true);
  assert.equal(Core.inCone(10, 0, 0, 0, 0, 0.5, 30), true);
  assert.equal(Core.inLine(5, 0, 0, 0, { x: 1, y: 0 }, 10, 4), true);
});

test('A6: gold boss boon row keeps key 2, 4 px metal frame, halo, shimmer and reduced motion', () => {
  assert.match(css, /#upgrade \.upgrade-card\.boon-upgrade \{[\s\S]*?border: 4px solid transparent;[\s\S]*?linear-gradient\(135deg, #a17a3a 0%, #d8ab5c 12%, #fff0bf 28%/);
  assert.match(css, /@keyframes boonGoldP \{[\s\S]*?0% \{ --p: 0; \}[\s\S]*?15\.27% \{ --p: 1; \}[\s\S]*?100% \{ --p: 1; \}/);
  assert.match(css, /animation: boonGoldP 2\.75s linear infinite;/);
  assert.match(css, /#upgrade \.upgrade-card\.boon-upgrade::before \{[\s\S]*?filter: blur\(12px\);[\s\S]*?background-size: 360% 100%;[\s\S]*?background-position: calc\(var\(--p\) \* 300% - 80%\) 0;/);
  assert.match(css, /#upgrade \.upgrade-card\.boon-upgrade::after \{[\s\S]*?filter: blur\(10px\);[\s\S]*?radial-gradient\(ellipse 55% 120%[\s\S]*?background-size: calc\(var\(--s\) \* 34\) 140%;[\s\S]*?background-position: calc\(var\(--p\) \* 300% - 100%\) 50%;/);
  // Sweep range: both passes clear the whole card plus blur at desktop and phone widths.
  // ::before: image width 3.6W, offset = (W - imageW) * P, P runs -0.8 -> 2.2.
  for (const W of [522, 546, 690, 1214, 1600]) {
    const imgW = W * 3.6;
    assert.ok((W - imgW) * -0.8 >= W + 12, 'before shimmer starts fully off the right at W=' + W);
    assert.ok((W - imgW) * 2.2 + imgW <= -12, 'before shimmer ends fully off the left at W=' + W);
  }
  // ::after: halo width S = 34 * --s, offset = (W - S) * P, P runs -1 -> 2.
  for (const [W, S] of [[546.2, 184.96], [689.6, 235.73], [1214.4, 435.2]]) {
    assert.ok((W - S) * -1 + S <= -10, 'after halo starts fully off the left at W=' + W);
    assert.ok((W - S) * 2 >= W + 10, 'after halo ends fully off the right at W=' + W);
  }
  assert.match(css, /#upgrade \.upgrade-card\.boon-upgrade\.selected,\n#upgrade \.upgrade-card\.boon-upgrade\.chosen \{/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  #upgrade \.upgrade-card\.boon-upgrade \{ animation: none !important; \}/);
  assert.match(game, /class="upgrade-key">\$\{i \+ 1\}<\/span>/);
});

test('B1: every rethemed enemy sheet exists and is wired into ENEMY_SETS with credits', () => {
  const wired = ['canine_brown', 'ash_bat', 'canine_black', 'spiked_slime', 'bilge_rat', 'armored_golem', 'pebble'];
  for (const key of wired) {
    assert.ok(game.includes("art: '" + key + "'"), key + ' wired in ENEMY_SETS');
  }
  const block = game.slice(game.indexOf('const ENEMY_SETS = ['), game.indexOf('const STAGE_FOE_SRC'));
  const arts = [...block.matchAll(/art: '([^']+)'/g)].map(m => m[1]);
  const baseArts = new Set(['ghost', 'seer', 'wolfwhite', 'goblin', 'eye', 'slime', 'skull', 'bat', 'acolyte', 'slag', 'wraith', 'rat', 'archer']);
  for (const key of arts) {
    if (baseArts.has(key)) {
      assert.ok(exists(`assets/sprites/enemies/${key}.png`), key + ' enemy sheet exists');
    } else {
      assert.ok(exists(`assets/sprites/enemies/${key}.png`), key + ' enemy sheet exists');
    }
  }
  const credits = read('CREDITS.md');
  const creditNames = {
    canine_brown: 'Canine Brown', ash_bat: 'Ash Bat', canine_black: 'Canine Black',
    spiked_slime: 'Spiked Slime', bilge_rat: 'Bilge Rat', armored_golem: 'Armored Golem', pebble: 'Pebble'
  };
  for (const key of wired) assert.ok(credits.includes(creditNames[key]), 'CREDITS mentions ' + creditNames[key]);
  assert.match(game, /const STAGE_FOE_SRC = /);
  assert.match(block, /hpMul: 1\.00, dmgMul: 1\.00, speedMul: 1\.00/, 'wave multipliers kept');
});

test('B2: picker lock holds 1.0 s, greys rows, pauses while paused/hidden and ignores keys', () => {
  const upgradeEl = fakeEl();
  let hidden = false;
  const ctx = loadFns([
    'upgradeLockNow', 'syncUpgradeLockUi', 'beginUpgradeLock', 'endUpgradeLock', 'holdUpgradeLock',
    'tickUpgradeLock', 'upgradeInputLocked'
  ], {
    UPGRADE_LOCK_MS: 1000,
    upgradeLock: { left: 0, last: 0, active: false },
    game: { state: 'upgrade' },
    upgradeEl,
    detailDocHidden() { return hidden; },
    performance: { now() { return 0; } }
  });
  assert.match(game, /const UPGRADE_LOCK_MS = 1000;/);
  ctx.beginUpgradeLock(0);
  assert.equal(upgradeEl.classList.contains('upgrade-locked'), true, 'rows open greyed');
  assert.equal(ctx.upgradeInputLocked(900), true, 'still locked at 0.9 s');
  assert.equal(ctx.upgradeLock.left, 100);
  assert.equal(ctx.upgradeInputLocked(1050), false, 'unlocked after 1.0 s');
  assert.equal(upgradeEl.classList.contains('upgrade-locked'), false, 'greyed removed');
  ctx.beginUpgradeLock(0);
  ctx.game.state = 'paused';
  assert.equal(ctx.tickUpgradeLock(4000), true);
  assert.equal(ctx.upgradeLock.left, 1000, 'pause holds remaining time');
  ctx.game.state = 'upgrade';
  assert.equal(ctx.tickUpgradeLock(4500), true);
  assert.equal(ctx.upgradeLock.left, 500, 'timer resumes from held point');
  hidden = true;
  assert.equal(ctx.tickUpgradeLock(9000), true);
  assert.equal(ctx.upgradeLock.left, 500, 'hidden tab holds remaining time');
  hidden = false;
  assert.equal(ctx.tickUpgradeLock(9300), true);
  assert.equal(ctx.tickUpgradeLock(9800), false);
  // Key handling ignores 1-3, Enter and Space during the lock.
  const picks = [];
  const keys = loadFns(['handleUpgradeChoiceKey'], {
    UPGRADE_CHOICE_KEYS: { Digit1: 0, Numpad1: 0, Digit2: 1, Numpad2: 1, Digit3: 2, Numpad3: 2 },
    upgradeInputLocked: () => true,
    upgradeArrowStep: () => 0,
    isUpgradeTakeKey: (c) => c === 'Enter' || c === 'NumpadEnter' || c === 'Space',
    upgradeSelIndex: 0,
    selectUpgradeRowByIndex() {},
    pickUpgrade(i) { picks.push(i); },
    takeSelectedUpgradeRow() { picks.push('take'); }
  });
  for (const code of ['Digit1', 'Digit2', 'Digit3', 'Enter', 'Space']) {
    keys.handleUpgradeChoiceKey({ code, repeat: false, preventDefault() {} });
  }
  assert.deepEqual(picks, [], 'all keys ignored while locked');
  keys.upgradeSelIndex = 0;
  keys.handleUpgradeChoiceKey({ code: 'Enter', repeat: false, preventDefault() {}, __unlock: true });
  // A fresh row selection is never preselected by opening the picker.
  assert.match(game, /upgradeSelIndex = -1;/);
  assert.match(game, /function beginUpgradeLock\(now\)/);
  assert.match(game, /#upgrade\.upgrade-locked \.upgrade-card \{|upgradeEl\.classList\.toggle\('upgrade-locked'/);
  assert.match(game, /if \(upgradeInputLocked\(\)\) return;/);
});

test('B3: class knockback bases, floor-plane push, boss resistance and boon stacking', () => {
  const bases = { bjorn: 190, sigrun: 150, halvar: 120, astrid: 90 };
  for (const [cls, val] of Object.entries(bases)) {
    const re = new RegExp("id: '" + cls + "'[^}]*?knockback: " + val);
    assert.match(game, re, cls + ' base ' + val);
  }
  const ctx = loadFns([
    'meleeKnockbackDistance', 'pushTargetFromPoint', 'isBossKnockbackTarget', 'cancelEnemyAttackOnKnockback', 'applyKnockbackStagger', 'applyMeleeKnockback', 'stepPushVelocity'
  ], {
    KNOCKBACK_DECAY: 9.5, KNOCKBACK_HEAVY_MUL: 1.2, KNOCKBACK_BOSS_RESIST: 0.18, KNOCKBACK_BOSS_CAP: 46, KNOCKBACK_CANCEL_RECOVER: .22, KNOCKBACK_CANCEL_CD: .55,
    GYS: 0.62,
    classFor(id) { return { mods: { knockback: bases[id] } }; },
    clampObjToArena(obj, margin) {
      if (obj.x < margin) { obj.x = margin; return true; }
      if (obj.x > 1280 - margin) { obj.x = 1280 - margin; return true; }
      return false;
    }
  });
  const p = { x: 500, y: 400, aimAngle: 0 };
  for (const [cls, val] of Object.entries(bases)) {
    const st = { knockback: 0 };
    const dist = ctx.applyMeleeKnockback({ ...p, classId: cls }, { x: 550, y: 431, hp: 10, state: 'idle' }, st, false, false);
    assert.equal(dist, val, cls + ' melee push');
  }
  const st = { knockback: 0 };
  assert.equal(ctx.meleeKnockbackDistance({ classId: 'bjorn', stats: { knockbackBase: 190 } }, st, true), 190 * 1.2);
  assert.equal(ctx.meleeKnockbackDistance({ classId: 'halvar', stats: { knockbackBase: 120 } }, { knockback: 0.25 }, false), 150, '+25% one stack');
  assert.equal(ctx.meleeKnockbackDistance({ classId: 'halvar', stats: { knockbackBase: 120 } }, { knockback: 0.5 }, false), 180, '+50% two stacks');
  const target = { x: 510, y: 406.2, hp: 10, state: 'idle' };
  ctx.applyMeleeKnockback({ ...p, classId: 'halvar', stats: { knockbackBase: 120 } }, target, { knockback: 0 }, false, false);
  assert.ok(Math.abs(target.pushY - target.pushX * 0.62) < 1e-6, 'floor-plane direction (dy screen divided by GYS, velocity y squashed back)');
  assert.ok(target.pushX > 0 && target.pushY > 0, 'pushes away from attacker');
  assert.equal(target.staggerT, 0.12, 'small idle enemy staggers');
  const staggered = { x: 510, y: 406.2, hp: 10, state: 'idle' };
  ctx.applyMeleeKnockback({ ...p, classId: 'halvar', stats: { knockbackBase: 120 } }, staggered, { knockback: 0.6, knockStagger: true }, false, false);
  assert.equal(staggered.staggerT, 0.28, 'knockback upgrade extends stagger');
  const boss = { x: 510, y: 406.2, hp: 100, state: 'idle' };
  const bossDist = ctx.applyMeleeKnockback({ ...p, classId: 'bjorn', stats: { knockbackBase: 190 } }, boss, { knockback: 0 }, false, true);
  assert.ok(Math.abs(bossDist - Math.min(46, 190 * 0.18)) < 1e-9, 'boss resists and caps');
  assert.equal(boss.staggerT, undefined, 'boss is never staggered');
  const near = { x: 20, y: 400, pushX: -1000, pushY: 0 };
  ctx.stepPushVelocity(near, 0.016, 30);
  assert.ok(near.x >= 30, 'clamped to arena bounds');
  assert.ok(Math.abs(near.pushX) < 1000 * Math.exp(-9.5 * 0.016) * 0.2, 'wall hit kills most of the push');
  assert.match(game, /kx: r1\(e\.pushX \|\| 0\), ky: r1\(e\.pushY \|\| 0\)/);
  assert.match(game, /kx: r1\(b\.pushX \|\| 0\), ky: r1\(b\.pushY \|\| 0\)/);
  assert.match(game, /e\.pushX = finiteOr\(o\.kx, 0\); e\.pushY = finiteOr\(o\.ky, 0\);/);
  assert.match(game, /b\.pushX = finiteOr\(sb\.kx, 0\); b\.pushY = finiteOr\(sb\.ky, 0\);/);
  assert.match(game, /knockback: 0, knockStagger: false, knockbackBase: 120/);
  assert.match(core, /knockback: \['knockback'\]/);
});

test('B4: each class pool has one boon per stat, >=3 stats, and old saves map to merged boons', () => {
  const all = Object.keys(Core.BOON_STATS);
  assert.ok(all.includes('knockback'), 'knockback boon registered');
  assert.deepEqual(Core.boonStats('knockback'), ['knockback']);
  const poolIds = new Set();
  for (const cls of ['halvar', 'astrid', 'sigrun', 'bjorn']) {
    const pool = Core.BOON_POOLS[cls];
    assert.ok(pool && Array.isArray(pool.own) && Array.isArray(pool.common), cls + ' pool');
    const ids = pool.own.map(x => x[0]).concat(pool.common);
    for (const id of ids) poolIds.add(id);
    const seen = {};
    for (const id of ids) {
      for (const stat of Core.BOON_STATS[id]) {
        assert.equal(seen[stat], undefined, cls + ' duplicate stat ' + stat + ': ' + seen[stat] + ' vs ' + id);
        seen[stat] = id;
      }
      for (const stat of Core.BOON_UPGRADE_STATS[id]) {
        assert.ok(Core.BOON_STATS[id].includes(stat), cls + ' ' + id + ' upgrade keeps base stat ' + stat);
      }
      assert.ok(Array.isArray(Core.boonStats(id)) && Core.boonStats(id).length > 0, id + ' has stats');
      assert.ok(ids.filter(x => x === id).length === 1, cls + ' no duplicate id ' + id);
    }
    assert.ok(Object.keys(seen).length >= 3, cls + ' keeps at least three useful stats');
    assert.ok(ids.includes('knockback'), cls + ' pool includes knockback boon');
  }
  for (const id of all) assert.ok(poolIds.has(id), id + ' appears in at least one class pool');
  // One boon per stat merges must leave every named synergy reachable in at least one class pool.
  const reachable = Core.BOON_SYNERGIES.filter(syn => Object.keys(Core.BOON_POOLS).some(cls => {
    const ids = Core.BOON_POOLS[cls].own.map(x => x[0]).concat(Core.BOON_POOLS[cls].common);
    return syn.req.every(([id]) => ids.includes(id));
  }));
  assert.equal(reachable.length, Core.BOON_SYNERGIES.length, 'all 12 synergies are reachable from a class pool');
  assert.deepEqual(Core.BOON_MERGES.halvar, { reach: 'sweep', hide: 'parry' });
  assert.deepEqual(Core.BOON_MERGES.astrid, { whetstone: 'pierce' });
  assert.deepEqual(Core.BOON_MERGES.sigrun, { bane: 'stagger' });
  assert.deepEqual(Core.BOON_MERGES.bjorn, { whetstone: 'counter' });
  assert.equal(Core.remapBoonId('halvar', 'reach'), 'sweep');
  assert.equal(Core.remapBoonId('astrid', 'whetstone'), 'pierce');
  assert.equal(Core.remapBoonId('sigrun', 'bane'), 'stagger');
  assert.equal(Core.remapBoonId('bjorn', 'whetstone'), 'counter');
  const opts = {
    upgradeIds: all,
    classIds: ['halvar', 'astrid', 'sigrun', 'bjorn'],
    difficultyIds: ['normal', 'hard'],
    bossCount: 10
  };
  const merged = Core.parseSave(JSON.stringify({
    version: 4, class: 'halvar', upgrades: ['reach', 'reach', 'hide'],
    boonUpgrades: ['reach', 'hide']
  }), opts);
  assert.deepEqual(merged.upgrades, ['sweep', 'sweep', 'parry'], 'stacks kept under merged id');
  assert.deepEqual(merged.boonUpgrades, ['sweep', 'parry']);
  const fresh = Core.parseSave(JSON.stringify({ version: 4, class: 'bjorn', upgrades: ['whetstone'] }), opts);
  assert.deepEqual(fresh.upgrades, ['counter']);
  // Removed ids no longer roll and never duplicate a stat in fresh rolls.
  for (const cls of ['halvar', 'astrid', 'sigrun', 'bjorn']) {
    for (let i = 0; i < 40; i++) {
      const picks = Core.rollUpgradesFor(cls, 3, Math.random, []);
      const stats = new Set();
      for (const id of picks) {
        if (cls === 'halvar') {
          assert.notEqual(id, 'reach', 'halvar never rerolls merged reach');
          assert.notEqual(id, 'hide', 'halvar never rerolls merged hide');
        }
        for (const s of Core.BOON_STATS[id]) {
          assert.equal(stats.has(s), false, cls + ' roll repeats stat ' + s);
          stats.add(s);
        }
      }
    }
  }
});
