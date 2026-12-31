'use strict';

// Round 13: one pixel settings panel (menu, play, pause) and the Iron & Ember
// palette across every UI surface. Loose SOUND/BLOOD/CRT/FRINGE buttons are gone.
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
const manifest = read('manifest.webmanifest');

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

function fakeButton(initialClasses) {
  return {
    classList: fakeClassList(initialClasses), attrs: {}, focused: 0, handlers: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); },
    focus() { this.focused++; },
    click() { (this.handlers.click || []).forEach(fn => fn({ preventDefault() {} })); }
  };
}

const settingsStart = html.indexOf('id="settingsOverlay"');
const settingsOpenTag = html.lastIndexOf('<div', settingsStart);
const settingsEnd = html.indexOf('<div id="glassFrame"', settingsStart);
const settingsPanelHtml = html.slice(settingsOpenTag, settingsEnd);
const outsideSettings = html.slice(0, settingsOpenTag) + html.slice(settingsEnd);

test('one settings button and one settings panel replace the loose SOUND, BLOOD, CRT and FRINGE toggles', () => {
  // One button inside the stage and one full-viewport panel layer after it.
  assert.equal((html.match(/id="settingsOverlay"/g) || []).length, 1, 'one settings overlay');
  assert.equal((html.match(/id="settingsBtn"/g) || []).length, 1, 'one settings button');
  assert.ok(html.indexOf('</main>') < html.indexOf('id="settingsOverlay"'), 'panel is a full-viewport layer after the stage');
  assert.ok(html.indexOf('id="settingsBtn"') < html.indexOf('</main>'), 'settings button stays in the stage');
  assert.match(settingsPanelHtml, /role="dialog"/);
  assert.match(settingsPanelHtml, /aria-modal="true"/);
  assert.match(settingsPanelHtml, /id="settingsTitle">SETTINGS</);
  assert.match(settingsPanelHtml, /<img class="settings-crest" src="assets\/logo-64\.png"/);

  // Every switch and both sliders live inside the one panel.
  for (const id of ['audioToggle', 'bloodToggle', 'crtToggle', 'fringeToggle', 'glassToggle', 'bloomToggle', 'volPanel', 'musicVol', 'sfxVol', 'musicVolVal', 'sfxVolVal']) {
    assert.ok(settingsPanelHtml.includes('id="' + id + '"'), id + ' is inside the settings panel');
    assert.equal(outsideSettings.includes('id="' + id + '"'), false, id + ' has no loose copy outside the panel');
  }
  for (const cls of ['audio-toggle', 'blood-toggle', 'fx-toggle']) {
    assert.equal(outsideSettings.includes('class="' + cls) || outsideSettings.includes(' ' + cls + '"') || outsideSettings.includes(' ' + cls + ' '), false, 'no loose ' + cls + ' outside the panel');
  }
  // FULLSCREEN stays outside the panel as before; room code and Discord sign-in stay in the menu.
  assert.match(html, /<button class="fullscreen-toggle hidden" id="fullscreenBtn" type="button" aria-label="Toggle fullscreen" title="Fullscreen" aria-pressed="false">/);
  assert.ok(html.indexOf('id="fullscreenBtn"') > html.indexOf('id="settingsBtn"') && html.indexOf('id="fullscreenBtn"') < html.indexOf('id="settingsOverlay"'), 'fullscreen button stays outside the settings panel');
  assert.ok(html.includes('id="modeJoinCode"') && html.indexOf('id="modeJoinCode"') < html.indexOf('id="settingsOverlay"'), 'room key field stays in the multiplayer screen');
  assert.ok(html.indexOf('id="menuDiscordBtn"') < html.indexOf('id="settingsOverlay"'), 'Discord sign-in stays in the menu');
  // The panel owns the styled switches and sliders; the old loose-toggle styles are unused.
  assert.match(css, /\.settings-switch \{/);
  assert.match(css, /\.settings-card \.vol-panel \{/);
  assert.match(css, /\.settings-sliders\.hidden \{ display: none !important; \}/);
  // Settings button opens the panel from the menu, play and pause states.
  assert.match(css, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.settings-toggle \{[^}]*display: inline-flex;/s);
  assert.match(css, /\.hud\.show ~ \.settings-toggle \{[^}]*display: inline-flex;/s);
  assert.match(css, /#pause:not\(\.hidden\) ~ \.settings-toggle \{[^}]*display: inline-flex;/s);
});

test('the settings panel opens from the menu, from pause, and pauses a live run first', () => {
  const overlay = { classList: fakeClassList(['hidden', 'settings-overlay']) };
  const btn = fakeButton();
  const close = fakeButton();
  const body = { classList: fakeClassList() };
  const pauseCard = { classList: fakeClassList() };
  const pauseEl = { querySelector(sel) { return sel === '.pause-card' ? pauseCard : null; } };
  const calls = { pause: 0, guest: 0, reflect: 0 };
  let guest = false;
  const ctx = {
    console, Math,
    settingsOverlay: overlay, settingsBtn: btn, settingsCloseBtn: close,
    pauseEl, document: { body, activeElement: null },
    game: { state: 'menu' },
    isGuest: () => guest,
    pauseHostGame() { calls.pause++; ctx.game.state = 'paused'; },
    openGuestLocalPause(card) { calls.guest++; calls.guestCard = card; },
    reflectBloodToggle() { calls.reflect++; },
    reflectCrtOverlay() { calls.reflect++; },
    reflectFringeOverlay() { calls.reflect++; },
    reflectGlassWarp() { calls.reflect++; },
    reflectBloom() { calls.reflect++; },
    activeKeyTag() { return 'body'; }
  };
  vm.createContext(ctx);
  const names = ['settingsPanelOpen', 'updateSettingsAria', 'hideSettingsPanel', 'openSettingsPanel', 'syncSettingsSoundPanel', 'settingsCloseFocusTarget', 'closeSettingsPanel', 'handleSettingsKey', 'onSettingsScrimClick'];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);

  // Open from the main menu.
  assert.equal(ctx.settingsPanelOpen(), false);
  ctx.openSettingsPanel();
  assert.equal(ctx.settingsPanelOpen(), true, 'panel opens from menu');
  assert.equal(overlay.classList.contains('hidden'), false);
  assert.equal(body.classList.contains('settings-open'), true, 'body marks settings open');
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  assert.equal(calls.pause, 0, 'menu open does not pause anything');
  assert.equal(calls.reflect, 5, 'all switch reflections run on open');
  assert.equal(close.focused, 1, 'close button receives focus');
  // Tab stays with the modal trap; Escape closes and returns focus to the settings button.
  assert.equal(ctx.handleSettingsKey({ code: 'Tab', key: 'Tab', preventDefault() {} }), false);
  let prevented = false;
  const esc = { code: 'Escape', key: 'Escape', preventDefault() { prevented = true; } };
  assert.equal(ctx.handleSettingsKey(esc), true);
  assert.equal(prevented, true);
  assert.equal(ctx.settingsPanelOpen(), false, 'Escape closes the panel');
  assert.equal(body.classList.contains('settings-open'), false);
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  assert.equal(btn.focused, 1, 'focus returns to the settings button');
  // Other game keys are consumed while the panel is open.
  ctx.openSettingsPanel();
  let keyPrevented = false;
  assert.equal(ctx.handleSettingsKey({ code: 'Space', key: ' ', preventDefault() { keyPrevented = true; } }), true);
  assert.equal(keyPrevented, true, 'non-button game keys are blocked');
  ctx.onSettingsScrimClick({ target: overlay });
  assert.equal(ctx.settingsPanelOpen(), false, 'scrim click closes the panel');

  // Open from pause: no extra pause call.
  ctx.game.state = 'paused';
  ctx.openSettingsPanel();
  assert.equal(ctx.settingsPanelOpen(), true, 'panel opens from pause');
  assert.equal(calls.pause, 0, 'already paused does not pause again');
  ctx.closeSettingsPanel();
  assert.equal(ctx.settingsPanelOpen(), false);

  // Open during a live host run: pause it first so the sliders stay visible behind the panel.
  calls.pause = 0;
  ctx.game.state = 'playing';
  ctx.openSettingsPanel();
  assert.equal(calls.pause, 1, 'live run pauses first');
  assert.equal(ctx.game.state, 'paused');
  assert.equal(ctx.settingsPanelOpen(), true);
  ctx.closeSettingsPanel();

  // Guest live run: open the guest local pause instead of host pause.
  calls.pause = 0; calls.guest = 0; guest = true;
  ctx.game.state = 'playing';
  ctx.openSettingsPanel();
  assert.equal(calls.guest, 1, 'guest opens the local pause card');
  assert.equal(calls.pause, 0, 'guest never calls host pause');
  assert.equal(calls.guestCard, pauseCard);
  assert.equal(ctx.settingsPanelOpen(), true);
  ctx.closeSettingsPanel();

  // Focus trap, key guard and bindings are wired.
  assert.match(game, /function modalDialogEl\(\) \{\n  if \(typeof settingsPanelOpen === 'function' && settingsPanelOpen\(\)\) return settingsOverlay;/);
  assert.match(game, /const KEY_GUARDS = \[handleModalTabKey, handleSettingsKey,/);
  assert.match(functionSource('bindEvents'), /bindSettingsPanel\(\);/);
  const bindSrc = functionSource('bindSettingsPanel');
  assert.match(bindSrc, /settingsBtn\.addEventListener\('click', openSettingsPanel\)/);
  assert.match(bindSrc, /settingsCloseBtn\.addEventListener\('click', closeSettingsPanel\)/);
});

test('SOUND, music, effects, BLOOD, CRT, FRINGE, GLASS WARP and BLOOM all save across reloads with existing storage', () => {
  // Saga save fields survive a write/read round trip through the existing save parser.
  const saved = { musicVol: 37, sfxVol: 64, blood: false, crt: false, fringe: false, glass: false, bloom: false, highestBoss: 2, class: 'sigrun', difficulty: 'hard' };
  const reloaded = Core.parseSave(JSON.stringify(saved), {});
  assert.equal(reloaded.musicVol, 37, 'music volume reloads');
  assert.equal(reloaded.sfxVol, 64, 'effects volume reloads');
  assert.equal(reloaded.blood, false, 'BLOOD off reloads');
  assert.equal(reloaded.crt, false, 'CRT off reloads');
  assert.equal(reloaded.fringe, false, 'FRINGE off reloads');
  assert.equal(reloaded.glass, false, 'GLASS WARP off reloads');
  assert.equal(reloaded.bloom, false, 'BLOOM off reloads');
  // Defaults: music 70, effects 85, every visual effect on (old saves get glass and bloom on).
  const ctx = { console, Math, Core };
  vm.createContext(ctx);
  vm.runInContext(functionSource('defaultSave') + '\n' + functionSource('applyParsedSave'), ctx);
  const def = ctx.defaultSave();
  assert.equal(def.musicVol, 70);
  assert.equal(def.sfxVol, 85);
  assert.equal(def.blood, true);
  assert.equal(def.crt, true);
  assert.equal(def.fringe, true);
  assert.equal(def.glass, true);
  assert.equal(def.bloom, true);
  const applied = ctx.applyParsedSave(ctx.defaultSave(), reloaded);
  assert.equal(applied.musicVol, 37);
  assert.equal(applied.sfxVol, 64);
  assert.equal(applied.blood, false);
  assert.equal(applied.crt, false);
  assert.equal(applied.fringe, false);
  assert.equal(applied.glass, false);
  assert.equal(applied.bloom, false);
  const oldSave = Core.parseSave('{"cycle":2}', {});
  const oldApplied = ctx.applyParsedSave(ctx.defaultSave(), oldSave);
  assert.equal(oldApplied.glass, true, 'old saves load GLASS WARP on');
  assert.equal(oldApplied.bloom, true, 'old saves load BLOOM on');
  // All eight values survive a JSON save write (the exact localStorage format).
  const persisted = JSON.parse(JSON.stringify(Object.assign({}, applied, { version: Core.SAVE_VERSION })));
  const again = ctx.applyParsedSave(ctx.defaultSave(), Core.parseSave(JSON.stringify(persisted), {}));
  assert.equal(again.musicVol, 37);
  assert.equal(again.sfxVol, 64);
  assert.equal(again.blood, false);
  assert.equal(again.crt, false);
  assert.equal(again.fringe, false);
  assert.equal(again.glass, false);
  assert.equal(again.bloom, false);

  // Slider input writes musicVol and sfxVol into the save through writeSave.
  const volCtx = {
    console, Math,
    save: { musicVol: 70, sfxVol: 85 }, writes: 0,
    Sound: { onVolumeChange: null, setVolumes(m, s) { this.set = [m, s]; } },
    writeSave() { volCtx.writes++; return true; }
  };
  vm.createContext(volCtx);
  vm.runInContext(functionSource('bindVolumeSave'), volCtx);
  volCtx.bindVolumeSave();
  assert.deepEqual(Array.from(volCtx.Sound.set), [70, 85], 'saved volumes apply at boot');
  volCtx.Sound.onVolumeChange(37, 64);
  assert.equal(volCtx.save.musicVol, 37);
  assert.equal(volCtx.save.sfxVol, 64);
  assert.equal(volCtx.writes, 1, 'slider changes write the save');

  // SOUND mute uses the existing audio storage key and reloads as a boolean string.
  const store = {};
  const muteCtx = {
    console, Math,
    MUTE_KEY: 'ironblood.muted', muted: false,
    localStorage: { getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; }, setItem(k, v) { store[k] = String(v); } }
  };
  vm.createContext(muteCtx);
  vm.runInContext(functionSource('loadMuted', audio) + '\n' + functionSource('saveMuted', audio), muteCtx);
  muteCtx.muted = true; muteCtx.saveMuted();
  assert.equal(store['ironblood.muted'], '1', 'SOUND off writes the existing muted key');
  assert.equal(muteCtx.loadMuted(), true, 'SOUND off reloads');
  muteCtx.muted = false; muteCtx.saveMuted();
  assert.equal(store['ironblood.muted'], '0');
  assert.equal(muteCtx.loadMuted(), false, 'SOUND on reloads');
  // Every switch writes the save on click and reflects its body class.
  assert.match(functionSource('initBloodToggle'), /writeSave\(\)/);
  const fxBind = functionSource('bindFxToggle');
  assert.match(fxBind, /writeSave\(\)/);
  assert.match(functionSource('reflectCrtOverlay'), /body\.classList\.toggle\('crt-off'/);
  assert.match(functionSource('reflectFringeOverlay'), /body\.classList\.toggle\('fringe-off'/);
  assert.match(functionSource('reflectGlassWarp'), /body\.classList\.toggle\('glass-on', on\)/);
  assert.match(functionSource('reflectBloom'), /body\.classList\.toggle\('bloom-on', on\)/);
  assert.match(functionSource('initGlassToggle'), /bindFxToggle\('glassToggle', 'glass', reflectGlassWarp\)/);
  assert.match(functionSource('initBloomToggle'), /bindFxToggle\('bloomToggle', 'bloom', reflectBloom\)/);
});

test('volume sliders show only while SOUND is on and hide when SOUND is off', () => {
  assert.equal(Core.volumePanelKey('menu', true, true, false), '', 'hidden when sound is off on the menu');
  assert.equal(Core.volumePanelKey('paused', true, false, true), '', 'hidden when sound is off on pause');
  assert.equal(Core.volumePanelKey('menu', false, true, false), 'menu', 'shown on the menu while sound is on');
  assert.equal(Core.volumePanelKey('paused', false, false, true), 'pause', 'shown on pause while sound is on (including settings from play)');
  assert.equal(Core.volumePanelKey('playing', false, false, false), '', 'never shown over live play');
  // audio.js syncPanel toggles the hidden class on #volPanel from that key.
  const volPanel = {
    classList: fakeClassList(['vol-panel']), attrs: {},
    setAttribute(k, v) { this.attrs[k] = String(v); }
  };
  const menuEl = { classList: fakeClassList(['menu']) };
  const pauseEl = { classList: fakeClassList(['pause', 'hidden']) };
  const audioCtx = {
    console, Math, IB: { Core }, volPanel, menuEl, pauseEl, muted: true, panelKey: 'init'
  };
  vm.createContext(audioCtx);
  vm.runInContext(functionSource('syncPanel', audio), audioCtx);
  audioCtx.syncPanel('menu');
  assert.equal(volPanel.classList.contains('hidden'), true, 'SOUND off hides the sliders');
  audioCtx.muted = false;
  audioCtx.syncPanel('menu');
  assert.equal(volPanel.classList.contains('hidden'), false, 'SOUND on shows the sliders in the settings panel');
  assert.equal(volPanel.attrs['aria-hidden'], 'false');
  audioCtx.muted = true;
  audioCtx.syncPanel('menu');
  assert.equal(volPanel.classList.contains('hidden'), true, 'turning SOUND off hides them again');
  assert.equal(volPanel.attrs['aria-hidden'], 'true');
  // Panel markup keeps both sliders inside #volPanel so audio.js drives their visibility.
  assert.match(settingsPanelHtml, /<div class="settings-sliders vol-panel hidden" id="volPanel" role="group" aria-label="Volume">/);
  assert.match(settingsPanelHtml, /id="musicVol"[^>]*type="range"/);
  assert.match(settingsPanelHtml, /id="sfxVol"[^>]*type="range"/);
  assert.match(audio, /volPanel\.classList\.toggle\('hidden', !key\)/);
});

test('settings panel and button use the Iron & Ember pixel style, 40px targets, and clear the HUD/touch controls', () => {
  // Pixel settings button: dark panel, 2px border, hard shadow, VT323, 44px+ hit target.
  assert.match(css, /\.settings-toggle \{[^}]*min-width: 44px;[^}]*min-height: 44px;[^}]*background: #130c0c;[^}]*color: #d9c49b;[^}]*border: 2px solid #46372d;[^}]*box-shadow: 2px 2px 0 #000;[^}]*font-family: "VT323", "Courier New", monospace;/s);
  assert.match(css, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.settings-toggle \{[^}]*height: 44px;[^}]*min-height: 44px;/s);
  // Approved mock panel: 560 wide, top 40, 3px border, #130c0c fill, 8px hard shadow, no radius.
  const overlay = /\.settings-overlay \{([^}]*)\}/.exec(css);
  assert.ok(overlay, '.settings-overlay rule');
  assert.match(overlay[1], /position: fixed;/);
  assert.match(overlay[1], /inset: 0;/);
  assert.match(overlay[1], /z-index: 9996;/);
  assert.match(overlay[1], /padding: calc\(40 \* var\(--u\)\)/);
  assert.match(overlay[1], /background: rgba\(6, 4, 4, 0\.74\);/);
  const card = /\.settings-card \{([^}]*)\}/.exec(css);
  assert.ok(card, '.settings-card rule');
  assert.match(card[1], /width: calc\(560 \* var\(--u\)\);/);
  assert.match(card[1], /background: #130c0c;/);
  assert.match(card[1], /border: calc\(3 \* var\(--u\)\) solid #46372d;/);
  assert.match(card[1], /border-radius: 0;/);
  assert.match(card[1], /box-shadow: calc\(8 \* var\(--u\)\) calc\(8 \* var\(--u\)\) 0 #000;/);
  assert.match(card[1], /padding: calc\(22 \* var\(--u\)\) calc\(24 \* var\(--u\)\)/);
  assert.match(css, /\.settings-crest \{[^}]*image-rendering: pixelated;/s);
  assert.match(css, /\.settings-kicker \{[^}]*font-size: calc\(17 \* var\(--u\)\);[^}]*letter-spacing: calc\(4 \* var\(--u\)\);/s);
  assert.match(css, /\.settings-title \{[^}]*font-size: calc\(38 \* var\(--u\)\);[^}]*letter-spacing: calc\(2 \* var\(--u\)\);/s);
  assert.match(css, /\.settings-close \{[^}]*width: calc\(40 \* var\(--u\)\);[^}]*height: calc\(40 \* var\(--u\)\);[^}]*background: #0a0606;[^}]*border: calc\(2 \* var\(--u\)\) solid #46372d;[^}]*box-shadow: calc\(2 \* var\(--u\)\) calc\(2 \* var\(--u\)\) 0 #000;/s);
  // AUDIO: SOUND 46px row, slider track 280x10, value at right; sliders collapse when SOUND is off.
  assert.match(css, /\.settings-row-sound \{[^}]*height: calc\(46 \* var\(--u\)\);/s);
  assert.match(css, /\.settings-card \.vol-range \{[^}]*flex: 0 0 calc\(280 \* var\(--u\)\);[^}]*width: calc\(280 \* var\(--u\)\);/s);
  assert.match(css, /\.settings-card \.vol-range::-webkit-slider-runnable-track \{[^}]*height: calc\(10 \* var\(--u\)\);/s);
  assert.match(css, /\.settings-card \.vol-range::-webkit-slider-thumb \{[^}]*width: calc\(16 \* var\(--u\)\);[^}]*height: calc\(26 \* var\(--u\)\);[^}]*background: #fff3da;[^}]*border: calc\(2 \* var\(--u\)\) solid #1c1212;/s);
  // DIVIDER + five 46px visual rows with 2px border and 2px hard shadow.
  assert.match(css, /\.settings-divider \{[^}]*height: calc\(3 \* var\(--u\)\);/s);
  assert.match(css, /\.settings-fx-row \{[^}]*height: calc\(46 \* var\(--u\)\);[^}]*padding: 0 calc\(14 \* var\(--u\)\);[^}]*background: #0a0606;[^}]*border: calc\(2 \* var\(--u\)\) solid #46372d;[^}]*box-shadow: calc\(2 \* var\(--u\)\) calc\(2 \* var\(--u\)\) 0 #000;/s);
  // 64x32 switches: red ON, deep OFF, bone knob, hover/focus border #c4402f, AA focus ring.
  assert.match(css, /\.settings-switch \{[^}]*width: calc\(64 \* var\(--u\)\);[^}]*height: calc\(32 \* var\(--u\)\);/s);
  assert.match(css, /\.settings-switch::before \{[^}]*background: #8f1418;[^}]*border: calc\(3 \* var\(--u\)\) solid #b5382c;[^}]*box-shadow: calc\(2 \* var\(--u\)\) calc\(2 \* var\(--u\)\) 0 #000;/s);
  assert.match(css, /\.switch-knob \{[^}]*width: calc\(20 \* var\(--u\)\);[^}]*height: calc\(20 \* var\(--u\)\);[^}]*background: #fff3da;/s);
  assert.match(css, /\.settings-switch\.off::before \{ background: #0a0606; border-color: #46372d; \}/);
  assert.match(css, /\.settings-switch\.off \.switch-knob \{[^}]*background: #b09e84;/s);
  assert.match(css, /\.settings-switch:hover::before, \.settings-switch:focus-visible::before \{ border-color: #c4402f; \}/);
  assert.match(css, /\.settings-switch:focus-visible \{[^}]*outline: calc\(2 \* var\(--u\)\) solid #d9c49b;[^}]*outline-offset: calc\(2 \* var\(--u\)\);/s);
  // Footer: muted save note left, gold close hint right; touch body shows TAP X TO CLOSE.
  assert.match(css, /\.settings-footer \{[^}]*color: #b09e84;[^}]*font-size: calc\(15 \* var\(--u\)\);/s);
  assert.match(css, /\.settings-close-hint \{ color: #d9c49b;[^}]*\}/);
  assert.match(css, /body\.touch \.key-hint \{ display: none; \}/);
  assert.match(css, /body\.touch \.tap-hint \{ display: inline; \}/);
  // 844x390 phone: 92vw panel, body scrolls, header/footer fixed, targets 40px+, track >= 160px.
  const phone = css.slice(css.indexOf('@media (max-width: 980px), (max-height: 470px)'));
  assert.match(phone, /\.settings-overlay \{ padding: 8px 4vw; \}/);
  assert.match(phone, /\.settings-card \{\s*width: 92vw;\s*max-width: 92vw;/);
  assert.match(phone, /\.settings-body \{ margin-top: 6px; \}/);
  assert.match(phone, /\.settings-close \{ width: 44px; height: 44px;/);
  assert.match(phone, /\.settings-switch \{ width: 64px; height: 40px; \}/);
  assert.match(phone, /\.settings-card \.vol-range \{[^}]*min-width: 160px;[^}]*max-width: 280px;[^}]*height: 42px;/s);
  assert.match(css, /\.settings-body \{[^}]*min-height: 0;[^}]*overflow-y: auto;/s);
  assert.match(css, /\.settings-head \{[^}]*flex: none;/s);
  // While the panel is open, the HUD and touch controls are hidden so nothing overlaps.
  assert.match(css, /body\.settings-open \.hud,\s*\nbody\.settings-open #touchUI \{ visibility: hidden !important; pointer-events: none !important; \}/);
  assert.match(css, /body\.settings-open \.settings-toggle \{ display: none !important; \}/);
});

test('Iron & Ember palette is applied to every UI surface and retires #ff6a55 and #e0705a', () => {
  const palette = ['#060404', '#0e0808', '#130c0c', '#0a0606', '#1c1212', '#46372d', '#8c8377', '#8f1418', '#b5382c', '#c4402f', '#d9c49b', '#efe2c6', '#b09e84', '#fff3da'];
  // Round 18 A6: approved gold boss-boon frame, glow and panel colours.
  const goldPalette = ['#a17a3a', '#d8ab5c', '#fff0bf', '#f0d08c', '#c79a4c', '#ffe6a8', '#b0853f', '#e3b866', '#fff6d4', '#f7d996', '#d4a552', '#ffedb6', '#241716', '#170f0f'];
  // Round 23 Three Rails additions: TEMPER family #e3a55e, Art class slate #a9c4dc, muted open slot #8f7f6b.
  // Round 25 screen restyle additions: class colours from the approved mockups,
  // selected/idle card fills, chip/tag fills, row dividers and the Discord blue button.
  const round25Palette = ['#d9b566', '#d16a38', '#c9655a', '#1a1214', '#1f1315', '#0e0708', '#2a1f19', '#5865f2', '#7983f5', '#4752c4', '#9aa2ff'];
  const allowed = new Set(palette.concat(['#000000', '#080606', '#c9f08a', '#566b31', '#2a0d0c', '#e3a55e', '#a9c4dc', '#8f7f6b'], goldPalette, round25Palette)); // #080606 = approved glass bezel (round 14); last three = approved HUD difficulty chips (round 15)
  // All approved colours are present and CSS uses only these (plus #000 hard shadows).
  for (const hex of palette) assert.ok(css.toLowerCase().includes(hex), 'palette colour present in CSS: ' + hex);
  const cssHexes = Array.from(new Set((css.match(/#[0-9a-fA-F]{6}\b/g) || []).map(h => h.toLowerCase())));
  assert.deepEqual(cssHexes.filter(h => !allowed.has(h)), [], 'style.css uses only Iron & Ember colours');
  const shortHexes = Array.from(new Set((css.match(/#[0-9a-fA-F]{3}\b/g) || []).map(h => h.toLowerCase())));
  assert.deepEqual(shortHexes.filter(h => h !== '#000'), [], 'only #000 shorthand is allowed for hard shadows');
  // All rgba() triples come from the approved palette or black.
  const rgbAllowed = new Set(['6, 4, 4', '14, 8, 8', '19, 12, 12', '10, 6, 6', '28, 18, 18', '70, 55, 45', '140, 131, 119', '143, 20, 24', '181, 56, 44', '196, 64, 47', '217, 196, 155', '239, 226, 198', '176, 158, 132', '255, 243, 218', '0, 0, 0',
    '255, 213, 130', '255, 226, 160', '255, 216, 138', '255, 228, 163', '255, 244, 208', '255, 247, 216', '255, 220, 150', '255, 214, 130']);
  for (const m of css.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
    assert.ok(rgbAllowed.has(m[1] + ', ' + m[2] + ', ' + m[3]), 'rgba triple from palette: ' + m[0]);
  }
  // #c4402f is a border/focus ring only, never small text.
  assert.equal(/(^|[;{\s])color\s*:\s*#c4402f\b/i.test(css), false, 'no text uses #c4402f');
  assert.equal(/(^|[;{\s])-webkit-text-fill-color\s*:\s*#c4402f\b/i.test(css), false);
  assert.ok((css.match(/#c4402f/g) || []).length >= 10, 'hover/focus borders use #c4402f');
  for (const m of css.matchAll(/#c4402f/gi)) {
    const before = css.slice(0, m.index);
    const declStart = Math.max(before.lastIndexOf('{'), before.lastIndexOf(';')) + 1;
    const decl = before.slice(declStart);
    assert.ok(/^\s*(border(?:-[a-z]+)*|outline(?:-[a-z]+)*|box-shadow)\s*:\s*[^;{}]*$/i.test(decl), 'c4402f only in border/outline contexts: ' + decl.trim().slice(0, 80));
  }
  // #ff6a55 and #e0705a are retired from every UI file, excluding per-boon colours and sprite/art files.
  const uiFiles = ['index.html', 'style.css', 'manifest.webmanifest', 'js/audio.js', 'js/core.js', 'js/discord.js', 'js/game.js', 'js/leaderboard.js', 'js/namefilter.js', 'js/presence.js', 'js/settings.js'];
  const artFiles = ['js/arenaart.js', 'js/art.js', 'js/bossart.js', 'js/bosstransform.js', 'js/enemyart.js', 'js/enemysprites.js', 'js/fxart.js', 'js/sprites.js'];
  const boonsBlock = /const UPGRADES = \[[\s\S]*?\n\];/.exec(game);
  assert.ok(boonsBlock, 'per-boon colour block found');
  for (const rel of uiFiles) {
    let src = read(rel);
    if (rel === 'js/game.js') src = src.replace(boonsBlock[0], '');
    assert.equal(/#ff6a55\b/i.test(src), false, rel + ' has no #ff6a55');
    assert.equal(/#e0705a\b/i.test(src), false, rel + ' has no #e0705a');
  }
  for (const rel of artFiles) assert.ok(fs.existsSync(path.join(root, rel)), 'excluded art file still present: ' + rel);
  // Inline UI colour tokens changed to the palette.
  assert.match(game, /menuStatusEl\.style\.color = kind === 'err' \? '#efe2c6' : \(kind === 'ok' \? '#d9c49b' : ''\);/);
  assert.match(game, /modeStatusEl\.style\.color = kind === 'err' \? '#efe2c6' : \(kind === 'ok' \? '#d9c49b' : ''\);/);
  assert.match(game, /hudPlayerName\.style\.color = '#efe2c6';/);
  // Manifest and page background carry the palette.
  assert.equal(JSON.parse(manifest).background_color, '#060404');
  assert.equal(JSON.parse(manifest).theme_color, '#060404');
  assert.match(html, /<meta name="theme-color" content="#060404">/);
  // Rotate screen, HUD plates, overlays, replay box, boon pick, leaderboard and controls all use the new tokens.
  for (const marker of ['.rotate-hint', '#pause', '#menu .menu-panel', '#menu .replay-box', '.hud-plate', '.boon-slot', '#upgrade', '#leaderboard', '.upgrade-card.synergy-active', '.boss-name.rage']) {
    assert.ok(css.includes(marker), 'surface covered: ' + marker);
  }

  // WCAG AA 4.5:1 for small text on dark panels; red edge and hover red are never text colours.
  const lum = (hex) => {
    const ch = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  for (const fg of ['#efe2c6', '#d9c49b', '#b09e84', '#8c8377', '#fff3da']) {
    for (const bg of ['#130c0c', '#0a0606', '#1c1212', '#060404']) {
      assert.ok(ratio(fg, bg) >= 4.5, fg + ' on ' + bg + ' reaches WCAG AA');
    }
  }
  assert.ok(ratio('#c4402f', '#130c0c') < 4.5, '#c4402f is not readable as small text');
  assert.ok(ratio('#fff3da', '#8f1418') >= 4.5, 'primary button text passes on red fill');
  assert.ok(ratio('#fff3da', '#b5382c') >= 4.5, 'button text passes on red edge');
  assert.ok(ratio('#060404', '#d9c49b') >= 4.5, 'dark text passes on gold badges');
});
