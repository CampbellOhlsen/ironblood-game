'use strict';

// Audit round 24: soak limits and multiplayer session resilience.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');
const Leaderboard = require('../js/leaderboard.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const audio = fs.readFileSync(path.join(root, 'js/audio.js'), 'utf8');

function functionSource(name) {
  const needle = 'function ' + name + '(';
  const start = game.indexOf('\n' + needle) >= 0 ? game.indexOf('\n' + needle) + 1 : game.indexOf(needle);
  assert.ok(start >= 0, 'function ' + name + ' found');
  const brace = game.indexOf('{', start + needle.length);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < game.length; i++) {
    const c = game[i], n = game[i + 1];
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
      if (depth === 0) return game.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, Number, Math, String, Array, Object }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  return ctx;
}

test('audit round 24 soak limits: every transient effect list is bounded under 20 minutes of spam', () => {
  const defaults = /const PARTICLE_DEFAULTS = \{[^\n]*\};/.exec(game);
  assert.ok(defaults, 'PARTICLE_DEFAULTS found');
  const ctx = loadFns(['addParticle', 'addFloating', 'spawnBurst', 'addElementPatch', 'recordTeleport', 'fx'], {
    rand: () => 0,
    FIGHTER_SCALE: 0.85,
    particles: [], texts: [], bursts: [], elementPatches: [], netFx: [],
    game: { time: 12.5 },
    net: { mode: 'host', conns: new Map([['peer', {}]]) },
    IB: { BossFx: { sheet: () => ({ frames: 8, fps: 12 }) } }
  });
  vm.runInContext(defaults[0], ctx);
  for (let i = 0; i < 1500; i++) {
    ctx.addParticle({ x: i, y: i });
    ctx.addFloating(10, 20, 'x', '#fff', 20);
    ctx.fx('hit', { x: i, y: i });
  }
  for (let i = 0; i < 120; i++) {
    ctx.spawnBurst('explosion', i, i, {});
    ctx.addElementPatch('ember', i, i, 40, 1, 0, 5);
  }
  const boss = {};
  for (let i = 0; i < 80; i++) ctx.recordTeleport(boss);
  assert.equal(ctx.particles.length, 680, 'particles cap');
  assert.equal(ctx.texts.length, 28, 'floating text cap');
  assert.equal(ctx.netFx.length, 56, 'host fx queue cap');
  assert.equal(ctx.bursts.length, 40, 'boss burst cap');
  assert.equal(ctx.elementPatches.length, 18, 'element patch cap');
  assert.equal(boss.teleportLog.length, 32, 'boss teleport log cap');
  assert.ok(boss.teleportLog.every(v => typeof v === 'number'));
  // Fixed pools and snapshot caps documented in js/game.js.
  assert.match(game, /const MAX_PICKUPS = 4/);
  assert.match(game, /const PASSIVE_PROJ_MAX = 32, PASSIVE_ZONE_MAX = 8/);
  assert.match(game, /const GROUND_BLOOD_MAX = 80/);
  assert.match(game, /const RUNS_MAX = 50;/);
  assert.match(game, /const SHARED_RUNS_MAX = 500;/);
  assert.match(game, /SNAP_ENEMIES_MAX = 64/);
  assert.match(game, /SNAP_PROJECTILES_MAX = 160/);
});

