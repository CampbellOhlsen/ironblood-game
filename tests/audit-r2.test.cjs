'use strict';

// Audit round 2 regression tests: wave progress saves, Giant Feller on any hit,
// stronger burn ownership, boss offers, host/guest effects, save clears and
// Web Lock, modal keys on range sliders, stale arrays and Worker power tables.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const workerSrc = fs.readFileSync(path.join(root, 'presence/worker.js'), 'utf8');
const Core = require('../js/core.js');
const BS = String.fromCharCode(92);
const LF = String.fromCharCode(10);

function functionSource(name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(source);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = source.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < source.length; i++) {
    const c = source[i], n = source[i + 1];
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
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, Number, Math, String }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join(LF), ctx);
  return ctx;
}

test('audit r2: solo wave picks store wave progress and reload resumes that wave or the boss', () => {
  assert.match(source, /save\.wave = Core\.stageWaveIndex\(game\.stageWave\) \+ 1;/);
  assert.match(source, /resumeSavedStageWave\(\);/);
  assert.match(functionSource('saveSoloBossUpgrade'), /save\.wave = 0;/);
  assert.match(functionSource('saveSoloKeptPick'), /save\.wave = 0;/);
  assert.match(functionSource('applyFreshSaga'), /save\.wave = 0;/);
  assert.match(functionSource('sagaForRunStart'), /save\.wave = 0; save\.surges = \[\];/);
  assert.match(functionSource('onNewCycle'), /save\.wave = 0; save\.surges = \[\];/);
  const parsed = Core.parseSave(JSON.stringify({ wave: 9 }), { upgradeIds: [], classIds: ['bjorn'], difficultyIds: ['normal'], bossCount: 10 });
  assert.equal(parsed.wave, 3, 'saved wave is clamped to 0..3');
  assert.equal(Core.parseSave('{}', { upgradeIds: [], classIds: ['bjorn'], difficultyIds: ['normal'], bossCount: 10 }).wave, 0, 'old saves default to wave 0');
  const waves = [], bosses = [];
  const env = { net: { mode: 'solo' }, game: { practice: null, roundIndex: 2 }, save: { wave: 0 }, finiteOr: (v, d) => Number.isFinite(Number(v)) ? Number(v) : d, beginStageWave: w => waves.push(w), beginBossFight: i => bosses.push(i) };
  const ctx = loadFns(['resumeSavedStageWave'], env);
  ctx.save.wave = 1; ctx.resumeSavedStageWave();
  ctx.save.wave = 3; ctx.resumeSavedStageWave();
  ctx.save.wave = 0; ctx.resumeSavedStageWave();
  ctx.game.practice = 0; ctx.save.wave = 2; ctx.resumeSavedStageWave();
  assert.deepEqual(waves, [1], 'wave progress resumes the next stage wave');
  assert.deepEqual(bosses, [2], 'wave 3 resumes the boss fight');
});

test('audit r2: stronger burn power and owner are kept when a weaker burn hits', () => {
  const ctx = loadFns(['burnDpsFor', 'setBurnPower'], { BURN_DPS: 3, hasRuneUp: (st, id) => !!(st && st.boonUp && st.boonUp[id]) });
  const strong = { stats: { boonUp: { cinderEdge: true } } }, weak = { stats: { boonUp: {} } };
  const target = {};
  ctx.setBurnPower(strong, target);
  ctx.setBurnPower(weak, target);
  assert.equal(target.burnDps, 4, 'weaker burn never lowers dps');
  assert.equal(target.burnOwner, strong, 'stronger burn keeps its owner');
  const target2 = {};
  ctx.setBurnPower(weak, target2);
  ctx.setBurnPower(strong, target2);
  assert.equal(target2.burnDps, 4);
  assert.equal(target2.burnOwner, strong, 'stronger burn takes ownership');
});

