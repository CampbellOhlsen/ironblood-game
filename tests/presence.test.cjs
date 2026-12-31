'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const P = require('../js/presence.js');

const root = path.resolve(__dirname, '..');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('presence text uses plain words for live, zero, checking and dropped states', () => {
  assert.equal(P.formatPresence('online', 3), '3 playing now');
  assert.equal(P.formatPresence('online', 1), '1 playing now');
  assert.equal(P.formatPresence('online', 0), '0 playing now');
  assert.equal(P.formatPresence('online', 12.9), '12 playing now');
  assert.equal(P.formatPresence('online', null), 'player count unavailable');
  assert.equal(P.formatPresence('online', -4), 'player count unavailable');
  assert.equal(P.formatPresence('checking', null), 'checking players...');
  assert.equal(P.formatPresence('offline', null), 'player count unavailable');
  assert.equal(P.formatPresence('offline', 3), 'player count unavailable');
});

test('presence responses must carry a real non-negative number', () => {
  assert.equal(P.parsePresenceResponse({ count: 0, ttlMs: 20000 }), 0);
  assert.equal(P.parsePresenceResponse({ count: 7 }), 7);
  assert.equal(P.parsePresenceResponse({ count: 3.8 }), 3);
  for (const bad of [null, undefined, {}, { count: '3' }, { count: -1 }, { count: NaN }, { count: Infinity }, [], '3']) {
    assert.equal(P.parsePresenceResponse(bad), null);
  }
  assert.equal(P.validSessionId('s-0123456789abcdef'), true);
  assert.equal(P.validSessionId('12345678'), true);
  assert.equal(P.HEARTBEAT_MS, 5000);
  assert.equal(P.HIDDEN_HEARTBEAT_MS, 15000);
  assert.equal(P.validSessionId('short'), false);
  assert.equal(P.validSessionId('has space 123'), false);
  assert.equal(P.validSessionId('x'.repeat(65)), false);
  assert.equal(P.validSessionId(null), false);
});

test('presence client registers at once, updates from replies, refreshes and leaves', async () => {
  const calls = [];
  const replies = [1, 2, 0];
  let leaveCount = 1;
  const fakeFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body, init });
    if (body.leave) return { ok: true, json: async () => ({ count: leaveCount, ttlMs: 20000 }) };
    const count = replies.length ? replies.shift() : 0;
    return { ok: true, json: async () => ({ count, ttlMs: 20000 }) };
  };
  const updates = [];
  const p = P.createPresence({
    endpoint: 'https://example.test/presence',
    heartbeatMs: 100000,
    fetch: fakeFetch,
    onChange: (text, state, count) => updates.push({ text, state, count })
  });
  p.start();
  assert.equal(p.getState(), 'checking');
  assert.equal(updates[0].text, 'checking players...');
  await delay(20);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://example.test/presence');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(P.validSessionId(calls[0].body.id), true);
  assert.equal(p.getSessionId(), calls[0].body.id);
  assert.equal(p.getState(), 'online');
  assert.equal(p.getCount(), 1);
  assert.equal(p.getText(), '1 playing now');
  assert.equal(updates[updates.length - 1].text, '1 playing now');

  // Refresh on demand (returning to the menu / starting a run).
  p.refreshNow();
  await delay(20);
  assert.equal(calls.length, 2);
  assert.equal(p.getCount(), 2);
  assert.equal(p.getText(), '2 playing now');

  // A real zero from the service is shown as a zero, not hidden.
  p.refreshNow();
  await delay(20);
  assert.equal(calls.length, 3);
  assert.equal(p.getCount(), 0);
  assert.equal(p.getText(), '0 playing now');

  p.stop();
  await delay(20);
  assert.equal(calls[calls.length - 1].body.id, p.getSessionId());
  assert.equal(calls[calls.length - 1].body.leave, true);
  assert.equal(calls[calls.length - 1].init.keepalive, true);
  const afterStop = calls.length;
  p.refreshNow();
  await delay(10);
  assert.equal(calls.length, afterStop, 'stopped client does not send heartbeats');
});

test('presence client updates on its heartbeat timer and recovers from a dropped connection', async () => {
  const calls = [];
  let fail = false;
  const fakeFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (fail) throw new Error('network down');
    return { ok: true, json: async () => ({ count: calls.length, ttlMs: 20000 }) };
  };
  const updates = [];
  const p = P.createPresence({
    endpoint: 'https://example.test/presence',
    heartbeatMs: 25,
    fetch: fakeFetch,
    onChange: (text, state, count) => updates.push({ text, state, count })
  });
  p.start();
  await delay(15);
  assert.equal(p.getState(), 'online');
  assert.equal(p.getText(), '1 playing now');
  await delay(35);
  assert.ok(calls.length >= 2, 'heartbeat repeats every few seconds');
  assert.equal(p.getText(), calls.length + ' playing now');

  fail = true;
  p.refreshNow();
  await delay(15);
  assert.equal(p.getState(), 'offline');
  assert.equal(p.getCount(), null);
  assert.equal(p.getText(), 'player count unavailable');
  assert.equal(updates[updates.length - 1].text, 'player count unavailable');

  fail = false;
  p.refreshNow();
  await delay(15);
  assert.equal(p.getState(), 'online');
  assert.equal(p.getText(), calls.length + ' playing now');
  p.stop();
  await delay(15);
  assert.equal(calls[calls.length - 1].leave, true);
});

test('presence client rejects a malformed service reply and stays offline', async () => {
  const fakeFetch = async () => ({ ok: true, json: async () => ({ count: 'many' }) });
  const p = P.createPresence({ endpoint: 'https://example.test/presence', heartbeatMs: 100000, fetch: fakeFetch });
  p.start();
  await delay(15);
  assert.equal(p.getState(), 'offline');
  assert.equal(p.getText(), 'player count unavailable');
  p.stop();
});

test('presence client slows down outside the menu and never re-notifies an unchanged count', async () => {
  const activeCalls = [];
  let active = true;
  const fakeFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    activeCalls.push(body);
    return { ok: true, json: async () => ({ count: 1, ttlMs: 20000 }) };
  };
  const updates = [];
  const p = P.createPresence({
    endpoint: 'https://example.test/presence', heartbeatMs: 20, hiddenHeartbeatMs: 90,
    isActive: () => active, fetch: fakeFetch,
    onChange: (text, state, count) => updates.push({ text, state, count })
  });
  p.start();
  await delay(95);
  assert.ok(activeCalls.length >= 3, 'full-speed heartbeat while the menu is visible');
  assert.equal(updates.length, 2, 'checking then the first online count only; unchanged counts do not re-announce');
  assert.equal(updates[1].text, '1 playing now');
  const beforeHidden = activeCalls.length;
  active = false;
  p.refreshNow();
  await delay(150);
  const hiddenCalls = activeCalls.length - beforeHidden;
  assert.ok(hiddenCalls >= 1 && hiddenCalls <= 3, 'slower heartbeat while the menu is hidden');
  assert.equal(updates.length, 2, 'still no repeated announcements for the same count');
  p.stop();
  await delay(15);
  assert.equal(activeCalls[activeCalls.length - 1].leave, true);
});

test('presence client treats HTTP errors, bad JSON, thrown fetches and timeouts as unavailable', async () => {
  const cases = [
    async () => ({ ok: false, status: 503, json: async () => ({ count: 9 }) }),
    async () => ({ ok: true, json: async () => { throw new SyntaxError('bad json'); } }),
    async () => { throw new Error('network down'); },
    async (url, init) => new Promise((resolve, reject) => {
      if (init && init.signal) init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    })
  ];
  for (const fakeFetch of cases) {
    const updates = [];
    const p = P.createPresence({
      endpoint: 'https://example.test/presence', heartbeatMs: 100000, timeoutMs: 10,
      fetch: fakeFetch, onChange: (text, state, count) => updates.push({ text, state, count })
    });
    p.start();
    await delay(35);
    assert.equal(p.getState(), 'offline');
    assert.equal(p.getCount(), null);
    assert.equal(p.getText(), 'player count unavailable');
    assert.equal(updates[updates.length - 1].text, 'player count unavailable');
    p.stop();
    await delay(5);
  }
});

test('presence client collapses overlapping refreshes and ignores a reply that lands after stop', async () => {
  const resolvers = [];
  let calls = 0;
  const fakeFetch = () => {
    calls++;
    return new Promise((resolve) => { resolvers.push(() => resolve({ ok: true, json: async () => ({ count: 4 }) })); });
  };
  const updates = [];
  const p = P.createPresence({
    endpoint: 'https://example.test/presence', heartbeatMs: 100000, fetch: fakeFetch,
    onChange: (text, state, count) => updates.push({ text, state, count })
  });
  p.start();
  assert.equal(calls, 1);
  p.refreshNow();
  p.refreshNow();
  assert.equal(calls, 1, 'refresh during an in-flight request only marks one pending beat');
  resolvers.shift()();
  await delay(10);
  assert.equal(p.getState(), 'online');
  assert.equal(p.getCount(), 4);
  assert.equal(calls, 2, 'the pending refresh runs once after the first reply');
  assert.equal(updates.filter(u => u.state === 'online').length, 1, 'same count is not re-announced');

  // Stop while the second heartbeat is still in flight: its late reply must not update state.
  p.stop();
  assert.equal(calls, 3, 'stop sends one best-effort leave request');
  while (resolvers.length) resolvers.shift()();
  await delay(10);
  assert.equal(p.getState(), 'online');
  assert.equal(p.getCount(), 4);
  assert.equal(updates.filter(u => u.state === 'online').length, 1);

  // A stopped client never schedules another heartbeat.
  p.refreshNow();
  await delay(15);
  assert.equal(calls, 3);
});

