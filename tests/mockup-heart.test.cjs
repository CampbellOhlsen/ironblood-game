'use strict';

// Mockup pass, part 2: health pickup is the CC0 Leozlk pixel heart with a
// soft 2 px block glow, a blocky ground shadow and three 2x2 px motes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function pngSize(buf) {
  assert.equal(buf.slice(1, 4).toString('ascii'), 'PNG', 'PNG signature');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function makeRecorder() {
  const ops = [];
  const stack = [];
  let tx = 0, ty = 0, sc = 1;
  const ctx = {
    ops, globalAlpha: 1, globalCompositeOperation: 'source-over', imageSmoothingEnabled: true,
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt',
    save() { stack.push({ tx, ty, sc, a: ctx.globalAlpha, f: ctx.fillStyle }); },
    restore() { const s = stack.pop(); if (s) { tx = s.tx; ty = s.ty; sc = s.sc; ctx.globalAlpha = s.a; ctx.fillStyle = s.f; } },
    translate(x, y) { tx += x; ty += y; },
    scale(x, y) { sc *= x; },
    rotate() {}, transform() {}, setTransform() {}, clip() {}, closePath() {}, stroke() {},
    beginPath() { ctx._rects = []; },
    rect(x, y, w, h) { ctx._rects.push([x, y, w, h]); },
    fill() { ops.push({ type: 'fill', fillStyle: ctx.fillStyle, alpha: ctx.globalAlpha, rects: (ctx._rects || []).slice() }); },
    fillRect(x, y, w, h) { ops.push({ type: 'fillRect', x, y, w, h, fillStyle: ctx.fillStyle, alpha: ctx.globalAlpha }); },
    drawImage(img, x, y, w, h) { ops.push({ type: 'drawImage', x: tx + x * sc, y: ty + y * sc, w: w * sc, h: h * sc, smoothing: ctx.imageSmoothingEnabled, alpha: ctx.globalAlpha }); },
    arc() { ops.push({ type: 'arc' }); }, ellipse() { ops.push({ type: 'ellipse' }); },
    createRadialGradient() { ops.push({ type: 'radial' }); return { addColorStop() {} }; },
    createLinearGradient() { ops.push({ type: 'linear' }); return { addColorStop() {} }; },
    moveTo() {}, lineTo() {}, bezierCurveTo() {}, quadraticCurveTo() {}, strokeRect() {}
  };
  return ctx;
}

function loadEnemyArt() {
  class FakeImage {
    constructor() { this.naturalWidth = 32; this.naturalHeight = 32; this.onload = null; this.onerror = null; }
    set src(v) { this._src = v; if (this.onload) this.onload(); }
    get src() { return this._src; }
  }
  const IB = {
    Draw: { clamp: (v, a, b) => Math.max(a, Math.min(b, v)), ell() { throw new Error('vector ell must not be used by drawPickup'); }, easeOut: (t) => t, reducedMotion: () => false },
    Tune: {}, EnemySpritesData: {}
  };
  const sandbox = {
    window: { IB }, IB, Image: FakeImage, console,
    performance: { now: () => 1000 }, Math, Object, String, Array, Number, WeakMap, Map, Float64Array, Uint8ClampedArray
  };
  vm.runInNewContext(read('js/enemyart.js') + '\nglobalThis.__E = window.IB.EnemyArt;', sandbox);
  return sandbox.__E;
}

test('heart_pickup.png exists and is a 32x32 PNG', () => {
  const buf = fs.readFileSync(path.join(root, 'assets/fx/heart_pickup.png'));
  assert.deepEqual(pngSize(buf), { w: 32, h: 32 });
  // Cropped from the top-left 32x32 cell of the 96x128 Leozlk sheet (red heart).
  const src = fs.readFileSync(path.join(root, 'tools/oga-hearts32.png'));
  assert.deepEqual(pngSize(src), { w: 96, h: 128 });
});

