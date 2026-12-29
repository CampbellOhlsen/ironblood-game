'use strict';

// Multiplayer mode picker, count gate, 2v2 teams, friendly fire and
// class preservation checks for js/game.js and index.html.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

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

const pvpPrelude = source.slice(source.indexOf('const PVP_MODES ='), source.indexOf('function normalizePvpMode')) +
  '\nglobalThis.__pvp = { modes: PVP_MODES, ids: PVP_MODE_IDS };\n';

function loadPvp(names, extra, prelude) {
  const ctx = Object.assign({ console, Math, MAX_PLAYERS: 4, performance: typeof performance !== 'undefined' ? performance : { now: () => Date.now() } }, extra || {});
  vm.createContext(ctx);
  vm.runInContext((prelude || '') + pvpPrelude + '\n' + names.map(functionSource).join('\n'), ctx);
  return ctx;
}

function fakeClassList(initial) {
  const set = new Set(initial || []);
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); }
  };
}

function modeCard(id) {
  const start = html.indexOf('id="' + id + '"');
  assert.ok(start >= 0, id + ' exists');
  return html.slice(start, html.indexOf('</button>', start));
}

test('the main menu has one Multiplayer button and the mode screen lists PvP 1v1, 1v1v1v1, 2v2 and PvE with player counts', () => {
  assert.match(html, /<button class="btn btn-secondary" id="multiplayerBtn" type="button">[\s\S]*?<span class="btn-label">MULTIPLAYER<\/span><\/button>/);
  assert.equal(/id="(?:pvpBtn|hostBtn)"/.test(html), false, 'no separate PvP or Co-op button exists');
  const section = html.slice(html.indexOf('<section class="screen hidden" id="multiplayer"'), html.indexOf('</section>', html.indexOf('<section class="screen hidden" id="multiplayer"')));
  assert.match(section, /<h3>PVP<\/h3>/);
  assert.match(section, /<h3>PVE<\/h3>/);
  const card1 = modeCard('mode1v1Btn');
  assert.match(card1, /data-mode="1v1"/);
  assert.match(card1, /<span class="mode-name">1V1<\/span>/);
  assert.match(card1, /<span class="mode-count">2 PLAYERS<\/span>/);
  const cardFfa = modeCard('modeFfaBtn');
  assert.match(cardFfa, /data-mode="ffa"/);
  assert.match(cardFfa, /<span class="mode-name">1V1V1V1<\/span>/);
  assert.match(cardFfa, /FREE-FOR-ALL/i);
  assert.match(cardFfa, /<span class="mode-count">4 PLAYERS<\/span>/);
  const card2v2 = modeCard('mode2v2Btn');
  assert.match(card2v2, /data-mode="2v2"/);
  assert.match(card2v2, /<span class="mode-name">2V2<\/span>/);
  assert.match(card2v2, /<span class="mode-count">4 PLAYERS<\/span>/);
  assert.match(card2v2, /No friendly fire/i);
  const cardPve = modeCard('modePveBtn');
  assert.match(cardPve, /data-mode="pve"/);
  assert.match(cardPve, /PVE RAID/);
  assert.match(cardPve, /<span class="mode-count">1-4 PLAYERS<\/span>/);

  const ctx = loadPvp([]);
  assert.deepEqual(Array.from(ctx.__pvp.ids), ['1v1', 'ffa', '2v2']);
  assert.equal(ctx.__pvp.modes['1v1'].players, 2);
  assert.equal(ctx.__pvp.modes['ffa'].players, 4);
  assert.equal(ctx.__pvp.modes['2v2'].players, 4);
});

