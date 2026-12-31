'use strict';

// FEATURE TURN checks: menu order, first-run controls, boss replay, wave
// respawns, wave boon choices, boss boon upgrades and all twelve synergies.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const Core = require('../js/core.js');

function functionSource(name, src) {
  const text = src || game;
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(text);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = text.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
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
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function load(names, extra) {
  const ctx = Object.assign({ console, Math }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

function fakeEl(startHidden) {
  const classes = new Set(startHidden ? ['hidden'] : []);
  const el = {
    classes, attrs: {}, textContent: '', innerHTML: '', focused: false, hidden: startHidden,
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); },
      toggle(c, on) {
        if (on === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); }
        else if (on) classes.add(c); else classes.delete(c);
      }
    },
    setAttribute(k, v) { el.attrs[k] = v; },
    getAttribute(k) { return el.attrs[k] || null; }
  };
  return el;
}

function near(a, b) { assert.ok(Math.abs(a - b) < 1e-9, `${a} should equal ${b}`); }

let boonCtx = null;
function boons() {
  if (boonCtx) return boonCtx;
  const start = game.indexOf('const WEAPONS = {');
  const end = game.indexOf('const sameIdList');
  assert.ok(start > 0 && end > start, 'boon block found');
  const code = game.slice(start, end) + `
    globalThis.__api = { WEAPONS, UPGRADES, UPGRADE_BY_ID, UPGRADE_IDS, BOON_UPGRADES, UPGRADE_CHOICE_IDS,
      isBoonUpgradeChoice, boonUpgradeDef, boonExtraPowerFor, statsFor, applyUpgrade, applyBoonUpgrade,
      boonName, boonDesc };`;
  boonCtx = { console, Math, Core, window: {}, escapeHtml: Core.escapeHtml };
  vm.createContext(boonCtx);
  vm.runInContext(code, boonCtx);
  boonCtx.api = vm.runInContext('globalThis.__api', boonCtx);
  return boonCtx;
}

function addGameFunctions(ctx, names) {
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
}

const SYNERGY_SPECS = [
  ['grindstoneFury', 'GRINDSTONE FURY', { whetstone: 2, fury: 2 }],
  ['redFrenzy', 'RED FRENZY', { thirst: 2, fury: 2 }],
  ['shieldWall', 'SHIELD WALL', { parry: 4 }],
  ['kingsbane', 'KINGSBANE', { ruin: 2, bane: 2 }],
  ['whirlwind', 'WHIRLWIND', { sweep: 6 }],
  ['giantFeller', 'GIANT FELLER', { stagger: 4 }],
  ['windrider', 'WINDRIDER', { boots: 2, wind: 2 }],
  ['riposteMaster', 'RIPOSTE MASTER', { counter: 4 }],
  ['skewer', 'SKEWER', { pierce: 3, reach: 3 }],
  ['jarlsBulwark', "JARL'S BULWARK", { vigor: 3, hide: 3 }],
  ['doomgrinder', 'DOOMGRINDER', { whetstone: 2, fury: 2, ruin: 2 }],
  ['lastStand', 'LAST STAND', { vigor: 2, hide: 2, thirst: 2 }]
];

function boonList(counts) {
  const out = [];
  for (const id of Object.keys(counts)) for (let i = 0; i < counts[id]; i++) out.push(id);
  return out;
}

/* ---------------- menu order ---------------- */

test('menu asks for mode first, then class and difficulty for solo and multiplayer', () => {
  const modePos = html.indexOf('id="modePick"');
  const setupPos = html.indexOf('id="menuSetup"');
  const classPos = html.indexOf('id="classPick"');
  const diffPos = html.indexOf('id="diffPick"');
  assert.ok(modePos > 0 && setupPos > modePos && classPos > setupPos && diffPos > classPos, 'mode, class, difficulty order');
  assert.match(html, /class="menu-setup hidden" id="menuSetup"/, 'class and difficulty start hidden');
  assert.match(html, /id="soloModeBtn"[^>]*data-menu-mode="solo"/);
  assert.match(html, /id="multiModeBtn"[^>]*data-menu-mode="multiplayer"/);

  const save = { highestBoss: 3 };
  const els = {
    menuSetupEl: fakeEl(true), soloModeBtn: fakeEl(), multiModeBtn: fakeEl(), startBtn: fakeEl(),
    multiplayerBtn: fakeEl(true), replayBoxEl: fakeEl(true), menuModeHintEl: fakeEl(), pressHintEl: fakeEl(),
    menuEl: fakeEl(), menuSetupKickerEl: fakeEl(), menuSetupTitleEl: fakeEl(), startBtnLabel: fakeEl(),
    save, game: { state: 'menu' }, BOSS_COUNT: 10, setMenuStatus() {}
  };
  const ctx = { console, Math };
  vm.createContext(ctx);
  vm.runInContext('var menuMode = "";\n' + [
    'setModeBtn', 'menuModeHintText', 'menuPressHintText', 'replayBoxVisible', 'menuSetupCopy', 'applyMenuSetupCopy',
    'applyMenuModeClass', 'syncMenuModeUi', 'onMenuModeClick'
  ].map(n => functionSource(n)).join('\n'), ctx);
  Object.assign(ctx, els);
  // The declarations read the element bindings from the shared context.
  vm.runInContext('syncMenuModeUi();', ctx);
  assert.equal(els.menuSetupEl.classList.contains('hidden'), true, 'setup hidden before a mode is picked');
  assert.equal(els.startBtn.classList.contains('hidden'), true);
  assert.equal(els.multiplayerBtn.classList.contains('hidden'), true);
  assert.equal(els.replayBoxEl.classList.contains('hidden'), true);
  assert.match(els.menuModeHintEl.textContent, /Choose SOLO SAGA or MULTIPLAYER first/);

  ctx.onMenuModeClick({ target: { closest: () => ({ getAttribute: () => 'solo' }) } });
  assert.equal(els.menuSetupEl.classList.contains('hidden'), false, 'class and difficulty appear after solo');
  assert.equal(els.startBtn.classList.contains('hidden'), false);
  assert.equal(els.multiplayerBtn.classList.contains('hidden'), false, 'MULTIPLAYER sits beside BEGIN in solo setup');
  assert.equal(els.replayBoxEl.classList.contains('hidden'), false, 'replay box under solo only');
  assert.equal(els.soloModeBtn.classList.contains('on'), true);
  assert.match(els.menuModeHintEl.textContent, /Press BEGIN THE SAGA/);

  ctx.onMenuModeClick({ target: { closest: () => ({ getAttribute: () => 'multiplayer' }) } });
  assert.equal(els.menuSetupEl.classList.contains('hidden'), false, 'class and difficulty appear after multiplayer');
  assert.equal(els.multiplayerBtn.classList.contains('hidden'), false);
  assert.equal(els.startBtn.classList.contains('hidden'), true);
  assert.equal(els.replayBoxEl.classList.contains('hidden'), true, 'no boss replay in multiplayer');
  assert.equal(els.multiModeBtn.classList.contains('on'), true);
  assert.match(els.menuModeHintEl.textContent, /Press MULTIPLAYER/);
});

/* ---------------- first-run controls ---------------- */

