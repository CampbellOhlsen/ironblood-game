'use strict';

// Player attack and aim origin: every class, charged hits and multiplayer
// guests aim and swing from the middle of the sprite, while boss and foe
// ground markers stay on the feet point.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const art = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const markers = fs.readFileSync(path.join(root, 'js/markers.js'), 'utf8');

function near(a, b, msg) {
  assert.ok(Math.abs(a - b) < 1e-9, (msg || 'value') + ': ' + a + ' !== ' + b);
}

function functionSource(name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(game);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = game.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < game.length; i++) {
    const c = game[i], n = game[i + 1];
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
    else if (c === '}') { depth--; if (depth === 0) return game.slice(start, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

function load(names, extra) {
  const ctx = Object.assign({ console, Core }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  return ctx;
}

function readAttacks() {
  const m = game.match(/const ATTACKS = \{[\s\S]*?\n\};/);
  assert.ok(m, 'ATTACKS table found');
  const ctx = { __out: null };
  vm.createContext(ctx);
  vm.runInContext(m[0] + '\nglobalThis.__out = ATTACKS;', ctx);
  return ctx.__out;
}

function fullChargeShape(cfg, angle) {
  // Same full-charge geometry as chargedAttackStats(p, 2, 1) on the heavy cfg.
  return Object.assign({}, cfg, {
    angle, charge: 2, heavy: true,
    range: cfg.range * 1.24,
    arc: cfg.arc ? Math.min(3.05, cfg.arc * 1.19) : 0,
    width: cfg.width ? cfg.width * 1.19 : 0
  });
}

test('Core exports the sprite-middle point above the feet anchor', () => {
  assert.ok(Math.abs(Core.PLAYER_MID_Y - 64 * Core.FIGHTER_SCALE) < 1e-9);
  assert.equal(typeof Core.playerMidPoint, 'function');
  const mid = Core.PLAYER_MID_Y;
  assert.deepEqual(Core.playerMidPoint(100, 200), { x: 100, y: 200 - mid });
  assert.deepEqual(Core.playerMidPoint('120', '80'), { x: 120, y: 80 - mid });
  assert.deepEqual(Core.playerMidPoint(NaN, undefined), { x: 0, y: -mid });
  assert.deepEqual(Core.playerMidPoint(-30, -10), { x: -30, y: -10 - mid });
});

test('mouse aim and guest aim rays start at the sprite middle, not the feet', () => {
  const input = { mx: 0, my: 0, mouseMovedAt: 900 };
  const ctx = load(['mouseAimFor'], { input, performance: { now: () => 1000 } });
  const p = { x: 640, y: 462, netIsRemote: false, aimAngle: 9 };
  const midY = p.y - Core.PLAYER_MID_Y;

  // Cursor straight to the right at sprite-middle height gives a flat floor ray.
  input.mx = 800; input.my = midY;
  near(ctx.mouseAimFor(p), 0, 'right at sprite middle');
  // Cursor to the left at sprite-middle height gives the opposite ray.
  input.mx = 480; input.my = midY;
  near(Math.abs(ctx.mouseAimFor(p)), Math.PI, 'left at sprite middle');
  // Cursor directly above the sprite middle aims up the floor.
  input.mx = 640; input.my = midY - 90;
  near(ctx.mouseAimFor(p), -Math.PI / 2, 'up from sprite middle');
  // A cursor level with the feet is below the middle: the ray offsets by the sprite middle height.
  input.mx = 800; input.my = p.y;
  near(ctx.mouseAimFor(p), Core.screenToFloorAngle(160, Core.PLAYER_MID_Y), 'cursor at foot height');
  // Remote players and stale mouse input never override the stored/auto aim.
  input.mx = 800; input.my = midY;
  assert.equal(ctx.mouseAimFor({ x: 640, y: 462, netIsRemote: true }), null);
  input.mouseMovedAt = -2000;
  assert.equal(ctx.mouseAimFor(p), null);

  // Guest aim uses the same sprite middle, and auto-aim returns the target ray.
  const gInput = { mx: 800, my: midY, mouseMovedAt: 900 };
  const setAims = [];
  let autoAngle = 0.31;
  const guest = load(['guestUpdateAim'], {
    input: gInput, isFinite,
    setPlayerAim(lp, ang) { lp.aimAngle = ang; setAims.push(ang); },
    aimAtTargetFrom() { return autoAngle; }
  });
  const lp = { x: 640, y: 462, aimAngle: 2.2 };
  guest.guestUpdateAim(lp, 1000);
  near(lp.aimAngle, 0, 'guest mouse aim from sprite middle');
  gInput.mouseMovedAt = 0;
  guest.guestUpdateAim(lp, 5000);
  near(lp.aimAngle, autoAngle, 'guest auto-aim fallback');
  assert.equal(setAims.length, 2);
});

test('auto-aim rays run from the player sprite middle to the target sprite middle', () => {
  const enemies = [{ x: 720, y: 462 }];
  const ctx = load(['aimAngleBetweenMid', 'pvpAimTarget', 'nearestAimTarget'], {
    enemies, boss: null, net: { pvp: true },
    pvpValidTargets: () => [{ x: 560, y: 462 }]
  });
  const p = { x: 640, y: 462 };
  near(ctx.aimAngleBetweenMid(p, 720, 462), 0, 'same-height target to the right');
  near(ctx.nearestAimTarget(p), 0, 'nearest enemy aim');
  near(Math.abs(ctx.pvpAimTarget(p)), Math.PI, 'left rival aim');
  enemies[0] = { x: 640, y: 512 };
  near(ctx.nearestAimTarget(p), Math.PI / 2, 'target straight ahead on the floor');
  assert.match(game, /const o = Core\.playerMidPoint\(p\.x, p\.y\), t = Core\.playerMidPoint\(tx, ty\);\n\s*return Core\.screenToFloorAngle\(t\.x - o\.x, t\.y - o\.y\);/);
});

test('all four classes hit enemies in front and to the side, for light and full charged attacks', () => {
  const attacks = readAttacks();
  const ctx = load(['meleeShapeHits']);
  const p = { x: 400, y: 300 };
  const targets = [
    { name: 'right side', x: 470, y: 300 },
    { name: 'left side', x: 330, y: 300 },
    { name: 'front down', x: 400, y: 350 },
    { name: 'front up', x: 400, y: 250 }
  ];
  for (const id of ['sword', 'axe', 'spear', 'unarmed']) {
    const light = attacks[id][0];
    const heavy = fullChargeShape(attacks[id][2], 0);
    for (const cfg of [light, heavy]) {
      for (const t of targets) {
        const ang = Core.screenToFloorAngle(t.x - p.x, t.y - p.y);
        const a = Object.assign({}, cfg, { angle: ang });
        assert.equal(ctx.meleeShapeHits(a, p.x, p.y, t.x, t.y, 22), true,
          id + ' ' + (cfg === heavy ? 'full charge' : 'light') + ' hits ' + t.name);
      }
    }
  }
  // Direction still matters: a spear thrust to the right misses a foe straight below.
  const spearRight = Object.assign({}, attacks.spear[0], { angle: 0 });
  assert.equal(ctx.meleeShapeHits(spearRight, 400, 300, 470, 300, 22), true);
  assert.equal(ctx.meleeShapeHits(spearRight, 400, 300, 400, 350, 22), false);
  // Both feet anchors are shifted to sprite middle inside the shared hit helper.
  assert.match(game, /function meleeShapeHits\(a, px, py, tx, ty, tr\) \{\n\s*const o = Core\.playerMidPoint\(px, py\), t = Core\.playerMidPoint\(tx, ty\);\n\s*return Core\.floorMeleeHits\(a, o\.x, o\.y, t\.x, t\.y, tr\);\n\}/);
  // PvE, PvP, skewer and charged hits all go through this helper and aim angle.
  assert.match(game, /if \(meleeShapeHits\(a, p\.x, p\.y, e\.x, e\.y, e\.r \|\| 20\)\) hitEnemyWithMelee\(p, e, a, st, heavy\);/);
  assert.match(game, /if \(meleeShapeHits\(a, p\.x, p\.y, b\.x, b\.y, b\.radius\)\) hitBossWithMelee\(p, b, a, st, heavy\);/);
  assert.match(game, /if \(!meleeShapeHits\(a, p\.x, p\.y, target\.x, target\.y, target\.r \|\| 20\)\) continue;/);
  assert.match(game, /if \(charge\) return chargedAttackStats\(p, tier, k\);/);
  assert.match(game, /angle: p\.aimAngle, hitDone: false, lunged: false, charge: tier, chargeK: k/);
  assert.match(game, /const o = Core\.playerMidPoint\(p\.x, p\.y\), t = Core\.playerMidPoint\(e\.x, e\.y\);\n\s*const dx = t\.x - o\.x, dy = \(t\.y - o\.y\) \/ GYS;/);
});

test('attack arc and aim outline draw at the feet while ground markers stay at the feet', () => {
  assert.match(art, /const PLAYER_MID_Y = \(IB\.Core && IB\.Core\.PLAYER_MID_Y\) \|\| 64 \* FS;/);
  const atk = art.match(/function drawPlayerAttack\(c, p\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(atk, 'drawPlayerAttack found');
  assert.match(atk[1], /pixelateEffect\(c, p\.x, p\.y, \{ x: -320, y: -260, w: 640, h: 400 \}, function \(sc\) \{[\s\S]*?sc\.scale\(1, floorSquash\(\)\);/);
  // Vector fallback hand/slash centre matches the sprite middle.
  assert.match(art, /const HAND_CY = -64;/);
  // Boss and stage-foe ground markers keep their feet anchors and floor squash
  // inside the 3 px pixel-grid geometry (pixBegin snaps the marker origin).
  for (const name of ['drawTelegraphCircle', 'drawTelegraphLine', 'drawTelegraphCone']) {
    const fn = markers.match(new RegExp('function ' + name + '\\(c, tg, st, p, col, hot\\)\\s*\\{([\\s\\S]*?)\\n  \\}'));
    assert.ok(fn, name + ' found');
    assert.match(fn[1], /pixBegin\(c, tg\.x, tg\.y\);/);
  }
  assert.match(markers, /const (?:pixCirclePred|pixLinePred|pixConePred) = /);
  assert.match(markers, /const dx = px, dy = py \/ GYS;/);
  // Enemy melee markers still land on the floor point, not at body middle.
  assert.match(game, /function enemyStartMelee\(e, tgt\) \{[\s\S]*?addGroundHit\(pt\.x, pt\.y, e\.meleeR/);
});

test('multiplayer guests send sprite-middle aim and redraw remote attacks from the same origin', () => {
  // Guest input packet carries the guest's floor aim angle.
  assert.match(game, /a: Math\.round\(\(lp \? lp\.aimAngle : -Math\.PI \/ 2\) \* 100\) \/ 100,/);
  assert.match(game, /function guestUpdateAim\(lp, now\) \{[\s\S]*?const o = Core\.playerMidPoint\(lp\.x, lp\.y\);\n\s*const dx = input\.mx - o\.x, dy = input\.my - o\.y;/);
  // Host stores the guest angle and snapshots send it with the guest's position.
  assert.match(game, /setPlayerAim\(p, p\.netAim\);/);
  const snapAtk = game.match(/function snapPlayerAttack\(p\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(snapAtk && /angle: r2\(a\.angle\)/.test(snapAtk[1]), 'snapshot carries attack angle');
  assert.match(game, /hp: r1\(p\.hp\), mhp: p\.maxHp, aa: r2\(p\.aimAngle\), ax: r2\(p\.aimX\), ay: r2\(p\.aimY\),/);
  const applyAtk = game.match(/function applySnapPlayerAttack\(p, o\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(applyAtk && /angle: finiteOr\(o\.atk\.angle, 0\)/.test(applyAtk[1]), 'guest rebuilds attack angle');
  // The shared Art.drawPlayerAttack uses the same midpoint for local and remote players.
  assert.equal(/p\.netIsRemote[\s\S]{0,80}drawPlayerAttack/.test(art.match(/function drawPlayerAttack\(c, p\)\s*\{([\s\S]*?)\n  \}/)[1]), false);
});
