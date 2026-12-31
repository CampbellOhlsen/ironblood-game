'use strict';

// K set class arena entrances: H3 Halvar, A2 Astrið, S1 Sigrún, B1 Björn.
// Geometry, exact frame maths, drawing layers, spawn anchors, co-op player
// drawing, guest sync and the arena lifecycle/hold/input rules.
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

function fakeSprites() {
  return {
    drawArenaEntrancePlayer(c, classId, off, x, y, sx, sy) {
      c.save(); c.translate(x, y); c.scale(sx, sy);
      c.drawImage({ src: 'fake-or-' + classId }, 0, 0, 1, 1, 0, 0, 1, 1);
      c.restore();
      return true;
    }
  };
}

function loadEntrance() {
  const sandbox = { window: { IB: { Sprites: fakeSprites() } }, console, Math, Set, Number, Array, Object };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(entranceSource, sandbox);
  return sandbox.window.IB.ArenaEntrance;
}

function mockCtx() {
  const calls = [], translates = [], stack = [];
  let tx = 0, ty = 0, sx = 1, sy = 1;
  const ctx = {
    calls, translates,
    globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1,
    font: '', textAlign: 'left', textBaseline: 'alphabetic', imageSmoothingEnabled: true,
    get tx() { return tx; }, get ty() { return ty; }, get sx() { return sx; }, get sy() { return sy; },
    save() { stack.push({ tx, ty, sx, sy }); },
    restore() { const s = stack.pop(); if (s) { tx = s.tx; ty = s.ty; sx = s.sx; sy = s.sy; } },
    translate(x, y) { tx += x * sx; ty += y * sy; translates.push({ x: x + 0, y: y + 0, tx, ty }); },
    scale(x, y) { sx *= x; sy *= y; },
    beginPath() {}, closePath() {}, fill() {}, stroke() {}, arc() {}, ellipse() {},
    fillRect(x, y, w, h) { calls.push({ m: 'fillRect', x: x * sx + tx, y: y * sy + ty, w: w * sx, h: h * sy, color: this.fillStyle, alpha: this.globalAlpha, localX: x, localY: y }); },
    strokeRect(x, y, w, h) { calls.push({ m: 'strokeRect', x: x * sx + tx, y: y * sy + ty, w: w * sx, h: h * sy, color: this.strokeStyle, alpha: this.globalAlpha }); },
    fillText(t, x, y) { calls.push({ m: 'fillText', t, x: x * sx + tx, y: y * sy + ty, color: this.fillStyle, alpha: this.globalAlpha }); },
    drawImage(img, sx0, sy0, sw, sh, dx, dy, dw, dh) { calls.push({ m: 'drawImage', src: img && img.src, sx: sx0, sy: sy0, sw, sh, dx: dx * sx + tx, dy: dy * sy + ty, dw: dw * sx, dh: dh * sy, anchorX: tx, anchorY: ty, scaleX: sx, scaleY: sy }); },
    measureText(t) { return { width: t.length * 8 }; }
  };
  return ctx;
}

function drawFrame(E, classId, frame, ctx, extra) {
  ctx = ctx || mockCtx();
  E.draw(ctx, Object.assign({ frame, classId, arenaId: 0, arenaName: 'THE ASHEN PIT' }, extra || {}));
  return ctx;
}

function visible(ctx) {
  return ctx.calls.filter((c) => c.alpha == null || c.alpha > 0.01);
}

const CHECK_FRAMES = [0, 6, 10, 13, 14, 32];
const BOARD = {
  halvar: { key: 'H3', cls: 'halvar', arena: 1, name: 'THE FROZEN PASS', title: 'H3 · HALVAR · THE BLADE WHEEL', flash: [0.64, 0.30, 0.12], dur: 4, glow: '#eaf4ff', heavy: false },
  astrid: { key: 'A2', cls: 'astrid', arena: 4, name: 'THE STORM-HOWE', title: 'A2 · ASTRIÐ · THE GOLDEN VORTEX', flash: [0.66, 0.30, 0.12], dur: 4, glow: '#fff6c8', heavy: false },
  sigrun: { key: 'S1', cls: 'sigrun', arena: 3, name: 'THE DOOMSPIRE', title: 'S1 · SIGRÚN · THE EMBER SPIRAL', flash: [0.62, 0.28, 0.11], dur: 5, glow: '#ffe0b0', heavy: false },
  bjorn: { key: 'B1', cls: 'bjorn', arena: 0, name: 'THE ASHEN PIT', title: 'B1 · BJÖRN · THE DOUBLE SLAM', flash: [0.64, 0.30, 0.12], dur: 6, glow: '#fff6c8', heavy: true }
};

