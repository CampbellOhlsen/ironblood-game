'use strict';

// VPN / restrictive-network join fix: host and guest Peer configs carry STUN
// first plus TURN relays (including TCP/TLS 443) fetched from a browser-safe
// Metered credential endpoint, a relay-only guest can still join, and a failed
// join shows the network-blocked message with a working retry button.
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

const STUN_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' }
];
const METERED_ICE = [
  { urls: 'stun:stun.relay.metered.ca:80' },
  { urls: 'turn:global.relay.metered.ca:80', username: 'test-user', credential: 'test-pass' },
  { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username: 'test-user', credential: 'test-pass' },
  { urls: 'turn:global.relay.metered.ca:443', username: 'test-user', credential: 'test-pass' },
  { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: 'test-user', credential: 'test-pass' }
];

function loadFns(names, extra) {
  const ctx = Object.assign({ console, __code: [] }, extra || {});
  for (const name of names) ctx.__code.push(functionSource(name));
  vm.createContext(ctx);
  vm.runInContext(ctx.__code.join('\n'), ctx);
  return ctx;
}

function relayEnv(extra) {
  const timers = [];
  const sent = [];
  const conns = [];
  class FakePeer {
    constructor(id, opts) {
      if (id && typeof id === 'object') { opts = id; id = undefined; }
      this.id = id; this.opts = opts; this.listeners = {}; this.destroyed = false;
      FakePeer.last = this;
    }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    emit(ev, arg) { for (const fn of (this.listeners[ev] || []).slice()) fn(arg); }
    connect(id) {
      const conn = {
        peer: id, open: false, listeners: {},
        on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
        emit(ev, arg) { for (const fn of (this.listeners[ev] || []).slice()) fn(arg); },
        close() { conn.closed = true; }
      };
      conns.push(conn);
      return conn;
    }
    destroy() { this.destroyed = true; }
  }
  const env = Object.assign({
    Peer: FakePeer, FakePeer, conns, sent, timers,
    window: {},
    save: { name: 'SIGNE', boonsSeen: [], boonsPicked: [] },
    net: {
      mode: 'guest', code: 'ABC123', hostId: 'ironblood-abc123', peer: null, welcome: false,
      joinAttempts: 0, conn: null, retryTimer: null, timeoutTimer: null, pickClass: 'bjorn'
    },
    game: { state: 'connecting' },
    setTimeout(fn, ms) { const t = { fn, ms, cleared: false }; timers.push(t); return t; },
    clearTimeout(t) { if (t) t.cleared = true; },
    safeSend(conn, msg) { sent.push(msg); },
    setMenuStatus() {},
    handleGuestConnectFail() {},
    handleGuestData(data) { if (data && data.t === 'welcome') env.net.welcome = true; },
    onGuestPeerOpenEvent() {}, onGuestPeerErrorEvent() {}, onGuestPeerDisconnectedEvent() {}
  }, extra || {});
  return env;
}

