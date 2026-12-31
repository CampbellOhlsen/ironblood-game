/**
 * @file IRONBLOOD - arena spawn entrance F2 "THE TWIN CROWNS".
 * Code-drawn 8 px grid pixels: two opposite crowns draw on the floor, sixteen
 * sparks orbit them, both rings flash, a thick pixel bolt strikes the centre,
 * the live class sprite lands in a 4-frame squash, then the crown bursts into
 * expanding rings. The live backdrop, HUD, CRT overlay and fringe stay live.
 * Publishes IB.ArenaEntrance.
 */
(function () {
  'use strict';
  var IB = window.IB = window.IB || {};
  var G = 8, W = 1280, H = 720, FPS = 30, FRAMES = 40, STRIKE = 16;
  var DURATION = FRAMES / FPS;
  var SPAWN = { x: 640, y: 552 };
  var CROWN_CY = 556;
  var COLORS = {
    storm: '#f2c94c', stormDim: '#c9962f', pale: '#fff6c8', ember: '#e8612e',
    panel: 'rgba(12,8,8,0.92)', gold: '#d9c49b', bone: '#efe2c6',
    dust: ['#c7b98a', '#7a6a4e', '#9a8a66']
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function snap(v) { return Math.round(v / G) * G; }
  function rnd(seed) {
    var a = seed | 0;
    return function () {
      a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ---- rings and ticks on the 8 px grid ---- */
  function makeRing(rx, ry, thick) {
    var cells = [];
    var i0 = Math.floor((SPAWN.x - rx) / G) - 1, i1 = Math.ceil((SPAWN.x + rx) / G) + 1;
    var j0 = Math.floor((CROWN_CY - ry) / G) - 1, j1 = Math.ceil((CROWN_CY + ry) / G) + 1;
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var dx = i * G - SPAWN.x, dy = j * G - CROWN_CY;
      var rn = Math.sqrt((dx / rx) * (dx / rx) + (dy / ry) * (dy / ry));
      if (Math.abs(rn - 1) * rx > thick) continue;
      var ang = Math.atan2(dy / ry, dx / rx);
      if (ang < 0) ang += Math.PI * 2;
      cells.push({ i: i, j: j, ang: ang / (Math.PI * 2) });
    }
    return cells;
  }
  function makeTicks(n, rx, ry) {
    var out = [];
    for (var k = 0; k < n; k++) {
      var a = k * Math.PI * 2 / n;
      out.push({
        i: Math.round((SPAWN.x + Math.cos(a) * rx) / G),
        j: Math.round((CROWN_CY + Math.sin(a) * ry) / G),
        key: k / n
      });
    }
    return out;
  }
  function ringPart(c, cells, drawK, color, alpha, reverse, hotColor, hotW) {
    var w = hotW == null ? 0.06 : hotW;
    c.save();
    for (var n = 0; n < cells.length; n++) {
      var cell = cells[n];
      var k = reverse ? 1 - cell.ang : cell.ang;
      if (k > drawK) continue;
      var hot = k > drawK - w;
      c.globalAlpha = clamp(alpha * (hot ? 1 : 0.82), 0, 1);
      c.fillStyle = hot ? (hotColor || COLORS.pale) : color;
      c.fillRect(cell.i * G, cell.j * G, G, G);
    }
    c.restore();
  }

  /* ---- jagged bolt path (same seeded path as the approved mockup) ---- */
  function boltPushCell(cells, seen, i, j) {
    var key = i + ',' + j;
    if (seen.has(key)) return;
    seen.add(key);
    cells.push([i, j]);
  }
  function boltStepDown(r, ci, cj, ni, nj) {
    if (cj === nj) return false;
    if (ci === ni) return true;
    if (Math.abs(ci - ni) <= Math.abs(nj - cj)) return true;
    return r() < 0.4;
  }
  function boltWalk(r, cells, seen, ci, cj, ni, nj) {
    var guard = 0;
    while ((cj !== nj || ci !== ni) && guard++ < 200) {
      if (boltStepDown(r, ci, cj, ni, nj)) cj += Math.sign(nj - cj);
      else ci += Math.sign(ni - ci);
      boltPushCell(cells, seen, ci, cj);
    }
    return [ci, cj];
  }
  function boltJit(r, jag, k) { return Math.round((r() - 0.5) * 2 * jag * (1 - k * 0.35)); }
  function boltStep(r, ctx, s) {
    var k = s / ctx.nSteps;
    var target = Math.round(lerp(ctx.i0, ctx.i1, k));
    var ni = target + boltJit(r, ctx.jag, k);
    var nj = Math.round(lerp(ctx.j0, ctx.j1, k));
    if (s === ctx.nSteps) { ni = ctx.i1; nj = ctx.j1; }
    return boltWalk(r, ctx.cells, ctx.seen, ctx.ci, ctx.cj, ni, nj);
  }
  function branchStart(r, cells) { return cells[Math.floor(cells.length * (0.35 + r() * 0.35))]; }
  function branchDir(r) { return r() < 0.5 ? -1 : 1; }
  function branchLength(r, base) { return base + Math.floor(r() * 3); }
  function branchExtra(r, chance) { return r() < chance ? 1 : 0; }
  function makeBranch(r, cells, baseLen) {
    var start = branchStart(r, cells);
    var dir = branchDir(r);
    var len = branchLength(r, baseLen);
    var bi = start[0], bj = start[1];
    var bc = [[bi, bj]];
    for (var l = 0; l < len; l++) {
      bj += 1 + branchExtra(r, 0.4);
      bi += dir * (1 + branchExtra(r, 0.28));
      bc.push([bi, bj]);
    }
    return bc;
  }
  function boltPath(x0, y0, x1, y1, seed, opts) {
    opts = opts || {};
    var jag = opts.jag == null ? 3 : opts.jag;
    var step = opts.step == null ? 4 : opts.step;
    var r = rnd(seed);
    var i0 = Math.round(x0 / G), j0 = Math.round(y0 / G), i1 = Math.round(x1 / G), j1 = Math.round(y1 / G);
    var cells = [], seen = new Set();
    boltPushCell(cells, seen, i0, j0);
    var nSteps = Math.max(1, Math.round((j1 - j0) / step));
    var ctx = { i0: i0, j0: j0, i1: i1, j1: j1, jag: jag, nSteps: nSteps, cells: cells, seen: seen, ci: i0, cj: j0 };
    for (var s = 1; s <= nSteps; s++) {
      var pos = boltStep(r, ctx, s);
      ctx.ci = pos[0]; ctx.cj = pos[1];
    }
    var branches = [];
    var nb = opts.branches == null ? 1 : opts.branches;
    var baseLen = opts.branchLen || 4;
    for (var b = 0; b < nb; b++) branches.push(makeBranch(r, cells, baseLen));
    return { cells: cells, branches: branches };
  }
  function fatten(cells) {
    var s = new Set();
    for (var n = 0; n < cells.length; n++) {
      var i = cells[n][0], j = cells[n][1];
      s.add(i + ',' + j);
      s.add((i + 1) + ',' + j);
    }
    var out = [];
    s.forEach(function (key) { var p = key.split(','); out.push([Number(p[0]), Number(p[1])]); });
    return out;
  }
  function fattenPath(p) { return { cells: fatten(p.cells), branches: p.branches }; }
  function expandCells(cells, n) {
    var set = new Set(cells.map(function (c) { return c[0] + ',' + c[1]; }));
    for (var k = 0; k < n; k++) {
      var add = [];
      set.forEach(function (key) {
        var p = key.split(','), i = Number(p[0]), j = Number(p[1]);
        for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
          var kk = (i + a) + ',' + (j + b);
          if (!set.has(kk)) add.push(kk);
        }
      });
      for (var m = 0; m < add.length; m++) set.add(add[m]);
    }
    var out = [];
    set.forEach(function (key) { var p = key.split(','); out.push([Number(p[0]), Number(p[1])]); });
    return out;
  }

  var outer = makeRing(130, 45, G);
  var inner = makeRing(84, 29, G);
  var ticks = makeTicks(12, 168, 58);
  var mainPath = fattenPath(boltPath(640, -8, 640, SPAWN.y - 36, 1011, { jag: 3, step: 4, branches: 2 }));
  var after1Path = boltPath(646, -8, 640, SPAWN.y - 30, 517, { jag: 2, step: 4, branches: 1 });
  var after2Path = boltPath(632, -8, 640, SPAWN.y - 30, 314, { jag: 2, step: 4, branches: 0 });
  var mainData = {
    branches: mainPath.branches.map(function (b) { return { glow: expandCells(b, 2), core: b }; }),
    outer: expandCells(mainPath.cells, 3), mid: expandCells(mainPath.cells, 2), core: mainPath.cells
  };
  var after1Data = {
    branches: after1Path.branches.map(function (b) { return { glow: expandCells(b, 1), core: b }; }),
    outer: expandCells(after1Path.cells, 2), mid: expandCells(after1Path.cells, 1), core: after1Path.cells
  };
  var after2Data = { branches: [], outer: null, mid: null, core: after2Path.cells };

  /* ---- pixel drawing primitives ---- */
  function fillCells(c, cells, color, alpha) {
    if (!cells) return;
    c.save();
    c.globalAlpha = clamp(alpha == null ? 1 : alpha, 0, 1);
    c.fillStyle = color;
    for (var n = 0; n < cells.length; n++) c.fillRect(cells[n][0] * G, cells[n][1] * G, G, G);
    c.restore();
  }
  function drawBoltBranches(c, data, alpha) {
    for (var n = 0; n < data.branches.length; n++) {
      var b = data.branches[n];
      if (b.glow) fillCells(c, b.glow, COLORS.stormDim, alpha * 0.9);
      if (b.core) fillCells(c, b.core, COLORS.pale, alpha);
    }
  }
  function drawBoltMain(c, data, alpha) {
    if (data.outer) fillCells(c, data.outer, COLORS.stormDim, alpha * 0.55);
    if (data.mid) fillCells(c, data.mid, COLORS.storm, alpha);
    if (data.core) fillCells(c, data.core, COLORS.pale, alpha);
  }
  function drawBoltData(c, data, alpha) {
    c.save();
    drawBoltBranches(c, data, alpha);
    drawBoltMain(c, data, alpha);
    c.restore();
  }
  function glowSkip(i, j, d) {
    if (d > 0.35 && ((i + j) & 1)) return true;
    if (d > 0.78 && ((i + 2 * j) % 3) !== 0) return true;
    return false;
  }
  function glowCellAlpha(i, j, sx, sy, rx, ry, maxA) {
    var dx = (i * G - sx) / rx, dy = (j * G - sy) / ry;
    var d2 = dx * dx + dy * dy;
    if (d2 > 1) return 0;
    var d = Math.sqrt(d2);
    var a = Math.round(maxA * (1 - d * 0.85) * 6) / 6;
    if (a <= 0.02) return 0;
    if (glowSkip(i, j, d)) return 0;
    return a;
  }
  function pixelGlow(c, cx, cy, rx, ry, color, maxA) {
    if (maxA <= 0.01) return;
    var sx = snap(cx), sy = snap(cy);
    var i0 = Math.floor((sx - rx) / G), i1 = Math.ceil((sx + rx) / G);
    var j0 = Math.floor((sy - ry) / G), j1 = Math.ceil((sy + ry) / G);
    c.save(); c.fillStyle = color;
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var a = glowCellAlpha(i, j, sx, sy, rx, ry, maxA);
      if (a <= 0) continue;
      c.globalAlpha = clamp(a, 0, 1);
      c.fillRect(i * G, j * G, G, G);
    }
    c.restore();
  }
  function pixelRing(c, cx, cy, rx, ry, color, thick, alpha) {
    if (rx <= 4 || alpha <= 0.01) return;
    var sx = snap(cx), sy = snap(cy);
    c.save(); c.globalAlpha = clamp(alpha, 0, 1); c.fillStyle = color;
    var i0 = Math.floor((sx - rx) / G) - 1, i1 = Math.ceil((sx + rx) / G) + 1;
    var j0 = Math.floor((sy - ry) / G) - 1, j1 = Math.ceil((sy + ry) / G) + 1;
    var t = thick || G;
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var dx = i * G - sx, dy = j * G - sy;
      var rn = Math.sqrt((dx / rx) * (dx / rx) + (dy / ry) * (dy / ry));
      var dist = Math.abs(rn - 1) * rx;
      if (dist > t) continue;
      if (dist > t * 0.55 && ((i + j) & 1)) continue;
      c.fillRect(i * G, j * G, G, G);
    }
    c.restore();
  }
  function drawFlash(c, a) {
    if (a <= 0.01) return;
    c.save();
    c.fillStyle = COLORS.pale; c.globalAlpha = clamp(a, 0, 1); c.fillRect(0, 0, W, H);
    c.globalAlpha = clamp(a * 0.7, 0, 1);
    var S = 24;
    for (var j = 0; j < H; j += S) for (var i = 0; i < W; i += S) if (((i / S + j / S) & 1) === 0) c.fillRect(i, j, S, S);
    c.restore();
  }
  function drawShadow(c, x, y, w, alpha) {
    c.save();
    c.fillStyle = 'rgba(8,4,3,' + (alpha == null ? 0.42 : alpha) + ')';
    var h = Math.round(w * 0.30);
    c.fillRect(x - w + 8, y + 2, w * 2 - 16, h);
    c.fillRect(x - w, y + 8, w * 2, h - 8);
    c.restore();
  }
  function drawDim(c, a) {
    if (a <= 0.01) return;
    c.save();
    c.fillStyle = 'rgba(6,5,14,' + clamp(a, 0, 0.85) + ')';
    c.fillRect(0, 0, W, H);
    c.restore();
  }
  function drawSparks(c, list, S) {
    S = S || 4;
    for (var n = 0; n < list.length; n++) {
      var p = list[n];
      if (p.age < 0 || p.age >= p.life) continue;
      var k = p.age / p.life;
      c.save();
      c.globalAlpha = clamp((1 - k) * (p.a0 || 1), 0, 1);
      c.fillStyle = p.tone;
      var s = p.size || 4;
      c.fillRect(Math.round(p.x / S) * S, Math.round(p.y / S) * S, s, s);
      c.restore();
    }
  }
  function sparksAt(x, y, age, seed, count, speed, spread) {
    var r = rnd(seed), out = [];
    var tones = [COLORS.storm, COLORS.pale, COLORS.ember, COLORS.stormDim];
    for (var i = 0; i < count; i++) {
      var a = r() * Math.PI * 2, sp = (speed || 4) * (0.45 + r());
      out.push({
        x: x + Math.cos(a) * 10, y: y - 18 - r() * (spread || 70),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.62 - 1.0 - r() * 2.0,
        life: 13 + Math.floor(r() * 10), age: age + Math.floor(r() * 2),
        size: r() < 0.35 ? 8 : 4, tone: tones[Math.floor(r() * tones.length)]
      });
    }
    return out;
  }
  function dustAt(x, y, age, seed, count, speed) {
    var r = rnd(seed), out = [];
    var tones = COLORS.dust;
    for (var i = 0; i < count; i++) {
      var a = r() * Math.PI * 2;
      out.push({
        x: x + Math.cos(a) * 26, y: y + Math.sin(a) * 8,
        vx: Math.cos(a) * (1.2 + r() * (speed || 1.8)) * 0.5, vy: -0.2 - r() * 0.5,
        life: 15, age: age, size: (r() < 0.5 ? 8 : 4) * (0.8 + r() * 0.5),
        tone: tones[Math.floor(r() * tones.length)]
      });
    }
    return out;
  }
  function stepDust(list) { for (var n = 0; n < list.length; n++) { list[n].x += list[n].vx; list[n].y += list[n].vy; list[n].age++; } }
  function drawDust(c, list) {
    for (var n = 0; n < list.length; n++) {
      var p = list[n];
      if (p.age < 0 || p.age >= p.life) continue;
      var k = p.age / p.life;
      c.save();
      c.globalAlpha = clamp((1 - k) * 0.55, 0, 1);
      c.fillStyle = p.tone;
      var s = Math.max(4, Math.round((p.size || 4) / 4) * 4);
      c.fillRect(Math.round(p.x / 4) * 4, Math.round(p.y / 4) * 4, s, s);
      c.restore();
    }
  }

  /* ---- timeline helpers ---- */
  function frameAt(elapsed) {
    var n = Math.floor((Number(elapsed) || 0) * FPS);
    return clamp(n, 0, FRAMES - 1);
  }
  function ringFlashAlpha(f) {
    if (f === 13) return 0.85;
    if (f === 14) return 0.4;
    return 0;
  }
  function flashAlpha(f) {
    if (f === STRIKE) return 0.66;
    if (f === STRIKE + 1) return 0.32;
    if (f === STRIKE + 2) return 0.13;
    return 0;
  }
  function dimAt(f) { return f < STRIKE ? 0.14 + 0.016 * f : Math.max(0, 0.4 * (1 - (f - STRIKE) / 12)); }
  function glowMaxAt(f) { return f < STRIKE ? 0.1 + 0.02 * f : Math.max(0, 0.6 * (1 - (f - STRIKE) / 20)); }
  function burstActive(f) { return f >= STRIKE && f <= STRIKE + 18; }
  function burstInfo(f) {
    var age = clamp(f - STRIKE, 0, 18);
    var k = age / 18;
    var rx = 130 + easeOut(k) * 210;
    return {
      active: burstActive(f), k: k, rx1: rx, rx2: rx * 0.66, rx3: rx * 0.4,
      alpha1: (1 - k) * 0.9, alpha2: (1 - k) * 0.55, alpha3: (1 - k) * 0.4, show3: k < 0.6
    };
  }
  function plateAlpha(f, inF) {
    var start = inF == null ? 3 : inF;
    return clamp((f - start) / 6, 0, 1) * clamp((FRAMES - 2 - f) / 7, 0, 1);
  }
  function landingScale(age) {
    var k = clamp(age / 4, 0, 1);
    var e = easeOut(k);
    return { sx: lerp(1.16, 1, e), sy: lerp(0.82, 1, e) };
  }
  function isNewArena(lastArena, arena) { return lastArena !== arena; }

  /* ---- frame layers ---- */
  function drawCrownBase(c, f) {
    var drawK = clamp(f / 13, 0, 1);
    var fade = f < STRIKE ? 1 : clamp(1 - (f - STRIKE) / 16, 0, 1);
    ringPart(c, outer, drawK, COLORS.storm, 0.85 * fade);
    ringPart(c, inner, drawK, COLORS.storm, 0.8 * fade, true, COLORS.pale, 0.07);
  }
  function drawRingFlash(c, f) {
    if (f !== 13 && f !== 14) return;
    var alpha = f === 13 ? 0.85 : 0.4;
    ringPart(c, outer, 1, COLORS.pale, alpha, false, COLORS.pale, 1);
    ringPart(c, inner, 1, COLORS.pale, alpha, false, COLORS.pale, 1);
  }
  function drawTicks(c, f) {
    var drawK = clamp(f / 13, 0, 1);
    var fade = f < STRIKE ? 1 : clamp(1 - (f - STRIKE) / 16, 0, 1);
    c.save();
    for (var n = 0; n < ticks.length; n++) {
      var t = ticks[n];
      if (t.key > drawK) continue;
      c.globalAlpha = 0.9 * fade;
      c.fillStyle = t.key > drawK - 0.09 ? COLORS.pale : COLORS.stormDim;
      c.fillRect(t.i * G, t.j * G, G, G);
      c.fillRect(t.i * G, (t.j - 1) * G, G, G);
    }
    c.restore();
  }
  function drawSweepHeads(c, f) {
    if (f >= STRIKE) return;
    var a = clamp(f / 13, 0, 1) * Math.PI * 2, b = -a;
    c.fillStyle = COLORS.pale;
    c.fillRect(snap(SPAWN.x + Math.cos(a) * 130), snap(CROWN_CY + Math.sin(a) * 45), G, G);
    c.fillRect(snap(SPAWN.x + Math.cos(a) * 130), snap(CROWN_CY + Math.sin(a) * 45) - G, G, G);
    c.fillStyle = COLORS.storm;
    c.fillRect(snap(SPAWN.x + Math.cos(b) * 84), snap(CROWN_CY + Math.sin(b) * 29), G, G);
  }
  function drawOrbitSparks(c, f) {
    if (f < 3 || f >= STRIKE + 6) return;
    var age = f - STRIKE;
    var k2 = f < STRIKE ? 1 : clamp(1 - age / 6, 0, 1);
    for (var k = 0; k < 16; k++) {
      var a = -f * 0.13 + k / 16 * Math.PI * 2;
      var yy = CROWN_CY + Math.sin(a) * 37;
      c.save();
      c.globalAlpha = k2 * (0.9 - (k % 3) * 0.2);
      c.fillStyle = k % 2 ? COLORS.pale : COLORS.storm;
      c.fillRect(snap(SPAWN.x + Math.cos(a) * 107), Math.round(yy / 4) * 4, k % 4 === 0 ? G : 4, k % 4 === 0 ? G : 4);
      c.restore();
    }
  }
  function drawRisingSparks(c, f) {
    if (f < 5 || f >= STRIKE) return;
    var r = rnd(404);
    for (var i = 0; i < 18; i++) {
      var ang = r() * Math.PI * 2, rad = 0.62 + r() * 0.38;
      var born = 5 + Math.floor(r() * 9), sp = 1.6 + r() * 2.2;
      if (f < born) continue;
      var yy = CROWN_CY + Math.sin(ang) * 44 * rad - (f - born) * sp;
      c.save();
      c.globalAlpha = clamp(1 - (f - born) / 13, 0, 1) * 0.9;
      c.fillStyle = i % 2 ? COLORS.storm : COLORS.pale;
      var w = r() < 0.35 ? G : 4, h = r() < 0.35 ? G : 4;
      c.fillRect(snap(SPAWN.x + Math.cos(ang) * 130 * rad), Math.round(yy / 4) * 4, w, h);
      c.restore();
    }
  }
  function drawBurstRings(c, age) {
    if (age < 0 || age > 18) return;
    var k = age / 18, rx = 130 + easeOut(k) * 210;
    pixelRing(c, SPAWN.x, CROWN_CY, rx, rx * 0.34, COLORS.storm, G, (1 - k) * 0.9);
    pixelRing(c, SPAWN.x, CROWN_CY, rx * 0.66, rx * 0.66 * 0.34, COLORS.pale, G, (1 - k) * 0.55);
    if (k < 0.6) pixelRing(c, SPAWN.x, CROWN_CY, rx * 0.4, rx * 0.4 * 0.34, COLORS.stormDim, G, (1 - k) * 0.4);
  }
  function drawHeroSprite(c, age, x, y, sx, sy, opts) {
    var cls = opts.classId || 'bjorn';
    var sp = IB.Sprites;
    if (sp && typeof sp.drawArenaEntrancePlayer === 'function') {
      if (sp.drawArenaEntrancePlayer(c, cls, age % 6, x, y, sx, sy)) return;
    }
    drawFallbackPlayer(c, cls, age, x, y, sx, sy, opts);
  }
  function drawFallbackPlayer(c, cls, age, x, y, sx, sy, opts) {
    if (!IB.Art || typeof IB.Art.drawPlayer !== 'function') return;
    var p = opts.player || { x: x, y: y, faceX: 1, faceAng: 0, slot: 0 };
    p.classId = cls;
    c.save();
    c.translate(x, y);
    c.scale(sx, sy);
    c.translate(-x, -y);
    IB.Art.drawPlayer(c, p, age / 8, { showLabel: false });
    c.restore();
  }
  function drawHeroLanding(c, f, age, opts) {
    if (f < STRIKE) return;
    var sc = landingScale(age);
    if (age <= 2) pixelGlow(c, SPAWN.x, SPAWN.y - 92, 96, 132, COLORS.pale, age === 0 ? 0.5 : 0.24);
    drawShadow(c, SPAWN.x, SPAWN.y, 66, 0.44);
    drawHeroSprite(c, age, SPAWN.x, SPAWN.y, sc.sx, sc.sy, opts);
  }
  function drawBoltFrame(c, f) {
    if (f === STRIKE) drawBoltData(c, mainData, 1);
    else if (f === STRIKE + 1) drawBoltData(c, after1Data, 0.55);
    else if (f === STRIKE + 2) drawBoltData(c, after2Data, 0.28);
  }
  function drawBurstFx(c, age) {
    if (age < 0 || age > 20) return;
    drawSparks(c, sparksAt(SPAWN.x, SPAWN.y, age, 733, 30, 5, 76), 4);
    var dust = dustAt(SPAWN.x, SPAWN.y + 4, age, 31, 10, 2.2);
    stepDust(dust);
    drawDust(c, dust);
  }
  function drawArenaPlate(c, f, opts) {
    var alpha = plateAlpha(f, STRIKE + 3);
    if (alpha <= 0.01) return;
    var name = opts.arenaName || 'THE ASHEN PIT';
    var num = (opts.arenaId || 0) + 1;
    var cy = 650;
    c.save();
    c.globalAlpha = clamp(alpha, 0, 1);
    c.fillStyle = COLORS.panel; c.fillRect(490, cy - 34, 300, 62);
    c.strokeStyle = COLORS.gold; c.lineWidth = 2; c.strokeRect(491, cy - 33, 298, 60);
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillStyle = COLORS.gold; c.font = '15px VT323';
    c.fillText('NEW ARENA', 640, cy - 12);
    c.fillStyle = COLORS.bone; c.font = '30px VT323';
    c.fillText('ARENA ' + num + '  ·  ' + name, 640, cy + 18);
    c.restore();
  }

  /** Draw one entrance frame over the already-drawn live arena backdrop. */
  function draw(c, opts) {
    opts = opts || {};
    var f = clamp(opts.frame | 0, 0, FRAMES - 1);
    var age = f - STRIKE;
    c.save();
    drawDim(c, dimAt(f));
    pixelGlow(c, SPAWN.x, CROWN_CY, 200, 68, COLORS.storm, glowMaxAt(f));
    drawShadow(c, SPAWN.x, SPAWN.y, 66, f < STRIKE ? 0.18 + 0.015 * f : 0.44);
    drawCrownBase(c, f);
    drawRingFlash(c, f);
    drawTicks(c, f);
    drawSweepHeads(c, f);
    drawOrbitSparks(c, f);
    drawRisingSparks(c, f);
    drawBurstRings(c, age);
    drawFlash(c, flashAlpha(f));
    drawHeroLanding(c, f, age, opts);
    drawBoltFrame(c, f);
    drawBurstFx(c, age);
    drawArenaPlate(c, f, opts);
    c.restore();
  }

  IB.ArenaEntrance = {
    FRAMES: FRAMES, FPS: FPS, DURATION: DURATION, STRIKE: STRIKE, G: G,
    SPAWN: SPAWN, CROWN_CY: CROWN_CY, COLORS: COLORS,
    outer: outer, inner: inner, ticks: ticks,
    mainPath: mainPath, after1Path: after1Path, after2Path: after2Path,
    frameAt: frameAt, ringFlashAlpha: ringFlashAlpha, flashAlpha: flashAlpha,
    dimAt: dimAt, glowMaxAt: glowMaxAt, burstActive: burstActive, burstInfo: burstInfo,
    plateAlpha: plateAlpha, landingScale: landingScale, isNewArena: isNewArena,
    draw: draw
  };
})();
