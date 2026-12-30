#!/usr/bin/env node
/* Muted sprite grade tool (HANDOFF A3).
 *
 * Bakes the 40%-softer muted grade into every player, enemy and boss body
 * sprite sheet. Shapes, pixels, frames and alpha masks stay identical; only
 * visible RGB values change. The grade is the exact formula from HANDOFF.md:
 *   l = .299r + .587g + .114b
 *   c = c + (l - c) * .33
 *   target = (min(255,l*1.036+3.6), min(255,l*.97+1.2), min(255,l*.88))
 *   c = c * .832 + target * .168
 *   c = (c - 118) * .94 + 118 - 2.4 (blue -3), clamp 0..255
 *
 * Usage:
 *   node tools/mute_sprites.js --write [--orig-dir DIR]
 *       Read original sheets from DIR (default /tmp/ib18/orig-sprites), bake
 *       the muted copies over assets/sprites/**, and refresh
 *       assets/sprites/muted-manifest.json. Does not re-mute an original in
 *       DIR, so it is safe to run again after replacing a sheet.
 *   node tools/mute_sprites.js --check
 *       Pure Node check (no canvas dependency): every graded sheet must match
 *       its recorded dimensions, frame count and alpha mask, and must hold
 *       the staged muted RGB pixels.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const SPR = path.join(ROOT, 'assets', 'sprites');
const MANIFEST = path.join(SPR, 'muted-manifest.json');
const ENEMY_MANIFEST = path.join(SPR, 'enemies', 'manifest.json');
const DEFAULT_ORIG = '/tmp/ib18/orig-sprites';

function targetList() {
  const dataText = fs.readFileSync(path.join(ROOT, 'js', 'sprites.js'), 'utf8');
  const DATA = JSON.parse(dataText.match(/var DATA = (\{[\s\S]*?\});/)[1]);
  const EN = JSON.parse(fs.readFileSync(ENEMY_MANIFEST, 'utf8'));
  const targets = [];
  const root = fs.readdirSync(SPR).filter(f => f.endsWith('.png')).sort();
  for (const f of root) {
    const key = f.replace(/\.png$/, '');
    let meta = DATA[key];
    if (!meta && key === 'sigrun_sword_base') meta = { cw: 90, ch: 65 };
    if (!meta) throw new Error('no sprite metadata for ' + f);
    targets.push({ rel: f, abs: path.join(SPR, f), cw: meta.cw, ch: meta.ch, group: DATA[key] ? 'character' : 'source' });
  }
  const enDir = path.join(SPR, 'enemies');
  const enemies = fs.readdirSync(enDir).filter(f => f.endsWith('.png')).sort();
  for (const f of enemies) {
    const key = f.replace(/\.png$/, '');
    const meta = EN[key];
    if (!meta) throw new Error('no enemy metadata for ' + f);
    targets.push({ rel: 'enemies/' + f, abs: path.join(enDir, f), cw: meta.cw, ch: meta.ch, group: 'enemy' });
  }
  const candDir = path.join(SPR, 'candidates');
  if (fs.existsSync(candDir)) {
    for (const f of fs.readdirSync(candDir).filter(n => n.endsWith('.png')).sort()) {
      targets.push({ rel: 'candidates/' + f, abs: path.join(candDir, f), cw: 90, ch: 65, group: 'candidate' });
    }
  }
  return targets;
}

function mutePixel(r, g, b) {
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  let nr = r + (l - r) * 0.33, ng = g + (l - g) * 0.33, nb = b + (l - b) * 0.33;
  const tr = Math.min(255, l * 1.036 + 3.6), tg = Math.min(255, l * 0.97 + 1.2), tb = Math.min(255, l * 0.88);
  nr = nr * 0.832 + tr * 0.168; ng = ng * 0.832 + tg * 0.168; nb = nb * 0.832 + tb * 0.168;
  const c = 0.94, m = 118;
  nr = (nr - m) * c + m - 2.4; ng = (ng - m) * c + m - 2.4; nb = (nb - m) * c + m - 3;
  return [Math.max(0, Math.min(255, nr)), Math.max(0, Math.min(255, ng)), Math.max(0, Math.min(255, nb))];
}

function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function alphaHash(p) { return sha(Buffer.from(p.filter((_, i) => i % 4 === 3))); }
function visibleRgbHash(p) {
  const out = [];
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 8) continue;
    out.push(p[i], p[i + 1], p[i + 2]);
  }
  return sha(Buffer.from(out));
}

/* ---- tiny PNG reader (8-bit RGBA non-interlaced) for --check ---- */
function decodePng(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG: ' + file);
  let pos = 8, w = 0, h = 0, depth = 0, ctype = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; ctype = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (depth !== 8 || ctype !== 6 || interlace !== 0) throw new Error(`unsupported PNG format in ${file}: depth=${depth} type=${ctype} interlace=${interlace}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * 4, out = Buffer.alloc(stride * h);
  let rp = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[rp++];
    for (let x = 0; x < stride; x++) {
      const v = raw[rp++];
      const a = x >= 4 ? out[y * stride + x - 4] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = (x >= 4 && y > 0) ? out[(y - 1) * stride + x - 4] : 0;
      let o;
      if (filter === 0) o = v;
      else if (filter === 1) o = v + a;
      else if (filter === 2) o = v + b;
      else if (filter === 3) o = v + ((a + b) >> 1);
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        o = v + (pa <= pb && pa <= pc ? a : (pb <= pc ? b : c));
      } else throw new Error('bad PNG filter ' + filter);
      out[y * stride + x] = o & 255;
    }
  }
  return { w, h, pixels: out };
}

function runCheck() {
  if (!fs.existsSync(MANIFEST)) { console.error('missing ' + MANIFEST); process.exit(1); }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const targets = targetList();
  let errors = 0;
  for (const t of targets) {
    const e = manifest.files[t.rel];
    if (!e) { console.error('not in manifest: ' + t.rel); errors++; continue; }
    const img = decodePng(t.abs);
    const px = img.pixels;
    const frames = e.ch ? img.h / e.ch : 0;
    if (img.w !== e.w || img.h !== e.h) { console.error(`${t.rel}: size ${img.w}x${img.h} != ${e.w}x${e.h}`); errors++; continue; }
    if (!Number.isInteger(frames) || frames !== e.frames) { console.error(`${t.rel}: frames ${frames} != ${e.frames}`); errors++; }
    if (alphaHash(px) !== e.alphaSha256) { console.error(`${t.rel}: alpha mask changed`); errors++; }
    if (visibleRgbHash(px) !== e.mutedRgbSha256) { console.error(`${t.rel}: not the baked muted grade`); errors++; }
    if (e.origRgbSha256 === e.mutedRgbSha256) { console.error(`${t.rel}: grade did not change any visible pixel`); errors++; }
  }
  const extra = Object.keys(manifest.files).filter(k => !targets.some(t => t.rel === k));
  if (extra.length) { console.error('manifest has stale entries: ' + extra.join(', ')); errors++; }
  if (errors) { console.error(`muted sprite check FAILED (${errors} errors)`); process.exit(1); }
  console.log(`muted sprite check OK: ${targets.length} sheets match dimensions, frame count, alpha mask and muted grade`);
}

async function runWrite(origDir) {
  const { createCanvas, loadImage } = require(process.env.NAPI_CANVAS || '@napi-rs/canvas');
  fs.mkdirSync(origDir, { recursive: true });
  const manifestPath = MANIFEST;
  let manifest = { formula: 'HANDOFF A3 muted grade', files: {} };
  if (fs.existsSync(manifestPath)) {
    try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); manifest.files = manifest.files || {}; } catch (err) { /* rebuild */ }
  }
  const targets = targetList();
  for (const t of targets) {
    const backup = path.join(origDir, t.rel);
    if (!fs.existsSync(backup)) {
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      fs.copyFileSync(t.abs, backup);
    }
    const img = await loadImage(backup);
    const cw = t.cw, ch = t.ch;
    const cv = createCanvas(img.width, img.height), c = cv.getContext('2d');
    c.drawImage(img, 0, 0);
    const im = c.getImageData(0, 0, img.width, img.height), p = im.data;
    const orig = Buffer.from(p);
    for (let i = 0; i < p.length; i += 4) {
      if (p[i + 3] < 8) continue;
      // Pure white hit-flash silhouette frames stay bright (an effect cue).
      if (p[i] === 255 && p[i + 1] === 255 && p[i + 2] === 255) continue;
      const o = mutePixel(p[i], p[i + 1], p[i + 2]);
      p[i] = o[0]; p[i + 1] = o[1]; p[i + 2] = o[2];
    }
    c.putImageData(im, 0, 0);
    fs.writeFileSync(t.abs, cv.toBuffer('image/png'));
    // Re-read the written file with the same pure decoder used by --check.
    const written = decodePng(t.abs);
    const frames = written.h / ch;
    if (!Number.isInteger(frames)) throw new Error(`${t.rel}: height ${written.h} is not a whole number of ${ch}px frames`);
    manifest.files[t.rel] = {
      w: written.w, h: written.h, cw, ch, frames,
      alphaSha256: alphaHash(written.pixels),
      origRgbSha256: visibleRgbHash(orig),
      mutedRgbSha256: visibleRgbHash(written.pixels)
    };
    console.log(`muted ${t.rel} (${written.w}x${written.h}, ${frames} frames)`);
  }
  // Refresh manifest with a stable key order.
  const ordered = {};
  for (const t of targets) ordered[t.rel] = manifest.files[t.rel];
  fs.writeFileSync(MANIFEST, JSON.stringify({ formula: manifest.formula, files: ordered }, null, 1) + '\n');
  console.log(`wrote ${MANIFEST}`);
}

(async () => {
  const args = process.argv.slice(2);
  if (args.includes('--write')) {
    const i = args.indexOf('--orig-dir');
    await runWrite(i >= 0 && args[i + 1] ? args[i + 1] : DEFAULT_ORIG);
  } else if (args.includes('--check')) {
    runCheck();
  } else {
    console.log('usage: node tools/mute_sprites.js --write [--orig-dir DIR] | --check');
  }
})().catch(err => { console.error(err && err.stack || err); process.exit(1); });
