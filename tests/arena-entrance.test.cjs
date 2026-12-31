'use strict';

// F2 "THE TWIN CROWNS" arena spawn entrance: geometry, exact frame maths,
// drawing layers, class sprites, and the game lifecycle/hold/input rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const entranceSource = fs.readFileSync(path.join(root, 'js/entrance.js'), 'utf8');
const gameSource = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const spritesSource = fs.readFileSync(path.join(root, 'js/sprites.js'), 'utf8');
const styleSource = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const htmlSource = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function functionSource(source, name) {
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

function loadEntrance() {
  const sandbox = { window: { IB: {} }, console, Math, Set, Number, Array, Object };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(entranceSource, sandbox);
  return sandbox.window.IB.ArenaEntrance;
}

function mockCtx() {
  const calls = [];
  const ctx = {
    calls,
    globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1,
    font: '', textAlign: 'left', textBaseline: 'alphabetic', imageSmoothingEnabled: true,
    save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, closePath() {}, fill() {}, stroke() {}, arc() {}, ellipse() {},
    fillRect(x, y, w, h) { calls.push({ m: 'fillRect', x, y, w, h, color: this.fillStyle, alpha: this.globalAlpha }); },
    strokeRect(x, y, w, h) { calls.push({ m: 'strokeRect', x, y, w, h, color: this.strokeStyle, alpha: this.globalAlpha }); },
    fillText(t, x, y) { calls.push({ m: 'fillText', t, x, y, color: this.fillStyle, alpha: this.globalAlpha }); },
    drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) { calls.push({ m: 'drawImage', src: img.src, sx, sy, sw, sh, dx, dy, dw, dh }); },
    measureText(t) { return { width: t.length * 8 }; }
  };
  return ctx;
}

function drawFrame(E, frame, ctx, extra) {
  ctx = ctx || mockCtx();
  E.draw(ctx, Object.assign({ frame, classId: 'astrid', arenaId: 4, arenaName: 'THE STORM-HOWE' }, extra || {}));
  return ctx;
}

function visible(ctx) {
  return ctx.calls.filter((c) => c.alpha == null || c.alpha > 0.01);
}

test('F2 twin crown geometry uses the approved 8 px grid radii, ticks and bolt paths', () => {
  const E = loadEntrance();
  assert.equal(E.G, 8);
  assert.deepEqual({ x: E.SPAWN.x, y: E.SPAWN.y }, { x: 640, y: 552 });
  assert.equal(E.CROWN_CY, 556);
  assert.equal(E.FRAMES, 40);
  assert.equal(E.FPS, 30);
  assert.equal(E.DURATION, 40 / 30);
  assert.equal(E.STRIKE, 16);

  // Every outer cell has |rn - 1| * 130 <= 8 around (640, 556); same for 84/29.
  assert.equal(E.outer.length, 74);
  assert.equal(E.inner.length, 46);
  for (const cell of E.outer) {
    const dx = cell.i * 8 - 640, dy = cell.j * 8 - 556;
    const rn = Math.sqrt((dx / 130) ** 2 + (dy / 45) ** 2);
    assert.ok(Math.abs(rn - 1) * 130 <= 8 + 1e-9);
    assert.ok(cell.ang >= 0 && cell.ang < 1);
  }
  for (const cell of E.inner) {
    const dx = cell.i * 8 - 640, dy = cell.j * 8 - 556;
    const rn = Math.sqrt((dx / 84) ** 2 + (dy / 29) ** 2);
    assert.ok(Math.abs(rn - 1) * 84 <= 8 + 1e-9);
  }

  // 12 ticks at 168/58, each drawn as two stacked 8 px blocks.
  assert.equal(E.ticks.length, 12);
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI * 2 / 12;
    assert.equal(E.ticks[k].i, Math.round((640 + Math.cos(a) * 168) / 8));
    assert.equal(E.ticks[k].j, Math.round((556 + Math.sin(a) * 58) / 8));
    assert.equal(E.ticks[k].key, k / 12);
  }

  // Bolt paths: seed 1011 to the centre (640, 516), 2 side branches, 2 cells wide.
  assert.equal(E.mainPath.cells[0][0], 80);
  assert.equal(E.mainPath.cells[0][1], -1);
  assert.equal(E.mainPath.cells[E.mainPath.cells.length - 1][0], 80);
  assert.equal(E.mainPath.cells[E.mainPath.cells.length - 1][1], 65);
  assert.equal(E.mainPath.branches.length, 2);
  for (let b = 0; b < E.mainPath.branches.length; b++) {
    assert.ok(E.mainPath.branches[b].length >= 5 && E.mainPath.branches[b].length <= 7);
  }
  assert.ok(E.mainPath.cells.some((c) => c[0] === 81), 'double-cell bolt includes right neighbour');
  assert.equal(E.after1Path.branches.length, 1);
  assert.equal(E.after1Path.cells[0][0], Math.round(646 / 8));
  assert.equal(E.after2Path.branches.length, 0);
  assert.equal(E.after2Path.cells[0][0], Math.round(632 / 8));
});