function makeFakeD1() {
  const rows = new Map();
  const ips = new Map();
  const log = [];
  const db = {
    rows, ips, log,
    prepare(sql) {
      log.push(sql);
      let args = [];
      const stmt = {
        bind(...values) { args = values; return stmt; },
        async run() {
          if (/^CREATE (TABLE|INDEX)/.test(sql)) return {};
          if (/^INSERT INTO leaderboard_ips \(ip, window_start, count\) VALUES \(\?, \?, 1\) ON CONFLICT\(ip\) DO UPDATE SET count = leaderboard_ips\.count \+ 1 WHERE /.test(sql)) {
            const ip = args[0], now = args[1], floor = args[2], top = args[3], limit = args[4];
            const cur = ips.get(ip);
            if (!cur) { ips.set(ip, { window_start: now, count: 1 }); return { meta: { changes: 1 } }; }
            const live = Number.isInteger(cur.window_start) && Number.isInteger(cur.count) && cur.window_start >= floor && cur.window_start <= top && cur.count >= 0 && cur.count < limit;
            if (!live) return { meta: { changes: 0 } };
            cur.count += 1;
            return { meta: { changes: 1 } };
          }
          if (/^INSERT INTO leaderboard_ips \(ip, window_start, count\) VALUES \(\?, \?, 1\) ON CONFLICT\(ip\) DO UPDATE SET window_start = excluded\.window_start, count = 1 WHERE /.test(sql)) {
            const ip = args[0], now = args[1], floor = args[2], top = args[3];
            const cur = ips.get(ip);
            if (!cur) { ips.set(ip, { window_start: now, count: 1 }); return { meta: { changes: 1 } }; }
            const malformed = !Number.isInteger(cur.window_start) || !Number.isInteger(cur.count);
            const reset = malformed || cur.window_start < floor || cur.window_start > top || cur.count < 0;
            if (!reset) return { meta: { changes: 0 } };
            ips.set(ip, { window_start: now, count: 1 });
            return { meta: { changes: 1 } };
          }
          if (/^DELETE FROM leaderboard_ips WHERE window_start < \?/.test(sql)) {
            for (const [ip, rec] of ips) if (rec.window_start < args[0]) ips.delete(ip);
            return {};
          }
          if (/^DELETE FROM leaderboard_names WHERE last_at < \?/.test(sql)) return {};
          if (/^INSERT INTO presence \(id, last_seen\) VALUES \(\?, \?\) ON CONFLICT/.test(sql)) {
            assert.equal(/ON CONFLICT\(id\) DO UPDATE SET last_seen = excluded\.last_seen/.test(sql), true);
            rows.set(args[0], args[1]);
            return {};
          }
          if (/^DELETE FROM presence WHERE last_seen < \?/.test(sql)) {
            for (const [id, seen] of rows) if (seen < args[0]) rows.delete(id);
            return {};
          }
          if (/^DELETE FROM presence WHERE id = \?/.test(sql)) {
            rows.delete(args[0]);
            return {};
          }
          if (/^DELETE FROM runs WHERE discord_id IS NULL OR TRIM\(discord_id\) = ''$/.test(sql)) return { meta: { changes: 0 } };
          throw new Error('unexpected SQL: ' + sql);
        },
        async first() {
          if (/^SELECT COUNT\(\*\) AS n FROM presence WHERE last_seen >= \?/.test(sql)) {
            let n = 0;
            for (const seen of rows.values()) if (seen >= args[0]) n++;
            return { n };
          }
          throw new Error('unexpected SQL: ' + sql);
        }
      };
      return stmt;
    }
  };
  return db;
}

test('presence worker counts live heartbeats, removes leavers and drops stale rows', async () => {
  const src = fs.readFileSync(path.join(root, 'presence/worker.js'), 'utf8');
  assert.match(src, /const TTL_MS = 20000;/);
  assert.match(src, /const CLEANUP_MS = 30000;/);
  assert.match(src, /'Access-Control-Allow-Origin': '\*'/);
  assert.ok(src.indexOf('function originAllowed') > 0 && src.indexOf("request.headers.get('origin')") > 0, 'POST heartbeats check Origin');
  assert.equal(/Math\.random/.test(src), false, 'the service never invents a random count');
  const worker = (await loadWorker()).default;
  const db = makeFakeD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 1 };
  const call = async (method, route, body, origin) => {
    const headers = { 'content-type': 'text/plain;charset=UTF-8' };
    if (origin !== null) headers.origin = origin || 'http://localhost:3000';
    const init = { method, headers };
    if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const res = await worker.fetch(new Request('https://presence.test' + route, init), env);
    const data = await res.json().catch(() => null);
    return { status: res.status, data, headers: res.headers };
  };

  const first = await call('GET', '/presence');
  assert.equal(first.status, 200);
  assert.equal(first.data.count, 0);
  assert.equal(first.data.ttlMs, 20000);
  assert.equal(first.headers.get('access-control-allow-origin'), '*');
  assert.equal(first.headers.get('cache-control'), 'no-store');

  const one = await call('POST', '/presence', { id: 'session-alpha-01' });
  assert.equal(one.data.count, 1);
  const two = await call('POST', '/presence', { id: 'session-beta-002' });
  assert.equal(two.data.count, 2);
  assert.equal(db.rows.size, 2);

  const leave = await call('POST', '/presence', { id: 'session-alpha-01', leave: true });
  assert.equal(leave.data.count, 1);
  assert.equal(db.rows.has('session-alpha-01'), false);

  // A heartbeat without an allowed game origin is refused and changes nothing.
  const badOrigin = await call('POST', '/presence', { id: 'session-gamma-3' }, 'https://evil.example');
  assert.equal(badOrigin.status, 403);
  assert.equal(badOrigin.data.error, 'origin_not_allowed');
  assert.equal((await call('POST', '/presence', { id: 'session-gamma-3' }, null)).status, 403);
  assert.equal((await call('GET', '/presence')).data.count, 1);

  // A crashed tab leaves an old row behind; the count ignores it and cleanup removes it.
  db.rows.set('old-crashed-tab', Date.now() - 60000);
  await delay(3);
  const fresh = await call('POST', '/presence', { id: 'session-beta-002' });
  assert.equal(fresh.data.count, 1);
  assert.equal(db.rows.has('old-crashed-tab'), false);

  assert.equal((await call('POST', '/presence', { id: 'x' })).status, 400);
  assert.equal((await call('POST', '/presence', 'not json')).status, 400);
  assert.equal((await call('POST', '/presence', { id: 'x'.repeat(70) })).status, 400);
  assert.equal((await call('POST', '/presence', 'x'.repeat(300))).status, 413);
  assert.equal((await call('PUT', '/presence', { id: 'valid-id-123' })).status, 405);
  assert.equal((await call('POST', '/presence', { id: 'valid-id-123', leave: true })).status, 200);
  const opt = await worker.fetch(new Request('https://presence.test/presence', { method: 'OPTIONS' }), env);
  assert.equal(opt.status, 204);
  assert.equal(opt.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');
  const health = await call('GET', '/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  const missing = await call('GET', '/nope');
  assert.equal(missing.status, 404);

  // A broken database reports unavailable instead of inventing a count.
  const broken = { prepare() { throw new Error('db down'); } };
  const failed = await worker.fetch(new Request('https://presence.test/presence', { method: 'GET' }), { PRESENCE_DB: broken });
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).error, 'unavailable');
});

let cachedWorker = null;
async function loadWorker() {
  // Cloudflare loads presence/worker.js as an ES module. This repo is CommonJS,
  // so copy the exact source to a temporary .mjs file for an isolated import.
  // The module keeps all state per database (WeakSet/WeakMap), so one import
  // can serve every test and stays valid after the temporary file is removed.
  if (cachedWorker) return cachedWorker;
  const src = fs.readFileSync(path.join(root, 'presence/worker.js'), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-presence-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, src);
  try {
    cachedWorker = await import(pathToFileURL(file).href);
    return cachedWorker;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('presence worker validates origins, cleanup intervals and body shape', async () => {
  const mod = await loadWorker();
  const T = mod.__test;
  assert.ok(T && typeof T.originAllowed === 'function' && typeof T.cleanupInterval === 'function');
  for (const origin of [
    'https://campbellohlsen.github.io',
    'https://pv-test.freebuff.site', 'https://a.b.freebuff.site',
    'http://localhost:3000', 'http://127.0.0.1:5173'
  ]) assert.equal(T.originAllowed(origin), true, origin);
  for (const origin of [
    '', null, undefined, 42, 'http://game.github.io', 'https://github.io', 'https://a.b.github.io',
    'https://freebuff.site', 'https://evil-example.freebuff.site.evil', 'https://evil.example',
    'http://localhost.evil.com', 'https://campbellohlsen.github.io/path', 'https://campbellohlsen.github.io:443',
    'https://GAME.github.io', 'https://ironblood-game.github.io', 'https://team-1.github.io', 'https://a.b.github.io', 'ftp://localhost:3000'
  ]) assert.equal(T.originAllowed(origin), false, String(origin));
  assert.equal(T.cleanupInterval({}), 30000);
  for (const bad of [0, -1, 'nope', '0', NaN, Infinity, null]) {
    assert.equal(T.cleanupInterval({ PRESENCE_CLEANUP_MS: bad }), 30000, String(bad));
  }
  assert.equal(T.cleanupInterval({ PRESENCE_CLEANUP_MS: '1' }), 1);
  assert.equal(T.cleanupInterval({ PRESENCE_CLEANUP_MS: 60000 }), 60000);
  assert.deepEqual(T.parsePresenceBody('x'.repeat(257)), { error: 'too_large', status: 413 });
  const wideRaw = JSON.stringify({ id: '12345678', pad: 'é'.repeat(130) });
  assert.ok(wideRaw.length <= 256 && new TextEncoder().encode(wideRaw).length > 256, 'fixture fits in UTF-16 units but not bytes');
  assert.deepEqual(T.parsePresenceBody(wideRaw), { error: 'too_large', status: 413 });
  assert.deepEqual(T.parsePresenceBody('{'), { error: 'bad_json', status: 400 });
  for (const raw of ['null', '[]', '"abc"', '3', '{}', '{"id":123}', '{"id":null}', '{"id":[]}']) {
    assert.deepEqual(T.parsePresenceBody(raw), { error: 'bad_id', status: 400 }, raw);
  }
  assert.equal(T.parsePresenceBody('{"id":"short"}').error, 'bad_id');
  assert.equal(T.parsePresenceBody('{"id":"' + 'x'.repeat(65) + '"}').error, 'bad_id');
  const okMin = T.parsePresenceBody('{"id":"12345678"}');
  assert.equal(okMin.id, '12345678');
  assert.equal(T.parsePresenceBody('{"id":"' + 'x'.repeat(64) + '"}').id.length, 64);
  assert.equal(T.parsePresenceBody('{"id":"A_z-09XY","leave":true}').data.leave, true);
  const request = (header) => ({ headers: new Headers(header) });
  assert.equal(T.declaredTooLarge(request({})), false);
  assert.equal(T.declaredTooLarge(request({ 'content-length': '256' })), false);
  assert.equal(T.declaredTooLarge(request({ 'content-length': '257' })), true);
  assert.equal(T.declaredTooLarge(request({ 'content-length': 'nope' })), false);
  assert.equal(T.declaredTooLarge(request({ 'content-length': 'Infinity' })), false);
});

test('presence worker isolates schema/cleanup per database and hardens request errors', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const db = makeFakeD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000 };
  const call = async (method, route, body, origin, extraHeaders) => {
    const headers = Object.assign({ 'content-type': 'text/plain;charset=UTF-8' }, extraHeaders || {});
    const originValue = origin === undefined ? 'https://campbellohlsen.github.io' : origin;
    if (originValue !== null) headers.origin = originValue;
    const init = { method, headers };
    if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const res = await worker.fetch(new Request('https://presence.test' + route, init), env);
    return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
  };
  const countSql = (re) => db.log.filter((sql) => re.test(sql)).length;

  const first = await call('GET', '/presence');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(countSql(/^CREATE TABLE/), 6, 'presence, leaderboard, limit and Discord OAuth tables created once');
  assert.equal(countSql(/^CREATE INDEX/), 2, 'presence and leaderboard indexes created once');
  assert.equal(countSql(/^DELETE FROM presence WHERE last_seen/), 1, 'first count cleans stale rows');

  // Second request on the same database reuses the schema and cleanup throttle.
  await call('POST', '/presence', { id: 'session-one' });
  await call('GET', '/presence');
  assert.equal(countSql(/^CREATE TABLE/), 6);
  assert.equal(countSql(/^CREATE INDEX/), 2);
  assert.equal(countSql(/^DELETE FROM presence WHERE last_seen/), 1, 'cleanup throttled inside the interval');
  assert.equal(db.rows.size, 1);

  // A second database gets its own schema and first cleanup, even with the same module instance.
  const db2 = makeFakeD1();
  const env2 = { PRESENCE_DB: db2, PRESENCE_CLEANUP_MS: 60000 };
  const second = await worker.fetch(new Request('https://presence.test/presence'), env2);
  assert.equal(second.status, 200);
  assert.equal(db2.log.filter((sql) => /^CREATE TABLE/.test(sql)).length, 6);
  assert.equal(db2.log.filter((sql) => /^DELETE FROM presence WHERE last_seen/.test(sql)).length, 1);

  // Origin handling at the HTTP boundary.
  assert.equal((await call('POST', '/presence', { id: 'session-two' }, 'https://pv-demo.freebuff.site')).status, 200);
  assert.equal((await call('POST', '/presence', { id: 'session-three' }, 'http://localhost:3000')).status, 200);
  assert.equal((await call('POST', '/presence', { id: 'session-four' }, 'https://evil.example')).status, 403);
  assert.equal((await call('POST', '/presence', { id: 'session-five' }, 'https://GAME.github.io')).status, 403);
  assert.equal((await call('POST', '/presence', { id: 'session-six' }, '')).status, 403);

  // Malformed JSON values and ids take the bad_id path at the HTTP boundary.
  for (const raw of ['null', '[]', '"text"', '7', '{}', JSON.stringify({ id: 123 })]) {
    assert.equal((await call('POST', '/presence', raw)).status, 400, raw);
  }
  assert.equal((await call('POST', '/presence', JSON.stringify({ id: 'x'.repeat(65) }))).status, 400);
  assert.equal((await call('POST', '/presence', JSON.stringify({ id: 'session-one' }))).status, 200, '8+ char id accepted');
  assert.equal((await call('POST', '/presence', JSON.stringify({ id: 'session-one', leave: 'true' }))).status, 200);
  assert.equal(db.rows.has('session-one'), true, 'only boolean true leave removes a session');
  assert.equal((await call('POST', '/presence', JSON.stringify({ id: 'y'.repeat(64) }))).status, 200, '64 char id accepted');
  assert.equal((await call('POST', '/presence', 'x'.repeat(300))).status, 413);
  const wideBody = await call('POST', '/presence', JSON.stringify({ id: 'session-wide', pad: 'é'.repeat(130) }));
  assert.equal(wideBody.status, 413, 'a body over 256 UTF-8 bytes is refused even when code units fit');
  assert.equal(wideBody.data.error, 'too_large');
  const insertsBeforeBadBodies = db.log.filter((sql) => /^INSERT/.test(sql)).length;
  assert.equal(insertsBeforeBadBodies, 12, 'six presence writes plus six per-IP quota rows');

  // Health/root methods are GET only; unknown methods and paths do not touch the database.
  assert.equal((await call('GET', '/')).status, 200);
  assert.equal((await call('POST', '/health', {})).status, 405);
  assert.equal((await call('DELETE', '/health')).status, 405);
  assert.equal((await call('POST', '/nope', {})).status, 404);
  assert.equal((await call('HEAD', '/presence')).status, 405);
  assert.equal((await call('PATCH', '/presence', {})).status, 405);

  // A declared oversized body is rejected before reading the stream.
  const big = {
    method: 'POST', url: 'https://presence.test/presence',
    headers: new Headers({ origin: 'https://campbellohlsen.github.io', 'content-length': '300' }),
    async text() { throw new Error('body must not be read'); }
  };
  const bigRes = await worker.fetch(big, env);
  assert.equal(bigRes.status, 413);
  assert.equal((await bigRes.json()).error, 'too_large');

  // A body stream failure returns bad_body rather than a 503.
  const brokenBody = {
    method: 'POST', url: 'https://presence.test/presence',
    headers: new Headers({ origin: 'https://campbellohlsen.github.io' }),
    async text() { throw new Error('stream broke'); }
  };
  const bodyRes = await worker.fetch(brokenBody, env);
  assert.equal(bodyRes.status, 400);
  assert.equal((await bodyRes.json()).error, 'bad_body');
  assert.equal(db.log.filter((sql) => /^INSERT/.test(sql)).length, insertsBeforeBadBodies, 'bad bodies write no rows');

  // A write failure reports unavailable and does not invent success.
  const writeFail = {
    prepare(sql) {
      if (/^INSERT/.test(sql)) throw new Error('write down');
      return db.prepare(sql);
    }
  };
  const wf = await worker.fetch(new Request('https://presence.test/presence', {
    method: 'POST', headers: { origin: 'https://campbellohlsen.github.io' }, body: JSON.stringify({ id: 'write-fail-id' })
  }), { PRESENCE_DB: writeFail });
  assert.equal(wf.status, 503);
  assert.equal((await wf.json()).error, 'unavailable');
});