test('audit round 24 soak limits: one-shot SFX and faded music disconnect their nodes when playback ends', () => {
  const src = { disconnected: 0, started: 0, playbackRate: { value: 1 }, connect() {}, disconnect() { this.disconnected++; }, start() { this.started++; } };
  const gain = { disconnected: 0, gain: { value: 1 }, connect() {}, disconnect() { this.disconnected++; } };
  const ctx = {
    actx: { currentTime: 5, createBufferSource: () => src, createGain: () => gain },
    sfxBus: {},
    playSfxNode: null
  };
  const sfxCode = /function sfxPlaybackRate[\s\S]*?function playSfxNode[\s\S]*?\n  \}/.exec(audio);
  assert.ok(sfxCode, 'sfx helpers found');
  vm.createContext(ctx);
  vm.runInContext(sfxCode[0] + '\nthis.playSfxNode = playSfxNode;', ctx);
  assert.equal(ctx.playSfxNode({ gain: 0.4, gap: 0.05 }, {}, 5, {}), true);
  assert.equal(src.started, 1);
  assert.equal(typeof src.onended, 'function', 'one-shot source has an ended cleanup');
  src.onended();
  assert.equal(src.disconnected, 1, 'source disconnects after playback');
  assert.equal(gain.disconnected, 1, 'gain disconnects after playback');
  const fade = /function fadeOutMusic\(old, now\) \{[\s\S]*?\n  \}/.exec(audio);
  assert.ok(fade, 'fadeOutMusic found');
  let stoppedAt = 0;
  const oldSrc = { connect() {}, disconnect() { this.disc = true; }, stop(at) { stoppedAt = at; }, disc: false };
  const oldGain = { gain: { cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }, disconnect() { this.disc = true; }, disc: false };
  const fctx = { old: null };
  vm.createContext(fctx);
  vm.runInContext(fade[0] + '\nthis.fade = fadeOutMusic;', fctx);
  fctx.fade({ src: oldSrc, gain: oldGain }, 10);
  assert.equal(stoppedAt, 10.6, 'old music track is stopped after the fade');
  oldSrc.onended();
  assert.equal(oldSrc.disc, true, 'old music source disconnects on ended');
  assert.equal(oldGain.disc, true, 'old music gain disconnects on ended');
  // Fixed listener/timer sets in the long-session page: audio binds once at init.
  assert.equal((audio.match(/window\.addEventListener\(ev, onGesture/g) || []).length, 1);
  assert.match(game, /if \(noticeTimer\) \{ clearTimeout\(noticeTimer\); noticeTimer = 0; \}/);
});

test('audit round 24 session case: a stale guest close cannot remove the replacement player after reload', () => {
  const calls = { removed: [], closed: [] };
  const oldConn = { peer: 'p1', close() { calls.closed.push('old'); } };
  const newConn = { peer: 'p1', close() { calls.closed.push('new'); } };
  const oldPlayer = { netId: 2, name: 'SIGNE_OLD' };
  const newPlayer = { netId: 3, name: 'SIGNE_NEW' };
  const host = { netId: 0, name: 'BROKK' };
  const env = {
    players: [host, oldPlayer],
    net: { pvp: false, conns: new Map([['p1', { conn: oldConn, player: oldPlayer }]]) },
    removePlayerFromRaid(p) { calls.removed.push(p.name); const i = env.players.indexOf(p); if (i >= 0) env.players.splice(i, 1); }
  };
  const ctx = loadFns(['replaceStaleConn', 'onHostConnClosed'], env);
  ctx.replaceStaleConn(newConn, env.net.conns.get('p1'));
  assert.deepEqual(calls.closed, ['old'], 'old link closed on replacement');
  assert.deepEqual(calls.removed, ['SIGNE_OLD'], 'old guest row removed');
  env.players.push(newPlayer);
  env.net.conns.set('p1', { conn: newConn, player: newPlayer });
  ctx.onHostConnClosed(oldConn);
  assert.equal(env.players.length, 2, 'late old close leaves the fresh guest in the party');
  assert.equal(env.net.conns.get('p1').conn, newConn, 'late old close leaves the fresh link in the map');
  ctx.onHostConnClosed(newConn);
  assert.deepEqual(env.players.map(p => p.name), ['BROKK'], 'the live connection close still removes the guest');
  assert.equal(env.net.conns.size, 0);
});

