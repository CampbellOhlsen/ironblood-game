'use strict';

// Co-op join fix: a guest that is hidden when the raid starts stays in the raid.
// The guest tells the host it is away (c: 1) from the snapshot handler and while
// hidden, the host keeps away guests in any state, and the silence kick only
// drops a visible guest after 30 s of active play with no traffic of any kind.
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
  const ctx = Object.assign({ console, __code: [] }, extra || {});
  for (const name of names) ctx.__code.push(functionSource(name));
  vm.createContext(ctx);
  vm.runInContext(ctx.__code.join('\n'), ctx);
  return ctx;
}

function hostEnv(overrides) {
  const calls = [];
  const player = { netId: 2, slot: 1, name: 'RUNE' };
  const conn = { peer: 'p', open: true, close() { calls.push('close'); } };
  const entry = { conn, player, lastSeen: 1000 };
  const env = Object.assign({
    net: { pvp: false, conns: new Map([['p', entry]]) },
    game: { state: 'playing' },
    players: [player, { netId: 1, slot: 0, name: 'HOST' }],
    entrance: false,
    arenaEntranceActive() { return env.entrance; },
    closeConnQuietly(c) { calls.push('close:' + c.peer); },
    onHostConnClosed(c) { env.net.conns.delete(c.peer); },
    removePlayerFromRaid(p) { calls.push('remove:' + p.name); },
    calls, entry, conn, player
  }, overrides || {});
  return env;
}

test('co-op join fix: a guest hidden at raid start is marked away and kept in the party', () => {
  const guestCalls = [];
  const guestEnv = {
    net: { mode: 'guest', welcome: true, lastSnapSeq: 0 },
    game: { state: 'lobby' },
    document: { visibilityState: 'hidden' },
    applySnapshot(s) { guestCalls.push('snap:' + s.st); guestEnv.game.state = 'playing'; },
    syncHud() {},
    guestSendInput(force, cancel) { guestCalls.push('input:' + force + (cancel ? ':cancel' : '')); }
  };
  const guest = loadFns(['detailDocHidden', 'guestIsAway', 'guestSendAway', 'guestAnswerAwayIfHidden', 'guestHandleSnap'], guestEnv);
  guest.guestHandleSnap({ q: 1, s: { st: 'playing' } });
  assert.equal(guestEnv.game.state, 'playing', 'hidden guest enters play from the snapshot');
  assert.deepEqual(guestCalls, ['snap:playing', 'input:true:cancel'], 'entering playing while hidden answers the snapshot with c: 1');

  // The host receives that cancel packet and marks the guest away.
  const env = hostEnv();
  const handled = [];
  env.performance = { now: () => 6000 };
  env.acceptHostMessage = () => true;
  env.allowNetMessage = () => true;
  env.hostHandleJoin = () => { throw new Error('unexpected join'); };
  env.guestMessageHandler = (type) => type === 'in' ? env.hostHandleInput : null;
  env.hostHandleInput = (conn, p, msg) => { handled.push(msg.c ? 'cancel' : 'move'); };
  const host = loadFns(['dispatchHostMessage', 'onHostData'], env);
  host.onHostData(env.conn, { t: 'in', c: 1, sq: 1 });
  assert.equal(env.entry.guestHidden, true, 'host marks the guest away');
  assert.equal(env.entry.lastSeen, 6000);
  assert.deepEqual(handled, ['cancel']);

  // A hidden guest at raid start is never kicked and stays in the party.
  const checkEnv = hostEnv();
  checkEnv.entry.guestHidden = true;
  checkEnv.entry.lastSeen = 1000;
  checkEnv.net.conns.set('p', checkEnv.entry);
  const check = loadFns(['coopEntranceClock', 'dropSilentCoopGuest', 'checkSilentCoopGuests'], checkEnv);
  check.checkSilentCoopGuests(1000000);
  assert.deepEqual(checkEnv.calls, [], 'hidden guest is not kicked');
  assert.equal(checkEnv.net.conns.has('p'), true, 'hidden guest stays connected');
  assert.equal(checkEnv.players.includes(checkEnv.player), true, 'hidden guest stays in the party');

  // A visible guest path stays the same: the same snapshot sends no packet.
  const visibleCalls = [];
  const visibleEnv = {
    net: { mode: 'guest', welcome: true, lastSnapSeq: 0 },
    game: { state: 'playing' },
    document: { visibilityState: 'visible' },
    applySnapshot() {}, syncHud() {},
    guestSendInput(force, cancel) { visibleCalls.push('input:' + force + (cancel ? ':cancel' : '')); }
  };
  const visible = loadFns(['detailDocHidden', 'guestIsAway', 'guestSendAway', 'guestAnswerAwayIfHidden', 'guestHandleSnap'], visibleEnv);
  visible.guestHandleSnap({ q: 1, s: { st: 'playing' } });
  assert.deepEqual(visibleCalls, [], 'a visible guest sends no away packet');
  visible.guestSendAway();
  assert.deepEqual(visibleCalls, [], 'guestSendAway does nothing while visible');
});

