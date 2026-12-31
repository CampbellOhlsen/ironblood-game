'use strict';

// Round-10 regression tests: hidden guest neutral input and host-silence grace,
// host pause clearing remote charges, hidden upgrade auto-pick grace, tab-close
// name flush and bfcache pageshow cleanup, boss-death double-hit/all-down races,
// and game-over rematch/menu handlers.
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
  const ctx = Object.assign({ console, __code: [] }, extra || {});
  for (const name of names) ctx.__code.push(functionSource(name));
  vm.createContext(ctx);
  vm.runInContext(ctx.__code.join('\n'), ctx);
  return ctx;
}

test('round 10: hiding or blurring a guest sends neutral input and waking resets the host-silence clock', () => {
  const calls = [];
  let now = 1000;
  const doc = { visibilityState: 'visible' };
  const env = {
    document: doc,
    performance: { now: () => now },
    net: { mode: 'guest', welcome: true, lastHostSeenAt: 0, hiddenAt: 0 },
    game: { state: 'playing', upgradeAt: 0 },
    resetInput() { calls.push('reset'); },
    pauseOnFocusLoss() { calls.push('pause'); },
    guestSendInput(force, cancel) { calls.push('input:' + force + (cancel ? ':cancel' : '')); }
  };
  const s = loadFns(['flushGuestNeutralInput', 'onWindowBlur', 'noteVisibleWake', 'onVisibilityChange', 'detailDocHidden', 'onWindowFocus'], env);

  doc.visibilityState = 'hidden';
  s.onVisibilityChange();
  assert.deepEqual(calls, ['reset', 'input:true:cancel', 'pause'], 'hidden guest sends neutral cancel input after reset');
  assert.equal(s.net.hiddenAt, 1000);
  now = 4000;
  s.onVisibilityChange();
  assert.equal(s.net.hiddenAt, 1000, 'repeated hidden events keep the first hidden time');

  calls.length = 0;
  s.onWindowBlur();
  assert.deepEqual(calls, ['reset', 'input:true:cancel', 'pause'], 'window blur also clears held guest input on the host');

  doc.visibilityState = 'visible';
  now = 20000;
  s.onVisibilityChange();
  assert.equal(s.net.hiddenAt, 0, 'wake clears the hidden marker');
  assert.equal(s.net.lastHostSeenAt, 20000, 'wake gives the guest a fresh host-silence window');
  now = 26000;
  s.onWindowFocus();
  assert.equal(s.net.lastHostSeenAt, 26000, 'focus refresh also resets the clock');
  assert.equal(s.game.upgradeAt, 0, 'guest never shifts a host upgrade clock');

  calls.length = 0;
  s.net.mode = 'solo';
  s.onWindowBlur();
  assert.deepEqual(calls, ['reset', 'pause'], 'solo blur sends no guest packet');
  assert.doesNotMatch(functionSource('flushGuestNeutralInput'), /net\.pvp/, 'neutral flush is mode-based');
});

