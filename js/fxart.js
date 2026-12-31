/**
 * @file IRONBLOOD - fxart.js
 * Pixel-art boss attack effects. The sprite strips in assets/fx/
 * are packed from free CC0 packs (Cethiel, CodeManu, DevWizard;
 * see CREDITS.md) by tools/build_fx.py. No effect pixels are drawn
 * by code at runtime.
 * Every draw call returns false (or draws nothing) when its strip
 * has not loaded, so art.js keeps its vector attack shapes as the
 * fallback. Publishes IB.BossFx.
 */
(function () {
  'use strict';
  const IB = window.IB;
  if (!IB) return;
  const TAU = IB.TAU, GYS = IB.GYS;
  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
  const rgba = IB.Draw.rgba;
  // Shared floor-plane squash (same helper as all ground markers).
  function floorSquash() { return IB.Draw && IB.Draw.floorSquash ? IB.Draw.floorSquash() : GYS; }
  function bayer4(i, j) { return IB.Draw && IB.Draw.bayer4 ? IB.Draw.bayer4(i, j) : .5; }
  function snapPx(v, px) { return Math.floor(v / px) * px; }
  function tuneNum(key, def) {
    const T = IB.Tune;
    const v = T ? T[key] : undefined;
    return typeof v === 'number' && isFinite(v) ? v : def;
  }

  // Reference box used by all the tuned in-game scales below.
  const F = 64;

  // fw/fh: one cell in the strip. fit: how much of the cell the effect
  // fills, so every sprite lands in the same visual box as before.
  const SHEETS = {
    fireball:    { src: 'assets/fx/fireball.png',    frames: 14, fps: 26, loop: true,  fw: 188, fh: 108, fit: 1.2 },
    water:       { src: 'assets/fx/water.png',       frames: 5,  fps: 16, loop: true,  fw: 150, fh: 150, fit: 1.1 },
    spear:       { src: 'assets/fx/spear.png',       frames: 5,  fps: 20, loop: true,  fw: 150, fh: 150, fit: 1.1 },
    rocks:       { src: 'assets/fx/rocks.png',       frames: 5,  fps: 14, loop: false, fw: 150, fh: 150, fit: 1.25 },
    explosion:   { src: 'assets/fx/explosion.png',   frames: 32, fps: 40, loop: false, fw: 100, fh: 100, fit: 1.1 },
    earth_spike: { src: 'assets/fx/earth_spike.png', frames: 5,  fps: 14, loop: false, fw: 150, fh: 150, fit: 1.3 },
    geyser:      { src: 'assets/fx/geyser.png',      frames: 5,  fps: 14, loop: false, fw: 150, fh: 150, fit: 1.3 },
    tornado:     { src: 'assets/fx/tornado.png',     frames: 64, fps: 34, loop: true,  fw: 100, fh: 100, fit: 1.1 },
    wind:        { src: 'assets/fx/wind.png',        frames: 6,  fps: 20, loop: true,  fw: 16,  fh: 16,  fit: 1.0 },
    portal:      { src: 'assets/fx/portal.png',      frames: 64, fps: 34, loop: true,  fw: 100, fh: 100, fit: 1.05 },
    lightning:   { src: 'assets/fx/lightning.png',   frames: 11, fps: 20, loop: false, fw: 64,  fh: 128, fit: 1.55 },
    darkbolt:    { src: 'assets/fx/darkbolt.png',    frames: 12, fps: 18, loop: false, fw: 64,  fh: 88,  fit: 1.15 },
    // DevWizard - Pixel Art Spells: 16x16 stage-foe projectiles and the
    // downward rock-fall preview. proj is the in-flight visual scale.
    spell_orb:          { src: 'assets/fx/spell_orb.png',          frames: 6, fps: 18, loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .84 },
    spell_fireball:     { src: 'assets/fx/spell_fireball.png',     frames: 6, fps: 18, loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .84 },
    spell_icelance:     { src: 'assets/fx/spell_icelance.png',     frames: 4, fps: 16, loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .84 },
    spell_firebomb:     { src: 'assets/fx/spell_firebomb.png',     frames: 6, fps: 18, loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .84 },
    spell_darkorb:      { src: 'assets/fx/spell_darkorb.png',      frames: 6, fps: 14, loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .80 },
    spell_waterorb:     { src: 'assets/fx/spell_waterorb.png',     frames: 6, fps: 14, loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .84 },
    spell_arcanebolt:   { src: 'assets/fx/spell_arcanebolt.png',   frames: 6, fps: 18, loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .86 },
    spell_rocksling:    { src: 'assets/fx/spell_rocksling.png',    frames: 1, fps: 1,  loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .84, spin: 2.0 },
    spell_lightbolt:    { src: 'assets/fx/spell_lightbolt.png',    frames: 6, fps: 20, loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .86 },
    spell_plantmissile: { src: 'assets/fx/spell_plantmissile.png', frames: 6, fps: 18, loop: true,  fw: 16, fh: 16, fit: 1.0, proj: .86 },
    // r0ar - Skeleton Sprite: real bones and a throwing skeleton for Skarn's spawn.
    skarn_bone:         { src: 'assets/fx/skarn_bone.png',         frames: 4, fps: 1,  loop: false, fw: 10, fh: 10, fit: 1.0 },
    skarn_skeleton:     { src: 'assets/fx/skarn_skeleton.png',     frames: 9, fps: 12, loop: false, fw: 50, fh: 50, fit: 2.6 }
  };

  const images = {}, loaded = {}, tints = {};
  let planKeys = null;
  const offPlan = Object.create(null);
  Object.keys(SHEETS).forEach((id) => {
    const img = new Image();
    img.onload = () => { loaded[id] = img.naturalWidth > 0; };
    img.onerror = () => { loaded[id] = false; };
    img.src = SHEETS[id].src;
    images[id] = img;
  });

  function hexRgb(hex) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    if (!isFinite(n)) return [255, 160, 80];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(a, b, t) { return a + (b - a) * t; }

  // Syldr (violet) and Fafnir (deep red) keep a stronger hue in their
  // effect sprites so projectiles and bursts read clearly in their family.
  // Keyed by IB.BOSS_PAL colour: the value is the high-tone white mix.
  const STRONG_TINT = { '#b45cff': .42, '#d62828': .18, '#f2c94c': .34, '#9fce58': .32 };
  function tintFactor(id, color) {
    // Ground-marker sprites (portal, wind) keep more of the boss colour so
    // each boss's marker stays recognisable; other effects keep the pale core.
    const marker = id === 'portal' || id === 'wind';
    const strong = STRONG_TINT[color] || 0;
    const hiMix = strong || (marker ? .42 : .8);
    return { marker: marker, hiMix: hiMix };
  }
  function recolorTintPixels(d, color, marker, hiMix) {
    const c = hexRgb(color);
    const lo = [c[0] * .16, c[1] * .16, c[2] * .16];
    const mid = [c[0], c[1], c[2]];
    const hi = [mix(c[0], 255, hiMix), mix(c[1], 255, hiMix), mix(c[2], 255, hiMix)];
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      let l = (d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) / 255;
      l = Math.min(1, Math.pow(l, .72) * (marker ? 1.04 : 1.22));
      let r, gg, b;
      if (l < .55) {
        const k = l / .55;
        r = mix(lo[0], mid[0], k); gg = mix(lo[1], mid[1], k); b = mix(lo[2], mid[2], k);
      } else {
        const k = (l - .55) / .45;
        r = mix(mid[0], hi[0], k); gg = mix(mid[1], hi[1], k); b = mix(mid[2], hi[2], k);
      }
      d[i] = r; d[i + 1] = gg; d[i + 2] = b;
    }
  }
  // Recolour a strip by luminance so the same sprite reads as fire, ice,
  // acid, water or blood without breaking its pixel shading.
  function buildTint(id, color) {
    const img = images[id];
    const sh = SHEETS[id];
    const w = sh.frames * sh.fw, h = sh.fh;
    try {
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const g = cv.getContext('2d');
      if (!g) return img;
      g.imageSmoothingEnabled = false;
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, w, h);
      const tf = tintFactor(id, color);
      recolorTintPixels(data.data, color, tf.marker, tf.hiMix);
      g.putImageData(data, 0, 0);
      return cv;
    } catch (e) {
      return img;
    }
  }

  function sheetFor(id, color) {
    if (!loaded[id]) return null;
    if (!color) return images[id];
    const key = id + '|' + color;
    if (!tints[key]) {
      if (planKeys && !planKeys[key]) offPlan[key] = 1;
      if (Object.keys(offPlan).length > 64) delete offPlan[Object.keys(offPlan)[0]];
      tints[key] = buildTint(id, color);
    }
    return tints[key];
  }
  function releaseTint(cv) {
    if (cv && cv.tagName === 'CANVAS') {
      try { cv.width = 0; cv.height = 0; } catch (e) { /* ignore */ }
    }
  }
  /* ---- prewarm: build the tinted strips for the active round ----
     Strips load in the background, so the queue waits for each image and then
     builds one tint per task. Only the current round's plan is kept: strips
     from the previous round are released as soon as the plan switches (at the
     upgrade screen or the start of a round), so canvas memory stays low. A
     tiny strip needed outside the plan can still be built on demand. */
  const prewarmState = { total: 0, done: 0, active: false, ready: true };
  let prewarmSeq = 0;
  function warm(id, color) {
    if (!SHEETS[id] || !color || !loaded[id]) return false;
    return !!sheetFor(id, color);
  }
  function prewarmStatus() {
    return {
      total: prewarmState.total, done: prewarmState.done, active: prewarmState.active,
      ready: prewarmState.ready, cached: Object.keys(tints).length, offPlan: Object.keys(offPlan).length
    };
  }
  function collectPrewarmItems(plan) {
    const items = [];
    const wanted = Object.create(null);
    const seen = Object.create(null);
    const hasPlan = !!plan && typeof plan.length === 'number';
    for (let i = 0; i < (plan ? plan.length : 0); i++) {
      const it = plan[i];
      if (!it || !SHEETS[it[0]] || !it[1]) continue;
      const key = it[0] + '|' + it[1];
      if (seen[key]) continue;
      seen[key] = 1;
      wanted[key] = 1;
      if (!tints[key]) items.push([it[0], it[1]]);
    }
    return { items: items, wanted: wanted, hasPlan: hasPlan };
  }
  function evictPrewarmTints(wanted) {
    const cached = Object.keys(tints);
    for (let i = 0; i < cached.length; i++) {
      if (wanted[cached[i]]) continue;
      releaseTint(tints[cached[i]]);
      delete tints[cached[i]];
    }
  }
  function prewarmNext(state, seq) {
    if (seq !== prewarmSeq) return { done: true, value: prewarmState.done, delay: -1 };
    if (state.i >= state.items.length) return { done: true, value: state.items.length, delay: -1 };
    const id = state.items[state.i][0], color = state.items[state.i][1];
    if (!loaded[id]) {
      state.waitTicks++;
      if (state.waitTicks < 600) return { done: false, value: 0, delay: 30 };
      // Missing strip: skip it after about 18 s so the queue cannot hang.
      state.waitTicks = 0; state.i++; prewarmState.done = state.i;
      return { done: false, value: 0, delay: 0 };
    }
    state.waitTicks = 0;
    try { sheetFor(id, color); } catch (e) { /* keep loading the rest */ }
    state.i++; prewarmState.done = state.i;
    return { done: false, value: 0, delay: 0 };
  }
  function prewarm(plan) {
    const scan = collectPrewarmItems(plan);
    const items = scan.items;
    if (scan.hasPlan) { planKeys = scan.wanted; evictPrewarmTints(scan.wanted); }
    const seq = ++prewarmSeq;
    prewarmState.total = items.length; prewarmState.done = 0;
    prewarmState.active = items.length > 0; prewarmState.ready = items.length === 0;
    return new Promise((resolve) => {
      const state = { items: items, i: 0, waitTicks: 0 };
      function step() {
        const next = prewarmNext(state, seq);
        if (!next.done) { setTimeout(step, next.delay); return; }
        if (seq === prewarmSeq) {
          prewarmState.done = next.value;
          prewarmState.active = false; prewarmState.ready = true;
        }
        resolve(next.value);
      }
      setTimeout(step, 0);
    });
  }
  function frameOf(id, age) {
    const sh = SHEETS[id];
    let f = Math.floor((age || 0) * sh.fps);
    if (sh.loop) f = ((f % sh.frames) + sh.frames) % sh.frames;
    else f = clamp(f, 0, sh.frames - 1);
    return f;
  }
  function applyDrawOptions(c, o) {
    if (o.rot) c.rotate(o.rot);
    if (o.flip) c.scale(-1, 1);
    if (o.alpha != null) c.globalAlpha *= clamp(o.alpha, 0, 1);
    if (o.blend) c.globalCompositeOperation = o.blend;
  }
  function draw(c, id, x, y, o) {
    o = o || {};
    const sh = SHEETS[id];
    if (!sh) return false;
    const sheet = sheetFor(id, o.color || null);
    if (!sheet) return false;
    const f = o.frame != null ? clamp(o.frame | 0, 0, sh.frames - 1) : frameOf(id, o.age || 0);
    const sc = o.scale == null ? 1 : o.scale;
    const box = F * sc * (sh.fit || 1);
    const m = Math.max(sh.fw, sh.fh);
    const dw = box * sh.fw / m, dh = box * sh.fh / m;
    c.save();
    c.imageSmoothingEnabled = false;
    c.translate(x, y);
    applyDrawOptions(c, o);
    c.drawImage(sheet, f * sh.fw, 0, sh.fw, sh.fh, -dw / 2, -dh / 2, dw, dh);
    c.restore();
    return true;
  }

  /* ---- dithered block floor shadow. Drawn on the shared squashed floor
     plane so it reads as ground under an airborne shot or a sky-rain drop.
     One pre-rendered 4 px block stamp is reused at any radius/alpha. ---- */
  let shadowStamp = null;
  function paintShadowStamp(g) {
    if (typeof g.fillRect !== 'function') return;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#000';
    for (let j = 0; j < 16; j++) {
      for (let i = 0; i < 16; i++) {
        const dx = (i * 4 + 2 - 32) / 32, dy = (j * 4 + 2 - 32) / 32;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= 1) continue;
        const a = d < .55 ? 1 + (.55 - 1) * (d / .55) : .55 * (1 - (d - .55) / .45);
        if (a <= bayer4(i, j)) continue;
        g.globalAlpha = clamp(a, 0, 1);
        g.fillRect(i * 4, j * 4, 4, 4);
      }
    }
  }
  function projectileShadowStamp() {
    if (shadowStamp) return shadowStamp;
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    const g = cv.getContext && cv.getContext('2d');
    if (!g) return null;
    paintShadowStamp(g);
    shadowStamp = cv;
    return shadowStamp;
  }
  function paintShadowFallback(c, radius) {
    c.fillStyle = '#000';
    const px = 4, n = Math.max(1, Math.ceil(radius / px));
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const dx = (i * px + px * .5) / radius, dy = (j * px + px * .5) / radius;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= 1) continue;
        const a = d < .55 ? 1 + (.55 - 1) * (d / .55) : .55 * (1 - (d - .55) / .45);
        if (a <= bayer4(i, j)) continue;
        c.fillRect(i * px - px * .5, j * px - px * .5, px, px);
      }
    }
  }
  function drawProjectileShadow(c, x, y, radius, alpha) {
    if (!(radius > 0) || !(alpha > 0)) return;
    const stamp = projectileShadowStamp();
    c.save();
    c.translate(x, y);
    c.scale(1, floorSquash());
    const a0 = c.globalAlpha == null ? 1 : c.globalAlpha;
    c.globalAlpha = a0 * clamp(alpha, 0, 1);
    if (stamp && c.drawImage) {
      c.imageSmoothingEnabled = false;
      c.drawImage(stamp, -radius, -radius, radius * 2, radius * 2);
    } else {
      paintShadowFallback(c, radius);
    }
    c.restore();
  }

  // 4 px block halo around a shot: brighter block core, sparser dither edge.
  function projectileGlow(c, col, vr, gx, gy) {
    if (typeof c.fillRect !== 'function') return;
    const cx = gx == null ? 0 : gx, cy = gy == null ? 0 : gy;
    const R = vr * 2.5, px = 4, i0 = Math.floor((cx - R) / px), i1 = Math.ceil((cx + R) / px);
    const j0 = Math.floor((cy - R) / px), j1 = Math.ceil((cy + R) / px);
    c.fillStyle = col;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dx = (i * px + px * .5 - cx) / R, dy = (j * px + px * .5 - cy) / R;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= 1) continue;
        const a = .4 * (1 - d) * (1 - d) + (d < .35 ? .18 : 0);
        if (a <= bayer4(i, j) * .4) continue;
        c.globalAlpha = clamp(a, 0, 1);
        c.fillRect(i * px, j * px, px, px);
      }
    }
  }

  /* ---- projectiles: fireballs, water orbs, lances, storm-sparks and dark bolts.
     Combat keeps each shot's position on the floor plane at (p.x, p.y). The
     renderer lifts the sprite along the arena's height axis (screen up) and
     draws a small soft shadow under it on the floor; the shadow shrinks as
     the shot rises. Facing follows the on-screen travel direction. ---- */
  function drawProjectile(c, p) {
    const id = p.fx || 'fireball';
    if (!SHEETS[id] || !loaded[id]) return false;
    const sh = SHEETS[id];
    const col = p.color || '#ff8a3a';
    const ang = projectileAngle(p);
    const geo = projectileGeometry(c, p, sh);
    const flight = geo.flight, vr = geo.vr;
    const sx = p.x, sy = p.y - flight.lift;
    // Look pass: trail, block halo and floor shadow go through one 192 x 224
    // offscreen box around the shot, reduced to 4 px Bayer-dithered blocks.
    const pixelLook = IB.Draw && IB.Draw.pixelateEffect;
    const look = function (sc) {
      sc.save();
      sc.translate(-sx, -sy);
      drawProjectileShadow(sc, p.x, p.y, geoShadowRadius(p, sh), geoShadowAlpha(p));
      drawProjectileTrail(sc, p, geo, col);
      sc.globalCompositeOperation = 'lighter';
      projectileGlow(sc, col, vr, p.x, sy);
      sc.restore();
    };
    if (pixelLook) pixelLook(c, sx, sy, { x: -96, y: -112, w: 192, h: 224 }, look, { blend: 'source-over' });
    else look(c);
    c.save();
    c.translate(sx, sy);
    c.rotate(ang);
    draw(c, id, 0, 0, {
      frame: projectileFrame(id, p, sh),
      rot: projectileRotation(id, sh, p),
      scale: projectileScale(id, sh) * geo.sizeMul,
      color: col
    });
    c.restore();
    return true;
  }
  function geoShadowRadius(p, sh) {
    const sizeMul = Math.max(.1, tuneNum('projectile.size', 1));
    const shadowMul = Math.max(.05, tuneNum('projectile.shadowSize', 1));
    const spec = IB.Core && IB.Core.projectileShadowSpec
      ? IB.Core.projectileShadowSpec(p.r, p.age, p.seed)
      : { radius: Math.max(10, ((p.r || 12) + 4) * .8) };
    return spec.radius * shadowMul;
  }
  function geoShadowAlpha(p) {
    const spec = IB.Core && IB.Core.projectileShadowSpec
      ? IB.Core.projectileShadowSpec(p.r, p.age, p.seed)
      : { alpha: .56 };
    return spec.alpha;
  }
  /* Passive boon projectiles: the real 16x16 fx strip drawn at 32x32 px with
     nearest-neighbour sampling, lifted to weapon height. Three Rails: each
     element touching the owner's runes adds one coloured tint and a small
     pixel trail to the flying Art. */
  const PASSIVE_DRAW_LIFT = 52;
  function passiveElementLook(p, i) {
    const els = Array.isArray(p.els) ? p.els : [];
    const id = els[i];
    const defs = IB.Core && IB.Core.ELEMENTS ? IB.Core.ELEMENTS : null;
    return id && defs && defs[id] ? defs[id] : null;
  }
  function drawPassiveElementTrail(c, p, ang) {
    const els = Array.isArray(p.els) ? p.els : [];
    for (let i = 0; i < els.length; i++) {
      const el = passiveElementLook(p, i);
      if (!el) continue;
      for (let k = 0; k < 3; k++) {
        const back = 14 + k * 9 + (i * 5);
        const x = p.x - Math.cos(ang) * back + Math.sin((p.age || 0) * 12 + k) * 3;
        const y = p.y - PASSIVE_DRAW_LIFT - Math.sin(ang) * back * GYS + ((i % 2) ? -4 : 4) - k * 2;
        c.save();
        c.globalAlpha = .62 - k * .16;
        c.fillStyle = el.color;
        c.fillRect(Math.round(x) - 2, Math.round(y) - 2, sizeForTrail(k), sizeForTrail(k));
        c.restore();
      }
    }
  }
  function sizeForTrail(k) { return k === 0 ? 4 : 3; }
  function drawPassiveElementAura(c, p) {
    const els = Array.isArray(p.els) ? p.els : [];
    const sq = floorSquash();
    for (let i = 0; i < els.length; i++) {
      const el = passiveElementLook(p, i);
      if (!el) continue;
      c.save();
      c.fillStyle = el.color;
      for (let j = -2; j <= 2; j++) {
        for (let k = -3; k <= 3; k++) {
          const dx = (k * 4 + 2) / 15, dy = (j * 4 + 2) / (15 * sq);
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d >= 1 || bayer4(k, j) > .2) continue;
          c.globalAlpha = .20;
          c.fillRect(k * 4 - 2, j * 4 - 2, 4, 4);
        }
      }
      c.restore();
    }
  }
  function drawPassiveProjectile(c, p) {
    const id = p.fx;
    const sh = SHEETS[id];
    if (!sh || !loaded[id]) return false;
    const sheet = sheetFor(id, p.tint || null);
    if (!sheet) return false;
    const f = frameOf(id, p.age || 0);
    const ang = Math.atan2(Math.sin(p.ang || 0) * GYS, Math.cos(p.ang || 0));
    drawPassiveElementTrail(c, p, ang);
    c.save();
    c.imageSmoothingEnabled = false;
    c.translate(p.x, p.y - PASSIVE_DRAW_LIFT);
    drawPassiveElementAura(c, p);
    c.rotate(ang);
    c.drawImage(sheet, f * sh.fw, 0, sh.fw, sh.fh, -16, -16, 32, 32);
    c.restore();
    return true;
  }
  function projectileAngle(p) {
    const vx = p.vx || 0, vy = p.vy || 0;
    // Screen travel angle (vy already includes the floor squash) so the art
    // faces the direction the shot visibly flies. Fallback uses floor azimuth.
    const ang = (vx || vy) ? Math.atan2(vy, vx) : Math.atan2(Math.sin(p.ang || 0) * GYS, Math.cos(p.ang || 0));
    return ang;
  }
  function projectileGeometry(c, p, sh) {
    // Real sprites read better with a glow at least as wide as the sprite;
    // this visual radius never touches the hit radius p.r used by combat.
    const sizeMul = Math.max(.1, tuneNum('projectile.size', 1));
    const liftMul = Math.max(0, tuneNum('projectile.height', 1));
    const vr = (sh.proj ? Math.max(p.r || 12, 15) : (p.r || 12)) * sizeMul;
    const spec = IB.Core && IB.Core.projectileShadowSpec
      ? IB.Core.projectileShadowSpec(p.r, p.age, p.seed)
      : { lift: 42, scale: .8, radius: Math.max(10, ((p.r || 12) + 4) * .8), alpha: .56 };
    const flight = { lift: spec.lift * liftMul, shadow: spec.scale };
    return { flight: flight, liftMul: liftMul, vr: vr, sizeMul: sizeMul };
  }
  function drawProjectileTrail(c, p, geo, col) {
    if (!p.trail || typeof c.fillRect !== 'function') return;
    const n = p.trail.length;
    c.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const tr = p.trail[i], k = (i + 1) / n;
      const back = (n - 1 - i) / 60;
      const tf = IB.Core && IB.Core.projectileFlight ? IB.Core.projectileFlight(Math.max(0, (p.age || 0) - back), p.seed) : geo.flight;
      const size = Math.max(4, Math.round(geo.vr * k * .72 * 2 / 4) * 4);
      c.globalAlpha = clamp(k * .24 * 2.2, 0, 1);
      c.fillRect(snapPx(tr.x - size * .5, 4), snapPx(tr.y - tf.lift * geo.liftMul - size * .5, 4), size, size);
    }
    c.globalAlpha = 1;
  }
  function projectileFrame(id, p, sh) {
    if (id === 'darkbolt') {
      // The dark-bolt strip starts with five spinning missile frames, then
      // its impact burst; a flying projectile only uses the missile frames.
      return Math.floor((p.age || 0) * 24 + (p.seed || 0) * 2.7) % 5;
    }
    const tick = Math.floor((p.age || 0) * sh.fps + (p.seed || 0) * 2.7);
    return ((tick % sh.frames) + sh.frames) % sh.frames;
  }
  function projectileScale(id, sh) {
    return (sh.proj || (id === 'fireball' ? 1.16 : (id === 'darkbolt' ? 1.08 : 1.3)));
  }
  function projectileRotation(id, sh, p) {
    // Fireball/spear/darkbolt art points along the local x axis; the water
    // orb and rock spin in place.
    return id === 'water' || sh.spin ? (p.age || 0) * (sh.spin || 2.4) : 0;
  }

  /* ---- expanding ground rings: a ring of wind blades ---- */
  function ringColor(r) {
    const mst = IB.Draw && IB.Draw.markerStyle ? IB.Draw.markerStyle(r.style, 'ring') : null;
    return mst ? mst.color : (r.color || '#ff8a3a');
  }
  function drawRingBlades(c, r, col, radius, age) {
    const n = clamp(Math.round(TAU * radius / 46), 8, 44);
    const sc = clamp((r.thickness || 20) / 17, .8, 1.7);
    const spin = age * 1.9;
    for (let i = 0; i < n; i++) {
      const a = spin + i / n * TAU;
      draw(c, 'wind', Math.cos(a) * (radius - 2), Math.sin(a) * (radius - 2), {
        frame: Math.floor((age * 20 + i * 3) % 6),
        rot: a + Math.PI * .5,
        scale: sc,
        color: col,
        alpha: .96
      });
    }
  }
  function drawRing(c, r, t) {
    if (!loaded.wind) return false;
    const col = ringColor(r);
    /* Match Art.drawRing's wire-rounded geometry so host and guest blades and
       bands land on the same cells and animation frame. */
    const x = Math.round(r.x), y = Math.round(r.y);
    const radius = Math.round(r.r * 10) / 10;
    const age = Math.round((r.age || 0) * 100) / 100;
    if (radius < 8) return false;
    if (IB.Draw && IB.Draw.pixelRingBand) {
      IB.Draw.pixelRingBand(c, x, y, radius, Math.max(6, (r.thickness || 20) * 1.6), col, .2, 'lighter');
    }
    c.save();
    c.translate(x, y); c.scale(1, floorSquash());
    drawRingBlades(c, r, col, radius, age);
    c.restore();
    return true;
  }

  /* ---- ground tells: pixel rune ring + preview of the coming hit ---- */
  /* Every sky-fall sprite points head-first at the ground as it drops.
     Native art directions differ per strip: fireball, the water comet
     (spear) and the Pixel Art Spells Firebomb all fly right (+x), the
     lightning bolt is already vertical, and the dark bolt flies up-right.
     The listed rotation turns each one to screen +y (straight down). Frames
     stay inside the flying part of the strip so an impact burst never shows
     in the sky. */
  const FALL_ART = {
    fireball:       { rot: Math.PI * .5,  first: 0, last: 13, fps: 24, scale: 1.12 },
    spell_firebomb: { rot: Math.PI * .5,  first: 0, last: 5,  fps: 18, scale: 1.55 },
    spear:          { rot: Math.PI * .5,  first: 3, last: 4,  fps: 14, scale: 1.28 },
    lightning:      { rot: 0,             first: 0, last: 1,  fps: 14, scale: .92 },
    darkbolt:       { rot: Math.PI * .75, first: 1, last: 3,  fps: 18, scale: 1.28 }
  };

  const TELL = {
    fireball: { fall: 'fireball', burst: 'explosion' },
    rock: { fall: 'spell_firebomb', burst: 'rocks' },
    judge: { fall: 'fireball', burst: 'explosion' },
    spear: { fall: 'spear', burst: 'explosion' },
    explosion: { burst: 'explosion' },
    spike: { burst: 'earth_spike' },
    geyser: { burst: 'geyser' },
    tornado: { burst: 'tornado' },
    wind: { burst: 'wind' },
    portal: { burst: 'portal' },
    lightning: { fall: 'lightning', burst: 'lightning' },
    darkbolt: { fall: 'darkbolt', burst: 'darkbolt' }
  };

  function drawTelegraphUnder(c, tg) {
    if (tg.shape !== 'circle' || !loaded.portal) return false;
    const mst = IB.Draw && IB.Draw.markerStyle ? IB.Draw.markerStyle(tg.style) : null;
    const col = mst ? mst.color : (tg.color || '#ff5a32');
    const p = clamp(tg.t / tg.delay, 0, 1);
    c.save();
    c.translate(tg.x, tg.y); c.scale(1, floorSquash());
    draw(c, 'portal', 0, 0, {
      age: tg.t * 2.2,
      scale: clamp(tg.r / 27, .9, 7.6),
      color: col,
      alpha: .42 + .34 * p,
      rot: tg.t * .45
    });
    c.restore();
    return true;
  }

  function telegraphLook(tg) {
    const mst = IB.Draw && IB.Draw.markerStyle ? IB.Draw.markerStyle(tg.style) : null;
    const col = mst ? mst.color : (tg.color || '#ff5a32');
    const fx = tg.fx || (tg.shape === 'circle' ? 'explosion' : 'wind');
    const info = TELL[fx] || TELL.explosion;
    return { col: col, info: info };
  }
  function drawTelegraphOver(c, tg) {
    const look = telegraphLook(tg);
    const p = clamp(tg.t / tg.delay, 0, 1);
    if (tg.shape === 'circle') drawTellCircle(c, tg, look.info, look.col, p);
    else if (tg.shape === 'line') drawTellLine(c, tg, look.col, p);
    else if (tg.shape === 'cone') drawTellCone(c, tg, look.col, p);
    return true;
  }
  function drawTellCircle(c, tg, info, col, p) {
    if (info.fall && loaded[info.fall]) { drawTellFall(c, tg, info, col, p); return; }
    if (info.burst && loaded[info.burst]) drawTellBurst(c, tg, info, col, p);
  }
  function drawTellFall(c, tg, info, col, p) {
    const sh = SHEETS[info.fall];
    const fa = FALL_ART[info.fall] || {};
    const drop = 1 - p;
    const y = tg.y - 40 - drop * 300;
    const baseSc = fa.scale != null ? fa.scale : 1.05;
    const sc = baseSc * clamp(tg.r / 58, .78, 2.2) * (1 - .12 * drop);
    const first = fa.first || 0;
    const last = fa.last != null ? fa.last : sh.frames - 1;
    const span = Math.max(1, last - first + 1);
    const tick = Math.floor((tg.t || 0) * (fa.fps || sh.fps || 16));
    const frame = first + (((tick % span) + span) % span);
    // Soft shadow on the floor under the falling shot: small while it is
    // high, growing as it drops. The sprite still points down along its
    // travel (FALL_ART rotation) and the hit area stays untouched.
    const shR = clamp(tg.r * .22, 10, 34) * (.55 + .45 * p);
    drawProjectileShadow(c, tg.x, tg.y, shR, .22 + .3 * p);
    // Head-first toward the ground (screen +y): the marker and hit area
    // still use the untouched circle at (tg.x, tg.y, tg.r).
    draw(c, info.fall, tg.x + Math.sin(tg.t * 7) * 5 * drop, y, {
      frame, scale: sc, color: col, rot: fa.rot || 0, alpha: .96
    });
  }
  function drawTellBurst(c, tg, info, col, p) {
    const sh = SHEETS[info.burst];
    const f = Math.min(sh.frames - 1, Math.floor(p * sh.frames * .6));
    draw(c, info.burst, tg.x, tg.y - 14, {
      frame: f,
      scale: info.burst === 'wind' ? 1.7 : (info.burst === 'tornado' ? 1.5 : 1.35),
      color: col,
      alpha: .3 + .36 * p,
      rot: info.burst === 'wind' ? tg.t * 3 : 0
    });
  }
  function drawTellLine(c, tg, col, p) {
    if (!loaded.wind) return;
    // Same floor-plane frame as Art.drawTelegraph's line marker.
    c.save();
    c.translate(tg.x, tg.y); c.scale(1, floorSquash()); c.rotate(Math.atan2(tg.dir.y, tg.dir.x));
    const n = clamp(Math.floor((tg.length || 200) / 130), 1, 5);
    const len = tg.length || 200;
    for (let i = 1; i <= n; i++) {
      const d = len * (i / (n + .3));
      draw(c, 'wind', d, 0, {
        age: tg.t * 1.4 + i * .2,
        rot: 0,
        scale: clamp((tg.width || 80) / 52, .9, 1.9),
        color: col,
        alpha: .32 + .3 * p
      });
    }
    c.restore();
  }
  function drawTellCone(c, tg, col, p) {
    if (!loaded.wind) return;
    // Same floor-plane frame as Art.drawTelegraph's cone marker.
    c.save();
    c.translate(tg.x, tg.y); c.scale(1, floorSquash()); c.rotate(tg.dir || 0);
    const len = tg.length || 220;
    draw(c, 'wind', len * .58, 0, {
      age: tg.t * 1.8,
      rot: 0,
      scale: clamp(len / 70, 1.8, 4.2),
      color: col,
      alpha: .26 + .3 * p
    });
    c.restore();
  }

  /* ---- impact bursts (explosions, spikes, geysers, slashes, portals) ---- */
  function burstOffsetY(id) {
    if (id === 'geyser' || id === 'earth_spike' || id === 'portal') return -14;
    if (id === 'wind') return -22;
    if (id === 'lightning' || id === 'darkbolt') return -12;
    return 0;
  }
  function burstFade(k) {
    return k > .84 ? Math.max(0, (1 - k) / .16) : 1;
  }
  function drawBursts(c, list) {
    if (!list || !list.length) return;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!SHEETS[b.id] || !loaded[b.id]) continue;
      const k = clamp(b.age / b.dur, 0, 1);
      draw(c, b.id, b.x, b.y + burstOffsetY(b.id), {
        age: b.age,
        scale: b.scale || 1.6,
        rot: b.rot || 0,
        color: b.color || null,
        alpha: burstFade(k)
      });
    }
  }

  IB.BossFx = {
    sheets: SHEETS,
    sheet: (id) => SHEETS[id] || null,
    ready: (id) => !!loaded[id],
    warm,
    prewarm,
    prewarmStatus,
    draw,
    drawProjectileShadow,
    drawProjectile,
    drawPassiveProjectile,
    drawRing,
    drawTelegraphUnder,
    drawTelegraphOver,
    drawBursts
  };
})();
