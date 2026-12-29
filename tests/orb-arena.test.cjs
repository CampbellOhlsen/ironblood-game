'use strict';

// Orb outside the arena regression: shared floor-ellipse helpers, projectile
// despawn/clamp at the rim, boss positioning margins for Syldr/Rán, held orb
// and phase-2 orbit clamps, and guest snapshot projectile filtering.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const art = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const bossart = fs.readFileSync(path.join(root, 'js/bossart.js'), 'utf8');
const transform = fs.readFileSync(path.join(root, 'js/bosstransform.js'), 'utf8');
const ARENA = { cx: 640, cy: 462, rx: 560, ry: 224 };
const BOSS_KEYS = ['skarn', 'syldr', 'vargr', 'fafnir', 'mordred', 'ran', 'eirvig', 'ironblood', 'hrimgrim', 'nidhogg'];

function sourceOf(text, name) {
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

function loadFrom(text, names, extra) {
  const ctx = Object.assign({ console, Math }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => sourceOf(text, n)).join('\n'), ctx);
  return ctx;
}

test('Core arena floor helpers clamp and classify points on the arena ellipse', () => {
  assert.deepEqual(Core.ARENA_FLOOR_DEFAULT, { cx: 640, cy: 462, rx: 560, ry: 224 });
  assert.equal(Core.inArenaFloor(640, 462, 0, ARENA), true);
  assert.equal(Core.inArenaFloor(1201, 462, 0, ARENA), false);
  assert.equal(Core.inArenaFloor(1195, 462, 10, ARENA), false, 'inset accounts for sprite radius');
  assert.ok(Core.arenaFloorNorm(640, 462, 0, ARENA) === 0);
  assert.ok(Core.arenaFloorNorm(1201, 462, 0, ARENA) > 1);
  for (const [x, y] of [[1200, 462], [0, 462], [640, 700], [640, 200], [1150, 300], [-50, -50]]) {
    const inset = 22;
    assert.equal(Core.inArenaFloor(x, y, inset, ARENA), false, 'start outside ' + x + ',' + y);
    const p = Core.clampToArenaFloor(x, y, inset, ARENA);
    assert.equal(p.hit, true);
    assert.ok(Core.inArenaFloor(p.x, p.y, inset - 1e-6, ARENA), 'clamped point stays inside with inset ' + x + ',' + y);
    assert.ok(Core.arenaFloorNorm(p.x, p.y, inset, ARENA) <= 1 + 1e-9);
  }
  const inside = Core.clampToArenaFloor(700, 450, 22, ARENA);
  assert.equal(inside.hit, false);
  assert.equal(inside.x, 700); assert.equal(inside.y, 450);
  // Odd or missing inputs fall back to the default arena instead of throwing.
  assert.equal(Core.inArenaFloor(640, 462, null, null), true);
  assert.equal(Core.inArenaFloor(5000, 5000, undefined, { rx: -1, ry: 0 }), false);
});