test('audit r2: boss rewards do not roll or mark fallback boons when boss offers exist', () => {
  const calls = [];
  const mk = (offerBoss) => loadFns(['beginUpgradePhase'], {
    Core, net: { mode: 'solo' },
    game: { state: 'playing', upgradeKind: '', stageActive: true, stageClearT: 0, banner: { type: 'intro' } },
    players: [{}, {}], enemies: [], pickups: [],
    rollUpgradesFor: () => { calls.push('roll'); return ['fury', 'wind', 'boots']; },
    markBoonOffered: () => calls.push('mark'),
    applyBossUpgradeOffers: p => { if (offerBoss) p.upgradeChoices = ['up:vigor']; },
    performance: { now: () => 1 }, resetInput() {}, setTouchVisible() {}, renderUpgradeScreen() {},
    beginUpgradeLock() {}, hostSendSnapshot() {}, upgradeEl: { classList: { remove() {} } }
  });
  const bossCtx = mk(true);
  bossCtx.beginUpgradePhase();
  assert.deepEqual(calls, [], 'boss offers exist so no roll and no boon history mark');
  assert.deepEqual(Array.from(bossCtx.game.upgradeChoices), ['up:vigor']);
  const waveCtx = mk(false);
  waveCtx.game.upgradeKind = 'wave';
  waveCtx.beginUpgradePhase();
  assert.equal(calls.filter(c => c === 'roll').length, 2, 'wave cards still roll for every player');
  assert.equal(calls.filter(c => c === 'mark').length, 2, 'wave cards are recorded as seen');
});

test('audit r2: leaving mid-raid clears surge queue and passive projectiles for that player', () => {
  const released = [];
  const p = { name: 'A', stats: { passiveProjectile: true }, x: 1, y: 1 }, other = { name: 'B', stats: { passiveProjectile: true } };
  const env = {
    players: [p, other], game: { state: 'lobby' },
    surgeQueue: [{ p }, { p: other }],
    passiveProjectiles: [{ owner: p }, { owner: other }],
    releasePassiveProj: pr => released.push(pr),
    refreshLobbyStatus() {}
  };
  const ctx = loadFns(['passiveProjectileOwnerValid', 'clearPlayerAttachedEffects', 'removePlayerBoardRows', 'removePlayerFromRaid'], env);
  assert.equal(ctx.passiveProjectileOwnerValid(p), true);
  ctx.removePlayerFromRaid(p);
  assert.equal(ctx.surgeQueue.length, 1, 'only surviving player surge stays queued');
  assert.equal(ctx.surgeQueue[0].p, other);
  assert.deepEqual(released, [{ owner: p }], 'departing player passive projectile is released');
  assert.equal(ctx.passiveProjectiles.length, 1);
  assert.equal(ctx.passiveProjectiles[0].owner, other);
  assert.equal(ctx.passiveProjectileOwnerValid(p), false, 'player no longer in the raid cannot own projectiles');
  ctx.removePlayerFromRaid(p);
});

test('audit r2: host silence covers lobby snapshots, picker time never times out, ack timeout only during play', () => {
  const ctx = loadFns(['isPvpHostSilent', 'isCoopHostSilent'], {
    net: { pvp: false, lastHostSeenAt: 1000, inputUnackedSince: 1000 }, game: { state: 'playing' }
  });
  assert.equal(ctx.isCoopHostSilent(8000), false, 'exactly 7 s is not silence');
  assert.equal(ctx.isCoopHostSilent(8001), true, 'playing ack stall ends the raid');
  ctx.game.state = 'upgrade';
  assert.equal(ctx.isCoopHostSilent(8002), false, 'picker time never counts as host silence');
  assert.equal(ctx.isCoopHostSilent(40000), false, 'a long picker never drops the guest');
  ctx.game.state = 'lobby';
  assert.equal(ctx.isCoopHostSilent(8002), true, 'lobby snapshot loss ends the join');
  ctx.net.lastHostSeenAt = 7950;
  assert.equal(ctx.isCoopHostSilent(8002), false);
  ctx.net.lastHostSeenAt = 100;
  ctx.net.inputUnackedSince = 100;
  assert.equal(ctx.isCoopHostSilent(7999), true, 'snapshot silence still applies in the lobby');
  ctx.net.lastHostSeenAt = 7999;
  assert.equal(ctx.isCoopHostSilent(8000), false, 'fresh lobby snapshots ignore an old play input clock');
  ctx.game.state = 'upgrade';
  assert.equal(ctx.isCoopHostSilent(8000), false, 'upgrade does not send input frames');
  ctx.net.lastHostSeenAt = 100;
  ctx.net.inputUnackedSince = 100;
  assert.equal(ctx.isCoopHostSilent(40000), false, 'stale clocks never time out on the picker');
});