test('presence worker never invents a count from malformed database rows', async () => {
  const worker = (await loadWorker()).default;
  const cases = [
    [{ n: 'many' }, 0], [{ n: -3 }, 0], [{ n: Infinity }, 0], [{ n: NaN }, 0],
    [null, 0], [{}, 0], [{ n: '2.9' }, 2], [{ n: 4.7 }, 4]
  ];
  for (const [row, expected] of cases) {
    const db = {
      prepare() {
        return {
          bind() { return this; },
          async run() { return {}; },
          async first() { return row; }
        };
      }
    };
    const res = await worker.fetch(new Request('https://presence.test/presence'), { PRESENCE_DB: db });
    assert.equal(res.status, 200, JSON.stringify(row));
    assert.equal((await res.json()).count, expected, JSON.stringify(row));
  }
});


function makeFakeBoardD1() {
  const rows = new Map();
  const ips = new Map();
  const names = new Map();
  const log = [];
  const cols = ['id', 'name', 'cls', 'cycle', 'diff', 'score', 'bosses', 'party', 'at', 'discord_id'];
  const db = {
    rows, ips, names, log,
    prepare(sql) {
      log.push(sql);
      let args = [];
      const stmt = {
        bind(...values) { args = values; return stmt; },
        async run() {
          if (/^CREATE (TABLE|INDEX)/.test(sql) || /^ALTER TABLE/.test(sql)) return {};
          if (/^INSERT INTO runs \(id, name, cls, cycle, diff, score, bosses, party, at, discord_id\)/.test(sql)) {
            const row = {};
            for (let i = 0; i < cols.length; i++) row[cols[i]] = args[i];
            const prev = rows.get(row.id);
            if (prev && String(prev.discord_id || '') !== String(row.discord_id || '')) return { meta: { changes: 0 } };
            rows.set(row.id, row);
            return { meta: { changes: 1 } };
          }
          if (sql === "DELETE FROM runs WHERE discord_id IS NULL OR TRIM(discord_id) = ''") {
            let changes = 0;
            for (const [id, row] of rows) {
              if (row.discord_id == null || String(row.discord_id).trim() === '') { rows.delete(id); changes++; }
            }
            return { meta: { changes } };
          }
          if (/^INSERT INTO leaderboard_ips \(ip, window_start, count\) VALUES \(\?, \?, 1\) ON CONFLICT\(ip\) DO UPDATE SET count = leaderboard_ips\.count \+ 1 WHERE /.test(sql)) {
            const ip = args[0], now = args[1], floor = args[2], top = args[3], limit = args[4];
            const cur = ips.get(ip);
            if (!cur) { ips.set(ip, { window_start: now, count: 1 }); return { meta: { changes: 1 } }; }
            const live = Number.isInteger(cur.window_start) && Number.isInteger(cur.count) &&
              cur.window_start >= floor && cur.window_start <= top && cur.count >= 0 && cur.count < limit;
            if (!live) return { meta: { changes: 0 } };
            cur.count += 1;
            return { meta: { changes: 1 } };
          }
          if (/^INSERT INTO leaderboard_ips \(ip, window_start, count\) VALUES \(\?, \?, 1\) ON CONFLICT\(ip\) DO UPDATE SET window_start = excluded\.window_start, count = 1 WHERE /.test(sql)) {
            const ip = args[0], now = args[1], floor = args[2], top = args[3];
            const cur = ips.get(ip);
            if (!cur) { ips.set(ip, { window_start: now, count: 1 }); return { meta: { changes: 1 } }; }
            const malformed = !Number.isInteger(cur.window_start) || !Number.isInteger(cur.count);
            const reset = malformed || cur.window_start < floor || cur.window_start > top || cur.count < 0;
            if (!reset) return { meta: { changes: 0 } };
            ips.set(ip, { window_start: now, count: 1 });
            return { meta: { changes: 1 } };
          }
          if (/^INSERT INTO leaderboard_names \(name, last_at\) VALUES \(\?, \?\) ON CONFLICT\(name\) DO UPDATE SET last_at = excluded\.last_at WHERE /.test(sql)) {
            const name = args[0], now = args[1], floor = args[2];
            const cur = names.get(name);
            if (cur === undefined) { names.set(name, now); return { meta: { changes: 1 } }; }
            const live = Number.isInteger(cur) && cur > floor;
            if (live) return { meta: { changes: 0 } };
            names.set(name, now);
            return { meta: { changes: 1 } };
          }
          if (sql === 'INSERT INTO leaderboard_names (name, last_at) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET last_at = excluded.last_at') {
            names.set(args[0], args[1]);
            return { meta: { changes: 1 } };
          }
          if (/^DELETE FROM leaderboard_ips WHERE window_start < \?/.test(sql)) {
            for (const [ip, rec] of ips) if (rec.window_start < args[0]) ips.delete(ip);
            return {};
          }
          if (/^DELETE FROM leaderboard_names WHERE last_at < \?/.test(sql)) {
            for (const [name, at] of names) if (at < args[0]) names.delete(name);
            return {};
          }
          if (/^DELETE FROM runs WHERE id IN \(/.test(sql)) {
            let changes = 0;
            for (const id of args) if (rows.delete(id)) changes++;
            return { meta: { changes } };
          }
          throw new Error('unexpected SQL: ' + sql);
        },
        async all() {
          if (/^SELECT .+ FROM runs WHERE discord_id IS NOT NULL AND TRIM\(discord_id\) <> '' ORDER BY score DESC, at DESC, id ASC LIMIT \?$/.test(sql)) {
            let list = Array.from(rows.values()).filter(r => typeof r.discord_id === 'string' && r.discord_id.trim() !== '').sort((a, b) => (b.score - a.score) || (b.at - a.at) || (a.id < b.id ? 1 : (a.id > b.id ? -1 : 0)));
            const lim = Number(args[0]);
            if (lim > 0) list = list.slice(0, lim);
            return { results: list };
          }
          throw new Error('unexpected SQL: ' + sql);
        },
        async first() {
          if (/^SELECT COUNT\(\*\) AS n FROM runs WHERE discord_id IS NOT NULL AND TRIM\(discord_id\) <> ''$/.test(sql)) {
            let n = 0;
            for (const row of rows.values()) if (typeof row.discord_id === 'string' && row.discord_id.trim() !== '') n++;
            return { n };
          }
          if (/^SELECT id, name, discord_id FROM runs WHERE id = \?$/.test(sql)) {
            const row = rows.get(args[0]);
            return row ? { id: row.id, name: row.name, discord_id: row.discord_id } : null;
          }
          if (/^SELECT window_start, count FROM leaderboard_ips WHERE ip = \?$/.test(sql)) {
            const rec = ips.get(args[0]);
            return rec ? { window_start: rec.window_start, count: rec.count } : null;
          }
          if (/^SELECT last_at FROM leaderboard_names WHERE name = \?$/.test(sql)) {
            return names.has(args[0]) ? { last_at: names.get(args[0]) } : null;
          }
          throw new Error('unexpected SQL: ' + sql);
        }
      };
      return stmt;
    }
  };
  return db;
}

test('leaderboard worker stores shared runs from allowed origins and returns every player run', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const token = await T.signDiscordSession(env, { id: '123456789012345678', username: 'RAGNAR' }, Date.now());
  const call = async (method, route, body, origin, auth) => {
    const headers = { 'content-type': 'text/plain;charset=UTF-8' };
    if (origin !== null) headers.origin = origin || 'https://campbellohlsen.github.io';
    if (auth !== null) headers.authorization = 'Bearer ' + (auth || token);
    const init = { method, headers };
    if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const res = await worker.fetch(new Request('https://presence.test' + route, init), env);
    return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
  };

  const empty = await call('GET', '/leaderboard', undefined, null);
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.data.runs, []);
  assert.equal(empty.data.limit, 500);
  assert.equal(empty.headers.get('access-control-allow-origin'), '*');
  assert.equal(empty.headers.get('cache-control'), 'no-store');

  // POST must come from an allowed game origin and carry a verified Discord session.
  assert.equal((await call('POST', '/leaderboard', { id: 'run-aaa-111' }, 'https://evil.example')).status, 403);
  assert.equal((await call('POST', '/leaderboard', { id: 'run-aaa-111' }, null)).status, 403);
  const noAuth = await call('POST', '/leaderboard', { id: 'run-aaa-111' }, undefined, null);
  assert.equal(db.log.some((sql) => /^SELECT|^INSERT|^DELETE/.test(sql) && /leaderboard_(ips|names)/.test(sql)), false, 'an unverified post never touches the rate limit tables');
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.data.error, 'discord_sign_in_required');
  assert.match(noAuth.data.message, /Sign in with Discord/);
  for (const badAuth of ['not-a-token', 'a.b', token + 'x']) {
    const refused = await call('POST', '/leaderboard', { id: 'run-aaa-111' }, undefined, badAuth);
    assert.equal(refused.status, 401, badAuth);
    assert.equal(refused.data.error, 'discord_sign_in_required');
  }
  assert.equal(db.rows.size, 0, 'refused origins and unverified posts write nothing');

  const run = {
    id: 'run-aaa-111', name: '<b>RUNE</b>  ', cls: 'astrid', cycle: 1, diff: 'normal',
    score: 27100, bosses: 1,
    party: [{ name: 'A<', cls: 'halvar', dmg: 7000 }, { name: 'B', cls: 'nope', dmg: -5 }],
    at: Date.now() - 1000
  };
  const posted = await call('POST', '/leaderboard', run, 'https://campbellohlsen.github.io');
  assert.equal(posted.status, 200);
  assert.equal(posted.data.ok, true);
  assert.equal(posted.data.count, 1);
  assert.equal(posted.data.run.name, 'bRUNE/b', 'angle brackets are stripped from names');
  assert.equal(posted.data.run.cls, 'astrid');
  assert.equal(posted.data.run.party.length, 2);
  assert.equal(posted.data.run.party[0].name, 'A');
  assert.equal(posted.data.run.party[1].cls, 'bjorn', 'bad party class falls back');
  assert.equal(posted.data.run.party[1].dmg, 0, 'negative party damage clamps to 0');
  assert.equal(posted.data.run.discordId, undefined, 'the verified id is not echoed in public replies');
  assert.equal(db.rows.get('run-aaa-111').discord_id, '123456789012345678', 'the verified id is stored server-side');

  // A timestamp far in the future cannot be a finished run.
  const wild = {
    id: 'run-bbb-222', name: '   ', cls: 'evil', cycle: 99999, diff: 'nope', score: -5, bosses: 99,
    party: Array.from({ length: 6 }, (_, i) => ({ name: 'P' + i, cls: 'sword', dmg: i })), at: Date.now() + 99999999
  };
  const p2 = await call('POST', '/leaderboard', wild, 'http://localhost:3000');
  assert.equal(p2.status, 422);
  assert.equal(p2.data.error, 'cycle_too_high', 'a 999 cycle cannot be verified');
  assert.equal(db.rows.size, 1, 'a rejected run is not stored');

  // Odd values are clamped and cleaned rather than trusted (helper level).
  const clamped = T.sanitizeRun(wild, Date.now());
  assert.equal(clamped.name, 'VIKING');
  assert.equal(clamped.cls, 'bjorn');
  assert.equal(clamped.cycle, 999);
  assert.equal(clamped.diff, 'normal');
  assert.equal(clamped.score, 0);
  assert.equal(clamped.bosses, 10);
  assert.equal(clamped.party.length, 4, 'party is capped at four');

  const other = { id: 'run-bbb-222', name: 'RUNE', cls: 'sigrun', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: [], at: Date.now() };
  const p3 = await call('POST', '/leaderboard', other, 'http://localhost:3000');
  assert.equal(p3.status, 200);
  const list = await call('GET', '/leaderboard', undefined, null);
  assert.equal(list.status, 200);
  assert.equal(list.data.runs.length, 2);
  assert.equal(list.data.runs[0].id, 'run-aaa-111', 'highest score first');
  assert.equal(list.data.runs[1].id, 'run-bbb-222');
  assert.equal(list.data.runs[0].discordId, undefined, 'reading the board stays open and never exposes Discord ids');

  // Older guest rows have no discord_id and must never show on the read side.
  db.rows.set('guest-old-1', {
    id: 'guest-old-1', name: 'GUEST', cls: 'sigrun', cycle: 1, diff: 'easy', score: 1234, bosses: 2, party: '[]', at: Date.now() - 5000
  });
  const legacy = await call('GET', '/leaderboard', undefined, null);
  assert.equal(legacy.status, 200);
  assert.equal(legacy.data.runs.some((r) => r.id === 'guest-old-1'), false, 'a guest row with no Discord id is hidden from the board');
  db.rows.delete('guest-old-1');

  // Posting the same run id updates that run instead of duplicating it.
  const updated = await call('POST', '/leaderboard', Object.assign({}, run, { score: 99999 }), 'https://pv-demo.freebuff.site');
  assert.equal(updated.status, 200);
  assert.equal(updated.data.count, 2);
  assert.equal(db.rows.size, 2);
  assert.equal(db.rows.get('run-aaa-111').score, 99999);

  // Bad methods and bodies are refused.
  assert.equal((await call('PUT', '/leaderboard', {}, 'https://campbellohlsen.github.io')).status, 405);
  assert.equal((await call('DELETE', '/leaderboard', undefined, null)).status, 405);
  assert.equal((await call('POST', '/leaderboard', '{', 'https://campbellohlsen.github.io')).status, 400);
  assert.equal((await call('POST', '/leaderboard', { id: 'x' }, 'https://campbellohlsen.github.io')).status, 400);
  assert.equal((await call('POST', '/leaderboard', 'x'.repeat(5000), 'https://campbellohlsen.github.io')).status, 413);
  assert.equal((await call('GET', '/leaderboard', undefined, 'https://evil.example')).status, 200, 'reading the board needs no origin');
  assert.equal(db.log.filter((sql) => /^CREATE TABLE/.test(sql)).length, 6, 'all tables are ensured once');
  assert.equal(db.log.filter((sql) => /^CREATE INDEX/.test(sql)).length, 2, 'both indexes are ensured once');
});