test('co-op join fix: hiding sends c: 1 in any guest state and host kick waits 30 s of active play', () => {
  const flushCalls = [];
  const flush = loadFns(['flushGuestNeutralInput'], {
    net: { mode: 'guest', welcome: true },
    game: { state: 'lobby' },
    guestSendInput(force, cancel) { flushCalls.push([force, !!cancel]); }
  });
  flush.flushGuestNeutralInput();
  assert.deepEqual(flushCalls, [[true, true]], 'hidden lobby guest tells the host it is away');

  const env = hostEnv();
  const check = loadFns(['coopEntranceClock', 'dropSilentCoopGuest', 'checkSilentCoopGuests'], env);
  check.checkSilentCoopGuests(30000 + 1000);
  assert.deepEqual(env.calls, [], 'exactly 30 s is not silence');
  check.checkSilentCoopGuests(30000 + 1001);
  assert.deepEqual(env.calls, ['close:p'], 'a visible guest silent for over 30 s is dropped');
  assert.equal(env.net.conns.has('p'), false);

  // Lobby, upgrade, pause and entrance never count as silence.
  const nonPlay = hostEnv();
  const tickCalls = [];
  const tickEnv = {
    SNAP_MS: 50,
    net: { mode: 'host', pvp: false, conns: nonPlay.net.conns, lastSnapAt: 5000 },
    game: { state: 'lobby', upgradeAt: 0 },
    detailDocHidden() { return false; },
    arenaEntranceActive() { return false; },
    refreshHostPeerSeen() {
      tickCalls.push('refresh');
      for (const e of tickEnv.net.conns.values()) e.lastSeen = 999999;
    },
    checkSilentCoopGuests(now) { tickCalls.push('coop:' + now); },
    checkSilentPvpRivals() {},
    hostSendSnapshot() {}
  };
  const tick = loadFns(['coopGuestClockIdle', 'hostUpgradeAutoPick', 'hostNetTick'], tickEnv);
  tick.hostNetTick(5020);
  assert.deepEqual(tickCalls, ['refresh'], 'lobby time refreshes the guest clock');
  tickEnv.game.state = 'upgrade';
  tickEnv.net.lastSnapAt = 5030;
  tick.hostNetTick(5030);
  assert.deepEqual(tickCalls, ['refresh', 'refresh'], 'upgrade time refreshes the guest clock');
  tickEnv.game.state = 'playing';
  tickEnv.net.lastSnapAt = 5040;
  tick.hostNetTick(5040);
  assert.deepEqual(tickCalls, ['refresh', 'refresh', 'coop:5040'], 'active play runs the guest timeout');
});

