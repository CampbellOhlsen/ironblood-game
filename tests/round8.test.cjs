'use strict';

// Round-8 regression tests: save versioning, future-version backup, storage
// cleared while open, focus-loss pause and audio/focus wiring.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const audio = fs.readFileSync(path.join(root, 'js/audio.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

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

function fakeStorage(initial, failKeys) {
  const store = new Map(Object.entries(initial || {}));
  const fail = failKeys || {};
  return {
    store,
    localStorage: {
      getItem(k) { return store.has(k) ? store.get(k) : null; },
      setItem(k, v) { if (fail[k]) throw new Error('blocked'); store.set(k, String(v)); },
      removeItem(k) { store.delete(k); }
    }
  };
}

function saveEnv(storage, save) {
  const warningEl = { classList: fakeClassList(true) };
  const titleEl = { textContent: '' };
  const textEl = { textContent: '' };
  return {
    Core, localStorage: storage.localStorage, SAVE_KEY: 'ironblood.save.v2',
    FUTURE_SAVE_KEY: 'ironblood.save.future', window: {},
    UPGRADE_IDS: ['vigor'], CLASSES: [{ id: 'bjorn' }, { id: 'sigrun' }],
    DIFFICULTIES: [{ id: 'normal' }], BOSS_COUNT: 10,
    save, saveDamaged: false, saveFuture: false, saveFutureProtected: false, saveCleared: false,
    saveWriteFailed: false, menuStatusEl: { textContent: '', style: {} },
    saveWarningEl: warningEl, saveWarningTitleEl: titleEl, saveWarningTextEl: textEl
  };
}

test('round 8: old saves migrate, writes carry the version, and future saves are backed up or protected', () => {
  const old = JSON.stringify({ name: 'RUNE', class: 'sigrun', highestBoss: 3, cycle: 1, upgrades: ['vigor'] });
  const storage = fakeStorage({ 'ironblood.save.v2': old, 'ironblood.best': '450' });
  const sandbox = loadFns(
    ['loadBest', 'nameAllowed', 'defaultSave', 'saveParseOpts', 'applyParsedSave', 'backupFutureSave', 'loadSave', 'writeSave', 'saveAlertCopy', 'showSaveDamageWarning'],
    saveEnv(storage, null)
  );
  let loaded = sandbox.loadSave();
  assert.equal(loaded.name, 'RUNE');
  assert.equal(loaded.class, 'sigrun');
  assert.equal(loaded.highestBoss, 3);
  assert.equal(loaded.bestScore, 450);
  assert.equal(sandbox.saveDamaged, false);
  assert.equal(sandbox.saveFuture, false);
  assert.equal(sandbox.saveCleared, false);
  sandbox.save = loaded;
  delete sandbox.save.nameRejected;
  assert.equal(sandbox.writeSave(), true);
  const migrated = JSON.parse(storage.store.get('ironblood.save.v2'));
  assert.equal(migrated.version, Core.SAVE_VERSION);
  assert.equal(migrated.name, 'RUNE');
  assert.equal(migrated.highestBoss, 3);

  const rawFuture = JSON.stringify({ version: Core.SAVE_VERSION + 1, name: 'FUTURE', cycle: 4, upgrades: ['vigor'] });
  const futureStorage = fakeStorage({ 'ironblood.save.v2': rawFuture, 'ironblood.best': '900' });
  const future = loadFns(
    ['loadBest', 'nameAllowed', 'defaultSave', 'saveParseOpts', 'applyParsedSave', 'backupFutureSave', 'loadSave', 'writeSave', 'saveAlertCopy', 'showSaveDamageWarning'],
    saveEnv(futureStorage, null)
  );
  loaded = future.loadSave();
  assert.equal(loaded.name, '', 'fresh defaults load instead of a newer save');
  assert.equal(loaded.cycle, 1);
  assert.equal(loaded.bestScore, 900, 'separate best score still loads');
  assert.equal(future.saveFuture, true);
  assert.equal(future.saveFutureProtected, false);
  assert.equal(futureStorage.store.get('ironblood.save.future'), rawFuture, 'future save is backed up');
  assert.equal(futureStorage.store.has('ironblood.save.v2'), false, 'main key is cleared after backup');
  future.showSaveDamageWarning();
  assert.equal(future.saveWarningTitleEl.textContent, 'SAVE FROM A NEWER VERSION');
  assert.match(future.saveWarningTextEl.textContent, /backup copy was kept on this device/);
  assert.equal(future.saveWarningEl.classList.contains('hidden'), false);

  const blocked = fakeStorage({ 'ironblood.save.v2': rawFuture }, { 'ironblood.save.future': true });
  const protectedSave = loadFns(
    ['loadBest', 'nameAllowed', 'defaultSave', 'saveParseOpts', 'applyParsedSave', 'backupFutureSave', 'loadSave', 'writeSave', 'saveAlertCopy', 'showSaveDamageWarning'],
    saveEnv(blocked, null)
  );
  loaded = protectedSave.loadSave();
  assert.equal(loaded.name, '');
  assert.equal(protectedSave.saveFuture, true);
  assert.equal(protectedSave.saveFutureProtected, true);
  assert.equal(blocked.store.get('ironblood.save.v2'), rawFuture, 'failed backup leaves the newer save untouched');
  protectedSave.showSaveDamageWarning();
  assert.match(protectedSave.saveWarningTextEl.textContent, /left untouched/);
  protectedSave.save = loaded;
  assert.equal(protectedSave.writeSave(), false, 'protected newer save is never overwritten');
  assert.equal(blocked.store.get('ironblood.save.v2'), rawFuture);
});

