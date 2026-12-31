'use strict';

// Round-11 tests: Discord sign-in config, client flow, Worker OAuth2
// authorization-code + PKCE + state callbacks, save migration, name lock and
// sign-out.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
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
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const SAVE_OPTS = { upgradeIds: ['vigor'], classIds: ['bjorn'], difficultyIds: ['normal'] };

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
    remove(...cs) { for (const c of cs) set.delete(c); },
    contains(c) { return set.has(c); },
    toggle(c, on) { if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); } else if (on) set.add(c); else set.delete(c); }
  };
}

function makeEl(id, hidden) {
  return {
    id, value: '', readOnly: false, disabled: false, title: '', placeholder: '',
    classList: fakeClassList(!!hidden), attrs: {}, invalid: false,
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    focus() { this.focused = true; },
    blur() {},
    addEventListener() {}
  };
}

function makeOAuthD1() {
  const states = new Map(), codes = new Map(), log = [];
  function statement(sql, args) {
    return {
      bind(...values) { return statement(sql, values);     },
      async run() {
        if (/^CREATE (TABLE|INDEX)/.test(sql) || /^ALTER TABLE/.test(sql)) return {};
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
        if (sql === 'INSERT INTO discord_oauth_states (state, verifier, origin, nonce, expires_at) VALUES (?, ?, ?, ?, ?)') {
          states.set(args[0], { state: args[0], verifier: args[1], origin: args[2], nonce: args[3], expires_at: args[4] });
          return { meta: { changes: 1 } };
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
        if (sql === 'SELECT state, verifier, origin, nonce, expires_at FROM discord_oauth_states WHERE state = ?') {
          return states.get(args[0]) || null;
        }
        if (sql === 'SELECT code, discord_id, username, expires_at, origin FROM discord_login_codes WHERE code = ?') {
          return codes.get(args[0]) || null;
        }
        throw new Error('unexpected SQL: ' + sql);
      }
    };
  }
  return {
    states, codes, log,
    prepare(sql) { log.push(sql); return statement(sql, []); }
  };
}

let cachedWorker = null;
async function loadWorker() {
  if (cachedWorker) return cachedWorker;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-discord-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, workerSrc);
  try {
    cachedWorker = await import(pathToFileURL(file).href);
    return cachedWorker;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const DISCORD_ENV = {
  DISCORD_CLIENT_ID: '123456789012345678',
  DISCORD_OAUTH2: 'test-oauth2-secret-value'
};
const SESSION_TOKEN = 'c'.repeat(32) + '.' + 's'.repeat(32);

test('discord config is hidden by default, uses the approved wording and official logo colour', () => {
  assert.equal(D.CLIENT_ID, '1587314860222324758');
  assert.equal(D.isConfigured(), true);
  assert.equal(D.isConfigured(''), false);
  assert.equal(D.isConfigured('not-a-snowflake'), false);
  assert.equal(D.isConfigured(' 123456789012345678'), false);
  assert.equal(D.isConfigured('123456789012345678'), true);
  assert.equal(D.START_PATH, '/auth/discord/start');
  assert.equal(D.SESSION_PATH, '/auth/discord/session');
  assert.equal(D.WORKER_BASE, 'https://ironblood-presence-qga9kt.freebuff.site');

  const menu = html.slice(html.indexOf('<section class="screen" id="menu"'), html.indexOf('</section>', html.indexOf('<section class="screen" id="menu"')));
  const lobby = html.slice(html.indexOf('<section class="screen hidden" id="lobby"'), html.indexOf('</section>', html.indexOf('<section class="screen hidden" id="lobby"')));
  for (const [name, section, btnId, lockId, outId] of [
    ['menu', menu, 'menuDiscordBtn', 'menuDiscordLock', 'menuDiscordSignout'],
    ['lobby', lobby, 'lobbyDiscordBtn', 'lobbyDiscordLock', 'lobbyDiscordSignout']
  ]) {
    const row = section.slice(section.indexOf('name-row'), section.indexOf('</div>', section.indexOf('name-row')));
    assert.ok(row.indexOf('name-input') > 0 && row.indexOf('id="' + btnId + '"') > row.indexOf('name-input'), name + ' button sits beside the name field');
    assert.match(row, new RegExp('<button class="discord-btn hidden" id="' + btnId + '" type="button">'));
    assert.match(row, />Sign in with Discord<\/span>/);
    assert.match(row, /src="assets\/discord-logo\.svg" alt=""/);
    assert.match(section, new RegExp('id="' + lockId + '"[^>]*>[\\s\\S]*?NAME FROM DISCORD · LOCKED'));
    assert.match(section, new RegExp('id="' + outId + '"[^>]*>Sign out<\\/button>'));
    assert.match(section, /id=".+DiscordStatus" role="status" aria-live="polite"/);
  }
  const logo = fs.readFileSync(path.join(root, 'assets/discord-logo.svg'), 'utf8');
  assert.match(logo, /viewBox="0 0 127\.14 96\.36"/);
  assert.match(logo, /fill="#5865F2"/);
  assert.match(logo, /M107\.7,8\.07/);
  assert.match(css, /\.discord-btn/);
  assert.match(css, /\.name-input\.discord-locked-input/);
  assert.ok(html.indexOf('js/discord.js') > 0 && html.indexOf('js/discord.js') < html.indexOf('js/game.js'), 'discord client loads before the game');
  assert.match(fs.readFileSync(path.join(root, 'CREDITS.md'), 'utf8'), /assets\/discord-logo\.svg/);
  assert.equal(/DISCORD_OAUTH2|DISCORD_CLIENT_SECRET|client_secret|access_token/.test(fs.readFileSync(path.join(root, 'js/discord.js'), 'utf8')), false, 'no secret or Discord access token in the client');
});

test('discord OAuth source uses identify only, state, PKCE and no bot token', () => {
  assert.match(workerSrc, /const DISCORD_SCOPE = 'identify';/);
  assert.match(workerSrc, /code_challenge_method: 'S256'/);
  assert.match(workerSrc, /scope: DISCORD_SCOPE/);
  assert.match(workerSrc, /discord_oauth_states/);
  assert.match(workerSrc, /DISCORD_OAUTH2/);
  assert.equal(/DISCORD_CLIENT_SECRET/.test(workerSrc), false, 'Worker uses the DISCORD_OAUTH2 secret name');
  assert.equal(/DISCORD_BOT_TOKEN|bot_token|\bscope:\s*['"][^'"]*\bbot\b/i.test(workerSrc), false);
  assert.equal(/scope:.*identify.*\s/.test(''), false);
  assert.equal((workerSrc.match(/scope:/g) || []).length, 1, 'only one scope field in the Worker');
  assert.match(workerSrc, /\/users\/@me/);
  assert.match(workerSrc, /\/api\/oauth2\/token/);
  assert.match(workerSrc, /\/api\/oauth2\/authorize/);
});

test('discord save version 4 keeps the verified id beside the name and migrates older saves', () => {
  assert.equal(Core.SAVE_VERSION, 4);
  const old = Core.parseSave(JSON.stringify({ version: 3, name: 'RUNE', class: 'sigrun', highestBoss: 3 }), SAVE_OPTS);
  assert.equal(old.name, 'RUNE');
  assert.equal(old.discordId, '');
  assert.equal(old.nameRejected, false);
  const linked = Core.parseSave(JSON.stringify({ version: 4, name: 'RAGNAR', discordId: '123456789012345678' }), SAVE_OPTS);
  assert.equal(linked.discordId, '123456789012345678');
  assert.equal(linked.name, 'RAGNAR');
  const legacy = Core.parseSave(JSON.stringify({ name: 'FREYA' }), SAVE_OPTS);
  assert.equal(legacy.discordId, '');
  for (const bad of ['', 'abc', '123 456', '<script>', 'x'.repeat(40), 123456789012345678, null]) {
    const out = Core.parseSave(JSON.stringify({ name: 'RAGNAR', discordId: bad }), SAVE_OPTS);
    assert.equal(out.discordId, '', 'discarded malformed discordId: ' + String(bad));
  }
  assert.equal(Core.parseSaveState(JSON.stringify({ name: 'RAGNAR', discordId: 42 }), SAVE_OPTS).damaged, true, 'wrong type is damaged');
  const rejected = Core.parseSave(JSON.stringify({ name: 'BLOCKED', discordId: '123456789012345678' }), Object.assign({}, SAVE_OPTS, { nameAllowed: () => false }));
  assert.equal(rejected.nameRejected, true);
  assert.equal(rejected.discordId, '', 'a rejected name cannot stay locked to a Discord id');
  assert.equal(Core.parseSaveState(JSON.stringify({ version: 5, name: 'RUNE', discordId: '123456789012345678' }), SAVE_OPTS).future, true);
  assert.equal(Core.cleanDiscordId('123456789012345678'), '123456789012345678');
  assert.equal(Core.cleanDiscordId(123), '');

  // applyParsedSave copies the field into the live save next to the name.
  const ctx = {};
  vm.runInNewContext(functionSource('defaultSave') + '\n' + functionSource('applyParsedSave') + '\nglobalThis.out = defaultSave(); globalThis.applyParsedSave(out, ' + JSON.stringify(linked) + '); globalThis.result = out;', ctx);
  assert.equal(ctx.result.name, 'RAGNAR');
  assert.equal(ctx.result.discordId, '123456789012345678');
});

test('discord client builds the start URL, checks origin/nonce and redeems one-time codes', async () => {
  const nonce = 'n'.repeat(24);
  const origin = 'https://campbellohlsen.github.io';
  const url = D.startUrl(D.WORKER_BASE, origin, nonce);
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, new URL(D.WORKER_BASE).origin + '/auth/discord/start');
  assert.equal(parsed.searchParams.get('origin'), origin);
  assert.equal(parsed.searchParams.get('nonce'), nonce);
  assert.equal(D.startUrl(D.WORKER_BASE, 'not-an-origin', nonce), '');
  assert.equal(D.startUrl(D.WORKER_BASE, origin, 'short'), '');
  assert.equal(D.startUrl('not a url', origin, nonce), '');
  assert.equal(D.workerOrigin(D.WORKER_BASE), new URL(D.WORKER_BASE).origin);

  const workerOrigin = new URL(D.WORKER_BASE).origin;
  const good = { origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: true, code: 'c'.repeat(40) } };
  assert.deepEqual(D.parseAuthMessage(good, nonce, D.WORKER_BASE), { ok: true, code: 'c'.repeat(40) });
  assert.equal(D.parseAuthMessage(Object.assign({}, good, { origin: 'https://evil.example' }), nonce, D.WORKER_BASE), null);
  assert.equal(D.parseAuthMessage({ origin: workerOrigin, data: Object.assign({}, good.data, { nonce: 'x'.repeat(24) }) }, nonce, D.WORKER_BASE), null);
  assert.equal(D.parseAuthMessage({ origin: workerOrigin, data: Object.assign({}, good.data, { type: 'other' }) }, nonce, D.WORKER_BASE), null);
  assert.equal(D.parseAuthMessage({ origin: workerOrigin, data: Object.assign({}, good.data, { code: 'bad code' }) }, nonce, D.WORKER_BASE), null);
  assert.deepEqual(D.parseAuthMessage({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: false, error: 'cancelled' } }, nonce, D.WORKER_BASE), { ok: false, error: 'cancelled' });
  assert.deepEqual(D.parseAuthMessage({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: false, error: 'weird' } }, nonce, D.WORKER_BASE), { ok: false, error: 'failed' });

  const calls = [];
  const fakeFetch = async (u, init) => {
    calls.push({ url: u, init });
    return { ok: true, json: async () => ({ ok: true, user: { id: '123456789012345678', username: 'ragnar' }, token: SESSION_TOKEN }) };
  };
  const user = await D.redeemCode(D.WORKER_BASE, 'c'.repeat(40), fakeFetch);
  assert.deepEqual(user, { id: '123456789012345678', username: 'ragnar', token: SESSION_TOKEN });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, D.WORKER_BASE + '/auth/discord/session');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'text/plain;charset=UTF-8');
  assert.deepEqual(JSON.parse(calls[0].init.body), { code: 'c'.repeat(40) });
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(await D.redeemCode(D.WORKER_BASE, 'bad code', fakeFetch), null);
  assert.equal(await D.redeemCode(D.WORKER_BASE, 'c'.repeat(40), async () => ({ ok: false, status: 400 })), null);
  assert.equal(await D.redeemCode(D.WORKER_BASE, 'c'.repeat(40), async () => ({ ok: true, json: async () => ({ ok: true, user: { id: 'abc', username: 'ragnar' }, token: SESSION_TOKEN }) })), null);
  assert.equal(await D.redeemCode(D.WORKER_BASE, 'c'.repeat(40), async () => ({ ok: true, json: async () => ({ ok: true, user: { id: '123', username: '  ' }, token: SESSION_TOKEN }) })), null);
  assert.equal(await D.redeemCode(D.WORKER_BASE, 'c'.repeat(40), async () => ({ ok: true, json: async () => ({ ok: true, user: { id: '123', username: 'ragnar' } }) })), null, 'missing session token is refused');
  assert.equal(await D.redeemCode(D.WORKER_BASE, 'c'.repeat(40), async () => { throw new Error('down'); }), null);
});

