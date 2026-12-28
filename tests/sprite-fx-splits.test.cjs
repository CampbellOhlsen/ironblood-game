'use strict';

// Refactor guard for js/sprites.js, js/fxart.js and js/enemyart.js:
// every function stays under 10 decisions, and the drawn APIs still run.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function decisionsOf(body) {
  let out = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i], n = body[i + 1];
    if (c === '/' && n === '/') { i = body.indexOf('\n', i); if (i < 0) break; out += '\n'; continue; }
    if (c === '/' && n === '*') { const e = body.indexOf('*/', i + 2); i = e < 0 ? body.length : e + 1; out += ' '; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < body.length) { if (body[i] === '\\') { i += 2; continue; } if (body[i] === q) break; i++; }
      out += '""'; continue;
    }
    out += c;
  }
  return 1 + (out.match(/\b(?:if|for|while|case|catch)\b/g) || []).length + (out.match(/&&|\|\||\?/g) || []).length;
}

function functionDecisions(src) {
  const re = /^[ \t]*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm;
  let m;
  const list = [];
  while ((m = re.exec(src))) {
    const open = src.indexOf('{', m.index + m[0].length);
    if (open < 0) continue;
    let depth = 0, end = -1, q = null, esc = false, line = false, block = false;
    for (let j = open; j < src.length; j++) {
      const c = src[j], n = src[j + 1];
      if (line) { if (c === '\n') line = false; continue; }
      if (block) { if (c === '*' && n === '/') { block = false; j++; } continue; }
      if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
      if (c === '/' && n === '/') { line = true; j++; continue; }
      if (c === '/' && n === '*') { block = true; j++; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { end = j + 1; break; } }
    }
    if (end > 0) list.push({ name: m[1], line: src.slice(0, m.index).split('\n').length, decisions: decisionsOf(src.slice(m.index, end)) });
  }
  return list;
}

test('all functions in sprites.js, fxart.js and enemyart.js stay under 10 decisions', () => {
  for (const rel of ['js/sprites.js', 'js/fxart.js', 'js/enemyart.js']) {
    const fns = functionDecisions(read(rel));
    assert.ok(fns.length > 0, rel + ' has functions');
    const over = fns.filter((f) => f.decisions >= 10);
    assert.deepEqual(over, [], rel + ' has functions over 9 decisions: ' + over.map((f) => f.name + ':' + f.line + '=' + f.decisions).join(', '));
  }
});

function makeTarget() {
  const calls = { drawImage: 0, fill: 0, stroke: 0 };
  return {
    calls, globalAlpha: 1, globalCompositeOperation: 'source-over', imageSmoothingEnabled: false,
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt',
    save() {}, restore() {}, scale() {}, transform() {}, rotate() {}, translate() {}, clip() {},
    drawImage() { calls.drawImage++; }, beginPath() {}, closePath() {}, arc() {}, ellipse() {}, rect() {},
    fill() { calls.fill++; }, stroke() { calls.stroke++; }, fillRect() {}, strokeRect() {},
    moveTo() {}, lineTo() {}, bezierCurveTo() {},
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
    getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(Math.max(0, w * h * 4)) }; },
    putImageData() {}
  };
}

function makeFakeImage(w, h) {
  class FakeImage {
    constructor() { this.naturalWidth = w; this.naturalHeight = h; this.onload = null; this.onerror = null; }
    set src(v) { this._src = v; if (this.onload) this.onload(); }
    get src() { return this._src; }
  }
  return FakeImage;
}

