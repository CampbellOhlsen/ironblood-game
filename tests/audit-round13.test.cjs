'use strict';

// Audit round 13: paused/ended host frames must not bank simulation time, and
// the touch joystick must ignore pointers that do not own the drag.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');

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

function loadSimulation() {
  const calls = { updates: [], syncs: 0 };
  const ctx = {
    STEP: 1 / 60,
    game: { state: 'playing' },
    calls,
    updateGame(dt) { calls.updates.push(dt); },
    syncHud() { calls.syncs++; }
  };
  vm.createContext(ctx);
  vm.runInContext('let acc = 0;\n' + functionSource('hostFrameSimulation') +
    '\nglobalThis.__acc = () => acc;', ctx);
  return ctx;
}

test('audit round 13: paused, menu, upgrade and ended frames drop banked host simulation time', () => {
  const ctx = loadSimulation();
  ctx.hostFrameSimulation(0.02);
  assert.equal(ctx.calls.updates.length, 1, 'a playing frame runs one fixed step');
  assert.ok(Math.abs(ctx.__acc() - 0.02 + 1 / 60) < 1e-12, 'playing frame keeps the remainder');

  for (const state of ['paused', 'menu', 'upgrade', 'ended']) {
    ctx.game.state = state;
    ctx.hostFrameSimulation(5);
    assert.equal(ctx.calls.updates.length, 1, state + ' does not simulate');
    assert.equal(ctx.__acc(), 0, state + ' clears the accumulator');
  }
  assert.equal(ctx.calls.syncs, 3, 'playing, paused and ended frames sync the HUD');

  // Long pause or menu time must not become five catch-up steps on resume.
  ctx.game.state = 'playing';
  ctx.hostFrameSimulation(0.02);
  assert.equal(ctx.calls.updates.length, 2, 'resume runs one step, not five');
  assert.deepEqual(ctx.calls.updates, [1 / 60, 1 / 60]);
});

test('audit round 13: a playing frame still caps catch-up at five steps and clears excess time', () => {
  const ctx = loadSimulation();
  ctx.hostFrameSimulation(1);
  assert.equal(ctx.calls.updates.length, 5, 'five-step cap holds');
  assert.equal(ctx.__acc(), 0, 'excess time is dropped after the cap');
  ctx.hostFrameSimulation(0.05);
  assert.equal(ctx.calls.updates.length, 8, 'three more steps run at 60 Hz');
});

function loadJoystick() {
  const input = { touchMoveX: 0, touchMoveY: 0 };
  const joyState = {
    id: null, baseX: 0, baseY: 0, r: 48,
    zone: {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }),
      setPointerCapture() {}
    },
    knob: { style: { transform: '' } }
  };
  const ctx = { input, joyState };
  vm.createContext(ctx);
  vm.runInContext(['joyMove', 'joyStart', 'joyEnd'].map(functionSource).join('\n'), ctx);
  return ctx;
}

test('audit round 13: touch joystick ignores non-owner pointer moves and second pointer downs', () => {
  const ctx = loadJoystick();
  const ev = (id, x, y) => ({ pointerId: id, clientX: x, clientY: y, preventDefault() {} });

  // Idle joystick: a stray move must not move the knob or set input.
  ctx.joyMove(ev(3, 190, 100));
  assert.equal(ctx.input.touchMoveX, 0);
  assert.equal(ctx.input.touchMoveY, 0);
  assert.equal(ctx.joyState.knob.style.transform, '');

  ctx.joyStart(ev(1, 160, 100));
  assert.equal(ctx.joyState.id, 1);
  const x = ctx.input.touchMoveX, t = ctx.joyState.knob.style.transform;
  // Second finger down is ignored, and its moves cannot steer the drag.
  ctx.joyStart(ev(2, 20, 20));
  assert.equal(ctx.joyState.id, 1, 'first pointer keeps ownership');
  ctx.joyMove(ev(2, 0, 100));
  assert.equal(ctx.input.touchMoveX, x, 'non-owner move leaves input unchanged');
  assert.equal(ctx.joyState.knob.style.transform, t, 'non-owner move leaves knob unchanged');

  // The owner still steers; after release, stray moves are ignored.
  ctx.joyMove(ev(1, 100, 100));
  assert.equal(ctx.input.touchMoveX, 0);
  ctx.joyMove(ev(1, 190, 100));
  assert.equal(ctx.input.touchMoveX, 1, 'owner move still steers');
  ctx.joyEnd(ev(1, 190, 100));
  assert.equal(ctx.joyState.id, null);
  ctx.joyMove(ev(1, 190, 100));
  assert.equal(ctx.input.touchMoveX, 0, 'move after release is ignored');
  assert.equal(ctx.joyState.knob.style.transform, 'translate(0px, 0px)');
});
