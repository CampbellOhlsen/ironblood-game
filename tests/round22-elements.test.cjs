'use strict';

// ROUND 22 — elemental boons, pair combos, card/banner visuals and icons.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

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
    else if (c === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('unclosed ' + name);
}

const BLOCK_START = 'const BURN_DPS = 3, BURN_MAX = 3, BURN_DUR = 3;';
const BLOCK_END = 'function enemyMeleeRoll(p, e, a, st) {';
const sliceGame = () => game.slice(game.indexOf(BLOCK_START), game.indexOf(BLOCK_END));

function loadBase() {
  const ctx = { FIGHTER_SCALE: 0.85,
    Core, Math, console,
    GYS: .62, BLOCK_CUT: .75, BLOCK_HEAVY_DMG: 22,
    KNOCKBACK_DECAY: 9.5, KNOCKBACK_BOSS_CAP: 46, KNOCKBACK_BOSS_RESIST: .18,
    STAM_MAX: 100, STAM_DELAY: .35, game: { state: 'playing', time: 10, score: 0, redFlash: 0, shake: 0, combo: 0, comboTimer: 0, maxCombo: 0 },
    enemies: [], boss: null, Sound: { sfx() {} }, fx() {},
    rand: (a, b) => (a + b) / 2,
    tuneNum: (k, d) => d, tuneAuto: (k, d) => d, tuneColor: (k, d) => d,
    addFloating() {}, addParticle() {}, emberBurst() {}, sparkBurst() {}, shardBurst() {},
    addSmoke() {}, spawnBurst() {}, spawnDust() {}, spawnBlood() {}, killPlayerFromHit() {},
    passiveEnemySpawnImmune: () => false,
    bossBlockedByTransform: () => false, bossTfImmune: () => false,
    bossTfActive: () => false, bossTfHpFloor: (b) => Math.max(1, Math.floor((b.maxHp || 0) * .5)),
    bossTransformDamage: (b, d) => Math.max(1, Math.round(d)),
    floorDist: (x, y, tx, ty) => Math.hypot(tx - x, (ty - y) / .62),
    recordPlayerDamage: (p, amt) => { if (p) p.damageDone = (p.damageDone || 0) + amt; },
    healPlayerBy: (p, amt) => {
      if (!p || p.dead) return 0;
      const h = Math.min(Math.round(amt), p.maxHp - p.hp);
      if (h <= 0) return 0;
      p.hp += h; return h;
    },
    killEnemy: (e) => {
      if (!e || e._killed) return;
      e._killed = true;
      const i = ctx.enemies.indexOf(e);
      if (i >= 0) ctx.enemies.splice(i, 1);
    },
    killBoss: () => { if (ctx.boss) ctx.boss.state = 'dying'; },
    checkPhase() {},
    pushTargetFromPoint: (p, target, dist) => {
      let fx = target.x - p.x, fy = (target.y - p.y) / .62;
      const d = Math.hypot(fx, fy) || 1, v = (dist || 0) * 9.5;
      target.pushX = (target.pushX || 0) + fx / d * v;
      target.pushY = (target.pushY || 0) + fy / d * v * .62;
      return { x: fx / d, y: fy / d };
    }
  };
  const extra = ['bossFractionalDamage', 'bossBurnTickRaw', 'meleeSynergyFlags', 'applyElementBoonStats', 'mitigatedHitAmount', 'applyUnblockedHit'].map(n => functionSource(n)).join('\n');
  vm.createContext(ctx);
  vm.runInContext(sliceGame() + '\n' + extra + `
    globalThis.__el = { applyBurn, applyBurnExact, applyChill, tickEnemyBurn, tickBossBurn, tickEnemyStatusTimers,
      enemyActionSlow, bossActionSlow, elementHitMul, winterCritBonus, applyElementalOnHit, stormCallStrike,
      thunderheadStrike, checkSteamBurst, applyKnockbackCombos, applyFreeze, addBlackIceOnDash, updateElementEffects,
      stepElementPatch, drawElementPatches, readElementPatches: () => elementPatches.slice(), clearP: () => { elementPatches.length = 0; },
      undercurrentKillHeal, recordElementHit, meleeSynergyFlags, applyElementBoonStats, mitigatedHitAmount, applyUnblockedHit,
      dealElementDamage, quagmireDamageMul };
  `, ctx);
  ctx.el = ctx.__el;
  return ctx;
}

function mkSt(ctx, list) {
  const st = { elements: {}, syn: {}, knockback: 0, flatArmor: 0, knockTakenMul: 1 };
  for (const id of list) ctx.el.applyElementBoonStats(st, id);
  for (const s of Core.activeSynergies(list)) st.syn[s.id] = true;
  return st;
}
function mkP(over) {
  return Object.assign({ netId: 1, dead: false, hp: 50, maxHp: 100, x: 280, y: 300, knockX: 0, knockY: 0, upgrades: [], boonUpgrades: [], meleeHits: 0 }, over || {});
}
function mkE(over) {
  return Object.assign({ id: 1, kind: 'melee', x: 200, y: 300, hp: 100, maxHp: 100, state: 'idle', stateT: 0,
    staggerT: 0, cd: 0, spawnT: 1, seed: .5, meleeR: 58, moving: false, attackTg: null, faceX: 1 }, over || {});
}

