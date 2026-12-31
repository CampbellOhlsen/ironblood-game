'use strict';

// Round 14: approved OPTIONS / SETTINGS panel, GLASS WARP + BLOOM whole-frame
// post pass, live switches, keyboard sliders, focus trap, phone layout and
// inverse-warp input mapping.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const game = read('js/game.js');
const audio = read('js/audio.js');
const html = read('index.html');
const css = read('style.css');
const glassCss = css.slice(css.indexOf('GLASS WARP + BLOOM — one whole-viewport post pass'), css.indexOf('ROUND 18 / A6: GOLD BOSS BOON UPGRADE ROW') > 0 ? css.indexOf('ROUND 18 / A6: GOLD BOSS BOON UPGRADE ROW') : css.length);
const glassSection = css.slice(css.indexOf('ROUND 14 — SETTINGS PANEL'), css.indexOf('ROUND 15 · COMPACT HUD LAYOUT A'));
const settingsStart = html.indexOf('id="settingsOverlay"');
const settingsOpenTag = html.lastIndexOf('<div', settingsStart);
const settingsEnd = html.indexOf('<div id="glassFrame"', settingsStart);
const panelHtml = html.slice(settingsOpenTag, settingsEnd);
const glassSvg = (/<svg class="fx-defs glass-defs"[\s\S]*?<\/svg>/.exec(html) || [''])[0];
function glassFilter(id) {
  const m = new RegExp('<filter id="' + id + '"[\\s\\S]*?<\\/filter>').exec(glassSvg);
  return m ? m[0] : '';
}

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

function fakeClassList(initial) {
  const set = new Set(initial || []);
  return {
    add(...cs) { cs.forEach(c => set.add(c)); },
    remove(...cs) { cs.forEach(c => set.delete(c)); },
    toggle(c, on) {
      if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); }
      else if (on) set.add(c); else set.delete(c);
      return set.has(c);
    },
    contains(c) { return set.has(c); }
  };
}

function fakeControl(initialClasses) {
  const label = { textContent: '' };
  return {
    classList: fakeClassList(initialClasses), attrs: {}, focused: 0, handlers: {},
    style: { setProperty(k, v) { this[k] = v; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); },
    focus() { this.focused++; },
    querySelector() { return label; },
    label,
    click() { (this.handlers.click || []).forEach(fn => fn({ preventDefault() {} })); }
  };
}

test('settings panel matches the mock copy, rows and footer', () => {
  assert.ok(/assets\/logo-64\.png/.test(panelHtml), 'approved crest asset used in the panel header');
  assert.match(html, /<img class="settings-crest" src="assets\/logo-64\.png" alt="" width="44" height="44"/);
  for (const text of ['OPTIONS', 'SETTINGS', 'AUDIO', 'SOUND', 'MUSIC', 'EFFECTS', 'VISUALS', 'TOGGLE ANY EFFECT LIVE',
    'BLOOD', 'Hit splatter and trails', 'CRT SCREEN', 'Scanlines, vignette, roll bar, grain', 'COLOUR FRINGE', 'Subtle edge colour split',
    'GLASS WARP', 'Curved CRT glass and bezel', 'BLOOM', 'Soft glow on bright fire and gold', 'CHANGES SAVE ON THIS DEVICE', 'ESC TO CLOSE', 'TAP X TO CLOSE']) {
    assert.ok(panelHtml.includes(text), 'panel includes ' + text);
  }
  assert.match(panelHtml, /id="musicVol" type="range" min="0" max="100" step="1" value="70"/);
  assert.match(panelHtml, /id="sfxVol" type="range" min="0" max="100" step="1" value="85"/);
  assert.match(panelHtml, /id="musicVolVal" aria-hidden="true">70%</);
  assert.match(panelHtml, /id="sfxVolVal" aria-hidden="true">85%</);
  assert.match(panelHtml, /id="settingsCloseBtn"[^>]*aria-label="Close settings"/);
  for (const pair of [['audioToggle', 'Sound'], ['bloodToggle', 'Blood'], ['crtToggle', 'CRT screen'], ['fringeToggle', 'Colour fringe'], ['glassToggle', 'Glass warp'], ['bloomToggle', 'Bloom']]) {
    const m = new RegExp('<button[^>]*id="' + pair[0] + '"[^>]*>').exec(panelHtml);
    assert.ok(m, pair[0] + ' button');
    assert.ok(m[0].includes('aria-label="' + pair[1] + '"'), pair[0] + ' accessible name');
    assert.ok(m[0].includes('aria-pressed="true"'), pair[0] + ' initial state on');
    assert.ok(m[0].includes('type="button"'), pair[0] + ' is a real button');
  }
  const order = ['bloodToggle', 'crtToggle', 'fringeToggle', 'glassToggle', 'bloomToggle'].map(id => panelHtml.indexOf('id="' + id + '"'));
  assert.ok(order.every((p, i) => p > 0 && (i === 0 || p > order[i - 1])), 'visual rows are in mock order with GLASS WARP and BLOOM last');
  // Exact panel dimensions, border, fill, shadow and dim overlay.
  assert.match(glassSection, /\.settings-card \{[^}]*width: calc\(560 \* var\(--u\)\);[^}]*background: #130c0c;[^}]*border: calc\(3 \* var\(--u\)\) solid #46372d;[^}]*border-radius: 0;[^}]*box-shadow: calc\(8 \* var\(--u\)\) calc\(8 \* var\(--u\)\) 0 #000;/s);
  assert.match(glassSection, /\.settings-overlay \{[^}]*z-index: 9996;[^}]*padding: calc\(40 \* var\(--u\)\)[^;]*;[^}]*background: rgba\(6, 4, 4, 0\.74\);/s);
  assert.match(glassSection, /\.settings-kicker \{[^}]*color: #d9c49b;[^}]*font-size: calc\(17 \* var\(--u\)\);[^}]*letter-spacing: calc\(4 \* var\(--u\)\);/s);
  assert.match(glassSection, /\.settings-title \{[^}]*font-size: calc\(38 \* var\(--u\)\);[^}]*letter-spacing: calc\(2 \* var\(--u\)\);/s);
  assert.match(glassSection, /\.settings-close \{[^}]*width: calc\(40 \* var\(--u\)\);[^}]*height: calc\(40 \* var\(--u\)\);/s);
  assert.match(glassSection, /\.settings-fx-row \{[^}]*height: calc\(46 \* var\(--u\)\);[^}]*padding: 0 calc\(14 \* var\(--u\)\);[^}]*background: #0a0606;[^}]*border: calc\(2 \* var\(--u\)\) solid #46372d;[^}]*box-shadow: calc\(2 \* var\(--u\)\) calc\(2 \* var\(--u\)\) 0 #000;/s);
  assert.match(glassSection, /\.settings-effects \{[^}]*gap: calc\(8 \* var\(--u\)\);/s);
});

