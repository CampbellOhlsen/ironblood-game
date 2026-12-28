/* Tests for the F4 developer settings: name gate, registry, live store,
   JSON export/reset and the lazy panel DOM.
   Run: node --test tests/settings.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

class FakeStorage {
  constructor(initial) {
    this.map = new Map(Object.entries(initial || {}));
    this.writes = [];
  }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); this.writes.push([k, String(v)]); }
  removeItem(k) { this.map.delete(k); }
}

function loadSettings(storage) {
  const ctx = { window: {}, console, FakeStorage };
  ctx.localStorage = storage || new FakeStorage();
  vm.createContext(ctx);
  vm.runInContext(read('js/settings.js'), ctx);
  ctx.S = ctx.window.IB.Settings;
  return ctx;
}

function loadDevPanel(storage) {
  const ctx = loadSettings(storage);
  ctx.__gateName = 'Cam';
  ctx.devGateName = function () { return ctx.__gateName; };
  const made = { texts: [], anchors: [], clips: [] };
  class FakeClassList {
    constructor() { this.set = new Set(); }
    add(c) { this.set.add(c); }
    remove(c) { this.set.delete(c); }
    contains(c) { return this.set.has(c); }
  }
  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.attrs = {};
      this.listeners = {};
      this.style = {};
      this.className = '';
      this.classList = new FakeClassList();
      this._text = '';
      this.value = '';
      this.hidden = false;
      this.readOnly = false;
      this.checked = false;
      this.type = '';
      this.id = '';
      this.parent = null;
    }
    set textContent(v) { this._text = String(v); }
    get textContent() { return this._text; }
    appendChild(c) { this.children.push(c); c.parent = this; return c; }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k]; }
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
    dispatch(type, e) {
      const ev = Object.assign({ prevented: 0, stopped: 0, preventDefault() { this.prevented++; }, stopPropagation() { this.stopped++; } }, e || {});
      for (const fn of this.listeners[type] || []) fn(ev);
      return ev;
    }
    click() { made.anchors.push(this); }
    focus() { doc.activeElement = this; }
    select() {}
    closest() { return null; }
  }
  const body = new FakeElement('body');
  const all = [];
  const doc = {
    body,
    activeElement: null,
    createElement(tag) { const el = new FakeElement(tag); all.push(el); return el; },
    getElementById(id) { return all.find((el) => el.id === id) || null; },
    execCommand() { return true; }
  };
  body.parent = doc;
  Object.assign(ctx, {
    document: doc,
    navigator: { clipboard: { writeText(text) { made.clips.push(text); return Promise.resolve(); } } },
    Blob: class FakeBlob { constructor(parts, opts) { this.parts = parts; this.type = opts && opts.type; } },
    URL: {
      _urls: 0,
      createObjectURL(blob) { made.blob = blob; return 'blob:test-' + (++this._urls); },
      revokeObjectURL() {}
    },
    setTimeout() { return 0; },
    clearTimeout() {}
  });
  vm.runInContext(read('js/devpanel.js'), ctx);
  ctx.__dom = { doc, body, made, FakeElement, all };
  return ctx;
}

function findDeep(node, pred, out) {
  out = out || [];
  if (pred(node)) out.push(node);
  for (const c of node.children || []) findDeep(c, pred, out);
  return out;
}

function findById(node, id) {
  return findDeep(node, (n) => n.id === id)[0] || null;
}

test('developer name gate accepts only the exact name Cam', () => {
  const { S } = loadSettings();
  assert.equal(S.devName, 'Cam');
  assert.equal(S.storageKey, 'ironblood.devSettings');
  assert.equal(S.isDevName('Cam'), true);
  for (const bad of ['cam', 'CAM', 'Cam ', ' Cam', 'Cameron', 'Cam\n', 'Ca', '', null, undefined, 0, 7, {}, ['Cam'], new String('Cam')]) {
    assert.equal(S.isDevName(bad), false, 'rejects ' + JSON.stringify(bad));
  }
});

test('settings registry has unique keys, valid defaults, ranges and colours for every setting', () => {
  const { S } = loadSettings();
  const ids = S.defs.map((d) => d.key);
  assert.equal(new Set(ids).size, ids.length, 'keys are unique');
  assert.equal(S.defs.length, 53);
  assert.deepEqual(Array.from(S.groups, (g) => g.id), ['charge', 'markers', 'fx', 'projectile', 'camera', 'speed', 'spawn']);
  const required = [
    'charge.orbSize', 'charge.glowStrength', 'charge.glowOpacity', 'charge.tintColor', 'charge.edgeBrightness',
    'charge.flashStrength', 'charge.particles', 'charge.particleSize', 'charge.particleSpeed', 'charge.particleCount',
    'charge.particleLife', 'charge.particleColor', 'charge.time', 'charge.fullWindow', 'charge.flashStart',
    'markers.hitColor', 'markers.telegraphColor', 'markers.dangerColor', 'markers.aimColor', 'markers.blockColor',
    'markers.shadowOpacity', 'markers.shadowSize',
    'fx.trailColor', 'fx.trailSize', 'fx.hitSparkColor', 'fx.hitSparkSize', 'fx.deathBurstColor', 'fx.deathBurstSize',
    'fx.bloodColor', 'fx.bloodSize', 'fx.dustColor', 'fx.dustSize', 'fx.dustOpacity', 'fx.pickupColor', 'fx.pickupSize',
    'fx.levelUpColor', 'fx.levelUpSize', 'fx.screenFlash',
    'projectile.height', 'projectile.shadowSize', 'projectile.speed', 'projectile.size',
    'camera.height', 'camera.zoom', 'camera.shake', 'scene.floorBrightness',
    'speed.player', 'speed.dash', 'speed.dashDuration', 'speed.attackWindup', 'speed.enemy', 'speed.boss', 'spawn.timing'
  ];
  for (const key of required) assert.ok(ids.includes(key), 'registry includes ' + key);
  const groupIds = new Set(S.groups.map((g) => g.id));
  for (const d of S.defs) {
    assert.ok(groupIds.has(d.group), d.key + ' group');
    assert.ok(typeof d.label === 'string' && d.label.length > 0, d.key + ' label');
    assert.equal(S.get(d.key), d.default, d.key + ' starts at default');
    if (d.type === 'range') {
      assert.ok(Number.isFinite(d.min) && Number.isFinite(d.max) && d.min < d.max, d.key + ' min/max');
      assert.ok(Number.isFinite(d.step) && d.step > 0, d.key + ' step');
      assert.ok(d.default >= d.min && d.default <= d.max, d.key + ' default in range');
      assert.equal(S.validate(d.key, d.default), d.default, d.key + ' default validates');
      assert.equal(S.validate(d.key, d.default), d.default, d.key + ' default is on the step grid');
      assert.equal(S.validate(d.key, d.min - 1000), d.min, d.key + ' clamps low');
      assert.equal(S.validate(d.key, d.max + 1000), d.max, d.key + ' clamps high');
      assert.equal(S.validate(d.key, NaN), null, d.key + ' rejects NaN');
      assert.equal(S.validate(d.key, Infinity), null, d.key + ' rejects Infinity');
      assert.equal(S.validate(d.key, 'nope'), null, d.key + ' rejects text');
    } else if (d.type === 'color') {
      assert.match(d.default, /^#[0-9a-f]{6}$/, d.key + ' default colour is #rrggbb');
      assert.equal(typeof d.auto, 'boolean', d.key + ' auto flag');
      assert.equal(S.validate(d.key, d.default), d.default);
      assert.equal(S.validate(d.key, '#A1B2C3'), '#a1b2c3', d.key + ' normalises hex colour');
      for (const bad of ['#fff', 'red', '#12345g', '123456', null, 42, {}]) assert.equal(S.validate(d.key, bad), null, d.key + ' rejects ' + bad);
    } else if (d.type === 'toggle') {
      assert.equal(typeof d.default, 'boolean', d.key + ' toggle default');
      assert.equal(S.validate(d.key, true), true);
      assert.equal(S.validate(d.key, false), false);
      assert.equal(S.validate(d.key, 'false'), false);
      assert.equal(S.validate(d.key, 'true'), true);
    } else {
      assert.fail(d.key + ' has an unknown control type ' + d.type);
    }
  }
  // Key charge defaults: the orb is off, the 4 s window and 2 s flash stay, particles on.
  assert.equal(S.get('charge.orbSize'), 0);
  assert.equal(S.get('charge.fullWindow'), 4);
  assert.equal(S.get('charge.flashStart'), 2);
  assert.equal(S.get('charge.particles'), true);
  assert.equal(S.get('charge.particleCount'), 18);
  assert.equal(S.get('camera.zoom'), 1);
  assert.equal(S.get('scene.floorBrightness'), 1);
});

test('every registry key is wired to a real production consumer and applies through the store', () => {
  const { S, window } = loadSettings();
  const files = ['js/art.js', 'js/sprites.js', 'js/fxart.js', 'js/enemyart.js', 'js/game.js'];
  const sources = files.map((f) => [f, read(f)]);
  for (const d of S.defs) {
    const needle = "'" + d.key + "'";
    const hits = sources.filter(([, src]) => src.includes(needle)).map(([f]) => f);
    assert.ok(hits.length > 0, d.key + ' is read by a production consumer');
    // Pick an in-range value different from the default and apply it.
    let next;
    if (d.type === 'range') next = d.key === 'charge.flashStart' ? Math.min(d.max, S.get('charge.fullWindow')) : (d.default > (d.min + d.max) / 2 ? d.min : d.max);
    else if (d.type === 'color') next = d.auto ? '#00ff88' : '#123abc';
    else next = !d.default;
    const got = S.set(d.key, next);
    assert.equal(got, next, d.key + ' accepts live value');
    assert.equal(S.tune[d.key], next, d.key + ' live tune value updates');
    assert.equal(window.IB.Tune[d.key], next, d.key + ' shared IB.Tune updates');
    assert.deepEqual(JSON.parse(JSON.stringify(S.exportObject()[d.key])), { default: d.default, value: next }, d.key + ' diff entry');
    assert.equal(S.set(d.key, d.default), d.default, d.key + ' goes back to default');
    assert.equal(S.exportObject()[d.key], undefined, d.key + ' leaves the diff at default');
  }
  // Invalid values and unknown keys are rejected without changing the live value.
  S.set('speed.player', 1.5);
  assert.equal(S.set('speed.player', NaN), null);
  assert.equal(S.get('speed.player'), 1.5);
  assert.equal(S.set('speed.player', 999), 2.5, 'clamps to the top of the range');
  assert.equal(S.set('does.not.exist', 1), null);
  let calls = 0;
  const off = S.onChange(() => { calls++; });
  S.set('camera.zoom', 1.2);
  assert.equal(calls, 1, 'listeners fire on change');
  off();
  S.set('camera.zoom', 1.3);
  assert.equal(calls, 1, 'unsubscribe stops listener');
});

test('JSON export stores only changed keys with exact key, default and new value', () => {
  const storage = new FakeStorage();
  const { S } = loadSettings(storage);
  S.beginSession();
  assert.equal(storage.getItem('ironblood.devSettings'), '{}');
  assert.equal(S.exportJson(), '{}');
  assert.deepEqual(JSON.parse(S.exportJson()), {});
  S.set('charge.orbSize', 1.25);
  S.set('charge.tintColor', '#ABCDEF');
  S.set('charge.particles', false);
  S.set('speed.player', 1.6);
  const expected = {
    'charge.orbSize': { default: 0, value: 1.25 },
    'charge.tintColor': { default: '#ffffff', value: '#abcdef' },
    'charge.particles': { default: true, value: false },
    'speed.player': { default: 1, value: 1.6 }
  };
  assert.deepEqual(JSON.parse(JSON.stringify(S.exportObject())), expected);
  assert.deepEqual(JSON.parse(S.exportJson()), expected);
  assert.ok(S.exportJson().includes('\n  "charge.orbSize": {'), 'pretty JSON is easy to read');
  assert.deepEqual(JSON.parse(storage.getItem('ironblood.devSettings')), expected, 'localStorage holds one JSON object');
  assert.deepEqual(Array.from(S.changedKeys()), ['charge.orbSize', 'charge.tintColor', 'charge.particles', 'speed.player'], 'changed keys follow registry order');
  // A value set back to default drops out of the diff and storage.
  S.set('charge.orbSize', 0);
  assert.equal('charge.orbSize' in S.exportObject(), false);
  assert.equal('charge.orbSize' in JSON.parse(storage.getItem('ironblood.devSettings')), false);
  // Current values beside controls are formatted with units and auto notes.
  const byKey = Object.fromEntries(S.defs.map((d) => [d.key, d]));
  assert.equal(S.formatValue(byKey['charge.orbSize'], 1.25), '1.25×');
  assert.equal(S.formatValue(byKey['charge.fullWindow'], 4), '4.00 s');
  assert.equal(S.formatValue(byKey['charge.particleCount'], 18), '18/s');
  assert.equal(S.formatValue(byKey['camera.height'], 12), '12 px');
  assert.equal(S.formatValue(byKey['charge.tintColor'], '#ffffff'), '#ffffff · auto');
  assert.equal(S.formatValue(byKey['charge.particles'], false), 'OFF');
});

test('reset and a new session restore defaults, clear storage and never auto-load old values', () => {
  const storage = new FakeStorage({ 'ironblood.devSettings': JSON.stringify({ 'charge.orbSize': { default: 0, value: 1.5 } }) });
  const { S } = loadSettings(storage);
  // Loading the script alone does not apply stored settings.
  assert.equal(S.get('charge.orbSize'), 0);
  assert.deepEqual(JSON.parse(S.exportJson()), {});
  S.beginSession();
  assert.equal(storage.getItem('ironblood.devSettings'), '{}', 'boot clears the previous session');
  S.set('camera.zoom', 1.4);
  S.set('charge.particles', false);
  let events = [];
  S.onChange((key) => events.push(key));
  const out = S.reset();
  assert.deepEqual(JSON.parse(JSON.stringify(out)), {});
  assert.equal(S.exportJson(), '{}');
  assert.equal(storage.getItem('ironblood.devSettings'), '{}');
  assert.deepEqual(events, [null], 'reset notifies listeners to refresh all controls');
  for (const d of S.defs) assert.equal(S.get(d.key), d.default, d.key + ' resets to default');
  assert.deepEqual(Array.from(S.changedKeys()), []);
  // A new session also resets changed in-memory values and writes the empty object.
  S.set('speed.boss', 2);
  assert.equal(S.get('speed.boss'), 2);
  S.beginSession();
  assert.equal(S.get('speed.boss'), 1);
  assert.equal(storage.getItem('ironblood.devSettings'), '{}');
});

test('F4 handler checks the exact name before any panel call, toggles without reload and rejects repeats', () => {
  const ctx = loadSettings();
  const gameSrc = read('js/game.js');
  const start = gameSrc.indexOf('function devGateName()');
  const end = gameSrc.indexOf('const KEY_GUARDS =', start);
  assert.ok(start > 0 && end > start);
  const calls = { toggle: 0, reads: 0, close: 0, resets: 0 };
  let open = false;
  Object.assign(ctx, {
    menuNameEl: { value: 'RUNE' },
    lobbyNameEl: { value: 'RUNE' },
    document: { activeElement: null },
    getLocalPlayer: () => null,
    game: { state: 'menu' },
    save: { name: 'RUNE' },
    resetInput: () => { calls.resets++; },
    IB: ctx.window.IB
  });
  ctx.IB.DevPanel = {
    toggle() { calls.toggle++; open = !open; },
    close() { calls.close++; open = false; },
    isOpen() { calls.reads++; return open; }
  };
  vm.runInContext(gameSrc.slice(start, end) + '\nglobalThis.__dev = { devGateName, devPanelOpen, handleDevPanelKey, devKeyGuard, closeDevPanelIfGated };', ctx);
  const D = ctx.__dev;
  const f4 = (repeat) => ({ code: 'F4', repeat: !!repeat, prevented: 0, preventDefault() { this.prevented++; } });
  // Non-Cam names: no preventDefault, no toggle, no isOpen call, no hint.
  for (const bad of ['cam', 'CAM', 'Cam ', 'Cameron', '', 'RUNE']) {
    ctx.menuNameEl.value = bad;
    ctx.save.name = bad;
    const e = f4();
    assert.equal(D.devGateName(), bad);
    assert.equal(D.devKeyGuard(e), false, 'gate blocks ' + JSON.stringify(bad));
    assert.equal(e.prevented, 0, 'F4 is untouched for ' + JSON.stringify(bad));
    assert.equal(calls.toggle, 0);
    assert.equal(D.devPanelOpen(), false);
    assert.equal(calls.reads, 0, 'panel code is not called for ' + JSON.stringify(bad));
  }
  // Non-F4 keys stay untouched for Cam as well.
  ctx.menuNameEl.value = 'Cam';
  const j = { code: 'KeyJ', repeat: false, prevented: 0, preventDefault() { this.prevented++; } };
  assert.equal(D.handleDevPanelKey(j), false);
  assert.equal(j.prevented, 0);
  assert.equal(calls.toggle, 0);
  // Cam opens, ignores key repeat, then closes on the next F4 press. No reload.
  let e = f4();
  assert.equal(D.handleDevPanelKey(e), true);
  assert.equal(e.prevented, 1);
  assert.equal(calls.toggle, 1);
  assert.equal(D.devPanelOpen(), true);
  assert.equal(calls.reads, 2, 'handleDevPanelKey tracks the gated session, then this read');
  D.closeDevPanelIfGated();
  assert.equal(open, true, 'a Cam name keeps the open panel');
  e = f4(true);
  assert.equal(D.handleDevPanelKey(e), true);
  assert.equal(e.prevented, 1);
  assert.equal(calls.toggle, 1, 'held repeat does not flip the panel');
  e = f4();
  assert.equal(D.handleDevPanelKey(e), true);
  assert.equal(calls.toggle, 2);
  assert.equal(D.devPanelOpen(), false);
  // Open again as Cam, then change the entered name away from Cam: the panel
  // closes and game input is reset instead of leaving a visible ungated panel.
  e = f4();
  assert.equal(D.handleDevPanelKey(e), true);
  assert.equal(open, true);
  ctx.menuNameEl.value = 'RUNE'; ctx.save.name = 'RUNE'; ctx.document.activeElement = ctx.menuNameEl;
  const resetsBefore = calls.resets;
  D.closeDevPanelIfGated();
  assert.equal(open, false, 'a name change closes the open panel');
  assert.equal(calls.close, 1);
  assert.ok(calls.resets > resetsBefore, 'closing resets game input');
  assert.equal(calls.toggle, 3, 'closing on a name change does not toggle again');
  assert.equal(D.handleDevPanelKey(f4()), false, 'F4 is gated again after the name change');
  ctx.document.activeElement = null;
  assert.equal(/location\.reload|location\.href\s*=/.test(gameSrc.slice(start, end)), false, 'F4 never reloads the page');
  // Source checks: the gate runs before the panel, onKeyDown uses the combined guard, and
  // gameplay/touch handlers stay closed while the panel is open.
  assert.match(gameSrc, /function handleDevPanelKey\(e\) \{\n  if \(e\.code !== 'F4'\) return false;\n  if \(!IB\.Settings \|\| typeof IB\.Settings\.isDevName !== 'function'\) return false;\n  if \(!IB\.Settings\.isDevName\(devGateName\(\)\)\) return false;/);
  assert.match(gameSrc, /function devKeyGuard\(e\) \{\n  return handleDevPanelKey\(e\) \|\| devPanelOpen\(\);\n\}/);
  assert.match(gameSrc, /function onKeyDown\(e\) \{\n  if \(isModifiedKey\(e\)\) return;\n  if \(devKeyGuard\(e\)\) return;/);
  assert.match(gameSrc, /if \(devPanelOpen\(\)\) \{\n    acc = 0;\n    syncFxWarmPlan\(\);\n    render\(\);\n    return;\n  \}/);
  assert.match(gameSrc, /function onWindowMouseDown\(e\) \{\n  if \(devPanelOpen\(\)\) return;/);
  assert.match(gameSrc, /function joyStart\(e\) \{\n  if \(devPanelOpen\(\)\) return;/);
  assert.match(gameSrc, /function onAxePointerDown\(e\) \{\n  if \(devPanelOpen\(\)\) return;/);
  assert.match(gameSrc, /function onBlockPointerDown\(e\) \{\n  if \(devPanelOpen\(\)\) return;/);
  assert.match(gameSrc, /function onDashPointerDown\(e\) \{ if \(devPanelOpen\(\)\) return;/);
  assert.match(gameSrc, /if \(IB\.Settings && typeof IB\.Settings\.beginSession === 'function'\) IB\.Settings\.beginSession\(\);/);
  // Other gated names read raw values from the active name field first, then player/lobby/save.
  ctx.document.activeElement = ctx.menuNameEl;
  ctx.menuNameEl.value = 'Cam ';
  ctx.save.name = 'Cam';
  assert.equal(D.devGateName(), 'Cam ', 'focused name field wins');
  assert.equal(D.handleDevPanelKey(f4()), false);
  ctx.menuNameEl.value = 'Cam';
  ctx.document.activeElement = null;
  assert.equal(D.devGateName(), 'Cam', 'menu name fallback');
  ctx.menuNameEl.value = 'RUNE';
  ctx.game.state = 'playing';
  ctx.getLocalPlayer = () => ({ name: 'Cam' });
  assert.equal(D.devGateName(), 'Cam', 'local player name during play');
  ctx.getLocalPlayer = () => null;
  ctx.game.state = 'lobby';
  ctx.lobbyNameEl.value = 'Cam';
  assert.equal(D.devGateName(), 'Cam', 'lobby name fallback');
  ctx.game.state = 'menu';
  ctx.menuNameEl = null;
  ctx.save.name = 'Cam';
  assert.equal(D.devGateName(), 'Cam', 'saved name fallback');
});

test('panel open and toggle refuse every name except exactly Cam and build no DOM', () => {
  const ctx = loadDevPanel(new FakeStorage());
  const IB = ctx.window.IB;
  const { doc, body } = ctx.__dom;
  for (const bad of ['RUNE', 'cam', 'CAM', 'Cam ', 'Cameron', '', ' Cam']) {
    ctx.__gateName = bad;
    assert.equal(IB.DevPanel.open(), false, 'open refuses ' + JSON.stringify(bad));
    assert.equal(IB.DevPanel.toggle(), false, 'toggle refuses ' + JSON.stringify(bad));
    assert.equal(IB.DevPanel.isOpen(), false);
    assert.equal(IB.DevPanel.isBuilt(), false, 'no panel DOM for ' + JSON.stringify(bad));
    assert.equal(doc.getElementById('devPanel'), null);
    assert.equal(body.children.length, 0);
  }
  ctx.__gateName = 'Cam';
  assert.equal(IB.DevPanel.open(), true);
  assert.equal(IB.DevPanel.isBuilt(), true);
  assert.equal(IB.DevPanel.isOpen(), true);
  assert.equal(IB.DevPanel.toggle(), true, 'toggle closes an open panel');
  assert.equal(IB.DevPanel.isOpen(), false);
  IB.DevPanel.close();
});

test('charge flash start stays inside the full-charge window with real exported values', () => {
  const { S, window } = loadSettings();
  assert.equal(S.get('charge.fullWindow'), 4);
  assert.equal(S.get('charge.flashStart'), 2);
  // A flash start past the current window clamps to the window and reports it.
  assert.equal(S.set('charge.flashStart', 5), 4);
  assert.equal(S.get('charge.flashStart'), 4);
  assert.deepEqual(JSON.parse(JSON.stringify(S.exportObject()['charge.flashStart'])), { default: 2, value: 4 });
  // Lowering the window pulls a later flash start down with it and refreshes all listeners.
  let events = [];
  S.onChange((key) => events.push(key));
  assert.equal(S.set('charge.fullWindow', 2.5), 2.5);
  assert.equal(S.get('charge.flashStart'), 2.5);
  assert.deepEqual(JSON.parse(JSON.stringify(S.exportObject()['charge.fullWindow'])), { default: 4, value: 2.5 });
  assert.deepEqual(JSON.parse(JSON.stringify(S.exportObject()['charge.flashStart'])), { default: 2, value: 2.5 });
  assert.deepEqual(events, [null], 'related clamp refreshes the panel');
  // Raising the window again leaves the explicit flash value unchanged.
  S.set('charge.fullWindow', 4);
  assert.equal(S.get('charge.flashStart'), 2.5);
  assert.equal(window.IB.Tune['charge.flashStart'], 2.5);
  S.reset();
  assert.equal(S.get('charge.flashStart'), 2);
});

test('new tuning hooks drive real consumers: aim marker, level-up burst, flash strength and trail zero', () => {
  const art = read('js/art.js');
  const sprites = read('js/sprites.js');
  const game = read('js/game.js');
  // Aim marker: local-player floor reticle uses markers.aimColor (auto = weapon colour).
  assert.match(art, /function aimMarkerPalette\(p\) \{[\s\S]*?tuneAuto\('markers\.aimColor', ''\)/);
  assert.match(art, /if \(p\.isLocal && !p\.dead\) drawAimMarker\(c, p, t\);/);
  assert.match(art, /function drawAimMarker\(c, p, t\) \{[\s\S]*?c\.arc\(0, 0, 10, 0, TAU\)/);
  // Level-up burst is its own boon-pick effect, separate from the boss death burst.
  const lvl = game.match(/function spawnLevelUpBurst\(p\) \{[\s\S]*?\n\}/);
  assert.ok(lvl, 'spawnLevelUpBurst found');
  assert.match(lvl[0], /tuneAuto\('fx\.levelUpColor', ''\)/);
  assert.match(lvl[0], /tuneNum\('fx\.levelUpSize', 1\)/);
  assert.match(game, /if \(fromDeath\) for \(const p of players\) spawnLevelUpBurst\(p\);/);
  const death = game.match(/function spawnDeathBurst\(b\) \{[\s\S]*?\n\}/);
  assert.ok(death, 'spawnDeathBurst found');
  assert.match(death[0], /tuneAuto\('fx\.deathBurstColor', ''\)/);
  assert.match(death[0], /tuneNum\('fx\.deathBurstSize', 1\)/);
  assert.equal(/levelUp/.test(death[0]), false, 'boss death burst no longer reads level-up keys');
  // Charge flash strength 0..2 scales instead of clamping at 1 in both render paths.
  assert.equal(/Math\.min\(1, flashS\)/.test(sprites), false);
  assert.match(sprites, /var fk = Math\.max\(0, flashS\), fkBase = Math\.min\(1, fk\);/);
  assert.match(sprites, /rimPx = chg\.flash \? 3\.2 \* fk : \.5;/);
  assert.match(art, /const fk = clamp\(flashS, 0, 2\), fkBase = Math\.min\(1, fk\);/);
  assert.match(art, /rad = \(chg\.flash \? 40 \+ 18 \* fk : 40\) \* Math\.max\(\.2, gSt\);/);
  // Trail size 0 hides the trail instead of sending lineWidth 0 to canvas.
  assert.match(art, /const tsm = Math\.max\(0, tuneNum\('fx\.trailSize', 1\)\);/);
  assert.match(art, /if \(tsm <= 0\) return; \/\/ size 0 hides the weapon trail/);
  // Guests also emit full-charge particles for every synced player, like the host.
  assert.equal((game.match(/for \(const p of players\) spawnChargeParticlesFor\(p, dt\);/g) || []).length, 3);
  // Name change lifecycle guard runs every frame before the panel pause check.
  assert.match(game, /closeDevPanelIfGated\(\);\n  netTick\(\);/);
});

test('panel DOM is built lazily only when opened and has live controls, JSON box and buttons', async () => {
  const ctx = loadDevPanel(new FakeStorage());
  const S = ctx.S, IB = ctx.window.IB;
  const { doc, body, made } = ctx.__dom;
  assert.equal(IB.DevPanel.isBuilt(), false, 'no panel DOM at load');
  assert.equal(doc.getElementById('devPanel'), null);
  assert.equal(made.anchors.length, 0);
  // Opening builds the panel once: one control per registry setting, read-only JSON,
  // current value beside every control, reset/copy/download buttons.
  IB.DevPanel.toggle();
  assert.equal(IB.DevPanel.isOpen(), true);
  assert.equal(IB.DevPanel.isBuilt(), true);
  const panel = doc.getElementById('devPanel');
  assert.ok(panel && panel.id === 'devPanel');
  assert.equal(panel.hidden, false);
  assert.equal(panel.classList.contains('open'), true);
  assert.equal(findDeep(body, (n) => n.id === 'devPanel').length, 1);
  const ranges = findDeep(panel, (n) => n.tagName === 'INPUT' && n.type === 'range');
  const colors = findDeep(panel, (n) => n.tagName === 'INPUT' && n.type === 'color');
  const toggles = findDeep(panel, (n) => n.tagName === 'INPUT' && n.type === 'checkbox');
  assert.equal(ranges.length + colors.length + toggles.length, S.defs.length, 'one control per setting');
  const vals = findDeep(panel, (n) => n.getAttribute('data-val-for'));
  assert.equal(vals.length, S.defs.length, 'value shown beside every control');
  const byKey = Object.fromEntries(vals.map((n) => [n.getAttribute('data-val-for'), n]));
  assert.equal(byKey['charge.orbSize'].textContent, '0.00×');
  assert.equal(byKey['charge.particles'].textContent, 'ON');
  assert.equal(byKey['charge.fullWindow'].textContent, '4.00 s');
  const json = findById(panel, 'devJson');
  assert.ok(json && json.readOnly === true && json.tagName === 'TEXTAREA', 'read-only JSON box');
  assert.equal(json.value, '{}');
  const buttons = findDeep(panel, (n) => n.tagName === 'BUTTON').map((b) => b.textContent);
  assert.ok(buttons.includes('RESET TO DEFAULTS'));
  assert.ok(buttons.includes('COPY CHANGED JSON'));
  assert.ok(buttons.includes('DOWNLOAD JSON'));
  assert.ok(buttons.includes('CLOSE · F4'));
  // Dragging a range updates the game value, its label and the JSON at once.
  const orb = findById(panel, 'devSet_charge_orbSize');
  assert.ok(orb);
  orb.value = '1.5';
  orb.dispatch('input');
  assert.equal(S.get('charge.orbSize'), 1.5);
  assert.equal(byKey['charge.orbSize'].textContent, '1.50×');
  assert.deepEqual(JSON.parse(json.value), { 'charge.orbSize': { default: 0, value: 1.5 } });
  // Colour picker and toggle update too.
  const tint = findById(panel, 'devSet_charge_tintColor');
  tint.value = '#00ff88';
  tint.dispatch('input');
  assert.equal(S.get('charge.tintColor'), '#00ff88');
  assert.equal(byKey['charge.tintColor'].textContent, '#00ff88');
  const particles = findById(panel, 'devSet_charge_particles');
  particles.checked = false;
  particles.dispatch('change');
  assert.equal(S.get('charge.particles'), false);
  assert.equal(byKey['charge.particles'].textContent, 'OFF');
  // Copy sends the changed JSON to the clipboard.
  const copy = findDeep(panel, (n) => n.tagName === 'BUTTON' && n.textContent === 'COPY CHANGED JSON')[0];
  copy.dispatch('click');
  await Promise.resolve();
  assert.equal(made.clips[made.clips.length - 1], S.exportJson());
  assert.deepEqual(JSON.parse(made.clips[made.clips.length - 1]), JSON.parse(json.value));
  // Download creates a JSON file with the current changed settings.
  const dl = findDeep(panel, (n) => n.tagName === 'BUTTON' && n.textContent === 'DOWNLOAD JSON')[0];
  dl.dispatch('click');
  assert.equal(made.anchors.length, 1);
  assert.equal(made.anchors[0].download, 'ironblood-dev-settings.json');
  assert.equal(made.blob.type, 'application/json');
  assert.equal(made.blob.parts.join(''), S.exportJson() + '\n');
  // Reset clears every value and the JSON box.
  const reset = findDeep(panel, (n) => n.tagName === 'BUTTON' && n.textContent === 'RESET TO DEFAULTS')[0];
  reset.dispatch('click');
  assert.equal(S.get('charge.orbSize'), 0);
  assert.equal(S.get('charge.tintColor'), '#ffffff');
  assert.equal(S.get('charge.particles'), true);
  assert.equal(json.value, '{}');
  assert.equal(byKey['charge.orbSize'].textContent, '0.00×');
  // Panel events do not reach the game handlers (slider drags cannot attack).
  const ev = panel.dispatch('pointerdown');
  assert.equal(ev.stopped, 1);
  const rowEv = orb.parent.dispatch('mousedown');
  assert.equal(rowEv.stopped, 1);
  const keyEv = panel.dispatch('keydown', { code: 'KeyJ' });
  assert.equal(keyEv.stopped, 1);
  const f4Ev = panel.dispatch('keydown', { code: 'F4', key: 'F4' });
  assert.equal(f4Ev.stopped, 0, 'F4 bubbles out of the focused panel so it can close');
  // Second toggle closes; a new toggle reuses the same panel element.
  IB.DevPanel.toggle();
  assert.equal(IB.DevPanel.isOpen(), false);
  assert.equal(panel.hidden, true);
  assert.equal(panel.classList.contains('open'), false);
  IB.DevPanel.toggle();
  assert.equal(doc.getElementById('devPanel'), panel, 'panel is reused');
  IB.DevPanel.close();
});

test('scripts load in the required order and the panel CSS supports phone landscape scrolling', () => {
  const html = read('index.html');
  const css = read('style.css');
  const coreAt = html.indexOf('js/core.js');
  const setAt = html.indexOf('js/settings.js');
  const artAt = html.indexOf('js/art.js');
  const gameAt = html.indexOf('js/game.js');
  const panelAt = html.indexOf('js/devpanel.js');
  assert.ok(coreAt > 0 && setAt > coreAt && setAt < artAt);
  assert.ok(panelAt > 0 && panelAt < gameAt);
  assert.match(css, /\.dev-panel \{[^}]*position: fixed;[^}]*right: 0;[^}]*width: min\(430px, 58vw\);[^}]*overflow-y: auto;[^}]*touch-action: pan-y;/);
  assert.match(css, /input\.dev-range \{[^}]*touch-action: none;/);
  assert.match(css, /textarea\.dev-json \{[^}]*user-select: text;/);
  assert.match(css, /@media \(max-height: 520px\)/);
  assert.match(read('js/devpanel.js'), /panel\.hidden = true;/);
  assert.match(read('js/devpanel.js'), /jsonEl\.readOnly = true;/);
});
