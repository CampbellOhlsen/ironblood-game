/* ============================================================
   IRONBLOOD — enemyart.js
   Small stage foes use real pixel-art sheets from the CC0 / CC-BY
   packs listed in CREDITS.md. The sheets are normalized by
   tools/build_enemy_sprites.py and loaded from js/enemysprites.js.
   No enemy sprite is drawn by game code.
   The health pickup uses the CC0 Leozlk heart sprite in
   assets/fx/heart_pickup.png with pixel-block glow, shadow and motes.
   ============================================================ */
(function () {
  'use strict';
  const IB = window.IB = window.IB || {};
  const FS = (IB.Core && IB.Core.FIGHTER_SCALE) || 0.85;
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
  // 4 px dithered floor shadow on the shared floor squash (same helper and
  // ellipse axis as every other ground marker).
  function floorSquash() { return D.floorSquash ? D.floorSquash() : .62; }
  function bayer4(i, j) { return D.bayer4 ? D.bayer4(i, j) : .5; }
  function paintBlockEllipse(c, cx, cy, rx, ry, col, alpha, solid) {
    const px = 4;
    c.fillStyle = col;
    const i0 = Math.floor((cx - rx) / px), i1 = Math.ceil((cx + rx) / px);
    const j0 = Math.floor((cy - ry) / px), j1 = Math.ceil((cy + ry) / px);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dx = (i * px + px * .5 - cx) / rx, dy = (j * px + px * .5 - cy) / ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= 1) continue;
        const k = d > .72 ? .55 : 1;
        if (!solid && k < 1 && bayer4(i, j) > k) continue;
        c.globalAlpha = clamp(alpha * k, 0, 1);
        c.fillRect(i * px, j * px, px, px);
      }
    }
  }
  const drawBlockEllipse = (c, cx, cy, rx, ry, col, alpha, solid) => {
    if (!(rx > 0) || !(ry > 0) || !(alpha > 0)) return;
    c.save();
    paintBlockEllipse(c, cx, cy, rx, ry, col, alpha, solid);
    c.restore();
  };
  function drawEnemyShadow(c, d, spawn, sh) {
    if (!d) return;
    const rad = d.shadowR || 26;
    const k = spawn.spawning ? .5 + .5 * spawn.sk : 1;
    const rx = rad * sh.sz * k;
    drawBlockEllipse(c, 0, 4, rx, rx * floorSquash(), '#000', .44 * sh.op, true);
  }
  function drawSpawnMound(c, sk) {
    const rx = 18 + 20 * sk;
    drawBlockEllipse(c, 0, 4, rx, rx * floorSquash(), '#120c08', .74 * (1 - sk * .3), true);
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
    c.scale(FS, FS);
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
    c.scale(FS, FS);
    if (st.k < .4) { const srx = (d.shadowR || 26) * (1 - st.k); drawBlockEllipse(c, 0, 4, srx, srx * floorSquash(), '#000', .32, true); }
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

  /* ---- Health pickup pixel pass: CC0 Leozlk heart sprite drawn 1:1 at
     32 x 32 px, plus a soft 2 px block glow, a blocky ground shadow and
     three 2 x 2 px motes. No gradients, arcs or vector shapes here. ---- */
  const PICKUP_CELL = 2;
  const PICKUP_GLOW_PEAK = 0.50, PICKUP_GLOW_STEPS = 8;
  const PICKUP_BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const heartArt = { img: null, loaded: false };
  (function loadPickupHeart() {
    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.onload = function () { heartArt.img = img; heartArt.loaded = img.naturalWidth > 0; };
    img.onerror = function () { heartArt.loaded = false; };
    img.src = 'assets/fx/heart_pickup.png';
    heartArt.img = img;
  })();
  function pickupGlowLevel(strength, ci, cj) {
    const bi = ((ci % 4) + 4) % 4, bj = ((cj % 4) + 4) % 4;
    const v = clamp(strength, 0, 1) * PICKUP_GLOW_STEPS;
    return clamp(Math.floor(v + (PICKUP_BAYER[bj * 4 + bi] + .5) / 16), 0, PICKUP_GLOW_STEPS - 1);
  }
  function pickupGlowBlocks(cx, cy, rx, ry, pulse) {
    const out = [];
    const i0 = Math.floor((cx - rx) / PICKUP_CELL) - 1, i1 = Math.ceil((cx + rx) / PICKUP_CELL) + 1;
    const j0 = Math.floor((cy - ry) / PICKUP_CELL) - 1, j1 = Math.ceil((cy + ry) / PICKUP_CELL) + 1;
    for (let cj = j0; cj <= j1; cj++) {
      for (let ci = i0; ci <= i1; ci++) {
        const bx = ci * PICKUP_CELL, by = cj * PICKUP_CELL;
        const nx = (bx + PICKUP_CELL / 2 - cx) / rx, ny = (by + PICKUP_CELL / 2 - cy) / ry;
        const d = Math.sqrt(nx * nx + ny * ny);
        if (d >= 1) continue;
        const level = pickupGlowLevel((1 - d) * pulse, ci, cj);
        if (!(level > 0)) continue;
        if (!out[level]) out[level] = [];
        out[level].push(bx, by);
      }
    }
    return out;
  }
  function pickupDrawGlow(c, cx, cy, rx, ry, pulse, pkCol) {
    const blocks = pickupGlowBlocks(cx, cy, rx, ry, pulse);
    for (let lv = 1; lv < PICKUP_GLOW_STEPS; lv++) {
      const list = blocks[lv];
      if (!list) continue;
      c.fillStyle = pkRgba(pkCol, (lv / (PICKUP_GLOW_STEPS - 1)) * PICKUP_GLOW_PEAK);
      c.beginPath();
      for (let k = 0; k < list.length; k += 2) c.rect(list[k], list[k + 1], PICKUP_CELL, PICKUP_CELL);
      c.fill();
    }
  }
  function pickupDrawShadow(c) {
    // 2 px cell ellipse, 13 x 5 cells, at the pickup ground point.
    c.fillStyle = 'rgba(0,0,0,.40)';
    c.beginPath();
    for (let j = -3; j <= 1; j++) {
      for (let i = -7; i <= 5; i++) {
        const cx = i * PICKUP_CELL + PICKUP_CELL / 2, cy = j * PICKUP_CELL + PICKUP_CELL / 2;
        if ((cx * cx) / (13.5 * 13.5) + (cy * cy) / (5.5 * 5.5) > 1) continue;
        c.rect(i * PICKUP_CELL, j * PICKUP_CELL, PICKUP_CELL, PICKUP_CELL);
      }
    }
    c.fill();
  }
  function pickupDrawMotes(c, k, age, blink) {
    c.fillStyle = '#dcff96';
    for (let i = 0; i < 3; i++) {
      const ph = ((age * .8 + i * .27) % 1);
      const sx = Math.sin(i * 2.1 + (k.seed || 0) + age * 1.3) * (14 + i * 3);
      const sy = -8 - ph * 52;
      c.globalAlpha = (1 - ph) * .85 * blink;
      const x = Math.round(sx / PICKUP_CELL) * PICKUP_CELL || 0;
      const y = Math.round(sy / PICKUP_CELL) * PICKUP_CELL || 0;
      c.fillRect(x, y, PICKUP_CELL, PICKUP_CELL);
    }
  }
  function pickupDrawHeart(c, y, pop, blink) {
    if (!(heartArt.loaded && heartArt.img)) return;
    c.globalAlpha = blink;
    c.save();
    c.imageSmoothingEnabled = false;
    c.translate(0, y);
    c.scale(pop, pop);
    c.drawImage(heartArt.img, -16, -16, 32, 32);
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
    const pkSize = Math.max(.1, tuneNum('fx.pickupSize', 1));
    const pulse = .875 + .125 * Math.sin(t * 4 + (k.seed || 0));
    c.save();
    c.translate(k.x, k.y);
    c.scale(pkSize * FS, pkSize * FS);
    c.globalAlpha = blink;
    pickupDrawGlow(c, 0, y, 32, 32, pulse, pkCol);
    pickupDrawGlow(c, 0, 0, 22, 9, pulse, pkCol);
    pickupDrawShadow(c);
    pickupDrawMotes(c, k, age, blink);
    pickupDrawHeart(c, y, pop, blink);
    c.restore();
  }

  IB.EnemyArt = { drawEnemy, drawDeaths, death, clearDeaths, drawPickup, ready: ok, state: spriteState, data: DATA };
})();
