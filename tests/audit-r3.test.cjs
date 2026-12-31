'use strict';

// Audit round 3 regression tests: mode radiogroup and focus, controls focus
// return, Your Saga semantics and touch target, corrupt wave detection,
// bounded local runs, Worker origin and rate limits, and stale effect cleanup.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const art = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const fxart = fs.readFileSync(path.join(root, 'js/fxart.js'), 'utf8');
const workerSrc = fs.readFileSync(path.join(root, 'presence/worker.js'), 'utf8');
const Core = require('../js/core.js');
const BS = String.fromCharCode(92);
const LF = String.fromCharCode(10);

function functionSource(name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(source);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = source.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < source.length; i++) {
    const c = source[i], n = source[i + 1];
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
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, Number, Math, String }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join(LF), ctx);
  return ctx;
}

function makeRateDb() {
  const ips = new Map(), states = new Map(), presence = new Map();
  let n = 0;
  function stmt(sql, args) {
    return {
      bind(...values) { return stmt(sql, values); },
      async run() {
        if (/^CREATE (TABLE|INDEX)/.test(sql) || /^ALTER TABLE/.test(sql)) return {};
        if (/^DELETE FROM leaderboard_(ips|names) WHERE /.test(sql)) return {};
        if (/^INSERT INTO leaderboard_ips .* DO UPDATE SET count = leaderboard_ips\.count \+ 1 WHERE /.test(sql)) {
          const ip = args[0], now = args[1], floor = args[2], top = args[3], limit = args[4];
          const cur = ips.get(ip);
          if (!cur) { ips.set(ip, { window_start: now, count: 1 }); return { meta: { changes: 1 } }; }
          const live = Number.isInteger(cur.window_start) && Number.isInteger(cur.count) && cur.window_start >= floor && cur.window_start <= top && cur.count >= 0 && cur.count < limit;
          if (!live) return { meta: { changes: 0 } };
          cur.count += 1;
          return { meta: { changes: 1 } };
        }
        if (/^INSERT INTO leaderboard_ips .* DO UPDATE SET window_start = excluded\.window_start, count = 1 WHERE /.test(sql)) {
          const ip = args[0], now = args[1], floor = args[2], top = args[3];
          const cur = ips.get(ip);
          if (!cur) { ips.set(ip, { window_start: now, count: 1 }); return { meta: { changes: 1 } }; }
          const malformed = !Number.isInteger(cur.window_start) || !Number.isInteger(cur.count);
          if (!malformed && cur.window_start >= floor && cur.window_start <= top && cur.count >= 0) return { meta: { changes: 0 } };
          ips.set(ip, { window_start: now, count: 1 });
          return { meta: { changes: 1 } };
        }
        if (sql === 'DELETE FROM discord_oauth_states WHERE expires_at < ?' || sql === 'DELETE FROM discord_login_codes WHERE expires_at < ?') return { meta: { changes: 0 } };
        if (sql === 'INSERT INTO discord_oauth_states (state, verifier, origin, nonce, expires_at) VALUES (?, ?, ?, ?, ?)') {
          states.set(args[0], true);
          return { meta: { changes: 1 } };
        }
        if (/^INSERT INTO presence \(id, last_seen\)/.test(sql)) { presence.set(args[0], args[1]); return { meta: { changes: 1 } }; }
        if (/^DELETE FROM presence WHERE id = \?/.test(sql)) { presence.delete(args[0]); return { meta: { changes: 1 } }; }
        if (/^DELETE FROM runs WHERE discord_id IS NULL/.test(sql)) return { meta: { changes: 0 } };
        throw new Error('unexpected SQL: ' + sql);
      },
      async first() {
        if (/^SELECT COUNT\(\*\) AS n FROM presence WHERE last_seen >= \?/.test(sql)) {
          let count = 0;
          for (const seen of presence.values()) if (seen >= args[0]) count++;
          return { n: count };
        }
        throw new Error('unexpected SQL: ' + sql);
      }
    };
  }
  return { prepare(sql) { return stmt(sql, []); }, ips, states, presence };
}

