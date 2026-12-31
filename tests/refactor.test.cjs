/* Behaviour and structure checks for the refactored game functions.
   Run: node --test tests/refactor.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.join(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

function sliceBetween(text, start, end) {
  const i = text.indexOf(start);
  assert.ok(i >= 0, 'missing start: ' + start);
  const j = text.indexOf(end, i + start.length);
  assert.ok(j > i, 'missing end: ' + end);
  return text.slice(i, j);
}

function stripSource(src) {
  let out = '';
  let i = 0;
  let state = null;
  while (i < src.length) {
    const c = src[i], n = src[i + 1] || '';
    if (!state) {
      if (c === '/' && n === '/') { state = 'line'; out += '  '; i += 2; continue; }
      if (c === '/' && n === '*') { state = 'block'; out += '  '; i += 2; continue; }
      if (c === "'" || c === '"' || c === '`') { state = c; out += ' '; i++; continue; }
      out += c; i++; continue;
    }
    if (state === 'line') {
      if (c === '\n') state = null;
      out += c === '\n' ? '\n' : ' '; i++; continue;
    }
    if (state === 'block') {
      if (c === '*' && n === '/') { state = null; out += '  '; i += 2; continue; }
      out += c === '\n' ? '\n' : ' '; i++; continue;
    }
    if (c === '\\') { out += '  '; i += 2; continue; }
    if (c === state) { state = null; out += ' '; i++; continue; }
    out += c === '\n' ? '\n' : ' '; i++;
  }
  return out;
}

function measureFunctions(src) {
  const code = stripSource(src);
  const spans = [];
  const pat = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g;
  let m;
  while ((m = pat.exec(code))) {
    let k = code.indexOf('(', m.index), depth = 0;
    for (; k < code.length; k++) {
      if (code[k] === '(') depth++;
      else if (code[k] === ')') { depth--; if (!depth) break; }
    }
    const b = code.indexOf('{', k);
    let e = b + 1, d = 1;
    while (e < code.length && d > 0) {
      if (code[e] === '{') d++;
      else if (code[e] === '}') d--;
      e++;
    }
    spans.push({ name: m[1], s: b, e, line: code.slice(0, m.index).split('\n').length });
  }
  spans.sort((a, b) => (a.e - a.s) - (b.e - b.s));
  const tokens = /&&|\|\||\?|\b(?:if|for|while|case|catch)\b/g;
  const out = new Map();
  for (const f of spans) {
    const body = code.slice(f.s, f.e).split('');
    for (const g of spans) {
      if (g === f || g.s <= f.s || g.e > f.e) continue;
      for (let p = g.s - f.s; p < g.e - f.s; p++) body[p] = ' ';
    }
    const count = 1 + (body.join('').match(tokens) || []).length;
    if (!out.has(f.name)) out.set(f.name, []);
    out.get(f.name).push(count);
  }
  return out;
}

test('the six legacy functions and every extracted helper stay under 10 decisions', () => {
  const fns = measureFunctions(game);
  const targets = [
    'bindEvents', 'onKeyDown', 'updatePlayer', 'updateBoss', 'updateEnemies', 'renderUpgradeScreen',
    'isModifiedKey', 'activeKeyTag', 'isTextFieldTag', 'isEnterKey', 'isPauseKey', 'handleTextFieldKey',
    'isQuitConfirmOpen', 'handleQuitConfirmKey', 'isEndRunConfirmOpen', 'handleEndRunConfirmKey',
    'handleJoiningKey', 'handleLeaderboardKey', 'handleDuelEndKey', 'guestLocalPauseOpen', 'handleGuestPauseKey',
    'handleUpgradeChoiceKey', 'handleNonPlayingEnterKey', 'handleNonPlayingPauseKey', 'handleNonPlayingKey',
    'isDashKey', 'isArrowKey', 'isAttackKey', 'handlePlayingRepeat', 'tryHandlePlayingAction', 'handlePlayingKey',
    'onWindowBlur', 'onWindowMouseMove', 'onWindowMouseDown', 'onWindowMouseUp', 'bindKeyboardAndMouse',
    'onStartButtonClick', 'openLeaderboardFromMenu', 'onEndRunDialogClick', 'onLbSummaryClick',
    'onDiffButtonsClick', 'bindPrimaryMenuButtons', 'bindDuelResultButtons', 'bindEndRunButtons',
    'onLobbyClassClick', 'onJoinClassClick', 'onLobbyStartClick', 'onShareLinkFocus', 'bindNameInput', 'bindNameInputs',
    'onPauseButtonClick', 'onQuitButtonClick', 'onClassCardsClick', 'onAgainButtonClick', 'onEndMenuButtonClick',
    'onUpgradeOptionsClick', 'onPracticeChipsClick', 'bindLobbyScreenButtons', 'bindPauseAndEndButtons', 'blurButtonSoon',
    'onDocumentClick', 'bindDocumentClickBlur', 'onPageHide', 'bindPageHide', 'joyMove', 'joyStart', 'joyEnd',
    'bindTouchJoystick', 'onAxePointerDown', 'axeEnd', 'onAxePointerUp', 'onDashPointerDown', 'onBlockPointerDown',
    'blockEnd', 'bindTouchAttackButtons',
    'tickPlayerTimers', 'updatePlayerAim', 'playerCanGuard', 'startPlayerBlock', 'updatePlayerBlock', 'startPlayerLunge',
    'finishPlayerAttack', 'advancePlayerAttack', 'cancelExhaustedCharge', 'expireFullCharge', 'advanceHeldCharge',
    'updateHeldCharge', 'releaseChargedAttack', 'stepPlayerChargeInput', 'regenPlayerStamina', 'updateDashMotion',
    'playerAttackSlow', 'playerMoveSpeed', 'movePlayerOnIce', 'movePlayerOnGround', 'updateWalkMotion',
    'tickBossTimers', 'updateBossIntro', 'updateBossDying', 'updateBossBreath', 'tryStartPendingRage', 'updateBossCast',
    'tryBossRageBurst', 'updateBossRecover', 'updateBossIdle',
    'tickEnemyTimers', 'advanceEnemySpawn', 'handleEnemyWind', 'handleEnemyRecover', 'steerMeleeEnemy', 'fillRangedSteer',
    'steerRangedEnemy', 'moveEnemyBySteer', 'updateEnemyCombat', 'separateEnemy', 'updateEnemy',
    'upgradeWeaponFor', 'upgradeChoicesFor', 'upgradeFightBoard', 'upgradeBoardRows', 'upgradeRenderStateKey',
    'renderUpgradeHeader', 'upgradeCardClass', 'upgradeCardOpenHtml',
    'upgradeOptionHtml', 'renderUpgradeOptions', 'upgradePickChipHtml', 'renderUpgradePicks',
    'upgradeBoardRowHtml', 'renderUpgradeBoard', 'renderUpgradeHint',
    'takeSnapItem', 'releaseSnapTail', 'snapDirForTelegraph', 'applySnapshotPickups', 'fillSnapshotTelegraphCore',
    'fillSnapshotTelegraphFx', 'applySnapshotTelegraphs', 'clearHitIds', 'fillSnapshotRing', 'applySnapshotRings',
    'copySnapshotTrail', 'applySnapshotProjectiles', 'applySnapshotBursts', 'applySnapshotTexts'
  ];
  for (const name of targets) {
    assert.ok(fns.has(name), name + ' exists');
    for (const count of fns.get(name)) assert.ok(count < 10, name + ' decisions ' + count);
  }
});

test('guest snapshot entity lists reuse objects and trail points and stay steady across count changes', () => {
  const region = sliceBetween(game, 'const snapPickupBufs = [[], []];', '/** Lobby roster echo and one-shot guest effects from a snapshot. */');
  const ctx = { FIGHTER_SCALE: 0.85,
    Core, PICKUP_HEAL: 22, PICKUP_LIFE: 14,
    snapList: (v) => (Array.isArray(v) ? v : [])
  };
  const prefix = 'var pickups = [], telegraphs = [], rings = [], projectiles = [], bursts = [], texts = [];\n';
  const suffix = `\nglobalThis.__snap = {
    get pickups() { return pickups; }, get telegraphs() { return telegraphs; }, get rings() { return rings; },
    get projectiles() { return projectiles; }, get bursts() { return bursts; }, get texts() { return texts; },
    bufs: { pickups: snapPickupBufs, telegraphs: snapTelegraphBufs, rings: snapRingBufs, projectiles: snapProjectileBufs, bursts: snapBurstBufs, texts: snapTextBufs },
    free: { pickups: snapPickupFree, telegraphs: snapTelegraphFree, rings: snapRingFree, projectiles: snapProjectileFree, bursts: snapBurstFree, texts: snapTextFree, trail: snapTrailPointFree },
    applySnapshotPickups, applySnapshotTelegraphs, applySnapshotRings, applySnapshotProjectiles, applySnapshotBursts, applySnapshotTexts
  };`;
  vm.createContext(ctx);
  vm.runInContext(prefix + region + suffix, ctx);
  const S = ctx.__snap;
  const sizes = [5, 2, 0, 4, 1, 3];
  const seen = { pickups: new Set(), telegraphs: new Set(), rings: new Set(), projectiles: new Set(), bursts: new Set(), texts: new Set(), trail: new Set() };
  const maxN = 5;
  for (let step = 0; step < 120; step++) {
    const n = sizes[step % sizes.length];
    const pickups = [], telegraphs = [], rings = [], projectiles = [], bursts = [], texts = [];
    for (let i = 0; i < n; i++) {
      pickups.push({ i: 'pk' + i, x: i * 7, y: 20 + i, t: i * 0.1, life: 9, sd: i * 0.2 });
      const shapes = ['line', 'cone', 'circle'];
      const shape = shapes[(step + i) % 3];
      telegraphs.push({ sh: shape, x: 10 + i, y: 30 + i, r: 40 + i, dr: 0.2 * i, ha: 0.5, le: 120, w: 30, dl: 0.4, t: 0.1, c: '#fff', f: 'wind', sk: 'foe' });
      rings.push({ x: 100 + i, y: 120 + i, r: 20 + i, th: 5, c: '#f00', age: 0.3, sp: 60, mx: 200, sk: 'foe' });
      const trail = [];
      const tn = 1 + ((step + i) % 4);
      for (let k = 0; k < tn; k++) trail.push([100 + i + k, 200 + k]);
      projectiles.push({ x: 50 + i, y: 60 + i, vx: 100, vy: 20, r: 9, c: '#ff0', d: '#530', l: 4, a: 0.2, f: 'fireball', sd: i * 0.3, tr: trail });
      bursts.push({ i: 'b' + i, x: 70 + i, y: 80 + i, a: 0.1, d: 0.5, s: 1.2, r: 0.4, c: '#0f0' });
      texts.push({ x: 30 + i, y: 40 + i, vx: 0, vy: -20, tx: 'x' + i, c: '#fff', s: 20, w: 500, l: 1, ml: 1 });
    }
    // Include null entries and a non-array on some steps to prove they are skipped safely.
    const wire = (list) => (n === 0 && step % 2 === 0 ? null : [null, ...list, null]);
    S.applySnapshotPickups(wire(pickups));
    S.applySnapshotTelegraphs(wire(telegraphs));
    S.applySnapshotRings(wire(rings));
    S.applySnapshotProjectiles(wire(projectiles));
    S.applySnapshotBursts(wire(bursts));
    S.applySnapshotTexts(wire(texts));
    const lists = { pickups: [S.pickups, pickups.length], telegraphs: [S.telegraphs, telegraphs.length], rings: [S.rings, rings.length], projectiles: [S.projectiles, projectiles.length], bursts: [S.bursts, bursts.length], texts: [S.texts, texts.length] };
    for (const [name, [live, want]] of Object.entries(lists)) {
      assert.equal(live.length, want, name + ' live length step ' + step);
      const bufs = S.bufs[name];
      assert.equal(bufs[0].length + bufs[1].length, want, name + ' buffers hold only live refs step ' + step);
      for (const item of live) seen[name].add(item);
    }
    for (const p of S.projectiles) for (const pt of p.trail) seen.trail.add(pt);
    // Shape flips keep line directions in the same object; hit ids are cleared in place.
    if (step === 0) {
      S.rings.forEach((ring, idx) => { if (idx === 0) ring.hitIds.old = 1; });
      var firstPickup = S.pickups[0], firstProj = S.projectiles[0], firstTrail = firstProj.trail[0], firstRing = S.rings[0];
      var firstLineDir = S.telegraphs.find((t) => t.shape === 'line')?.lineDir;
    }
  }
  assert.ok(seen.pickups.size <= maxN && seen.telegraphs.size <= maxN && seen.rings.size <= maxN, 'object pools capped at the largest live count');
  assert.ok(seen.projectiles.size <= maxN && seen.bursts.size <= maxN && seen.texts.size <= maxN, 'all six lists reuse wrappers');
  assert.ok(seen.trail.size <= maxN * 4, 'trail point pool capped at the largest live trail total');
  // Reset to a full count: every live wrapper comes back from the existing set, never a new object.
  S.applySnapshotPickups([{ i: 'pk0', x: 1, y: 2, t: 0, life: 9, sd: 0 }, { i: 'pk1', x: 3, y: 4, t: 0, life: 9, sd: 1 }, { i: 'pk2', x: 5, y: 6, t: 0, life: 9, sd: 2 }, { i: 'pk3', x: 7, y: 8, t: 0, life: 9, sd: 3 }, { i: 'pk4', x: 9, y: 10, t: 0, life: 9, sd: 4 }]);
  assert.equal(S.pickups.length, 5);
  assert.ok(S.pickups.every((o) => seen.pickups.has(o)), 'five pickups reuse the five known objects');
  S.applySnapshotPickups([{ i: 'pk0', x: 1, y: 2, t: 0, life: 9, sd: 0 }, { i: 'pk1', x: 3, y: 4, t: 0, life: 9, sd: 1 }]);
  const pickA = S.pickups[0], pickB = S.pickups[1];
  S.applySnapshotPickups([{ i: 'pk0', x: 1, y: 2, t: 0, life: 9, sd: 0 }, { i: 'pk1', x: 3, y: 4, t: 0, life: 9, sd: 1 }]);
  assert.equal(S.pickups[0], pickA, 'pickup at index 0 is reused on the next snapshot');
  assert.equal(S.pickups[1], pickB, 'pickup at index 1 is reused on the next snapshot');
  const twoProj = () => [{ x: 1, y: 2, vx: 0, vy: 0, r: 9, c: '#ff0', d: '#530', l: 4, a: 0, tr: [[1, 2]] }, { x: 3, y: 4, vx: 0, vy: 0, r: 9, c: '#ff0', d: '#530', l: 4, a: 0, tr: [[3, 4], [5, 6]] }];
  S.applySnapshotProjectiles(twoProj());
  const projA = S.projectiles[0], trailA = projA.trail[0];
  S.applySnapshotProjectiles(twoProj());
  assert.equal(S.projectiles[0], projA, 'projectile object is reused on the next snapshot');
  assert.equal(S.projectiles[0].trail[0], trailA, 'trail point is reused on the next snapshot');
  assert.equal(JSON.stringify(S.projectiles[0].trail), JSON.stringify([{ x: 1, y: 2 }]));
  assert.equal(JSON.stringify(S.projectiles[1].trail), JSON.stringify([{ x: 3, y: 4 }, { x: 5, y: 6 }]));
  const ringWire = [{ x: 1, y: 2, r: 3, th: 4, age: 0, sp: 1, mx: 9 }];
  S.applySnapshotRings(ringWire);
  const ringA = S.rings[0];
  ringA.hitIds.old = 1;
  S.applySnapshotRings(ringWire);
  assert.equal(S.rings[0], ringA, 'ring object is reused on the next snapshot');
  assert.equal(S.rings[0].hitIds.old, undefined, 'old hit ids are cleared on reuse');
  const line = [{ sh: 'line', x: 0, y: 0, r: 1, dr: 0.5 }, { sh: 'cone', x: 0, y: 0, r: 1, dr: 0.2 }, { sh: 'line', x: 0, y: 0, r: 1, dr: 1 }];
  S.applySnapshotTelegraphs(line);
  const lineObj = S.telegraphs[0].lineDir;
  S.applySnapshotTelegraphs(line.slice(1));
  S.applySnapshotTelegraphs(line);
  assert.equal(S.telegraphs[0].lineDir, lineObj, 'line direction object stays with the reused telegraph across shape flips');
  assert.equal(S.telegraphs[0].dir, lineObj);
  assert.equal(S.telegraphs[2].dir, S.telegraphs[2].lineDir, 'line three keeps its own reusable direction');
  assert.ok(near(S.telegraphs[2].dir.x, Math.cos(1)) && near(S.telegraphs[2].dir.y, Math.sin(1)));
  assert.equal(S.telegraphs[1].dir, 0.2, 'cone direction stays a number');
});

