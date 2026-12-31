'use strict';

// Pixel pass: the four animated arena ground layers (Frozen Pass, Drowned
// Hall, Doomspire, Storm-Howe) draw 4 px block art on the world grid from
// the shared IB.ENV positions. No smooth arcs, ellipses or gradients remain
// in the live ground FX, and Ashen Pit draws no live ground layer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const arenaSrc = read('js/arenaart.js');

const ARENA = { cx: 640, cy: 462, rx: 560, ry: 224 };
const ENV = {
  ice: [{ x: 452, y: 506, rx: 128, ry: 54 }, { x: 838, y: 416, rx: 112, ry: 48 }],
  vents: [{ x: 360, y: 560 }, { x: 640, y: 520 }, { x: 920, y: 548 }, { x: 470, y: 380 }, { x: 810, y: 372 }],
  fissures: [
    [[260, 540], [500, 520], [760, 545], [1010, 500]],
    [[400, 400], [600, 425], [820, 395], [990, 420]]
  ],
  stormstones: [{ x: 390, y: 548 }, { x: 640, y: 392 }, { x: 890, y: 548 }, { x: 500, y: 404 }, { x: 780, y: 404 }]
};

function makeCtx() {
  const log = [];
  const state = { fillStyle: '#000', globalAlpha: 1 };
  const methods = {};
  const ctx = new Proxy({}, {
    get(t, p) {
      if (p === 'createLinearGradient' || p === 'createRadialGradient') {
        return (...a) => { log.push({ m: p, a }); return { addColorStop() {} }; };
      }
      if (p in state) return state[p];
      if (!methods[p]) methods[p] = (...a) => { log.push({ m: p, a, fill: state.fillStyle, alpha: state.globalAlpha }); };
      return methods[p];
    },
    set(t, p, v) { state[p] = v; return true; }
  });
  return { ctx, log };
}

function loadArena(env) {
  const { ctx, log } = makeCtx();
  const TAU = Math.PI * 2, GYS = .62, W = 1280, H = 720;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const D = {
    W, H, TAU, GYS, ARENA, clamp, lerp, rgba: (c) => c, ell() {}, line() {}, mulberry32: () => () => .5
  };
  const IB = { Draw: D, ENV: env || ENV };
  const sandbox = { window: { IB }, IB, document: { createElement() { return null; } }, Math, Path2D: undefined };
  vm.createContext(sandbox);
  vm.runInContext(arenaSrc, sandbox, { filename: 'js/arenaart.js' });
  return { IB, ctx, log };
}

function draw(arena, t, env) {
  const { IB, ctx, log } = loadArena(env);
  IB.ArenaArt.drawGroundFx(ctx, arena, t);
  return log;
}

test('Ashen Pit draws no live ground layer', () => {
  for (const t of [0, .7, 3.1]) assert.equal(draw(0, t).length, 0);
});

test('every arena ground FX draws only 4 px world-grid blocks inside the arena floor', () => {
  for (const arena of [1, 2, 3, 4]) {
    for (const t of [0, .7, 2.3]) {
      const log = draw(arena, t);
      const rects = log.filter((e) => e.m === 'fillRect');
      const draws = log.filter((e) => e.m !== 'save' && e.m !== 'restore');
      assert.ok(rects.length > 20, 'arena ' + arena + ' draws blocks');
      assert.equal(draws.length, rects.length, 'arena ' + arena + ' uses only fillRect (no smooth ops)');
      for (const r of rects) {
        const [x, y, w, h] = r.a;
        assert.equal(w, 4, 'block width 4');
        assert.equal(h, 4, 'block height 4');
        assert.equal(x % 4, 0, 'block snapped on x grid');
        assert.equal(y % 4, 0, 'block snapped on y grid');
        const nx = (x + 2 - ARENA.cx) / (ARENA.rx - 6), ny = (y + 2 - ARENA.cy) / (ARENA.ry - 6);
        assert.ok(nx * nx + ny * ny <= 1.05, 'block stays inside the arena ellipse');
      }
    }
  }
});