test('settings panel open and close work from menu, pause, X, scrim and Escape', () => {
  const overlay = { classList: fakeClassList(['hidden', 'settings-overlay']), handlers: {}, addEventListener(t, fn) { this.handlers[t] = fn; } };
  const btn = fakeControl();
  const close = fakeControl();
  const body = { classList: fakeClassList() };
  const calls = { pause: 0 };
  const ctx = {
    console, Math, settingsOverlay: overlay, settingsBtn: btn, settingsCloseBtn: close,
    document: { body, activeElement: btn }, game: { state: 'menu' }, isGuest: () => false,
    pauseEl: { querySelector() { return {}; } },
    pauseHostGame() { calls.pause++; ctx.game.state = 'paused'; },
    reflectBloodToggle() {}, reflectCrtOverlay() {}, reflectFringeOverlay() {}, reflectGlassWarp() {}, reflectBloom() {},
    syncSettingsSoundPanel() {}, activeKeyTag() { return 'body'; }
  };
  vm.createContext(ctx);
  const names = ['settingsPanelOpen', 'hideSettingsPanel', 'openSettingsPanel', 'syncSettingsSoundPanel', 'settingsCloseFocusTarget', 'closeSettingsPanel', 'handleSettingsKey', 'onSettingsScrimClick', 'bindSettingsPanel'];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  ctx.bindSettingsPanel();
  btn.handlers.click[0]({ preventDefault() {} });
  assert.equal(ctx.settingsPanelOpen(), true, 'settings button opens the panel');
  assert.equal(close.focused, 1, 'close button receives focus');
  close.handlers.click[0]({ preventDefault() {} });
  assert.equal(ctx.settingsPanelOpen(), false, 'X closes the panel');
  ctx.openSettingsPanel();
  ctx.onSettingsScrimClick({ target: overlay });
  assert.equal(ctx.settingsPanelOpen(), false, 'scrim click closes the panel');
  ctx.openSettingsPanel();
  let prevented = false;
  assert.equal(ctx.handleSettingsKey({ code: 'Escape', key: 'Escape', preventDefault() { prevented = true; } }), true);
  assert.equal(prevented, true);
  assert.equal(ctx.settingsPanelOpen(), false, 'Escape closes the panel');
  assert.ok(btn.focused >= 1, 'focus returns to the settings button');
  ctx.game.state = 'playing';
  ctx.openSettingsPanel();
  assert.equal(calls.pause, 1, 'opening from live play pauses first');
  assert.equal(ctx.game.state, 'paused');
});

