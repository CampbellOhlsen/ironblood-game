// Builds arena background mockup 17: real CC0/CC-BY pixel art, graded to each
// arena's palette, placed behind the plain variation C arena floor.
// Source packs are not vendored; set IB_FLOORS to a folder with src/ packs as in HANDOFF.md.
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require(process.env.NAPI_CANVAS || '@napi-rs/canvas');
const BASE = process.env.IB_FLOORS || '/tmp/ib18/work/ib-floors';
const BG = BASE + '/src/bg/';
const ARENA = BASE + '/out-ingame/';
const OUT = BASE + '/out-final17';
fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720, CX = 640, CY = 462, RX = 560, RY = 224;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function ramp(stops, t) {
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  const a = hex(stops[i]), b = hex(stops[i + 1]);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
function grade(cv, stops, keyBlue, gamma) {
  const c = cv.getContext('2d');
  const im = c.getImageData(0, 0, cv.width, cv.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
    if (keyBlue && a > 0 && b > 180 && g > 160 && b > r + 15) { d[i + 3] = 0; continue; }
    const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const t = Math.pow(l, gamma || 0.82);
    const o = ramp(stops, t);
    d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2];
  }
  c.putImageData(im, 0, 0);
  return cv;
}
async function tile(c, img, scale, y, offsetX) {
  const w = img.width * scale, h = img.height * scale;
  c.imageSmoothingEnabled = false;
  for (let x = (offsetX % w) - w; x < W; x += w) c.drawImage(img, 0, 0, img.width, img.height, Math.round(x), y, w, h);
}
async function comp(name, build, stops, arenaId, extras) {
  const raw = createCanvas(W, H), rc = raw.getContext('2d');
  await build(rc);
  if (stops) grade(raw, stops, extras && extras.keyBlue, extras && extras.gamma);
  const cv = createCanvas(W, H), c = cv.getContext('2d');
  const base = c.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, extras.sky[0]); base.addColorStop(1, extras.sky[1]);
  c.fillStyle = base; c.fillRect(0, 0, W, H);
  c.imageSmoothingEnabled = false;
  c.drawImage(raw, 0, 0);
  if (extras && extras.fg) await extras.fg(c);
  if (extras.glow) {
    const g = c.createRadialGradient(extras.glow[0], extras.glow[1], 10, extras.glow[0], extras.glow[1], extras.glow[3]);
    g.addColorStop(0, extras.glow[2]); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  // Ground haze so the platform sits in the scene.
  const haze = c.createLinearGradient(0, 330, 0, H);
  haze.addColorStop(0, 'rgba(0,0,0,0)'); haze.addColorStop(0.66, extras.haze || 'rgba(5,4,4,0.38)'); haze.addColorStop(1, 'rgba(4,3,3,0.84)');
  c.fillStyle = haze; c.fillRect(0, 0, W, H);
  // Stone pillar under the arena, same circumference as the slab, running off the bottom.
  {
    const PRX = RX + 18, PRY = RY + 16, PCY = CY + 10;
    const ts = await loadImage(BASE + '/src/stonecrypt/StonecryptFree/PNG/tiles_stone.png');
    const pat = createCanvas(4 * 48, 2 * 48), pc = pat.getContext('2d');
    pc.imageSmoothingEnabled = false;
    const cells = [[0, 0], [16, 0], [32, 0], [48, 0], [0, 16], [16, 16], [32, 16], [48, 16]];
    cells.forEach(([sx, sy], k) => {
      const col = k % 4, row = Math.floor(k / 4);
      pc.drawImage(ts, sx, sy, 16, 16, col * 48, row * 48, 48, 48);
    });
    const srcW = pat.width, srcH = pat.height;
    const srcTall = createCanvas(srcW, H + srcH), stc = srcTall.getContext('2d');
    stc.imageSmoothingEnabled = false;
    for (let y = 0; y < H + srcH; y += srcH) stc.drawImage(pat, 0, y);
    c.save();
    c.beginPath();
    c.ellipse(CX, PCY, PRX, PRY, 0, 0, Math.PI * 2);
    c.rect(CX - PRX, PCY, PRX * 2, H - PCY);
    c.clip();
    c.imageSmoothingEnabled = false;
    const CURVE = PRY;
    for (let x = Math.ceil(CX - PRX); x <= Math.floor(CX + PRX); x++) {
      const t = Math.max(-1, Math.min(1, (x + 0.5 - CX) / PRX));
      const th = Math.asin(t);
      const u = PRX * (th + Math.PI / 2);
      const sx = ((Math.floor(u) % srcW) + srcW) % srcW;
      const sN = Math.sqrt(Math.max(0, 1 - t * t));
      const dy = Math.round(CURVE * (1 - sN)) % srcH;
      c.drawImage(srcTall, sx, dy, 1, H, x, 0, 1, H);
    }
    // Cylinder shading: darker at both sides, soft light left of centre.
    const hg = c.createLinearGradient(CX - PRX, 0, CX + PRX, 0);
    hg.addColorStop(0, 'rgba(0,0,0,0.88)'); hg.addColorStop(0.1, 'rgba(0,0,0,0.6)');
    hg.addColorStop(0.26, 'rgba(0,0,0,0.18)'); hg.addColorStop(0.42, 'rgba(255,220,170,0.07)');
    hg.addColorStop(0.58, 'rgba(0,0,0,0.1)'); hg.addColorStop(0.8, 'rgba(0,0,0,0.45)');
    hg.addColorStop(1, 'rgba(0,0,0,0.9)');
    c.fillStyle = hg; c.fillRect(0, 0, W, H);
    const lg = c.createLinearGradient(0, PCY, 0, H);
    lg.addColorStop(0, 'rgba(0,0,0,0.55)'); lg.addColorStop(0.25, 'rgba(0,0,0,0.2)');
    lg.addColorStop(0.7, 'rgba(0,0,0,0.35)'); lg.addColorStop(1, 'rgba(0,0,0,0.85)');
    c.fillStyle = lg; c.fillRect(0, PCY, W, H - PCY);
    c.lineWidth = 10; c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.beginPath(); c.ellipse(CX, PCY + 4, PRX, PRY, 0, Math.PI * 0.05, Math.PI * 0.95); c.stroke();
    c.restore();
  }
  // Arena floor (clipped to the slab).
  const arena = await loadImage(ARENA + arenaId + '-c.png');
  c.save(); c.beginPath(); c.ellipse(CX, CY + 10, RX + 18, RY + 16, 0, 0, Math.PI * 2); c.clip();
  c.drawImage(arena, 0, 0); c.restore();
  if (extras && extras.barrier) {
    const bl = createCanvas(W, H), bc = bl.getContext('2d');
    await extras.barrier(bc);
    pixelateLayer(bl, 3);
    c.imageSmoothingEnabled = false;
    c.drawImage(bl, 0, 0);
  }
  if (extras && extras.torches) await extras.torches(c);
  // Edge vignette.
  const vg = c.createRadialGradient(CX, CY, 300, CX, CY, 900);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
  c.fillStyle = vg; c.fillRect(0, 0, W, H);
  fs.writeFileSync(path.join(OUT, name + '.png'), cv.toBuffer('image/png'));
  return cv;
}

