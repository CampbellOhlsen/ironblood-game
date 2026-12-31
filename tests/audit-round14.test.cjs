'use strict';

// Audit round 14: long frame stalls must not skip the picker deadline or the
// 1 s picker lock, must not blame co-op guests for the host's own stall, and
// the victory ledger must refresh when the shared board comes back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const flush = () => new Promise((resolve) => setImmediate(resolve));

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
  const ctx = Object.assign({ console, Math }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  return ctx;
}

test('audit round 14: a long host stall keeps the picker deadline and co-op guest clocks fair', () => {
  const entry = { conn: { peer: 'a' }, player: { name: 'AUDIE' }, lastSeen: 5000 };
  const holds = [];
  let autoPicks = 0;
  const env = {
    STALL_FRAME_S: 1, SNAP_MS: 50,
    performance: { now: () => 40000 },
    net: { mode: 'host', pvp: false, welcome: false, conns: new Map([['a', entry]]), lastSnapAt: 0 },
    game: { state: 'upgrade', upgradeAt: 1000, arenaIntroActive: false },
    detailDocHidden() { return false; },
    hostAutoPick() { autoPicks++; },
    hostSendSnapshot() {},
    holdUpgradeLock(now) { holds.push(now); },
    arenaEntranceActive() { return false; },
    checkSilentCoopGuests() {},
    checkSilentPvpRivals() {}
  };
  const ctx = loadFns([
    'refreshHostPeerSeen', 'shiftHostPeerSeen', 'coopGuestClockIdle', 'hostUpgradeAutoPick', 'hostNetTick', 'noteLongFrameStall'
  ], env);

  // 35 s stall in the upgrade state: deadline and lock time must not be skipped.
  assert.equal(ctx.noteLongFrameStall(35, 40000), true);
  assert.equal(env.game.upgradeAt, 35000, 'the excess 34 s stall time is added to the deadline');
  assert.deepEqual(holds, [39000], 'picker lock keeps only the active 1 s part of the frame');
  assert.equal(entry.lastSeen, 39000, 'host stall skips the excess gap on guest peer clocks');
  ctx.hostNetTick(40000);
  assert.equal(autoPicks, 0, 'the picker does not auto-pick right after the stall');

  // The host's stall was not guest silence: their clock is refreshed, not dropped.
  assert.equal(entry.lastSeen, 39000, 'picker pause holds the guest clock without counting idle time');
  ctx.hostNetTick(66001);
  assert.equal(autoPicks, 1, 'auto-pick still fires after the full 30 s visible window');

  // Short frame jitter is not a stall and changes nothing.
  entry.lastSeen = 1000;
  const deadline = env.game.upgradeAt;
  assert.equal(ctx.noteLongFrameStall(0.2, 70000), false);
  assert.equal(env.game.upgradeAt, deadline);
  assert.equal(entry.lastSeen, 1000);
  assert.equal(holds.length, 1);
});

test('audit round 14: a stalled guest does not declare the host lost and holds the picker lock', () => {
  const holds = [];
  const guestNet = { mode: 'guest', pvp: false, welcome: true, lastHostSeenAt: 5000, inputUnackedSince: 5000, pickerBeatAt: 1000, conns: new Map() };
  const env = {
    STALL_FRAME_S: 1,
    performance: { now: () => 40000 },
    net: guestNet,
    game: { state: 'playing', upgradeAt: 0 },
    holdUpgradeLock(now) { holds.push(now); },
    refreshHostPeerSeen() { throw new Error('a guest must not refresh host peer clocks'); }
  };
  const ctx = loadFns(['noteLongFrameStall', 'shiftGuestStallClock', 'isCoopHostSilent'], env);

  assert.equal(ctx.noteLongFrameStall(35, 40000), true);
  assert.equal(guestNet.lastHostSeenAt, 39000, 'guest host-silence clock skips the excess stall gap');
  assert.equal(guestNet.inputUnackedSince, 39000, 'guest ack timeout skips the excess stall gap');
  assert.equal(guestNet.pickerBeatAt, 40000, 'guest picker keepalive is due at once');
  assert.equal(ctx.isCoopHostSilent(40000), false, 'the guest stays in the raid after waking');
  assert.equal(ctx.isCoopHostSilent(47001), true, 'normal 7 s host silence still ends the raid');

  env.game.state = 'upgrade';
  ctx.noteLongFrameStall(2, 50000);
  assert.deepEqual(holds, [49000], 'guest picker lock keeps only the active 1 s part of the frame');
});