test('discord client popup flow waits for matching nonce, redeems the code and handles failures', async () => {
  const origin = 'https://campbellohlsen.github.io';
  const workerOrigin = new URL(D.WORKER_BASE).origin;
  const listeners = [];
  const addListener = (type, fn) => { if (type === 'message') listeners.push(fn); };
  const removeListener = (type, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
  let opened = null;
  const popup = { closed: false };
  const openPopup = (url) => { opened = url; return popup; };
  let fetchCount = 0;
  const fetchFn = async () => { fetchCount++; return { ok: true, json: async () => ({ ok: true, user: { id: '123456789012345678', username: 'ragnar' }, token: SESSION_TOKEN }) }; };

  const disabled = D.createDiscordAuth({ clientId: '', openPopup });
  assert.deepEqual(await disabled.signIn(origin), { ok: false, error: 'disabled' });
  assert.equal(opened, null, 'no popup when no client id is configured');

  const blocked = D.createDiscordAuth({ clientId: '123456789012345678', openPopup: () => null });
  assert.deepEqual(await blocked.signIn(origin), { ok: false, error: 'popup_blocked' });
  assert.equal(listeners.length, 0);

  const auth = D.createDiscordAuth({
    clientId: '123456789012345678', workerBase: D.WORKER_BASE, openPopup, addListener, removeListener,
    fetchFn, timeoutMs: 500, pollMs: 0
  });
  const pending = auth.signIn(origin);
  assert.ok(opened && opened.indexOf(D.START_PATH + '?') > 0);
  const nonce = new URL(opened).searchParams.get('nonce');
  assert.match(nonce, /^[A-Za-z0-9_-]{16,64}$/);
  assert.equal(listeners.length, 1);
  // A message from the wrong origin or with the wrong nonce is ignored.
  listeners[0]({ origin: 'https://evil.example', data: { type: D.MSG_TYPE, nonce, ok: true, code: 'c'.repeat(40) } });
  listeners[0]({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce: 'x'.repeat(24), ok: true, code: 'c'.repeat(40) } });
  assert.equal(fetchCount, 0);
  listeners[0]({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: true, code: 'c'.repeat(40) } });
  assert.deepEqual(await pending, { ok: true, user: { id: '123456789012345678', username: 'ragnar', token: SESSION_TOKEN } });
  assert.equal(fetchCount, 1);
  assert.equal(listeners.length, 0, 'listener removed after success');
  assert.equal(auth.isPending(), false);

  // Discord cancel reply is passed through as cancelled.
  let opened2 = null;
  const auth2 = D.createDiscordAuth({
    clientId: '123456789012345678', workerBase: D.WORKER_BASE, openPopup: (u) => { opened2 = u; return { closed: false }; },
    addListener, removeListener, fetchFn, timeoutMs: 500, pollMs: 0
  });
  const p2 = auth2.signIn(origin);
  const nonce2 = new URL(opened2).searchParams.get('nonce');
  listeners[0]({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce: nonce2, ok: false, error: 'cancelled' } });
  assert.deepEqual(await p2, { ok: false, error: 'cancelled' });
  assert.equal(fetchCount, 1, 'cancelled sign-in makes no code exchange');

  // A timeout clears the pending sign-in without inventing a user.
  const auth3 = D.createDiscordAuth({
    clientId: '123456789012345678', workerBase: D.WORKER_BASE, openPopup: () => ({ closed: false }),
    addListener, removeListener, fetchFn, timeoutMs: 15, pollMs: 0
  });
  assert.deepEqual(await auth3.signIn(origin), { ok: false, error: 'timeout' });
  assert.equal(auth3.isPending(), false);

  // A failed code exchange ends with "failed", never a fake name.
  const auth4 = D.createDiscordAuth({
    clientId: '123456789012345678', workerBase: D.WORKER_BASE, openPopup: (u) => { opened2 = u; return { closed: false }; },
    addListener, removeListener, fetchFn: async () => ({ ok: false, status: 400 }), timeoutMs: 500, pollMs: 0
  });
  const p4 = auth4.signIn(origin);
  const nonce4 = new URL(opened2).searchParams.get('nonce');
  listeners[0]({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce: nonce4, ok: true, code: 'd'.repeat(40) } });
  assert.deepEqual(await p4, { ok: false, error: 'failed' });
});

