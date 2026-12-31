'use strict';

// Third pre-boss enemy wave: capped spawns and respawns, safe placement,
// boon pick flow (first pick next wave, last pick wakes the boss), boss
// scaling for three boons in solo and multiplayer and later cycles.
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

test('three waves scale fairly for party size and later cycles with a capped respawn budget', () => {
  assert.equal(Core.STAGE_WAVES, 3);
  for (const wave of [0, 1, 2]) {
    for (let cycle = 1; cycle <= 9; cycle++) {
      for (let party = 1; party <= 4; party++) {
        const spec = Core.stageWaveSpec(cycle, party, wave);
        const respawns = Core.stageWaveRespawns(cycle, party, wave);
        assert.equal(spec.wave, wave);
        assert.ok(spec.count >= 3 && spec.count <= 6, 'opening group capped at six spots');
        assert.ok(spec.rangedCount >= 1 && spec.rangedCount <= spec.count - 1);
        assert.ok(respawns >= 7 && respawns <= spec.total - spec.count, 'respawns fit the wave total');
        assert.equal(spec.total, spec.count + respawns + spec.scheduled, 'fixed wave total');
        assert.ok(spec.total > spec.count && spec.total <= 32, 'finite wave total');
      }
    }
  }
  for (let party = 1; party <= 4; party++) {
    const a = Core.stageWaveSpec(1, party, 0), b = Core.stageWaveSpec(1, party, 1), c = Core.stageWaveSpec(1, party, 2);
    assert.ok(c.count >= b.count && b.count >= a.count);
    assert.ok(c.total > b.total && b.total > a.total, 'wave totals ramp across the stage');
    assert.ok(c.hpMul > b.hpMul && b.hpMul > a.hpMul);
    assert.ok(c.dmgMul > b.dmgMul && b.dmgMul > a.dmgMul);
    assert.ok(c.speedMul > b.speedMul && b.speedMul > a.speedMul);
    assert.ok(c.windupMul < b.windupMul && b.windupMul < a.windupMul);
    assert.ok(c.gapMul < b.gapMul && b.gapMul < a.gapMul);
    assert.ok(Core.stageWaveRespawns(1, party, 2) >= Core.stageWaveRespawns(1, party, 1));
  }
  // Later cycles (3+) keep the same three-wave structure and step up base pressure.
  const cyc1 = Core.stageWaveSpec(1, 1, 2), cyc3 = Core.stageWaveSpec(3, 1, 2), cyc6 = Core.stageWaveSpec(6, 1, 2);
  assert.equal(cyc3.count, cyc1.count, 'opening group only adds a foe from cycle 4');
  assert.equal(Core.stageWaveSpec(4, 1, 2).count, Math.min(6, cyc1.count + 1));
  assert.ok(cyc6.count >= cyc1.count && cyc6.count <= 6);
  assert.ok(cyc3.total > cyc1.total && cyc6.total > cyc3.total, 'fixed totals ramp across cycles');
  assert.equal(cyc3.hpMul, cyc1.hpMul, 'wave multipliers stay tied to the wave index');
  assert.ok(Core.stageWaveRespawns(3, 1, 0) > Core.stageWaveRespawns(1, 1, 0), 'later cycles add a replacement when below the cap');
  assert.ok(Core.stageWaveRespawns(6, 1, 1) > Core.stageWaveRespawns(3, 1, 1), 'the middle wave also gains a replacement later');
  assert.equal(Core.stageWaveRespawns(9, 4, 2), 13, 'the final wave hits the replacement cap');
  for (let wave = 0; wave <= 2; wave++) {
    assert.ok(Core.stageWaveSpec(4, 4, wave).count <= 6);
    assert.ok(Core.stageWaveSpec(9, 4, wave).total <= 32);
    assert.equal(Core.stageWaveSpec(4, 4, wave).wave, wave);
  }
});

