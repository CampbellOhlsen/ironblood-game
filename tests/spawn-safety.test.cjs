/* Stage-foe spawn safety checks.
   Run: node --test tests/spawn-safety.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.join(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const ARENA = { cx: 640, cy: 462, rx: 560, ry: 224 };
const STORM_OBSTACLES = [
  { x: 390, y: 548, r: 34 }, { x: 640, y: 392, r: 34 }, { x: 890, y: 548, r: 34 },
  { x: 500, y: 404, r: 34 }, { x: 780, y: 404, r: 34 },
  { x: 468, y: 566, r: 18 }, { x: 806, y: 592, r: 18 }, { x: 612, y: 620, r: 18 }
];
const PLAYER_CLEAR = 150, ENEMY_GAP = 24, WALL_PAD = 4;

function sliceBetween(text, start, end) {
  const i = text.indexOf(start);
  assert.ok(i >= 0, 'missing start: ' + start);
  const j = text.indexOf(end, i + start.length);
  assert.ok(j > i, 'missing end: ' + end);
  return text.slice(i, j);
}

function insideArena(x, y, r, arena) {
  const rx = arena.rx - r - WALL_PAD;
  const ry = arena.ry - r - WALL_PAD;
  const nx = (x - arena.cx) / rx, ny = (y - arena.cy) / ry;
  return nx * nx + ny * ny <= 1 + 1e-9;
}

function assertSpawnSafe(items, players, arena, obstacles) {
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    assert.ok(insideArena(a.x, a.y, a.r, arena), `spawn ${i} inside arena with body radius`);
    for (const p of players) {
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      assert.ok(d >= PLAYER_CLEAR - 1e-6, `spawn ${i} clear of player ${p.name || ''}: ${d.toFixed(1)} < ${PLAYER_CLEAR}`);
    }
    for (let j = 0; j < i; j++) {
      const b = items[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(d >= a.r + b.r + ENEMY_GAP - 1e-6, `spawn ${i} clear of spawn ${j}: ${d.toFixed(1)}`);
    }
    for (const o of obstacles || []) {
      const d = Math.hypot(a.x - o.x, a.y - o.y);
      assert.ok(d >= a.r + o.r - 1e-6, `spawn ${i} clear of obstacle: ${d.toFixed(1)}`);
    }
  }
}

function spawnHarness(players, arenaIndex) {
  const region = sliceBetween(game, 'function stageEnemySpot(i) {', 'function updateStage(dt) {');
  const ctx = {
    Core,
    ARENA,
    IB: { ENV: { stormstones: STORM_OBSTACLES.slice(0, 5) } },
    ENEMY_BASE: { melee: { r: 22 }, ranged: { r: 20 } },
    clamp: Core.clamp,
    tuneNum: (k, d) => d,
    ENEMY_SPAWN_T: 0.55,
    GYS: 0.62,
    STAGE_FOE_SRC: { cat: 'enemies', key: 'stage', name: 'STAGE FOES', color: '#c65a3a' },
    STAGE_SPOTS: [[320, 336], [640, 312], [960, 342], [468, 300], [812, 304], [560, 400]],
    players,
    game: { time: 0, roundIndex: 0, cycle: 1, stageWave: 0, stageTotal: 0, stageKilled: 0, arena: arenaIndex || 0 },
    rand(a, b) { return (a + b) / 2; },
    createEnemy(kind, x, y, index, seed, wave) {
      return {
        kind, x, y, setIndex: index, wave, r: kind === 'ranged' ? 20 : 22, hp: 10, maxHp: 10,
        faceX: 1, state: 'idle', stateT: 0, windup: 0.4, recover: 0.6, spawnT: 0, staggerT: 0,
        walkT: 0, moving: false, flashT: 0, seed: 0.5, meleeR: 58, speed: 100, dmg: 9,
        rangeMin: 210, rangeMax: 360, projSpeed: 300, shotRange: 560, cd: 0, gapMul: 1
      };
    },
    nearestAlive() { return null; },
    enemyErupt() {},
    enemyStartMelee() {},
    enemyStartShot() {},
    floorAim() { return 0; }, floorDist() { return 100; }, floorOffset() { return { x: 0, y: 0 }; },
    clampPointToArena(x, y) { return { x, y }; },
    addGroundHit() {}, emberBurst() {}, clampObjToArena() {}
  };
  vm.createContext(ctx);
  vm.runInContext('var enemies = [], projectiles = [];\n' + region +
    '\nglobalThis.__spawn = { spawnStageEnemies, get enemies() { return enemies; } };', ctx);
  return ctx.__spawn;
}

test('co-op spawn wave stays clear of both moving players, apart, and inside open arena', () => {
  // Both players stand on old fixed spawn spots, so the old code returns a point on top of a player.
  const players = [{ name: 'HOST', x: 320, y: 336 }, { name: 'GUEST', x: 640, y: 312 }];
  const H = spawnHarness(players, 0);
  H.spawnStageEnemies(0, 0);
  const wave0 = Array.from(H.enemies, (e) => ({ x: e.x, y: e.y, r: e.r }));
  assert.equal(wave0.length, 4);
  assertSpawnSafe(wave0, players, ARENA, []);

  // Move both players to new live positions, then spawn the hard wave.
  players[0].x = 890; players[0].y = 560;
  players[1].x = 360; players[1].y = 560;
  H.spawnStageEnemies(0, 1);
  const wave1 = Array.from(H.enemies, (e) => ({ x: e.x, y: e.y, r: e.r }));
  assert.equal(wave1.length, 5);
  assertSpawnSafe(wave1, players, ARENA, []);
});

test('arena 4 spawns keep clear of standing ward stones and grave slabs', () => {
  const players = [{ name: 'HOST', x: 640, y: 620 }, { name: 'GUEST', x: 420, y: 360 }];
  const H = spawnHarness(players, 4);
  H.spawnStageEnemies(0, 1);
  const wave = Array.from(H.enemies, (e) => ({ x: e.x, y: e.y, r: e.r }));
  assertSpawnSafe(wave, players, ARENA, STORM_OBSTACLES);
});

test('Core.placeStageSpawns keeps single and co-op spawns clear across moving positions', () => {
  assert.equal(typeof Core.placeStageSpawns, 'function');
  const radii = [20, 22, 22, 22];
  const obstacles = [{ x: 640, y: 462, r: 38 }];
  const players = [{ x: 360, y: 600 }, { x: 930, y: 590 }];
  let seed = 0x1234567;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let step = 0; step < 12; step++) {
    players[0].x = 300 + step * 18; players[0].y = 590 - (step % 3) * 35;
    players[1].x = 980 - step * 17; players[1].y = 380 + (step % 4) * 30;
    const pts = Core.placeStageSpawns({ arena: ARENA, players, radii, obstacles, random });
    assert.equal(pts.length, radii.length);
    const items = pts.map((pt, i) => ({ x: pt.x, y: pt.y, r: radii[i] }));
    assertSpawnSafe(items, players, ARENA, obstacles);
  }
});

test('Core.placeStageSpawns tries a bounded number of times then falls back to the furthest open point', () => {
  assert.equal(typeof Core.placeStageSpawns, 'function');
  let calls = 0;
  const random = () => { calls++; return 0; };
  const players = [{ x: ARENA.cx, y: ARENA.cy }]; // every random sample lands on this player
  const pts = Core.placeStageSpawns({
    arena: ARENA, players, radii: [22], tries: 12, random
  });
  assert.equal(calls, 24, 'only 12 bounded random attempts (2 samples each)');
  const d = Math.hypot(pts[0].x - players[0].x, pts[0].y - players[0].y);
  assert.ok(d > 500, 'fallback takes the furthest open point, got distance ' + d.toFixed(1));
  assertSpawnSafe([{ x: pts[0].x, y: pts[0].y, r: 22 }], players, ARENA, []);
});

test('Core.placeStageSpawns keeps multiple fallback spawns apart as well', () => {
  assert.equal(typeof Core.placeStageSpawns, 'function');
  const radii = [20, 22, 22, 22];
  const players = [{ x: ARENA.cx, y: ARENA.cy }, { x: ARENA.cx - 120, y: ARENA.cy + 50 }];
  const pts = Core.placeStageSpawns({ arena: ARENA, players, radii, tries: 8, random: () => 0 });
  const items = pts.map((pt, i) => ({ x: pt.x, y: pt.y, r: radii[i] }));
  assertSpawnSafe(items, players, ARENA, []);
});

test('spawn planning runs only when a stage wave is created', () => {
  const matches = game.match(/Core\.placeStageSpawns\(/g) || [];
  assert.equal(matches.length, 1, 'one spawn-time call site');
  const spawnFn = sliceBetween(game, 'function spawnStageEnemies(index, wave) {', 'function enemyStartMelee(');
  assert.match(spawnFn, /planStageSpawns\(/);
  assert.equal(/Core\.placeStageSpawns\(/.test(sliceBetween(game, 'function updateEnemy(e, dt) {', 'function updateStage(dt) {')), false);
});