test('leaderboard read side hides and schema setup purges stored runs with no Discord id', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const seed = (id, over) => Object.assign({
    id, name: 'SEED', cls: 'bjorn', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: '[]', at: Date.now()
  }, over || {});
  db.rows.set('unsigned-old-1', seed('unsigned-old-1'));
  db.rows.set('unsigned-blank-2', seed('unsigned-blank-2', { discord_id: '   ' }));
  db.rows.set('signed-keep-3', seed('signed-keep-3', { discord_id: '123456789012345678', score: 3000 }));

  // Schema setup deletes unsigned rows; the GET query also filters them out.
  const first = await worker.fetch(new Request('https://presence.test/leaderboard'), env);
  assert.equal(first.status, 200);
  const firstData = await first.json();
  assert.deepEqual(firstData.runs.map((r) => r.id), ['signed-keep-3'], 'only the Discord-linked row is shown');
  assert.equal(firstData.runs[0].discordId, undefined, 'the Discord id is never exposed');
  assert.equal(db.rows.has('unsigned-old-1'), false, 'a row with no discord_id is purged at schema setup');
  assert.equal(db.rows.has('unsigned-blank-2'), false, 'a blank discord_id is purged at schema setup');
  assert.equal(db.rows.has('signed-keep-3'), true, 'a row with a Discord id is kept');
  assert.ok(db.log.includes("DELETE FROM runs WHERE discord_id IS NULL OR TRIM(discord_id) = ''"));
  assert.equal(db.rows.size, 1);

  // A row inserted while the Worker isolate is warm stays hidden on read.
  db.rows.set('unsigned-live-4', seed('unsigned-live-4', { discord_id: '', score: 900 }));
  const warm = await worker.fetch(new Request('https://presence.test/leaderboard'), env);
  const warmData = await warm.json();
  assert.deepEqual(warmData.runs.map((r) => r.id), ['signed-keep-3']);
  assert.equal(db.rows.has('unsigned-live-4'), true, 'read filter hides it without waiting for a purge');
  assert.equal(await T.countRuns(env), 1, 'countRuns counts only linked rows');

  // A signed run still posts and shows normally; the unsigned write path is still refused.
  const token = await T.signDiscordSession(env, { id: '123456789012345678', username: 'RAGNAR' }, Date.now());
  const headers = {
    'content-type': 'text/plain;charset=UTF-8', origin: 'https://campbellohlsen.github.io',
    authorization: 'Bearer ' + token
  };
  const body = JSON.stringify({ id: 'signed-post-5', name: 'RUNE', cls: 'bjorn', cycle: 1, diff: 'normal', score: 4000, bosses: 1, party: [], at: Date.now() });
  const posted = await worker.fetch(new Request('https://presence.test/leaderboard', { method: 'POST', headers, body }), env);
  assert.equal(posted.status, 200);
  const postedData = await posted.json();
  assert.equal(postedData.ok, true);
  assert.equal(postedData.count, 2, 'the POST count excludes the unsigned row');
  assert.equal(db.rows.get('signed-post-5').discord_id, '123456789012345678');

  const noAuthHeaders = Object.assign({}, headers);
  delete noAuthHeaders.authorization;
  const noAuth = await worker.fetch(new Request('https://presence.test/leaderboard', { method: 'POST', headers: noAuthHeaders, body }), env);
  assert.equal(noAuth.status, 401);
  assert.equal((await noAuth.json()).error, 'discord_sign_in_required');

  const after = await worker.fetch(new Request('https://presence.test/leaderboard'), env);
  const afterData = await after.json();
  assert.deepEqual(afterData.runs.map((r) => r.id), ['signed-post-5', 'signed-keep-3'], 'signed runs show and unsigned rows stay hidden');
  assert.equal(afterData.runs.every((r) => r.discordId === undefined), true);

  assert.equal(T.rowHasDiscordLink({ discord_id: '123' }), true);
  assert.equal(T.rowHasDiscordLink({ discord_id: '' }), false);
  assert.equal(T.rowHasDiscordLink({ discord_id: '   ' }), false);
  assert.equal(T.rowHasDiscordLink({}), false);
  assert.equal(T.rowHasDiscordLink(null), false);
  db.rows.set('unsigned-live-4', seed('unsigned-live-4', { discord_id: '', score: 900 }));
  assert.equal(await T.purgeUnsignedRuns(env), 1);
  assert.equal(db.rows.has('unsigned-live-4'), false);
  assert.equal(db.rows.has('signed-post-5') && db.rows.has('signed-keep-3'), true);
});

