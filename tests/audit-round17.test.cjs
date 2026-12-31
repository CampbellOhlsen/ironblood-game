'use strict';

// Audit round 17: reload checkpoints for solo pickers, the 500-boon save cap,
// the party-rescale phase trigger, all ten boss phase-2 tables, the waiting
// shared-ledger retry and settings persistence across a save round trip.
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

function loadFns(names, extra) {
  const ctx = Object.assign({ console, Number, Math, String, JSON, Object, Array }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  return ctx;
}

const PENDING_FNS = [
  'clearPendingPick', 'cleanPendingPickChoice', 'cleanPendingPickChoices', 'pendingPickNumber',
  'pendingPickNumbers', 'pendingPickObject', 'pendingPickKind', 'pendingPickMatchesSave',
  'normalizePendingPick', 'storePendingPick', 'rememberSoloPicker', 'readPendingPick'
];

function pendingEnv(over) {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  const env = {
    localStorage,
    store,
    UPGRADE_BY_ID: { vigor: {}, fury: {}, counter: {}, whirlingSteel: {} },
    BOSS_COUNT: 10,
    Core: { STAGE_WAVES: 3, stageWaveIndex: (v) => Math.max(0, Math.min(2, Math.floor(Number(v) || 0))) },
    save: { cycle: 1, highestBoss: 2, wave: 1, upgrades: [], boonUpgrades: [], runActive: true },
    net: { mode: 'solo' },
    game: {
      practice: null, state: 'upgrade', upgradeKind: 'wave', stageWave: 1, roundIndex: 2,
      score: 4321, kills: 2, runTime: 30, maxCombo: 6
    },
    players: [{ upgradeChoices: ['vigor', 'fury', 'counter'] }],
    localPickerFor: () => env.players[0],
    PENDING_PICK_KEY: 'ironblood.pending-pick.v1',
    PENDING_PICK_CHOICES_MAX: 3,
    PENDING_PICK_NUMBERS: [
      ['round', 0, 9], ['wave', 0, 3], ['cycle', 1, 999], ['score', 0, 1e9],
      ['kills', 0, 10], ['runTime', 0, 864000], ['maxCombo', 0, 1000000]
    ]
  };
  Object.assign(env, over || {});
  return env;
}

test('audit round 17: a solo picker checkpoint stores exact choices and run totals and rejects hostile data', () => {
  const env = pendingEnv();
  const ctx = loadFns(PENDING_FNS, env);
  assert.equal(ctx.rememberSoloPicker(), true, 'wave picker checkpoint is stored');
  const saved = JSON.parse(env.store.get('ironblood.pending-pick.v1'));
  assert.deepEqual(saved, {
    kind: 'wave', round: 2, wave: 1, choices: ['vigor', 'fury', 'counter'],
    cycle: 1, score: 4321, kills: 2, runTime: 30, maxCombo: 6
  });
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.readPendingPick())), saved, 'reload reads the exact checkpoint');

  // Boss picker stores gold upgrade offers and the boss-wave marker (wave 3).
  env.save.wave = 3;
  env.game.upgradeKind = 'boss';
  env.game.stageWave = 2;
  env.players[0].upgradeChoices = ['up:vigor', 'up:counter'];
  assert.equal(ctx.rememberSoloPicker(), true);
  const boss = JSON.parse(env.store.get('ironblood.pending-pick.v1'));
  assert.equal(boss.kind, 'boss');
  assert.equal(boss.wave, 3);
  assert.deepEqual(boss.choices, ['up:vigor', 'up:counter']);

  // Only solo, non-practice pickers write checkpoints.
  env.net.mode = 'host';
  assert.equal(ctx.rememberSoloPicker(), false);
  env.net.mode = 'guest';
  assert.equal(ctx.rememberSoloPicker(), false);
  env.net.mode = 'solo';
  env.game.practice = 0;
  assert.equal(ctx.rememberSoloPicker(), false);
  env.game.practice = null;

  // Validation: malformed, stale, mismatched or script-like choices are refused
  // and never grow past three distinct known boon ids.
  const base = JSON.parse(env.store.get('ironblood.pending-pick.v1'));
  const badInputs = [
    null, undefined, 'text', 42, [], {},
    Object.assign({}, base, { kind: 'other' }),
    Object.assign({}, base, { choices: [] }),
    Object.assign({}, base, { choices: ['<img src=x onerror=alert(1)>'] }),
    Object.assign({}, base, { kind: 'wave', choices: ['up:vigor'] }),
    Object.assign({}, base, { choices: ['vigor'] }),
    Object.assign({}, base, { round: 4 }),
    Object.assign({}, base, { cycle: 3 }),
    Object.assign({}, base, { wave: 2 })
  ];
  for (const bad of badInputs) assert.equal(ctx.normalizePendingPick(bad), null, 'rejects ' + JSON.stringify(bad));
  const archived = Object.assign({}, base, { kind: 'wave', choices: ['vigor', 'vigor', 'fury', 'counter', 'unknown', 7, 'up:vigor', 'whirlingSteel', 'extra'] });
  const clean = ctx.normalizePendingPick(archived);
  assert.deepEqual(Array.from(clean.choices), ['vigor', 'fury', 'counter'], 'duplicates and unknown ids are dropped at three cards');

  // Corrupt stored JSON is removed and cannot crash a reload.
  env.store.set('ironblood.pending-pick.v1', '{broken');
  assert.equal(ctx.readPendingPick(), null);
  assert.equal(env.store.has('ironblood.pending-pick.v1'), false);
});