test('PvP modes block start until the room has the required player count and show a plain waiting message', () => {
  const ctx = loadPvp(
    ['normalizePvpMode', 'pvpModeId', 'pvpModeInfo', 'pvpRequiredPlayers', 'maxPlayers', 'lobbyStartAllowed', 'pvpLobbyStatus'],
    { net: { pvp: true, modeId: '1v1', status: 'ready' } }
  );
  assert.equal(ctx.maxPlayers(), 2);
  assert.equal(ctx.lobbyStartAllowed(true, 1), false, '1v1 needs 2 players');
  assert.equal(ctx.lobbyStartAllowed(true, 2), true);
  assert.equal(ctx.lobbyStartAllowed(false, 2), false, 'guest cannot press start');
  assert.equal(ctx.pvpLobbyStatus(1, false)[0], 'Waiting for players: 1 / 2. Need 1 more to start.');
  assert.equal(ctx.pvpLobbyStatus(2, false)[0], 'Room full (2 / 2). Press Start when ready.');
  assert.equal(ctx.pvpLobbyStatus(2, true)[0], 'Room full. Waiting for the host to start...');
  assert.equal(ctx.pvpLobbyStatus(1, true)[0], 'Waiting for players: 1 / 2. Need 1 more to start.');

  ctx.net.modeId = '2v2';
  assert.equal(ctx.maxPlayers(), 4);
  assert.equal(ctx.lobbyStartAllowed(true, 3), false, '2v2 needs all 4 players');
  assert.equal(ctx.lobbyStartAllowed(true, 4), true);
  assert.equal(ctx.pvpLobbyStatus(2, false)[0], 'Waiting for players: 2 / 4. Need 2 more to start.');
  assert.equal(ctx.pvpLobbyStatus(4, true)[0], 'Room full. Waiting for the host to start...');

  ctx.net.modeId = 'ffa';
  assert.equal(ctx.maxPlayers(), 4);
  assert.equal(ctx.lobbyStartAllowed(true, 3), false, '1v1v1v1 needs all 4 players');
  assert.equal(ctx.lobbyStartAllowed(true, 4), true);

  ctx.net.pvp = false;
  ctx.net.modeId = 'pve';
  assert.equal(ctx.maxPlayers(), 4);
  assert.equal(ctx.lobbyStartAllowed(true, 0), true, 'PvE keeps the existing co-op lobby start rule');

  // The host-side starter also refuses an early start and only starts a full room.
  const status = [];
  const rivalConn = { open: true };
  const startCtx = loadPvp(['normalizePvpMode', 'pvpModeId', 'pvpModeInfo', 'pvpRequiredPlayers', 'pvpLobbyStatus', 'refreshHostPeerSeen', 'startPvpMatch'], {
    net: { pvp: true, modeId: '2v2', mode: 'host', conns: new Map([['rival', { conn: rivalConn, player: { slot: 1 }, lastSeen: 1 }]]) },
    game: { state: 'lobby' },
    players: [{}, {}],
    hasOpenGuest: () => true,
    setLobbyStatus: (msg) => status.push(msg),
    resetInput() {}, resetPvpRoundState() {}, placePvpFighters() {}, showPvpIntro() {},
    hideAllOverlays() {}, hudCache: {},
    hud: { classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {} },
    touchUI: { classList: { add() {}, remove() {} } },
    setTouchVisible() {}, syncHud() {}, hostSendSnapshot() {}
  });
  startCtx.startPvpMatch();
  assert.equal(startCtx.game.state, 'lobby');
  assert.match(status[0], /Waiting for players: 2 \/ 4\. Need 2 more to start\./);
  startCtx.players.push({}, {});
  startCtx.startPvpMatch();
  assert.equal(startCtx.game.state, 'playing');
  assert.ok(startCtx.net.conns.get('rival').lastSeen > performance.now() - 2000, 'a long PvP lobby does not leave rivals silent at match start');
});

