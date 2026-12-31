'use strict';

// Audit round 18: Three Rails picker caps, Rune single-copy and save integrity,
// Permafrost copy, Windrider + Undercurrent hits, and pending shared-run races.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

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

function lcg(seed) {
  let s = seed >>> 0;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('audit round 18: Three Rails never offers a capped Temper/Art or an owned Rune', () => {
  const classes = ['halvar', 'astrid', 'sigrun', 'bjorn'];
  for (const cls of classes) {
    // All class Tempers and Arts at cap III, all Runes owned.
    const upgrades = [];
    for (const id of Core.classTemperIds(cls)) upgrades.push(id, id, id);
    for (const id of Core.classArtIds(cls)) upgrades.push(id, id, id);
    for (const id of Core.ELEMENT_BOON_IDS) upgrades.push(id);
    for (let seed = 1; seed <= 20; seed++) {
      assert.deepEqual(Core.rollThreeRailsFor(cls, 3, lcg(seed), [], upgrades), [],
        cls + ' offers nothing when every rail is capped/owned');
    }
  }
  // Partially capped: capped Tempers are never offered, the under-cap one is.
  const tempers = Core.classTemperIds('halvar');
  const capped = [];
  for (const id of tempers.slice(0, -1)) capped.push(id, id, id);
  for (let seed = 1; seed <= 20; seed++) {
    const offer = Core.rollThreeRailsFor('halvar', 3, lcg(seed), [], capped);
    assert.equal(offer[0], tempers[tempers.length - 1], 'only the under-cap Temper appears');
  }
  // All ten Runes owned, Temper/Art still open: only two cards are offered.
  for (let seed = 1; seed <= 20; seed++) {
    const offer = Core.rollThreeRailsFor('halvar', 3, lcg(seed), [], Core.ELEMENT_BOON_IDS);
    assert.equal(offer.length, 2, 'owned Runes add no third card');
    assert.equal(Core.boonFamily(offer[0]), 'temper');
    assert.equal(Core.boonFamily(offer[1]), 'art');
    assert.ok(!Core.ELEMENT_BOON_IDS.includes(offer[2]), 'no owned Rune is offered');
  }
  // Art rail capped: Art fallback is a different under-cap Temper, never a capped Art.
  const arts = Core.classArtIds('halvar');
  const artCapped = arts.concat(arts, arts);
  for (let seed = 1; seed <= 20; seed++) {
    const offer = Core.rollThreeRailsFor('halvar', 3, lcg(seed), [], artCapped);
    assert.ok(Core.TEMPER_BOON_IDS.includes(offer[0]) && Core.TEMPER_BOON_IDS.includes(offer[1]),
      'capped Art is replaced by two Temper rows');
    assert.notEqual(offer[0], offer[1], 'fallback Temper rows never repeat');
    assert.equal(Core.boonFamily(offer[2]), 'rune');
  }
  // Co-op joins and wave pickers use the same capped builder; empty pickers auto-finish.
  assert.match(functionSource('beginUpgradePhase'), /autoFinishEmptyUpgrade\?\.\(\)/);
  assert.match(functionSource('autoFinishEmptyUpgrade'), /players\.length && !players\.some\(p => \(p\.upgradeChoices \|\| \[\]\)\.length\)\) finishUpgradePhase\(\)/);
  assert.match(functionSource('hostCheckUpgradeDone'), /p\.upgradePick \|\| !\(p\.upgradeChoices \|\| \[\]\)\.length/);
  assert.match(functionSource('rollUpgradesFor'), /Core\.rollThreeRailsFor/);
});

