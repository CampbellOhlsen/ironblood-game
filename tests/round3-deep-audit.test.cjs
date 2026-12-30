'use strict';

// Round 3 deep-audit regressions: shared solo-run lock, readable short-screen
// layout, modal focus trap, Discord redeem timeout and format-control names.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const Core = require('../js/core.js');
const D = require('../js/discord.js');

const root = path.resolve(__dirname, '..');
const gameSrc = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

function functionSource(name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(gameSrc);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = gameSrc.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < gameSrc.length; i++) {
    const c = gameSrc[i], n = gameSrc[i + 1];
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
      if (depth === 0) return gameSrc.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function mediaBlocks(css) {
  const marker = '@media (max-width: 980px), (max-height: 470px) {';
  const out = [];
  let from = 0;
  while (true) {
    const at = css.indexOf(marker, from);
    if (at < 0) break;
    let depth = 0;
    for (let i = at + marker.length - 1; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') {
        depth--;
        if (depth === 0) { out.push(css.slice(at + marker.length, i)); from = i + 1; break; }
      }
    }
  }
  return out;
}

function cssRules(block) {
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(block))) {
    const props = {};
    for (const part of m[2].split(';')) {
      const i = part.indexOf(':');
      if (i > 0) props[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    for (const sel of m[1].split(',')) rules.push({ sel: sel.trim().replace(/\s+/g, ' '), props });
  }
  return rules;
}

function px(value) {
  const m = /(-?\d+(?:\.\d+)?)px/.exec(value || '');
  return m ? Number(m[1]) : NaN;
}

function styleMap() {
  const map = new Map();
  for (const block of mediaBlocks(cssSrc)) {
    for (const rule of cssRules(block)) {
      const prev = map.get(rule.sel) || {};
      map.set(rule.sel, Object.assign(prev, rule.props));
    }
  }
  return map;
}

test('short phone landscape keeps menu, HUD and overlay text readable', () => {
  const blocks = mediaBlocks(cssSrc);
  assert.ok(blocks.length >= 2, 'both short-screen blocks exist');
  const map = styleMap();
  const fsOf = (sel, prop) => px((map.get(sel) || {})[prop || 'font-size']);
  const atLeast = (selectors, min, prop) => {
    for (const sel of selectors) assert.ok(fsOf(sel, prop) >= min, sel + ' >= ' + min + 'px (' + fsOf(sel, prop) + ')');
  };
  atLeast([
    '#menu:not(.menu-mode-on) .menu-facts', '#menu:not(.menu-mode-on) .tagline',
    '#menu:not(.menu-mode-on) .menu-no-run', '#menu:not(.menu-mode-on) .saga-current-kicker',
    '#menu:not(.menu-mode-on) .saga-current-meta', '#menu:not(.menu-mode-on) .saga-current-next',
    '#menu:not(.menu-mode-on) .saga-current-build', '#menu:not(.menu-mode-on) .saga-current-card .menu-end-run',
    '#menu:not(.menu-mode-on) .menu-panel-kicker', '#menu:not(.menu-mode-on) .menu-mode-card .mode-note',
    '#menu:not(.menu-mode-on) .name-label', '#menu:not(.menu-mode-on) .discord-locked',
    '#menu:not(.menu-mode-on) .menu-util-row .btn', '#menu:not(.menu-mode-on) .menu-status',
    '#menu:not(.menu-mode-on) .menu-name-row .discord-btn'
  ], 12);
  atLeast([
    '#multiplayer .mode-count', '#multiplayer .mode-desc', '#multiplayer .multi-group-head h3',
    '#multiplayer .multi-group-head span', '#multiplayer .join-row', '#multiplayer .multi-sub',
    '#joinPick .btn', '#lobby .btn', '#lobby .lobby-hint', '#lobby .lobby-code', '#lobby .lobby-status',
    '#lobby .roster-row'
  ], 12);
  atLeast([
    '#controlsIntro .ctrl-row b', '#controlsIntro .ctrl-touch', '#controlsIntro kbd', '#controlsIntro .ctrl-row',
    '#pause .press-hint', '#pause .quit-text', '#pause .pause-keys div', '#pause kbd'
  ], 12);
  atLeast(['#leaderboard .lb-note', '#leaderboard .lb-head', '#leaderboard .lb-row', '#leaderboard .lb-party-member',
    '#leaderboard .lb-empty', '#leaderboard .lb-victory'], 12);
  atLeast(['.upgrade-own', '.upgrade-pick', '.upgrade-desc', '.upgrade-name', '.upgrade-now', '.upgrade-hint'], 12);
  atLeast(['#end .stats span', '#end .board-head', '#end .board-row', '#end .board-empty', '#end .end-text',
    '#end .signin-prompt-copy b', '#end .signin-prompt-copy span'], 12);
  atLeast(['#end .stats b'], 15);
  assert.ok(fsOf('#end .end-actions .btn') >= 14, 'end action buttons are 14px');
  atLeast(['.hud-name', '.hud-small'], 12);
  atLeast(['.hud-sub', '.score-label', '.best-row', '.hud-cycle', '.hud-diff', '.boon-name', '.boon-eff', '.party-row', '.party-hp'], 11);
  atLeast(['.tbtn.dash', '.tbtn.block'], 12);
  assert.ok(fsOf('.tbtn.axe') >= 12);
  assert.equal((map.get('.hud-pause') || {}).width, '44px', 'Saga Plates pause button is a 44px target');
  assert.equal((map.get('.hud-pause') || {}).height, '44px');
  for (const sel of ['.hud.show ~ .audio-toggle', '.hud.show ~ .blood-toggle',
    '#pause:not(.hidden) ~ .audio-toggle', '#pause:not(.hidden) ~ .blood-toggle',
    '#upgrade:not(.hidden) ~ .audio-toggle', '#upgrade:not(.hidden) ~ .blood-toggle',
    '#leaderboard:not(.hidden) ~ .audio-toggle', '#end:not(.hidden) ~ .audio-toggle']) {
    assert.equal((map.get(sel) || {}).width, '40px', sel + ' width is 40px');
    assert.equal((map.get(sel) || {}).height, '40px', sel + ' height is 40px');
  }
  assert.equal((map.get('.hud.show ~ .audio-toggle') || {}).right, '63px', 'HUD sound toggle sits left of pause');
  assert.equal((map.get('.hud.show ~ .blood-toggle') || {}).right, '109px', 'HUD blood toggle sits left of sound');

  const setupPanel = map.get('#menu.menu-mode-on .menu-panel') || {};
  assert.equal(setupPanel.flex, '0 0 auto', 'setup panel cannot be shrunk and clipped');
  const chips = map.get('#menu .practice-chips') || {};
  assert.equal(chips['flex-wrap'], 'nowrap', 'practice chips scroll in one row on short screens');
  assert.equal(chips['overflow-x'], 'auto');
  assert.equal(chips.width, '100%');
  const chipRow = map.get('#menu .practice-row') || {};
  assert.equal(chipRow.width, '100%', 'chip row stays inside the replay box');
  assert.equal(chipRow['min-width'], '0');
  assert.ok(px((map.get('#multiplayer .multi-group-head') || {})['margin-bottom']) >= 5, 'mode group labels clear the card below');
});

function loadRunLock(extra) {
  const start = gameSrc.indexOf('const SOLO_RUN_LOCK');
  const end = gameSrc.indexOf('function onNewCycle()');
  assert.ok(start > 0 && end > start);
  const code = gameSrc.slice(start, end) + '\nthis.api = { soloRunLockAvailable, releaseSoloRunLock, showSoloRunLockBusy, soloRunLockNeeded, withSoloRunLock }; this.getHeld = () => soloRunLockHeld; this.getPending = () => soloRunLockPending;';
  const sandbox = Object.assign({
    net: { mode: 'solo' },
    game: { state: 'menu' },
    navigator: {},
    menuEl: { classList: { contains: (c) => c !== 'hidden' } },
    setMenuStatus: () => {},
    flashGameNotice: () => {}
  }, extra);
  const ctx = vm.createContext(sandbox);
  vm.runInContext(code, ctx);
  return ctx;
}

test('solo run lock allows one tab, blocks a busy second tab and releases cleanly', async () => {
  const requests = [];
  let grant = true;
  const ctx = loadRunLock({
    navigator: { locks: { request: (name, opts, cb) => { requests.push({ name, opts }); return Promise.resolve(cb(grant ? {} : null)); } } }
  });
  const A = ctx.api;
  let starts = 0;
  A.withSoloRunLock(() => { starts++; ctx.game.state = 'playing'; });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(starts, 1, 'first tab starts the run');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].name, 'ironblood-solo-run');
  assert.equal(requests[0].opts.ifAvailable, true);
  assert.equal(ctx.getHeld(), true);
  A.releaseSoloRunLock();
  assert.equal(ctx.getHeld(), false);
  assert.equal(ctx.getPending(), false);

  ctx.game.state = 'menu';
  grant = false;
  let menuMsg = '', notice = '';
  const notices = [];
  const ctx2 = loadRunLock({
    navigator: { locks: { request: (name, opts, cb) => Promise.resolve(cb(null)) } },
    setMenuStatus: (msg, kind) => { menuMsg = msg; notices.push(kind); },
    flashGameNotice: (msg, kind) => { notice = msg; notices.push(kind); }
  });
  let busyStarts = 0;
  ctx2.api.withSoloRunLock(() => { busyStarts++; });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(busyStarts, 0, 'busy lock does not start a second run');
  assert.match(menuMsg, /already active in another tab/);
  assert.equal(ctx2.getHeld(), false);
  assert.equal(ctx2.getPending(), false);
  ctx2.game.state = 'playing';
  ctx2.menuEl = { classList: { contains: () => true } };
  ctx2.api.withSoloRunLock(() => { busyStarts++; });
  await Promise.resolve(); await Promise.resolve();
  assert.match(notice, /already active in another tab/);
});