test('audit round 17: reloading in a solo picker reopens the same picker with run totals and clears it on pick', () => {
  const store = new Map();
  const calls = { render: 0, lock: 0, hidden: [] };
  const env = pendingEnv({
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    store
  });
  env.save = { cycle: 1, highestBoss: 1, wave: 0, upgrades: ['vigor'], boonUpgrades: [], runActive: true };
  env.game = {
    practice: null, state: 'menu', upgradeKind: '', stageWave: 0, roundIndex: 0, arena: 0,
    arenaIntroLast: -1, score: 0, kills: 0, runTime: 0, maxCombo: 0, combo: 4, comboTimer: 2,
    allDownT: 0, banner: { title: 'old' }, bannerQueue: [{}], stageActive: false, stageClearT: 0,
    stageTotal: 9, stageKilled: 9, stageRespawnsLeft: 1, stageScheduledLeft: 1, stageSpawnSeq: 1,
    pendingStageWave: 0, difficulty: 'normal'
  };
  env.players = [{ upgradeChoices: ['old'], upgradePick: 'old' }];
  env.localPickerFor = () => env.players[0];
  env.arenaForBoss = () => 1;
  env.resetInput = () => {};
  env.setTouchVisible = () => {};
  env.renderUpgradeScreen = () => { calls.render++; };
  env.upgradeEl = { classList: { remove: (c) => calls.hidden.push(c) } };
  env.performance = { now: () => 500 };
  env.beginUpgradeLock = (now) => { calls.lock++; calls.lockNow = now; };
  env.hudCache = {};
  env.syncHud = () => {};
  env.clearPassiveEffects = () => {};
  env.upgradeSelIndex = 0;
  env.upgradeRenderKey = 'stale';
  env.elementPatches = [{}];
  const saved = {
    kind: 'wave', round: 1, wave: 0, choices: ['fury', 'counter', 'vigor'],
    cycle: 1, score: 4321, kills: 2, runTime: 30, maxCombo: 6
  };
  store.set('ironblood.pending-pick.v1', JSON.stringify(saved));
  const ctx = loadFns(PENDING_FNS.concat(['resumeSoloPendingPick']), env);
  assert.equal(ctx.resumeSoloPendingPick(), true, 'valid checkpoint resumes the picker');
  assert.equal(env.game.state, 'upgrade');
  assert.equal(env.game.upgradeKind, 'wave');
  assert.equal(env.game.roundIndex, 1);
  assert.equal(env.game.arena, 1);
  assert.equal(env.game.arenaIntroLast, 1, 'same-arena next boss does not replay the entrance');
  assert.equal(env.game.stageWave, 0);
  assert.equal(env.game.stageActive, true);
  assert.equal(env.game.score, 4321, 'run score restored');
  assert.equal(env.game.kills, 2, 'boss kills restored');
  assert.equal(env.game.runTime, 30, 'run time restored');
  assert.equal(env.game.maxCombo, 6, 'max combo restored');
  assert.equal(env.game.stageTotal, 0);
  assert.equal(env.game.pendingStageWave, 0);
  assert.deepEqual(Array.from(env.players[0].upgradeChoices), saved.choices, 'the same three cards reopen');
  assert.equal(env.players[0].upgradePick, null);
  assert.deepEqual(Array.from(env.game.upgradeChoices), saved.choices);
  assert.equal(calls.render, 1);
  assert.equal(calls.lock, 1);
  assert.equal(calls.lockNow, 500);
  assert.deepEqual(calls.hidden, ['hidden']);
  assert.equal(ctx.elementPatches.length, 0);
  assert.equal(store.has('ironblood.pending-pick.v1'), true, 'checkpoint stays until the pick is confirmed');

  // After the picker closes the checkpoint is cleared once; a second clear is safe.
  ctx.clearPendingPick();
  ctx.clearPendingPick();
  assert.equal(store.has('ironblood.pending-pick.v1'), false);
  assert.equal(ctx.readPendingPick(), null);

  // Boss picker checkpoint resumes with gold offers, then is not consumed by guest/practice.
  store.set('ironblood.pending-pick.v1', JSON.stringify(Object.assign({}, saved, { kind: 'boss', wave: 3, choices: ['up:fury', 'up:vigor'] })));
  env.save.wave = 3;
  env.game.state = 'menu';
  assert.equal(ctx.resumeSoloPendingPick(), true);
  assert.equal(env.game.upgradeKind, 'boss');
  assert.equal(env.game.stageActive, false);
  assert.deepEqual(Array.from(env.players[0].upgradeChoices), ['up:fury', 'up:vigor']);
  env.net.mode = 'guest';
  env.game.state = 'menu';
  assert.equal(ctx.resumeSoloPendingPick(), false);
  env.net.mode = 'solo';
  env.game.practice = 0;
  assert.equal(ctx.resumeSoloPendingPick(), false);
});

