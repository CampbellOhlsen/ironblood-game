'use strict';

// Round-2 audit tests: a full stage integration run through the real game.js
// flow (menu -> three waves -> boon picks -> boss -> boss reward -> next
// stage), and malformed guest snapshot hardening.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const coreSrc = fs.readFileSync(path.join(root, 'js/core.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8').replace(/\nboot\(\);\s*$/, '\n');

function makeClassList() {
  const set = new Set();
  return {
    add(...names) { for (const n of names) set.add(n); },
    remove(...names) { for (const n of names) set.delete(n); },
    toggle(name, on) {
      if (on === undefined) { if (set.has(name)) set.delete(name); else set.add(name); }
      else if (on) set.add(name); else set.delete(name);
      return set.has(name);
    },
    contains(name) { return set.has(name); }
  };
}

/* Minimal DOM/canvas shim: enough for game.js to load without boot() and for
   the real menu, stage, upgrade and boss functions to run in Node. */
function loadGame() {
  const ctxTarget = {};
  const gradient = { addColorStop() {} };
  const ctx = new Proxy(ctxTarget, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'canvas') return fakeEl('game');
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient' || prop === 'createConicGradient') return () => gradient;
      if (prop === 'createPattern') return () => ({});
      if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (typeof prop === 'symbol') return undefined;
      return () => {};
    },
    set(target, prop, value) { target[prop] = value; return true; }
  });
  const els = new Map();
  function fakeEl(id) {
    if (els.has(id)) return els.get(id);
    const attrs = {};
    const el = {
      id, style: {}, dataset: {}, textContent: '', innerHTML: '', value: '',
      checked: false, disabled: false, readOnly: false, hidden: false,
      width: 1280, height: 720, scrollTop: 0, scrollHeight: 0, clientWidth: 1280, clientHeight: 720,
      children: [],
      parentElement: { classList: makeClassList(), style: {}, setAttribute() {}, querySelector() { return null; } },
      classList: makeClassList(),
      addEventListener() {}, removeEventListener() {},
      setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return k in attrs ? attrs[k] : null; },
      removeAttribute(k) { delete attrs[k]; }, hasAttribute(k) { return k in attrs; },
      focus() {}, blur() {}, click() {}, appendChild() {}, removeChild() {}, remove() {},
      closest() { return null; }, matches() { return false; }, contains() { return false; }, scrollIntoView() {},
      querySelector() { return fakeEl(id + '>q'); }, querySelectorAll() { return []; },
      getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 }; },
      getContext() { return ctx; }, setPointerCapture() {}, releasePointerCapture() {}
    };
    Object.defineProperty(el, 'className', { get() { return ''; }, set() {} });
    els.set(id, el);
    return el;
  }
  const store = new Map();
  const localStorage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); },
    clear() { store.clear(); },
    key(i) { return Array.from(store.keys())[i] || null; },
    get length() { return store.size; }
  };
  const document = {
    getElementById(id) { return fakeEl(id); },
    querySelector(sel) { return fakeEl('sel:' + sel); },
    querySelectorAll() { return []; },
    createElement(tag) { return fakeEl('new:' + tag + ':' + Math.random()); },
    addEventListener() {}, removeEventListener() {},
    body: fakeEl('body'), documentElement: fakeEl('html'), hidden: false, activeElement: null, title: '',
    fonts: { ready: Promise.resolve() }, visibilityState: 'visible'
  };
  function noopModule(extra) {
    const base = Object.assign({}, extra || {});
    return new Proxy(base, {
      get(target, prop) {
        if (prop in target) return target[prop];
        if (typeof prop === 'symbol') return undefined;
        return () => undefined;
      }
    });
  }
  const settingsStore = {};
  const IB = {
    W: 1280, H: 720, TAU: Math.PI * 2, GYS: 0.62,
    ARENA: { cx: 640, cy: 440, rx: 560, ry: 280 },
    STAM_MAX: 100, CHARGE_CFG: {},
    ENV: {
      mud: [{ x: 430, y: 552, rx: 96, ry: 42 }, { x: 872, y: 368, rx: 86, ry: 38 }],
      ice: [{ x: 452, y: 506, rx: 128, ry: 54 }, { x: 838, y: 416, rx: 112, ry: 48 }],
      vents: [{ x: 360, y: 560 }, { x: 640, y: 520 }, { x: 920, y: 548 }, { x: 470, y: 380 }, { x: 810, y: 372 }],
      fissures: [[[260, 540], [500, 520], [760, 545], [1010, 500]], [[400, 400], [600, 425], [820, 395], [990, 420]]],
      stormstones: [{ x: 390, y: 548 }, { x: 640, y: 392 }, { x: 890, y: 548 }, { x: 500, y: 404 }, { x: 780, y: 404 }]
    },
    BOSS_PAL: {
      syldr: { color: '#b45cff', mid: '#8b3dff', deep: '#5a1fb8', dark: '#37136b', hot: '#f1ddff', smoke: '#6b3fa0', aura: '#a24cff' },
      fafnir: {
        color: '#d62828', mid: '#ff5a47', deep: '#8f1414', dark: '#4d0b0b', hot: '#ffb3a3', smoke: '#8a2a22', aura: '#d62828',
        breathPal: ['214,40,40', '255,90,80', '255,200,185'], breathP: ['#ffcabf', '#ff6b5a', '#d62828'], breathCore: ['255,220,205', '214,40,40']
      },
      hrimgrim: { color: '#f2c94c', mid: '#ffe07a', deep: '#b8861e', dark: '#5a4210', hot: '#fff6d0', smoke: '#8a7440', aura: '#ffd76a' },
      nidhogg: { color: '#9fce58', mid: '#c8ea7a', deep: '#5f7f24', dark: '#2f4012', hot: '#f4ffd0', smoke: '#5c6b3a', aura: '#b4dc66' }
    },
    Settings: {
      get(k, fb) { return k in settingsStore ? settingsStore[k] : fb; },
      set(k, v) { settingsStore[k] = v; },
      onChange() {}, beginSession() {}, isDevName() { return false; }
    },
    Draw: {
      reducedMotion() { return false; }, chargeStateFor() { return null; },
      markerStyle() { return { color: '#ff5a32', hot: '#ffd27a', fill: 'rgba(255,90,50,.2)', tick: '#ffd27a' }; }
    },
    Art: noopModule({}),
    Audio: noopModule({ sfx() {}, state() { return { loaded: 0, errors: [] }; }, currentTrack() { return ''; } }),
    Sprites: { ready() { return false; }, playerReady() { return false; }, drawPlayer() { return false; }, drawBoss() { return false; }, data: {} },
    EnemyArt: noopModule({ drawEnemy() {}, death() {}, clearDeaths() {}, preload() {} }),
    BossArt: noopModule({}), BossTransform: noopModule({}), BossFx: noopModule({ drawRing() { return false; } }),
    ArenaArt: noopModule({}), FxArt: noopModule({}), Fx: noopModule({}),
    Leaderboard: undefined, Presence: noopModule({}), DiscordAuth: noopModule({ isConfigured() { return false; } }),
    DevPanel: noopModule({ isOpen() { return false; } }), Tune: undefined
  };
  const timers = [];
  const win = {
    IB, document, localStorage, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    location: { search: '', hash: '', href: 'http://localhost/', pathname: '/index.html' },
    history: { replaceState() {}, pushState() {} },
    addEventListener() {}, removeEventListener() {},
    matchMedia() { return { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }; },
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() {},
    setTimeout(fn, ms) { const id = timers.length + 1; timers.push({ fn, ms, cleared: false }); return id; },
    clearTimeout(id) { if (timers[id - 1]) timers[id - 1].cleared = true; },
    navigator: { onLine: true, userAgent: 'node', maxTouchPoints: 0, clipboard: { writeText: async () => {} } },
    performance: { now: () => Date.now(), timeOrigin: Date.now() },
    Peer: undefined, Path2D: class { constructor() {} },
    Image: class { constructor() { this.style = {}; } },
    Audio: class { addEventListener() {} play() { return Promise.resolve(); } pause() {} },
    URL, URLSearchParams, Blob, TextEncoder, TextDecoder, Intl, console,
    getComputedStyle() { return { getPropertyValue() { return ''; } }; },
    visualViewport: { addEventListener() {}, width: 1280, height: 720 },
    fetch: async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' }),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    crypto: { getRandomValues(arr) { return arr; }, randomUUID() { return 'uuid'; } }
  };
  win.window = win; win.globalThis = win; win.self = win;
  const sandbox = Object.assign(win, { console });
  vm.createContext(sandbox);
  vm.runInContext(coreSrc, sandbox, { filename: 'core.js' });
  IB.Core = sandbox.IB.Core;
  vm.runInContext(gameSrc, sandbox, { filename: 'game.js' });
  return { sandbox, run: (code) => vm.runInContext(code, sandbox) };
}

