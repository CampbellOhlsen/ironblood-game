'use strict';

// Behaviour and complexity checks for the split drawing helpers in js/art.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const artSrc = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const markersSrc = fs.readFileSync(path.join(root, 'js/markers.js'), 'utf8');

function stripForDecisions(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      i++;
      while (i < src.length) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === q) { i++; break; }
        i++;
      }
      out += '""';
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function findFunctions(src) {
  const re = /^[ \t]*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm;
  const found = [];
  let m;
  while ((m = re.exec(src))) {
    const open = src.indexOf('{', m.index + m[0].length - 1);
    if (open < 0) continue;
    let depth = 0, end = -1, q = null, esc = false, line = false, block = false;
    for (let j = open; j < src.length; j++) {
      const c = src[j], n = src[j + 1];
      if (line) { if (c === '\n') line = false; continue; }
      if (block) { if (c === '*' && n === '/') { block = false; j++; } continue; }
      if (q) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === q) q = null;
        continue;
      }
      if (c === '/' && n === '/') { line = true; j++; continue; }
      if (c === '/' && n === '*') { block = true; j++; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { end = j + 1; break; } }
    }
    if (end < 0) continue;
    const body = stripForDecisions(src.slice(m.index, end));
    const decisions = 1 +
      (body.match(/\b(?:if|for|while|case|catch)\b/g) || []).length +
      (body.match(/&&|\|\||\?/g) || []).length;
    found.push({ name: m[1], decisions });
  }
  return found;
}

function makeStats() {
  return { calls: 0, methods: Object.create(null), colors: 0, bad: [] };
}

function makeCtx(stats) {
  const target = {};
  const grad = { addColorStop() { stats.colors++; } };
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      return function (...args) {
        stats.calls++;
        stats.methods[prop] = (stats.methods[prop] || 0) + 1;
        for (const a of args) {
          if (typeof a === 'number' && !Number.isFinite(a)) stats.bad.push(String(prop) + ':' + a);
        }
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return grad;
        if (prop === 'getImageData') return { data: new Uint8ClampedArray(4) };
        if (prop === 'measureText') return { width: 10 };
        return undefined;
      };
    },
    set(t, prop, value) {
      t[prop] = value;
      if (typeof value === 'number' && !Number.isFinite(value)) stats.bad.push('set:' + String(prop) + ':' + value);
      return true;
    }
  });
}

function loadArt() {
  const stats = makeStats();
  function makeCanvas() {
    return { width: 0, height: 0, getContext() { return makeCtx(stats); } };
  }
  const window = {
    matchMedia() { return { matches: false }; }
  };
  const sandbox = {
    window,
    document: { createElement: makeCanvas },
    console,
    Math,
    isFinite,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    WeakMap,
    Uint8ClampedArray,
    setTimeout,
    clearTimeout
  };
  vm.createContext(sandbox);
  vm.runInNewContext(artSrc, sandbox);
  vm.runInNewContext(markersSrc, sandbox);
  const IB = sandbox.window.IB;
  IB.BossFx = {
    ready() { return false; },
    draw() {},
    drawTelegraphUnder() {},
    drawTelegraphOver() {},
    drawProjectile() { return false; },
    drawProjectileShadow() {},
    prewarm() {}
  };
  return { IB, stats, ctx: makeCtx(stats) };
}

function boss(over) {
  return Object.assign({
    x: 640, y: 460, key: 'skarn', state: 'idle', phase: 1, act: null, castT: 0, castDur: 1,
    recover: 1, timer: 0, moveT: 0, faceX: 1, breathT: 0, breathDir: 0, breathHalf: .36,
    breathLen: 440, breathPal: ['150,255,90', '255,225,120', '255,250,220'],
    breathCore: ['255,250,210', '255,200,90'], introT: 0, dieT: 0, flashT: 0, flashR: 124,
    flashY: -84, top: 166, radius: 70, aura: '#ff7a33', color: '#e0a84a', shadowR: 70,
    moveSpeed: 0
  }, over || {});
}

function player(weapon, over) {
  return Object.assign({
    x: 640, y: 460, weapon: { id: weapon }, faceX: 1, faceAng: 0, walkT: .3, moving: false,
    dead: false, blocking: false, dashT: 0, hurtInvuln: 0, deathT: 0, isLocal: true,
    name: 'RUNE', color: '#e0a84a', aimAngle: .5, charging: false, attack: null,
    chargeT: 0, chargeReadyT: 0, chargeReadyFlashAt: -1, chargeHoldT: 0, blockT: .2, blockHitT: 0
  }, over || {});
}

