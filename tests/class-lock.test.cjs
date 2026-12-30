'use strict';

// Round 15: the main-menu class lock must hold for saved mid-run cycles even
// when a stale save flag is false, for every class, and END CURRENT RUN must
// remain the way out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const CLASS_IDS = ['bjorn', 'astrid', 'halvar', 'sigrun'];
const CLASSES = Object.fromEntries(CLASS_IDS.map((id) => [id, { id, name: id.toUpperCase(), desc: id + ' desc', role: 'ROLE', weapon: 'unarmed' }]));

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

function fakeCard(cls, on) {
  const card = {
    disabled: false, title: '', attrs: { 'data-class': cls, 'aria-disabled': 'false', 'aria-checked': on ? 'true' : 'false' },
    classList: fakeClassList(on ? ['class-card', 'on'] : ['class-card']),
    getAttribute(name) { return this.attrs[name]; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    closest(sel) { return sel === '.class-card' ? card : null; },
    focus() {}
  };
  return card;
}

function setup(saveOverrides) {
  const save = Object.assign({ cycle: 2, highestBoss: 3, runActive: false, class: 'bjorn', upgrades: [] }, saveOverrides);
  const cards = CLASS_IDS.map((id) => fakeCard(id, id === save.class));
  const classPickEl = { classList: fakeClassList() };
  const classPickLabel = { textContent: '' };
  const classCardsEl = {
    innerHTML: '',
    querySelectorAll() { return cards; },
    querySelector(sel) { return sel === '.class-card.on' ? cards.find((c) => c.classList.contains('on')) : null; }
  };
  const endRunBtn = { classList: fakeClassList(['hidden']), focus() {} };
  const currentSagaCardEl = { classList: fakeClassList(['hidden']) };
  const menuNoRunEl = { classList: fakeClassList() };
  const endRunConfirmEl = { classList: fakeClassList(['hidden']) };
  const calls = { writes: 0, resets: 0, status: '' };
  const ctx = {
    console, Math, Core, BOSS_COUNT: 10, CLASSES: CLASS_IDS.map((id) => CLASSES[id]), CLASS_BY_ID: CLASSES,
    game: { state: 'menu' }, save, classPickEl, classPickLabel, classCardsEl,
    lobbyClassCardsEl: {}, joinClassCardsEl: {}, pendingJoinClass: null,
    endRunBtn, currentSagaCardEl, menuNoRunEl, endRunConfirmEl, endRunNoBtn: null,
    canChangeClass: Core.canChangeClass,
    fillClassCards(el, onId) { if (el) el.innerHTML = '<cards:' + onId + '>'; },
    writeSave() { calls.writes++; },
    syncSecondaryClassPickers() {},
    syncNameInputs() {},
    setMenuStatus(text, kind) { calls.status = kind + ':' + text; },
    resetSagaProgress() { calls.resets++; save.cycle = 1; save.highestBoss = 0; save.runActive = false; },
    refreshBestLabels() { ctx.syncRunControls(); }
  };
  ctx.__code = [];
  for (const name of ['hasRunInProgress', 'classLockLabel', 'classCardLockTitle', 'syncClassLock', 'syncRunControls', 'renderClassCards', 'setSavedClass', 'showEndRunConfirm', 'confirmEndRun', 'onClassCardsClick']) {
    ctx.__code.push(functionSource(name));
  }
  vm.createContext(ctx);
  vm.runInContext(ctx.__code.join('\n'), ctx);
  return { ctx, save, cards, classPickEl, classPickLabel, endRunBtn, currentSagaCardEl, menuNoRunEl, calls };
}

test('saved mid-run cycle 2 locks all four classes even with a stale false runActive flag', () => {
  for (const cls of CLASS_IDS) {
    for (const state of [
      { cycle: 2, highestBoss: 0, runActive: false },
      { cycle: 2, highestBoss: 3, runActive: false },
      { cycle: 2, highestBoss: 9, runActive: true },
      { cycle: 1, highestBoss: 1, runActive: false }
    ]) {
      const t = setup(Object.assign({ class: cls }, state));
      assert.equal(t.ctx.hasRunInProgress(), true, cls + ' locked for ' + JSON.stringify(state));
      t.ctx.renderClassCards();
      t.ctx.syncRunControls();
      assert.equal(t.classPickEl.classList.contains('locked'), true, cls + ' picker locked');
      assert.equal(t.classPickLabel.textContent, 'VIKING LOCKED FOR THIS RUN · END THE RUN TO CHANGE');
      assert.equal(t.cards.length, 4);
      for (const card of t.cards) {
        assert.equal(card.disabled, true, cls + ' disables ' + card.getAttribute('data-class'));
        assert.equal(card.getAttribute('aria-disabled'), 'true');
        assert.match(card.title, /Locked for this run/);
      }
      assert.equal(t.cards.find((c) => c.getAttribute('data-class') === cls).classList.contains('on'), true, cls + ' stays chosen');
      assert.equal(t.endRunBtn.classList.contains('hidden'), false, 'END RUN is visible');
      assert.equal(t.currentSagaCardEl.classList.contains('hidden'), false, 'CURRENT SAGA card is visible');
      assert.equal(t.menuNoRunEl.classList.contains('hidden'), true, 'idle cycle line is hidden during a run');
      for (const other of CLASS_IDS.filter((id) => id !== cls)) {
        t.ctx.setSavedClass(other);
        const otherCard = t.cards.find((c) => c.getAttribute('data-class') === other);
        t.ctx.onClassCardsClick({ target: otherCard });
        assert.equal(t.save.class, cls, cls + ' cannot change to ' + other);
      }
      assert.equal(t.calls.writes, 0, 'locked clicks never write the save');
    }
  }
});

test('END CURRENT RUN unlocks the picker; completed cycles and fresh saves stay unlocked', () => {
  const t = setup({ cycle: 2, highestBoss: 3, runActive: false, class: 'sigrun' });
  t.ctx.renderClassCards();
  t.ctx.syncRunControls();
  assert.equal(t.ctx.hasRunInProgress(), true);
  t.ctx.confirmEndRun();
  assert.equal(t.calls.resets, 1, 'END CURRENT RUN clears the saved run');
  assert.equal(t.endRunBtn.classList.contains('hidden'), true, 'END RUN hides after ending');
  assert.equal(t.currentSagaCardEl.classList.contains('hidden'), true, 'CURRENT SAGA card hides after ending');
  assert.equal(t.menuNoRunEl.classList.contains('hidden'), false, 'idle cycle line returns after ending');
  assert.equal(t.classPickEl.classList.contains('locked'), false, 'picker unlocks');
  assert.equal(t.classPickLabel.textContent, '1 · CHOOSE YOUR CLASS');
  for (const card of t.cards) {
    assert.equal(card.disabled, false, card.getAttribute('data-class') + ' unlocked');
    assert.equal(card.getAttribute('aria-disabled'), 'false');
  }
  t.ctx.setSavedClass('astrid');
  assert.equal(t.save.class, 'astrid', 'class change works after ending the run');
  assert.equal(t.calls.writes, 1);

  for (const state of [
    { cycle: 1, highestBoss: 10, runActive: false },
    { cycle: 2, highestBoss: 10, runActive: false },
    { cycle: 1, highestBoss: 0, runActive: false }
  ]) {
    const u = setup(Object.assign({ class: 'bjorn' }, state));
    assert.equal(u.ctx.hasRunInProgress(), false, 'unlocked for ' + JSON.stringify(state));
    u.ctx.syncRunControls();
    for (const card of u.cards) assert.equal(card.disabled, false);
    assert.equal(u.endRunBtn.classList.contains('hidden'), true);
    assert.equal(u.currentSagaCardEl.classList.contains('hidden'), true);
    assert.equal(u.menuNoRunEl.classList.contains('hidden'), false);
    u.ctx.setSavedClass('halvar');
    assert.equal(u.save.class, 'halvar');
  }
});
