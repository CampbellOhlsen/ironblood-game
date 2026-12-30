// Builds the five plain arena floor images (variation C) used by bg_final17.
// Source packs are not vendored; set IB_FLOORS to a folder with src/ packs as in HANDOFF.md.
const fs = require('fs');
const path = require('path');
const { createCanvas } = require(process.env.NAPI_CANVAS || '@napi-rs/canvas');
const BASE = process.env.IB_FLOORS || '/tmp/ib18/work/ib-floors';
const OUT = path.join(BASE, 'out-ingame');
fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720, CX = 640, CY = 462, RX = 560, RY = 224;

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgb = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const ARENAS = [
  { id: 'ashen', seed: 11, grout: '#140b08', tiles: ['#2a1a13', '#342118', '#3c251a', '#472b1d', '#301e16'],
    hi: '#7a4a2c', shade: '#100806', spot: '#ff8a45', ring: '#7c2419', top: 'round', bottom: 'skull' },
  { id: 'frozen', seed: 21, grout: '#0b131e', tiles: ['#1c2a3c', '#22364c', '#2a4059', '#314a66', '#253a52'],
    hi: '#6b93b5', shade: '#0a121d', spot: '#8fd8ff', ring: '#7c2419', top: 'skull', bottom: 'round' },
  { id: 'drowned', seed: 31, grout: '#071615', tiles: ['#143432', '#1a413d', '#204c47', '#275852', '#183b38'],
    hi: '#5aa89a', shade: '#061413', spot: '#5fe0c8', ring: '#7c2419', top: 'round', bottom: 'skull' },
  { id: 'doom', seed: 41, grout: '#120606', tiles: ['#2b1110', '#361513', '#401916', '#4b1d19', '#321312'],
    hi: '#87412c', shade: '#0d0404', spot: '#ff6a3a', ring: '#7c2419', top: null, bottom: 'round' },
  { id: 'storm', seed: 51, grout: '#0c1016', tiles: ['#202832', '#29333f', '#313d4b', '#3a4757', '#252e39'],
    hi: '#7e8fa2', shade: '#0a0e13', spot: '#f2c94c', ring: '#7c2419', top: null, bottom: 'skull' }
];