test('leaderboard worker caps posts per IP and enforces a per-name cooldown with same-id updates exempt', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  assert.equal(T.IP_LIMIT, 10);
  assert.equal(T.IP_WINDOW_MS, 600000);
  assert.equal(T.NAME_COOLDOWN_MS, 30000);
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const token = await T.signDiscordSession(env, { id: '123456789012345678', username: 'RAGNAR' }, Date.now());
  const call = async (method, route, body, origin, ip) => {
    const headers = { 'content-type': 'text/plain;charset=UTF-8', authorization: 'Bearer ' + token };
    const originValue = origin === undefined ? 'https://campbellohlsen.github.io' : origin;
    if (originValue !== null) headers.origin = originValue;
    if (ip) headers['cf-connecting-ip'] = ip;
    const init = { method, headers };
    if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const res = await worker.fetch(new Request('https://presence.test' + route, init), env);
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const run = (id, name, score) => ({
    id, name, cls: 'astrid', cycle: 1, diff: 'normal', score: score || 2000, bosses: 1, party: [], at: Date.now()
  });
  assert.equal(T.clientIp({ headers: new Headers({ 'cf-connecting-ip': '203.0.113.5' }) }), '203.0.113.5');
  assert.equal(T.clientIp({ headers: new Headers() }), 'unknown');
  const first = await call('POST', '/leaderboard', run('limit-name-1', 'RUNE'), undefined, '203.0.113.1');
  assert.equal(first.status, 200);
  // The same name from another IP is in cooldown, and the key is case-insensitive.
  const sameName = await call('POST', '/leaderboard', run('limit-name-2', 'rune'), undefined, '203.0.113.2');
  assert.equal(sameName.status, 429);
  assert.equal(sameName.data.error, 'name_cooldown');
  // A retry that updates the same run id and name is exempt from the name cooldown.
  const update = await call('POST', '/leaderboard', run('limit-name-1', 'RUNE', 2500), undefined, '203.0.113.1');
  assert.equal(update.status, 200);
  assert.equal(db.rows.get('limit-name-1').score, 2500);
  // The same id with a different name is not exempt.
  const renamed = await call('POST', '/leaderboard', run('limit-name-1', 'rune', 2601), undefined, '203.0.113.1');
  assert.equal(renamed.status, 429);
  assert.equal(renamed.data.error, 'name_cooldown');

  // One IP gets ten accepted posts per window; the eleventh is refused even with a new name.
  for (let i = 0; i < T.IP_LIMIT; i++) {
    const ok = await call('POST', '/leaderboard', run('limit-ip-' + i, 'IPNAME' + i), undefined, '203.0.113.9');
    assert.equal(ok.status, 200, 'accepted post ' + i);
  }
  const blocked = await call('POST', '/leaderboard', run('limit-ip-extra', 'NEWNAME'), undefined, '203.0.113.9');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.data.error, 'rate_limited');
  const otherIp = await call('POST', '/leaderboard', run('limit-ip-other', 'NEWNAME'), undefined, '203.0.113.10');
  assert.equal(otherIp.status, 200);

  // An old window resets the counter; malformed stored quota rows also reset safely.
  db.ips.get('203.0.113.9').window_start = Date.now() - T.IP_WINDOW_MS - 1;
  const reset = await call('POST', '/leaderboard', run('limit-ip-reset', 'RESETNAME'), undefined, '203.0.113.9');
  assert.equal(reset.status, 200);
  assert.equal(db.ips.get('203.0.113.9').count, 1);
  db.ips.set('203.0.113.11', { window_start: 'bad', count: 'bad' });
  const malformed = await call('POST', '/leaderboard', run('limit-ip-bad', 'BADQUOTA'), undefined, '203.0.113.11');
  assert.equal(malformed.status, 200);
  assert.equal(db.ips.get('203.0.113.11').count, 1);
  assert.equal(typeof db.ips.get('203.0.113.11').window_start, 'number');
});

test('leaderboard IP quota is atomic under parallel posts from the same IP', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const token = await T.signDiscordSession(env, { id: '123456789012345678', username: 'RAGNAR' }, Date.now());
  const headers = (ip) => ({
    'content-type': 'text/plain;charset=UTF-8', origin: 'https://campbellohlsen.github.io', 'cf-connecting-ip': ip,
    authorization: 'Bearer ' + token
  });
  const post = async (id, name) => {
    const body = JSON.stringify({ id, name, cls: 'bjorn', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: [], at: Date.now() });
    const res = await worker.fetch(new Request('https://presence.test/leaderboard', {
      method: 'POST', headers: headers('203.0.113.77'), body
    }), env);
    return { status: res.status, data: await res.json() };
  };
  // Twenty simultaneous posts race for ten slots; exactly ten may win.
  const results = await Promise.all(Array.from({ length: T.IP_LIMIT * 2 }, (_, i) => post('race-' + i, 'RACER' + i)));
  const ok = results.filter((r) => r.status === 200);
  const limited = results.filter((r) => r.status === 429 && r.data && r.data.error === 'rate_limited');
  assert.equal(ok.length, T.IP_LIMIT, 'exactly ten parallel posts are accepted');
  assert.equal(limited.length, T.IP_LIMIT, 'the rest are rate limited');
  assert.equal(db.ips.get('203.0.113.77').count, T.IP_LIMIT);

  // A malformed live quota row is reset atomically instead of blocking or allowing extra posts.
  db.ips.set('203.0.113.78', { window_start: Date.now(), count: 'bad' });
  const fixed = await (async () => {
    const body = JSON.stringify({ id: 'race-bad', name: 'BADCOUNT', cls: 'bjorn', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: [], at: Date.now() });
    const res = await worker.fetch(new Request('https://presence.test/leaderboard', {
      method: 'POST', headers: headers('203.0.113.78'), body
    }), env);
    return { status: res.status, data: await res.json() };
  })();
  assert.equal(fixed.status, 200);
  assert.equal(db.ips.get('203.0.113.78').count, 1);
});

test('leaderboard admin cleanup deletes only listed runs behind a token and is idempotent', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const token = 'cleanup-test-token';
  const baseEnv = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, LEADERBOARD_ADMIN_TOKEN: token, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const session = await T.signDiscordSession(baseEnv, { id: '123456789012345678', username: 'RAGNAR' }, Date.now());
  const postRun = async (id, name) => {
    const body = JSON.stringify({ id, name, cls: 'bjorn', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: [], at: Date.now() });
    const res = await worker.fetch(new Request('https://presence.test/leaderboard', {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8', origin: 'https://campbellohlsen.github.io', authorization: 'Bearer ' + session }, body
    }), baseEnv);
    return res.status;
  };
  const cleanup = async (method, body, auth, env) => {
    const headers = { 'content-type': 'text/plain;charset=UTF-8' };
    if (auth != null) headers.authorization = auth;
    const init = { method, headers };
    if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const res = await worker.fetch(new Request('https://presence.test/leaderboard/cleanup', init), env || baseEnv);
    return { status: res.status, data: await res.json().catch(() => null) };
  };

  assert.equal((await postRun('clean-keep-1', 'KEEPER')), 200);
  assert.equal((await postRun('clean-drop-2', 'DROPPER')), 200);
  assert.equal((await postRun('clean-drop-3', 'DROPPER2')), 200);
  assert.equal(db.rows.size, 3);

  assert.equal((await cleanup('POST', { ids: ['clean-drop-2'] }, 'Bearer ' + token, { PRESENCE_DB: db })).status, 503, 'route is disabled without a configured token');
  assert.equal((await cleanup('POST', { ids: ['clean-drop-2'] }, null)).data.error, 'forbidden');
  assert.equal((await cleanup('POST', { ids: ['clean-drop-2'] }, 'Bearer wrong')).status, 403);
  assert.equal((await cleanup('GET', undefined, 'Bearer ' + token)).status, 405);
  assert.equal((await cleanup('POST', '{', 'Bearer ' + token)).data.error, 'bad_json');
  assert.equal((await cleanup('POST', {}, 'Bearer ' + token)).data.error, 'bad_ids');
  assert.equal((await cleanup('POST', { ids: [] }, 'Bearer ' + token)).data.error, 'bad_ids');
  assert.equal((await cleanup('POST', { ids: ['ok-id', 'bad id'] }, 'Bearer ' + token)).data.error, 'bad_ids');
  assert.equal((await cleanup('POST', { ids: Array.from({ length: T.CLEANUP_IDS_MAX + 1 }, (_, i) => 'bulk-' + i) }, 'Bearer ' + token)).data.error, 'bad_ids');
  assert.equal((await cleanup('POST', 'x'.repeat(T.CLEANUP_BODY_MAX + 1), 'Bearer ' + token)).status, 413);
  assert.equal(db.rows.size, 3, 'rejected cleanups delete nothing');

  const first = await cleanup('POST', { ids: ['clean-drop-2', 'clean-drop-3', 'missing-run-9'] }, 'Bearer ' + token);
  assert.equal(first.status, 200);
  assert.equal(first.data.ok, true);
  assert.equal(first.data.deleted, 2);
  assert.equal(first.data.count, 1);
  assert.deepEqual(Array.from(db.rows.keys()), ['clean-keep-1']);
  assert.ok(db.log.some((q) => /^DELETE FROM runs WHERE id IN \(/.test(q)));
  const again = await cleanup('POST', { ids: ['clean-drop-2'] }, 'Bearer ' + token);
  assert.equal(again.status, 200);
  assert.equal(again.data.deleted, 0);
  assert.equal(again.data.count, 1);
  assert.equal(T.constantTimeEqual('same', 'same'), true);
  assert.equal(T.constantTimeEqual('same', 'diff'), false);
  assert.equal(T.constantTimeEqual('same', 'same-longer'), false);
  assert.equal(T.cleanupAuthorized({ headers: new Headers({ authorization: 'Bearer ' + token }) }, baseEnv), true);
  assert.equal(T.cleanupAuthorized({ headers: new Headers({ authorization: token }) }, baseEnv), false);
  assert.equal(T.cleanupAuthorized({ headers: new Headers() }, baseEnv), false);
});

