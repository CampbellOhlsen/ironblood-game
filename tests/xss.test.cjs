'use strict';

// XSS hardening: client DOM sinks, leaderboard/party/roster names, URL params,
// Discord auth messages and Worker popup/result/error pages, Discord names and
// run posts. Payloads must stay inert text and never become tags or script.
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
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const workerSrc = fs.readFileSync(path.join(root, 'presence/worker.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const IMG = '<img src=x onerror=alert(1)>';
const SCRIPT = '<script>alert(1)</script>';
const BREAK = '"></span><svg onload=alert(1)>';
const CONTROLS = '\u0000\u0001\u001f\u007f\u0085\u2028\u2029';

function functionSource(text, name) {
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

function loadGame(names, extra) {
  const ctx = Object.assign({ console, Math, Core, URLSearchParams }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => functionSource(game, n)).join('\n'), ctx);
  return ctx;
}

function stripStatic(page) {
  return String(page)
    .replace(/<script nonce="[^"]+">[\s\S]*?<\/script>/g, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, '');
}

function assertInert(markup, label) {
  const s = String(markup);
  assert.equal(/<\s*(?:img|script|svg|iframe|object|embed|math|style|link|base|form)\b/i.test(s), false, label + ': no attacker tag');
  assert.equal(/<\s*[^>]*\son[a-z]+\s*=/i.test(s), false, label + ': no inline event handler');
  assert.equal(/javascript\s*:/i.test(s), false, label + ': no javascript URL');
  assert.equal(s.includes('</script>'), false, label + ': no closing script tag');
}

// Minimal D1 double for Worker OAuth callback/session routes.
function makeOAuthDb() {
  const states = new Map(), codes = new Map();
  function stmt(sql, args) {
    return {
      bind(...values) { return stmt(sql, values); },
      async run() {
        if (/^(?:CREATE (?:TABLE|INDEX)|ALTER TABLE)/.test(sql)) return {};
        if (/^INSERT INTO leaderboard_ips /.test(sql)) return { meta: { changes: 1 } };
        if (/^DELETE FROM leaderboard_(ips|names) /.test(sql)) return { meta: { changes: 0 } };
        if (sql === "DELETE FROM runs WHERE discord_id IS NULL OR TRIM(discord_id) = ''") return { meta: { changes: 0 } };
        if (sql === 'DELETE FROM discord_oauth_states WHERE expires_at < ?') {
          let changes = 0;
          for (const [k, v] of states) if (v.expires_at < args[0]) { states.delete(k); changes++; }
          return { meta: { changes } };
        }
        if (sql === 'DELETE FROM discord_login_codes WHERE expires_at < ?') {
          let changes = 0;
          for (const [k, v] of codes) if (v.expires_at < args[0]) { codes.delete(k); changes++; }
          return { meta: { changes } };
        }
        if (sql === 'DELETE FROM discord_oauth_states WHERE state = ? AND expires_at >= ?') {
          const row = states.get(args[0]);
          if (row && row.expires_at >= args[1]) { states.delete(args[0]); return { meta: { changes: 1 } }; }
          return { meta: { changes: 0 } };
        }
        if (sql === 'INSERT INTO discord_login_codes (code, discord_id, username, expires_at, origin) VALUES (?, ?, ?, ?, ?)') {
          codes.set(args[0], { code: args[0], discord_id: args[1], username: args[2], expires_at: args[3], origin: args[4] });
          return { meta: { changes: 1 } };
        }
        if (sql === 'DELETE FROM discord_login_codes WHERE code = ? AND expires_at >= ? AND origin = ?') {
          const row = codes.get(args[0]);
          if (row && row.expires_at >= args[1] && row.origin === args[2]) { codes.delete(args[0]); return { meta: { changes: 1 } }; }
          return { meta: { changes: 0 } };
        }
        throw new Error('unexpected SQL: ' + sql);
      },
      async first() {
        if (sql === 'SELECT state, verifier, origin, nonce, expires_at FROM discord_oauth_states WHERE state = ?') return states.get(args[0]) || null;
        if (sql === 'SELECT code, discord_id, username, expires_at, origin FROM discord_login_codes WHERE code = ?') return codes.get(args[0]) || null;
        throw new Error('unexpected SQL: ' + sql);
      }
    };
  }
  return { states, codes, prepare(sql) { return stmt(sql, []); } };
}

let workerPromise = null;
function loadWorker() {
  if (workerPromise) return workerPromise;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-xss-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, workerSrc);
  workerPromise = import(pathToFileURL(file).href).finally(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} });
  return workerPromise;
}

