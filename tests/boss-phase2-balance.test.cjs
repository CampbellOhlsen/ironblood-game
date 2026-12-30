/* Tests for the 50% boss transformation balance change:
   immunity window, 0.75x damage taken, 1.15x damage dealt, 1.06x chase speed,
   host-authoritative snapshot sync and the F4 toggle-off path.
   Run: node --test tests/boss-phase2-balance.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const game = read('js/game.js');
const art = read('js/art.js');
const transformArt = read('js/bosstransform.js');

function functionSource(source, name) {
  const m = { index: source.indexOf('function ' + name + '(') - 1 }; /*'^[ \\\\t]*(?:async\\\\s+)?function\\\\s+' + name + '\\\\s*\\\\('*/
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = source.indexOf('{', m.index);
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

function sliceBetween(source, startText, endText) {
  const a = source.indexOf(startText);
  const b = source.indexOf(endText, a + startText.length);
  assert.ok(a >= 0 && b > a, 'slice ' + startText);
  return source.slice(a, b);
}

function loadBalance() {
  const calls = { floating: [], sparks: [], fx: [], score: [], damages: [], strikes: [], numbers: [], combos: [], kills: 0, face: 0 };
  let settingOn = true;
  const ctx = {
    BOSS_SPEED_TUNE: 0.95,
    game: { time: 0, shake: 0 },
    net: { mode: 'solo' },
    boss: null,
    IB: { Settings: { get: (key) => (key === 'boss.transformations' ? settingOn : undefined) } },
    rand: () => 0,
    r1: (x) => x, r2: (x) => x,
    finiteOr: (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb),
    addFloating: (...a) => calls.floating.push(a),
    sparkBurst: (...a) => calls.sparks.push(a),
    fx: (t, d) => calls.fx.push({ t, d }),
    rollMeleeCrit: (dmg) => ({ dmg, crit: false }),
    bossBaneDamage: (dmg) => dmg,
    scoreMeleeHit: (dmg) => { calls.score.push(dmg); return dmg * 10; },
    recordPlayerDamage: (p, dealt) => calls.damages.push(dealt),
    bossStrikeFx: (...a) => calls.strikes.push(a),
    bossStrikeNumbers: (...a) => calls.numbers.push(a),
    meleeLifestealAndCombo: (...a) => calls.combos.push(a),
    killBoss: () => { calls.kills++; if (ctx.boss) ctx.boss.state = 'dying'; },
    applyMeleeKnockback: () => 0,
    setBossFace: () => { calls.face++; },
    calls,
    setSetting(v) { settingOn = !!v; }
  };
  vm.createContext(ctx);
  const helpers = sliceBetween(game, '/* ---- 50% transformation balance', 'function makeBoss(');
  const sources = [
    helpers,
    functionSource(game, 'bossTransformOutMul'),
    functionSource(game, 'bd'),
    functionSource(game, 'hitBossWithMelee'),
    functionSource(game, 'checkPhase'),
    functionSource(game, 'updateBossCast'),
    functionSource(game, 'idleBossSpeed'),
    functionSource(game, 'guestFxTfImmune'),
    functionSource(game, 'snapBoss'),
    functionSource(game, 'applySnapshotBossFields')
  ].join('\n');
  vm.runInContext(sources + `
    globalThis.__balance = {
      BOSS_TRANSFORM_TAKEN_MUL, BOSS_TRANSFORM_DMG_MUL, BOSS_TRANSFORM_SPEED_MUL,
      bossTransformOutMul, bd, bossTfActive, bossTfImmune, bossTfHpFloor, bossTransformDamage,
      bossBlockedByTransform, syncBossTransformFlag, bossTransformImmuneHit, hitBossWithMelee,
      checkPhase, updateBossCast, idleBossSpeed, guestFxTfImmune, snapBoss, applySnapshotBossFields
    };`, ctx);
  Object.assign(ctx, ctx.__balance);
  return ctx;
}

