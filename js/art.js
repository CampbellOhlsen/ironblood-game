/**
 * @file IRONBLOOD — art.js
 * All procedural art: fjord backdrop, grunge, vikings, bosses,
 * telegraphs and effects. No external images are needed.
 * Publishes IB.Art, IB.Draw and IB.BOSS_PAL.
 */
(function () {
  'use strict';

  const IB = (window.IB = window.IB || {});
  const W = 1280, H = 720, TAU = Math.PI * 2, GYS = 0.62;
  // Middle of the player sprite above the feet anchor (same as Core.PLAYER_MID_Y).
  const PLAYER_MID_Y = (IB.Core && IB.Core.PLAYER_MID_Y) || 64;
  const PIXEL_FONT = '"VT323", "Courier New", monospace';
  const ARENA = { cx: 640, cy: 462, rx: 560, ry: 224 };
  IB.W = W; IB.H = H; IB.TAU = TAU; IB.GYS = GYS; IB.ARENA = ARENA;
  // Shared arena hazard positions (used by both the art and the game rules).
  IB.ENV = {
    mud: [{ x: 430, y: 552, rx: 96, ry: 42 }, { x: 872, y: 368, rx: 86, ry: 38 }],
    ice: [{ x: 452, y: 506, rx: 128, ry: 54 }, { x: 838, y: 416, rx: 112, ry: 48 }],
    vents: [{ x: 360, y: 560 }, { x: 640, y: 520 }, { x: 920, y: 548 }, { x: 470, y: 380 }, { x: 810, y: 372 }],
    fissures: [
      [[260, 540], [500, 520], [760, 545], [1010, 500]],
      [[400, 400], [600, 425], [820, 395], [990, 420]]
    ],
    stormstones: [{ x: 390, y: 548 }, { x: 640, y: 392 }, { x: 890, y: 548 }, { x: 500, y: 404 }, { x: 780, y: 404 }]
  };

  // Boss colour families. Syldr reads violet, Fafnir reads deep red, on every
  // arena floor. Shared with the game rules (js/game.js reads IB.BOSS_PAL).
  const BOSS_PAL = {
    syldr: { color: '#b45cff', mid: '#8b3dff', deep: '#5a1fb8', dark: '#37136b', hot: '#f1ddff', smoke: '#6b3fa0', aura: '#a24cff' },
    fafnir: {
      color: '#d62828', mid: '#ff5a47', deep: '#8f1414', dark: '#4d0b0b', hot: '#ffb3a3', smoke: '#8a2a22', aura: '#d62828',
      breathPal: ['214,40,40', '255,90,80', '255,200,185'], breathP: ['#ffcabf', '#ff6b5a', '#d62828'], breathCore: ['255,220,205', '214,40,40']
    },
    hrimgrim: { color: '#f2c94c', mid: '#ffe07a', deep: '#b8861e', dark: '#5a4210', hot: '#fff6d0', smoke: '#8a7440', aura: '#ffd76a' },
    nidhogg: { color: '#9fce58', mid: '#c8ea7a', deep: '#5f7f24', dark: '#2f4012', hot: '#f4ffd0', smoke: '#5c6b3a', aura: '#b4dc66' }
  };
  IB.BOSS_PAL = BOSS_PAL;
  const SYL = BOSS_PAL.syldr, FAF = BOSS_PAL.fafnir;
  const HRI = BOSS_PAL.hrimgrim, NID = BOSS_PAL.nidhogg;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  // OS/browser reduced-motion setting: spawn-ins then use a plain fade with
  // no ground rise, no embers and no screen shake.
  const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Hex parsing is done once per colour; frames call rgba() many times per draw.
  const rgbaRgbCache = new Map();
  function rgbaRgb(hex) {
    let rgb = rgbaRgbCache.get(hex);
    if (rgb !== undefined) return rgb;
    let h = hex.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    rgb = ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
    rgbaRgbCache.set(hex, rgb);
    return rgb;
  }
  function rgba(hex, a) {
    if (!hex || hex[0] !== '#') return hex;
    return 'rgba(' + rgbaRgb(hex) + ',' + a + ')';
  }

  function ell(c, x, y, rx, ry, fill, stroke, lw, rot) {
    c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 3; c.stroke(); }
  }

  function line(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }

  // Developer tuning readers (IB.Tune is optional so isolated test sandboxes work).
  function tuneNum(key, def) {
    const T = IB.Tune;
    const v = T ? T[key] : undefined;
    return typeof v === 'number' && isFinite(v) ? v : def;
  }
  function tuneOn(key, def) {
    const T = IB.Tune;
    const v = T ? T[key] : undefined;
    return typeof v === 'boolean' ? v : def;
  }
  function tuneColor(key, def) {
    const T = IB.Tune;
    const v = T ? T[key] : undefined;
    return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def;
  }
  function tuneAuto(key, def) {
    const v = tuneColor(key, '#ffffff');
    return v === '#ffffff' ? def : v;
  }
  function mixHex(a, b, t) {
    const pa = String(a || '#ffffff').replace('#', ''), pb = String(b || '#ffffff').replace('#', '');
    const na = parseInt(pa.length === 3 ? pa[0] + pa[0] + pa[1] + pa[1] + pa[2] + pa[2] : pa, 16);
    const nb = parseInt(pb.length === 3 ? pb[0] + pb[0] + pb[1] + pb[1] + pb[2] + pb[2] : pb, 16);
    if (!isFinite(na) || !isFinite(nb)) return a;
    const k = clamp(t, 0, 1);
    const ch = (s) => Math.round(((na >> s) & 255) + (((nb >> s) & 255) - ((na >> s) & 255)) * k);
    return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  /* ============================================================
     LIGHT + MATERIAL HELPERS — shared shading for every model
     ============================================================ */
  // Mix a hex colour toward warm white (k > 0) or deep shadow (k < 0).
  function tone(hex, k) {
    if (!hex || hex[0] !== '#') return hex;
    let h = hex.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const t = k < 0 ? [10, 7, 6] : [255, 244, 224];
    const a = Math.min(1, Math.abs(k));
    return `rgb(${Math.round(r + (t[0] - r) * a)},${Math.round(g + (t[1] - g) * a)},${Math.round(b + (t[2] - b) * a)})`;
  }
  // Linear material gradient: lit at (x0,y0), shaded toward (x1,y1).
  function lgrad(c, x0, y0, x1, y1, hex, hi, lo) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, tone(hex, hi)); g.addColorStop(1, tone(hex, lo));
    return g;
  }
  // Radial material gradient with a raised centre.
  function rgrad(c, x, y, r0, r1, hex, hi, lo) {
    const g = c.createRadialGradient(x, y, r0, x, y, r1);
    g.addColorStop(0, tone(hex, hi)); g.addColorStop(1, tone(hex, lo));
    return g;
  }
  // Steel: cool light on the top-left, dark underside with a warm bounce.
  function steel(c, x0, y0, x1, y1, warm) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, '#b9c2c8');
    g.addColorStop(.3, '#77828a');
    g.addColorStop(.62, '#3f484f');
    g.addColorStop(.86, '#272d32');
    g.addColorStop(1, warm ? '#4a3729' : '#1b2024');
    return g;
  }
  // Rivet with a soft highlight dot.
  function rivet(c, x, y, r, col) {
    ell(c, x, y, r, r, col || '#c8b48e', 'rgba(0,0,0,.75)', Math.max(1, r * .5));
    c.fillStyle = 'rgba(255,245,220,.65)';
    c.beginPath(); c.arc(x - r * .3, y - r * .35, r * .34, 0, TAU); c.fill();
  }
  // Short stitches crossing the segment from (x1,y1) to (x2,y2).
  function stitch(c, x1, y1, x2, y2, n, len, col, lw) {
    const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d;
    c.strokeStyle = col; c.lineWidth = lw || 1.2; c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const k = (i + .5) / n;
      const px = x1 + dx * k, py = y1 + dy * k;
      c.beginPath(); c.moveTo(px - nx * len, py - ny * len); c.lineTo(px + nx * len, py + ny * len); c.stroke();
    }
  }

  /* ============================================================
     OFFSCREEN CANVASES
     ============================================================ */
  const bgCanvas = document.createElement('canvas'); bgCanvas.width = W; bgCanvas.height = H;
  const grungeCanvas = document.createElement('canvas'); grungeCanvas.width = W; grungeCanvas.height = H;
  // One baked overlay per arena: static weather grade plus the grunge layer.
  // All three are composited once at boot and drawn as one image per frame.
  const grungeOverlays = [null, null, null, null, null];
  const TORCHES = [{ x: 122, y: 352 }, { x: 1158, y: 352 }];

  function ridge(c, pts, fill, bottom) {
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.lineTo(W, bottom); c.lineTo(0, bottom); c.closePath();
    c.fillStyle = fill; c.fill();
  }

  // Draw one of the five rune marks used around the Ashen Pit circle.
  function drawArenaRune(c, kind) {
    const ops = [
      [[0,-12,0,12],[0,-8,9,-1],[0,1,-8,8]],
      [[-8,12,0,-12],[0,-12,8,12],[-5,5,5,5]],
      [[0,-12,0,12],[0,-12,8,-4],[8,-4,0,3]],
      [[-8,-10,0,0],[0,0,8,-10],[-6,2,0,11],[0,11,6,2]],
      [[-8,-10,-8,10],[-8,-10,7,0],[7,0,-8,10]]
    ];
    c.beginPath();
    for (const seg of ops[kind % 5]) { c.moveTo(seg[0], seg[1]); c.lineTo(seg[2], seg[3]); }
  }

  function bgSky(c, r) {
  // ---- storm sky ----
  let g = c.createLinearGradient(0, 0, 0, 360);
  g.addColorStop(0, '#030606'); g.addColorStop(.4, '#0a1316'); g.addColorStop(.7, '#1d181a');
  g.addColorStop(.9, '#4a241c'); g.addColorStop(1, '#6b3120');
  c.fillStyle = g; c.fillRect(0, 0, W, H);

  for (let i = 0; i < 150; i++) {
    c.fillStyle = `rgba(220,228,214,${0.06 + r() * 0.34})`;
    c.fillRect(r() * W, r() * 215, 1.3, 1.3);
  }

  // ---- blood moon ----
  const mx = 1000, my = 108;
  let mg = c.createRadialGradient(mx, my, 26, mx, my, 300);
  mg.addColorStop(0, 'rgba(255,150,80,.38)'); mg.addColorStop(.35, 'rgba(175,65,40,.19)');
  mg.addColorStop(1, 'rgba(70,20,15,0)');
  c.fillStyle = mg; c.fillRect(640, 0, 640, 430);

  c.save();
  c.beginPath(); c.arc(mx, my, 76, 0, TAU); c.clip();
  g = c.createRadialGradient(mx - 28, my - 30, 6, mx, my, 94);
  g.addColorStop(0, '#ffe3a3'); g.addColorStop(.42, '#e8a752'); g.addColorStop(1, '#953a27');
  c.fillStyle = g; c.fillRect(mx - 100, my - 100, 200, 200);
  for (let i = 0; i < 16; i++) {
    const a = r() * TAU, d = r() * 60;
    ell(c, mx + Math.cos(a) * d, my + Math.sin(a) * d * .9, 5 + r() * 15, 4 + r() * 10, `rgba(${70 + r() * 40 | 0},${25 + r() * 20 | 0},18,${.08 + r() * .16})`, null, 0, r() * 3);
  }
  c.strokeStyle = 'rgba(60,20,14,.25)'; c.lineWidth = 3;
  c.beginPath(); c.arc(mx - 10, my + 6, 42, .2, 2.2); c.stroke();
  // ragged clouds over the moon
  for (let i = 0; i < 6; i++) {
    c.fillStyle = `rgba(8,12,14,${.35 + r() * .3})`;
    c.beginPath();
    c.ellipse(mx - 100 + i * 42 + r() * 20, my + 20 + (i % 3) * 24 + r() * 18, 66 + r() * 30, 11 + r() * 8, -.12, 0, TAU);
    c.fill();
  }
  c.restore();
  c.strokeStyle = 'rgba(240,170,100,.12)'; c.lineWidth = 3;
  c.beginPath(); c.arc(mx, my, 94, 0, TAU); c.stroke();

  // ---- smoky clouds across the sky ----
  for (let band = 0; band < 3; band++) {
    for (let i = 0; i < 11; i++) {
      const x = r() * W, y = 35 + band * 48 + r() * 28;
      c.fillStyle = `rgba(${10 + band * 5},${13 + band * 4},${15 + band * 3},${.28 + r() * .28})`;
      c.beginPath(); c.ellipse(x, y, 80 + r() * 100, 14 + r() * 20, (r() - .5) * .14, 0, TAU); c.fill();
    }
  }

  }

  function bgMountainsAndGround(c) {
  let g;
  // ---- far + near mountains ----
  ridge(c, [[0, 250], [55, 226], [105, 235], [165, 196], [225, 224], [300, 178], [372, 222], [440, 202], [505, 234], [575, 206], [650, 230], [710, 212], [770, 236], [840, 198], [900, 222], [960, 208], [1020, 236], [1085, 186], [1140, 218], [1205, 200], [1260, 226], [1280, 222]], '#121c1e', 330);
  c.strokeStyle = 'rgba(205,200,180,.12)'; c.lineWidth = 2;
  for (const p of [[300, 178, 330, 215], [1085, 186, 1060, 218], [840, 198, 865, 220], [575, 206, 592, 225], [165, 196, 190, 218]]) { line(c, p[0], p[1], p[2], p[3]); }

  ridge(c, [[0, 275], [80, 246], [150, 268], [245, 228], [325, 270], [420, 254], [505, 276], [595, 246], [680, 272], [780, 244], [860, 272], [950, 250], [1040, 274], [1120, 236], [1205, 264], [1280, 250]], '#070d0e', 350);

  g = c.createLinearGradient(0, 200, 0, 360);
  g.addColorStop(0, 'rgba(90,50,36,0)'); g.addColorStop(.7, 'rgba(100,55,36,.3)'); g.addColorStop(1, 'rgba(20,14,12,.5)');
  c.fillStyle = g; c.fillRect(0, 200, W, 160);

  // tiny ravens in the distance
  c.strokeStyle = 'rgba(6,8,9,.8)'; c.lineWidth = 2.4; c.lineCap = 'round';
  for (const b of [[812, 84, 11], [848, 100, 8], [786, 110, 7], [1054, 62, 9]]) {
    c.beginPath(); c.moveTo(b[0] - b[2], b[1] - b[2] * .35); c.quadraticCurveTo(b[0] - b[2] * .4, b[1] - b[2] * .64, b[0], b[1]);
    c.quadraticCurveTo(b[0] + b[2] * .4, b[1] - b[2] * .64, b[0] + b[2], b[1] - b[2] * .35); c.stroke();
  }

  // ---- dark ground around the pit ----
  g = c.createLinearGradient(0, 300, 0, H);
  g.addColorStop(0, '#13100e'); g.addColorStop(.35, '#0c0b0a'); g.addColorStop(1, '#060606');
  c.fillStyle = g; c.fillRect(0, 300, W, H - 300);

  }

  function bgPalisade(c, r) {
    let g;
  // ---- palisade wall ----
  c.save();
  for (let i = 0; i < 50; i++) {
    const x = -16 + i * 27 + (r() - .5) * 4;
    const top = 246 + Math.sin(i * 1.31) * 11 + (r() - .5) * 10;
    const w = 22 + r() * 5;
    c.fillStyle = i % 3 === 0 ? '#1b1310' : '#150f0d';
    c.beginPath();
    c.moveTo(x, 352); c.lineTo(x + (r() - .5) * 5, top + 20); c.lineTo(x + w / 2, top); c.lineTo(x + w + (r() - .5) * 5, top + 21); c.lineTo(x + w, 352); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1.6; c.stroke();
    c.strokeStyle = 'rgba(112,80,54,.28)'; c.lineWidth = 2;
    line(c, x + w * .3, top + 26, x + w * .25 + (r() - .5) * 4, 342);
    c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(x + w * .62, top + 24, 3, 118);
  }
  // lashed crossbeam + iron nails
  c.strokeStyle = '#251811'; c.lineWidth = 12; c.beginPath(); c.moveTo(0, 300); c.lineTo(W, 294); c.stroke();
  c.strokeStyle = 'rgba(130,92,58,.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 295); c.lineTo(W, 289); c.stroke();
  for (let i = 0; i < 14; i++) { c.fillStyle = '#57473a'; c.fillRect(20 + i * 94, 292, 6, 6); }
  c.restore();

  // fog band at the base of the wall
  g = c.createLinearGradient(0, 296, 0, 372);
  g.addColorStop(0, 'rgba(112,80,60,0)'); g.addColorStop(.5, 'rgba(112,80,60,.16)'); g.addColorStop(1, 'rgba(12,10,9,.1)');
  c.fillStyle = g; c.fillRect(0, 296, W, 80);

  }

  function bgArenaPitShadow(c, ax, ay, arx, ary) {
  // pit drop shadow
  c.save(); c.translate(ax, ay + 16); c.scale(arx + 34, ary + 26);
  c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fillStyle = 'rgba(0,0,0,.62)'; c.fill(); c.restore();

  }

  function bgArenaSurface(c, r, ax, ay, arx, ary) {
  let g = c.createRadialGradient(ax - 40, ay - 30, 40, ax, ay, arx * 1.05);
  g.addColorStop(0, '#614c38'); g.addColorStop(.36, '#49382b'); g.addColorStop(.72, '#2f241d'); g.addColorStop(1, '#17120f');
  c.fillStyle = g; c.fillRect(ax - arx - 10, ay - ary - 10, arx * 2 + 20, ary * 2 + 20);

  // mud, ash and damp patches
  for (let i = 0; i < 70; i++) {
    const a = r() * TAU, rr = Math.sqrt(r());
    const x = ax + Math.cos(a) * rr * arx, y = ay + Math.sin(a) * rr * ary;
    c.fillStyle = r() < .5 ? `rgba(16,11,9,${.08 + r() * .16})` : `rgba(128,100,70,${.04 + r() * .08})`;
    c.beginPath(); c.ellipse(x, y, 22 + r() * 72, 7 + r() * 20, r() * .5 - .25, 0, TAU); c.fill();
  }
  // mossy corners
  for (let i = 0; i < 16; i++) {
    const side = r() < .5 ? -1 : 1;
    ell(c, ax + side * (arx * (.55 + r() * .36)), ay + (r() - .5) * ary * 1.3, 24 + r() * 42, 9 + r() * 14, `rgba(64,74,40,${.05 + r() * .1})`, null, 0);
  }

  }

  function bgArenaRuneCircle(c, ax, ay) {
  // old blood and central rune circle
  c.save(); c.translate(ax, ay + 12); c.scale(1, GYS);
  ell(c, 0, 8, 178, 164, 'rgba(58,12,10,.3)', null, 0);
  c.strokeStyle = 'rgba(104,28,20,.5)'; c.lineWidth = 10; c.beginPath(); c.arc(0, 0, 238, 0, TAU); c.stroke();
  c.strokeStyle = 'rgba(104,28,20,.34)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 210, 0, TAU); c.stroke();
  c.strokeStyle = 'rgba(128,40,26,.32)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 132, 0, TAU); c.stroke();
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * TAU, cx = Math.cos(a) * 224, cy = Math.sin(a) * 224;
    c.save(); c.translate(cx, cy); c.rotate(a + Math.PI / 2);
    c.strokeStyle = 'rgba(122,34,24,.52)'; c.lineWidth = 4; c.lineCap = 'round';
    drawArenaRune(c, i % 5); c.stroke(); c.restore();
  }
  // inner sigil: three interlaced horns
  c.strokeStyle = 'rgba(104,28,20,.4)'; c.lineWidth = 7; c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU - Math.PI / 2;
    c.beginPath(); c.arc(Math.cos(a) * 58, Math.sin(a) * 58, 58, a + .7, a + 4.7); c.stroke();
  }
  c.restore();
  }

  function bgArenaDetails(c, r, ax, ay, arx, ary) {
  // cracks
  c.strokeStyle = 'rgba(8,6,5,.5)'; c.lineWidth = 2.4; c.lineJoin = 'round';
  for (let i = 0; i < 16; i++) {
    let a = r() * TAU, d = 80 + r() * 260;
    let x = ax + Math.cos(a) * d, y = ay + Math.sin(a) * d * GYS;
    c.beginPath(); c.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (r() - .5) * 46; y += (r() - .5) * 22; c.lineTo(x, y); }
    c.stroke();
  }
  // pebbles, shards and scratches
  for (let i = 0; i < 260; i++) {
    const a = r() * TAU, rr = Math.sqrt(r());
    const x = ax + Math.cos(a) * rr * arx, y = ay + Math.sin(a) * rr * ary;
    const s = .7 + r() * 2.2;
    c.fillStyle = r() < .5 ? `rgba(14,11,9,${.25 + r() * .3})` : `rgba(170,140,100,${.08 + r() * .14})`;
    c.beginPath(); c.ellipse(x, y, s * (1 + r()), s * .65, r() * 3, 0, TAU); c.fill();
  }
  c.strokeStyle = 'rgba(210,185,140,.1)'; c.lineWidth = 1.4;
  for (let i = 0; i < 50; i++) {
    const a = r() * TAU, rr = Math.sqrt(r());
    const x = ax + Math.cos(a) * rr * arx, y = ay + Math.sin(a) * rr * ary;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - .5) * 28, y + (r() - .5) * 10); c.stroke();
  }
  // scattered bones
  for (const b of [[420, 520, .5], [860, 548, -.4], [760, 330, .2]]) {
    c.save(); c.translate(b[0], b[1]); c.rotate(b[2]);
    c.strokeStyle = '#0a0908'; c.lineWidth = 8; c.lineCap = 'round'; line(c, -14, 0, 15, 0); c.stroke();
    c.strokeStyle = '#b3a486'; c.lineWidth = 4; line(c, -14, 0, 15, 0); c.stroke();
    for (const sx of [-15, 15]) { ell(c, sx, -2.5, 3.4, 3.4, '#b3a486'); ell(c, sx, 2.5, 3.4, 3.4, '#b3a486'); }
    c.restore();
  }
  // rim shade inside the pit
  c.strokeStyle = 'rgba(0,0,0,.42)'; c.lineWidth = 54;
  c.beginPath(); c.ellipse(ax, ay, arx - 8, ary - 8, 0, 0, TAU); c.stroke();

  }

  function bgArenaRim(c, ax, ay, arx, ary) {
  // ---- arena rim ----
  c.lineCap = 'round';
  c.strokeStyle = '#060707'; c.lineWidth = 24; c.beginPath(); c.ellipse(ax, ay, arx, ary, 0, 0, TAU); c.stroke();
  c.strokeStyle = '#3c2d23'; c.lineWidth = 9; c.beginPath(); c.ellipse(ax, ay, arx + 5, ary + 5, 0, 0, TAU); c.stroke();
  c.strokeStyle = 'rgba(170,138,100,.28)'; c.lineWidth = 3; c.beginPath(); c.ellipse(ax, ay, arx + 12, ary + 12, 0, 0, TAU); c.stroke();
  c.strokeStyle = '#241a14'; c.lineWidth = 5; c.beginPath(); c.ellipse(ax, ay, arx - 9, ary - 9, 0, 0, TAU); c.stroke();

  // weight-stones along the far rim
  const stoneAngles = [3.84, 4.22, 4.62, 5.02, 5.42];
  for (let i = 0; i < stoneAngles.length; i++) {
    const a = stoneAngles[i];
    const sx = ax + Math.cos(a) * (arx + 6), sy = ay + Math.sin(a) * (ary + 6);
    const h = 56 + (i % 2) * 14, w = 28 + (i % 3) * 4;
    c.save(); c.translate(sx, sy + 2);
    ell(c, 2, 4, w * .95, 9, 'rgba(0,0,0,.55)');
    c.beginPath();
    c.moveTo(-w * .5, 0); c.lineTo(-w * .42, -h * .74); c.lineTo(-w * .16, -h); c.lineTo(w * .28, -h * .9); c.lineTo(w * .5, -h * .44); c.lineTo(w * .42, 2); c.closePath();
    c.fillStyle = '#262b2a'; c.fill(); c.strokeStyle = '#070808'; c.lineWidth = 4; c.stroke();
    c.beginPath(); c.moveTo(-w * .42, -h * .74); c.lineTo(-w * .16, -h); c.lineTo(w * .28, -h * .9); c.lineTo(w * .14, -h * .72); c.lineTo(-w * .2, -h * .68); c.closePath();
    c.fillStyle = 'rgba(108,120,110,.3)'; c.fill();
    c.strokeStyle = 'rgba(255,130,58,.42)'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-3, -h * .62); c.lineTo(4, -h * .44); c.lineTo(-4, -h * .3); c.lineTo(3, -h * .16); c.stroke();
    c.restore();
  }

  }

  function bgBanner(c, x, baseY, s) {
    c.save(); c.translate(x, baseY); c.scale(s, s);
    ell(c, 3, 2, 26, 8, 'rgba(0,0,0,.55)');
    c.strokeStyle = '#070707'; c.lineWidth = 9; c.lineCap = 'round'; line(c, 0, 0, 0, -206); c.stroke();
    c.strokeStyle = '#3b342e'; c.lineWidth = 4; line(c, 0, 0, 0, -204); c.stroke();
    c.fillStyle = '#5a564f'; c.beginPath(); c.moveTo(-6, -206); c.lineTo(0, -226); c.lineTo(6, -206); c.closePath(); c.fill();
    // cross bar
    c.strokeStyle = '#0a0a0a'; c.lineWidth = 8; line(c, -34, -196, 34, -196); c.stroke();
    c.strokeStyle = '#2e2721'; c.lineWidth = 5; line(c, -34, -197, 34, -197); c.stroke();
    // cloth
    c.beginPath();
    c.moveTo(-28, -194); c.lineTo(28, -195);
    c.lineTo(31, -112); c.lineTo(21, -95); c.lineTo(15, -110); c.lineTo(8, -78); c.lineTo(0, -101); c.lineTo(-8, -82); c.lineTo(-15, -108); c.lineTo(-23, -92); c.lineTo(-29, -124);
    c.closePath();
    c.fillStyle = '#581813'; c.fill(); c.strokeStyle = '#080808'; c.lineWidth = 3.5; c.stroke();
    // folds and grime
    c.fillStyle = 'rgba(0,0,0,.28)';
    c.beginPath(); c.moveTo(10, -192); c.lineTo(28, -194); c.lineTo(30, -126); c.lineTo(19, -140); c.closePath(); c.fill();
    c.fillStyle = 'rgba(190,155,110,.12)';
    c.beginPath(); c.moveTo(-28, -194); c.lineTo(-14, -194); c.lineTo(-18, -126); c.lineTo(-29, -140); c.closePath(); c.fill();
    // white rune
    c.strokeStyle = 'rgba(226,208,174,.72)'; c.lineWidth = 4.2; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(0, -172); c.lineTo(0, -132); c.moveTo(0, -164); c.lineTo(11, -151); c.lineTo(0, -142); c.moveTo(0, -160); c.lineTo(-11, -148); c.stroke();
    // ragged hem shadow
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(-27, -156, 55, 5);
    c.restore();
  }

  function bgBanners(c) {
  bgBanner(c, 282, 318, .92);
  bgBanner(c, 988, 324, .92);
  bgBanner(c, 640, 306, 1.04);
  }

  function bgTorches(c) {
  // ---- torches (static wood + iron basket) ----
  for (const tk of TORCHES) {
    c.save(); c.translate(tk.x, tk.y);
    ell(c, 3, 3, 20, 7, 'rgba(0,0,0,.6)');
    c.strokeStyle = '#070707'; c.lineWidth = 13; c.lineCap = 'round'; line(c, 0, 0, 0, -74); c.stroke();
    c.strokeStyle = '#473324'; c.lineWidth = 8; line(c, 0, 0, 0, -72); c.stroke();
    c.strokeStyle = 'rgba(140,100,62,.34)'; c.lineWidth = 2; line(c, -2, -6, -2, -70); c.stroke();
    // iron wrap
    c.strokeStyle = '#262524'; c.lineWidth = 5; line(c, -7, -22, 7, -22); line(c, -7, -50, 7, -50);
    // bowl
    c.fillStyle = '#262728'; c.strokeStyle = '#070707'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-22, -78); c.lineTo(22, -78); c.lineTo(15, -62); c.lineTo(-15, -62); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#5f5c57'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-20, -75); c.lineTo(20, -75); c.stroke();
    for (const sx of [-15, -7, 0, 7, 15]) { line(c, sx, -78, sx * .8, -95); }
    c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 5; line(c, -22, -78, 22, -78);
    c.restore();
  }

  }

  function bgRockCorner(c, left) {
    c.save(); if (!left) { c.translate(W, 0); c.scale(-1, 1); }
    c.fillStyle = '#080808'; c.strokeStyle = '#030303'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-10, H + 10); c.lineTo(-10, 610); c.lineTo(34, 586); c.lineTo(62, 604); c.lineTo(96, 592); c.lineTo(138, 632); c.lineTo(178, 640); c.lineTo(224, 690); c.lineTo(252, H + 10); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(118,104,88,.22)';
    c.beginPath(); c.moveTo(34, 586); c.lineTo(62, 604); c.lineTo(60, 642); c.lineTo(20, 626); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(96, 592); c.lineTo(138, 632); c.lineTo(112, 660); c.lineTo(84, 640); c.closePath(); c.fill();
    // dead grass
    c.strokeStyle = '#0b0c0a'; c.lineWidth = 3; c.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const gx = 12 + i * 13 + (i % 3) * 4, gy = 628 + (i % 4) * 14;
      c.beginPath(); c.moveTo(gx, gy); c.quadraticCurveTo(gx + (i % 2 ? 9 : -7), gy - 20, gx + (i % 3 ? 14 : -13), gy - 34); c.stroke();
    }
    // raven on a broken shield
    if (left) {
      c.save(); c.translate(84, 600); c.scale(1.15, 1.15);
      ell(c, 0, 14, 26, 8, '#141110', '#060606', 3, -.08);
      ell(c, 0, 0, 14, 15, '#0a0b0b', null, 0);
      c.beginPath(); c.moveTo(-8, -8); c.quadraticCurveTo(-20, -2, -30, -8); c.lineTo(-13, 4); c.closePath(); c.fillStyle = '#090a0a'; c.fill();
      c.beginPath(); c.arc(11, -10, 8, 0, TAU); c.fillStyle = '#0a0b0b'; c.fill();
      c.beginPath(); c.moveTo(17, -12); c.lineTo(30, -8); c.lineTo(17, -5); c.closePath(); c.fillStyle = '#181716'; c.fill();
      c.fillStyle = '#ffb247'; c.beginPath(); c.arc(13, -11, 1.7, 0, TAU); c.fill();
      c.strokeStyle = '#0a0b0b'; c.lineWidth = 2.4; line(c, 0, 12, 0, 20); line(c, 5, 12, 5, 20);
      c.restore();
    }
    c.restore();
  }

  function bgForeground(c) {
    let g;
    bgRockCorner(c, true); bgRockCorner(c, false);
    // bottom-heavy vignette baked in
    g = c.createLinearGradient(0, H - 150, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.6)');
    c.fillStyle = g; c.fillRect(0, H - 150, W, 150);
  }

  function buildBackground() {
    const c = bgCanvas.getContext('2d');
    const r = mulberry32(41721);
    const ax = ARENA.cx, ay = ARENA.cy, arx = ARENA.rx, ary = ARENA.ry;
    bgSky(c, r);
    bgMountainsAndGround(c);
    bgPalisade(c, r);
    bgArenaPitShadow(c, ax, ay, arx, ary);
    c.save();
    c.beginPath(); c.ellipse(ax, ay, arx, ary, 0, 0, TAU); c.clip();
    bgArenaSurface(c, r, ax, ay, arx, ary);
    bgArenaRuneCircle(c, ax, ay);
    bgArenaDetails(c, r, ax, ay, arx, ary);
    c.restore();
    bgArenaRim(c, ax, ay, arx, ary);
    bgBanners(c);
    bgTorches(c);
    bgForeground(c);
  }



  function buildGrungeOverlays() {
    if (!IB.ArenaArt || !IB.ArenaArt.drawWeatherGrade) return;
    for (let arena = 1; arena <= 4; arena++) {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const c = cv.getContext('2d');
      IB.ArenaArt.drawWeatherGrade(c, arena);
      c.save(); c.globalAlpha = .82; c.drawImage(grungeCanvas, 0, 0); c.restore();
      grungeOverlays[arena] = cv;
    }
  }

  function grungeDaubs(c, r) {
    for (let i = 0; i < 42; i++) {
      const x = r() * W, y = r() * H, rad = 60 + r() * 180;
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      const dark = r() < .72;
      g.addColorStop(0, dark ? `rgba(0,0,0,${.07 + r() * .1})` : `rgba(190,160,120,${.025 + r() * .035})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill();
    }
  }

  function grungeGrit(c, r) {
    for (let i = 0; i < 5200; i++) {
      const x = r() * W, y = r() * H, s = r() < .9 ? 1 : 2;
      c.fillStyle = r() < .6 ? `rgba(0,0,0,${.1 + r() * .32})` : `rgba(235,220,190,${.025 + r() * .09})`;
      c.fillRect(x, y, s + (r() < .18 ? 1 : 0), s);
    }
  }

  function grungeScratches(c, r) {
    for (let i = 0; i < 60; i++) {
      const x = r() * W, y = r() * H, a = (r() - .5) * .9 + (r() < .25 ? -.8 : 0), len = 14 + r() * 110;
      c.strokeStyle = r() < .55 ? `rgba(0,0,0,${.12 + r() * .22})` : `rgba(236,222,192,${.04 + r() * .1})`;
      c.lineWidth = .7 + r() * 1.3;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); c.stroke();
    }
  }

  function grungeDrips(c, r) {
    for (let i = 0; i < 22; i++) {
      const x = r() * W, y = r() * H * .7, len = 30 + r() * 130;
      const g = c.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, `rgba(0,0,0,${.16 + r() * .16})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.strokeStyle = g; c.lineWidth = 1 + r() * 2.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - .5) * 9, y + len); c.stroke();
    }
  }

  function grungeEdgeBurn(c) {
    const vg = c.createRadialGradient(W / 2, H / 2, H * .32, W / 2, H / 2, H * .84);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(.72, 'rgba(0,0,0,.18)'); vg.addColorStop(1, 'rgba(0,0,0,.78)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
  }

  function buildGrunge() {
    const c = grungeCanvas.getContext('2d');
    const r = mulberry32(9921);
    c.clearRect(0, 0, W, H);
    grungeDaubs(c, r);
    grungeGrit(c, r);
    grungeScratches(c, r);
    grungeDrips(c, r);
    grungeEdgeBurn(c);
  }

  /* ============================================================
     AMBIENT WEATHER
     ============================================================ */
  // Arena 0 (the menu and Ashen Pit backdrop) reuses one gradient per shape
  // and context. Moving glows translate the context to their centre and
  // animated brightness scales with globalAlpha, so live frames allocate no
  // gradients. Build-time gradients stay uncached.
  const hotGradCaches = new WeakMap();
  function cachedGrad(c, key, make) {
    let cache = hotGradCaches.get(c);
    if (!cache) { cache = new Map(); hotGradCaches.set(c, cache); }
    let g = cache.get(key);
    if (!g) {
      if (cache.size >= 32) cache.clear();
      g = make(); cache.set(key, g);
    }
    return g;
  }
  function cachedRadial(c, key, r0, r1, stops) {
    return cachedGrad(c, key, () => {
      const g = c.createRadialGradient(0, 0, r0, 0, 0, r1);
      for (const s of stops) g.addColorStop(s[0], s[1]);
      return g;
    });
  }

  function drawTorchFlame(c, x, y, t, phase) {
    const sway = Math.sin(t * 7 + phase) * 5 + Math.sin(t * 13 + phase * 2.1) * 2.6;
    c.save();
    c.globalCompositeOperation = 'lighter';
    const gl = cachedRadial(c, 'torchFlame', 4, 150, [
      [0, 'rgba(255,150,60,.34)'], [.35, 'rgba(240,95,35,.15)'], [1, 'rgba(200,60,20,0)']
    ]);
    c.save(); c.translate(x + sway * .4, y - 18); c.fillStyle = gl;
    c.beginPath(); c.arc(0, 0, 150, 0, TAU); c.fill(); c.restore();
    c.globalCompositeOperation = 'source-over';

    function flame(w, h, sw, fill, alpha) {
      c.fillStyle = fill; c.globalAlpha = alpha;
      c.beginPath(); c.moveTo(x - w, y + 4);
      c.bezierCurveTo(x - w * 1.7, y - h * .3, x + sw - w * .6, y - h * .55, x + sw, y - h);
      c.bezierCurveTo(x + sw + w * .6, y - h * .55, x + w * 1.35, y - h * .28, x + w, y + 4);
      c.quadraticCurveTo(x + sw * .3, y + 14, x - w, y + 4);
      c.closePath(); c.fill(); c.globalAlpha = 1;
    }
    flame(16, 66, sway, '#b83418', .92);
    flame(11, 51, sway * 1.2 + 3, '#ff8227', .96);
    flame(7, 34, sway * .9 - 2, '#ffd66b', .96);
    flame(3.5, 19, sway * .5, '#fff3c9', .95);
    // sparks
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const k = ((t * (.55 + i * .07) + i * .37 + phase) % 1);
      const sx = x + Math.sin(t * 5 + i * 2.3) * (10 + k * 22), sy = y - 20 - k * 90;
      c.fillStyle = `rgba(255,${140 + i * 12},60,${(1 - k) * .8})`;
      c.beginPath(); c.arc(sx, sy, 2 - k * 1.2, 0, TAU); c.fill();
    }
    c.restore();
  }

  function drawBackdrop(c, t, arena) {
    if (IB.ArenaArt && IB.ArenaArt.drawBackdrop && IB.ArenaArt.drawBackdrop(c, arena || 0, t)) return;
    c.drawImage(bgCanvas, 0, 0);
    // torch light spills onto the ground
    c.save();
    c.globalCompositeOperation = 'lighter';
    const torchGlow = cachedRadial(c, 'torchGlow', 10, 260, [
      [0, 'rgba(255,120,45,1)'], [.4, 'rgba(210,80,30,.4)'], [1, 'rgba(120,40,15,0)']
    ]);
    for (const tk of TORCHES) {
      const fl = .82 + Math.sin(t * 9 + tk.x) * .08 + Math.sin(t * 17 + tk.x) * .05;
      c.save(); c.globalAlpha = .2 * fl; c.translate(tk.x, tk.y - 6);
      c.fillStyle = torchGlow; c.beginPath(); c.ellipse(0, 6, 300, 92, 0, 0, TAU); c.fill(); c.restore();
    }
    c.restore();
    drawTorchFlame(c, TORCHES[0].x, TORCHES[0].y - 82, t, .4);
    drawTorchFlame(c, TORCHES[1].x, TORCHES[1].y - 82, t, 2.1);
    // low drifting ash behind the fight
    c.save();
    for (let i = 0; i < 34; i++) {
      const k = ((i * .137 + t * (.014 + (i % 4) * .004)) % 1);
      const x = ((i * 271.3 + Math.sin(t * .5 + i) * 44) % (W + 80)) - 40;
      const y = 300 - k * 280;
      c.fillStyle = `rgba(205,190,164,${(1 - k) * .24})`;
      c.beginPath(); c.arc(x, y, 1 + (i % 3) * .7, 0, TAU); c.fill();
    }
    c.restore();
    // tattered fog across the back of the wall
    c.save();
    c.globalCompositeOperation = 'lighter';
    const fog = cachedRadial(c, 'fog', 10, 280, [
      [0, 'rgba(120,84,62,.12)'], [1, 'rgba(120,84,62,0)']
    ]);
    for (let i = 0; i < 3; i++) {
      const x = 250 + i * 380 + Math.sin(t * .12 + i) * 80;
      c.save(); c.translate(x, 330); c.fillStyle = fog;
      c.beginPath(); c.ellipse(0, 0, 300, 46, 0, 0, TAU); c.fill(); c.restore();
    }
    c.restore();
  }

  function drawWeatherWashes(c, t, opts) {
    // low health / damage wash
    const lowPulse = opts.lowHp ? (.14 + .1 * Math.sin(t * 6.5)) : 0;
    const red = Math.max(lowPulse, opts.redFlash || 0);
    if (red > 0.005) {
      c.save();
      if (red <= 1) {
        // Unit-alpha stops scaled by globalAlpha; red > 1 has per-stop alpha
        // clamping, so that rare case keeps a fresh gradient for exact output.
        const g = cachedRadial(c, 'lowHpWash', H * .28, H * .82, [
          [0, 'rgba(120,0,0,0)'], [.65, 'rgba(140,8,4,.65)'], [1, 'rgba(160,10,6,1)']
        ]);
        c.globalAlpha = red; c.fillStyle = g;
      } else {
        const g = c.createRadialGradient(W / 2, H / 2, H * .28, W / 2, H / 2, H * .82);
        g.addColorStop(0, 'rgba(120,0,0,0)'); g.addColorStop(.65, `rgba(140,8,4,${red * .65})`); g.addColorStop(1, `rgba(160,10,6,${red})`);
        c.fillStyle = g;
      }
      c.fillRect(0, 0, W, H); c.restore();
    }
    // light gold pulse from the screen edge when a hit is blocked
    const bfl = Math.min(1, opts.blockFlash || 0);
    if (bfl > 0.005) {
      const g = cachedRadial(c, 'blockWash', H * .3, H * .86, [
        [0, 'rgba(255,244,214,0)'], [.7, 'rgba(255,236,190,.26)'], [1, 'rgba(255,246,220,.55)']
      ]);
      c.save(); c.globalAlpha = bfl; c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
    }
  }

  function drawWeatherRain(c, t) {
    c.save();
    c.lineCap = 'round';
    for (let i = 0; i < 108; i++) {
      const sp = 520 + (i % 7) * 64;
      const yy = ((i * 97.3 + t * sp) % (H + 130)) - 60;
      const xx = ((i * 193.7 + yy * .24) % (W + 220)) - 120;
      const len = 16 + (i % 5) * 5;
      c.strokeStyle = `rgba(196,210,208,${.05 + (i % 4) * .021})`;
      c.lineWidth = 1 + (i % 3) * .25;
      c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx - len * .28, yy + len); c.stroke();
    }
    c.restore();
  }

  function drawWeatherEmbers(c, t) {
    // warm embers floating in front of the scene
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 42; i++) {
      const k = ((i * .618 + t * (.03 + (i % 5) * .008)) % 1);
      const baseX = (i * 353.1) % W;
      const x = baseX + Math.sin(t * .7 + i * 1.9) * 42 + k * 46;
      const y = 610 - k * 560;
      const a = Math.sin(k * Math.PI) * (.5 + (i % 3) * .15);
      c.fillStyle = `rgba(255,${110 + (i % 4) * 18},48,${a})`;
      c.beginPath(); c.arc(x, y, 1.2 + (i % 4) * .65, 0, TAU); c.fill();
    }
    c.restore();
  }

  function drawWeatherOverlay(c, arena) {
    // Pre-baked arena grade + grunge, or grunge alone on the menu backdrop.
    const arenaOverlay = arena >= 1 && arena <= 4 ? grungeOverlays[arena] : null;
    if (arenaOverlay) c.drawImage(arenaOverlay, 0, 0);
    else { c.save(); c.globalAlpha = .82; c.drawImage(grungeCanvas, 0, 0); c.restore(); }
  }

  function drawWeather(c, t, opts) {
    opts = opts || {};
    drawWeatherWashes(c, t, opts);
    const arena = opts.arena | 0;
    if (arena > 0 && IB.ArenaArt && IB.ArenaArt.drawWeather) {
      IB.ArenaArt.drawWeather(c, arena, t, opts);
    } else {
      drawWeatherRain(c, t);
      drawWeatherEmbers(c, t);
    }
    drawWeatherOverlay(c, arena);
  }

  // Ground hazard art drawn under the fighters. Arena A (0) is painted here;
  // arenas 1-3 are delegated to js/arenaart.js.
  function drawGroundFx(c, arena, t) {
    if (arena > 0 && IB.ArenaArt && IB.ArenaArt.drawGroundFx) { IB.ArenaArt.drawGroundFx(c, arena, t); return; }
    if (arena !== 0) return;
    c.save();
    for (const m of IB.ENV.mud) {
      c.save(); c.translate(m.x, m.y); c.scale(1, m.ry / m.rx);
      const g = cachedGrad(c, 'mud:' + m.rx, () => {
        const gg = c.createRadialGradient(-m.rx * .2, -m.rx * .25, m.rx * .1, 0, 0, m.rx);
        gg.addColorStop(0, 'rgba(30,22,15,.78)'); gg.addColorStop(.62, 'rgba(46,34,22,.62)'); gg.addColorStop(.88, 'rgba(84,62,38,.4)'); gg.addColorStop(1, 'rgba(60,44,28,0)');
        return gg;
      });
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, m.rx, 0, TAU); c.fill();
      // wet highlight and slow bubbles
      c.strokeStyle = 'rgba(214,186,140,.16)'; c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.arc(-m.rx * .16, -m.rx * .14, m.rx * .5, 3.5, 4.9); c.stroke();
      for (let i = 0; i < 4; i++) {
        const ph = (t * (.22 + i * .05) + i * .27) % 1;
        const bx = Math.cos(i * 2.1 + 1) * m.rx * .45, by = Math.sin(i * 1.7) * m.rx * .4;
        c.strokeStyle = `rgba(190,164,122,${(1 - ph) * .3})`; c.lineWidth = 2;
        c.beginPath(); c.arc(bx, by, 3 + ph * 6, 0, TAU); c.stroke();
      }
      c.restore();
    }
    c.restore();
  }

  /* ============================================================
     GROUND TELEGRAPHS + RINGS
     ============================================================ */
  /* ---- per-boss marker styles: colour, rim detail and fill pattern ----
     Only the look changes here. Every marker keeps the exact shape, size
     and timing math of its attack, so the damage area never changes. */
  const MARKER_STYLES = {
    foe:       { color: '#ff5a32', hot: '#ffe6c4', fill: 'plain',    tick: 'bars' },
    skarn:     { color: '#eadcae', hot: '#fff7dc', fill: 'fracture', tick: 'bone' },
    syldr:     { color: SYL.color, hot: SYL.hot, fill: 'embers',   tick: 'flame' },
    vargr:     { color: '#bfe9ff', hot: '#f4fbff', fill: 'claw',     tick: 'claw' },
    fafnir:    { color: FAF.color, hot: FAF.hot, fill: 'scales',   tick: 'scale' },
    mordred:   { color: '#a8c060', hot: '#ffe6a8', fill: 'chains',   tick: 'chain' },
    ran:       { color: '#7fe8ff', hot: '#f0ffff', fill: 'frost',    tick: 'frost' },
    eirvig:    { color: '#ff5a48', hot: '#ffd27a', fill: 'runes',    tick: 'rune' },
    ironblood: { color: '#cfd3da', hot: '#ff9a45', fill: 'cracks',   tick: 'rivets' },
    hrimgrim:  { color: '#f2c94c', hot: '#fff8d8', fill: 'galeward', tick: 'bolt' },
    nidhogg:   { color: '#9fce58', hot: '#f2ffd0', fill: 'barrow',   tick: 'root' }
  };
  function markerStyle(key, kind) {
    const base = Object.prototype.hasOwnProperty.call(MARKER_STYLES, key) ? MARKER_STYLES[key] : MARKER_STYLES.foe;
    const custom = tuneAuto(kind === 'ring' ? 'markers.dangerColor' : 'markers.telegraphColor', '');
    if (!custom) return base;
    return { color: custom, hot: mixHex(custom, '#ffffff', .58), fill: base.fill, tick: base.tick };
  }

  /* ---- Softer ground markers (HANDOFF A5) ----
     Marker fills and lines use 0.62 alpha, every marker line width uses 0.55
     (minimum 1.4 px), and the rim pass above fighters uses base alpha 0.42.
     The hit shape, size, position and timing math above/below is unchanged. */
  const MARKER_ALPHA_SCALE = 0.62, MARKER_WIDTH_SCALE = 0.55, MARKER_MIN_WIDTH = 1.4;
  const MARKER_RIM_ALPHA = 0.42, GUARD_BACKING_ALPHA = 0.35, GUARD_BACKING_WIDTH_SCALE = 0.5;
  function softMarkerColor(v, alphaK) {
    if (typeof v !== 'string') return v;
    const s = v.trim();
    let m = s.match(/^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i);
    if (m) {
      const a = Math.max(0, Math.min(1, parseFloat(m[4]) * alphaK));
      return 'rgba(' + m[1] + ',' + m[2] + ',' + m[3] + ',' + a + ')';
    }
    m = s.match(/^rgb\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i);
    if (m) return 'rgba(' + m[1] + ',' + m[2] + ',' + m[3] + ',' + alphaK + ')';
    m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (m) {
      let h = m[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return 'rgba(' + parseInt(h.slice(0, 2), 16) + ',' + parseInt(h.slice(2, 4), 16) + ',' + parseInt(h.slice(4, 6), 16) + ',' + alphaK + ')';
    }
    return v;
  }
  function softMarkerGradient(grad, alphaK) {
    if (!grad || typeof grad.addColorStop !== 'function') return grad;
    return {
      addColorStop(offset, color) { grad.addColorStop(offset, softMarkerColor(color, alphaK)); },
      __grad: grad
    };
  }
  function softMarkerGradFn(ctx, fn, ak) {
    return function () { return softMarkerGradient(fn.apply(ctx, arguments), ak); };
  }
  function softMarkerGet(t, p, v, ak) {
    if (typeof v !== 'function') return v;
    if (p === 'createRadialGradient') return softMarkerGradFn(t, v, ak);
    if (p === 'createLinearGradient') return softMarkerGradFn(t, v, ak);
    return v.bind(t);
  }
  function softMarkerSet(t, p, v, ak, wk, mw) {
    if (p === 'fillStyle') { t[p] = softMarkerColor(v, ak); return true; }
    if (p === 'strokeStyle') { t[p] = softMarkerColor(v, ak); return true; }
    if (p === 'lineWidth') { t[p] = Math.max(mw, (Number(v) || 0) * wk); return true; }
    t[p] = v;
    return true;
  }
  function softMarkerCtx(ctx, alphaK = MARKER_ALPHA_SCALE, widthK = MARKER_WIDTH_SCALE, minW = MARKER_MIN_WIDTH) {
    return new Proxy(ctx, {
      get(t, p) { return softMarkerGet(t, p, t[p], alphaK); },
      set(t, p, v) { return softMarkerSet(t, p, v, alphaK, widthK, minW); }
    });
  }

  function runeGlyph(c, x, y, s, k) {
    c.beginPath();
    switch (k % 6) {
      case 0: c.moveTo(x, y - s); c.lineTo(x, y + s); c.moveTo(x, y - s * .4); c.lineTo(x + s * .7, y - s); break;
      case 1: c.moveTo(x - s * .6, y - s); c.lineTo(x, y + s); c.lineTo(x + s * .6, y - s); break;
      case 2: c.moveTo(x - s * .7, y - s); c.lineTo(x - s * .7, y + s); c.lineTo(x + s * .7, y); c.lineTo(x - s * .7, y); break;
      case 3: c.moveTo(x - s * .6, y - s); c.lineTo(x + s * .6, y + s); c.moveTo(x + s * .6, y - s); c.lineTo(x - s * .6, y + s); break;
      case 4: c.moveTo(x, y - s); c.lineTo(x, y + s); c.moveTo(x - s * .6, y - s * .2); c.lineTo(x, y - s * .7); c.lineTo(x + s * .6, y - s * .2); break;
      default: c.moveTo(x - s * .6, y - s); c.lineTo(x - s * .6, y + s * .6); c.moveTo(x - s * .6, y); c.lineTo(x + s * .7, y - s * .5); c.moveTo(x - s * .6, y + s * .6); c.lineTo(x + s * .6, y + s); break;
    }
    c.stroke();
  }

  // One small texture stamp per boss fill style, centred at x,y and turned by ang.
  const MARKER_STAMP_DRAW = {
    fracture(c, s, idx, p, col, hot) {
      c.strokeStyle = rgba(col, .3 + .26 * p); c.lineWidth = Math.max(2, s * .16);
      c.beginPath(); c.moveTo(-s, 0); c.lineTo(-s * .35, -s * .34); c.lineTo(s * .1, s * .2); c.lineTo(s, -s * .12); c.stroke();
    },
    embers(c, s, idx, p, col, hot) {
      c.strokeStyle = rgba(col, .24 + .22 * p); c.lineWidth = 2; c.beginPath(); c.moveTo(-s * .9, 0); c.lineTo(-s * .3, 0); c.stroke();
      c.fillStyle = rgba(hot, .34 + .3 * p); c.beginPath(); c.arc(0, 0, Math.max(2, s * .2), 0, TAU); c.fill();
    },
    claw(c, s, idx, p, col, hot) {
      c.rotate(.6);
      c.strokeStyle = rgba(idx % 3 === 1 ? hot : col, .32 + .26 * p); c.lineWidth = Math.max(2.4, s * .2);
      c.beginPath(); c.moveTo(-s, 0); c.lineTo(s, 0); c.stroke();
    },
    scales(c, s, idx, p, col, hot) {
      c.strokeStyle = rgba(col, .32 + .24 * p); c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, -s * .62); c.lineTo(s * .8, 0); c.lineTo(0, s * .62); c.lineTo(-s * .8, 0); c.closePath(); c.stroke();
    },
    chains(c, s, idx, p, col, hot) {
      c.strokeStyle = rgba(col, .28 + .2 * p); c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * .42, s, 0); c.stroke();
      c.fillStyle = rgba(hot, .2 + .18 * p); c.beginPath(); c.ellipse(0, -s * .15, s * .32, s * .16, 0, 0, TAU); c.fill();
    },
    frost(c, s, idx, p, col, hot) {
      c.strokeStyle = rgba(idx % 2 ? hot : col, .32 + .26 * p); c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(-s, 0); c.lineTo(s, 0); c.moveTo(s * .2, 0); c.lineTo(s * .65, -s * .42); c.moveTo(s * .2, 0); c.lineTo(s * .65, s * .42); c.stroke();
    },
    runes(c, s, idx, p, col, hot) {
      c.strokeStyle = rgba(idx % 3 === 0 ? hot : col, .36 + .26 * p); c.lineWidth = Math.max(2.2, s * .14); c.lineCap = 'round';
      runeGlyph(c, 0, 0, s * .62, idx);
    },
    cracks(c, s, idx, p, col, hot) {
      c.strokeStyle = rgba(idx % 2 ? hot : '#ff8a3d', .36 + .3 * p); c.lineWidth = Math.max(2.2, s * .16);
      c.beginPath(); c.moveTo(-s, 0); c.lineTo(-s * .3, -s * .3); c.lineTo(s * .25, s * .22); c.lineTo(s, 0); c.stroke();
    },
    galeward(c, s, idx, p, col, hot) {
      // storm zigzag with a bright core
      c.strokeStyle = rgba(col, .32 + .28 * p); c.lineWidth = Math.max(2, s * .17); c.lineJoin = 'miter';
      c.beginPath(); c.moveTo(-s, -.25 * s); c.lineTo(-s * .35, -.3 * s); c.lineTo(-s * .1, .28 * s); c.lineTo(s * .35, .22 * s); c.lineTo(s, -.22 * s); c.stroke();
      c.strokeStyle = rgba(hot, .28 + .26 * p); c.lineWidth = 2; c.beginPath(); c.moveTo(-s * .5, 0); c.lineTo(s * .5, 0); c.stroke();
    },
    barrow(c, s, idx, p, col, hot) {
      // forked root curling around a grave-seed
      c.strokeStyle = rgba(col, .34 + .26 * p); c.lineWidth = Math.max(2.2, s * .18); c.lineCap = 'round';
      c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(-s * .4, -s * .5, 0, 0); c.quadraticCurveTo(s * .4, s * .5, s, 0); c.stroke();
      c.beginPath(); c.moveTo(0, 0); c.lineTo(s * .42, -s * .45); c.stroke();
      c.fillStyle = rgba(hot, .28 + .24 * p); c.beginPath(); c.arc(0, 0, Math.max(1.8, s * .16), 0, TAU); c.fill();
    }
  };

  // One small texture stamp per boss fill style, centred at x,y and turned by ang.
  function markerStamp(c, st, x, y, ang, s, idx, p) {
    c.save(); c.translate(x, y); c.rotate(ang);
    const draw = MARKER_STAMP_DRAW[st.fill];
    if (draw) draw(c, s, idx, p, st.color, st.hot);
    c.restore();
  }

  // Interior fill texture. The caller has already clipped to the marker's own shape.
  const CIRCLE_FILL_EXTRAS = {
    runes(c, st, r, p) {
      c.strokeStyle = rgba(st.color, .32 + .24 * p); c.lineWidth = Math.max(2, r * .024);
      c.beginPath(); c.arc(0, 0, r * .66, 0, TAU); c.stroke();
      c.strokeStyle = rgba(st.hot, .22 + .18 * p); c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, -r * .66); c.lineTo(r * .66, 0); c.lineTo(0, r * .66); c.lineTo(-r * .66, 0); c.closePath(); c.stroke();
    },
    frost(c, st, r, p) {
      c.strokeStyle = rgba(st.color, .3 + .24 * p); c.lineWidth = Math.max(2, r * .022);
      for (let i = 0; i < 6; i++) {
        const ang = i / 6 * TAU + Math.PI / 12;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(ang) * r * .86, Math.sin(ang) * r * .86); c.stroke();
      }
      c.strokeStyle = rgba(st.hot, .22 + .2 * p); c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, r * .46, 0, TAU); c.stroke();
    },
    embers(c, st, r, p) {
      for (let i = 0; i < 14; i++) {
        const ang = i * 2.399 + .5, rr = r * (.22 + ((i * 37) % 60) / 100);
        c.fillStyle = rgba(st.hot, .28 + .3 * p); c.beginPath(); c.arc(Math.cos(ang) * rr, Math.sin(ang) * rr, 2 + (i % 3), 0, TAU); c.fill();
      }
    },
    cracks(c, st, r, p) {
      c.strokeStyle = rgba('#11151b', .5 + .2 * p); c.lineWidth = Math.max(2, r * .022);
      c.beginPath(); c.arc(0, 0, r * .74, 0, TAU); c.stroke();
    },
    galeward(c, st, r, p) {
      // storm spokes: eight forked lightning lines reaching from core to rim
      c.strokeStyle = rgba(st.color, .28 + .24 * p); c.lineWidth = Math.max(2, r * .022); c.lineJoin = 'miter';
      for (let i = 0; i < 8; i++) {
        const ang = i / 8 * TAU + Math.PI / 8, c0 = Math.cos(ang), s0 = Math.sin(ang), px = -s0, py = c0;
        const a1 = r * .24, a2 = r * .5, a3 = r * .78;
        c.beginPath();
        c.moveTo(c0 * a1, s0 * a1); c.lineTo(c0 * a2 + px * r * .07, s0 * a2 + py * r * .07);
        c.lineTo(c0 * a3 - px * r * .06, s0 * a3 - py * r * .06); c.lineTo(c0 * r * .9, s0 * r * .9); c.stroke();
      }
      c.strokeStyle = rgba(st.hot, .22 + .2 * p); c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, r * .2, 0, TAU); c.stroke();
    },
    barrow(c, st, r, p) {
      // barrow roots: six curling root strokes with side branches
      c.strokeStyle = rgba(st.color, .32 + .24 * p); c.lineWidth = Math.max(2.2, r * .026); c.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const ang = i / 6 * TAU + .3, c0 = Math.cos(ang), s0 = Math.sin(ang), px = -s0, py = c0;
        c.beginPath(); c.moveTo(Math.cos(ang - .35) * r * .14, Math.sin(ang - .35) * r * .14);
        c.quadraticCurveTo(c0 * r * .44 + px * r * .16, s0 * r * .44 + py * r * .16, c0 * r * .78, s0 * r * .78); c.stroke();
        c.beginPath(); c.moveTo(c0 * r * .4, s0 * r * .4); c.lineTo(c0 * r * .56 - px * r * .16, s0 * r * .56 - py * r * .16); c.stroke();
      }
      c.fillStyle = rgba(st.hot, .26 + .22 * p); c.beginPath(); c.arc(0, 0, r * .13, 0, TAU); c.fill();
    }
  };

  function markerCircleTexture(c, st, tg, p, t) {
    const r = tg.r;
    const rings = st.fill === 'scales' ? 4 : 3;
    const per = st.fill === 'scales' ? 12 : 8;
    for (let ri = 1; ri <= rings; ri++) {
      const rr = r * (ri / (rings + .25)) * .92;
      for (let i = 0; i < per; i++) {
        const ang = i / per * TAU + ri * .4 + (st.fill === 'runes' ? t * .3 : 0);
        markerStamp(c, st, Math.cos(ang) * rr, Math.sin(ang) * rr, ang + Math.PI / 2, Math.max(5, r * .085), i + ri * 5, p);
      }
    }
    const extra = CIRCLE_FILL_EXTRAS[st.fill];
    if (extra) extra(c, st, r, p);
  }

  function markerLineTexture(c, st, tg, p) {
    // Local floor-plane coordinates: the caller has already translated to the
    // marker start, squashed y by GYS and rotated to the floor azimuth.
    const L = tg.length, hw = (tg.width || 80) * .5;
    const rows = hw > 46 ? 3 : 2, cols = Math.max(2, Math.floor(L / 74));
    for (let ri = 0; ri < rows; ri++) {
      const y = hw * ((rows === 2 ? .52 : .66) * ((ri / (rows - 1)) * 2 - 1));
      for (let i = 0; i < cols; i++) {
        const x = L * ((i + .5) / cols);
        markerStamp(c, st, x, y, 0, clamp(L / cols * .36, 6, 16), i + ri * 7, p);
      }
    }
  }

  function markerConeTexture(c, st, tg, p) {
    const L = tg.length, half = tg.half || .5, cols = Math.max(2, Math.floor(L / 78));
    for (let ri = 1; ri <= 3; ri++) {
      const rr = L * (ri / 3.45) * .9;
      const n = Math.max(2, Math.round(cols * ri / 3));
      for (let i = 0; i < n; i++) {
        const v = n === 1 ? 0 : (i / (n - 1) * 2 - 1), aa = v * half * .8;
        markerStamp(c, st, Math.cos(aa) * rr, Math.sin(aa) * rr, aa + Math.PI / 2, clamp(L / cols * .36, 6, 16), i + ri * 5, p);
      }
    }
  }

  // Interior fill texture. The caller has already clipped to the marker's own shape.
  function markerTexture(c, st, tg, p, kind) {
    if (st.fill === 'plain') return;
    const t = tg.t || 0;
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    if (kind === 'circle') markerCircleTexture(c, st, tg, p, t);
    else if (kind === 'line') markerLineTexture(c, st, tg, p);
    else markerConeTexture(c, st, tg, p);
    c.restore();
  }

  // One rim detail mark, placed at x,y with ang pointing outward from the marker edge.
  const RIM_TICK_DRAW = {
    bars(c, size, idx, p, col, hot) {
      c.strokeStyle = rgba(col, .75); c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(size * .55, 0); c.lineTo(size * 1.05, 0); c.stroke();
    },
    bone(c, size, idx, p, col, hot) {
      c.fillStyle = rgba(col, .84); c.beginPath(); c.moveTo(size * .35, -size * .34); c.lineTo(size * 1.25, 0); c.lineTo(size * .35, size * .34); c.closePath(); c.fill();
      c.strokeStyle = rgba(hot, .75); c.lineWidth = 1.6; c.beginPath(); c.moveTo(size * .45, -size * .2); c.lineTo(size * 1.1, 0); c.stroke();
    },
    flame(c, size, idx, p, col, hot) {
      c.fillStyle = rgba(idx % 2 ? col : hot, .58 + .25 * p);
      c.beginPath(); c.moveTo(size * .3, -size * .3); c.quadraticCurveTo(size * 1.2, -size * .12, size * 1.55, 0); c.quadraticCurveTo(size * 1.1, size * .16, size * .3, size * .3); c.closePath(); c.fill();
    },
    claw(c, size, idx, p, col, hot) {
      c.strokeStyle = rgba(idx % 3 === 0 ? hot : col, .82); c.lineWidth = 2.4; c.lineCap = 'round';
      for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(size * .2, k * size * .34); c.lineTo(size * 1.15, k * size * .34 - size * .2); c.stroke(); }
    },
    scale(c, size, idx, p, col, hot) {
      c.fillStyle = rgba(col, .62 + .25 * p); c.beginPath(); c.moveTo(size * .2, 0); c.lineTo(size * .95, -size * .44); c.lineTo(size * 1.5, 0); c.lineTo(size * .95, size * .44); c.closePath(); c.fill();
      c.strokeStyle = rgba(hot, .6); c.lineWidth = 1.4; c.stroke();
    },
    chain(c, size, idx, p, col, hot) {
      c.strokeStyle = rgba(col, .82); c.lineWidth = 2.6;
      c.beginPath(); c.ellipse(size * .72, 0, size * .46, size * .26, idx % 2 ? .5 : 0, 0, TAU); c.stroke();
      c.strokeStyle = rgba(hot, .55 + .25 * p); c.lineWidth = 1.4;
      c.beginPath(); c.ellipse(size * .72, 0, size * .3, size * .14, idx % 2 ? .5 : 0, 0, TAU); c.stroke();
    },
    frost(c, size, idx, p, col, hot) {
      const h = size * (idx % 2 ? .5 : 1.05);
      c.fillStyle = rgba(col, .74 + .24 * p);
      c.beginPath(); c.moveTo(size * .2, -size * .28); c.lineTo(size * .2 + h, 0); c.lineTo(size * .2, size * .28); c.closePath(); c.fill();
      c.strokeStyle = rgba(hot, .88); c.lineWidth = 1.6; c.beginPath(); c.moveTo(size * .25, 0); c.lineTo(size * .2 + h * .85, 0); c.stroke();
    },
    rune(c, size, idx, p, col, hot) {
      c.strokeStyle = rgba(idx % 3 === 0 ? hot : col, .9); c.lineWidth = 2.6; c.lineCap = 'round';
      runeGlyph(c, size * .75, 0, size * .5, idx);
    },
    rivets(c, size, idx, p, col, hot) {
      c.fillStyle = rgba('#2a2f36', .8); c.strokeStyle = rgba(col, .82); c.lineWidth = 2;
      c.beginPath(); c.rect(size * .25, -size * .38, size * .9, size * .76); c.fill(); c.stroke();
      c.fillStyle = rgba(hot, .78 + .22 * p); c.beginPath(); c.arc(size * .7, 0, size * .18, 0, TAU); c.fill();
    },
    bolt(c, size, idx, p, col, hot) {
      c.strokeStyle = rgba(col, .84 + .14 * p); c.lineWidth = 2.6; c.lineJoin = 'miter'; c.lineCap = 'round';
      c.beginPath(); c.moveTo(size * .2, 0); c.lineTo(size * .55, -size * .42); c.lineTo(size * .72, size * .22); c.lineTo(size * 1.25, -size * .18); c.stroke();
      c.strokeStyle = rgba(hot, .7 + .25 * p); c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(size * .42, -size * .18); c.lineTo(size * .58, -size * .32); c.lineTo(size * .84, size * .08); c.stroke();
    },
    root(c, size, idx, p, col, hot) {
      c.strokeStyle = rgba(col, .84 + .14 * p); c.lineWidth = 2.8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(size * .18, 0); c.quadraticCurveTo(size * .72, -size * .34 * (idx % 2 ? 1 : -1), size * 1.22, 0); c.stroke();
      c.beginPath(); c.moveTo(size * .68, -size * .08); c.lineTo(size * .95, -size * .42); c.stroke();
      c.fillStyle = rgba(hot, .74 + .22 * p); c.beginPath(); c.arc(size * .24, 0, size * .16, 0, TAU); c.fill();
    }
  };

  // One rim detail mark, placed at x,y with ang pointing outward from the marker edge.
  function rimTick(c, st, x, y, ang, size, idx, p) {
    c.save(); c.translate(x, y); c.rotate(ang);
    const draw = RIM_TICK_DRAW[st.tick];
    if (draw) draw(c, size, idx, p, st.color, st.hot);
    c.restore();
  }

  /* ---- cached ground-marker layers ----
     Marker stamps and rim ticks have fixed geometry: only alpha (driven by
     progress p) and the outer clip change each frame. Build their vector
     layers once per style and size as Path2D objects, combining stamps that
     share paint settings. Drawing then needs a few fill/stroke calls instead
     of dozens of save/translate/rotate calls per marker, with the same pixels. */
  const markerLayerCache = new Map();
  const MARKER_CACHE_MAX = 256;

  function parseColorParts(s) {
    const m = s.match(/^rgba?\(([^)]+)\)$/);
    if (!m) return null;
    const v = m[1].split(',').map(parseFloat);
    if (v.length < 3 || !isFinite(v[0]) || !isFinite(v[1]) || !isFinite(v[2])) return null;
    return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 };
  }
  const colorPartsCache = new Map();
  function colorParts(s) {
    if (typeof s !== 'string') return null;
    if (colorPartsCache.has(s)) return colorPartsCache.get(s);
    const v = parseColorParts(s);
    if (colorPartsCache.size >= 512) colorPartsCache.clear();
    colorPartsCache.set(s, v);
    return v;
  }

  // Records the markerStamp / rimTick calls as Path2D paint operations in
  // local marker space (translate + rotate only).
  function makePathRecorder(cap, join) {
    const ops = [];
    let m = [1, 0, 0, 1, 0, 0];
    let path = null;
    const paint = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineCap: cap || 'butt', lineJoin: join || 'miter' };
    const stack = [];
    const tx = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const angle = () => Math.atan2(m[1], m[0]);
    const cur = () => path || (path = new Path2D());
    const op = (type) => ops.push({ type, path: cur(), fillStyle: paint.fillStyle, strokeStyle: paint.strokeStyle, lineWidth: paint.lineWidth, lineCap: paint.lineCap, lineJoin: paint.lineJoin });
    return {
      ops,
      get fillStyle() { return paint.fillStyle; }, set fillStyle(v) { paint.fillStyle = v; },
      get strokeStyle() { return paint.strokeStyle; }, set strokeStyle(v) { paint.strokeStyle = v; },
      get lineWidth() { return paint.lineWidth; }, set lineWidth(v) { paint.lineWidth = v; },
      get lineCap() { return paint.lineCap; }, set lineCap(v) { paint.lineCap = v; },
      get lineJoin() { return paint.lineJoin; }, set lineJoin(v) { paint.lineJoin = v; },
      save() { stack.push({ m: m.slice(), fillStyle: paint.fillStyle, strokeStyle: paint.strokeStyle, lineWidth: paint.lineWidth, lineCap: paint.lineCap, lineJoin: paint.lineJoin }); },
      restore() {
        const s = stack.pop(); if (!s) return;
        m = s.m; paint.fillStyle = s.fillStyle; paint.strokeStyle = s.strokeStyle; paint.lineWidth = s.lineWidth; paint.lineCap = s.lineCap; paint.lineJoin = s.lineJoin;
      },
      translate(x, y) { m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; },
      rotate(a) {
        const co = Math.cos(a), si = Math.sin(a), a0 = m[0], b0 = m[1], c0 = m[2], d0 = m[3];
        m[0] = a0 * co + c0 * si; m[1] = b0 * co + d0 * si; m[2] = c0 * co - a0 * si; m[3] = d0 * co - b0 * si;
      },
      beginPath() { path = new Path2D(); },
      moveTo(x, y) { const q = tx(x, y); cur().moveTo(q[0], q[1]); },
      lineTo(x, y) { const q = tx(x, y); cur().lineTo(q[0], q[1]); },
      quadraticCurveTo(cx, cy, x, y) { const a = tx(cx, cy), b = tx(x, y); cur().quadraticCurveTo(a[0], a[1], b[0], b[1]); },
      closePath() { cur().closePath(); },
      rect(x, y, w, h) {
        const p = cur(), q = [tx(x, y), tx(x + w, y), tx(x + w, y + h), tx(x, y + h)];
        p.moveTo(q[0][0], q[0][1]); p.lineTo(q[1][0], q[1][1]); p.lineTo(q[2][0], q[2][1]); p.lineTo(q[3][0], q[3][1]); p.closePath();
      },
      arc(cx, cy, r, a0, a1, ccw) { const q = tx(cx, cy), rr = angle(); cur().arc(q[0], q[1], r, a0 + rr, a1 + rr, !!ccw); },
      ellipse(cx, cy, rx, ry, r0, a0, a1, ccw) { const q = tx(cx, cy), rr = angle(); cur().ellipse(q[0], q[1], rx, ry, r0 + rr, a0 + rr, a1 + rr, !!ccw); },
      fill() { op('fill'); },
      stroke() { op('stroke'); }
    };
  }

  // Two recordings (p=0 and p=1) give each paint group its alpha ramp. Paint
  // order is kept by first use, matching the original stamp loop.
  function layerColorPair(oa, ob) {
    const prop = oa.type === 'fill' ? 'fillStyle' : 'strokeStyle';
    const ca = colorParts(oa[prop]), cb = colorParts(ob[prop]);
    if (!ca || !cb) return null;
    if (ca.r !== cb.r || ca.g !== cb.g || ca.b !== cb.b) return null;
    return { ca, cb };
  }

  function layerPairInfo(oa, ob) {
    if (!oa || !ob || oa.type !== ob.type) return null;
    const pair = layerColorPair(oa, ob);
    if (!pair) return null;
    const ca = pair.ca, cb = pair.cb;
    return {
      oa, ca, cb,
      key: [oa.type, ca.r, ca.g, ca.b, ca.a, cb.a, oa.lineWidth, oa.lineCap, oa.lineJoin].join('|')
    };
  }

  function addLayerGroup(groups, order, info) {
    let g = groups.get(info.key);
    if (!g) {
      const oa = info.oa, ca = info.ca, cb = info.cb;
      g = { type: oa.type, r: ca.r, g: ca.g, b: ca.b, baseColor: 'rgb(' + ca.r + ',' + ca.g + ',' + ca.b + ')', a0: ca.a, a1: cb.a, lineWidth: oa.lineWidth, lineCap: oa.lineCap, lineJoin: oa.lineJoin, path: new Path2D() };
      groups.set(info.key, g); order.push(g);
    }
    g.path.addPath(info.oa.path);
  }

  // Two recordings (p=0 and p=1) give each paint group its alpha ramp. Paint
  // order is kept by first use, matching the original stamp loop.
  function combineLayers(recA, recB) {
    const a = recA.ops, b = recB.ops;
    if (!a.length || a.length !== b.length) return null;
    const groups = new Map(), order = [];
    for (let i = 0; i < a.length; i++) {
      const info = layerPairInfo(a[i], b[i]);
      if (!info) return null;
      addLayerGroup(groups, order, info);
    }
    return order;
  }

  function cachedLayers(key, build) {
    let layers = markerLayerCache.get(key);
    if (layers !== undefined) return layers;
    layers = (typeof Path2D === 'undefined') ? null : build();
    if (markerLayerCache.size >= MARKER_CACHE_MAX) markerLayerCache.delete(markerLayerCache.keys().next().value);
    markerLayerCache.set(key, layers);
    return layers;
  }

  function circleTextureLayers(st, r) {
    return cachedLayers('ct|' + st.fill + '|' + st.color + '|' + st.hot + '|' + r, () => {
      const local = { x: 0, y: 0, r, length: 0, width: 0, half: 0, dir: { x: 1, y: 0 }, t: 0 };
      const a = makePathRecorder('round', 'round'); markerTexture(a, st, local, 0, 'circle');
      const b = makePathRecorder('round', 'round'); markerTexture(b, st, local, 1, 'circle');
      return combineLayers(a, b);
    });
  }

  function circleRimLayers(st, r) {
    return cachedLayers('cr|' + st.tick + '|' + st.color + '|' + st.hot + '|' + r, () => {
      const build = (rec, pp) => {
        const N = { bars: 12, bone: 16, flame: 14, claw: 8, scale: 20, chain: 14, frost: 24, rune: 12, rivets: 16, bolt: 16, root: 14 }[st.tick] || 12;
        const size = st.tick === 'rune' ? Math.max(8, Math.min(15, r * .13)) : Math.max(7, Math.min(14, r * .12));
        for (let i = 0; i < N; i++) {
          const ang = i / N * TAU + (st.tick === 'rune' ? 0 : .2);
          const rr = r + (st.tick === 'bars' ? 10 : 6);
          rimTick(rec, st, Math.cos(ang) * rr, Math.sin(ang) * rr, ang, size, i, pp);
        }
      };
      const a = makePathRecorder('butt', 'miter'); build(a, 0);
      const b = makePathRecorder('butt', 'miter'); build(b, 1);
      return combineLayers(a, b);
    });
  }

  function lineTextureLayers(st, L, W) {
    return cachedLayers('lt|' + st.fill + '|' + st.color + '|' + st.hot + '|' + L + '|' + (W || 0), () => {
      const local = { x: 0, y: 0, r: 0, length: L, width: W, half: 0, dir: { x: 1, y: 0 }, t: 0 };
      const a = makePathRecorder('round', 'round'); markerTexture(a, st, local, 0, 'line');
      const b = makePathRecorder('round', 'round'); markerTexture(b, st, local, 1, 'line');
      return combineLayers(a, b);
    });
  }

  function lineRimLayers(st, L, W) {
    return cachedLayers('lr|' + st.tick + '|' + st.color + '|' + st.hot + '|' + L + '|' + (W || 0), () => {
      const hw = (W || 80) * .5;
      const build = (rec, pp) => {
        const nT = Math.max(2, Math.floor(L / 54));
        for (let i = 0; i < nT; i++) {
          const d = (i + .6) / nT * L;
          rimTick(rec, st, d, -hw, -Math.PI / 2, 9, i, pp);
          rimTick(rec, st, d, hw, Math.PI / 2, 9, i, pp);
        }
      };
      const a = makePathRecorder('round', 'round'); build(a, 0);
      const b = makePathRecorder('round', 'round'); build(b, 1);
      return combineLayers(a, b);
    });
  }

  function coneTextureLayers(st, L, half) {
    return cachedLayers('nt|' + st.fill + '|' + st.color + '|' + st.hot + '|' + L + '|' + half, () => {
      const local = { x: 0, y: 0, r: 0, length: L, width: 0, half, dir: 0, t: 0 };
      const a = makePathRecorder('round', 'round'); markerTexture(a, st, local, 0, 'cone');
      const b = makePathRecorder('round', 'round'); markerTexture(b, st, local, 1, 'cone');
      return combineLayers(a, b);
    });
  }

  function coneRimLayers(st, L, half) {
    return cachedLayers('nr|' + st.tick + '|' + st.color + '|' + st.hot + '|' + L + '|' + half, () => {
      const build = (rec, pp) => {
        const nE = Math.max(2, Math.floor(L / 56));
        for (let i = 0; i < nE; i++) {
          const d = (i + .6) / nE * L;
          for (const sgn of [-1, 1]) {
            const ea = half * sgn;
            rimTick(rec, st, Math.cos(ea) * d, Math.sin(ea) * d, ea + sgn * Math.PI / 2, 9, i, pp);
          }
        }
        const nA = Math.max(3, Math.round(L * (half * 2) / 80));
        for (let i = 0; i < nA; i++) {
          const ang = -half + (i + .5) / nA * (half * 2);
          rimTick(rec, st, Math.cos(ang) * (L + 4), Math.sin(ang) * (L + 4), ang, 9, i, pp);
        }
      };
      const a = makePathRecorder('round', 'miter'); build(a, 0);
      const b = makePathRecorder('round', 'miter'); build(b, 1);
      return combineLayers(a, b);
    });
  }

  function drawMarkerLayers(c, layers, p, rot) {
    if (!layers) return false;
    c.save();
    const baseAlpha = typeof c.globalAlpha === 'number' ? c.globalAlpha : 1;
    if (rot) c.rotate(rot);
    for (let i = 0; i < layers.length; i++) {
      const g = layers[i];
      const a = g.a0 + (g.a1 - g.a0) * p;
      if (a <= 0) continue;
      c.globalAlpha = baseAlpha * a;
      if (g.type === 'fill') { c.fillStyle = g.baseColor; c.fill(g.path); }
      else { c.strokeStyle = g.baseColor; c.lineWidth = g.lineWidth; c.lineCap = g.lineCap; c.lineJoin = g.lineJoin; c.stroke(g.path); }
    }
    c.restore();
    return true;
  }

  function drawCircleRimFallback(c, st, r, tg, p) {
    const N = { bars: 12, bone: 16, flame: 14, claw: 8, scale: 20, chain: 14, frost: 24, rune: 12, rivets: 16, bolt: 16, root: 14 }[st.tick] || 12;
    const size = st.tick === 'rune' ? Math.max(8, Math.min(15, r * .13)) : Math.max(7, Math.min(14, r * .12));
    for (let i = 0; i < N; i++) {
      const a = i / N * TAU + (st.tick === 'rune' || st.tick === 'runes' ? tg.t * .35 : .2);
      const rr = r + (st.tick === 'bars' ? 10 : 6);
      rimTick(c, st, Math.cos(a) * rr, Math.sin(a) * rr, a, size, i, p);
    }
  }

  function drawTelegraphCircle(c, tg, st, p, col, hot) {
    c.translate(tg.x, tg.y); c.scale(1, GYS);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, tg.r);
    g.addColorStop(0, rgba(col, .18 + .17 * p)); g.addColorStop(.72, rgba(col, .11 + .13 * p)); g.addColorStop(1, rgba(col, .04));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, tg.r, 0, TAU); c.fill();
    // boss fill pattern, clipped to the real hit circle
    c.save(); c.beginPath(); c.arc(0, 0, tg.r, 0, TAU); c.clip();
    const cTex = circleTextureLayers(st, tg.r);
    if (!drawMarkerLayers(c, cTex, p, st.fill === 'runes' ? tg.t * .3 : 0)) markerTexture(c, st, tg, p, 'circle');
    c.restore();
    c.strokeStyle = rgba(col, .62 + .34 * p); c.lineWidth = 5; c.beginPath(); c.arc(0, 0, tg.r, 0, TAU); c.stroke();
    c.strokeStyle = rgba(hot, .42 + .32 * p); c.lineWidth = 2; c.beginPath(); c.arc(0, 0, tg.r + 6, 0, TAU); c.stroke();
    // collapsing timer ring
    c.strokeStyle = rgba(hot, .78); c.lineWidth = 3.4; c.setLineDash([10, 9]);
    c.lineDashOffset = -tg.t * 30;
    c.beginPath(); c.arc(0, 0, Math.max(2, tg.r * (1 - p * .9)), 0, TAU); c.stroke();
    c.setLineDash([]);
    // rim detail in the boss style
    const cRim = circleRimLayers(st, tg.r);
    if (!drawMarkerLayers(c, cRim, p, st.tick === 'rune' ? tg.t * .35 : 0)) drawCircleRimFallback(c, st, tg.r, tg, p);
  }

  function drawLineRimFallback(c, st, L, w, p) {
    const nT = Math.max(2, Math.floor(L / 54));
    for (let i = 0; i < nT; i++) {
      const d = (i + .6) / nT * L;
      rimTick(c, st, d, -w, -Math.PI / 2, 9, i, p);
      rimTick(c, st, d, w, Math.PI / 2, 9, i, p);
    }
  }

  function drawTelegraphLine(c, tg, st, p, col, hot) {
    // Floor plane: squash y by GYS and turn by the floor azimuth. The marker
    // rectangle (0..length, +-width/2) is exactly what inFloorLine tests.
    const ang = Math.atan2(tg.dir.y, tg.dir.x), L = tg.length, w = (tg.width || 80) * .5;
    c.translate(tg.x, tg.y); c.scale(1, GYS); c.rotate(ang);
    const g = c.createLinearGradient(0, 0, L, 0);
    g.addColorStop(0, rgba(col, .1 + .12 * p)); g.addColorStop(.7, rgba(col, .17 + .17 * p)); g.addColorStop(1, rgba(col, .05));
    c.fillStyle = g; c.fillRect(0, -w, L, w * 2);
    c.save(); c.beginPath(); c.rect(0, -w, L, w * 2); c.clip();
    const lTex = lineTextureLayers(st, tg.length, tg.width);
    if (!drawMarkerLayers(c, lTex, p)) markerTexture(c, st, tg, p, 'line');
    c.restore();
    c.strokeStyle = rgba(col, .72 + .25 * p); c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, -w); c.lineTo(L, -w); c.moveTo(0, w); c.lineTo(L, w); c.stroke();
    // racing progress lane
    c.strokeStyle = rgba(hot, .42 + .35 * p); c.lineWidth = 2.4; c.setLineDash([26, 18]); c.lineDashOffset = -tg.t * 170;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(L, 0); c.stroke(); c.setLineDash([]);
    // chevrons ahead
    c.strokeStyle = rgba(col, .62); c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
    const n = Math.floor(L / 120);
    for (let i = 1; i <= n; i++) {
      const px = i * 120;
      c.beginPath(); c.moveTo(px - 12, -22); c.lineTo(px + 8, 0); c.lineTo(px - 12, 22); c.stroke();
    }
    // boss rim detail along both edges
    const lRim = lineRimLayers(st, tg.length, tg.width);
    if (!drawMarkerLayers(c, lRim, p)) drawLineRimFallback(c, st, L, w, p);
  }

  function drawConeRimFallback(c, st, len, half, p) {
    const nE = Math.max(2, Math.floor(len / 56));
    for (let i = 0; i < nE; i++) {
      const d = (i + .6) / nE * len;
      for (const sgn of [-1, 1]) {
        const ea = half * sgn;
        rimTick(c, st, Math.cos(ea) * d, Math.sin(ea) * d, ea + sgn * Math.PI / 2, 9, i, p);
      }
    }
    const nA = Math.max(3, Math.round(len * (half * 2) / 80));
    for (let i = 0; i < nA; i++) {
      const a = -half + (i + .5) / nA * (half * 2);
      rimTick(c, st, Math.cos(a) * (len + 4), Math.sin(a) * (len + 4), a, 9, i, p);
    }
  }

  function drawTelegraphCone(c, tg, st, p, col, hot) {
    // Floor plane: squash y by GYS, then turn by the floor azimuth.
    c.translate(tg.x, tg.y); c.scale(1, GYS); c.rotate(tg.dir);
    const len = tg.length, half = tg.half;
    const g = c.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, rgba(col, .09 + .1 * p)); g.addColorStop(.55, rgba(col, .13 + .14 * p)); g.addColorStop(1, rgba(col, .04));
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, len, -half, half); c.closePath(); c.fillStyle = g; c.fill();
    c.save(); c.clip();
    const nTex = coneTextureLayers(st, len, half);
    if (!drawMarkerLayers(c, nTex, p)) markerTexture(c, st, tg, p, 'cone');
    c.restore();
    c.strokeStyle = rgba(col, .62 + .32 * p); c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(-half) * len, Math.sin(-half) * len); c.stroke();
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(half) * len, Math.sin(half) * len); c.stroke();
    c.strokeStyle = rgba(col, .46 + .25 * p); c.lineWidth = 4; c.beginPath(); c.arc(0, 0, len, -half, half); c.stroke();
    // inward-pulsing echo arcs
    for (let i = 0; i < 4; i++) {
      const rr = len * (.35 + i * .17) * (1 - .35 * p * (1 - i * .12));
      c.strokeStyle = rgba(hot, .12 + .16 * p); c.lineWidth = 3;
      c.beginPath(); c.arc(0, 0, rr, -half * .86, half * .86); c.stroke();
    }
    // bright closing wall at the far end
    c.strokeStyle = rgba(hot, .4 + .4 * p); c.lineWidth = 4;
    c.beginPath(); c.arc(0, 0, len * (.9 + .1 * p), -half, half); c.stroke();
    // boss rim detail on both straight edges and the far arc
    const nRim = coneRimLayers(st, len, half);
    if (!drawMarkerLayers(c, nRim, p)) drawConeRimFallback(c, st, len, half, p);
  }

  function drawTelegraph(c, tg) {
    const p = clamp(tg.t / tg.delay, 0, 1);
    const st = markerStyle(tg.style);
    const col = st.color, hot = st.hot;
    // pixel-art rune ring under the vector tell when the FX sheet is loaded
    if (IB.BossFx && IB.BossFx.drawTelegraphUnder) IB.BossFx.drawTelegraphUnder(c, tg);
    c.save();
    const mc = softMarkerCtx(c, MARKER_ALPHA_SCALE, MARKER_WIDTH_SCALE, MARKER_MIN_WIDTH);
    if (tg.shape === 'circle') drawTelegraphCircle(mc, tg, st, p, col, hot);
    else if (tg.shape === 'line') drawTelegraphLine(mc, tg, st, p, col, hot);
    else if (tg.shape === 'cone') drawTelegraphCone(mc, tg, st, p, col, hot);
    c.restore();
    // pixel-art preview of the incoming hit (falls back to the plain tell)
    if (IB.BossFx && IB.BossFx.drawTelegraphOver) IB.BossFx.drawTelegraphOver(c, tg);
  }

  // Outline-only pass drawn again above the fighters, so the danger edge stays
  // readable when a body, a foe or blood covers the fill.
  function drawMarkerRim(c, tg) {
    const st = markerStyle(tg.style);
    const p = clamp(tg.t / tg.delay, 0, 1);
    c.save();
    c.globalAlpha = MARKER_RIM_ALPHA;
    const mc = softMarkerCtx(c, MARKER_ALPHA_SCALE, MARKER_WIDTH_SCALE, MARKER_MIN_WIDTH);
    if (tg.shape === 'circle') {
      mc.translate(tg.x, tg.y); mc.scale(1, GYS);
      mc.strokeStyle = rgba(st.color, .9); mc.lineWidth = 3.6; mc.beginPath(); mc.arc(0, 0, tg.r, 0, TAU); mc.stroke();
      mc.strokeStyle = rgba(st.hot, .5 + .35 * p); mc.lineWidth = 1.8; mc.beginPath(); mc.arc(0, 0, tg.r + 5, 0, TAU); mc.stroke();
    } else if (tg.shape === 'line') {
      const w = (tg.width || 80) * .5, L = tg.length;
      mc.translate(tg.x, tg.y); mc.scale(1, GYS); mc.rotate(Math.atan2(tg.dir.y, tg.dir.x));
      mc.strokeStyle = rgba(st.color, .9); mc.lineWidth = 3.4; mc.lineCap = 'round';
      mc.beginPath(); mc.moveTo(0, -w); mc.lineTo(L, -w); mc.moveTo(0, w); mc.lineTo(L, w); mc.stroke();
    } else if (tg.shape === 'cone') {
      mc.translate(tg.x, tg.y); mc.scale(1, GYS); mc.rotate(tg.dir);
      mc.strokeStyle = rgba(st.color, .9); mc.lineWidth = 3.4; mc.lineCap = 'round';
      mc.beginPath(); mc.moveTo(0, 0); mc.lineTo(Math.cos(-tg.half) * tg.length, Math.sin(-tg.half) * tg.length); mc.moveTo(0, 0); mc.lineTo(Math.cos(tg.half) * tg.length, Math.sin(tg.half) * tg.length); mc.stroke();
      mc.beginPath(); mc.arc(0, 0, tg.length, -tg.half, tg.half); mc.stroke();
    }
    c.restore();
  }
  function drawMarkerRingRim(c, r) {
    if (!r || !(r.thickness >= 3) || r.r < 12) return;
    const st = markerStyle(r.style, 'ring');
    c.save(); c.translate(r.x, r.y); c.scale(1, GYS); c.globalAlpha = .6;
    c.strokeStyle = rgba(st.color, .9); c.lineWidth = Math.max(2, (r.thickness || 16) * .22);
    c.beginPath(); c.arc(0, 0, r.r, 0, TAU); c.stroke();
    c.restore();
  }

  // Boss rim marks riding an expanding ring.
  function drawRingAccent(c, r, st, t) {
    if (!st || st.tick === 'bars') return;
    const rad = r.r;
    if (rad < 16) return;
    const n = clamp(Math.round(TAU * rad / 78), 8, 28);
    c.save(); c.translate(r.x, r.y); c.scale(1, GYS);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + (r.age || 0) * .4;
      rimTick(c, st, Math.cos(a) * (rad + 6), Math.sin(a) * (rad + 6), a, clamp((r.thickness || 20) * .5, 6, 12), i, .6);
    }
    c.restore();
  }

  function drawRing(c, r, t) {
    const st = markerStyle(r.style, 'ring');
    if (IB.BossFx && IB.BossFx.drawRing && IB.BossFx.drawRing(c, r, t)) {
      // The pixel wind sprites have a pale core, so draw the style-coloured
      // band edges on top: the ring still reads in the boss's own colour.
      const w = r.thickness || 20;
      c.save(); c.translate(r.x, r.y); c.scale(1, GYS);
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba(st.color, .28); c.lineWidth = w * 1.9;
      c.beginPath(); c.arc(0, 0, r.r, 0, TAU); c.stroke();
      c.globalCompositeOperation = 'source-over';
      c.strokeStyle = rgba(st.color, .9); c.lineWidth = Math.max(2.4, w * .24);
      c.beginPath(); c.arc(0, 0, r.r + w * .62, 0, TAU); c.stroke();
      c.beginPath(); c.arc(0, 0, Math.max(2, r.r - w * .62), 0, TAU); c.stroke();
      c.strokeStyle = rgba(st.hot, .72); c.lineWidth = Math.max(1.6, w * .12);
      c.beginPath(); c.arc(0, 0, r.r, 0, TAU); c.stroke();
      c.restore();
      drawRingAccent(c, r, st, t); return;
    }
    const col = st.color, hot = st.hot;
    c.save();
    c.translate(r.x, r.y); c.scale(1, GYS);
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba(col, .2); c.lineWidth = r.thickness * 2.2; c.beginPath(); c.arc(0, 0, r.r, 0, TAU); c.stroke();
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = rgba(col, .94); c.lineWidth = r.thickness; c.beginPath(); c.arc(0, 0, r.r, 0, TAU); c.stroke();
    c.strokeStyle = rgba(hot, .88); c.lineWidth = r.thickness * .3; c.beginPath(); c.arc(0, 0, r.r, 0, TAU); c.stroke();
    // hot coals riding the wave
    for (let i = 0; i < 14; i++) {
      const a = i * 2.399 + t * (i % 2 ? 1.3 : -1.1) + r.r * .02;
      c.fillStyle = rgba(hot, .7);
      c.beginPath(); c.arc(Math.cos(a) * r.r, Math.sin(a) * r.r, 2.2 + (i % 3), 0, TAU); c.fill();
    }
    c.restore();
    drawRingAccent(c, r, st, t);
  }

  /* ============================================================
     PLAYERS — THE VIKINGS OF THE WARBAND
     Four palettes, two builds: bearded warriors and braided
     shield-maidens. The face is drawn large and clear so the
     eyes, brows, nose and mouth read at game scale.
     ============================================================ */
  const DEFAULT_PAL = {
    cape: '#481512', tunic: '#32464a', fur: '#7b6e5d', shield: '#6d3b25', rune: '#691c14',
    beard: '#8c3a1d', beardHi: '#c2682e', accent: '#ffb066', maiden: false
  };

  const OUT = '#070707';
  const SKIN = '#c9926a', SKIN_DK = '#a8714c', SKIN_RED = '#b96f50';
  const HAND_CY = -64;   // height of the hand orbit / slash centre above the feet (sprite middle)

  // One leg: wool trousers, leg wraps and a fur-topped boot. `swing` moves the foot.
  function drawVikingLeg(c, hipX, swing) {
    c.save();
    c.translate(hipX + swing, 0);
    c.lineJoin = 'round'; c.lineCap = 'round';
    // wool trousers with a soft form shadow
    c.fillStyle = lgrad(c, -8, -46, 9, -24, '#3a312c', .18, -.36);
    c.strokeStyle = OUT; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-8, -46); c.lineTo(8, -46); c.lineTo(8.5, -24); c.lineTo(-7.5, -24); c.closePath(); c.fill(); c.stroke();
    // leg creases
    c.strokeStyle = 'rgba(10,8,7,.45)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(2.4, -44); c.quadraticCurveTo(3.6, -34, 2.6, -26); c.stroke();
    c.strokeStyle = 'rgba(190,165,130,.15)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(-5, -43); c.quadraticCurveTo(-6, -35, -5, -28); c.stroke();
    // criss-cross leg wraps
    c.save();
    c.beginPath(); c.moveTo(-8, -42); c.lineTo(8, -42); c.lineTo(8.5, -25); c.lineTo(-7.5, -25); c.closePath(); c.clip();
    for (let i = 0; i < 5; i++) {
      const y = -42 + i * 4.6;
      c.strokeStyle = 'rgba(24,17,11,.5)'; c.lineWidth = 2.6;
      line(c, -9, y + 4, 10, y);
      c.strokeStyle = i % 2 ? '#8a7250' : '#7d6647'; c.lineWidth = 2.2;
      line(c, -9, y + 2.6, 10, y - 1.4);
      c.strokeStyle = 'rgba(232,204,156,.4)'; c.lineWidth = .9;
      line(c, -9, y + 1.7, 10, y - 2.3);
    }
    c.restore();
    // wrap tail tucked at the back
    c.strokeStyle = '#6f5a3f'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-7.6, -28); c.quadraticCurveTo(-11.4, -25, -10.4, -21.4); c.stroke();
    // boot
    c.fillStyle = lgrad(c, 0, -29, 7, 3, '#33241a', .24, -.36);
    c.strokeStyle = OUT; c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-8, -28); c.lineTo(8.5, -28); c.lineTo(9.5, -11);
    c.quadraticCurveTo(16, -9, 19.5, -4.5); c.quadraticCurveTo(21, 1, 15, 2);
    c.lineTo(-8, 2.5); c.quadraticCurveTo(-10, -12, -8, -28);
    c.closePath(); c.fill(); c.stroke();
    // heavy stitched sole
    c.fillStyle = '#120c08';
    c.beginPath(); c.moveTo(-8, .6); c.lineTo(15.4, .2); c.quadraticCurveTo(19.6, .4, 17, 3.6); c.lineTo(-8.6, 3.8); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(170,135,95,.4)'; c.lineWidth = 1;
    for (let i = 0; i < 5; i++) line(c, -6 + i * 4.4, 1.4, -4.6 + i * 4.4, 3.1);
    // toe seam and cap highlight
    c.strokeStyle = 'rgba(8,6,5,.6)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(12.4, -12.6); c.quadraticCurveTo(15.4, -6.6, 13.4, 1.8); c.stroke();
    c.strokeStyle = 'rgba(200,162,114,.34)'; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(13.4, -11.8); c.quadraticCurveTo(16.2, -6.6, 14.6, -1.4); c.stroke();
    // leather shine and ankle creases
    c.fillStyle = 'rgba(214,170,116,.3)';
    c.beginPath(); c.ellipse(5, -19, 2.4, 5.4, .12, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(10,7,5,.55)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-5.6, -13.4); c.quadraticCurveTo(1, -11.6, 7.4, -13.8); c.stroke();
    c.beginPath(); c.moveTo(-6, -10.2); c.quadraticCurveTo(.4, -8.8, 5.4, -10.2); c.stroke();
    // boot stitches along the vamp
    c.strokeStyle = 'rgba(12,8,6,.7)'; c.lineWidth = 1.3;
    for (let i = 0; i < 4; i++) line(c, 0.6 + i * 2.6, -14.6 - i * .5, 1.6 + i * 2.6, -12.8 - i * .5);
    // mud and frost at the sole
    c.fillStyle = 'rgba(30,22,16,.75)';
    c.beginPath(); c.ellipse(1.4, 1.8, 3.8, 1.3, .05, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(8.6, 1.4, 2.6, 1, -.1, 0, TAU); c.fill();
    c.fillStyle = 'rgba(196,200,190,.2)';
    c.beginPath(); c.ellipse(-2.6, -2.8, 4.2, 1.1, .1, 0, TAU); c.fill();
    // shaggy fur cuff: shaded base, dark tufts, pale tips
    c.fillStyle = lgrad(c, 0, -36, 0, -23, '#8b7a63', .2, -.4);
    c.strokeStyle = OUT; c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(-10.5, -27);
    c.quadraticCurveTo(-12.4, -32.5, -6.5, -31.5);
    c.quadraticCurveTo(-3, -36.6, 2.5, -31.6);
    c.quadraticCurveTo(6.4, -35.8, 11.5, -30.5);
    c.quadraticCurveTo(13, -26, 9.5, -23.5);
    c.quadraticCurveTo(4, -26.5, 0, -23);
    c.quadraticCurveTo(-5, -26, -9.5, -23);
    c.closePath(); c.fill(); c.stroke();
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(32,24,17,.62)';
    for (const f of [[-7, -30.6, -7.6, -25.8], [-2.4, -32.4, -3.4, -26], [3, -31.6, 2.6, -25.6], [7.4, -30.6, 7.8, -25.8]]) line(c, f[0], f[1], f[2], f[3]);
    c.strokeStyle = 'rgba(236,218,184,.62)';
    for (const f of [[-9.4, -29.4, -6.6, -29.2], [-4.4, -33.2, -1.6, -32.2], [1.4, -33.6, 4.2, -32.8], [6.6, -33, 9.4, -31.6]]) line(c, f[0], f[1], f[2], f[3]);
    c.restore();
  }

  // Tattered cape streaming from the left shoulder.
  function drawVikingCape(c, p, pal) {
    const sway = Math.sin((p.walkT || 0) * 5) * (p.moving ? 3 : 1.4);
    c.save();
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.fillStyle = lgrad(c, -8, -92, -46, -6, pal.cape, .24, -.42);
    c.strokeStyle = OUT; c.lineWidth = 3.4;
    c.beginPath();
    c.moveTo(-10, -90);
    c.bezierCurveTo(-28, -84, -42, -56, -52 + sway, -13);
    c.lineTo(-43 + sway * .6, -18);
    c.lineTo(-41 + sway * .5, -4);
    c.lineTo(-31 + sway * .4, -13);
    c.lineTo(-25 + sway * .2, -2);
    c.lineTo(-17, -14);
    c.lineTo(-11, -8);
    c.lineTo(-4, -46);
    c.closePath(); c.fill(); c.stroke();
    // deep folds running down the cloth
    c.fillStyle = 'rgba(0,0,0,.3)';
    c.beginPath(); c.moveTo(-12, -86); c.bezierCurveTo(-26, -74, -36, -46, -43 + sway * .8, -16); c.lineTo(-37 + sway * .6, -13); c.bezierCurveTo(-30, -44, -22, -70, -9, -84); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-19, -72); c.bezierCurveTo(-26, -54, -30, -34, -33 + sway * .5, -12); c.lineTo(-27 + sway * .3, -10); c.bezierCurveTo(-24, -34, -20, -54, -15, -70); c.closePath(); c.fill();
    // lit ridge
    c.strokeStyle = tone(pal.cape, .36); c.lineWidth = 2.6; c.globalAlpha = .72;
    c.beginPath(); c.moveTo(-12, -86); c.bezierCurveTo(-28, -72, -38, -46, -46 + sway * .85, -24); c.stroke();
    c.globalAlpha = 1;
    // thread grain and inner highlights
    c.strokeStyle = 'rgba(0,0,0,.36)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(-17, -80); c.quadraticCurveTo(-30, -54, -39 + sway * .7, -22); c.stroke();
    c.beginPath(); c.moveTo(-11, -66); c.quadraticCurveTo(-19, -42, -25 + sway * .4, -18); c.stroke();
    c.strokeStyle = 'rgba(255,160,110,.16)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-28, -66); c.quadraticCurveTo(-38, -44, -45 + sway * .9, -25); c.stroke();
    c.beginPath(); c.moveTo(-20, -60); c.quadraticCurveTo(-27, -44, -31 + sway * .6, -26); c.stroke();
    // a ragged tear near the hem
    c.fillStyle = 'rgba(5,4,4,.62)';
    c.beginPath(); c.moveTo(-31 + sway * .5, -15); c.lineTo(-27 + sway * .4, -25); c.lineTo(-22 + sway * .3, -15.6); c.closePath(); c.fill();
    // stitched leather patch
    c.fillStyle = tone(pal.cape, -.1); c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-24, -62); c.lineTo(-13, -58); c.lineTo(-17, -44); c.lineTo(-29, -48); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(226,196,154,.6)'; c.lineWidth = 1.2; c.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const tx = -24 + 11 * (i + .5) / 4, ty = -62 + 4 * (i + .5) / 4;
      line(c, tx - 1.1, ty - 2.2, tx + 1.1, ty + 2.2);
      const bx = -17 - 12 * (i + .5) / 4, by = -44 - 4 * (i + .5) / 4;
      line(c, bx - 1.1, by + 2.2, bx + 1.1, by - 2.2);
    }
    // pale rim light on the leading edge
    c.strokeStyle = 'rgba(255,198,134,.3)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-12, -87); c.bezierCurveTo(-30, -80, -43, -54, -51 + sway, -15); c.stroke();
    // loose hem threads
    c.strokeStyle = tone(pal.cape, .18); c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-41 + sway * .5, -4); c.lineTo(-40 + sway * .5, .6); c.stroke();
    c.beginPath(); c.moveTo(-25 + sway * .2, -2); c.lineTo(-24 + sway * .2, 2.2); c.stroke();
    c.beginPath(); c.moveTo(-11, -8); c.lineTo(-10.4, -4.6); c.stroke();
    c.restore();
  }

  // Round shield carried on the far arm, peeking out behind the body.
  function drawVikingShield(c, pal) {
    c.save(); c.translate(-33, -60); c.rotate(-.14);
    c.lineJoin = 'round'; c.lineCap = 'round';
    // painted wooden boards
    c.save();
    c.beginPath(); c.ellipse(0, 0, 21.5, 25.5, 0, 0, TAU); c.clip();
    c.fillStyle = lgrad(c, -16, -22, 16, 24, pal.shield, .28, -.44);
    c.fillRect(-26, -30, 52, 60);
    // plank seams with a lit lip
    for (const px of [-10.5, 0, 10.5]) {
      c.strokeStyle = 'rgba(8,5,4,.62)'; c.lineWidth = 1.6; line(c, px, -28, px, 28);
      c.strokeStyle = 'rgba(255,230,190,.16)'; c.lineWidth = 1; line(c, px + 1.3, -28, px + 1.3, 28);
    }
    // wood grain
    c.strokeStyle = 'rgba(20,10,6,.3)'; c.lineWidth = 1.1;
    for (const g of [[-17, -14, -14, -6], [-6.4, -4, -4, 10], [4, -20, 6, -10], [14, 2, 13, 14], [-16, 12, -14.6, 20], [6, 10, 4.6, 22]]) { c.beginPath(); c.moveTo(g[0], g[1]); c.quadraticCurveTo((g[0] + g[2]) / 2 + 1.6, (g[1] + g[3]) / 2, g[2], g[3]); c.stroke(); }
    // painted rune: dark undercoat, then the colour layer
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 3.4;
    c.beginPath(); c.moveTo(0, -14.4); c.lineTo(0, 15.6); c.moveTo(0, -8.4); c.lineTo(8, -1.4); c.lineTo(0, 5.6); c.moveTo(0, -1.4); c.lineTo(-8, 8.6); c.stroke();
    c.strokeStyle = pal.rune; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-1, -15); c.lineTo(-1, 15); c.moveTo(-1, -8); c.lineTo(7, -1); c.lineTo(-1, 6); c.moveTo(-1, -1); c.lineTo(-9, 9); c.stroke();
    // paint flaking off near the rim
    c.fillStyle = tone(pal.shield, .12);
    for (const p of [[-17, -9, 3.2, 2], [-14, 16, 2.6, 1.6], [12, 18, 3, 1.8], [16, -14, 2.4, 1.6]]) { c.beginPath(); c.ellipse(p[0], p[1], p[2], p[3], .4, 0, TAU); c.fill(); }
    // overall form: dark lower-right, lit upper-left
    c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(11, 12, 19, 20, .3, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,236,204,.14)'; c.beginPath(); c.ellipse(-8, -10, 11, 14, .35, 0, TAU); c.fill();
    c.restore();
    // iron rim: dark edge, steel band and a lit inner lip
    c.strokeStyle = '#090909'; c.lineWidth = 4.2; c.beginPath(); c.ellipse(0, 0, 22.2, 26.2, 0, 0, TAU); c.stroke();
    c.strokeStyle = '#5d6064'; c.lineWidth = 3; c.beginPath(); c.ellipse(0, 0, 21.8, 25.8, 0, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(216,226,230,.55)'; c.lineWidth = 1.2; c.beginPath(); c.ellipse(0, 0, 21.2, 25.2, 0, Math.PI * .95, Math.PI * 1.75); c.stroke();
    c.strokeStyle = 'rgba(8,8,9,.55)'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(0, 0, 22.4, 26.4, 0, .15, Math.PI * .85); c.stroke();
    // rim scratches
    c.strokeStyle = 'rgba(230,236,238,.45)'; c.lineWidth = 1;
    line(c, 12.6, -17.8, 16.6, -15.6); line(c, 19, 6.2, 20.4, 10.6); line(c, -19.8, 3, -17.6, 6.4); line(c, -8.6, 23.8, -4.8, 24.6);
    // rim rivets
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + .3; rivet(c, Math.cos(a) * 21.8, Math.sin(a) * 25.8, 1.25, '#c2ad86'); }
    // accent arc on the exposed rim
    c.strokeStyle = OUT; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 22.8, Math.PI * .8, Math.PI * 1.42); c.stroke();
    c.strokeStyle = pal.accent; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, 22.8, Math.PI * .8, Math.PI * 1.42); c.stroke();
    // iron boss with a raised dome
    ell(c, 0.6, 1.2, 7.2, 7.2, 'rgba(0,0,0,.5)');
    ell(c, 0, 0, 6.4, 6.4, rgrad(c, -1.8, -2, .6, 7.6, '#8b8780', .55, -.5), OUT, 2.3);
    c.strokeStyle = 'rgba(20,20,20,.6)'; c.lineWidth = 1.2; c.beginPath(); c.arc(0, 0, 3.8, .2, 2.6); c.stroke();
    c.fillStyle = 'rgba(255,244,220,.65)'; c.beginPath(); c.arc(-2, -2.2, 1.6, 0, TAU); c.fill();
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 4; rivet(c, Math.cos(a) * 5.2, Math.sin(a) * 5.2, .85, '#b9a57e'); }
    c.restore();
  }

  // Tunic, mail collar, cross-strap, belt and buckle.
  function drawVikingTorso(c, p, pal) {
    c.lineJoin = 'round'; c.lineCap = 'round';
    // tunic skirt with a ragged hem
    c.fillStyle = lgrad(c, -26, -52, 28, -28, pal.tunic, .2, -.38);
    c.strokeStyle = OUT; c.lineWidth = 3.4;
    c.beginPath();
    c.moveTo(-20, -50); c.lineTo(21, -50);
    c.quadraticCurveTo(26, -44, 28, -34);
    c.lineTo(19, -30); c.lineTo(10, -34); c.lineTo(2, -29); c.lineTo(-8, -34); c.lineTo(-17, -30); c.lineTo(-27, -35);
    c.quadraticCurveTo(-25, -44, -20, -50);
    c.closePath(); c.fill(); c.stroke();
    // skirt folds
    c.strokeStyle = 'rgba(0,0,0,.32)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(-9, -48); c.quadraticCurveTo(-11, -40, -10, -35.6); c.stroke();
    c.beginPath(); c.moveTo(3, -48); c.quadraticCurveTo(4, -40, 3.4, -35.2); c.stroke();
    c.beginPath(); c.moveTo(13, -48); c.quadraticCurveTo(15.4, -40, 16.4, -34.4); c.stroke();
    c.strokeStyle = 'rgba(200,225,220,.12)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(8, -47); c.quadraticCurveTo(9, -42, 8.6, -38.4); c.stroke();
    c.beginPath(); c.moveTo(-17, -47); c.quadraticCurveTo(-19, -42, -19.6, -37.6); c.stroke();
    // side slit showing the under-tunic
    c.fillStyle = '#1c1512'; c.strokeStyle = OUT; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(22, -39); c.lineTo(28, -35.4); c.lineTo(22.6, -33.4); c.closePath(); c.fill(); c.stroke();
    // hem trim in the player's colour with a dark shadow beneath
    c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 4.2;
    c.beginPath(); c.moveTo(-24, -35.9); c.lineTo(-17, -31.8); c.lineTo(-8, -35.6); c.lineTo(2, -30.8); c.lineTo(10, -35.6); c.lineTo(19, -31.8); c.lineTo(25, -35.6); c.stroke();
    c.strokeStyle = pal.accent; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(-24, -37.5); c.lineTo(-17, -33.6); c.lineTo(-8, -37.4); c.lineTo(2, -32.6); c.lineTo(10, -37.4); c.lineTo(19, -33.6); c.lineTo(25, -37.4); c.stroke();
    // shadow cast by the belt
    c.fillStyle = 'rgba(0,0,0,.3)';
    c.beginPath(); c.moveTo(-20, -50); c.lineTo(21, -50); c.lineTo(22, -45.6); c.lineTo(-21, -45.6); c.closePath(); c.fill();

    // chest and shoulders
    c.fillStyle = lgrad(c, -22, -90, 24, -52, pal.tunic, .22, -.36);
    c.strokeStyle = OUT; c.lineWidth = 3.4;
    c.beginPath();
    c.moveTo(-22, -52); c.lineTo(-25, -69);
    c.quadraticCurveTo(-25, -83, -13, -89);
    c.lineTo(12, -89);
    c.quadraticCurveTo(25, -84, 26, -70);
    c.lineTo(23, -52); c.closePath(); c.fill(); c.stroke();
    // shaded back + chest highlight
    c.fillStyle = 'rgba(0,0,0,.26)';
    c.beginPath(); c.moveTo(-22, -52); c.lineTo(-25, -69); c.quadraticCurveTo(-25, -82, -14, -88); c.lineTo(-8, -88);
    c.quadraticCurveTo(-16, -74, -15, -52); c.closePath(); c.fill();
    c.fillStyle = 'rgba(200,232,226,.16)';
    c.beginPath(); c.moveTo(7, -85); c.quadraticCurveTo(19, -79, 18, -62); c.quadraticCurveTo(12, -71, 5, -76); c.closePath(); c.fill();
    // cloth folds pulling toward the belt
    c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(19, -76); c.quadraticCurveTo(15, -66, 16.4, -55); c.stroke();
    c.beginPath(); c.moveTo(-8, -72); c.quadraticCurveTo(-6, -62, -8.4, -54); c.stroke();
    c.strokeStyle = 'rgba(205,232,226,.14)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(21, -74); c.quadraticCurveTo(18.4, -65, 19.4, -57); c.stroke();
    // side seam
    c.strokeStyle = 'rgba(10,14,14,.35)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(21, -83); c.quadraticCurveTo(23, -70, 21, -56); c.stroke();

    // mail collar peeking around the neck opening
    c.fillStyle = '#2c3236'; c.strokeStyle = OUT; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(-9, -90.4); c.lineTo(13, -90.4); c.lineTo(10, -84); c.lineTo(2.4, -82.6); c.lineTo(-6, -85); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(170,184,190,.5)'; c.lineWidth = 1;
    for (const r of [[-4.6, -87.6], [-.6, -86.4], [3.6, -87.4], [7.6, -87.8], [-2.6, -84.8], [1.8, -84.4], [5.8, -84.6]]) { c.beginPath(); c.arc(r[0], r[1], 1.35, 0, TAU); c.stroke(); }

    // V-neck with lacing
    c.fillStyle = lgrad(c, 0, -90, 4, -82, SKIN_DK, .1, -.22); c.strokeStyle = OUT; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(-2, -90); c.lineTo(9, -90); c.lineTo(4, -81); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#c9b181'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-.2, -88); c.lineTo(6.4, -88); c.moveTo(1.2, -85); c.lineTo(5.4, -85); c.stroke();
    c.fillStyle = '#d9c28f'; c.beginPath(); c.arc(3.2, -86.4, .9, 0, TAU); c.fill();

    // leather cross-strap with stitching
    c.strokeStyle = OUT; c.lineWidth = 8.4;
    c.beginPath(); c.moveTo(-14, -86); c.lineTo(17, -52); c.stroke();
    c.strokeStyle = '#7a5230'; c.lineWidth = 4.8;
    c.beginPath(); c.moveTo(-14, -86); c.lineTo(17, -52); c.stroke();
    c.strokeStyle = 'rgba(214,172,120,.45)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-12, -85); c.lineTo(18, -52.6); c.stroke();
    // strap wear and a small buckle on the chest
    c.strokeStyle = 'rgba(30,18,10,.55)'; c.lineWidth = 1.2;
    line(c, -8.4, -80.6, -6.6, -82.4); line(c, 6.2, -67.4, 8, -68.6); line(c, 10.4, -61.4, 11.6, -62.8);
    c.save(); c.translate(7.6, -66.4); c.rotate(.88);
    c.fillStyle = steel(c, -3, -4, 3, 4); c.strokeStyle = OUT; c.lineWidth = 1.8;
    c.beginPath(); c.rect(-3, -4, 6, 8); c.fill(); c.stroke();
    c.restore();
    // brass brooch at the crossing
    ell(c, -1, -67.5, 5.6, 5.6, rgrad(c, -2.4, -69.4, .6, 6.4, '#b8924f', .6, -.5), OUT, 2.2);
    ell(c, -1, -67.5, 2.3, 2.3, '#6b4a22');
    c.fillStyle = 'rgba(255,235,190,.55)'; c.beginPath(); c.arc(-2.4, -69, 1.2, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(60,35,15,.6)'; c.lineWidth = 1; c.beginPath(); c.arc(-1, -67.5, 3.9, .3, 2.8); c.stroke();

    // wide belt with a heavy buckle
    c.fillStyle = lgrad(c, 0, -54, 0, -42, '#2a1b12', .26, -.3); c.strokeStyle = OUT; c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-22, -53); c.quadraticCurveTo(1, -50.5, 23, -53);
    c.lineTo(22, -43.5); c.quadraticCurveTo(1, -41, -21, -43.5);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(160,115,70,.45)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-17, -50.6); c.quadraticCurveTo(1, -48.4, 18, -50.6); c.stroke();
    c.strokeStyle = 'rgba(20,12,8,.65)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-18, -45.2); c.quadraticCurveTo(1, -42.8, 19, -45.2); c.stroke();
    // belt stitching
    c.strokeStyle = 'rgba(214,178,130,.45)'; c.lineWidth = 1.1;
    for (let i = 0; i < 9; i++) { const bx = -19 + i * 4.6; line(c, bx, -49.8, bx + 2, -49.6); if (i < 2 || i > 6) { line(c, bx, -46.4, bx + 2, -46.2); } }
    // punched holes
    c.fillStyle = '#120b07';
    for (const bx of [-6, -11, -16]) { c.beginPath(); c.arc(bx, -47.6, 1, 0, TAU); c.fill(); }
    // hanging strap end with punched holes
    c.fillStyle = '#3a281b'; c.strokeStyle = OUT; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(-16.6, -44); c.lineTo(-10.2, -44); c.lineTo(-11.2, -31); c.lineTo(-14.4, -28); c.lineTo(-17.8, -32); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#120b07'; c.beginPath(); c.arc(-13.8, -36.4, 1.1, 0, TAU); c.fill(); c.fillStyle = 'rgba(200,160,110,.35)'; c.beginPath(); c.arc(-14.8, -31.6, 1, 0, TAU); c.fill();
    // buckle with metallic sheen and a prong
    c.fillStyle = lgrad(c, 3, -56, 17, -40, '#c9a35c', .5, -.45); c.strokeStyle = OUT; c.lineWidth = 2.6;
    c.beginPath(); c.rect(3, -55.5, 13.5, 14); c.fill(); c.stroke();
    c.fillStyle = '#2c1c0e'; c.fillRect(6.2, -52.8, 7.2, 8.6);
    c.strokeStyle = '#d9b56c'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(6.6, -48.5); c.lineTo(14.8, -48.5); c.stroke();
    c.strokeStyle = 'rgba(255,244,214,.6)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(5, -53.6); c.lineTo(14.4, -53.6); c.stroke();
    c.fillStyle = 'rgba(255,240,200,.5)'; c.beginPath(); c.arc(5.2, -53.6, 1.2, 0, TAU); c.fill();

    // seax knife in a leather sheath on the right hip
    c.save(); c.translate(23.4, -44); c.rotate(-.22);
    c.fillStyle = '#2e1f14'; c.strokeStyle = OUT; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(-2.6, 0); c.lineTo(3, 0); c.lineTo(2.2, 13); c.lineTo(.2, 16.6); c.lineTo(-1.8, 13.4); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(190,150,100,.35)'; c.fillRect(-.6, 2, 1.2, 9);
    c.fillStyle = '#c9a35c'; c.strokeStyle = OUT; c.lineWidth = 1.8;
    c.beginPath(); c.rect(-3.2, -2.2, 6.6, 3.4); c.fill(); c.stroke();
    c.fillStyle = '#5d3d24'; c.beginPath(); c.rect(-1.6, -9, 3.4, 7); c.fill(); c.stroke();
    c.fillStyle = '#8b8780'; c.beginPath(); c.arc(0.1, -10.4, 2, 0, TAU); c.fill(); c.stroke();
    c.restore();
  }

  function drawVikingNeck(c) {
    c.lineJoin = 'round';
    c.fillStyle = lgrad(c, -4, -98, 11, -85, SKIN_DK, .14, -.3); c.strokeStyle = OUT; c.lineWidth = 2.8;
    c.beginPath(); c.moveTo(-4, -98); c.lineTo(11, -98); c.lineTo(10, -86); c.lineTo(-2, -85); c.closePath(); c.fill(); c.stroke();
    // shadow under the jaw and a tendon line
    c.fillStyle = 'rgba(60,30,18,.4)';
    c.beginPath(); c.moveTo(-4, -97); c.lineTo(11, -97); c.lineTo(10, -92.4); c.lineTo(-3, -93.4); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(70,36,22,.45)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(5.4, -92); c.quadraticCurveTo(6, -89, 5.2, -86.6); c.stroke();
    c.strokeStyle = 'rgba(255,220,180,.25)'; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(-3, -95); c.lineTo(-2.2, -87.6); c.stroke();
  }

  // Shaggy fur pelt draped over both shoulders, open at the chest.
  function drawVikingMantle(c, pal) {
    c.lineJoin = 'round'; c.lineCap = 'round';
    const base = pal.fur;
    // near shoulder pelt
    c.fillStyle = lgrad(c, -34, -100, -4, -72, base, .26, -.4);
    c.strokeStyle = OUT; c.lineWidth = 3.4;
    c.beginPath();
    c.moveTo(-31, -77);
    c.quadraticCurveTo(-37, -90, -22, -96);
    c.quadraticCurveTo(-13, -101, -2, -95);
    c.quadraticCurveTo(2, -91, 0, -86);
    c.quadraticCurveTo(-4, -81, -8, -76);
    c.lineTo(-11, -72); c.lineTo(-14, -79); c.lineTo(-20, -72); c.lineTo(-24, -79);
    c.closePath(); c.fill(); c.stroke();
    // far shoulder pelt
    c.fillStyle = lgrad(c, 10, -100, 36, -70, base, .24, -.42);
    c.beginPath();
    c.moveTo(11, -96);
    c.quadraticCurveTo(22, -99, 31, -93);
    c.quadraticCurveTo(37, -88, 35, -79);
    c.lineTo(30, -71); c.lineTo(26, -78); c.lineTo(21, -72); c.lineTo(17, -79);
    c.lineTo(13, -73); c.lineTo(12, -82); c.lineTo(15, -88);
    c.closePath(); c.fill(); c.stroke();
    // darker under-layer along the open edge
    c.fillStyle = tone(base, -.34);
    c.beginPath(); c.moveTo(-3, -94); c.quadraticCurveTo(1.6, -90, -.6, -85.4); c.quadraticCurveTo(-4.6, -80.4, -8.6, -75.4); c.lineTo(-6.6, -84); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(12.4, -95); c.quadraticCurveTo(14, -89, 13.4, -82.4); c.lineTo(16.4, -77.4); c.quadraticCurveTo(17.6, -86, 15.4, -92); c.closePath(); c.fill();
    // dark fur strokes
    c.strokeStyle = 'rgba(28,21,16,.58)'; c.lineWidth = 2;
    for (const f of [[-26, -88, -28, -77], [-18, -95, -17.4, -83], [-11, -96, -11, -86], [1, -92, -3.4, -82.4], [19, -94, 20, -82], [29, -90, 30.4, -80.6], [24, -95, 25, -87]]) line(c, f[0], f[1], f[2], f[3]);
    // pale tips catching the torch light
    c.strokeStyle = 'rgba(244,230,204,.44)'; c.lineWidth = 2;
    for (const f of [[-32, -84, -30.4, -81], [-21, -97, -22.4, -88.4], [-9, -98.6, -8.6, -90], [2.6, -92, .6, -86], [25.4, -95.6, 26.6, -87], [33.6, -88, 33.4, -81.4], [15, -93, 15.6, -88]]) line(c, f[0], f[1], f[2], f[3]);
    // bone toggle clasp at the chest
    ell(c, -3.4, -83.6, 3.6, 2.6, '#d9c8a3', OUT, 1.8, -.35);
    c.fillStyle = 'rgba(255,246,224,.6)'; c.beginPath(); c.arc(-4.4, -84.6, .9, 0, TAU); c.fill();
    c.strokeStyle = '#5b452c'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-.4, -82.4); c.lineTo(1.6, -81.6); c.stroke();
  }

  // A clear, readable eye: shaded whites, deep iris, pupil, glint and a heavy lid.
  function drawVikingEye(c, x, y, rx, ry, look, tilt) {
    c.save();
    c.translate(x, y); c.rotate(tilt || 0);
    // socket shadow
    c.fillStyle = 'rgba(70,32,18,.3)';
    c.beginPath(); c.ellipse(0, -ry * .28, rx + 1.4, ry + 1.1, 0, 0, TAU); c.fill();
    c.fillStyle = '#f6edd9'; c.strokeStyle = '#1c0e08'; c.lineWidth = 1.6;
    c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.fill(); c.stroke();
    c.save(); c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.clip();
    // shaded whites
    c.fillStyle = 'rgba(110,70,50,.3)'; c.beginPath(); c.ellipse(0, -ry * .88, rx * 1.1, ry * .62, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(140,110,90,.2)'; c.beginPath(); c.ellipse(0, ry * .9, rx * 1.1, ry * .42, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(210,96,80,.24)'; c.beginPath(); c.arc(-rx * .55, ry * .4, rx * .42, 0, TAU); c.fill();
    // iris with depth and a dark limbal ring
    const ig = c.createRadialGradient(look, .25, ry * .2, look, .25, ry * 1.05);
    ig.addColorStop(0, '#8fbcc6'); ig.addColorStop(.55, '#5b8894'); ig.addColorStop(1, '#2f4f58');
    c.fillStyle = ig; c.beginPath(); c.arc(look, .25, ry * .98, 0, TAU); c.fill();
    c.strokeStyle = '#23424a'; c.lineWidth = .9; c.beginPath(); c.arc(look, .25, ry * .98, 0, TAU); c.stroke();
    // radial iris fibres
    c.strokeStyle = 'rgba(190,228,236,.45)'; c.lineWidth = .55;
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + .3; c.beginPath(); c.moveTo(look + Math.cos(a) * ry * .58, .25 + Math.sin(a) * ry * .58); c.lineTo(look + Math.cos(a) * ry * .9, .25 + Math.sin(a) * ry * .9); c.stroke(); }
    c.fillStyle = '#0c0705'; c.beginPath(); c.arc(look, .25, ry * .5, 0, TAU); c.fill();
    c.fillStyle = 'rgba(170,220,230,.6)'; c.beginPath(); c.ellipse(look + .9, ry * .48, .8, .5, .4, 0, TAU); c.fill();
    c.fillStyle = '#fff8ea'; c.beginPath(); c.arc(look - 1.05, -.75, .85, 0, TAU); c.fill();
    // heavy upper lid with a lash shadow
    c.strokeStyle = 'rgba(30,14,8,.35)'; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(-rx - .5, -.4); c.quadraticCurveTo(0, -ry * 1.42, rx + .5, -.5); c.stroke();
    c.strokeStyle = '#1c0e08'; c.lineWidth = 1.9; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-rx - .5, -.6); c.quadraticCurveTo(0, -ry * 1.62, rx + .5, -.7); c.stroke();
    c.restore();
    // lower lid line
    c.strokeStyle = 'rgba(60,30,18,.5)'; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(-rx * .7, ry * .86); c.quadraticCurveTo(0, ry * 1.14, rx * .7, ry * .82); c.stroke();
    c.restore();
  }

  // Full beard with flowing locks, a braided tail and an iron ring.
  function drawVikingBeard(c, pal) {
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.fillStyle = lgrad(c, -16, -110, 18, -48, pal.beard, .2, -.36);
    c.strokeStyle = OUT; c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(-13.5, -113);
    c.bezierCurveTo(-21, -105, -22, -91, -17, -80);
    c.quadraticCurveTo(-12, -69, -4, -62);
    c.quadraticCurveTo(2, -57, 8, -63);
    c.quadraticCurveTo(16, -71, 19, -82);
    c.quadraticCurveTo(23, -90, 23.5, -99);
    c.quadraticCurveTo(21, -96.4, 16.4, -96);
    c.quadraticCurveTo(9.4, -96, 3, -100.4);
    c.quadraticCurveTo(-3, -104.4, -8, -112.5);
    c.closePath(); c.fill(); c.stroke();
    // shaded side under the cheek
    c.fillStyle = 'rgba(0,0,0,.22)';
    c.beginPath(); c.moveTo(-18, -94); c.quadraticCurveTo(-20, -84, -14, -74); c.quadraticCurveTo(-8, -66, -3, -64); c.quadraticCurveTo(-9, -76, -10, -88); c.closePath(); c.fill();
    // flowing locks: dark grooves, base strands and bright sheen
    c.strokeStyle = 'rgba(38,16,8,.6)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-15.4, -98); c.quadraticCurveTo(-15, -84, -7, -69); c.stroke();
    c.beginPath(); c.moveTo(-5, -87); c.quadraticCurveTo(-4, -75, .4, -65); c.stroke();
    c.beginPath(); c.moveTo(8.4, -88); c.quadraticCurveTo(8.4, -78, 6.8, -70); c.stroke();
    c.beginPath(); c.moveTo(16.6, -92); c.quadraticCurveTo(17.4, -84, 13.4, -74); c.stroke();
    c.strokeStyle = pal.beardHi; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(-11.4, -97); c.quadraticCurveTo(-10.8, -83, -2.5, -69); c.stroke();
    c.beginPath(); c.moveTo(-1.4, -93); c.quadraticCurveTo(-.6, -80, 3.4, -69.4); c.stroke();
    c.beginPath(); c.moveTo(12.4, -89); c.quadraticCurveTo(12.6, -80, 9.6, -71); c.stroke();
    c.beginPath(); c.moveTo(20.4, -95.4); c.quadraticCurveTo(21, -89, 18.6, -83); c.stroke();
    c.strokeStyle = 'rgba(255,226,184,.36)'; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(-7.4, -94); c.quadraticCurveTo(-6.6, -83, -1.4, -72.6); c.stroke();
    c.beginPath(); c.moveTo(5.4, -90.6); c.quadraticCurveTo(6, -82, 6.6, -75); c.stroke();
    // braided tail with an iron ring
    c.fillStyle = lgrad(c, -8, -66, 2, -46, pal.beard, .16, -.34); c.strokeStyle = OUT; c.lineWidth = 2.8;
    c.beginPath();
    c.moveTo(-8.6, -66); c.quadraticCurveTo(-10, -57, -6.4, -50);
    c.quadraticCurveTo(-2.6, -46, 1.4, -50.4); c.quadraticCurveTo(3.4, -57.6, .4, -66.4);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = pal.beardHi; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-5.6, -62); c.lineTo(-1.6, -58); c.moveTo(-6.2, -57); c.lineTo(-1.4, -53.4); c.stroke();
    c.strokeStyle = 'rgba(30,12,6,.6)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-1.4, -62.6); c.lineTo(-5.6, -58.6); c.moveTo(-1.2, -57.4); c.lineTo(-5.8, -53.6); c.stroke();
    ell(c, -2.8, -52.6, 6.6, 3.4, lgrad(c, -8, -55, 4, -50, '#9b968d', .45, -.45), OUT, 2.2, -.22);
    c.strokeStyle = 'rgba(255,246,226,.5)'; c.lineWidth = 1.1; c.beginPath(); c.ellipse(-3.4, -53.6, 4.2, 1.2, -.22, 3.3, 5.6); c.stroke();
    // loose tail below the ring
    c.fillStyle = lgrad(c, -8, -50, 1, -40, pal.beard, .12, -.36); c.strokeStyle = OUT; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(-7.8, -50); c.quadraticCurveTo(-7.4, -43.6, -4, -40.6);
    c.quadraticCurveTo(-.4, -43.4, .6, -50); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = pal.beardHi; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-4.6, -47.4); c.quadraticCurveTo(-4.2, -44, -3.6, -42.4); c.stroke();
    c.strokeStyle = 'rgba(255,226,184,.34)'; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(-6, -47.6); c.quadraticCurveTo(-5.8, -45, -5, -43.4); c.stroke();
  }

  // Sweeping handlebar moustache in a lighter tone, kept clear of the nose.
  function drawVikingMoustache(c, pal) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    const wing = (x0, y0, cx, cy, x1, y1, w) => {
      c.strokeStyle = OUT; c.lineWidth = w + 3.2;
      c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke();
      c.strokeStyle = '#2a1208'; c.lineWidth = w + .8;
      c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke();
      c.strokeStyle = pal.beardHi; c.lineWidth = w - .6;
      c.beginPath(); c.moveTo(x0, y0 - .4); c.quadraticCurveTo(cx, cy - .4, x1, y1 - .4); c.stroke();
      c.strokeStyle = 'rgba(255,232,196,.42)'; c.lineWidth = Math.max(1, w * .26);
      c.beginPath(); c.moveTo(x0, y0 - w * .22); c.quadraticCurveTo(cx, cy - w * .22, x1, y1 - w * .1); c.stroke();
    };
    wing(16.2, -99.4, 22.6, -98.2, 21.2, -92.4, 3.8);   // front wing drooping past the mouth
    wing(10.6, -99.6, 2, -96.4, -4.6, -93.4, 4.2);       // far wing
    // groove between moustache and beard
    c.strokeStyle = 'rgba(30,12,6,.62)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(12.4, -96.4); c.quadraticCurveTo(7.4, -96, 2.6, -93.4); c.stroke();
    // stray hairs
    c.strokeStyle = pal.beardHi; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(20.4, -93.4); c.quadraticCurveTo(22.6, -91.4, 21.6, -89.4); c.stroke();
    c.beginPath(); c.moveTo(14.4, -98.8); c.quadraticCurveTo(19.4, -97.6, 20.6, -94.4); c.stroke();
    c.strokeStyle = 'rgba(255,220,170,.32)'; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(15.6, -98.8); c.quadraticCurveTo(20, -97.4, 19.8, -93.4); c.stroke();
  }

  // Lips and a firm chin for the shield-maidens.
  function drawVikingMouth(c) {
    c.lineJoin = 'round'; c.lineCap = 'round';
    // philtrum shadow
    c.fillStyle = 'rgba(90,45,28,.3)';
    c.beginPath(); c.ellipse(10.6, -102.4, 2.2, 2.8, .1, 0, TAU); c.fill();
    c.fillStyle = lgrad(c, 6, -101, 16, -92, '#b25a46', .24, -.32); c.strokeStyle = OUT; c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(5.2, -97.8);
    c.quadraticCurveTo(8.4, -100, 11.4, -99.2);
    c.quadraticCurveTo(14.2, -99.9, 17.2, -97.6);
    c.quadraticCurveTo(14.6, -92.8, 11, -92.4);
    c.quadraticCurveTo(7.6, -92.8, 5.2, -97.8);
    c.closePath(); c.fill(); c.stroke();
    // lip line + lower lip shine
    c.strokeStyle = 'rgba(52,16,10,.85)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(6.4, -97.4); c.quadraticCurveTo(11.2, -96.4, 16.2, -97.8); c.stroke();
    c.fillStyle = 'rgba(255,218,200,.42)';
    c.beginPath(); c.ellipse(10.8, -94.8, 2.6, .95, .08, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,230,214,.3)';
    c.beginPath(); c.ellipse(12.6, -99, 2.2, .7, .1, 0, TAU); c.fill();
    // chin shadow
    c.strokeStyle = 'rgba(95,50,30,.5)'; c.lineWidth = 1.6;
    c.beginPath(); c.arc(8.6, -91.2, 2.8, .25, 1.3); c.stroke();
  }

  // Long plait falling over the near shoulder (shield-maidens).
  function drawVikingBraid(c, pal) {
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.fillStyle = lgrad(c, -24, -108, -4, -46, pal.beard, .2, -.36); c.strokeStyle = OUT; c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-9, -110);
    c.bezierCurveTo(-20, -106, -25, -92, -22, -76);
    c.bezierCurveTo(-21, -68, -18, -60, -14, -55);
    c.quadraticCurveTo(-9, -51, -5.6, -55.6);
    c.quadraticCurveTo(-4.6, -62, -7.5, -70);
    c.quadraticCurveTo(-11, -84, -5, -98);
    c.closePath(); c.fill(); c.stroke();
    // plait cross marks with light and shadow
    for (let i = 0; i < 6; i++) {
      const k = i / 5, yy = -97 + i * 7.2;
      const xx = -11.2 - Math.sin(k * 2.2) * 6.4 + k * 1.4;
      c.strokeStyle = 'rgba(36,16,8,.62)'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(xx + 4.4, yy - 2.8); c.lineTo(xx - 5.6, yy + 2.2); c.stroke();
      c.strokeStyle = pal.beardHi; c.lineWidth = 2;
      c.beginPath(); c.moveTo(xx - 5.2, yy - 2.2); c.lineTo(xx + 4, yy + 2.2); c.stroke();
      c.strokeStyle = 'rgba(255,230,190,.4)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(xx - 3.6, yy - 2.6); c.lineTo(xx + 3.4, yy + .8); c.stroke();
    }
    // side sheen and shadow
    c.strokeStyle = 'rgba(255,224,180,.34)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-19.6, -100); c.quadraticCurveTo(-23.4, -86, -20.4, -72); c.stroke();
    c.strokeStyle = 'rgba(20,8,4,.34)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-11.6, -104); c.quadraticCurveTo(-17.4, -92, -15.6, -78); c.stroke();
    // iron ring + loose tail
    c.fillStyle = lgrad(c, -17, -55, -6, -42, pal.beard, .14, -.38); c.strokeStyle = OUT; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(-15.6, -55); c.quadraticCurveTo(-15, -47, -11.4, -42.4);
    c.quadraticCurveTo(-7.4, -46, -6.6, -54.6); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = pal.beardHi; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-12, -52.4); c.quadraticCurveTo(-11.6, -48, -11.2, -45.6); c.stroke();
    c.strokeStyle = 'rgba(255,226,184,.36)'; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(-13.8, -51.6); c.quadraticCurveTo(-13.4, -47.8, -12.6, -45.2); c.stroke();
    ell(c, -11, -54, 6.4, 3.5, lgrad(c, -17, -57, -5, -51, '#9b968d', .45, -.45), OUT, 2.2, -.1);
    c.strokeStyle = 'rgba(255,246,226,.5)'; c.lineWidth = 1.1; c.beginPath(); c.ellipse(-11.4, -55, 4, 1.2, -.1, 3.3, 5.6); c.stroke();
  }

  // Head: hair, ear, face, eyes, brows, nose, war paint and facial hair.
  function drawVikingHead(c, p, pal) {
    const maiden = !!pal.maiden;
    c.lineJoin = 'round'; c.lineCap = 'round';

    // hair behind the ear with strand texture
    c.fillStyle = lgrad(c, -21, -118, -10, -94, pal.beard, .16, -.34); c.strokeStyle = OUT; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-11, -120); c.quadraticCurveTo(-22, -116, -21, -106);
    c.quadraticCurveTo(-20, -97, -14, -93); c.lineTo(-8, -99); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = pal.beardHi; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-14.4, -117); c.quadraticCurveTo(-19.4, -112, -18.6, -102); c.stroke();
    c.beginPath(); c.moveTo(-12.4, -115.6); c.quadraticCurveTo(-16, -109, -15.6, -99.6); c.stroke();
    c.strokeStyle = 'rgba(30,14,8,.45)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-16.6, -116.6); c.quadraticCurveTo(-20.4, -110, -19.8, -101.4); c.stroke();

    // ear with inner folds and a small iron ring
    c.fillStyle = lgrad(c, -12, -114, -6, -102, SKIN_DK, .16, -.26); c.strokeStyle = OUT; c.lineWidth = 2.4;
    c.beginPath(); c.ellipse(-9.5, -108, 4, 5.6, -.12, 0, TAU); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(70,35,20,.7)'; c.lineWidth = 1.7;
    c.beginPath(); c.arc(-9.2, -108, 2.2, -.9, 1.3); c.stroke();
    c.strokeStyle = 'rgba(255,220,180,.3)'; c.lineWidth = 1.1;
    c.beginPath(); c.arc(-10.6, -110.6, 2.8, 3.5, 5.2); c.stroke();
    c.strokeStyle = 'rgba(7,7,7,.8)'; c.lineWidth = .9;
    c.beginPath(); c.arc(-10.6, -101.6, 3.2, 0, TAU); c.stroke();
    c.strokeStyle = '#b9a67f'; c.lineWidth = 1.8;
    c.beginPath(); c.arc(-10.6, -101.6, 2.5, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(255,240,210,.55)'; c.lineWidth = .9;
    c.beginPath(); c.arc(-10.6, -101.6, 2.9, 3.5, 5.4); c.stroke();

    // face with a warm skin gradient
    c.fillStyle = lgrad(c, -8, -122, 16, -90, SKIN, .16, -.22); c.strokeStyle = OUT; c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(-12, -122);
    c.bezierCurveTo(-15, -112, -14, -100, -6, -93);
    c.quadraticCurveTo(3, -87.5, 12, -92.5);
    c.quadraticCurveTo(21, -97, 21.5, -108);
    c.quadraticCurveTo(22, -120, 11, -126);
    c.closePath(); c.fill(); c.stroke();

    // temple shadow, forehead light, cheeks
    c.fillStyle = 'rgba(120,60,35,.24)';
    c.beginPath(); c.ellipse(-5, -103, 7, 9.5, .12, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,228,196,.26)';
    c.beginPath(); c.ellipse(11, -118, 6, 4, -.35, 0, TAU); c.fill();
    c.fillStyle = 'rgba(196,96,76,.3)';
    c.beginPath(); c.ellipse(8.5, -103, 5, 3.2, -.12, 0, TAU); c.fill();
    if (maiden) { c.beginPath(); c.ellipse(-3.5, -103, 3.6, 2.8, .1, 0, TAU); c.fill(); }
    // jaw shadow under the cheekbone
    c.fillStyle = 'rgba(110,52,30,.28)';
    c.beginPath(); c.moveTo(-11, -99); c.quadraticCurveTo(-4, -90.4, 8, -91.6); c.quadraticCurveTo(14, -93, 17, -96.4); c.quadraticCurveTo(8, -93.4, -1, -95.6); c.closePath(); c.fill();
    // forehead lines
    c.strokeStyle = 'rgba(120,62,36,.34)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(1.6, -122.6); c.quadraticCurveTo(7, -124.4, 12.6, -122.8); c.stroke();
    c.beginPath(); c.moveTo(3.4, -120); c.quadraticCurveTo(7.6, -121.4, 12, -120.2); c.stroke();

    // eyes — the far eye is a little narrower in the three-quarter turn
    drawVikingEye(c, -2.9, -110.8, 4.15, 3.3, .7, -.05);
    drawVikingEye(c, 7.6, -110.8, 4.7, 3.55, 1.25, -.04);
    // crow's feet
    c.strokeStyle = 'rgba(110,56,32,.5)'; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(-8.6, -111.6); c.lineTo(-10.6, -112.8); c.moveTo(-8.4, -110.2); c.lineTo(-10.4, -109.8); c.stroke();
    c.beginPath(); c.moveTo(13.4, -112.4); c.lineTo(15.4, -113.6); c.moveTo(13.6, -110.8); c.lineTo(15.6, -110.4); c.stroke();

    // heavy brows knotted in a scowl, with a lit top edge and hair strokes
    c.strokeStyle = '#3a2010'; c.lineWidth = 3.6;
    c.beginPath(); c.moveTo(-8.6, -116.2); c.quadraticCurveTo(-4.2, -117.2, 1.6, -115.2); c.stroke();
    c.beginPath(); c.moveTo(3.6, -115); c.quadraticCurveTo(9.2, -117.9, 15.8, -116.6); c.stroke();
    c.strokeStyle = '#5a3320'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(-8, -116.6); c.quadraticCurveTo(-4, -117.6, 1.4, -115.8); c.stroke();
    c.beginPath(); c.moveTo(4, -115.4); c.quadraticCurveTo(9.2, -118.2, 15.4, -117.2); c.stroke();
    c.strokeStyle = 'rgba(210,146,94,.5)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(5.6, -117.4); c.lineTo(11.4, -118); c.stroke();
    c.strokeStyle = 'rgba(20,10,6,.55)'; c.lineWidth = 1;
    for (const bx of [-6, -3, 0, 6, 9, 12]) line(c, bx, -117.8 + Math.abs(bx - 5) * .12, bx + (bx < 3 ? .8 : -.8), -115.8);

    // nose — strong and slightly hooked, pointing the way they look
    c.fillStyle = lgrad(c, 10, -116, 22, -100, SKIN, .22, -.16); c.strokeStyle = OUT; c.lineWidth = 2.8;
    c.beginPath();
    c.moveTo(12.2, -116.2);
    c.quadraticCurveTo(15.2, -110.5, 22.4, -107.2);
    c.quadraticCurveTo(25, -103.4, 20, -101.2);
    c.quadraticCurveTo(15.4, -100, 11.4, -102.6);
    c.quadraticCurveTo(9.6, -105.4, 9.8, -109);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(190,96,72,.55)';
    c.beginPath(); c.ellipse(19.6, -103.8, 3.3, 2.4, .3, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(60,28,16,.8)'; c.lineWidth = 1.8;
    c.beginPath(); c.arc(16.4, -102.8, 2.1, .1, 1.6); c.stroke();
    c.fillStyle = 'rgba(255,232,200,.5)';
    c.beginPath(); c.ellipse(15.4, -113, 1.8, 3.4, -.5, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,236,208,.3)';
    c.beginPath(); c.ellipse(21.4, -105, 1.4, 1.8, .5, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(90,45,25,.55)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(13.2, -108.6); c.quadraticCurveTo(13.6, -105.6, 12.4, -103.2); c.stroke();
    // nasolabial fold
    c.strokeStyle = 'rgba(106,52,30,.5)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(17, -101.6); c.quadraticCurveTo(19.4, -98.6, 18, -95.6); c.stroke();
    if (maiden) {
      c.beginPath(); c.moveTo(.6, -100.4); c.quadraticCurveTo(-1.6, -97.6, .6, -95.4); c.stroke();
    }

    // a pale scar across the brow and the cheekbone (bearded warriors only)
    if (!maiden) {
      c.strokeStyle = 'rgba(20,8,6,.5)'; c.lineWidth = 3.1;
      c.beginPath(); c.moveTo(15.4, -120.4); c.lineTo(12.6, -113.6); c.stroke();
      c.strokeStyle = 'rgba(236,176,146,.8)'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(15.2, -120.2); c.lineTo(12.6, -113.8); c.stroke();
      c.strokeStyle = 'rgba(236,176,146,.55)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(11.6, -108.2); c.lineTo(9.6, -104.6); c.stroke();
    }

    // two war-paint strokes on the cheekbone in the warband colour
    c.save();
    c.globalAlpha = .9;
    c.strokeStyle = tone(pal.accent, -.55); c.lineWidth = 3.4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(1.4, -107.8); c.lineTo(9, -106.2); c.stroke();
    c.beginPath(); c.moveTo(2.4, -104); c.lineTo(9.2, -102.6); c.stroke();
    c.strokeStyle = pal.accent; c.lineWidth = 2.1;
    c.beginPath(); c.moveTo(1.8, -107.9); c.lineTo(8.6, -106.5); c.stroke();
    c.beginPath(); c.moveTo(2.8, -104.2); c.lineTo(8.8, -103.0); c.stroke();
    // dry-brush flecks
    c.globalAlpha = .6;
    c.beginPath(); c.moveTo(9.4, -108); c.lineTo(10.6, -107.7); c.moveTo(9.6, -103.2); c.lineTo(10.8, -102.9); c.stroke();
    c.restore();

    if (maiden) {
      drawVikingMouth(c);
    } else {
      drawVikingBeard(c, pal);
      drawVikingMoustache(c, pal);
    }
  }

  // Horned iron helmet: horns, dome, riveted brow band and nose guard.
  function drawVikingHelmet(c) {
    c.lineJoin = 'round'; c.lineCap = 'round';
    // horns — far horn first, then the near horn, each shaded and ridged
    c.fillStyle = lgrad(c, 14, -128, 40, -150, '#c9b68e', .35, -.4); c.strokeStyle = OUT; c.lineWidth = 3.3;
    c.beginPath();
    c.moveTo(14, -130); c.bezierCurveTo(27, -131, 37, -138, 40, -150);
    c.bezierCurveTo(41.5, -137, 36, -126, 21, -122);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = lgrad(c, -36, -150, -11, -126, '#d9c8a3', .38, -.38);
    c.beginPath();
    c.moveTo(-11, -133); c.bezierCurveTo(-23, -135, -33, -142, -37, -152);
    c.bezierCurveTo(-38.5, -139, -31, -128, -17, -124);
    c.closePath(); c.fill(); c.stroke();
    // horn ridges, lit edges and root collars
    c.strokeStyle = 'rgba(92,70,42,.6)'; c.lineWidth = 1.8;
    line(c, -23, -137, -27, -144); line(c, -17, -133, -20, -139); line(c, -29.4, -143.6, -32, -148);
    line(c, 26, -133.6, 29.4, -141); line(c, 20, -129.6, 23, -135.6); line(c, 32.4, -139.6, 34.6, -145);
    c.strokeStyle = 'rgba(255,248,226,.5)'; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(-31.4, -142.6); c.quadraticCurveTo(-28, -136.6, -20.4, -131.6); c.stroke();
    c.beginPath(); c.moveTo(34.6, -143.4); c.quadraticCurveTo(34.4, -134.6, 25.4, -127.6); c.stroke();
    c.strokeStyle = 'rgba(70,52,30,.7)'; c.lineWidth = 2.6;
    c.beginPath(); c.arc(-16, -131.4, 5.6, -.4, 2.2); c.stroke();
    c.beginPath(); c.arc(19.4, -128.4, 5.2, 1, 3.4); c.stroke();

    // steel dome with a cool top light and a warm bounce from the fires
    c.fillStyle = steel(c, -14, -141, 20, -121, true); c.strokeStyle = OUT; c.lineWidth = 3.4;
    c.beginPath();
    c.moveTo(-16.5, -121);
    c.bezierCurveTo(-18, -133, -10, -141, 2.4, -141);
    c.bezierCurveTo(15.6, -141, 23, -133, 22.4, -121);
    c.closePath(); c.fill(); c.stroke();
    // specular sweep across the crown
    c.fillStyle = 'rgba(228,238,244,.5)';
    c.beginPath(); c.moveTo(-10.4, -132.6); c.quadraticCurveTo(.4, -139.6, 11.4, -135.6); c.quadraticCurveTo(4.4, -136, -2.4, -131.4); c.quadraticCurveTo(-8.4, -131, -10.4, -132.6); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,248,236,.75)';
    c.beginPath(); c.ellipse(-4.4, -135.8, 3.4, 1.3, -.35, 0, TAU); c.fill();
    // warm firelight reflected low on the dome
    c.fillStyle = 'rgba(255,150,80,.2)';
    c.beginPath(); c.ellipse(13.4, -124.4, 6.4, 2.6, .35, 0, TAU); c.fill();
    // deep shadow on the back of the dome
    c.fillStyle = 'rgba(4,6,8,.36)';
    c.beginPath(); c.moveTo(10, -139.6); c.quadraticCurveTo(19, -136, 21.6, -125.6); c.lineTo(17.6, -125.2); c.quadraticCurveTo(15.6, -133, 8.4, -137); c.closePath(); c.fill();
    // forged iron ribs
    c.strokeStyle = 'rgba(14,16,18,.6)'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(-7.6, -138); c.quadraticCurveTo(-11, -130, -10.4, -123); c.stroke();
    c.beginPath(); c.moveTo(12.4, -137.4); c.quadraticCurveTo(15.4, -130, 15.4, -123); c.stroke();
    c.strokeStyle = 'rgba(214,226,232,.42)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-5.2, -138.2); c.quadraticCurveTo(-8.6, -130, -8, -123); c.stroke();
    c.beginPath(); c.moveTo(14.8, -137); c.quadraticCurveTo(18, -130, 18, -123); c.stroke();
    // hammer scratches and pitting
    c.strokeStyle = 'rgba(240,244,244,.38)'; c.lineWidth = .9;
    line(c, -13.4, -131.6, -10.4, -134.4); line(c, 3.4, -139, 6.4, -138); line(c, 17.4, -133.4, 19.4, -131); line(c, -1.4, -134.8, .8, -136.2);
    c.fillStyle = 'rgba(14,16,18,.4)';
    for (const d of [[-12, -127.6], [5.4, -137.6], [19, -127.4], [1.4, -132.4], [-3.4, -129.6]]) { c.beginPath(); c.arc(d[0], d[1], .8, 0, TAU); c.fill(); }

    // iron sockets where the horns join the helmet
    c.fillStyle = steel(c, -4, -4, 4, 4); c.strokeStyle = OUT; c.lineWidth = 2.4;
    c.save(); c.translate(17.4, -127.6); c.rotate(.5); c.beginPath(); c.ellipse(0, 0, 4.8, 3.3, 0, 0, TAU); c.fill(); c.stroke(); c.restore();
    c.save(); c.translate(-14, -129.8); c.rotate(-.5); c.beginPath(); c.ellipse(0, 0, 5.2, 3.5, 0, 0, TAU); c.fill(); c.stroke(); c.restore();

    // riveted brow band with a bronze rim
    c.fillStyle = lgrad(c, 0, -125, 0, -115, '#3a3e42', .34, -.3); c.strokeStyle = OUT; c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-18.6, -121.8);
    c.quadraticCurveTo(2, -125.2, 24, -121.4);
    c.lineTo(23, -115.8);
    c.quadraticCurveTo(2, -119.4, -17.4, -116.4);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(220,230,234,.5)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-15.6, -120.8); c.quadraticCurveTo(2, -124, 21.6, -120.4); c.stroke();
    c.strokeStyle = '#a06c3e'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(-16.6, -117.4); c.quadraticCurveTo(2, -120.6, 22, -117); c.stroke();
    c.strokeStyle = 'rgba(40,24,12,.55)'; c.lineWidth = 1;
    line(c, -9, -120, -8, -116); line(c, 3, -120.4, 3.6, -116); line(c, 13, -119.8, 13.4, -115.8);
    for (const rv of [[-11.5, -118.8], [-2.5, -119.4], [7, -119.2], [16.5, -118.4]]) rivet(c, rv[0], rv[1], 1.4, '#c8b48e');

    // cheek hinge on the near side
    c.fillStyle = lgrad(c, -17, -117, -11, -110, '#3b3e42', .3, -.3); c.strokeStyle = OUT; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(-17.4, -116.8); c.lineTo(-12.4, -117.2); c.lineTo(-11.4, -110.4); c.lineTo(-15.6, -111.6); c.closePath(); c.fill(); c.stroke();
    rivet(c, -14.4, -114.2, 1.3, '#c8b48e');

    // nose guard on the bridge of the nose with a raised centre ridge
    c.fillStyle = steel(c, 12, -123, 19, -104, true); c.strokeStyle = OUT; c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(12.6, -122.6); c.lineTo(18, -122.2);
    c.quadraticCurveTo(18.4, -113, 17, -106.2);
    c.quadraticCurveTo(15, -103.6, 13.2, -106);
    c.quadraticCurveTo(11.8, -113, 12.6, -122.6);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(240,248,252,.7)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(14.8, -119.4); c.quadraticCurveTo(14.9, -112, 15, -107.4); c.stroke();
    c.strokeStyle = 'rgba(10,14,16,.5)'; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(17.4, -119.6); c.quadraticCurveTo(17.6, -113, 16.4, -107.6); c.stroke();
    rivet(c, 15.4, -117.6, 1.3, '#c8b48e');
  }

  // Assemble one Viking, from cape to helmet.
  function drawVikingBody(c, p) {
    const pal = p.palette || DEFAULT_PAL;
    const moving = p.moving && !p.attack;
    const swing = moving ? Math.sin(p.walkT * 10) * 7 : 0;

    drawVikingCape(c, p, pal);
    drawVikingShield(c, pal);
    drawVikingLeg(c, -14, -swing);
    drawVikingLeg(c, 8, swing);
    drawVikingTorso(c, p, pal);
    drawVikingNeck(c);
    drawVikingMantle(c, pal);
    drawVikingHead(c, p, pal);
    if (pal.maiden) drawVikingBraid(c, pal);
    drawVikingHelmet(c);
  }

  // Where the arm, hand and axe sit during idle and attacks.
  // Every offset is squashed by GYS, so the arm, the axe and the slash arc
  // swing on the same ground plane as the battlefield (and the hit tests).
  function weaponThrustPose(kind, a) {
    // straight thrust or jab: the hand drives forward along the aim line
    const prog = a.t < a.hitAt ? easeOut(clamp(a.t / Math.max(.001, a.hitAt), 0, 1))
      : 1 - .35 * clamp((a.t - a.hitAt) / Math.max(.001, a.dur - a.hitAt), 0, 1);
    // a.angle is a floor azimuth; sw stays on that plane (y squashed once below)
    return {
      sw: a.angle,
      armR: (kind === 'spear' ? 30 : 34) + (kind === 'spear' ? 34 : 25) * prog,
      heavy: !!a.heavy
    };
  }

  function weaponSwingPose(a) {
    const sweep = a.arc * .97;
    const start = a.angle - sweep, end = a.angle + sweep;
    const prog = a.t < a.hitAt ? easeOut(clamp(a.t / (a.hitAt * 1.12), 0, 1)) : 1;
    const follow = a.t > a.hitAt ? easeOut(clamp((a.t - a.hitAt) / Math.max(.001, a.dur - a.hitAt), 0, 1)) : 0;
    const heavy = a.type === 2 || !!a.heavy;
    // the blade rides the leading edge of the slash arc, then follows through
    return {
      sw: lerp(start, end, prog) + (heavy ? .34 : .22) * follow,
      armR: heavy ? 46 : 41,
      heavy
    };
  }

  function weaponAttackPose(p, a, kind) {
    if (kind === 'spear' || kind === 'unarmed') return weaponThrustPose(kind, a);
    return weaponSwingPose(a);
  }

  function weaponRestPose(p, t) {
    // rest the weapon on the near side, raised toward the floor aim, so the arm never crosses the face
    const aim = (typeof p.aimAngle === 'number' && isFinite(p.aimAngle))
      ? p.aimAngle
      : Math.atan2((p.aimY == null ? 0 : p.aimY) / GYS, p.aimX == null ? 1 : p.aimX);
    const rest = .55 + .3 * (Math.sin(aim) + 1) / 2;
    return (Math.cos(aim) < 0 ? Math.PI + rest : -rest) + Math.sin(t * 2.1) * .045;
  }

  function weaponPose(p, t) {
    const kind = (p.weapon && p.weapon.id) || 'axe';
    let sw = 0, heavy = false, armR = 36;
    if (p.attack) {
      const atk = weaponAttackPose(p, p.attack, kind);
      sw = atk.sw; heavy = atk.heavy; armR = atk.armR;
    } else {
      sw = weaponRestPose(p, t);
    }
    const hx = Math.cos(sw) * armR;
    const hy = HAND_CY + Math.sin(sw) * armR * GYS;
    // the weapon lies along the ground direction of the swing or thrust
    const axeAng = Math.atan2(Math.sin(sw) * GYS, Math.cos(sw));
    return { sw, heavy, kind, hx, hy, axeAng, behind: kind !== 'spear' && kind !== 'unarmed' && !!p.attack && Math.sin(sw) < -.12 };
  }

  function drawWeaponArm(c, sx, sy, hx, hy, pal) {
    const dx = hx - sx, dy = hy - sy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const bend = ny >= 0 ? 1 : -1;
    const ex = sx + dx * .5 + nx * 7 * bend;
    const ey = sy + dy * .5 + ny * 7 * bend + 4;
    const qp = (q) => ({
      x: (1 - q) * (1 - q) * sx + 2 * (1 - q) * q * ex + q * q * hx,
      y: (1 - q) * (1 - q) * sy + 2 * (1 - q) * q * ey + q * q * hy
    });
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    // wool sleeve with dark outline
    c.strokeStyle = '#070707'; c.lineWidth = 16;
    c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(ex, ey, hx, hy); c.stroke();
    c.strokeStyle = pal.tunic; c.lineWidth = 10.5;
    c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(ex, ey, hx, hy); c.stroke();
    // lit top of the sleeve over a shaded underside
    c.strokeStyle = tone(pal.tunic, .32); c.lineWidth = 3;
    c.beginPath(); c.moveTo(sx, sy - 3.2); c.quadraticCurveTo(ex, ey - 3.2, hx, hy - 2.8); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(sx, sy + 3.4); c.quadraticCurveTo(ex, ey + 3.4, hx, hy + 3); c.stroke();
    // elbow creases
    c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 1.4;
    const e0 = qp(.44), e1 = qp(.56);
    c.beginPath(); c.moveTo(e0.x - nx * 3.4, e0.y - ny * 3.4); c.lineTo(e0.x + nx * 3.6, e0.y + ny * 3.6); c.stroke();
    c.beginPath(); c.moveTo(e1.x - nx * 2.8, e1.y - ny * 2.8); c.lineTo(e1.x + nx * 3, e1.y + ny * 3); c.stroke();
    // leather bracer on the forearm
    const b0 = qp(.56), b1 = qp(.92);
    const bdx = b1.x - b0.x, bdy = b1.y - b0.y, bl = Math.hypot(bdx, bdy) || 1;
    const pnx = -bdy / bl, pny = bdx / bl;
    c.strokeStyle = '#070707'; c.lineWidth = 13.2;
    c.beginPath(); c.moveTo(b0.x, b0.y); c.lineTo(b1.x, b1.y); c.stroke();
    const lg = c.createLinearGradient(b0.x + pnx * 5, b0.y + pny * 5, b0.x - pnx * 5, b0.y - pny * 5);
    lg.addColorStop(0, '#8a5c37'); lg.addColorStop(.55, '#70492b'); lg.addColorStop(1, '#3f2816');
    c.strokeStyle = lg; c.lineWidth = 8.4;
    c.beginPath(); c.moveTo(b0.x, b0.y); c.lineTo(b1.x, b1.y); c.stroke();
    // bracer trim, stitching and lacing
    c.strokeStyle = 'rgba(212,178,128,.42)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(b0.x + pnx * 3.2, b0.y + pny * 3.2); c.lineTo(b1.x + pnx * 3.2, b1.y + pny * 3.2); c.stroke();
    c.strokeStyle = 'rgba(255,236,206,.32)'; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(b0.x + pnx * 1.2, b0.y + pny * 1.2); c.lineTo(b1.x + pnx * 1.2, b1.y + pny * 1.2); c.stroke();
    c.strokeStyle = '#2d1a10'; c.lineWidth = 1.9;
    for (const q of [.16, .4, .62, .84]) {
      const ax = b0.x + bdx * q, ay = b0.y + bdy * q;
      c.beginPath(); c.moveTo(ax - pnx * 4.4, ay - pny * 4.4); c.lineTo(ax + pnx * 4.4, ay + pny * 4.4); c.stroke();
    }
    c.strokeStyle = 'rgba(210,170,120,.4)'; c.lineWidth = 1.1;
    for (const q of [.28, .5, .72]) {
      const ax = b0.x + bdx * q + pnx * 1.2, ay = b0.y + bdy * q + pny * 1.2;
      c.beginPath(); c.moveTo(ax - pnx * 3.6, ay - pny * 3.6); c.lineTo(ax + pnx * 3.6, ay + pny * 3.6); c.stroke();
    }
    // bronze edge bands at both ends of the bracer
    for (const q of [0, 1]) {
      const ax = b0.x + bdx * q, ay = b0.y + bdy * q;
      c.strokeStyle = '#070707'; c.lineWidth = 12.4;
      c.beginPath(); c.moveTo(ax - pnx * 1.6, ay - pny * 1.6); c.lineTo(ax + pnx * 1.6, ay + pny * 1.6); c.stroke();
      c.strokeStyle = '#b98a4e'; c.lineWidth = 8.4;
      c.beginPath(); c.moveTo(ax - pnx * 1.4, ay - pny * 1.4); c.lineTo(ax + pnx * 1.4, ay + pny * 1.4); c.stroke();
      c.strokeStyle = 'rgba(255,236,200,.5)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(ax + pnx * 1.4 - bdx / bl * .8, ay + pny * 1.4 - bdy / bl * .8); c.lineTo(ax + pnx * 1.4 + bdx / bl * .8, ay + pny * 1.4 + bdy / bl * .8); c.stroke();
    }
    c.restore();
  }

  function drawAxeSprite(c, pose, heavy) {
    c.save();
    c.translate(pose.hx, pose.hy);
    c.rotate(pose.axeAng);
    c.scale(.9, .9);
    // handle, gripped at the origin
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = '#060606'; c.lineWidth = 10.5; line(c, -20, 0, 72, 0);
    c.strokeStyle = '#5d3d24'; c.lineWidth = 6.2; line(c, -18, 0, 71, 0);
    // rounded wood shading and grain
    c.strokeStyle = '#7f5836'; c.lineWidth = 2.2; line(c, -15, -1.8, 68, -1.8);
    c.strokeStyle = 'rgba(196,148,92,.52)'; c.lineWidth = 1; line(c, -14, -2.6, 66, -2.6);
    c.strokeStyle = 'rgba(20,10,6,.5)'; c.lineWidth = 1; line(c, -12, -1, 30, -1); line(c, 8, -1, 46, -1); line(c, 22, .8, 52, .8);
    // leather grip wraps under the hand
    c.strokeStyle = '#2d1a10'; c.lineWidth = 2.4;
    for (let i = 0; i < 5; i++) { line(c, -12 + i * 5, -3.6, -8 + i * 5, 3.6); }
    c.strokeStyle = 'rgba(196,150,96,.45)'; c.lineWidth = 1;
    for (let i = 0; i < 5; i++) { line(c, -11 + i * 5, -2.6, -9 + i * 5, -1.2); }
    // iron pommel cap
    ell(c, -20, 0, 2.6, 5, steel(c, -23, -5, -17, 5), '#060606', 2);
    // warm glow behind the axe head for the heavy cleave (no shadow blur)
    if (heavy) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      const gg = c.createRadialGradient(76, -16, 4, 76, -16, 46);
      gg.addColorStop(0, 'rgba(255,160,80,.55)'); gg.addColorStop(1, 'rgba(255,110,40,0)');
      c.fillStyle = gg; c.beginPath(); c.arc(76, -16, 46, 0, TAU); c.fill();
      c.restore();
    }
    // bearded axe head: forged steel with a lit top and a shaded lower cheek
    c.fillStyle = steel(c, 60, -36, 86, 10, false); c.strokeStyle = '#070707'; c.lineWidth = 3.8; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(55, -4); c.quadraticCurveTo(66, -34, 94, -38);
    c.quadraticCurveTo(88, -25, 97, -13); c.quadraticCurveTo(85, -2, 68, 9); c.closePath();
    c.fill(); c.stroke();
    // polished bevel, hammered facets and cheek shadow (clipped to the blade)
    c.save(); c.clip();
    c.fillStyle = 'rgba(232,238,236,.34)';
    c.beginPath(); c.moveTo(94, -38); c.quadraticCurveTo(88, -25, 97, -13); c.lineTo(86, -8); c.quadraticCurveTo(79, -22, 84, -36); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,248,.6)';
    c.beginPath(); c.moveTo(95, -37); c.quadraticCurveTo(89.4, -25, 97.4, -13); c.lineTo(94, -11); c.quadraticCurveTo(86, -24, 91, -37); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,250,238,.14)';
    c.beginPath(); c.moveTo(62, -14); c.lineTo(82, -30); c.lineTo(88, -22); c.lineTo(68, -6); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.26)';
    c.beginPath(); c.moveTo(62, 2); c.lineTo(80, -8); c.lineTo(86, -2); c.lineTo(68, 8); c.closePath(); c.fill();
    // smears of old blood
    c.fillStyle = 'rgba(90,20,14,.45)'; c.beginPath(); c.ellipse(78, -24, 7, 3, -.5, 0, TAU); c.fill();
    c.fillStyle = 'rgba(90,20,14,.3)'; c.beginPath(); c.ellipse(86, -2, 6, 2.4, -.3, 0, TAU); c.fill();
    c.restore();
    // bright cutting edge
    c.strokeStyle = 'rgba(255,247,222,.9)'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(94, -38); c.quadraticCurveTo(88.5, -25, 97, -13); c.stroke();
    // nicks in the edge
    c.strokeStyle = 'rgba(10,10,10,.6)'; c.lineWidth = 1.6;
    line(c, 91.6, -27.4, 94, -26.2); line(c, 91.2, -17.4, 93.6, -17);
    // forged mark and scratches on the cheek
    c.strokeStyle = 'rgba(28,22,18,.55)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(68, -10); c.lineTo(71, -24); c.lineTo(79, -17); c.lineTo(68, -10); c.stroke();
    c.strokeStyle = 'rgba(250,246,232,.4)'; c.lineWidth = 1.1;
    line(c, 66, -12, 68, -22); line(c, 69.4, -20.4, 77.4, -16.2);
    c.strokeStyle = 'rgba(30,24,20,.45)'; c.lineWidth = 1.7;
    line(c, 66, -2, 80, -5); line(c, 63, 2, 75, 5); line(c, 72, -32, 86, -34);
    // hammer-side poll and back spike with a bevel
    c.fillStyle = steel(c, 52, -9, 68, 8, true); c.strokeStyle = '#070707'; c.lineWidth = 3.2;
    c.beginPath(); c.moveTo(52, -9); c.lineTo(68, -9); c.lineTo(68, 8); c.lineTo(52, 7); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(240,246,248,.42)'; c.lineWidth = 1.2; line(c, 54.4, -7.4, 66.4, -7.4);
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.4; line(c, 54.6, 2.4, 66.4, 3);
    rivet(c, 60, 0, 1.5, '#b9a57e');
    c.fillStyle = steel(c, 40, -5, 52, 5, true); c.strokeStyle = '#070707'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(52, -4); c.lineTo(40, 0); c.lineTo(52, 5); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(240,246,248,.4)'; c.lineWidth = 1; line(c, 50, -2.4, 43.4, -.6);
    c.restore();
  }

  function drawSwordSprite(c, pose) {
    c.save();
    c.translate(pose.hx, pose.hy);
    c.rotate(pose.axeAng);
    c.lineCap = 'round'; c.lineJoin = 'round';
    // leather grip and iron pommel
    c.strokeStyle = OUT; c.lineWidth = 8; line(c, -16, 0, 4, 0);
    c.strokeStyle = '#5d3d24'; c.lineWidth = 4.4; line(c, -14, 0, 3, 0);
    ell(c, -17, 0, 3, 4.6, steel(c, -21, -5, -13, 5), OUT, 2);
    // bronze crossguard
    c.strokeStyle = OUT; c.lineWidth = 8; line(c, 5, -11, 5, 11);
    c.strokeStyle = '#c79a52'; c.lineWidth = 4.4; line(c, 5, -10, 5, 10);
    // steel blade: straight, double-edged, tapering to the point
    c.fillStyle = steel(c, 6, -7, 78, 7, false); c.strokeStyle = OUT; c.lineWidth = 3.2;
    c.beginPath(); c.moveTo(7, -7.5); c.lineTo(64, -6); c.lineTo(84, 0); c.lineTo(64, 6); c.lineTo(7, 7.5); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,248,.7)'; c.lineWidth = 1.6; line(c, 12, -2.6, 68, -1.4);
    c.strokeStyle = 'rgba(20,24,26,.45)'; c.lineWidth = 2; line(c, 12, 3, 62, 3.4);
    c.strokeStyle = 'rgba(30,34,38,.4)'; c.lineWidth = 2.4; line(c, 14, 0, 56, 0);
    c.restore();
  }

  function drawSpearSprite(c, pose) {
    c.save();
    c.translate(pose.hx, pose.hy);
    c.rotate(pose.axeAng);
    c.lineCap = 'round'; c.lineJoin = 'round';
    // long ash shaft, gripped near the middle
    c.strokeStyle = OUT; c.lineWidth = 8.4; line(c, -62, 0, 58, 0);
    c.strokeStyle = '#6d4a2b'; c.lineWidth = 4.8; line(c, -60, 0, 57, 0);
    c.strokeStyle = 'rgba(214,168,110,.55)'; c.lineWidth = 1.6; line(c, -58, -1.6, 52, -1.6);
    // leather wraps at the grip
    c.strokeStyle = '#2d1a10'; c.lineWidth = 2.2;
    for (let i = 0; i < 5; i++) line(c, -14 + i * 5, -3, -11 + i * 5, 3);
    // iron butt cap and socket
    ell(c, -63, 0, 3.2, 3.6, steel(c, -67, -4, -59, 4), OUT, 2);
    c.strokeStyle = OUT; c.lineWidth = 7.4; line(c, 54, 0, 66, 0);
    c.strokeStyle = '#b9a57e'; c.lineWidth = 4; line(c, 55, 0, 65, 0);
    // leaf-shaped spear head
    c.fillStyle = steel(c, 60, -10, 108, 10, true); c.strokeStyle = OUT; c.lineWidth = 3;
    c.beginPath(); c.moveTo(64, -3); c.quadraticCurveTo(80, -15, 98, -6); c.lineTo(116, 0); c.lineTo(98, 6); c.quadraticCurveTo(80, 15, 64, 3); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,250,235,.75)'; c.lineWidth = 1.4; line(c, 72, -1, 110, -.4);
    c.strokeStyle = 'rgba(20,24,26,.45)'; c.lineWidth = 1.6; line(c, 74, 2.4, 100, 2.6);
    c.restore();
  }

  function drawHeldWeapon(c, pose, p) {
    if (pose.kind === 'unarmed') return;
    if (pose.kind === 'spear') { drawSpearSprite(c, pose); return; }
    if (pose.kind === 'sword') { drawSwordSprite(c, pose); return; }
    drawAxeSprite(c, pose, pose.heavy);
  }

  function drawGripHand(c, hx, hy) {
    c.save();
    // shadow under the fist
    ell(c, hx + .8, hy + 1.4, 6.8, 6.6, 'rgba(0,0,0,.38)');
    // fist with a raised centre
    ell(c, hx, hy, 6.4, 6.4, rgrad(c, hx - 2, hy - 2.4, .6, 8, '#c9926a', .3, -.36), '#070707', 3);
    // knuckles on top of the fist
    c.fillStyle = 'rgba(255,228,192,.34)';
    for (const k of [[-3.6, -2.8], [-.8, -4], [2.2, -3.8]]) { c.beginPath(); c.ellipse(hx + k[0], hy + k[1], 1.5, 1.1, -.3, 0, TAU); c.fill(); }
    // finger creases
    c.strokeStyle = 'rgba(70,35,20,.6)'; c.lineWidth = 1.3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(hx - 4.4, hy + .6); c.quadraticCurveTo(hx - .6, hy + 1.8, hx + 3.6, hy + .8); c.stroke();
    c.beginPath(); c.moveTo(hx - 3.6, hy + 3.2); c.quadraticCurveTo(hx - .6, hy + 4.2, hx + 2.6, hy + 3.4); c.stroke();
    // thumb wrapped over the handle
    c.strokeStyle = '#070707'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(hx - 4.4, hy - 3.4); c.quadraticCurveTo(hx - .4, hy - 1, hx + 3.4, hy - 1.6); c.stroke();
    c.strokeStyle = '#c9926a'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(hx - 4, hy - 3.3); c.quadraticCurveTo(hx - .4, hy - 1.2, hx + 3, hy - 1.7); c.stroke();
    c.restore();
  }

  /* ---- weapon attack effects ----
     Each weapon draws its hit area from the middle of the player's sprite in
     the exact shape the hit test uses (meleeShapeHits in game.js). Ground
     boss/foe markers stay at the feet. Shapes:
       sword   a wide sweeping arc across the front
       axe     a short, wide overhead chop that slams straight down the middle
       spear   a long, narrow forward thrust
       unarmed quick short jabs
     Timing: wind-up (t < hitAt), the bright strike at hitAt, then recovery. */
  /* Each class has its own attack colour so a swing is recognisable by the
     character alone: Halvar pale steel, Astrið thin gold, Sigrún ember-orange,
     Björn red-white. A normal hit is small; a medium or full charge is
     brighter and larger in the same class colour. */
  const WEAPON_FX = {
    sword: { glow: '#5a98d4', edge: '#b6d4ee', core: '#e4f1fc', smear: '#8cbae0' },   // Halvar: pale steel arc
    spear: { glow: '#ffc94a', edge: '#ffe9a6', core: '#fffbe6', smear: '#ffd76a' },   // Astrið: thin gold thrust line
    axe: { glow: '#ff5f1e', edge: '#ffb066', core: '#fff0d8', smear: '#ff7a2e' },     // Sigrún: heavy ember-orange chop
    unarmed: { glow: '#ff3b30', edge: '#ff9182', core: '#ffffff', smear: '#ff5a4a' }  // Björn: short red-white jabs
  };
  // Four-point glint used for blade tips, spear points and jab impacts.
  function star4(c, x, y, r, thin, color, alpha) {
    if (!(r > 0) || !(alpha > 0)) return;
    c.save(); c.translate(x, y);
    c.fillStyle = rgba(color, alpha);
    c.beginPath(); c.moveTo(r, 0); c.lineTo(0, r * thin); c.lineTo(-r, 0); c.lineTo(0, -r * thin); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(0, r); c.lineTo(r * thin, 0); c.lineTo(0, -r); c.lineTo(-r * thin, 0); c.closePath(); c.fill();
    c.restore();
  }
  function sectorPath(c, ang, half, len) {
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, len, ang - half, ang + half, false);
    c.closePath();
  }
  function attackChargeFactor(a) {
    const cg = a.charge || 0;
    return cg >= 2 ? 1 : (cg === 1 ? clamp(.35 + .65 * (a.chargeK || 0), 0, 1) : 0);
  }

  function attackStyle(p) {
    const wid = (p.weapon && p.weapon.id) || 'sword';
    const wiBase = WEAPON_FX[wid] || WEAPON_FX.sword;
    const trailCol = tuneAuto('fx.trailColor', '');
    const wi = trailCol ? {
      glow: trailCol, edge: mixHex(trailCol, '#ffffff', .38), core: mixHex(trailCol, '#ffffff', .68), smear: trailCol
    } : wiBase;
    const tsm = Math.max(0, tuneNum('fx.trailSize', 1));
    const hitCol = tuneAuto('markers.hitColor', '');
    return { wid, wi, tsm, hitCol, mkGlow: hitCol || wi.glow, mkEdge: hitCol || wi.edge };
  }

  function drawAttackOutline(c, a, o) {
    const { mkGlow, mkEdge, outlineA, tsm, hw, len, half } = o;
    if (a.shape === 'line') {
      c.save();
      c.rotate(a.angle);
      const g = c.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, rgba(mkGlow, .04 + .08 * o.wind));
      g.addColorStop(1, rgba(mkGlow, .06 + .10 * (o.struck ? 1 : o.wind)));
      c.fillStyle = g; c.fillRect(0, -hw, len, hw * 2);
      c.strokeStyle = rgba(mkEdge, outlineA * .8); c.lineWidth = tsm * (2.4);
      c.strokeRect(0, -hw, len, hw * 2);
      c.restore();
    } else {
      sectorPath(c, a.angle, half, len);
      const gg = c.createRadialGradient(0, 0, 8, 0, 0, len);
      gg.addColorStop(0, rgba(mkGlow, (.03 + .05 * o.wind) * (1 + .15 * o.ck)));
      gg.addColorStop(.75, rgba(mkGlow, (.07 + .09 * o.wind) * (1 + .15 * o.ck)));
      gg.addColorStop(1, rgba(mkGlow, (.05 + .04 * o.wind) * (1 + .15 * o.ck)));
      c.fillStyle = gg; c.fill();
      c.strokeStyle = rgba(mkEdge, outlineA * .85); c.lineWidth = tsm * (2.6); c.stroke();
    }
  }

  function drawSpearAttack(c, o) {
    const { a, ck, big, bright, wi, tsm, hw, len, half, x0, y0, wind, rec, struck, cg, hitCol, mkEdge, mkGlow, wid, outlineA } = o;
    // Astrið: a thin gold thrust line. Wind-up pulls the shaft back; strike shoots the tip out.
    const tip = len * (struck ? 1 : wind);
    const tail = Math.max(0, tip - len * (.52 + .06 * ck));
    const alpha = clamp((struck ? 1 - rec * .9 : .35 + .65 * wind) * bright, 0, 1);
    const tx = x0 * tip, ty = y0 * tip, px = -y0, py = x0;
    // gold smear that follows the thrust: a soft streak plus two thin side lines
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba(wi.glow, .34 * alpha * big); c.lineWidth = tsm * (hw * .8 * big);
    line(c, x0 * tail, y0 * tail, x0 * tip, y0 * tip);
    c.strokeStyle = rgba(wi.smear, .5 * alpha); c.lineWidth = tsm * (Math.max(1.4, hw * .12));
    for (const s of [-1, 1]) {
      const off = hw * .55 * s;
      line(c, x0 * (tail + len * .05) + px * off, y0 * (tail + len * .05) + py * off,
               x0 * (tail + len * .26) + px * off, y0 * (tail + len * .26) + py * off);
    }
    c.restore();
    // thin gold line with a white-gold core
    c.strokeStyle = rgba(wi.smear, .95 * alpha); c.lineWidth = tsm * (Math.max(2.4, hw * .26 * (1 + .35 * ck)));
    line(c, x0 * tail, y0 * tail, x0 * tip, y0 * tip);
    c.strokeStyle = rgba(wi.core, alpha); c.lineWidth = tsm * (Math.max(1.4, hw * .12));
    line(c, x0 * (tail + len * .14), y0 * (tail + len * .14), x0 * tip, y0 * tip);
    // gold spear head at the tip of the thrust, bigger at full charge
    const hs = 1 + .3 * ck, hwid = 7 * hs;
    c.fillStyle = rgba(wi.edge, alpha);
    c.beginPath();
    c.moveTo(tx + x0 * (20 * hs), ty + y0 * (20 * hs));
    c.lineTo(tx + px * hwid - x0 * 6, ty + py * hwid - y0 * 6);
    c.lineTo(tx - x0 * 6, ty - y0 * 6);
    c.lineTo(tx - px * hwid - x0 * 6, ty - py * hwid - y0 * 6);
    c.closePath(); c.fill();
    c.fillStyle = rgba(wi.core, alpha);
    c.beginPath();
    c.moveTo(tx + x0 * (18 * hs), ty + y0 * (18 * hs));
    c.lineTo(tx + px * hwid * .35 - x0 * 5, ty + py * hwid * .35 - y0 * 5);
    c.lineTo(tx - px * hwid * .35 - x0 * 5, ty - py * hwid * .35 - y0 * 5);
    c.closePath(); c.fill();
    drawSpearImpact(c, o, tx, ty, alpha);
  }

  function drawSpearImpact(c, o, tx, ty, alpha) {
    const { ck, bright, wi, tsm, wind, rec, struck, cg } = o;
  // gold glint at the spear point
  if (struck || wind > .55) star4(c, tx, ty, (10 + 14 * ck) * (struck ? 1 - rec * .6 : wind), .24, ck > .7 ? wi.core : wi.edge, alpha * (struck ? 1 : .8));
  if (struck && rec < 1) {
    // gold thrust shock ring at the tip, larger for a charged hit
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba(wi.glow, (1 - rec) * .7 * bright); c.lineWidth = tsm * (3 + 2.5 * ck);
    c.beginPath(); c.ellipse(tx, ty, (10 + 26 * rec) * (1 + .35 * ck), (6 + 14 * rec) * (1 + .35 * ck), 0, 0, TAU); c.stroke();
    c.restore();
    if (cg >= 2) {
      c.strokeStyle = rgba(wi.core, (1 - rec) * .75); c.lineWidth = tsm * (2);
      c.beginPath(); c.ellipse(tx, ty, 18 + 34 * rec, 10 + 18 * rec, 0, 0, TAU); c.stroke();
    }
  }
  }

  function drawSwordAttack(c, o) {
    const { a, ck, big, bright, wi, tsm, hw, len, half, x0, y0, wind, rec, struck, cg, hitCol, mkEdge, mkGlow, wid, outlineA } = o;
    // Halvar: a pale steel crescent sweep. The blade trail rides the leading edge.
    const dir = a.type === 1 ? -1 : 1;
    const sweepHalf = half * .96;
    const start = a.angle - dir * sweepHalf;
    const cur = start + dir * sweepHalf * 2 * (struck ? 1 : wind);
    const alpha = clamp((struck ? 1 - rec * .82 : .42 + .58 * wind) * bright, 0, 1);
    const lo = Math.min(start, cur), hi = Math.max(start, cur);
    const R = len * .94;
    // pale steel smear following the blade arc, with thin streaks behind the edge
    // pale steel smear band drawn solid (not additive) so it keeps its steel-blue colour
    c.strokeStyle = rgba(wi.smear, .40 * alpha * (1 + .1 * ck)); c.lineWidth = tsm * (9 + 5 * ck);
    c.beginPath(); c.arc(0, 0, R, lo, hi, false); c.stroke();
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba(wi.glow, .13 * alpha * (1 + .2 * ck)); c.lineWidth = tsm * (22 + 6 * ck);
    c.beginPath(); c.arc(0, 0, R, lo, hi, false); c.stroke();
    const back = sweepHalf * (.35 + .35 * ck);
    const s0 = Math.min(cur, cur - dir * back), s1 = Math.max(cur, cur - dir * back);
    for (const rr of [.62, .78, .86]) {
      c.strokeStyle = rgba(wi.smear, .30 * alpha * rr); c.lineWidth = tsm * (1.6 + 1.2 * ck);
      c.beginPath(); c.arc(0, 0, R * rr, Math.max(lo, s0), Math.min(hi, s1), false); c.stroke();
    }
    c.restore();
    // pale steel leading edge with a white core
    c.strokeStyle = rgba(wi.edge, .85 * alpha); c.lineWidth = tsm * (4 + 2 * ck);
    c.beginPath(); c.arc(0, 0, R, lo, hi, false); c.stroke();
    c.strokeStyle = rgba(wi.core, .88 * alpha); c.lineWidth = tsm * (1.8 + 1 * ck);
    c.beginPath(); c.arc(0, 0, R, lo, hi, false); c.stroke();
    // blade-tip glint on the leading edge
    const tx = Math.cos(cur) * R, ty = Math.sin(cur) * R;
    star4(c, tx, ty, (8 + 12 * ck) * (struck ? 1 - rec * .7 : wind), .22, wi.core, alpha * .95);
    if (struck && rec < 1) {
      // full reach steel arc flash at the strike, with a wider echo at full charge
      c.strokeStyle = rgba(wi.edge, (1 - rec) * .7 * bright); c.lineWidth = tsm * (3.5 + 2 * ck);
      c.beginPath(); c.arc(0, 0, len, a.angle - half, a.angle + half, false); c.stroke();
      if (cg >= 2) {
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.strokeStyle = rgba(wi.glow, (1 - rec) * .4); c.lineWidth = tsm * (7);
        c.beginPath(); c.arc(0, 0, len + 8, a.angle - half, a.angle + half, false); c.stroke();
        c.restore();
      }
    }
  }

  function axeAttackGeometry(o) {
    const { a, big, bright, wi, tsm, hw, len, half, x0, y0, wind, rec, struck, cg, hitCol, mkEdge, mkGlow, wid, outlineA } = o;
    // Sigrún: a heavy ember-orange overhead chop that drops straight down the middle.
    const ease = easeOut(wind);
    const R = struck ? len * .92 : len * .92 * (.30 + .55 * ease);
    const alpha = clamp((struck ? 1 - rec * .8 : .55 + .45 * wind) * bright, 0, 1);
    const spread = struck ? half : half * (.45 + .55 * ease);
    return { R, alpha, spread };
  }

  function drawAxeSlash(c, o, R, spread, alpha) {
    const { a, ck, big, bright, wi, tsm, hw, len, half, x0, y0, wind, rec, struck, cg, hitCol, mkEdge, mkGlow, wid, outlineA } = o;
  // ember smear following the chop: red-orange halo, orange band, ragged streaks
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.strokeStyle = rgba(wi.glow, .42 * alpha * big); c.lineWidth = tsm * (40 + 26 * ck);
  c.beginPath(); c.arc(0, 0, R, a.angle - spread, a.angle + spread, false); c.stroke();
  c.strokeStyle = rgba(wi.smear, .45 * alpha); c.lineWidth = tsm * (16 + 16 * ck);
  c.beginPath(); c.arc(0, 0, R, a.angle - spread, a.angle + spread, false); c.stroke();
  for (let i = 0; i < 7; i++) {
    const an = a.angle + (i - 3) * spread * .3;
    const r0 = R * (.70 + .08 * Math.sin(i * 2.1));
    c.strokeStyle = rgba(i % 2 ? wi.edge : wi.glow, .5 * alpha); c.lineWidth = tsm * (1.6 + 1.6 * ck);
    line(c, Math.cos(an) * r0, Math.sin(an) * r0, Math.cos(an) * (R * .99), Math.sin(an) * (R * .99));
  }
  c.restore();
  c.strokeStyle = rgba(wi.edge, .92 * alpha); c.lineWidth = tsm * (15 + 13 * ck);
  c.beginPath(); c.arc(0, 0, R, a.angle - spread, a.angle + spread, false); c.stroke();
  c.strokeStyle = rgba(wi.core, .95 * alpha); c.lineWidth = tsm * (5 + 5 * ck);
  c.beginPath(); c.arc(0, 0, R, a.angle - spread, a.angle + spread, false); c.stroke();
  // the cutting edge of the axe head at full reach
  c.strokeStyle = rgba(wi.edge, (struck ? 1 : .5 + .5 * wind) * .85); c.lineWidth = tsm * (4 + 3 * ck);
  c.beginPath(); c.arc(0, 0, Math.min(len, R + 6), a.angle - spread, a.angle + spread, false); c.stroke();
  }

  function drawAxeEmbers(c, o, R, spread, alpha) {
    const { a, ck, big, bright, wi, tsm, hw, len, half, x0, y0, wind, rec, struck, cg, hitCol, mkEdge, mkGlow, wid, outlineA } = o;
  // embers shed by the chop
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 8; i++) {
    const an = a.angle + (i - 3.5) * spread * .26;
    const rr = R * (.55 + .12 * ((i * 7) % 3)) + (struck ? 26 * rec : 0);
    const ex = Math.cos(an) * rr, ey = Math.sin(an) * rr - (struck ? 24 * rec : 0);
    c.fillStyle = rgba(i % 3 === 0 ? wi.core : wi.smear, (struck ? 1 - rec : wind) * .85);
    c.beginPath(); c.arc(ex, ey, 2 + 1.6 * ck, 0, TAU); c.fill();
  }
  c.restore();
  }

  function drawAxeSlam(c, o) {
    const { a, ck, big, bright, wi, tsm, hw, len, half, x0, y0, wind, rec, struck, cg, hitCol, mkEdge, mkGlow, wid, outlineA } = o;
  if (struck && rec < .9) {
    // heavy ground slam: ember ring and scorch cracks at the front, larger for a charged hit
    const fx = x0 * len * .62, fy = y0 * len * .62;
    const size = 1 + .3 * ck;
    c.save(); c.globalAlpha = (1 - rec) * .85;
    c.strokeStyle = rgba(wi.glow, .85); c.lineWidth = tsm * (4 + 2 * ck);
    c.beginPath(); c.ellipse(fx, fy, (26 + 60 * rec) * size, (12 + 24 * rec) * size, 0, 0, TAU); c.stroke();
    c.strokeStyle = rgba(wi.edge, .6 * (1 - rec)); c.lineWidth = tsm * (2.5 + 1.5 * ck);
    for (let i = 0; i < 5; i++) {
      const an = a.angle + (i - 2) * half * .42;
      const r0 = len * (.34 + .12 * rec), r1 = r0 + 16 + 14 * rec + 8 * ck;
      line(c, Math.cos(an) * r0, Math.sin(an) * r0, Math.cos(an) * r1, Math.sin(an) * r1);
    }
    c.restore();
  }
  }

  function drawAxeAttack(c, o) {
    const geo = axeAttackGeometry(o);
    drawAxeSlash(c, o, geo.R, geo.spread, geo.alpha);
    drawAxeEmbers(c, o, geo.R, geo.spread, geo.alpha);
    drawAxeSlam(c, o);
  }

  function drawBjornAttack(c, o) {
    const { a, ck, big, bright, wi, tsm, hw, len, half, x0, y0, wind, rec, struck, cg, hitCol, mkEdge, mkGlow, wid, outlineA } = o;
    // Björn: a fast red-white jab with a short punch smear and a sharp impact cross.
    const dir = a.type === 1 ? -1 : 1;
    const R = len * .92;
    const start = a.angle - dir * half * .9;
    const cur = start + dir * half * 1.8 * (struck ? 1 : wind);
    const alpha = clamp((struck ? 1 - rec * .92 : .35 + .65 * wind) * bright, 0, 1);
    const lo = Math.min(start, cur), hi = Math.max(start, cur);
    const fx2 = Math.cos(cur) * R, fy2 = Math.sin(cur) * R;
    // red punch smear from the shoulder to the knuckles
    c.save();
    c.globalCompositeOperation = 'lighter';
    const sg = c.createLinearGradient(Math.cos(cur) * R * .35, Math.sin(cur) * R * .35, fx2, fy2);
    sg.addColorStop(0, rgba(wi.glow, 0));
    sg.addColorStop(1, rgba(wi.glow, .6 * alpha));
    c.strokeStyle = sg; c.lineWidth = tsm * (8 + 9 * ck);
    line(c, Math.cos(cur) * R * .35, Math.sin(cur) * R * .35, fx2, fy2);
    c.strokeStyle = rgba(wi.smear, .42 * alpha); c.lineWidth = tsm * (15 + 13 * ck);
    c.beginPath(); c.arc(0, 0, R, lo, hi, false); c.stroke();
    c.restore();
    c.strokeStyle = rgba(wi.edge, .9 * alpha); c.lineWidth = tsm * (4.5 + 4 * ck);
    c.beginPath(); c.arc(0, 0, R, lo, hi, false); c.stroke();
    c.strokeStyle = rgba(wi.core, .98 * alpha); c.lineWidth = tsm * (2 + 1.8 * ck);
    c.beginPath(); c.arc(0, 0, R, lo, hi, false); c.stroke();
    // knuckle glint and short red-white impact cross at the fist
    star4(c, fx2, fy2, (7 + 9 * ck) * (struck ? 1 - rec * .85 : wind), .3, wi.core, alpha * .95);
    if (struck && rec < 1) {
      const k = 1 - rec;
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba(wi.glow, k * .85); c.lineWidth = tsm * (2.6 + 2 * ck);
      c.beginPath(); c.arc(fx2, fy2, (8 + 20 * rec) * (1 + .3 * ck), 0, TAU); c.stroke();
      c.strokeStyle = rgba(wi.core, k * .9); c.lineWidth = tsm * (2 + 1.5 * ck);
      const rr = 16 + 22 * rec + 10 * ck;
      for (let i = 0; i < 4; i++) {
        const an = a.angle + i * Math.PI / 2 + .35 * dir;
        line(c, fx2 + Math.cos(an) * rr * .45, fy2 + Math.sin(an) * rr * .45, fx2 + Math.cos(an) * rr, fy2 + Math.sin(an) * rr);
      }
      c.restore();
      if (cg >= 2) {
        c.strokeStyle = rgba(wi.edge, k * .8); c.lineWidth = tsm * (2);
        c.beginPath(); c.ellipse(fx2, fy2, 12 + 26 * rec, 8 + 16 * rec, 0, 0, TAU); c.stroke();
      }
    }
  }

  function chargedWeights(cg, a) {
    const heavy = cg >= 2;
    const line = a.shape === 'line';
    return {
      heavy, line,
      glowA: heavy ? .55 : .45,
      glowW: heavy ? 8 : 5,
      edgeA: heavy ? .85 : .8,
      edgeW: heavy ? 3.2 : 2.2,
      glowLine: line ? .4 : 1,
      widthLine: line ? .55 : 1,
      thickLine: line ? .6 : 1
    };
  }

  function strokeAttackShape(c, a, half, len, hw) {
    if (a.shape === 'line') {
      c.save(); c.rotate(a.angle); c.strokeRect(0, -hw, len, hw * 2); c.restore();
    } else {
      sectorPath(c, a.angle, half, len);
      c.stroke();
    }
  }

  function drawChargedRelease(c, o) {
    const { a, wi, tsm, hw, len, half, rec, struck, cg, hitCol, mkEdge } = o;
    if (cg <= 0 || !struck || rec >= .7) return;
    const w = chargedWeights(cg, a);
    const ra = (1 - rec / .7) * (w.heavy ? .95 : .55);
    const edge = w.heavy ? (hitCol || '#ffffff') : mkEdge;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba(wi.glow, ra * w.glowA * w.glowLine);
    c.lineWidth = tsm * (w.glowW * w.widthLine);
    strokeAttackShape(c, a, half, len, hw);
    c.restore();
    c.strokeStyle = rgba(edge, ra * w.edgeA * w.glowLine); c.lineWidth = tsm * (w.edgeW * w.thickLine);
    strokeAttackShape(c, a, half, len, hw);
  }

  function attackGeometry(a) {
    const len = a.range || 0, half = Math.min(Math.PI, a.arc || 0), hw = (a.width || 0) * .5;
    if (len <= 0 || (a.shape === 'line' ? hw <= 0 : half <= 0)) return null;
    return { len, half, hw };
  }

  function attackSetup(p, a) {
    const geom = attackGeometry(a);
    if (!geom) return null;
    const cg = a.charge || 0;
    const ck = attackChargeFactor(a);
    const style = attackStyle(p);
    const wind = clamp(a.t / Math.max(.001, a.hitAt), 0, 1);
    const rec = clamp(Math.max(0, a.t - a.hitAt) / Math.max(.001, a.dur - a.hitAt), 0, 1);
    const struck = a.t >= a.hitAt;
    const outlineA = clamp((struck ? .78 - .45 * rec : .24 + .44 * wind) * (1 + .18 * ck), 0, 1);
    return {
      a, cg, ck, big: 1 + .65 * ck, bright: .82 + .55 * ck,
      wi: style.wi, tsm: style.tsm, hitCol: style.hitCol, mkGlow: style.mkGlow, mkEdge: style.mkEdge, wid: style.wid,
      wind, rec, struck, len: geom.len, half: geom.half, hw: geom.hw, outlineA,
      x0: Math.cos(a.angle), y0: Math.sin(a.angle)
    };
  }

  function drawPlayerAttack(c, p) {
    const a = p.attack;
    if (!a || a.dur <= 0) return;
    const o = attackSetup(p, a);
    if (!o) return;
    c.save();
    // Attack arc and aim outline sit on the floor at the feet, matching the sprite base.
    c.translate(p.x, p.y);
    c.scale(1, GYS);
    c.lineCap = 'round'; c.lineJoin = 'round';
    drawAttackOutline(c, a, o);
    if (o.wid === 'spear') drawSpearAttack(c, o);
    else if (o.wid === 'sword') drawSwordAttack(c, o);
    else if (o.wid === 'axe') drawAxeAttack(c, o);
    else drawBjornAttack(c, o);
    drawChargedRelease(c, o);
    c.restore();
  }

  /* ---- model charge state: the sprite keeps its normal stance and its
     normal idle/run animation while charging. Charge shows as a brighter
     colour tint and outer glow on the sprite itself, in the class weapon's
     colours, growing clearly stronger as the charge builds. A ready charge
     pulses; in the last 2 seconds before it fades the sprite flashes hard
     between white-hot and dim as a warning. The charge bar and all ground
     tells stay unchanged. ---- */
  const CHARGE_WEAPON = {
    sword:   { col: '#cfe4f7', hot: '#ffffff', edge: '#8fc6ef', glow: '#6aa8e0' },
    axe:     { col: '#ff7a33', hot: '#fff0c8', edge: '#ffb066', glow: '#ff5f1e' },
    spear:   { col: '#ffd76a', hot: '#fffbe0', edge: '#ffe9a6', glow: '#ffc94a' },
    unarmed: { col: '#ff6a5a', hot: '#fff0e8', edge: '#ff9182', glow: '#ff3b30' }
  };
  function chargePaletteFor(wid) {
    const weaponPal = CHARGE_WEAPON[wid] || CHARGE_WEAPON.sword;
    const tint = tuneAuto('charge.tintColor', '');
    const pal = tint ? {
      col: tint, hot: mixHex(tint, '#ffffff', .62), edge: mixHex(tint, '#ffffff', .38), glow: tint
    } : weaponPal;
    return { pal, weaponPal };
  }

  function chargeWindowConfig() {
    const win = Math.max(.1, tuneNum('charge.fullWindow', (IB.Core && IB.Core.CHARGE_READY_WINDOW) || 4));
    const warnAt = Math.max(0, Math.min(win, tuneNum('charge.flashStart', (IB.Core && IB.Core.CHARGE_WARN_TIME) || 2)));
    return { win, warnAt };
  }

  function chargeWarningFlash(warn, t) {
    // Reduced motion keeps a steady warning instead of the 5 Hz on/off flash.
    if (reducedMotion()) return warn;
    // 2.5 flashes a second (5 Hz on/off) through the warning window.
    return warn && (Math.floor((t || 0) * 10) % 2 === 0);
  }

  function chargeWarningState(p, ready, win, warnAt, t) {
    const readyT = ready ? clamp(Number(p.chargeReadyT) || 0, 0, win) : 0;
    const remaining = ready ? Math.max(0, win - readyT) : 0;
    const warn = ready && warnAt > 0 && remaining <= warnAt;
    const flash = chargeWarningFlash(warn, t);
    const pulse = ready && !reducedMotion() ? .5 + .5 * Math.sin((t || 0) * 8) : 0;
    return { readyT, remaining, warn, flash, pulse };
  }

  function chargeReadyFlashFor(p, ready, t) {
    // Ready moment: one short bright pulse on the sprite itself, in the
    // weapon colour. The age comes from the once-per-charge marker set when
    // the ready window opens; charge.readyFlash 0 turns it off live.
    const flashMs = Math.max(0, tuneNum('charge.readyFlashMs', 220));
    const flashS = Math.max(0, tuneNum('charge.readyFlash', 1));
    if (reducedMotion()) return 0;
    const flashAt = p.chargeReadyFlashAt;
    const flashAge = ready && typeof flashAt === 'number' && flashAt >= 0 ? (t || 0) - flashAt : -1;
    return flashAge >= 0 && IB.Core && typeof IB.Core.chargeReadyFlashAlpha === 'function'
      ? IB.Core.chargeReadyFlashAlpha(flashAge, flashMs, flashS) : 0;
  }

  function chargeBaseFor(p) {
    const wid = (p.weapon && p.weapon.id) || 'sword';
    const cfg = (IB.CHARGE_CFG && IB.CHARGE_CFG[wid]) || { full: .74 };
    const full = Math.max(.04, (cfg.full || .74) * tuneNum('charge.time', 1));
    return { wid, full };
  }

  function chargeStateFor(p, t) {
    if (!p || !p.charging || p.dead) return null;
    const base = chargeBaseFor(p);
    const k = clamp((p.chargeT || 0) / Math.max(.01, base.full), 0, 1);
    const ready = k >= .999;
    const colors = chargePaletteFor(base.wid);
    const winCfg = chargeWindowConfig();
    const st = chargeWarningState(p, ready, winCfg.win, winCfg.warnAt, t);
    const readyFlash = chargeReadyFlashFor(p, ready, t);
    return {
      wid: base.wid, k: k, ready: ready, pal: colors.pal, weaponCol: colors.weaponPal.col,
      pulse: st.pulse, readyT: st.readyT, remaining: st.remaining, warn: st.warn, flash: st.flash, readyFlash: readyFlash
    };
  }

  /* Block guard: a round shield raised in front, plus a pale steel arc on the
     ground that shows the guarded front. The arc and shield pop up when the
     block starts and flash brighter when a hit is blocked. */
  /* Block guard: no shield asset. A clear ring with a bright front arc sits
     under the fighter in the weapon colour, with a dark backing so every
     arena floor keeps it readable. It pops on block start and flashes on a
     blocked hit. */
  // Floor-plane azimuth of the guard. aimAngle is a floor angle; older
  // player-like objects without it fall back to converting their screen dir.
  function blockAim(p) {
    if (typeof p.aimAngle === 'number' && isFinite(p.aimAngle)) return p.aimAngle;
    const ax = p.aimX == null ? 1 : p.aimX;
    const ay = p.aimY == null ? 0 : p.aimY;
    return Math.atan2(ay / GYS, ax);
  }
  function blockRingPalette(p) {
    const wid = (p.weapon && p.weapon.id) || 'sword';
    const base = CHARGE_WEAPON[wid] || CHARGE_WEAPON.sword;
    const custom = tuneAuto('markers.blockColor', '');
    if (!custom) return base;
    return { col: custom, hot: mixHex(custom, '#ffffff', .6), edge: mixHex(custom, '#ffffff', .38), glow: custom };
  }
  function blockArcGeometry(p) {
    const calm = reducedMotion();
    const raise = calm ? 1 : easeOut(clamp((p.blockT || 0) / .14, 0, 1));
    const hit = clamp((p.blockHitT || 0) / .3, 0, 1);
    return { calm, hit, raise, R: 47 + 10 * raise + (calm ? 0 : 5 * hit) };
  }
  function drawBlockCue(c, R, aim) {
    // Non-colour guard cue: a dashed inner ring and a bone-white chevron at the
    // guarded front, so the ring does not rely on the weapon colour alone.
    c.save();
    if (typeof c.setLineDash === 'function') c.setLineDash([6, 6]);
    c.strokeStyle = 'rgba(255,244,218,.92)'; c.lineWidth = 2.2;
    c.beginPath(); c.arc(0, 0, R - 7.5, 0, TAU); c.stroke();
    c.restore();
    const ax = Math.cos(aim), ay = Math.sin(aim);
    const bx = ax * (R + 3), by = ay * (R + 3);
    const tx = ax * (R + 15), ty = ay * (R + 15);
    const px = -ay * 9, py = ax * 9;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(5,5,5,.9)'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(bx + px, by + py); c.lineTo(tx, ty); c.lineTo(bx - px, by - py); c.stroke();
    c.strokeStyle = '#fff4da'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(bx + px, by + py); c.lineTo(tx, ty); c.lineTo(bx - px, by - py); c.stroke();
  }
  function drawPlayerBlockArc(c, p, t) {
    if (!p || !p.blocking || p.dead) return;
    const aim = blockAim(p);
    const geo = blockArcGeometry(p);
    const R = geo.R, hit = geo.hit, calm = geo.calm, raise = geo.raise;
    const half = 1.05;
    const pal = blockRingPalette(p);
    c.save();
    c.translate(p.x, p.y);
    c.scale(1, GYS);
    c.lineCap = 'round';
    // Dark backing ring keeps the weapon-colour ring readable on bright floors.
    // A5: backing alpha cut to 0.35 (+ a small hit lift) and width halved.
    c.strokeStyle = `rgba(3,5,7,${GUARD_BACKING_ALPHA + .05 * hit})`; c.lineWidth = (12 + 3 * hit) * GUARD_BACKING_WIDTH_SCALE;
    c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
    const mc = softMarkerCtx(c, MARKER_ALPHA_SCALE, MARKER_WIDTH_SCALE, MARKER_MIN_WIDTH);
    // Soft additive glow band in the weapon glow colour.
    mc.save();
    mc.globalCompositeOperation = 'lighter';
    mc.strokeStyle = rgba(pal.glow, .24 + .14 * hit); mc.lineWidth = 17 + 5 * hit;
    mc.beginPath(); mc.arc(0, 0, R, 0, TAU); mc.stroke();
    mc.restore();
    // Full weapon-colour ring at the feet, clearer as the guard raises.
    mc.strokeStyle = rgba(pal.col, .95); mc.lineWidth = 6 + 2 * raise + 2 * hit;
    mc.beginPath(); mc.arc(0, 0, R, 0, TAU); mc.stroke();
    // Bright edge just outside the ring, plus a stronger guarded-front arc.
    mc.strokeStyle = rgba(pal.edge, .82 + .18 * hit); mc.lineWidth = 2.2 + 1.2 * raise + 1.2 * hit;
    mc.beginPath(); mc.arc(0, 0, R + 5.2, 0, TAU); mc.stroke();
    mc.strokeStyle = rgba(pal.hot, .92); mc.lineWidth = 3.4 + 2 * raise + 2.5 * hit;
    mc.beginPath(); mc.arc(0, 0, R, aim - half, aim + half, false); mc.stroke();
    // Front marker notches at both ends of the guarded arc.
    for (const s of [-1, 1]) {
      const a = aim + s * half;
      mc.strokeStyle = rgba(pal.hot, .95); mc.lineWidth = 3;
      line(mc, Math.cos(a) * (R - 7), Math.sin(a) * (R - 7), Math.cos(a) * (R + 11), Math.sin(a) * (R + 11));
    }
    drawBlockCue(mc, R, aim);
    if (hit > .05 && !calm) {
      mc.strokeStyle = `rgba(255,246,220,${hit * .9})`; mc.lineWidth = 2.5 + 3.5 * hit;
      mc.beginPath(); mc.arc(0, 0, R + 5, 0, TAU); mc.stroke();
    }
    c.restore();
  }

  function drawPlayerShadow(c, p) {
    // soft contact shadow, darkest right under the boots (dev-tunable opacity/size)
    const shOp = tuneNum('markers.shadowOpacity', 1), shR = 44 * tuneNum('markers.shadowSize', 1);
    c.save();
    c.scale(1, .35);
    const sg = c.createRadialGradient(0, 8 * tuneNum('markers.shadowSize', 1), 4 * tuneNum('markers.shadowSize', 1), 0, 8 * tuneNum('markers.shadowSize', 1), shR);
    sg.addColorStop(0, `rgba(0,0,0,${clamp(.72 * shOp, 0, 1)})`); sg.addColorStop(.52, `rgba(0,0,0,${clamp(.42 * shOp, 0, 1)})`); sg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sg; c.beginPath(); c.arc(0, 8 * tuneNum('markers.shadowSize', 1), shR, 0, TAU); c.fill();
    c.restore();
    if (p.dashT > 0) ell(c, 0, 4, 46, 14, 'rgba(190,205,190,.1)');
  }

  function applyPlayerStateAlpha(c, p, t, sprOn) {
    if (p.dead) {
      const k = clamp(p.deathT * 2.4, 0, 1);
      // sprite sheets play their own death animation, so only the vector body is tipped over
      if (!sprOn) { c.translate(0, -14); c.rotate(-k * 1.38 * (p.faceX || 1)); }
      c.globalAlpha = clamp(1.2 - p.deathT * .3, 0, 1);
    }
    if (p.hurtInvuln > 0 && !p.dead && Math.floor(t * 22) % 2 === 0) c.globalAlpha *= .45;
    if (p.dashT > 0) c.globalAlpha *= .82;
  }

  function applyVectorPose(c, p) {
    const moving = p.moving && !p.attack;
    const step = moving ? Math.abs(Math.sin(p.walkT * 10)) * 3 : 0;
    const bob = p.attack ? Math.sin(clamp(p.attack.t / p.attack.dur, 0, 1) * Math.PI) * 2 : Math.sin(p.walkT * 10) * (p.moving ? 1.8 : .55);
    c.translate(0, -step + bob * .3);
    const pal = p.palette || DEFAULT_PAL;
    const face = p.faceX || 1;
    // same 8-way facing rule as the sprite path (see js/sprites.js)
    const fa = p.faceAng == null ? (face < 0 ? Math.PI : 0) : p.faceAng;
    const fdx = Math.cos(fa), fdy = Math.sin(fa), turn = 1 - Math.abs(fdx);
    const down = Math.max(0, fdy), up = Math.max(0, -fdy);
    const wid = 1 + .26 * turn * down - .09 * turn * up;
    const hgt = 1 + .09 * turn * down - .12 * turn * up;
    const lean = -0.09 * Math.abs(fdx) * Math.abs(fdy);
    c.transform(wid, 0, lean, hgt, 0, 0);
    return { pal, face };
  }

  function drawVectorBody(c, p, t, pose, pal, face) {
    // a swinging axe or sword passes behind the body on the far side
    if (!p.dead && pose.behind) drawHeldWeapon(c, pose, p);
    c.save(); c.scale(face, 1); drawVikingBody(c, p); c.restore();
    if (p.dead) return;
    const sx = face * 12, sy = -75;
    drawWeaponArm(c, sx, sy, pose.hx, pose.hy, pal);
    // fur tuft over the shoulder joint
    c.fillStyle = pal.fur; c.strokeStyle = '#070707'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(sx, sy - 1, 9.5, 7.2, -.35 * face, 0, TAU); c.fill(); c.stroke();
    if (!pose.behind) drawHeldWeapon(c, pose, p);
    drawGripHand(c, pose.hx, pose.hy);
  }

  function vectorChargeLevels(chg, gSt, flashS) {
    let a, halo, rad;
    if (chg.warn) {
      const fk = clamp(flashS, 0, 2);
      a = chg.flash ? Math.min(1, fk) : .06; halo = chg.flash ? Math.min(1, .85 * fk) : .02;
      rad = (chg.flash ? 58 : 40) * Math.max(.2, gSt);
    } else if (chg.ready) {
      const pu = chg.pulse || 0; a = .55 + .10 * pu; halo = .18 + .10 * pu; rad = 46 + 8 * pu;
    } else {
      const k = chg.k || 0; a = .14 + .34 * k; halo = .03 + .13 * k * k; rad = 38 + 18 * k;
    }
    return { a, halo, rad };
  }

  function drawVectorChargeOrb(c, chg, col, hot, glow, gOp, gSt, rad, orb) {
    if (orb <= 0) return;
    const rr = rad * orb * Math.max(.15, gSt);
    const oa = clamp((chg.warn ? (chg.flash ? .9 : .05) : (chg.ready ? .55 + .1 * (chg.pulse || 0) : .2 + .35 * (chg.k || 0))) * gOp, 0, 1);
    const hg = c.createRadialGradient(0, -68, 4, 0, -68, rr);
    hg.addColorStop(0, rgba(hot, oa * .9));
    hg.addColorStop(.45, rgba(glow, oa * .55));
    hg.addColorStop(1, rgba(glow, 0));
    c.fillStyle = hg; c.beginPath(); c.ellipse(0, -68, rr, rr * .9, 0, 0, TAU); c.fill();
  }

  function drawVectorChargeWash(c, p, chg) {
    if (!chg || p.dead) return;
    const pal = chg.pal || {};
    const col = pal.col || '#ffffff', hot = pal.hot || '#ffffff', glow = pal.glow || col;
    const gOp = tuneNum('charge.glowOpacity', 1), gSt = tuneNum('charge.glowStrength', 1);
    const edge = tuneNum('charge.edgeBrightness', 1), flashS = tuneNum('charge.flashStrength', 1);
    const orb = tuneNum('charge.orbSize', 0);
    const lv = vectorChargeLevels(chg, gSt, flashS);
    c.save(); c.globalCompositeOperation = 'lighter';
    drawVectorChargeOrb(c, chg, col, hot, glow, gOp, gSt, lv.rad, orb);
    ell(c, 0, -68, 40, 58, rgba(col, clamp(lv.a * gOp, 0, 1)));
    ell(c, 0, -68, 20, 31, rgba(hot, clamp(lv.a * lv.halo * edge, 0, 1)));
    c.restore();
    // Ready flash (vector fallback): brighten the same torso silhouette in
    // the weapon colour and white-hot core. No ground circle and no orb.
    const rf = Math.max(0, chg.readyFlash || 0);
    if (rf <= 0) return;
    const fl = Math.min(1, rf);
    c.save(); c.globalCompositeOperation = 'lighter';
    ell(c, 0, -68, 44, 60, rgba(col, fl * .5));
    ell(c, 0, -68, 30, 44, rgba(hot, Math.min(1, fl * .72)));
    c.restore();
  }

  function drawPlayerVector(c, p, t, chg) {
    const vp = applyVectorPose(c, p);
    const pose = weaponPose(p, t);
    drawVectorBody(c, p, t, pose, vp.pal, vp.face);
    drawVectorChargeWash(c, p, chg);
  }

  function drawPlayerLabel(c, p, opts) {
    if (!opts || !opts.showLabel || p.dead || !p.name) return;
    const label = p.isLocal ? p.name + '  ◆' : p.name;
    c.save();
    c.translate(p.x, p.y - 162);
    c.font = '400 24px ' + PIXEL_FONT;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(4,5,5,.9)'; c.lineWidth = 5;
    c.strokeText(label, 0, 0);
    c.fillStyle = p.color || '#eadcc0'; c.fillText(label, 0, 0);
    // small pennant under the name
    c.strokeStyle = p.color || '#eadcc0'; c.lineWidth = 2.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-18, 10); c.lineTo(18, 10); c.stroke();
    c.restore();
  }

  function drawChargeReadyMark(c, p, chg) {
    // Non-colour ready cue above the fighter: two bone chevrons at full charge,
    // a hollow diamond while the warning window is closing. Shape, not hue,
    // tells the player the charged strike is ready or about to fade.
    if (!p || !chg || !chg.ready || p.dead) return;
    c.save();
    c.translate(p.x, p.y - 180);
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (chg.warn) {
      c.fillStyle = '#fff4da'; c.strokeStyle = '#050505'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(0, -11); c.lineTo(11, 0); c.lineTo(0, 11); c.lineTo(-11, 0); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#1b1208'; c.beginPath(); c.arc(0, 0, 3.2, 0, TAU); c.fill();
    } else {
      for (let i = 0; i < 2; i++) {
        const y = 3 + i * 8;
        c.strokeStyle = '#050505'; c.lineWidth = 5.5;
        c.beginPath(); c.moveTo(-11, y); c.lineTo(0, y - 8); c.lineTo(11, y); c.stroke();
        c.strokeStyle = '#fff4da'; c.lineWidth = 2.6;
        c.beginPath(); c.moveTo(-11, y); c.lineTo(0, y - 8); c.lineTo(11, y); c.stroke();
      }
    }
    c.restore();
  }

  function drawPlayerReadyCue(c, p, chg) {
    if (!chg || !chg.ready) return;
    drawChargeReadyMark(c, p, chg);
  }

  function drawPlayer(c, p, t, opts) {
    // the weapon's hit area and strike trail lie on the battlefield plane under the fighter
    if (p.attack && !p.dead) drawPlayerAttack(c, p);
    if (p.blocking && !p.dead && !p.attack) drawPlayerBlockArc(c, p, t);
    c.save();
    c.translate(p.x, p.y);
    drawPlayerShadow(c, p);
    const sprOn = !!(IB.Sprites && IB.Sprites.playerReady(p));
    applyPlayerStateAlpha(c, p, t, sprOn);
    const chg = chargeStateFor(p, t);
    if (!(IB.Sprites && IB.Sprites.drawPlayer(c, p, t, chg))) drawPlayerVector(c, p, t, chg);
    c.restore();
    drawPlayerLabel(c, p, opts);
    drawPlayerReadyCue(c, p, chg);
  }

  function drawGhost(c, g) {
    const a = clamp(g.life / g.maxLife, 0, 1) * .32;
    c.save(); c.translate(g.x, g.y);
    c.globalAlpha = a;
    c.fillStyle = '#e8dcc0';
    c.beginPath(); c.moveTo(-24, -4); c.lineTo(-28, -72); c.lineTo(-45, -86); c.lineTo(-28, -102); c.lineTo(-12, -136);
    c.lineTo(2, -122); c.lineTo(22, -140); c.lineTo(26, -104); c.lineTo(42, -86); c.lineTo(28, -68); c.lineTo(22, -4); c.closePath(); c.fill();
    c.restore();
  }

  /* ============================================================
     BOSS 1 — SKARN THE BONECRUSHER
     ============================================================ */
  function skarnSlamCastAngle(t) {
    if (t < .92) return lerp(-1.02, -2.46, easeInOut(clamp(t / .88, 0, 1)));
    return lerp(-2.46, .8, easeOut(clamp((t - .92) / .14, 0, 1)));
  }
  function skarnRocksCastAngle(t) {
    if (t < .3) return lerp(-1.02, -1.95, easeOut(t / .3));
    if (t < 1.0) return -1.95 + Math.sin(t * 9) * .04;
    return lerp(-1.95, -1.15, clamp((t - 1.0) / .3, 0, 1));
  }
  function skarnCastHammerAngle(act, t) {
    if (act === 'slam') return skarnSlamCastAngle(t);
    if (act === 'charge') return lerp(-1.02, -.12, clamp(t / .45, 0, 1));
    if (act === 'rocks') return skarnRocksCastAngle(t);
    if (act === 'rage') return lerp(-1.02, -2.35, Math.sin(clamp(t / 1.2, 0, 1) * Math.PI));
    return null;
  }
  function skarnRecoverHammerAngle(b, act) {
    if (act === 'slam') return lerp(-1.02, .8, clamp(b.timer / Math.max(.01, b.recover), 0, 1));
    if (act === 'charge') return lerp(-1.02, -.15, clamp(b.timer / .5, 0, 1));
    if (act === 'rocks') return lerp(-1.02, -1.55, clamp(b.timer / Math.max(.01, b.recover), 0, 1));
    return null;
  }
  function skarnHammerAngle(b) {
    const s = b.state, act = b.act, t = b.castT || 0;
    if (s === 'cast') {
      const angle = skarnCastHammerAngle(act, t);
      if (angle !== null) return angle;
    }
    if (s === 'recover') {
      const angle = skarnRecoverHammerAngle(b, act);
      if (angle !== null) return angle;
    }
    if (s === 'dash') return .22;
    return -1.02 + Math.sin(clockT * 2.1) * .055;
  }

  function drawSkarnArm(c, col) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    // heavy arm, shaded: dark underside, lit outer swell and a bulging bicep
    c.strokeStyle = '#050505'; c.lineWidth = 32; c.beginPath(); c.moveTo(-46, -128); c.quadraticCurveTo(-66, -106, -61, -74); c.stroke();
    c.strokeStyle = col; c.lineWidth = 23; c.beginPath(); c.moveTo(-46, -128); c.quadraticCurveTo(-66, -106, -61, -74); c.stroke();
    c.strokeStyle = 'rgba(10,16,12,.42)'; c.lineWidth = 8; c.beginPath(); c.moveTo(-39, -124); c.quadraticCurveTo(-55, -106, -51, -82); c.stroke();
    c.strokeStyle = 'rgba(206,226,196,.3)'; c.lineWidth = 5; c.beginPath(); c.moveTo(-53, -124); c.quadraticCurveTo(-67, -104, -66.4, -88); c.stroke();
    c.fillStyle = tone(col, .14); c.beginPath(); c.ellipse(-55, -116, 8.4, 11.6, -.45, 0, TAU); c.fill();
    c.fillStyle = 'rgba(10,16,12,.3)'; c.beginPath(); c.ellipse(-51.4, -108, 3.8, 6.8, -.45, 0, TAU); c.fill();
    // fur cuff above the bracer
    c.strokeStyle = '#050505'; c.lineWidth = 10; c.beginPath(); c.moveTo(-75, -97); c.quadraticCurveTo(-64, -94, -51, -98); c.stroke();
    c.strokeStyle = '#5d4f3f'; c.lineWidth = 6; c.beginPath(); c.moveTo(-75, -97); c.quadraticCurveTo(-64, -94, -51, -98); c.stroke();
    c.lineWidth = 2.2; c.strokeStyle = '#0a0a0a';
    for (let i = 0; i < 5; i++) line(c, -72 + i * 4.6, -101, -70 + i * 4.6, -92);
    c.strokeStyle = '#9a8668'; c.lineWidth = 1.8;
    for (let i = 0; i < 4; i++) line(c, -70 + i * 4.8, -98.6, -69 + i * 4.8, -93.6);
    // iron bracer: plate with a bevel, bronze band, rivets and bone spikes
    c.fillStyle = steel(c, -76, -94, -46, -68, true); c.strokeStyle = '#070707'; c.lineWidth = 3.5;
    c.beginPath(); c.moveTo(-76, -90); c.lineTo(-48, -94); c.lineTo(-46, -70); c.lineTo(-76, -68); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(238,244,246,.28)'; c.beginPath(); c.moveTo(-73.4, -87.4); c.lineTo(-50.6, -90.8); c.lineTo(-50.2, -86.8); c.lineTo(-73, -83.6); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.moveTo(-74.4, -74.6); c.lineTo(-48, -77); c.lineTo(-48.4, -72); c.lineTo(-74.6, -69.6); c.closePath(); c.fill();
    c.fillStyle = lgrad(c, -76, -86, -46, -78, '#a06c3e', .35, -.4); c.fillRect(-74.6, -83, 28, 5.6);
    c.strokeStyle = 'rgba(255,228,184,.4)'; c.lineWidth = 1.1; line(c, -73.4, -81.4, -47.8, -81);
    for (const rv of [[-72, -88.4], [-52.4, -90.6], [-72.4, -70.4], [-51, -72.6]]) rivet(c, rv[0], rv[1], 1.5, '#cbb990');
    for (const sx of [-74, -56]) {
      c.fillStyle = lgrad(c, sx - 6, -74, sx, -56, '#cbb990', .32, -.36); c.strokeStyle = '#070707'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(sx, -72); c.lineTo(sx - 6, -58); c.lineTo(sx - 1, -74); c.closePath(); c.fill(); c.stroke();
    }
    // knuckles and fist
    ell(c, -60, -68, 16, 15, rgrad(c, -64, -73, 2, 20, col, .22, -.32), '#070707', 3.6, -.2);
    c.strokeStyle = 'rgba(20,25,20,.5)'; c.lineWidth = 2.4; line(c, -66, -71, -55, -69); line(c, -64, -63, -52, -62);
    c.strokeStyle = 'rgba(206,226,196,.24)'; c.lineWidth = 2; line(c, -71.4, -73.4, -67, -75.4);
    // dark claw nails
    c.fillStyle = '#1c1a16';
    for (const n of [[-46.4, -67.4], [-47.4, -62.6], [-50.4, -58.8]]) { c.beginPath(); c.ellipse(n[0], n[1], 2.6, 1.7, .5, 0, TAU); c.fill(); }
  }

  function drawSkarnLeg(c, x, swing) {
    c.save(); c.translate(x, 0);
    c.translate(swing, 0);
    c.lineJoin = 'round'; c.lineCap = 'round';
    // fur boot with a shaped toe and a heavy sole
    c.fillStyle = lgrad(c, -21, -48, 24, 4, '#362a21', .22, -.36); c.strokeStyle = '#070707'; c.lineWidth = 4.2;
    c.beginPath(); c.moveTo(-21, -48); c.lineTo(19, -48); c.lineTo(23, -13); c.lineTo(34, -5); c.lineTo(34, 4); c.lineTo(-23, 4); c.closePath(); c.fill(); c.stroke();
    // iron toe cap and stitched sole
    c.fillStyle = steel(c, 22, -13, 34, 4, true); c.strokeStyle = '#070707'; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(23, -13); c.lineTo(34, -5); c.lineTo(33.4, 2.2); c.lineTo(23.4, -3.4); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(236,244,248,.4)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(25, -10.4); c.lineTo(31.4, -5.6); c.stroke();
    c.fillStyle = '#0d0b09'; c.fillRect(-22.4, 1, 55.6, 4.2);
    c.strokeStyle = 'rgba(180,150,110,.3)'; c.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) line(c, -19 + i * 7.6, 2, -17 + i * 7.6, 4.4);
    // shaggy fur wrapped round the shin
    c.fillStyle = lgrad(c, 0, -36, 0, -10, '#5a4534', .2, -.36); c.strokeStyle = '#070707'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-22, -35); c.quadraticCurveTo(-12, -37, -2, -34); c.quadraticCurveTo(8, -37, 16, -34); c.quadraticCurveTo(22, -35, 23, -30); c.quadraticCurveTo(17, -26, 10, -27); c.quadraticCurveTo(2, -25, -6, -27.6); c.quadraticCurveTo(-14, -25.6, -22, -28); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(14,10,8,.6)'; c.lineWidth = 2;
    for (let i = 0; i < 7; i++) line(c, -18 + i * 5.6, -32.6, -16.4 + i * 5.6, -27.6);
    c.strokeStyle = 'rgba(170,146,112,.45)'; c.lineWidth = 1.6;
    for (let i = 0; i < 6; i++) line(c, -15 + i * 5.8, -34.4, -14 + i * 5.8, -30.6);
    // lacing strap with bronze buckles
    c.strokeStyle = '#0a0a0a'; c.lineWidth = 4.6; line(c, -21, -22, 22, -22);
    c.strokeStyle = '#4a3423'; c.lineWidth = 2.6; line(c, -21, -22, 22, -22);
    for (const bx of [-12, 0, 12]) { c.fillStyle = '#c9a35c'; c.strokeStyle = '#070707'; c.lineWidth = 1.4; c.beginPath(); c.rect(bx - 2.4, -24.4, 4.8, 4.8); c.fill(); c.stroke(); }
    // iron knee plate with a raised ridge, bronze trim and rivets
    c.fillStyle = steel(c, -18, -62, 19, -34, false); c.strokeStyle = '#070707'; c.lineWidth = 3.8;
    c.beginPath(); c.moveTo(-18, -50); c.lineTo(0, -62); c.lineTo(19, -50); c.lineTo(16, -34); c.lineTo(-15, -34); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(232,240,244,.3)'; c.beginPath(); c.moveTo(-13.4, -48); c.lineTo(0, -57.4); c.lineTo(3, -48.6); c.lineTo(-8.6, -42.4); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.32)'; c.beginPath(); c.moveTo(4, -58.6); c.lineTo(16, -49.4); c.lineTo(13.4, -37); c.lineTo(5, -41.4); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(12,14,16,.6)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0.6, -60.4); c.lineTo(0, -35.4); c.stroke();
    c.strokeStyle = 'rgba(228,238,242,.4)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-1.6, -58.4); c.lineTo(-2.2, -36.6); c.stroke();
    c.strokeStyle = '#24170f'; c.lineWidth = 5.6; c.beginPath(); c.moveTo(-16.4, -48); c.lineTo(0, -60); c.lineTo(17.6, -48); c.stroke();
    c.strokeStyle = lgrad(c, -18, -60, 18, -48, '#a06c3e', .4, -.35); c.lineWidth = 3; c.beginPath(); c.moveTo(-16.4, -48); c.lineTo(0, -60); c.lineTo(17.6, -48); c.stroke();
    for (const rv of [[-11.4, -42.6], [11, -42.6], [-1, -39.4]]) rivet(c, rv[0], rv[1], 1.5, '#cbb990');
    c.strokeStyle = 'rgba(240,246,248,.35)'; c.lineWidth = 1;
    line(c, -12, -50.4, -6.6, -54.6); line(c, 7.4, -50, 11.4, -46.6);
    // fur trim behind the knee
    c.strokeStyle = '#070707'; c.lineWidth = 9; c.beginPath(); c.moveTo(-19, -52); c.lineTo(-16, -39); c.stroke();
    c.strokeStyle = '#75644f'; c.lineWidth = 5.6; c.beginPath(); c.moveTo(-19, -52); c.lineTo(-16, -39); c.stroke();
    c.strokeStyle = 'rgba(200,178,140,.5)'; c.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) line(c, -21.4, -50.6 + i * 3.2, -17, -50 + i * 3.2);
    c.restore();
  }

  function drawSkarnHammer(c, ang) {
    c.save(); c.rotate(ang);
    c.lineCap = 'round'; c.lineJoin = 'round';
    // handle: dark outline, wood core, lit edge and grain
    c.strokeStyle = '#050505'; c.lineWidth = 18; line(c, -34, 0, 121, 0);
    c.strokeStyle = '#4e3422'; c.lineWidth = 11; line(c, -30, 0, 118, 0);
    c.strokeStyle = '#75512f'; c.lineWidth = 4; line(c, -28, -2.8, 112, -2.8);
    c.strokeStyle = 'rgba(206,156,96,.5)'; c.lineWidth = 1.4; line(c, -26, -4.4, 108, -4.4);
    c.strokeStyle = 'rgba(14,8,5,.42)'; c.lineWidth = 1.2;
    line(c, -22, 2.6, 60, 2.6); line(c, 30, 1.6, 114, 1.6); line(c, 8, -1, 86, -1);
    // leather grip wraps with a lit edge
    c.strokeStyle = '#20130c'; c.lineWidth = 3;
    for (let i = 0; i < 8; i++) { line(c, -14 + i * 8, -5, -8 + i * 8, 5); }
    c.strokeStyle = 'rgba(196,150,96,.38)'; c.lineWidth = 1.2;
    for (let i = 0; i < 8; i++) { line(c, -12 + i * 8, -4.2, -10 + i * 8, -2); }
    // iron butt cap with a carrying ring
    c.fillStyle = steel(c, -42, -8, -30, 8, true); c.strokeStyle = '#070707'; c.lineWidth = 3;
    c.beginPath(); c.rect(-42, -9, 12, 18); c.fill(); c.stroke();
    c.strokeStyle = '#070707'; c.lineWidth = 5; c.beginPath(); c.arc(-45, 0, 6, 0, TAU); c.stroke();
    c.strokeStyle = '#b98a4e'; c.lineWidth = 2.4; c.beginPath(); c.arc(-45, 0, 6, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(255,236,200,.5)'; c.lineWidth = 1; c.beginPath(); c.arc(-45, 0, 5, 3.5, 5.2); c.stroke();

    // massive rune-etched stone hammer head with chipped corners
    const hg = c.createLinearGradient(88, -50, 142, 46);
    hg.addColorStop(0, '#6a7278'); hg.addColorStop(.35, '#444b51'); hg.addColorStop(.72, '#2a3034'); hg.addColorStop(1, '#1f2428');
    c.fillStyle = hg; c.strokeStyle = '#050505'; c.lineWidth = 5;
    c.beginPath();
    c.moveTo(84, -44); c.lineTo(128, -50); c.lineTo(151, -31); c.lineTo(147, 26); c.lineTo(127, 49); c.lineTo(85, 42); c.closePath();
    c.fill(); c.stroke();
    // chipped corners showing raw stone
    c.fillStyle = '#8b9094';
    c.beginPath(); c.moveTo(128, -50); c.lineTo(139.4, -41); c.lineTo(129.4, -41.6); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(147, 26); c.lineTo(138.6, 38.4); c.lineTo(136.4, 27.6); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(84, -44); c.lineTo(95.4, -38); c.lineTo(86.6, -33.6); c.closePath(); c.fill();
    // hammered facets: lit top face, dark lower face and a soft core shadow
    c.fillStyle = 'rgba(226,234,238,.24)'; c.beginPath(); c.moveTo(91, -37); c.lineTo(126, -42); c.lineTo(145, -26); c.lineTo(136, -20); c.lineTo(100, -27); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.34)'; c.beginPath(); c.moveTo(107, -34); c.lineTo(130, -36); c.lineTo(140, -24); c.lineTo(136, 30); c.lineTo(112, 34); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.moveTo(93, 35); c.lineTo(125, 41); c.lineTo(142, 28); c.lineTo(138, 36); c.lineTo(127, 46); c.lineTo(92, 39); c.closePath(); c.fill();
    c.fillStyle = 'rgba(198,206,210,.2)'; c.beginPath(); c.moveTo(88, -20); c.lineTo(100, -27); c.lineTo(136, -20); c.lineTo(139, -12); c.lineTo(96, -12); c.closePath(); c.fill();
    // iron bands with 3D sheen and rivets
    c.strokeStyle = '#141618'; c.lineWidth = 8.6; line(c, 97, -45, 98, 43); line(c, 137, -46, 136, 44);
    c.strokeStyle = '#4c5359'; c.lineWidth = 4.4; line(c, 97, -45, 98, 43); line(c, 137, -46, 136, 44);
    c.strokeStyle = 'rgba(222,230,236,.45)'; c.lineWidth = 1.4; line(c, 95.4, -44, 96.4, 40); line(c, 135.4, -45, 134.4, 42);
    for (const rv of [[97, -34], [97, -12], [97.6, 12], [98, 32], [137, -34], [137, -12], [136.6, 12], [136.4, 32]]) rivet(c, rv[0], rv[1], 1.7, '#b07a46');
    c.strokeStyle = 'rgba(206,194,168,.4)'; c.lineWidth = 4.4; c.beginPath(); c.moveTo(91, -37); c.lineTo(126, -42); c.lineTo(145, -26); c.stroke();
    c.beginPath(); c.moveTo(93, 35); c.lineTo(125, 41); c.stroke();
    // stone cracks and pitting
    c.strokeStyle = 'rgba(8,9,10,.55)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(104, -36); c.lineTo(110, -30); c.lineTo(107, -24); c.stroke();
    c.beginPath(); c.moveTo(126, 12); c.lineTo(132, 20); c.lineTo(124, 28); c.stroke();
    c.beginPath(); c.moveTo(90, 20); c.lineTo(95, 26); c.stroke();
    c.fillStyle = 'rgba(220,228,232,.3)';
    for (const d of [[92, -8], [126, -28], [143, 10], [118, 36], [104, 14], [140, -32]]) { c.beginPath(); c.arc(d[0], d[1], 1.3, 0, TAU); c.fill(); }
    // glowing rune carved into the stone
    const cg = 0.7 + 0.3 * Math.sin(clockT * 8);
    c.save(); c.shadowColor = '#ff7a33'; c.shadowBlur = 16 * cg;
    c.strokeStyle = 'rgba(120,34,10,.9)'; c.lineWidth = 7;
    c.beginPath(); c.moveTo(119, -28); c.lineTo(119, 27); c.moveTo(119, -16); c.lineTo(130, -4); c.lineTo(119, 8); c.moveTo(119, -4); c.lineTo(108, 12); c.stroke();
    c.strokeStyle = rgba('#ff9a4a', .92); c.lineWidth = 4.2;
    c.beginPath(); c.moveTo(119, -28); c.lineTo(119, 27); c.moveTo(119, -16); c.lineTo(130, -4); c.lineTo(119, 8); c.moveTo(119, -4); c.lineTo(108, 12); c.stroke();
    c.restore();
    c.strokeStyle = 'rgba(255,224,170,.75)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(118.4, -24); c.lineTo(118.4, 22); c.stroke();
    c.restore();
  }

  function drawSkarnCloak(c) {
  // shaggy fur cloak hanging from the shoulders
  c.fillStyle = lgrad(c, -74, -140, 66, -30, '#35261d', .2, -.34); c.strokeStyle = '#050505'; c.lineWidth = 4;
  c.beginPath();
  c.moveTo(-60, -140); c.quadraticCurveTo(-82, -100, -72, -38); c.lineTo(-60, -50); c.lineTo(-52, -28); c.lineTo(-40, -44);
  c.lineTo(-28, -50); c.lineTo(38, -52); c.lineTo(53, -28); c.lineTo(58, -52); c.lineTo(70, -42); c.quadraticCurveTo(80, -94, 56, -140); c.closePath();
  c.fill(); c.stroke();
  // fur texture: dark grooves, base hairs and pale guard hairs
  c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 3;
  for (const l of [[-66, -110, -62, -52], [-52, -112, -47, -62], [58, -114, 55, -62], [66, -106, 63, -50]]) { line(c, l[0], l[1], l[2], l[3]); }
  c.strokeStyle = 'rgba(30,20,14,.55)'; c.lineWidth = 2.2;
  for (const l of [[-73, -96, -68, -58], [-60, -118, -56, -76], [-46, -108, -42, -66], [50, -104, 48, -76], [62, -112, 60, -72], [71, -92, 67, -54]]) { line(c, l[0], l[1], l[2], l[3]); }
  c.strokeStyle = 'rgba(126,98,70,.42)'; c.lineWidth = 2;
  for (const l of [[-76, -82, -74, -52], [-64, -128, -62, -92], [-37, -90, -35, -62], [42, -86, 42, -64], [66, -122, 66, -84], [75, -76, 73, -50]]) { line(c, l[0], l[1], l[2], l[3]); }

  // tassets / war skirt: layered leather plates with bevels, trim and bronze studs
  for (let i = 0; i < 5; i++) {
    const sx = -46 + i * 21;
    const base = i % 2 ? '#402b22' : '#33221c';
    c.fillStyle = lgrad(c, sx, -82, sx + 16, -27, base, .26, -.32); c.strokeStyle = '#050505'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(sx, -80); c.lineTo(sx + 19, -80); c.lineTo(sx + 17 + (i === 2 ? 5 : 0), -34 - (i % 2) * 5); c.lineTo(sx + 9, -27 - (i % 2) * 4); c.lineTo(sx + 1, -36 - (i % 2) * 5); c.closePath();
    c.fill(); c.stroke();
    // raised ridge, lit edge, top shadow and bronze trim
    c.strokeStyle = 'rgba(0,0,0,.36)'; c.lineWidth = 1.8; line(c, sx + 9.4, -78, sx + 9.4, -31 - (i % 2) * 4.4);
    c.strokeStyle = 'rgba(224,190,150,.24)'; c.lineWidth = 1.4; line(c, sx + 2.6, -77.4, sx + 2.6, -40);
    c.fillStyle = 'rgba(0,0,0,.24)'; c.fillRect(sx + .8, -74, 17.4, 4);
    c.strokeStyle = '#a06c3e'; c.lineWidth = 1.6; line(c, sx + 1.4, -72.2, sx + 17.6, -72.2);
    rivet(c, sx + 9, -45, 2.6, '#b07a46');
    rivet(c, sx + 5, -62, 1.5, '#b07a46');
  }


  }

  function drawSkarnTorso(c) {
  // torso armour: shaded cuirass with layered belly lames and polished facets
  c.fillStyle = steel(c, -52, -144, 52, -80, true); c.strokeStyle = '#050505'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(-50, -142); c.quadraticCurveTo(-64, -112, -42, -82); c.lineTo(42, -82); c.quadraticCurveTo(64, -112, 50, -142); c.closePath();
  c.fill(); c.stroke();
  // chest plates: lit left side, shaded right side
  c.fillStyle = 'rgba(224,234,238,.3)'; c.beginPath(); c.moveTo(-36, -136); c.quadraticCurveTo(-10, -128, 0, -112); c.lineTo(-8, -94); c.quadraticCurveTo(-34, -104, -42, -116); c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.moveTo(8, -138); c.lineTo(44, -138); c.quadraticCurveTo(52, -112, 38, -92); c.lineTo(8, -100); c.closePath(); c.fill();
  // central keel ridge
  c.strokeStyle = 'rgba(10,12,14,.6)'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(1, -140); c.lineTo(1, -84); c.stroke();
  c.strokeStyle = 'rgba(230,238,242,.38)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-1.4, -139); c.lineTo(-1.4, -86); c.stroke();
  // three overlapping belly lames
  for (let i = 0; i < 3; i++) {
    const y = -110 + i * 9;
    c.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.16)';
    c.beginPath(); c.moveTo(-43 - i * 1.6, y); c.quadraticCurveTo(0, y + 6, 43 + i * 1.6, y); c.lineTo(42 + i * 1.6, y + 8); c.quadraticCurveTo(0, y + 14, -42 - i * 1.6, y + 8); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(8,10,12,.55)'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-44 - i * 1.6, y + 8); c.quadraticCurveTo(0, y + 14, 44 + i * 1.6, y + 8); c.stroke();
    c.strokeStyle = 'rgba(226,236,240,.22)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-41 - i * 1.6, y + 1.4); c.quadraticCurveTo(0, y + 7.4, 41 + i * 1.6, y + 1.4); c.stroke();
    rivet(c, -36 - i * 1.6, y + 4, 1.5, '#b07a46'); rivet(c, 36 + i * 1.6, y + 4, 1.5, '#b07a46');
  }
  // bronze chest trim with a lit edge and rivets
  c.strokeStyle = '#24170f'; c.lineWidth = 6; c.beginPath(); c.moveTo(-44, -118); c.quadraticCurveTo(0, -100, 46, -120); c.stroke();
  c.strokeStyle = lgrad(c, -46, -122, 46, -100, '#a06c3e', .4, -.35); c.lineWidth = 3.4; c.beginPath(); c.moveTo(-44, -118); c.quadraticCurveTo(0, -100, 46, -120); c.stroke();
  c.strokeStyle = 'rgba(255,226,180,.4)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-40, -119.6); c.quadraticCurveTo(0, -102.6, 42, -120.4); c.stroke();
  c.strokeStyle = 'rgba(200,190,170,.26)'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(-34, -132); c.quadraticCurveTo(-12, -125, -3, -112); c.stroke();
  for (const rv of [[-38, -124], [-22, -116], [22, -118], [38, -126]]) rivet(c, rv[0], rv[1], 2.4, '#cbb990');
  // scratches and dents on the cuirass
  c.strokeStyle = 'rgba(240,246,248,.28)'; c.lineWidth = 1.1;
  line(c, 20, -134, 30, -128); line(c, 26, -108, 34, -100); line(c, -32, -110, -22, -106); line(c, 12, -104, 18, -97);
  c.fillStyle = 'rgba(0,0,0,.35)';
  for (const d of [[-26, -128], [34, -112], [-36, -98], [14, -114]]) { c.beginPath(); c.ellipse(d[0], d[1], 2.2, 1.4, .4, 0, TAU); c.fill(); }


  }

  function drawSkarnBeltAndHead(c, b) {
  // belt + skull buckle: shaded strap and a rounded skull with iron-set horns
  c.fillStyle = lgrad(c, 0, -94, 0, -74, '#2a1b12', .26, -.32); c.strokeStyle = '#050505'; c.lineWidth = 4;
  c.beginPath(); c.rect(-48, -92, 96, 16); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(180,135,86,.45)'; c.lineWidth = 1.6; line(c, -44, -88.6, 44, -88.6);
  c.strokeStyle = 'rgba(8,5,4,.6)'; c.lineWidth = 1.4; line(c, -44, -78.6, 44, -78.6);
  for (const bx of [-40, -34, 34, 40]) rivet(c, bx, -84, 1.6, '#a06c3e');
  c.fillStyle = rgrad(c, -4, -85, 2, 20, '#c9b68d', .34, -.36); c.strokeStyle = '#050505'; c.lineWidth = 3.4;
  c.beginPath(); c.arc(0, -80, 17, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = 'rgba(255,244,220,.45)'; c.beginPath(); c.ellipse(-7, -90, 4.6, 1.8, -.35, 0, TAU); c.fill();
  c.fillStyle = 'rgba(60,40,20,.3)'; c.beginPath(); c.arc(0, -80, 14.6, .3, 2.6); c.lineTo(0, -80); c.closePath(); c.fill();
  // small horns on the skull
  c.fillStyle = lgrad(c, -24, -96, -16, -76, '#c9b68d', .3, -.35); c.strokeStyle = '#050505'; c.lineWidth = 3.2;
  c.beginPath(); c.moveTo(-11, -86); c.lineTo(-24, -96); c.lineTo(-17, -77); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(11, -86); c.lineTo(24, -96); c.lineTo(17, -77); c.closePath(); c.fill(); c.stroke();
  // eye sockets, nose and teeth
  c.fillStyle = '#0b0807'; c.beginPath(); c.ellipse(-6, -82, 4.2, 5.2, .1, 0, TAU); c.fill(); c.beginPath(); c.ellipse(6, -82, 4.2, 5.2, -.1, 0, TAU); c.fill();
  c.fillStyle = 'rgba(190,160,110,.35)'; c.beginPath(); c.ellipse(-6.6, -80.6, 1.5, 2, .1, 0, TAU); c.fill(); c.beginPath(); c.ellipse(5.4, -80.6, 1.5, 2, -.1, 0, TAU); c.fill();
  c.fillStyle = '#0b0807'; c.beginPath(); c.moveTo(0, -77); c.lineTo(-3, -70); c.lineTo(3, -70); c.closePath(); c.fill();
  c.strokeStyle = '#0b0807'; c.lineWidth = 2; line(c, -7, -66, -5, -62); line(c, -1, -66, -1, -61); line(c, 5, -66, 5, -62); line(c, 9, -67, 10, -63);

  // left arm
  drawSkarnArm(c, '#65796a');

  // head
  c.save(); c.translate(3, -158);
  // neck with a lit side and tendon shadows
  c.fillStyle = lgrad(c, -20, 4, 20, 24, '#5e7263', .16, -.3); c.strokeStyle = '#050505'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(-20, 6); c.lineTo(-18, 24); c.lineTo(20, 24); c.lineTo(22, 6); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(12,18,14,.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-8, 12); c.quadraticCurveTo(-6, 18, -8, 23); c.stroke(); c.beginPath(); c.moveTo(9, 12); c.quadraticCurveTo(10, 18, 9, 23); c.stroke();
  // beard / braids with shaded locks and bronze rings
  c.fillStyle = lgrad(c, -22, 0, 22, 48, '#4a3320', .22, -.34); c.strokeStyle = '#050505'; c.lineWidth = 3.6;
  c.beginPath(); c.moveTo(-20, -4); c.quadraticCurveTo(-28, 22, -12, 44); c.lineTo(-5, 32); c.lineTo(0, 50); c.lineTo(7, 33); c.lineTo(15, 44); c.quadraticCurveTo(28, 20, 20, -4); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = '#8a6335'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-12, 8); c.quadraticCurveTo(-16, 26, -7, 39); c.stroke();
  c.beginPath(); c.moveTo(4, 10); c.quadraticCurveTo(6, 28, 1, 43); c.stroke();
  c.beginPath(); c.moveTo(13, 6); c.quadraticCurveTo(17, 24, 11, 36); c.stroke();
  c.strokeStyle = 'rgba(24,12,6,.55)'; c.lineWidth = 1.8;
  c.beginPath(); c.moveTo(-4, 8); c.quadraticCurveTo(-5, 22, -1.4, 34); c.stroke();
  c.beginPath(); c.moveTo(9, 8); c.quadraticCurveTo(10, 20, 8, 30); c.stroke();
  c.strokeStyle = 'rgba(206,166,110,.4)'; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(-15, 10); c.quadraticCurveTo(-19, 24, -12, 35); c.stroke(); c.beginPath(); c.moveTo(17.4, 8); c.quadraticCurveTo(21, 20, 16.6, 30); c.stroke();
  for (const bnd of [[-8, 25, -3, 29], [3, 31, 8, 34], [-6, 36, -2, 39]]) { c.strokeStyle = '#050505'; c.lineWidth = 4.4; line(c, bnd[0], bnd[1], bnd[2], bnd[3]); c.strokeStyle = '#b07a46'; c.lineWidth = 2.4; line(c, bnd[0], bnd[1], bnd[2], bnd[3]); }
  // face: shaded brow, cheeks and jaw
  c.fillStyle = lgrad(c, -24, -24, 26, 14, '#687d69', .16, -.24); c.strokeStyle = '#050505'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(-24, -10); c.quadraticCurveTo(-27, 10, -10, 14); c.lineTo(12, 14); c.quadraticCurveTo(28, 10, 26, -10); c.lineTo(22, -24); c.lineTo(-20, -24); c.closePath(); c.fill(); c.stroke();
  // cheekbone highlights and hollow cheek shadows
  c.fillStyle = 'rgba(190,214,188,.26)'; c.beginPath(); c.ellipse(-15, -3, 6.4, 4.2, .2, 0, TAU); c.fill(); c.beginPath(); c.ellipse(17, -3, 6.4, 4.2, -.2, 0, TAU); c.fill();
  c.fillStyle = 'rgba(10,16,12,.34)'; c.beginPath(); c.ellipse(-13, 7, 6, 4.2, -.2, 0, TAU); c.fill(); c.beginPath(); c.ellipse(15, 7, 6, 4.2, .2, 0, TAU); c.fill();
  // forehead creases
  c.strokeStyle = 'rgba(16,22,16,.5)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(-12, -19.4); c.quadraticCurveTo(-4, -21.4, 4, -19.6); c.stroke(); c.beginPath(); c.moveTo(-8, -16.4); c.quadraticCurveTo(-2, -18, 5, -16.4); c.stroke();
  // heavy brow & glowing eyes with a hot core
  const eyeGlow = b.phase === 2 ? 1 : .78;
  c.save(); c.shadowColor = '#ff7a2e'; c.shadowBlur = 16;
  c.fillStyle = rgba('#ffab4f', eyeGlow);
  c.beginPath(); c.ellipse(-10, -9, 5.4, 3.2, .16, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(13, -9, 5.4, 3.2, -.16, 0, TAU); c.fill();
  c.restore();
  c.fillStyle = 'rgba(255,232,176,.85)'; c.beginPath(); c.ellipse(-10.6, -9, 2.2, 1.5, .16, 0, TAU); c.fill(); c.beginPath(); c.ellipse(12.4, -9, 2.2, 1.5, -.16, 0, TAU); c.fill();
  c.fillStyle = '#120b07'; c.beginPath(); c.ellipse(-10, -9, 2, 2.8, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(13, -9, 2, 2.8, 0, 0, TAU); c.fill();
  c.strokeStyle = '#1b1a18'; c.lineWidth = 5; c.beginPath(); c.moveTo(-19, -16); c.lineTo(-3, -11); c.moveTo(22, -16); c.lineTo(5, -11); c.stroke();
  c.strokeStyle = 'rgba(180,200,176,.3)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-17, -17.4); c.lineTo(-4.6, -13.2); c.moveTo(20, -17.4); c.lineTo(6.4, -13.4); c.stroke();
  // nose with a lit bridge and dark nostrils
  c.fillStyle = lgrad(c, -6, -8, 6, 5, '#81987f', .22, -.22); c.strokeStyle = '#050505'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-4, -8); c.lineTo(-7, 5); c.lineTo(5, 5); c.lineTo(2, -8); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(232,244,228,.4)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-1.6, -6); c.lineTo(-3, 2.6); c.stroke();
  c.fillStyle = '#0c0f0b'; c.beginPath(); c.ellipse(-4.4, 3.8, 1.8, 1.2, .3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(3.4, 3.8, 1.8, 1.2, -.3, 0, TAU); c.fill();
  // tusks: shaded ivory with cracks
  c.fillStyle = lgrad(c, -24, -10, -12, 8, '#e0d2ad', .3, -.35); c.strokeStyle = '#050505'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-18, 5); c.quadraticCurveTo(-24, -4, -20, -11); c.quadraticCurveTo(-15, -2, -12, 7); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = lgrad(c, 12, -10, 24, 8, '#e0d2ad', .3, -.35);
  c.beginPath(); c.moveTo(18, 5); c.quadraticCurveTo(24, -4, 20, -11); c.quadraticCurveTo(15, -2, 12, 7); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(96,74,44,.55)'; c.lineWidth = 1.2;
  line(c, -21.4, -1, -17, 1.4); line(c, 21.4, -1, 17, 1.4);
  // scar across the left brow
  c.strokeStyle = 'rgba(12,18,14,.6)'; c.lineWidth = 3; line(c, 19.4, -22, 17, -14.4);
  c.strokeStyle = 'rgba(190,214,188,.5)'; c.lineWidth = 1.4; line(c, 19, -21.4, 17.2, -15.4);

  // horned war helm: steel dome, bronze brow band, rivets, nose guard and horns
  c.fillStyle = steel(c, -28, -48, 29, -10, true); c.strokeStyle = '#050505'; c.lineWidth = 4.5;
  c.beginPath(); c.moveTo(-28, -18); c.quadraticCurveTo(-30, -44, 0, -48); c.quadraticCurveTo(31, -44, 29, -18); c.lineTo(25, -10); c.lineTo(-25, -10); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = 'rgba(236,244,248,.4)';
  c.beginPath(); c.moveTo(-22, -36); c.quadraticCurveTo(-10, -45, 6, -45); c.quadraticCurveTo(-8, -39, -16, -28); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,250,238,.55)'; c.beginPath(); c.ellipse(-10, -40.4, 5, 1.6, -.4, 0, TAU); c.fill();
  c.fillStyle = 'rgba(0,0,0,.34)'; c.beginPath(); c.moveTo(10, -46); c.quadraticCurveTo(26, -40, 28, -20); c.lineTo(22, -18); c.quadraticCurveTo(20, -34, 6, -42); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(14,16,18,.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-10, -46); c.quadraticCurveTo(-15, -34, -14, -24); c.stroke(); c.beginPath(); c.moveTo(14, -46); c.quadraticCurveTo(19, -34, 18, -24); c.stroke();
  c.strokeStyle = 'rgba(240,246,248,.32)'; c.lineWidth = 1; line(c, -20, -34, -14, -42); line(c, 4, -46.6, 9, -45.6); line(c, 22, -36, 26, -31);
  // brow band with a bronze edge and rivets
  c.fillStyle = lgrad(c, 0, -26, 0, -12, '#33363a', .36, -.34); c.strokeStyle = '#050505'; c.lineWidth = 3.6;
  c.beginPath(); c.moveTo(-27, -24); c.lineTo(28, -24); c.lineTo(28, -14); c.lineTo(-27, -14); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(222,232,236,.45)'; c.lineWidth = 1.4; line(c, -24, -22.8, 25, -22.8);
  c.strokeStyle = '#a06c3e'; c.lineWidth = 1.8; line(c, -25, -15.6, 26, -15.6);
  for (const rv of [[-20, -19], [-7, -19], [9, -19], [21, -19]]) rivet(c, rv[0], rv[1], 2.2, '#b9894d');
  // nose guard with a raised ridge
  c.fillStyle = steel(c, -5, -32, 6, 0, true); c.strokeStyle = '#050505'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-4, -30); c.lineTo(6, -30); c.lineTo(5, 0); c.lineTo(-3, 0); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(240,248,252,.6)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-1.6, -28); c.lineTo(-1, -1.6); c.stroke();
  for (const rv of [[1, -24], [1, -8]]) rivet(c, rv[0], rv[1], 1.5, '#b9894d');
  // giant horns with gradient, growth ridges and iron root sockets
  c.fillStyle = lgrad(c, -60, -92, -12, -36, '#c9b68d', .34, -.42); c.strokeStyle = '#050505'; c.lineWidth = 4.2;
  c.beginPath(); c.moveTo(-22, -36); c.bezierCurveTo(-48, -44, -70, -66, -64, -92); c.bezierCurveTo(-48, -72, -26, -58, -10, -46); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = lgrad(c, 12, -36, 66, -92, '#c9b68d', .34, -.42);
  c.beginPath(); c.moveTo(24, -36); c.bezierCurveTo(50, -44, 72, -66, 66, -92); c.bezierCurveTo(50, -72, 28, -58, 12, -46); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(80,62,38,.6)'; c.lineWidth = 2.4;
  for (const h of [[-34, -48, -42, -58], [-48, -60, -54, -72], [-56, -74, -60, -84], [36, -48, 44, -58], [50, -60, 56, -72], [58, -74, 62, -84]]) { line(c, h[0], h[1], h[2], h[3]); }
  c.strokeStyle = 'rgba(255,248,226,.5)'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-56, -84); c.quadraticCurveTo(-52, -64, -28, -47); c.stroke();
  c.beginPath(); c.moveTo(58, -84); c.quadraticCurveTo(54, -64, 30, -47); c.stroke();
  c.fillStyle = '#2a2c2f'; c.strokeStyle = '#050505'; c.lineWidth = 3;
  c.save(); c.translate(-20, -38); c.rotate(-.6); c.beginPath(); c.ellipse(0, 0, 8, 5.4, 0, 0, TAU); c.fill(); c.stroke(); c.restore();
  c.save(); c.translate(22, -38); c.rotate(.6); c.beginPath(); c.ellipse(0, 0, 8, 5.4, 0, 0, TAU); c.fill(); c.stroke(); c.restore();
  c.fillStyle = '#a06c3e'; c.beginPath(); c.arc(-20, -39, 2.6, 0, TAU); c.fill(); c.beginPath(); c.arc(22, -39, 2.6, 0, TAU); c.fill();
  c.restore();


  }

  function drawSkarnPauldrons(c) {
  // right shoulder pauldron (raised, spiked): layered plate with bevel, trim and bone spikes
  c.fillStyle = lgrad(c, 28, -164, 84, -112, '#303438', .3, -.3); c.strokeStyle = '#050505'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(28, -152); c.lineTo(52, -162); c.lineTo(78, -148); c.lineTo(82, -124); c.lineTo(62, -112); c.lineTo(36, -120); c.closePath(); c.fill(); c.stroke();
  // lower lame
  c.fillStyle = lgrad(c, 34, -124, 84, -110, '#26292c', .2, -.3); c.strokeStyle = '#050505'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(36, -120); c.lineTo(62, -112); c.lineTo(82, -124); c.lineTo(80, -114); c.lineTo(62, -102); c.lineTo(37, -110); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = 'rgba(214,224,228,.3)'; c.beginPath(); c.moveTo(38, -148); c.lineTo(54, -156); c.lineTo(72, -146); c.lineTo(58, -138); c.lineTo(42, -140); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(232,240,244,.6)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(40, -148.6); c.lineTo(54, -156.6); c.lineTo(70, -147.6); c.stroke();
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.moveTo(52, -146); c.lineTo(72, -146); c.lineTo(80, -126); c.lineTo(62, -118); c.closePath(); c.fill();
  c.strokeStyle = '#a06c3e'; c.lineWidth = 4; c.beginPath(); c.moveTo(36, -120); c.lineTo(62, -112); c.lineTo(82, -124); c.stroke();
  c.strokeStyle = 'rgba(255,226,180,.4)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(38, -121.6); c.lineTo(62, -113.6); c.lineTo(80, -124.8); c.stroke();
  for (const rv of [[44, -146], [62, -146.4], [76, -134], [44, -126], [70, -118]]) rivet(c, rv[0], rv[1], 2, '#cbb990');
  c.strokeStyle = 'rgba(240,246,248,.3)'; c.lineWidth = 1; line(c, 48, -142, 56, -150); line(c, 68, -136, 74, -130); line(c, 50, -122, 58, -118);
  // bone spikes with shaded ivory and cracks
  c.fillStyle = lgrad(c, 58, -192, 76, -150, '#d3c199', .34, -.4); c.strokeStyle = '#050505'; c.lineWidth = 3.6;
  c.beginPath(); c.moveTo(58, -158); c.lineTo(70, -192); c.lineTo(76, -150); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = lgrad(c, 76, -155, 103, -128, '#d3c199', .32, -.4);
  c.beginPath(); c.moveTo(76, -146); c.lineTo(103, -155); c.lineTo(80, -128); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(96,74,44,.55)'; c.lineWidth = 1.4; line(c, 64, -166, 71, -164); line(c, 66.6, -172, 73.4, -170); line(c, 84, -148, 85, -140); line(c, 92, -150, 93, -142);
  c.strokeStyle = 'rgba(255,248,226,.5)'; c.lineWidth = 1.3; line(c, 67.4, -182, 70.4, -166); line(c, 88, -152, 80, -136);
  // fur tuft under the pauldron
  c.fillStyle = '#4a382b'; c.strokeStyle = '#050505'; c.lineWidth = 2.6;
  c.beginPath(); c.moveTo(34, -112); c.lineTo(40, -102); c.lineTo(45, -110); c.lineTo(52, -100); c.lineTo(56, -108); c.lineTo(62, -101); c.lineTo(63, -110); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(170,140,104,.5)'; c.lineWidth = 1.4; line(c, 38, -109, 39.4, -104); line(c, 46, -108, 48, -103); line(c, 55, -107, 56.6, -102.4);

  // left shoulder pauldron with trim, rivets and a bone spike
  c.fillStyle = lgrad(c, -80, -158, -32, -108, '#2c3033', .28, -.3); c.strokeStyle = '#050505'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(-32, -150); c.lineTo(-56, -158); c.lineTo(-79, -140); c.lineTo(-79, -116); c.lineTo(-58, -108); c.lineTo(-36, -118); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = 'rgba(214,224,228,.26)'; c.beginPath(); c.moveTo(-40, -146); c.lineTo(-57, -152); c.lineTo(-73, -139); c.lineTo(-58, -133); c.lineTo(-44, -136); c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.moveTo(-56, -144); c.lineTo(-76, -138); c.lineTo(-76, -118); c.lineTo(-58, -112); c.closePath(); c.fill();
  c.strokeStyle = '#a06c3e'; c.lineWidth = 4; c.beginPath(); c.moveTo(-36, -118); c.lineTo(-58, -108); c.lineTo(-79, -116); c.stroke();
  c.strokeStyle = 'rgba(255,226,180,.4)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-38, -119.6); c.lineTo(-58, -109.6); c.lineTo(-77, -116.6); c.stroke();
  for (const rv of [[-44, -144], [-62, -142.6], [-72, -127], [-46, -124]]) rivet(c, rv[0], rv[1], 1.9, '#cbb990');
  c.fillStyle = lgrad(c, -98, -168, -68, -130, '#d3c199', .32, -.42); c.strokeStyle = '#050505'; c.lineWidth = 3.6;
  c.beginPath(); c.moveTo(-68, -146); c.lineTo(-98, -168); c.lineTo(-78, -130); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(96,74,44,.55)'; c.lineWidth = 1.4; line(c, -80, -152, -84, -146); line(c, -86, -158, -90, -152);
  c.strokeStyle = 'rgba(255,248,226,.5)'; c.lineWidth = 1.3; line(c, -93, -164, -80, -144);


  }

  function drawSkarnHammerArm(c, b) {
  // upper arm + fist holding the hammer, with a leather strap and shading
  c.strokeStyle = '#050505'; c.lineWidth = 34; c.lineCap = 'round'; c.beginPath(); c.moveTo(52, -132); c.quadraticCurveTo(68, -114, 36, -104); c.stroke();
  c.strokeStyle = '#65796a'; c.lineWidth = 25; c.beginPath(); c.moveTo(52, -132); c.quadraticCurveTo(68, -114, 38, -104); c.stroke();
  c.strokeStyle = 'rgba(10,16,12,.4)'; c.lineWidth = 7; c.beginPath(); c.moveTo(48, -140); c.quadraticCurveTo(62, -122, 34, -113); c.stroke();
  c.strokeStyle = 'rgba(206,226,196,.3)'; c.lineWidth = 4.4; c.beginPath(); c.moveTo(52, -136); c.quadraticCurveTo(62, -120, 44, -110); c.stroke();
  c.strokeStyle = '#050505'; c.lineWidth = 9; c.beginPath(); c.moveTo(57, -125); c.lineTo(47, -115); c.stroke();
  c.strokeStyle = '#6b4526'; c.lineWidth = 5; c.beginPath(); c.moveTo(57, -125); c.lineTo(47, -115); c.stroke();
  c.strokeStyle = '#c9a35c'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(55, -123); c.lineTo(49, -117); c.stroke();
  // hammer
  c.save(); c.translate(31, -104);
  drawSkarnHammer(c, skarnHammerAngle(b));
  c.restore();
  // gripping fist on top of the handle, with knuckles and dark nails
  ell(c, 31, -104, 17, 16, rgrad(c, 27, -110, 3, 22, '#718674', .24, -.32), '#050505', 4, .1);
  c.strokeStyle = 'rgba(20,25,20,.5)'; c.lineWidth = 2.6; line(c, 23, -109, 38, -106); line(c, 22, -101, 38, -99);
  c.strokeStyle = 'rgba(16,22,16,.42)'; c.lineWidth = 2; line(c, 24, -104.6, 30, -103.4);
  c.fillStyle = 'rgba(214,230,204,.3)'; c.beginPath(); c.ellipse(26, -110.6, 5.4, 2.2, -.3, 0, TAU); c.fill();
  c.fillStyle = '#1c1a16';
  for (const n of [[23.6, -95.6], [30.4, -93.4], [37.6, -94.6]]) { c.beginPath(); c.ellipse(n[0], n[1], 2.8, 2, .2, 0, TAU); c.fill(); }

  }

  function drawSkarn(c, b, t) {
    const mv = b.moveT || 0;
    const step = b.state === 'idle' ? Math.sin(mv * 9) : 0;
    const bob = Math.abs(step) * 3 + Math.sin(t * 2.2) * 1.2;
    const fx = b.faceX || 1;
    c.save();
    c.translate(0, -bob);

    drawSkarnLeg(c, -30, step * .6);
    drawSkarnLeg(c, 20, -step * .6);

    c.save(); c.scale(fx, 1); c.lineJoin = 'round'; c.lineCap = 'round';

    drawSkarnCloak(c);
    drawSkarnTorso(c);
    drawSkarnBeltAndHead(c, b);
    drawSkarnPauldrons(c);
    drawSkarnHammerArm(c, b);
    c.restore();
    c.restore();
  }

  /* ============================================================
     BOSS 2 — SYLDR THE ASH-PRIESTESS
     ============================================================ */
  function syldrCastAngle(b) {
    const wind = easeOut(clamp((b.castT || 0) / Math.max(.2, (b.castDur || .9) * .72), 0, 1));
    if (b.act === 'fan') return lerp(-1.64, -.58, wind);
    if (b.act === 'meteor') return lerp(-1.64, -1.12, wind);
    if (b.act === 'nova') return lerp(-1.64, -1.46, wind);
    if (b.act === 'rage') return lerp(-1.64, -1.52, Math.sin(clamp(b.castT / 1.2, 0, 1) * Math.PI));
    return null;
  }

  function syldrStaffAngle(b, t) {
    if (b.state === 'cast') {
      const angle = syldrCastAngle(b);
      if (angle !== null) return angle;
    }
    if (b.state === 'recover') {
      const k = clamp((b.timer || 0) / Math.max(.01, b.recover || 1), 0, 1);
      return lerp(-.7, -1.64, k);
    }
    return -1.64 + Math.sin(t * 1.8) * .05;
  }

  function syldrPose(b, t) {
    const fx = b.faceX || 1;
    const bob = Math.sin(t * 2.4) * 6;
    let wind = 0;
    if (b.state === 'cast') wind = easeOut(clamp((b.castT || 0) / Math.max(.2, (b.castDur || .9) * .72), 0, 1));
    const staffAng = syldrStaffAngle(b, t);
    return { fx, bob, wind, staffAng };
  }

  function drawSyldrGown(c, sw) {
  // long tattered gown: layered skirts, shaded folds and a ragged hem
  // inner skirt (darker layer) peeking between the outer strips
  c.fillStyle = lgrad(c, 0, -80, 0, 0, '#17131a', .06, -.4); c.strokeStyle = '#050505'; c.lineWidth = 3.6;
  c.beginPath(); c.moveTo(-26, -80); c.quadraticCurveTo(-36, -44, -30, -10); c.lineTo(-16, -4); c.lineTo(-4, -12); c.lineTo(10, -3); c.lineTo(24, -12); c.lineTo(34, -8); c.quadraticCurveTo(36, -48, 24, -80); c.closePath(); c.fill(); c.stroke();
  // outer gown with a flowing hem
  c.fillStyle = lgrad(c, -30, -86, 32, -2, '#221d27', .2, -.38); c.strokeStyle = '#050505'; c.lineWidth = 4;
  c.beginPath();
  c.moveTo(-22, -84);
  c.quadraticCurveTo(-42, -58, -38, -18);
  c.lineTo(-48 + sw * 4, -7); c.lineTo(-34, -16); c.lineTo(-28 - sw * 3, -1); c.lineTo(-15, -15);
  c.lineTo(-4 + sw * 5, -3); c.lineTo(6, -17); c.lineTo(19 - sw * 4, -4); c.lineTo(25, -20);
  c.lineTo(39 + sw * 4, -8); c.lineTo(38, -26); c.quadraticCurveTo(44, -58, 22, -84);
  c.closePath(); c.fill(); c.stroke();
  // long vertical folds: dark grooves and lit ridges
  c.strokeStyle = 'rgba(0,0,0,.42)'; c.lineWidth = 2.4;
  c.beginPath(); c.moveTo(-30, -70); c.quadraticCurveTo(-38, -44, -42 + sw * 2.4, -14); c.stroke();
  c.beginPath(); c.moveTo(-12, -76); c.quadraticCurveTo(-16, -44, -20 - sw * 1.6, -10); c.stroke();
  c.beginPath(); c.moveTo(10, -74); c.quadraticCurveTo(12, -46, 10 + sw * 2, -12); c.stroke();
  c.beginPath(); c.moveTo(26, -68); c.quadraticCurveTo(32, -44, 34 + sw * 2.6, -14); c.stroke();
  c.strokeStyle = 'rgba(150,134,170,.24)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(-22, -70); c.quadraticCurveTo(-28, -44, -30 + sw * 1.6, -18); c.stroke();
  c.beginPath(); c.moveTo(-1, -72); c.quadraticCurveTo(-2, -44, -2.6 + sw * 1.2, -18); c.stroke();
  c.beginPath(); c.moveTo(18, -70); c.quadraticCurveTo(22, -44, 22 + sw * 1.4, -18); c.stroke();
  // crimson lining showing through
  c.strokeStyle = 'rgba(118,30,22,.8)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-20, -60); c.quadraticCurveTo(-29, -36, -32, -16); c.stroke();
  c.beginPath(); c.moveTo(24, -58); c.quadraticCurveTo(30, -38, 32, -20); c.stroke();
  c.beginPath(); c.moveTo(2, -46); c.quadraticCurveTo(0, -26, 4, -10); c.stroke();
  // embroidered band of runes above the hem
  c.strokeStyle = '#b07a46'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(-36, -24); c.quadraticCurveTo(-20, -18, -6, -23); c.quadraticCurveTo(10, -17, 24, -24); c.quadraticCurveTo(32, -27, 38, -29); c.stroke();
  c.strokeStyle = 'rgba(255,206,130,.75)'; c.lineWidth = 1.4;
  for (const rx of [-28, -14, 4, 19, 32]) {
    const ry = -21.4 + Math.sin(rx * .5) * 1.2;
    c.beginPath(); c.moveTo(rx, ry - 3.6); c.lineTo(rx, ry + 3.6); c.moveTo(rx, ry - 2); c.lineTo(rx + 2.6, ry); c.lineTo(rx, ry + 1.4); c.stroke();
  }
  // embers and ash settled in the hem
  c.fillStyle = rgba(SYL.color, .72);
  for (const e of [[-34, -12], [-8, -10], [20, -12], [37, -14], [-44, -11]]) { c.beginPath(); c.arc(e[0] + sw * 1.5, e[1], 1.8, 0, TAU); c.fill(); }
  c.fillStyle = 'rgba(226,222,212,.2)';
  for (const e of [[-24, -8], [4, -9], [28, -10]]) { c.beginPath(); c.ellipse(e[0] + sw, e[1], 5, 1.4, .1, 0, TAU); c.fill(); }


  }

  function drawSyldrBodice(c) {
  // slim armoured bodice: corset with lacing, boning, crimson panel and a gold belt
  c.fillStyle = lgrad(c, -20, -110, 22, -78, '#2b252d', .26, -.36); c.strokeStyle = '#050505'; c.lineWidth = 3.8;
  c.beginPath(); c.moveTo(-20, -108); c.quadraticCurveTo(-27, -92, -20, -78); c.lineTo(20, -78); c.quadraticCurveTo(27, -94, 20, -108); c.closePath(); c.fill(); c.stroke();
  // crimson stomacher panel with a lit fold
  c.fillStyle = lgrad(c, 0, -104, 0, -80, '#702018', .24, -.36);
  c.beginPath(); c.moveTo(-8, -104); c.lineTo(8, -104); c.lineTo(5, -80); c.lineTo(-5, -80); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,170,120,.3)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-5, -102); c.lineTo(-3, -82); c.stroke();
  // boning seams
  c.strokeStyle = 'rgba(10,8,12,.6)'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-13.6, -106); c.quadraticCurveTo(-17, -92, -13.6, -80); c.stroke();
  c.beginPath(); c.moveTo(13.6, -106); c.quadraticCurveTo(17, -92, 13.6, -80); c.stroke();
  // bronze corset lacing over the panel
  c.strokeStyle = '#24170f'; c.lineWidth = 4;
  for (const ly of [[-100, -94], [-92, -86]]) { c.beginPath(); c.moveTo(-10, ly[0]); c.lineTo(10, ly[1]); c.moveTo(10, ly[0]); c.lineTo(-10, ly[1]); c.stroke(); }
  c.strokeStyle = '#c08a4a'; c.lineWidth = 2.2;
  for (const ly of [[-100, -94], [-92, -86]]) { c.beginPath(); c.moveTo(-10, ly[0]); c.lineTo(10, ly[1]); c.moveTo(10, ly[0]); c.lineTo(-10, ly[1]); c.stroke(); }
  for (const gx of [-10, 10]) for (const gy of [-100, -94, -92, -86]) rivet(c, gx, gy, 1.1, '#c9a35c');
  // gold belt at the waist
  c.fillStyle = lgrad(c, 0, -84, 0, -76, '#a8743e', .35, -.4); c.strokeStyle = '#050505'; c.lineWidth = 2.6;
  c.beginPath(); c.moveTo(-20.4, -83); c.quadraticCurveTo(0, -80, 20.4, -83); c.lineTo(20, -77); c.quadraticCurveTo(0, -74, -20, -77); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = 'rgba(255,230,180,.45)'; c.beginPath(); c.ellipse(-8, -80.6, 4.4, 1.1, .04, 0, TAU); c.fill();
  // bone necklace with a small glowing pendant
  c.strokeStyle = '#050505'; c.lineWidth = 2.2;
  for (const n of [[-9, -104, 3], [0, -100, 4], [9, -104, 3], [-5, -102, 2.4], [5, -102, 2.4]]) {
    c.fillStyle = lgrad(c, n[0] - n[2], n[1], n[0] + n[2], n[1] + 9, '#d5c49e', .3, -.36);
    c.beginPath(); c.moveTo(n[0] - n[2], n[1]); c.lineTo(n[0] + n[2], n[1]); c.lineTo(n[0], n[1] + 9); c.closePath(); c.fill(); c.stroke();
  }
  c.fillStyle = SYL.color; c.strokeStyle = '#050505'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(0, -86); c.lineTo(4.4, -80); c.lineTo(0, -73.6); c.lineTo(-4.4, -80); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = rgba(SYL.hot, .8); c.beginPath(); c.ellipse(-1.2, -81, 1.4, 2, .3, 0, TAU); c.fill();


  }

  function drawSyldrConjuringArm(c, wind, t) {
  // right arm (raised, conjuring): bandaged sleeve and long clawed fingers
  c.save(); c.translate(20, -102); c.rotate(-.55 - wind * .45 + Math.sin(t * 2.3) * .05);
  c.strokeStyle = '#050505'; c.lineWidth = 16; c.beginPath(); c.moveTo(0, 0); c.lineTo(25, -10); c.stroke();
  c.strokeStyle = lgrad(c, 0, -6, 25, -14, '#28222b', .25, -.3); c.lineWidth = 10; c.beginPath(); c.moveTo(0, 0); c.lineTo(25, -10); c.stroke();
  // bandage wraps
  c.strokeStyle = 'rgba(180,168,148,.55)'; c.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) { line(c, 6 + i * 4.6, -5.4 - i * 1.6, 8.6 + i * 4.6, 1.6 - i * 1.6); }
  // hand + fingers
  ell(c, 30, -12, 7, 6, rgrad(c, 28, -14, 1, 8, '#c2b8a8', .32, -.34), '#050505', 2.8, -.2);
  c.strokeStyle = '#050505'; c.lineWidth = 4.2;
  for (const f of [[34, -15, 42, -20], [35, -11, 44, -12], [34, -8, 41, -5.6]]) { c.beginPath(); c.moveTo(f[0], f[1]); c.lineTo(f[2], f[3]); c.stroke(); }
  c.strokeStyle = '#c2b8a8'; c.lineWidth = 2.2;
  for (const f of [[34, -15, 42, -20], [35, -11, 44, -12], [34, -8, 41, -5.6]]) { c.beginPath(); c.moveTo(f[0], f[1]); c.lineTo(f[2], f[3]); c.stroke(); }
  // dark nails
  c.fillStyle = '#1a1512';
  for (const n of [[42.6, -20.6], [44.6, -12.2], [41.6, -5.2]]) { c.beginPath(); c.arc(n[0], n[1], 1.4, 0, TAU); c.fill(); }
  c.restore();


  }

  function drawSyldrStaff(c, staffAng, hx, hy, tx, ty) {
  // staff (held in the other hand): gnarled wood, leather grip, iron band
  c.strokeStyle = '#050505'; c.lineWidth = 10; line(c, hx, hy, tx, ty);
  c.strokeStyle = '#4c3725'; c.lineWidth = 5.4; line(c, hx, hy, tx, ty);
  c.strokeStyle = '#7a5936'; c.lineWidth = 2; line(c, hx - 1.4, hy - 1.6, tx - 1.4, ty - 1.6);
  c.strokeStyle = 'rgba(18,10,6,.55)'; c.lineWidth = 1.2;
  for (const k of [.2, .46, .7]) {
    const kx = hx + (tx - hx) * k, ky = hy + (ty - hy) * k;
    c.beginPath(); c.ellipse(kx, ky + 1.4, 2.6, 1.6, staffAng + .4, 0, TAU); c.stroke();
  }
  // leather wrapped grip at the lower part
  c.strokeStyle = '#2a1a10'; c.lineWidth = 7; line(c, hx + (tx - hx) * .1, hy + (ty - hy) * .1, hx + (tx - hx) * .3, hy + (ty - hy) * .3);
  c.strokeStyle = '#70492b'; c.lineWidth = 4.4; line(c, hx + (tx - hx) * .1, hy + (ty - hy) * .1, hx + (tx - hx) * .3, hy + (ty - hy) * .3);
  // iron band under the head
  const bxp = hx + (tx - hx) * .84, byp = hy + (ty - hy) * .84;
  c.fillStyle = steel(c, bxp - 5, byp - 5, bxp + 5, byp + 5); c.strokeStyle = '#050505'; c.lineWidth = 2;
  c.save(); c.translate(bxp, byp); c.rotate(staffAng + Math.PI / 2); c.beginPath(); c.rect(-5.4, -3.4, 10.8, 6.8); c.fill(); c.stroke(); c.restore();
  // iron crook at the top with a highlight
  c.strokeStyle = '#050505'; c.lineWidth = 9;
  c.beginPath(); c.arc(tx, ty, 13, staffAng + .9, staffAng + 5.2); c.stroke();
  c.strokeStyle = '#77716a'; c.lineWidth = 4.4;
  c.beginPath(); c.arc(tx, ty, 13, staffAng + .9, staffAng + 5.2); c.stroke();
  c.strokeStyle = 'rgba(226,232,236,.45)'; c.lineWidth = 1.3;
  c.beginPath(); c.arc(tx, ty, 15, staffAng + 2.4, staffAng + 4.2); c.stroke();
  // small bone charm hanging off the crook
  c.strokeStyle = '#050505'; c.lineWidth = 1.6; line(c, tx - 13, ty + 5, tx - 15, ty + 14);
  c.fillStyle = '#d5c49e'; c.strokeStyle = '#050505'; c.lineWidth = 1.8;
  c.beginPath(); c.ellipse(tx - 15.4, ty + 17, 3, 4.4, .3, 0, TAU); c.fill(); c.stroke();
  // grip hand
  ell(c, hx, hy, 8, 7, rgrad(c, hx - 2, hy - 2, 1, 9, '#c2b8a8', .3, -.34), '#050505', 3, .2);
  c.strokeStyle = 'rgba(60,40,34,.55)'; c.lineWidth = 1.4; line(c, hx - 4, hy - 1, hx + 3, hy - 2.8); line(c, hx - 3.6, hy + 2, hx + 3.6, hy + .6);


  }

  function drawSyldrStaffOrb(c, b, t, wind, tx, ty) {
  // orbiting embers around the staff head, ringed by iron
  const orbGrow = b.state === 'cast' ? 1 + wind * .55 : 1;
  c.save();
  c.globalCompositeOperation = 'lighter';
  const og = c.createRadialGradient(tx, ty, 2, tx, ty, 46 * orbGrow);
  og.addColorStop(0, rgba(SYL.hot, .95)); og.addColorStop(.25, rgba(SYL.mid, .72)); og.addColorStop(1, rgba(SYL.deep, 0));
  c.fillStyle = og; c.beginPath(); c.arc(tx, ty, 46 * orbGrow, 0, TAU); c.fill();
  c.restore();
  // iron ring around the orb with rune notches
  c.strokeStyle = 'rgba(10,8,8,.85)'; c.lineWidth = 4.6; c.beginPath(); c.arc(tx, ty, 18 * orbGrow, 0, TAU); c.stroke();
  c.strokeStyle = '#8b7a5c'; c.lineWidth = 2; c.beginPath(); c.arc(tx, ty, 18 * orbGrow, 0, TAU); c.stroke();
  c.strokeStyle = rgba(SYL.hot, .7); c.lineWidth = 1.2;
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .5; c.beginPath(); c.moveTo(tx + Math.cos(a) * 16, ty + Math.sin(a) * 16); c.lineTo(tx + Math.cos(a) * 20 * orbGrow, ty + Math.sin(a) * 20 * orbGrow); c.stroke(); }
  ell(c, tx, ty, 11 * orbGrow, 11 * orbGrow, rgrad(c, tx - 2.4, ty - 2.6, 1, 12 * orbGrow, SYL.hot, .55, -.3), SYL.dark, 2.6);
  ell(c, tx, ty, 5 * orbGrow, 5 * orbGrow, '#ffffff');
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const a = t * (1.7 + i * .23) + i * 1.7;
    c.fillStyle = rgba(i % 2 ? SYL.mid : SYL.hot, .8);
    c.beginPath(); c.arc(tx + Math.cos(a) * (25 + i * 6), ty + Math.sin(a) * (17 + i * 4), 2.4 - i * .2, 0, TAU); c.fill();
  }
  c.restore();


  }

  function drawSyldrHead(c, b, sw) {
  // head + streaming hair + antler crown
  c.save(); c.translate(2, -122);
  // wild ash-white hair behind, streaming to the left in strands
  c.fillStyle = lgrad(c, -50, -20, 20, 48, '#b9b1a2', .22, -.36); c.strokeStyle = '#050505'; c.lineWidth = 3.2;
  c.beginPath();
  c.moveTo(-8, -18); c.quadraticCurveTo(-34, -24, -46, -10 + sw * 2); c.quadraticCurveTo(-38, -8, -30, -2);
  c.quadraticCurveTo(-48, 11, -55, 27 + sw * 4); c.quadraticCurveTo(-37, 23, -26, 15);
  c.quadraticCurveTo(-34, 32, -31, 46 + sw * 5); c.quadraticCurveTo(-17, 34, -8, 21);
  c.quadraticCurveTo(8, 30, 21, 40 + sw * 3); c.quadraticCurveTo(25, 20, 19, 7);
  c.lineTo(20, -16); c.closePath(); c.fill(); c.stroke();
  // individual hair strands: highlights and dark gaps
  c.strokeStyle = 'rgba(255,250,238,.5)'; c.lineWidth = 1.8;
  c.beginPath(); c.moveTo(-14, -12); c.quadraticCurveTo(-34, -4, -46, 14); c.stroke();
  c.beginPath(); c.moveTo(-10, 2); c.quadraticCurveTo(-24, 16, -30, 36); c.stroke();
  c.beginPath(); c.moveTo(-4, 8); c.quadraticCurveTo(-12, 22, -18, 34); c.stroke();
  c.beginPath(); c.moveTo(8, 10); c.quadraticCurveTo(16, 22, 18, 34); c.stroke();
  c.strokeStyle = 'rgba(55,48,42,.5)'; c.lineWidth = 1.7;
  c.beginPath(); c.moveTo(-22, -10); c.quadraticCurveTo(-34, 8, -42, 22); c.stroke();
  c.beginPath(); c.moveTo(-16, 4); c.quadraticCurveTo(-26, 18, -28, 30); c.stroke();
  c.beginPath(); c.moveTo(2, 10); c.quadraticCurveTo(8, 24, 10, 34); c.stroke();
  c.strokeStyle = 'rgba(20,16,14,.45)'; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(-27, 0); c.quadraticCurveTo(-38, 12, -46, 24); c.stroke();

  // neck with tendons and a shadow under the chin
  c.fillStyle = lgrad(c, -4, 8, 9, 24, '#a9a091', .14, -.3); c.strokeStyle = '#050505'; c.lineWidth = 3; c.beginPath(); c.rect(-4, 9, 11, 14); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(60,50,44,.5)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(.6, 12); c.lineTo(1, 21); c.stroke(); c.beginPath(); c.moveTo(5, 12); c.lineTo(4.6, 20); c.stroke();
  // gaunt face with hollow cheeks
  c.fillStyle = lgrad(c, -14, -18, 14, 14, '#bcb4a5', .2, -.26); c.strokeStyle = '#050505'; c.lineWidth = 3.4;
  c.beginPath(); c.moveTo(-14, -10); c.quadraticCurveTo(-16, 8, -3, 15); c.quadraticCurveTo(12, 12, 14, -2); c.lineTo(13, -16); c.lineTo(-12, -18); c.closePath(); c.fill(); c.stroke();
  // shaded right side, cheek hollows and a pale brow/bone highlight
  c.fillStyle = 'rgba(60,45,45,.28)'; c.beginPath(); c.moveTo(4, -14); c.lineTo(13, -15); c.lineTo(13, -1); c.lineTo(5, 11); c.closePath(); c.fill();
  c.fillStyle = 'rgba(50,36,36,.3)'; c.beginPath(); c.ellipse(-8, 5, 4, 5.4, .2, 0, TAU); c.fill(); c.beginPath(); c.ellipse(9.6, 4, 3, 4.6, -.2, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,250,240,.3)'; c.beginPath(); c.ellipse(-7, -8, 5, 2.2, -.2, 0, TAU); c.fill();
  // eyes: two embers in dark sockets with a hot core
  c.fillStyle = 'rgba(30,20,18,.4)'; c.beginPath(); c.ellipse(-5, -3.6, 5.6, 3.4, .18, 0, TAU); c.fill(); c.beginPath(); c.ellipse(8, -3.6, 5.6, 3.4, -.18, 0, TAU); c.fill();
  c.save(); c.shadowColor = SYL.mid; c.shadowBlur = 14;
  c.fillStyle = b.phase === 2 ? SYL.hot : SYL.color;
  c.beginPath(); c.ellipse(-5, -3, 4.2, 2.2, .18, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(8, -3, 4.2, 2.2, -.18, 0, TAU); c.fill();
  c.restore();
  c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(-5, -3, 1.6, .9, .18, 0, TAU); c.fill(); c.beginPath(); c.ellipse(8, -3, 1.6, .9, -.18, 0, TAU); c.fill();
  c.fillStyle = '#1a0b06'; c.beginPath(); c.arc(-5, -3, 1.4, 0, TAU); c.fill(); c.beginPath(); c.arc(8, -3, 1.4, 0, TAU); c.fill();
  // brow, nose, lips
  c.strokeStyle = '#2a2320'; c.lineWidth = 2.4;
  c.beginPath(); c.moveTo(-10, -8); c.lineTo(-2, -6); c.moveTo(12, -8); c.lineTo(4, -6); c.stroke();
  c.strokeStyle = 'rgba(232,224,210,.4)'; c.lineWidth = 4.4; c.lineCap = 'butt';
  c.beginPath(); c.moveTo(2.4, -2.6); c.lineTo(4.4, 2.8); c.lineTo(.6, 3.8); c.stroke();
  c.strokeStyle = '#050505'; c.lineWidth = 2.4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(2, -3); c.lineTo(4, 3); c.lineTo(0, 4); c.stroke();
  c.fillStyle = lgrad(c, 1, -1, 5, 10, '#4a1f1c', .3, -.3); c.beginPath(); c.ellipse(2, 8, 3.8, 1.8, 0, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,180,150,.35)'; c.beginPath(); c.ellipse(3, 8.6, 1.8, .6, 0, 0, TAU); c.fill();
  // ashen tears and glowing ember cracks on the cheeks
  c.strokeStyle = 'rgba(50,35,32,.6)'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-5, 0); c.lineTo(-7, 8); c.moveTo(9, 0); c.lineTo(11, 5); c.stroke();
  c.strokeStyle = rgba(SYL.color, .7); c.lineWidth = 1;
  c.beginPath(); c.moveTo(-6.4, 2); c.lineTo(-7.4, 5); c.moveTo(9.6, 1.4); c.lineTo(10.6, 3.6); c.stroke();
  c.strokeStyle = 'rgba(50,35,32,.5)'; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(-12, -2); c.lineTo(-9.4, -1); c.moveTo(12.4, 3.4); c.lineTo(12.8, 6.4); c.stroke();

  // antler crown: dark silhouette, ivory core, pale highlights and extra tines
  c.strokeStyle = '#050505'; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round';
  function antler(pts) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.stroke(); }
  const crown = [
    [[-9, -16], [-19, -32], [-27, -48], [-23, -62]],
    [[-19, -32], [-31, -36], [-37, -45]],
    [[-26, -46], [-17, -53], [-15, -62]],
    [[-25, -55], [-32, -62], [-30, -70]],
    [[8, -16], [18, -32], [25, -48], [22, -63]],
    [[18, -32], [30, -36], [36, -47]],
    [[25, -47], [16, -55], [14, -64]],
    [[23, -55], [30, -62], [28, -70]]
  ];
  for (const a of crown) antler(a);
  c.strokeStyle = lgrad(c, -36, -70, 36, -16, '#8e8271', .3, -.3); c.lineWidth = 3.6;
  for (const a of crown) antler(a);
  c.strokeStyle = 'rgba(232,220,196,.6)'; c.lineWidth = 1.3;
  for (const a of crown) { for (let i = 1; i < a.length; i++) { line(c, a[i - 1][0] - 1, a[i - 1][1], a[i][0] - 1, a[i][1]); } }
  // circlet band with a gem
  c.strokeStyle = '#050505'; c.lineWidth = 7; c.beginPath(); c.moveTo(-14, -13); c.lineTo(15, -14); c.stroke();
  c.strokeStyle = lgrad(c, -14, -16, 15, -11, '#a8743e', .38, -.35); c.lineWidth = 3.6; c.beginPath(); c.moveTo(-14, -13); c.lineTo(15, -14); c.stroke();
  c.strokeStyle = 'rgba(255,224,170,.5)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-12, -14.4); c.lineTo(12, -15.2); c.stroke();
  c.save(); c.shadowColor = SYL.mid; c.shadowBlur = 12;
  c.fillStyle = lgrad(c, -3, -20, 5, -7, SYL.color, .4, -.25);
  c.beginPath(); c.moveTo(1, -20); c.lineTo(5, -14); c.lineTo(1, -7); c.lineTo(-3, -14); c.closePath(); c.fill();
  c.restore();
  c.strokeStyle = '#050505'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(1, -20); c.lineTo(5, -14); c.lineTo(1, -7); c.lineTo(-3, -14); c.closePath(); c.stroke();
  c.fillStyle = 'rgba(255,250,220,.75)'; c.beginPath(); c.ellipse(.2, -15.6, 1.2, 2, .2, 0, TAU); c.fill();
  c.restore();

  }

  // Keep a boss-attached orb centre inside the arena floor ellipse. Used for
  // Syldr's staff head so the orb never hangs outside the arena rim.
  function clampDrawPointToArena(x, y, inset) {
    const pad = Math.max(0, Number(inset) || 0);
    const rx = Math.max(1, ARENA.rx - pad), ry = Math.max(1, ARENA.ry - pad * .72);
    const nx = (x - ARENA.cx) / rx, ny = (y - ARENA.cy) / ry;
    const l = Math.hypot(nx, ny);
    if (l <= 1) return { x, y };
    return { x: ARENA.cx + nx / l * rx, y: ARENA.cy + ny / l * ry };
  }

  function drawSyldr(c, b, t) {
    const pose = syldrPose(b, t);
    const fx = pose.fx, bob = pose.bob, wind = pose.wind, staffAng = pose.staffAng;
    const sw = Math.sin(t * 2.7);
    const hx = -26, hy = -92;
    let tx = hx + Math.cos(staffAng) * 78, ty = hy + Math.sin(staffAng) * 78;
    // The staff head (and its orb) follows the arena edge instead of poking
    // through the ring when Syldr stands near the rim or winds up a cast.
    const head = clampDrawPointToArena(b.x + fx * tx, b.y + bob + ty, 30);
    tx = (head.x - b.x) * fx; ty = head.y - (b.y + bob);
    c.save();
    c.translate(0, bob);
    c.scale(fx, 1); c.lineJoin = 'round'; c.lineCap = 'round';
    drawSyldrGown(c, sw);
    drawSyldrBodice(c);
    drawSyldrConjuringArm(c, wind, t);
    drawSyldrStaff(c, staffAng, hx, hy, tx, ty);
    drawSyldrStaffOrb(c, b, t, wind, tx, ty);
    drawSyldrHead(c, b, sw);
    c.restore();
  }

  /* ============================================================
     BOSS 3 — FÁFNIR THE GRAVEWYRM
     ============================================================ */
  function fafnirMouthOpen(b) {
    if (b.breathT > 0) return .8;
    if (b.state === 'cast' && b.act === 'breath') return easeOut(clamp((b.castT || 0) / .9, 0, 1)) * .5;
    return .1;
  }

  function fafnirPose(b, t) {
    const fx = b.faceX || 1;
    const mv = b.moveT || 0;
    const step = b.state === 'idle' ? Math.sin(mv * 5) : 0;
    const bob = Math.abs(step) * 2.5 + Math.sin(t * 1.8) * 2;
    const flap = Math.sin(t * 2.2) * 8;
    const glow = b.phase === 2 ? 1 : .55;
    const mouthOpen = fafnirMouthOpen(b);
    return { fx, bob, flap, glow, mouthOpen };
  }

  function drawFafnirWings(c, flap) {
  // ---- wings behind everything ----
  for (const s of [-1, 1]) {
    c.save(); c.scale(s, 1);
    c.fillStyle = lgrad(c, 24, -108, 168, -200 + flap, '#26362f', .22, -.4); c.strokeStyle = '#040505'; c.lineWidth = 5;
    c.beginPath();
    c.moveTo(24, -108);
    c.quadraticCurveTo(74, -156, 128, -196 + flap * .5);
    c.lineTo(150, -214 + flap);
    c.lineTo(162, -188 + flap);
    c.lineTo(151, -178 + flap * .7);
    c.lineTo(176, -160 + flap * .5);
    c.lineTo(152, -150 + flap * .4);
    c.lineTo(164, -126 + flap * .3);
    c.lineTo(134, -128 + flap * .2);
    c.lineTo(132, -108);
    c.lineTo(104, -112);
    c.lineTo(94, -92);
    c.lineTo(66, -100);
    c.closePath(); c.fill(); c.stroke();
    // membrane panels, veins and holes (clipped to the wing)
    c.save();
    c.beginPath();
    c.moveTo(24, -108); c.quadraticCurveTo(74, -156, 128, -196 + flap * .5); c.lineTo(150, -214 + flap); c.lineTo(162, -188 + flap); c.lineTo(151, -178 + flap * .7); c.lineTo(176, -160 + flap * .5); c.lineTo(152, -150 + flap * .4); c.lineTo(164, -126 + flap * .3); c.lineTo(134, -128 + flap * .2); c.lineTo(132, -108); c.lineTo(104, -112); c.lineTo(94, -92); c.lineTo(66, -100); c.closePath(); c.clip();
    c.fillStyle = 'rgba(104,128,98,.2)'; c.beginPath(); c.moveTo(40, -110); c.quadraticCurveTo(86, -148, 128, -194 + flap * .5); c.lineTo(146, -212 + flap); c.lineTo(150, -186 + flap); c.lineTo(118, -154 + flap * .3); c.lineTo(88, -124); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.32)'; c.beginPath(); c.moveTo(132, -150 + flap * .3); c.lineTo(176, -160 + flap * .5); c.lineTo(152, -150 + flap * .4); c.lineTo(164, -126 + flap * .3); c.lineTo(134, -128 + flap * .2); c.lineTo(106, -112); c.lineTo(94, -92); c.lineTo(70, -100); c.lineTo(104, -132 + flap * .2); c.closePath(); c.fill();
    // ragged holes
    c.fillStyle = '#070a09';
    c.beginPath(); c.ellipse(122, -164 + flap * .4, 10, 16, .55, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(92, -140 + flap * .2, 8, 12, .75, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(148, -136 + flap * .25, 5, 8, 1, 0, TAU); c.fill();
    // veins running through the membrane
    c.strokeStyle = 'rgba(10,18,12,.42)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(52, -112); c.quadraticCurveTo(84, -140, 112, -160 + flap * .3); c.stroke();
    c.beginPath(); c.moveTo(60, -104); c.quadraticCurveTo(84, -122, 104, -136 + flap * .2); c.stroke();
    c.beginPath(); c.moveTo(116, -168 + flap * .4); c.quadraticCurveTo(134, -176 + flap * .4, 156, -170 + flap * .5); c.stroke();
    // old scars on the webbing
    c.strokeStyle = 'rgba(196,210,184,.24)'; c.lineWidth = 1.4;
    line(c, 66, -116, 76, -126); line(c, 136, -190 + flap * .6, 144, -198 + flap * .7);
    c.restore();
    // wing bones: dark outline with shaded core and joints
    c.strokeStyle = '#070a09'; c.lineWidth = 11;
    c.beginPath(); c.moveTo(30, -110); c.quadraticCurveTo(82, -152, 150, -214 + flap); c.stroke();
    c.beginPath(); c.moveTo(102, -166 + flap * .4); c.lineTo(176, -160 + flap * .5); c.stroke();
    c.beginPath(); c.moveTo(84, -142 + flap * .25); c.lineTo(164, -126 + flap * .3); c.stroke();
    c.strokeStyle = '#56543f'; c.lineWidth = 5.4;
    c.beginPath(); c.moveTo(34, -112); c.quadraticCurveTo(84, -152, 148, -212 + flap); c.stroke();
    c.beginPath(); c.moveTo(102, -166 + flap * .4); c.lineTo(174, -160 + flap * .5); c.stroke();
    c.beginPath(); c.moveTo(84, -142 + flap * .25); c.lineTo(162, -127 + flap * .3); c.stroke();
    c.strokeStyle = 'rgba(204,196,160,.4)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(40, -116); c.quadraticCurveTo(86, -155, 142, -206 + flap); c.stroke();
    c.beginPath(); c.moveTo(106, -168 + flap * .4); c.lineTo(168, -162 + flap * .5); c.stroke();
    // knuckle joints and ivory claws
    for (const j of [[102, -166 + flap * .4], [84, -142 + flap * .25]]) { ell(c, j[0], j[1], 5, 4.4, '#6d6a50', '#070a09', 2.4, .3); }
    c.strokeStyle = '#070a09'; c.lineWidth = 7;
    c.beginPath(); c.moveTo(146, -210 + flap); c.lineTo(164, -226 + flap); c.stroke();
    c.strokeStyle = lgrad(c, 146, -228, 166, -206 + flap, '#d0bf98', .35, -.3); c.lineWidth = 3.6;
    c.beginPath(); c.moveTo(146, -210 + flap); c.lineTo(164, -226 + flap); c.stroke();
    c.restore();
  }


  }

  function drawFafnirTail(c) {
  // ---- coiling tail with scale rows ----
  c.strokeStyle = '#040505'; c.lineWidth = 52;
  c.beginPath(); c.moveTo(-14, -58); c.bezierCurveTo(-72, -32, -104, -76, -148, -48); c.bezierCurveTo(-184, -24, -196, -6, -228, -14); c.stroke();
  c.strokeStyle = '#28372b'; c.lineWidth = 41;
  c.beginPath(); c.moveTo(-14, -58); c.bezierCurveTo(-72, -32, -104, -76, -148, -48); c.bezierCurveTo(-184, -24, -196, -6, -228, -14); c.stroke();
  c.strokeStyle = '#4b5d44'; c.lineWidth = 22;
  c.beginPath(); c.moveTo(-14, -53); c.bezierCurveTo(-72, -27, -104, -71, -148, -43); c.bezierCurveTo(-184, -19, -196, -1, -228, -9); c.stroke();
  // lit ridge and belly line along the tail
  c.strokeStyle = 'rgba(158,184,138,.34)'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(-20, -60); c.bezierCurveTo(-72, -36, -104, -80, -148, -52); c.bezierCurveTo(-184, -28, -196, -10, -224, -17); c.stroke();
  c.strokeStyle = 'rgba(10,16,12,.5)'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(-30, -40); c.bezierCurveTo(-76, -18, -110, -58, -150, -32); c.bezierCurveTo(-182, -12, -196, 2, -220, -6); c.stroke();
  // overlapping scales along the tail
  c.strokeStyle = 'rgba(12,20,14,.55)'; c.lineWidth = 2.6;
  for (let i = 0; i < 5; i++) {
    const x0 = -36 - i * 34, y0 = -42 + Math.sin(i * 1.7) * 14;
    for (let j = 0; j < 3; j++) { c.beginPath(); c.arc(x0 - j * 9, y0 + j * 10 - 4, 7.5, .5, 2.6); c.stroke(); }
  }
  c.strokeStyle = 'rgba(176,200,156,.3)'; c.lineWidth = 1.4;
  for (let i = 0; i < 7; i++) { const k = i / 7, x = lerp(-40, -196, k), y = -40 + Math.sin(k * 9) * 16; c.beginPath(); c.arc(x, y, 10, 3.5, 4.6); c.stroke(); }
  // bone tail spikes with shaded ivory and cracks
  for (const sp of [[-82, -59, -24], [-112, -70, -28], [-160, -59, -24], [-190, -37, -20]]) {
    c.fillStyle = lgrad(c, sp[0] - 8, sp[1] - 25, sp[0] + 8, sp[1], '#c9b68d', .34, -.42); c.strokeStyle = '#040505'; c.lineWidth = 3.5;
    c.beginPath(); c.moveTo(sp[0] - 10, sp[1]); c.lineTo(sp[0] + sp[2] * .5, sp[1] - 25); c.lineTo(sp[0] + 10, sp[1] + 3); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(88,68,40,.55)'; c.lineWidth = 1.3; line(c, sp[0] - 3, sp[1] - 8, sp[0] + 1, sp[1] - 7); line(c, sp[0] + 1, sp[1] - 15, sp[0] + 5, sp[1] - 13);
  }
  // spade tip with a raised vein
  c.fillStyle = lgrad(c, -256, -34, -214, 2, '#2c3b2e', .24, -.36); c.strokeStyle = '#040505'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(-214, -22); c.lineTo(-256, -34); c.lineTo(-242, -14); c.lineTo(-260, 2); c.lineTo(-218, -2); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(170,196,150,.35)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-220, -15); c.lineTo(-250, -29); c.moveTo(-222, -9); c.lineTo(-250, -8); c.stroke();


  }

  function drawFafnirTorsoShape(c) {
  // ---- serpent torso: gradient scales, banded belly plates and dorsal spines ----
  c.fillStyle = lgrad(c, -56, -124, 56, 2, '#2a3a2d', .22, -.36); c.strokeStyle = '#040505'; c.lineWidth = 5.5;
  c.beginPath();
  c.moveTo(-46, 2); c.bezierCurveTo(-66, -42, -54, -92, -32, -124);
  c.lineTo(32, -124); c.bezierCurveTo(54, -92, 66, -42, 46, 2); c.closePath(); c.fill(); c.stroke();
  // flank scale rows across the body
  c.strokeStyle = 'rgba(8,14,10,.55)'; c.lineWidth = 2.4;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const y = -8 - i * 16, x = s * (35 + (i % 2) * 3);
      c.beginPath(); c.arc(x, y, 8, s > 0 ? 1.6 : -1.8, s > 0 ? 4.6 : 1.3); c.stroke();
    }
  }
  // lit scale edges on the flanks
  c.strokeStyle = 'rgba(176,200,156,.3)'; c.lineWidth = 1.5;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const y = -14 - i * 16, x = s * (40 + (i % 2) * 2);
      c.beginPath(); c.arc(x, y, 9, s > 0 ? 1.9 : -1.6, s > 0 ? 2.6 : .9); c.stroke();
    }
  }
  // soft form shadow down the right flank
  c.fillStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.moveTo(26, -120); c.quadraticCurveTo(46, -64, 34, -2); c.lineTo(46, 2); c.bezierCurveTo(66, -42, 54, -92, 32, -124); c.closePath(); c.fill();


  }

  function drawFafnirBelly(c) {
  // belly plates: shaded ivory-green bands with bevels
  c.fillStyle = lgrad(c, -26, 2, 26, -118, '#7c8062', .26, -.34);
  c.beginPath(); c.moveTo(-26, 2); c.bezierCurveTo(-36, -40, -28, -86, -15, -118); c.lineTo(15, -118); c.bezierCurveTo(28, -86, 36, -40, 26, 2); c.closePath(); c.fill();
  for (let i = 0; i < 8; i++) {
    const y = 0 - i * 15;
    const w = 24 - Math.abs(i - 3) * 1.4;
    c.fillStyle = i % 2 ? 'rgba(255,250,220,.1)' : 'rgba(0,0,0,.1)';
    c.beginPath(); c.moveTo(-w, y - 4); c.quadraticCurveTo(0, y + 2, w, y - 4); c.lineTo(w, y - 10); c.quadraticCurveTo(0, y - 4, -w, y - 10); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(18,24,18,.55)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-w, y); c.quadraticCurveTo(0, y + 6, w, y); c.stroke();
    c.strokeStyle = 'rgba(230,236,200,.32)'; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(-w + 2, y - 1.8); c.quadraticCurveTo(0, y + 4, w - 2, y - 1.8); c.stroke();
  }
  // ragged side edges of the belly
  c.strokeStyle = 'rgba(10,16,12,.5)'; c.lineWidth = 2.4;
  c.beginPath(); c.moveTo(-25, 0); c.bezierCurveTo(-35, -40, -27, -86, -14, -117); c.stroke();
  c.beginPath(); c.moveTo(25, 0); c.bezierCurveTo(35, -40, 27, -86, 14, -117); c.stroke();
  // dorsal spines with shaded ivory
  for (const s of [-1, 1]) {
    for (const sp of [[44, -114, 20, 34], [56, -88, 23, 30], [60, -62, 22, 26]]) {
      c.fillStyle = lgrad(c, s * sp[0], sp[1], s * (sp[0] + sp[2]), sp[1] - sp[3], '#c9b68d', .34, -.42); c.strokeStyle = '#040505'; c.lineWidth = 3.4;
      c.beginPath(); c.moveTo(s * sp[0], sp[1] + 8); c.lineTo(s * (sp[0] + sp[2]), sp[1] - sp[3] + 8); c.lineTo(s * (sp[0] + 6), sp[1] - 12); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(88,68,40,.5)'; c.lineWidth = 1.2; line(c, s * (sp[0] + 7), sp[1] - 6, s * (sp[0] + 11), sp[1] - 5);
    }
  }


  }

  function drawFafnirFissures(c, glow) {
  // glowing chest fissures with branching cracks
  c.save();
  c.shadowColor = FAF.color; c.shadowBlur = 14 + glow * 14;
  c.strokeStyle = rgba(FAF.mid, .55 + glow * .35); c.lineWidth = 4.5;
  c.beginPath(); c.moveTo(-8, -92); c.lineTo(2, -78); c.lineTo(-5, -66); c.lineTo(6, -52); c.lineTo(0, -38); c.moveTo(-5, -66); c.lineTo(-14, -58); c.moveTo(6, -52); c.lineTo(13, -44); c.moveTo(0, -38); c.lineTo(-6, -30); c.stroke();
  c.restore();
  c.strokeStyle = rgba(FAF.hot, .8); c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(-6.6, -89); c.lineTo(1, -78.4); c.lineTo(-4.4, -67); c.lineTo(5.4, -53.6); c.stroke();


  }

  function drawFafnirHead(c, t, mouthOpen) {
  // ---- head (front-on, huge) ----
  c.save(); c.translate(0, -154 + mouthOpen * 2);
  // cheek frills / side horns with a shaded membrane
  c.fillStyle = lgrad(c, -82, -10, -34, 14, '#cdbb93', .32, -.4); c.strokeStyle = '#040505'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(-34, -6); c.quadraticCurveTo(-66, -12, -82, 6); c.quadraticCurveTo(-62, 6, -44, 16); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = lgrad(c, 34, -10, 82, 14, '#cdbb93', .32, -.4);
  c.beginPath(); c.moveTo(34, -6); c.quadraticCurveTo(66, -12, 82, 6); c.quadraticCurveTo(62, 6, 44, 16); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = 'rgba(120,34,24,.5)';
  c.beginPath(); c.moveTo(-42, -2); c.quadraticCurveTo(-60, -4, -72, 4); c.quadraticCurveTo(-58, 4, -44, 8); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(42, -2); c.quadraticCurveTo(60, -4, 72, 4); c.quadraticCurveTo(58, 4, 44, 8); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(92,70,42,.5)'; c.lineWidth = 1.4; line(c, -52, -7, -56, 1); line(c, 52, -7, 56, 1);
  // cranium with a lit crown and shaded cheeks
  c.fillStyle = lgrad(c, -46, -60, 46, 24, '#33473a', .22, -.34); c.strokeStyle = '#040505'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(-46, -12); c.bezierCurveTo(-50, -44, -24, -60, 0, -60); c.bezierCurveTo(24, -60, 50, -44, 46, -12); c.quadraticCurveTo(40, 14, 26, 24); c.lineTo(-26, 24); c.quadraticCurveTo(-40, 14, -46, -12); c.closePath(); c.fill(); c.stroke();
  // forehead scale plates: lit facets and dark seams
  c.fillStyle = 'rgba(198,214,176,.16)';
  c.beginPath(); c.moveTo(-30, -38); c.quadraticCurveTo(-12, -54, 0, -54); c.quadraticCurveTo(-16, -44, -20, -28); c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,.26)';
  c.beginPath(); c.moveTo(18, -56); c.quadraticCurveTo(42, -44, 44, -16); c.lineTo(34, -12); c.quadraticCurveTo(30, -36, 10, -48); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(8,14,10,.6)'; c.lineWidth = 2.4;
  for (const sc of [[-28, -24, 12, -36], [28, -24, 12, -36], [-16, -40, 7, -12], [16, -40, -7, -12]]) { line(c, sc[0] + 6, sc[1], sc[2], sc[3]); }
  // scale arcs on the skull
  c.strokeStyle = 'rgba(176,200,156,.3)'; c.lineWidth = 1.5;
  for (const a of [[-22, -44, 0, -52, 20, -45], [-8, -34, 8, -40, 24, -34]]) { c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo(a[2], a[3], a[4], a[5]); c.stroke(); }
  // brow ridges with a lit upper edge
  c.fillStyle = '#1c2a21'; c.strokeStyle = '#040505'; c.lineWidth = 3.6;
  c.beginPath(); c.moveTo(-42, -26); c.lineTo(-8, -20); c.lineTo(-12, -10); c.lineTo(-38, -12); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(42, -26); c.lineTo(8, -20); c.lineTo(12, -10); c.lineTo(38, -12); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(190,210,170,.35)'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-40, -26); c.quadraticCurveTo(-24, -27, -10, -21.4); c.stroke(); c.beginPath(); c.moveTo(40, -26); c.quadraticCurveTo(24, -27, 10, -21.4); c.stroke();
  // eyes: layered glow, hot core and a vertical slit pupil
  c.save(); c.shadowColor = FAF.color; c.shadowBlur = 20;
  c.fillStyle = FAF.mid;
  c.beginPath(); c.ellipse(-23, -17, 10, 4.6, .14, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(23, -17, 10, 4.6, -.14, 0, TAU); c.fill();
  c.restore();
  c.fillStyle = FAF.hot;
  c.beginPath(); c.ellipse(-22, -17, 6.4, 2.6, .14, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(22, -17, 6.4, 2.6, -.14, 0, TAU); c.fill();
  c.fillStyle = '#0a0d06'; c.beginPath(); c.ellipse(-23, -17, 2.2, 4.8, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(23, -17, 2.2, 4.8, 0, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.arc(-25.6, -18.6, 1.2, 0, TAU); c.fill(); c.beginPath(); c.arc(20.4, -18.6, 1.2, 0, TAU); c.fill();
  // snout bridge with ridges, scales and a soft highlight
  c.fillStyle = lgrad(c, -26, -10, 28, 24, '#3d5544', .2, -.3); c.strokeStyle = '#040505'; c.lineWidth = 4.5;
  c.beginPath(); c.moveTo(-22, -10); c.quadraticCurveTo(0, -20, 22, -10); c.lineTo(28, 22); c.quadraticCurveTo(0, 32, -28, 22); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(190,205,170,.16)'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(-10, -8); c.lineTo(-14, 12); c.stroke();
  c.fillStyle = 'rgba(206,222,186,.22)'; c.beginPath(); c.ellipse(-9, -2, 5, 8, .2, 0, TAU); c.fill();
  c.strokeStyle = 'rgba(8,14,10,.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-24, 4); c.quadraticCurveTo(-16, 8, -12, 16); c.stroke(); c.beginPath(); c.moveTo(24, 4); c.quadraticCurveTo(16, 8, 12, 16); c.stroke();
  // nostrils
  c.fillStyle = '#0a0d09'; c.beginPath(); c.ellipse(-10, 12, 4.4, 3.2, .3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(10, 12, 4.4, 3.2, -.3, 0, TAU); c.fill();
  c.fillStyle = 'rgba(190,210,170,.3)'; c.beginPath(); c.ellipse(-11, 10.6, 2.4, 1.2, .3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(9, 10.6, 2.4, 1.2, -.3, 0, TAU); c.fill();

  // mouth cavity (grows with breath)
  const open = 8 + mouthOpen * 16;
  c.save();
  c.fillStyle = lgrad(c, 0, 22, 0, 44 + open, '#5a1d16', -.25, -.62); c.strokeStyle = '#040505'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(-27, 24); c.quadraticCurveTo(0, 30 + open * .3, 27, 24); c.quadraticCurveTo(20, 30 + open, 0, 34 + open); c.quadraticCurveTo(-20, 30 + open, -27, 24); c.closePath(); c.fill(); c.stroke();
  // tongue
  c.fillStyle = lgrad(c, 0, 30, 0, 38 + open, '#7a2a22', .2, -.3);
  c.beginPath(); c.moveTo(-11, 33 + open * .7); c.quadraticCurveTo(0, 27 + open * .6, 11, 33 + open * .7); c.quadraticCurveTo(0, 37 + open * .9, -11, 33 + open * .7); c.closePath(); c.fill();
  // inner fire
  c.save(); c.globalCompositeOperation = 'lighter';
  const ig = c.createRadialGradient(0, 31 + open * .5, 2, 0, 31 + open * .5, 34 + open);
  ig.addColorStop(0, `rgba(255,220,200,${.5 + mouthOpen * .45})`); ig.addColorStop(.4, `rgba(214,40,40,${.35 + mouthOpen * .35})`); ig.addColorStop(1, 'rgba(120,20,20,0)');
  c.fillStyle = ig; c.beginPath(); c.ellipse(0, 31 + open * .5, 36, 18 + open * .7, 0, 0, TAU); c.fill();
  c.restore();
  // dark gum line
  c.strokeStyle = 'rgba(20,6,6,.75)'; c.lineWidth = 2.4;
  c.beginPath(); c.moveTo(-25, 25.4); c.quadraticCurveTo(0, 31 + open * .3, 25, 25.4); c.stroke();
  // upper fangs with shaded ivory
  for (const f of [[-23, 24, 8, 20], [23, 24, -8, 20], [-13, 27, 4, 10], [13, 27, -4, 10]]) {
    c.fillStyle = lgrad(c, f[0] - 4, f[1], f[0] + f[2] * .5, f[1] + f[3], '#e3d5b0', .34, -.36); c.strokeStyle = '#040505'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(f[0] - 4.5, f[1]); c.lineTo(f[0] + f[2] * .5, f[1] + f[3]); c.lineTo(f[0] + 4.5, f[1]); c.closePath(); c.fill(); c.stroke();
  }
  // lower jaw with a lit top and chin folds
  c.fillStyle = lgrad(c, -24, 31 + open, 24, 47 + open, '#59654e', .22, -.34); c.strokeStyle = '#040505'; c.lineWidth = 4.5;
  c.beginPath(); c.moveTo(-24, 31 + open); c.quadraticCurveTo(0, 38 + open, 24, 31 + open); c.lineTo(19, 42 + open); c.quadraticCurveTo(0, 47 + open, -19, 42 + open); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(206,222,186,.3)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-16, 35.4 + open); c.quadraticCurveTo(0, 40 + open, 16, 35.4 + open); c.stroke();
  c.strokeStyle = 'rgba(8,14,10,.5)'; c.lineWidth = 1.8;
  for (const jx of [-9, 0, 9]) line(c, jx, 39 + open * .9, jx * .8, 44 + open * .8);
  // lower teeth
  for (const f of [[-16, 36 + open, 8], [16, 36 + open, 8], [-6, 39 + open, 6], [6, 39 + open, 6]]) {
    c.fillStyle = lgrad(c, f[0] - 3, f[1] - f[2], f[0] + 3, f[1], '#e3d5b0', .3, -.34); c.strokeStyle = '#040505'; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(f[0] - 4, f[1]); c.lineTo(f[0], f[1] - f[2]); c.lineTo(f[0] + 4, f[1]); c.closePath(); c.fill(); c.stroke();
  }
  c.restore();

  // faint smoke curling from the nostrils
  c.fillStyle = 'rgba(200,214,196,.09)';
  const smoke = Math.sin(t * 1.6) * 2;
  c.beginPath(); c.ellipse(-13 + smoke, 2 - ((t * 14) % 22), 7, 4, -.4, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(13 - smoke, 4 - ((t * 12 + 11) % 22), 6, 3.4, .4, 0, TAU); c.fill();

  // huge swept-back horns with gradient, growth rings and lit edges
  c.fillStyle = lgrad(c, -92, -122, -8, -62, '#cdbb93', .34, -.42); c.strokeStyle = '#040505'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(-26, -48); c.bezierCurveTo(-48, -62, -78, -86, -92, -122); c.bezierCurveTo(-64, -100, -34, -82, -8, -62); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = lgrad(c, 8, -62, 92, -122, '#cdbb93', .34, -.42);
  c.beginPath(); c.moveTo(26, -48); c.bezierCurveTo(48, -62, 78, -86, 92, -122); c.bezierCurveTo(64, -100, 34, -82, 8, -62); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(80,62,38,.55)'; c.lineWidth = 2.6;
  for (const h of [[-38, -62, -48, -74], [-54, -76, -64, -92], [38, -62, 48, -74], [54, -76, 64, -92], [-70, -92, -78, -106], [70, -92, 78, -106]]) { line(c, h[0], h[1], h[2], h[3]); }
  c.strokeStyle = 'rgba(255,248,226,.5)'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-86, -116); c.quadraticCurveTo(-72, -92, -34, -68); c.stroke();
  c.beginPath(); c.moveTo(86, -116); c.quadraticCurveTo(72, -92, 34, -68); c.stroke();
  // small nose horn
  c.fillStyle = lgrad(c, -7, -54, 8, -34, '#c9b68d', .34, -.4); c.strokeStyle = '#040505'; c.lineWidth = 3.2;
  c.beginPath(); c.moveTo(-7, -34); c.lineTo(0, -54); c.lineTo(8, -34); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(255,248,226,.45)'; c.lineWidth = 1.2; line(c, -1, -50, -4.4, -37);
  // bone brow spikes
  c.fillStyle = lgrad(c, -58, -40, -34, -26, '#d3c199', .3, -.36); c.strokeStyle = '#040505'; c.lineWidth = 3.2;
  c.beginPath(); c.moveTo(-42, -26); c.lineTo(-58, -40); c.lineTo(-34, -34); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(42, -26); c.lineTo(58, -40); c.lineTo(34, -34); c.closePath(); c.fill(); c.stroke();
  c.restore();


  }

  function drawFafnirEmbers(c, b, t) {
  // phase-2 embers rising off the body
  if (b.phase === 2) {
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      const k = ((t * (.35 + i * .03) + i * .19) % 1);
      const ex = Math.sin(i * 4.1 + t * .7) * (42 + i * 3), ey = -10 - k * 200;
      c.fillStyle = `rgba(255,110,90,${(1 - k) * .75})`;
      c.beginPath(); c.arc(ex, ey, 2.2 - k, 0, TAU); c.fill();
    }
    c.restore();
  }

  }

  function drawFafnir(c, b, t) {
    const pose = fafnirPose(b, t);
    const fx = pose.fx, bob = pose.bob, flap = pose.flap, glow = pose.glow, mouthOpen = pose.mouthOpen;
    c.save();
    c.translate(0, -bob);
    c.scale(fx, 1); c.lineJoin = 'round'; c.lineCap = 'round';
    drawFafnirWings(c, flap);
    drawFafnirTail(c);
    drawFafnirTorsoShape(c);
    drawFafnirBelly(c);
    drawFafnirFissures(c, glow);
    drawFafnirHead(c, t, mouthOpen);
    drawFafnirEmbers(c, b, t);
    c.restore();
  }

  /* ============================================================
     BOSS WRAPPER + BREATH
     ============================================================ */
  let clockT = 0;

  function drawBossAura(c, b, t) {
    if (b.phase !== 2 || b.state === 'dying') return;
    const col = b.aura || (b.key === 'fafnir' ? FAF.color : '#ff7a33');
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.translate(b.x, b.y + 3); c.scale(1, GYS);
    const rad = (b.auraR || (b.key === 'syldr' ? 88 : 118)) + Math.sin(t * 5) * 7;
    const g = c.createRadialGradient(0, 0, rad * .2, 0, 0, rad);
    g.addColorStop(0, rgba(col, .26)); g.addColorStop(.55, rgba(col, .13)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rad, 0, TAU); c.fill();
    c.strokeStyle = rgba(col, .28 + .12 * Math.sin(t * 6)); c.lineWidth = 5;
    c.beginPath(); c.arc(0, 0, rad * .8 + Math.sin(t * 3) * 6, 0, TAU); c.stroke();
    c.restore();
  }

  // While the boss spawns in it is immune. No sphere or ward is drawn around
  // the body: only a clear SPAWNING label so the player knows not to waste hits.
  function drawSpawnShield(c, b, t) {
    const col = b.aura || b.color || '#7fd6ff';
    const pulse = .5 + .5 * Math.sin(t * 6);
    c.save();
    c.globalAlpha = 1;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const ly = -170;
    c.font = '400 34px ' + PIXEL_FONT;
    c.strokeStyle = 'rgba(4,6,8,.94)'; c.lineWidth = 7;
    c.strokeText('SPAWNING', 0, ly);
    c.fillStyle = `rgba(214,242,255,${.78 + .22 * pulse})`;
    c.fillText('SPAWNING', 0, ly);
    c.font = '400 22px ' + PIXEL_FONT;
    c.strokeText('IMMUNE TO DAMAGE', 0, ly + 23);
    c.fillStyle = rgba(col, .95); c.fillText('IMMUNE TO DAMAGE', 0, ly + 23);
    c.restore();
  }

  // 50% transformation immunity cue. Drawn while the trigger is pending or
  // the rage cast runs, from the host-synced tfImmune flag (so guests see the
  // same cue). It does not change the transformation overlays or hit areas.
  function drawTransformShield(c, b, t) {
    const col = b.aura || b.color || '#ffd27a';
    const pulse = .5 + .5 * Math.sin(t * 8);
    c.save();
    c.globalAlpha = 1;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const ly = -178;
    c.font = '400 34px ' + PIXEL_FONT;
    c.strokeStyle = 'rgba(4,6,8,.94)'; c.lineWidth = 7;
    c.strokeText('TRANSFORMING', 0, ly);
    c.fillStyle = `rgba(255,232,176,${.8 + .2 * pulse})`;
    c.fillText('TRANSFORMING', 0, ly);
    c.font = '400 22px ' + PIXEL_FONT;
    c.strokeText('IMMUNE TO DAMAGE', 0, ly + 23);
    c.fillStyle = rgba(col, .95); c.fillText('IMMUNE TO DAMAGE', 0, ly + 23);
    c.restore();
  }
  function drawBossImmuneLabel(c, b, t) {
    if (b.state === 'intro') drawSpawnShield(c, b, t);
    else if (b.tfImmune) drawTransformShield(c, b, t);
  }

  /* ============================================================
     BOSS SPAWN THEMES — one entrance per boss, drawn from the
     synced boss key and intro clock so every co-op client shows
     the same animation. No sphere, no fire ring, no hot ground ring.
     ============================================================ */
  const SPAWN_T = 1.35;
  function sph(i, k) { const x = Math.sin(i * 127.1 + (k || 0) * 311.7) * 43758.5453; return x - Math.floor(x); }
  function softBlob(c, x, y, rx, ry, col, a) {
    c.save(); c.translate(x, y); c.scale(1, ry / rx);
    const g = c.createRadialGradient(0, 0, rx * .1, 0, 0, rx);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(.6, rgba(col, a * .55)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, TAU); c.fill(); c.restore();
  }
  function dustPuff(c, x, y, r, col, a) {
    const g = c.createRadialGradient(x, y, r * .15, x, y, r);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  function spArc(p, a, r0, r1) { const e = easeOut(clamp(p, 0, 1)); return r0 + (r1 - r0) * e; }
  function spFlyY(p, h) { return -Math.sin(clamp(p, 0, 1) * Math.PI) * h; }

  function spawnSkarnMound(c, fade, R) {
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 6, R * 1.7, R * 1.05, '#3a2a1c', .85 * fade);
    softBlob(c, 0, 4, R * 1.1, R * .62, '#5a422b', .7 * fade);
    c.restore();
  }

  function spawnSkarnSkeleton(c, p, fade, R, fx) {
    // A real skeleton rises from the dirt on the left and throws a bone.
    // The clip keeps its feet hidden until it clears the grave mound.
    const rise = easeOut(clamp(p * 1.3, 0, 1));
    const frame = Math.min(8, Math.floor(clamp(p * 1.15, 0, .999) * 9));
    c.save();
    c.beginPath(); c.rect(-340, -420, 680, 424); c.clip();
    c.globalAlpha = fade * clamp(p * 2.6, 0, 1);
    fx.draw(c, 'skarn_skeleton', -R * 1.02, -60 * rise, { frame: frame, scale: .8, alpha: 1 });
    c.restore();
  }

  function spawnSkarnBones(c, p, fade, R, fx, realBones) {
    // Native long axis of the four single-bone frames (diagonal, flat,
    // diagonal, upright), so every bone can stand up from the dirt.
    const boneFix = [Math.PI * .25, Math.PI * .5, -Math.PI * .25, 0];
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + .4, d = R * (1.05 + sph(i, 1) * .35) * easeOut(p);
      const bx = Math.cos(a) * d, by = Math.sin(a) * d * GYS + 4;
      const rise = easeOut(clamp(p * 1.4 - i * .05, 0, 1));
      const len = 26 + sph(i, 2) * 20, ang = -Math.PI * .5 + Math.cos(a) * .55;
      if (realBones) {
        const sc = (len + 16) / 64;
        const rot = boneFix[i % 4] + Math.cos(a) * .55 + (sph(i, 7) - .5) * .5;
        c.save(); c.globalAlpha = fade;
        fx.draw(c, 'skarn_bone', bx, by - len * .5 * rise - 6, { frame: i % 4, rot: rot, scale: sc, alpha: 1 });
        c.restore();
        continue;
      }
      c.save(); c.translate(bx, by); c.rotate(ang); c.globalAlpha = fade;
      c.translate(0, len * (1 - rise));
      c.strokeStyle = '#3c2f21'; c.lineWidth = 11; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -len); c.stroke();
      c.strokeStyle = '#eadcae'; c.lineWidth = 7; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -len); c.stroke();
      c.fillStyle = '#f6efd2'; c.strokeStyle = '#4a3b2c'; c.lineWidth = 2;
      for (const sx of [-5, 5]) { c.beginPath(); c.arc(sx, -len, 5, 0, TAU); c.fill(); c.stroke(); }
      c.restore();
    }
  }

  function spawnSkarnClods(c, p, fade, R) {
    for (let i = 0; i < 16; i++) {
      const a = sph(i, 3) * TAU, d = spArc(p, a, R * .4, R * (1.1 + sph(i, 4) * .9));
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + spFlyY(p, 80 + sph(i, 5) * 70) - 6 * p;
      const s = 3 + sph(i, 6) * 5;
      c.save(); c.translate(x, y); c.rotate(a + p * 5); c.globalAlpha = fade;
      c.fillStyle = i % 3 ? '#4a3826' : '#6d5338'; c.strokeStyle = '#241a11'; c.lineWidth = 1.5;
      c.fillRect(-s, -s * .7, s * 2, s * 1.4); c.strokeRect(-s, -s * .7, s * 2, s * 1.4);
      c.restore();
    }
  }

  function spawnSkarnDust(c, p, fade, R) {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + .9;
      dustPuff(c, Math.cos(a) * R * 1.3 * (0.4 + p), Math.sin(a) * R * .8 * (0.4 + p) - 6 - p * 16, 26 + p * 22, '#8b7862', .32 * fade);
    }
  }

  function spawnSkarn(c, it, p, fade, R) {
    // Grave dirt mound, flying clods, real bones and a skeleton omen clawing
    // up beside Skarn. The bone and skeleton sprites come from r0ar's CC0
    // Skeleton Sprite pack; the old vector bones remain only as a fallback.
    spawnSkarnMound(c, fade, R);
    const fx = IB.BossFx;
    const realBones = !!(fx && fx.ready && fx.ready('skarn_bone'));
    const realSkel = !!(fx && fx.ready && fx.ready('skarn_skeleton'));
    if (realSkel) spawnSkarnSkeleton(c, p, fade, R, fx);
    spawnSkarnBones(c, p, fade, R, fx, realBones);
    spawnSkarnClods(c, p, fade, R);
    spawnSkarnDust(c, p, fade, R);
  }

  function spawnSyldr(c, it, p, fade, R) {
    // Hearth embers and ash: glowing coals, rising embers and flame tongues.
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 4, R * 1.8, R * 1.0, SYL.deep, .45 * fade);
    softBlob(c, 0, 4, R * 1.0, R * .55, SYL.mid, .5 * fade);
    c.fillStyle = rgba('#1a0f0a', .8 * fade);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, d = R * (.4 + sph(i, 1) * .8);
      c.beginPath(); c.ellipse(Math.cos(a) * d, Math.sin(a) * d * .5, 7 + sph(i, 2) * 9, 4 + sph(i, 3) * 4, a, 0, TAU); c.fill();
    }
    c.restore();
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + .3, d = R * (.9 + sph(i, 4) * .35);
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + 2;
      const fl = (.55 + .45 * Math.sin(it * 16 + i * 2.1)) * easeOut(clamp(p * 1.5, 0, 1)) * fade;
      if (fl <= .02) continue;
      const h = (34 + sph(i, 5) * 40) * fl, w = 12 + sph(i, 6) * 8;
      c.save(); c.globalCompositeOperation = 'lighter';
      const g = c.createLinearGradient(0, y, 0, y - h);
      g.addColorStop(0, rgba(SYL.hot, .78 * fl)); g.addColorStop(.5, rgba(SYL.color, .62 * fl)); g.addColorStop(1, rgba(SYL.deep, 0));
      c.fillStyle = g; c.beginPath(); c.moveTo(x - w, y); c.quadraticCurveTo(x - w * .5, y - h * .6, x + Math.sin(it * 19 + i) * 5, y - h); c.quadraticCurveTo(x + w * .5, y - h * .55, x + w, y); c.closePath(); c.fill();
      c.restore();
    }
    for (let i = 0; i < 40; i++) {
      const ph = (it * (1.2 + sph(i, 7) * .7) + sph(i, 8)) % 1;
      const a = i * 2.399 + it * 1.6 + sph(i, 9) * 2;
      const r = R * (.25 + sph(i, 10) * 1.15) * (.7 + ph * .5);
      const x = Math.cos(a) * r, y = Math.sin(a) * r * GYS - ph * (150 + sph(i, 11) * 70);
      const s = (2.2 + sph(i, 12) * 3.8) * (1 - ph * .6);
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = fade * Math.sin(ph * Math.PI) * .95;
      c.fillStyle = i % 4 === 0 ? '#ffffff' : (i % 3 === 0 ? SYL.hot : SYL.color);
      c.beginPath(); c.arc(x, y, Math.max(.8, s), 0, TAU); c.fill(); c.restore();
    }
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + .8, r = R * (0.5 + p * .9);
      dustPuff(c, Math.cos(a) * r, Math.sin(a) * r * GYS - 30 - p * 46, 34 + p * 26, i % 2 ? '#4a3f3a' : '#6b5548', .42 * fade);
    }
  }

  function spawnVargr(c, it, p, fade, R) {
    // Winter frost: rime patch, splintered ice shards and a snow flurry.
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 4, R * 1.9, R * 1.05, '#8fd8ff', .34 * fade);
    softBlob(c, 0, 2, R * 1.1, R * .55, '#e8fbff', .46 * fade);
    for (let i = 0; i < 10; i++) {
      const a = i * 2.3 + .5, d = R * (.35 + sph(i, 1) * .9);
      c.strokeStyle = rgba('#dff6ff', .55 * fade); c.lineWidth = 2;
      const x = Math.cos(a) * d, y = Math.sin(a) * d * .5;
      c.beginPath(); c.moveTo(x - 10, y); c.lineTo(x, y - 4); c.lineTo(x + 12, y + 2); c.moveTo(x, y - 4); c.lineTo(x + 5, y - 11); c.stroke();
    }
    c.restore();
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU + .2, d = R * (.85 + sph(i, 2) * .55);
      const rise = easeOut(clamp(p * 1.5 - i * .04, 0, 1));
      const h = (34 + sph(i, 3) * 46) * rise, w = 9 + sph(i, 4) * 8;
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + 4;
      if (h < 2) continue;
      c.save(); c.translate(x, y); c.rotate(Math.cos(a) * .35 + (sph(i, 5) - .5) * .3); c.globalAlpha = fade;
      const g = c.createLinearGradient(0, 0, 0, -h);
      g.addColorStop(0, '#6fc4ef'); g.addColorStop(.55, '#bfeaff'); g.addColorStop(1, '#ffffff');
      c.fillStyle = g; c.strokeStyle = 'rgba(20,44,66,.8)'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(-w, 0); c.lineTo(w * .25, -h); c.lineTo(w, 0); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(0, -h * .15); c.lineTo(w * .2, -h * .8); c.stroke();
      c.restore();
    }
    for (let i = 0; i < 26; i++) {
      const ph = (it * (.9 + sph(i, 6) * .6) + sph(i, 7)) % 1;
      const a = i * 2.399 + it * 1.2 + sph(i, 8) * 2;
      const r = R * (.2 + sph(i, 9) * 1.05) * (.55 + ph * .8);
      const x = Math.cos(a) * r, y = Math.sin(a) * r * GYS + 8 - ph * (130 + sph(i, 10) * 70);
      const s = 2 + sph(i, 11) * 3.6;
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = fade * Math.sin(ph * Math.PI) * .9;
      c.fillStyle = i % 3 ? '#dff6ff' : '#9fe6ff';
      if (i % 4 === 0) {
        c.strokeStyle = '#eafaff'; c.lineWidth = 1.6; const q = s * 1.5;
        c.beginPath(); c.moveTo(x - q, y); c.lineTo(x + q, y); c.moveTo(x, y - q); c.lineTo(x, y + q); c.moveTo(x - q * .6, y - q * .6); c.lineTo(x + q * .6, y + q * .6); c.moveTo(x + q * .6, y - q * .6); c.lineTo(x - q * .6, y + q * .6); c.stroke();
      } else { c.beginPath(); c.arc(x, y, Math.max(.8, s), 0, TAU); c.fill(); }
      c.restore();
    }
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + .5, r = R * (.5 + p * .9);
      dustPuff(c, Math.cos(a) * r, Math.sin(a) * r * GYS - 14 - p * 30, 32 + p * 24, '#bfe9ff', .26 * fade);
    }
  }

  function scalePlate(c, x, y, s, rot, col, hi, a) {
    c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = a;
    c.fillStyle = col; c.strokeStyle = 'rgba(10,26,10,.85)'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(0, -s); c.quadraticCurveTo(s * .95, -s * .15, 0, s); c.quadraticCurveTo(-s * .95, -s * .15, 0, -s); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = rgba(hi, .8); c.lineWidth = 1.8; c.beginPath(); c.moveTo(0, -s * .7); c.quadraticCurveTo(s * .42, -s * .1, 0, s * .55); c.stroke();
    c.restore();
  }
  function spawnFafnir(c, it, p, fade, R) {
    // Gravewyrm scales and acid: shed scale plates burst out over green mire.
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 4, R * 1.9, R * 1.0, FAF.deep, .45 * fade);
    softBlob(c, 0, 3, R * 1.1, R * .58, FAF.color, .3 * fade);
    for (let i = 0; i < 8; i++) {
      const a = i * 2.2 + .7, d = R * (.35 + sph(i, 1) * .9);
      const b = .5 + .5 * Math.sin(it * 9 + i * 1.7);
      c.fillStyle = rgba(FAF.hot, .5 * b * fade); c.strokeStyle = rgba(FAF.dark, .7 * fade); c.lineWidth = 1.6;
      c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d * .5, 3 + sph(i, 2) * 5 * b, 0, TAU); c.fill(); c.stroke();
    }
    c.restore();
    for (let i = 0; i < 12; i++) {
      const a = i * 2.399 + .3, d = spArc(p, a, R * .35, R * (1.05 + sph(i, 3) * .85));
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + spFlyY(p, 70 + sph(i, 4) * 80) - 4;
      const s = 13 + sph(i, 5) * 13;
      scalePlate(c, x, y, s, a + p * (2.5 + sph(i, 6) * 2), i % 3 === 0 ? FAF.deep : FAF.color, i % 2 ? FAF.hot : FAF.mid, fade * (1 - p * .15));
    }
    for (let i = 0; i < 10; i++) {
      const a = sph(i, 7) * TAU, d = R * (.25 + sph(i, 8) * .95);
      const ph = (it * (.7 + sph(i, 9) * .5) + sph(i, 10)) % 1;
      dustPuff(c, Math.cos(a) * d, Math.sin(a) * d * GYS - ph * (70 + sph(i, 11) * 50), 16 + ph * 20, i % 2 ? FAF.color : FAF.smoke, .34 * (1 - ph) * fade);
    }
  }

  function chainLink(c, x, y, ang, s, col, hi, a) {
    c.save(); c.translate(x, y); c.rotate(ang); c.globalAlpha = a;
    c.strokeStyle = 'rgba(8,14,12,.9)'; c.lineWidth = 5.5; c.beginPath(); c.ellipse(0, 0, s, s * .56, 0, 0, TAU); c.stroke();
    c.strokeStyle = col; c.lineWidth = 2.8; c.beginPath(); c.ellipse(0, 0, s, s * .56, 0, 0, TAU); c.stroke();
    c.strokeStyle = rgba(hi, .75); c.lineWidth = 1.2; c.beginPath(); c.ellipse(-s * .12, -s * .1, s * .7, s * .36, 0, Math.PI * 1.05, Math.PI * 1.75); c.stroke();
    c.restore();
  }
  function spawnMordredWater(c, p, fade, R) {
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 4, R * 1.9, R * 1.0, '#1e5a52', .55 * fade);
    softBlob(c, 0, 3, R * 1.1, R * .58, '#5fe0c8', .3 * fade);
    c.strokeStyle = rgba('#5fe0c8', .5 * fade); c.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const rr = R * (.45 + i * .36) * easeOut(p);
      c.beginPath(); c.ellipse(0, 4, rr, rr * .46, 0, .2, Math.PI - .2); c.stroke();
    }
    c.restore();
  }

  function spawnMordredKelp(c, it, p, fade, R) {
    for (let s = 0; s < 5; s++) {
      const side = s % 2 ? 1 : -1, a = (s / 5) * TAU + side * .25 + .3;
      const d = R * (1.0 + sph(s, 1) * .45);
      const bx = Math.cos(a) * d, by = Math.sin(a) * d * GYS + 4;
      const rise = easeOut(clamp(p * 1.5 - s * .07, 0, 1));
      const len = (40 + sph(s, 2) * 34) * rise;
      if (len < 3) continue;
      c.save(); c.translate(bx, by); c.globalAlpha = fade;
      c.strokeStyle = '#16382f'; c.lineWidth = 9; c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(side * 12, -len * .55, side * -8 + Math.sin(it * 4 + s) * 6, -len); c.stroke();
      c.strokeStyle = '#3f8a58'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(side * 12, -len * .55, side * -8 + Math.sin(it * 4 + s) * 6, -len); c.stroke();
      c.strokeStyle = '#a8c060'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(side * 12, -len * .55, side * -8 + Math.sin(it * 4 + s) * 6, -len); c.stroke();
      c.restore();
    }
  }

  function drawMordredChainLink(c, x, y, ang, odd, fade) {
    const rot = ang + (odd ? Math.PI * .5 : 0);
    chainLink(c, x, y, rot, 12, odd ? '#8f9a86' : '#a8a394', odd ? '#ffe6a8' : '#d7f2e2', fade);
  }

  function spawnMordredChains(c, p, fade, R) {
    for (let s = 0; s < 4; s++) {
      const dir = s < 2 ? -1 : 1, up = s % 2 ? 1 : -1;
      const a = dir * (0.55 + sph(s, 3) * .55) + (up > 0 ? 0 : Math.PI);
      const reach = R * (1.15 + sph(s, 4) * .55);
      const n = 7;
      for (let j = 0; j < n; j++) {
        const k = j / (n - 1);
        const grow = clamp((p * 1.5 - k * .55) / .45, 0, 1);
        if (grow <= 0) continue;
        const d = reach * easeOut(k) * grow;
        const x = Math.cos(a) * d * 1.05 + dir * Math.sin(k * 3.1 + s) * 16;
        const y = Math.sin(a) * d * GYS - Math.sin(k * Math.PI) * (60 + sph(s, 5) * 40) * grow + 6;
        const ang = a + Math.sin(k * 3.1 + s) * .6;
        drawMordredChainLink(c, x, y, ang, j % 2, fade);
      }
    }
  }

  function spawnMordredDroplets(c, p, fade, R) {
    for (let i = 0; i < 14; i++) {
      const a = sph(i, 6) * TAU, d = spArc(p, a, R * .3, R * (1.0 + sph(i, 7) * .8));
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + spFlyY(p, 60 + sph(i, 8) * 60);
      c.save(); c.globalAlpha = fade * .8; c.fillStyle = i % 3 ? '#a8f0e0' : '#5fe0c8';
      c.beginPath(); c.ellipse(x, y, 3 + sph(i, 9) * 3, 4.5 + sph(i, 9) * 4, a, 0, TAU); c.fill(); c.restore();
    }
  }

  function spawnMordred(c, it, p, fade, R) {
    // Drowned king: black water, kelp fronds and heavy rusted chains rising.
    spawnMordredWater(c, p, fade, R);
    spawnMordredKelp(c, it, p, fade, R);
    spawnMordredChains(c, p, fade, R);
    spawnMordredDroplets(c, p, fade, R);
  }

  function spawnRanBasin(c, fade, R) {
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 4, R * 1.9, R * 1.05, '#2f8fbf', .5 * fade);
    softBlob(c, 0, 3, R * 1.1, R * .56, '#bff0ff', .38 * fade);
    c.restore();
  }

  function spawnRanSpouts(c, p, fade, R) {
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + .35, d = R * (.95 + sph(i, 1) * .45);
      const rise = easeOut(clamp(p * 1.5 - i * .05, 0, 1));
      const h = (28 + sph(i, 2) * 36) * rise, w = 8 + sph(i, 3) * 8;
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + 2;
      if (h < 2) continue;
      c.save(); c.translate(x, y); c.rotate(Math.cos(a) * .3); c.globalAlpha = fade;
      const g = c.createLinearGradient(0, 0, 0, -h);
      g.addColorStop(0, '#3fa9d8'); g.addColorStop(.6, '#a8ecff'); g.addColorStop(1, '#f4ffff');
      c.fillStyle = g; c.strokeStyle = 'rgba(8,32,52,.8)'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(-w, 0); c.lineTo(w * .18, -h); c.lineTo(w, 0); c.closePath(); c.fill(); c.stroke();
      c.restore();
    }
  }

  function spawnRanColumns(c, p, fade, R) {
    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * TAU + .8, reach = R * (1.1 + s * .22);
      c.save(); c.globalCompositeOperation = 'lighter';
      for (let j = 0; j < 16; j++) {
        const k = j / 15, grow = clamp(p * 1.5 - k * .35, 0, 1);
        if (grow <= 0) continue;
        const d = reach * easeOut(k) * grow;
        const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS * .55 - Math.sin(k * Math.PI) * (120 + s * 26) * easeOut(grow);
        c.globalAlpha = fade * (1 - k * .55);
        c.fillStyle = j % 3 === 0 ? '#f4ffff' : (j % 2 ? '#9fe6ff' : '#4fd0ff');
        c.beginPath(); c.ellipse(x, y, 4.4 - k * 2, 8 - k * 3.6, 0, 0, TAU); c.fill();
      }
      c.restore();
    }
  }

  function spawnRanDroplets(c, p, fade, R) {
    for (let i = 0; i < 18; i++) {
      const a = sph(i, 4) * TAU, d = spArc(p, a, R * .3, R * (1.0 + sph(i, 5) * .8));
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + spFlyY(p, 80 + sph(i, 6) * 70);
      c.save(); c.globalAlpha = fade * .85;
      if (i % 4 === 0) {
        c.translate(x, y); c.rotate(a); c.fillStyle = '#e8fbff'; c.strokeStyle = 'rgba(16,52,76,.8)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(-6, 0); c.lineTo(0, -4); c.lineTo(6, 0); c.lineTo(0, 4); c.closePath(); c.fill(); c.stroke();
      } else { c.fillStyle = i % 2 ? '#bff0ff' : '#4fd0ff'; c.beginPath(); c.ellipse(x, y, 3, 4.6, a, 0, TAU); c.fill(); }
      c.restore();
    }
  }

  function spawnRanDust(c, p, fade, R) {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + .6, r = R * (.5 + p * .8);
      dustPuff(c, Math.cos(a) * r, Math.sin(a) * r * GYS - 18 - p * 34, 34 + p * 22, '#bfeaff', .24 * fade);
    }
  }

  function spawnRan(c, it, p, fade, R) {
    // Tide-weaver: twin water spouts, spray and frozen spray flecks.
    spawnRanBasin(c, fade, R);
    spawnRanSpouts(c, p, fade, R);
    spawnRanColumns(c, p, fade, R);
    spawnRanDroplets(c, p, fade, R);
    spawnRanDust(c, p, fade, R);
  }

  function spawnEirvig(c, it, p, fade, R) {
    // Doomspire herald: crimson glow and columns of rising rune glyphs.
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 4, R * 1.8, R * 1.0, '#ff3b2e', .36 * fade);
    softBlob(c, 0, 3, R * 1.0, R * .55, '#ffd27a', .26 * fade);
    c.restore();
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + .7 + it * .4, d = R * (.55 + sph(i, 1) * .55);
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS;
      const h = (130 + sph(i, 2) * 70) * easeOut(clamp(p * 1.5, 0, 1));
      c.save(); c.globalCompositeOperation = 'lighter';
      const g = c.createLinearGradient(0, y, 0, y - h);
      g.addColorStop(0, rgba('#ff6a4a', .5 * fade)); g.addColorStop(1, rgba('#ffd27a', 0));
      c.strokeStyle = g; c.lineWidth = 5 + sph(i, 3) * 4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(it * 5 + i) * 6, y - h); c.stroke();
      c.restore();
    }
    for (let i = 0; i < 20; i++) {
      const ph = (it * (1.0 + sph(i, 4) * .5) + sph(i, 5)) % 1;
      const a = i * 2.399 + it * 1.1 + sph(i, 6) * 1.6;
      const r = R * (1.0 + sph(i, 7) * 1.5) * (.85 + ph * .25);
      const x = Math.cos(a) * r, y = Math.sin(a) * r * GYS + 8 - ph * (170 + sph(i, 8) * 60);
      const s = 9 + sph(i, 9) * 8;
      const al = fade * Math.sin(ph * Math.PI);
      c.save(); c.globalAlpha = al; c.lineCap = 'round'; c.lineJoin = 'round';
      c.strokeStyle = 'rgba(20,4,3,.85)'; c.lineWidth = 5.4; runeGlyph(c, x, y, s, i);
      c.strokeStyle = i % 3 === 0 ? '#ffe9b8' : '#ffd27a'; c.lineWidth = 2.6; runeGlyph(c, x, y, s, i);
      c.restore();
    }
    for (let i = 0; i < 14; i++) {
      const ph = (it * (1.3 + sph(i, 10) * .6) + sph(i, 11)) % 1;
      const a = i * 2.399 + it * 2.0, r = R * (.3 + sph(i, 12) * .85);
      const x = Math.cos(a) * r, y = Math.sin(a) * r * GYS - ph * 120;
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = fade * Math.sin(ph * Math.PI) * .9;
      c.fillStyle = i % 2 ? '#ffd27a' : '#ff7a5a'; c.beginPath(); c.arc(x, y, 2 + sph(i, 13) * 2.4, 0, TAU); c.fill(); c.restore();
    }
  }

  function spawnIronbloodCracks(c, p, fade, R) {
    const grow = easeOut(clamp(p * 1.5, 0, 1));
    for (let i = 0; i < 11; i++) {
      const a = i / 11 * TAU + .25 + sph(i, 1) * .2;
      let r = R * .62, x = Math.cos(a) * r, y = Math.sin(a) * r * .52;
      const reach = R * (1.55 + sph(i, 2) * .9) * grow;
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (const pass of [0, 1]) {
        c.beginPath(); c.moveTo(x, y);
        let cx = x, cy = y;
        for (let j = 1; j <= 4; j++) {
          const rr = r + (reach - r) * (j / 4);
          const aa = a + (sph(i * 7 + j, 3) - .5) * .28;
          cx = Math.cos(aa) * rr; cy = Math.sin(aa) * rr * .52;
          c.lineTo(cx, cy);
        }
        c.strokeStyle = pass ? rgba('#ff9a45', (.75 - p * .45) * fade) : rgba('#0b0c0e', .9 * fade);
        c.lineWidth = pass ? 2.6 : 8; c.stroke();
      }
    }
  }

  function spawnIronbloodPlates(c, p, fade, R) {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.399 + .5, d = spArc(p, a, R * .4, R * (1.15 + sph(i, 4) * .7));
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + spFlyY(p, 65 + sph(i, 5) * 70) - 4;
      const w = 11 + sph(i, 6) * 10, h = 7 + sph(i, 6) * 6;
      c.save(); c.translate(x, y); c.rotate(a + p * (2.2 + sph(i, 7) * 2)); c.globalAlpha = fade;
      c.fillStyle = i % 3 === 0 ? '#7c828a' : '#a9adb4'; c.strokeStyle = '#16181b'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(-w, -h); c.lineTo(w, -h * .7); c.lineTo(w * .82, h); c.lineTo(-w * .9, h * .7); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(255,154,69,.8)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-w * .6, -h * .35); c.lineTo(w * .5, -h * .2); c.lineTo(w * .4, h * .4); c.stroke();
      c.fillStyle = '#e6e9ed'; c.strokeStyle = '#1a1c1f'; c.lineWidth = 1.4;
      for (const s of [-.45, .45]) { c.beginPath(); c.arc(w * s, 0, 2.2, 0, TAU); c.fill(); c.stroke(); }
      c.restore();
    }
  }

  function spawnIronbloodRivets(c, p, fade, R) {
    for (let i = 0; i < 18; i++) {
      const a = sph(i, 8) * TAU, d = spArc(p, a, R * .45, R * (1.2 + sph(i, 9) * .9));
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + spFlyY(p, 90 + sph(i, 10) * 80) - 4;
      const s = 3.2 + sph(i, 11) * 2.8;
      c.save(); c.translate(x, y); c.globalAlpha = fade;
      c.fillStyle = i % 4 === 0 ? '#ff9a45' : '#c9ced6'; c.strokeStyle = '#14161a'; c.lineWidth = 1.8;
      c.beginPath(); c.arc(0, 0, s, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.arc(-s * .3, -s * .3, s * .3, 0, TAU); c.fill();
      c.restore();
    }
  }

  function spawnIronbloodDust(c, p, fade, R) {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + .4, r = R * (.5 + p * .9);
      dustPuff(c, Math.cos(a) * r, Math.sin(a) * r * GYS - 20 - p * 40, 36 + p * 26, i % 2 ? '#3a3330' : '#ff7a33', .26 * fade);
    }
  }

  function spawnIronblood(c, it, p, fade, R) {
    // Sovereign of the saga: cracked ground, torn iron plates and popped rivets.
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 4, R * 1.9, R * 1.05, '#241c1a', .7 * fade);
    softBlob(c, 0, 3, R * 1.0, R * .55, '#ff5a2e', .26 * fade);
    spawnIronbloodCracks(c, p, fade, R);
    c.restore();
    spawnIronbloodPlates(c, p, fade, R);
    spawnIronbloodRivets(c, p, fade, R);
    spawnIronbloodDust(c, p, fade, R);
  }

  function spawnHrimgrimRings(c, p, fade, R) {
    for (let i = 0; i < 3; i++) {
      const rr = R * (.5 + i * .38) * easeOut(p);
      c.strokeStyle = rgba(i % 2 ? HRI.hot : HRI.aura, (.4 - i * .08) * fade); c.lineWidth = 3;
      c.setLineDash(i === 1 ? [12, 9] : []);
      c.beginPath(); c.ellipse(0, 4, rr, rr * .46, 0, 0, TAU); c.stroke(); c.setLineDash([]);
    }
  }

  function spawnHrimgrimBolts(c, it, p, fade, R) {
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + .35 + sph(i, 1) * .3, d = R * (.95 + sph(i, 2) * .45);
      const bx = Math.cos(a) * d, by = Math.sin(a) * d * GYS + 2;
      const grow = easeOut(clamp(p * 1.6 - i * .05, 0, 1));
      if (grow <= .02) continue;
      const h = (92 + sph(i, 3) * 84) * grow;
      c.save(); c.translate(bx, by); c.globalAlpha = fade * (.65 + .35 * Math.sin(it * 22 + i * 2));
      for (const pass of [0, 1]) {
        c.strokeStyle = pass ? HRI.hot : HRI.deep; c.lineWidth = pass ? 2.6 : 7; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(0, 0);
        let x = 0, y = 0;
        for (let j = 1; j <= 5; j++) {
          x = (sph(i * 9 + j, 4) - .5) * 30 + Math.cos(a) * 10;
          y = -h * j / 5;
          c.lineTo(x, y);
          if (j === 2 || j === 4) { c.moveTo(x, y); c.lineTo(x + (sph(i + j, 5) - .5) * 26, y - h * .12); c.moveTo(x, y); }
        }
        c.stroke();
      }
      c.restore();
    }
  }

  function spawnHrimgrimSparks(c, p, fade, R) {
    // hammer sparks and ring fragments
    for (let i = 0; i < 24; i++) {
      const a = sph(i, 6) * TAU, d = spArc(p, a, R * .35, R * (1.1 + sph(i, 7) * .95));
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + spFlyY(p, 80 + sph(i, 8) * 80) - 8;
      const s = 2.2 + sph(i, 9) * 3.4;
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = fade * (1 - p * .25);
      c.fillStyle = i % 3 === 0 ? HRI.hot : (i % 2 ? HRI.mid : HRI.aura);
      c.beginPath(); c.arc(x, y, Math.max(.8, s), 0, TAU); c.fill();
      if (i % 4 === 0) {
        c.strokeStyle = HRI.color; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(x - s * 2.4, y); c.lineTo(x + s * 2.4, y); c.moveTo(x, y - s * 2.4); c.lineTo(x, y + s * 2.4); c.stroke();
      }
      c.restore();
    }
  }

  function spawnHrimgrimRunes(c, it, p, fade, R) {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + .7 + it * .5, d = R * (.6 + sph(i, 10) * .5);
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS - 24 * easeOut(p);
      c.save(); c.globalAlpha = fade * Math.sin(clamp(p, 0, 1) * Math.PI) * .85; c.lineCap = 'round'; c.lineJoin = 'round';
      c.strokeStyle = 'rgba(40,26,4,.85)'; c.lineWidth = 5.4; runeGlyph(c, x, y, 11, i);
      c.strokeStyle = i % 2 ? HRI.hot : HRI.color; c.lineWidth = 2.4; runeGlyph(c, x, y, 11, i);
      c.restore();
    }
  }

  function spawnHrimgrim(c, it, p, fade, R) {
    // Storm-Smith: the gale-bound forge wakes with forked gold lightning,
    // ring-fragments and hammer-sparks.
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 4, R * 1.9, R * 1.05, '#8a6a22', .5 * fade);
    softBlob(c, 0, 3, R * 1.05, R * .56, HRI.mid, .42 * fade);
    spawnHrimgrimRings(c, p, fade, R);
    c.restore();
    // forked bolts grounded around the feet
    spawnHrimgrimBolts(c, it, p, fade, R);
    spawnHrimgrimSparks(c, p, fade, R);
    spawnHrimgrimRunes(c, it, p, fade, R);
  }

  function spawnNidhoggRoots(c, it, p, fade, R) {
    const grow = easeOut(clamp(p * 1.5, 0, 1));
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + .22 + sph(i, 1) * .22;
      const len = R * (1.05 + sph(i, 2) * .55) * grow;
      if (len < 4) continue;
      let x = Math.cos(a) * R * .32, y = Math.sin(a) * R * .32 * .5;
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
      for (const pass of [0, 1]) {
        c.beginPath(); c.moveTo(x, y);
        let px = x, py = y;
        for (let j = 1; j <= 4; j++) {
          const rr = R * .32 + len * (j / 4);
          const aa = a + Math.sin(j * 1.9 + i * 2.2) * .22;
          px = Math.cos(aa) * rr; py = Math.sin(aa) * rr * .5;
          c.quadraticCurveTo((x + px) / 2 + Math.sin(it * 5 + j + i) * 6, (y + py) / 2 - 10 * grow, px, py);
          x = px; y = py;
        }
        c.strokeStyle = pass ? rgba(NID.mid, .8 * fade) : rgba('#0c1407', .92 * fade);
        c.lineWidth = pass ? 2.6 : 10; c.stroke();
      }
      c.restore();
    }
  }

  function spawnNidhoggStones(c, p, fade, R) {
    // small toppled grave stones pushed out by the roots
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + .6, d = spArc(p, a, R * .5, R * 1.25);
      const x = Math.cos(a) * d, y = Math.sin(a) * d * GYS + spFlyY(p, 50 + sph(i, 3) * 44) - 3;
      c.save(); c.translate(x, y); c.rotate(a + p * 1.8); c.globalAlpha = fade * .9;
      c.fillStyle = '#3a4534'; c.strokeStyle = '#0c1209'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(-6, 4); c.lineTo(-6, -4); c.lineTo(0, -7); c.lineTo(6, -4); c.lineTo(6, 4); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = rgba(NID.color, .6); c.lineWidth = 1.4; c.beginPath(); c.moveTo(0, -4); c.lineTo(0, 2); c.moveTo(-2.6, -1); c.lineTo(2.6, -1); c.stroke();
      c.restore();
    }
  }

  function spawnNidhoggSpores(c, it, p, fade, R) {
    // mossy spores and dark-bolt embers
    for (let i = 0; i < 30; i++) {
      const ph = (it * (.85 + sph(i, 4) * .6) + sph(i, 5)) % 1;
      const a = i * 2.399 + it * 1.4 + sph(i, 6) * 1.8;
      const r = R * (.25 + sph(i, 7) * 1.2) * (.6 + ph * .65);
      const x = Math.cos(a) * r, y = Math.sin(a) * r * GYS + 6 - ph * (150 + sph(i, 8) * 80);
      const s = (2 + sph(i, 9) * 3.6) * (1 - ph * .55);
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = fade * Math.sin(ph * Math.PI) * .92;
      c.fillStyle = i % 5 === 0 ? NID.hot : (i % 3 === 0 ? '#2f4012' : (i % 2 ? NID.mid : NID.color));
      if (i % 3 === 0) { c.strokeStyle = NID.mid; c.lineWidth = 1.8; c.beginPath(); c.moveTo(x - s * 1.7, y); c.lineTo(x + s * 1.7, y); c.moveTo(x, y - s * 1.7); c.lineTo(x, y + s * 1.7); c.stroke(); }
      else { c.beginPath(); c.arc(x, y, Math.max(.8, s), 0, TAU); c.fill(); }
      c.restore();
    }
  }

  function spawnNidhoggDust(c, p, fade, R) {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + .4, r = R * (.55 + p * .9);
      dustPuff(c, Math.cos(a) * r, Math.sin(a) * r * GYS - 20 - p * 44, 36 + p * 26, i % 2 ? '#5c6b3a' : '#9fce58', .26 * fade);
    }
  }

  function spawnNidhogg(c, it, p, fade, R) {
    // Barrow-God: the howe splits open with gnarled roots, grave-moss and
    // rising dark-bolt embers.
    c.save(); c.scale(1, GYS);
    softBlob(c, 0, 4, R * 2.0, R * 1.1, '#22340f', .68 * fade);
    softBlob(c, 0, 3, R * 1.1, R * .58, NID.mid, .32 * fade);
    spawnNidhoggRoots(c, it, p, fade, R);
    c.restore();
    spawnNidhoggStones(c, p, fade, R);
    spawnNidhoggSpores(c, it, p, fade, R);
    spawnNidhoggDust(c, p, fade, R);
  }

  const SPAWN_FX = { skarn: spawnSkarn, syldr: spawnSyldr, vargr: spawnVargr, fafnir: spawnFafnir, mordred: spawnMordred, ran: spawnRan, eirvig: spawnEirvig, ironblood: spawnIronblood, hrimgrim: spawnHrimgrim, nidhogg: spawnNidhogg };
  function drawSpawnFxAt(c, b, it) {
    const fn = SPAWN_FX[b.key];
    if (!fn) return;
    const p = clamp(it / 1.1, 0, 1);
    const fade = it > 1.0 ? clamp((SPAWN_T - it) / .35, 0, 1) : 1;
    const R = Math.max(56, b.radius || 60);
    c.save();
    fn(c, it, p, fade, R);
    c.restore();
  }

  function drawBossSpawnFx(c, b, t) {
    if (!b || b.state !== 'intro') return;
    if (reducedMotion()) return;
    const it = b.introT || 0;
    if (it <= 0 || it >= SPAWN_T) return;
    drawSpawnFxAt(c, b, it);
  }

  function drawBossShadow(c, b) {
    // soft shadow on the ground, darkest under the body (dev-tunable opacity/size)
    const bShOp = tuneNum('markers.shadowOpacity', 1), bShSz = tuneNum('markers.shadowSize', 1);
    const sw = (b.shadowR || (b.key === 'syldr' ? 42 : b.key === 'fafnir' ? 82 : 68)) * bShSz;
    c.save();
    c.scale(1, .3);
    const bg = c.createRadialGradient(0, 13.4, sw * .25, 0, 13.4, sw * 1.16);
    bg.addColorStop(0, `rgba(0,0,0,${clamp(.7 * bShOp, 0, 1)})`); bg.addColorStop(.6, `rgba(0,0,0,${clamp(.42 * bShOp, 0, 1)})`); bg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = bg; c.beginPath(); c.arc(0, 13.4, sw * 1.16, 0, TAU); c.fill();
    c.restore();
  }

  function bossAlphaFor(b, introReduced) {
    if (b.state === 'intro') {
      const it = b.introT || 0;
      return introReduced ? clamp(it / .35, 0, 1) : (it <= 0 ? 0 : 1);
    }
    if (b.state === 'dying') {
      // Death stays exactly where the boss fell: fade in place, never slide or
      // hop to another spot. The boss's own death frames play at (b.x, b.y).
      const k = clamp((b.dieT || 0) / 1.5, 0, 1);
      return k > .72 ? clamp((1 - k) / .28, 0, 1) : 1;
    }
    return 1;
  }

  function bossIntroClip(c, b, introReduced, alpha, introK) {
    if (b.state !== 'intro' || introReduced || !(alpha > 0)) return false;
    const topH = Math.max(150, (b.top || 166) + 40);
    c.save();
    c.beginPath(); c.rect(-280, -topH - 140, 560, topH + 140); c.clip();
    c.translate(0, (1 - easeOut(introK)) * (topH + 20));
    return true;
  }

  function drawBossBody(c, b, t) {
    // sprite art when its sheet is loaded; the vector bosses below are the fallback
    if (IB.Sprites && IB.Sprites.drawBoss(c, b, t)) return;
    if (b.key === 'skarn') drawSkarn(c, b, t);
    else if (b.key === 'syldr') drawSyldr(c, b, t);
    else if (b.key === 'fafnir') drawFafnir(c, b, t);
    else if (IB.BossArt && IB.BossArt[b.key]) IB.BossArt[b.key](c, b, t);
  }

  function drawBossFlash(c, b) {
    // hit flash: a cheap additive glow instead of a canvas filter,
    // which can stall some GPUs for seconds on every hit
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = Math.min(1, b.flashT / .09) * .48;
    const fr = b.flashR || (b.key === 'syldr' ? 94 : 124);
    const fy = b.flashY || (b.key === 'syldr' ? -72 : -84);
    const fg = c.createRadialGradient(0, fy, 4, 0, fy, fr);
    fg.addColorStop(0, 'rgba(255,246,224,.78)');
    fg.addColorStop(.45, 'rgba(255,176,96,.42)');
    fg.addColorStop(1, 'rgba(255,120,50,0)');
    c.fillStyle = fg;
    c.beginPath(); c.arc(0, fy, fr, 0, TAU); c.fill();
    c.restore();
  }

  // 50% boss transformation overlays: back layer, tinted sprite (sprites.js), front layer.
  function bossTransformActive(b) {
    if (b.phase !== 2 || b.state === 'dying' || b.transformOn === false) return false;
    return !!IB.BossTransform;
  }
  function drawBossTransformBack(c, b, t) {
    if (bossTransformActive(b)) IB.BossTransform.drawBack(c, b, t);
  }
  function drawBossTransformFront(c, b, t) {
    if (bossTransformActive(b)) IB.BossTransform.drawFront(c, b, t);
  }
  function drawBoss(c, b, t) {
    clockT = t;
    c.save();
    c.translate(b.x, b.y);
    drawBossAura(c, b, t);
    drawBossShadow(c, b);
    const introReduced = b.state === 'intro' && reducedMotion();
    const introK = b.state === 'intro' ? clamp((b.introT || 0) / 1.1, 0, 1) : 1;
    const alpha = bossAlphaFor(b, introReduced);
    c.globalAlpha = alpha;
    // Per-boss spawn animation (no ward, no fire ring, no hot ground ring).
    if (b.state === 'intro' && !introReduced) drawBossSpawnFx(c, b, t);
    const introClip = bossIntroClip(c, b, introReduced, alpha, introK);
    drawBossTransformBack(c, b, t);
    drawBossBody(c, b, t);
    drawBossTransformFront(c, b, t);
    if (introClip) c.restore();
    drawBossImmuneLabel(c, b, t);
    if (b.flashT > 0) drawBossFlash(c, b);
    c.restore();
  }

  function drawBreathConeLayers(c, pal, half, len, fade, t) {
    for (let i = 0; i < 5; i++) {
      const wob = Math.sin(t * 38 + i * 2.2) * .035;
      const h = half * (1.02 - i * .14);
      const l = len * (.98 - i * .07);
      const g = c.createLinearGradient(0, 0, l, 0);
      const col = i < 2 ? pal[0] : (i < 4 ? pal[1] : pal[2]);
      g.addColorStop(0, `rgba(${col},${(.3 - i * .035) * fade})`);
      g.addColorStop(.55, `rgba(${col},${(.16 - i * .02) * fade})`);
      g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g;
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, l, -h + wob, h + wob); c.closePath(); c.fill();
    }
  }

  function drawBreathCore(c, b, half, len, fade) {
    // bright core (per-boss colour, so Fafnir's breath core is red-hot)
    const corePal = b.breathCore || ['255,250,210', '255,200,90'];
    const g2 = c.createLinearGradient(0, 0, len * .82, 0);
    g2.addColorStop(0, `rgba(${corePal[0]},${.55 * fade})`); g2.addColorStop(1, `rgba(${corePal[1]},0)`);
    c.fillStyle = g2; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, len * .82, -half * .28, half * .28); c.closePath(); c.fill();
  }

  function drawBreath(c, b, t) {
    if (!b || b.breathT <= 0) return;
    // Breath lies on the arena floor plane: starts at the feet and uses the
    // squashed floor axes, matching the cone marker and inFloorCone hit test.
    const dir = b.breathDir || 0, half = b.breathHalf || .36, len = b.breathLen || 440;
    const fade = clamp(b.breathT / .25, 0, 1);
    const pal = b.breathPal || ['150,255,90', '255,225,120', '255,250,220'];
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.translate(b.x, b.y); c.scale(1, GYS); c.rotate(dir);
    drawBreathConeLayers(c, pal, half, len, fade, t);
    drawBreathCore(c, b, half, len, fade);
    c.restore();
  }

  /* ============================================================
     PROJECTILES + PARTICLES + TEXT + BANNERS
     ============================================================ */
  function projectileDrawSpec(p) {
    const spec = IB.Core && IB.Core.projectileShadowSpec
      ? IB.Core.projectileShadowSpec(p.r, p.age, p.seed)
      : { lift: 42, scale: .8, radius: Math.max(10, ((p.r || 12) + 4) * .8), alpha: .56 };
    const ph = tuneNum('projectile.height', 1), psz = tuneNum('projectile.size', 1), psh = tuneNum('projectile.shadowSize', 1);
    spec.lift *= ph; spec.radius *= psh;
    return { spec, pr: (p.r || 12) * psz, lift: spec.lift };
  }

  function drawProjectileTrail(c, p, lift, pr) {
    if (!p.trail) return;
    for (let i = 0; i < p.trail.length; i++) {
      const tr = p.trail[i], k = (i + 1) / p.trail.length;
      c.fillStyle = rgba(p.color || '#ff8a3a', k * .22);
      c.beginPath(); c.arc(tr.x, tr.y - lift * .9, pr * k * .85, 0, TAU); c.fill();
    }
  }

  function drawProjectileGlow(c, p, sy, pr) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(p.x, sy, 1, p.x, sy, pr * 2.6);
    g.addColorStop(0, 'rgba(255,246,200,.95)'); g.addColorStop(.28, rgba(p.color || '#ff8a3a', .75)); g.addColorStop(1, rgba(p.color || '#ff8a3a', 0));
    c.fillStyle = g; c.beginPath(); c.arc(p.x, sy, pr * 2.6, 0, TAU); c.fill();
    c.restore();
  }

  function drawProjectileCore(c, p, sy, pr) {
    const core = c.createRadialGradient(p.x - pr * .3, sy - pr * .35, 1, p.x, sy, pr);
    core.addColorStop(0, '#fff7d6'); core.addColorStop(.5, p.color || '#ff9a3c'); core.addColorStop(1, p.dark || '#8a2a12');
    c.fillStyle = core; c.beginPath(); c.arc(p.x, sy, pr, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(30,10,5,.65)'; c.lineWidth = 2.2; c.stroke();
    // spinning wisp
    c.strokeStyle = rgba(p.color || '#ffd792', .75); c.lineWidth = 2.4; c.lineCap = 'round';
    const a = (p.age || 0) * 9 + (p.seed || 0);
    c.beginPath(); c.arc(p.x, sy, pr * 1.3, a, a + 1.3); c.stroke();
  }

  function drawProjectile(c, p) {
    // pixel-art projectile sprites; the vector orb below is the fallback
    if (!p.noSprite && IB.BossFx && IB.BossFx.drawProjectile && IB.BossFx.drawProjectile(c, p)) return;
    const d = projectileDrawSpec(p), spec = d.spec, lift = d.lift, pr = d.pr;
    if (IB.BossFx && IB.BossFx.drawProjectileShadow) {
      IB.BossFx.drawProjectileShadow(c, p.x, p.y, spec.radius, spec.alpha);
    }
    const sy = p.y - lift;
    drawProjectileTrail(c, p, lift, pr);
    drawProjectileGlow(c, p, sy, pr);
    drawProjectileCore(c, p, sy, pr);
  }

  // Smoke puffs reuse one soft 64px sprite per colour instead of building a
  // radial gradient for every particle on every frame.
  const smokeSpriteCache = new Map();
  function smokeSprite(color) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    if (smokeSpriteCache.has(color)) return smokeSpriteCache.get(color);
    if (smokeSpriteCache.size >= 64) smokeSpriteCache.clear();
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    const g = cv.getContext('2d');
    if (!g) return null;
    const gr = g.createRadialGradient(32, 32, 3.2, 32, 32, 32);
    gr.addColorStop(0, rgba(color, .55)); gr.addColorStop(.65, rgba(color, .24)); gr.addColorStop(1, rgba(color, 0));
    g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 32, 0, TAU); g.fill();
    smokeSpriteCache.set(color, cv);
    return cv;
  }

  const PARTICLE_DRAW = {
    spark(c, p, k) {
      c.save();
      c.globalCompositeOperation = p.blend || 'lighter';
      c.strokeStyle = rgba(p.color, k * (p.alpha == null ? 1 : p.alpha));
      c.lineWidth = Math.max(1, p.size * (.4 + k * .6)); c.lineCap = 'round';
      const sp = Math.hypot(p.vx, p.vy);
      const kx = sp > 1 ? p.vx / sp : 0, ky = sp > 1 ? p.vy / sp : 0;
      const l = Math.min(26, Math.max(5, sp * .03));
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - kx * l, p.y - ky * l); c.stroke();
      c.restore();
    },
    ember(c, p, k) {
      c.save(); c.globalCompositeOperation = 'lighter';
      c.fillStyle = rgba(p.color, k * (p.alpha == null ? 1 : p.alpha));
      c.beginPath(); c.arc(p.x, p.y, Math.max(.4, p.size * k), 0, TAU); c.fill();
      c.restore();
    },
    smoke(c, p, k) {
      c.save();
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = k * (p.alpha == null ? .5 : p.alpha);
      const rad = p.size * (1.5 - k * .55);
      const spr = smokeSprite(p.color);
      if (spr) { c.drawImage(spr, p.x - rad, p.y - rad, rad * 2, rad * 2); c.restore(); return; }
      const g = c.createRadialGradient(p.x, p.y, rad * .1, p.x, p.y, rad);
      g.addColorStop(0, rgba(p.color, .55)); g.addColorStop(.65, rgba(p.color, .24)); g.addColorStop(1, rgba(p.color, 0));
      c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, rad, 0, TAU); c.fill();
      c.restore();
    },
    shard(c, p, k) {
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot || 0);
      c.globalAlpha = k;
      c.fillStyle = p.color; c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(p.size, 0); c.lineTo(-p.size * .6, p.size * .55); c.lineTo(-p.size * .3, -p.size * .7); c.closePath(); c.fill(); c.stroke();
      c.restore();
    },
    dot(c, p, k) {
      c.save(); c.globalAlpha = k * (p.alpha == null ? .8 : p.alpha);
      c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.size, 0, TAU); c.fill(); c.restore();
    }
  };

  function drawParticle(c, p) {
    const k = clamp(p.life / p.maxLife, 0, 1);
    (PARTICLE_DRAW[p.shape] || PARTICLE_DRAW.dot)(c, p, k);
  }

  /* ---- Pixel blood: every flying drop and ground splat sits on the same
     3 px grid as the arena art (HANDOFF A2). Drawing goes through one-third
     scale buffers (427 x 240) scaled back up 3x with smoothing off. ---- */
  const BLOOD_CELL = 3, BLOOD_GW = 427, BLOOD_GH = 240, BLOOD_GY = 0.40;
  const BLOOD_SPLAT_PAL = {
    foe: { edge: '#2b0b0a', dark: '#461210', fill: '#5c1714', mid: '#6f1d18', hi: '#83261f', hot: '#93352b' },
    player: { edge: '#2b0b0a', dark: '#461210', fill: '#5c1714', mid: '#6f1d18', hi: '#83261f', hot: '#93352b' },
    boss: { edge: '#1f0807', dark: '#34100e', fill: '#461512', mid: '#551a16', hi: '#66211b', hot: '#762b23' }
  };
  let bloodAirCv = null, bloodGroundCv = null;
  let bloodGroundSig = '', bloodGroundArena = -1;
  function bloodBuf(cv, w, h) {
    if (!cv) { cv = document.createElement('canvas'); cv.width = w; cv.height = h; }
    return cv;
  }
  function bloodMulberry(seed) {
    let a = seed >>> 0;
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function bloodFloorInside(dx, dy, rx, ry, la) {
    const ca = Math.cos(la), sa = Math.sin(la);
    const u = dx * ca + dy * sa;
    const v = (-dx * sa + dy * ca) / BLOOD_GY;
    return (u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1;
  }
  /* Stamp one pixel-art ground splat into the low-res floor buffer. The
     geometry is the approved blood_px.js splat: a wobbled main pool, lobes
     along the spray direction, satellite droplets and hard 1-cell pixels.
     Per-pixel trig is avoided: each lobe/drop carries its precomputed axes
     and the wobble uses angle-addition identities, so the output is identical
     while a new mark costs a fraction of the old stamping work. */
  function bloodSplatLobes(rnd, ang, R, spreadX) {
    const lobes = [], n = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = ang + (rnd() - .5) * 1.3, d = R * (0.35 + rnd() * 0.65) * spreadX * 0.8, r = R * (0.32 + rnd() * 0.34);
      lobes.push({ a: a, d: d, r: r, ca: Math.cos(a), sa: Math.sin(a), rx2: r * r, ry2: (r * 0.82) * (r * 0.82) });
    }
    return lobes;
  }
  function bloodSplatDrops(rnd, ang, R, spreadX) {
    const drops = [], n = 5 + Math.floor(rnd() * 7);
    for (let i = 0; i < n; i++) {
      const a = ang + (rnd() - .5) * 1.5, d = R * (1.0 + rnd() * spreadX * 0.9), r = 0.7 + rnd() * Math.max(1, R * 0.12);
      drops.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: r, r2: r * r });
    }
    return drops;
  }
  function bloodHitLobes(dx, dy, lobes) {
    for (const L of lobes) {
      const u = dx * L.ca + dy * L.sa;
      const v = (-dx * L.sa + dy * L.ca) / BLOOD_GY;
      if (u * u / L.rx2 + v * v / L.ry2 <= 1) return true;
    }
    return false;
  }
  function bloodHitDrops(cu, cv, drops) {
    for (const D of drops) if (cu * cu / D.r2 + cv * cv / D.r2 <= 1) return true;
    return false;
  }
  function bloodSplatHighlight(dMain, gx, gy) {
    if ((gx * 2 + gy) % 7 === 0) return true;
    return dMain < 0.26 && ((gx + gy * 2) % 3 === 0);
  }
  function bloodSplatCoreColor(dMain, gx, gy, pal) {
    if (bloodSplatHighlight(dMain, gx, gy)) return pal.hi;
    return dMain < 0.34 ? pal.mid : pal.fill;
  }
  function bloodSplatColor(dMain, gx, gy, pal, inLobe, isDrop) {
    if (isDrop) return pal.fill;
    if (inLobe) return (gx + gy) % 3 === 0 ? pal.mid : pal.fill;
    if (dMain > 0.86) return pal.dark;
    if (dMain < 0.5) return bloodSplatCoreColor(dMain, gx, gy, pal);
    return pal.fill;
  }
  function bloodNoteInk(b, x, y, w, h) {
    if (!b) return;
    if (x < b.x0) b.x0 = x;
    if (y < b.y0) b.y0 = y;
    if (x + w > b.x1) b.x1 = x + w;
    if (y + h > b.y1) b.y1 = y + h;
  }
  function bloodSplatSpecks(lc, rnd, cx, cy, R, ang, spreadX, pal, bw, bh, bounds) {
    bw = bw == null ? BLOOD_GW : bw; bh = bh == null ? BLOOD_GH : bh;
    for (let i = 0; i < 5; i++) {
      const a = ang + (rnd() - .5) * 1.2, d = R * (1.25 + rnd() * spreadX * 0.9);
      const px = Math.round(cx + Math.cos(a) * d), py = Math.round(cy + Math.sin(a) * d / BLOOD_GY * 0.55);
      if (px > 0 && px < bw && py > 0 && py < bh) {
        bloodNoteInk(bounds, px, py, 1, 1);
        lc.fillStyle = pal.mid; lc.fillRect(px, py, 1, 1);
        if (rnd() < .5) { lc.fillStyle = pal.hi; lc.fillRect(px, py, 1, 1); }
      }
    }
  }
  function bloodSplatGeo(seed, R) {
    return {
      invMain: 1 / (R * R * 0.82),
      cosSeed: Math.cos(seed), sinSeed: Math.sin(seed),
      seed5: seed * 2.3, cos5: Math.cos(seed * 2.3), sin5: Math.sin(seed * 2.3)
    };
  }
  function bloodSplatPixel(lc, gx, gy, cx, cy, ca, sa, geo, pal, lobes, drops, bounds) {
    const dx = gx + 0.5 - cx, dy = gy + 0.5 - cy;
    const cu = dx * ca + dy * sa, cv = (-dx * sa + dy * ca) / BLOOD_GY;
    const rho2 = cu * cu + cv * cv;
    const d2 = rho2 * geo.invMain;
    let c = 1, s = 0;
    if (rho2 > 0) { const inv = 1 / Math.sqrt(rho2); c = cu * inv; s = cv * inv; }
    const s2 = s * s, c2 = c * c;
    const sin3 = s * (3 - 4 * s2), cos3 = c * (4 * c2 - 3);
    const sin5 = s * (5 - 20 * s2 + 16 * s2 * s2), cos5 = c * (5 - 20 * c2 + 16 * c2 * c2);
    const wob = 0.84 + 0.16 * (sin3 * geo.cosSeed + cos3 * geo.sinSeed) + 0.08 * (sin5 * geo.cos5 + cos5 * geo.sin5);
    if (d2 <= wob * wob) {
      bloodNoteInk(bounds, gx, gy, 1, 1);
      lc.fillStyle = bloodSplatColor(Math.sqrt(d2) / wob, gx, gy, pal, false, false);
      lc.fillRect(gx, gy, 1, 1);
      return;
    }
    const inLobe = bloodHitLobes(dx, dy, lobes);
    if (!inLobe && !bloodHitDrops(cu, cv, drops)) return;
    bloodNoteInk(bounds, gx, gy, 1, 1);
    lc.fillStyle = bloodSplatColor(0, gx, gy, pal, inLobe, !inLobe);
    lc.fillRect(gx, gy, 1, 1);
  }
  function stampBloodSplatAt(lc, cx, cy, r, ang, seed, pal, alpha, bw, bh, bounds) {
    const rnd = bloodMulberry((seed | 0) * 7919 + 11);
    const R = r / BLOOD_CELL;
    const ca = Math.cos(ang), sa = Math.sin(ang), spreadX = 1.9, maxR = R * spreadX + 8;
    const lobes = bloodSplatLobes(rnd, ang, R, spreadX);
    const drops = bloodSplatDrops(rnd, ang, R, spreadX);
    const geo = bloodSplatGeo(seed, R);
    const a = alpha == null ? 1 : alpha;
    if (lc.globalAlpha !== a) lc.globalAlpha = a;
    for (let gy = Math.max(0, Math.floor(cy - maxR)); gy <= Math.min(bh - 1, Math.ceil(cy + maxR)); gy++) {
      for (let gx = Math.max(0, Math.floor(cx - maxR)); gx <= Math.min(bw - 1, Math.ceil(cx + maxR)); gx++) {
        bloodSplatPixel(lc, gx, gy, cx, cy, ca, sa, geo, pal, lobes, drops, bounds);
      }
    }
    bloodSplatSpecks(lc, rnd, cx, cy, R, ang, spreadX, pal, bw, bh, bounds);
    lc.globalAlpha = 1;
  }
  function stampBloodSplat(lc, x, y, r, ang, seed, pal, alpha) {
    stampBloodSplatAt(lc, x / BLOOD_CELL, y / BLOOD_CELL, r, ang, seed, pal, alpha, BLOOD_GW, BLOOD_GH);
  }
  function clearGroundBlood() {
    if (bloodGroundCv) { const lc = bloodGroundCv.getContext('2d'); lc.clearRect(0, 0, BLOOD_GW, BLOOD_GH); }
    bloodGroundSig = ''; bloodGroundArena = -1;
  }
  /* Ground blood: each mark is stamped once into a small cached low-res sprite
     when it lands. The floor buffer only blits those sprites (it never
     re-rasterises the whole pool on every landing or fade band), then the
     buffer is blitted once per frame. */
  function groundBloodAlpha(s) {
    if (s.band <= 0) return 1;
    return Math.max(0.16, s.band / 5);
  }
  function bloodSpriteCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    if (typeof document !== 'undefined' && document.createElement) {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv;
    }
    return null;
  }
  function bloodSpriteSurface(entry, w, h) {
    if (!entry || !entry.cv) return bloodSpriteCanvas(w, h);
    const cv = entry.cv;
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    return cv;
  }
  function bloodInkRect(ink, w, h) {
    const sx = Math.max(0, ink.x0), sy = Math.max(0, ink.y0);
    return {
      sx: sx, sy: sy,
      sw: ink.x1 > sx ? Math.min(w, ink.x1) - sx : 0,
      sh: ink.y1 > sy ? Math.min(h, ink.y1) - sy : 0
    };
  }
  function bloodMarkSprite(s) {
    const key = (s.seed | 0) + '|' + (+s.r) + '|' + s.ang + '|' + s.kind + '|' + s.x + '|' + s.y;
    let entry = s._bloodSprite;
    if (entry && entry.key === key) return entry;
    const R = s.r / BLOOD_CELL, maxR = R * 1.9 + 8;
    // The pixel loop covers the main body (maxR); the satellite specks reach
    // 2.96R sideways and 4.07R vertically with the 0.40 floor squash, so size
    // the sprite to keep every outer speck for large and boss hits.
    const halfW = Math.ceil(Math.max(maxR, R * 2.96 + 2)) + 2;
    const halfH = Math.ceil(Math.max(maxR, R * 4.07 + 2)) + 2;
    const w = halfW * 2, h = halfH * 2;
    // The pool slot keeps its sprite canvas across reuses, so a heavy fight
    // does not allocate a new OffscreenCanvas for every landing mark.
    const cv = bloodSpriteSurface(entry, w, h);
    if (!cv) return null;
    const lc = cv.getContext('2d');
    if (!lc) return null;
    if (entry && entry.cv === cv) lc.clearRect(0, 0, w, h);
    lc.imageSmoothingEnabled = false;
    const fx = s.x / BLOOD_CELL, fy = s.y / BLOOD_CELL;
    const bx = Math.floor(fx), by = Math.floor(fy);
    const pal = BLOOD_SPLAT_PAL[s.kind] || BLOOD_SPLAT_PAL.foe;
    const ink = { x0: w, y0: h, x1: 0, y1: 0 };
    stampBloodSplatAt(lc, fx - bx + halfW, fy - by + halfH, s.r, s.ang, s.seed, pal, 1, w, h, ink);
    // Keep only the opaque ink rectangle so the buffer blits the splat, not
    // a mostly transparent full bounding canvas.
    const rect = bloodInkRect(ink, w, h);
    if (!entry) entry = s._bloodSprite = { key: '', cv: cv, dx: 0, dy: 0, sx: 0, sy: 0, sw: 0, sh: 0 };
    entry.key = key; entry.dx = bx - halfW; entry.dy = by - halfH;
    entry.sx = rect.sx; entry.sy = rect.sy; entry.sw = rect.sw; entry.sh = rect.sh;
    return entry;
  }
  function groundBloodRedraw(lc, pool) {
    lc.clearRect(0, 0, BLOOD_GW, BLOOD_GH);
    lc.imageSmoothingEnabled = false;
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      if (!s.on) continue;
      const a = groundBloodAlpha(s);
      const spr = bloodMarkSprite(s);
      if (spr && spr.sw > 0 && spr.sh > 0) {
        if (lc.globalAlpha !== a) lc.globalAlpha = a;
        lc.drawImage(spr.cv, spr.sx, spr.sy, spr.sw, spr.sh, spr.dx + spr.sx, spr.dy + spr.sy, spr.sw, spr.sh);
      } else if (!spr) {
        stampBloodSplat(lc, s.x, s.y, s.r, s.ang, s.seed, BLOOD_SPLAT_PAL[s.kind] || BLOOD_SPLAT_PAL.foe, a);
      }
    }
    lc.globalAlpha = 1;
  }
  function drawGroundBlood(c, pool, state, arena) {
    if (!pool) return;
    if (!state) return;
    const a = arena == null ? -1 : arena | 0;
    if (a !== bloodGroundArena) { bloodGroundArena = a; bloodGroundSig = ''; }
    const stateSig = state.rev != null ? state.rev : (state.serial + '|' + state.alive + '|' + state.bandSum);
    const sig = stateSig + '|' + a;
    bloodGroundCv = bloodBuf(bloodGroundCv, BLOOD_GW, BLOOD_GH);
    const lc = bloodGroundCv.getContext('2d');
    lc.imageSmoothingEnabled = false;
    if (!state.alive) {
      if (bloodGroundSig !== '') { lc.clearRect(0, 0, BLOOD_GW, BLOOD_GH); bloodGroundSig = ''; }
      return;
    }
    if (sig !== bloodGroundSig) { groundBloodRedraw(lc, pool); bloodGroundSig = sig; }
    c.save();
    c.imageSmoothingEnabled = false;
    c.drawImage(bloodGroundCv, 0, 0, BLOOD_GW, BLOOD_GH, 0, 0, BLOOD_GW * BLOOD_CELL, BLOOD_GH * BLOOD_CELL);
    c.restore();
  }
  /* Mid-air drops: 3x3 px blocks (1 low-res cell), larger 6x6 px blocks
     (2 cells) for heavy, critical and boss hits. Drawn above the fighters. */
  function bloodPoolAny(pool) {
    for (let i = 0; i < pool.length; i++) if (pool[i].on) return true;
    return false;
  }
  function bloodAirCellIsBig(d) {
    if (d.big) return true;
    if (d.kind === 'boss') return true;
    return d.size >= 5.2;
  }
  function drawBloodAirDrop(lc, d) {
    const cell = bloodAirCellIsBig(d) ? 2 : 1;
    const px = Math.round(d.x / BLOOD_CELL - cell / 2), py = Math.round(d.y / BLOOD_CELL - cell / 2);
    lc.fillStyle = d.col || '#7a1e19';
    lc.fillRect(px, py, cell, cell);
    if (cell === 2) { lc.fillStyle = 'rgba(160,78,60,.45)'; lc.fillRect(px, py, 1, 1); }
  }
  function drawBloodAir(c, pool) {
    if (!pool) return;
    if (!bloodPoolAny(pool)) return;
    bloodAirCv = bloodBuf(bloodAirCv, BLOOD_GW, BLOOD_GH);
    const lc = bloodAirCv.getContext('2d');
    lc.clearRect(0, 0, BLOOD_GW, BLOOD_GH);
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].on) continue;
      drawBloodAirDrop(lc, pool[i]);
    }
    c.save();
    c.imageSmoothingEnabled = false;
    c.drawImage(bloodAirCv, 0, 0, BLOOD_GW, BLOOD_GH, 0, 0, BLOOD_GW * BLOOD_CELL, BLOOD_GH * BLOOD_CELL);
    c.restore();
  }
  /* Backwards-compatible entry point: with no layer it draws both layers. */
  function drawBlood(c, pool, layer, groundPool, groundState, arena) {
    if (layer === 'air') { drawBloodAir(c, pool); return; }
    if (groundPool && groundState) drawGroundBlood(c, groundPool, groundState, arena);
    if (layer !== 'ground') drawBloodAir(c, pool);
  }

  /* ---- Passive boon damage zones ----
     A floor-plane pixel ring in the class colour around the player, squashed
     0.40, with themed marks: blade notches (Halvar), rune spear tips (Astrid),
     drifting embers and axe afterimages (Sigrun), broken crack ticks and dust
     (Bjorn). Pulses subtly on each tick; static under reduced motion. */
  function passiveZoneBlock(c, x, y, px, col) {
    const gx = Math.round(x / px) * px - px * .5, gy = Math.round(y / px) * px - px * .5;
    c.fillStyle = col;
    c.fillRect(gx, gy, px, px);
  }
  function passiveZoneRing(c, cx, cy, rad, gy, px, col, alpha, skip) {
    const circ = TAU * rad * Math.max(.4, (1 + gy) * .5) * 1.08;
    const steps = Math.max(36, Math.ceil(circ / (px * .92)));
    c.globalAlpha = alpha;
    for (let i = 0; i < steps; i++) {
      const a = i / steps * TAU;
      if (skip && skip(a)) continue;
      passiveZoneBlock(c, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * gy, px, col);
    }
    c.globalAlpha = 1;
  }
  function passiveZoneEmbers(c, cx, cy, r, gy, t, calm, hot) {
    for (let i = 0; i < 12; i++) {
      const a = i * 2.399 + .7, rr = r * (.32 + ((i * 29) % 55) / 100);
      const drift = calm ? 0 : ((t * (14 + (i % 4) * 5) + i * 17) % 44);
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * gy - 8 - drift * .5;
      const px = i % 3 === 0 ? 4 : 3;
      passiveZoneBlock(c, x, y, px, i % 4 === 0 ? hot : 'rgba(255,176,104,.78)');
    }
  }
  function passiveZoneBladeMarks(c, cx, cy, r, gy, color, hot) {
    // blade marks: short bright steel strokes just outside the ring
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * TAU + .42, ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
      for (let j = -1; j <= 1; j++) {
        const rr = r + 9;
        passiveZoneBlock(c, cx + ca * rr + px * j * 7, cy + (sa * rr + py * j * 7) * gy, 4, j === 0 ? hot : color);
      }
    }
  }
  function passiveZoneSpearMarks(c, cx, cy, r, gy, color, hot) {
    // rune spear tips pointing up around the ring
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU + Math.PI / 6;
      const bx = cx + Math.cos(a) * (r + 5), by = cy + Math.sin(a) * (r + 5) * gy;
      passiveZoneBlock(c, bx, by - 11, 4, hot);
      passiveZoneBlock(c, bx - 4, by - 7, 4, hot);
      passiveZoneBlock(c, bx + 4, by - 7, 4, hot);
      passiveZoneBlock(c, bx, by - 3, 4, color);
    }
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * TAU + Math.PI / 4, rr = r * .52;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * gy;
      passiveZoneBlock(c, x, y - 4, 3, 'rgba(255,224,150,.62)');
      passiveZoneBlock(c, x - 4, y, 3, 'rgba(255,224,150,.5)');
      passiveZoneBlock(c, x + 4, y, 3, 'rgba(255,224,150,.5)');
      passiveZoneBlock(c, x, y + 4, 3, 'rgba(255,224,150,.62)');
    }
  }
  function passiveZoneAxeMarks(c, cx, cy, r, gy, color, hot, t, calm) {
    // axe afterimages circling the ring plus floating embers
    for (let k = 0; k < 4; k++) {
      const base = k / 4 * TAU + (calm ? 0 : t * .22);
      for (let j = -2; j <= 2; j++) {
        const a = base + j * .06;
        passiveZoneBlock(c, cx + Math.cos(a) * (r + 8 - Math.abs(j) * 1.5), cy + Math.sin(a) * (r + 8 - Math.abs(j) * 1.5) * gy, 4, j === 0 ? hot : color);
        const a2 = base + Math.PI / 4 + j * .05;
        passiveZoneBlock(c, cx + Math.cos(a2) * (r - 9), cy + Math.sin(a2) * (r - 9) * gy, 3, 'rgba(255,150,80,.55)');
      }
    }
    passiveZoneEmbers(c, cx, cy, r, gy, t, calm, hot);
  }
  function passiveZoneCrackMarks(c, cx, cy, r, gy, color, hot, t, calm) {
    // broken ring with short zigzag cracks and dust motes
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * TAU + .2, ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
      for (let j = 0; j < 4; j++) {
        const rr = r - 12 + j * 8, side = j % 2 ? 4 : -4;
        passiveZoneBlock(c, cx + ca * rr + px * side, cy + (sa * rr + py * side) * gy, 4, j === 3 ? hot : color);
      }
    }
    for (let k = 0; k < 9; k++) {
      const a = k * 2.17 + .4, rr = r * (.34 + ((k * 31) % 48) / 100);
      const drift = calm ? 0 : (t * 9 + k * 11) % 24;
      passiveZoneBlock(c, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * gy - 6 - drift * .4, 3, 'rgba(214,176,150,.55)');
    }
  }
  const PASSIVE_ZONE_MARK_DRAW = {
    whirlingSteel: passiveZoneBladeMarks,
    spearGrove: passiveZoneSpearMarks,
    emberAxeRing: passiveZoneAxeMarks,
    stompShockwave: passiveZoneCrackMarks
  };
  function passiveZoneMarks(c, z, cx, cy, r, gy, color, hot, t, calm) {
    const fn = PASSIVE_ZONE_MARK_DRAW[z.id];
    if (fn) fn(c, cx, cy, r, gy, color, hot, t, calm);
  }
  function passiveZoneSkip(id) {
    if (id !== 'stompShockwave') return null;
    return (a) => Math.sin(a * 3 + .6) > .86 || Math.sin(a * 5 + 2.1) > .90;
  }
  function passiveZoneLook(z) {
    const def = IB.Core && IB.Core.PASSIVE_BOONS ? IB.Core.PASSIVE_BOONS[z.id] : null;
    const color = z.color || (def && def.color) || '#d9c49b';
    const calm = reducedMotion();
    const pulse = calm ? 0 : clamp(z.pulse || 0, 0, 1);
    return { color: color, hot: mixHex(color, '#ffffff', .35), pulse: pulse, calm: calm, skip: passiveZoneSkip(z.id), r: z.r * (1 + .022 * pulse) };
  }
  function drawPassiveZone(c, z, t) {
    if (!z || !(z.r > 0)) return;
    const look = passiveZoneLook(z);
    const gy = .40, r = look.r, cx = z.x, cy = z.y, skip = look.skip;
    c.save();
    c.globalCompositeOperation = 'source-over';
    // Respect the arena floor bounds: the ring and marks never draw over the rim.
    c.beginPath();
    c.ellipse(ARENA.cx, ARENA.cy, ARENA.rx, ARENA.ry, 0, 0, TAU);
    c.clip();
    // faint shadowed floor inside the ring, as in the approved zone look
    c.fillStyle = 'rgba(4,5,7,.16)';
    c.beginPath();
    c.ellipse(cx, cy, r, r * gy, 0, 0, TAU);
    c.fill();
    // dark pixel backing so the ring stays readable on every floor
    passiveZoneRing(c, cx, cy, r + 2, gy, 6, 'rgba(4,5,7,.55)', 1, skip);
    // main class-colour pixel ring, brighter on each tick
    passiveZoneRing(c, cx, cy, r, gy, 4, look.hot, .82 + .16 * look.pulse, skip);
    // thin inner accent ring
    passiveZoneRing(c, cx, cy, Math.max(8, r - 10), gy, 2, look.color, .42, skip);
    // tick pulse: a faint extra ring just outside the main one
    if (look.pulse > .02) passiveZoneRing(c, cx, cy, r + 5 + 3 * look.pulse, gy, 4, look.hot, .26 * look.pulse, skip);
    passiveZoneMarks(c, z, cx, cy, r, gy, look.color, look.hot, t || 0, look.calm);
    c.restore();
  }

  /* ---- Arena tint (HANDOFF A4) ----
     One screen-size overlay drawn after the game frame and before DOM UI/CRT.
     Pass 1: accent 18% soft-light. Pass 2: accent 6% overlay. Edge wash:
     radial vignette (640,430) 240..780 in accent darkened 55% at 34%
     alpha, multiply. Cross-fades in 0.4 s; static under reduced motion. */
  const ARENA_TINT_ACCENTS = ['#ff8a45', '#8fd8ff', '#5fe0c8', '#ff6a3a', '#f2c94c'];
  const TINT_ALPHA_SOFT = 0.18, TINT_ALPHA_OVERLAY = 0.06, TINT_FADE_MS = 400;
  const TINT_EDGE_CX = 640, TINT_EDGE_CY = 430, TINT_EDGE_INNER = 240, TINT_EDGE_OUTER = 780;
  const TINT_EDGE_STOP = 0.72, TINT_EDGE_ALPHA = 0.34, TINT_EDGE_DARKEN = 0.55;
  function tintHexRgb(h) {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(h || '').trim());
    if (!m) return [255, 138, 69];
    let s = m[1];
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }
  function arenaTintColorAt(arena, prevArena, k) {
    const to = ARENA_TINT_ACCENTS[arena] || ARENA_TINT_ACCENTS[0];
    const from = prevArena == null ? to : (ARENA_TINT_ACCENTS[prevArena] || ARENA_TINT_ACCENTS[0]);
    return mixHex(from, to, clamp(k == null ? 1 : k, 0, 1));
  }
  function drawArenaTint(c, accent) {
    const col = accent || ARENA_TINT_ACCENTS[0];
    const [r, g, b] = tintHexRgb(col);
    c.save();
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'soft-light';
    c.fillStyle = `rgba(${r},${g},${b},${TINT_ALPHA_SOFT})`;
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'overlay';
    c.fillStyle = `rgba(${r},${g},${b},${TINT_ALPHA_OVERLAY})`;
    c.fillRect(0, 0, W, H);
    const dr = Math.round(r * (1 - TINT_EDGE_DARKEN)), dg = Math.round(g * (1 - TINT_EDGE_DARKEN)), db = Math.round(b * (1 - TINT_EDGE_DARKEN));
    const vg = c.createRadialGradient(TINT_EDGE_CX, TINT_EDGE_CY, TINT_EDGE_INNER, TINT_EDGE_CX, TINT_EDGE_CY, TINT_EDGE_OUTER);
    vg.addColorStop(0, `rgba(${r},${g},${b},0)`);
    vg.addColorStop(TINT_EDGE_STOP, `rgba(${r},${g},${b},0)`);
    vg.addColorStop(1, `rgba(${dr},${dg},${db},${TINT_EDGE_ALPHA})`);
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';
    c.restore();
  }

  function drawParticles(c, list) {
    for (let i = 0; i < list.length; i++) drawParticle(c, list[i]);
  }

  function drawFloatingTexts(c, list) {
    for (const f of list) {
      const k = clamp(f.life / f.maxLife, 0, 1);
      const a = Math.min(1, k * 2.6);
      const pop = f.life > f.maxLife - .1 ? 1 + (f.life - (f.maxLife - .1)) * 3 : 1;
      c.save();
      c.globalAlpha = a;
      c.translate(f.x, f.y);
      c.scale(pop, pop);
      c.font = '400 ' + Math.round(f.size * 1.15) + 'px ' + PIXEL_FONT;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(5,5,5,.9)'; c.lineWidth = Math.max(3, f.size * .18);
      c.strokeText(f.text, 0, 0);
      c.fillStyle = f.color || '#f0e4c8';
      c.fillText(f.text, 0, 0);
      c.restore();
    }
  }

  function drawBannerCloth(c) {
    // ragged black cloth band
    c.fillStyle = 'rgba(5,6,6,.84)';
    c.beginPath();
    c.moveTo(-W / 2 - 30, -78); c.lineTo(W / 2 + 30, -90); c.lineTo(W / 2 + 30, 82); c.lineTo(-W / 2 - 30, 70); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.32)';
    for (let i = 0; i < 8; i++) {
      const x = -560 + i * 160 + (i % 3) * 26;
      c.beginPath(); c.moveTo(x, -76); c.lineTo(x + 22, -77); c.lineTo(x - 10, 76); c.lineTo(x - 34, 75); c.closePath(); c.fill();
    }
    // borders
    c.strokeStyle = 'rgba(165,39,29,.9)'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(-W / 2, 72); c.lineTo(W / 2, 84); c.stroke();
    c.strokeStyle = 'rgba(224,168,74,.5)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-W / 2, -82); c.lineTo(W / 2, -94); c.stroke();
    // scuffs
    c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 3;
    for (let i = 0; i < 12; i++) { const x = -560 + i * 102; line(c, x, -74, x - 30, 74); }
  }

  function pixelTextWidth(c, text, size, spacing) {
    c.save(); c.font = '400 ' + size + 'px ' + PIXEL_FONT;
    const chars = Array.from(String(text || '')); let w = 0;
    for (const ch of chars) w += c.measureText(ch).width;
    c.restore();
    return w + Math.max(0, chars.length - 1) * spacing;
  }
  function drawPixelSpaced(c, text, cx, y, size, spacing, color, shadow, shadowPx) {
    const chars = Array.from(String(text || ''));
    c.save(); c.font = '400 ' + size + 'px ' + PIXEL_FONT;
    c.textBaseline = 'middle'; c.textAlign = 'left';
    const widths = []; let total = 0;
    for (const ch of chars) { const w = c.measureText(ch).width; widths.push(w); total += w; }
    total += Math.max(0, chars.length - 1) * spacing;
    const startX = Math.round(cx - total / 2);
    const paint = (dx, dy, col) => {
      c.fillStyle = col; let px = startX + dx;
      for (let i = 0; i < chars.length; i++) { c.fillText(chars[i], px, y + dy); px += widths[i] + spacing; }
    };
    if (shadow) paint(shadowPx, shadowPx, shadow);
    paint(0, 0, color);
    c.restore();
    return total;
  }
  let bossBandCols = null;
  function bossBandColumns() {
    if (bossBandCols) return bossBandCols;
    const rnd = mulberry32(0xB0551), widths = [4, 8, 12, 16, 20, 24, 28, 32], cols = [];
    let x = 0;
    while (x < W) {
      const w = Math.min(W - x, widths[Math.floor(rnd() * widths.length)]);
      cols.push({ x: x, w: w, topCut: rnd() < .34 ? (rnd() < .5 ? 8 : 4) : 0, botCut: rnd() < .34 ? (rnd() < .5 ? 8 : 4) : 0 });
      x += w;
    }
    bossBandCols = cols; return cols;
  }
  function drawBossBand(c) {
    const cols = bossBandColumns();
    c.save();
    c.beginPath();
    for (const col of cols) c.rect(col.x, 158 + col.topCut, col.w, 334 - col.botCut - (158 + col.topCut));
    c.clip();
    c.fillStyle = 'rgba(9,7,8,.94)'; c.fillRect(0, 158, W, 176);
    c.fillStyle = 'rgba(0,0,0,.30)';
    for (const base of [66, 232, 470, 708, 966, 1146]) {
      for (let y = 158; y < 322; y += 16) c.fillRect(base + Math.floor((y - 158) / 48) * 4, y, 8, 10);
    }
    const rnd = mulberry32(0xD17);
    c.fillStyle = 'rgba(180,150,110,.09)';
    for (let i = 0; i < 64; i++) c.fillRect(Math.floor(rnd() * 320) * 4, 162 + Math.floor(rnd() * 40) * 4, 4, 4);
    c.fillStyle = 'rgba(150,121,74,.75)';
    let dx = 0;
    while (dx < W) {
      const len = 8 + Math.floor(rnd() * 7) * 4;
      c.fillRect(dx, 166, Math.min(len, W - dx), 4);
      dx += len + 4 + Math.floor(rnd() * 4) * 4;
    }
    c.restore();
    for (const col of cols) {
      const bottom = 334 - col.botCut;
      c.fillStyle = '#b5382c'; c.fillRect(col.x, 322, col.w, 4);
      if (bottom > 326) { c.fillStyle = '#8f1418'; c.fillRect(col.x, 326, col.w, bottom - 326); }
      c.fillStyle = '#000'; c.fillRect(col.x, bottom, col.w, 4);
    }
  }
  function drawBossKicker(c, banner) {
    const text = banner.kicker || 'BOSS';
    const accent = banner.accent || '#ff8a45';
    let size = 32, spacing = 8;
    const raw = pixelTextWidth(c, text, size, spacing);
    if (raw > 1160) {
      const k = 1160 / raw;
      size = Math.max(18, Math.floor(size * k)); spacing = Math.max(3, Math.round(spacing * k * 10) / 10);
    }
    return drawPixelSpaced(c, text, W / 2, 186, size, spacing, accent, '#050303', 2);
  }
  function drawBossDiamonds(c, kickerWidth, accent) {
    const off = kickerWidth / 2 + 26 + 4;
    c.fillStyle = accent;
    for (const dir of [-1, 1]) {
      const x = Math.round(W / 2 + dir * off);
      c.fillRect(x - 2, 180, 4, 4); c.fillRect(x - 4, 184, 8, 4); c.fillRect(x - 2, 188, 4, 4);
    }
  }
  function bossTitleLayout(c, title) {
    const text = String(title || '');
    let size = 112, width = 0;
    for (; size >= 24; size -= 4) {
      c.save(); c.font = '400 ' + size + 'px ' + PIXEL_FONT; width = c.measureText(text).width; c.restore();
      if (width <= 1200) break;
    }
    size = Math.max(24, size);
    return { size: size, width: Math.min(width, 1200) };
  }
  const BOSS_OUTLINE_OFFSETS = [];
  for (let oy = -3; oy <= 3; oy++) for (let ox = -3; ox <= 3; ox++) if (Math.max(Math.abs(ox), Math.abs(oy)) === 3) BOSS_OUTLINE_OFFSETS.push([ox, oy]);
  function drawBossTitle(c, title, layout) {
    const text = String(title || '');
    c.save(); c.font = '400 ' + layout.size + 'px ' + PIXEL_FONT;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#3a0c0a';
    for (let k = 4; k >= 1; k--) c.fillText(text, W / 2 + k, 234 + k);
    c.fillStyle = '#050303';
    for (const off of BOSS_OUTLINE_OFFSETS) c.fillText(text, W / 2 + off[0], 234 + off[1]);
    c.fillStyle = '#f1e5cb'; c.fillText(text, W / 2, 234);
    c.restore();
  }
  function drawBossDivider(c, titleWidth) {
    const half = Math.round(Math.min(230, titleWidth * .28)), cx = W / 2, y = 280;
    c.fillStyle = '#8f1418'; c.fillRect(cx - half, y, half * 2, 4);
    c.fillStyle = '#b5382c'; c.fillRect(cx - half, y, half * 2, 2);
    c.fillStyle = '#efe2c6'; c.fillRect(cx - half - 2, y, 4, 4); c.fillRect(cx + half - 2, y, 4, 4);
    c.fillStyle = '#8a6e3e'; c.fillRect(cx - 40, y - 4, 80, 8);
    c.fillStyle = '#d9c49b'; c.fillRect(cx - 40, y - 4, 80, 4);
  }
  function drawBossIntroCard(c, banner) {
    drawBossBand(c);
    const kw = drawBossKicker(c, banner);
    drawBossDiamonds(c, kw, banner.accent || '#ff8a45');
    const layout = bossTitleLayout(c, banner.title);
    drawBossTitle(c, banner.title, layout);
    drawBossDivider(c, layout.width);
    drawPixelSpaced(c, banner.sub || '', W / 2, 304, 30, 6, '#c4b392', '#050303', 2);
  }
  let bossBannerCache = null;
  function bossBannerCanvas(banner) {
    if (typeof OffscreenCanvas === 'undefined') return null;
    const key = [banner.kicker, banner.title, banner.sub, banner.accent].join('\u0001');
    if (bossBannerCache && bossBannerCache.key === key) return bossBannerCache.cv;
    const cv = new OffscreenCanvas(W, 180), cc = cv.getContext('2d');
    if (!cc) return null;
    cc.imageSmoothingEnabled = false;
    cc.save(); cc.translate(0, -158); drawBossIntroCard(cc, banner); cc.restore();
    bossBannerCache = { key: key, cv: cv };
    return cv;
  }
  function drawBannerIntro(c, banner) {
    c.font = '400 25px ' + PIXEL_FONT;
    c.fillStyle = banner.accent || '#ff8a45';
    c.letterSpacing = '7px';
    c.fillText(banner.kicker || 'TRIAL', 0, -44);
    c.letterSpacing = '0px';
    c.font = '400 78px ' + PIXEL_FONT;
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,.9)'; c.lineWidth = 9;
    c.strokeText(banner.title, 0, 10);
    c.fillStyle = '#f1e5cb'; c.fillText(banner.title, 0, 10);
    c.fillStyle = 'rgba(165,39,29,.9)'; c.fillRect(-120, 44, 240, 3);
    c.fillStyle = '#e0a84a'; c.fillRect(-32, 42, 64, 7);
    c.font = '400 24px ' + PIXEL_FONT;
    c.fillStyle = '#c4b392';
    c.letterSpacing = '6px';
    c.fillText(banner.sub || '', 0, 61);
    c.letterSpacing = '0px';
  }
  function drawBannerTitle(c, banner) {
    c.font = '400 88px ' + PIXEL_FONT;
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,.9)'; c.lineWidth = 10;
    c.strokeText(banner.title, 0, 4);
    c.fillStyle = banner.color || '#f1e5cb'; c.fillText(banner.title, 0, 4);
    c.font = '400 26px ' + PIXEL_FONT;
    c.fillStyle = '#e0a84a'; c.letterSpacing = '7px';
    c.fillText(banner.sub || '', 0, 56);
    c.letterSpacing = '0px';
  }
  function drawBanner(c, banner, t) {
    if (!banner) return;
    const age = banner.age, dur = banner.dur;
    const inK = easeOut(clamp(age / .3, 0, 1));
    const outK = clamp((dur - age) / .4, 0, 1);
    const alpha = Math.min(inK, outK);
    if (alpha <= 0) return;
    const y = 238 - (1 - inK) * 22 - (1 - outK) * 26;
    const isBossCard = banner.type === 'intro' && /^BOSS /.test(banner.kicker || '');
    c.save();
    c.globalAlpha = alpha;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (isBossCard) {
      const slideY = y - 238, card = bossBannerCanvas(banner);
      if (card) c.drawImage(card, 0, 158 + slideY);
      else { c.translate(0, slideY); drawBossIntroCard(c, banner); }
      c.restore();
      return;
    }
    c.translate(W / 2, y); c.rotate(-.012);
    drawBannerCloth(c);
    if (banner.type === 'intro') drawBannerIntro(c, banner);
    else drawBannerTitle(c, banner);
    c.restore();
  }

  /* ============================================================
     PUBLIC API
     ============================================================ */
  IB.Draw = {
    W, H, TAU, GYS, ARENA, OUT, clamp, lerp, easeOut, easeInOut, mulberry32, reducedMotion, markerStyle,
    rgba, ell, line, tone, lgrad, rgrad, steel, rivet, stitch, chargeStateFor
  };
  IB.Art = {
    TORCHES,
    build() { buildBackground(); buildGrunge(); if (IB.ArenaArt && IB.ArenaArt.buildAll) IB.ArenaArt.buildAll(); buildGrungeOverlays(); },
    drawBackdrop, drawWeather, drawGroundFx, drawTelegraph, drawRing, drawGhost,
    drawMarkerRim, drawMarkerRingRim, drawBossSpawnFx, drawPassiveZone,
    drawPlayer, drawBoss, drawBreath, drawProjectile, drawParticle, drawParticles, drawBlood, drawBloodAir, drawGroundBlood, clearGroundBlood, stampBloodSplat, BLOOD_SPLAT_PAL, BLOOD_CELL, BLOOD_GY, softMarkerCtx, softMarkerColor, softMarkerGet, softMarkerSet, softMarkerGradFn, MARKER_ALPHA_SCALE, MARKER_WIDTH_SCALE, MARKER_MIN_WIDTH, MARKER_RIM_ALPHA, GUARD_BACKING_ALPHA, GUARD_BACKING_WIDTH_SCALE, ARENA_TINT_ACCENTS, TINT_ALPHA_SOFT, TINT_ALPHA_OVERLAY, TINT_FADE_MS, TINT_EDGE_CX, TINT_EDGE_CY, TINT_EDGE_INNER, TINT_EDGE_OUTER, TINT_EDGE_STOP, TINT_EDGE_ALPHA, TINT_EDGE_DARKEN, arenaTintColorAt, drawArenaTint, drawFloatingTexts, drawBanner, clampDrawPointToArena,
    drawPlayerAttack
  };
})();
