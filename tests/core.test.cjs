/* Unit, edge-case and integration tests for js/core.js (pure game rules).
   Run: node --test tests/
   Coverage: node --test --experimental-test-coverage tests/core.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

/** Deterministic pseudo-random source (LCG) returning 0..1. */
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const UPGRADE_BY_ID = {
  vigor: { power: 0.30 }, sweep: { power: 0.14 }, whetstone: { power: 0.25 },
  hide: { power: 0.15 }, nospec: {}
};
const CLASS_IDS = ['bjorn', 'astrid', 'halvar', 'sigrun'];
const DIFF_IDS = ['easy', 'normal', 'hard'];
const SAVE_OPTS = { upgradeIds: Object.keys(UPGRADE_BY_ID), classIds: CLASS_IDS, difficultyIds: DIFF_IDS, bossCount: 10 };

/* ---------------- math and formatting ---------------- */

test('clamp keeps values inside the range and passes through inside values', () => {
  assert.equal(C.clamp(5, 0, 10), 5);
  assert.equal(C.clamp(-1, 0, 10), 0);
  assert.equal(C.clamp(11, 0, 10), 10);
  assert.equal(C.clamp(0, 0, 10), 0);
  assert.equal(C.clamp(10, 0, 10), 10);
});

test('lerp interpolates at 0, half and 1', () => {
  assert.equal(C.lerp(10, 20, 0), 10);
  assert.equal(C.lerp(10, 20, 0.5), 15);
  assert.equal(C.lerp(10, 20, 1), 20);
  assert.equal(C.lerp(-4, 4, 0.25), -2);
});

test('angDiff returns the shortest signed angle', () => {
  assert.ok(Math.abs(C.angDiff(0, 0)) < 1e-12);
  assert.ok(Math.abs(C.angDiff(0.5, 0) - 0.5) < 1e-12);
  assert.ok(Math.abs(C.angDiff(0, Math.PI / 2) + Math.PI / 2) < 1e-12);
  // wrap across the -PI / PI seam
  assert.ok(Math.abs(C.angDiff(3.0, -3.0) - (6.0 - 2 * Math.PI)) < 1e-12);
  assert.ok(Math.abs(C.angDiff(2 * Math.PI, 0)) < 1e-12);
  assert.ok(Math.abs(Math.abs(C.angDiff(Math.PI, 0)) - Math.PI) < 1e-12);
});

test('formatScore uses thousands separators', () => {
  assert.equal(C.formatScore(0), '0');
  assert.equal(C.formatScore(999), '999');
  assert.equal(C.formatScore(1000), '1,000');
  assert.equal(C.formatScore(1234567), '1,234,567');
  assert.equal(C.formatScore(-1500), '-1,500');
  assert.equal(C.formatScore(12.4), '12');
});

test('formatTime formats minutes and padded seconds', () => {
  assert.equal(C.formatTime(0), '0:00');
  assert.equal(C.formatTime(9), '0:09');
  assert.equal(C.formatTime(59.9), '0:59');
  assert.equal(C.formatTime(60), '1:00');
  assert.equal(C.formatTime(3599), '59:59');
  assert.equal(C.formatTime(3600), '60:00');
  // Bad or negative input never prints NaN or a backwards clock.
  assert.equal(C.formatTime(-5), '0:00');
  assert.equal(C.formatTime(NaN), '0:00');
  assert.equal(C.formatTime(Infinity), '0:00');
  assert.equal(C.formatTime(undefined), '0:00');
  assert.equal(C.formatTime('61.9'), '1:01');
});

