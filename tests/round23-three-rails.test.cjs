'use strict';

// ROUND 23 — THREE RAILS: families, one-from-each offers, Art elemental hits,
// Combo Surges, the YOUR SAGA board and save/reload of Surge state.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const art = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const fxart = fs.readFileSync(path.join(root, 'js/fxart.js'), 'utf8');

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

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
  throw new Error('unclosed ' + name);
}

function loadBaseBlock() {
  const ctx = { console, Math, Core, window: {}, escapeHtml: Core.escapeHtml };
  vm.createContext(ctx);
  const start = game.indexOf('const WEAPONS = {');
  const end = game.indexOf('const sameIdList');
  assert.ok(start > 0 && end > start, 'boon block found');
  vm.runInContext(game.slice(start, end), ctx);
  const syn = game.slice(game.indexOf('const SYNERGY_EFFECTS = {'), game.indexOf('function trialNumeral'));
  vm.runInContext(syn, ctx);
  return ctx;
}

function pickerCtx() {
  const ctx = loadBaseBlock();
  ctx.game = { upgradeKind: 'wave' };
  ctx.TRIAL_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const names = [
    'upgradeCardClass', 'upgradeCardOpenHtml', 'synergyNamesForBoon', 'synergiesFinishingFor',
    'upgradeCardSynergyClass', 'upgradeFormOptionHtml', 'trialNumeral', 'passiveNameHtml', 'passiveNowLineHtml',
    'passiveOptionHtml', 'passiveUpgradeOptionHtml', 'upgradeOptionHtml', 'boonUpgradeEffectText',
    'bossUpgradeExtra', 'bossUpgradeKindHtml', 'upgradeExtraNowHtml'
  ];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  ctx.api = vm.runInContext('({ WEAPONS })', ctx);
  return ctx;
}

/* ---------------- three-family offers ---------------- */

test('three rails: every offer has one Temper, one Art of the owning class and one Rune; fallback uses a second Temper', () => {
  assert.equal(Core.BOON_FAMILIES.temper.name, 'TEMPER');
  assert.equal(Core.BOON_FAMILIES.temper.color, '#e3a55e');
  assert.equal(Core.BOON_FAMILIES.art.name, 'ART');
  assert.equal(Core.BOON_FAMILIES.rune.name, 'RUNE');
  assert.equal(Core.TEMPER_BOON_IDS.length, 16);
  assert.equal(Core.ART_STACK_CAP, 3);
  assert.equal(Core.TEMPER_STACK_CAP, 3);
  const classes = ['bjorn', 'astrid', 'halvar', 'sigrun'];
  for (const cls of classes) {
    const arts = Core.classArtIds(cls);
    assert.equal(arts.length, 2, cls + ' has two Arts');
    for (let seed = 1; seed <= 40; seed++) {
      const offer = Core.rollThreeRailsFor(cls, 3, lcg(seed), [], []);
      assert.equal(offer.length, 3, 'three rails per wave pick');
      assert.equal(Core.boonFamily(offer[0]), 'temper', 'row 1 is a Temper');
      assert.equal(Core.boonFamily(offer[1]), 'art', 'row 2 is an Art');
      assert.ok(arts.includes(offer[1]), 'row 2 belongs to the owning class');
      assert.equal(Core.boonFamily(offer[2]), 'rune', 'row 3 is a Rune');
      assert.notEqual(offer[0], offer[1], 'fallback Temper rows never repeat');
    }
  }
  // A class with no Art falls back to a second, different Temper in row 2.
  for (let seed = 1; seed <= 20; seed++) {
    const offer = Core.rollThreeRailsFor('nope', 3, lcg(seed), [], []);
    assert.equal(offer.length, 3);
    assert.equal(Core.boonFamily(offer[0]), 'temper');
    assert.equal(Core.boonFamily(offer[1]), 'temper', 'Art fallback is a Temper');
    assert.notEqual(offer[0], offer[1]);
    assert.equal(Core.boonFamily(offer[2]), 'rune');
  }
  // Temper rail prefers stacks below III.
  const halvarTempers = Core.classTemperIds('halvar');
  const almostMaxed = [];
  for (const id of halvarTempers.slice(0, -1)) almostMaxed.push(id, id, id);
  for (let seed = 1; seed <= 15; seed++) {
    const offer = Core.rollThreeRailsFor('halvar', 3, lcg(seed), [], almostMaxed);
    assert.equal(offer[0], halvarTempers[halvarTempers.length - 1], 'only the not-maxed Temper is offered');
  }
  // Rune rail prefers an unowned rune; once all 10 are owned, owned runes can stack up.
  const allButTidecall = Core.ELEMENT_BOON_IDS.filter(id => id !== 'tidecall');
  for (let seed = 1; seed <= 15; seed++) {
    assert.equal(Core.rollThreeRailsFor('halvar', 3, lcg(seed), [], allButTidecall)[2], 'tidecall', 'unowned rune first');
  }
  const seenRunes = new Set();
  for (let seed = 1; seed <= 60; seed++) seenRunes.add(Core.rollThreeRailsFor('halvar', 3, lcg(seed), [], Core.ELEMENT_BOON_IDS)[2]);
  assert.ok(seenRunes.size > 1, 'with all 10 owned, owned runes still appear as stack ups');
});