test('class attacks keep each weapon shape, damage, timing, charge tier and counter rules', () => {
  const statsSrc = sliceBetween(game, 'function emptyStats()', 'function statsFor(list, classId)');
  const weaponSrc = sliceBetween(game, 'const ATTACKS = {', 'const ARENAS = [') + '\n' + sliceBetween(game, 'const WEAPONS = {', 'const UPGRADES = [');
  const attackSrc = sliceBetween(game, 'function attackChainFor(p) {', 'function applyUpgrade(p, id) {');
  const ctx = { FIGHTER_SCALE: 0.85,
    Core: { CHARGE_HOLD_DELAY: Core.CHARGE_HOLD_DELAY, CHARGE_READY_WINDOW: Core.CHARGE_READY_WINDOW, CHARGE_WARN_TIME: Core.CHARGE_WARN_TIME },
    clamp: Core.clamp,
    tuneNum: (k, d) => d,
    window: { IB: {} }
  };
  vm.createContext(ctx);
  vm.runInContext(statsSrc + '\n' + weaponSrc + '\n' + attackSrc + `
    globalThis.__atk = { attackStats, chargedAttackStats, chargeFullFor, CHARGE_CFG, WEAPONS, emptyStats };
  `, ctx);
  const A = ctx.__atk;
  const base = (weapon) => ({ weapon: { id: weapon }, stats: A.emptyStats() });
  // Light swings: sword and axe are cones, spear is a line, unarmed is a short quick cone.
  const sword = A.attackStats(base('sword'), 0);
  assert.equal(sword.shape, 'cone'); assert.equal(sword.damage, 26); assert.ok(Math.abs(sword.range - 118 * Core.FIGHTER_SCALE) < 1e-9); assert.equal(sword.arc, 1.32);
  const axe = A.attackStats(base('axe'), 2);
  assert.equal(axe.shape, 'cone'); assert.equal(axe.damage, 58); assert.equal(axe.heavy, true); assert.equal(axe.dur, .66); assert.equal(axe.arc, 1.45);
  const spear = A.attackStats(base('spear'), 0);
  assert.equal(spear.shape, 'line'); assert.equal(spear.damage, 22); assert.ok(Math.abs(spear.range - 136 * Core.FIGHTER_SCALE) < 1e-9); assert.ok(Math.abs(spear.width - 42 * Core.FIGHTER_SCALE) < 1e-9); assert.equal(spear.arc, 0);
  const fist = A.attackStats(base('unarmed'), 0);
  assert.equal(fist.shape, 'cone'); assert.equal(fist.damage, 20); assert.ok(Math.abs(fist.range - 88 * Core.FIGHTER_SCALE) < 1e-9); assert.equal(fist.arc, .82); assert.equal(fist.dur, .26);
  // Unknown/empty players fall back to the sword chain and empty stats.
  assert.equal(A.attackStats(null, 0).shape, 'cone');
  assert.equal(A.attackStats({ weapon: { id: 'unknown' } }, 0).damage, 26);
  // Class mods apply to damage, attack speed, reach and the existing counter window.
  const halvar = A.attackStats({ weapon: { id: 'sword' }, stats: Object.assign(A.emptyStats(), { dmg: 1.12, atkSpd: 1, range: 1, arc: 1 }) }, 0);
  assert.equal(halvar.damage, Math.round(26 * 1.12));
  assert.equal(halvar.dur, .34);
  const sigrun = A.attackStats({ weapon: { id: 'axe' }, stats: Object.assign(A.emptyStats(), { dmg: 1, atkSpd: 1.12, range: 1, arc: 1 }) }, 0);
  assert.equal(sigrun.dur, .44 / 1.12); assert.equal(sigrun.hitAt, .17 / 1.12);
  const astrid = A.attackStats({ weapon: { id: 'spear' }, stats: Object.assign(A.emptyStats(), { dmg: 1, atkSpd: 1, range: 1.18, arc: 1 }) }, 0);
  assert.ok(Math.abs(astrid.range - 136 * 1.18 * Core.FIGHTER_SCALE) < 1e-9); assert.ok(Math.abs(astrid.width - 42 * Core.FIGHTER_SCALE) < 1e-9);
  const counterP = { weapon: { id: 'sword' }, counterT: 1, stats: Object.assign(A.emptyStats(), { dmg: 1, atkSpd: 1, range: 1, arc: 1, counter: .3 }) };
  assert.equal(A.attackStats(counterP, 0).damage, Math.round(26 * 1.3));
  counterP.counterT = 0;
  assert.equal(A.attackStats(counterP, 0).damage, 26);
  // Charge times follow weapon weight; charged hits stay heavy and keep line/cone shape.
  assert.equal(A.chargeFullFor(base('unarmed')), .42);
  assert.equal(A.chargeFullFor(base('spear')), .58);
  assert.equal(A.chargeFullFor(base('sword')), .74);
  assert.equal(A.chargeFullFor(base('axe')), .96);
  assert.equal(A.chargeFullFor(null), .74, 'unknown weapon falls back to sword charge time');
  const spearMid = A.chargedAttackStats(base('spear'), 1, .5);
  const spearFull = A.chargedAttackStats(base('spear'), 2, 1);
  assert.equal(spearMid.shape, 'line'); assert.equal(spearMid.arc, 0); assert.equal(spearMid.width > spear.width, true);
  assert.equal(spearFull.damage > spearMid.damage, true); assert.equal(spearFull.heavy, true);
  assert.equal(spearFull.width > spearMid.width, true);
  const axeMid = A.chargedAttackStats(base('axe'), 1, .5);
  const axeFull = A.chargedAttackStats(base('axe'), 2, 1);
  assert.equal(axeMid.shape, 'cone'); assert.equal(axeMid.arc > axe.arc, true); assert.equal(axeFull.arc > axeMid.arc, true);
  assert.equal(axeFull.damage > axeMid.damage, true);
  // Input k is clamped, and tier 2 forces k = 1.
  const statJson = (v) => JSON.stringify(v);
  assert.equal(statJson(A.chargedAttackStats(base('sword'), 1, -2)), statJson(A.chargedAttackStats(base('sword'), 1, 0)));
  assert.equal(statJson(A.chargedAttackStats(base('sword'), 1, 9)), statJson(A.chargedAttackStats(base('sword'), 1, 1)));
  assert.equal(statJson(A.chargedAttackStats(base('sword'), 2, .1)), statJson(A.chargedAttackStats(base('sword'), 2, 1)));
});

