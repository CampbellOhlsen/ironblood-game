'use strict';

// Round 10 longer non-boss waves: fixed totals, staged timed reinforcements,
// kill-triggered replacements with a higher cap, run ramp, live cap, safe
// placement and unchanged boss/difficulty/class scaling.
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

function harness(opts) {
  const o = opts || {};
  const g = {
    time: 0, state: 'playing', stageActive: true, cycle: o.cycle || 1, roundIndex: o.index || 0,
    arena: o.arena || 0, stageWave: 0, stageTotal: 0, stageKilled: 0, stageRespawnsLeft: 0,
    stageScheduledLeft: 0, stageSpawnT: 0, stageSpawnSeq: 0
  };
  const players = o.players || [{ name: 'HOST', x: 640, y: 600 }];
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
        setIndex: index, spawnT: 0, cd: 0, gapMul: 1, state: 'idle', stateT: 0,
        staggerT: 0, moving: false, flashT: 0, seed: .5, faceX: 1, orbit: 1
      };
    }
  };
  vm.createContext(ctx);
  const region = sliceBetween(game, 'function stageEnemySpot(i) {', 'function updateStage(dt) {');
  const update = sliceBetween(game, 'function updateStage(dt) {', '/* Start one pre-boss wave');
  vm.runInContext('var enemies = [], projectiles = [], telegraphs = [], rings = [];\n' + region + '\n' + update +
    '\nglobalThis.__w = { spawnStageEnemies, spawnStageReplacement, maybeRespawnStageFoe, spawnStageScheduledFoe, stageSpawnTick, stageWavePending, updateStage, get enemies() { return enemies; }, set enemies(v) { enemies = v; } };', ctx);
  return { ctx, g, players, ended, w: ctx.__w };
}

test('non-boss waves have a higher fixed total that ramps across waves and the run', () => {
  assert.equal(Core.STAGE_WAVES, 3);
  assert.equal(Core.STAGE_LIVE_CAP, 6);
  const solo1 = [0, 1, 2].map(w => Core.stageWaveSpec(1, 1, w));
  assert.deepEqual(solo1.map(s => s.total), [12, 16, 20], 'early solo wave totals');
  assert.deepEqual(solo1.map(s => s.count), [3, 4, 5], 'opening groups stay small');
  assert.deepEqual(solo1.map(s => s.respawnCap), [7, 8, 9], 'replacement cap is higher than the old six');
  assert.deepEqual(solo1.map(s => s.scheduled), [2, 4, 6], 'timed reinforcements spread the rest of the wave');
  for (const spec of solo1) {
    assert.equal(spec.total, spec.count + spec.respawnCap + spec.scheduled);
    assert.equal(spec.total, Core.stageWaveTotal(1, 1, spec.wave));
    assert.equal(spec.count, Core.stageWaveOpening(1, 1, spec.wave));
    assert.equal(spec.respawnCap, Core.stageWaveRespawns(1, 1, spec.wave));
    assert.equal(spec.scheduled, Core.stageWaveScheduled(1, 1, spec.wave));
    assert.ok(spec.scheduled >= 2, 'some foes arrive after the opening');
    assert.ok(spec.count <= Core.STAGE_LIVE_CAP, 'opening fits the safe live cap');
    assert.ok(spec.total > spec.count, 'total is larger than the opening group');
    assert.ok(spec.firstSpawn > 0 && spec.firstSpawn < spec.spawnGap, 'first timed spawn waits partway into the wave');
  }
  assert.ok(solo1[1].spawnGap < solo1[0].spawnGap && solo1[2].spawnGap < solo1[1].spawnGap,
    'later waves send reinforcements faster');
  assert.ok(solo1[0].firstSpawn > solo1[1].firstSpawn && solo1[1].firstSpawn > solo1[2].firstSpawn,
    'later waves start their timed arrivals sooner');

  for (let wave = 0; wave <= 2; wave++) {
    for (let party = 2; party <= 4; party++) {
      const solo = Core.stageWaveSpec(1, 1, wave);
      const coop = Core.stageWaveSpec(1, party, wave);
      assert.ok(coop.total >= solo.total, 'co-op never has fewer enemies in total');
      assert.ok(coop.total <= solo.total + 4, 'co-op adds at most a small party allowance');
      assert.ok(coop.total / party <= solo.total, 'each co-op player faces no more than a solo player');
      assert.ok(coop.count >= solo.count && coop.count <= Core.STAGE_LIVE_CAP);
    }
    assert.equal(Core.stageWaveSpec(1, 2, wave).total, Core.stageWaveSpec(1, 3, wave).total,
      'three players do not inflate the wave beyond two');
    assert.ok(Core.stageWaveSpec(1, 4, wave).total > Core.stageWaveSpec(1, 2, wave).total);
  }

  for (let cycle = 1; cycle <= 20; cycle++) {
    for (let party = 1; party <= 4; party++) {
      for (let wave = 0; wave <= 2; wave++) {
        const spec = Core.stageWaveSpec(cycle, party, wave);
        assert.ok(spec.count >= 3 && spec.count <= 6);
        assert.ok(spec.respawnCap >= 7 && spec.respawnCap <= 12, 'replacement cap is capped at 12');
        assert.ok(spec.scheduled >= 0);
        assert.equal(spec.total, spec.count + spec.respawnCap + spec.scheduled);
        assert.ok(spec.total <= 32, 'fixed total stops at 32');
        if (cycle > 1) assert.ok(spec.total >= Core.stageWaveTotal(cycle - 1, party, wave), 'run ramp never falls');
        if (wave > 0) assert.ok(spec.total >= Core.stageWaveTotal(cycle, party, wave - 1), 'wave ramp never falls');
      }
    }
  }
  assert.ok(Core.stageWaveTotal(1, 1, 0) < Core.stageWaveTotal(4, 1, 0), 'cycle ramp adds enemies');
  assert.ok(Core.stageWaveTotal(4, 1, 0) < Core.stageWaveTotal(7, 1, 0), 'later cycles keep ramping');
  assert.equal(Core.stageWaveTotal(9, 4, 2), 32, 'late four-player final wave hits the total cap');
  assert.equal(Core.stageWaveRespawns(9, 4, 2), 12, 'late four-player final wave hits the replacement cap');
  assert.equal(Core.stageWaveRespawns(6, 4, 1), 12, 'cap reached before the final wave with a full party');
});

