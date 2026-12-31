'use strict';

// Audit round 19: heavy-load frame time and memory.
// Covers the phase-2 pixel pass buffer reuse and rect clipping, the reusable
// element patch target scratch, per-frame frame result reuse, passive-zone
// element list reuse, batched particle drawing state and cached text fonts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const bossSrc = fs.readFileSync(path.join(root, 'js/bosstransform.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const artSrc = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const BOSSES = ['skarn', 'syldr', 'vargr', 'fafnir', 'mordred', 'ran', 'eirvig', 'ironblood', 'hrimgrim', 'nidhogg'];

function functionSource(text, name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(text);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = text.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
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
    else if (c === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

function referencePixelate(src, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let cy = 0; cy < h; cy += 4) {
    for (let cx = 0; cx < w; cx += 4) {
      let sumA = 0, sumR = 0, sumG = 0, sumB = 0;
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const i = ((cy + y) * w + cx + x) * 4;
          const a = src[i + 3];
          sumA += a; sumR += src[i] * a; sumG += src[i + 1] * a; sumB += src[i + 2] * a;
        }
      }
      const avgA = sumA / 16;
      if (avgA < 0.42 * 255 || sumA <= 0) continue;
      const q = Math.max(1, Math.min(6, Math.round(avgA / 255 * 6)));
      const col = [Math.round(sumR / sumA), Math.round(sumG / sumA), Math.round(sumB / sumA), Math.round(q / 6 * 255)];
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const i = ((cy + y) * w + cx + x) * 4;
          out[i] = col[0]; out[i + 1] = col[1]; out[i + 2] = col[2]; out[i + 3] = col[3];
        }
      }
    }
  }
  return out;
}

function makeNoopContext(log) {
  const ctx = {
    globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '', strokeStyle: '',
    lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', imageSmoothingEnabled: true,
    save() {}, restore() {}, setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {},
    setLineDash() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, ellipse() {}, fill() {}, stroke() {},
    fillRect() {}, clearRect() {},
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
    drawImage() {},
    getImageData(x, y, w, h) {
      log.get.push([x, y, w, h]);
      return { data: new Uint8ClampedArray(w * h * 4) };
    },
    createImageData(w, h) {
      log.created++;
      return { data: new Uint8ClampedArray(w * h * 4) };
    },
    putImageData(img, x, y) { log.put.push(img); }
  };
  return ctx;
}

function loadBossTransform() {
  const created = [];
  const log = { get: [], put: [], created: 0 };
  const document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const cv = {
        tagName: 'CANVAS', width: 0, height: 0, _ctx: null,
        getContext() { if (!this._ctx) this._ctx = makeNoopContext(log); return this._ctx; }
      };
      created.push(cv);
      return cv;
    }
  };
  const window = { IB: {}, matchMedia() { return { matches: false }; } };
  const ctx = vm.createContext({
    window, document, console, HTMLCanvasElement: function () {},
    Uint8ClampedArray, Uint32Array, ArrayBuffer, Math, Number, String, Array, Object, Set, Map, WeakMap, isFinite
  });
  vm.runInContext(bossSrc, ctx);
  return { api: window.IB.BossTransform, created, log };
}

test('fast phase-2 pixel pass matches the exact cell reference and returns a fresh buffer', () => {
  const { api } = loadBossTransform();
  const w = 40, h = 28;
  const data = new Uint8ClampedArray(w * h * 4);
  let seed = 1234567;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(rnd() * 256);
  // Force threshold-adjacent cells and all-transparent cells into the pattern.
  for (let i = 0; i < 16; i++) {
    const idx = i * 4;
    data[idx] = 200; data[idx + 1] = 100; data[idx + 2] = 50; data[idx + 3] = i < 8 ? 108 : 106;
  }
  for (let i = 16; i < 32; i++) data[i * 4 + 3] = 0;
  const expected = referencePixelate(data, w, h);
  const out = api.pixelateRGBA(data, w, h);
  assert.deepEqual(Array.from(out), Array.from(expected), 'fast path equals the original 4x4 averaging, threshold and 6-step alpha');
  const again = api.pixelateRGBA(data, w, h);
  assert.notEqual(out, again, 'public pixelateRGBA still returns a new buffer per call');
  assert.notEqual(out.buffer, again.buffer);
});