test('audit r3: mode radiogroup supports arrows and moves focus into the shown setup', () => {
  assert.match(source, /bindRadioGroupArrows\(modeCardsEl, selectMenuModeCard\);/);
  assert.match(functionSource('selectMenuModeCard'), /onMenuModeClick\(\{ target: \{ closest: \(\) => card \} \}\);/);
  let focused = 0;
  const classCard = { focus() { focused++; } };
  const env = {
    menuMode: '', game: { state: 'menu' },
    syncMenuModeUi() {}, setMenuStatus() {},
    menuBackBtn: { focus() {} },
    classCardsEl: { querySelector: () => classCard }
  };
  const ctx = loadFns(['focusMenuSetupStart', 'onMenuModeClick', 'selectMenuModeCard'], env);
  ctx.selectMenuModeCard({ getAttribute: () => 'solo' });
  assert.equal(ctx.menuMode, 'solo');
  assert.equal(focused, 1, 'focus moves to the selected class card after the home cards hide');
});

test('audit r3: controls guide returns focus to its trigger on close', () => {
  const intro = { hidden: false, _ibReturnFocus: null, classList: { add(c) { if (c === 'hidden') intro.hidden = true; }, remove(c) { if (c === 'hidden') intro.hidden = false; } } };
  const dismiss = { focused: 0, focus() { this.focused++; } };
  const trigger = { focused: 0, focus() { this.focused++; } };
  const doc = { activeElement: dismiss };
  intro.contains = el => el === dismiss;
  let writes = 0;
  const ctx = loadFns(['markControlsSeen', 'hideControlsIntro', 'openHowToFight'], {
    controlsIntroEl: intro, controlsDismissBtn: dismiss, howToFightBtn: trigger,
    document: doc, save: { controlsShown: false }, writeSave() { writes++; }
  });
  ctx.openHowToFight();
  assert.equal(intro.hidden, false);
  assert.equal(dismiss.focused, 1);
  ctx.hideControlsIntro(true);
  assert.equal(intro.hidden, true);
  assert.equal(trigger.focused, 1, 'focus returns to HOW TO FIGHT');
  assert.equal(writes, 1);
});