test('leaderboard origin, size and shape checks run before limits and stale limit rows are cleaned', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const token = await T.signDiscordSession(env, { id: '123456789012345678', username: 'RAGNAR' }, Date.now());
  const call = async (method, route, body, origin, ip) => {
    const headers = { 'content-type': 'text/plain;charset=UTF-8', authorization: 'Bearer ' + token };
    const originValue = origin === undefined ? 'https://campbellohlsen.github.io' : origin;
    if (originValue !== null) headers.origin = originValue;
    if (ip) headers['cf-connecting-ip'] = ip;
    const init = { method, headers };
    if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const res = await worker.fetch(new Request('https://presence.test' + route, init), env);
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const valid = (id, name) => ({
    id, name, cls: 'bjorn', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: [], at: Date.now()
  });
  const rateSql = () => db.log.filter((sql) => /^(SELECT|INSERT|DELETE|UPDATE)\b/.test(sql) && /leaderboard_(ips|names)/.test(sql));

  assert.equal((await call('GET', '/leaderboard', undefined, null)).status, 200);
  assert.equal(rateSql().length, 0, 'schema creation is not a rate table read');
  assert.equal((await call('POST', '/leaderboard', valid('order-1', 'ORDERA'), 'https://evil.example', '198.51.100.1')).status, 403);
  assert.equal((await call('POST', '/leaderboard', 'x'.repeat(5000), undefined, '198.51.100.1')).status, 413);
  assert.equal((await call('POST', '/leaderboard', '{', undefined, '198.51.100.1')).status, 400);
  assert.equal((await call('POST', '/leaderboard', { id: 'x' }, undefined, '198.51.100.1')).status, 400);
  assert.equal(rateSql().length, 0, 'refused requests never touch limit tables');

  // The first accepted post cleans stale limit rows.
  db.ips.set('stale-ip', { window_start: 0, count: 5 });
  db.names.set('stale-name', 0);
  const ok = await call('POST', '/leaderboard', valid('order-2', 'ORDERB'), undefined, '198.51.100.50');
  assert.equal(ok.status, 200);
  assert.equal(db.ips.has('stale-ip'), false);
  assert.equal(db.names.has('stale-name'), false);
  assert.equal(db.ips.has('198.51.100.50'), true);

  // Malformed live rows reset safely instead of blocking a legitimate run.
  db.ips.set('198.51.100.77', { window_start: 'bad', count: 'bad' });
  const fixed = await call('POST', '/leaderboard', valid('order-3', 'ORDERC'), undefined, '198.51.100.77');
  assert.equal(fixed.status, 200);
  assert.equal(db.ips.get('198.51.100.77').count, 1);
  assert.equal(typeof db.ips.get('198.51.100.77').window_start, 'number');
  db.names.set('orderd', 'bad');
  const fixedName = await call('POST', '/leaderboard', valid('order-4', 'ORDERD'), undefined, '198.51.100.78');
  assert.equal(fixedName.status, 200);
  assert.equal(typeof db.names.get('orderd'), 'number');

  // Cleanup is throttled inside RATE_CLEANUP_MS: a newly seeded old row survives the next post.
  db.names.set('still-old', 0);
  const second = await call('POST', '/leaderboard', valid('order-5', 'ORDERE'), undefined, '198.51.100.79');
  assert.equal(second.status, 200);
  assert.equal(db.names.has('still-old'), true);
});

test('worker streams request bodies with a hard byte cap and cancels oversized uploads', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const token = await T.signDiscordSession(env, { id: '123456789012345678', username: 'RAGNAR' }, Date.now());

  // Presence: a stream that could keep producing forever is cut off at the cap.
  let pulls = 0, cancelled = 0, released = 0;
  const endless = {
    method: 'POST', url: 'https://presence.test/presence',
    headers: new Headers({ origin: 'https://campbellohlsen.github.io' }),
    body: {
      getReader() {
        return {
          async read() { pulls++; return { done: false, value: new Uint8Array(200) }; },
          async cancel() { cancelled++; },
          releaseLock() { released++; }
        };
      }
    },
    async text() { throw new Error('body must stream, not be buffered'); }
  };
  const res = await worker.fetch(endless, env);
  assert.equal(res.status, 413);
  assert.equal((await res.json()).error, 'too_large');
  assert.equal(pulls, 2, 'stops at the first chunk over 256 bytes');
  assert.equal(cancelled, 1, 'the rest of the upload is cancelled');
  assert.equal(released, 1, 'the reader lock is released');
  assert.equal(db.log.filter((sql) => /^INSERT/.test(sql)).length, 0);

  // Leaderboard: the larger 4096-byte cap has the same streaming stop.
  let boardPulls = 0, boardCancelled = 0;
  const bigBoard = {
    method: 'POST', url: 'https://presence.test/leaderboard',
    headers: new Headers({ origin: 'https://campbellohlsen.github.io', authorization: 'Bearer ' + token }),
    body: {
      getReader() {
        return {
          async read() { boardPulls++; return { done: false, value: new Uint8Array(3000) }; },
          async cancel() { boardCancelled++; },
          releaseLock() {}
        };
      }
    },
    async text() { throw new Error('body must stream'); }
  };
  const boardRes = await worker.fetch(bigBoard, env);
  assert.equal(boardRes.status, 413);
  assert.equal(boardPulls, 2);
  assert.equal(boardCancelled, 1);
  assert.equal(db.rows.size, 0);
  assert.equal(db.log.filter((sql) => /leaderboard_(ips|names)/.test(sql) && !/^CREATE/.test(sql)).length, 0, 'oversized uploads never touch limit tables');

  // A valid body split at arbitrary byte boundaries (including inside a UTF-8 char) still parses.
  const raw = JSON.stringify({
    id: 'run-stream-1', name: 'é'.repeat(5), cls: 'bjorn', cycle: 1, diff: 'normal',
    score: 6000, bosses: 2, party: [], at: Date.now()
  });
  const bytes = new TextEncoder().encode(raw);
  let offset = 0;
  const chunked = {
    method: 'POST', url: 'https://presence.test/leaderboard',
    headers: new Headers({ origin: 'https://campbellohlsen.github.io', authorization: 'Bearer ' + token }),
    body: {
      getReader() {
        return {
          async read() {
            if (offset >= bytes.length) return { done: true };
            const part = bytes.slice(offset, offset + 3);
            offset += 3;
            return { done: false, value: part };
          },
          async cancel() {},
          releaseLock() {}
        };
      }
    },
    async text() { throw new Error('body must stream'); }
  };
  const okRes = await worker.fetch(chunked, env);
  assert.equal(okRes.status, 200);
  const okData = await okRes.json();
  assert.equal(okData.run.name, 'ééééé');
  assert.equal(okData.count, 1);
  assert.equal(db.rows.get('run-stream-1').name, 'ééééé');

  // Fallback .text() path keeps the UTF-8 cap, and bad streams stay 400.
  assert.deepEqual(await T.readBodyLimited({ async text() { return 'é'.repeat(130); } }, 256), { error: 'too_large', status: 413 });
  assert.deepEqual(await T.readBodyLimited({ async text() { throw new Error('boom'); } }, 256), { error: 'bad_body', status: 400 });
  assert.deepEqual(await T.readBodyLimited({ body: { getReader() { return { async read() { throw new Error('boom'); }, releaseLock() {} }; } } }, 256), { error: 'bad_body', status: 400 });
});

test('countRuns reads one aggregate row and rejects malformed counts', async () => {
  const T = (await loadWorker()).__test;
  let selected = '';
  const fake = (row) => ({ PRESENCE_DB: { prepare(sql) { selected = sql; return { async first() { return row; } }; } } });
  assert.equal(await T.countRuns(fake({ n: 7 })), 7);
  assert.equal(selected, "SELECT COUNT(*) AS n FROM runs WHERE discord_id IS NOT NULL AND TRIM(discord_id) <> ''");
  assert.equal(await T.countRuns(fake({ n: '2.9' })), 2);
  assert.equal(await T.countRuns(fake({ n: -3 })), 0);
  assert.equal(await T.countRuns(fake({ n: Infinity })), 0);
  assert.equal(await T.countRuns(fake(null)), 0);
  assert.equal(await T.countRuns(fake({})), 0);
});

test('leaderboard worker helpers clean run bodies, rows and bad inputs', async () => {
  const T = (await loadWorker()).__test;
  assert.equal(T.LEADERBOARD_MAX, 500);
  assert.equal(T.RUN_BODY_MAX, 4096);
  assert.deepEqual(T.parseRunBody('x'.repeat(4097), 0), { error: 'too_large', status: 413 });
  const wide = JSON.stringify({ id: 'wide-run-1', name: 'é'.repeat(2100) });
  assert.ok(wide.length < 4096 && new TextEncoder().encode(wide).length > 4096);
  assert.deepEqual(T.parseRunBody(wide, 0), { error: 'too_large', status: 413 });
  assert.deepEqual(T.parseRunBody('{', 0), { error: 'bad_json', status: 400 });
  assert.deepEqual(T.parseRunBody(123, 0), { error: 'bad_body', status: 400 });
  for (const bad of ['null', '[]', '"run"', '{}', '{"id":"abc"}', '{"id":"has space"}', '{"id":"../bad"}']) {
    assert.deepEqual(T.parseRunBody(bad, 0), { error: 'bad_run', status: 400 }, bad);
  }
  const ok = T.parseRunBody(JSON.stringify({
    id: 'clean-run-1', name: '  RUNE \n THE RED ', cls: 'sigrun', cycle: 1, diff: 'easy',
    score: 1234.6, bosses: 4, party: [], at: 5000
  }), 10000);
  assert.equal(ok.run.name, 'RUNE THE RED');
  assert.equal(ok.run.score, 1235);
  assert.equal(ok.run.cls, 'sigrun');
  assert.equal(ok.run.at, 5000);

  const row = T.rowToRun({ id: 'row-run-1', name: 'SIGNE', cls: 'halvar', cycle: 3, diff: 'hard', score: 777, bosses: 8, party: '{bad json', at: 4000 });
  assert.equal(row.name, 'SIGNE');
  assert.deepEqual(row.party, [], 'bad stored party JSON falls back to an empty party');
  assert.equal(row.score, 777);
  assert.equal(T.rowToRun(null), null);
  assert.equal(T.rowToRun({ id: 'bad' }), null);
  assert.equal(T.sanitizeRun(null, 0), null);
  assert.equal(T.sanitizeRun([], 0), null);
  const fallbacks = T.sanitizeRun({ id: 'fallback-1', name: null, cycle: 'x', diff: null, cls: null, score: 'x', bosses: 'x', party: 'nope', at: 'x' }, 50000);
  assert.equal(fallbacks.name, 'VIKING');
  assert.equal(fallbacks.cycle, 1);
  assert.equal(fallbacks.diff, 'normal');
  assert.equal(fallbacks.cls, 'bjorn');
  assert.equal(fallbacks.score, 0);
  assert.equal(fallbacks.bosses, 0);
  assert.deepEqual(fallbacks.party, []);
  assert.equal(fallbacks.at, 50000);
});

test('leaderboard run ids belong to their first Discord author and cannot be hijacked', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const now = Date.now();
  const tokenA = await T.signDiscordSession(env, { id: '123456789012345678', username: 'RAGNAR' }, now);
  const tokenB = await T.signDiscordSession(env, { id: '876543210987654321', username: 'RAGNAR' }, now);
  const call = async (token, body, ip) => {
    const res = await worker.fetch(new Request('https://presence.test/leaderboard', {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=UTF-8', origin: 'https://campbellohlsen.github.io', authorization: 'Bearer ' + token, 'cf-connecting-ip': ip },
      body: JSON.stringify(body)
    }), env);
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const run = { id: 'owned-run-1', name: 'RUNE', cls: 'bjorn', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: [], at: now };
  const first = await call(tokenA, run, '203.0.113.20');
  assert.equal(first.status, 200);
  const stored = db.rows.get('owned-run-1');
  assert.equal(stored.discord_id, '123456789012345678');
  assert.equal(stored.score, 2000);

  const hijack = await call(tokenB, Object.assign({}, run, { score: 999999 }), '203.0.113.21');
  assert.equal(hijack.status, 403);
  assert.equal(hijack.data.error, 'run_owned');
  assert.equal(db.rows.get('owned-run-1').score, 2000, 'a different Discord author cannot overwrite the row');
  assert.equal(db.rows.get('owned-run-1').discord_id, '123456789012345678');

  const update = await call(tokenA, Object.assign({}, run, { score: 2500 }), '203.0.113.20');
  assert.equal(update.status, 200);
  assert.equal(db.rows.get('owned-run-1').score, 2500, 'the owning author can still update the run');

  // A stored unsigned row is not an unclaimed run that any sign-in may take over.
  db.rows.set('unsigned-owned', Object.assign({}, run, { id: 'unsigned-owned', discord_id: '' }));
  const claim = await call(tokenA, Object.assign({}, run, { id: 'unsigned-owned' }), '203.0.113.22');
  assert.equal(claim.status, 403);
  assert.equal(claim.data.error, 'run_owned');
  assert.equal(db.rows.get('unsigned-owned').discord_id, '', 'the unsigned row stays untouched');
});

