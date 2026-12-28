/* ============================================================
   IRONBLOOD — enemyart.js
   Small stage foes use real pixel-art sheets from the CC0 / CC-BY
   packs listed in CREDITS.md. The sheets are normalized by
   tools/build_enemy_sprites.py and loaded from js/enemysprites.js.
   No enemy sprite is drawn by game code.
   Health pickups stay code-drawn.
   ============================================================ */
(function () {
  'use strict';
  const IB = window.IB = window.IB || {};
  const D = IB.Draw || {};
  const clamp = D.clamp || ((v, a, b) => Math.max(a, Math.min(b, v)));
  const TAU = Math.PI * 2;
  function tuneNum(key, def) {
    const T = IB.Tune;
    const v = T ? T[key] : undefined;
    return typeof v === 'number' && isFinite(v) ? v : def;
  }
  function tuneColor(key, def) {
    const T = IB.Tune;
    const v = T ? T[key] : undefined;
    return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def;
  }
  function hexRgb(hex) {
    const h = String(hex || '#b7ff5a').replace('#', '');
    const n = parseInt(h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function pkRgba(hex, a) { const c = hexRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mixHex(a, b, t) {
    const ca = hexRgb(a), cb = hexRgb(b);
    return '#' + [0, 1, 2].map(function (i) { return Math.round(ca[i] + (cb[i] - ca[i]) * t).toString(16).padStart(2, '0'); }).join('');
  }

  const DATA = IB.EnemySpritesData || {};
  const images = {}, loaded = {};
  Object.keys(DATA).forEach(function (id) {
    const img = new Image();
    img.onload = function () { loaded[id] = true; };
    img.onerror = function () { loaded[id] = false; };
    img.src = DATA[id].sheet;
    images[id] = img;
  });

  function ok(id) {
    return !!(DATA[id] && loaded[id] === true && images[id] && images[id].naturalWidth > 0);
  }
  const usage = {};
  function spriteState() {
    const ids = Object.keys(DATA);
    return { total: ids.length, loaded: ids.filter(ok), failed: ids.filter(function (id) { return loaded[id] === false; }), usage: Object.assign({}, usage), deaths: deaths.length };
  }

  // Health-bar gradients depend only on the enemy kind and colour, so cache
  // them per canvas context instead of building one for every foe every frame.
  const barGrads = new WeakMap();
  function healthBarGradient(c, e) {
    let cache = barGrads.get(c);
    if (!cache) { cache = new Map(); barGrads.set(c, cache); }
    const key = e.kind + '|' + (e.color || '');
    let g = cache.get(key);
    if (!g) {
      g = c.createLinearGradient(-22, 0, 22, 0);
      if (e.kind === 'ranged') { g.addColorStop(0, '#8a6a2a'); g.addColorStop(1, e.color || '#ffe08a'); }
      else { g.addColorStop(0, '#8f1e16'); g.addColorStop(1, e.color || '#ff8a3d'); }
      cache.set(key, g);
    }
    return g;
  }

  function healthBar(c, e, topY) {
    const w = 44, h = 5, x = -w / 2, y = topY;
    c.fillStyle = 'rgba(6,7,7,.88)'; c.fillRect(x - 1, y - 1, w + 2, h + 2);
    c.fillStyle = 'rgba(182,166,136,.35)'; c.fillRect(x, y, w, h);
    const k = clamp((e.hp == null ? 1 : e.hp) / Math.max(1, e.maxHp || 1), 0, 1);
    c.fillStyle = healthBarGradient(c, e); c.fillRect(x, y, w * k, h);
    c.strokeStyle = 'rgba(0,0,0,.75)'; c.lineWidth = 1; c.strokeRect(x - 1, y - 1, w + 2, h + 2);
  }

  function blit(c, id, a, idx) {
    const d = DATA[id], img = images[id];
    const sy = (a.start + idx) * d.ch;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, 0, sy, d.cw, d.ch, -d.ax * d.s, -d.ay * d.s, d.cw * d.s, d.ch * d.s);
  }

  // One scratch result reused per call: drawEnemy consumes it immediately, so
  // no animation wrapper object is allocated per enemy per frame.
  const animOut = { a: null, idx: 0, name: 'idle' };
  function setAnim(a, idx, name) {
    animOut.a = a; animOut.idx = idx; animOut.name = name;
    return animOut;
  }
  function windAnim(anims, e) {
    const a = anims.attack || anims.idle;
    const k = clamp((e.stateT || 0) / Math.max(.05, e.windup || .4), 0, 1);
    return setAnim(a, Math.min(a.n - 1, Math.floor(k * a.n)), 'attack');
  }
  function recoverAnim(anims) {
    return setAnim(anims.attack, anims.attack.n - 1, 'attack');
  }
  function moveAnim(anims, e) {
    const a = anims.move || anims.idle;
    const ph = Math.floor((e.walkT || 0) * (a.fps || 10) + (e.seed || 0) * 1.7);
    return setAnim(a, ((ph % a.n) + a.n) % a.n, anims.move ? 'move' : 'idle');
  }
  function idleAnim(anims, e, t) {
    const a = anims.idle;
    const ph = Math.floor((t || 0) * (a.fps || 8) + (e.seed || 0) * 2.3);
    return setAnim(a, ((ph % a.n) + a.n) % a.n, 'idle');
  }
  function liveAnim(d, e, t) {
    const anims = d.anims;
    if (e.state === 'wind') return windAnim(anims, e);
    if (e.state === 'recover' && (e.stateT || 0) < .09 && anims.attack) return recoverAnim(anims);
    if (e.moving) return moveAnim(anims, e);
    return idleAnim(anims, e, t);
  }

  function reducedMotion() {
    if (IB.Draw && IB.Draw.reducedMotion) return IB.Draw.reducedMotion();
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function enemyTop(d) {
    return -(d ? d.targetH + (d.hover || 0) : 108) - 16;
  }
  function enemySpawnInfo(e) {
    // Spawn-in: the foe claws up out of the ground (clipped at the feet line)
    // with fresh earth and a hot seam. With reduced motion it is a plain fade.
    const SPAWN_T = (IB.ENEMY_SPAWN_T || .55) * Math.max(.05, tuneNum('spawn.timing', 1));
    const spt = e.spawnT == null ? SPAWN_T : e.spawnT;
    const spawning = spt < SPAWN_T;
    const sk = spawning ? clamp(spt / SPAWN_T, 0, 1) : 1;
    return { spawning: spawning, sk: sk, reduced: spawning && reducedMotion() };
  }
  function shadowTuning() {
    return {
      op: clamp(tuneNum('markers.shadowOpacity', 1), 0, 1),
      sz: Math.max(.1, tuneNum('markers.shadowSize', 1))
    };
  }
  function drawEnemyShadow(c, d, spawn, sh) {
    if (!d) return;
    const rad = d.shadowR || 26;
    const k = spawn.spawning ? .5 + .5 * spawn.sk : 1;
    D.ell(c, 0, 4, rad * sh.sz * k, rad * sh.sz * .34, 'rgba(0,0,0,' + (.44 * sh.op).toFixed(3) + ')');
  }
  function drawSpawnMound(c, sk) {
    c.save();
    c.scale(1, .34);
    c.fillStyle = 'rgba(18,12,8,' + (.74 * (1 - sk * .3)).toFixed(3) + ')';
    c.beginPath(); c.arc(0, 12, 18 + 20 * sk, 0, TAU); c.fill();
    c.restore();
  }
  function drawSpawnReduced(c, e, st, sk) {
    c.globalAlpha = .2 + .8 * sk;
    c.scale(e.faceX || 1, 1);
    blit(c, e.art, st.a, st.idx);
  }
  function drawSpawnRise(c, e, d, st, sk) {
    const h = d.targetH || 108;
    c.beginPath(); c.rect(-110, -h - 140, 220, h + 140); c.clip();
    c.translate(0, (1 - D.easeOut(sk)) * (h + 16));
    c.scale(e.faceX || 1, 1);
    blit(c, e.art, st.a, st.idx);
  }
  function drawSpawnEnemy(c, e, d, t, spawn) {
    if (!(d && ok(e.art))) return;
    const st = liveAnim(d, e, t);
    c.save();
    c.translate(0, -(d.hover || 0));
    if (spawn.reduced) drawSpawnReduced(c, e, st, spawn.sk);
    else drawSpawnRise(c, e, d, st, spawn.sk);
    c.restore();
  }
  function drawLiveEnemy(c, e, d, t) {
    if (!(d && ok(e.art))) return;
    const st = liveAnim(d, e, t);
    usage[e.art + '.' + st.name] = (usage[e.art + '.' + st.name] || 0) + 1;
    c.save();
    c.translate(0, -(d.hover || 0));
    c.scale(e.faceX || 1, 1);
    blit(c, e.art, st.a, st.idx);
    if (e.flashT > 0.02) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = Math.min(.62, e.flashT * 5.5);
      blit(c, e.art, st.a, st.idx);
      c.restore();
    }
    c.restore();
  }
  function drawEnemy(c, e, t) {
    if (!e) return;
    const d = DATA[e.art];
    const top = enemyTop(d);
    const spawn = enemySpawnInfo(e);
    const sh = shadowTuning();
    c.save();
    c.translate(e.x, e.y);
    drawEnemyShadow(c, d, spawn, sh);
    if (spawn.spawning) {
      if (!spawn.reduced) drawSpawnMound(c, spawn.sk);
      drawSpawnEnemy(c, e, d, t, spawn);
      c.restore();
      return;
    }
    healthBar(c, e, top);
    drawLiveEnemy(c, e, d, t);
    c.restore();
  }

  /* Short death animation that uses the sheet's real death frames on the host and on guests. */
  const deaths = [];
  function death(e) {
    if (!e || !e.art || !DATA[e.art]) return;
    deaths.push({
      art: e.art, x: e.x, y: e.y, seed: e.seed || 0, faceX: e.faceX || 1, kind: e.kind || 'melee',
      born: performance.now() / 1000
    });
    if (deaths.length > 24) deaths.shift();
  }
  function clearDeaths() { deaths.length = 0; }
  function deathRenderState(f, d, now) {
    const anim = d.anims.death || d.anims.idle;
    const key = f.art + (d.anims.death ? '.death' : '.idle');
    usage[key] = (usage[key] || 0) + 1;
    const dur = Math.max(.46, Math.min(.82, anim.n / Math.max(6, anim.fps || 9) + .1));
    const k = clamp((now - f.born) / dur, 0, 1);
    const alpha = k > .72 ? (1 - k) / .28 : 1;
    const hover = (d.hover || 0) * (1 - k * .85);
    return {
      anim: anim, idx: Math.min(anim.n - 1, Math.floor(k * anim.n)),
      alpha: alpha, hover: hover, k: k
    };
  }
  function drawDeathFrame(c, f, d, st) {
    c.save();
    c.globalAlpha = st.alpha;
    c.translate(f.x, f.y);
    if (st.k < .4) D.ell(c, 0, 4, (d.shadowR || 26) * (1 - st.k), (d.shadowR || 26) * .34, 'rgba(0,0,0,.32)');
    c.translate(0, -st.hover);
    c.scale(f.faceX || 1, 1);
    blit(c, f.art, st.anim, st.idx);
    c.restore();
  }
  function drawDeaths(c) {
    if (!deaths.length) return;
    const now = performance.now() / 1000;
    for (let i = deaths.length - 1; i >= 0; i--) {
      const f = deaths[i], d = DATA[f.art];
      if (!d || !ok(f.art)) { deaths.splice(i, 1); continue; }
      const st = deathRenderState(f, d, now);
      if (st.k >= 1) { deaths.splice(i, 1); continue; }
      drawDeathFrame(c, f, d, st);
    }
  }

  function drawPickupGlow(c, k, t, pkCol, blink) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = (.38 + Math.sin(t * 4 + (k.seed || 0)) * .12) * blink;
    const g = c.createRadialGradient(0, 0, 2, 0, 0, 44);
    g.addColorStop(0, pkRgba(pkCol, .55)); g.addColorStop(.55, pkRgba(pkCol, .18)); g.addColorStop(1, pkRgba(pkCol, 0));
    c.save(); c.scale(1, .42); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 44, 0, TAU); c.fill(); c.restore();
    c.restore();
  }
  function drawPickupMotes(c, k, t, age, pkCol, pkLight, blink) {
    for (let i = 0; i < 4; i++) {
      const ph = ((age * .8 + i * .27) % 1);
      const sx = Math.sin(i * 2.1 + (k.seed || 0) + age * 1.3) * (14 + i * 3);
      const sy = -8 - ph * 52;
      c.globalAlpha = (1 - ph) * .85 * blink;
      c.fillStyle = i % 2 ? pkLight : pkCol;
      c.beginPath(); c.arc(sx, sy, 1.6 + (i % 2), 0, TAU); c.fill();
    }
  }
  function drawPickupMedallion(c, t, k, pop, y, blink) {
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
  }
  function drawPickup(c, k, t) {
    if (!k) return;
    const life = k.life == null ? 10 : k.life;
    const blink = life < 3 ? (Math.floor(t * 9) % 2 ? .35 : 1) : 1;
    const age = k.t || 0;
    const pop = Math.min(1, age * 5);
    const bob = Math.sin(t * 3.1 + (k.seed || 0)) * 4;
    const y = -26 - bob;
    const pkCol = tuneColor('fx.pickupColor', '#b7ff5a');
    const pkLight = mixHex(pkCol, '#ffffff', .45);
    const pkSize = Math.max(.1, tuneNum('fx.pickupSize', 1));
    c.save();
    c.translate(k.x, k.y);
    c.scale(pkSize, pkSize);
    drawPickupGlow(c, k, t, pkCol, blink);
    D.ell(c, 0, 2, 17, 6, 'rgba(0,0,0,.45)');
    drawPickupMotes(c, k, t, age, pkCol, pkLight, blink);
    drawPickupMedallion(c, t, k, pop, y, blink);
    c.restore();
  }

  IB.EnemyArt = { drawEnemy, drawDeaths, death, clearDeaths, drawPickup, ready: ok, state: spriteState, data: DATA };
})();