test('Tab stays trapped inside the open settings panel and skips hidden sliders', () => {
  function item(name, hidden) {
    return {
      name, disabled: false, tabIndex: 0, classList: fakeClassList(hidden ? ['hidden'] : []),
      getClientRects() { return hidden ? [] : [{}]; }, focus() { ctx.focused = name; }
    };
  }
  const close = item('close'), sound = item('sound'), music = item('music'), sfx = item('sfx'), glass = item('glass'), bloom = item('bloom'), hiddenSlider = item('hiddenSlider', true);
  const all = [close, sound, music, sfx, glass, bloom, hiddenSlider];
  const overlay = { querySelectorAll() { return all; }, contains(el) { return all.indexOf(el) !== -1; } };
  const ctx = {
    console, Math, settingsOverlay: overlay, document: { activeElement: close }, focused: null,
    settingsPanelOpen: function () { return true; }, controlsIntroOpen: function () { return false; }, isQuitConfirmOpen: function () { return false; }, isEndRunConfirmOpen: function () { return false; }
  };
  vm.createContext(ctx);
  const names = ['modalDialogEl', 'modalFocusableItems', 'modalTabTarget', 'handleModalTabKey'];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  const items = ctx.modalFocusableItems(overlay);
  assert.deepEqual(Array.from(items, i => i.name), ['close', 'sound', 'music', 'sfx', 'glass', 'bloom'], 'hidden sliders are not in the tab order');

  // Tab on the last control wraps to the close button; Shift+Tab on close wraps to BLOOM.
  ctx.document.activeElement = bloom;
  let prevented = false;
  assert.equal(ctx.handleModalTabKey({ key: 'Tab', code: 'Tab', shiftKey: false, preventDefault() { prevented = true; } }), true);
  assert.equal(prevented, true);
  assert.equal(ctx.focused, 'close', 'last control wraps to first');
  ctx.document.activeElement = close;
  ctx.handleModalTabKey({ key: 'Tab', code: 'Tab', shiftKey: true, preventDefault() {} });
  assert.equal(ctx.focused, 'bloom', 'first control wraps backwards to last');
  // Mid-panel Tab is left to the browser but the guard still consumes it.
  ctx.document.activeElement = sound;
  ctx.focused = null;
  assert.equal(ctx.handleModalTabKey({ key: 'Tab', code: 'Tab', shiftKey: false, preventDefault() {} }), true);
  assert.equal(ctx.focused, null, 'normal forward step stays native');
  // Focus outside the panel is pulled back to the first control.
  ctx.document.activeElement = { name: 'page' };
  ctx.handleModalTabKey({ key: 'Tab', code: 'Tab', shiftKey: false, preventDefault() {} });
  assert.equal(ctx.focused, 'close', 'focus from outside enters the panel');
  assert.equal(ctx.modalDialogEl(), overlay);
  assert.match(game, /const KEY_GUARDS = \[handleModalTabKey, handleSettingsKey,/);
});

test('GLASS WARP and BLOOM switches apply live without closing the panel and save', () => {
  const buttons = { glassToggle: fakeControl(['settings-switch']), bloomToggle: fakeControl(['settings-switch']) };
  const body = { classList: fakeClassList() };
  let writes = 0, postUpdates = 0;
  const ctx = {
    console, Math, save: { glass: true, bloom: true },
    document: { body, getElementById(id) { return buttons[id] || null; } },
    writeSave() { writes++; return true; },
    updateGlassPost() { postUpdates++; }
  };
  vm.createContext(ctx);
  const names = ['reflectFxToggleBtn', 'reflectGlassWarp', 'reflectBloom', 'bindFxToggle', 'initGlassToggle', 'initBloomToggle'];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  ctx.initGlassToggle();
  ctx.initBloomToggle();
  assert.equal(body.classList.contains('glass-on'), true);
  assert.equal(body.classList.contains('bloom-on'), true);
  assert.equal(buttons.glassToggle.getAttribute('aria-pressed'), 'true');
  assert.equal(buttons.glassToggle.title, 'Glass warp on');
  assert.equal(buttons.bloomToggle.title, 'Bloom on');
  assert.equal(postUpdates, 1, 'initial reflect builds the post pass');

  // Turn GLASS WARP off live: saved field flips, body class flips, no panel close call exists.
  buttons.glassToggle.click();
  assert.equal(ctx.save.glass, false);
  assert.equal(writes, 1);
  assert.equal(body.classList.contains('glass-off'), true);
  assert.equal(body.classList.contains('glass-on'), false);
  assert.equal(buttons.glassToggle.classList.contains('off'), true);
  assert.equal(buttons.glassToggle.getAttribute('aria-pressed'), 'false');
  assert.equal(buttons.glassToggle.title, 'Glass warp off');
  assert.equal(ctx.save.bloom, true, 'toggling GLASS WARP leaves BLOOM alone');
  assert.equal(postUpdates, 2, 'toggling GLASS WARP refreshes the post pass');
  // Turn BLOOM off: both switches are off.
  buttons.bloomToggle.click();
  assert.equal(ctx.save.bloom, false);
  assert.equal(writes, 2);
  assert.equal(body.classList.contains('bloom-off'), true);
  assert.equal(buttons.bloomToggle.getAttribute('aria-pressed'), 'false');
  assert.equal(buttons.bloomToggle.title, 'Bloom off');
  assert.equal(ctx.save.glass, false);
  // Both back on.
  buttons.glassToggle.click();
  buttons.bloomToggle.click();
  assert.equal(ctx.save.glass, true);
  assert.equal(ctx.save.bloom, true);
  assert.equal(writes, 4);
  assert.equal(body.classList.contains('glass-on'), true);
  assert.equal(body.classList.contains('bloom-on'), true);
  assert.equal(/closeSettingsPanel/.test(functionSource('bindFxToggle')), false, 'effect switches never close the settings panel');
});

test('sliders step 5% with arrow keys, jump 0/100 with Home and End, and save through the existing hook', () => {
  const musicSlider = fakeControl(); const sfxSlider = fakeControl();
  musicSlider.value = '70'; sfxSlider.value = '85';
  const musicValEl = { textContent: '70%' }; const sfxValEl = { textContent: '85%' };
  const changes = [];
  const ctx = {
    console, Math, musicPct: 70, sfxPct: 85, musicSlider, sfxSlider, musicValEl, sfxValEl,
    applyVolumes() {}, api: { onVolumeChange(m, s) { changes.push([m, s]); } }
  };
  vm.createContext(ctx);
  const names = ['toPct', 'reflectSlider', 'notifyVolumeChange', 'onSliderInput', 'sliderKeyDelta', 'onSliderKey'];
  vm.runInContext(names.map(n => functionSource(n, audio)).join('\n'), ctx);
  const key = (k, which) => { let prevented = false; ctx.onSliderKey({ key: k, preventDefault() { prevented = true; } }, which); return prevented; };
  assert.equal(key('ArrowRight', 'music'), true);
  assert.equal(musicSlider.value, '75');
  assert.equal(musicValEl.textContent, '75%');
  assert.equal(musicSlider.getAttribute('aria-valuetext'), '75%');
  assert.equal(musicSlider.style['--fill'], '75%');
  key('ArrowUp', 'music');
  assert.equal(musicSlider.value, '80');
  key('ArrowLeft', 'music');
  assert.equal(musicSlider.value, '75');
  key('ArrowDown', 'music');
  assert.equal(musicSlider.value, '70');
  key('End', 'music');
  assert.equal(musicSlider.value, '100');
  assert.equal(musicValEl.textContent, '100%');
  key('Home', 'music');
  assert.equal(musicSlider.value, '0');
  assert.equal(musicValEl.textContent, '0%');
  key('Home', 'music');
  assert.equal(musicSlider.value, '0', 'Home clamps at 0');
  key('ArrowLeft', 'music');
  assert.equal(musicSlider.value, '0', 'arrow left clamps at 0');
  key('ArrowRight', 'sfx');
  assert.equal(sfxSlider.value, '90');
  assert.equal(sfxValEl.textContent, '90%');
  key('End', 'sfx');
  assert.equal(sfxSlider.value, '100');
  key('Home', 'sfx');
  assert.equal(sfxSlider.value, '0');
  assert.equal(changes.length, 11, 'every accepted key notifies the save hook');
  let prevented = true;
  ctx.onSliderKey({ key: 'a', preventDefault() { prevented = false; } }, 'music');
  assert.equal(prevented, true, 'other keys are left alone');
  assert.match(audio, /musicSlider\.addEventListener\('keydown', \(e\) => onSliderKey\(e, 'music'\)\);/);
  assert.match(audio, /sfxSlider\.addEventListener\('keydown', \(e\) => onSliderKey\(e, 'sfx'\)\);/);
  const saveCtx = {
    console, Math, save: { musicVol: 70, sfxVol: 85 }, writes: 0,
    Sound: { onVolumeChange: null, setVolumes(m, s) { this.set = [m, s]; } },
    writeSave() { saveCtx.writes++; return true; }
  };
  vm.createContext(saveCtx);
  vm.runInContext(functionSource('bindVolumeSave'), saveCtx);
  saveCtx.bindVolumeSave();
  assert.deepEqual(Array.from(saveCtx.Sound.set), [70, 85]);
  saveCtx.Sound.onVolumeChange(75, 90);
  assert.equal(saveCtx.save.musicVol, 75);
  assert.equal(saveCtx.save.sfxVol, 90);
  assert.equal(saveCtx.writes, 1);
});

test('SOUND switch is a true on/off switch and hides both slider rows when off', () => {
  const toggle = fakeControl(['settings-switch', 'sound-switch']);
  const ctx = { console, Math, muted: false, toggleBtn: toggle, labelEl: null };
  vm.createContext(ctx);
  vm.runInContext(functionSource('reflectMute', audio), ctx);
  ctx.reflectMute();
  assert.equal(toggle.getAttribute('aria-pressed'), 'true', 'SOUND on is pressed');
  assert.equal(toggle.classList.contains('off'), false);
  assert.equal(toggle.getAttribute('aria-label'), 'Sound');
  assert.equal(toggle.title, 'Sound on');
  ctx.muted = true; ctx.reflectMute();
  assert.equal(toggle.getAttribute('aria-pressed'), 'false', 'SOUND off is not pressed');
  assert.equal(toggle.classList.contains('off'), true);
  assert.equal(toggle.classList.contains('muted'), true);
  assert.equal(toggle.title, 'Sound off');

  // syncPanel collapses the slider block when SOUND is off, with no gap left behind.
  const volPanel = { classList: fakeClassList(['settings-sliders', 'vol-panel']), attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); } };
  const menuEl = { classList: fakeClassList(['screen']) };
  const pauseEl = { classList: fakeClassList(['screen', 'hidden']) };
  const audioCtx = { console, Math, IB: { Core }, volPanel, menuEl, pauseEl, muted: true, panelKey: 'init' };
  vm.createContext(audioCtx);
  vm.runInContext(functionSource('syncPanel', audio), audioCtx);
  audioCtx.syncPanel('menu');
  assert.equal(volPanel.classList.contains('hidden'), true, 'both slider rows hide when SOUND is off');
  assert.equal(volPanel.attrs['aria-hidden'], 'true');
  audioCtx.muted = false; audioCtx.syncPanel('menu');
  assert.equal(volPanel.classList.contains('hidden'), false, 'slider rows return when SOUND is on');
  assert.equal(volPanel.attrs['aria-hidden'], 'false');
  assert.match(css, /\.settings-sliders\.hidden \{ display: none !important; \}/);
  assert.match(audio, /function setMuted\(next\) \{[\s\S]*?reflectMute\(\);[\s\S]*?syncPanel\(lastPanelState\);/);
});