test('escapeHtml escapes every special character and handles null/undefined', () => {
  assert.equal(C.escapeHtml(null), '');
  assert.equal(C.escapeHtml(undefined), '');
  assert.equal(C.escapeHtml(0), '0');
  assert.equal(C.escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(C.escapeHtml("Tom & 'Jerry'"), 'Tom &amp; &#39;Jerry&#39;');
  assert.equal(C.escapeHtml('plain text'), 'plain text');
});

test('cleanPlayerName strips control chars and angle brackets, trims and caps length', () => {
  assert.equal(C.cleanPlayerName(null), '');
  assert.equal(C.cleanPlayerName(undefined), '');
  assert.equal(C.cleanPlayerName(''), '');
  assert.equal(C.cleanPlayerName('  BJORN  '), 'BJORN');
  assert.equal(C.cleanPlayerName('A   B'), 'A B');
  assert.equal(C.cleanPlayerName('<b>RAGNAR</b>'), 'bRAGNAR/b');
  assert.equal(C.cleanPlayerName('AB\u0000CD\u001fEF'), 'ABCDEF');
  assert.equal(C.cleanPlayerName('ABCDEFGHIJKLMNOP'), 'ABCDEFGHIJKLMN');
  assert.equal(C.cleanPlayerName('ABCDEF', 3), 'ABC');
  assert.equal(C.cleanPlayerName('SIGRÚN'), 'SIGRÚN');
});

test('normalizeRoomCode keeps 6 upper-case letters and digits', () => {
  assert.equal(C.normalizeRoomCode(null), '');
  assert.equal(C.normalizeRoomCode(''), '');
  assert.equal(C.normalizeRoomCode(' ab-cd 12 '), 'ABCD12');
  assert.equal(C.normalizeRoomCode('abcdefghij'), 'ABCDEF');
  assert.equal(C.normalizeRoomCode('a!b@c#d$'), 'ABCD');
});

/* ---------------- cycle scaling ---------------- */

test('cycle multipliers grow with the cycle and speed is capped', () => {
  assert.equal(C.cycleHpMul(1), 1);
  assert.equal(C.cycleDmgMul(1), 1);
  assert.equal(C.cycleSpeedMul(1), 1);
  assert.equal(C.cycleHpMul(2), 1.5);
  assert.ok(Math.abs(C.cycleDmgMul(2) - 1.3) < 1e-12);
  assert.ok(Math.abs(C.cycleSpeedMul(2) - 1.08) < 1e-12);
  assert.equal(C.cycleSpeedMul(20), 1.45);
  assert.ok(C.cycleHpMul(5) > C.cycleHpMul(3));
});

test('cycleUpText names the next cycle and its gains', () => {
  const t1 = C.cycleUpText(1);
  assert.match(t1, /^Cycle 2 is harder: bosses gain \+50% health, \+30% damage/);
  assert.match(t1, /Your boons carry over\.$/);
  const t2 = C.cycleUpText(2);
  assert.match(t2, /^Cycle 3 is harder: bosses gain \+33% health, \+23% damage/);
});

/* ---------------- boon scaling ---------------- */

test('boonPowerOf sums power and uses the 0.15 default', () => {
  assert.equal(C.boonPowerOf(null, UPGRADE_BY_ID), 0);
  assert.equal(C.boonPowerOf([], UPGRADE_BY_ID), 0);
  assert.equal(C.boonPowerOf(['vigor'], UPGRADE_BY_ID), 0.30);
  assert.equal(C.boonPowerOf(['vigor', 'sweep', 'nospec', 'ghost'], UPGRADE_BY_ID), 0.59);
});

test('boonScaleFor averages party boons and handles empty or null parties', () => {
  const none = C.boonScaleFor([], UPGRADE_BY_ID);
  assert.equal(none.power, 0);
  assert.equal(none.hpMul, 1);
  assert.equal(C.boonScaleFor(null, UPGRADE_BY_ID).dmgMul, 1);
  const one = C.boonScaleFor([{ upgrades: ['vigor', 'vigor'] }], UPGRADE_BY_ID);
  assert.ok(Math.abs(one.power - 0.60) < 1e-12);
  assert.ok(Math.abs(one.stacks - 2) < 1e-12);
  assert.ok(Math.abs(one.hpMul - 1.24) < 1e-12);
  assert.ok(Math.abs(one.dmgMul - (1 + 0.28 * 0.6)) < 1e-12);
  const two = C.boonScaleFor([{ upgrades: ['vigor'] }, { upgrades: [] }, null], UPGRADE_BY_ID);
  assert.ok(Math.abs(two.power - 0.15) < 1e-12); // (0.30 + 0) / 2
  assert.ok(Math.abs(two.stacks - 0.5) < 1e-12);
});

test('boonScalePct rounds percentages and hasBoonScale uses the 0.02 threshold', () => {
  assert.deepEqual(C.boonScalePct({ hpMul: 1, dmgMul: 1, speedMul: 1 }), { hp: 0, dmg: 0, speed: 0 });
  assert.deepEqual(C.boonScalePct({ hpMul: 1.4, dmgMul: 1.284, speedMul: 1.07 }), { hp: 40, dmg: 28, speed: 7 });
  assert.equal(C.hasBoonScale({ power: 0.02 }), true);
  assert.equal(C.hasBoonScale({ power: 0.0199 }), false);
  assert.equal(C.hasBoonScale(null), false);
  assert.equal(C.hasBoonScale(undefined), false);
});

/* ---------------- boon rolls ---------------- */

test('weightedPick handles empty lists, zero weights and boundaries', () => {
  assert.equal(C.weightedPick([], lcg(1)), null);
  assert.equal(C.weightedPick([['a', 0], ['b', 0]], lcg(1)), null);
  assert.equal(C.weightedPick([['only', 3]], lcg(1)), 'only');
  assert.equal(C.weightedPick([['a', 1], ['b', 1]], () => 0), 'a');
  assert.equal(C.weightedPick([['a', 1], ['b', 1]], () => 0.4999), 'a');
  assert.equal(C.weightedPick([['a', 1], ['b', 1]], () => 0.5), 'b');
  assert.equal(C.weightedPick([['a', 1], ['b', 1]], () => 0.999999), 'b');
  // heavy weight wins most of the time
  let aWins = 0; const r = lcg(42);
  for (let i = 0; i < 2000; i++) if (C.weightedPick([['a', 5], ['b', 1]], r) === 'a') aWins++;
  assert.ok(aWins > 1500 && aWins < 1800, 'weighted share a=' + aWins);
});

test('rollPool draws distinct ids and handles edge counts', () => {
  assert.deepEqual(C.rollPool(['a', 'b', 'c'], 0, lcg(3)), []);
  assert.deepEqual(C.rollPool(['a', 'b', 'c'], 2, () => 0), ['a', 'b']);
  const all = C.rollPool(['a', 'b', 'c'], 5, lcg(9));
  assert.equal(all.length, 3);
  assert.equal(new Set(all).size, 3);
  assert.deepEqual(C.rollPool([], 3, lcg(1)), []);
  assert.deepEqual(C.rollPool(['a', 'b', 'c'], -2, lcg(1)), []);
});

test('rollUpgradesFor gives every class n unique cards from its own pool', () => {
  for (const cls of CLASS_IDS) {
    const pool = C.BOON_POOLS[cls];
    const valid = new Set(pool.own.map(e => e[0]).concat(pool.common));
    const own = new Set(pool.own.map(e => e[0]));
    for (let seed = 1; seed <= 150; seed++) {
      const r = lcg(seed * 7919 + cls.length);
      const cards = C.rollUpgradesFor(cls, 3, r);
      assert.equal(cards.length, 3, cls + ' seed ' + seed);
      assert.equal(new Set(cards).size, 3);
      for (const id of cards) assert.ok(valid.has(id), cls + ' bad id ' + id);
      assert.ok(own.has(cards[0]), cls + ' first card must be a class boon');
      assert.ok(own.has(cards[1]), cls + ' second card must be a class boon');
    }
  }
});

test('unseen boons get a higher chance while base weights, stacking and uniqueness stay', () => {
  assert.equal(C.BOON_UNSEEN_MULT, 2);
  // Same rng: an unseen boon wins where no history would pick the seen one.
  assert.equal(C.rollUpgradesFor('halvar', 1, () => 0.25, ['sweep'])[0], 'parry');
  assert.equal(C.rollUpgradesFor('halvar', 1, () => 0.25)[0], 'sweep');
  // All unseen and all seen give the same distribution as each other (old odds).
  const h = C.BOON_POOLS.halvar;
  const allOwn = h.own.map(e => e[0]);
  for (let seed = 1; seed <= 40; seed++) {
    const a = C.rollUpgradesFor('halvar', 3, lcg(seed * 31), []);
    const b = C.rollUpgradesFor('halvar', 3, lcg(seed * 31), allOwn);
    assert.deepEqual(a, b);
  }
  for (const cls of CLASS_IDS) {
    const pool = C.BOON_POOLS[cls];
    const own = pool.own.map(e => e[0]);
    const common = pool.common.slice();
    const valid = new Set(own.concat(common));
    for (const seen of [[], own.slice(0, 1), own.slice(0, 4), own.concat(common)]) {
      for (let seed = 1; seed <= 60; seed++) {
        const cards = C.rollUpgradesFor(cls, 3, lcg(seed * 97 + seen.length), seen);
        assert.equal(cards.length, 3);
        assert.equal(new Set(cards).size, 3, 'never duplicate in one choice');
        for (const id of cards) assert.ok(valid.has(id));
      }
    }
  }
  // With three own boons seen, unseen ruin (base 2) beats equally weighted seen whetstone (base 2).
  const partial = ['sweep', 'parry', 'whetstone'];
  let ruin = 0, whet = 0, anyRepeat = 0, total = 12000;
  const r = lcg(4242);
  for (let i = 0; i < total; i++) {
    const id = C.rollUpgradesFor('halvar', 1, r, partial)[0];
    if (id === 'ruin') ruin++;
    else if (id === 'whetstone') whet++;
    if (partial.indexOf(id) !== -1) anyRepeat++;
  }
  assert.ok(ruin > whet * 1.5, `unseen ruin ${ruin} should beat seen whetstone ${whet}`);
  // Halvar's pool now also holds two weight-3 passives (unseen, doubled), so the
  // unseen total is 4 + 12 + 14 = 30: unseen ruin is 4/30 and seen whetstone 2/30.
  assert.ok(ruin > total * 0.115 && ruin < total * 0.20, 'ruin near 4/30');
  assert.ok(whet > total * 0.04 && whet < total * 0.10, 'whetstone near 2/30');
  assert.ok(anyRepeat > total * 0.30, 'seen boons still appear sometimes');
  // A fully experienced player still gets repeats (old weights), and every id stays reachable.
  const seenAll = C.BOON_POOLS.halvar.own.map(e => e[0]).concat(C.BOON_POOLS.halvar.common);
  const counts = {};
  const r2 = lcg(777);
  for (let i = 0; i < 6000; i++) {
    const cards = C.rollUpgradesFor('halvar', 3, r2, seenAll);
    for (const id of cards) counts[id] = (counts[id] || 0) + 1;
  }
  assert.ok(counts.sweep > counts.parry && counts.parry > counts.whetstone, 'base weights retained');
  assert.ok(counts.vigor > 0 && counts.fury > 0, 'common cards still reachable');
  // Fresh player variety: every boon in the pool appears across a few rolls.
  const freshSeen = new Set();
  const r3 = lcg(999);
  for (let i = 0; i < 300; i++) for (const id of C.rollUpgradesFor('bjorn', 3, r3, [])) freshSeen.add(id);
  const bjornPool = C.BOON_POOLS.bjorn.own.map(e => e[0]).concat(C.BOON_POOLS.bjorn.common);
  for (const id of bjornPool) assert.ok(freshSeen.has(id), 'fresh card variety includes ' + id);
  // Seen works with a Set too, and odd inputs fall back safely.
  assert.deepEqual(C.rollUpgradesFor('halvar', 3, lcg(9), new Set(allOwn)), C.rollUpgradesFor('halvar', 3, lcg(9), allOwn));
  assert.equal(C.rollUpgradesFor('halvar', 3, lcg(9), 'sweep').length, 3);
  assert.equal(C.rollUpgradesFor('halvar', 3, lcg(9), null).length, 3);
});

test('cleanBoonList keeps unique valid ids in order and caps the list', () => {
  assert.deepEqual(C.cleanBoonList(null, ['sweep']), []);
  assert.deepEqual(C.cleanBoonList('sweep', ['sweep']), []);
  assert.deepEqual(C.cleanBoonList(['sweep', 'bogus', 7, null, 'sweep', 'vigor', 'sweep'], ['sweep', 'vigor']), ['sweep', 'vigor']);
  assert.deepEqual(C.cleanBoonList(['a', 'b', 'c', 'a', ''], null), ['a', 'b', 'c']);
  assert.deepEqual(C.cleanBoonList(['a', 'b', 'c'], null, 2), ['a', 'b']);
  assert.deepEqual(C.cleanBoonList(['a'], null, 0), []);
  assert.deepEqual(C.cleanBoonList(['x', 'y'], []), []);
});

test('parseSave stores seen and picked boon history, validates it and migrates old saves', () => {
  const old = C.parseSave('{"cycle":2}', SAVE_OPTS);
  assert.deepEqual(old.boonsSeen, []);
  assert.deepEqual(old.boonsPicked, []);
  const raw = JSON.stringify({
    boonsSeen: ['sweep', 'vigor', 'bogus', 7, 'sweep', 'hide'],
    boonsPicked: ['vigor', 'vigor', 'nope', 'sweep']
  });
  const out = C.parseSave(raw, SAVE_OPTS);
  assert.deepEqual(out.boonsSeen, ['sweep', 'vigor', 'hide']);
  assert.deepEqual(out.boonsPicked, ['vigor', 'sweep']);
  assert.notEqual(out.boonsSeen, out.boonsPicked);
  const bad = C.parseSave(JSON.stringify({ boonsSeen: 'sweep', boonsPicked: { a: 1 } }), SAVE_OPTS);
  assert.deepEqual(bad.boonsSeen, []);
  assert.deepEqual(bad.boonsPicked, []);
  const many = new Array(700).fill('sweep').concat(new Array(700).fill('vigor'));
  const capped = C.parseSave(JSON.stringify({ boonsSeen: many, boonsPicked: many }), SAVE_OPTS);
  assert.deepEqual(capped.boonsSeen, ['sweep', 'vigor']);
  assert.deepEqual(capped.boonsPicked, ['sweep', 'vigor']);
  // Reloading a written save gives the same history back.
  const reload = C.parseSave(JSON.stringify(out), SAVE_OPTS);
  assert.deepEqual(reload.boonsSeen, out.boonsSeen);
  assert.deepEqual(reload.boonsPicked, out.boonsPicked);
});

test('rollUpgradesFor handles large card counts after the own pool runs out', () => {
  for (const cls of CLASS_IDS) {
    const cards = C.rollUpgradesFor(cls, 7, lcg(1234), []);
    assert.equal(cards.length, 7);
    assert.equal(new Set(cards).size, 7);
    const pool = C.BOON_POOLS[cls];
    const maxCards = pool.own.length + pool.common.filter(id => !pool.own.some(e => e[0] === id)).length;
    const all = C.rollUpgradesFor(cls, 50, lcg(77), []);
    assert.equal(all.length, maxCards);
    assert.equal(new Set(all).size, maxCards);
  }
});

test('rollUpgradesFor follows the documented rules at boundaries', () => {
  // rng 0 always takes the first weighted entry; rng near 1 takes the last.
  assert.deepEqual(C.rollUpgradesFor('halvar', 0, () => 0), []);
  const one = C.rollUpgradesFor('halvar', 1, () => 0);
  assert.equal(one.length, 1);
  assert.ok(C.BOON_POOLS.halvar.own.some(e => e[0] === one[0]));
  const zero = C.rollUpgradesFor('halvar', 3, () => 0);
  assert.equal(zero.length, 3);
  assert.equal(new Set(zero).size, 3);
  // unknown class falls back to the halvar pool
  const fallback = C.rollUpgradesFor('unknown-class', 3, lcg(5));
  assert.equal(fallback.length, 3);
  for (const id of fallback) assert.ok(C.BOON_POOLS.halvar.own.concat(C.BOON_POOLS.halvar.common.map(x => [x])).some(e => e[0] === id));
  // negative n gives an empty list
  assert.deepEqual(C.rollUpgradesFor('bjorn', -1, lcg(1)), []);
  // rng omitted still works
  assert.equal(C.rollUpgradesFor('sigrun', 3).length, 3);
});

/* ---------------- floor-plane aim and hit tests ---------------- */

test('aimScreenDir projects a floor azimuth onto the squashed arena plane', () => {
  const d0 = C.aimScreenDir(0);
  assert.ok(Math.abs(d0.x - 1) < 1e-12 && Math.abs(d0.y) < 1e-12);
  const dUp = C.aimScreenDir(-Math.PI / 2), dDown = C.aimScreenDir(Math.PI / 2);
  assert.ok(Math.abs(dUp.x) < 1e-12 && Math.abs(dUp.y + 1) < 1e-12);
  assert.ok(Math.abs(dDown.x) < 1e-12 && Math.abs(dDown.y - 1) < 1e-12);
  const dLeft = C.aimScreenDir(Math.PI);
  assert.ok(Math.abs(dLeft.x + 1) < 1e-12 && Math.abs(dLeft.y) < 1e-12);
  const d45 = C.aimScreenDir(Math.PI / 4);
  assert.ok(Math.abs(Math.hypot(d45.x, d45.y) - 1) < 1e-12, 'screen dir is a unit vector');
  assert.ok(Math.abs(d45.x - Math.cos(Math.PI / 4) / Math.hypot(Math.cos(Math.PI / 4), Math.sin(Math.PI / 4) * C.GYS)) < 1e-12);
  assert.ok(d45.y < d45.x && d45.y > 0, '45 degree floor diagonal is flatter on screen');
  assert.ok(Math.abs(d45.y / d45.x - Math.tan(Math.PI / 4) * C.GYS) < 1e-12);
  assert.deepEqual(C.aimScreenDir(Infinity), { x: 1, y: 0 });
  assert.deepEqual(C.aimScreenDir(undefined), { x: 1, y: 0 });
});

test('screenToFloorAngle and floorToScreenAngle round-trip through the GYS squash', () => {
  assert.ok(Math.abs(C.screenToFloorAngle(100, 100 * C.GYS) - Math.PI / 4) < 1e-12);
  assert.ok(Math.abs(C.screenToFloorAngle(100, 0)) < 1e-12);
  for (const a of [-2.8, -Math.PI / 2, -0.4, 0, 0.4, Math.PI / 2, 2.2, Math.PI]) {
    const sa = C.floorToScreenAngle(a);
    const sd = C.aimScreenDir(a);
    assert.ok(Math.abs(Math.sin(sa) - sd.y) < 1e-9 && Math.abs(Math.cos(sa) - sd.x) < 1e-9, 'screen angle matches screen dir');
    const back = C.screenToFloorAngle(Math.cos(sa) * 100, Math.sin(sa) * 100);
    assert.ok(Math.abs(C.angDiff(back, a)) < 1e-9, 'round trip ' + a);
  }
  assert.ok(Math.abs(C.floorToScreenAngle(Math.PI / 4) - Math.atan(Math.tan(Math.PI / 4) * C.GYS)) < 1e-12);
});

test('floorMeleeHits tests cones and lines on the floor plane, matching the drawn swing', () => {
  const cone = { shape: 'cone', angle: Math.PI / 4, range: 150, arc: 0.5 };
  // A 45 degree floor ray reaches screen (100, 62), so a target there is on the center line.
  assert.equal(C.floorMeleeHits(cone, 0, 0, 100, 100 * C.GYS, 0), true);
  // Raw screen angle of that point is ~31.8 deg, outside a +-0.5 rad cone around 45? No: check edge geometry.
  const narrow = { shape: 'cone', angle: Math.PI / 4, range: 150, arc: 0.2 };
  assert.equal(C.floorMeleeHits(narrow, 0, 0, 100, 100 * C.GYS, 0), true);
  // Screen point (100, 0) is 45 degrees away on the floor, outside the cone, even though raw screen angle
  // would only differ by 45 deg too here; test a point that raw screen geometry would wrongly include.
  const floorTargetX = 100, floorTargetY = 55; // floor angle atan2(55, 100) = 28.8 deg; screen angle atan2(55*.62,100) = 18.8 deg
  const wide = { shape: 'cone', angle: 0, range: 200, arc: 0.36 }; // 20.6 deg half-angle
  // On the true floor plane this target is at 28.8 deg: outside. A raw screen test would put it at 18.8 deg: inside.
  assert.equal(C.floorMeleeHits(wide, 0, 0, floorTargetX, floorTargetY * C.GYS, 0), false);
  assert.equal(C.inCone(floorTargetX, floorTargetY * C.GYS, 0, 0, 0, 0.36, 200), true, 'raw screen cone would have hit it');
  // Straight down the floor: range is measured in floor units, so screen y is squashed by GYS.
  const lineDown = { shape: 'line', angle: Math.PI / 2, range: 120, width: 40 };
  assert.equal(C.floorMeleeHits(lineDown, 0, 0, 0, 119.99 * C.GYS, 0), true);
  assert.equal(C.floorMeleeHits(lineDown, 0, 0, 0, 120.01 * C.GYS, 0), false);
  assert.equal(C.floorMeleeHits(lineDown, 0, 0, 0, 160, 0), false, 'screen y=160 is beyond the squashed + wrong');
  assert.equal(C.floorMeleeHits(lineDown, 0, 0, 20, 60 * C.GYS, 0), true);
  assert.equal(C.floorMeleeHits(lineDown, 0, 0, 20.01, 60 * C.GYS, 0), false);
  assert.equal(C.floorMeleeHits(lineDown, 0, 0, 0, 60 * C.GYS, 25), true, 'body radius reaches the edge');
  // A target behind the attacker is never hit.
  assert.equal(C.floorMeleeHits(cone, 0, 0, -100, -100 * C.GYS, 0), false);
  assert.equal(C.floorMeleeHits(lineDown, 0, 0, 0, -30, 0), false);
  // Radius / arc / invalid shapes stay safe.
  assert.equal(C.floorMeleeHits(null, 0, 0, 10, 10, 10), false);
  assert.equal(C.floorMeleeHits({ shape: 'cone', angle: 0, range: 0, arc: 1 }, 0, 0, 10, 0, 0), false);
  assert.equal(C.floorMeleeHits({ shape: 'line', angle: 0, range: 50, width: 0 }, 0, 0, 10, 0, 0), false);
  assert.equal(C.floorMeleeHits(cone, 0, 0, 0, 0, 20), true, 'inside target radius is hit');
  assert.equal(C.floorMeleeHits(cone, 0, 0, 100, 100 * C.GYS, 0), C.floorMeleeHits(cone, 50, 50, 150, 50 + 100 * C.GYS, 0));
});

test('floorBlockFaces guards the drawn front arc on the floor plane', () => {
  const half = Math.PI / 4;
  assert.equal(C.floorBlockFaces(0, half, 0, 0, 0, 0), true, 'point blank');
  assert.equal(C.floorBlockFaces(0, half, 0, 0, 100, 0), true);
  assert.equal(C.floorBlockFaces(0, half, 0, 0, -100, 0), false, 'rear hit');
  // Boundary on the floor plane: dy = dx * GYS * tan(angle).
  assert.equal(C.floorBlockFaces(0, half, 0, 0, 100, 100 * C.GYS * Math.tan(half - 0.01)), true);
  assert.equal(C.floorBlockFaces(0, half, 0, 0, 100, 100 * C.GYS * Math.tan(half + 0.01)), false);
  // The screen point at raw 30 degrees is a floor angle of atan(tan30 / GYS) ~ 43 deg (inside);
  // raw 40 degrees is a floor angle of ~54 deg (outside) though a screen test would have blocked it.
  const raw40 = 100 * Math.tan(40 * Math.PI / 180);
  assert.equal(C.floorBlockFaces(0, half, 0, 0, 100, raw40), false);
  assert.equal(C.inCone(100, raw40, 0, 0, 0, half, 1e9), true, 'raw screen test would have blocked it');
  // Blocking down the floor diagonal turns with the aim.
  assert.equal(C.floorBlockFaces(Math.PI / 2, half, 0, 0, 0, 100), true);
  assert.equal(C.floorBlockFaces(Math.PI / 2, half, 0, 0, 100, 0), false, '90 deg side is outside a 45 deg arc');
  assert.equal(C.floorBlockFaces(Math.PI / 2, Math.PI * .55, 0, 0, 100, 0), true, 'default wide guard blocks the side');
  assert.equal(C.floorBlockFaces(Math.PI / 2, half, 10, 20, 10 + 99.9, 20 + 100 * C.GYS), true, 'uses relative offset');
  assert.equal(C.floorBlockFaces(Math.PI / 2, half, 10, 20, 10 + 100.1, 20 + 100 * C.GYS), false, 'uses relative offset outside');
  assert.equal(C.floorBlockFaces(undefined, half, 0, 0, 100, 0), true);
});

/* ---------------- ground hit shapes ---------------- */

test('inCircle covers the squashed ellipse exactly', () => {
  assert.equal(C.inCircle(100, 100, 100, 100, 40), true);
  assert.equal(C.inCircle(140, 100, 100, 100, 40), true);       // x edge
  assert.equal(C.inCircle(140.01, 100, 100, 100, 40), false);   // just outside
  assert.equal(C.inCircle(100, 100 + 40 * C.GYS - 0.01, 100, 100, 40), true);  // just inside the y edge (squashed)
  assert.equal(C.inCircle(100, 100 + 40 * C.GYS + 0.01, 100, 100, 40), false); // just outside on y
  assert.equal(C.inCircle(100, 140, 100, 100, 40), false);      // y = r is outside (GYS < 1)
  assert.equal(C.inCircle(100, 100, 100, 100, 0), false);
  assert.equal(C.inCircle(100, 100, 100, 100, -5), false);
});

test('inLine covers a rectangle along its unit direction', () => {
  const dir = { x: 1, y: 0 };
  assert.equal(C.inLine(0, 0, 0, 0, dir, 100, 40), true);
  assert.equal(C.inLine(100, 20, 0, 0, dir, 100, 40), true);
  assert.equal(C.inLine(100, -20, 0, 0, dir, 100, 40), true);
  assert.equal(C.inLine(100.01, 0, 0, 0, dir, 100, 40), false);
  assert.equal(C.inLine(-0.01, 0, 0, 0, dir, 100, 40), false);
  assert.equal(C.inLine(50, 20.01, 0, 0, dir, 100, 40), false);
  // rotated 90 degrees (downwards)
  const down = { x: 0, y: 1 };
  assert.equal(C.inLine(10, 50, 0, 0, down, 100, 40), true);
  assert.equal(C.inLine(21, 50, 0, 0, down, 100, 40), false);
  assert.equal(C.inLine(-19, 50, 0, 0, down, 100, 40), true);
  assert.equal(C.inLine(-21, 50, 0, 0, down, 100, 40), false);
});

test('inCone covers the wedge and its reach', () => {
  assert.equal(C.inCone(0, 0, 0, 0, 0, 0.5, 100), true); // at apex
  assert.equal(C.inCone(50, 0, 0, 0, 0, 0.5, 100), true);
  assert.equal(C.inCone(100, 0, 0, 0, 0, 0.5, 100), true); // at reach boundary
  assert.equal(C.inCone(100.01, 0, 0, 0, 0, 0.5, 100), false);
  assert.equal(C.inCone(50, 50, 0, 0, 0, 0.5, 100), false); // 45 deg, half is 0.5 rad (~28.6 deg)
  assert.equal(C.inCone(50, 20, 0, 0, 0, 0.5, 100), true);  // ~21.8 deg inside
  assert.equal(C.inCone(-50, 0, 0, 0, 0, 0.5, 100), false); // behind the cone
  assert.equal(C.inCone(50, 0, 0, 0, Math.PI, 0.2, 100), false);
});

test('inRing covers the ring band of the squashed ellipse', () => {
  assert.equal(C.inRing(140, 100, 100, 100, 40, 10), true);      // on the radius
  assert.equal(C.inRing(100, 100, 100, 100, 40, 10), false);     // centre hole
  assert.equal(C.inRing(100 + 40 + 5, 100, 100, 100, 40, 10), true);
  assert.equal(C.inRing(100 + 40 + 5.01, 100, 100, 100, 40, 10), false);
  assert.equal(C.inRing(100 + 40 - 5, 100, 100, 100, 40, 10), true);
  assert.equal(C.inRing(100 + 40 - 5.01, 100, 100, 100, 40, 10), false);
  assert.equal(C.inRing(100, 100 + 40 * C.GYS, 100, 100, 40, 10), true);
  assert.equal(C.inRing(100, 100, 100, 100, 0, 10), false);
  assert.equal(C.inRing(100, 100, 100, 100, -1, 10), false);
});

/* ---------------- run records ---------------- */

test('sortRuns orders by score, then newest, then id, without changing input', () => {
  assert.deepEqual(C.sortRuns([]), []);
  const input = [
    { id: 'a', score: 100, at: 10 },
    { id: 'b', score: 300, at: 5 },
    { id: 'c', score: 100, at: 20 },
    { id: 'd', score: 100, at: 20 }
  ];
  const copy = input.slice();
  const out = C.sortRuns(input);
  assert.notEqual(out, input);
  assert.deepEqual(input, copy);
  assert.deepEqual(out.map(r => r.id), ['b', 'd', 'c', 'a']);
  assert.deepEqual(C.sortRuns([{ id: 'only', score: 5, at: 1 }]).length, 1);
});

/* ---------------- charged-attack hold delay ---------------- */

test('chargeHoldStep keeps quick taps as light attacks and starts charging after the hold delay', () => {
  assert.equal(C.CHARGE_HOLD_DELAY, 0.18);
  let s = C.chargeHoldStep(0, 0.05);
  assert.equal(s.started, false);
  assert.ok(Math.abs(s.holdT - 0.05) < 1e-12);
  s = C.chargeHoldStep(s.holdT, 0.1);
  assert.equal(s.started, false);
  assert.ok(Math.abs(s.holdT - 0.15) < 1e-12);
  s = C.chargeHoldStep(s.holdT, 0.02);
  assert.deepEqual(s, { holdT: 0.17, started: false });
  s = C.chargeHoldStep(s.holdT, 0.02);
  assert.deepEqual(s, { holdT: 0, started: true });
  assert.equal(C.chargeHoldStep(0.15, 0.03).started, true);
  assert.equal(C.chargeHoldStep(0.17, 0.02).started, true);
  assert.deepEqual(C.chargeHoldStep(0, 0.18), { holdT: 0, started: true });
  assert.deepEqual(C.chargeHoldStep(0.5, 0.016), { holdT: 0, started: true }, 'next step after starting builds charge');
  // Custom delay for other users of the helper.
  assert.equal(C.chargeHoldStep(0.1, 0.05, 0.2).started, false);
  assert.equal(C.chargeHoldStep(0.16, 0.05, 0.2).started, true);
  assert.equal(C.chargeHoldStep(0, 0.001, 0).started, true, 'zero delay starts at once');
  // Bad inputs are safe and never start early.
  assert.deepEqual(C.chargeHoldStep(-1, 0, 0.18), { holdT: 0, started: false });
  assert.deepEqual(C.chargeHoldStep(NaN, 0.05, 0.18), { holdT: 0.05, started: false });
  assert.deepEqual(C.chargeHoldStep(0.05, -1, 0.18), { holdT: 0.05, started: false });
  assert.deepEqual(C.chargeHoldStep(0.1, NaN, 0.18), { holdT: 0.1, started: false });
  assert.equal(C.CHARGE_READY_WINDOW, 4, 'a full charge stays ready for 4 seconds');
  assert.equal(C.CHARGE_WARN_TIME, 2, 'the last 2 seconds of that window flash a warning');
});

test('chargeReadyStep keeps a full charge for 4 s, warns in the last 2 s and expires after 4 s', () => {
  assert.equal(typeof C.chargeReadyStep, 'function');
  // First frame at full: 4 s remain, no warning yet.
  let s = C.chargeReadyStep(0, 0.5);
  assert.deepEqual(s, { readyT: 0.5, remaining: 3.5, warning: false, expired: false });
  // Still outside the warning window at 1.9 s.
  s = C.chargeReadyStep(1.4, 0.5);
  assert.equal(s.warning, false);
  assert.equal(s.expired, false);
  // The warning starts exactly when 2 s remain (readyT 2.0) and stays on.
  s = C.chargeReadyStep(1.5, 0.5);
  assert.deepEqual(s, { readyT: 2, remaining: 2, warning: true, expired: false });
  s = C.chargeReadyStep(3.75, 0.2);
  assert.equal(s.warning, true);
  assert.equal(s.expired, false);
  // Passing 4 s expires the charge instead of firing it.
  s = C.chargeReadyStep(3.9, 0.2);
  assert.deepEqual(s, { readyT: 4, remaining: 0, warning: false, expired: true });
  assert.equal(C.chargeReadyStep(4, 0.016).expired, true);
  // Custom windows and odd inputs stay safe.
  assert.deepEqual(C.chargeReadyStep(0, 1, 3, 1), { readyT: 1, remaining: 2, warning: false, expired: false });
  assert.deepEqual(C.chargeReadyStep(0, 2, 3, 1), { readyT: 2, remaining: 1, warning: true, expired: false });
  assert.equal(C.chargeReadyStep(0, 0, 0, 2).expired, true, 'zero window expires at once');
  assert.equal(C.chargeReadyStep(-2, -1).readyT, 0, 'negative inputs add no time');
  assert.equal(C.chargeReadyStep(NaN, 0.5).readyT, 0.5);
  assert.equal(C.chargeReadyStep(0, NaN).expired, false);
});

test('chargeReadyFlashAlpha gives one short pulse that is off at strength 0 and follows readyFlashMs', () => {
  assert.equal(typeof C.chargeReadyFlashAlpha, 'function');
  assert.equal(C.chargeReadyFlashAlpha(0), 1);
  assert.ok(Math.abs(C.chargeReadyFlashAlpha(0.055, 220, 1) - 0.5625) < 1e-12);
  assert.ok(Math.abs(C.chargeReadyFlashAlpha(0.11, 220, 1) - 0.25) < 1e-12);
  assert.ok(Math.abs(C.chargeReadyFlashAlpha(0.165, 220, 1) - 0.0625) < 1e-12);
  assert.equal(C.chargeReadyFlashAlpha(0.22, 220, 1), 0);
  assert.equal(C.chargeReadyFlashAlpha(0.5, 220, 1), 0);
  let prev = Infinity;
  for (let ms = 0; ms < 220; ms += 4) {
    const a = C.chargeReadyFlashAlpha(ms / 1000, 220, 1);
    assert.ok(a <= prev && a >= 0 && a <= 1);
    prev = a;
  }
  for (const age of [0, 0.05, 0.15, 0.22]) assert.equal(C.chargeReadyFlashAlpha(age, 220, 0), 0);
  assert.equal(C.chargeReadyFlashAlpha(0, 220, 2), 2);
  assert.ok(Math.abs(C.chargeReadyFlashAlpha(0.11, 220, 2) - 0.5) < 1e-12);
  assert.ok(C.chargeReadyFlashAlpha(0.1, 150, 1) > 0);
  assert.equal(C.chargeReadyFlashAlpha(0.15, 150, 1), 0);
  assert.ok(C.chargeReadyFlashAlpha(0.15, 300, 1) > 0);
  assert.equal(C.chargeReadyFlashAlpha(0.3, 300, 1), 0);
  assert.ok(Math.abs(C.chargeReadyFlashAlpha(0.1, 300, 1) - (2 / 3) * (2 / 3)) < 1e-12);
  assert.ok(Math.abs(C.chargeReadyFlashAlpha(0.3, 400, 1) - 0.0625) < 1e-12);
  assert.equal(C.chargeReadyFlashAlpha(0.4, 400, 1), 0);
  assert.equal(C.chargeReadyFlashAlpha(-0.01, 220, 1), 0);
  assert.equal(C.chargeReadyFlashAlpha(NaN, 220, 1), 0);
  assert.equal(C.chargeReadyFlashAlpha(0, 0, 1), 0);
  assert.equal(C.chargeReadyFlashAlpha(0, -100, 1), 0);
  assert.equal(C.chargeReadyFlashAlpha(0, 220, -1), 0);
  assert.equal(C.chargeReadyFlashAlpha(0, 220, NaN), 0);
  assert.equal(C.chargeReadyFlashAlpha(0, 220, null), 1);
});

test('chargeReadyFlashStart fires only on the step that opens the ready window, once per charge', () => {
  assert.equal(typeof C.chargeReadyFlashStart, 'function');
  assert.equal(C.chargeReadyFlashStart(false, 0, 0.016, false), true);
  assert.equal(C.chargeReadyFlashStart(false, undefined, 0.5, false), true);
  assert.equal(C.chargeReadyFlashStart(true, 0, 0.016, false), false);
  assert.equal(C.chargeReadyFlashStart(false, 0.016, 0.032, false), false);
  assert.equal(C.chargeReadyFlashStart(false, 3.9, 4.0, true), false);
  assert.equal(C.chargeReadyFlashStart(false, 0, 0, false), false);
  assert.equal(C.chargeReadyFlashStart(false, 0, 0.016, true), false);
  assert.equal(C.chargeReadyFlashStart(true, 3.9, 4.0, true), false);
  let fired = false, readyT = 0, starts = 0;
  for (let i = 0; i < 250; i++) {
    const next = Math.min(4, readyT + 0.016);
    const expired = next >= 4;
    if (C.chargeReadyFlashStart(fired, readyT, next, expired)) { fired = true; starts++; }
    readyT = expired ? 0 : next;
    if (expired) fired = false;
  }
  assert.equal(starts, 1, 'only one pulse per full-charge window');
});

test('projectileFlight lifts shots deterministically and shrinks the shadow with height', () => {
  assert.equal(typeof C.projectileFlight, 'function');
  // Clear air height above the floor at every age, including the spawn frame.
  for (let i = 0; i <= 200; i++) {
    const f = C.projectileFlight(i * 0.02, (i % 7) * 0.9);
    assert.ok(f.lift >= 32 && f.lift <= 64, 'lift stays in a clear bounded range');
    assert.ok(f.shadow >= 0.58 && f.shadow <= 0.94, 'shadow scale stays small and soft');
  }
  // Deterministic in (age, seed), so co-op peers draw the same height without wire fields.
  assert.deepEqual(C.projectileFlight(0.37, 2.1), C.projectileFlight(0.37, 2.1));
  assert.notDeepEqual(C.projectileFlight(0.37, 2.1), C.projectileFlight(0.37, 3.4));
  // Height changes over the flight and the shadow shrinks as the shot gets higher.
  const samples = [];
  for (let i = 0; i <= 100; i++) samples.push(C.projectileFlight(i * 0.03, 0));
  const lo = samples.reduce((a, b) => b.lift < a.lift ? b : a);
  const hi = samples.reduce((a, b) => b.lift > a.lift ? b : a);
  assert.ok(hi.lift - lo.lift > 20, 'the shot visibly rises and settles');
  assert.ok(hi.shadow < lo.shadow, 'the higher shot has the smaller shadow');
  // Boundary and bad inputs are safe.
  assert.deepEqual(C.projectileFlight(-1, -2), C.projectileFlight(0, -2));
  assert.ok(Number.isFinite(C.projectileFlight(NaN, NaN).lift));
  assert.ok(Number.isFinite(C.projectileFlight(Infinity, undefined).shadow));
});

test('projectileShadowSpec shares the flight lift and shrinks the floor shadow with height', () => {
  const low = C.projectileShadowSpec(30, 0.05, 1);
  const high = C.projectileShadowSpec(30, 0.7, 1);
  assert.equal(low.lift, C.projectileFlight(0.05, 1).lift);
  assert.equal(high.lift, C.projectileFlight(0.7, 1).lift);
  assert.ok(high.lift > low.lift);
  assert.ok(high.radius < low.radius, 'shadow radius shrinks as the shot rises');
  assert.ok(high.alpha < low.alpha, 'shadow alpha fades as the shot rises');
  for (const [r, age, seed] of [[9, 0, 0], [14, 0.5, 2], [30, 2, 5], [undefined, undefined, null], ['bad', 'bad', 'bad'], [-4, Infinity, NaN]]) {
    const s = C.projectileShadowSpec(r, age, seed);
    assert.ok(Number.isFinite(s.lift) && Number.isFinite(s.scale) && Number.isFinite(s.radius) && Number.isFinite(s.alpha));
    assert.ok(s.radius >= 10);
    assert.ok(s.alpha >= 0.36 && s.alpha <= 0.56);
    assert.ok(s.scale >= 0.58 && s.scale <= 0.94);
  }
  assert.equal(C.projectileShadowSpec(undefined, 0, 0).radius, Math.max(10, (12 + 4) * C.projectileFlight(0, 0).shadow));
  for (let a = 0; a <= 2; a += 0.1) {
    const s = C.projectileShadowSpec(20, a, 0.8);
    const f = C.projectileFlight(a, 0.8);
    assert.ok(Math.abs(s.radius - Math.max(10, 24 * f.shadow)) < 1e-12);
  }
});

/* ---------------- floor-plane enemy attack helpers ---------------- */

test('inFloorLine matches the squashed floor line marker, not a flat screen rectangle', () => {
  const G = C.GYS;
  // Pointing east: length runs along x, width is un-squashed in y.
  assert.equal(C.inFloorLine(740, 462, 640, 462, 0, 200, 40), true);
  assert.equal(C.inFloorLine(840, 462, 640, 462, 0, 200, 40), true);
  assert.equal(C.inFloorLine(842, 462, 640, 462, 0, 200, 40), false);
  assert.equal(C.inFloorLine(700, 462 + 19.5 * G, 640, 462, 0, 200, 40), true);
  assert.equal(C.inFloorLine(700, 462 - 19.5 * G, 640, 462, 0, 200, 40), true);
  assert.equal(C.inFloorLine(700, 462 + 20.5 * G, 640, 462, 0, 200, 40), false);
  assert.equal(C.inFloorLine(700, 462 + 20, 640, 462, 0, 200, 40), false, 'the y width is squashed on the floor');
  assert.equal(C.inFloorLine(639, 462, 640, 462, 0, 200, 40), false, 'no hit behind the start');
  // Pointing down the floor (90 degrees): length is squashed by GYS on screen.
  const x = 640, y = 462, a = Math.PI / 2;
  assert.equal(C.inFloorLine(x + 15, y + 100 * G, x, y, a, 200, 40), true);
  assert.equal(C.inFloorLine(x + 15, y + 100 * G, x, y, a, 100, 40), true, 'end of the line is inclusive');
  assert.equal(C.inFloorLine(x + 15, y + 101 * G, x, y, a, 100, 40), false, 'past the end of the line');
  assert.equal(C.inFloorLine(x + 21, y + 100 * G, x, y, a, 200, 40), false);
  assert.equal(C.inFloorLine(x, y + 100, x, y, a, 100, 40), false, 'a flat screen line would have hit this point');
  assert.equal(C.inFloorLine(x, y + 62, x, y, a, 100, 40), true);
  // Diagonal floor azimuth keeps a constant floor width all the way along.
  for (const ang of [0.5, 1.1, 2.4, 4.2]) {
    const c = Math.cos(ang), s = Math.sin(ang);
    for (const d of [20, 90, 170]) {
      assert.equal(C.inFloorLine(x + c * d, y + s * d * G, x, y, ang, 200, 40), true);
      assert.equal(C.inFloorLine(x + c * d - s * 21, y + (s * d + c * 21) * G, x, y, ang, 200, 40), false);
    }
  }
});

test('inFloorCone matches the squashed floor cone marker and its reach', () => {
  const G = C.GYS;
  const x = 640, y = 462;
  // Pointing east.
  assert.equal(C.inFloorCone(x + 100, y, x, y, 0, 0.5, 200), true);
  assert.equal(C.inFloorCone(x, y, x, y, 0, 0.5, 200), true, 'apex is inside');
  assert.equal(C.inFloorCone(x + 201, y, x, y, 0, 0.5, 200), false, 'beyond reach');
  assert.equal(C.inFloorCone(x - 10, y, x, y, 0, 0.5, 200), false, 'behind the cone');
  const edge = 100 * Math.sin(0.5), along = 100 * Math.cos(0.5);
  assert.equal(C.inFloorCone(x + along, y + edge * G * 0.98, x, y, 0, 0.5, 200), true);
  assert.equal(C.inFloorCone(x + along, y + edge * G * 1.05, x, y, 0, 0.5, 200), false);
  assert.equal(C.inFloorCone(x + along, y + edge, x, y, 0, 0.5, 200), false, 'flat screen cone edge lies outside the floor cone');
  // Pointing down the floor: reach is measured in floor units, so screen y is squashed.
  const a = Math.PI / 2;
  assert.equal(C.inFloorCone(x, y + 100 * G, x, y, a, 0.5, 100), true);
  assert.equal(C.inFloorCone(x, y + 100, x, y, a, 0.5, 100), false, 'flat screen distance would have hit this point');
  assert.equal(C.inFloorCone(x + 40, y + 100 * G, x, y, a, 0.5, 120), true);
  assert.equal(C.inFloorCone(x + 70, y + 100 * G, x, y, a, 0.5, 120), false);
  assert.equal(C.inFloorCone(x, y + 129 * G, x, y, a, 0.5, 100), false, 'beyond reach down the floor');
  // A floor aim from boss feet to the player round-trips through the helpers.
  const ang = C.screenToFloorAngle(180, 140);
  const hx = x + Math.cos(ang) * 150, hy = y + Math.sin(ang) * 150 * G;
  assert.equal(C.inFloorCone(hx, hy, x, y, ang, 0.3, 160), true);
  assert.equal(C.inFloorLine(hx, hy, x, y, ang, 160, 30), true);
});

/* ---------------- save parsing ---------------- */

test('parseSave returns null for missing or unreadable saves', () => {
  assert.equal(C.parseSave(null, SAVE_OPTS), null);
  assert.equal(C.parseSave(undefined, SAVE_OPTS), null);
  assert.equal(C.parseSave('', SAVE_OPTS), null);
  assert.equal(C.parseSave('{broken', SAVE_OPTS), null);
  assert.equal(C.parseSave('null', SAVE_OPTS), null);
  assert.equal(C.parseSave('"text"', SAVE_OPTS), null);
  assert.equal(C.parseSave('42', SAVE_OPTS), null);
});

test('old 8-boss saves still load, keep progress, and new bosses cap at 10', () => {
  const old = C.parseSave(JSON.stringify({ cycle: 2, highestBoss: 8, upgrades: ['vigor'], name: 'RUNE', class: 'sigrun', difficulty: 'hard' }), SAVE_OPTS);
  assert.equal(old.highestBoss, 8);
  assert.equal(old.cycle, 2);
  assert.equal(old.name, 'RUNE');
  assert.equal(old.class, 'sigrun');
  assert.deepEqual(old.upgrades, ['vigor']);
  const mid = C.parseSave(JSON.stringify({ highestBoss: 7 }), SAVE_OPTS);
  assert.equal(mid.highestBoss, 7);
  const eight = C.parseSave(JSON.stringify({ highestBoss: 8 }), SAVE_OPTS);
  assert.equal(eight.highestBoss, 8, 'boss 9 (index 8) is the next fight');
  const ten = C.parseSave(JSON.stringify({ highestBoss: 10 }), SAVE_OPTS);
  assert.equal(ten.highestBoss, 10);
  const over = C.parseSave(JSON.stringify({ highestBoss: 12 }), SAVE_OPTS);
  assert.equal(over.highestBoss, 10);
  assert.equal(C.parseSave(JSON.stringify({ highestBoss: 12 }), undefined).highestBoss, 10, 'default cap is 10');
});

test('save versions: old saves migrate, valid versions pass, and future or invalid versions are reported', () => {
  assert.equal(C.SAVE_VERSION, 4);
  assert.equal(C.parseSaveState(JSON.stringify({ cycle: 2, highestBoss: 3 }), SAVE_OPTS).damaged, false, 'old save without a version is healthy');
  for (const v of [0, 1, 2, 3, 4, '2', '3', '4']) {
    const res = C.parseSaveState(JSON.stringify({ version: v, cycle: 2 }), SAVE_OPTS);
    assert.equal(res.damaged, false, 'valid version ' + v);
    assert.equal(res.value.cycle, 2);
    assert.equal(res.future, undefined);
  }
  const future = C.parseSaveState(JSON.stringify({ version: 5, cycle: 2, name: 'RUNE' }), SAVE_OPTS);
  assert.deepEqual(future, { value: null, damaged: false, future: true });
  assert.equal(C.parseSave(JSON.stringify({ version: 5 }), SAVE_OPTS), null, 'future save is not parsed as a current save');
  for (const bad of ['4x', {}, [], true, -2]) {
    const res = C.parseSaveState(JSON.stringify({ version: bad }), SAVE_OPTS);
    assert.equal(res.damaged, true, 'bad version ' + JSON.stringify(bad));
    assert.ok(res.value, 'usable fields still normalise');
  }
});

test('parseSave fills defaults for an empty object and rejects an array save', () => {
  const out = C.parseSave('{}', SAVE_OPTS);
  assert.deepEqual(out, {
    cycle: 1, highestBoss: 0, wave: 0, runActive: false, upgrades: [], name: '', nameRejected: false, discordId: '',
    class: 'bjorn', difficulty: 'normal', blood: true, crt: true, fringe: true, glass: true, bloom: true, bestScore: 0,
    musicVol: 70, sfxVol: 85, boonsSeen: [], boonsPicked: []
  });
  assert.equal(C.parseSave('[]', SAVE_OPTS), null, 'an array is damage, not a save');
  assert.equal(C.parseSaveState('[]', SAVE_OPTS).damaged, true);
  assert.equal(C.parseSaveState('{}', SAVE_OPTS).damaged, false, 'an empty valid object is a fresh save');
  // no options at all must not throw
  assert.equal(C.parseSave('{"cycle":3}', undefined).cycle, 3);
  assert.equal(C.parseSave('{"class":"sigrun"}', undefined).class, 'bjorn');
});

test('parseSave clamps numbers and validates ids', () => {
  const big = C.parseSave(JSON.stringify({ cycle: 5000, highestBoss: 99, bestScore: '4200', upgrades: ['sweep', 'bogus', 7, null, 'vigor'], class: 'astrid', difficulty: 'hard', blood: false, name: '  RAGNAR  ' }), SAVE_OPTS);
  assert.equal(big.cycle, 999);
  assert.equal(big.highestBoss, 10);
  assert.equal(big.bestScore, 4200);
  assert.deepEqual(big.upgrades, ['sweep', 'vigor']);
  assert.equal(big.class, 'astrid');
  assert.equal(big.difficulty, 'hard');
  assert.equal(big.blood, false);
  assert.equal(big.name, 'RAGNAR');
  const low = C.parseSave(JSON.stringify({ cycle: -3, highestBoss: -2, bestScore: -50, class: 'nope', difficulty: 'insane', upgrades: 'not-an-array', name: 123 }), SAVE_OPTS);
  assert.equal(low.cycle, 1);
  assert.equal(low.highestBoss, 0);
  assert.equal(low.bestScore, 0);
  assert.equal(low.class, 'bjorn');
  assert.equal(low.difficulty, 'normal');
  assert.deepEqual(low.upgrades, []);
  assert.equal(low.name, '');
  assert.equal(low.blood, true);
});

test('parseSave caps upgrades at 500 and cleans names', () => {
  const many = new Array(700).fill('sweep');
  const out = C.parseSave(JSON.stringify({ upgrades: many }), SAVE_OPTS);
  assert.equal(out.upgrades.length, 500);
  const clean = C.parseSave(JSON.stringify({ name: '<script>alert(1)</script>' }), SAVE_OPTS);
  assert.equal(clean.name, 'scriptalert(1)'); // angle brackets stripped, then capped at 14 chars
  assert.ok(!clean.name.includes('<'));
});

test('parseVolume keeps whole percents 0..100 and defaults to 100', () => {
  assert.equal(C.VOLUME_DEFAULT, 100);
  assert.equal(C.parseVolume(undefined), 100);
  assert.equal(C.parseVolume(null), 100);
  assert.equal(C.parseVolume(''), 100);
  assert.equal(C.parseVolume('loud'), 100);
  assert.equal(C.parseVolume(NaN), 100);
  assert.equal(C.parseVolume(0), 0);
  assert.equal(C.parseVolume('0'), 0);
  assert.equal(C.parseVolume(55), 55);
  assert.equal(C.parseVolume('70'), 70);
  assert.equal(C.parseVolume(55.9), 55);
  assert.equal(C.parseVolume(100), 100);
  assert.equal(C.parseVolume(101), 100);
  assert.equal(C.parseVolume(9999), 100);
  assert.equal(C.parseVolume(-5), 0);
});

test('parseSave loads saved volumes, clamps them and defaults old saves to 70/85', () => {
  const old = C.parseSave('{"cycle":2}', SAVE_OPTS);
  assert.equal(old.musicVol, 70);
  assert.equal(old.sfxVol, 85);
  assert.equal(old.glass, true, 'old saves default GLASS WARP on');
  assert.equal(old.bloom, true, 'old saves default BLOOM on');
  const set = C.parseSave(JSON.stringify({ musicVol: 35, sfxVol: 0 }), SAVE_OPTS);
  assert.equal(set.musicVol, 35);
  assert.equal(set.sfxVol, 0);
  const high = C.parseSave(JSON.stringify({ musicVol: 250, sfxVol: '80' }), SAVE_OPTS);
  assert.equal(high.musicVol, 100);
  assert.equal(high.sfxVol, 80);
  const bad = C.parseSave(JSON.stringify({ musicVol: 'oops', sfxVol: -20 }), SAVE_OPTS);
  assert.equal(bad.musicVol, 70);
  assert.equal(bad.sfxVol, 0);
});

test('parseSave flags a rejected saved name and drops it', () => {
  const opts = Object.assign({}, SAVE_OPTS, { nameAllowed: (n) => n !== 'BLOCKED' });
  const out = C.parseSave(JSON.stringify({ name: 'BLOCKED' }), opts);
  assert.equal(out.nameRejected, true);
  assert.equal(out.name, '');
  const ok = C.parseSave(JSON.stringify({ name: 'FINE' }), opts);
  assert.equal(ok.nameRejected, false);
  assert.equal(ok.name, 'FINE');
});

test('integration: saved boons drive the boss scale and the cycle text', () => {
  const saved = C.parseSave(JSON.stringify({ cycle: 2, highestBoss: 3, upgrades: ['vigor', 'vigor'] }), SAVE_OPTS);
  const scale = C.boonScaleFor([{ upgrades: saved.upgrades }], UPGRADE_BY_ID);
  assert.ok(Math.abs(scale.power - 0.6) < 1e-12);
  const pct = C.boonScalePct(scale);
  assert.deepEqual(pct, { hp: 24, dmg: 17, speed: 4 });
  assert.equal(C.hasBoonScale(scale), true);
  assert.equal(saved.highestBoss, 3);
  assert.equal(saved.cycle, 2);
  assert.match(C.cycleUpText(saved.cycle), /^Cycle 3/);
});

/* ---------------- co-op name, party and reset rules ---------------- */

test('resolvePlayerName uses the fallback for an empty field and keeps clean names', () => {
  const allow = () => true;
  assert.deepEqual(C.resolvePlayerName('', 'ASTRID', allow), { name: 'ASTRID', rejected: false });
  assert.deepEqual(C.resolvePlayerName('   ', 'ASTRID', allow), { name: 'ASTRID', rejected: false });
  assert.deepEqual(C.resolvePlayerName(null, 'ASTRID', allow), { name: 'ASTRID', rejected: false });
  assert.deepEqual(C.resolvePlayerName('ragnar', 'ASTRID', allow), { name: 'ragnar', rejected: false });
  assert.deepEqual(C.resolvePlayerName('  <b>RAGNAR</b>  ', 'ASTRID', allow), { name: 'bRAGNAR/b', rejected: false });
  assert.deepEqual(C.resolvePlayerName('  RAGNAR  ', 'ASTRID', allow), { name: 'RAGNAR', rejected: false });
  // no fallback given: the default name is VIKING, never empty
  assert.deepEqual(C.resolvePlayerName('', '', allow), { name: 'VIKING', rejected: false });
  // no filter given: a clean name is accepted
  assert.deepEqual(C.resolvePlayerName('FREYA', 'ASTRID'), { name: 'FREYA', rejected: false });
});

test('resolvePlayerName rejects a blocked name and returns the fallback', () => {
  const allow = (n) => String(n).toUpperCase().indexOf('BAD') === -1;
  assert.deepEqual(C.resolvePlayerName('badwolf', 'BJORN', allow), { name: 'BJORN', rejected: true });
  assert.deepEqual(C.resolvePlayerName('GOODBAD', 'BJORN', allow), { name: 'BJORN', rejected: true });
  assert.deepEqual(C.resolvePlayerName('GOOD', 'BJORN', allow), { name: 'GOOD', rejected: false });
  // a name that cleans to nothing falls back without being flagged as blocked
  assert.deepEqual(C.resolvePlayerName('   ', 'BJORN', () => false), { name: 'BJORN', rejected: false });
});

test('resolvePlayerName bounds untrusted wire names before the filter', () => {
  const seen = [];
  const allow = (n) => { seen.push(String(n).length); return true; };
  const raw = 'a'.repeat(200000) + 'x';
  const out = C.resolvePlayerName(raw, 'BJORN', allow);
  assert.deepEqual(out, { name: 'a'.repeat(14), rejected: false });
  assert.deepEqual(seen, [14], 'the filter never scans the huge raw wire string');
});

test('cleanParty keeps valid members, classes and whole damage, capped at four', () => {
  assert.deepEqual(C.cleanParty(null, CLASS_IDS), []);
  assert.deepEqual(C.cleanParty('nope', CLASS_IDS), []);
  assert.deepEqual(C.cleanParty([null, 5, {}], CLASS_IDS), [{ name: 'VIKING', cls: 'bjorn', dmg: 0 }]);
  const list = [
    { name: 'ragnar', cls: 'astrid', dmg: 1234.6 },
    { name: '  <b>FREYA</b> ', cls: 'sigrun', dmg: '987' },
    { name: 'OLAF', cls: 'wizard', dmg: -50 },
    { name: 'LEIF', cls: 'halvar', dmg: 10 },
    { name: 'FIFTH', cls: 'bjorn', dmg: 99 }
  ];
  const out = C.cleanParty(list, CLASS_IDS);
  assert.equal(out.length, 4);
  assert.deepEqual(out[0], { name: 'ragnar', cls: 'astrid', dmg: 1235 });
  assert.deepEqual(out[1], { name: 'bFREYA/b', cls: 'sigrun', dmg: 987 });
  assert.deepEqual(out[2], { name: 'OLAF', cls: 'bjorn', dmg: 0 });
  assert.deepEqual(out[3], { name: 'LEIF', cls: 'halvar', dmg: 10 });
  // explicit cap
  assert.equal(C.cleanParty(list, CLASS_IDS, 2).length, 2);
});

test('partyFromRun lists each co-op player with own damage; solo gives no party', () => {
  const board = { players: { 1: { amount: 420 }, 4: { amount: 88.4 } } };
  const players = [
    { netId: 1, name: 'RAGNAR', classId: 'astrid' },
    { netId: 4, name: 'FREYA', classId: 'sigrun' }
  ];
  assert.deepEqual(C.partyFromRun(players, board), [
    { name: 'RAGNAR', cls: 'astrid', dmg: 420 },
    { name: 'FREYA', cls: 'sigrun', dmg: 88 }
  ]);
  // a missing damage entry is 0, never NaN
  const missing = C.partyFromRun(players, null);
  assert.deepEqual(missing.map(m => m.dmg), [0, 0]);
  // one player (solo) has no party block on the board
  assert.deepEqual(C.partyFromRun([players[0]], board), []);
  assert.deepEqual(C.partyFromRun([], board), []);
  // cleaned through cleanParty, same as stored run records
  const cleaned = C.cleanParty(C.partyFromRun(players, board), CLASS_IDS);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].dmg, 420);
});

