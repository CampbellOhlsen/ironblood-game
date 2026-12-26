/* ============================================================
   IRONBLOOD — enemyart.js
   Small stage foes (Draugr Thrall, Bone Slinger) and health
   pickups, drawn in the same grungy vector style as the roster.
   ============================================================ */
(function () {
  'use strict';
  const IB = window.IB = window.IB || {};
  const D = IB.Draw || {};
  const clamp = D.clamp || ((v, a, b) => Math.max(a, Math.min(b, v)));
  const TAU = Math.PI * 2;

  function healthBar(c, e) {
    const w = 44, h = 5, x = -w / 2, y = -(e.kind === 'ranged' ? 120 : 126);
    c.fillStyle = 'rgba(6,7,7,.88)'; c.fillRect(x - 1, y - 1, w + 2, h + 2);
    c.fillStyle = 'rgba(182,166,136,.35)'; c.fillRect(x, y, w, h);
    const k = clamp((e.hp == null ? 1 : e.hp) / Math.max(1, e.maxHp || 1), 0, 1);
    const g = c.createLinearGradient(x, 0, x + w, 0);
    if (e.kind === 'ranged') { g.addColorStop(0, '#8a6a2a'); g.addColorStop(1, '#ffe08a'); }
    else { g.addColorStop(0, '#8f1e16'); g.addColorStop(1, '#ff8a3d'); }
    c.fillStyle = g; c.fillRect(x, y, w * k, h);
    c.strokeStyle = 'rgba(0,0,0,.75)'; c.lineWidth = 1; c.strokeRect(x - 1, y - 1, w + 2, h + 2);
  }

  function draugr(c, e, t) {
    const wind = e.state === 'wind' ? clamp((e.stateT || 0) / Math.max(.1, e.windup || .5), 0, 1) : 0;
    const rec = e.state === 'recover' ? clamp((e.stateT || 0) / Math.max(.1, e.recover || .8), 0, 1) : 0;
    const bob = Math.sin(t * 3.4 + (e.seed || 0)) * 1.4;
    const stride = e.moving ? Math.sin((e.walkT || 0) * 10) * 5 : 0;
    D.ell(c, 0, 5, 30, 10, 'rgba(0,0,0,.46)');
    c.save(); c.translate(0, bob);
    c.lineCap = 'round';
    // legs and boots
    c.strokeStyle = '#1b1a17'; c.lineWidth = 13;
    c.beginPath(); c.moveTo(-9, -28); c.lineTo(-11 - stride, -4); c.stroke();
    c.beginPath(); c.moveTo(9, -28); c.lineTo(11 + stride, -4); c.stroke();
    c.strokeStyle = '#4b4337'; c.lineWidth = 8;
    c.beginPath(); c.moveTo(-9, -27); c.lineTo(-11 - stride, -6); c.stroke();
    c.beginPath(); c.moveTo(9, -27); c.lineTo(11 + stride, -6); c.stroke();
    D.ell(c, -12 - stride, -3, 9, 5.5, '#3a3128', '#070707', 2.5);
    D.ell(c, 12 + stride, -3, 9, 5.5, '#3a3128', '#070707', 2.5);
    // ragged skirt
    c.fillStyle = '#2f3d36'; c.strokeStyle = '#070707'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-17, -38); c.lineTo(17, -38); c.lineTo(20, -22);
    c.lineTo(12, -26); c.lineTo(7, -19); c.lineTo(1, -25); c.lineTo(-6, -18); c.lineTo(-12, -25); c.lineTo(-20, -21); c.closePath(); c.fill(); c.stroke();
    // hunched torso
    c.fillStyle = '#3d4e45'; c.strokeStyle = '#070707'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-17, -42); c.quadraticCurveTo(-25, -64, -14, -79); c.lineTo(10, -80);
    c.quadraticCurveTo(25, -66, 19, -42); c.closePath(); c.fill(); c.stroke();
    // ribs and belt
    c.strokeStyle = 'rgba(190,178,143,.5)'; c.lineWidth = 2;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-8, -66 + i * 7); c.lineTo(10, -64 + i * 7); c.stroke(); }
    c.strokeStyle = '#7a4a2c'; c.lineWidth = 4; c.beginPath(); c.moveTo(-16, -45); c.lineTo(18, -46); c.stroke();
    // strapped round shield on the off arm
    c.save(); c.translate(-17, -58); c.rotate(-.15);
    D.ell(c, 0, 0, 12, 15, '#57351f', '#070707', 3);
    D.ell(c, 0, 0, 6, 8, '#303a3a', '#8a6a45', 2);
    c.restore();
    // skull head under a rusted helm
    c.save(); c.translate(6, -88);
    D.ell(c, 0, 0, 12, 12.5, '#c8bea0', '#070707', 3);
    c.fillStyle = '#a99f83'; c.strokeStyle = '#070707'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-6, 7); c.lineTo(8, 7); c.lineTo(6, 16); c.lineTo(-4, 16); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#5d6868'; c.strokeStyle = '#070707'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(0, -3, 13, Math.PI * 1.02, Math.PI * 1.98); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#4a5454'; c.fillRect(-2.5, -6, 5, 17); c.strokeRect(-2.5, -6, 5, 17);
    c.fillStyle = '#7a4a2c'; c.fillRect(-13, -3, 26, 3.5);
    c.fillStyle = '#ffcf6a'; c.shadowColor = '#ff9a45'; c.shadowBlur = 8;
    c.beginPath(); c.arc(4.5, 2, 2.3, 0, TAU); c.fill(); c.shadowBlur = 0;
    c.restore();
    // cleaver arm: raised on windup, falls on release
    const raise = wind > 0 ? wind : (rec > 0 ? 1 - Math.min(1, rec * 1.7) : 0);
    const armAng = -1.15 + raise * -1.05 + (e.moving ? Math.sin((e.walkT || 0) * 10) * .12 : 0);
    c.save(); c.translate(15, -68); c.rotate(armAng);
    c.strokeStyle = '#070707'; c.lineWidth = 12; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(17, 3); c.stroke();
    c.strokeStyle = '#6f7a66'; c.lineWidth = 7;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(17, 3); c.stroke();
    D.ell(c, 19, 3, 6, 6, '#c8bea0', '#070707', 2.5);
    c.save(); c.translate(21, 3); c.rotate(.3);
    c.fillStyle = '#b9b3a2'; c.strokeStyle = '#070707'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(0, -4); c.lineTo(40, -8); c.lineTo(47, 4); c.lineTo(36, 11); c.lineTo(0, 6); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#7a4a2c'; c.lineWidth = 2; c.beginPath(); c.moveTo(4, 4); c.lineTo(36, 7); c.stroke();
    c.fillStyle = '#8f4a2c'; c.beginPath(); c.moveTo(26, -5); c.lineTo(34, -6); c.lineTo(31, 0); c.closePath(); c.fill();
    c.restore();
    c.restore();
    if (wind > .55) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = (wind - .55) * 1.7;
      D.ell(c, 50, -88, 18, 18, 'rgba(255,170,90,.35)');
      c.restore();
    }
    c.restore();
  }

  function slinger(c, e, t) {
    const wind = e.state === 'wind' ? clamp((e.stateT || 0) / Math.max(.1, e.windup || .65), 0, 1) : 0;
    const rec = e.state === 'recover' ? clamp((e.stateT || 0) / Math.max(.1, e.recover || 1.1), 0, 1) : 0;
    const bob = Math.sin(t * 3 + (e.seed || 0) + 1) * 1.6;
    const drift = e.moving ? Math.sin((e.walkT || 0) * 8) * 3.5 : 0;
    D.ell(c, 0, 5, 24, 8, 'rgba(0,0,0,.42)');
    c.save(); c.translate(0, bob);
    // tattered robe
    c.fillStyle = '#473a4a'; c.strokeStyle = '#070707'; c.lineWidth = 2.8;
    c.beginPath(); c.moveTo(-15, -55); c.quadraticCurveTo(-25, -32, -21 + drift, -5);
    c.lineTo(-10 + drift, -10); c.lineTo(-4 + drift, -3); c.lineTo(4 + drift, -10); c.lineTo(12 + drift, -3);
    c.lineTo(21 + drift, -6); c.quadraticCurveTo(24, -34, 14, -55); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#5b4a5c';
    c.beginPath(); c.moveTo(-7, -52); c.lineTo(6, -52); c.lineTo(10, -14); c.lineTo(-11, -14); c.closePath(); c.fill();
    // bone charms on a cord
    c.strokeStyle = '#b9b08f'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-14, -46); c.lineTo(15, -47); c.stroke();
    for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-11 + i * 7, -44); c.lineTo(-11 + i * 7, -35 - (i % 2) * 3); c.stroke(); }
    // hood
    c.fillStyle = '#3c3140'; c.strokeStyle = '#070707'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-18, -52); c.quadraticCurveTo(-21, -76, -7, -86); c.lineTo(8, -86);
    c.quadraticCurveTo(22, -75, 19, -52); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#120f14'; c.beginPath(); c.ellipse(5, -72, 10, 12, .1, 0, TAU); c.fill();
    // skull face in the hood
    D.ell(c, 6, -71, 7.5, 8.5, '#c9c0a3', '#070707', 2.2);
    c.fillStyle = '#161216'; c.beginPath(); c.arc(4, -73, 2, 0, TAU); c.fill(); c.beginPath(); c.arc(10, -73, 2, 0, TAU); c.fill();
    c.fillStyle = '#d8f0a0'; c.shadowColor = '#b7ff5a'; c.shadowBlur = 7;
    c.beginPath(); c.arc(4, -73, 1.1, 0, TAU); c.fill(); c.beginPath(); c.arc(10, -73, 1.1, 0, TAU); c.fill(); c.shadowBlur = 0;
    c.strokeStyle = '#3a3028'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(3, -64); c.lineTo(9, -64); c.stroke();
    c.strokeStyle = '#6b5868'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-8, -82); c.quadraticCurveTo(6, -94, 14, -84); c.stroke();
    // casting arm and glowing charm
    const raise = wind > 0 ? wind : (rec > 0 ? Math.max(0, 1 - rec * 2.2) : 0);
    const ang = .55 - raise * 1.25;
    c.save(); c.translate(13, -58); c.rotate(ang);
    c.strokeStyle = '#070707'; c.lineWidth = 10; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(18, 0); c.stroke();
    c.strokeStyle = '#55465a'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(18, 0); c.stroke();
    D.ell(c, 21, 0, 5.5, 5.5, '#c9c0a3', '#070707', 2.2);
    const glow = .45 + wind * .55 + Math.sin(t * 5 + (e.seed || 0)) * .08;
    c.save(); c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(29, 0, 1, 29, 0, 18);
    g.addColorStop(0, 'rgba(235,255,180,' + (.85 * glow) + ')'); g.addColorStop(.45, 'rgba(183,255,90,' + (.4 * glow) + ')'); g.addColorStop(1, 'rgba(183,255,90,0)');
    c.fillStyle = g; c.beginPath(); c.arc(29, 0, 18, 0, TAU); c.fill(); c.restore();
    c.fillStyle = '#e8f0c0'; c.strokeStyle = '#3a4a1c'; c.lineWidth = 2;
    c.beginPath(); c.arc(29, 0, 5.5, 0, TAU); c.fill(); c.stroke();
    c.strokeStyle = '#9a8a5a'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(21, 0); c.lineTo(37, 0); c.stroke();
    c.restore();
    c.restore();
  }

  function drawEnemy(c, e, t) {
    if (!e) return;
    c.save();
    c.translate(e.x, e.y);
    healthBar(c, e);
    c.save();
    c.scale(e.faceX || 1, 1);
    if (e.kind === 'ranged') slinger(c, e, t); else draugr(c, e, t);
    if (e.flashT > 0.02) {
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = Math.min(.55, e.flashT * 5);
      D.ell(c, 0, -54, 32, 46, '#ffe0b8');
    }
    c.restore();
    c.restore();
  }

  function drawPickup(c, k, t) {
    if (!k) return;
    const life = k.life == null ? 10 : k.life;
    const blink = life < 3 ? (Math.floor(t * 9) % 2 ? .35 : 1) : 1;
    const age = k.t || 0;
    const pop = Math.min(1, age * 5);
    const bob = Math.sin(t * 3.1 + (k.seed || 0)) * 4;
    const y = k.y - 26 - bob;
    c.save();
    c.translate(k.x, k.y);
    // soft ground glow
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = (.38 + Math.sin(t * 4 + (k.seed || 0)) * .12) * blink;
    const g = c.createRadialGradient(0, 0, 2, 0, 0, 44);
    g.addColorStop(0, 'rgba(183,255,90,.55)'); g.addColorStop(.55, 'rgba(183,255,90,.18)'); g.addColorStop(1, 'rgba(183,255,90,0)');
    c.save(); c.scale(1, .42); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 44, 0, TAU); c.fill(); c.restore();
    c.restore();
    D.ell(c, 0, 2, 17, 6, 'rgba(0,0,0,.45)');
    // rising healing motes
    for (let i = 0; i < 4; i++) {
      const ph = ((age * .8 + i * .27) % 1);
      const sx = Math.sin(i * 2.1 + (k.seed || 0) + age * 1.3) * (14 + i * 3);
      const sy = -8 - ph * 52;
      c.globalAlpha = (1 - ph) * .85 * blink;
      c.fillStyle = i % 2 ? '#d8ff9a' : '#b7ff5a';
      c.beginPath(); c.arc(sx, sy, 1.6 + (i % 2), 0, TAU); c.fill();
    }
    c.globalAlpha = blink;
    c.save();
    c.translate(0, y);
    c.scale(pop, pop);
    c.rotate(Math.sin(t * 2 + (k.seed || 0)) * .07);
    c.save(); c.globalCompositeOperation = 'lighter';
    const hg = c.createRadialGradient(0, 0, 2, 0, 0, 34);
    hg.addColorStop(0, 'rgba(255,120,90,.45)'); hg.addColorStop(1, 'rgba(255,120,90,0)');
    c.fillStyle = hg; c.beginPath(); c.arc(0, 0, 34, 0, TAU); c.fill(); c.restore();
    // gold-rimmed medallion with a red heart and a white healing cross
    D.ell(c, 0, 0, 19, 19, '#2b2118', '#e0a84a', 3);
    D.ell(c, 0, 0, 15, 15, '#4a1512', '#b93525', 1.5);
    c.save(); c.scale(1.08, 1.08);
    c.beginPath();
    c.moveTo(0, 10);
    c.bezierCurveTo(-15, -1, -10, -13, -3.5, -8.5);
    c.bezierCurveTo(-1.5, -7, -.6, -5.2, 0, -3.6);
    c.bezierCurveTo(.6, -5.2, 1.5, -7, 3.5, -8.5);
    c.bezierCurveTo(10, -13, 15, -1, 0, 10);
    c.closePath();
    c.fillStyle = '#e84535'; c.fill();
    c.strokeStyle = '#300b09'; c.lineWidth = 2.4; c.stroke();
    c.fillStyle = 'rgba(255,205,180,.85)';
    c.beginPath(); c.ellipse(-4.5, -5, 2.6, 1.7, -.5, 0, TAU); c.fill();
    c.restore();
    c.strokeStyle = '#fff3da'; c.lineWidth = 3; c.lineCap = 'butt';
    c.beginPath(); c.moveTo(0, -1.5); c.lineTo(0, 5.5); c.moveTo(-3.5, 2); c.lineTo(3.5, 2); c.stroke();
    c.restore();
    c.restore();
  }

  IB.EnemyArt = { drawEnemy, drawPickup };
})();