test('audit round 17: 500-boon cap picks still advance wave and boss progress for reload', () => {
  const box = {
    Core: { SAVE_UPGRADES_MAX: 500, passiveBoonIs: (id) => id === 'vigor', stageWaveIndex: (v) => Math.max(0, Math.min(2, Math.floor(Number(v) || 0))) },
    game: { practice: null, roundIndex: 3, stageWave: 2 },
    net: { mode: 'solo' }, BOSS_COUNT: 10,
    UPGRADE_BY_ID: { fury: {}, vigor: {} },
    save: { upgrades: new Array(500).fill('fury'), boonUpgrades: [], highestBoss: 3, wave: 2 },
    writes: 0, writeSave() { box.writes++; },
    localPickerFor: () => ({ classId: 'bjorn' }),
    remapUpgradeChoiceFor: (p, id) => id
  };
  vm.createContext(box);
  vm.runInContext(
    ['pushSavedUpgrade', 'localPickerFor', 'remapUpgradeChoiceFor', 'saveSoloBossUpgrade', 'saveSoloKeptPick', 'saveSoloWavePick']
      .map(functionSource).join('\n'), box);
  box.saveSoloWavePick('vigor');
  assert.equal(box.save.upgrades.length, 500, 'no boon past the cap');
  assert.equal(box.save.wave, 3, 'wave pick still saves the next wave');
  assert.equal(box.writes, 1);
  box.saveSoloKeptPick('up:vigor');
  assert.equal(box.save.upgrades.length, 500, 'passive boss boon past the cap is dropped');
  assert.equal(box.save.highestBoss, 4, 'boss pick still advances the saga');
  assert.equal(box.save.wave, 0);
  assert.equal(box.writes, 2);
});

test('audit round 17: a party rescale that rounds the boss onto the 50% floor still triggers phase 2', () => {
  let phaseChecks = 0;
  const env = {
    boss: {
      key: 'skarn', state: 'idle', cycle: 1, difficulty: 'normal', defHp: 500, order: 1,
      maxHp: 1001, hp: 501, phase: 1, pendingRage: false, tfImmune: false
    },
    game: { state: 'playing' }, players: [{}, {}], hudCache: {},
    boonScaleFor: () => ({ power: 1 }),
    difficultyFor: () => ({}),
    bossBaseHp: () => 500,
    scaledBossHp: () => 1000,
    bossDmgMul: () => 1, bossSpeedMul: () => 1, bossCastMul: () => 1,
    checkPhase: (b) => { phaseChecks++; if (b.phase === 1 && b.hp <= b.maxHp * .5) b.pendingRage = true; }
  };
  env.boss = env.boss;
  const ctx = loadFns(['rescaleBossForParty'], env);
  ctx.rescaleBossForParty(1, 2);
  assert.equal(ctx.boss.hp, 500, 'rescale rounds hp to the exact 50% floor');
  assert.equal(phaseChecks, 1, 'rescale checks the phase threshold after updating hp');
  assert.equal(ctx.boss.pendingRage, true, 'phase 2 immunity starts without waiting for another hit');
});

