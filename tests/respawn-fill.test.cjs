'use strict';

// Respawn fill: the wave keeps the arena at its live cap while reserve enemies
// remain. One kill refills one slot; a burst of kills refills every slot at
// once; safe placement and the wave-clear boon still hold.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const ARENA = { cx: 640, cy: 462, rx: 560, ry: 224 };

function sliceBetween(text, start, end) {
  const i = text.indexOf(start);
  assert.ok(i >= 0, 'missing start: ' + start);
  const j = text.indexOf(end, i + start.length);
  assert.ok(j > i, 'missing end: ' + end);
  return text.slice(i, j);
}

function fillHarness(opts) {
  const o = opts || {};
  const players = o.players || [{ name: 'HOST', x: 640, y: 600 }];
  const g = {
    time: 0, state: 'playing', stageActive: true, cycle: 1, roundIndex: 2, arena: 1,
    stageWave: 0, stageTotal: 0, stageKilled: 0, stageRespawnsLeft: 0, stageScheduledLeft: 0,
    stageSpawnSeq: 0, stageClearT: 0
  };
  const ended = { count: 0 };
  const ctx = {
    console, Core, game: g, players, ended,
    net: { mode: o.netMode || 'solo', pvp: !!o.pvp, guest: false },
    ARENA, IB: { ENV: { stormstones: [] } },
    ENEMY_BASE: { melee: { r: 22 }, ranged: { r: 20 } },
    clamp: Core.clamp, tuneNum: (k, d) => d, ENEMY_SPAWN_T: .55, GYS: .62,
    STAGE_FOE_SRC: { cat: 'enemies', key: 'stage', name: 'STAGE FOES', color: '#c65a3a' },
    rand: (a, b) => (a + b) / 2, addFloating() {},
    beginWaveUpgradePhase() { ended.count++; g.state = 'upgrade'; },
    createEnemy(kind, x, y, index, seed, wave) {
      return {
        kind, x, y, index, wave, r: kind === 'ranged' ? 20 : 22, hp: 10, maxHp: 10,
        spawnT: 0, cd: 0, gapMul: 1, state: 'idle', stateT: 0, staggerT: 0,
        moving: false, flashT: 0, seed: .5, faceX: 1, orbit: 1
      };
    }
  };
  vm.createContext(ctx);
  const region = sliceBetween(game, 'function stageEnemySpot(i) {', 'function updateStage(dt) {');
  const update = sliceBetween(game, 'function updateStage(dt) {', '/* Start one pre-boss wave');
  vm.runInContext('var enemies = [], projectiles = [], telegraphs = [], rings = [];\n' + region + '\n' + update +
    '\nglobalThis.__w = { spawnStageEnemies, spawnStageScheduledFoe, stageSpawnTick, stageWavePending, updateStage, get enemies() { return enemies; }, set enemies(v) { enemies = v; } };', ctx);
  return { ctx, g, players, ended, w: ctx.__w };
}

function checkSafe(enemies, players, arena, label) {
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i];
    assert.ok(Core.inArenaFloor(a.x, a.y, a.r, arena), label + ': enemy ' + i + ' inside arena');
    for (const p of players) {
      assert.ok(Math.hypot(a.x - p.x, a.y - p.y) >= 150 - 1e-6, label + ': enemy ' + i + ' clear of every player');
    }
    for (let j = 0; j < i; j++) {
      const b = enemies[j];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r + 24 - 1e-6, label + ': enemies ' + i + '/' + j + ' apart');
    }
  }
}

