'use strict';
// Audit round 20: a co-op guest who leaves mid-raid must not stay as a stale
// player row on the damage board or the next guest's fight board.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'game.js'), 'utf8');

function functionSource(name) {
  const m = new RegExp('function ' + name + '\\s*\\(').exec(src);
  if (!m) throw new Error('missing function ' + name);
  const start = m.index;
  let depth = 0, i = src.indexOf('{', start);
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, __code: [] }, extra || {});
  for (const name of names) ctx.__code.push(functionSource(name));
  vm.createContext(ctx);
  vm.runInContext(ctx.__code.join('\n'), ctx);
  return ctx;
}

test('audit round 20: a guest leaving mid-raid is removed from the damage board and fight board', () => {
  const host = { netId: 0, name: 'BROKK', color: '#ffd166', x: 1, y: 1 };
  const guest = { netId: 2, name: 'SIGNE', color: '#ffd166', x: 2, y: 2 };
  const calls = [];
  const env = {
    players: [host, guest],
    game: {
      state: 'playing',
      allDownT: 0,
      damage: { players: { 0: { name: 'BROKK', amount: 90 }, 2: { name: 'SIGNE', amount: 60 } }, enemies: { skarn: { name: 'SKARN', amount: 46 } }, env: {} },
      fightDamage: { players: { 0: { name: 'BROKK', amount: 90 }, 2: { name: 'SIGNE', amount: 60 } }, enemies: { skarn: { name: 'SKARN', amount: 46 } }, env: {} },
      fightBoard: { rows: [{ name: 'BROKK' }, { name: 'SIGNE' }], total: 196 }
    },
    clearPlayerAttachedEffects() {},
    rescaleBossForParty: (a, b) => calls.push([a, b]),
    addFloating() {},
    alivePlayers: () => [host],
    hudCache: { party: '', trial: '', boss: 0 },
    syncHud() {},
    hostSendSnapshot() { calls.push('snap'); }
  };
  const ctx = loadFns(['removePlayerBoardRows', 'removePlayerFromRaid', 'pushLeaderboardRows', 'finishLeaderboardRows', 'leaderboardRows'], env);
  ctx.removePlayerFromRaid(guest);
  assert.equal(ctx.players.length, 1, 'guest leaves the party');
  assert.deepEqual(Object.keys(ctx.game.damage.players), ['0'], 'departed guest row is gone from the run damage board');
  assert.deepEqual(Object.keys(ctx.game.fightDamage.players), ['0'], 'departed guest row is gone from the current fight board');
  assert.equal(JSON.stringify(Array.from(ctx.leaderboardRows(ctx.game.damage).rows, r => r.name)), JSON.stringify(['BROKK', 'SKARN']), 'only live players and enemies remain on the board');
  assert.equal(ctx.leaderboardRows(ctx.game.damage).total, 136, 'board total excludes the departed guest damage');
  assert.deepEqual(calls, [[2, 1], 'snap'], 'boss rescale and snapshot still run for the remaining host');
});
