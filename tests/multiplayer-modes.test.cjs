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
    contains(c) { return set.has(c); },
    toggle(c, on) {
      if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); }
      else if (on) set.add(c);
      else set.delete(c);
    }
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
  const mode1v1Btn = { focused: 0, focus() { this.focused++; } };
  const multiplayerBtn = { focused: 0, focus() { this.focused++; } };
  const modeStatuses = [];
  const ctx = loadPvp(['openMultiplayer', 'closeMultiplayer', 'onMultiplayerModeClick'], {
    save, game, menuEl, multiplayerEl, mode1v1Btn, multiplayerBtn,
    hideAllOverlays() {},
    setMenuStatus() {},
    setModeStatus(msg, kind) { modeStatuses.push([msg, kind]); },
    focusEl(el) { if (el && typeof el.focus === 'function') el.focus(); },
    restoreMenuButtons() {},
    syncNameInputs() {},
    syncSecondaryClassPickers() {},
    pvpOpen(mode) { ctx.__opened = 'pvp:' + mode; },
    hostOpen() { ctx.__opened = 'pve'; }
  });
  ctx.openMultiplayer();
  assert.equal(game.state, 'modes');
  assert.equal(multiplayerEl.classList.contains('hidden'), false);
  assert.equal(mode1v1Btn.focused, 1, 'opening Multiplayer focuses the first mode card');
  assert.ok(modeStatuses.length > 0, 'the mode screen status line is cleared on open');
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
  assert.equal(multiplayerBtn.focused, 1, 'closing Multiplayer restores focus to the Multiplayer button');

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

test('mode screen join errors are visible on the mode screen and focus the code input', () => {
  assert.match(html, /<div class="menu-status mode-status" id="modeStatus" role="status"><\/div>/);
  assert.match(html, /id="modeJoinCode"[^>]*aria-label="Room code"/);
  const statuses = [], menu = [], focuses = [], modesSeen = [];
  const ctx = loadPvp(['setJoinPickError', 'openJoinPick'], {
    game: { state: 'modes' },
    modeJoinCodeEl: { focus() { focuses.push('code'); } },
    setModeStatus(msg, kind) { statuses.push([msg, kind]); },
    setMenuStatus(msg, kind) { menu.push([msg, kind]); },
    focusEl(el) { if (el && typeof el.focus === 'function') el.focus(); },
    canOpenJoinPick(fromModes) { modesSeen.push(fromModes); return true; },
    normalizeRoomCode() { return 'AB'; }
  });
  ctx.openJoinPick('ab', true);
  assert.deepEqual(modesSeen, [true]);
  assert.deepEqual(statuses[statuses.length - 1], ['Enter the room code from your friend.', 'err']);
  assert.equal(menu.length, 0, 'the hidden main-menu status is not used while the mode screen is open');
  assert.deepEqual(focuses, ['code'], 'the room code input takes focus after an error');

  // The main-menu join field keeps its old menu status path.
  ctx.openJoinPick('ab', false);
  assert.deepEqual(modesSeen, [true, false]);
  assert.equal(statuses.length, 1, 'mode status is untouched for a main-menu join');
  assert.equal(menu[0][0], 'Enter the room code from your friend.');
  assert.equal(menu[0][1], 'err');
  assert.deepEqual(focuses, ['code']);
});

test('Escape on the mode screen closes it back to the main menu', () => {
  let closed = 0, prevented = 0;
  const ctx = loadPvp(['handleNonPlayingKey'], {
    game: { state: 'modes' }, closeMultiplayer() { closed++; },
    isQuitConfirmOpen: () => false, isEnterKey: () => false,
    handleUpgradeChoiceKey() {}, handleNonPlayingEnterKey() {}, handleNonPlayingPauseKey() {}
  });
  ctx.handleNonPlayingKey({ repeat: false, code: 'Escape', preventDefault() { prevented++; } });
  assert.equal(closed, 1);
  assert.equal(prevented, 1);
});

test('Escape from the room-code input closes the mode screen and cancels the join picker', () => {
  let closed = 0, cancelled = 0, prevented = 0;
  const game = { state: 'modes' };
  const ctx = loadPvp(['handleTextFieldKey', 'handleTextFieldEscape'], {
    game, joinCodeEl: {}, joinBtn: {}, modeJoinCodeEl: {}, modeJoinBtn: {},
    menuNameEl: {}, lobbyNameEl: {}, clickRoomJoinOnEnter() { return false; },
    closeMultiplayer() { closed++; }, cancelJoinPick() { cancelled++; }
  });
  const esc = () => ({ repeat: false, code: 'Escape', target: {}, preventDefault() { prevented++; } });
  ctx.handleTextFieldKey(esc(), 'input');
  assert.equal(closed, 1, 'Escape in the focused mode room-code input closes the mode screen');
  assert.equal(prevented, 1);
  game.state = 'joining';
  ctx.handleTextFieldKey(esc(), 'input');
  assert.equal(cancelled, 1, 'Escape in a text field also cancels an open join picker');
  assert.equal(prevented, 2);
  ctx.handleTextFieldKey({ repeat: false, code: 'KeyA', target: {}, preventDefault() { prevented++; } }, 'input');
  assert.equal(closed, 1); assert.equal(cancelled, 1); assert.equal(prevented, 2, 'ordinary typing is left untouched');
});