test('GLASS WARP and BLOOM are on by default and saved with the existing settings storage', () => {
  const old = Core.parseSave('{"cycle":2}', {});
  assert.equal(old.glass, true, 'old saves load GLASS WARP on');
  assert.equal(old.bloom, true, 'old saves load BLOOM on');
  assert.equal(old.musicVol, 70);
  assert.equal(old.sfxVol, 85);
  const off = Core.parseSave(JSON.stringify({ cycle: 1, glass: false, bloom: false, musicVol: 42, sfxVol: 63, blood: false, crt: false, fringe: false }), {});
  assert.equal(off.glass, false);
  assert.equal(off.bloom, false);
  assert.equal(off.musicVol, 42);
  assert.equal(off.sfxVol, 63);
  // Wrong types are still flagged as damaged instead of silently used.
  assert.equal(Core.parseSaveState(JSON.stringify({ glass: 'yes' }), {}).damaged, true);
  assert.equal(Core.parseSaveState(JSON.stringify({ bloom: 1 }), {}).damaged, true);
  const ctx = { console, Math, Core };
  vm.createContext(ctx);
  vm.runInContext(functionSource('defaultSave') + '\n' + functionSource('applyParsedSave'), ctx);
  const def = ctx.defaultSave();
  assert.equal(def.glass, true);
  assert.equal(def.bloom, true);
  assert.equal(def.musicVol, 70);
  assert.equal(def.sfxVol, 85);
  const applied = ctx.applyParsedSave(ctx.defaultSave(), off);
  assert.equal(applied.glass, false);
  assert.equal(applied.bloom, false);
  assert.equal(applied.musicVol, 42);
  assert.equal(applied.sfxVol, 63);
  // Both toggles use the shared writeSave path.
  assert.match(functionSource('initFxToggles'), /initGlassToggle\(\);/);
  assert.match(functionSource('initFxToggles'), /initBloomToggle\(\);/);
  assert.match(game, /save\.glass = s\.glass !== false; save\.bloom = s\.bloom !== false;/);
  assert.match(game, /out\.glass = s\.glass !== false;\n  out\.bloom = s\.bloom !== false;/);
});

