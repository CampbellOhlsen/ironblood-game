'use strict';

// Audit round 1 regressions: every boss damage path goes through the phase-2
// multiplier and phase-1 50% floor, burn holds during transformation immunity,
// and a same-peer reconnect cannot destroy a live PvP duel or evict a raid guest.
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

function load(names, extra) {
  const ctx = Object.assign({ console, __code: [] }, extra || {});
  for (const name of names) ctx.__code.push(functionSource(name));
  vm.createContext(ctx);
  vm.runInContext(ctx.__code.join('\n'), ctx);
  return ctx;
}

function bossDamageEnv(extra) {
  const calls = { record: [], element: [], phase: [], floats: [], kills: [] };
  const env = Object.assign({
    BOSS_TRANSFORM_TAKEN_MUL: 0.75,
    BURN_MAX: 6, BURN_DPS: 4, GYS: 0.7,
    game: { time: 0 },
    boss: null,
    targetIsBoss: (t) => !!(t && t.isBoss),
    quagmireDamageMul: () => 1,
    elementTargetHittable: (t) => !!(t && t.hp > 0 && !t.immune),
    bossTfActive: (b) => !!b && b.phase === 2,
    bossTfImmune: (b) => !!(b && b.immune),
    bossTfHpFloor: (b) => Math.max(1, Math.floor(b.maxHp * 0.5)),
    checkPhase: (b) => calls.phase.push(b),
    recordPlayerDamage: (p, n) => calls.record.push(n),
    recordElementHit: () => calls.element.push(1),
    burnTickFx: () => {},
    scaldingMistHeal: () => {},
    addFloating: (...a) => calls.floats.push(a),
    killBoss: () => calls.kills.push('boss'),
    killEnemy: () => calls.kills.push('enemy'),
    calls,
  }, extra || {});
  return env;
}

function makeBoss(over) {
  return Object.assign({ isBoss: true, hp: 1000, maxHp: 1000, phase: 1, state: 'idle', immune: false, x: 640, y: 420, radius: 50 }, over || {});
}

test('element damage obeys boss immunity, 0.75x phase-2 damage and the phase-1 50% floor', () => {
  const env = bossDamageEnv();
  env.Core = null;
  const ctx = load(['bossFractionalDamage', 'bossTransformDamage', 'dealElementDamage'], env);
  const p1 = makeBoss({ hp: 600 });
  assert.equal(ctx.dealElementDamage({ netId: 1 }, p1, true, 500), 100, 'phase-1 burst clamps to the 50% threshold');
  assert.equal(p1.hp, 500);
  assert.equal(env.calls.phase.length, 1, 'phase check runs when the boss survives at the threshold');
  const p2 = makeBoss({ phase: 2, immune: false });
  assert.equal(ctx.dealElementDamage({ netId: 1 }, p2, true, 100), 75, 'phase-2 takes 0.75x');
  assert.equal(p2.hp, 925);
  const immune = makeBoss({ hp: 505, immune: true });
  const before = immune.hp;
  assert.equal(ctx.dealElementDamage({ netId: 1 }, immune, true, 100), 0);
  assert.equal(immune.hp, before, 'immune boss takes no element damage');
});

test('boss burn holds its timer during immunity and uses phase rules', () => {
  const env = bossDamageEnv();
  const ctx = load(['bossFractionalDamage', 'bossTransformDamage', 'bossBurnTickRaw', 'tickBossBurn'], env);
  const b = makeBoss({ burnT: 5, burnStacks: 1, burnDps: 10 });
  assert.equal(ctx.tickBossBurn(b, 1), false);
  assert.equal(b.hp, 990);
  assert.equal(b.burnT, 4);
  const clamped = makeBoss({ hp: 505, burnT: 5, burnStacks: 1, burnDps: 20 });
  ctx.tickBossBurn(clamped, 1);
  assert.equal(clamped.hp, 500, 'burn cannot cross the 50% floor in phase 1');
  assert.equal(env.calls.phase.length >= 1, true, 'burn triggers the phase check');
  const p2 = makeBoss({ phase: 2, burnT: 5, burnStacks: 1, burnDps: 10 });
  ctx.tickBossBurn(p2, 1);
  assert.equal(p2.hp, 992.5, 'phase-2 burn takes 0.75x without per-tick rounding');
  const immune = makeBoss({ hp: 900, immune: true, burnT: 5, burnStacks: 2, burnDps: 10 });
  assert.equal(ctx.tickBossBurn(immune, 1), false);
  assert.equal(immune.hp, 900);
  assert.equal(immune.burnT, 5, 'burn timer does not decay during immunity');
});