test('round 8: storage cleared while open resets the menu save with a clear alert and leaves a live run playable', () => {
  const stored = { cycle: 2, upgrades: ['vigor'], highestBoss: 4, runActive: false, bestScore: 10, name: 'RUNE', class: 'sigrun', difficulty: 'hard', blood: false, musicVol: 40, sfxVol: 70, boonsSeen: ['vigor'], boonsPicked: ['vigor'] };
  const storage = fakeStorage({ 'ironblood.save.v2': JSON.stringify(stored), 'ironblood.best': '450' }, { 'ironblood.save.v2': false, 'ironblood.save.future': false });
  const calls = [], notices = [];
  const env = Object.assign(saveEnv(storage, stored), {
    game: { state: 'menu', best: 10, boardOpen: false }, nameMustPick: true,
    Sound: { setVolumes(m, s) { calls.push('vol:' + m + ':' + s); } },
    reflectBloodToggle() { calls.push('blood'); }, reflectCrtOverlay() { calls.push('crt'); }, reflectFringeOverlay() { calls.push('fringe'); }, reflectGlassWarp() { calls.push('glass'); }, reflectBloom() { calls.push('bloom'); }, syncDifficultyPicker() { calls.push('diff'); },
    syncNameInputs() { calls.push('name'); }, syncSecondaryClassPickers() { calls.push('class'); },
    refreshBestLabels() { calls.push('best'); }, paintSharedBoard() { calls.push('board'); },
    flashGameNotice(text, kind, ms) { notices.push({ text, kind, ms }); }
  });
  const sandbox = loadFns(
    ['loadBest', 'nameAllowed', 'defaultSave', 'saveParseOpts', 'applyParsedSave', 'saveAlertCopy', 'showSaveDamageWarning', 'refreshStorageFx', 'applyExternalSaveLive', 'refreshMenuAfterStorageSync', 'freshSaveAfterClear', 'handleExternalSaveCleared', 'applyExternalFutureSave', 'applyExternalSave', 'onStorageSync'],
    env
  );
  sandbox.onStorageSync({ key: 'ironblood.save.v2', newValue: null });
  assert.equal(sandbox.save.name, '');
  assert.equal(sandbox.save.class, 'bjorn');
  assert.equal(sandbox.save.difficulty, 'normal');
  assert.equal(sandbox.save.highestBoss, 0);
  assert.equal(sandbox.save.cycle, 1);
  assert.deepEqual(Array.from(sandbox.save.upgrades), []);
  assert.equal(sandbox.save.blood, true);
  assert.equal(sandbox.save.musicVol, 70);
  assert.equal(sandbox.save.sfxVol, 85);
  assert.equal(sandbox.save.glass, true);
  assert.equal(sandbox.save.bloom, true);
  assert.equal(sandbox.saveCleared, true);
  assert.equal(sandbox.saveWarningTitleEl.textContent, 'SAVED PROGRESS WAS CLEARED');
  assert.match(sandbox.saveWarningTextEl.textContent, /removed from this browser in another tab/);
  assert.equal(sandbox.saveWarningEl.classList.contains('hidden'), false);
  assert.equal(sandbox.game.best, 450, 'best score stays while its own key remains');
  for (const call of ['vol:70:85', 'blood', 'crt', 'fringe', 'glass', 'bloom', 'diff', 'name', 'class', 'best']) assert.ok(calls.indexOf(call) !== -1, 'menu refreshed: ' + call);

  calls.length = 0;
  storage.store.delete('ironblood.best');
  sandbox.onStorageSync({ key: 'ironblood.best', newValue: null });
  assert.equal(sandbox.game.best, 0);
  assert.equal(sandbox.save.bestScore, 0);
  assert.ok(calls.indexOf('best') !== -1, 'best score labels refresh when cleared');

  // A cleared event during a live run keeps the fight and shows a notice.
  sandbox.game.state = 'playing';
  sandbox.save.highestBoss = 3;
  sandbox.save.name = 'RUNE';
  sandbox.saveCleared = false;
  sandbox.onStorageSync({ key: 'ironblood.save.v2', newValue: null });
  assert.equal(sandbox.game.state, 'playing');
  assert.equal(sandbox.save.highestBoss, 3, 'active run state is not wiped');
  assert.equal(sandbox.saveCleared, true);
  assert.equal(notices.length, 1);
  assert.match(notices[0].text, /SAVED PROGRESS WAS CLEARED IN ANOTHER TAB/);
  assert.equal(notices[0].kind, 'warn');

  // A newer save written by another tab shows the newer-version warning instead of loading it.
  sandbox.game.state = 'menu';
  sandbox.saveCleared = false;
  sandbox.saveFuture = false;
  sandbox.saveDamaged = false;
  sandbox.onStorageSync({ key: 'ironblood.save.v2', newValue: JSON.stringify({ version: Core.SAVE_VERSION + 1, name: 'NEWER' }) });
  assert.equal(sandbox.saveFuture, true);
  assert.equal(sandbox.saveFutureProtected, true);
  assert.equal(sandbox.saveWarningTitleEl.textContent, 'SAVE FROM A NEWER VERSION');
  assert.equal(sandbox.save.highestBoss, 3, 'other-tab newer save is not applied');
});