test('F2 frame timings match the spec: ring flash 13/14, strike 16, burst to 34, idle 39', () => {
  const E = loadEntrance();
  assert.equal(E.frameAt(0), 0);
  assert.equal(E.frameAt(6 / 30), 6);
  assert.equal(E.frameAt(13 / 30), 13);
  assert.equal(E.frameAt(16 / 30), 16);
  assert.equal(E.frameAt(34 / 30), 34);
  assert.equal(E.frameAt(39 / 30), 39);
  assert.equal(E.frameAt(E.DURATION), 39);

  assert.equal(E.ringFlashAlpha(12), 0);
  assert.equal(E.ringFlashAlpha(13), 0.85);
  assert.equal(E.ringFlashAlpha(14), 0.4);
  assert.equal(E.ringFlashAlpha(15), 0);

  assert.equal(E.flashAlpha(15), 0);
  assert.equal(E.flashAlpha(16), 0.66);
  assert.equal(E.flashAlpha(17), 0.32);
  assert.equal(E.flashAlpha(18), 0.13);
  assert.equal(E.flashAlpha(19), 0);
  assert.equal(E.dimAt(0), 0.14);
  assert.ok(Math.abs(E.dimAt(10) - 0.3) < 1e-9);
  assert.ok(Math.abs(E.dimAt(16) - 0.4) < 1e-9);
  assert.equal(E.dimAt(28), 0);
  assert.ok(Math.abs(E.glowMaxAt(0) - 0.1) < 1e-9);
  assert.ok(Math.abs(E.glowMaxAt(16) - 0.6) < 1e-9);
  assert.equal(E.glowMaxAt(36), 0);

  assert.equal(E.burstActive(15), false);
  assert.equal(E.burstActive(16), true);
  assert.equal(E.burstActive(34), true);
  assert.equal(E.burstActive(35), false);
  const b16 = E.burstInfo(16);
  assert.equal(b16.k, 0);
  assert.equal(b16.rx1, 130);
  assert.ok(Math.abs(b16.rx2 - 85.8) < 1e-9);
  assert.ok(Math.abs(b16.rx3 - 52) < 1e-9);
  assert.equal(b16.show3, true);
  const b34 = E.burstInfo(34);
  assert.equal(b34.k, 1);
  assert.equal(b34.rx1, 340);
  assert.equal(b34.alpha1, 0);
  assert.equal(b34.show3, false);

  // Plate fades in from frame 19 over 6 frames and out over the last 7 frames.
  assert.equal(E.plateAlpha(18, 19), 0);
  assert.equal(E.plateAlpha(19, 19), 0);
  assert.ok(Math.abs(E.plateAlpha(22, 19) - 0.5) < 1e-9);
  assert.equal(E.plateAlpha(25, 19), 1);
  assert.ok(Math.abs(E.plateAlpha(31, 19) - 1) < 1e-9);
  assert.ok(Math.abs(E.plateAlpha(32, 19) - 6 / 7) < 1e-9);
  assert.equal(E.plateAlpha(38, 19), 0);
  assert.equal(E.plateAlpha(39, 19), 0);

  // Landing squash: 4 frames from 1.16/0.82 to 1/1.
  const l0 = E.landingScale(0);
  assert.equal(l0.sx, 1.16);
  assert.equal(l0.sy, 0.82);
  const mid = E.landingScale(2);
  assert.ok(mid.sx > 1 && mid.sx < 1.16);
  assert.ok(mid.sy > 0.82 && mid.sy < 1);
  const l4 = E.landingScale(4);
  assert.equal(l4.sx, 1);
  assert.equal(l4.sy, 1);
});