test('phase-2 boss layers read only their painted rect and reuse the cached ImageData across frames', () => {
  const { api, log } = loadBossTransform();
  const main = { globalAlpha: 1, imageSmoothingEnabled: true, save() {}, restore() {}, drawImage() {} };
  const warm = api.drawBack(main, { key: 'skarn', phase: 2, state: 'recover', faceX: 1 }, 1);
  void warm;
  const createdAfterWarm = log.created;
  const warmImg = log.put[log.put.length - 1];
  assert.ok(warmImg, 'cached block ImageData is put on the first frame');
  assert.equal(createdAfterWarm, 1, 'only one offscreen ImageData is allocated for all bosses and layers');
  const rects = {};
  for (const key of BOSSES) {
    for (const side of ['back', 'front']) {
      const b = { key, phase: 2, state: 'recover', faceX: 1 };
      if (side === 'back') api.drawBack(main, b, 1.7); else api.drawFront(main, b, 1.7);
      const r = log.get[log.get.length - 1];
      rects[key + '.' + side] = r;
      assert.equal(r[0] % 4, 0, key + '.' + side + ' x is cell aligned');
      assert.equal(r[1] % 4, 0, key + '.' + side + ' y is cell aligned');
      assert.equal(r[2] % 4, 0, key + '.' + side + ' width is cell aligned');
      assert.equal(r[3] % 4, 0, key + '.' + side + ' height is cell aligned');
      assert.ok(r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= 528 && r[1] + r[3] <= 528, key + '.' + side + ' stays inside the 528 box');
      assert.ok(r[2] * r[3] < 528 * 528, key + '.' + side + ' does not read the full 528 box');
    }
  }
  assert.equal(log.created, createdAfterWarm, 'warm frames allocate no new ImageData');
  assert.equal(log.put[log.put.length - 1], warmImg, 'the same ImageData object is reused every layer every frame');
  assert.deepEqual(rects['mordred.front'], [188, 144, 152, 184], 'Mordred front reads its tight painted rect');
  assert.deepEqual(rects['hrimgrim.back'], [96, 0, 336, 336], 'Hrimgrim back reaches the box top but skips the empty sides and bottom');
});

test('Core.elementPresence can fill a reused array without allocating a new list', () => {
  const out = ['stale', 'stale'];
  const res = Core.elementPresence(['rimeTouch', 'cinderEdge', 'stormCall', 'stoneSkin'], out);
  assert.equal(res, out, 'the caller-owned array is returned');
  assert.deepEqual(out, ['ember', 'frost', 'storm', 'earth']);
  Core.elementPresence(['tidecall'], out);
  assert.equal(res, out);
  assert.deepEqual(out, ['tide']);
  Core.elementPresence('bad', out);
  assert.deepEqual(out, []);
  const fresh = Core.elementPresence(['cinderEdge']);
  const fresh2 = Core.elementPresence(['cinderEdge']);
  assert.notEqual(fresh, fresh2, 'the default call still returns a fresh list');
});

