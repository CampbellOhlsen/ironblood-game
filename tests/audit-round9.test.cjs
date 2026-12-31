'use strict';

// Audit round 9: TURN fetch failures (HTTP errors, bad JSON shapes, turn-less
// payloads) must not be cached as success; valid Metered entries (including
// stuns:) must survive validation; and a real rejoin must still replace a
// stale link while old stale traffic stays ignored.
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

const TURN_FNS = [
  'cloneIceServer', 'isTurnIceServer', 'turnPriority', 'mergeNetIceServers',
  'netTurnCredentialsUrl', 'loadNetIceServers', 'netPeerOptions'
];

test('audit round 9: failed TURN responses retry instead of caching STUN-only and valid stuns URLs are kept', async () => {
  const STUN = [{ urls: ['stun:a.example:19302'] }];
  const valid = [
    { urls: 'stun:stun.relay.metered.ca:80' },
    { urls: ['turn:g.example:80'], username: 'u', credential: 'p' },
    { urls: ['turns:g.example:443?transport=tcp', 'stuns:g.example:5349'], username: 'u', credential: 'p' }
  ];
  let mode = 'http503';
  let calls = 0;
  const ctx = loadFns(TURN_FNS, {
    NET_STUN_SERVERS: STUN,
    NET_TURN_CREDENTIALS_URL: 'https://example.test/turn',
    netIceServers: STUN.slice(), netIceLoaded: false, netIcePromise: null,
    window: {},
    fetch: async () => {
      calls++;
      if (mode === 'http503') return { ok: false, status: 503, json: async () => valid };
      if (mode === 'object') return { ok: true, json: async () => ({ error: 'bad key' }) };
      if (mode === 'empty') return { ok: true, json: async () => [] };
      if (mode === 'badurl') return { ok: true, json: async () => [{ urls: 'turn:bad.example\n', username: 'u', credential: 'p' }] };
      return { ok: true, json: async () => valid };
    }
  });

  for (const m of ['http503', 'object', 'empty', 'badurl']) {
    mode = m;
    const before = calls;
    const out = await ctx.loadNetIceServers();
    assert.equal(calls, before + 1, m + ' attempts a fetch');
    assert.equal(JSON.stringify(out), JSON.stringify(STUN), m + ' falls back to STUN only');
    assert.equal(ctx.netIcePromise, null, m + ' clears the cached promise for a later retry');
  }

  mode = 'valid';
  const loaded = await ctx.loadNetIceServers();
  assert.equal(ctx.netIcePromise !== null, true, 'a valid response is cached');
  const flat = loaded.map((s) => Array.isArray(s.urls) ? s.urls.join(',') : s.urls).join(' ');
  assert.match(flat, /turn:g\.example:80/, 'valid UDP TURN entry is kept');
  assert.match(flat, /turns:g\.example:443\?transport=tcp/, 'valid TLS TURN entry is kept');
  assert.match(flat, /stuns:g\.example:5349/, 'valid stuns URL is not dropped');
  assert.doesNotMatch(flat, /stun:stun\.relay\.metered\.ca/, 'fetched STUN stays out of the merged TURN list');
  assert.doesNotMatch(flat, /bad\.example/, 'newline-injected URL is rejected');
  assert.equal(ctx.netPeerOptions().config.iceServers[0].urls[0], 'stun:a.example:19302', 'STUN stays first');
  assert.equal(ctx.netPeerOptions(true).config.iceTransportPolicy, 'relay', 'relay-only override still works');

  const before = calls;
  await ctx.loadNetIceServers();
  assert.equal(calls, before, 'a successful load is not fetched again');
});