test('freshSaga resets cycle, boons and boss progress with new arrays', () => {
  const a = C.freshSaga(), b = C.freshSaga();
  assert.deepEqual(a, { cycle: 1, upgrades: [], highestBoss: 0 });
  assert.notEqual(a.upgrades, b.upgrades);
  a.upgrades.push('vigor'); a.cycle = 4; a.highestBoss = 6;
  assert.deepEqual(b, { cycle: 1, upgrades: [], highestBoss: 0 });
});

/* ---------------- pause class lock and volume panel rules ---------------- */

test('canChangeClass locks the class while paused, playing or picking a boon', () => {
  assert.equal(C.canChangeClass('paused'), false);
  assert.equal(C.canChangeClass('playing'), false);
  assert.equal(C.canChangeClass('upgrade'), false);
  // class picks still work before a run starts
  assert.equal(C.canChangeClass('menu'), true);
  assert.equal(C.canChangeClass('lobby'), true);
  assert.equal(C.canChangeClass('joining'), true);
});

test('a saved run in progress locks class changes in every state until it ends', () => {
  for (const st of ['menu', 'lobby', 'joining', 'ended', 'connecting', 'paused', 'playing', 'upgrade', '', undefined]) {
    assert.equal(C.canChangeClass(st, true), false, 'locked: ' + String(st));
    assert.equal(C.canChangeClass(st, false), C.canChangeClass(st), 'false flag matches the old rule: ' + String(st));
  }
  assert.equal(C.canChangeClass('menu', false), true);
  assert.equal(C.canChangeClass('playing', false), false);
});

