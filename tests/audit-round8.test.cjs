'use strict';

// Audit round 8: host message ownership (stale/duplicate links must not refresh
// a live guest's clock or away flag) and hardened TURN credential loading
// (timeout, retry after failure, bounded/validated remote entries).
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

test('audit round 8: stale or duplicate connections cannot refresh a guest clock or away flag', () => {
  let now = 5000;
  const calls = [];
  const live = { peer: 'p', open: true, close() {} };
  const stale = { peer: 'p', open: true, close() {} };
  const guest = { name: 'SIGNE' };
  const entry = { conn: live, player: guest, lastSeen: 1000, guestHidden: true };
  const env = {
    net: { mode: 'host', pvp: false, conns: new Map([['p', entry]]) },
    game: { state: 'playing' },
    performance: { now: () => now },
    HOST_HANDLERS: {}, HOST_MSG_MAX: 120, NET_MSG_WINDOW_MS: 1000, netMsgBudget: new WeakMap(),
    hostHandleJoin(conn, data, e) { calls.push(['join', conn, data, e]); }
  };
  const s = loadFns([
    'allowNetMessage', 'acceptHostMessage', 'guestMessageHandler', 'dispatchHostMessage',
    'hostHandleAlive', 'onHostData'
  ], env);
  s.HOST_HANDLERS.alive = s.hostHandleAlive;
  s.HOST_HANDLERS.in = (conn, p, data) => calls.push(['in', conn, p, data]);

  // A duplicate link with the same peer id must not touch the live entry.
  s.onHostData(stale, { t: 'in', x: 1, y: 1, c: 0 });
  assert.equal(entry.lastSeen, 1000, 'stale input does not refresh the live guest clock');
  assert.equal(entry.guestHidden, true, 'stale input does not clear the away flag');
  s.onHostData(stale, { t: 'alive' });
  assert.equal(entry.lastSeen, 1000, 'stale alive does not refresh the live guest clock');
  assert.deepEqual(calls, [], 'stale messages are never dispatched');
  s.onHostData({ peer: 'ghost', open: true }, { t: 'alive' });
  assert.equal(env.net.conns.size, 1, 'unknown connections do not create entries');

  // The live link still refreshes its clock and can clear the away flag.
  s.onHostData(live, { t: 'alive' });
  assert.equal(entry.lastSeen, 5000, 'live alive refreshes the guest clock');
  assert.equal(entry.guestHidden, true, 'alive does not clear the away flag');
  s.onHostData(live, { t: 'in', x: 0, y: 0, c: 0 });
  assert.equal(entry.guestHidden, false, 'live regular input clears the away flag');
  s.onHostData(stale, { t: 'in', c: 1 });
  assert.equal(entry.guestHidden, false, 'stale cancel cannot mark the live guest away');
  assert.equal(calls.filter((c) => c[0] === 'in').length, 1, 'only the live input was dispatched');

  // Join messages still reach the join handler (it replaces a stale link itself).
  s.onHostData(stale, { t: 'join', code: 'X' });
  assert.equal(calls.filter((c) => c[0] === 'join').length, 1);

  // The per-connection budget still caps the alive path too.
  now = 9000;
  for (let i = 0; i < 130; i++) s.onHostData(live, { t: 'alive' });
  assert.equal(entry.lastSeen, 9000);
  now = 9500;
  s.onHostData(live, { t: 'alive' });
  assert.equal(entry.lastSeen, 9000, 'over-budget alive is dropped and does not refresh the clock');
  now = 10001;
  s.onHostData(live, { t: 'alive' });
  assert.equal(entry.lastSeen, 10001, 'a new 1 s window accepts messages again');
});