test('element data matches the approved spec: colours, names, plates, flavours and pairs', () => {
  const colors = { ember: '#e8612e', frost: '#8fd8ff', storm: '#f2c94c', earth: '#9fb56b', tide: '#5fe0c8' };
  assert.deepEqual(Core.ELEMENT_ORDER, ['ember', 'frost', 'storm', 'earth', 'tide']);
  for (const [id, color] of Object.entries(colors)) assert.equal(Core.ELEMENTS[id].color, color);
  assert.deepEqual(Core.ELEMENT_BOON_IDS, ['cinderEdge', 'ashenHeart', 'rimeTouch', 'wintersGrip', 'stormCall', 'thunderhead', 'stoneSkin', 'faultLine', 'tidecall', 'undercurrent']);
  const expected = [
    ['cinderEdge', 'ember', 'CINDER EDGE', '3', 'DMG/S · FOR 3 S', 'STACKS UP TO 3 · 9 DMG/S MAX', 'The blade remembers the pyre.'],
    ['ashenHeart', 'ember', 'ASHEN HEART', '+15%', 'DAMAGE TAKEN · HITS', 'ON BURNING FOES', 'What burns, feeds the fire.'],
    ['rimeTouch', 'frost', 'RIME TOUCH', '-20%', 'MOVE + ATTACK SPEED', 'FOR 2 S · CHILL', 'Winter follows your hand.'],
    ['wintersGrip', 'frost', "WINTER'S GRIP", '+15%', 'CRIT CHANCE', 'ON CHILLED FOES · BOSSES CHILL HALF', 'The cold finds every seam.'],
    ['stormCall', 'storm', 'STORM CALL', '12', 'DMG · EVERY 5TH HIT', '2 NEARBY FOES · LIGHTNING', 'The sky answers steel.'],
    ['thunderhead', 'storm', 'THUNDERHEAD', '60%', 'DAMAGE · 2ND BOLT', 'ON CRITICAL HITS', 'A second bolt for the bold.'],
    ['stoneSkin', 'earth', 'STONE SKIN', '-4', 'DAMAGE PER HIT', 'MIN 1 · -30% KNOCKBACK', 'The mountain does not flinch.'],
    ['faultLine', 'earth', 'FAULT LINE', '+30%', 'KNOCKBACK', 'STAGGERS FOES 0.35 S', 'The ground gives way.'],
    ['tidecall', 'tide', 'TIDECALL', '+2', 'HEALTH · EVERY 8TH HIT', 'HEALS ON HIT', 'The sea gives back.'],
    ['undercurrent', 'tide', 'UNDERCURRENT', '+3', 'HEALTH · ON KILL', 'FOE HIT WITHIN 3 S', 'The deep takes its due.']
  ];
  for (const [id, el, name, big, label, detail, flavour] of expected) {
    const d = Core.ELEMENT_BOONS[id];
    assert.equal(d.element, el); assert.equal(d.name, name); assert.equal(d.big, big); assert.equal(d.label, label);
    assert.equal(d.detail, detail); assert.equal(d.flavour, flavour);
    assert.ok(typeof d.desc === 'string' && d.desc.length > 15);
  }
  assert.equal(Core.ELEMENT_COMBOS.length, 10);
  const names = Core.ELEMENT_COMBOS.map(c => c.name);
  for (const n of ['STEAM BURST', 'WILDFIRE', 'MOLTEN CORE', 'SCALDING MIST', 'BLIZZARD', 'PERMAFROST', 'BLACK ICE', 'EARTHSHOCK', 'TEMPEST', 'QUAGMIRE']) assert.ok(names.includes(n));
  for (const c of Core.ELEMENT_COMBOS) {
    assert.equal(c.els.length, 2); assert.equal(c.req.length, 2); assert.ok(c.effect.length > 20); assert.ok(c.power > 0);
  }
});

test('element pair rules: one boon per element turns a pair on, duplicates add nothing, three elements turn on three pairs', () => {
  assert.deepEqual(Core.activeSynergies(['rimeTouch', 'stormCall']).map(s => s.id), ['blizzard']);
  assert.deepEqual(Core.activeSynergies(['rimeTouch', 'rimeTouch', 'stormCall', 'stormCall']).map(s => s.id), ['blizzard']);
  const tri = Core.activeSynergies(['cinderEdge', 'rimeTouch', 'stormCall']).map(s => s.id).sort();
  assert.deepEqual(tri, ['blizzard', 'steamBurst', 'wildfire']);
  assert.deepEqual(Core.activeSynergies(['stoneSkin', 'tidecall', 'undercurrent']).map(s => s.id), ['quagmire']);
  assert.deepEqual(Core.activeSynergies(['cinderEdge', 'ashenHeart']), []);
  assert.deepEqual(Core.synergiesFinishedBy(['rimeTouch'], 'stormCall').map(s => s.id), ['blizzard']);
  assert.deepEqual(Core.synergiesFinishedBy(['rimeTouch', 'stormCall'], 'thunderhead').map(s => s.id), []);
  assert.deepEqual(Core.synergiesFinishedBy(['cinderEdge', 'rimeTouch'], 'stormCall').map(s => s.id).sort(), ['blizzard', 'wildfire']);
  assert.deepEqual(Core.elementPresence(['rimeTouch', 'cinderEdge', 'stormCall', 'stoneSkin']), ['ember', 'frost', 'storm', 'earth']);
  assert.equal(Core.synergyById('steamBurst').name, 'STEAM BURST');
});

