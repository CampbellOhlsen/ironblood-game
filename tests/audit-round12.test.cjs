'use strict';

// Audit round 12: the saved-wave queue must not survive any run reset path.
// In particular, ending a run (death) or starting a PvP round clears the
// entrance and the queued wave; fresh, boss, co-op and single-use resume paths
// spawn the expected wave exactly once.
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
    beginStageWave(w) {
      state.waves.push(w);
      env.game.stageWave = w;
      env.game.stageTotal = 6;
      env.game.stageActive = true;
    },
    beginBossFight(i) {
      state.bossAt.push(i);
      env.game.stageActive = false;
    },
    spawnStageEnemies(index, wave) { state.normalSpawns.push([index, wave]); },
    spawnStageQuota: 0
  };
  return env;
}

test('audit round 12: death during the arena entrance drops the queued wave and entrance', () => {
  const env = {
    game: { state: 'playing', pendingStageWave: 2, arenaIntroActive: true, arenaIntroT: 1.5, stageActive: true },
    Sound: { sfx() {} },
    hud: { classList: { remove() {} }, setAttribute() {} },
    touchUI: { classList: { add() {} } },
    resetInput() {}
  };
  const ctx = loadFns(['enterEndState'], env);
  ctx.enterEndState(false);
  assert.equal(ctx.game.state, 'ended');
  assert.equal(ctx.game.pendingStageWave, 0, 'end state clears the saved-wave queue');
  assert.equal(ctx.game.arenaIntroActive, false, 'end state clears the arena entrance');
  assert.equal(ctx.game.arenaIntroT, 0);
});

test('audit round 12: PvP round reset clears a leftover queued wave and entrance', () => {
  const env = {
    game: { pendingStageWave: 1, arenaIntroActive: true, arenaIntroT: 0.4 },
    enemies: [], pickups: [], particles: [], projectiles: [], telegraphs: [], rings: [], texts: [],
    afterimages: [], netFx: [], bursts: [], elementPatches: [], surgeQueue: [],
    emptyBoard: () => ({}), clearBlood() {}
  };
  const ctx = loadFns(['resetPvpRoundState'], env);
  ctx.resetPvpRoundState();
  assert.equal(ctx.game.pendingStageWave, 0, 'PvP reset clears the saved-wave queue');
  assert.equal(ctx.game.arenaIntroActive, false, 'PvP reset clears the arena entrance');
  assert.equal(ctx.game.arenaIntroT, 0);
});

test('audit round 12: saved wave starts once; fresh, boss and co-op starts stay on their own wave', () => {
  // Saved wave II: one release starts it once; a second release does nothing.
  const saved = waveEnv();
  saved.save.wave = 2;
  const savedCtx = loadFns(['resumeSavedStageWave', 'releaseArenaEntranceSpawns'], saved);
  savedCtx.resumeSavedStageWave();
  assert.equal(savedCtx.game.pendingStageWave, 2);
  savedCtx.state.entrance = false;
  savedCtx.releaseArenaEntranceSpawns();
  savedCtx.releaseArenaEntranceSpawns();
  assert.deepEqual(Array.from(savedCtx.state.waves), [2], 'queued wave is spawned exactly once');
  assert.deepEqual(Array.from(savedCtx.state.normalSpawns), [], 'no wave I fallback after the saved wave');
  assert.equal(savedCtx.game.pendingStageWave, 0);

  // Fresh run: no queued wave, normal wave I spawn.
  const fresh = waveEnv();
  fresh.state.entrance = false;
  const freshCtx = loadFns(['resumeSavedStageWave', 'releaseArenaEntranceSpawns'], fresh);
  freshCtx.resumeSavedStageWave();
  freshCtx.releaseArenaEntranceSpawns();
  assert.deepEqual(Array.from(freshCtx.state.normalSpawns), [[2, 0]]);
  assert.deepEqual(Array.from(freshCtx.state.waves), []);
  assert.equal(freshCtx.game.pendingStageWave, 0);

  // Saved boss wave: goes straight to the boss, no queued stage wave.
  const boss = waveEnv();
  boss.save.wave = 3;
  const bossCtx = loadFns(['resumeSavedStageWave', 'releaseArenaEntranceSpawns'], boss);
  bossCtx.resumeSavedStageWave();
  assert.deepEqual(Array.from(bossCtx.state.bossAt), [2]);
  assert.equal(bossCtx.game.pendingStageWave, 0);
  bossCtx.state.entrance = false;
  bossCtx.releaseArenaEntranceSpawns();
  assert.deepEqual(Array.from(bossCtx.state.normalSpawns), [], 'boss entrance release does not spawn wave I');
  assert.deepEqual(Array.from(bossCtx.state.waves), []);

  // Co-op host and guest start: a local solo saved wave is never queued.
  for (const mode of ['host', 'guest']) {
    const coop = waveEnv();
    coop.net.mode = mode;
    coop.save.wave = 2;
    coop.state.entrance = false;
    const coopCtx = loadFns(['resumeSavedStageWave', 'releaseArenaEntranceSpawns'], coop);
    coopCtx.resumeSavedStageWave();
    assert.equal(coopCtx.game.pendingStageWave, 0, mode + ' start ignores the solo saved wave');
    coopCtx.releaseArenaEntranceSpawns();
    assert.deepEqual(Array.from(coopCtx.state.normalSpawns), [[2, 0]]);
    assert.deepEqual(Array.from(coopCtx.state.waves), []);
  }

  // Practice ignores the saved wave too.
  const practice = waveEnv();
  practice.game.practice = 0;
  practice.save.wave = 2;
  const pracCtx = loadFns(['resumeSavedStageWave'], practice);
  pracCtx.resumeSavedStageWave();
  assert.equal(pracCtx.game.pendingStageWave, 0);
});

test('audit round 12: every reset clears the queue; pause leaves it queued until the entrance ends', () => {
  for (const fn of ['resetStartRunState', 'startRound', 'clearRaidVisuals', 'beginBossFight', 'enterEndState', 'resetPvpRoundState']) {
    assert.match(functionSource(fn), /pendingStageWave\s*=\s*0/, fn + ' clears any queued saved wave');
  }
  // Pause freezes the entrance; it must keep the queue so resume starts the
  // saved wave after the entrance, not wave I.
  assert.equal(/pendingStageWave/.test(functionSource('pauseHostGame')), false, 'pause keeps the queued wave');
  assert.equal(/pendingStageWave/.test(functionSource('resumeHostGame')), false, 'resume keeps the queued wave');
  // Quitting goes through clearRaidVisuals, which clears the queue and stops
  // stage spawning so a late release cannot spawn anything.
  assert.match(functionSource('goToMenu'), /clearRaidVisuals\(\);/);
  assert.match(functionSource('clearRaidVisuals'), /game\.stageActive = false;/);
});