test('first run shows the controls guide once with keys and touch buttons', () => {
  const modal = html.slice(html.indexOf('id="controlsIntro"'), html.indexOf('id="multiplayer"'));
  for (const label of ['MOVE', 'ATTACK', 'CHARGED ATTACK', 'BLOCK', 'DASH']) {
    assert.ok(modal.includes('<b>' + label + '</b>'), 'controls lists ' + label);
  }
  for (const key of ['W A S D'.replace(/ /g, '</kbd><kbd>'), 'LMB', 'RMB', 'SPACE', 'SHIFT', 'JOYSTICK', 'STRIKE', 'BLOCK', 'DASH']) {
    assert.ok(modal.includes(key), 'controls mentions ' + key);
  }
  assert.match(modal, /KEYBOARD &amp; MOUSE/);
  assert.match(modal, /TOUCH BUTTONS/);
  assert.match(html, /id="controlsIntro"[^>]*class="controls-intro hidden"|class="controls-intro hidden" id="controlsIntro"/);

  const intro = fakeEl(true);
  const btn = fakeEl();
  let writes = 0;
  const save = { controlsShown: false };
  const ctx = load(['controlsIntroOpen', 'markControlsSeen', 'hideControlsIntro', 'showControlsIntroIfNeeded'], {
    controlsIntroEl: intro, controlsDismissBtn: btn, save, writeSave() { writes++; }
  });
  assert.equal(ctx.showControlsIntroIfNeeded(), true, 'shown on a fresh save');
  assert.equal(intro.classList.contains('hidden'), false);
  assert.equal(ctx.controlsIntroOpen(), true);
  ctx.onControlsDismissClick = undefined;
  ctx.hideControlsIntro(true);
  assert.equal(intro.classList.contains('hidden'), true);
  assert.equal(save.controlsShown, true);
  assert.equal(writes, 1, 'dismiss saves that the guide was shown');
  assert.equal(ctx.showControlsIntroIfNeeded(), false, 'not shown again');
  assert.equal(writes, 1);
  ctx.markControlsSeen();
  assert.equal(writes, 1, 'marking seen twice does not rewrite the save');

  // First fight also marks the guide seen and closes it.
  assert.match(game, /markControlsSeen\(\); hideControlsIntro\(false\);/);
  assert.match(game, /if \(controlsIntroOpen\(\)\) \{ e\.preventDefault\(\); hideControlsIntro\(true\); return; \}/);
  assert.match(game, /function boot\(\)[\s\S]*?showControlsIntroIfNeeded\(\)/);
  assert.match(game, /function showMenu\(\)[\s\S]*?showControlsIntroIfNeeded\(\)/);
  const opts = { upgradeIds: ['whetstone', 'counter'], classIds: ['bjorn'], difficultyIds: ['normal'], bossCount: 10 };
  const oldSave = Core.parseSave('{}', opts);
  assert.equal('controlsShown' in oldSave, false, 'old save shape stays compatible');
  assert.equal('boonUpgrades' in oldSave, false);
  const out = {};
  const apply = load(['applyParsedSave'], {});
  apply.applyParsedSave(out, oldSave);
  assert.equal(out.controlsShown, true, 'old saves do not replay the first-run guide');
  assert.equal(out.boonUpgrades.length, 0);
  const fresh = Core.parseSave(JSON.stringify({ version: 4, upgrades: ['whetstone'], boonUpgrades: ['whetstone'], controlsShown: false }), opts);
  assert.equal(fresh.controlsShown, false);
  assert.deepEqual(fresh.boonUpgrades, ['counter'], 'old Bjorn whetstone upgrade maps to counter');
  const out2 = {};
  apply.applyParsedSave(out2, fresh);
  assert.equal(out2.controlsShown, false);
  assert.deepEqual(out2.boonUpgrades, ['counter']);
  assert.match(game, /controlsShown: false, boonUpgrades: \[\]/);
});

/* ---------------- boss replay ---------------- */