test('every function in js/art.js and js/markers.js is under 10 decisions by the Part A heuristic', () => {
  const funcs = findFunctions(artSrc + '\n' + markersSrc);
  assert.ok(funcs.length > 100, 'art/marker functions found');
  const over = funcs.filter((f) => f.decisions >= 10);
  assert.deepEqual(over, [], 'functions at 10+ decisions: ' + over.map((f) => f.name + '=' + f.decisions).join(', '));
  for (const name of ['buildBackground', 'drawWeather', 'pixBuildCircle', 'pixBuildLine', 'pixBuildCone', 'pixTick',
    'cachedPixelTemplate', 'drawTelegraph', 'weaponPose', 'chargeStateFor', 'drawPlayerAttack', 'drawPlayer',
    'skarnHammerAngle', 'drawSkarn', 'drawSyldr', 'drawFafnir', 'spawnSkarn', 'spawnMordred',
    'spawnRan', 'spawnIronblood', 'spawnHrimgrim', 'spawnNidhogg', 'drawBoss', 'drawBreath',
    'drawProjectile', 'drawParticle', 'drawBanner']) {
    const f = funcs.find((x) => x.name === name);
    assert.ok(f, name + ' stays present');
    assert.ok(f.decisions < 10, name + ' decisions ' + f.decisions);
  }
});

test('art build, backdrop weather, markers and particles draw without errors or non-finite numbers', () => {
  const { IB, stats, ctx } = loadArt();
  IB.Art.build();
  assert.ok(stats.calls > 500, 'background and grunge layers painted');
  IB.Art.drawBackdrop(ctx, 0.4, 0);
  IB.Art.drawWeather(ctx, 0.4, { arena: 0, lowHp: true, redFlash: .2, blockFlash: .3 });
  IB.Art.drawGroundFx(ctx, 0, 0.4);
  for (const shape of ['circle', 'line', 'cone']) {
    for (const style of ['foe', 'skarn', 'syldr', 'vargr', 'fafnir', 'mordred', 'ran', 'eirvig', 'ironblood', 'hrimgrim', 'nidhogg']) {
      IB.Art.drawTelegraph(ctx, {
        shape, style, x: 600, y: 420, r: 86, length: 320, width: 84, half: .42,
        dir: shape === 'line' ? { x: 1, y: 0 } : .3, delay: 1, t: .4
      });
      IB.Art.drawMarkerRim(ctx, {
        shape, style, x: 600, y: 420, r: 86, length: 320, width: 84, half: .42,
        dir: shape === 'line' ? { x: 1, y: 0 } : .3, delay: 1, t: .4
      });
    }
  }
  for (const shape of ['spark', 'ember', 'smoke', 'shard', 'dot']) {
    IB.Art.drawParticle(ctx, { shape, x: 100, y: 120, size: 4, color: '#ff8a3a', life: .2, maxLife: .4, vx: 8, vy: -4, alpha: .8, rot: .2 });
  }
  IB.Art.drawProjectile(ctx, { x: 300, y: 300, r: 12, color: '#ff8a3a', dark: '#8a2a12', age: .3, seed: 2, trail: [{ x: 290, y: 300 }, { x: 295, y: 300 }] });
  IB.Art.drawBreath(ctx, boss({ key: 'fafnir', breathT: .3 }), 0.4);
  IB.Art.drawBanner(ctx, { type: 'intro', kicker: 'NOW ENTERING', title: 'THE ASHEN PIT', sub: 'TEST', age: .3, dur: 1.2 }, 0.4);
  IB.Art.drawBanner(ctx, { type: 'title', title: 'WAVE 1', sub: 'TEST', age: .3, dur: 1.2 }, 0.4);
  assert.deepEqual(stats.bad, [], 'no NaN or Infinity reached the canvas');
  assert.ok(stats.calls > 5000, 'all marker styles and shapes painted paths');
});

test('arena 0 live frames reuse cached gradients after the first frame', () => {
  const { IB, stats, ctx } = loadArt();
  IB.Art.build();
  const grads = () => (stats.methods.createRadialGradient || 0) + (stats.methods.createLinearGradient || 0);
  const draw = (t, opts) => {
    IB.Art.drawBackdrop(ctx, t, 0);
    IB.Art.drawWeather(ctx, t, opts || { arena: 0 });
    IB.Art.drawGroundFx(ctx, 0, t);
  };
  const base = grads();
  draw(0.4);
  const afterFirst = grads();
  assert.equal(afterFirst - base, 5, 'first frame creates the torch, flame, fog and two mud gradients');
  draw(1.1);
  assert.equal(grads(), afterFirst, 'second arena 0 frame creates no gradients');
  const wash = { arena: 0, lowHp: true, redFlash: .2, blockFlash: .3 };
  draw(0.4, wash);
  const afterWash = grads();
  assert.equal(afterWash - afterFirst, 2, 'first wash frame creates the two screen washes');
  draw(1.3, wash);
  assert.equal(grads(), afterWash, 'later wash frames create no gradients');
});

