'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/leaderboard.js');

test('mergeRuns merges local and shared runs, dedupes by id and sorts like the board', () => {
  assert.deepEqual(L.mergeRuns([], []), []);
  assert.deepEqual(L.mergeRuns(null, undefined), []);
  const local = [
    { id: 'local-1', name: 'RUNE', score: 100, at: 5 },
    { id: 'same-id', name: 'LOCAL DUP', score: 50, at: 6 }
  ];
  const remote = [
    { id: 'remote-1', name: 'SIGNE', score: 200, at: 4 },
    { id: 'same-id', name: 'REMOTE DUP', score: 50, at: 6 },
    { id: 'tie-b', name: 'TIE B', score: 100, at: 5 },
    { id: 'tie-a', name: 'TIE A', score: 100, at: 5 }
  ];
  const out = L.mergeRuns(local, remote);
  assert.deepEqual(out.map(r => r.id), ['remote-1', 'tie-b', 'tie-a', 'local-1', 'same-id']);
  assert.equal(out.find(r => r.id === 'same-id').name, 'REMOTE DUP', 'shared entry wins on an id match');
  assert.equal(local.length, 2, 'local list is not changed');
  assert.equal(remote.length, 4, 'shared list is not changed');
  // All player names are kept; no filter by the current local name.
  const names = L.mergeRuns(
    [{ id: 'a1', name: 'BJORN', score: 10, at: 1 }],
    [{ id: 'b1', name: 'HALVAR', score: 20, at: 2 }, { id: 'c1', name: 'SLUG', score: 30, at: 3 }]
  ).map(r => r.name);
  assert.deepEqual(names, ['SLUG', 'HALVAR', 'BJORN']);
  // Odd entries and prototype-like ids stay safe.
  const proto = L.mergeRuns([{ id: '__proto__', score: 1, at: 1 }], [null, {}, { id: '' }, { id: 'ok-1', score: 2, at: 2 }]);
  assert.deepEqual(proto.map(r => r.id), ['ok-1', '__proto__']);
  assert.equal({}.polluted, undefined);
});

test('parseRunsResponse accepts only a runs array', () => {
  const list = [{ id: 'ok-1' }];
  assert.equal(L.parseRunsResponse({ runs: list }), list);
  assert.deepEqual(L.parseRunsResponse({ runs: [] }), []);
  for (const bad of [null, undefined, [], {}, { runs: null }, { runs: 'nope' }, { runs: {} }, 'runs']) {
    assert.equal(L.parseRunsResponse(bad), null);
  }
});

test('fetchRuns reads the shared board without credentials and rejects bad replies', async () => {
  assert.equal(L.ENDPOINT, 'https://ironblood-presence-qga9kt.freebuff.site/leaderboard');
  assert.equal(L.TIMEOUT_MS, 7000);
  const calls = [];
  const runs = [{ id: 'r-1', name: 'RUNE', score: 100 }, { id: 'r-2', name: 'SIGNE', score: 50 }];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, json: async () => ({ runs, limit: 500 }) };
  };
  const got = await L.fetchRuns({ endpoint: 'https://example.test/leaderboard', fetch: fakeFetch });
  assert.deepEqual(got, runs);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://example.test/leaderboard');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Accept, 'application/json');
  assert.equal(calls[0].init.cache, 'no-store');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.body, undefined);
  assert.ok(calls[0].init.signal, 'request carries an abort signal for the timeout');

  await assert.rejects(L.fetchRuns({ endpoint: 'https://example.test/leaderboard', fetch: async () => ({ ok: true, json: async () => ({ nope: true }) }) }), /bad leaderboard reply/);
  await assert.rejects(L.fetchRuns({ endpoint: 'https://example.test/leaderboard', fetch: async () => ({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }) }) }), /bad status/);
  await assert.rejects(L.fetchRuns({ endpoint: 'https://example.test/leaderboard', fetch: async () => { throw new Error('network down'); } }), /network down/);

  // A hanging request aborts after the timeout instead of waiting forever.
  const hanging = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new Error('aborted')));
  });
  await assert.rejects(L.fetchRuns({ endpoint: 'https://example.test/leaderboard', fetch: hanging, timeoutMs: 15 }), /aborted/);
});