test('all four ground FX read their positions from IB.ENV', () => {
  const moved = {
    ice: [{ x: 360, y: 380, rx: 40, ry: 18 }],
    vents: [{ x: 380, y: 560 }],
    fissures: [[[300, 520], [560, 500]]],
    stormstones: [{ x: 880, y: 430 }]
  };
  const near = (log, x, y, d) => log.some((e) => e.m === 'fillRect' && Math.abs(e.a[0] - x) <= d && Math.abs(e.a[1] - y) <= d);
  const ice = draw(1, .7, moved).filter((e) => e.m === 'fillRect');
  assert.ok(near(ice, 360, 380, 60), 'ice floe follows IB.ENV.ice');
  assert.ok(!near(ice, 838, 416, 30), 'old ice position is not used');
  const vents = draw(2, .7, moved).filter((e) => e.m === 'fillRect');
  assert.ok(near(vents, 380, 560, 70), 'vent follows IB.ENV.vents');
  const fiss = draw(3, .7, moved).filter((e) => e.m === 'fillRect');
  assert.ok(near(fiss, 300, 520, 30) && near(fiss, 560, 500, 40), 'fissure follows IB.ENV.fissures polyline');
  const storm = draw(4, .7, moved).filter((e) => e.m === 'fillRect');
  assert.ok(near(storm, 880, 430, 70), 'ward stone follows IB.ENV.stormstones');
});

test('pulse timing and expanding rings are kept', () => {
  const alphaOf = (log, fill, x, y, dx, dy) => log.filter((e) => e.m === 'fillRect' && e.fill === fill && Math.abs(e.a[0] - x) <= (dx || 90) && Math.abs(e.a[1] - y) <= (dy || 90)).map((e) => e.alpha);
  // Vent pulse sin(t * 2.6 + i * 1.3): max at t = PI/2/2.6 for vent 0.
  const pk = Math.PI / 2 / 2.6;
  const vx = ENV.vents[0].x, vy = ENV.vents[0].y;
  const vMax = alphaOf(draw(2, pk), '#96ffeb', vx, vy);
  const vMin = alphaOf(draw(2, pk + Math.PI / 2.6), '#96ffeb', vx, vy);
  assert.ok(vMax.length && Math.max(...vMax) > .9, 'vent rune bright at pulse peak');
  assert.ok(vMin.length && Math.max(...vMin) < .65, 'vent rune dim at pulse trough');
  // Doom crack pulse sin(t * 2.4 + f * 1.9): max at t = PI/2/2.4 for f = 0.
  const dp = Math.PI / 2 / 2.4;
  const dMax = alphaOf(draw(3, dp), '#ff7a24', 640, 530, 90, 42);
  const dMin = alphaOf(draw(3, dp + Math.PI / 2.4), '#ff7a24', 640, 530, 90, 42);
  assert.ok(dMax.length && dMax[0] > .75, 'doom core hot at pulse peak');
  assert.ok(dMin.length && dMin[0] < .6, 'doom core cool at pulse trough');
  // Storm stone pulse sin(t * 3.1 + i * 1.7): glow alpha .26 * pulse.
  const sp = Math.PI / 2 / 3.1;
  const sx = ENV.stormstones[0].x, sy = ENV.stormstones[0].y;
  const sMax = alphaOf(draw(4, sp), '#ffee96', sx, sy);
  const sMin = alphaOf(draw(4, sp + Math.PI / 3.1), '#ffee96', sx, sy);
  assert.ok(sMax.length && Math.max(...sMax) > .24, 'storm glow bright at pulse peak');
  assert.ok(sMin.length && Math.max(...sMin) < .04, 'storm glow dim at pulse trough');
  // Expanding vent ring radius grows with time (ring r = 44 + ph * 46).
  const ringSpan = (t) => {
    const log = draw(2, t).filter((e) => e.m === 'fillRect' && e.fill === '#96f5e1');
    const xs = log.map((e) => e.a[0]);
    return xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  };
  assert.notEqual(ringSpan(.1), ringSpan(.9), 'vent ring expands outward over time');
});

test('live ground functions contain no smooth drawing calls and use the 4 px grid', () => {
  const start = arenaSrc.indexOf('GROUND HAZARDS (drawn under the fighters)');
  const end = arenaSrc.indexOf('function drawGroundFx(c, arena, t)');
  assert.ok(start > 0 && end > start);
  const section = arenaSrc.slice(start, end);
  for (const bad of ['createRadialGradient', 'createLinearGradient', 'setLineDash', '.arc(', '.ellipse(', '.lineTo(', '.quadraticCurveTo(', '.bezierCurveTo(', '.stroke(']) {
    assert.equal(section.includes(bad), false, 'no smooth op ' + bad);
  }
  assert.match(section, /const GP = 4,/);
  assert.match(section, /GP_BAYER/);
  assert.match(arenaSrc, /for \(let f = 0; f < ENV\.fissures\.length; f\+\+\)/);
});
