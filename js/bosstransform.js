/**
 * @file IRONBLOOD - bosstransform.js
 * Calm 50% boss transformation overlays: soft glows, auras, mist, smoke,
 * bubbles, feathers and drifting motes. These are drawing overlays only:
 * they read phase 2 and never change hit areas, damage, timing or ground
 * markers. The host controls the toggle and syncs it to guests on the boss
 * snapshot (tf).
 */
(function () {
  'use strict';
  const IB = (window.IB = window.IB || {});
  const TAU = Math.PI * 2;
  const RGB_CACHE = new Map();
  const GLOW_CACHE = new WeakMap();
  const MIST_CACHE = new WeakMap();
  const HALO_CACHE = new WeakMap();
  const ORB_CACHE = new WeakMap();
  const LINE_CACHE = new WeakMap();
  // One canvas context sees every boss during a run; 64 entries hold the
  // whole roster's shared gradient set without warm-frame misses.
  const GRADIENT_CACHE_MAX = 64;
  let calmQuery = null;
  let calmQueryReady = false;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function ease(t) { return t * t * (3 - 2 * t); }
  function hexRgb(hex) {
    const h = String(hex || '').trim();
    const hit = RGB_CACHE.get(h);
    if (hit) return hit;
    let rgb = [255, 255, 255];
    if (/^#[0-9a-f]{6}$/i.test(h)) rgb = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    if (RGB_CACHE.size > 256) RGB_CACHE.clear();
    RGB_CACHE.set(h, rgb);
    return rgb;
  }
  function rgba(hex, a) {
    const c = hexRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(a == null ? 1 : a, 0, 1) + ')';
  }
  function calm() {
    if (!calmQueryReady) {
      calmQueryReady = true;
      calmQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    }
    return !!(calmQuery && calmQuery.matches);
  }
  function baseAlpha(c) {
    return typeof c.globalAlpha === 'number' && isFinite(c.globalAlpha) ? c.globalAlpha : 1;
  }
  function scaleAlpha(c, factor) {
    c.globalAlpha = baseAlpha(c) * clamp(factor, 0, 1);
  }
  // Gradients only depend on their shape profile, colour and fixed endpoints.
  // They are built once per canvas context and then drawn under a transform
  // with globalAlpha, so no gradient objects or stop strings are made per
  // frame. Recent hits are refreshed so a shared store never evicts a hot one.
  function cachedGradient(c, store, key, build) {
    let byKey = store.get(c);
    if (!byKey) { byKey = new Map(); store.set(c, byKey); }
    const hit = byKey.get(key);
    if (hit) {
      if (byKey.size >= GRADIENT_CACHE_MAX) { byKey.delete(key); byKey.set(key, hit); }
      return hit;
    }
    c.save();
    let g;
    try {
      try { c.setTransform(1, 0, 0, 1, 0, 0); } catch (err) { /* minimal test canvas */ }
      g = build(c);
    } finally { c.restore(); }
    if (byKey.size >= GRADIENT_CACHE_MAX) byKey.delete(byKey.keys().next().value);
    byKey.set(key, g);
    return g;
  }
  function radialGradient(c, store, key, build) {
    return cachedGradient(c, store, key, build);
  }
  function linearGradient(c, store, key, build) {
    return cachedGradient(c, store, key, build);
  }
  function glowGradient(c, col) {
    return radialGradient(c, GLOW_CACHE, col, function (ctx) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, rgba(col, 1));
      g.addColorStop(.48, rgba(col, .36));
      g.addColorStop(1, rgba(col, 0));
      return g;
    });
  }
  function mistGradient(c, col) {
    return radialGradient(c, MIST_CACHE, col, function (ctx) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, rgba(col, 1));
      g.addColorStop(.55, rgba(col, .4));
      g.addColorStop(1, rgba(col, 0));
      return g;
    });
  }
  function haloGradient(c) {
    return radialGradient(c, HALO_CACHE, 'halo', function (ctx) {
      const g = ctx.createRadialGradient(0, 0, .12, 0, 0, 1);
      g.addColorStop(0, 'rgba(8,5,4,.34)');
      g.addColorStop(.55, 'rgba(8,4,3,.26)');
      g.addColorStop(1, 'rgba(8,4,3,0)');
      return g;
    });
  }
  function orbGradient(c, col, hot, edge) {
    return radialGradient(c, ORB_CACHE, col + '|' + hot + '|' + edge, function (ctx) {
      const g = ctx.createRadialGradient(-.3, -.35, .1, 0, 0, 1);
      g.addColorStop(0, hot); g.addColorStop(.5, col); g.addColorStop(1, edge);
      return g;
    });
  }
  function ironCoreGradient(c) {
    return radialGradient(c, ORB_CACHE, 'iron-core', function (ctx) {
      const g = ctx.createRadialGradient(0, 0, 2 / 22, 0, 0, 1);
      g.addColorStop(0, 'rgba(255,225,170,.62)');
      g.addColorStop(.55, 'rgba(255,130,60,.24)');
      g.addColorStop(1, 'rgba(255,90,40,0)');
      return g;
    });
  }
  function emberColumnGradient(c, y0, y1, col, hot) {
    return linearGradient(c, LINE_CACHE, 'ember|' + y0 + '|' + y1 + '|' + col + '|' + hot, function (ctx) {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(.25, rgba(col, .16));
      g.addColorStop(.65, rgba(hot, .10));
      g.addColorStop(1, rgba(col, 0));
      return g;
    });
  }
  function lightShaftGradient(c, topY, botY, col) {
    return linearGradient(c, LINE_CACHE, 'shaft|' + topY + '|' + botY + '|' + col, function (ctx) {
      const g = ctx.createLinearGradient(0, topY, 0, botY);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(.22, rgba(col, .13));
      g.addColorStop(.72, rgba(col, .08));
      g.addColorStop(1, rgba(col, 0));
      return g;
    });
  }
  function dripVeilGradient(c, topY, len, col) {
    return linearGradient(c, LINE_CACHE, 'veil|' + topY + '|' + len + '|' + col, function (ctx) {
      const g = ctx.createLinearGradient(0, topY, 0, topY + len);
      g.addColorStop(0, rgba(col, .22));
      g.addColorStop(.55, rgba(col, .12));
      g.addColorStop(1, rgba(col, 0));
      return g;
    });
  }
  function waveGradient(c, col, hot) {
    return linearGradient(c, LINE_CACHE, 'wave|' + col + '|' + hot, function (ctx) {
      const g = ctx.createLinearGradient(0, 0, 1, 0);
      g.addColorStop(0, rgba(col, .04));
      g.addColorStop(.35, rgba(col, .27));
      g.addColorStop(.65, rgba(hot, .19));
      g.addColorStop(1, rgba(col, .03));
      return g;
    });
  }
  function bgNoise(i) {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function glow(c, x, y, r, col, a) {
    if (!(a > 0) || !(r > 0)) return;
    c.save();
    c.globalCompositeOperation = 'lighter';
    scaleAlpha(c, a);
    c.translate(x, y); c.scale(r, r);
    c.fillStyle = glowGradient(c, col);
    c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill();
    c.restore();
  }
  // Soft translucent ellipse used for mist, smoke, cloud puffs and light pools.
  function softMist(c, x, y, rx, ry, col, a) {
    if (!(a > 0) || !(rx > 0) || !(ry > 0)) return;
    c.save();
    c.translate(x, y); c.scale(rx, ry);
    scaleAlpha(c, a);
    c.fillStyle = mistGradient(c, col);
    c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill();
    c.restore();
  }
  function pathX(pts, i, sway, side) {
    return pts[i][0] + (i > 1 ? sway * side : 0);
  }
  function smoothPathSway(c, pts, sway, side) {
    c.beginPath();
    c.moveTo(pathX(pts, 0, sway, side), pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pathX(pts, i, sway, side) + pathX(pts, i + 1, sway, side)) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      c.quadraticCurveTo(pathX(pts, i, sway, side), pts[i][1], mx, my);
    }
    const l = pts[pts.length - 1];
    c.lineTo(pathX(pts, pts.length - 1, sway, side), l[1]);
  }
  function flame(c, x, y, len, w, rot, colOut, colIn, a) {
    if (!(a > 0)) return;
    c.save();
    c.translate(x, y); c.rotate(rot || 0); c.globalAlpha *= clamp(a, 0, 1);
    c.fillStyle = colOut;
    c.beginPath(); c.moveTo(0, 0);
    c.bezierCurveTo(-w, -len * .28, -w * .75, -len * .68, 0, -len);
    c.bezierCurveTo(w * .68, -len * .62, w * 1.05, -len * .26, 0, 0);
    c.closePath(); c.fill();
    c.fillStyle = colIn;
    c.beginPath(); c.moveTo(0, -len * .08);
    c.bezierCurveTo(-w * .48, -len * .34, -w * .34, -len * .62, 0, -len * .82);
    c.bezierCurveTo(w * .32, -len * .58, w * .5, -len * .3, 0, -len * .08);
    c.closePath(); c.fill();
    c.restore();
  }
  function orb(c, x, y, r, col, hot, edge, a) {
    if (!(a > 0)) return;
    glow(c, x, y, r * 3.1, col, .46 * a);
    c.save(); c.globalAlpha *= clamp(a, 0, 1);
    c.translate(x, y); c.scale(r, r);
    c.fillStyle = orbGradient(c, col, hot, edge);
    c.strokeStyle = edge; c.lineWidth = 2 / r;
    c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.78)';
    c.beginPath(); c.arc(-.32, -.34, .26, 0, TAU); c.fill();
    c.restore();
  }
  function star(c, x, y, r, col, a) {
    if (!(a > 0)) return;
    c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba(col, a); c.lineWidth = 2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke();
    c.fillStyle = rgba('#ffffff', a * .85); c.beginPath(); c.arc(x, y, Math.max(1.2, r * .25), 0, TAU); c.fill();
    c.restore();
  }
  function embers(c, T, n, cx, cy, rx, ry, col, hot, a, seed) {
    if (!(a > 0)) return;
    const base = baseAlpha(c);
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const ph = ((T * (.16 + bgNoise(i + seed) * .14) + bgNoise(i * 3 + seed)) % 1 + 1) % 1;
      const x = cx + Math.sin(i * 4.7 + T * 1.1 + seed) * rx + (bgNoise(i + 17 + seed) - .5) * rx * .85;
      const y = cy - ph * ry;
      const r = Math.max(.7, (2.2 + bgNoise(i + 5 + seed) * 1.3) * (1 - ph * .55));
      c.fillStyle = i % 4 === 0 ? hot : col;
      c.globalAlpha = base * clamp((1 - ph) * .72 * a, 0, 1);
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    }
    c.restore();
  }
  // Slow-rising soft ember column used by Skarn's furnace.
  function emberColumn(c, x, y0, y1, w, T, k, seed, col, hot) {
    if (!(k > 0)) return;
    const sway = Math.sin(T * .9 + seed) * 6;
    const mid = (y0 + y1) / 2;
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    c.fillStyle = emberColumnGradient(c, y0, y1, col, hot);
    c.beginPath();
    c.moveTo(x - w * .35, y0);
    c.quadraticCurveTo(x - w * .65 + sway, mid, x - w * .25 + sway * .4, y1);
    c.lineTo(x + w * .25 + sway * .4, y1);
    c.quadraticCurveTo(x + w * .65 + sway, mid, x + w * .35, y0);
    c.closePath(); c.fill();
    c.restore();
  }
  // Soft shaft of drowned light behind Mordred.
  function lightShaft(c, x, topY, botY, w, T, k, seed, col) {
    if (!(k > 0)) return;
    const sway = Math.sin(T * .5 + seed) * 7;
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    c.fillStyle = lightShaftGradient(c, topY, botY, col);
    c.beginPath();
    c.moveTo(x - w * .28, topY);
    c.quadraticCurveTo(x - w * .55 + sway, (topY + botY) / 2, x - w * .75 + sway, botY);
    c.lineTo(x + w * .75 + sway, botY);
    c.quadraticCurveTo(x + w * .55 + sway, (topY + botY) / 2, x + w * .28, topY);
    c.closePath(); c.fill();
    c.restore();
  }
  // Translucent hanging veil panel with a gentle wavy hem.
  function dripVeil(c, x, topY, len, w, T, k, seed, col) {
    if (!(k > 0)) return;
    const sway = Math.sin(T * .8 + seed) * 5;
    c.save(); c.globalAlpha *= k;
    c.fillStyle = dripVeilGradient(c, topY, len, col);
    c.beginPath();
    c.moveTo(x - w / 2, topY);
    c.quadraticCurveTo(x - w / 2 - 4 + sway, topY + len * .55, x - w * .36 + sway, topY + len);
    c.quadraticCurveTo(x + sway, topY + len - 14, x + w * .36 + sway, topY + len - 6);
    c.quadraticCurveTo(x + w / 2 - 4 + sway, topY + len * .55, x + w / 2, topY);
    c.closePath(); c.fill();
    c.restore();
  }
  // Wide flowing ribbon used for Rán's tide. The cached unit gradient is
  // oriented by a local transform along each ribbon's moving endpoints.
  function ribbonU(rx, ry, dx, dy, l2) { return (rx * dx + ry * dy) / l2; }
  function ribbonV(rx, ry, dx, dy, l2) { return (ry * dx - rx * dy) / l2; }
  function waveRibbon(c, x0, y0, x1, y1, amp, thick, T, phase, k, col, hot) {
    if (!(k > 0)) return;
    const dx = x1 - x0, dy = y1 - y0;
    const l2 = dx * dx + dy * dy || 1;
    const wob = Math.sin(T * .9 + phase) * amp * .45;
    const c1x = dx * .33, c2x = dx * .67;
    const top = -amp + wob, bot = dy + amp - wob;
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    c.transform(dx, dy, -dy, dx, x0, y0);
    c.fillStyle = waveGradient(c, col, hot);
    c.beginPath();
    c.moveTo(ribbonU(0, -thick * .5, dx, dy, l2), ribbonV(0, -thick * .5, dx, dy, l2));
    c.bezierCurveTo(
      ribbonU(c1x, top, dx, dy, l2), ribbonV(c1x, top, dx, dy, l2),
      ribbonU(c2x, bot, dx, dy, l2), ribbonV(c2x, bot, dx, dy, l2),
      ribbonU(dx, dy - thick * .35, dx, dy, l2), ribbonV(dx, dy - thick * .35, dx, dy, l2));
    c.lineTo(ribbonU(dx, dy + thick * .35, dx, dy, l2), ribbonV(dx, dy + thick * .35, dx, dy, l2));
    c.bezierCurveTo(
      ribbonU(c2x, bot + thick, dx, dy, l2), ribbonV(c2x, bot + thick, dx, dy, l2),
      ribbonU(c1x, top + thick, dx, dy, l2), ribbonV(c1x, top + thick, dx, dy, l2),
      ribbonU(0, thick * .5, dx, dy, l2), ribbonV(0, thick * .5, dx, dy, l2));
    c.closePath(); c.fill();
    c.restore();
  }
  // Soft turning tide arcs around Rán's base.
  function tideAura(c, y, rx, ry, T, k, col, hot) {
    if (!(k > 0)) return;
    c.save(); c.globalCompositeOperation = 'lighter'; c.translate(0, y); c.scale(1, ry / rx); c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = T * (.24 + i * .07) + i * 1.9;
      c.strokeStyle = rgba(i === 1 ? hot : col, (.25 - i * .055) * k);
      c.lineWidth = 18 - i * 3;
      c.beginPath(); c.arc(0, 0, rx - i * 15, a, a + TAU * .62); c.stroke();
    }
    c.restore();
  }
  // Soft drifting feather for Eirvíg.
  function feather(c, x, y, len, w, rot, col, hot, a) {
    if (!(a > 0)) return;
    c.save(); c.translate(x, y); c.rotate(rot || 0); c.globalAlpha *= clamp(a, 0, 1);
    c.fillStyle = col;
    c.beginPath(); c.moveTo(0, -len * .5);
    c.bezierCurveTo(w, -len * .15, w * .8, len * .35, 0, len * .5);
    c.bezierCurveTo(-w * .8, len * .35, -w, -len * .15, 0, -len * .5);
    c.fill();
    c.strokeStyle = hot; c.lineWidth = Math.max(1, w * .28); c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, -len * .36); c.lineTo(0, len * .34); c.stroke();
    c.restore();
  }
  // Soft dark backing halo for The Ironblood.
  function darkHalo(c, x, y, r, k) {
    if (!(k > 0)) return;
    c.save();
    c.translate(x, y); c.scale(r, r);
    scaleAlpha(c, k);
    c.fillStyle = haloGradient(c);
    c.beginPath(); c.ellipse(0, 0, 1, .92, 0, 0, TAU); c.fill();
    c.restore();
  }
  // Soft glowing storm cloud puff for Hrímgrim.
  function stormPuff(c, x, y, r, k, a) {
    softMist(c, x, y, r, r * .74, '#2a1b08', .58 * a * k);
    softMist(c, x + r * .08, y + r * .08, r * .82, r * .56, '#7c5218', .44 * a * k);
    softMist(c, x - r * .05, y - r * .08, r * .64, r * .46, '#d8a22c', .36 * a * k);
    glow(c, x, y - r * .04, r * .9, '#ffb93a', .22 * a * k);
  }
  function stormSwirl(c, x, y, r, start, span, w, a, col) {
    if (!(a > 0)) return;
    c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba(col, a);
    c.lineWidth = w; c.lineCap = 'round';
    c.beginPath(); c.arc(x, y, r, start, start + span); c.stroke();
    c.restore();
  }
  // Soft dark root shadow for Níðhöggr.
  function rootShadow(c, pts, k, thick, sway, side) {
    if (!(k > 0) || !pts || pts.length < 2) return;
    c.save(); scaleAlpha(c, k); c.lineCap = 'round'; c.lineJoin = 'round';
    smoothPathSway(c, pts, sway || 0, side || 1);
    c.strokeStyle = 'rgba(4,10,4,.50)'; c.lineWidth = thick * 2.1; c.stroke();
    c.strokeStyle = 'rgba(22,40,16,.66)'; c.lineWidth = thick; c.stroke();
    c.restore();
  }
  // Soft rising barrow wisp with a short fading tail.
  function wisp(c, x, y, r, a, col, hot) {
    if (!(a > 0)) return;
    glow(c, x, y, r * 3.2, col, .28 * a);
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= clamp(a, 0, 1);
    c.fillStyle = rgba(col, .28);
    c.beginPath(); c.ellipse(x, y + r * 1.5, r * .72, r * 1.8, 0, 0, TAU); c.fill();
    c.fillStyle = rgba(hot, .82);
    c.beginPath(); c.arc(x, y, r * .55, 0, TAU); c.fill();
    c.restore();
  }

  const TINT = {
    skarn: { col: '#ff7a2e', a: .40, wash: .16 },
    syldr: { col: '#a45cff', a: .46, wash: .68 },
    vargr: { col: '#7fdcff', a: .38, wash: .14 },
    fafnir: { col: '#d62828', a: .40, wash: .15 },
    mordred: { col: '#2fe4c8', a: .38, wash: .14 },
    ran: { col: '#4bb8ff', a: .38, wash: .15 },
    eirvig: { col: '#ffb04a', a: .40, wash: .16 },
    ironblood: { col: '#ff6a32', a: .34, wash: .12 },
    hrimgrim: { col: '#ffd24f', a: .38, wash: .14 },
    nidhogg: { col: '#69e24f', a: .36, wash: .13 }
  };
  const TINT_CACHE_MAX = 48;
  const tintCache = new Map();

  function releaseTintCanvas(cv) {
    if (!cv || cv.tagName !== 'CANVAS') return;
    try { cv.width = 0; cv.height = 0; } catch (err) { /* ignore */ }
  }
  function getTint(key) {
    const hit = tintCache.get(key);
    if (!hit) return null;
    tintCache.delete(key);
    tintCache.set(key, hit);
    return hit;
  }
  function cacheTint(key, cv) {
    const hit = getTint(key);
    if (hit) return hit;
    if (tintCache.size >= TINT_CACHE_MAX) {
      const oldest = tintCache.keys().next().value;
      releaseTintCanvas(tintCache.get(oldest));
      tintCache.delete(oldest);
    }
    tintCache.set(key, cv);
    return cv;
  }
  function isOn(b) {
    return !!(b && b.phase === 2 && b.state !== 'dying');
  }
  function phaseK(b, isCalm) {
    if (isCalm) return 1;
    if (b && b.state === 'cast' && b.act === 'rage' && typeof b.castT === 'number') {
      return ease(clamp(b.castT / .55, 0, 1));
    }
    return 1;
  }
  function tintCanvas(cfg, d, src, sy, key) {
    const hit = getTint(key);
    if (hit) return hit;
    try {
      const cv = document.createElement('canvas');
      cv.width = d.cw; cv.height = d.ch;
      const g = cv.getContext('2d');
      if (!g) return null;
      g.imageSmoothingEnabled = false;
      g.drawImage(src, 0, sy, d.cw, d.ch, 0, 0, d.cw, d.ch);
      g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = cfg.wash;
      g.fillStyle = cfg.col;
      g.fillRect(0, 0, d.cw, d.ch);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      return cacheTint(key, cv);
    } catch (err) { return null; }
  }
  function tintSprite(c, id, d, src, sy, key, b, t) {
    if (!isOn(b)) return;
    const cfg = TINT[id];
    if (!cfg) return;
    const isCalm = calm();
    const T = isCalm ? 0 : t;
    const k = phaseK(b, isCalm);
    const pulse = .92 + .08 * Math.sin(T * 5);
    const alpha = baseAlpha(c) * Math.max(0, cfg.a * k * pulse);
    if (!(alpha > 0)) return;
    const cv = tintCanvas(cfg, d, src, sy, id + ':' + key + ':' + d.cw + 'x' + d.ch);
    if (!cv) return;
    c.save();
    c.imageSmoothingEnabled = false;
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = Math.min(1, alpha);
    c.drawImage(cv, -d.ax * d.s, -d.ay * d.s, d.cw * d.s, d.ch * d.s);
    c.restore();
  }

  const SYLDR_ORBS = [[-64, -114, 0], [65, -100, 1.4], [50, -57, 2.6]];
  const EIRVIG_TIPS = [[-76, -150, 28, -.8], [-58, -131, 23, -.55], [76, -150, 28, .8], [58, -131, 23, .55]];
  const HRIMGRIM_CLOUDS = [
    [-110, -156, 36], [-104, -188, 38], [-80, -214, 42], [-46, -230, 46], [-6, -236, 48],
    [36, -232, 46], [72, -216, 42], [100, -190, 38], [112, -158, 36],
    [-68, -174, 38], [66, -170, 38], [0, -202, 48]
  ];
  const HRIMGRIM_SWIRLS = [[-84, -196, 22], [78, -192, 22], [-20, -228, 18], [44, -226, 18], [-98, -160, 18], [98, -156, 18]];
  const NIDHOGG_BACK_ROOTS = [
    { side: -1, thick: 10, pts: [[-38, -118], [-92, -150], [-148, -158], [-180, -178]] },
    { side: -1, thick: 8, pts: [[-76, -84], [-132, -92], [-170, -70], [-186, -42]] },
    { side: -1, thick: 10, pts: [[-42, -38], [-90, -34], [-122, -14]] },
    { side: 1, thick: 8, pts: [[38, -118], [92, -150], [148, -158], [180, -178]] },
    { side: 1, thick: 10, pts: [[76, -84], [132, -92], [170, -70], [186, -42]] },
    { side: 1, thick: 8, pts: [[42, -38], [90, -34], [122, -14]] }
  ];

  // ============================================================
  // 1. SKARN - MOLTEN CORE
  // ============================================================
  function skarnBack(c, T, k) {
    // furnace mouth glow and two rising ember columns behind the shoulders
    glow(c, 0, -58, 116, '#ff5a1a', .28 * k);
    glow(c, -2, -112, 128, '#ff7a2e', .30 * k);
    emberColumn(c, -74, -18, -230, 34, T, k, 1, '#ff6a20', '#ffd27a');
    emberColumn(c, 78, -14, -220, 30, T, k, 2.3, '#ff7a2e', '#ffe3a0');
    emberColumn(c, 4, -24, -206, 22, T, k, 3.7, '#ff5a1a', '#ffc76a');
  }
  function skarnFront(c, b, T, k) {
    // molten chest core glow
    const pulse = .9 + .1 * Math.sin(T * 3.2);
    glow(c, -2, -128, 40, '#ffb04a', .34 * k * pulse);
    c.save(); c.globalAlpha *= k;
    c.fillStyle = rgba('#ffd27a', .92);
    c.beginPath(); c.ellipse(-2, -128, 8, 12, .1, 0, TAU); c.fill();
    c.fillStyle = rgba('#fff7dc', .95);
    c.beginPath(); c.ellipse(-2, -128, 4, 7, .1, 0, TAU); c.fill();
    c.restore();
    // small molten motes around the sides
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (64 + (i % 3) * 14) + Math.sin(T * 1.1 + i * 1.7) * 4;
      const y = -78 - (i * 19 % 82) + Math.cos(T * .8 + i) * 3;
      glow(c, x, y, 12, '#ff8a32', .30 * k);
      c.save(); c.globalAlpha *= k * (.7 + .2 * Math.sin(T * 2.2 + i));
      c.fillStyle = rgba('#ffe3a0', .9); c.beginPath(); c.arc(x, y, 2.4 + (i % 2), 0, TAU); c.fill();
      c.restore();
    }
    embers(c, T, 14, 0, -32, 96, 200, '#ff8a32', '#ffe3a0', k, 3);
  }

  // ============================================================
  // 2. SYLDR - ASHEN VEIL
  // ============================================================
  function syldrBack(c, T, k) {
    glow(c, 0, -96, 116, '#9a5cff', .4 * k);
    glow(c, 0, -146, 58, '#c58bff', .34 * k);
    // Dotted violet halo behind the head and shoulders
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    c.strokeStyle = rgba('#b06cff', .34); c.lineWidth = 11;
    c.beginPath(); c.ellipse(0, -142, 48, 45, 0, 0, TAU); c.stroke();
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = rgba('#e9d3ff', .9); c.lineWidth = 2.2;
    c.beginPath(); c.ellipse(0, -142, 41, 38, 0, 0, TAU); c.stroke();
    c.setLineDash([1.5, 7.5]); c.lineWidth = 5; c.lineCap = 'round';
    c.strokeStyle = rgba('#ffffff', .86);
    c.beginPath(); c.ellipse(0, -142, 49, 46, 0, 0, TAU); c.stroke();
    c.setLineDash([]);
    c.restore();
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU + .2;
      const x = Math.cos(a) * 49, y = -142 + Math.sin(a) * 46;
      star(c, x, y, i % 3 === 0 ? 5 : 3, '#f4e8ff', .9 * k);
    }
    star(c, 0, -196, 8, '#ffffff', .92 * k);
    star(c, -48, -119, 5, '#e3c6ff', .8 * k);
    star(c, 47, -122, 5, '#e3c6ff', .8 * k);
  }
  function syldrFront(c, b, T, k) {
    glow(c, -8, -136, 38, '#d6b3ff', .28 * k);
    // Three orbiting ash wisps. Each wisp is clamped to the arena floor so a
    // boss at the rim cannot orbit an orb outside the ring.
    const arena = (IB && IB.ARENA) || { cx: 640, cy: 462, rx: 560, ry: 224 };
    const fx = (b && b.faceX) || 1;
    for (let i = 0; i < SYLDR_ORBS.length; i++) {
      const o = SYLDR_ORBS[i];
      const dy = Math.sin(T * 2 + i * 1.8) * 4;
      const dx = Math.cos(T * 1.5 + i * 2.2) * 3;
      let x = o[0] + dx, y = o[1] + dy;
      if (b) {
        const rx = Math.max(1, arena.rx - 20), ry = Math.max(1, arena.ry - 14);
        const nx = (b.x + fx * x - arena.cx) / rx, ny = (b.y + y - arena.cy) / ry;
        const l = Math.hypot(nx, ny);
        if (l > 1) {
          const cxw = arena.cx + nx / l * rx, cyw = arena.cy + ny / l * ry;
          x = (cxw - b.x) * fx; y = cyw - b.y;
        }
      }
      glow(c, x, y + 10, 18, '#a55cff', .36 * k);
      c.save(); scaleAlpha(c, k);
      c.strokeStyle = rgba('#b67aff', .7); c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y + 9); c.quadraticCurveTo(x + 2, y + 20, x - 2, y + 28 + Math.sin(T * 3 + i) * 2); c.stroke();
      c.restore();
      orb(c, x, y, 9, '#8d4fe8', '#f0dcff', '#3d1c76', k * (.85 + .1 * Math.sin(T * 3 + i)));
    }
    embers(c, T, 10, 0, -44, 72, 180, '#b77cff', '#f2e4ff', k * .9, 11);
  }

  // ============================================================
  // 3. VARGR - SHED THE ICE
  // ============================================================
  function vargrBack(c, T, k) {
    // cold pale-blue aura hugging the body; soft radial glows only
    const pulse = .90 + .10 * Math.sin(T * .7);
    glow(c, -6, -86, 146, '#8fdcff', .26 * k * pulse);
    glow(c, 4, -118, 108, '#c4f0ff', .20 * k);
    glow(c, -30, -56, 96, '#62bee8', .14 * k);
    glow(c, 38, -72, 86, '#a6e8ff', .12 * k);
    // a few faint far-side snow flecks drifting slowly down
    for (let i = 0; i < 8; i++) {
      const ph = ((T * (.036 + (i % 4) * .007) + i * .193) % 1 + 1) % 1;
      const x = -108 + (i * 61 % 216) + Math.sin(T * .4 + i * 1.3) * 6;
      const y = -184 + ph * 172;
      glow(c, x, y, 7 + (i % 3) * 1.6, '#bfeeff', .28 * (1 - ph * .35) * k);
    }
  }
  function vargrFront(c, b, T, k) {
    // inner pale-blue glow at the chest and flanks
    glow(c, 2, -96, 62, '#c8f4ff', .18 * k);
    glow(c, -52, -60, 46, '#8fdcff', .12 * k);
    // faint icy breath drifting from the muzzle (soft puffs only)
    glow(c, 136, -122, 20, '#e8fbff', .14 * k);
    for (let i = 0; i < 5; i++) {
      const ph = ((T * (.11 + (i % 2) * .02) + i * .2) % 1 + 1) % 1;
      const x = 132 + ph * 64;
      const y = -124 - ph * 9 + Math.sin(T * .8 + i * 1.6) * 2.5;
      const r = 8 + ph * 16;
      softMist(c, x, y, r * 1.5, r * .7, '#e6faff', (1 - ph * .8) * .28 * k);
    }
    // slow falling snow across the whole body
    for (let i = 0; i < 22; i++) {
      const ph = ((T * (.048 + (i % 5) * .008) + i * .137) % 1 + 1) % 1;
      const x = -112 + (i * 47 % 224) + Math.sin(T * .45 + i * 1.7) * 7;
      const y = -186 + ph * 180;
      const r = 5 + (i % 4) * 1.15;
      glow(c, x, y, r, i % 5 === 0 ? '#ffffff' : (i % 3 === 0 ? '#e2f8ff' : '#b8ecff'), (1 - ph * .35) * .46 * k);
    }
  }

  // ============================================================
  // 4. FAFNIR - TWIN MAW
  // ============================================================
  function fafnirBack(c, T, k) {
    // soft red grave aura only, calm like Syldr (red tones only)
    glow(c, -6, -96, 160, '#d62828', .28 * k);
    glow(c, -4, -108, 96, '#ff3b30', .16 * k);
    glow(c, -8, -46, 114, '#a51d1d', .16 * k);
  }
  function fafnirFront(c, b, T, k) {
    // faint inner red glow at the chest and main jaw
    glow(c, -18, -88, 50, '#d62828', .16 * k);
    glow(c, -112, -66, 36, '#ff3b30', .14 * k);
    // a few small drifting red embers
    embers(c, T, 10, -6, -34, 126, 160, '#ff3b30', '#ff8f7a', k, 31);
  }

  // ============================================================
  // 5. MORDRED - DROWNED CROWN
  // ============================================================
  function mordredBack(c, T, k) {
    // teal drowned light behind the body and soft shafts from above
    glow(c, -4, -96, 130, '#2fe0c8', .30 * k);
    glow(c, -6, -42, 92, '#1f9e8e', .16 * k);
    lightShaft(c, -44, -244, -12, 54, T, k, .4, '#38e6cf');
    lightShaft(c, 38, -238, -10, 46, T, k, 2.1, '#2fe0c8');
    // soft dripping veil panels hanging behind both sides
    dripVeil(c, -64, -142, 136, 38, T, k, .7, '#35d8c2');
    dripVeil(c, 64, -138, 130, 34, T, k, 2.3, '#2fe0c8');
    dripVeil(c, 0, -170, 148, 46, T, k * .6, 1.5, '#24b5a2');
  }
  function mordredFront(c, b, T, k) {
    glow(c, -10, -128, 36, '#58f0d8', .20 * k);
    // slow bubbles rising around the sides and hem
    for (let i = 0; i < 11; i++) {
      const ph = ((T * (.055 + (i % 4) * .012) + i * .151) % 1 + 1) % 1;
      const side = i % 2 ? 1 : -1;
      const x = side * (28 + (i * 13 % 34)) + Math.sin(T * .9 + i * 1.7) * 4;
      const y = -12 - ph * 126;
      const rr = 2.2 + (i % 3) * 1.2;
      c.save(); c.globalAlpha *= k * (1 - ph * .35);
      c.strokeStyle = rgba('#bffcf2', .62); c.lineWidth = 1.5;
      c.beginPath(); c.arc(x, y, rr, 0, TAU); c.stroke();
      c.fillStyle = rgba('#e8fffb', .32);
      c.beginPath(); c.arc(x - rr * .3, y - rr * .3, rr * .28, 0, TAU); c.fill();
      c.restore();
    }
    // slow drips from the veil edges
    for (let i = 0; i < 5; i++) {
      const ph = ((T * .14 + i * .21) % 1 + 1) % 1;
      const side = i % 2 ? 1 : -1;
      const x = side * (52 + (i % 2) * 12) + Math.sin(T * .8 + i) * 2;
      const y = -22 + ph * 26;
      c.save(); c.globalCompositeOperation = 'lighter';
      c.fillStyle = rgba('#7bf0de', (1 - ph) * .52 * k);
      c.beginPath(); c.ellipse(x, y, 1.8, 3.8, 0, 0, TAU); c.fill();
      c.restore();
    }
  }

  // ============================================================
  // 6. RAN - TIDE UNBOUND
  // ============================================================
  function ranBack(c, T, k) {
    glow(c, 0, -88, 142, '#3fb6ff', .32 * k);
    glow(c, 0, -42, 108, '#1c7bd6', .16 * k);
    // flowing blue wave ribbons around both sides
    const sway = Math.sin(T * .8) * 6;
    waveRibbon(c, -146, -74 + sway, -12, -122, 20, 20, T, .2, k, '#2f9df5', '#b9eaff');
    waveRibbon(c, -152, -36 - sway, -18, -66, 14, 14, T, 1.8, k, '#1f7fe0', '#8ed8ff');
    waveRibbon(c, 146, -78 - sway, 12, -126, 20, 20, T, 3.1, k, '#2f9df5', '#b9eaff');
    waveRibbon(c, 152, -38 + sway, 18, -68, 14, 14, T, 4.6, k, '#1f7fe0', '#8ed8ff');
    tideAura(c, -7, 78, 24, T, k, '#2fa8ff', '#b9eaff');
  }
  function ranFront(c, b, T, k) {
    glow(c, 0, -86, 46, '#61c8ff', .20 * k);
    // soft lower wave ribbon curling in front of the hem
    waveRibbon(c, -82, -18, 82, -22, 10, 12, T, 2.4, k, '#3aa9ff', '#c6f1ff');
    // a few sea-mist motes near the tide
    for (let i = 0; i < 7; i++) {
      const ph = ((T * (.07 + i * .015) + i * .19) % 1 + 1) % 1;
      const x = -68 + i * 22 + Math.sin(T * 1.2 + i) * 5;
      const y = -4 - ph * 46;
      c.save(); c.globalCompositeOperation = 'lighter';
      c.fillStyle = rgba('#c6f1ff', (1 - ph * .6) * .48 * k);
      c.beginPath(); c.arc(x, y, 1.8 + (i % 2) * .8, 0, TAU); c.fill();
      c.restore();
    }
  }

  // ============================================================
  // 7. EIRVIG - WINGS AFLAME
  // ============================================================
  function eirvigBack(c, T, k) {
    glow(c, 0, -104, 146, '#ff8a3c', .30 * k);
    glow(c, 0, -144, 62, '#ffc35a', .24 * k);
    // calm warm crimson-gold halo behind the wings
    const cy = -138;
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    c.strokeStyle = rgba('#ff5a2e', .24); c.lineWidth = 12;
    c.beginPath(); c.ellipse(0, cy, 73, 46, 0, 0, TAU); c.stroke();
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = rgba('#ff9a40', .78); c.lineWidth = 4;
    c.beginPath(); c.ellipse(0, cy, 69, 43, 0, 0, TAU); c.stroke();
    c.strokeStyle = rgba('#fff0c4', .78); c.lineWidth = 1.8;
    c.beginPath(); c.ellipse(0, cy, 69, 43, 0, 0, TAU); c.stroke();
    c.restore();
    // soft small flame tongues around the top of the halo
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI + i / 6 * Math.PI;
      const x = Math.cos(a) * 69, y = cy + Math.sin(a) * 43;
      const len = 18 + (i % 3) * 5 + Math.sin(T * 4 + i) * 2.5;
      flame(c, x, y + 5, len, 7.5, (x / 69) * .5, rgba('#ff6e26', .56 * k), rgba('#ffe0a0', .78 * k), k);
    }
    // soft wing-tip flames
    for (let i = 0; i < EIRVIG_TIPS.length; i++) {
      const f = EIRVIG_TIPS[i];
      const wave = Math.sin(T * 5 + i * 1.4) * .07;
      flame(c, f[0], f[1], f[2] + Math.sin(T * 4 + i) * 3, 8.5, f[3] + wave, rgba('#ff6e20', .54 * k), rgba('#ffe6a6', .78 * k), k);
    }
  }
  function eirvigFront(c, b, T, k) {
    glow(c, 0, -98, 44, '#ffc35a', .22 * k);
    // drifting crimson-gold feathers around the wings
    for (let i = 0; i < 10; i++) {
      const ph = ((T * (.075 + (i % 4) * .014) + i * .171) % 1 + 1) % 1;
      const side = i % 2 ? 1 : -1;
      const x = side * (40 + (i * 19 % 56)) + Math.sin(T * 1.2 + i * 1.9) * 7;
      const y = -142 + ph * 122;
      const a = (1 - ph * .4) * .74 * k;
      feather(c, x, y, 13 + (i % 3) * 3, 4.2, Math.sin(T * 1.4 + i) * .7, rgba(i % 3 === 0 ? '#ffd88a' : '#ff8a3c', a), rgba('#ff5a2e', .55 * a), a);
    }
    // a few soft embers
    embers(c, T, 8, 0, -34, 86, 160, '#ffb04a', '#fff2c4', k * .85, 61);
  }

  // ============================================================
  // 8. THE IRONBLOOD - IRON UNCHAINED
  // ============================================================
  function ironbloodBack(c, T, k) {
    // soft dark halo behind the body
    darkHalo(c, 0, -132, 164, k);
    glow(c, 0, -128, 150, '#ff5a2c', .15 * k);
  }
  function ironbloodFront(c, b, T, k) {
    const pulse = .84 + .16 * Math.sin(T * 3.8);
    // hot iron inner glow at chest, shoulders and lower torso
    glow(c, 2, -150, 54, '#ff8a3a', .34 * k * pulse);
    glow(c, 0, -118, 58, '#ff6a2e', .22 * k * pulse);
    glow(c, -68, -142, 40, '#ff6a2e', .22 * k * pulse);
    glow(c, 68, -142, 40, '#ff6a2e', .22 * k * pulse);
    glow(c, 0, -88, 46, '#ff5a22', .18 * k * pulse);
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k * pulse;
    c.translate(2, -150); c.scale(22, 22);
    c.fillStyle = ironCoreGradient(c);
    c.beginPath(); c.ellipse(0, 0, 1, 27 / 22, 0, 0, TAU); c.fill();
    c.restore();
    // a few drifting sparks around the sides
    embers(c, T, 10, 0, -36, 126, 196, '#ff8a3c', '#fff0c0', k, 71);
  }

  // ============================================================
  // 9. HRIMGRIMM - STORMCROWN
  // ============================================================
  function hrimgrimBack(c, T, k) {
    glow(c, 0, -132, 152, '#ffd24f', .26 * k);
    glow(c, 0, -198, 116, '#ffb02e', .16 * k);
    // amber storm-cloud mass gathered above and behind the shoulders
    for (let i = 0; i < HRIMGRIM_CLOUDS.length; i++) {
      const q = HRIMGRIM_CLOUDS[i];
      const dx = Math.sin(T * .45 + i * 1.3) * 4;
      const dy = Math.cos(T * .38 + i * 1.7) * 2;
      stormPuff(c, q[0] + dx, q[1] + dy, q[2], k, .95);
    }
    // slow amber swirls inside the cloud mass (smooth arcs, no bolts)
    for (let i = 0; i < HRIMGRIM_SWIRLS.length; i++) {
      const q = HRIMGRIM_SWIRLS[i];
      const a = T * (.14 + i * .028) + i * 1.7;
      stormSwirl(c, q[0], q[1], q[2], a, Math.PI * 1.2, 6.5 - (i % 2) * 1.5, .42 * k, i % 2 ? '#ffe07a' : '#ffc24a');
      stormSwirl(c, q[0] + 4, q[1] + 2, q[2] * .58, a + 2.2, Math.PI * .85, 3.5, .26 * k, '#fff0b0');
    }
    softMist(c, 0, -236, 96, 26, '#3a2a12', .30 * k);
  }
  function hrimgrimFront(c, b, T, k) {
    glow(c, 0, -144, 52, '#ffe07a', .22 * k);
    // drifting amber sparks around the cloud crown
    embers(c, T, 12, 0, -32, 96, 196, '#ffd24f', '#fff8d4', k, 81);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + T * .25;
      const x = Math.cos(a) * (64 + (i % 2) * 10);
      const y = -176 + Math.sin(a) * 44;
      glow(c, x, y, 16, '#ffd24f', .26 * k);
      c.save(); c.globalCompositeOperation = 'lighter';
      c.fillStyle = rgba('#fff6c8', .72 * k * (.7 + .2 * Math.sin(T * 2.4 + i)));
      c.beginPath(); c.arc(x, y, 2.1 + (i % 2) * .8, 0, TAU); c.fill();
      c.restore();
    }
  }

  // ============================================================
  // 10. NIDHOGG - BARROW BLOOM
  // ============================================================
  function nidhoggBack(c, T, k) {
    glow(c, 0, -104, 132, '#62d84b', .24 * k);
    glow(c, 0, -26, 104, '#3fa832', .16 * k);
    // soft dark root shadows spreading low behind the wings and feet
    const sway = Math.sin(T * .8) * 2.5;
    for (let i = 0; i < NIDHOGG_BACK_ROOTS.length; i++) {
      const r = NIDHOGG_BACK_ROOTS[i];
      rootShadow(c, r.pts, k * .85, r.thick, sway, r.side);
    }
    // green low fog drifting around the base
    for (let i = 0; i < 5; i++) {
      const dx = Math.sin(T * .45 + i * 1.5) * 12;
      const y = -10 - (i % 3) * 7;
      softMist(c, -78 + i * 39 + dx, y, 44 + (i % 2) * 14, 15, '#8cf05e', (.12 + (i % 2) * .04) * k);
      softMist(c, -60 + i * 32 - dx * .5, y + 4, 34, 11, '#4fc73e', .09 * k);
    }
  }
  function nidhoggFront(c, b, T, k) {
    glow(c, 0, -150, 48, '#8cf05e', .18 * k);
    // soft root shadows curling at the feet
    rootShadow(c, [[-22, -5], [-58, -10], [-82, -24]], k * .8, 6);
    rootShadow(c, [[22, -5], [58, -10], [82, -24]], k * .8, 6);
    // rising barrow wisps around the sides
    for (let i = 0; i < 6; i++) {
      const ph = ((T * (.075 + (i % 3) * .015) + i * .173) % 1 + 1) % 1;
      const side = i % 2 ? 1 : -1;
      const x = side * (48 + (i * 13 % 36)) + Math.sin(T * 1.1 + i * 1.7) * 6;
      const y = -24 - ph * 142;
      wisp(c, x, y, 3.6 + (i % 2) * 1.2, (1 - ph * .55) * .78 * k, '#54d83a', '#efffd0');
    }
    // a few low mossy spores
    embers(c, T, 8, 0, -30, 104, 120, '#7ce85a', '#f2ffe0', k * .75, 91);
  }

  const BACK = { skarn: skarnBack, syldr: syldrBack, vargr: vargrBack, fafnir: fafnirBack, mordred: mordredBack, ran: ranBack, eirvig: eirvigBack, ironblood: ironbloodBack, hrimgrim: hrimgrimBack, nidhogg: nidhoggBack };
  const FRONT = { skarn: skarnFront, syldr: syldrFront, vargr: vargrFront, fafnir: fafnirFront, mordred: mordredFront, ran: ranFront, eirvig: eirvigFront, ironblood: ironbloodFront, hrimgrim: hrimgrimFront, nidhogg: nidhoggFront };
  /* Every painted stroke for each layer fits inside this world-space box
     (x -half..half, y -up..down), snapped to 4 px cells. The pixel pass only
     reads and rewrites that part of the 528 box; outside stays transparent. */
  const PIX_EXTENTS = {
    skarn: { back: [132, 248, 68], front: [140, 240, 36] },
    syldr: { back: [128, 220, 28], front: [128, 248, 48] },
    vargr: { back: [156, 240, 68], front: [236, 200, 16] },
    fafnir: { back: [168, 260, 72], front: [188, 200, 36] },
    mordred: { back: [136, 248, 64], front: [76, 168, 16] },
    ran: { back: [164, 236, 72], front: [88, 136, 8] },
    eirvig: { back: [152, 256, 48], front: [128, 204, 12] },
    ironblood: { back: [168, 288, 28], front: [184, 240, 32] },
    hrimgrim: { back: [168, 312, 24], front: [140, 240, 32] },
    nidhogg: { back: [204, 244, 84], front: [152, 204, 12] }
  };

  /* ---- Phase-2 pixel pass ----
     The overlay still draws into the same 528 x 528 world box around the
     boss anchor (x -264..264, y -312..216). Every 4 px world cell whose
     average alpha is 42% or more becomes one solid block: its cell colour
     in 6 quantised alpha steps. Cells under 42% stay the untouched smooth
     drawing, so soft glow, haze and Hrímgrim's curls stay smooth. */
  const PIX_BOX = 528, PIX_OX = 264, PIX_OY = 312, PIX_CELL = 4;
  const PIX_MIN_ALPHA = 0.42 * 255, PIX_ALPHA_STEPS = 6;
  let pixelLayers = null;
  function rectForExtent(ext) {
    return { x: PIX_OX - ext[0], y: PIX_OY - ext[1], w: ext[0] * 2, h: ext[1] + ext[2] };
  }
  const PIX_RECTS = {};
  for (const key in PIX_EXTENTS) PIX_RECTS[key] = { back: rectForExtent(PIX_EXTENTS[key].back), front: rectForExtent(PIX_EXTENTS[key].front) };
  const FULL_RECT = { x: 0, y: 0, w: PIX_BOX, h: PIX_BOX };

  function canvasFactory() {
    if (typeof HTMLCanvasElement === 'undefined' || typeof document === 'undefined') return null;
    return document.createElement ? document : null;
  }
  function pixelLayer(doc) {
    try {
      const cv = doc.createElement('canvas');
      cv.width = PIX_BOX; cv.height = PIX_BOX;
      const g = cv.getContext && cv.getContext('2d');
      return g ? [cv, g] : null;
    } catch (err) { return null; }
  }
  function offscreenLayers() {
    if (pixelLayers) return pixelLayers;
    const doc = canvasFactory();
    if (!doc) return null;
    const s = pixelLayer(doc), b = pixelLayer(doc);
    if (!s || !b) return null;
    if (!s[1].getImageData || !b[1].putImageData || !b[1].createImageData) return null;
    const pair = { smooth: s[0], block: b[0], sg: s[1], bg: b[1], img: null, out32: null };
    pair.img = b[1].createImageData(PIX_BOX, PIX_BOX);
    pair.out32 = pair.img ? new Uint32Array(pair.img.data.buffer, pair.img.data.byteOffset, pair.img.data.byteLength >> 2) : null;
    pixelLayers = pair;
    return pixelLayers;
  }

  function cellBlock(src, w, cx, cy) {
    let sumA = 0, sumR = 0, sumG = 0, sumB = 0;
    for (let y = 0; y < PIX_CELL; y++) {
      let idx = ((cy + y) * w + cx) * 4;
      for (let x = 0; x < PIX_CELL; x++, idx += 4) {
        const a = src[idx + 3];
        sumA += a; sumR += src[idx] * a; sumG += src[idx + 1] * a; sumB += src[idx + 2] * a;
      }
    }
    const avgA = sumA / (PIX_CELL * PIX_CELL);
    if (avgA < PIX_MIN_ALPHA || sumA <= 0) return null;
    const q = Math.max(1, Math.min(PIX_ALPHA_STEPS, Math.round(avgA / 255 * PIX_ALPHA_STEPS)));
    return [
      Math.round(sumR / sumA), Math.round(sumG / sumA), Math.round(sumB / sumA),
      Math.round(q / PIX_ALPHA_STEPS * 255)
    ];
  }
  function fillCell(out, w, cx, cy, col) {
    for (let y = 0; y < PIX_CELL; y++) {
      let idx = ((cy + y) * w + cx) * 4;
      for (let x = 0; x < PIX_CELL; x++, idx += 4) {
        out[idx] = col[0]; out[idx + 1] = col[1]; out[idx + 2] = col[2]; out[idx + 3] = col[3];
      }
    }
  }
  const LITTLE_ENDIAN = (() => {
    const b = new ArrayBuffer(4);
    new Uint32Array(b)[0] = 0x01020304;
    return new Uint8Array(b)[0] === 4;
  })();
  /* Pack one 4x4 source cell into one little-endian RGBA word, or 0 when the
     cell stays smooth. Keeps the exact threshold, averaging and 6-step alpha. */
  function cellPacked(src, w, sx, sy) {
    let sumA = 0, sumR = 0, sumG = 0, sumB = 0;
    for (let y = 0; y < PIX_CELL; y++) {
      let idx = ((sy + y) * w + sx) * 4;
      for (let x = 0; x < PIX_CELL; x++, idx += 4) {
        const a = src[idx + 3];
        sumA += a; sumR += src[idx] * a; sumG += src[idx + 1] * a; sumB += src[idx + 2] * a;
      }
    }
    if (sumA < PIX_MIN_ALPHA * PIX_CELL * PIX_CELL) return 0;
    const q = Math.max(1, Math.min(PIX_ALPHA_STEPS, Math.round((sumA / (PIX_CELL * PIX_CELL)) / 255 * PIX_ALPHA_STEPS)));
    const r = Math.round(sumR / sumA), g = Math.round(sumG / sumA), b = Math.round(sumB / sumA);
    const a = Math.round(q / PIX_ALPHA_STEPS * 255);
    return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
  function writeBlock(out32, w, sx, sy, word) {
    let i = sy * w + sx;
    for (let y = 0; y < PIX_CELL; y++) {
      out32[i] = word; out32[i + 1] = word; out32[i + 2] = word; out32[i + 3] = word;
      i += w;
    }
  }
  function pixelateFast(out32, src, w, h) {
    out32.fill(0);
    const cols = w >> 2, rows = h >> 2;
    for (let by = 0; by < rows; by++) {
      for (let bx = 0; bx < cols; bx++) {
        const word = cellPacked(src, w, bx * PIX_CELL, by * PIX_CELL);
        if (word) writeBlock(out32, w, bx * PIX_CELL, by * PIX_CELL, word);
      }
    }
  }
  function pixelateRect(out32, outW, src, srcW, sw, sh, ox, oy) {
    const cols = sw >> 2, rows = sh >> 2;
    for (let by = 0; by < rows; by++) {
      for (let bx = 0; bx < cols; bx++) {
        const word = cellPacked(src, srcW, bx * PIX_CELL, by * PIX_CELL);
        if (word) writeBlock(out32, outW, ox + bx * PIX_CELL, oy + by * PIX_CELL, word);
      }
    }
  }
  function pixelateSlow(out, src, w, h) {
    for (let cy = 0; cy < h; cy += PIX_CELL) {
      for (let cx = 0; cx < w; cx += PIX_CELL) {
        const col = cellBlock(src, w, cx, cy);
        if (col) fillCell(out, w, cx, cy, col);
      }
    }
  }
  function pixelateInto(out, src, w, h, out32) {
    if (LITTLE_ENDIAN && (w & 3) === 0 && (h & 3) === 0) {
      pixelateFast(out32 || new Uint32Array(out.buffer, out.byteOffset, out.byteLength >> 2), src, w, h);
      return;
    }
    pixelateSlow(out, src, w, h);
  }
  function pixelateRGBA(src, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    pixelateInto(out, src, w, h, null);
    return out;
  }

  function paintLayer(g, b, T, k, table, fn) {
    if (table === BACK) fn(g, T, k);
    else fn(g, b, T, k);
  }
  function drawDirect(c, b, T, k, table, fn) {
    c.save();
    c.scale(b.faceX || 1, 1);
    paintLayer(c, b, T, k, table, fn);
    c.restore();
  }
  function drawSmooth(sg, c, b, T, k, table, fn) {
    sg.save();
    try {
      if (sg.setTransform) sg.setTransform(1, 0, 0, 1, 0, 0);
      sg.globalAlpha = 1;
      sg.globalCompositeOperation = 'source-over';
      if (sg.clearRect) sg.clearRect(0, 0, PIX_BOX, PIX_BOX);
      sg.globalAlpha = clamp(baseAlpha(c), 0, 1);
      sg.translate(PIX_OX, PIX_OY);
      sg.scale(b.faceX || 1, 1);
      paintLayer(sg, b, T, k, table, fn);
    } finally { sg.restore(); }
  }
  function blitLayers(c, pair) {
    c.save();
    c.globalAlpha = 1;
    c.imageSmoothingEnabled = false;
    c.drawImage(pair.smooth, -PIX_OX, -PIX_OY);
    c.imageSmoothingEnabled = false;
    c.drawImage(pair.block, -PIX_OX, -PIX_OY);
    c.restore();
  }

  function paintBlocks(pair, b, side, sg) {
    const r = (PIX_RECTS[b.key] && PIX_RECTS[b.key][side]) || FULL_RECT;
    const src = sg.getImageData(r.x, r.y, r.w, r.h);
    if (pair.img && pair.out32) {
      pair.out32.fill(0);
      pixelateRect(pair.out32, PIX_BOX, src.data, r.w, r.w, r.h, r.x, r.y);
      pair.bg.putImageData(pair.img, 0, 0);
      return;
    }
    if (pair.bg.clearRect) pair.bg.clearRect(0, 0, PIX_BOX, PIX_BOX);
    const img = pair.bg.createImageData(r.w, r.h);
    pixelateInto(img.data, src.data, r.w, r.h, null);
    pair.bg.putImageData(img, 0, 0, r.x, r.y, r.w, r.h);
  }
  function drawLayer(c, b, t, table, side) {
    if (!isOn(b)) return;
    const fn = table[b.key];
    if (!fn) return;
    const isCalm = calm();
    const T = isCalm ? 0 : t;
    const k = phaseK(b, isCalm);
    const pair = offscreenLayers();
    if (!pair) { drawDirect(c, b, T, k, table, fn); return; }
    drawSmooth(pair.sg, c, b, T, k, table, fn);
    paintBlocks(pair, b, side, pair.sg);
    blitLayers(c, pair);
  }
  function draw(c, b, t) { drawLayer(c, b, t, FRONT, 'front'); }

  IB.BossTransform = {
    drawBack: function (c, b, t) { drawLayer(c, b, t, BACK, 'back'); },
    drawFront: draw,
    draw: draw,
    tintSprite: tintSprite,
    isOn: isOn,
    pixelateRGBA: pixelateRGBA
  };
})();
