'use strict';

// Audit round 5 regression tests: expiring burns drop their old owner/power,
// full-charge stagger is kept, Shield Wall skips spawning-immune foes and both
// Shield Wall and Windrider use Quagmire/Ashen Heart multipliers, Undercurrent
// heals on boss kills, slowed enemy windups stretch their ground markers,
// frozen/staggered bosses cancel pending markers, element patches clear at
// upgrade/boss starts, Settings consumes P on buttons, the touch joystick
// re-reads its rect after resize, and arena weather respects reduced motion.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const artSrc = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const apiDocs = fs.readFileSync(path.join(root, 'docs/API.md'), 'utf8');
const BS = String.fromCharCode(92);
const LF = String.fromCharCode(10);

function functionSource(name, src) {
  const text = src || source;
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(text);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = text.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
    if (line) { if (c === LF) line = false; continue; }
    if (block) { if (c === '*' && n === '/') { block = false; i++; } continue; }
    if (quote) {
      if (esc) esc = false;
      else if (c === BS) esc = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && n === '/') { line = true; i++; continue; }
    if (c === '/' && n === '*') { block = true; i++; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, Number, Math, String }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => functionSource(n)).join(LF), ctx);
  return ctx;
}

test('round 5: expired burn clears stale burnDps and burnOwner', () => {
  const healed = [], recorded = [];
  const ctx = loadFns(['tickEnemyBurn'], {
    BURN_MAX: 5, BURN_DPS: 3,
    quagmireDamageMul: () => 1,
    recordPlayerDamage: (p, n) => recorded.push([p, n]),
    scaldingMistHeal: (p, n) => healed.push([p, n]),
    burnTickFx() {}
  });
  const owner = { name: 'A' };
  const e = { hp: 100, burnT: .05, burnStacks: 1, burnDps: 4, burnOwner: owner };
  ctx.tickEnemyBurn(e, .1);
  assert.equal(e.burnT, 0);
  assert.equal(e.burnDps, 0, 'expired burn drops its old damage per second');
  assert.equal(e.burnOwner, null, 'expired burn drops its old owner');
  assert.equal(healed[0][0], owner, 'final tick still credits the old owner');

  const ctxB = loadFns(['bossBurnTickRaw', 'tickBossBurn'], {
    BURN_MAX: 5, BURN_DPS: 3,
    quagmireDamageMul: () => 1,
    bossTfImmune: () => false,
    bossFractionalDamage: (b, d) => d,
    recordPlayerDamage() {},
    scaldingMistHeal() {},
    burnTickFx() {},
    checkPhase() {}
  });
  const b = { hp: 100, burnT: .05, burnStacks: 1, burnDps: 4, burnOwner: owner };
  ctxB.tickBossBurn(b, .1);
  assert.equal(b.burnT, 0);
  assert.equal(b.burnDps, 0);
  assert.equal(b.burnOwner, null);
});

test('round 5: full-charge stagger is never shortened by Staggering Blow', () => {
  const ctx = loadFns(['applyEnemyStagger'], { addFloating() {}, rand: () => 0, Math: Object.assign(Object.create(Math), { random: () => 0 }) });
  const e = { hp: 50, state: 'wind', stateT: .2, cd: 1, staggerT: 0 };
  ctx.applyEnemyStagger(e, { stagger: 1 }, 2);
  assert.equal(e.staggerT, .7, 'full charge keeps its longer 0.7 s stagger');
  const e2 = { hp: 50, state: 'idle', stateT: 0, cd: 0, staggerT: .3 };
  ctx.applyEnemyStagger(e2, { stagger: 1 }, 0);
  assert.equal(e2.staggerT, .6, 'a shorter existing stagger is extended');
  const e3 = { hp: 50, state: 'idle', stateT: 0, cd: 0, staggerT: .9 };
  ctx.applyEnemyStagger(e3, { stagger: 1 }, 0);
  assert.equal(e3.staggerT, .9, 'a longer existing stagger is kept');
});