test('host player simulation keeps charging, releases, stamina, block, attacks, movement and dash rules', () => {
  const region = sliceBetween(game, 'function tickPlayerTimers(p, dt) {', '// Arena hazards driven by a timer');
  const calls = { start: [], melee: [], float: [], sparks: [], ghost: 0, dust: 0, aim: 0, aimDash: 0 };
  let held = false, blockHeld = false, onIceFlag = false, inMudFlag = false;
  const moveDir = { x: 0, y: 0 };
  const ctx = { FIGHTER_SCALE: 0.85,
    Core,
    clamp: Core.clamp,
    game: { time: 5 },
    CHARGE_HOLD_DELAY: Core.CHARGE_HOLD_DELAY,
    CHARGE_READY_WINDOW: Core.CHARGE_READY_WINDOW,
    CHARGE_WARN_TIME: Core.CHARGE_WARN_TIME,
    STAM_MAX: 100, STAM_DRAIN: 26, STAM_REGEN: 24, STAM_DELAY: .35,
    PLAYER_SPEED: 258, DASH_SPEED: 850,
    setPlayerAim() { calls.aim++; },
    tryDashFor() { calls.aimDash++; },
    updateAimFor() { calls.aim++; },
    blockHeldFor() { return blockHeld; },
    attackHeldFor() { return held; },
    doMeleeHit(p, a) { calls.melee.push(a); },
    startAttackFor(p, charge) { calls.start.push(charge === undefined ? 'light' : charge); },
    addFloating(x, y, text) { calls.float.push(text); },
    sparkBurst(x, y, color) { calls.sparks.push(color); },
    spawnGhost() { calls.ghost++; },
    spawnDust(x, y, n) { calls.dust += n || 1; },
    moveFor() { return moveDir; },
    onIce() { return onIceFlag; },
    inMud() { return inMudFlag; },
    setPlayerFacing(p, a) { p.faceAng = a; },
    clampObjToArena() {},
    chargeFullFor(p) { return ({ unarmed: .42, spear: .58, sword: .74, axe: .96 }[p.weapon && p.weapon.id] || .74); }
  };
  vm.createContext(ctx);
  vm.runInContext(region + `
globalThis.__player = { tickPlayerTimers, updatePlayer, updatePlayerAim, updatePlayerBlock, startPlayerBlock, advancePlayerAttack, finishPlayerAttack, stepPlayerChargeInput, updateHeldCharge, advanceHeldCharge, releaseChargedAttack, cancelExhaustedCharge, expireFullCharge, regenPlayerStamina, updateDashMotion, updateWalkMotion, movePlayerOnIce, movePlayerOnGround, playerMoveSpeed, playerAttackSlow, startPlayerLunge, playerCanGuard };`, ctx);
  const P = ctx.__player;
  const newP = (over) => Object.assign({
    dead: false, x: 100, y: 100, hurtInvuln: 1, counterT: 0, flashT: 0, dashCd: 0, dashT: 0, ghostT: 0,
    knockX: 0, knockY: 0, netIsRemote: false, netAim: 0, netDash: false, netMove: { x: 0, y: 0 },
    stats: { speed: 1 }, slideX: 0, slideY: 0, stam: 100, stamDelay: 0,
    charging: false, chargeT: 0, chargeHoldT: 0, chargeReadyT: 0, chargeExpiredHold: false, tapQueued: 0,
    blocking: false, blockBroken: false, blockT: 0, blockHitT: 0, attack: null, weapon: { id: 'sword' },
    faceAng: 0, faceX: 1, moving: false, walkT: 0, dashDir: { x: 1, y: 0 }
  }, over || {});
  const reset = () => { held = false; blockHeld = false; onIceFlag = false; inMudFlag = false; moveDir.x = 0; moveDir.y = 0; calls.aim = 0; calls.aimDash = 0; calls.ghost = 0; calls.dust = 0; calls.start.length = 0; calls.melee.length = 0; calls.float.length = 0; calls.sparks.length = 0; };

  // Quick tap: a light hit, no charge.
  reset();
  let p = newP({ tapQueued: 1 });
  P.stepPlayerChargeInput(p, 1 / 60, false);
  assert.equal(calls.start[0], 'light'); assert.equal(p.tapQueued, 0); assert.equal(p.charging, false);
  // Hold delay must pass before charging; then charge drains stamina.
  reset(); held = true; p = newP();
  P.stepPlayerChargeInput(p, .05, false); assert.equal(p.charging, false); assert.equal(p.chargeHoldT, .05);
  P.stepPlayerChargeInput(p, .10, false); assert.equal(p.charging, false); assert.ok(near(p.chargeHoldT, .15));
  P.stepPlayerChargeInput(p, .05, false); assert.equal(p.charging, true); assert.equal(p.chargeT, .05); assert.ok(Math.abs(p.chargeHoldT) < 1e-9);
  assert.equal(p.stamDelay, .35); assert.ok(p.stam < 100);
  P.stepPlayerChargeInput(p, .20, false);
  assert.ok(Math.abs(p.chargeT - .25) < 1e-9); assert.equal(calls.start.length, 0, 'still charging, no release');
  // Release: medium hit with ratio toward full.
  held = false;
  P.stepPlayerChargeInput(p, .016, false);
  assert.equal(p.charging, false); assert.equal(p.chargeT, 0); assert.equal(p.chargeHoldT, 0); assert.equal(p.chargeReadyT, 0);
  assert.equal(p.chargeExpiredHold, false); assert.equal(p.tapQueued, 0); assert.equal(p.stamDelay, .35);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.start[calls.start.length - 1])), { tier: 1, k: .25 / .74 });
  // Full charge releases the heavy hit.
  reset(); p = newP({ charging: true, chargeT: .74 });
  P.stepPlayerChargeInput(p, .016, false);
  assert.equal(JSON.stringify(calls.start[calls.start.length - 1]), JSON.stringify({ tier: 2, k: 1 }));
  // Held + sampled tap on the same frame lets the tap hit first.
  reset(); held = true; p = newP({ charging: true, chargeT: .5, chargeHoldT: .2, chargeReadyT: 1, tapQueued: 1 });
  P.stepPlayerChargeInput(p, .016, false);
  assert.equal(calls.start[calls.start.length - 1], 'light'); assert.equal(p.charging, false); assert.equal(p.chargeT, 0); assert.equal(p.tapQueued, 0);
  // Out of stamina cancels the charge into a light hit with the breath message.
  reset(); held = true; p = newP({ weapon: { id: 'axe' }, charging: true, chargeT: .2, stam: 1 });
  P.stepPlayerChargeInput(p, .1, false);
  assert.equal(calls.start[calls.start.length - 1], 'light'); assert.equal(p.charging, false); assert.equal(p.chargeT, 0); assert.equal(p.tapQueued, 0);
  assert.equal(calls.float[calls.float.length - 1], 'OUT OF BREATH'); assert.equal(calls.sparks[calls.sparks.length - 1], '#ff8f7a');
  // A full charge lasts 4 s, then fades; a held button cannot restart it until released.
  reset(); held = true; p = newP({ charging: true, chargeT: .74, chargeReadyT: 0 });
  for (let i = 0; i < 8; i++) P.stepPlayerChargeInput(p, .5, false);
  assert.equal(p.charging, false); assert.equal(p.chargeExpiredHold, true); assert.equal(p.chargeT, 0); assert.equal(p.tapQueued, 0);
  assert.equal(calls.float[calls.float.length - 1], 'CHARGE FADED'); assert.equal(calls.sparks[calls.sparks.length - 1], '#b9a98e');
  P.stepPlayerChargeInput(p, .5, false);
  assert.equal(p.charging, false, 'held button waits for a fresh press after fade'); assert.equal(p.chargeExpiredHold, true);
  held = false; P.stepPlayerChargeInput(p, .016, false);
  assert.equal(p.chargeExpiredHold, false); assert.equal(p.chargeHoldT, 0); assert.equal(p.chargeReadyT, 0);
  assert.equal(calls.start.length, 0);
  reset(); held = true; p = newP();
  P.stepPlayerChargeInput(p, .1, false); P.stepPlayerChargeInput(p, .1, false);
  assert.equal(p.charging, true, 'a new press charges again');
  // Stamina pause and regeneration, capped at max; no regen while charging.
  reset(); p = newP({ stam: 50, stamDelay: .35 });
  P.regenPlayerStamina(p, .2); assert.equal(p.stam, 50); assert.ok(Math.abs(p.stamDelay - .15) < 1e-9);
  P.regenPlayerStamina(p, .2); assert.equal(p.stamDelay, 0); assert.equal(p.stam, 50, 'the tick that ends the pause does not also heal');
  P.regenPlayerStamina(p, .2); assert.ok(Math.abs(p.stam - 54.8) < 1e-9);
  p.stam = 99; P.regenPlayerStamina(p, .5); assert.equal(p.stam, 100);
  p.stam = 10; p.charging = true; P.regenPlayerStamina(p, .5); assert.equal(p.stam, 10); assert.equal(p.stamDelay, 0);
  // Block: guard cancels a charge, drops on zero stamina and clears broken flag on release.
  reset(); p = newP({ charging: true, chargeT: .4, chargeHoldT: .2, chargeReadyT: 1, chargeExpiredHold: true, tapQueued: 2 });
  P.updatePlayerBlock(p, .1, true);
  assert.equal(p.blocking, true); assert.ok(Math.abs(p.blockT - .1) < 1e-9); assert.equal(p.charging, false); assert.equal(p.chargeT, 0); assert.equal(p.chargeHoldT, 0); assert.equal(p.chargeReadyT, 0); assert.equal(p.chargeExpiredHold, false); assert.equal(p.tapQueued, 0);
  p.blockBroken = true; P.updatePlayerBlock(p, .1, true); assert.equal(p.blocking, false); assert.equal(p.blockT, 0);
  P.updatePlayerBlock(p, .1, false); assert.equal(p.blockBroken, false);
  p.stam = 0; P.updatePlayerBlock(p, .1, true); assert.equal(p.blocking, false);
  // Attack life cycle: lunge, hit once, finish, buffered tap and held input.
  reset(); p = newP({ attack: { type: 1, t: 0, dur: .34, hitAt: .10, angle: 0, lunge: 12, slow: .48, lunged: false, hitDone: false } });
  const sd = Core.aimScreenDir(0);
  P.updatePlayer(p, .05);
  assert.equal(calls.melee.length, 0); assert.ok(Math.abs(p.x - (100 + sd.x * 12)) < 1e-9); assert.equal(p.attack.lunged, true);
  P.updatePlayer(p, .06);
  assert.equal(calls.melee.length, 1); assert.ok(Math.abs(p.x - (100 + sd.x * 12)) < 1e-9, 'hit does not lunge again');
  P.updatePlayer(p, .30);
  assert.equal(p.attack, null); assert.equal(p.lastAttackEnd, 5); assert.equal(p.queued, false); assert.equal(calls.start.length, 0);
  reset(); p = newP({ attack: { type: 1, t: .3, dur: .34, hitAt: .1, angle: 0, lunge: 12, slow: .48, lunged: true, hitDone: true }, tapQueued: 1, queued: true });
  P.updatePlayer(p, .1);
  assert.equal(p.attack, null); assert.equal(p.tapQueued, 0); assert.equal(calls.start[calls.start.length - 1], 'light');
  reset(); held = true; p = newP({ attack: { type: 2, t: .3, dur: .52, hitAt: .18, angle: 0, lunge: 18, slow: .24, lunged: true, hitDone: true }, tapQueued: 1 });
  P.updatePlayer(p, .3);
  assert.equal(p.attack, null); assert.equal(p.tapQueued, 0); assert.equal(calls.start.length, 0, 'buffered tap is dropped while held');
  // Timers, dead skip, remote aim/dash request, movement on ground, mud and ice.
  reset(); p = newP({ dead: true, deathT: 0 });
  P.updatePlayer(p, .1); assert.ok(Math.abs(p.hurtInvuln - .9) < 1e-9); assert.ok(Math.abs(p.deathT - .1) < 1e-9); assert.equal(calls.aim, 0);
  reset(); p = newP({ netIsRemote: true, netAim: 1.2, netDash: true });
  P.updatePlayer(p, .016); assert.equal(calls.aim, 1); assert.equal(calls.aimDash, 1); assert.equal(p.netDash, false);
  reset(); moveDir.x = 1; p = newP();
  P.updatePlayer(p, .1); assert.ok(Math.abs(p.x - 125.8) < 1e-9); assert.equal(p.moving, true); assert.equal(p.walkT, .1); assert.ok(Math.abs(p.faceAng) < 1e-9);
  reset(); moveDir.x = 1; inMudFlag = true; p = newP();
  P.updatePlayer(p, .1); assert.ok(Math.abs(p.x - (100 + 258 * .65 * .1)) < 1e-9);
  reset(); moveDir.x = 1; onIceFlag = true; p = newP();
  P.updatePlayer(p, .1); assert.ok(p.x > 100 && p.x < 100 + 258 * .1, 'ice accelerates toward speed'); assert.ok(p.slideX > 0); assert.equal(p.moving, true);
  // Slide decays on ground and is reported as moving above the threshold.
  reset(); p = newP({ slideX: 100 });
  P.updatePlayer(p, .01); assert.ok(p.slideX > 70 && p.slideX < 100); assert.equal(p.moving, true);
  p.slideX = 40; P.updatePlayer(p, .01); assert.equal(p.moving, false, 'a slide under the moving threshold is not a walk');
  p.slideX = 4; P.updatePlayer(p, .01); assert.equal(p.slideX, 0, 'small slide snaps to zero');
  // Dash motion moves at dash speed, spawns ghosts/dust and ends cleanly.
  reset(); p = newP({ dashT: .05, ghostT: 0, dashDir: { x: 1, y: 0 } });
  P.updatePlayer(p, .02);
  assert.ok(Math.abs(p.dashT - .03) < 1e-9); assert.ok(Math.abs(p.x - 117) < 1e-9); assert.equal(calls.ghost, 1); assert.equal(calls.dust, 1); assert.equal(p.moving, false);
  P.updatePlayer(p, .05);
  assert.equal(p.dashT, 0); assert.equal(calls.dust, 1 + 1 + 3, 'dash end adds one ghost dust and three landing dust puffs');
  // Attack speed/slow helper and input block gate.
  reset(); held = true; p = newP({ dashT: .1 });
  P.stepPlayerChargeInput(p, .2, false); assert.equal(p.charging, false, 'dash blocks charge input');
  p.dashT = 0; blockHeld = true; P.stepPlayerChargeInput(p, .2, true); assert.equal(p.charging, false, 'block blocks charge input');
});