test('audit round 24 session case: offline guest exits cleanly, host keeps playing, and both-submit records one host run', () => {
  const env = {
    browserOffline: false, offlineMessage: '', net: { mode: 'guest' }, game: { state: 'playing' },
    offlineNote: 'OFFLINE — NO CONNECTION. PROGRESS SAVES ON THIS DEVICE.',
    menuCalls: [], rendered: 0
  };
  function guestOfflineMessage() { return env.net.mode === 'host' ? '' : 'OFFLINE — THE RAID ENDED. YOU CAN PLAY SOLO UNTIL YOU RECONNECT.'; }
  function hostContinueNote() { return 'OFFLINE — CONNECTION LOST. THE RAID CONTINUES ON THIS DEVICE.'; }
  function goToMenu(msg, kind) { env.menuCalls.push([msg, kind]); env.net.mode = 'solo'; }
  function renderGameNotice() { env.rendered++; }
  const s = loadFns(['onBrowserOffline'], {
    OFFLINE_NOTE: env.offlineNote, guestOfflineMessage, hostContinueNote, goToMenu, renderGameNotice,
    get browserOffline() { return env.browserOffline; }, set browserOffline(v) { env.browserOffline = v; },
    get offlineMessage() { return env.offlineMessage; }, set offlineMessage(v) { env.offlineMessage = v; },
    net: env.net, game: env.game
  });
  s.onBrowserOffline();
  assert.equal(s.browserOffline, true);
  assert.equal(env.menuCalls.length, 1, 'guest returns to menu at once on connection loss');
  assert.match(s.offlineMessage, /OFFLINE — THE RAID ENDED/);
  assert.equal(s.net.mode, 'solo');
  s.net.mode = 'host'; s.game.state = 'playing'; env.menuCalls.length = 0;
  s.onBrowserOffline();
  assert.equal(env.menuCalls.length, 0, 'playing host stays in the raid');
  assert.match(s.offlineMessage, /RAID CONTINUES ON THIS DEVICE/);

  // Finished run ownership: guest never records/posts; host records once and an
  // in-flight submit for the same run id cannot be started twice.
  const calls = { records: 0 };
  const runEnv = {
    net: { mode: 'guest' }, info: {},
    recordEndRun() { calls.records++; return { id: 'run-1' }; }
  };
  const rctx = loadFns(['recordEndRunForInfo'], runEnv);
  assert.equal(rctx.recordEndRunForInfo(runEnv.info, 1, false), null, 'guest device writes no run');
  assert.equal(calls.records, 0);
  rctx.net.mode = 'host';
  const hostRun = rctx.recordEndRunForInfo(runEnv.info, 1, false);
  assert.equal(hostRun.id, 'run-1');
  assert.equal(runEnv.info.runId, 'run-1');
  assert.equal(calls.records, 1, 'host records the raid exactly once');

  const dedupe = loadFns(['endRunBoardKey', 'beginEndRunSubmit', 'clearEndRunSubmit', 'endRunSubmitPending'], { endRunSubmitInFlight: null });
  const run = { id: 'run-1' };
  assert.equal(dedupe.beginEndRunSubmit(run), true, 'first submit starts');
  assert.equal(dedupe.beginEndRunSubmit(run), false, 'same run in flight is not posted twice');
  assert.equal(dedupe.endRunSubmitPending(run), true);
  dedupe.clearEndRunSubmit(run);
  assert.equal(dedupe.endRunSubmitPending(run), false);
  assert.equal(dedupe.beginEndRunSubmit(run), true, 'retry after a failed post is allowed');
  // Merge by run id keeps one row even when local and shared copies meet.
  const merged = Leaderboard.mergeRuns([{ id: 'run-1', score: 10, at: 5 }], [{ id: 'run-1', score: 10, at: 5 }, { id: 'run-1', score: 10, at: 5 }]);
  assert.equal(merged.length, 1, 'one row per run id');
});