test('Core cleans script payloads and control characters out of names and party rows', () => {
  const dirty = '  RUN  ' + IMG + CONTROLS + 'X' + BREAK + '  ';
  const clean = Core.cleanPlayerName(dirty);
  assert.equal(/[<>]/.test(clean), false, 'no angle brackets survive');
  assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(clean), false, 'no control characters survive');
  assert.ok(clean.length <= Core.NAME_MAX);
  assert.ok(clean.includes('RUN'));
  const party = Core.cleanParty([{ name: dirty, cls: 'bjorn', dmg: 10 }], ['bjorn']);
  assert.equal(party.length, 1);
  assert.equal(/[<>]/.test(party[0].name), false);
  assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(party[0].name), false);
  // Payload text in a saved/wire party can never add extra fields or tags.
  const spread = Core.cleanParty([{ name: 'A', cls: '"><script>alert(1)</script>', dmg: '9<b>' }], ['bjorn']);
  assert.equal(spread[0].cls, 'bjorn');
  assert.equal(spread[0].dmg, 0, 'non-numeric damage falls back to zero');
});

test('leaderboard, damage board, roster and party DOM sinks escape every player name', () => {
  const fake = () => ({ innerHTML: '', textContent: '', classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } });
  const partyList = fake();
  const players = [
    { name: IMG, color: '#ff0', hp: 50, maxHp: 100, dead: false, isLocal: false },
    { name: BREAK + SCRIPT, color: 'red;background:url(javascript:alert(1))', hp: 100, maxHp: 100, dead: true, isLocal: true }
  ];
  const ctx = loadGame([
    'runNameCell', 'runPartyClasses', 'runPartyHtml', 'runRowHtml', 'sanitizeBoardRow', 'endCopyText',
    'rosterRowHtml', 'rosterTeamTag', 'renderPartyList'
  ], {
    escapeHtml: Core.escapeHtml, finiteOr: (v, fb) => Number.isFinite(Number(v)) ? Number(v) : fb,
    formatScore: v => String(Math.round(Number(v) || 0)), leaderboardDate: () => '2026-01-01',
    BOSS_COUNT: 10, net: { myId: 99, pvp: false }, classFor: () => ({ name: 'VIKING', palette: 0 }),
    difficultyFor: () => ({ id: 'normal', label: 'NORMAL' }), PALETTES: [{ accent: '#e0a84a' }],
    players, partyList, partyHpText: p => p.hp + ' / ' + p.maxHp
  });
  const solo = ctx.runRowHtml({ id: 'run-1', name: IMG, cls: 'bjorn', cycle: 1, diff: 'normal', score: 10, bosses: 1, at: Date.now(), party: [] }, 0, null);
  assertInert(solo, 'solo leaderboard row');
  assert.ok(solo.includes('&lt;img'), 'script payload shown as escaped text');
  assert.match(solo, /&lt;img src=x onerror=alert\(1\)&gt;/);
  const co = ctx.runRowHtml({
    id: 'run-2', name: IMG, cls: 'bjorn', cycle: 1, diff: 'normal', score: 20, bosses: 2, at: Date.now(),
    party: [{ name: IMG, cls: 'bjorn', dmg: 10 }, { name: BREAK + SCRIPT, cls: 'bjorn', dmg: 20 }]
  }, 1, null);
  assertInert(co, 'party leaderboard row');
  assert.ok(co.includes('&lt;svg onload=alert(1)&gt;') || co.includes('&lt;img'), 'party names are escaped');
  assert.equal((co.match(/<span class="lb-party-member">/g) || []).length, 2, 'escape leaves the row structure intact');
  const roster = ctx.rosterRowHtml({ slot: 1, id: 7, name: BREAK + SCRIPT, color: 'url(javascript:alert(1))', cl: 'bjorn' }, 1);
  assertInert(roster, 'multiplayer roster row');
  assert.ok(roster.includes('&lt;svg') && roster.includes('&lt;script&gt;'), 'roster name is escaped text');
  assert.equal(/url\(/i.test(roster), false, 'hostile colour is not emitted');
  ctx.renderPartyList();
  assertInert(partyList.innerHTML, 'in-game party list');
  assert.ok(partyList.innerHTML.includes('&lt;img'), 'party list shows escaped name');
  assert.equal(/url\(/i.test(partyList.innerHTML), false, 'party colour is sanitised');
  const board = ctx.sanitizeBoardRow({ kind: 'players', name: IMG + CONTROLS, color: '"><script>', amount: 12, share: 0.5 });
  assert.equal(/[<>]/.test(board.name), false);
  assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(board.name), false);
  assert.equal(/[<>]/.test(board.color), false);
  const copy = ctx.endCopyText(SCRIPT + IMG + CONTROLS, 200, '');
  assert.equal(/[<>]/.test(copy), false);
  assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(copy), false);
  // The live page has no inline handlers and no string-to-code sinks.
  assert.equal(/\son[a-z]+\s*=/i.test(html), false);
  assert.equal(/\beval\s*\(|\bnew Function\s*\(|document\.write\s*\(/.test(game), false);
});

test('URL room parameter strips hostile text and only yields a clean room code', () => {
  const ctx = loadGame(['roomCodeFromUrl'], { location: { search: '?room=' + encodeURIComponent(SCRIPT + '"><img src=x>') } });
  const hostileCode = ctx.roomCodeFromUrl();
  assert.equal(hostileCode === null || /^[A-Z0-9]{4,6}$/.test(hostileCode), true, 'hostile room text can only become a clean code');
  const ctx2 = loadGame(['roomCodeFromUrl'], { location: { search: '?room=' + encodeURIComponent('ab"><script>123456') } });
  const code = ctx2.roomCodeFromUrl();
  assert.equal(code === null || /^[A-Z0-9]{4,6}$/.test(code), true);
  const ctx3 = loadGame(['roomCodeFromUrl'], { location: { search: '?room=abc123' } });
  assert.equal(ctx3.roomCodeFromUrl(), 'ABC123');
});

test('Discord client rejects bad origin, nonce, type and script payloads and sanitises usernames', () => {
  const nonce = 'n'.repeat(24);
  const goodOrigin = 'https://game.example';
  const workerOrigin = D.workerOrigin(D.WORKER_BASE);
  const goodCode = 'c'.repeat(40);
  const parsed = D.parseAuthMessage({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: true, code: goodCode } }, nonce, D.WORKER_BASE);
  assert.deepEqual(parsed, { ok: true, code: goodCode });
  assert.equal(D.parseAuthMessage({ origin: 'https://evil.example', data: { type: D.MSG_TYPE, nonce, ok: true, code: goodCode } }, nonce, D.WORKER_BASE), null, 'wrong origin rejected');
  assert.equal(D.parseAuthMessage({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce: 'x'.repeat(24), ok: true, code: goodCode } }, nonce, D.WORKER_BASE), null, 'wrong nonce rejected');
  assert.equal(D.parseAuthMessage({ origin: workerOrigin, data: { type: 'other', nonce, ok: true, code: goodCode } }, nonce, D.WORKER_BASE), null, 'wrong type rejected');
  for (const badCode of [SCRIPT, '<img src=x onerror=alert(1)>', "x'><svg onload=alert(1)>", 'short', 'a'.repeat(200)]) {
    assert.equal(D.parseAuthMessage({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: true, code: badCode } }, nonce, D.WORKER_BASE), null, 'bad code rejected: ' + badCode.slice(0, 12));
  }
  assert.deepEqual(D.parseAuthMessage({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: false, error: IMG } }, nonce, D.WORKER_BASE), { ok: false, error: 'failed' }, 'error text collapses to a fixed value');
  assert.equal(D.parseAuthMessage({ origin: workerOrigin, data: null }, nonce, D.WORKER_BASE), null);
  // Username payloads lose angle brackets and control characters.
  for (const raw of [IMG, SCRIPT, BREAK, 'RUNE' + CONTROLS + 'X']) {
    const clean = D.cleanDiscordUsername(raw);
    assert.equal(/[<>]/.test(clean), false);
    assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(clean), false);
    assert.ok(clean.length <= 64);
  }
  assert.equal(D.cleanDiscordUsername('  <b>RUNE</b>  '), 'bRUNE/b');

});