test('parallel posts with one name and different IPs reserve the name once', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const token = await T.signDiscordSession(env, { id: '123456789012345678', username: 'RAGNAR' }, Date.now());
  const call = async (id, ip) => {
    const res = await worker.fetch(new Request('https://presence.test/leaderboard', {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=UTF-8', origin: 'https://campbellohlsen.github.io', authorization: 'Bearer ' + token, 'cf-connecting-ip': ip },
      body: JSON.stringify({ id, name: 'PARALLEL', cls: 'bjorn', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: [], at: Date.now() })
    }), env);
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const results = await Promise.all([call('parallel-name-1', '203.0.113.31'), call('parallel-name-2', '203.0.113.32')]);
  assert.deepEqual(results.map((r) => r.status).sort((a, b) => a - b), [200, 429]);
  const refused = results.find((r) => r.status === 429);
  assert.equal(refused.data.error, 'name_cooldown');
  assert.equal(db.rows.size, 1, 'only the request that won the name reservation is stored');
  assert.equal(db.log.filter((sql) => /^INSERT INTO leaderboard_names .* WHERE /.test(sql)).length, 2, 'both posts used the guarded atomic name statement');
});

test('leaderboard worker caps scores from the game balance and rejects or hides runs that do not fit', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const token = await T.signDiscordSession(env, { id: '123456789012345678', username: 'RAGNAR' }, Date.now());
  const post = async (body, ip) => {
    const res = await worker.fetch(new Request('https://presence.test/leaderboard', {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=UTF-8', origin: 'https://campbellohlsen.github.io', authorization: 'Bearer ' + token, 'cf-connecting-ip': ip },
      body: JSON.stringify(body)
    }), env);
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const now = Date.now();
  const base = (over) => Object.assign({ id: 'cap-run-1', name: 'RUNE', cls: 'sigrun', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: [], at: now }, over || {});

  // The cap follows cycle, bosses, difficulty and party size.
  const baseC1B1 = T.scoreCapValue(1, 1, 1, 'normal');
  const capC1B1 = T.runScoreCap(1, 1, 1, 'normal');
  assert.ok(baseC1B1 > 5800000 && baseC1B1 < 6000000, 'cycle 1, one boss, normal base cap is about 5.9 million: ' + baseC1B1);
  assert.ok(capC1B1 >= baseC1B1 * 4, 'crit and double-hit allowance raises the score cap: ' + capC1B1);
  assert.ok(T.runScoreCap(1, 1, 10, 'normal') > T.runScoreCap(1, 1, 1, 'normal'));
  assert.ok(T.runScoreCap(2, 1, 5, 'normal') > T.runScoreCap(1, 1, 5, 'normal'));
  assert.ok(T.runScoreCap(1, 1, 5, 'hard') > T.runScoreCap(1, 1, 5, 'easy'));
  assert.ok(T.runScoreCap(1, 4, 5, 'normal') > T.runScoreCap(1, 2, 5, 'normal'));
  assert.equal(T.runScoreCap(999, 4, 10, 'hard'), 1000000000, 'the cap never exceeds the client clamp');
  assert.equal(T.scoreCapValue(1, 1, 10, 'normal'), 11898770);
  assert.equal(T.runScoreCap(1, 1, 10, 'normal'), 279119641);

  // A huge score is refused for its cycle and never stored.
  const huge = await post(base({ id: 'cap-huge-1', score: 1e12 }), '198.51.100.11');
  assert.equal(huge.status, 422);
  assert.equal(huge.data.error, 'score_too_high');
  // One point over the cap is refused; the exact cap is accepted.
  const justOver = await post(base({ id: 'cap-over-1', score: capC1B1 + 1 }), '198.51.100.12');
  assert.equal(justOver.status, 422);
  assert.equal(justOver.data.error, 'score_too_high');
  assert.equal(db.rows.size, 0, 'rejected scores are never stored');
  const atCap = await post(base({ id: 'cap-at-1', name: 'CAPAT', score: capC1B1 }), '198.51.100.13');
  assert.equal(atCap.status, 200);
  assert.equal(db.rows.get('cap-at-1').score, capC1B1);
  assert.equal(T.runRejectError(T.sanitizeRun(base({ score: capC1B1 + 1 }), now), now), 'score_too_high');
  assert.equal(T.runRejectError(T.sanitizeRun(base({ score: capC1B1 }), now), now), '');
  assert.ok(T.maxBoonPower(39) > 10 && T.maxBoonPower(39) < 11.5, 'boon power bound stays close to the real maximum');

  // A score that only a later cycle can reach does not fit a cycle 1 run.
  const higherCycleCap = T.runScoreCap(3, 1, 9, 'normal');
  const wrongCycle = await post(base({ id: 'cap-cycle-1', bosses: 9, score: higherCycleCap }), '198.51.100.14');
  assert.equal(wrongCycle.status, 422);
  assert.equal(wrongCycle.data.error, 'score_too_high');
  // A score below the smallest kill bonuses does not fit its bosses.
  assert.equal(T.minKillScore(10), 56000);
  const tooLow = await post(base({ id: 'cap-low-1', bosses: 10, score: 1000 }), '198.51.100.15');
  assert.equal(tooLow.status, 422);
  assert.equal(tooLow.data.error, 'score_mismatch');

  // Co-op party damage must fit the health the run can remove.
  const coop = (over) => base(Object.assign({ id: 'cap-coop-1', score: 30000, party: [{ name: 'A', cls: 'bjorn', dmg: 3000 }, { name: 'B', cls: 'halvar', dmg: 3500 }] }, over || {}));
  const badLow = await post(coop({ id: 'cap-coop-low', party: [{ name: 'A', cls: 'bjorn', dmg: 3000 }, { name: 'B', cls: 'halvar', dmg: 1200 }] }), '198.51.100.16');
  assert.equal(badLow.status, 422);
  assert.equal(badLow.data.error, 'party_damage_mismatch');
  const badHigh = await post(coop({ id: 'cap-coop-high', party: [{ name: 'A', cls: 'bjorn', dmg: 900000 }, { name: 'B', cls: 'halvar', dmg: 500 }] }), '198.51.100.17');
  assert.equal(badHigh.status, 422);
  assert.equal(badHigh.data.error, 'party_damage_mismatch');
  const goodCoop = await post(coop({ id: 'cap-coop-ok', name: 'COOPOK' }), '198.51.100.18');
  assert.equal(goodCoop.status, 200);
  const range = T.coopDamageRange(1, 2, 'normal', 1);
  assert.ok(range.min > 5900 && range.max < 18000, 'cycle 1 two-player one-boss health range is tight');
  const waveBoundary = await post(base({
    id: 'cap-coop-wave', name: 'WAVEBOUND', score: 30000,
    party: [{ name: 'A', cls: 'bjorn', dmg: Math.floor(range.min / 2) }, { name: 'B', cls: 'halvar', dmg: range.min - Math.floor(range.min / 2) }]
  }), '198.51.100.22');
  assert.equal(waveBoundary.status, 200, 'cleared co-op stage waves fit the health range');

  // Cycles whose balance cap reaches the 1e9 score clamp cannot be verified.
  assert.equal(T.runScoreCap(999, 1, 10, 'normal'), 1000000000);
  assert.ok(T.scoreCapValue(999, 1, 10, 'normal') > 1000000000);
  assert.equal(T.runRejectError(T.sanitizeRun(base({ cycle: 999, bosses: 10, score: 999999999 }), now), now), 'cycle_too_high');
  assert.equal(T.runRejectError(T.sanitizeRun(base({ cycle: 999, bosses: 10, score: 1000 }), now), now), 'cycle_too_high');
  assert.equal(T.runRejectError(T.sanitizeRun(base({ cycle: 17, bosses: 10, score: 900000000 }), now), now), '', 'cycle 17 still has a verifiable base cap');
  assert.equal(T.runRejectError(T.sanitizeRun(base({ cycle: 18, bosses: 10, score: 900000000 }), now), now), 'cycle_too_high', 'cycle 18 reaches the score clamp');
  assert.equal(T.runRejectError(T.sanitizeRun(base({ cycle: 50, bosses: 10, score: 900000000 }), now), now), 'cycle_too_high');
  const maxed = await post(base({ id: 'cap-cycle-max', name: 'MAXED', cycle: 999, bosses: 10, score: 999999999 }), '198.51.100.21');
  assert.equal(maxed.status, 422);
  assert.equal(maxed.data.error, 'cycle_too_high');
  assert.equal(db.ips.has('198.51.100.21'), false, 'an unverifiable cycle never consumes an IP slot');

  // Timestamps cannot be in the future or before the game existed.
  const future = await post(base({ id: 'cap-future-1', at: now + 3600000 }), '198.51.100.19');
  assert.equal(future.status, 422);
  assert.equal(future.data.error, 'time_mismatch');
  const ancient = await post(base({ id: 'cap-old-1', at: T.MIN_RUN_AT_MS - 1 }), '198.51.100.20');
  assert.equal(ancient.status, 422);
  assert.equal(ancient.data.error, 'time_mismatch');
  assert.equal(db.ips.has('198.51.100.20'), false, 'a rejected run never consumes an IP slot');
  assert.equal(db.rows.size, 3, 'only the accepted runs are stored');

  // Stored rows that do not fit their fields are hidden on GET.
  const storedBase = { name: 'RUNE', cls: 'sigrun', cycle: 1, diff: 'normal', score: 2000, bosses: 1, party: '[]', at: now - 1000, discord_id: '123456789012345678' };
  db.rows.set('stored-huge', Object.assign({ id: 'stored-huge' }, storedBase, { score: 900000000 }));
  db.rows.set('stored-wrong-cycle', Object.assign({ id: 'stored-wrong-cycle' }, storedBase, { bosses: 9, score: 500000000 }));
  db.rows.set('stored-future', Object.assign({ id: 'stored-future' }, storedBase, { at: now + 3600000 }));
  db.rows.set('stored-cycle-max', Object.assign({ id: 'stored-cycle-max' }, storedBase, { cycle: 999, bosses: 10, score: 1000000000 }));
  db.rows.set('stored-good', Object.assign({ id: 'stored-good' }, storedBase, { score: 5000, at: now - 2000 }));
  const list = await worker.fetch(new Request('https://presence.test/leaderboard'), env);
  const data = await list.json();
  assert.deepEqual(data.runs.map((r) => r.id).sort(), ['cap-at-1', 'cap-coop-ok', 'cap-coop-wave', 'stored-good'], 'invalid stored rows stay hidden and valid rows show');
});

