'use strict';

// Longer non-boss waves: every wave adds one opening foe and one respawn
// against the previous tuning, while the six-slot spawn cap, six-respawn cap,
// safe placement, three boon choices and boss scaling all stay in place.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const ARENA = { cx: 640, cy: 462, rx: 560, ry: 224 };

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
function sliceBetween(text, start, end) {
  const i = text.indexOf(start);
  assert.ok(i >= 0, 'missing start: ' + start);
  const j = text.indexOf(end, i + start.length);
  assert.ok(j > i, 'missing end: ' + end);
  return text.slice(i, j);
}

// Previous tuning before this change: three base enemies and three base respawns.
function oldCount(cycle, party, wave) {
  const cyc = Math.max(1, Number(cycle) || 1), nP = Math.max(1, Number(party) || 1);
  const base = Math.min(6, 3 + (nP >= 2 ? 1 : 0) + (nP >= 4 ? 1 : 0) + (cyc >= 3 ? 1 : 0));
  return Math.min(6, base + Core.stageWaveIndex(wave));
}
function oldRespawns(cycle, party, wave) {
  const cyc = Math.max(1, Number(cycle) || 1), nP = Math.max(1, Number(party) || 1);
  const step = Core.stageWaveIndex(wave);
  const extra = (step >= 1 ? 1 : 0) + (step >= 2 ? 1 : 0) + (nP >= 2 ? 1 : 0) + (cyc >= 3 ? 1 : 0);
  return Math.min(6, 3 + extra);
}

test('every solo wave uses a higher fixed total, staged arrivals and a higher replacement cap', () => {
  const totals = [];
  for (let wave = 0; wave <= 2; wave++) {
    const spec = Core.stageWaveSpec(1, 1, wave);
    const respawns = Core.stageWaveRespawns(1, 1, wave);
    assert.equal(spec.count, 3 + wave, 'opening group keeps the six-slot safe start');
    assert.equal(respawns, 7 + wave, 'wave ' + wave + ' replacement quota rises');
    assert.equal(spec.total, 12 + wave * 4, 'wave ' + wave + ' fixed total');
    assert.equal(spec.scheduled, spec.total - spec.count - respawns, 'rest of the fixed total arrives on the wave clock');
    assert.equal(spec.total, spec.count + respawns + spec.scheduled);
    assert.equal(spec.respawnCap, respawns);
    assert.ok(spec.scheduled >= 2, 'timed reinforcements spread the wave past its opening');
    assert.ok(respawns > oldRespawns(1, 1, wave) && spec.total > oldCount(1, 1, wave) + oldRespawns(1, 1, wave),
      'wave ' + wave + ' is longer than the older tuning');
    totals.push(spec.total);
  }
  assert.deepEqual(totals, [12, 16, 20], 'solo wave totals ramp [12, 16, 20]');
  assert.deepEqual([0, 1, 2].map(w => Core.stageWaveRespawns(1, 1, w)), [7, 8, 9]);

  // All party sizes and cycles stay above the older tuning and under the new finite caps.
  for (let cycle = 1; cycle <= 12; cycle++) {
    for (let party = 1; party <= 4; party++) {
      for (let wave = 0; wave <= 2; wave++) {
        const spec = Core.stageWaveSpec(cycle, party, wave);
        const respawns = Core.stageWaveRespawns(cycle, party, wave);
        assert.ok(spec.total > oldCount(cycle, party, wave) + oldRespawns(cycle, party, wave), 'fixed total beats older tuning');
        assert.ok(spec.count >= 3 && spec.count <= 6);
        assert.ok(respawns >= 7 && respawns <= 12);
        assert.ok(spec.total >= spec.count + respawns && spec.total <= 32, 'wave ends under the fixed total cap');
        assert.equal(spec.total, spec.count + respawns + spec.scheduled);
        assert.equal(spec.respawnCap, respawns);
      }
    }
  }
  // Full party and late cycle sit on the new caps.
  assert.equal(Core.stageWaveSpec(9, 4, 2).total, 32);
  assert.equal(Core.stageWaveSpec(9, 4, 2).count, 6);
  assert.equal(Core.stageWaveRespawns(9, 4, 2), 12);
});

