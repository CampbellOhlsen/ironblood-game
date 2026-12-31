'use strict';

// Round-9 regression tests: migration chains and cross-tab saves, guest
// host-silence rules, guest pause-card cleanup, packet ordering/reconnect,
// rematch/restart flows and page-hide timer cleanup.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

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

function fakeClassList(hidden) {
  const set = new Set(hidden ? ['hidden'] : []);
  return {
    add(c) { set.add(c); },
    remove(...cs) { for (const c of cs) set.delete(c); },
    contains(c) { return set.has(c); },
    toggle(c, on) { if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); } else if (on) set.add(c); else set.delete(c); }
  };
}

function fakeStorage(initial, failKeys) {
  const store = new Map(Object.entries(initial || {}));
  const fail = failKeys || {};
  return {
    store,
    fail,
    localStorage: {
      getItem(k) { return store.has(k) ? store.get(k) : null; },
      setItem(k, v) { if (fail[k]) throw new Error('quota'); store.set(k, String(v)); },
      removeItem(k) { store.delete(k); }
    }
  };
}

function saveEnv(storage, save) {
  const warningEl = { classList: fakeClassList(true) };
  const titleEl = { textContent: '' };
  const textEl = { textContent: '' };
  const menuStatusEl = { textContent: '', style: {} };
  return {
    Core, localStorage: storage.localStorage, SAVE_KEY: 'ironblood.save.v2',
    FUTURE_SAVE_KEY: 'ironblood.save.future', window: {},
    UPGRADE_IDS: ['vigor'], CLASSES: [{ id: 'bjorn' }, { id: 'sigrun' }],
    DIFFICULTIES: [{ id: 'normal' }, { id: 'hard' }], BOSS_COUNT: 10,
    save, saveDamaged: false, saveFuture: false, saveFutureProtected: false, saveCleared: false,
    saveWriteFailed: false, menuStatusEl,
    SAVE_FAIL_NOTE: 'SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS DEVICE.',
    setMenuStatus(msg, kind) { menuStatusEl.textContent = msg || ''; menuStatusEl.style.color = kind === 'err' ? '#ff8f6a' : (kind === 'ok' ? '#b7e36b' : ''); },
    renderGameNotice() {},
    saveWarningEl: warningEl, saveWarningTitleEl: titleEl, saveWarningTextEl: textEl
  };
}

const SAVE_HELPERS = [
  'loadBest', 'nameAllowed', 'defaultSave', 'saveParseOpts', 'applyParsedSave',
  'backupFutureSave', 'loadSave', 'writeSave', 'saveAlertCopy', 'showSaveDamageWarning', 'noteSaveFailure'
];