test('parseSave tracks an active saved run and migrates old saves', () => {
  assert.equal(C.parseSave('{}', SAVE_OPTS).runActive, false);
  assert.equal(C.parseSave('{"highestBoss":1}', SAVE_OPTS).runActive, true, 'old mid-saga save is active');
  assert.equal(C.parseSave('{"highestBoss":9}', SAVE_OPTS).runActive, true, 'old save before the last boss is active');
  assert.equal(C.parseSave('{"highestBoss":10}', SAVE_OPTS).runActive, false, 'old Saga Complete save is not active');
  assert.equal(C.parseSave('{"cycle":2,"highestBoss":0}', SAVE_OPTS).runActive, true, 'old save in a new cycle is active');
  assert.equal(C.parseSave('{"cycle":2,"highestBoss":10}', SAVE_OPTS).runActive, false, 'old completed cycle is not active');
  assert.equal(C.parseSave('{"runActive":true}', SAVE_OPTS).runActive, true, 'explicit active run at boss 1');
  assert.equal(C.parseSave('{"runActive":false,"highestBoss":4}', SAVE_OPTS).runActive, false, 'explicit end wins over legacy progress');
  assert.equal(C.parseSave('{"runActive":true,"highestBoss":10}', SAVE_OPTS).runActive, false, 'Saga Complete is never active');
  assert.equal(C.parseSave('{"runActive":"yes","highestBoss":3}', SAVE_OPTS).runActive, true, 'non-boolean flag falls back to legacy inference');
  assert.equal(C.parseSave('{"runActive":1,"cycle":1}', SAVE_OPTS).runActive, false, 'non-boolean flag with no progress is inactive');
});