test('element frame results and passive zone element lists are reused on hot frames', () => {
  const ctx = vm.createContext({
    Math, Number, String, Array, Object, Core,
    tickEnemyStatusTimers() {}, tickBossStatusTimers() {},
    tickEnemyBurn: () => false, tickBossBurn: () => false,
    enemyActionSlow: () => 0.8, bossActionSlow: () => 0.9,
    checkPhase() {}
  });
  vm.runInContext([
    functionSource(gameSrc, 'elementIdsForPlayer'),
    functionSource(gameSrc, 'syncPassiveZoneView'),
    functionSource(gameSrc, 'enemyElementFrame'),
    functionSource(gameSrc, 'bossElementFrame')
  ].join('\n'), ctx);
  const e = { freezeT: 0 };
  const ef1 = ctx.enemyElementFrame(e, 0.016);
  const ef2 = ctx.enemyElementFrame(e, 0.016);
  assert.equal(ef1, ef2, 'enemy frame result object is reused');
  assert.equal(ef2.stopped, false);
  e.freezeT = 1;
  const ef3 = ctx.enemyElementFrame(e, 0.016);
  assert.equal(ef3, ef2);
  assert.equal(ef3.stopped, true);
  assert.equal(ef3.slow, 0.8);
  const b = { hp: 10 };
  const bf1 = ctx.bossElementFrame(b, 0.016);
  const bf2 = ctx.bossElementFrame(b, 0.016);
  assert.equal(bf1, bf2, 'boss frame result object is reused');
  assert.equal(bf1.stop, false);
  assert.equal(bf1.slow, 0.9);
  const p = { netId: 1, x: 10, y: 20, upgrades: ['cinderEdge'] };
  const pz = { id: 'z', radius: 90, color: '#fff' };
  const v1 = ctx.syncPassiveZoneView(p, pz);
  const els = v1.els;
  assert.deepEqual(Array.from(els), ['ember']);
  p.upgrades.push('rimeTouch', 'stormCall');
  const v2 = ctx.syncPassiveZoneView(p, pz);
  assert.equal(v2, v1);
  assert.equal(v2.els, els, 'the zone view keeps the same element array');
  assert.deepEqual(Array.from(els), ['ember', 'frost', 'storm'], 'the reused array updates when boons change');
});

test('patch target collection reuses one array and one boss flag instead of building target objects per frame', () => {
  const start = gameSrc.indexOf('const patchHitEnemies = [];');
  const end = gameSrc.indexOf('function stepElementPatch');
  assert.ok(start >= 0 && end > start, 'patch target helper block found');
  let boss = { x: 100, y: 100, hp: 10, state: 'idle' };
  const ctx = vm.createContext({
    Math, Core: { inCircle: () => true },
    enemies: [{ x: 1, y: 1, hp: 10, spawnT: 9 }, { x: 2, y: 2, hp: 0, spawnT: 9 }, { x: 3, y: 3, hp: 5, spawnT: 9 }],
    passiveEnemySpawnImmune: (e) => e.x === 1,
    bossTfImmune: () => false
  });
  vm.runInContext(gameSrc.slice(start, end), ctx);
  const run = (expr) => vm.runInContext(expr, ctx);
  const scratch = run('patchHitEnemies');
  ctx.boss = boss;
  ctx.collectPatchHits(0, 0, 100);
  assert.equal(run('patchHitEnemies'), scratch, 'array identity is kept');
  assert.equal(run('patchHitEnemies.length'), 1, 'spawn-immune and dead enemies are skipped');
  assert.equal(run('patchHitEnemies[0].x'), 3);
  assert.equal(run('patchHitBoss'), true);
  boss.state = 'intro';
  ctx.collectPatchHits(0, 0, 100);
  assert.equal(run('patchHitBoss'), false, 'intro bosses are not patch targets');
  assert.equal(run('patchHitEnemies.length'), 1);
  boss.state = 'idle'; boss.hp = 0;
  ctx.collectPatchHits(0, 0, 100);
  assert.equal(run('patchHitBoss'), false, 'dead bosses are not patch targets');
});

