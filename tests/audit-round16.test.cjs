'use strict';

// Audit round 16: 2-10 FPS and 0.5-1 s frame patterns count full real time for
// the picker deadline, lock and guest clocks; isolated gaps over 1 s still cap
// active time. HUD scores with 7+ digits scale inside the plate, and long boon
// names and plate details wrap instead of overlapping or clipping.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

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
  const ctx = Object.assign({ console, Math }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  return ctx;
}

function hostEnv(autoPick) {
  const entry = { conn: { peer: 'a' }, player: { name: 'AUDIE' }, lastSeen: 0 };
  const holds = [];
  return {
    entry, holds,
    env: {
      STALL_FRAME_S: 1, SNAP_MS: 100000,
      performance: { now: () => 0 },
      net: { mode: 'host', pvp: false, welcome: false, conns: new Map([['a', entry]]), lastSnapAt: 0 },
      game: { state: 'upgrade', upgradeAt: 0, arenaIntroActive: false },
      detailDocHidden() { return false; },
      hostAutoPick() { autoPick.count++; },
      hostSendSnapshot() {},
      holdUpgradeLock(now) { holds.push(now); },
      arenaEntranceActive() { return false; },
      checkSilentCoopGuests() {},
      checkSilentPvpRivals() {}
    }
  };
}

test('audit round 16: 2/3/5/10 FPS and 0.5-1 s patterns keep host picker and guest clocks on real time', () => {
  const patterns = [
    { label: '2 FPS', dts: [0.5] },
    { label: '3 FPS', dts: [1 / 3] },
    { label: '5 FPS', dts: [0.2] },
    { label: '10 FPS', dts: [0.1] },
    { label: '0.5-1 s alternating', dts: [0.5, 1] }
  ];
  for (const pat of patterns) {
    const autoPick = { count: 0 };
    const { env, entry, holds } = hostEnv(autoPick);
    const fnNames = [
      'refreshHostPeerSeen', 'shiftHostPeerSeen', 'coopGuestClockIdle',
      'hostUpgradeAutoPick', 'hostNetTick', 'noteLongFrameStall'
    ];
    const ctx = loadFns(fnNames, env);
    let t = 0, pickedAt = 0, frames = 0;
    while (t < 40 && !autoPick.count) {
      const dt = pat.dts[frames % pat.dts.length];
      frames++;
      t += dt;
      const noted = ctx.noteLongFrameStall(dt, t * 1000);
      assert.equal(noted, false, pat.label + ' frame gap ' + dt + ' s is not a stall');
      ctx.hostNetTick(t * 1000);
      if (autoPick.count) pickedAt = t;
    }
    const maxDt = Math.max(...pat.dts);
    assert.equal(autoPick.count, 1, pat.label + ' auto-pick fires once');
    assert.ok(pickedAt > 30 && pickedAt <= 30 + maxDt + 1e-9,
      pat.label + ' auto-pick fires on time at ' + pickedAt + ' s');
    assert.equal(env.game.upgradeAt, 0, pat.label + ' does not push the picker deadline');
    assert.deepEqual(holds, [], pat.label + ' does not shift the picker lock clock');
    assert.ok(pickedAt * 1000 - entry.lastSeen <= maxDt * 1000 + 1e-6, pat.label + ' pauses peer clocks during the picker without losing active age');

    // Guest clocks see the same real time: no stall shift, silence still expires at 7 s.
    const guestNet = {
      mode: 'guest', pvp: false, welcome: true, lastHostSeenAt: 0,
      inputUnackedSince: 0, pickerBeatAt: 0, conns: new Map()
    };
    const upgradeLock = { left: 0, last: 0, active: false };
    const guestEnv = {
      STALL_FRAME_S: 1, UPGRADE_LOCK_MS: 1000,
      performance: { now: () => 0 },
      net: guestNet,
      game: { state: 'upgrade', upgradeAt: 0 },
      upgradeLock,
      upgradeEl: null,
      detailDocHidden() { return false; },
      syncUpgradeLockUi() {}
    };
    const gctx = loadFns([
      'noteLongFrameStall', 'shiftGuestStallClock', 'isCoopHostSilent',
      'beginUpgradeLock', 'endUpgradeLock', 'holdUpgradeLock', 'tickUpgradeLock'
    ], guestEnv);
    let gt = 0, gf = 0, lockEndedAt = 0;
    gctx.beginUpgradeLock(0);
    while (gt < 2) {
      const dt = pat.dts[gf % pat.dts.length];
      gf++;
      gt += dt;
      assert.equal(gctx.noteLongFrameStall(dt, gt * 1000), false, pat.label + ' guest frame is active time');
      if (gctx.tickUpgradeLock(gt * 1000) === false && !lockEndedAt) lockEndedAt = gt;
    }
    assert.equal(guestNet.lastHostSeenAt, 0, pat.label + ' does not shift the guest host-silence clock');
    assert.equal(guestNet.inputUnackedSince, 0);
    assert.equal(guestNet.pickerBeatAt, 0);
    assert.ok(lockEndedAt >= 1 && lockEndedAt <= 1 + maxDt + 1e-9,
      pat.label + ' guest picker lock ends in real time at ' + lockEndedAt + ' s');
    assert.equal(upgradeLock.active, false);
    guestEnv.game.state = 'playing';
    assert.equal(gctx.isCoopHostSilent(6500), false, pat.label + ' guest holds at 6.5 s');
    assert.equal(gctx.isCoopHostSilent(7500), true, pat.label + ' guest silence expires after 7 s real time');
  }
});