test('leaderboard worker keeps the newest and best runs per Discord account and hides the rest', async () => {
  const mod = await loadWorker();
  const worker = mod.default;
  const T = mod.__test;
  const db = makeFakeBoardD1();
  const env = { PRESENCE_DB: db, PRESENCE_CLEANUP_MS: 60000, DISCORD_OAUTH2: 'test-oauth2-secret-value' };
  const now = Date.now();
  assert.equal(T.ACCOUNT_RUNS_MAX, 10);
  const ownerA = '111111111111111111';
  const ownerB = '222222222222222222';
  const seed = (id, owner, score, at) => db.rows.set(id, {
    id, name: 'RUNE', cls: 'sigrun', cycle: 1, diff: 'normal', score, bosses: 1, party: '[]', at, discord_id: owner
  });
  // Account A has 12 runs; its best is the oldest, 11 newer runs follow.
  seed('acct-best', ownerA, 1500000, now - 120000);
  for (let i = 0; i < 11; i++) seed('acct-new-' + i, ownerA, 100000 + i * 1000, now - 100000 + i * 1000);
  seed('other-best', ownerB, 900000, now - 5000);
  seed('other-new', ownerB, 800000, now - 1000);
  const first = await worker.fetch(new Request('https://presence.test/leaderboard'), env);
  const firstData = await first.json();
  const firstIds = firstData.runs.map((r) => r.id);
  assert.equal(firstIds.length, 12, 'ten runs for account A and two for account B');
  assert.ok(firstIds.includes('acct-best'), 'the best run is kept even when it is the oldest');
  assert.ok(firstIds.includes('acct-new-10') && firstIds.includes('acct-new-2'), 'the newest nine runs are kept');
  assert.equal(firstIds.includes('acct-new-1'), false, 'older runs past the limit are hidden');
  assert.equal(firstIds.includes('acct-new-0'), false, 'older runs past the limit are hidden');
  assert.ok(firstIds.includes('other-best') && firstIds.includes('other-new'), 'another account keeps both runs');
  assert.equal(firstData.runs.every((r) => r.discordId === undefined), true, 'Discord ids stay hidden');

  // Posting another run is accepted; the board keeps the newest nine and the best.
  const tokenA = await T.signDiscordSession(env, { id: ownerA, username: 'RUNE' }, now);
  const posted = await worker.fetch(new Request('https://presence.test/leaderboard', {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=UTF-8', origin: 'https://campbellohlsen.github.io', authorization: 'Bearer ' + tokenA, 'cf-connecting-ip': '198.51.100.40' },
    body: JSON.stringify({ id: 'acct-newest-post', name: 'RUNE', cls: 'sigrun', cycle: 1, diff: 'normal', score: 70000, bosses: 1, party: [], at: now })
  }), env);
  assert.equal(posted.status, 200);
  const second = await worker.fetch(new Request('https://presence.test/leaderboard'), env);
  const secondData = await second.json();
  const secondIds = secondData.runs.map((r) => r.id);
  assert.equal(secondIds.length, 12);
  assert.ok(secondIds.includes('acct-newest-post') && secondIds.includes('acct-best'));
  assert.equal(secondIds.includes('acct-new-2'), false, 'the oldest non-best run is hidden again');
  assert.ok(secondIds.includes('acct-new-3'), 'the ninth newest other run stays visible');
  assert.equal(secondIds.filter((id) => id.indexOf('acct-') === 0).length, 10, 'one account never shows more than ten runs');
});

test('presence client ignores an old in-flight beat after stop and restart', async () => {
  const pending = [];
  const fakeFetch = (url, init) => new Promise((resolve) => pending.push({ body: JSON.parse(init.body), resolve }));
  const p = P.createPresence({ endpoint: 'https://example.test/presence', heartbeatMs: 100000, fetch: fakeFetch });
  p.start();
  await delay(5);
  assert.equal(pending.length, 1, 'first start sends one beat');
  const firstSession = p.getSessionId();
  p.stop();
  await delay(5);
  assert.equal(pending.length, 2, 'stop sends a keepalive leave');
  assert.equal(pending[1].body.leave, true);
  p.start();
  await delay(5);
  assert.equal(pending.length, 3, 'restart sends a new beat even while the old beat is unresolved');
  assert.notEqual(p.getSessionId(), firstSession);
  pending[2].resolve({ ok: true, json: async () => ({ count: 4, ttlMs: 20000 }) });
  await delay(10);
  assert.equal(p.getState(), 'online');
  assert.equal(p.getCount(), 4);
  pending[1].resolve({ ok: true, json: async () => ({ count: 0, ttlMs: 20000 }) });
  await delay(5);
  pending[0].resolve({ ok: true, json: async () => ({ count: 99, ttlMs: 20000 }) });
  await delay(10);
  assert.equal(p.getState(), 'online');
  assert.equal(p.getCount(), 4, 'the old session reply cannot overwrite the new session count');
  assert.equal(pending.length, 3, 'the stale completion does not schedule another heartbeat');
  p.stop();
  await delay(5);
  const last = pending[pending.length - 1];
  assert.equal(last.body.leave, true);
  last.resolve({ ok: true, json: async () => ({ count: 0, ttlMs: 20000 }) });
  await delay(5);
});

test('leaderboard worker wave balance matches Core.stageWaveSpec for every wave shape', async () => {
  const mod = await loadWorker();
  const T = mod.__test;
  const Core = require(path.join(root, 'js/core.js'));
  for (const cycle of [1, 2, 3, 4, 6, 10]) {
    for (const party of [1, 2, 3, 4]) {
      for (const wave of [0, 1, 2]) {
        for (let boss = 0; boss < 10; boss++) {
          const core = Core.stageWaveSpec(cycle, party, wave, boss);
          const worker = T.waveSpec(cycle, party, wave, boss);
          assert.equal(worker.count, core.count, `count c${cycle} p${party} w${wave} b${boss}`);
          assert.equal(worker.ranged, core.rangedCount, `ranged c${cycle} p${party} w${wave} b${boss}`);
          assert.equal(worker.melee, core.count - core.rangedCount, `melee c${cycle} p${party} w${wave} b${boss}`);
          assert.equal(worker.respawns, core.respawnCap, `respawns c${cycle} p${party} w${wave} b${boss}`);
          assert.equal(worker.total, core.total, `total c${cycle} p${party} w${wave} b${boss}`);
          assert.equal(worker.scheduled, core.scheduled, `scheduled c${cycle} p${party} w${wave} b${boss}`);
          assert.equal(worker.hpMul, core.hpMul, `hpMul c${cycle} p${party} w${wave} b${boss}`);
          assert.equal(worker.liveCap, core.liveCap, `liveCap c${cycle} p${party} w${wave} b${boss}`);
          assert.equal(worker.boss, core.boss, `boss c${cycle} p${party} w${wave} b${boss}`);
        }
      }
    }
  }
  const wavesHp = [0, 1, 2].reduce((sum, w) => {
    const hp = T.waveEnemyHp(1, 2, 'normal', 0, w);
    return { minFull: sum.minFull + hp.minFull, full: sum.full + hp.full };
  }, { minFull: 0, full: 0 });
  assert.deepEqual(wavesHp, { minFull: 4617, full: 5420 }, 'two-player stage waves include openings, timed foes and replacements');
  const range = T.coopDamageRange(1, 2, 'normal', 1);
  assert.ok(range.min <= wavesHp.minFull + T.bossBaseMaxHp(0, 1, 2, 'normal', 3), 'cleared stage health fits inside the co-op range');
  const lateParts = [0, 1, 2].reduce((sum, w) => {
    const hp = T.waveEnemyHp(1, 2, 'normal', 9, w);
    return { minFull: sum.minFull + hp.minFull, full: sum.full + hp.full };
  }, { minFull: 0, full: 0 });
  const lateRange = T.coopDamageRange(1, 2, 'normal', 10);
  assert.ok(lateRange.max >= lateParts.full + T.bossBaseMaxHp(9, 1, 2, 'normal', 39), 'late-boss co-op damage range includes the raised wave totals');
  assert.equal(T.waveSpec(1, 1, 2, 9).total, 29, 'boss 10 final wave total adds one foe per boss');
  assert.equal(T.waveSpec(1, 1, 2, 9).count, 9, 'boss 10 final wave opening stays small');
  assert.equal(T.waveSpec(1, 1, 2, 9).liveCap, 15, 'boss 10 live cap is fifteen');
  const base = T.scoreCapValue(1, 1, 10, 'normal');
  const limit = T.runScoreCap(1, 1, 10, 'normal');
  assert.ok(limit > base * 3, 'crit and double-hit ceiling allows legal critical damage');
});

test('leaderboard worker keeps ten runs for an account when the best run is also the newest', async () => {
  const mod = await loadWorker();
  const T = mod.__test;
  const entries = [];
  for (let i = 0; i < 12; i++) {
    entries.push({ discord: 'owner-a', run: { id: 'recent-' + i, score: i === 11 ? 2000000 : 100000 + i, at: 1000 + i } });
  }
  entries.push({ discord: 'owner-b', run: { id: 'other-0', score: 50000, at: 2000 } });
  const visible = T.boardVisibleEntries(entries).map((e) => e.run.id);
  const own = visible.filter((id) => id.indexOf('recent-') === 0);
  assert.equal(own.length, 10, 'best plus newest nine others, never nine total');
  assert.ok(own.includes('recent-11'), 'the best run stays visible');
  assert.ok(own.includes('recent-10') && own.includes('recent-2'), 'the newest nine non-best runs stay visible');
  assert.equal(own.includes('recent-1') || own.includes('recent-0'), false, 'older runs past the limit are hidden');
  assert.ok(visible.includes('other-0'), 'another account is unaffected');
});

test('Discord auth popup and error pages allow their own styled content under CSP', async () => {
  const mod = await loadWorker();
  const T = mod.__test;
  const popup = T.popupResultPage('https://campbellohlsen.github.io', {
    type: 'ironblood-discord-auth', ok: true, code: 'a'.repeat(32), nonce: 'n'.repeat(16)
  });
  const popupHtml = await popup.text();
  const popupCsp = popup.headers.get('content-security-policy') || '';
  const popupStyle = /style-src 'nonce-([^']+)'/.exec(popupCsp);
  const popupScript = /script-src 'nonce-([^']+)'/.exec(popupCsp);
  assert.ok(popupStyle && popupScript, 'CSP names nonces for scripts and styles');
  assert.equal(popupStyle[1], popupScript[1], 'one nonce covers both tags');
  assert.ok(popupHtml.includes('<style nonce="' + popupStyle[1] + '">'), 'popup style carries the CSP nonce');
  assert.ok(popupHtml.includes('<script nonce="' + popupScript[1] + '">'), 'popup script keeps its nonce');
  assert.equal(/unsafe-inline/.test(popupCsp), false, 'no unsafe-inline fallback');
  const error = T.authErrorPage(400, 'bad sign-in');
  const errorHtml = await error.text();
  const errorCsp = error.headers.get('content-security-policy') || '';
  const errorStyle = /style-src 'nonce-([^']+)'/.exec(errorCsp);
  assert.ok(errorStyle, 'error page CSP allows a nonced style');
  assert.ok(errorHtml.includes('<style nonce="' + errorStyle[1] + '">'), 'error page style carries the CSP nonce');
});
