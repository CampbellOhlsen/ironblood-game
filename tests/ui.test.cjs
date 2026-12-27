/* Static checks for the pause-screen class lock and the sound-gated volume panel.
   Run: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('pause screen has no class picker and the game has no pause class switch', () => {
  const html = read('index.html');
  assert.equal(/pauseClassCards|pauseClassPick|pause-class-pick/.test(html), false);
  const game = read('js/game.js');
  assert.equal(/pauseClassCards|pauseClassPick|setRunClass/.test(game), false);
  const css = read('style.css');
  assert.equal(/pause-class-pick/.test(css), false);
  // the title screen picker stays
  assert.match(html, /id="classCards"/);
});

test('co-op host ignores guest class changes outside the lobby', () => {
  const game = read('js/game.js');
  const m = game.match(/function hostHandleClass\(conn, p, data\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(m, 'guest class handler found');
  assert.match(m[1], /game\.state !== 'lobby'/);
});

test('volume panel visibility uses the sound-gated rule', () => {
  const audio = read('js/audio.js');
  assert.match(audio, /IB\.Core\.volumePanelKey\(state, muted, menuOpen, pauseOpen\)/);
  const html = read('index.html');
  assert.match(html, /id="volPanel"/);
  assert.match(html, /id="musicVol"/);
  assert.match(html, /id="sfxVol"/);
  assert.match(html, /id="audioToggle"/);
});