test('K set registry maps all four classes to their approved entrance and arena', () => {
  const E = loadEntrance();
  assert.deepEqual(Array.from(E.CLASS_ORDER), ['halvar', 'astrid', 'sigrun', 'bjorn']);
  assert.equal(E.FRAMES, 40);
  assert.equal(E.FPS, 30);
  assert.equal(E.DURATION, 40 / 30);
  assert.equal(E.STRIKE, 14);
  assert.equal(E.G, 8);
  assert.deepEqual({ x: E.SPAWN.x, y: E.SPAWN.y }, { x: 640, y: 552 });
  assert.equal(E.CROWN_CY, 556);
  for (const cls of Object.keys(BOARD)) {
    const b = BOARD[cls], def = E.entranceFor(cls);
    assert.equal(E.entranceClass(cls), cls);
    assert.equal(def.key, b.key);
    assert.equal(def.classId, b.cls);
    assert.equal(def.arena, b.arena);
    assert.equal(def.title, b.title);
    assert.equal(def.strike, 14);
    assert.equal(def.frames, 40);
    assert.equal(def.flash[14], b.flash[0]);
    assert.equal(def.flash[15], b.flash[1]);
    assert.equal(def.flash[16], b.flash[2]);
    assert.equal(def.landing.dur, b.dur);
    assert.equal(def.landing.glow, b.glow);
    assert.equal(def.landing.heavy, b.heavy);
  }
  assert.equal(E.entranceClass('unknown'), 'bjorn', 'unknown class falls back to Björn');
});

test('K timings, flash values, dim, floor glow, shadow, plate fade and landing squash match the spec', () => {
  const E = loadEntrance();
  assert.equal(E.frameAt(0), 0);
  assert.equal(E.frameAt(6 / 30), 6);
  assert.equal(E.frameAt(13 / 30), 13);
  assert.equal(E.frameAt(14 / 30), 14);
  assert.equal(E.frameAt(32 / 30), 32);
  assert.equal(E.frameAt(39 / 30), 39);
  assert.equal(E.frameAt(E.DURATION), 39);
  for (const cls of Object.keys(BOARD)) {
    const b = BOARD[cls];
    assert.equal(E.flashAlpha(cls, 13), 0);
    assert.equal(E.flashAlpha(cls, 14), b.flash[0]);
    assert.equal(E.flashAlpha(cls, 15), b.flash[1]);
    assert.equal(E.flashAlpha(cls, 16), b.flash[2]);
    assert.equal(E.flashAlpha(cls, 17), 0);
    const l0 = E.landingScale(cls, 0);
    assert.equal(l0.sx, b.heavy ? 1.22 : 1.16);
    assert.equal(l0.sy, b.heavy ? 0.78 : 0.82);
    const mid = E.landingScale(cls, Math.floor(b.dur / 2));
    assert.ok(mid.sx >= 1 && mid.sx < l0.sx);
    assert.ok(mid.sy > l0.sy && mid.sy <= 1);
    const lEnd = E.landingScale(cls, b.dur);
    assert.deepEqual({ sx: lEnd.sx, sy: lEnd.sy }, { sx: 1, sy: 1 });
  }
  assert.ok(Math.abs(E.dimAt(0) - 0.14) < 1e-9);
  assert.ok(Math.abs(E.dimAt(10) - 0.34) < 1e-9);
  assert.ok(Math.abs(E.dimAt(13) - 0.4) < 1e-9);
  assert.ok(Math.abs(E.dimAt(14) - 0.4) < 1e-9);
  assert.equal(E.dimAt(26), 0);
  assert.ok(Math.abs(E.floorGlowAt(0) - 0.10) < 1e-9);
  assert.ok(Math.abs(E.floorGlowAt(13) - 0.36) < 1e-9);
  assert.ok(Math.abs(E.floorGlowAt(14) - 0.55) < 1e-9);
  assert.equal(E.floorGlowAt(34), 0);
  assert.ok(Math.abs(E.shadowAt(0) - 0.16) < 1e-9);
  assert.ok(Math.abs(E.shadowAt(10) - 0.31) < 1e-9);
  assert.equal(E.shadowAt(14), 0.44);
  // Plate starts at STRIKE + 4 = frame 18 and stays visible at frame 32.
  assert.equal(E.plateAlpha(17, 18), 0);
  assert.equal(E.plateAlpha(18, 18), 0);
  assert.ok(Math.abs(E.plateAlpha(21, 18) - 0.5) < 1e-9);
  assert.equal(E.plateAlpha(24, 18), 1);
  assert.equal(E.plateAlpha(31, 18), 1);
  assert.ok(Math.abs(E.plateAlpha(32, 18) - 6 / 7) < 1e-9);
  assert.equal(E.plateAlpha(38, 18), 0);
  assert.equal(E.plateAlpha(39, 18), 0);
});