test('kills trigger replacement spawns up to the higher cap, then stop', () => {
  const { g, w } = harness({ cycle: 1 });
  w.spawnStageEnemies(0, 0);
  const spec = Core.stageWaveSpec(1, 1, 0);
  assert.equal(spec.respawnCap, 7);
  assert.ok(spec.respawnCap > 6, 'replacement cap is higher than the old cap of six');
  assert.equal(g.stageRespawnsLeft, 7);
  assert.equal(g.stageTotal, spec.count);
  assert.equal(w.enemies.length, spec.count);

  let replacements = 0;
  let guard = 0;
  while (w.enemies.length && guard++ < 100) {
    const dead = w.enemies.shift();
    const before = w.enemies.length;
    const left = g.stageRespawnsLeft;
    w.maybeRespawnStageFoe(dead);
    if (g.stageRespawnsLeft < left) {
      replacements++;
      assert.equal(w.enemies.length, before + 1, 'a kill spawns one replacement while quota remains');
      assert.ok(w.enemies.length <= Core.STAGE_LIVE_CAP, 'live cap holds');
    }
  }
  assert.equal(replacements, 7, 'every replacement in the raised cap is used');
  assert.equal(g.stageRespawnsLeft, 0);
  assert.equal(g.stageTotal, spec.count + spec.respawnCap);
  assert.equal(w.enemies.length, 0, 'wave stops spawning after the replacement quota is spent');
  const before = w.enemies.length;
  w.maybeRespawnStageFoe({ kind: 'melee' });
  assert.equal(w.enemies.length, before, 'no replacement after the cap');
  assert.equal(g.stageTotal, spec.count + spec.respawnCap);

  // A later wave uses its larger replacement cap (9 for solo cycle 1 final wave).
  w.spawnStageEnemies(0, 2);
  assert.equal(g.stageRespawnsLeft, 9);
  let wave2Reps = 0;
  guard = 0;
  while (w.enemies.length && guard++ < 100) {
    const dead = w.enemies.shift();
    const left = g.stageRespawnsLeft;
    w.maybeRespawnStageFoe(dead);
    if (g.stageRespawnsLeft < left) wave2Reps++;
  }
  assert.equal(wave2Reps, 9, 'final wave replacement cap ramps up');
  assert.equal(g.stageTotal, Core.stageWaveSpec(1, 1, 2).count + 9);
});