test('solo run lock falls back for practice, hosts and browsers without Web Locks', () => {
  const ctx = loadRunLock();
  let starts = 0;
  ctx.net.mode = 'host';
  ctx.api.withSoloRunLock(() => { starts++; });
  assert.equal(starts, 1, 'host lobby start is not gated');
  ctx.net.mode = 'solo';
  ctx.navigator = {};
  ctx.api.withSoloRunLock(() => { starts++; });
  assert.equal(starts, 2, 'browsers without Web Locks still start solo runs');
  assert.equal(ctx.api.soloRunLockAvailable(), false);
  assert.equal(ctx.api.soloRunLockNeeded(), false);

  // A start that immediately backs out (for example the name prompt) must not hold the lock.
  const ctx2 = loadRunLock({
    navigator: { locks: { request: (name, opts, cb) => Promise.resolve(cb({})) } }
  });
  let attempts = 0;
  ctx2.api.withSoloRunLock(() => { attempts++; });
  return Promise.resolve().then(() => Promise.resolve()).then(() => {
    assert.equal(attempts, 1);
    assert.equal(ctx2.getHeld(), false, 'early return releases the lock');
    assert.equal(ctx2.getPending(), false);
  });
});

test('solo run lock handles pending requests and lock errors, and releases on end or menu', async () => {
  let finishCb = null;
  const ctx = loadRunLock({
    navigator: { locks: { request: (name, opts, cb) => new Promise((resolve) => { finishCb = () => resolve(cb({})); }) } }
  });
  let starts = 0;
  ctx.api.withSoloRunLock(() => { starts++; ctx.game.state = 'playing'; });
  ctx.api.withSoloRunLock(() => { starts++; });
  assert.equal(starts, 0, 'pending request is not duplicated');
  assert.equal(ctx.getPending(), true);
  assert.equal(ctx.getHeld(), false);
  finishCb();
  await Promise.resolve(); await Promise.resolve();
  assert.equal(starts, 1);
  assert.equal(ctx.getHeld(), true);

  const failing = loadRunLock({
    navigator: { locks: { request: () => Promise.reject(new Error('denied')) } }
  });
  let fallback = 0;
  failing.api.withSoloRunLock(() => { fallback++; failing.game.state = 'playing'; });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(fallback, 1, 'lock failure falls back to starting the run');
  assert.equal(failing.getPending(), false);

  const endFn = functionSource('endGame');
  const menuFn = functionSource('goToMenu');
  assert.match(endFn, /releaseSoloRunLock\(\)/, 'endGame releases the lock');
  assert.match(menuFn, /releaseSoloRunLock\(\)/, 'goToMenu releases the lock');
  const startClick = functionSource('onStartButtonClick');
  assert.match(startClick, /withSoloRunLock\(\(\) => startGame\(\)\)/);
  const again = functionSource('onAgain');
  assert.match(again, /withSoloRunLock\(onNewCycle\)/);
  assert.match(again, /withSoloRunLock\(\(\) => startGame\(\)\)/);
  assert.match(functionSource('handleNonPlayingEnterKey'), /withSoloRunLock\(\(\) => startGame\(\)\)/);
});