test('audit r3: Your Saga and quit confirmation have modal semantics and close returns focus', () => {
  assert.match(html, /<section class="screen hidden" id="saga" role="dialog" aria-modal="true" aria-labelledby="sagaTitle"/);
  assert.match(html, /<h2 class="saga-title" id="sagaTitle">YOUR SAGA<\/h2>/);
  assert.match(html, /id="quitConfirm" role="alertdialog" aria-modal="true"/);
  assert.match(css, /#saga \.saga-close \{[^}]*min-width: 40px; min-height: 40px;/);
  let focused = 0;
  const pauseEl = { classList: { contains: c => c !== 'hidden' } };
  const env = {
    game: { state: 'paused' }, pauseEl,
    quitBtn: { classList: { contains: c => c === 'hidden' } },
    sagaBtn: { focus() { focused++; } }, resumeBtn: { focus() {} }
  };
  const ctx = loadFns(['focusPauseAfterSaga'], env);
  ctx.focusPauseAfterSaga();
  assert.equal(focused, 1, 'closing Your Saga over a paused guest focuses the visible pause control');
});

test('audit r3: corrupt wave fields are damaged saves and local runs are bounded', () => {
  const opts = { upgradeIds: [], classIds: ['bjorn'], difficultyIds: ['normal'], bossCount: 10 };
  for (const raw of [JSON.stringify({ wave: {} }), JSON.stringify({ wave: [] })]) {
    const res = Core.parseSaveState(raw, opts);
    assert.equal(res.damaged, true, 'bad wave is damaged: ' + raw);
    assert.equal(res.value.wave, 0, 'bad wave normalises to 0');
  }
  assert.equal(Core.parseSaveState(JSON.stringify({ wave: 2 }), opts).damaged, false);
  assert.equal(Core.parseSaveState(JSON.stringify({ wave: '2' }), opts).damaged, false, 'numeric strings stay valid like other numeric save fields');
  assert.equal(Core.parseSave(JSON.stringify({ wave: '2' }), opts).wave, 2);
  assert.equal(Core.parseSave(JSON.stringify({ wave: 2 }), opts).wave, 2);
  assert.equal(Core.parseSave(JSON.stringify({ wave: 99 }), opts).wave, 3);
  assert.match(functionSource('loadRuns'), /arr\.slice\(0, RUNS_MAX \* 8\)/);
});

test('audit r3: Worker allows only the game origin and rate limits OAuth starts and presence', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-r3-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, workerSrc);
  const mod = await import(pathToFileURL(file).href);
  try {
    const worker = mod.default, T = mod.__test;
    assert.equal(T.originAllowed('https://campbellohlsen.github.io'), true);
    assert.equal(T.originAllowed('https://evil.github.io'), false);
    assert.equal(T.originAllowed('https://ironblood-game.github.io'), false);
    assert.equal(T.originAllowed('https://ironblood-demo.freebuff.site'), true);
    const env = {
      PRESENCE_DB: makeRateDb(), DISCORD_CLIENT_ID: '1587314860222324758',
      DISCORD_OAUTH2: 'test-oauth2-secret', PRESENCE_CLEANUP_MS: 60000
    };
    const nonce = 'abcdefgh';
    let last = null;
    for (let i = 0; i < 21; i++) {
      last = await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent('https://campbellohlsen.github.io') + '&nonce=' + nonce, {
        headers: { 'cf-connecting-ip': '203.0.113.9' }
      }), env);
    }
    assert.equal(last.status, 429, '21st OAuth start from one IP is refused');
    assert.equal((await last.json()).error, 'rate_limited');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('audit r3: presence writes are capped per IP', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-r3p-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, workerSrc);
  const worker = (await import(pathToFileURL(file).href)).default;
  const T = (await import(pathToFileURL(file).href)).__test;
  try {
    const env = { PRESENCE_DB: makeRateDb(), PRESENCE_CLEANUP_MS: 60000 };
    const send = (i) => worker.fetch(new Request('https://presence.test/presence', {
      method: 'POST', headers: { origin: 'https://campbellohlsen.github.io', 'content-type': 'text/plain', 'cf-connecting-ip': '203.0.113.10' },
      body: JSON.stringify({ id: 'session-' + i })
    }), env);
    let last = null;
    for (let i = 0; i < 241; i++) last = await send(i);
    assert.equal(last.status, 429, 'presence write over the per-IP cap is refused');
    assert.equal((await last.json()).error, 'rate_limited');
    assert.ok(T.PRESENCE_IP_LIMIT > 100, 'presence cap still allows normal heartbeats');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('audit r3: ending a saved run returns focus to the home mode cards when the setup picker is hidden', () => {
  const card = { disabled: false, focused: 0, getBoundingClientRect: () => ({ width: 0 }), focus() { this.focused++; } };
  const solo = { focused: 0, focus() { this.focused++; } };
  const ctx = loadFns(['focusAfterEndRun'], { classCardsEl: { querySelector: () => card }, soloModeBtn: solo });
  ctx.focusAfterEndRun();
  assert.equal(card.focused, 0, 'hidden setup class card is not focused');
  assert.equal(solo.focused, 1, 'focus moves to the visible solo mode card');
  card.getBoundingClientRect = () => ({ width: 120 });
  ctx.focusAfterEndRun();
  assert.equal(card.focused, 1, 'visible class picker keeps focus when it is shown');
  assert.match(functionSource('confirmEndRun'), /if \(typeof focusAfterEndRun === 'function'\) focusAfterEndRun\(\);/);
});

test('audit r3: PvP round reset clears effect leftovers and caches stay bounded', () => {
  const pvp = functionSource('resetPvpRoundState');
  assert.match(pvp, /elementPatches = \[\]; surgeQueue = \[\];/);
  assert.match(pvp, /clearPassiveEffects\(\)/);
  // The old glow-gradient cache is replaced by metered block/smoke caches.
  assert.match(fxart, /if \(Object\.keys\(offPlan\)\.length > 64\) delete offPlan\[Object\.keys\(offPlan\)\[0\]\];/);
  assert.match(art, /if \(smokeSpriteCache\.size >= 64\) smokeSpriteCache\.clear\(\);/);
  assert.match(art, /if \(fxPixelSurfaces\.size >= 8\) return null;/);
  assert.match(art, /const toneCache = new Map\(\);/);
  assert.match(art, /if \(toneCache\.size >= 512\) toneCache\.clear\(\);/);
  assert.match(functionSource('bindGlassHitRouting'), /window\.addEventListener\('blur', clearGlassTouchTargets\);/);
});
