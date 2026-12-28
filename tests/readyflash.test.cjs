'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const gameSrc = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const artSrc = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');
const spritesSrc = fs.readFileSync(path.join(root, 'js/sprites.js'), 'utf8');

function loadHostCharge() {
  const region = gameSrc.slice(gameSrc.indexOf('function tickPlayerTimers(p, dt) {'), gameSrc.indexOf('// Arena hazards driven by a timer'));
  const ctx = {
    Core,
    clamp: Core.clamp,
    game: { time: 10 },
    IB: { Tune: {} },
    CHARGE_HOLD_DELAY: Core.CHARGE_HOLD_DELAY,
    CHARGE_READY_WINDOW: Core.CHARGE_READY_WINDOW,
    CHARGE_WARN_TIME: Core.CHARGE_WARN_TIME,
    STAM_MAX: 100, STAM_DRAIN: 26, STAM_REGEN: 24, STAM_DELAY: .35,
    PLAYER_SPEED: 258, DASH_SPEED: 850,
    addFloating() {}, sparkBurst() {}, startAttackFor() {}, doMeleeHit() {},
    moveFor() { return { x: 0, y: 0 }; }, onIce() { return false; }, inMud() { return false; },
    setPlayerFacing() {}, clampObjToArena() {}, blockHeldFor() { return false; }, attackHeldFor() { return false; },
    updateAimFor() {}, setPlayerAim() {}, tryDashFor() {},
    chargeFullFor() { return .74; }
  };
  vm.createContext(ctx);
  vm.runInContext(region + `\nglobalThis.__charge = { updateHeldCharge, advanceHeldCharge, advanceChargeReadyWindow, markChargeReady };`, ctx);
  return { ctx, P: ctx.__charge };
}

function newChargedPlayer(over) {
  return Object.assign({
    dead: false, charging: true, chargeT: .74, chargeHoldT: 0, chargeReadyT: 0,
    chargeReadyFired: false, chargeReadyFlashAt: -1, chargeExpiredHold: false,
    stam: 100, stamDelay: 0, tapQueued: 0, x: 0, y: 0, weapon: { id: 'sword' }
  }, over || {});
}

test('host charge pulse fires once at the ready moment and never repeats while the 4 s window stays open', () => {
  const { ctx, P } = loadHostCharge();
  const p = newChargedPlayer();
  const dt = .016;
  const seen = [];
  for (let i = 0; i < 40; i++) {
    ctx.game.time += dt;
    if (p.charging) P.advanceHeldCharge(p, dt);
    if (p.chargeReadyFlashAt !== -1 && seen.indexOf(p.chargeReadyFlashAt) === -1) seen.push(p.chargeReadyFlashAt);
  }
  assert.equal(p.chargeReadyFired, true);
  assert.equal(seen.length, 1, 'exactly one pulse start in the charge cycle');
  assert.equal(p.chargeReadyFlashAt, seen[0]);
  assert.ok(Math.abs(seen[0] - (10 + dt)) < 1e-9, 'pulse timestamp is the frame the window opened');
  assert.ok(Math.abs(p.chargeReadyT - 40 * dt) < 1e-9, 'ready window duration is unchanged');
  assert.equal(p.charging, true);

  // Keep holding through the open window: no repeat pulse.
  const firstAt = p.chargeReadyFlashAt;
  for (let i = 0; i < 100; i++) {
    ctx.game.time += dt;
    if (p.charging) P.advanceHeldCharge(p, dt);
    assert.equal(p.chargeReadyFlashAt, firstAt, 'no repeat while the ready window stays open');
  }
  assert.equal(p.charging, true);
  assert.ok(Math.abs(p.chargeReadyT - 140 * dt) < 1e-9);
  // The final-2-seconds warning and expiry still work exactly as before.
  assert.equal(Core.chargeReadyStep(p.chargeReadyT, 0, Core.CHARGE_READY_WINDOW, Core.CHARGE_WARN_TIME).warning, p.chargeReadyT >= 2);
  for (let i = 0; i < 200 && p.charging; i++) {
    ctx.game.time += dt;
    P.advanceHeldCharge(p, dt);
  }
  assert.equal(p.charging, false, 'full charge still expires after 4 s');
  assert.equal(p.chargeExpiredHold, true);
  assert.equal(p.chargeReadyFlashAt, firstAt, 'expiry does not refire the pulse');
});

