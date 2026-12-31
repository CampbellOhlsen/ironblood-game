'use strict';

// Round-17 regression tests: boss boon/projectile rescale after roster changes,
// co-op silent guest cleanup with hidden-tab exemption, guest input-ack timeout
// and the snapshot/welcome fields that carry the acknowledgment.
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
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(source);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = source.indexOf('{', m.index + m[0].length - 1);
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

test('round 17: rescaling a boss for a smaller party also rescales projectile speed', () => {
  const boss = {
    state: 'idle', cycle: 2, difficulty: 'normal', defHp: 500, maxHp: 1000, hp: 600,
    baseHp: 1000, partySize: 2, order: 2, boonScale: null, dmgMul: 1, speedMul: 1,
    pace: 1, castMul: 1, projMul: 1
  };
  const env = {
    boss, players: [{}, {}], game: { state: 'playing' },
    boonScaleFor() { return { power: env.power, dmgMul: 1 + env.power, speedMul: 1 + env.power * 0.5 }; },
    bossBaseHp(defHp, cyc, scale) { return defHp + scale.power * 100; },
    scaledBossHp(base, n) { return base * n; },
    difficultyFor() { return { id: 'normal' }; },
    bossDmgMul() { return 9; }, bossSpeedMul() { return 2; }, bossCastMul() { return 0.5; },
    hudCache: { trial: '', boss: -1, boonHint: '' },
    power: 1.5
  };
  const s = loadFns(['rescaleBossForParty'], env);
  s.rescaleBossForParty(2, 1);
  assert.equal(s.boss.maxHp, 650, 'smaller party lowers base and max health');
  assert.equal(s.boss.partySize, 1);
  assert.equal(s.boss.projMul, 1 + 0.015 + 0.04 + 0.04 * 1.5, 'projectile speed drops with the party boon average');
  assert.equal(s.boss.dmgMul, 9);
  assert.equal(s.boss.speedMul, 2);
  assert.equal(s.boss.castMul, 0.5);

  env.power = 0.25;
  env.players = [{}];
  s.boss.maxHp = 650;
  s.rescaleBossForParty(2, 1);
  assert.equal(s.boss.projMul, 1 + 0.015 + 0.04 + 0.04 * 0.25);
  assert.ok(s.boss.projMul < 1 + 0.015 + 0.04 + 0.04 * 1.5, 'fewer boons mean slower projectiles');

  env.power = 20;
  s.boss.maxHp = 1000;
  s.boss.order = 1; s.boss.cycle = 1;
  s.rescaleBossForParty(1, 1);
  assert.equal(s.boss.projMul, 1.6, 'projectile speed stays capped');
});