function makeBoss(over) {
  return Object.assign({
    key: 'skarn', x: 640, y: 420, radius: 40, aura: '#ff8a3d', color: '#ff8a3d', top: 166,
    hp: 1000, maxHp: 1000, phase: 1, state: 'idle', act: null, pendingRage: false,
    transformOn: true, tfImmune: false, tfBlockT: -10, castT: 0, castDur: 0, recover: .4,
    events: [], dmgMul: 1, speed: 200, diffMoveMul: 1, moveMul: 1, faceX: 1,
    pace: 1, sinceAttack: 0, attackGap: 2.1, cd: 0
  }, over || {});
}

const player = (over) => Object.assign({ x: 450, y: 420, netId: 1, name: 'RUNE' }, over || {});

test('transformation balance constants live in one tuning block', () => {
  const ctx = loadBalance();
  assert.equal(ctx.BOSS_TRANSFORM_TAKEN_MUL, 0.75);
  assert.equal(ctx.BOSS_TRANSFORM_DMG_MUL, 1.15);
  assert.equal(ctx.BOSS_TRANSFORM_SPEED_MUL, 1.06);
  assert.match(game, /const BOSS_TRANSFORM_TAKEN_MUL = 0\.75;/);
  assert.match(game, /const BOSS_TRANSFORM_DMG_MUL = 1\.15;/);
  assert.match(game, /const BOSS_TRANSFORM_SPEED_MUL = 1\.06;/);
});

test('immunity is active while the trigger is pending and during the rage cast', () => {
  const ctx = loadBalance();
  const b = makeBoss({ phase: 1, state: 'idle' });
  assert.equal(ctx.bossTfActive(b), false);
  assert.equal(ctx.bossTfImmune(b), false);
  // The hit that crosses 50% sets pendingRage and immunity at once.
  b.hp = 520;
  ctx.checkPhase(b);
  assert.equal(b.pendingRage, false, 'above 50% does not trigger');
  b.hp = 500;
  ctx.checkPhase(b);
  assert.equal(b.pendingRage, true);
  assert.equal(b.tfImmune, true);
  assert.equal(ctx.bossTfActive(b), false);
  assert.equal(ctx.bossTfImmune(b), true);
  // Rage cast: phase 2, state cast, act rage.
  const cast = makeBoss({ phase: 2, state: 'cast', act: 'rage' });
  assert.equal(ctx.bossTfActive(cast), true);
  assert.equal(ctx.bossTfImmune(cast), true);
  // Another cast (not rage) has no immunity.
  assert.equal(ctx.bossTfImmune(makeBoss({ phase: 2, state: 'cast', act: 'slam' })), false);
  // Dying bosses never count as transforming.
  assert.equal(ctx.bossTfImmune(makeBoss({ phase: 1, state: 'dying', pendingRage: true })), false);
});

test('the trigger hit clamps at 50% and immune hits deal zero damage', () => {
  const ctx = loadBalance();
  const b = makeBoss({ hp: 700, maxHp: 1000 });
  // A normal hit lands in full before the threshold.
  assert.equal(ctx.bossTransformDamage(b, 100), 100);
  // A huge charged hit that reaches 50% only takes the boss down to the threshold.
  assert.equal(ctx.bossTransformDamage(b, 9999), 200);
  b.hp = 520;
  assert.equal(ctx.bossTransformDamage(b, 9999), 20, 'only the damage to reach 50% gets through');
  b.hp = 500;
  ctx.checkPhase(b);
  assert.equal(b.pendingRage, true);
  assert.equal(b.tfImmune, true);
  // While pending or casting the rage, every source returns 0.
  assert.equal(ctx.bossTransformDamage(b, 9999), 0);
  const cast = makeBoss({ phase: 2, hp: 500, maxHp: 1000, state: 'cast', act: 'rage', castDur: .5, castT: .5 });
  assert.equal(ctx.bossTransformDamage(cast, 100), 0);
  // The cast end clears immunity and switches on the 0.75x damage-taken rule.
  ctx.updateBossCast(cast, 0.01);
  assert.equal(cast.state, 'recover');
  assert.equal(cast.tfImmune, false);
  assert.equal(ctx.bossTfImmune(cast), false);
  assert.equal(ctx.bossTransformDamage(cast, 100), 75);
  assert.equal(ctx.bossTransformDamage(cast, 101), 76);
  assert.equal(ctx.bossTransformDamage(cast, 1), 1, 'damage never rounds to zero after transform');
  // Charged hits, boons and any damage-over-time ticks all pass raw damage into
  // the same function, so all of them use the same 0.75x multiplier.
  for (const raw of [46, 79, 13]) {
    assert.equal(ctx.bossTransformDamage(cast, raw), Math.max(1, Math.round(raw * .75)));
  }
});