test('round 5: Shield Wall skips spawning-immune foes and uses element multipliers', () => {
  const enemies = [{ x: 10, y: 10, hp: 100, spawnT: 1 }, { x: 20, y: 10, hp: 100, spawnT: 0, burnT: 5 }];
  const floats = [], dmgLog = [];
  const ctx = loadFns(['nearestReflectEnemy', 'reflectEnemyHit'], {
    enemies, GYS: .62,
    spawnEnemyImmune: e => e.spawnT > 0,
    elementHitMul: (st, target) => (st && st.elements && st.elements.ashenHeart && target.burnT > 0 ? 1.15 : 1),
    addFloating() {}, recordPlayerDamage: (p, n) => dmgLog.push(n),
    killEnemy() {}
  });
  const pick = ctx.nearestReflectEnemy(0, 0);
  assert.equal(pick, enemies[1], 'spawning-immune foe is not reflected');
  const p = { stats: { elements: { ashenHeart: true } } };
  ctx.reflectEnemyHit(p, enemies[1], 15);
  assert.equal(enemies[1].hp, 83, '15 reflected damage becomes 17 on a burning foe with Ashen Heart');
  assert.equal(enemies[0].hp, 100);
});

test('round 5: Windrider dash damage uses Quagmire and Ashen Heart multipliers', () => {
  const enemies = [{ id: 1, x: 100, y: 100, hp: 100, quagSurgeT: 1 }];
  const recorded = [];
  const ctx = loadFns(['dashPassEnemies'], {
    enemies, GYS: .62,
    spawnEnemyImmune: () => false,
    elementHitMul: (st, target) => (target && target.quagSurgeT > 0 ? 1.15 : 1),
    recordPlayerDamage: (p, n) => recorded.push(n),
    addFloating() {}, killEnemy() {}
  });
  ctx.dashPassEnemies({ x: 100, y: 100, stats: { syn: { windrider: true } }, dashHitIds: {} }, 30);
  assert.equal(enemies[0].hp, 65, '30 dash damage becomes 35 on a Quagmire Surge target');
  assert.equal(recorded[0], 35);
});

test('round 5: Undercurrent heals on a boss kill within three seconds', () => {
  const healed = [];
  const p = { dead: false, stats: { elements: { undercurrent: true } } };
  const ctx = loadFns(['recordElementHit', 'undercurrentKillHeal'], {
    game: { time: 10 },
    hasEl: (st, id) => !!(st && st.elements && st.elements[id]),
    hasRuneUp: () => false,
    undercurrentHealAmount: () => 3,
    healPlayerBy: (pl, n, label) => healed.push([pl, n, label]),
    targetIsBoss: () => false
  });
  const boss = { hp: 0 };
  ctx.recordElementHit(p, boss);
  ctx.undercurrentKillHeal(boss);
  assert.equal(healed.length, 1);
  assert.equal(healed[0][1], 3, 'boss kill restores 3 health');
  assert.match(functionSource('killBoss'), /globalThis\.undercurrentKillHeal\?\.\(b\);/);
  assert.doesNotMatch(functionSource('recordElementHit'), /targetIsBoss\(target\)\) return/);
});

test('round 5: slowed enemies stretch their melee marker to the full windup', () => {
  const ctx = loadFns(['enemyStartMelee', 'syncEnemyAttackDelay'], {
    STAGE_FOE_SRC: { cat: 'enemies' },
    rand: () => .2,
    floorAim: () => 0, floorDist: () => 100, floorOffset: () => ({ x: 0, y: 0 }),
    clampPointToArena: (x, y) => ({ x, y }),
    addGroundHit: (x, y, r, delay) => ({ t: 0, r, delay, dead: false }),
    enemyActionSlow: e => (e.chillT > 0 ? (e.chillSlow || .8) : 1)
  });
  const e = { x: 0, y: 0, windup: .4, recover: .6, meleeR: 58, dmg: 5, chillT: 2, chillSlow: .8, state: 'idle', stateT: 0 };
  ctx.enemyStartMelee(e, { x: 100, y: 0 });
  assert.equal(e.state, 'wind');
  assert.ok(Math.abs(e.attackTg.delay - .5) < 1e-9, 'chilled windup marker lasts 0.4 / 0.8 = 0.5 s');
  e.attackTg.t = .1; e.stateT = .2;
  ctx.syncEnemyAttackDelay(e, { slow: .5 });
  assert.ok(Math.abs(e.attackTg.delay - .5) < 1e-9, 'marker follows remaining windup when slow changes mid-swing');
  assert.match(functionSource('updateEnemy'), /syncEnemyAttackDelay\(e, frame\)/);
});

