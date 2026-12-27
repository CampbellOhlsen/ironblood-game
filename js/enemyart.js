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

  function healthBar(c, e, topY) {
    const w = 44, h = 5, x = -w / 2, y = topY;
    c.fillStyle = 'rgba(6,7,7,.88)'; c.fillRect(x - 1, y - 1, w + 2, h + 2);
    c.fillStyle = 'rgba(182,166,136,.35)'; c.fillRect(x, y, w, h);
    const k = clamp((e.hp == null ? 1 : e.hp) / Math.max(1, e.maxHp || 1), 0, 1);
    const g = c.createLinearGradient(x, 0, x + w, 0);
    if (e.kind === 'ranged') { g.addColorStop(0, '#8a6a2a'); g.addColorStop(1, e.color || '#ffe08a'); }
    else { g.addColorStop(0, '#8f1e16'); g.addColorStop(1, e.color || '#ff8a3d'); }
    c.fillStyle = g; c.fillRect(x, y, w * k, h);
    c.strokeStyle = 'rgba(0,0,0,.75)'; c.lineWidth = 1; c.strokeRect(x - 1, y - 1, w + 2, h + 2);
  }

  // 8-way facing: an animation may carry a 'dirs' map of rows (x offset in the
  // sheet) keyed E, SE, S, SW, W, NW, N, NE. Missing keys keep the side-view art.
  const DIR_KEYS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  function dirRow(a, ang, faceX) {
    if (!a || !a.dirs) return null;
    if (ang == null || !isFinite(ang)) ang = (faceX || 1) < 0 ? Math.PI : 0;
    const k = DIR_KEYS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
    return k && a.dirs[k] ? a.dirs[k] : null;
  }
  function blit(c, id, a, idx, row) {
    const d = DATA[id], img = images[id];
    const sx = row && row.x ? row.x : 0;
    const sy = (a.start + idx) * d.ch;
    const ax = row && row.ax != null ? row.ax : d.ax;
    const ay = row && row.ay != null ? row.ay : d.ay;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, sx, sy, d.cw, d.ch, -ax * d.s, -ay * d.s, d.cw * d.s, d.ch * d.s);
  }

  function liveAnim(d, e, t) {
    const anims = d.anims;
    if (e.state === 'wind') {
      const a = anims.attack || anims.idle;
      const k = clamp((e.stateT || 0) / Math.max(.05, e.windup || .4), 0, 1);
      return { a: a, idx: Math.min(a.n - 1, Math.floor(k * a.n)), name: 'attack' };
    }
    if (e.state === 'recover' && (e.stateT || 0) < .09 && anims.attack) {
      return { a: anims.attack, idx: anims.attack.n - 1, name: 'attack' };
    }
    if (e.moving) {
      const a = anims.move || anims.idle;
      const ph = Math.floor((e.walkT || 0) * (a.fps || 10) + (e.seed || 0) * 1.7);
      return { a: a, idx: ((ph % a.n) + a.n) % a.n, name: anims.move ? 'move' : 'idle' };
    }
    const a = anims.idle;
    const ph = Math.floor((t || 0) * (a.fps || 8) + (e.seed || 0) * 2.3);
    return { a: a, idx: ((ph % a.n) + a.n) % a.n, name: 'idle' };
  }

  function reducedMotion() {
    if (IB.Draw && IB.Draw.reducedMotion) return IB.Draw.reducedMotion();
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function drawEnemy(c, e, t) {
    if (!e) return;
    const d = DATA[e.art];
    const top = -(d ? d.targetH + (d.hover || 0) : 108) - 16;
    // Spawn-in: the foe claws up out of the ground (clipped at the feet line)
    // with fresh earth and a hot seam. With reduced motion it is a plain fade.
    const SPAWN_T = IB.ENEMY_SPAWN_T || .55;
    const spt = e.spawnT == null ? SPAWN_T : e.spawnT;
    const spawning = spt < SPAWN_T;
    const sk = spawning ? clamp(spt / SPAWN_T, 0, 1) : 1;
    const reduced = spawning && reducedMotion();
    c.save();
    c.translate(e.x, e.y);
    if (d) D.ell(c, 0, 4, (d.shadowR || 26) * (spawning ? .5 + .5 * sk : 1), (d.shadowR || 26) * .34, 'rgba(0,0,0,.44)');
    if (spawning) {
      if (!reduced) {
        c.save();
        c.scale(1, .34);
        c.fillStyle = 'rgba(18,12,8,' + (.74 * (1 - sk * .3)).toFixed(3) + ')';
        c.beginPath(); c.arc(0, 12, 18 + 20 * sk, 0, TAU); c.fill();
        c.restore();
      }
      if (d && ok(e.art)) {
        const st = liveAnim(d, e, t);
        const row = dirRow(st.a, e.faceAng, e.faceX);
        c.save();
        c.translate(0, -(d.hover || 0));
        if (reduced) {
          c.globalAlpha = .2 + .8 * sk;
          if (!row) c.scale(e.faceX || 1, 1);
          blit(c, e.art, st.a, st.idx, row);
        } else {
          const h = d.targetH || 108;
          c.beginPath(); c.rect(-110, -h - 140, 220, h + 140); c.clip();
          c.translate(0, (1 - D.easeOut(sk)) * (h + 16));
          if (!row) c.scale(e.faceX || 1, 1);
          blit(c, e.art, st.a, st.idx, row);
        }
        c.restore();
      }
      c.restore();
      return;
    }
    healthBar(c, e, top);
    if (d && ok(e.art)) {
      const st = liveAnim(d, e, t);
      const row = dirRow(st.a, e.faceAng, e.faceX);
      usage[e.art + '.' + st.name] = (usage[e.art + '.' + st.name] || 0) + 1;
      c.save();
      c.translate(0, -(d.hover || 0));
      if (!row) c.scale(e.faceX || 1, 1);
      blit(c, e.art, st.a, st.idx, row);
      if (e.flashT > 0.02) {
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = Math.min(.62, e.flashT * 5.5);
        blit(c, e.art, st.a, st.idx, row);
        c.restore();
      }
      c.restore();
    }
    c.restore();
  }

  /* Short death animation that uses the sheet's real death frames on the host and on guests. */
  const deaths = [];
  function death(e) {
    if (!e || !e.art || !DATA[e.art]) return;
    deaths.push({
      art: e.art, x: e.x, y: e.y, seed: e.seed || 0, faceX: e.faceX || 1, faceAng: e.faceAng, kind: e.kind || 'melee',
      born: performance.now() / 1000
    });
    if (deaths.length > 24) deaths.shift();
  }
  function clearDeaths() { deaths.length = 0; }
  function drawDeaths(c) {
    if (!deaths.length) return;
    const now = performance.now() / 1000;
    for (let i = deaths.length - 1; i >= 0; i--) {
      const f = deaths[i], d = DATA[f.art];
      if (!d || !ok(f.art)) { deaths.splice(i, 1); continue; }
      const anim = d.anims.death || d.anims.idle;
      usage[f.art + (d.anims.death ? '.death' : '.idle')] = (usage[f.art + (d.anims.death ? '.death' : '.idle')] || 0) + 1;
      const dur = Math.max(.46, Math.min(.82, anim.n / Math.max(6, anim.fps || 9) + .1));
      const k = clamp((now - f.born) / dur, 0, 1);
      if (k >= 1) { deaths.splice(i, 1); continue; }
      const idx = Math.min(anim.n - 1, Math.floor(k * anim.n));
      const alpha = k > .72 ? (1 - k) / .28 : 1;
      const hover = (d.hover || 0) * (1 - k * .85);
      c.save();
      c.globalAlpha = alpha;
      c.translate(f.x, f.y);
      if (k < .4) D.ell(c, 0, 4, (d.shadowR || 26) * (1 - k), (d.shadowR || 26) * .34, 'rgba(0,0,0,.32)');
      c.translate(0, -hover);
      const row = dirRow(anim, f.faceAng, f.faceX);
      if (!row) c.scale(f.faceX || 1, 1);
      blit(c, f.art, anim, idx, row);
      c.restore();
    }
  }

  function drawPickup(c, k, t) {
    if (!k) return;
    const life = k.life == null ? 10 : k.life;
    const blink = life < 3 ? (Math.floor(t * 9) % 2 ? .35 : 1) : 1;
    const age = k.t || 0;
    const pop = Math.min(1, age * 5);
    const bob = Math.sin(t * 3.1 + (k.seed || 0)) * 4;
    const y = -26 - bob;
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

  IB.EnemyArt = { drawEnemy, drawDeaths, death, clearDeaths, drawPickup, ready: ok, state: spriteState, data: DATA };
})();
