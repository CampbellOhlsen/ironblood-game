/* ============================================================
   IRONBLOOD - bossart.js
   Canvas art for the five later bosses: Vargr the Winter-Fang,
   Mordred the Drowned King, Ran the Tide-Weaver, Eirvig the
   Crimson Valkyrie and The Ironblood. Loaded after art.js.
   Each function draws in boss-local space: (0,0) = feet on the
   ground, up is negative y, default facing RIGHT (mirrored by faceX).
   ============================================================ */
(function () {
  'use strict';
  const IB = window.IB;
  const D = IB.Draw;
  const TAU = D.TAU, OUT = D.OUT;
  const clamp = D.clamp, lerp = D.lerp, rgba = D.rgba, tone = D.tone;
  const ell = D.ell, line = D.line, lgrad = D.lgrad, rgrad = D.rgrad, steel = D.steel, rivet = D.rivet;

  function ink(c, w) { c.strokeStyle = OUT; c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round'; }

  // Smooth path through points (quadratic midpoints).
  function smooth(c, pts) {
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const l = pts[pts.length - 1];
    c.lineTo(l[0], l[1]);
  }

  // Additive soft glow (cheaper than shadowBlur).
  function glow(c, x, y, r, col, a) {
    c.save(); c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(.5, rgba(col, a * .4)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.restore();
  }

  // Rising embers / sparks in a box (x0,y0 is the bottom, rises h).
  function embers(c, t, n, x0, yBase, w, h, col, seed) {
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const k = ((t * (.22 + (i % 5) * .05) + i * .173 + (seed || 0)) % 1);
      const ex = x0 + ((i * 97.13 + (seed || 0) * 51) % w) + Math.sin(t * 1.7 + i * 2.3) * 12;
      const ey = yBase - k * h;
      c.fillStyle = rgba(i % 3 ? col : '#ffe6a8', (1 - k) * .8);
      c.beginPath(); c.arc(ex, ey, Math.max(.4, 1.4 + (i % 3) * .7 - k * .8), 0, TAU); c.fill();
    }
    c.restore();
  }

  // Small rune glyph centred on (x,y), half-size s. kind 0..4.
  function rune(c, x, y, s, kind) {
    c.beginPath();
    if (kind === 0) { c.moveTo(x, y - s); c.lineTo(x, y + s); c.moveTo(x, y - s * .6); c.lineTo(x + s * .6, y - s * .1); c.moveTo(x, y + s * .1); c.lineTo(x - s * .6, y + s * .6); }
    else if (kind === 1) { c.moveTo(x - s * .6, y + s); c.lineTo(x, y - s); c.lineTo(x + s * .6, y + s); c.moveTo(x - s * .34, y + s * .3); c.lineTo(x + s * .34, y + s * .3); }
    else if (kind === 2) { c.moveTo(x, y - s); c.lineTo(x, y + s); c.moveTo(x, y - s); c.lineTo(x + s * .6, y - s * .3); c.lineTo(x, y + s * .2); }
    else if (kind === 3) { c.moveTo(x - s * .55, y - s * .8); c.lineTo(x, y); c.lineTo(x + s * .55, y - s * .8); c.moveTo(x - s * .4, y + s * .2); c.lineTo(x, y + s * .9); c.lineTo(x + s * .4, y + s * .2); }
    else { c.moveTo(x - s * .55, y - s * .8); c.lineTo(x - s * .55, y + s * .8); c.moveTo(x - s * .55, y - s * .8); c.lineTo(x + s * .55, y); c.lineTo(x - s * .55, y + s * .8); }
    c.stroke();
  }

  // A little barnacle cone.
  function barnacle(c, x, y, r, col) {
    ell(c, x, y, r, r * .86, col || '#9fb0a6', OUT, Math.max(1.4, r * .26));
    ell(c, x, y - r * .08, r * .46, r * .38, '#14221f');
    c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.arc(x - r * .34, y - r * .38, r * .26, 0, TAU); c.fill();
  }

  // ============================================================
  // 1. VARGR THE WINTER-FANG - a huge frost wolf
  // ============================================================
  function vargrPaw(c, x, y, big) {
      ell(c, x, y, big ? 15 : 13, 7.5, lgrad(c, x - 10, y - 6, x + 10, y + 6, '#93a7bc', .22, -.3), OUT, 3.6);
      for (let i = 0; i < 3; i++) {
        const cx = x + 7 + i * 4;
        c.fillStyle = '#eef5f9'; ink(c, 2.2);
        c.beginPath(); c.moveTo(cx - 2.4, y - 1); c.lineTo(cx + 4.5, y + 3.4); c.lineTo(cx - 2, y + 2.6); c.closePath(); c.fill(); c.stroke();
      }
  }

  function vargrLeg(c, hx, hy, kx, ky, px, colHex, hi) {
      const pts = [[hx, hy], [kx, ky], [px + 2, -14], [px + 2, -5]];
      ink(c, 20); smooth(c, pts); c.stroke();
      const g = c.createLinearGradient(hx, hy, px, -4);
      g.addColorStop(0, tone(colHex, hi)); g.addColorStop(1, tone(colHex, -.34));
      c.strokeStyle = g; c.lineWidth = 13.5; smooth(c, pts); c.stroke();
      c.strokeStyle = 'rgba(240,247,252,.22)'; c.lineWidth = 3; smooth(c, [[hx - 3, hy], [kx - 3, ky], [px - 1, -14]]); c.stroke();
      vargrPaw(c, px + 5, -5, colHex !== '#3c4c60');
  }

  function vargrTail(c, sway) {
    // tail sweeping back with a wave
    const tp = [[-74, -88], [-100, -96], [-118, -114 + sway * .4], [-128, -136 + sway]];
    ink(c, 30); smooth(c, tp); c.stroke();
    c.strokeStyle = lgrad(c, -80, -104, -128, -132 + sway, '#7b90a8', .28, -.28); c.lineWidth = 22; smooth(c, tp); c.stroke();
    c.strokeStyle = 'rgba(226,238,245,.42)'; c.lineWidth = 7; smooth(c, [[-80, -97], [-102, -105], [-116, -122 + sway * .4]]); c.stroke();
    c.strokeStyle = 'rgba(22,34,50,.45)'; c.lineWidth = 2.2; smooth(c, [[-92, -90], [-108, -102], [-120, -120 + sway * .5]]); c.stroke();

  }

  function vargrBody(c, t, ph2, crouch, bob) {
    // ---- body ----
    c.save(); c.translate(-6 * crouch, 2.5 * crouch + bob * .4);
    c.beginPath();
    c.moveTo(-84, -66); c.quadraticCurveTo(-102, -92, -78, -110);
    c.quadraticCurveTo(-30, -126, 20, -120); c.quadraticCurveTo(48, -116, 62, -100);
    c.lineTo(66, -62); c.quadraticCurveTo(36, -46, -8, -48); c.quadraticCurveTo(-52, -50, -84, -66); c.closePath();
    c.fillStyle = lgrad(c, -60, -124, 40, -46, '#6f85a0', .26, -.46); c.fill(); ink(c, 5); c.stroke();
    c.save(); c.clip();
    // dark saddle across the back
    c.fillStyle = 'rgba(26,40,58,.62)';
    c.beginPath(); c.moveTo(-96, -96); c.quadraticCurveTo(-40, -132, 20, -126); c.quadraticCurveTo(50, -120, 66, -98); c.lineTo(50, -82); c.quadraticCurveTo(0, -96, -46, -88); c.lineTo(-90, -74); c.closePath(); c.fill();
    // pale belly
    c.fillStyle = 'rgba(219,230,239,.42)';
    c.beginPath(); c.moveTo(-70, -52); c.quadraticCurveTo(0, -40, 66, -58); c.lineTo(70, -40); c.lineTo(-70, -40); c.closePath(); c.fill();
    // soft top light
    c.fillStyle = 'rgba(236,245,250,.22)';
    c.beginPath(); c.ellipse(-18, -108, 46, 9, .05, 0, TAU); c.fill();
    // fur strokes
    c.strokeStyle = 'rgba(18,28,42,.42)'; c.lineWidth = 2.2;
    for (const f of [[-64, -84, -48, -70], [-48, -86, -30, -72], [-28, -88, -10, -74], [0, -86, 18, -72], [24, -84, 40, -70], [-54, -70, -40, -60], [8, -70, 22, -58]]) line(c, f[0], f[1], f[2], f[3]);
    c.strokeStyle = 'rgba(240,247,252,.34)'; c.lineWidth = 1.8;
    for (const f of [[-70, -100, -52, -86], [-40, -102, -22, -88], [-6, -100, 10, -86], [26, -98, 42, -84], [-38, -74, -22, -64], [30, -72, 44, -62]]) line(c, f[0], f[1], f[2], f[3]);
    c.restore();
    // old scars on the flank
    c.strokeStyle = 'rgba(242,248,251,.5)'; c.lineWidth = 2.2;
    line(c, -24, -88, -12, -78); line(c, -30, -79, -20, -71); line(c, 14, -78, 24, -70);
    // chest ruff
    c.fillStyle = lgrad(c, 48, -104, 82, -62, '#e2ecf3', .2, -.24); ink(c, 4);
    c.beginPath(); c.moveTo(46, -104); c.lineTo(66, -98); c.lineTo(58, -88); c.lineTo(80, -84); c.lineTo(62, -74); c.lineTo(82, -66); c.lineTo(58, -62); c.lineTo(66, -50); c.lineTo(44, -56); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(60,80,104,.4)'; c.lineWidth = 1.8;
    for (const f of [[54, -96, 66, -90], [56, -82, 72, -80], [52, -70, 70, -68]]) line(c, f[0], f[1], f[2], f[3]);
    // ice spikes along the spine
    const I = ph2 ? 1.25 : 1;
    for (const sp of [[-36, -120, 24], [-10, -125, 30], [14, -123, 26], [36, -118, 20]]) {
      const bx = sp[0], by = sp[1], h = sp[2] * I + (ph2 ? Math.sin(t * 5 + bx) * 1.5 : 0);
      c.fillStyle = lgrad(c, bx - 10, by - h, bx + 8, by, '#a8ecff', .45, -.35); ink(c, 3.2);
      c.beginPath(); c.moveTo(bx - 9, by + 4); c.lineTo(bx - 5, by - h * .55); c.lineTo(bx - 10, by - h); c.lineTo(bx + 2, by - h * .55); c.lineTo(bx + 9, by + 4); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 1.5; line(c, bx - 5, by - h * .3, bx - 7, by - h * .82);
      c.strokeStyle = 'rgba(20,60,90,.4)'; c.lineWidth = 1.3; line(c, bx + 3, by - h * .2, bx + 1, by - h * .6);
    }
    if (ph2) glow(c, 0, -128, 62, '#9fe6ff', .22);
    c.restore();

  }

  function vargrCollar(c, ph2) {
    // leather collar with an iron rune tag
    c.strokeStyle = OUT; c.lineWidth = 15; c.beginPath(); c.arc(70, -98, 34, -2.05, .1); c.stroke();
    c.strokeStyle = lgrad(c, 40, -120, 96, -72, '#4a3324', .25, -.3); c.lineWidth = 10; c.beginPath(); c.arc(70, -98, 34, -2.05, .1); c.stroke();
    c.strokeStyle = 'rgba(160,112,66,.55)'; c.lineWidth = 2.2; c.beginPath(); c.arc(70, -98, 36.5, -1.9, -.2); c.stroke();
    for (const a of [-1.8, -1.45, -1.1, -.75, -.4, -.05]) {
      const cx = 70 + Math.cos(a) * 34, cy = -98 + Math.sin(a) * 34;
      ink(c, 2.2); line(c, cx - 4, cy - 2, cx + 4, cy + 2);
    }
    ink(c, 3); c.beginPath(); c.arc(100, -80, 5, 0, TAU); c.stroke();
    ell(c, 101, -66, 10.5, 11.5, lgrad(c, 92, -78, 110, -54, '#9aa4a8', .34, -.3), OUT, 3.2);
    c.strokeStyle = ph2 ? '#c8f6ff' : '#7fd6f2'; c.lineWidth = 2.4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(101, -74); c.lineTo(101, -58); c.moveTo(101, -70); c.lineTo(107, -64); c.lineTo(101, -60); c.moveTo(101, -62); c.lineTo(95, -58); c.stroke();

  }

  function vargrMist(c, t, ph2, howl, breathT) {
    // frost mist from the nostrils
    if (ph2 || howl > .2 || breathT > 0) {
      const k0 = ph2 ? .34 : .26;
      for (let i = 0; i < 4; i++) {
        const k = ((t * .75 + i * .25) % 1);
        ell(c, 134 + k * 42, -124 - k * 8 + Math.sin(t * 3 + i) * 4, 5 + k * 11, 3.5 + k * 6, rgba('#d6f2ff', (1 - k) * k0));
      }
    }
  }

  function vargrHead(c, b, t, ph2, howl) {
    // ---- head (tilts up to howl) ----
    c.save(); c.translate(62, -108); c.rotate(-howl * .42); c.translate(-62, 108);
    // neck
    ink(c, 42); line(c, 52, -98, 76, -122); c.stroke();
    c.strokeStyle = lgrad(c, 50, -110, 82, -130, '#b9c9d8', .25, -.22); c.lineWidth = 34; line(c, 52, -98, 76, -122); c.stroke();
    c.strokeStyle = 'rgba(26,40,58,.42)'; c.lineWidth = 2.2;
    for (const n of [[58, -112, 64, -102], [66, -120, 72, -110], [74, -126, 80, -116]]) line(c, n[0], n[1], n[2], n[3]);
    // ears
    c.fillStyle = lgrad(c, 62, -176, 84, -146, '#c5d3e0', .3, -.25); ink(c, 3.6);
    c.beginPath(); c.moveTo(64, -144); c.lineTo(60, -176); c.lineTo(82, -152); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#33485f'; c.beginPath(); c.moveTo(66, -149); c.lineTo(64, -168); c.lineTo(77, -152); c.closePath(); c.fill();
    c.fillStyle = lgrad(c, 84, -180, 104, -148, '#e4edf4', .3, -.22); ink(c, 3.6);
    c.beginPath(); c.moveTo(84, -148); c.lineTo(94, -180); c.lineTo(102, -148); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#3a5068'; c.beginPath(); c.moveTo(87, -151); c.lineTo(94, -172); c.lineTo(99, -150); c.closePath(); c.fill();
    // cheek fluff
    c.fillStyle = '#cfdbe6'; ink(c, 3.2);
    c.beginPath(); c.moveTo(68, -114); c.lineTo(46, -106); c.lineTo(62, -100); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(64, -102); c.lineTo(46, -90); c.lineTo(68, -94); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(70, -94); c.lineTo(58, -82); c.lineTo(76, -86); c.closePath(); c.fill(); c.stroke();
    // skull
    c.beginPath();
    c.moveTo(62, -112);
    c.quadraticCurveTo(54, -136, 70, -148);
    c.quadraticCurveTo(84, -158, 98, -150);
    c.lineTo(108, -142); c.lineTo(130, -132);
    c.quadraticCurveTo(137, -128, 130, -122);
    c.lineTo(106, -116); c.lineTo(86, -108);
    c.quadraticCurveTo(70, -104, 62, -112);
    c.closePath();
    c.fillStyle = lgrad(c, 62, -152, 120, -112, '#dbe6ee', .25, -.22); c.fill(); ink(c, 4.2); c.stroke();
    // darker crown of the head
    c.fillStyle = 'rgba(76,95,117,.55)';
    c.beginPath(); c.moveTo(64, -124); c.quadraticCurveTo(64, -150, 86, -152); c.quadraticCurveTo(100, -148, 104, -140); c.quadraticCurveTo(86, -136, 76, -122); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.ellipse(92, -148, 12, 3.4, -.3, 0, TAU); c.fill();
    // scar across the snout
    c.strokeStyle = 'rgba(242,248,251,.6)'; c.lineWidth = 1.6; line(c, 112, -138, 118, -130); line(c, 110, -131, 116, -125);
    // brow
    c.fillStyle = '#3a4e66'; ink(c, 2.4);
    c.beginPath(); c.moveTo(84, -146); c.lineTo(108, -140); c.lineTo(105, -134); c.lineTo(86, -139); c.closePath(); c.fill(); c.stroke();
    // glowing eye with slit pupil
    glow(c, 96, -135, 13, '#9fe6ff', ph2 ? .6 : .42);
    ell(c, 96, -135, 6.6, 3.6, '#0a141e', '#05090d', 2, -.22);
    ell(c, 96.4, -135, 4.8, 2.5, ph2 ? '#e8fbff' : '#bff2ff', null, 0, -.22);
    ell(c, 97, -135, 1.3, 2.6, '#061018');
    c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(94.6, -136.2, 1, 0, TAU); c.fill();
    // nose
    ell(c, 130, -128, 6.4, 5, '#0e161f', OUT, 2.4);
    c.fillStyle = 'rgba(190,215,235,.5)'; c.beginPath(); c.ellipse(128, -130, 2.2, 1.1, -.3, 0, TAU); c.fill();
    // snarling mouth with fangs
    c.fillStyle = '#1c0a10'; ink(c, 3);
    c.beginPath(); c.moveTo(88, -113); c.lineTo(129, -121.4); c.lineTo(124, -112); c.lineTo(104, -105); c.lineTo(90, -106); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = lgrad(c, 84, -108, 122, -96, '#b7c8d6', .2, -.25); ink(c, 3.4);
    c.beginPath(); c.moveTo(82, -105); c.quadraticCurveTo(100, -92, 120, -104); c.lineTo(124, -112); c.lineTo(114, -105); c.quadraticCurveTo(100, -97, 86, -108); c.closePath(); c.fill(); c.stroke();
    // lower teeth
    c.fillStyle = '#f4f8fb'; ink(c, 2.2);
    c.beginPath(); c.moveTo(108, -106); c.lineTo(111, -116); c.lineTo(114, -104); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(96, -101); c.lineTo(99, -109); c.lineTo(102, -100); c.closePath(); c.fill(); c.stroke();
    // upper fangs
    c.beginPath(); c.moveTo(117, -121); c.lineTo(121, -104); c.lineTo(126, -121); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(105, -119); c.lineTo(107, -109); c.lineTo(111, -119); c.closePath(); c.fill(); c.stroke();
    vargrMist(c, t, ph2, howl, b.breathT);
    c.restore();

  }

  function vargrHowl(b) {
    return b.state === 'cast' && (b.act === 'howl' || b.act === 'breath') ? clamp((b.castT || 0) / .22, 0, 1) : 0;
  }

  function vargrCrouch(b) {
    return b.state === 'cast' && (b.act === 'pounce' || b.act === 'doublepounce') ? clamp((b.castT || 0) / .12, 0, 1) : 0;
  }

  function vargrPose(b, t) {
    const fx = b.faceX || 1;
    const ph2 = b.phase === 2;
    const mv = b.moveT || 0;
    const runK = b.state === 'idle' ? Math.abs(Math.sin(mv * 9)) : 0;
    return {
      fx, ph2, runK,
      bob: Math.sin(t * 2) * 1.6 + runK * 2.2,
      howl: vargrHowl(b), crouch: vargrCrouch(b),
      sway: Math.sin(t * 2.3) * 7
    };
  }

  function vargr(c, b, t) {
    const pose = vargrPose(b, t);
    c.save();
    c.scale(pose.fx, 1);
    c.lineJoin = 'round'; c.lineCap = 'round';
    vargrLeg(c, -58, -70, -80, -40, -74, '#3c4c60', 0);
    vargrLeg(c, 40, -70, 48, -38, 54, '#3c4c60', 0);
    vargrTail(c, pose.sway);
    vargrBody(c, t, pose.ph2, pose.crouch, pose.bob);
    vargrLeg(c, -46, -68, -62, -40, -52, '#8ea2b7', .22);
    vargrLeg(c, 56, -68, 64, -38, 72, '#9db1c5', .26);
    vargrCollar(c, pose.ph2);
    vargrHead(c, b, t, pose.ph2, pose.howl);
    c.restore();
  }

  // ============================================================
  // 2. MORDRED THE DROWNED KING - a bloated undead Viking king
  // ============================================================
  function mordredMist(c, t, ph2, GLOW) {
    // drowned mist at the feet
    if (ph2) {
      for (let i = 0; i < 5; i++) {
        const k = ((t * .25 + i * .21) % 1);
        ell(c, -70 + i * 36, -8 - k * 26, 22 + k * 10, 8 + k * 5, rgba(GLOW, (1 - k) * .16));
      }
      glow(c, 4, -106, 96, GLOW, .16 + .06 * Math.sin(t * 4));
    }

  }

  function mordredCloak(c) {
    // ---- tattered royal cloak ----
    c.fillStyle = lgrad(c, -96, -150, -34, -10, '#1f5a5a', .2, -.46); ink(c, 5.2);
    c.beginPath();
    c.moveTo(-30, -152); c.quadraticCurveTo(-80, -136, -96, -86);
    c.lineTo(-88, -74); c.lineTo(-100, -56); c.lineTo(-84, -46); c.lineTo(-98, -26); c.lineTo(-82, -20); c.lineTo(-90, -2); c.lineTo(-68, -14); c.lineTo(-56, -34); c.lineTo(-40, -58); c.closePath();
    c.fill(); c.stroke();
    // folds, highlight and gold trim
    c.strokeStyle = 'rgba(6,20,22,.5)'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-52, -130); c.quadraticCurveTo(-72, -90, -74, -34); c.stroke();
    c.beginPath(); c.moveTo(-74, -112); c.quadraticCurveTo(-88, -76, -88, -24); c.stroke();
    c.strokeStyle = 'rgba(110,200,186,.22)'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(-40, -140); c.quadraticCurveTo(-62, -104, -64, -46); c.stroke();
    c.strokeStyle = 'rgba(201,162,74,.5)'; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(-94, -86); c.lineTo(-86, -76); c.lineTo(-98, -57); c.lineTo(-83, -47); c.stroke();
    // holes in the cloth
    ell(c, -80, -66, 6, 8, 'rgba(6,16,18,.7)', null, 0, .3);
    ell(c, -62, -104, 4.5, 6, 'rgba(6,16,18,.65)', null, 0, -.2);

  }

  function mordredLegs(c) {
    // ---- back leg ----
    c.fillStyle = steel(c, -50, -64, -8, -4, true); ink(c, 4.6);
    c.beginPath(); c.moveTo(-46, -64); c.lineTo(-12, -64); c.lineTo(-18, -36); c.lineTo(-14, -8); c.lineTo(-42, -6); c.lineTo(-52, -34); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(124,74,44,.55)'; c.beginPath(); c.ellipse(-36, -24, 7, 11, .3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(-22, -50, 5, 6, 0, 0, TAU); c.fill();
    ell(c, -34, -42, 12, 10, lgrad(c, -44, -50, -26, -34, '#7c6a4a', .3, -.32), OUT, 3.6);
    c.fillStyle = steel(c, -48, -10, 2, 2, true); ink(c, 4.4);
    c.beginPath(); c.moveTo(-44, -10); c.lineTo(-12, -10); c.lineTo(2, -2); c.lineTo(-2, 2); c.lineTo(-44, 2); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 2; line(c, -30, -9, -24, 1); line(c, -16, -9, -10, 1);

    // ---- front leg ----
    c.fillStyle = steel(c, 14, -66, 62, -4, true); ink(c, 4.8);
    c.beginPath(); c.moveTo(14, -66); c.lineTo(50, -66); c.lineTo(44, -38); c.lineTo(50, -8); c.lineTo(22, -6); c.lineTo(12, -36); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(63,143,134,.45)'; c.beginPath(); c.ellipse(34, -28, 8, 12, -.25, 0, TAU); c.fill(); c.beginPath(); c.ellipse(40, -52, 6, 5, 0, 0, TAU); c.fill();
    ell(c, 32, -44, 13, 11, lgrad(c, 20, -54, 46, -36, '#7c6a4a', .32, -.34), OUT, 3.8);
    rivet(c, 32, -44, 2.6, '#c9a24a');
    c.fillStyle = steel(c, 18, -10, 78, 2, true); ink(c, 4.6);
    c.beginPath(); c.moveTo(20, -10); c.lineTo(54, -10); c.lineTo(76, -3); c.lineTo(72, 2); c.lineTo(20, 2); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 2; line(c, 36, -9, 42, 1); line(c, 50, -9, 58, 1);
    c.strokeStyle = 'rgba(230,235,230,.3)'; c.lineWidth = 1.6; line(c, 26, -8, 50, -8);

  }

  function mordredBackArm(c) {
    // ---- back arm hanging heavy ----
    ink(c, 25); smooth(c, [[-48, -134], [-64, -108], [-66, -80]]); c.stroke();
    c.strokeStyle = lgrad(c, -60, -134, -70, -80, '#5a6258', .22, -.36); c.lineWidth = 17; smooth(c, [[-48, -134], [-64, -108], [-66, -80]]); c.stroke();
    c.strokeStyle = 'rgba(124,74,44,.55)'; c.lineWidth = 4; line(c, -70, -98, -58, -94);
    ell(c, -66, -72, 12, 11, lgrad(c, -76, -82, -56, -62, '#6f6a58', .34, -.36), OUT, 3.8);
    c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 2; line(c, -74, -72, -64, -68); line(c, -72, -66, -62, -66);
    // left pauldron (layered, barnacled)
    c.fillStyle = steel(c, -68, -150, -28, -118, true); ink(c, 4.6);
    c.beginPath(); c.moveTo(-66, -132); c.quadraticCurveTo(-60, -150, -42, -150); c.quadraticCurveTo(-26, -148, -26, -132); c.quadraticCurveTo(-44, -122, -66, -132); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(63,143,134,.5)'; c.beginPath(); c.ellipse(-52, -140, 8, 4, .3, 0, TAU); c.fill();
    c.fillStyle = 'rgba(124,74,44,.6)'; c.beginPath(); c.ellipse(-36, -138, 6, 5, 0, 0, TAU); c.fill();
    for (const rv of [[-58, -134], [-44, -146], [-32, -136]]) rivet(c, rv[0], rv[1], 2, '#b08a4a');
    barnacle(c, -46, -133, 4.4);
  }

  function mordredTorso(c, t, ph2, breathe, SKIN, GLOW) {
    // ---- bloated torso ----
    c.save(); c.translate(0, breathe * .5);
    c.fillStyle = rgrad(c, -10, -104, 8, 80, SKIN, .22, -.42); ink(c, 5);
    c.beginPath();
    c.moveTo(-48, -66); c.quadraticCurveTo(-64, -100, -46, -138);
    c.quadraticCurveTo(-24, -154, 8, -152); c.quadraticCurveTo(40, -152, 56, -126);
    c.quadraticCurveTo(66, -100, 54, -70); c.quadraticCurveTo(44, -44, 4, -40);
    c.quadraticCurveTo(-34, -42, -48, -66); c.closePath(); c.fill(); c.stroke();
    // belly highlight and shadow
    c.fillStyle = 'rgba(214,238,224,.18)'; c.beginPath(); c.ellipse(-26, -88, 16, 22, .3, 0, TAU); c.fill();
    c.fillStyle = 'rgba(6,20,20,.35)'; c.beginPath(); c.ellipse(10, -54, 44, 12, 0, 0, TAU); c.fill();
    // ribs on the torn side
    c.strokeStyle = 'rgba(14,36,32,.6)'; c.lineWidth = 4;
    for (const r of [[24, -82, 46, -78], [22, -72, 46, -68], [22, -62, 42, -59]]) { c.beginPath(); c.moveTo(r[0], r[1]); c.quadraticCurveTo((r[0] + r[2]) / 2, r[1] - 3, r[2], r[3]); c.stroke(); }
    c.strokeStyle = 'rgba(200,230,214,.2)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(26, -86); c.quadraticCurveTo(36, -87, 45, -84); c.stroke();
    // barnacles on the belly
    barnacle(c, -32, -62, 6.5); barnacle(c, -22, -56, 4.6); barnacle(c, -38, -54, 4);
    barnacle(c, 40, -88, 5.4); barnacle(c, 30, -94, 3.6);

    // ---- rusted cuirass over the chest ----
    c.fillStyle = steel(c, -44, -152, 52, -100, true); ink(c, 5);
    c.beginPath();
    c.moveTo(-46, -142); c.quadraticCurveTo(-20, -158, 10, -156); c.quadraticCurveTo(40, -154, 56, -132);
    c.lineTo(50, -106); c.quadraticCurveTo(20, -94, -8, -98); c.quadraticCurveTo(-38, -102, -46, -142); c.closePath();
    c.fill(); c.stroke();
    // highlights and shadow
    c.fillStyle = 'rgba(228,238,236,.26)'; c.beginPath(); c.moveTo(-36, -140); c.quadraticCurveTo(-12, -152, 8, -150); c.lineTo(-2, -132); c.quadraticCurveTo(-20, -136, -34, -126); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.moveTo(16, -150); c.lineTo(48, -136); c.lineTo(44, -110); c.lineTo(14, -102); c.closePath(); c.fill();
    // rust and verdigris patches
    c.fillStyle = 'rgba(124,74,44,.62)'; c.beginPath(); c.ellipse(-22, -118, 11, 7, .3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(26, -138, 12, 6, -.4, 0, TAU); c.fill();
    c.fillStyle = 'rgba(63,143,134,.5)'; c.beginPath(); c.ellipse(-6, -104, 14, 5, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(42, -126, 5, 8, .2, 0, TAU); c.fill();
    // split where the curse glows through
    c.strokeStyle = 'rgba(8,16,16,.8)'; c.lineWidth = 5; c.beginPath(); c.moveTo(38, -150); c.lineTo(30, -134); c.lineTo(40, -122); c.lineTo(34, -104); c.stroke();
    c.strokeStyle = rgba(GLOW, ph2 ? 1 : .7); c.lineWidth = 2.2; c.beginPath(); c.moveTo(38, -148); c.lineTo(30.6, -134); c.lineTo(40, -122.6); c.lineTo(34.6, -107); c.stroke();
    if (ph2) glow(c, 34, -128, 26, GLOW, .4);
    // plate edges and rivets
    c.strokeStyle = 'rgba(30,20,12,.7)'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(-44, -136); c.quadraticCurveTo(-18, -150, 8, -150); c.stroke();
    for (const rv of [[-34, -108], [-18, -101], [0, -99], [20, -99], [38, -104]]) rivet(c, rv[0], rv[1], 2.6, '#b08a4a');
    // heavy chain draped across the chest
    c.strokeStyle = OUT; c.lineWidth = 6.5;
    c.beginPath(); c.moveTo(-40, -136); c.quadraticCurveTo(0, -102, 48, -122); c.stroke();
    c.strokeStyle = '#8a8f88'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(-40, -136); c.quadraticCurveTo(0, -102, 48, -122); c.stroke();
    c.strokeStyle = 'rgba(240,240,220,.45)'; c.lineWidth = 1.2; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(-40, -137); c.quadraticCurveTo(0, -103, 48, -123); c.stroke(); c.setLineDash([]);

    // ---- kelp belt with a shell clasp ----
    c.strokeStyle = OUT; c.lineWidth = 15; c.beginPath(); c.moveTo(-52, -72); c.quadraticCurveTo(0, -60, 58, -72); c.stroke();
    c.strokeStyle = lgrad(c, -52, -78, 56, -64, '#4f5a2e', .25, -.3); c.lineWidth = 10; c.beginPath(); c.moveTo(-52, -72); c.quadraticCurveTo(0, -60, 58, -72); c.stroke();
    c.strokeStyle = 'rgba(20,26,10,.55)'; c.lineWidth = 2;
    for (let i = 0; i < 9; i++) { const k = (i + .5) / 9, bx = lerp(-50, 56, k), by = -72 + Math.sin(k * Math.PI) * 10.4; line(c, bx - 4, by - 4, bx + 2, by + 5); }
    // scallop shell clasp
    c.fillStyle = rgrad(c, 0, -68, 2, 15, '#d9c7a8', .3, -.32); ink(c, 3.4);
    c.beginPath(); c.moveTo(0, -54); c.quadraticCurveTo(-17, -60, -13, -76); c.quadraticCurveTo(0, -82, 13, -76); c.quadraticCurveTo(17, -60, 0, -54); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(90,70,40,.6)'; c.lineWidth = 1.6;
    for (const a of [-.5, 0, .5]) line(c, 0, -55, Math.sin(a) * 13, -76 + Math.abs(a) * 4);

    // ---- rusted tassets hanging from the belt ----
    for (let i = 0; i < 4; i++) {
      const sx = -46 + i * 25, sw2 = 22;
      c.fillStyle = lgrad(c, sx, -66, sx + sw2, -30, i % 2 ? '#5a5a4e' : '#4e4c40', .28, -.34); ink(c, 4.2);
      c.beginPath(); c.moveTo(sx, -66); c.lineTo(sx + sw2, -66); c.lineTo(sx + sw2 - 1, -42); c.lineTo(sx + sw2 / 2, -30 - (i % 2) * 3); c.lineTo(sx + 1, -42); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = 'rgba(124,74,44,.5)'; c.beginPath(); c.ellipse(sx + sw2 * .5, -56 - (i % 2) * 4, 5, 4, .4, 0, TAU); c.fill();
      c.fillStyle = 'rgba(63,143,134,.4)'; c.beginPath(); c.ellipse(sx + sw2 * .25, -40, 3.4, 5, .2, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(230,230,205,.3)'; c.lineWidth = 1.4; line(c, sx + 3, -63, sx + 3, -43);
      rivet(c, sx + sw2 - 5, -62, 2.2, '#b08a4a');
    }

    mordredBackArm(c);
    c.restore(); // end torso breathing group

  }

  function mordredHead(c, t, ph2, GLOW) {
    // ---- head: corroded great helm, broken crown, kelp beard ----
    c.save(); c.translate(6, -168 + Math.sin(t * 1.7 + .8) * 1.2);
    // kelp beard
    for (let i = 0; i < 7; i++) {
      const bx = -22 + i * 7, sw3 = Math.sin(t * 1.6 + i * 1.3) * 3;
      const len = 34 + (i % 3) * 9;
      c.strokeStyle = OUT; c.lineWidth = 10; c.beginPath(); c.moveTo(bx, 8); c.quadraticCurveTo(bx - 4 + sw3, 8 + len * .5, bx + 2 + sw3 * 2, 8 + len); c.stroke();
      c.strokeStyle = i % 2 ? '#3c6b3a' : '#2c5234'; c.lineWidth = 6; c.beginPath(); c.moveTo(bx, 8); c.quadraticCurveTo(bx - 4 + sw3, 8 + len * .5, bx + 2 + sw3 * 2, 8 + len); c.stroke();
      c.strokeStyle = 'rgba(160,200,120,.35)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(bx - 1, 10); c.quadraticCurveTo(bx - 5 + sw3 * .5, 8 + len * .4, bx - 1 + sw3, 8 + len * .75); c.stroke();
    }
    // helm dome
    c.fillStyle = steel(c, -26, -38, 26, 8, true); ink(c, 4.8);
    c.beginPath(); c.moveTo(-26, 2); c.quadraticCurveTo(-31, -22, -16, -34); c.quadraticCurveTo(4, -43, 24, -32); c.quadraticCurveTo(33, -22, 28, 0); c.lineTo(24, 8); c.lineTo(-22, 8); c.closePath(); c.fill(); c.stroke();
    // rust and verdigris on the helm
    c.fillStyle = 'rgba(124,74,44,.55)'; c.beginPath(); c.ellipse(-16, -20, 7, 5, .4, 0, TAU); c.fill(); c.beginPath(); c.ellipse(18, -18, 5, 6, -.2, 0, TAU); c.fill();
    c.fillStyle = 'rgba(63,143,134,.5)'; c.beginPath(); c.ellipse(-18, -6, 4, 8, .1, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(235,240,235,.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-14, -30); c.quadraticCurveTo(2, -37, 18, -30); c.stroke();
    for (const rv of [[-20, -12], [22, -8], [24, -24]]) rivet(c, rv[0], rv[1], 2, '#b08a4a');
    // eye slit
    c.fillStyle = '#040809'; ink(c, 2.6);
    c.beginPath(); c.moveTo(-20, -16); c.lineTo(23, -14); c.lineTo(23, -6); c.lineTo(-20, -8); c.closePath(); c.fill(); c.stroke();
    // glowing eyes
    glow(c, -6, -11, 11, GLOW, ph2 ? .7 : .5); glow(c, 13, -11, 12, GLOW, ph2 ? .7 : .5);
    ell(c, -6, -11.4, 4.2, 2.4, ph2 ? '#f2fffc' : '#bff8ee'); ell(c, 13, -11, 4.6, 2.6, ph2 ? '#f2fffc' : '#bff8ee');
    ell(c, -5, -11.4, 1.2, 2.3, '#062722'); ell(c, 14.4, -11, 1.3, 2.5, '#062722');
    // nose guard with lit edge
    c.fillStyle = lgrad(c, -4, -32, 6, 6, '#6a736a', .3, -.3); ink(c, 3);
    c.beginPath(); c.moveTo(0, -34); c.lineTo(6, -33); c.lineTo(6, 2); c.lineTo(4, 10); c.lineTo(1, 4); c.lineTo(-1, -10); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(235,240,235,.4)'; c.lineWidth = 1.3; line(c, 1.4, -31, 1.4, 0);
    // breathing holes on the cheek
    c.fillStyle = '#040809';
    for (const d of [[13, -1], [18, 0], [15, 4], [21, 4]]) { c.beginPath(); c.arc(d[0], d[1], 1.6, 0, TAU); c.fill(); }
    // barnacles on the helm
    barnacle(c, -22, -27, 4.2); barnacle(c, -14, -34, 3);
  }

  function mordredCrown(c, ph2, GLOW) {
    // drowned crown: band + broken points
    c.fillStyle = lgrad(c, -30, -40, 30, -28, '#a8873e', .38, -.38); ink(c, 3.8);
    c.beginPath(); c.moveTo(-29, -26); c.lineTo(-25, -38); c.lineTo(26, -40); c.lineTo(31, -28); c.lineTo(27, -22); c.lineTo(-25, -20); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = lgrad(c, -5, -60, 5, -36, '#b8944a', .34, -.36);
    for (const p of [[-27, -36, -31, -54, 15], [-12, -39, -15, -58, 17], [3, -40, 0, -60, 19], [17, -40, 24, -56, 14], [26, -38, 34, -47, 11]]) {
      c.beginPath(); c.moveTo(p[0] - 5, p[1]); c.lineTo(p[2], p[1] - p[4]); c.lineTo(p[0] + 5, p[1]); c.closePath(); c.fill(); c.stroke();
    }
    c.fillStyle = 'rgba(63,143,134,.5)'; c.beginPath(); c.ellipse(-12, -32, 9, 3.4, .1, 0, TAU); c.fill();
    for (const rv of [[-20, -29], [-4, -30], [12, -31], [24, -31]]) rivet(c, rv[0], rv[1], 1.9, '#d9b768');
    // broken chip on the crown
    c.fillStyle = '#0c1414'; c.beginPath(); c.moveTo(21, -40); c.lineTo(28, -34); c.lineTo(20, -32); c.closePath(); c.fill();
    c.restore();

  }

  function mordredRightPauldron(c) {
    // right pauldron
    c.fillStyle = steel(c, 34, -150, 74, -116, true); ink(c, 4.6);
    c.beginPath(); c.moveTo(32, -132); c.quadraticCurveTo(38, -152, 56, -152); c.quadraticCurveTo(74, -148, 74, -128); c.quadraticCurveTo(56, -118, 32, -132); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(63,143,134,.5)'; c.beginPath(); c.ellipse(56, -142, 9, 4.4, -.3, 0, TAU); c.fill();
    c.fillStyle = 'rgba(124,74,44,.55)'; c.beginPath(); c.ellipse(68, -132, 5, 5, 0, 0, TAU); c.fill();
    for (const rv of [[40, -134], [54, -148], [68, -136]]) rivet(c, rv[0], rv[1], 2, '#b08a4a');

  }

  function mordredSwordArm(c, t, ph2, lift, VERD, GLOW) {
    // ---- right arm + greatsword ----
    const gx = lerp(52, 34, lift), gy = lerp(-110, -148, lift);
    const rot = lerp(-.62, -2.1, lift);
    const ex = lerp(60, 50, lift), ey = lerp(-118, -134, lift);
    ink(c, 25); smooth(c, [[44, -134], [ex, ey], [gx, gy]]); c.stroke();
    c.strokeStyle = lgrad(c, 40, -140, gx, gy, '#6b6a5e', .25, -.36); c.lineWidth = 17; smooth(c, [[44, -134], [ex, ey], [gx, gy]]); c.stroke();
    c.strokeStyle = 'rgba(230,225,200,.22)'; c.lineWidth = 4; smooth(c, [[42, -136], [ex - 2, ey - 3]]); c.stroke();
    ell(c, ex, ey, 11, 10, lgrad(c, ex - 8, ey - 8, ex + 8, ey + 8, '#7c8a80', .3, -.34), OUT, 3.4);
    rivet(c, ex, ey, 2.2, '#b08a4a');

    c.save(); c.translate(gx, gy); c.rotate(rot);
    // pommel and wrapped grip
    ell(c, 0, -28, 6.5, 6.5, lgrad(c, -5, -34, 6, -22, VERD, .35, -.35), OUT, 3.2);
    c.fillStyle = lgrad(c, -5, -24, 5, -6, '#3d2c22', .25, -.3); ink(c, 3.4);
    c.beginPath(); c.rect(-5, -24, 10, 18); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(170,130,84,.55)'; c.lineWidth = 1.6;
    for (const wy of [-20, -15, -10]) line(c, -5, wy, 5, wy - 2.5);
    // crossguard: verdigris bar with curved quillons
    c.fillStyle = lgrad(c, -26, -8, 26, 2, VERD, .35, -.38); ink(c, 3.8);
    c.beginPath(); c.moveTo(-27, -3); c.quadraticCurveTo(-24, -10, -16, -8); c.lineTo(16, -8); c.quadraticCurveTo(24, -10, 27, -3); c.lineTo(22, 4); c.lineTo(-22, 4); c.closePath(); c.fill(); c.stroke();
    rivet(c, -18, -2, 2, '#d9b768'); rivet(c, 18, -2, 2, '#d9b768');
    // blade with a notched edge, fuller and glowing runes
    const BL = 132;
    c.fillStyle = lgrad(c, -13, 4, 13, BL, '#66736e', .3, -.34); ink(c, 4.6);
    c.beginPath();
    c.moveTo(-13, 4); c.lineTo(13, 4); c.lineTo(12, 44); c.lineTo(14, 52); c.lineTo(11, 60); c.lineTo(11, 96);
    c.lineTo(9, 112); c.lineTo(0, BL); c.lineTo(-9, 112); c.lineTo(-11, 96); c.lineTo(-11, 60); c.lineTo(-14, 52); c.lineTo(-11, 44); c.lineTo(-12, 22); c.closePath();
    c.fill(); c.stroke();
    // rust and verdigris on the blade
    c.save(); c.clip();
    c.fillStyle = 'rgba(124,74,44,.55)'; c.beginPath(); c.ellipse(-6, 34, 7, 12, .2, 0, TAU); c.fill(); c.beginPath(); c.ellipse(6, 84, 6, 14, -.2, 0, TAU); c.fill();
    c.fillStyle = 'rgba(63,143,134,.5)'; c.beginPath(); c.ellipse(5, 56, 5, 10, .1, 0, TAU); c.fill(); c.beginPath(); c.ellipse(-4, 104, 4, 8, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(230,240,236,.22)'; c.beginPath(); c.moveTo(-12, 4); c.lineTo(-4, 4); c.lineTo(-3, 108); c.lineTo(-9, 110); c.closePath(); c.fill();
    c.restore();
    // fuller and runes
    c.strokeStyle = 'rgba(8,14,14,.65)'; c.lineWidth = 4; line(c, 0, 12, 0, 102);
    c.strokeStyle = 'rgba(220,235,228,.28)'; c.lineWidth = 1.2; line(c, -2.4, 12, -2.4, 104);
    c.strokeStyle = rgba(GLOW, ph2 ? 1 : .82); c.lineWidth = 2.4; c.lineCap = 'round';
    rune(c, 0, 28, 6, 1); rune(c, 0, 48, 6, 2); rune(c, 0, 68, 6, 0); rune(c, 0, 88, 5.4, 4);
    if (ph2 || lift > .4) glow(c, 0, 62, 42, GLOW, .3);
    // edge highlights
    c.strokeStyle = 'rgba(240,248,244,.4)'; c.lineWidth = 1.4; line(c, -9.4, 10, -9, 96); line(c, 9.4, 10, 8.6, 94);
    c.restore();

    // gauntlet wrapped around the grip
    ell(c, gx, gy - 2, 12.5, 12, lgrad(c, gx - 9, gy - 11, gx + 9, gy + 9, '#6f6a58', .34, -.36), OUT, 3.8);
    c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 2;
    line(c, gx - 9, gy + 1, gx + 3, gy + 6); line(c, gx - 7, gy + 7, gx + 4, gy + 9);
    rivet(c, gx + 3, gy - 6, 2.2, '#b08a4a');

    // water dripping from the blade
    const mx = gx - 70 * Math.sin(rot), my = gy + 70 * Math.cos(rot);
    for (let i = 0; i < 3; i++) {
      const k = ((t * .85 + i * .31) % 1);
      ell(c, mx + (i - 1) * 4, my + 8 + k * k * 64, 1.8, 4.2, rgba('#a8ecf2', .55 * (1 - k)));
    }
  }

  function mordred(c, b, t) {
    const fx = b.faceX || 1;
    const ph2 = b.phase === 2;
    const lift = b.state === 'cast' ? Math.min(1, (b.castT || 0) / .2) : 0;
    const breathe = Math.sin(t * 1.9) * 1.6;
    c.save(); c.scale(fx, 1); c.lineJoin = 'round'; c.lineCap = 'round';

    const VERD = '#3f8f86', GLOW = '#5fe0c8', SKIN = '#5f8f80';

    mordredMist(c, t, ph2, GLOW);
    mordredCloak(c);
    mordredLegs(c);
    mordredTorso(c, t, ph2, breathe, SKIN, GLOW);
    mordredHead(c, t, ph2, GLOW);
    mordredCrown(c, ph2, GLOW);
    mordredRightPauldron(c);
    mordredSwordArm(c, t, ph2, lift, VERD, GLOW);
    c.restore();
  }

  // ============================================================
  // 3. RAN THE TIDE-WEAVER - a floating sea-witch with a tentacle skirt
  // ============================================================
  const R_SKIN = '#7fb8b0', R_TEN = '#2e6f6a', R_DEEP = '#1a4345', R_CORAL = '#d9786a', R_PEARL = '#d8e6e2', R_GLOW = '#7fe8ff';

  function ranLift(b) {
    return b.state === 'cast' && (b.act === 'trident' || b.act === 'tidal') ? Math.min(1, (b.castT || 0) / .2) : 0;
  }

  function ranPose(b, t) {
    return {
      fx: b.faceX || 1, ph2: b.phase === 2,
      hover: 16 + Math.sin(t * 1.7) * 4, lift: ranLift(b)
    };
  }

  function ranWaterRing(c, t, ph2) {
    // water ring under her in phase 2
    if (ph2) {
      c.save(); c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba(R_GLOW, .3); c.lineWidth = 4;
      c.beginPath(); c.ellipse(0, 18, 72 + Math.sin(t * 3) * 4, 24, 0, 0, TAU); c.stroke();
      c.strokeStyle = rgba(R_GLOW, .16); c.lineWidth = 3;
      c.beginPath(); c.ellipse(0, 18, 52 + Math.sin(t * 3 + 1) * 4, 18, 0, 0, TAU); c.stroke();
      c.restore();
    }

  }

  function ranTentaclePts(tn, t, i) {
    const amp = tn.far === 1 ? .7 : 1;
    return tn.pts.map((p, k) => [p[0] + (k ? Math.sin(t * 1.6 + i * 1.3 + k * .9) * (2 + k * 2.2) * amp : 0), p[1] + (k ? Math.cos(t * 1.4 + i + k) * 1.4 * amp : 0)]);
  }

  function ranTentacleSuckers(c, tn, i, pts) {
      // suckers along the inside of the curl
      for (let k = 1; k < pts.length - 1; k++) {
        const p = pts[k], off = i < 3 ? 4 : -3;
        ell(c, p[0] + off, p[1] + 4, 3.4, 2.4, rgba(R_PEARL, tn.far === 1 ? .42 : .78), OUT, 1.4);
        if (tn.far !== 1) { c.fillStyle = 'rgba(40,90,90,.7)'; c.beginPath(); c.arc(p[0] + off, p[1] + 4, 1.1, 0, TAU); c.fill(); }
      }
  }

  function ranTentacle(c, t, ph2, tn, i) {
      const pts = ranTentaclePts(tn, t, i);
      ink(c, 23); smooth(c, pts); c.stroke();
      const g = c.createLinearGradient(pts[0][0], pts[0][1], pts[pts.length - 1][0], pts[pts.length - 1][1]);
      g.addColorStop(0, tone(tn.col, tn.far === 1 ? -.12 : .22)); g.addColorStop(1, tone(tn.col, -.32));
      c.strokeStyle = g; c.lineWidth = 16; smooth(c, pts); c.stroke();
      // lit ridge
      c.strokeStyle = tn.far === 1 ? 'rgba(160,220,215,.12)' : 'rgba(210,244,240,.3)'; c.lineWidth = 3;
      smooth(c, pts.map(p => [p[0] - 2, p[1] - 3])); c.stroke();
      ranTentacleSuckers(c, tn, i, pts);
      const tip = pts[pts.length - 1];
      if (tn.far !== 1) ell(c, tip[0], tip[1], 5, 5, tone(tn.col, .28), OUT, 2.6);
      if (ph2 && tn.far !== 1) glow(c, tip[0], tip[1], 12, R_GLOW, .3);
  }

  function ranTentacles(c, t, ph2) {
    const T = [
      { pts: [[-20, -68], [-44, -58], [-68, -40], [-88, -18], [-80, -2]], col: R_DEEP, far: 1 },
      { pts: [[-14, -68], [-34, -46], [-50, -22], [-38, -8], [-22, -16]], col: R_TEN },
      { pts: [[-6, -68], [-14, -44], [-20, -20], [-8, -6], [8, -14]], col: R_TEN },
      { pts: [[8, -68], [16, -44], [20, -18], [40, -6], [48, -20]], col: '#2a6460' },
      { pts: [[14, -68], [38, -52], [58, -30], [78, -18], [86, -34]], col: R_DEEP, far: 1 },
      { pts: [[18, -68], [46, -62], [74, -52], [94, -36], [88, -16]], col: R_TEN },
      { pts: [[0, -68], [4, -34], [10, -10], [24, -2], [34, -12]], col: '#327873', far: 2 }
    ];
    for (let i = 0; i < T.length; i++) {
      ranTentacle(c, t, ph2, T[i], i);
    }
  }

  function ranHair(c, t) {
    // ---- floating hair behind the shoulders ----
    for (let i = 0; i < 4; i++) {
      const hp = [[-6, -156], [-26 - i * 7, -146 + i * 5 + Math.sin(t * 1.5 + i) * 4], [-52 - i * 9, -132 + i * 13 + Math.sin(t * 1.3 + i * 2) * 6], [-72 - i * 5, -112 + i * 17 + Math.sin(t * 1.4 + i) * 7]];
      ink(c, 22 - i * 2); smooth(c, hp); c.stroke();
      c.strokeStyle = i % 2 ? '#1c4a52' : '#163d46'; c.lineWidth = 15 - i; smooth(c, hp); c.stroke();
      c.strokeStyle = 'rgba(90,170,160,.35)'; c.lineWidth = 2.4; smooth(c, hp.map(p => [p[0] - 2, p[1] - 2])); c.stroke();
    }

  }

  function ranTorso(c) {
    // ---- torso and woven sea-grass corset ----
    c.fillStyle = lgrad(c, -20, -136, 18, -70, R_SKIN, .25, -.34); ink(c, 4.6);
    c.beginPath(); c.moveTo(-18, -66); c.quadraticCurveTo(-14, -86, -8, -98); c.quadraticCurveTo(-22, -112, -20, -132); c.quadraticCurveTo(0, -142, 20, -132); c.quadraticCurveTo(22, -112, 10, -98); c.quadraticCurveTo(16, -86, 20, -66); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(30,70,68,.45)'; c.lineWidth = 2; line(c, -8, -128, 2, -122); line(c, 6, -124, 14, -127);
    // corset
    c.fillStyle = lgrad(c, -16, -110, 16, -76, '#3f6f4a', .25, -.4); ink(c, 4.2);
    c.beginPath(); c.moveTo(-17, -108); c.quadraticCurveTo(0, -114, 17, -108); c.quadraticCurveTo(14, -90, 16, -76); c.quadraticCurveTo(0, -70, -16, -76); c.quadraticCurveTo(-14, -90, -17, -108); c.closePath(); c.fill(); c.stroke();
    c.save(); c.clip();
    c.strokeStyle = 'rgba(14,32,20,.55)'; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const y = -106 + i * 6; c.beginPath(); c.moveTo(-18, y); c.quadraticCurveTo(0, y + 4, 18, y); c.stroke(); }
    c.strokeStyle = 'rgba(150,210,160,.25)'; c.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) { const y = -103.4 + i * 6; c.beginPath(); c.moveTo(-14, y); c.quadraticCurveTo(0, y + 3, 14, y); c.stroke(); }
    c.restore();
    // lacing and shell clasp
    c.strokeStyle = R_CORAL; c.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) { const y = -102 + i * 7; line(c, -5, y, 5, y + 5); line(c, 5, y, -5, y + 5); }
    c.fillStyle = rgrad(c, -1, -81, 1, 8, '#e6d6b8', .3, -.3); ink(c, 2.6);
    c.beginPath(); c.moveTo(0, -72); c.quadraticCurveTo(-9, -77, -7, -86); c.quadraticCurveTo(0, -89, 7, -86); c.quadraticCurveTo(9, -77, 0, -72); c.closePath(); c.fill(); c.stroke();

    // pearl necklace with a glowing centre
    c.strokeStyle = 'rgba(20,44,44,.7)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-16, -131); c.quadraticCurveTo(0, -114, 18, -131); c.stroke();
    for (const p of [[-13, -124, 3.4], [-7, -119, 3.8], [7, -119, 3.8], [13, -124, 3.4]]) {
      ell(c, p[0], p[1], p[2], p[2], rgrad(c, p[0] - 1, p[1] - 1, .5, p[2], R_PEARL, .4, -.25), OUT, 2.2);
    }
    glow(c, 0, -113, 12, R_GLOW, .5);
    ell(c, 0, -112, 5.6, 5.6, rgrad(c, -1.6, -114, .5, 6, R_GLOW, .5, -.2), OUT, 2.6);
    c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.arc(-1.6, -113.6, 1.4, 0, TAU); c.fill();

    // shoulders
    ell(c, -18, -130, 9, 8, lgrad(c, -26, -136, -10, -124, R_SKIN, .25, -.3), OUT, 3.4);
    ell(c, 20, -130, 9, 8, lgrad(c, 12, -136, 28, -124, R_SKIN, .25, -.3), OUT, 3.4);

  }

  function ranArenaPoint(x, y, inset) {
    const arena = IB.ARENA || { cx: 640, cy: 462, rx: 560, ry: 224 };
    const pad = Math.max(0, Number(inset) || 0);
    const rx = Math.max(1, arena.rx - pad), ry = Math.max(1, arena.ry - pad * .72);
    const nx = (x - arena.cx) / rx, ny = (y - arena.cy) / ry;
    const l = Math.hypot(nx, ny);
    if (l <= 1) return { x, y };
    return { x: arena.cx + nx / l * rx, y: arena.cy + ny / l * ry };
  }

  function ranFarArm(c, t, ph2, ox, oy) {
    // far arm holding the swirling water orb
    const px = typeof ox === 'number' ? ox : -50, py = typeof oy === 'number' ? oy : -120;
    const dx = px + 50, dy = py + 120;
    const handX = -46 + dx, handY = -113 + dy;
    ink(c, 15); smooth(c, [[-18, -128], [-34 + dx * .7, -110 + dy * .7], [handX, handY]]); c.stroke();
    c.strokeStyle = lgrad(c, -20, -130, -46 + dx, -110 + dy, R_SKIN, .2, -.3); c.lineWidth = 10; smooth(c, [[-18, -128], [-34 + dx * .7, -110 + dy * .7], [handX, handY]]); c.stroke();
    c.strokeStyle = R_CORAL; c.lineWidth = 3.4; line(c, -41 + dx, -107 + dy, -35 + dx, -116 + dy);
    glow(c, px, py, 34 + Math.sin(t * 3) * 3, R_GLOW, ph2 ? .6 : .45);
    ell(c, px, py, 15, 15, rgrad(c, px - 4, py - 5, 2, 18, '#4fa8c8', .45, -.35), OUT, 3.6);
    c.save(); c.beginPath(); c.arc(px, py, 13, 0, TAU); c.clip();
    c.strokeStyle = 'rgba(230,252,255,.7)'; c.lineWidth = 2.4;
    c.beginPath(); c.arc(px + Math.cos(t * 2.2) * 4, py, 8, t * 3, t * 3 + 3.4); c.stroke();
    c.beginPath(); c.arc(px - Math.cos(t * 2.2) * 4, py, 11, t * 2 + 1, t * 2 + 4); c.stroke();
    c.restore();
    ell(c, px - 5, py - 6, 4.4, 2.8, 'rgba(255,255,255,.55)', null, 0, -.5);
    ell(c, px + 7, py + 7, 7, 6, lgrad(c, px, py + 2, px + 12, py + 12, R_SKIN, .25, -.3), OUT, 2.8);

  }

  function ranTrident(c, ph2, lift) {
    // ---- trident in the near hand ----
    c.save();
    if (lift > 0) { c.translate(56, -108); c.rotate(-lift * .5); c.translate(-56, 108); }
    ink(c, 9); line(c, 56, -16, 56, -186); c.stroke();
    c.strokeStyle = lgrad(c, 52, -186, 60, -16, '#5a4a3a', .3, -.3); c.lineWidth = 5.4; line(c, 56, -16, 56, -186); c.stroke();
    c.strokeStyle = 'rgba(210,180,140,.35)'; c.lineWidth = 1.6; line(c, 54.4, -180, 54.4, -24);
    ell(c, 56, -14, 4.4, 6, lgrad(c, 52, -20, 60, -8, '#8a949b', .3, -.3), OUT, 2.4);
    for (const by of [-62, -132]) { c.fillStyle = '#5a564f'; ink(c, 2.4); c.beginPath(); c.rect(51, by - 3, 10, 6); c.fill(); c.stroke(); }
    c.strokeStyle = R_CORAL; c.lineWidth = 4; line(c, 52, -84, 60, -90); line(c, 52, -92, 60, -98);
    // trident head
    c.fillStyle = lgrad(c, 40, -228, 72, -186, '#cfdde0', .35, -.3); ink(c, 3.8);
    c.beginPath();
    c.moveTo(56, -182);
    c.quadraticCurveTo(46, -190, 40, -204); c.quadraticCurveTo(36, -216, 40, -228); c.quadraticCurveTo(46, -216, 44, -204); c.lineTo(50, -196);
    c.lineTo(50, -214); c.lineTo(56, -230); c.lineTo(62, -214); c.lineTo(62, -196); c.lineTo(68, -204);
    c.quadraticCurveTo(66, -216, 72, -228); c.quadraticCurveTo(76, -216, 72, -204); c.quadraticCurveTo(66, -190, 56, -182);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.6; line(c, 56, -226, 56, -200);
    glow(c, 56, -224, 14, R_GLOW, ph2 || lift > .3 ? .55 : .3); glow(c, 42, -222, 10, R_GLOW, ph2 ? .45 : .22); glow(c, 70, -222, 10, R_GLOW, ph2 ? .45 : .22);
    c.strokeStyle = OUT; c.lineWidth = 7; line(c, 46, -186, 66, -186); c.stroke();
    c.strokeStyle = R_CORAL; c.lineWidth = 3.6; line(c, 46, -186, 66, -186);
    c.restore();
  }

  function ranNearArm(c) {
    // near arm gripping the shaft
    ink(c, 16); smooth(c, [[20, -128], [38, -116], [54, -108]]); c.stroke();
    c.strokeStyle = lgrad(c, 20, -130, 56, -104, R_SKIN, .25, -.32); c.lineWidth = 11; smooth(c, [[20, -128], [38, -116], [54, -108]]); c.stroke();
    c.strokeStyle = 'rgba(30,70,68,.45)'; c.lineWidth = 2; smooth(c, [[22, -126], [38, -114]]); c.stroke();
    c.strokeStyle = R_CORAL; c.lineWidth = 3.6; line(c, 42, -122, 47, -111);
    ell(c, 55, -106, 8, 7, lgrad(c, 48, -114, 62, -98, R_SKIN, .25, -.3), OUT, 3);
    c.strokeStyle = 'rgba(20,44,44,.65)'; c.lineWidth = 1.8; line(c, 52, -108, 58, -105); line(c, 53, -103, 59, -101);

  }

  function ranCoralBranch(c, bp) {
      ink(c, 10); smooth(c, bp); c.stroke();
      c.strokeStyle = lgrad(c, bp[0][0], bp[0][1], bp[bp.length - 1][0], bp[bp.length - 1][1], R_CORAL, .35, -.3); c.lineWidth = 6; smooth(c, bp); c.stroke();
      c.strokeStyle = 'rgba(255,214,196,.5)'; c.lineWidth = 1.8; smooth(c, bp.map(p => [p[0] - 1.6, p[1] - 1])); c.stroke();
  }

  function ranCrown(c, t, ph2) {
    // coral crown
    ranCoralBranch(c, [[-8, -14], [-14, -26], [-20, -36], [-26, -40]]);
    ranCoralBranch(c, [[-14, -25], [-20, -25], [-26, -28]]);
    ranCoralBranch(c, [[-2, -17], [-2, -30], [-6, -42], [-12, -52]]);
    ranCoralBranch(c, [[-3, -34], [4, -42], [2, -50]]);
    ranCoralBranch(c, [[6, -16], [14, -28], [24, -34], [30, -38]]);
    ranCoralBranch(c, [[14, -28], [20, -24], [28, -26]]);
    for (const pr of [[-20, -36, 3.6], [0, -30, 3], [-12, -52, 3.2], [24, -34, 3.4], [2, -20, 4], [14, -20, 3]]) {
      ell(c, pr[0], pr[1], pr[2], pr[2], rgrad(c, pr[0] - 1, pr[1] - 1, .4, pr[2], R_PEARL, .45, -.25), OUT, 2);
    }
    if (ph2) glow(c, 0, -34, 26, R_CORAL, .3);
  }

  function ranHead(c, t, ph2) {
    // ---- head ----
    c.save(); c.translate(4, -162 + Math.sin(t * 1.9 + .4) * 1.2);
    // fin ear
    c.fillStyle = lgrad(c, -12, -6, -28, 4, '#5f9a94', .3, -.3); ink(c, 3);
    c.beginPath(); c.moveTo(-12, -3); c.lineTo(-27, -10); c.lineTo(-18, 5); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(14,44,44,.5)'; c.lineWidth = 1.4; line(c, -15, -2, -24, -7); line(c, -15, 0, -21, 3);
    // face
    c.fillStyle = rgrad(c, -3, -3, 2, 22, R_SKIN, .28, -.3); ink(c, 4.2);
    c.beginPath(); c.moveTo(-14, -6); c.quadraticCurveTo(-17, 8, -5, 17); c.quadraticCurveTo(6, 21, 14, 8); c.quadraticCurveTo(18, -4, 10, -13); c.quadraticCurveTo(-4, -20, -14, -6); c.closePath(); c.fill(); c.stroke();
    // cheek shading and gill marks
    c.fillStyle = 'rgba(20,60,60,.3)'; c.beginPath(); c.ellipse(-8, 6, 4, 6, .3, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(20,64,64,.6)'; c.lineWidth = 2; line(c, -10, 2, -6, 6); line(c, -11, 7, -7, 11);
    // glowing eyes
    glow(c, -4, -2, 10, R_GLOW, ph2 ? .65 : .48); glow(c, 9, -2.5, 11, R_GLOW, ph2 ? .65 : .48);
    ell(c, -4, -2, 4.2, 2.6, '#082024', null, 0, -.14); ell(c, 9, -2.4, 4.6, 2.8, '#082024', null, 0, -.14);
    ell(c, -4, -2, 3.2, 1.9, ph2 ? '#ffffff' : '#dffbff', null, 0, -.14); ell(c, 9.2, -2.4, 3.5, 2, ph2 ? '#ffffff' : '#dffbff', null, 0, -.14);
    ell(c, -3.6, -2, .9, 1.9, '#0a3a44'); ell(c, 9.8, -2.4, 1, 2, '#0a3a44');
    // brows, nose, lips
    c.strokeStyle = '#163d46'; c.lineWidth = 2.4; line(c, -10, -7, -1, -6); line(c, 5, -7, 15, -6);
    c.strokeStyle = 'rgba(24,62,62,.65)'; c.lineWidth = 2; line(c, 3, -1, 4, 5); line(c, 1, 6, 6, 6);
    ell(c, 4, 10.5, 5, 2.2, '#245a5c', OUT, 1.8);
    // front hair strands framing the face
    for (const hs of [[[-12, -12], [-20, 2 + Math.sin(t * 1.6) * 2], [-16, 20 + Math.sin(t * 1.6 + 1) * 3]], [[14, -10], [20, 4 + Math.sin(t * 1.5 + 2) * 2], [14, 19 + Math.sin(t * 1.5 + 3) * 3]]]) {
      ink(c, 8); smooth(c, hs); c.stroke();
      c.strokeStyle = '#1c4a52'; c.lineWidth = 4.6; smooth(c, hs); c.stroke();
    }
    ranCrown(c, t, ph2);
    c.restore();
  }

  function ran(c, b, t) {
    const pose = ranPose(b, t);
    const { fx, ph2, hover, lift } = pose;
    c.save(); c.scale(fx, 1); c.lineJoin = 'round'; c.lineCap = 'round';
    c.save(); c.translate(0, -hover);
    ranWaterRing(c, t, ph2);
    ranTentacles(c, t, ph2);
    ranHair(c, t);
    ranTorso(c);
    // Keep the held water orb inside the arena rim even at the edge.
    if (Number.isFinite(b.x) && Number.isFinite(b.y)) {
      const orbW = ranArenaPoint(b.x + fx * -50, b.y - hover - 120, 18);
      ranFarArm(c, t, ph2, (orbW.x - b.x) * fx, orbW.y - b.y + hover);
    } else {
      ranFarArm(c, t, ph2);
    }
    ranTrident(c, ph2, lift);
    ranNearArm(c);
    ranHead(c, t, ph2);
    c.restore(); // hover
    c.restore(); // faceX
  }

  // ============================================================
  // 4. EIRVIG THE CRIMSON VALKYRIE - a winged war-maiden
  // ============================================================
  const E_BRONZE = '#b98a4a', E_GLOW = '#ff6a4a';

  function eirvigLift(b) {
    return b.state === 'cast' && (b.act === 'dive' || b.act === 'sweep' || b.act === 'gust') ? Math.min(1, (b.castT || 0) / .2) : 0;
  }

  function eirvigPose(b, t) {
    return {
      fx: b.faceX || 1, ph2: b.phase === 2,
      bob: Math.sin(t * 2.1) * 2, lift: eirvigLift(b), flap: Math.sin(t * 1.9) * .05
    };
  }

  function eirvigFeatherFan(c, rootX, rootY, list, dark, light, flap) {
      for (const f of list) {
        c.save(); c.translate(rootX + (f[3] || 0), rootY + (f[4] || 0)); c.rotate(f[0] + flap * (f[0] < 0 ? -1 : 1));
        const l = f[1], w = f[2];
        c.fillStyle = lgrad(c, 0, -w, l, w, f[5] ? light : dark, .3, -.38); ink(c, 3.2);
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * .42, -w, l, 0); c.quadraticCurveTo(l * .55, w * .95, 0, 0); c.closePath(); c.fill(); c.stroke();
        // shaft and barbs
        c.strokeStyle = 'rgba(255,150,120,.3)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(3, 0); c.quadraticCurveTo(l * .5, -w * .2, l * .9, -w * .06); c.stroke();
        c.strokeStyle = 'rgba(10,4,5,.4)'; c.lineWidth = 1.3;
        for (let k = 1; k <= 3; k++) { const px = l * k * .22; c.beginPath(); c.moveTo(px, -w * .3 * (1 - k * .15)); c.lineTo(px + l * .1, w * .45); c.stroke(); }
        c.restore();
      }
  }

  function eirvigWings(c, ph2, flap) {
    eirvigFeatherFan(c, -12, -124, [[2.95, 72, 11, 0, -8, 0], [2.76, 92, 12, 0, -4, 1], [2.54, 108, 13, 0, 0, 0], [2.32, 116, 13, 0, 2, 0], [2.1, 106, 12, 0, 4, 1]], '#4a1214', '#7a1c18', flap);
    eirvigFeatherFan(c, -14, -144, [[-2.95, 78, 12, 0, 10, 0], [-2.78, 96, 13, 0, 7, 1], [-2.56, 112, 14, 0, 4, 0], [-2.34, 120, 14, 0, 0, 0], [-2.12, 112, 13, 0, -2, 1], [-1.95, 94, 12, 0, -4, 0]], '#7a1c18', '#b03028', flap);
    // covert feathers over the roots
    eirvigFeatherFan(c, -12, -126, [[2.9, 44, 9, 0, -2, 1], [2.5, 52, 10, 0, 2, 1], [2.15, 44, 9, 0, 4, 0]], '#7a1c18', '#b03028', flap);
    eirvigFeatherFan(c, -14, -146, [[-2.9, 46, 10, 0, 6, 1], [-2.5, 54, 11, 0, 0, 1], [-2.1, 46, 9, 0, -4, 1]], '#8a2019', '#c24034', flap);
    if (ph2) { glow(c, -76, -150, 46, E_GLOW, .22); glow(c, -70, -80, 40, E_GLOW, .18); }

  }

  function eirvigAura(c, t, ph2) {
    if (ph2) { glow(c, -40, -140, 100, E_GLOW, .16 + .05 * Math.sin(t * 4)); embers(c, t, 10, -80, 0, 150, 190, E_GLOW, 3); }
  }

  function eirvigCloak(c, t) {
    // ---- crimson cloak streaming behind ----
    c.fillStyle = lgrad(c, -12, -150, -64, -20, '#7a1c18', .2, -.42); ink(c, 4.8);
    c.beginPath();
    c.moveTo(-8, -150); c.quadraticCurveTo(-40, -128, -58, -86);
    c.lineTo(-50, -76); c.lineTo(-58, -56 + Math.sin(t * 2.4) * 3); c.lineTo(-44, -50); c.lineTo(-48, -28 + Math.sin(t * 2.4 + 1) * 3); c.lineTo(-32, -34); c.lineTo(-22, -58); c.lineTo(-8, -76); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(20,6,6,.5)'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(-22, -132); c.quadraticCurveTo(-42, -102, -46, -56); c.stroke();
    c.strokeStyle = 'rgba(255,140,110,.22)'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(-16, -138); c.quadraticCurveTo(-32, -110, -36, -74); c.stroke();

  }

  function eirvigLegs(c) {
    // ---- legs ----
    // back leg
    c.fillStyle = lgrad(c, -26, -78, -8, -6, '#3a2c2b', .22, -.36); ink(c, 4.4);
    c.beginPath(); c.moveTo(-24, -78); c.lineTo(-8, -78); c.lineTo(-12, -44); c.lineTo(-10, -12); c.lineTo(-24, -10); c.lineTo(-28, -42); c.closePath(); c.fill(); c.stroke();
    ell(c, -19, -44, 8, 7, lgrad(c, -26, -50, -12, -38, E_BRONZE, .35, -.35), OUT, 3);
    ell(c, -16, -8, 11, 6, lgrad(c, -24, -12, -8, -2, '#4a3832', .3, -.3), OUT, 3.4);
    c.fillStyle = '#2e2422'; ink(c, 2.6); c.beginPath(); c.moveTo(-6, -8); c.lineTo(2, -3); c.lineTo(-6, -2); c.closePath(); c.fill(); c.stroke();
    // front leg
    c.fillStyle = lgrad(c, 6, -80, 28, -6, '#4a3832', .24, -.36); ink(c, 4.6);
    c.beginPath(); c.moveTo(8, -80); c.lineTo(26, -80); c.lineTo(22, -44); c.lineTo(28, -12); c.lineTo(12, -10); c.lineTo(6, -42); c.closePath(); c.fill(); c.stroke();
    ell(c, 15, -45, 9, 8, lgrad(c, 6, -52, 24, -38, E_BRONZE, .38, -.35), OUT, 3.2);
    rivet(c, 15, -45, 2.2, '#e0b568');
    ell(c, 22, -8, 12, 6.2, lgrad(c, 12, -12, 34, -2, '#4a3832', .32, -.3), OUT, 3.6);
    c.strokeStyle = 'rgba(230,200,150,.4)'; c.lineWidth = 1.6; line(c, 14, -10, 28, -8);
    c.strokeStyle = 'rgba(240,210,180,.22)'; c.lineWidth = 2; line(c, 12, -74, 11, -50);

    // leather battle skirt with tattered strips
    for (let i = 0; i < 5; i++) {
      const sx = -24 + i * 10, len = 26 + (i % 2) * 6;
      c.fillStyle = lgrad(c, sx, -88, sx + 9, -88 + len, i === 2 ? '#7a1c18' : '#3d2a22', .24, -.34); ink(c, 3);
      c.beginPath(); c.moveTo(sx - 1, -90); c.lineTo(sx + 9, -90); c.lineTo(sx + 8 + (i % 2 ? 2 : -2), -88 + len); c.lineTo(sx + 3, -86 + len - 4); c.lineTo(sx - 2, -88 + len); c.closePath(); c.fill(); c.stroke();
    }

  }

  function eirvigTorso(c, ph2) {
    // ---- torso: dark under-layer then bronze breastplate ----
    c.fillStyle = '#2b1c1c'; ink(c, 4.6);
    c.beginPath(); c.moveTo(-20, -86); c.quadraticCurveTo(-26, -112, -18, -138); c.quadraticCurveTo(0, -146, 18, -138); c.quadraticCurveTo(26, -112, 20, -86); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = lgrad(c, -20, -142, 22, -86, E_BRONZE, .4, -.4); ink(c, 4.8);
    c.beginPath(); c.moveTo(-17, -88); c.quadraticCurveTo(-23, -112, -15, -134); c.quadraticCurveTo(0, -143, 15, -134); c.quadraticCurveTo(23, -112, 17, -88); c.quadraticCurveTo(0, -82, -17, -88); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,230,180,.32)'; c.beginPath(); c.moveTo(-11, -130); c.quadraticCurveTo(0, -136, 8, -130); c.lineTo(2, -114); c.quadraticCurveTo(-6, -118, -10, -112); c.closePath(); c.fill();
    c.fillStyle = 'rgba(30,16,8,.34)'; c.beginPath(); c.moveTo(8, -134); c.lineTo(18, -112); c.lineTo(14, -90); c.lineTo(6, -96); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,230,180,.4)'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-16, -128); c.quadraticCurveTo(-20, -108, -14, -92); c.stroke();
    c.strokeStyle = 'rgba(40,22,10,.65)'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-17, -89); c.quadraticCurveTo(0, -83, 17, -89); c.stroke();
    // belt
    c.fillStyle = lgrad(c, 0, -94, 0, -82, '#3d2a22', .25, -.3); ink(c, 3.6);
    c.beginPath(); c.rect(-19, -94, 38, 11); c.fill(); c.stroke();
    ell(c, 1, -88, 5.4, 5, lgrad(c, -4, -93, 6, -83, E_BRONZE, .4, -.35), OUT, 2.6);
    // rune medallion
    ell(c, 2, -113, 11.5, 11.5, rgrad(c, 0, -116, 1, 12, '#6d1a17', .25, -.3), OUT, 3.4);
    c.strokeStyle = E_BRONZE; c.lineWidth = 2.6; c.beginPath(); c.arc(2, -113, 9, 0, TAU); c.stroke();
    c.strokeStyle = ph2 ? '#ffd9a0' : '#e0b568'; c.lineWidth = 2.4; rune(c, 2, -113, 4.6, 3);
    if (ph2) glow(c, 2, -113, 16, E_GLOW, .5);
    // shoulder pauldron
    ell(c, 18, -135, 10, 9, lgrad(c, 8, -144, 28, -126, E_BRONZE, .42, -.36), OUT, 3.6);

  }

  function eirvigFarArm(c) {
    // ---- far arm and round shield ----
    ink(c, 14); smooth(c, [[-16, -130], [-24, -116], [-22, -104]]); c.stroke();
    c.strokeStyle = lgrad(c, -16, -132, -24, -104, '#8a6a4a', .22, -.3); c.lineWidth = 9; smooth(c, [[-16, -130], [-24, -116], [-22, -104]]); c.stroke();
    c.save(); c.translate(-24, -100);
    ell(c, 0, 0, 28, 28, rgrad(c, -8, -9, 3, 32, '#8a2019', .3, -.42), OUT, 4.8);
    c.strokeStyle = E_BRONZE; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 23, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(60,30,10,.6)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 20.2, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(20,6,6,.4)'; c.lineWidth = 2; line(c, -19, -8, 19, -8); line(c, -20, 4, 20, 4);
    c.fillStyle = 'rgba(255,150,120,.16)'; c.beginPath(); c.moveTo(-10, -22); c.quadraticCurveTo(6, -24, 18, -12); c.lineTo(6, -8); c.quadraticCurveTo(-4, -14, -16, -10); c.closePath(); c.fill();
    ell(c, 0, 0, 8, 8, rgrad(c, -2, -3, 1, 9, E_BRONZE, .45, -.35), OUT, 3);
    c.strokeStyle = '#4a1410'; c.lineWidth = 2.4; rune(c, 0, 0, 4, 1);
    for (const rv of [[0, -21], [21, 0], [-21, 0], [0, 21]]) rivet(c, rv[0], rv[1], 2, '#e0b568');
    c.restore();

  }

  function eirvigNearArm(c) {
    // ---- near arm gripping the spear ----
    ink(c, 15); smooth(c, [[16, -132], [30, -118], [46, -112]]); c.stroke();
    c.strokeStyle = lgrad(c, 16, -134, 48, -110, '#c9c2b0', .25, -.32); c.lineWidth = 10; smooth(c, [[16, -132], [30, -118], [46, -112]]); c.stroke();
    ell(c, 30, -117, 8, 7, lgrad(c, 22, -124, 38, -110, E_BRONZE, .4, -.36), OUT, 3);

  }

  function eirvigSpear(c, ph2, lift) {
    // ---- spear ----
    c.save();
    if (lift > 0) { c.translate(52, -112); c.rotate(-lift * .55); c.translate(-52, 112); }
    ink(c, 9); line(c, 52, -10, 52, -170); c.stroke();
    c.strokeStyle = lgrad(c, 48, -170, 56, -10, '#4a3626', .3, -.3); c.lineWidth = 5.4; line(c, 52, -10, 52, -170); c.stroke();
    c.strokeStyle = 'rgba(230,190,140,.35)'; c.lineWidth = 1.6; line(c, 50.4, -164, 50.4, -20);
    ell(c, 52, -8, 4, 5.6, lgrad(c, 48, -14, 56, -2, '#8a949b', .3, -.3), OUT, 2.4);
    c.strokeStyle = '#6d4a30'; c.lineWidth = 5.4; line(c, 49.6, -118, 54.4, -106);
    c.strokeStyle = 'rgba(220,180,130,.4)'; c.lineWidth = 1.4; line(c, 50, -116, 54, -107);
    // bronze collar and leaf blade
    c.fillStyle = lgrad(c, 44, -174, 60, -166, E_BRONZE, .4, -.35); ink(c, 3.2);
    c.beginPath(); c.moveTo(43, -170); c.lineTo(61, -170); c.lineTo(57, -163); c.lineTo(47, -163); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = lgrad(c, 44, -212, 60, -168, '#c9d4d8', .4, -.34); ink(c, 3.8);
    c.beginPath(); c.moveTo(52, -214); c.quadraticCurveTo(61, -194, 58, -182); c.lineTo(52, -168); c.lineTo(46, -182); c.quadraticCurveTo(43, -194, 52, -214); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.6; line(c, 52, -208, 52, -174);
    glow(c, 52, -198, 16, E_GLOW, lift > .3 || ph2 ? .6 : .3);
    c.restore();
    // gauntlet over the grip
    ell(c, 49, -110, 7.5, 7, lgrad(c, 42, -118, 56, -102, '#c9c2b0', .3, -.32), OUT, 3);
    c.strokeStyle = 'rgba(30,20,10,.55)'; c.lineWidth = 1.8; line(c, 46, -112, 52, -108); line(c, 47, -107, 53, -104);

  }

  function eirvigWingFeather(c, x, y, ang, l, w) {
      c.save(); c.translate(x, y); c.rotate(ang);
      c.fillStyle = lgrad(c, 0, -w, l, w, '#f2ecdc', .25, -.3); ink(c, 2.6);
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * .5, -w, l, 0); c.quadraticCurveTo(l * .5, w * .7, 0, 0); c.closePath(); c.fill(); c.stroke();
      c.restore();
  }

  function eirvigHead(c, t, ph2) {
    // ---- head ----
    c.save(); c.translate(6, -160 + Math.sin(t * 2 + .5) * 1.2);
    // braids behind
    for (let i = 0; i < 2; i++) {
      const bx = -8 - i * 5, len = 44 + i * 8;
      ink(c, 12); c.beginPath(); c.moveTo(bx, 2); c.quadraticCurveTo(bx - 10 - i * 4, len * .5, bx - 4 - i * 6 + Math.sin(t * 1.7 + i) * 3, len); c.stroke();
      c.strokeStyle = i ? '#7a3a1e' : '#a8562a'; c.lineWidth = 7; c.beginPath(); c.moveTo(bx, 2); c.quadraticCurveTo(bx - 10 - i * 4, len * .5, bx - 4 - i * 6 + Math.sin(t * 1.7 + i) * 3, len); c.stroke();
      c.strokeStyle = E_BRONZE; c.lineWidth = 3; line(c, bx - 3 - i * 2, len * .55, bx + 2 - i * 2, len * .55 + 3);
    }
    // neck
    c.fillStyle = '#d9b696'; ink(c, 3.4); c.beginPath(); c.rect(-5, 6, 11, 14); c.fill(); c.stroke();
    // hair under the helm
    c.fillStyle = '#6d2f1a'; ink(c, 3.6);
    c.beginPath(); c.moveTo(-15, -6); c.quadraticCurveTo(-22, 6, -13, 14); c.lineTo(-8, 2); c.closePath(); c.fill(); c.stroke();
    // face
    c.fillStyle = rgrad(c, -2, -2, 2, 20, '#e4c4a4', .24, -.28); ink(c, 4);
    c.beginPath(); c.moveTo(-12, -10); c.quadraticCurveTo(-14, 6, -5, 14); c.quadraticCurveTo(4, 18, 11, 9); c.quadraticCurveTo(15, 0, 11, -10); c.quadraticCurveTo(0, -16, -12, -10); c.closePath(); c.fill(); c.stroke();
    // cheek shading
    c.fillStyle = 'rgba(120,70,50,.24)'; c.beginPath(); c.ellipse(-6, 6, 4, 6, .2, 0, TAU); c.fill();
    // war paint across the cheek
    c.strokeStyle = 'rgba(163,39,31,.85)'; c.lineWidth = 3.4; line(c, 2, 0, 8, 9); line(c, -3, 2, 3, 11);
    // ember eyes
    glow(c, -2, -3, 10, E_GLOW, ph2 ? .7 : .5); glow(c, 8, -3, 11, E_GLOW, ph2 ? .7 : .5);
    ell(c, -2, -3, 3.8, 2.4, '#2a0f0c', null, 0, -.16); ell(c, 8.4, -3, 4.2, 2.6, '#2a0f0c', null, 0, -.16);
    ell(c, -2, -3, 2.8, 1.6, ph2 ? '#fff1d6' : '#ffd0a0', null, 0, -.16); ell(c, 8.6, -3, 3.1, 1.8, ph2 ? '#fff1d6' : '#ffd0a0', null, 0, -.16);
    ell(c, -1.6, -3, .8, 1.7, '#5a1a12'); ell(c, 9.2, -3, .9, 1.8, '#5a1a12');
    // brows and lips
    c.strokeStyle = '#4a2414'; c.lineWidth = 2.2; line(c, -8, -8, 1, -7); line(c, 6, -8, 14, -7);
    c.strokeStyle = 'rgba(120,60,50,.6)'; c.lineWidth = 1.8; line(c, 3, 0, 4, 5);
    ell(c, 3, 9, 4.4, 2, '#8a4636', OUT, 1.8);
    // winged bronze helm with nose guard
    c.fillStyle = lgrad(c, -16, -28, 16, -2, E_BRONZE, .42, -.42); ink(c, 4.4);
    c.beginPath(); c.moveTo(-16, -2); c.quadraticCurveTo(-20, -22, 0, -28); c.quadraticCurveTo(20, -22, 16, -2); c.lineTo(10, -6); c.lineTo(4, -4); c.lineTo(2.4, 9); c.lineTo(-1.6, 9); c.lineTo(-3, -5); c.lineTo(-10, -7); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,236,190,.4)'; c.beginPath(); c.ellipse(-5, -19, 8, 4.4, -.4, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(50,28,10,.6)'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-15, -8); c.quadraticCurveTo(0, -14, 15, -8); c.stroke();
    c.strokeStyle = 'rgba(255,236,190,.45)'; c.lineWidth = 2.4; line(c, 1.2, -25, 1.2, 5);
    for (const rv of [[-11, -9], [11, -9]]) rivet(c, rv[0], rv[1], 2, '#e8c47a');
    // small white wing ornaments
    eirvigWingFeather(c, -13, -12, -2.75, 20, 5.4); eirvigWingFeather(c, -13, -10, -2.45, 24, 5.8); eirvigWingFeather(c, -13, -7, -2.15, 20, 5);
    eirvigWingFeather(c, 13, -12, -.35, 15, 4.6); eirvigWingFeather(c, 13, -9, -.65, 18, 5);
    if (ph2) glow(c, 2, -16, 26, E_GLOW, .3);
    c.restore();
  }

  function eirvig(c, b, t) {
    const pose = eirvigPose(b, t);
    const { fx, ph2, bob, flap, lift } = pose;
    c.save(); c.scale(fx, 1); c.lineJoin = 'round'; c.lineCap = 'round';
    c.translate(0, -bob);
    eirvigAura(c, t, ph2);
    eirvigWings(c, ph2, flap);
    eirvigCloak(c, t);
    eirvigLegs(c);
    eirvigTorso(c, ph2);
    eirvigFarArm(c);
    eirvigNearArm(c);
    eirvigSpear(c, ph2, lift);
    eirvigHead(c, t, ph2);
    c.restore();
  }

  // ============================================================
  // 5. THE IRONBLOOD - the final boss, a colossal death-king
  // ============================================================
  const I_IRON = '#2c2f36', I_TRIM = '#b98a4a', I_CLOAK = '#5a1210', I_GLOW = '#ff4a2e', I_HOT = '#ffb04d';

  function ironLift(b) {
    return b.state === 'cast' ? Math.min(1, (b.castT || 0) / .22) : 0;
  }

  function ironPulse(t, ph2) {
    return .72 + .28 * Math.sin(t * 3.2) + (ph2 ? .28 : 0);
  }

  function ironStep(b) {
    return b.state === 'idle' ? Math.abs(Math.sin((b.moveT || 0) * 6)) * 2 : 0;
  }

  function ironPose(b, t) {
    const ph2 = b.phase === 2;
    return {
      fx: b.faceX || 1, ph2, lift: ironLift(b), pulse: ironPulse(t, ph2),
      breathe: Math.sin(t * 1.7) * 2, step: ironStep(b)
    };
  }

  function ironAura(c, t, ph2) {
    if (ph2) glow(c, 6, -150, 150, I_GLOW, .2 + .05 * Math.sin(t * 4.5));

  }

  function ironCloak(c) {
    // ---- huge tattered cloak ----
    c.fillStyle = lgrad(c, -112, -196, -34, -10, I_CLOAK, .18, -.5); ink(c, 5.4);
    c.beginPath();
    c.moveTo(-26, -200); c.quadraticCurveTo(-82, -178, -104, -116);
    c.lineTo(-96, -100); c.lineTo(-112, -76); c.lineTo(-98, -62); c.lineTo(-116, -36); c.lineTo(-98, -30); c.lineTo(-106, -8); c.lineTo(-86, -22); c.lineTo(-78, -44);
    c.lineTo(-66, -36); c.lineTo(-58, -66); c.lineTo(-42, -86); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(8,2,2,.55)'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(-52, -176); c.quadraticCurveTo(-80, -130, -86, -52); c.stroke();
    c.beginPath(); c.moveTo(-78, -156); c.quadraticCurveTo(-102, -106, -102, -44); c.stroke();
    c.strokeStyle = 'rgba(255,140,100,.16)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-38, -188); c.quadraticCurveTo(-66, -148, -70, -78); c.stroke();
    c.strokeStyle = 'rgba(185,138,74,.5)'; c.lineWidth = 2.8;
    c.beginPath(); c.moveTo(-103, -115); c.lineTo(-95, -101); c.lineTo(-110, -77); c.lineTo(-97, -63); c.lineTo(-112, -39); c.stroke();
    ell(c, -88, -120, 7, 10, 'rgba(6,2,2,.6)', null, 0, .3);
    ell(c, -76, -70, 5, 7, 'rgba(6,2,2,.55)', null, 0, -.3);

  }

  function ironBackLeg(c, pulse) {
    // ---- back leg ----
    c.fillStyle = lgrad(c, -60, -96, -18, -4, I_IRON, .3, -.36); ink(c, 5);
    c.beginPath(); c.moveTo(-54, -96); c.lineTo(-18, -96); c.lineTo(-30, -64); c.lineTo(-26, -28); c.lineTo(-22, -10); c.lineTo(-62, -8); c.lineTo(-60, -30); c.lineTo(-66, -64); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(0,0,0,.32)'; c.beginPath(); c.moveTo(-36, -96); c.lineTo(-18, -96); c.lineTo(-30, -64); c.lineTo(-26, -28); c.lineTo(-22, -10); c.lineTo(-36, -10); c.lineTo(-40, -64); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(200,212,222,.24)'; c.lineWidth = 2.4; line(c, -58, -88, -62, -62); line(c, -62, -56, -57, -26);
    c.fillStyle = lgrad(c, -76, -78, -50, -54, '#4a525c', .34, -.36); ink(c, 4.2);
    c.beginPath(); c.moveTo(-68, -62); c.lineTo(-80, -84); c.lineTo(-62, -74); c.lineTo(-52, -62); c.lineTo(-60, -52); c.closePath(); c.fill(); c.stroke();
    rivet(c, -63, -64, 2.8, I_TRIM);
    c.fillStyle = lgrad(c, -64, -12, -8, 2, '#3a4048', .34, -.36); ink(c, 4.8);
    c.beginPath(); c.moveTo(-62, -12); c.lineTo(-24, -12); c.lineTo(-8, -4); c.lineTo(-12, 2); c.lineTo(-64, 2); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = I_TRIM; c.lineWidth = 2.6; line(c, -60, -10, -26, -10);
    c.fillStyle = '#59636e'; ink(c, 2.6);
    for (const tx of [-10, -4]) { c.beginPath(); c.moveTo(tx - 3, -4); c.lineTo(tx + 8, 1); c.lineTo(tx - 2, 2); c.closePath(); c.fill(); c.stroke(); }

  }

  function ironFrontLeg(c, pulse) {
    // ---- front leg ----
    c.fillStyle = lgrad(c, 10, -98, 62, -4, I_IRON, .32, -.36); ink(c, 5.2);
    c.beginPath(); c.moveTo(12, -98); c.lineTo(50, -98); c.lineTo(58, -64); c.lineTo(52, -28); c.lineTo(58, -10); c.lineTo(16, -8); c.lineTo(22, -30); c.lineTo(10, -64); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.1)'; c.beginPath(); c.moveTo(12, -98); c.lineTo(26, -98); c.lineTo(24, -64); c.lineTo(28, -30); c.lineTo(20, -10); c.lineTo(16, -8); c.lineTo(22, -30); c.lineTo(10, -64); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(200,212,222,.26)'; c.lineWidth = 2.4; line(c, 18, -90, 16, -64); line(c, 18, -56, 22, -26);
    c.fillStyle = lgrad(c, 26, -88, 62, -54, '#4a525c', .36, -.36); ink(c, 4.4);
    c.beginPath(); c.moveTo(32, -62); c.lineTo(44, -86); c.lineTo(58, -72); c.lineTo(64, -60); c.lineTo(54, -50); c.closePath(); c.fill(); c.stroke();
    rivet(c, 46, -66, 2.8, I_TRIM);
    c.strokeStyle = rgba(I_HOT, Math.min(1, .5 + .4 * pulse)); c.lineWidth = 2; c.beginPath(); c.moveTo(40, -70); c.lineTo(46, -62); c.lineTo(42, -56); c.stroke();
    c.fillStyle = lgrad(c, 16, -12, 84, 2, '#3a4048', .36, -.36); ink(c, 5);
    c.beginPath(); c.moveTo(16, -12); c.lineTo(56, -12); c.lineTo(80, -4); c.lineTo(76, 2); c.lineTo(16, 2); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = I_TRIM; c.lineWidth = 2.8; line(c, 22, -10, 56, -10);
    c.fillStyle = '#59636e'; ink(c, 2.6);
    for (const tx of [60, 68, 75]) { c.beginPath(); c.moveTo(tx - 3, -6); c.lineTo(tx + 9, 1); c.lineTo(tx - 2, 2); c.closePath(); c.fill(); c.stroke(); }
    c.fillStyle = 'rgba(124,74,44,.4)'; c.beginPath(); c.ellipse(40, -80, 6, 8, .2, 0, TAU); c.fill();

  }

  function ironTorsoPlate(c, ph2, pulse) {
    // tassets
    for (let i = 0; i < 5; i++) {
      const sx = -54 + i * 22;
      c.fillStyle = lgrad(c, sx, -102, sx + 21, -56, i % 2 ? '#3a4048' : '#2f343c', .32, -.38); ink(c, 4.4);
      c.beginPath(); c.moveTo(sx, -102); c.lineTo(sx + 21, -102); c.lineTo(sx + 21, -72); c.lineTo(sx + 10.5, -58 - (i % 2) * 4); c.lineTo(sx, -72); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = I_TRIM; c.lineWidth = 2.2; line(c, sx + 2, -99, sx + 19, -99);
      c.strokeStyle = 'rgba(200,212,222,.22)'; c.lineWidth = 1.6; line(c, sx + 3, -96, sx + 3, -74);
      rivet(c, sx + 16, -95, 2.2, I_TRIM);
    }
    // main cuirass
    c.fillStyle = lgrad(c, -50, -200, 52, -100, '#3b424c', .32, -.4); ink(c, 5.6);
    c.beginPath();
    c.moveTo(-56, -100); c.quadraticCurveTo(-74, -140, -58, -180); c.quadraticCurveTo(-30, -200, 6, -198);
    c.quadraticCurveTo(44, -196, 62, -170); c.quadraticCurveTo(74, -134, 56, -100); c.quadraticCurveTo(0, -90, -56, -100); c.closePath();
    c.fill(); c.stroke();
    c.save(); c.clip();
    c.fillStyle = 'rgba(214,226,236,.2)'; c.beginPath(); c.moveTo(-48, -184); c.quadraticCurveTo(-24, -196, 2, -194); c.lineTo(-4, -160); c.quadraticCurveTo(-28, -164, -50, -152); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.36)'; c.beginPath(); c.moveTo(26, -190); c.lineTo(72, -160); c.lineTo(60, -100); c.lineTo(24, -104); c.closePath(); c.fill();
    for (let i = 0; i < 3; i++) {
      const y = -132 + i * 10;
      c.strokeStyle = 'rgba(8,10,12,.6)'; c.lineWidth = 3; c.beginPath(); c.moveTo(-52, y); c.quadraticCurveTo(0, y + 8, 54, y); c.stroke();
      c.strokeStyle = 'rgba(210,222,232,.24)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-46, y + 2); c.quadraticCurveTo(0, y + 9.6, 48, y + 2); c.stroke();
    }
    c.strokeStyle = 'rgba(240,246,248,.28)'; c.lineWidth = 1.4;
    line(c, -36, -170, -24, -162); line(c, 32, -152, 42, -142); line(c, 40, -178, 50, -170); line(c, -42, -146, -32, -140);
    c.fillStyle = 'rgba(0,0,0,.36)';
    for (const d of [[-20, -176], [44, -166], [-44, -134], [28, -120]]) { c.beginPath(); c.ellipse(d[0], d[1], 3, 2, .4, 0, TAU); c.fill(); }
    c.restore();
    // bronze chest trim
    c.strokeStyle = '#1c120c'; c.lineWidth = 7; c.beginPath(); c.moveTo(-52, -102); c.quadraticCurveTo(0, -90, 54, -102); c.stroke();
    c.strokeStyle = lgrad(c, -52, -102, 54, -90, I_TRIM, .4, -.36); c.lineWidth = 3.6; c.beginPath(); c.moveTo(-52, -102); c.quadraticCurveTo(0, -90, 54, -102); c.stroke();
    c.strokeStyle = 'rgba(255,230,180,.42)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-48, -101.4); c.quadraticCurveTo(0, -90.4, 50, -101.4); c.stroke();
    for (const rv of [[-44, -99], [-24, -94], [24, -94], [44, -99]]) rivet(c, rv[0], rv[1], 2.6, '#d9b768');
    // collar gorget
    c.fillStyle = lgrad(c, -34, -204, 34, -184, '#3b424c', .34, -.38); ink(c, 4.4);
    c.beginPath(); c.moveTo(-34, -190); c.quadraticCurveTo(-20, -206, 4, -206); c.quadraticCurveTo(26, -204, 36, -188); c.lineTo(28, -180); c.quadraticCurveTo(2, -192, -26, -180); c.closePath(); c.fill(); c.stroke();
    for (const rv of [[-22, -189], [-6, -195], [10, -195], [24, -188]]) rivet(c, rv[0], rv[1], 2.2, I_TRIM);
    // blazing rune fissures across the chest
    const fis = () => { c.beginPath(); c.moveTo(4, -188); c.lineTo(2, -166); c.lineTo(8, -150); c.lineTo(0, -132); c.lineTo(6, -114); c.moveTo(2, -166); c.lineTo(-16, -158); c.lineTo(-22, -144); c.lineTo(-34, -140); c.moveTo(8, -150); c.lineTo(24, -142); c.lineTo(28, -128); c.lineTo(40, -120); c.moveTo(0, -132); c.lineTo(-14, -122); };  c.save();
    c.strokeStyle = rgba(I_GLOW, .26 * pulse); c.lineWidth = 15; fis(); c.stroke();
    c.strokeStyle = rgba(I_GLOW, Math.min(1, .85 * pulse + .15)); c.lineWidth = 5.2; fis(); c.stroke();
    c.strokeStyle = rgba('#ffe6b8', .92); c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(4, -186); c.lineTo(2.4, -166); c.lineTo(8, -150.6); c.lineTo(.6, -133); c.lineTo(5.4, -117); c.stroke();
    c.restore();
    if (ph2) glow(c, 4, -150, 46, I_GLOW, .3);
    // belt and demon-skull buckle
    c.fillStyle = lgrad(c, 0, -112, 0, -94, '#221a16', .25, -.34); ink(c, 4.6);
    c.beginPath(); c.rect(-58, -111, 116, 16); c.fill(); c.stroke();
    c.strokeStyle = I_TRIM; c.lineWidth = 2.2; line(c, -54, -107.4, 54, -107.4); line(c, -54, -98.6, 54, -98.6);
    for (const bx of [-50, -40, 40, 50]) rivet(c, bx, -102, 2.2, I_TRIM);
    c.fillStyle = rgrad(c, 0, -102, 2, 18, '#6a6f78', .34, -.4); ink(c, 3.8);
    c.beginPath(); c.arc(2, -102, 15, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = lgrad(c, -4, -118, 8, -86, '#8a8f98', .3, -.36);
    c.beginPath(); c.moveTo(-6, -114); c.lineTo(-20, -122); c.lineTo(-12, -104); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(10, -114); c.lineTo(24, -122); c.lineTo(16, -104); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#0a0606'; c.beginPath(); c.ellipse(-2, -104, 4.6, 5.4, .15, 0, TAU); c.fill(); c.beginPath(); c.ellipse(8, -104, 4.6, 5.4, -.15, 0, TAU); c.fill();
    c.fillStyle = rgba(I_HOT, Math.min(1, .7 + .3 * pulse)); c.beginPath(); c.arc(-2, -104, 1.8, 0, TAU); c.fill(); c.beginPath(); c.arc(8, -104, 1.8, 0, TAU); c.fill();
    c.fillStyle = '#0a0606'; c.beginPath(); c.moveTo(3, -99); c.lineTo(-1, -92); c.lineTo(7, -92); c.closePath(); c.fill();
    c.strokeStyle = '#0a0606'; c.lineWidth = 2; line(c, -3, -89, -1, -85); line(c, 3, -89, 3, -85); line(c, 9, -89, 10, -85);

  }

  function ironPauldrons(c, pulse) {
    // ---- massive pauldrons ----
    // left pauldron with a horned skull
    c.fillStyle = lgrad(c, -92, -214, -34, -164, '#3e454f', .34, -.4); ink(c, 5.2);
    c.beginPath(); c.moveTo(-88, -178); c.quadraticCurveTo(-84, -206, -60, -210); c.quadraticCurveTo(-36, -208, -32, -182); c.quadraticCurveTo(-54, -164, -88, -178); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(214,226,236,.18)'; c.beginPath(); c.ellipse(-66, -198, 16, 6, -.2, 0, TAU); c.fill();
    c.fillStyle = 'rgba(0,0,0,.32)'; c.beginPath(); c.moveTo(-58, -208); c.quadraticCurveTo(-38, -204, -33, -183); c.quadraticCurveTo(-48, -176, -62, -182); c.closePath(); c.fill();
    c.strokeStyle = I_TRIM; c.lineWidth = 3.2; c.beginPath(); c.moveTo(-86, -177); c.quadraticCurveTo(-56, -162, -33, -180); c.stroke();
    for (const rv of [[-80, -184], [-66, -168], [-46, -168]]) rivet(c, rv[0], rv[1], 2.4, '#d9b768');
    c.fillStyle = lgrad(c, -104, -236, -76, -196, '#59636e', .36, -.4); ink(c, 4.2);
    c.beginPath(); c.moveTo(-84, -200); c.lineTo(-104, -234); c.lineTo(-68, -204); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-62, -206); c.lineTo(-64, -238); c.lineTo(-48, -204); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(230,240,248,.35)'; c.lineWidth = 1.8; line(c, -98, -226, -84, -204); line(c, -62, -232, -60, -208);
    // small horned skull badge
    c.fillStyle = rgrad(c, -62, -192, 2, 12, '#c9c2b0', .3, -.34); ink(c, 3.2);
    c.beginPath(); c.arc(-60, -192, 9.5, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#0a0606'; c.beginPath(); c.ellipse(-64, -193, 3, 3.6, .1, 0, TAU); c.fill(); c.beginPath(); c.ellipse(-56, -193, 3, 3.6, -.1, 0, TAU); c.fill();
    c.fillStyle = rgba(I_GLOW, .9); c.beginPath(); c.arc(-64, -193, 1.3, 0, TAU); c.fill(); c.beginPath(); c.arc(-56, -193, 1.3, 0, TAU); c.fill();
    c.fillStyle = '#c9c2b0'; ink(c, 2.6);
    c.beginPath(); c.moveTo(-68, -199); c.lineTo(-80, -208); c.lineTo(-65, -202); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-52, -199); c.lineTo(-40, -208); c.lineTo(-55, -202); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#0a0606'; c.lineWidth = 1.8; line(c, -63, -186, -62, -182); line(c, -57, -186, -57, -182);

    // right pauldron with spikes and a glowing crack
    c.fillStyle = lgrad(c, 34, -206, 92, -156, '#3e454f', .36, -.4); ink(c, 5.2);
    c.beginPath(); c.moveTo(32, -172); c.quadraticCurveTo(36, -198, 58, -202); c.quadraticCurveTo(84, -198, 88, -174); c.quadraticCurveTo(64, -156, 32, -172); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(214,226,236,.2)'; c.beginPath(); c.ellipse(52, -190, 14, 5.4, .2, 0, TAU); c.fill();
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.moveTo(62, -200); c.quadraticCurveTo(82, -194, 87, -175); c.quadraticCurveTo(72, -166, 60, -174); c.closePath(); c.fill();
    c.strokeStyle = I_TRIM; c.lineWidth = 3.2; c.beginPath(); c.moveTo(33, -171); c.quadraticCurveTo(60, -155, 87, -173); c.stroke();
    for (const rv of [[40, -176], [58, -162], [76, -166]]) rivet(c, rv[0], rv[1], 2.4, '#d9b768');
    c.fillStyle = lgrad(c, 60, -230, 104, -186, '#59636e', .36, -.4); ink(c, 4.2);
    c.beginPath(); c.moveTo(70, -192); c.lineTo(96, -222); c.lineTo(84, -188); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(50, -196); c.lineTo(50, -228); c.lineTo(64, -196); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(230,240,248,.35)'; c.lineWidth = 1.8; line(c, 90, -214, 74, -195); line(c, 50, -222, 53, -199);
    c.strokeStyle = rgba(I_HOT, Math.min(1, .55 + .4 * pulse)); c.lineWidth = 2.4; c.beginPath(); c.moveTo(70, -186); c.lineTo(74, -176); c.lineTo(68, -168); c.lineTo(72, -160); c.stroke();
  }

  function ironTorso(c, ph2, pulse, breathe, step) {
    c.save(); c.translate(0, breathe * .5 - step * .3);
    ironTorsoPlate(c, ph2, pulse);
    ironPauldrons(c, pulse);
    c.restore(); // torso group
  }

  function ironBackArm(c) {
    // ---- back arm with a chained gauntlet ----
    ink(c, 30); smooth(c, [[-62, -164], [-82, -128], [-76, -92]]); c.stroke();
    c.strokeStyle = lgrad(c, -60, -170, -86, -88, '#3a4048', .3, -.38); c.lineWidth = 21; smooth(c, [[-62, -164], [-82, -128], [-76, -92]]); c.stroke();
    c.strokeStyle = 'rgba(214,226,236,.22)'; c.lineWidth = 4; smooth(c, [[-66, -166], [-84, -130], [-79, -98]]); c.stroke();
    c.fillStyle = lgrad(c, -102, -138, -72, -116, '#59636e', .34, -.36); ink(c, 3.8);
    c.beginPath(); c.moveTo(-86, -132); c.lineTo(-102, -128); c.lineTo(-80, -116); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = I_TRIM; c.lineWidth = 5; line(c, -88, -108, -66, -104);
    ell(c, -74, -84, 15, 14, lgrad(c, -88, -98, -60, -70, '#3e454f', .34, -.4), OUT, 4.4);
    c.fillStyle = '#59636e'; ink(c, 3);
    for (const fx2 of [-86, -78, -70]) { c.beginPath(); c.moveTo(fx2, -74); c.lineTo(fx2 + 3, -62); c.lineTo(fx2 + 8, -72); c.closePath(); c.fill(); c.stroke(); }
    // chain hanging from the elbow
    c.strokeStyle = OUT; c.lineWidth = 5.4;
    c.beginPath(); c.moveTo(-78, -112); c.quadraticCurveTo(-98, -98, -88, -78); c.stroke();
    c.strokeStyle = '#8a8f88'; c.lineWidth = 3; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(-78, -112); c.quadraticCurveTo(-98, -98, -88, -78); c.stroke(); c.setLineDash([]);

  }

  function ironSwordArm(c, ph2, lift, pulse) {
    // ---- near arm and the rune greatsword ----
    const gx = lerp(52, 40, lift), gy = lerp(-166, -150, lift);
    const rot = lerp(-.1, -2.25, lift);
    const ex2 = lerp(74, 68, lift), ey2 = lerp(-138, -166, lift);
    const hx = gx - 2, hy = gy - 12;
    ink(c, 30); smooth(c, [[58, -164], [ex2, ey2], [hx, hy]]); c.stroke();
    c.strokeStyle = lgrad(c, 58, -170, gx, gy, '#3a4048', .32, -.38); c.lineWidth = 21; smooth(c, [[58, -164], [ex2, ey2], [hx, hy]]); c.stroke();
    c.strokeStyle = 'rgba(214,226,236,.24)'; c.lineWidth = 4; smooth(c, [[60, -168], [ex2 - 2, ey2 - 4], [hx - 4, hy - 6]]); c.stroke();
    ell(c, ex2, ey2, 12, 11, lgrad(c, ex2 - 8, ey2 - 9, ex2 + 8, ey2 + 9, '#4a525c', .36, -.38), OUT, 4);
    rivet(c, ex2, ey2, 2.6, I_TRIM);

    c.save(); c.translate(gx, gy); c.rotate(rot);
    // pommel, wrapped grip and spiked crossguard
    ell(c, 0, -40, 8, 8, lgrad(c, -6, -47, 6, -33, '#59636e', .34, -.4), OUT, 3.6);
    c.fillStyle = rgba(I_GLOW, Math.min(1, .6 + .3 * pulse)); c.beginPath(); c.arc(0, -40, 3, 0, TAU); c.fill();
    c.fillStyle = lgrad(c, -6, -34, 6, -8, '#3d2c22', .25, -.34); ink(c, 4);
    c.beginPath(); c.rect(-6, -34, 12, 26); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(170,130,84,.5)'; c.lineWidth = 1.8;
    for (const wy of [-28, -21, -14]) line(c, -6, wy, 6, wy - 3);
    c.fillStyle = lgrad(c, -36, -12, 36, 6, '#4a525c', .36, -.4); ink(c, 4.6);
    c.beginPath(); c.moveTo(-30, -8); c.lineTo(0, -11); c.lineTo(30, -8); c.lineTo(36, 0); c.lineTo(26, 6); c.lineTo(0, 4); c.lineTo(-26, 6); c.lineTo(-36, 0); c.closePath(); c.fill(); c.stroke();
    rivet(c, -22, -2, 2.4, I_TRIM); rivet(c, 22, -2, 2.4, I_TRIM);
    c.strokeStyle = I_TRIM; c.lineWidth = 2.6; line(c, -30, -7, 30, -7);
    // blade
    c.fillStyle = lgrad(c, -17, 6, 17, 166, '#3f4750', .34, -.36); ink(c, 5.4);
    c.beginPath();
    c.moveTo(-17, 6); c.lineTo(17, 6); c.lineTo(16, 100); c.lineTo(13, 134); c.lineTo(8, 152); c.lineTo(0, 166); c.lineTo(-8, 152); c.lineTo(-13, 134); c.lineTo(-16, 100); c.closePath();
    c.fill(); c.stroke();
    c.save(); c.clip();
    // bevel: lit left edge, dark right edge, dark fuller channel
    c.fillStyle = 'rgba(214,226,236,.3)'; c.beginPath(); c.moveTo(-16, 8); c.lineTo(-8, 8); c.lineTo(-7, 140); c.lineTo(-13, 134); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.34)'; c.beginPath(); c.moveTo(8, 8); c.lineTo(16, 8); c.lineTo(15, 100); c.lineTo(12, 134); c.lineTo(6, 152); c.lineTo(4, 120); c.closePath(); c.fill();
    c.fillStyle = 'rgba(8,9,11,.62)'; c.beginPath(); c.moveTo(-7, 12); c.lineTo(7, 12); c.lineTo(5, 144); c.lineTo(0, 158); c.lineTo(-5, 144); c.closePath(); c.fill();
    // nicks in the edge
    c.fillStyle = '#050607';
    c.beginPath(); c.moveTo(17, 70); c.lineTo(11, 74); c.lineTo(17, 78); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-17, 112); c.lineTo(-11, 116); c.lineTo(-17, 120); c.closePath(); c.fill();
    c.restore();
    // blazing runes down the fuller
    const rl = Math.min(1, .35 + .4 * pulse);
    c.strokeStyle = rgba(I_GLOW, rl); c.lineWidth = 8;
    rune(c, 0, 30, 8, 0); rune(c, 0, 58, 8, 1); rune(c, 0, 86, 8, 3); rune(c, 0, 112, 7, 2); rune(c, 0, 134, 5.4, 4);
    c.strokeStyle = rgba(I_HOT, .92); c.lineWidth = 3;
    rune(c, 0, 30, 8, 0); rune(c, 0, 58, 8, 1); rune(c, 0, 86, 8, 3); rune(c, 0, 112, 7, 2); rune(c, 0, 134, 5.4, 4);
    c.strokeStyle = 'rgba(255,246,220,.9)'; c.lineWidth = 1.2;
    rune(c, 0, 30, 8, 0); rune(c, 0, 58, 8, 1); rune(c, 0, 86, 8, 3);
    // edge highlights
    c.strokeStyle = 'rgba(255,220,180,.4)'; c.lineWidth = 1.8; line(c, -14, 14, -12, 130); line(c, 14.6, 14, 13, 92);
    if (ph2 || lift > .3) glow(c, 0, 84, 64, I_GLOW, .3);
    c.restore();

    // gauntlet wrapped around the grip
    ell(c, hx, hy, 15.5, 14, lgrad(c, hx - 10, hy - 12, hx + 10, hy + 12, '#3e454f', .34, -.4), OUT, 4.4);
    c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 2.4;
    line(c, hx - 10, hy - 1, hx + 4, hy + 5); line(c, hx - 8, hy + 6, hx + 6, hy + 9);
    c.strokeStyle = I_TRIM; c.lineWidth = 3; line(c, hx - 12, hy + 9, hx - 2, hy + 13);
    rivet(c, hx + 6, hy - 6, 2.6, I_TRIM);

  }

  function ironHorn(c, sx, dir, pulse) {
      c.fillStyle = lgrad(c, sx, -30, sx + dir * 26, -72, '#4a525c', .36, -.42); ink(c, 4.8);
      c.beginPath(); c.moveTo(sx - dir * 8, -26); c.bezierCurveTo(sx + dir * 10, -40, sx + dir * 28, -48, sx + dir * 22, -72);
      c.bezierCurveTo(sx + dir * 15, -56, sx + dir * 2, -48, sx - dir * 14, -30); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(240,246,248,.34)'; c.lineWidth = 2; c.beginPath(); c.moveTo(sx + dir * 21, -68); c.bezierCurveTo(sx + dir * 13, -54, sx + dir * 2, -44, sx - dir * 10, -32); c.stroke();
      c.strokeStyle = 'rgba(10,12,14,.55)'; c.lineWidth = 2.4;
      for (const k of [.3, .55, .78]) { const hx2 = sx + dir * (4 + k * 14), hy2 = -30 - k * 36; line(c, hx2 - dir * 6, hy2 - 2, hx2 + dir * 6, hy2 + 5); }
      c.strokeStyle = rgba(I_GLOW, Math.min(1, .35 + .35 * pulse)); c.lineWidth = 1.6; c.beginPath(); c.moveTo(sx + dir * 6, -34); c.quadraticCurveTo(sx + dir * 18, -46, sx + dir * 21, -64); c.stroke();
  }

  function ironCrown(c, ph2, pulse) {
    // iron crown band, gem and horns
    c.fillStyle = lgrad(c, -32, -34, 32, -20, '#3f464f', .36, -.4); ink(c, 4.4);
    c.beginPath(); c.moveTo(-31, -18); c.lineTo(-26, -32); c.lineTo(27, -35); c.lineTo(33, -22); c.lineTo(28, -16); c.lineTo(-27, -13); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = I_TRIM; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-29, -24); c.lineTo(30, -27); c.stroke();
    for (const rv of [[-20, -23], [-6, -24], [8, -25], [22, -26]]) rivet(c, rv[0], rv[1], 2.2, '#d9b768');
    glow(c, 2, -27, 14, I_GLOW, .7);
    c.fillStyle = lgrad(c, -3, -33, 7, -21, I_HOT, .4, -.3); ink(c, 2.8);
    c.beginPath(); c.moveTo(2, -34); c.lineTo(8, -27); c.lineTo(2, -20); c.lineTo(-4, -27); c.closePath(); c.fill(); c.stroke();
    ironHorn(c, -24, -1, pulse); ironHorn(c, 26, 1, pulse);
    c.fillStyle = lgrad(c, -12, -56, -4, -30, '#4a525c', .34, -.4); ink(c, 3.8);
    c.beginPath(); c.moveTo(-13, -32); c.lineTo(-8, -52); c.lineTo(-3, -33); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(8, -34); c.lineTo(12, -54); c.lineTo(17, -34); c.closePath(); c.fill(); c.stroke();
    if (ph2) glow(c, 2, -48, 36, I_GLOW, .28);
  }

  function ironHead(c, t, ph2, pulse) {
    // ---- head: skull-like helm with burning eyes and a horned iron crown ----
    c.save(); c.translate(4, -210 + Math.sin(t * 1.6 + .6) * 1.4);
    ell(c, 0, 16, 30, 12, '#1c2026', OUT, 4.4);
    c.fillStyle = lgrad(c, -28, -36, 28, 24, '#454c56', .34, -.42); ink(c, 5.4);
    c.beginPath(); c.moveTo(-26, 10); c.quadraticCurveTo(-32, -12, -18, -26); c.quadraticCurveTo(0, -37, 20, -28); c.quadraticCurveTo(31, -14, 28, 8); c.quadraticCurveTo(22, 22, 0, 25); c.quadraticCurveTo(-18, 24, -26, 10); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(214,226,236,.22)'; c.beginPath(); c.moveTo(-22, -12); c.quadraticCurveTo(-10, -32, 10, -32); c.lineTo(4, -20); c.quadraticCurveTo(-8, -20, -16, -6); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.moveTo(16, -30); c.quadraticCurveTo(28, -16, 27, 8); c.quadraticCurveTo(20, 20, 10, 23); c.lineTo(14, 4); c.quadraticCurveTo(16, -12, 10, -26); c.closePath(); c.fill();
    // heavy brow ridge and eye sockets
    c.fillStyle = '#1a1e24'; ink(c, 3.2);
    c.beginPath(); c.moveTo(-25, -13); c.lineTo(-2, -4); c.lineTo(24, -13); c.lineTo(24, -4); c.lineTo(-2, 6); c.lineTo(-25, -3); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#050607';
    c.beginPath(); c.moveTo(-20, -5); c.quadraticCurveTo(-10, -10, -2, -2); c.quadraticCurveTo(-8, 4, -20, -5); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(6, -2); c.quadraticCurveTo(16, -10, 25, -6); c.quadraticCurveTo(18, 4, 6, -2); c.closePath(); c.fill();
    // burning eyes
    glow(c, -10, -3, 15, '#ff8a3a', ph2 ? .85 : .62); glow(c, 15, -4, 16, '#ff8a3a', ph2 ? .85 : .62);
    ell(c, -10, -3, 4.8, 2.8, '#ffd27a', null, 0, .12); ell(c, 15.4, -4, 5, 3, '#ffd27a', null, 0, -.14);
    ell(c, -10, -3, 2.4, 2, '#fff6dc'); ell(c, 15.4, -4, 2.6, 2.2, '#fff6dc');
    ell(c, -9.4, -3, .9, 2.1, '#7a1c08'); ell(c, 17, -4, 1, 2.2, '#7a1c08');
    // nose cavity and jaw grille
    c.fillStyle = '#050607'; c.beginPath(); c.moveTo(2, 4); c.lineTo(-3, 13); c.lineTo(7, 13); c.closePath(); c.fill();
    c.strokeStyle = '#050607'; c.lineWidth = 3;
    for (const gg of [4, 9, 14, 19, 23]) line(c, gg, 14, gg - 1, 22);
    c.strokeStyle = rgba(I_HOT, Math.min(1, .4 + .35 * pulse)); c.lineWidth = 1.6;
    for (const gg of [4, 9, 14, 19, 23]) line(c, gg + .4, 15, gg - .5, 21);
    // chin guard with rivets
    c.fillStyle = lgrad(c, -28, 6, 28, 26, '#343a42', .3, -.4); ink(c, 4);
    c.beginPath(); c.moveTo(-20, 14); c.quadraticCurveTo(-4, 28, 20, 16); c.lineTo(18, 28); c.quadraticCurveTo(0, 34, -18, 26); c.closePath(); c.fill(); c.stroke();
    for (const rv of [[-15, 18], [16, 20]]) rivet(c, rv[0], rv[1], 2.2, I_TRIM);
    c.strokeStyle = 'rgba(240,246,248,.25)'; c.lineWidth = 1.4; line(c, -22, 0, -18, 12); line(c, 24, 2, 21, 12);
    ironCrown(c, ph2, pulse);
    c.restore();
  }

  function ironEmbers(c, t, ph2) {
    // phase-2 embers rising off the armour
    if (ph2) embers(c, t, 14, -96, 30, 200, 250, I_HOT, 7);
  }

  function ironblood(c, b, t) {
    const pose = ironPose(b, t);
    const { fx, ph2, lift, pulse, breathe, step } = pose;
    c.save(); c.scale(fx, 1); c.lineJoin = 'round'; c.lineCap = 'round';
    ironAura(c, t, ph2);
    ironCloak(c);
    ironBackLeg(c, pulse);
    ironFrontLeg(c, pulse);
    ironTorso(c, ph2, pulse, breathe, step);
    ironBackArm(c);
    ironSwordArm(c, ph2, lift, pulse);
    ironHead(c, t, ph2, pulse);
    ironEmbers(c, t, ph2);
    c.restore();
  }

  IB.BossArt = { vargr: vargr, mordred: mordred, ran: ran, eirvig: eirvig, ironblood: ironblood };
})();