test('glass warp math keeps the centre sharp and pulls edges outward with k = 0.008 and r^4 term', () => {
  assert.equal(Core.GLASS_K, 0.008);
  assert.equal(Core.GLASS_K4, 0.008);
  assert.equal(Core.GLASS_RADIUS, 40);
  assert.equal(Core.GLASS_BEZEL, 4);
  assert.deepEqual(Array.from(Core.glassWarpPoint(640, 360)), [640, 360], 'centre stays fixed');
  const near = Core.glassWarpPoint(641, 360);
  assert.ok(Math.abs(near[0] - 641) < 0.01 && Math.abs(near[1] - 360) < 1e-9, 'centre stays sharp');
  const edge = Core.glassWarpPoint(960, 360);
  assert.ok(Math.abs(edge[0] - 962.829825) < 1e-5 && edge[1] === 360, 'mid-right edge is pulled outward by the barrel formula');
  const hw = 640, bx = 636;
  const r2 = Math.pow((960 - hw) / bx, 2);
  const f = 1 + 0.008 * r2 + 0.008 * r2 * r2;
  assert.ok(Math.abs(edge[0] - (hw + ((960 - hw) / bx) * f * hw)) < 1e-9, 'matches f = 1 + k*r^2 + 0.008*r^4');
  assert.deepEqual(Array.from(Core.glassWarpPoint(0, 0)), [0, 0], 'corners clamp to the frame');
  assert.deepEqual(Array.from(Core.glassWarpPoint(1276, 360)), [1280, 360], 'glass edge clamps inside the frame');
});

test('glass warp strength is pinned at 0.008 (20% below the earlier 0.010)', () => {
  assert.equal(Core.GLASS_K, 0.008, 'k is 0.008');
  assert.equal(Core.GLASS_K4, 0.008, 'quartic term is 0.008');
  assert.equal(Core.GLASS_K / 0.010, 0.8, 'k is 20% under 0.010');
  assert.equal(Core.GLASS_K4 / 0.010, 0.8, 'quartic term is 20% under 0.010');
  const hw = 640, bx = 636, x = 960;
  const u = (x - hw) / bx, r2 = u * u;
  const fOld = 1 + 0.010 * r2 + 0.010 * r2 * r2;
  const fNew = 1 + 0.008 * r2 + 0.008 * r2 * r2;
  const edge = Core.glassWarpPoint(x, 360);
  const base = hw + u * hw;
  const oldEdge = hw + u * fOld * hw;
  const newEdge = hw + u * fNew * hw;
  assert.ok(Math.abs(edge[0] - newEdge) < 1e-9, 'edge uses the pinned 0.008 formula');
  assert.ok(Math.abs((newEdge - base) / (oldEdge - base) - 0.8) < 1e-12, 'barrel pull is 20% under the 0.010 value');
});