test('Discord client popup flow redeems only the genuine nonce and sanitises the returned user', async () => {
  const listeners = [];
  let fetchCount = 0, opened = '';
  const auth = D.createDiscordAuth({
    clientId: '123456789012345678', workerBase: D.WORKER_BASE,
    openPopup: (url) => { opened = url; return { closed: false }; },
    addListener: (type, fn) => listeners.push(fn), removeListener: () => {},
    fetchFn: async () => {
      fetchCount++;
      return { ok: true, status: 200, json: async () => ({ ok: true, user: { id: '123456789012345678', username: IMG + CONTROLS + 'RUNE' }, token: 'a'.repeat(32) + '.' + 'b'.repeat(32) }) };
    },
    timeoutMs: 5000, pollMs: 0,
    setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {}
  });
  const pending = auth.signIn('https://game.example');
  const nonce = new URL(opened).searchParams.get('nonce');
  assert.match(nonce, /^[A-Za-z0-9_-]{16,64}$/);
  assert.equal(new URL(opened).searchParams.get('origin'), 'https://game.example');
  const source = { closed: false };
  const workerOrigin = D.workerOrigin(D.WORKER_BASE);
  const bad = [
    { origin: 'https://evil.example', source, data: { type: D.MSG_TYPE, nonce, ok: true, code: 'c'.repeat(40) } },
    { origin: workerOrigin, source, data: { type: D.MSG_TYPE, nonce: 'y'.repeat(24), ok: true, code: 'c'.repeat(40) } },
    { origin: workerOrigin, source: { other: true }, data: { type: D.MSG_TYPE, nonce, ok: true, code: 'c'.repeat(40) } },
    { origin: workerOrigin, source, data: { type: D.MSG_TYPE, nonce, ok: true, code: SCRIPT } },
    { origin: workerOrigin, source, data: { type: D.MSG_TYPE, nonce, ok: true, code: BREAK } }
  ];
  // Register the real popup as the event source by replacing the flow's popup handle is not possible;
  // synthetic events without a source are accepted by design when the harness cannot provide one.
  for (const ev of bad) listeners[0](ev);
  assert.equal(auth.isPending(), true, 'spoofed events did not settle the flow');
  assert.equal(fetchCount, 0);
  listeners[0]({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: true, code: 'c'.repeat(40) } });
  const result = await pending;
  assert.equal(result.ok, true);
  assert.equal(fetchCount, 1);
  assert.equal(/[<>]/.test(result.user.username), false);
  assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(result.user.username), false);
  assert.ok(result.user.username.includes('RUNE'));
});