function drawFloor(a) {
  const S = 3, lw = Math.ceil(W / S), lh = Math.ceil(H / S);
  const low = createCanvas(lw, lh), lc = low.getContext('2d');
  lc.imageSmoothingEnabled = false;
  const cx = CX / S, cy = CY / S + 10 / S, rx = (RX + 18) / S, ry = (RY + 16) / S;
  const r = rng(a.seed);
  lc.save();
  lc.beginPath(); lc.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); lc.clip();
  lc.fillStyle = a.grout; lc.fillRect(0, 0, lw, lh);
  // Paver courses laid in the floor perspective.
  const rowH = 5, colW = 11;
  const tiles = a.tiles.map(hex), hi = hex(a.hi), shade = hex(a.shade), grout = hex(a.grout);
  let y = 0, row = 0;
  while (y < lh + rowH) {
    const off = (row % 2) * (colW >> 1) + (r() * 3 | 0);
    for (let x = -colW; x < lw + colW; x += colW) {
      const bx = x + off, by = y;
      const base = tiles[(r() * tiles.length) | 0];
      const v = (r() - .5) * 10;
      const col = [base[0] + v, base[1] + v, base[2] + v];
      lc.fillStyle = rgb(col);
      lc.fillRect(Math.round(bx) + 1, by + 1, colW - 1, rowH - 1);
      lc.fillStyle = rgb(mix(col, hi, .24 + r() * .10));
      lc.fillRect(Math.round(bx) + 1, by + 1, colW - 1, 1);
      lc.fillStyle = rgb(mix(col, shade, .50));
      lc.fillRect(Math.round(bx) + 1, by + rowH - 1, colW - 1, 1);
      if (r() < .16) { lc.fillStyle = rgb(mix(col, shade, .40)); lc.fillRect(Math.round(bx) + 2 + (r() * (colW - 5) | 0), by + 2 + (r() * 2 | 0), 1, 1); }
      lc.fillStyle = rgb(grout);
      lc.fillRect(Math.round(bx), by, 1, 1); lc.fillRect(Math.round(bx) + colW - 1, by, 1, 1);
    }
    y += rowH; row++;
  }
  // Perspective light: soft central wash and dark rim.
  const g = lc.createRadialGradient(cx, cy - 4, 10, cx, cy, rx * 1.06);
  const sp = hex(a.spot);
  g.addColorStop(0, `rgba(${sp[0]},${sp[1]},${sp[2]},0.20)`);
  g.addColorStop(.55, `rgba(${sp[0]},${sp[1]},${sp[2]},0.07)`);
  g.addColorStop(.84, 'rgba(0,0,0,0.20)');
  g.addColorStop(1, 'rgba(0,0,0,0.62)');
  lc.fillStyle = g; lc.fillRect(0, 0, lw, lh);
  // Centre warm pool inside the red ring.
  lc.save();
  lc.globalCompositeOperation = 'screen';
  const g2 = lc.createRadialGradient(cx, cy, 2, cx, cy, rx * .56);
  g2.addColorStop(0, `rgba(${sp[0]},${sp[1]},${sp[2]},0.34)`);
  g2.addColorStop(.6, `rgba(${sp[0]},${sp[1]},${sp[2]},0.11)`);
  g2.addColorStop(1, `rgba(${sp[0]},${sp[1]},${sp[2]},0)`);
  lc.fillStyle = g2; lc.fillRect(0, 0, lw, lh);
  lc.restore();
  // Old blood-red arena ring and a faint inner line, matching the gameplay ring alignment.
  lc.save();
  lc.lineCap = 'round';
  const rcx = cx, rcy = cy + 1.3, rrx = 82, rry = 32.5;
  lc.strokeStyle = 'rgba(0,0,0,0.62)'; lc.lineWidth = 2.8;
  lc.beginPath(); lc.ellipse(rcx, rcy + 0.8, rrx, rry, 0, 0, Math.PI * 2); lc.stroke();
  lc.strokeStyle = a.ring; lc.lineWidth = 1.45;
  lc.beginPath(); lc.ellipse(rcx, rcy, rrx, rry, 0, 0, Math.PI * 2); lc.stroke();
  lc.strokeStyle = 'rgba(170,52,34,0.30)'; lc.lineWidth = 0.6;
  lc.beginPath(); lc.ellipse(rcx, rcy, rrx - 2.2, rry - 2.0, 0, 0, Math.PI * 2); lc.stroke();
  lc.restore();
  // Four small old floor tokens: two round shield emblems on the back rim and two skull studs
  // at the front rim. They are part of the plain arena floor, in the arena accent.
  const tokenLight = mix(sp, [235, 220, 190], .62);
  const tokenDark = mix(sp, [24, 16, 13], .68);
  function roundToken(tx, ty, sx, sy) {
    lc.fillStyle = 'rgba(0,0,0,0.55)'; lc.beginPath(); lc.ellipse(tx + 1, ty + 1.4, sx + .6, sy + .5, 0, 0, Math.PI * 2); lc.fill();
    lc.fillStyle = rgb(tokenLight); lc.beginPath(); lc.ellipse(tx, ty, sx, sy, 0, 0, Math.PI * 2); lc.fill();
    lc.fillStyle = rgb(tokenDark); lc.beginPath(); lc.ellipse(tx, ty + .3, sx * .58, sy * .56, 0, 0, Math.PI * 2); lc.fill();
    lc.fillStyle = rgb(mix(tokenLight, [255, 245, 220], .5));
    lc.fillRect(Math.round(tx - sx * .35), Math.round(ty - sy * .45), 2, 1);
  }
  function skullToken(tx, ty) {
    lc.fillStyle = 'rgba(0,0,0,0.55)'; lc.beginPath(); lc.ellipse(tx + 1, ty + 1.4, 5, 4, 0, 0, Math.PI * 2); lc.fill();
    lc.fillStyle = rgb(tokenDark); lc.beginPath(); lc.ellipse(tx, ty + .4, 4.4, 3.6, 0, 0, Math.PI * 2); lc.fill();
    lc.fillStyle = rgb(tokenLight); lc.beginPath(); lc.ellipse(tx, ty - .3, 3.8, 3.2, 0, 0, Math.PI * 2); lc.fill();
    lc.fillRect(Math.round(tx - 2.2), Math.round(ty + 1.4), 4.4, 1.6);
    lc.fillStyle = rgb(tokenDark); lc.fillRect(Math.round(tx - 2.2), Math.round(ty - 1.2), 1.5, 1.6); lc.fillRect(Math.round(tx + .9), Math.round(ty - 1.2), 1.5, 1.6);
    lc.fillRect(Math.round(tx - 1.2), Math.round(ty + 2), 1, 1.2); lc.fillRect(Math.round(tx + .4), Math.round(ty + 2), 1, 1.2);
  }
  const drawTok = (kind, dx, dy) => { if (kind === 'round') roundToken(cx + dx, cy + dy, 4.8, 3.8); else if (kind === 'skull') skullToken(cx + dx, cy + dy); };
  if (a.top) { drawTok(a.top, -77, -6); drawTok(a.top, 77, -6); }
  if (a.bottom) { drawTok(a.bottom, -76, 26); drawTok(a.bottom, 76, 26); }
  // Dark rim shade inside the pit.
  lc.strokeStyle = 'rgba(0,0,0,0.62)'; lc.lineWidth = 22;
  lc.beginPath(); lc.ellipse(cx, cy, rx - 3, ry - 3, 0, 0, Math.PI * 2); lc.stroke();
  lc.restore();

  const cv = createCanvas(W, H), c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.drawImage(low, 0, 0, lw * S, lh * S);
  fs.writeFileSync(path.join(OUT, a.id + '-c.png'), cv.toBuffer('image/png'));
}
for (const a of ARENAS) drawFloor(a);
console.log('wrote arena floors');