test('respawn fill: cap 8 with 8 left spawns all 8 at once; one kill keeps 8 alive', () => {
  const { g, w } = fillHarness();
  const cap = Core.stageLiveCap(2);
  assert.equal(cap, 8, 'boss 3 live cap is 8');
  g.stageScheduledLeft = 0;
  g.stageRespawnsLeft = cap;
  w.enemies = [];
  w.stageSpawnTick(0.016);
  assert.equal(w.enemies.length, cap, 'all 8 free slots fill on the same tick');
  assert.equal(g.stageRespawnsLeft, 0, 'the 8 reserve enemies are spent');

  // Now 8 alive with reserve left: one kill puts one replacement on the field.
  g.stageRespawnsLeft = cap;
  const before = w.enemies.length;
  w.enemies.shift(); // one kill
  assert.equal(w.enemies.length, cap - 1, 'one kill leaves 7 alive');
  w.stageSpawnTick(0.016);
  assert.equal(w.enemies.length, cap, 'one kill refills to 8 on the next tick');
  assert.equal(w.enemies.length, before, '8 alive stays 8 alive');
  assert.equal(g.stageRespawnsLeft, cap - 1, 'exactly one replacement is spent');
});

test('respawn fill: a burst of 3 kills refills all 3 slots at once', () => {
  const { g, w } = fillHarness();
  const cap = Core.stageLiveCap(2);
  g.stageScheduledLeft = 0;
  g.stageRespawnsLeft = cap;
  w.enemies = [];
  w.stageSpawnTick(0.016);
  assert.equal(w.enemies.length, cap);
  g.stageRespawnsLeft = cap; // reserve still available
  w.enemies.splice(0, 3); // three kills at once
  assert.equal(w.enemies.length, cap - 3);
  w.updateStage(0.016);
  assert.equal(w.enemies.length, cap, 'all three free slots refill in one tick');
  assert.equal(g.stageRespawnsLeft, cap - 3, 'three replacements spent');
});

test('respawn fill: wave starts full to the live cap and keeps every free slot filled', () => {
  const { g, w, players } = fillHarness();
  w.spawnStageEnemies(2, 0);
  const spec = Core.stageWaveSpec(1, 1, 0, 2);
  assert.equal(w.enemies.length, spec.count, 'opening group spawns first');
  const cap = Core.stageLiveCap(2);
  assert.ok(w.enemies.length < cap);
  w.updateStage(0.016);
  assert.equal(w.enemies.length, cap, 'wave start fills straight to the live cap');
  assert.equal(g.stageTotal, spec.count + (cap - spec.count), 'only spawned reserve counts');
  checkSafe(w.enemies, players, ARENA, 'start fill');
  // Kill 3 and refill: safety still holds for every new foe.
  w.enemies.splice(0, 3);
  w.updateStage(0.016);
  assert.equal(w.enemies.length, cap, 'multi-kill refills to the cap');
  checkSafe(w.enemies, players, ARENA, 'after multi-kill');
  // A guest and PvP mode never fill.
  for (const blocked of [{ netMode: 'guest' }, { pvp: true }]) {
    const h = fillHarness(blocked);
    h.g.stageScheduledLeft = 0; h.g.stageRespawnsLeft = 10; h.g.stageTotal = 10;
    h.w.enemies = [];
    h.w.stageSpawnTick(0.016);
    assert.equal(h.w.enemies.length, 0, 'blocked mode does not spawn');
    assert.equal(h.g.stageRespawnsLeft, 10, 'quota untouched');
  }
});

test('respawn fill: wave clears only when reserve is spent and no enemies are alive, then opens boon', () => {
  const { g, w, ended } = fillHarness();
  const cap = Core.stageLiveCap(2);
  g.stageScheduledLeft = 0;
  g.stageRespawnsLeft = cap + 2;
  w.enemies = [];
  w.stageSpawnTick(0.016);
  assert.equal(w.enemies.length, cap, 'arena full');
  assert.equal(g.stageRespawnsLeft, 2, 'two left in reserve');
  w.enemies.splice(0, 2);
  w.stageSpawnTick(0.016);
  assert.equal(w.enemies.length, cap, 'two open slots refill at once');
  assert.equal(g.stageRespawnsLeft, 0, 'reserve now spent');
  // While any foe is alive the wave must not clear.
  w.updateStage(1);
  assert.equal(ended.count, 0, 'wave waits for live enemies');
  w.enemies = [];
  let guard = 0;
  while (g.state === 'playing' && guard++ < 50) w.updateStage(0.5);
  assert.equal(g.state, 'upgrade', 'empty arena with spent reserve opens the boon choice');
  assert.equal(ended.count, 1, 'boon choice shown once');
});
