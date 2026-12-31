'use strict';

// Round 7 audit regressions: dead stage-respawn and boss-cancel helpers removed,
// one named fighter scale constant, safe/cheap stage spawn guards, and
// documentation kept in step with the code.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const game = read('js/game.js');
const core = read('js/core.js');
const art = read('js/art.js');
const sprites = read('js/sprites.js');
const enemyart = read('js/enemyart.js');
const readme = read('README.md');
const apiDocs = read('docs/API.md');
const archDocs = read('docs/ARCHITECTURE.md');

test('round 7: dead kill-trigger respawn and boss telegraph-cancel helpers are gone', () => {
  for (const name of ['maybeRespawnStageFoe', 'spawnStageReplacement', 'stageRespawnKind', 'cancelBossTelegraphs']) {
    assert.doesNotMatch(game, new RegExp('function\\s+' + name + '\\b'), name + ' removed');
  }
  assert.doesNotMatch(game, /maybeRespawnStageFoe|spawnStageReplacement/);
  assert.match(game, /function spawnStageScheduledFoe\(\)[\s\S]*?stageScheduledLeft[\s\S]*?stageRespawnsLeft/);
  assert.match(game, /function updateStage\(dt\)[\s\S]*?stageSpawnTick\(dt\)/);
});

test('round 7: boss death clears pending markers while regular hits never cancel them', () => {
  const kill = functionSource('killBoss');
  assert.match(kill, /projectiles = \[\]; telegraphs = \[\]; rings = \[\];/);
  assert.match(kill, /b\.state = 'dying'/);
  for (const fn of ['applyFreeze', 'staggerSurgeFoe', 'bossElementFrame', 'hitBossWithMelee', 'passiveDamageBoss']) {
    const src = functionSource(fn);
    assert.doesNotMatch(src, /cancelBossTelegraphs|telegraphs\s*=\s*\[\]/, fn + ' leaves pending boss markers alone');
  }
  assert.match(functionSource('staggerSurgeFoe'), /if \(en\.boss\) return;/);
  assert.match(functionSource('bossElementFrame'), /f\.stop = false/);
});

test('round 7: the scale is one named constant in every fighter and draw path', () => {
  assert.equal(Core.FIGHTER_SCALE, 0.85);
  assert.match(core, /const FIGHTER_SCALE = 0\.85;/);
  assert.match(game, /const FIGHTER_SCALE = Core\.FIGHTER_SCALE;/);
  const raw = (game.match(/0\.85/g) || []).length;
  assert.equal(raw, 1, 'only the unrelated alpha threshold keeps a raw 0.85 literal');
  assert.match(game, /k > 0\.85 \? 0/);
  assert.match(game, /const reach = Math\.min\(floorDist\(e\.x, e\.y, tgt\.x, tgt\.y\), 54 \* FIGHTER_SCALE\);/);
  for (const [name, src] of [['art', art], ['sprites', sprites], ['enemyart', enemyart]]) {
    assert.match(src, /IB\.Core\.FIGHTER_SCALE/, name + ' reads the shared scale');
  }
});

function functionSource(name) {
  const m = new RegExp('^[ \\t]*function\\s+' + name + '\\s*\\(', 'm').exec(game);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = game.indexOf('{', start);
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

function timerSandbox(extra) {
  const calls = [];
  const ctx = Object.assign({
    console, Math, Core,
    game: { stageActive: true, stageScheduledLeft: 0, stageRespawnsLeft: 2, stageSpawnT: 0, stageSpawnSeq: 0, stageTotal: 0 },
    enemies: [],
    net: { pvp: false, mode: 'solo', guest: false },
    stageSpawnGapNow: () => 1,
    stageLiveCapNow: () => 6,
    spawnStageScheduledFoe() {
      calls.push(1);
      if ((ctx.game.stageScheduledLeft || 0) > 0) ctx.game.stageScheduledLeft -= 1;
      else if ((ctx.game.stageRespawnsLeft || 0) > 0) ctx.game.stageRespawnsLeft -= 1;
      ctx.enemies.push({});
      return {};
    }
  }, extra || {});
  vm.createContext(ctx);
  const code = ['stageSpawnQuotaLeft', 'stageSpawnAllowed', 'stageSpawnTick'].map(functionSource).join('\n');
  vm.runInContext(code, ctx);
  return { ctx, calls };
}

test('round 7: stageSpawnTick is a cheap no-op with no quota and never spawns for guests or PvP', () => {
  const empty = timerSandbox({ game: { stageActive: true, stageScheduledLeft: 0, stageRespawnsLeft: 0, stageSpawnT: 0 } });
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 20000; i++) empty.ctx.stageSpawnTick(0.016);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.equal(empty.calls.length, 0, 'no spawn after the quota is spent');
  assert.ok(ms < 500, '20000 idle ticks stay fast (' + ms.toFixed(1) + ' ms)');

  for (const mode of ['guest', 'pvp']) {
    const net = mode === 'guest' ? { mode: 'guest', pvp: false, guest: true } : { mode: 'host', pvp: true, guest: false };
    const s = timerSandbox({ net });
    s.ctx.stageSpawnTick(10);
    assert.equal(s.calls.length, 0, 'no stage spawn for ' + mode);
    assert.equal(s.ctx.game.stageRespawnsLeft, 2, 'quota untouched for ' + mode);
  }

  const active = timerSandbox({});
  active.ctx.stageSpawnTick(10);
  assert.equal(active.calls.length, 2, 'active host fills every free slot up to the quota');
  assert.equal(active.ctx.game.stageRespawnsLeft, 0, 'reserve is spent');
  assert.equal(active.ctx.enemies.length, 2, 'two free slots filled at once');
});

test('round 7: docs match the code for scale, wave timing, boss rule, entrance timing and synergies', () => {
  assert.match(readme, /FIGHTER_SCALE|0\.85/);
  assert.match(readme, /boss attack/i);
  assert.match(readme, /about 0\.55 s/);
  assert.match(readme, /about 1\.35 s/);
  assert.match(readme, /Grindstone Fury/);
  assert.doesNotMatch(readme, /kill-triggered replacement/i);
  assert.doesNotMatch(readme, /a replacement after each kill/i);
  assert.match(readme, /every free slot|fills every free slot|live cap/i);
  assert.match(apiDocs, /FIGHTER_SCALE/);
  assert.match(apiDocs, /folded into one shared reserve|shared reserve/i);
  assert.match(apiDocs, /boss/i);
  assert.match(apiDocs, /entrance active flag/);
  assert.match(apiDocs, /synergy|Synergies/);
  assert.match(archDocs, /FIGHTER_SCALE|0\.85/);
  assert.match(archDocs, /bosses/i);
});
