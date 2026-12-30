'use strict';

// Mock-canvas drawing tests for the calm 50% boss overlays:
// no-throw coverage for all ten bosses, phase gating, reduced-motion freezing,
// zero warm-frame gradient allocations, tint alpha and LRU tint-cache eviction.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/bosstransform.js'), 'utf8');
const BOSSES = ['skarn', 'syldr', 'vargr', 'fafnir', 'mordred', 'ran', 'eirvig', 'ironblood', 'hrimgrim', 'nidhogg'];

function mockContext(log) {
  const stack = [];
  const c = {
    globalAlpha: 1, globalCompositeOperation: 'source-over',
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
    imageSmoothingEnabled: true,
    save() {
      stack.push([this.globalAlpha, this.globalCompositeOperation]);
      log.calls.push('save');
    },
    restore() {
      const prev = stack.pop();
      if (prev) { this.globalAlpha = prev[0]; this.globalCompositeOperation = prev[1]; }
      log.calls.push('restore');
    },
    setTransform() { log.calls.push('setTransform'); },
    transform() { log.calls.push('transform'); },
    translate() { log.calls.push('translate'); },
    scale() { log.calls.push('scale'); },
    rotate() { log.calls.push('rotate'); },
    setLineDash() { log.calls.push('setLineDash'); },
    createRadialGradient() {
      log.radial++;
      return { stops: [], addColorStop(o, col) { this.stops.push([o, col]); } };
    },
    createLinearGradient() {
      log.linear++;
      return { stops: [], addColorStop(o, col) { this.stops.push([o, col]); } };
    },
    beginPath() { log.calls.push('beginPath'); },
    closePath() { log.calls.push('closePath'); },
    moveTo() { log.calls.push('moveTo'); },
    lineTo() { log.calls.push('lineTo'); },
    quadraticCurveTo() { log.calls.push('quadraticCurveTo'); },
    bezierCurveTo() { log.calls.push('bezierCurveTo'); },
    arc() { log.calls.push('arc'); },
    ellipse() { log.calls.push('ellipse'); },
    fill() { log.fill++; log.calls.push('fill'); },
    stroke() { log.stroke++; log.calls.push('stroke'); },
    fillRect() { log.calls.push('fillRect'); },
    drawImage() { log.drawImage++; log.calls.push('drawImage'); }
  };
  return c;
}

function newLog() {
  return { radial: 0, linear: 0, fill: 0, stroke: 0, drawImage: 0, calls: [] };
}

function loadTransform(reducedMotion) {
  const created = [];
  const document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const cv = {
        tagName: 'CANVAS', width: 0, height: 0,
        getContext() { return mockContext(newLog()); }
      };
      created.push(cv);
      return cv;
    }
  };
  const window = {
    IB: {},
    matchMedia() { return { matches: !!reducedMotion }; }
  };
  const ctx = vm.createContext({ window, document, console });
  vm.runInContext(source, ctx);
  return { api: window.IB.BossTransform, created };
}

function boss(key, over) {
  return Object.assign({ key, phase: 2, state: 'recover', faceX: 1 }, over || {});
}

test('all ten boss overlays draw back and front without errors and allocate no gradients on warm frames', () => {
  const { api } = loadTransform(false);
  let firstGradients = 0;
  for (const key of BOSSES) {
    const log = newLog();
    const c = mockContext(log);
    const b = boss(key);
    api.drawBack(c, b, 2.7);
    api.drawFront(c, b, 2.7);
    assert.ok(log.fill + log.stroke > 0, key + ' draws something');
    firstGradients += log.radial + log.linear;
    log.radial = 0; log.linear = 0; log.fill = 0; log.stroke = 0; log.calls.length = 0;
    api.drawBack(c, b, 2.9);
    api.drawFront(c, b, 2.9);
    assert.equal(log.radial, 0, key + ' warm frame allocates no radial gradients');
    assert.equal(log.linear, 0, key + ' warm frame allocates no linear gradients');
    assert.ok(log.fill + log.stroke > 0, key + ' still draws on a warm frame');
  }
  assert.ok(firstGradients > 0, 'first frames build the shared gradient cache once');
  // Hrímgrim is the cloud-heavy worst case: first frame builds the cached
  // colour gradients, every later frame creates none.
  const hlog = newLog();
  const hc = mockContext(hlog);
  api.drawBack(hc, boss('hrimgrim'), 2);
  api.drawFront(hc, boss('hrimgrim'), 2);
  const hFirst = hlog.radial;
  hlog.radial = 0; hlog.linear = 0;
  api.drawBack(hc, boss('hrimgrim'), 3);
  api.drawFront(hc, boss('hrimgrim'), 3);
  assert.equal(hlog.radial, 0, 'warm Hrímgrim frames allocate no radial gradients');
  assert.equal(hlog.linear, 0, 'warm Hrímgrim frames allocate no linear gradients');
  assert.ok(hFirst > 0 && hFirst < 57, 'the cloud colours are shared instead of one gradient per puff');
});

