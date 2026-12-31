'use strict';

// Audit round 15: repeated slow frames must not hold the 30 s picker deadline,
// co-op silence clocks or the 1 s picker lock open forever, and closing the
// HOW TO FIGHT guide with Escape must return focus to its trigger.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');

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

test('audit round 15: repeated slow host frames cannot hold the picker deadline or guest clocks forever', () => {
  const entry = { conn: { peer: 'a' }, player: { name: 'AUDIE' }, lastSeen: 0 };
  const holds = [];
  let autoPicks = 0;
  const env = {
    STALL_FRAME_S: 1, SNAP_MS: 50,
    performance: { now: () => 0 },
    net: { mode: 'host', pvp: false, welcome: false, conns: new Map([['a', entry]]), lastSnapAt: 0 },
    game: { state: 'upgrade', upgradeAt: 0, arenaIntroActive: false },
    detailDocHidden() { return false; },
    hostAutoPick() { autoPicks++; },
    hostSendSnapshot() {},
    holdUpgradeLock(now) { holds.push(now); },
    arenaEntranceActive() { return false; },
    checkSilentCoopGuests() {},
    checkSilentPvpRivals() {},
    refreshHostPeerSeen() { throw new Error('stall must not reset peer clocks to now'); }
  };
  const ctx = loadFns([
    'shiftHostPeerSeen', 'coopGuestClockIdle', 'hostUpgradeAutoPick', 'hostNetTick', 'noteLongFrameStall'
  ], env);

  // A 1 s frame is slow but plausible play: it counts as active time, not a stall.
  assert.equal(ctx.noteLongFrameStall(1, 1000), false);
  assert.equal(ctx.noteLongFrameStall(1, 2000), false);
  assert.equal(env.game.upgradeAt, 0, '1 FPS frames do not push the deadline');
  assert.equal(env.game.upgradeAt < 2000, true, 'real time still moves toward the deadline');
  assert.deepEqual(holds, [], '1 FPS does not shift the lock clock');
  assert.equal(entry.lastSeen, 0, '1 FPS frames are not treated as stalled time');

  // Sustained 1 FPS play: the deadline is reached after 30 s of real time.
  env.net.conns = new Map();
  let firedAt = 0;
  for (let i = 3; i <= 200; i++) {
    ctx.noteLongFrameStall(1, i * 1000);
    ctx.hostNetTick(i * 1000);
    if (autoPicks > 0) { firedAt = i; break; }
  }
  assert.equal(autoPicks, 1, 'auto-pick still fires under sustained 1 FPS play');
  assert.equal(firedAt, 31, 'auto-pick fires on time after 30 s of real play at 1 FPS');

  // A guest who really goes silent can still time out on a 1 FPS host.
  const slowEntry = { lastSeen: 0 };
  env.net.conns = new Map([['slow', slowEntry]]);
  for (let i = 1; i <= 15; i++) ctx.noteLongFrameStall(1, i * 1000);
  assert.equal(15000 - slowEntry.lastSeen, 15000, '15 one-second frames count 15 s of guest silence');
  assert.ok(15000 - slowEntry.lastSeen > 7000, 'silent guest timeout still becomes possible');
});

test('audit round 15: repeated slow guest frames still expire silence and the picker lock', () => {
  const guestNet = {
    mode: 'guest', pvp: false, welcome: true, lastHostSeenAt: 0,
    inputUnackedSince: 0, pickerBeatAt: 0, conns: new Map()
  };
  const upgradeLock = { left: 0, last: 0, active: false };
  const env = {
    STALL_FRAME_S: 1, UPGRADE_LOCK_MS: 1000,
    performance: { now: () => 0 },
    net: guestNet,
    game: { state: 'playing', upgradeAt: 0 },
    upgradeLock,
    upgradeEl: null,
    detailDocHidden() { return false; },
    syncUpgradeLockUi() {}
  };
  const ctx = loadFns([
    'noteLongFrameStall', 'shiftGuestStallClock', 'isCoopHostSilent', 'beginUpgradeLock', 'endUpgradeLock',
    'holdUpgradeLock', 'tickUpgradeLock'
  ], env);

  for (let i = 1; i <= 15; i++) ctx.noteLongFrameStall(1, i * 1000);
  assert.equal(guestNet.lastHostSeenAt, 0, '1 FPS frames are not shifted out of the guest silence clock');
  assert.equal(guestNet.inputUnackedSince, 0, 'no false pending input appears when none was pending');
  assert.equal(ctx.isCoopHostSilent(15000), true, 'guest still declares a silent host after 7 s real time');

  // Guest picker lock: a 1 s frame consumes the whole 1 s lock in real time.
  env.game.state = 'upgrade';
  ctx.beginUpgradeLock(0);
  ctx.noteLongFrameStall(1, 1000);
  assert.equal(ctx.tickUpgradeLock(1000), false, 'the 1 s lock ends after one real second');
  assert.equal(upgradeLock.left, 0);
  assert.equal(upgradeLock.active, false);
});

