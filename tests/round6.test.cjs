'use strict';

// Round-6 regression tests: save abuse, hostile wire data, board caps, and accessibility.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');
const Presence = require('../js/presence.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const art = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const markers = fs.readFileSync(path.join(root, 'js/markers.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

function sliceBetween(text, startMarker, endMarker) {
  const a = text.indexOf(startMarker);
  assert.ok(a !== -1, 'start marker found: ' + startMarker);
  const b = text.indexOf(endMarker, a);
  assert.ok(b !== -1, 'end marker found: ' + endMarker);
  return text.slice(a, b);
}

function functionSource(name, text) {
  const src = text || game;
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(src);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = src.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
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
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

const SAVE_OPTS = {
  upgradeIds: ['vigor', 'sweep'], classIds: ['bjorn', 'astrid', 'halvar', 'sigrun'],
  difficultyIds: ['easy', 'normal', 'hard'], bossCount: 10
};

test('round 6: corrupt, truncated, oversize and type-swapped saves recover quickly without throwing', () => {
  for (const bad of [null, undefined, '', '{', '{"cycle":', '[1,2', '"just a string"', '42', 'true', 'null']) {
    assert.equal(Core.parseSave(bad, SAVE_OPTS), null, 'unusable save: ' + String(bad).slice(0, 12));
  }
  const swapped = Core.parseSave(JSON.stringify({
    cycle: 'x', highestBoss: {}, upgrades: { vigor: true }, class: 5, difficulty: [],
    name: { x: 1 }, runActive: 'yes', blood: 'no', musicVol: 1e300, sfxVol: 'NaN',
    boonsSeen: 'x', boonsPicked: [null, 3, {}], bestScore: 1e12
  }), SAVE_OPTS);
  assert.equal(swapped.cycle, 1);
  assert.equal(swapped.highestBoss, 0);
  assert.equal(swapped.runActive, false);
  assert.deepEqual(Array.from(swapped.upgrades), []);
  assert.equal(swapped.class, 'bjorn');
  assert.equal(swapped.difficulty, 'normal');
  assert.equal(swapped.name, '');
  assert.ok(Number.isInteger(swapped.musicVol) && swapped.musicVol >= 0 && swapped.musicVol <= 100, 'huge volume becomes a safe bounded integer');
  assert.equal(swapped.sfxVol, Core.SFX_VOLUME_DEFAULT);
  assert.deepEqual(Array.from(swapped.boonsSeen), []);
  assert.deepEqual(Array.from(swapped.boonsPicked), []);
  assert.equal(swapped.bestScore, 1e9, 'huge finite best score clamps to the ceiling');

  const hugeScore = Core.parseSave('{"bestScore":1e400}', SAVE_OPTS);
  assert.equal(Number.isFinite(hugeScore.bestScore), true);
  assert.ok(hugeScore.bestScore >= 0 && hugeScore.bestScore <= 1e9);
  const digits = Core.parseSave('{"bestScore":"' + '9'.repeat(400) + '"}', SAVE_OPTS);
  assert.equal(digits.bestScore, 0, 'non-finite parsed score becomes zero');

  // Huge arrays and names are scanned only up to bounded prefixes.
  const hugeUpgrades = { async: false, length: 200000, 0: 'vigor' };
  const started = Date.now();
  const huge = Core.parseSave(JSON.stringify({
    name: '<b>' + 'X'.repeat(500000), upgrades: Array(200000).fill('vigor'),
    boonsSeen: Array(200000).fill('nope'), boonsPicked: Array(200000).fill('nope'), bestScore: 7
  }), SAVE_OPTS);
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 1000, 'hostile save parses quickly (took ' + elapsed + 'ms)');
  assert.ok(huge.name.length <= 14);
  assert.equal(/[<>]/.test(huge.name), false);
  assert.ok(huge.upgrades.length <= 500, 'upgrade list is capped');
  assert.deepEqual(Array.from(huge.boonsSeen), []);
  assert.deepEqual(Array.from(huge.boonsPicked), []);
  assert.equal(huge.bestScore, 7);

  const started2 = Date.now();
  assert.equal(Core.cleanPlayerName('X'.repeat(2000000)).length, 14);
  assert.deepEqual(Array.from(Core.cleanBoonList(Array(200000).fill('nope'), ['vigor'], 5)), []);
  assert.deepEqual(Array.from(Core.cleanBoonList(['vigor', 'nope'], ['vigor'], 5)), ['vigor']);
  assert.ok(Date.now() - started2 < 500, 'bounded scans stay fast');
  assert.ok(hugeUpgrades.length === 200000);
});

test('round 6: presence rejects absurd counts and formats only a sane live count', () => {
  assert.equal(Presence.parsePresenceResponse({ count: 1000000 }), 1000000);
  assert.equal(Presence.parsePresenceResponse({ count: 1000001 }), null);
  assert.equal(Presence.parsePresenceResponse({ count: 1e300 }), null);
  assert.equal(Presence.parsePresenceResponse({ count: -1 }), null);
  assert.equal(Presence.parsePresenceResponse({ count: '5' }), null);
  assert.equal(Presence.formatPresence('online', 1e300), 'player count unavailable');
  assert.equal(Presence.formatPresence('online', 1000001), 'player count unavailable');
  assert.equal(Presence.formatPresence('online', 1000000), '1000000 playing now');
});

test('round 6: shared board caps huge run arrays and keeps the merged list bounded', async () => {
  const start = game.indexOf('let sharedRuns = [];');
  const end = game.indexOf('\nconst game = {', start);
  assert.ok(start > 0 && end > start);
  const ctx = {
    IB: { Leaderboard: { mergeRuns: (local, remote) => local.concat(remote), fetchRuns: async () => [] } },
    SHARED_RUNS_MAX: 500,
    game: { boardOpen: null, boardHighlight: null, state: 'menu' },
    lbSyncEl: { textContent: '' },
    loadRuns: () => [],
    cleanRun: (r) => (r && typeof r === 'object' ? r : null)
  };
  vm.createContext(ctx);
  vm.runInContext(
    game.slice(start, end) +
      '\nglobalThis.__board = { getRuns: () => sharedRuns, setRuns: (r) => { sharedRuns = r; }, refreshSharedBoard, sharedBoardRows, addSharedRun, submitSharedRun, cleanSharedRuns };',
    ctx
  );
  const B = ctx.__board;
  const many = Array.from({ length: 20000 }, (_, i) => ({ id: 'r-' + i, name: 'RUNE', score: i, cls: 'bjorn', bosses: 1, party: [], at: 1700000000000 }));
  ctx.IB.Leaderboard.fetchRuns = async () => many;
  const started = Date.now();
  B.refreshSharedBoard();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(B.getRuns().length, 500, '20k wire runs are capped at 500');
  assert.ok(Date.now() - started < 1000, 'huge board data is bounded quickly');
  assert.equal(B.sharedBoardRows().length, 500);
  B.addSharedRun({ id: 'newest', name: 'RUNE', score: 1, cls: 'bjorn', bosses: 1, party: [], at: 1700000000000 });
  assert.equal(B.getRuns().length, 500, 'adding a run keeps the shared list capped');
  assert.equal(B.cleanSharedRuns(many).length, 500);
  assert.deepEqual(Array.from(B.cleanSharedRuns('nope')), []);
});

test('round 6: loadBest clamps stored best scores and survives blocked storage', () => {
  const ctx = { localStorage: { getItem: () => '9'.repeat(400) } };
  vm.createContext(ctx);
  vm.runInContext(functionSource('loadBest'), ctx);
  const huge = ctx.loadBest();
  assert.equal(Number.isFinite(huge), true);
  assert.ok(huge <= 1e9);
  ctx.localStorage.getItem = () => '-50';
  assert.equal(ctx.loadBest(), 0);
  ctx.localStorage.getItem = () => 'abc';
  assert.equal(ctx.loadBest(), 0);
  ctx.localStorage.getItem = () => { throw new Error('blocked'); };
  assert.equal(ctx.loadBest(), 0);
});

test('round 6: guest handlers ignore prototype keys, bad payloads, floods and oversized snapshots', () => {
  let now = 0;
  let snapCalls = 0, fxCalls = 0;
  const ctx = {
    performance: { now: () => now },
    net: { lastHostSeenAt: 0 },
    SNAP_FX_MAX: 32,
    GUEST_DATA_HANDLERS: { snap: () => { snapCalls++; } },
    GUEST_FX_HANDLERS: { hit: () => { fxCalls++; } }
  };
  vm.createContext(ctx);
  vm.runInContext(
    sliceBetween(game, 'const NET_MSG_WINDOW_MS', '/** Post-join guest message handlers') +
      '\n' + ['guestDataHandler', 'guestFxHandler', 'applyGuestFx', 'handleGuestData', 'acceptHostMessage', 'snapList'].map((name) => functionSource(name)).join('\n') +
      '\nglobalThis.__net = { allowNetMessage, guestDataHandler, guestFxHandler, applyGuestFx, handleGuestData, acceptHostMessage, snapList };',
    ctx
  );
  const N = ctx.__net;
  for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'missing']) {
    assert.equal(N.guestDataHandler(key), null, 'own-only guest data handler for ' + key);
    assert.equal(N.guestFxHandler(key), null, 'own-only guest fx handler for ' + key);
  }
  assert.equal(typeof N.guestDataHandler('snap'), 'function');
  assert.equal(typeof N.guestFxHandler('hit'), 'function');
  assert.doesNotThrow(() => N.handleGuestData({ t: '__proto__' }, {}));
  assert.doesNotThrow(() => N.handleGuestData({ t: 'constructor' }, {}));
  assert.doesNotThrow(() => N.handleGuestData({ t: 'snap', s: 'not-an-object' }, {}));
  assert.equal(snapCalls, 1);
  assert.doesNotThrow(() => N.applyGuestFx([{ t: '__proto__' }, { t: 'constructor' }, null, 'x', { t: 'hit' }]));
  assert.equal(fxCalls, 1, 'only real fx types run');
  assert.doesNotThrow(() => N.applyGuestFx('not-an-array'));
  N.applyGuestFx(Array.from({ length: 100 }, () => ({ t: 'hit' })));
  assert.equal(fxCalls, 33, 'fx list is capped at 32 per message');

  // Flood budget: one connection gets its window allowance, another is unaffected.
  const conn = {};
  assert.equal(N.allowNetMessage(conn, 3), true);
  assert.equal(N.allowNetMessage(conn, 3), true);
  assert.equal(N.allowNetMessage(conn, 3), true);
  assert.equal(N.allowNetMessage(conn, 3), false);
  assert.equal(N.allowNetMessage({}, 3), true, 'a different peer has its own budget');
  now = 1001;
  assert.equal(N.allowNetMessage(conn, 3), true, 'next window resets the budget');

  // handleGuestData drops messages past the guest budget before touching state.
  now = 0;
  const floodConn = {};
  for (let i = 0; i < 300; i++) N.handleGuestData({ t: 'snap' }, floodConn);
  assert.equal(snapCalls, 241, 'only 240 guest messages per second run');
  assert.equal(N.acceptHostMessage(conn, null), false);
  assert.equal(N.acceptHostMessage(conn, 'text'), false);
  const hostConn = {};
  let hostOk = 0;
  for (let i = 0; i < 200; i++) if (N.acceptHostMessage(hostConn, { t: 'x' })) hostOk++;
  assert.equal(hostOk, 120, 'host budget stops a flooding guest at 120 messages/s');

  // Snapshot list helper caps arrays and ignores non-arrays.
  assert.deepEqual(Array.from(N.snapList([1, 2, 3, 4], 2)), [1, 2]);
  assert.deepEqual(Array.from(N.snapList('nope', 2)), []);
  for (const [fn, cap] of [['applySnapshotPlayers', 'SNAP_PLAYERS_MAX'], ['applySnapshotEnemies', 'SNAP_ENEMIES_MAX'], ['applySnapshotPickups', 'SNAP_PICKUPS_MAX'], ['applySnapshotTelegraphs', 'SNAP_TELEGRAPHS_MAX'], ['applySnapshotRings', 'SNAP_RINGS_MAX'], ['applySnapshotProjectiles', 'SNAP_PROJECTILES_MAX'], ['applySnapshotBursts', 'SNAP_BURSTS_MAX'], ['applySnapshotTexts', 'SNAP_TEXTS_MAX']]) {
    const src = functionSource(fn);
    assert.match(src, new RegExp('snapList\\([^,]+, ' + cap + '\\)'), fn + ' caps its wire list');
  }
  assert.match(functionSource('copySnapshotTrail'), /snapList\(p\.tr, SNAP_TRAIL_MAX\)/);
  assert.match(functionSource('applyGuestFx'), /snapList\(list, SNAP_FX_MAX\)/);
});

