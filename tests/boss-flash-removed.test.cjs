'use strict';

// Boss hit flash removal: bosses keep damage numbers, hit sparks, screen shake,
// hit-stop and the health bar, but never draw a bright white/yellow flash on hit
// in phase 1 or phase 2. Regular foes keep their own hit flash.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const game = read('js/game.js');
const art = read('js/art.js');
const enemyart = read('js/enemyart.js');
const sprites = read('js/sprites.js');

function functionSource(name, src) {
  const text = src || game;
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(text);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = text.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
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
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, Math, __code: [] }, extra || {});
  for (const name of names) ctx.__code.push(functionSource(name));
  vm.createContext(ctx);
  vm.runInContext(ctx.__code.join('\n'), ctx);
  return ctx;
}

test('boss hit flash overlay is gone from art and does not touch boss aura, transform, intro or death effects', () => {
  assert.equal(/drawBossFlash|FLASH_COLS|flashColAt|flashAlphaAt/.test(art), false, 'no flash helper or light colours remain');
  assert.equal(/\[255,\s*246,\s*224\]|\[255,\s*176,\s*96\]|\[255,\s*120,\s*50\]/.test(art), false, 'no flash colour stops remain');
  const drawBoss = functionSource('drawBoss', art);
  assert.doesNotMatch(drawBoss, /drawBossFlash|flashT/, 'drawBoss never draws a hit flash');
  for (const keep of ['drawBossAura(c, b, t)', 'drawBossShadow(c, b)', 'drawBossSpawnFx(c, b, t)', 'drawBossTransformBack(c, b, t)', 'drawBossBody(c, b, t)', 'drawBossTransformFront(c, b, t)', 'drawBossImmuneLabel(c, b, t)']) {
    assert.ok(drawBoss.includes(keep), 'drawBoss keeps ' + keep);
  }
  for (const keep of ['drawBossAura', 'drawBossTransformBack', 'drawBossTransformFront', 'drawBossSpawnFx', 'drawBossImmuneLabel']) {
    assert.ok(functionSource(keep, art).length > 20, keep + ' still exists');
  }
});

test('boss flash timer and dead boss flash fields are removed; regular enemy and player flashes remain', () => {
  assert.equal(/bossHitFlash/.test(game), false, 'bossHitFlash helper removed');
  assert.doesNotMatch(game, /\bb\.flashT\b/, 'no boss flash timer reads or writes remain');
  assert.doesNotMatch(game, /\bflashR\b|\bflashY\b/, 'boss flash radius and height fields removed');
  const snap = functionSource('snapBoss', game);
  assert.doesNotMatch(snap, /\bfl\b/, 'boss snapshot carries no flash timer');
  const apply = functionSource('applySnapshotBossFields', game);
  assert.doesNotMatch(apply, /flashT|\bsb\.fl\b/, 'guest boss sync ignores flash timer');
  const makeBoss = functionSource('makeBoss', game);
  assert.doesNotMatch(makeBoss, /flashT/, 'new bosses have no flash timer');
  const tick = functionSource('tickBossTimers', game);
  assert.doesNotMatch(tick, /flashT/, 'boss timer tick does not decrement a flash timer');
  // Regular stage foes and players keep their own hit flash.
  assert.match(game, /\be\.flashT\b/, 'enemy flash timer still exists');
  assert.match(enemyart, /if \(e\.flashT > 0\.02\)/);
  assert.match(sprites, /if \(p\.flashT > 0\.03\)/);
});

test('boss hits still apply damage numbers, sparks, blood, screen shake and hit feedback without a flash timer', () => {
  const calls = { struck: 0, numbers: 0, callouts: 0, lifesteal: 0, elem: 0, knock: 0, kill: 0, phase: 0, score: 0, dealt: 0 };
  const env = {
    game: { shake: 0 },
    bossBlockedByTransform: () => false,
    meleeSynergyFlags: () => ({ grind: false, second: false, storm: false, tide: false }),
    bossCritModifiers: (rolled) => rolled,
    rollMeleeCrit: (d) => ({ dmg: d, crit: false }),
    bossBaneDamage: (d) => d,
    winterCritBonus: () => 0,
    elementHitMul: () => 1,
    bossTransformDamage: (b, d) => d,
    scoreMeleeHit: () => { calls.score++; return 100; },
    recordPlayerDamage: (p, d) => { calls.dealt += d; },
    meleeBossShake: () => 5,
    bossStrikeFx: () => { calls.struck++; },
    bossStrikeNumbers: () => { calls.numbers++; },
    meleeHitCallouts: () => { calls.callouts++; },
    meleeLifestealAndCombo: () => { calls.lifesteal++; },
    applyElementalOnHit: () => { calls.elem++; },
    applyMeleeKnockback: () => { calls.knock++; },
    killBoss: () => { calls.kill++; },
    checkPhase: () => { calls.phase++; }
  };
  const s = loadFns(['hitBossWithMelee'], env);
  const b = { x: 100, y: 100, hp: 500, maxHp: 500, state: 'idle', phase: 1, radius: 60 };
  const p = { x: 100, y: 180, stats: {}, hp: 100 };
  s.hitBossWithMelee(p, b, { damage: 40, charge: 0 }, {}, false);
  assert.equal(b.hp, 460, 'damage lands');
  assert.equal(env.game.shake, 5, 'screen shake still runs');
  assert.equal(calls.struck, 1, 'hit sparks/blood/fx still run');
  assert.equal(calls.numbers, 1, 'damage numbers still run');
  assert.equal(calls.callouts, 1);
  assert.equal(calls.lifesteal, 1);
  assert.equal(calls.elem, 1);
  assert.equal(calls.knock, 1);
  assert.equal(calls.phase, 1);
  assert.equal(calls.kill, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(b, 'flashT'), false, 'hit adds no boss flash timer');

  // Phase-2 hit runs the same feedback and still sets no flash timer.
  const b2 = { x: 100, y: 100, hp: 250, maxHp: 500, state: 'idle', phase: 2, radius: 60 };
  s.hitBossWithMelee(p, b2, { damage: 40, charge: 0 }, {}, false);
  assert.equal(b2.hp, 210);
  assert.equal(calls.struck, 2, 'phase-2 hit sparks still run');
  assert.equal(calls.numbers, 2, 'phase-2 damage numbers still run');
  assert.equal(Object.prototype.hasOwnProperty.call(b2, 'flashT'), false, 'phase-2 hit adds no boss flash timer');

  // The feedback helpers themselves still call sparks, blood, floating text and shake-sized FX.
  const fx = functionSource('bossStrikeFx', game);
  assert.match(fx, /hitSparks\(/, 'hit sparks');
  assert.match(fx, /spawnBlood\(/, 'hit blood');
  assert.match(fx, /fx\('hit'/, 'hit FX');
  const nums = functionSource('bossStrikeNumbers', game);
  assert.match(nums, /addFloating\(/, 'damage and tag numbers');
  const passive = functionSource('passiveBossVisual', game);
  assert.match(passive, /addFloating\(/, 'passive boss damage numbers');
  assert.match(passive, /passiveHitFx\(/, 'passive boss hit sparks');
});