test('modal dialogs keep Tab focus inside and wrap at both ends', () => {
  const modals = { controlsIntro: { open: false, el: null }, quit: { open: false }, endRun: { open: false } };
  const doc = { activeElement: null };
  const sandbox = {
    document: doc,
    controlsIntroEl: null, quitConfirmEl: null, endRunConfirmEl: null,
    controlsIntroOpen: () => modals.controlsIntro.open,
    isQuitConfirmOpen: () => modals.quit.open,
    isEndRunConfirmOpen: () => modals.endRun.open
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(['modalDialogEl', 'modalFocusableItems', 'modalTabTarget', 'handleModalTabKey'].map(functionSource).join('\n') +
    '\nthis.handle = handleModalTabKey; this.dialog = modalDialogEl;', ctx);

  function btn(name, extra) {
    return Object.assign({
      name, disabled: false, tabIndex: 0,
      classList: { contains: () => false },
      getClientRects: () => [{}],
      focus() { doc.activeElement = this; }
    }, extra || {});
  }
  const hidden = btn('hidden', { classList: { contains: (c) => c === 'hidden' } });
  const disabled = btn('disabled', { disabled: true });
  const b1 = btn('first'), b2 = btn('middle'), b3 = btn('last');
  const raw = [hidden, disabled, b1, b2, b3];
  const dialog = {
    querySelectorAll: () => raw,
    contains: (el) => raw.indexOf(el) >= 0
  };
  const enter = (opts) => {
    const e = Object.assign({ code: 'Tab', key: 'Tab', shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } }, opts || {});
    return { e, handled: ctx.handle(e) };
  };

  assert.equal(ctx.handle({ code: 'KeyA', key: 'a' }), false, 'non-Tab keys are ignored');
  assert.equal(ctx.handle({ code: 'Tab', key: 'Tab' }), false, 'no dialog means normal browser Tab');

  modals.controlsIntro.open = true;
  sandbox.controlsIntroEl = dialog;
  doc.activeElement = b3;
  let r = enter();
  assert.equal(r.handled, true);
  assert.equal(r.e.prevented, true);
  assert.equal(doc.activeElement, b1, 'Tab on last wraps to first and skips hidden/disabled');

  doc.activeElement = b1;
  r = enter({ shiftKey: true });
  assert.equal(r.e.prevented, true);
  assert.equal(doc.activeElement, b3, 'Shift+Tab on first wraps to last');

  doc.activeElement = b2;
  r = enter();
  assert.equal(r.e.prevented, false, 'Tab in the middle uses browser order');
  assert.equal(doc.activeElement, b2);

  doc.activeElement = {};
  r = enter();
  assert.equal(r.e.prevented, true);
  assert.equal(doc.activeElement, b1, 'focus outside re-enters at first');
  doc.activeElement = {};
  r = enter({ shiftKey: true });
  assert.equal(doc.activeElement, b3, 'Shift+Tab from outside enters at last');

  raw.length = 0;
  doc.activeElement = {};
  r = enter();
  assert.equal(r.handled, true);
  assert.equal(r.e.prevented, true, 'empty modal still swallows Tab');

  modals.controlsIntro.open = false;
  sandbox.quitConfirmEl = { querySelectorAll: () => [b1], contains: (el) => el === b1 };
  modals.quit.open = true;
  doc.activeElement = b1;
  r = enter();
  assert.equal(doc.activeElement, b1, 'quit confirm is trapped too');
  assert.equal(r.e.prevented, true);

  assert.match(gameSrc, /const KEY_GUARDS = \[handleModalTabKey,/, 'Tab trap runs before other key guards');
});

test('Discord code redemption times out on a slow Worker instead of hanging sign-in', async () => {
  const origin = 'https://campbellohlsen.github.io';
  const workerOrigin = new URL(D.WORKER_BASE).origin;
  const listeners = [];
  const addListener = (type, fn) => { if (type === 'message') listeners.push(fn); };
  const removeListener = (type, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
  const popup = { closed: false };
  let opened = null;
  let fetchCount = 0;
  let signal = null;
  const fetchFn = (url, init) => {
    fetchCount++;
    signal = init && init.signal;
    return new Promise(() => {});
  };
  const auth = D.createDiscordAuth({
    clientId: '123456789012345678', workerBase: D.WORKER_BASE,
    openPopup: (url) => { opened = url; return popup; },
    addListener, removeListener, fetchFn, timeoutMs: 5000, redeemTimeoutMs: 30, pollMs: 0
  });
  const started = Date.now();
  const pending = auth.signIn(origin);
  const nonce = new URL(opened).searchParams.get('nonce');
  assert.equal(listeners.length, 1);
  listeners[0]({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: true, code: 'c'.repeat(40) } });
  const result = await pending;
  const elapsed = Date.now() - started;
  assert.deepEqual(result, { ok: false, error: 'failed' });
  assert.equal(auth.isPending(), false, 'pending sign-in is cleared after the redeem timeout');
  assert.equal(listeners.length, 0, 'message listener is removed');
  assert.equal(fetchCount, 1);
  assert.ok(signal && signal.aborted, 'hung request is aborted');
  assert.ok(elapsed < 1500, 'settles at the short redeem timeout, not the full sign-in timeout');
});

test('bidi and zero-width format characters are stripped from names everywhere', async () => {
  const dirty = 'A\u202E\u200BB\u2066C\u200FD\uFEFFE\u2069';
  assert.equal(Core.cleanPlayerName(dirty), 'ABCDE');
  assert.equal(Core.cleanPlayerName('  BJ\u00D6RN  '), 'BJ\u00D6RN');
  assert.equal(Core.cleanPlayerName('\u202E\u200B'), '');
  assert.equal(D.cleanDiscordUsername(dirty + '<x>'), 'ABCDEx');

  const src = fs.readFileSync(path.join(root, 'presence/worker.js'), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-r3-worker-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, src);
  let mod;
  try {
    mod = await import(pathToFileURL(file).href);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const T = mod.__test;
  assert.equal(T.cleanRunName(dirty), 'ABCDE');
  assert.equal(T.cleanRunName('\u202E\u200B'), 'VIKING');
  assert.equal(T.cleanDiscordUsername(dirty + '<script>'), 'ABCDEscript');
  assert.equal(T.cleanDiscordUsername('  RAGNAR  '), 'RAGNAR');
  const run = T.sanitizeRun({ id: 'run-round3', name: dirty, score: 100, bosses: 2 });
  assert.ok(run, 'run survives sanitizing');
  assert.equal(run.name, 'ABCDE');
});