test('discord worker OAuth start, callback and session use state, PKCE, identify only and one-time codes', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeOAuthD1();
  const env = Object.assign({ PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000 }, DISCORD_ENV);
  const origin = 'https://campbellohlsen.github.io';
  const nonce = 'n'.repeat(24);

  // Disabled until both Worker secrets exist.
  for (const missing of [{ PRESENCE_DB: db }, { PRESENCE_DB: db, DISCORD_CLIENT_ID: DISCORD_ENV.DISCORD_CLIENT_ID }, { PRESENCE_DB: db, DISCORD_OAUTH2: DISCORD_ENV.DISCORD_OAUTH2 }, { PRESENCE_DB: db, DISCORD_CLIENT_ID: 'nope', DISCORD_OAUTH2: 'x' }, { PRESENCE_DB: db, DISCORD_CLIENT_ID: DISCORD_ENV.DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET: 'wrong-name' }]) {
    const res = await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent(origin) + '&nonce=' + nonce), missing);
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'discord_disabled');
  }
  assert.equal(T.discordConfigured({}), false);
  assert.equal(T.discordConfigured(DISCORD_ENV), true);
  assert.equal(T.DISCORD_SCOPE, 'identify');

  const start = await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent(origin) + '&nonce=' + nonce), env);
  assert.equal(start.status, 302);
  const loc = new URL(start.headers.get('location'));
  assert.equal(loc.origin + loc.pathname, 'https://discord.com/api/oauth2/authorize');
  assert.equal(loc.searchParams.get('client_id'), DISCORD_ENV.DISCORD_CLIENT_ID);
  assert.equal(loc.searchParams.get('redirect_uri'), 'https://presence.test/auth/discord/callback');
  assert.equal(loc.searchParams.get('response_type'), 'code');
  assert.equal(loc.searchParams.get('scope'), 'identify');
  assert.equal(loc.searchParams.get('code_challenge_method'), 'S256');
  assert.match(loc.searchParams.get('state'), /^[A-Za-z0-9_-]{32,128}$/);
  assert.match(loc.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
  assert.equal(loc.searchParams.has('client_secret'), false, 'client secret never goes to Discord in the browser URL');
  const state = loc.searchParams.get('state');
  const row = db.states.get(state);
  assert.ok(row, 'state stored for one callback');
  assert.equal(row.origin, origin);
  assert.equal(row.nonce, nonce);
  assert.equal(await T.pkceChallenge(row.verifier), loc.searchParams.get('code_challenge'), 'S256 challenge matches stored verifier');
  assert.notEqual(row.verifier, loc.searchParams.get('code_challenge'));
  assert.ok(row.expires_at > Date.now());

  // Bad start inputs and methods.
  assert.equal((await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=https://evil.example&nonce=' + nonce), env)).status, 400);
  assert.equal((await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent(origin) + '&nonce=bad'), env)).status, 400);
  assert.equal((await worker.fetch(new Request('https://presence.test/auth/discord/start', { method: 'POST' }), env)).status, 405);

  const fetchCalls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    fetchCalls.push({ url: String(url), init: init || {} });
    if (String(url) === 'https://discord.com/api/oauth2/token') {
      return new Response(JSON.stringify({ access_token: 'test-access-token', token_type: 'Bearer', scope: 'identify' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (String(url) === 'https://discord.com/api/users/@me') {
      return new Response(JSON.stringify({ id: '123456789012345678', username: 'ragnar', global_name: 'Ragnar' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('unexpected fetch: ' + url);
  };
  try {
    const cb = await worker.fetch(new Request('https://presence.test/auth/discord/callback?code=auth-code-123&state=' + encodeURIComponent(state)), env);
    assert.equal(cb.status, 200);
    assert.match(cb.headers.get('content-type'), /text\/html/);
    assert.equal(cb.headers.get('cache-control'), 'no-store');
    const page = await cb.text();
    assert.ok(page.indexOf('postMessage') > 0);
    assert.ok(page.indexOf(JSON.stringify(origin)) > 0);
    assert.ok(page.indexOf(nonce) > 0);
    assert.equal(page.indexOf('test-access-token'), -1, 'access token never reaches the browser page');
    assert.equal(page.indexOf(DISCORD_ENV.DISCORD_OAUTH2), -1, 'client secret never reaches the browser page');
    assert.equal(db.states.has(state), false, 'state is one-time and deleted');
    assert.equal(db.codes.size, 1);
    const loginCode = Array.from(db.codes.keys())[0];
    assert.match(loginCode, /^[A-Za-z0-9_-]{32,128}$/);
    assert.ok(page.indexOf(loginCode) > 0, 'popup page carries the one-time login code');

    // Token request uses the exact code, redirect URI and PKCE verifier.
    assert.equal(fetchCalls.length, 2);
    const tokenCall = fetchCalls[0];
    assert.equal(tokenCall.url, 'https://discord.com/api/oauth2/token');
    assert.equal(tokenCall.init.method, 'POST');
    const tokenBody = new URLSearchParams(tokenCall.init.body);
    assert.equal(tokenBody.get('grant_type'), 'authorization_code');
    assert.equal(tokenBody.get('code'), 'auth-code-123');
    assert.equal(tokenBody.get('client_id'), DISCORD_ENV.DISCORD_CLIENT_ID);
    assert.equal(tokenBody.get('client_secret'), DISCORD_ENV.DISCORD_OAUTH2);
    assert.equal(tokenBody.get('redirect_uri'), 'https://presence.test/auth/discord/callback');
    assert.equal(tokenBody.get('code_verifier'), row.verifier);
    assert.equal(tokenBody.has('scope'), false, 'token exchange does not add scopes');
    const profileCall = fetchCalls[1];
    assert.equal(profileCall.url, 'https://discord.com/api/users/@me');
    assert.equal(profileCall.init.headers.authorization, 'Bearer test-access-token');
    assert.ok(profileCall.init.headers['user-agent']);

    // Replaying the same state or code fails and never signs in again.
    const replayCb = await worker.fetch(new Request('https://presence.test/auth/discord/callback?code=auth-code-123&state=' + encodeURIComponent(state)), env);
    assert.equal(replayCb.status, 400);
    assert.equal((await replayCb.text()).indexOf('postMessage'), -1);
    const exchange = await worker.fetch(new Request('https://presence.test/auth/discord/session', {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8', origin }, body: JSON.stringify({ code: loginCode })
    }), env);
    assert.equal(exchange.status, 200);
    const exchanged = await exchange.json();
    assert.equal(exchanged.ok, true);
    assert.deepEqual(exchanged.user, { id: '123456789012345678', username: 'ragnar' });
    assert.match(exchanged.token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    assert.equal(exchanged.token.indexOf('test-oauth2-secret-value'), -1, 'secret never appears in the session token');
    const verified = await T.verifyDiscordSession(env, exchanged.token, Date.now());
    assert.deepEqual(verified, { id: '123456789012345678', username: 'ragnar' });
    assert.equal(await T.verifyDiscordSession(env, exchanged.token + 'x', Date.now()), null);
    assert.equal(await T.verifyDiscordSession(env, exchanged.token, Date.now() + T.DISCORD_SESSION_TTL_MS + 1), null);
    assert.equal(await T.verifyDiscordSession({ PRESENCE_DB: db, DISCORD_OAUTH2: 'wrong-secret' }, exchanged.token, Date.now()), null, 'a token signed with another secret is refused');
    assert.equal(JSON.stringify(exchanged).indexOf('test-access-token'), -1, 'no Discord access token in session reply');
    const again = await worker.fetch(new Request('https://presence.test/auth/discord/session', {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8', origin }, body: JSON.stringify({ code: loginCode })
    }), env);
    assert.equal(again.status, 400);
    assert.equal((await again.json()).error, 'invalid_code');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('discord worker consumes concurrent callbacks and logins exactly once', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const db = makeOAuthD1();
  const env = Object.assign({ PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000 }, DISCORD_ENV);
  const origin = 'https://campbellohlsen.github.io';
  const nonce = 'q'.repeat(24);
  const start = await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent(origin) + '&nonce=' + nonce), env);
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const originalFetch = globalThis.fetch;
  let tokenCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url) === 'https://discord.com/api/oauth2/token') {
      tokenCalls++;
      return new Response(JSON.stringify({ access_token: 'test-access-token', token_type: 'Bearer', scope: 'identify' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (String(url) === 'https://discord.com/api/users/@me') {
      return new Response(JSON.stringify({ id: '123456789012345678', username: 'ragnar' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('unexpected fetch: ' + url);
  };
  try {
    const callback = () => worker.fetch(new Request('https://presence.test/auth/discord/callback?code=auth-code-123&state=' + encodeURIComponent(state)), env);
    const callbacks = await Promise.all([callback(), callback()]);
    assert.deepEqual(callbacks.map(r => r.status).sort(), [200, 400], 'one concurrent callback wins, one is refused');
    assert.equal(tokenCalls, 1, 'Discord token endpoint is called once for a reused state');
    assert.equal(db.states.size, 0);
    assert.equal(db.codes.size, 1);
    const loginCode = Array.from(db.codes.keys())[0];
    const redeem = () => worker.fetch(new Request('https://presence.test/auth/discord/session', {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8', origin }, body: JSON.stringify({ code: loginCode })
    }), env);
    const exchanges = await Promise.all([redeem(), redeem()]);
    assert.deepEqual(exchanges.map(r => r.status).sort(), [200, 400], 'one concurrent login redeem wins, one is refused');
    const refused = exchanges.find(r => r.status === 400);
    assert.equal((await refused.json()).error, 'invalid_code');
    const accepted = exchanges.find(r => r.status === 200);
    assert.equal((await accepted.json()).ok, true);
    assert.equal(db.codes.size, 0, 'the login code is consumed once');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('discord worker callback and session reject errors, expired records and bad requests', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeOAuthD1();
  const env = Object.assign({ PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000 }, DISCORD_ENV);
  const origin = 'https://campbellohlsen.github.io';
  const nonce = 'n'.repeat(24);
  const startState = async () => {
    const res = await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent(origin) + '&nonce=' + nonce), env);
    return new URL(res.headers.get('location')).searchParams.get('state');
  };
  const cbGet = async (state, extra) => worker.fetch(new Request('https://presence.test/auth/discord/callback?state=' + encodeURIComponent(state) + (extra || '')), env);

  // Invalid/missing state.
  for (const bad of ['', 'short', 'z'.repeat(40)]) {
    const res = await cbGet(bad, '&code=abc');
    assert.equal(res.status, 400);
    assert.equal((await res.text()).indexOf('postMessage'), -1);
  }
  assert.equal((await worker.fetch(new Request('https://presence.test/auth/discord/callback?state=' + 'z'.repeat(40), { method: 'POST' }), env)).status, 405);
  assert.equal((await worker.fetch(new Request('https://presence.test/auth/discord/callback?state=' + 'z'.repeat(40)), { PRESENCE_DB: db })).status, 503);

  // User cancels at Discord: state is consumed and opener gets a safe cancel.
  const cancelState = await startState();
  const cancel = await cbGet(cancelState, '&error=access_denied');
  assert.equal(cancel.status, 200);
  const cancelText = await cancel.text();
  assert.ok(cancelText.indexOf('"error":"cancelled"') > 0);
  assert.ok(cancelText.indexOf(nonce) > 0);
  assert.equal(db.states.has(cancelState), false);
  const otherErrorState = await startState();
  const otherError = await (await cbGet(otherErrorState, '&error=server_error')).text();
  assert.ok(otherError.indexOf('"error":"failed"') > 0);

  // Expired state cannot be used.
  const expiredState = 'e'.repeat(40);
  db.states.set(expiredState, { state: expiredState, verifier: 'v'.repeat(40), origin, nonce, expires_at: Date.now() - 1000 });
  assert.equal((await cbGet(expiredState, '&code=abc')).status, 400);

  // Token/profile failures return a failed popup and store no login code.
  const fails = [
    async () => { throw new Error('network down'); },
    async () => new Response('{"error":"invalid_grant"}', { status: 400 }),
    async (url) => String(url).indexOf('/oauth2/token') > 0
      ? new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 })
      : new Response('{"error":"bad"}', { status: 401 }),
    async (url) => String(url).indexOf('/oauth2/token') > 0
      ? new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 })
      : new Response(JSON.stringify({ id: 'not-numeric', username: 'ragnar' }), { status: 200 }),
    async (url) => String(url).indexOf('/oauth2/token') > 0
      ? new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 })
      : new Response(JSON.stringify({ id: '123456789012345678', username: '   ' }), { status: 200 })
  ];
  const originalFetch = globalThis.fetch;
  try {
    for (let i = 0; i < fails.length; i++) {
      globalThis.fetch = fails[i];
      const st = await startState();
      const res = await cbGet(st, '&code=code-' + i);
      assert.equal(res.status, 200);
      const txt = await res.text();
      assert.ok(txt.indexOf('"ok":false') > 0, 'failure case ' + i);
      assert.ok(txt.indexOf('"error":"failed"') > 0, 'failure case ' + i);
      assert.equal(JSON.stringify(Array.from(db.codes.values())).indexOf('tok'), -1);
    }
    // Missing code is a failed popup, not a token request.
    globalThis.fetch = async () => { throw new Error('must not fetch without a code'); };
    const noCodeState = await startState();
    const noCode = await (await cbGet(noCodeState)).text();
    assert.ok(noCode.indexOf('"error":"failed"') > 0);
    assert.equal(db.codes.size, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Session exchange input checks.
  const session = async (method, body, originHeader, targetEnv) => {
    const headers = { 'content-type': 'text/plain;charset=UTF-8' };
    if (originHeader !== null) headers.origin = originHeader === undefined ? origin : originHeader;
    const init = { method, headers };
    if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const res = await worker.fetch(new Request('https://presence.test/auth/discord/session', init), targetEnv || env);
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  assert.equal((await session('GET', undefined)).status, 405);
  assert.equal((await session('POST', { code: 'c'.repeat(40) }, 'https://evil.example')).status, 403);
  assert.equal((await session('POST', { code: 'c'.repeat(40) }, null)).data.error, 'origin_not_allowed');
  assert.equal((await session('POST', { code: 'c'.repeat(40) }, undefined, { PRESENCE_DB: db })).status, 503);
  assert.equal((await session('POST', '{', origin)).data.error, 'bad_json');
  assert.equal((await session('POST', { code: 'short' }, origin)).data.error, 'bad_code');
  assert.equal(T.DISCORD_BODY_MAX, 512);
  assert.equal((await session('POST', 'x'.repeat(T.DISCORD_BODY_MAX + 1), origin)).status, 413);
  assert.equal((await session('POST', { code: 'c'.repeat(40) }, origin)).data.error, 'invalid_code');
  const expiredCode = 'c'.repeat(40);
  db.codes.set(expiredCode, { code: expiredCode, discord_id: '123456789012345678', username: 'ragnar', expires_at: Date.now() - 1000 });
  assert.equal((await session('POST', { code: expiredCode }, origin)).status, 400);
  assert.equal((await session('POST', {}, origin)).data.error, 'bad_code');
  assert.equal((await session('POST', 'null', origin)).data.error, 'bad_code');
  assert.equal(T.cleanDiscordUsername('  <b>RAGNAR</b>  '), 'bRAGNAR/b');
  assert.equal(T.cleanDiscordUsername(null), '');
  assert.equal(T.parseDiscordSessionBody('x'.repeat(600)).error, 'too_large');
  assert.equal(T.parseDiscordSessionBody(42).error, 'bad_body');
});

test('discord sign-in fills and locks both name fields, survives reload, and sign-out unlocks free entry', () => {
  const menuNameEl = makeEl('menuName'), lobbyNameEl = makeEl('lobbyName');
  const menuDiscordBtn = makeEl('menuDiscordBtn', true), lobbyDiscordBtn = makeEl('lobbyDiscordBtn', true);
  const menuDiscordLock = makeEl('menuDiscordLock', true), lobbyDiscordLock = makeEl('lobbyDiscordLock', true);
  const menuDiscordStatus = makeEl('menuDiscordStatus'), lobbyDiscordStatus = makeEl('lobbyDiscordStatus');
  const menuEl = makeEl('menu');
  const save = { name: '', discordId: '', class: 'bjorn' };
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { if (failStore) throw new Error('quota'); store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };
  let configured = true;
  let failStore = false;
  let writes = 0;
  const appliedNames = [];
  const statuses = [];
  const env = {
    Core, save, menuEl, menuNameEl, lobbyNameEl, localStorage,
    DISCORD_TOKEN_RE: /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
    DISCORD_SESSION_KEY: 'ironblood.discord.session',
    NAME_FIELDS: [menuNameEl, lobbyNameEl],
    DISCORD_SIGNIN_BTNS: [menuDiscordBtn, lobbyDiscordBtn],
    DISCORD_LOCK_ELS: [menuDiscordLock, lobbyDiscordLock],
    DISCORD_STATUS_ELS: [menuDiscordStatus, lobbyDiscordStatus],
    IB: { DiscordAuth: { isConfigured: () => configured } },
    cleanPlayerName: Core.cleanPlayerName,
    nameAllowed: (n) => String(n).toUpperCase().indexOf('BAD') === -1,
    nameMustPick: true,
    document: { activeElement: null },
    defaultPlayerName: () => 'BJORN',
    getLocalPlayer: () => ({ isLocal: true, slot: 0, classId: 'bjorn' }),
    applyLocalName: (lp, nm) => appliedNames.push(nm),
    setNameError: (el, on) => { el.invalid = !!on; },
    syncNameFields: (nm, el) => { for (const f of [menuNameEl, lobbyNameEl]) if (f !== el) f.value = nm; },
    syncNameInputs: () => { for (const f of env.NAME_FIELDS) f.value = save.name || ''; },
    writeSave: () => { writes++; },
    setDiscordStatus: (text, kind) => statuses.push({ text, kind }),
    submitPendingEndRun: () => false
  };
  const ctx = loadFns([
    'defaultSave', 'applyParsedSave', 'discordLocked', 'discordDisplayName', 'discordConfigured',
    'syncDiscordButton', 'syncDiscordField', 'syncDiscordUi', 'validDiscordUser', 'applyLinkedNameLocal',
    'writeDiscordToken', 'readDiscordToken', 'discordTokenFresh', 'writeStoredPendingRun',
    'applyDiscordSignIn', 'signOutDiscord', 'nameDraftAllowed', 'checkNameInput',
    'setSavedName', 'flushPendingNameSave'
  ], env);

  // Before sign-in, the button follows the config only.
  ctx.syncDiscordUi();
  assert.equal(menuDiscordBtn.classList.contains('hidden'), false);
  assert.equal(lobbyDiscordBtn.classList.contains('hidden'), false);
  assert.equal(menuDiscordLock.classList.contains('hidden'), true);
  assert.equal(menuNameEl.readOnly, false);
  assert.equal(ctx.setSavedName('RUNE', menuNameEl), true);
  assert.equal(save.name, 'RUNE');

  // Sign-in fills the username and locks both fields and both screens.
  const firstToken = SESSION_TOKEN;
  assert.equal(ctx.applyDiscordSignIn({ id: '123456789012345678', username: 'ragnar', token: firstToken }), true);
  assert.equal(save.name, 'ragnar');
  assert.equal(save.discordId, '123456789012345678');
  assert.equal(store.get('ironblood.discord.session'), firstToken, 'posting token is stored for the signed-in session');
  assert.equal(writes, 2);
  assert.deepEqual(appliedNames, ['RUNE', 'ragnar']);
  assert.equal(menuNameEl.value, 'ragnar');
  assert.equal(lobbyNameEl.value, 'ragnar');
  for (const field of [menuNameEl, lobbyNameEl]) {
    assert.equal(field.readOnly, true);
    assert.equal(field.getAttribute('aria-readonly'), 'true');
    assert.equal(field.classList.contains('discord-locked-input'), true);
  }
  for (const btn of [menuDiscordBtn, lobbyDiscordBtn]) assert.equal(btn.classList.contains('hidden'), true);
  for (const lock of [menuDiscordLock, lobbyDiscordLock]) assert.equal(lock.classList.contains('hidden'), false);
  assert.equal(menuEl.classList.contains('discord-locked-state'), true);
  assert.equal(ctx.discordLocked(), true);

  // A locked field cannot be edited or bypassed through the save path.
  const writesBefore = writes;
  menuNameEl.value = 'CHEAT';
  assert.equal(ctx.checkNameInput(menuNameEl), true, 'typing checks never flag a locked Discord name');
  assert.equal(ctx.setSavedName('CHEAT', menuNameEl), false);
  assert.equal(save.name, 'ragnar');
  assert.equal(writes, writesBefore);
  assert.equal(menuNameEl.value, 'ragnar', 'field is restored to the locked Discord name');
  env.document.activeElement = lobbyNameEl;
  lobbyNameEl.value = 'SNEAK';
  assert.equal(ctx.flushPendingNameSave(), false);
  assert.equal(save.name, 'ragnar');

  // Reloading a v4 save with a verified id comes back locked.
  const reloaded = Core.parseSave(JSON.stringify({ version: 4, name: 'ragnar', discordId: '123456789012345678' }), SAVE_OPTS);
  assert.equal(reloaded.discordId, '123456789012345678');
  const fresh = ctx.defaultSave();
  ctx.applyParsedSave(fresh, reloaded);
  save.name = fresh.name; save.discordId = fresh.discordId;
  menuNameEl.readOnly = false; lobbyNameEl.readOnly = false; menuDiscordLock.classList.add('hidden');
  ctx.syncDiscordUi();
  assert.equal(menuNameEl.readOnly, true);
  assert.equal(lobbyNameEl.readOnly, true);
  assert.equal(menuDiscordLock.classList.contains('hidden'), false);

  // Sign-out clears the linked id, unlocks the field and returns to free entry.
  while (statuses.length) statuses.pop();
  assert.equal(ctx.signOutDiscord(), true);
  assert.equal(save.discordId, '');
  assert.equal(store.has('ironblood.discord.session'), false, 'sign-out removes the posting token');
  assert.equal(save.name, 'ragnar', 'the current name stays as a starting point for free entry');
  assert.equal(menuNameEl.readOnly, false);
  assert.equal(lobbyNameEl.readOnly, false);
  assert.equal(menuDiscordLock.classList.contains('hidden'), true);
  assert.equal(menuDiscordBtn.classList.contains('hidden'), false);
  assert.equal(menuNameEl.classList.contains('discord-locked-input'), false);
  assert.equal(statuses[statuses.length - 1].kind, 'ok');
  assert.equal(ctx.setSavedName('FREYA', menuNameEl), true);
  assert.equal(save.name, 'FREYA');
  assert.equal(save.discordId, '');
  assert.equal(ctx.signOutDiscord(), false, 'second sign-out does nothing');

  // A Discord username that fails the game filter is refused, not locked in.
  save.name = ''; save.discordId = '';
  const beforeBad = writes;
  assert.equal(ctx.applyDiscordSignIn({ id: '987654321098765432', username: 'BADNAME', token: SESSION_TOKEN }), false);
  assert.equal(save.discordId, '');
  assert.equal(save.name, '');
  assert.equal(writes, beforeBad);
  assert.equal(ctx.applyDiscordSignIn({ id: 'not-numeric', username: 'FREYA', token: SESSION_TOKEN }), false);
  assert.equal(ctx.applyDiscordSignIn({ id: '123456789012345678', username: 'ragnar' }), false, 'no session token means no lock');

  // A session that cannot be stored is refused: no locked name and no half sign-in.
  save.name = 'FREYA';
  failStore = true;
  const beforeStoreFail = writes;
  assert.equal(ctx.applyDiscordSignIn({ id: '123456789012345678', username: 'ragnar', token: SESSION_TOKEN }), false);
  assert.equal(save.discordId, '');
  assert.equal(save.name, 'FREYA', 'name stays as the player left it when the session cannot be saved');
  assert.equal(store.has('ironblood.discord.session'), false);
  assert.equal(writes, beforeStoreFail, 'a refused session writes no save');
  assert.equal(statuses[statuses.length - 1].kind, 'err');
  assert.match(statuses[statuses.length - 1].text, /Could not save the Discord session/);
  failStore = false;
  assert.equal(menuNameEl.readOnly, false, 'free name entry still works after a refused session');

  // With no client id configured, buttons stay hidden but free name entry works.
  configured = false;
  save.name = ''; save.discordId = '';
  menuDiscordBtn.classList.remove('hidden'); lobbyDiscordBtn.classList.remove('hidden');
  ctx.syncDiscordUi();
  for (const btn of [menuDiscordBtn, lobbyDiscordBtn]) {
    assert.equal(btn.classList.contains('hidden'), true);
    assert.equal(btn.disabled, true);
  }
  assert.equal(menuNameEl.readOnly, false);
  assert.equal(lobbyNameEl.readOnly, false);
  assert.equal(ctx.setSavedName('RUNE', menuNameEl), true);
  assert.equal(save.name, 'RUNE');
});

test('discord game wiring keeps the button hidden by default, binds both fields and avoids unsafe sinks', () => {
  assert.match(html, /<button class="discord-btn hidden" id="menuDiscordBtn"/);
  assert.match(html, /<button class="discord-btn hidden" id="lobbyDiscordBtn"/);
  assert.match(game, /function bindDiscordButtons\(\) \{/);
  assert.match(game, /if \(discordLocked\(\)\) \{ syncNameInputs\(\); return false; \}/);
  assert.match(game, /function signOutDiscord\(\) \{/);
  assert.match(game, /function applyDiscordSignIn\(user\) \{/);
  assert.match(game, /if \(discordLocked\(\)\) return true;/);
  assert.match(game, /bindDiscordButtons\(\);/);
  assert.match(game, /syncDiscordUi\(\);/);
  assert.equal(/\beval\s*\(|\bnew Function\s*\(|document\.write\s*\(/.test(jsDiscord()), false);
  function jsDiscord() { return fs.readFileSync(path.join(root, 'js/discord.js'), 'utf8'); }
});

test('discord OAuth only accepts game/local origins and binds login codes to the issuing origin', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeOAuthD1();
  const env = Object.assign({ PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000 }, DISCORD_ENV);
  const nonce = 'n'.repeat(24);
  const origin = 'https://campbellohlsen.github.io';
  assert.equal(T.oauthOriginAllowed(origin), true);
  assert.equal(T.oauthOriginAllowed('http://localhost:3000'), true);
  assert.equal(T.oauthOriginAllowed('http://127.0.0.1:8080'), true);
  for (const bad of ['https://evil.github.io', 'https://evil.freebuff.site', 'https://pv-demo.freebuff.site', 'http://localhost.evil.com']) {
    assert.equal(T.oauthOriginAllowed(bad), false, bad);
    const start = await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent(bad) + '&nonce=' + nonce), env);
    assert.equal(start.status, 400, 'start refuses ' + bad);
    const session = await worker.fetch(new Request('https://presence.test/auth/discord/session', {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8', origin: bad }, body: JSON.stringify({ code: 'c'.repeat(40) })
    }), env);
    assert.equal(session.status, 403, 'session refuses ' + bad);
  }
  // A local dev origin can still start a sign-in.
  const local = await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent('http://localhost:3000') + '&nonce=' + nonce), env);
  assert.equal(local.status, 302);

  const start = await worker.fetch(new Request('https://presence.test/auth/discord/start?origin=' + encodeURIComponent(origin) + '&nonce=' + nonce), env);
  assert.equal(start.status, 302);
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url) === 'https://discord.com/api/oauth2/token') return new Response(JSON.stringify({ access_token: 'test-access-token' }), { status: 200 });
    if (String(url) === 'https://discord.com/api/users/@me') return new Response(JSON.stringify({ id: '123456789012345678', username: 'ragnar' }), { status: 200 });
    throw new Error('unexpected fetch: ' + url);
  };
  let loginCode = '';
  try {
    const cb = await worker.fetch(new Request('https://presence.test/auth/discord/callback?code=auth-code-123&state=' + encodeURIComponent(state)), env);
    assert.equal(cb.status, 200);
    loginCode = Array.from(db.codes.keys())[0];
    assert.ok(loginCode, 'callback stored a login code');
    assert.equal(db.codes.get(loginCode).origin, origin, 'the code remembers the issuing origin');
  } finally {
    globalThis.fetch = originalFetch;
  }
  const exchange = async (code, fromOrigin) => worker.fetch(new Request('https://presence.test/auth/discord/session', {
    method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8', origin: fromOrigin }, body: JSON.stringify({ code })
  }), env);
  const wrong = await exchange(loginCode, 'http://localhost:3000');
  assert.equal(wrong.status, 400);
  assert.equal((await wrong.json()).error, 'invalid_code');
  assert.equal(db.codes.has(loginCode), true, 'a wrong-origin attempt cannot burn the real code');
  const good = await exchange(loginCode, origin);
  assert.equal(good.status, 200);
  assert.equal(db.codes.has(loginCode), false, 'the rightful origin still redeems the one-time code');

  // A tampered OAuth state with a non-game origin never posts a login code to the opener.
  const badState = 's'.repeat(40);
  db.states.set(badState, { state: badState, verifier: 'v'.repeat(48), origin: 'https://evil.github.io', nonce, expires_at: Date.now() + 60000 });
  const badCb = await worker.fetch(new Request('https://presence.test/auth/discord/callback?state=' + badState + '&code=auth-code-123'), env);
  assert.equal(badCb.status, 400);
  assert.equal((await badCb.text()).indexOf('postMessage'), -1);
});