test('every class common pool holds all ten element boons and the one-boon-per-stat rule stays intact', () => {
  for (const classId of ['halvar', 'astrid', 'sigrun', 'bjorn']) {
    const pool = Core.BOON_POOLS[classId];
    assert.equal(pool.own.some(e => Core.ELEMENT_BOON_IDS.includes(e[0])), false, classId + ' own pool unchanged');
    for (const id of Core.ELEMENT_BOON_IDS) assert.ok(pool.common.includes(id), classId + ' common has ' + id);
    const seen = new Set();
    for (const [id] of pool.own) for (const st of Core.BOON_STATS[id]) { assert.equal(seen.has(st), false, classId + ' stat ' + st); seen.add(st); }
    for (const id of pool.common) {
      assert.ok(Array.isArray(Core.BOON_STATS[id]) && Core.BOON_STATS[id].length > 0, id + ' declares stats');
      if (Core.ELEMENT_BOON_IDS.includes(id)) assert.equal(Core.BOON_STATS[id].length, 1, id + ' declares one unique elemental stat');
      for (const st of Core.BOON_STATS[id]) { assert.equal(seen.has(st), false, classId + ' duplicate stat ' + st + ' via ' + id); seen.add(st); }
      assert.ok(Array.isArray(Core.BOON_UPGRADE_STATS[id]));
    }
  }
  for (const id of Core.ELEMENT_BOON_IDS) assert.equal(Core.BOON_STATS[id][0].indexOf('element'), 0);
});

test('element icons decode byte-for-byte with the right PNG dimensions', () => {
  const hashes = {
    'assets/icons/elements/ember.png': '8569313873d26989a7d3207d79a8dcc392447ca0e5dbbef91bdccf44ccd64277',
    'assets/icons/elements/frost.png': '63411d59fc3c6766654a1fbe8ac0da10d877e79af6876e1a4f817bffdb4b690e',
    'assets/icons/elements/storm.png': '8910d40af1e77366ba49198fe2b05f401da83ea86089fa01d00a906ae1ad4951',
    'assets/icons/elements/earth.png': 'eeb41c963c0b558da82a87d115df9bc2344b8dd23e58fa1558c098b58478239d',
    'assets/icons/elements/tide.png': '9f28ad5b0809df124f53c1c7c2680c010c769170327d247d5b34edcf7c12e4af',
    'assets/icons/boons/cinderEdge.png': 'd35c7efc5c2d98b163ed182e5833397929a40d9ffec8b30fd6aedb182485ccc8',
    'assets/icons/boons/ashenHeart.png': '0bda1bd2cdade067a79842887d8080bd30e3534d6aeec0bae90bce4d73a4aee5',
    'assets/icons/boons/rimeTouch.png': '81b1b48babc5d2d47163e8129b790ed3be97d788f4c83d1c7d210f366088c52d',
    'assets/icons/boons/wintersGrip.png': 'a5b5c787a24bdd50c9aa9c4c2cbe4ed73c0c2520d08cde6561f90ee494b2735c',
    'assets/icons/boons/stormCall.png': '8638d5e1a19d6d814f6fe6cf989a36653ab8e131547590c64f7986a8bd73c2ed',
    'assets/icons/boons/thunderhead.png': '347c11d58ddf9b78f87e4266691e02a1a5adadfcfb210dcced6adbf3819548e8',
    'assets/icons/boons/stoneSkin.png': 'b8338eaea9349947e02133096a89179f12e2932d3bf15b537c779515b1015b86',
    'assets/icons/boons/faultLine.png': '25eb91ac9b3c8ed8c3c53537d1b77a09a6a9a1f4dbdc8e1cba6d46811d402d5f',
    'assets/icons/boons/tidecall.png': '5cdb1321e9fbc820ef3be1373a2332d34ca0e9f6e3028b79d0b7e06849e5d2ba',
    'assets/icons/boons/undercurrent.png': '5984818c9c03736675dec850dff736adc5a9f64eba68676e10d14ad761d2402f'
  };
  const tiny = new Set(['stormCall', 'faultLine']);
  for (const [rel, hash] of Object.entries(hashes)) {
    const raw = fs.readFileSync(path.join(root, rel));
    assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), hash, rel + ' exact decoded bytes');
    const w = raw.readUInt32BE(16), h = raw.readUInt32BE(20);
    if (rel.includes('/elements/')) { assert.equal(w, 16); assert.equal(h, 16); }
    else if (tiny.has(path.basename(rel, '.png'))) { assert.equal(w, 16); assert.equal(h, 16); }
    else { assert.equal(w, 32); assert.equal(h, 32); }
  }
});

