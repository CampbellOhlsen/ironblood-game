'use strict';

// Round 9: approved owner-supplied crest wired in as logo, menu centrepiece,
// page icon, install icons and apple-touch icon. All sizes come from the exact
// source PNG with nearest-neighbour image operations only.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.resolve(__dirname, '..');
const sourceRel = 'assets/ironblood-crest-option1.png';
const sourceHash = 'ab4ac580ea428b5f1f6026d0b53949b5608678b2840e83f7864649f54ed653f9';
const logoSizes = [1024, 512, 192, 64, 32];

function readFile(rel) {
  return fs.readFileSync(path.join(root, rel));
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function parsePng(buf) {
  assert.equal(buf.slice(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG signature');
  let off = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.slice(off + 4, off + 8).toString('ascii');
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  assert.equal(bitDepth, 8, '8-bit PNG');
  assert.ok(colorType === 6 || colorType === 2, 'RGB or RGBA PNG');
  assert.equal(interlace, 0, 'non-interlaced PNG');
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const pixels = Buffer.alloc(stride * height);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const row = raw.slice(pos, pos + stride);
    pos += stride;
    const out = pixels.slice(y * stride, (y + 1) * stride);
    const prev = y > 0 ? pixels.slice((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      } else assert.equal(filter, 0, 'valid PNG filter');
      out[i] = v & 255;
    }
  }
  return {
    width, height, bpp, pixels,
    alpha(x, y) { return this.bpp === 4 ? this.pixels[(y * this.width + x) * 4 + 3] : 255; },
    pixel(x, y) {
      const i = (y * this.width + x) * this.bpp;
      if (this.bpp === 3) return [this.pixels[i], this.pixels[i + 1], this.pixels[i + 2], 255];
      return [this.pixels[i], this.pixels[i + 1], this.pixels[i + 2], this.pixels[i + 3]];
    }
  };
}

function alphaBBox(png, threshold = 10) {
  let x0 = png.width, y0 = png.height, x1 = 0, y1 = 0, found = false;
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      if (png.alpha(x, y) > threshold) {
        found = true;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return found ? { x0, y0, x1: x1 + 1, y1: y1 + 1 } : null;
}

function parseIco(buf) {
  assert.equal(buf.readUInt16LE(0), 0, 'ICO reserved');
  assert.equal(buf.readUInt16LE(2), 1, 'ICO type');
  const count = buf.readUInt16LE(4);
  const entries = [];
  for (let i = 0; i < count; i++) {
    const off = 6 + i * 16;
    entries.push({
      width: buf[off] || 256,
      height: buf[off + 1] || 256,
      bitCount: buf.readUInt16LE(off + 6),
      bytes: buf.readUInt32LE(off + 8),
      offset: buf.readUInt32LE(off + 12)
    });
  }
  return entries;
}

test('approved crest source is the exact owner file', () => {
  const buf = readFile(sourceRel);
  assert.equal(buf.length, 1244377, 'source byte size');
  assert.equal(sha256(buf), sourceHash, 'source SHA-256');
  const png = parsePng(buf);
  assert.equal(png.width, 1024, 'source width');
  assert.equal(png.height, 1024, 'source height');
});

test('crest logo files exist at 1024, 512, 192, 64 and 32 px with transparent cut-out and glow', () => {
  for (const size of logoSizes) {
    const rel = 'assets/logo-' + size + '.png';
    assert.ok(fs.existsSync(path.join(root, rel)), rel + ' exists');
    const png = parsePng(readFile(rel));
    assert.equal(png.width, size, rel + ' width');
    assert.equal(png.height, size, rel + ' height');
    assert.equal(png.alpha(0, 0), 0, rel + ' transparent corner');
    assert.equal(png.alpha(size - 1, size - 1), 0, rel + ' transparent corner');
  }
  const png = parsePng(readFile('assets/logo-1024.png'));
  const bbox = alphaBBox(png);
  assert.ok(bbox, 'visible crest pixels');
  const left = bbox.x0, right = 1024 - bbox.x1, top = bbox.y0, bottom = 1024 - bbox.y1;
  for (const m of [left, right, top, bottom]) {
    assert.ok(m >= 8 && m <= 64, 'small crest margin: ' + [left, right, top, bottom].join(','));
  }
  assert.ok(Math.abs(left - right) <= 2, 'even left/right margin: ' + left + '/' + right);
  assert.ok(Math.abs(top - bottom) <= 2, 'even top/bottom margin: ' + top + '/' + bottom);
  let opaque = 0, semi = 0, redGlow = 0;
  for (let i = 0; i < png.pixels.length; i += 4) {
    const r = png.pixels[i], g = png.pixels[i + 1], b = png.pixels[i + 2], a = png.pixels[i + 3];
    if (a === 255) opaque++;
    else if (a > 0) {
      semi++;
      if (a < 240 && r > g * 2 && r > b * 2) redGlow++;
    }
  }
  assert.ok(opaque > 200000, 'opaque crest body kept');
  assert.ok(semi > 5000, 'red rim glow kept outside the rim');
  assert.ok(redGlow > 1000, 'soft red rim glow pixels kept');
});

test('smaller crest logos are exact nearest-neighbour resizes of the 1024px file', () => {
  const base = parsePng(readFile('assets/logo-1024.png'));
  for (const size of [512, 64, 32]) {
    const small = parsePng(readFile('assets/logo-' + size + '.png'));
    const step = 1024 / size;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const got = small.pixel(x, y);
        const sx = Math.min(1023, Math.floor((x + 0.5) * step));
        const sy = Math.min(1023, Math.floor((y + 0.5) * step));
        const want = base.pixel(sx, sy);
        if (got[3] !== want[3] || (want[3] > 0 && (got[0] !== want[0] || got[1] !== want[1] || got[2] !== want[2]))) {
          assert.fail('logo-' + size + ' pixel ' + x + ',' + y + ' is not nearest neighbour');
        }
      }
    }
  }
});

test('favicon.ico carries 16, 32 and 48 px crest images and PNG favicon matches the 32px logo', () => {
  const ico = readFile('favicon.ico');
  const entries = parseIco(ico);
  assert.deepEqual(entries.map((e) => e.width).sort((a, b) => a - b), [16, 32, 48], 'ICO sizes');
  assert.deepEqual(entries.map((e) => e.height).sort((a, b) => a - b), [16, 32, 48], 'ICO sizes');
  const base = parsePng(readFile('assets/logo-1024.png'));
  for (const e of entries) {
    assert.equal(e.bitCount, 32, '32-bit ICO frame ' + e.width);
    const data = ico.slice(e.offset, e.offset + e.bytes);
    assert.equal(data.readUInt32LE(0), 40, 'BMP header ' + e.width);
    assert.equal(data.readInt32LE(4), e.width, 'BMP width ' + e.width);
    assert.equal(data.readInt32LE(8), e.height * 2, 'BMP height incl mask ' + e.width);
    assert.equal(data.readUInt16LE(14), 32, 'BMP 32-bit ' + e.width);
    const pixels = data.slice(40, 40 + e.width * e.height * 4);
    const alphaAt = (x, y) => pixels[((e.height - 1 - y) * e.width + x) * 4 + 3];
    assert.equal(alphaAt(0, 0), 0, 'transparent ICO corner ' + e.width);
    assert.equal(alphaAt(e.width - 1, e.height - 1), 0, 'transparent ICO corner ' + e.width);
    if (e.width === 16 || e.width === 32) {
      const step = 1024 / e.width;
      for (let y = 0; y < e.height; y += Math.max(1, Math.floor(e.height / 8))) {
        for (let x = 0; x < e.width; x += Math.max(1, Math.floor(e.width / 8))) {
          const sx = Math.min(1023, Math.floor((x + 0.5) * step));
          const sy = Math.min(1023, Math.floor((y + 0.5) * step));
          assert.equal(alphaAt(x, y), base.alpha(sx, sy), 'ICO pixel matches nearest parent at ' + e.width);
        }
      }
    }
  }
  const favPng = readFile('favicon-32x32.png');
  assert.deepEqual(parsePng(favPng).width, 32);
  assert.equal(parsePng(favPng).height, 32);
  assert.equal(sha256(favPng), sha256(readFile('assets/logo-32.png')), 'PNG favicon is the 32px crest');
});

test('manifest, page icon, apple-touch icon and menu reference the new crest and not the old emblem', () => {
  const manifest = JSON.parse(readFile('manifest.webmanifest').toString('utf8'));
  for (const icon of manifest.icons) {
    assert.ok(icon.src === 'assets/logo-512.png' || icon.src === 'assets/logo-192.png', 'crest manifest icon: ' + icon.src);
    assert.equal(icon.type, 'image/png');
    const size = icon.sizes.split('x')[0];
    assert.equal(icon.src, 'assets/logo-' + size + '.png', 'manifest icon path matches size');
  }
  for (const size of ['192x192', '512x512']) {
    assert.ok(manifest.icons.some((i) => i.sizes === size && i.purpose === 'any'), 'manifest any ' + size);
    assert.ok(manifest.icons.some((i) => i.sizes === size && i.purpose === 'maskable'), 'manifest maskable ' + size);
  }
  assert.ok(!JSON.stringify(manifest).includes('emblem-vikings'), 'old emblem removed from manifest');

  const html = readFile('index.html').toString('utf8');
  assert.match(html, /<link rel="icon" href="favicon\.ico" sizes="16x16 32x32 48x48">/);
  assert.match(html, /<link rel="icon" type="image\/png" sizes="32x32" href="favicon-32x32\.png">/);
  assert.match(html, /<link rel="apple-touch-icon" sizes="192x192" href="assets\/logo-192\.png">/);
  assert.match(html, /<img class="menu-emblem" src="assets\/logo-1024\.png" alt="Ironblood crest" width="1024" height="1024" draggable="false">/);
  assert.ok(!html.includes('emblem-vikings'), 'old emblem removed from index.html');
  assert.ok(!html.includes('data:image/svg+xml'), 'old inline SVG favicon removed');
  assert.ok(!/property="og:image"|name="twitter:image"/.test(html), 'no separate social preview image exists to replace');
  assert.equal((html.match(/assets\/logo-1024\.png/g) || []).length, 1, 'crest menu image used once');
});

test('no code redraws, traces or regenerates the crest', () => {
  const forbidden = /(ironblood-crest|logo-(?:1024|512|192|64|32)|emblem-vikings)/i;
  const drawCall = /(?:drawImage|putImageData|createImageData|ImageData|fillRect|clearRect|beginPath|(?:^|[^a-z])arc\s*\(|createElement\s*\(\s*['"]canvas|getContext\s*\(\s*['"]2d)/i;
  const redraw = /(?:draw|redraw|trace|recreate|regenerate|generate|illustrate|approximate)[\s\S]{0,80}(?:crest|logo|emblem)|(?:crest|logo|emblem)[\s\S]{0,80}(?:draw|redraw|trace|recreate|regenerate|generate)/i;

  function walk(dir, out = []) {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) walk(full, out);
      else out.push(full);
    }
    return out;
  }

  const jsFiles = walk(path.join(root, 'js')).filter((f) => f.endsWith('.js') && !f.includes(path.sep + 'vendor' + path.sep));
  for (const file of jsFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(root, file);
    assert.ok(!forbidden.test(src), 'crest asset not drawn by JS: ' + rel);
    assert.ok(!(drawCall.test(src) && redraw.test(src)), 'no JS crest drawing in ' + rel);
  }
  const css = readFile('style.css').toString('utf8');
  assert.ok(!/url\([^)]*(?:crest|logo-|emblem-vikings)/i.test(css), 'crest is an HTML image, not a CSS drawing');
  const html = readFile('index.html').toString('utf8');
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i.test(html), 'index.html has no inline drawing script');
  assert.ok(!/drawImage|putImageData|createElement\s*\(\s*['"]canvas/i.test(html), 'index.html does not draw the crest');
  const toolFiles = walk(path.join(root, 'tools'));
  for (const file of toolFiles) {
    const rel = path.relative(root, file);
    assert.ok(!/crest|logo-(?:1024|512|192|64|32)/i.test(path.basename(file)), 'no crest drawing/generation tool: ' + rel);
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(!redraw.test(src), 'no crest regeneration code in ' + rel);
  }
  for (const rel of ['process_crest.py', 'make_crest.py', 'make_assets.py', 'draw_crest.py']) {
    assert.ok(!fs.existsSync(path.join(root, rel)), 'no crest generator at repo root: ' + rel);
  }
});

test('AGENTS.md keeps the approved-logo rule', () => {
  const agents = readFile('AGENTS.md').toString('utf8');
  assert.ok(agents.includes('The IRONBLOOD logo and crest are approved art supplied by the owner as files. Always use the existing logo asset files as they are. Never redraw, trace, regenerate or recreate the logo or emblem with code, shapes or image generation. If a size is missing, resize the approved file with nearest neighbour. If a logo file is missing, stop and ask.'));
});