test('hitBossWithMelee: a trigger-frame burst from two players cannot kill the boss', () => {
  const ctx = loadBalance();
  const b = makeBoss({ hp: 520, maxHp: 1000 });
  ctx.boss = b;
  ctx.game.time = 10;
  const p1 = player(), p2 = player({ x: 460, netId: 2, name: 'HALVAR' });
  const charged = { damage: 9999, charge: 2, heavy: true, angle: 0 };
  // First charged hit crosses 50%: clamped to 500, score/damage use that hit only.
  ctx.hitBossWithMelee(p1, b, charged, {}, true);
  assert.equal(b.hp, 500);
  assert.equal(b.pendingRage, true);
  assert.equal(b.tfImmune, true);
  assert.equal(ctx.calls.kills, 0);
  assert.equal(ctx.calls.score.length, 1);
  assert.equal(ctx.calls.score[0], 20, 'score uses the clamped trigger damage only');
  assert.equal(ctx.calls.damages.length, 1);
  assert.equal(ctx.calls.damages[0], 20);
  // Second player's charged hit lands on the same trigger frame and in the
  // rest of the animation: no health drop, no combo, no score, no kill.
  ctx.hitBossWithMelee(p2, b, charged, {}, true);
  assert.equal(b.hp, 500);
  assert.equal(ctx.calls.kills, 0);
  assert.equal(ctx.calls.score.length, 1);
  assert.equal(ctx.calls.damages.length, 1);
  assert.equal(b.tfImmune, true);
  assert.equal(ctx.calls.floating.length, 1);
  assert.equal(ctx.calls.floating[0][2], 'IMMUNE');
  assert.equal(ctx.calls.fx.length, 1);
  assert.equal(ctx.calls.fx[0].t, 'tfImmune');
  // Throttled cue: a third hit in the same 0.4 s window still deals no damage.
  ctx.hitBossWithMelee(p1, b, { damage: 50, charge: 0 }, {}, false);
  assert.equal(b.hp, 500);
  assert.equal(ctx.calls.kills, 0);
  assert.equal(ctx.calls.floating.length, 1);
  assert.equal(ctx.calls.score.length, 1);
  ctx.game.time = 10.5;
  ctx.hitBossWithMelee(p1, b, { damage: 50, charge: 0 }, {}, false);
  assert.equal(ctx.calls.floating.length, 2, 'cue repeats after the throttle window');
  assert.equal(b.hp, 500);
});

test('hitBossWithMelee: transformed boss takes 0.75x and can still die after the cast', () => {
  const ctx = loadBalance();
  const b = makeBoss({ phase: 2, state: 'cast', act: 'rage', hp: 500, maxHp: 1000, castDur: .5, castT: .5 });
  ctx.boss = b;
  ctx.game.time = 5;
  const p = player();
  ctx.hitBossWithMelee(p, b, { damage: 100, charge: 0 }, {}, false);
  assert.equal(b.hp, 500, 'immune during the rage cast');
  assert.equal(ctx.calls.kills, 0);
  ctx.updateBossCast(b, 0.01);
  assert.equal(b.state, 'recover');
  assert.equal(b.tfImmune, false);
  // Normal hit: 100 * 0.75 = 75.
  ctx.hitBossWithMelee(p, b, { damage: 100, charge: 0 }, {}, false);
  assert.equal(b.hp, 425);
  assert.equal(ctx.calls.score[ctx.calls.score.length - 1], 75);
  assert.equal(ctx.calls.damages[ctx.calls.damages.length - 1], 75);
  // Charged hit: 200 * 0.75 = 150.
  ctx.hitBossWithMelee(p, b, { damage: 200, charge: 2 }, {}, true);
  assert.equal(b.hp, 275);
  assert.equal(ctx.calls.score[ctx.calls.score.length - 1], 150);
  // Transformed boss can die after the transformation ends.
  b.hp = 50;
  ctx.hitBossWithMelee(p, b, { damage: 100, charge: 0 }, {}, false);
  assert.equal(b.hp, 0);
  assert.equal(ctx.calls.kills, 1);
});

