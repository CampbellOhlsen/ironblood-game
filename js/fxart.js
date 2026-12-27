/* ============================================================
   IRONBLOOD - fxart.js
   Pixel-art boss attack effects. The sprite strips in assets/fx/
   are packed from free CC0 packs (Cethiel, CodeManu, DevWizard;
   see CREDITS.md) by tools/build_fx.py. No effect pixels are drawn
   by code at runtime.
   Every draw call returns false (or draws nothing) when its strip
   has not loaded, so art.js keeps its vector attack shapes as the
   fallback.
   ============================================================ */
(function () {
  'use strict';
  const IB = window.IB;
  if (!IB) return;
  const TAU = IB.TAU, GYS = IB.GYS;
  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
  const rgba = IB.Draw.rgba;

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
    portal:      { src: 'assets/fx/portal.png',      frames: 64, fps: 34, loop: true,  fw: 100, fh: 100, fit: 1.05 }
  };

  const images = {}, loaded = {}, tints = {};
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
      const d = data.data;
      const c = hexRgb(color);
      // Ground-marker sprites (portal, wind) keep more of the boss colour so
      // each boss's marker stays recognisable; other effects keep the pale core.
      const marker = id === 'portal' || id === 'wind';
      const hiMix = marker ? .42 : .8;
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
    if (!tints[key]) tints[key] = buildTint(id, color);
    return tints[key];
  }
  function frameOf(id, age) {
    const sh = SHEETS[id];
    let f = Math.floor((age || 0) * sh.fps);
    if (sh.loop) f = ((f % sh.frames) + sh.frames) % sh.frames;
    else f = clamp(f, 0, sh.frames - 1);
    return f;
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
    if (o.rot) c.rotate(o.rot);
    if (o.flip) c.scale(-1, 1);
    if (o.alpha != null) c.globalAlpha *= clamp(o.alpha, 0, 1);
    if (o.blend) c.globalCompositeOperation = o.blend;
    c.drawImage(sheet, f * sh.fw, 0, sh.fw, sh.fh, -dw / 2, -dh / 2, dw, dh);
    c.restore();
    return true;
  }

  function glow(c, x, y, r, col, a) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, rgba(col, a));
    g.addColorStop(.55, rgba(col, a * .4));
    g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.restore();
  }

  /* ---- projectiles: fireballs, water orbs, lances ---- */
  function drawProjectile(c, p) {
    const id = p.fx || 'fireball';
    // Sova Digital Projectile Effects (fire flight, 8 headings) and Spell Effects
    // (shadow orb) replace the old projectile strips when they are loaded.
    if (IB.SovaFx) {
      const col = p.color || '#ff8a3a';
      const ang = Math.atan2(p.vy || 1, p.vx || 0);
      if (id === 'water' && IB.SovaFx.ready('shadow_orb')) {
        IB.SovaFx.draw(c, 'shadow_orb', p.x, p.y, { age: (p.age || 0) + (p.seed || 0) * .3, scale: clamp((p.r || 12) / 42, .34, .9), color: col, loop: true, blend: 'lighter', alpha: .95 });
        return true;
      }
      if (IB.SovaFx.ready('fire_fly')) {
        IB.SovaFx.draw(c, 'fire_fly', p.x, p.y, { age: (p.age || 0) + (p.seed || 0) * .3, dir: ang, scale: clamp((p.r || 12) / 26, .55, 1.25), color: col, loop: true, blend: 'lighter', alpha: .96 });
        return true;
      }
    }
    if (!SHEETS[id] || !loaded[id]) return false;
    const col = p.color || '#ff8a3a';
    const ang = Math.atan2(p.vy || -1, p.vx || 0);
    if (p.trail) {
      for (let i = 0; i < p.trail.length; i++) {
        const tr = p.trail[i], k = (i + 1) / p.trail.length;
        c.fillStyle = rgba(col, k * .26);
        c.beginPath(); c.arc(tr.x, tr.y, (p.r || 12) * k * .8, 0, TAU); c.fill();
      }
    }
    glow(c, p.x, p.y, (p.r || 12) * 2.6, col, .4);
    const sh = SHEETS[id];
    const tick = Math.floor((p.age || 0) * sh.fps + (p.seed || 0) * 2.7);
    const frame = ((tick % sh.frames) + sh.frames) % sh.frames;
    // The fireball and water comet art flies to the right; the orb and
    // lance art is upright, so they spin or turn with the travel angle.
    const rot = id === 'fireball' || id === 'spear' ? ang : (id === 'water' ? (p.age || 0) * 2.4 : 0);
    draw(c, id, p.x, p.y, {
      frame,
      rot,
      scale: id === 'fireball' ? 1.16 : 1.3,
      color: col
    });
    return true;
  }

  /* ---- expanding ground rings: a ring of wind blades ---- */
  function drawRing(c, r, t) {
    if (!loaded.wind && !(IB.SovaFx && IB.SovaFx.ready('wind_gust'))) return false;
    const mst = IB.Draw && IB.Draw.markerStyle ? IB.Draw.markerStyle(r.style) : null;
    const col = mst ? mst.color : (r.color || '#ff8a3a');
    const radius = r.r;
    if (radius < 8) return false;
    c.save();
    c.translate(r.x, r.y); c.scale(1, GYS);
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba(col, .2);
    c.lineWidth = Math.max(6, (r.thickness || 20) * 1.6);
    c.beginPath(); c.arc(0, 0, radius, 0, TAU); c.stroke();
    c.restore();
    const n = clamp(Math.round(TAU * radius / 46), 8, 44);
    const sc = clamp((r.thickness || 20) / 17, .8, 1.7);
    const spin = (r.age || 0) * 1.9;
    for (let i = 0; i < n; i++) {
      const a = spin + i / n * TAU;
      // Sova Digital Weather Effects: wind gust rows (8 headings) riding the ring.
      if (IB.SovaFx && IB.SovaFx.ready('wind_gust')) {
        IB.SovaFx.draw(c, 'wind_gust', Math.cos(a) * (radius - 2), Math.sin(a) * (radius - 2), {
          age: (r.age || 0) + i * .11, dir: a + Math.PI * .5, scale: .62 * sc, color: col, alpha: .9, loop: true, blend: 'lighter'
        });
        continue;
      }
      draw(c, 'wind', Math.cos(a) * (radius - 2), Math.sin(a) * (radius - 2), {
        frame: Math.floor(((r.age || 0) * 20 + i * 3) % 6),
        rot: a + Math.PI * .5,
        scale: sc,
        color: col,
        alpha: .96
      });
    }
    c.restore();
    return true;
  }

  /* ---- ground tells: pixel rune ring + preview of the coming hit ---- */
  const TELL = {
    fireball: { fall: 'fireball', burst: 'explosion' },
    rock: { fall: 'rocks', burst: 'rocks' },
    judge: { fall: 'fireball', burst: 'explosion' },
    spear: { fall: 'spear', burst: 'explosion' },
    explosion: { burst: 'explosion' },
    spike: { burst: 'earth_spike' },
    geyser: { burst: 'geyser' },
    tornado: { burst: 'tornado' },
    wind: { burst: 'wind' },
    portal: { burst: 'portal' }
  };

  function drawTelegraphUnder(c, tg) {
    if (tg.shape !== 'circle') return false;
    const mst = IB.Draw && IB.Draw.markerStyle ? IB.Draw.markerStyle(tg.style) : null;
    const col = mst ? mst.color : (tg.color || '#ff5a32');
    const p = clamp(tg.t / tg.delay, 0, 1);
    // Sova Digital Magic Effects: arcane portal loop under the ground marker.
    if (IB.SovaFx && IB.SovaFx.ready('portal_loop')) {
      c.save();
      c.translate(tg.x, tg.y); c.scale(1, GYS);
      IB.SovaFx.draw(c, 'portal_loop', 0, 0, {
        age: tg.t, scale: clamp(tg.r / 58, .7, 5.2), color: col, alpha: .46 + .34 * p, loop: true
      });
      c.restore();
      return true;
    }
    if (!loaded.portal) return false;
    c.save();
    c.translate(tg.x, tg.y); c.scale(1, GYS);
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

  function drawTelegraphOver(c, tg) {
    const mst = IB.Draw && IB.Draw.markerStyle ? IB.Draw.markerStyle(tg.style) : null;
    const col = mst ? mst.color : (tg.color || '#ff5a32');
    const p = clamp(tg.t / tg.delay, 0, 1);
    const fx = tg.fx || (tg.shape === 'circle' ? 'explosion' : 'wind');
    const info = TELL[fx] || TELL.explosion;
    // Sova Digital: falling fire projectile preview and wind gust rows for line
    // and cone previews. Earth effects (rocks, spikes, geysers) keep the old strips.
    if (IB.SovaFx) {
      if (tg.shape === 'circle' && info.fall === 'fireball' && IB.SovaFx.ready('fire_fly')) {
        const drop = 1 - p;
        IB.SovaFx.draw(c, 'fire_fly', tg.x + Math.sin(tg.t * 7) * 5 * drop, tg.y - 30 - drop * 300, {
          age: tg.t, dir: Math.PI / 2, scale: clamp(tg.r / 42, .7, 2.2) * (1 - .12 * drop), color: col, alpha: .96, loop: true, blend: 'lighter'
        });
        if (IB.SovaFx.ready('fire_explosion')) {
          IB.SovaFx.draw(c, 'fire_explosion', tg.x, tg.y, {
            frame: Math.min(5, Math.floor(p * 6)), scale: clamp(tg.r / 150, .55, 2.4), color: col, alpha: .2 + .3 * p, blend: 'lighter'
          });
        }
        return true;
      }
      if (tg.shape === 'line' && IB.SovaFx.ready('wind_gust')) {
        const ang = Math.atan2(tg.dir.y, tg.dir.x);
        const n = clamp(Math.floor((tg.length || 200) / 130), 1, 5);
        for (let i = 1; i <= n; i++) {
          const d = (tg.length || 200) * (i / (n + .3));
          IB.SovaFx.draw(c, 'wind_gust', tg.x + tg.dir.x * d, tg.y + tg.dir.y * d, {
            age: tg.t * 1.2 + i * .2, dir: ang, scale: clamp((tg.width || 80) / 44, .7, 2.4), color: col, alpha: .34 + .3 * p, loop: true, blend: 'lighter'
          });
        }
        return true;
      }
      if (tg.shape === 'cone' && IB.SovaFx.ready('wind_gust')) {
        const len = tg.length || 220, ang = tg.dir || 0;
        IB.SovaFx.draw(c, 'wind_gust', tg.x + Math.cos(ang) * len * .58, tg.y + Math.sin(ang) * len * .42, {
          age: tg.t * 1.5, dir: ang, scale: clamp(len / 46, 1.4, 4.4), color: col, alpha: .3 + .3 * p, loop: true, blend: 'lighter'
        });
        return true;
      }
    }
    if (tg.shape === 'circle') {
      if (info.fall && loaded[info.fall]) {
        const drop = 1 - p;
        const y = tg.y - 40 - drop * 300;
        const sc = (info.fall === 'rocks' ? .95 : 1.05) * clamp(tg.r / 58, .78, 2.2) * (1 - .12 * drop);
        const rot = info.fall === 'fireball' ? .4 + Math.sin(tg.t * 9) * .12 : 0;
        draw(c, info.fall, tg.x + Math.sin(tg.t * 7) * 5 * drop, y, {
          age: tg.t * 1.6, scale: sc, color: col, rot, alpha: .96
        });
      } else if (info.burst && loaded[info.burst]) {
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
    } else if (tg.shape === 'line') {
      if (loaded.wind) {
        const dx = tg.dir.x, dy = tg.dir.y;
        const ang = Math.atan2(dy, dx);
        const n = clamp(Math.floor((tg.length || 200) / 130), 1, 5);
        for (let i = 1; i <= n; i++) {
          const d = (tg.length || 200) * (i / (n + .3));
          draw(c, 'wind', tg.x + dx * d, tg.y + dy * d, {
            age: tg.t * 1.4 + i * .2,
            rot: ang,
            scale: clamp((tg.width || 80) / 52, .9, 1.9),
            color: col,
            alpha: .32 + .3 * p
          });
        }
      }
    } else if (tg.shape === 'cone') {
      if (loaded.wind) {
        const len = tg.length || 220;
        const ang = tg.dir || 0;
        draw(c, 'wind', tg.x + Math.cos(ang) * len * .58, tg.y + Math.sin(ang) * len * .42, {
          age: tg.t * 1.8,
          rot: ang,
          scale: clamp(len / 70, 1.8, 4.2),
          color: col,
          alpha: .26 + .3 * p
        });
      }
    }
    return true;
  }

  /* ---- impact bursts (explosions, spikes, geysers, slashes, portals) ---- */
  function drawBursts(c, list) {
    if (!list || !list.length) return;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      // Sova Digital spells: fire explosion, fire tornado, wind gust rows and the
      // portal teleport-in burst. Earth bursts (rocks, spikes, geysers) use the old strips.
      if (IB.SovaFx) {
        const map = { explosion: 'fire_explosion', tornado: 'fire_tornado', wind: 'wind_gust', portal: 'teleport_in' };
        const sid = map[b.id];
        if (sid && IB.SovaFx.ready(sid)) {
          const k = clamp(b.age / b.dur, 0, 1);
          const fade = k > .84 ? Math.max(0, (1 - k) / .16) : 1;
          const sm = { fire_explosion: .5, fire_tornado: .5, wind_gust: .6, teleport_in: .6 }[sid];
          IB.SovaFx.draw(c, sid, b.x, b.y - (sid === 'fire_explosion' ? 10 : 0), {
            age: b.age, dir: b.rot || 0, scale: (b.scale || 1.6) * sm, color: b.color || null, alpha: fade,
            loop: sid === 'fire_tornado' || sid === 'wind_gust', blend: 'lighter'
          });
          continue;
        }
      }
      if (!SHEETS[b.id] || !loaded[b.id]) continue;
      const k = clamp(b.age / b.dur, 0, 1);
      const fade = k > .84 ? Math.max(0, (1 - k) / .16) : 1;
      let y = b.y;
      if (b.id === 'geyser' || b.id === 'earth_spike' || b.id === 'portal') y -= 14;
      else if (b.id === 'wind') y -= 22;
      draw(c, b.id, b.x, y, {
        age: b.age,
        scale: b.scale || 1.6,
        rot: b.rot || 0,
        color: b.color || null,
        alpha: fade
      });
    }
  }

  IB.BossFx = {
    sheets: SHEETS,
    sheet: (id) => SHEETS[id] || null,
    ready: (id) => !!loaded[id],
    draw,
    drawProjectile,
    drawRing,
    drawTelegraphUnder,
    drawTelegraphOver,
    drawBursts
  };
})();
