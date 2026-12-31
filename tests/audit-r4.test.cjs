'use strict';

// Audit round 4 regression tests: paused boss rescale, guest first-snapshot
// reset, sticky saveCleared, cross-tab clear/newer-save handling, live volume
// sync, join picker focus, end/duel/upgrade focus and dialog ARIA, 40 px lobby
// sign-out, audio failure notice, and Discord auth popup cleanup.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const audioSrc = fs.readFileSync(path.join(root, 'js/audio.js'), 'utf8');
const discordSrc = fs.readFileSync(path.join(root, 'js/discord.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const BS = String.fromCharCode(92);
const LF = String.fromCharCode(10);

function functionSource(name, src) {
  const text = src || source;
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(text);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = text.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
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
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, Number, Math, String }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => functionSource(n)).join(LF), ctx);
  return ctx;
}

test('round 4: paused boss rescale recalculates boss hp and party scaling', () => {
  const boss = { state: 'attack', cycle: 1, defHp: 500, maxHp: 1000, hp: 600, order: 1, difficulty: 'normal', partySize: 1 };
  const ctx = loadFns(['rescaleBossForParty'], {
    boss, game: { state: 'paused', difficulty: 'normal' }, players: [{}, {}],
    boonScaleFor: () => ({ power: 0 }),
    difficultyFor: () => ({ hpMul: 1, dmgMul: 1, speedMul: 1, castMul: 1 }),
    bossBaseHp: (base, cyc, scale, diff) => base,
    scaledBossHp: (base, n) => base * n,
    bossDmgMul: () => 1.2, bossSpeedMul: () => 1.1, bossCastMul: () => 1,
    hudCache: { trial: '', boss: 0, boonHint: '' }
  });
  ctx.rescaleBossForParty(1, 2);
  assert.equal(boss.partySize, 2);
  assert.equal(boss.maxHp, 1000);
  assert.equal(boss.hp, 600, 'same max keeps hp proportional');
  ctx.game.state = 'ended';
  boss.partySize = 2; boss.maxHp = 1000; boss.hp = 600;
  ctx.rescaleBossForParty(2, 1);
  assert.equal(boss.partySize, 2, 'final/ended screens are not rescaled');
});

test('round 4: guests reset solo progress on first paused or upgrade snapshot', () => {
  for (const fn of ['applySnapshotPlaying', 'applySnapshotUpgrade', 'applySnapshotPaused']) {
    assert.match(functionSource(fn), /resetGuestRaidOnStart\(prevState\)/, fn + ' resets the guest raid on entering from the lobby');
  }
  assert.match(functionSource('applySnapshotUpgrade'), /if \(prevState !== 'upgrade'\) resetGuestRaidOnStart\(prevState\);/);
  assert.match(functionSource('applySnapshotPaused'), /if \(prevState !== 'paused'\) resetGuestRaidOnStart\(prevState\);/);
  assert.match(functionSource('resetGuestRaidOnStart'), /if \(net\.pvp \|\| !guestArrivedFromLobby\(prevState\)\) return;/);
});

test('round 4: starting a new run clears the sticky saveCleared flag', () => {
  assert.match(functionSource('resetStartRunState'), /saveCleared = false;/);
});

test('round 4: cross-tab null clear and newer-save backup are handled separately', () => {
  const calls = [];
  let stored = JSON.stringify({ version: 5, name: 'NEWER' });
  const ctx = loadFns(['readFutureSaveBackup', 'handleExternalSaveNull'], {
    FUTURE_SAVE_KEY: 'ironblood.save.future',
    localStorage: { getItem: k => k === 'ironblood.save.future' ? stored : null },
    saveParseOpts: () => ({}),
    Core: { parseSaveState: raw => ({ future: true, raw }) },
    applyExternalFutureSave: () => calls.push('future'),
    handleExternalSaveCleared: () => calls.push('cleared')
  });
  ctx.handleExternalSaveNull();
  assert.deepEqual(Array.from(calls), ['future'], 'a newer-build backup survives a save-key removal');
  stored = null;
  ctx.handleExternalSaveNull();
  assert.deepEqual(Array.from(calls), ['future', 'cleared'], 'no backup means a real clear');
  assert.match(functionSource('handleStorageClearEvent'), /handleExternalSaveCleared\(\)/);
  assert.match(functionSource('handleStorageClearEvent'), /if \(game\.boardOpen\) paintSharedBoard\(\)/);
  assert.match(functionSource('onStorageSync'), /if \(e\.key === null\) \{ handleStorageClearEvent\(\); return; \}/);
  assert.match(functionSource('onStorageSync'), /handleExternalSaveValue\(e\.newValue\)/);
});

test('round 4: storage volume sync and join picker focus the saved preset', () => {
  assert.match(functionSource('applyExternalSaveLive'), /Sound\.setVolumes\(save\.musicVol, save\.sfxVol\)/);
  assert.match(functionSource('armJoinClassPicker'), /querySelector\('\.class-card\.on'\)/);
  assert.doesNotMatch(functionSource('armJoinClassPicker'), /querySelector\('\.class-card'\)/);
});

