'use strict';

// Behaviour and complexity checks for the round-2 js/game.js split helpers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');

function functionSource(name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(source);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = source.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < source.length; i++) {
    const c = source[i], n = source[i + 1];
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
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function complexity(fnSource) {
  let text = fnSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  text = text.replace(/'(?:\\.|[^'\\])*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/`(?:\\.|[^`\\])*`/g, '``');
  return 1 + (text.match(/\b(?:if|for|while|case|catch)\b/g) || []).length + (text.match(/&&|\|\||\?/g) || []).length;
}

function load(names, extra) {
  const ctx = Object.assign({ console, Math }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  return ctx;
}

test('round-2 split targets stay under 10 decisions and keep their observable helpers', () => {
  const targets = [
    'guestLocalUpdate', 'applySnapshotPlayers', 'startGame', 'applyGuestFx',
    'syncHud', 'syncHudCentre', 'hurtPlayer', 'hitBossWithMelee',
    'hitEnemyWithMelee', 'updateArena', 'netTick', 'handleGuestData',
    'updateGame', 'snapPlayer', 'startAttackFor', 'render', 'buildSnapshot',
    'pvpMeleeHit', 'joinRoom', 'connectAsHost', 'showDuelEnd', 'showEndScreen',
    'sanitizeEndInfo', 'onHostPeerError', 'goToMenu', 'connectGuestToHost',
    'applySnapshotEnemies', 'togglePause', 'frame', 'startPvpMatch',
    'spawnChargeParticlesFor', 'openJoinPick', 'applySnapshotEnded',
    'openLeaderboard', 'copyInvite', 'applySnapshotBoss', 'sanitizeRoster',
    'renderLobby', 'onPvpGuestLeft', 'onHostData', 'onGuestJoined',
    'hostHandleJoin', 'handleHostConnection', 'duelRematch', 'destroyPeer',
    'applySnapshotPlaying'
  ];
  for (const name of targets) {
    const dec = complexity(functionSource(name));
    assert.ok(dec < 10, name + ' stays under 10 decisions (got ' + dec + ')');
  }
  // Spot-check the new helpers used by the split functions.
  for (const name of ['syncHudBoons', 'syncHudHealth', 'syncHudCentreForBoss', 'snapEaseFactor', 'easeLocalSnapPlayer', 'updateCombatPlayers', 'meleeChainFor', 'bossStrikeFx', 'groundHitFx', 'telegraphPull']) {
    assert.ok(complexity(functionSource(name)) < 10, name + ' stays under 10 decisions');
  }
});

test('run start helpers keep practice, cycle and solo lock rules unchanged', () => {
  const writes = [];
  const ctx = load(['resolvePracticeIndex', 'runStartIndex', 'sagaForRunStart'], {
    save: { cycle: 2, highestBoss: 10, runActive: false },
    net: { mode: 'solo' },
    BOSS_COUNT: 10,
    writeSave: () => writes.push('save')
  });
  assert.equal(ctx.resolvePracticeIndex(false, 3, 5), 3);
  assert.equal(ctx.resolvePracticeIndex(false, 5, 5), null, 'practice must be a beaten boss');
  assert.equal(ctx.resolvePracticeIndex(true, 2, 0), null, 'co-op hosts have no practice');
  assert.equal(ctx.resolvePracticeIndex(false, '2', 5), null);
  assert.equal(ctx.runStartIndex(2, false), 2);
  assert.equal(ctx.runStartIndex(null, true), 0);
  assert.equal(ctx.runStartIndex(null, false), 9);
  ctx.sagaForRunStart(null);
  assert.equal(ctx.save.cycle, 3, 'finishing all bosses starts the next cycle');
  assert.equal(ctx.save.highestBoss, 0);
  assert.equal(ctx.save.runActive, true, 'solo run locks the class');
  assert.equal(writes.length, 2);
  ctx.save.cycle = 1; ctx.save.highestBoss = 10; ctx.save.runActive = false;
  ctx.sagaForRunStart(0);
  assert.equal(ctx.save.cycle, 1, 'practice never advances the cycle');
  assert.equal(ctx.save.highestBoss, 10);
  assert.equal(ctx.save.runActive, false, 'practice never starts a real run lock');
});

test('attack chain and swing helpers keep charge tiers, chain combos and weapon rates', () => {
  const ctx = load(['attackChargeTier', 'attackChargeK', 'meleeChainFor', 'swingRateFor'], {
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    game: { time: 10 }
  });
  assert.equal(ctx.attackChargeTier(null), 0);
  assert.equal(ctx.attackChargeTier({ tier: 2 }), 2);
  assert.equal(ctx.attackChargeK(null), 0);
  assert.equal(ctx.attackChargeK({ tier: 2, k: 0.2 }), 1);
  assert.equal(ctx.attackChargeK({ tier: 1, k: 0.5 }), 0.5);
  assert.equal(ctx.attackChargeK({ tier: 1, k: 5 }), 1);
  const p = { lastAttackEnd: 9.8, comboIndex: 0 };
  assert.equal(ctx.meleeChainFor(p, { tier: 1 }), 2);
  assert.equal(ctx.meleeChainFor(p, null), 1);
  p.lastAttackEnd = 8; p.comboIndex = 2;
  assert.equal(ctx.meleeChainFor(p, null), 0);
  assert.equal(ctx.swingRateFor({ weapon: { id: 'axe' } }, 0, 0), 0.72);
  assert.equal(ctx.swingRateFor({ weapon: { id: 'spear' } }, 0, 2), 1.28 * 0.84);
  assert.equal(ctx.swingRateFor({ weapon: { id: 'unarmed' } }, 0, 0), 1.12);
  assert.equal(ctx.swingRateFor({ weapon: { id: 'sword' } }, 2, 0), 0.7);
  assert.equal(ctx.swingRateFor({}, 0, 0), 1);
});

test('snapshot helpers keep local picks, swing carry, easing and full fields', () => {
  const ctx = load(['localSnapPickOverride', 'resolveSnapUpgradePick', 'resolveSnapUpgradeChoices', 'canEaseLocalSnap', 'shouldKeepLocalSwing', 'snapEaseFactor', 'snapFlag', 'snapR2', 'snapStam'], {
    r2: (v) => Math.round(v * 100) / 100,
    r1: (v) => Math.round(v * 10) / 10,
    STAM_MAX: 100,
    Core: { cleanBoonList: (list, valid, cap) => (Array.isArray(list) ? list.filter((x) => valid.indexOf(x) !== -1).slice(0, cap || list.length) : []) },
    UPGRADE_IDS: ['a', 'b', 'sweep', 'vigor', 'x']
  });
  const p = { isLocal: true };
  const old = { upgradePick: 'vigor', attack: { t: .1, dur: .34 } };
  assert.equal(ctx.localSnapPickOverride(p, old, { pk: null }, { st: 'upgrade' }), true);
  assert.equal(ctx.localSnapPickOverride(p, old, { pk: null }, { st: 'playing' }), false);
  assert.equal(ctx.resolveSnapUpgradePick(p, old, { pk: null }, { st: 'upgrade' }), 'vigor');
  assert.equal(ctx.resolveSnapUpgradePick(p, old, { pk: 'sweep' }, { st: 'upgrade' }), 'sweep');
  assert.deepEqual(ctx.resolveSnapUpgradeChoices(old, { uc: ['a', 'b'] }), ['a', 'b']);
  assert.equal(ctx.resolveSnapUpgradeChoices(old, { uc: null }), null);
  assert.deepEqual(ctx.resolveSnapUpgradeChoices({ upgradeChoices: ['x'] }, {}), ['x']);
  assert.equal(ctx.shouldKeepLocalSwing({ dead: false }, {}, old), true);
  assert.equal(ctx.shouldKeepLocalSwing({ dead: false }, { atk: {} }, old), false);
  assert.equal(ctx.shouldKeepLocalSwing({ dead: true }, {}, old), false);
  assert.equal(ctx.canEaseLocalSnap({ dead: false, dashT: 0 }, { dead: false, dashT: 0 }), true);
  assert.equal(ctx.canEaseLocalSnap({ dead: false, dashT: 1 }, { dead: false, dashT: 0 }), false);
  assert.deepEqual([ctx.snapEaseFactor(60), ctx.snapEaseFactor(180), ctx.snapEaseFactor(400)], [.78, .3, 0]);
  assert.equal(ctx.snapFlag(true), 1);
  assert.equal(ctx.snapFlag(0), 0);
  assert.equal(ctx.snapR2(0.126), 0.13);
  assert.equal(ctx.snapR2(null), 0);
  assert.equal(ctx.snapStam({}), 100);
  assert.equal(ctx.snapStam({ stam: 41.26 }), 41.3);
});

test('combat, blood and arena helpers keep their numeric rules', () => {
  let randomValue = 0;
  const mathStub = Object.create(Math);
  mathStub.random = () => randomValue;
  const ctx = load(['rollMeleeCrit', 'bossBaneDamage', 'bloodKind', 'bloodDropCount', 'bossHitTag', 'pvpFoePercent', 'pvpFoeKey', 'arenaWaveCount', 'applyClassSwapHealth', 'shouldRenameForClass'], {
    Math: mathStub,
    players: [{}, {}, {}],
    save: { name: 'RUNE' }
  });
  assert.deepEqual(Object.assign({}, ctx.rollMeleeCrit(10, { crit: 0 })), { dmg: 10, crit: false });
  randomValue = 0.05;
  assert.deepEqual(Object.assign({}, ctx.rollMeleeCrit(10, { crit: 0.1, critMult: 2 })), { dmg: 20, crit: true });
  assert.deepEqual(Object.assign({}, ctx.rollMeleeCrit(10, { crit: 0.1, critMult: 2 }, true)), { dmg: 20, crit: true });
  randomValue = 0.5;
  assert.equal(ctx.rollMeleeCrit(10, { crit: 0.1 }).crit, false);
  assert.equal(ctx.bossBaneDamage(100, { hp: 40, maxHp: 100 }, { bane: 0.2, staggerBoss: 0.1 }), 132);
  assert.equal(ctx.bossBaneDamage(100, { hp: 60, maxHp: 100 }, { bane: 0.2, staggerBoss: 0 }), 100);
  assert.equal(ctx.bloodKind('player'), 'player');
  assert.equal(ctx.bloodKind('boss'), 'boss');
  assert.equal(ctx.bloodKind('other'), 'foe');
  assert.equal(ctx.bloodDropCount('foe', 10, false, false), 3);
  assert.equal(ctx.bloodDropCount('foe', 30, false, false), 4);
  assert.equal(ctx.bloodDropCount('foe', 30, true, false), 6);
  assert.equal(ctx.bloodDropCount('player', 100, true, true), 8);
  assert.equal(ctx.bloodDropCount('foe', 200, true, true), 9);
  assert.equal(ctx.bossHitTag(true, true, 2), 'CRITICAL CLEAVE!');
  assert.equal(ctx.bossHitTag(false, false, 2), 'MIGHTY BLOW!');
  assert.equal(ctx.bossHitTag(false, true, 0), 'CLEAVE!');
  assert.equal(ctx.bossHitTag(false, false, 0), '');
  assert.equal(ctx.pvpFoePercent(null), 0);
  assert.equal(ctx.pvpFoePercent({ hp: 50, maxHp: 100 }), 50);
  assert.equal(ctx.pvpFoeKey(null), 'pvp:none');
  assert.equal(ctx.pvpFoeKey({ netId: 2, name: 'RIVAL', hp: 50, maxHp: 100, dead: false }), 'pvp:2:RIVAL:50:100:0');
  assert.equal(ctx.arenaWaveCount(1), 3, '3 players add a spot');
  ctx.players.length = 2;
  assert.equal(ctx.arenaWaveCount(1), 2);
  ctx.players.push({});
  assert.equal(ctx.arenaWaveCount(3), 4, 'cycle 3 and 3 players each add a spot');
  const p = { dead: false, hp: 80, maxHp: 100 };
  ctx.applyClassSwapHealth(p, 120, 100);
  assert.equal(p.hp, 100);
  assert.equal(p.maxHp, 120);
  p.hp = 80;
  ctx.applyClassSwapHealth(p, 90, 100);
  assert.equal(p.hp, 80);
  assert.equal(ctx.shouldRenameForClass({ name: 'HALVAR', isLocal: true }, true, 'HALVAR'), false, 'a saved local name is kept');
  assert.equal(ctx.shouldRenameForClass({ name: 'HALVAR', isLocal: false }, true, 'HALVAR'), true);
});

test('every top-level function in js/game.js stays under 10 decisions', () => {
  const re = /^[ \t]*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm;
  const names = [];
  let m;
  while ((m = re.exec(source))) names.push(m[1]);
  assert.ok(names.length > 200, 'scanned all top-level functions');
  const over = [];
  for (const name of new Set(names)) {
    const dec = complexity(functionSource(name));
    if (dec >= 10) over.push(name + '=' + dec);
  }
  assert.deepEqual(over, [], 'functions at 10+ decisions remain');
});

test('round-2 network, end-screen and snapshot helpers keep their rules', () => {
  const ctx = load([
    'shouldResetSagaOnLeave', 'duelEndTitleText', 'duelEndBodyText', 'duelEndNamesText',
    'endActionText', 'endHintText', 'endCopyText', 'endRunId', 'chargeParticleColor',
    'canEmitChargeParticles', 'guestArrivedFromLobby', 'guestRaidClass',
    'sanitizeRosterRow', 'reusableSnapBoss', 'applySnapEnemyFields'
  ], {
    net: { pvp: false, mode: 'solo' },
    BOSSES: Array.from({ length: 10 }, (_, i) => ({ key: 'b' + i })),
    Core: { coopVictoryCopy: () => ({ again: 'NEXT RAID' }), safeColor: (v, fb) => v || fb },
    CLASS_BY_ID: { bjorn: { id: 'bjorn' }, halvar: { id: 'halvar' } },
    cleanPlayerName: (s) => String(s || '').trim(),
    finiteOr: (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb),
    IB: { Draw: { chargeStateFor: () => ({}) } },
    mixHexColor: (a) => a,
    players: [{}, {}],
    game: { cycle: 1, difficulty: 'normal' },
    save: { class: 'bjorn' },
    getLocalPlayer: () => ({ classId: 'halvar' }),
    resetSagaProgress: () => { ctx.sagaReset = true; },
    writeSave: () => { ctx.saved = true; },
    BOSS_PAL: {},
    makeBoss: (idx) => ({ key: 'b' + idx, fresh: true }),
    boss: null
  });
  assert.equal(ctx.shouldResetSagaOnLeave(true, false, false, false), true);
  assert.equal(ctx.shouldResetSagaOnLeave(false, true, true, false), false, 'PvP leave keeps saga');
  assert.equal(ctx.shouldResetSagaOnLeave(true, false, false, true), false, 'unstarted lobby keeps saga');
  assert.equal(ctx.duelEndTitleText({ title: 'GONE' }, true, false), 'GONE');
  assert.equal(ctx.duelEndTitleText({}, true, false), 'DUEL ENDED');
  assert.equal(ctx.duelEndTitleText({}, false, true), 'VICTORY');
  assert.equal(ctx.duelEndBodyText({ text: 'bye' }, true, false), 'bye');
  assert.equal(ctx.duelEndBodyText({ loserName: 'RIVAL' }, false, true), 'RIVAL falls. The pit is yours.');
  assert.equal(ctx.duelEndBodyText({ winnerName: 'RIVAL' }, false, false), 'RIVAL stands alone. Take the next round.');
  assert.equal(ctx.duelEndNamesText({ winnerName: 'A', loserName: 'B' }, false), 'A  vs  B');
  assert.equal(ctx.duelEndNamesText({ winnerName: 'A', loserName: 'B' }, true), '');
  const info = { practice: false, victory: false };
  assert.equal(ctx.endActionText(info, true), 'WAITING FOR HOST');
  assert.equal(ctx.endActionText({ practice: true }, false), 'RETURN TO TITLE');
  assert.equal(ctx.endActionText(info, false), 'TRY AGAIN');
  assert.equal(ctx.endActionText({ victory: true }, false), 'NEW CYCLE');
  ctx.net.mode = 'host';
  assert.equal(ctx.endActionText({ victory: true }, false), 'NEXT RAID');
  assert.equal(ctx.endHintText({ victory: true }, false), 'PRESS ENTER TO BEGIN THE NEXT RAID');
  ctx.net.mode = 'solo';
  assert.equal(ctx.endHintText({ victory: true }, true), 'THE HOST STARTS THE NEXT RAID');
  assert.equal(ctx.endCopyText('abcdef', 3, 'x'), 'abc');
  assert.equal(ctx.endCopyText(7, 3, 'x'), 'x');
  assert.equal(ctx.endRunId('AB-12_bad!'), 'AB-12bad');
  assert.equal(ctx.endRunId(null), null);
  assert.equal(ctx.chargeParticleColor({ color: '#fff' }, false), '#fff');
  assert.equal(ctx.chargeParticleColor({ color: '#fff' }, true), '#fff');
  assert.equal(ctx.canEmitChargeParticles({ dead: false, charging: true }), true);
  assert.equal(ctx.canEmitChargeParticles({ dead: true, charging: true }), false);
  assert.equal(ctx.canEmitChargeParticles(null), false);
  assert.equal(ctx.guestArrivedFromLobby('lobby'), true);
  assert.equal(ctx.guestArrivedFromLobby('playing'), false);
  assert.equal(ctx.guestRaidClass(), 'halvar');
  assert.equal(ctx.sanitizeRosterRow({ slot: '1', id: 2, name: 'RUNE', color: '#abc', cl: 'bjorn' }, 4).slot, 1);
  assert.equal(ctx.sanitizeRosterRow({ slot: 9 }, 4), null);
  ctx.boss = null;
  assert.equal(ctx.reusableSnapBoss({ k: 'b2' }).key, 'b2');
  const existing = { key: 'b1', cycle: 1, partySize: 2, difficulty: 'normal' };
  ctx.boss = existing;
  assert.equal(ctx.reusableSnapBoss({ k: 'b1' }), existing);
  const e = {};
  ctx.applySnapEnemyFields(e, { i: 3, sd: 0.4, x: 10, y: 20, hp: 5, mhp: 9, fx: -1, st: 'move', stt: 0.2, mv: true, wt: 0.3, fl: 0.4, sp: 2 });
  assert.equal(e.id, 3);
  assert.equal(e.kind, undefined, 'kind is set by buildSnapEnemy before fields');
  assert.equal(e.spawnT, 2);
});