test('round 17: host drops a silent co-op guest after 30s of active play but keeps a hidden guest', () => {
  const calls = [];
  const mkConn = (peer) => ({ peer, close() { calls.push('close:' + peer); } });
  const connA = mkConn('a'), connB = mkConn('b'), connC = mkConn('c');
  const env = {
    net: { mode: 'host', pvp: false, conns: new Map([
      ['a', { conn: connA, player: { name: 'AUDIT' }, lastSeen: 1000 }],
      ['b', { conn: connB, player: { name: 'RIVAL' }, lastSeen: 1000 }],
      ['c', { conn: connC, player: { name: 'SIGNE' }, lastSeen: 1000, guestHidden: true }]
    ]) },
    game: { state: 'playing' },
    entrance: false,
    arenaEntranceActive() { return env.entrance; },
    closeConnQuietly(conn) { calls.push('close:' + conn.peer); },
    onHostConnClosed(conn) { calls.push('remove:' + conn.peer); env.net.conns.delete(conn.peer); }
  };
  const s = loadFns(['refreshHostPeerSeen', 'coopEntranceClock', 'dropSilentCoopGuest', 'checkSilentCoopGuests'], env);

  s.checkSilentCoopGuests(31000);
  assert.deepEqual(calls, [], 'exactly 30 s is not silence');
  s.checkSilentCoopGuests(31001);
  assert.deepEqual(calls, ['close:a', 'remove:a'], 'the first silent guest is closed and removed');
  assert.equal(s.net.conns.has('b'), true, 'only one silent guest is dropped per tick');
  assert.equal(s.net.conns.has('c'), true, 'a hidden guest is kept');
  calls.length = 0;
  s.checkSilentCoopGuests(31002);
  assert.deepEqual(calls, ['close:b', 'remove:b']);
  assert.equal(s.net.conns.has('c'), true, 'the hidden guest still stays after other drops');

  s.net.conns.get('c').lastSeen = 20000;
  s.checkSilentCoopGuests(60000);
  assert.deepEqual(calls, ['close:b', 'remove:b'], 'a hidden guest is never kicked');
  s.net.conns.get('c').guestHidden = false;
  s.net.conns.get('c').lastSeen = 1000;
  s.checkSilentCoopGuests(40000);
  assert.deepEqual(calls, ['close:b', 'remove:b', 'close:c', 'remove:c'], 'waking into silence still times out');

  // Entrance time never counts as silence: the clock is paused each tick.
  const d = { conn: mkConn('d'), player: { name: 'RIVAL' }, lastSeen: 1000 };
  s.net.conns.set('d', d);
  env.entrance = true;
  s.checkSilentCoopGuests(1000);
  s.checkSilentCoopGuests(90000);
  assert.equal(d.lastSeen, 90000, 'entrance pauses the guest clock without adding silence');
  assert.equal(s.net.conns.has('d'), true, 'no kick during the arena entrance');
  env.entrance = false;
  s.checkSilentCoopGuests(90001);
  assert.equal(s.net.conns.has('d'), true, 'the paused clock protects the guest after entrance');
  calls.length = 0;
  s.game.state = 'paused';
  s.checkSilentCoopGuests(130000);
  s.game.state = 'upgrade';
  s.checkSilentCoopGuests(130000);
  s.game.state = 'lobby';
  s.checkSilentCoopGuests(130000);
  assert.equal(s.net.conns.has('d'), true, 'paused, upgrade and lobby use their own rules');
  s.game.state = 'playing';
  s.net.pvp = true;
  s.checkSilentCoopGuests(130000);
  assert.equal(s.net.conns.has('d'), true, 'PvP rooms use their own rules');

  const tickCalls = [];
  const tickEnv = {
    SNAP_MS: 50, net: { mode: 'host', pvp: false, conns: new Map([['x', {}]]), lastSnapAt: 5000 },
    game: { state: 'playing', upgradeAt: 0 }, detailDocHidden() { return false; },
    arenaEntranceActive() { return false; },
    refreshHostPeerSeen() { tickCalls.push('refresh'); },
    checkSilentCoopGuests(now) { tickCalls.push('coop:' + now); },
    checkSilentPvpRivals(now) { tickCalls.push('pvp:' + now); },
    hostSendSnapshot() { tickCalls.push('snap'); }
  };
  const tick = loadFns(['coopGuestClockIdle', 'hostUpgradeAutoPick', 'hostNetTick'], tickEnv);
  tick.hostNetTick(5020);
  assert.deepEqual(tickCalls, ['coop:5020'], 'co-op host tick runs the guest timeout only in active play');
  tickCalls.length = 0;
  tickEnv.game.state = 'upgrade';
  tick.hostNetTick(5030);
  assert.deepEqual(tickCalls, ['refresh'], 'upgrade time refreshes the guest clock');
  tickCalls.length = 0;
  tickEnv.game.state = 'lobby';
  tick.hostNetTick(5040);
  assert.deepEqual(tickCalls, ['refresh'], 'lobby time refreshes the guest clock');
  tickCalls.length = 0;
  tickEnv.game.state = 'playing';
  tickEnv.net.pvp = true;
  tickEnv.net.lastSnapAt = 5040;
  tick.hostNetTick(5050);
  assert.deepEqual(tickCalls, ['pvp:5050'], 'PvP host tick keeps its rival timeout');
});

test('round 17: guest input acks advance only for sent sequence numbers', () => {
  const sent = [];
  const env = {
    net: {
      ackSupported: true, inputSeq: 2, lastAckedInputSeq: 0, lastInputSentSeq: 0,
      inputUnackedSince: 0, lastInputAt: 0, lastInputSentAt: 0, lastInputSig: '', dashRequest: false
    },
    input: { tapQueued: 0 }, INPUT_MS: 50, performance: { now: () => 2000 },
    guestCanSend() { return true; }, guestInputUrgent() { return false; },
    getLocalPlayer() { return null; }, guestUpdateAim() {}, getMoveInput() { return { x: 0, y: 0 }; },
    buildGuestInput() { return { t: 'in', x: 0, y: 0, a: 0, atk: false, blk: false, tap: 0, d: false }; },
    inputSignature() { return 'move'; }, guestInputDue() { return true; },
    sendGuest(msg) { sent.push(msg); },
    finiteOr: (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb)
  };
  const s = loadFns(['guestSendInput', 'noteGuestInputAck', 'noteGuestInputSent'], env);

  s.guestSendInput(false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].sq, 3);
  assert.equal(s.net.lastInputSentSeq, 3);
  assert.equal(s.net.inputUnackedSince, 2000, 'the unacked clock starts at the first unacknowledged send');
  env.performance.now = () => 2500;
  s.guestSendInput(false);
  assert.equal(s.net.inputUnackedSince, 2000, 'another send does not reset the clock');
  s.noteGuestInputAck(2);
  assert.equal(s.net.lastAckedInputSeq, 2);
  assert.equal(s.net.inputUnackedSince, 0, 'any ack progress clears the stall even while later packets are in flight');
  s.net.inputUnackedSince = 3000;
  s.noteGuestInputAck(2);
  assert.equal(s.net.inputUnackedSince, 3000, 'a duplicate ack does not clear the stall');
  s.noteGuestInputAck(4);
  assert.equal(s.net.lastAckedInputSeq, 4);
  assert.equal(s.net.inputUnackedSince, 0);

  s.net.inputUnackedSince = 3000;
  s.net.ackSupported = false;
  s.noteGuestInputAck(9);
  assert.equal(s.net.lastAckedInputSeq, 4, 'an old host without ack support is ignored');
  assert.equal(s.net.inputUnackedSince, 3000);
  assert.match(functionSource('applySnapshotPlayer'), /if \(p\.isLocal\) noteGuestInputAck\(o\.sq\);/);
  env.performance.now = () => 6000;
  s.net.ackSupported = true;
  s.net.inputUnackedSince = 0;
  s.net.lastInputSentSeq = 0;
  s.guestSendInput(false);
  assert.equal(s.net.inputUnackedSince, 6000, 'the first unacked send after a progress clears restarts the clock');
  env.performance.now = () => 6500;
  s.guestSendInput(false);
  assert.equal(s.net.inputUnackedSince, 6000, 'continuous sends keep the original stall timestamp');
  s.noteGuestInputAck(s.net.lastInputSentSeq);
  assert.equal(s.net.inputUnackedSince, 0, 'a live ack clears a continuous-movement stall clock');
});