test('round 9: save v1 and v2 migrate to the current version; null version, corrupt mid-migration and quota failures are handled', () => {
  const nullVersion = Core.parseSaveState(JSON.stringify({ version: null, cycle: 2, name: 'RUNE' }), { upgradeIds: ['vigor'], classIds: ['bjorn'], difficultyIds: ['normal'] });
  assert.equal(nullVersion.damaged, true, 'an explicit null version is damage');
  assert.equal(nullVersion.value.cycle, 2, 'usable fields still normalise');
  assert.equal(Core.parseSaveState(JSON.stringify({ cycle: 2 }), {}).damaged, false, 'no version key is still a healthy old save');

  // v1 (no version, no runActive): legacy runActive is inferred and writeSave stamps v3.
  const v1raw = JSON.stringify({ name: 'RUNE', class: 'sigrun', highestBoss: 2, cycle: 2, upgrades: ['vigor'], boonsSeen: ['vigor'], boonsPicked: ['vigor'], difficulty: 'hard', blood: false, musicVol: 40, sfxVol: 70 });
  const v1storage = fakeStorage({ 'ironblood.save.v2': v1raw, 'ironblood.best': '450' });
  const v1 = loadFns(SAVE_HELPERS, saveEnv(v1storage, null));
  const loadedV1 = v1.loadSave();
  assert.equal(loadedV1.runActive, true, 'legacy v1 run is active');
  assert.equal(loadedV1.highestBoss, 2);
  assert.equal(loadedV1.boonsSeen[0], 'vigor');
  assert.equal(loadedV1.musicVol, 40);
  delete loadedV1.nameRejected;
  v1.save = loadedV1;
  assert.equal(v1.writeSave(), true);
  const migrated = JSON.parse(v1storage.store.get('ironblood.save.v2'));
  assert.equal(migrated.version, Core.SAVE_VERSION);
  assert.equal(migrated.name, 'RUNE');
  assert.equal(migrated.class, 'sigrun');
  assert.equal(migrated.blood, false);

  // v2 (explicit version 2) also loads and upgrades on write.
  const v2raw = JSON.stringify({ version: 2, name: 'SKADI', class: 'bjorn', highestBoss: 5, cycle: 1, upgrades: [], boonsSeen: [], boonsPicked: [] });
  const v2storage = fakeStorage({ 'ironblood.save.v2': v2raw });
  const v2 = loadFns(SAVE_HELPERS, saveEnv(v2storage, null));
  const loadedV2 = v2.loadSave();
  assert.equal(loadedV2.highestBoss, 5);
  assert.equal(v2.saveDamaged, false);
  delete loadedV2.nameRejected;
  v2.save = loadedV2;
  assert.equal(v2.writeSave(), true);
  assert.equal(JSON.parse(v2storage.store.get('ironblood.save.v2')).version, Core.SAVE_VERSION);

  // Corrupt mid-migration: one wrong field type resets the save and clears the key.
  const badStorage = fakeStorage({ 'ironblood.save.v2': JSON.stringify({ version: 2, name: 'RUNE', cycle: 2, upgrades: 'not-an-array' }), 'ironblood.best': '800' });
  const bad = loadFns(SAVE_HELPERS, saveEnv(badStorage, null));
  const reset = bad.loadSave();
  assert.equal(bad.saveDamaged, true);
  assert.equal(reset.name, '');
  assert.equal(reset.cycle, 1);
  assert.equal(reset.bestScore, 800, 'separate best score survives');
  assert.equal(badStorage.store.has('ironblood.save.v2'), false, 'damaged key is removed');
  bad.showSaveDamageWarning();
  assert.equal(bad.saveWarningTitleEl.textContent, 'SAVED PROGRESS WAS DAMAGED');

  // Quota failure while saving a migrated v1 save leaves the old raw value intact,
  // then a later successful write clears the failure and stamps v3.
  const quotaStorage = fakeStorage({ 'ironblood.save.v2': v1raw }, { 'ironblood.save.v2': true });
  const quota = loadFns(SAVE_HELPERS, saveEnv(quotaStorage, null));
  const loadedQuota = quota.loadSave();
  delete loadedQuota.nameRejected;
  quota.save = loadedQuota;
  assert.equal(quota.writeSave(), false);
  assert.equal(quota.saveWriteFailed, true);
  assert.equal(quotaStorage.store.get('ironblood.save.v2'), v1raw, 'failed write keeps old data');
  assert.equal(quota.menuStatusEl.textContent, 'SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS DEVICE.');
  quotaStorage.fail['ironblood.save.v2'] = false;
  assert.equal(quota.writeSave(), true);
  assert.equal(quota.saveWriteFailed, false);
  assert.equal(quota.menuStatusEl.textContent, '');
  assert.equal(JSON.parse(quotaStorage.store.get('ironblood.save.v2')).version, Core.SAVE_VERSION);
});

