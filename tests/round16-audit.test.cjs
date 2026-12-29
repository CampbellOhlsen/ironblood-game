'use strict';

// Round-16 checks: duel end results keep only PvP fields, while raid results
// keep only raid fields. Both paths clamp names, text and numeric values.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const BS = String.fromCharCode(92);
const LF = String.fromCharCode(10);

function functionSource(name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, 'function ' + name + ' found');
  const brace = source.indexOf('{', start);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < source.length; i++) {
    const c = source[i], n = source[i + 1];
    if (line) { if (c === LF) line = false; continue; }
    if (block) { if (c === '*' && n === '/') { block = false; i++; } continue; }
    if (quote) {
      if (esc) esc = false;
      else if (c === BS) esc = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && n === '/') { line = true; i++; continue; }
    if (c === '/' && n === '*') { block = true; i++; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, Number, Math, String }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join(LF), ctx);
  return ctx;
}

function finiteOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function sanitizeBoard(b) {
  if (!b || typeof b !== 'object' || !Array.isArray(b.rows)) return null;
  return { rows: b.rows.slice(0, 12), total: finiteOr(b.total, 0) };
}
function cleanParty(list) {
  return Array.isArray(list) ? list.slice(0, 4) : [];
}

const ctx = loadFns(
  ['endCopyText', 'endRunId', 'endBoardCopy', 'sanitizeEndCore', 'sanitizeDuelEndInfo', 'sanitizeEndInfo'],
  { finiteOr, sanitizeBoard, cleanParty: cleanParty, CLASS_IDS: ['bjorn', 'astrid', 'halvar', 'sigrun'] }
);

const DUEL_KEYS = ['abandoned', 'loserId', 'loserName', 'pvp', 'silent', 'text', 'title', 'winnerId', 'winnerName', 'winnerTeam'];
const RAID_KEYS = ['best', 'board', 'boons', 'cycle', 'kicker', 'kills', 'maxCombo', 'newBest', 'next', 'party', 'practice', 'pvp', 'roundIndex', 'runId', 'runTime', 'score', 'text', 'title', 'victory'];

test('round 16: duel result payload keeps only duel fields and raid payload keeps only raid fields', () => {
  const duel = ctx.sanitizeEndInfo({
    pvp: true, abandoned: false, victory: false, practice: false, roundIndex: 2,
    title: 'STALE', kicker: 'THE RUN IS OVER', board: { rows: [{ name: 'X' }], total: 10 }, party: [{ name: 'X' }], runId: 'raid-1234',
    winnerId: 1, loserId: 0, winnerName: 'HALVAR', loserName: 'BJORN', winnerTeam: 0, score: 999
  });
  assert.deepEqual(Object.keys(duel).sort(), DUEL_KEYS);
  assert.equal(duel.pvp, true);
  assert.equal(duel.abandoned, false);
  assert.equal(duel.winnerId, 1);
  assert.equal(duel.loserId, 0);
  assert.equal(duel.winnerName, 'HALVAR');
  assert.equal(duel.loserName, 'BJORN');
  assert.equal(duel.winnerTeam, 0);
  assert.equal(duel.title, 'STALE');
  assert.equal(duel.victory, undefined, 'no raid victory field leaks into a duel result');
  assert.equal(duel.board, undefined, 'no raid board leaks into a duel result');
  assert.equal(duel.runId, undefined, 'no raid run id leaks into a duel result');

  const abandoned = ctx.sanitizeEndInfo({
    pvp: true, abandoned: true, silent: true, title: 'OPPONENT LEFT', text: 'HALVAR left the duel.',
    winnerId: null, loserId: null, winnerName: '', loserName: '', winnerTeam: null
  });
  assert.deepEqual(Object.keys(abandoned).sort(), DUEL_KEYS);
  assert.equal(abandoned.abandoned, true);
  assert.equal(abandoned.silent, true);
  assert.equal(abandoned.title, 'OPPONENT LEFT');
  assert.equal(abandoned.text, 'HALVAR left the duel.');
  assert.equal(abandoned.winnerId, null);
  assert.equal(abandoned.winnerTeam, null);

  const raid = ctx.sanitizeEndInfo({
    victory: true, practice: false, newBest: true, cycle: 2, roundIndex: 10,
    title: 'SAGA COMPLETE', kicker: 'ALL 10 LORDS BROKEN', text: 'The skalds sing.', next: 'NEW CYCLE',
    score: 50000, best: 60000, kills: 10, maxCombo: 12, runTime: 420, boons: 9,
    board: { rows: [{ name: 'A' }], total: 1 }, party: [{ name: 'A' }], runId: 'abc-1234',
    winnerId: 1, winnerName: 'LEAK', abandoned: false
  });
  assert.deepEqual(Object.keys(raid).sort(), RAID_KEYS);
  assert.equal(raid.pvp, false, 'a raid result is never marked as a duel');
  assert.equal(raid.victory, true);
  assert.equal(raid.title, 'SAGA COMPLETE');
  assert.equal(raid.board.total, 1);
  assert.equal(raid.party.length, 1);
  assert.equal(raid.runId, 'abc-1234');
  assert.equal(raid.winnerId, undefined, 'no duel winner field leaks into a raid result');

  const bad = ctx.sanitizeEndInfo({ pvp: true, title: 'x'.repeat(500), text: 'y'.repeat(500), winnerName: 'n'.repeat(99), winnerId: 'not-a-number', winnerTeam: 'x' });
  assert.equal(bad.title.length, 120);
  assert.equal(bad.text.length, 300);
  assert.equal(bad.winnerName.length, 32);
  assert.equal(bad.winnerId, null);
  assert.equal(bad.winnerTeam, null);
  assert.equal(ctx.sanitizeEndInfo(null), null);
  assert.equal(ctx.sanitizeEndInfo(undefined), null);
  assert.equal(ctx.sanitizeEndInfo('nope'), null);
});