test('one whole-frame post pass carries warp and bloom with the renderer numbers', () => {
  assert.ok(glassSvg, 'glass SVG definitions exist');
  const wb = glassFilter('ibGlassWarpBloom'), warp = glassFilter('ibGlassWarp'), bloom = glassFilter('ibGlassBloom');
  assert.ok(wb && warp && bloom, 'three filter variants: both, warp only, bloom only');
  // Warp: explicit pixel region, displacement map, no baked image asset.
  assert.match(wb, /filterUnits="userSpaceOnUse" x="0" y="0" width="1280" height="720" color-interpolation-filters="sRGB"/);
  assert.match(wb, /<feImage id="ibGlassMapWB" x="0" y="0" width="1280" height="720" preserveAspectRatio="none" result="map"\/>/);
  assert.match(wb, /<feDisplacementMap id="ibGlassDispWB" in="SourceGraphic" in2="map" scale="64" xChannelSelector="R" yChannelSelector="G" edgeMode="duplicate" result="warped"\/>/);
  assert.match(warp, /<feDisplacementMap id="ibGlassDispW" in="SourceGraphic" in2="map" scale="64"[^>]*\/>/);
  assert.equal(/feGaussianBlur|feColorMatrix/.test(warp), false, 'warp-only filter adds no bloom');
  // Bloom after the warp: threshold above 52% -> 9px blur -> screen back at 60%.
  assert.match(wb, /<feColorMatrix in="warped" type="matrix" values="2\.08333 0 0 0 -1\.08333  0 2\.08333 0 0 -1\.08333  0 0 2\.08333 0 -1\.08333  0 0 0 1 0" result="hi"\/>/);
  assert.match(wb, /<feGaussianBlur id="ibGlassBlurWB" in="hi" stdDeviation="9" result="bloom"\/>/);
  assert.match(wb, /<feComposite in="warped" in2="bloom" operator="arithmetic" k1="-0\.6" k2="1" k3="0\.6" k4="0"\/>/);
  assert.match(bloom, /<feColorMatrix in="SourceGraphic" type="matrix" values="2\.08333 0 0 0 -1\.08333  0 2\.08333 0 0 -1\.08333  0 0 2\.08333 0 -1\.08333  0 0 0 1 0" result="hi"\/>/);
  assert.match(bloom, /<feGaussianBlur id="ibGlassBlurB" in="hi" stdDeviation="9" result="bloom"\/>/);
  assert.match(bloom, /<feComposite in="SourceGraphic" in2="bloom" operator="arithmetic" k1="-0\.6" k2="1" k3="0\.6" k4="0"\/>/);
  assert.equal(/feDisplacementMap/.test(bloom), false, 'bloom-only filter does not warp');
  // No extra scanlines or vignette are added by this pass.
  assert.equal(/repeating-linear-gradient|scanline/i.test(glassSection), false, 'glass pass adds no scanlines');
  assert.equal(/#crtOverlay\s*\{/.test(glassSection), false, 'existing CRT overlay untouched');
});

test('glass frame CSS: rounded corners, 4px bezel, rim darkening 42% over 26px, 6% sheen and lip', () => {
  assert.match(glassCss, /\.glass-frame \{[^}]*position: fixed;[^}]*inset: 0;[^}]*z-index: 9997;[^}]*pointer-events: none;/s);
  assert.match(glassCss, /body\.glass-on\.bloom-on \.glass-frame \{[^}]*-webkit-backdrop-filter: url\(#ibGlassWarpBloom\);[^}]*backdrop-filter: url\(#ibGlassWarpBloom\);/s);
  assert.match(glassCss, /body\.glass-on\.bloom-off \.glass-frame \{[^}]*backdrop-filter: url\(#ibGlassWarp\);/s);
  assert.match(glassCss, /body\.glass-off\.bloom-on \.glass-frame \{[^}]*backdrop-filter: url\(#ibGlassBloom\);/s);
  assert.match(glassCss, /body\.glass-on \.glass-frame \{[^}]*border-width: calc\(var\(--s\) \* 0\.3125\);[^}]*border-color: #080606;[^}]*border-radius: calc\(var\(--s\) \* 3\.125\);/s);
  assert.match(glassCss, /body\.glass-on \.glass-frame::before \{[^}]*radial-gradient\([^;]*at 24% 18%, rgba\(255, 243, 218, 0\.06\) 0%/s);
  assert.match(glassCss, /body\.glass-on \.glass-frame::after \{[^}]*inset 0 0 calc\(var\(--s\) \* 2\.03125\) rgba\(0, 0, 0, 0\.42\),[^}]*inset 0 0 0 calc\(var\(--s\) \* 0\.078125\) rgba\(255, 243, 218, 0\.13\),[^}]*inset 0 calc\(var\(--s\) \* 0\.078125\) 0 rgba\(255, 243, 218, 0\.20\);/s);
  assert.match(glassCss, /body\.glass-on \.glass-frame,\s*\nbody\.bloom-on \.glass-frame \{ display: block; \}/);
  // Default .glass-frame is hidden when neither glass nor bloom is on.
  assert.match(glassCss, /\.glass-frame \{[^}]*display: none;/s);
  // Reduced motion keeps the static warp and bloom (no pulsing or animation added).
  assert.equal(/animation\s*:|@keyframes/.test(glassCss), false, 'glass/bloom pass adds no animation');
  assert.equal(/prefers-reduced-motion[^{]*\{[^}]*glass-frame[^}]*display:\s*none/.test(css), false, 'reduced motion does not hide the glass post pass');
  // Z-order: glass (9997) under existing fringe (9998) and CRT (9999).
  const zs = [Number(/\.glass-frame \{[^}]*z-index: (\d+);/s.exec(glassCss)[1]), 9998, 9999];
  assert.deepEqual(zs, [9997, 9998, 9999]);
});

test('post-pass map builder and resize update follow viewport size with a 2x resolution cap', () => {
  let pixels = null;
  const fakeCtx = { createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; }, putImageData(img) { pixels = img.data; } };
  const fakeCanvas = { width: 0, height: 0, getContext() { return fakeCtx; }, toDataURL() { return 'data:image/png;base64,GLASS'; } };
  const els = {};
  for (const id of ['ibGlassWarpBloom', 'ibGlassWarp', 'ibGlassBloom', 'ibGlassMapWB', 'ibGlassMapW', 'ibGlassMapB', 'ibGlassDispWB', 'ibGlassDispW', 'ibGlassBlurWB', 'ibGlassBlurB', 'glassFrame']) {
    els[id] = { attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, setAttributeNS(ns, k, v) { this.attrs[k] = String(v); } };
  }
  const body = { classList: fakeClassList() };
  const ctx = {
    console, Math, Core, document: { body, createElement() { return fakeCanvas; }, getElementById(id) { return els[id] || null; } },
    window: { innerWidth: 1280, innerHeight: 720 }
  };
  vm.createContext(ctx);
  const names = ['glassByte', 'glassMapScale', 'glassPostMapDataUrl', 'setGlassFilter', 'updateGlassPost'];
  vm.runInContext('const GLASS_MAP_W = 640, GLASS_MAP_H = 360, GLASS_MAP_RANGE = 64;\n' + names.map(n => functionSource(n)).join('\n'), ctx);
  assert.equal(ctx.updateGlassPost(), true);
  assert.equal(els.ibGlassWarpBloom.attrs.width, '1280');
  assert.equal(els.ibGlassWarpBloom.attrs.height, '720');
  assert.equal(els.ibGlassMapWB.attrs.width, '1280');
  assert.equal(els.ibGlassMapWB.attrs.height, '720');
  assert.equal(els.ibGlassMapWB.attrs.href, 'data:image/png;base64,GLASS');
  assert.equal(els.ibGlassDispWB.attrs.scale, '64.000');
  assert.equal(els.ibGlassDispW.attrs.scale, '64.000');
  assert.equal(els.ibGlassBlurWB.attrs.stdDeviation, '9.000');
  assert.equal(els.ibGlassBlurB.attrs.stdDeviation, '9.000');
  assert.equal(els.glassFrame.attrs['data-post'], '1280x720');
  assert.equal(body.classList.contains('glass-ready'), true);
  // At 1280x720 the map centre is neutral (128) and the edge encodes an outward pull (> 128).
  assert.equal(pixels[((180 * 640 + 320) * 4)], 128, 'centre R channel neutral');
  assert.equal(pixels[((180 * 640 + 320) * 4) + 3], 255, 'map is opaque');
  const rightEdgeR = pixels[((180 * 640 + 638) * 4)];
  assert.ok(rightEdgeR > 128, 'right edge pulls outward (R > 128)');
  const leftEdgeR = pixels[((180 * 640 + 2) * 4)];
  const rightMirrorR = pixels[((180 * 640 + 637) * 4)];
  assert.ok(leftEdgeR < 128, 'left edge pulls outward too (R < 128)');
  assert.equal(128 - leftEdgeR, rightMirrorR - 128, 'mirrored columns encode mirrored offsets');

  // 2560x1440: geometry and blur scale 2x.
  ctx.window.innerWidth = 2560; ctx.window.innerHeight = 1440;
  ctx.updateGlassPost();
  assert.equal(els.ibGlassWarpBloom.attrs.width, '2560');
  assert.equal(els.ibGlassDispWB.attrs.scale, '128.000');
  assert.equal(els.ibGlassBlurWB.attrs.stdDeviation, '18.000');

  // 844x390 phone: frame fits the viewport; blur scales with width, warp with height.
  ctx.window.innerWidth = 844; ctx.window.innerHeight = 390;
  ctx.updateGlassPost();
  assert.equal(els.ibGlassWarpBloom.attrs.width, '844');
  assert.equal(els.ibGlassWarpBloom.attrs.height, '390');
  assert.equal(els.ibGlassMapWB.attrs.width, '844');
  assert.equal(els.ibGlassDispWB.attrs.scale, (64 * 844 / 1280).toFixed(3));
  assert.equal(els.ibGlassBlurWB.attrs.stdDeviation, (9 * 844 / 1280).toFixed(3));
  assert.equal(els.glassFrame.attrs['data-post'], '844x390');

  // Resolution cap: beyond 2x the pass stops growing (holds 60 fps on huge displays).
  ctx.window.innerWidth = 5120; ctx.window.innerHeight = 2880;
  ctx.updateGlassPost();
  assert.equal(els.ibGlassDispWB.attrs.scale, '128.000', 'warp displacement cap at 2x');
  assert.equal(els.ibGlassBlurWB.attrs.stdDeviation, '18.000', 'blur cap at 2x');
  assert.match(game, /Math\.min\(2, Math\.max\(scaleX, scaleY\)\)/);
  assert.match(game, /Math\.min\(2, w \/ 1280\)/);
  assert.match(game, /window\.addEventListener\('resize', updateGlassPost\)/);
});

test('mouse aim and touch canvas positions map through the inverse warp and return to plain mapping when off', () => {
  const frame = { getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; } };
  const canvas = { getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; } };
  const ctx = {
    console, Math, Core, W: 1280, H: 720, save: { glass: true }, canvas, input: {},
    cameraView() { return { zoom: 1, y: 0 }; },
    document: { getElementById(id) { return id === 'glassFrame' ? frame : null; } }
  };
  vm.createContext(ctx);
  const names = ['glassPointerGamePoint', 'glassUnwarpPoint', 'canvasPos', 'glassRedirectTarget'];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  const centre = ctx.glassPointerGamePoint(640, 360);
  assert.deepEqual(Array.from(centre), [640, 360], 'cursor at centre maps to the centre');
  const edge = ctx.glassPointerGamePoint(960, 360);
  assert.ok(Math.abs(edge[0] - 962.829825) < 1e-5, 'cursor near the right edge maps back through the barrel warp');
  // canvasPos applies the camera transform on top of the unwarped point.
  ctx.canvasPos({ clientX: 960, clientY: 360 });
  assert.ok(Math.abs(ctx.input.mx - 962.829825) < 1e-5);
  assert.ok(Math.abs(ctx.input.my - 360) < 1e-9);
  // Glass off: plain canvas rectangle mapping.
  ctx.save.glass = false;
  assert.deepEqual(Array.from(ctx.glassPointerGamePoint(960, 360)), [960, 360]);
  // Phone geometry: frame is the full viewport, canvas is the 16:9 stage inside it.
  frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 844, height: 390 });
  canvas.getBoundingClientRect = () => ({ left: 75.5, top: 0, width: 693, height: 390 });
  ctx.save.glass = true;
  const pCentre = ctx.glassPointerGamePoint(422, 195);
  assert.ok(Math.abs(pCentre[0] - 640) < 0.01 && Math.abs(pCentre[1] - 360) < 0.01, 'phone stage centre stays at logical centre');
  const pOff = ctx.glassPointerGamePoint(600, 195);
  assert.ok(pOff[0] > (600 - 75.5) / 693 * 1280, 'phone aim point maps through the viewport-wide warp');
  assert.match(functionSource('canvasPos'), /glassPointerGamePoint\(e\.clientX, e\.clientY\)/);
});