test('round 9: two-tab storage events apply valid saves, reset on damaged saves, and never wipe a live run', () => {
  const stored = { cycle: 1, upgrades: [], highestBoss: 0, runActive: false, bestScore: 0, name: '', class: 'bjorn', difficulty: 'normal', blood: true, musicVol: 100, sfxVol: 100, boonsSeen: [], boonsPicked: [] };
  const storage = fakeStorage({ 'ironblood.save.v2': JSON.stringify(stored), 'ironblood.best': '100' });
  const calls = [];
  const env = Object.assign(saveEnv(storage, stored), {
    game: { state: 'menu', best: 100, boardOpen: false }, nameMustPick: false,
    Sound: { setVolumes(m, s) { calls.push('vol:' + m + ':' + s); } },
    reflectBloodToggle() { calls.push('blood'); }, syncDifficultyPicker() { calls.push('diff'); },
    syncNameInputs() { calls.push('name'); }, syncSecondaryClassPickers() { calls.push('class'); },
    refreshBestLabels() { calls.push('best'); }, paintSharedBoard() {},
    flashGameNotice(text, kind, ms) { calls.push(['notice', text, kind, ms]); }
  });
  const sandbox = loadFns(
    SAVE_HELPERS.concat(['refreshMenuAfterStorageSync', 'freshSaveAfterClear', 'handleExternalSaveCleared', 'applyExternalFutureSave', 'applyExternalDamagedSave', 'handleExternalParseFailure', 'readFutureSaveBackup', 'handleExternalSaveNull', 'handleExternalSaveValue', 'handleStorageClearEvent', 'handleExternalBest', 'applyExternalSave', 'onStorageSync']),
    env
  );

  // Other tab writes an old version-less save with progress: menu updates and hides any warning.
  sandbox.onStorageSync({ key: 'ironblood.save.v2', newValue: JSON.stringify({ name: 'OTHER', class: 'sigrun', highestBoss: 6, cycle: 2, upgrades: ['vigor'], difficulty: 'hard', blood: false, musicVol: 20, sfxVol: 30 }) });
  assert.equal(sandbox.save.name, 'OTHER');
  assert.equal(sandbox.save.highestBoss, 6);
  assert.equal(sandbox.save.upgrades[0], 'vigor');
  assert.equal(sandbox.saveDamaged, false);
  assert.equal(sandbox.saveWarningEl.classList.contains('hidden'), true);

  // Other tab writes a corrupt save while the menu is open: reset fresh and warn.
  sandbox.onStorageSync({ key: 'ironblood.save.v2', newValue: JSON.stringify({ version: 2, name: 'BROKEN', cycle: 4, upgrades: 'bad' }) });
  assert.equal(sandbox.save.name, '');
  assert.equal(sandbox.save.highestBoss, 0);
  assert.equal(sandbox.save.cycle, 1);
  assert.equal(sandbox.saveDamaged, true);
  assert.equal(sandbox.saveWarningTitleEl.textContent, 'SAVED PROGRESS WAS DAMAGED');
  assert.equal(sandbox.saveWarningEl.classList.contains('hidden'), false);
  assert.equal(storage.store.has('ironblood.save.v2'), false, 'corrupt external save key is cleared');

  // Corrupt external save during a live run is ignored: the run keeps its state.
  sandbox.game.state = 'playing';
  sandbox.save.highestBoss = 4;
  sandbox.save.name = 'RUNE';
  sandbox.saveDamaged = false;
  sandbox.onStorageSync({ key: 'ironblood.save.v2', newValue: '{broken' });
  assert.equal(sandbox.game.state, 'playing');
  assert.equal(sandbox.save.highestBoss, 4);
  assert.equal(sandbox.save.name, 'RUNE');
  assert.equal(sandbox.saveDamaged, false);
});

