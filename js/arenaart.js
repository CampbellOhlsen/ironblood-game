/* ============================================================
   IRONBLOOD — arenaart.js
   Four extra arenas: The Frozen Pass (1), The Drowned Hall (2),
   The Doomspire (3) and The Storm-Howe (4). Static backdrops are painted
   once into offscreen canvases; per-frame work is light (flames, light,
   weather and the ground hazards the rules use).
   ============================================================ */
(function () {
  'use strict';
  const IB = window.IB;
  const D = IB.Draw;
  const W = D.W, H = D.H, TAU = D.TAU, GYS = D.GYS, ARENA = D.ARENA;
  const lerp = D.lerp, rgba = D.rgba, ell = D.ell, line = D.line, mulberry32 = D.mulberry32;
  const ENV = IB.ENV || { ice: [], vents: [], fissures: [], stormstones: [] };
  const ax = ARENA.cx, ay = ARENA.cy, arx = ARENA.rx, ary = ARENA.ry;
  const canvases = [null, null, null, null, null];
  const gradCaches = new WeakMap();
  /* Live frames reuse one radial gradient per shape and context. Moving
     glows translate the context to their centre; animated brightness uses
     globalAlpha with unit-alpha stops. Build-time gradients stay uncached. */
  function cachedGrad(c, key, make) {
    let cache = gradCaches.get(c);
    if (!cache) { cache = new Map(); gradCaches.set(c, cache); }
    let g = cache.get(key);
    if (!g) {
      if (cache.size >= 64) cache.clear();
      g = make(c); cache.set(key, g);
    }
    return g;
  }
  function radialGrad(c, key, x0, y0, r0, x1, y1, r1, stops) {
    return cachedGrad(c, key, (ctx) => {
      const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
      for (const s of stops) g.addColorStop(s[0], s[1]);
      return g;
    });
  }

  const C = {
    frozen: { braziers: [[122, 352], [1158, 352]], flame: ['#2b7ad6', '#5fc4ff', '#c2f2ff', '#ffffff'], glow: '120,190,255' },
    drowned: { braziers: [[122, 352], [1158, 352]], flame: ['#1f8f7a', '#45d6b5', '#b9fff0', '#ffffff'], glow: '90,255,210' },
    doom: { braziers: [[122, 352], [1158, 352]], flame: ['#b83418', '#ff8227', '#ffd66b', '#fff3c9'], glow: '255,130,50' },
    storm: { braziers: [[122, 352], [1158, 352]], flame: ['#8a7a1e', '#e8c948', '#ffe98a', '#fffbe0'], glow: '240,210,90' }
  };

  /* ---- shared drawing helpers ---- */
  function ridge(c, pts, fill, bottom) {
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.lineTo(W, bottom); c.lineTo(0, bottom); c.closePath();
    c.fillStyle = fill; c.fill();
  }

  function runeGlyph(c, kind, s, col, lw) {
    c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    const k = ((kind % 6) + 6) % 6;
    if (k === 0) { c.moveTo(0, -s); c.lineTo(0, s); c.moveTo(0, -s * .7); c.lineTo(s * .7, -s * .1); c.moveTo(0, s * .1); c.lineTo(-s * .65, s * .7); }
    else if (k === 1) { c.moveTo(-s * .6, s); c.lineTo(0, -s); c.lineTo(s * .6, s); c.moveTo(-s * .38, s * .4); c.lineTo(s * .38, s * .4); }
    else if (k === 2) { c.moveTo(0, -s); c.lineTo(0, s); c.moveTo(0, -s); c.lineTo(s * .65, -s * .35); c.lineTo(0, s * .25); }
    else if (k === 3) { c.moveTo(-s * .6, -s * .8); c.lineTo(0, 0); c.lineTo(s * .6, -s * .8); c.moveTo(-s * .45, s * .15); c.lineTo(0, s * .9); c.lineTo(s * .45, s * .15); }
    else if (k === 4) { c.moveTo(-s * .6, -s * .8); c.lineTo(-s * .6, s * .8); c.moveTo(-s * .6, -s * .8); c.lineTo(s * .6, 0); c.lineTo(-s * .6, s * .8); }
    else { c.moveTo(-s * .6, -s * .9); c.lineTo(-s * .6, s * .9); c.moveTo(-s * .6, -s * .9); c.lineTo(s * .55, -s * .45); c.lineTo(-s * .6, 0); c.moveTo(-s * .6, 0); c.lineTo(s * .55, s * .45); c.lineTo(-s * .6, s * .9); }
    c.stroke();
  }

  function pitFrame(c, trench) {
    c.save(); c.translate(ax, ay + 16); c.scale(arx + 34, ary + 26);
    c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fillStyle = 'rgba(0,0,0,.64)'; c.fill(); c.restore();
    c.strokeStyle = trench || '#040607'; c.lineWidth = 44;
    c.beginPath(); c.ellipse(ax, ay + 5, arx + 34, ary + 26, 0, 0, TAU); c.stroke();
  }

  function rimRings(c, dark, mid, hi, inner) {
    c.lineCap = 'round';
    c.strokeStyle = dark; c.lineWidth = 24; c.beginPath(); c.ellipse(ax, ay, arx, ary, 0, 0, TAU); c.stroke();
    c.strokeStyle = mid; c.lineWidth = 9; c.beginPath(); c.ellipse(ax, ay, arx + 5, ary + 5, 0, 0, TAU); c.stroke();
    c.strokeStyle = hi; c.lineWidth = 3; c.beginPath(); c.ellipse(ax, ay, arx + 12, ary + 12, 0, 0, TAU); c.stroke();
    c.strokeStyle = inner; c.lineWidth = 5; c.beginPath(); c.ellipse(ax, ay, arx - 9, ary - 9, 0, 0, TAU); c.stroke();
  }

  function innerShade(c, alpha) {
    c.strokeStyle = 'rgba(0,0,0,' + alpha + ')'; c.lineWidth = 54;
    c.beginPath(); c.ellipse(ax, ay, arx - 8, ary - 8, 0, 0, TAU); c.stroke();
  }

  function snowSigil(c) {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU, cx = Math.cos(a) * 92, cy = Math.sin(a) * 92;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(cx, cy); c.stroke();
      for (const s of [-1, 1]) {
        const b = a + s * .55;
        c.beginPath(); c.moveTo(Math.cos(a) * 58, Math.sin(a) * 58); c.lineTo(Math.cos(a) * 58 + Math.cos(b) * 26, Math.sin(a) * 58 + Math.sin(b) * 26); c.stroke();
      }
    }
  }

  function waveSigil(c) {
    for (let rr = 0; rr < 3; rr++) {
      c.beginPath();
      for (let i = 0; i <= 44; i++) {
        const a = i / 44 * TAU, q = 58 + rr * 26 + Math.sin(a * 5 + rr) * 7;
        const x = Math.cos(a) * q, y = Math.sin(a) * q;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath(); c.stroke();
    }
  }

  function knotSigil(c) {
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * TAU - Math.PI / 2;
      c.beginPath(); c.arc(Math.cos(a) * 58, Math.sin(a) * 58, 58, a + .7, a + 4.7); c.stroke();
    }
  }

  function ringSigil(c, sigil) {
    if (sigil === 'snow') snowSigil(c);
    else if (sigil === 'wave') waveSigil(c);
    else knotSigil(c);
  }

  function runeRing(c, col, glyphCol, kindBase, sigil) {
    c.save(); c.translate(ax, ay + 12); c.scale(1, GYS);
    c.strokeStyle = rgba(col, .42); c.lineWidth = 10; c.beginPath(); c.arc(0, 0, 238, 0, TAU); c.stroke();
    c.strokeStyle = rgba(col, .3); c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 210, 0, TAU); c.stroke();
    c.strokeStyle = rgba(col, .28); c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 132, 0, TAU); c.stroke();
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU;
      c.save(); c.translate(Math.cos(a) * 224, Math.sin(a) * 224); c.rotate(a + Math.PI / 2);
      c.globalAlpha = .64;
      runeGlyph(c, i * 5 + kindBase, 12, glyphCol, 3.6);
      c.restore();
    }
    c.strokeStyle = rgba(col, .36); c.lineWidth = 6; c.lineCap = 'round';
    ringSigil(c, sigil);
    c.restore();
  }

  function poleBanner(c, x, baseY, s, cloth, clothDk, runeCol, rk) {
    c.save(); c.translate(x, baseY); c.scale(s, s);
    ell(c, 3, 2, 26, 8, 'rgba(0,0,0,.55)');
    c.strokeStyle = '#060607'; c.lineWidth = 9; c.lineCap = 'round'; line(c, 0, 0, 0, -206);
    c.strokeStyle = '#3b3a3e'; c.lineWidth = 4; line(c, 0, 0, 0, -204);
    c.fillStyle = '#6c6f76'; c.beginPath(); c.moveTo(-6, -206); c.lineTo(0, -228); c.lineTo(6, -206); c.closePath(); c.fill();
    c.strokeStyle = '#08080a'; c.lineWidth = 8; line(c, -34, -196, 34, -196);
    c.strokeStyle = '#35343a'; c.lineWidth = 5; line(c, -34, -197, 34, -197);
    c.beginPath();
    c.moveTo(-28, -194); c.lineTo(28, -195);
    c.lineTo(31, -112); c.lineTo(21, -95); c.lineTo(15, -110); c.lineTo(8, -78); c.lineTo(0, -101); c.lineTo(-8, -82); c.lineTo(-15, -108); c.lineTo(-23, -92); c.lineTo(-29, -124);
    c.closePath();
    c.fillStyle = cloth; c.fill(); c.strokeStyle = '#060607'; c.lineWidth = 3.5; c.stroke();
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.moveTo(10, -192); c.lineTo(28, -194); c.lineTo(30, -126); c.lineTo(19, -140); c.closePath(); c.fill();
    c.fillStyle = rgba(clothDk, .32); c.beginPath(); c.moveTo(-28, -194); c.lineTo(-14, -194); c.lineTo(-18, -126); c.lineTo(-29, -140); c.closePath(); c.fill();
    c.save(); c.translate(0, -152); runeGlyph(c, rk, 19, rgba(runeCol, .78), 4.2); c.restore();
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(-27, -156, 55, 5);
    c.restore();
  }

  function brazier(c, x, y, poleCol, metal, metalHi, coal) {
    c.save(); c.translate(x, y);
    ell(c, 3, 3, 20, 7, 'rgba(0,0,0,.6)');
    c.strokeStyle = '#060707'; c.lineWidth = 13; c.lineCap = 'round'; line(c, 0, 0, 0, -74);
    c.strokeStyle = poleCol; c.lineWidth = 8; line(c, 0, 0, 0, -72);
    c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 2; line(c, -2, -6, -2, -70);
    c.strokeStyle = metal; c.lineWidth = 5; line(c, -7, -22, 7, -22); line(c, -7, -50, 7, -50);
    c.fillStyle = metal; c.strokeStyle = '#060707'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-22, -80); c.lineTo(22, -80); c.lineTo(15, -62); c.lineTo(-15, -62); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = metalHi; c.lineWidth = 3; c.beginPath(); c.moveTo(-20, -77); c.lineTo(20, -77); c.stroke();
    for (const sx of [-15, -7, 0, 7, 15]) { c.beginPath(); c.moveTo(sx, -80); c.lineTo(sx * .8, -97); c.stroke(); }
    if (coal) ell(c, 0, -82, 15, 4.6, coal);
    c.restore();
  }

  function flame(c, x, y, t, phase, cols, glowRgb, glowSize) {
    const sway = Math.sin(t * 7 + phase) * 5 + Math.sin(t * 13 + phase * 2.1) * 2.6;
    c.save();
    c.globalCompositeOperation = 'lighter';
    const gs = glowSize || 130;
    const gl = radialGrad(c, 'flame:' + glowRgb + ':' + gs, 0, 0, 4, 0, 0, gs,
      [[0, 'rgba(' + glowRgb + ',.34)'], [.4, 'rgba(' + glowRgb + ',.13)'], [1, 'rgba(' + glowRgb + ',0)']]);
    c.save(); c.translate(x + sway * .4, y - 18);
    c.fillStyle = gl; c.beginPath(); c.arc(0, 0, gs, 0, TAU); c.fill(); c.restore();
    c.globalCompositeOperation = 'source-over';
    const shape = (w, h, sw, fill, alpha) => {
      c.fillStyle = fill; c.globalAlpha = alpha;
      c.beginPath(); c.moveTo(x - w, y + 4);
      c.bezierCurveTo(x - w * 1.7, y - h * .3, x + sw - w * .6, y - h * .55, x + sw, y - h);
      c.bezierCurveTo(x + sw + w * .6, y - h * .55, x + w * 1.35, y - h * .28, x + w, y + 4);
      c.quadraticCurveTo(x + sw * .3, y + 14, x - w, y + 4);
      c.closePath(); c.fill(); c.globalAlpha = 1;
    };
    shape(15, 58, sway, cols[0], .92);
    shape(10, 44, sway * 1.2 + 3, cols[1], .96);
    shape(6.5, 29, sway * .9 - 2, cols[2], .96);
    shape(3, 16, sway * .5, cols[3], .95);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const k = ((t * (.55 + i * .07) + i * .37 + phase) % 1);
      const sx = x + Math.sin(t * 5 + i * 2.3) * (9 + k * 20), sy = y - 18 - k * 80;
      c.fillStyle = rgba(cols[2], (1 - k) * .8);
      c.beginPath(); c.arc(sx, sy, 2 - k * 1.2, 0, TAU); c.fill();
    }
    c.restore();
  }

  function iceCorner(c, left) {
    c.save(); if (!left) { c.translate(W, 0); c.scale(-1, 1); }
    c.fillStyle = '#050c15'; c.strokeStyle = '#02060b'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-10, H + 10); c.lineTo(-10, 600); c.lineTo(30, 574); c.lineTo(58, 598); c.lineTo(94, 580); c.lineTo(132, 620); c.lineTo(164, 600); c.lineTo(210, 648); c.lineTo(240, 688); c.lineTo(258, H + 10); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(140,196,236,.3)';
    c.beginPath(); c.moveTo(30, 574); c.lineTo(58, 598); c.lineTo(52, 632); c.lineTo(16, 614); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(94, 580); c.lineTo(132, 620); c.lineTo(108, 648); c.lineTo(80, 630); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(164, 600); c.lineTo(196, 632); c.lineTo(176, 660); c.lineTo(150, 644); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(226,244,255,.5)'; c.lineWidth = 2.4; c.lineCap = 'round';
    line(c, 30, 574, 58, 598); line(c, 94, 580, 132, 620);
    ell(c, 90, 604, 46, 9, 'rgba(220,240,255,.55)', null, 0, -.06);
    ell(c, 180, 646, 40, 8, 'rgba(220,240,255,.45)', null, 0, .08);
    c.restore();
  }

  /* ============================================================
     ARENA 1 — THE FROZEN PASS
     ============================================================ */
  function frozenAurora(c) {
    // aurora ribbons (baked base)
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let b = 0; b < 3; b++) {
      const y0 = 96 + b * 38;
      for (let i = 0; i < 7; i++) {
        const x = 40 + i * 200 + b * 70;
        const gr = c.createLinearGradient(0, y0 - 64, 0, y0 + 30);
        gr.addColorStop(0, 'rgba(120,90,255,0)'); gr.addColorStop(.45, 'rgba(112,124,255,' + (.04 - b * .006) + ')'); gr.addColorStop(1, 'rgba(90,255,190,' + (.075 - b * .012) + ')');
        c.fillStyle = gr;
        c.beginPath(); c.moveTo(x - 160, y0 + 24);
        c.quadraticCurveTo(x - 30, y0 - 56, x + 140, y0 - 14);
        c.quadraticCurveTo(x + 60, y0 - 26, x + 200, y0 + 28); c.closePath(); c.fill();
      }
    }
    c.restore();
  }

  function frozenMoon(c, r) {
    let g;
    // cold moon
    const mx = 1000, my = 108;
    let mg = c.createRadialGradient(mx, my, 30, mx, my, 320);
    mg.addColorStop(0, 'rgba(190,225,255,.4)'); mg.addColorStop(.36, 'rgba(110,160,220,.18)'); mg.addColorStop(1, 'rgba(40,80,150,0)');
    c.fillStyle = mg; c.fillRect(640, 0, 640, 440);
    c.save(); c.beginPath(); c.arc(mx, my, 66, 0, TAU); c.clip();
    g = c.createRadialGradient(mx - 22, my - 24, 5, mx, my, 84);
    g.addColorStop(0, '#ffffff'); g.addColorStop(.45, '#dcecff'); g.addColorStop(.82, '#9dc2e6'); g.addColorStop(1, '#6f9cc8');
    c.fillStyle = g; c.fillRect(mx - 90, my - 90, 180, 180);
    for (let i = 0; i < 12; i++) {
      const a = r() * TAU, d = r() * 52;
      ell(c, mx + Math.cos(a) * d, my + Math.sin(a) * d * .9, 4 + r() * 13, 3 + r() * 9, 'rgba(96,130,170,' + (.1 + r() * .16) + ')', null, 0, r() * 3);
    }
    c.restore();
    for (let i = 0; i < 5; i++) {
      c.fillStyle = 'rgba(14,24,44,' + (.26 + r() * .2) + ')';
      c.beginPath(); c.ellipse(mx - 110 + i * 54, my + 26 + (i % 3) * 20, 66 + r() * 32, 8 + r() * 6, -.08, 0, TAU); c.fill();
    }
  }

  function frozenRidges(c, r) {
    let g;
    // far snowy ridge
    ridge(c, [[0, 252], [60, 222], [120, 236], [190, 196], [255, 224], [330, 178], [400, 220], [470, 198], [540, 232], [620, 204], [700, 228], [780, 200], [850, 226], [930, 186], [1010, 218], [1090, 190], [1160, 222], [1220, 202], [1280, 226]], '#3f6485', 350);
    c.fillStyle = 'rgba(214,236,255,.4)';
    for (const p of [[330, 178, 352, 214, 318, 212], [190, 196, 214, 224, 178, 220], [930, 186, 952, 216, 916, 214], [1090, 190, 1112, 216, 1076, 214], [780, 200, 800, 222, 768, 220]]) {
      c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[2], p[3]); c.lineTo(p[4], p[5]); c.closePath(); c.fill();
    }
    // near glacier wall
    ridge(c, [[0, 280], [70, 250], [150, 272], [240, 236], [320, 268], [420, 250], [520, 274], [610, 246], [700, 270], [800, 244], [900, 272], [990, 248], [1070, 274], [1140, 238], [1210, 266], [1280, 252]], '#142c46', 360);
    c.strokeStyle = 'rgba(190,225,255,.22)'; c.lineWidth = 2.4;
    for (const p of [[240, 236, 262, 268], [610, 246, 630, 274], [800, 244, 822, 270], [1140, 238, 1158, 264], [70, 250, 88, 274]]) line(c, p[0], p[1], p[2], p[3]);
    // frozen waterfall behind the arena
    c.fillStyle = '#1d4463'; c.beginPath(); c.moveTo(700, 246); c.lineTo(742, 222); c.lineTo(800, 230); c.lineTo(846, 252); c.lineTo(842, 344); c.lineTo(704, 344); c.closePath(); c.fill();
    for (let i = 0; i < 7; i++) { const x = 712 + i * 18; c.globalAlpha = .3 + r() * .3; c.fillStyle = '#70b6d8'; c.fillRect(x, 248 + r() * 12, 6 + r() * 6, 88 - r() * 14); }
    c.globalAlpha = 1; c.fillStyle = 'rgba(226,246,255,.55)';
    for (let i = 0; i < 9; i++) { const x = 708 + i * 15; c.fillRect(x, 252 + r() * 18, 3, 26 + r() * 40); }
    g = c.createLinearGradient(0, 300, 0, 376);
    g.addColorStop(0, 'rgba(160,205,235,0)'); g.addColorStop(.55, 'rgba(160,205,235,.22)'); g.addColorStop(1, 'rgba(20,40,60,.12)');
    c.fillStyle = g; c.fillRect(0, 300, W, 80);
    // snow pines along the back
    for (let i = 0; i < 16; i++) {
      const x = 30 + i * 82 + (r() - .5) * 26, base = 316 + (r() - .5) * 14, h = 44 + r() * 34, w = 15 + r() * 9;
      if (x > 690 && x < 860) continue;
      c.fillStyle = '#0a1a2a';
      c.beginPath(); c.moveTo(x, base - h); c.lineTo(x + w, base); c.lineTo(x - w, base); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(x, base - h * .56); c.lineTo(x + w * 1.3, base); c.lineTo(x - w * 1.3, base); c.closePath(); c.fill();
      c.fillStyle = 'rgba(214,238,255,.62)';
      c.beginPath(); c.moveTo(x, base - h); c.lineTo(x + w * .42, base - h * .62); c.lineTo(x + w * .08, base - h * .68); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(x, base - h * .56); c.lineTo(x + w * .58, base - h * .26); c.lineTo(x + w * .1, base - h * .32); c.closePath(); c.fill();
      c.fillStyle = '#050d18'; c.fillRect(x - 2.5, base - 3, 5, 12);
    }
  }

  function frozenBack(c, r) {
    let g = c.createLinearGradient(0, 0, 0, 380);
    g.addColorStop(0, '#030714'); g.addColorStop(.34, '#0a1a36'); g.addColorStop(.62, '#173a5c');
    g.addColorStop(.84, '#5d8fae'); g.addColorStop(1, '#a8cfe0');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 190; i++) {
      c.fillStyle = 'rgba(226,240,255,' + (0.1 + r() * 0.55) + ')';
      const s = r() < .82 ? 1.2 : 2; c.fillRect(r() * W, r() * 230, s, s);
    }
    frozenAurora(c);
    frozenMoon(c, r);
    frozenRidges(c, r);
  }

  function frozenPit(c, r) {
    let g;
    // pit + snowfield ground
    pitFrame(c, '#030811');
    c.save(); c.beginPath(); c.ellipse(ax, ay, arx, ary, 0, 0, TAU); c.clip();
    g = c.createRadialGradient(ax - 80, ay - 40, 40, ax, ay, arx * 1.05);
    g.addColorStop(0, '#a9c6dc'); g.addColorStop(.34, '#7c9fbc'); g.addColorStop(.68, '#4a6c8a'); g.addColorStop(.9, '#233e59'); g.addColorStop(1, '#132538');
    c.fillStyle = g; c.fillRect(ax - arx - 10, ay - ary - 10, arx * 2 + 20, ary * 2 + 20);
    for (let i = 0; i < 54; i++) {
      const a = r() * TAU, rr = Math.sqrt(r());
      const x = ax + Math.cos(a) * rr * arx, y = ay + Math.sin(a) * rr * ary;
      c.fillStyle = r() < .55 ? 'rgba(244,252,255,' + (.04 + r() * .1) + ')' : 'rgba(30,62,96,' + (.06 + r() * .14) + ')';
      c.beginPath(); c.ellipse(x, y, 26 + r() * 76, 8 + r() * 18, r() * .5 - .25, 0, TAU); c.fill();
    }
    c.strokeStyle = 'rgba(20,48,78,.5)'; c.lineWidth = 2.2; c.lineJoin = 'round';
    for (let i = 0; i < 14; i++) {
      let a = r() * TAU, d = 70 + r() * 270, x = ax + Math.cos(a) * d, y = ay + Math.sin(a) * d * GYS;
      c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (r() - .5) * 50; y += (r() - .5) * 22; c.lineTo(x, y); }
      c.stroke();
    }
    c.strokeStyle = 'rgba(230,246,255,.4)'; c.lineWidth = 1.4;
    for (let i = 0; i < 30; i++) {
      const a = r() * TAU, rr = Math.sqrt(r());
      const x = ax + Math.cos(a) * rr * arx, y = ay + Math.sin(a) * rr * ary;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - .5) * 30, y + (r() - .5) * 9); c.stroke();
    }
    for (let i = 0; i < 90; i++) {
      const a = r() * TAU, rr = Math.sqrt(r());
      c.fillStyle = 'rgba(255,255,255,' + (.2 + r() * .4) + ')';
      c.fillRect(ax + Math.cos(a) * rr * arx, ay + Math.sin(a) * rr * ary, 1.6, 1.6);
    }
    runeRing(c, '#c8ecff', '#e8f8ff', 2, 'snow');
    innerShade(c, .42);
    c.restore();
    rimRings(c, '#04101d', '#4a6d8b', 'rgba(206,234,255,.45)', '#1a3149');
    for (const t of [3.8, 4.15, 4.5, 4.9, 5.3, 5.62]) {
      const x = ax + Math.cos(t) * (arx + 3), y = ay + Math.sin(t) * (ary + 3);
      ell(c, x, y - 6, 26, 8, 'rgba(226,244,255,.6)', null, 0, t * .1);
    }
  }

  function buildFrozen(c) {
    const r = mulberry32(77123);
    frozenBack(c, r);
    let g;
    // dark valley floor around the pit
    g = c.createLinearGradient(0, 300, 0, H);
    g.addColorStop(0, '#12253a'); g.addColorStop(.35, '#0a1522'); g.addColorStop(1, '#04080e');
    c.fillStyle = g; c.fillRect(0, 300, W, H - 300);
    for (let i = 0; i < 10; i++) {
      const left = i % 2 === 0, x = left ? 60 + r() * 220 : 1000 + r() * 220, y = 380 + r() * 28;
      ell(c, x, y, 110 + r() * 80, 16 + r() * 10, 'rgba(150,190,220,' + (.06 + r() * .06) + ')');
    }
    frozenPit(c, r);
    brazier(c, 122, 352, '#22384e', '#1e2c3b', '#8fb8d8', 'rgba(170,220,255,.34)');
    brazier(c, 1158, 352, '#22384e', '#1e2c3b', '#8fb8d8', 'rgba(170,220,255,.34)');
    poleBanner(c, 282, 318, .92, '#2b4a66', '#9dc2e0', '#e4f4ff', 5);
    poleBanner(c, 988, 324, .92, '#2b4a66', '#9dc2e0', '#e4f4ff', 2);
    iceCorner(c, true); iceCorner(c, false);
    g = c.createLinearGradient(0, H - 150, 0, H);
    g.addColorStop(0, 'rgba(0,4,10,0)'); g.addColorStop(1, 'rgba(0,4,10,.66)');
    c.fillStyle = g; c.fillRect(0, H - 150, W, 150);  }

  function frozenLive(c, t) {
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const b of C.frozen.braziers) {
      const fl = .82 + Math.sin(t * 9 + b[0]) * .08 + Math.sin(t * 17 + b[0]) * .05;
      const g = radialGrad(c, 'brazier:frozen', 0, 0, 10, 0, 0, 260,
        [[0, 'rgba(120,190,255,1)'], [.42, 'rgba(70,130,220,' + (.07 / .18) + ')'], [1, 'rgba(30,70,160,0)']]);
      c.save(); c.globalAlpha = .18 * fl; c.translate(b[0], b[1] - 6);
      c.fillStyle = g; c.beginPath(); c.ellipse(0, 6, 290, 90, 0, 0, TAU); c.fill(); c.restore();
    }
    for (let i = 0; i < 3; i++) {
      const x = 300 + i * 330 + Math.sin(t * .35 + i * 1.7) * 70;
      const a = .05 + .035 * Math.sin(t * .9 + i * 2.1);
      const g = radialGrad(c, 'aurora:frozen', 0, 0, 10, 0, 0, 230,
        [[0, 'rgba(120,255,205,1)'], [.5, 'rgba(110,140,255,.6)'], [1, 'rgba(80,80,255,0)']]);
      c.save(); c.globalAlpha = a; c.translate(x, 150);
      c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, 260, 120, 0, 0, TAU); c.fill(); c.restore();
    }
    c.restore();
    c.save();
    for (let i = 0; i < 26; i++) {
      const k = ((i * .137 + t * (.014 + (i % 4) * .004)) % 1);
      const x = ((i * 271.3 + Math.sin(t * .5 + i) * 44) % (W + 80)) - 40;
      const y = 320 - k * 300;
      c.fillStyle = 'rgba(215,240,255,' + ((1 - k) * .3) + ')';
      c.beginPath(); c.arc(x, y, 1 + (i % 3) * .6, 0, TAU); c.fill();
    }
    c.restore();
    const f = C.frozen;
    flame(c, f.braziers[0][0], f.braziers[0][1] - 84, t, .4, f.flame, f.glow, 150);
    flame(c, f.braziers[1][0], f.braziers[1][1] - 84, t, 2.1, f.flame, f.glow, 150);
  }

  /* ============================================================
     ARENA 2 — THE DROWNED HALL
     ============================================================ */
  function drownedCorner(c, left) {
    c.save(); if (!left) { c.translate(W, 0); c.scale(-1, 1); }
    c.fillStyle = '#030b0a'; c.strokeStyle = '#020505'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-10, H + 10); c.lineTo(-10, 612); c.lineTo(40, 588); c.lineTo(76, 604); c.lineTo(112, 594); c.lineTo(150, 628); c.lineTo(190, 640); c.lineTo(228, 684); c.lineTo(256, H + 10); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(110,190,170,.2)';
    c.beginPath(); c.moveTo(40, 588); c.lineTo(76, 604); c.lineTo(70, 640); c.lineTo(26, 624); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(112, 594); c.lineTo(150, 628); c.lineTo(126, 656); c.lineTo(100, 640); c.closePath(); c.fill();
    for (let i = 0; i < 8; i++) {
      const x = 20 + i * 22, y = 626 + (i % 4) * 12;
      c.fillStyle = 'rgba(110,240,205,' + (.25 + (i % 3) * .12) + ')';
      c.beginPath(); c.arc(x, y, 2 + (i % 3), 0, TAU); c.fill();
    }
    c.restore();
  }

  function drownedPillar(c, p, r) {
      const px = p[0], pw = p[1], top = 120 + r() * 24, base = p[2];
      const pg = c.createLinearGradient(px - pw, 0, px + pw, 0);
      pg.addColorStop(0, '#123029'); pg.addColorStop(.35, '#0d2521'); pg.addColorStop(.75, '#081715'); pg.addColorStop(1, '#040c0b');
      c.fillStyle = pg; c.beginPath();
      c.moveTo(px - pw * .72, base); c.lineTo(px - pw * .6, top); c.lineTo(px + pw * .52, top + 6); c.lineTo(px + pw * .7, base); c.closePath(); c.fill();
      c.strokeStyle = '#020606'; c.lineWidth = 5; c.stroke();
      const fy = top + 64;
      c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 5;
      line(c, px - pw * .38, fy - 16, px - pw * .06, fy - 6); line(c, px + pw * .38, fy - 16, px + pw * .06, fy - 6);
      c.fillStyle = 'rgba(0,0,0,.75)'; c.beginPath(); c.ellipse(px - pw * .2, fy + 4, 8, 5, .2, 0, TAU); c.fill(); c.beginPath(); c.ellipse(px + pw * .2, fy + 4, 8, 5, -.2, 0, TAU); c.fill();
      c.fillStyle = 'rgba(120,255,225,.55)'; c.beginPath(); c.arc(px - pw * .2, fy + 4, 2.4, 0, TAU); c.fill(); c.beginPath(); c.arc(px + pw * .2, fy + 4, 2.4, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.65)'; c.lineWidth = 4; c.beginPath(); c.moveTo(px, fy - 2); c.lineTo(px - 4, fy + 26); c.lineTo(px + 6, fy + 28); c.stroke();
      c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 5; c.beginPath(); c.moveTo(px - pw * .26, fy + 44); c.quadraticCurveTo(px, fy + 52, px + pw * .26, fy + 44); c.stroke();
      for (let i = 0; i < 2; i++) { c.save(); c.translate(px + (i ? 12 : -8), fy + 72 + i * 28); runeGlyph(c, p[0] + i, 9, 'rgba(110,240,210,.5)', 3); c.restore(); }
      for (let i = 0; i < 6; i++) { const mxp = px + (r() - .5) * pw, myp = base - 20 - r() * 120; ell(c, mxp, myp, 8 + r() * 14, 4 + r() * 5, 'rgba(30,90,66,' + (.3 + r() * .2) + ')'); }
      for (let i = 0; i < 5; i++) { const mxp = px + (r() - .5) * pw * 1.3, myp = base - 14 - r() * 90; c.fillStyle = 'rgba(120,255,230,.6)'; c.beginPath(); c.arc(mxp, myp, 2 + r() * 2, 0, TAU); c.fill(); }
  }

  function drownedArches(c) {
    // broken arches along the back
    for (const a of [[150, 322, 250, 140, 0], [470, 322, 226, 200, 1], [880, 322, 232, 190, 1], [1130, 322, 258, 140, 0]]) {
      c.strokeStyle = '#0a1a19'; c.lineWidth = 26; c.lineCap = 'butt';
      c.beginPath();
      if (a[4]) c.arc(a[0], a[2] - 40, a[3] * .52, Math.PI, 0); else { c.moveTo(a[0], a[2]); c.lineTo(a[0], a[1]); }
      c.stroke();
      c.strokeStyle = 'rgba(110,190,170,.16)'; c.lineWidth = 5;
      c.beginPath();
      if (a[4]) c.arc(a[0], a[2] - 40, a[3] * .52 + 8, Math.PI * 1.15, Math.PI * 1.7); else { c.moveTo(a[0] - 8, a[2]); c.lineTo(a[0] - 8, a[1] + 6); }
      c.stroke();
    }
  }

  function drownedBack(c, r) {
    let g = c.createLinearGradient(0, 0, 0, 360);
    g.addColorStop(0, '#020a0b'); g.addColorStop(.4, '#06201f'); g.addColorStop(.78, '#0b3532'); g.addColorStop(1, '#1a5148');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    g = c.createLinearGradient(0, 250, 0, 350);
    g.addColorStop(0, 'rgba(60,150,130,0)'); g.addColorStop(.55, 'rgba(60,160,140,.26)'); g.addColorStop(1, 'rgba(10,40,38,.5)');
    c.fillStyle = g; c.fillRect(0, 250, W, 110);
    // light shafts from the ceiling
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const s of [[420, 40, 130, 300], [610, 20, 170, 320], [980, 30, 120, 300]]) {
      const gr = c.createLinearGradient(0, 100, 0, 340);
      gr.addColorStop(0, 'rgba(150,235,210,.12)'); gr.addColorStop(1, 'rgba(110,200,180,0)');
      c.fillStyle = gr; c.beginPath(); c.moveTo(s[0], s[1] + 80); c.lineTo(s[0] + 70, s[1] + 80); c.lineTo(s[0] + s[2] + 90, s[3]); c.lineTo(s[0] + s[2] - 60, s[3]); c.closePath(); c.fill();
    }
    c.restore();
    drownedArches(c);
    // great stone pillars with carved faces, runes, moss and glowing mushrooms
    for (const p of [[250, 34, 330], [560, 30, 310], [700, 24, 300], [1000, 32, 318]]) drownedPillar(c, p, r);
    // waterfall at the back
    const fx = 776, fw = 40;
    c.fillStyle = '#040d0d'; c.beginPath(); c.moveTo(fx - fw, 322); c.lineTo(fx - fw * .7, 176); c.lineTo(fx + fw * .7, 176); c.lineTo(fx + fw, 322); c.closePath(); c.fill();
    for (let i = 0; i < 11; i++) {
      const x = fx - fw + 6 + i * (fw * 2 - 12) / 10;
      c.fillStyle = 'rgba(' + (120 + r() * 60 | 0) + ',' + (215 + r() * 30 | 0) + ',' + (200 + r() * 30 | 0) + ',' + (.16 + r() * .24) + ')';
      c.fillRect(x, 176 + r() * 6, 3 + r() * 3, 142 - r() * 12);
    }
    c.save(); c.globalCompositeOperation = 'lighter';
    const fg = c.createRadialGradient(fx, 326, 6, fx, 326, 150);
    fg.addColorStop(0, 'rgba(170,255,235,.36)'); fg.addColorStop(.5, 'rgba(80,200,180,.14)'); fg.addColorStop(1, 'rgba(40,120,110,0)');
    c.fillStyle = fg; c.beginPath(); c.ellipse(fx, 328, 160, 40, 0, 0, TAU); c.fill();
    c.restore();
    // hanging kelp and vines
    c.lineCap = 'round';
    for (let i = 0; i < 18; i++) {
      const x = r() * W, len = 40 + r() * 90, sw = (r() - .5) * 30, y0 = 60 + r() * 90;
      c.strokeStyle = 'rgba(8,30,24,.9)'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(x, y0); c.quadraticCurveTo(x + sw, y0 + len * .5, x + sw * .4, y0 + len); c.stroke();
      for (let k = 1; k <= 3; k++) ell(c, x + sw * .5 * (k / 4), y0 + len * (k / 4), 7, 3.4, 'rgba(20,74,54,' + (.5 + r() * .3) + ')', null, 0, r() * 2);
    }
    // dark water floor outside the pit
    g = c.createLinearGradient(0, 300, 0, H);
    g.addColorStop(0, '#0b2a27'); g.addColorStop(.4, '#061715'); g.addColorStop(1, '#020808');
    c.fillStyle = g; c.fillRect(0, 300, W, H - 300);
    for (let i = 0; i < 26; i++) { const x = r() * W, y = 330 + r() * 46; c.fillStyle = 'rgba(110,210,190,' + (.04 + r() * .08) + ')'; c.fillRect(x, y, 26 + r() * 46, 2); }
  }

  function drownedPit(c, r) {
    let g;
    // pit + flooded flagstone floor
    pitFrame(c, '#020807');
    c.save(); c.beginPath(); c.ellipse(ax, ay, arx, ary, 0, 0, TAU); c.clip();
    g = c.createRadialGradient(ax - 60, ay - 50, 40, ax, ay, arx * 1.05);
    g.addColorStop(0, '#5d8073'); g.addColorStop(.36, '#3d5a50'); g.addColorStop(.72, '#223833'); g.addColorStop(1, '#0b1816');
    c.fillStyle = g; c.fillRect(ax - arx - 10, ay - ary - 10, arx * 2 + 20, ary * 2 + 20);
    let row = 0;
    for (let y = 246; y < 690; y += 23) {
      const off = (row % 2) * 29;
      for (let x = 70 - off; x < 1215; x += 58) {
        const jx = (r() - .5) * 5, jy = (r() - .5) * 4;
        if (r() < .09) continue;
        c.fillStyle = r() < .4 ? 'rgba(20,40,36,' + (.35 + r() * .2) + ')' : 'rgba(150,200,180,' + (.04 + r() * .07) + ')';
        c.beginPath(); c.moveTo(x + 3 + jx, y + 3 + jy); c.lineTo(x + 54 + jx, y + 3 + jy); c.lineTo(x + 55 + jx, y + 19 + jy); c.lineTo(x + 3 + jx, y + 20 + jy); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(4,10,9,.6)'; c.lineWidth = 2.4; c.stroke();
        c.strokeStyle = 'rgba(170,220,200,.1)'; c.lineWidth = 1.4; line(c, x + 5 + jx, y + 5 + jy, x + 50 + jx, y + 5 + jy);
      }
      row++;
    }
    g = c.createRadialGradient(ax + 60, ay + 30, 30, ax, ay, arx);
    g.addColorStop(0, 'rgba(70,180,165,.22)'); g.addColorStop(.6, 'rgba(40,120,115,.14)'); g.addColorStop(1, 'rgba(10,40,44,.1)');
    c.fillStyle = g; c.fillRect(ax - arx, ay - ary, arx * 2, ary * 2);
    c.strokeStyle = 'rgba(170,240,225,.16)'; c.lineWidth = 2.4; c.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const x = ax + (r() - .5) * arx * 1.7, y = ay + (r() - .5) * ary * 1.6, w = 26 + r() * 60;
      c.beginPath(); c.moveTo(x - w, y); c.quadraticCurveTo(x, y - 4, x + w, y); c.stroke();
    }
    for (let i = 0; i < 3; i++) ell(c, ax + 70, ay - ary + 34 + i * 15, 150 - i * 20, 14, 'rgba(14,32,29,' + (.5 - i * .1) + ')', 'rgba(120,190,170,.12)', 2);
    runeRing(c, '#7ff0dc', '#b8fff2', 1, 'wave');
    innerShade(c, .48);
    c.restore();
    rimRings(c, '#031110', '#3c5d53', 'rgba(150,230,210,.34)', '#1a302b');
    for (let i = 0; i < 26; i++) {
      const a = 2.2 + r() * 3.9;
      const x = ax + Math.cos(a) * (arx + 2), y = ay + Math.sin(a) * (ary + 2);
      ell(c, x, y, 3 + r() * 3, 2.4 + r() * 2, 'rgba(150,180,160,.4)', 'rgba(0,0,0,.5)', 1);
    }
  }

  function buildDrowned(c) {
    const r = mulberry32(33451);
    drownedBack(c, r);
    drownedPit(c, r);
    let g;
    poleBanner(c, 300, 316, .92, '#1c463a', '#5fb09a', '#d6fff4', 3);
    poleBanner(c, 962, 322, .92, '#1c463a', '#5fb09a', '#d6fff4', 0);
    brazier(c, 122, 352, '#3a2c22', '#26352f', '#7fa595', 'rgba(140,255,225,.34)');
    brazier(c, 1158, 352, '#3a2c22', '#26352f', '#7fa595', 'rgba(140,255,225,.34)');
    drownedCorner(c, true); drownedCorner(c, false);
    g = c.createLinearGradient(0, H - 150, 0, H);
    g.addColorStop(0, 'rgba(0,6,6,0)'); g.addColorStop(1, 'rgba(0,6,6,.66)');
    c.fillStyle = g; c.fillRect(0, H - 150, W, 150);  }

  function drownedLive(c, t) {
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const b of C.drowned.braziers) {
      const fl = .82 + Math.sin(t * 9 + b[0]) * .08 + Math.sin(t * 17 + b[0]) * .05;
      const g = radialGrad(c, 'brazier:drowned', 0, 0, 10, 0, 0, 260,
        [[0, 'rgba(110,255,220,1)'], [.42, 'rgba(50,180,160,' + (.06 / .16) + ')'], [1, 'rgba(20,90,90,0)']]);
      c.save(); c.globalAlpha = .16 * fl; c.translate(b[0], b[1] - 6);
      c.fillStyle = g; c.beginPath(); c.ellipse(0, 6, 290, 90, 0, 0, TAU); c.fill(); c.restore();
    }
    for (let i = 0; i < 7; i++) {
      const yy = 176 + ((t * 150 + i * 29) % 150);
      const xx = 748 + i * 8.4;
      c.fillStyle = 'rgba(190,255,238,' + (.16 * (1 - (yy - 176) / 160)) + ')';
      c.fillRect(xx, yy, 3 + (i % 3), 16 + (i % 4) * 6);
    }
    for (let i = 0; i < 22; i++) {
      const k = ((i * .173 + t * (.02 + (i % 4) * .006)) % 1);
      const x = ((i * 271.3 + Math.sin(t * .6 + i) * 52 + W) % W);
      const y = 560 - k * 420;
      c.fillStyle = 'rgba(150,255,225,' + (Math.sin(k * Math.PI) * .34) + ')';
      c.beginPath(); c.arc(x, y, 1.2 + (i % 3) * .7, 0, TAU); c.fill();
    }
    c.restore();
    const f = C.drowned;
    flame(c, f.braziers[0][0], f.braziers[0][1] - 84, t, .7, f.flame, f.glow, 140);
    flame(c, f.braziers[1][0], f.braziers[1][1] - 84, t, 2.4, f.flame, f.glow, 140);
  }

  /* ============================================================
     ARENA 3 — THE DOOMSPIRE
     ============================================================ */
  function doomCorner(c, left) {
    c.save(); if (!left) { c.translate(W, 0); c.scale(-1, 1); }
    c.fillStyle = '#060303'; c.strokeStyle = '#020101'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-10, H + 10); c.lineTo(-10, 604); c.lineTo(26, 566); c.lineTo(56, 592); c.lineTo(86, 610); c.lineTo(118, 584); c.lineTo(140, 622); c.lineTo(182, 634); c.lineTo(214, 680); c.lineTo(250, H + 10); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,120,50,.24)';
    c.beginPath(); c.moveTo(26, 566); c.lineTo(56, 592); c.lineTo(40, 620); c.lineTo(14, 600); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(118, 584); c.lineTo(140, 622); c.lineTo(116, 646); c.lineTo(96, 622); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,140,60,.45)'; c.lineWidth = 2.4; c.lineCap = 'round';
    line(c, 26, 566, 56, 592); line(c, 118, 584, 140, 622); line(c, 86, 610, 118, 584);
    c.restore();
  }

  function doomSpire(c, x, base, h, w) {
      c.fillStyle = '#0a0606'; c.beginPath();
      c.moveTo(x - w, base); c.lineTo(x - w * .36, base - h * .62); c.lineTo(x - w * .1, base - h); c.lineTo(x + w * .22, base - h * .7); c.lineTo(x + w * .5, base - h * .44); c.lineTo(x + w, base); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,130,70,.25)';
      c.beginPath(); c.moveTo(x - w * .1, base - h); c.lineTo(x + w * .22, base - h * .7); c.lineTo(x + w * .08, base - h * .6); c.lineTo(x - w * .06, base - h * .78); c.closePath(); c.fill();
  }

  function doomSpires(c, r) {
    for (let i = 0; i < 12; i++) { const x = 40 + i * 112 + (r() - .5) * 40, h = 80 + r() * 110, w = 20 + r() * 24; if (x > 340 && x < 560) continue; doomSpire(c, x, 336, h, w); }
  }

  function doomTower(c, tw, r) {
    const x = tw[0], base = tw[1], w = tw[2], h = tw[3];
    c.fillStyle = '#0c0707'; c.beginPath();
    c.moveTo(x - w, base); c.lineTo(x - w * .86, base - h * .78); c.lineTo(x - w * .5, base - h); c.lineTo(x - w * .16, base - h * .9); c.lineTo(x + w * .1, base - h * .98); c.lineTo(x + w * .6, base - h * .8); c.lineTo(x + w, base); c.closePath(); c.fill();
    c.strokeStyle = '#030202'; c.lineWidth = 4; c.stroke();
    c.fillStyle = 'rgba(255,120,50,.3)'; c.beginPath(); c.moveTo(x + w * .6, base - h * .8); c.lineTo(x + w, base); c.lineTo(x + w * .74, base); c.lineTo(x + w * .5, base - h * .6); c.closePath(); c.fill();
    for (let i = 0; i < 5; i++) {
      const wx = x - w * .45 + r() * w * .9, wy = base - h * .3 - r() * h * .45;
      c.fillStyle = 'rgba(255,' + (140 + r() * 60 | 0) + ',50,' + (.5 + r() * .4) + ')'; c.fillRect(wx, wy, 5, 8);
    }
    c.fillStyle = 'rgba(255,140,60,.12)'; c.beginPath(); c.ellipse(x, base - h * .5, w * 1.5, h * .55, 0, 0, TAU); c.fill();
  }

  function doomLava(c) {
    // lava fall spilling off a black cliff
    c.fillStyle = '#120909'; c.beginPath(); c.moveTo(372, 340); c.lineTo(396, 150); c.lineTo(500, 140); c.lineTo(532, 340); c.closePath(); c.fill();
    c.strokeStyle = '#040202'; c.lineWidth = 5; c.stroke();
    c.strokeStyle = 'rgba(255,140,70,.22)'; c.lineWidth = 4; line(c, 398, 150, 500, 141);
    // glowing pour: warm body with bright core streaks
    const pg = c.createLinearGradient(422, 0, 486, 0);
    pg.addColorStop(0, 'rgba(255,70,15,.85)'); pg.addColorStop(.5, 'rgba(255,190,70,.95)'); pg.addColorStop(1, 'rgba(255,90,20,.85)');
    c.fillStyle = pg; c.beginPath(); c.moveTo(432, 150); c.lineTo(476, 146); c.lineTo(488, 246); c.lineTo(420, 246); c.closePath(); c.fill();
    c.fillStyle = '#fff0b8'; c.globalAlpha = .55;
    for (let i = 0; i < 4; i++) { const x = 438 + i * 10; c.fillRect(x, 152, 3.4, 90 - i * 6); }
    c.globalAlpha = 1;
    ell(c, 448, 148, 26, 5, 'rgba(255,210,120,.8)');
    c.save(); c.globalCompositeOperation = 'lighter';
    const lg = c.createRadialGradient(447, 244, 8, 447, 244, 150);
    lg.addColorStop(0, 'rgba(255,150,50,.42)'); lg.addColorStop(.5, 'rgba(230,80,20,.18)'); lg.addColorStop(1, 'rgba(120,30,10,0)');
    c.fillStyle = lg; c.beginPath(); c.ellipse(447, 248, 170, 44, 0, 0, TAU); c.fill();
    c.restore();
  }

  function doomBack(c, r) {
    let g = c.createLinearGradient(0, 0, 0, 380);
    g.addColorStop(0, '#080202'); g.addColorStop(.34, '#1d0705'); g.addColorStop(.62, '#45110a'); g.addColorStop(.84, '#7c220d'); g.addColorStop(1, '#b84a16');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) { c.fillStyle = 'rgba(255,190,140,' + (0.05 + r() * .22) + ')'; c.fillRect(r() * W, r() * 210, 1.3, 1.3); }
    // eclipsed sun with a fiery corona
    const mx = 1000, my = 108;
    const mg = c.createRadialGradient(mx, my, 34, mx, my, 320);
    mg.addColorStop(0, 'rgba(255,120,40,.44)'); mg.addColorStop(.34, 'rgba(190,55,20,.2)'); mg.addColorStop(1, 'rgba(80,16,6,0)');
    c.fillStyle = mg; c.fillRect(640, 0, 640, 440);
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * TAU + r() * .1, len = 86 + r() * 34, wd = .05 + r() * .035;
      const cr = c.createLinearGradient(mx + Math.cos(a) * 58, my + Math.sin(a) * 58, mx + Math.cos(a) * len, my + Math.sin(a) * len);
      cr.addColorStop(0, 'rgba(255,170,70,.75)'); cr.addColorStop(1, 'rgba(255,60,20,0)');
      c.fillStyle = cr; c.beginPath();
      c.moveTo(mx + Math.cos(a - wd) * 56, my + Math.sin(a - wd) * 56);
      c.lineTo(mx + Math.cos(a) * len, my + Math.sin(a) * len);
      c.lineTo(mx + Math.cos(a + wd) * 56, my + Math.sin(a + wd) * 56); c.closePath(); c.fill();
    }
    c.restore();
    ell(c, mx, my, 56, 56, '#070202', '#ff9a3c', 3);
    c.strokeStyle = 'rgba(255,214,140,.8)'; c.lineWidth = 2; c.beginPath(); c.arc(mx, my, 55, -2.4, -.6); c.stroke();
    // smoke clouds
    for (let band = 0; band < 3; band++) {
      for (let i = 0; i < 10; i++) {
        const x = r() * W, y = 40 + band * 50 + r() * 28;
        c.fillStyle = 'rgba(' + (18 + band * 8) + ',' + (6 + band * 3) + ',4,' + (.3 + r() * .3) + ')';
        c.beginPath(); c.ellipse(x, y, 88 + r() * 110, 15 + r() * 22, (r() - .5) * .14, 0, TAU); c.fill();
      }
    }
    doomSpires(c, r);
    for (const tw of [[250, 336, 44, 118], [1100, 336, 50, 140], [640, 336, 58, 150]]) doomTower(c, tw, r);
    doomLava(c);
    // broken chains between the towers
    c.strokeStyle = '#050303'; c.lineWidth = 3; c.setLineDash([7, 5]);
    for (const ch of [[250, 232, 640, 202], [640, 200, 1000, 222], [1100, 210, 1000, 226]]) { c.beginPath(); c.moveTo(ch[0], ch[1]); c.quadraticCurveTo((ch[0] + ch[2]) / 2, Math.max(ch[1], ch[3]) + 46, ch[2], ch[3]); c.stroke(); }
    c.setLineDash([]);
    // ember haze at the back
    g = c.createLinearGradient(0, 280, 0, 376);
    g.addColorStop(0, 'rgba(255,110,40,0)'); g.addColorStop(.55, 'rgba(255,110,40,.2)'); g.addColorStop(1, 'rgba(30,8,4,.3)');
    c.fillStyle = g; c.fillRect(0, 280, W, 96);
    // burnt field outside the pit
    g = c.createLinearGradient(0, 300, 0, H);
    g.addColorStop(0, '#1b0c08'); g.addColorStop(.35, '#0f0706'); g.addColorStop(1, '#050303');
    c.fillStyle = g; c.fillRect(0, 300, W, H - 300);
  }

  function doomPit(c, r) {
    let g;
    // pit + basalt ground
    pitFrame(c, '#060202');
    c.save(); c.beginPath(); c.ellipse(ax, ay, arx, ary, 0, 0, TAU); c.clip();
    g = c.createRadialGradient(ax - 40, ay - 40, 40, ax, ay, arx * 1.05);
    g.addColorStop(0, '#40302b'); g.addColorStop(.36, '#2a1d1a'); g.addColorStop(.72, '#170e0d'); g.addColorStop(1, '#080404');
    c.fillStyle = g; c.fillRect(ax - arx - 10, ay - ary - 10, arx * 2 + 20, ary * 2 + 20);
    for (let i = 0; i < 56; i++) {
      const a = r() * TAU, rr = Math.sqrt(r());
      const x = ax + Math.cos(a) * rr * arx, y = ay + Math.sin(a) * rr * ary;
      c.fillStyle = r() < .55 ? 'rgba(0,0,0,' + (.1 + r() * .2) + ')' : 'rgba(190,160,140,' + (.03 + r() * .06) + ')';
      c.beginPath(); c.ellipse(x, y, 24 + r() * 70, 7 + r() * 18, r() * .5 - .25, 0, TAU); c.fill();
    }
    for (let i = 0; i < 12; i++) {
      let a = r() * TAU, d = 90 + r() * 240, x = ax + Math.cos(a) * d, y = ay + Math.sin(a) * d * GYS;
      c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (r() - .5) * 52; y += (r() - .5) * 22; c.lineTo(x, y); }
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(255,110,40,.2)'; c.lineWidth = 7; c.stroke();
      c.strokeStyle = 'rgba(5,3,3,.8)'; c.lineWidth = 2.6; c.stroke();
    }
    c.strokeStyle = 'rgba(255,90,26,.14)'; c.lineWidth = 70;
    c.beginPath(); c.ellipse(ax, ay, arx - 34, ary - 34, 0, 0, TAU); c.stroke();
    for (let i = 0; i < 150; i++) {
      const a = r() * TAU, rr = Math.sqrt(r());
      const x = ax + Math.cos(a) * rr * arx, y = ay + Math.sin(a) * rr * ary, s = .7 + r() * 2;
      c.fillStyle = r() < .5 ? 'rgba(4,3,3,' + (.3 + r() * .3) + ')' : 'rgba(255,140,80,' + (.05 + r() * .1) + ')';
      c.beginPath(); c.ellipse(x, y, s * 1.7, s * .7, r() * 3, 0, TAU); c.fill();
    }
    for (const b of [[470, 534, .4], [890, 566, -.3]]) {
      c.save(); c.translate(b[0], b[1]); c.rotate(b[2]);
      c.strokeStyle = '#080404'; c.lineWidth = 8; c.lineCap = 'round'; line(c, -14, 0, 15, 0);
      c.strokeStyle = '#6e5a4c'; c.lineWidth = 4; line(c, -14, 0, 15, 0);
      for (const sx of [-15, 15]) { ell(c, sx, -2.5, 3.4, 3.4, '#6e5a4c'); ell(c, sx, 2.5, 3.4, 3.4, '#6e5a4c'); }
      c.restore();
    }
    runeRing(c, '#ff8a3c', '#ffd08a', 4, 'knot');
    innerShade(c, .46);
    c.restore();
  }

  function buildDoom(c) {
    const r = mulberry32(91807);
    doomBack(c, r);
    doomPit(c, r);
    let g;
    rimRings(c, '#050202', '#3c1c13', 'rgba(255,145,75,.36)', '#24120d');
    for (let i = 0; i < 9; i++) {
      const a = 3.62 + i * .2, x = ax + Math.cos(a) * (arx + 4), y = ay + Math.sin(a) * (ary + 4), h = 26 + (i % 3) * 14, tip = i % 2 ? 6 : -4;
      c.fillStyle = '#080404'; c.strokeStyle = '#030202'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x - 10, y + 4); c.lineTo(x + tip, y - h); c.lineTo(x + 12, y + 4); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,130,60,.3)'; c.beginPath(); c.moveTo(x + tip, y - h); c.lineTo(x + 12, y + 4); c.lineTo(x + 4, y + 2); c.closePath(); c.fill();
    }
    poleBanner(c, 282, 318, .92, '#4a1611', '#c86a3a', '#ffcf8a', 4);
    poleBanner(c, 988, 324, .92, '#4a1611', '#c86a3a', '#ffcf8a', 1);
    brazier(c, 122, 352, '#2e1d15', '#241b1a', '#9a6040', 'rgba(255,150,70,.4)');
    brazier(c, 1158, 352, '#2e1d15', '#241b1a', '#9a6040', 'rgba(255,150,70,.4)');
    doomCorner(c, true); doomCorner(c, false);
    g = c.createLinearGradient(0, H - 150, 0, H);
    g.addColorStop(0, 'rgba(4,0,0,0)'); g.addColorStop(1, 'rgba(4,0,0,.66)');
    c.fillStyle = g; c.fillRect(0, H - 150, W, 150);  }

  function doomLive(c, t) {
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const b of C.doom.braziers) {
      const fl = .82 + Math.sin(t * 9 + b[0]) * .08 + Math.sin(t * 17 + b[0]) * .05;
      const g = radialGrad(c, 'brazier:doom', 0, 0, 10, 0, 0, 270,
        [[0, 'rgba(255,130,50,1)'], [.42, 'rgba(220,80,30,.4)'], [1, 'rgba(120,30,10,0)']]);
      c.save(); c.globalAlpha = .2 * fl; c.translate(b[0], b[1] - 6);
      c.fillStyle = g; c.beginPath(); c.ellipse(0, 6, 300, 94, 0, 0, TAU); c.fill(); c.restore();
    }
    const mx = 1000, my = 108, pul = .8 + .2 * Math.sin(t * 1.7);
    const cg = radialGrad(c, 'moon:doom', 0, 0, 56, 0, 0, 150,
      [[0, 'rgba(255,150,60,1)'], [.5, 'rgba(230,80,24,.5)'], [1, 'rgba(150,40,10,0)']]);
    c.save(); c.globalAlpha = .16 * pul; c.translate(mx, my);
    c.fillStyle = cg; c.beginPath(); c.arc(0, 0, 150, 0, TAU); c.fill(); c.restore();
    for (let i = 0; i < 8; i++) {
      const yy = 150 + ((t * 130 + i * 23) % 96);
      const xx = 426 + i * 42 / 7;
      c.fillStyle = 'rgba(255,210,110,' + (.24 * (1 - (yy - 150) / 100)) + ')';
      c.fillRect(xx, yy, 3.4 + (i % 3), 10 + (i % 4) * 4);
    }
    for (let i = 0; i < 12; i++) {
      const k = ((i * .173 + t * (.02 + (i % 3) * .007)) % 1);
      const x = ((i * 271.3 + Math.sin(t * .4 + i) * 60) % W);
      const y = 470 - k * 330;
      const g2 = radialGrad(c, 'ember:doom', 0, 0, 2, 0, 0, 46,
        [[0, 'rgba(80,40,30,1)'], [1, 'rgba(40,20,16,0)']]);
      c.save(); c.globalAlpha = (1 - k) * .1; c.translate(x, y);
      c.fillStyle = g2; c.beginPath(); c.arc(0, 0, 46, 0, TAU); c.fill(); c.restore();
    }
    c.restore();
    const f = C.doom;
    flame(c, f.braziers[0][0], f.braziers[0][1] - 84, t, .4, f.flame, f.glow, 160);
    flame(c, f.braziers[1][0], f.braziers[1][1] - 84, t, 2.1, f.flame, f.glow, 160);
  }

  /* ============================================================
     ARENA 4 — THE STORM-HOWE
     ============================================================ */
  function stormCorner(c, left) {
    c.save(); if (!left) { c.translate(W, 0); c.scale(-1, 1); }
    c.fillStyle = '#050907'; c.strokeStyle = '#020403'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-10, H + 10); c.lineTo(-10, 596); c.lineTo(34, 572); c.lineTo(68, 596); c.lineTo(104, 586); c.lineTo(140, 626); c.lineTo(178, 644); c.lineTo(222, 682); c.lineTo(260, H + 10); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(150,190,80,.22)';
    c.beginPath(); c.moveTo(34, 572); c.lineTo(68, 596); c.lineTo(54, 628); c.lineTo(20, 610); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(104, 586); c.lineTo(140, 626); c.lineTo(116, 650); c.lineTo(86, 628); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(196,232,110,.4)'; c.lineWidth = 2.4; c.lineCap = 'round';
    line(c, 34, 572, 68, 596); line(c, 104, 586, 140, 626); line(c, 68, 596, 104, 586);
    for (let i = 0; i < 6; i++) {
      c.fillStyle = 'rgba(190,230,110,' + (.22 + (i % 3) * .12) + ')';
      c.beginPath(); c.arc(26 + i * 24, 632 + (i % 4) * 10, 1.8 + (i % 3) * .8, 0, TAU); c.fill();
    }
    c.restore();
  }

  function wardStone(c, x, y, h, w, lean, rune) {
    c.save(); c.translate(x, y); c.rotate(lean);
    ell(c, 4, 2, w * 1.25, w * .42, 'rgba(0,0,0,.55)');
    const g = c.createLinearGradient(-w, 0, w, 0);
    g.addColorStop(0, '#3f4a3c'); g.addColorStop(.36, '#2b342b'); g.addColorStop(.74, '#171e18'); g.addColorStop(1, '#0a0f0b');
    c.fillStyle = g; c.strokeStyle = '#040705'; c.lineWidth = 4; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(-w, 0); c.lineTo(-w * .82, -h * .42); c.lineTo(-w * .58, -h * .78); c.lineTo(-w * .12, -h);
    c.lineTo(w * .38, -h * .9); c.lineTo(w * .74, -h * .56); c.lineTo(w * .9, -h * .18); c.lineTo(w * .84, 0);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(170,200,140,.16)';
    c.beginPath(); c.moveTo(-w * .58, -h * .78); c.lineTo(-w * .12, -h); c.lineTo(w * .2, -h * .9); c.lineTo(-w * .2, -h * .58); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.36)';
    c.beginPath(); c.moveTo(w * .38, -h * .9); c.lineTo(w * .74, -h * .56); c.lineTo(w * .9, -h * .18); c.lineTo(w * .84, 0); c.lineTo(w * .4, 0); c.lineTo(w * .52, -h * .5); c.closePath(); c.fill();
    // cracks and glowing ward rune
    c.strokeStyle = 'rgba(3,6,4,.8)'; c.lineWidth = 2.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-w * .28, -h * .72); c.lineTo(-w * .06, -h * .5); c.lineTo(-w * .24, -h * .28); c.stroke();
    c.beginPath(); c.moveTo(w * .22, -h * .68); c.lineTo(w * .36, -h * .4); c.stroke();
    c.save(); c.translate(w * .04, -h * .42); runeGlyph(c, rune, w * .46, 'rgba(150,190,80,.34)', 4.2); c.restore();
    c.save(); c.translate(w * .04, -h * .42); c.globalCompositeOperation = 'lighter'; runeGlyph(c, rune, w * .46, 'rgba(220,246,140,.3)', 2.2); c.restore();
    // moss and lichen at the foot
    for (let i = 0; i < 4; i++) ell(c, -w * .8 + i * w * .5, -2 - (i % 2) * 4, w * .36, w * .14, 'rgba(70,96,48,.55)');
    c.restore();
  }

  function stormDeadTree(c, x, base, h, lean) {
      c.strokeStyle = '#070c0a'; c.lineCap = 'round';
      c.lineWidth = 9; c.beginPath(); c.moveTo(x, base); c.quadraticCurveTo(x + lean * .3, base - h * .5, x + lean, base - h); c.stroke();
      c.lineWidth = 5;
      for (let k = 0; k < 4; k++) {
        const u = .38 + k * .15, bx = x + lean * u, by = base - h * u, dirx = k % 2 ? 1 : -1, bl = h * (.28 - k * .03);
        c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo(bx + dirx * bl * .6, by - bl * .3, bx + dirx * bl, by - bl * .72); c.stroke();
      }
  }

  function stormBack(c, r) {
    let g = c.createLinearGradient(0, 0, 0, 390);
    g.addColorStop(0, '#05080b'); g.addColorStop(.3, '#0c151a'); g.addColorStop(.58, '#1a2726'); g.addColorStop(.82, '#38442f'); g.addColorStop(1, '#6b7448');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 130; i++) { c.fillStyle = 'rgba(214,230,190,' + (.05 + r() * .26) + ')'; c.fillRect(r() * W, r() * 200, 1.3, 1.3); }
    // storm glow behind the howe (baked)
    const mx = 900, my = 128;
    let mg = c.createRadialGradient(mx, my, 24, mx, my, 430);
    mg.addColorStop(0, 'rgba(232,214,110,.3)'); mg.addColorStop(.32, 'rgba(130,150,86,.16)'); mg.addColorStop(.68, 'rgba(60,90,80,.08)'); mg.addColorStop(1, 'rgba(20,34,36,0)');
    c.fillStyle = mg; c.fillRect(400, 0, 880, 470);
    // torn cloud banks
    for (let band = 0; band < 4; band++) {
      for (let i = 0; i < 9; i++) {
        const x = r() * W, y = 26 + band * 34 + r() * 26;
        c.fillStyle = 'rgba(' + (10 + band * 5) + ',' + (16 + band * 5) + ',' + (18 + band * 4) + ',' + (.3 + r() * .32) + ')';
        c.beginPath(); c.ellipse(x, y, 110 + r() * 140, 12 + r() * 20, (r() - .5) * .12, 0, TAU); c.fill();
      }
    }
    // a jagged silhouette of distant peaks and a dead tree line
    ridge(c, [[0, 276], [70, 244], [130, 262], [210, 222], [270, 252], [350, 236], [430, 264], [520, 230], [600, 256], [690, 240], [780, 260], [870, 228], [960, 250], [1050, 232], [1130, 258], [1200, 240], [1280, 256]], '#1d2a26', 372);
    c.strokeStyle = 'rgba(200,226,150,.13)'; c.lineWidth = 2.2;
    for (const p of [[210, 222, 228, 250], [520, 230, 540, 254], [870, 228, 890, 252], [1050, 232, 1068, 252]]) line(c, p[0], p[1], p[2], p[3]);
    // huge burial mound (the howe) on the horizon
    c.fillStyle = '#101a16'; c.beginPath(); c.moveTo(520, 300); c.quadraticCurveTo(680, 174, 860, 236); c.quadraticCurveTo(970, 268, 1110, 300); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(190,220,130,.16)'; c.lineWidth = 3; c.beginPath(); c.moveTo(560, 290); c.quadraticCurveTo(688, 194, 856, 244); c.stroke();
    c.fillStyle = 'rgba(6,10,8,.7)'; c.beginPath(); c.moveTo(712, 300); c.lineTo(738, 250); c.lineTo(776, 248); c.lineTo(804, 300); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(214,238,130,.26)'; c.lineWidth = 3; c.beginPath(); c.moveTo(742, 262); c.lineTo(772, 260); c.stroke();
    // distant ward stones on the ridge
    for (let i = 0; i < 9; i++) {
      const x = 70 + i * 142 + (r() - .5) * 34, h = 26 + r() * 30, w = 7 + r() * 7, y = 306 + (r() - .5) * 10;
      c.fillStyle = '#0c1512'; c.beginPath(); c.moveTo(x - w, y); c.lineTo(x - w * .5, y - h * .8); c.lineTo(x, y - h); c.lineTo(x + w * .7, y - h * .5); c.lineTo(x + w, y); c.closePath(); c.fill();
      c.fillStyle = 'rgba(180,214,110,.2)'; c.fillRect(x - 1.5, y - h * .62, 3, 7);
    }
    // dead trees
    stormDeadTree(c, 188, 336, 146, 26); stormDeadTree(c, 1096, 336, 170, -32); stormDeadTree(c, 392, 330, 104, -18);
    // rain veil at the back
    g = c.createLinearGradient(0, 180, 0, 372);
    g.addColorStop(0, 'rgba(170,200,180,0)'); g.addColorStop(.6, 'rgba(170,200,180,.08)'); g.addColorStop(1, 'rgba(24,36,28,.24)');
    c.fillStyle = g; c.fillRect(0, 180, W, 200);
    c.save(); c.strokeStyle = 'rgba(200,224,210,.08)'; c.lineWidth = 1.4;
    for (let i = 0; i < 46; i++) { const x = r() * W, y = 150 + r() * 190, len = 22 + r() * 26; c.beginPath(); c.moveTo(x, y); c.lineTo(x - len * .22, y + len); c.stroke(); }
    c.restore();
    // boggy moor outside the pit
    g = c.createLinearGradient(0, 300, 0, H);
    g.addColorStop(0, '#17231c'); g.addColorStop(.36, '#0d1612'); g.addColorStop(1, '#040806');
    c.fillStyle = g; c.fillRect(0, 300, W, H - 300);
    for (let i = 0; i < 14; i++) {
      const left = i % 2 === 0, x = left ? 40 + r() * 260 : 980 + r() * 260, y = 348 + r() * 210;
      ell(c, x, y, 40 + r() * 70, 9 + r() * 12, 'rgba(120,150,110,' + (.05 + r() * .05) + ')', 'rgba(200,228,150,.14)', 1.6);
    }
  }

  function stormWardStones(c) {
    // the living ward stones that channel the arena hazard
    const stones = ENV.stormstones || [];
    for (let i = 0; i < stones.length; i++) {
      const s = stones[i];
      wardStone(c, s.x, s.y, 92 + (i % 2) * 18, 25 + (i % 3) * 4, (i % 2 ? 1 : -1) * .07, i + 1);
    }
  }

  function stormPit(c, r) {
    let g;
    // pit + ancient turf floor
    pitFrame(c, '#040806');
    c.save(); c.beginPath(); c.ellipse(ax, ay, arx, ary, 0, 0, TAU); c.clip();
    g = c.createRadialGradient(ax - 60, ay - 50, 40, ax, ay, arx * 1.05);
    g.addColorStop(0, '#6c7650'); g.addColorStop(.34, '#4a5538'); g.addColorStop(.7, '#2a3322'); g.addColorStop(1, '#0d130d');
    c.fillStyle = g; c.fillRect(ax - arx - 10, ay - 230, arx * 2 + 20, 470);
    for (let i = 0; i < 62; i++) {
      const a = r() * TAU, rr = Math.sqrt(r());
      const x = ax + Math.cos(a) * rr * arx, y = ay + Math.sin(a) * rr * (ary - 14);
      c.fillStyle = r() < .55 ? 'rgba(16,24,14,' + (.08 + r() * .18) + ')' : 'rgba(180,200,130,' + (.03 + r() * .07) + ')';
      c.beginPath(); c.ellipse(x, y, 22 + r() * 74, 7 + r() * 18, r() * .5 - .25, 0, TAU); c.fill();
    }
    // moss patches
    for (let i = 0; i < 26; i++) {
      const a = r() * TAU, rr = Math.sqrt(r()) * .84;
      ell(c, ax + Math.cos(a) * rr * arx, ay + Math.sin(a) * rr * (ary - 14), 16 + r() * 44, 5 + r() * 11, 'rgba(110,140,64,' + (.1 + r() * .14) + ')');
    }
    // gnarled roots crawling over the turf
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let i = 0; i < 13; i++) {
      let a = r() * TAU, d = 60 + r() * 250, x = ax + Math.cos(a) * d, y = ay + Math.sin(a) * d * GYS;
      c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (r() - .5) * 54; y += (r() - .5) * 20; c.lineTo(x, y); }
      c.strokeStyle = 'rgba(10,14,8,.72)'; c.lineWidth = 5; c.stroke();
      c.strokeStyle = 'rgba(130,156,82,.24)'; c.lineWidth = 2; c.stroke();
    }
    // weathered grave slabs and small standing stones inside the arena
    for (const s of [[468, 566, 26, 10, -.18, 3], [806, 592, 22, 9, .12, 1], [612, 620, 20, 8, .04, 4]]) {
      c.save(); c.translate(s[0], s[1]); c.rotate(s[4]);
      ell(c, 2, 2, s[2] * .9, s[2] * .28, 'rgba(0,0,0,.45)');
      c.fillStyle = '#2a342a'; c.strokeStyle = '#080d09'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(-s[2] * .6, 0); c.lineTo(-s[2] * .5, -s[2] * 1.1); c.lineTo(0, -s[2] * 1.4); c.lineTo(s[2] * .55, -s[2] * 1.05); c.lineTo(s[2] * .6, 0); c.closePath(); c.fill(); c.stroke();
      runeGlyph(c, s[5], s[3], 'rgba(190,224,120,.36)', 2.4);
      c.restore();
    }
    runeRing(c, '#b4dc66', '#e8ffb0', 5, 'knot');
    innerShade(c, .46);
    c.restore();
    rimRings(c, '#050a07', '#3a4a33', 'rgba(210,236,150,.36)', '#1c2618');
    stormWardStones(c);
  }

  function buildStorm(c) {
    const r = mulberry32(55219);
    stormBack(c, r);
    stormPit(c, r);
    let g;
    poleBanner(c, 282, 318, .92, '#2c3b24', '#8ea852', '#eaf6bc', 2);
    poleBanner(c, 988, 324, .92, '#2c3b24', '#8ea852', '#eaf6bc', 5);
    brazier(c, 122, 352, '#2a2c1c', '#232a22', '#8a8040', 'rgba(236,212,96,.4)');
    brazier(c, 1158, 352, '#2a2c1c', '#232a22', '#8a8040', 'rgba(236,212,96,.4)');
    stormCorner(c, true); stormCorner(c, false);
    g = c.createLinearGradient(0, H - 150, 0, H);
    g.addColorStop(0, 'rgba(2,6,4,0)'); g.addColorStop(1, 'rgba(2,6,4,.68)');
    c.fillStyle = g; c.fillRect(0, H - 150, W, 150);  }

  function stormLive(c, t) {
    c.save(); c.globalCompositeOperation = 'lighter';
    const flash = Math.pow(Math.max(0, Math.sin(t * .83) * Math.sin(t * 1.97 + 1.2)), 18);
    if (flash > .02) {
      c.fillStyle = 'rgba(216,236,190,' + (flash * .24) + ')';
      c.fillRect(0, 0, W, 420);
      const fg = radialGrad(c, 'flash:storm', 0, 0, 10, 0, 0, 380,
        [[0, 'rgba(255,244,180,1)'], [1, 'rgba(180,210,140,0)']]);
      c.save(); c.globalAlpha = flash * .5; c.translate(900, 128);
      c.fillStyle = fg; c.fillRect(-400, -128, 800, 460); c.restore();
    }
    for (const b of C.storm.braziers) {
      const fl = .82 + Math.sin(t * 9 + b[0]) * .08 + Math.sin(t * 17 + b[0]) * .05;
      const g = radialGrad(c, 'brazier:storm', 0, 0, 10, 0, 0, 260,
        [[0, 'rgba(246,214,96,1)'], [.42, 'rgba(170,170,70,' + (.07 / .18) + ')'], [1, 'rgba(70,80,24,0)']]);
      c.save(); c.globalAlpha = .18 * fl; c.translate(b[0], b[1] - 6);
      c.fillStyle = g; c.beginPath(); c.ellipse(0, 6, 290, 90, 0, 0, TAU); c.fill(); c.restore();
    }
    // the ward stones pulse on the ground at their feet
    const stones = ENV.stormstones || [];
    for (let i = 0; i < stones.length; i++) {
      const s = stones[i];
      const p = .55 + .45 * Math.sin(t * 3.1 + i * 1.7);
      const g = radialGrad(c, 'stone:storm', 0, 0, 4, 0, 0, 86,
        [[0, 'rgba(255,238,150,1)'], [.45, 'rgba(190,210,90,.5)'], [1, 'rgba(90,110,40,0)']]);
      c.save(); c.translate(s.x, s.y); c.scale(1, GYS); c.globalAlpha = .24 * p;
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 86, 0, TAU); c.fill(); c.restore();
    }
    // drifting storm motes
    for (let i = 0; i < 22; i++) {
      const k = ((i * .173 + t * (.024 + (i % 4) * .006)) % 1);
      const x = ((i * 271.3 + Math.sin(t * .5 + i) * 58 + W) % W);
      const y = 610 - k * 500;
      c.fillStyle = 'rgba(220,238,150,' + (Math.sin(k * Math.PI) * .34) + ')';
      c.beginPath(); c.arc(x, y, 1.2 + (i % 3) * .7, 0, TAU); c.fill();
    }
    c.restore();
    const f = C.storm;
    flame(c, f.braziers[0][0], f.braziers[0][1] - 84, t, .5, f.flame, f.glow, 150);
    flame(c, f.braziers[1][0], f.braziers[1][1] - 84, t, 2.3, f.flame, f.glow, 150);
  }

  /* ============================================================
     GROUND HAZARDS (drawn under the fighters)
     All live ground pieces are 4 px blocks on the world grid: fills,
     glows and mist use an ordered 4 x 4 Bayer dither; rims, rune marks,
     cracks and sparks are chains of 4 px blocks. Positions, radii,
     squash and pulse timing match the shared IB.ENV data and the old FX.
     ============================================================ */
  const GP = 4, GP_H = 2, GP_BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const ICE_CRACKS = [
    [[-.5, -.18], [-.14, -.04], [.06, -.26], [.44, -.12]],
    [[-.14, -.04], [-.02, .3], [.3, .42]],
    [[-.14, -.04], [-.22, -.12], [-.36, .3]]
  ];
  const VENT_RUNES = [
    [[0, -1], [0, 0], [0, 1], [1, -1]],
    [[-1, -1], [0, 0], [1, -1], [0, 1]],
    [[-1, -1], [-1, 0], [-1, 1], [0, -1], [1, 0], [1, 1]],
    [[-1, -1], [1, 1], [1, -1], [-1, 1]],
    [[0, -1], [0, 0], [0, 1], [-1, 0], [1, 0]],
    [[-1, -1], [-1, 1], [0, 0], [1, -1], [1, 1]]
  ];
  const DOOM_SPARKS = ['#ff9646', '#ffab50', '#ffbf5a'];
  function gpCell(v) { return Math.floor(v / GP) * GP; }
  function gpBlock(c, x, y) {
    const bx = gpCell(x), by = gpCell(y);
    const nx = (bx + GP_H - ax) / (arx - 6), ny = (by + GP_H - ay) / (ary - 6);
    if (nx * nx + ny * ny > 1) return;
    c.fillRect(bx, by, GP, GP);
  }
  function gpDot(c, x, y, col, a) { c.fillStyle = col; c.globalAlpha = a; gpBlock(c, x, y); }
  function gpBayer(i, j, ph) { return (GP_BAYER[((j + ph) & 3) * 4 + ((i + ph * 3) & 3)] + .5) / 16; }
  function gpEllFill(c, cx, cy, rx, ry, col, a, dens, ph) {
    const x0 = gpCell(cx - rx), x1 = gpCell(cx + rx), y0 = gpCell(cy - ry), y1 = gpCell(cy + ry);
    c.fillStyle = col; c.globalAlpha = a;
    for (let py = y0; py <= y1; py += GP) {
      for (let px = x0; px <= x1; px += GP) {
        const dx = (px + GP_H - cx) / rx, dy = (py + GP_H - cy) / ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 1) continue;
        if ((1 - d) * dens > gpBayer(px / GP, py / GP, ph)) gpBlock(c, px, py);
      }
    }
  }
  function gpBand(c, cx, cy, rx, ry, lo, hi, col, a, dash) {
    const x0 = gpCell(cx - rx * hi), x1 = gpCell(cx + rx * hi), y0 = gpCell(cy - ry * hi), y1 = gpCell(cy + ry * hi);
    c.fillStyle = col; c.globalAlpha = a;
    for (let py = y0; py <= y1; py += GP) {
      for (let px = x0; px <= x1; px += GP) {
        const dx = (px + GP_H - cx) / rx, dy = (py + GP_H - cy) / ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < lo || d > hi) continue;
        if (dash > 1 && ((px / GP + py / GP) % dash) === 0) continue;
        gpBlock(c, px, py);
      }
    }
  }
  function gpStepChain(c, pts, col, a, dx, dy, mod, rem) {
    c.fillStyle = col; c.globalAlpha = a;
    let count = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const p0 = pts[k], p1 = pts[k + 1];
      const sx0 = p0[0] + dx, sy0 = p0[1] + dy, sx1 = p1[0] + dx, sy1 = p1[1] + dy;
      const steps = Math.max(1, Math.ceil(Math.hypot(sx1 - sx0, sy1 - sy0) / GP));
      for (let n = 0; n <= steps; n++) {
        if (mod > 0 && count % mod !== rem) { count++; continue; }
        gpBlock(c, sx0 + (sx1 - sx0) * n / steps, sy0 + (sy1 - sy0) * n / steps);
        count++;
      }
    }
  }
  function gpDashH(c, x0, x1, y, col, a, dash) {
    const i0 = Math.floor(x0 / GP), i1 = Math.floor(x1 / GP);
    c.fillStyle = col; c.globalAlpha = a;
    for (let i = i0; i <= i1; i++) {
      if (dash > 1 && ((i - i0) % dash) === 0) continue;
      gpBlock(c, i * GP, y);
    }
  }
  function gpFracChain(c, cx, cy, rx, ry, pts, col, a) {
    c.fillStyle = col; c.globalAlpha = a;
    for (let k = 0; k < pts.length - 1; k++) {
      const a0 = pts[k], b0 = pts[k + 1];
      const x0 = cx + a0[0] * rx, y0 = cy + a0[1] * ry, x1 = cx + b0[0] * rx, y1 = cy + b0[1] * ry;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / GP));
      for (let n = 0; n <= steps; n++) gpBlock(c, x0 + (x1 - x0) * n / steps, y0 + (y1 - y0) * n / steps);
    }
  }
  function gpRune(c, cx, cy, kind, col, a, step) {
    const m = VENT_RUNES[Math.abs(Math.round(kind)) % VENT_RUNES.length];
    c.fillStyle = col; c.globalAlpha = a;
    for (let k = 0; k < m.length; k++) gpBlock(c, cx + m[k][0] * step, cy + m[k][1] * step);
  }
  function snowIceFloe(c, ic, t, n) {
    const rx = ic.rx, ry = ic.ry;
    gpBand(c, ic.x, ic.y + GP, rx, ry, .86, 1.02, '#0a1a2a', .45, 4);
    gpEllFill(c, ic.x, ic.y, rx, ry, '#5c9fce', .72, .9, n);
    gpEllFill(c, ic.x, ic.y, rx * .78, ry * .78, '#9bd6f5', .8, .8, n + 1);
    gpEllFill(c, ic.x, ic.y, rx * .52, ry * .52, '#d8f2ff', .85, .75, n + 2);
    gpBand(c, ic.x, ic.y, rx, ry, .88, 1.02, '#f0fcff', .55, 4);
    for (let k = 0; k < ICE_CRACKS.length; k++) gpFracChain(c, ic.x, ic.y, rx, ry, ICE_CRACKS[k], '#245c8c', .8);
    for (let i = 0; i < 7; i++) {
      const ph = (t * (.5 + i * .07) + i * .23) % 1;
      const gl = Math.sin(ph * Math.PI);
      const gx = Math.cos(i * 2.4 + 1) * rx * .62 * (1 - ph * .4), gy = Math.sin(i * 1.8) * ry * .55;
      gpDot(c, ic.x + gx, ic.y + gy, '#ffffff', gl * .85);
    }
  }
  function snowIceFx(c, t) {
    c.save();
    for (let n = 0; n < ENV.ice.length; n++) snowIceFloe(c, ENV.ice[n], t, n);
    c.restore();
  }

  function drownedWaves(c, t) {
    for (let i = 0; i < 9; i++) {
      const y = 300 + i * 40, x = ax + Math.sin(t * .5 + i * 1.7) * 140 + (i % 2 ? 90 : -70), w = 50 + (i % 3) * 18;
      gpDashH(c, x - w, x + w, y, '#aaf0e1', .12, 4);
    }
  }
  function drownedVent(c, v, i, t) {
    const pulse = .55 + .45 * Math.sin(t * 2.6 + i * 1.3);
    gpEllFill(c, v.x, v.y, 62, 62 * GYS, '#5affdc', .3 * pulse, .9, i);
    gpEllFill(c, v.x, v.y, 42, 42 * GYS, '#1b2c27', .95, .95, i);
    gpEllFill(c, v.x, v.y, 28, 28 * GYS, '#2d443d', .85, .85, i + 1);
    gpEllFill(c, v.x, v.y, 16, 16 * GYS, '#45625a', .75, .8, i + 2);
    gpBand(c, v.x, v.y, 42, 42 * GYS, .84, 1.04, '#06100d', .9, 0);
    gpBand(c, v.x, v.y, 35, 35 * GYS, .76, .86, '#78c8b4', .3, 3);
    gpRune(c, v.x, v.y, i + 2, '#96ffeb', .55 + pulse * .4, 4);
    for (let k = 0; k < 2; k++) {
      const ph = (t * .42 + i * .21 + k * .5) % 1, R = 44 + ph * 46;
      gpBand(c, v.x, v.y, R, R * GYS, .9, 1.1, '#96f5e1', (1 - ph) * .4, 5);
    }
  }
  function drownedVentFx(c, t) {
    c.save();
    drownedWaves(c, t);
    for (let i = 0; i < ENV.vents.length; i++) drownedVent(c, ENV.vents[i], i, t);
    c.restore();
  }

  function doomFissureFx(c, t) {
    c.save();
    for (let f = 0; f < ENV.fissures.length; f++) {
      const pts = ENV.fissures[f];
      const pulse = .62 + .38 * Math.sin(t * 2.4 + f * 1.9);
      const sub = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        for (let k = 0; k < 5; k++) {
          const u = k / 5, nx = -(b[1] - a[1]), ny = b[0] - a[0], nl = Math.hypot(nx, ny) || 1;
          const jit = Math.sin((f * 17 + i * 7 + k * 3) * 1.7) * 9;
          sub.push([lerp(a[0], b[0], u) + nx / nl * jit, lerp(a[1], b[1], u) + ny / nl * jit]);
        }
      }
      sub.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
      gpStepChain(c, sub, '#060303', .8, GP, 0, 0, 0);
      gpStepChain(c, sub, '#060303', .8, -GP, 0, 0, 0);
      gpStepChain(c, sub, '#ff5a1a', .16 + .08 * pulse, GP * 2, 0, 2, 0);
      gpStepChain(c, sub, '#ff5a1a', .16 + .08 * pulse, -GP * 2, 0, 2, 0);
      gpStepChain(c, sub, '#ff7a24', .5 + .3 * pulse, 0, 0, 0, 0);
      gpStepChain(c, sub, '#ffd678', .55 + .4 * pulse, 0, 0, 6, 0);
      for (let i = 2; i < sub.length; i += 4) {
        const p = sub[i];
        gpStepChain(c, [p, [p[0] + (i % 2 ? 20 : -22), p[1] - 12]], '#ff8228', .35 + .25 * pulse, 0, 0, 0, 0);
      }
      for (let i = 0; i < 8; i++) {
        const p = sub[(i * 3 + 1) % sub.length];
        const ph = (t * (.5 + (i % 3) * .12) + i * .23) % 1;
        gpDot(c, p[0] + Math.sin(t * 2 + i * 2.1) * 8, p[1] - ph * 46, DOOM_SPARKS[i % 3], (1 - ph) * .8);
      }
    }
    c.restore();
  }

  function stormMist(c, t) {
    for (let i = 0; i < 7; i++) {
      const x = ax + Math.sin(t * .22 + i * 1.7) * 320, y = 350 + (i % 3) * 74;
      gpEllFill(c, x, y, 180, 32, '#bed6a0', .08, .9, i);
    }
  }
  function stormArm(c, sx, sy, k, col, a) {
    const a0 = k / 5 * TAU + .3, r2 = 38 + (k % 2) * 5;
    const pts = [[Math.cos(a0) * 18, Math.sin(a0) * 18 * GYS], [Math.cos(a0 + .18) * r2 * .7, Math.sin(a0 + .18) * r2 * .7 * GYS], [Math.cos(a0 - .05) * r2, Math.sin(a0 - .05) * r2 * GYS]];
    gpStepChain(c, pts, col, a, sx, sy, 0, 0);
  }
  function stormStone(c, s, i, t) {
    const pulse = .55 + .45 * Math.sin(t * 3.1 + i * 1.7);
    gpEllFill(c, s.x, s.y, 58, 58 * GYS, '#ffee96', .26 * pulse, .9, i);
    gpBand(c, s.x, s.y, 40, 40 * GYS, .82, 1.04, '#0a0e08', .6, 0);
    gpBand(c, s.x, s.y, 48 + pulse * 3, (48 + pulse * 3) * GYS, .9, 1.08, '#d2be5a', .32 + pulse * .34, 4);
    for (let k = 0; k < 5; k++) stormArm(c, s.x, s.y, k, '#f0e182', .26 + pulse * .36);
    for (let k = 0; k < 2; k++) {
      const ph = (t * .46 + i * .21 + k * .5) % 1, R = 42 + ph * 50;
      gpBand(c, s.x, s.y, R, R * GYS, .9, 1.08, '#f2e082', (1 - ph) * .36, 4);
    }
  }
  function stormStoneFx(c, t) {
    c.save();
    stormMist(c, t);
    const stones = ENV.stormstones || [];
    for (let i = 0; i < stones.length; i++) stormStone(c, stones[i], i, t);
    c.restore();
  }

  function drawGroundFx(c, arena, t) {
    if (arena === 1) snowIceFx(c, t);
    else if (arena === 2) drownedVentFx(c, t);
    else if (arena === 3) doomFissureFx(c, t);
    else if (arena === 4) stormStoneFx(c, t);
  }

  /* ============================================================
     FOREGROUND WEATHER
     ============================================================ */
  function weatherFrozen(c, t) {
    c.save();
    for (let i = 0; i < 96; i++) {
      const sp = 46 + (i % 6) * 16;
      const yy = ((i * 83.7 + t * sp) % (H + 40)) - 20;
      const xx = ((i * 211.3 - t * (26 + (i % 5) * 9) + Math.sin(t * 1.3 + i) * 30) % (W + 60) + W + 60) % (W + 60) - 30;
      const sz = 1 + (i % 4) * .6;
      c.fillStyle = 'rgba(228,244,255,' + (.18 + (i % 5) * .07) + ')';
      c.beginPath(); c.arc(xx, yy, sz, 0, TAU); c.fill();
    }
    c.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const k = ((i * .37 + t * .14) % 1), y = 120 + i * 62 + Math.sin(i * 2.1) * 20;
      const x = W - k * (W + 300) + 40;
      c.strokeStyle = 'rgba(214,240,255,' + (Math.sin(k * Math.PI) * .16) + ')'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 110, y + 16); c.stroke();
    }
    c.restore();
  }

  // Static colour grade for the frozen arena. Art.build bakes it into the
  // per-arena grunge overlay so the frame does not repaint a full-screen
  // radial gradient every tick.
  function weatherFrozenGrade(c) {
    const g = c.createRadialGradient(W / 2, H / 2, H * .36, W / 2, H / 2, H * .86);
    g.addColorStop(0, 'rgba(30,80,150,0)'); g.addColorStop(1, 'rgba(30,80,150,.26)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  function weatherDrowned(c, t) {
    c.save(); c.lineCap = 'round';
    for (let i = 0; i < 92; i++) {
      const sp = 560 + (i % 6) * 60;
      const yy = ((i * 97.3 + t * sp) % (H + 130)) - 60;
      const xx = ((i * 193.7 + yy * .2) % (W + 200)) - 100;
      const len = 14 + (i % 5) * 5;
      c.strokeStyle = 'rgba(180,236,224,' + (.05 + (i % 4) * .022) + ')';
      c.lineWidth = 1 + (i % 3) * .25;
      c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx - len * .2, yy + len); c.stroke();
    }
    c.restore();
    c.save();
    for (let i = 0; i < 13; i++) {
      const ph = ((t * (.55 + (i % 4) * .13) + i * .37) % 1);
      const sx = 200 + ((i * 313.7) % 880), sy = 330 + ((i * 173.3) % 280);
      c.strokeStyle = 'rgba(180,246,232,' + ((1 - ph) * .34) + ')'; c.lineWidth = 2;
      c.beginPath(); c.ellipse(sx, sy, 4 + ph * 18, (4 + ph * 18) * GYS, 0, 0, TAU); c.stroke();
    }
    c.restore();
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x = 180 + i * 320 + Math.sin(t * .14 + i * 1.4) * 80, y = 380 + (i % 2) * 70;
      const g = radialGrad(c, 'weather:drowned', 0, 0, 10, 0, 0, 290,
        [[0, 'rgba(90,190,172,.09)'], [1, 'rgba(90,190,172,0)']]);
      c.save(); c.translate(x, y); c.fillStyle = g;
      c.beginPath(); c.ellipse(0, 0, 310, 52, 0, 0, TAU); c.fill(); c.restore();
    }
    c.restore();
  }

  function weatherDrownedGrade(c) {
    const g = c.createRadialGradient(W / 2, H / 2, H * .36, W / 2, H / 2, H * .86);
    g.addColorStop(0, 'rgba(10,60,60,0)'); g.addColorStop(1, 'rgba(6,44,46,.3)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  function weatherDoom(c, t) {
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 44; i++) {
      const k = ((i * .618 + t * (.04 + (i % 5) * .009)) % 1);
      const x = ((i * 353.1) % W) + Math.sin(t * .8 + i * 1.9) * 40 - k * 40;
      const y = 650 - k * 600;
      const a = Math.sin(k * Math.PI) * (.5 + (i % 3) * .15);
      c.fillStyle = 'rgba(255,' + (110 + (i % 4) * 18) + ',48,' + a + ')';
      c.beginPath(); c.arc(x, y, 1.2 + (i % 4) * .66, 0, TAU); c.fill();
    }
    c.restore();
    c.save();
    for (let i = 0; i < 34; i++) {
      const yy = ((i * 71.9 + t * (22 + (i % 4) * 8)) % (H + 30)) - 15;
      const xx = ((i * 241.7 + Math.sin(t * .7 + i * 1.3) * 36) % W);
      c.fillStyle = 'rgba(190,176,168,' + (.1 + (i % 4) * .04) + ')';
      c.fillRect(xx, yy, 2.2, 2.2);
    }
    c.restore();
  }

  function weatherDoomGrade(c) {
    c.save(); c.globalCompositeOperation = 'lighter';
    const g = c.createLinearGradient(0, H - 150, 0, H);
    g.addColorStop(0, 'rgba(255,80,24,0)'); g.addColorStop(1, 'rgba(255,80,24,.14)');
    c.fillStyle = g; c.fillRect(0, H - 150, W, 150);
    c.restore();
    const vg = c.createRadialGradient(W / 2, H / 2, H * .36, W / 2, H / 2, H * .86);
    vg.addColorStop(0, 'rgba(60,8,4,0)'); vg.addColorStop(1, 'rgba(60,8,4,.3)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
  }

  function weatherStorm(c, t) {
    c.save(); c.lineCap = 'round';
    const flash = Math.pow(Math.max(0, Math.sin(t * .83) * Math.sin(t * 1.97 + 1.2)), 18);
    for (let i = 0; i < 104; i++) {
      const sp = 650 + (i % 6) * 70;
      const yy = ((i * 97.3 + t * sp) % (H + 140)) - 60;
      const xx = ((i * 193.7 - yy * .28) % (W + 220) + (W + 220)) % (W + 220) - 110;
      const len = 16 + (i % 5) * 6;
      c.strokeStyle = 'rgba(204,226,206,' + (.06 + (i % 4) * .025 + flash * .1) + ')';
      c.lineWidth = 1 + (i % 3) * .25;
      c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx - len * .28, yy + len); c.stroke();
    }
    c.restore();
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x = 160 + i * 330 + Math.sin(t * .16 + i * 1.5) * 90, y = 392 + (i % 2) * 66;
      const g = radialGrad(c, 'weather:storm', 0, 0, 10, 0, 0, 300,
        [[0, 'rgba(240,220,110,1)'], [1, 'rgba(150,170,80,0)']]);
      c.save(); c.globalAlpha = .07 + flash * .12; c.translate(x, y); c.fillStyle = g;
      c.beginPath(); c.ellipse(0, 0, 320, 52, 0, 0, TAU); c.fill(); c.restore();
    }
    c.restore();
  }

  function weatherStormGrade(c) {
    const g = c.createRadialGradient(W / 2, H / 2, H * .34, W / 2, H / 2, H * .86);
    g.addColorStop(0, 'rgba(40,70,44,0)'); g.addColorStop(1, 'rgba(16,34,22,.34)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  // Per-arena static colour grade (vignette/horizon glow). Baked once into
  // Art's arena overlays; the per-frame weather pass draws only moving parts.
  function drawWeatherGrade(c, arena) {
    if (arena === 1) weatherFrozenGrade(c);
    else if (arena === 2) weatherDrownedGrade(c);
    else if (arena === 3) weatherDoomGrade(c);
    else if (arena === 4) weatherStormGrade(c);
  }

  function drawWeather(c, arena, t, opts) {
    if (arena === 1) weatherFrozen(c, t);
    else if (arena === 2) weatherDrowned(c, t);
    else if (arena === 3) weatherDoom(c, t);
    else if (arena === 4) weatherStorm(c, t);
  }

  /* ============================================================
     PUBLIC API
     ============================================================ */
  function buildAll() {
    preloadImages();
    for (let id = 1; id <= 4; id++) {
      if (canvases[id]) continue;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const c = cv.getContext('2d');
      if (id === 1) buildFrozen(c); else if (id === 2) buildDrowned(c); else if (id === 3) buildDoom(c); else buildStorm(c);
      canvases[id] = cv;
    }
  }

  /* Approved mockup-17 arena art: five 1280x720 PNGs under assets/arena/.
     When one has loaded it replaces the procedural backdrop for that arena;
     the old procedural scene stays as the instant-paint fallback. */
  const ARENA_FILES = ['ashen', 'frozen', 'drowned', 'doom', 'storm'];
  const arenaImgs = [null, null, null, null, null];
  const arenaImgFailed = [false, false, false, false, false];
  function arenaImgSrc(id) { return 'assets/arena/arena-' + id + '-' + ARENA_FILES[id] + '.png'; }
  function preloadImages() {
    if (typeof Image !== 'function') return false;
    let any = false;
    for (let id = 0; id < ARENA_FILES.length; id++) {
      if (arenaImgs[id] || arenaImgFailed[id]) continue;
      const im = new Image();
      im.onload = function () { arenaImgs[id] = im; };
      im.onerror = function () { arenaImgFailed[id] = true; };
      im.src = arenaImgSrc(id);
      any = true;
    }
    return any;
  }
  function arenaImageReady(id) { return !!(arenaImgs[id] && arenaImgs[id].complete !== false); }

  function validArenaId(id) { return Number.isInteger(id) && id >= 0 && id <= 4; }
  function drawLiveOverlay(c, arena, t) {
    if (arena === 1) frozenLive(c, t);
    else if (arena === 2) drownedLive(c, t);
    else if (arena === 3) doomLive(c, t);
    else if (arena === 4) stormLive(c, t);
  }
  function drawBackdrop(c, arena, t) {
    const id = Math.round(Number(arena) || 0);
    if (!validArenaId(id)) return false;
    if (arenaImageReady(id)) {
      c.drawImage(arenaImgs[id], 0, 0);
      return true;
    }
    if (id === 0) return false;
    if (!canvases[id]) buildAll();
    if (!canvases[id]) return true;
    c.drawImage(canvases[id], 0, 0);
    drawLiveOverlay(c, id, t);
    return true;
  }

  IB.ArenaArt = { buildAll, preloadImages, arenaImageReady, arenaImgSrc, ARENA_FILES, drawBackdrop, drawGroundFx, drawWeather, drawWeatherGrade };
})();