test('volumePanelKey shows sliders only when SOUND is on and a menu is open', () => {
  // SOUND off hides the panel everywhere
  assert.equal(C.volumePanelKey('menu', true, true, false), '');
  assert.equal(C.volumePanelKey('paused', true, false, true), '');
  assert.equal(C.volumePanelKey('playing', true, false, false), '');
  // SOUND on: title screen and pause screen only
  assert.equal(C.volumePanelKey('menu', false, true, false), 'menu');
  assert.equal(C.volumePanelKey('paused', false, false, true), 'pause');
  assert.equal(C.volumePanelKey('playing', false, false, true), 'pause');
  // hidden in a fight, in the lobby and when the menu DOM is not visible
  assert.equal(C.volumePanelKey('playing', false, false, false), '');
  assert.equal(C.volumePanelKey('lobby', false, false, false), '');
  assert.equal(C.volumePanelKey('menu', false, false, false), '');
});

test('cleanParty enforces zero, negative, fractional and non-numeric caps', () => {
  const list = [{ name: 'A', cls: 'bjorn', dmg: 1 }, { name: 'B', cls: 'bjorn', dmg: 2 }];
  assert.deepEqual(C.cleanParty(list, CLASS_IDS, 0), []);
  assert.deepEqual(C.cleanParty(list, CLASS_IDS, -3), []);
  assert.deepEqual(C.cleanParty(list, CLASS_IDS, NaN), []);
  assert.equal(C.cleanParty(list, CLASS_IDS, 1.9).length, 1);
  assert.equal(C.cleanParty(list, CLASS_IDS, '2').length, 2);
  assert.equal(C.cleanParty(list, CLASS_IDS, 1).length, 1);
  // the cap counts valid members only: invalid entries are skipped first
  assert.equal(C.cleanParty([null, 5, { name: 'C', cls: 'bjorn', dmg: 0 }], CLASS_IDS, 1).length, 1);
});

test('partyFromRun tolerates a malformed damage board and bad player entries', () => {
  const players = [{ netId: 1, name: 'A', classId: 'astrid' }, { netId: 2, name: 'B', classId: 'sigrun' }];
  for (const board of [null, undefined, {}, { players: null }, { players: 'oops' }, { players: 7 }]) {
    const out = C.partyFromRun(players, board);
    assert.equal(out.length, 2);
    assert.deepEqual(out.map(m => m.dmg), [0, 0]);
  }
  assert.deepEqual(C.partyFromRun(players, { players: { 1: { amount: 5 }, 2: { amount: 6.4 } } }).map(m => m.dmg), [5, 6]);
  assert.deepEqual(C.partyFromRun([{ netId: 0, name: 'A' }, { netId: 1, name: 'B' }], { players: [{ amount: 5 }, { amount: 6.4 }] }).map(m => m.dmg), [5, 6]);
  assert.equal(C.partyFromRun([null, players[0], 'x', 9], { players: { 1: { amount: 2 } } }).length, 1);
});