test('round 9: guest host-silence checks: PvP pause is not host loss and co-op silence ends the raid', () => {
  const calls = [];
  const env = {
    net: { pvp: true, welcome: true, lastHostSeenAt: 1000 },
    game: { state: 'playing' },
    handlePvpHostLost() { calls.push('pvpLost'); },
    handleCoopHostLost() { calls.push('coopLost'); },
    guestSendInput(force) { calls.push('input:' + force); }
  };
  const sandbox = loadFns(['isPvpHostSilent', 'isCoopHostSilent', 'guestNetTick'], env);

  assert.equal(sandbox.isPvpHostSilent(8000), false, 'exactly 7 s is not silence');
  assert.equal(sandbox.isPvpHostSilent(8001), true);
  sandbox.guestNetTick(8001);
  assert.deepEqual(calls, ['pvpLost'], 'silent PvP host ends the duel');
  calls.length = 0;

  // A paused duel (host tab hidden paused the match) must not report host loss.
  sandbox.game.state = 'paused';
  assert.equal(sandbox.isPvpHostSilent(30000), false);
  assert.equal(sandbox.isCoopHostSilent(30000), false);
  sandbox.guestNetTick(30000);
  assert.deepEqual(calls, [], 'paused guest neither times out nor sends input');
  sandbox.game.state = 'ended';
  assert.equal(sandbox.isPvpHostSilent(30000), false);

  // Co-op silence during live play ends the raid cleanly; paused co-op does not.
  sandbox.net.pvp = false; sandbox.game.state = 'playing';
  assert.equal(sandbox.isCoopHostSilent(8001), true);
  sandbox.guestNetTick(8001);
  assert.deepEqual(calls, ['coopLost'], 'silent co-op host ends the raid');
  calls.length = 0;
  sandbox.game.state = 'paused';
  sandbox.guestNetTick(30000);
  assert.deepEqual(calls, []);
  sandbox.game.state = 'playing';
  sandbox.net.lastHostSeenAt = 7950;
  sandbox.guestNetTick(8001);
  assert.deepEqual(calls, ['input:false'], 'recent snapshots keep the guest input running');
  calls.length = 0;
  sandbox.net.welcome = false;
  sandbox.guestNetTick(30000);
  assert.deepEqual(calls, [], 'a guest not welcomed yet never times out');
  sandbox.net.welcome = true; sandbox.net.lastHostSeenAt = 0;
  sandbox.guestNetTick(5000);
  assert.equal(sandbox.net.lastHostSeenAt, 5000, 'first tick seeds lastHostSeenAt');
  calls.length = 0;
  sandbox.guestNetTick(5001);
  assert.deepEqual(calls, ['input:false'], 'input keeps running once the timer is seeded');
});

test('round 9: guest local-pause card is cleared when overlays close or snapshots change screen', () => {
  const cardList = fakeClassList(false);
  cardList.add('local-pause');
  cardList.add('guest');
  const pauseList = fakeClassList(false);
  const card = { classList: cardList };
  const pauseEl = { classList: pauseList, querySelector(sel) { return sel === '.pause-card' ? card : null; } };
  const makeEl = () => ({ classList: fakeClassList(false) });
  const quitBtn = { textContent: '' };
  const btnCalls = [];
  const env = {
    menuEl: makeEl(), endRunConfirmEl: makeEl(), endEl: makeEl(), duelEndEl: makeEl(),
    pauseEl, lobbyEl: makeEl(), upgradeEl: makeEl(), lbEl: makeEl(), joinPickEl: makeEl(),
    quitBtn, quitBtnLabel: {},
    setBtnText(btn, label, text) { btn.textContent = text; btnCalls.push(text); },
    renderGameNotice() {}
  };
  const sandbox = loadFns(['hideAllOverlays', 'showGuestPause'], env);
  sandbox.hideAllOverlays();
  assert.equal(cardList.contains('local-pause'), false, 'menu/end overlay clear stale local pause');
  assert.equal(cardList.contains('guest'), false);
  assert.equal(quitBtn.textContent, 'QUIT RUN', 'quit button label resets');
  assert.equal(pauseList.contains('hidden'), true);

  btnCalls.length = 0;
  cardList.add('local-pause');
  pauseList.remove('hidden');
  sandbox.showGuestPause(false);
  assert.equal(cardList.contains('local-pause'), false, 'leaving a snapshot clears local pause');
  assert.equal(pauseList.contains('hidden'), true);
  assert.equal(quitBtn.textContent, 'QUIT RUN');

  sandbox.showGuestPause(true);
  assert.equal(cardList.contains('guest'), true);
  assert.equal(pauseList.contains('hidden'), false);
  sandbox.showGuestPause(false);
  assert.equal(cardList.contains('guest'), false);
  assert.equal(pauseList.contains('hidden'), true);
});

