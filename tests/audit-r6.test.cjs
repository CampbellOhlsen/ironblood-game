'use strict';

// Audit round 6 regression tests: paused co-op boss rescale, guest co-op save
// protection, expired Discord tokens, persisted/retried score posts, one-shot
// audio unlock errors, co-op guest cues, reduced-motion ground FX, bounded
// art caches and mid-run party damage verification.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const audioSrc = fs.readFileSync(path.join(root, 'js/audio.js'), 'utf8');
const artSrc = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const fxSrc = fs.readFileSync(path.join(root, 'js/fxart.js'), 'utf8');
const workerSrc = fs.readFileSync(path.join(root, 'presence/worker.js'), 'utf8');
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
  const ctx = Object.assign({ console, Number, Math, String, JSON, Date }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => functionSource(n)).join(LF), ctx);
  return ctx;
}

function loadBoard(api, overrides) {
  const start = source.indexOf('let sharedRuns = [];');
  const end = source.indexOf('\nconst game = {', start);
  assert.ok(start > 0 && end > start);
  const ctx = Object.assign({
    IB: { Leaderboard: api },
    SHARED_RUNS_MAX: 500,
    save: { discordId: '123456789012345678', name: 'RUNE' },
    localStorage: { getItem: () => null },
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
    cleanRun: r => (r && typeof r === 'object' ? r : null)
  }, overrides || {});
  vm.createContext(ctx);
  vm.runInContext(
    source.slice(start, end) +
      '\nglobalThis.__board = { submitSharedRun, submitPendingEndRun, getPendingEndRun: () => pendingEndRun, getRuns: () => sharedRuns, getState: () => sharedBoardState };',
    ctx
  );
  return { ctx, B: ctx.__board };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('round 6: a guest leaving while the host is paused rescales the boss for the remaining party', () => {
  const calls = [];
  const p = { name: 'GUEST', x: 0, y: 0 };
  const ctx = loadFns(['removePlayerBoardRows', 'removePlayerFromRaid'], {
    players: [{ name: 'HOST' }, p],
    game: { state: 'paused', allDownT: 0 },
    clearPlayerAttachedEffects() {},
    rescaleBossForParty: (a, b) => calls.push([a, b]),
    addFloating() {},
    alivePlayers: () => [{ name: 'HOST' }],
    hudCache: { party: 'old', trial: 'old', boss: 0 },
    syncHud() {},
    hostSendSnapshot() {}
  });
  ctx.removePlayerFromRaid(p);
  assert.deepEqual(calls, [[2, 1]], 'boss HP and party scaling drop back to one player');
  assert.equal(ctx.players.length, 1);
  assert.equal(ctx.hudCache.party, '', 'party HUD cache is invalidated');
  assert.equal(ctx.hudCache.boss, -1);
});

test('round 6: a co-op guest does not overwrite an active solo run on disk when the raid starts', () => {
  const resets = [];
  const save = { runActive: true, cycle: 3, upgrades: ['vigor'], boonUpgrades: [], wave: 2, surges: [], highestBoss: 4, class: 'bjorn' };
  const ctx = loadFns(['guestRaidClass', 'clearGuestMemorySaga', 'resetGuestRaidOnStart'], {
    net: { pvp: false, pickClass: 'astur' },
    guestArrivedFromLobby: () => true,
    CLASS_BY_ID: { halvar: { id: 'halvar' } },
    save,
    game: { cycle: 3 },
    surgeQueue: [1],
    hudCache: { boss: 0, trial: 'x', boons: 'x', cycle: 'x', boonHint: 'x', bossName: 'x' },
    guestKeptSoloSave: false,
    resetSagaProgress: () => resets.push('reset'),
    writeSave: () => resets.push('write'),
    getLocalPlayer: () => ({ classId: 'halvar' })
  });
  ctx.resetGuestRaidOnStart('lobby');
  assert.equal(ctx.guestKeptSoloSave, true, 'active solo save is marked for protection');
  assert.equal(resets.length, 0, 'guest start neither resets nor writes the solo save');
  assert.equal(save.runActive, true);
  assert.equal(ctx.game.cycle, 1, 'guest run cycle is fresh in memory');
  assert.equal(ctx.surgeQueue.length, 0);
  assert.equal(ctx.hudCache.boss, -1);
});

test('round 6: resetSagaProgress restores the protected solo save instead of wiping it', () => {
  const calls = [];
  const save = { runActive: false, cycle: 1 };
  const stored = { runActive: true, cycle: 3, highestBoss: 4 };
  const ctx = loadFns(['resetSagaProgress'], {
    guestKeptSoloSave: true,
    saveCleared: true,
    save,
    applyFreshSaga: () => calls.push('fresh'),
    applyParsedSave: (out, s) => { out.cycle = s.cycle; out.runActive = s.runActive; calls.push('restore'); },
    loadSave: () => stored
  });
  ctx.resetSagaProgress();
  assert.deepEqual(calls, ['restore'], 'storage copy is reloaded, not replaced with a fresh saga');
  assert.equal(save.cycle, 3);
  assert.equal(save.runActive, true);
  assert.equal(ctx.guestKeptSoloSave, false, 'protection is consumed once');
  assert.equal(ctx.saveCleared, false);
});

test('round 6: an expired Discord session does not keep the name locked after reload', () => {
  const old = Buffer.from(JSON.stringify({ sub: '123456789012345678', exp: Date.now() - 60000 })).toString('base64url');
  const fresh = Buffer.from(JSON.stringify({ sub: '123456789012345678', exp: Date.now() + 3600000 })).toString('base64url');
  let token = old + '.sig';
  const ctx = loadFns(['discordTokenFresh', 'readDiscordToken', 'discordLocked'], {
    DISCORD_SESSION_KEY: 'ironblood.discord.session',
    DISCORD_TOKEN_RE: /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
    localStorage: { getItem: () => token },
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    save: { discordId: '123456789012345678', name: 'ragnar' }
  });
  assert.equal(ctx.readDiscordToken(), '', 'expired token is refused on read');
  assert.equal(ctx.discordLocked(), false, 'expired session no longer locks the name');
  token = fresh + '.sig';
  assert.equal(ctx.readDiscordToken(), token);
  assert.equal(ctx.discordLocked(), true);
});

test('round 6: a waiting finished run survives reload and a failed network submit keeps it for retry', async () => {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  const submitted = [];
  let failNetwork = false;
  const api = {
    mergeRuns: (a, b) => a.concat(b),
    fetchRuns: async () => [],
    submitRun: async (r) => {
      if (failNetwork) throw new Error('network down');
      submitted.push(r.id);
      return r;
    }
  };
  const run = { id: 'waiting-r6', name: 'RUNE', cls: 'bjorn', score: 500, bosses: 1, party: [], at: 1700000000000 };
  const first = loadBoard(api, { save: { discordId: '', name: 'RUNE' }, localStorage });
  first.B.submitSharedRun(run);
  assert.equal(first.B.getPendingEndRun().id, 'waiting-r6');
  assert.ok(store.has('ironblood.pending-run.v1'), 'pending run is persisted');
  // Reload with the same storage, now signed in, and fail the network once.
  const token = Buffer.from(JSON.stringify({ exp: Date.now() + 3600000 })).toString('base64url') + '.sig';
  store.set('ironblood.discord.session', token);
  const reloaded = loadBoard(api, { save: { discordId: '123456789012345678', name: 'RUNE' }, localStorage });
  assert.equal(reloaded.B.getPendingEndRun().id, 'waiting-r6', 'pending run is loaded after reload');
  failNetwork = true;
  assert.equal(reloaded.B.submitPendingEndRun(), true);
  await flush(); await flush();
  assert.equal(reloaded.B.getPendingEndRun().id, 'waiting-r6', 'network failure keeps the pending run');
  assert.ok(store.has('ironblood.pending-run.v1'));
  failNetwork = false;
  assert.equal(reloaded.B.submitPendingEndRun(), true);
  await flush(); await flush();
  assert.deepEqual(submitted, ['waiting-r6'], 'successful retry posts exactly once');
  assert.equal(reloaded.B.getPendingEndRun(), null);
  assert.equal(store.has('ironblood.pending-run.v1'), false, 'successful post clears stored pending run');
});

test('round 6: audio unlock failure is reported once and never repeats on later gestures', () => {
  const listeners = {};
  const errors = [];
  const ctx = {
    window: { addEventListener(type, fn) { listeners[type] = fn; } },
    document: { readyState: 'complete', addEventListener() {}, getElementById() { return null; }, visibilityState: 'visible' },
    localStorage: { getItem() { return null; }, setItem() {} },
    fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }),
    IB: { Core: { volumePanelKey: () => '' } }
  };
  vm.createContext(ctx);
  vm.runInContext(audioSrc, ctx);
  const audio = ctx.IB.Audio;
  audio.onAudioError = () => errors.push('err');
  for (let i = 0; i < 3; i++) listeners.pointerdown();
  listeners.keydown(); listeners.mousedown();
  assert.equal(errors.length, 1, 'unavailable audio only reports once');
  const st = audio.state();
  assert.equal(st.loadErrors.length, 1, 'loadErrors does not grow per gesture');
  assert.equal(st.unlocked, false);
});