test('round 8: focus loss pauses solo/host fights and resets input; guest keeps playing; audio resumes', () => {
  const calls = [];
  const sandbox = loadFns(['pauseOnFocusLoss', 'onWindowBlur', 'onVisibilityChange', 'detailDocHidden', 'flushGuestNeutralInput', 'noteVisibleWake'], {
    game: { state: 'playing' }, net: { mode: 'solo' }, devPanelOpen: () => false,
    document: { visibilityState: 'hidden' },
    resetInput() { calls.push('reset'); }, pauseHostGame() { calls.push('pause'); }
  });
  sandbox.onWindowBlur();
  assert.deepEqual(calls, ['reset', 'pause']);
  calls.length = 0;
  sandbox.game.state = 'playing'; sandbox.net.mode = 'host';
  sandbox.onVisibilityChange();
  assert.deepEqual(calls, ['reset', 'pause'], 'a hidden tab pauses a host fight');
  calls.length = 0;
  sandbox.game.state = 'playing'; sandbox.net.mode = 'guest';
  sandbox.onWindowBlur();
  assert.deepEqual(calls, ['reset'], 'a guest never pauses the host fight');
  calls.length = 0;
  sandbox.game.state = 'playing'; sandbox.net.mode = 'solo';
  sandbox.devPanelOpen = () => true;
  sandbox.onWindowBlur();
  assert.deepEqual(calls, ['reset'], 'a visible developer panel is not paused');
  calls.length = 0;
  sandbox.devPanelOpen = () => false; sandbox.document.visibilityState = 'visible';
  sandbox.onVisibilityChange();
  assert.deepEqual(calls, [], 'visible tab does nothing');

  assert.match(audio, /function resumeAudioContext\(/);
  assert.match(audio, /window\.addEventListener\('focus', resumeAudioContext\)/);
  assert.match(audio, /document\.addEventListener\('visibilitychange', onAudioVisibility\)/);
  assert.match(audio, /window\.addEventListener\('storage', onMuteStorage\)/);
  assert.match(audio, /resume: resumeAudioContext/);
  assert.match(game, /document\.addEventListener\('visibilitychange', onVisibilityChange\)/);
  assert.match(game, /function pauseOnFocusLoss\(\)/);
  assert.match(html, /id="saveWarningTitle"/);
  assert.match(html, /id="saveWarningText"/);
  assert.match(game, /SAVE FROM A NEWER VERSION/);
  assert.match(game, /SAVED PROGRESS WAS CLEARED/);
});
