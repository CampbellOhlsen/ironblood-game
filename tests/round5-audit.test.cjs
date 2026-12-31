'use strict';

// Round 5 audit:
// - mobile touch controls stay visible after wave boon picks and when the boss arrives
// - the BLOOD / SOUND toggle band no longer overlaps the menu panel content (room key field)
// - the Worker score cap follows the real game balance constants (see tests/presence.test.cjs
//   for the Worker rejection and per-account tests)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const workerSrc = fs.readFileSync(path.join(root, 'presence/worker.js'), 'utf8');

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
    else if (c === '}') { depth--; if (depth === 0) return game.slice(start, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

function load(names, extra) {
  const ctx = Object.assign({ console, Core }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  return ctx;
}

test('stage waves and the boss fight both bring the touch controls back after a boon pick', () => {
  const waveTouch = [];
  const g = { roundIndex: 2, stageClearT: 3, stageActive: false, banner: { type: 'old' }, bannerQueue: [{}, {}] };
  const wave = load(['beginStageWave'], {
    game: g, net: { mode: 'solo' }, hudCache: {},
    spawnStageEnemies() {}, syncHud() {}, setTouchVisible(on) { waveTouch.push(on); }
  });
  wave.beginStageWave(1);
  assert.deepEqual(waveTouch, [true], 'wave after a boon pick shows touch controls');

  const bossTouch = [];
  const g2 = { stageActive: true, stageClearT: 2, arena: 0, combo: 4, comboTimer: 1, allDownT: 0, pickupT: 0 };
  const bossCtx = load(['beginBossFight'], {
    game: g2, players: [{ x: 0, y: 0 }], boss: null, enemies: [1], pickups: [1], telegraphs: [1], projectiles: [1], rings: [1],
    makeBoss() { return { key: 'skarn', name: 'SKARN', sub: 'x', color: '#fff', boonScale: { hpMul: 2 }, introT: 0 }; },
    clampObjToArena() {}, bossArenaMargin() { return 10; }, Sound: { sfx() {} }, fx() {},
    bossArenaCardFor() { return null; }, bossIntroCardFor() { return { dur: 1 }; },
    ARENAS: [{ name: 'A', sub: 's', accent: '#fff' }], rand: () => 1,
    boardEnsure() {}, hasBoonScale() { return true; }, boonScalePct() { return { hp: 10 }; }, boonScaleFor() { return { hpMul: 2 }; },
    hudCache: {}, syncHud() {}, net: { mode: 'solo' }, setTouchVisible(on) { bossTouch.push(on); }
  });
  bossCtx.beginBossFight(2);
  assert.deepEqual(bossTouch, [true], 'boss phase 1 shows touch controls after the last wave pick');
  assert.equal(bossCtx.boss.key, 'skarn');
  assert.equal(g2.stageActive, false);

  assert.match(functionSource('beginStageWave'), /setTouchVisible\(true\);/);
  assert.match(functionSource('beginBossFight'), /setTouchVisible\(true\);/);
});

test('menu home fits its panel above the SOUND and BLOOD toggle band', () => {
  const home = /#menu:not\(\.menu-mode-on\) \.menu-home,\n#menu\.discord-locked-state:not\(\.menu-mode-on\) \.menu-home \{([^}]*)\}/.exec(css);
  assert.ok(home, 'menu home rule exists');
  assert.match(home[1], /height: auto;/);
  assert.match(home[1], /overflow: visible;/);
  assert.match(home[1], /padding: 0;/);
  const phone = /@media \(max-width: 980px\), \(max-height: 470px\) \{[\s\S]*?#menu:not\(\.menu-mode-on\) \.menu-home,[\s\S]*?\{([^}]*)\}/.exec(css);
  assert.ok(phone, 'phone menu home rule exists');
  assert.match(phone[1], /height: auto;/);
  assert.match(phone[1], /overflow: visible;/);
  assert.doesNotMatch(css, /#menu \.menu-home \{ padding-bottom: 42px;/, 'old phone bottom padding is gone');
  // The toggle band itself keeps the pixel menu positions below the menu panel.
  assert.match(css, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.audio-toggle \{[^}]*bottom: calc\(var\(--s\) \* 5\.3\);/);
  assert.match(css, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.blood-toggle \{\s*left: calc\(100% - var\(--s\) \* 28\.9\);\s*right: auto;\s*\}/);
  assert.match(css, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.blood-toggle \{ left: calc\(100% - 220px\); \}/);
  // Room-code joining lives on the multiplayer screen now; main menu keeps no join field.
  const menuHtml = html.slice(html.indexOf('id="menu"'), html.indexOf('id="multiplayer"'));
  const multiHtml = html.slice(html.indexOf('id="multiplayer"'), html.indexOf('id="joinPick"'));
  assert.equal(menuHtml.includes('id="joinCode"'), false, 'main menu has no room code field');
  assert.match(multiHtml, /<input id="modeJoinCode"[^>]*aria-label="Room code">/);
  assert.match(multiHtml, /id="modeJoinBtn"/);
  assert.match(html, /id="audioToggle"/);
  assert.match(html, /id="bloodToggle"/);
});

test('the Worker cap mirrors the live game balance tables', async () => {
  const { pathToFileURL } = require('node:url');
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-r5-'));
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, workerSrc);
  const T = (await import(pathToFileURL(file).href)).__test;
  try {
    assert.equal(Core.STAGE_WAVES, 3);
    assert.equal(T.runScoreCap(1, 1, 0, 'normal'), 147421620);
    assert.equal(T.runScoreCap(1, 1, 5, 'normal'), 371711613);
    assert.equal(T.runScoreCap(1, 1, 9, 'normal'), 386505265);
    assert.equal(T.runScoreCap(1, 1, 10, 'normal'), 387320638);
    assert.equal(T.runScoreCap(1, 1, 9, 'easy'), 302764701);
    assert.equal(T.runScoreCap(1, 1, 9, 'hard'), 492782970);
    assert.equal(T.runScoreCap(1, 4, 10, 'normal'), 966977394);
    assert.equal(T.runScoreCap(2, 1, 10, 'normal'), 1000000000);
    assert.equal(T.runScoreCap(14, 1, 10, 'normal'), 1000000000);
    // The real soak runs stay below the cap for their fields.
    const soak = [[1, 9, 2768720], [2, 8, 5399786], [5, 6, 13764776], [14, 10, 171771892], [17, 7, 139009870]];
    for (const [cycle, bosses, score] of soak) assert.ok(score < T.runScoreCap(cycle, 1, bosses, 'normal'), 'soak c' + cycle + ' k' + bosses);
    // The cap uses the game's own boon / synergy power values.
    const synergyPower = Core.BOON_SYNERGIES.reduce((sum, s) => sum + s.power, 0);
    assert.ok(synergyPower > 3 && synergyPower < 3.5);
    assert.ok(T.BOON_POWER_LIMIT[T.BOON_POWER_LIMIT.length - 1] > 130 && T.BOON_POWER_LIMIT[T.BOON_POWER_LIMIT.length - 1] < 140);
    assert.ok(T.maxBoonPower(12) >= 3 && T.maxBoonPower(12) < 4.5);
    assert.ok(T.maxBoonPower(39) > T.maxBoonPower(30) && T.maxBoonPower(39) < T.maxBoonPower(60));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
