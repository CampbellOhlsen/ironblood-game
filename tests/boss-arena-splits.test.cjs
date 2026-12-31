'use strict';

// Tests for the round-2 splits of js/bossart.js and js/arenaart.js.
// The mock canvas records every 2D call so a split that changes drawing
// order, colours, coordinates or RNG order fails the golden hash.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function makeCtx() {
  const log = [];
  const grad = () => ({ addColorStop: (...a) => log.push(['grad.addColorStop', ...a]) });
  const target = {};
  const ctx = new Proxy(target, {
    get(t, p) {
      if (p === 'createLinearGradient' || p === 'createRadialGradient') {
        return (...a) => { log.push([p, ...a]); return grad(); };
      }
      if (p === 'canvas') return { width: 1280, height: 720 };
      if (p in t) return t[p];
      return (...a) => { log.push([p, ...a]); };
    },
    set(t, p, v) { t[p] = v; log.push(['set', p, v]); return true; }
  });
  return { ctx, log };
}

function baseDraw() {
  const W = 1280, H = 720, TAU = Math.PI * 2, GYS = .62;
  const ARENA = { cx: 640, cy: 410, rx: 470, ry: 250 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rgba = (c) => c;
  const tone = (c) => c;
  const line = (c, x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  const ell = (c, x, y, rx, ry, fill, stroke, sw, rot) => {
    c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = sw || 1; c.stroke(); }
  };
  const lgrad = (c, x1, y1, x2, y2, c1) => {
    const g = c.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, c1); g.addColorStop(1, c1); return g;
  };
  const rgrad = (c, x, y, r1, r2, c1) => {
    const g = c.createRadialGradient(x, y, r1, x, y, r2);
    g.addColorStop(0, c1); g.addColorStop(1, c1); return g;
  };
  const steel = (c) => {
    const g = c.createLinearGradient(0, 0, 0, 1);
    g.addColorStop(0, '#444'); g.addColorStop(1, '#111'); return g;
  };
  const rivet = (c, x, y) => { c.beginPath(); c.arc(x, y, 1, 0, TAU); c.fill(); };
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  return { W, H, TAU, GYS, ARENA, OUT: '#000', clamp, lerp, rgba, tone, ell, line, lgrad, rgrad, steel, rivet, mulberry32 };
}

function loadModule(rel) {
  const { ctx, log } = makeCtx();
  const IB = {
    Draw: baseDraw(),
    ENV: {
      ice: [{ x: 500, y: 400, rx: 50, ry: 25 }],
      vents: [{ x: 400, y: 400 }],
      fissures: [[[100, 100], [400, 300]]],
      stormstones: [{ x: 300, y: 300 }, { x: 900, y: 500 }]
    }
  };
  const builds = [];
  const document = {
    createElement() {
      const c2 = makeCtx();
      builds.push(c2);
      return { width: 0, height: 0, getContext: () => c2.ctx };
    }
  };
  const sandbox = { window: { IB }, IB, document, Math };
  vm.createContext(sandbox);
  vm.runInContext(read(rel), sandbox, { filename: rel });
  return { IB, ctx, log, builds };
}