test('round 9: duplicate/out-of-order packets are dropped and a same-peer reconnect replaces the stale link', () => {
  const ordered = loadFns(['inputSeqStale'], {});
  const p = { netInputSeq: 0 };
  assert.equal(ordered.inputSeqStale(p, { sq: 2 }), false);
  assert.equal(p.netInputSeq, 2);
  assert.equal(ordered.inputSeqStale(p, { sq: 2 }), true, 'duplicate input is stale');
  assert.equal(ordered.inputSeqStale(p, { sq: 1 }), true, 'older input is stale');
  assert.equal(ordered.inputSeqStale(p, { sq: 3 }), false);
  assert.equal(ordered.inputSeqStale(p, {}), false, 'missing sequence still works for old peers');
  assert.equal(ordered.inputSeqStale(p, { sq: NaN }), false);
  assert.equal(p.netInputSeq, 3);

  const snapCalls = [];
  const snapCtx = loadFns(['guestAnswerAwayIfHidden', 'guestHandleSnap'], {
    net: { welcome: true, lastSnapSeq: 0 },
    game: { state: 'playing' },
    applySnapshot(s) { snapCalls.push(s); },
    syncHud() { snapCalls.push('hud'); }
  });
  snapCtx.guestHandleSnap({ q: 2, s: 'a' });
  snapCtx.guestHandleSnap({ q: 2, s: 'dup' });
  snapCtx.guestHandleSnap({ q: 1, s: 'old' });
  snapCtx.guestHandleSnap({ q: 3, s: 'b' });
  assert.deepEqual(snapCalls, ['a', 'hud', 'b', 'hud'], 'duplicate and older snapshots are dropped');
  assert.equal(snapCtx.net.lastSnapSeq, 3);
  snapCtx.guestHandleSnap({ s: 'legacy' });
  assert.equal(snapCtx.net.lastSnapSeq, 3, 'a snapshot without q keeps the sequence');

  const removed = [];
  const oldConn = { peer: 'peer1', closed: 0, close() { this.closed++; } };
  const newConn = { peer: 'peer1', closed: 0, close() { this.closed++; } };
  const linkCtx = loadFns(['registerHostConn', 'replaceStaleConn', 'onHostConnClosed'], {
    net: { mode: 'host', pvp: false, conns: new Map([['peer1', { conn: oldConn, player: { name: 'OLD' }, lastSeen: 1 }]]) },
    performance: { now: () => 123 },
    removePlayerFromRaid(player) { removed.push(player); },
    onPvpGuestLeft() { throw new Error('not a duel'); }
  });
  linkCtx.registerHostConn(newConn);
  assert.equal(oldConn.closed, 0, 'the old link stays live until the replacement join is validated');
  assert.deepEqual(removed, [], 'a replacement link alone cannot evict the raid player');
  const entry = linkCtx.net.conns.get('peer1');
  assert.equal(entry.conn, oldConn);
  assert.deepEqual(entry.player, { name: 'OLD' });
  const replacementCalls = [], added = [];
  const replaceCtx = loadFns(['hostHandleJoin', 'allowPeerReplace'], {
    net: { mode: 'host', pvp: false, conns: linkCtx.net.conns },
    game: { state: 'playing' },
    safeSend() {}, closeConnSoon() {},
    defaultPlayerName() { return 'BJORN'; },
    resolveRoomName() { return { name: 'RUNE', rejected: false }; },
    rejectGuestName() { throw new Error('valid name must not be rejected'); },
    replaceStaleConn(c, e) { replacementCalls.push([c.peer, e.conn]); },
    refuseHostJoin() { return false; },
    nextFreeSlot() { return 1; },
    addGuestPlayer() { added.push('added'); }
  });
  replaceCtx.hostHandleJoin(newConn, { t: 'join', name: 'RUNE', cl: 'bjorn' }, entry);
  assert.deepEqual(replacementCalls, [['peer1', oldConn]], 'a validated join replaces the old link');
  assert.deepEqual(added, ['added']);
  linkCtx.onHostConnClosed(newConn);
  assert.equal(linkCtx.net.conns.get('peer1').conn, oldConn, 'late close from an unjoined replacement cannot drop the old link');

  const welcomes = [];
  const joins = [];
  const joinCtx = loadFns(['hostHandleJoin'], {
    net: { mode: 'host', conns: new Map() },
    resendWelcome(conn, player) { welcomes.push(player.netId); },
    replaceStaleConn() { throw new Error('same connection must not replace itself'); },
    refuseHostJoin() { return false; },
    nextFreeSlot() { return 1; },
    resolveRoomName() { return { name: 'RUNE' }; },
    addGuestPlayer() { joins.push('added'); }
  });
  const dupConn = { peer: 'peer1' };
  joinCtx.hostHandleJoin(dupConn, { t: 'join' }, { conn: dupConn, player: { netId: 7 } });
  assert.deepEqual(welcomes, [7], 'duplicate join only resends the welcome');
  assert.deepEqual(joins, [], 'duplicate join never creates a second player');
});