test('all ten overlays share one canvas gradient cache without warm allocations', () => {
  const { api } = loadTransform(false);
  const log = newLog();
  const c = mockContext(log);
  for (const key of BOSSES) {
    api.drawBack(c, boss(key), 2.7);
    api.drawFront(c, boss(key), 2.7);
  }
  assert.ok(log.radial > 32, 'the full roster needs more than 32 shared radial gradients, got ' + log.radial);
  log.radial = 0; log.linear = 0;
  for (const key of BOSSES) {
    api.drawBack(c, boss(key), 2.9);
    api.drawFront(c, boss(key), 2.9);
  }
  assert.equal(log.radial, 0, 'a warm all-ten frame allocates no radial gradients');
  assert.equal(log.linear, 0, 'a warm all-ten frame allocates no linear gradients');
});

test('phase 1 and dying bosses draw nothing; phase 2 always transforms', () => {
  const { api } = loadTransform(false);
  const states = [
    { phase: 1, state: 'idle' },
    { phase: 2, state: 'dying' }
  ];
  for (const key of BOSSES) {
    for (const state of states) {
      const log = newLog();
      const c = mockContext(log);
      api.drawBack(c, boss(key, state), 4);
      api.drawFront(c, boss(key, state), 4);
      assert.equal(log.calls.length, 0, key + ' draws nothing for ' + JSON.stringify(state));
      assert.equal(log.fill + log.stroke + log.drawImage + log.radial + log.linear, 0, key + ' makes no paint calls');
    }
  }
  const legacyLog = newLog();
  api.drawBack(mockContext(legacyLog), boss('skarn', { phase: 2, state: 'recover', transformOn: false }), 4);
  assert.ok(legacyLog.calls.length > 0, 'a legacy flag cannot turn the phase-2 overlay off');
});

test('reduced motion freezes overlay animation at T=0', () => {
  const { api } = loadTransform(true);
  for (const key of BOSSES) {
    const log = newLog();
    const c = mockContext(log);
    const b = boss(key);
    api.drawBack(c, b, 1.3);
    api.drawFront(c, b, 1.3);
    log.radial = 0; log.linear = 0; log.calls.length = 0;
    api.drawBack(c, b, 8.7);
    api.drawFront(c, b, 8.7);
    const atLateTime = log.calls.slice();
    log.calls.length = 0;
    api.drawBack(c, b, 0);
    api.drawFront(c, b, 0);
    assert.deepEqual(log.calls, atLateTime, key + ' produces identical draw calls at different times');
  }
});

test('a zero phase k draws no root strokes, and tintSprite respects parent alpha zero', () => {
  const { api, created } = loadTransform(false);
  const log = newLog();
  const c = mockContext(log);
  const freeze = boss('nidhogg', { state: 'cast', act: 'rage', castT: 0 });
  api.drawBack(c, freeze, 2);
  api.drawFront(c, freeze, 2);
  assert.equal(log.stroke, 0, 'rootShadow is skipped when k is zero');
  assert.equal(log.fill, 0, 'no overlay shapes are painted at zero k');

  const tintLog = newLog();
  const main = mockContext(tintLog);
  main.globalAlpha = 0;
  const d = { cw: 4, ch: 4, ax: 1, ay: 1, s: 1 };
  const b = boss('skarn');
  api.tintSprite(main, 'skarn', d, {}, 0, 'f0', b, 1);
  assert.equal(tintLog.drawImage, 0, 'invisible parent alpha draws no tint copy');
  assert.equal(created.length, 0, 'invisible tint does not allocate a canvas');
  main.globalAlpha = 0.5;
  api.tintSprite(main, 'skarn', d, {}, 0, 'f0', b, 1);
  assert.equal(tintLog.drawImage, 1);
  assert.equal(created.length, 1);
  assert.ok(main.globalAlpha === 0.5, 'restore keeps the parent alpha');
});

