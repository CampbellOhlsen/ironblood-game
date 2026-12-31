/* Tests for the removed developer menu: fixed tuning constants, normal F4
   behaviour and no developer settings storage access.
   Run: node --test tests/settings.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

class CountingStorage {
  constructor() {
    this.map = new Map();
    this.reads = [];
    this.writes = [];
  }
  getItem(k) { this.reads.push(k); return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.writes.push([k, String(v)]); this.map.set(k, String(v)); }
  removeItem(k) { this.writes.push([k, null]); this.map.delete(k); }
}

function loadTune(storage) {
  const ctx = { window: {}, console, localStorage: storage || new CountingStorage() };
  vm.createContext(ctx);
  vm.runInContext(read('js/settings.js'), ctx);
  return ctx;
}

function functionSource(src, name) {
  const m = new RegExp('^[ \\t]*function\\s+' + name + '\\s*\\(', 'm').exec(src);
  assert.ok(m, 'function ' + name + ' found');
  const brace = src.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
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
    else if (c === '}') { depth--; if (depth === 0) return src.slice(m.index, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

test('fixed tuning constants keep today defaults, are frozen and touch no storage', () => {
  const storage = new CountingStorage();
  const { window, localStorage } = loadTune(storage);
  const T = window.IB.Tune;
  assert.ok(T && typeof T === 'object');
  assert.equal(Object.isFrozen(T), true, 'tuning table is frozen');
  assert.equal(window.IB.Settings, undefined, 'no live settings API');
  assert.deepEqual(window.IB.Tune, T);
  assert.equal(Object.keys(T).length, 55, 'all former tuning keys keep a fixed value');
  assert.equal(storage.reads.length, 0, 'loading settings reads no storage');
  assert.equal(storage.writes.length, 0, 'loading settings writes no storage');
  // Key gameplay defaults that used to be live-adjustable.
  assert.equal(T['boss.transformations'], true);
  assert.equal(T['charge.orbSize'], 0, 'charge orb stays off');
  assert.equal(T['charge.glowStrength'], 1);
  assert.equal(T['charge.glowOpacity'], 1);
  assert.equal(T['charge.tintColor'], '#ffffff');
  assert.equal(T['charge.edgeBrightness'], 1);
  assert.equal(T['charge.flashStrength'], 1);
  assert.equal(T['charge.readyFlash'], 1, 'ready flash stays on at strength 1');
  assert.equal(T['charge.readyFlashMs'], 220, 'ready flash stays 220 ms');
  assert.equal(T['charge.particles'], true);
  assert.equal(T['charge.particleCount'], 18);
  assert.equal(T['charge.particleLife'], .8);
  assert.equal(T['charge.time'], 1);
  assert.equal(T['charge.fullWindow'], 4);
  assert.equal(T['charge.flashStart'], 2);
  assert.equal(T['markers.hitColor'], '#ffffff');
  assert.equal(T['markers.telegraphColor'], '#ffffff');
  assert.equal(T['markers.dangerColor'], '#ffffff');
  assert.equal(T['markers.blockColor'], '#ffffff');
  assert.equal(T['markers.shadowOpacity'], 1);
  assert.equal(T['markers.shadowSize'], 1);
  assert.equal(T['fx.hitSparkColor'], '#ff8a3d');
  assert.equal(T['fx.dustColor'], '#8b7862');
  assert.equal(T['fx.dustOpacity'], .38);
  assert.equal(T['fx.pickupColor'], '#b7ff5a');
  assert.equal(T['projectile.height'], 1);
  assert.equal(T['projectile.speed'], 1);
  assert.equal(T['projectile.size'], 1);
  assert.equal(T['projectile.shadowSize'], 1);
  assert.equal(T['camera.height'], 0);
  assert.equal(T['camera.zoom'], 1);
  assert.equal(T['camera.shake'], 1);
  assert.equal(T['scene.floorBrightness'], 1);
  for (const key of ['speed.player', 'speed.dash', 'speed.dashDuration', 'speed.attackWindup', 'speed.enemy', 'speed.boss', 'spawn.timing']) {
    assert.equal(T[key], 1, key + ' stays at its neutral default');
  }
  for (const key of ['fx.trailSize', 'fx.hitSparkSize', 'fx.deathBurstSize', 'fx.bloodSize', 'fx.dustSize', 'fx.pickupSize', 'fx.levelUpSize', 'fx.screenFlash', 'charge.particleSize', 'charge.particleSpeed']) {
    assert.equal(T[key], 1, key + ' stays at 1x');
  }
  // The shared constant table is not writable, so no code can alter it at runtime.
  assert.equal(Object.getOwnPropertyDescriptor(T, 'speed.player').writable, false);
  localStorage.setItem('unrelated', 'x');
  assert.equal(storage.writes.length, 1, 'test storage itself still works');
});

test('F4 is a normal key: onKeyDown neither opens a panel nor calls preventDefault', () => {
  const game = read('js/game.js');
  const calls = { nonPlaying: 0, playing: 0, guarded: 0, reset: 0, panel: 0 };
  const doc = {
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getElementById() { return null; },
    createElement() { calls.panel++; return {}; }
  };
  const ctx = {
    isModifiedKey: () => false,
    activeKeyTag: () => null,
    isTextFieldTag: () => false,
    handleRangeKey: () => false,
    handleTextFieldKey() {},
    KEY_GUARDS: [() => { calls.guarded++; return false; }],
    handleButtonPauseKey: () => false,
    handleGuestPauseKey: () => false,
    handleNonPlayingKey() { calls.nonPlaying++; },
    handlePlayingKey() { calls.playing++; },
    resetInput() { calls.reset++; },
    game: { state: 'menu' },
    document: doc,
    IB: { DevPanel: { toggle() { calls.panel++; } } }
  };
  vm.createContext(ctx);
  vm.runInContext(functionSource(game, 'onKeyDown') + '\nglobalThis.__onKeyDown = onKeyDown;', ctx);
  for (const repeat of [false, true]) {
    let prevented = 0, stopped = 0;
    const e = { code: 'F4', key: 'F4', repeat, preventDefault() { prevented++; }, stopPropagation() { stopped++; } };
    ctx.__onKeyDown(e);
    assert.equal(prevented, 0, 'F4 never calls preventDefault');
    assert.equal(stopped, 0, 'F4 is not swallowed');
    assert.equal(calls.panel, 0, 'F4 never touches panel code or DOM');
    assert.equal(calls.reset, 0, 'F4 does not reset input');
  }
  assert.equal(calls.nonPlaying, 2, 'F4 reaches the normal non-playing key path');
  assert.equal(calls.playing, 0);
  assert.equal(calls.guarded, 2);
  assert.equal(/F4/.test(game), false, 'no F4 key handler remains in game.js');
  assert.equal(/DevPanel|devPanel|devGateName|devKeyGuard|handleDevPanelKey/.test(game), false);
  assert.equal(/DevPanel|devPanel/.test(read('js/art.js')), false);
  assert.equal(/DevPanel|devPanel/.test(read('js/markers.js')), false);
  assert.equal(exists('js/devpanel.js'), false, 'devpanel.js is removed');
  const html = read('index.html');
  assert.equal(/devpanel\.js/.test(html), false, 'no devpanel script tag');
  assert.ok(html.indexOf('js/settings.js') > 0, 'fixed tuning constants still load');
  const css = read('style.css');
  assert.equal(/\.dev-panel|\.dev-head|\.dev-json|\.dev-row|\.dev-group|input\.dev-range|button\.dev-btn/.test(css), false, 'dev panel CSS is removed');
  assert.match(css, /\.sr-only \{/, 'shared accessible helpers stay');
  assert.match(css, /\.hud-state \{/, 'shared HUD helper stays');
});

test('no developer settings storage key is read or written anywhere in game code', () => {
  const storage = new CountingStorage();
  const { window } = loadTune(storage);
  assert.equal(storage.reads.length + storage.writes.length, 0);
  const keys = Object.keys(window.IB.Tune);
  for (const key of keys) {
    if (key === 'boss.transformations') continue;
    const needle = "'" + key + "'";
    const consumers = ['js/game.js', 'js/art.js', 'js/markers.js', 'js/fxart.js', 'js/enemyart.js', 'js/sprites.js'].filter((f) => read(f).includes(needle));
    assert.ok(consumers.length > 0, key + ' is wired to a fixed consumer');
  }
  const files = ['index.html', 'js/settings.js', 'js/game.js', 'js/art.js', 'js/markers.js', 'js/fxart.js', 'js/enemyart.js', 'js/sprites.js', 'js/bosstransform.js', 'js/bossart.js', 'js/arenaart.js'];
  for (const file of files) {
    const src = read(file);
    assert.equal(/ironblood\.devSettings|devSettings/.test(src), false, file + ' has no dev settings storage key');
    assert.equal(/IB\.Settings\b/.test(src), false, file + ' has no live settings API');
  }
  const settings = read('js/settings.js');
  assert.equal(/localStorage|sessionStorage|STORAGE_KEY|isDevName|DEV_NAME|DevPanel|exportJson|beginSession/.test(settings), false, 'settings.js is only a constants table');
});