test('transformed boss is slightly stronger: 1.15x damage dealt and 1.06x chase speed', () => {
  const ctx = loadBalance();
  // Damage dealt to players uses the existing bd() helper.
  assert.equal(ctx.bd(makeBoss({ phase: 2, dmgMul: 1 }), 20), 23);
  assert.equal(ctx.bd(makeBoss({ phase: 2, dmgMul: 1 }), 10), 12);
  assert.equal(ctx.bd(makeBoss({ phase: 2, dmgMul: 2 }), 20), 46);
  assert.equal(ctx.bd(makeBoss({ phase: 1, dmgMul: 1 }), 20), 20);
  assert.equal(ctx.bd(makeBoss({ phase: 2, transformOn: false, dmgMul: 1 }), 20), 20);
  // Chase speed: only phase 2 with transformation on gets the extra 1.06x.
  const speedOn = ctx.idleBossSpeed(makeBoss({ phase: 2, transformOn: true }));
  const speedOff = ctx.idleBossSpeed(makeBoss({ phase: 2, transformOn: false }));
  const speedP1 = ctx.idleBossSpeed(makeBoss({ phase: 1, transformOn: true }));
  assert.ok(Math.abs(speedOn - speedOff * 1.06) < 1e-9);
  assert.ok(Math.abs(speedOff - 200 * 0.95 * 1.22) < 1e-9);
  assert.ok(Math.abs(speedP1 - 200 * 0.95) < 1e-9);
  // Existing tells and recovery windows are not shortened: the recovery
  // cooldown formula still depends only on phase and pace.
  const recover = functionSource(game, 'updateBossRecover');
  assert.match(recover, /b\.cd = \(b\.phase === 2 \? \.18 : \.38\) \* \(b\.pace \|\| 1\)/);
  assert.equal(/BOSS_TRANSFORM/.test(recover), false);
  const cast = functionSource(game, 'updateBossCast');
  assert.equal(/BOSS_TRANSFORM/.test(cast), false);
  // The transformation combat speed is not a cast-time or marker change.
  const startRage = functionSource(game, 'startRage');
  assert.match(startRage, /startCast\(b, 'rage', 1\.2, /);
});

test('F4 toggle off disables immunity, reduced damage, damage buff and speed buff', () => {
  const ctx = loadBalance();
  const b = makeBoss({ phase: 2, state: 'recover', transformOn: false, dmgMul: 1, hp: 500, maxHp: 1000 });
  assert.equal(ctx.bossTfActive(b), false);
  assert.equal(ctx.bossTfImmune(b), false);
  // No immunity even if the trigger flag is pending.
  const pending = makeBoss({ phase: 1, state: 'idle', pendingRage: true, transformOn: false, hp: 500 });
  assert.equal(ctx.bossTfImmune(pending), false);
  assert.equal(ctx.bossTransformDamage(pending, 100), 100);
  assert.equal(ctx.bossBlockedByTransform(pending), false, 'no immune cue when off');
  // Phase 1 hits are not clamped at 50% when off.
  const p1 = makeBoss({ phase: 1, state: 'idle', transformOn: false, hp: 520, maxHp: 1000 });
  assert.equal(ctx.bossTransformDamage(p1, 300), 300);
  // Phase 2 takes full damage, deals base damage and has base chase speed.
  assert.equal(ctx.bossTransformDamage(b, 100), 100);
  assert.equal(ctx.bd(b, 20), 20);
  const offSpeed = ctx.idleBossSpeed(b);
  assert.ok(Math.abs(offSpeed - 200 * 0.95 * 1.22) < 1e-9);
  // A host-or-solo hit crosses 50% without immunity and can then kill the boss.
  ctx.boss = p1;
  ctx.game.time = 20;
  const p = player();
  ctx.hitBossWithMelee(p, p1, { damage: 40, charge: 0 }, {}, false);
  assert.equal(p1.hp, 480);
  assert.equal(p1.pendingRage, true);
  assert.equal(p1.tfImmune, false);
  ctx.hitBossWithMelee(p, p1, { damage: 60, charge: 0 }, {}, false);
  assert.equal(p1.hp, 420);
  assert.equal(ctx.calls.kills, 0, 'pending rage does not block damage when off');
});

test('host snapshot carries tf and im; guests mirror them and never apply boss damage locally', () => {
  const ctx = loadBalance();
  ctx.net.mode = 'solo';
  ctx.setSetting(true);
  const b = makeBoss({ hp: 500, maxHp: 1000, pendingRage: true });
  ctx.boss = b;
  ctx.syncBossTransformFlag();
  assert.equal(b.transformOn, true);
  assert.equal(b.tfImmune, true);
  let sb = ctx.snapBoss(b);
  assert.equal(sb.tf, 1);
  assert.equal(sb.im, 1);
  // Cast rage keeps im=1; cast end clears it; transformOn stays 1.
  b.phase = 2; b.state = 'cast'; b.act = 'rage'; b.pendingRage = false;
  b.castT = 0; b.events = []; b.castDur = .5;
  assert.equal(ctx.snapBoss(b).im, 1);
  ctx.updateBossCast(b, 0.6);
  assert.equal(ctx.snapBoss(b).im, 0);
  assert.equal(ctx.snapBoss(b).tf, 1);
  // Toggling off in the live fight flips both flags on the host and in the snapshot.
  ctx.setSetting(false);
  ctx.syncBossTransformFlag();
  assert.equal(b.transformOn, false);
  assert.equal(b.tfImmune, false);
  sb = ctx.snapBoss(b);
  assert.equal(sb.tf, 0);
  assert.equal(sb.im, 0);
  // Guest applies the host's flags from the snapshot (and missing im = not immune).
  const guest = {};
  ctx.applySnapshotBossFields(guest, { x: 640, y: 420, mhp: 1000, hp: 500, ph: 1, tf: 1, im: 1, st: 'idle', it: 0, ct: 0, cd: 0, ac: null, rc: 0, tm: 0, dsh: 0, f: 1, fl: 0, det: 0, bt: 0, bd: 0, bl: 0, bh: 0, mt: 0, cdv: null });
  assert.equal(guest.transformOn, true);
  assert.equal(guest.tfImmune, true);
  ctx.applySnapshotBossFields(guest, { x: 640, y: 420, mhp: 1000, hp: 500, ph: 2, tf: 1, im: 0, st: 'recover', it: 0, ct: 0, cd: 0, ac: null, rc: 0, tm: 0, dsh: 0, f: 1, fl: 0, det: 0, bt: 0, bd: 0, bl: 0, bh: 0, mt: 0, cdv: null });
  assert.equal(guest.transformOn, true);
  assert.equal(guest.tfImmune, false);
  ctx.applySnapshotBossFields(guest, { x: 640, y: 420, mhp: 1000, hp: 500, ph: 1, tf: 0, im: 0, st: 'idle', it: 0, ct: 0, cd: 0, ac: null, rc: 0, tm: 0, dsh: 0, f: 1, fl: 0, det: 0, bt: 0, bd: 0, bl: 0, bh: 0, mt: 0, cdv: null });
  assert.equal(guest.transformOn, false);
  assert.equal(guest.tfImmune, false);
  ctx.applySnapshotBossFields(guest, { x: 640, y: 420, mhp: 1000, hp: 500, ph: 2, tf: 1, st: 'cast', it: 0, ct: 0, cd: 0, ac: null, rc: 0, tm: 0, dsh: 0, f: 1, fl: 0, det: 0, bt: 0, bd: 0, bl: 0, bh: 0, mt: 0, cdv: null });
  assert.equal(guest.tfImmune, false, 'missing im is not immune');
  // A guest never overwrites the host-synced flags with its own setting.
  ctx.net.mode = 'guest';
  ctx.setSetting(true);
  const guestBoss = makeBoss({ transformOn: false, tfImmune: false });
  ctx.boss = guestBoss;
  ctx.syncBossTransformFlag();
  assert.equal(guestBoss.transformOn, false);
  assert.equal(guestBoss.tfImmune, false);
  // Guest local simulation does not run boss hit/kill code: only the host can
  // lower boss health, so two clients cannot both land a killing blow.
  const guestRegion = game.slice(game.indexOf('function guestLocalUpdate'), game.indexOf('function netTick()'));
  assert.equal(/doMeleeHit|hitBossWithMelee|applyMeleeToBoss|killBoss/.test(guestRegion), false);
  assert.equal(/boss\.hp\s*=/.test(functionSource(game, 'applySnapshotBossFields')), false);
});

test('transformation overlays use calm boss-specific shapes and draw no hotLine, lightning, chains or crystal spikes', () => {
  // No bright crack or bolt strokes on a boss body. Syldr stays the reference.
  assert.equal(/\bhotLine\b/.test(transformArt), false, 'no hotLine helper or calls');
  assert.equal(/\blightning\b/.test(transformArt), false, 'no lightning helper or calls');
  assert.equal(/\bchain\s*\(/.test(transformArt), false, 'no chain links');
  assert.equal(/\bcrystal\s*\(/.test(transformArt), false, 'no floating crystal spikes');
  assert.equal(/\bcracks\b/.test(transformArt), false, 'no crack path arrays');
  // Syldr's renderer and tint are unchanged.
  assert.match(transformArt, /function syldrBack\(c, T, k\) \{\n    glow\(c, 0, -96, 116, '#9a5cff', \.4 \* k\);/);
  assert.match(transformArt, /function syldrFront\(c, b, T, k\) \{\n    glow\(c, -8, -136, 38, '#d6b3ff', \.28 \* k\);/);
  assert.match(transformArt, /syldr: \{ col: '#a45cff', a: \.46, wash: \.68 \}/);
  // The other nine use a light tint only, and each keeps its own thematic calm effects.
  const tintBlock = transformArt.slice(transformArt.indexOf('const TINT = {'), transformArt.indexOf('const tintCache'));
  for (const key of ['skarn', 'vargr', 'fafnir', 'mordred', 'ran', 'eirvig', 'ironblood', 'hrimgrim', 'nidhogg']) {
    const m = new RegExp(key + ": \\{ col: '#[0-9a-f]{6}', a: \\.[0-9]+, wash: (\\.[0-9]+) \\}").exec(tintBlock);
    assert.ok(m, 'tint entry ' + key);
    assert.ok(Number(m[1]) <= .2, key + ' keeps only a subtle tint wash');
  }
  for (const helper of ['emberColumn', 'dripVeil', 'waveRibbon', 'tideAura', 'feather', 'darkHalo', 'stormPuff', 'rootShadow', 'wisp']) {
    assert.ok(transformArt.includes('function ' + helper + '('), helper + ' helper exists');
    assert.ok(transformArt.includes(helper + '('), helper + ' used by a boss overlay');
  }
  assert.equal(/VARGR_RIDGES|function ridge\(|function smoothPath\(/.test(transformArt), false, 'old Vargr ridge and Fafnir neck path helpers are removed');
  const fafnir = transformArt.slice(transformArt.indexOf('function fafnirBack'), transformArt.indexOf('function mordredBack'));
  assert.equal(/#ffb247|#ffd24f|#ff9650|#ff5a1e/.test(fafnir), false, 'Fafnir stays in red tones');
  // Fafnir draws no vector art: only soft glows and small drifting red embers.
  assert.equal(/FAFNIR_(NECK|TEETH)/.test(transformArt), false, 'Fafnir neck/head/teeth constants are removed');
  assert.equal(/\b(softMist|flame|smoothPath|smoothPathSway|ridge|star|orb|feather|wisp|emberColumn|dripVeil|waveRibbon|tideAura|darkHalo|stormPuff|rootShadow)\s*\(/.test(fafnir), false, 'Fafnir uses no shaped overlay helpers');
  assert.equal(/\b(beginPath|moveTo|lineTo|quadraticCurveTo|bezierCurveTo|arc|ellipse|stroke|fill|fillRect|strokeRect|rect|clip)\s*\(/.test(fafnir), false, 'Fafnir makes no direct vector draw calls');
  const fafnirCode = fafnir.replace(/\/\/[^\n]*/g, '');
  const fafnirCalls = Array.from(fafnirCode.matchAll(/([A-Za-z_$][\w$]*)\s*\(/g), (m) => m[1])
    .filter((name) => !['function', 'if', 'for', 'Math', 'sin', 'max'].includes(name));
  assert.deepEqual(Array.from(new Set(fafnirCalls)).sort(), ['embers', 'fafnirBack', 'fafnirFront', 'glow'], 'Fafnir uses only glow and embers');
  assert.ok((fafnir.match(/glow\(/g) || []).length >= 3, 'Fafnir keeps the soft red aura glow');
  assert.ok(fafnir.includes('embers('), 'Fafnir keeps the small drifting red embers');
  for (const hex of fafnir.match(/#[0-9a-f]{6}/gi) || []) {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    assert.ok(rgb[0] > rgb[1] && rgb[0] > rgb[2] && rgb[1] < 180 && rgb[2] < 180, 'Fafnir color stays red: ' + hex);
  }
  // Vargr's redesign uses soft glows and mist only: aura, slow snow and icy breath.
  const vargr = transformArt.slice(transformArt.indexOf('function vargrBack'), transformArt.indexOf('function fafnirBack'));
  assert.equal(/\b(ridge|smoothPath|smoothPathSway|flame|star|orb|feather|wisp|hotLine|lightning)\s*\(/.test(vargr), false, 'Vargr has no drawn shapes, spikes or lines');
  assert.equal(/\b(beginPath|moveTo|lineTo|quadraticCurveTo|bezierCurveTo|arc|ellipse|stroke|fill|fillRect|strokeRect|rect|clip)\s*\(/.test(vargr), false, 'Vargr makes no direct vector draw calls');
  assert.ok((vargr.match(/glow\(/g) || []).length >= 6, 'Vargr has a soft pale-blue aura and snow');
  assert.ok((vargr.match(/softMist\(/g) || []).length >= 1, 'Vargr has a faint soft icy breath');
  assert.match(vargr, /slow falling snow/);
  assert.match(vargr, /faint icy breath/);
  assert.match(vargr, /x = 132 \+ ph \* 64/);
});

test('immune cue is drawn over the boss and forwarded to guests as a floating label', () => {
  const ctx = loadBalance();
  ctx.guestFxTfImmune({ x: 300, y: 250 });
  assert.equal(ctx.calls.floating.length, 1);
  assert.equal(ctx.calls.floating[0][2], 'IMMUNE');
  assert.match(art, /function drawTransformShield\(c, b, t\) \{/);
  assert.match(art, /c\.fillText\('TRANSFORMING', 0, ly\);/);
  assert.match(art, /c\.fillText\('IMMUNE TO DAMAGE', 0, ly \+ 23\);/);
  assert.match(game, /tfImmune: guestFxTfImmune/);
  assert.match(game, /function bossBlockedByTransform\(b\) \{/);
});