test('Fafnir draws only soft glows and small embers, with no vector paths or strokes', () => {
  const { api } = loadTransform(false);
  const log = newLog();
  const c = mockContext(log);
  const b = boss('fafnir');
  api.drawBack(c, b, 2.7);
  api.drawFront(c, b, 2.7);
  assert.equal(log.stroke, 0, 'Fafnir draws no strokes');
  assert.equal(log.linear, 0, 'Fafnir creates no linear-gradient shape fills');
  for (const call of ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'ellipse', 'fillRect']) {
    assert.equal(log.calls.includes(call), false, 'Fafnir never calls ' + call);
  }
  // The only paths are the tiny circular fills inside the glow/embers helpers.
  assert.equal(log.calls.filter((k) => k === 'arc').length, 15, '5 glow discs plus 10 ember dots');
  assert.equal(log.calls.filter((k) => k === 'fill').length, 15, 'only glow and ember fills');
  assert.equal(log.radial, 3, 'first frame builds the shared red glow gradients only');
});

test('Vargr draws soft aura, snow and breath with no lines, spikes or vector shapes', () => {
  const { api } = loadTransform(false);
  const log = newLog();
  const c = mockContext(log);
  const b = boss('vargr');
  api.drawBack(c, b, 2.7);
  api.drawFront(c, b, 2.7);
  assert.equal(log.stroke, 0, 'Vargr draws no strokes');
  assert.equal(log.linear, 0, 'Vargr creates no linear gradients');
  for (const call of ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'ellipse', 'fillRect']) {
    assert.equal(log.calls.includes(call), false, 'Vargr never calls ' + call);
  }
  assert.ok(log.calls.filter((k) => k === 'fill').length >= 30, 'aura, snow and breath are drawn');
  log.radial = 0; log.linear = 0; log.fill = 0; log.stroke = 0; log.calls.length = 0;
  api.drawBack(c, b, 6.2);
  api.drawFront(c, b, 6.2);
  assert.equal(log.radial, 0, 'warm Vargr frames allocate no radial gradients');
  assert.equal(log.linear, 0);
  assert.ok(log.calls.filter((k) => k === 'fill').length >= 30, 'warm frames still draw the soft shapes');
});

test('the tint cache is bounded, releases old canvases and reuses recent frames', () => {
  const { api, created } = loadTransform(false);
  const log = newLog();
  const main = mockContext(log);
  const d = { cw: 4, ch: 4, ax: 1, ay: 1, s: 1 };
  for (let i = 0; i < 56; i++) {
    api.tintSprite(main, 'skarn', d, {}, 0, 'f' + i, boss('skarn'), 1);
  }
  assert.equal(created.length, 56);
  const released = created.filter((cv) => cv.width === 0 && cv.height === 0);
  assert.equal(released.length, 8, 'oldest entries over the 48-frame cap are released');
  assert.equal(created[0].width, 0);
  assert.equal(created[55].width, 4);
  api.tintSprite(main, 'skarn', d, {}, 0, 'f55', boss('skarn'), 1);
  assert.equal(created.length, 56, 'a recent frame stays cached and is not remade');
});

test('the tint cache refreshes recently used frames before evicting them', () => {
  const { api, created } = loadTransform(false);
  const main = mockContext(newLog());
  const d = { cw: 4, ch: 4, ax: 1, ay: 1, s: 1 };
  for (let i = 0; i < 48; i++) {
    api.tintSprite(main, 'skarn', d, {}, 0, 'g' + i, boss('skarn'), 1);
  }
  assert.equal(created.length, 48);
  api.tintSprite(main, 'skarn', d, {}, 0, 'g0', boss('skarn'), 1);
  assert.equal(created.length, 48, 'the oldest frame is reused without a new canvas');
  api.tintSprite(main, 'skarn', d, {}, 0, 'g48', boss('skarn'), 1);
  assert.equal(created.length, 49);
  assert.equal(created[0].width, 4, 'the recently used g0 frame was refreshed and kept');
  assert.equal(created[1].width, 0, 'g1 is now the least recently used and was released');
});