test('vpn join fix: Peer config puts STUN first and adds Metered TURN entries including TCP/TLS 443', async () => {
  const fetched = [];
  const ctx = loadFns([
    'cloneIceServer', 'isTurnIceServer', 'turnPriority', 'mergeNetIceServers', 'netTurnCredentialsUrl', 'loadNetIceServers', 'netPeerOptions'
  ], {
    NET_STUN_SERVERS: STUN_SERVERS,
    NET_TURN_CREDENTIALS_URL: 'https://asctestingserver.metered.live/api/v1/turn/credentials?apiKey=test',
    netIceServers: STUN_SERVERS.slice(), netIceLoaded: false, netIcePromise: null,
    window: {},
    fetch: async (url) => {
      fetched.push(url);
      return { ok: true, json: async () => METERED_ICE };
    }
  });
  const loaded = await ctx.loadNetIceServers();
  assert.equal(fetched.length, 1, 'TURN credentials are fetched from configuration');
  assert.match(fetched[0], /metered\.live\/api\/v1\/turn\/credentials/);
  assert.equal(loaded[0].urls[0], 'stun:stun.l.google.com:19302', 'STUN stays first');
  assert.equal(loaded[1].urls, 'stun:stun.cloudflare.com:3478', 'second STUN entry stays');
  const urls = loaded.flatMap((s) => Array.isArray(s.urls) ? s.urls : [s.urls]);
  assert.ok(urls.includes('turn:global.relay.metered.ca:80'), 'UDP TURN entry present');
  assert.ok(urls.includes('turn:global.relay.metered.ca:80?transport=tcp'), 'TCP 80 TURN entry present');
  assert.ok(urls.includes('turn:global.relay.metered.ca:443'), 'UDP 443 TURN entry present');
  assert.ok(urls.includes('turns:global.relay.metered.ca:443?transport=tcp'), 'TLS 443 TCP TURN entry present');
  assert.equal(loaded.filter((s) => String(s.urls).includes('global.relay.metered.ca')).length, 4, 'all TURN relays kept');
  assert.match(String(loaded[2].urls), /^turns:global\.relay\.metered\.ca:443\?transport=tcp$/, 'TLS 443 TCP relay is tried first');
  assert.equal(loaded.some((s) => s.urls === 'stun:stun.relay.metered.ca:80'), false, 'fetched STUN is not duplicated');
  assert.equal(loaded.find((s) => String(s.urls).includes('443?transport=tcp')).username, 'test-user', 'credential stays with relay');
  const direct = ctx.netPeerOptions();
  assert.equal(direct.debug, 0);
  assert.equal(direct.config.iceServers[0].urls[0], 'stun:stun.l.google.com:19302');
  assert.equal(direct.config.iceTransportPolicy, undefined, 'normal play keeps direct-then-relay order');
  assert.equal(ctx.netPeerOptions(true).config.iceTransportPolicy, 'relay', 'relay-only override is available to a test harness');
  assert.match(game, /NET_TURN_CREDENTIALS_URL = 'https:\/\/asctestingserver\.metered\.live\/api\/v1\/turn\/credentials/);
  assert.doesNotMatch(game, /openrelayproject/, 'retired Open Relay login is not used');
  assert.doesNotMatch(game, /credential:\s*'test-pass'/, 'no TURN password literal is stored');
});

test('vpn join fix: host and guest both build their Peer with STUN and TURN including TCP 443', () => {
  const netIce = [STUN_SERVERS[0], STUN_SERVERS[1]].concat(METERED_ICE.filter((s) => String(s.urls).includes('turn')));
  const hostCtx = loadFns([
    'clearHostOpenTimer', 'retryHostRoomCode', 'retryHostSignalling', 'isRetryableHostError',
    'hostOpenFailed', 'failHostPeer', 'onHostPeerError', 'onHostOpenTimeout', 'onHostPeerOpen',
    'onHostPeerDisconnected', 'onHostPeerErrorEvent', 'cloneIceServer', 'netPeerOptions', 'connectAsHost'
  ], {
    Peer: (function () {
      class HostPeer { constructor(id, opts) { this.id = id; this.opts = opts; this.l = {}; HostPeer.last = this; } on(e, f) { this.l[e] = f; } }
      return HostPeer;
    })(),
    NET_STUN_SERVERS: STUN_SERVERS, netIceServers: netIce,
    lobbyStartBtn: { disabled: false },
    makeRoomCode: () => 'ABC123', hostPeerId: (c) => 'ironblood-' + String(c).toLowerCase(),
    disposePeer() {}, setLobbyStatus() {}, rosterOf: () => [], renderLobby() {},
    hostRoomOpenStatus: () => ['open', 'ok'], setTimeout: () => 1, clearTimeout() {},
    net: { mode: 'host', code: 'ABC123', peer: null, status: 'opening', hostTries: 0, timeoutTimer: null, retryTimer: null, closeTimers: new Set(), conns: new Map() },
    game: { state: 'lobby' }
  });
  hostCtx.connectAsHost();
  const hostOpts = hostCtx.Peer.last.opts;

  const guestEnv = relayEnv({ NET_STUN_SERVERS: STUN_SERVERS, netIceServers: netIce });
  const guestCtx = loadFns(['cloneIceServer', 'netPeerOptions', 'guestJoinFailed', 'openGuestPeer'], guestEnv);
  guestCtx.window.IRONBLOOD_FORCE_RELAY = true;
  assert.equal(guestCtx.openGuestPeer('ABC123'), true);
  const guestOpts = guestCtx.FakePeer.last.opts;

  for (const [who, opts] of [['host', hostOpts], ['guest', guestOpts]]) {
    assert.equal(opts.debug, 0, who + ' keeps debug 0');
    const ice = opts.config.iceServers;
    assert.ok(ice.length >= 5, who + ' has STUN and several TURN entries');
    assert.match(String(ice[0].urls), /^stun:/, who + ' starts with STUN');
    const flat = ice.map((s) => Array.isArray(s.urls) ? s.urls.join(',') : s.urls).join(' ');
    assert.match(flat, /turn:global\.relay\.metered\.ca:80/, who + ' includes UDP TURN');
    assert.match(flat, /turns:global\.relay\.metered\.ca:443\?transport=tcp/, who + ' includes TLS 443 TCP TURN');
    assert.ok(ice.some((s) => s.username && s.credential), who + ' carries runtime TURN credentials');
  }
  assert.equal(guestOpts.config.iceTransportPolicy, 'relay', 'relay-only guest still builds a Peer with the relay config');
  assert.match(functionSource('connectAsHost'), /new Peer\(hostPeerId\(net\.code\), netPeerOptions\(\)\)/);
  assert.match(functionSource('openGuestPeer'), /new Peer\(netPeerOptions\(\)\)/);
});

test('vpn join fix: a relay-only guest joins the host room and sends its join packet', () => {
  const env = relayEnv({ NET_STUN_SERVERS: STUN_SERVERS, netIceServers: STUN_SERVERS.concat(METERED_ICE) });
  const ctx = loadFns([
    'cloneIceServer', 'netPeerOptions', 'guestJoinFailed', 'openGuestPeer', 'onGuestPeerOpenEvent',
    'dropHalfOpenGuestConn', 'openGuestDataConn', 'bindGuestConn', 'connectGuestToHost',
    'onGuestConnOpen', 'onGuestConnData'
  ], env);
  ctx.window.IRONBLOOD_FORCE_RELAY = true;
  assert.equal(ctx.openGuestPeer('ABC123'), true);
  const peer = ctx.FakePeer.last;
  assert.equal(peer.opts.config.iceTransportPolicy, 'relay');
  peer.emit('open');
  assert.equal(ctx.conns.length, 1, 'guest opens a data connection to the host');
  const conn = ctx.conns[0];
  assert.equal(conn.peer, 'ironblood-abc123');
  assert.equal(ctx.net.joinAttempts, 1, 'existing join attempt counter still runs');
  conn.emit('open');
  assert.equal(ctx.sent.length, 1);
  assert.equal(ctx.sent[0].t, 'join', 'join packet is sent through the relayed connection');
  conn.emit('data', { t: 'welcome', id: 2, slot: 1 });
  assert.equal(ctx.net.welcome, true, 'relay-only guest completes the welcome handshake');
});

function retryEnv(overrides) {
  const menu = [];
  const classList = {
    hidden: false,
    toggle(name, on) { this.toggled = [name, on]; this.hidden = !!on; }
  };
  const retryCalls = [];
  const env = Object.assign({
    JOIN_BLOCKED_NOTE: 'Could not join the room: the network blocked the connection. Turn off your VPN or try another network, then press RETRY JOIN.',
    net: { mode: 'guest', welcome: false, joinAttempts: 0, retryTimer: null, peer: { destroyed: false } },
    game: { state: 'connecting' },
    menuStatusEl: { textContent: '', style: {} },
    joinRetryBtn: { classList, disabled: true },
    saveWriteFailed: false,
    SAVE_FAIL_NOTE: 'save fail',
    goToMenu(msg, kind) { menu.push([msg, kind]); env.game.state = 'menu'; },
    joinRoom(code, cls) { retryCalls.push([code, cls]); },
    lastJoinCode: 'ABC123', lastJoinClass: 'bjorn',
    connectGuestToHost() { retryCalls.push('connect'); },
    timers: [], retryCalls, menu, classList
  }, overrides || {});
  env.setTimeout = (fn, ms) => { env.timers.push({ fn, ms }); return env.timers.length; };
  env.clearTimeout = () => {};
  return env;
}

test('vpn join fix: failed join shows the network-blocked message, VPN advice and a retry button', () => {
  const env = retryEnv();
  const ctx = loadFns(['guestJoinFailed', 'retryGuestJoin', 'setMenuStatus'], env);
  ctx.guestJoinFailed();
  assert.equal(env.menu.length, 1);
  assert.equal(env.menu[0][0], env.JOIN_BLOCKED_NOTE);
  assert.equal(env.menu[0][1], 'err');
  assert.match(env.JOIN_BLOCKED_NOTE, /network blocked/i);
  assert.match(env.JOIN_BLOCKED_NOTE, /VPN/i);
  assert.match(env.JOIN_BLOCKED_NOTE, /another network/i);
  assert.match(env.JOIN_BLOCKED_NOTE, /RETRY JOIN/i);
  ctx.setMenuStatus(env.JOIN_BLOCKED_NOTE, 'err');
  assert.deepEqual(env.classList.toggled, ['hidden', false], 'retry button is shown with the failure message');
  ctx.setMenuStatus('Reaching room ABC123...', '');
  assert.equal(env.classList.hidden, true, 'retry button hides when a new attempt starts');
  env.game.state = 'menu';
  ctx.retryGuestJoin();
  assert.deepEqual(env.retryCalls, [['ABC123', 'bjorn']], 'retry reopens the same room as the same class');
  env.game.state = 'connecting';
  ctx.retryGuestJoin();
  assert.equal(env.retryCalls.length, 1, 'retry does nothing while already connecting');
});

test('vpn join fix: timeout and exhausted join attempts use the honest message, and 650 ms retries stay', () => {
  const env = retryEnv();
  const ctx = loadFns(['guestJoinFailed', 'retryGuestJoin', 'setMenuStatus', 'handleGuestConnectFail'], env);
  ctx.net.joinAttempts = 1;
  ctx.handleGuestConnectFail();
  assert.equal(env.menu.length, 0, 'early failure schedules the existing retry instead of leaving');
  assert.equal(env.timers.length, 1);
  assert.equal(env.timers[0].ms, 650, '650 ms retry timing is unchanged');
  env.timers[0].fn();
  assert.ok(env.retryCalls.includes('connect'), 'timer retries the connection');
  ctx.net.joinAttempts = 8;
  ctx.handleGuestConnectFail();
  assert.equal(env.menu.length, 1);
  assert.equal(env.menu[0][0], env.JOIN_BLOCKED_NOTE, 'exhausted attempts show the network/VPN message');

  // The 12 s Peer watchdog also uses the same honest message.
  const timeoutEnv = relayEnv({ NET_STUN_SERVERS: STUN_SERVERS, netIceServers: STUN_SERVERS });
  let menuMsg = null;
  timeoutEnv.JOIN_BLOCKED_NOTE = env.JOIN_BLOCKED_NOTE;
  timeoutEnv.goToMenu = (msg, kind) => { menuMsg = [msg, kind]; };
  const timeoutCtx = loadFns(['cloneIceServer', 'netPeerOptions', 'guestJoinFailed', 'openGuestPeer'], timeoutEnv);
  timeoutCtx.openGuestPeer('ABC123');
  const timer = timeoutEnv.timers.find((t) => t.ms === 12000);
  assert.ok(timer, '12 s watchdog remains');
  timer.fn();
  assert.equal(menuMsg[0], env.JOIN_BLOCKED_NOTE, 'watchdog shows the network/VPN message');
});

test('vpn join fix: retry button is wired in the menu and hidden until a join fails', () => {
  assert.match(game, /const joinRetryBtn = document\.getElementById\('joinRetryBtn'\);/);
  assert.match(game, /bindMenuEvent\(joinRetryBtn, 'click', retryGuestJoin\);/);
  assert.match(game, /if \(typeof joinRetryBtn !== 'undefined' && joinRetryBtn\) joinRetryBtn\.classList\.toggle\('hidden', msg !== JOIN_BLOCKED_NOTE\);/);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /id="joinRetryBtn"[^>]*type="button"[^>]*>RETRY JOIN<\/button>/);
  assert.match(html, /class="btn btn-outline btn-compact join-retry hidden" id="joinRetryBtn"/);
  assert.match(fs.readFileSync(path.join(root, 'style.css'), 'utf8'), /\.join-retry\s*\{/);
});