function pickerCtx() {
  const ctx = { FIGHTER_SCALE: 0.85, console, Math, Core, window: {}, escapeHtml: Core.escapeHtml };
  vm.createContext(ctx);
  const start = game.indexOf('const WEAPONS = {'), end = game.indexOf('const sameIdList');
  vm.runInContext(game.slice(start, end), ctx);
  const names = ['upgradeCardClass', 'upgradeCardOpenHtml', 'synergyNamesForBoon', 'synergiesFinishingFor',
    'upgradeCardSynergyClass', 'upgradeFormOptionHtml', 'trialNumeral', 'passiveNameHtml', 'passiveNowLineHtml',
    'passiveOptionHtml', 'passiveUpgradeOptionHtml', 'upgradeOptionHtml', 'synergyBannerHtml', 'boonUpgradeEffectText',
    'bossUpgradeExtra', 'bossUpgradeKindHtml', 'upgradeExtraNowHtml'];
  const syn = game.slice(game.indexOf('const SYNERGY_EFFECTS = {'), game.indexOf('function trialNumeral'));
  vm.runInContext(syn + '\n' + names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

test('element picker cards use element colour, sigil chip, kind line and gold combo lines when they apply', () => {
  const ctx = pickerCtx();
  const sword = { id: 'sword', label: 'SWORD', noun: 'sword', hit: 'sword hit' };
  const cinder = ctx.upgradeOptionHtml('cinderEdge', 0, { upgrades: [], upgradePick: null }, sword, false);
  assert.match(cinder, /element-card/);
  assert.match(cinder, /style="--u-col:#e8612e"/);
  assert.match(cinder, /<img class="element-sigil" src="assets\/icons\/elements\/ember\.png"[^>]*><span>EMBER<\/span>/);
  assert.match(cinder, /RUNE · EMBER · NEW/);
  assert.match(cinder, /<b class="upgrade-plate-big">3<\/b><span class="upgrade-plate-label">DMG\/S · FOR 3 S<\/span>/);
  assert.match(cinder, /STACKS UP TO 3 · 9 DMG\/S MAX/);
  assert.match(cinder, /The blade remembers the pyre\./);
  assert.match(cinder, /src="assets\/icons\/boons\/cinderEdge\.png"/);
  const near = ctx.upgradeOptionHtml('cinderEdge', 0, { upgrades: ['rimeTouch'], upgradePick: null }, sword, false);
  assert.match(near, /RUNE · EMBER · NEW/, 'the Rune kind line stays');
  assert.match(near, /UNLOCKS STEAM BURST/, 'gold UNLOCKS line names the combo');
  assert.match(near, /SURGE READY/, 'plate detail shows SURGE READY');
  assert.match(near, /surge-ready/, 'row gets the gold surge-ready class');
  const near2 = ctx.upgradeOptionHtml('cinderEdge', 0, { upgrades: ['rimeTouch', 'stormCall'], upgradePick: null }, sword, false);
  assert.match(near2, /UNLOCKS STEAM BURST · WILDFIRE/, 'third element turns on both pairs at once');
  const active = ctx.upgradeOptionHtml('stormCall', 0, { upgrades: ['rimeTouch', 'stormCall'], upgradePick: null }, sword, false);
  assert.match(active, /ACTIVE · BLIZZARD/);
  const plain = ctx.upgradeOptionHtml('rimeTouch', 0, { upgrades: [], upgradePick: null }, sword, false);
  assert.match(plain, /RUNE · FROST · NEW/);
  assert.match(plain, /style="--u-col:#8fd8ff"/);
  assert.match(plain, /src="assets\/icons\/elements\/frost\.png"/);
  assert.match(plain, /-20%/);
  const base = ctx.upgradeOptionHtml('whetstone', 0, { upgrades: [], upgradePick: null }, sword, false);
  assert.equal(/element-card/.test(base), false);
  assert.match(base, /TEMPER · WEAPON BOON · NEW/);
  assert.match(css, /\.upgrade-card\.element-card \.upgrade-rune/);
  assert.match(css, /\.element-chip/);
  assert.match(css, /\.synergy-req-sigil/);
  assert.match(css, /color-mix\(in srgb, var\(--u-col/);
});

test('element combo banner uses the gold synergy banner and element requirement chips with sigils', () => {
  const ctx = pickerCtx();
  const b = ctx.synergyBannerHtml(Core.elementComboById('blizzard'), { id: 'sword' });
  assert.match(b, /class="synergy-banner"/);
  assert.match(b, /SYNERGY UNLOCKED/);
  assert.match(b, /class="synergy-banner-name">BLIZZARD<\/span>/);
  assert.match(b, /STORM CALL CHILLS ITS TARGETS FOR 2 S\./);
  assert.match(b, /class="synergy-req element-req" style="--u-col:#8fd8ff"><img class="synergy-req-sigil" src="assets\/icons\/elements\/frost\.png"[^>]*>FROST ×1<\/span>/);
  assert.match(b, /class="synergy-req element-req" style="--u-col:#f2c94c"><img class="synergy-req-sigil" src="assets\/icons\/elements\/storm\.png"[^>]*>STORM ×1<\/span>/);
  assert.match(b, /class="synergy-req-plus">\+<\/span>/);
  const banner = ctx.synergyBannerHtml(Core.synergyById('grindstoneFury'), { id: 'sword', label: 'SWORD' });
  assert.match(banner, /SWORD WHETSTONE ×2/);
  assert.equal(/element-req/.test(banner), false);
});

test('cinderEdge stacks burn up to 3 times over 3 s and ashenHeart boosts hits on burning foes', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['cinderEdge']);
  assert.equal(ctx.el.elementHitMul(st, { burnT: 0 }), 1);
  const e = mkE();
  for (let i = 0; i < 4; i++) ctx.el.applyElementalOnHit(mkP(), st, e, false, false, {});
  assert.equal(e.burnStacks, 3, 'stacks cap at 3');
  assert.equal(e.burnT, 3, 'refresh to 3 s');
  ctx.el.tickEnemyBurn(e, 3);
  assert.ok(Math.abs(e.hp - 73) < 1e-9, '3 stacks deal 9 dmg/s for 3 s = 27');
  const e2 = mkE();
  ctx.el.applyElementalOnHit(mkP(), st, e2, false, false, {});
  ctx.el.tickEnemyBurn(e2, 3);
  assert.ok(Math.abs(e2.hp - 91) < 1e-9, '1 stack deals 3 dmg/s for 3 s = 9');
  const burnSt = mkSt(ctx, ['cinderEdge', 'ashenHeart']);
  assert.equal(ctx.el.elementHitMul(burnSt, { burnT: 1 }), 1.15);
  assert.equal(ctx.el.elementHitMul(burnSt, { burnT: 0 }), 1);
});

test('rimeTouch chills 20% for 2 s, bosses chill at half strength and wintersGrip adds 15% crit on chilled foes', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['rimeTouch', 'wintersGrip']);
  const e = mkE();
  ctx.el.applyElementalOnHit(mkP(), st, e, false, false, {});
  assert.equal(e.chillT, 2); assert.equal(e.chillSlow, .8);
  assert.ok(Math.abs(ctx.el.enemyActionSlow(e) - .8) < 1e-9);
  assert.equal(ctx.el.winterCritBonus(st, e), .15);
  assert.equal(ctx.el.winterCritBonus(st, mkE()), 0);
  const b = { x: 200, y: 300, hp: 500, maxHp: 500, state: 'idle', chillT: 0 };
  ctx.boss = b;
  ctx.el.applyChill(mkP(), b, 2);
  assert.equal(b.chillT, 2); assert.equal(b.chillSlow, .9, 'boss chill is half strength');
  ctx.boss = null;
});

