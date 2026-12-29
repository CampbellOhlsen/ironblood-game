'use strict';

// Round 15 audit regressions in js/game.js:
// chunked leaderboard rows, focus handoff, visible mode-screen errors and
// lobby focus.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');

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

function load(names, extra, prelude) {
  const ctx = Object.assign({ console, Math, performance: { now: () => Date.now() } }, extra || {});
  vm.createContext(ctx);
  vm.runInContext((prelude || '') + '\n' + names.map(functionSource).join('\n'), ctx);
  return ctx;
}

function fakeClassList() {
  const set = new Set();
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); },
    toggle(c, on) { if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); } else if (on) set.add(c); else set.delete(c); }
  };
}

test('leaderboard renders in chunks, appends on scroll and keeps position on refresh', () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: 'r' + i, name: 'RUNE' }));
  let merged = rows;
  const lbRowsEl = {
    innerHTML: '', insertions: 0,
    insertAdjacentHTML(pos, html) {
      assert.equal(pos, 'beforeend');
      this.innerHTML += html;
      this.insertions++;
    }
  };
  const lbScrollEl = { scrollTop: 0, clientHeight: 500, scrollHeight: 2000 };
  const ctx = load(
    ['runRowChunkHtml', 'renderRunBoard', 'appendLeaderboardRows', 'onLeaderboardScroll', 'paintSharedBoard'],
    {
      game: { boardOpen: 'menu', boardHighlight: null },
      lbRowsEl, lbScrollEl,
      sharedBoardRows: () => merged,
      finiteOr: (v, d) => (Number.isFinite(v) ? v : d),
      runRowHtml: (r, i) => '<div class="lb-entry" data-i="' + i + '"></div>',
      updateLeaderboardSync() {}
    },
    'const LB_ROW_CHUNK = 40;\nlet lbRowsData = [], lbRenderedRows = 0, lbRowHighlight = null;\n' +
      'globalThis.__chunkState = () => ({ rendered: lbRenderedRows, data: lbRowsData.length });\n'
  );
  assert.equal(ctx.renderRunBoard(null, 0).length, 100);
  assert.equal((lbRowsEl.innerHTML.match(/lb-entry/g) || []).length, 40, 'first paint renders one chunk');
  assert.equal(ctx.__chunkState().rendered, 40);

  lbScrollEl.scrollTop = 100;
  ctx.onLeaderboardScroll();
  assert.equal((lbRowsEl.innerHTML.match(/lb-entry/g) || []).length, 40, 'far from the bottom nothing appends');

  lbScrollEl.scrollTop = 1500;
  ctx.onLeaderboardScroll();
  assert.equal(lbRowsEl.insertions, 1, 'the next chunk is appended in place');
  assert.equal((lbRowsEl.innerHTML.match(/lb-entry/g) || []).length, 80);
  assert.equal(lbRowsEl.innerHTML.includes('data-i="40"'), true);

  merged = rows.slice(0, 60);
  ctx.paintSharedBoard();
  assert.equal((lbRowsEl.innerHTML.match(/lb-entry/g) || []).length, 60, 'refresh clamps to the new row count');
  assert.equal(lbScrollEl.scrollTop, 1500, 'refresh keeps the scroll position');

  lbRowsEl.innerHTML = 'sentinel';
  ctx.game.boardOpen = null;
  ctx.paintSharedBoard();
  assert.equal(lbRowsEl.innerHTML, 'sentinel', 'closed board is not rerendered');

  merged = [];
  ctx.renderRunBoard(null);
  assert.match(lbRowsEl.innerHTML, /lb-empty/);
  assert.equal(ctx.__chunkState().rendered, 0);
});