test('audit round 15: arena entrance stalls keep the fixed-step cap and the deadline boundary holds', () => {
  const updates = [];
  let autoPicks = 0;
  const env = {
    STALL_FRAME_S: 1, STEP: 1 / 60, SNAP_MS: 50,
    performance: { now: () => 40000 },
    net: { mode: 'host', pvp: false, welcome: false, conns: new Map(), lastSnapAt: 0 },
    game: { state: 'playing', upgradeAt: 12345, arenaIntroActive: true },
    detailDocHidden() { return false; },
    hostAutoPick() { autoPicks++; },
    hostSendSnapshot() {},
    holdUpgradeLock() { throw new Error('playing stall must not touch the picker lock'); },
    arenaEntranceActive() { return true; },
    checkSilentCoopGuests() {},
    checkSilentPvpRivals() {},
    updateGame(dt) { updates.push(dt); },
    syncHud() {}
  };
  const ctx = loadFns([
    'shiftHostPeerSeen', 'coopGuestClockIdle', 'hostUpgradeAutoPick', 'hostNetTick', 'noteLongFrameStall', 'hostFrameSimulation'
  ], env);
  vm.runInContext('let acc = 0;', ctx);

  assert.equal(ctx.noteLongFrameStall(35, 40000), true);
  assert.equal(env.game.upgradeAt, 12345, 'a stall during the arena entrance does not move the picker deadline');
  ctx.hostFrameSimulation(35);
  assert.equal(updates.length, 5, 'arena entrance catch-up stays capped at five fixed steps');
  assert.ok(updates.every(dt => dt === 1 / 60), 'steps stay at 1/60 s');
  assert.equal(autoPicks, 0);

  // Picker deadline boundary: exactly 30 s does not auto-pick, 1 ms later does.
  env.game.state = 'upgrade';
  env.game.upgradeAt = 10000;
  ctx.hostNetTick(40000);
  assert.equal(autoPicks, 0, 'exactly 30 s is not past the deadline');
  ctx.hostNetTick(40001);
  assert.equal(autoPicks, 1, 'past 30 s auto-picks once');
});

test('audit round 15: closing HOW TO FIGHT restores focus after the browser focus fixup', () => {
  const timers = [];
  const body = { tag: 'BODY' };
  const doc = { activeElement: body, body };
  const trigger = { id: 'howToFightBtn', focus() { doc.activeElement = trigger; } };
  const dismiss = { id: 'controlsDismissBtn', focus() { doc.activeElement = dismiss; } };
  const other = { id: 'otherBtn' };
  const intro = {
    hidden: true,
    _ibReturnFocus: null,
    classList: {
      add(c) { if (c === 'hidden') intro.hidden = true; },
      remove(c) { if (c === 'hidden') intro.hidden = false; },
      contains(c) { return c === 'hidden' && intro.hidden; }
    },
    contains(el) { return el === dismiss; }
  };
  const ctx = loadFns([
    'controlsIntroOpen', 'markControlsSeen', 'restoreDialogFocusSoon', 'hideControlsIntro', 'openHowToFight'
  ], {
    controlsIntroEl: intro, controlsDismissBtn: dismiss, howToFightBtn: trigger,
    document: doc, save: { controlsShown: true }, writeSave() {},
    setTimeout(fn) { timers.push(fn); }
  });

  ctx.openHowToFight();
  assert.equal(doc.activeElement, dismiss, 'guide focuses its dismiss button');
  ctx.hideControlsIntro(true);
  assert.equal(doc.activeElement, trigger, 'close focuses the trigger at once');
  doc.activeElement = body; // the browser moves focus to BODY when the button hides
  assert.equal(timers.length, 1, 'one deferred restore is queued');
  timers.shift()();
  assert.equal(doc.activeElement, trigger, 'deferred restore puts focus back on HOW TO FIGHT');

  ctx.openHowToFight();
  ctx.hideControlsIntro(false);
  doc.activeElement = other;
  assert.equal(timers.length, 1);
  timers.shift()();
  assert.equal(doc.activeElement, other, 'deferred restore does not steal focus from another control');
});