test('round 6: co-op guest FX plays hit, hurt, kill, boss spawn and local pickup cues', () => {
  const plays = [];
  const ctx = loadFns(['guestFxHit', 'guestFxHurt', 'guestFxKill', 'guestFxBossSpawn', 'guestFxPickup'], {
    Sound: { sfx: (n) => plays.push(n) },
    BOSSES: [{ key: 'skarn' }],
    net: { myId: 2 },
    hitSparks() {}, spawnBlood() {}, sparkBurst() {}, shardBurst() {}, guestKillBurst: () => ({ smoke: '#1', shard: '#2', size: 1 }),
    smokePuff() {}, IB: {}
  });
  ctx.guestFxHit({ x: 0, y: 0, h: 0 });
  ctx.guestFxHurt({ x: 0, y: 0 });
  ctx.guestFxKill({ x: 0, y: 0, k: 'melee' });
  ctx.guestFxKill({ x: 0, y: 0, k: 'skarn' });
  ctx.guestFxBossSpawn();
  ctx.guestFxPickup({ w: 1 });
  ctx.guestFxPickup({ w: 2 });
  assert.deepEqual(plays, ['enemyHit', 'hurt', 'enemyDeath', 'bossDeath', 'bossSpawn', 'healthPickup']);
});

test('round 6: reduced motion freezes ground FX animation while normal motion keeps game time', () => {
  assert.match(functionSource('drawFloorBackdrop'), /const fxT = reducedMotion\(\) \? 0 : game\.time;/);
  assert.equal(functionSource('drawFloorBackdrop').split('Art.drawGroundFx(c, game.arena, fxT)').length - 1, 2);
  const calls = [];
  const mk = (reduced) => loadFns(['drawFloorBackdrop'], {
    reducedMotion: () => reduced,
    game: { time: 42, arena: 2 },
    Art: { drawBackdrop() {}, drawGroundFx: (c, a, t) => calls.push(t) }
  }).drawFloorBackdrop({}, 1);
  mk(false);
  mk(true);
  assert.deepEqual(calls, [42, 0]);
});