test('a new charge resets the one-shot pulse and fires again at the next ready moment', () => {
  const { ctx, P } = loadHostCharge();
  const p = newChargedPlayer();
  ctx.game.time += .016;
  P.advanceHeldCharge(p, .016);
  const firstAt = p.chargeReadyFlashAt;
  assert.equal(p.chargeReadyFired, true);
  assert.ok(Math.abs(firstAt - 10.016) < 1e-9);

  // Simulate release then a fresh press that passes the hold delay.
  ctx.game.time = 20;
  p.charging = false; p.chargeT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false;
  p.chargeHoldT = Core.CHARGE_HOLD_DELAY;
  P.updateHeldCharge(p, .01);
  assert.equal(p.charging, true, 'fresh hold starts a new charge');
  assert.equal(p.chargeReadyFired, false, 'new charge resets the fired marker');
  assert.equal(p.chargeReadyFlashAt, -1, 'new charge clears the old pulse time');
  assert.equal(p.chargeT, .01);
  assert.equal(p.chargeReadyT, 0);

  let triggerAt = null;
  for (let i = 0; i < 200 && triggerAt === null; i++) {
    ctx.game.time += .02;
    P.updateHeldCharge(p, .02);
    if (p.chargeReadyFired) triggerAt = p.chargeReadyFlashAt;
  }
  assert.ok(triggerAt !== null, 'second charge opens the ready window');
  assert.equal(p.chargeReadyFlashAt, triggerAt);
  assert.ok(triggerAt > 20, 'pulse timestamp comes from the new ready moment');
  assert.notEqual(triggerAt, firstAt);
  for (let i = 0; i < 40; i++) {
    ctx.game.time += .02;
    P.updateHeldCharge(p, .02);
    assert.equal(p.chargeReadyFlashAt, triggerAt, 'second charge still pulses only once');
  }
});