test('molten patch damage uses boss phase rules and immunity', () => {
  const env = bossDamageEnv();
  const ctx = load(['bossFractionalDamage', 'bossTransformDamage', 'patchDamageAmount', 'patchDamageFx', 'finishPatchDamage', 'damagePatchTarget'], env);
  const owner = { netId: 1 };
  const patch = { owner };
  const p1 = makeBoss({ hp: 505 });
  ctx.damagePatchTarget(patch, { t: p1, boss: true }, 20);
  assert.equal(p1.hp, 500);
  assert.equal(env.calls.phase.length, 1);
  const p2 = makeBoss({ phase: 2 });
  ctx.damagePatchTarget(patch, { t: p2, boss: true }, 20);
  assert.equal(p2.hp, 985, 'phase-2 patch takes 0.75x');
  const immune = makeBoss({ hp: 900, immune: true });
  ctx.damagePatchTarget(patch, { t: immune, boss: true }, 20);
  assert.equal(immune.hp, 900);
  const foe = { hp: 100, dead: false };
  ctx.damagePatchTarget(patch, { t: foe, boss: false }, 12);
  assert.equal(foe.hp, 88, 'normal foes keep full patch damage');
});

test('Shield Wall and Windrider boss hits use phase rules and reject immunity', () => {
  const env = bossDamageEnv();
  env.elementHitMul = () => 1;
  const ctx = load(['bossFractionalDamage', 'bossTransformDamage', 'shieldWallCanHitBoss', 'reflectBossHit', 'dashPassBoss'], env);
  ctx.boss = makeBoss({ phase: 2 });
  assert.equal(ctx.shieldWallCanHitBoss(), true);
  ctx.reflectBossHit({ netId: 1 }, 100);
  assert.equal(ctx.boss.hp, 925, 'Shield Wall takes 0.75x in phase 2');
  ctx.boss = makeBoss({ hp: 505 });
  ctx.reflectBossHit({ netId: 1 }, 100);
  assert.equal(ctx.boss.hp, 500, 'Shield Wall clamps at the 50% floor');
  ctx.boss = makeBoss({ immune: true });
  assert.equal(ctx.shieldWallCanHitBoss(), false, 'immune boss cannot be reflected or dashed');
  const p = { netId: 1, x: ctx.boss.x, y: ctx.boss.y, dashHitIds: {} };
  ctx.dashPassBoss(p, 100);
  assert.equal(ctx.boss.hp, 1000);
  assert.equal(p.dashHitIds.boss, undefined);
  ctx.boss = makeBoss({ phase: 2 });
  const p2 = { netId: 1, x: ctx.boss.x, y: ctx.boss.y, dashHitIds: {} };
  ctx.dashPassBoss(p2, 100);
  assert.equal(ctx.boss.hp, 925, 'Windrider takes 0.75x in phase 2');
  ctx.boss = makeBoss({ hp: 505 });
  const p1 = { netId: 1, x: ctx.boss.x, y: ctx.boss.y, dashHitIds: {} };
  ctx.dashPassBoss(p1, 100);
  assert.equal(ctx.boss.hp, 500, 'Windrider clamps at the 50% floor');
});

