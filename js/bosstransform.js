/**
 * @file IRONBLOOD - bosstransform.js
 * Visual 50% boss transformations from the boss transformation study sheet.
 * These are drawing overlays only: they read phase 2 and never change hit
 * areas, damage, timing or ground markers. The host controls the toggle and
 * syncs it to guests on the boss snapshot (tf).
 */
(function () {
  'use strict';
  const IB = (window.IB = window.IB || {});
  const TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function ease(t) { return t * t * (3 - 2 * t); }
  function hexRgb(hex) {
    const h = String(hex || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(h)) return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    return [255, 255, 255];
  }
  function rgba(hex, a) {
    const c = hexRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(a == null ? 1 : a, 0, 1) + ')';
  }
  function calm() {
    return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function bgNoise(i) {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function glow(c, x, y, r, col, a) {
    if (!(a > 0) || !(r > 0)) return;
    c.save();
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(col, a));
    g.addColorStop(.48, rgba(col, a * .36));
    g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.restore();
  }
  function smoothPath(c, pts) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const l = pts[pts.length - 1];
    c.lineTo(l[0], l[1]);
  }
  // Bright fissure with a wide soft glow underneath and a white-hot centre.
  function hotLine(c, pts, col, hot, w, a) {
    if (!(a > 0) || pts.length < 2) return;
    w = w || 4;
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba(col, a * .44); c.lineWidth = w * 3.4;
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.stroke();
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = rgba(col, a * .95); c.lineWidth = w * 1.15;
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.stroke();
    c.strokeStyle = rgba(hot, a); c.lineWidth = Math.max(1.1, w * .42);
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.stroke();
    c.restore();
  }
  function crystal(c, x, y, w, h, rot, col, hot, edge, a) {
    c.save();
    c.translate(x, y); c.rotate(rot || 0); c.globalAlpha *= clamp(a == null ? 1 : a, 0, 1);
    const g = c.createLinearGradient(-w, -h, w, h);
    g.addColorStop(0, col); g.addColorStop(.55, hot); g.addColorStop(1, col);
    c.fillStyle = g;
    c.strokeStyle = edge; c.lineWidth = 2.4; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(0, -h); c.lineTo(w, -h * .18); c.lineTo(w * .62, h * .72); c.lineTo(0, h); c.lineTo(-w * .62, h * .72); c.lineTo(-w, -h * .18); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.82)'; c.lineWidth = Math.max(1, w * .13);
    c.beginPath(); c.moveTo(-w * .25, -h * .62); c.lineTo(-w * .5, -h * .12); c.lineTo(-w * .3, h * .38); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.42)';
    c.beginPath(); c.moveTo(w * .1, -h * .72); c.lineTo(w * .52, -h * .16); c.lineTo(w * .28, -h * .04); c.closePath(); c.fill();
    c.restore();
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
    const g = c.createRadialGradient(x - r * .3, y - r * .35, r * .1, x, y, r);
    g.addColorStop(0, hot); g.addColorStop(.5, col); g.addColorStop(1, edge);
    c.fillStyle = g; c.strokeStyle = edge; c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.78)';
    c.beginPath(); c.arc(x - r * .32, y - r * .34, r * .26, 0, TAU); c.fill();
    c.restore();
  }
  function star(c, x, y, r, col, a) {
    if (!(a > 0)) return;
    c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba(col, a); c.lineWidth = 2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke();
    c.fillStyle = rgba('#ffffff', a * .85); c.beginPath(); c.arc(x, y, Math.max(1.2, r * .25), 0, TAU); c.fill();
    c.restore();
  }
  function lightning(c, pts, col, hot, w, a, T, seed, jitter) {
    if (!(a > 0) || pts.length < 2) return;
    const q = pts.map(function (p, i) {
      if (i === 0 || i === pts.length - 1) return p;
      const j = Math.sin(T * 19 + seed * 2.7 + i * 2.13) * (jitter == null ? 5 : jitter);
      return [p[0] + j, p[1] + j * .45];
    });
    hotLine(c, q, col, hot, w, a);
  }
  function chain(c, pts, col, hot, a, step, linkW) {
    if (!(a > 0)) return;
    step = step || 21; linkW = linkW || 1;
    c.save(); c.globalCompositeOperation = 'source-over';
    let carry = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a0 = pts[i], b0 = pts[i + 1];
      const dx = b0[0] - a0[0], dy = b0[1] - a0[1], len = Math.hypot(dx, dy) || 1;
      const ang = Math.atan2(dy, dx);
      let s = carry;
      while (s < len) {
        const x = a0[0] + dx * (s / len), y = a0[1] + dy * (s / len);
        c.save(); c.translate(x, y); c.rotate(ang + (Math.round(s / step) % 2 ? .22 : -.08));
        c.globalAlpha = clamp(a, 0, 1);
        c.strokeStyle = 'rgba(12,7,5,.9)'; c.lineWidth = 7 * linkW;
        c.beginPath(); c.ellipse(0, 0, step * .52, step * .25, 0, 0, TAU); c.stroke();
        c.strokeStyle = col; c.lineWidth = 4.2 * linkW;
        c.beginPath(); c.ellipse(0, 0, step * .52, step * .25, 0, 0, TAU); c.stroke();
        c.strokeStyle = rgba(hot, .9); c.lineWidth = 1.4 * linkW;
        c.beginPath(); c.ellipse(0, 0, step * .42, step * .18, 0, 0, TAU); c.stroke();
        c.restore();
        s += step; carry = s - len;
      }
    }
    c.restore();
  }
  function embers(c, T, n, cx, cy, rx, ry, col, hot, a, seed) {
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const ph = ((T * (.18 + bgNoise(i + seed) * .16) + bgNoise(i * 3 + seed)) % 1 + 1) % 1;
      const x = cx + Math.sin(i * 4.7 + T * 1.3 + seed) * rx + (bgNoise(i + 17 + seed) - .5) * rx * .85;
      const y = cy - ph * ry;
      const r = Math.max(.7, (2.3 + bgNoise(i + 5 + seed) * 1.4) * (1 - ph * .55));
      c.fillStyle = rgba(i % 4 === 0 ? hot : col, (1 - ph) * .78 * a);
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    }
    c.restore();
  }
  function groundRing(c, y, rx, ry, col, hot, a, t) {
    if (!(a > 0)) return;
    c.save(); c.globalCompositeOperation = 'lighter'; c.translate(0, y); c.scale(1, ry / rx);
    c.strokeStyle = rgba(col, a * .35); c.lineWidth = 12;
    c.beginPath(); c.arc(0, 0, rx + Math.sin(t * 3) * 2, 0, TAU); c.stroke();
    c.strokeStyle = rgba(col, a * .9); c.lineWidth = 4;
    c.beginPath(); c.arc(0, 0, rx, 0, TAU); c.stroke();
    c.strokeStyle = rgba(hot, a * .85); c.lineWidth = 1.8;
    c.setLineDash([10, 14]);
    c.beginPath(); c.arc(0, 0, rx * .82, 0, TAU); c.stroke();
    c.setLineDash([]);
    c.restore();
  }

  const TINT = {
    skarn: { col: '#ff7a2e', a: .52, wash: .74 },
    syldr: { col: '#a45cff', a: .46, wash: .68 },
    vargr: { col: '#7fdcff', a: .52, wash: .72 },
    fafnir: { col: '#ff5a2c', a: .46, wash: .68 },
    mordred: { col: '#2fe4c8', a: .46, wash: .68 },
    ran: { col: '#4bb8ff', a: .48, wash: .7 },
    eirvig: { col: '#ffb04a', a: .52, wash: .72 },
    ironblood: { col: '#ff6a32', a: .38, wash: .64 },
    hrimgrim: { col: '#ffd24f', a: .5, wash: .72 },
    nidhogg: { col: '#69e24f', a: .48, wash: .7 }
  };
  const tintCache = Object.create(null);

  function isOn(b) {
    return !!(b && b.phase === 2 && b.state !== 'dying' && b.transformOn !== false);
  }
  function phaseK(b, isCalm) {
    if (isCalm) return 1;
    if (b && b.state === 'cast' && b.act === 'rage' && typeof b.castT === 'number') {
      return ease(clamp(b.castT / .55, 0, 1));
    }
    return 1;
  }
  function tintCanvas(cfg, d, src, sy, key) {
    if (tintCache[key]) return tintCache[key];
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
      tintCache[key] = cv;
      return cv;
    } catch (err) { return null; }
  }
  function tintSprite(c, id, d, src, sy, key, b, t) {
    if (!isOn(b)) return;
    const cfg = TINT[id];
    if (!cfg) return;
    const cv = tintCanvas(cfg, d, src, sy, id + ':' + key + ':' + d.cw + 'x' + d.ch);
    if (!cv) return;
    const isCalm = calm();
    const T = isCalm ? 0 : t;
    const k = phaseK(b, isCalm);
    const pulse = .92 + .08 * Math.sin(T * 5);
    c.save();
    c.imageSmoothingEnabled = false;
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = Math.min(1, (c.globalAlpha || 1) * Math.max(0, cfg.a * k * pulse));
    c.drawImage(cv, -d.ax * d.s, -d.ay * d.s, d.cw * d.s, d.ch * d.s);
    c.restore();
  }

  // ============================================================
  // 1. SKARN - MOLTEN CORE
  // ============================================================
  function skarnBack(c, T, k) {
    glow(c, -2, -108, 122, '#ff7a2e', .36 * k);
    glow(c, -72, -184, 42, '#ff8a32', .28 * k);
    glow(c, 78, -172, 44, '#ff8a32', .28 * k);
  }
  function skarnFront(c, b, T, k) {
    glow(c, -4, -132, 42, '#ffb04a', .38 * k);
    const cracks = [
      [[-30, -198], [-14, -180], [2, -188], [14, -168], [0, -150]],
      [[-28, -164], [-8, -146], [-20, -124], [4, -106], [-10, -82], [14, -58], [0, -30]],
      [[4, -106], [28, -120], [42, -100], [62, -112]],
      [[-20, -124], [-42, -112], [-58, -126]],
      [[-6, -64], [-30, -46], [-20, -18]],
      [[14, -58], [38, -44], [30, -16]]
    ];
    cracks.forEach(function (p, i) { hotLine(c, p, '#ff6a20', '#fff0b8', i < 2 ? 5 : 3.6, k); });
    // molten chest core
    c.save(); c.globalAlpha *= k;
    c.fillStyle = rgba('#ffd27a', .95);
    c.beginPath(); c.ellipse(-2, -128, 8, 12, .1, 0, TAU); c.fill();
    c.fillStyle = rgba('#fff7dc', .95);
    c.beginPath(); c.ellipse(-2, -128, 4, 7, .1, 0, TAU); c.fill();
    c.restore();
    // floating molten crystal shards
    const shards = [[-76, -188, 15, 27, -.35], [79, -172, 17, 30, .42], [-88, -108, 13, 23, -.18], [90, -120, 14, 25, .25], [66, -72, 12, 22, .55]];
    shards.forEach(function (s, i) {
      const dy = Math.sin(T * 2.2 + i * 1.7) * 4;
      const dx = Math.cos(T * 1.4 + i * 2.1) * 2;
      glow(c, s[0] + dx, s[1] + dy, 34, '#ff8a32', .28 * k);
      crystal(c, s[0] + dx, s[1] + dy, s[2], s[3], s[4] + Math.sin(T * 1.8 + i) * .08, '#d94416', '#ffb34e', '#3a130a', k);
    });
    embers(c, T, 16, 0, -32, 96, 200, '#ff8a32', '#ffe3a0', k, 3);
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
    // Three orbiting ash wisps
    const orbs = [[-64, -114, 0], [65, -100, 1.4], [50, -57, 2.6]];
    orbs.forEach(function (o, i) {
      const dy = Math.sin(T * 2 + i * 1.8) * 4;
      const dx = Math.cos(T * 1.5 + i * 2.2) * 3;
      const x = o[0] + dx, y = o[1] + dy;
      glow(c, x, y + 10, 18, '#a55cff', .36 * k);
      c.save(); c.globalAlpha *= k;
      c.strokeStyle = rgba('#b67aff', .7); c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y + 9); c.quadraticCurveTo(x + 2, y + 20, x - 2, y + 28 + Math.sin(T * 3 + i) * 2); c.stroke();
      c.restore();
      orb(c, x, y, 9, '#8d4fe8', '#f0dcff', '#3d1c76', k * (.85 + .1 * Math.sin(T * 3 + i)));
    });
    embers(c, T, 10, 0, -44, 72, 180, '#b77cff', '#f2e4ff', k * .9, 11);
  }

  // ============================================================
  // 3. VARGR - SHED THE ICE
  // ============================================================
  function vargrBack(c, T, k) {
    glow(c, -8, -78, 138, '#7fd8ff', .42 * k);
    // mist at paws
    for (let i = 0; i < 4; i++) {
      const ph = ((T * .22 + i * .23) % 1 + 1) % 1;
      c.save(); c.globalAlpha *= k;
      c.fillStyle = rgba('#bdefff', (1 - ph) * .2);
      c.beginPath(); c.ellipse(-78 + i * 45, -8 - ph * 18, 22 + ph * 10, 7 + ph * 4, 0, 0, TAU); c.fill();
      c.restore();
    }
    // floating ice shards above the back
    const shards = [[-82, -158, 11, 23, -.3], [-52, -182, 13, 28, -.18], [-17, -194, 15, 32, -.04], [19, -192, 14, 31, .08], [53, -178, 12, 27, .22], [80, -153, 10, 21, .36]];
    shards.forEach(function (s, i) {
      const dy = Math.sin(T * 2.1 + i * 1.4) * 5;
      const dx = Math.cos(T * 1.4 + i * 1.9) * 2;
      glow(c, s[0] + dx, s[1] + dy, 32, '#9fe6ff', .32 * k);
      crystal(c, s[0] + dx, s[1] + dy, s[2], s[3], s[4] + Math.sin(T * 1.5 + i) * .09, '#59b7e8', '#e9fbff', '#0e3a52', k);
    });
  }
  function vargrFront(c, b, T, k) {
    glow(c, -12, -82, 46, '#9fe6ff', .28 * k);
    hotLine(c, [[-66, -98], [-44, -113], [-23, -100], [0, -115], [22, -102], [45, -115], [68, -98]], '#52b8ee', '#ffffff', 4.2, k);
    hotLine(c, [[-40, -78], [-22, -90], [-2, -79]], '#52b8ee', '#ffffff', 3, k);
    hotLine(c, [[16, -72], [34, -86], [54, -74]], '#52b8ee', '#ffffff', 3, k);
    hotLine(c, [[-18, -32], [0, -42], [18, -32]], '#52b8ee', '#ffffff', 2.8, k);
    // frost spines along the back (white-cyan triangles)
    c.save(); c.globalAlpha *= k;
    [[-28, -118, 15], [4, -125, 18], [36, -120, 14]].forEach(function (s) {
      c.fillStyle = rgba('#dff8ff', .95); c.strokeStyle = rgba('#1b5c80', .95); c.lineWidth = 2;
      c.beginPath(); c.moveTo(s[0] - 8, s[1]); c.lineTo(s[0], s[1] - s[2]); c.lineTo(s[0] + 8, s[1]); c.closePath(); c.fill(); c.stroke();
    });
    c.restore();
    embers(c, T, 13, -4, -30, 94, 160, '#a9e9ff', '#ffffff', k, 21);
  }

  // ============================================================
  // 4. FAFNIR - TWIN MAW
  // ============================================================
  function fafnirBack(c, T, k) {
    glow(c, -14, -92, 176, '#ff4a24', .34 * k);
    // second neck rising behind the main body
    c.save();
    c.globalAlpha *= k; c.lineCap = 'round'; c.lineJoin = 'round';
    const neck = [[34, -112], [54, -142], [44, -174], [16, -198]];
    for (const pass of [0, 1, 2, 3]) {
      smoothPath(c, neck);
      if (pass === 0) { c.strokeStyle = 'rgba(22,4,5,.95)'; c.lineWidth = 29; }
      else if (pass === 1) { c.strokeStyle = '#7d130e'; c.lineWidth = 21; }
      else if (pass === 2) { c.strokeStyle = '#c92715'; c.lineWidth = 12; }
      else { c.strokeStyle = rgba('#ff9650', .8); c.lineWidth = 4; }
      c.stroke();
    }
    // head (turned toward the main head side)
    c.translate(12, -201); c.rotate(-.22);
    const hg = c.createLinearGradient(-42, -24, 22, 22);
    hg.addColorStop(0, '#e23a18'); hg.addColorStop(.55, '#a61d12'); hg.addColorStop(1, '#4d0a0a');
    c.fillStyle = hg; c.strokeStyle = 'rgba(24,4,5,.96)'; c.lineWidth = 3.4; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(26, 15); c.lineTo(22, -3); c.lineTo(10, -15); c.lineTo(-7, -18); c.lineTo(-24, -11); c.lineTo(-41, -5); c.lineTo(-50, 4); c.lineTo(-36, 11); c.lineTo(-25, 8); c.lineTo(-14, 14); c.lineTo(-2, 9); c.lineTo(-7, 21); c.lineTo(9, 23); c.closePath();
    c.fill(); c.stroke();
    // hot lower jaw / throat glow
    glow(c, -31, 8, 25, '#ff5a1e', .85);
    c.save(); c.globalAlpha *= .95;
    c.fillStyle = '#ffb247'; c.beginPath(); c.ellipse(-31, 8, 9, 3.4, -.08, 0, TAU); c.fill();
    c.fillStyle = '#fff0b8'; c.beginPath(); c.ellipse(-31, 8, 5, 1.5, -.08, 0, TAU); c.fill();
    c.restore();
    // teeth
    c.fillStyle = '#f1e5c6'; c.strokeStyle = 'rgba(24,4,5,.9)'; c.lineWidth = 1.4;
    for (const tt of [[-38, 8, 8], [-29, 9, 7], [-20, 10, 7]]) {
      c.beginPath(); c.moveTo(tt[0] - 3.4, tt[1]); c.lineTo(tt[0], tt[1] + tt[2]); c.lineTo(tt[0] + 3.4, tt[1]); c.closePath(); c.fill(); c.stroke();
    }
    for (const tt of [[-34, 4, -7], [-25, 5, -6], [-16, 7, -5]]) {
      c.beginPath(); c.moveTo(tt[0] - 3, tt[1]); c.lineTo(tt[0], tt[1] + tt[2]); c.lineTo(tt[0] + 3, tt[1]); c.closePath(); c.fill(); c.stroke();
    }
    // crest horn and burning eye
    c.fillStyle = '#8b1710'; c.strokeStyle = 'rgba(24,4,5,.95)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(6, -14); c.lineTo(18, -34); c.lineTo(16, -12); c.closePath(); c.fill(); c.stroke();
    glow(c, -6, -6, 13, '#ffd24f', .85);
    c.fillStyle = '#fff3b4'; c.beginPath(); c.ellipse(-6, -6, 4.2, 2.6, -.18, 0, TAU); c.fill();
    c.fillStyle = '#4a1606'; c.beginPath(); c.ellipse(-5, -6, 1.1, 2.4, -.18, 0, TAU); c.fill();
    c.restore();
  }
  function fafnirFront(c, b, T, k) {
    // main jaw heat and body fissures
    glow(c, -128, -72, 34, '#ff5a1e', .46 * k);
    glow(c, -18, -88, 52, '#ff6a26', .28 * k);
    const cracks = [
      [[-116, -64], [-92, -80], [-70, -66], [-46, -86], [-20, -72], [8, -92], [38, -80], [68, -68], [100, -74]],
      [[-92, -80], [-84, -102], [-64, -112]],
      [[-46, -86], [-36, -108], [-18, -118]],
      [[8, -92], [16, -114], [34, -124]],
      [[68, -68], [82, -48], [70, -30]],
      [[-20, -72], [-12, -46], [-26, -28]],
      [[38, -80], [48, -54], [36, -34]]
    ];
    cracks.forEach(function (p, i) { hotLine(c, p, '#ff5a24', '#ffe0a0', i === 0 ? 5.4 : 3.4, k); });
    // ember flecks and small fire tongues along the wings
    flame(c, -40, -126, 22, 8, -.22, rgba('#ff5a20', .48 * k), rgba('#ffd27a', .72 * k), k);
    flame(c, 34, -132, 24, 8, .18, rgba('#ff5a20', .48 * k), rgba('#ffd27a', .72 * k), k);
    embers(c, T, 16, -8, -36, 150, 170, '#ff7a32', '#ffe9b8', k, 31);
  }

  // ============================================================
  // 5. MORDRED - DROWNED CROWN
  // ============================================================
  function anchor(c, x, topY, botY, s, k) {
    c.save(); c.globalCompositeOperation = 'lighter'; c.translate(x, 0); c.globalAlpha *= k;
    glow(c, 0, (topY + botY) / 2, 46, '#2fe0c8', .25);
    c.restore();
    c.save(); c.translate(x, 0); c.scale(s, s); c.globalAlpha *= k; c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(3,24,22,.95)'; c.lineWidth = 9;
    c.beginPath(); c.moveTo(0, botY); c.lineTo(0, topY + 11); c.stroke();
    c.strokeStyle = '#1f8d7c'; c.lineWidth = 5.5;
    c.beginPath(); c.moveTo(0, botY); c.lineTo(0, topY + 11); c.stroke();
    c.strokeStyle = 'rgba(132,255,236,.82)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-1.6, botY + 4); c.lineTo(-1.6, topY + 14); c.stroke();
    c.strokeStyle = 'rgba(3,24,22,.95)'; c.lineWidth = 8;
    c.beginPath(); c.arc(0, topY, 11, 0, TAU); c.stroke();
    c.strokeStyle = '#36cbb4'; c.lineWidth = 4.6;
    c.beginPath(); c.arc(0, topY, 11, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(160,255,240,.9)'; c.lineWidth = 1.6;
    c.beginPath(); c.arc(0, topY, 8.6, 0, TAU); c.stroke();
    // crossbar and curved flukes
    for (const pass of [0, 1]) {
      c.strokeStyle = pass ? '#36cbb4' : 'rgba(3,24,22,.95)'; c.lineWidth = pass ? 4.6 : 8;
      c.beginPath(); c.moveTo(-15, topY + 22); c.lineTo(15, topY + 22); c.stroke();
      c.beginPath(); c.moveTo(-21, topY + 46); c.quadraticCurveTo(0, topY + 42, 21, topY + 46); c.stroke();
      c.beginPath(); c.moveTo(0, botY); c.quadraticCurveTo(-25, botY - 4, -24, botY - 28); c.stroke();
      c.beginPath(); c.moveTo(0, botY); c.quadraticCurveTo(25, botY - 4, 24, botY - 28); c.stroke();
    }
    for (const sgn of [-1, 1]) {
      c.fillStyle = '#4fe5d0'; c.strokeStyle = 'rgba(3,24,22,.95)'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(sgn * 24, botY - 30); c.lineTo(sgn * 34, botY - 22); c.lineTo(sgn * 21, botY - 17); c.closePath(); c.fill(); c.stroke();
    }
    c.restore();
  }
  function mordredBack(c, T, k) {
    glow(c, -4, -98, 132, '#2fe0c8', .38 * k);
    anchor(c, -76, -178, -24, .92, k);
    anchor(c, 63, -166, -22, .82, k);
    // ghost-fire crown behind the head
    const cx = -8, cy = -186;
    glow(c, cx, cy - 8, 44, '#48f0d6', .42 * k);
    for (let i = 0; i < 5; i++) {
      const x = cx - 24 + i * 12;
      const len = 24 + (i % 2 ? 11 : 0) + Math.sin(T * 5 + i * 1.7) * 4;
      flame(c, x, cy + 2, len, 7.5, (i - 2) * .04, rgba('#2fe0c8', .76 * k), rgba('#e6fff8', .95 * k), k);
    }
  }
  function mordredFront(c, b, T, k) {
    groundRing(c, -7, 59, 16, '#2fe0c8', '#d6fff8', .72 * k, T);
    glow(c, -10, -126, 40, '#58f0d8', .3 * k);
    const cracks = [
      [[-12, -162], [-6, -144], [-14, -124], [-2, -104], [-10, -82]],
      [[-6, -144], [10, -138], [20, -124]],
      [[-14, -124], [-28, -116], [-32, -100]],
      [[30, -118], [40, -100], [32, -80], [40, -62]],
      [[-30, -72], [-38, -50], [-28, -28]]
    ];
    cracks.forEach(function (p, i) { hotLine(c, p, '#20cdb6', '#e8fffb', i === 0 ? 4.6 : 3.2, k); });
    // bubbles and mist
    for (let i = 0; i < 8; i++) {
      const ph = ((T * (.18 + i * .025) + i * .17) % 1 + 1) % 1;
      const x = -46 + i * 14 + Math.sin(T * 2 + i) * 6;
      const y = -20 - ph * 112;
      c.save(); c.globalAlpha *= k * (1 - ph * .45);
      c.strokeStyle = rgba('#bffcf2', .72); c.lineWidth = 1.6;
      c.beginPath(); c.arc(x, y, 2.4 + (i % 3) * 1.2, 0, TAU); c.stroke();
      c.restore();
    }
    embers(c, T, 10, -4, -34, 66, 150, '#65f2da', '#eefffb', k * .85, 41);
  }

  // ============================================================
  // 6. RAN - TIDE UNBOUND
  // ============================================================
  function waterArm(c, pts, col, hot, a) {
    c.save(); c.globalAlpha *= clamp(a, 0, 1); c.lineCap = 'round'; c.lineJoin = 'round';
    for (const pass of [0, 1, 2, 3]) {
      smoothPath(c, pts);
      if (pass === 0) { c.strokeStyle = 'rgba(4,22,54,.92)'; c.lineWidth = 20; }
      else if (pass === 1) { c.strokeStyle = '#1766c4'; c.lineWidth = 14; }
      else if (pass === 2) { c.strokeStyle = col; c.lineWidth = 8; }
      else { c.strokeStyle = rgba(hot, .85); c.lineWidth = 2.6; }
      c.stroke();
    }
    c.restore();
  }
  function ranBack(c, T, k) {
    glow(c, 0, -88, 142, '#3fb6ff', .4 * k);
    // whirlpool around the base
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k; c.translate(0, -7); c.scale(1, .3);
    for (let i = 0; i < 3; i++) {
      c.strokeStyle = rgba(i === 1 ? '#d6f7ff' : '#42b9ff', (.78 - i * .16) * k);
      c.lineWidth = 4 - i * .6; c.setLineDash(i === 0 ? [] : [18, 13]);
      c.beginPath(); c.arc(0, 0, 70 - i * 12 + Math.sin(T * 2.2 + i) * 2, T * (.45 + i * .12), T * (.45 + i * .12) + TAU * .68); c.stroke();
    }
    c.restore();
    // two water arms rising either side
    const sway = Math.sin(T * 2.1) * 5;
    waterArm(c, [[-44, -12], [-80, -42], [-96, -88], [-80, -132 + sway], [-62, -146 + sway]], '#36a9ff', '#d6f7ff', k);
    waterArm(c, [[44, -12], [78, -46], [95, -92], [82, -128 - sway], [66, -144 - sway]], '#36a9ff', '#d6f7ff', k);
    // curled tips
    for (const sgn of [-1, 1]) {
      const tx = sgn * 63, ty = -148 + (sgn < 0 ? sway : -sway);
      c.save(); c.globalAlpha *= k; c.strokeStyle = '#7fd8ff'; c.lineWidth = 6; c.lineCap = 'round';
      c.beginPath(); c.arc(tx, ty, 9, sgn < 0 ? -.2 : 2.5, sgn < 0 ? 3.2 : 5.9); c.stroke();
      c.restore();
      glow(c, tx, ty, 22, '#8adcff', .4 * k);
    }
  }
  function ranFront(c, b, T, k) {
    glow(c, 0, -84, 48, '#61c8ff', .28 * k);
    // orbiting droplets and beads
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU + T * .7;
      const x = Math.cos(a) * (64 + (i % 3) * 9);
      const y = -82 + Math.sin(a) * (48 + (i % 2) * 8);
      const rr = 3.4 + (i % 3) * 1.1;
      orb(c, x, y, rr, '#3da8f5', '#e4f8ff', '#0b3b78', k * (.76 + .14 * Math.sin(T * 3 + i)));
    }
    // wave highlights on the robe and sword
    hotLine(c, [[-26, -118], [-4, -132], [16, -116], [8, -86], [22, -60]], '#4fc2ff', '#ffffff', 3.6, k);
    hotLine(c, [[-46, -146], [-58, -122], [-48, -98]], '#4fc2ff', '#ffffff', 3, k);
    hotLine(c, [[24, -68], [11, -44], [22, -22]], '#4fc2ff', '#ffffff', 3, k);
    for (let i = 0; i < 10; i++) {
      const ph = ((T * (.18 + i * .02) + i * .11) % 1 + 1) % 1;
      c.save(); c.globalAlpha *= k * (1 - ph * .5);
      c.strokeStyle = rgba('#c6f1ff', .7); c.lineWidth = 1.5;
      c.beginPath(); c.arc(-52 + i * 11.5, -18 - ph * 126, 2.4 + (i % 2), 0, TAU); c.stroke();
      c.restore();
    }
    embers(c, T, 9, 0, -34, 80, 140, '#83d6ff', '#ffffff', k * .8, 51);
  }

  // ============================================================
  // 7. EIRVIG - WINGS AFLAME
  // ============================================================
  function eirvigBack(c, T, k) {
    glow(c, 0, -102, 148, '#ff9a3c', .4 * k);
    // burning halo behind the wings
    const cy = -138;
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    c.strokeStyle = rgba('#ff7a2a', .34); c.lineWidth = 13;
    c.beginPath(); c.ellipse(0, cy, 72, 45, 0, 0, TAU); c.stroke();
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = rgba('#ffb44e', .95); c.lineWidth = 5;
    c.beginPath(); c.ellipse(0, cy, 68, 42, 0, 0, TAU); c.stroke();
    c.strokeStyle = rgba('#fff0c4', .95); c.lineWidth = 2;
    c.beginPath(); c.ellipse(0, cy, 68, 42, 0, 0, TAU); c.stroke();
    c.setLineDash([5, 12]); c.lineWidth = 6; c.strokeStyle = rgba('#ffd88a', .85);
    c.beginPath(); c.ellipse(0, cy, 77, 50, 0, 0, TAU); c.stroke();
    c.setLineDash([]);
    c.restore();
    // flame tongues on the halo top
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI + i / 8 * Math.PI;
      const x = Math.cos(a) * 68, y = cy + Math.sin(a) * 42;
      const len = 24 + (i % 3) * 7 + Math.sin(T * 6 + i) * 3;
      flame(c, x, y + 6, len, 8.5, (x / 68) * .55, rgba('#ff7a26', .72 * k), rgba('#ffe0a0', .94 * k), k);
    }
    // wing-tip flames behind the wings
    const tips = [[-77, -151, 34, -.8], [-59, -132, 29, -.55], [77, -151, 34, .8], [59, -132, 29, .55]];
    tips.forEach(function (f, i) {
      const wave = Math.sin(T * 7 + i * 1.4) * .08;
      flame(c, f[0], f[1], f[2] + Math.sin(T * 5 + i) * 4, 10, f[3] + wave, rgba('#ff6e20', .7 * k), rgba('#ffe6a6', .95 * k), k);
    });
  }
  function eirvigFront(c, b, T, k) {
    glow(c, 0, -96, 48, '#ffc35a', .3 * k);
    // flaming feathers along the wings
    const feathers = [[-69, -140, 24, -.7], [-48, -130, 22, -.35], [69, -140, 24, .7], [48, -130, 22, .35], [-30, -115, 20, -.15], [30, -115, 20, .15]];
    feathers.forEach(function (f, i) {
      flame(c, f[0], f[1], f[2] + Math.sin(T * 6 + i * 1.8) * 3, 7.5, f[3] + Math.sin(T * 7 + i) * .06, rgba('#ff7a24', .7 * k), rgba('#fff0b8', .95 * k), k);
    });
    // body fissures
    const cracks = [
      [[-8, -140], [2, -118], [-8, -98], [4, -78], [-4, -56]],
      [[2, -118], [16, -104], [12, -84]],
      [[-8, -98], [-22, -86], [-26, -64]],
      [[-32, -64], [-16, -44], [-28, -22]],
      [[30, -64], [18, -42], [30, -20]]
    ];
    cracks.forEach(function (p, i) { hotLine(c, p, '#ff8a2a', '#fff4c8', i === 0 ? 4.4 : 3.1, k); });
    // falling ember feathers
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    for (let i = 0; i < 12; i++) {
      const ph = ((T * (.16 + (i % 4) * .025) + i * .19) % 1 + 1) % 1;
      const x = -66 + (i * 37 % 132) + Math.sin(T * 2 + i) * 8;
      const y = -152 + ph * 126;
      c.save(); c.translate(x, y); c.rotate(Math.sin(T * 2 + i) * .6);
      c.fillStyle = rgba(i % 3 === 0 ? '#ffe8a8' : '#ff9a3c', (1 - ph * .5) * .82);
      c.beginPath(); c.ellipse(0, 0, 2.2, 6.2, 0, 0, TAU); c.fill();
      c.restore();
    }
    c.restore();
    embers(c, T, 14, 0, -34, 86, 170, '#ffb04a', '#fff2c4', k, 61);
  }

  // ============================================================
  // 8. THE IRONBLOOD - IRON UNCHAINED
  // ============================================================
  function ironbloodBack(c, T, k) {
    glow(c, 0, -142, 194, '#ff5a2c', .36 * k);
    // snapped chains hanging loose around both sides
    chain(c, [[-116, -198], [-156, -168], [-170, -116], [-148, -64], [-118, -38]], '#8a3b22', '#ffd08a', .95 * k, 22, 1.05);
    chain(c, [[126, -204], [168, -174], [180, -118], [158, -68], [126, -42]], '#8a3b22', '#ffd08a', .95 * k, 22, 1.05);
    chain(c, [[-88, -230], [-126, -240], [-154, -222]], '#8a3b22', '#ffd08a', .82 * k, 20, .95);
    chain(c, [[98, -232], [138, -242], [166, -218]], '#8a3b22', '#ffd08a', .82 * k, 20, .95);
  }
  function ironbloodFront(c, b, T, k) {
    const pulse = .82 + .18 * Math.sin(T * 4.2);
    glow(c, 2, -152, 54, '#ff8a3a', .3 * k * pulse);
    const cracks = [
      [[4, -204], [0, -180], [10, -158], [-2, -134], [8, -110]],
      [[0, -180], [-20, -170], [-30, -152], [-46, -148]],
      [[10, -158], [28, -150], [38, -130], [50, -124]],
      [[-70, -190], [-94, -168], [-86, -140], [-98, -118]],
      [[62, -186], [88, -164], [78, -138], [92, -116]],
      [[-44, -102], [-32, -78], [-38, -48]],
      [[42, -100], [30, -74], [38, -44]],
      [[-16, -226], [-8, -210], [-20, -196]],
      [[24, -228], [14, -210], [28, -196]]
    ];
    cracks.forEach(function (p, i) { hotLine(c, p, '#ff5a22', '#fff3d0', i < 2 ? 5.2 : 3.5, k * pulse); });
    // broken chain pieces in front, hot at the snapped ends
    chain(c, [[-98, -104], [-124, -86], [-112, -62]], '#8a3b22', '#ffd08a', .9 * k, 20, .95);
    chain(c, [[108, -98], [136, -82], [122, -58]], '#8a3b22', '#ffd08a', .9 * k, 20, .95);
    star(c, -114, -62, 6, '#ffd08a', .85 * k); star(c, 123, -58, 6, '#ffd08a', .85 * k);
    embers(c, T, 16, 0, -34, 140, 220, '#ff8a3c', '#fff0c0', k, 71);
  }

  // ============================================================
  // 9. HRIMGRIMM - STORMCROWN
  // ============================================================
  function hrimgrimBack(c, T, k) {
    glow(c, 0, -124, 158, '#ffd24f', .4 * k);
    // storm ring behind the crown
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    c.strokeStyle = rgba('#ffc83d', .3); c.lineWidth = 12;
    c.beginPath(); c.ellipse(0, -170, 78, 64, 0, 0, TAU); c.stroke();
    c.strokeStyle = rgba('#ffd768', .8); c.lineWidth = 3; c.setLineDash([10, 12]);
    c.beginPath(); c.ellipse(0, -170, 78, 64, 0, 0, TAU); c.stroke();
    c.setLineDash([]);
    c.restore();
    const arcs = [
      [[-22, -232], [-50, -216], [-34, -198], [-64, -178], [-50, -152]],
      [[-16, -216], [-42, -198], [-28, -176], [-46, -158]],
      [[22, -232], [50, -216], [34, -198], [64, -178], [50, -152]],
      [[16, -216], [42, -198], [28, -176], [46, -158]],
      [[-68, -196], [-96, -188], [-88, -168], [-108, -154]],
      [[68, -196], [96, -188], [88, -168], [108, -154]]
    ];
    arcs.forEach(function (p, i) {
      lightning(c, p, '#ffb52e', '#fff6c8', i < 4 ? 4.8 : 3.2, k * (.86 + .14 * Math.sin(T * 11 + i)), T, 91 + i, 5.5);
    });
  }
  function hrimgrimFront(c, b, T, k) {
    glow(c, 0, -142, 56, '#ffe07a', .3 * k);
    const cracks = [
      [[0, -190], [-8, -164], [6, -142], [-4, -118], [8, -94], [-2, -70]],
      [[-8, -164], [-28, -154], [-36, -134]],
      [[6, -142], [26, -134], [34, -114]],
      [[-58, -156], [-76, -138], [-70, -114]],
      [[58, -156], [78, -138], [72, -114]],
      [[-34, -78], [-24, -52], [-32, -24]],
      [[34, -78], [24, -52], [32, -24]]
    ];
    cracks.forEach(function (p, i) { hotLine(c, p, '#ffb92e', '#fffbe0', i === 0 ? 4.8 : 3.3, k); });
    lightning(c, [[-16, -222], [-4, -206], [-12, -190], [2, -176]], '#ffc43a', '#ffffff', 3.6, k, T, 101, 4);
    lightning(c, [[16, -222], [4, -206], [12, -190], [-2, -176]], '#ffc43a', '#ffffff', 3.6, k, T, 103, 4);
    lightning(c, [[-42, -150], [-22, -142], [-28, -126], [-8, -120]], '#ffc43a', '#ffffff', 3.2, k, T, 105, 3.4);
    lightning(c, [[42, -150], [22, -142], [28, -126], [8, -120]], '#ffc43a', '#ffffff', 3.2, k, T, 107, 3.4);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + T * .3;
      const x = Math.cos(a) * (72 + Math.sin(T * 2 + i) * 5), y = -142 + Math.sin(a) * 58;
      star(c, x, y, i % 2 ? 4 : 6, '#fff0a2', k * (.65 + .25 * Math.sin(T * 4 + i)));
    }
    embers(c, T, 14, 0, -32, 92, 190, '#ffd24f', '#fff8d4', k, 81);
  }

  // ============================================================
  // 10. NIDHOGG - BARROW BLOOM
  // ============================================================
  function rootBranch(c, pts, k, thick) {
    c.save(); c.globalAlpha *= clamp(k, 0, 1); c.lineCap = 'round'; c.lineJoin = 'round';
    smoothPath(c, pts);
    c.strokeStyle = 'rgba(6,14,5,.95)'; c.lineWidth = thick * 1.9; c.stroke();
    smoothPath(c, pts);
    c.strokeStyle = '#223d18'; c.lineWidth = thick; c.stroke();
    smoothPath(c, pts);
    c.strokeStyle = 'rgba(122,224,82,.72)'; c.lineWidth = Math.max(1.4, thick * .27); c.stroke();
    c.restore();
  }
  function nidhoggBack(c, T, k) {
    glow(c, 0, -152, 198, '#62d84b', .36 * k);
    // dark thorn roots spreading behind the wings
    const left = [
      [[-38, -186], [-92, -226], [-148, -246], [-186, -282]],
      [[-92, -226], [-142, -224], [-174, -240]],
      [[-132, -240], [-156, -264], [-184, -268]],
      [[-76, -154], [-136, -170], [-168, -142], [-184, -108]],
      [[-42, -108], [-90, -90], [-118, -58]]
    ];
    const right = [
      [[38, -186], [92, -226], [148, -246], [186, -282]],
      [[92, -226], [142, -224], [174, -240]],
      [[132, -240], [156, -264], [184, -268]],
      [[76, -154], [136, -170], [168, -142], [184, -108]],
      [[42, -108], [90, -90], [118, -58]]
    ];
    const sway = Math.sin(T * 1.8) * 3;
    left.concat(right).forEach(function (p) {
      rootBranch(c, p.map(function (q, i) { return [q[0] + (i > 1 ? sway * (q[0] < 0 ? -1 : 1) : 0), q[1]]; }), k, 11);
    });
    // thorns
    c.save(); c.globalAlpha *= k;
    for (const sgn of [-1, 1]) {
      for (const th of [[-128, -240, -1], [-156, -258, -1], [128, -240, 1], [156, -258, 1], [-152, -160, -1], [152, -160, 1]]) {
        c.fillStyle = '#2b4d1e'; c.strokeStyle = 'rgba(6,14,5,.95)'; c.lineWidth = 2.4;
        c.beginPath(); c.moveTo(th[0] - 7, th[1] + 6); c.lineTo(th[0] + th[2] * 18, th[1] - 12); c.lineTo(th[0] + 9, th[1] + 4); c.closePath(); c.fill(); c.stroke();
      }
    }
    c.restore();
    // green soul-fire halo above the head
    const cy = -232;
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    c.strokeStyle = rgba('#66e64d', .32); c.lineWidth = 11;
    c.beginPath(); c.ellipse(0, cy, 46, 15, 0, 0, TAU); c.stroke();
    c.strokeStyle = rgba('#b7ff8c', .9); c.lineWidth = 2.8;
    c.beginPath(); c.ellipse(0, cy, 46, 15, 0, 0, TAU); c.stroke();
    c.strokeStyle = rgba('#f0ffd8', .85); c.lineWidth = 2; c.setLineDash([2, 7]); c.lineCap = 'round';
    c.beginPath(); c.ellipse(0, cy, 52, 19, 0, 0, TAU); c.stroke();
    c.setLineDash([]);
    c.restore();
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI + i / 6 * Math.PI;
      const x = Math.cos(a) * 46, y = cy + Math.sin(a) * 15;
      const len = 18 + (i % 3) * 6 + Math.sin(T * 5 + i) * 3;
      flame(c, x, y + 3, len, 6.2, (x / 46) * .28, rgba('#42c832', .74 * k), rgba('#efffd2', .94 * k), k);
    }
  }
  function nidhoggFront(c, b, T, k) {
    glow(c, 0, -160, 58, '#8cf05e', .28 * k);
    const cracks = [
      [[0, -202], [-8, -178], [6, -154], [-4, -126], [8, -98], [-2, -70], [6, -42]],
      [[-8, -178], [-28, -166], [-38, -144]],
      [[6, -154], [28, -144], [36, -122]],
      [[-58, -162], [-78, -140], [-72, -114]],
      [[58, -162], [78, -140], [72, -114]],
      [[-44, -108], [-34, -84], [-44, -56]],
      [[44, -108], [34, -84], [44, -56]]
    ];
    cracks.forEach(function (p, i) { hotLine(c, p, '#54d83a', '#efffd0', i === 0 ? 4.8 : 3.3, k); });
    // root tendrils curling at the feet
    const rootPts = [
      [[-22, -6], [-58, -12], [-78, -28]],
      [[22, -6], [58, -12], [78, -28]],
      [[-34, -2], [-72, -2], [-96, -16]],
      [[34, -2], [72, -2], [96, -16]]
    ];
    rootPts.forEach(function (p, i) { rootBranch(c, p, k, 6.5); });
    // drifting spores and soul-fire flecks
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= k;
    for (let i = 0; i < 20; i++) {
      const ph = ((T * (.15 + (i % 5) * .02) + i * .137) % 1 + 1) % 1;
      const x = -96 + (i * 53 % 192) + Math.sin(T * 1.7 + i * 2.2) * 10;
      const y = -30 - ph * 200;
      const rr = Math.max(.8, (2.4 + (i % 4)) * (1 - ph * .5));
      c.fillStyle = rgba(i % 5 === 0 ? '#f0ffd8' : (i % 2 ? '#8cf05e' : '#3fc52e'), (1 - ph) * .78);
      c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill();
    }
    c.restore();
    embers(c, T, 12, 0, -32, 108, 160, '#7ce85a', '#f2ffe0', k, 91);
  }

  const BACK = { skarn: skarnBack, syldr: syldrBack, vargr: vargrBack, fafnir: fafnirBack, mordred: mordredBack, ran: ranBack, eirvig: eirvigBack, ironblood: ironbloodBack, hrimgrim: hrimgrimBack, nidhogg: nidhoggBack };
  const FRONT = { skarn: skarnFront, syldr: syldrFront, vargr: vargrFront, fafnir: fafnirFront, mordred: mordredFront, ran: ranFront, eirvig: eirvigFront, ironblood: ironbloodFront, hrimgrim: hrimgrimFront, nidhogg: nidhoggFront };

  function drawLayer(c, b, t, table) {
    if (!isOn(b)) return;
    const fn = table[b.key];
    if (!fn) return;
    const isCalm = calm();
    const T = isCalm ? 0 : t;
    const k = phaseK(b, isCalm);
    c.save();
    c.scale(b.faceX || 1, 1);
    if (table === BACK) fn(c, T, k);
    else fn(c, b, T, k);
    c.restore();
  }
  function draw(c, b, t) { drawLayer(c, b, t, FRONT); }

  IB.BossTransform = {
    drawBack: function (c, b, t) { drawLayer(c, b, t, BACK); },
    drawFront: draw,
    draw: draw,
    tintSprite: tintSprite,
    isOn: isOn
  };
})();