test('round 6: hostile snapshot player fields are sanitized', () => {
  const ctx = {
    Core: { cleanBoonList: Core.cleanBoonList },
    cleanPlayerName: Core.cleanPlayerName,
    UPGRADE_IDS: ['vigor', 'sweep'],
    WEAPONS: { unarmed: { id: 'unarmed' } },
    statsFor: () => ({}),
    clamp: Core.clamp,
    SPAWN_POINTS: [[0, 0], [1, 1], [2, 2], [3, 3]],
    finiteOr: (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb),
    W: 1280, H: 720,
    attackStats: () => ({ damage: 10, range: 100, arc: 1, width: 10, shape: 'cone', heavy: false, slow: 1, lunge: 0 }),
    chargedAttackStats: () => ({ damage: 20, range: 120, arc: 1.2, width: 10, shape: 'cone', heavy: true, slow: 1, lunge: 0 })
  };
  vm.createContext(ctx);
  vm.runInContext(
    ['safeSpawnSlot', 'applySnapPlayerIdentity', 'snapFallback', 'applySnapPlayerMotion', 'applySnapPlayerDash', 'applySnapPlayerCharge', 'applySnapPlayerBlock', 'applySnapPlayerAttack', 'snapPlayerAttackStats', 'snapList'].map((name) => functionSource(name)).join('\n') +
      '\nglobalThis.__snap = { applySnapPlayerIdentity, applySnapPlayerMotion, applySnapPlayerDash, applySnapPlayerCharge, applySnapPlayerBlock, applySnapPlayerAttack };',
    ctx
  );
  const S = ctx.__snap;
  const p = { upgrades: [], stats: {} };
  const cls = { id: 'sigrun', name: 'SIGRÚN', role: 'RUNE-KNIGHT', weapon: 'unarmed' };
  const pal = { accent: '#7fd6ff', art: {} };
  S.applySnapPlayerIdentity(p, {
    i: 1, sl: -99, nm: '<img src=x onerror=alert(1)>' + 'A'.repeat(100), up: ['vigor', 'evil', 'vigor', 'sweep']
  }, cls, pal, 1);
  assert.equal(/[<>]/.test(p.name), false, 'name cannot carry markup');
  assert.ok(p.name.length <= 14);
  assert.equal(p.slot, 0);
  assert.deepEqual(Array.from(p.upgrades), ['vigor', 'sweep']);
  assert.equal(p.isLocal, true);
  p.x = 640; p.y = 360; p.hp = 80; p.maxHp = 100;
  S.applySnapPlayerMotion(p, { x: 1e9, y: -5, hp: NaN, mhp: 0, aa: Infinity, ax: NaN, ay: '3', fx: NaN, dt: Infinity, dc: -4 });
  assert.equal(p.x, 1280, 'x is clamped to the arena');
  assert.equal(p.y, 0, 'y is clamped to the arena');
  assert.equal(p.hp, 80, 'non-finite hp keeps the previous value');
  assert.equal(p.maxHp, 1, 'non-finite max health falls back safely');
  assert.equal(p.aimAngle, p.aimAngle);
  assert.equal(Number.isFinite(p.aimAngle), true);
  assert.equal(Number.isFinite(p.aimX), true);
  assert.equal(Number.isFinite(p.faceX), true);
  assert.equal(Number.isFinite(p.dashT), true);
  S.applySnapPlayerDash(p, { dd: ['x', Infinity, 1e9], hi: NaN, det: 'x', fl: Infinity });
  assert.equal(p.dashDir.x, 0);
  assert.equal(p.dashDir.y, 0);
  assert.equal(p.hurtInvuln, 0);
  S.applySnapPlayerCharge(p, { cg: 1, cgt: Infinity, chd: NaN, crt: -1, cex: 1 });
  assert.equal(p.chargeT, 0);
  assert.equal(p.chargeHoldT, 0);
  assert.equal(p.chargeReadyT, -1);
  S.applySnapPlayerBlock(p, { bl: 1, bb: 0, bh: Infinity, stm: 'bad' });
  assert.equal(p.blockHitT, 0);
  assert.equal(p.stam, undefined);
  S.applySnapPlayerAttack(p, { atk: 'bad' });
  assert.equal(p.attack, null, 'non-object attack is cleared');
  S.applySnapPlayerAttack(p, { atk: { ty: 'x', dur: -1, hitAt: NaN, angle: Infinity, cg: Infinity } });
  assert.ok(p.attack);
  assert.ok(p.attack.dur >= 0.05);
  assert.ok(p.attack.hitAt >= 0);
  assert.equal(Number.isFinite(p.attack.angle), true);
});