test('picker rows: family legend, family kind labels, RUNE-TOUCHED Art row and gold UNLOCKS / SURGE READY', () => {
  const ctx = pickerCtx();
  const sword = ctx.api.WEAPONS.sword;
  const legend = ctx.familyLegendHtml({ upgrades: [] });
  assert.match(legend, /family-legend-temper[^>]*>TEMPER</);
  assert.match(legend, /family-legend-art[^>]*>ART</);
  assert.match(legend, /family-legend-rune[^>]*>RUNE</);
  assert.match(legend, /ONE OF EACH · PICK ONE/);
  ctx.game.upgradeKind = 'boss';
  assert.match(ctx.familyLegendHtml({ upgrades: [] }), /BOSS REWARD · GOLD UPGRADES/);

  const lp = { classId: 'halvar', upgrades: ['whirlingSteel', 'cinderEdge', 'rimeTouch'], upgradePick: null };
  const artRow = ctx.upgradeOptionHtml('whirlingSteel', 1, lp, sword, false);
  assert.match(artRow, /class="upgrade-card passive-card family-art[^"]*rune-touched/);
  assert.match(artRow, /ART · DAMAGE ZONE · STACK 2 OF 3/);
  assert.match(artRow, /RUNE-TOUCHED/);
  assert.match(artRow, /rune-touch-chip[^>]*><img[^>]*ember\.png[^>]*><span>EMBER</);
  assert.match(artRow, /rune-touch-chip[^>]*><img[^>]*frost\.png[^>]*><span>FROST</);
  const temperRow = ctx.upgradeOptionHtml('whetstone', 0, { upgrades: [], upgradePick: null }, sword, false);
  assert.match(temperRow, /TEMPER · WEAPON BOON · NEW/);
  assert.match(temperRow, /style="--u-col:#e3a55e"/);
  const runeRow = ctx.upgradeOptionHtml('stormCall', 2, { upgrades: ['rimeTouch', 'cinderEdge'], upgradePick: null }, sword, false);
  assert.match(runeRow, /RUNE · STORM · NEW/);
  assert.match(runeRow, /UNLOCKS WILDFIRE · BLIZZARD/);
  assert.match(runeRow, /SURGE READY/);
  assert.match(runeRow, /class="upgrade-card family-rune[^"]*surge-ready/);
});

/* ---------------- Art hits count for elements, not Temper Bonds ---------------- */