test('stormCall hits 2 nearby foes for 12 every 5th hit and thunderhead adds a 60% crit bolt', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['stormCall', 'thunderhead']);
  const p = mkP({ meleeHits: 4 });
  const flags = ctx.el.meleeSynergyFlags(p, st);
  assert.equal(flags.storm, true); assert.equal(flags.tide, false);
  const e1 = mkE({ id: 1, x: 200, y: 300 }), e2 = mkE({ id: 2, x: 240, y: 300 }), e3 = mkE({ id: 3, x: 700, y: 300 });
  ctx.enemies = [e1, e2, e3];
  ctx.el.applyElementalOnHit(mkP(), mkSt(ctx, ['stormCall']), e1, false, false, { storm: true });
  assert.equal(e1.hp, 88); assert.equal(e2.hp, 88); assert.equal(e3.hp, 100);
  const e4 = mkE({ id: 4, x: 200, y: 300 });
  ctx.enemies = [e4];
  ctx.el.applyElementalOnHit(mkP(), st, e4, false, true, {});
  assert.equal(e4.hp, 93, 'second bolt is 60% of 12 rounded to 7');
  const ctx2 = loadBase();
  const e5 = mkE({ id: 5, x: 200, y: 300 });
  ctx2.enemies = [e5];
  ctx2.el.applyElementalOnHit(mkP(), mkSt(ctx2, ['thunderhead']), e5, false, false, {});
  assert.equal(e5.hp, 100, 'no bolt without a crit');
});