test('round 6: keyboard, focus, screen-reader and reduced-motion fixes are wired', () => {
  assert.match(html, /<canvas id="game"[^>]*role="img"[^>]*aria-describedby="arenaHelp"[^>]*>Ironblood boss fight arena\./);
  assert.match(html, /<p id="arenaHelp" class="sr-only">[^<]*Hold B or the right mouse button to block/);
  assert.match(html, /id="combatState" role="status" aria-live="polite" aria-atomic="true"/);
  assert.ok((html.match(/<kbd>B<\/kbd>/g) || []).length >= 2, 'menu and pause controls show the B key');
  assert.match(css, /\.sr-only\s*\{/);
  assert.match(css, /:where\(button, input, textarea, select, \[tabindex\]\):focus-visible\s*\{[^}]*outline: 3px solid #c4402f !important/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*, \*::before, \*::after\s*\{[^}]*animation: none !important/);

  assert.match(functionSource('blockHeldLocal'), /input\.keys\.has\('KeyB'\)/);
  assert.equal((game.match(/bindRadioGroupArrows\((modeCardsEl|classCardsEl|diffButtonsEl|joinClassCardsEl|lobbyClassCardsEl),/g) || []).length, 5);
  assert.match(functionSource('handleButtonPauseKey'), /isPauseKey\(e\.code\)/);
  assert.match(functionSource('pauseHostGame'), /resumeBtn\.focus\(\)/);
  assert.match(functionSource('openGuestLocalPause'), /resumeBtn\.focus\(\)/);
  assert.match(functionSource('resumeHostGame'), /releasePauseFocus\(\)/);
  assert.match(functionSource('restorePauseFocusFromConfirm'), /quitBtn/);
  assert.match(game, /if \(game\.shake > 0 && cam\.shake > 0 && !reducedMotion\(\)\)/);
  assert.match(functionSource('drawWeatherOverlay'), /const flashK = reducedMotion\(\) \? 0 :/);
  assert.match(functionSource('localCombatStateText'), /GUARDING FRONT/);
  assert.match(functionSource('localCombatStateText'), /GUARD BROKEN/);
  assert.match(functionSource('localChargeCombatText'), /CHARGE READY · RELEASE/);
  assert.match(functionSource('syncHudCombat'), /combatStateEl\.textContent = text/);

  assert.match(functionSource('chargeWarningFlash', art), /if \(reducedMotion\(\)\) return warn;/);
  assert.match(functionSource('chargeReadyFlashFor', art), /if \(reducedMotion\(\)\) return 0;/);
  assert.match(functionSource('blockArcGeometry', art), /reducedMotion\(\)/);
  assert.match(functionSource('drawBlockCue', markers), /pixDashedRing\(c, R - 7\.5, 4\.2, 6, 6, '#fff4da'/);
  assert.match(functionSource('drawBlockCue', markers), /#fff4da/);
  assert.match(functionSource('drawChargeReadyMark', art), /chg\.warn/);
  assert.match(functionSource('drawPlayerReadyCue', art), /drawChargeReadyMark\(c, p, chg\)/);
  assert.match(functionSource('drawPlayer', art), /drawPlayerReadyCue\(c, p, chg\)/);
});