test('opening the leaderboard focuses rows quietly or the back button, and closing restores menu focus', () => {
  const focusCalls = {};
  const focusable = (id) => ({ id, focus(opts) { focusCalls[id] = opts || 'plain'; } });
  const lbRowsEl = focusable('lbRows');
  const lbBackBtn = focusable('lbBackBtn');
  const leaderboardBtn = focusable('leaderboardBtn');
  let rowsToRender = [{ id: 'r1' }];
  let scrolled = -1;
  let menuCalls = 0;
  const lbScrollEl = {
    get scrollTop() { return scrolled; },
    set scrollTop(v) { scrolled = v; }
  };
  const ctx = load(['focusEl', 'focusQuietly', 'resetLeaderboardScroll', 'openLeaderboard', 'closeLeaderboard'], {
    game: { boardOpen: null, boardHighlight: null, endInfo: null },
    lbRowsEl, lbBackBtn, leaderboardBtn, lbScrollEl,
    lbEl: { classList: fakeClassList() },
    hud: { classList: fakeClassList(), setAttribute() {} },
    touchUI: { classList: fakeClassList() },
    lbVictoryEl: { classList: fakeClassList(), innerHTML: '' },
    lbSummaryBtn: { classList: fakeClassList() },
    lbBackLabel: { textContent: '' },
    hideAllOverlays() {}, syncSignInPrompts() {}, setBtnText() {},
    renderRunBoard: () => rowsToRender, renderVictoryLedger() {},
    updateLeaderboardSync() {}, refreshSharedBoard() {},
    goToMenu() { menuCalls++; }
  });
  ctx.openLeaderboard(null, 'menu');
  assert.equal(scrolled, 0, 'opening resets the board scroll');
  assert.equal(focusCalls.lbRows && focusCalls.lbRows.preventScroll, true, 'rows get focus without scrolling the card');
  assert.equal(focusCalls.lbBackBtn, undefined);

  rowsToRender = [];
  ctx.openLeaderboard(null, 'menu');
  assert.equal(focusCalls.lbBackBtn && focusCalls.lbBackBtn.preventScroll, true, 'empty board focuses the back button');

  focusCalls.leaderboardBtn = null;
  ctx.closeLeaderboard();
  assert.equal(menuCalls, 1);
  assert.equal(focusCalls.leaderboardBtn, 'plain', 'closing returns focus to the menu Leaderboard button');
});

test('missing Peer library error shows on the mode screen and on the menu only when the menu is open', () => {
  const modes = [], menu = [];
  const ctx = load(['setRoomOpenError', 'pvpOpen', 'hostOpen'], {
    game: { state: 'modes' },
    namePickNeeded: () => false,
    setModeStatus: (msg, kind) => modes.push([msg, kind]),
    setMenuStatus: (msg, kind) => menu.push([msg, kind]),
    goToMenu() { throw new Error('must not open a room without Peer'); }
  });
  ctx.pvpOpen('1v1');
  ctx.hostOpen();
  assert.equal(modes.length, 2, 'both host flows report the error on the visible mode screen');
  assert.match(modes[0][0], /Could not load the multiplayer library/);
  assert.equal(modes[0][1], 'err');
  assert.equal(menu.length, 0);

  ctx.game.state = 'menu';
  ctx.pvpOpen('2v2');
  ctx.hostOpen();
  assert.equal(menu.length, 2, 'menu-origin host flows keep the menu status');
  assert.equal(modes.length, 2);
  ctx.setRoomOpenError('x');
  assert.equal(menu.length, 3);
});

test('editing the room code clears the mode-screen error, while the menu join field stays separate', () => {
  const statuses = [];
  const input = { value: 'ab-12' };
  const ctx = load(['onModeJoinCodeInput'], {
    game: { state: 'modes' },
    modeJoinCodeEl: input,
    syncJoinCodeInput: (el) => { el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); },
    setModeStatus: (msg, kind) => statuses.push([msg, kind])
  });
  ctx.onModeJoinCodeInput();
  assert.equal(input.value, 'AB12');
  assert.deepEqual(statuses, [['', '']], 'typing clears the mode error');
  ctx.game.state = 'menu';
  ctx.onModeJoinCodeInput();
  assert.equal(statuses.length, 1, 'menu join input leaves its own status path untouched');
});

test('lobby entry and leave keep keyboard focus on a visible control', () => {
  const focused = [];
  const el = (id) => ({ id, focus(opts) { focused.push([id, opts || null]); } });
  const copyLinkBtn = el('copyLinkBtn'), lobbyLeaveBtn = el('lobbyLeaveBtn'), multiplayerBtn = el('multiplayerBtn');
  let menuCalls = 0;
  const ctx = load(['focusEl', 'showLobby', 'onLobbyLeaveClick'], {
    copyLinkBtn, lobbyLeaveBtn, multiplayerBtn,
    lobbyEl: { classList: fakeClassList() },
    hud: { classList: fakeClassList(), setAttribute() {} },
    touchUI: { classList: fakeClassList() },
    lobbyKicker: { textContent: '' }, lobbyTitle: { textContent: '' },
    hideAllOverlays() {}, lobbyKickerText: () => 'KICKER', lobbyTitleText: () => 'TITLE',
    renderLobby() {}, goToMenu() { menuCalls++; }
  });
  ctx.showLobby([], true);
  ctx.showLobby([], false);
  ctx.onLobbyLeaveClick();
  assert.deepEqual(focused.map((x) => x[0]), ['copyLinkBtn', 'lobbyLeaveBtn', 'multiplayerBtn']);
  assert.equal(menuCalls, 1);
});