test('known audit/soak run ids are filtered and the opt-in local board never touches the network', async () => {
  const known = L.KNOWN_TEST_RUN_IDS[0];
  assert.equal(L.isKnownTestRun(known), true);
  assert.equal(L.isKnownTestRun('probe-anything'), true, 'probe prefix is test data');
  assert.equal(L.isKnownTestRun('my7zy142-ga4cn9'), true);
  assert.equal(L.isKnownTestRun('real-player-run-1'), false);
  assert.equal(L.isKnownTestRun(null), false);
  const kept = { id: 'real-player-run-1', name: 'RUNE', score: 20, at: 5 };
  const filtered = L.filterTestRuns([kept, { id: known, name: 'OLD', score: 99 }, { id: 'probe-2', name: 'PROBE', score: 50 }, null]);
  assert.deepEqual(filtered, [kept]);
  assert.deepEqual(L.filterTestRuns(null), []);
  const merged = L.mergeRuns([kept, { id: known, name: 'LOCAL OLD', score: 100 }], [{ id: 'probe-9', name: 'PROBE', score: 90 }, { id: 'remote-real-2', name: 'SIGNE', score: 30 }]);
  assert.deepEqual(merged.map((r) => r.id), ['remote-real-2', 'real-player-run-1']);
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    return { ok: true, json: async () => ({ runs: [kept, { id: known, name: 'OLD', score: 99 }, { id: 'probe-3', name: 'P', score: 80 }] }) };
  };
  const fetched = await L.fetchRuns({ endpoint: 'https://example.test/leaderboard', fetch: fakeFetch });
  assert.deepEqual(fetched.map((r) => r.id), ['real-player-run-1']);
  assert.equal(calls, 1);

  calls = 0;
  const localOnly = { endpoint: 'https://example.test/leaderboard', fetch: fakeFetch, localMode: true };
  assert.deepEqual(await L.fetchRuns(localOnly), []);
  assert.equal(calls, 0, 'local mode never fetches the shared board');
  const submitted = await L.submitRun(kept, localOnly);
  assert.equal(submitted, kept);
  assert.equal(calls, 0, 'local mode never posts a run');

  // The URL opt-in and stored opt-in also select local mode.
  const hadLocation = Object.prototype.hasOwnProperty.call(globalThis, 'location');
  const oldLocation = globalThis.location;
  const hadStorage = Object.prototype.hasOwnProperty.call(globalThis, 'localStorage');
  const oldStorage = globalThis.localStorage;
  try {
    Object.defineProperty(globalThis, 'location', { value: { search: '?board=local' }, configurable: true });
    assert.equal(L.isLocalMode(), true, '?board=local enables local mode');
    Object.defineProperty(globalThis, 'location', { value: { search: '?board=shared' }, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: { getItem(k) { return k === L.BOARD_MODE_KEY ? 'local' : null; } }, configurable: true });
    assert.equal(L.isLocalMode(), true, 'stored board mode enables local mode');
    Object.defineProperty(globalThis, 'localStorage', { value: { getItem() { throw new Error('blocked'); } }, configurable: true });
    assert.equal(L.isLocalMode(), false, 'blocked storage falls back to shared mode');
  } finally {
    if (hadLocation) globalThis.location = oldLocation; else delete globalThis.location;
    if (hadStorage) globalThis.localStorage = oldStorage; else delete globalThis.localStorage;
  }
  assert.equal(L.LOCAL_STATUS, 'LOCAL BOARD · AUDIT MODE — NOT SHARED');
});

test('submitRun posts a finished run as text/plain JSON and accepts only an ok reply', async () => {
  const calls = [];
  const run = { id: 'run-1234', name: 'RUNE', cls: 'halvar', cycle: 1, diff: 'normal', score: 27100, bosses: 10, party: [], at: 1790000000000 };
  const saved = Object.assign({}, run, { score: 27100 });
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, json: async () => ({ ok: true, run: saved, count: 3 }) };
  };
  const got = await L.submitRun(run, { endpoint: 'https://example.test/leaderboard', fetch: fakeFetch });
  assert.deepEqual(got, saved);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://example.test/leaderboard');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'text/plain;charset=UTF-8');
  assert.equal(calls[0].init.headers.Authorization, undefined, 'no auth header without a token');
  assert.equal(calls[0].init.cache, 'no-store');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.deepEqual(JSON.parse(calls[0].init.body), run);

  const token = 'c'.repeat(32) + '.' + 's'.repeat(32);
  await L.submitRun(run, { endpoint: 'https://example.test/leaderboard', fetch: fakeFetch, token });
  assert.equal(calls[1].init.headers.Authorization, 'Bearer ' + token);
  assert.equal(calls[1].init.headers['Content-Type'], 'text/plain;charset=UTF-8');

  let touched = 0;
  const never = async () => { touched++; return { ok: true, json: async () => ({ ok: true, run }) }; };
  for (const bad of [null, undefined, 'x', 42, []]) {
    await assert.rejects(L.submitRun(bad, { endpoint: 'https://example.test/leaderboard', fetch: never }), /bad run/);
  }
  assert.equal(touched, 0, 'bad local input never reaches the network');
  await assert.rejects(L.submitRun(run, { endpoint: 'https://example.test/leaderboard', fetch: async () => ({ ok: true, json: async () => ({ ok: false }) }) }), /bad submit reply/);
  await assert.rejects(L.submitRun(run, { endpoint: 'https://example.test/leaderboard', fetch: async () => ({ ok: true, json: async () => ({ ok: true }) }) }), /bad submit reply/);
  await assert.rejects(L.submitRun(run, { endpoint: 'https://example.test/leaderboard', fetch: async () => ({ ok: false, status: 403, json: async () => ({ error: 'origin_not_allowed' }) }) }), /bad status/);
  await assert.rejects(
    L.submitRun(run, { endpoint: 'https://example.test/leaderboard', fetch: async () => ({ ok: false, status: 401, json: async () => ({ error: 'discord_sign_in_required', message: 'Sign in with Discord to post a score.' }) }) }),
    (err) => /discord sign-in required/.test(err.message) && err.code === 'discord_sign_in_required' && err.status === 401
  );
});
