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
const settingsEnd = html.indexOf('id="settingsBtn"');
const settingsOpenTag = html.lastIndexOf('<div', settingsStart);
const settingsPanelHtml = html.slice(settingsOpenTag, settingsEnd);
const outsideSettings = html.slice(0, settingsOpenTag) + html.slice(settingsEnd);

test('one settings button and one settings panel replace the loose SOUND, BLOOD, CRT and FRINGE toggles', () => {
  // One button and one panel.
  assert.equal((html.match(/id="settingsOverlay"/g) || []).length, 1, 'one settings overlay');
  assert.equal((html.match(/id="settingsBtn"/g) || []).length, 1, 'one settings button');
  assert.match(settingsPanelHtml, /role="dialog"/);
  assert.match(settingsPanelHtml, /aria-modal="true"/);
  assert.match(settingsPanelHtml, /id="settingsTitle">SETTINGS</);
  assert.ok(html.indexOf('id="settingsBtn"') > html.indexOf('id="settingsOverlay"'), 'button sits after the panel overlay');

  // All four switches and both sliders live inside the one panel.
  for (const id of ['audioToggle', 'bloodToggle', 'crtToggle', 'fringeToggle', 'volPanel', 'musicVol', 'sfxVol', 'musicVolVal', 'sfxVolVal']) {
    assert.ok(settingsPanelHtml.includes('id="' + id + '"'), id + ' is inside the settings panel');
    assert.equal(outsideSettings.includes('id="' + id + '"'), false, id + ' has no loose copy outside the panel');
  }
  for (const cls of ['audio-toggle', 'blood-toggle', 'fx-toggle', 'vol-panel']) {
    assert.equal(outsideSettings.includes('class="' + cls) || outsideSettings.includes(' ' + cls + '"') || outsideSettings.includes(' ' + cls + ' '), false, 'no loose ' + cls + ' outside the panel');
  }
  // FULLSCREEN stays outside the panel as before; room code and Discord sign-in stay in the menu.
  assert.match(html, /<button class="fullscreen-toggle hidden" id="fullscreenBtn" type="button" aria-label="Toggle fullscreen" title="Fullscreen" aria-pressed="false">/);
  assert.ok(html.indexOf('id="fullscreenBtn"') > settingsEnd, 'fullscreen button stays outside the settings panel');
  assert.ok(html.includes('id="joinCode"') && html.indexOf('id="joinCode"') < html.indexOf('id="settingsOverlay"'), 'room key field stays in its screen');
  assert.ok(html.indexOf('id="menuDiscordBtn"') < html.indexOf('id="settingsOverlay"'), 'Discord sign-in stays in the menu');
  // The panel owns the styled switches and sliders.
  assert.match(css, /\.settings-card \.audio-toggle,\s*\n\.settings-card \.blood-toggle,\s*\n\.settings-card \.fx-toggle \{/);
  assert.match(css, /\.settings-card \.vol-panel \{/);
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
    activeKeyTag() { return 'body'; }
  };
  vm.createContext(ctx);
  const names = ['settingsPanelOpen', 'hideSettingsPanel', 'openSettingsPanel', 'syncSettingsSoundPanel', 'closeSettingsPanel', 'handleSettingsKey', 'onSettingsScrimClick'];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);

  // Open from the main menu.
  assert.equal(ctx.settingsPanelOpen(), false);
  ctx.openSettingsPanel();
  assert.equal(ctx.settingsPanelOpen(), true, 'panel opens from menu');
  assert.equal(overlay.classList.contains('hidden'), false);
  assert.equal(body.classList.contains('settings-open'), true, 'body marks settings open');
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  assert.equal(calls.pause, 0, 'menu open does not pause anything');
  assert.equal(calls.reflect, 3, 'toggle reflections run on open');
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

test('SOUND, music, effects, BLOOD, CRT and FRINGE all save across reloads with existing storage', () => {
  // Saga save fields survive a write/read round trip through the existing save parser.
  const saved = { musicVol: 37, sfxVol: 64, blood: false, crt: false, fringe: false, highestBoss: 2, class: 'sigrun', difficulty: 'hard' };
  const reloaded = Core.parseSave(JSON.stringify(saved), {});
  assert.equal(reloaded.musicVol, 37, 'music volume reloads');
  assert.equal(reloaded.sfxVol, 64, 'effects volume reloads');
  assert.equal(reloaded.blood, false, 'BLOOD off reloads');
  assert.equal(reloaded.crt, false, 'CRT off reloads');
  assert.equal(reloaded.fringe, false, 'FRINGE off reloads');
  // Defaults keep every setting on/at 100.
  const ctx = { console, Math, Core };
  vm.createContext(ctx);
  vm.runInContext(functionSource('defaultSave') + '\n' + functionSource('applyParsedSave'), ctx);
  const def = ctx.defaultSave();
  assert.equal(def.musicVol, 100);
  assert.equal(def.sfxVol, 100);
  assert.equal(def.blood, true);
  assert.equal(def.crt, true);
  assert.equal(def.fringe, true);
  const applied = ctx.applyParsedSave(ctx.defaultSave(), reloaded);
  assert.equal(applied.musicVol, 37);
  assert.equal(applied.sfxVol, 64);
  assert.equal(applied.blood, false);
  assert.equal(applied.crt, false);
  assert.equal(applied.fringe, false);
  // All six values survive a JSON save write (the exact localStorage format).
  const persisted = JSON.parse(JSON.stringify(Object.assign({}, applied, { version: Core.SAVE_VERSION })));
  const again = ctx.applyParsedSave(ctx.defaultSave(), Core.parseSave(JSON.stringify(persisted), {}));
  assert.equal(again.musicVol, 37);
  assert.equal(again.sfxVol, 64);
  assert.equal(again.blood, false);
  assert.equal(again.crt, false);
  assert.equal(again.fringe, false);

  // Slider input writes musicVol and sfxVol into the save through writeSave.
  const volCtx = {
    console, Math,
    save: { musicVol: 100, sfxVol: 100 }, writes: 0,
    Sound: { onVolumeChange: null, setVolumes(m, s) { this.set = [m, s]; } },
    writeSave() { volCtx.writes++; return true; }
  };
  vm.createContext(volCtx);
  vm.runInContext(functionSource('bindVolumeSave'), volCtx);
  volCtx.bindVolumeSave();
  assert.deepEqual(Array.from(volCtx.Sound.set), [100, 100], 'saved volumes apply at boot');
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
  // BLOOD and FX toggles write the save on click.
  assert.match(functionSource('initBloodToggle'), /writeSave\(\)/);
  const fxBind = functionSource('bindFxToggle');
  assert.match(fxBind, /writeSave\(\)/);
  assert.match(functionSource('reflectCrtOverlay'), /body\.classList\.toggle\('crt-off'/);
  assert.match(functionSource('reflectFringeOverlay'), /body\.classList\.toggle\('fringe-off'/);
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
  assert.match(settingsPanelHtml, /<div class="vol-panel hidden" id="volPanel" role="group" aria-label="Volume">/);
  assert.match(settingsPanelHtml, /id="musicVol"[^>]*type="range"/);
  assert.match(settingsPanelHtml, /id="sfxVol"[^>]*type="range"/);
  assert.match(audio, /volPanel\.classList\.toggle\('hidden', !key\)/);
});

test('settings panel and button use the Iron & Ember pixel style, 40px targets, and clear the HUD/touch controls', () => {
  // Pixel button: dark panel, 3px border, hard shadow, VT323, 40px+.
  assert.match(css, /\.settings-toggle \{[^}]*min-width: 44px;[^}]*min-height: 44px;[^}]*background: #130c0c;[^}]*color: #d9c49b;[^}]*border: 2px solid #46372d;[^}]*box-shadow: 2px 2px 0 #000;[^}]*font-family: "VT323", "Courier New", monospace;/s);
  assert.match(css, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.settings-toggle \{[^}]*height: 44px;[^}]*min-height: 44px;/s);
  assert.match(css, /\.hud\.show ~ \.settings-toggle \{[^}]*width: max\(44px, calc\(var\(--s\) \* 2\.3\)\);[^}]*height: max\(44px, calc\(var\(--s\) \* 2\.3\)\);[^}]*min-width: 44px;[^}]*min-height: 44px;/s);
  assert.match(css, /#pause:not\(\.hidden\) ~ \.settings-toggle \{[^}]*width: max\(44px, calc\(var\(--s\) \* 2\.8\)\);[^}]*height: max\(44px, calc\(var\(--s\) \* 2\.8\)\);[^}]*min-width: 44px;[^}]*min-height: 44px;/s);
  // Panel: 3px border, hard shadow, VT323, dark surface.
  assert.match(css, /\.settings-card \{[^}]*background: #130c0c;[^}]*border: 3px solid #46372d;[^}]*box-shadow: 8px 8px 0 #000;[^}]*color: #efe2c6;/s);
  assert.match(css, /\.settings-overlay \{[^}]*font-family: "VT323", "Courier New", monospace;/s);
  assert.match(css, /\.settings-title \{[^}]*font-family: "VT323", "Courier New", monospace;/s);
  // Panel targets are 40px+ (44px close and toggles, 44px slider strips).
  assert.match(css, /\.settings-close \{[^}]*min-width: 44px;[^}]*min-height: 44px;/s);
  assert.match(css, /\.settings-card \.audio-toggle,\s*\n\.settings-card \.blood-toggle,\s*\n\.settings-card \.fx-toggle \{[^}]*height: clamp\(44px, calc\(var\(--s\) \* 2\.6\), 64px\);[^}]*min-height: 44px;/s);
  assert.match(css, /\.settings-card \.vol-range \{[^}]*height: clamp\(44px, calc\(var\(--s\) \* 2\.2\), 60px\);/s);
  // Hover/focus borders only use #c4402f, never text.
  assert.match(css, /\.settings-toggle:hover, \.settings-toggle:focus-visible \{[^}]*border-color:\s*#c4402f;/s);
  assert.match(css, /\.settings-card \.audio-toggle:focus-visible,\s*\n\.settings-card \.blood-toggle:focus-visible,\s*\n\.settings-card \.fx-toggle:focus-visible \{ outline:\s*2px solid #c4402f;/);
  // Fits the 844x390 phone landscape without scrolling or cut-off.
  assert.match(css, /@media \(max-width: 980px\), \(max-height: 470px\) \{[\s\S]*?\.settings-card \{ width: min\(94%, 500px\); padding: 10px; gap: 8px; box-shadow: 5px 5px 0 #000; \}/);
  assert.match(css, /@media \(max-height: 420px\) \{[\s\S]*?\.settings-hint \{ display: none; \}/);
  assert.match(css, /\.settings-card \{[^}]*max-height: 100%;[^}]*overflow: hidden;/s);
  // While the panel is open, the HUD and touch controls are hidden so nothing overlaps.
  assert.match(css, /body\.settings-open \.hud,\s*\nbody\.settings-open #touchUI \{ visibility: hidden !important; pointer-events: none !important; \}/);
  assert.match(css, /body\.settings-open \.settings-toggle \{ display: none !important; \}/);
  assert.match(css, /\.settings-overlay \{[^}]*z-index: 60;/s);
});

test('Iron & Ember palette is applied to every UI surface and retires #ff6a55 and #e0705a', () => {
  const palette = ['#060404', '#0e0808', '#130c0c', '#0a0606', '#1c1212', '#46372d', '#8c8377', '#8f1418', '#b5382c', '#c4402f', '#d9c49b', '#efe2c6', '#b09e84', '#fff3da'];
  const allowed = new Set(palette.concat(['#000000']));
  // All approved colours are present and CSS uses only these (plus #000 hard shadows).
  for (const hex of palette) assert.ok(css.toLowerCase().includes(hex), 'palette colour present in CSS: ' + hex);
  const cssHexes = Array.from(new Set((css.match(/#[0-9a-fA-F]{6}\b/g) || []).map(h => h.toLowerCase())));
  assert.deepEqual(cssHexes.filter(h => !allowed.has(h)), [], 'style.css uses only Iron & Ember colours');
  const shortHexes = Array.from(new Set((css.match(/#[0-9a-fA-F]{3}\b/g) || []).map(h => h.toLowerCase())));
  assert.deepEqual(shortHexes.filter(h => h !== '#000'), [], 'only #000 shorthand is allowed for hard shadows');
  // All rgba() triples come from the approved palette or black.
  const rgbAllowed = new Set(['6, 4, 4', '14, 8, 8', '19, 12, 12', '10, 6, 6', '28, 18, 18', '70, 55, 45', '140, 131, 119', '143, 20, 24', '181, 56, 44', '196, 64, 47', '217, 196, 155', '239, 226, 198', '176, 158, 132', '255, 243, 218', '0, 0, 0']);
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
  const uiFiles = ['index.html', 'style.css', 'manifest.webmanifest', 'js/audio.js', 'js/core.js', 'js/devpanel.js', 'js/discord.js', 'js/game.js', 'js/leaderboard.js', 'js/namefilter.js', 'js/presence.js', 'js/settings.js'];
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
