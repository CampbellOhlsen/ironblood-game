'use strict';

// Round 4 audit regressions: practice replays never write the saga save, every
// wave spawn keeps its clear gap, hostile snapshot rows/end copy strip format
// controls, two tabs share one run lock, Discord redeem defaults to 8 s, names
// stay clean on every path and modal Tab traps keep their priority.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const Core = require('../js/core.js');
const D = require('../js/discord.js');

const root = path.resolve(__dirname, '..');
const gameSrc = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');

function functionSource(name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(gameSrc);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = gameSrc.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < gameSrc.length; i++) {
    const c = gameSrc[i], n = gameSrc[i + 1];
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
      if (depth === 0) return gameSrc.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadBoonHistory(sandboxExtra) {
  const sameLine = gameSrc.slice(gameSrc.indexOf('const sameIdList'), gameSrc.indexOf('function seedPlayerBoonHistory'));
  const code = [
    sameLine,
    functionSource('saveBoonHistory'),
    functionSource('seedPlayerBoonHistory'),
    functionSource('rememberOfferedBoon'),
    functionSource('markBoonOffered'),
    functionSource('markBoonPicked')
  ].join('\n');
  const sandbox = Object.assign({
    Core,
    UPGRADE_IDS: ['fury', 'thorns', 'rage'],
    save: { boonsSeen: [], boonsPicked: [] },
    game: { practice: null },
    net: { mode: 'solo' },
    players: [],
    writeSave: () => { sandbox.writeSaves++; return true; },
    writeSaves: 0
  }, sandboxExtra);
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

test('round 4 fix: practice replays never write the save or boon history', () => {
  const box = loadBoonHistory();
  assert.match(functionSource('saveBoonHistory'), /if \(game\.practice != null\) return false;/,
    'practice guard is the first check');
  const p = { boonsSeen: [], boonsPicked: [] };
  box.players[0] = p;
  box.game.practice = 7;
  box.markBoonOffered(p, ['fury', 'thorns', 'up:fire', 'bogus']);
  box.markBoonPicked(p, 'fury');
  box.markBoonPicked(p, 'up:fire');
  assert.deepEqual(p.boonsSeen, ['fury', 'thorns', 'bogus'], 'replay session history still updates in memory');
  assert.deepEqual(p.boonsPicked, ['fury']);
  assert.equal(box.writeSaves, 0, 'practice replay never calls writeSave');
  assert.deepEqual(box.save.boonsSeen, [], 'saved seen history stays untouched');
  assert.deepEqual(box.save.boonsPicked, [], 'saved picked history stays untouched');

  // Outside practice the same calls update the save and write it once per change.
  box.game.practice = null;
  box.save.boonsSeen = ['rage'];
  const p2 = { boonsSeen: [], boonsPicked: [] };
  box.players[0] = p2;
  box.seedPlayerBoonHistory(p2);
  assert.deepEqual(p2.boonsSeen, ['rage'], 'solo runs still seed from saved history');
  box.markBoonOffered(p2, ['fury', 'thorns']);
  assert.equal(box.writeSaves, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(box.save.boonsSeen)), ['rage', 'fury', 'thorns']);
  box.markBoonOffered(p2, ['fury', 'thorns']);
  assert.equal(box.writeSaves, 1, 'unchanged history does not write again');
  box.markBoonPicked(p2, 'thorns');
  assert.equal(box.writeSaves, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(box.save.boonsPicked)), ['thorns']);

  // Guests never write the host's local save.
  box.net.mode = 'guest';
  box.markBoonOffered(p2, ['rage']);
  box.markBoonPicked(p2, 'rage');
  assert.equal(box.writeSaves, 2, 'guest boon marks do not write the local save');
});

