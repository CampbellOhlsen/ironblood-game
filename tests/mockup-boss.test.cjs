'use strict';

// Phase-2 boss overlay pixel pass: shapes become 4 px blocks on the world
// grid when a cell's average alpha is 42% or more; thinner glow stays smooth.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/bosstransform.js'), 'utf8');

function loadTransform(reducedMotion) {
  const created = [];
  const document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const cv = {
        tagName: 'CANVAS', width: 0, height: 0, _ctx: null,
        getContext() {
          if (this._ctx) return this._ctx;
          const log = { drawImage: 0, smoothing: [], put: null, translate: null };
          const ctx = {
            globalAlpha: 1, globalCompositeOperation: 'source-over',
            fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
            imageSmoothingEnabled: true,
            save() {}, restore() {},
            setTransform() {}, transform() {}, translate(x, y) { if (!log.translate) log.translate = [x, y]; },
            scale() {}, rotate() {}, setLineDash() {},
            createRadialGradient() { return { addColorStop() {} }; },
            createLinearGradient() { return { addColorStop() {} }; },
            beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
            bezierCurveTo() {}, arc() {}, ellipse() {}, fill() {}, stroke() {},
            fillRect() {}, clearRect() {},
            drawImage() { log.drawImage++; log.smoothing.push(this.imageSmoothingEnabled); },
            getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
            createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
            putImageData(img) { log.put = img; }
          };
          this._ctx = ctx;
          cv._log = log;
          return ctx;
        }
      };
      created.push(cv);
      return cv;
    }
  };
  const window = { IB: {}, matchMedia() { return { matches: !!reducedMotion }; } };
  const ctx = vm.createContext({ window, document, console, HTMLCanvasElement: function () {} });
  vm.runInContext(source, ctx);
  return { api: window.IB.BossTransform, created };
}

function boss(key, over) {
  return Object.assign({ key, phase: 2, state: 'recover', faceX: 1 }, over || {});
}

function cellData(w, h, fill) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let cy = 0; cy < h; cy += 4) {
    for (let cx = 0; cx < w; cx += 4) {
      const f = fill(cx, cy);
      if (!f) continue;
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const i = ((cy + y) * w + cx + x) * 4;
          d[i] = f[0]; d[i + 1] = f[1]; d[i + 2] = f[2]; d[i + 3] = f[3];
        }
      }
    }
  }
  return d;
}

test('pixelateRGBA blocks cells at 42% average alpha and leaves thinner cells smooth', () => {
  const { api } = loadTransform(false);
  const w = 8, h = 8;
  const data = cellData(w, h, (cx, cy) => {
    if (cx === 0 && cy === 0) return [200, 100, 50, 108]; // 42.4% -> block
    if (cx === 4 && cy === 0) return [200, 100, 50, 106]; // 41.6% -> smooth
    if (cx === 0 && cy === 4) return [10, 20, 30, 255];  // full -> block
    return null;
  });
  const out = api.pixelateRGBA(data, w, h);
  const blockA = Math.round(Math.round(108 / 255 * 6) / 6 * 255);
  assert.equal(out[3], blockA, '42% cell becomes one solid quantised-alpha block');
  assert.equal(out[0], 200); assert.equal(out[1], 100); assert.equal(out[2], 50);
  // every pixel of the block is identical
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const i = (y * w + x) * 4;
    assert.deepEqual([out[i], out[i + 1], out[i + 2], out[i + 3]], [200, 100, 50, blockA]);
  }
  assert.equal(out[(4) * 4 + 3], 0, 'under-42% cell stays untouched smooth (no block)');
  assert.equal(out[(4 * w) * 4 + 3], 255, 'full cell is a block');
  const steps = new Set();
  for (let a = 108; a <= 255; a += 11) {
    const d = cellData(4, 4, () => [1, 2, 3, a]);
    steps.add(api.pixelateRGBA(d, 4, 4)[3]);
  }
  assert.ok(steps.size >= 3 && steps.size <= 6, 'block alpha uses at most 6 quantised steps, got ' + [...steps]);
});

test('drawBack/drawFront draw the 528x528 offscreen box and blit the block layer with smoothing off', () => {
  const { api, created } = loadTransform(false);
  const c = {
    globalAlpha: 1, imageSmoothingEnabled: true,
    save() {}, restore() {}, scale() {},
    drawImage(cv) { this.images = (this.images || []); this.images.push([cv, this.imageSmoothingEnabled]); }
  };
  api.drawBack(c, boss('skarn'), 1.2);
  assert.equal(c.images.length, 2, 'smooth layer plus block layer blitted');
  assert.equal(c.images[0][1], false);
  assert.equal(c.images[1][1], false);
  const smooth = created[0], block = created[1];
  assert.equal(smooth.width, 528); assert.equal(smooth.height, 528);
  assert.equal(block.width, 528); assert.equal(block.height, 528);
  assert.deepEqual(smooth._log.translate, [264, 312], 'box anchored at x -264..264, y -312..216');
  assert.ok(smooth._log.drawImage === 0, 'smooth drawing happens into the offscreen canvas');
  api.drawFront(c, boss('skarn'), 1.2);
  assert.equal(c.images.length, 4);
});

test('phase 1 and dying bosses still draw nothing and no gameplay fields change', () => {
  const { api, created } = loadTransform(false);
  const c = { globalAlpha: 1, imageSmoothingEnabled: true, save() {}, restore() {}, scale() {}, drawImage() {} };
  api.drawBack(c, boss('skarn', { phase: 1 }), 1);
  api.drawFront(c, boss('skarn', { state: 'dying' }), 1);
  assert.equal(created.length, 0, 'no offscreen work when the overlay is off');
  const b = boss('skarn');
  const before = JSON.stringify(b);
  api.drawBack(c, b, 1);
  api.drawFront(c, b, 1);
  assert.equal(JSON.stringify(b), before, 'boss state object untouched');
});