test('audit round 9: a real rejoin replaces a stale link while old traffic stays ignored, and a live duplicate join refreshes its clock', () => {
  let now = 5000;
  const closed = [], removed = [], added = [], welcomed = [];
  const oldConn = { peer: 'p', close() { closed.push('old'); } };
  const newConn = { peer: 'p', close() { closed.push('new'); } };
  const nextConn = { peer: 'p', close() { closed.push('next'); } };
  const oldPlayer = { name: 'SIGNE', slot: 0 };
  const newPlayer = { name: 'SIGNE', slot: 0 };
  const oldEntry = { conn: oldConn, player: oldPlayer, lastSeen: 1000, guestHidden: false };
  const env = {
    net: { mode: 'host', pvp: false, conns: new Map([['p', oldEntry]]) },
    game: { state: 'playing' },
    performance: { now: () => now },
    HOST_HANDLERS: {}, HOST_MSG_MAX: 120, NET_MSG_WINDOW_MS: 1000, netMsgBudget: new WeakMap(),
    players: [], maxPlayers: () => 4,
    refuseHostJoin: () => false, nextFreeSlot: () => 0,
    defaultPlayerName: () => 'BJORN',
    resolveRoomName: () => ({ rejected: false, name: 'SIGNE' }),
    addGuestPlayer(conn, data, slot, joinRes) {
      env.net.conns.set(conn.peer, { conn, player: newPlayer, lastSeen: now, guestHidden: false });
      added.push(conn);
    },
    removePlayerFromRaid(p) { removed.push(p); },
    resendWelcome(conn, p) { welcomed.push([conn, p]); }
  };
  const s = loadFns([
    'allowPeerReplace', 'replaceStaleConn', 'hostHandleJoin', 'allowNetMessage',
    'acceptHostMessage', 'guestMessageHandler', 'dispatchHostMessage', 'hostHandleAlive', 'onHostData'
  ], env);
  s.HOST_HANDLERS.alive = s.hostHandleAlive;
  s.HOST_HANDLERS.in = (conn, p, data) => { env.lastInput = { conn, p, data }; };

  // A real reconnect joins on a fresh connection with the same peer id.
  s.onHostData(newConn, { t: 'join', name: 'SIGNE', cl: 'bjorn' });
  assert.deepEqual(closed, ['old'], 'the stale old link is closed');
  assert.deepEqual(removed, [oldPlayer], 'the old player is removed before the replacement is added');
  assert.deepEqual(added, [newConn], 'the replacement join is accepted');
  const entry = env.net.conns.get('p');
  assert.equal(entry.conn, newConn, 'the live entry now points at the new connection');
  assert.equal(entry.player, newPlayer);

  // Late/stale traffic from the old link must not touch or dispatch to the new player.
  env.lastInput = undefined;
  s.onHostData(oldConn, { t: 'in', x: 1, y: 1, c: 1 });
  s.onHostData(oldConn, { t: 'alive' });
  assert.equal(env.lastInput, undefined, 'stale input is ignored after the replacement');
  assert.equal(entry.guestHidden, false, 'stale cancel does not mark the new guest away');
  assert.equal(entry.lastSeen, 5000, 'stale alive does not refresh the new guest clock');

  // The new link still works.
  now = 6000;
  s.onHostData(newConn, { t: 'in', x: 0, y: 0, c: 0 });
  assert.equal(env.lastInput.conn, newConn, 'live input reaches the new player');
  assert.equal(entry.lastSeen, 6000, 'live input refreshes the clock');

  // A dropped guest (entry removed) can join again on another fresh link.
  env.net.conns.delete('p');
  now = 7000;
  const fresh = { peer: 'p', close() { closed.push('fresh'); } };
  s.onHostData(fresh, { t: 'join', name: 'SIGNE', cl: 'bjorn' });
  assert.equal(env.net.conns.get('p').conn, fresh, 'a dropped guest can rejoin');
  assert.equal(added[added.length - 1], fresh);

  // A duplicate join on the live link is traffic: it refreshes lastSeen and resends welcome.
  const live = env.net.conns.get('p');
  live.lastSeen = 7000;
  now = 12000;
  s.onHostData(fresh, { t: 'join', name: 'SIGNE', cl: 'bjorn' });
  assert.equal(live.lastSeen, 12000, 'live duplicate join refreshes the guest clock');
  assert.equal(welcomed.length, 1);
  assert.equal(welcomed[0][0], fresh);
});