test('co-op join fix: a guest that closes its connection is still removed', () => {
  const env = hostEnv();
  const closed = loadFns(['onHostConnClosed'], env);
  closed.onHostConnClosed(env.conn);
  assert.equal(env.net.conns.has('p'), false, 'closed link is removed at once');
  assert.deepEqual(env.calls, ['remove:RUNE'], 'closed guest is removed from the raid');

  const bye = hostEnv();
  const byeClosed = [];
  bye.conn.close = () => { byeClosed.push('conn'); };
  const byeCtx = loadFns(['onHostConnClosed', 'hostHandleBye'], bye);
  byeCtx.hostHandleBye(bye.conn, bye.player, { t: 'bye' });
  assert.equal(bye.net.conns.has('p'), false);
  assert.deepEqual(bye.calls, ['remove:RUNE']);
  assert.deepEqual(byeClosed, ['conn'], 'bye closes the socket too');

  assert.match(game, /conn\.on\('close', \(\) => \{ if \(net\.mode === 'host'\) onHostConnClosed\(conn\); \}\);/,
    'host connection close event removes the guest');
});

test('co-op join fix: a guest returning from hidden resets clocks, clears away and plays on', () => {
  const calls = [];
  const lost = [];
  const doc = { visibilityState: 'hidden' };
  const env = {
    document: doc,
    performance: { now: () => 9000 },
    net: {
      mode: 'guest', welcome: true, lastHostSeenAt: 8900, inputUnackedSince: 0,
      lastAckedInputSeq: 3, lastInputSentSeq: 8, hiddenAt: 1234, ackSupported: true,
      inputSeq: 0, lastInputAt: 0, lastInputSentAt: 0, lastInputSig: '', dashRequest: false
    },
    game: { state: 'playing', upgradeAt: 0 },
    input: { tapQueued: 0 }, INPUT_MS: 50,
    holdUpgradeLock() {},
    handlePvpHostLost() { lost.push('pvp'); },
    handleCoopHostLost() { lost.push('coop'); },
    guestSendInput(force, cancel) {
      const m = { t: 'in', x: 0, y: 0 };
      if (cancel) m.c = 1;
      calls.push(m);
    }
  };
  const s = loadFns([
    'detailDocHidden', 'noteVisibleWake', 'guestIsAway', 'guestSendAway',
    'isPvpHostSilent', 'isCoopHostSilent', 'guestNetTick'
  ], env);

  // Still hidden: a guest tick sends a cancel packet, never a normal frame.
  s.guestNetTick(9000);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].c, 1, 'hidden guest keeps telling the host it is away');

  // Back to visible: wake resets the silent clocks and clears the away flag.
  doc.visibilityState = 'visible';
  s.noteVisibleWake();
  assert.equal(env.net.lastHostSeenAt, 9000, 'host-silence clock reset on wake');
  assert.equal(env.net.inputUnackedSince, 0, 'unacked input clock reset on wake');
  assert.equal(env.net.hiddenAt, 0, 'hidden marker cleared on wake');
  assert.equal(calls.length, 2);
  assert.equal('c' in calls[1], false, 'visible guest sends a normal packet with no c flag');
  assert.deepEqual(lost, [], 'no host connection lost message on wake');

  env.net.lastInputAt = 0;
  s.guestNetTick(9001);
  assert.deepEqual(lost, [], 'guest keeps playing after returning');
  assert.equal(calls.length, 3);
  assert.equal('c' in calls[2], false, 'frames stay normal while visible');

  // The host clears the away flag on the next normal input and keeps the guest.
  const hostEnv2 = hostEnv();
  const handled = [];
  hostEnv2.performance = { now: () => 9100 };
  hostEnv2.acceptHostMessage = () => true;
  hostEnv2.allowNetMessage = () => true;
  hostEnv2.guestMessageHandler = (type) => type === 'in' ? hostEnv2.hostHandleInput : null;
  hostEnv2.hostHandleInput = (conn, p, msg) => { handled.push(msg.c ? 'cancel' : 'move'); };
  hostEnv2.entry.guestHidden = true;
  const host = loadFns(['dispatchHostMessage', 'onHostData'], hostEnv2);
  host.onHostData(hostEnv2.conn, calls[1]);
  assert.equal(hostEnv2.entry.guestHidden, false, 'returning guest clears the away flag');
  assert.equal(hostEnv2.entry.lastSeen, 9100);
  assert.deepEqual(handled, ['move']);
});