test('a full new wave spends every opening foe, timed reinforcement and replacement then ends, for all three waves', () => {
  const calls = [];
  let spawned = 0;
  const g = { cycle: 1, roundIndex: 1, stageWave: 0, stageTotal: 0, stageKilled: 0, stageRespawnsLeft: 0, state: 'playing', stageActive: true };
  const players = [{ x: 640, y: 600 }];
  const ctx = {
    console, Core, game: g, players, enemies: [], net: { mode: 'solo', pvp: false },
    ARENA, IB: { ENV: { stormstones: [] } }, ENEMY_BASE: { melee: { r: 22 }, ranged: { r: 20 } },
    clamp: Core.clamp, tuneNum: (k, d) => d, ENEMY_SPAWN_T: .55, GYS: .62,
    STAGE_FOE_SRC: { cat: 'enemies', key: 'stage', name: 'STAGE FOES', color: '#c65a3a' },
    rand: () => 0.5, addFloating() {},
    createEnemy: (kind, x, y, index, seed, wave) => { spawned++; return { kind, x, y, wave, r: kind === 'ranged' ? 20 : 22 }; }
  };
  vm.createContext(ctx);
  const region = sliceBetween(game, 'function stageEnemySpot(i) {', 'function updateStage(dt) {');
  vm.runInContext('var enemies = [], projectiles = [];\n' + region + '\nglobalThis.__wave = { spawnStageEnemies, spawnStageReplacement, maybeRespawnStageFoe, stageSpawnTick, spawnStageScheduledFoe, get enemies() { return enemies; }, set enemies(v) { enemies = v; } };', ctx);
  const mk = ctx.__wave;
  ctx.planStageSpawns = (count) => Array.from({ length: count }, (_, i) => ({ x: 300 + i * 40, y: 400 }));
  mk.enemies = [];
  for (let wave = 0; wave <= 2; wave++) {
    spawned = 0; calls.length = 0;
    mk.spawnStageEnemies(1, wave);
    const spec = Core.stageWaveSpec(1, 1, wave, 1);
    assert.equal(mk.enemies.length, spec.count);
    assert.equal(g.stageRespawnsLeft, spec.respawnCap);
    assert.equal(g.stageScheduledLeft, spec.scheduled);
    assert.equal(g.stageTotal, spec.count);
    let killed = 0, guard = 0;
    while (mk.enemies.length > 0 || g.stageScheduledLeft > 0 || g.stageRespawnsLeft > 0) {
      assert.ok(guard++ < 2000, 'wave ' + wave + ' terminates');
      mk.stageSpawnTick(0.1);
      if (!mk.enemies.length) continue;
      const e = mk.enemies.shift();
      killed++;
      mk.maybeRespawnStageFoe(e);
      assert.ok(mk.enemies.length <= Core.stageLiveCap(1), 'live arena cap holds');
    }
    assert.equal(killed, spec.total, 'wave ' + wave + ' spends its full fixed total');
    assert.equal(killed, spec.total);
    assert.equal(spawned, killed);
    assert.equal(g.stageRespawnsLeft, 0, 'replacement quota is spent, so the wave ends');
    assert.equal(g.stageScheduledLeft, 0, 'scheduled reinforcements are spent');
    assert.equal(g.stageTotal, killed);
    assert.equal(mk.enemies.length, 0);
  }
});