test('arena 0 gradient cache clears instead of growing without bound', () => {
  const { IB, stats, ctx } = loadArt();
  const saved = IB.ENV.mud;
  const grads = () => stats.methods.createRadialGradient || 0;
  try {
    const one = (rx) => {
      IB.ENV.mud = [{ x: 400, y: 500, rx, ry: rx * .4 }];
      IB.Art.drawGroundFx(ctx, 0, .4);
    };
    for (let i = 0; i < 40; i++) one(50 + i);
    const afterFill = grads();
    one(89);
    assert.equal(grads(), afterFill, 'most recent key stays cached');
    one(50);
    assert.equal(grads(), afterFill + 1, 'old key was evicted when the cache filled');
    one(50);
    assert.equal(grads(), afterFill + 1, 'evicted key is cached again');
  } finally {
    IB.ENV.mud = saved;
  }
});

test('all split player drawing paths run for every weapon, attack phase, charge state and death', () => {
  const { IB, stats, ctx } = loadArt();
  const configs = {
    sword: { shape: 'arc', arc: .95, width: 80, range: 126 },
    spear: { shape: 'line', arc: 0, width: 46, range: 176 },
    axe: { shape: 'arc', arc: 1.15, width: 92, range: 136 },
    unarmed: { shape: 'arc', arc: .8, width: 72, range: 96 }
  };
  for (const [wid, geom] of Object.entries(configs)) {
    IB.Art.drawPlayer(ctx, player(wid), 0.4, { showLabel: true });
    for (const t of [0.05, 0.16]) {
      for (const charge of [0, 1, 2]) {
        IB.Art.drawPlayer(ctx, player(wid, {
          attack: Object.assign({ t, hitAt: .12, dur: .32, angle: .4, type: 1, charge, chargeK: .7 }, geom)
        }), 0.4, { showLabel: true });
      }
    }
    IB.Art.drawPlayer(ctx, player(wid, { blocking: true }), 0.4, { showLabel: true });
    IB.Art.drawPlayer(ctx, player(wid, { dead: true, deathT: .3 }), 0.4, { showLabel: true });
    IB.Art.drawPlayer(ctx, player(wid, {
      charging: true, chargeT: 10, chargeReadyT: .4, chargeReadyFlashAt: .2
    }), 0.42, { showLabel: true });
    IB.Art.drawPlayer(ctx, player(wid, {
      charging: true, chargeT: 10, chargeReadyT: 3.1, chargeReadyFlashAt: .2
    }), 0.42, { showLabel: true });
  }
  assert.deepEqual(stats.bad, [], 'no NaN or Infinity reached the canvas');
  assert.ok(stats.calls > 5000, 'player and attack drawing ran');
});

test('all split boss art paths run for every boss key, state and spawn theme', () => {
  const { IB, stats, ctx } = loadArt();
  const keys = ['skarn', 'syldr', 'vargr', 'fafnir', 'mordred', 'ran', 'eirvig', 'ironblood', 'hrimgrim', 'nidhogg'];
  for (const key of keys) {
    IB.Art.drawBoss(ctx, boss({ key }), 0.4);
    IB.Art.drawBoss(ctx, boss({ key, state: 'intro', introT: .4, phase: 2 }), 0.4);
    IB.Art.drawBossSpawnFx(ctx, boss({ key, state: 'intro', introT: .45 }), 0.4);
  }
  for (const key of ['skarn', 'syldr', 'fafnir']) {
    for (const state of ['idle', 'cast', 'recover', 'dash', 'dying', 'intro']) {
      for (const act of [null, 'slam', 'charge', 'rocks', 'rage', 'fan', 'meteor', 'nova', 'breath']) {
        IB.Art.drawBoss(ctx, boss({
          key, state, act, castT: .5, timer: .3, dieT: .4, introT: .5,
          phase: 2, faceX: -1, breathT: .3
        }), 0.4);
      }
    }
  }
  assert.deepEqual(stats.bad, [], 'no NaN or Infinity reached the canvas');
  assert.ok(stats.calls > 5000, 'boss, spawn and vector paths painted');
});