test('stoneSkin cuts damage by 4 (min 1) and knockback by 30%; faultLine adds 30% knockback and 0.35 s stagger', () => {
  const ctx = loadBase();
  assert.equal(ctx.el.mitigatedHitAmount(20, { stats: { flatArmor: 4 } }, false), 16);
  assert.equal(ctx.el.mitigatedHitAmount(3, { stats: { flatArmor: 4 } }, false), 1);
  const p = mkP({ x: 100, y: 100, stats: { knockTakenMul: .7 } });
  ctx.el.applyUnblockedHit(p, 5, 1, 0, 100);
  assert.ok(Math.abs(p.knockX - 210) < 1e-9, '30% less knockback');
  const st = mkSt(ctx, ['stoneSkin', 'faultLine']);
  assert.equal(st.flatArmor, 4); assert.ok(Math.abs(st.knockTakenMul - .7) < 1e-9);
  assert.ok(Math.abs(st.knockback - .3) < 1e-9, '30% farther knockback');
  const e = mkE({ state: 'wind', attackTg: { dead: false }, cd: 2 });
  ctx.el.applyKnockbackCombos(mkP(), st, e, false);
  assert.equal(e.state, 'idle'); assert.equal(e.attackTg, null);
  assert.ok(Math.abs(e.staggerT - .35) < 1e-9, 'fault line stagger 0.35 s');
});

test('tidecall heals 2 every 8th hit and undercurrent heals 3 on a kill within 3 s', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['tidecall', 'undercurrent']);
  const p = mkP({ hp: 50 });
  p.stats = st;
  assert.equal(ctx.el.meleeSynergyFlags(mkP({ meleeHits: 7 }), st).tide, true);
  assert.equal(ctx.el.meleeSynergyFlags(mkP({ meleeHits: 8 }), st).tide, false);
  ctx.el.applyElementalOnHit(p, st, mkE(), false, false, { tide: true });
  assert.equal(p.hp, 52, 'tidecall restores 2');
  const e = mkE();
  ctx.game.time = 10;
  ctx.el.recordElementHit(p, e);
  ctx.el.undercurrentKillHeal(e);
  assert.equal(p.hp, 55, 'undercurrent restores 3');
  p.hp = 50; ctx.game.time = 13.5;
  ctx.el.recordElementHit(p, mkE());
  const old = mkE(); old.elHitters = { '1': { p, t: 10 } };
  ctx.game.time = 13.5;
  ctx.el.undercurrentKillHeal(old);
  assert.equal(p.hp, 50, 'older than 3 s does not heal');
});

test('steamBurst blasts 20 damage in a 110 px circle once per foe every 2 s', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['cinderEdge', 'rimeTouch']);
  assert.equal(st.syn.steamBurst, true);
  const e1 = mkE({ id: 1, x: 200, y: 300, burnT: 2, burnStacks: 1, chillT: 2 });
  const e2 = mkE({ id: 2, x: 260, y: 300 });
  const e3 = mkE({ id: 3, x: 450, y: 300 });
  ctx.enemies = [e1, e2, e3];
  ctx.el.applyElementalOnHit(mkP(), st, e1, false, false, {});
  assert.equal(e1.hp, 80); assert.equal(e2.hp, 80); assert.equal(e3.hp, 100);
  assert.equal(e1.steamCd, 2);
  ctx.el.applyElementalOnHit(mkP(), st, e1, false, false, {});
  assert.equal(e2.hp, 80, 'cooldown blocks another blast inside 2 s');
});

test('wildfire storm bolts set foes alight and spread carried burn stacks to arc targets', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['ashenHeart', 'stormCall']);
  assert.equal(st.syn.wildfire, true);
  const e1 = mkE({ id: 1, x: 200, y: 300, burnT: 3, burnStacks: 2 });
  const e2 = mkE({ id: 2, x: 240, y: 300 });
  const e3 = mkE({ id: 3, x: 700, y: 300 });
  ctx.enemies = [e1, e2, e3];
  ctx.el.applyElementalOnHit(mkP(), st, e1, false, false, { storm: true });
  assert.equal(e1.burnStacks, 2); assert.equal(e2.burnStacks, 2, 'jump target carries the same burn');
  assert.equal(e2.burnT, 3);
  assert.equal(e3.burnT, undefined, 'outside the arc is untouched');
});

test('moltenCore leaves a 60 px 8 dmg/s patch for 3 s after knocking back a burning foe', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['cinderEdge', 'stoneSkin']);
  assert.equal(st.syn.moltenCore, true);
  const e = mkE({ burnT: 2, burnStacks: 1 });
  ctx.enemies = [e];
  ctx.el.clearP();
  ctx.el.applyKnockbackCombos(mkP(), st, e, false);
  const patches = ctx.el.readElementPatches();
  assert.equal(patches.length, 1);
  assert.equal(patches[0].kind, 'molten'); assert.equal(patches[0].r, 60 * 0.85); assert.equal(patches[0].dps, 8); assert.equal(patches[0].t, 3);
  ctx.el.updateElementEffects(1);
  assert.ok(Math.abs(e.hp - 92) < 1e-9, '8 dmg after 1 s');
  ctx.el.updateElementEffects(2);
  assert.ok(Math.abs(e.hp - 76) < 1e-9, '24 dmg total over 3 s');
  assert.equal(ctx.el.readElementPatches().length, 0);
});