test('same-peer replacement cannot destroy an active PvP duel before join validation', () => {
  const sent = [], closed = [], left = [], raidRemoved = [];
  const oldConn = { peer: 'peer1', close() { closed.push('old'); } };
  const newConn = { peer: 'peer1', close() { closed.push('new'); } };
  const oldPlayer = { netId: 5, slot: 0, name: 'RIVAL' };
  const net = { mode: 'host', pvp: true, conns: new Map([['peer1', { conn: oldConn, player: oldPlayer, lastSeen: 1 }]]) };
  const env = {
    net, game: { state: 'playing', endInfo: null },
    safeSend: (c, m) => sent.push([c, m]),
    closeConnSoon: (c) => closed.push('soon'),
    replaceStaleConn: () => { throw new Error('must not replace during active PvP'); },
    onPvpGuestLeft: (p) => left.push(p),
    removePlayerFromRaid: (p) => raidRemoved.push(p),
    resolveRoomName: () => ({ name: 'RIVAL', rejected: false }),
    defaultPlayerName: () => 'BJORN', rejectGuestName: () => { throw new Error('unexpected reject'); },
    refuseHostJoin: () => false, nextFreeSlot: () => 1,
    addGuestPlayer: () => { throw new Error('must not add'); }
  };
  const ctx = load(['registerHostConn', 'allowPeerReplace', 'hostHandleJoin'], env);
  ctx.registerHostConn(newConn);
  assert.equal(sent.length, 1, 'the replacement link is told the room is busy');
  assert.equal(sent[0][0], newConn);
  assert.equal(sent[0][1].t, 'busy');
  assert.equal(sent[0][1].pv, 1);
  assert.deepEqual(closed, ['soon']);
  assert.equal(net.conns.get('peer1').conn, oldConn, 'old link stays mapped');
  assert.equal(left.length, 0);
  assert.equal(raidRemoved.length, 0);
  assert.equal(env.game.state, 'playing', 'the live duel stays alive');
  // A late join message from the refused link is also refused without touching the old player.
  ctx.hostHandleJoin(newConn, { t: 'join', name: 'RIVAL', cl: 'bjorn' }, net.conns.get('peer1'));
  assert.equal(net.conns.get('peer1').conn, oldConn);
  assert.equal(env.game.state, 'playing');
});

test('a bad replacement join cannot evict a live PvE raid guest', () => {
  const sent = [], closed = [], rejected = [], replaced = [];
  const oldConn = { peer: 'peer1', close() {} };
  const newConn = { peer: 'peer1', close() {} };
  const oldPlayer = { netId: 5, slot: 0, name: 'OLD' };
  const net = { mode: 'host', pvp: false, conns: new Map([['peer1', { conn: oldConn, player: oldPlayer, lastSeen: 1 }]]) };
  const env = {
    net, game: { state: 'playing' },
    safeSend: (c, m) => sent.push(m), closeConnSoon: () => closed.push(1),
    replaceStaleConn: (c, e) => replaced.push([c.peer, e.conn]),
    rejectGuestName: (c, close) => rejected.push([c, close]),
    resolveRoomName: () => ({ name: 'BAD', rejected: true }),
    defaultPlayerName: () => 'BJORN',
    refuseHostJoin: () => false, nextFreeSlot: () => 1, addGuestPlayer: () => { throw new Error('must not add'); }
  };
  const ctx = load(['registerHostConn', 'allowPeerReplace', 'hostHandleJoin'], env);
  ctx.registerHostConn(newConn);
  assert.equal(net.conns.get('peer1').conn, oldConn, 'new link waits for its join message');
  ctx.hostHandleJoin(newConn, { t: 'join', name: 'BAD', cl: 'bjorn' }, net.conns.get('peer1'));
  assert.equal(replaced.length, 0, 'rejected name never replaces the old link');
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0][0], newConn);
  assert.equal(rejected[0][1], true);
  assert.equal(net.conns.get('peer1').conn, oldConn);
  assert.equal(net.conns.get('peer1').player, oldPlayer);
});