// ---------- Barrier helpers (connected ring wall) ----------
const PRX2 = RX + 18, PRY2 = RY + 16, PCY2 = CY + 10;
const cache2 = new Map();
function depth2(y) { return 1.25 + 0.85 * ((y - (PCY2 - PRY2)) / (2 * PRY2)); }
async function gradedSprite(key, paths, crop, stops, gamma) {
  const ck = key + '|' + (stops ? stops.join(',') : 'raw') + '|' + (gamma || 0.82) + '|' + JSON.stringify(crop || null) + '|' + paths.length;
  if (cache2.has(ck)) return cache2.get(ck);
  const imgs = [];
  for (const p of paths) imgs.push(await loadImage(p));
  const t = crop || [0, 0, imgs[0].width, imgs[0].height];
  const cv = createCanvas(t[2], t[3]), c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  imgs.forEach((im, i) => {
    if (crop) c.drawImage(im, t[0], t[1], t[2], t[3], i * t[2], 0, t[2], t[3]);
    else c.drawImage(im, 0, 0);
  });
  if (stops) grade(cv, stops, false, gamma || 0.82);
  cache2.set(ck, cv);
  return cv;
}
async function makeStrip(key, tiles, stops, scale, extraPitch, gamma) {
  const ck = 'S' + key + '|' + stops.join(',') + '|' + scale + '|' + extraPitch + '|' + (gamma || 0.82);
  if (cache2.has(ck)) return cache2.get(ck);
  const loaded = [];
  for (const t of tiles) loaded.push({ im: await loadImage(t.path), t });
  const tw = 32 * scale, th = 32 * scale, pitch = tw + extraPitch;
  const cv = createCanvas(pitch * loaded.length, th), c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  loaded.forEach(({ im, t }, i) => {
    if (t.crop) c.drawImage(im, t.crop[0], t.crop[1], 32, 32, i * pitch, 0, tw, th);
    else c.drawImage(im, 0, 0, 32, 32, i * pitch, 0, tw, th);
  });
  grade(cv, stops, false, gamma || 0.82);
  cache2.set(ck, cv);
  return cv;
}
function rimCurves(x) {
  const dx = Math.max(-1, Math.min(1, (x - CX) / PRX2));
  const s = Math.sqrt(Math.max(0, 1 - dx * dx));
  return { yb: PCY2 - PRY2 * s, yf: PCY2 + PRY2 * s };
}
const DC2 = BASE + '/src/dcss/Dungeon Crawl Stone Soup Full/dungeon/statues/';
const DW2 = BASE + '/src/dcss/Dungeon Crawl Stone Soup Full/dungeon/wall/';
const TORCH = BASE + '/src/stonecrypt/StonecryptFree/PNG/anim_torch.png';
function topBump(x, amp) {
  if (!amp) return 0;
  const n = (Math.sin(x * 0.041 + 0.9) + 0.55 * Math.sin(x * 0.089 + 2.3) + 0.3 * Math.sin(x * 0.23 + 0.2)) / 1.85;
  return amp * (0.5 + 0.5 * n);
}
function merlonHAt(x, o) {
  if (!o.merlons) return 0;
  const period = o.period || 64, mw = o.merlonW || 38, mh = o.merlonH || 14;
  const rel = ((x - (CX - PRX2)) % period + period) % period;
  if (rel >= mw) return 0;
  const k = Math.floor((x - (CX - PRX2)) / period);
  if (o.broken) {
    const b = Math.sin(k * 4.1 + 0.7);
    if (b < -0.35) return 0;
    return mh * (0.55 + 0.35 * (0.5 + 0.5 * b));
  }
  return mh * (0.8 + 0.2 * (0.5 + 0.5 * Math.sin(k * 2.3 + 1.1)));
}
function wallTopY(x, front, o) {
  const cur = rimCurves(x);
  const base = (front ? cur.yf : cur.yb) - o.height;
  return base - topBump(x, o.rough || 0) - merlonHAt(x, o);
}
async function ringWall(c, strip, opts) {
  const Hh = opts.height, capH = opts.cap === undefined ? 11 : opts.cap;
  const lr = opts.lightRGB || '255,230,200';
  const outerMul = 1 - (opts.frontDark === undefined ? 0.34 : opts.frontDark);
  const tint = opts.backTint || 'rgba(255,222,185,0.08)';
  const patn = c.createPattern(strip, 'repeat');
  const bright = (x, front) => {
    const nx = Math.max(-1, Math.min(1, (x - CX) / PRX2));
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
    let b = 0.44 + 0.52 * nz + 0.12 * (-nx);
    if (opts.rough) b += 0.06 * Math.sin(x * 0.031 + 0.4) * nz;
    if (!front) return Math.max(0.1, Math.min(1.25, b));
    return Math.max(0.06, Math.min(1.1, b * outerMul));
  };
  for (const front of [false, true]) {
    const topF = (x) => wallTopY(x, front, opts);
    const botF = (x) => (front ? rimCurves(x).yf : rimCurves(x).yb);
    c.save();
    c.beginPath();
    for (let x = CX - PRX2; x <= CX + PRX2; x++) { const y = topF(x); if (x === CX - PRX2) c.moveTo(x, y); else c.lineTo(x, y); }
    for (let x = CX + PRX2; x >= CX - PRX2; x--) c.lineTo(x, botF(x));
    c.closePath();
    c.fillStyle = patn; c.fill();
    c.clip();
    if (!front) { c.fillStyle = tint; c.fillRect(0, 0, W, H); }
    if (opts.detail === 'doom') {
      for (let x0 = CX - PRX2; x0 < CX + PRX2; x0 += 128) {
        const xa = Math.round(x0) + 34;
        for (let x = xa; x < xa + 16; x++) { c.fillStyle = 'rgba(255,205,160,0.08)'; c.fillRect(x, 0, 1, H); }
        c.fillStyle = 'rgba(0,0,0,0.42)'; c.fillRect(xa - 2, 0, 2, H); c.fillRect(xa + 16, 0, 2, H);
        const midY = (topF(xa + 8) + botF(xa + 8)) / 2;
        for (let i = 0; i < 7; i++) {
          c.fillStyle = 'rgba(0,0,0,0.30)';
          c.fillRect(xa + 8 - Math.abs(i - 3), Math.round(midY - 16 + i), 2 * Math.abs(i - 3) + 1, 1);
        }
      }
      for (let x = Math.ceil(CX - PRX2); x <= Math.floor(CX + PRX2); x++) {
        const ym = (topF(x + 0.5) + botF(x + 0.5)) / 2 + 6;
        c.fillStyle = 'rgba(0,0,0,0.40)'; c.fillRect(x, ym - 5, 1, 10);
        c.fillStyle = 'rgba(255,190,140,0.16)'; c.fillRect(x, ym - 6, 1, 1);
        c.fillStyle = 'rgba(0,0,0,0.30)'; c.fillRect(x, ym + 5, 1, 1);
        const rel = ((x - (CX - PRX2)) % 18 + 18) % 18;
        if (rel < 2) { c.fillStyle = 'rgba(255,212,165,0.55)'; c.fillRect(x, ym - 1, 1, 2); }
      }
      for (const [cx0, w0] of [[-410, 3], [-180, 2], [96, 3], [332, 2], [470, 3]]) {
        const x = Math.round(CX + cx0);
        for (let y = topF(x); y < botF(x); y++) {
          const off = Math.round(Math.sin((y - topF(x)) * 0.05) * 1.5);
          c.fillStyle = 'rgba(0,0,0,0.34)'; c.fillRect(x + off, y, w0, 1);
        }
      }
    }
    for (let x = Math.ceil(CX - PRX2); x <= Math.floor(CX + PRX2); x++) {
      const b = bright(x + 0.5, front);
      if (b < 1) { c.fillStyle = 'rgba(0,0,0,' + (1 - b).toFixed(3) + ')'; c.fillRect(x, 0, 1, H); }
      else if (b > 1) { c.fillStyle = 'rgba(' + lr + ',' + Math.min(0.35, (b - 1) * 1.1).toFixed(3) + ')'; c.fillRect(x, 0, 1, H); }
    }
    if (!front) {
      const tg = c.createLinearGradient(0, PCY2 - PRY2 - Hh - 30, 0, PCY2 - PRY2 + 40);
      tg.addColorStop(0, opts.topLight || 'rgba(255,236,212,0.20)'); tg.addColorStop(0.6, 'rgba(255,235,210,0.02)'); tg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = tg; c.fillRect(0, 0, W, H);
    } else {
      const sg = c.createLinearGradient(0, PCY2 + PRY2 - 36, 0, PCY2 + PRY2 + 6);
      sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(0.55, 'rgba(0,0,0,0.16)'); sg.addColorStop(1, 'rgba(0,0,0,0.48)');
      c.fillStyle = sg; c.fillRect(0, 0, W, H);
    }
    for (let x = Math.ceil(CX - PRX2); x <= Math.floor(CX + PRX2); x++) {
      const nx = Math.max(-1, Math.min(1, (x + 0.5 - CX) / PRX2));
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
      const a = (front ? 0.30 : 0.40) * (0.35 + 0.65 * nz);
      c.fillStyle = 'rgba(' + lr + ',' + a.toFixed(3) + ')';
      c.fillRect(x, topF(x + 0.5), 1, capH);
      c.fillStyle = 'rgba(0,0,0,' + (0.22 * (0.4 + 0.6 * nz)).toFixed(3) + ')';
      c.fillRect(x, topF(x + 0.5) + capH, 1, 2);
    }
    c.restore();
  }
  // Base shadows along both wall feet so the barrier blends in.
  c.save();
  for (const front of [false, true]) {
    const foot = (x) => (front ? rimCurves(x).yf : rimCurves(x).yb) + (front ? 3 : -1);
    for (const [lw, al, off] of [[12, 0.42, 3], [10, 0.58, 0]]) {
      c.strokeStyle = 'rgba(0,0,0,' + al + ')'; c.lineWidth = lw; c.lineCap = 'butt';
      c.beginPath();
      for (let i = 0; i <= 280; i++) {
        const x = CX - PRX2 + (i / 280) * 2 * PRX2;
        const y = foot(x) + (front ? off : -off);
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
  }
  c.restore();
}
function pixelateLayer(src, px) {
  const sw = Math.ceil(W / px), sh = Math.ceil(H / px);
  const small = createCanvas(sw, sh), sm = small.getContext('2d');
  sm.imageSmoothingEnabled = false;
  sm.drawImage(src, 0, 0, W, H, 0, 0, sw, sh);
  src.getContext('2d').clearRect(0, 0, W, H);
  src.getContext('2d').imageSmoothingEnabled = false;
  src.getContext('2d').drawImage(small, 0, 0, sw, sh, 0, 0, sw * px, sh * px);
}
async function flameGlow(c, x, y, r, rgb, a) {
  c.save(); c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(x, y, 1, x, y, r);
  g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
  g.addColorStop(0.3, 'rgba(' + rgb + ',' + (a * 0.36) + ')');
  g.addColorStop(1, 'rgba(' + rgb + ',0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.restore();
}
async function topTorch(c, deg, opts) {
  const a = deg * Math.PI / 180, x = CX + Math.cos(a) * PRX2;
  const front = Math.sin(a) >= 0;
  const topY = wallTopY(x, front, opts.wall);
  const sc = depth2(front ? rimCurves(x).yf : rimCurves(x).yb) * (opts.scale || 1.0);
  const fr = opts.frame || 2;
  const spr = await gradedSprite('storch' + fr + 'r', [TORCH], [fr * 16, 0, 16, 16], null, 0.9);
  const w = Math.max(9, Math.round(16 * sc * 1.35 / 3) * 3), h = w;
  const bx = Math.round(x), by = Math.round(topY + 5);
  await flameGlow(c, bx, by - h * 0.78, 54 * sc, opts.rgb || '255,170,90', 0.85);
  c.imageSmoothingEnabled = false;
  c.drawImage(spr, Math.round(bx - w / 2), by - h, w, h);
}

(async () => {
  const stopsAshen = ['#070404', '#1d0c08', '#4a1a0e', '#a03a17', '#ffb066'];
  const stopsFrozen = ['#05070d', '#101c2e', '#274a68', '#74b0d0', '#e6f6ff'];
  const stopsDrowned = ['#03100e', '#0a2523', '#17524d', '#49a696', '#c9fff1'];
  const stopsDoom = ['#040202', '#120504', '#340b07', '#711b0d', '#c95a2a'];
  const stopsStorm = ['#07090d', '#1a2230', '#3c4757', '#8090a0', '#f2e2a8'];
  const pStopsAshen = ['#6a2c14', '#9c421c', '#d0642a', '#f39c5c', '#ffe8cc'];
  const pStopsFrozen = ['#16263a', '#2c4d70', '#5f8fb8', '#a8d0ea', '#f0fbff'];
  const pStopsDrowned = ['#0c2c28', '#1a544c', '#2f8a7c', '#6ac2b0', '#dcfff4'];
  const pStopsDoom = ['#34100c', '#62190f', '#9a2c16', '#dc6430', '#ffc890'];
  const pStopsStorm = ['#1a2230', '#3c4757', '#6b7a8c', '#a8b4c0', '#e8e2c8'];
  const stripOf = (key, names, stops, gamma) => makeStrip(key, names.map(n => ({ path: DW2 + n + '.png' })), stops, 2, 0, gamma);

  const B2 = BASE + '/src/bg2/';
  const TRE = BASE + '/src/dcss/Dungeon Crawl Stone Soup Full/dungeon/trees/';
  const BR = B2 + 'bridge/Bridge expansion Files/Props/';
  const NT = B2 + 'gvp/ gothicvania patreon collection/night-town-background-files/layers/';

  async function prop(c, key, path, cx, by, w, stops, gamma, flip) {
    const im = await gradedSprite(key, [path], null, stops, gamma);
    const s = Math.max(1, Math.round(w / im.width));
    const dw = im.width * s, dh = im.height * s;
    c.save();
    c.imageSmoothingEnabled = false;
    if (flip) { c.translate(Math.round(cx + dw / 2), 0); c.scale(-1, 1); c.drawImage(im, 0, 0, im.width, im.height, 0, Math.round(by - dh), dw, dh); }
    else c.drawImage(im, 0, 0, im.width, im.height, Math.round(cx - dw / 2), Math.round(by - dh), dw, dh);
    c.restore();
  }
  const ntSky = await loadImage(NT + 'night-town-background-sky.png');
  const ntClouds = await loadImage(NT + 'night-town-background-clouds.png');
  const ntMount = await loadImage(NT + 'night-town-background-mountains.png');
  const ntLights = await loadImage(NT + 'night-town-background-mountains-lights.png');
  const ntForest = await loadImage(NT + 'night-town-background-forest.png');
  const ntFar = await loadImage(NT + 'night-town-background-far-buildings.png');
  const ntTown = await loadImage(NT + 'night-town-background-town.png');

  // ---- ASHEN PIT
  const R = BG + 'rocky/Rocky Pass Files/PNG/';
  const rlayers = [];
  for (const f of ['back.png', 'middle.png', 'near.png']) rlayers.push(await loadImage(R + f));
  const ashWall = { height: 34, merlons: true, period: 52, merlonW: 30, merlonH: 9, rough: 3, cap: 8, frontDark: 0.34, lightRGB: '255,215,165', topLight: 'rgba(255,205,145,0.24)', backTint: 'rgba(255,190,120,0.10)' };
  await comp('ashen-bg', async (c) => {
    c.imageSmoothingEnabled = false;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#3a2a2c'); g.addColorStop(0.5, '#5a3a30'); g.addColorStop(1, '#201412');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (const im of rlayers) c.drawImage(im, 0, 0, im.width, im.height, -128, 0, im.width * 3, im.height * 3);
  }, stopsAshen, 'ashen', {
    gamma: 0.78, sky: ['#070404', '#150806'], glow: [640, 420, 'rgba(210,90,35,0.20)', 520], haze: 'rgba(8,4,3,0.3)',
    fg: async (c) => {
      await prop(c, 'ashTree', BR + 'tree.png', 128, 318, 150, pStopsAshen, 1.0, true);
      await prop(c, 'ashHouse1', BR + 'house.png', 190, 340, 190, pStopsAshen, 1.0);
      await prop(c, 'ashHouse2', BR + 'house.png', 356, 330, 140, pStopsAshen, 1.0, true);
      await prop(c, 'ashCastle', BR + 'castle.png', 1052, 336, 330, pStopsAshen, 1.0);
      await prop(c, 'ashTree2', BR + 'tree.png', 884, 322, 120, pStopsAshen, 1.0);
      await prop(c, 'ashCol1', DC2 + 'crumbled_column_2.png', 462, 278, 160, pStopsAshen, 1.0);
      await prop(c, 'ashCol2', DC2 + 'crumbled_column_4.png', 778, 276, 160, pStopsAshen, 1.0, true);
      await prop(c, 'ashStat', DC2 + 'statue_ancient_hero.png', 620, 266, 160, pStopsAshen, 1.0);
      await prop(c, 'ashDead1', TRE + 'tree_1_yellow.png', 552, 292, 120, pStopsAshen, 1.0);
      await prop(c, 'ashDead2', TRE + 'tree_2_yellow.png', 1010, 288, 120, pStopsAshen, 1.0, true);
    },
    barrier: async (c) => {
      const strip = await stripOf('ashT4', ['catacombs_0', 'catacombs_1', 'catacombs_2', 'catacombs_3'], stopsAshen, 1.0);
      await ringWall(c, strip, ashWall);
    },
    torches: async (c) => { for (const d of [218, 322]) await topTorch(c, d, { wall: ashWall }); } });

  // ---- FROZEN PASS
  const exterior = await loadImage(BG + 'castle/untitled folder/exterior-parallaxBG1.png');
  const frWall = { height: 32, merlons: false, rough: 11, cap: 9, frontDark: 0.38, lightRGB: '195,225,255', topLight: 'rgba(200,235,255,0.30)', backTint: 'rgba(150,200,255,0.10)' };
  await comp('frozen-bg', async (c) => { await tile(c, exterior, 3, -140, -160); }, stopsFrozen, 'frozen', {
    sky: ['#080d16', '#101c2e'], glow: [900, 190, 'rgba(120,180,255,0.16)', 380], haze: 'rgba(6,10,16,0.5)',
    fg: async (c) => {
      await prop(c, 'frTree', BR + 'tree.png', 74, 330, 150, pStopsFrozen, 1.0, true);
      await prop(c, 'frCastle', BR + 'castle.png', 216, 330, 290, pStopsFrozen, 1.0);
      await prop(c, 'frHouse1', BR + 'house.png', 360, 316, 160, pStopsFrozen, 1.0);
      await prop(c, 'frTree2', BR + 'tree.png', 1212, 322, 140, pStopsFrozen, 1.0);
      await prop(c, 'frHouse2', BR + 'house.png', 1146, 338, 200, pStopsFrozen, 1.0, true);
      await prop(c, 'frCol1', DC2 + 'crumbled_column_1.png', 462, 276, 160, pStopsFrozen, 1.0);
      await prop(c, 'frCol2', DC2 + 'crumbled_column_5.png', 818, 274, 160, pStopsFrozen, 1.0, true);
      await prop(c, 'frStat', DC2 + 'statue_angel.png', 632, 264, 160, pStopsFrozen, 1.0);
      await prop(c, 'frTree3', BR + 'tree.png', 534, 316, 100, pStopsFrozen, 1.0, true);
      await prop(c, 'frTree4', BR + 'tree.png', 1006, 312, 100, pStopsFrozen, 1.0);
    },
    barrier: async (c) => {
      const strip = await stripOf('frT4', ['lair_0_new', 'lair_1_new', 'lair_2_new', 'lair_3_new'], stopsFrozen, 0.7);
      await ringWall(c, strip, frWall);
    },
    torches: async (c) => { for (const d of [225, 315]) await topTorch(c, d, { wall: frWall }); } });

  // ---- DROWNED HALL
  const under = await loadImage(BG + 'underwater/underwater-diving-files/PNG/environment/background.png');
  const drWall = { height: 32, merlons: false, rough: 10, cap: 9, frontDark: 0.40, lightRGB: '160,240,225', topLight: 'rgba(140,245,225,0.26)', backTint: 'rgba(90,230,205,0.10)' };
  await comp('drowned-bg', async (c) => { await tile(c, under, 4, -250, -420); }, stopsDrowned, 'drowned', {
    sky: ['#04100f', '#0b2a28'], glow: [640, 60, 'rgba(80,200,180,0.18)', 520], haze: 'rgba(4,14,13,0.5)',
    fg: async (c) => {
      const town = await gradedSprite('drTown', [NT + 'night-town-background-town.png'], null, pStopsDrowned, 1.0);
      c.imageSmoothingEnabled = false;
      for (let x = 24; x < W; x += 512) c.drawImage(town, 0, 0, 512, 99, x, 140, 512, 99);
      await prop(c, 'drCastle', BR + 'castle.png', 705, 256, 300, pStopsDrowned, 1.0);
      await prop(c, 'drTree', BR + 'tree.png', 985, 264, 130, pStopsDrowned, 1.0, true);
      await prop(c, 'drCol1', DC2 + 'crumbled_column_3.png', 492, 248, 160, pStopsDrowned, 1.0);
      await prop(c, 'drCol2', DC2 + 'crumbled_column_6.png', 872, 244, 160, pStopsDrowned, 1.0, true);
      await prop(c, 'drStat', DC2 + 'statue_mermaid.png', 628, 236, 160, pStopsDrowned, 1.0);
      await prop(c, 'drStat2', DC2 + 'statue_hydra.png', 1082, 356, 160, pStopsDrowned, 1.0);
      await prop(c, 'drStat3', DC2 + 'statue_naga.png', 190, 356, 160, pStopsDrowned, 1.0, true);
    },
    barrier: async (c) => {
      const strip = await stripOf('drT4', ['shoals_wall_1', 'shoals_wall_2', 'shoals_wall_3', 'shoals_wall_4'], stopsDrowned, 0.72);
      await ringWall(c, strip, drWall);
    },
    torches: async (c) => { for (const d of [225, 315]) await topTorch(c, d, { wall: drWall }); } });

  // ---- DOOMSPIRE
  const wbg = await loadImage(BG + 'warped/warped-files/PNG/environment/layers/background.png');
  const wmid = await loadImage(BG + 'warped/warped-files/PNG/environment/layers/middleground.png');
  const dmWall = { height: 34, merlons: true, period: 52, merlonW: 30, merlonH: 9, rough: 3, cap: 8, frontDark: 0.34, lightRGB: '255,180,130', topLight: 'rgba(255,180,130,0.20)', backTint: 'rgba(255,160,110,0.08)', detail: 'doom', broken: true };
  await comp('doom-bg', async (c) => {
    c.imageSmoothingEnabled = false;
    for (let x = -40; x < W; x += wbg.width * 5) c.drawImage(wbg, 0, 0, wbg.width, wbg.height, x, -30, wbg.width * 5, wbg.height * 5);
    c.drawImage(wmid, 0, 0, wmid.width, wmid.height, -40, -40, wmid.width * 5, wmid.height * 5);
    c.fillStyle = 'rgba(0,0,0,0.42)'; c.fillRect(0, 0, W, H);
  }, stopsDoom, 'doom', {
    gamma: 0.3, sky: ['#070202', '#030101'], glow: [640, 600, 'rgba(200,70,25,0.06)', 380], haze: 'rgba(4,2,2,0.75)',
    fg: async (c) => {
      await prop(c, 'dmCastle', BR + 'castle.png', 640, 232, 520, pStopsDoom, 1.0);
      await prop(c, 'dmCol1', DC2 + 'crumbled_column.png', 468, 210, 120, pStopsDoom, 1.0);
      await prop(c, 'dmCol2', DC2 + 'crumbled_column_2.png', 816, 208, 120, pStopsDoom, 1.0, true);
      await prop(c, 'dmStat', DC2 + 'statue_demonic_bust.png', 600, 214, 120, pStopsDoom, 1.0);
      await prop(c, 'dmStat2', DC2 + 'statue_cerebov.png', 700, 218, 120, pStopsDoom, 1.0);
      await prop(c, 'dmStat3', DC2 + 'statue_iron.png', 250, 330, 160, pStopsDoom, 1.0);
      await prop(c, 'dmStat4', DC2 + 'statue_iron.png', 1034, 330, 160, pStopsDoom, 1.0, true);
    },
    barrier: async (c) => {
      const strip = await stripOf('doomT4', ['hell_1', 'hell_2', 'hell_3', 'hell_2'], stopsDoom, 0.85);
      await ringWall(c, strip, dmWall);
    } });

  // ---- STORM-HOWE
  const stWall = { height: 32, merlons: false, rough: 10, cap: 9, frontDark: 0.42, lightRGB: '215,225,240', topLight: 'rgba(215,225,240,0.22)', backTint: 'rgba(190,205,225,0.07)' };
  await comp('storm-bg', async (c) => {
    c.imageSmoothingEnabled = false;
    const rc = createCanvas(512, 224), r = rc.getContext('2d');
    r.imageSmoothingEnabled = false;
    const tileX = (im, y) => { for (let x = 0; x < 512; x += im.width) r.drawImage(im, x, y); };
    tileX(ntSky, 0); tileX(ntClouds, 0); tileX(ntMount, 0); tileX(ntLights, 0);
    tileX(ntForest, 128); tileX(ntFar, 144);
    r.drawImage(ntTown, 0, 125);
    c.imageSmoothingEnabled = false;
    c.drawImage(rc, 0, 0, 512, 224, -128, 384 - 672, 1536, 672);
  }, stopsStorm, 'storm', {
    sky: ['#07090d', '#151c28'], haze: 'rgba(7,9,13,0.45)',
    fg: async (c) => {
      await prop(c, 'stIdol1', DC2 + 'orcish_idol_new.png', 462, 274, 160, pStopsStorm, 1.0);
      await prop(c, 'stIdol2', DC2 + 'orcish_idol_new.png', 818, 272, 160, pStopsStorm, 1.0, true);
      await prop(c, 'stCol1', DC2 + 'crumbled_column_4.png', 556, 278, 160, pStopsStorm, 1.0);
      await prop(c, 'stCol2', DC2 + 'crumbled_column_1.png', 726, 276, 160, pStopsStorm, 1.0, true);
      await prop(c, 'stStat', DC2 + 'statue_ancient_hero.png', 642, 266, 160, pStopsStorm, 1.0);
    },
    barrier: async (c) => {
      const strip = await stripOf('stT4', ['orc_4', 'orc_5', 'orc_6', 'orc_7'], stopsStorm, 0.6);
      await ringWall(c, strip, stWall);
    },
    torches: async (c) => { for (const d of [225, 315]) await topTorch(c, d, { wall: stWall }); } });

  console.log('wrote arena backgrounds');
})();