test('audit round 18: legacy duplicate Runes collapse and crafted boonUpgrades need an owned base', () => {
  const validIds = Core.UPGRADE_IDS || null;
  const ids = Object.keys(Core.PASSIVE_BOONS).concat(Core.TEMPER_BOON_IDS, Core.ELEMENT_BOON_IDS);
  const opts = {
    upgradeIds: ids, classIds: ['halvar', 'astrid', 'sigrun', 'bjorn'],
    difficultyIds: ['easy', 'normal', 'hard'], bossCount: 10
  };
  const raw = JSON.stringify({
    class: 'halvar',
    upgrades: ['stoneSkin', 'stoneSkin', 'faultLine', 'stoneSkin', 'whetstone'],
    boonUpgrades: ['stoneSkin', 'whetstone', 'fury', 'skaldsEdge', 'stoneSkin']
  });
  const parsed = Core.parseSave(raw, opts);
  assert.deepEqual(Array.from(parsed.upgrades), ['stoneSkin', 'faultLine', 'whetstone'],
    'duplicate legacy Runes keep one copy; other boons are unchanged');
  assert.deepEqual(Array.from(parsed.boonUpgrades), ['stoneSkin', 'whetstone'],
    'only unique upgrades for held non-passive boons survive; orphan, passive and duplicate ids drop');
  assert.equal(parsed.boonUpgrades.includes('fury'), false, 'upgrade without base is rejected');
  assert.equal(parsed.boonUpgrades.includes('skaldsEdge'), false, 'passive never lives in boonUpgrades');
  const again = Core.parseSave(JSON.stringify(parsed), opts);
  assert.deepEqual(Array.from(again.boonUpgrades), ['stoneSkin', 'whetstone']);

  // applyBoonStats applies a Rune once even if a legacy in-memory list repeats it.
  let applies = 0;
  const ctx = {
    console, UPGRADE_BY_ID: {
      stoneSkin: { elementBoon: true, apply(st) { applies++; st.elements = st.elements || {}; st.elements.stoneSkin = true; } }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(functionSource('applyBoonStats'), ctx);
  const st = { elements: {} };
  ctx.applyBoonStats(st, ['stoneSkin', 'stoneSkin']);
  assert.equal(applies, 1, 'duplicate Rune copy cannot double-apply stats');
});

test('audit round 18: Permafrost copy no longer promises a boss freeze', () => {
  const combo = Core.elementComboById('permafrost');
  assert.ok(combo);
  assert.match(combo.effect, /BOSSES ARE IMMUNE/);
  assert.equal(/BOSSES FREEZE/.test(combo.effect), false);
  assert.match(Core.elementSurgeById('permafrost').text, /REGULAR FOE/);
});

test('audit round 18: Windrider dash hits count for Undercurrent kill healing', async () => {
  const ctx = {
    console, Math, GYS: 0.62,
    enemies: [{ id: 1, x: 100, y: 100, hp: 1, maxHp: 100 }],
    p: { netId: 1, x: 100, y: 100, hp: 50, maxHp: 100, dead: false, dashHitIds: {}, stats: { elements: { undercurrent: true } } },
    game: { time: 10 },
    recordPlayerDamage() {},
    addFloating() {},
    spawnEnemyImmune: () => false,
    elementHitMul: () => 1,
    hasEl: (st, id) => !!(st && st.elements && st.elements[id]),
    hasRuneUp: () => false,
    healPlayerBy(p, amt) { p.hp = Math.min(p.maxHp, p.hp + amt); }
  };
  ctx.killEnemy = (e) => { ctx.undercurrentKillHeal(e); };
  vm.createContext(ctx);
  vm.runInContext(['recordElementHit', 'undercurrentHealAmount', 'undercurrentKillHeal', 'dashPassEnemies']
    .map(functionSource).join('\n'), ctx);
  ctx.dashPassEnemies(ctx.p, 10);
  assert.equal(ctx.p.hp, 53, 'dash kill heals Undercurrent within 3 s');
  assert.equal(ctx.enemies[0]._killed, undefined);
});

test('audit round 18: a late old submit cannot clear or overwrite a newer pending run', async () => {
  const store = new Map();
  let deferred = null;
  const env = {
    console,
    finishCalls: [],
    writeStoredPendingRun(run) {
      if (run) store.set('ironblood.pending-run.v1', JSON.stringify(run));
      else store.delete('ironblood.pending-run.v1');
    },
    addSharedRun(run) { env.finishCalls.push(run.id); },
    refreshSharedBoard() {},
    syncSignInPrompts() {},
    showEndSignInPrompt() {},
    flashGameNotice() {},
    readDiscordToken: () => ''
  };
  vm.createContext(env);
  vm.runInContext(
    'let pendingEndRun = null;\n' +
    'let endRunSubmitInFlight = null;\n' +
    'function setPendingEndRun(run) { pendingEndRun = run; writeStoredPendingRun(run); }\n' +
    'function getPendingEndRun() { return pendingEndRun; }\n' +
    ['pendingRunMatches', 'finishSharedSubmit', 'endRunBoardKey', 'beginEndRunSubmit', 'clearEndRunSubmit', 'endRunSubmitFailed', 'submitRemoteRun'].map(functionSource).join('\n'),
    env
  );
  env.setPendingEndRun = env.setPendingEndRun.bind(env);
  env.getPendingEndRun = env.getPendingEndRun.bind(env);
  const api = {
    submitRun(run) {
      return new Promise((resolve, reject) => { deferred = { resolve, reject }; });
    }
  };
  const runA = { id: 'run-a', name: 'RUNE', score: 100, at: 1 };
  const runB = { id: 'run-b', name: 'RUNE', score: 200, at: 2 };
  const runC = { id: 'run-c', name: 'RUNE', score: 300, at: 3 };
  const runD = { id: 'run-d', name: 'RUNE', score: 400, at: 4 };

  env.submitRemoteRun(runA, api);
  assert.equal(env.getPendingEndRun().id, 'run-a');
  // A new run starts and finishes while run A is still in flight.
  env.setPendingEndRun(runB);
  deferred.resolve(runA);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(env.getPendingEndRun().id, 'run-b', 'old success keeps the newer pending run');
  assert.equal(JSON.parse(store.get('ironblood.pending-run.v1')).id, 'run-b');
  assert.deepEqual(env.finishCalls, ['run-a'], 'finished run is still added to the board');

  // A failed old submit also cannot resurrect itself over the newer pending run.
  env.submitRemoteRun(runC, api);
  env.setPendingEndRun(runD);
  deferred.reject(new Error('network down'));
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(env.getPendingEndRun().id, 'run-d', 'old failure leaves the newer pending run intact');
  assert.equal(JSON.parse(store.get('ironblood.pending-run.v1')).id, 'run-d');

  // Same-run success still clears the pending slot and stays retry-safe.
  env.setPendingEndRun(runB);
  env.submitRemoteRun(runB, api);
  deferred.resolve(runB);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(env.getPendingEndRun(), null, 'matching success clears pending');
  assert.equal(store.has('ironblood.pending-run.v1'), false);

  // Opening the leaderboard retries a waiting run when signed in.
  assert.match(functionSource('openLeaderboard'), /retryPendingRunFromBoard\?\.\(\);[\s\S]*refreshSharedBoard\(\)/);
  assert.match(functionSource('retryPendingRunFromBoard'), /pendingEndRun && save\.discordId && readDiscordToken\(\)[\s\S]*submitPendingEndRun\(\)/);
});