test('sprite drawPlayer and drawBoss cover all pose branches after the split', () => {
  const canvasCtx = makeTarget();
  canvasCtx.getImageData = (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(0, w * h * 4)) });
  const sandbox = {
    window: { IB: { Draw: { chargeStateFor() { return null; } } } },
    Image: makeFakeImage(90, 65),
    document: { createElement(tag) {
      if (tag !== 'canvas') return {};
      return { tagName: 'CANVAS', width: 0, height: 0, getContext() { return canvasCtx; } };
    } },
    console
  };
  vm.runInNewContext(read('js/sprites.js') + '\nglobalThis.__Sprites = window.IB.Sprites;', sandbox);
  const S = sandbox.__Sprites;
  const target = makeTarget();
  const player = { classId: 'sigrun', slot: 0, faceX: 1, faceAng: 0.4, attack: null, dead: false, moving: false, hurtInvuln: 0, walkT: 0.3, flashT: 0, deathT: 0 };
  assert.equal(S.ready('sigrun'), true);
  assert.equal(S.drawPlayer(target, player, 0, null), true);
  assert.ok(target.calls.drawImage > 0, 'idle sprite is blitted');
  assert.equal(S.drawPlayer(target, Object.assign({}, player, { moving: true }), 0, null), true);
  assert.equal(S.drawPlayer(target, Object.assign({}, player, { hurtInvuln: 0.9 }), 0, null), true);
  assert.equal(S.drawPlayer(target, Object.assign({}, player, { dead: true, deathT: 0.2 }), 0, null), true);
  for (const type of [0, 1, 2, 3]) {
    assert.equal(S.drawPlayer(target, Object.assign({}, player, { attack: { type: type, t: 0.1, dur: 0.4, hitAt: 0.14 } }), 0, null), true);
  }
  assert.equal(S.drawPlayer(target, player, 0, { k: 0.5, ready: false, warn: false, pal: { col: '#ff7a33', hot: '#ffffff' }, pulse: 0, readyFlash: 1 }), true, 'charge ready flash draws');
  const boss = { key: 'skarn', state: 'cast', castT: 0.1, castDur: 0.5, faceX: 1, x: 10, y: 10, dieT: 0, dashT: 0, moveT: 0 };
  assert.equal(S.drawBoss(target, boss, 0), true);
  for (const state of ['dying', 'dash', 'idle']) {
    assert.equal(S.drawBoss(target, Object.assign({}, boss, { state: state }), 0.5), true, 'boss ' + state);
  }
  // A caster with multi-attack variants and Fafnir's flame path do not throw.
  assert.equal(S.drawBoss(target, Object.assign({}, boss, { key: 'syldr', state: 'cast', act: 'a' }), 0), true);
  assert.equal(S.drawBoss(target, Object.assign({}, boss, { key: 'fafnir', state: 'cast' }), 0), true);
});

test('fxart draw paths still run for projectiles, rings, telegraphs and bursts', () => {
  const canvas = {
    tagName: 'CANVAS', width: 0, height: 0,
    getContext() {
      return {
        imageSmoothingEnabled: false, drawImage() {}, putImageData() {},
        createRadialGradient() { return { addColorStop() {} }; },
        beginPath() {}, arc() {}, fill() {},
        getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(Math.max(0, w * h * 4)) }; }
      };
    }
  };
  const IB = { TAU: Math.PI * 2, GYS: 0.56, Draw: { rgba: (c, a) => 'rgba(0,0,0,' + a + ')', markerStyle: () => ({ color: '#ff8a3a' }) }, Tune: {}, Core: { projectileShadowSpec: () => ({ lift: 42, scale: 0.8, radius: 16, alpha: 0.56 }), projectileFlight: () => ({ lift: 42, shadow: 0.8 }) } };
  const sandbox = {
    window: { IB }, IB, Image: makeFakeImage(64, 64),
    document: { createElement: () => canvas },
    setTimeout, clearTimeout, Uint8ClampedArray, Math, Object, String, parseInt, isFinite, Promise, console
  };
  vm.runInNewContext(read('js/fxart.js'), sandbox);
  const Fx = IB.BossFx;
  const target = makeTarget();
  assert.equal(Fx.ready('fireball'), true);
  assert.equal(Fx.drawProjectile(target, { fx: 'fireball', color: '#ff8a3a', x: 100, y: 80, r: 12, age: 0.2, seed: 1, vx: 10, vy: 0, trail: [{ x: 90, y: 80 }, { x: 95, y: 80 }] }), true);
  assert.ok(target.calls.drawImage > 0, 'projectile sheet draws');
  assert.equal(Fx.drawProjectile(target, { fx: 'darkbolt', x: 20, y: 20, r: 10, age: 0.2, seed: 2, ang: 0.3 }), true);
  assert.equal(Fx.drawRing(target, { x: 60, y: 60, r: 90, thickness: 20, age: 0.5, style: 'foe' }, 0), true);
  assert.equal(Fx.drawTelegraphUnder(target, { shape: 'circle', style: 'foe', x: 60, y: 60, r: 40, delay: 1, t: 0.5 }), true);
  const tg = { shape: 'circle', fx: 'fireball', style: 'foe', x: 60, y: 60, r: 40, delay: 1, t: 0.5 };
  assert.equal(Fx.drawTelegraphOver(target, tg), true);
  assert.equal(Fx.drawTelegraphOver(target, { shape: 'line', fx: 'wind', style: 'foe', x: 20, y: 20, dir: { x: 1, y: 0 }, length: 200, width: 80, delay: 1, t: 0.5 }), true);
  assert.equal(Fx.drawTelegraphOver(target, { shape: 'cone', fx: 'wind', style: 'foe', x: 20, y: 20, dir: 0.2, length: 220, delay: 1, t: 0.5 }), true);
  Fx.drawBursts(target, [{ id: 'explosion', x: 30, y: 30, age: 0.2, dur: 1, scale: 1.6, color: '#ff8a3a' }, { id: 'geyser', x: 40, y: 40, age: 0.5, dur: 1 }, { id: 'wind', x: 50, y: 50, age: 0.8, dur: 1 }]);
  assert.ok(target.calls.drawImage > 5, 'effect sheets draw');
});