test('inputSignature normalises booleans and notices every held-input field', () => {
  const base = { x: 0.5, y: -0.25, a: 1.57, atk: true, blk: false, tap: 0, d: false };
  assert.equal(C.inputSignature(base), '0.5|-0.25|1.57|1|0|0|0');
  assert.equal(C.inputSignature(Object.assign({}, base, { atk: 1, blk: 0 })), C.inputSignature(base));
  for (const ch of [{ x: 0 }, { y: 0 }, { a: 0 }, { atk: false }, { blk: true }, { tap: 1 }, { d: true }]) {
    assert.notEqual(C.inputSignature(Object.assign({}, base, ch)), C.inputSignature(base));
  }
  assert.equal(C.inputSignature(null), '');
  assert.equal(C.inputSignature('in'), '');
  assert.equal(C.inputSignature({ x: 0, y: 0, a: 0 }), '0|0|0|0|0|0|0');
});

test('needsFullSnapshot fires on a signature change and on the slow refresh', () => {
  assert.equal(C.needsFullSnapshot('a', 'a', 999, 0, 1000), false);
  assert.equal(C.needsFullSnapshot('a', 'a', 1000, 0, 1000), true);
  assert.equal(C.needsFullSnapshot('b', 'a', 10, 500, 1000), true);
  assert.equal(C.needsFullSnapshot('a', 'a', 1499, 500), false);
  assert.equal(C.needsFullSnapshot('a', 'a', 1500, 500), true);
  assert.equal(C.needsFullSnapshot('a', 'a', 600, 500, 50), true);
  assert.equal(C.needsFullSnapshot('a', 'a', 500, 0, 0), false);
  assert.equal(C.needsFullSnapshot('a', 'a', 5000, 500, 'oops'), false);
});

test('weightedPick falls back to the last entry when the roll equals the total', () => {
  assert.equal(C.weightedPick([['a', 1], ['b', 2]], () => 1), 'b');
  assert.equal(C.weightedPick([['only', 5]], () => 1), 'only');
});

test('cleanParty clamps non-finite damage and handles missing class lists and caps', () => {
  const out = C.cleanParty([
    { name: 'A', cls: 'astrid', dmg: Infinity },
    { name: 'B', cls: 'sigrun', dmg: -Infinity },
    { name: 'C', cls: 'sigrun', dmg: NaN }
  ], CLASS_IDS);
  assert.deepEqual(out.map(m => m.dmg), [0, 0, 0]);
  assert.deepEqual(C.cleanParty([{ name: 'A', cls: 'halvar', dmg: 4 }], null), [{ name: 'A', cls: 'bjorn', dmg: 4 }]);
  assert.equal(C.cleanParty([{ name: 'A' }, { name: 'B' }], CLASS_IDS, Infinity).length, 2);
  assert.deepEqual(C.cleanParty([{ name: 'A' }], CLASS_IDS, ''), []);
});

test('new co-op helpers tolerate missing or odd inputs', () => {
  assert.equal(C.inputSignature(undefined), '');
  assert.equal(C.inputSignature({}), 'undefined|undefined|undefined|0|0|0|0');
  assert.equal(C.needsFullSnapshot('same', 'same'), false);
  assert.equal(C.needsFullSnapshot('one', 'two'), true);
  assert.equal(C.needsFullSnapshot('same', 'same', '2500', '1000', '1000'), true);
  assert.equal(C.needsFullSnapshot('same', 'same', 2000, -1, 1000), true);
});

test('integration: over-cap co-op party records are trimmed and cleaned', () => {
  const players = [1, 2, 3, 4, 5, 6].map(i => ({ netId: i, name: '  <b>P' + i + '</b> ', classId: i % 2 ? 'astrid' : 'sigrun' }));
  const board = { players: Object.fromEntries(players.map(p => [String(p.netId), { amount: p.netId * 100.4 }])) };
  const party = C.partyFromRun(players, board);
  assert.equal(party.length, 6);
  const cleaned = C.cleanParty(party, CLASS_IDS, 4);
  assert.equal(cleaned.length, 4);
  assert.deepEqual(cleaned.map(m => m.cls), ['astrid', 'sigrun', 'astrid', 'sigrun']);
  assert.equal(cleaned[0].name, 'bP1/b');
  assert.deepEqual(cleaned.map(m => m.dmg), [100, 201, 301, 402]);
});

test('integration: a rejected saved name stays empty and resolves to the class default', () => {
  const allow = (n) => n.toUpperCase().indexOf('BAD') === -1;
  const parsed = C.parseSave(JSON.stringify({ name: 'BADNAME', class: 'astrid' }), Object.assign({}, SAVE_OPTS, { nameAllowed: allow }));
  assert.equal(parsed.nameRejected, true);
  assert.equal(parsed.name, '');
  assert.equal(parsed.class, 'astrid');
  const resolved = C.resolvePlayerName(parsed.name, C.cleanPlayerName('ASTRID'), allow);
  assert.deepEqual(resolved, { name: 'ASTRID', rejected: false });
});

test('class lock and volume panel rules hold for unknown and boundary states', () => {
  for (const st of ['ended', 'connecting', 'lobby', 'menu', '', undefined]) assert.equal(C.canChangeClass(st), true);
  for (const st of ['paused', 'playing', 'upgrade']) assert.equal(C.canChangeClass(st), false);
  assert.equal(C.volumePanelKey('paused', true, true, true), '');
  assert.equal(C.volumePanelKey('menu', false, true, true), 'pause');
  assert.equal(C.volumePanelKey('ended', false, true, true), 'pause');
});

test('prototype keys are ignored by boon rolls and boon scaling', () => {
  const r = lcg(5);
  for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', '']) {
    const rolled = C.rollUpgradesFor(key, 3, r);
    assert.equal(rolled.length, 3, 'three cards for ' + key);
    assert.equal(new Set(rolled).size, 3);
    for (const id of rolled) assert.ok(['sweep', 'parry', 'whetstone', 'ruin', 'skaldsEdge', 'whirlingSteel', 'vigor', 'boots', 'wind', 'thirst', 'bane', 'fury', 'knockback'].includes(id));
    assert.equal(C.boonPowerOf([key], UPGRADE_BY_ID), 0);
    assert.equal(C.boonScaleFor([{ upgrades: [key] }], UPGRADE_BY_ID).power, 0);
  }
  assert.equal(C.rollUpgradesFor(undefined, 3, r).length, 3);
  assert.equal(C.boonPowerOf(['toString', 'vigor'], UPGRADE_BY_ID), 0.30);
  assert.equal(C.boonPowerOf(['vigor'], Object.create(null)), 0);
  assert.equal(C.boonPowerOf(['ghost'], { ghost: {} }), 0.15);
});

test('partyKey changes when any shown party field changes, including name and max HP', () => {
  const base = [{ netId: 1, slot: 0, name: 'RUNE', classId: 'halvar', hp: 100, maxHp: 125, dead: false, isLocal: true }];
  const key = C.partyKey(base);
  assert.ok(key.length > 0);
  assert.equal(C.partyKey(base.map(p => Object.assign({}, p))), key);
  assert.equal(C.partyKey(null), '');
  assert.equal(C.partyKey([null, undefined]), '');
  const changes = [{ name: 'FREYA' }, { maxHp: 150 }, { hp: 99 }, { classId: 'sigrun' }, { dead: true }, { isLocal: false }, { netId: 2 }];
  for (const ch of changes) assert.notEqual(C.partyKey([Object.assign({}, base[0], ch)]), key, JSON.stringify(ch));
  assert.notEqual(C.partyKey([{ netId: 2, slot: 1, name: 'SKADI', classId: 'astrid', hp: 0, maxHp: 100, dead: true, isLocal: false }]), key);
});

test('co-op victory copy promises a fresh Cycle 1 raid and no carried boons', () => {
  const copy = C.coopVictoryCopy();
  assert.match(copy.text, /All 10 cursed lords lie broken in the mud/);
  assert.equal(/eight/i.test(copy.text), false, 'no stale eight-lord count');
  assert.match(C.coopVictoryCopy(7).text, /All 7 cursed lords/);
  assert.match(C.coopVictoryCopy(0).text, /All 10 cursed lords/);
  assert.match(C.coopVictoryCopy(undefined).text, /All 10 cursed lords/);
  assert.equal(copy.again, 'NEW RAID');
  assert.match(copy.text, /next raid starts fresh at Cycle 1/);
  assert.match(copy.text, /every boon is cleared/);
  assert.match(copy.text, /names and classes stay/);
  assert.equal(/boons are carried|Cycle 2 is harder|Your boons carry over/.test(copy.text + ' ' + copy.next), false);
  assert.equal(copy.next, 'CYCLE 1 · NO BOONS CARRIED · NAMES AND CLASSES STAY');
  const copy2 = C.coopVictoryCopy();
  assert.notEqual(copy, copy2, 'fresh object each call so callers cannot share mutable state');
  assert.deepEqual(copy, copy2);
});

test('leaderboardRunNote says when a finished run is marked, missed the top 50, or could not be saved', () => {
  const rows = [{ id: 'new-run' }, { id: 'old-run' }];
  assert.equal(C.leaderboardRunNote(rows, 'new-run', 50), 'YOUR RUN IS MARKED BELOW');
  const full = Array.from({ length: 50 }, (_, i) => ({ id: 'r' + i }));
  assert.equal(C.leaderboardRunNote(full, 'new-run', 50), 'THIS RUN DID NOT REACH THE TOP 50');
  assert.equal(C.leaderboardRunNote([], 'new-run', 50), 'THIS RUN COULD NOT BE SAVED ON THIS DEVICE');
  assert.equal(C.leaderboardRunNote(rows, null, 50), 'THIS RUN COULD NOT BE SAVED ON THIS DEVICE');
  assert.equal(C.leaderboardRunNote(null, 'x'), 'THIS RUN COULD NOT BE SAVED ON THIS DEVICE');
  assert.equal(C.leaderboardRunNote(full, 'r0', 'bad'), 'YOUR RUN IS MARKED BELOW');
  assert.equal(C.leaderboardRunNote([{ id: '__proto__' }], '__proto__', 50), 'YOUR RUN IS MARKED BELOW');
});

test('fxPrewarmPlan lists unique tint keys for every boss marker and projectile', () => {
  const styles = { foe: '#ff5a32', skarn: '#eadcae', syldr: '#b45cff', vargr: '#bfe9ff', fafnir: '#d62828', mordred: '#a8c060', ran: '#7fe8ff', eirvig: '#ff5a48', ironblood: '#cfd3da', hrimgrim: '#f2c94c', nidhogg: '#9fce58' };
  const pal = { syldr: { mid: '#8b3dff', hot: '#f1ddff' }, fafnir: { color: '#d62828' }, hrimgrim: { color: '#f2c94c', mid: '#ffe07a', hot: '#fff6d0' }, nidhogg: { color: '#9fce58', mid: '#c8ea7a', hot: '#f4ffd0' } };
  const plan = C.fxPrewarmPlan(styles, pal);
  const seen = new Set();
  for (const pair of plan) {
    assert.equal(pair.length, 2);
    assert.ok(pair[0] && pair[1]);
    const key = pair[0] + '|' + pair[1];
    assert.equal(seen.has(key), false, 'duplicate ' + key);
    seen.add(key);
  }
  for (const style of Object.keys(styles)) {
    for (const id of ['portal', 'explosion', 'wind']) assert.ok(seen.has(id + '|' + styles[style]), style + ' ' + id);
  }
  for (const [id, style] of [['rocks', 'skarn'], ['spell_firebomb', 'skarn'], ['fireball', 'syldr'], ['earth_spike', 'vargr'], ['earth_spike', 'fafnir'], ['earth_spike', 'mordred'], ['geyser', 'mordred'], ['geyser', 'ran'], ['tornado', 'ran'], ['spear', 'eirvig'], ['rocks', 'ironblood'], ['fireball', 'ironblood'], ['spell_firebomb', 'ironblood'], ['lightning', 'hrimgrim'], ['fireball', 'hrimgrim'], ['darkbolt', 'nidhogg'], ['earth_spike', 'nidhogg'], ['earth_spike', 'foe'], ['geyser', 'foe']]) {
    assert.ok(seen.has(id + '|' + styles[style]), id + ' for ' + style);
  }
  // Real Pixel Art Spells projectile strips for all ten ranged stage-foe sets.
  for (const [id, color] of [['spell_orb', '#ffd38a'], ['spell_fireball', '#ffb24a'], ['spell_icelance', '#d8f2ff'], ['spell_firebomb', '#e8ff8a'], ['spell_darkorb', '#8fe8d8'], ['spell_waterorb', '#a8e4ff'], ['spell_arcanebolt', '#ff8a7a'], ['spell_rocksling', '#ffc06a'], ['spell_lightbolt', '#f2c94c'], ['spell_plantmissile', '#c8ea7a']]) {
    assert.ok(seen.has(id + '|' + color), id + ' ' + color);
  }
  for (const [id, color] of [['fireball', '#d62828'], ['fireball', '#ff5a2e'], ['water', '#5fe0c8'], ['water', '#4fd0ff'], ['spear', '#ff6a4a'], ['tornado', '#4fd0ff'], ['portal', '#8b3dff'], ['explosion', '#f1ddff'], ['lightning', '#f2c94c'], ['lightning', '#ffe07a'], ['lightning', '#fff6d0'], ['darkbolt', '#9fce58'], ['darkbolt', '#c8ea7a'], ['fireball', '#f2c94c']]) {
    assert.ok(seen.has(id + '|' + color), id + ' ' + color);
  }
  for (const [id, color] of [['explosion', '#ff8a3d'], ['explosion', '#8b7862'], ['explosion', '#ff5a2e'], ['explosion', '#ffb04d'], ['explosion', '#ff7a33'], ['explosion', '#38d8c0'], ['explosion', '#bfeaff'], ['rocks', '#ff8a3d'], ['rocks', '#ff7a33'], ['earth_spike', '#9fe6ff'], ['earth_spike', '#ff7a33'], ['geyser', '#a8fff0'], ['wind', '#ff5a2e'], ['explosion', '#c8d8e8'], ['explosion', '#c88a7a'], ['explosion', '#b08a7a'], ['explosion', '#ffd76a'], ['explosion', '#ffe07a'], ['explosion', '#f2c94c'], ['explosion', '#b4dc66'], ['explosion', '#9fce58'], ['wind', '#ffe07a'], ['wind', '#c8ea7a'], ['earth_spike', '#9fce58']]) {
    assert.ok(seen.has(id + '|' + color), id + ' ' + color);
  }
  assert.equal(plan.length, 111);
  const sparse = C.fxPrewarmPlan({ skarn: '#eadcae' }, null);
  assert.ok(sparse.some(p => p[0] === 'rocks' && p[1] === '#eadcae'));
  assert.equal(sparse.some(p => p[0] === 'portal' && p[1] === '#b45cff'), false);
  const empty = C.fxPrewarmPlan(null, null);
  assert.ok(empty.some(p => p[0] === 'fireball' && p[1] === '#ff5a2e'));
  assert.ok(empty.some(p => p[0] === 'explosion' && p[1] === '#8b7862'));
  assert.equal(empty.some(p => p[1] === '#b45cff' || p[1] === '#eadcae'), false);
  assert.equal(empty.some(p => p[0] === 'portal'), false);
  assert.equal(empty.some(p => p[0] === 'wind' && p[1] === '#bfe9ff'), false);
  assert.deepEqual(C.fxPrewarmPlan('bad', 'bad'), empty);
});