test('audit r2: rejected connections cannot join or replace a guest during the close delay', () => {
  const added = [], released = [];
  const entry = { conn: { peer: 'p1' }, player: { name: 'OLD' } };
  const conn = { peer: 'p1', _ibRejected: true };
  const env = {
    net: { pvp: false, conns: new Map() }, game: { state: 'playing' }, players: [],
    safeSend: () => released.push('send'), closeConnSoon: () => released.push('close'),
    resolveRoomName: () => ({ name: 'NEW', rejected: false }), defaultPlayerName: () => 'BJORN',
    rejectGuestName: () => { throw new Error('must not reject twice'); },
    replaceStaleConn: () => { throw new Error('rejected conn must not replace'); },
    nextFreeSlot: () => 1, addGuestPlayer: () => added.push(1)
  };
  const ctx = loadFns(['allowPeerReplace', 'refuseHostJoin', 'hostHandleJoin'], env);
  assert.equal(ctx.allowPeerReplace(conn, { name: 'NEW' }, entry), false);
  assert.equal(ctx.refuseHostJoin(conn), true);
  ctx.hostHandleJoin(conn, { t: 'join', name: 'NEW' }, entry);
  ctx.hostHandleJoin(conn, { t: 'join', name: 'NEW' }, null);
  assert.deepEqual(added, [], 'rejected connection never adds a player or replaces the old one');
});

test('audit r2: clearing saves wins over stale solo progress and END RUN waits for the run lock', () => {
  assert.match(functionSource('completeSoloSagaWin'), /if \(saveCleared\) \{ applyFreshSaga\(\); return; \}/);
  assert.match(functionSource('goToMenu'), /shouldResetSagaOnLeave\(wasHost, wasGuest, wasPvp, coopUnstarted\) \|\| saveCleared/);
  let fresh = 0;
  const win = loadFns(['completeSoloSagaWin'], { net: { mode: 'solo' }, saveCleared: true, applyFreshSaga: () => fresh++ });
  win.completeSoloSagaWin(true, null);
  assert.equal(fresh, 1, 'winning after a cleared save resets instead of writing the old run back');
  let resets = 0;
  const env = {
    game: { state: 'menu' }, hasRunInProgress: () => true, showEndRunConfirm: () => {},
    resetSagaProgress: () => resets++, refreshBestLabels() {}, syncSecondaryClassPickers() {}, setMenuStatus() {},
    classCardsEl: { querySelector: () => null }, withSoloRunLock: fn => { env.locked = fn; }
  };
  const end = loadFns(['confirmEndRun'], env);
  end.confirmEndRun();
  assert.equal(resets, 0, 'busy lock holds the run open');
  env.locked();
  assert.equal(resets, 1, 'lock callback resets the run');
  let freeResets = 0;
  const free = loadFns(['confirmEndRun'], {
    game: { state: 'menu' }, hasRunInProgress: () => true, showEndRunConfirm: () => {},
    resetSagaProgress: () => freeResets++, refreshBestLabels() {}, syncSecondaryClassPickers() {}, setMenuStatus() {}, classCardsEl: null
  });
  free.confirmEndRun();
  assert.equal(freeResets, 1, 'without Web Locks END RUN still resets directly');
});

test('audit r2: stale element patches and surge queue are cleared between runs and menu returns', () => {
  assert.match(functionSource('resetStartRunState'), /surgeQueue = \[\]; elementPatches = \[\];/);
  assert.match(functionSource('clearRaidVisuals'), /elementPatches = \[\]; surgeQueue = \[\];/);
  assert.match(functionSource('prepareSoloStartPlayer'), /p\.firedSurges = cleanSurgeList\(save\.surges\);\s*if \(game\.practice != null\) p\.firedSurges = \[\];/);
});