test('round 5: bosses keep pending ground markers against freeze and stagger; death-only cancel helper stays', () => {
  const boss = { key: 'hrimgrim', freezeT: 0 };
  const telegraphs = [{ style: 'hrimgrim', dead: false }, { style: 'foe', dead: false }, { style: 'hrimgrim', dead: false }];
  const ctx = loadFns(['cancelBossTelegraphs'], { boss, telegraphs });
  ctx.cancelBossTelegraphs();
  assert.equal(telegraphs[0].dead, true);
  assert.equal(telegraphs[1].dead, false, 'stage foe and arena markers are untouched');
  assert.equal(telegraphs[2].dead, true);
  assert.doesNotMatch(functionSource('applyFreeze'), /cancelBossTelegraphs/, 'regular hits never cancel boss markers');
  assert.doesNotMatch(functionSource('staggerSurgeFoe'), /cancelBossTelegraphs/, 'surge stagger never cancels boss markers');
});

test('round 5: element patches clear when the upgrade picker or boss fight starts', () => {
  assert.match(functionSource('beginUpgradePhase'), /elementPatches = \[\];/);
  assert.match(functionSource('beginBossFight'), /elementPatches = \[\];/);
  assert.match(functionSource('updateElementEffects'), /if \(game\.state !== 'playing'\) \{ elementPatches\.length = 0; return; \}/);
});

test('round 5: Settings consumes P when a button or game-browser slider has focus', () => {
  const prevented = [];
  let tag = 'button';
  let closed = 0;
  const ctx = loadFns(['handleSettingsKey'], {
    settingsPanelOpen: () => true,
    closeSettingsPanel: () => { closed++; },
    activeKeyTag: () => tag,
    isPauseKey: code => code === 'KeyP' || code === 'Escape'
  });
  const ev = (code, key) => ({ code, key, preventDefault() { prevented.push(code); } });
  assert.equal(ctx.handleSettingsKey(ev('KeyP', 'p')), true, 'P is consumed while settings button has focus');
  assert.equal(prevented.length, 1);
  assert.equal(closed, 0, 'P does not close settings');
  assert.equal(ctx.handleSettingsKey(ev('Space', ' ')), false, 'Space still activates the focused button');
  assert.equal(prevented.length, 1);
  tag = 'input';
  assert.equal(ctx.handleSettingsKey(ev('KeyP', 'p')), true, 'P is consumed on a focused range slider');
  tag = 'body';
  assert.equal(ctx.handleSettingsKey(ev('KeyP', 'p')), true, 'P is consumed on the dialog body');
});

test('round 5: touch joystick re-reads its rect after a resize or rotation', () => {
  let rect = { left: 200, top: 100, width: 200, height: 100 };
  const joyState = {
    id: 7, baseX: 100, baseY: 100, r: 30,
    zone: { getBoundingClientRect: () => rect },
    knob: { style: {} }
  };
  const input = { touchMoveX: 0, touchMoveY: 0 };
  const ctx = loadFns(['joyMove'], { joyState, input });
  ctx.joyMove({ pointerId: 7, clientX: 380, clientY: 150 });
  assert.equal(joyState.baseX, 300, 'centre follows the moved zone');
  assert.equal(joyState.r, 32, 'radius follows the moved zone');
  assert.equal(input.touchMoveX, 1);
  assert.equal(input.touchMoveY, 0);
  assert.equal(joyState.knob.style.transform, 'translate(32px, 0px)');
});

test('round 5: arena weather and low-health pulse respect reduced motion, docs match the waves', () => {
  assert.match(artSrc, /const wt = opts\.reducedMotion \? 0 : t;/);
  assert.match(artSrc, /IB\.ArenaArt\.drawWeather\(c, arena, wt, opts\);/);
  assert.match(artSrc, /drawWeatherRain\(c, wt\);/);
  assert.match(artSrc, /const lowPulse = opts\.lowHp \? \(opts\.reducedMotion \? \.14 : \(\.14 \+ \.1 \* Math\.sin\(t \* 6\.5\)\)\) : 0;/);
  assert.match(functionSource('drawWeatherOverlay'), /weatherOpts\.reducedMotion = reducedMotion\(\);/);
  assert.match(readme, /rising to 15 by the late bosses \(6 \+ boss index, capped at 15\)/);
  assert.match(apiDocs, /wv: wave \(0 normal, 1 hard, 2 final\)/);
});
