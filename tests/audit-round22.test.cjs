'use strict';

// Audit round 22: wave growth, boss chase speed, arena-edge clamping and the
// class-only boon/synergy audit.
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
    else if (c === '}') {
      depth--;
      if (depth === 0) return game.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

test('round 22: each boss adds one foe per wave up to the 15 live / 32 total caps and never spawns past total', () => {
  assert.equal(Core.STAGE_LIVE_CAP_MAX, 15);
  assert.equal(Core.STAGE_WAVE_TOTAL_MAX, 32);
  assert.deepEqual(Array.from({ length: 10 }, (_, b) => Core.stageLiveCap(b)), [6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  assert.deepEqual(Array.from({ length: 10 }, (_, b) => Core.stageWaveSpec(1, 1, 0, b).total), [12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
  assert.equal(Core.stageWaveSpec(1, 1, 2, 9).total, 29, 'boss 10 solo final wave is 29, not 149');
  assert.equal(Core.stageWaveSpec(1, 1, 0, 9).respawnCap, 14, 'reserve grows by one per boss until the wave total is met');
  assert.equal(Core.stageWaveSpec(1, 1, 2, 9).respawnCap, 18, 'final wave reserve = total - opening');
  assert.equal(Core.stageWaveSpec(1, 1, 2, 9).scheduled, 2);
  for (const cycle of [1, 2, 3, 4, 6, 10]) {
    for (let party = 1; party <= 4; party++) {
      for (let wave = 0; wave <= 2; wave++) {
        const first = Core.stageWaveSpec(cycle, party, wave, 0).total;
        for (let b = 0; b < 10; b++) {
          const s = Core.stageWaveSpec(cycle, party, wave, b);
          assert.equal(s.total, Math.min(32, first + b), 'one foe per boss until the 32 cap');
          assert.ok(s.total <= 32, 'never above 32 total');
          assert.ok(s.count <= 15 && s.count <= s.liveCap, 'opening fits the 15 live cap');
          assert.equal(s.scheduled, s.total - s.count - s.respawnCap);
          assert.ok(s.respawnCap >= 0 && s.respawnCap <= s.total - s.count, 'reserve never pushes spawns past total');
          assert.ok(s.scheduled >= 0, 'timed reinforcements never negative');
          assert.equal(s.count + s.respawnCap + s.scheduled, s.total);
        }
      }
    }
  }
  // The old exponential formula broke the 32 cap and the 15-on-screen rule.
  assert.ok(Math.round(20 * Math.pow(1.25, 9)) > 32, 'old total exceeded 32');
  assert.ok(Core.stageLiveCap(9) <= 15, 'boss 10 live cap is 15');
});

test('round 22: the Worker mirror matches the corrected live cap, total and reserve rules', async () => {
  const T = require('../presence/worker.js').__test;
  assert.equal(T.waveSpec(1, 1, 0, 0).liveCap, 6);
  assert.equal(T.waveSpec(1, 1, 0, 9).liveCap, 15);
  for (const cycle of [1, 4, 10]) {
    for (const party of [1, 2, 4]) {
      for (let wave = 0; wave <= 2; wave++) {
        for (let b = 0; b < 10; b++) {
          const core = Core.stageWaveSpec(cycle, party, wave, b);
          const w = T.waveSpec(cycle, party, wave, b);
          assert.equal(w.total, core.total);
          assert.equal(w.count, core.count);
          assert.equal(w.respawns, core.respawnCap);
          assert.equal(w.scheduled, core.scheduled);
          assert.equal(w.liveCap, core.liveCap);
        }
      }
    }
  }
  assert.equal(T.waveSpec(1, 1, 2, 9).total, 29);
  assert.equal(T.waveSpec(1, 1, 2, 9).respawns, 18);
});

test('round 22: boss chase speed reads b.speedMul so order, cycle, boons and difficulty all apply once', () => {
  const ctx = { BOSS_SPEED_TUNE: 0.95, BOSS_TRANSFORM_SPEED_MUL: 1.06, bossTfActive: (b) => b.phase === 2 };
  vm.createContext(ctx);
  vm.runInContext(functionSource('idleBossSpeed'), ctx);
  const b = (over) => Object.assign({ speed: 100, speedMul: 0.95, diffMoveMul: 1, phase: 1, moveMul: 1 }, over || {});
  const base = ctx.idleBossSpeed(b());
  assert.equal(base, 95, 'base speed is speed × BOSS_SPEED_TUNE once');
  const near = (a, e, msg) => assert.ok(Math.abs(a - e) < 1e-9, msg + ': ' + a + ' vs ' + e);
  near(ctx.idleBossSpeed(b({ speedMul: 0.95 * 1.12 })), base * 1.12, 'Hard 1.12x applies once (no double difficulty)');
  near(ctx.idleBossSpeed(b({ speedMul: 0.95 * 0.9 })), base * 0.9, 'Easy 0.9x applies once');
  near(ctx.idleBossSpeed(b({ speedMul: 0.95 * (1 + 0.032 * 9) })), base * (1 + 0.032 * 9), 'boss 10 order step applies to chase');
  near(ctx.idleBossSpeed(b({ speedMul: 0.95 * 1.08 })), base * 1.08, 'cycle 2 speed step applies to chase');
  near(ctx.idleBossSpeed(b({ speedMul: 0.95 * 1.2 })), base * 1.2, 'boon speed scale applies to chase');
  near(ctx.idleBossSpeed(b({ phase: 2, speedMul: 0.95 })), base * 1.22 * 1.06, 'phase 2 still adds its 1.22 × 1.06');
  // Fallback for bare bosses with no stored speedMul keeps the tune and difficulty once.
  near(ctx.idleBossSpeed({ speed: 100, diffMoveMul: 1.12, phase: 1, moveMul: 1 }), 100 * 0.95 * 1.12, 'fallback difficulty');
  assert.match(functionSource('idleBossSpeed'), /b\.speedMul \|\| BOSS_SPEED_TUNE \* \(b\.diffMoveMul \|\| 1\)/);
  assert.match(game, /speedMul, pace: 1 \/ Math\.min\(2\.1, speedMul \* 1\.12\)/);
});

test('round 22: guest local movement stays inside the arena floor ellipse', () => {
  const ctx = {
    Core, ARENA, PLAYER_SPEED: 258,
    tuneNum: (k, d) => d,
    getMoveInput: () => ({ x: 1, y: 1 }),
    guestLocalPlaying: () => true,
    clamp: Core.clamp,
    setPlayerFacing() {}
  };
  vm.createContext(ctx);
  vm.runInContext(functionSource('guestCanMoveLocal') + '\n' + functionSource('guestMoveLocal'), ctx);
  const lp = { x: 640, y: 462, dashT: 0, dead: false, stats: { speed: 1 }, attack: null, moving: false, walkT: 0 };
  for (let i = 0; i < 600; i++) ctx.guestMoveLocal(lp, 1 / 60);
  assert.equal(Core.inArenaFloor(lp.x, lp.y, 22, ARENA), true, 'diagonal corner run stays on the ellipse');
  assert.ok(Core.arenaFloorNorm(lp.x, lp.y, 22, ARENA) <= 1 + 1e-9, 'floor norm <= 1');
  // The old rectangular clamp allowed this corner, which is outside the ellipse.
  assert.equal(Core.inArenaFloor(ARENA.cx + ARENA.rx - 22, ARENA.cy + ARENA.ry - 22, 22, ARENA), false);
  // The shared clamp helper itself always returns a point strictly inside.
  for (const [x, y] of [[1e9, 1e9], [ARENA.cx + ARENA.rx, ARENA.cy], [ARENA.cx + 500, ARENA.cy + 200]]) {
    const pt = Core.clampToArenaFloor(x, y, 22, ARENA);
    assert.equal(pt.hit, true);
    assert.equal(Core.inArenaFloor(pt.x, pt.y, 22, ARENA), true, 'clamped ' + x + ',' + y + ' is strictly inside');
  }
  // Opposite corner too.
  lp.x = 100; lp.y = 300;
  for (let i = 0; i < 600; i++) ctx.guestMoveLocal(lp, 1 / 60);
  assert.equal(Core.inArenaFloor(lp.x, lp.y, 22, ARENA), true);
  assert.match(functionSource('guestMoveLocal'), /Core\.clampToArenaFloor\(lp\.x \+ mv\.x \* sp \* dt, lp\.y \+ mv\.y \* sp \* dt, 22, ARENA\)/);
});

test('round 22: synced player motion clamps hostile out-of-arena snapshots to the floor ellipse', () => {
  const ctx = {
    Core, ARENA, W: 1280, H: 720, clamp: Core.clamp,
    finiteOr: (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb)
  };
  vm.createContext(ctx);
  vm.runInContext(functionSource('snapFallback') + '\n' + functionSource('applySnapPlayerMotion'), ctx);
  const p = { x: 640, y: 462, hp: 80, maxHp: 100 };
  ctx.applySnapPlayerMotion(p, { x: 1e9, y: -5, hp: NaN, mhp: 0, aa: Infinity, ax: NaN, ay: '3', fx: NaN, dt: Infinity, dc: -4 });
  assert.equal(Core.inArenaFloor(p.x, p.y, 22, ARENA), true, 'far snapshot corner is clamped to the ellipse');
  assert.ok(Number.isFinite(p.hp) && p.hp === 80);
  assert.equal(p.maxHp, 1);
  assert.match(functionSource('applySnapPlayerMotion'), /Core\.clampToArenaFloor\(sx, sy, 22, ARENA\)/);
});

test('round 22: all ten element runes are offered to every class; passive Arts and five named synergies are class-exclusive by design', () => {
  const classes = ['halvar', 'astrid', 'sigrun', 'bjorn'];
  const elementIds = Array.from(Core.ELEMENT_BOON_IDS);
  assert.equal(elementIds.length, 10);
  const poolFor = (cls) => Core.BOON_POOLS[cls].own.map(e => e[0]).concat(Core.BOON_POOLS[cls].common);
  for (const cls of classes) {
    const pool = poolFor(cls);
    for (const id of elementIds) assert.ok(pool.includes(id), cls + ' pool has element ' + id);
  }
  assert.equal(Core.PASSIVE_BOON_IDS.length, 8, 'two passive Arts per class');
  for (const cls of classes) {
    const own = Core.classArtIds(cls);
    assert.equal(own.length, 2);
    const other = classes.filter(c => c !== cls).flatMap(c => Core.classArtIds(c));
    for (const id of own) assert.ok(!other.includes(id), 'passive ' + id + ' belongs only to ' + cls);
  }
  // Named synergies that require a single-class Temper cannot be built by the other three classes.
  const singleClassTemper = {
    sweep: 'halvar', pierce: 'astrid', counter: 'bjorn', stagger: 'sigrun', parry: 'halvar'
  };
  for (const [id, owner] of Object.entries(singleClassTemper)) {
    const holders = classes.filter(cls => poolFor(cls).includes(id));
    assert.deepEqual(holders, [owner], id + ' Temper is offered only to ' + owner);
  }
  // Elements are data-driven stats shared by every class, with no class check in the element boon defs.
  for (const id of elementIds) {
    const def = Core.elementBoonDef(id);
    assert.ok(def, 'element def ' + id);
    assert.equal(/classId|class|weapon/.test(String(def.apply) + String(def.desc)), false, id + ' effect is class-agnostic');
  }
});
