'use strict';

// Boon and boss-upgrade picks open with no row selected. A row is selected
// only by hover, focus/tab, arrow keys, number keys or a tap; Enter/Space take
// the selected row and 1/2/3 still take their row straight away.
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
    else if (c === '}') { depth--; if (depth === 0) return game.slice(start, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

function boonVm() {
  const ctx = { console, Math, Core, window: {}, escapeHtml: Core.escapeHtml };
  vm.createContext(ctx);
  const start = game.indexOf('const WEAPONS = {');
  const end = game.indexOf('const sameIdList');
  assert.ok(start > 0 && end > start, 'boon block found');
  vm.runInContext(game.slice(start, end), ctx);
  ctx.api = vm.runInContext('({ WEAPONS, UPGRADES, UPGRADE_BY_ID, UPGRADE_IDS, BOON_UPGRADES })', ctx);
  return ctx;
}

function fakeRow(i, disabled) {
  const set = new Set();
  return {
    disabled: !!disabled, focusCount: 0,
    classList: {
      toggle(name, on) { if (on) set.add(name); else set.delete(name); },
      contains(name) { return set.has(name); }
    },
    getAttribute(name) { return name === 'data-i' ? String(i) : null; },
    focus() { this.focusCount++; },
    isSelected() { return set.has('selected'); }
  };
}

function fakeOptions(rows) {
  const set = new Set();
  return {
    innerHTML: '',
    rows: rows || [],
    classList: {
      add(name) { set.add(name); },
      remove(name) { set.delete(name); },
      contains(name) { return set.has(name); }
    },
    querySelectorAll(sel) { return sel === '.upgrade-card' ? this.rows : []; }
  };
}

function selectionCtx() {
  const ctx = boonVm();
  const names = [
    'upgradeCardClass', 'upgradeCardOpenHtml', 'synergyNamesForBoon', 'synergiesFinishingFor',
    'upgradeCardSynergyClass', 'upgradeFormOptionHtml',
    'upgradeOptionHtml', 'boonUpgradeEffectText', 'bossUpgradeExtra', 'bossUpgradeKindHtml', 'upgradeExtraNowHtml',
    'upgradeRowList', 'upgradeRowCanSelect', 'renderUpgradeOptions', 'markUpgradeRowSelected',
    'onUpgradeOptionsHover', 'onUpgradeOptionsMouseOver', 'onUpgradeOptionsPointerMove',
    'upgradeEnabledRows', 'upgradeRowChoiceIndex', 'upgradeSelectedRowPos',
    'wrapRowIndex', 'selectUpgradeRowByIndex', 'moveUpgradeSelection', 'takeSelectedUpgradeRow',
    'upgradeArrowStep', 'isUpgradeTakeKey', 'handleUpgradeChoiceKey', 'handleButtonPauseKey',
    'onUpgradeOptionsClick', 'upgradePickInfo', 'upgradePickChipHtml', 'renderUpgradePicks'
  ];
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  ctx.upgradeSelIndex = -1;
  ctx.UPGRADE_CHOICE_KEYS = { Digit1: 0, Numpad1: 0, Digit2: 1, Numpad2: 1, Digit3: 2, Numpad3: 2 };
  ctx.game = { state: 'upgrade' };
  ctx.upgradeInputLocked = () => false;
  ctx.upgradeOptions = fakeOptions();
  ctx.upgradePicks = { innerHTML: '' };
  ctx.players = [];
  ctx.picked = [];
  ctx.pickUpgrade = (i) => ctx.picked.push(i);
  return ctx;
}

function keyEvent(code, extra) {
  return Object.assign({
    code, repeat: false, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; }
  }, extra || {});
}

test('fresh boon and boss upgrade picks render every row idle with no selected row', () => {
  const ctx = selectionCtx();
  const sword = ctx.api.WEAPONS.sword;
  const rows = [fakeRow(0), fakeRow(1), fakeRow(2)];
  ctx.upgradeOptions.rows = rows;
  const lp = { upgrades: [], upgradePick: null };
  ctx.renderUpgradeOptions(lp, sword, ['whetstone', 'fury', 'boots']);
  const boonHtml = ctx.upgradeOptions.innerHTML;
  assert.equal((boonHtml.match(/class="upgrade-card/g) || []).length, 3, 'three boon rows');
  assert.match(boonHtml, /CHOOSE 1/);
  assert.match(boonHtml, /CHOOSE 2/);
  assert.match(boonHtml, /CHOOSE 3/);
  assert.equal(/selected|chosen/.test(boonHtml), false, 'fresh boon rows carry no selected or chosen class');
  assert.equal(ctx.upgradeSelIndex, -1, 'fresh boon pick has no selected row index');
  assert.equal(rows.some(r => r.isSelected()), false, 'fresh boon pick adds no selected class to any row');
  assert.equal(rows[0].isSelected(), false, 'first boon row is not selected on open');
  assert.equal(ctx.upgradeOptions.classList.contains('hover-armed'), false, 'fresh render leaves pointer hover unarmed');

  const bossRows = [fakeRow(0), fakeRow(1), fakeRow(2)];
  ctx.upgradeOptions.rows = bossRows;
  const bossLp = { upgrades: ['whetstone', 'fury', 'ruin'], upgradePick: null };
  ctx.renderUpgradeOptions(bossLp, sword, ['up:whetstone', 'up:fury', 'up:ruin']);
  const bossHtml = ctx.upgradeOptions.innerHTML;
  assert.equal((bossHtml.match(/class="upgrade-card boon-upgrade/g) || []).length, 3, 'three boss upgrade rows');
  assert.match(bossHtml, /class="upgrade-cta">UPGRADE</);
  assert.equal(/selected|chosen/.test(bossHtml), false, 'fresh boss upgrade rows carry no selected or chosen class');
  assert.equal(ctx.upgradeSelIndex, -1, 'fresh boss upgrade pick has no selected row index');
  assert.equal(bossRows.some(r => r.isSelected()), false, 'fresh boss upgrade pick adds no selected class');

  // A real pick still shows its chosen row (existing chosen state).
  const pickedLp = { upgrades: ['whetstone', 'fury', 'ruin'], upgradePick: 'up:fury' };
  ctx.upgradeOptions.rows = [fakeRow(0), fakeRow(1), fakeRow(2)];
  ctx.renderUpgradeOptions(pickedLp, sword, ['up:whetstone', 'up:fury', 'up:ruin']);
  assert.equal((ctx.upgradeOptions.innerHTML.match(/chosen/g) || []).length, 1, 'only the real pick is chosen');
  assert.equal(/selected/.test(ctx.upgradeOptions.innerHTML), false, 'chosen row is not marked selected');
  assert.equal(ctx.upgradeSelIndex, -1);

  assert.equal(/classList\.add\(['"]selected/.test(functionSource('renderUpgradeOptions')), false,
    'renderUpgradeOptions never auto-selects a row');
  assert.match(functionSource('renderUpgradeOptions'), /upgradeSelIndex = -1;/);
});

test('hover, focus, arrows and number keys select rows; Enter/Space take the selected row', () => {
  const ctx = selectionCtx();
  const sword = ctx.api.WEAPONS.sword;
  const rows = [fakeRow(0), fakeRow(1), fakeRow(2)];
  ctx.upgradeOptions.rows = rows;
  const lp = { upgrades: [], upgradePick: null };
  const fresh = () => {
    ctx.markUpgradeRowSelected(null);
    ctx.renderUpgradeOptions(lp, sword, ['whetstone', 'fury', 'boots']);
    ctx.picked.length = 0;
  };
  const hover = (row) => {
    const e = { target: { closest(sel) { return sel === '.upgrade-card' ? row : null; } } };
    ctx.onUpgradeOptionsHover(e);
  };

  fresh();
  assert.equal(rows.some(r => r.isSelected()), false, 'fresh pick has no selected row');

  // Enter and Space do nothing while no row is selected.
  let ev = keyEvent('Enter');
  ctx.handleUpgradeChoiceKey(ev);
  assert.deepEqual(ctx.picked, []);
  assert.equal(ev.defaultPrevented, false);
  ev = keyEvent('Space');
  ctx.handleUpgradeChoiceKey(ev);
  assert.deepEqual(ctx.picked, []);
  assert.equal(ev.defaultPrevented, false);

  // Hover selects the hovered row; moving off the rows clears selection.
  hover(rows[1]);
  assert.deepEqual(rows.map(r => r.isSelected()), [false, true, false], 'hover selects one row');
  assert.equal(ctx.upgradeSelIndex, 1);
  hover(null);
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, false], 'leaving rows clears selection');
  assert.equal(ctx.upgradeSelIndex, -1);

  // Tab/focus onto a row selects it through the same focusin handler.
  hover(rows[2]);
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, true], 'focus selects row 3');

  // Arrow navigation starts at the first row and moves/wraps through enabled rows.
  fresh();
  ev = keyEvent('ArrowDown');
  ctx.handleUpgradeChoiceKey(ev);
  assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(rows.map(r => r.isSelected()), [true, false, false], 'ArrowDown selects row 1 from none');
  assert.equal(rows[0].focusCount, 1, 'arrow selection focuses the row');
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  assert.deepEqual(rows.map(r => r.isSelected()), [false, true, false], 'ArrowDown moves to row 2');
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, true], 'ArrowDown moves to row 3');
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  assert.deepEqual(rows.map(r => r.isSelected()), [true, false, false], 'ArrowDown wraps to row 1');
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowUp'));
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, true], 'ArrowUp wraps to row 3');
  fresh();
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowUp'));
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, true], 'ArrowUp from none selects the last row');
  fresh();
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowRight'));
  assert.deepEqual(rows.map(r => r.isSelected()), [true, false, false], 'ArrowRight selects row 1 from none');
  rows[1].disabled = true;
  fresh();
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, true], 'arrows skip disabled rows');
  assert.equal(ctx.picked.length, 0, 'arrows never pick a row');

  // Enter and Space take the selected row.
  rows[1].disabled = false;
  fresh();
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  ev = keyEvent('Enter');
  ctx.handleUpgradeChoiceKey(ev);
  assert.deepEqual(ctx.picked, [1], 'Enter takes the selected row');
  assert.equal(ev.defaultPrevented, true);
  fresh();
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  ctx.handleUpgradeChoiceKey(keyEvent('ArrowDown'));
  ev = keyEvent('Space');
  ctx.handleUpgradeChoiceKey(ev);
  assert.deepEqual(ctx.picked, [2], 'Space takes the selected row');
  assert.equal(ev.defaultPrevented, true);

  // A focused row (tab) also takes Enter/Space through handleButtonPauseKey
  // without relying on the browser's native button click.
  fresh();
  ctx.selectUpgradeRowByIndex(2);
  ev = keyEvent('Enter');
  assert.equal(ctx.handleButtonPauseKey(ev), true);
  assert.deepEqual(ctx.picked, [2], 'focused row Enter takes that row once');
  assert.equal(ev.defaultPrevented, true);

  // 1, 2 and 3 select their row and still take it straight away.
  fresh();
  ev = keyEvent('Digit1');
  ctx.handleUpgradeChoiceKey(ev);
  assert.deepEqual(ctx.picked, [0]);
  assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(rows.map(r => r.isSelected()), [true, false, false], 'Digit1 selects row 1 before taking it');
  ctx.handleUpgradeChoiceKey(keyEvent('Digit3'));
  assert.deepEqual(ctx.picked, [0, 2]);
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, true], 'Digit3 selects row 3 before taking it');
  ctx.handleUpgradeChoiceKey(keyEvent('Numpad2'));
  assert.deepEqual(ctx.picked, [0, 2, 1]);
  assert.deepEqual(rows.map(r => r.isSelected()), [false, true, false], 'Numpad2 selects row 2 before taking it');

  // Key repeats are ignored.
  fresh();
  ctx.handleUpgradeChoiceKey(keyEvent('Digit1', { repeat: true }));
  assert.deepEqual(ctx.picked, []);
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, false]);

  // Pointer hover is ignored on open under a stationary cursor and on touch
  // until the pointer actually moves with a mouse/pen (or a row gets tapped).
  fresh();
  const hoverRow = (i) => ({ target: { closest(sel) { return sel === '.upgrade-card' ? rows[i] : null; } } });
  ctx.onUpgradeOptionsMouseOver(hoverRow(1));
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, false], 'mouseover before pointer move selects nothing');
  ctx.onUpgradeOptionsPointerMove(Object.assign({ pointerType: 'touch' }, hoverRow(1)));
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, false], 'touch pointer move does not hover-select rows');
  assert.equal(ctx.upgradeOptions.classList.contains('hover-armed'), false);
  ctx.onUpgradeOptionsPointerMove(Object.assign({ pointerType: 'mouse' }, hoverRow(1)));
  assert.deepEqual(rows.map(r => r.isSelected()), [false, true, false], 'mouse pointer move arms hover and selects its row');
  assert.equal(ctx.upgradeOptions.classList.contains('hover-armed'), true);
  ctx.onUpgradeOptionsMouseOver(hoverRow(2));
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, true], 'armed mouseover selects its row');
  fresh();
  assert.equal(ctx.upgradeOptions.classList.contains('hover-armed'), false, 're-rendering disarms stale hover');
  assert.deepEqual(rows.map(r => r.isSelected()), [false, false, false]);
});