test('stageWaveSpec keeps the normal wave and makes the hard and final waves fair steps up', () => {
  assert.equal(C.STAGE_WAVES, 3);
  assert.equal(C.stageWaveSpec(1, 1, 0).count, 3);
  assert.equal(C.stageWaveSpec(1, 2, 0).count, 4);
  assert.equal(C.stageWaveSpec(1, 4, 0).count, 5);
  assert.equal(C.stageWaveSpec(3, 1, 0).count, 3);
  assert.equal(C.stageWaveSpec(4, 1, 0).count, 4);
  assert.equal(C.stageWaveSpec(1, 1, 0).rangedCount, 1);
  assert.equal(C.stageWaveSpec(4, 1, 0).rangedCount, 2);
  assert.equal(C.stageWaveSpec(1, 1, 0).total, 12);
  assert.equal(C.stageWaveSpec(1, 1, 2).total, 20);
  assert.equal(C.stageWaveSpec(1, 1, 0).respawnCap, 7);
  assert.equal(C.stageWaveSpec(1, 1, 0).scheduled, 2);
  for (const cyc of [1, 2, 4, 9]) {
    for (const party of [1, 2, 3, 4]) {
      const normal = C.stageWaveSpec(cyc, party, 0);
      const hard = C.stageWaveSpec(cyc, party, 1);
      const final = C.stageWaveSpec(cyc, party, 2);
      assert.equal(normal.wave, 0);
      assert.equal(hard.wave, 1);
      assert.equal(final.wave, 2);
      assert.ok(hard.count >= normal.count && hard.count <= 6, 'hard wave fits the six spawn spots');
      assert.equal(hard.count, Math.min(6, normal.count + 1));
      if (normal.count < 6) assert.ok(hard.count > normal.count, 'hard wave adds a foe when a spot is free');
      assert.equal(final.count, Math.min(6, normal.count + 2));
      assert.ok(final.count >= hard.count && final.count <= 6, 'final wave fits the six spawn spots');
      assert.ok(hard.rangedCount >= 1 && hard.rangedCount <= hard.count - 1);
      assert.ok(final.rangedCount >= 1 && final.rangedCount <= final.count - 1);
      assert.ok(hard.hpMul > 1.15 && hard.hpMul <= 1.3, 'hard wave health is a small step up');
      assert.ok(hard.dmgMul > 1 && hard.dmgMul <= 1.2);
      assert.ok(hard.speedMul > 1 && hard.speedMul <= 1.15);
      assert.ok(hard.windupMul < 1 && hard.recoverMul < 1 && hard.gapMul < 1, 'hard wave attacks faster');
      assert.ok(final.hpMul > hard.hpMul && final.hpMul <= 1.6, 'final wave is another fair health step');
      assert.ok(final.dmgMul > hard.dmgMul && final.dmgMul <= 1.35);
      assert.ok(final.speedMul > hard.speedMul && final.speedMul <= 1.25);
      assert.ok(final.windupMul < hard.windupMul && final.recoverMul < hard.recoverMul && final.gapMul < hard.gapMul, 'final wave attacks faster still');
    }
  }
  assert.equal(C.stageWaveSpec(1, 1, 0).hpMul, 1);
  assert.equal(C.stageWaveSpec(1, 1, 1).hpMul, 1.24);
  assert.equal(C.stageWaveSpec(1, 1, 2).hpMul, 1.46);
  assert.equal(C.stageWaveSpec(1, 1, 3).wave, 2, 'wave 3 clamps to the final wave');
  assert.equal(C.stageWaveSpec(1, 1, 3).hpMul, 1.46);
  assert.equal(C.stageWaveSpec(1, 1, 0).windupMul, 1);
  assert.equal(C.stageWaveSpec(1, 1, 1).windupMul, 0.88);
  assert.equal(C.stageWaveSpec(1, 1, 2).windupMul, 0.8);
  // Odd or missing inputs fall back to a safe wave 0 or final wave.
  assert.equal(C.stageWaveSpec(null, null, null).count, 3);
  assert.equal(C.stageWaveSpec(0, 0, -1).wave, 0);
  assert.equal(C.stageWaveSpec(-2, 99, 1).count, 6);
  assert.equal(C.stageWaveIndex(0), 0);
  assert.equal(C.stageWaveIndex(1), 1);
  assert.equal(C.stageWaveIndex(2), 2);
  assert.equal(C.stageWaveIndex(99), 2);
  assert.equal(C.stageWaveIndex(-5), 0);
  assert.equal(C.stageWaveIndex('bad'), 0);
});

test('fxFightPlan warms only the current round tints, including dash bursts, hazards and stage foes', () => {
  const styles = { foe: '#ff5a32', skarn: '#eadcae', syldr: '#b45cff', vargr: '#bfe9ff', fafnir: '#d62828', mordred: '#a8c060', ran: '#7fe8ff', eirvig: '#ff5a48', ironblood: '#cfd3da', hrimgrim: '#f2c94c', nidhogg: '#9fce58' };
  const pal = { syldr: { mid: '#8b3dff', hot: '#f1ddff' }, fafnir: { color: '#d62828' }, hrimgrim: { color: '#f2c94c', mid: '#ffe07a', hot: '#fff6d0' }, nidhogg: { color: '#9fce58', mid: '#c8ea7a', hot: '#f4ffd0' } };
  const rounds = [
    { key: 'skarn', aura: '#ff7a33', arena: 0, stageColor: '#ffb066', stageShot: 'spell_orb', stageShotColor: '#ffd38a' },
    { key: 'syldr', aura: '#a24cff', arena: 0, stageColor: '#ff8a3d', stageShot: 'spell_fireball', stageShotColor: '#ffb24a' },
    { key: 'vargr', aura: '#8fd8ff', arena: 1, stageColor: '#bfeaff', stageShot: 'spell_icelance', stageShotColor: '#d8f2ff' },
    { key: 'fafnir', aura: '#d62828', arena: 1, stageColor: '#ff8a3d', stageShot: 'spell_firebomb', stageShotColor: '#e8ff8a' },
    { key: 'mordred', aura: '#38d8c0', arena: 2, stageColor: '#ff9a7a', stageShot: 'spell_darkorb', stageShotColor: '#8fe8d8' },
    { key: 'ran', aura: '#4fd0ff', arena: 2, stageColor: '#8fd8ff', stageShot: 'spell_waterorb', stageShotColor: '#a8e4ff' },
    { key: 'eirvig', aura: '#ff3b2e', arena: 3, stageColor: '#ff7a6a', stageShot: 'spell_arcanebolt', stageShotColor: '#ff8a7a' },
    { key: 'ironblood', aura: '#ff3b2e', arena: 3, stageColor: '#ffb066', stageShot: 'spell_rocksling', stageShotColor: '#ffc06a' },
    { key: 'hrimgrim', aura: '#ffd76a', arena: 4, stageColor: '#ffe07a', stageShot: 'spell_lightbolt', stageShotColor: '#f2c94c' },
    { key: 'nidhogg', aura: '#b4dc66', arena: 4, stageColor: '#b4dc66', stageShot: 'spell_plantmissile', stageShotColor: '#c8ea7a' }
  ];
  const plans = rounds.map(info => C.fxFightPlan(styles, pal, info));
  const keys = (plan) => new Set(plan.map(p => p[0] + '|' + p[1]));
  for (let i = 0; i < plans.length; i++) {
    const plan = plans[i], seen = keys(plan), info = rounds[i], sc = styles[info.key];
    assert.equal(seen.size, plan.length, 'round ' + i + ' has no duplicates');
    for (const k of [['portal', sc], ['explosion', sc], ['wind', sc], ['portal', styles.foe], ['explosion', styles.foe], ['explosion', info.aura], ['explosion', info.stageColor], [info.stageShot, info.stageShotColor]]) {
      assert.ok(seen.has(k[0] + '|' + k[1]), 'round ' + i + ' needs ' + k[0] + ' ' + k[1]);
    }
    // 20 base keys plus the ranged stage foe's real projectile strip.
    assert.ok(plan.length <= 21, 'round ' + i + ' plan stays small (' + plan.length + ' keys)');
    for (let j = 0; j < rounds.length; j++) {
      if (rounds[j].key === info.key) continue;
      assert.equal(seen.has('portal|' + styles[rounds[j].key]), false, 'round ' + i + ' excludes boss ' + rounds[j].key + ' portal');
    }
  }
  const k0 = keys(plans[0]);
  for (const pair of [['explosion', '#ff5a32'], ['explosion', '#ff8a3d'], ['explosion', '#ff6a32'], ['explosion', '#8b7862'], ['rocks', '#eadcae'], ['rocks', '#ff8a3d'], ['explosion', '#ffb066'], ['spell_firebomb', '#eadcae'], ['spell_orb', '#ffd38a']]) assert.ok(k0.has(pair[0] + '|' + pair[1]), 'skarn ' + pair.join(' '));
  assert.equal(k0.has('portal|#8b3dff') || k0.has('geyser|#5fe0c8') || k0.has('water|#5fe0c8'), false);
  const k1 = keys(plans[1]);
  for (const pair of [['portal', '#8b3dff'], ['fireball', '#b45cff'], ['explosion', '#f1ddff'], ['explosion', '#a24cff'], ['explosion', '#ff8a3d']]) assert.ok(k1.has(pair[0] + '|' + pair[1]), 'syldr ' + pair.join(' '));
  assert.equal(k1.has('portal|#8b7862'), false);
  const k2 = keys(plans[2]);
  for (const pair of [['earth_spike', '#bfe9ff'], ['earth_spike', '#8fd8ff'], ['earth_spike', '#9fe6ff'], ['explosion', '#c8d8e8'], ['explosion', '#bfeaff']]) assert.ok(k2.has(pair[0] + '|' + pair[1]), 'vargr ' + pair.join(' '));
  assert.equal(k2.has('geyser|#5fe0c8'), false);
  const k3 = keys(plans[3]);
  for (const pair of [['earth_spike', '#d62828'], ['fireball', '#d62828'], ['explosion', '#d62828'], ['explosion', '#ff8a3d']]) assert.ok(k3.has(pair[0] + '|' + pair[1]), 'fafnir ' + pair.join(' '));
  const k4 = keys(plans[4]);
  for (const pair of [['geyser', '#a8c060'], ['geyser', '#ff5a32'], ['geyser', '#5fe0c8'], ['geyser', '#a8fff0'], ['geyser', '#ff5a32'], ['water', '#5fe0c8'], ['wind', '#5fe0c8'], ['earth_spike', '#5fe0c8'], ['explosion', '#38d8c0'], ['explosion', '#ff9a7a']]) assert.ok(k4.has(pair[0] + '|' + pair[1]), 'mordred ' + pair.join(' '));
  assert.equal(k4.has('tornado|#7fe8ff') || k4.has('earth_spike|#ff7a33'), false);
  const k5 = keys(plans[5]);
  for (const pair of [['geyser', '#7fe8ff'], ['geyser', '#4fd0ff'], ['geyser', '#a8ecff'], ['geyser', '#5fe0c8'], ['tornado', '#7fe8ff'], ['tornado', '#4fd0ff'], ['water', '#4fd0ff'], ['explosion', '#4fd0ff'], ['explosion', '#8fd8ff']]) assert.ok(k5.has(pair[0] + '|' + pair[1]), 'ran ' + pair.join(' '));
  assert.equal(k5.has('earth_spike|#ff7a33'), false);
  const k6 = keys(plans[6]);
  for (const pair of [['spear', '#ff5a48'], ['spear', '#ff6a4a'], ['earth_spike', '#ff5a32'], ['earth_spike', '#ff7a33'], ['explosion', '#ff6a4a'], ['explosion', '#ffb04d'], ['explosion', '#c88a7a'], ['explosion', '#ff3b2e'], ['wind', '#ff6a4a']]) assert.ok(k6.has(pair[0] + '|' + pair[1]), 'eirvig ' + pair.join(' '));
  assert.equal(k6.has('water|#4fd0ff'), false);
  const k7 = keys(plans[7]);
  for (const pair of [['rocks', '#cfd3da'], ['rocks', '#ff7a33'], ['fireball', '#cfd3da'], ['fireball', '#ff5a2e'], ['explosion', '#ff5a2e'], ['explosion', '#ffb04d'], ['explosion', '#ff8a3d'], ['explosion', '#b08a7a'], ['explosion', '#ff3b2e'], ['explosion', '#ffb066'], ['earth_spike', '#ff5a32'], ['earth_spike', '#ff7a33'], ['wind', '#ff5a2e'], ['spell_firebomb', '#cfd3da'], ['spell_rocksling', '#ffc06a']]) assert.ok(k7.has(pair[0] + '|' + pair[1]), 'ironblood ' + pair.join(' '));
  const k8 = keys(plans[8]);
  for (const pair of [['portal', '#f2c94c'], ['explosion', '#f2c94c'], ['wind', '#f2c94c'], ['lightning', '#f2c94c'], ['fireball', '#f2c94c'], ['lightning', '#ffe07a'], ['lightning', '#fff6d0'], ['wind', '#ffe07a'], ['explosion', '#ffd76a'], ['explosion', '#ffe07a'], ['lightning', '#ff5a32']]) assert.ok(k8.has(pair[0] + '|' + pair[1]), 'hrimgrim ' + pair.join(' '));
  assert.equal(k8.has('portal|#9fce58') || k8.has('portal|#cfd3da') || k8.has('darkbolt|#9fce58'), false, 'hrimgrim round excludes other bosses');
  const k9 = keys(plans[9]);
  for (const pair of [['portal', '#9fce58'], ['explosion', '#9fce58'], ['wind', '#9fce58'], ['darkbolt', '#9fce58'], ['earth_spike', '#9fce58'], ['darkbolt', '#c8ea7a'], ['wind', '#c8ea7a'], ['explosion', '#b4dc66'], ['explosion', '#9fce58'], ['lightning', '#f2c94c']]) assert.ok(k9.has(pair[0] + '|' + pair[1]), 'nidhogg ' + pair.join(' '));
  assert.equal(k9.has('portal|#f2c94c') || k9.has('portal|#cfd3da') || k9.has('fireball|#f2c94c') || k9.has('lightning|#ffe07a'), false, 'nidhogg round excludes other bosses');
  // Every per-round key is covered by the complete diagnostic plan.
  const full = keys(C.fxPrewarmPlan(styles, pal));
  for (const plan of plans) for (const key of keys(plan)) assert.ok(full.has(key), 'full plan covers ' + key);
  // Sparse and invalid inputs stay safe.
  const sparse = keys(C.fxFightPlan(styles, null, { key: 'syldr' }));
  assert.ok(sparse.has('portal|#b45cff'));
  assert.equal(sparse.has('portal|#8b3dff') || sparse.has('fireball|#d62828'), false);
  assert.deepEqual(C.fxFightPlan(null, null, { key: 'skarn' }), []);
  assert.deepEqual(C.fxFightPlan(styles, pal, null), []);
  assert.deepEqual(C.fxFightPlan(styles, pal, 'skarn'), []);
});