test('boss replay is its own solo option, lists only beaten bosses and changes no save or leaderboard', () => {
  const box = html.slice(html.indexOf('id="replayBox"'), html.indexOf('id="replayBox"') + 900);
  assert.match(box, /REPLAY A DEFEATED BOSS/);
  assert.match(box, /SEPARATE FROM THE SOLO SAGA/);
  assert.match(box, /NO SAVE CHANGES · NO LEADERBOARD ENTRY/);
  assert.match(html, /class="replay-box hidden" id="replayBox"/);

  const BOSSES = [{ name: 'THE SKARN' }, { name: 'THE SYLDR' }, { name: 'THE VARGR' }, { name: 'THE FJORL' }];
  const row = fakeEl(true), chips = fakeEl();
  const ctx = load(['updatePracticeChips'], {
    BOSSES, BOSS_COUNT: 4, save: { highestBoss: 2 }, practiceRowEl: row, practiceChipsEl: chips, escapeHtml: Core.escapeHtml
  });
  ctx.updatePracticeChips();
  assert.equal(row.classList.contains('hidden'), false);
  const buttons = chips.innerHTML.match(/data-practice="(\d+)"/g) || [];
  assert.deepEqual(buttons, ['data-practice="0"', 'data-practice="1"'], 'only the two beaten bosses are listed');
  assert.ok(!chips.innerHTML.includes('VARGR'));
  assert.ok(!chips.innerHTML.includes('data-practice="2"'));
  assert.match(chips.innerHTML, /title="Replay: THE SKARN"/);
  ctx.save.highestBoss = 0;
  ctx.updatePracticeChips();
  assert.equal(row.classList.contains('hidden'), true, 'empty replay row is hidden');
  assert.equal(chips.innerHTML, '');

  assert.match(game, /function resolvePracticeIndex\(coopHost, practiceIndex, beaten\) \{[\s\S]*?practiceIndex < beaten/);
  assert.match(game, /function saveSoloKeptPick\(keptPick\) \{[\s\S]*?game\.practice != null/);
  assert.match(game, /function saveSoloWavePick\(keptPick\) \{[\s\S]*?game\.practice != null/);

  const recordCalls = [];
  const save = { upgrades: ['old'], boonUpgrades: [], highestBoss: 2, class: 'bjorn' };
  let writes = 0;
  const ctx2 = load(['pushSavedUpgrade', 'localPickerFor', 'saveSoloBossUpgrade', 'saveSoloKeptPick', 'saveSoloWavePick', 'recordEndRun', 'recordEndRunForInfo', 'endScreenCanPost'], {
    Core,
    game: { practice: 0, roundIndex: 2, cycle: 1, difficulty: 'normal' },
    net: { mode: 'solo' }, save, BOSS_COUNT: 10, UPGRADE_BY_ID: { whetstone: {}, fury: {} },
    remapUpgradeChoiceFor: (p, id) => id,
    writeSave() { writes++; },
    getLocalPlayer: () => ({ classId: 'bjorn', name: 'BJORN' }),
    recordEndRunName: () => 'BJORN', recordEndRunClass: () => 'bjorn',
    difficultyFor: () => ({ id: 'normal' }), cleanParty: p => p || [],
    recordRun: r => { recordCalls.push(r); return { id: 'run-1' }; }
  });
  ctx2.saveSoloKeptPick('up:whetstone');
  ctx2.saveSoloWavePick('whetstone');
  assert.equal(writes, 0, 'practice picks write nothing');
  assert.deepEqual(save.upgrades, ['old']);
  assert.deepEqual(save.boonUpgrades, []);
  assert.equal(save.highestBoss, 2);
  const info = { practice: true, victory: true, score: 100, kills: 1, party: [] };
  assert.equal(ctx2.recordEndRun(info, 1), null, 'practice runs are not recorded');
  assert.equal(ctx2.recordEndRunForInfo(info, 1, true), null);
  assert.equal(recordCalls.length, 0);
  assert.equal(ctx2.endScreenCanPost(info, 'solo'), false, 'practice offers no leaderboard post');
  assert.match(game, /const run = \(practice \|\| net\.mode === 'guest'\) \? null : recordEndRun\(info, runCycle\);/);
  assert.match(game, /if \(!victory && !practice && net\.mode !== 'guest'\) resetSagaProgress\(\);/);
  assert.match(game, /if \(victory && run\) openLeaderboard\(run\.id, 'victory'\);\s*else showEndScreen\(info, net\.mode === 'guest'\);/);
  // Non-practice picks still save normally.
  ctx2.game.practice = null;
  ctx2.saveSoloWavePick('whetstone');
  ctx2.saveSoloKeptPick('up:whetstone');
  assert.deepEqual(save.upgrades, ['old', 'whetstone']);
  assert.deepEqual(save.boonUpgrades, ['whetstone']);
  assert.equal(save.highestBoss, 3);
  assert.equal(writes, 2);
});

/* ---------------- wave spawns and wave boon choice ---------------- */

test('enemy waves carry extra respawns with a cap and safe placement', () => {
  const spec0 = Core.stageWaveSpec(1, 1, 0);
  const spec1 = Core.stageWaveSpec(1, 1, 1);
  const spec2 = Core.stageWaveSpec(1, 1, 2);
  const r0 = Core.stageWaveRespawns(1, 1, 0);
  const r1 = Core.stageWaveRespawns(1, 1, 1);
  const r2 = Core.stageWaveRespawns(1, 1, 2);
  assert.equal(Core.STAGE_WAVES, 3);
  assert.ok(r0 >= 7 && r1 > r0, 'several replacements per wave, hard wave has more');
  assert.ok(r2 >= r1 && r2 > r0, 'final wave keeps at least as many replacements');
  assert.ok(spec0.total > spec0.count, 'wave total is larger than its opening group');
  assert.ok(spec1.total > spec0.total);
  assert.ok(spec2.total > spec0.total, 'third wave adds another capped group and respawns');
  for (let cycle = 1; cycle <= 8; cycle++) {
    for (let party = 1; party <= 4; party++) {
      for (let wave = 0; wave <= 2; wave++) {
        const n = Core.stageWaveRespawns(cycle, party, wave);
        assert.ok(n >= 7 && n <= 12, 'respawns capped at 12');
        const spec = Core.stageWaveSpec(cycle, party, wave);
        assert.ok(spec.count <= 6 && spec.total <= 32, 'wave always ends under a finite cap');
        assert.equal(spec.total, spec.count + n + spec.scheduled);
      }
    }
  }
  assert.equal(Core.stageWaveRespawns(6, 4, 1), 12, 'highest bonuses hit the cap');
  assert.equal(Core.stageWaveRespawns(9, 4, 2), 12, 'final wave respawns hit the same cap');
  let previous = 0;
  for (let wave = 0; wave <= 2; wave++) {
    const count = Core.stageWaveSpec(4, 2, wave).count;
    assert.ok(count >= previous, 'later cycles keep all three waves at or above the previous count');
    previous = count;
  }

  const reject = /WAVE (\d+) CLEAR/;
  assert.ok(!reject.test(html + css + game), 'no legacy wave-clear copy');

  // Replacement uses the shared spawn planner with live enemy blockers.
  const calls = [];
  const enemies = [];
  const g = { cycle: 1, roundIndex: 0, stageWave: 0, stageRespawnsLeft: 2, stageTotal: 3 };
  const ctx = load(['spawnStageReplacement'], {
    Core, game: g, players: [{ x: 100, y: 100 }], enemies, ARENA: { cx: 640, cy: 350 },
    planStageSpawns: (count, ranged, blockers) => {
      calls.push({ count, ranged, blockers });
      return [{ x: 900, y: 300 }];
    },
    createEnemy: (kind, x, y, index, _none, wv) => ({ kind, x, y, index, wv }),
    rand: () => 0.5, addFloating() {}
  });
  enemies.push({ x: 300, y: 400, r: 22 });
  const e = ctx.spawnStageReplacement(0, 0, 'ranged');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].count, 1);
  assert.equal(calls[0].ranged, 1, 'ranged replacements keep their kind for the planner');
  assert.equal(calls[0].blockers.length, 1);
  assert.equal(calls[0].blockers[0].x, 300);
  assert.equal(e.x, 900); assert.equal(e.y, 300); assert.equal(e.kind, 'ranged');
  assert.equal(enemies.length, 2);
  assert.equal(g.stageRespawnsLeft, 1);
  assert.equal(g.stageTotal, 4);
  ctx.spawnStageReplacement(0, 0, 'melee');
  assert.equal(calls[1].ranged, 0);
  assert.equal(g.stageRespawnsLeft, 0);

  // Initial group and respawn budget come from Core wave rules.
  const mk = load(['spawnStageEnemies'], {
    Core, game: { cycle: 1, roundIndex: 0, stageWave: 0, stageTotal: 0, stageKilled: 0, stageRespawnsLeft: 0 },
    players: [{ x: 100, y: 100 }], createEnemy: kind => ({ kind }),
    planStageSpawns: count => Array.from({ length: count }, (_, i) => ({ x: 100 + i, y: 100 })),
    stageEnemySpot: i => mk.stageSpawnPlan[i], rand: () => 0.5
  });
  mk.enemies = [];
  mk.spawnStageEnemies(0, 0);
  assert.equal(mk.enemies.length, spec0.count);
  assert.equal(mk.game.stageTotal, spec0.count);
  assert.equal(mk.game.stageRespawnsLeft, r0);
  assert.equal(mk.game.stageScheduledLeft, spec0.scheduled);
  assert.equal(mk.game.stageSpawnT, spec0.firstSpawn);
  mk.spawnStageEnemies(0, 1);
  assert.equal(mk.enemies.length, spec1.count);
  assert.equal(mk.game.stageRespawnsLeft, r1);
  assert.equal(mk.game.stageScheduledLeft, spec1.scheduled);
  mk.spawnStageEnemies(0, 2);
  assert.equal(mk.enemies.length, spec2.count);
  assert.equal(mk.game.stageTotal, spec2.count);
  assert.equal(mk.game.stageRespawnsLeft, r2);
  assert.equal(mk.game.stageScheduledLeft, spec2.scheduled);

  // Replacement planning avoids every player, stays inside the ellipse and does not overlap blockers.
  const lcg = (() => { let s = 7; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); })();
  const arena = { cx: 640, cy: 350, rx: 460, ry: 230 };
  const players = [{ x: 400, y: 350 }, { x: 800, y: 350 }];
  const obstacles = [{ x: 640, y: 350, r: 60 }];
  const pts = Core.placeStageSpawns({ arena, players, radii: [22], obstacles, minPlayerDist: 150, gap: 24, tries: 48, random: lcg });
  assert.equal(pts.length, 1);
  const pt = pts[0];
  for (const p of players) assert.ok(Math.hypot(pt.x - p.x, pt.y - p.y) > 140, 'spawn away from every player');
  const e2 = ((pt.x - arena.cx) / arena.rx) ** 2 + ((pt.y - arena.cy) / arena.ry) ** 2;
  assert.ok(e2 < 1, 'spawn inside the arena');
  for (const o of obstacles) assert.ok(Math.hypot(pt.x - o.x, pt.y - o.y) > o.r + 22, 'spawn does not overlap blockers');

  // Replacement triggers only during a live wave with budget left.
  const spawns = [];
  const mr = load(['stageRespawnKind', 'stageWaveIdNow', 'maybeRespawnStageFoe'], {
    Core,
    game: { state: 'playing', stageActive: true, stageRespawnsLeft: 2, roundIndex: 1, stageWave: 2 },
    net: { pvp: false }, spawnStageReplacement: (index, wv, kind) => spawns.push([index, wv, kind])
  });
  mr.maybeRespawnStageFoe({ kind: 'ranged' });
  assert.deepEqual(spawns, [[1, 2, 'ranged']]);
  mr.game.stageRespawnsLeft = 0;
  mr.maybeRespawnStageFoe({ kind: 'melee' });
  mr.game.state = 'upgrade'; mr.game.stageActive = true; mr.game.stageRespawnsLeft = 2;
  mr.maybeRespawnStageFoe({ kind: 'melee' });
  mr.game.state = 'playing'; mr.game.stageActive = false;
  mr.maybeRespawnStageFoe({ kind: 'melee' });
  mr.game.stageActive = true; mr.net.pvp = true;
  mr.maybeRespawnStageFoe({ kind: 'melee' });
  mr.net.pvp = false;
  mr.maybeRespawnStageFoe(null);
  assert.equal(spawns.length, 1, 'no replacement after the cap or outside a live wave');
  assert.ok(!/maybeRespawnStageFoe\(e\)/.test(functionSource('killEnemy', game)), 'kills no longer spawn an instant replacement');
});

