/* ============================================================
   IRONBLOOD - sovafx.js
   Pooled combat effects from the free Sova Digital top-down packs
   (Effects Sampler, Ground Decals, Free Blood Splash, Projectile,
   Spell, Magic, Spell Patterns, Tornado, Haunted, Ambient, Weather).
   Sheets are built by tools/build_sovafx.py into assets/fx/sova/.
   Every sheet has a foot/centre pivot; 8-direction sheets keep the
   pack row order S, SE, E, NE, N, NW, W, SW and are turned to the
   nearest of 8 headings. Two fixed pools (over and ground) hold all
   one-shot effects, so the count on screen is capped and no objects
   are made during play.
   ============================================================ */
(function () {
  'use strict';
  const IB = window.IB;
  if (!IB) return;
  const D = window.SOVAFX_DATA || {};
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));

  const images = {}, loaded = {};
  Object.keys(D).forEach((id) => {
    const img = new Image();
    img.onload = () => { loaded[id] = img.naturalWidth > 0; };
    img.onerror = () => { loaded[id] = false; };
    img.src = D[id].file;
    images[id] = img;
  });
  function ready(id) { return !!(D[id] && loaded[id]); }

  // our heading keys (E, SE, S, SW, W, NW, N, NE) -> pack row index
  const ROW = [2, 1, 0, 7, 6, 5, 4, 3];
  function rowOf(ang) { return ROW[((Math.round((ang || 0) / (Math.PI / 4)) % 8) + 8) % 8]; }

  /* ---- colour tint: recolour a sheet by luminance, cached per id+colour ---- */
  function hexRgb(hex) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    if (!isFinite(n)) return [255, 255, 255];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const tints = {};
  let tintCount = 0;
  function buildTint(id, color) {
    const img = images[id], s = D[id];
    const w = s.fw * s.frames, h = s.fh * s.rows;
    try {
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const g = cv.getContext('2d');
      if (!g) return img;
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, w, h), d = data.data, c = hexRgb(color);
      const lo = [c[0] * .2, c[1] * .2, c[2] * .2];
      const hi = [c[0] + (255 - c[0]) * .62, c[1] + (255 - c[1]) * .62, c[2] + (255 - c[2]) * .62];
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        let l = (d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) / 255;
        l = Math.min(1, Math.pow(l, .75) * 1.18);
        if (l < .55) {
          const k = l / .55;
          d[i] = lo[0] + (c[0] - lo[0]) * k; d[i + 1] = lo[1] + (c[1] - lo[1]) * k; d[i + 2] = lo[2] + (c[2] - lo[2]) * k;
        } else {
          const k = (l - .55) / .45;
          d[i] = c[0] + (hi[0] - c[0]) * k; d[i + 1] = c[1] + (hi[1] - c[1]) * k; d[i + 2] = c[2] + (hi[2] - c[2]) * k;
        }
      }
      g.putImageData(data, 0, 0);
      return cv;
    } catch (e) { return img; }
  }
  function sheetFor(id, color) {
    if (!loaded[id]) return null;
    if (!color) return images[id];
    const key = id + '|' + color;
    let t = tints[key];
    if (!t) {
      if (tintCount > 48) { Object.keys(tints).forEach((k) => { delete tints[k]; }); tintCount = 0; }
      t = tints[key] = buildTint(id, color); tintCount++;
    }
    return t;
  }

  /* ---- one draw call ---- */
  function draw(c, id, x, y, o) {
    o = o || {};
    const s = D[id];
    if (!s) return false;
    const img = sheetFor(id, o.color || null);
    if (!img) return false;
    const row = s.rows > 1 ? rowOf(o.dir || 0) : 0;
    let f;
    if (o.frame != null) f = clamp(o.frame | 0, 0, s.frames - 1);
    else {
      f = Math.floor((o.age || 0) * s.fps);
      f = s.loop ? ((f % s.frames) + s.frames) % s.frames : clamp(f, 0, s.frames - 1);
    }
    const sc = o.scale == null ? 1 : o.scale;
    if (!(sc > 0)) return false;
    // anchor inside the cell: foot/centre pivot, or the drawn-pixel centre for spark rows
    const ax = s.ac && s.rows > 1 ? s.ac[row][0] : s.px;
    const ay = s.ac && s.rows > 1 ? s.ac[row][1] : s.py;
    c.save();
    c.translate(x, y);
    if (o.rot) c.rotate(o.rot);
    if (o.alpha != null) c.globalAlpha *= clamp(o.alpha, 0, 1);
    if (o.blend) c.globalCompositeOperation = o.blend;
    c.drawImage(img, 0, row * s.fh, s.fw, s.fh, -ax * sc, -ay * sc, s.fw * sc, s.fh * sc);
    c.restore();
    return true;
  }

  /* ---- fixed pools: over (front effects) and ground (blood, decals) ---- */
  const OVER_MAX = 64, GROUND_MAX = 44;
  function mkEntry() {
    return { on: false, id: '', x: 0, y: 0, age: 0, dur: 0, scale: 1, color: null, dir: 0, rot: 0, alpha: 1,
      blend: null, frame: null, loop: false, fadeOut: false, layer: 'over', slot: 0 };
  }
  const overPool = [], groundPool = [];
  for (let i = 0; i < OVER_MAX; i++) overPool.push(mkEntry());
  for (let i = 0; i < GROUND_MAX; i++) groundPool.push(mkEntry());
  let overNext = 0, groundNext = 0;

  function put(pool, nextRef, id, x, y, o) {
    const s = D[id];
    if (!s) return null;
    o = o || {};
    const e = pool[nextRef.i]; nextRef.i = (nextRef.i + 1) % pool.length;
    e.on = true; e.id = id; e.x = x; e.y = y;
    e.age = o.age || 0;
    e.dur = o.dur != null ? o.dur : (o.loop ? 1.2 : s.frames / s.fps);
    e.scale = o.scale == null ? 1 : o.scale;
    e.color = o.color || null;
    e.dir = o.dir || 0;
    e.rot = o.rot || 0;
    e.alpha = o.alpha == null ? 1 : o.alpha;
    e.blend = o.blend || null;
    e.frame = o.frame != null ? o.frame : null;
    e.loop = !!o.loop;
    e.fadeOut = !!o.fadeOut;
    return e;
  }
  const overRef = { i: 0 }, groundRef = { i: 0 };
  overNext = overRef; groundNext = groundRef;
  function burst(id, x, y, o) {
    o = o || {};
    const pool = o.layer === 'ground' ? groundPool : overPool;
    return put(pool, o.layer === 'ground' ? groundRef : overRef, id, x, y, o);
  }
  function decal(id, x, y, o) {
    o = o || {};
    return put(groundPool, groundRef, id, x, y, Object.assign({ dur: 3.2, alpha: .8, fadeOut: true, age: .35 }, o));
  }

  function update(dt) {
    for (let i = 0; i < overPool.length; i++) {
      const e = overPool[i];
      if (!e.on) continue;
      e.age += dt;
      if (e.age >= e.dur) e.on = false;
    }
    for (let i = 0; i < groundPool.length; i++) {
      const e = groundPool[i];
      if (!e.on) continue;
      e.age += dt;
      if (e.age >= e.dur) e.on = false;
    }
  }
  function drawPool(c, pool) {
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      if (!e.on || !loaded[e.id]) continue;
      let a = e.alpha;
      if (e.fadeOut) {
        const left = e.dur - e.age;
        if (left < .6) a *= Math.max(0, left / .6);
        if (e.age < .2) a *= e.age / .2;
      }
      draw(c, e.id, e.x, e.y, {
        age: e.age, frame: e.frame, scale: e.scale, color: e.color, dir: e.dir,
        rot: e.rot, alpha: a, blend: e.blend, loop: e.loop
      });
    }
  }
  function drawGround(c) { drawPool(c, groundPool); }
  function drawOver(c) { drawPool(c, overPool); }
  function clear() {
    for (let i = 0; i < overPool.length; i++) overPool[i].on = false;
    for (let i = 0; i < groundPool.length; i++) groundPool[i].on = false;
  }

  /* ---- player weapon trail: Effects Sampler steel / fire trail, 8 headings ----
     Drawn at the player's feet (caller has translated the canvas there). The
     sheet is scaled so its reach equals the weapon's real hit reach (a.range),
     and the heading row is the nearest of the 8 pack rows. */
  const TRAIL = {
    sword: { id: 'trail_steel', color: null, alpha: .92 },
    axe: { id: 'trail_fire', color: null, alpha: .95 },
    spear: { id: 'trail_fire', color: '#ffd76a', alpha: .9 },
    unarmed: { id: 'trail_fire', color: '#ff6a5a', alpha: .85 }
  };
  function drawTrail(c, wid, a, o) {
    const cfg = TRAIL[wid] || TRAIL.sword;
    const s = D[cfg.id];
    if (!s || !loaded[cfg.id]) return false;
    if (a.t < a.hitAt) return true; // wind-up: trail sheet is empty before the strike
    if (!(a.range > 0)) return true;
    // swing frame: the pack clip shows its arc on frames 3 and 4
    const f = 3 + ((a.t - a.hitAt) > (a.dur - a.hitAt) * .45 ? 1 : 0);
    // trail reach equals the hit radius; a charged heavier blow has a longer range, so it scales with it
    const sc = (a.range / s.reach) * (1 + .04 * (o && o.ck || 0));
    draw(c, cfg.id, 0, 0, {
      frame: f, dir: a.angle, scale: sc, color: cfg.color,
      alpha: cfg.alpha * (o && o.bright ? Math.min(1.25, o.bright) : 1),
      blend: 'lighter'
    });
    return true;
  }

  /* ---- charge glow: ripple ring on the ground + energy burst when full ---- */
  function drawCharge(c, k, ready, baseCol, t) {
    if (!(k > 0)) return;
    // ripple ring spreading at the feet, in the class colour, growing with the charge
    draw(c, 'ripple', 0, 0, {
      age: t, scale: .42 + .36 * k, color: baseCol, alpha: .3 + .55 * k, loop: true
    });
    if (ready) {
      // full-charge pulse: the pack's energy burst cycles in front of the fighter
      const ph = (t * 2.2) % 1;
      draw(c, 'energy_burst', 0, -26, {
        frame: Math.floor(ph * D.energy_burst.frames), scale: .3, color: baseCol,
        alpha: .5 * (1 - ph * .8), blend: 'lighter'
      });
    }
  }

  /* ---- pixel size of one player sprite frame, for spark sizes ---- */
  function playerBaseScale(cls) {
    const d = IB.Sprites && IB.Sprites.data && IB.Sprites.data[cls];
    return d ? d.s * (128 / 246) : .78;
  }

  IB.SovaFx = {
    data: D, ready, draw, burst, decal, update, clear, drawGround, drawOver,
    drawTrail, drawCharge, rowOf, playerBaseScale,
    counts: () => {
      let o = 0, g = 0;
      for (let i = 0; i < overPool.length; i++) if (overPool[i].on) o++;
      for (let i = 0; i < groundPool.length; i++) if (groundPool[i].on) g++;
      return { over: o, ground: g, caps: [OVER_MAX, GROUND_MAX] };
    }
  };
})();
