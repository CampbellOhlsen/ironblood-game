/* Round 21 checks: pixelated ground markers keep the approved soft alphas,
   per-boss styles and unchanged hit geometry while drawing on a 3 px grid
   with cached shapes, allocation-free expanding rings and host/guest cell
   parity.
   Run: node --test tests/round21.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const art = read('js/art.js');
const markers = read('js/markers.js');
const Core = require('../js/core.js');

function makeCanvas() {
  const ctx = new Proxy({}, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (p === 'measureText') return (s) => ({ width: String(s || '').length * 10 });
      return () => undefined;
    },
    set(t, p, v) { t[p] = v; return true; }
  });
  return { width: 0, height: 0, getContext() { return ctx; } };
}

function loadArt(extra) {
  const sandbox = {
    window: { matchMedia() { return { matches: false }; } },
    document: { createElement: makeCanvas },
    console, Math, isFinite, Number, String, Array, Object, Set, Map, WeakMap,
    Uint8ClampedArray, setTimeout, clearTimeout
  };
  if (extra && extra.Path2D) sandbox.Path2D = extra.Path2D;
  vm.createContext(sandbox);
  vm.runInNewContext(art, sandbox);
  vm.runInNewContext(markers, sandbox);
  const IB = sandbox.window.IB;
  IB.BossFx = {
    ready() { return false; }, draw() {}, drawTelegraphUnder() {}, drawTelegraphOver() {},
    drawRing() { return false; }, drawProjectile() { return false; }, drawProjectileShadow() {}, prewarm() {}
  };
  return { IB, sandbox };
}

function spyCtx() {
  const ops = [];
  const state = {};
  const c = new Proxy(state, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === 'getTransform') return () => null;
      return (...args) => { ops.push({ op: p, args }); return undefined; };
    },
    set(t, p, v) {
      if (p === 'imageSmoothingEnabled') ops.push({ op: 'smoothing', args: [v] });
      else if (p === 'fillStyle' || p === 'strokeStyle' || p === 'globalCompositeOperation') ops.push({ op: 'set', args: [p, v] });
      t[p] = v;
      return true;
    }
  });
  return { c, ops };
}

function fillArgs(ops) {
  return ops.filter(o => o.op === 'fillRect').map(o => o.args);
}

test('all ground markers draw only stepped 3 px cells with no vector arcs or strokes', () => {
  const { IB } = loadArt();
  const A = IB.Art;
  assert.equal(A.MARKER_PIX, 3, 'marker cell size is 3 px');
  assert.equal(IB.Draw.MARKER_PIX, 3);
  assert.equal(typeof IB.Draw.pixelRingBand, 'function');
  assert.equal(typeof IB.Markers.drawBlockArc, 'function');
  assert.equal(typeof IB.Markers.drawAttackOutline, 'function');
  const html = read('index.html');
  assert.ok(html.indexOf('js/art.js') < html.indexOf('js/markers.js') && html.indexOf('js/markers.js') < html.indexOf('js/fxart.js'), 'markers.js loads after art.js and before fxart.js');
  const { c, ops } = spyCtx();
  const tgs = [
    { shape: 'circle', x: 431, y: 422, r: 100, delay: 100, t: 62, style: 'fafnir' },
    { shape: 'cone', x: 820, y: 430, dir: 2.1, length: 330, half: .45, delay: 100, t: 70, style: 'hrimgrim' },
    { shape: 'line', x: 470, y: 560, dir: { x: 1, y: 0 }, length: 330, width: 84, delay: 100, t: 48, style: 'foe' }
  ];
  for (const tg of tgs) {
    A.drawTelegraph(c, tg);
    A.drawMarkerRim(c, tg);
  }
  const ring = { x: 641, y: 380, r: 130, thickness: 20, age: .4, style: 'syldr' };
  A.drawRing(c, ring, 0.7);
  A.drawMarkerRingRim(c, ring);
  IB.Draw.pixelRingBand(c, 400, 400, 90, 18, '#ff8844', .4, 'lighter');

  const forbidden = /^(arc|arcTo|ellipse|stroke|strokeRect|quadraticCurveTo|bezierCurveTo|moveTo|lineTo|rotate|scale|beginPath|closePath|clip|drawImage)$/;
  for (const o of ops) assert.equal(forbidden.test(o.op), false, 'no smooth vector op: ' + o.op);
  assert.equal(ops.some(o => o.op === 'smoothing' && o.args[0] === false), true, 'nearest-neighbour smoothing disabled');
  const fills = fillArgs(ops);
  assert.ok(fills.length > 100, 'markers draw many pixel cells');
  for (const [x, y, w, h] of fills) {
    for (const v of [x, y, w, h]) assert.ok(Number.isInteger(v), 'cell coordinate is an integer: ' + JSON.stringify([x, y, w, h]));
    for (const v of [x, y, w, h]) assert.ok(v % 3 === 0, 'cell coordinate snaps to 3 px grid: ' + JSON.stringify([x, y, w, h]));
    assert.ok(w > 0 && h > 0, 'positive cell size');
  }
  const translates = ops.filter(o => o.op === 'translate');
  assert.ok(translates.length >= 9, 'each marker pass snaps its own origin');
  for (const tr of translates) {
    assert.ok(tr.args[0] % 3 === 0, 'origin x snaps to the pixel grid');
    assert.ok(tr.args[1] % 3 === 0, 'origin y snaps to the pixel grid');
  }
});

test('pixel marker templates are cached after the first draw', () => {
  const { IB, sandbox } = loadArt();
  const A = IB.Art;
  let allocs = 0;
  function CountingU8(n) { allocs++; return new Uint8ClampedArray(n); }
  sandbox.Uint8ClampedArray = CountingU8;
  const { c } = spyCtx();
  const tgs = [
    { shape: 'circle', x: 430, y: 420, r: 100, delay: 100, t: 62, style: 'fafnir' },
    { shape: 'cone', x: 820, y: 430, dir: 2.1, length: 330, half: .45, delay: 100, t: 70, style: 'hrimgrim' },
    { shape: 'line', x: 470, y: 560, dir: { x: 1, y: 0 }, length: 330, width: 84, delay: 100, t: 48, style: 'foe' }
  ];
  for (const tg of tgs) { A.drawTelegraph(c, tg); A.drawMarkerRim(c, tg); }
  const first = allocs;
  assert.ok(first > 0, 'first draw builds the cached pixel templates');
  allocs = 0;
  for (const tg of tgs) { A.drawTelegraph(c, tg); A.drawMarkerRim(c, tg); }
  assert.equal(allocs, 0, 'repeated frames reuse cached pixel shapes without new cell buffers');
});

test('expanding rings draw allocation-free pixel spans over their whole life', () => {
  const track = { path: 0, rect: 0 };
  class CountingPath2D {
    constructor() { track.path++; }
    rect() { track.rect++; }
  }
  const { IB, sandbox } = loadArt({ Path2D: CountingPath2D });
  const A = IB.Art;
  let allocs = 0;
  function CountingU8(n) { allocs++; return new Uint8ClampedArray(n); }
  sandbox.Uint8ClampedArray = CountingU8;
  const { c, ops } = spyCtx();
  const styles = ['syldr', 'nidhogg', 'fafnir', 'mordheim'];
  // Warm the tick/rim paths and pixel ring fallback path once.
  A.drawRing(c, { x: 640, y: 380, r: 18, thickness: 20, age: 0, style: 'syldr' }, 0);
  allocs = 0; track.path = 0; track.rect = 0; ops.length = 0;
  for (let i = 0; i < 60; i++) {
    const style = styles[i % styles.length] === 'mordheim' ? 'mordred' : styles[i % styles.length];
    const r = 18 + i * 4.25;
    A.drawRing(c, { x: 641.4, y: 380.6, r: r, thickness: 20, age: i * .03, style: style }, i * .016);
    if (i === 30) IB.BossFx.drawRing = () => true;
  }
  assert.equal(track.path, 0, 'expanding rings build no Path2D objects');
  assert.equal(track.rect, 0, 'expanding rings add no path rectangles');
  assert.equal(allocs, 0, 'expanding rings allocate no cell buffers per frame');
  const fills = fillArgs(ops);
  assert.ok(fills.length > 1500, 'ring bands still draw plenty of stepped cells');
  for (const [x, y, w, h] of fills) {
    for (const v of [x, y, w, h]) assert.ok(Number.isInteger(v) && v % 3 === 0, 'ring cell snaps to 3 px grid: ' + JSON.stringify([x, y, w, h]));
  }
  // The moving parts avoid temporary point arrays as well.
  assert.equal(/localFromFloor\(/.test(markers.slice(markers.indexOf('function pixTickFrame'), markers.indexOf('function drawPixelTick'))), false);
  assert.equal(/localFromFloor\(/.test(markers.slice(markers.indexOf('function drawPixelLane'), markers.indexOf('function drawTelegraphCircle'))), false);
});

test('host and guest wire-rounded marker inputs rasterise identical cells', () => {
  const { IB } = loadArt();
  const A = IB.Art;
  const draw = (tg) => {
    const { c, ops } = spyCtx();
    A.drawTelegraph(c, tg);
    A.drawMarkerRim(c, tg);
    return { fills: fillArgs(ops), moves: ops.filter(o => o.op === 'translate').map(o => o.args) };
  };
  // Circle: wire sends x/y/t at 0.1 and 0.01 precision.
  const cHost = { shape: 'circle', x: 430.49, y: 420.49, r: 100, delay: 100, t: 62.345, style: 'fafnir' };
  const cGuest = { shape: 'circle', x: 430.5, y: 420.5, r: 100, delay: 100, t: 62.35, style: 'fafnir' };
  assert.deepEqual(draw(cHost), draw(cGuest), 'circle cells match across the wire');
  // Line: length is an integer on the wire, direction is the exact angle.
  const lineDir = { x: Math.cos(1.234), y: Math.sin(1.234) };
  const lineAng = Math.atan2(lineDir.y, lineDir.x);
  const lHost = { shape: 'line', x: 470.44, y: 560.46, dir: lineDir, length: 292.4, width: 78, delay: 100, t: 48.446, style: 'foe' };
  const lGuest = { shape: 'line', x: 470.4, y: 560.5, dir: { x: Math.cos(lineAng), y: Math.sin(lineAng) }, length: 292, width: 78, delay: 100, t: 48.45, style: 'foe' };
  assert.deepEqual(draw(lHost), draw(lGuest), 'line cells match across the wire');
  // Cone: direction/half are sent at 0.01 precision, length as an integer.
  const nHost = { shape: 'cone', x: 865.44, y: 402.46, dir: 1.2345, length: 292.4, half: .434, delay: 100, t: 70, style: 'hrimgrim' };
  const nGuest = { shape: 'cone', x: 865.4, y: 402.5, dir: 1.23, length: 292, half: .43, delay: 100, t: 70, style: 'hrimgrim' };
  assert.deepEqual(draw(nHost), draw(nGuest), 'cone cells match across the wire');
  // Rings: x/y are integers, radius 0.1 and age 0.01 on the wire.
  const ringDraw = (r) => {
    const { c, ops } = spyCtx();
    A.drawRing(c, r, 0.7);
    A.drawMarkerRingRim(c, r);
    return { fills: fillArgs(ops), moves: ops.filter(o => o.op === 'translate').map(o => o.args) };
  };
  const rHost = { x: 650.49, y: 382.5, r: 112.04, thickness: 20, age: .446, style: 'syldr' };
  const rGuest = { x: 650, y: 383, r: 112, thickness: 20, age: .45, style: 'syldr' };
  assert.deepEqual(ringDraw(rHost), ringDraw(rGuest), 'ring cells match across the wire');
  // Player guard ring: position 0.1, aim/block timers 0.01 on the wire.
  const blockDraw = (p) => {
    const { c, ops } = spyCtx();
    A.drawPlayerBlockArc(c, p, 0.5);
    return { fills: fillArgs(ops), moves: ops.filter(o => o.op === 'translate').map(o => o.args) };
  };
  const bHost = { blocking: true, dead: false, x: 612.44, y: 490.56, weapon: { id: 'sword' }, aimAngle: .302028, blockT: .204, blockHitT: .104 };
  const bGuest = { blocking: true, dead: false, x: 612.4, y: 490.6, weapon: { id: 'sword' }, aimAngle: .3, blockT: .2, blockHitT: .1 };
  assert.deepEqual(blockDraw(bHost), blockDraw(bGuest), 'player guard ring cells match across the wire');
  // Player attack aim wedge: angle/time/duration/charge precision on the wire.
  const outlineDraw = (a, o, p) => {
    const { c, ops } = spyCtx();
    A.drawAttackOutline(c, a, o, p);
    return { fills: fillArgs(ops), moves: ops.filter(o2 => o2.op === 'translate').map(o2 => o2.args) };
  };
  const oBase = { mkGlow: '#5a98d4', mkEdge: '#b6d4ee', tsm: 1, hw: 36, len: 130, half: 1.05 };
  const aHost = { shape: 'sector', angle: .300195, t: .1234, dur: .3804, hitAt: .2004 };
  const aGuest = { shape: 'sector', angle: .3, t: .12, dur: .38, hitAt: .2 };
  assert.deepEqual(
    outlineDraw(aHost, Object.assign({ ck: .4567 }, oBase), { x: 640.04, y: 460.06 }),
    outlineDraw(aGuest, Object.assign({ ck: .46 }, oBase), { x: 640, y: 460.1 }),
    'attack aim wedge cells match across the wire'
  );
  const loHost = { shape: 'line', angle: 1.23456, t: .15, dur: .3804, hitAt: .2004 };
  const loGuest = { shape: 'line', angle: 1.23, t: .15, dur: .38, hitAt: .2 };
  assert.deepEqual(
    outlineDraw(loHost, Object.assign({ ck: 0 }, oBase), { x: 640.04, y: 460.06 }),
    outlineDraw(loGuest, Object.assign({ ck: 0 }, oBase), { x: 640, y: 460.1 }),
    'line aim outline cells match across the wire'
  );
});

test('cone dynamics cache keeps each marker style colour', () => {
  const { IB } = loadArt();
  const A = IB.Art;
  const S = IB.Draw.markerStyle;
  const draw = (style) => {
    const { c, ops } = spyCtx();
    A.drawTelegraph(c, { shape: 'cone', x: 800, y: 420, dir: 2.1, length: 280, half: .45, delay: 100, t: 62, style: style });
    return ops.filter(o => o.op === 'set' && o.args[0] === 'fillStyle').map(o => o.args[1]);
  };
  const h = draw('hrimgrim');
  const s = draw('syldr');
  assert.ok(h.includes(S('hrimgrim').hot), 'hrimgrim cone draws its hot colour');
  assert.ok(s.includes(S('syldr').hot), 'syldr cone draws its own hot colour');
  assert.ok(h.includes(S('hrimgrim').color));
  assert.ok(s.includes(S('syldr').color));
  assert.equal(s.includes(S('hrimgrim').hot), false, 'syldr cone must not reuse hrimgrim dynamics layers');
  assert.equal(s.includes(S('hrimgrim').color), false);
});

test('player block ring, aim wedge and floor outline also draw stepped 3 px cells', () => {
  const { IB } = loadArt();
  const A = IB.Art;
  const { c, ops } = spyCtx();
  A.drawPlayerBlockArc(c, { blocking: true, dead: false, x: 612, y: 490, weapon: { id: 'sword' }, aimAngle: .7, blockT: .25, blockHitT: .1 }, .5);
  A.drawPlayerBlockArc(c, { blocking: true, dead: false, x: 612, y: 490, weapon: { id: 'axe' }, aimAngle: -2, blockT: .05, blockHitT: .32 }, .5);
  const base = { mkGlow: '#5a98d4', mkEdge: '#b6d4ee', outlineA: .8, tsm: 1, hw: 40, len: 130, half: 1.05, wind: .6, ck: 0, struck: false };
  A.drawAttackOutline(c, { shape: 'sector' }, base, { x: 640, y: 460 });
  A.drawAttackOutline(c, { shape: 'line', angle: .8 }, Object.assign({}, base, { hw: 35 }), { x: 640, y: 460 });
  const forbidden = /^(arc|arcTo|ellipse|stroke|strokeRect|quadraticCurveTo|bezierCurveTo|moveTo|lineTo|rotate|scale|setLineDash|beginPath|closePath|clip|createLinearGradient|createRadialGradient)$/;
  for (const o of ops) assert.equal(forbidden.test(o.op), false, 'no smooth vector op: ' + o.op);
  assert.equal(ops.some(o => o.op === 'smoothing' && o.args[0] === false), true, 'nearest-neighbour smoothing disabled');
  const fills = fillArgs(ops);
  assert.ok(fills.length > 80, 'player floor markers draw stepped cells');
  for (const [x, y, w, h] of fills) {
    for (const v of [x, y, w, h]) assert.ok(Number.isInteger(v) && v % 3 === 0, 'player marker cell snaps to 3 px grid: ' + JSON.stringify([x, y, w, h]));
  }
  for (const tr of ops.filter(o => o.op === 'translate')) {
    assert.ok(tr.args[0] % 3 === 0 && tr.args[1] % 3 === 0, 'player marker origin snaps to the pixel grid');
  }
  assert.ok(ops.some(o => o.op === 'set' && o.args[0] === 'globalCompositeOperation' && o.args[1] === 'lighter'), 'block glow keeps its additive pass');
});

test('boss wind ring blades use the same wire-rounded ring geometry', () => {
  const fx = read('js/fxart.js');
  assert.match(fx, /function drawRing\(c, r, t\) \{[\s\S]*?const x = Math\.round\(r\.x\), y = Math\.round\(r\.y\);[\s\S]*?const radius = Math\.round\(r\.r \* 10\) \/ 10;[\s\S]*?const age = Math\.round\(\(r\.age \|\| 0\) \* 100\) \/ 100;/);
  assert.match(fx, /drawRingBlades\(c, r, col, radius, age\);/);
  assert.match(fx, /IB\.Draw\.pixelRingBand\(c, x, y, radius, /);
});

test('many simultaneous markers, rings and player floor cues stay allocation-free and fast', () => {
  const { IB, sandbox } = loadArt();
  const A = IB.Art;
  let allocs = 0;
  function CountingU8(n) { allocs++; return new Uint8ClampedArray(n); }
  sandbox.Uint8ClampedArray = CountingU8;
  const { c } = spyCtx();
  const styles = ['fafnir', 'hrimgrim', 'foe', 'syldr', 'nidhogg', 'ran', 'eirvig', 'mordred', 'skarn', 'vargr', 'ironblood'];
  const markers = [];
  for (let i = 0; i < 15; i++) {
    markers.push({ shape: ['circle', 'cone', 'line'][i % 3], x: 300 + (i * 53) % 600, y: 360 + (i * 37) % 140, r: 55 + (i % 4) * 22, dir: i * .9, length: 210, half: .4, width: 70, delay: 100, t: 0, style: styles[i % styles.length] });
  }
  const rings = [];
  for (let i = 0; i < 8; i++) rings.push({ x: 400 + i * 47, y: 400 + (i % 3) * 30, r: 35 + i * 4, thickness: 18, age: 0, style: styles[i % styles.length] });
  const player = { blocking: true, dead: false, x: 640, y: 470, weapon: { id: 'sword' }, aimAngle: .4, blockT: .2, blockHitT: .1, attack: null };
  const outline = { mkGlow: '#5a98d4', mkEdge: '#b6d4ee', outlineA: .7, tsm: 1, hw: 36, len: 120, half: 1.0, wind: .5, ck: 0, struck: false };
  // Warm every animated step once (templates, timers, cone dynamics).
  for (let t = 0; t <= 100; t += 4) {
    for (const m of markers) { m.t = Math.min(99, t); A.drawTelegraph(c, m); A.drawMarkerRim(c, m); }
    for (let i = 0; i < rings.length; i++) { rings[i].r = 30 + i * 5 + t * .7; rings[i].age = t * .03; A.drawRing(c, rings[i], t * .016); A.drawMarkerRingRim(c, rings[i]); }
    A.drawPlayerBlockArc(c, player, t * .016);
    A.drawAttackOutline(c, { shape: 'sector', angle: 1.1 }, outline, player);
  }
  allocs = 0;
  const started = Date.now();
  let frames = 0;
  for (let f = 0; f < 60; f++) {
    const t = (f * 1.7) % 100;
    for (const m of markers) { m.t = Math.min(99, (m.t + 1.3) % 100); A.drawTelegraph(c, m); A.drawMarkerRim(c, m); }
    for (let i = 0; i < rings.length; i++) {
      rings[i].r = 30 + i * 5 + ((f * 2.1) % 60);
      rings[i].age = (f * .01) % 1;
      A.drawRing(c, rings[i], f * .016);
      A.drawMarkerRingRim(c, rings[i]);
    }
    A.drawPlayerBlockArc(c, player, f * .016);
    A.drawAttackOutline(c, { shape: 'sector', angle: 1.1 }, outline, player);
    frames++;
  }
  const elapsed = Date.now() - started;
  assert.equal(frames, 60);
  assert.equal(allocs, 0, 'no new cell buffers while 15 markers, 8 rings and player floor cues draw');
  assert.ok(elapsed < 3000, '60 stress frames finish well inside the frame budget in the VM (took ' + elapsed + ' ms)');
  assert.ok(Date.now() - started >= 0);
});

test('block timer fields round-trip through player snapshots at wire precision', () => {
  const gameSrc = read('js/game.js');
  function srcOf(name) {
    const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(gameSrc);
    assert.ok(m, 'function ' + name + ' found');
    const start = m.index, brace = gameSrc.indexOf('{', m.index + m[0].length - 1);
    let depth = 0, quote = null, esc = false, line = false, block = false;
    for (let i = brace; i < gameSrc.length; i++) {
      const c = gameSrc[i], n = gameSrc[i + 1];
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
      else if (c === '}') { depth--; if (depth === 0) return gameSrc.slice(start, i + 1); }
    }
    throw new Error('unclosed function ' + name);
  }
  const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
  const ctx = {
    console, Number, Math, String, r1, r2, STAM_MAX: 100,
    finiteOr: (v, fb) => (Number.isFinite(v) ? v : fb),
    snapFlag: (v) => (v ? 1 : 0), snapR2: (v) => r2(v || 0),
    snapStam: (p) => r1(p.stam == null ? 100 : p.stam),
    snapPlayerAttack: () => null
  };
  vm.createContext(ctx);
  vm.runInContext(['snapPlayer', 'snapInputSeq', 'applySnapPlayerBlock'].map(srcOf).join('\n'), ctx);
  const p = {
    netId: 2, slot: 1, name: 'RIVAL', classId: 'halvar', netInputSeq: 77,
    x: 10.12, y: 20.45, knockX: 0, knockY: 0, hp: 100, maxHp: 100, aimAngle: 0, aimX: 1, aimY: 0,
    faceX: 1, faceAng: 0, walkT: 0, moving: false, charging: false, chargeT: 0, chargeHoldT: 0,
    chargeReadyT: 0, chargeExpiredHold: false, stam: 100, blocking: true, blockT: .236, blockHitT: .118,
    blockBroken: false, comboIndex: 0, lastAttackEnd: 0, dashT: 0, dashCd: 0, dashDir: { x: 0, y: 0 },
    hurtInvuln: 0, dead: false, deathT: 0, flashT: 0
  };
  const o = ctx.snapPlayer(p, false);
  assert.equal(o.bl, 1);
  assert.equal(o.bt, .24, 'blockT is sent at 0.01 precision');
  assert.equal(o.bh, .12, 'blockHitT is sent at 0.01 precision');
  const q = { blocking: false, blockBroken: false, blockHitT: 0, blockT: 0, stam: 100 };
  ctx.applySnapPlayerBlock(q, o);
  assert.equal(q.blocking, true);
  assert.equal(q.blockT, .24, 'guest restores the rounded blockT');
  assert.equal(q.blockHitT, .12, 'guest restores the rounded blockHitT');
  ctx.applySnapPlayerBlock(q, { bl: 0, bb: 0, bh: Infinity, bt: Infinity, stm: 'bad' });
  assert.equal(q.blocking, false);
  assert.equal(q.blockT, .24, 'invalid bt keeps the previous block timer');
  assert.equal(q.blockHitT, 0, 'invalid bh falls back to zero');
  // The host's round-trip block geometry is identical once both sides round.
  const { IB } = loadArt();
  const A = IB.Art;
  const hostP = { blocking: true, dead: false, x: 612.44, y: 490.56, weapon: { id: 'sword' }, aimAngle: .302028, blockT: p.blockT, blockHitT: p.blockHitT };
  const guestP = { blocking: true, dead: false, x: 612.4, y: 490.6, weapon: { id: 'sword' }, aimAngle: .3, blockT: .24, blockHitT: .12 };
  const draw = (pl) => { const { c, ops } = spyCtx(); A.drawPlayerBlockArc(c, pl, .5); return fillArgs(ops); };
  assert.deepEqual(draw(hostP), draw(guestP), 'snapshot round-trip guard ring cells match');
});

test('per-boss marker colours and styles stay the same and hit geometry is unchanged', () => {
  const { IB } = loadArt();
  const A = IB.Art;
  const S = IB.Draw.markerStyle;
  const expected = {
    foe: ['#ff5a32', 'plain', 'bars'], skarn: ['#eadcae', 'fracture', 'bone'], syldr: ['#b45cff', 'embers', 'flame'],
    vargr: ['#bfe9ff', 'claw', 'claw'], fafnir: ['#d62828', 'scales', 'scale'], mordred: ['#a8c060', 'chains', 'chain'],
    ran: ['#7fe8ff', 'frost', 'frost'], eirvig: ['#ff5a48', 'runes', 'rune'], ironblood: ['#cfd3da', 'cracks', 'rivets'],
    hrimgrim: ['#f2c94c', 'galeward', 'bolt'], nidhogg: ['#9fce58', 'barrow', 'root']
  };
  const { c, ops } = spyCtx();
  for (const key of Object.keys(expected)) {
    const st = S(key);
    assert.equal(st.color, expected[key][0], key + ' colour');
    assert.equal(st.fill, expected[key][1], key + ' fill style');
    assert.equal(st.tick, expected[key][2], key + ' tick style');
    A.drawTelegraph(c, { shape: 'circle', x: 420, y: 400, r: 80, delay: 100, t: 50, style: key });
  }
  const fills = ops.filter(o => o.op === 'fillRect');
  assert.ok(fills.length > 300, 'every boss style draws its pixel marker');
  for (const o of fills) for (const v of o.args) assert.ok(Number.isInteger(v) && v % 3 === 0);
  // Exact floor-geometry tests used by damage checks; the pixel renderer only
  // changes how the shape is drawn, never the hit shape.
  assert.equal(Core.inCircle(150, 100, 100, 100, 50), true);
  assert.equal(Core.inCircle(151, 100, 100, 100, 50), false);
  assert.equal(Core.inCircle(100, 100 + 50 * Core.GYS - 0.01, 100, 100, 50), true);
  assert.equal(Core.inLine(150, 100, 100, 100, { x: 1, y: 0 }, 100, 40), true);
  assert.equal(Core.inLine(150, 121, 100, 100, { x: 1, y: 0 }, 100, 40), false);
  assert.equal(Core.inLine(99, 100, 100, 100, { x: 1, y: 0 }, 100, 40), false);
  assert.equal(Core.inCone(150, 100, 100, 100, 0, Math.PI / 4, 100), true);
  assert.equal(Core.inCone(150, 160, 100, 100, 0, Math.PI / 4, 100), false);
  assert.equal(Core.inCone(220, 100, 100, 100, 0, Math.PI / 4, 100), false);
  assert.equal(Core.inRing(150, 100, 100, 100, 50, 20), true);
  assert.equal(Core.inRing(153, 100, 100, 100, 50, 4), false);
  // The draw path still reads the attack's own geometry fields.
  const artSrc = markers;
  assert.match(artSrc, /function drawTelegraphCircle\(c, tg, st, p, col, hot\) \{[\s\S]*?circleTemplate\(st, tg\.r\)/);
  assert.match(artSrc, /function drawTelegraphLine\(c, tg, st, p, col, hot\) \{[\s\S]*?L = Math\.round\(tg\.length\), tpl = lineTemplate\(st, L, W, ang\)/);
  assert.match(artSrc, /function drawTelegraphCone\(c, tg, st, p, col, hot\) \{[\s\S]*?coneTemplate\(st, len, half, dir\)/);
  assert.match(artSrc, /function drawMarkerRim\(c, tg\) \{[\s\S]*?rimCircleLayers\(st, tg\.r\)[\s\S]*?rimLineLayers\(st, tg\)[\s\S]*?rimConeLayers\(st, tg\)/);
  assert.match(artSrc, /function rimCircleLayers\(st, r\) \{[\s\S]*?cachedRim\(/);
  assert.match(artSrc, /function drawMarkerRim\(c, tg\) \{[\s\S]*?drawPixelLayers\(c, layers, p, MARKER_RIM_ALPHA\)/);
  assert.match(artSrc, /const MARKER_RIM_ALPHA = 0\.42/);
  assert.match(artSrc, /const PIX_SOFT = MARKER_ALPHA_SCALE;/);
});
