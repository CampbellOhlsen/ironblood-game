'use strict';

// Round-7 regression tests: corrupt-save warning, play-time failure notices,
// offline handling, dead PeerJS broker handling and leaderboard submit errors.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

const SAVE_OPTS = {
  upgradeIds: ['vigor', 'sweep'], classIds: ['bjorn', 'astrid', 'halvar', 'sigrun'],
  difficultyIds: ['easy', 'normal', 'hard'], bossCount: 10
};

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

function fakeClassList(hidden) {
  const set = new Set(hidden ? ['hidden'] : []);
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); },
    toggle(c, on) { if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); } else if (on) set.add(c); else set.delete(c); }
  };
}

function fakeStorage(initial, failFlags) {
  const store = new Map(Object.entries(initial || {}));
  const flags = failFlags || { set: false };
  return {
    store, flags,
    localStorage: {
      getItem(k) { return store.has(k) ? store.get(k) : null; },
      setItem(k, v) { if (flags.set) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } store.set(k, String(v)); },
      removeItem(k) { store.delete(k); }
    }
  };
}

test('round 7: parseSaveState flags damaged saves while healthy and fresh saves stay clean', () => {
  for (const bad of ['{', '[]', '"text"', '42', 'null', '{"cycle":']) {
    const res = Core.parseSaveState(bad, SAVE_OPTS);
    assert.equal(res.value, null);
    assert.equal(res.damaged, true, 'damaged input: ' + bad);
  }
  assert.deepEqual(Core.parseSaveState(null, SAVE_OPTS), { value: null, damaged: false }, 'no stored save is a fresh profile');
  assert.equal(Core.parseSaveState('{}', SAVE_OPTS).damaged, false, 'empty object is valid');
  const partial = Core.parseSaveState(JSON.stringify({ name: 'RUNE', class: 'sigrun', highestBoss: 3 }), SAVE_OPTS);
  assert.equal(partial.damaged, false);
  assert.equal(partial.value.name, 'RUNE');
  assert.equal(partial.value.highestBoss, 3);
  for (const swapped of [{ cycle: 'x' }, { name: 5 }, { upgrades: 'vigor' }, { boonsSeen: {} }, { runActive: 'yes' }, { blood: 'no' }, { musicVol: 'loud' }]) {
    const res = Core.parseSaveState(JSON.stringify(swapped), SAVE_OPTS);
    assert.ok(res.value, 'still normalises usable fields');
    assert.equal(res.damaged, true, 'wrong field type is damage: ' + JSON.stringify(swapped));
  }
  assert.equal(Core.parseSaveState(JSON.stringify({ cycle: '2', bestScore: '450', sfxVol: '80' }), SAVE_OPTS).damaged, false, 'numeric strings accepted as before');
});

test('round 7: loadSave resets and flags damaged saves, removes the bad key, and a clean profile stays quiet', () => {
  const storage = fakeStorage({});
  const warningEl = { classList: fakeClassList(true) };
  const sandbox = loadFns(
    ['loadBest', 'nameAllowed', 'defaultSave', 'saveParseOpts', 'applyParsedSave', 'loadSave', 'saveAlertCopy', 'showSaveDamageWarning'],
    {
      Core, localStorage: storage.localStorage, SAVE_KEY: 'ironblood.save.v2', FUTURE_SAVE_KEY: 'ironblood.save.future',
      UPGRADE_IDS: ['vigor'], CLASSES: [{ id: 'bjorn' }, { id: 'sigrun' }],
      DIFFICULTIES: [{ id: 'normal' }], BOSS_COUNT: 10, window: {},
      saveDamaged: false, saveFuture: false, saveFutureProtected: false, saveCleared: false,
      saveWarningEl: warningEl, saveWarningTitleEl: { textContent: '' }, saveWarningTextEl: { textContent: '' }
    }
  );

  // Clean profile: no key, no warning.
  let loaded = sandbox.loadSave();
  assert.equal(sandbox.saveDamaged, false);
  assert.equal(loaded.highestBoss, 0);
  sandbox.showSaveDamageWarning();
  assert.equal(warningEl.classList.contains('hidden'), true);

  // Corrupt JSON: fresh defaults, damaged flag, bad key removed, warning shown.
  storage.store.set('ironblood.best', '450');
  storage.store.set('ironblood.save.v2', '{bad json');
  loaded = sandbox.loadSave();
  assert.equal(sandbox.saveDamaged, true);
  assert.equal(loaded.name, '');
  assert.equal(loaded.highestBoss, 0);
  assert.equal(loaded.cycle, 1);
  assert.equal(loaded.bestScore, 450, 'best score is kept separately');
  assert.equal(storage.store.has('ironblood.save.v2'), false, 'damaged save is cleared after reset');
  sandbox.showSaveDamageWarning();
  assert.equal(warningEl.classList.contains('hidden'), false, 'title warning is visible');

  // Array and type-swapped damage also reset and warn; valid partial saves load normally.
  for (const bad of ['[]', JSON.stringify({ cycle: 'x', highestBoss: {}, name: ['bad'] })]) {
    const s = fakeStorage({ 'ironblood.save.v2': bad });
    sandbox.saveDamaged = false;
    Object.defineProperty(sandbox, 'localStorage', { value: s.localStorage, configurable: true });
    loaded = sandbox.loadSave();
    assert.equal(sandbox.saveDamaged, true, 'damage flagged for ' + bad);
    assert.equal(loaded.class, 'bjorn');
    assert.equal(s.store.has('ironblood.save.v2'), false);
  }
  const good = fakeStorage({ 'ironblood.save.v2': JSON.stringify({ name: 'RUNE', class: 'sigrun', highestBoss: 3, cycle: 1, upgrades: ['vigor'] }) });
  Object.defineProperty(sandbox, 'localStorage', { value: good.localStorage, configurable: true });
  sandbox.saveDamaged = false;
  loaded = sandbox.loadSave();
  assert.equal(sandbox.saveDamaged, false);
  assert.equal(loaded.name, 'RUNE');
  assert.equal(loaded.class, 'sigrun');
  assert.equal(loaded.highestBoss, 3);
  assert.equal(good.store.has('ironblood.save.v2'), true, 'healthy save is not removed');
});