test('audit round 16: isolated gaps over 1 s keep 1 s active time and skip only the excess', () => {
  let autoPicks = 0;
  const { env, entry, holds } = hostEnv({ get count() { return autoPicks; }, set count(v) { autoPicks = v; } });
  env.net.conns.get('a').lastSeen = 5000;
  env.game.upgradeAt = 1000;
  env.performance.now = () => 40000;
  const ctx = loadFns([
    'refreshHostPeerSeen', 'shiftHostPeerSeen', 'coopGuestClockIdle',
    'hostUpgradeAutoPick', 'hostNetTick', 'noteLongFrameStall'
  ], env);
  assert.equal(ctx.noteLongFrameStall(35, 40000), true);
  assert.equal(env.game.upgradeAt, 35000, '35 s gap adds the 34 s excess to the deadline');
  assert.deepEqual(holds, [39000], 'picker lock keeps 1 s of active time');
  assert.equal(entry.lastSeen, 39000, 'host peer clock keeps the active second');
  ctx.hostNetTick(40000);
  assert.equal(autoPicks, 0, 'no auto-pick right after the stall');
  ctx.hostNetTick(66001);
  assert.equal(autoPicks, 1, 'auto-pick fires after 30 s of visible time');
  assert.equal(ctx.noteLongFrameStall(1.25, 70000), true);
  assert.equal(env.game.upgradeAt, 35250, '1.25 s gap shifts only the 0.25 s excess');
  assert.deepEqual(holds, [39000, 69000]);

  const guestNet = {
    mode: 'guest', pvp: false, welcome: true, lastHostSeenAt: 5000,
    inputUnackedSince: 5000, pickerBeatAt: 1000, conns: new Map()
  };
  const guestEnv = {
    STALL_FRAME_S: 1,
    performance: { now: () => 40000 },
    net: guestNet,
    game: { state: 'playing', upgradeAt: 0 },
    holdUpgradeLock() {}
  };
  const gctx = loadFns(['noteLongFrameStall', 'shiftGuestStallClock', 'isCoopHostSilent'], guestEnv);
  assert.equal(gctx.noteLongFrameStall(35, 40000), true);
  assert.equal(guestNet.lastHostSeenAt, 39000, 'guest keeps the 1 s active part of the gap');
  assert.equal(guestNet.inputUnackedSince, 39000, 'guest ack timeout keeps the active second');
  assert.equal(guestNet.pickerBeatAt, 40000);
  assert.equal(gctx.isCoopHostSilent(40000), false, 'guest stays connected after waking');
  assert.equal(gctx.isCoopHostSilent(46001), true, 'remaining 7 s silence still ends the raid');
});

test('audit round 16: HUD score scale keeps 7+ digit totals inside the fixed plate', () => {
  const ctx = loadFns(['scoreFitScale'], {});
  assert.equal(ctx.scoreFitScale('0'), 1);
  assert.equal(ctx.scoreFitScale('9,999'), 1);
  assert.equal(ctx.scoreFitScale('123,456'), 1);
  for (let len = 5; len <= 24; len++) {
    const txt = '9'.repeat(len);
    const scale = ctx.scoreFitScale(txt);
    assert.ok(scale > 0 && scale <= 1, 'scale in range for ' + len + ' chars');
    // Measured VT323 tabular width is about 16 px/char at the 40 px desktop size.
    const width = len * 16 * scale;
    assert.ok(width <= 138, len + ' chars fit the 138 px plate, got ' + width);
    if (len >= 9) assert.ok(width >= 100, len + ' chars stay readable, got ' + width);
  }
  assert.ok(ctx.scoreFitScale('1,234,567') < 1, 'a 7-digit score scales down');
  assert.ok(ctx.scoreFitScale('1,234,567') > 0.8, 'a 7-digit score only shrinks as needed');
  assert.match(game, /scoreNumEl\.style\.setProperty\('--score-scale', String\(scoreFitScale\(txt\)\)\)/);
  const baseRule = /\.hud-score-plate \.score-num \{([^}]*)\}/.exec(css);
  assert.ok(baseRule, 'HUD score rule found');
  assert.match(baseRule[1], /calc\(var\(--u\) \* 40 \* var\(--score-scale, 1\)\)/);
  const phoneRule = /\.hud-score-plate \.score-num \{\s*font-size: 31px;\s*font-size: calc\(31px \* var\(--score-scale, 1\)\)/.exec(css);
  assert.ok(phoneRule, 'phone HUD score rule scales by the same factor');
});

test('audit round 16: long boon names and plate details wrap instead of overlapping or clipping', () => {
  const nameRule = /#upgrade \.upgrade-name \{([^}]*)\}/.exec(css);
  assert.ok(nameRule, 'upgrade name rule found');
  assert.match(nameRule[1], /white-space:\s*normal/);
  assert.match(nameRule[1], /overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(nameRule[1], /white-space:\s*nowrap/);
  assert.doesNotMatch(nameRule[1], /overflow:\s*hidden/);
  const detailRule = /#upgrade \.upgrade-plate-detail \{([^}]*)\}/.exec(css);
  assert.ok(detailRule, 'upgrade plate detail rule found');
  assert.match(detailRule[1], /white-space:\s*normal/);
  assert.match(detailRule[1], /overflow-wrap:\s*anywhere/);
  assert.match(detailRule[1], /text-overflow:\s*clip/);
  assert.doesNotMatch(detailRule[1], /text-overflow:\s*ellipsis/);
  assert.doesNotMatch(detailRule[1], /overflow:\s*hidden/);
});