test('audit r2: range sliders reach modal Tab and Escape guards instead of text-field early return', () => {
  const calls = [];
  const env = { KEY_GUARDS: [e => { calls.push(e.key); return e.key === 'Escape' || e.key === 'Tab'; }] };
  const ctx = loadFns(['handleRangeKey'], env);
  const range = { target: { type: 'range' } };
  assert.equal(ctx.handleRangeKey({ key: 'Escape', target: range.target }, 'input'), true, 'Escape reaches the modal guard');
  assert.equal(ctx.handleRangeKey({ key: 'Tab', target: range.target }, 'input'), true, 'Tab reaches the modal guard');
  assert.equal(ctx.handleRangeKey({ key: 'Escape', target: { type: 'text' } }, 'input'), false, 'text fields keep their own handler');
  assert.deepEqual(calls, ['Escape', 'Tab']);
  assert.match(functionSource('onKeyDown'), /if \(handleRangeKey\(e, tag\)\) return;/);
});

test('audit r2: Worker power tables mirror live boons, upgrades, synergies and elemental combos', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-r2-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, workerSrc);
  const T = (await import(pathToFileURL(file).href)).__test;
  try {
    const upBlock = source.slice(source.indexOf('const UPGRADES = ['), source.indexOf('const UPGRADE_BY_ID'));
    const live = {};
    for (const m of upBlock.matchAll(/id: '([^']+)'[\s\S]{0,180}?power: (\.\d+)/g)) live[m[1]] = Number(m[2]);
    for (const [id, power] of Object.entries(live)) assert.ok(Math.abs((T.BOON_POWER[id] || 0) - power) < 1e-9, id + ' base power');
    for (const id of Core.PASSIVE_BOON_IDS) assert.equal(T.BOON_POWER[id], .12, id + ' passive power');
    for (const id of Core.ELEMENT_BOON_IDS) assert.equal(T.BOON_POWER[id], .14, id + ' rune power');
    for (const id of Object.keys(live)) assert.ok(Object.prototype.hasOwnProperty.call(T.BOON_POWER, id), id + ' present in Worker table');
    const upgradeBlock = source.slice(source.indexOf('const BOON_UPGRADES = {'), source.indexOf('/* Passive boss upgrades'));
    let matchedUpgrades = 0;
    for (const m of upgradeBlock.matchAll(/^\s*([a-zA-Z]+): \{ power: (\.\d+)/gm)) {
      matchedUpgrades++;
      assert.ok(Math.abs((T.BOON_UPGRADE_POWER[m[1]] || 0) - Number(m[2])) < 1e-9, m[1] + ' upgrade power');
    }
    assert.equal(matchedUpgrades, 16, 'all standard boss upgrades checked');
    for (const id of Core.PASSIVE_BOON_IDS) assert.equal(T.BOON_UPGRADE_POWER[id], 0, id + ' passive upgrade power');
    for (const id of Core.ELEMENT_BOON_IDS) assert.equal(T.BOON_UPGRADE_POWER[id], .22, id + ' rune upgrade power');
    assert.equal(T.BOON_SYNERGIES.length, Core.BOON_SYNERGIES.length);
    for (let i = 0; i < Core.BOON_SYNERGIES.length; i++) {
      assert.deepEqual(JSON.parse(JSON.stringify(T.BOON_SYNERGIES[i].req)), JSON.parse(JSON.stringify(Core.BOON_SYNERGIES[i].req)), Core.BOON_SYNERGIES[i].id + ' req');
      assert.equal(T.BOON_SYNERGIES[i].power, Core.BOON_SYNERGIES[i].power, Core.BOON_SYNERGIES[i].id + ' power');
    }
    assert.deepEqual(JSON.parse(JSON.stringify(T.ELEMENT_COMBO_GAINS)), { 3: .12, 4: .46, 5: .95 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
