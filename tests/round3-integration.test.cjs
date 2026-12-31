'use strict';

// Integration checks for the round-3 save, storage-sync, networking and touch fixes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const source = fs.readFileSync(path.join(path.resolve(__dirname, '..'), 'js/game.js'), 'utf8');

function sliceBetween(text, startMarker, endMarker) {
  const a = text.indexOf(startMarker);
  assert.ok(a !== -1, 'start marker found: ' + startMarker);
  const b = text.indexOf(endMarker, a);
  assert.ok(b !== -1, 'end marker found: ' + endMarker);
  return text.slice(a, b);
}

function functionSource(name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(source);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = source.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < source.length; i++) {
    const c = source[i], n = source[i + 1];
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
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFunction(name, into) {
  into.__code.push(functionSource(name));
  return into;
}

function makeStorage(initial) {
  const store = new Map(Object.entries(initial || {}));
  let failSet = false, failGet = false;
  return {
    store,
    fail(set, get) { failSet = !!set; failGet = !!get; },
    localStorage: {
      getItem(k) { if (failGet) throw new Error('blocked'); return store.has(k) ? store.get(k) : null; },
      setItem(k, v) {
        if (failSet) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
        store.set(k, String(v));
      },
      removeItem(k) { store.delete(k); }
    }
  };
}

test('save write failure shows the quota note, keeps memory state, and clears after a successful save', () => {
  const storage = makeStorage({
    'ironblood.save.v2': JSON.stringify({ name: 'SKADI', class: 'sigrun', highestBoss: 3, cycle: 1, upgrades: ['vigor'] }),
    'ironblood.best': '450'
  });
  const menuStatusEl = { textContent: '', style: {} };
  const sandbox = {
    console, Core, localStorage: storage.localStorage, menuStatusEl, window: {},
    SAVE_KEY: 'ironblood.save.v2', SAVE_FAIL_NOTE: 'SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS DEVICE.',
    saveWriteFailed: false, saveFutureProtected: false, nameMustPick: false, save: null,
    UPGRADE_IDS: ['vigor'], CLASSES: [{ id: 'bjorn' }, { id: 'sigrun' }],
    DIFFICULTIES: [{ id: 'normal' }], BOSS_COUNT: 10, __code: []
  };
  for (const name of ['loadBest', 'saveBest', 'nameAllowed', 'noteSaveFailure', 'defaultSave', 'saveParseOpts', 'applyParsedSave', 'loadSave', 'writeSave', 'setMenuStatus']) loadFunction(name, sandbox);
  vm.createContext(sandbox);
  vm.runInContext(sandbox.__code.join('\n'), sandbox);
  sandbox.save = sandbox.loadSave();
  delete sandbox.save.nameRejected;

  // Corrupt and blocked reads fall back to a clean default save.
  storage.store.set('ironblood.save.v2', '{bad json');
  let loaded = sandbox.loadSave();
  assert.equal(loaded.highestBoss, 0);
  assert.equal(loaded.upgrades.length, 0);
  assert.equal(loaded.cycle, 1);
  storage.localStorage.removeItem('ironblood.save.v2');
  storage.fail(false, true);
  loaded = sandbox.loadSave();
  assert.equal(loaded.name, '', 'blocked read returns default save without throwing');
  storage.fail(false, false);

  // Partial / older save fields normalize and load without losing valid progress.
  storage.store.set('ironblood.save.v2', JSON.stringify({ name: 'SKADI', class: 'sigrun', highestBoss: 3, cycle: 1, upgrades: ['vigor'] }));
  loaded = sandbox.loadSave();
  assert.equal(loaded.name, 'SKADI');
  assert.equal(loaded.class, 'sigrun');
  assert.equal(loaded.highestBoss, 3);
  assert.equal(loaded.runActive, true, 'a mid-saga save is active');
  assert.deepEqual(Array.from(loaded.upgrades), ['vigor']);
  assert.equal(loaded.boonsSeen.length, 0);
  assert.equal(loaded.boonsPicked.length, 0);

  // Quota full: memory changes stay visible, disk does not change, and the note appears.
  sandbox.save = sandbox.loadSave();
  delete sandbox.save.nameRejected;
  const beforeRaw = storage.store.get('ironblood.save.v2');
  storage.fail(true, false);
  sandbox.save.name = 'QUOTA';
  assert.equal(sandbox.writeSave(), false, 'writeSave reports failure');
  assert.equal(sandbox.save.name, 'QUOTA', 'in-memory state is not rolled back silently');
  assert.equal(storage.store.get('ironblood.save.v2'), beforeRaw, 'unsaved change stays off disk');
  assert.equal(sandbox.saveWriteFailed, true);
  assert.equal(menuStatusEl.textContent, sandbox.SAVE_FAIL_NOTE);
  sandbox.setMenuStatus('', '');
  assert.equal(menuStatusEl.textContent, sandbox.SAVE_FAIL_NOTE, 'clearing status keeps the save warning while still failing');

  // Storage returns: the next write saves the new state and clears the warning.
  storage.fail(false, false);
  assert.equal(sandbox.writeSave(), true);
  assert.equal(sandbox.saveWriteFailed, false);
  assert.equal(menuStatusEl.textContent, '', 'the warning clears after a successful save');
  assert.equal(JSON.parse(storage.store.get('ironblood.save.v2')).name, 'QUOTA');
});

test('multi-tab storage sync adopts the other tab save on the menu and never clobbers an active run', () => {
  const storage = makeStorage({ 'ironblood.best': '10' });
  const calls = [];
  let storageHandler = null;
  const sandbox = {
    console, Core, localStorage: storage.localStorage,
    window: { addEventListener(type, fn) { if (type === 'storage') storageHandler = fn; } },
    SAVE_KEY: 'ironblood.save.v2', RUNS_KEY: 'ironblood.runs.v1',
    UPGRADE_IDS: ['vigor'], CLASSES: [{ id: 'bjorn' }, { id: 'sigrun' }],
    DIFFICULTIES: [{ id: 'normal' }], BOSS_COUNT: 10,
    save: { cycle: 1, upgrades: [], highestBoss: 0, runActive: false, bestScore: 10, name: '', class: 'bjorn', difficulty: 'normal', blood: true, musicVol: 100, sfxVol: 100, boonsSeen: [], boonsPicked: [] },
    game: { state: 'menu', best: 10, boardOpen: false },
    nameMustPick: false, Sound: { setVolumes(m, s) { calls.push('vol:' + m + ':' + s); } },
    saveDamaged: false, saveFuture: false, saveFutureProtected: false, saveCleared: false,
    saveWarningEl: null, flashGameNotice() { calls.push('notice'); },
    reflectBloodToggle() { calls.push('blood'); }, syncDifficultyPicker() { calls.push('diff'); },
    syncNameInputs() { calls.push('name'); }, syncSecondaryClassPickers() { calls.push('class'); },
    refreshBestLabels() { calls.push('best'); }, paintSharedBoard() { calls.push('board'); },
    __code: []
  };
  for (const name of ['loadBest', 'nameAllowed', 'defaultSave', 'saveParseOpts', 'applyParsedSave', 'refreshStorageFx', 'applyExternalSaveLive', 'refreshMenuAfterStorageSync', 'applyExternalFutureSave', 'applyExternalDamagedSave', 'handleExternalParseFailure', 'readFutureSaveBackup', 'handleExternalSaveNull', 'handleExternalSaveValue', 'handleStorageClearEvent', 'handleExternalBest', 'applyExternalSave', 'onStorageSync', 'bindStorageSync', 'showSaveDamageWarning']) loadFunction(name, sandbox);
  vm.createContext(sandbox);
  vm.runInContext(sandbox.__code.join('\n'), sandbox);
  sandbox.bindStorageSync();
  assert.equal(typeof storageHandler, 'function', 'storage listener registered');

  // Tab B saved a new name, class and settings; this tab receives the event while on the menu.
  storageHandler({ key: 'ironblood.save.v2', newValue: JSON.stringify({ name: 'SKADI', class: 'sigrun', highestBoss: 3, cycle: 1, upgrades: ['vigor'], difficulty: 'normal', blood: false, musicVol: 40, sfxVol: 70, boonsSeen: ['vigor'], boonsPicked: ['vigor'] }) });
  assert.equal(sandbox.save.name, 'SKADI');
  assert.equal(sandbox.save.class, 'sigrun');
  assert.equal(sandbox.save.highestBoss, 3);
  assert.deepEqual(sandbox.save.upgrades, ['vigor']);
  assert.equal(sandbox.save.musicVol, 40);
  assert.equal(sandbox.save.sfxVol, 70);
  assert.equal(sandbox.save.blood, false);
  for (const call of ['vol:40:70', 'diff', 'name', 'class', 'best']) assert.ok(calls.indexOf(call) !== -1, 'menu refreshed: ' + call);

  // Best-score and board events refresh their views.
  storage.store.set('ironblood.best', '1234');
  storageHandler({ key: 'ironblood.best', newValue: '1234' });
  assert.equal(sandbox.game.best, 1234);
  calls.length = 0;
  sandbox.game.boardOpen = true;
  storageHandler({ key: 'ironblood.runs.v1', newValue: '[]' });
  assert.ok(calls.indexOf('board') !== -1, 'open leaderboard repaints');
  calls.length = 0;
  sandbox.game.boardOpen = false;
  storageHandler({ key: 'ironblood.runs.v1', newValue: '[]' });
  assert.equal(calls.indexOf('board'), -1);
  assert.equal(storageHandler(null), undefined, 'null event is ignored');

  // During a run, settings sync but the live run's identity and saga are not clobbered.
  sandbox.game.state = 'playing';
  storageHandler({ key: 'ironblood.save.v2', newValue: JSON.stringify({ name: 'OTHER', class: 'bjorn', highestBoss: 9, cycle: 2, upgrades: [], blood: true, musicVol: 20, sfxVol: 30 }) });
  assert.equal(sandbox.save.name, 'SKADI', 'active run keeps its name');
  assert.equal(sandbox.save.highestBoss, 3, 'active run keeps its progress');
  assert.equal(sandbox.save.musicVol, 20);
  assert.equal(sandbox.save.sfxVol, 30);
  assert.equal(sandbox.save.blood, true);

  // A corrupt other-tab payload while on the menu resets to a fresh saga with the damaged flag.
  sandbox.game.state = 'menu';
  storageHandler({ key: 'ironblood.save.v2', newValue: '{broken' });
  assert.equal(sandbox.save.name, '');
  assert.equal(sandbox.save.highestBoss, 0);
  assert.equal(sandbox.save.cycle, 1);
  assert.equal(sandbox.saveDamaged, true);
});

test('stale guest input and snapshot sequence numbers are ignored while legacy messages still work', () => {
  const sandbox = {
    console, Core,
    clamp: Core.clamp, INPUT_MS: 50,
    net: { mode: 'guest', myId: 1, inputSeq: 5, dashRequest: false, lastInputAt: -1000, lastInputSentAt: -1000, lastInputSig: '', welcome: true, lastSnapSeq: 0 },
    input: { tapQueued: 0 }, game: { state: 'playing' },
    performance: { now: () => 1000 },
    guestCanSend: () => true, getLocalPlayer: () => ({ dead: false }), guestUpdateAim() {},
    getMoveInput: () => ({ x: 0, y: 0 }),
    buildGuestInput: (lp, mv, tap, dash) => ({ t: 'in', x: mv.x, y: mv.y, tap, d: !!dash }),
    inputSignature: (m) => JSON.stringify(m),
    sent: [], applied: [], huds: 0,
    sendGuest(m) { sandbox.sent.push(m); },
    applySnapshot(s) { sandbox.applied.push(s); },
    syncHud() { sandbox.huds++; },
    __code: []
  };
  for (const name of ['inputSeqStale', 'moveNum', 'hostHandleInput', 'guestInputUrgent', 'guestInputDue', 'guestSendInput', 'guestAnswerAwayIfHidden', 'guestHandleSnap']) loadFunction(name, sandbox);
  vm.createContext(sandbox);
  vm.runInContext(sandbox.__code.join('\n'), sandbox);

  // Host accepts guest input in order and ignores duplicate/older packets.
  const p = { netMove: { x: 0, y: 0 }, netAim: 0, netAtk: false, netBlk: false, tapQueued: 0, netDash: false };
  sandbox.hostHandleInput(null, p, { x: 1, y: 0, sq: 2, a: 0.5, atk: true, blk: false, tap: 1 });
  assert.equal(p.netMove.x, 1);
  assert.equal(p.netAtk, true);
  assert.equal(p.netAim, 0.5);
  sandbox.hostHandleInput(null, p, { x: -1, y: 0, sq: 1, atk: false });
  assert.equal(p.netMove.x, 1, 'older packet cannot reverse movement');
  assert.equal(p.netAtk, true, 'older packet cannot release attack state');
  sandbox.hostHandleInput(null, p, { x: -1, y: 0, sq: 2, atk: false });
  assert.equal(p.netMove.x, 1, 'duplicate sequence is ignored');
  sandbox.hostHandleInput(null, p, { x: -0.5, y: 0.25, sq: 3, a: 1.2 });
  assert.equal(p.netMove.x, -0.5);
  assert.equal(p.netAim, 1.2);
  sandbox.hostHandleInput(null, p, { x: 0.25, y: 0, atk: false });
  assert.equal(p.netMove.x, 0.25, 'legacy packet without sq still applies');
  sandbox.hostHandleInput(null, p, { x: 'bad', y: NaN, sq: NaN });
  assert.equal(p.netMove.x, 0);
  assert.equal(p.netMove.y, 0);

  // Guest outgoing input increments a sequence number on every sent packet.
  sandbox.guestSendInput(true);
  sandbox.guestSendInput(true);
  assert.equal(sandbox.sent.length, 2);
  assert.equal(sandbox.sent[0].sq, 6);
  assert.equal(sandbox.sent[1].sq, 7);

  // Guest ignores older/duplicate snapshots and accepts newer or legacy snapshots.
  sandbox.guestHandleSnap({ q: 2, s: 'first' });
  sandbox.guestHandleSnap({ q: 1, s: 'stale' });
  sandbox.guestHandleSnap({ q: 2, s: 'duplicate' });
  sandbox.guestHandleSnap({ q: 3, s: 'newer' });
  sandbox.guestHandleSnap({ s: 'legacy' });
  assert.deepEqual(sandbox.applied, ['first', 'newer', 'legacy']);
  assert.equal(sandbox.huds, 3);
});

test('touch buttons keep their owning pointer across fingers and blur releases the joystick pointer', () => {
  const captured = [], released = [];
  function fakeEl() {
    return {
      classes: new Set(), style: {},
      classList: {
        add(c) { this._owner.classes.add(c); }, remove(c) { this._owner.classes.delete(c); },
        contains(c) { return this._owner.classes.has(c); }
      },
      setPointerCapture(id) { captured.push(id); },
      releasePointerCapture(id) { released.push(id); }
    };
  }
  const els = { axeBtn: fakeEl(), blockBtn: fakeEl(), joyKnob: fakeEl() };
  for (const el of Object.values(els)) el.classList._owner = el;
  const sandbox = {
    console, Math, CHARGE_HOLD_DELAY: 0.18,
    performance: { now: () => 1000 },
    input: { keys: new Set(['KeyA']), mx: 0, my: 0, mouseDown: true, touchMoveX: 0, touchMoveY: 0, touchAttack: false, mouseBlock: false, touchBlock: true, tapQueued: 2 },
    net: { dashRequest: true },
    players: [{ netIsRemote: false, charging: true, chargeT: 2, chargeHoldT: 1, chargeReadyT: 1, chargeExpiredHold: true, tapQueued: 2, blocking: true, blockT: 1 }],
    touchPointerIds: { axe: null, block: null },
    joyState: {
      id: null, baseX: 0, baseY: 0, r: 48,
      zone: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }), setPointerCapture: (id) => captured.push(id), releasePointerCapture: (id) => released.push(id) },
      knob: { style: { transform: '' } }
    },
    document: { getElementById: (id) => els[id] || null },
    queueLocalTap() { sandbox.taps = (sandbox.taps || 0) + 1; },
    taps: 0, __code: []
  };
  for (const name of ['resetInput', 'joyMove', 'joyStart', 'joyEnd', 'onAxePointerDown', 'axeEnd', 'onAxePointerUp', 'onBlockPointerDown', 'blockEnd']) loadFunction(name, sandbox);
  vm.createContext(sandbox);
  vm.runInContext(sandbox.__code.join('\n'), sandbox);
  const ev = (id, x, y) => ({ pointerId: id, clientX: x == null ? 100 : x, clientY: y == null ? 100 : y, preventDefault() {} });

  // Two fingers on the attack button: the second finger down and its release do not cancel the first.
  sandbox.onAxePointerDown(ev(4, 10, 10));
  sandbox.onAxePointerDown(ev(5, 20, 20));
  assert.equal(sandbox.touchPointerIds.axe, 4);
  assert.equal(sandbox.input.touchAttack, true);
  sandbox.onAxePointerUp(ev(5, 20, 20));
  assert.equal(sandbox.touchPointerIds.axe, 4, 'other finger release is ignored');
  assert.equal(sandbox.input.touchAttack, true);
  assert.equal(sandbox.taps, 0);
  sandbox.onAxePointerUp(ev(4, 10, 10));
  assert.equal(sandbox.touchPointerIds.axe, null);
  assert.equal(sandbox.input.touchAttack, false);
  assert.equal(sandbox.taps, 1, 'release of the owning finger queues the tap');

  // Same ownership rule for block.
  sandbox.onBlockPointerDown(ev(3));
  sandbox.onBlockPointerDown(ev(4));
  assert.equal(sandbox.touchPointerIds.block, 3);
  assert.equal(sandbox.input.touchBlock, true);
  sandbox.blockEnd(ev(4));
  assert.equal(sandbox.touchPointerIds.block, 3);
  assert.equal(sandbox.input.touchBlock, true);
  sandbox.blockEnd(ev(3));
  assert.equal(sandbox.touchPointerIds.block, null);
  assert.equal(sandbox.input.touchBlock, false);

  // Joystick pointer 8 is active, then the window loses focus mid-drag.
  sandbox.joyStart(ev(8, 150, 100));
  assert.equal(sandbox.joyState.id, 8);
  assert.ok(Math.abs(sandbox.input.touchMoveX - 50 / 64) < 1e-12, 'joystick moved right');
  sandbox.resetInput();
  assert.equal(sandbox.joyState.id, null, 'blur releases the joystick pointer owner');
  assert.ok(released.indexOf(8) !== -1, 'pointer capture released on blur');
  assert.equal(sandbox.input.touchMoveX, 0);
  assert.equal(sandbox.input.touchAttack, false);
  assert.equal(sandbox.input.touchBlock, false);
  assert.equal(sandbox.players[0].charging, false, 'local charge cancelled on blur');
  assert.equal(sandbox.players[0].blocking, false);
  assert.equal(sandbox.net.dashRequest, false);
  // A new finger on the joystick after focus returns is accepted instead of ignored as stale id 8.
  sandbox.joyStart(ev(9, 120, 100));
  assert.equal(sandbox.joyState.id, 9);
  assert.ok(Math.abs(sandbox.input.touchMoveX - 20 / 64) < 1e-12, 'new joystick drag works after blur');
  sandbox.joyEnd(ev(8, 120, 100));
  assert.equal(sandbox.joyState.id, 9, 'old pointer end does not clear the new owner');
  sandbox.joyEnd(ev(9, 120, 100));
  assert.equal(sandbox.joyState.id, null);
  assert.equal(sandbox.input.touchMoveX, 0);
});
