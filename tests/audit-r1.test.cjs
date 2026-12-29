/* Audit round 1 checks: spawn blocker gap, presence stop cleanup, dead code.
   Run: node --test tests/audit-r1.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../js/core.js');
const P = require('../js/presence.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const ARENA = { cx: 640, cy: 462, rx: 560, ry: 224 };
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('Core.placeStageSpawns keeps the full gap from live enemy blockers', () => {
  // With random 0.5 the sampled point is (262.4, 462). A blocker 54 px away
  // passes the old obstacle check (22 + 22) but fails the 24 px blocker gap.
  const randomPoint = { x: 640 - (560 - 22 - 4) * Math.SQRT1_2, y: 462 };
  const blocker = { x: randomPoint.x + 54, y: 462, r: 22 };
  const player = { x: 640, y: 620 };
  const pts = Core.placeStageSpawns({
    arena: ARENA, players: [player], radii: [22],
    blockers: [blocker], minPlayerDist: 150, gap: 24, tries: 1, random: () => 0.5
  });
  assert.equal(pts.length, 1);
  const d = Math.hypot(pts[0].x - blocker.x, pts[0].y - blocker.y);
  assert.ok(d >= 22 + 22 + 24 - 1e-6, 'replacement clears the blocker by both radii plus gap, got ' + d.toFixed(2));
  assert.ok(Math.hypot(pts[0].x - player.x, pts[0].y - player.y) >= 150 - 1e-6, 'still clear of the player');
});

test('stage spawn planner passes extra live enemies as gap blockers, not static obstacles', () => {
  assert.match(game, /function planStageSpawns\(count, rangedCount, blockers\) \{[\s\S]*?obstacles: stageSpawnObstacles\(\), blockers: blockers \|\| \[\]/);
  assert.match(game, /const pts = planStageSpawns\(1, kind === 'ranged' \? 1 : 0, blockers\);/);
});

test('stopping presence aborts an in-flight heartbeat and clears its timeout', async () => {
  const realSetTimeout = global.setTimeout;
  const realClearTimeout = global.clearTimeout;
  const live = new Set();
  const created = [];
  global.setTimeout = function (fn, ms, ...rest) {
    const rec = { id: 0, ms };
    const id = realSetTimeout(function () { live.delete(id); fn(); }, ms, ...rest);
    rec.id = id;
    live.add(id);
    created.push(rec);
    return id;
  };
  global.clearTimeout = function (id) {
    live.delete(id);
    return realClearTimeout(id);
  };
  const fakeFetch = (url, init) => {
    const body = JSON.parse(init.body);
    if (body.leave) return Promise.resolve({ ok: true, json: async () => ({ count: 0 }) });
    return new Promise((resolve, reject) => {
      if (init.signal) init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    });
  };
  try {
    const p = P.createPresence({
      endpoint: 'https://example.test/presence', heartbeatMs: 100000, timeoutMs: 60000,
      fetch: fakeFetch
    });
    p.start();
    const heartbeatTimeout = created.find((r) => r.ms === 60000);
    assert.ok(heartbeatTimeout, 'heartbeat timeout was scheduled');
    assert.ok(live.has(heartbeatTimeout.id), 'heartbeat timeout is live while the request runs');
    p.stop();
    assert.equal(live.has(heartbeatTimeout.id), false, 'stop clears the heartbeat timeout');
    assert.equal(p.getState(), 'checking', 'aborted heartbeat does not emit an offline result');
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(live.size, 0, 'leave request timeout clears after its reply');
  } finally {
    global.setTimeout = realSetTimeout;
    global.clearTimeout = realClearTimeout;
  }
});

test('presence stop aborts only the active heartbeat and a restart keeps working', async () => {
  const signals = [];
  const bodies = [];
  const fakeFetch = (url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    if (body.leave) return Promise.resolve({ ok: true, json: async () => ({ count: 0 }) });
    signals.push(init.signal);
    if (signals.length === 1) {
      return new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    return Promise.resolve({ ok: true, json: async () => ({ count: 7 }) });
  };
  const p = P.createPresence({
    endpoint: 'https://example.test/presence', heartbeatMs: 100000, timeoutMs: 100000,
    fetch: fakeFetch
  });
  p.start();
  assert.equal(signals.length, 1);
  assert.equal(signals[0].aborted, false);
  p.stop();
  assert.equal(signals[0].aborted, true, 'in-flight heartbeat is aborted on stop');
  await delay(10);
  assert.ok(bodies.some((b) => b.leave === true), 'leave request still goes out');
  assert.equal(p.getState(), 'checking');

  p.start();
  await delay(10);
  assert.equal(signals.length, 2);
  assert.equal(p.getState(), 'online');
  assert.equal(p.getCount(), 7);
  p.stop();
  await delay(10);
});

test('game.js has no dead duplicate wave normalizer', () => {
  assert.equal(/\bnormalizeStageWave\b/.test(game), false, 'only Core.stageWaveIndex normalizes waves');
  assert.match(game, /function spawnStageEnemies\(index, wave\) \{\s*enemies = \[\];\s*const wv = Core\.stageWaveIndex\(wave\);/);
});
