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
    c.drawImage(img, f * s.fw, row * s.fh, s.fw, s.fh, -ax * sc, -ay * sc, s.fw * sc, s.fh * sc);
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

  /* ---- player weapon trail: Effects Sampler steel trail, 8 headings ----
     Drawn at the player's feet (caller has translated the canvas there).
     This is the whole swing: there is no drawn outline, edge line or floor
     shape. The sheet is scaled so its reach equals the weapon's real hit
     reach (a.range), so a full charge makes a much bigger trail than a light
     hit. The trail is drawn as a fan of fading copies that sweeps across the
     hit arc from one edge to the other during the strike, so the trail covers
     the full reach and arc of the hit. Each class keeps its own colour: pale
     steel, ember orange, gold or red. */
  const TRAIL = {
    sword: { id: 'trail_steel', color: null, alpha: .95 },
    axe: { id: 'trail_steel', color: '#ff7a2e', alpha: 1 },
    spear: { id: 'trail_fire', color: '#ffd76a', alpha: 1.15 },
    unarmed: { id: 'trail_steel', color: '#ff5a4a', alpha: .95 }
  };
  // Rotation (degrees, per pack row S,SE,E,NE,N,NW,W,SW) that centres the
  // pack's steel crescent on the heading, so the sweep lines up with the aim.
  const STEEL_ROT = [146, 100, 64, 25, 12, -27, -61, -109];
  const FIRE_ROT = [142, 98, 67, 29, 28, -15, -76, -175];
  function drawTrail(c, wid, a, o) {
    const cfg = TRAIL[wid] || TRAIL.sword;
    const s = D[cfg.id];
    if (!s || !loaded[cfg.id]) return false;
    if (a.t < a.hitAt) return true; // wind-up: the swing trail shows only the strike itself
    if (!(a.range > 0)) return true;
    const ck = clamp((o && o.ck) || 0, 0, 1);
    const bright = Math.min(1.3, (o && o.bright) || 1);
    const strikeT = Math.max(.001, a.dur - a.hitAt);
    const rec = clamp((a.t - a.hitAt) / strikeT, 0, 1);
    // sweep progress: the trail crosses the hit arc in the first half of the strike
    const sweep = clamp((a.t - a.hitAt) / (strikeT * .5), 0, 1);
    const sc = (a.range / s.reach) * (1 + .06 * ck);
    const fade = cfg.alpha * bright * (1 - rec * .72);
    const isLine = a.shape === 'line';
    const half = isLine ? Math.atan2((a.width || 0) * .5, a.range) : Math.min(Math.PI, a.arc || 0);
    const dir = a.type === 1 ? -1 : 1;
    const span = isLine ? Math.max(half, .1) : half * .82;
    const copies = isLine ? 4 : Math.min(10, Math.max(4, Math.round(4 + 4.5 * (span / 1.4) + 3 * ck)));
    const lead = -1 + 2 * sweep; // -1 = first edge of the hit arc, +1 = last edge
    const reach = .3 + .7 * sweep; // thrust only: how far along the line the trail has grown
    for (let i = 0; i < copies; i++) {
      const k = i / (copies - 1);
      const tk = -1 + 2 * k;
      if (tk > lead + .02) continue; // this part of the arc is not swept yet
      const ang = a.angle + dir * span * tk;
      if (isLine) {
        // thrust: the pack's fire trail, tinted gold and enlarged, laid along
        // the thrust from the body out to the full reach (tail copies pull back)
        if (k > reach + .02) continue;
        const lineSc = sc * 1.12 * (1 + .1 * ck);
        const wisp = (s.reach || 150) * lineSc * .95; // where the pack wisp sits ahead of its pivot
        const fwd = a.range * (.34 + .62 * k) - wisp;
        const lat = (k - .5) * (a.width || 0) * .62; // spread across the hit width
        const rot = FIRE_ROT[rowOf(a.angle)] * Math.PI / 180;
        draw(c, cfg.id, Math.cos(a.angle) * fwd - Math.sin(a.angle) * lat, Math.sin(a.angle) * fwd + Math.cos(a.angle) * lat, {
          frame: 3, dir: a.angle, scale: lineSc, color: cfg.color, rot: rot,
          alpha: fade * (.34 + .32 * k), blend: 'lighter'
        });
        continue;
      }
      const rot = STEEL_ROT[rowOf(ang)] * Math.PI / 180;
      draw(c, cfg.id, 0, 0, {
        frame: k > .78 ? 3 : 4, dir: ang, scale: sc, color: cfg.color, rot: rot,
        alpha: fade * (.13 + .24 * k), blend: 'lighter'
      });
    }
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