test('carried boon list stops at the 500 cap used by save loading', () => {
  assert.equal(Core.SAVE_UPGRADES_MAX, 500, 'Core exports the save cap');
  const box = {
    Core, game: { practice: null, roundIndex: 3 }, net: { mode: 'solo' }, BOSS_COUNT: 10,
    UPGRADE_BY_ID: { fury: {}, vigor: {}, whetstone: {} },
    save: { upgrades: new Array(500).fill('fury'), boonUpgrades: [], highestBoss: 3 },
    writeSaves: 0, writeSave() { box.writeSaves++; }
  };
  vm.createContext(box);
  vm.runInContext(functionSource('pushSavedUpgrade') + '\n' + functionSource('localPickerFor') + '\n' + functionSource('remapUpgradeChoiceFor') + '\n' + functionSource('saveSoloBossUpgrade') + '\n' + functionSource('saveSoloKeptPick') + '\n' + functionSource('saveSoloWavePick'), box);
  box.game.stageWave = 2;
  box.saveSoloWavePick('vigor');
  assert.equal(box.save.upgrades.length, 500, 'wave pick at the cap does not grow the save');
  assert.equal(box.save.wave, 3, 'wave progress still advances at the cap');
  assert.equal(box.writeSaves, 1);
  box.saveSoloKeptPick('vigor');
  assert.equal(box.save.upgrades.length, 500, 'boss pick at the cap does not grow the save');
  assert.equal(box.save.highestBoss, 4, 'boss progress still advances at the cap');
  assert.equal(box.writeSaves, 2);
  box.saveSoloKeptPick('up:whetstone');
  assert.deepEqual(JSON.parse(JSON.stringify(box.save.boonUpgrades)), ['whetstone']);
  assert.equal(box.save.upgrades.length, 500);
  assert.equal(box.writeSaves, 3);

  box.save.upgrades = new Array(499).fill('fury');
  box.saveSoloWavePick('vigor');
  assert.equal(box.save.upgrades.length, 500, 'the 500th boon is still stored');
  assert.equal(box.save.upgrades[499], 'vigor');
  assert.equal(box.writeSaves, 4);
  box.save.upgrades = new Array(499).fill('fury');
  box.saveSoloKeptPick('vigor');
  assert.equal(box.save.upgrades.length, 500, 'the 500th boss boon is still stored');
  assert.equal(box.writeSaves, 5);

  const opts = { upgradeIds: ['fury'], difficultyIds: ['normal'], classIds: ['bjorn'], bossCount: 10, nameMax: 14 };
  const raw = JSON.stringify({ version: Core.SAVE_VERSION, cycle: 1, highestBoss: 0, bestScore: 0,
    class: 'bjorn', difficulty: 'normal', name: 'SOAK', upgrades: new Array(501).fill('fury'),
    boonsSeen: [], boonsPicked: [], boonUpgrades: [], runActive: false, blood: true, controlsShown: true, musicVol: 100, sfxVol: 100 });
  assert.equal(Core.parseSave(raw, opts).upgrades.length, 500, 'reload keeps the same 500 cap');
});

test('spawn planner keeps player clear space, body gap, blockers and arena edge', () => {
  const arena = Core.ARENA_FLOOR_DEFAULT;
  const gap = 24, pad = 4, clear = 150;
  const players = [{ x: 220, y: 462 }, { x: 420, y: 520 }, { x: 850, y: 500 }, { x: 1060, y: 462 }];
  for (const mode of ['seeded', 'degenerate']) {
    const check = (cycle, party, wave, blockers) => {
      const spec = Core.stageWaveSpec(cycle, party, wave);
      const radii = Array.from({ length: spec.count }, (_, i) => (i < spec.rangedCount ? 20 : 22));
      let seed = cycle * 100 + party * 10 + wave + 1;
      const random = mode === 'degenerate' ? () => 0 : () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const pts = Core.placeStageSpawns({
        arena, players: players.slice(0, party), radii, obstacles: [], blockers,
        minPlayerDist: clear, gap, tries: 48, random
      });
      assert.equal(pts.length, radii.length, mode + ' returns every spawn');
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], r = radii[i];
        const rx = arena.rx - r - pad, ry = arena.ry - r - pad;
        const nx = (p.x - arena.cx) / rx, ny = (p.y - arena.cy) / ry;
        assert.ok(nx * nx + ny * ny <= 1 + 1e-9, mode + ' spawn stays inside the arena edge');
        for (const pl of players.slice(0, party)) {
          assert.ok(Math.hypot(pl.x - p.x, pl.y - p.y) >= clear - 1e-6, mode + ' spawn clears players');
        }
        for (const b of blockers) {
          assert.ok(Math.hypot(b.x - p.x, b.y - p.y) >= r + b.r + gap - 1e-6, mode + ' spawn clears live blockers');
        }
        for (let j = 0; j < i; j++) {
          assert.ok(Math.hypot(pts[j].x - p.x, pts[j].y - p.y) >= r + radii[j] + gap - 1e-6,
            mode + ' spawns keep the body gap');
        }
      }
    };
    for (let cycle = 1; cycle <= 3; cycle++) {
      for (let party = 1; party <= 4; party++) {
        for (let wave = 0; wave < 3; wave++) {
          check(cycle, party, wave, []);
          if (mode === 'seeded') check(cycle, party, wave, [{ x: 640, y: 462, r: 22 }]);
        }
      }
    }
  }
});