test('phone 844x390 layout rules keep the panel 92vw, scroll the body and keep 40px targets', () => {
  const phone = glassSection.slice(glassSection.indexOf('@media (max-width: 980px), (max-height: 470px)'));
  assert.match(phone, /\.settings-overlay \{ padding: 8px 4vw; \}/);
  assert.match(phone, /\.settings-card \{\s*width: 92vw;\s*max-width: 92vw;\s*max-height: calc\(100% - 0px\);\s*padding: 10px 12px 8px;/);
  assert.match(phone, /\.settings-head \{ min-height: 44px;/);
  assert.match(phone, /\.settings-footer \{[^}]*margin-top: 7px;/s);
  assert.match(phone, /\.settings-close \{ width: 44px; height: 44px;/);
  assert.match(phone, /\.settings-switch \{ width: 64px; height: 40px; \}/);
  assert.match(phone, /\.settings-card \.vol-range \{[^}]*min-width: 160px;/s);
  assert.match(glassSection, /\.settings-overlay \{[^}]*overflow: hidden;/s);
  assert.match(glassSection, /\.settings-card \{[^}]*overflow: hidden;/s);
  assert.match(glassSection, /\.settings-body \{[^}]*flex: 1 1 auto;[^}]*min-height: 0;[^}]*overflow-y: auto;/s);
  // Panel, dim and settings button all sit below the glass pass so the panel stays inside the warped frame.
  assert.match(css, /\.settings-overlay \{[^}]*z-index: 9996;/s);
  assert.match(css, /\.glass-frame \{[^}]*z-index: 9997;/s);
  assert.match(html, /<div id="glassFrame" class="glass-frame" aria-hidden="true"><\/div>/);
  assert.match(glassSection, /body\.touch \.tap-hint \{ display: inline; \}/);
});

test('round 14 palette: new panel and glass surfaces use Iron & Ember tokens, WCAG AA, banned hexes stay out', () => {
  const lum = (hex) => {
    const ch = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  for (const fg of ['#efe2c6', '#d9c49b', '#b09e84', '#fff3da']) {
    for (const bg of ['#130c0c', '#0a0606', '#060404']) assert.ok(ratio(fg, bg) >= 4.5, fg + ' on ' + bg + ' reaches WCAG AA');
  }
  assert.ok(ratio('#c4402f', '#130c0c') < 4.5, '#c4402f stays a border only');
  // New hexes are limited to the approved bezel #080606; no other new hex enters the round 14 CSS.
  const hexes = Array.from(new Set((glassSection.match(/#[0-9a-fA-F]{6}\b/g) || []).map(h => h.toLowerCase())));
  const palette = new Set(['#060404', '#130c0c', '#0a0606', '#1c1212', '#46372d', '#8c8377', '#8f1418', '#b5382c', '#c4402f', '#d9c49b', '#efe2c6', '#b09e84', '#fff3da', '#080606']);
  assert.deepEqual(hexes.filter(h => !palette.has(h)), [], 'round 14 CSS uses only approved Iron & Ember tokens and the bezel #080606');
  assert.equal(/#080606/.test(glassCss), true);
  // Banned warm reds never return to UI files.
  const uiFiles = ['index.html', 'style.css', 'js/audio.js', 'js/core.js', 'js/game.js'];
  for (const rel of uiFiles) {
    const src = read(rel);
    assert.equal(/#ff6a55\b/i.test(src), false, rel + ' has no #ff6a55');
    assert.equal(/#e0705a\b/i.test(src), false, rel + ' has no #e0705a');
  }
});