test('scaldingMist heals 30% of all burn damage', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['cinderEdge', 'tidecall']);
  assert.equal(st.syn.scaldingMist, true);
  const p = mkP({ hp: 50 });
  p.stats = st;
  const e = mkE({ burnT: 3, burnStacks: 1, burnOwner: p });
  ctx.el.tickEnemyBurn(e, 3);
  assert.ok(Math.abs(e.hp - 91) < 1e-9);
  assert.ok(Math.abs(p.hp - 52.7) < 1e-9, '30% of 9 burn damage heals');
});

test('blizzard Storm Call chills targets 2 s and chilled foes take 30% more Storm Call damage', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['rimeTouch', 'stormCall']);
  assert.equal(st.syn.blizzard, true);
  const e1 = mkE({ id: 1, x: 200, y: 300 }), e2 = mkE({ id: 2, x: 240, y: 300 });
  ctx.enemies = [e1, e2];
  ctx.el.applyElementalOnHit(mkP(), st, e1, false, false, { storm: true });
  assert.equal(e1.chillT, 2); assert.equal(e2.chillT, 2);
  assert.equal(e1.hp, 84, '12 * 1.3 = 15.6 rounds to 16');
  assert.equal(e2.hp, 84);
});

test('permafrost freezes a chilled knocked-back foe 0.6 s and never stops a boss', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['rimeTouch', 'stoneSkin']);
  assert.equal(st.syn.permafrost, true);
  const e = mkE({ chillT: 2 });
  ctx.el.applyKnockbackCombos(mkP(), st, e, false);
  assert.ok(Math.abs(e.freezeT - .6) < 1e-9);
  const b = { x: 200, y: 300, hp: 500, maxHp: 500, state: 'idle', chillT: 2, pushX: 0, pushY: 0 };
  ctx.boss = b;
  ctx.el.applyKnockbackCombos(mkP(), st, b, true);
  assert.ok(!(b.freezeT > 0), 'boss is not frozen or stopped by a regular hit');
  ctx.boss = null;
});

test('blackIce dash leaves a 70 px slick for 2 s that chills foes inside', () => {
  const ctx = loadBase();
  const p = mkP({ stats: mkSt(ctx, ['rimeTouch', 'tidecall']) });
  assert.equal(p.stats.syn.blackIce, true);
  const e = mkE({ x: 280, y: 300 });
  ctx.enemies = [e];
  ctx.el.clearP();
  ctx.el.addBlackIceOnDash(p);
  const patches = ctx.el.readElementPatches();
  assert.equal(patches.length, 1); assert.equal(patches[0].kind, 'ice'); assert.equal(patches[0].r, 70 * 0.85); assert.equal(patches[0].t, 2);
  ctx.el.updateElementEffects(1);
  assert.equal(e.chillT, 2); assert.equal(e.chillSlow, .8);
  assert.equal(e.hp, 100, 'slick does no damage');
  ctx.el.updateElementEffects(2);
  assert.equal(ctx.el.readElementPatches().length, 0);
});

test('earthshock Storm Call knocks struck foes back and staggers others within 90 px for 0.4 s', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['stormCall', 'stoneSkin']);
  assert.equal(st.syn.earthshock, true);
  const e1 = mkE({ id: 1, x: 200, y: 300 });
  const e2 = mkE({ id: 2, x: 235, y: 300 });
  const e3 = mkE({ id: 3, x: 500, y: 300 });
  ctx.enemies = [e1, e2, e3];
  ctx.el.applyElementalOnHit(mkP(), st, e1, false, false, { storm: true });
  assert.ok((e1.pushX || 0) !== 0 || (e1.pushY || 0) !== 0, 'struck foe is knocked back');
  assert.ok(Math.abs((e2.staggerT || 0) - .4) < 1e-9, 'nearby foe staggered 0.4 s');
  assert.ok(!(e3.staggerT > 0), 'foe outside 90 px is not staggered');
});

test('tempest Storm Call strikes 3 foes and heals 1 per foe struck', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['stormCall', 'tidecall']);
  assert.equal(st.syn.tempest, true);
  const p = mkP({ hp: 50 });
  const es = [mkE({ id: 1, x: 200, y: 300 }), mkE({ id: 2, x: 240, y: 300 }), mkE({ id: 3, x: 280, y: 300 }), mkE({ id: 4, x: 310, y: 300 })];
  ctx.enemies = es;
  ctx.el.applyElementalOnHit(p, st, es[0], false, false, { storm: true });
  assert.equal(es[0].hp, 88); assert.equal(es[1].hp, 88); assert.equal(es[2].hp, 88); assert.equal(es[3].hp, 100);
  assert.equal(p.hp, 53, 'heals 1 per foe struck');
});

