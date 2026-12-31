'use strict';

// Audit round 10: URL validation must reject empty-host and control-character
// ICE URLs, and a closed stale connection must not deliver messages or reclaim
// a live guest through join/replacement after the live-connection checks.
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

test('audit round 10: ICE URL validation rejects empty hosts, whitespace and control characters while keeping valid URLs', () => {
  const ctx = loadFns(['cloneIceServer'], {});
  for (const bad of ['turn:', 'turns:', 'stun:', 'stuns:', 'turn:a b', 'turn:a.example\n', 'turn:a.example\r', 'turn:a.example\t', 'turn:a\u0000b', 'turn:a\u007fb', 'http://a.example', 'turn:x'.repeat(70)]) {
    assert.equal(ctx.cloneIceServer({ urls: bad }), null, JSON.stringify(bad) + ' is rejected');
  }
  const ok = ctx.cloneIceServer({ urls: ['turn:g.example:80?transport=udp', 'turns:g.example:443?transport=tcp', 'stun:a.example:3478', 'stuns:b.example:5349'], username: 'u', credential: 'p' });
  assert.ok(ok, 'valid mixed URL array is kept');
  assert.deepEqual(Array.from(ok.urls), [
    'turn:g.example:80?transport=udp',
    'turns:g.example:443?transport=tcp',
    'stun:a.example:3478',
    'stuns:b.example:5349'
  ]);
  assert.equal(ok.username, 'u');
  assert.equal(ok.credential, 'p');
  const nine = Array.from({ length: 10 }, (_, i) => 'turn:r' + i + '.example:80');
  const capped = ctx.cloneIceServer({ urls: nine });
  assert.equal(capped.urls.length, 8, 'at most 8 URLs per server');
  const longCred = ctx.cloneIceServer({ urls: 'turn:g.example:80', username: 'u', credential: 'c'.repeat(500) });
  assert.equal(longCred.credential.length, 256, 'credentials are capped at 256 characters');
});

test('audit round 10: closed stale connections cannot deliver data or reclaim a live guest through join', () => {
  const delivered = [];
  const fake = { peer: 'p', open: false, on(ev, fn) { this['on_' + ev] = fn; } };
  const listen = loadFns(['handleHostConnection'], {
    net: { mode: 'host' },
    onHostData(conn, data) { delivered.push([conn, data]); },
    registerHostConn() {}
  });
  listen.handleHostConnection(fake);
  fake.on_data({ t: 'join', name: 'SIGNE' });
  assert.equal(delivered.length, 0, 'data from a closed connection is not delivered');
  fake.open = true;
  fake.on_data({ t: 'join', name: 'SIGNE' });
  assert.equal(delivered.length, 1, 'data from an open connection is delivered');

  const live = { peer: 'p', open: true };
  const closed = { peer: 'p', open: false };
  const replacementCalls = [];
  const added = [];
  const env = {
    net: { mode: 'host', pvp: false, conns: new Map([['p', { conn: live, player: { name: 'OLD', slot: 0 }, lastSeen: 1 }]]) },
    game: { state: 'playing' },
    players: [], maxPlayers: () => 4,
    safeSend() {}, closeConnSoon() {},
    defaultPlayerName: () => 'BJORN',
    resolveRoomName: () => ({ rejected: false, name: 'SIGNE' }),
    rejectGuestName() { throw new Error('valid name must not be rejected'); },
    replaceStaleConn(conn, entry) { replacementCalls.push([conn, entry]); },
    addGuestPlayer(conn) { added.push(conn); },
    refuseHostJoin() { return false; },
    nextFreeSlot: () => 0
  };
  const host = loadFns(['allowPeerReplace', 'refuseHostJoin', 'hostHandleJoin'], env);
  const entry = env.net.conns.get('p');
  host.hostHandleJoin(closed, { t: 'join', name: 'SIGNE', cl: 'bjorn' }, entry);
  assert.equal(replacementCalls.length, 0, 'closed connection cannot replace the live guest');
  assert.equal(added.length, 0, 'closed connection adds no player');
  assert.equal(env.net.conns.get('p').conn, live, 'live entry stays live');
  host.hostHandleJoin(closed, { t: 'join', name: 'SIGNE', cl: 'bjorn' }, null);
  assert.equal(added.length, 0, 'closed connection cannot join a fresh room either');
  const freshOpen = { peer: 'p', open: true };
  host.hostHandleJoin(freshOpen, { t: 'join', name: 'SIGNE', cl: 'bjorn' }, entry);
  assert.equal(replacementCalls.length, 1, 'a valid open rejoin still replaces the stale link');
  assert.equal(replacementCalls[0][0], freshOpen);
  assert.equal(added[0], freshOpen, 'the open replacement is added');
});
