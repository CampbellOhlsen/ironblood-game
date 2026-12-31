'use strict';

// Round 20 phone fixes: touch controls stay restored during play (after wave
// boons and pause), settings cannot open over the multiplayer room-code field,
// coarse-pointer pause screens show touch controls even without body.touch,
// and the rotate screen uses the menu tokens with a gold kicker, bone title
// and bone body text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function functionSource(name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(game);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = game.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < game.length; i++) {
    const c = game[i], n = game[i + 1];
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
    else if (c === '}') {
      depth--;
      if (depth === 0) return game.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function load(names, extra) {
  const ctx = Object.assign({ console }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  return ctx;
}

function fakeClassList(initial) {
  const set = new Set((initial || '').split(/\s+/).filter(Boolean));
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    toggle(c, force) { if (force === undefined) { if (set.has(c)) set.delete(c); else set.add(c); } else if (force) set.add(c); else set.delete(c); },
    contains(c) { return set.has(c); },
    list() { return [...set].join(' '); }
  };
}

function fakeEl(classes) {
  return { classList: fakeClassList(classes), attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
}

test('round 20: touch controls are restored after wave picks and pause, and stay in sync with play state', () => {
  const touchUI = fakeEl('touch-ui hidden');
  const pauseEl = fakeEl('screen hidden');
  const sagaEl = fakeEl('screen hidden');
  let settingsOpen = false, controlsOpen = false;
  const env = {
    isTouch: true,
    game: { state: 'upgrade', stageWave: 0 },
    touchUI, pauseEl, sagaEl,
    settingsPanelOpen: () => settingsOpen,
    controlsIntroOpen: () => controlsOpen
  };
  const ctx = load(['setTouchVisible', 'touchControlsWanted', 'syncTouchControlsVisibility'], env);
  // Closing a wave boon: playing + overlays closed shows both controls.
  ctx.game.state = 'playing';
  ctx.syncTouchControlsVisibility();
  assert.equal(touchUI.classList.contains('hidden'), false, 'touch UI shown after boon pick');
  assert.equal(touchUI.attrs['aria-hidden'], 'false');
  // The upgrade picker itself hides controls.
  ctx.game.state = 'upgrade';
  ctx.syncTouchControlsVisibility();
  assert.equal(touchUI.classList.contains('hidden'), true, 'touch UI hidden during upgrade');
  // Wave pick resumes play; the frame sync restores controls from state alone.
  ctx.game.state = 'playing';
  touchUI.classList.add('hidden');
  ctx.syncTouchControlsVisibility();
  assert.equal(touchUI.classList.contains('hidden'), false, 'frame sync restores touch UI after wave pick');
  // A paused/hidden state syncs controls back off and on again.
  pauseEl.classList.remove('hidden');
  ctx.syncTouchControlsVisibility();
  assert.equal(touchUI.classList.contains('hidden'), true, 'pause hides controls');
  pauseEl.classList.add('hidden');
  ctx.syncTouchControlsVisibility();
  assert.equal(touchUI.classList.contains('hidden'), false, 'resume shows controls again');
  // Local guest pause and controls intro hold controls off; settings panel too.
  controlsOpen = true; ctx.syncTouchControlsVisibility();
  assert.equal(touchUI.classList.contains('hidden'), true, 'controls guide hides touch UI');
  controlsOpen = false; ctx.syncTouchControlsVisibility();
  assert.equal(touchUI.classList.contains('hidden'), false);
  settingsOpen = true; ctx.syncTouchControlsVisibility();
  assert.equal(touchUI.classList.contains('hidden'), true, 'settings hides touch UI');
  settingsOpen = false; ctx.syncTouchControlsVisibility();
  assert.equal(touchUI.classList.contains('hidden'), false);
  // Desktop is never shown touch controls.
  const desktop = load(['syncTouchControlsVisibility'], { isTouch: false, touchUI: fakeEl('touch-ui'), game: { state: 'playing' } });
  desktop.syncTouchControlsVisibility();
  assert.equal(desktop.touchUI.classList.contains('hidden'), false, 'desktop touchUI is left untouched (never shown by CSS)');
  // The frame loop runs the sync every frame, and wave/boss transitions still restore directly.
  assert.match(functionSource('frame'), /updateFrameSimulation\(dt\);\s*syncTouchControlsVisibility\(\);/);
  assert.match(functionSource('beginStageWave'), /setTouchVisible\(true\);/);
  assert.match(functionSource('beginBossFight'), /setTouchVisible\(true\);/);
  assert.match(functionSource('startRound'), /setTouchVisible\(true\);/);
});

test('round 20: settings panel cannot open over the multiplayer room-code field', () => {
  const body = fakeEl('');
  const settingsOverlay = fakeEl('settings-overlay hidden');
  let aria = null, opened = 0;
  const ctx = load(['openSettingsPanel'], {
    game: { state: 'modes' },
    document: { body },
    settingsOverlay,
    settingsPanelOpen: () => false,
    isGuest: () => false,
    pauseEl: fakeEl('screen hidden'),
    pauseHostGame() { opened++; },
    openGuestLocalPause() {},
    rememberSettingsTrigger() {},
    updateSettingsAria(v) { aria = v; },
    reflectBloodToggle() {}, reflectCrtOverlay() {}, reflectFringeOverlay() {}, reflectGlassWarp() {}, reflectBloom() {},
    syncSettingsSoundPanel() {},
    settingsCloseBtn: { focus() {} }
  });
  for (const state of ['modes', 'lobby', 'joinPick', 'upgrade', 'ended']) {
    ctx.game.state = state;
    ctx.openSettingsPanel();
    assert.equal(settingsOverlay.classList.contains('hidden'), true, 'settings stays closed in ' + state);
    assert.equal(aria, null);
  }
  for (const state of ['menu', 'paused']) {
    ctx.game.state = state;
    ctx.openSettingsPanel();
    assert.equal(settingsOverlay.classList.contains('hidden'), false, 'settings opens in ' + state);
    assert.equal(body.classList.contains('settings-open'), true);
    settingsOverlay.classList.add('hidden'); body.classList.remove('settings-open');
  }
  assert.match(functionSource('openSettingsPanel'), /if \(!allowed\[game\.state\]\) return;/);
  const multi = html.slice(html.indexOf('id="multiplayer"'), html.indexOf('id="joinPick"'));
  assert.ok(multi.includes('id="modeJoinCode"'), 'room-code field remains on the multiplayer screen');
  assert.ok(css.includes('body.settings-open .hud,\nbody.settings-open #touchUI'), 'settings-open keeps the existing overlay rules');
});

test('round 20: phone pause screen shows touch controls without relying only on body.touch', () => {
  const pauseCss = css.slice(css.indexOf('/* ---------- phone pause menu'), css.indexOf('/* ---------- pixel rotate screen'));
  assert.match(pauseCss, /@media \(pointer: coarse\) \{[\s\S]*?#pause \.pause-keys\.desktop-keys \{ display: none; \}[\s\S]*?#pause \.pause-keys\.touch-keys \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[\s\S]*?#pause \.pause-keys\.touch-keys > div \{[\s\S]*?min-height: 40px;[\s\S]*?#pause \.press-hint \{ display: none; \}/);
  assert.match(pauseCss, /body\.touch #pause \.pause-keys\.desktop-keys \{ display: none; \}/, 'body.touch rule stays');
  assert.match(game, /matchMedia\('\(any-pointer: coarse\)'\)/, 'touch detection checks any coarse pointer');
  assert.match(game, /matchMedia\('\(hover: none\)'\)/, 'touch detection checks hover none');
  assert.match(game, /'ontouchstart' in window/, 'touch detection checks touch events');
  const touchKeys = html.slice(html.indexOf('<div class="pause-keys touch-keys"'), html.indexOf('<div class="pause-actions">'));
  assert.equal((touchKeys.match(/<div>/g) || []).length, 5, 'five touch rows remain');
  assert.equal(/<kbd>/.test(touchKeys), false, 'no keyboard keys in touch rows');
});

test('round 20: rotate screen uses the menu panel, gold kicker, bone title and bone body', () => {
  const hint = html.slice(html.indexOf('<div class="rotate-hint" aria-hidden="true">'), html.indexOf('</div>\n  </main>'));
  assert.match(hint, /<div class="rotate-kicker">THE SHIELD WALL AWAITS<\/div>/);
  assert.match(hint, /<div class="rotate-title">TURN YOUR PHONE SIDEWAYS<\/div>/);
  assert.match(hint, /<div class="rotate-sub">The raid needs a wider shield wall\.<\/div>/);
  assert.ok(hint.includes('ᛉ'), 'rune glyph stays in markup');
  const rotateStart = css.indexOf('/* ---------- pixel rotate screen');
  const block = css.slice(rotateStart, css.indexOf('/* ---------- phone landscape', rotateStart));
  assert.match(block, /\.rotate-hint \{\s*background: #060404;\s*font-family: "VT323", "Courier New", monospace;/s);
  assert.match(block, /\.rotate-inner \{[^}]*background: #130c0c;[^}]*border: 3px solid #46372d;[^}]*border-radius: 0;[^}]*box-shadow: 8px 8px 0 #000;[^}]*color: #efe2c6;[^}]*font-family: "VT323", "Courier New", monospace;/s);
  assert.match(block, /\.rotate-kicker \{[^}]*font-family: "VT323", "Courier New", monospace;[^}]*color: #d9c49b;[^}]*text-transform: uppercase;/s);
  assert.match(block, /\.rotate-title \{[^}]*font-family: "VT323", "Courier New", monospace;[^}]*color: #efe2c6;/s);
  assert.match(block, /\.rotate-sub \{[^}]*font-family: "VT323", "Courier New", monospace;[^}]*color: #efe2c6;/s);
  assert.match(css, /@media \(orientation: portrait\) and \(pointer: coarse\) \{\s*body\.touch \.rotate-hint \{ display: flex; \}\s*\}/);
});