test('a PvP same-peer reconnect uses PvP leave handling instead of raid removal', () => {
  const left = [];
  let closed = 0, raidRemoved = 0;
  const oldPlayer = { name: 'OLD' };
  const oldConn = { peer: 'peer1', close() { closed++; } };
  const net = { mode: 'host', pvp: true, conns: new Map([['peer1', { conn: oldConn, player: oldPlayer, lastSeen: 1 }]]) };
  const ctx = loadPvp(['replaceStaleConn'], {
    net,
    onPvpGuestLeft(p) { left.push(p); },
    removePlayerFromRaid() { raidRemoved++; }
  });
  ctx.replaceStaleConn({ peer: 'peer1' }, { conn: oldConn, player: oldPlayer });
  assert.equal(closed, 1);
  assert.equal(net.conns.has('peer1'), false, 'the stale entry is removed before its close event can fire again');
  assert.deepEqual(left, [oldPlayer]);
  assert.equal(raidRemoved, 0, 'PvP never runs PvE boss rescaling removal');
  const closeCtx = loadPvp(['onHostConnClosed'], {
    net,
    onPvpGuestLeft(p) { left.push(p); },
    removePlayerFromRaid() { raidRemoved++; }
  });
  closeCtx.onHostConnClosed(oldConn);
  assert.equal(left.length, 1, 'a late close for the stale link does nothing');
});

test('PvP leaves after a finished round keep the result and disable rematch; active leaves use mode wording', () => {
  const snaps = [], shown = [];
  const players = [{ netId: 1, name: 'A' }, { netId: 2, name: 'B' }, { netId: 3, name: 'C' }, { netId: 4, name: 'D' }];
  const button = { classList: fakeClassList(), disabled: false };
  const hint = { textContent: '' };
  const ctx = loadPvp([
    'normalizePvpMode', 'pvpModeId', 'pvpModeInfo', 'pvpRequiredPlayers', 'pvpRematchReady',
    'applyDuelRematchAvailability', 'pvpRoomWord', 'removePvpPlayer', 'onPvpGuestLeftMatch',
    'onPvpGuestLeftEnded', 'onPvpGuestLeft'
  ], {
    players,
    net: { mode: 'host', pvp: true, modeId: '2v2' },
    game: { state: 'ended', endInfo: { pvp: true, abandoned: false, winnerName: 'A', loserName: 'B' }, lobbyRoster: [] },
    duelRematchBtn: button, duelEndHint: hint, hudCache: { party: '' },
    hasOpenGuest: () => true,
    resetInput() {},
    showDuelEnd(info) { shown.push(info); },
    hostSendSnapshot() { snaps.push(players.length); },
    setLobbyStatus() {}, renderLobby() {}, rosterOf: () => [], pvpLobbyStatus: () => ['', '']
  });
  const completed = ctx.game.endInfo;
  ctx.onPvpGuestLeft(players[3]);
  assert.equal(ctx.game.state, 'ended');
  assert.equal(ctx.game.endInfo, completed, 'a guest leaving after the result does not overwrite it');
  assert.equal(completed.abandoned, false);
  assert.equal(players.length, 3);
  assert.equal(button.classList.contains('hidden'), true);
  assert.equal(button.disabled, true, 'rematch is disabled when the room is no longer full');
  assert.equal(hint.textContent, 'PRESS ESC FOR THE MAIN MENU');
  assert.deepEqual(snaps, [3]);
  assert.equal(shown.length, 0, 'no abandoned result screen replaces the finished result');

  ctx.game.state = 'playing';
  ctx.game.endInfo = null;
  snaps.length = 0;
  ctx.onPvpGuestLeftMatch(players[0]);
  assert.equal(ctx.game.state, 'ended');
  assert.equal(shown.length, 1);
  assert.equal(shown[0].abandoned, true);
  assert.equal(shown[0].text, 'A left the match.');
  assert.equal(snaps.length, 1, 'remaining guests receive the abandoned snapshot');
  assert.equal(ctx.pvpRoomWord(), 'match');
  ctx.net.modeId = '1v1';
  assert.equal(ctx.pvpRoomWord(), 'duel');
});

test('rematch stays off when a finished 2v2 room drops below four players', () => {
  const starts = [];
  let guestSent = 0;
  const button = { classList: fakeClassList(), disabled: false };
  const hint = { textContent: '' };
  const ctx = loadPvp([
    'normalizePvpMode', 'pvpModeId', 'pvpModeInfo', 'pvpRequiredPlayers', 'pvpRematchReady',
    'applyDuelRematchAvailability', 'hostStartDuelRematch', 'duelRematch'
  ], {
    players: [{}, {}, {}],
    net: { pvp: true, mode: 'host', modeId: '2v2' },
    game: { state: 'ended', endInfo: { pvp: true } },
    hasOpenGuest: () => true,
    startPvpMatch() { starts.push('start'); },
    duelRematchBtn: button, duelEndHint: hint,
    guestCanSend: () => true, sendGuest() { guestSent++; }
  });
  assert.equal(ctx.pvpRematchReady(), false);
  ctx.applyDuelRematchAvailability(false);
  assert.equal(button.classList.contains('hidden'), true);
  assert.equal(button.disabled, true);
  assert.equal(hint.textContent, 'PRESS ESC FOR THE MAIN MENU');
  ctx.duelRematch();
  assert.deepEqual(starts, [], 'host rematch refuses an under-filled room');
  ctx.players.push({});
  assert.equal(ctx.pvpRematchReady(), true);
  ctx.duelRematch();
  assert.deepEqual(starts, ['start']);
  ctx.net.mode = 'guest';
  ctx.duelRematch();
  assert.equal(guestSent, 1, 'a guest with a full room can ask the host for a rematch');
});

test('game run ids keep the same 48-character range the Worker accepts', () => {
  const ctx = loadPvp(['cleanRunId']);
  const id = 'a'.repeat(40);
  assert.equal(ctx.cleanRunId(id), id);
  assert.equal(ctx.cleanRunId('b'.repeat(60)).length, 48);
  assert.equal(ctx.cleanRunId('run_1!x'), 'run1x');
});