test('round 7: quota failures show a notice during play and clear after the next successful save', () => {
  const storage = fakeStorage({}, { set: true });
  const menuStatusEl = { textContent: '', style: {} };
  const noticeEl = { textContent: '', classList: fakeClassList(true) };
  const menuEl = { classList: fakeClassList(true) };
  const ctx = loadFns(
    ['activeNotice', 'renderGameNotice', 'setMenuStatus', 'noteSaveFailure', 'writeSave'],
    {
      Core, menuStatusEl, gameNoticeEl: noticeEl, menuEl,
      localStorage: storage.localStorage, save: { name: 'RUNE' },
      SAVE_FAIL_NOTE: 'SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS DEVICE.',
      OFFLINE_NOTE: 'OFFLINE — NO CONNECTION. PROGRESS SAVES ON THIS DEVICE.',
      BROKER_FAIL_NOTE: 'Could not reach the online service. Check your connection and leave to try again.',
      SAVE_KEY: 'ironblood.save.v2',
      saveFutureProtected: false,
      saveWriteFailed: false, saveDamaged: false, browserOffline: false, offlineMessage: '',
      noticeTemp: { text: '', kind: 'err', until: 0 }, noticeTimer: 0,
      Date, setTimeout, clearTimeout
    }
  );

  // During a run (title screen hidden) the failure is visible above the game.
  assert.equal(ctx.writeSave(), false);
  assert.equal(ctx.saveWriteFailed, true);
  assert.equal(noticeEl.textContent, ctx.SAVE_FAIL_NOTE);
  assert.equal(noticeEl.classList.contains('hidden'), false, 'in-run notice is visible');
  assert.equal(menuStatusEl.textContent, ctx.SAVE_FAIL_NOTE);

  // On the visible title screen the status line carries it and the toast is not duplicated.
  menuEl.classList.remove('hidden');
  ctx.renderGameNotice();
  assert.equal(noticeEl.classList.contains('hidden'), true);
  ctx.setMenuStatus('', '');
  assert.equal(menuStatusEl.textContent, ctx.SAVE_FAIL_NOTE, 'clearing status keeps the warning while still failing');

  // Storage returns: the write succeeds and both notices clear.
  storage.flags.set = false;
  assert.equal(ctx.writeSave(), true);
  assert.equal(ctx.saveWriteFailed, false);
  assert.equal(menuStatusEl.textContent, '');
  assert.equal(noticeEl.classList.contains('hidden'), true);
  assert.deepEqual(JSON.parse(storage.store.get('ironblood.save.v2')), { name: 'RUNE', version: Core.SAVE_VERSION });
});