test('drawParticles batches simple shapes with one save/restore and identical fill calls, and text fonts are cached', () => {
  const ops = [];
  function makeCtx() {
    const state = { globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '', font: '', textAlign: '', textBaseline: '', lineJoin: '', strokeStyle: '', lineWidth: 1 };
    const stack = [];
    ctxState = state;
    return new Proxy(state, {
      get(t, prop) {
        if (prop in t) return t[prop];
        return function (...args) {
          if (prop === 'save') { ops.push(['save']); stack.push([t.globalAlpha, t.globalCompositeOperation, t.fillStyle]); }
          else if (prop === 'restore') { ops.push(['restore']); const s = stack.pop(); if (s) { t.globalAlpha = s[0]; t.globalCompositeOperation = s[1]; t.fillStyle = s[2]; } }
          else if (prop === 'fillRect') ops.push(['fillRect', args[0], args[1], args[2], args[3], t.fillStyle, t.globalAlpha, t.globalCompositeOperation]);
          else if (prop === 'drawImage') ops.push(['drawImage', t.globalAlpha, t.globalCompositeOperation]);
          else if (prop === 'strokeText' || prop === 'fillText') ops.push([prop, args[0], args[1], args[2], t.font, t.globalAlpha]);
          else if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return { addColorStop() {} };
          else if (prop === 'measureText') return { width: 10 };
          return undefined;
        };
      },
      set(t, prop, v) { t[prop] = v; return true; }
    });
  }
  let ctxState = null;
  function makeCanvas() { return { width: 0, height: 0, getContext() { return makeCtx(); } }; }
  const window = { matchMedia() { return { matches: false }; } };
  const sandbox = {
    window, document: { createElement: makeCanvas }, console, Math, isFinite, Number, String, Array, Object, Set, Map, WeakMap,
    Uint8ClampedArray, setTimeout, clearTimeout
  };
  vm.createContext(sandbox);
  vm.runInNewContext(artSrc, sandbox);
  sandbox.window.IB.BossFx = { ready() { return false; }, draw() {}, drawTelegraphUnder() {}, drawTelegraphOver() {}, drawProjectile() { return false; }, drawProjectileShadow() {}, prewarm() {} };
  const A = sandbox.window.IB.Art;
  const list = [
    { shape: 'spark', x: 100.3, y: 120.7, vx: 30, vy: -12, size: 4, color: '#ffd27a', life: .2, maxLife: .4, alpha: 1 },
    { shape: 'ember', x: 140, y: 160, vx: 0, vy: 0, size: 5, color: '#e8612e', life: .3, maxLife: .5, alpha: .9 },
    { shape: 'dot', x: 170.5, y: 180.2, vx: 0, vy: 0, size: 4.4, color: '#8fd8ff', life: .1, maxLife: .4, alpha: .8 }
  ];
  ops.length = 0;
  A.drawParticles(makeCtx(), list);
  const batched = ops.filter(o => o[0] === 'fillRect');
  assert.equal(ops.filter(o => o[0] === 'save').length, 1, 'the whole simple list shares one save');
  assert.equal(ops.filter(o => o[0] === 'restore').length, 1, 'the whole simple list shares one restore');
  assert.ok(batched.length >= 4, 'spark trail plus ember and dot fills are drawn');
  for (let i = 0; i < list.length; i++) {
    ops.length = 0;
    A.drawParticle(makeCtx(), list[i]);
    const single = ops.filter(o => o[0] === 'fillRect');
    const edge = batched.findIndex(o => o[1] === single[0][1] && o[2] === single[0][2]);
    assert.ok(edge >= 0, 'batched shape draws the same snapped first cell');
    for (let j = 0; j < single.length; j++) {
      assert.deepEqual(batched[edge + j], single[j], 'batched fill matches drawParticle fill ' + i + ':' + j);
    }
  }
  const f = { x: 10, y: 20, size: 19.2, color: '#f0e4c8', text: '-12', life: .2, maxLife: .4 };
  const tctx = makeCtx();
  A.drawFloatingTexts(tctx, [f]);
  assert.ok(f.fontStr, 'font string cached on the text object');
  assert.equal(f.fontStr.includes('22px'), true);
  f.fontStr = 'cached';
  A.drawFloatingTexts(tctx, [f]);
  assert.equal(f.fontStr, 'cached', 'later frames reuse the cached font string');
});