test('H3 geometry: 12 ring ticks and ten blade lines; A2 has 8 orbiting spears', () => {
  const E = loadEntrance();
  assert.equal(E.geometry.H3.ticks.length, 12);
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI * 2 / 12;
    assert.equal(E.geometry.H3.ticks[k].i, Math.round((640 + Math.cos(a) * 166) / 8));
    assert.equal(E.geometry.H3.ticks[k].j, Math.round((556 + Math.sin(a) * 57) / 8));
    assert.equal(E.geometry.H3.ticks[k].key, k / 12);
  }
  assert.equal(E.geometry.A2.count, 8);
  const line = E.lineCells(0, 0, 64, 0);
  assert.equal(line[0][0], 0);
  assert.equal(line[line.length - 1][0], 8);
  assert.equal(line.every((c) => c[1] === 0), true);
});

test('S1 and B1 rings use 132x46 with 12 ticks at 170x59; B1 fist has 34 cells and mirrors', () => {
  const E = loadEntrance();
  for (const key of ['S1', 'B1']) {
    const g = E.geometry[key];
    assert.ok(g.outer.length > 60, key + ' outer ring has cells');
    for (const cell of g.outer) {
      const dx = cell.i * 8 - 640, dy = cell.j * 8 - 556;
      const rn = Math.sqrt((dx / 132) ** 2 + (dy / 46) ** 2);
      assert.ok(Math.abs(rn - 1) * 132 <= 8 + 1e-9);
      assert.ok(cell.ang >= 0 && cell.ang < 1);
    }
    assert.equal(g.ticks.length, 12);
    for (let k = 0; k < 12; k++) {
      const a = k * Math.PI * 2 / 12;
      assert.equal(g.ticks[k].i, Math.round((640 + Math.cos(a) * 170) / 8));
      assert.equal(g.ticks[k].j, Math.round((556 + Math.sin(a) * 59) / 8));
      assert.equal(g.ticks[k].key, k / 12);
    }
  }
  assert.equal(E.geometry.B1.fist.length, 34);
  const rows = {};
  for (const [di, dj, col] of E.geometry.B1.fist) {
    rows[dj] = rows[dj] || [];
    rows[dj].push(di);
    assert.match(col, /^#[0-9a-f]{6}$/i);
  }
  assert.deepEqual(rows[-1], [-3, -2, -1, 0, 1, 2], 'wrist row is 6 cells');
  assert.deepEqual(rows[0], [-2, -1, 0, 1], 'second wrist row is 4 cells');
  assert.deepEqual(rows[1], [-3, -2, -1, 0, 1, 2]);
  assert.deepEqual(rows[5], [-1, 0], 'knuckle row is 2 cells');
  assert.equal(E.geometry.B1.a0.x, 380);
  assert.equal(E.geometry.B1.a0.y, -180);
  assert.equal(E.geometry.B1.a1.x, 592);
  assert.equal(E.geometry.B1.a1.y, 548);
  assert.equal(E.geometry.B1.b0.x, 900);
  assert.equal(E.geometry.B1.b0.y, -180);
  assert.equal(E.geometry.B1.b1.x, 688);
  assert.equal(E.geometry.B1.b1.y, 548);
});

test('each entrance draws approved check frames 0, 6, 10, 13, 14, 32 with no sprite before frame 14', () => {
  const E = loadEntrance();
  for (const cls of Object.keys(BOARD)) {
    const b = BOARD[cls];
    const fakeSprites = {
      drawArenaEntrancePlayer(c, clsId, off, x, y, sx, sy) {
        c.save(); c.translate(x, y); c.scale(sx, sy);
        c.drawImage({ src: 'fake-' + clsId }, 0, 0, 1, 1, 0, 0, 1, 1);
        c.restore();
        return true;
      }
    };
    const sandbox = { window: { IB: { ArenaEntrance: E, Sprites: fakeSprites } }, console, Math, Set, Number, Array, Object };
    sandbox.window.window = sandbox.window;
    vm.createContext(sandbox);
    vm.runInContext(entranceSource, sandbox);
    const K = sandbox.window.IB.ArenaEntrance;
    const extra = { arenaId: b.arena, arenaName: b.name };
    for (const f of CHECK_FRAMES) {
      const ctx = drawFrame(K, cls, f, mockCtx(), extra);
      const sprites = ctx.calls.filter((c) => c.m === 'drawImage');
      const vis = visible(ctx);
      assert.ok(vis.length > 0, cls + ' frame ' + f + ' draws pixels');
      if (f < 14) {
        assert.equal(sprites.length, 0, cls + ' frame ' + f + ' has no hero before the strike');
        assert.equal(ctx.calls.some((c) => c.m === 'fillText'), false, cls + ' frame ' + f + ' has no plate yet');
      } else {
        assert.equal(sprites.length, 1, cls + ' frame ' + f + ' draws one hero');
        assert.equal(sprites[0].src, 'fake-' + cls);
        const sc = K.landingScale(cls, f - 14);
        assert.equal(sprites[0].scaleX, sc.sx);
        assert.equal(sprites[0].scaleY, sc.sy);
      }
      if (f === 0) {
        assert.ok(vis.some((c) => c.m === 'fillRect' && String(c.color).indexOf('rgba(6,5,14') !== 0), cls + ' frame 0 draws its floor mark/effects');
        assert.equal(vis.some((c) => c.m === 'fillRect' && c.color === 'rgba(6,5,14,0.14)'), true, cls + ' frame 0 dim');
      }
      if (f === 13) assert.equal(sprites.length, 0, cls + ' frame 13 is still before the strike');
      if (f === 14) {
        const flash = vis.filter((c) => c.m === 'fillRect' && c.x === 0 && c.y === 0 && c.w === 1280 && c.h === 720 && c.color === '#fff6c8');
        assert.equal(flash.length, 1, cls + ' frame 14 full pale flash');
        assert.ok(Math.abs(flash[0].alpha - b.flash[0]) < 1e-9);
        const checkers = vis.filter((c) => c.m === 'fillRect' && c.w === 24 && c.h === 24 && c.color === '#fff6c8');
        assert.ok(checkers.length > 500, cls + ' frame 14 24 px checker flash');
        assert.ok(Math.abs(checkers[0].alpha - b.flash[0] * 0.7) < 1e-9);
      }
      if (f === 32) {
        const texts = ctx.calls.filter((c) => c.m === 'fillText');
        assert.deepEqual(texts.map((c) => c.t), ['NEW ARENA', 'ARENA ' + (b.arena + 1) + '  ·  ' + b.name], cls + ' frame 32 plate');
        assert.ok(texts.every((c) => c.alpha > 0.4), cls + ' frame 32 plate alpha');
        assert.deepEqual({ sx: sprites[0].scaleX, sy: sprites[0].scaleY }, { sx: 1, sy: 1 }, cls + ' frame 32 sprite landed');
      }
    }
  }
});

test('frame-specific effects and palettes match each approved entrance', () => {
  const E = loadEntrance();
  const colorsAt = (cls, f) => new Set(visible(drawFrame(E, cls, f)).map((c) => c.color));
  // H3: steel blades and ring, no gold/amber/fist colours.
  const h3f0 = colorsAt('halvar', 0);
  assert.ok(h3f0.has('#a9c4dc') || h3f0.has('#5d7d9a') || h3f0.has('#eaf4ff'));
  const h3f14 = colorsAt('halvar', 14);
  assert.ok(h3f14.has('#a9c4dc') && h3f14.has('#eaf4ff'));
  assert.equal(h3f0.has('#d16a38'), false);
  // A2: storm gold swirl and upright spear cells, pale hot spears.
  const a2f6 = colorsAt('astrid', 6);
  assert.ok(a2f6.has('#f2c94c') && a2f6.has('#c9962f') && a2f6.has('#fff6c8'));
  assert.equal(a2f6.has('#a9c4dc'), false);
  // S1: amber forge crown, ember arms, pale hot embers.
  const s1f6 = colorsAt('sigrun', 6);
  assert.ok(s1f6.has('#d16a38') || s1f6.has('#8a3a1c'));
  assert.ok(s1f6.has('#e8612e') || s1f6.has('#ffe0b0') || s1f6.has('#fff6c8'));
  // B1: fist ring and both fists visible by frame 10.
  const b1f10 = colorsAt('bjorn', 10);
  assert.ok(b1f10.has('#c9655a') || b1f10.has('#e8a094'));
  const b1f13 = drawFrame(E, 'bjorn', 13);
  const fists13 = visible(b1f13).filter((c) => c.color === '#c9655a' || c.color === '#e8a094' || c.color === '#8f4033' || c.color === '#5a2a25');
  assert.ok(fists13.length > 40, 'B1 frame 13 draws both fists and wrist cells');
  const b1f14 = colorsAt('bjorn', 14);
  assert.ok(b1f14.has('#c9655a') || b1f14.has('#e8a094'));
  const b1f32 = colorsAt('bjorn', 32);
  assert.ok(b1f32.has('#e8a094') && (b1f32.has('#c7b98a') || b1f32.has('#9a8a66') || b1f32.has('#7a6a4e')));
});

test('hero sprite uses the real class sprite for all four classes with their landing squash', () => {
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
  for (const id of ['bjorn', 'astrid', 'halvar', 'sigrun']) {
    const src = 'assets/sprites/' + id + '.png';
    assert.ok(sheets[src], 'sheet requested for ' + id);
    sheets[src].onload();
    assert.equal(sandbox.window.IB.Sprites.ready(id), true);
  }
  vm.runInContext(entranceSource, sandbox);
  const E = sandbox.window.IB.ArenaEntrance;
  for (const id of ['bjorn', 'astrid', 'halvar', 'sigrun']) {
    for (const f of [15, 39]) {
      const ctx = mockCtx();
      E.draw(ctx, { frame: f, classId: id, arenaId: 0, arenaName: 'THE ASHEN PIT' });
      const img = ctx.calls.find((c) => c.m === 'drawImage');
      assert.ok(img, 'drawImage for ' + id + ' frame ' + f);
      assert.equal(img.src, 'assets/sprites/' + id + '.png');
      const d = sandbox.window.IB.Sprites.data[id];
      const age = f - 14;
      assert.equal(img.sx, 0);
      assert.equal(img.sy, (d.anims.idle.start + (age % 6)) * d.ch, 'idle frame at age ' + age + ' for ' + id);
      assert.equal(img.anchorX, 640, 'feet x anchor');
      assert.equal(img.anchorY, 552, 'feet y anchor');
      const sc = E.landingScale(id, age);
      assert.ok(Math.abs(img.scaleX - sc.sx * 0.85) < 1e-9);
      assert.ok(Math.abs(img.scaleY - sc.sy * 0.85) < 1e-9);
    }
  }
});

test('spawn anchor: every entrance draws at the real spawn with feet exactly on the anchor', () => {
  const E = loadEntrance();
  const pts = [{ classId: 'halvar', x: 640, y: 606 }, { classId: 'astrid', x: 470, y: 600 }, { classId: 'sigrun', x: 810, y: 600 }, { classId: 'bjorn', x: 640, y: 628 }];
  const ctx = mockCtx();
  const players = pts.map((p) => ({ classId: p.classId, x: p.x, y: p.y, player: { x: p.x + 20, y: p.y - 10, slot: 0 } }));
  E.draw(ctx, { frame: 39, arenaId: 0, arenaName: 'THE ASHEN PIT', players, classId: 'halvar' });
  const imgs = ctx.calls.filter((c) => c.m === 'drawImage');
  assert.equal(imgs.length, 4, 'all four players draw their own landing sprite');
  for (let i = 0; i < pts.length; i++) {
    assert.equal(imgs[i].src, 'fake-or-' + pts[i].classId);
    assert.equal(imgs[i].anchorX, pts[i].x, 'feet x equals real spawn for ' + pts[i].classId);
    assert.equal(imgs[i].anchorY, pts[i].y, 'feet y equals real spawn for ' + pts[i].classId);
    assert.equal(imgs[i].scaleX, 1);
    assert.equal(imgs[i].scaleY, 1);
    assert.equal(players[i].player.x, pts[i].x + 20, 'draw does not move the player object');
    assert.equal(players[i].player.y, pts[i].y - 10, 'draw does not move the player object');
  }
  // The floor mark, glow and effect layers translate with each spawn too.
  for (const p of pts) {
    assert.ok(ctx.translates.some((t) => Math.abs(t.x - (p.x - 640)) < 1e-9 && Math.abs(t.y - (p.y - 552)) < 1e-9), 'anchor translate for ' + p.classId);
  }
  // Ground glow and mark pixels land near each shifted spawn, never left at the mockup mark.
  const floorCtx = mockCtx();
  E.draw(floorCtx, { frame: 15, arenaId: 0, arenaName: 'THE ASHEN PIT', players, classId: 'halvar' });
  const fills = visible(floorCtx).filter((c) => c.m === 'fillRect');
  for (const p of pts) {
    assert.ok(fills.some((c) => Math.abs(c.x - p.x) < 180 && Math.abs(c.y - p.y) < 130), 'floor effects near spawn for ' + p.classId);
  }
});

test('spawn anchor keeps the heavy landing squash at the exact spawn on frame 14', () => {
  const E = loadEntrance();
  const ctx = mockCtx();
  E.draw(ctx, { frame: 14, players: [{ classId: 'bjorn', x: 640, y: 628 }], arenaId: 0, arenaName: 'THE ASHEN PIT' });
  const img = ctx.calls.find((c) => c.m === 'drawImage');
  assert.ok(img);
  assert.equal(img.anchorX, 640);
  assert.equal(img.anchorY, 628);
  assert.equal(img.scaleX, 1.22);
  assert.equal(img.scaleY, 0.78);
});

test('real multiplayer anchors: solo slot 0 uses [640,606] and guests see all players at their slots', () => {
  const sb = makeGameSandbox();
  sb.players = [
    { slot: 0, classId: 'halvar', isLocal: true, x: 640, y: 606 },
    { slot: 1, classId: 'halvar', isLocal: false, x: 470, y: 600 },
    { slot: 2, classId: 'sigrun', isLocal: false, x: 810, y: 600 },
    { slot: 3, classId: 'bjorn', isLocal: false, x: 640, y: 628 }
  ];
  const players = Array.from(sb.arenaEntranceDrawPlayers(sb.players[0]));
  assert.deepEqual(players.map((p) => [p.classId, p.x, p.y]), [
    ['halvar', 640, 606], ['halvar', 470, 600], ['sigrun', 810, 600], ['bjorn', 640, 628]
  ]);
  // Draw overlay passes every player to the entrance module, with the local class fallback.
  sb.players = sb.players.slice(0, 2);
  sb.game.arena = 1;
  const ctx = mockCtx();
  sb.drawArenaEntranceOverlay(ctx, true);
  assert.ok(sb.drawOpts, 'draw called while active');
  assert.equal(sb.drawOpts.players.length, 2);
  assert.deepEqual(Array.from(sb.drawOpts.players, (p) => [p.classId, p.x, p.y]), [['halvar', 640, 606], ['halvar', 470, 600]]);
  assert.equal(sb.drawOpts.classId, 'halvar');
  assert.equal(sb.drawOpts.arenaName, 'THE FROZEN PASS');
});

test('two players of the same class and four mixed classes both get their class entrance', () => {
  const E = loadEntrance();
  const pair = mockCtx();
  E.draw(pair, { frame: 20, arenaId: 0, arenaName: 'THE ASHEN PIT', players: [{ classId: 'halvar', x: 640, y: 606 }, { classId: 'halvar', x: 470, y: 600 }] });
  const pairImgs = pair.calls.filter((c) => c.m === 'drawImage');
  assert.equal(pairImgs.length, 2, 'both same-class players draw H3');
  assert.deepEqual(pairImgs.map((c) => [c.src, c.anchorX, c.anchorY]), [['fake-or-halvar', 640, 606], ['fake-or-halvar', 470, 600]]);
  const quad = mockCtx();
  E.draw(quad, { frame: 20, arenaId: 0, arenaName: 'THE ASHEN PIT', players: [
    { classId: 'halvar', x: 640, y: 606 }, { classId: 'astrid', x: 470, y: 600 },
    { classId: 'sigrun', x: 810, y: 600 }, { classId: 'bjorn', x: 640, y: 628 }
  ] });
  const quadImgs = quad.calls.filter((c) => c.m === 'drawImage');
  assert.equal(quadImgs.length, 4);
  assert.deepEqual(quadImgs.map((c) => c.src), ['fake-or-halvar', 'fake-or-astrid', 'fake-or-sigrun', 'fake-or-bjorn']);
  assert.deepEqual(quadImgs.map((c) => [c.anchorX, c.anchorY]), [[640, 606], [470, 600], [810, 600], [640, 628]]);
});

test('co-op frames draw one shared dim, flash and plate for the whole party', () => {
  const E = loadEntrance();
  const ctx = mockCtx();
  const players = [
    { classId: 'halvar', x: 640, y: 606 }, { classId: 'astrid', x: 470, y: 600 },
    { classId: 'sigrun', x: 810, y: 600 }, { classId: 'bjorn', x: 640, y: 628 }
  ];
  E.draw(ctx, { frame: 14, arenaId: 0, arenaName: 'THE ASHEN PIT', players });
  const fullFlash = ctx.calls.filter((c) => c.m === 'fillRect' && c.x === 0 && c.y === 0 && c.w === 1280 && c.h === 720 && c.color === '#fff6c8');
  const dims = ctx.calls.filter((c) => c.m === 'fillRect' && c.x === 0 && c.y === 0 && c.w === 1280 && c.h === 720 && String(c.color).startsWith('rgba(6,5,14'));
  const plates = ctx.calls.filter((c) => c.m === 'fillText' && c.t === 'NEW ARENA');
  assert.equal(fullFlash.length, 1, 'one flash for the party');
  assert.ok(Math.abs(fullFlash[0].alpha - 0.66) < 1e-9, 'strongest class flash value wins once');
  assert.equal(dims.length, 1, 'one dim for the party');
  assert.equal(plates.length, 0, 'plate is not in at frame 14');
  const ctx32 = mockCtx();
  E.draw(ctx32, { frame: 32, arenaId: 0, arenaName: 'THE ASHEN PIT', players });
  assert.equal(ctx32.calls.filter((c) => c.m === 'fillText' && c.t === 'NEW ARENA').length, 1, 'one plate for the party');
});

test('entrance starts once per new arena, never on the same arena again', () => {
  const sb = makeGameSandbox();
  assert.equal(sb.beginArenaEntranceForRound(0), true, 'fresh run in arena 0');
  assert.equal(sb.arenaEntranceActive(), true);
  assert.equal(sb.tickArenaEntrance(0.5), true);
  assert.equal(sb.arenaEntranceFrame(), 15, '0.5 s lands on frame 15');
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
  assert.equal(sb.arenaEntranceFrame(), 39, 'last held update is frame 39');
  assert.equal(sb.tickArenaEntrance(1 / 60), false, 'update 80 lands the last frame and resumes input');
  assert.deepEqual(sb.spawned, [0, 0], 'first wave spawns only after the last frame lands');
  assert.equal(sb.arenaEntranceActive(), false);
  assert.equal(sb.game.arenaIntroT, 0);
  assert.equal(sb.input.mouseDown, false);
  assert.equal(sb.input.tapQueued, 0);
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

test('guest sync: snapshot carries ai/aif, guest follows the host frame and holds', () => {
  const sb = makeGameSandbox();
  sb.applySnapshotArenaEntrance({ ai: 1, aif: 6 });
  assert.equal(sb.game.arenaIntroActive, true);
  assert.equal(sb.game.arenaIntroT, 6 / 30);
  assert.equal(sb.arenaEntranceFrame(), 6);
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
  assert.match(functionSource(gameSource, 'drawArenaEntranceOverlay'), /players: arenaEntranceDrawPlayers\(lp\)/);

  const guestUpdate = functionSource(gameSource, 'guestLocalUpdate');
  assert.match(guestUpdate, /if \(game\.state === 'playing' && arenaEntranceActive\(\)\)/);
  assert.match(guestUpdate, /advanceGuestArenaEntrance\(dt\);\s*return;/);
});

test('guest mid-entrance join and pause keep ai/aif: snapshot sets playing and draws every player', () => {
  const sb = makeGameSandbox();
  sb.players = [
    { slot: 0, classId: 'halvar', isLocal: false, x: 640, y: 606 },
    { slot: 1, classId: 'bjorn', isLocal: true, x: 470, y: 600 }
  ];
  sb.applySnapshotArenaEntrance({ ai: 1, aif: 22 });
  assert.equal(sb.game.arenaIntroActive, true);
  assert.equal(sb.arenaEntranceFrame(), 22);
  const players = Array.from(sb.arenaEntranceDrawPlayers(sb.players[1]));
  assert.deepEqual(Array.from(players, (p) => [p.classId, p.x, p.y]), [['halvar', 640, 606], ['bjorn', 470, 600]]);
  assert.equal(sb.game.state, 'playing', 'a paused snapshot still keeps the frame; the guest timer is frozen');
  // Paused updates do not call guestLocalUpdate's entrance tick, so the host frame stays put.
  assert.equal(sb.arenaEntranceFrame(), 22, 'guest holds the host frame while paused');
  sb.applySnapshotArenaEntrance({ ai: 0, aif: 0 });
  assert.equal(sb.arenaEntranceActive(), false);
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
  sb.game.entranceMarkerRetry = true;
  sb.startGame();
  assert.deepEqual(sb.entranceStarts, [true, false], 'TRY AGAIN in the same arena does not replay');
  assert.deepEqual(sb.markersAtFinish, [-1, 0], 'TRY AGAIN preserves the last-arena marker');
  assert.equal(sb.arenaEntranceActive(), false);
  assert.equal(sb.game.entranceMarkerRetry, false, 'retry flag is consumed');
  assert.match(functionSource(gameSource, 'onAgain'), /game\.entranceMarkerRetry = true;\s*withSoloRunLock\(\(\) => startGame\(\)\);/);
  const startGameSrc = functionSource(gameSource, 'startGame');
  assert.match(startGameSrc, /const retryEntrance = consumeArenaEntranceMarkerRetry\(\);/);
  assert.match(startGameSrc, /resetArenaEntranceForFreshRun\(retryEntrance\);/);
  const consumeAt = startGameSrc.indexOf('consumeArenaEntranceMarkerRetry()');
  const resetAt = startGameSrc.indexOf('resetStartRunState(prac)');
  assert.ok(consumeAt > 0 && resetAt > consumeAt, 'retry flag is consumed before resetStartRunState clears game.endInfo');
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

test('HUD plate accent flash runs frames 14..19 and the entrance only draws over the live backdrop', () => {
  assert.equal(/ArenaEntrance|arenaIntro/.test(functionSource(gameSource, 'onControlsDismissClick') + functionSource(gameSource, 'hideControlsIntro')), false);
  const sb = makeGameSandbox();
  const classes = [];
  sb.hudLeftPlate.classList.toggle = function (name, on) { classes.push([name, on]); };
  sb.syncArenaEntranceHud(true, 13); assert.deepEqual(classes.pop(), ['arena-strike', false]);
  sb.syncArenaEntranceHud(true, 14); assert.deepEqual(classes.pop(), ['arena-strike', true]);
  sb.syncArenaEntranceHud(true, 19); assert.deepEqual(classes.pop(), ['arena-strike', true]);
  sb.syncArenaEntranceHud(true, 20); assert.deepEqual(classes.pop(), ['arena-strike', false]);
  sb.syncArenaEntranceHud(false, 14); assert.deepEqual(classes.pop(), ['arena-strike', false]);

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
  const fakeSprites = {
    drawArenaEntrancePlayer(c, classId, off, x, y, sx, sy) {
      c.save(); c.translate(x, y); c.scale(sx, sy);
      c.drawImage({ src: 'fake-or-' + classId }, 0, 0, 1, 1, 0, 0, 1, 1);
      c.restore();
      return true;
    }
  };
  const sb = {
    game: { state: 'playing', arena: 0, arenaIntroActive: false, arenaIntroT: 0, arenaIntroLast: -1, arenaIntroTween: 0 },
    input: { mouseDown: true, touchAttack: true, mouseBlock: true, touchBlock: true, tapQueued: 2 },
    net: { dashRequest: true },
    IB: { ArenaEntrance: E, Sprites: fakeSprites, Art: null },
    save: { class: 'astrid' },
    ARENAS: [{ name: 'THE ASHEN PIT' }, { name: 'THE FROZEN PASS' }],
    SPAWN_POINTS: [[640, 606], [470, 600], [810, 600], [640, 628]],
    W: 1280, H: 720,
    players: [],
    stageEl: { classList: { remove() {} } },
    hudLeftPlate: { classList: { toggled: [], toggle(name, on) { this.toggled.push([name, on]); } } },
    finiteOr(v, d) { return Number.isFinite(v) ? v : d; },
    getLocalPlayer() { return sb.players.find((p) => p && p.isLocal) || { classId: 'astrid', slot: 0, x: 640, y: 606 }; },
    ctx: mockCtx(),
    cameraView() { return { zoom: 1, y: 0, shake: 1 }; }
  };
  sb.resetInput = function () { sb.inputReset = (sb.inputReset || 0) + 1; sb.input.keys = new Set(); };
  sb.window = { IB: sb.IB };
  sb.window.window = sb.window;
  vm.createContext(sb);
  const names = [
    'resetArenaEntranceForFreshRun', 'consumeArenaEntranceMarkerRetry', 'clearArenaEntrance', 'arenaEntranceActive', 'arenaEntranceFrame', 'arenaEntranceSound', 'beginArenaEntranceForRound',
    'tickArenaEntrance', 'releaseArenaEntranceSpawns', 'advanceGuestArenaEntrance', 'applySnapshotArenaEntrance', 'syncArenaEntranceHud',
    'arenaEntranceClassId', 'arenaEntranceSpawnSlot', 'arenaEntranceSpawnPoint', 'arenaEntranceSpawnAnchor', 'arenaEntranceDrawPlayers',
    'drawArenaEntranceOverlay', 'startGame'
  ];
  vm.runInContext(names.map((n) => functionSource(gameSource, n)).join('\n'), sb);
  sb.IB.ArenaEntrance = {
    FRAMES: E.FRAMES, FPS: E.FPS, DURATION: E.DURATION, STRIKE: E.STRIKE,
    frameAt: E.frameAt, isNewArena: E.isNewArena,
    draw(c, opts) { sb.drawCtx = c; sb.drawOpts = opts; }
  };
  return sb;
}


test('reduced motion skips the entrance full-screen strike flash and keeps the entrance drawn', () => {
  const E = loadEntrance();
  const isFullFlash = (c) => c.calls.some((k) => k.m === 'fillRect' && k.color === '#fff6c8' && k.alpha > 0.01 && k.w >= 1280 && k.h >= 720);
  for (const cls of Object.keys(BOARD)) {
    const b = BOARD[cls];
    const extra = { arenaId: b.arena, arenaName: b.name };
    const normal = drawFrame(E, cls, 14, mockCtx(), extra);
    const calm = drawFrame(E, cls, 14, mockCtx(), Object.assign({ reducedMotion: true }, extra));
    assert.equal(isFullFlash(normal), true, cls + ' normal motion keeps the strike flash');
    assert.equal(isFullFlash(calm), false, cls + ' reduced motion has no full-screen flash');
    assert.ok(visible(calm).length > 0, cls + ' reduced motion still draws the entrance');
  }
  assert.match(gameSource, /reducedMotion: typeof reducedMotion !== 'undefined' && reducedMotion\(\)/);
});