test('round 7: offline mid-run keeps solo/host playable; offline guest returns to a playable menu with a clear message', () => {
  const noticeEl = { textContent: '', classList: fakeClassList(true) };
  const timers = [];
  let refreshPresenceCalls = 0, refreshBoardCalls = 0;
  const menuCalls = [];
  const net = { mode: 'solo', pvp: false, modeId: 'pve' };
  const ctx = loadFns(
    ['activeNotice', 'renderGameNotice', 'flashGameNotice', 'guestOfflineMessage', 'hostContinueNote', 'onBrowserOffline', 'onBrowserOnline'],
    {
      gameNoticeEl: noticeEl, menuEl: { classList: fakeClassList(false) },
      SAVE_FAIL_NOTE: 'SAVE UNAVAILABLE', OFFLINE_NOTE: 'OFFLINE — NO CONNECTION. PROGRESS SAVES ON THIS DEVICE.',
      saveWriteFailed: false, browserOffline: false, offlineMessage: 'OFFLINE — NO CONNECTION. PROGRESS SAVES ON THIS DEVICE.',
      noticeTemp: { text: '', kind: 'err', until: 0 }, noticeTimer: 0,
      net, game: { state: 'playing' },
      pvpModeId() { return net.modeId || '1v1'; },
      Date: { now: () => 1000 },
      setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
      clearTimeout() {},
      goToMenu(msg, kind) { menuCalls.push([msg, kind]); },
      refreshPresence() { refreshPresenceCalls++; },
      refreshSharedBoard() { refreshBoardCalls++; }
    }
  );

  // Solo run continues while offline and shows the notice.
  ctx.onBrowserOffline();
  assert.equal(ctx.browserOffline, true);
  assert.equal(ctx.game.state, 'playing');
  assert.equal(menuCalls.length, 0);
  assert.equal(noticeEl.textContent, ctx.OFFLINE_NOTE);
  assert.equal(noticeEl.classList.contains('hidden'), false);

  // Back online: refresh services and show a short confirmation.
  ctx.onBrowserOnline();
  assert.equal(ctx.browserOffline, false);
  assert.equal(refreshPresenceCalls, 1);
  assert.equal(refreshBoardCalls, 1);
  assert.equal(noticeEl.textContent, 'BACK ONLINE.');
  assert.equal(timers[timers.length - 1].ms, 2600);
  timers[timers.length - 1].fn();
  assert.equal(noticeEl.classList.contains('hidden'), true, 'confirmation clears itself');

  // Host in a live raid keeps the authoritative run alive offline.
  ctx.net.mode = 'host'; ctx.game.state = 'playing'; menuCalls.length = 0;
  ctx.onBrowserOffline();
  assert.equal(menuCalls.length, 0);
  assert.equal(ctx.game.state, 'playing');
  assert.match(ctx.offlineMessage, /RAID CONTINUES ON THIS DEVICE/);
  // A PvP host keeps the match alive offline with duel/match wording.
  ctx.net.pvp = true; ctx.net.modeId = '1v1';
  ctx.onBrowserOffline();
  assert.match(ctx.offlineMessage, /DUEL CONTINUES ON THIS DEVICE/);
  ctx.net.modeId = '2v2';
  ctx.onBrowserOffline();
  assert.match(ctx.offlineMessage, /MATCH CONTINUES ON THIS DEVICE/);
  ctx.net.pvp = false;

  // Host/guest in lobbies and guest in a raid get a clear message and a playable menu.
  ctx.net.mode = 'host'; ctx.game.state = 'lobby'; menuCalls.length = 0;
  ctx.onBrowserOffline();
  assert.equal(menuCalls.length, 1);
  assert.equal(menuCalls[0][0], '', 'the persistent offline notice carries the message');
  assert.match(ctx.offlineMessage, /ROOM CLOSED/);

  ctx.net.mode = 'guest'; ctx.net.pvp = false; ctx.game.state = 'playing'; menuCalls.length = 0;
  ctx.onBrowserOffline();
  assert.deepEqual(menuCalls, [['', '']]);
  assert.match(ctx.offlineMessage, /RAID ENDED\. YOU CAN PLAY SOLO/);

  ctx.net.mode = 'guest'; ctx.net.pvp = true; ctx.game.state = 'playing';
  assert.match(ctx.guestOfflineMessage(), /DUEL ENDED\. YOUR SOLO SAGA IS UNCHANGED/);
  ctx.net.mode = 'guest'; ctx.game.state = 'connecting';
  assert.match(ctx.guestOfflineMessage(), /COULD NOT JOIN THE ROOM/);
});

