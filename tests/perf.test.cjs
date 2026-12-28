/* Performance tests for hot helpers in js/core.js.
   Ceilings are deliberately generous (about 10x slower than a normal laptop)
   so the suite catches real regressions, not machine noise.
   The browser update/draw loop is measured separately with tools/browser-perf.js.
   Run: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function timed(fn) {
  const t0 = process.hrtime.bigint();
  fn();
  return Number(process.hrtime.bigint() - t0) / 1e6; // ms
}

test('perf: 20k boon card rolls stay fast (upgrade screen path)', () => {
  const r = lcg(7);
  const classes = ['bjorn', 'astrid', 'halvar', 'sigrun'];
  let total = 0;
  const ms = timed(() => {
    for (let i = 0; i < 20000; i++) total += C.rollUpgradesFor(classes[i & 3], 3, r).length;
  });
  assert.equal(total, 60000);
  assert.ok(ms < 2000, `rollUpgradesFor x20000 took ${ms.toFixed(1)} ms`);
});

test('perf: 1M ground-hit tests stay fast (marker collision path)', () => {
  const dir = { x: 0.7071, y: 0.7071 };
  let hits = 0;
  const ms = timed(() => {
    for (let i = 0; i < 250000; i++) {
      const px = 600 + (i % 80), py = 300 + (i % 60);
      if (C.inCircle(px, py, 640, 320, 70)) hits++;
      if (C.inLine(px, py, 600, 300, dir, 120, 36)) hits++;
      if (C.inCone(px, py, 600, 300, 0.4, 0.5, 140)) hits++;
      if (C.inRing(px, py, 640, 320, 90, 18)) hits++;
    }
  });
  assert.ok(hits > 0);
  assert.ok(ms < 2000, `1M shape tests took ${ms.toFixed(1)} ms`);
});

test('perf: 100k weighted picks and 10k save parses stay fast', () => {
  const r = lcg(11);
  const entries = [['a', 5], ['b', 4], ['c', 3], ['d', 2], ['e', 1]];
  let sum = 0;
  const pickMs = timed(() => { for (let i = 0; i < 100000; i++) sum += C.weightedPick(entries, r).length; });
  assert.ok(sum > 0);
  assert.ok(pickMs < 1000, `100k weightedPick took ${pickMs.toFixed(1)} ms`);
  const raw = JSON.stringify({ cycle: 3, highestBoss: 5, upgrades: ['vigor', 'sweep'], name: 'QA', class: 'halvar', difficulty: 'hard' });
  const opts = { upgradeIds: ['vigor', 'sweep'], classIds: ['bjorn', 'astrid', 'halvar', 'sigrun'], difficultyIds: ['easy', 'normal', 'hard'], bossCount: 10 };
  const parseMs = timed(() => { for (let i = 0; i < 10000; i++) C.parseSave(raw, opts); });
  assert.ok(parseMs < 1500, `10k parseSave took ${parseMs.toFixed(1)} ms`);
});

test('perf: 1M boon scale computations stay fast (HUD and boss scaling path)', () => {
  const byId = { vigor: { power: 0.30 }, sweep: { power: 0.14 }, hide: { power: 0.15 } };
  const party = [{ upgrades: ['vigor', 'sweep'] }, { upgrades: ['hide'] }];
  let p = 0;
  const ms = timed(() => {
    for (let i = 0; i < 1000000; i++) {
      const s = C.boonScaleFor(party, byId);
      p = s.hpMul;
    }
  });
  assert.ok(p > 1);
  assert.ok(ms < 4000, `1M boonScaleFor took ${ms.toFixed(1)} ms`);
});

test('perf: projectile flight and colour sanitising stay fast on the render path', () => {
  let sum = 0, col = '';
  const ms = timed(() => {
    for (let i = 0; i < 300000; i++) {
      const f = C.projectileFlight(i * 0.016, i % 7);
      sum += f.lift + f.shadow;
      col = C.safeColor(i % 2 === 0 ? '#ff8a3a' : 'bad;color:red', '#ffb066');
    }
  });
  assert.ok(sum > 0);
  assert.equal(col, '#ffb066');
  assert.ok(ms < 1500, `300k flight/safeColor calls took ${ms.toFixed(1)} ms`);
});

test('perf: co-op input signatures and snapshot refresh checks stay fast (20 Hz path)', () => {
  // guestSendInput and hostSendSnapshot call these at up to 20 Hz per player.
  const msg = { x: 0.5, y: -0.5, a: 1.2, atk: true, blk: false, tap: 0, d: false };
  let signed = 0;
  const sigMs = timed(() => {
    for (let i = 0; i < 200000; i++) {
      msg.x = (i % 100) / 100;
      if (C.inputSignature(msg).length) signed++;
    }
  });
  assert.equal(signed, 200000);
  assert.ok(sigMs < 1500, `200k inputSignature took ${sigMs.toFixed(1)} ms`);
  let fulls = 0, lastFull = 0, lastSig = '';
  const fullMs = timed(() => {
    for (let i = 0; i < 200000; i++) {
      const now = i * 5;
      const sig = 'party';
      if (C.needsFullSnapshot(sig, lastSig, now, lastFull, 1000)) { fulls++; lastSig = sig; lastFull = now; }
    }
  });
  assert.ok(fulls > 0);
  assert.ok(fullMs < 500, `200k needsFullSnapshot took ${fullMs.toFixed(1)} ms`);
});