test('boss state machine keeps intro, idle, cast, recover, rage phase, breath and dying timing', () => {
  const region = sliceBetween(game, 'function tickBossTimers(b, dt) {', '/* ------------------------------------------------------------\n   UPDATE');
  const calls = { erupt: 0, burst: 0, finish: 0, smoke: 0, shard: 0, dust: 0, breath: 0, rage: 0, idle: 0, choose: 0, ground: [], face: 0, dash: 0 };
  let nearest = { x: 200, y: 220 };
  const ctx = { FIGHTER_SCALE: 0.85,
    BOSS_ATTACK_MIN_GAP: 2.1, BOSS_SPAWN_T: 1.35, game: { shake: 0 },
    tuneNum: (k, d) => d,
    nearestAlive() { return nearest; },
    bd() { return 10; },
    rand(a, b) { return (a + b) / 2; },
    addGroundHit(...args) { calls.ground.push(args); },
    bossErupt() { calls.erupt++; },
    setBossFace() { calls.face++; },
    spawnDeathBurst() { calls.burst++; },
    finishBossDeath() { calls.finish++; },
    smokePuff() { calls.smoke++; }, shardBurst() { calls.shard++; }, spawnDust() { calls.dust++; },
    spawnBreathParticles() { calls.breath++; },
    stepPushVelocity() {}, bossArenaMargin() { return 58; },
    bossTfImmune(b) { return b.state !== 'dying' && (!!b.pendingRage || (b.phase === 2 && b.state === 'cast' && b.act === 'rage')); },
    startRage(b) { calls.rage++; b.pendingRage = false; b.state = 'cast'; },
    idleBoss() { calls.idle++; }, chooseBossAttack() { calls.choose++; },
    updateSkarnDash() { calls.dash++; }
  };
  vm.createContext(ctx);
  vm.runInContext(region + `\nglobalThis.__boss = { updateBoss, updateBossIntro, updateBossDying, updateBossBreath, tryStartPendingRage, updateBossCast, updateBossRecover, updateBossIdle, tickBossTimers };`, ctx);
  const B = ctx.__boss;
  const newB = (over) => Object.assign({
    key: 'skarn', x: 400, y: 500, state: 'idle', phase: 1, flashT: 0, attackGap: 2.1, sinceAttack: 0,
    sinceTeleport: 0, teleportCd: 0, introT: 0, dieT: 0, deathFx: 0, finisher: false, breathT: 0,
    pendingRage: false, castT: 0, castDur: .5, events: [], recover: .6, timer: 0, cd: .01, hp: 100, maxHp: 100,
    patterns: ['slam'], rage: ['slam', 'rocks'], attackCount: 0, forceAct: null, followUp: null, rageChain: 0,
    aura: '#ff0000', color: '#00ff00', pace: 1, act: null
  }, over || {});
  const reset = () => { for (const k of ['erupt', 'burst', 'finish', 'smoke', 'shard', 'dust', 'breath', 'rage', 'idle', 'choose', 'face', 'dash']) calls[k] = 0; calls.ground.length = 0; ctx.game.shake = 0; nearest = { x: 200, y: 220 }; };
  // Intro waits for its eruption moment and then enters idle.
  reset(); let b = newB({ state: 'intro', introT: -.1 });
  B.updateBoss(b, .2); assert.equal(calls.erupt, 1); assert.equal(b.state, 'intro'); assert.ok(Math.abs(b.introT - .1) < 1e-9); assert.equal(calls.face, 1);
  B.updateBoss(b, 1.3); assert.equal(b.state, 'idle'); assert.equal(b.cd, .25); assert.ok(b.introT >= 1.35); assert.equal(calls.erupt, 1);
  // Idle waits for cooldown and attack gap, moves, faces, then chooses an attack.
  reset(); b = newB({ state: 'idle', cd: .001, sinceAttack: 5 });
  B.updateBoss(b, .1); assert.equal(calls.idle, 1); assert.equal(calls.choose, 1); assert.equal(calls.face, 1);
  reset(); b = newB({ state: 'idle', cd: 0, sinceAttack: 0 });
  B.updateBoss(b, .1); assert.equal(calls.idle, 1); assert.equal(calls.choose, 0, 'attack gap blocks a new attack');
  assert.ok(Math.abs(b.sinceAttack - .1) < 1e-9);
  // Cast fires timed events once, recovers when cast ends, then recover state returns to idle.
  reset(); const fired = [];
  b = newB({ state: 'cast', castDur: .5, recover: .4, events: [{ t: .1, done: false, fn() { fired.push(1); } }, { t: .3, done: false, fn() { fired.push(2); } }] });
  B.updateBoss(b, .15); assert.equal(JSON.stringify(fired), '[1]'); assert.equal(b.state, 'cast'); assert.equal(b.castT, .15);
  B.updateBoss(b, .2); assert.equal(JSON.stringify(fired), '[1,2]'); assert.equal(b.state, 'cast'); assert.equal(b.castT, .35);
  B.updateBoss(b, .2); assert.equal(b.state, 'recover'); assert.equal(b.timer, .4); assert.equal(b.castT, .55);
  B.updateBoss(b, .2); assert.equal(b.state, 'recover'); assert.ok(Math.abs(b.timer - .2) < 1e-9);
  B.updateBoss(b, .3); assert.equal(b.state, 'idle'); assert.ok(Math.abs(b.cd - .38) < 1e-9); assert.equal(b.act, null);
  reset(); b = newB({ state: 'recover', timer: .05, phase: 1, act: 'slam', pace: 1 });
  B.updateBoss(b, .1); assert.equal(b.state, 'idle'); assert.equal(b.act, null); assert.ok(Math.abs(b.cd - .38) < 1e-9); assert.equal(calls.face, 1);
  // Follow-up attack and phase 2 rage burst on every second recovery.
  reset(); b = newB({ state: 'recover', timer: .01, followUp: 'rocks' });
  B.updateBoss(b, .05); assert.equal(b.forceAct, 'rocks'); assert.equal(b.followUp, null); assert.equal(b.cd, .04); assert.equal(calls.ground.length, 0);
  reset(); b = newB({ state: 'recover', timer: .01, phase: 2, rageChain: 0 });
  B.updateBoss(b, .05); assert.equal(b.rageChain, 1); assert.equal(calls.ground.length, 0); assert.equal(b.forceAct, null); assert.ok(Math.abs(b.cd - .18) < 1e-9);
  b.state = 'recover'; b.timer = .01; B.updateBoss(b, .05);
  assert.equal(b.rageChain, 2); assert.equal(calls.ground.length, 1);
  assert.equal(calls.ground[0][2], 58); assert.equal(calls.ground[0][3], .5); assert.equal(calls.ground[0][4], 10);
  assert.equal(calls.ground[0][5], '#ff0000'); assert.equal(calls.ground[0][6].fx, 'explosion');
  nearest = null; b.state = 'recover'; b.timer = .01; B.updateBoss(b, .05);
  assert.equal(b.rageChain, 3); assert.equal(calls.ground.length, 1, 'no target, no burst');
  // Pending rage starts at the gap only from idle/recover; other states ignore it.
  reset(); b = newB({ state: 'idle', pendingRage: true, sinceAttack: 2.1, cd: 99 });
  B.updateBoss(b, .05); assert.equal(calls.rage, 1); assert.equal(calls.idle, 0); assert.equal(b.pendingRage, false);
  reset(); b = newB({ state: 'idle', pendingRage: true, sinceAttack: 0, cd: 99 });
  B.updateBoss(b, .05); assert.equal(calls.rage, 0); assert.equal(calls.idle, 1);
  reset(); b = newB({ state: 'cast', pendingRage: true, sinceAttack: 5 });
  B.updateBoss(b, .05); assert.equal(calls.rage, 0, 'rage waits for cast to finish');
  // Breath particles, dash dispatch, unknown state and dying animation timing/anchoring.
  reset(); b = newB({ state: 'idle', breathT: .1, cd: 99 });
  B.updateBoss(b, .2); assert.equal(calls.breath, 1); assert.ok(Math.abs(b.breathT + .1) < 1e-9);
  reset(); b = newB({ state: 'dash' }); B.updateBoss(b, .1); assert.equal(calls.dash, 1);
  reset(); b = newB({ state: 'unknown' }); B.updateBoss(b, .1); assert.equal(calls.idle + calls.choose + calls.dash, 0);
  reset(); b = newB({ state: 'dying', dieT: 0, deathFx: 0 });
  B.updateBoss(b, .05); assert.equal(calls.burst, 1); assert.equal(b.finisher, false); assert.equal(b.x, 400); assert.equal(b.y, 500);
  B.updateBoss(b, 1.07); assert.equal(b.finisher, true); assert.equal(calls.smoke, 1); assert.equal(calls.shard, 1); assert.equal(calls.dust, 1); assert.equal(calls.finish, 0); assert.equal(ctx.game.shake, 26);
  assert.ok(Math.abs(b.dieT - 1.12) < 1e-9); assert.equal(b.x, 400); assert.equal(b.y, 500);
  B.updateBoss(b, .43); assert.equal(calls.finish, 1); assert.ok(b.dieT >= 1.55); assert.equal(b.x, 400); assert.equal(b.y, 500, 'dying boss never moves');
  B.updateBoss(b, .1); assert.equal(calls.smoke, 1, 'finisher effects fire once');
  // Timer tick bounds flash, attack gap, teleport recency and cooldown.
  reset(); b = newB({ flashT: .05, attackGap: 2, sinceAttack: 10, sinceTeleport: 0, teleportCd: .01 });
  B.updateBoss(b, .1); assert.equal(b.flashT, 0); assert.equal(b.sinceAttack, 2); assert.ok(Math.abs(b.sinceTeleport - .1) < 1e-9); assert.equal(b.teleportCd, 0);
});

