/**
 * @file IRONBLOOD — markers.js
 * Pixelated ground markers: per-boss styles, rasteriser, caches/memos,
 * enemy/boss telegraphs, expanding ring bands, and the player's floor guard
 * ring and attack aim wedge/outline. Loaded after js/art.js and before the
 * renderers that call it. Publishes IB.Markers and extends IB.Art/IB.Draw.
 */
(function () {
  'use strict';
  const IB = (window.IB = window.IB || {});
  const TAU = Math.PI * 2;
  const D = IB.Draw || {};
  // Shared floor-plane squash helper (same ellipse axis as the arena floor).
  const GYS = D.floorSquash ? D.floorSquash() : (IB.GYS || .62);
  const clamp = D.clamp, tuneColor = D.tuneColor, tuneAuto = D.tuneAuto, mixHex = D.mixHex;
  const BOSS_PAL = IB.BOSS_PAL;
  const SYL = BOSS_PAL.syldr, FAF = BOSS_PAL.fafnir;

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
     Marker fills and lines use 0.62 alpha and the rim pass above fighters
     uses base alpha 0.42. Pixel markers keep those approved alphas and the
     per-boss colours/styles on a 3 px screen grid. Hit geometry is unchanged. */
  const MARKER_ALPHA_SCALE = 0.62, MARKER_WIDTH_SCALE = 0.55, MARKER_MIN_WIDTH = 1.4;
  const MARKER_RIM_ALPHA = 0.42, GUARD_BACKING_ALPHA = 0.35, GUARD_BACKING_WIDTH_SCALE = 0.5;

  /* ---- Pixelated ground markers (ROUND 21) ----
     Every marker is rasterised onto a fixed 3 px screen-cell grid anchored
     at the snapped marker origin. Shapes use stepped cell runs and blocky
     1-cell outlines; no vector arcs, curves or anti-aliased strokes remain.
     Pixel shapes are cached per style/size/direction, so drawing a marker
     each frame is only a handful of Path2D fills (fillRect fallback in
     isolated test contexts without Path2D). */
  const MARKER_PIX = 3, CELL_HALF = MARKER_PIX / 2;
  const PIX_SOFT = MARKER_ALPHA_SCALE;
  const PIX_DARK = '#11151b', PIX_METAL = '#2a2f36', PIX_ORANGE = '#ff8a3d';
  const MARKER_CACHE_MAX = 256;
  const MARKER_ANIM_MAX = 256;
  const MARKER_RIM_MAX = 96;
  const markerLayerCache = new Map(), markerAnimCache = new Map(), markerRimCache = new Map();

  function localFromFloor(fx, fy, ca, sa) {
    const rx = fx * ca - fy * sa, ry = fx * sa + fy * ca;
    return [rx, ry * GYS];
  }
  const wrap44 = (v) => ((v % 44) + 44) % 44;

  const pixCirclePred = (r) => (px, py) => {
    const dx = px, dy = py / GYS;
    return dx * dx + dy * dy <= r * r;
  };
  const pixCircleBand = (lo, hi, last) => (px, py) => {
    const dx = px, dy = py / GYS, d = Math.sqrt(dx * dx + dy * dy);
    return d >= lo && (last ? d <= hi : d < hi);
  };
  const pixLinePred = (L, w, ca, sa) => (px, py) => {
    const fx = px, fy = py / GYS, u = fx * ca + fy * sa, v = -fx * sa + fy * ca;
    return u >= 0 && u <= L && Math.abs(v) <= w;
  };
  const pixLineBandPred = (L, lo, hi, last, ca, sa) => (px, py) => {
    const fx = px, fy = py / GYS, u = fx * ca + fy * sa;
    return u >= lo * L && (last ? u <= hi * L : u < hi * L);
  };
  const pixConePred = (L, half, ca, sa) => (px, py) => {
    const fx = px, fy = py / GYS, u = fx * ca + fy * sa, v = -fx * sa + fy * ca;
    return u >= 0 && u * u + v * v <= L * L && Math.abs(Math.atan2(v, u)) <= half;
  };
  const pixConeEchoPred = (ca, sa, tanLim, ranges) => (px, py) => {
    const fx = px, fy = py / GYS, u = fx * ca + fy * sa, v = -fx * sa + fy * ca;
    if (u <= 0 || Math.abs(v) > tanLim * u) return false;
    const r2 = u * u + v * v;
    for (let k = 0; k < ranges.length; k += 2) if (r2 >= ranges[k] && r2 <= ranges[k + 1]) return true;
    return false;
  };

  function pixGrid(x0, y0, x1, y1) {
    const i0 = Math.floor(x0 / MARKER_PIX), j0 = Math.floor(y0 / MARKER_PIX);
    const w = Math.max(1, Math.ceil(x1 / MARKER_PIX) - i0);
    const h = Math.max(1, Math.ceil(y1 / MARKER_PIX) - j0);
    return { i0: i0, j0: j0, w: w, h: h, bits: new Uint8ClampedArray(w * h) };
  }
  function pixIndex(g, i, j) {
    const x = i - g.i0, y = j - g.j0;
    if (x < 0 || y < 0 || x >= g.w || y >= g.h) return -1;
    return y * g.w + x;
  }
  function pixBit(g, i, j) {
    const idx = pixIndex(g, i, j);
    return idx < 0 ? 0 : g.bits[idx];
  }
  function pixRaster(g, pred) {
    const out = { i0: g.i0, j0: g.j0, w: g.w, h: g.h, bits: new Uint8ClampedArray(g.bits.length) };
    for (let j = 0; j < g.h; j++) {
      const py = (g.j0 + j) * MARKER_PIX + CELL_HALF;
      for (let i = 0; i < g.w; i++) {
        if (pred((g.i0 + i) * MARKER_PIX + CELL_HALF, py)) out.bits[j * g.w + i] = 1;
      }
    }
    return out;
  }
  function pixBoundary(g) {
    const out = { i0: g.i0, j0: g.j0, w: g.w, h: g.h, bits: new Uint8ClampedArray(g.bits.length) };
    for (let j = 0; j < g.h; j++) {
      const aj = g.j0 + j;
      for (let i = 0; i < g.w; i++) {
        const idx = j * g.w + i;
        if (!g.bits[idx]) continue;
        const ai = g.i0 + i;
        const n = pixBit(g, ai - 1, aj) + pixBit(g, ai + 1, aj) + pixBit(g, ai, aj - 1) + pixBit(g, ai, aj + 1);
        if (n < 4) out.bits[idx] = 1;
      }
    }
    return out;
  }
  function pixMaskAnd(a, b) {
    const out = { i0: a.i0, j0: a.j0, w: a.w, h: a.h, bits: new Uint8ClampedArray(a.bits.length) };
    for (let k = 0; k < a.bits.length; k++) if (a.bits[k] && b.bits[k]) out.bits[k] = 1;
    return out;
  }

  function pixPainter(g) { return { g: g, layers: [], map: new Map() }; }
  function pixLayer(pt, hex, a0, a1) {
    const key = hex + '|' + a0 + '|' + a1;
    let ly = pt.map.get(key);
    if (!ly) {
      ly = { hex: hex, a0: a0, a1: a1, bits: new Uint8ClampedArray(pt.g.bits.length) };
      pt.map.set(key, ly);
      pt.layers.push(ly);
    }
    return ly;
  }
  function pixDot(pt, ly, i, j) {
    const idx = pixIndex(pt.g, i, j);
    if (idx >= 0) ly.bits[idx] = 1;
  }
  function pixMaskLayer(pt, hex, a0, a1, mask) {
    const ly = pixLayer(pt, hex, a0, a1);
    for (let k = 0; k < mask.bits.length; k++) if (mask.bits[k]) ly.bits[k] = 1;
    return ly;
  }
  function pixClipLayers(pt, start, clip) {
    for (let n = start; n < pt.layers.length; n++) {
      const bits = pt.layers[n].bits;
      for (let k = 0; k < bits.length; k++) if (!clip.bits[k]) bits[k] = 0;
    }
  }
  function pixStamp(pt, hex, a0, a1, i, j, motif, sx, sy) {
    const ly = pixLayer(pt, hex, a0 * PIX_SOFT, a1 * PIX_SOFT);
    for (let k = 0; k < motif.length; k++) pixDot(pt, ly, i + motif[k][0] * sx, j + motif[k][1] * sy);
  }
  function pixLineCells(pt, ly, x0, y0, x1, y1) {
    let i = Math.floor(x0 / MARKER_PIX), j = Math.floor(y0 / MARKER_PIX);
    const i1 = Math.floor(x1 / MARKER_PIX), j1 = Math.floor(y1 / MARKER_PIX);
    const di = Math.abs(i1 - i), dj = Math.abs(j1 - j);
    const si = i < i1 ? 1 : -1, sj = j < j1 ? 1 : -1;
    let err = di - dj;
    for (let n = 0; n <= di + dj + 1; n++) {
      pixDot(pt, ly, i, j);
      if (i === i1 && j === j1) break;
      const e2 = err * 2;
      if (e2 > -dj) { err -= dj; i += si; }
      if (e2 < di) { err += di; j += sj; }
    }
  }

  function pixRuns(g, bits) {
    const runs = [];
    for (let j = 0; j < g.h; j++) {
      const py = (g.j0 + j) * MARKER_PIX;
      let start = -1;
      for (let i = 0; i <= g.w; i++) {
        const on = i < g.w && bits[j * g.w + i];
        if (on && start < 0) start = i;
        if (!on && start >= 0) {
          runs.push([(g.i0 + start) * MARKER_PIX, py, (i - start) * MARKER_PIX, MARKER_PIX]);
          start = -1;
        }
      }
    }
    return runs;
  }
  function pixPathOrRuns(g, bits) {
    const runs = pixRuns(g, bits);
    const out = { runs: runs, path: null };
    if (typeof Path2D !== 'undefined' && runs.length) {
      const path = new Path2D();
      for (let k = 0; k < runs.length; k++) path.rect(runs[k][0], runs[k][1], runs[k][2], runs[k][3]);
      out.path = path;
    }
    return out;
  }
  function pixFinishRange(pt, a, b) {
    const out = [];
    for (let n = a; n < b; n++) {
      const src = pt.layers[n];
      const shape = pixPathOrRuns(pt.g, src.bits);
      if (shape.runs.length) {
        shape.hex = src.hex; shape.a0 = src.a0; shape.a1 = src.a1;
        out.push(shape);
      }
    }
    return out;
  }

  const pixGradAt = (stops, t) => {
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    const f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
    return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  };
  const CIRCLE_FILL_STOPS = [[0, .18, .17], [.72, .11, .13], [1, .04, 0]];
  const LINE_FILL_STOPS = [[0, .1, .12], [.7, .17, .17], [1, .05, 0]];
  const CONE_FILL_STOPS = [[0, .09, .1], [.55, .13, .14], [1, .04, 0]];
  const CIRCLE_BANDS = [[0, .36, .18], [.36, .72, .54], [.72, .86, .79], [.86, 1, .93]];
  const LINE_BANDS = [[0, .3, .15], [.3, .55, .425], [.55, .8, .675], [.8, 1, .9]];
  const CONE_BANDS = [[0, .3, .15], [.3, .55, .425], [.55, .8, .675], [.8, 1, .9]];
  const RUNE_PIX = [
    [[0, -1], [0, 0], [0, 1], [1, -1]],
    [[-1, -1], [0, 0], [1, -1], [0, 1]],
    [[-1, -1], [-1, 0], [-1, 1], [0, -1], [1, 0], [1, 1]],
    [[-1, -1], [1, 1], [1, -1], [-1, 1]],
    [[0, -1], [0, 0], [0, 1], [-1, 0], [1, 0]],
    [[-1, -1], [-1, 1], [0, 0], [1, -1], [1, 1]]
  ];

  /* Interior pixel motifs: one small chunky motif per boss fill style. */
  const PIXEL_STAMPS = {
    fracture(pt, st, i, j, sc) { pixStamp(pt, st.color, .3, .56, i, j, [[-1, 0], [0, 0], [0, 1], [1, 1]], sc, sc); },
    embers(pt, st, i, j, sc) {
      pixStamp(pt, st.color, .24, .46, i, j, [[-1, 0], [0, 0]], sc, sc);
      pixStamp(pt, st.hot, .34, .64, i, j, [[1, 0]], 1, 1);
    },
    claw(pt, st, i, j, sc, idx) {
      const hex = idx % 3 === 1 ? st.hot : st.color;
      pixStamp(pt, hex, .32, .58, i, j, [[-1, 0], [0, -1], [1, -1]], sc, sc);
    },
    scales(pt, st, i, j, sc) { pixStamp(pt, st.color, .32, .56, i, j, [[0, -1], [1, 0], [0, 1], [-1, 0]], sc, sc); },
    chains(pt, st, i, j, sc) {
      pixStamp(pt, st.color, .28, .48, i, j, [[-1, 0], [0, 0], [1, 0], [0, 1]], sc, sc);
      pixStamp(pt, st.hot, .2, .38, i, j, [[0, 0]], 1, 1);
    },
    frost(pt, st, i, j, sc, idx) {
      const hex = idx % 2 ? st.hot : st.color;
      pixStamp(pt, hex, .32, .58, i, j, [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]], sc, sc);
    },
    runes(pt, st, i, j, sc, idx) {
      const hex = idx % 3 === 0 ? st.hot : st.color;
      pixStamp(pt, hex, .36, .62, i, j, RUNE_PIX[idx % 6], sc, sc);
    },
    cracks(pt, st, i, j, sc, idx) {
      const hex = idx % 2 ? st.hot : PIX_ORANGE;
      pixStamp(pt, hex, .36, .66, i, j, [[-1, 0], [0, 0], [0, 1], [1, 1], [1, 0]], sc, sc);
    },
    galeward(pt, st, i, j, sc) {
      pixStamp(pt, st.color, .32, .60, i, j, [[-1, 0], [0, 0], [0, -1], [1, -1], [1, 0], [2, 0]], sc, sc);
      pixStamp(pt, st.hot, .28, .54, i, j, [[0, 0], [1, 0]], 1, 1);
    },
    barrow(pt, st, i, j, sc) {
      pixStamp(pt, st.color, .34, .60, i, j, [[-1, 0], [0, 0], [1, -1], [1, 0], [2, -1]], sc, sc);
      pixStamp(pt, st.hot, .28, .52, i, j, [[0, 0]], 1, 1);
    }
  };

  /* Circle-only pixel extras, same motifs as the approved boss styles. */
  const PIX_CIRCLE_EXTRAS = {
    runes(pt, st, r) {
      const ring = pixBoundary(pixRaster(pt.g, pixCirclePred(r * .66)));
      pixMaskLayer(pt, st.color, .32 * PIX_SOFT, .56 * PIX_SOFT, ring);
      const dia = pixBoundary(pixRaster(pt.g, (px, py) => Math.abs(px) + Math.abs(py / GYS) <= r * .66));
      pixMaskLayer(pt, st.hot, .22 * PIX_SOFT, .40 * PIX_SOFT, dia);
    },
    frost(pt, st, r) {
      const ly = pixLayer(pt, st.color, .3 * PIX_SOFT, .54 * PIX_SOFT);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + Math.PI / 12;
        const q = localFromFloor(Math.cos(a) * r * .86, Math.sin(a) * r * .86, 1, 0);
        pixLineCells(pt, ly, 0, 0, q[0], q[1]);
      }
      pixMaskLayer(pt, st.hot, .22 * PIX_SOFT, .42 * PIX_SOFT, pixBoundary(pixRaster(pt.g, pixCirclePred(r * .46))));
    },
    embers(pt, st, r) {
      const ly = pixLayer(pt, st.hot, .28 * PIX_SOFT, .58 * PIX_SOFT);
      for (let i = 0; i < 14; i++) {
        const a = i * 2.399 + .5, rr = r * (.22 + ((i * 37) % 60) / 100);
        const q = localFromFloor(Math.cos(a) * rr, Math.sin(a) * rr, 1, 0);
        const ci = Math.floor(q[0] / MARKER_PIX), cj = Math.floor(q[1] / MARKER_PIX);
        pixDot(pt, ly, ci, cj);
        if (i % 3 === 0) pixDot(pt, ly, ci + 1, cj);
      }
    },
    cracks(pt, st, r) {
      pixMaskLayer(pt, PIX_DARK, .5 * PIX_SOFT, .7 * PIX_SOFT, pixBoundary(pixRaster(pt.g, pixCirclePred(r * .74))));
    },
    galeward(pt, st, r) {
      const ly = pixLayer(pt, st.color, .28 * PIX_SOFT, .52 * PIX_SOFT);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU + Math.PI / 8, ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
        const q1 = localFromFloor(ca * r * .24, sa * r * .24, 1, 0);
        const q2 = localFromFloor(ca * r * .5 + px * r * .07, sa * r * .5 + py * r * .07, 1, 0);
        const q3 = localFromFloor(ca * r * .78 - px * r * .06, sa * r * .78 - py * r * .06, 1, 0);
        const q4 = localFromFloor(ca * r * .9, sa * r * .9, 1, 0);
        pixLineCells(pt, ly, q1[0], q1[1], q2[0], q2[1]);
        pixLineCells(pt, ly, q2[0], q2[1], q3[0], q3[1]);
        pixLineCells(pt, ly, q3[0], q3[1], q4[0], q4[1]);
      }
      pixMaskLayer(pt, st.hot, .22 * PIX_SOFT, .42 * PIX_SOFT, pixBoundary(pixRaster(pt.g, pixCirclePred(r * .2))));
    },
    barrow(pt, st, r) {
      const ly = pixLayer(pt, st.color, .32 * PIX_SOFT, .56 * PIX_SOFT);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + .3, ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
        const q0 = localFromFloor(Math.cos(a - .35) * r * .14, Math.sin(a - .35) * r * .14, 1, 0);
        const q1 = localFromFloor(ca * r * .44 + px * r * .16, sa * r * .44 + py * r * .16, 1, 0);
        const q2 = localFromFloor(ca * r * .78, sa * r * .78, 1, 0);
        const b1 = localFromFloor(ca * r * .4, sa * r * .4, 1, 0);
        const b2 = localFromFloor(ca * r * .56 - px * r * .16, sa * r * .56 - py * r * .16, 1, 0);
        pixLineCells(pt, ly, q0[0], q0[1], q1[0], q1[1]);
        pixLineCells(pt, ly, q1[0], q1[1], q2[0], q2[1]);
        pixLineCells(pt, ly, b1[0], b1[1], b2[0], b2[1]);
      }
      const ly2 = pixLayer(pt, st.hot, .26 * PIX_SOFT, .48 * PIX_SOFT);
      pixDot(pt, ly2, 0, 0); pixDot(pt, ly2, -1, -1);
    }
  };

  /* Rim tick pixel motifs (radial cells dr, tangential cells dt, tone). */
  const TICK_STYLES = {
    bars: { paint: [[0, .75, .75]], cells: [[0, 0, 0], [1, 0, 0], [2, 0, 0]] },
    bone: { paint: [[0, .84, .84], [1, .75, .75]], cells: [[0, -1, 0], [0, 0, 0], [0, 1, 0], [1, -1, 0], [1, 1, 0], [2, 0, 1], [3, 0, 0]] },
    flame: { paint: [[0, .58, .83], [1, .58, .83]], cells: [[0, 0, 0], [1, -1, 0], [1, 0, 1], [1, 1, 0], [2, 0, 0], [3, 0, 1]] },
    claw: { paint: [[0, .82, .82], [1, .82, .82]], cells: [[1, -1, 0], [2, -1, 1], [1, 0, 0], [2, 0, 0], [1, 1, 0], [2, 1, 1]] },
    scale: { paint: [[0, .62, .87], [1, .6, .6]], cells: [[0, -1, 0], [1, -1, 0], [2, 0, 1], [1, 1, 0], [0, 1, 0], [1, 0, 1]] },
    chain: { paint: [[0, .82, .82], [1, .55, .8]], cells: [[0, -1, 0], [0, 0, 0], [1, 0, 1], [1, 1, 0], [2, 0, 0], [2, 1, 0]] },
    frost: { paint: [[0, .74, .98], [1, .88, .88]], cells: [[0, -1, 0], [0, 0, 1], [1, 0, 0], [2, -1, 1], [2, 0, 0], [2, 1, 0]] },
    rune: { paint: [[0, .9, .9], [1, .9, .9]], cells: [[0, -1, 0], [1, 0, 1], [2, -1, 0], [2, 0, 0], [2, 1, 0], [1, 0, 0]] },
    rivets: { paint: [[0, .82, .82], [1, .78, 1.0], [2, .8, .8]], cells: [[0, 0, 2], [0, 1, 2], [1, 0, 2], [1, 1, 2], [0, -1, 0], [1, -1, 0], [0, 2, 0], [1, 2, 0], [2, 0, 0], [2, 1, 0], [1, 0, 1], [1, 1, 1]] },
    bolt: { paint: [[0, .84, .98], [1, .7, .95]], cells: [[0, 0, 0], [1, 0, 0], [1, -1, 0], [2, -1, 1], [2, 0, 1], [3, 0, 0]] },
    root: { paint: [[0, .84, .98], [1, .74, .96]], cells: [[0, 0, 0], [0, 1, 1], [1, 0, 0], [2, 0, 0], [2, -1, 0], [3, -1, 0]] }
  };
  const TICK_COUNTS = { bars: 12, bone: 16, flame: 14, claw: 8, scale: 20, chain: 14, frost: 24, rune: 12, rivets: 16, bolt: 16, root: 14 };

  function pixTickHex(code, st) {
    if (code === 0) return st.color;
    if (code === 1) return st.hot;
    return PIX_METAL;
  }
  function pixTickFrame(x, y, angOut, ca, sa, out) {
    const rx = x * ca - y * sa, ry = (x * sa + y * ca) * GYS;
    const ox = Math.cos(angOut), oy = Math.sin(angOut);
    const vx = ox * ca - oy * sa, vy = (ox * sa + oy * ca) * GYS;
    const oct = Math.round(Math.atan2(vy, vx) / (Math.PI / 4)) * (Math.PI / 4);
    const ux = Math.cos(oct), uy = Math.sin(oct);
    const f = out || [0, 0, 0, 0, 0, 0];
    f[0] = Math.floor(rx / MARKER_PIX); f[1] = Math.floor(ry / MARKER_PIX);
    f[2] = ux; f[3] = uy; f[4] = -uy; f[5] = ux;
    return f;
  }
  const TICK_FRAME_SCRATCH = [0, 0, 0, 0, 0, 0];
  function pixTick(pt, st, x, y, angOut, ca, sa, softK) {
    const spec = TICK_STYLES[st.tick] || TICK_STYLES.bars;
    const f = pixTickFrame(x, y, angOut, ca, sa);
    for (let n = 0; n < spec.cells.length; n++) {
      const c = spec.cells[n], pp = spec.paint[c[2]];
      if (!pp) continue;
      const ly = pixLayer(pt, pixTickHex(pp[0], st), pp[1] * softK, pp[2] * softK);
      pixDot(pt, ly, f[0] + Math.round(c[0] * f[2] + c[1] * f[4]), f[1] + Math.round(c[0] * f[3] + c[1] * f[5]));
    }
  }
  function drawPixelTick(c, st, x, y, angOut, p, base, softK) {
    const spec = TICK_STYLES[st.tick] || TICK_STYLES.bars;
    const f = pixTickFrame(x, y, angOut, 1, 0, TICK_FRAME_SCRATCH);
    for (let n = 0; n < spec.cells.length; n++) {
      const cell = spec.cells[n], pp = spec.paint[cell[2]];
      if (!pp) continue;
      c.fillStyle = pixTickHex(pp[0], st);
      c.globalAlpha = base * (pp[1] + (pp[2] - pp[1]) * p) * softK;
      const di = Math.round(cell[0] * f[2] + cell[1] * f[4]), dj = Math.round(cell[0] * f[3] + cell[1] * f[5]);
      c.fillRect((f[0] + di) * MARKER_PIX, (f[1] + dj) * MARKER_PIX, MARKER_PIX, MARKER_PIX);
    }
  }

  function pixCircleFill(pt, st, r, disk) {
    for (let k = 0; k < CIRCLE_BANDS.length; k++) {
      const b = CIRCLE_BANDS[k], a = pixGradAt(CIRCLE_FILL_STOPS, b[2]);
      const band = pixRaster(pt.g, pixCircleBand(r * b[0], r * b[1], k === CIRCLE_BANDS.length - 1));
      pixMaskLayer(pt, st.color, a[0] * PIX_SOFT, a[1] * PIX_SOFT, pixMaskAnd(disk, band));
    }
  }
  function pixLineFill(pt, st, L, ca, sa, shape) {
    for (let k = 0; k < LINE_BANDS.length; k++) {
      const b = LINE_BANDS[k], a = pixGradAt(LINE_FILL_STOPS, b[2]);
      const band = pixRaster(pt.g, pixLineBandPred(L, b[0], b[1], k === LINE_BANDS.length - 1, ca, sa));
      pixMaskLayer(pt, st.color, a[0] * PIX_SOFT, a[1] * PIX_SOFT, pixMaskAnd(shape, band));
    }
  }
  function pixConeFill(pt, st, len, shape) {
    for (let k = 0; k < CONE_BANDS.length; k++) {
      const b = CONE_BANDS[k], a = pixGradAt(CONE_FILL_STOPS, b[2]);
      const band = pixRaster(pt.g, pixCircleBand(len * b[0], len * b[1], k === CONE_BANDS.length - 1));
      pixMaskLayer(pt, st.color, a[0] * PIX_SOFT, a[1] * PIX_SOFT, pixMaskAnd(shape, band));
    }
  }

  function pixCircleTexture(pt, st, r, disk) {
    const stamp = PIXEL_STAMPS[st.fill];
    if (!stamp) return;
    const start = pt.layers.length;
    const sc = clamp(Math.round(r / 45), 1, 4);
    const rings = st.fill === 'scales' ? 4 : 3, per = st.fill === 'scales' ? 12 : 8;
    for (let ri = 1; ri <= rings; ri++) {
      const rr = r * (ri / (rings + .25)) * .92;
      for (let i = 0; i < per; i++) {
        const ang = i / per * TAU + ri * .4;
        const q = localFromFloor(Math.cos(ang) * rr, Math.sin(ang) * rr, 1, 0);
        stamp(pt, st, Math.floor(q[0] / MARKER_PIX), Math.floor(q[1] / MARKER_PIX), sc, i + ri * 5);
      }
    }
    const extra = PIX_CIRCLE_EXTRAS[st.fill];
    if (extra) extra(pt, st, r);
    pixClipLayers(pt, start, disk);
  }
  function pixLineTexture(pt, st, L, W, ca, sa, shape) {
    const stamp = PIXEL_STAMPS[st.fill];
    if (!stamp) return;
    const start = pt.layers.length, hw = (W || 80) * .5;
    const rows = hw > 46 ? 3 : 2, cols = Math.max(2, Math.floor(L / 74));
    const sc = clamp(Math.round(L / cols / 36), 1, 3);
    for (let ri = 0; ri < rows; ri++) {
      const y = hw * ((rows === 2 ? .52 : .66) * ((ri / (rows - 1)) * 2 - 1));
      for (let i = 0; i < cols; i++) {
        const q = localFromFloor(L * ((i + .5) / cols), y, ca, sa);
        stamp(pt, st, Math.floor(q[0] / MARKER_PIX), Math.floor(q[1] / MARKER_PIX), sc, i + ri * 7);
      }
    }
    pixClipLayers(pt, start, shape);
  }
  function pixConeTexture(pt, st, L, half, ca, sa, shape) {
    const stamp = PIXEL_STAMPS[st.fill];
    if (!stamp) return;
    const start = pt.layers.length, cols = Math.max(2, Math.floor(L / 78));
    const sc = clamp(Math.round(L / cols / 36), 1, 3);
    for (let ri = 1; ri <= 3; ri++) {
      const rr = L * (ri / 3.45) * .9, n = Math.max(2, Math.round(cols * ri / 3));
      for (let i = 0; i < n; i++) {
        const v = i / (n - 1) * 2 - 1, aa = v * half * .8;
        const q = localFromFloor(Math.cos(aa) * rr, Math.sin(aa) * rr, ca, sa);
        stamp(pt, st, Math.floor(q[0] / MARKER_PIX), Math.floor(q[1] / MARKER_PIX), sc, i + ri * 5);
      }
    }
    pixClipLayers(pt, start, shape);
  }

  function pixCircleRim(pt, st, r) {
    const N = TICK_COUNTS[st.tick] || 12;
    const off = st.tick === 'bars' ? 10 : 6;
    const base = st.tick === 'rune' ? 0 : .2;
    for (let i = 0; i < N; i++) {
      const ang = i / N * TAU + base;
      pixTick(pt, st, Math.cos(ang) * (r + off), Math.sin(ang) * (r + off), ang, 1, 0, PIX_SOFT);
    }
  }
  function pixLineRim(pt, st, L, W, ca, sa) {
    const hw = (W || 80) * .5, nT = Math.max(2, Math.floor(L / 54));
    for (let i = 0; i < nT; i++) {
      const d = (i + .6) / nT * L;
      pixTick(pt, st, d, -hw, -Math.PI / 2, ca, sa, PIX_SOFT);
      pixTick(pt, st, d, hw, Math.PI / 2, ca, sa, PIX_SOFT);
    }
  }
  function pixConeRim(pt, st, len, half, ca, sa) {
    const nE = Math.max(2, Math.floor(len / 56));
    for (let i = 0; i < nE; i++) {
      const d = (i + .6) / nE * len;
      for (const sgn of [-1, 1]) {
        const ea = half * sgn;
        pixTick(pt, st, Math.cos(ea) * d, Math.sin(ea) * d, ea + sgn * Math.PI / 2, ca, sa, PIX_SOFT);
      }
    }
    const nA = Math.max(3, Math.round(len * (half * 2) / 80));
    for (let i = 0; i < nA; i++) {
      const ang = -half + (i + .5) / nA * (half * 2);
      pixTick(pt, st, Math.cos(ang) * (len + 4), Math.sin(ang) * (len + 4), ang, ca, sa, PIX_SOFT);
    }
  }
  function pixLineExtras(pt, st, L, ca, sa) {
    const ly = pixLayer(pt, st.color, .62 * PIX_SOFT, .62 * PIX_SOFT);
    const n = Math.floor(L / 120);
    for (let i = 1; i <= n; i++) {
      const x = i * 120;
      const a = localFromFloor(x - 12, -22, ca, sa), b = localFromFloor(x + 8, 0, ca, sa), c = localFromFloor(x - 12, 22, ca, sa);
      pixLineCells(pt, ly, a[0], a[1], b[0], b[1]);
      pixLineCells(pt, ly, c[0], c[1], b[0], b[1]);
    }
  }
  function pixCornersBounds(corners, ca, sa) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < corners.length; i++) {
      const q = localFromFloor(corners[i][0], corners[i][1], ca, sa);
      x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]);
      y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
    }
    return [x0 - 6, x1 + 6, y0 - 6, y1 + 6];
  }

  function pixBuildCircle(st, r) {
    const R = r + 26;
    const g = pixGrid(-R, -R * GYS - 14, R, R * GYS + 14);
    const pt = pixPainter(g);
    const disk = pixRaster(g, pixCirclePred(r));
    pixCircleFill(pt, st, r, disk);
    pixCircleTexture(pt, st, r, disk);
    pixMaskLayer(pt, st.color, .62 * PIX_SOFT, .96 * PIX_SOFT, pixBoundary(disk));
    pixMaskLayer(pt, st.hot, .42 * PIX_SOFT, .74 * PIX_SOFT, pixBoundary(pixRaster(g, pixCirclePred(r + 6))));
    const split = pt.layers.length;
    pixCircleRim(pt, st, r);
    return { kind: 'circle', pre: pixFinishRange(pt, 0, split), post: pixFinishRange(pt, split, pt.layers.length) };
  }
  function pixBuildLine(st, L, W, ang) {
    const ca = Math.cos(ang), sa = Math.sin(ang), hw = (W || 80) * .5, pad = 26;
    const corners = [[-pad, -hw - pad], [L + pad, -hw - pad], [L + pad, hw + pad], [-pad, hw + pad]];
    const b = pixCornersBounds(corners, ca, sa);
    const g = pixGrid(b[0], b[2], b[1], b[3]);
    const pt = pixPainter(g);
    const shape = pixRaster(g, pixLinePred(L, hw, ca, sa));
    pixLineFill(pt, st, L, ca, sa, shape);
    pixLineTexture(pt, st, L, W, ca, sa, shape);
    pixMaskLayer(pt, st.color, .72 * PIX_SOFT, .97 * PIX_SOFT, pixBoundary(shape));
    const split = pt.layers.length;
    pixLineExtras(pt, st, L, ca, sa);
    pixLineRim(pt, st, L, W, ca, sa);
    return { kind: 'line', pre: pixFinishRange(pt, 0, split), post: pixFinishRange(pt, split, pt.layers.length), len: L, hw: hw, ca: ca, sa: sa, ang: ang };
  }
  function pixBuildCone(st, len, half, dir) {
    const ca = Math.cos(dir), sa = Math.sin(dir), R = len + 26;
    const g = pixGrid(-R, -R * GYS - 14, R, R * GYS + 14);
    const pt = pixPainter(g);
    const shape = pixRaster(g, pixConePred(len, half, ca, sa));
    pixConeFill(pt, st, len, shape);
    pixConeTexture(pt, st, len, half, ca, sa, shape);
    pixMaskLayer(pt, st.color, .62 * PIX_SOFT, .94 * PIX_SOFT, pixBoundary(shape));
    const split = pt.layers.length;
    pixConeRim(pt, st, len, half, ca, sa);
    return { kind: 'cone', pre: pixFinishRange(pt, 0, split), post: pixFinishRange(pt, split, pt.layers.length), len: len, half: half, dir: dir, ca: ca, sa: sa, hot: st.hot };
  }

  function cachedPixelTemplate(key, build) {
    let tpl = markerLayerCache.get(key);
    if (tpl !== undefined) return tpl;
    tpl = build();
    if (markerLayerCache.size >= MARKER_CACHE_MAX) markerLayerCache.delete(markerLayerCache.keys().next().value);
    markerLayerCache.set(key, tpl);
    return tpl;
  }
  function cachedAnim(key, build) {
    let v = markerAnimCache.get(key);
    if (v !== undefined) return v;
    v = build();
    if (markerAnimCache.size >= MARKER_ANIM_MAX) markerAnimCache.delete(markerAnimCache.keys().next().value);
    markerAnimCache.set(key, v);
    return v;
  }
  function cachedRim(key, build) {
    let v = markerRimCache.get(key);
    if (v !== undefined) return v;
    v = build();
    if (markerRimCache.size >= MARKER_RIM_MAX) markerRimCache.delete(markerRimCache.keys().next().value);
    markerRimCache.set(key, v);
    return v;
  }
  /* Small fixed-slot memos keep the common per-frame case free of new
     cache-key strings and map lookups; the maps still cap all distinct
     shapes. Slots are preallocated and overwritten in place. */
  const MEMO_SLOTS = 8;
  function memoNew() { return { next: 0, keys: new Array(MEMO_SLOTS * 5), vals: new Array(MEMO_SLOTS) }; }
  function memoFind(m, k0, k1, k2, k3, k4) {
    for (let i = 0; i < MEMO_SLOTS; i++) {
      const j = i * 5;
      if (m.keys[j] === k0 && m.keys[j + 1] === k1 && m.keys[j + 2] === k2 && m.keys[j + 3] === k3 && m.keys[j + 4] === k4) return m.vals[i];
    }
    return null;
  }
  function memoStore(m, k0, k1, k2, k3, k4, v) {
    const i = m.next;
    m.next = (i + 1) % MEMO_SLOTS;
    const j = i * 5;
    m.keys[j] = k0; m.keys[j + 1] = k1; m.keys[j + 2] = k2; m.keys[j + 3] = k3; m.keys[j + 4] = k4;
    m.vals[i] = v;
  }
  const circleMemo = memoNew(), lineMemo = memoNew(), coneMemo = memoNew(), timerMemo = memoNew(), coneDynMemo = memoNew();
  const rimCircleMemo = memoNew(), rimLineMemo = memoNew(), rimConeMemo = memoNew();
  function circleTemplate(st, r) {
    const hit = memoFind(circleMemo, st, r, 0, 0, 0);
    if (hit) return hit;
    const tpl = cachedPixelTemplate('mc|' + st.fill + '|' + st.tick + '|' + st.color + '|' + st.hot + '|' + r, () => pixBuildCircle(st, r));
    memoStore(circleMemo, st, r, 0, 0, 0, tpl);
    return tpl;
  }
  function lineTemplate(st, L, W, ang) {
    const hit = memoFind(lineMemo, st, L, W, ang, 0);
    if (hit) return hit;
    const tpl = cachedPixelTemplate('ml|' + st.fill + '|' + st.tick + '|' + st.color + '|' + st.hot + '|' + L + '|' + W + '|' + ang, () => pixBuildLine(st, L, W, ang));
    memoStore(lineMemo, st, L, W, ang, 0, tpl);
    return tpl;
  }
  function coneTemplate(st, L, half, dir) {
    const hit = memoFind(coneMemo, st, L, half, dir, 0);
    if (hit) return hit;
    const tpl = cachedPixelTemplate('mn|' + st.fill + '|' + st.tick + '|' + st.color + '|' + st.hot + '|' + L + '|' + half + '|' + dir, () => pixBuildCone(st, L, half, dir));
    memoStore(coneMemo, st, L, half, dir, 0, tpl);
    return tpl;
  }

  function pixBegin(c, x, y) {
    const qx = Math.round(x * 10) / 10, qy = Math.round(y * 10) / 10;
    const ox = Math.round(qx / MARKER_PIX) * MARKER_PIX, oy = Math.round(qy / MARKER_PIX) * MARKER_PIX;
    c.save();
    c.imageSmoothingEnabled = false;
    const m = c.getTransform ? c.getTransform() : null;
    if (m && typeof m.a === 'number' && typeof m.d === 'number' && typeof m.e === 'number') {
      c.setTransform(m.a, 0, 0, m.d, Math.round(m.e) + ox, Math.round(m.f) + oy);
    } else {
      c.translate(ox, oy);
    }
  }
  function drawPixelShape(c, shape) {
    if (shape.path) { c.fill(shape.path); return; }
    const runs = shape.runs;
    for (let k = 0; k < runs.length; k++) c.fillRect(runs[k][0], runs[k][1], runs[k][2], runs[k][3]);
  }
  function drawPixelLayers(c, layers, p, base) {
    if (!layers) return;
    for (let i = 0; i < layers.length; i++) {
      const ly = layers[i];
      const a = ly.a0 + (ly.a1 - ly.a0) * p;
      if (a <= 0) continue;
      c.globalAlpha = base * a;
      c.fillStyle = ly.hex;
      drawPixelShape(c, ly);
    }
  }

  function pixBuildTimerPath(rrq) {
    const R = rrq + 6;
    const g = pixGrid(-R, -R * GYS - 8, R, R * GYS + 8);
    const ring = pixBoundary(pixRaster(g, pixCirclePred(rrq)));
    const dashes = Math.max(8, Math.round(TAU * rrq / 38));
    const out = new Uint8ClampedArray(ring.bits.length);
    for (let j = 0; j < g.h; j++) {
      for (let i = 0; i < g.w; i++) {
        const idx = j * g.w + i;
        if (!ring.bits[idx]) continue;
        const px = (g.i0 + i) * MARKER_PIX + CELL_HALF, py = (g.j0 + j) * MARKER_PIX + CELL_HALF;
        const ang = Math.atan2(py / GYS, px);
        const u = (ang + Math.PI) / TAU * dashes;
        if (u - Math.floor(u) < .58) out[idx] = 1;
      }
    }
    return pixPathOrRuns(g, out);
  }
  function drawPixelTimer(c, tg, st, p, base) {
    const steps = 24, ps = Math.round(clamp(p, 0, 1) * steps);
    const rr = Math.max(3, tg.r * (1 - (ps / steps) * .9));
    const rrq = Math.max(3, Math.round(rr / MARKER_PIX) * MARKER_PIX);
    let layer = memoFind(timerMemo, rrq, 0, 0, 0, 0);
    if (!layer) {
      layer = cachedAnim('tr|' + rrq, () => pixBuildTimerPath(rrq));
      memoStore(timerMemo, rrq, 0, 0, 0, 0, layer);
    }
    c.fillStyle = st.hot;
    c.globalAlpha = base * .78 * PIX_SOFT;
    drawPixelShape(c, layer);
  }

  function pixBuildConeDynamics(tpl, pb) {
    const len = tpl.len, half = tpl.half, R = len + 26;
    const g = pixGrid(-R, -R * GYS - 14, R, R * GYS + 14);
    const pt = pixPainter(g);
    const ranges = [];
    for (let i = 0; i < 4; i++) {
      const rr = len * (.35 + i * .17) * (1 - .35 * pb * (1 - i * .12));
      ranges.push((rr - 2.0) * (rr - 2.0), (rr + 2.0) * (rr + 2.0));
    }
    const echo = pixRaster(g, pixConeEchoPred(tpl.ca, tpl.sa, Math.tan(half * .86), ranges));
    pixMaskLayer(pt, tpl.hot, .12 * PIX_SOFT, .28 * PIX_SOFT, echo);
    const rw = len * (.9 + .1 * pb);
    const wall = pixRaster(g, pixConeEchoPred(tpl.ca, tpl.sa, Math.tan(half), [(rw - 2.0) * (rw - 2.0), (rw + 2.0) * (rw + 2.0)]));
    pixMaskLayer(pt, tpl.hot, .4 * PIX_SOFT, .8 * PIX_SOFT, wall);
    return pixFinishRange(pt, 0, pt.layers.length);
  }
  function drawPixelLane(c, tpl, tg, st, p, base) {
    c.fillStyle = st.hot;
    c.globalAlpha = base * (.42 + .35 * p) * PIX_SOFT;
    const tq = Math.round((tg.t || 0) * 100) / 100;
    let last = null;
    for (let u = 0; u < tpl.len; u += 1.5) {
      if (wrap44(u - tq * 170) >= 26) continue;
      const ci = Math.floor(u * tpl.ca / MARKER_PIX), cj = Math.floor(u * tpl.sa * GYS / MARKER_PIX);
      const key = ci * 8192 + cj;
      if (key === last) continue;
      last = key;
      c.fillRect(ci * MARKER_PIX, cj * MARKER_PIX, MARKER_PIX, MARKER_PIX);
    }
  }

  function drawTelegraphCircle(c, tg, st, p, col, hot) {
    const tpl = circleTemplate(st, tg.r);
    const base = typeof c.globalAlpha === 'number' ? c.globalAlpha : 1;
    pixBegin(c, tg.x, tg.y);
    drawPixelLayers(c, tpl.pre, p, base);
    drawPixelTimer(c, tg, st, p, base);
    drawPixelLayers(c, tpl.post, p, base);
    c.restore();
  }
  function drawTelegraphLine(c, tg, st, p, col, hot) {
    const ang = Math.round(Math.atan2(tg.dir.y, tg.dir.x) * 100) / 100;
    const W = tg.width || 80, L = Math.round(tg.length), tpl = lineTemplate(st, L, W, ang);
    const base = typeof c.globalAlpha === 'number' ? c.globalAlpha : 1;
    pixBegin(c, tg.x, tg.y);
    drawPixelLayers(c, tpl.pre, p, base);
    drawPixelLane(c, tpl, tg, st, p, base);
    drawPixelLayers(c, tpl.post, p, base);
    c.restore();
  }
  function coneDynamics(tpl, dir, len, half, ps) {
    const hit = memoFind(coneDynMemo, tpl, dir, len, half, ps);
    if (hit) return hit;
    const layers = cachedAnim('ce|' + tpl.hot + '|' + dir + '|' + len + '|' + half + '|' + ps, () => pixBuildConeDynamics(tpl, ps / 16));
    memoStore(coneDynMemo, tpl, dir, len, half, ps, layers);
    return layers;
  }
  function drawTelegraphCone(c, tg, st, p, col, hot) {
    const dir = Math.round(tg.dir * 100) / 100, len = Math.round(tg.length), half = Math.round(tg.half * 100) / 100;
    const tpl = coneTemplate(st, len, half, dir);
    const base = typeof c.globalAlpha === 'number' ? c.globalAlpha : 1;
    pixBegin(c, tg.x, tg.y);
    drawPixelLayers(c, tpl.pre, p, base);
    const ps = Math.round(clamp(p, 0, 1) * 16);
    const dyn = coneDynamics(tpl, dir, len, half, ps);
    drawPixelLayers(c, dyn, p, base);
    drawPixelLayers(c, tpl.post, p, base);
    c.restore();
  }
  const TELEGRAPH_PIX = { circle: drawTelegraphCircle, line: drawTelegraphLine, cone: drawTelegraphCone };

  function drawTelegraph(c, tg) {
    const p = clamp(Math.round((tg.t || 0) * 100) / 100 / tg.delay, 0, 1);
    const st = markerStyle(tg.style);
    const col = st.color, hot = st.hot;
    // pixel-art rune ring under the pixel tell when the FX sheet is loaded
    if (IB.BossFx && IB.BossFx.drawTelegraphUnder) IB.BossFx.drawTelegraphUnder(c, tg);
    const draw = TELEGRAPH_PIX[tg.shape];
    if (draw) draw(c, tg, st, p, col, hot);
    // pixel-art preview of the incoming hit (falls back to the plain tell)
    if (IB.BossFx && IB.BossFx.drawTelegraphOver) IB.BossFx.drawTelegraphOver(c, tg);
  }

  /* Outline-only pixel pass drawn again above the fighters, so the danger
     edge stays readable when a body, a foe or blood covers the fill. */
  function pixBuildRimShape(st, g, shape) {
    const pt = pixPainter(g);
    pixMaskLayer(pt, st.color, .9 * PIX_SOFT, .9 * PIX_SOFT, pixBoundary(shape));
    return pixFinishRange(pt, 0, pt.layers.length);
  }
  function pixBuildRimCircle(st, r) {
    const R = r + 14;
    const g = pixGrid(-R, -R * GYS - 10, R, R * GYS + 10);
    const pt = pixPainter(g);
    pixMaskLayer(pt, st.color, .9 * PIX_SOFT, .9 * PIX_SOFT, pixBoundary(pixRaster(g, pixCirclePred(r))));
    pixMaskLayer(pt, st.hot, .5 * PIX_SOFT, .85 * PIX_SOFT, pixBoundary(pixRaster(g, pixCirclePred(r + 5))));
    return pixFinishRange(pt, 0, pt.layers.length);
  }
  function pixBuildRimLine(st, L, W, ang) {
    const ca = Math.cos(ang), sa = Math.sin(ang), hw = (W || 80) * .5, pad = 18;
    const b = pixCornersBounds([[-pad, -hw - pad], [L + pad, -hw - pad], [L + pad, hw + pad], [-pad, hw + pad]], ca, sa);
    const g = pixGrid(b[0], b[2], b[1], b[3]);
    return pixBuildRimShape(st, g, pixRaster(g, pixLinePred(L, hw, ca, sa)));
  }
  function pixBuildRimCone(st, L, half, dir) {
    const ca = Math.cos(dir), sa = Math.sin(dir), R = L + 16;
    const g = pixGrid(-R, -R * GYS - 10, R, R * GYS + 10);
    return pixBuildRimShape(st, g, pixRaster(g, pixConePred(L, half, ca, sa)));
  }
  function rimCircleLayers(st, r) {
    const hit = memoFind(rimCircleMemo, st, r, 0, 0, 0);
    if (hit) return hit;
    const layers = cachedRim('rc|' + st.color + '|' + st.hot + '|' + r, () => pixBuildRimCircle(st, r));
    memoStore(rimCircleMemo, st, r, 0, 0, 0, layers);
    return layers;
  }
  function rimLineLayers(st, tg) {
    const L = Math.round(tg.length), W = tg.width || 80, ang = Math.round(Math.atan2(tg.dir.y, tg.dir.x) * 100) / 100;
    const hit = memoFind(rimLineMemo, st, L, W, ang, 0);
    if (hit) return hit;
    const layers = cachedRim('rl|' + st.color + '|' + st.hot + '|' + L + '|' + W + '|' + ang, () => pixBuildRimLine(st, L, W, ang));
    memoStore(rimLineMemo, st, L, W, ang, 0, layers);
    return layers;
  }
  function rimConeLayers(st, tg) {
    const dir = Math.round(tg.dir * 100) / 100, L = Math.round(tg.length), half = Math.round(tg.half * 100) / 100;
    const hit = memoFind(rimConeMemo, st, L, half, dir, 0);
    if (hit) return hit;
    const layers = cachedRim('rn|' + st.color + '|' + st.hot + '|' + L + '|' + half + '|' + dir, () => pixBuildRimCone(st, L, half, dir));
    memoStore(rimConeMemo, st, L, half, dir, 0, layers);
    return layers;
  }
  function drawMarkerRim(c, tg) {
    const st = markerStyle(tg.style);
    const p = clamp(Math.round((tg.t || 0) * 100) / 100 / tg.delay, 0, 1);
    let layers = null;
    if (tg.shape === 'circle') layers = rimCircleLayers(st, tg.r);
    else if (tg.shape === 'line') layers = rimLineLayers(st, tg);
    else if (tg.shape === 'cone') layers = rimConeLayers(st, tg);
    if (!layers) return;
    c.save();
    pixBegin(c, tg.x, tg.y);
    drawPixelLayers(c, layers, p, MARKER_RIM_ALPHA);
    c.restore();
  }
  /* Allocation-free pixel annulus: each 3 px row is filled as stepped
     horizontal cell spans. Expanding rings redraw every frame without
     building grids, arrays or Path2D objects. Radius uses the wire's 0.1 px
     precision so host and guest clients choose the same cells. */
  function pixAnnulusRow(c, j, ro, ri) {
    const dy = (j * MARKER_PIX + CELL_HALF) / GYS;
    const oo = ro * ro - dy * dy;
    if (oo < 0) return;
    const wo = Math.sqrt(oo);
    const outLo = Math.ceil((-wo - CELL_HALF) / MARKER_PIX), outHi = Math.floor((wo - CELL_HALF) / MARKER_PIX);
    if (outLo > outHi) return;
    const ii = ri * ri - dy * dy;
    if (ii <= 0) {
      c.fillRect(outLo * MARKER_PIX, j * MARKER_PIX, (outHi - outLo + 1) * MARKER_PIX, MARKER_PIX);
      return;
    }
    const wi = Math.sqrt(ii);
    const inLo = Math.ceil((-wi - CELL_HALF) / MARKER_PIX), inHi = Math.floor((wi - CELL_HALF) / MARKER_PIX);
    const leftHi = Math.min(outHi, inLo - 1);
    if (leftHi >= outLo) c.fillRect(outLo * MARKER_PIX, j * MARKER_PIX, (leftHi - outLo + 1) * MARKER_PIX, MARKER_PIX);
    const rightLo = Math.max(outLo, inHi + 1);
    if (rightLo <= outHi) c.fillRect(rightLo * MARKER_PIX, j * MARKER_PIX, (outHi - rightLo + 1) * MARKER_PIX, MARKER_PIX);
  }
  function pixAnnulus(c, r, width, hex, alpha) {
    if (!(r > 0) || !(width > 0) || !(alpha > 0)) return;
    const rq = Math.round(r * 10) / 10, wq = Math.round(width * 100) / 100;
    const ro = rq + wq * .5, ri = Math.max(0, rq - wq * .5);
    c.fillStyle = hex;
    c.globalAlpha = alpha;
    const j0 = Math.ceil((-ro * GYS - CELL_HALF) / MARKER_PIX), j1 = Math.floor((ro * GYS - CELL_HALF) / MARKER_PIX);
    for (let j = j0; j <= j1; j++) pixAnnulusRow(c, j, ro, ri);
  }
  function pixelRingBand(c, x, y, radius, width, hex, alpha, blend) {
    if (!(radius > 0) || !(width > 0) || !(alpha > 0)) return;
    const base = typeof c.globalAlpha === 'number' ? c.globalAlpha : 1;
    pixBegin(c, Math.round(x), Math.round(y));
    c.globalCompositeOperation = blend || 'source-over';
    pixAnnulus(c, radius, width, hex, base * alpha);
    c.restore();
  }
  /* Row-span pixel helpers for the player's floor rings and aim wedge.
     One shared allocation-free run merger draws every stepped cell row; the
     shape predicates receive the cell centre in screen pixels. */
  function pixRowRuns(c, j, i0, i1, pred, a, b, d, e, f, g) {
    let start = -1;
    for (let i = i0; i <= i1 + 1; i++) {
      const on = i <= i1 && pred(i * MARKER_PIX + CELL_HALF, j * MARKER_PIX + CELL_HALF, a, b, d, e, f, g);
      if (on && start < 0) start = i;
      if (!on && start >= 0) {
        c.fillRect(start * MARKER_PIX, j * MARKER_PIX, (i - start) * MARKER_PIX, MARKER_PIX);
        start = -1;
      }
    }
  }
  function pixArcOn(px, py, ri2, ro2, aim, half) {
    const dx = px, dy = py / GYS;
    const d2 = dx * dx + dy * dy;
    if (d2 < ri2 || d2 > ro2) return false;
    let da = Math.atan2(dy, dx) - aim;
    da -= Math.round(da / TAU) * TAU;
    return da >= -half && da <= half;
  }
  function pixArcBand(c, R, width, aim, half, hex, alpha) {
    if (!(R > 0) || !(width > 0) || !(alpha > 0)) return;
    const ro = R + width * .5, ri = Math.max(0, R - width * .5);
    c.fillStyle = hex; c.globalAlpha = alpha;
    const j0 = Math.ceil((-ro * GYS - CELL_HALF) / MARKER_PIX), j1 = Math.floor((ro * GYS - CELL_HALF) / MARKER_PIX);
    const i0 = Math.ceil((-ro - CELL_HALF) / MARKER_PIX), i1 = Math.floor((ro - CELL_HALF) / MARKER_PIX);
    for (let j = j0; j <= j1; j++) pixRowRuns(c, j, i0, i1, pixArcOn, ri * ri, ro * ro, aim, half, 0, 0);
  }
  function pixDashOn(px, py, R, ri2, ro2, span) {
    const dx = px, dy = py / GYS;
    const d2 = dx * dx + dy * dy;
    if (d2 < ri2 || d2 > ro2) return false;
    const a = Math.atan2(dy, dx);
    const s = ((a * R % span) + span) % span;
    return s < span * .5;
  }
  function pixDashedRing(c, R, width, dash, gap, hex, alpha) {
    if (!(R > 0) || !(width > 0) || !(alpha > 0)) return;
    const ro = R + width * .5, ri = Math.max(0, R - width * .5), span = dash + gap;
    c.fillStyle = hex; c.globalAlpha = alpha;
    const j0 = Math.ceil((-ro * GYS - CELL_HALF) / MARKER_PIX), j1 = Math.floor((ro * GYS - CELL_HALF) / MARKER_PIX);
    const i0 = Math.ceil((-ro - CELL_HALF) / MARKER_PIX), i1 = Math.floor((ro - CELL_HALF) / MARKER_PIX);
    for (let j = j0; j <= j1; j++) pixRowRuns(c, j, i0, i1, pixDashOn, R, ri * ri, ro * ro, span, 0, 0);
  }
  function pixSectorOn(px, py, len2, half, ca, sa) {
    const fx = px, fy = py / GYS, u = fx * ca + fy * sa, v = -fx * sa + fy * ca;
    if (u <= 0) return false;
    if (u * u + v * v > len2) return false;
    return Math.abs(Math.atan2(v, u)) <= half;
  }
  function pixSectorFill(c, len, half, angle, hex, alpha) {
    if (!(len > 0) || !(half > 0) || !(alpha > 0)) return;
    const ca = Math.cos(angle), sa = Math.sin(angle), len2 = len * len;
    c.fillStyle = hex; c.globalAlpha = alpha;
    const j0 = Math.ceil((-len * GYS - CELL_HALF) / MARKER_PIX), j1 = Math.floor((len * GYS - CELL_HALF) / MARKER_PIX);
    const i0 = Math.ceil((-len - CELL_HALF) / MARKER_PIX), i1 = Math.floor((len - CELL_HALF) / MARKER_PIX);
    for (let j = j0; j <= j1; j++) pixRowRuns(c, j, i0, i1, pixSectorOn, len2, half, ca, sa, 0, 0);
  }
  function pixRectOn(px, py, len, hw, ca, sa) {
    const fx = px, fy = py / GYS, u = fx * ca + fy * sa, v = -fx * sa + fy * ca;
    return u >= 0 && u <= len && v >= -hw && v <= hw;
  }
  function pixRectFill(c, len, hw, angle, hex, alpha) {
    if (!(len > 0) || !(hw > 0) || !(alpha > 0)) return;
    const ca = Math.cos(angle), sa = Math.sin(angle), R = len + hw;
    c.fillStyle = hex; c.globalAlpha = alpha;
    const j0 = Math.ceil((-R * GYS - CELL_HALF) / MARKER_PIX), j1 = Math.floor((R * GYS - CELL_HALF) / MARKER_PIX);
    const i0 = Math.ceil((-R - CELL_HALF) / MARKER_PIX), i1 = Math.floor((R - CELL_HALF) / MARKER_PIX);
    for (let j = j0; j <= j1; j++) pixRowRuns(c, j, i0, i1, pixRectOn, len, hw, ca, sa, 0, 0);
  }
  function pixStrokeOn(px, py, x1, y1, dx, dy, len2, r2) {
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
    const ex = x1 + dx * t - px, ey = y1 + dy * t - py;
    return ex * ex + ey * ey <= r2;
  }
  function pixStroke(c, x1, y1, x2, y2, width, hex, alpha) {
    if (!(width > 0) || !(alpha > 0)) return;
    const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
    if (!(len2 > 0)) return;
    const pad = width * .5 + CELL_HALF, r2 = width * width * .25;
    c.fillStyle = hex; c.globalAlpha = alpha;
    const i0 = Math.ceil((Math.min(x1, x2) - pad - CELL_HALF) / MARKER_PIX);
    const i1 = Math.floor((Math.max(x1, x2) + pad - CELL_HALF) / MARKER_PIX);
    const j0 = Math.ceil((Math.min(y1, y2) - pad - CELL_HALF) / MARKER_PIX);
    const j1 = Math.floor((Math.max(y1, y2) + pad - CELL_HALF) / MARKER_PIX);
    for (let j = j0; j <= j1; j++) pixRowRuns(c, j, i0, i1, pixStrokeOn, x1, y1, dx, dy, len2, r2);
  }

  function drawMarkerRingRim(c, r) {
    const rr = r ? Math.round(r.r * 10) / 10 : 0;
    if (!r || !(r.thickness >= 3) || rr < 12) return;
    const st = markerStyle(r.style, 'ring');
    const base = typeof c.globalAlpha === 'number' ? c.globalAlpha : 1;
    c.save();
    pixBegin(c, Math.round(r.x), Math.round(r.y));
    pixAnnulus(c, rr, Math.max(2, (r.thickness || 16) * .22), st.color, base * .6 * .9);
    c.restore();
  }

  /* Boss rim marks riding an expanding ring (pixel motifs, raw alphas). */
  function drawRingAccent(c, r, st, t, base) {
    if (!st || st.tick === 'bars') return;
    const rr = Math.round(r.r * 10) / 10, age = Math.round((r.age || 0) * 100) / 100;
    if (rr < 16) return;
    const n = clamp(Math.round(TAU * rr / 78), 8, 28);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + age * .4;
      drawPixelTick(c, st, Math.cos(a) * (rr + 6), Math.sin(a) * (rr + 6), a, .6, base, 1);
    }
  }
  function drawPixelCoal(c, fx, fy, hex, alpha) {
    c.fillStyle = hex;
    c.globalAlpha = alpha;
    c.fillRect(Math.floor(fx / MARKER_PIX) * MARKER_PIX, Math.floor((fy * GYS) / MARKER_PIX) * MARKER_PIX, MARKER_PIX, MARKER_PIX);
  }
  function drawRing(c, r, t) {
    const st = markerStyle(r.style, 'ring');
    const w = r.thickness || 20, base = typeof c.globalAlpha === 'number' ? c.globalAlpha : 1;
    const rx = Math.round(r.x), ry = Math.round(r.y), rr = Math.round(r.r * 10) / 10;
    const age = Math.round((r.age || 0) * 100) / 100;
    if (IB.BossFx && IB.BossFx.drawRing && IB.BossFx.drawRing(c, r, t)) {
      // The pixel wind sprites have a pale core, so draw the style-coloured
      // pixel band edges on top: the ring still reads in the boss's own colour.
      pixBegin(c, rx, ry);
      c.globalCompositeOperation = 'lighter';
      pixAnnulus(c, rr, w * 1.9, st.color, base * .28);
      c.globalCompositeOperation = 'source-over';
      const ew = Math.max(2.4, w * .24);
      pixAnnulus(c, rr + w * .62, ew, st.color, base * .9);
      pixAnnulus(c, rr - w * .62, ew, st.color, base * .9);
      pixAnnulus(c, rr, Math.max(1.6, w * .12), st.hot, base * .72);
      drawRingAccent(c, r, st, t, base);
      c.restore();
      return;
    }
    pixBegin(c, rx, ry);
    c.globalCompositeOperation = 'lighter';
    pixAnnulus(c, rr, w * 2.2, st.color, base * .2);
    c.globalCompositeOperation = 'source-over';
    pixAnnulus(c, rr, w, st.color, base * .94);
    pixAnnulus(c, rr, w * .3, st.hot, base * .88);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.399 + age * (i % 2 ? 1.3 : -1.1) + rr * .02;
      drawPixelCoal(c, Math.cos(a) * rr, Math.sin(a) * rr, st.hot, base * .7);
    }
    c.globalCompositeOperation = 'source-over';
    drawRingAccent(c, r, st, t, base);
    c.restore();
  }


  function num2(v) {
    const n = Number(v);
    return Math.round((isFinite(n) ? n : 0) * 100) / 100;
  }

  function drawAttackOutline(c, a, o, p) {
    const { mkGlow, mkEdge, tsm, hw, len, half } = o;
    // Use the snapshot's wire precision (0.01) so host and guest choose the
    // same pixel cells for the aim wedge and its outline.
    const angle = num2(a.angle);
    const t = num2(a.t), dur = num2(a.dur), hitAt = num2(a.hitAt);
    const ck = num2(o.ck);
    const wind = clamp(t / Math.max(.001, hitAt), 0, 1);
    const rec = clamp(Math.max(0, t - hitAt) / Math.max(.001, dur - hitAt), 0, 1);
    const struck = t >= hitAt;
    const outlineA = clamp((struck ? .78 - .45 * rec : .24 + .44 * wind) * (1 + .18 * ck), 0, 1);
    const soft = (1 + .15 * ck);
    const fillA = clamp((.05 + .08 * wind) * soft, 0, 1);
    const lineA = clamp(.05 + .09 * (struck ? 1 : wind), 0, 1);
    c.save();
    pixBegin(c, p.x, p.y);
    if (a.shape === 'line') {
      const ca = Math.cos(angle), sa = Math.sin(angle);
      const sw = Math.max(4.2, tsm * 2.4), sa2 = outlineA * .8;
      pixRectFill(c, len, hw, angle, mkGlow, lineA);
      const p1x = hw * sa, p1y = -hw * ca * GYS;
      const p2x = len * ca + hw * sa, p2y = (len * sa - hw * ca) * GYS;
      const p3x = len * ca - hw * sa, p3y = (len * sa + hw * ca) * GYS;
      const p4x = -hw * sa, p4y = hw * ca * GYS;
      pixStroke(c, p1x, p1y, p2x, p2y, sw, mkEdge, sa2);
      pixStroke(c, p2x, p2y, p3x, p3y, sw, mkEdge, sa2);
      pixStroke(c, p3x, p3y, p4x, p4y, sw, mkEdge, sa2);
      pixStroke(c, p4x, p4y, p1x, p1y, sw, mkEdge, sa2);
    } else {
      const sw = Math.max(4.2, tsm * 2.6), sa2 = outlineA * .85;
      pixSectorFill(c, len, half, angle, mkGlow, fillA);
      pixArcBand(c, len, sw, angle, half, mkEdge, sa2);
      for (let s = -1; s <= 1; s += 2) {
        const a1 = angle + s * half;
        pixStroke(c, 0, 0, Math.cos(a1) * len, Math.sin(a1) * len * GYS, sw, mkEdge, sa2);
      }
    }
    c.restore();
  }

  function drawBlockCue(c, R, aim) {
    // Non-colour guard cue: a pixel dashed inner ring and a bone-white chevron
    // at the guarded front, so the ring does not rely on the weapon colour.
    pixDashedRing(c, R - 7.5, 4.2, 6, 6, '#fff4da', .92 * MARKER_ALPHA_SCALE);
    const ax = Math.cos(aim), ay = Math.sin(aim);
    const bx = ax * (R + 3), by = ay * (R + 3) * GYS;
    const tx = ax * (R + 15), ty = ay * (R + 15) * GYS;
    const px = -ay * 9, py = ax * 9 * GYS;
    pixStroke(c, bx + px, by + py, tx, ty, 5.6, '#050505', .9 * MARKER_ALPHA_SCALE);
    pixStroke(c, bx - px, by - py, tx, ty, 5.6, '#050505', .9 * MARKER_ALPHA_SCALE);
    pixStroke(c, bx + px, by + py, tx, ty, 3.4, '#fff4da', MARKER_ALPHA_SCALE);
    pixStroke(c, bx - px, by - py, tx, ty, 3.4, '#fff4da', MARKER_ALPHA_SCALE);
  }

  /* Player guard ring / cue / front arc in the same 3 px pixel grid. */
  function drawBlockArc(c, p, aim, geo, pal) {
    const R = geo.R, hit = geo.hit, calm = geo.calm, raise = geo.raise;
    const half = 1.05;
    c.save();
    pixBegin(c, p.x, p.y);
    // Dark backing ring keeps the weapon-colour ring readable on bright floors.
    // A5: backing alpha cut to 0.35 (+ a small hit lift) and width halved.
    pixAnnulus(c, R, (12 + 3 * hit) * GUARD_BACKING_WIDTH_SCALE, '#030507', GUARD_BACKING_ALPHA + .05 * hit);
    // Soft additive glow band in the weapon glow colour.
    c.globalCompositeOperation = 'lighter';
    pixAnnulus(c, R, (17 + 5 * hit) * MARKER_WIDTH_SCALE, pal.glow, (.24 + .14 * hit) * MARKER_ALPHA_SCALE);
    c.globalCompositeOperation = 'source-over';
    // Full weapon-colour ring at the feet, clearer as the guard raises. The
    // 4.8 floor-unit floor is the deliberate one-cell minimum for the 3 px grid.
    pixAnnulus(c, R, Math.max(4.8, (6 + 2 * raise + 2 * hit) * MARKER_WIDTH_SCALE), pal.col, .95 * MARKER_ALPHA_SCALE);
    // Bright edge just outside the ring, plus a stronger guarded-front arc.
    pixAnnulus(c, R + 5.2, Math.max(4.8, (2.2 + 1.2 * raise + 1.2 * hit) * MARKER_WIDTH_SCALE), pal.edge, (.82 + .18 * hit) * MARKER_ALPHA_SCALE);
    pixArcBand(c, R, Math.max(4.8, (3.4 + 2 * raise + 2.5 * hit) * MARKER_WIDTH_SCALE), aim, half, pal.hot, .92 * MARKER_ALPHA_SCALE);
    // Front marker notches at both ends of the guarded arc.
    for (let s = -1; s <= 1; s += 2) {
      const a = aim + s * half;
      const x0 = Math.cos(a), y0 = Math.sin(a);
      pixStroke(c, x0 * (R - 7), y0 * (R - 7) * GYS, x0 * (R + 11), y0 * (R + 11) * GYS, 4.2, pal.hot, .95 * MARKER_ALPHA_SCALE);
    }
    drawBlockCue(c, R, aim);
    if (hit > .05 && !calm) pixAnnulus(c, R + 5, Math.max(4.8, (2.5 + 3.5 * hit) * MARKER_WIDTH_SCALE), '#fff6dc', hit * .9 * MARKER_ALPHA_SCALE);
    c.restore();
  }

  const MARKER_API = {
    MARKER_ALPHA_SCALE, MARKER_WIDTH_SCALE, MARKER_MIN_WIDTH, MARKER_RIM_ALPHA,
    GUARD_BACKING_ALPHA, GUARD_BACKING_WIDTH_SCALE, MARKER_PIX,
    markerStyle, drawTelegraph, drawRing, drawMarkerRim, drawMarkerRingRim,
    pixelRingBand, drawAttackOutline, drawBlockArc
  };
  IB.Markers = MARKER_API;
  if (IB.Art) {
    IB.Art.drawTelegraph = drawTelegraph;
    IB.Art.drawRing = drawRing;
    IB.Art.drawMarkerRim = drawMarkerRim;
    IB.Art.drawMarkerRingRim = drawMarkerRingRim;
    IB.Art.drawAttackOutline = drawAttackOutline;
    IB.Art.MARKER_PIX = MARKER_PIX;
    IB.Art.MARKER_ALPHA_SCALE = MARKER_ALPHA_SCALE;
    IB.Art.MARKER_WIDTH_SCALE = MARKER_WIDTH_SCALE;
    IB.Art.MARKER_MIN_WIDTH = MARKER_MIN_WIDTH;
    IB.Art.MARKER_RIM_ALPHA = MARKER_RIM_ALPHA;
    IB.Art.GUARD_BACKING_ALPHA = GUARD_BACKING_ALPHA;
  }
  if (IB.Draw) {
    IB.Draw.markerStyle = markerStyle;
    IB.Draw.pixelRingBand = pixelRingBand;
    IB.Draw.MARKER_PIX = MARKER_PIX;
  }
})();