function artHitCtx() {
  const calls = [];
  const ctx = {
    console, Math, Core, calls, game: { time: 10 }, BURN_DUR: 3,
    recordElementHit: (p, t) => calls.push(['record', t]),
    applyBurn: (p, t, a, d) => calls.push(['burn', t, a, d]),
    applyChill: (p, t, d) => calls.push(['chill', t, d]),
    checkSteamBurst: () => calls.push(['steam']),
    stormCallStrike: (p, st, t) => calls.push(['storm', t]),
    thunderheadStrike: (p, st, t) => calls.push(['thunderhead', t]),
    healPlayerBy: (p, amt, src) => calls.push(['heal', amt, src]),
    hasEl: (st, id) => !!(st.elements && st.elements[id]),
    hasRuneUp: () => false
  };
  vm.createContext(ctx);
  const names = ['artElementalHit', 'applyElementalOnHit', 'elementalStatusOnHit', 'rimeChillDur', 'tideHealOnHit', 'stormOnHit', 'thunderheadOnCrit'];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

test('Art hits count as hits for every elemental on-hit effect and combo, including every 5th Storm Call and every 8th Tidecall', () => {
  const ctx = artHitCtx();
  const target = { hp: 100 };
  const p = { elemHits: 0, meleeHits: 0, stats: { elements: { cinderEdge: true, rimeTouch: true, stormCall: true, tidecall: true, thunderhead: true } } };
  for (let i = 0; i < 8; i++) ctx.artElementalHit(p, target, false);
  assert.equal(p.elemHits, 8, 'Art hits advance the elemental hit counter');
  assert.equal(p.meleeHits, 0, 'Art hits do not touch the Temper melee counter');
  const count = type => ctx.calls.filter(c => c[0] === type).length;
  assert.equal(count('record'), 8, 'all four element runes see every Art hit');
  assert.equal(count('burn'), 8, 'Cinder Edge burns on every Art hit');
  assert.equal(count('chill'), 8, 'Rime Touch chills on every Art hit');
  assert.equal(count('steam'), 8, 'Steam Burst checks run for Art hits');
  assert.equal(count('storm'), 1, 'Storm Call fires once in eight Art hits (5th)');
  assert.deepEqual(ctx.calls.filter(c => c[0] === 'heal'), [['heal', 2, 'TIDECALL']], 'Tidecall heals on the 8th Art hit');
  assert.equal(count('thunderhead'), 0, 'Art hits are not critical hits by default');
});

test('Temper Bonds and Temper counters are unaffected by Art hits while elemental hits stay shared', () => {
  const ctx = { console, Math };
  vm.createContext(ctx);
  vm.runInContext(functionSource('meleeSynergyFlags'), ctx);
  const st = { stormCall: true, tidecall: true, syn: { grindstoneFury: true }, boonUp: { whetstone: true } };
  // Four Art hits then one real melee hit: the melee is elemental hit 5 (Storm Call)
  // but only Temper melee hit 1, so Grindstone Fury's every-5th-strike bonus stays off.
  const p = { meleeHits: 0, elemHits: 4 };
  const flags = ctx.meleeSynergyFlags(p, st);
  assert.equal(p.meleeHits, 1);
  assert.equal(p.elemHits, 5);
  assert.equal(flags.grind, false, 'Art hits do not advance the Temper Bond counter');
  assert.equal(flags.second, false, 'Art hits do not advance the Whetstone upgraded counter');
  assert.equal(flags.storm, true, 'the melee hit is the 5th elemental hit');
  // Without an Art hit counter, the same melee hit is the 5th melee and turns the Bond on.
  const plain = { meleeHits: 4 };
  const plainFlags = ctx.meleeSynergyFlags(plain, st);
  assert.equal(plainFlags.grind, true);
  assert.equal(plainFlags.storm, true);
});

/* ---------------- Combo Surges ---------------- */

function surgeQueueCtx() {
  const ctx = {
    console, Math, Core, surgeQueue: [], net: { mode: 'solo' }, players: [], game: { practice: null },
    save: { surges: [] }, writes: 0, writeSave() { ctx.writes++; }
  };
  vm.createContext(ctx);
  const names = ['cleanSurgeList', 'activeComboIdsForPlayer', 'queueFreshSurges', 'shouldSaveSurges', 'recordNewComboSurges', 'updatePendingSurges', 'fireComboSurge'];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

test('each Rune Combo fires its Surge once per run, queues the burst once and saves the fired list', () => {
  assert.equal(Object.keys(Core.ELEMENT_SURGES).length, 10, 'ten Combo Surges');
  for (const combo of Core.ELEMENT_COMBOS) assert.ok(Core.elementSurgeById(combo.id), combo.id + ' has a Surge');
  const ctx = surgeQueueCtx();
  const p = { upgrades: ['cinderEdge', 'rimeTouch'], firedSurges: [] };
  ctx.players = [p];
  const first = Array.from(ctx.recordNewComboSurges(p));
  assert.deepEqual(first, ['steamBurst']);
  assert.deepEqual(Array.from(p.firedSurges), ['steamBurst']);
  assert.deepEqual(Array.from(ctx.save.surges), ['steamBurst'], 'solo save stores the fired Surges');
  assert.equal(ctx.writes, 1);
  assert.equal(ctx.surgeQueue.length, 1, 'the new combo queues one burst');
  assert.equal(ctx.surgeQueue[0].id, 'steamBurst');
  // A second pick with the same combos never fires it again.
  assert.deepEqual(Array.from(ctx.recordNewComboSurges(p)), []);
  assert.equal(ctx.writes, 1, 'no extra save write without a new combo');
  assert.equal(ctx.surgeQueue.length, 1, 'no second burst for the same combo');
  // Adding Storm turns on two more pairs at once; both fire once and queue in order.
  p.upgrades.push('stormCall');
  const more = Array.from(ctx.recordNewComboSurges(p));
  assert.deepEqual(more.slice().sort(), ['blizzard', 'wildfire']);
  assert.deepEqual(Array.from(p.firedSurges).slice().sort(), ['blizzard', 'steamBurst', 'wildfire']);
  assert.equal(ctx.surgeQueue.length, 3);
  assert.equal(ctx.writes, 2);
  assert.deepEqual(Array.from(ctx.recordNewComboSurges(p)), [], 'all three active combos are now spent for the run');
  // A new run starts with no fired Surges and none of them are saved.
  assert.match(game, /save\.surges = \[\];\n\s*surgeQueue = \[\];/);
  const fresh = { upgrades: ['cinderEdge', 'rimeTouch'], firedSurges: [] };
  ctx.players = [fresh];
  assert.deepEqual(Array.from(ctx.recordNewComboSurges(fresh)), ['steamBurst'], 'a fresh run can fire the same Surge again');
});

test('Combo Surge bursts use the approved table values, banner and modest flash/shake', () => {
  const start = game.indexOf('const SURGE_EFFECT = {');
  const end = game.indexOf('function fireComboSurge');
  assert.ok(start > 0 && end > start, 'SURGE_EFFECT table found');
  const block = game.slice(start, end);
  const sec = (name, next) => {
    const a = block.indexOf(name + '(p) {');
    const b = next ? block.indexOf(next + '(p) {', a + 1) : block.length;
    assert.ok(a >= 0 && b > a, name + ' burst present');
    return block.slice(a, b);
  };
  const steam = sec('steamBurst', 'wildfire');
  assert.match(steam, /elementAreaTargets\(p\.x, p\.y, 180\)/);
  assert.match(steam, /dealElementDamage\(p, en\.t, en\.boss, 30\)/);
  assert.match(steam, /applyChill\(p, en\.t, 3\)/);
  const wildfire = sec('wildfire', 'moltenCore');
  assert.match(wildfire, /livingStormFoes\(p\.x, p\.y\)\.slice\(0, 5\)/);
  assert.match(wildfire, /dealElementDamage\(p, en\.t, en\.boss, 20\)/);
  assert.match(wildfire, /applyBurn\(p, en\.t, 1, BURN_DUR\)/);
  const molten = sec('moltenCore', 'scaldingMist');
  assert.match(molten, /elementAreaTargets\(p\.x, p\.y, 160\)/);
  assert.match(molten, /dealElementDamage\(p, en\.t, en\.boss, 25\)/);
  assert.match(molten, /pushFoeFromPoint\(p, en\.t, 120\)/);
  assert.match(molten, /for \(let i = 0; i < 3; i\+\+\)/);
  assert.match(molten, /addElementPatch\('molten', p\.x \+ Math\.cos\(a\) \* 90, p\.y \+ Math\.sin\(a\) \* 90 \* GYS, 60, 3, p, 8\)/);
  const scalding = sec('scaldingMist', 'blizzard');
  assert.match(scalding, /healPlayerBy\(p, 30/);
  assert.match(scalding, /elementAreaTargets\(p\.x, p\.y, 160\)/);
  assert.match(scalding, /dealElementDamage\(p, en\.t, en\.boss, 15\)/);
  const blizzard = sec('blizzard', 'permafrost');
  assert.match(blizzard, /applyChill\(p, en\.t, 4\)/);
  assert.match(blizzard, /all\.slice\(0, 3\)/);
  assert.match(blizzard, /dealElementDamage\(p, en\.t, en\.boss, 20\)/);
  const perma = sec('permafrost', 'blackIce');
  assert.match(perma, /Core\.inCircle\(e\.x, e\.y, p\.x, p\.y, 200\)/);
  assert.match(perma, /surgeFreezeFoe\(p, e, 1\.2\)/);
  assert.match(perma, /pushFoeFromPoint\(p, e, 80\)/);
  assert.equal(/for \(const e of enemies\.slice\(\)\)/.test(perma), true, 'regular foes only, bosses are excluded');
  const black = sec('blackIce', 'earthshock');
  assert.match(black, /elementAreaTargets\(p\.x, p\.y, 200\)/);
  assert.match(black, /addElementPatch\('ice', en\.t\.x, en\.t\.y, 140, 4, p, 0\)/);
  assert.match(black, /healPlayerBy\(p, 10/);
  const earth = sec('earthshock', 'tempest');
  assert.match(earth, /elementAreaTargets\(p\.x, p\.y, 220\)/);
  assert.match(earth, /dealElementDamage\(p, en\.t, en\.boss, 15\)/);
  assert.match(earth, /pushFoeFromPoint\(p, en\.t, 140\)/);
  assert.match(earth, /staggerSurgeFoe\(en, \.8\)/);
  assert.doesNotMatch(earth, /\bstaggerFoe\(/, 'Earthshock staggers through staggerSurgeFoe so bosses stay immune');
  const tempest = sec('tempest', 'quagmire');
  assert.match(tempest, /livingStormFoes\(p\.x, p\.y\)\.slice\(0, 6\)/);
  assert.match(tempest, /dealElementDamage\(p, en\.t, en\.boss, 18\)/);
  assert.match(tempest, /healPlayerBy\(p, hit \* 2/);
  const quag = sec('quagmire');
  assert.match(quag, /en\.t\.quagSurgeT = Math\.max\(en\.t\.quagSurgeT \|\| 0, 4\)/);
  assert.match(quag, /healPlayerBy\(p, 8/);
  assert.ok((block.match(/surgeBanner\(/g) || []).length >= 10, 'all ten bursts show the gold surge banner');
  assert.match(functionSource('surgeFxShake'), /game\.shake = Math\.max\(game\.shake \|\| 0, 8\)/);
  assert.match(functionSource('surgeFxShake'), /game\.blockFlash = Math\.max\(game\.blockFlash \|\| 0, \.22\)/);
  assert.match(functionSource('surgeBanner'), /type: 'surge', kicker: 'COMBO SURGE'/);
  assert.match(art, /function drawPassiveZoneElements/);
  assert.match(art, /const RUNE_RING_ORDER = \['ember', 'frost', 'storm', 'earth', 'tide'\];/);
  assert.match(art, /hot: mixHex\(held\[i\]\.color, '#ffffff', \.35\)/);
  assert.equal(/c\.strokeStyle = el\.color; c\.lineWidth = 3;/.test(art), false, 'old smooth rune arcs removed');
  assert.match(fxart, /function drawPassiveElementTrail/);
  assert.match(fxart, /c\.fillStyle = el\.color;/);
  assert.match(art, /const surge = banner\.type === 'surge';/);
});

/* ---------------- YOUR SAGA board ---------------- */

function sagaCtx() {
  const ctx = loadBaseBlock();
  ctx.WEAPONS = vm.runInContext('WEAPONS', ctx);
  ctx.cleanSurgeList = raw => Array.isArray(raw) ? Array.from(new Set(raw.filter(id => Core.elementSurgeById(id)))) : [];
  const names = [
    'sagaTemperRowHtml', 'sagaTempersFoot', 'sagaTemperCounts', 'sagaTempersHtml', 'sagaArtsHtml', 'sagaRunesHtml',
    'sagaActiveComboIds', 'sagaComboChipHtml', 'sagaUpgradeCounts', 'sagaBondProgress', 'sagaBondIsBetter',
    'sagaPickNextBond', 'sagaBondPipsHtml', 'sagaBondNextLine', 'sagaNextBond', 'sagaResonancesHtml'
  ];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

test('YOUR SAGA board shows Tempers, Arts with rune touches, Runes, active Rune Combos, Surges fired and the next Temper Bond pips', () => {
  const ctx = sagaCtx();
  const sword = ctx.WEAPONS.sword;
  const p = {
    classId: 'halvar', upgrades: ['whetstone', 'whetstone', 'fury', 'whirlingSteel', 'cinderEdge', 'rimeTouch', 'stormCall'],
    boonUpgrades: ['whetstone'], firedSurges: ['steamBurst', 'wildfire']
  };
  const tempers = ctx.sagaTempersHtml(p, sword);
  assert.match(tempers, /TEMPERS/);
  assert.match(tempers, /SWORD WHETSTONE/);
  assert.match(tempers, /×2/);
  assert.match(tempers, /GOLD/);
  assert.match(tempers, /\+50%/);
  assert.match(tempers, /UPGRADED/);
  assert.match(tempers, /BERSERKER FURY/);
  assert.match(tempers, /2 TEMPERS CARRIED/);
  const arts = ctx.sagaArtsHtml(p, sword);
  assert.match(arts, /ARTS/);
  assert.match(arts, /WHIRLING STEEL/);
  assert.match(arts, /×1 · DAMAGE ZONE/);
  assert.match(arts, /RUNE-TOUCHED/);
  assert.match(arts, /rune-touch-chip[^>]*>.*?EMBER/);
  assert.match(arts, /rune-touch-chip[^>]*>.*?FROST/);
  assert.match(arts, /rune-touch-chip[^>]*>.*?STORM/);
  assert.match(arts, /SKALD&#39;S EDGE/);
  assert.match(arts, /NOT TAKEN/);
  const runes = ctx.sagaRunesHtml(p);
  assert.match(runes, /RUNES/);
  assert.match(runes, /CINDER EDGE/);
  assert.match(runes, /RIME TOUCH/);
  assert.match(runes, /STORM CALL/);
  assert.match(runes, /EARTH · OPEN/);
  assert.match(runes, /TIDE · OPEN/);
  const res = ctx.sagaResonancesHtml(p, sword);
  assert.match(res, /RESONANCES/);
  assert.match(res, /saga-combo-chip[^>]*>.*?STEAM BURST/);
  assert.match(res, /saga-combo-chip[^>]*>.*?WILDFIRE/);
  assert.match(res, /saga-combo-chip[^>]*>.*?BLIZZARD/);
  assert.match(res, /2 COMBO SURGES FIRED/);
  assert.match(res, /GRINDSTONE FURY/);
  assert.match(res, /SWORD WHETSTONE ×2/);
  assert.match(res, /BERSERKER FURY ×2/);
  assert.match(res, /1 OF 2 BERSERKER FURY/);
  assert.match(res, /<i class="saga-pip on"><\/i><i class="saga-pip"><\/i>/, 'one of two Fury pips filled');
  assert.match(res, /NEXT: TAKE ONE MORE BERSERKER FURY TEMPER TO TURN ON GRINDSTONE FURY/);
  assert.match(res, /3 OF 5 ELEMENTS · ADD EARTH OR TIDE TO OPEN NEW PAIRS/);
  // The board is read-only and pauses the fight; only Escape closes it.
  assert.match(functionSource('openSagaBoard'), /if \(game\.state === 'playing' && !isGuest\(\)\) pauseHostGame\(\);/);
  assert.match(functionSource('sagaBoardOpen'), /sagaEl && !sagaEl\.classList\.contains\('hidden'\)/);
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(index, /id="saga"/);
  assert.match(index, /id="sagaBtn"/);
  assert.match(index, /id="sagaCloseBtn"/);
  let closed = 0;
  const kctx = { console, Math, sagaBoardOpen: () => true, closeSagaBoard: () => { closed++; } };
  vm.createContext(kctx);
  vm.runInContext(functionSource('handleSagaKey'), kctx);
  let prevented = 0;
  const digit = { code: 'Digit1', preventDefault() { prevented++; } };
  assert.equal(kctx.handleSagaKey(digit), true, 'other keys are swallowed by the open board');
  assert.equal(closed, 0, 'Digit1 does not close or pick while the board is open');
  assert.equal(prevented, 1);
  const esc = { code: 'Escape', preventDefault() { prevented++; } };
  assert.equal(kctx.handleSagaKey(esc), true);
  assert.equal(closed, 1, 'Escape closes the board');
  kctx.sagaBoardOpen = () => false;
  assert.equal(kctx.handleSagaKey({ code: 'Escape', preventDefault() {} }), false, 'keys pass through when the board is closed');
  assert.match(css, /#saga \.saga-cols \{ display: grid; grid-template-columns: 1fr 1\.08fr 1fr;/);
  assert.match(css, /#saga \.saga-col-temper \{ border-color: #e3a55e; \}/);
  assert.match(css, /#saga \.saga-col-art \{ border-color: #a9c4dc; \}/);
  assert.match(css, /@media \(max-width: 980px\), \(max-height: 470px\) \{[\s\S]*?#saga \.saga-wrap \{ width: 97%; height: 100%; max-height: 390px;/);
});

/* ---------------- save / reload keeps Surge state ---------------- */

/* ---------------- audit fixes: upgraded rune values, boss effects, upgraded Saga rows ---------------- */

function loadRuleBase() {
  return loadBaseBlock();
}

test('rune gold upgrades change Fault Line / Stone Skin stats and upgraded rune rows show the upgraded effect', () => {
  const ctx = loadRuleBase();
  const base = { knockback: 0, boonUp: {} };
  ctx.applyElementBoonStats(base, 'faultLine');
  const up = { knockback: 0, boonUp: {} };
  ctx.applyElementBoonStats(up, 'faultLine');
  ctx.applyBoonUpgradeStats(up, ['faultLine']);
  assert.ok(Math.abs(base.knockback - .30) < 1e-9, 'base Fault Line adds 30% knockback');
  assert.ok(Math.abs(up.knockback - .40) < 1e-9, 'gold Fault Line adds 40% knockback');
  const skin = { boonUp: {} };
  ctx.applyElementBoonStats(skin, 'stoneSkin');
  ctx.applyBoonUpgradeStats(skin, ['stoneSkin']);
  assert.equal(skin.flatArmor, 6, 'gold Stone Skin gives 6 armour');
  assert.ok(Math.abs(skin.knockTakenMul - .6) < 1e-9, 'gold Stone Skin gives 40% less knockback taken');

  const burnCtx = {
    console, Math, BURN_DPS: 3, BURN_MAX: 3, BURN_DUR: 3, Core,
    recordElementHit() {}, igniteFx() {}
  };
  vm.createContext(burnCtx);
  vm.runInContext(['hasRuneUp', 'burnDpsFor', 'setBurnPower', 'applyBurnExact'].map(n => functionSource(n)).join('\n'), burnCtx);
  const plainTarget = {};
  burnCtx.applyBurnExact({ stats: { boonUp: {} } }, plainTarget, 1, 3);
  assert.equal(plainTarget.burnDps, 3, 'base Cinder Edge burns for 3 dmg/s');
  const goldTarget = {};
  burnCtx.applyBurnExact({ stats: { boonUp: { cinderEdge: true } } }, goldTarget, 1, 3);
  assert.equal(goldTarget.burnDps, 4, 'gold Cinder Edge burn dps is carried by spread/exact burns too');

  const sctx = sagaCtx();
  const html = sctx.sagaRunesHtml({ upgrades: ['stoneSkin'], boonUpgrades: ['stoneSkin'] });
  assert.match(html, /saga-rune-row gold[^>]*data-boon="stoneSkin"/);
  assert.match(html, /saga-gold-tag">GOLD/);
  assert.match(html, /Take 6 less damage from each hit \(min 1\) and 40% less knockback\./);
  assert.doesNotMatch(html, /Take 4 less damage/);
});

test('Quagmire Surge slows bosses 40% and Earthshock Surge staggers only regular foes', () => {
  const calls = [];
  const bossUnit = { name: 'BOSS', hp: 500, x: 0, y: 0, boss: true, state: 'idle', freezeT: 0, quagSurgeT: 0 };
  const regular = { hp: 100, x: 20, y: 0, state: 'idle', freezeT: 0, quagSurgeT: 0, attackTg: null };
  const p = { x: 0, y: 0, hp: 50, maxHp: 100, stats: { boonUp: {} } };
  const ctx = {
    console, Math, Core, game: { shake: 0, blockFlash: 0, time: 10, score: 0 },
    boss: bossUnit, enemies: [regular],
    elementAreaTargets: (x, y, r) => [{ t: bossUnit, boss: true }, { t: regular, boss: false }],
    elementTargetHittable: () => true,
    dealElementDamage: (pl, t, isBoss, raw) => { t.hp -= raw; calls.push(['dmg', isBoss, raw]); return raw; },
    pushFoeFromPoint: (pl, t, dist) => calls.push(['push', t === bossUnit, dist]),
    livingStormFoes: () => [{ t: bossUnit, boss: true }, { t: regular, boss: false }],
    staggerFoe: (target, dur) => { target.staggerT = Math.max(target.staggerT || 0, dur); calls.push(['stagger', target === bossUnit, dur]); },
    healPlayerBy: (pl, amt) => { pl.hp += amt; calls.push(['heal', amt]); },
    addFloating: (x, y, text) => calls.push(['float', text]),
    shardBurst() {}, addSmoke() {}, spawnBurst() {}, sparkBurst() {}, surgeFxShake() {},
    surgeBanner: (title) => calls.push(['banner', title])
  };
  vm.createContext(ctx);
  const effectBlock = game.slice(game.indexOf('const SURGE_EFFECT = {'), game.indexOf('function fireComboSurge'));
  vm.runInContext(functionSource('staggerSurgeFoe') + '\n' + effectBlock + '\nglobalThis.__surges = SURGE_EFFECT;', ctx);
  ctx.__surges.earthshock(p);
  assert.ok(!(bossUnit.freezeT > 0), 'boss is not stopped or staggered by Earthshock');
  assert.equal(regular.staggerT, .8, 'regular foe is staggered for 0.8 s');
  assert.deepEqual(calls.filter(c => c[0] === 'dmg'), [['dmg', true, 15], ['dmg', false, 15]]);
  assert.ok(!calls.some(c => c[0] === 'float' && c[1] === 'STAGGERED'), 'boss shows no STAGGERED callout');
  ctx.__surges.quagmire(p);
  assert.equal(bossUnit.quagSurgeT, 4, 'boss receives the 4 s Quagmire Surge slow');
  assert.equal(regular.quagSurgeT, 4);
  const slowCtx = { console, Math };
  vm.createContext(slowCtx);
  vm.runInContext(functionSource('bossActionSlow'), slowCtx);
  assert.equal(slowCtx.bossActionSlow({ quagSurgeT: 4 }), .6, 'Quagmire Surge slows a boss by 40%');
  assert.ok(Math.abs(slowCtx.bossActionSlow({ chillT: 2, chillSlow: .9, quagSurgeT: 4 }) - .54) < 1e-9, 'chill stacks with Quagmire Surge on a boss');
  assert.equal(slowCtx.bossActionSlow({ quagT: 2 }), 1, 'the passive Quagmire combo does not slow bosses');
});

test('save and reload keeps fired Surge state, rejects unknown ids and resets it on a new run', () => {
  const opts = {
    upgradeIds: ['whetstone', 'whirlingSteel'].concat(Core.ELEMENT_BOON_IDS),
    classIds: ['bjorn', 'astrid', 'halvar', 'sigrun'], difficultyIds: ['easy', 'normal', 'hard'], bossCount: 10
  };
  const raw = JSON.stringify({ upgrades: ['cinderEdge', 'rimeTouch', 'stormCall'], surges: ['steamBurst', 'wildfire', 'bogus', 'steamBurst', 'blizzard'] });
  const parsed = Core.parseSave(raw, opts);
  assert.deepEqual(Array.from(parsed.surges).sort(), ['blizzard', 'steamBurst', 'wildfire'], 'valid unique Surges survive reload; unknown and duplicate ids are dropped');
  const round = Core.parseSave(JSON.stringify(parsed), opts);
  assert.deepEqual(Array.from(round.surges).sort(), ['blizzard', 'steamBurst', 'wildfire'], 'a second save/reload keeps the same Surge state');
  // Solo game hooks: picks save the fired list, start restores it, a new run clears it, snapshots sync it.
  assert.match(game, /save\.surges = cleanSurgeList\(p\.firedSurges\);/);
  assert.match(game, /p\.firedSurges = cleanSurgeList\(save\.surges\);/);
  assert.match(game, /save\.surges = \[\];/);
  assert.match(game, /o\.surge = p\.firedSurges \|\| \[\];/);
  assert.match(game, /if \(Array\.isArray\(o\.surge\)\) p\.firedSurges = cleanSurgeList\(o\.surge\);/);
  assert.match(functionSource('snapSigCore'), /snapSigList\(p\.firedSurges\)/);
  assert.match(game, /if \(typeof recordNewComboSurges === 'function' && net\.mode !== 'guest'\) recordNewComboSurges\(p\);/);
  assert.match(functionSource('shouldSaveSurges'), /net\.mode === 'solo'/);
});
