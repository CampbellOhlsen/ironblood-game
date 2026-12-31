'use strict';

// Fix turn A/B/C:
// A. regular hits never cancel or stop a running boss attack (slams, breath,
//    projectiles, charges, expanding rings) while damage and hit flash land.
// B. replacement foes are fed by the wave's normal spawn gap, including when
//    the player kills one foe at a time.
// C. one shared 0.85 fighter scale covers sprites, hit radii, reach, projectiles,
//    slams, breath, rings and every ground marker.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const core = fs.readFileSync(path.join(root, 'js/core.js'), 'utf8');
const art = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const sprites = fs.readFileSync(path.join(root, 'js/sprites.js'), 'utf8');
const enemyart = fs.readFileSync(path.join(root, 'js/enemyart.js'), 'utf8');
const ARENA = { cx: 640, cy: 462, rx: 560, ry: 224 };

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
    else if (c === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function load(names, extra) {
  const ctx = Object.assign({ console, Math, FIGHTER_SCALE: 0.85 }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

function sliceBetween(text, start, end) {
  const i = text.indexOf(start);
  assert.ok(i >= 0, 'missing start: ' + start);
  const j = text.indexOf(end, i + start.length);
  assert.ok(j > i, 'missing end: ' + end);
  return text.slice(i, j);
}

test('A: regular hits never freeze, stagger or cancel a running boss attack; damage and flash stay', () => {
  // No boss attack path cancels telegraphs any more: the dead helper is gone.
  // Hits, status effects and surges.
  assert.doesNotMatch(game, /cancelBossTelegraphs/, 'dead telegraph-cancel helper removed');
  assert.match(functionSource('bossElementFrame', game), /stop: false/);
  assert.match(functionSource('updateBoss', game), /const step = BOSS_STATE_STEPS\[b\.state\];/);
  assert.doesNotMatch(functionSource('updateBoss', game), /cancelBossTelegraphs|b\.state = 'idle'/);
  // All five attack families keep their own state/telegraph flow: cast events
  // (slams, breath, projectiles, expanding rings) and the dash state (charges).
  for (const fn of ['fafnirBreathStart', 'vargrBreath', 'skarnQuake', 'skarnCharge', 'skarnSlam', 'syldrNova', 'syldrRingstorm', 'ironRings', 'ironCharge']) {
    const src = functionSource(fn, game);
    assert.doesNotMatch(src, /cancelBossTelegraphs|telegraphs\s*=\s*\[\]|b\.state\s*=\s*'idle'/, fn + ' does not cancel itself');
  }
  // Boss hit paths write damage and flash only, never attack state, cast timer,
  // breath timer, dash state or pending events.
  const melee = functionSource('hitBossWithMelee', game);
  assert.match(melee, /b\.hp = Math\.max\(0, b\.hp - dmg\)/);
  assert.match(melee, /b\.flashT = bossHitFlash\(cg\)/);
  assert.doesNotMatch(melee, /b\.(state|castT|events|breathT|dashT|recover)\s*=(?!=)/);
  const passive = functionSource('passiveDamageBoss', game);
  assert.match(passive, /b\.hp = Math\.max\(0, b\.hp - finalDmg\)/);
  assert.match(passive, /b\.flashT = Math\.max\(b\.flashT \|\| 0, \.09\)/);
  assert.doesNotMatch(passive, /b\.(state|castT|events|breathT|dashT|recover)\s*=(?!=)/);

  // Freeze on a boss is a no-op, while a regular foe still freezes and loses its attack.
  const frozenTg = { dead: false };
  const frozen = { x: 100, y: 100, attackTg: frozenTg, state: 'wind', stateT: .2, moving: true };
  const foeCtx = load(['applyFreeze'], {
    sparkBurst() {}, addFloating() {}
  });
  foeCtx.applyFreeze({}, frozen, true);
  assert.equal(frozen.freezeT, undefined);
  assert.equal(frozen.attackTg.dead, false);
  assert.equal(frozen.state, 'wind');
  foeCtx.applyFreeze({}, frozen, false);
  assert.equal(frozen.freezeT, .6);
  assert.equal(frozenTg.dead, true);
  assert.equal(frozen.attackTg, null);
  assert.equal(frozen.state, 'idle');

  // Surge stagger on a boss is a no-op; regular foes are still staggered.
  const foo = [];
  const staggerCtx = load(['staggerSurgeFoe'], { staggerFoe: (t, d) => foo.push([t, d]) });
  const boss = { x: 1, y: 2, freezeT: 0, key: 'skarn' };
  staggerCtx.staggerSurgeFoe({ t: boss, boss: true }, .8);
  assert.ok(!(boss.freezeT > 0));
  assert.equal(foo.length, 0);
  const enemy = {};
  staggerCtx.staggerSurgeFoe({ t: enemy, boss: false }, .8);
  assert.deepEqual(foo, [[enemy, .8]]);

  // A frozen or staggered boss with a running cast keeps stepping the attack.
  const stepped = [];
  const runCtx = load(['updateBoss', 'bossElementFrame'], {
    BOSS_STATE_STEPS: { cast: (b, dt) => stepped.push(['cast', b.castT, dt]) },
    tickBossTimers() {}, tickBossStatusTimers() {}, tickBossBurn: () => false,
    bossActionSlow: () => 1, checkPhase() {}, setBossFace() {}, tuneNum: (k, d) => d,
    stepPushVelocity() {}, bossArenaMargin: () => 60, updateBossBreath() {},
    tryStartPendingRage: () => false
  });
  const caster = { state: 'cast', castT: .4, castDur: 1.2, events: [{ t: .6 }], hp: 500, maxHp: 500, freezeT: 1, x: 0, y: 0, pushX: 0, pushY: 0 };
  runCtx.updateBoss(caster, .1);
  assert.equal(caster.state, 'cast', 'cast state stays running');
  assert.equal(caster.events.length, 1, 'pending slam/breath/projectile/ring events stay queued');
  assert.ok(stepped.length === 1, 'the running attack step still advances while hit');
});

function waveHarness(opts) {
  const o = opts || {};
  const g = {
    time: 0, state: 'playing', stageActive: true, cycle: o.cycle || 1, roundIndex: o.index || 0,
    arena: o.arena || 0, stageWave: 0, stageTotal: 0, stageKilled: 0, stageRespawnsLeft: 0,
    stageScheduledLeft: 0, stageSpawnT: 0, stageSpawnSeq: 0
  };
  const players = o.players || [{ name: 'HOST', x: 640, y: 600 }];
  const ended = { count: 0 };
  const ctx = { FIGHTER_SCALE: 0.85,
    console, Core, game: g, players, ended,
    net: { mode: o.netMode || 'solo', pvp: !!o.pvp, guest: false },
    ARENA, IB: { ENV: { stormstones: [] } },
    ENEMY_BASE: { melee: { r: 22 }, ranged: { r: 20 } },
    clamp: Core.clamp, tuneNum: (k, d) => d, ENEMY_SPAWN_T: .55, GYS: .62,
    STAGE_FOE_SRC: { cat: 'enemies', key: 'stage', name: 'STAGE FOES', color: '#c65a3a' },
    rand: (a, b) => (a + b) / 2, addFloating() {},
    beginWaveUpgradePhase() { ended.count++; g.state = 'upgrade'; },
    createEnemy(kind, x, y, index, seed, wave) {
      return { kind, x, y, index, wave, r: kind === 'ranged' ? 20 : 22, hp: 10, maxHp: 10,
        setIndex: index, spawnT: 0, cd: 0, gapMul: 1, state: 'idle', stateT: 0,
        staggerT: 0, moving: false, flashT: 0, seed: .5, faceX: 1, orbit: 1 };
    }
  };
  vm.createContext(ctx);
  const region = sliceBetween(game, 'function stageEnemySpot(i) {', 'function updateStage(dt) {');
  const update = sliceBetween(game, 'function updateStage(dt) {', '/* Start one pre-boss wave');
  vm.runInContext('var enemies = [], projectiles = [], telegraphs = [], rings = [];\n' + region + '\n' + update +
    '\nglobalThis.__w = { spawnStageEnemies, spawnStageScheduledFoe, stageSpawnTick, stageWavePending, updateStage, stageSpawnGapNow, get enemies() { return enemies; }, set enemies(v) { enemies = v; } };', ctx);
  return { ctx, g, players, ended, w: ctx.__w };
}

test('B: killing foes one at a time still respawns at the wave normal gap until the quota is spent', () => {
  const h = waveHarness({ cycle: 1 });
  const { g, w } = h;
  w.spawnStageEnemies(0, 0);
  const spec = Core.stageWaveSpec(1, 1, 0);
  const gap = w.stageSpawnGapNow();
  assert.ok(spec.respawnCap > 0);
  assert.equal(g.stageRespawnsLeft, spec.respawnCap);
  // Isolate the replacement pool from the timed reinforcement pool.
  g.stageScheduledLeft = 0;
  w.enemies = [];
  g.stageSpawnT = gap;
  assert.equal(w.stageWavePending(), true, 'replacements still pending after the arena is cleared');

  const dt = 0.01;
  const spawnTimes = [];
  let time = 0, guard = 0;
  while (g.stageRespawnsLeft > 0 && guard++ < 5000) {
    time += dt;
    w.stageSpawnTick(dt);
    while (w.enemies.length > 0) {
      // Kill one foe at a time, immediately after it spawns.
      spawnTimes.push(time);
      w.enemies.shift();
      assert.equal(w.stageWavePending(), g.stageRespawnsLeft > 0, 'pending tracks the remaining replacement quota');
    }
  }
  assert.equal(spawnTimes.length, spec.respawnCap, 'every replacement in the cap is used');
  assert.equal(g.stageRespawnsLeft, 0);
  assert.equal(w.enemies.length, 0);
  assert.equal(w.stageWavePending(), false, 'wave can clear once all quotas are spent');
  assert.ok(spawnTimes[0] >= gap - 1e-9 && spawnTimes[0] <= gap + dt + 1e-9, 'first replacement arrives after the normal gap');
  for (let i = 1; i < spawnTimes.length; i++) {
    const delta = spawnTimes[i] - spawnTimes[i - 1];
    assert.ok(Math.abs(delta - gap) <= dt + 1e-9, 'spawn ' + i + ' keeps the normal wave gap (' + delta.toFixed(3) + ' vs ' + gap.toFixed(3) + ')');
  }
  // A kill itself no longer spawns an instant replacement: killEnemy only
  // counts the kill and leaves the timed quota to stageSpawnTick.
  assert.doesNotMatch(functionSource('killEnemy', game), /maybeRespawnStageFoe/);
  assert.match(functionSource('stageSpawnTick', game), /spawnStageScheduledFoe\(\);/);
});

test('C: one shared 0.85 scale covers sprites, hit radii, reach, projectiles, slams, breath, rings and markers', () => {
  assert.equal(Core.FIGHTER_SCALE, 0.85);
  assert.ok(Math.abs(Core.PLAYER_MID_Y - 64 * 0.85) < 1e-9);
  assert.equal(Core.playerMidPoint(100, 200).y, 200 - Core.PLAYER_MID_Y);
  assert.match(core, /const FIGHTER_SCALE = 0\.85;/);
  assert.match(core, /const PLAYER_MID_Y = 64 \* FIGHTER_SCALE;/);

  // Sprites and enemy art draw at the shared factor.
  assert.match(sprites, /var FS = \(IB\.Core && IB\.Core\.FIGHTER_SCALE\) \|\| 0\.85;/);
  assert.match(functionSource('drawPlayer', sprites), /c\.scale\(FS, FS\);/);
  assert.match(functionSource('drawBoss', sprites), /c\.scale\(FS, FS\);/);
  assert.match(enemyart, /const FS = \(IB\.Core && IB\.Core\.FIGHTER_SCALE\) \|\| 0\.85;/);
  assert.match(functionSource('drawEnemy', enemyart), /c\.scale\(FS, FS\);/);
  assert.match(functionSource('drawDeathFrame', enemyart), /c\.scale\(FS, FS\);/);
  assert.match(functionSource('drawPickup', enemyart), /c\.scale\(pkSize \* FS, pkSize \* FS\);/);
  assert.match(art, /const FS = \(IB\.Core && IB\.Core\.FIGHTER_SCALE\) \|\| 0\.85;/);
  assert.match(functionSource('blockArcGeometry', art), /\* FS \* 10\) \/ 10/);
  assert.match(functionSource('drawBossShadow', art), /\) \* FS\) \* bShSz/);
  assert.match(functionSource('drawPassiveZoneElements', art), /r \+ 16 \* FS : 76 \* FS/);
  assert.match(functionSource('drawBossAura', art), /Math\.sin\(t \* 5\) \* 7 \* FS/);
  assert.match(functionSource('drawBossFlash', art), /124\) \* FS/);

  // Core game numbers: bodies, enemy radii, weapon reach, projectiles,
  // slams/breath/rings/telegraphs/patches and passive zone.
  assert.match(functionSource('createPlayer', game), /r: 20 \* FIGHTER_SCALE,/);
  const stats = functionSource('enemyStatsFor', game);
  assert.match(stats, /r: base\.r \* FIGHTER_SCALE, meleeR: opt\.meleeR \* FIGHTER_SCALE/);
  assert.match(stats, /rangeMin: opt\.rangeMin \* FIGHTER_SCALE, rangeMax: opt\.rangeMax \* FIGHTER_SCALE/);
  assert.match(stats, /shotRange: opt\.shotRange \* FIGHTER_SCALE/);
  const shape = functionSource('attackShapeRange', game);
  assert.match(shape, /out\.range = cfg\.range \* st\.range \* area \* FIGHTER_SCALE;/);
  assert.match(shape, /out\.width = cfg\.width \* st\.arc \* area \* FIGHTER_SCALE;/);
  assert.match(functionSource('attackStats', game), /lunge: cfg\.lunge \* FIGHTER_SCALE/);
  assert.match(functionSource('makeEmber', game), /r: 12 \* FIGHTER_SCALE/);
  assert.match(functionSource('enemyFireShot', game), /r: 9 \* FIGHTER_SCALE/);
  assert.match(functionSource('makeBoss', game), /\['radius', 'auraR', 'shadowR', 'flashR', 'flashY', 'top', 'mouthY'\]/);
  assert.match(functionSource('makeBoss', game), /sizeDef\[k\] = sizeDef\[k\] \* FIGHTER_SCALE/);
  assert.match(functionSource('makeBoss', game), /breathLen: 440 \* FIGHTER_SCALE, breathHalf: \.36 \* FIGHTER_SCALE/);
  assert.match(functionSource('makeBoss', game), /dashHitR: 84 \* FIGHTER_SCALE/);
  assert.match(functionSource('fafnirBreathStart', game), /len = \(b\.phase === 2 \? 500 : 440\)/);
  assert.match(functionSource('fafnirBreathStart', game), /b\.breathHalf = half \* FIGHTER_SCALE; b\.breathLen = len \* FIGHTER_SCALE/);
  assert.match(functionSource('vargrBreath', game), /b\.breathHalf = half \* FIGHTER_SCALE; b\.breathLen = len \* FIGHTER_SCALE/);
  const telegraph = functionSource('addTelegraph', game);
  assert.match(telegraph, /if \(tg\.shape === 'circle'\) tg\.r \*= FIGHTER_SCALE;/);
  assert.match(telegraph, /tg\.length \*= FIGHTER_SCALE; tg\.half \*= FIGHTER_SCALE;/);
  const ring = functionSource('addRing', game);
  assert.match(ring, /thickness: thickness \* FIGHTER_SCALE/);
  assert.match(ring, /maxR: \(maxR \|\| 360\) \* FIGHTER_SCALE, bound: \(bound \|\| 0\) \* FIGHTER_SCALE/);
  assert.match(functionSource('addElementPatch', game), /r: r \* FIGHTER_SCALE/);
  assert.match(functionSource('applyPassiveBoons', game), /if \(ps\.radius\) ps\.radius \*= FIGHTER_SCALE;/);
  assert.match(functionSource('applyPassiveBoons', game), /if \(ps\.range\) ps\.range \*= FIGHTER_SCALE;/);
  assert.match(game, /PASSIVE_HIT_R = 16 \* FIGHTER_SCALE, PASSIVE_DRAW_LIFT = 52 \* FIGHTER_SCALE/);
  assert.match(functionSource('collectPickup', game), />= 46 \* FIGHTER_SCALE/);
  assert.match(functionSource('enemyStartMelee', game), /floorDist\(e\.x, e\.y, tgt\.x, tgt\.y\), 54 \* FIGHTER_SCALE/);
});
