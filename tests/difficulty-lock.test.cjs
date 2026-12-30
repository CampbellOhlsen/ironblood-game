'use strict';

// Round 7: difficulty is locked while a saved run is in progress (cycles,
// bosses or boons), in the menu and in a mid-cycle multiplayer lobby, and
// unlocks again when the run ends (victory, defeat or END CURRENT RUN).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const DIFFS = [
  { id: 'easy', label: 'EASY', desc: 'easy desc' },
  { id: 'normal', label: 'NORMAL', desc: 'normal desc' },
  { id: 'hard', label: 'HARD', desc: 'hard desc' }
];
const DIFF_IDS = ['easy', 'normal', 'hard'];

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

function fakeClassList(initial) {
  const set = new Set(initial || []);
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); },
    toggle(c, on) { if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); } else if (on) set.add(c); else set.delete(c); }
  };
}

function fakeDiffButton(id, on) {
  return {
    disabled: false, title: '',
    attrs: { 'data-diff': id, 'aria-disabled': 'false', 'aria-checked': on ? 'true' : 'false' },
    classList: fakeClassList(on ? ['diff-btn', 'on'] : ['diff-btn']),
    getAttribute(name) { return this.attrs[name]; },
    setAttribute(name, value) { this.attrs[name] = String(value); }
  };
}

const SIGNATURES = ['difficultyFor', 'hasRunInProgress', 'difficultyLocked', 'difficultyLockTitleFor', 'syncDifficultyLock',
  'syncDifficultyPicker', 'setSavedDifficulty', 'syncRunControls', 'setLobbyDifficulty', 'syncLobbyDifficultyLock',
  'applyFreshSaga', 'confirmEndRun'];

function setup(opts) {
  opts = opts || {};
  const save = Object.assign({ cycle: 1, highestBoss: 0, runActive: false, upgrades: [], boonUpgrades: [], difficulty: 'normal', class: 'bjorn' }, opts.save || {});
  if (opts.noBoonArrays) { delete save.upgrades; delete save.boonUpgrades; }
  const net = Object.assign({ mode: 'solo', pvp: false, hostRunLocked: false }, opts.net || {});
  const game = Object.assign({ state: 'menu', difficulty: save.difficulty }, opts.game || {});
  const buttons = DIFF_IDS.map((id) => fakeDiffButton(id, id === save.difficulty));
  const diffPickEl = { classList: fakeClassList() };
  const diffPickLabelEl = { textContent: '2 · CHOOSE YOUR DIFFICULTY' };
  const diffButtonsEl = { querySelectorAll() { return buttons; } };
  const diffDescEl = { textContent: 'normal desc', classList: fakeClassList() };
  const diffLockNoteEl = { textContent: 'DIFFICULTY LOCKED UNTIL THE RUN ENDS', classList: fakeClassList(['hidden']) };
  const lobbyDifficultyEl = { textContent: '', dataset: {}, title: '', classList: fakeClassList() };
  const endRunBtn = { classList: fakeClassList(['hidden']), focus() {} };
  const menuEndNoteEl = { classList: fakeClassList(['hidden']) };
  const calls = { writes: 0, renders: 0, snaps: 0, status: '' };
  const hudCache = { boss: -1, trial: '', boons: '', cycle: '', boonHint: '', bossName: '', hp: -1, name: '' };
  const DIFFICULTY_BY_ID = Object.fromEntries(DIFFS.map((d) => [d.id, d]));
  const ctx = {
    console, Math, Core, BOSS_COUNT: 10, DIFFICULTY_BY_ID, game, save, net, hudCache,
    canChangeClass: Core.canChangeClass, canChangeDifficulty: Core.canChangeDifficulty, freshSaga: Core.freshSaga,
    diffPickEl, diffPickLabelEl, diffButtonsEl, diffDescEl, diffLockNoteEl, lobbyDifficultyEl,
    endRunBtn, menuEndNoteEl, classCardsEl: { querySelector() { return null; } },
    writeSave() { calls.writes++; },
    syncClassLock() {},
    renderLobby(list, isHost) { calls.renders++; },
    hostSendSnapshot() { calls.snaps++; },
    showEndRunConfirm() {},
    syncSecondaryClassPickers() {},
    setMenuStatus(text, kind) { calls.status = kind + ':' + text; },
    pvpModeInfo() { return { id: '1v1', label: '1V1' }; }
  };
  vm.createContext(ctx);
  vm.runInContext(SIGNATURES.map(functionSource).join('\n'), ctx);
  ctx.resetSagaProgress = function () { ctx.applyFreshSaga(); };
  ctx.refreshBestLabels = function () { ctx.syncRunControls(); };
  return { ctx, save, game, net, buttons, diffPickEl, diffPickLabelEl, diffDescEl, diffLockNoteEl, lobbyDifficultyEl, endRunBtn, menuEndNoteEl, calls };
}

