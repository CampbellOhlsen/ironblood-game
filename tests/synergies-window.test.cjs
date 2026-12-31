'use strict';

// ROUND 23 — Synergies button and read-only Synergies window over the boon pick.
// Local UI only: saves, picks, boons, costs and scores are never changed.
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

function functionSource(name, src) {
  const text = src || game;
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(text);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = text.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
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
    else if (c === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

let boonCtx = null;
function boons() {
  if (boonCtx) return boonCtx;
  const ctx = { console, Math, Core, window: {}, escapeHtml: Core.escapeHtml };
  vm.createContext(ctx);
  const start = game.indexOf('const WEAPONS = {');
  const end = game.indexOf('const sameIdList');
  assert.ok(start > 0 && end > start, 'boon block found');
  vm.runInContext(game.slice(start, end), ctx);
  ctx.api = vm.runInContext('({ WEAPONS, UPGRADES, UPGRADE_BY_ID, UPGRADE_IDS, BOON_UPGRADES })', ctx);
  boonCtx = ctx;
  return ctx;
}

function makeClassList(initial) {
  const set = new Set(initial || []);
  return {
    add(...names) { for (const n of names) set.add(n); },
    remove(...names) { for (const n of names) set.delete(n); },
    toggle(name, on) {
      if (on === undefined) { if (set.has(name)) set.delete(name); else set.add(name); }
      else if (on) set.add(name);
      else set.delete(name);
    },
    contains(name) { return set.has(name); }
  };
}

function fakeEl(id, initialClasses) {
  return {
    id, textContent: '', innerHTML: '', attrs: {}, focusCount: 0,
    classList: makeClassList(initialClasses),
    focus() { this.focusCount++; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  };
}

function makeDoc() {
  const ids = ['synergiesOverlay', 'synergiesAllChip', 'synergiesActiveChip', 'synTabBoonCount', 'synTabElemCount',
    'synBoonHeadingCount', 'synElemHeadingCount', 'synBoonList', 'synElemList', 'synCarryChips',
    'synergiesCloseBtn', 'synergiesBtn', 'synergiesScrim'];
  const els = {};
  for (const id of ids) {
    const classes = id === 'synergiesOverlay' ? ['hidden'] : [];
    els[id] = fakeEl(id, classes);
  }
  const panels = ['boon', 'elem'].map(tab => {
    const el = fakeEl('panel-' + tab, tab === 'boon' ? ['syn-mobile-on'] : []);
    el.attrs['data-syn-panel'] = tab;
    return el;
  });
  const tabs = ['boon', 'elem'].map(tab => {
    const el = fakeEl('tab-' + tab, tab === 'boon' ? ['on'] : []);
    el.attrs['data-syn-tab'] = tab;
    el.attrs['aria-selected'] = tab === 'boon' ? 'true' : 'false';
    return el;
  });
  return {
    els, panels, tabs,
    getElementById(id) { return els[id] || null; },
    querySelectorAll(sel) {
      if (sel === '[data-syn-panel]') return panels;
      if (sel === '[data-syn-tab]') return tabs;
      return [];
    }
  };
}

const SYNERGY_BLOCK_START = 'const SYNERGY_STAR_SVG';
const SYNERGY_BLOCK_END = 'function trialNumeral';

function makeSynCtx(lp) {
  const b = boons();
  const doc = makeDoc();
  const ctx = {
    console, Math, Core, document: doc, game: { state: 'upgrade' },
    escapeHtml: Core.escapeHtml, boonName: b.boonName,
    UPGRADE_BY_ID: b.api.UPGRADE_BY_ID, WEAPONS: b.api.WEAPONS,
    activeKeyTag(e) { return (e && e.__tag) || 'body'; },
    isEnterKey(e) { return e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Enter'; },
    getLocalPlayer() { return ctx.__lp; },
    upgradeWeaponFor(p) { return (p && p.weapon) || ctx.WEAPONS.unarmed; },
    activeSynergyListFor(p) { return Core.activeSynergies((p && p.upgrades) || []); }
  };
  ctx.__lp = lp;
  vm.createContext(ctx);
  const start = game.indexOf(SYNERGY_BLOCK_START);
  const end = game.indexOf(SYNERGY_BLOCK_END, start);
  assert.ok(start > 0 && end > start, 'synergies block found');
  vm.runInContext(game.slice(start, end), ctx);
  vm.runInContext(functionSource('handleSynergiesOverlayKey'), ctx);
  Object.defineProperty(ctx, 'synergiesOpen', {
    get() { return vm.runInContext('synergiesOpen', ctx); },
    set(value) { vm.runInContext('synergiesOpen = ' + JSON.stringify(!!value), ctx); }
  });
  Object.defineProperty(ctx, 'synergiesTab', {
    get() { return vm.runInContext('synergiesTab', ctx); },
    set(value) { vm.runInContext('synergiesTab = ' + JSON.stringify(String(value)), ctx); }
  });
  ctx.__doc = doc;
  return ctx;
}

function parseRows(htmlText, kind) {
  return htmlText.split('<div class="syn-row ' + kind).slice(1).map(part => '<div class="syn-row ' + kind + part);
}

const BJORN_LP = () => ({
  classId: 'bjorn', weapon: boons().api.WEAPONS.unarmed,
  upgrades: ['thirst', 'thirst', 'fury', 'fury', 'cinderEdge', 'rimeTouch'],
  upgradeChoices: ['whetstone', 'boots', 'cinderEdge'], upgradePick: null
});

test('Synergies window markup carries the board title, chips, columns, tabs, legend and close button', () => {
  assert.match(html, /id="synergiesOverlay"[^>]*class="syn-overlay hidden"|class="syn-overlay hidden"[^>]*id="synergiesOverlay"/);
  assert.match(html, /id="synergiesScrim"/);
  for (const text of ['WHAT YOU CARRY INTO THE FRAY', '>SYNERGIES<', 'CLOSE <span class="syn-close-key">ESC</span>', 'YOU CARRY',
    'GOLD = ACTIVE · BRIGHT ELEMENT = HELD · DIM = MISSING', 'ESC OR CLOSE = BACK TO THE PICK']) {
    assert.ok(html.includes(text), 'markup includes ' + text);
  }
  assert.match(html, /id="synTabBoon"[^>]*role="tab"[^>]*data-syn-tab="boon">BOON SYNERGIES <span id="synTabBoonCount">0\/12<\/span>/);
  assert.match(html, /id="synTabElem"[^>]*role="tab"[^>]*data-syn-tab="elem">ELEMENT COMBOS <span id="synTabElemCount">0\/10<\/span>/);
  assert.match(html, /id="synergiesAllChip">ALL 22<\/span>/);
  assert.match(html, /id="synergiesActiveChip">ACTIVE 0<\/span>/);
  assert.ok(!/S = SYNERGIES/i.test(html), 'the footer never advertises an S key');
  assert.ok(!/S = SYNERGIES/i.test(game), 'no S key label is bound in game.js');

  const cssBlock = css.slice(css.indexOf('ROUND 23 — SYNERGIES BUTTON'));
  assert.ok(cssBlock.length > 4000, 'Synergies CSS block exists');
  assert.match(cssBlock, /#upgrade \.up-chip-synergies \{[\s\S]*?background: #0a0606;[\s\S]*?border: 3px solid #d9c49b;[\s\S]*?color: #d9c49b;[\s\S]*?cursor: pointer;/);
  assert.match(cssBlock, /#upgrade \.up-chip-synergies \{[\s\S]*?box-shadow: 3px 3px 0 #000;/);
  assert.match(cssBlock, /#upgrade \.syn-scrim \{[^}]*background: rgba\(6, 4, 4, \.88\);/);
  assert.match(cssBlock, /#upgrade \.syn-panel \{[\s\S]*?background: #0e0808;[\s\S]*?border: 2px solid #46372d;[\s\S]*?border-top: 4px solid #c4402f;/);
  assert.match(cssBlock, /#upgrade \.syn-boon-row\.active \{[^}]*border: 2px solid #d9c49b;[^}]*background: #1c1212;/);
  assert.match(cssBlock, /#upgrade \.syn-req-part\.met \{ color: #d9c49b; \}/);
  assert.match(cssBlock, /#upgrade \.syn-req-part\.held \{ color: #efe2c6; \}/);
  assert.match(cssBlock, /#upgrade \.syn-req-part\.missing \{ color: #8c8377; \}/);
  assert.match(cssBlock, /#upgrade \.syn-el\.held \{ color: var\(--el, #b09e84\); opacity: 1; \}/);
  assert.match(cssBlock, /#upgrade \.syn-el\.miss \{ color: var\(--el, #b09e84\); opacity: \.32; \}/);
  assert.match(cssBlock, /#upgrade \.syn-elem-row\.active \{[^}]*border: 2px solid #d9c49b;[^}]*background: #1c1212;/);
  // Phone block: tabs, one panel at a time, scrolling rows with a gold scrollbar, footer hidden.
  const phone = cssBlock.slice(cssBlock.indexOf('@media (max-width: 980px), (max-height: 470px)'));
  assert.match(phone, /#upgrade \.syn-tabs \{ display: flex;/);
  assert.match(phone, /#upgrade \.syn-col \{ display: none;/);
  assert.match(phone, /#upgrade \.syn-col\.syn-mobile-on \{ display: flex; \}/);
  assert.match(phone, /#upgrade \.syn-list \{[\s\S]*?overflow-y: auto;[\s\S]*?scrollbar-color: #d9c49b #130c0c;/);
  assert.match(phone, /#upgrade \.syn-list::-webkit-scrollbar-thumb \{ background: #d9c49b;/);
  assert.match(phone, /#upgrade \.syn-foot \{ display: none; \}/);
  assert.match(phone, /#upgrade \.syn-close-key \{ display: none; \}/);
  assert.match(phone, /#upgrade \.syn-close-x \{ display: inline;/);
});

test('the header SYNERGIES chip sits after the class and weapon chips and shows the active count', () => {
  const b = boons();
  const ctx = {
    upgradePool: { innerHTML: '' }, upgradeLegendEl: { innerHTML: '' },
    upgradeKicker: { textContent: '' }, upgradeSub: { textContent: '' },
    escapeHtml: Core.escapeHtml, SYNERGY_SPARK_FOUR_SVG: '<svg class="spark4"></svg>',
    upgradeSynergyReadyNames: () => [],
    activeSynergyListFor: (lp) => Core.activeSynergies((lp && lp.upgrades) || []),
    familyLegendHtml: () => '',
    upgradeHeaderKicker: () => 'KICKER', upgradeHeaderSub: () => 'SUB', renderUpgradeSynergies: () => {}
  };
  vm.createContext(ctx);
  vm.runInContext(functionSource('renderUpgradeHeader'), ctx);
  const lp = BJORN_LP();
  ctx.renderUpgradeHeader(lp, b.api.WEAPONS.unarmed, { name: 'BJORN' });
  const onHtml = ctx.upgradePool.innerHTML;
  assert.match(onHtml, /^<span class="up-chip up-chip-class">BJORN<\/span><span class="up-chip up-chip-weapon">UNARMED<\/span>/);
  assert.match(onHtml, /<button class="up-chip up-chip-synergies" id="synergiesBtn" type="button" aria-haspopup="dialog" aria-controls="synergiesOverlay" aria-label="Open synergies, 2 active"><span class="up-chip-syn-spark" aria-hidden="true"><svg class="spark4"><\/svg><\/span><span>SYNERGIES 2<\/span><\/button>$/);
  lp.upgrades = ['whetstone'];
  ctx.renderUpgradeHeader(lp, b.api.WEAPONS.unarmed, { name: 'BJORN' });
  assert.match(ctx.upgradePool.innerHTML, /<span>SYNERGIES 0<\/span><\/button>$/);
  assert.ok(ctx.upgradePool.innerHTML.indexOf('up-chip-weapon') < ctx.upgradePool.innerHTML.indexOf('up-chip-synergies'), 'SYNERGIES chip is the last chip');
});

test('active counts match Core.activeSynergies for active, zero and mixed runs', () => {
  const runs = [
    BJORN_LP().upgrades,
    ['whetstone'],
    ['whetstone', 'whetstone', 'fury', 'fury', 'ruin', 'ruin', 'boots', 'boots', 'wind', 'wind', 'cinderEdge', 'rimeTouch', 'stormCall']
  ];
  for (const upgrades of runs) {
    const lp = { classId: 'bjorn', upgrades };
    const ctx = makeSynCtx(lp);
    const data = ctx.synergiesViewData(lp);
    const coreActive = Core.activeSynergies(upgrades);
    assert.equal(data.activeCount, coreActive.length);
    assert.deepEqual(Array.from(data.activeIds), coreActive.map(s => s.id));
    assert.equal(data.boonTotal, 12);
    assert.equal(data.elemTotal, 10);
    assert.equal(data.total, 22);
    assert.equal(data.boonActive, coreActive.filter(s => !s.elementCombo).length);
    assert.equal(data.elemActive, coreActive.filter(s => s.elementCombo).length);
    ctx.openSynergiesWindow();
    const doc = ctx.__doc;
    assert.equal(doc.els.synergiesAllChip.textContent, 'ALL 22');
    assert.equal(doc.els.synergiesActiveChip.textContent, 'ACTIVE ' + coreActive.length);
    assert.equal(doc.els.synBoonHeadingCount.textContent, data.boonActive + ' / 12');
    assert.equal(doc.els.synElemHeadingCount.textContent, data.elemActive + ' / 10');
    assert.equal(doc.els.synTabBoonCount.textContent, data.boonActive + '/12');
    assert.equal(doc.els.synTabElemCount.textContent, data.elemActive + '/10');
    assert.equal(parseRows(doc.els.synBoonList.innerHTML, 'syn-boon-row').length, 12);
    assert.equal(parseRows(doc.els.synElemList.innerHTML, 'syn-elem-row').length, 10);
  }
});

test('boon rows follow Core order, show held/need stacks with met/held/missing colours and Bjorn names', () => {
  const b = boons();
  const weapon = b.api.WEAPONS.unarmed;
  const lp = BJORN_LP();
  const ctx = makeSynCtx(lp);
  ctx.openSynergiesWindow();
  const doc = ctx.__doc;
  const rows = parseRows(doc.els.synBoonList.innerHTML, 'syn-boon-row');
  assert.deepEqual(rows.map(r => /data-synergy="([^"]+)"/.exec(r)[1]), Core.BOON_SYNERGIES.map(s => s.id));
  const counts = {};
  for (const id of lp.upgrades) counts[id] = (counts[id] || 0) + 1;
  for (const def of Core.BOON_SYNERGIES) {
    const row = rows.find(r => r.includes('data-synergy="' + def.id + '"'));
    const active = Core.activeSynergies(lp.upgrades).some(s => s.id === def.id);
    assert.equal(row.includes('syn-boon-row active'), active, def.id + ' active class');
    assert.equal(row.includes('data-active="1"'), active);
    assert.equal(row.includes('<span class="syn-tag">ACTIVE</span>'), active);
    assert.ok(row.includes(active ? 'M12 1l2.3 8.7L23 12' : 'M12 3l9 9-9 9-9-9 9-9z'), def.id + ' star or diamond mark');
    for (const [boonId, need] of def.req) {
      const have = counts[boonId] || 0;
      const state = have >= need ? 'met' : (have > 0 ? 'held' : 'missing');
      const pattern = new RegExp('<span class="syn-req-part ' + state + '" data-boon="' + boonId + '" data-have="' + have + '" data-need="' + need + '">');
      assert.match(row, pattern, def.id + ' ' + boonId + ' ' + have + '/' + need + ' is ' + state);
      const nm = Core.escapeHtml(b.boonName(b.api.UPGRADE_BY_ID[boonId], weapon));
      assert.ok(row.includes(nm + ' ' + have + '/' + need + '</span>'), def.id + ' reads ' + nm + ' ' + have + '/' + need);
    }
  }
  const byId = id => rows.find(r => r.includes('data-synergy="' + id + '"'));
  assert.ok(byId('redFrenzy').includes('BLOODTHIRST 2/2') && byId('redFrenzy').includes('BERSERKER FURY 2/2'));
  assert.ok(byId('grindstoneFury').includes('<span class="syn-req-part missing" data-boon="whetstone" data-have="0" data-need="2">WAR PAINT 0/2</span>'));
  assert.ok(byId('grindstoneFury').includes('<span class="syn-req-part met" data-boon="fury" data-have="2" data-need="2">BERSERKER FURY 2/2</span>'));
  // Bjorn's class names come from boonName, not the generic sword labels.
  for (const [id, text] of [['whirlwind', 'UNARMED SWEEP 0/6'], ['shieldWall', 'GUARD STANCE 0/4'],
    ['giantFeller', 'STAGGERING BLOW 0/4'], ['riposteMaster', 'COUNTER STRIKE 0/4'], ['skewer', 'PIERCING BLOW 0/3']]) {
    assert.ok(byId(id).includes(text), id + ' reads ' + text);
  }
  // Zero state: WAR PAINT 1/2 is a held (bone) part; missing parts stay iron.
  const zero = makeSynCtx({ classId: 'bjorn', weapon, upgrades: ['whetstone'] });
  zero.openSynergiesWindow();
  const zeroRow = parseRows(zero.__doc.els.synBoonList.innerHTML, 'syn-boon-row').find(r => r.includes('data-synergy="grindstoneFury"'));
  assert.ok(zeroRow.includes('<span class="syn-req-part held" data-boon="whetstone" data-have="1" data-need="2">WAR PAINT 1/2</span>'));
  assert.ok(zeroRow.includes('<span class="syn-req-part missing" data-boon="fury" data-have="0" data-need="2">BERSERKER FURY 0/2</span>'));
  assert.equal(zero.__doc.els.synergiesActiveChip.textContent, 'ACTIVE 0');
  assert.equal(zero.__doc.els.synElemList.innerHTML.includes('syn-tag'), false);
});

test('element rows follow Core order, show bright held pairs with ticks, dim missing pairs and YOU CARRY chips', () => {
  const lp = BJORN_LP();
  const ctx = makeSynCtx(lp);
  ctx.openSynergiesWindow();
  const doc = ctx.__doc;
  const held = Core.elementPresence(lp.upgrades);
  assert.deepEqual(Array.from(held), ['ember', 'frost']);
  const rows = parseRows(doc.els.synElemList.innerHTML, 'syn-elem-row');
  assert.deepEqual(rows.map(r => /data-synergy="([^"]+)"/.exec(r)[1]), Core.ELEMENT_COMBOS.map(s => s.id));
  const activeIds = Core.activeSynergies(lp.upgrades).map(s => s.id);
  for (const def of Core.ELEMENT_COMBOS) {
    const row = rows.find(r => r.includes('data-synergy="' + def.id + '"'));
    const active = activeIds.includes(def.id);
    assert.equal(row.includes('syn-elem-row active'), active, def.id + ' active class');
    assert.equal(row.includes('<span class="syn-tag">ACTIVE</span>'), active);
    assert.ok(row.includes(Core.escapeHtml(def.effect)), def.id + ' effect text');
    for (const el of def.els) {
      const meta = Core.ELEMENTS[el];
      const isHeld = held.includes(el);
      const span = new RegExp('<span class="syn-el ' + (isHeld ? 'held' : 'miss') + '" style="--el:' + meta.color.replace('#', '\\#') +
        '" data-el="' + el + '" data-held="' + (isHeld ? 1 : 0) + '">([\\s\\S]*?)<\\/span>').exec(row);
      assert.ok(span, def.id + ' ' + el + ' uses ' + (isHeld ? 'held' : 'miss') + ' colour state');
      assert.ok(span[1].includes(meta.name), def.id + ' names ' + meta.name);
      assert.equal(span[1].includes('✓'), isHeld, def.id + ' ' + el + ' tick only when held');
    }
  }
  const steam = rows.find(r => r.includes('data-synergy="steamBurst"'));
  assert.equal(steam.includes('syn-elem-row active'), true);
  assert.ok(steam.includes('✓</b>'), 'held pair has ticks');
  const wildfire = rows.find(r => r.includes('data-synergy="wildfire"'));
  assert.ok(wildfire.includes('class="syn-el held" style="--el:#e8612e" data-el="ember" data-held="1"'), 'EMBER is held in WILDFIRE');
  assert.ok(wildfire.includes('class="syn-el miss" style="--el:#f2c94c" data-el="storm" data-held="0"'), 'STORM is missing in WILDFIRE');
  assert.ok(!wildfire.includes('<span class="syn-tag">ACTIVE</span>'));
  assert.equal((doc.els.synCarryChips.innerHTML.match(/syn-carry-chip/g) || []).length, 2);
  assert.ok(doc.els.synCarryChips.innerHTML.includes('style="--el:#e8612e" data-el="ember">EMBER</span>'));
  assert.ok(doc.els.synCarryChips.innerHTML.includes('style="--el:#8fd8ff" data-el="frost">FROST</span>'));
  const zero = makeSynCtx({ classId: 'bjorn', weapon: lp.weapon, upgrades: ['whetstone'] });
  zero.openSynergiesWindow();
  assert.equal(zero.__doc.els.synCarryChips.innerHTML, '');
  assert.equal(parseRows(zero.__doc.els.synElemList.innerHTML, 'syn-elem-row').filter(r => r.includes('data-held="1"')).length, 0);
});

test('opening the window never picks; closing returns to the same cards and focus', () => {
  const lp = BJORN_LP();
  const ctx = makeSynCtx(lp);
  const doc = ctx.__doc;
  doc.els.synergiesBtn.focusCount = 0;
  const before = JSON.stringify(lp);
  ctx.openSynergiesWindow();
  assert.equal(ctx.synergiesOpen, true);
  assert.equal(doc.els.synergiesOverlay.classList.contains('hidden'), false);
  assert.equal(doc.els.synergiesOverlay.getAttribute('aria-hidden'), 'false');
  assert.equal(doc.els.synergiesCloseBtn.focusCount, 1, 'focus moves to CLOSE when opened');
  assert.equal(lp.upgradePick, null);
  assert.equal(JSON.stringify(lp), before, 'opening changes nothing on the player');
  ctx.closeSynergiesWindow();
  assert.equal(ctx.synergiesOpen, false);
  assert.equal(doc.els.synergiesOverlay.classList.contains('hidden'), true);
  assert.equal(doc.els.synergiesOverlay.getAttribute('aria-hidden'), 'true');
  assert.equal(doc.els.synergiesBtn.focusCount, 1, 'closing returns focus to the SYNERGIES chip');
  assert.equal(JSON.stringify(lp), before, 'closing changes nothing; the same three choices remain');
  assert.deepEqual(Array.from(lp.upgradeChoices), ['whetstone', 'boots', 'cinderEdge']);
  // Clicking the overlay close button and the scrim closes the same way.
  ctx.openSynergiesWindow();
  const closeEvent = { target: { closest: (sel) => sel.includes('#synergiesCloseBtn') ? {} : null }, preventDefault() {} };
  ctx.onSynergiesOverlayClick(closeEvent);
  assert.equal(ctx.synergiesOpen, false);
  ctx.openSynergiesWindow();
  const scrimEvent = { target: { closest: (sel) => sel.includes('#synergiesScrim') ? {} : null }, preventDefault() {} };
  ctx.onSynergiesOverlayClick(scrimEvent);
  assert.equal(ctx.synergiesOpen, false);
});

test('input is blocked while the window is open: no pick, no strike, no movement keys', () => {
  const lp = BJORN_LP();
  const ctx = makeSynCtx(lp);
  ctx.openSynergiesWindow();
  const before = JSON.stringify(lp);
  for (const code of ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Enter', 'Space', 'ArrowDown', 'ArrowUp', 'KeyS', 'KeyJ', 'KeyK', 'KeyD', 'KeyA', 'KeyW', 'KeyB', 'ShiftLeft']) {
    const ev = { code, key: code, __tag: 'body', preventDefault() { this.defaultPrevented = true; } };
    assert.equal(ctx.handleSynergiesOverlayKey(ev), true, code + ' is consumed');
    assert.equal(ev.defaultPrevented, true, code + ' default is prevented');
    assert.equal(ctx.synergiesOpen, true, code + ' does not close the window');
  }
  assert.equal(lp.upgradePick, null);
  assert.equal(JSON.stringify(lp), before);
  // Tab stays free for the modal focus trap (handleModalTabKey runs first); the overlay guard runs right after the
  // settings guard and before the remaining modal guards, while the array still ends with handleDuelEndKey.
  const guardList = /const KEY_GUARDS = \[([^\]]+)\];/.exec(game);
  assert.ok(guardList, 'KEY_GUARDS exists');
  const guards = guardList[1].split(',').map(g => g.trim());
  assert.equal(guards[0], 'handleModalTabKey');
  assert.equal(guards[1], 'handleSettingsKey');
  assert.ok(guards.indexOf('handleSynergiesOverlayKey') > 0);
  assert.equal(guards[guards.length - 1], 'handleDuelEndKey');
  const tabEv = { code: 'Tab', key: 'Tab', __tag: 'button', preventDefault() {} };
  assert.equal(ctx.handleSynergiesOverlayKey(tabEv), false, 'Tab passes to the focus trap');
  assert.equal(tabEv.defaultPrevented, undefined);
  // Enter/Space on a focused button inside the overlay keep native button activation (CLOSE or a tab),
  // never a boon pick: the default is not prevented so the button's click handler runs.
  for (const code of ['Enter', 'Space']) {
    const ev = { code, key: code, __tag: 'button', preventDefault() { this.defaultPrevented = true; } };
    assert.equal(ctx.handleSynergiesOverlayKey(ev), true);
    assert.equal(ev.defaultPrevented, undefined, code + ' on a button keeps native activation');
  }
  // Escape closes and returns focus to the chip.
  const esc = { code: 'Escape', key: 'Escape', __tag: 'button', preventDefault() { this.defaultPrevented = true; } };
  assert.equal(ctx.handleSynergiesOverlayKey(esc), true);
  assert.equal(esc.defaultPrevented, true);
  assert.equal(ctx.synergiesOpen, false);
  assert.equal(ctx.__doc.els.synergiesOverlay.classList.contains('hidden'), true);
  assert.equal(ctx.__doc.els.synergiesBtn.focusCount >= 1, true);
  assert.equal(lp.upgradePick, null);
  const source = functionSource('extraModalDialog');
  assert.match(source, /if \(typeof synergiesOpen !== 'undefined' && synergiesOpen && synergiesOverlayEl\) return synergiesOverlayEl;/);
  assert.ok(source.indexOf('synergiesOverlayEl') < source.indexOf('upgradeEl'), 'the window is the modal while open');
});

test('onUpgradeOptionsClick, handleUpgradeChoiceKey and handleSynergiesOverlayKey refuse input while the window is open', () => {
  const clickCalls = [];
  const cctx = {
    synergiesOpen: true, upgradeInputLocked: () => false,
    markUpgradeRowSelected: () => clickCalls.push('mark'),
    pickUpgrade: (i) => clickCalls.push(i)
  };
  vm.createContext(cctx);
  vm.runInContext(functionSource('onUpgradeOptionsClick'), cctx);
  const card = { disabled: false, getAttribute: () => '0' };
  cctx.onUpgradeOptionsClick({ target: { closest: () => card } });
  assert.deepEqual(clickCalls, [], 'card click is blocked while open');
  cctx.synergiesOpen = false;
  cctx.onUpgradeOptionsClick({ target: { closest: () => card } });
  assert.deepEqual(clickCalls, ['mark', 0], 'card click works again after closing');

  const keyPicks = [];
  const kctx = {
    UPGRADE_CHOICE_KEYS: { Digit1: 0 }, upgradeInputLocked: () => false,
    selectUpgradeRowByIndex: () => {}, pickUpgrade: (i) => keyPicks.push(i),
    upgradeArrowStep: () => 0, isUpgradeTakeKey: () => false, moveUpgradeSelection: () => {},
    upgradeSelIndex: -1, takeSelectedUpgradeRow: () => {}
  };
  vm.createContext(kctx);
  kctx.__ibSynergiesOpen = true;
  vm.runInContext(functionSource('handleUpgradeChoiceKey'), kctx);
  kctx.handleUpgradeChoiceKey({ code: 'Digit1', repeat: false, preventDefault() {} });
  assert.deepEqual(keyPicks, [], 'direct choice key is blocked while the window flag is set');
  kctx.__ibSynergiesOpen = false;
  kctx.handleUpgradeChoiceKey({ code: 'Digit1', repeat: false, preventDefault() {} });
  assert.deepEqual(keyPicks, [0], 'direct choice key works again after closing');
});

test('phone tabs switch panels and keep the same counts and data', () => {
  const lp = BJORN_LP();
  const ctx = makeSynCtx(lp);
  const doc = ctx.__doc;
  ctx.openSynergiesWindow();
  assert.equal(ctx.synergiesTab, 'boon');
  assert.equal(doc.panels[0].classList.contains('syn-mobile-on'), true);
  assert.equal(doc.panels[1].classList.contains('syn-mobile-on'), false);
  assert.equal(doc.tabs[0].classList.contains('on'), true);
  assert.equal(doc.tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(doc.tabs[1].getAttribute('aria-selected'), 'false');
  const boonHtml = doc.els.synBoonList.innerHTML;
  const elemHtml = doc.els.synElemList.innerHTML;
  const tabEvent = {
    target: { closest: (sel) => sel === '[data-syn-tab]' ? doc.tabs[1] : null },
    preventDefault() {}
  };
  ctx.onSynergiesOverlayClick(tabEvent);
  assert.equal(ctx.synergiesTab, 'elem');
  assert.equal(doc.panels[0].classList.contains('syn-mobile-on'), false);
  assert.equal(doc.panels[1].classList.contains('syn-mobile-on'), true);
  assert.equal(doc.tabs[1].classList.contains('on'), true);
  assert.equal(doc.tabs[1].getAttribute('aria-selected'), 'true');
  assert.equal(doc.tabs[0].getAttribute('aria-selected'), 'false');
  assert.equal(doc.els.synTabBoonCount.textContent, '1/12');
  assert.equal(doc.els.synTabElemCount.textContent, '1/10');
  assert.equal(doc.els.synBoonList.innerHTML, boonHtml, 'switching tabs keeps the boon rows');
  assert.equal(doc.els.synElemList.innerHTML, elemHtml, 'switching tabs keeps the element rows');
  assert.equal(parseRows(doc.els.synBoonList.innerHTML, 'syn-boon-row').length, 12);
  assert.equal(parseRows(doc.els.synElemList.innerHTML, 'syn-elem-row').length, 10);
  assert.equal(ctx.synergiesOpen, true, 'tab switching never closes or picks');
  assert.equal(lp.upgradePick, null);
  // Reopening returns to the boon tab by default.
  ctx.closeSynergiesWindow();
  ctx.openSynergiesWindow();
  assert.equal(ctx.synergiesTab, 'boon');
  assert.equal(doc.panels[0].classList.contains('syn-mobile-on'), true);
});

test('S is taken by downward movement in play, so the window adds no new key binding', () => {
  // The live movement axis still uses KeyS for down (positive y).
  const axisCtx = { input: { keys: new Set(['KeyS']) } };
  vm.createContext(axisCtx);
  vm.runInContext(functionSource('keyAxis'), axisCtx);
  assert.equal(axisCtx.keyAxis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown'), 1);
  assert.match(game, /let y = keyAxis\('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown'\);/);
  // While closed, S is not intercepted by the overlay guard: it falls through to gameplay.
  const ctx = makeSynCtx(BJORN_LP());
  const ev = { code: 'KeyS', key: 's', __tag: 'body', preventDefault() { this.defaultPrevented = true; } };
  assert.equal(ctx.handleSynergiesOverlayKey(ev), false);
  assert.equal(ev.defaultPrevented, undefined);
  assert.equal(ctx.synergiesOpen, false);
  assert.ok(!/KeyS/.test(functionSource('openSynergiesWindow')), 'opening has no S key binding');
  assert.match(html, /class="syn-keyhint">ESC OR CLOSE = BACK TO THE PICK<\/span>/);
});

test('the window is read-only: it never writes saves or touches picks, boons, costs or scores', () => {
  const sources = ['synergyBoonCounts', 'synergyHeldElements', 'synergiesViewData', 'synergyBoonRowHtml', 'synergyElemRowHtml', 'synergyCarryChipsHtml',
    'renderSynergiesWindow', 'openSynergiesWindow', 'closeSynergiesWindow', 'onSynergiesOverlayClick'];
  for (const name of sources) {
    const src = functionSource(name);
    assert.ok(!/writeSave|saveSolo|applyUpgrade|hostSetPick|finishUpgradePhase|pickUpgrade\s*\(|Sound\.|localStorage/.test(src), name + ' is read-only');
  }
  const lp = BJORN_LP();
  const ctx = makeSynCtx(lp);
  const gameState = { state: 'upgrade', score: 1234, roundIndex: 2 };
  ctx.game = gameState;
  const before = JSON.stringify({ lp, gameState });
  ctx.openSynergiesWindow();
  ctx.setSynergiesTab('elem');
  ctx.setSynergiesTab('boon');
  ctx.closeSynergiesWindow();
  assert.equal(JSON.stringify({ lp, gameState }), before, 'player, choices, score and round are untouched');
  assert.equal(lp.upgradePick, null);
});