test('audit round 17: all ten bosses have mapped phase-2 patterns and clean once-only rage starts', () => {
  const block = source.match(/const BOSSES = \[([\s\S]*?)\n\];/);
  assert.ok(block, 'BOSSES table found');
  const entries = [...block[1].matchAll(/key: '([^']+)'[\s\S]*?rageText: (?:(?:'([^']*)')|(?:"([^"]*)"))[\s\S]*?patterns: (\[[^\]]*\]),\s*baseCount: \d+,\s*rage: (\[[^\]]*\])/g)];
  assert.equal(entries.length, 10, 'ten bosses parsed');
  const mapBlock = source.match(/const BOSS_ATTACKS = \{([\s\S]*?)\n\};/);
  assert.ok(mapBlock, 'BOSS_ATTACKS table found');
  const attackMaps = {};
  for (const line of mapBlock[1].split('\n')) {
    const m = line.match(/^\s*(\w+): \{ (.*) \},?$/);
    if (m) attackMaps[m[1]] = [...m[2].matchAll(/(\w+):/g)].map(x => x[1]);
  }
  assert.equal(Object.keys(attackMaps).length, 10);

  const env = {
    game: { time: 0, shake: 0 }, W: 1280, players: [], Sound: {}, HUD: null,
    nearestAlive: () => null, bossTfImmune: null
  };
  const ctx = loadFns(['bossTfActive', 'bossTfImmune', 'checkPhase', 'startCast', 'startRage', 'tryStartPendingRage'], env);
  const keys = [];
  for (const e of entries) {
    const key = e[1];
    keys.push(key);
    const rageText = e[2] || e[3];
    const patterns = vm.runInNewContext(e[4]);
    const rage = vm.runInNewContext(e[5]);
    assert.ok(rage.length >= patterns.length, key + ' has a full rage rotation');
    assert.ok(rageText.length > 0, key + ' has rage text');
    const mapped = attackMaps[key] || [];
    for (const act of new Set([...patterns, ...rage])) assert.ok(mapped.includes(act), key + ' maps attack ' + act);
    const b = {
      key, phase: 1, hp: 520, maxHp: 1000, state: 'idle', act: null, pendingRage: false,
      tfImmune: false, attackGap: 2.1, sinceAttack: 2.1, rageText, aura: '#ff8a3d',
      color: '#ff8a3d', castMul: 1, pace: 1, faceX: 1, fireAcc: 0, events: [], castT: 0, castDur: 0
    };
    ctx.checkPhase(b);
    assert.equal(b.pendingRage, false, key + ' stays phase 1 above half');
    b.hp = 500;
    ctx.checkPhase(b);
    assert.equal(b.pendingRage, true, key + ' queues phase 2 at half');
    assert.equal(ctx.bossTfImmune(b), true, key + ' is immune while pending');
    assert.equal(ctx.tryStartPendingRage(b), true, key + ' starts the rage cast');
    assert.equal(b.phase, 2, key + ' enters phase 2 once');
    assert.equal(b.pendingRage, false);
    assert.equal(b.state, 'cast');
    assert.equal(b.act, 'rage');
    assert.equal(ctx.bossTfImmune(b), true, key + ' is immune during the rage cast');
    ctx.checkPhase(b);
    assert.equal(b.pendingRage, false, key + ' cannot trigger phase 2 twice');
    assert.equal(ctx.tryStartPendingRage(b), false, key + ' has no second rage start');
    b.state = 'recover'; b.act = null;
    assert.equal(ctx.bossTfImmune(b), false, key + ' takes normal damage after the cast');
    assert.equal(ctx.bossTfActive(b), true);
  }
  assert.equal(new Set(keys).size, 10);
});