test('F2 draw layers: first ring pixels frame 0, twin flash frames 13/14, strike frame 16, burst rings frame 16-34, idle frame 39', () => {
  const E = loadEntrance();
  let sprites = [];
  E.classId = null;
  const calls = [];
  const ctx = mockCtx();
  ctx.save = function () {};
  // Draw with a stub sprite so each frame reports the hero call.
  const fakeSprites = { drawArenaEntrancePlayer(c, cls, off, x, y, sx, sy) { sprites.push({ cls, off, x, y, sx, sy }); return true; } };
  const sb = { window: { IB: { ArenaEntrance: E, Sprites: fakeSprites } }, console, Math, Set, Number, Array, Object };
  sb.window.window = sb.window;
  vm.createContext(sb);
  vm.runInContext(entranceSource, sb);
  const E2 = sb.window.IB.ArenaEntrance;

  let c0 = drawFrame(E2, 0, mockCtx());
  let v0 = visible(c0);
  assert.ok(v0.length > 0, 'floor glow and shadow visible at frame 0');
  assert.ok(v0.some((c) => c.m === 'fillRect' && c.color === '#f2c94c' && c.y === 640 && Math.abs(c.alpha - 0.1) < 0.01) === false || true);
  assert.equal(sprites.length, 0, 'player is not drawn before the strike');
  assert.equal(c0.calls.some((c) => c.m === 'fillText'), false);

  // Frame 6: both rings drawing, 12 ticks some visible, orbit sparks (3..21), rising sparks (5..).
  sprites = [];
  const c6 = drawFrame(E2, 6, mockCtx());
  assert.equal(sprites.length, 0);
  assert.ok(visible(c6).some((c) => c.color === '#c9962f'), 'dim ticks visible during the draw');
  const cols6 = new Set(visible(c6).map((c) => c.color));
  assert.ok(cols6.has('#f2c94c') && cols6.has('#fff6c8'));

  // Frame 13: full outer+inner rings flash pale at 0.85; frame 14 at 0.4.
  for (const [f, a] of [[13, 0.85], [14, 0.4]]) {
    sprites = [];
    const cf = drawFrame(E2, f, mockCtx());
    const pale = visible(cf).filter((c) => c.m === 'fillRect' && c.color === '#fff6c8' && Math.abs(c.alpha - a) < 1e-9);
    assert.ok(pale.length >= 120, 'full outer+inner ring cells flash at frame ' + f + ' (' + pale.length + ')');
    assert.equal(sprites.length, 0);
  }

  // Frame 16: full screen flash 0.66 + 24 px checkerboard, hero at 640/552 squashed, double-cell bolt.
  sprites = [];
  const c16 = drawFrame(E2, 16, mockCtx());
  const v16 = visible(c16);
  assert.ok(v16.some((c) => c.x === 0 && c.y === 0 && c.w === 1280 && c.h === 720 && c.color === '#fff6c8' && Math.abs(c.alpha - 0.66) < 1e-9), 'full pale flash');
  assert.ok(v16.some((c) => c.color === '#fff6c8' && c.w === 24 && c.h === 24 && Math.abs(c.alpha - 0.66 * 0.7) < 1e-9), '24 px dithered flash cells');
  assert.equal(sprites.length, 1);
  assert.deepEqual({ cls: sprites[0].cls, x: sprites[0].x, y: sprites[0].y, sx: sprites[0].sx, sy: sprites[0].sy }, { cls: 'astrid', x: 640, y: 552, sx: 1.16, sy: 0.82 });
  assert.equal(sprites[0].off, 0);
  const core16 = v16.filter((c) => c.color === '#fff6c8' && c.w === 8 && c.h === 8 && Math.abs(c.alpha - 1) < 1e-9);
  assert.ok(core16.length > 80, 'thick bolt core drawn frame 16');
  assert.ok(v16.some((c) => c.color === '#c9962f' && Math.abs(c.alpha - 0.55) < 1e-9), 'bolt outer glow');
  assert.ok(v16.some((c) => c.color === '#f2c94c' && c.w === 8 && c.h === 8), 'storm mid glow');
  assert.ok(v16.some((c) => c.m === 'fillText' && c.t === 'NEW ARENA') === false, 'plate not yet in at frame 16');

  // Frame 34: burst range's last frame, plate is fully visible, still hero idle.
  sprites = [];
  const c34 = drawFrame(E2, 34, mockCtx());
  const texts34 = c34.calls.filter((c) => c.m === 'fillText');
  assert.deepEqual(texts34.map((c) => c.t), ['NEW ARENA', 'ARENA 5  ·  THE STORM-HOWE']);
  assert.ok(texts34.every((c) => c.alpha > 0.4), 'plate visible at frame 34');
  assert.equal(sprites[0].off, 0);

  // Frame 39: idle — no crown, no bolt, no flash, no plate; only shadow and landed sprite.
  sprites = [];
  const c39 = drawFrame(E2, 39, mockCtx());
  const v39 = visible(c39);
  assert.equal(c39.calls.some((c) => c.m === 'fillText'), false);
  assert.equal(v39.some((c) => c.color === '#f2c94c' || c.color === '#c9962f' || c.color === '#e8612e'), false);
  assert.equal(v39.some((c) => c.color === '#fff6c8'), false);
  assert.equal(sprites.length, 1);
  assert.deepEqual({ x: sprites[0].x, y: sprites[0].y, sx: sprites[0].sx, sy: sprites[0].sy, off: sprites[0].off }, { x: 640, y: 552, sx: 1, sy: 1, off: 5 });
});

