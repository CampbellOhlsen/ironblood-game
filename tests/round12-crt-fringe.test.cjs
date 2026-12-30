'use strict';

// Round 12: full-viewport CRT overlay and subtle radial colour fringe.
// Both are on by default, saved with the saga settings, and have their own
// switches in the menu and pause toggle rows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const MARK = 'ROUND 12 — CRT OVERLAY + COLOUR FRINGE';
const section = css.slice(css.indexOf(MARK));
assert.ok(section.length > 2000, 'Round 12 CSS section exists');

function functionSource(name, src) {
  const text = src || game;
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(text);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = text.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
    if (line) { if (c === '\n') line = false; continue; }
    if (block) { if (c === '*' && n === '/') { block = false; i++; } continue; }
    if (quote) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && n === '/') { line = true; i++; continue; }
    if (c === '/' && n === '*') { block = true; i++; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

function fakeClassList() {
  const set = new Set();
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    toggle(c, on) { if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); } else if (on) set.add(c); else set.delete(c); },
    contains(c) { return set.has(c); },
    list() { return Array.from(set); }
  };
}

function fakeButton(id) {
  const label = { textContent: '' };
  return {
    id, label, handlers: [], attrs: {}, title: '', classList: fakeClassList(),
    addEventListener(type, fn) { if (type === 'click') this.handlers.push(fn); },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k]; },
    querySelector(sel) { return sel === '.audio-toggle-label' ? label : null; },
    click() { const e = { prevented: false, preventDefault() { this.prevented = true; } }; for (const fn of this.handlers) fn(e); return e; }
  };
}

test('CRT and colour fringe default on and save as booleans with the saga settings', () => {
  assert.equal(Core.parseSave('{}', {}).crt, true, 'crt defaults on');
  assert.equal(Core.parseSave('{}', {}).fringe, true, 'fringe defaults on');
  const legacy = Core.parseSave(JSON.stringify({ version: 4, name: 'RUNE', class: 'sigrun', highestBoss: 2, blood: false }), {});
  assert.equal(legacy.crt, true, 'old saves without crt turn it on');
  assert.equal(legacy.fringe, true, 'old saves without fringe turn it on');
  const saved = Core.parseSave(JSON.stringify({ crt: false, fringe: true }), {});
  assert.equal(saved.crt, false, 'saved crt off is kept');
  assert.equal(saved.fringe, true, 'saved fringe on is kept');
  const bothOff = Core.parseSave(JSON.stringify({ crt: false, fringe: false }), {});
  assert.equal(bothOff.crt, false);
  assert.equal(bothOff.fringe, false);
  // Wrong types are damaged like blood/volumes, and normalise to on.
  for (const bad of [{ crt: 'no' }, { fringe: 0 }, { crt: 1 }, { fringe: 'off' }]) {
    const res = Core.parseSaveState(JSON.stringify(bad), {});
    assert.equal(res.damaged, true, 'wrong toggle type is damage: ' + JSON.stringify(bad));
    assert.equal(res.value.crt, true, 'bad crt normalises on');
    assert.equal(res.value.fringe, true, 'bad fringe normalises on');
  }
  assert.equal(Core.parseSaveState(JSON.stringify({ crt: false, fringe: false }), {}).damaged, false, 'real booleans are healthy');

  // The live save defaults include both fields, applyParsedSave copies them and a
  // turn round-trip through the save JSON keeps them.
  const ctx = { Core };
  vm.createContext(ctx);
  vm.runInContext(functionSource('defaultSave') + '\n' + functionSource('applyParsedSave') +
    '\nglobalThis.out = defaultSave(); globalThis.parsed = applyParsedSave({ bestScore: 0 }, ' +
    JSON.stringify(Core.parseSave(JSON.stringify({ crt: false, fringe: false, cycle: 2, name: 'RUNE' }), {})) + ');', ctx);
  assert.equal(ctx.out.crt, true, 'defaultSave crt on');
  assert.equal(ctx.out.fringe, true, 'defaultSave fringe on');
  assert.equal(ctx.parsed.crt, false, 'applyParsedSave keeps saved crt off');
  assert.equal(ctx.parsed.fringe, false, 'applyParsedSave keeps saved fringe off');
  const reload = Core.parseSave(JSON.stringify({ version: Core.SAVE_VERSION, crt: false, fringe: false }), {});
  assert.equal(reload.crt, false, 'reloading saved crt off works');
  assert.equal(reload.fringe, false, 'reloading saved fringe off works');
});