test('full six-foe waves and replacement spawns stay inside the arena, away from all players and apart', () => {
  const players = [{ x: 360, y: 520 }, { x: 920, y: 520 }, { x: 640, y: 610 }, { x: 640, y: 330 }];
  let seed = 0x51a7c0de;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const check = (pts, radii, blockers) => {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      assert.ok(Core.inArenaFloor(p.x, p.y, radii[i], ARENA), 'spawn ' + i + ' inside arena');
      for (const pl of players) assert.ok(Math.hypot(p.x - pl.x, p.y - pl.y) >= 150 - 1e-6, 'spawn ' + i + ' clear of every player');
      for (let j = 0; j < i; j++) {
        assert.ok(Math.hypot(p.x - pts[j].x, p.y - pts[j].y) >= radii[i] + radii[j] + 24 - 1e-6, 'opening spawns apart');
      }
      for (const b of blockers || []) {
        assert.ok(Math.hypot(p.x - b.x, p.y - b.y) >= radii[i] + b.r + 24 - 1e-6, 'replacement clear of live enemies');
      }
    }
  };
  for (let wave = 0; wave <= 2; wave++) {
    const spec = Core.stageWaveSpec(1, 4, wave);
    const radii = Array.from({ length: spec.count }, (_, i) => (i < spec.rangedCount ? 20 : 22));
    const pts = Core.placeStageSpawns({ arena: ARENA, players, radii, obstacles: [], minPlayerDist: 150, gap: 24, tries: 64, random });
    assert.equal(pts.length, spec.count, 'planner finds the whole wave ' + wave + ' group');
    check(pts, radii);
  }
  // A replacement spawns with five live foes already on the floor.
  const live = Core.placeStageSpawns({ arena: ARENA, players, radii: [22, 22, 22, 22, 22], obstacles: [], minPlayerDist: 150, gap: 24, tries: 64, random });
  assert.equal(live.length, 5);
  const blockers = live.map((p) => ({ x: p.x, y: p.y, r: 22 }));
  const rep = Core.placeStageSpawns({ arena: ARENA, players, radii: [22], blockers: blockers, minPlayerDist: 150, gap: 24, tries: 64, random });
  assert.equal(rep.length, 1);
  check(rep, [22], blockers);
});

test('three boon choices and boss scaling stay in step with the longer waves', () => {
  assert.equal(Core.STAGE_WAVES, 3, 'still three waves and therefore three wave boons');
  for (const wave of [0, 1, 2]) {
    const spec = Core.stageWaveSpec(1, 1, wave);
    const respawns = Core.stageWaveRespawns(1, 1, wave);
    assert.ok(spec.count + respawns > 0);
  }
  const byId = { vigor: { power: 0.34 }, fury: { power: 0.20 }, wind: { power: 0.10 } };
  const none = Core.boonScaleFor([{ upgrades: [] }], byId);
  const three = Core.boonScaleFor([{ upgrades: ['wind', 'fury', 'vigor'] }], byId);
  assert.ok(three.hpMul > none.hpMul && three.dmgMul > none.dmgMul && three.speedMul > none.speedMul,
    'all three wave boons raise boss health, damage and speed');
  const coopThree = Core.boonScaleFor([
    { upgrades: ['wind', 'fury', 'vigor'] },
    { upgrades: ['wind', 'fury', 'vigor'] }
  ], byId);
  assert.ok(Math.abs(coopThree.hpMul - three.hpMul) < 1e-12, 'co-op boss scaling averages the same three wave boons');
  assert.match(game, /const boonScaleFor = \(playerList\) => Core\.boonScaleFor\(playerList, UPGRADE_BY_ID, boonExtraPowerFor\);/);
  assert.match(game, /function makeBoss\(index, partySize, cycle, partyPlayers, difficultyId\) \{[\s\S]*?const scale = boonScaleFor\(partyPlayers \|\| players \|\| \[\]\);/);
  assert.match(game, /labels = \['WAVE I', 'WAVE II', 'WAVE III'\]/);
  assert.match(game, /if \(cur \+ 1 < Core\.STAGE_WAVES\) beginStageWave\(cur \+ 1\);\n\s*else beginBossFight\(game\.roundIndex\);/);
});