test('round 10: host pause clears every held charge, block and remote input flag', () => {
  const local = {
    netIsRemote: false, tapQueued: 2, charging: true, chargeT: 0.4, chargeHoldT: 0.4,
    chargeReadyT: 0.1, chargeExpiredHold: true, blocking: true, blockT: 0.2
  };
  const remote = {
    netIsRemote: true, tapQueued: 1, charging: true, chargeT: 0.3, chargeHoldT: 0.3,
    chargeReadyT: 0, chargeExpiredHold: false, blocking: true, blockT: 0.1,
    netAtk: true, netPrevAtk: true, netBlk: true, netDash: true, netMove: { x: 5, y: -3 }
  };
  const s = loadFns(['clearPlayerHeldInput', 'clearPartyHeldInput'], { players: [local, null, remote] });
  s.clearPartyHeldInput();

  for (const p of [local, remote]) {
    assert.equal(p.tapQueued, 0);
    assert.equal(p.charging, false);
    assert.equal(p.chargeT, 0);
    assert.equal(p.chargeHoldT, 0);
    assert.equal(p.chargeReadyT, 0);
    assert.equal(p.chargeExpiredHold, false);
    assert.equal(p.blocking, false);
    assert.equal(p.blockT, 0);
  }
  assert.equal(remote.netAtk, false);
  assert.equal(remote.netPrevAtk, false);
  assert.equal(remote.netBlk, false);
  assert.equal(remote.netDash, false);
  assert.deepEqual(remote.netMove, { x: 0, y: 0 });
  assert.match(functionSource('pauseHostGame'), /resetInput\(\)/, 'host pause resets local input');
  assert.match(functionSource('pauseHostGame'), /clearPartyHeldInput\(\)/, 'host pause invokes the party input clear');
  assert.match(game, /window\.addEventListener\('focus', onWindowFocus\)/);

  const guestP = {
    netIsRemote: true, netInputSeq: 0, netMove: { x: 1, y: 0 }, netAtk: true, netPrevAtk: true,
    netBlk: true, netDash: true, charging: true, chargeT: 0.5, chargeHoldT: 0.5, chargeReadyT: 0.2,
    chargeExpiredHold: false, blocking: true, blockT: 0.3, tapQueued: 2
  };
  const host = loadFns(['inputSeqStale', 'hostHandleInput', 'clearPlayerHeldInput']);
  host.hostHandleInput(null, guestP, { sq: 7, x: 1, y: 0, a: 1, atk: true, blk: true, tap: 2, d: true, c: 1 });
  assert.equal(guestP.netInputSeq, 7);
  assert.deepEqual(guestP.netMove, { x: 0, y: 0 });
  assert.equal(guestP.netAtk, false);
  assert.equal(guestP.netBlk, false);
  assert.equal(guestP.netDash, false);
  assert.equal(guestP.charging, false);
  assert.equal(guestP.chargeT, 0);
  assert.equal(guestP.blocking, false);
  assert.equal(guestP.tapQueued, 0, 'cancel packet drops held taps and charges without starting an attack');
  guestP.charging = true;
  host.hostHandleInput(null, guestP, { sq: 7, c: 1 });
  assert.equal(guestP.charging, true, 'duplicate or older cancel packets are dropped');

  const buildEnv = {
    game: { state: 'playing' },
    attackHeldLocal: () => true,
    blockHeldLocal: () => false
  };
  const build = loadFns(['buildGuestInput'], buildEnv);
  const normal = build.buildGuestInput({ aimAngle: 0 }, { x: 0, y: 0 }, 0, false);
  assert.equal('c' in normal, false, 'normal packets stay unchanged');
  const cancel = build.buildGuestInput({ aimAngle: 0 }, { x: 0, y: 0 }, 0, false, true);
  assert.equal(cancel.c, 1, 'cancel packets carry the c flag');
  assert.equal(cancel.atk, true, 'cancel flag is separate from the held fields');
});

test('round 10: hidden host skips upgrade auto-pick and shifts the deadline after waking', () => {
  let now = 50000;
  let picks = 0;
  const doc = { visibilityState: 'hidden' };
  const env = {
    document: doc,
    performance: { now: () => now },
    SNAP_MS: 50,
    net: { mode: 'host', pvp: false, conns: new Map(), lastSnapAt: 0, hiddenAt: 20000 },
    game: { state: 'upgrade', upgradeAt: 1000 },
    hostAutoPick() { picks++; },
    holdUpgradeLock() {},
    resetInput() {},
    pauseOnFocusLoss() {},
    flushGuestNeutralInput() {}
  };
  const s = loadFns(['hostUpgradeAutoPick', 'hostNetTick', 'noteVisibleWake', 'onVisibilityChange', 'detailDocHidden'], env);

  s.hostNetTick(100000);
  assert.equal(picks, 0, 'no auto-pick while the host document is hidden');
  s.noteVisibleWake();
  assert.equal(s.game.upgradeAt, 31000, 'hidden time is added to the upgrade deadline');
  assert.equal(s.net.hiddenAt, 0);
  s.hostNetTick(31001);
  assert.equal(picks, 0, 'deadline is not expired right after waking');
  doc.visibilityState = 'visible';
  s.hostNetTick(62002);
  assert.equal(picks, 1, 'auto-pick still fires after the full grace window');
});