test('Discord client source check ignores a same-origin message from another window', async () => {
  const listeners = [];
  const popup = { closed: false };
  let opened = '';
  const auth = D.createDiscordAuth({
    clientId: '123456789012345678', workerBase: D.WORKER_BASE,
    openPopup: (url) => { opened = url; return popup; }, addListener: (type, fn) => listeners.push(fn), removeListener: () => {},
    fetchFn: async () => { throw new Error('should not fetch'); },
    timeoutMs: 5000, pollMs: 0,
    setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {}
  });
  const p = auth.signIn('https://game.example');
  const nonce = new URL(opened).searchParams.get('nonce');
  // Wrong source is ignored even with a valid-looking origin/payload.
  listeners[0]({ origin: D.workerOrigin(D.WORKER_BASE), source: { closed: false }, data: { type: D.MSG_TYPE, nonce, ok: true, code: 'c'.repeat(40) } });
  assert.equal(auth.isPending(), true);
  // Settle it cleanly so no timer remains.
  listeners[0]({ origin: D.workerOrigin(D.WORKER_BASE), source: popup, data: { type: D.MSG_TYPE, nonce, ok: false, error: 'cancelled' } });
  assert.deepEqual(await p, { ok: false, error: 'cancelled' });
});

test('Worker strips angle brackets and control characters from run posts, stored rows and Discord names', async () => {
  const mod = await loadWorker();
  const T = mod.__test;
  for (const raw of [IMG, SCRIPT, 'RUNE' + CONTROLS + 'X', BREAK + SCRIPT, 'a'.repeat(500)]) {
    const clean = T.cleanRunName(raw);
    assert.equal(/[<>]/.test(clean), false, 'run name has no angle brackets: ' + raw.slice(0, 12));
    assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(clean), false, 'run name has no control characters');
    assert.ok(clean.length > 0 && clean.length <= 14);
  }
  assert.equal(T.cleanRunName('   '), 'VIKING');
  const cleanUser = T.cleanDiscordUsername(IMG + CONTROLS + 'RUNE');
  assert.equal(/[<>]/.test(cleanUser), false);
  assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(cleanUser), false);
  assert.ok(cleanUser.length <= 64);
  const run = T.sanitizeRun({
    id: 'xss-run-1', name: IMG, cls: '"><script>', cycle: '1<script>', diff: SCRIPT, score: '10<img src=x>',
    bosses: 3, party: [{ name: IMG, cls: 'bjorn', dmg: 10 }, { name: BREAK + SCRIPT, cls: 'sigrun', dmg: 20 }], at: Date.now()
  }, Date.now());
  assert.ok(run);
  assert.equal(/[<>]/.test(run.name), false);
  assert.equal(run.cls, 'bjorn');
  assert.equal(run.cycle, 1);
  assert.equal(run.diff, 'normal');
  assert.equal(run.score, 0);
  for (const m of run.party) {
    assert.equal(/[<>]/.test(m.name), false, 'party name has no angle brackets');
    assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(m.name), false);
  }
  const parsed = T.parseRunBody(JSON.stringify({ id: 'xss-run-2', name: SCRIPT, cls: 'halvar', cycle: 2, diff: 'hard', score: 99, bosses: 4, party: [{ name: IMG, cls: 'astrid', dmg: 5 }], at: Date.now() }), Date.now());
  assert.equal(parsed.error, undefined);
  assert.equal(/[<>]/.test(parsed.run.name), false);
  assert.equal(/[<>]/.test(parsed.run.party[0].name), false);
  // Legacy stored rows with hostile text are sanitised when read back.
  const stored = T.rowToRun({ id: 'xss-row-3', name: IMG, cls: 'bjorn', cycle: 1, diff: 'normal', score: 5, bosses: 1, party: JSON.stringify([{ name: BREAK + SCRIPT, cls: 'bjorn', dmg: 5 }]), at: Date.now() });
  assert.ok(stored);
  assert.equal(/[<>]/.test(stored.name), false);
  assert.equal(/[<>]/.test(stored.party[0].name), false);
});