test('third wave spawns safely inside the arena, away from every player and without overlap', () => {
  const players = [{ x: 360, y: 520 }, { x: 920, y: 520 }, { x: 640, y: 610 }, { x: 640, y: 330 }];
  const spec = Core.stageWaveSpec(1, 4, 2);
  assert.equal(spec.count, 6, 'four-player final wave fills all six spots');
  const radii = Array.from({ length: spec.count }, (_, i) => (i < spec.rangedCount ? 20 : 22));
  let seed = 0x5eed1234;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const pts = Core.placeStageSpawns({ arena: ARENA, players, radii, obstacles: [], minPlayerDist: 150, gap: 24, tries: 64, random });
  assert.equal(pts.length, spec.count, 'planner finds a full final wave');
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    assert.ok(Core.inArenaFloor(p.x, p.y, radii[i], ARENA), 'spawn ' + i + ' inside the arena');
    for (const pl of players) assert.ok(Math.hypot(p.x - pl.x, p.y - pl.y) > 120, 'spawn ' + i + ' away from every player');
    for (let j = i + 1; j < pts.length; j++) {
      assert.ok(Math.hypot(p.x - pts[j].x, p.y - pts[j].y) >= radii[i] + radii[j] + 24 - 1e-6, 'spawns ' + i + '/' + j + ' do not overlap');
    }
  }
  // The spawn function uses the wave 2 spec, stores wave index 2 and arms its respawn budget.
  const calls = [];
  const mk = load(['spawnStageEnemies'], {
    game: { cycle: 1, roundIndex: 1, stageWave: 0, stageTotal: 0, stageKilled: 0, stageRespawnsLeft: 0 },
    players: [{ x: 640, y: 600 }],
    planStageSpawns: (count) => Array.from({ length: count }, (_, i) => ({ x: 300 + i * 40, y: 400 })),
    stageEnemySpot: (i) => ({ x: 300 + i * 40, y: 400 }),
    rand: () => 0.5, clamp: Core.clamp,
    createEnemy: (kind, x, y, index, seed, wave) => { const e = { kind, x, y, wave }; calls.push(e); return e; }
  });
  mk.enemies = [];
  for (let wave = 0; wave <= 2; wave++) {
    calls.length = 0;
    mk.spawnStageEnemies(1, wave);
    const specW = Core.stageWaveSpec(1, 1, wave, 1);
    assert.equal(mk.enemies.length, specW.count, 'wave ' + wave + ' group size');
    assert.equal(mk.game.stageWave, wave);
    assert.equal(mk.game.stageTotal, specW.count);
    assert.equal(mk.game.stageRespawnsLeft, Core.stageWaveRespawns(1, 1, wave, 1));
    assert.equal(mk.game.stageScheduledLeft, specW.scheduled);
    assert.equal(mk.game.stageScheduledLeft + mk.game.stageRespawnsLeft, specW.scheduled + Core.stageWaveRespawns(1, 1, wave, 1), 'shared reserve armed');
    assert.ok(calls.every(e => e.wave === wave), 'every foe carries the wave index');
  }
  assert.match(game, /game\.stageWave = 0;\s*\n\s*spawnStageEnemies\(index, 0\);/);
  assert.match(game, /updateGuestSnapshot\(.*?\)|sg: \{ a: game\.stageActive \? 1 : 0, tot: game\.stageTotal, kil: game\.stageKilled, cl: r2\(game\.stageClearT\), wv: game\.stageWave \|\| 0 \},/);
});

test('first pick starts wave 2, second starts wave 3 and the last pick wakes the boss', () => {
  const seen = [], bosses = [];
  const g = { state: 'upgrade', stageWave: 0, stageActive: false, roundIndex: 4 };
  const flow = load(['resumeAfterWaveUpgrade'], {
    game: g,
    beginStageWave(w) { seen.push(w); g.stageWave = w; },
    beginBossFight(i) { bosses.push(i); }
  });
  flow.game.stageWave = 0;
  flow.resumeAfterWaveUpgrade();
  assert.deepEqual(seen, [1]);
  assert.equal(bosses.length, 0, 'boss stays asleep through wave 3');
  assert.equal(flow.game.state, 'playing');
  flow.game.stageWave = 1;
  flow.game.state = 'upgrade';
  flow.resumeAfterWaveUpgrade();
  assert.deepEqual(seen, [1, 2]);
  assert.equal(bosses.length, 0, 'boss stays asleep through wave 3');
  assert.equal(flow.game.state, 'playing');
  flow.game.stageWave = 2;
  flow.game.state = 'upgrade';
  flow.resumeAfterWaveUpgrade();
  assert.deepEqual(seen, [1, 2], 'no fourth wave');
  assert.deepEqual(bosses, [4], 'last pick wakes the boss');

  // beginStageWave clears any banner, shows touch controls, clamps the wave and notifies a co-op host.
  let spawns = [], snaps = 0, huds = 0, touch = [];
  const g2 = { roundIndex: 3, banner: { type: 'x' }, bannerQueue: [{}], stageActive: false, stageClearT: 5 };
  const bw = load(['beginStageWave'], {
    game: g2, net: { mode: 'host' }, hudCache: {},
    spawnStageEnemies(index, wave) { spawns.push([index, wave]); g2.stageWave = wave; },
    setTouchVisible(on) { touch.push(on); },
    syncHud() { huds++; }, hostSendSnapshot() { snaps++; }
  });
  bw.game.banner = { type: 'old' }; bw.game.bannerQueue = [{}, {}];
  bw.beginStageWave(2);
  assert.deepEqual(spawns, [[3, 2]]);
  assert.equal(bw.game.stageActive, true);
  assert.equal(bw.game.stageClearT, 0);
  assert.equal(bw.game.banner, null);
  assert.equal(bw.game.bannerQueue.length, 0);
  assert.equal(snaps, 1);
  assert.equal(huds, 1);
  assert.deepEqual(touch, [true], 'the new wave shows the touch controls again');
  bw.beginStageWave(99);
  assert.deepEqual(spawns[1], [3, 2], 'out-of-range wave clamps to the final wave');
  assert.match(game, /game\.stageWave = Math\.max\(0, Math\.min\(2, Math\.floor\(finiteOr\(sg\.wv, 0\)\)\)\);/);
  assert.match(game, /labels = \['WAVE I', 'WAVE II', 'WAVE III'\]/);
});