test('projectiles despawn at the arena edge and their burst clamps to the rim', () => {
  assert.match(game, /function projectileArenaOut\(p\) \{\s*return !Core\.inArenaFloor\(p\.x, p\.y, Math\.max\(0, Number\(p\.r\) \|\| 0\), ARENA\);/);
  assert.match(game, /function projectileEdgePoint\(p\) \{\s*return Core\.clampToArenaFloor\(p\.x, p\.y, Math\.max\(0, Number\(p\.r\) \|\| 0\), ARENA\);/);
  const helpers = loadFrom(game, ['projectileArenaOut', 'projectileEdgePoint'], { Core, ARENA });
  const out = { x: 1300, y: 462, r: 12 };
  assert.equal(helpers.projectileArenaOut(out), true);
  const edge = helpers.projectileEdgePoint(out);
  assert.equal(edge.hit, true);
  assert.ok(Core.inArenaFloor(edge.x, edge.y, 11.9, ARENA));
  assert.equal(helpers.projectileArenaOut({ x: 640, y: 462, r: 12 }), false);

  // updateProjectiles keeps inside shots and removes rim-crossing shots with a clamped burst.
  const bursts = [];
  const projs = [
    { x: 640, y: 462, vx: 0, vy: 0, r: 10, age: 0, life: 5, color: '#ff0', vx: 0, vy: 0 },
    { x: 1170, y: 462, vx: 900, vy: 0, r: 10, age: 0, life: 5, color: '#f80' }
  ];
  const up = loadFrom(game, ['projectileOutOfBounds', 'updateProjectiles'], {
    Core, ARENA, W: 1280, H: 720, projectiles: projs, game: { state: 'playing' },
    tuneNum: () => 1, updateProjectileTrail() {}, emitProjectileTrail() {},
    projectileArenaOut: helpers.projectileArenaOut, projectileEdgePoint: helpers.projectileEdgePoint,
    projectileHitAnyPlayer: () => false,
    emberBurst(x, y, color, ...rest) { bursts.push({ x, y, color }); }
  });
  up.updateProjectiles(0.1);
  assert.equal(up.projectiles.length, 1, 'rim-crossing orb despawned');
  assert.equal(up.projectiles[0].color, '#ff0');
  assert.equal(bursts.length, 1, 'despawn produced an impact burst');
  assert.ok(Core.inArenaFloor(bursts[0].x, bursts[0].y, 9.5, ARENA), 'impact burst stays on the arena floor');
  assert.ok(bursts[0].x <= 640 + 560 - 10 + 1e-6, 'burst is not beyond the right rim');
  // A shot whose life expires inside still works and a far-off screen shot is removed too.
  const expiring = [{ x: 640, y: 462, vx: 0, vy: 0, r: 10, age: 4.95, life: 5, color: '#0f0' }];
  up.projectiles = expiring;
  const up2 = loadFrom(game, ['projectileOutOfBounds', 'updateProjectiles'], {
    Core, ARENA, W: 1280, H: 720, projectiles: expiring, game: { state: 'playing' },
    tuneNum: () => 1, updateProjectileTrail() {}, emitProjectileTrail() {},
    projectileArenaOut: helpers.projectileArenaOut, projectileEdgePoint: helpers.projectileEdgePoint,
    projectileHitAnyPlayer: () => false, emberBurst() {}
  });
  up2.updateProjectiles(0.1);
  assert.equal(up2.projectiles.length, 0, 'expired shot despawns');
});

test('Syldr and Rán keep their held orb and boss body inside the arena, all ten bosses use the helper margins', () => {
  const margin = loadFrom(game, ['bossArenaMargin'], {});
  assert.equal(margin.bossArenaMargin({ key: 'syldr' }), 160);
  assert.equal(margin.bossArenaMargin({ key: 'ran' }), 160);
  for (const key of BOSS_KEYS) {
    assert.equal(margin.bossArenaMargin({ key }), (key === 'syldr' || key === 'ran') ? 160 : 58, key + ' margin');
  }
  assert.equal(margin.bossArenaMargin(null), 58);
  // Boss body clamps at the margin on every edge for every boss.
  for (const key of BOSS_KEYS) {
    const m = margin.bossArenaMargin({ key });
    for (const [x, y] of [[1300, 462], [-100, 462], [640, 800], [640, 100], [1200, 300]]) {
      const clamped = Core.clampToArenaFloor(x, y, m, ARENA);
      assert.ok(Core.inArenaFloor(clamped.x, clamped.y, m - 1e-6, ARENA), key + ' body clamped at ' + x + ',' + y);
    }
  }
  // Collision and idle/teleport/dash movement all clamp bosses with the shared margin.
  assert.match(game, /clampObjToArena\(boss, bossArenaMargin\(boss\)\);/);
  assert.match(game, /clampObjToArena\(b, bossArenaMargin\(b\)\);/);
  assert.match(game, /if \(typeof clampObjToArena === 'function'\) clampObjToArena\(b, typeof bossArenaMargin === 'function' \? bossArenaMargin\(b\) : 58\);/);
  // Art clamps Syldr's staff head/orb to the floor ellipse before drawing.
  assert.match(art, /const head = clampDrawPointToArena\(b\.x \+ fx \* tx, b\.y \+ bob \+ ty, 30\);/);
  assert.match(art, /tx = \(head\.x - b\.x\) \* fx; ty = head\.y - \(b\.y \+ bob\);/);
  const clamp = loadFrom(art, ['clampDrawPointToArena'], { ARENA });
  for (const [x, y] of [[1260, 300], [1250, 420], [640, 150]]) {
    const p = clamp.clampDrawPointToArena(x, y, 30);
    assert.ok(Core.inArenaFloor(p.x, p.y, 29.5, ARENA), 'Syldr staff head inside rim at ' + x + ',' + y);
  }
  // BossArt's Rán orb clamp keeps the far-hand orb inside the rim for every edge and facing.
  assert.match(bossart, /const orbW = ranArenaPoint\(b\.x \+ fx \* -50, b\.y - hover - 120, 18\);/);
  assert.match(bossart, /if \(Number\.isFinite\(b\.x\) && Number\.isFinite\(b\.y\)\) \{/);
  const ran = loadFrom(bossart, ['ranArenaPoint'], { IB: { ARENA } });
  for (const fx of [-1, 1]) {
    for (const [bx, by] of [[1040, 462], [240, 462], [640, 330], [900, 560], [400, 360]]) {
      const p = ran.ranArenaPoint(bx + fx * -50, by - 120, 18);
      assert.ok(Core.inArenaFloor(p.x, p.y, 17.5, ARENA), 'Rán orb inside rim at boss ' + bx + ',' + by + ' fx ' + fx);
    }
  }
  // Syldr phase-2 orbiting wisps clamp to the floor before they are drawn.
  assert.match(transform, /function syldrFront\(c, b, T, k\) \{\s*glow\(c, -8, -136, 38, '#d6b3ff', \.28 \* k\);/);
  const syldr = transform.slice(transform.indexOf('function syldrFront(c, b, T, k) {'), transform.indexOf('function syldrBack') > 0 ? undefined : undefined);
  assert.match(syldr, /if \(l > 1\) \{\s*const cxw = arena\.cx \+ nx \/ l \* rx, cyw = arena\.cy \+ ny \/ l \* ry;\s*x = \(cxw - b\.x\) \* fx; y = cyw - b\.y;/);
});

test('guest snapshots drop projectiles outside the arena and clamp the synced wave index', () => {
  const filter = loadFrom(game, ['snapshotProjectileInArena'], { ARENA });
  assert.equal(filter.snapshotProjectileInArena({ x: 640, y: 462, r: 10 }), true);
  assert.equal(filter.snapshotProjectileInArena({ x: 1200, y: 462, r: 10 }), false);
  assert.equal(filter.snapshotProjectileInArena({ x: 0, y: 0, r: 10 }), false);
  assert.equal(filter.snapshotProjectileInArena({ x: 9999, y: -9999, r: 10 }), false);
  assert.match(game, /if \(!snapshotProjectileInArena\(p\)\) continue;/);
  assert.match(game, /game\.stageWave = Math\.max\(0, Math\.min\(2, Math\.floor\(finiteOr\(sg\.wv, 0\)\)\)\);/);
});