test('round 6: art color and boss-FX off-plan caches stay bounded', () => {
  assert.match(artSrc, /if \(rgbaRgbCache\.size >= 512\) rgbaRgbCache\.clear\(\);/);
  assert.match(fxSrc, /if \(Object\.keys\(offPlan\)\.length > 64\) delete offPlan\[Object\.keys\(offPlan\)\[0\]\];/);
});

let cachedWorker = null;
async function loadWorker() {
  if (cachedWorker) return cachedWorker;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-audit6-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, workerSrc);
  try {
    cachedWorker = await import(pathToFileURL(file).href);
    return cachedWorker;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('round 6: worker accepts a valid co-op finish whose party grew during the raid', async () => {
  const T = (await loadWorker()).__test;
  const solo = T.coopDamageRange(1, 1, 'normal', 1);
  const duo = T.coopDamageRange(1, 2, 'normal', 1);
  assert.ok(solo.min < duo.min, 'one-player damage floor is below the two-player floor');
  const total = solo.min + 100;
  const run = {
    cycle: 1, diff: 'normal', bosses: 1, score: T.minKillScore(1), at: Date.now(),
    party: [{ dmg: Math.floor(total / 2) }, { dmg: Math.ceil(total / 2) }]
  };
  assert.equal(T.runRejectError(run, Date.now()), '', 'hot-joined co-op run passes verification');
  run.party[0].dmg -= 200; run.party[1].dmg -= 200;
  assert.equal(T.runRejectError(run, Date.now()), 'party_damage_mismatch', 'damage below any possible party size is still rejected');
});