test('round 7: dead PeerJS broker fails with a clear message and silent hangs time out', () => {
  const timers = new Map();
  let nextId = 1;
  class FakePeer {
    constructor(id, opts) {
      this.id = id; this.opts = opts; this.listeners = {}; this.destroyed = false;
      this.destroyCount = 0; this.reconnected = 0;
      FakePeer.last = this;
    }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    removeAllListeners() { this.listeners = {}; }
    destroy() { this.destroyed = true; this.destroyCount++; }
    reconnect() { this.reconnected++; }
    emit(ev, arg) { for (const fn of (this.listeners[ev] || []).slice()) fn(arg); }
  }
  const statuses = [];
  const lobbyStartBtn = { disabled: false };
  const ctx = loadFns(
    ['clearHostOpenTimer', 'retryHostRoomCode', 'retryHostSignalling', 'isRetryableHostError', 'hostOpenFailed', 'failHostPeer', 'onHostPeerError', 'onHostOpenTimeout', 'onHostPeerOpen', 'onHostPeerDisconnected', 'onHostPeerErrorEvent', 'cloneIceServer', 'netPeerOptions', 'connectAsHost'],
    {
      Peer: FakePeer, lobbyStartBtn,
      NET_STUN_SERVERS: [{ urls: 'stun:stun.l.google.com:19302' }],
      BROKER_FAIL_NOTE: 'Could not reach the online service. Check your connection and leave to try again.',
      makeRoomCode: () => 'NEW123', hostPeerId: (c) => 'ironblood-' + String(c).toLowerCase(),
      disposePeer(peer) { if (!peer) return; try { peer.removeAllListeners(); } catch (e) {} try { peer.destroy(); } catch (e) {} },
      setLobbyStatus(msg, kind) { statuses.push([msg, kind]); },
      rosterOf: () => [], renderLobby() {}, hostRoomOpenStatus: () => ['The longhouse is open. Waiting for Vikings...', 'ok'],
      setTimeout(fn, ms) { const id = nextId++; timers.set(id, { fn, ms }); return id; },
      clearTimeout(id) { timers.delete(id); },
      performance: { now: () => 0 },
      net: { mode: 'host', code: 'ABC123', peer: null, status: 'lobby', hostTries: 0, timeoutTimer: null, retryTimer: null, closeTimers: new Set(), conns: new Map() },
      game: { state: 'lobby' }
    }
  );

  // Silent broker: Peer never opens; the watchdog destroys it and shows the clear failure.
  ctx.connectAsHost();
  const hung = FakePeer.last;
  assert.equal(ctx.net.peer, hung);
  assert.equal(timers.size, 1);
  const [timerId, timer] = Array.from(timers.entries())[0];
  assert.equal(timer.ms, 8000);
  timers.delete(timerId);
  timer.fn();
  assert.equal(hung.destroyed, true, 'hung peer is destroyed');
  assert.equal(ctx.net.peer, null);
  assert.equal(ctx.net.status, 'offline');
  assert.equal(lobbyStartBtn.disabled, true);
  assert.equal(statuses[statuses.length - 1][0], ctx.BROKER_FAIL_NOTE);

  // Repeated broker errors retry until the cap, then show the same clear failure (never silent).
  ctx.net.hostTries = 3; ctx.net.status = 'opening';
  ctx.connectAsHost();
  const failed = FakePeer.last;
  failed.emit('error', { type: 'server-error' });
  assert.equal(failed.destroyed, true);
  assert.equal(ctx.net.peer, null);
  assert.equal(statuses[statuses.length - 1][0], ctx.BROKER_FAIL_NOTE);

  // Exhausted unavailable-id (room code collision) also ends in a clear failure instead of hanging.
  ctx.net.hostTries = 5; ctx.net.status = 'opening';
  ctx.connectAsHost();
  const collided = FakePeer.last;
  collided.emit('error', { type: 'unavailable-id' });
  assert.equal(collided.destroyed, true);
  assert.equal(statuses[statuses.length - 1][0], ctx.BROKER_FAIL_NOTE);

  // First errors retry with a short status; open clears the watchdog and disconnected warns.
  ctx.net.hostTries = 0; ctx.net.status = 'opening'; ctx.net.peer = null;
  ctx.connectAsHost();
  const retryPeer = FakePeer.last;
  retryPeer.emit('error', { type: 'network' });
  assert.equal(ctx.net.hostTries, 1);
  assert.match(statuses[statuses.length - 1][0], /Retrying/);
  assert.ok(Array.from(timers.values()).some((t) => t.ms === 1800), 'retry is scheduled');
  for (const [id, t] of Array.from(timers.entries())) {
    if (t.ms === 1800) { timers.delete(id); t.fn(); }
  }
  const opened = FakePeer.last;
  assert.notEqual(opened, retryPeer);
  opened.emit('open');
  assert.equal(ctx.net.status, 'ready');
  assert.equal(ctx.net.timeoutTimer, null, 'open clears the watchdog');
  opened.emit('disconnected');
  assert.match(statuses[statuses.length - 1][0], /Reconnecting/);
  assert.equal(opened.reconnected, 1);
});