test('timed reinforcements arrive over the wave, respect the live cap and the fixed total ends the wave', () => {
  const { g, w } = harness({ cycle: 1 });
  w.spawnStageEnemies(0, 0);
  const spec = Core.stageWaveSpec(1, 1, 0);
  assert.equal(w.enemies.length, 3);
  assert.equal(g.stageScheduledLeft, spec.scheduled);
  assert.ok(spec.firstSpawn > 1, 'first reinforcement waits');

  w.updateStage(0.1);
  assert.equal(g.stageScheduledLeft, spec.scheduled, 'scheduled foes do not arrive at wave start');
  assert.equal(w.enemies.length, 3, 'opening group is not joined immediately');

  let ticks = 0;
  while (g.stageScheduledLeft === spec.scheduled && ticks++ < 300) w.updateStage(0.1);
  assert.ok(ticks > 1, 'first timed reinforcement waited for the clock');
  assert.equal(g.stageScheduledLeft, spec.scheduled - 1);
  assert.equal(w.enemies.length, 4);
  assert.equal(g.stageTotal, 4);

  const secondStart = ticks;
  while (g.stageScheduledLeft === spec.scheduled - 1 && ticks++ < 600) w.updateStage(0.1);
  assert.ok(ticks - secondStart > 5, 'second timed reinforcement is spaced out too');
  assert.equal(g.stageScheduledLeft, 0);
  assert.equal(w.enemies.length, 5);

  // Live cap: a sixth foe fills the arena, and a further scheduled spawn waits.
  g.stageScheduledLeft = 2;
  g.stageSpawnT = 0;
  w.stageSpawnTick(0.1);
  assert.equal(w.enemies.length, 6);
  assert.equal(g.stageScheduledLeft, 1);
  const totalAtCap = g.stageTotal;
  g.stageSpawnT = 0;
  w.stageSpawnTick(0.1);
  assert.equal(w.enemies.length, Core.STAGE_LIVE_CAP, 'scheduled spawns never exceed the live cap');
  assert.equal(g.stageScheduledLeft, 1, 'blocked scheduled spawn is kept, not lost');
  assert.equal(g.stageTotal, totalAtCap);
  w.enemies.pop();
  g.stageSpawnT = 0;
  w.stageSpawnTick(0.1);
  assert.equal(w.enemies.length, Core.STAGE_LIVE_CAP, 'blocked scheduled spawn fires when a slot opens');
  assert.equal(g.stageScheduledLeft, 0);
  assert.equal(g.stageTotal, totalAtCap + 1);

  // Guests and PvP never run scheduled stage spawns.
  for (const blocked of [{ netMode: 'guest' }, { pvp: true }]) {
    const h = harness(blocked);
    h.w.spawnStageEnemies(0, 0);
    const live = h.w.enemies.length;
    h.g.stageScheduledLeft = 2;
    h.g.stageSpawnT = 0;
    h.w.stageSpawnTick(0.1);
    assert.equal(h.w.enemies.length, live, 'scheduled spawn blocked for guest/PvP');
    assert.equal(h.g.stageScheduledLeft, 2);
  }

  // Full solo wave: kills spend the replacement quota, the clock spends the
  // scheduled quota, and the wave only ends after the fixed total is dead.
  const sim = harness({ cycle: 1 });
  sim.w.spawnStageEnemies(0, 0);
  let kills = 0, steps = 0;
  while (sim.g.state === 'playing' && steps++ < 3000) {
    while (sim.w.enemies.length) {
      sim.w.enemies.shift();
      kills++;
    }
    sim.w.updateStage(0.1);
  }
  assert.equal(sim.g.state, 'upgrade', 'wave clears into the boon choice');
  assert.equal(sim.ended.count, 1);
  assert.equal(kills, spec.total, 'every opening foe, replacement and scheduled foe is spent');
  assert.equal(sim.g.stageTotal, spec.total, 'stage total matches the fixed wave total');
  assert.equal(sim.g.stageScheduledLeft, 0);
  assert.equal(sim.g.stageRespawnsLeft, 0);
});