test('round 10: tab close saves a focused valid name and pageshow restores a clean online menu', () => {
  const field = { value: '  Ragnar  ' };
  const other = { value: 'Other' };
  const calls = [];
  const doc = { activeElement: field };
  const env = {
    document: doc,
    menuNameEl: field,
    lobbyNameEl: other,
    save: { name: 'OldName' },
    nameMustPick: true,
    cleanPlayerName(v) { return v.trim(); },
    nameDraftAllowed(v) { return v.trim().length >= 2; },
    syncNameFields(nm, active) { calls.push('sync:' + nm + ':' + (active === field)); },
    writeSave() { calls.push('write'); },
    destroyPeer() { calls.push('destroy'); },
    net: { mode: 'host', conn: null },
    copyLinkTimer: 0
  };
  const s = loadFns(['flushPendingNameSave', 'onPageHide'], env);

  s.onPageHide();
  assert.equal(s.save.name, 'Ragnar');
  assert.equal(s.nameMustPick, false);
  assert.deepEqual(calls, ['sync:Ragnar:true', 'write', 'destroy']);

  calls.length = 0;
  field.value = 'x';
  s.onPageHide();
  assert.equal(s.save.name, 'Ragnar', 'invalid draft is not saved');
  assert.deepEqual(calls, ['destroy'], 'invalid name does not write or disturb the field sync');

  calls.length = 0;
  field.value = '  Ragnar ';
  s.onPageHide();
  assert.deepEqual(calls, ['destroy'], 'unchanged name does not rewrite the save');

  calls.length = 0;
  doc.activeElement = other;
  other.value = 'LobbyName';
  s.onPageHide();
  assert.equal(s.save.name, 'LobbyName', 'lobby name field also flushes');
  assert.deepEqual(calls, ['sync:LobbyName:false', 'write', 'destroy']);

  calls.length = 0;
  doc.activeElement = { value: 'ignored' };
  s.onPageHide();
  assert.deepEqual(calls, ['destroy'], 'non-name focus skips the flush');

  const showCalls = [];
  const showEnv = {
    net: { mode: 'guest' },
    resetInput() { showCalls.push('reset'); },
    goToMenu(msg, kind) { showCalls.push('menu:' + msg + ':' + kind); }
  };
  const show = loadFns(['onPageShow'], showEnv);
  show.onPageShow({ persisted: false });
  assert.deepEqual(showCalls, [], 'normal pageshow does nothing');
  show.onPageShow({ persisted: true });
  assert.equal(showCalls[0], 'reset');
  assert.match(showCalls[1], /^menu:The online session ended while the page was away\.:$/);
  showCalls.length = 0;
  show.net.mode = 'solo';
  show.onPageShow({ persisted: true });
  assert.deepEqual(showCalls, ['reset'], 'solo bfcache restore only resets input');
  assert.match(functionSource('bindPageHide'), /addEventListener\('pageshow', onPageShow\)/);
});