test('hostile snapshot rows and end copy strip format controls and cap lists', () => {
  const sandbox = {
    Core,
    cleanPlayerName: Core.cleanPlayerName,
    CLASS_BY_ID: { bjorn: {}, freya: {} },
    maxPlayers: () => 4
  };
  vm.createContext(sandbox);
  const names = ['snapList', 'finiteOr', 'snapColor', 'sanitizeBoardRow', 'sanitizeBoard',
    'sanitizeRosterRow', 'sanitizeRoster', 'endCopyText'];
  for (const name of names) vm.runInContext(functionSource(name), sandbox);
  const json = (value) => JSON.parse(JSON.stringify(value));

  assert.deepEqual(json(vm.runInContext('snapList("nope", 160)', sandbox)), []);
  assert.equal(vm.runInContext('snapList(Array.from({ length: 500 }, (_, i) => i), 160).length', sandbox), 160);
  assert.equal(vm.runInContext('snapList(Array.from({ length: 500 }, (_, i) => i), 160)[159]', sandbox), 159);
  assert.equal(vm.runInContext('finiteOr(NaN, 7)', sandbox), 7);
  assert.equal(vm.runInContext('finiteOr(Infinity, 7)', sandbox), 7);
  assert.equal(vm.runInContext('finiteOr("12", 7)', sandbox), 12);
  assert.equal(vm.runInContext('finiteOr({}, 7)', sandbox), 7);
  assert.equal(vm.runInContext('snapColor("#ff0000", "#fff")', sandbox), '#ff0000');
  assert.equal(vm.runInContext('snapColor("url(javascript:alert(1))", "#fff")', sandbox), '#fff');

  assert.equal(vm.runInContext('sanitizeBoardRow(null)', sandbox), null);
  const row = json(vm.runInContext(
    'sanitizeBoardRow({ kind: "evil", name: "<img src=x>\\u202E Al\\u200Bice\\u0000", color: "url(x)", amount: -50, share: 9 })',
    sandbox));
  assert.deepEqual(row, { kind: 'env', name: 'img src=x Alice', color: '#b5382c', amount: 0, share: 1 });
  assert.equal(vm.runInContext('sanitizeBoardRow({ name: "A\\u202EB", amount: "NaN", share: "x" }).share', sandbox), 0);

  const board = json(vm.runInContext(
    'sanitizeBoard({ rows: Array.from({ length: 100 }, (_, i) => ({ kind: "players", name: "P" + i, amount: 2, share: 0.01 })), total: "bad" })',
    sandbox));
  assert.equal(board.rows.length, 64, 'damage board rows are capped');
  assert.equal(board.total, 128, 'bad total falls back to the capped row sum');
  assert.equal(vm.runInContext('sanitizeBoard({ rows: "nope" })', sandbox), null);

  const roster = json(vm.runInContext('sanitizeRoster([' +
    '{ slot: 0, id: 1, name: "\\u202EAl\\u200Bice", color: "#abc", cl: "bjorn" },' +
    '{ slot: 1, id: 4, name: "Bob", color: "red;x", cl: "wizard" },' +
    '{ slot: 2, id: 5, name: "Cara", color: "#def", cl: "freya" },' +
    '{ slot: 3, id: 6, name: "Dan", color: "#def", cl: "freya" },' +
    '{ slot: 0, id: 2, name: "Dup", color: "#abc", cl: "bjorn" },' +
    '{ slot: 4, id: 7, name: "Extra", color: "#def", cl: "freya" }])', sandbox));
  assert.equal(roster.length, 4, 'roster keeps at most four seats');
  assert.equal(roster[0].name, 'Alice');
  assert.equal(roster[1].name, 'Bob');
  assert.equal(roster[1].color, '#d9c49b');
  assert.equal(roster[1].cl, null);
  assert.equal(roster[2].cl, 'freya');
  const sparse = json(vm.runInContext('sanitizeRoster([' +
    '{ slot: 0, id: 1, name: "Alice", color: "#abc", cl: "bjorn" },' +
    '{ slot: 0, id: 2, name: "Dup", color: "#abc", cl: "bjorn" },' +
    '{ slot: 9, id: 3, name: "BadSlot", color: "#abc", cl: "bjorn" },' +
    '{ slot: 1, id: 4, name: "Bob", color: "#abc", cl: "bjorn" }])', sandbox));
  assert.equal(sparse.length, 2, 'duplicate seats and out-of-range slots are dropped');

  assert.equal(vm.runInContext('endCopyText("<b>A\\u202EB\\u200B\\u0000</b>", 20, "")', sandbox), 'bAB/b');
  assert.equal(vm.runInContext('endCopyText(42, 20, "fallback")', sandbox), 'fallback');
  assert.equal(vm.runInContext('endCopyText("abcdefghij", 4, "")', sandbox), 'abcd');
  assert.match(functionSource('sanitizeBoardRow'), /cleanPlayerName\(/, 'board names use the shared name cleaner');
});

function loadRunLock(extra) {
  const start = gameSrc.indexOf('const SOLO_RUN_LOCK');
  const end = gameSrc.indexOf('function onNewCycle()');
  assert.ok(start > 0 && end > start);
  const code = gameSrc.slice(start, end) + '\nthis.api = { soloRunLockAvailable, releaseSoloRunLock, showSoloRunLockBusy, soloRunLockNeeded, withSoloRunLock }; this.getHeld = () => soloRunLockHeld; this.getPending = () => soloRunLockPending;';
  const sandbox = Object.assign({
    net: { mode: 'solo' },
    game: { state: 'menu' },
    navigator: {},
    menuEl: { classList: { contains: (c) => c !== 'hidden' } },
    setMenuStatus: () => {},
    flashGameNotice: () => {}
  }, extra);
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

test('two tabs share one solo run lock and the second tab waits until release', async () => {
  let owner = null;
  const requests = [];
  const manager = {
    request(name, opts, cb) {
      requests.push({ name, opts });
      if (owner) {
        if (opts && opts.ifAvailable) return Promise.resolve(cb(null));
        return new Promise((resolve) => { throw new Error('unexpected queued lock'); });
      }
      owner = name;
      let result;
      try { result = cb({ name }); } catch (err) { owner = null; throw err; }
      return Promise.resolve(result).then((v) => { owner = null; return v; }, (err) => { owner = null; throw err; });
    }
  };
  const mk = (messages) => loadRunLock({
    navigator: { locks: manager },
    setMenuStatus: (msg, kind) => messages.push({ msg, kind }),
    flashGameNotice: (msg, kind) => messages.push({ msg, kind })
  });

  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const msgsA = [], msgsB = [];
  const A = mk(msgsA), B = mk(msgsB);
  let startsA = 0, startsB = 0;
  A.api.withSoloRunLock(() => { startsA++; A.game.state = 'playing'; });
  assert.equal(startsA, 1);
  assert.equal(A.getHeld(), true);
  assert.equal(owner, 'ironblood-solo-run');
  assert.equal(requests[0].opts.ifAvailable, true);

  B.api.withSoloRunLock(() => { startsB++; B.game.state = 'playing'; });
  assert.equal(startsB, 0, 'second tab cannot start while the first holds the lock');
  assert.equal(B.getHeld(), false);
  await flush();
  assert.match(msgsB[0].msg, /already active in another tab/);
  assert.equal(msgsB[0].kind, 'err');
  assert.equal(owner, 'ironblood-solo-run', 'first tab keeps the lock');

  A.api.releaseSoloRunLock();
  await flush();
  assert.equal(owner, null, 'releasing the first tab frees the shared lock');
  B.api.withSoloRunLock(() => { startsB++; B.game.state = 'playing'; });
  assert.equal(startsB, 1, 'second tab starts once the first releases');
  assert.equal(B.getHeld(), true);
  assert.equal(owner, 'ironblood-solo-run');
  B.api.releaseSoloRunLock();
  await flush();
  assert.equal(owner, null);

  // A start that backs out (for example the name prompt) releases at once.
  const C = mk([]), D = mk([]);
  let startsC = 0, startsD = 0;
  C.api.withSoloRunLock(() => { startsC++; });
  await flush();
  assert.equal(startsC, 1);
  assert.equal(C.getHeld(), false);
  assert.equal(owner, null, 'early return releases the shared lock');
  D.api.withSoloRunLock(() => { startsD++; D.game.state = 'playing'; });
  assert.equal(startsD, 1);
  D.api.releaseSoloRunLock();
});

test('Discord code redemption uses an 8 s default timeout and aborts the hung request', async () => {
  assert.match(fs.readFileSync(path.join(root, 'js/discord.js'), 'utf8'),
    /const REDEEM_TIMEOUT_MS = 8000;/, 'default redeem timeout is 8 seconds');
  const origin = 'https://campbellohlsen.github.io';
  const workerOrigin = new URL(D.WORKER_BASE).origin;
  const listeners = [];
  const addListener = (type, fn) => { if (type === 'message') listeners.push(fn); };
  const removeListener = (type, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
  const popup = { closed: false };
  let opened = null, fetchCount = 0, signal = null;
  let nextTimer = 1;
  const timers = new Map(), intervals = new Map();
  const delays = [];
  const auth = D.createDiscordAuth({
    clientId: '123456789012345678', workerBase: D.WORKER_BASE,
    openPopup: (url) => { opened = url; return popup; },
    addListener, removeListener,
    fetchFn: (url, init) => { fetchCount++; signal = init && init.signal; return new Promise(() => {}); },
    setTimeout: (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); delays.push(ms); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    setInterval: (fn, ms) => { const id = nextTimer++; intervals.set(id, { fn, ms }); return id; },
    clearInterval: (id) => { intervals.delete(id); }
  });
  const pending = auth.signIn(origin);
  const nonce = new URL(opened).searchParams.get('nonce');
  assert.equal(listeners.length, 1);
  listeners[0]({ origin: workerOrigin, data: { type: D.MSG_TYPE, nonce, ok: true, code: 'c'.repeat(40) } });
  assert.equal(auth.isPending(), true);
  const redeemTimers = [...timers.entries()].filter(([, t]) => t.ms === 8000);
  assert.equal(redeemTimers.length, 1, 'the redeem request gets a single 8000 ms timer');
  assert.ok(delays.includes(8000), '8000 ms is the redeem timeout delay');
  assert.equal(fetchCount, 1);
  timers.delete(redeemTimers[0][0]);
  redeemTimers[0][1].fn();
  const result = await pending;
  assert.deepEqual(result, { ok: false, error: 'failed' });
  assert.equal(auth.isPending(), false, 'pending sign-in is cleared');
  assert.equal(listeners.length, 0, 'message listener is removed');
  assert.equal(timers.size, 0, 'timers are cleared after settle');
  assert.equal(intervals.size, 0, 'poll interval is cleared after settle');
  assert.ok(signal && signal.aborted, 'hung redeem request is aborted');
});

test('names stay clean in room resolution, saved runs, worker runs and Discord', async () => {
  const dirty = '  Ragn\u202Ear\u0000\t<img>  ';
  assert.deepEqual(Core.resolvePlayerName(dirty, 'Bjorn', () => true), { name: 'Ragnarimg', rejected: false });
  assert.deepEqual(Core.resolvePlayerName('   ', 'B\u202Eorn', () => true), { name: 'Born', rejected: false });
  assert.deepEqual(Core.resolvePlayerName('Bad', 'Bjorn', (n) => n !== 'Bad'), { name: 'Bjorn', rejected: true });
  assert.deepEqual(Core.resolvePlayerName('A'.repeat(100000), 'Bjorn', () => true),
    { name: 'A'.repeat(14), rejected: false });
  assert.equal(Core.resolvePlayerName('<>\u200B\u2066', 'Bjorn', () => true).name, 'Bjorn');

  const opts = {
    upgradeIds: ['fury'], difficultyIds: ['normal'], classIds: ['bjorn'], bossCount: 10,
    nameMax: 14, nameAllowed: (n) => n !== 'Ragnarimg'
  };
  const raw = JSON.stringify({
    version: Core.SAVE_VERSION, cycle: 1, highestBoss: 0, bestScore: 10, class: 'bjorn',
    difficulty: 'normal', name: dirty, upgrades: [], boonsSeen: [], boonsPicked: [],
    boonUpgrades: [], runActive: false, blood: true, controlsShown: false, musicVol: 100, sfxVol: 100
  });
  const parsed = Core.parseSaveState(raw, Object.assign({}, opts, { nameAllowed: () => true }));
  assert.equal(parsed.damaged, false);
  assert.equal(parsed.value.name, 'Ragnarimg', 'saved name is cleaned');
  assert.equal(parsed.value.nameRejected, false);
  const blocked = Core.parseSaveState(raw, opts);
  assert.equal(blocked.value.name, '', 'blocked saved name is cleared');
  assert.equal(blocked.value.nameRejected, true, 'blocked saved name is flagged');

  assert.equal(D.cleanDiscordUsername('<b>\u202ERag\u200Bnar\u0000\t</b>'), 'bRagnar/b');
  assert.equal(D.cleanDiscordUsername('  RAGNAR  '), 'RAGNAR');

  const src = fs.readFileSync(path.join(root, 'presence/worker.js'), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-r4-worker-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, src);
  let mod;
  try {
    mod = await import(pathToFileURL(file).href);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const T = mod.__test;
  const run = T.sanitizeRun({
    id: 'run-round4', name: dirty, score: 100, bosses: 2,
    party: [{ name: dirty, cls: 'bjorn', dmg: 12 }, { name: '\u202E\u200B', cls: 'freya', dmg: 'x' }]
  });
  assert.equal(run.name, 'Ragnarimg');
  assert.equal(run.party[0].name, 'Ragnarimg');
  assert.equal(run.party[1].name, 'VIKING', 'blank/dirty party names fall back');
  assert.equal(run.party[1].dmg, 0);
  assert.equal(T.cleanRunName('  \u202E\t<>  '), 'VIKING');
});

test('modal Tab traps keep priority, handle empty dialogs and ignore other keys', () => {
  const doc = { activeElement: null };
  const flags = { intro: false, quit: false, endRun: false };
  const introEl = { id: 'intro' }, quitEl = { id: 'quit' }, endRunEl = { id: 'end' };
  const sandbox = {
    document: doc,
    controlsIntroEl: introEl, quitConfirmEl: quitEl, endRunConfirmEl: endRunEl,
    controlsIntroOpen: () => flags.intro,
    isQuitConfirmOpen: () => flags.quit,
    isEndRunConfirmOpen: () => flags.endRun
  };
  vm.createContext(sandbox);
  for (const name of ['modalDialogEl', 'modalFocusableItems', 'modalTabTarget', 'handleModalTabKey']) {
    vm.runInContext(functionSource(name), sandbox);
  }
  const btn = (label) => ({
    label, disabled: false, tabIndex: 0, classList: { contains: () => false },
    getClientRects: () => [1], focus() { doc.activeElement = this; }
  });
  const b1 = btn('one'), b2 = btn('two'), b3 = btn('three'), disabled = btn('off');
  disabled.disabled = true;
  const dialog = (id, items) => ({ id, items, querySelectorAll: () => items, contains: (el) => items.indexOf(el) !== -1 });
  const intro = dialog('intro', [b1, b2, disabled]);
  const quit = dialog('quit', [b2, b3]);
  const empty = dialog('empty', []);

  const key = (extra) => ({ code: 'Tab', key: 'Tab', shiftKey: false, prevented: false,
    preventDefault() { this.prevented = true; }, ...extra });

  // No modal open: Tab is untouched.
  let e = key();
  assert.equal(sandbox.handleModalTabKey(e), false);
  assert.equal(e.prevented, false);

  // All three modals flagged: the controls intro wins, then quit, then end-run.
  sandbox.__dialogs = { intro, quit, empty };
  sandbox.modalDialogEl = () => {
    if (flags.intro) return intro;
    if (flags.quit) return quit;
    if (flags.endRun) return empty;
    return null;
  };
  flags.intro = flags.quit = flags.endRun = true;
  assert.equal(sandbox.modalDialogEl(), intro, 'controls intro has highest modal priority');
  flags.intro = false;
  assert.equal(sandbox.modalDialogEl(), quit, 'quit confirm is next');
  flags.quit = false;
  assert.equal(sandbox.modalDialogEl(), empty, 'end-run confirm is last');

  // Empty dialog: Tab is swallowed so focus cannot walk behind the modal.
  e = key();
  assert.equal(sandbox.handleModalTabKey(e), true);
  assert.equal(e.prevented, true);

  // Outside focus enters at the first item forward and the last item backward.
  flags.endRun = false; flags.quit = true;
  doc.activeElement = null;
  e = key();
  assert.equal(sandbox.handleModalTabKey(e), true);
  assert.equal(e.prevented, true);
  assert.equal(doc.activeElement, b2, 'Tab from outside focuses the first item');
  e = key({ shiftKey: true });
  assert.equal(sandbox.handleModalTabKey(e), true);
  assert.equal(e.prevented, true);
  assert.equal(doc.activeElement, b3, 'Shift+Tab from outside focuses the last item');

  // Middle items and non-Tab keys are left to the browser/other guards.
  doc.activeElement = b2;
  e = key();
  assert.equal(sandbox.handleModalTabKey(e), true);
  assert.equal(e.prevented, false, 'middle item Tab moves naturally');
  e = { code: 'Escape', key: 'Escape', shifted: false, prevented: false,
    preventDefault() { this.prevented = true; } };
  assert.equal(sandbox.handleModalTabKey(e), false);
  assert.equal(e.prevented, false, 'Escape passes through to the modal key guards');
  doc.activeElement = b3;
  e = key({ shiftKey: true });
  assert.equal(sandbox.handleModalTabKey(e), true);
  assert.equal(e.prevented, false, 'Shift+Tab from the last item moves naturally');
  assert.equal(doc.activeElement, b3);
  e = key();
  assert.equal(sandbox.handleModalTabKey(e), true);
  assert.equal(e.prevented, true);
  assert.equal(doc.activeElement, b2, 'Tab from the last item wraps to the first');

  // Disabled items stay out of the trap.
  flags.quit = false; flags.intro = true;
  sandbox.modalDialogEl = () => intro;
  doc.activeElement = b2;
  e = key();
  assert.equal(sandbox.handleModalTabKey(e), true);
  assert.equal(e.prevented, true);
  assert.equal(doc.activeElement, b1, 'last focusable item wraps past a disabled button');

  const guards = /const KEY_GUARDS = \[([^\]]+)\];/.exec(gameSrc);
  assert.ok(guards, 'KEY_GUARDS array exists');
  const order = guards[1].split(',').map((s) => s.trim());
  assert.equal(order[0], 'handleModalTabKey', 'Tab trap runs before every modal key handler');
  assert.ok(order.indexOf('handleQuitConfirmKey') > 0);
  assert.ok(order.indexOf('handleEndRunConfirmKey') > 0);
});