test('audit round 14: hidden time shifts the picker deadline once and resyncs the frame clock', () => {
  const env = {
    performance: { now: () => 60000 },
    lastFrame: 20000,
    net: { mode: 'host', welcome: false, hiddenAt: 20000 },
    game: { state: 'upgrade', upgradeAt: 1000 },
    holdUpgradeLock() {},
    guestSendInput() {}
  };
  const ctx = loadFns(['noteVisibleWake'], env);
  ctx.noteVisibleWake();
  assert.equal(env.game.upgradeAt, 41000, 'hidden time is added to the deadline once');
  assert.equal(ctx.lastFrame, 60000, 'the frame clock moves to wake time so the stall note does not shift it again');
  assert.equal(env.net.hiddenAt, 0);
  const frame = functionSource('frame');
  assert.ok(frame.indexOf('let dt = (now - lastFrame) / 1000;') < frame.indexOf('noteLongFrameStall(dt, now)'), 'raw gap is measured before clamping');
});

test('audit round 14: the frame loop notes a stall before net tick and the picker lock', () => {
  const frame = functionSource('frame');
  const stall = frame.indexOf('noteLongFrameStall(dt, now)');
  const net = frame.indexOf('netTick();');
  const lock = frame.indexOf('tickUpgradeLock(now)');
  assert.ok(stall > 0 && stall < net && net < lock, 'stall note runs first');
  const note = functionSource('noteLongFrameStall');
  assert.match(note, /STALL_FRAME_S/);
  assert.match(note, /game\.upgradeAt \+= missedMs/);
  assert.match(note, /const missedMs = \(rawDt - STALL_FRAME_S\) \* 1000;/);
  assert.match(game, /const STALL_FRAME_S = 1;/);
});

function loadBoard(api, overrides) {
  const start = game.indexOf('let sharedRuns = [];');
  const end = game.indexOf('\nconst game = {', start);
  assert.ok(start > 0 && end > start, 'shared board block found');
  const ctx = Object.assign({
    console, Math,
    IB: { Leaderboard: api },
    SHARED_RUNS_MAX: 500,
    save: { discordId: '', name: 'RUNE' },
    localStorage: { getItem: () => null },
    game: { boardOpen: null, boardHighlight: null, endInfo: null },
    net: { mode: 'host' },
    lbSyncEl: { textContent: '' },
    lbScrollEl: { scrollTop: 0 },
    lbRenderedRows: 0,
    renderRunBoard: () => [],
    renderVictoryLedger: () => {},
    loadRuns: () => [],
    cleanRun: (r) => (r && typeof r === 'object' ? r : null)
  }, overrides || {});
  vm.createContext(ctx);
  vm.runInContext(
    game.slice(start, end) + '\nglobalThis.__board = { refreshSharedBoard, sharedBoardRows, getRuns: () => sharedRuns, getState: () => sharedBoardState };',
    ctx
  );
  return ctx;
}

const run = (id, score) => ({ id, name: 'RUNE', cls: 'bjorn', score, bosses: 1, party: [], at: 1700000000000 });

test('audit round 14: the victory ledger repaint uses the merged shared rows only for the victory view', async () => {
  const ledger = [];
  const api = {
    isLocalMode: () => false,
    mergeRuns: (l, r) => l.concat(r),
    fetchRuns: async () => [run('online-1', 900)]
  };
  const ctx = loadBoard(api, {
    loadRuns: () => [run('local-1', 500)],
    game: { boardOpen: 'victory', boardHighlight: 'local-1', endInfo: null },
    renderVictoryLedger(rows, victory) { ledger.push({ ids: rows.map(r => r.id).sort(), victory }); }
  });

  ctx.__board.refreshSharedBoard();
  await flush();
  assert.deepEqual(ledger, [{ ids: ['local-1', 'online-1'], victory: true }], 'merged rows repaint the victory ledger');

  ctx.game.boardOpen = 'menu';
  api.fetchRuns = async () => [run('online-1', 900), run('online-2', 800)];
  ctx.__board.refreshSharedBoard();
  await flush();
  assert.equal(ledger.length, 1, 'a non-victory board does not touch the victory ledger');
});