test('formatScore rounds to a whole number and never prints NaN for bad input', () => {
  assert.equal(C.formatScore(undefined), '0');
  assert.equal(C.formatScore(null), '0');
  assert.equal(C.formatScore('nope'), '0');
  assert.equal(C.formatScore(NaN), '0');
  assert.equal(C.formatScore(Infinity), '0');
  assert.equal(C.formatScore('1234.6'), '1,235');
});

test('safeColor accepts only plain hex colours and uses a safe fallback', () => {
  assert.equal(C.safeColor('#abc', '#000000'), '#abc');
  assert.equal(C.safeColor('#abcd', '#000000'), '#abcd');
  assert.equal(C.safeColor('#a1b2c3', '#000000'), '#a1b2c3');
  assert.equal(C.safeColor('#a1b2c3ff', '#000000'), '#a1b2c3ff');
  for (const bad of ['red', 'rgb(1,2,3)', '#12', '#12345', '#gggggg', 'red;background:url(x)', '" onmouseover="alert(1)', null, undefined, 7, {}]) {
    assert.equal(C.safeColor(bad, '#ffb066'), '#ffb066', 'bad colour ' + String(bad));
  }
  // A bad fallback is replaced too, so a caller can never inject through it.
  assert.equal(C.safeColor(null, 'url(javascript:alert(1))'), '#c65a3a');
  assert.equal(C.safeColor(null), '#c65a3a');
});

test('name, save and party helpers handle negative caps and malformed fields safely', () => {
  assert.equal(C.cleanPlayerName('RAGNAR', -5), '');
  assert.equal(C.cleanPlayerName('RAGNAR', 0), '');
  assert.equal(C.cleanPlayerName('RAGNAR', NaN), '');
  assert.equal(C.cleanPlayerName('RAGNAR', -Infinity), '');
  assert.equal(C.cleanPlayerName('RAGNAR', 3), 'RAG');

  // A bad bossCount must never turn highestBoss into NaN (which breaks the save UI).
  for (const bossCount of ['ten', NaN, -1, 0, Infinity, null]) {
    const opts = Object.assign({}, SAVE_OPTS, { bossCount });
    const out = C.parseSave(JSON.stringify({ highestBoss: 7, cycle: 2, runActive: true }), opts);
    assert.equal(out.highestBoss, 7, 'bossCount ' + String(bossCount));
    assert.equal(out.runActive, true);
  }
  const saved = C.parseSave(JSON.stringify({ highestBoss: 99 }), SAVE_OPTS);
  assert.equal(saved.highestBoss, 10);

  const players = [
    { netId: 1, name: '<b>RAGNAR</b>', classId: 'astrid' },
    { netId: 2, name: '', classId: '<script>' },
    { netId: 3, name: 'OLAF', classId: 'sigrun' },
    { netId: 4, name: 'FREYA', classId: 'bjorn' }
  ];
  const board = { players: { 1: { amount: 'NaN' }, 2: { amount: -50 }, 3: { amount: Infinity }, 4: { amount: '41.6' } } };
  assert.deepEqual(C.partyFromRun(players, board), [
    { name: 'bRAGNAR/b', cls: 'astrid', dmg: 0 },
    { name: 'VIKING', cls: 'bjorn', dmg: 0 },
    { name: 'OLAF', cls: 'sigrun', dmg: 0 },
    { name: 'FREYA', cls: 'bjorn', dmg: 42 }
  ]);

  assert.equal(C.boonPowerOf('vigor', UPGRADE_BY_ID), 0);
  assert.equal(C.boonPowerOf(['nospec'], UPGRADE_BY_ID), 0.15);
  assert.equal(C.boonPowerOf(['x'], { x: { power: 'bad' } }), 0.15);
  assert.deepEqual(C.boonScaleFor({}, UPGRADE_BY_ID), { power: 0, stacks: 0, hpMul: 1, dmgMul: 1, speedMul: 1 });
  const mixed = C.boonScaleFor([{ upgrades: 'vigor' }, { upgrades: ['vigor'] }, null], UPGRADE_BY_ID);
  assert.ok(Math.abs(mixed.power - 0.15) < 1e-12);
  assert.equal(mixed.stacks, 0.5);
  assert.ok(Math.abs(mixed.hpMul - 1.06) < 1e-12 && Math.abs(mixed.dmgMul - 1.042) < 1e-12 && Math.abs(mixed.speedMul - 1.0105) < 1e-12);
  assert.deepEqual(C.boonScalePct(null), { hp: 0, dmg: 0, speed: 0 });
  assert.deepEqual(C.boonScalePct({ hpMul: 'bad', dmgMul: NaN }), { hp: 0, dmg: 0, speed: 0 });
  assert.equal(C.hasBoonScale({ power: '0.5' }), false);
  assert.equal(C.hasBoonScale({ power: Infinity }), false);
  assert.equal(C.hasBoonScale({ power: 0.02 }), true);
});

test('placeStageSpawns keeps spawn points clear of every player, enemy and obstacle', () => {
  const arena = { cx: 640, cy: 462, rx: 560, ry: 224 };
  const players = [null, { x: 640, y: 600 }, { x: 430, y: 380 }];
  const obstacles = [{ x: 640, y: 462, r: 34 }, { x: 300, y: 500 }];
  const radii = [20, 22, 22, 22];
  const pts = C.placeStageSpawns({ arena, players, radii, obstacles, random: lcg(42) });
  assert.equal(pts.length, radii.length);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], r = radii[i];
    const nx = (a.x - arena.cx) / (arena.rx - r - 4), ny = (a.y - arena.cy) / (arena.ry - r - 4);
    assert.ok(nx * nx + ny * ny <= 1 + 1e-9, 'inside arena with body radius');
    for (const p of players) if (p) assert.ok(Math.hypot(a.x - p.x, a.y - p.y) >= 150 - 1e-6);
    for (const o of obstacles) assert.ok(Math.hypot(a.x - o.x, a.y - o.y) >= r + (o.r || 0) - 1e-6);
    for (let j = 0; j < i; j++) assert.ok(Math.hypot(a.x - pts[j].x, a.y - pts[j].y) >= r + radii[j] + 24 - 1e-6);
  }
});

test('placeStageSpawns tolerates missing options and uses the furthest open fallback', () => {
  const arena = { cx: 640, cy: 462, rx: 560, ry: 224 };
  assert.deepEqual(C.placeStageSpawns(null), []);
  assert.deepEqual(C.placeStageSpawns({ radii: [] }), []);
  // Default arena, default random, invalid radii and non-array players/obstacles.
  const custom = C.placeStageSpawns({
    arena, players: 'bad', radii: [0, -3, 'bad'], obstacles: 'bad',
    minPlayerDist: 0, gap: 0, tries: 0, random: () => 0.25
  });
  assert.equal(custom.length, 3);
  const defaults = C.placeStageSpawns({ radii: [22], tries: 1 });
  assert.equal(defaults.length, 1);
  // Missing obstacle radius is treated as zero and rejected.
  const blocked = C.placeStageSpawns({ arena, players: [{ x: 100, y: 400 }], radii: [22], obstacles: [{ x: 640, y: 462 }], tries: 1, random: () => 0 });
  assert.ok(Math.hypot(blocked[0].x - 640, blocked[0].y - 462) >= 22 - 1e-6);
  // Random samples all hit the player: bounded tries then furthest open points, kept apart.
  let calls = 0;
  const random = () => { calls++; return 0; };
  const fallback = C.placeStageSpawns({ arena, players: [{ x: 640, y: 462 }], radii: [22, 22], tries: 3, random });
  assert.equal(calls, 12);
  assert.ok(Math.hypot(fallback[0].x - 640, fallback[0].y - 462) > 500);
  assert.ok(Math.hypot(fallback[0].x - fallback[1].x, fallback[0].y - fallback[1].y) >= 22 + 22 + 24 - 1e-6);
  // A tiny arena has no open floor: fallback still returns a safe object without throwing.
  const tiny = C.placeStageSpawns({ arena: { cx: 0, cy: 0, rx: 10, ry: 10 }, radii: [22], tries: 1, random: () => 0.5 });
  assert.equal(tiny.length, 1);
  assert.ok(Number.isFinite(tiny[0].x) && Number.isFinite(tiny[0].y));
});

test('round-3 edge branches: wraps, missing keys, fallbacks and cold FX plans stay safe', () => {
  assert.ok(Math.abs(C.angDiff(-2, 3) - (-5 + 2 * Math.PI)) < 1e-12, 'negative wrap adds TAU');
  const twoKey = C.partyKey([
    { netId: 1, slot: 0, name: '', classId: '', hp: 0, maxHp: 100, dead: false, isLocal: false },
    { netId: 2, slot: 1, name: 'A', classId: 'x', hp: 10, maxHp: 100, dead: false, isLocal: false }
  ]);
  assert.match(twoKey, /\|/);
  assert.equal(C.weightedPick([['only', 1]]), 'only');
  assert.deepEqual(C.rollPool(['a'], 1), ['a']);
  assert.ok(Math.abs(C.screenToFloorAngle(undefined, NaN)) < 1e-12);
  assert.ok(Math.abs(C.floorToScreenAngle(Infinity)) < 1e-12);
  assert.equal(C.floorMeleeHits({ shape: 'line', angle: 0, width: 10 }, 0, 0, 1, 0, 0), false);
  assert.equal(C.floorMeleeHits({ shape: 'line', angle: 0, range: 10 }, 0, 0, 1, 0, 0), false);
  assert.equal(C.floorMeleeHits({ shape: 'cone', angle: 0, range: 100 }, 0, 0, 10, 0, 0), false);
  assert.equal(C.floorMeleeHits({ shape: 'cone', angle: 0, range: 200, arc: .36 }, 0, 0, 300, 0, 0), false);
  assert.equal(C.floorMeleeHits({ shape: 'cone', angle: 0, range: 100, arc: .5 }, 0, 0, 95, 60 * C.GYS, 15), true, 'body edge clips the cone');
  assert.equal(C.chargeReadyStep(0, 1, 3, 0).warning, false);
  const sorted = C.sortRuns([
    { score: 1, at: 1, id: 'c' }, { score: 1, at: 1, id: 'b' }, { score: 1, at: 1, id: 'a' }
  ]);
  assert.deepEqual(sorted.map(r => r.id), ['c', 'b', 'a']);
  const coldPlan = C.fxFightPlan({ unknown: '#123456', foe: '#654321' }, null, { key: 'unknown', stageColor: '#111111' });
  assert.ok(coldPlan.some(p => p[0] === 'portal' && p[1] === '#123456'));
  assert.ok(coldPlan.some(p => p[0] === 'explosion' && p[1] === '#111111'));
  // An owned id listed as common is skipped by boonCommonEntries, and an exhausted pool stops cleanly.
  const pool = C.BOON_POOLS.halvar;
  const originalCommon = pool.common.slice();
  pool.common.push('sweep');
  try {
    const cards = C.rollUpgradesFor('halvar', 30, lcg(7));
    assert.equal(new Set(cards).size, cards.length, 'all exhausted boons stay unique');
    assert.ok(cards.length > 3);
  } finally { pool.common = originalCommon; }
  const allCards = C.rollUpgradesFor('halvar', 30, lcg(99));
  assert.equal(new Set(allCards).size, allCards.length);
  // An empty class pool falls back to the common pool instead of returning nothing.
  const originalOwn = pool.own;
  pool.own = [];
  try {
    const commonOnly = C.rollUpgradesFor('halvar', 1, lcg(3));
    assert.equal(commonOnly.length, 1);
    assert.ok(pool.common.indexOf(commonOnly[0]) !== -1);
  } finally { pool.own = originalOwn; }
});

test('round 22: clampToArenaFloor returns a point strictly inside the ellipse', () => {
  const ARENA = { cx: 640, cy: 462, rx: 560, ry: 224 };
  const at = C.clampToArenaFloor(ARENA.cx + ARENA.rx, ARENA.cy, 22, ARENA);
  assert.equal(at.hit, true);
  assert.ok(C.inArenaFloor(at.x, at.y, 22, ARENA));
  const corner = C.clampToArenaFloor(ARENA.cx + ARENA.rx - 22, ARENA.cy + ARENA.ry - 22, 22, ARENA);
  assert.equal(corner.hit, true);
  assert.ok(C.inArenaFloor(corner.x, corner.y, 22, ARENA));
  const inside = C.clampToArenaFloor(640, 462, 22, ARENA);
  assert.equal(inside.hit, false);
  assert.equal(inside.x, 640);
});