test('round 17: co-op host silence covers 7s of unacknowledged guest input', () => {
  const calls = [];
  const env = {
    net: {
      pvp: false, welcome: true, lastHostSeenAt: 5000, ackSupported: true,
      inputUnackedSince: 0
    },
    game: { state: 'playing' },
    handlePvpHostLost() { calls.push('pvpLost'); },
    handleCoopHostLost() { calls.push('coopLost'); },
    guestSendInput(force) { calls.push('input:' + force); }
  };
  const s = loadFns(['isPvpHostSilent', 'isCoopHostSilent', 'guestNetTick'], env);

  s.guestNetTick(8000);
  assert.deepEqual(calls, ['input:false'], 'live snapshots and acks keep the guest playing');
  calls.length = 0;
  s.net.inputUnackedSince = 1000;
  assert.equal(s.isCoopHostSilent(8000), false, 'exactly 7 s unacked is not a timeout');
  assert.equal(s.isCoopHostSilent(8001), true);
  s.guestNetTick(8001);
  assert.deepEqual(calls, ['coopLost'], 'stalled inputs end co-op even while snapshots still arrive');
  calls.length = 0;

  s.net.inputUnackedSince = 1000;
  s.net.lastHostSeenAt = 7990;
  s.game.state = 'playing';
  s.guestNetTick(8001);
  assert.deepEqual(calls, ['coopLost']);

  calls.length = 0;
  s.net.inputUnackedSince = 1000;
  s.net.lastHostSeenAt = 19000;
  s.game.state = 'upgrade';
  s.guestNetTick(20000);
  assert.deepEqual(calls, [], 'a fresh host in the upgrade screen does not time out from old input frames');
  assert.equal(s.net.inputUnackedSince, 0, 'leaving play clears the unacked clock');
  s.game.state = 'playing';
  s.net.lastHostSeenAt = 19990;
  s.guestNetTick(20001);
  assert.deepEqual(calls, ['input:false'], 'the next round starts with a fresh ack clock');

  calls.length = 0;
  s.net.pvp = true;
  s.net.lastHostSeenAt = 19990;
  s.net.inputUnackedSince = 1000;
  assert.equal(s.isCoopHostSilent(20001), false, 'PvP keeps its own host/rival checks');
  s.guestNetTick(20001);
  assert.deepEqual(calls, ['input:false']);
});