test('round 7: guest dead-broker errors exit to the menu with the failure message', () => {
  let connectFails = 0;
  const menu = [];
  const ctx = loadFns(['isRetryableHostError', 'guestJoinFailed', 'onGuestPeerError'], {
    JOIN_BLOCKED_NOTE: 'Could not join the room: the network blocked the connection. Turn off your VPN or try another network, then press RETRY JOIN.',
    net: { mode: 'guest', welcome: false },
    handleGuestConnectFail() { connectFails++; },
    goToMenu(msg, kind) { menu.push([msg, kind]); }
  });
  ctx.onGuestPeerError({ type: 'peer-unavailable' });
  assert.equal(connectFails, 1);
  assert.equal(menu.length, 0);
  for (const type of ['server-error', 'socket-error', 'socket-closed', 'network']) {
    ctx.onGuestPeerError({ type });
  }
  assert.equal(menu.length, 4);
  assert.ok(menu.every((m) => m[0] === ctx.JOIN_BLOCKED_NOTE && m[1] === 'err'));
  ctx.net.welcome = true;
  ctx.onGuestPeerError({ type: 'network' });
  assert.equal(menu.length, 4, 'a welcomed guest is not kicked by a signalling error');
});

test('round 7: failed shared-run submit tells the player the run is still saved locally', async () => {
  const start = game.indexOf('let sharedRuns = [];');
  const end = game.indexOf('\nconst game = {', start);
  assert.ok(start > 0 && end > start);
  const notices = [];
  const ctx = {
    IB: { Leaderboard: {
      mergeRuns: (local, remote) => local.concat(remote),
      fetchRuns: async () => [],
      submitRun: async () => { throw new Error('timeout'); }
    } },
    SHARED_RUNS_MAX: 500,
    save: { discordId: '123456789012345678', name: 'RUNE' },
    localStorage: { getItem: (k) => (k === 'ironblood.discord.session' ? 'c'.repeat(32) + '.' + 's'.repeat(32) : null) },
    game: { boardOpen: null, boardHighlight: null }, lbSyncEl: { textContent: '' },
    loadRuns: () => [], cleanRun: (r) => r,
    flashGameNotice: (msg, kind) => notices.push([msg, kind])
  };
  vm.createContext(ctx);
  vm.runInContext(game.slice(start, end) + '\nglobalThis.__submit = submitSharedRun;', ctx);
  ctx.__submit({ id: 'run-1', name: 'RUNE', score: 10, cls: 'bjorn', bosses: 1, party: [], at: 1 });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(notices, [['SHARED LEDGER UNAVAILABLE — THIS RUN IS SAVED ON THIS DEVICE.', undefined]]);
});

test('round 7: title warning, play notice and connectivity wiring are present', () => {
  assert.match(html, /<div class="save-warning hidden" id="saveWarning" role="alert">/);
  assert.match(html, /SAVED PROGRESS WAS DAMAGED/);
  assert.match(html, /could not be read and was reset/);
  assert.match(html, /<div class="game-notice hidden" id="gameNotice" role="status" aria-live="polite"><\/div>/);
  assert.match(css, /\.save-warning\s*\{/);
  assert.match(css, /\.game-notice\s*\{/);
  assert.match(css, /\.game-notice\.ok\s*\{/);
  assert.match(game, /showSaveDamageWarning\(\);/);
  assert.match(game, /window\.addEventListener\('offline', onBrowserOffline\)/);
  assert.match(game, /window\.addEventListener\('online', onBrowserOnline\)/);
  assert.match(functionSource('onHostOpenTimeout'), /hostOpenFailed\(\)/);
  assert.match(functionSource('endRunSubmitFailed'), /THIS RUN IS SAVED ON THIS DEVICE/);
  assert.match(functionSource('submitRemoteRun'), /endRunSubmitFailed\(/);
  assert.match(functionSource('submitSharedRun'), /isLocalBoardMode\(\)/);
});
