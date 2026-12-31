'use strict';

// Audit round 11: a saved solo run that resumes on wave II/III must not lose
// its wave progress when the first arena entrance blocks spawnStageEnemies().
// resumeSavedStageWave() queues the saved wave while the entrance plays, and
// releaseArenaEntranceSpawns() starts it when the entrance ends.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');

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

function loadFns(names, extra) {
  const ctx = Object.assign({ console }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  return ctx;
}

function waveEnv() {
  const state = { entrance: true, waves: [], bossAt: [], normalSpawns: [] };
  const env = {
    net: { mode: 'solo' },
    save: { wave: 0 },
    game: { practice: null, roundIndex: 2, stageActive: true, stageWave: 0, stageTotal: 0, pendingStageWave: 0 },
    enemies: [],
    finiteOr: (v, d) => Number.isFinite(Number(v)) ? Number(v) : d,
    state,
    arenaEntranceActive() { return state.entrance; },
    beginStageWave(w) { state.waves.push(w); env.game.stageWave = w; },
    beginBossFight(i) { state.bossAt.push(i); },
    spawnStageEnemies(index, wave) { state.normalSpawns.push([index, wave]); },
    spawnStageQuota: 0
  };
  return env;
}

test('audit round 11: saved solo wave II/III resumes after the arena entrance instead of restarting at wave I', () => {
  for (const saved of [1, 2]) {
    const env = waveEnv();
    env.save.wave = saved;
    const ctx = loadFns(['resumeSavedStageWave', 'releaseArenaEntranceSpawns'], env);
    ctx.resumeSavedStageWave();
    assert.deepEqual(Array.from(ctx.state.waves), [], 'saved wave waits while the arena entrance holds spawns');
    assert.equal(ctx.game.pendingStageWave, saved, 'saved wave is queued');
    assert.deepEqual(Array.from(ctx.state.normalSpawns), [], 'no wave starts during the entrance');

    ctx.state.entrance = false; // tickArenaEntrance() clears the entrance, then releases spawns
    ctx.releaseArenaEntranceSpawns();
    assert.deepEqual(Array.from(ctx.state.waves), [saved], 'queued saved wave starts when the entrance ends');
    assert.deepEqual(Array.from(ctx.state.normalSpawns), [], 'wave I is not started over the saved wave');
    assert.equal(ctx.game.pendingStageWave, 0, 'queued wave is consumed once');
    assert.equal(ctx.game.stageWave, saved, 'game is now on the saved wave');
  }
});

test('audit round 11: normal wave I release, ignored saved wave III and reset paths stay correct', () => {
  const normalEnv = waveEnv();
  normalEnv.state.entrance = false;
  const normal = loadFns(['releaseArenaEntranceSpawns'], normalEnv);
  normal.releaseArenaEntranceSpawns();
  assert.deepEqual(Array.from(normal.state.normalSpawns), [[2, 0]], 'no queued wave falls back to wave I spawn');
  assert.deepEqual(Array.from(normal.state.waves), []);

  const bossEnv = waveEnv();
  bossEnv.save.wave = 3;
  const boss = loadFns(['resumeSavedStageWave'], bossEnv);
  boss.resumeSavedStageWave();
  assert.deepEqual(Array.from(boss.state.bossAt), [2], 'saved boss wave still goes straight to the boss');
  assert.equal(boss.game.pendingStageWave, 0, 'boss resume does not queue a stage wave');

  for (const fn of ['resetStartRunState', 'startRound', 'clearRaidVisuals', 'beginBossFight']) {
    assert.match(functionSource(fn), /pendingStageWave\s*=\s*0/, fn + ' clears any queued saved wave');
  }
});