test('round 10: two lethal boss hits in the same frame kill and finish once', () => {
  const floats = [];
  const sfx = [];
  const env = {
    boss: { state: 'idle', hp: 100, x: 400, y: 300, key: 'thane' },
    game: { roundIndex: 0, score: 0, kills: 0, shake: 0, state: 'playing', practice: null },
    KILL_BONUS: [1500],
    BOSSES: [{}, {}, {}],
    Core: { projectileFlight() { return { lift: 1 }; } },
    Sound: { sfx(n) { sfx.push(n); } },
    comboMult: () => 2,
    formatScore: (n) => String(n),
    addFloating(x, y, text) { floats.push(text); },
    fx() {},
    projectiles: [{ x: 1, y: 2, age: 0, seed: 0, color: '#f00' }],
    telegraphs: [{}],
    rings: [{}],
    emberBurst() {}, smokePuff() {}, shardBurst() {}, spawnDust() {},
    clearPassivesOnBossDeath() {},
    endGame(v) { env.__end = v; env.game.state = 'ended'; },
    beginUpgradePhase() { env.__upg = (env.__upg || 0) + 1; env.game.state = 'upgrade'; }
  };
  const s = loadFns(['killBoss', 'finishBossDeath'], env);
  s.killBoss();
  s.killBoss();
  assert.equal(s.boss.state, 'dying');
  assert.equal(s.game.score, 3000, 'kill bonus applied once');
  assert.equal(s.game.kills, 1);
  assert.equal(sfxc(sfx), 1);
  assert.deepEqual(floats, ['+3000', 'SLAIN']);
  assert.equal(s.projectiles.length, 0);
  assert.equal(s.telegraphs.length, 0);
  assert.equal(s.rings.length, 0);

  s.boss.state = 'dying';
  s.finishBossDeath(s.boss);
  s.finishBossDeath(s.boss);
  assert.equal(env.__upg, 1, 'boss death resolves the upgrade once');
  assert.equal(env.__end, undefined);
  s.finishBossDeath({ state: 'dying' });
  assert.equal(env.__upg, 1, 'a stale boss object is ignored');

  function sfxc(list) { return list.filter((n) => n === 'bossDeath').length; }
});

test('round 10: all-down defeat waits for a dying boss to finish', () => {
  let ends = 0;
  const env = {
    game: { state: 'playing', allDownT: 0 },
    players: [{ dead: true }],
    boss: { state: 'dying' },
    anyAlive: () => false,
    endGame() { ends++; }
  };
  const s = loadFns(['updateAllDownState'], env);
  s.updateAllDownState(2);
  assert.equal(ends, 0, 'no defeat while the boss death animation runs');
  assert.equal(s.game.allDownT, 0);
  s.boss.state = 'idle';
  s.updateAllDownState(1.2);
  assert.equal(ends, 0);
  s.updateAllDownState(0.1);
  assert.equal(ends, 1, 'defeat still triggers without a dying boss');
  env.boss.state = 'dying';
  s.game.state = 'playing';
  s.game.allDownT = 1.15;
  s.updateAllDownState(0.2);
  assert.equal(ends, 1, 'a pending all-down timer is cleared when the boss is dying');
  assert.equal(s.game.allDownT, 0);
});

test('round 10: game-over summary and back-to-menu handlers cover victory and defeat', () => {
  const calls = [];
  const env = {
    game: { state: 'ended', boardOpen: { kind: 'solo' }, endInfo: { victory: true } },
    showEndScreen(info, guest) { calls.push('end:' + info.victory + ':' + guest); },
    closeLeaderboard() {},
    goToMenu(msg, kind) { calls.push('menu:' + msg + ':' + kind); }
  };
  const s = loadFns(['onLbSummaryClick', 'onEndMenuButtonClick'], env);
  s.onLbSummaryClick();
  assert.deepEqual(calls, ['end:true:false'], 'host victory summary opens the host end screen');
  calls.length = 0;
  env.game.endInfo = { victory: false };
  s.onLbSummaryClick();
  assert.deepEqual(calls, ['menu::'], 'non-victory summary returns to menu');
  calls.length = 0;
  env.game.state = 'playing';
  s.onEndMenuButtonClick();
  assert.deepEqual(calls, [], 'menu button does nothing outside ended state');
  env.game.state = 'ended';
  s.onEndMenuButtonClick();
  assert.deepEqual(calls, ['menu::']);
  assert.match(functionSource('bindPauseAndEndButtons'), /leaveEndBtn\.addEventListener\('click', \(\) => goToMenu\('', ''\)\)/);
});