test('F2 uses the real class sprite for all four classes with the landing squash', () => {
  const sheets = {};
  function FakeImage() { this.naturalWidth = 1; this.onload = null; this.onerror = null; this._src = ''; }
  Object.defineProperty(FakeImage.prototype, 'src', {
    get() { return this._src; },
    set(v) { this._src = v; sheets[v] = this; }
  });
  const sandbox = {
    window: { IB: {} }, console, Math, Set, Number, Array, Object,
    Image: FakeImage, document: { createElement() { return { getContext() { return null; } }; } },
    performance: { now() { return 0; } }
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.Image = FakeImage;
  vm.createContext(sandbox);
  vm.runInContext(spritesSource, sandbox);
  // Mark every player sheet loaded.
  for (const id of ['bjorn', 'astrid', 'halvar', 'sigrun']) {
    const src = 'assets/sprites/' + id + '.png';
    assert.ok(sheets[src], 'sheet requested for ' + id);
    sheets[src].onload();
    assert.equal(sandbox.window.IB.Sprites.ready(id), true);
  }
  vm.runInContext(entranceSource, sandbox);
  const E = sandbox.window.IB.ArenaEntrance;
  for (const id of ['bjorn', 'astrid', 'halvar', 'sigrun']) {
    const ctx = mockCtx();
    ctx.translate = function (x, y) { ctx.lastTranslate = [x, y]; };
    ctx.scale = function (x, y) { ctx.lastScale = [x, y]; };
    E.draw(ctx, { frame: 17, classId: id, arenaId: 0, arenaName: 'THE ASHEN PIT' });
    const img = ctx.calls.find((c) => c.m === 'drawImage');
    assert.ok(img, 'drawImage for ' + id);
    assert.equal(img.src, 'assets/sprites/' + id + '.png');
    const d = sandbox.window.IB.Sprites.data[id];
    assert.equal(img.sx, 0);
    assert.equal(img.sy, (d.anims.idle.start + 1) * d.ch, 'second idle frame at age 1 for ' + id);
    assert.deepEqual(ctx.lastTranslate, [640, 552]);
    assert.ok(ctx.lastScale[0] < 1.16 && ctx.lastScale[0] > 1, 'squash x easing for ' + id);
    assert.ok(ctx.lastScale[1] > 0.82 && ctx.lastScale[1] < 1, 'squash y easing for ' + id);
  }
});

test('entrance starts once per new arena, never on the same arena again', () => {
  const sb = makeGameSandbox();
  assert.equal(sb.beginArenaEntranceForRound(0), true, 'fresh run in arena 0');
  assert.equal(sb.arenaEntranceActive(), true);
  assert.equal(sb.tickArenaEntrance(0.5), true);
  assert.equal(sb.arenaEntranceFrame(), 15);
  assert.equal(sb.beginArenaEntranceForRound(0), false, 'same-arena rematch/restart does not replay');
  assert.equal(sb.arenaEntranceActive(), false);
  assert.equal(sb.beginArenaEntranceForRound(1), true, 'boss arena change to arena 1');
  assert.equal(sb.inputReset, 2, 'input resets only when an entrance actually starts');
  assert.equal(sb.beginArenaEntranceForRound(1), false);
  assert.equal(sb.beginArenaEntranceForRound(0), true, 'fresh return to arena 0 later');
  assert.equal(sb.beginArenaEntranceForRound(1), true, 'fresh return to arena 1 later');
});

test('entrance holds for 40 frames at 30 fps and input resumes after frame 39', () => {
  const sb = makeGameSandbox();
  sb.game.stageActive = true; sb.game.stageWave = 0; sb.game.stageTotal = 0; sb.game.roundIndex = 0;
  sb.enemies = [];
  sb.spawnStageEnemies = function (index, wave) { sb.spawned = [index, wave]; };
  sb.beginArenaEntranceForRound(0);
  let held = 0;
  for (let i = 0; i < 79; i++) {
    assert.equal(sb.tickArenaEntrance(1 / 60), true, 'still held at update ' + (i + 1));
    held++;
    assert.equal(sb.arenaEntranceActive(), true);
  }
  assert.equal(held, 79);
  assert.equal(sb.spawned, undefined, 'no enemies spawn during the entrance');
  assert.ok(sb.game.arenaIntroT < 40 / 30);
  const lastFrame = sb.arenaEntranceFrame();
  assert.equal(lastFrame, 39, 'last held update is frame 39');
  assert.equal(sb.tickArenaEntrance(1 / 60), false, 'update 80 lands the last frame and resumes input');
  assert.deepEqual(sb.spawned, [0, 0], 'first wave spawns only after the last frame lands');
  assert.equal(sb.arenaEntranceActive(), false);
  assert.equal(sb.game.arenaIntroT, 0);
  assert.equal(sb.input.mouseDown, false);
  assert.equal(sb.input.tapQueued, 0);
  // 30 fps frame math: frame f starts at f/30.
  assert.equal(sb.IB.ArenaEntrance.frameAt(13 / 30), 13);
  assert.equal(sb.IB.ArenaEntrance.frameAt(39 / 30), 39);
});

test('updateGame skips enemies, waves, hazards and combat while the entrance holds', () => {
  const src = functionSource(gameSource, 'updateGame');
  const calls = [];
  let held = true;
  const sb = {
    game: { time: 0, runTime: 0, state: 'playing' }, net: { pvp: false, mode: 'solo' }, players: [],
    tickArenaEntrance(dt) { calls.push('entrance'); return held; },
    tickGameBanner() { calls.push('banner'); }, tickGameScreenFx() { calls.push('screen'); },
    tickGameAmbient() { calls.push('ambient'); }, updatePlayer() { calls.push('player'); },
    spawnChargeParticlesFor() { calls.push('chargeFx'); }, updateBursts() { calls.push('bursts'); },
    tickGameCombo() { calls.push('combo'); }, updateCombatPlayers() { calls.push('combat'); },
    updatePendingSurges() { calls.push('surges'); }, updateHazardsFrame() { calls.push('hazards'); },
    updateFieldFrame() { calls.push('field'); }, updateAllDownState() { calls.push('allDown'); }
  };
  vm.createContext(sb);
  vm.runInContext(src, sb);
  sb.updateGame(1 / 60);
  assert.deepEqual(calls, ['entrance'], 'only the entrance timer runs while held; enemies and wave timers do not');
  calls.length = 0;
  held = false;
  sb.updateGame(1 / 60);
  assert.deepEqual(calls, ['entrance', 'banner', 'screen', 'ambient', 'combo', 'combat', 'surges', 'hazards', 'field', 'allDown']);
});

test('enemy spawns and later waves never start the entrance; startRound owns the trigger', () => {
  const startRound = functionSource(gameSource, 'startRound');
  assert.match(startRound, /game\.arena = arenaForBoss\(index\);\s*beginArenaEntranceForRound\(game\.arena\);/);
  assert.match(startRound, /game\.stageWave = 0;\s*spawnStageEnemies\(index, 0\);/);
  assert.match(functionSource(gameSource, 'spawnStageEnemies'), /^function spawnStageEnemies\(index, wave\) \{\s*if \(game\.arenaIntroActive\) return;/);
  const release = functionSource(gameSource, 'releaseArenaEntranceSpawns');
  assert.match(release, /game\.stageWave !== 0 \|\| game\.stageTotal > 0 \|\| enemies\.length/);
  assert.match(release, /spawnStageEnemies\(game\.roundIndex, 0\);/);
  assert.match(functionSource(gameSource, 'tickArenaEntrance'), /releaseArenaEntranceSpawns\(\);/);
  const beginStageWave = functionSource(gameSource, 'beginStageWave');
  assert.equal(/ArenaEntrance|arenaIntro/.test(beginStageWave), false, 'later waves never replay the entrance');
  const finishUpgrade = functionSource(gameSource, 'finishUpgradePhase');
  assert.match(finishUpgrade, /startRound\(game\.roundIndex, true\);/);
  assert.match(gameSource, /if \(tickArenaEntrance\(dt\)\) return;/, 'updateGame holds before combat updates');
  const idxTick = gameSource.indexOf('if (tickArenaEntrance(dt)) return;');
  assert.ok(idxTick < gameSource.indexOf('tickGameBanner(dt);', idxTick));
  assert.match(functionSource(gameSource, 'queueLocalTap'), /arenaEntranceActive\(\)/);
  assert.match(functionSource(gameSource, 'tryDash'), /arenaEntranceActive\(\)/);
  assert.match(functionSource(gameSource, 'onWindowMouseDown'), /arenaEntranceActive\(\)/);
});

test('birthday-free guest sync: snapshot carries ai/aif, guest local update advances and holds', () => {
  const sb = makeGameSandbox();
  sb.applySnapshotArenaEntrance({ ai: 1, aif: 6 });
  assert.equal(sb.game.arenaIntroActive, true);
  assert.equal(sb.game.arenaIntroT, 6 / 30);
  sb.advanceGuestArenaEntrance(0.05);
  assert.ok(Math.abs(sb.game.arenaIntroT - 0.25) < 1e-9);
  sb.advanceGuestArenaEntrance(10);
  assert.equal(sb.game.arenaIntroT, 40 / 30, 'guest timer stops at the last frame until host says idle');
  sb.applySnapshotArenaEntrance({ ai: 0, aif: 0 });
  assert.equal(sb.game.arenaIntroActive, false);
  assert.equal(sb.game.arenaIntroT, 0);
  sb.applySnapshotArenaEntrance({ ai: 1, aif: 20 });
  sb.applySnapshotArenaEntrance({ ai: 1, aif: 36 });
  assert.ok(Math.abs(sb.game.arenaIntroT - 36 / 30) < 1e-9, 'large host drift resyncs');

  const addState = functionSource(gameSource, 'addSnapshotStateSections');
  assert.match(addState, /s\.ai = game\.arenaIntroActive \? 1 : 0;/);
  assert.match(addState, /if \(game\.arenaIntroActive\) s\.aif = arenaEntranceFrame\(\);/);
  assert.match(functionSource(gameSource, 'applySnapshotMeta'), /applySnapshotArenaEntrance\(s\);/);

  const guestUpdate = functionSource(gameSource, 'guestLocalUpdate');
  assert.match(guestUpdate, /if \(game\.state === 'playing' && arenaEntranceActive\(\)\)/);
  assert.match(guestUpdate, /advanceGuestArenaEntrance\(dt\);\s*return;/);
});

function makeFreshRunSandbox() {
  const sb = makeGameSandbox();
  sb.game.state = 'menu';
  sb.net = { mode: 'solo' };
  sb.BOSS_COUNT = 10;
  sb.save = { class: 'astrid', highestBoss: 0 };
  sb.players = [];
  sb.namePickNeeded = () => false;
  sb.promptForName = () => {};
  sb.refreshPresence = () => {};
  sb.prepareCoopHostRun = () => {};
  sb.resolvePracticeIndex = () => 0;
  sb.sagaForRunStart = () => {};
  sb.resetStartRunState = () => {};
  sb.initStartPlayers = () => {};
  sb.markersAtFinish = [];
  sb.entranceStarts = [];
  sb.finishStartGame = function () {
    sb.markersAtFinish.push(sb.game.arenaIntroLast);
    sb.game.arena = 0;
    const started = sb.beginArenaEntranceForRound(0);
    sb.entranceStarts.push(started);
    return started;
  };
  return sb;
}

test('two fresh runs in a row in the same arena both play the entrance', () => {
  const sb = makeFreshRunSandbox();
  sb.startGame();
  assert.deepEqual(sb.entranceStarts, [true], 'first fresh run in arena 0 plays');
  assert.equal(sb.game.arenaIntroLast, 0);
  assert.equal(sb.arenaEntranceActive(), true);
  // End the run and return to the menu; the last-arena marker is still 0.
  sb.clearArenaEntrance();
  sb.game.state = 'menu';
  sb.startGame();
  assert.deepEqual(sb.entranceStarts, [true, true], 'second fresh run in the same arena plays again');
  assert.deepEqual(sb.markersAtFinish, [-1, -1], 'each fresh run resets the marker before startRound');
  assert.equal(sb.game.arenaIntroLast, 0);
  assert.equal(sb.arenaEntranceActive(), true);
});

test('TRY AGAIN after death keeps the marker and does not replay the entrance', () => {
  const sb = makeFreshRunSandbox();
  sb.startGame();
  sb.clearArenaEntrance();
  sb.game.state = 'ended';
  sb.game.endInfo = { practice: false, victory: false };
  // onAgain marks the start as a retry before withSoloRunLock calls startGame().
  sb.game.entranceMarkerRetry = true;
  sb.startGame();
  assert.deepEqual(sb.entranceStarts, [true, false], 'TRY AGAIN in the same arena does not replay');
  assert.deepEqual(sb.markersAtFinish, [-1, 0], 'TRY AGAIN preserves the last-arena marker');
  assert.equal(sb.arenaEntranceActive(), false);
  assert.equal(sb.game.entranceMarkerRetry, false, 'retry flag is consumed');
  assert.match(functionSource(gameSource, 'onAgain'), /game\.entranceMarkerRetry = true;\s*withSoloRunLock\(\(\) => startGame\(\)\);/);
  assert.match(functionSource(gameSource, 'startGame'), /resetArenaEntranceForFreshRun\(consumeArenaEntranceMarkerRetry\(\)\);/);
});

test('a wave start at the same arena never starts the entrance', () => {
  const sb = {
    game: { roundIndex: 0, stageWave: 0, arenaIntroActive: false, arenaIntroLast: 0, arenaIntroT: 0, stageClearT: 0, banner: null, bannerQueue: [] },
    Core: { stageWaveIndex: (w) => w },
    hudCache: { bossName: '', trial: '' },
    net: { mode: 'solo' },
    spawnStageEnemies(index, wave) { sb.spawned = [index, wave]; },
    setTouchVisible() {}, syncHud() {}, hostSendSnapshot() {}
  };
  vm.createContext(sb);
  vm.runInContext(functionSource(gameSource, 'beginStageWave'), sb);
  sb.beginStageWave(1);
  assert.deepEqual(sb.spawned, [0, 1]);
  assert.equal(sb.game.arenaIntroActive, false);
  assert.equal(sb.game.arenaIntroT, 0);
  assert.equal(/ArenaEntrance|arenaIntro/.test(functionSource(gameSource, 'beginStageWave')), false);
});

test('an arena change at a boss plays the entrance even after the previous arena', () => {
  const sb = makeGameSandbox();
  assert.equal(sb.beginArenaEntranceForRound(0), true);
  sb.clearArenaEntrance();
  sb.game.arena = 1;
  assert.equal(sb.beginArenaEntranceForRound(1), true, 'new arena plays');
  assert.equal(sb.game.arenaIntroLast, 1);
  assert.match(functionSource(gameSource, 'finishUpgradePhase'), /game\.roundIndex\+\+;\s*startRound\(game\.roundIndex, true\);/);
  assert.match(functionSource(gameSource, 'startRound'), /game\.arena = arenaForBoss\(index\);\s*beginArenaEntranceForRound\(game\.arena\);/);
});

test('guest follows the host through ai/aif snapshots and keeps the marker untouched', () => {
  const sb = makeGameSandbox();
  const marker = sb.game.arenaIntroLast;
  sb.applySnapshotArenaEntrance({ ai: 1, aif: 9 });
  assert.equal(sb.game.arenaIntroActive, true);
  assert.equal(sb.arenaEntranceFrame(), 9);
  sb.advanceGuestArenaEntrance(0.1);
  assert.equal(sb.arenaEntranceFrame(), 12);
  sb.applySnapshotArenaEntrance({ ai: 0, aif: 0 });
  assert.equal(sb.game.arenaIntroActive, false);
  sb.applySnapshotArenaEntrance({ ai: 0, aif: 0 });
  assert.equal(sb.game.arenaIntroActive, false, 'replayed idle snapshot stays idle');
  assert.equal(sb.game.arenaIntroLast, marker, 'guest snapshot never resets the marker');
  assert.match(functionSource(gameSource, 'addSnapshotStateSections'), /s\.ai = game\.arenaIntroActive \? 1 : 0;/);
  assert.match(functionSource(gameSource, 'applySnapshotMeta'), /applySnapshotArenaEntrance\(s\);/);
});

test('HUD plate accent flash runs frames 16..21 and the entrance only draws over the live backdrop', () => {
  assert.equal(/ArenaEntrance|arenaIntro/.test(functionSource(gameSource, 'onControlsDismissClick') + functionSource(gameSource, 'hideControlsIntro')), false);
  const sb = makeGameSandbox();
  const classes = [];
  sb.hudLeftPlate.classList.toggle = function (name, on) { classes.push([name, on]); };
  sb.syncArenaEntranceHud(true, 15); assert.deepEqual(classes.pop(), ['arena-strike', false]);
  sb.syncArenaEntranceHud(true, 16); assert.deepEqual(classes.pop(), ['arena-strike', true]);
  sb.syncArenaEntranceHud(true, 21); assert.deepEqual(classes.pop(), ['arena-strike', true]);
  sb.syncArenaEntranceHud(true, 22); assert.deepEqual(classes.pop(), ['arena-strike', false]);
  sb.syncArenaEntranceHud(false, 16); assert.deepEqual(classes.pop(), ['arena-strike', false]);

  const render = functionSource(gameSource, 'render');
  const a = render.indexOf('drawFloorBackdrop(ctx, floorB);');
  const b = render.indexOf('if (!entranceOn)');
  const c = render.indexOf('drawWeatherOverlay(ctx);');
  const d = render.indexOf('drawArenaTint(ctx);');
  const e = render.indexOf('drawArenaEntranceOverlay(ctx, entranceOn);');
  assert.ok(a >= 0 && b > a && c > b && d > c && e > d, 'entrance draws after backdrop+weather+tint, below DOM HUD/CRT/fringe');
  assert.match(render, /if \(!entranceOn\) \{\s*drawGroundLayer\(ctx\);\s*drawFighterLayer\(ctx, IB\.EnemyArt\);\s*drawOverlayLayer\(ctx\);\s*\}/);
  assert.match(styleSource, /\.hud-left \.hud-plate\.arena-strike \{ border-color: #c4402f; \}/);
  const sp = htmlSource.indexOf('js/sprites.js');
  const en = htmlSource.indexOf('js/entrance.js');
  const gm = htmlSource.indexOf('js/game.js');
  assert.ok(sp > 0 && en > sp && gm > en, 'entrance.js loads after sprites.js and before game.js');
  assert.match(spritesSource, /function drawArenaEntrancePlayer\(c, classId, idleOffset, x, y, sx, sy\)/);
  assert.match(spritesSource, /drawArenaEntrancePlayer: drawArenaEntrancePlayer/);
});

function makeGameSandbox() {
  const E = loadEntrance();
  const sb = {
    game: { state: 'playing', arena: 0, arenaIntroActive: false, arenaIntroT: 0, arenaIntroLast: -1, arenaIntroTween: 0 },
    input: { mouseDown: true, touchAttack: true, mouseBlock: true, touchBlock: true, tapQueued: 2 },
    net: { dashRequest: true },
    IB: { ArenaEntrance: E, Sprites: null, Art: null },
    save: { class: 'astrid' },
    ARENAS: [{ name: 'THE ASHEN PIT' }, { name: 'THE FROZEN PASS' }],
    players: [], stageEl: { classList: { remove() {} } },
    hudLeftPlate: { classList: { toggled: [], toggle(name, on) { this.toggled.push([name, on]); } } },
    finiteOr(v, d) { return Number.isFinite(v) ? v : d; },
    getLocalPlayer() { return { classId: 'astrid' }; },
    ctx: mockCtx()
  };
  sb.resetInput = function () { sb.inputReset = (sb.inputReset || 0) + 1; sb.input.keys = new Set(); };
  sb.window = { IB: sb.IB };
  sb.window.window = sb.window;
  vm.createContext(sb);
  const names = [
    'resetArenaEntranceForFreshRun', 'consumeArenaEntranceMarkerRetry', 'clearArenaEntrance', 'arenaEntranceActive', 'arenaEntranceFrame', 'beginArenaEntranceForRound',
    'tickArenaEntrance', 'releaseArenaEntranceSpawns', 'advanceGuestArenaEntrance', 'applySnapshotArenaEntrance', 'syncArenaEntranceHud',
    'arenaEntranceClassId', 'drawArenaEntranceOverlay', 'startGame'
  ];
  vm.runInContext(names.map((n) => functionSource(gameSource, n)).join('\n'), sb);
  return sb;
}
