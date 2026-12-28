'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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
  const db = {
    rows,
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...values) { args = values; return stmt; },
        async run() {
          if (/^CREATE (TABLE|INDEX)/.test(sql)) return {};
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
  const worker = (await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))).default;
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