test('wave clear opens a boon choice and resumes into the next wave or the boss after three waves', () => {
  assert.match(game, /beginWaveUpgradePhase\(\);/);
  assert.match(game, /function beginWaveUpgradePhase\(\) \{\s*game\.upgradeKind = 'wave';\s*beginUpgradePhase\(\);/);
  assert.match(game, /function finishUpgradePhase\(\) \{[\s\S]*?if \(game\.upgradeKind === 'wave'\) \{ finishWaveUpgrade\(keptPick\); return; \}/);

  const markCalls = [], offers = [], hidden = [];
  const ctx = load(['beginWaveUpgradePhase', 'beginUpgradePhase'], {
    Core, net: { mode: 'solo' },
    game: { state: 'playing', stageActive: true, stageClearT: 0.4, stageWave: 0, banner: { type: 'intro' }, upgradeKind: '', roundIndex: 2 },
    players: [{ upgradePick: 'old', upgradeChoices: ['old'] }, { upgradePick: null, upgradeChoices: [] }],
    enemies: [{}, {}], pickups: [{}],
    rollUpgradesFor: () => ['fury', 'wind', 'boots'],
    markBoonOffered: (p, c) => markCalls.push(c.join(',')),
    applyBossUpgradeOffers: p => offers.push(p),
    performance: { now: () => 123 }, resetInput() {}, setTouchVisible() {}, renderUpgradeScreen() {},
    beginUpgradeLock() {}, holdUpgradeLock() {}, tickUpgradeLock() { return false; }, upgradeInputLocked() { return false; }, endUpgradeLock() {},
    upgradeEl: { classList: { remove: c => hidden.push(c) } }, hostSendSnapshot() {}, upgradeRenderKey: ''
  });
  ctx.beginWaveUpgradePhase();
  assert.equal(ctx.game.state, 'upgrade');
  assert.equal(ctx.game.upgradeKind, 'wave');
  assert.equal(ctx.enemies.length, 2, 'wave choice keeps the cleared wave arena and stage alive');
  assert.equal(ctx.game.stageActive, true);
  assert.equal(ctx.game.stageClearT, 0.4);
  assert.equal(ctx.game.upgradeChoices.length, 3);
  assert.equal(markCalls.length, 2);
  assert.equal(offers.length, 0, 'wave cards are normal boons, not boss upgrades');
  assert.equal(hidden.includes('hidden'), true);

  const offers2 = [];
  const ctx2 = load(['beginUpgradePhase'], {
    Core, net: { mode: 'solo' },
    game: { state: 'playing', stageActive: true, stageClearT: 0.4, stageWave: 1, banner: { type: 'intro' }, upgradeKind: '', roundIndex: 2 },
    players: [{ upgradePick: null }, { upgradePick: null }], enemies: [{}, {}], pickups: [{}],
    rollUpgradesFor: () => ['fury', 'wind', 'boots'], markBoonOffered() {},
    applyBossUpgradeOffers: p => offers2.push(p), performance: { now: () => 1 },
    resetInput() {}, setTouchVisible() {}, renderUpgradeScreen() {},
    beginUpgradeLock() {}, holdUpgradeLock() {}, tickUpgradeLock() { return false; }, upgradeInputLocked() { return false; }, endUpgradeLock() {},
    upgradeEl: { classList: { remove() {} } }, hostSendSnapshot() {}, upgradeRenderKey: ''
  });
  ctx2.beginUpgradePhase();
  assert.equal(ctx2.game.upgradeKind, 'boss');
  assert.equal(ctx2.enemies.length, 0, 'boss reward clears the stage');
  assert.equal(ctx2.game.stageActive, false);
  assert.equal(offers2.length, 2, 'boss reward offers upgrades to every player');

  let writes = 0, bossAt = -1;
  const nextWaves = [];
  const upEl = fakeEl();
  const ctx3 = load(['pushSavedUpgrade', 'localPickerFor', 'saveSoloWavePick', 'resumeAfterWaveUpgrade', 'finishWaveUpgrade'], {
    Core, net: { mode: 'solo' },
    game: { state: 'upgrade', upgradeKind: 'wave', stageWave: 0, stageActive: false, roundIndex: 2, practice: null, upgradeChoices: ['a'] },
    save: { upgrades: [], boonUpgrades: [], highestBoss: 2 }, UPGRADE_BY_ID: { vigor: {}, wind: {}, fury: {} },
    remapUpgradeChoiceFor: (p, id) => id, endUpgradeLock() {},
    writeSave() { writes++; }, upgradeEl: upEl,
    beginStageWave(w) { nextWaves.push(w); }, beginBossFight(i) { bossAt = i; }
  });
  ctx3.finishWaveUpgrade('vigor');
  assert.equal(ctx3.game.state, 'playing');
  assert.equal(ctx3.game.stageActive, true);
  assert.deepEqual(nextWaves, [1], 'first pick starts wave 2');
  assert.equal(bossAt, -1);
  assert.deepEqual(ctx3.save.upgrades, ['vigor']);
  assert.equal(ctx3.save.highestBoss, 2, 'wave boons do not advance boss progress');
  assert.equal(ctx3.game.upgradeKind, '');
  assert.equal(upEl.classList.contains('hidden'), true);
  assert.equal(writes, 1);

  ctx3.game.state = 'upgrade'; ctx3.game.upgradeKind = 'wave'; ctx3.game.stageWave = 1;
  ctx3.finishWaveUpgrade('wind');
  assert.equal(ctx3.game.state, 'playing');
  assert.deepEqual(nextWaves, [1, 2], 'second pick starts wave 3');
  assert.equal(bossAt, -1, 'boss stays asleep until wave 3 is cleared');
  assert.deepEqual(ctx3.save.upgrades, ['vigor', 'wind']);

  ctx3.game.state = 'upgrade'; ctx3.game.upgradeKind = 'wave'; ctx3.game.stageWave = 2;
  ctx3.finishWaveUpgrade('fury');
  assert.equal(ctx3.game.state, 'playing');
  assert.equal(bossAt, 2, 'last pick wakes the boss fight');
  assert.deepEqual(nextWaves, [1, 2], 'no fourth wave starts');
  assert.deepEqual(ctx3.save.upgrades, ['vigor', 'wind', 'fury']);

  ctx3.game.state = 'upgrade'; ctx3.game.upgradeKind = 'wave'; ctx3.game.stageWave = 2;
  ctx3.game.practice = 0;
  ctx3.finishWaveUpgrade('fury');
  assert.deepEqual(ctx3.save.upgrades, ['vigor', 'wind', 'fury'], 'practice wave picks never touch the saga');
  assert.equal(writes, 3);

  // Boss reward upgrade pick saves to boonUpgrades and advances the saga.
  let writes2 = 0;
  const ctx4 = load(['pushSavedUpgrade', 'localPickerFor', 'saveSoloBossUpgrade', 'saveSoloKeptPick'], {
    Core, net: { mode: 'solo' }, game: { practice: null, roundIndex: 2 }, BOSS_COUNT: 10,
    save: { upgrades: ['whetstone', 'fury'], boonUpgrades: [], highestBoss: 2 },
    UPGRADE_BY_ID: { whetstone: {}, fury: {}, vigor: {} }, remapUpgradeChoiceFor: (p, id) => id, writeSave() { writes2++; }
  });
  ctx4.saveSoloKeptPick('up:whetstone');
  assert.deepEqual(ctx4.save.boonUpgrades, ['whetstone']);
  assert.deepEqual(ctx4.save.upgrades, ['whetstone', 'fury']);
  assert.equal(ctx4.save.highestBoss, 3);
  ctx4.saveSoloKeptPick('up:whetstone');
  assert.deepEqual(ctx4.save.boonUpgrades, ['whetstone'], 'no duplicate boss upgrades');
  ctx4.game.practice = 0;
  ctx4.saveSoloKeptPick('up:fury');
  assert.deepEqual(ctx4.save.boonUpgrades, ['whetstone'], 'practice boss pick leaves the save untouched');
  assert.equal(writes2, 2);
});

/* ---------------- boons and boss upgrades ---------------- */

test('all 24 base boons have powerful upgraded forms that change their effects', () => {
  const api = boons().api;
  assert.equal(api.UPGRADES.length, 34);
  assert.equal(api.UPGRADE_IDS.length, 34);
  assert.equal(api.UPGRADE_CHOICE_IDS.length, 68, '34 boons, 24 base upgrades and 10 rune gold upgrades');
  const checks = {
    whetstone: (u, b) => Math.abs((u.dmg - b.dmg) - 0.5) < 1e-9,
    fury: (u, b) => Math.abs((u.atkSpd - b.atkSpd) - 0.45) < 1e-9 && Math.abs(u.speed - b.speed) < 1e-9,
    boots: (u, b) => Math.abs((u.speed - b.speed) - 0.30) < 1e-9 && Math.abs(u.dashCd - b.dashCd) < 1e-9,
    reach: (u, b) => Math.abs((u.range - b.range) - 0.35) < 1e-9 && Math.abs((u.arc - b.arc) - 0.25) < 1e-9 && Math.abs(u.dmg - b.dmg) < 1e-9,
    vigor: (u, b) => u.hp - b.hp === 60 && u.armorN === b.armorN,
    wind: (u, b) => u.dashStamGain === 0 && u.dashCd < b.dashCd,
    thirst: (u, b) => Math.abs(u.partyHeal - 0.08) < 1e-9 && b.partyHeal === 0,
    ruin: (u, b) => u.boonUp.ruin === true && u.critMult === 3 && b.critMult === 2,
    hide: (u, b) => u.hideBlock === true && b.hideBlock === false && u.hideBlockCdMax === 10,
    bane: (u, b) => Math.abs((u.bane - b.bane) - 0.5) < 1e-9 && u.staggerBoss === b.staggerBoss,
    sweep: (u, b) => Math.abs((u.arc - b.arc) - 0.35) < 1e-9 && Math.abs((u.range - b.range) - 0.15) < 1e-9 && Math.abs(u.dmg - b.dmg) < 1e-9,
    parry: (u, b) => Math.abs((u.parry - b.parry) - 0.2) < 1e-9 && u.blockStamMul < b.blockStamMul,
    pierce: (u, b) => Math.abs((u.pierce - b.pierce) - 0.4) < 1e-9 && Math.abs(u.atkSpd - b.atkSpd) < 1e-9,
    stagger: (u, b) => Math.abs((u.stagger - b.stagger) - 0.3) < 1e-9 && Math.abs((u.staggerBoss - b.staggerBoss) - 0.15) < 1e-9 && Math.abs((u.bane - b.bane) - 0.5) < 1e-9,
    counter: (u, b) => Math.abs((u.counter - b.counter) - 0.4) < 1e-9 && u.counterTUp === true,
    knockback: (u, b) => Math.abs((u.knockback - b.knockback) - 0.6) < 1e-9 && u.knockStagger === true,
    skaldsEdge: (u, b) => u.passiveProjectile.damage > b.passiveProjectile.damage && u.passiveProjectile.knockback > b.passiveProjectile.knockback,
    whirlingSteel: (u, b) => u.passiveZone.damage > b.passiveZone.damage && u.passiveZone.radius > b.passiveZone.radius,
    gungnirsShade: (u, b) => u.passiveProjectile.pierces === 1 && u.passiveProjectile.damage > b.passiveProjectile.damage && u.passiveProjectile.knockback > b.passiveProjectile.knockback,
    spearGrove: (u, b) => u.passiveZone.radius > b.passiveZone.radius && u.passiveZone.knockback > b.passiveZone.knockback,
    dancingAxe: (u, b) => u.passiveProjectile.damage > b.passiveProjectile.damage && u.passiveProjectile.interval < b.passiveProjectile.interval,
    emberAxeRing: (u, b) => u.passiveZone.radius > b.passiveZone.radius && u.passiveZone.knockback > b.passiveZone.knockback,
    fenrirsFang: (u, b) => u.passiveProjectile.interval < b.passiveProjectile.interval && u.passiveProjectile.damage > b.passiveProjectile.damage,
    stompShockwave: (u, b) => u.passiveZone.damage > b.passiveZone.damage && u.passiveZone.radius > b.passiveZone.radius
  };
  for (const id of Object.keys(api.BOON_UPGRADES)) {
    const up = api.BOON_UPGRADES[id];
    assert.ok(up, id + ' has an upgraded form');
    if (Core.passiveBoonIs(id)) assert.ok(Number.isFinite(up.power), id + ' passive boss upgrade has a power field');
    else assert.ok(up.power > 0.2, id + ' upgrade adds real boon power');
    const desc = typeof up.desc === 'function' ? up.desc(api.WEAPONS.sword) : up.desc;
    assert.ok(typeof desc === 'string' && desc.length > 10, id + ' upgrade has new effect text');
    if (!Core.elementBoonDef(id)) {
      const base = api.statsFor([id], null, []);
      const upgraded = Core.passiveBoonIs(id) ? api.statsFor([id, id], null, []) : api.statsFor([id], null, [id]);
      assert.ok(checks[id], 'stat check exists for ' + id);
      assert.equal(checks[id](upgraded, base), true, id + ' upgrade changes its effect');
    }
    assert.equal(api.isBoonUpgradeChoice('up:' + id), true);
    assert.equal(api.isBoonUpgradeChoice(id), false);
  }
  assert.equal(api.isBoonUpgradeChoice('up:nope'), false);
  // Every base upgrade is applied through applyUpgrade into boonUpgrades, not upgrades.
  for (const id of Object.keys(api.BOON_UPGRADES)) {
    const base = api.statsFor([id], null, []);
    const p = { upgrades: [id], boonUpgrades: [], classId: null, stats: base, maxHp: 100 + base.hp, hp: 100 + base.hp, dead: false };
    api.applyUpgrade(p, 'up:' + id);
    if (Core.passiveBoonIs(id)) {
      // A passive boss upgrade adds one stack, so the boon id repeats and boonUpgrades stays empty.
      assert.deepEqual(p.upgrades, [id, id]);
      assert.deepEqual(p.boonUpgrades, []);
      assert.notEqual(JSON.stringify(p.stats), JSON.stringify(base));
      continue;
    }
    assert.deepEqual(p.upgrades, [id]);
    assert.deepEqual(p.boonUpgrades, [id]);
    api.applyUpgrade(p, 'up:' + id);
    assert.deepEqual(p.boonUpgrades, [id], 'upgrade cannot be applied twice');
    if (!Core.elementBoonDef(id)) assert.notEqual(JSON.stringify(p.stats), JSON.stringify(base));
  }
  const p = { upgrades: [], boonUpgrades: [], classId: null, stats: api.statsFor([], null, []), maxHp: 100, hp: 100, dead: false };
  api.applyUpgrade(p, 'vigor');
  assert.deepEqual(p.upgrades, ['vigor']);
  assert.deepEqual(p.boonUpgrades, []);
});

test('boss rewards offer only upgrades for boons the player already holds', () => {
  const offered = [];
  const ctx = load(['bossUpgradeChoicesFor', 'bossUpgradeOfferable', 'applyBossUpgradeOffers'], {
    Core, Math, UPGRADE_BY_ID: { whetstone: {}, fury: {}, vigor: {}, reach: {}, ruin: {} },
    markBoonOffered: (p, ups) => offered.push(ups.join(','))
  });
  for (let i = 0; i < 30; i++) {
    const p = { upgrades: ['whetstone', 'fury', 'vigor', 'reach'], boonUpgrades: ['fury'] };
    const ups = ctx.bossUpgradeChoicesFor(p);
    assert.equal(ups.length, 3);
    assert.ok(ups.every(u => u.startsWith('up:')), 'boss cards are upgrade choices');
    assert.ok(!ups.includes('up:fury'), 'already upgraded boons are not offered again');
    assert.equal(new Set(ups).size, 3);
    for (const u of ups) assert.ok(p.upgrades.includes(u.slice(3)));
  }
  const dup = ctx.bossUpgradeChoicesFor({ upgrades: ['whetstone', 'whetstone', 'ruin'], boonUpgrades: [] });
  assert.equal(new Set(dup).size, dup.length, 'duplicate stacks offer one upgrade card');
  assert.ok(dup.includes('up:whetstone') && dup.includes('up:ruin'));
  assert.equal(ctx.bossUpgradeChoicesFor({ upgrades: [], boonUpgrades: [] }).length, 0);
  const empty = { upgrades: [], boonUpgrades: [], upgradeChoices: ['kept'] };
  ctx.applyBossUpgradeOffers(empty);
  assert.deepEqual(empty.upgradeChoices, ['kept'], 'no held boons keeps the normal choice');
  const holder = { upgrades: ['whetstone'], boonUpgrades: [], upgradeChoices: ['old'] };
  ctx.applyBossUpgradeOffers(holder);
  assert.deepEqual(Array.from(holder.upgradeChoices), ['up:whetstone']);
  assert.ok(offered.includes('up:whetstone'));
});

/* ---------------- synergies ---------------- */

test('all twelve named synergies activate at their listed stack counts and add boon power', () => {
  assert.equal(Core.BOON_SYNERGIES.length, 12);
  for (const [id, name, counts] of SYNERGY_SPECS) {
    const def = Core.synergyById(id);
    assert.ok(def, id + ' defined');
    assert.equal(def.name, name);
    const req = {}; for (const [b, n] of def.req) req[b] = n;
    assert.deepEqual(req, counts, id + ' requirements match the spec');
    assert.ok(def.power > 0, id + ' adds power');
    const full = boonList(counts);
    assert.ok(Core.activeSynergies(full).some(s => s.id === id), id + ' turns on at full stacks');
    for (let i = 0; i < full.length; i++) {
      const cut = full.slice(0, i).concat(full.slice(i + 1));
      assert.ok(!Core.activeSynergies(cut).some(s => s.id === id), id + ' is off one stack short');
    }
    assert.ok(Math.abs(Core.synergyPowerOf(full) - Core.activeSynergies(full).reduce((s, x) => s + x.power, 0)) < 1e-9);
  }
  // Cards can tell which boon finishes a near synergy.
  const nearList = ['whetstone', 'whetstone', 'fury'];
  const finishes = Core.synergiesFinishedBy(nearList, 'fury');
  assert.deepEqual(finishes.map(s => s.id), ['grindstoneFury']);
  assert.deepEqual(Core.synergiesFinishedBy(nearList, 'vigor'), []);
  assert.deepEqual(Core.synergiesFinishedBy(nearList.concat('fury'), 'fury'), [], 'already active synergy is not a finish');

  // statsFor exposes every active synergy and turns each one off one stack short.
  const api = boons().api;
  for (const [id, , counts] of SYNERGY_SPECS) {
    const full = boonList(counts);
    assert.equal(api.statsFor(full, null, []).syn[id], true, id + ' flag active in stats');
    const cut = full.slice(1);
    assert.ok(!api.statsFor(cut, null, []).syn[id], id + ' flag off one short');
  }
  const ww = api.statsFor(boonList({ sweep: 6 }), null, []);
  near(ww.syn.whirlwindArea, 1.6);
  const wwCtx = boons();
  const wwOut = {};
  wwCtx.attackShapeRange(wwOut, { range: 100, arc: 1.2, width: 30 }, ww, 'cone');
  near(wwOut.range, 100 * ww.range * 1.6 * Core.FIGHTER_SCALE, 'Whirlwind adds area for all six merged sweep copies');
  assert.ok(wwOut.arc > 1.2 && wwOut.arc <= 3.05);
  const plainOut = {};
  wwCtx.attackShapeRange(plainOut, { range: 100, arc: 1.2, width: 30 }, { range: 1, arc: 1 }, 'cone');
  near(plainOut.range, 100 * Core.FIGHTER_SCALE);
});

test('combat helpers apply Grindstone Fury, Whetstone, Giant Feller, Kingsbane and Doomgrinder', () => {
  const crit = { on: false };
  const ctx = load(['meleeSynergyFlags', 'bossCritModifiers', 'enemyMeleeRoll'], {
    rollMeleeCrit: dmg => ({ dmg: Math.round(dmg), crit: crit.on }), addFloating() {},
    elementHitMul: () => 1
  });
  const stGrind = { syn: { grindstoneFury: true }, boonUp: {} };
  let p = { meleeHits: 4 };
  let flags = ctx.meleeSynergyFlags(p, stGrind);
  assert.equal(flags.grind, true, 'every 5th hit grinds');
  p = { meleeHits: 3 };
  assert.equal(ctx.meleeSynergyFlags(p, stGrind).grind, false);
  p = { meleeHits: 9 };
  assert.equal(ctx.meleeSynergyFlags(p, stGrind).grind, true);
  p = { meleeHits: 4 };
  assert.equal(ctx.meleeSynergyFlags(p, { syn: {}, boonUp: {} }).grind, false);
  p = { meleeHits: 4 };
  let res = ctx.enemyMeleeRoll(p, {}, { damage: 100 }, stGrind);
  assert.equal(res.dmg, 150, '5th hit deals 50% more');
  assert.equal(res.grind, true);
  p = { meleeHits: 4 };
  res = ctx.enemyMeleeRoll(p, {}, { damage: 100 }, { syn: {}, boonUp: {} });
  assert.equal(res.dmg, 100);

  const stWhet = { syn: {}, boonUp: { whetstone: true } };
  p = { meleeHits: 3 };
  flags = ctx.meleeSynergyFlags(p, stWhet);
  assert.equal(flags.second, true, '4th hit hits twice');
  p = { meleeHits: 3 };
  res = ctx.enemyMeleeRoll(p, {}, { damage: 100 }, stWhet);
  assert.equal(res.second, true);
  assert.equal(res.dmg, 200);
  p = { meleeHits: 2 };
  res = ctx.enemyMeleeRoll(p, {}, { damage: 100 }, stWhet);
  assert.equal(res.dmg, 100);

  crit.on = true;
  const stGiant = { syn: { giantFeller: true }, boonUp: {} };
  p = { meleeHits: 0 };
  res = ctx.enemyMeleeRoll(p, { staggerT: 0.3 }, { damage: 100 }, stGiant);
  assert.equal(res.dmg, 120, 'staggered foe takes 20% more');
  p = { meleeHits: 0 };
  res = ctx.enemyMeleeRoll(p, { staggerT: 0 }, { damage: 100 }, stGiant);
  assert.equal(res.dmg, 100);
  crit.on = false;
  p = { meleeHits: 0 };
  res = ctx.enemyMeleeRoll(p, { staggerT: 0.3 }, { damage: 100 }, stGiant);
  assert.equal(res.dmg, 120, 'Giant Feller works on normal hits too, not only crits');
  crit.on = true;

  const stDoom = { syn: { doomgrinder: true }, boonUp: {} };
  p = { meleeHits: 0 };
  res = ctx.enemyMeleeRoll(p, {}, { damage: 100 }, stDoom);
  assert.equal(p.doomT, 2.2, 'a critical hit starts the Doomgrinder burst');
  assert.equal(res.crit, true);
  crit.on = false;
  p = { meleeHits: 0 };
  ctx.enemyMeleeRoll(p, {}, { damage: 100 }, stDoom);
  assert.equal(p.doomT, undefined, 'normal hits do not start the burst');

  crit.on = true;
  const boss = { hp: 40, maxHp: 100 };
  p = { meleeHits: 0 };
  let rolled = ctx.bossCritModifiers({ dmg: 100, crit: true }, boss, { syn: { kingsbane: true } }, p);
  assert.equal(rolled.dmg, 125, 'Kingsbane crit on a low boss adds 25%');
  rolled = ctx.bossCritModifiers({ dmg: 100, crit: true }, { hp: 60, maxHp: 100 }, { syn: { kingsbane: true } }, p);
  assert.equal(rolled.dmg, 100, 'Kingsbane only applies below half health');
  rolled = ctx.bossCritModifiers({ dmg: 100, crit: false }, boss, { syn: { kingsbane: true } }, p);
  assert.equal(rolled.dmg, 100, 'Kingsbane only applies to critical hits');
  rolled = ctx.bossCritModifiers({ dmg: 100, crit: true }, boss, { syn: { doomgrinder: true } }, p);
  assert.equal(p.doomT, 2.2, 'boss critical hits also start Doomgrinder');
  assert.equal(rolled.dmg, 100);

  const spd = load(['attackSpeedMulFor'], {});
  const pFast = { hp: 40, maxHp: 100, doomT: 0, stats: { syn: { redFrenzy: true } } };
  near(spd.attackSpeedMulFor(pFast, pFast.stats), 1.3, 'Red Frenzy gives 30% attack speed below half health');
  pFast.hp = 60;
  near(spd.attackSpeedMulFor(pFast, pFast.stats), 1, 'Red Frenzy is off above half health');
  near(spd.attackSpeedMulFor({ hp: 10, maxHp: 100, doomT: 1 }, { syn: {} }), 1.25, 'Doomgrinder gives a 25% burst');
  assert.match(game, /bossCritModifiers\(rollMeleeCrit\(bossBaneDamage\(a\.damage \* \(flags\.grind \? 1\.5 : 1\)/, 'boss melee uses crit and grind helpers');
  assert.match(game, /const rolled = enemyMeleeRoll\(p, e, a, st\);/, 'enemy melee uses the shared roll');
});

test('Red Frenzy and Last Stand strengthen healing below half health', () => {
  const players = [];
  const floats = [];
  const ctx = load(['healMulFor', 'healPlayerBy', 'partyHealFromHit'], {
    players, addFloating: (x, y, text) => floats.push(text), rand: () => 0
  });
  const p = { hp: 40, maxHp: 100, dead: false, x: 0, y: 0, stats: { syn: { redFrenzy: true, lastStand: true } } };
  const ally = { hp: 50, maxHp: 100, dead: false, x: 0, y: 0, stats: { syn: {} } };
  players.push(p, ally);
  near(ctx.healMulFor(p), 1.6, 'Red Frenzy and Last Stand stack to +60% healing');
  near(ctx.healMulFor(ally), 1);
  const stThirst = { partyHeal: 0.08 };
  ctx.partyHealFromHit(stThirst, 100, ctx.healMulFor(p));
  assert.equal(p.hp, 53, 'self heals 8 * 1.6 = 12.8, rounded to 13');
  assert.equal(ally.hp, 63, 'ally gets the party share at the healer multiplier');
  const pRed = { hp: 40, maxHp: 100, dead: false, x: 0, y: 0, stats: { syn: { redFrenzy: true } } };
  near(ctx.healMulFor(pRed), 1.3);
  const pLast = { hp: 40, maxHp: 100, dead: false, x: 0, y: 0, stats: { syn: { lastStand: true } } };
  near(ctx.healMulFor(pLast), 1.3);
  pRed.hp = 60; pLast.hp = 60;
  near(ctx.healMulFor(pRed), 1); near(ctx.healMulFor(pLast), 1);
  const pBase = { hp: 40, maxHp: 100, dead: false, x: 0, y: 0, stats: { syn: {} } };
  players.length = 0; players.push(pBase);
  ctx.partyHealFromHit(stThirst, 100, ctx.healMulFor(pBase));
  assert.equal(pBase.hp, 48, 'base Bloodthirst heals 8%');
  // healPlayerBy caps at max health and ignores the dead.
  assert.equal(ctx.healPlayerBy({ hp: 95, maxHp: 100, dead: false, x: 0, y: 0 }, 50), 5);
  assert.equal(ctx.healPlayerBy({ hp: 10, maxHp: 100, dead: true, x: 0, y: 0 }, 50), 0);
});

test('Shield Wall reflects 15% of a blocked hit and Riposte Master parries without damage', () => {
  const reflected = [];
  const enemies = [{ x: 600, y: 200, hp: 50 }];
  const boss = { x: 500, y: 300, hp: 60, maxHp: 100, state: 'attack' };
  let killed = 0;
  const sw = load(['shieldWallReady', 'shieldWallCanHitBoss', 'nearestReflectEnemy', 'reflectEnemyHit', 'reflectBossHit', 'shieldWallReflect'], {
    enemies, boss, GYS: 0.55, addFloating() {}, recordPlayerDamage: (p, d) => reflected.push(d),
    killEnemy() { killed++; }, killBoss() {}, checkPhase() {}, spawnEnemyImmune: () => false, elementHitMul: () => 1,
    bossTfImmune: () => false, bossTransformDamage: (b, d) => Math.max(1, Math.round(d))
  });
  const p = { stats: { syn: { shieldWall: true } } };
  sw.shieldWallReflect(p, 100, 0, 0, { cat: 'melee' });
  assert.equal(enemies[0].hp, 35, 'attacker takes 15% of 100 blocked damage');
  assert.equal(reflected[0], 15);
  sw.shieldWallReflect(p, 100, 0, 0, { cat: 'env' });
  assert.equal(enemies[0].hp, 35, 'environmental hits do not reflect');
  sw.shieldWallReflect({ stats: { syn: {} } }, 100, 0, 0, { cat: 'melee' });
  assert.equal(enemies[0].hp, 35, 'no synergy means no reflection');
  enemies.length = 0;
  sw.shieldWallReflect(p, 100, 0, 0, null);
  assert.equal(boss.hp, 45, 'blocked boss hits reflect onto the boss');
  assert.equal(reflected[1], 15);
  assert.match(game, /function blockedHitEffects\(p, amount, rawAmount, force, sx, sy, src\) \{[\s\S]*?triggerShieldWall\(p, rawAmount, sx, sy, src\);/);
  assert.match(game, /const dmg = Math\.max\(1, Math\.round\(rawAmount \* \.15\)\);/);

  const math0 = Object.create(Math); math0.random = () => 0;
  let parries = 0;
  const rp = load(['counterWindowFor', 'tryRiposteParry', 'canIronHideBlock', 'shouldJarlsBulwark', 'healMulFor', 'jarlsBulwarkSave', 'playerHitSpecial', 'attackCounterBonus'], {
    Math: math0, parryHitEffects() { parries++; }, addFloating() {}, sparkBurst() {}, Sound: { sfx() {} },
    BLOCK_HEAVY_DMG: 22, STAM_MAX: 100, STAM_DELAY: 0.35, BLOCK_STAM_COST: 12
  });
  const stRip = { parry: 0, counter: 0.5, counterTUp: false, syn: { riposteMaster: true }, hideBlock: false };
  assert.equal(rp.tryRiposteParry({}, stRip, () => 0), true);
  assert.equal(rp.tryRiposteParry({}, stRip, () => 0.5), false);
  assert.equal(rp.tryRiposteParry({}, { parry: 0.3, syn: { riposteMaster: true } }, () => 0), false, 'parry alone does not riposte');
  assert.equal(rp.tryRiposteParry({}, { parry: 0.3, syn: {} }, () => 0), false);
  const pr = { hp: 100, maxHp: 100, dead: false, x: 0, y: 0, counterT: 0, stats: stRip };
  const handled = rp.playerHitSpecial(pr, 20, 20, 1, 10, 10, true, null);
  assert.equal(handled, true, 'parried front hit is fully avoided');
  assert.equal(pr.hp, 100);
  assert.equal(pr.counterT, 2.5, 'parry turns on the Counter window');
  assert.equal(parries, 1);
  assert.ok(rp.attackCounterBonus(stRip, pr) > 0, 'Counter bonus is live after the parry');
  const prUp = { hp: 100, maxHp: 100, dead: false, x: 0, y: 0, counterT: 0, stats: { parry: 0, counter: 1, syn: { riposteMaster: true }, counterTUp: true, hideBlock: false } };
  assert.equal(rp.playerHitSpecial(prUp, 20, 20, 1, 10, 10, true, null), true);
  assert.equal(prUp.counterT, 4, 'Counter Strike upgrade extends the parry window');
  const prNoSyn = { hp: 100, maxHp: 100, dead: false, x: 0, y: 0, counterT: 0, stats: { parry: 0.3, syn: {}, hideBlock: false } };
  assert.equal(rp.playerHitSpecial(prNoSyn, 20, 20, 1, 10, 10, true, null), false);
  assert.equal(parries, 2);

  // Jarl's Bulwark: once per fight, a hit that would cross 25% heals 15% instead.
  const stJarl = { syn: { jarlsBulwark: true }, parry: 0, hideBlock: false };
  const pj = { hp: 20, maxHp: 100, dead: false, x: 0, y: 0, stats: stJarl };
  assert.equal(rp.shouldJarlsBulwark(pj, stJarl, 10), true, 'hit would drop below 25% health');
  assert.equal(rp.shouldJarlsBulwark({ hp: 90, maxHp: 100 }, stJarl, 10), false);
  assert.equal(rp.shouldJarlsBulwark({ hp: 20, maxHp: 100 }, { syn: {} }, 10), false);
  assert.equal(rp.playerHitSpecial(pj, 10, 10, 1, 0, 0, false, null), true);
  assert.equal(pj.hp, 35, 'heals 15% of max health instead of dropping');
  assert.equal(pj.bulwarkUsed, true);
  assert.equal(rp.shouldJarlsBulwark(pj, stJarl, 10), false, 'only once per fight');
});

test('Windrider makes a dash damage foes and the boss once per dash', () => {
  const enemies = [{ id: 1, x: 100, y: 100, hp: 100 }];
  const boss = { x: 100, y: 100, hp: 200, maxHp: 300, radius: 40, state: 'attack' };
  const hits = [];
  const wr = load(['shieldWallCanHitBoss', 'dashPassEnemies', 'dashPassBoss', 'dashPassThrough'], {
    enemies, boss, GYS: 0.55, recordPlayerDamage: (p, d) => hits.push(d), addFloating() {},
    killEnemy() {}, killBoss() {}, checkPhase() {}, dashPassDamage: () => 30,
    spawnEnemyImmune: e => !!e.spawnImmune,
    bossTfImmune: () => false, bossTransformDamage: (b, d) => Math.max(1, Math.round(d)), elementHitMul: () => 1
  });
  const p = { x: 100, y: 100, netIsRemote: false, stats: { syn: { windrider: true } }, dashHitIds: {} };
  wr.dashPassThrough(p);
  assert.equal(enemies[0].hp, 70, 'dash damages a foe it passes through');
  assert.equal(boss.hp, 170, 'dash damages a boss it passes through');
  wr.dashPassThrough(p);
  assert.equal(enemies[0].hp, 70, 'same dash cannot hit the same foe twice');
  assert.equal(boss.hp, 170);
  p.dashHitIds = {};
  wr.dashPassThrough(p);
  assert.equal(enemies[0].hp, 40, 'a new dash hits again');
  wr.dashPassThrough({ x: 100, y: 100, netIsRemote: false, stats: { syn: {} }, dashHitIds: {} });
  assert.equal(enemies[0].hp, 40, 'no synergy does not dash-hit');
  wr.dashPassThrough({ x: 100, y: 100, netIsRemote: true, stats: { syn: { windrider: true } }, dashHitIds: {} });
  assert.equal(enemies[0].hp, 10, 'a remote Windrider guest dash hits foes on the host too');
  enemies.push({ id: 2, x: 100, y: 100, hp: 100, spawnImmune: true });
  wr.dashPassThrough({ x: 100, y: 100, stats: { syn: { windrider: true } }, dashHitIds: {} });
  assert.equal(enemies[1].hp, 100, 'spawning-immune foes take no dash pass damage');
  assert.match(game, /if \(typeof dashPassThrough === 'function'\) dashPassThrough\(p\);/);
});

test('Skewer spear thrusts pass through one foe and hit one behind it', () => {
  const enemies = [
    { name: 'behind out', x: 600, y: 300, hp: 50 },
    { name: 'front', x: 480, y: 300, hp: 50 },
    { name: 'off line', x: 500, y: 345, hp: 50 },
    { name: 'second', x: 550, y: 300, hp: 50 }
  ];
  const hit = [], floats = [];
  const sk = load(['skewerAlong', 'skewerTargetAt', 'skewerLineTargets', 'applySkewerLine', 'trySkewerMelee'], {
    Core, enemies, GYS: 1, spawnEnemyImmune: () => false,
    hitEnemyWithMelee: (p, e) => hit.push(e.name),
    addFloating: (x, y, text) => floats.push(text)
  });
  const p = { x: 400, y: 300 };
  const a = { shape: 'line', angle: 0, range: 120, width: 26 };
  const targets = sk.skewerLineTargets(p, a);
  assert.deepEqual(Array.from(targets, t => t.e.name), ['front', 'second'], 'only the two foes in the spear line, front first');
  assert.equal(sk.applySkewerLine(p, a, { syn: { skewer: true } }, false), true);
  assert.deepEqual(hit, ['front', 'second'], 'passes through the first foe and hits the one behind it');
  assert.equal(sk.applySkewerLine(p, a, { syn: { skewer: true } }, false), true);
  assert.equal(hit.length, 4, 'hits at most two foes per thrust');
  const st = { syn: { skewer: true } };
  assert.equal(sk.trySkewerMelee(p, a, st, false), true, 'spear line uses Skewer');
  assert.ok(floats.includes('SKEWER!'));
  hit.length = 0;
  assert.equal(sk.trySkewerMelee(p, { shape: 'cone', angle: 0, range: 120, width: 26 }, st, false), false, 'non-line weapons do not skewer');
  assert.equal(sk.trySkewerMelee(p, a, { syn: {} }, false), false, 'no synergy means no Skewer');
  assert.equal(hit.length, 0);
  assert.match(game, /if \(trySkewerMelee\(p, a, st, heavy\)\) return;/);
});

/* ---------------- upgrade screen and HUD cards ---------------- */

test('active synergies get gold trim and names, and near-finish boons are marked on the choice', () => {
  assert.match(css, /\.upgrade-card\.synergy-active \{[^}]*#d9c49b/);
  assert.match(css, /\.boon\.synergy-active \{[^}]*rgba\(217, 196, 155/);
  assert.match(css, /\.upgrade-card\.finishes-synergy \{/);
  assert.match(css, /\.synergy-chip\.finishes-synergy \{/);
  assert.match(html, /id="upgradeSynergies"/);

  const ctx = boons();
  addGameFunctions(ctx, [
    'upgradeCardClass', 'upgradeCardOpenHtml', 'synergyNamesForBoon', 'synergiesFinishingFor',
    'upgradeCardSynergyClass', 'upgradeFormOptionHtml', 'upgradeOptionHtml', 'boonUpgradeEffectText', 'boonTipText',
    'bossUpgradeExtra', 'bossUpgradeKindHtml', 'upgradeExtraNowHtml'
  ]);
  const sword = ctx.api.WEAPONS.sword;
  // Near finish: holding whetstone x2 and fury x1, a fury card is marked as finishing Grindstone Fury.
  const nearLp = { upgrades: ['whetstone', 'whetstone', 'fury'], upgradePick: null };
  assert.match(ctx.upgradeCardSynergyClass(nearLp.upgrades, 'fury'), /finishes-synergy/);
  let cardHtml = ctx.upgradeOptionHtml('fury', 0, nearLp, sword, false);
  assert.match(cardHtml, /finishes-synergy/);
  assert.match(cardHtml, /FINISHES SYNERGY · GRINDSTONE FURY/);
  // Active synergy: both boon cards using it get the gold active class and badge.
  const activeLp = { upgrades: ['whetstone', 'whetstone', 'fury', 'fury'], upgradePick: null };
  assert.match(ctx.upgradeCardSynergyClass(activeLp.upgrades, 'whetstone'), /synergy-active/);
  cardHtml = ctx.upgradeOptionHtml('whetstone', 0, activeLp, sword, false);
  assert.match(cardHtml, /synergy-active/);
  assert.match(cardHtml, /ACTIVE · GRINDSTONE FURY/);
  // Upgrade card names the base boon, shows current effect and the new effect.
  const upHtml = ctx.upgradeOptionHtml('up:whetstone', 0, activeLp, sword, false);
  assert.match(upHtml, /boon-upgrade/);
  assert.match(ctx.upgradeOptionHtml('up:whetstone', 0, activeLp, sword, false), /UPGRADE OF/);
  assert.match(upHtml, /BOSS REWARD · PERMANENT UPGRADE/);
  assert.match(upHtml, /upgrade-desc upgrade-new-effect/);
  assert.match(upHtml, /upgrade-new-tag/);
  const upText = upHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(/weapon damage/i.test(upText) && /hit strikes twice/i.test(upText) && /4TH/i.test(upText), 'upgrade card shows the new effect');
  assert.match(game, /renderUpgradeSynergies\(lp\);/);
  assert.match(game, /synergy-group-label/);
  assert.match(game, /function renderUpgradeSynergies\(lp\) \{[\s\S]*?ACTIVE SYNERGIES/);
});

/* ---------------- power scaling ---------------- */

test('boon power counts upgrades and synergies and keeps boss scaling fair in solo and parties', () => {
  const api = boons().api;
  const byId = {};
  for (const u of api.UPGRADES) byId[u.id] = { power: u.power };
  const baseP = { upgrades: ['whetstone', 'whetstone', 'fury', 'fury'], boonUpgrades: [] };
  const upP = { upgrades: ['whetstone', 'whetstone', 'fury', 'fury'], boonUpgrades: ['whetstone'] };
  const plain = Core.boonScaleFor([baseP], byId);
  const withSyn = Core.boonScaleFor([baseP], byId, api.boonExtraPowerFor);
  near(withSyn.power - plain.power, Core.synergyPowerOf(baseP.upgrades), 'synergy power is counted');
  assert.ok(withSyn.power > plain.power);
  const withUp = Core.boonScaleFor([upP], byId, api.boonExtraPowerFor);
  near(withUp.power - withSyn.power, api.BOON_UPGRADES.whetstone.power, 'upgrade power is counted');
  near(api.boonExtraPowerFor(upP), api.BOON_UPGRADES.whetstone.power + Core.synergyPowerOf(upP.upgrades));
  near(withUp.hpMul, 1 + Core.BOON_SCALE.hp * withUp.power);
  near(withUp.dmgMul, 1 + Core.BOON_SCALE.dmg * withUp.power);
  near(withUp.speedMul, 1 + Core.BOON_SCALE.speed * withUp.power);

  // Identical party members produce the same average scale as a solo player with the same build.
  const party = Core.boonScaleFor([upP, { upgrades: upP.upgrades.slice(), boonUpgrades: upP.boonUpgrades.slice() }], byId, api.boonExtraPowerFor);
  near(party.power, withUp.power, 'party scale averages the same builds instead of doubling them');
  near(party.hpMul, withUp.hpMul);
  // A stronger build scales the boss, and power never depends on array aliasing.
  const stronger = { upgrades: ['whetstone', 'whetstone', 'fury', 'fury', 'ruin', 'ruin'], boonUpgrades: ['whetstone', 'ruin'] };
  const sStrong = Core.boonScaleFor([stronger], byId, api.boonExtraPowerFor);
  assert.ok(sStrong.power > withUp.power);
  const half = { upgrades: ['whetstone', 'fury'], boonUpgrades: ['whetstone'] };
  const soloHalf = Core.boonScaleFor([half], byId, api.boonExtraPowerFor);
  const split = Core.boonScaleFor([half, { upgrades: [], boonUpgrades: [] }], byId, api.boonExtraPowerFor);
  near(split.power, soloHalf.power / 2, 'an empty party slot averages the party power instead of inflating it');
  assert.ok(soloHalf.power > 0.3 && split.power < soloHalf.power);
  // Boss creators and HUD hints read the shared scale with the extra power hook.
  assert.match(game, /const boonScaleFor = \(playerList\) => Core\.boonScaleFor\(playerList, UPGRADE_BY_ID, boonExtraPowerFor\);/);
  assert.match(game, /const boonScale = boss\.boonScale \|\| boonScaleFor\(players\);/);
  assert.match(game, /makeBoss\(index, players\.length, game\.cycle, players, game\.difficulty\)/);
});
