'use strict';

// Boon picker kick fix: picker time (wave boon or boss upgrade) never counts as
// silence for anyone. A guest on a long host picker never gets the host-lost
// message; the host's guest clock restarts when the picker closes (manual pick
// or auto-pick); and a guest on its picker sends a keepalive while the host plays.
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

function guestEnv(overrides) {
  const env = Object.assign({
    net: {
      mode: 'guest', welcome: true, pvp: false, lastHostSeenAt: 1000, inputUnackedSince: 500,
      conn: { open: true }, pickerBeatAt: 0
    },
    game: { state: 'upgrade' },
    detailDocHidden: () => false,
    lost: [], inputs: [], sent: [],
    handlePvpHostLost() { env.lost.push('pvp'); },
    handleCoopHostLost() { env.lost.push('coop'); },
    guestSendInput(force, cancel) { env.inputs.push([force, !!cancel]); },
    sendGuest(msg) { env.sent.push(msg); }
  }, overrides || {});
  return env;
}

test('picker silence fix: a guest on a host boon picker past 40 s stays connected with no host-lost message', () => {
  const env = guestEnv();
  const s = loadFns([
    'isPvpHostSilent', 'isCoopHostSilent', 'guestCanSend', 'guestPickerKeepalive', 'guestNetTick'
  ], env);

  // Simulate a host picker with no snapshots for well past the 7 s and 30 s windows.
  s.guestNetTick(8001);
  s.guestNetTick(25000);
  s.guestNetTick(40000);
  s.guestNetTick(90000);

  assert.deepEqual(env.lost, [], 'picker time never fires handlePvpHostLost or handleCoopHostLost');
  assert.equal(s.game.state, 'upgrade', 'the guest stays on the picker');
  assert.equal(s.net.conn.open, true, 'the guest connection stays open');
  assert.deepEqual(env.inputs, [], 'a picker guest sends no gameplay input frames');
  assert.equal(env.sent.length, 4, 'one picker keepalive per 2 s, not one per frame');
  assert.ok(env.sent.every((m) => m.t === 'alive'), 'keepalive packet type is alive');
  assert.equal(s.net.inputUnackedSince, 0, 'the play input clock is cleared during the picker');

  // Active play still keeps the exact 7 s host-silence rule.
  s.game.state = 'playing';
  s.net.lastHostSeenAt = 100000;
  s.net.inputUnackedSince = 100000;
  s.guestNetTick(107001);
  assert.deepEqual(env.lost, ['coop'], '7 s of silence in active play still ends the co-op raid');
});

test('picker silence fix: host auto-pick and manual picker close restart the guest clock and keep the party', () => {
  let now = 50000;
  const closed = [];
  const conn = { peer: 'p', close() { closed.push('close'); } };
  const guest = { name: 'SIGNE', upgradePick: null, upgradeChoices: ['vigor', 'fury'] };
  const host = { name: 'BROKK', upgradePick: null, upgradeChoices: ['sweep', 'reach'] };
  const env = {
    net: {
      mode: 'host', pvp: false, conns: new Map([['p', { conn, player: guest, lastSeen: 1000 }]]),
      lastSnapAt: 0, lastFullSnapAt: 0, structSig: '', snapSeq: 0
    },
    game: { state: 'upgrade', upgradeKind: 'wave', upgradeAt: 1000, upgradeChoices: [], roundIndex: 0 },
    players: [host, guest],
    performance: { now: () => now },
    upgradeEl: { classList: { add() {}, remove() {} } },
    upgradeRenderKey: '',
    closeSynergiesWindow() {},
    applyPickedUpgrades() { return null; },
    finishWaveUpgrade(kept) { env.finished = kept; env.game.state = 'playing'; },
    saveSoloKeptPick() {},
    endUpgradeLock() {},
    startRound() {},
    closeSynergiesWindow() {},
    closeConnQuietly(c) { closed.push('quiet'); },
    onHostConnClosed(c) { env.net.conns.delete(c.peer); },
    arenaEntranceActive() { return false; }
  };
  const s = loadFns([
    'refreshHostPeerSeen', 'finishUpgradePhase', 'hostAutoPick', 'dropSilentCoopGuest',
    'checkSilentCoopGuests', 'coopEntranceClock'
  ], env);
  s.refreshHostPeerSeen(1000, true);
  s.refreshHostPeerSeen(50000, true);
  s.hostAutoPick();
  assert.equal(host.upgradePick !== null, true, 'host auto-pick fills the host pick');
  assert.equal(guest.upgradePick !== null, true, 'host auto-pick fills the guest pick');
  assert.equal(env.game.state, 'playing', 'auto-pick closes the picker');
  assert.equal(env.net.conns.size, 1, 'auto-pick keeps the guest connection');
  assert.equal(env.net.conns.get('p').player, guest, 'auto-pick keeps the guest in the party');
  assert.equal(env.net.conns.get('p').lastSeen, 50000, 'picker idle time paused the guest clock and kept zero active silence');
  s.checkSilentCoopGuests(50000);
  s.checkSilentCoopGuests(80000);
  assert.deepEqual(closed, [], 'exactly 30 s after picker close is not silence');
  now = 80001;
  s.net.conns.get('p').lastSeen = 50000;
  s.checkSilentCoopGuests(80001);
  assert.deepEqual(closed, ['quiet'], 'active play after the picker still drops a silent guest after 30 s');
});