test('enemy waves keep spawn order, hard-wave set, timers, melee/ranged states, separation and shots', () => {
  const region = sliceBetween(game, 'function stageEnemySpot(i) {', 'function updateStage(dt) {');
  const calls = { erupt: 0, melee: [], shot: 0, ground: [], fire: 0, burst: 0, created: [] };
  let nearest = { x: 200, y: 300 };
  const ctx = { FIGHTER_SCALE: 0.85,
    Core,
    clamp: Core.clamp,
    tuneNum: (k, d) => d,
    ENEMY_SPAWN_T: .55, GYS: .56, STAGE_FOE_SRC: { cat: 'enemies', key: 'stage', name: 'STAGE FOES', color: '#c65a3a' },
    ARENA: { cx: 640, cy: 462, rx: 560, ry: 224 },
    ENEMY_BASE: { melee: { r: 22 }, ranged: { r: 20 } },
    IB: { ENV: { stormstones: [] } },
    players: [{ x: 640, y: 600 }],
    game: { time: 0, roundIndex: 0, cycle: 1, stageWave: 0, stageTotal: 0, stageKilled: 0 },
    rand(a, b) { return (a + b) / 2; },
    createEnemy(kind, x, y, index, seed, wave) {
      calls.created.push({ kind, x, y, index, seed, wave });
      return { kind, x, y, setIndex: index, wave, r: 20, hp: 10, maxHp: 10, faceX: 1, state: 'idle', stateT: 0,
        windup: .4, recover: .6, spawnT: 0, staggerT: 0, walkT: 0, moving: false, flashT: 0, seed: .5, meleeR: 58,
        speed: 100, dmg: 9, rangeMin: 210, rangeMax: 360, projSpeed: 300, shotRange: 560, cd: 0, gapMul: 1,
        shotFx: 'spell_ice', shotY: 40, color: '#ff8a3d', dark: '#5a3a24' };
    },
    nearestAlive() { return nearest; },
    enemyErupt() { calls.erupt++; },
    stepPushVelocity() {},
    enemyStartMelee(e, tgt) { calls.melee.push(e); e.state = 'wind'; e.stateT = 0; e.moving = false; },
    enemyStartShot(e, tgt) { calls.shot++; e.state = 'wind'; e.stateT = 0; e.moving = false; },
    floorAim() { return 0; }, floorDist() { return 100; }, floorOffset() { return { x: 0, y: 0 }; },
    clampPointToArena(x, y) { return { x, y }; },
    addGroundHit(...args) { calls.ground.push(args); },
    emberBurst() { calls.burst++; }, clampObjToArena() {}
  };
  vm.createContext(ctx);
  vm.runInContext('var enemies = [], projectiles = [];\n' + region + `\nglobalThis.__enemy = { spawnStageEnemies, updateEnemies, updateEnemy, enemyStartMelee, enemyStartShot, enemyFireShot, get enemies() { return enemies; }, set enemies(v) { enemies = v; }, get projectiles() { return projectiles; } };`, ctx);
  const E = ctx.__enemy;
  // Wave 0 uses the normal stage set; hard wave 1 uses the same boss set with one extra foe.
  ctx.game.stageWave = 0; E.spawnStageEnemies(0, 0);
  assert.equal(ctx.game.stageWave, 0); assert.equal(ctx.game.stageTotal, 3); assert.equal(ctx.game.stageKilled, 0);
  assert.equal(E.enemies.length, 3); assert.deepEqual(Array.from(E.enemies, (e) => e.kind), ['ranged', 'melee', 'melee']);
  assert.deepEqual(Array.from(calls.created, (c) => c.index), [0, 0, 0]); assert.deepEqual(Array.from(calls.created, (c) => c.wave), [0, 0, 0]);
  assert.equal(calls.created.every((c) => Number.isInteger(c.x) || Number.isFinite(c.x)), true);
  assert.ok(Math.abs(E.enemies[0].spawnT) < 1e-9 && Math.abs(E.enemies[1].spawnT + .05) < 1e-9 && Math.abs(E.enemies[2].spawnT + .1) < 1e-9);
  calls.created.length = 0;
  E.spawnStageEnemies(0, 1);
  assert.equal(ctx.game.stageWave, 1); assert.equal(ctx.game.stageTotal, 4); assert.equal(E.enemies.length, 4);
  assert.deepEqual(Array.from(E.enemies, (e) => e.kind), ['ranged', 'melee', 'melee', 'melee']);
  assert.deepEqual(Array.from(calls.created, (c) => c.wave), [1, 1, 1, 1]); assert.deepEqual(Array.from(calls.created, (c) => c.index), [0, 0, 0, 0]);
  calls.created.length = 0;
  E.spawnStageEnemies(0, 2); assert.equal(ctx.game.stageWave, 2, 'wave index 2 is the final pre-boss wave');
  assert.equal(ctx.game.stageTotal, 5); assert.equal(E.enemies.length, 5);
  assert.deepEqual(Array.from(calls.created, (c) => c.wave), [2, 2, 2, 2, 2]);
  const base = (over) => Object.assign({ kind: 'melee', x: 100, y: 300, r: 20, faceX: 1, state: 'idle', stateT: 0, windup: .4, recover: .6,
    spawnT: 1, staggerT: 0, walkT: 0, moving: false, flashT: 0, seed: .5, meleeR: 58, speed: 100, dmg: 9,
    rangeMin: 210, rangeMax: 360, projSpeed: 300, shotRange: 560, cd: 0, gapMul: 1, shotFx: 'spell_ice', color: '#ff8a3d', dark: '#5a3a24', orbit: 1 }, over || {});
  // Spawn telegraph -> erupt once -> still spawns until ENEMY_SPAWN_T.
  let e = base({ spawnT: -.3, moving: true, flashT: .2, cd: .1, x: 600, y: 600 });
  E.enemies = [e]; nearest = { x: 200, y: 300 };
  E.updateEnemies(.1); assert.ok(Math.abs(e.spawnT + .2) < 1e-9); assert.equal(calls.erupt, 0); assert.equal(e.moving, false); assert.equal(e.flashT, .1); assert.equal(e.cd, 0);
  E.updateEnemies(.25); assert.ok(near(e.spawnT, .05)); assert.equal(calls.erupt, 1); assert.equal(e.stateT, 0);
  E.updateEnemies(.1); assert.equal(calls.erupt, 1, 'spawnT .15 is still below .55');
  E.updateEnemies(.5); assert.ok(near(e.spawnT, .65)); assert.equal(e.stateT, 0, 'the tick that finishes spawn still returns early');
  E.updateEnemy(e, .1); assert.ok(near(e.stateT, .1), 'next tick enters combat');
  // Stagger pauses timers and state time, then clears.
  e = base({ staggerT: .2, flashT: 1, stateT: 0 }); E.enemies = [e];
  E.updateEnemy(e, .1); assert.ok(Math.abs(e.staggerT - .1) < 1e-9); assert.equal(e.stateT, 0); assert.equal(e.moving, false);
  E.updateEnemy(e, .1); assert.equal(e.staggerT, 0); assert.equal(e.stateT, 0);
  E.updateEnemy(e, .1); assert.ok(Math.abs(e.stateT - .1) < 1e-9);
  // No target clears movement and skips steering/separation.
  nearest = null; e = base({ x: 100, y: 300 }); E.enemies = [e];
  E.updateEnemy(e, .1); assert.equal(e.moving, false); assert.equal(e.x, 100); assert.equal(e.y, 300);
  nearest = { x: 200, y: 300 };
  // Wind state: melee does not fire; ranged fires one projectile at windup and moves to recover.
  e = base({ state: 'wind', stateT: .35, windup: .4 }); E.enemies = [e]; E.projectiles.length = 0;
  E.updateEnemy(e, .1); assert.equal(e.state, 'recover'); assert.equal(e.stateT, 0); assert.equal(e.moving, false); assert.equal(E.projectiles.length, 0);
  e = base({ kind: 'ranged', state: 'wind', stateT: .35, windup: .4, x: 100, y: 300, dmg: 7, color: '#abc', dark: '#123', shotFx: 'spell_ice', projSpeed: 300 }); E.enemies = [e]; E.projectiles.length = 0; calls.burst = 0;
  E.updateEnemy(e, .1); assert.equal(e.state, 'recover'); assert.equal(E.projectiles.length, 1); assert.equal(calls.burst, 1);
  const pr = E.projectiles[0];
  assert.equal(pr.kind, 'ember'); assert.equal(pr.fx, 'spell_ice'); assert.equal(pr.x, 100); assert.equal(pr.y, 300); assert.equal(pr.ang, 0); assert.ok(Math.abs(pr.r - 9 * 0.85) < 1e-9); assert.equal(pr.damage, 7);
  assert.equal(pr.color, '#abc'); assert.equal(pr.dark, '#123'); assert.equal(pr.vx, 300); assert.equal(pr.vy, 0); assert.equal(pr.life, 4.2); assert.equal(pr.age, 0); assert.equal(pr.trail.length, 0);
  // Fire shot refuses safely without a target and keeps the old default colours.
  nearest = null; E.projectiles.length = 0; E.enemyFireShot(e); assert.equal(E.projectiles.length, 0);
  nearest = { x: 200, y: 300 }; e = base({ kind: 'ranged', state: 'wind', stateT: .35, windup: .4, shotFx: undefined, color: undefined, dark: undefined, dmg: 6 });
  E.enemies = [e]; E.updateEnemy(e, .1);
  assert.equal(E.projectiles[0].fx, 'spell_orb'); assert.equal(E.projectiles[0].color, '#ffd38a'); assert.equal(E.projectiles[0].dark, '#5a4028');
  // Recover counts down to idle.
  e = base({ state: 'recover', stateT: .5, recover: .6 }); E.enemies = [e];
  E.updateEnemy(e, .1); assert.equal(e.state, 'idle'); assert.equal(e.stateT, 0); assert.equal(e.moving, false);
  // Melee steering: approach at range, then start a melee wind-up in reach and turn to face.
  nearest = { x: 200, y: 300 }; e = base({ x: 100, y: 300, cd: .5 }); E.enemies = [e]; calls.melee.length = 0;
  E.updateEnemy(e, .1); assert.ok(e.x > 100, 'melee foe approaches a far target'); assert.equal(e.faceX, 1); assert.equal(e.moving, true); assert.ok(Math.abs(e.walkT - .1) < 1e-9); assert.equal(calls.melee.length, 0);
  nearest = { x: 40, y: 300 }; e = base({ x: 100, y: 300, cd: 0 }); E.enemies = [e]; calls.ground.length = 0;
  E.updateEnemy(e, .1); assert.equal(e.state, 'wind'); assert.equal(e.stateT, 0); assert.equal(e.faceX, -1); assert.equal(e.moving, false); assert.equal(calls.ground.length, 1, 'melee wind-up plants its floor hit');
  // Melee in very close range circles (radial stalk) instead of standing.
  nearest = { x: 140, y: 300 }; e = base({ x: 100, y: 300, cd: 1 }); E.enemies = [e];
  E.updateEnemy(e, .1); assert.ok(e.x !== 100 || e.y !== 300, 'close melee stalk moves'); assert.equal(e.moving, true);
  // Ranged steering: backpedal when too close, close in when far, circle inside the band, and start a shot.
  nearest = { x: 200, y: 300 }; e = base({ kind: 'ranged', x: 100, y: 300, cd: 1 }); E.enemies = [e]; calls.shot = 0;
  E.updateEnemy(e, .1); assert.ok(e.x < 100, 'crowded ranged foe backs away'); assert.equal(e.state, 'idle');
  nearest = { x: 700, y: 300 }; e = base({ kind: 'ranged', x: 100, y: 300, cd: 1 }); E.enemies = [e];
  E.updateEnemy(e, .1); assert.ok(e.x > 100, 'far ranged foe closes in');
  nearest = { x: 380, y: 300 }; e = base({ kind: 'ranged', x: 100, y: 300, cd: 1, orbit: 1 }); E.enemies = [e];
  E.updateEnemy(e, .1); assert.equal(e.y !== 300, true, 'ranged foe circles inside the band');
  nearest = { x: 200, y: 300 }; e = base({ kind: 'ranged', x: 100, y: 300, cd: 0 }); E.enemies = [e];
  E.updateEnemy(e, .1); assert.equal(e.state, 'wind'); assert.equal(e.stateT, 0); assert.equal(e.faceX, 1); assert.equal(e.moving, false);
  // Direct shot helpers set facing and cooldown, and only fire at a target.
  e = base({ x: 100, y: 300, gapMul: 2 }); E.enemyStartShot(e, { x: 40, y: 300 }); assert.equal(e.state, 'wind'); assert.equal(e.stateT, 0); assert.equal(e.moving, false); assert.equal(e.faceX, -1);
  assert.ok(Math.abs(e.cd - (.4 + .6 + .36 * 2)) < 1e-9);
  e = base({ x: 100, y: 300, gapMul: 2 }); E.enemyStartMelee(e, { x: 200, y: 300 }); assert.equal(e.state, 'wind'); assert.equal(e.faceX, 1); assert.equal(calls.ground.length >= 1, true);
  assert.ok(Math.abs(e.cd - (.4 + .6 + .28 * 2)) < 1e-9);
  // Separation pushes overlapping foes apart even when they are not steering.
  nearest = { x: 50, y: 300 };
  const e1 = base({ state: 'wind', stateT: 0, windup: 5, x: 100, y: 300, moving: false });
  const e2 = base({ state: 'wind', stateT: 0, windup: 5, x: 110, y: 300, moving: false });
  E.enemies = [e1, e2];
  E.updateEnemy(e1, .1);
  assert.ok(e1.x < 100, 'left foe is pushed left');
  E.enemies = [e1, e2]; E.updateEnemy(e2, .1);
  assert.ok(e2.x > 110, 'right foe is pushed right');
});

