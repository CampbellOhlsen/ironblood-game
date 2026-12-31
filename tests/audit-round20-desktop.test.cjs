'use strict';
// Audit round 20: desktop focus after closing the in-raid settings panel.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'game.js'), 'utf8');

function functionSource(name) {
  const m = new RegExp('function ' + name + '\\s*\\(').exec(src);
  if (!m) throw new Error('missing function ' + name);
  const start = m.index;
  let depth = 0, i = src.indexOf('{', start);
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function loadFns(names, extra) {
  const ctx = Object.assign({ console, __code: [] }, extra || {});
  for (const name of names) ctx.__code.push(functionSource(name));
  vm.createContext(ctx);
  vm.runInContext(ctx.__code.join('\n'), ctx);
  return ctx;
}

function fakeClassList(initial) {
  const set = new Set(initial || []);
  return { add: c => set.add(c), remove: c => set.delete(c), contains: c => set.has(c), toggle: (c, on) => { if (on) set.add(c); else set.delete(c); } };
}

test('audit round 20: closing settings opened during play returns focus to the pause card Resume button', () => {
  const focused = [];
  const overlay = { classList: fakeClassList([]), _settingsTrigger: { focus() { focused.push('hud'); } } };
  const resumeBtn = { focus() { focused.push('resume'); } };
  const settingsBtn = { focus() { focused.push('menu-settings'); } };
  const pauseEl = { classList: fakeClassList([]) };
  const ctx = loadFns(['settingsCloseFocusTarget', 'closeSettingsPanel'], {
    settingsOverlay: overlay,
    settingsPanelOpen: () => true,
    hideSettingsPanel() {},
    pauseEl, resumeBtn, settingsBtn
  });
  ctx.closeSettingsPanel();
  assert.deepEqual(focused, ['resume'], 'the visible pause card owns focus, not the covered HUD trigger');
  assert.equal(overlay.classList.contains('hidden'), false);
});

test('audit round 20: closing settings from the menu still returns focus to its trigger', () => {
  const focused = [];
  const overlay = { classList: fakeClassList([]), _settingsTrigger: { focus() { focused.push('trigger'); } } };
  const ctx = loadFns(['settingsCloseFocusTarget', 'closeSettingsPanel'], {
    settingsOverlay: overlay,
    settingsPanelOpen: () => true,
    hideSettingsPanel() {},
    pauseEl: { classList: fakeClassList(['hidden']) },
    resumeBtn: { focus() { focused.push('resume'); } },
    settingsBtn: { focus() { focused.push('menu-settings'); } }
  });
  ctx.closeSettingsPanel();
  assert.deepEqual(focused, ['trigger']);
});

test('audit round 20: opening settings during play remembers the trigger before the pause moves focus', () => {
  const order = [];
  const overlay = { classList: fakeClassList(['hidden']), _settingsTrigger: null };
  const closeBtn = { focus() { order.push('close-focus'); } };
  const ctx = loadFns(['openSettingsPanel'], {
    settingsOverlay: overlay,
    document: { body: { classList: { add() {}, remove() {} } }, activeElement: null },
    settingsPanelOpen: () => false,
    game: { state: 'playing' },
    isGuest: () => false,
    pauseEl: { querySelector: () => ({ classList: fakeClassList([]) }) },
    pauseHostGame() { order.push('pause'); },
    rememberSettingsTrigger() { order.push('remember'); },
    updateSettingsAria() {},
    reflectBloodToggle() {}, reflectCrtOverlay() {}, reflectFringeOverlay() {}, reflectGlassWarp() {}, reflectBloom() {},
    syncSettingsSoundPanel() {},
    settingsCloseBtn: closeBtn
  });
  ctx.openSettingsPanel();
  assert.deepEqual(order, ['remember', 'pause', 'close-focus']);
});