test('2v2 pairs slots 0+1 as Team A and 2+3 as Team B, and friendly fire cannot hurt a teammate', () => {
  const players = [
    { netId: 1, name: 'A', slot: 0, x: 0, y: 0, r: 20, dead: false, hp: 100, stats: {} },
    { netId: 2, name: 'B', slot: 1, x: 0, y: 0, r: 20, dead: false, hp: 100, stats: {} },
    { netId: 3, name: 'C', slot: 2, x: 0, y: 0, r: 20, dead: false, hp: 100, stats: {} },
    { netId: 4, name: 'D', slot: 3, x: 0, y: 0, r: 20, dead: false, hp: 100, stats: {} }
  ];
  const hitNames = [];
  let reachX = 1e9;
  const ctx = loadPvp([
    'normalizePvpMode', 'pvpModeId', 'pvpAttackAllowed', 'pvpBaseDamage', 'pvpHeavyAttack', 'pvpPlayerStats', 'shortenPvpInvuln',
    'pvpTeamFor', 'pvpSameTeam', 'pvpValidTargets', 'pvpApplyMeleeHit', 'pvpMeleeHit'
  ], {
    players,
    net: { pvp: true, mode: 'host', modeId: '2v2' },
    game: { state: 'playing' },
    meleeShapeHits: (a, px, py, tx) => tx <= reachX,
    rollMeleeCrit: () => ({ dmg: 20, crit: false }),
    pvpMeleeFx() {},
    hurtPlayer(target) { hitNames.push(target.name); return true; },
    pvpCheckRoundEnd() { return true; }
  });
  assert.equal(ctx.pvpTeamFor(players[0]), 0);
  assert.equal(ctx.pvpTeamFor(players[1]), 0);
  assert.equal(ctx.pvpTeamFor(players[2]), 1);
  assert.equal(ctx.pvpTeamFor(players[3]), 1);
  assert.equal(ctx.pvpSameTeam(players[0], players[1]), true);
  assert.equal(ctx.pvpSameTeam(players[0], players[2]), false);
  assert.deepEqual(Array.from(ctx.pvpValidTargets(players[0]), (p) => p.netId), [3, 4]);
  ctx.pvpMeleeHit(players[0], { damage: 20, type: 0, heavy: false });
  assert.deepEqual(hitNames, ['C', 'D'], 'a wide swing hurts both enemies and skips the teammate');

  // Teammate in reach, enemies far away: the swing deals no damage at all.
  hitNames.length = 0;
  players[1].x = 0; players[2].x = 1000; players[3].x = 1000; reachX = 100;
  ctx.pvpMeleeHit(players[0], { damage: 20, type: 0, heavy: false });
  assert.deepEqual(hitNames, [], 'friendly fire is ignored in 2v2');

  // The same swing in free-for-all can hit the now-rival B.
  ctx.net.modeId = 'ffa';
  ctx.pvpMeleeHit(players[0], { damage: 20, type: 0, heavy: false });
  assert.deepEqual(hitNames, ['B'], 'free-for-all treats every other Viking as a rival');
});

test('1v1v1v1 ends with the last Viking standing and 2v2 ends when a whole team falls', () => {
  const endCalls = [];
  const players = [
    { netId: 1, slot: 0, dead: false },
    { netId: 2, slot: 1, dead: false },
    { netId: 3, slot: 2, dead: false },
    { netId: 4, slot: 3, dead: false }
  ];
  const ctx = loadPvp(['normalizePvpMode', 'pvpModeId', 'pvpSameTeam', 'pvpTeamFor', 'pvpCheckRoundEnd'], {
    players,
    net: { pvp: true, mode: 'host', modeId: 'ffa' },
    game: { state: 'playing' },
    endPvpRound(winner, loser) { endCalls.push([winner.netId, loser ? loser.netId : null]); }
  });
  players[1].dead = true; players[2].dead = true;
  assert.equal(ctx.pvpCheckRoundEnd(players[0], players[2]), false, 'two fighters still stand');
  assert.deepEqual(endCalls, []);
  players[3].dead = true;
  assert.equal(ctx.pvpCheckRoundEnd(players[0], players[3]), true);
  assert.deepEqual(endCalls, [[1, 4]], 'the last Viking standing wins the free-for-all');

  endCalls.length = 0;
  for (const p of players) p.dead = false;
  ctx.net.modeId = '2v2';
  players[2].dead = true;
  assert.equal(ctx.pvpCheckRoundEnd(players[0], players[2]), false, 'Team B still has one fighter');
  assert.deepEqual(endCalls, []);
  players[3].dead = true;
  assert.equal(ctx.pvpCheckRoundEnd(players[0], players[3]), true);
  assert.deepEqual(endCalls, [[1, 4]], 'Team A wins when the whole other team falls');
});