test('upgrade buying, co-op sync and refusals keep the same boon rules', () => {
  const region = sliceBetween(game, 'function guestPickUpgrade(lp, choice, i) {', '/* ------------------------------------------------------------\n   ROUND FLOW');
  const ctx = { FIGHTER_SCALE: 0.85,
    Core,
    game: { state: 'upgrade', roundIndex: 0, practice: null, upgradeChoices: [] },
    players: [], net: { mode: 'solo', conn: { open: true } }, save: { upgrades: [], highestBoss: 0 },
    upgradeEl: { hidden: false, classList: { added: [], add(c) { this.added.push(c); if (c === 'hidden') ctx.upgradeEl.hidden = true; } } },
    upgradeRenderKey: 'old-key',
    upgradeInputLocked() { return false; }, remapUpgradeChoiceFor: (p, id) => id, endUpgradeLock() {},
    events: [], rendered: 0, sent: [], sfx: [], snapshots: 0, saves: 0, starts: [],
    UPGRADE_BY_ID: { a: { id: 'a' }, b: { id: 'b' }, c: { id: 'c' } }, BOSS_COUNT: 10, Math,
    Sound: { sfx(n) { ctx.sfx.push(n); } },
    isGuest() { return ctx.net.mode === 'guest'; },
    sendGuest(msg) { ctx.sent.push(msg); },
    hostSendSnapshot() { ctx.snapshots++; },
    renderUpgradeScreen() { ctx.rendered++; },
    markBoonPicked(p, id) { ctx.events.push(['mark', id]); },
    applyUpgrade(p, id) { ctx.events.push(['apply', id]); (p.upgrades || (p.upgrades = [])).push(id); },
    writeSave() { ctx.saves++; },
    startRound(i, fromDeath) { ctx.starts.push([i, fromDeath]); ctx.game.state = 'playing'; },
    getLocalPlayer() { return ctx.players[0]; }
  };
  vm.createContext(ctx);
  vm.runInContext(region + `\nglobalThis.__up = { pickUpgrade, hostSetPick, hostCheckUpgradeDone, finishUpgradePhase, hostAutoPick };`, ctx);
  const U = ctx.__up;
  const reset = (over) => {
    ctx.events.length = 0; ctx.sent.length = 0; ctx.sfx.length = 0; ctx.starts.length = 0;
    ctx.rendered = 0; ctx.snapshots = 0; ctx.saves = 0;
    ctx.upgradeEl.hidden = false; ctx.upgradeEl.classList.added.length = 0; ctx.upgradeRenderKey = 'old-key';
    ctx.net = { mode: 'solo', conn: { open: true } };
    ctx.save = { upgrades: [], highestBoss: 0 };
    ctx.game = { state: 'upgrade', roundIndex: 0, practice: null, upgradeChoices: [] };
    Object.assign(ctx, over || {});
  };
  const player = (name, choices, pick) => ({ name, upgradeChoices: choices.slice(), upgradePick: pick || null, upgrades: [] });

  // Refusals: wrong state, missing/unknown choice, no local player, already picked.
  reset(); let lp = player('A', ['a', 'b', 'c']); ctx.players = [lp]; ctx.game.state = 'menu';
  U.pickUpgrade(0); assert.equal(lp.upgradePick, null); assert.equal(ctx.sfx.length, 0);
  ctx.game.state = 'upgrade';
  U.pickUpgrade(3); U.pickUpgrade(-1); assert.equal(lp.upgradePick, null); assert.equal(ctx.sfx.length, 0);
  ctx.players = []; U.pickUpgrade(0); assert.equal(ctx.sfx.length, 0, 'no local player: silent refusal');
  ctx.players = [player('A', ['a', 'b'], 'a')]; U.pickUpgrade(1); assert.equal(ctx.players[0].upgradePick, 'a'); assert.equal(ctx.sfx.length, 0);
  reset(); lp = player('A', ['a', 'b']); ctx.players = [lp]; lp.upgradePick = 'a'; U.pickUpgrade(1); assert.equal(lp.upgradePick, 'a'); assert.equal(ctx.sfx.length, 0, 'second pick refused');

  // Guest: refused while disconnected or with no connection; connected pick shows at once and asks the host.
  reset(); lp = player('A', ['a', 'b']); ctx.players = [lp]; ctx.net = { mode: 'guest', conn: null };
  U.pickUpgrade(0); assert.equal(lp.upgradePick, null); assert.equal(ctx.sent.length, 0); assert.equal(ctx.sfx.length, 1);
  ctx.net.conn = { open: false }; U.pickUpgrade(0); assert.equal(lp.upgradePick, null); assert.equal(ctx.sent.length, 0); assert.equal(ctx.sfx.length, 2);
  ctx.net.conn = { open: true }; U.pickUpgrade(1);
  assert.equal(lp.upgradePick, 'b'); assert.equal(ctx.rendered, 1); assert.equal(JSON.stringify(ctx.sent), JSON.stringify([{ t: 'pick', i: 1 }]));
  assert.equal(ctx.events.length, 0, 'guest never applies a boon itself'); assert.equal(ctx.starts.length, 0); assert.equal(ctx.saves, 0);

  // Solo host: pick marks, applies, stores in the saga, advances the round and starts the next fight.
  reset(); lp = player('A', ['a', 'b', 'c']); ctx.players = [lp]; ctx.game.roundIndex = 0;
  U.pickUpgrade(1);
  assert.equal(JSON.stringify(ctx.sfx), JSON.stringify(['boonPickup']));
  assert.equal(JSON.stringify(ctx.events), JSON.stringify([['mark', 'b'], ['mark', 'b'], ['apply', 'b']]));
  assert.equal(JSON.stringify(ctx.save.upgrades), JSON.stringify(['b'])); assert.equal(ctx.save.highestBoss, 1); assert.equal(ctx.saves, 1);
  assert.equal(ctx.upgradeRenderKey, ''); assert.equal(ctx.upgradeEl.hidden, true); assert.equal(JSON.stringify(ctx.upgradeEl.classList.added), JSON.stringify(['hidden']));
  assert.equal(ctx.game.upgradeChoices.length, 0); assert.equal(ctx.game.roundIndex, 1); assert.equal(ctx.game.state, 'playing');
  assert.equal(JSON.stringify(ctx.starts), JSON.stringify([[1, true]])); assert.equal(lp.upgradePick, null); assert.equal(lp.upgradeChoices, null);
  assert.equal(ctx.rendered, 0); assert.equal(ctx.snapshots, 0);

  // Solo practice: boon applies for the fight but never stacks into the saved saga.
  reset(); lp = player('A', ['a', 'b', 'c']); ctx.players = [lp]; ctx.game.roundIndex = 4; ctx.game.practice = 0; ctx.save = { upgrades: ['old'], highestBoss: 3 };
  U.pickUpgrade(2);
  assert.equal(JSON.stringify(ctx.events.filter((e) => e[0] === 'apply')), JSON.stringify([['apply', 'c']]));
  assert.equal(JSON.stringify(ctx.save.upgrades), JSON.stringify(['old'])); assert.equal(ctx.save.highestBoss, 3); assert.equal(ctx.saves, 0);
  assert.equal(ctx.game.roundIndex, 5); assert.equal(JSON.stringify(ctx.starts), JSON.stringify([[5, true]]));

  // Co-op host: a pick waits for the others, renders and snapshots; the last pick applies every boon without touching the solo save.
  reset(); let lp1 = player('A', ['a', 'b', 'c']), lp2 = player('B', ['a', 'b', 'c']); ctx.players = [lp1, lp2]; ctx.net = { mode: 'host', conn: null }; ctx.save = { upgrades: ['old'], highestBoss: 5 };
  U.pickUpgrade(0);
  assert.equal(lp1.upgradePick, 'a'); assert.equal(lp2.upgradePick, null); assert.equal(ctx.rendered, 1); assert.equal(ctx.snapshots, 1); assert.equal(ctx.starts.length, 0);
  assert.equal(ctx.game.state, 'upgrade');
  const eventsAfterFirst = ctx.events.length;
  U.pickUpgrade(1); assert.equal(lp1.upgradePick, 'a'); assert.equal(ctx.events.length, eventsAfterFirst, 'already picked: no second event');
  U.hostSetPick(lp2, 2);
  assert.equal(lp2.upgradePick, null, 'finish clears picks'); assert.equal(ctx.game.state, 'playing'); assert.equal(ctx.game.roundIndex, 1);
  assert.equal(lp1.upgrades[0], 'a'); assert.equal(lp2.upgrades[0], 'c');
  assert.equal(JSON.stringify(ctx.save.upgrades), JSON.stringify(['old'])); assert.equal(ctx.save.highestBoss, 5); assert.equal(ctx.saves, 0);
  assert.equal(JSON.stringify(ctx.starts), JSON.stringify([[1, true]])); assert.equal(ctx.snapshots, 1);

  // hostSetPick refusals: guest mode, wrong state, missing player/choice, or an existing pick.
  reset(); lp = player('A', ['a', 'b']); ctx.players = [lp]; ctx.net = { mode: 'guest', conn: null };
  U.hostSetPick(lp, 0); assert.equal(lp.upgradePick, null); assert.equal(ctx.events.length, 0);
  reset(); lp = player('A', ['a', 'b']); ctx.players = [lp]; ctx.net = { mode: 'host', conn: null }; ctx.game.state = 'playing';
  U.hostSetPick(lp, 0); assert.equal(lp.upgradePick, null); assert.equal(ctx.events.length, 0);
  ctx.game.state = 'upgrade'; ctx.players = []; U.hostSetPick(null, 0); U.hostSetPick(lp, 5); U.hostSetPick(lp, -1);
  ctx.players = [lp]; U.hostSetPick(player('X', []), 0); U.hostSetPick(player('X', ['a']), 5); assert.equal(ctx.rendered, 0); assert.equal(ctx.snapshots, 0); assert.equal(ctx.events.length, 0);
  lp.upgradePick = 'b'; U.hostSetPick(lp, 0); assert.equal(lp.upgradePick, 'b'); assert.equal(ctx.events.length, 0);

  // hostCheckUpgradeDone is false outside the upgrade screen and waits for every player.
  reset(); lp = player('A', ['a']); const lp2b = player('B', ['b']); ctx.players = [lp, lp2b]; ctx.net = { mode: 'host', conn: null };
  assert.equal(U.hostCheckUpgradeDone(), false);
  lp.upgradePick = 'a'; assert.equal(U.hostCheckUpgradeDone(), false);
  lp2b.upgradePick = 'b'; ctx.game.state = 'playing'; assert.equal(U.hostCheckUpgradeDone(), false);

  // Auto-pick fills every missing choice on a host, then finishes the phase; no-op elsewhere.
  reset(); lp = player('A', []); ctx.players = [lp]; U.hostAutoPick(); assert.equal(ctx.starts.length, 0, 'no choices: no finish');
  ctx.players = [player('A', ['a', 'b', 'c'])]; ctx.net = { mode: 'guest', conn: null }; U.hostAutoPick(); assert.equal(ctx.starts.length, 0);
  reset(); lp1 = player('A', ['a', 'b', 'c']); lp2 = player('B', ['a', 'b', 'c'], 'b'); ctx.players = [lp1, lp2]; ctx.net = { mode: 'host', conn: null }; ctx.save = { upgrades: ['old'], highestBoss: 5 };
  U.hostAutoPick();
  assert.equal(ctx.game.state, 'playing'); assert.equal(ctx.game.roundIndex, 1); assert.equal(JSON.stringify(ctx.starts), JSON.stringify([[1, true]]));
  const applied = ctx.events.filter((e) => e[0] === 'apply').map((e) => e[1]);
  assert.equal(applied.length, 2); assert.ok(['a', 'b', 'c'].includes(applied[0])); assert.equal(applied[1], 'b');
  assert.equal(JSON.stringify(ctx.save.upgrades), JSON.stringify(['old'])); assert.equal(ctx.saves, 0); assert.equal(ctx.sfx.length, 0);
});