test('audit round 8: failed TURN fetch retries later and remote ICE entries are validated and bounded', async () => {
  const STUN = [{ urls: ['stun:a.example:19302'] }, { urls: 'stun:b.example:3478' }];
  let calls = 0;
  const fetched = [];
  const hostile = [
    null,
    { urls: ['http://evil.example/x', 'javascript:alert(1)', 'turn:ok.example:80'], username: 'u', credential: 'p' },
    { urls: 'turns:ok.example:443?transport=tcp', username: 'x'.repeat(500), credential: {} },
    { urls: 'stun:should-not-copy.example:3478' }
  ];
  for (let i = 0; i < 80; i++) hostile.push({ urls: 'turn:r' + i + '.example:80' });
  const ctx = loadFns(TURN_FNS, {
    NET_STUN_SERVERS: STUN,
    NET_TURN_CREDENTIALS_URL: 'https://example.test/turn',
    netIceServers: STUN.slice(), netIceLoaded: false, netIcePromise: null,
    window: {},
    fetch: async (url) => {
      calls++;
      fetched.push(url);
      if (calls === 1) throw new Error('network down');
      return { ok: true, json: async () => hostile };
    }
  });

  const first = await ctx.loadNetIceServers();
  assert.equal(calls, 1);
  assert.equal(ctx.netIcePromise, null, 'a failed fetch clears the cached promise for a retry');
  assert.equal(ctx.netIceLoaded, true);
  assert.deepEqual(first.map((s) => s.urls), STUN.map((s) => s.urls), 'failure falls back to STUN only');

  const second = await ctx.loadNetIceServers();
  assert.equal(calls, 2, 'the next load retries after a failure');
  assert.match(fetched[0], /example\.test\/turn/);
  assert.equal(second.length, STUN.length + 12, 'remote TURN entries are capped at 12');
  const flat = second.map((s) => Array.isArray(s.urls) ? s.urls.join(',') : s.urls).join(' ');
  assert.doesNotMatch(flat, /http:|javascript:|should-not-copy/, 'bad schemes and fetched STUN duplicates are dropped');
  const turn = second.find((s) => String(s.urls) === 'turn:ok.example:80');
  assert.ok(turn, 'valid TURN entry is kept');
  assert.equal(turn.username, 'u');
  assert.equal(turn.credential, 'p');
  const tls = second.find((s) => String(s.urls).includes('turns:ok.example:443'));
  assert.ok(tls, 'valid TLS TURN entry is kept');
  assert.equal(tls.username.length, 256, 'over-long username is bounded');
  assert.equal(Object.prototype.hasOwnProperty.call(tls, 'credential'), false, 'non-string credential is dropped');
  assert.match(String(ctx.netPeerOptions().config.iceServers[0].urls), /^stun:a\.example/, 'STUN stays first');
  assert.equal(ctx.netPeerOptions(true).config.iceTransportPolicy, 'relay', 'relay-only override still works');

  await ctx.loadNetIceServers();
  assert.equal(calls, 2, 'a successful load is cached and does not fetch again');
});

test('audit round 8: a hanging TURN fetch aborts after 5 s and retries on the next join attempt', async () => {
  const STUN = [{ urls: 'stun:a.example:19302' }];
  let timerFn = null, timerMs = 0, cleared = false, calls = 0, aborted = false;
  class FakeAbortController {
    constructor() {
      this.signal = { addEventListener: (ev, fn) => { if (ev === 'abort') this._onAbort = fn; } };
    }
    abort() {
      aborted = true;
      if (this._onAbort) this._onAbort();
    }
  }
  const ctx = loadFns(TURN_FNS, {
    NET_STUN_SERVERS: STUN,
    NET_TURN_CREDENTIALS_URL: 'https://example.test/turn',
    netIceServers: STUN.slice(), netIceLoaded: false, netIcePromise: null,
    window: {}, AbortController: FakeAbortController,
    setTimeout(fn, ms) { timerFn = fn; timerMs = ms; return 1; },
    clearTimeout() { cleared = true; },
    fetch(url, opts) {
      calls++;
      return new Promise((resolve, reject) => {
        if (calls === 1) opts.signal.addEventListener('abort', () => reject(new Error('aborted')));
        else resolve({ ok: true, json: async () => [] });
      });
    }
  });

  const pending = ctx.loadNetIceServers();
  assert.equal(timerMs, 5000, 'TURN fetch has a 5 s timeout');
  assert.equal(typeof timerFn, 'function');
  timerFn();
  const fallback = await pending;
  assert.equal(aborted, true, 'the hanging fetch is aborted');
  assert.equal(calls, 1);
  assert.equal(cleared, true, 'the timeout timer is cleared on failure');
  assert.equal(ctx.netIcePromise, null, 'timeout clears the promise so a retry can run');
  assert.equal(JSON.stringify(fallback), JSON.stringify(STUN), 'fallback keeps STUN while offline');

  const again = await ctx.loadNetIceServers();
  assert.equal(calls, 2, 'next attempt fetches TURN credentials again');
  assert.equal(JSON.stringify(again), JSON.stringify(STUN));
});