test('round 17: welcome and snapshots carry ack support, input seq and hidden-guest flags', () => {
  const r1 = (v) => Math.round(v * 10) / 10;
  const r2 = (v) => Math.round(v * 100) / 100;
  const p = {
    netId: 2, slot: 1, name: 'RIVAL', classId: 'halvar', netInputSeq: 77,
    x: 10.12, y: 20.45, knockX: 0, knockY: 0, hp: 100, maxHp: 100, aimAngle: 0, aimX: 1, aimY: 0,
    faceX: 1, faceAng: 0, walkT: 0, moving: false, charging: false, chargeT: 0, chargeHoldT: 0,
    chargeReadyT: 0, chargeExpiredHold: false, stam: 100, blocking: false, blockHitT: 0,
    blockBroken: false, comboIndex: 0, lastAttackEnd: 0, dashT: 0, dashCd: 0, dashDir: { x: 0, y: 0 },
    hurtInvuln: 0, dead: false, deathT: 0, flashT: 0
  };
  const snap = loadFns(['snapPlayer', 'snapInputSeq'], {
    r1, r2,
    snapFlag: (v) => (v ? 1 : 0), snapR2: (v) => Math.round((v || 0) * 100) / 100,
    snapStam: () => 100, snapPlayerAttack: () => null
  });
  assert.equal(snap.snapPlayer(p, false).sq, 77, 'live snapshots include the last accepted input seq');
  assert.equal(snap.snapPlayer(Object.assign({}, p, { netInputSeq: undefined }), false).sq, 0);

  let welcome = null;
  const welEnv = {
    net: { code: 'ABC123', pvp: false, modeId: 'pve' }, game: { difficulty: 'normal' },
    safeSend(conn, msg) { welcome = msg; }
  };
  loadFns(['resendWelcome'], welEnv).resendWelcome({}, { netId: 2, slot: 1, name: 'RIVAL', classId: 'halvar' });
  assert.equal(welcome.ak, 1, 'new hosts advertise input-ack support');

  const rosterNet = {
    welcome: false, pvp: false, lastSnapSeq: 9, inputSeq: 4, ackSupported: false,
    lastAckedInputSeq: 7, lastInputSentSeq: 8, inputUnackedSince: 555, myId: 0,
    lastHostSeenAt: 0, code: '', status: '', pickClass: null, modeId: 'pve'
  };
  const data = { pv: 0, md: 'pve', id: 2, ak: 1, df: 'normal', cl: 'sigrun', name: 'SIGNE' };
  const guestEnv = {
    net: rosterNet, game: { state: 'menu', difficulty: 'normal' },
    normalizePvpMode: () => 'pve', finiteOr: (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb),
    performance: { now: () => 1234 }, applyGuestWelcomeSaga() {}, clearGuestJoinTimers() {},
    resetInput() {}, restoreMenuButtons() {}, difficultyFor: (id) => ({ id }),
    guestWelcomeRoster() { return []; }, showLobby() {}, setLobbyStatus() {}
  };
  const guest = loadFns(['guestHandleWelcome'], guestEnv);
  guest.guestHandleWelcome(data);
  assert.equal(rosterNet.ackSupported, true);
  assert.equal(rosterNet.lastAckedInputSeq, 0);
  assert.equal(rosterNet.lastInputSentSeq, 0);
  assert.equal(rosterNet.inputUnackedSince, 0);
  assert.equal(rosterNet.myId, 2);
  assert.equal(rosterNet.lastHostSeenAt, 1234);

  rosterNet.welcome = false;
  rosterNet.ackSupported = true;
  guest.guestHandleWelcome({ pv: 0, md: 'pve', id: 2, df: 'normal', cl: 'sigrun', name: 'SIGNE' });
  assert.equal(rosterNet.ackSupported, false, 'an older host without ak never enables the ack timeout');

  const calls = [];
  const conn = { peer: 'p' };
  const entry = { conn, player: { netId: 1 }, lastSeen: 0 };
  const hostEnv = {
    net: { conns: new Map([['p', entry]]) }, performance: { now: () => 5000 },
    allowNetMessage() { return true; }, acceptHostMessage() { return true; },
    hostHandleJoin() { calls.push('join'); },
    guestMessageHandler(type) { return type === 'in' ? hostEnv.hostHandleInput : null; },
    hostHandleInput(conn2, player, msg) { calls.push(msg.c ? 'cancel' : 'move'); }
  };
  const host = loadFns(['dispatchHostMessage', 'onHostData'], hostEnv);
  host.onHostData(conn, { t: 'in', c: 1, sq: 1 });
  assert.equal(entry.guestHidden, true, 'a cancel packet marks the guest hidden');
  assert.equal(entry.lastSeen, 5000);
  host.onHostData(conn, { t: 'in', sq: 2 });
  assert.equal(entry.guestHidden, false, 'the next real input clears the hidden flag');
  host.onHostData(conn, { t: 'in', sq: 3 });
  assert.equal(entry.guestHidden, false);
  host.onHostData(conn, { t: 'name', name: 'AUDIT' });
  assert.equal(entry.guestHidden, false);
  assert.deepEqual(calls, ['cancel', 'move', 'move']);

  const wakeNet = { mode: 'guest', welcome: true, lastHostSeenAt: 1, inputUnackedSince: 555, hiddenAt: 0 };
  const wake = loadFns(['noteVisibleWake'], { net: wakeNet, game: { state: 'playing' }, holdUpgradeLock() {}, performance: { now: () => 9000 }, guestSendInput() {} });
  wake.noteVisibleWake();
  assert.equal(wakeNet.lastHostSeenAt, 9000);
  assert.equal(wakeNet.inputUnackedSince, 0, 'waking gives the guest a fresh 7 s ack window');
});