test('keyboard repeat and playing action guards keep their preventDefault rules', () => {
  const region = sliceBetween(game, 'function isDashKey(code) {', 'function handlePlayingKey(e) {');
  const calls = { dash: 0, pause: 0 };
  let guest = false;
  const ctx = { FIGHTER_SCALE: 0.85,
    game: { state: 'playing' },
    isGuest() { return guest; },
    isPauseKey(code) { return code === 'KeyP' || code === 'Escape'; },
    tryDash() { calls.dash++; },
    togglePause() { calls.pause++; }
  };
  vm.createContext(ctx);
  vm.runInContext(region + `\nglobalThis.__keys = { isDashKey, isArrowKey, isAttackKey, handlePlayingRepeat, tryHandlePlayingAction };`, ctx);
  const K = ctx.__keys;
  const ev = (code) => ({ code, prevented: 0, preventDefault() { this.prevented++; } });
  // Repeated Space and arrow keys suppress page scroll; Shift and attack repeats do not.
  let e = ev('Space'); K.handlePlayingRepeat(e); assert.equal(e.prevented, 1);
  e = ev('ArrowLeft'); K.handlePlayingRepeat(e); assert.equal(e.prevented, 1);
  for (const code of ['ShiftLeft', 'ShiftRight', 'KeyJ', 'KeyK', 'KeyD']) {
    e = ev(code); K.handlePlayingRepeat(e); assert.equal(e.prevented, 0, code + ' repeat must not be swallowed');
  }
  assert.equal(K.isDashKey('Space') && K.isDashKey('ShiftLeft') && K.isDashKey('ShiftRight'), true);
  assert.equal(K.isDashKey('KeyD'), false);
  assert.equal(K.isArrowKey('ArrowUp') && K.isArrowKey('ArrowDown') && K.isArrowKey('ArrowLeft') && K.isArrowKey('ArrowRight'), true);
  assert.equal(K.isArrowKey('KeyA'), false);
  assert.equal(K.isAttackKey('KeyJ') && K.isAttackKey('KeyK') && !K.isAttackKey('KeyL'), true);
  // Playing action guard: dash keys consume Space/Shift, pause keys consume P/Escape.
  e = ev('Space'); assert.equal(K.tryHandlePlayingAction(e), true); assert.equal(e.prevented, 1); assert.equal(calls.dash, 1);
  e = ev('ShiftRight'); assert.equal(K.tryHandlePlayingAction(e), true); assert.equal(calls.dash, 2);
  e = ev('KeyP'); assert.equal(K.tryHandlePlayingAction(e), true); assert.equal(calls.pause, 1); assert.equal(e.prevented, 1);
  guest = true; e = ev('Escape'); assert.equal(K.tryHandlePlayingAction(e), true); assert.equal(calls.pause, 2, 'guest can open its local pause while playing');
  ctx.game.state = 'paused'; e = ev('Escape'); assert.equal(K.tryHandlePlayingAction(e), true); assert.equal(calls.pause, 2, 'guest cannot toggle the host run from paused');
  guest = false; e = ev('Escape'); assert.equal(K.tryHandlePlayingAction(e), true); assert.equal(calls.pause, 3);
  e = ev('KeyJ'); assert.equal(K.tryHandlePlayingAction(e), false); assert.equal(e.prevented, 0);
});