test('the lobby badge names the selected PvP mode', () => {
  const el = { textContent: '', dataset: {} };
  const ctx = loadPvp(['normalizePvpMode', 'pvpModeId', 'pvpModeInfo', 'setLobbyDifficulty'], {
    net: { pvp: true, modeId: '2v2' }, game: { difficulty: 'normal' }, lobbyDifficultyEl: el,
    difficultyFor: () => ({ label: 'NORMAL', id: 'normal' })
  });
  ctx.setLobbyDifficulty();
  assert.equal(el.textContent, 'PVP · 2V2 · NO BOONS');
  ctx.net.modeId = 'ffa';
  ctx.setLobbyDifficulty();
  assert.equal(el.textContent, 'PVP · 1V1V1V1 · NO BOONS');
  ctx.net.modeId = '1v1';
  ctx.setLobbyDifficulty();
  assert.equal(el.textContent, 'DUEL · 1V1 · NO BOONS');
  ctx.net.pvp = false; ctx.net.modeId = 'pve';
  ctx.setLobbyDifficulty();
  assert.equal(el.textContent, 'DIFFICULTY · NORMAL');
});

test('2v2 spawns Team A on the left and Team B on the right, with 1v1 spots unchanged', () => {
  const ctx = loadPvp(['normalizePvpMode', 'pvpModeId', 'pvpSpawnSpot'], {
    net: { pvp: true, modeId: '2v2' },
    ARENA: { cx: 640, cy: 462 }
  });
  for (const slot of [0, 1]) {
    const spot = ctx.pvpSpawnSpot({ slot }, slot);
    assert.ok(spot.x < 640, 'Team A starts on the left half');
  }
  for (const slot of [2, 3]) {
    const spot = ctx.pvpSpawnSpot({ slot }, slot);
    assert.ok(spot.x > 640, 'Team B starts on the right half');
  }
  ctx.net.modeId = '1v1';
  const left = ctx.pvpSpawnSpot({ slot: 0 }, 0);
  const right = ctx.pvpSpawnSpot({ slot: 1 }, 1);
  assert.deepEqual([left.x, left.y, left.aim], [450, 462, 0]);
  assert.deepEqual([right.x, right.y, right.aim], [830, 462, Math.PI]);
});