function assertLockedUI(t, label) {
  assert.equal(t.diffPickEl.classList.contains('locked'), true, label + ' picker locked');
  assert.equal(t.diffPickLabelEl.textContent, '2 · CHOOSE YOUR DIFFICULTY', label + ' heading stays');
  assert.equal(t.diffLockNoteEl.classList.contains('hidden'), false, label + ' lock note shown');
  assert.match(t.diffLockNoteEl.textContent, /DIFFICULTY LOCKED UNTIL THE RUN ENDS/, label + ' note text');
  assert.equal(t.diffDescEl.classList.contains('hidden'), true, label + ' desc hidden');
  for (const b of t.buttons) {
    assert.equal(b.disabled, true, label + ' disables ' + b.getAttribute('data-diff'));
    assert.equal(b.getAttribute('aria-disabled'), 'true', label + ' aria-disabled ' + b.getAttribute('data-diff'));
    assert.match(b.title, /Locked until the run ends/, label + ' lock title ' + b.getAttribute('data-diff'));
  }
}

test('difficulty is locked while a saved run is mid-cycle (cycles, bosses, boons or active flag)', () => {
  const states = [
    { cycle: 2, highestBoss: 0, runActive: false, upgrades: [] },
    { cycle: 1, highestBoss: 3, runActive: false, upgrades: [] },
    { cycle: 2, highestBoss: 9, runActive: true, upgrades: [] },
    { cycle: 1, highestBoss: 0, runActive: false, upgrades: ['vigor'] },
    { cycle: 1, highestBoss: 0, runActive: false, upgrades: [], boonUpgrades: ['whetstone'] },
    { cycle: 1, highestBoss: 0, runActive: true, upgrades: [] }
  ];
  for (const state of states) {
    const t = setup({ save: Object.assign({ difficulty: 'normal' }, state) });
    assert.equal(t.ctx.hasRunInProgress(), true, 'run in progress ' + JSON.stringify(state));
    assert.equal(t.ctx.difficultyLocked(), true, 'difficulty locked ' + JSON.stringify(state));
    t.ctx.syncDifficultyPicker();
    t.ctx.syncRunControls();
    assertLockedUI(t, JSON.stringify(state));
    for (const id of ['easy', 'hard']) {
      t.ctx.setSavedDifficulty(id);
      assert.equal(t.save.difficulty, 'normal', 'locked run refuses ' + id + ' for ' + JSON.stringify(state));
      assert.equal(t.game.difficulty, 'normal', 'locked run keeps game difficulty for ' + id);
    }
    assert.equal(t.calls.writes, 0, 'locked clicks never write the save for ' + JSON.stringify(state));
    assert.equal(t.buttons.find((b) => b.getAttribute('data-diff') === 'normal').classList.contains('on'), true, 'chosen difficulty stays selected');
    // The existing class lock shares the same run check.
    assert.equal(Core.canChangeClass('menu', t.ctx.hasRunInProgress()), false, 'class stays locked too');
  }
  // Static wiring and greyed CSS mirror the locked class.
  assert.match(html, /<div class="diff-lock-note hidden" id="diffLockNote" role="note">DIFFICULTY LOCKED UNTIL THE RUN ENDS<\/div>/);
  assert.match(source, /if \(!diff \|\| !canChangeDifficulty\(game\.state, difficultyLocked\(\)\)\) return;/);
  assert.match(css, /\.diff-pick\.locked \.diff-btn:not\(\.on\) \{ opacity: \.4; filter: grayscale\(\.68\); \}/);
  assert.match(css, /\.diff-pick\.locked \.diff-btn \{ cursor: not-allowed; \}/);
  assert.match(css, /\.diff-pick\.locked \.class-pick-label \{ color: #ffd88a; \}/);
});

test('difficulty is locked in a mid-cycle multiplayer lobby for host and guest, and changes only before the run starts', () => {
  // Host lobby with a saved mid-run saga: locked, badge says so, no change allowed.
  const host = setup({
    save: { cycle: 2, highestBoss: 4, runActive: false, upgrades: ['vigor'], difficulty: 'normal' },
    net: { mode: 'host', pvp: false, hostRunLocked: false },
    game: { state: 'lobby', difficulty: 'normal' }
  });
  assert.equal(host.ctx.hasRunInProgress(), true);
  assert.equal(host.ctx.difficultyLocked(), true);
  host.ctx.syncRunControls();
  assertLockedUI(host, 'mid-cycle host lobby');
  host.ctx.syncLobbyDifficultyLock();
  assert.equal(host.lobbyDifficultyEl.classList.contains('locked'), true, 'host lobby badge locked');
  assert.equal(host.lobbyDifficultyEl.textContent, 'DIFFICULTY · NORMAL · LOCKED UNTIL THE RUN ENDS');
  assert.match(host.lobbyDifficultyEl.title, /locked until the run ends/i);
  host.ctx.setSavedDifficulty('hard');
  assert.equal(host.save.difficulty, 'normal', 'mid-cycle host cannot change difficulty');
  assert.equal(host.game.difficulty, 'normal', 'mid-cycle host raid difficulty stays');
  assert.equal(host.calls.writes, 0, 'mid-cycle host lobby write blocked');
  assert.equal(host.calls.renders, 0, 'mid-cycle host lobby refresh skipped');

  // Guest in a lobby whose host party is mid-cycle: host lock flag blocks the guest too.
  const guest = setup({
    save: { cycle: 1, highestBoss: 0, runActive: false, upgrades: [], difficulty: 'normal' },
    net: { mode: 'guest', pvp: false, hostRunLocked: true },
    game: { state: 'lobby', difficulty: 'normal' }
  });
  assert.equal(guest.ctx.hasRunInProgress(), false, 'guest has no local saved run');
  assert.equal(guest.ctx.difficultyLocked(), true, 'host mid-cycle lock reaches guest');
  guest.ctx.syncRunControls();
  assertLockedUI(guest, 'mid-cycle guest lobby');
  guest.ctx.setSavedDifficulty('hard');
  assert.equal(guest.save.difficulty, 'normal', 'guest cannot change difficulty in a mid-cycle lobby');
  assert.equal(guest.calls.writes, 0);

  // Fresh host lobby before the run starts: difficulty can change and the party gets it.
  const fresh = setup({
    save: { cycle: 1, highestBoss: 0, runActive: false, upgrades: [], difficulty: 'normal' },
    net: { mode: 'host', pvp: false, hostRunLocked: false },
    game: { state: 'lobby', difficulty: 'normal' }
  });
  assert.equal(fresh.ctx.difficultyLocked(), false);
  fresh.ctx.syncRunControls();
  assert.equal(fresh.diffPickEl.classList.contains('locked'), false, 'fresh lobby picker unlocked');
  fresh.ctx.setSavedDifficulty('hard');
  assert.equal(fresh.save.difficulty, 'hard', 'fresh host lobby can set difficulty before the run');
  assert.equal(fresh.game.difficulty, 'hard', 'host lobby passes the new difficulty to the raid');
  assert.equal(fresh.calls.writes, 1);
  assert.equal(fresh.calls.renders, 1, 'host lobby re-renders with the new badge');
  assert.equal(fresh.calls.snaps, 1, 'host lobby sends the new difficulty to guests');
  // Once the raid is running, the same host cannot change it again.
  fresh.game.state = 'playing';
  fresh.ctx.setSavedDifficulty('easy');
  assert.equal(fresh.save.difficulty, 'hard', 'difficulty frozen once the raid starts');
  assert.equal(fresh.calls.writes, 1, 'no write after the raid starts');
  // Core gate: menu/lobby only, never paused, playing, upgrade, ended or while locked.
  assert.equal(Core.canChangeDifficulty('menu', false), true);
  assert.equal(Core.canChangeDifficulty('lobby', false), true);
  for (const st of ['playing', 'paused', 'upgrade', 'ended', 'modes', 'joining', 'connecting', '', undefined]) {
    assert.equal(Core.canChangeDifficulty(st, false), false, 'blocked in state ' + String(st));
    assert.equal(Core.canChangeDifficulty(st, true), false, 'locked in state ' + String(st));
  }
  assert.equal(Core.canChangeDifficulty('menu', true), false);
  assert.equal(Core.canChangeDifficulty('lobby', true), false);
});

test('difficulty unlocks after the run ends by END CURRENT RUN, victory or defeat, and stays saved', () => {
  // END CURRENT RUN path.
  const t = setup({
    save: { cycle: 2, highestBoss: 3, runActive: true, upgrades: ['vigor'], difficulty: 'hard' },
    game: { state: 'menu', difficulty: 'hard' }
  });
  t.ctx.syncRunControls();
  assertLockedUI(t, 'before END CURRENT RUN');
  t.ctx.confirmEndRun();
  assert.equal(t.save.cycle, 1, 'END CURRENT RUN resets cycle');
  assert.equal(t.save.highestBoss, 0, 'END CURRENT RUN resets bosses');
  assert.equal(t.save.runActive, false, 'END CURRENT RUN clears runActive');
  assert.equal(t.save.upgrades.length, 0, 'END CURRENT RUN clears boons');
  assert.equal(t.save.difficulty, 'hard', 'difficulty stays saved after END CURRENT RUN');
  assert.equal(t.diffPickEl.classList.contains('locked'), false, 'picker unlocks after END CURRENT RUN');
  assert.equal(t.diffLockNoteEl.classList.contains('hidden'), true, 'lock note hides after ending');
  assert.equal(t.diffDescEl.classList.contains('hidden'), false, 'difficulty description returns');
  for (const b of t.buttons) {
    assert.equal(b.disabled, false, 'button unlocks ' + b.getAttribute('data-diff'));
    assert.equal(b.getAttribute('aria-disabled'), 'false');
    assert.equal(/Locked until/.test(b.title), false, 'lock title clears');
  }
  assert.equal(t.buttons.find((b) => b.getAttribute('data-diff') === 'hard').classList.contains('on'), true, 'saved hard stays chosen');
  t.ctx.setSavedDifficulty('easy');
  assert.equal(t.save.difficulty, 'easy', 'new difficulty works after ending the run');
  assert.equal(t.calls.writes, 2, 'unlock write + new choice write');

  // Victory: Saga Complete ends the run (highestBoss === BOSS_COUNT), even with boons carried.
  const win = setup({
    save: { cycle: 3, highestBoss: 10, runActive: false, upgrades: ['vigor', 'fury'], difficulty: 'hard' },
    game: { state: 'menu', difficulty: 'hard' }
  });
  assert.equal(win.ctx.hasRunInProgress(), false, 'completed saga is not a run in progress');
  win.ctx.syncDifficultyPicker();
  assert.equal(win.diffPickEl.classList.contains('locked'), false, 'victory unlocks picker');
  win.ctx.setSavedDifficulty('normal');
  assert.equal(win.save.difficulty, 'normal', 'difficulty changes after victory');
  assert.equal(win.calls.writes, 1);

  // Defeat: resetSagaProgress / applyFreshSaga clears the run but keeps difficulty.
  const lose = setup({
    save: { cycle: 2, highestBoss: 5, runActive: true, upgrades: ['fury'], difficulty: 'hard' },
    game: { state: 'menu', difficulty: 'hard' }
  });
  lose.ctx.syncRunControls();
  assertLockedUI(lose, 'before defeat reset');
  lose.ctx.applyFreshSaga();
  lose.ctx.syncDifficultyPicker();
  assert.equal(lose.save.runActive, false, 'defeat clears runActive');
  assert.equal(lose.save.highestBoss, 0, 'defeat clears bosses');
  assert.equal(lose.save.difficulty, 'hard', 'difficulty stays saved after defeat');
  assert.equal(lose.diffPickEl.classList.contains('locked'), false, 'defeat unlocks picker');
  assert.equal(lose.diffLockNoteEl.classList.contains('hidden'), true);
  lose.ctx.setSavedDifficulty('easy');
  assert.equal(lose.save.difficulty, 'easy', 'new difficulty works after defeat');
});

test('the lock does not block a fresh player and saved difficulty survives a reload', () => {
  for (const fresh of [
    { cycle: 1, highestBoss: 0, runActive: false, upgrades: [], boonUpgrades: [] },
    { cycle: 1, highestBoss: 0, runActive: false, upgrades: [] },
    { cycle: 1, highestBoss: 0, runActive: false }
  ]) {
    const t = setup({ save: Object.assign({ difficulty: 'normal' }, fresh), noBoonArrays: fresh.upgrades === undefined });
    assert.equal(t.ctx.hasRunInProgress(), false, 'fresh save has no run in progress ' + JSON.stringify(fresh));
    assert.equal(t.ctx.difficultyLocked(), false, 'fresh save is not locked');
    t.ctx.syncDifficultyPicker();
    t.ctx.syncRunControls();
    assert.equal(t.diffPickEl.classList.contains('locked'), false, 'fresh picker unlocked');
    assert.equal(t.diffLockNoteEl.classList.contains('hidden'), true, 'fresh lock note hidden');
    assert.equal(t.diffDescEl.classList.contains('hidden'), false, 'fresh description shown');
    for (const b of t.buttons) {
      assert.equal(b.disabled, false, 'fresh button enabled ' + b.getAttribute('data-diff'));
      assert.equal(b.getAttribute('aria-disabled'), 'false');
    }
    assert.equal(Core.canChangeClass('menu', false), true, 'fresh class picker still works');
    t.ctx.setSavedDifficulty('hard');
    assert.equal(t.save.difficulty, 'hard', 'fresh player can pick a difficulty');
    assert.equal(t.game.difficulty, 'hard', 'solo game takes the picked difficulty');
    assert.equal(t.calls.writes, 1, 'fresh pick is saved');
    // Reload: a new page starts from the saved difficulty and can still change it.
    const reload = setup({ save: { cycle: 1, highestBoss: 0, runActive: false, upgrades: [], difficulty: t.save.difficulty } });
    reload.ctx.syncDifficultyPicker();
    assert.equal(reload.save.difficulty, 'hard', 'difficulty survives reload');
    assert.equal(reload.buttons.find((b) => b.getAttribute('data-diff') === 'hard').classList.contains('on'), true, 'reloaded picker marks hard');
    assert.equal(reload.buttons.find((b) => b.getAttribute('data-diff') === 'hard').getAttribute('aria-checked'), 'true');
    assert.equal(reload.ctx.difficultyLocked(), false, 'reloaded fresh player is not locked');
    reload.ctx.setSavedDifficulty('easy');
    assert.equal(reload.save.difficulty, 'easy', 'reloaded fresh player can change difficulty again');
  }
});
