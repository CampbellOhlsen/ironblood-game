/**
 * @file IRONBLOOD - settings.js
 * Developer settings registry and live tuning store.
 * Plain script: publishes IB.Settings and IB.Tune. No DOM work here, so the
 * panel itself stays lazy and is only created for the gated developer Discord username.
 */
(function () {
  'use strict';
  const IB = (window.IB = window.IB || {});
  const STORAGE_KEY = 'ironblood.devSettings';
  const DEV_NAME = '_king_pigeon_';
  const HEX6 = /^#[0-9a-f]{6}$/i;

  const GROUPS = [
    { id: 'boss', label: 'Boss transformations' },
    { id: 'charge', label: 'Charge effects' },
    { id: 'markers', label: 'Markers & shadows' },
    { id: 'fx', label: 'Effects' },
    { id: 'projectile', label: 'Projectiles' },
    { id: 'camera', label: 'Camera & scene' },
    { id: 'speed', label: 'Timings & speeds' },
    { id: 'spawn', label: 'Spawning' }
  ];

  const defs = [];
  function add(group, key, label, type, def, opts) {
    const o = opts || {};
    const d = { group: group, key: key, label: label, type: type, default: def };
    if (type === 'range') {
      d.min = o.min; d.max = o.max; d.step = o.step == null ? .01 : o.step;
      d.unit = o.unit || '';
    }
    if (type === 'color') {
      d.auto = !!o.auto;
      d.autoNote = o.autoNote || '';
    }
    if (type === 'toggle') d.onLabel = o.onLabel || 'ON';
    defs.push(d);
    return d;
  }

  // Boss 50% transformation looks. On by default for every player; the host's
  // value is synced to guests on the boss snapshot.
  add('boss', 'boss.transformations', '50% boss transformations', 'toggle', true, { onLabel: 'ON' });

  // Charge: the big orb is off by default (slider at 0); tint and rim remain.
  add('charge', 'charge.orbSize', 'Charge orb size (0 = off)', 'range', 0, { min: 0, max: 2.5, step: .05, unit: '×' });
  add('charge', 'charge.glowStrength', 'Glow strength (reach)', 'range', 1, { min: 0, max: 2, step: .05, unit: '×' });
  add('charge', 'charge.glowOpacity', 'Glow opacity', 'range', 1, { min: 0, max: 2, step: .05, unit: '×' });
  add('charge', 'charge.tintColor', 'Tint colour', 'color', '#ffffff', { auto: true, autoNote: 'White = weapon colour' });
  add('charge', 'charge.edgeBrightness', 'Edge brightness', 'range', 1, { min: 0, max: 2, step: .05, unit: '×' });
  add('charge', 'charge.flashStrength', 'Warning flash strength', 'range', 1, { min: 0, max: 2, step: .05, unit: '×' });
  add('charge', 'charge.readyFlash', 'Ready flash strength (0 = off)', 'range', 1, { min: 0, max: 2, step: .05, unit: '×' });
  add('charge', 'charge.readyFlashMs', 'Ready flash length', 'range', 220, { min: 50, max: 600, step: 10, unit: 'ms' });
  add('charge', 'charge.particles', 'Full-charge particles', 'toggle', true);
  add('charge', 'charge.particleSize', 'Particle size', 'range', 1, { min: .3, max: 3, step: .05, unit: '×' });
  add('charge', 'charge.particleSpeed', 'Particle rise speed', 'range', 1, { min: .2, max: 3, step: .05, unit: '×' });
  add('charge', 'charge.particleCount', 'Particle count', 'range', 18, { min: 0, max: 60, step: 1, unit: '/s' });
  add('charge', 'charge.particleLife', 'Particle lifetime', 'range', .8, { min: .2, max: 2.5, step: .05, unit: 's' });
  add('charge', 'charge.particleColor', 'Particle colour', 'color', '#ffffff', { auto: true, autoNote: 'White = weapon colour' });
  add('charge', 'charge.time', 'Charge time (weapon base ×)', 'range', 1, { min: .25, max: 2.5, step: .05, unit: '×' });
  add('charge', 'charge.fullWindow', 'Full-charge window', 'range', 4, { min: .5, max: 10, step: .1, unit: 's' });
  add('charge', 'charge.flashStart', 'Flash start (last seconds)', 'range', 2, { min: 0, max: 6, step: .1, unit: 's' });

  // Marker colours and ground markers.
  add('markers', 'markers.hitColor', 'Hit-area marker colour', 'color', '#ffffff', { auto: true, autoNote: 'White = weapon colour' });
  add('markers', 'markers.telegraphColor', 'Telegraph marker colour', 'color', '#ffffff', { auto: true, autoNote: 'White = boss palette' });
  add('markers', 'markers.dangerColor', 'Danger ring colour', 'color', '#ffffff', { auto: true, autoNote: 'White = boss palette' });
  add('markers', 'markers.blockColor', 'Block ring colour', 'color', '#ffffff', { auto: true, autoNote: 'White = weapon colour' });
  add('markers', 'markers.shadowOpacity', 'Shadow opacity', 'range', 1, { min: 0, max: 2, step: .05, unit: '×' });
  add('markers', 'markers.shadowSize', 'Shadow size', 'range', 1, { min: .3, max: 2.5, step: .05, unit: '×' });

  // Effect colours and sizes.
  add('fx', 'fx.trailColor', 'Weapon trail colour', 'color', '#ffffff', { auto: true, autoNote: 'White = weapon colour' });
  add('fx', 'fx.trailSize', 'Weapon trail size', 'range', 1, { min: 0, max: 2.5, step: .05, unit: '×' });
  add('fx', 'fx.hitSparkColor', 'Hit spark colour', 'color', '#ff8a3d');
  add('fx', 'fx.hitSparkSize', 'Hit spark size', 'range', 1, { min: .3, max: 2.5, step: .05, unit: '×' });
  add('fx', 'fx.deathBurstColor', 'Death burst colour', 'color', '#ffffff', { auto: true, autoNote: 'White = enemy palette' });
  add('fx', 'fx.deathBurstSize', 'Death burst size', 'range', 1, { min: .3, max: 2.5, step: .05, unit: '×' });
  add('fx', 'fx.bloodColor', 'Blood colour', 'color', '#ffffff', { auto: true, autoNote: 'White = default shades' });
  add('fx', 'fx.bloodSize', 'Blood drop size', 'range', 1, { min: .3, max: 2.5, step: .05, unit: '×' });
  add('fx', 'fx.dustColor', 'Dust colour', 'color', '#8b7862');
  add('fx', 'fx.dustSize', 'Dust size', 'range', 1, { min: .3, max: 2.5, step: .05, unit: '×' });
  add('fx', 'fx.dustOpacity', 'Dust opacity', 'range', .38, { min: 0, max: 1, step: .01, unit: '' });
  add('fx', 'fx.pickupColor', 'Pickup glow colour', 'color', '#b7ff5a');
  add('fx', 'fx.pickupSize', 'Pickup size', 'range', 1, { min: .5, max: 2.5, step: .05, unit: '×' });
  add('fx', 'fx.levelUpColor', 'Level-up burst colour', 'color', '#ffffff', { auto: true, autoNote: 'White = boss palette' });
  add('fx', 'fx.levelUpSize', 'Level-up burst size', 'range', 1, { min: .3, max: 2.5, step: .05, unit: '×' });
  add('fx', 'fx.screenFlash', 'Screen flash strength', 'range', 1, { min: 0, max: 2, step: .05, unit: '×' });

  // Projectile graphics and speed.
  add('projectile', 'projectile.height', 'Height above floor', 'range', 1, { min: 0, max: 2.5, step: .05, unit: '×' });
  add('projectile', 'projectile.shadowSize', 'Projectile shadow size', 'range', 1, { min: .2, max: 2.5, step: .05, unit: '×' });
  add('projectile', 'projectile.speed', 'Projectile speed', 'range', 1, { min: .2, max: 3, step: .05, unit: '×' });
  add('projectile', 'projectile.size', 'Projectile size', 'range', 1, { min: .4, max: 2.5, step: .05, unit: '×' });

  // Camera and scene.
  add('camera', 'camera.height', 'Camera height', 'range', 0, { min: -100, max: 100, step: 2, unit: 'px' });
  add('camera', 'camera.zoom', 'Camera zoom', 'range', 1, { min: .7, max: 1.6, step: .01, unit: '×' });
  add('camera', 'camera.shake', 'Shake strength', 'range', 1, { min: 0, max: 2.5, step: .05, unit: '×' });
  add('camera', 'scene.floorBrightness', 'Arena floor brightness', 'range', 1, { min: .2, max: 1.8, step: .05, unit: '×' });

  // Timings and speeds.
  add('speed', 'speed.player', 'Player speed', 'range', 1, { min: .25, max: 2.5, step: .05, unit: '×' });
  add('speed', 'speed.dash', 'Dash speed', 'range', 1, { min: .25, max: 2.5, step: .05, unit: '×' });
  add('speed', 'speed.dashDuration', 'Dash duration', 'range', 1, { min: .25, max: 2.5, step: .05, unit: '×' });
  add('speed', 'speed.attackWindup', 'Attack wind-up', 'range', 1, { min: .25, max: 2.5, step: .05, unit: '×' });
  add('speed', 'speed.enemy', 'Enemy speed', 'range', 1, { min: .25, max: 2.5, step: .05, unit: '×' });
  add('speed', 'speed.boss', 'Boss speed', 'range', 1, { min: .25, max: 2.5, step: .05, unit: '×' });
  add('spawn', 'spawn.timing', 'Spawn entrance & wave timing', 'range', 1, { min: .25, max: 2.5, step: .05, unit: '×' });

  const byKey = Object.create(null);
  for (const d of defs) byKey[d.key] = d;

  const tune = IB.Tune = IB.Tune || {};
  for (const d of defs) tune[d.key] = d.default;
  const changed = Object.create(null);
  const listeners = [];

  function isDevName(name) { return name === DEV_NAME; }

  const TOGGLE_TRUE = ['true', 1, '1', 'on'];
  const TOGGLE_FALSE = ['false', 0, '0', 'off'];

  function stepDecimals(step) {
    const stepStr = String(step);
    const part = stepStr.indexOf('.') >= 0 ? stepStr.split('.')[1].length : 0;
    return Math.min(6, part);
  }

  function normalizeRange(d, raw) {
    const n = Number(raw);
    if (!isFinite(n)) return null;
    const clamped = Math.max(d.min, Math.min(d.max, n));
    const decimals = stepDecimals(d.step || .01);
    const rounded = Number(clamped.toFixed(decimals));
    return rounded === 0 ? 0 : rounded;
  }

  function normalizeToggle(raw) {
    if (raw === true || raw === false) return raw;
    if (TOGGLE_TRUE.indexOf(raw) !== -1) return true;
    if (TOGGLE_FALSE.indexOf(raw) !== -1) return false;
    return Boolean(raw);
  }

  function normalizeColor(raw) {
    if (typeof raw !== 'string') return null;
    const s = raw.trim();
    return HEX6.test(s) ? s.toLowerCase() : null;
  }

  function normalize(d, raw) {
    if (!d) return null;
    if (d.type === 'range') return normalizeRange(d, raw);
    if (d.type === 'toggle') return normalizeToggle(raw);
    if (d.type === 'color') return normalizeColor(raw);
    return null;
  }

  function getStorage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    } catch (e) { /* private mode */ }
    return null;
  }

  function buildExport() {
    const out = {};
    for (const d of defs) {
      if (!changed[d.key]) continue;
      out[d.key] = { default: d.default, value: tune[d.key] };
    }
    return out;
  }

  function persist() {
    const st = getStorage();
    if (!st) return;
    try { st.setItem(STORAGE_KEY, JSON.stringify(buildExport(), null, 2)); } catch (e) { /* quota/private */ }
  }

  function notify(key) {
    for (const fn of listeners) {
      if (typeof fn === 'function') {
        try { fn(key); } catch (e) { /* listener errors stay local */ }
      }
    }
  }

  function setDefault(d) {
    tune[d.key] = d.default;
    delete changed[d.key];
  }

  function set(key, raw) {
    const d = byKey[key];
    if (!d) return null;
    const v = normalize(d, raw);
    if (v === null) return null;
    tune[key] = v;
    if (v === d.default) delete changed[key];
    else changed[key] = { default: d.default, value: v };
    persist();
    notify(key);
    return v;
  }

  function reset(silent) {
    for (const d of defs) setDefault(d);
    persist();
    if (!silent) notify(null);
    return buildExport();
  }

  function beginSession() {
    for (const d of defs) setDefault(d);
    persist();
    return buildExport();
  }

  function formatColorValue(def, value) {
    const v = String(value);
    return def.auto && v.toLowerCase() === '#ffffff' ? v + ' · auto' : v;
  }

  function formatUnitValue(def, value) {
    const n = Number(value);
    if (def.unit === '×') return n.toFixed(2) + '×';
    if (def.unit === 'px') return Math.round(n) + ' px';
    if (def.unit === 'ms') return Math.round(n) + ' ms';
    if (def.unit === 's') return n.toFixed(2) + ' s';
    if (def.unit === '/s') return Math.round(n) + '/s';
    return Number.isInteger(n) ? String(n) : n.toFixed(2);
  }

  function formatValue(def, value) {
    if (!def) return String(value);
    if (def.type === 'toggle') return value ? (def.onLabel || 'ON') : 'OFF';
    if (def.type === 'color') return formatColorValue(def, value);
    return formatUnitValue(def, value);
  }

  const api = {
    storageKey: STORAGE_KEY,
    devName: DEV_NAME,
    groups: GROUPS,
    defs: defs,
    tune: tune,
    isDevName: isDevName,
    get: function (key) { return tune[key]; },
    set: set,
    reset: reset,
    beginSession: beginSession,
    validate: function (key, raw) { return normalize(byKey[key], raw); },
    exportObject: buildExport,
    exportJson: function () { return JSON.stringify(buildExport(), null, 2); },
    formatValue: formatValue,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); return function () { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    changedKeys: function () { return defs.filter(function (d) { return !!changed[d.key]; }).map(function (d) { return d.key; }); }
  };
  IB.Settings = api;
})();