test('audit round 17: an in-flight shared run post survives reload and retries the same run id once', async () => {
  const start = source.indexOf('let sharedRuns = [];');
  const end = source.indexOf('\nconst game = {', start);
  assert.ok(start > 0 && end > start);
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  const calls = [];
  let release = null;
  const api = {
    mergeRuns: (a, b) => a.concat(b),
    fetchRuns: async () => [],
    submitRun: (r) => new Promise((resolve) => { calls.push(r.id); release = () => resolve(r); })
  };
  const env = {
    IB: { Leaderboard: api },
    SHARED_RUNS_MAX: 500,
    save: { discordId: '123456789012345678', name: 'RUNE' },
    localStorage,
    game: { boardOpen: null, boardHighlight: null, endInfo: null },
    net: { mode: 'host' },
    lbSyncEl: { textContent: '' },
    lbScrollEl: { scrollTop: 0 },
    lbRenderedRows: 0,
    renderRunBoard: () => {},
    lbSignInPrompt: { classList: { toggle() {} } },
    endSignInPrompt: { classList: { toggle() {} } },
    PROMPT_SIGNIN_BTNS: [],
    discordConfigured: () => true,
    syncDiscordButton: () => {},
    setDiscordStatus: () => {},
    loadRuns: () => [],
    cleanRun: (r) => (r && typeof r === 'object' ? r : null),
    flashGameNotice: () => {}
  };
  const token = Buffer.from(JSON.stringify({ exp: Date.now() + 3600000 })).toString('base64url') + '.sig';
  store.set('ironblood.discord.session', token);
  const loadBoard = () => {
    const ctx = Object.assign({}, env);
    const box = { store, localStorage };
    vm.createContext(ctx);
    vm.runInContext(
      source.slice(start, end) +
        '\nglobalThis.__board = { submitSharedRun, submitPendingEndRun, getPendingEndRun: () => pendingEndRun };',
      ctx
    );
    return { ctx, B: ctx.__board, box };
  };
  const run = { id: 'victory-reload-17', name: 'RUNE', cls: 'bjorn', score: 5000, bosses: 10, party: [], at: 1700000000000 };
  const first = loadBoard();
  first.B.submitSharedRun(run);
  assert.equal(first.B.getPendingEndRun().id, run.id, 'pending slot is written before the request starts');
  assert.ok(store.has('ironblood.pending-run.v1'), 'pending run is already on disk while the request is in flight');
  assert.deepEqual(calls, [run.id]);

  // Reload while the first request is still in flight: the same run is waiting.
  const reloaded = loadBoard();
  assert.equal(reloaded.B.getPendingEndRun().id, run.id, 'reload reads the pending run');
  assert.equal(reloaded.B.submitPendingEndRun(), true, 'boot retry posts the waiting run');
  assert.deepEqual(calls, [run.id, run.id], 'retry reuses the same run id so the ledger cannot duplicate it');
  release();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(reloaded.B.getPendingEndRun(), null, 'success clears the pending slot');
  assert.equal(store.has('ironblood.pending-run.v1'), false);
  reloaded.ctx.flashGameNotice = () => {};
  assert.match(functionSource('resetStartRunState'), /setPendingEndRun\(null\)/, 'a fresh run start clears a waiting old run');
});

test('audit round 17: every saved setting survives a parse and rewrite round trip', () => {
  const opts = {
    upgradeIds: ['vigor', 'fury'], classIds: ['bjorn', 'astrid', 'halvar', 'sigrun'],
    difficultyIds: ['easy', 'normal', 'hard'], bossCount: 10, nameMax: 14
  };
  const raw = JSON.stringify({
    version: Core.SAVE_VERSION, cycle: 3, highestBoss: 4, wave: 2, runActive: true,
    upgrades: ['vigor'], boonUpgrades: ['fury'], name: 'RUNE', class: 'sigrun', difficulty: 'hard',
    blood: false, crt: false, fringe: false, glass: false, bloom: false,
    controlsShown: false, bestScore: 123456, musicVol: 33, sfxVol: 44,
    boonsSeen: ['vigor'], boonsPicked: ['fury'], boonsSeenList: [], boonsPickedList: [],
    discordId: '123456789012345678'
  });
  const parsed = Core.parseSave(raw, opts);
  const again = Core.parseSave(JSON.stringify(parsed), opts);
  assert.equal(again.musicVol, 33);
  assert.equal(again.sfxVol, 44);
  assert.equal(again.crt, false);
  assert.equal(again.fringe, false);
  assert.equal(again.glass, false);
  assert.equal(again.bloom, false);
  assert.equal(again.blood, false);
  assert.equal(again.difficulty, 'hard');
  assert.equal(again.class, 'sigrun');
  assert.equal(again.name, 'RUNE');
  assert.equal(again.controlsShown, false);
  assert.equal(again.bestScore, 123456);
  assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(parsed)));
});