function fnv(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

function decisions(src) {
  const out = [];
  for (const m of src.matchAll(/^[ \t]*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm)) {
    const start = m.index;
    let i = src.indexOf('{', m.index);
    if (i < 0) continue;
    let depth = 0, end = -1, q = null, esc = false, line = false, block = false;
    for (let j = i; j < src.length; j++) {
      const c = src[j], n = src[j + 1] || '';
      if (line) { if (c === '\n') line = false; }
      else if (block) { if (c === '*' && n === '/') { block = false; j++; } }
      else if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; }
      else if (c === '/' && n === '/') { line = true; j++; }
      else if (c === '/' && n === '*') { block = true; j++; }
      else if (c === '"' || c === "'" || c === '`') q = c;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { end = j + 1; break; } }
    }
    if (end < 0) continue;
    let body = src.slice(start, end);
    body = body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    body = body.replace(/'(?:\\.|[^'\\])*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/`(?:\\.|[^`\\])*`/g, '``');
    const dec = 1 + (body.match(/\b(?:if|for|while|case|catch)\b/g) || []).length + (body.match(/&&|\|\||\?/g) || []).length;
    out.push({ name: m[1], dec });
  }
  return out;
}

test('every function in bossart.js and arenaart.js stays under 10 decisions', () => {
  for (const rel of ['js/bossart.js', 'js/arenaart.js']) {
    const fns = decisions(read(rel));
    assert.ok(fns.length > 10, rel + ' has functions');
    for (const fn of fns) assert.ok(fn.dec < 10, rel + ' ' + fn.name + ' has ' + fn.dec + ' decisions');
  }
});

test('bossart keeps the five boss exports and produces identical draw calls after the split', () => {
  const { IB, ctx, log } = loadModule('js/bossart.js');
  assert.deepEqual(Object.keys(IB.BossArt).sort(), ['eirvig', 'ironblood', 'mordred', 'ran', 'vargr']);
  const states = [
    { state: 'idle', phase: 1, faceX: 1, moveT: .5, castT: 0, breathT: 0 },
    { state: 'cast', phase: 2, faceX: -1, moveT: 1.2, castT: .15, breathT: .2, act: 'howl' },
    { state: 'cast', phase: 2, faceX: 1, castT: .25, breathT: 0, act: 'pounce' }
  ];
  for (const key of ['vargr', 'mordred', 'ran', 'eirvig', 'ironblood']) {
    for (const st of states) IB.BossArt[key](ctx, st, .8);
  }
  assert.equal(log.length, 22116, 'same number of canvas operations as before the split');
  assert.equal(fnv(JSON.stringify(log)), '2ff086c1', 'same operation order, coordinates and colours');
});

test('arenaart keeps its API and produces identical build and live draw calls after the split', () => {
  const { IB, ctx, log, builds } = loadModule('js/arenaart.js');
  assert.deepEqual(Object.keys(IB.ArenaArt).sort(), ['ARENA_FILES', 'arenaImageReady', 'arenaImgSrc', 'buildAll', 'drawBackdrop', 'drawGroundFx', 'drawWeather', 'drawWeatherGrade', 'preloadImages']);
  IB.ArenaArt.buildAll();
  assert.deepEqual(builds.map((b) => b.log.length), [2836, 8539, 2956, 2654], 'four static backdrops keep the same draw work');
  assert.equal(fnv(JSON.stringify(builds.map((b) => b.log))), 'b5748a4d', 'same RNG order and same pixels for every arena');
  const isGrad = (e) => /create(?:Radial|Linear)Gradient/.test(String(e[0]));
  let gradFirst = 0, gradSecond = 0;
  for (let arena = 1; arena <= 4; arena++) {
    const start = log.length;
    IB.ArenaArt.drawBackdrop(ctx, arena, .7);
    IB.ArenaArt.drawWeather(ctx, arena, .7, {});
    IB.ArenaArt.drawWeatherGrade(ctx, arena);
    IB.ArenaArt.drawGroundFx(ctx, arena, .7);
    gradFirst += log.slice(start).filter(isGrad).length;
  }
  /* Round 4: live radial gradients are now cached per context and shape.
     Moving glows and brightness use transforms and globalAlpha, so a first
     frame creates a few gradients (plus the four static grades) and every
     later frame creates none. This intentionally changes the live call log
     and hash from 3531 / b82df4d4; the build log stays [2836, 8539, 2956,
     2654] / b5748a4d above. */
  assert.ok(gradFirst > 0, 'first live frame builds its cached gradients');
  // Mockup pass: the live ground FX are now 4 px block art, so the live log
  // grows to 8216 calls with hash 5cafffa2; build logs above stay untouched.
  assert.equal(log.length, 8216);
  assert.equal(fnv(JSON.stringify(log)), '5cafffa2', 'live weather, grade and pixel ground FX calls');
  const start2 = log.length;
  for (let arena = 1; arena <= 4; arena++) {
    IB.ArenaArt.drawBackdrop(ctx, arena, .7);
    IB.ArenaArt.drawWeather(ctx, arena, .7, {});
    IB.ArenaArt.drawGroundFx(ctx, arena, .7);
  }
  gradSecond = log.slice(start2).filter(isGrad).length;
  assert.equal(gradSecond, 0, 'second live frame allocates no gradients');
  // The colour grade is baked once per arena by Art.build, not per frame;
  // its 5 static gradients (doom has a linear horizon plus a vignette) are
  // still allowed when the bake calls it.
  const start3 = log.length;
  for (let arena = 1; arena <= 4; arena++) IB.ArenaArt.drawWeatherGrade(ctx, arena);
  assert.equal(log.slice(start3).filter(isGrad).length, 5, 'static grades keep their one-time gradients');
});

test('arenaart live gradient cache is per context and empty on later frames', () => {
  const { IB } = loadModule('js/arenaart.js');
  IB.ArenaArt.buildAll();
  const a = makeCtx(), b = makeCtx();
  const live = (c, t) => {
    IB.ArenaArt.drawBackdrop(c, 4, t);
    IB.ArenaArt.drawWeather(c, 4, t, {});
    IB.ArenaArt.drawGroundFx(c, 4, t);
  };
  live(a.ctx, 1.3); live(b.ctx, 1.3);
  const countGrad = (l) => l.filter((e) => /create(?:Radial|Linear)Gradient/.test(String(e[0]))).length;
  assert.ok(countGrad(a.log) > 0 && countGrad(b.log) > 0, 'each context builds its own cached gradients');
  const am = a.log.length, bm = b.log.length;
  live(a.ctx, 1.5); live(b.ctx, 1.5);
  assert.equal(countGrad(a.log.slice(am)), 0, 'context A reuses its gradients');
  assert.equal(countGrad(b.log.slice(bm)), 0, 'context B reuses its gradients');
});