test('round 4: end, duel and upgrade dialogs have focus entry and dialog ARIA', () => {
  assert.match(html, /<section class="screen hidden" id="end" role="dialog" aria-modal="true" aria-labelledby="endTitle" aria-label="Saga result">/);
  assert.match(html, /<section class="screen hidden" id="duelEnd" role="dialog" aria-modal="true" aria-labelledby="duelEndTitle" aria-label="Duel result">/);
  assert.match(html, /<section class="screen hidden" id="upgrade" role="dialog" aria-modal="true" aria-labelledby="upgradeTitle" aria-label="Choose a boon">/);
  for (const id of ['endTitle', 'duelEndTitle', 'upgradeTitle']) assert.match(html, new RegExp('id="' + id + '"'), id + ' exists');
  assert.match(functionSource('showEndScreen'), /focusEndScreen\(\)/);
  assert.match(functionSource('showDuelEnd'), /focusDuelEndScreen\(\)/);
  assert.match(functionSource('beginUpgradePhase'), /focusUpgradeDialog/);
  assert.match(functionSource('applySnapshotUpgrade'), /focusUpgradeDialog/);
  assert.match(functionSource('focusUpgradeDialog'), /\.upgrade-card:not\(\[disabled\]\)/);
  // Buttons: focusable end button skips hidden/disabled options.
  const focused = [];
  const mkBtn = (id, hidden, disabled) => ({ id, disabled: !!disabled, classList: { contains: c => hidden && c === 'hidden' }, focus() { focused.push(id); } });
  const ctx = loadFns(['firstUsableButton', 'focusButtonSafe', 'focusEndScreen'], {
    againBtn: mkBtn('again', true, false), endMenuBtn: mkBtn('menu', false, false), leaveEndBtn: mkBtn('leave', false, false)
  });
  ctx.focusEndScreen();
  assert.deepEqual(focused, ['menu'], 'hidden Again is skipped');
});

test('round 4: upgrade and end screens join the modal Tab trap', () => {
  const cls = (hidden) => ({ contains: c => hidden && c === 'hidden' });
  const upgradeEl = { id: 'upgrade', classList: cls(false) };
  const duelEndEl = { id: 'duelEnd', classList: cls(true) };
  const endEl = { id: 'end', classList: cls(false) };
  const ctx = loadFns(['extraModalDialog', 'modalDialogEl'], {
    upgradeEl, duelEndEl, endEl,
    controlsIntroOpen: () => false, isQuitConfirmOpen: () => false, isEndRunConfirmOpen: () => false
  });
  assert.equal(ctx.modalDialogEl(), upgradeEl, 'upgrade picker is a modal dialog');
  upgradeEl.classList = cls(true);
  assert.equal(ctx.modalDialogEl(), endEl, 'end screen is a modal dialog');
  duelEndEl.classList = cls(false);
  assert.equal(ctx.modalDialogEl(), duelEndEl, 'duel end screen is a modal dialog');
  endEl.classList = cls(true); duelEndEl.classList = cls(true);
  assert.equal(ctx.modalDialogEl(), null);
});

test('round 4: quit confirmation uses title and text ids, lobby sign-out is 40 px on phone', () => {
  assert.match(html, /id="quitConfirm" role="alertdialog" aria-modal="true" aria-label="Quit run confirmation" aria-labelledby="quitTitle" aria-describedby="quitText"/);
  assert.match(html, /<div class="quit-title" id="quitTitle">ABANDON THE SAGA\?<\/div>/);
  assert.match(html, /<div class="quit-text" id="quitText">/);
  assert.match(css, /#lobby \.discord-signout \{ min-width: 40px; min-height: 40px;/);
});

test('round 4: audio preload times out and reports load failures once', () => {
  assert.match(audioSrc, /function fetchAudioFile\(path\)[\s\S]*?AbortController[\s\S]*?8000/);
  assert.match(audioSrc, /rawReady\.set\(path, fetchAudioFile\(path\)\)/);
  assert.match(audioSrc, /function reportAudioError\(\)[\s\S]*?api\.onAudioError/);
  assert.match(audioSrc, /Web Audio API is not available'\);\s*reportAudioError\(\);/);
  assert.match(audioSrc, /applyMusic\(\);\s*reportAudioError\(\);/);
  assert.match(audioSrc, /onAudioError: null/);
  assert.match(source, /Sound\.onAudioError = \(\) => \{[\s\S]*?SOUND UNAVAILABLE/);
});

test('round 4: Discord cleanup closes its auth popup with a guarded call', () => {
  const close = functionSource('closeAuthPopup', discordSrc);
  assert.match(close, /typeof p\.popup\.close !== 'function'/);
  assert.match(close, /try \{ p\.popup\.close\(\); \} catch \(err\)/);
  assert.match(functionSource('discordCleanup', discordSrc), /closeAuthPopup\(p\);/);
  // A popup without close (older fake windows) must not throw from cleanup.
  const ctx = vm.createContext({ console });
  vm.runInContext(functionSource('closeAuthPopup', discordSrc), ctx);
  assert.doesNotThrow(() => ctx.closeAuthPopup({ popup: { closed: true } }));
  let closed = false;
  ctx.closeAuthPopup({ popup: { close() { closed = true; } } });
  assert.equal(closed, true);
});