test('round 9: rematch, restart, menu return and pagehide keep saga rules and timers clean', () => {
  const duelCalls = [];
  const duelEnv = {
    net: { pvp: true, mode: 'host' },
    game: { state: 'ended', endInfo: { pvp: true } },
    hostStartDuelRematch() { duelCalls.push('hostStart'); },
    pvpRematchReady() { return true; },
    guestCanSend() { return true; },
    sendGuest(msg) { duelCalls.push('send:' + msg.t); }
  };
  const duel = loadFns(['duelRematch'], duelEnv);
  duel.duelRematch();
  assert.deepEqual(duelCalls, ['hostStart']);
  duelCalls.length = 0;
  duel.net.mode = 'guest';
  duel.duelRematch();
  assert.deepEqual(duelCalls, ['send:rematch']);
  duelCalls.length = 0;
  duel.game.endInfo = { pvp: true, abandoned: true };
  duel.duelRematch();
  duel.game.endInfo = { pvp: true };
  duel.game.state = 'playing';
  duel.duelRematch();
  duel.game.state = 'ended';
  duel.net.pvp = false;
  duel.duelRematch();
  assert.deepEqual(duelCalls, [], 'abandoned, live and non-duel states cannot rematch');

  const cycleCalls = [];
  const cycleEnv = {
    game: { state: 'ended' },
    net: { mode: 'solo' },
    save: { cycle: 2, highestBoss: 10 },
    isGuest() { return cycleEnv.net.mode === 'guest'; },
    writeSave() { cycleCalls.push('write'); },
    applyFreshSaga() { cycleCalls.push('fresh'); cycleEnv.save.cycle = 1; cycleEnv.save.highestBoss = 0; },
    startGame() { cycleCalls.push('start'); }
  };
  const cycle = loadFns(['onNewCycle'], cycleEnv);
  cycle.onNewCycle();
  assert.equal(cycleEnv.save.cycle, 3, 'solo next cycle increments exactly once');
  assert.equal(cycleEnv.save.highestBoss, 0);
  assert.deepEqual(cycleCalls, ['write', 'start']);

  cycleCalls.length = 0;
  cycleEnv.save.cycle = 5; cycleEnv.save.highestBoss = 10; cycleEnv.net.mode = 'host';
  cycle.onNewCycle();
  assert.deepEqual(cycleCalls, ['fresh', 'start'], 'host co-op next raid resets the saga');
  cycleCalls.length = 0;
  cycleEnv.net.mode = 'guest';
  cycle.onNewCycle();
  cycleEnv.net.mode = 'solo'; cycleEnv.game.state = 'playing';
  cycle.onNewCycle();
  assert.deepEqual(cycleCalls, [], 'guests and non-ended states cannot advance the cycle');

  const againCalls = [];
  const againEnv = {
    game: { state: 'ended', endInfo: { practice: false, victory: false } },
    net: { mode: 'solo' }, players: [{ netId: 0 }],
    isGuest() { return againEnv.net.mode === 'guest'; },
    goToMenu(msg, kind) { againCalls.push('menu'); },
    duelRematch() { againCalls.push('duel'); },
    onNewCycle() { againCalls.push('cycle'); },
    startGame() { againCalls.push('start'); },
    withSoloRunLock(fn) { fn(); },
    createPlayer() { return { netId: 0 }; }
  };
  const again = loadFns(['onAgain'], againEnv);
  again.onAgain();
  assert.deepEqual(againCalls, ['start'], 'defeat restarts the fight without a cycle increment');
  againCalls.length = 0;
  againEnv.game.endInfo = { practice: true, victory: true };
  again.onAgain();
  assert.deepEqual(againCalls, ['menu'], 'practice returns to the menu');
  againCalls.length = 0;
  againEnv.game.endInfo = { practice: false, victory: true };
  again.onAgain();
  assert.deepEqual(againCalls, ['cycle'], 'victory asks for a new cycle');
  againCalls.length = 0;
  againEnv.game.endInfo = { practice: false, victory: false }; againEnv.net.mode = 'host';
  againEnv.net.pvp = true;
  again.onAgain();
  assert.deepEqual(againCalls, ['duel'], 'duel rematch path is used on the end action');
  againCalls.length = 0;
  againEnv.game.endInfo = { practice: false, victory: false }; againEnv.net.pvp = false; againEnv.net.mode = 'solo'; againEnv.game.state = 'playing';
  again.onAgain();
  assert.deepEqual(againCalls, [], 'not ended means no action');

  const pageCalls = [];
  const page = loadFns(['onPageHide'], {
    net: { mode: 'guest', conn: { open: true } },
    sendGuest(msg) { pageCalls.push('bye:' + msg.t); },
    copyLinkTimer: 77,
    clearTimeout(id) { pageCalls.push('clear:' + id); },
    destroyPeer() { pageCalls.push('destroy'); }
  });
  page.onPageHide();
  assert.deepEqual(pageCalls, ['bye:bye', 'clear:77', 'destroy']);
  assert.equal(page.copyLinkTimer, 0);
});