test('enemyart handles spawn, live, moving, attack, death and pickup paths after the split', () => {
  let nowMs = 1000;
  const IB = {
    Draw: { clamp: (v, a, b) => Math.max(a, Math.min(b, v)), ell() {}, easeOut: (t) => t, reducedMotion: () => false },
    Tune: {}, ENEMY_SPAWN_T: 0.55,
    EnemySpritesData: {
      rat: { sheet: 'rat.png', cw: 10, ch: 10, ax: 5, ay: 9, s: 1, shadowR: 12, targetH: 50, hover: 4,
        anims: { idle: { start: 0, n: 2, fps: 8 }, move: { start: 2, n: 2, fps: 8 }, attack: { start: 4, n: 2, fps: 8 }, death: { start: 6, n: 2, fps: 8 } } }
    }
  };
  const sandbox = {
    window: { IB }, IB, Image: makeFakeImage(64, 64),
    performance: { now: () => nowMs }, Math, Object, String, Array, console
  };
  vm.runInNewContext(read('js/enemyart.js') + '\nglobalThis.__EnemyArt = window.IB.EnemyArt;', sandbox);
  const E = sandbox.__EnemyArt;
  const target = makeTarget();
  const foe = { art: 'rat', x: 100, y: 100, hp: 20, maxHp: 30, spawnT: 0, state: 'idle', stateT: 0, moving: false, walkT: 0, seed: 1, faceX: 1, flashT: 0 };
  E.drawEnemy(target, foe, 0);
  assert.ok(target.calls.drawImage > 0, 'spawn draws a sheet');
  E.drawEnemy(target, Object.assign({}, foe, { spawnT: 1 }), 0);
  E.drawEnemy(target, Object.assign({}, foe, { spawnT: 1, state: 'wind', stateT: 0.2 }), 0);
  E.drawEnemy(target, Object.assign({}, foe, { spawnT: 1, state: 'recover', stateT: 0.03 }), 0);
  E.drawEnemy(target, Object.assign({}, foe, { spawnT: 1, moving: true, walkT: 0.4, flashT: 0.1 }), 0);
  IB.Draw.reducedMotion = () => true;
  E.drawEnemy(target, Object.assign({}, foe, { spawnT: 0.1 }), 0);
  IB.Draw.reducedMotion = () => false;
  assert.equal(E.state().total, 1);
  assert.equal(E.state().loaded.length, 1);
  E.death(foe);
  assert.equal(E.state().deaths, 1);
  nowMs = 1200;
  E.drawDeaths(target);
  assert.equal(E.state().deaths, 1);
  nowMs = 3000;
  E.drawDeaths(target);
  assert.equal(E.state().deaths, 0, 'death clears after its animation');
  E.drawPickup(target, { x: 50, y: 50, seed: 2, t: 0.5, life: 2 }, 1.2);
  assert.ok(target.calls.fill > 0, 'pickup draws'); 
});