test('tapping a row selects it before the existing click pick runs', () => {
  const ctx = selectionCtx();
  const sword = ctx.api.WEAPONS.sword;
  const rows = [fakeRow(0), fakeRow(1), fakeRow(2)];
  ctx.upgradeOptions.rows = rows;
  ctx.renderUpgradeOptions({ upgrades: [], upgradePick: null }, sword, ['whetstone', 'fury', 'boots']);
  const btn = rows[1];
  const e = { target: { closest(sel) { return sel === '.upgrade-card' ? btn : null; } } };
  ctx.onUpgradeOptionsClick(e);
  assert.deepEqual(ctx.picked, [1], 'tap/click keeps taking the tapped row');
  assert.equal(btn.isSelected(), true, 'tapped row becomes selected');
  assert.equal(ctx.upgradeSelIndex, 1);
});

test('multiplayer co-op pick chips open idle and only mark done after a pick', () => {
  const ctx = selectionCtx();
  ctx.players = [
    { name: 'A', upgradePick: null, color: '#e0a84a' },
    { name: 'B', upgradePick: null, color: '#7fd6ff' },
    { name: 'C', upgradePick: null, color: '#b7e36b' }
  ];
  ctx.renderUpgradePicks();
  const idle = ctx.upgradePicks.innerHTML;
  assert.equal((idle.match(/class="upgrade-pick/g) || []).length, 3, 'three co-op pick chips');
  assert.equal((idle.match(/choosing\.\.\./g) || []).length, 3, 'every chip starts as choosing');
  assert.equal(/done|selected/.test(idle), false, 'fresh co-op chips have no done or selected look');

  ctx.players[0].upgradePick = 'fury';
  ctx.renderUpgradePicks();
  const after = ctx.upgradePicks.innerHTML;
  assert.equal((after.match(/class="upgrade-pick done"/g) || []).length, 1, 'only the real pick becomes done');
  assert.equal((after.match(/choosing\.\.\./g) || []).length, 2, 'other chips stay idle');
  assert.equal(/selected/.test(after), false, 'co-op chips never use the selected row class');

  assert.equal(/selected/.test(functionSource('renderUpgradePicks')), false);
  assert.equal(/selected/.test(functionSource('upgradePickChipHtml')), false);
});
