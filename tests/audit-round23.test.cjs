'use strict';

// Audit round 23: long-run HUD fit and full-run checks.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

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

test('audit round 23: gold-upgraded Vigor never leaves a fractional max health for the HUD or damage math', () => {
  const start = game.indexOf('const WEAPONS = {');
  const end = game.indexOf('const sameIdList');
  assert.ok(start > 0 && end > start, 'boon block found');
  const ctx = { FIGHTER_SCALE: 0.85, console, Math, Core, window: {}, escapeHtml: Core.escapeHtml };
  vm.createContext(ctx);
  vm.runInContext(game.slice(start, end) + '\nglobalThis.__statsFor = statsFor;', ctx);
  const upgraded = ctx.__statsFor(['vigor'], null, ['vigor', 'fury', 'fury', 'fury', 'fury', 'fury', 'fury', 'fury']);
  assert.ok(Number.isInteger(upgraded.hp), 'stats hp is an integer, got ' + upgraded.hp);
  assert.ok(Number.isInteger(100 + upgraded.hp), 'max health is an integer');
  const raw = 30 + 60 * Math.pow(1.16, 7);
  assert.equal(upgraded.hp, Math.round(raw), 'rounding keeps the upgraded total');
  assert.match(game, /st\.hp = Math\.round\(st\.hp\);/);
});

test('audit round 23: the HUD BEST number shrinks with its length so the meta row never clips the difficulty chip', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(functionSource('scoreFitScale'), ctx);
  const long = ctx.scoreFitScale('1,000,000,000');
  assert.ok(long > 0 && long < 1, '13-character best score scales down');
  assert.ok(Math.abs(long - 7.5 / 13) < 1e-9);
  assert.equal(ctx.scoreFitScale('0'), 1, 'short values keep full size');
  assert.equal(ctx.scoreFitScale('123,456'), 1, 'seven characters fit at full size');
  assert.ok(ctx.scoreFitScale('1,234,567') < 1, 'nine characters and longer scale down');
  assert.match(game, /bestNumEl\.style\.setProperty\('--best-scale', String\(scoreFitScale\(btxt\)\)\)/);
  assert.match(css, /\.hud-score-plate \.best-row \.best-val \{[^}]*font-size: calc\(var\(--u\) \* 16 \* var\(--best-scale, 1\)\)/);
  assert.match(css, /\.hud-score-plate \.best-row \.best-val \{\s*font-size: calc\(13px \* var\(--best-scale, 1\)\);/);
  assert.match(css, /\.hud-score-plate \.score-num \{\s*font-size: 31px;[^}]*font-size: calc\(31px \* var\(--score-scale, 1\)\);/);
  assert.match(css, /\.hud-score-plate \.score-num \{[^}]*font-size: calc\(var\(--u\) \* 40 \* var\(--score-scale, 1\)\);/);
});
