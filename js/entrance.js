/**
 * @file IRONBLOOD - K set class arena spawn entrances.
 * One data-driven set of four 8 px grid entrances ported from the approved
 * concepts9 boards and K-entrance-spec:
 *   halvar -> H3 THE BLADE WHEEL, astrid -> A2 THE GOLDEN VORTEX,
 *   sigrun -> S1 THE EMBER SPIRAL, bjorn -> B1 THE DOUBLE SLAM.
 * Each entrance is 40 frames at 30 fps with STRIKE on frame 14. draw() renders
 * one entrance for every player at that player's own spawn point. The live
 * arena backdrop, DOM HUD, CRT overlay and fringe stay live.
 * Publishes IB.ArenaEntrance.
 */
(function () {
  'use strict';
  var IB = window.IB = window.IB || {};
  var G = 8, W = 1280, H = 720, FPS = 30, FRAMES = 40, STRIKE = 14;
  var DURATION = FRAMES / FPS;
  /* Approved board coordinates: the mark is at (640, 552) with floor centre
     CY 556. Every anchor is translated to the real player spawn by draw(). */
  var SPAWN = { x: 640, y: 552 };
  var CY = 556;

  var COLORS = {
    STEEL: '#a9c4dc', STEEL_D: '#5d7d9a', STEEL_L: '#eaf4ff',
    STORM: '#f2c94c', STORM_D: '#c9962f', STORM_TAIL: '#7d6424',
    PALE: '#fff6c8', PALE2: '#fff2a8', EMBER: '#e8612e',
    AMBER: '#d16a38', AMBER_D: '#8a3a1c', AMBER_L: '#ffe0b0',
    AMBER_SOFT: '#e0a070', AMBER_MID: '#b06838', AMBER_DARK: '#7a4a2a',
    FIST: '#c9655a', FIST_L: '#e8a094', FIST_D: '#8f4033', FIST_O: '#5a2a25',
    ROCK: '#7a6a4e', ROCK_L: '#b09a72', ROCK_D: '#5a4a32', ROCK_L2: '#c7b98a', ROCK_M: '#9a8a66',
    panel: 'rgba(12,8,8,0.92)', gold: '#d9c49b', bone: '#efe2c6',
    /* F2-compatible names kept for the shared HUD/plate and old helpers. */
    storm: '#f2c94c', stormDim: '#c9962f', pale: '#fff6c8', ember: '#e8612e',
    dust: ['#c7b98a', '#7a6a4e', '#9a8a66']
  };
  var PAL = {
    steel: COLORS.STEEL, steelD: COLORS.STEEL_D, steelL: COLORS.STEEL_L,
    storm: COLORS.STORM, stormDim: COLORS.STORM_D, stormTail: COLORS.STORM_TAIL,
    pale: COLORS.PALE, pale2: COLORS.PALE2, ember: COLORS.EMBER,
    amber: COLORS.AMBER, amberD: COLORS.AMBER_D, amberL: COLORS.AMBER_L,
    fist: COLORS.FIST, fistL: COLORS.FIST_L, fistD: COLORS.FIST_D, fistO: COLORS.FIST_O,
    rock: COLORS.ROCK, rockL: COLORS.ROCK_L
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

  /* ---- shared drawers from the approved renderer ---- */
  function px(c, x, y, size, color, alpha) {
    c.save();
    c.globalAlpha = clamp(alpha == null ? 1 : alpha, 0, 1);
    c.fillStyle = color;
    c.fillRect(Math.round(x / 4) * 4, Math.round(y / 4) * 4, size || 4, size || 4);
    c.restore();
  }
  function streak(c, x, y, len, w, color, alpha) {
    c.save();
    c.globalAlpha = clamp(alpha == null ? 1 : alpha, 0, 1);
    c.fillStyle = color;
    c.fillRect(Math.round(x / 4) * 4, Math.round(y / 4) * 4, w || 4, len);
    c.restore();
  }
  function shards(c, cx, cy, f, seed, count, speed, tones, S, age0) {
    var age = f - age0;
    if (age < 0) return;
    var r = rnd(seed);
    for (var i = 0; i < count; i++) {
      var a = r() * Math.PI * 2, sp = (speed || 4) * (0.45 + r()), sz = r() < 0.35 ? (S || G) * 2 : (S || G);
      var tone = tones[Math.floor(r() * tones.length)];
      var x = cx + Math.cos(a) * sp * age, y = cy - 20 + Math.sin(a) * sp * age * 0.62 + age * age * 0.16;
      px(c, x, y, sz, tone, clamp(1 - age / 20, 0, 1) * 0.95);
    }
  }

  /* ---- rings, ticks and grid lines ---- */
  function makeRing(rx, ry, thick, cy) {
    cy = cy == null ? CY : cy;
    var cells = [];
    var i0 = Math.floor((SPAWN.x - rx) / G) - 1, i1 = Math.ceil((SPAWN.x + rx) / G) + 1;
    var j0 = Math.floor((cy - ry) / G) - 1, j1 = Math.ceil((cy + ry) / G) + 1;
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var dx = i * G - SPAWN.x, dy = j * G - cy;
      var rn = Math.sqrt((dx / rx) * (dx / rx) + (dy / ry) * (dy / ry));
      if (Math.abs(rn - 1) * rx > thick) continue;
      var ang = Math.atan2(dy / ry, dx / rx);
      if (ang < 0) ang += Math.PI * 2;
      cells.push({ i: i, j: j, ang: ang / (Math.PI * 2) });
    }
    return cells;
  }
  function makeTicks(n, rx, ry, cy) {
    cy = cy == null ? CY : cy;
    var out = [];
    for (var k = 0; k < n; k++) {
      var a = k * Math.PI * 2 / n;
      out.push({
        i: Math.round((SPAWN.x + Math.cos(a) * rx) / G),
        j: Math.round((cy + Math.sin(a) * ry) / G),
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
      c.fillStyle = hot ? (hotColor || COLORS.PALE) : color;
      c.fillRect(cell.i * G, cell.j * G, G, G);
    }
    c.restore();
  }
  /* Digital grid line used by the H3 blades: cells stepped along the segment,
     on the 8 px grid, in order from start to end. */
  function lineCells(x0, y0, x1, y1) {
    var out = [];
    var steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / G));
    for (var s = 0; s <= steps; s++) {
      var k = s / steps;
      var i = Math.round(lerp(x0, x1, k) / G), j = Math.round(lerp(y0, y1, k) / G);
      if (!out.length || out[out.length - 1][0] !== i || out[out.length - 1][1] !== j) out.push([i, j]);
    }
    return out;
  }

  /* ---- pixel drawing primitives ---- */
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
    c.fillStyle = PAL.pale; c.globalAlpha = clamp(a, 0, 1); c.fillRect(0, 0, W, H);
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
  function sparksAt(x, y, age, seed, count, speed, spread, tones) {
    var r = rnd(seed), out = [];
    var tc = tones && tones.length ? tones : [PAL.storm, PAL.pale, PAL.ember, PAL.stormDim];
    for (var i = 0; i < count; i++) {
      var a = r() * Math.PI * 2, sp = (speed || 4) * (0.45 + r());
      out.push({
        x: x + Math.cos(a) * 10, y: y - 18 - r() * (spread || 70),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.62 - 1.0 - r() * 2.0,
        life: 13 + Math.floor(r() * 10), age: age + Math.floor(r() * 2),
        size: r() < 0.35 ? 8 : 4, tone: tc[Math.floor(r() * tc.length)]
      });
    }
    return out;
  }
  function dustAt(x, y, age, seed, count, speed, tones) {
    var r = rnd(seed), out = [];
    var tc = tones && tones.length ? tones : COLORS.dust;
    for (var i = 0; i < count; i++) {
      var a = r() * Math.PI * 2;
      out.push({
        x: x + Math.cos(a) * 26, y: y + Math.sin(a) * 8,
        vx: Math.cos(a) * (1.2 + r() * (speed || 1.8)) * 0.5, vy: -0.2 - r() * 0.5,
        life: 15, age: age, size: (r() < 0.5 ? 8 : 4) * (0.8 + r() * 0.5),
        tone: tc[Math.floor(r() * tc.length)]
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

  /* ---- shared timeline values (K spec) ---- */
  function frameAt(elapsed) {
    var n = Math.floor((Number(elapsed) || 0) * FPS);
    return clamp(n, 0, FRAMES - 1);
  }
  function dimAt(f) { return f < STRIKE ? 0.14 + 0.02 * f : Math.max(0, 0.4 * (1 - (f - STRIKE) / 12)); }
  function floorGlowAt(f) { return f < STRIKE ? 0.10 + 0.02 * f : Math.max(0, 0.55 * (1 - (f - STRIKE) / 20)); }
  function shadowAt(f) { return f < STRIKE ? 0.16 + 0.015 * f : 0.44; }
  /* Same F2 plate fade: starts at frame 18 (STRIKE + 4), reaches full at 24,
     holds through 31, and fades out over the last 7 frames. */
  function plateAlpha(f, inF) {
    var start = inF == null ? STRIKE + 4 : inF;
    return clamp((f - start) / 6, 0, 1) * clamp((FRAMES - 2 - f) / 7, 0, 1);
  }
  function isNewArena(lastArena, arena) { return lastArena !== arena; }

  /* ---- H3 · HALVAR · THE BLADE WHEEL ---- */
  var h3Ticks = makeTicks(12, 166, 57, CY);
  function h3TickLayer(c, f) {
    var pre = f < STRIKE, age = f - STRIKE;
    var drawK = clamp(f / 11, 0, 1), fade = pre ? 1 : clamp(1 - age / 12, 0, 1);
    c.save();
    for (var n = 0; n < h3Ticks.length; n++) {
      var t = h3Ticks[n];
      if (t.key > drawK) continue;
      c.globalAlpha = 0.8 * fade;
      c.fillStyle = t.key > drawK - 0.09 ? PAL.steelL : PAL.steelD;
      c.fillRect(t.i * G, t.j * G, G, G);
    }
    c.restore();
  }
  function h3BladeColor(q) {
    if (q > 0.78) return PAL.steelL;
    if (q > 0.45) return PAL.steel;
    if (q > 0.12) return '#7d9ab5';
    return PAL.steelD;
  }
  function h3DrawBladeLine(c, line) {
    c.save();
    for (var s = 0; s < line.length; s++) {
      var q = line.length > 1 ? s / (line.length - 1) : 1;
      c.globalAlpha = q > 0.78 ? 1 : 0.92;
      c.fillStyle = h3BladeColor(q);
      c.fillRect(line[s][0] * G, line[s][1] * G, G, G);
      if (q > 0.3 && q < 0.75) c.fillRect(line[s][0] * G, (line[s][1] + 1) * G, G, G);
    }
    c.restore();
  }
  function h3BladesPre(c, f) {
    var k = clamp(f / 13, 0, 1), R = lerp(186, 30, k), rot = f * 0.36 + f * f * 0.012;
    pixelRing(c, SPAWN.x, CY, R * 1.16, R * 1.16 * 0.36, PAL.steelD, 4, 0.55);
    for (var b = 0; b < 10; b++) {
      var ang = rot + b * Math.PI * 2 / 10;
      var ex = SPAWN.x + Math.cos(ang) * R, ey = CY + Math.sin(ang) * R * 0.36;
      var ox = Math.cos(ang), oy = Math.sin(ang) * 0.36;
      var tailX = ex - ox * 4 * G, tailY = ey - oy * 4 * G;
      var tipX = ex + ox * 5 * G, tipY = ey + oy * 5 * G;
      h3DrawBladeLine(c, lineCells(tailX, tailY, tipX, tipY));
    }
    pixelGlow(c, SPAWN.x, CY, 50 + 6 * f, 30, PAL.steelL, 0.12 + 0.02 * f);
  }
  function h3BurstGround(c, age) {
    var k2 = age / 16, rx = 120 + easeOut(k2) * 240;
    pixelRing(c, SPAWN.x, CY, rx, rx * 0.34, PAL.steel, G, (1 - k2) * 0.9);
    pixelRing(c, SPAWN.x, CY, rx * 0.64, rx * 0.64 * 0.34, PAL.steelL, G, (1 - k2) * 0.5);
    var r = rnd(77);
    for (var b2 = 0; b2 < 10; b2++) {
      var ang2 = b2 * Math.PI * 2 / 10 + 0.2, sp = 4 + r() * 3;
      var x = SPAWN.x + Math.cos(ang2) * (40 + sp * age * 4), y = CY + Math.sin(ang2) * (20 + sp * age * 1.6);
      px(c, x, y, G * 2, b2 % 2 ? PAL.steel : PAL.steelD, clamp(1 - age / 14, 0, 1));
      px(c, x + Math.cos(ang2) * 12, y + Math.sin(ang2) * 10, G, PAL.steelL, clamp(1 - age / 12, 0, 1));
    }
  }
  function h3Ground(c, f) {
    var age = f - STRIKE, pre = f < STRIKE;
    h3TickLayer(c, f);
    if (pre) { h3BladesPre(c, f); return; }
    if (age <= 16) h3BurstGround(c, age);
  }
  function h3Particles(c, f) {
    var age = f - STRIKE;
    if (age >= 0 && age <= 20) {
      drawSparks(c, sparksAt(SPAWN.x, SPAWN.y, age, 733, 34, 5, 76, [PAL.steel, PAL.steelL, '#8fa9c4', PAL.pale]), 4);
      var d = dustAt(SPAWN.x, SPAWN.y + 4, age, 31, 12, 2.2, ['#dff3ff', '#9fc7d4', '#c7d9e4']);
      stepDust(d); drawDust(c, d);
    }
  }

  /* ---- A2 · ASTRIÐ · THE GOLDEN VORTEX ---- */
  function a2SpearAt(c, x, y, alpha, hot) {
    var i = Math.round(x / G), j = Math.round(y / G);
    c.save(); c.globalAlpha = clamp(alpha, 0, 1);
    c.fillStyle = PAL.storm; c.fillRect(i * G, (j - 1) * G, G, G);
    c.fillStyle = hot ? PAL.pale : PAL.storm; c.fillRect(i * G, (j - 2) * G, G, G);
    c.fillStyle = PAL.stormDim; c.fillRect(i * G, (j - 3) * G, G, G); c.fillRect(i * G, (j - 4) * G, G, G);
    c.fillStyle = hot ? PAL.pale : PAL.storm; c.fillRect(i * G, (j - 5) * G, G, G);
    c.fillRect((i - 1) * G, j * G, G, G); c.fillRect((i + 1) * G, j * G, G, G);
    c.restore();
  }
  function a2OneSpear(c, x, y, f, b) {
    if (b % 2 === 0) px(c, x, y - 5 * G - 4, G, PAL.pale, 0.8 + 0.2 * Math.sin(f + b));
  }
  function a2SpearsPre(c, f) {
    var k = clamp(f / 13, 0, 1), R = lerp(210, 30, k), rot = f * 0.5 + f * f * 0.016;
    pixelRing(c, SPAWN.x, CY, R, R * 0.34, PAL.stormDim, 4, 0.5);
    pixelRing(c, SPAWN.x, CY, R * 0.7, R * 0.7 * 0.34, PAL.stormDim, 4, 0.35);
    for (var pass = 0; pass < 2; pass++) for (var b = 0; b < 8; b++) {
      var ang = rot + b * Math.PI * 2 / 8;
      if ((Math.sin(ang) >= 0 ? 1 : 0) !== pass) continue;
      var R2 = R + Math.sin(ang * 2 + f) * 6;
      var x = SPAWN.x + Math.cos(ang) * R2, y = CY + Math.sin(ang) * R2 * 0.34;
      for (var t2 = 3; t2 >= 1; t2--) {
        var a2 = ang - t2 * 0.16;
        a2SpearAt(c, SPAWN.x + Math.cos(a2) * R2, CY + Math.sin(a2) * R2 * 0.34 + 8, 0.26 * (1 - t2 / 4), false);
      }
      a2SpearAt(c, x, y + 8, 1, b % 2 === 0);
      a2OneSpear(c, x, y, f, b);
    }
    pixelGlow(c, SPAWN.x, CY, 40 + 5 * f, 26, PAL.pale, 0.12 + 0.02 * f);
  }
  function a2BurstGround(c, age) {
    var k2 = age / 18, rx = 120 + easeOut(k2) * 240;
    pixelRing(c, SPAWN.x, CY, rx, rx * 0.34, PAL.storm, G, (1 - k2) * 0.9);
    pixelRing(c, SPAWN.x, CY, rx * 0.62, rx * 0.62 * 0.34, PAL.pale, G, (1 - k2) * 0.55);
    var r = rnd(331);
    for (var b2 = 0; b2 < 12; b2++) {
      var ang2 = b2 * Math.PI * 2 / 12 + 0.3 + age * 0.06, sp = 3 + r() * 3;
      px(c, SPAWN.x + Math.cos(ang2) * sp * age * 4, CY + Math.sin(ang2) * sp * age * 1.6 + 10,
        b2 % 3 === 0 ? G * 2 : G, b2 % 2 ? PAL.storm : PAL.pale, clamp(1 - age / 16, 0, 1));
    }
  }
  function a2Ground(c, f) {
    var age = f - STRIKE, pre = f < STRIKE;
    if (pre) { a2SpearsPre(c, f); return; }
    if (age <= 18) a2BurstGround(c, age);
  }
  function a2Particles(c, f) {
    var age = f - STRIKE;
    if (age >= 0 && age <= 20) {
      drawSparks(c, sparksAt(SPAWN.x, SPAWN.y, age, 733, 38, 5.4, 80, [PAL.storm, PAL.pale, COLORS.PALE2, PAL.stormDim]), 4);
      shards(c, SPAWN.x, 460, f, 645, 16, 3.8, [PAL.storm, PAL.pale, PAL.stormDim], G, STRIKE);
    }
  }

  /* ---- S1 · SIGRÚN · THE EMBER SPIRAL ---- */
  var s1Outer = makeRing(132, 46, G, CY);
  var s1Ticks = makeTicks(12, 170, 59, CY);
  function s1RingLayer(c, f) {
    var pre = f < STRIKE, age = f - STRIKE;
    var drawK = clamp(f / 11, 0, 1), fade = pre ? 1 : clamp(1 - age / 14, 0, 1);
    ringPart(c, s1Outer, drawK, PAL.amber, 0.9 * fade, false, PAL.amberL, 0.07);
    c.save();
    for (var n = 0; n < s1Ticks.length; n++) {
      var t = s1Ticks[n];
      if (t.key > drawK) continue;
      c.globalAlpha = 0.9 * fade;
      c.fillStyle = t.key > drawK - 0.1 ? PAL.amberL : PAL.amberD;
      c.fillRect(t.i * G, t.j * G, G, G); c.fillRect(t.i * G, (t.j - 1) * G, G, G);
    }
    c.restore();
  }
  function s1EmbersPre(c, f) {
    var pal = [PAL.amber, PAL.ember, PAL.amberL, PAL.pale, PAL.amberD];
    for (var arm = 0; arm < 2; arm++) for (var k = 0; k < 20; k++) {
      var birth = k * 0.5, a = f - birth;
      if (a < 0 || a > 16) continue;
      var kk = clamp(a / 16, 0, 1), rad = lerp(225, 24, kk);
      var ang = arm * Math.PI + k * 0.34 + a * 0.3;
      var x = SPAWN.x + Math.cos(ang) * rad, y = CY + Math.sin(ang) * rad * 0.34 - 8 - 10 * kk;
      var sz = k % 3 === 0 ? G * 2 : G;
      px(c, x, y, sz, pal[(k + arm) % pal.length], clamp(a / 2, 0, 1) * clamp((16 - a) / 4, 0, 1) * 0.95);
    }
    pixelGlow(c, SPAWN.x, CY, 36 + 6 * f, 26, PAL.amberL, 0.12 + 0.02 * f);
  }
  function s1BurstGround(c, age) {
    var k2 = age / 18, rx = 120 + easeOut(k2) * 250;
    pixelRing(c, SPAWN.x, CY, rx, rx * 0.34, PAL.ember, G, (1 - k2) * 0.9);
    pixelRing(c, SPAWN.x, CY, rx * 0.64, rx * 0.64 * 0.34, PAL.amberL, G, (1 - k2) * 0.55);
    var r = rnd(532);
    for (var i = 0; i < 14; i++) {
      var ang2 = r() * Math.PI * 2, sp = 2.4 + r() * 3.4;
      px(c, SPAWN.x + Math.cos(ang2) * sp * age * 3.6, CY + Math.sin(ang2) * sp * age * 1.5 - age * 1.4,
        i < 5 ? G * 2 : G, i % 2 ? PAL.amber : PAL.ember, clamp(1 - age / 16, 0, 1) * 0.95);
    }
  }
  function s1Ground(c, f) {
    var age = f - STRIKE, pre = f < STRIKE;
    s1RingLayer(c, f);
    if (pre) { s1EmbersPre(c, f); return; }
    if (age <= 18) s1BurstGround(c, age);
  }
  function s1Particles(c, f) {
    var age = f - STRIKE;
    if (age >= 0 && age <= 22) {
      drawSparks(c, sparksAt(SPAWN.x, SPAWN.y, age, 733, 32, 5, 78, [PAL.amber, PAL.ember, PAL.amberL, PAL.pale]), 4);
      var d = dustAt(SPAWN.x, SPAWN.y + 4, age, 31, 12, 2.4, [COLORS.AMBER_SOFT, COLORS.AMBER_MID, COLORS.AMBER_DARK]);
      stepDust(d); drawDust(c, d);
    }
  }

  /* ---- B1 · BJÖRN · THE DOUBLE SLAM ---- */
  var b1Outer = makeRing(132, 46, G, CY);
  var b1Ticks = makeTicks(12, 170, 59, CY);
  var b1Fist = [
    [-3, -1, COLORS.FIST_O], [-2, -1, COLORS.FIST_O], [-1, -1, COLORS.FIST_O], [0, -1, COLORS.FIST_O], [1, -1, COLORS.FIST_O], [2, -1, COLORS.FIST_O],
    [-2, 0, COLORS.FIST_O], [-1, 0, COLORS.FIST_O], [0, 0, COLORS.FIST_O], [1, 0, COLORS.FIST_O],
    [-3, 1, COLORS.FIST_D], [-2, 1, COLORS.FIST_D], [-1, 1, COLORS.FIST], [0, 1, COLORS.FIST], [1, 1, COLORS.FIST], [2, 1, COLORS.FIST_D],
    [-3, 2, COLORS.FIST_D], [-2, 2, COLORS.FIST], [-1, 2, COLORS.FIST_L], [0, 2, COLORS.FIST_L], [1, 2, COLORS.FIST], [2, 2, COLORS.FIST_D],
    [-3, 3, COLORS.FIST_D], [-2, 3, COLORS.FIST], [-1, 3, COLORS.FIST_L], [0, 3, COLORS.FIST_L], [1, 3, COLORS.FIST], [2, 3, COLORS.FIST_D],
    [-2, 4, COLORS.FIST_D], [-1, 4, COLORS.FIST], [0, 4, COLORS.FIST], [1, 4, COLORS.FIST_D],
    [-1, 5, COLORS.FIST_D], [0, 5, COLORS.FIST_D]
  ];
  function b1FistDraw(c, x, y, alpha, flip) {
    var ci = Math.round(x / G), cj = Math.round(y / G);
    c.save(); c.globalAlpha = clamp(alpha == null ? 1 : alpha, 0, 1);
    for (var n = 0; n < b1Fist.length; n++) {
      var cell = b1Fist[n];
      c.fillStyle = cell[2];
      c.fillRect((ci + (flip ? -cell[0] : cell[0])) * G, (cj - cell[1]) * G, G, G);
    }
    c.restore();
  }
  var b1A0 = { x: 380, y: -180 }, b1A1 = { x: 592, y: 548 };
  var b1B0 = { x: 900, y: -180 }, b1B1 = { x: 688, y: 548 };
  function b1RingLayer(c, f) {
    var pre = f < STRIKE, age = f - STRIKE;
    var drawK = clamp(f / 11, 0, 1), fade = pre ? 1 : clamp(1 - age / 14, 0, 1);
    ringPart(c, b1Outer, drawK, PAL.fist, 0.9 * fade, false, PAL.fistL, 0.07);
    c.save();
    for (var n = 0; n < b1Ticks.length; n++) {
      var t = b1Ticks[n];
      if (t.key > drawK) continue;
      c.globalAlpha = 0.9 * fade;
      c.fillStyle = t.key > drawK - 0.1 ? PAL.fistL : PAL.fistD;
      c.fillRect(t.i * G, t.j * G, G, G); c.fillRect(t.i * G, (t.j - 1) * G, G, G);
    }
    c.restore();
  }
  function b1MotesPre(c, f) {
    var r = rnd(191);
    for (var i = 0; i < 16; i++) {
      var ang = r() * Math.PI * 2, rad = 0.4 + r() * 0.6, born = 3 + Math.floor(r() * 8), sp = 1.4 + r() * 2;
      if (f < born) continue;
      px(c, SPAWN.x + Math.cos(ang) * 210 * rad, CY + Math.sin(ang) * 66 * rad - (f - born) * sp,
        r() < 0.4 ? G : 4, i % 2 ? PAL.fist : PAL.rockL, clamp(1 - (f - born) / 11, 0, 1) * 0.9);
    }
  }
  function b1FistsDropPre(c, f) {
    var t2 = clamp((f - 8) / 6, 0, 1), e = t2 * t2;
    var lx = lerp(b1A0.x, b1A1.x, e), ly = lerp(b1A0.y, b1A1.y, e);
    var rx2 = lerp(b1B0.x, b1B1.x, e), ry = lerp(b1B0.y, b1B1.y, e);
    if (f > 10) {
      var r2 = rnd(70 + f);
      for (var j = 0; j < 8; j++) {
        streak(c, lx - 160 - r2() * 60, ly - 200 - r2() * 80, 24 + Math.floor(r2() * 26), 4, j % 2 ? PAL.fist : PAL.fistL, 0.4);
        streak(c, rx2 + 130 + r2() * 60, ry - 200 - r2() * 80, 24 + Math.floor(r2() * 26), 4, j % 2 ? PAL.fist : PAL.fistL, 0.4);
      }
    }
    pixelGlow(c, lx, ly - 30, 90, 70, PAL.fist, 0.26 + 0.02 * f);
    pixelGlow(c, rx2, ry - 30, 90, 70, PAL.fist, 0.26 + 0.02 * f);
    b1FistDraw(c, lx, ly, 1, false);
    b1FistDraw(c, rx2, ry, 1, true);
  }
  function b1FistsBounce(c, age) {
    var yy = age === 0 ? 552 : (age === 1 ? 512 : (age === 2 ? 476 : 448));
    var alpha = age === 0 ? 1 : clamp(1 - age / 4, 0, 1);
    b1FistDraw(c, 592, yy, alpha, false);
    b1FistDraw(c, 688, yy, alpha, true);
  }
  function b1BurstGround(c, age) {
    var k = age / 18, rx = 132 + easeOut(k) * 240;
    pixelRing(c, SPAWN.x, CY, rx, rx * 0.34, PAL.fistL, G * 2, (1 - k) * 0.9);
    if (k < 0.7) pixelRing(c, SPAWN.x, CY, rx * 0.62, rx * 0.62 * 0.34, PAL.rockL, G, (1 - k) * 0.5);
  }
  function b1Ground(c, f) {
    var age = f - STRIKE, pre = f < STRIKE;
    b1RingLayer(c, f);
    if (pre && f >= 3) b1MotesPre(c, f);
    if (pre) {
      if (f >= 9) b1FistsDropPre(c, f);
      return;
    }
    if (age <= 3) b1FistsBounce(c, age);
    if (age <= 18) b1BurstGround(c, age);
  }
  function b1Particles(c, f) {
    var age = f - STRIKE;
    if (age >= 0 && age <= 22) {
      drawSparks(c, sparksAt(SPAWN.x, SPAWN.y, age, 733, 32, 5.2, 76, [PAL.fist, PAL.fistL, PAL.rock, PAL.rockL]), 4);
      var r = rnd(404);
      for (var i = 0; i < 18; i++) {
        var a = r() * Math.PI * 2, sp = 2.2 + r() * 3.8, up = 3.2 + r() * 4.2, sz = i < 6 ? G * 2 : G;
        var yy = CY - 10 - up * age + 0.42 * age * age;
        px(c, SPAWN.x + Math.cos(a) * 50 + Math.cos(a) * sp * age, yy, sz,
          i % 3 === 0 ? PAL.rockL : (i % 3 === 1 ? PAL.rock : COLORS.ROCK_D), clamp(1 - age / 20, 0, 1) * 0.95);
      }
      var d = dustAt(SPAWN.x, SPAWN.y + 4, age, 31, 16, 2.8, [COLORS.ROCK_L2, COLORS.ROCK_M, PAL.rock]);
      stepDust(d); drawDust(c, d);
    }
  }

  /* ---- one data-driven set of the four class entrances ---- */
  var ENTRANCES = {
    halvar: {
      key: 'H3', classId: 'halvar', arena: 1,
      title: 'H3 · HALVAR · THE BLADE WHEEL', sub: 'A spinning ring of steel blades closes in on the mark, then bursts out',
      frames: FRAMES, strike: STRIKE, flash: { 14: 0.64, 15: 0.30, 16: 0.12 },
      floorGlow: { rx: 210, ry: 72, color: COLORS.STEEL }, shadowW: 70,
      landing: { dur: 4, glow: COLORS.STEEL_L, heavy: false },
      ground: h3Ground, particles: h3Particles,
      ticks: h3Ticks, outer: null, inner: null, fist: null
    },
    astrid: {
      key: 'A2', classId: 'astrid', arena: 4,
      title: 'A2 · ASTRIÐ · THE GOLDEN VORTEX', sub: 'Eight gold spears orbit the mark, spinning faster and tighter, then burst',
      frames: FRAMES, strike: STRIKE, flash: { 14: 0.66, 15: 0.30, 16: 0.12 },
      floorGlow: { rx: 220, ry: 76, color: COLORS.STORM }, shadowW: 70,
      landing: { dur: 4, glow: COLORS.PALE, heavy: false },
      ground: a2Ground, particles: a2Particles,
      ticks: null, outer: null, inner: null, fist: null
    },
    sigrun: {
      key: 'S1', classId: 'sigrun', arena: 3,
      title: 'S1 · SIGRÚN · THE EMBER SPIRAL', sub: 'Two arms of orange embers spiral inward round the mark, then flash',
      frames: FRAMES, strike: STRIKE, flash: { 14: 0.62, 15: 0.28, 16: 0.11 },
      floorGlow: { rx: 210, ry: 72, color: COLORS.EMBER }, shadowW: 70,
      landing: { dur: 5, glow: COLORS.AMBER_L, heavy: false },
      ground: s1Ground, particles: s1Particles,
      ticks: s1Ticks, outer: s1Outer, inner: null, fist: null
    },
    bjorn: {
      key: 'B1', classId: 'bjorn', arena: 0,
      title: 'B1 · BJÖRN · THE DOUBLE SLAM', sub: 'Two huge fists drop in from the top corners and land together on the mark',
      frames: FRAMES, strike: STRIKE, flash: { 14: 0.64, 15: 0.30, 16: 0.12 },
      floorGlow: { rx: 220, ry: 76, color: COLORS.FIST }, shadowW: 70,
      landing: { dur: 6, glow: COLORS.PALE, heavy: true },
      ground: b1Ground, particles: b1Particles,
      ticks: b1Ticks, outer: b1Outer, inner: null, fist: b1Fist
    }
  };
  var CLASS_ORDER = ['halvar', 'astrid', 'sigrun', 'bjorn'];
  function entranceClass(classId) {
    return Object.prototype.hasOwnProperty.call(ENTRANCES, classId) ? classId : 'bjorn';
  }
  function entranceFor(classId) { return ENTRANCES[entranceClass(classId)]; }
  function flashAlpha(classId, f) {
    if (typeof classId === 'number' && f == null) { f = classId; classId = 'bjorn'; }
    var E = entranceFor(classId);
    return E.flash[f] || 0;
  }
  function flashMax(classes, f) {
    var a = 0;
    for (var i = 0; i < classes.length; i++) a = Math.max(a, flashAlpha(classes[i], f));
    return a;
  }
  function landingScale(classId, age) {
    if (typeof classId === 'number' && age == null) { age = classId; classId = 'bjorn'; }
    var L = entranceFor(classId).landing;
    var k = clamp(age / L.dur, 0, 1), e = easeOut(k);
    var sx0 = L.heavy ? 1.22 : 1.16, sy0 = L.heavy ? 0.78 : 0.82;
    return { sx: lerp(sx0, 1, e), sy: lerp(sy0, 1, e) };
  }

  /* ---- hero landing: real class sprite at the exact spawn anchor ---- */
  function idleCountFor(classId) {
    var sp = IB.Sprites;
    var d = sp && sp.data && sp.data[classId];
    var n = d && d.anims && d.anims.idle ? d.anims.idle.n : 6;
    return Math.min(6, Math.max(1, n | 0));
  }
  function drawFallbackPlayer(c, classId, age, x, y, sx, sy, opts) {
    if (!IB.Art || typeof IB.Art.drawPlayer !== 'function') return;
    var p = opts && opts.player ? Object.assign({}, opts.player) : {};
    p.x = x; p.y = y; p.classId = classId;
    if (p.faceX == null) p.faceX = 1;
    if (p.faceAng == null) p.faceAng = 0;
    if (p.slot == null) p.slot = 0;
    c.save();
    c.translate(x, y); c.scale(sx, sy); c.translate(-x, -y);
    IB.Art.drawPlayer(c, p, age / 8, { showLabel: false });
    c.restore();
  }
  function drawHeroSprite(c, classId, age, x, y, sx, sy, opts) {
    var sp = IB.Sprites;
    var off = age % idleCountFor(classId);
    if (sp && typeof sp.drawArenaEntrancePlayer === 'function') {
      if (sp.drawArenaEntrancePlayer(c, classId, off, x, y, sx, sy)) return;
    }
    drawFallbackPlayer(c, classId, age, x, y, sx, sy, opts);
  }
  function drawLanding(c, f, classId, age, opts) {
    if (f < STRIKE) return;
    var E = entranceFor(classId);
    var sc = landingScale(classId, age);
    if (age <= 1) pixelGlow(c, SPAWN.x, SPAWN.y - 92, 96, 132, E.landing.glow, age === 0 ? 0.5 : 0.24);
    drawHeroSprite(c, classId, age, SPAWN.x, SPAWN.y, sc.sx, sc.sy, opts);
  }

  /* ---- NEW ARENA plate (same as F2) ---- */
  function drawArenaPlate(c, f, opts) {
    var alpha = plateAlpha(f, STRIKE + 4);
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

  function finite(v, fallback) { return typeof v === 'number' && isFinite(v) ? v : fallback; }
  function drawEntryFromPlayer(p, opts) {
    return {
      classId: entranceClass(p.classId || p.cls || opts.classId),
      x: finite(p.x, SPAWN.x), y: finite(p.y, SPAWN.y),
      player: p.player || p
    };
  }
  function drawFallbackEntry(opts) {
    var sp = opts.spawn || {};
    return {
      classId: entranceClass(opts.classId),
      x: finite(sp.x, finite(opts.x, SPAWN.x)), y: finite(sp.y, finite(opts.y, SPAWN.y)),
      player: opts.player
    };
  }
  function drawEntryList(opts) {
    var list = [];
    var src = opts.players || [];
    for (var i = 0; i < src.length; i++) if (src[i]) list.push(drawEntryFromPlayer(src[i], opts));
    if (!list.length) list.push(drawFallbackEntry(opts));
    return list;
  }

  /**
   * Draw one entrance frame over the live arena backdrop.
   * opts.frame: 0..39; opts.classId: local/fallback class;
   * opts.players: [{ classId, x, y, player }] one entry per player, each x/y at
   * that player's real spawn point (screen space); opts.arenaId/arenaName for
   * the NEW ARENA plate. With no players list, a single entrance is drawn at
   * opts.spawn {x,y} (or the approved board mark 640,552).
   */
  function draw(c, opts) {
    opts = opts || {};
    var f = clamp(opts.frame | 0, 0, FRAMES - 1);
    var age = f - STRIKE;
    var list = drawEntryList(opts);
    c.save();
    drawDim(c, dimAt(f));
    /* Ground entrance layers for every player at that player's own spawn. */
    for (var i = 0; i < list.length; i++) {
      var e = list[i], E = entranceFor(e.classId);
      var dx = e.x - SPAWN.x, dy = e.y - SPAWN.y;
      c.save();
      c.translate(dx, dy);
      pixelGlow(c, SPAWN.x, CY, E.floorGlow.rx, E.floorGlow.ry, E.floorGlow.color, floorGlowAt(f));
      drawShadow(c, SPAWN.x, SPAWN.y, E.shadowW, shadowAt(f));
      E.ground(c, f);
      c.restore();
    }
    if (!opts.reducedMotion) drawFlash(c, flashMax(list.map(function (item) { return item.classId; }), f));
    /* Hero landing: feet on the exact spawn point with the normal sprite
       anchor and scale, squashed by the class's landing curve. */
    for (var j = 0; j < list.length; j++) {
      var e2 = list[j];
      if (f < STRIKE) continue;
      var dx2 = e2.x - SPAWN.x, dy2 = e2.y - SPAWN.y;
      c.save();
      c.translate(dx2, dy2);
      drawLanding(c, f, e2.classId, age, { player: e2.player });
      c.restore();
    }
    /* Post-strike sparks, shards, rocks and dust. */
    for (var k = 0; k < list.length; k++) {
      var e3 = list[k], E3 = entranceFor(e3.classId);
      var dx3 = e3.x - SPAWN.x, dy3 = e3.y - SPAWN.y;
      c.save();
      c.translate(dx3, dy3);
      E3.particles(c, f);
      c.restore();
    }
    drawArenaPlate(c, f, opts);
    c.restore();
  }

  IB.ArenaEntrance = {
    FRAMES: FRAMES, FPS: FPS, DURATION: DURATION, STRIKE: STRIKE, G: G,
    SPAWN: SPAWN, CROWN_CY: CY, FLOOR_CY: CY, COLORS: COLORS, PAL: PAL,
    ENTRANCES: ENTRANCES, CLASS_ORDER: CLASS_ORDER,
    frameAt: frameAt, dimAt: dimAt, floorGlowAt: floorGlowAt, shadowAt: shadowAt,
    flashAlpha: flashAlpha, flashMax: flashMax, plateAlpha: plateAlpha,
    landingScale: landingScale, isNewArena: isNewArena,
    entranceClass: entranceClass, entranceFor: entranceFor,
    makeRing: makeRing, makeTicks: makeTicks, lineCells: lineCells,
    geometry: {
      H3: { ticks: h3Ticks },
      A2: { count: 8 },
      S1: { outer: s1Outer, ticks: s1Ticks },
      B1: { outer: b1Outer, ticks: b1Ticks, fist: b1Fist, a0: b1A0, a1: b1A1, b0: b1B0, b1: b1B1 }
    },
    draw: draw
  };
})();