test('boss scaling counts all three wave boons in solo, co-op and later cycles', () => {
  const byId = { vigor: { power: 0.34 }, fury: { power: 0.20 }, wind: { power: 0.10 } };
  const none = Core.boonScaleFor([{ upgrades: [] }], byId);
  const one = Core.boonScaleFor([{ upgrades: ['wind'] }], byId);
  const two = Core.boonScaleFor([{ upgrades: ['wind', 'fury'] }], byId);
  const three = Core.boonScaleFor([{ upgrades: ['wind', 'fury', 'vigor'] }], byId);
  assert.equal(none.power, 0);
  assert.ok(Math.abs(three.power - 0.64) < 1e-12);
  assert.ok(three.power > two.power && two.power > one.power && one.power > none.power, 'each extra wave boon raises boss power');
  assert.ok(three.hpMul > two.hpMul && two.hpMul > one.hpMul && one.hpMul > none.hpMul);
  assert.ok(three.dmgMul > two.dmgMul && two.dmgMul > one.dmgMul && one.dmgMul > none.dmgMul);
  assert.ok(three.speedMul > two.speedMul && two.speedMul > one.speedMul && one.speedMul > none.speedMul);
  // Co-op averages each member's three picks, so an identical party has the same scale.
  const coop = Core.boonScaleFor([
    { upgrades: ['wind', 'fury', 'vigor'] },
    { upgrades: ['wind', 'fury', 'vigor'] }
  ], byId);
  assert.ok(Math.abs(coop.power - three.power) < 1e-12);
  assert.ok(Math.abs(coop.hpMul - three.hpMul) < 1e-12);
  // Three picks plus co-op scaling still grows on later cycles.
  const bossHp = (cycle, scale, party) => Math.round(1000 * 1.32 * Core.cycleHpMul(cycle) * scale.hpMul * (1 + 0.65 * (party - 1)));
  const solo1 = Core.boonScaleFor([{ upgrades: ['wind', 'fury', 'vigor'] }], byId);
  const solo2 = Core.boonScaleFor([{ upgrades: ['wind', 'fury', 'vigor', 'vigor'] }], byId);
  assert.ok(bossHp(2, solo1, 1) > bossHp(1, solo1, 1));
  assert.ok(bossHp(3, solo1, 1) > bossHp(2, solo1, 1));
  assert.ok(bossHp(1, solo2, 1) > bossHp(1, solo1, 1), 'extra boons keep scaling bosses on later runs');
  assert.ok(bossHp(1, three, 2) > bossHp(1, none, 2), 'co-op bosses scale with the party boons too');
  // Every saved wave pick is in the upgrade list read by makeBoss -> boonScaleFor.
  assert.match(game, /const boonScaleFor = \(playerList\) => Core\.boonScaleFor\(playerList, UPGRADE_BY_ID, boonExtraPowerFor\);/);
  assert.match(game, /const boonScale = boss\.boonScale \|\| boonScaleFor\(players\);/);
  assert.match(game, /function makeBoss\(index, partySize, cycle, partyPlayers, difficultyId\) \{/);
  assert.match(game, /boonScaleFor\(players\)/);
});