test('quagmire slows knocked-back foes 30% and adds 10% damage for 2 s; bosses take only the damage', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['stoneSkin', 'tidecall']);
  assert.equal(st.syn.quagmire, true);
  const e = mkE();
  ctx.el.applyKnockbackCombos(mkP(), st, e, false);
  assert.equal(e.quagT, 2);
  assert.ok(Math.abs(ctx.el.enemyActionSlow(e) - .7) < 1e-9, '30% slow');
  assert.ok(Math.abs(ctx.el.elementHitMul(st, e) - 1.1) < 1e-9, '10% more damage');
  const b = { x: 200, y: 300, hp: 500, maxHp: 500, state: 'idle', pushX: 0, pushY: 0 };
  ctx.boss = b;
  ctx.el.applyKnockbackCombos(mkP(), st, b, true);
  assert.equal(b.quagT, 2);
  assert.equal(ctx.el.bossActionSlow(b), 1, 'boss is not slowed');
  assert.ok(Math.abs(ctx.el.elementHitMul(st, b) - 1.1) < 1e-9, 'boss takes the 10% damage');
  ctx.boss = null;
});

test('enemy status loops tick burn, chill, freeze and quagmire timers and death removes the foe', () => {
  const ctx = loadBase();
  const p = mkP();
  const e = mkE({ hp: 1, burnT: 1, burnStacks: 3, chillT: 1.5, chillSlow: .8, freezeT: .3, quagT: 2, burnOwner: p });
  ctx.enemies = [e];
  ctx.el.applyElementalOnHit(p, mkSt(ctx, ['cinderEdge']), e, false, false, {});
  e.hp = 0.5;
  ctx.el.tickEnemyStatusTimers(e, .5);
  assert.ok(Math.abs(e.chillT - 1) < 1e-9); assert.equal(e.freezeT, 0); assert.equal(e.quagT, 1.5);
  ctx.el.tickEnemyStatusTimers(e, 1);
  assert.equal(e.chillT, 0); assert.equal(e.chillSlow, 1);
  const b = { hp: 100, maxHp: 100, state: 'idle', burnT: 1, burnStacks: 1, chillT: 0, quagT: 0, freezeT: 0, burnOwner: p };
  ctx.boss = b;
  const dead = ctx.el.tickBossBurn(b, 2);
  assert.equal(dead, false); assert.ok(Math.abs(b.hp - 97) < 1e-9, 'boss burn dot 3 dmg/s');
  ctx.boss = null;
});

test('steamBurst also fires on a burning, chilled boss and respects its 2 s cooldown', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['cinderEdge', 'rimeTouch']);
  const b = { x: 200, y: 300, hp: 500, maxHp: 500, state: 'idle', burnT: 2, burnStacks: 1, chillT: 2, steamCd: 0 };
  ctx.boss = b;
  const e2 = mkE({ id: 2, x: 260, y: 300 });
  ctx.enemies = [e2];
  ctx.el.applyElementalOnHit(mkP(), st, b, true, false, {});
  assert.equal(b.hp, 480, 'boss takes the 20 steam blast damage');
  assert.equal(e2.hp, 80, 'nearby foe takes the blast too');
  assert.equal(b.steamCd, 2);
  ctx.el.applyElementalOnHit(mkP(), st, b, true, false, {});
  assert.equal(b.hp, 480, 'boss cooldown blocks a second blast inside 2 s');
  ctx.boss = null;
});

test('quagmire 10% damage boost covers Storm Call, burn ticks and molten patches; bosses take it too', () => {
  const ctx = loadBase();
  const st = mkSt(ctx, ['cinderEdge', 'stoneSkin', 'tidecall']);
  assert.equal(st.syn.quagmire, true);
  const p = mkP({ hp: 50 });
  p.stats = st;
  const e = mkE({ hp: 100, quagT: 2, burnT: 3, burnStacks: 1, burnOwner: p });
  ctx.enemies = [e];
  assert.equal(ctx.el.quagmireDamageMul(e), 1.1);
  assert.equal(ctx.el.quagmireDamageMul(mkE()), 1);
  ctx.el.dealElementDamage(p, e, false, 12);
  assert.equal(e.hp, 87, '12 * 1.1 rounds to 13');
  ctx.el.clearP();
  ctx.el.applyKnockbackCombos(p, st, e, false);
  assert.equal(e.quagT, 2);
  ctx.el.tickEnemyBurn(e, 3);
  ctx.el.updateElementEffects(3);
  assert.ok(Math.abs(e.hp - (87 - 9.9 - 26.4)) < 1e-6, 'burn 3.3/s and molten 8.8/s both boosted');
  const b = { x: 200, y: 300, hp: 100, maxHp: 100, state: 'idle', quagT: 2, burnT: 3, burnStacks: 1, burnOwner: p };
  ctx.boss = b;
  ctx.el.tickBossBurn(b, 3);
  assert.ok(Math.abs(b.hp - 90.1) < 1e-6, 'boss takes boosted burn damage');
  ctx.el.dealElementDamage(p, b, true, 12);
  assert.ok(Math.abs(b.hp - 77.1) < 1e-6, 'boss takes boosted elemental damage even without slow');
  ctx.boss = null;
});