test('opening Multiplayer keeps the chosen class, name and skin, and the picked Viking carries into PvP and PvE rooms', () => {
  const save = { class: 'sigrun', name: 'RAGNAR' };
  const game = { state: 'menu' };
  const menuEl = { classList: fakeClassList(['hidden']) };
  const multiplayerEl = { classList: fakeClassList(['hidden']) };
  const ctx = loadPvp(['openMultiplayer', 'closeMultiplayer', 'onMultiplayerModeClick'], {
    save, game, menuEl, multiplayerEl,
    hideAllOverlays() {},
    setMenuStatus() {},
    restoreMenuButtons() {},
    syncNameInputs() {},
    syncSecondaryClassPickers() {},
    pvpOpen(mode) { ctx.__opened = 'pvp:' + mode; },
    hostOpen() { ctx.__opened = 'pve'; }
  });
  ctx.openMultiplayer();
  assert.equal(game.state, 'modes');
  assert.equal(multiplayerEl.classList.contains('hidden'), false);
  assert.equal(save.class, 'sigrun', 'opening Multiplayer never resets the chosen class');
  assert.equal(save.name, 'RAGNAR', 'opening Multiplayer never resets the chosen name');
  ctx.onMultiplayerModeClick({ target: { closest: () => ({ getAttribute: () => '2v2' }) } });
  assert.equal(ctx.__opened, 'pvp:2v2');
  ctx.onMultiplayerModeClick({ target: { closest: () => ({ getAttribute: () => 'pve' }) } });
  assert.equal(ctx.__opened, 'pve');
  ctx.closeMultiplayer();
  assert.equal(game.state, 'menu');
  assert.equal(save.class, 'sigrun');
  assert.equal(save.name, 'RAGNAR');

  // Hosting a room builds the local player from the saved class and keeps the save intact.
  const created = [];
  const hostNet = { mode: 'solo', conns: new Map() };
  const hostGame = { state: 'modes' };
  const hostCtx = loadPvp(['normalizePvpMode', 'pvpOpen', 'hostOpen'], {
    save, game: hostGame, net: hostNet,
    Peer: function Peer() {},
    namePickNeeded: () => false,
    setMenuStatus() {},
    goToMenu() {},
    makeRoomCode: () => 'ABC123',
    hostPeerId: (code) => 'ironblood-' + code.toLowerCase(),
    resetInput() {},
    createPlayer(netId, slot, isLocal, cls) {
      created.push(cls);
      return { netId, slot, isLocal, classId: cls, name: save.name };
    },
    rosterOf: () => [],
    showLobby() {},
    setLobbyStatus() {},
    lobbyStartBtn: { disabled: false },
    connectAsHost() {}
  });
  hostCtx.pvpOpen('2v2');
  assert.equal(hostCtx.net.pvp, true);
  assert.equal(hostCtx.net.modeId, '2v2');
  assert.equal(hostCtx.game.state, 'lobby');
  assert.deepEqual(created, ['sigrun'], 'the PvP host room uses the chosen class and skin');
  assert.equal(save.class, 'sigrun');
  assert.equal(save.name, 'RAGNAR');

  hostGame.state = 'modes';
  hostNet.mode = 'solo'; hostNet.pvp = true; hostNet.modeId = '2v2';
  hostCtx.hostOpen();
  assert.equal(hostCtx.net.pvp, false);
  assert.equal(hostCtx.net.modeId, 'pve');
  assert.deepEqual(created, ['sigrun', 'sigrun'], 'the PvE host room uses the chosen class and skin');
  assert.equal(save.class, 'sigrun');
  assert.equal(save.name, 'RAGNAR');

  // The guest class picker starts with the chosen Viking ready to confirm.
  const fills = [];
  let pending = null;
  const joinPickConfirm = { disabled: true };
  const pickerCtx = loadPvp(['armJoinClassPicker'], {
    save, game: { state: 'modes' },
    CLASS_BY_ID: { bjorn: { id: 'bjorn', name: 'BJORN' }, sigrun: { id: 'sigrun', name: 'SIGRÚN' } },
    classFor: (id) => ({ id, name: id === 'sigrun' ? 'SIGRÚN' : 'BJORN' }),
    fillClassCards: (el, id) => fills.push(id),
    joinClassCardsEl: { querySelector: () => null },
    joinPickText: { textContent: '' },
    joinPickConfirm,
    joinPickConfirmLabel: { textContent: '' },
    setBtnText(btn, label, text) { label.textContent = text; },
    menuEl: { classList: fakeClassList() },
    multiplayerEl: { classList: fakeClassList() },
    joinPickEl: { classList: fakeClassList(['hidden']) }
  }, 'let pendingJoinCode = null, pendingJoinClass = null;\nglobalThis.__pending = () => ({ code: pendingJoinCode, cls: pendingJoinClass });\n');
  pickerCtx.armJoinClassPicker('ROOM42');
  pending = pickerCtx.__pending();
  assert.equal(pending.code, 'ROOM42');
  assert.equal(pending.cls, 'sigrun', 'the join picker preselects the chosen class');
  assert.deepEqual(fills, ['sigrun']);
  assert.equal(joinPickConfirm.disabled, false);
  assert.match(pickerCtx.joinPickText.textContent, /YOUR VIKING IS READY/);
});