test('chargeStateFor adds a short weapon-coloured ready pulse that is off at strength 0 and follows readyFlashMs', () => {
  const start = artSrc.indexOf('const CHARGE_WEAPON = {');
  const end = artSrc.indexOf('  /* Block guard: a round shield');
  assert.ok(start > 0 && end > start, 'charge state art slice found');
  const src = artSrc.slice(start, end);
  assert.match(src, /function chargeStateFor\(p, t\)/);
  assert.match(src, /sword:\s*\{ col: '#cfe4f7', hot: '#ffffff'/);
  assert.match(src, /axe:\s*\{ col: '#ff7a33', hot: '#fff0c8'/);
  assert.match(src, /spear:\s*\{ col: '#ffd76a', hot: '#fffbe0'/);
  assert.match(src, /unarmed:\s*\{ col: '#ff6a5a', hot: '#fff0e8'/);
  function stateFor(tune, calm) {
    const t = tune || {};
    const ctx = {
      IB: { Core, CHARGE_CFG: { sword: { full: .74 }, axe: { full: .96 }, spear: { full: .58 }, unarmed: { full: .42 } } },
      clamp: Core.clamp,
      tuneNum(key, def) { const v = t[key]; return typeof v === 'number' && isFinite(v) ? v : def; },
      tuneAuto(key, def) { return def; },
      mixHex(a, b, k) { return a; },
      reducedMotion() { return !!calm; }
    };
    vm.createContext(ctx);
    vm.runInContext(src + '\nglobalThis.__stateFor = chargeStateFor;', ctx);
    return ctx.__stateFor;
  }
  const player = {
    charging: true, dead: false, chargeT: .96, chargeReadyT: .016,
    chargeReadyFlashAt: 10, weapon: { id: 'axe' }
  };
  const cs = stateFor({});
  const atReady = cs(player, 10);
  assert.equal(atReady.readyFlash, 1, 'full pulse at the ready moment');
  assert.equal(atReady.weaponCol, '#ff7a33');
  assert.equal(atReady.pal.col, '#ff7a33', 'pulse uses the existing axe weapon colour');
  assert.ok(Math.abs(cs(player, 10.11).readyFlash - .25) < 1e-12, 'fades fast');
  assert.equal(cs(player, 10.22).readyFlash, 0, 'default 220 ms pulse ends');
  assert.equal(cs(player, 9.99).readyFlash, 0, 'no pulse before the ready moment');
  assert.equal(cs(player, 10).warn, false, 'ready pulse does not start the final-2s warning early');
  assert.equal(cs(player, 10).flash, false);
  assert.equal(cs(Object.assign({}, player, { charging: false }), 10), null);
  assert.equal(cs(Object.assign({}, player, { dead: true }), 10), null);
  assert.equal(cs(Object.assign({}, player, { chargeT: .3, chargeReadyT: 0 }), 10).readyFlash, 0, 'no pulse while still charging');

  // Reduced motion turns the ready pulse off while keeping the ready state and warning shape.
  const calm = stateFor({}, true);
  assert.equal(calm(player, 10).readyFlash, 0, 'no ready pulse under reduced motion');
  assert.equal(calm(player, 10.05).readyFlash, 0);
  assert.equal(calm(player, 10).ready, true, 'ready state still reports true');

  // charge.readyFlash 0 turns the sprite pulse off completely.
  const off = stateFor({ 'charge.readyFlash': 0 });
  assert.equal(off(player, 10).readyFlash, 0);
  assert.equal(off(player, 10.01).readyFlash, 0);
  assert.equal(off(player, 10.11).readyFlash, 0);

  // Strength scales the same short envelope.
  const strong = stateFor({ 'charge.readyFlash': 2 });
  assert.equal(strong(player, 10).readyFlash, 2);
  assert.ok(Math.abs(strong(player, 10.11).readyFlash - .5) < 1e-12);
  assert.equal(strong(player, 10.22).readyFlash, 0);

  // charge.readyFlashMs sets the length: shorter ends sooner, longer lasts longer.
  const short = stateFor({ 'charge.readyFlashMs': 150 });
  assert.ok(short(player, 10.1).readyFlash > 0);
  assert.equal(short(player, 10.15).readyFlash, 0);
  const long = stateFor({ 'charge.readyFlashMs': 400 });
  assert.ok(Math.abs(long(player, 10.3).readyFlash - .0625) < 1e-12);
  assert.equal(long(player, 10.4).readyFlash, 0);

  // Every class uses its own existing weapon colour, and all four pulse the same way.
  const expected = { sword: '#cfe4f7', axe: '#ff7a33', spear: '#ffd76a', unarmed: '#ff6a5a' };
  const full = { sword: .74, axe: .96, spear: .58, unarmed: .42 };
  for (const wid of Object.keys(expected)) {
    const p = { charging: true, dead: false, chargeT: full[wid], chargeReadyT: .016, chargeReadyFlashAt: 10, weapon: { id: wid } };
    const s = cs(p, 10);
    assert.equal(s.readyFlash, 1, wid + ' pulses at ready');
    assert.equal(s.weaponCol, expected[wid], wid + ' uses its existing weapon colour');
    assert.equal(s.pal.col, expected[wid], wid + ' sprite tint is the weapon colour');
  }

  // The sprite renderer draws the pulse as extra sprite tint/rim on the same frame only.
  assert.match(spritesSrc, /var rf = Math\.max\(0, chg\.readyFlash \|\| 0\);/);
  assert.match(spritesSrc, /if \(rf > 0\) \{/);
  const at = spritesSrc.indexOf('var rf = Math.max(0, chg.readyFlash || 0);');
  const block = spritesSrc.slice(at, spritesSrc.indexOf('c.restore();', at));
  assert.match(block, /rfRim = chargeRimFrame\(id, frameImg, f, col, rfPx\)/);
  assert.match(block, /rfCol = chargeTintFrame\(id, frameImg, f, hot\)/);
  assert.match(block, /rfWarm = chargeTintFrame\(id, frameImg, f, col\)/);
  assert.equal(/\.scale\(|\.rotate\(|\.translate\(|arc\(|ellipse\(|createRadialGradient/.test(block), false, 'no pose change, ground circle or big orb');
});