test('audit round 24 security pass: saves, runs, room codes and roster HTML stay sanitized', () => {
  const opts = {
    upgradeIds: ['vigor', 'fury'], classIds: ['bjorn'], difficultyIds: ['normal', 'easy'], bossCount: 10,
    nameAllowed: n => !/BAD/.test(n)
  };
  const saveRaw = JSON.stringify({
    version: 4, cycle: 999999, highestBoss: 99, wave: 3, runActive: true,
    upgrades: ['vigor', 'evil', '<img onerror=1>', 'fury'].concat(Array(600).fill('vigor')),
    name: '<img src=x onerror=alert(1)>BAD', class: 'evil', difficulty: 'evil', bestScore: 1e18
  });
  const parsed = Core.parseSaveState(saveRaw, opts);
  assert.ok(parsed && parsed.value);
  assert.ok(parsed.value.cycle <= 999 && parsed.value.highestBoss <= 10, 'numeric save values clamped');
  assert.equal(parsed.value.upgrades.includes('evil'), false, 'unknown upgrade ids dropped');
  assert.ok(parsed.value.upgrades.length <= Core.SAVE_UPGRADES_MAX, 'upgrade list capped');
  assert.equal(parsed.value.class, 'bjorn', 'unknown class falls back');
  assert.equal(parsed.value.difficulty, 'normal', 'unknown difficulty falls back');
  assert.equal(/[<>]/.test(parsed.value.name || ''), false, 'saved name cannot carry angle brackets');
  assert.equal(parsed.value.bestScore, 1e9, 'best score clamped to 1e9');

  const cleanCtx = {
    CLASS_BY_ID: { bjorn: {}, halvar: {} }, DIFFICULTY_BY_ID: { normal: {}, easy: {} },
    BOSS_COUNT: 10, CLASS_IDS: ['bjorn', 'halvar'], cleanPlayerName: Core.cleanPlayerName, cleanParty: Core.cleanParty
  };
  const clean = loadFns(['cleanRunScore', 'cleanRunId', 'cleanRunName', 'cleanRun'], cleanCtx);
  const run = clean.cleanRun({
    id: '../<img src=x>', name: '<script>alert(1)</script>', cls: 'evil', diff: 'evil', cycle: 100000,
    score: 1e12, bosses: 999, at: 1234, party: [{ name: '<b>X</b>', cls: 'halvar', dmg: -9 }, { name: 'Y', cls: 'evil', dmg: 5 }]
  });
  assert.equal(run.id, 'imgsrcx', 'run id keeps only safe characters');
  assert.equal(/[<>]/.test(run.name), false, 'run name has no HTML angle brackets');
  assert.equal(run.cls, 'bjorn');
  assert.equal(run.diff, 'normal');
  assert.equal(run.cycle, 999);
  assert.equal(run.score, 1e9);
  assert.equal(run.bosses, 10);
  assert.equal(run.party[0].name, 'bX/b', 'party name stripped to safe text');
  assert.equal(run.party[1].cls, 'bjorn', 'party class falls back to a valid id');
  assert.equal(clean.cleanRun({ name: 'x', at: 0 }), null, 'run without a valid time is rejected');

  const htmlEnv = {
    escapeHtml: Core.escapeHtml,
    Core: { safeColor: Core.safeColor },
    classFor: id => ({ name: String(id).toUpperCase() }),
    net: { pvp: false, myId: 1 },
    rosterTeamTag: () => ''
  };
  const roster = loadFns(['rosterRowHtml'], htmlEnv);
  const row = roster.rosterRowHtml({ name: '<img src=x onerror=alert(1)>', cl: 'bjorn', color: 'red;background:url(javascript:alert(1))' }, 1);
  assert.equal(row.includes('<img'), false, 'roster name is escaped');
  assert.equal(/javascript:/i.test(row), false, 'roster inline colour is validated');
  assert.match(row, /&lt;img/);
  assert.match(row, /background:#d9c49b/, 'unsafe colour falls back to palette colour');

  const urlEnv = { location: { search: '?room=%3Cscript%3Eab12%21%21' }, URLSearchParams };
  const url = loadFns(['roomCodeFromUrl'], urlEnv);
  assert.equal(url.roomCodeFromUrl(), 'SCRIPT', 'room query keeps only 6 safe uppercase characters');
  urlEnv.location.search = '?room=ab';
  assert.equal(url.roomCodeFromUrl(), null, 'short room code rejected');
  assert.equal(Core.normalizeRoomCode('ab-cd_12!!'), 'ABCD12');
});

test('audit round 24 session case: active silence carries across picker pauses and removes a dead guest', () => {
  const calls = [];
  const conn = { peer: 'p', close() { calls.push('close'); } };
  const entry = { conn, player: { name: 'SIGNE' }, lastSeen: 0 };
  const env = {
    SNAP_MS: 50,
    net: { mode: 'host', pvp: false, conns: new Map([['p', entry]]), lastSnapAt: 0 },
    game: { state: 'playing', upgradeAt: 0 },
    detailDocHidden() { return false; },
    arenaEntranceActive() { return false; },
    hostAutoPick() {}, hostSendSnapshot() {},
    closeConnQuietly(c) { calls.push('close'); },
    onHostConnClosed(c) { calls.push('remove'); env.net.conns.delete(c.peer); }
  };
  const s = loadFns([
    'refreshHostPeerSeen', 'coopEntranceClock', 'dropSilentCoopGuest', 'checkSilentCoopGuests',
    'coopGuestClockIdle', 'hostUpgradeAutoPick', 'hostNetTick'
  ], env);
  s.hostNetTick(20000);
  assert.equal(env.net.conns.has('p'), true, '20 s of active silence does not drop yet');
  env.game.state = 'upgrade'; env.game.upgradeAt = 20000;
  for (let t = 20001; t <= 140000; t += 1000) s.hostNetTick(t);
  assert.equal(env.net.conns.has('p'), true, 'two minutes on the picker never count as silence');
  assert.equal(calls.length, 0);
  env.game.state = 'playing'; env.net.lastSnapAt = 140000;
  s.hostNetTick(145000);
  assert.equal(env.net.conns.has('p'), true, 'the 20 s from before the picker carries: 26 s total is still kept');
  assert.equal(calls.length, 0);
  s.hostNetTick(150000);
  assert.deepEqual(calls, ['close', 'remove'], '31 s of total active silence drops the dead guest after the picker');
  assert.equal(env.net.conns.size, 0);
});