test('opening, scheduled and replacement spawns stay inside the arena, away from every player and apart', () => {
  const players = [{ name: 'HOST', x: 360, y: 520 }, { name: 'GUEST', x: 920, y: 520 }];
  const { g, w } = harness({ cycle: 1, players });
  const checkAll = () => {
    for (let i = 0; i < w.enemies.length; i++) {
      const a = w.enemies[i];
      assert.ok(Core.inArenaFloor(a.x, a.y, a.r, ARENA), 'spawn ' + i + ' inside the arena');
      for (const pl of players) {
        assert.ok(Math.hypot(a.x - pl.x, a.y - pl.y) >= 150 - 1e-6, 'spawn ' + i + ' clear of player ' + pl.name);
      }
      for (let j = 0; j < i; j++) {
        const b = w.enemies[j];
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r + 24 - 1e-6, 'spawns ' + i + '/' + j + ' do not overlap');
      }
    }
  };

  w.spawnStageEnemies(0, 0);
  assert.equal(w.enemies.length, 4, 'two-player opening group');
  checkAll();

  g.stageScheduledLeft = 5;
  g.stageSpawnT = 0;
  w.stageSpawnTick(0.1);
  g.stageSpawnT = 0;
  w.stageSpawnTick(0.1);
  assert.equal(w.enemies.length, 6, 'timed spawns fill the safe live cap');
  checkAll();

  w.enemies.shift();
  g.stageScheduledLeft = 0;
  g.stageSpawnT = 0;
  w.stageSpawnTick(0.1);
  assert.equal(w.enemies.length, 6, 'replacement fills the freed slot');
  checkAll();

  while (g.stageRespawnsLeft > 0) {
    w.enemies.shift();
    g.stageSpawnT = 0;
    w.stageSpawnTick(0.1);
    assert.equal(w.enemies.length, 6);
    checkAll();
  }
  w.enemies.shift();
  g.stageSpawnT = 0;
  w.stageSpawnTick(0.1);
  assert.equal(w.enemies.length, 5, 'no replacement after quotas are spent');
  checkAll();
});

test('the longer waves leave boss scaling, wave multipliers and difficulty/class rules unchanged', () => {
  const expected = [
    { hpMul: 1, dmgMul: 1, speedMul: 1, windupMul: 1, recoverMul: 1, gapMul: 1 },
    { hpMul: 1.24, dmgMul: 1.12, speedMul: 1.08, windupMul: 0.88, recoverMul: 0.92, gapMul: 0.85 },
    { hpMul: 1.46, dmgMul: 1.22, speedMul: 1.14, windupMul: 0.8, recoverMul: 0.86, gapMul: 0.74 }
  ];
  for (let wave = 0; wave <= 2; wave++) {
    for (const [cycle, party] of [[1, 1], [3, 2], [6, 4], [12, 4]]) {
      const spec = Core.stageWaveSpec(cycle, party, wave);
      for (const key of Object.keys(expected[wave])) {
        assert.equal(spec[key], expected[wave][key], key + ' stays tied only to wave ' + wave);
      }
    }
  }
  assert.equal(Core.stageWaveSpec.length, 4, 'wave spec takes cycle, party size, wave and boss index, never difficulty');
  assert.equal(Core.stageWaveTotal.length, 4, 'wave total takes cycle, party size, wave and boss index, never difficulty');
  assert.equal(/stageWave(?:Spec|Total|Opening|Respawns|Scheduled|SpawnGap)\([^)]*difficulty/i.test(game), false);
  assert.match(game, /const DIFFICULTIES = \[/);
  assert.match(game, /const CLASSES = \[/);
  assert.match(game, /function makeBoss\(index, partySize, cycle, partyPlayers, difficultyId\) \{/);
  assert.match(game, /const boonScaleFor = \(playerList\) => Core\.boonScaleFor\(playerList, UPGRADE_BY_ID, boonExtraPowerFor\);/);
  assert.match(game, /function beginBossFight\(index\) \{[\s\S]*?game\.stageScheduledLeft = 0;[\s\S]*?game\.stageRespawnsLeft = 0;/);
});