test('round 2 integration: the real game flow plays from the menu through three waves and boons to the boss and next stage', () => {
  const { run } = loadGame();
  const log = JSON.parse(run(`JSON.stringify((function () {
    save.name = 'EIR'; save.class = 'halvar'; save.controlsShown = true; save.difficulty = 'normal';
    save.upgrades = []; save.boonUpgrades = []; save.highestBoss = 0; save.runActive = false; save.cycle = 1;
    writeSave();
    showMenu();
    const out = { menu: game.state, validIds: UPGRADE_IDS.slice(), waves: [] };
    onMenuModeClick({ target: { closest: () => ({ getAttribute: () => 'solo' }) } });
    out.menuMode = menuMode;
    out.startHidden = startBtn.classList.contains('hidden');
    startGame();
    out.started = { state: game.state, wave: game.stageWave, enemies: enemies.length, runActive: save.runActive, hp: players[0].hp };
    for (let w = 0; w < 3; w++) {
      const spec = Core.stageWaveSpec(save.cycle, players.length, w);
      const respawns = Core.stageWaveRespawns(save.cycle, players.length, w);
      const before = { wave: game.stageWave, enemies: enemies.length, respawns: game.stageRespawnsLeft, scheduled: game.stageScheduledLeft, total: game.stageTotal, specCount: spec.count, specRespawns: respawns, specScheduled: spec.scheduled, specTotal: spec.total };
      let guard = 0;
      while (game.state === 'playing' && guard++ < 500) {
        while (enemies.length) killEnemy(enemies[0]);
        if (game.state !== 'playing') break;
        updateStage(0.1);
      }
      const killed = { stageKilled: game.stageKilled, stageTotal: game.stageTotal, respawnsLeft: game.stageRespawnsLeft, scheduledLeft: game.stageScheduledLeft };
      const choices = (players[0].upgradeChoices || []).slice();
      const screen = { state: game.state, kind: game.upgradeKind, choices };
      endUpgradeLock();
      pickUpgrade(0);
      const after = {
        state: game.state, wave: game.stageWave, stageActive: game.stageActive,
        boss: boss ? boss.key : null, enemies: enemies.length,
        upgrades: players[0].upgrades.slice(), saved: save.upgrades.slice()
      };
      out.waves.push({ before, killed, screen, after, picked: players[0].upgrades.length ? choices[0] : choices[0] });
    }
    out.bossStart = { key: boss.key, hp: boss.hp, maxHp: boss.maxHp, state: boss.state, banner: !!game.banner, stageActive: game.stageActive, roundIndex: game.roundIndex };
    killBoss();
    out.bossDying = { bossState: boss.state, bossHp: boss.hp };
    finishBossDeath(boss);
    out.bossReward = { state: game.state, kind: game.upgradeKind, choices: (players[0].upgradeChoices || []).slice() };
    endUpgradeLock();
    pickUpgrade(0);
    out.nextStage = {
      state: game.state, roundIndex: game.roundIndex, wave: game.stageWave, stageActive: game.stageActive,
      enemies: enemies.length, highestBoss: save.highestBoss, boonUpgrades: save.boonUpgrades.slice(), upgrades: save.upgrades.slice()
    };
    return out;
  })())`));
  assert.equal(log.menu, 'menu');
  assert.equal(log.menuMode, 'solo');
  assert.equal(log.startHidden, false, 'the chosen solo mode reveals PLAY SOLO');
  assert.deepEqual(log.started, { state: 'playing', wave: 0, enemies: 3, runActive: true, hp: 125 });
  assert.equal(log.waves.length, 3);
  for (let w = 0; w < 3; w++) {
    const wave = log.waves[w];
    assert.equal(wave.before.wave, w);
    assert.equal(wave.before.enemies, wave.before.specCount, 'wave ' + w + ' starts with its opening group');
    assert.equal(wave.before.respawns, wave.before.specRespawns, 'wave ' + w + ' has its spec respawns');
    assert.equal(wave.before.scheduled, wave.before.specScheduled, 'wave ' + w + ' has its spec scheduled spawns');
    assert.equal(wave.before.specTotal, wave.before.specCount + wave.before.specRespawns + wave.before.specScheduled);
    assert.equal(wave.killed.stageKilled, wave.before.specTotal, 'every foe and reinforcement is killed in wave ' + w);
    assert.equal(wave.killed.stageTotal, wave.before.specTotal);
    assert.equal(wave.killed.respawnsLeft, 0);
    assert.equal(wave.killed.scheduledLeft, 0);
    assert.equal(wave.screen.state, 'upgrade');
    assert.equal(wave.screen.kind, 'wave');
    assert.equal(wave.screen.choices.length, 3);
    for (const id of wave.screen.choices) assert.ok(log.validIds.includes(id), 'valid boon choice ' + id);
    assert.equal(wave.after.state, 'playing');
    assert.equal(wave.after.upgrades.length, w + 1, 'boon pick ' + w + ' is applied');
    assert.deepEqual(wave.after.saved, wave.after.upgrades, 'solo wave boons are written to the saga save');
    if (w < 2) {
      assert.equal(wave.after.wave, w + 1, 'the next wave starts after pick ' + w);
      assert.equal(wave.after.stageActive, true);
      assert.equal(wave.after.boss, null);
    }
  }
  assert.equal(log.waves[2].after.boss, 'skarn', 'the third boon wakes the boss');
  assert.equal(log.waves[2].after.stageActive, false);
  assert.equal(log.waves[2].after.enemies, 0);
  assert.equal(log.waves[2].after.saved.length, 3);
  assert.equal(log.bossStart.key, 'skarn');
  assert.equal(log.bossStart.state, 'intro');
  assert.equal(log.bossStart.stageActive, false);
  assert.equal(log.bossStart.roundIndex, 0);
  assert.ok(log.bossStart.maxHp > 0 && log.bossStart.hp === log.bossStart.maxHp);
  assert.equal(log.bossStart.banner, true);
  assert.deepEqual(log.bossDying, { bossState: 'dying', bossHp: 0 });
  assert.equal(log.bossReward.state, 'upgrade');
  assert.equal(log.bossReward.kind, 'boss');
  assert.ok(log.bossReward.choices.length > 0);
  assert.ok(log.bossReward.choices.every(id => id.startsWith('up:')), 'boss rewards are upgrades of held boons');
  assert.equal(log.nextStage.state, 'playing');
  assert.equal(log.nextStage.roundIndex, 1, 'the next boss stage begins after the reward');
  assert.equal(log.nextStage.wave, 0);
  assert.equal(log.nextStage.stageActive, true);
  assert.ok(log.nextStage.enemies > 0);
  assert.equal(log.nextStage.highestBoss, 1);
  const rewardId = log.bossReward.choices[0];
  const rewardBoon = rewardId.slice(3);
  const expectedUpgrades = log.waves[2].after.saved.slice();
  if (Core.PASSIVE_BOONS[rewardBoon]) expectedUpgrades.push(rewardBoon);
  assert.deepEqual(log.nextStage.upgrades, expectedUpgrades, 'held boons carry into the next stage; a passive boss reward adds one stack');
  assert.equal(log.nextStage.boonUpgrades.length, Core.PASSIVE_BOONS[rewardBoon] ? 0 : 1, 'normal boss reward is saved as a permanent boon upgrade; a passive stacks in upgrades');
});