test('round 9: resuming a paused duel restarts the rival silence clock instead of kicking the rival', () => {
  const removed = [];
  const conn = { peer: 'rival', closed: 0, close() { this.closed++; } };
  const env = {
    net: { mode: 'host', pvp: true, conns: new Map([['rival', { conn, player: { netId: 1 }, lastSeen: 1000 }]]) },
    game: { state: 'paused' },
    performance: { now: () => 50000 },
    pauseEl: { classList: { add() {} } },
    releasePauseFocus() {}, showQuitConfirm() {}, resetInput() {}, setTouchVisible() {},
    hostSendSnapshot() { env.__snap = (env.__snap || 0) + 1; },
    onHostConnClosed(c) { removed.push(c); },
    __snap: 0
  };
  const sandbox = loadFns(['refreshHostPeerSeen', 'resumeHostGame', 'checkSilentPvpRivals', 'closeConnQuietly'], env);
  assert.equal(sandbox.checkSilentPvpRivals(50001), undefined);
  assert.equal(removed.length, 0, 'paused host does not run the rival timeout');
  sandbox.resumeHostGame();
  assert.equal(sandbox.game.state, 'playing');
  assert.equal(sandbox.net.conns.get('rival').lastSeen, 50000, 'resume refreshes rival lastSeen');
  assert.equal(env.__snap, 1, 'resume sends a fresh snapshot');
  sandbox.checkSilentPvpRivals(50100);
  assert.equal(removed.length, 0, 'the first check after resume does not kick the paused rival');
  sandbox.checkSilentPvpRivals(57001);
  assert.deepEqual(removed, [conn], 'a rival still silent 7 s after resume is dropped');
  assert.equal(conn.closed, 1);
});