test('drawPickup draws the heart sprite 1:1 and no smooth vector or gradient', () => {
  const E = loadEnemyArt();
  const ctx = makeRecorder();
  E.drawPickup(ctx, { x: 50, y: 50, seed: 2, t: 0.5, life: 10 }, 1.2);
  const smooth = ctx.ops.filter((o) => o.type === 'arc' || o.type === 'ellipse' || o.type === 'radial' || o.type === 'linear');
  assert.deepEqual(smooth, [], 'no arcs, ellipses or gradients');
  const img = ctx.ops.filter((o) => o.type === 'drawImage');
  assert.equal(img.length, 1, 'exactly one heart sprite blit');
  assert.equal(img[0].smoothing, false, 'nearest-neighbour sampling');
  assert.equal(img[0].w, 32 * 0.85);
  assert.equal(img[0].h, 32 * 0.85);
  // Bob: y = -26 - sin(t*3.1 + seed)*4, sprite centred (-16).
  assert.ok(Math.abs(img[0].y - (50 - 26 - Math.sin(1.2 * 3.1 + 2) * 4 - 16 * 0.85)) < 1e-9, 'bob timing kept');
  const src = read('js/enemyart.js');
  assert.match(src, /heart_pickup\.png/);
  assert.match(src, /function pickupDrawHeart\(/);
  assert.equal(/function drawPickupMedallion/.test(src), false, 'old vector medallion removed');
});

test('pickup glow is 2 px blocks with 8 ordered Bayer alpha steps and peak 0.50', () => {
  const E = loadEnemyArt();
  const ctx = makeRecorder();
  E.drawPickup(ctx, { x: 0, y: 0, seed: 0, t: 0, life: 10 }, 0.5);
  const glowFills = ctx.ops.filter((o) => o.type === 'fill' && /^rgba\(183,255,90,/.test(o.fillStyle));
  const alphas = new Set(glowFills.map((o) => o.fillStyle));
  assert.ok(glowFills.length >= 2, 'halo and ground lobes draw');
  assert.ok(alphas.size <= 8 && alphas.size >= 6, 'up to 8 alpha steps: ' + alphas.size);
  let peak = 0;
  for (const f of glowFills) {
    peak = Math.max(peak, Number(f.fillStyle.split(',')[3].replace(')', '')));
    for (const r of f.rects) { assert.equal(r[2], 2); assert.equal(r[3], 2); assert.ok(Number.isInteger(r[0] / 2)); assert.ok(Number.isInteger(r[1] / 2)); }
  }
  assert.ok(Math.abs(peak - 0.50) < 1e-9, 'peak alpha 0.50, got ' + peak);
  const src = read('js/enemyart.js');
  assert.match(src, /PICKUP_BAYER = \[0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5\]/);
  assert.match(src, /PICKUP_GLOW_PEAK = 0\.50, PICKUP_GLOW_STEPS = 8/);
  assert.match(src, /pickupDrawGlow\(c, 0, y, 32, 32, pulse, pkCol\)/);
  assert.match(src, /pickupDrawGlow\(c, 0, 0, 22, 9, pulse, pkCol\)/);
  assert.match(src, /\.875 \+ \.125 \* Math\.sin\(t \* 4 \+ \(k\.seed \|\| 0\)\)/, 'pulse timing kept, 0.75..1.0');
});

test('pickup shadow is a 13 x 5 cell 2 px ellipse at alpha 0.40', () => {
  const E = loadEnemyArt();
  const ctx = makeRecorder();
  E.drawPickup(ctx, { x: 0, y: 0, seed: 0, t: 0, life: 10 }, 0.5);
  const sh = ctx.ops.filter((o) => o.type === 'fill' && o.fillStyle === 'rgba(0,0,0,.40)');
  assert.equal(sh.length, 1, 'one blocky shadow fill');
  const rects = sh[0].rects;
  const xs = rects.map((r) => r[0]), ys = rects.map((r) => r[1]);
  assert.equal(Math.min(...xs), -14);
  assert.equal(Math.max(...xs), 10);
  assert.equal(Math.max(...xs) - Math.min(...xs) + 2, 26, '13 cells * 2 px wide');
  assert.equal(Math.min(...ys), -6);
  assert.equal(Math.max(...ys), 2);
  assert.equal(Math.max(...ys) - Math.min(...ys) + 2, 10, '5 cells * 2 px tall');
  for (const r of rects) { assert.equal(r[2], 2); assert.equal(r[3], 2); }
  const rowCounts = {};
  for (const r of rects) rowCounts[r[1]] = (rowCounts[r[1]] || 0) + 1;
  assert.deepEqual(Object.values(rowCounts).sort((a, b) => a - b), [6, 12, 12, 13, 13], 'ellipse rows, not a rectangle');
});

test('pickup motes are three 2x2 #dcff96 squares and the medallion is gone', () => {
  const E = loadEnemyArt();
  const ctx = makeRecorder();
  E.drawPickup(ctx, { x: 0, y: 0, seed: 1, t: 0.5, life: 10 }, 0.5);
  const motes = ctx.ops.filter((o) => o.type === 'fillRect' && o.fillStyle === '#dcff96');
  assert.equal(motes.length, 3);
  for (const m of motes) { assert.equal(m.w, 2); assert.equal(m.h, 2); assert.ok(Number.isInteger(m.x / 2)); assert.ok(Number.isInteger(m.y / 2)); }
  const src = read('js/enemyart.js');
  assert.equal(/drawPickupMedallion|createRadialGradient\(0, 0, 2, 0, 0, 34\)|#e84535|h\[e\]art and a white healing cross/i.test(src), false);
  assert.equal(/\bD\.ell\(c, 0, 2, 17, 6/.test(src), false);
});

test('CREDITS.md records the CC0 Leozlk heart sprite', () => {
  const credits = read('CREDITS.md');
  assert.match(credits, /Hearts \[32x32\] & \[16x16\]/);
  assert.match(credits, /Leozlk/);
  assert.match(credits, /https:\/\/opengameart\.org\/content\/hearts-32x32-16x16/);
  assert.match(credits, /assets\/fx\/heart_pickup\.png/);
  assert.match(credits, /CC0 1\.0/);
});