test('CRT overlay is one fixed top layer with faint scanlines, vignette, edge shade, roll band and grain', () => {
  // Two full-viewport layers sit after the game stage, and the CRT layer is on top.
  assert.match(html, /<\/main>\s*\n\s*<!-- Full-viewport effects: colour fringe \(under\) and CRT overlay \(topmost, above all UI\)\. -->\s*\n\s*<div id="fringeOverlay" class="fx-overlay" aria-hidden="true"><\/div>/);
  assert.match(html, /<div id="crtOverlay" class="fx-overlay" aria-hidden="true">\s*\n\s*<div class="crt-roll"><\/div>\s*\n\s*<div class="crt-grain"><\/div>\s*\n\s*<\/div>/);
  const crt = /#crtOverlay \{([^}]*)\}/.exec(section);
  assert.ok(crt, '#crtOverlay rule');
  assert.match(crt[1], /position: fixed;/);
  assert.match(crt[1], /inset: 0;/);
  assert.match(crt[1], /z-index: 9999;/);
  assert.match(crt[1], /pointer-events: none;/);
  assert.match(crt[1], /overflow: hidden;/);
  const fringe = /#fringeOverlay \{([^}]*)\}/.exec(section);
  assert.ok(fringe, '#fringeOverlay rule');
  assert.match(fringe[1], /position: fixed;/);
  assert.match(fringe[1], /inset: 0;/);
  assert.match(fringe[1], /z-index: 9998;/);
  assert.match(fringe[1], /pointer-events: none;/);
  // Nothing else in the game has a z-index near the overlay layers.
  const before = css.slice(0, css.indexOf(MARK));
  const maxBefore = Math.max(...Array.from(before.matchAll(/z-index:\s*(\d+)/g)).map(m => Number(m[1])));
  assert.ok(maxBefore < 9998, 'CRT and fringe sit above every other layer (max existing z-index ' + maxBefore + ')');
  const maxAll = Math.max(...Array.from(css.matchAll(/z-index:\s*(\d+)/g)).map(m => Number(m[1])));
  assert.equal(maxAll, 9999, 'CRT overlay is the topmost z-index');
  assert.match(section, /#crtOverlay \* \{ pointer-events: none; \}/);
  assert.match(section, /body\.crt-off #crtOverlay \{ display: none; \}/);
  assert.match(section, /body\.fringe-off #fringeOverlay \{ display: none; \}/);

  // Scanlines: 1px dark line every 3px, black at 18%, CSS gradient (not an image).
  assert.match(crt[1], /repeating-linear-gradient\(to bottom, rgba\(0, 0, 0, 0\.18\) 0px, rgba\(0, 0, 0, 0\.18\) 1px, rgba\(0, 0, 0, 0\) 1px, rgba\(0, 0, 0, 0\) 3px\)/);
  // Vignette: transparent to 55% then black to 38% at the edges.
  assert.match(crt[1], /radial-gradient\(ellipse at center, rgba\(0, 0, 0, 0\) 0%, rgba\(0, 0, 0, 0\) 55%, rgba\(0, 0, 0, 0\.38\) 100%\)/);
  // Soft top and bottom 40px shade to 10% black.
  assert.match(crt[1], /linear-gradient\(to bottom, rgba\(0, 0, 0, 0\.10\) 0px, rgba\(0, 0, 0, 0\) 40px, rgba\(0, 0, 0, 0\) calc\(100% - 40px\), rgba\(0, 0, 0, 0\.10\) 100%\)/);

  // One soft 3.5% white roll band, 10% tall, drifting down over 9 seconds.
  const roll = /#crtOverlay \.crt-roll \{([^}]*)\}/.exec(section);
  assert.ok(roll, 'crt-roll rule');
  assert.match(roll[1], /height: 10vh;/);
  assert.match(roll[1], /rgba\(255, 255, 255, 0\.035\)/);
  assert.match(roll[1], /animation: crtRoll 9s linear infinite;/);
  assert.match(section, /@keyframes crtRoll \{\s*from \{ transform: translate3d\(0, -10vh, 0\); \}\s*to \{ transform: translate3d\(0, 110vh, 0\); \}\s*\}/);

  // Static/tiny grain under 2%, slow drift only (never strobes).
  const grain = /#crtOverlay \.crt-grain \{([^}]*)\}/.exec(section);
  assert.ok(grain, 'crt-grain rule');
  const opacity = parseFloat(/opacity:\s*([0-9.]+);/.exec(grain[1])[1]);
  assert.ok(opacity > 0 && opacity < 0.02, 'grain opacity under 2% (' + opacity + ')');
  assert.match(grain[1], /feTurbulence/);
  assert.match(grain[1], /animation: crtGrain 12s linear infinite alternate;/);
  assert.match(section, /@keyframes crtGrain \{\s*from \{ transform: translate3d\(0, 0, 0\); \}\s*to \{ transform: translate3d\(-1\.2%, -0\.8%, 0\); \}\s*\}/);
  assert.equal(/steps\(|flicker|strobe/i.test(section), false, 'no strobing step/flicker animation');
  // No fixed 720p image or per-frame canvas redraw for the CRT gradients.
  assert.equal(/\.png|\.jpg|canvas/i.test(crt[1] + roll[1]), false, 'CRT scanlines/vignette/roll are CSS, not a fixed image or canvas');
});

test('colour fringe uses a radial 0.35% channel split, stays static and has no hit burst', () => {
  assert.match(game, /const FRINGE_MAX_SPLIT = 0\.0035;/);
  const filter = /<filter id="ibFringeFilter"[\s\S]*?<\/filter>/.exec(html);
  assert.ok(filter, 'ibFringeFilter SVG filter exists');
  const f = filter[0];
  assert.match(f, /color-interpolation-filters="sRGB"/);
  assert.match(f, /<feImage id="ibFringeMap"[^>]*x="0"[^>]*y="0"[^>]*width="100%"[^>]*height="100%"[^>]*preserveAspectRatio="none"/);
  assert.equal((f.match(/<feColorMatrix /g) || []).length, 3, 'red, green and blue channels split');
  assert.match(f, /values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"/, 'red channel matrix');
  assert.match(f, /values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"/, 'green channel matrix');
  assert.match(f, /values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"/, 'blue channel matrix');
  const disps = Array.from(f.matchAll(/<feDisplacementMap id="(ibFringe(?:Red|Blue))" in="[^"]+" in2="fringeMap" scale="([^"]+)" xChannelSelector="R" yChannelSelector="G" edgeMode="duplicate"/g));
  assert.equal(disps.length, 2, 'two radial displacement maps (red out, blue in)');
  assert.equal(disps[0][2], '4.48');
  assert.equal(disps[1][2], '-4.48');
  assert.match(f, /<feComposite in="fringeRedShift" in2="fringeGreen" operator="arithmetic" k1="0" k2="1" k3="1" k4="0"/);
  assert.match(f, /<feComposite in="fringeRG" in2="fringeBlueShift" operator="arithmetic"/);
  assert.equal(/feGaussianBlur|filter="blur|blur\(/i.test(f), false, 'no blur in the fringe filter');
  assert.match(section, /#fringeOverlay \{[\s\S]*?-webkit-backdrop-filter: url\(#ibFringeFilter\);[\s\S]*?backdrop-filter: url\(#ibFringeFilter\);[\s\S]*?animation: none;/, 'static backdrop-filter layer, no burst animation');
  assert.equal(/@keyframes[^{]*fringe|fringe[A-Za-z-]*burst/i.test(css + game), false, 'no fringe burst on heavy hits');

  // The radial map: zero displacement at the centre, outward vector at the edges.
  const canvasStore = {};
  const fakeCanvas = {
    width: 0, height: 0,
    getContext() {
      return {
        createImageData(w, h) { const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; canvasStore.img = img; return img; },
        putImageData(img) { canvasStore.pasted = img; }
      };
    },
    toDataURL(type) { canvasStore.type = type; return 'data:image/png;base64,FAKE'; }
  };
  const ctx = {
    Math, console,
    document: { createElement(tag) { assert.equal(tag, 'canvas'); return fakeCanvas; } }
  };
  vm.createContext(ctx);
  vm.runInContext('const FRINGE_MAX_SPLIT = 0.0035;\n' + functionSource('fringeMapDataUrl'), ctx);
  const url = ctx.fringeMapDataUrl(5, 5);
  assert.equal(url, 'data:image/png;base64,FAKE');
  assert.equal(canvasStore.type, 'image/png');
  const d = canvasStore.pasted.data;
  const px = (x, y) => Array.from(d.slice((y * 5 + x) * 4, (y * 5 + x) * 4 + 4));
  assert.deepEqual(px(2, 2), [128, 128, 128, 255], 'centre map pixel = no displacement');
  assert.ok(px(0, 2)[0] < 128 && px(4, 2)[0] > 128, 'left/right pixels point outward on X');
  assert.ok(px(2, 0)[1] < 128 && px(2, 4)[1] > 128, 'top/bottom pixels point outward on Y');
  assert.ok(px(0, 0)[0] < px(4, 0)[0] && px(0, 4)[0] < px(4, 4)[0], 'corner vectors are radial both ways');

  // updateFringeFilter scales the split with the viewport: 0.35% of the larger side.
  const makeEl = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; }, setAttributeNS(ns, k, v) { this.attrs[k] = String(v); } });
  const els = { ibFringeMap: makeEl(), ibFringeRed: makeEl(), ibFringeBlue: makeEl(), ibFringeFilter: makeEl() };
  const body = { classList: fakeClassList() };
  const c2 = {
    Math, console, window: { innerWidth: 1280, innerHeight: 720 },
    document: { body, createElement() { return fakeCanvas; }, getElementById(id) { return els[id] || null; } }
  };
  vm.createContext(c2);
  vm.runInContext('const FRINGE_MAX_SPLIT = 0.0035;\n' + functionSource('fringeMapDataUrl') + '\n' + functionSource('updateFringeFilter'), c2);
  assert.equal(c2.updateFringeFilter(), true);
  assert.equal(els.ibFringeRed.attrs.scale, '4.48');
  assert.equal(els.ibFringeBlue.attrs.scale, '-4.48');
  assert.equal(els.ibFringeFilter.attrs['data-split'], '4.48');
  assert.equal(els.ibFringeMap.attrs.href, 'data:image/png;base64,FAKE');
  assert.equal(body.classList.contains('fringe-ready'), true);
  c2.window.innerWidth = 2560; c2.window.innerHeight = 1440;
  assert.equal(c2.updateFringeFilter(), true);
  assert.equal(els.ibFringeRed.attrs.scale, '8.96', '2560 wide = 0.35% split');
  assert.equal(els.ibFringeBlue.attrs.scale, '-8.96');
  c2.window.innerWidth = 844; c2.window.innerHeight = 390;
  assert.equal(c2.updateFringeFilter(), true);
  assert.equal(els.ibFringeRed.attrs.scale, '2.95', '844 wide = 0.35% split');
  assert.equal(els.ibFringeBlue.attrs.scale, '-2.95');
});

test('reduced motion stops the roll band and grain, keeps scanlines and vignette, and keeps the fringe static', () => {
  const start = section.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(start > 0, 'Round 12 reduced-motion media query exists');
  const block = section.slice(start, section.indexOf('\n}\n', start) + 2);
  assert.match(block, /#crtOverlay \.crt-roll \{ animation: none !important; opacity: 0 !important; \}/);
  assert.match(block, /#crtOverlay \.crt-grain \{ animation: none !important; display: none !important; opacity: 0 !important; \}/);
  assert.match(block, /#crtOverlay,\s*\n\s*#fringeOverlay \{ animation: none !important; \}/);
  assert.equal(/display:\s*none[^}]*#fringeOverlay|#fringeOverlay[^}]*display:\s*none/.test(block), false, 'fringe is not hidden by reduced motion');
  assert.equal(/backdrop-filter:\s*none/.test(block), false, 'fringe filter stays on under reduced motion');
  // Scanlines and vignette are on #crtOverlay itself and are untouched by the reduced block.
  assert.match(section, /#crtOverlay \{[\s\S]*?repeating-linear-gradient\(to bottom, rgba\(0, 0, 0, 0\.18\) 0px, rgba\(0, 0, 0, 0\.18\) 1px, rgba\(0, 0, 0, 0\) 1px, rgba\(0, 0, 0, 0\) 3px\)/);
  assert.match(section, /#crtOverlay \{[\s\S]*?radial-gradient\(ellipse at center, rgba\(0, 0, 0, 0\) 0%, rgba\(0, 0, 0, 0\) 55%, rgba\(0, 0, 0, 0\.38\) 100%\)/);
  // The existing global reduced-motion rule also still stops all CSS animations.
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{\s*animation: none !important;/);
});

test('CRT and fringe switches sit in the menu and pause toggle rows, clear of the leaderboard and touch controls, and save on click', () => {
  // Markup: both switches in the existing toggle row, after fullscreen and before the volume panel.
  const crtPos = html.indexOf('id="crtToggle"'), fringePos = html.indexOf('id="fringeToggle"');
  const fsPos = html.indexOf('id="fullscreenBtn"'), volPos = html.indexOf('id="volPanel"');
  assert.ok(crtPos > fsPos && fringePos > crtPos && fringePos < volPos, 'switches sit together in the toggle row');
  assert.match(html, /<button class="audio-toggle fx-toggle crt-toggle" id="crtToggle" type="button" aria-label="CRT overlay" title="CRT overlay on" aria-pressed="true">/);
  assert.match(html, /<button class="audio-toggle fx-toggle fringe-toggle" id="fringeToggle" type="button" aria-label="Colour fringe" title="Colour fringe on" aria-pressed="true">/);
  assert.match(html, /id="crtToggle"[\s\S]*?<span class="audio-toggle-label">CRT: ON<\/span>/);
  assert.match(html, /id="fringeToggle"[\s\S]*?<span class="audio-toggle-label">FRINGE: ON<\/span>/);
  assert.equal((html.match(/class="audio-toggle fx-toggle/g) || []).length, 2, 'exactly two fx switches');
  // Only menu and pause show the fx switches, so they are never on the leaderboard, HUD or touch controls.
  assert.match(section, /\.fx-toggle \{ display: none; \}/);
  assert.match(section, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.fx-toggle \{[^}]*display: inline-flex;/);
  assert.match(section, /#pause:not\(\.hidden\) ~ \.fx-toggle \{[^}]*display: inline-flex;/);
  assert.equal(/#leaderboard[^{]*~ \.fx-toggle/.test(css), false, 'no fx switch rule on the leaderboard');
  assert.equal(/\.hud\.show ~ \.fx-toggle/.test(css), false, 'no fx switch over the HUD/touch controls');
  assert.match(section, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.fx-toggle \{[^}]*display: inline-flex;[^}]*justify-content: center;[^}]*width: 40px;[^}]*height: 40px;/);
  assert.match(section, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.fx-toggle svg \{ display: block; width: 18px; height: 18px; flex: none; \}/, 'menu switches use the compact CRT/fringe icons');
  assert.match(section, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.fx-toggle \.audio-toggle-label \{ display: none; \}/);
  assert.match(section, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.crt-toggle \{\s*left: max\(calc\(100% - var\(--s\) \* 19\.4 \+ 48px\), calc\(100% - var\(--s\) \* 15\.6\)\);\s*\}/);
  assert.match(section, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.fringe-toggle \{\s*left: calc\(max\(calc\(100% - var\(--s\) \* 19\.4 \+ 48px\), calc\(100% - var\(--s\) \* 15\.6\)\) \+ 46px\);\s*\}/);
  assert.match(section, /#pause:not\(\.hidden\) ~ \.crt-toggle \{ right: calc\(var\(--s\) \* 15\.15\); \}/);
  assert.match(section, /#pause:not\(\.hidden\) ~ \.fringe-toggle \{ right: calc\(var\(--s\) \* 18\.35\); \}/);
  assert.match(section, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.crt-toggle \{ left: calc\(100% - 260px\); \}/);
  assert.match(section, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.fringe-toggle \{ left: calc\(100% - 62px\); \}/);
  assert.match(section, /#pause:not\(\.hidden\) ~ \.crt-toggle \{ right: 154px; \}/);
  assert.match(section, /#pause:not\(\.hidden\) ~ \.fringe-toggle \{ right: 200px; \}/);
  assert.equal(/\.crt-off\s+#crtToggle|\.fringe-off\s+#fringeToggle/.test(section), false, 'switches stay clickable when their layer is off');

  // Click behaviour: both start on, flip the saved field, write the save and update the layer, button and label.
  const buttons = { crtToggle: fakeButton('crtToggle'), fringeToggle: fakeButton('fringeToggle') };
  const body = { classList: fakeClassList() };
  let writes = 0;
  const ctx = {
    console, Math,
    save: { crt: true, fringe: true },
    document: { body, getElementById(id) { return buttons[id] || null; } },
    writeSave() { writes++; return true; }
  };
  vm.createContext(ctx);
  const names = ['reflectFxToggleBtn', 'reflectCrtOverlay', 'reflectFringeOverlay', 'bindFxToggle', 'initCrtToggle', 'initFringeToggle'];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  ctx.initCrtToggle();
  ctx.initFringeToggle();
  assert.equal(buttons.crtToggle.label.textContent, 'CRT: ON');
  assert.equal(buttons.crtToggle.getAttribute('aria-pressed'), 'true');
  assert.equal(buttons.crtToggle.title, 'CRT overlay on');
  assert.equal(buttons.fringeToggle.label.textContent, 'FRINGE: ON');
  assert.equal(buttons.fringeToggle.getAttribute('aria-pressed'), 'true');
  assert.equal(buttons.fringeToggle.title, 'Colour fringe on');
  assert.equal(body.classList.contains('crt-off'), false);
  assert.equal(body.classList.contains('fringe-off'), false);

  // Turn CRT off.
  const e1 = buttons.crtToggle.click();
  assert.equal(e1.prevented, true);
  assert.equal(ctx.save.crt, false);
  assert.equal(writes, 1);
  assert.equal(body.classList.contains('crt-off'), true);
  assert.equal(buttons.crtToggle.classList.contains('off'), true);
  assert.equal(buttons.crtToggle.label.textContent, 'CRT: OFF');
  assert.equal(buttons.crtToggle.getAttribute('aria-pressed'), 'false');
  assert.equal(buttons.crtToggle.title, 'CRT overlay off');
  assert.equal(ctx.save.fringe, true, 'CRT switch does not change fringe');
  // Turn fringe off.
  buttons.fringeToggle.click();
  assert.equal(ctx.save.fringe, false);
  assert.equal(writes, 2);
  assert.equal(body.classList.contains('fringe-off'), true);
  assert.equal(buttons.fringeToggle.label.textContent, 'FRINGE: OFF');
  assert.equal(buttons.fringeToggle.getAttribute('aria-pressed'), 'false');
  assert.equal(buttons.fringeToggle.title, 'Colour fringe off');
  assert.equal(ctx.save.crt, false, 'fringe switch does not change CRT');
  // Both back on, and a missing field counts as on.
  buttons.crtToggle.click();
  buttons.fringeToggle.click();
  assert.equal(ctx.save.crt, true);
  assert.equal(ctx.save.fringe, true);
  assert.equal(body.classList.contains('crt-off'), false);
  assert.equal(body.classList.contains('fringe-off'), false);
  assert.equal(writes, 4);
  delete ctx.save.crt; delete ctx.save.fringe;
  ctx.reflectCrtOverlay(); ctx.reflectFringeOverlay();
  assert.equal(body.classList.contains('crt-off'), false, 'undefined/absent crt is on');
  assert.equal(body.classList.contains('fringe-off'), false, 'undefined/absent fringe is on');
  assert.equal(buttons.crtToggle.getAttribute('aria-pressed'), 'true');
  assert.equal(buttons.fringeToggle.getAttribute('aria-pressed'), 'true');
});