test('picker silence fix: a guest on its picker while the host plays sends keepalive so the host keeps it', () => {
  // Guest side: keepalive messages on a 2 s cadence while in upgrade state.
  const gEnv = guestEnv({ game: { state: 'upgrade' } });
  const g = loadFns(['guestCanSend', 'guestPickerKeepalive'], gEnv);
  g.guestPickerKeepalive(2000);
  g.guestPickerKeepalive(2500);
  g.guestPickerKeepalive(4000);
  assert.equal(JSON.stringify(gEnv.sent), JSON.stringify([{ t: 'alive' }, { t: 'alive' }]), 'guest sends alive at t=2 s and t=4 s only');

  // Host side: an alive packet refreshes entry.lastSeen even while the host is playing.
  let now = 5000;
  const conn = { peer: 'p', open: true, close() { this.closed = true; } };
  const entry = { conn, player: { name: 'SIGNE' }, lastSeen: 1000 };
  const hEnv = {
    net: { mode: 'host', pvp: false, conns: new Map([['p', entry]]) },
    game: { state: 'playing' },
    performance: { now: () => now },
    HOST_HANDLERS: {}, HOST_MSG_MAX: 120, NET_MSG_WINDOW_MS: 1000, netMsgBudget: new WeakMap(),
    arenaEntranceActive() { return false; },
    closeConnQuietly(c) { c.close(); },
    onHostConnClosed(c) { hEnv.net.conns.delete(c.peer); }
  };
  const h = loadFns([
    'allowNetMessage', 'acceptHostMessage', 'guestMessageHandler', 'dispatchHostMessage',
    'hostHandleAlive', 'onHostData', 'coopEntranceClock', 'dropSilentCoopGuest', 'checkSilentCoopGuests'
  ], hEnv);
  h.HOST_HANDLERS.alive = h.hostHandleAlive;
  assert.match(game, /alive: hostHandleAlive/, 'host message table registers the alive handler');

  // Host keeps playing for 40 s while the guest sits on its picker; one alive every 2 s.
  for (let t = 5000; t <= 45000; t += 2000) {
    now = t;
    h.onHostData(conn, { t: 'alive' });
  }
  now = 46000;
  h.checkSilentCoopGuests(now);
  assert.equal(entry.lastSeen, 45000, 'alive refreshed the guest clock');
  assert.equal(h.net.conns.has('p'), true, 'host keeps the picker guest in the party');
  assert.equal(conn.closed, undefined, 'picker keepalives prevent the 30 s active-play kick');

  // Without keepalives, active play silence still drops a guest as before.
  now = 76001;
  h.checkSilentCoopGuests(now);
  assert.equal(conn.closed, true, 'the usual 30 s silence rule still applies in active play');
});

test('picker silence fix: hostNetTick auto-pick at 30 s closes the picker without dropping a guest with a stale clock', () => {
  const closed = [];
  const conn = { peer: 'p', close() { closed.push('close'); } };
  const guest = { name: 'SIGNE', upgradePick: null, upgradeChoices: ['vigor'] };
  const host = { name: 'BROKK', upgradePick: null, upgradeChoices: ['fury'] };
  const env = {
    SNAP_MS: 50, FULL_SNAP_MS: 1000,
    net: { mode: 'host', pvp: false, conns: new Map([['p', { conn, player: guest, lastSeen: 1000 }]]), lastSnapAt: 0, snapSeq: 0, structSig: '', lastFullSnapAt: 0 },
    game: { state: 'upgrade', upgradeKind: 'wave', upgradeAt: 1000, upgradeChoices: [], roundIndex: 0 },
    players: [host, guest],
    performance: { now: () => 60000 },
    detailDocHidden() { return false; },
    arenaEntranceActive() { return false; },
    upgradeEl: { classList: { add() {}, remove() {} } },
    upgradeRenderKey: '',
    closeSynergiesWindow() {},
    applyPickedUpgrades() { return null; },
    finishWaveUpgrade() { env.game.state = 'playing'; },
    saveSoloKeptPick() {}, endUpgradeLock() {}, startRound() {},
    closeConnQuietly(c) { closed.push('quiet'); },
    onHostConnClosed(c) { env.net.conns.delete(c.peer); },
    hostSendSnapshot() { env.game.snapSent = (env.game.snapSent || 0) + 1; }
  };
  const s = loadFns([
    'refreshHostPeerSeen', 'finishUpgradePhase', 'hostAutoPick', 'coopGuestClockIdle',
    'coopEntranceClock', 'dropSilentCoopGuest', 'checkSilentCoopGuests', 'hostUpgradeAutoPick', 'hostNetTick'
  ], env);
  s.hostNetTick(1000);
  s.hostNetTick(60000);
  assert.equal(host.upgradePick !== null && guest.upgradePick !== null, true, 'auto-pick fires at 30 s for both players');
  assert.equal(env.game.state, 'playing', 'auto-pick closes the picker');
  assert.equal(env.net.conns.get('p').lastSeen, 60000, 'picker idle time paused the guest clock');
  assert.equal(env.net.conns.has('p'), true, 'guest stays connected after auto-pick');
  assert.deepEqual(closed, [], 'no silence drop runs on the stale pre-picker clock');
});