test('round 2: malformed guest snapshots clamp slots and sanitize every entity without throwing', () => {
  const { run } = loadGame();
  const res = JSON.parse(run(`JSON.stringify((function () {
    showMenu();
    net.mode = 'guest'; net.welcome = true; net.myId = 1;
    game.state = 'playing';
    const bad = [undefined, null, NaN, Infinity, -Infinity, 'x', '<img src=x onerror=1>', [], {}, true, 1e300, -5];
    const out = { throws: [], slots: [] };
    const slots = [999, -5, 'bad', NaN, undefined, null, 2.9, 1e300];
    slots.forEach(function (sl, idx) {
      const s = { t: 1, ri: 0, st: 'playing', sg: { a: true, wv: 2 }, ps: [{ i: 100 + idx, sl: sl, nm: '<b>EIR</b>', cl: 'halvar' }] };
      try { applySnapshot(s); } catch (e) { out.throws.push('slot ' + String(sl) + ': ' + e.message); }
      const p = players[0];
      out.slots.push({ slot: p && p.slot, x: p && p.x, y: p && p.y, hp: p && p.hp, maxHp: p && p.maxHp, name: p && p.name, upgrades: p ? p.upgrades.slice() : [] });
    });
    // One hostile snapshot touching every entity list and field family.
    const s = {
      t: 'bad', st: 'playing', ri: -9, sc: 'x', be: NaN, ki: -1, co: Infinity, ct: 'x', mc: NaN, rt: -3, shake: 'x', rf: Infinity, bf: -1,
      cy: 'x', ar: -9, pr: 'x', df: 'nope', uk: 42, sg: { a: 'x', tot: NaN, kil: -1, cl: 'x', wv: 99 }, en: { victory: 1, title: 'x' }, fb: { rows: [null, 5], total: 'x' },
      ps: [{
        i: 200, sl: 999, nm: '<b>EIR</b>', cl: 'halvar', x: 'bad', y: {}, hp: 'x', mhp: -9, aa: NaN, ax: 'x', ay: Infinity, fx: NaN, dt: Infinity, dc: -4,
        dd: ['x', Infinity], atk: { ty: 'x', cg: Infinity, ck: 'x', t: NaN, dur: -1, hitAt: 'x', angle: Infinity },
        uc: ['fury', 'evil', 'wind', 5], up: ['vigor', 'evil', 'vigor', 7], bu: ['vigor', 'nope'], bs: ['wind', 4], bp: ['wind', {}],
        pk: 'bad', stm: 'x', bl: 1, bb: 0, bh: Infinity, hi: NaN, det: 'x', fl: Infinity, cgt: Infinity, chd: NaN, crt: -1, ceq: 1
      }],
      b: { k: 'skarn', x: 'x', y: NaN, mhp: -5, hp: 'no', ph: 99, tf: 0, im: 1, st: 9, ac: 7, it: 'x', ct: Infinity, cd: -2, rc: 'x', tm: NaN, dsh: -1, f: NaN, fl: {}, det: 'x', bt: 'x', bd: 'x', bl: -1, bh: 'x', mt: 'x', cdv: 'bad' },
      fo: [{ i: 'x', k: 'ranged', sd: 'x', x: {}, y: NaN, hp: 'x', mhp: -4, fx: NaN, st: 5, stt: 'x', mv: 1, wt: 'x', fl: Infinity, sp: 'x' }],
      pk: [{ i: 'p', x: {}, y: NaN, t: 'x', life: -4, sd: 'x' }],
      tg: [{ sh: 'line', x: 'x', y: NaN, r: -5, dr: 'x', ha: -1, le: 'x', w: 'x', dl: -2, t: 'x', c: 'red;alert(1)', f: 9, sk: 5 }],
      rg: [{ x: 'x', y: {}, r: -2, th: 'x', c: {}, age: -1, sp: 'x', mx: -9, sk: [] }],
      pj: [
        { f: 7, x: 640, y: 440, vx: {}, vy: Infinity, r: -1, c: 'javascript:1', d: 'x', l: -1, a: 'x', sd: {}, tr: ['bad', [Infinity, {}], [3, 4]] },
        { f: 7, x: 'x', y: NaN, vx: 0, vy: 0, r: 8, c: '#ff0000', l: 1, a: 0, tr: [] }
      ],
      bs: [{ i: 'b', x: 'x', y: {}, a: -1, d: 0, s: -2, r: 'x', c: 'url(x)' }],
      tx: [{ x: 'x', y: {}, vx: NaN, vy: 'x', tx: { a: 1 }, c: 'red', s: -4, w: 'x', l: -1, ml: 0 }],
      bn: { ty: 'intro', k: 'x', ti: 'y', sb: 'z', a: 'x', d: 'x' },
      fx: [{ t: 'hit', x: bad[2], y: bad[3], a: bad[0], d: bad[2], k: bad[6] }, { t: '__proto__' }, null],
      ro: [{ slot: -1, name: 'x' }, { slot: 0, id: 1, name: '<b>x</b>', color: 'bad', cl: 'halvar' }]
    };
    try { applySnapshot(s); } catch (e) { out.throws.push('hostile all: ' + e.message); }
    const p = players[0], b = boss, e = enemies[0], k = pickups[0], tg = telegraphs[0], r = rings[0], pj = projectiles[0], bs = bursts[0], tx = texts[0];
    out.all = {
      players: players.length, p: p && { slot: p.slot, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, name: p.name, upgrades: p.upgrades.slice(), attack: p.attack },
      boss: b && { x: b.x, y: b.y, hp: b.hp, maxHp: b.maxHp, phase: b.phase, state: b.state, castDur: b.castDur, chargeDir: b.chargeDir },
      enemy: e && { id: e.id, x: e.x, y: e.y, hp: e.hp, maxHp: e.maxHp, faceX: e.faceX, state: e.state, spawnT: e.spawnT },
      pickup: k && { id: k.id, x: k.x, y: k.y, t: k.t, life: k.life },
      tele: tg && { shape: tg.shape, x: tg.x, y: tg.y, r: tg.r, delay: tg.delay, t: tg.t, color: tg.color, style: tg.style, dir: tg.dir },
      ring: r && { x: r.x, y: r.y, r: r.r, thickness: r.thickness, color: r.color, age: r.age, speed: r.speed, maxR: r.maxR, style: r.style },
      proj: pj && { fx: pj.fx, x: pj.x, y: pj.y, vx: pj.vx, vy: pj.vy, r: pj.r, color: pj.color, life: pj.life, age: pj.age, trail: pj.trail.map(function (q) { return [q.x, q.y]; }) },
      projCount: projectiles.length,
      burst: bs && { id: bs.id, x: bs.x, y: bs.y, age: bs.age, dur: bs.dur, scale: bs.scale, rot: bs.rot, color: bs.color },
      text: tx && { x: tx.x, y: tx.y, text: tx.text, color: tx.color, size: tx.size, life: tx.life, maxLife: tx.maxLife }
    };
    // Host message handler catches hostile payloads and the guest stays playable.
    try { handleGuestData({ t: 'snap', q: 5, s: s }, null); } catch (e2) { out.throws.push('handleGuestData: ' + e2.message); }
    out.stateAfter = game.state;
    return out;
  })())`));
  assert.deepEqual(res.throws, []);
  assert.equal(res.slots.length, 8);
  for (const slot of res.slots) {
    assert.ok(slot.slot >= 0 && slot.slot <= 3, 'slot clamped into SPAWN_POINTS: ' + slot.slot);
    assert.ok(Number.isFinite(slot.x) && Number.isFinite(slot.y), 'spawn point stays finite');
    assert.ok(Number.isFinite(slot.hp) && Number.isFinite(slot.maxHp) && slot.maxHp >= 1);
    assert.ok(!/[<>]/.test(slot.name), 'name cannot carry markup');
  }
  assert.equal(res.all.p.slot, 3);
  assert.equal(res.all.p.name, 'bEIR/b');
  assert.ok(Number.isFinite(res.all.p.x) && Number.isFinite(res.all.p.y) && Number.isFinite(res.all.p.hp));
  assert.deepEqual(Array.from(res.all.p.upgrades), ['vigor']);
  assert.ok(res.all.p.attack && Number.isFinite(res.all.p.attack.dur) && res.all.p.attack.dur >= 0.05);
  assert.ok(res.all.boss && Number.isFinite(res.all.boss.x) && Number.isFinite(res.all.boss.y) && Number.isFinite(res.all.boss.hp) && Number.isFinite(res.all.boss.maxHp) && res.all.boss.maxHp >= 1);
  assert.equal(res.all.boss.phase, 2);
  assert.equal(res.all.boss.chargeDir, null, 'non-array charge direction is treated as absent');
  assert.ok(Number.isFinite(res.all.boss.castDur) && res.all.boss.castDur >= 0.05);
  assert.ok(res.all.enemy && Number.isFinite(res.all.enemy.x) && Number.isFinite(res.all.enemy.y) && Number.isFinite(res.all.enemy.hp) && Number.isFinite(res.all.enemy.maxHp));
  assert.equal(res.all.enemy.state, 'idle');
  assert.ok(Number.isFinite(res.all.enemy.spawnT));
  assert.ok(res.all.pickup && Number.isFinite(res.all.pickup.x) && Number.isFinite(res.all.pickup.y) && Number.isFinite(res.all.pickup.life) && res.all.pickup.life >= 0);
  assert.equal(res.all.tele.shape, 'line');
  assert.ok(Number.isFinite(res.all.tele.dir.x) && Number.isFinite(res.all.tele.dir.y));
  assert.ok(Number.isFinite(res.all.tele.r) && res.all.tele.r >= 0);
  assert.ok(Number.isFinite(res.all.tele.delay) && res.all.tele.delay >= 0.05);
  assert.match(res.all.tele.color, /^#[0-9a-f]{3,8}$/i);
  assert.equal(res.all.tele.style, 'foe');
  assert.ok(res.all.ring && Number.isFinite(res.all.ring.x) && Number.isFinite(res.all.ring.y) && Number.isFinite(res.all.ring.r) && res.all.ring.maxR >= 1);
  assert.match(res.all.ring.color, /^#[0-9a-f]{3,8}$/i);
  assert.equal(res.all.ring.style, 'foe');
  assert.ok(res.all.proj && Number.isFinite(res.all.proj.x) && Number.isFinite(res.all.proj.y) && Number.isFinite(res.all.proj.vx) && Number.isFinite(res.all.proj.vy));
  assert.ok(res.all.proj.r >= 1);
  assert.equal(res.all.proj.fx, 'fireball');
  assert.match(res.all.proj.color, /^#[0-9a-f]{3,8}$/i);
  assert.equal(res.all.projCount, 1, 'out-of-arena hostile projectiles are dropped');
  assert.equal(res.all.proj.trail.length, 2);
  assert.ok(res.all.proj.trail.every(pt => Number.isFinite(pt[0]) && Number.isFinite(pt[1])), 'trail points stay finite');
  assert.ok(res.all.burst && Number.isFinite(res.all.burst.x) && Number.isFinite(res.all.burst.y) && res.all.burst.dur >= 0.01 && res.all.burst.scale >= 0);
  assert.match(res.all.burst.color, /^#[0-9a-f]{3,8}$/i);
  assert.ok(res.all.text && Number.isFinite(res.all.text.x) && Number.isFinite(res.all.text.y) && res.all.text.text.length <= 80);
  assert.ok(Number.isFinite(res.all.text.size) && res.all.text.size >= 1 && Number.isFinite(res.all.text.life) && res.all.text.life >= 0 && res.all.text.maxLife >= 0.01);
  assert.equal(res.stateAfter, 'playing', 'the guest stays in a playable state after hostile packets');
});

test('round 2: missing sprite, FX and audio assets keep their vector and silent fallbacks', () => {
  const sprites = fs.readFileSync(path.join(root, 'js/sprites.js'), 'utf8');
  const enemy = fs.readFileSync(path.join(root, 'js/enemyart.js'), 'utf8');
  const fx = fs.readFileSync(path.join(root, 'js/fxart.js'), 'utf8');
  const art = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
  const audio = fs.readFileSync(path.join(root, 'js/audio.js'), 'utf8');
  assert.match(sprites, /img\.onerror = function \(\) \{ loaded\[id\] = false; \};/);
  assert.match(enemy, /img\.onerror = function \(\) \{ loaded\[id\] = false; \};/);
  assert.match(fx, /img\.onerror = \(\) => \{ loaded\[id\] = false; \};/);
  assert.match(art, /if \(!\(IB\.Sprites && IB\.Sprites\.drawPlayer\(c, p, t, chg\)\)\) drawPlayerVector\(c, p, t, chg\);/);
  assert.match(art, /if \(IB\.Sprites && IB\.Sprites\.drawBoss\(c, b, t\)\) return;/);
  assert.match(art, /if \(b\.key === 'skarn'\) drawSkarn\(c, b, t\);/);
  assert.match(art, /else if \(b\.key === 'syldr'\) drawSyldr\(c, b, t\);/);
  assert.match(enemy, /function drawLiveEnemy\(c, e, d, t\) \{\s*if \(!\(d && ok\(e\.art\)\)\) return;/);
  assert.match(enemy, /function drawSpawnEnemy\(c, e, d, t, spawn\) \{\s*if \(!\(d && ok\(e\.art\)\)\) return;/);
  assert.match(audio, /loadErrors\.push\(path \+ ': ' \+ errorText\(err\)\);/);
  assert.match(audio, /decodeErrors\.push\(path \+ ': ' \+ errorText\(err\)\);/);
});

test('round 2: snapshot helpers fall back safely when Core is absent from an isolated sandbox', () => {
  const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
  function functionSource(name) {
    const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(game);
    assert.ok(m, 'function ' + name + ' found');
    const start = m.index, brace = game.indexOf('{', start);
    let depth = 0, quote = null, esc = false, line = false, block = false;
    for (let i = brace; i < game.length; i++) {
      const c = game[i], n = game[i + 1];
      if (line) { if (c === '\\n') line = false; continue; }
      if (block) { if (c === '*' && n === '/') { block = false; i++; } continue; }
      if (quote) { if (esc) esc = false; else if (c === '\\\\') esc = true; else if (c === quote) quote = null; continue; }
      if (c === '/' && n === '/') { line = true; i++; continue; }
      if (c === '/' && n === '*') { block = true; i++; continue; }
      if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return game.slice(start, i + 1); }
    }
    throw new Error('unclosed ' + name);
  }
  const ctx = { finiteOr: (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb) };
  vm.createContext(ctx);
  vm.runInContext(functionSource('snapColor') + '\nglobalThis.out = snapColor("bad", "#ff5a32");', ctx);
  assert.equal(ctx.out, '#ff5a32');
});