test('Worker popup, result and error pages keep attacker text out of HTML and inline script', async () => {
  const mod = await loadWorker();
  const T = mod.__test;
  const origin = 'https://campbellohlsen.github.io';
  const validNonce = 'n'.repeat(24);
  const validCode = 'A'.repeat(40);

  const good = await T.popupResultPage(origin, { type: 'ironblood-discord-auth', ok: true, code: validCode, nonce: validNonce });
  assert.equal(good.status, 200);
  const goodCsp = good.headers.get('content-security-policy');
  assert.match(goodCsp, /script-src 'nonce-[A-Za-z0-9_-]+'/);
  assert.equal(/script-src[^;]*unsafe-inline/.test(goodCsp), false, 'scripts require the per-response nonce');
  assert.equal(good.headers.get('x-content-type-options'), 'nosniff');
  const goodPage = await good.text();
  assert.equal((goodPage.match(/<script\b/g) || []).length, 1, 'only the constant nonce script is present');
  assert.equal((goodPage.match(/<script\b[^>]*nonce="([^"]+)"/) || [])[1], /script-src 'nonce-([^']+)'/.exec(goodCsp)[1], 'script nonce matches CSP header');
  assert.ok(goodPage.includes('postMessage'));
  assert.ok(goodPage.includes(validNonce));
  assert.ok(goodPage.includes(validCode));
  assertInert(stripStatic(goodPage), 'valid popup page body');

  // Attack payloads in every popup field plus an extra field are dropped or rejected.
  const evilPayload = {
    type: SCRIPT, ok: true, code: '</script>' + IMG, nonce: '</script><svg onload=alert(1)>',
    error: '</p>' + SCRIPT, extra: IMG, evil: SCRIPT
  };
  const evil = await T.popupResultPage(origin, evilPayload);
  assert.equal(evil.status, 200);
  const evilPage = await evil.text();
  assert.equal((evilPage.match(/<script\b/g) || []).length, 1, 'attacker did not add a script tag');
  assert.equal((evilPage.match(/<\/script>/g) || []).length, 1, 'only the constant closing script tag exists');
  assert.equal(/onerror\s*=/i.test(evilPage), false);
  assert.equal(/alert\(1\)/.test(evilPage), false);
  assert.equal(/<svg|<img/i.test(evilPage), false, 'no attacker tag in the popup page');
  assert.equal(evilPage.includes('extra'), false, 'unknown payload fields dropped');
  assert.equal(evilPage.includes('evil'), false);
  assert.ok(evilPage.includes('"ok":false') && evilPage.includes('"error":"failed"'), 'payload collapses to a safe failure result');
  assert.equal(evilPage.includes('svg onload'), false);
  // popupResultPage only accepts allowlisted origins.
  for (const badOrigin of ['https://evil.example', origin + "'><script>alert(1)</script>", origin + '.evil.example']) {
    const res = await T.popupResultPage(badOrigin, { ok: true, code: validCode, nonce: validNonce });
    assert.equal(res.status, 400, 'origin rejected: ' + badOrigin);
    const body = await res.text();
    assert.equal(body.includes('postMessage'), false, 'error page never posts a message');
    assert.equal(body.includes('nonce-'), false, 'no CSP nonce leaks into a rejected page body');
    assertInert(stripStatic(body), 'bad origin error body');
    assert.equal(/script-src[^;]*unsafe-inline/.test(res.headers.get('content-security-policy')), false);
  }
  // Error pages escape their message and keep only the constant close script.
  const msg = '</p>' + IMG + SCRIPT + BREAK + CONTROLS;
  const err = T.authErrorPage(400, msg);
  assert.equal(err.status, 400);
  const errBody = await err.text();
  assert.equal((errBody.match(/<script\b/g) || []).length, 1);
  assert.ok(errBody.includes('&lt;/p&gt;&lt;img'), 'message is HTML-escaped');
  assertInert(stripStatic(errBody), 'auth error body');
  assert.equal(errBody.includes('postMessage'), false);
  assert.equal(/script-src[^;]*unsafe-inline/.test(err.headers.get('content-security-policy')), false);
  // sanitize the allowlist parser itself with non-string and hostile payloads.
  assert.deepEqual(T.cleanPopupPayload({ ok: true, code: validCode, nonce: validNonce, type: 'anything' }), { type: 'ironblood-discord-auth', ok: true, nonce: validNonce, code: validCode });
  assert.deepEqual(T.cleanPopupPayload({ ok: false, error: 'cancelled', nonce: validNonce, code: validCode }), { type: 'ironblood-discord-auth', ok: false, nonce: validNonce, error: 'cancelled' });
  assert.deepEqual(T.cleanPopupPayload(null), { type: 'ironblood-discord-auth', ok: false, error: 'failed' });
  assert.equal(T.cleanPopupNonce(SCRIPT), '');
  assert.equal(T.cleanPopupCode(IMG), '');
});

test('Worker Discord callback and session carry hostile profile names only as sanitised text', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const db = makeOAuthDb();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_CLIENT_ID: '123456789012345678', DISCORD_OAUTH2: 'test-oauth2-value' };
  const origin = 'https://campbellohlsen.github.io';
  const state = 's'.repeat(32);
  const nonce = 'n'.repeat(24);
  db.states.set(state, { state, verifier: 'v'.repeat(48), origin, nonce, expires_at: Date.now() + 60000 });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url) === 'https://discord.com/api/oauth2/token') return new Response(JSON.stringify({ access_token: 'test-token' }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(url) === 'https://discord.com/api/users/@me') return new Response(JSON.stringify({ id: '123456789012345678', username: '<img src=x onerror=alert(1)>\u0000RUNE\u2028', global_name: SCRIPT }), { status: 200, headers: { 'content-type': 'application/json' } });
    throw new Error('unexpected fetch');
  };
  try {
    const cb = await worker.fetch(new Request('https://presence.test/auth/discord/callback?code=auth-code-123&state=' + encodeURIComponent(state)), env);
    assert.equal(cb.status, 200);
    const page = await cb.text();
    assert.equal((page.match(/<script\b/g) || []).length, 1);
    assert.equal(/<img|onerror\s*=|alert\(1\)|<svg/i.test(page), false, 'Discord profile payload never reaches the page');
    assert.match(cb.headers.get('content-security-policy'), /script-src 'nonce-/);
    const loginCode = Array.from(db.codes.keys())[0];
    assert.ok(loginCode, 'login code stored');
    const stored = db.codes.get(loginCode);
    assert.equal(/[<>]/.test(stored.username), false);
    assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(stored.username), false);
    assert.ok(stored.username.includes('RUNE'));

    const sess = await worker.fetch(new Request('https://presence.test/auth/discord/session', {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8', origin }, body: JSON.stringify({ code: loginCode })
    }), env);
    assert.equal(sess.status, 200);
    const data = await sess.json();
    assert.equal(data.ok, true);
    assert.equal(/[<>]/.test(data.user.username), false, 'session user is sanitised');
    assert.equal(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(data.user.username), false);
    assert.ok(data.user.username.includes('RUNE'));
    // Bad callback states (including script payloads) return a clean error page.
    const badCb = await worker.fetch(new Request('https://presence.test/auth/discord/callback?code=x&state=' + encodeURIComponent('</script><script>alert(1)</script>')), env);
    assert.equal(badCb.status, 400);
    const badPage = await badCb.text();
    assert.equal(badPage.includes('postMessage'), false);
    assert.equal(/<script>alert|onerror\s*=/i.test(badPage), false);
    assert.equal((badPage.match(/<script\b/g) || []).length, 1);
    // Hostile start origins are rejected before any OAuth redirect.
    const badStart = await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent("https://evil.example'><script>alert(1)</script>") + '&nonce=' + nonce), env);
    assert.equal(badStart.status, 400);
    assert.equal(/<script>alert|onerror\s*=/i.test(await badStart.text()), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
