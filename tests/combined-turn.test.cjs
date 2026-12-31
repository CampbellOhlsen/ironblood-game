'use strict';

// COMBINED TURN checks: anchored small blood marks (PART A) and exponential
// enemy waves with scaled bosses and gold boon upgrades (PART C).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const art = fs.readFileSync(path.join(root, 'js/art.js'), 'utf8');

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
    else if (c === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

function bloodHarness() {
  const start = game.indexOf('/* ---- blood:');
  const end = game.indexOf('function updateParticles', start);
  assert.ok(start > 0 && end > start, 'blood block found');
  const ctx = {
    Math, console, TAU: Math.PI * 2,
    ARENA: { cx: 640, cy: 462, rx: 560, ry: 224 },
    save: { blood: true },
    IB: {},
    tuneNum: (k, d) => d,
    tuneAuto: () => '',
    mixHexColor: () => '#000000',
    clampPointToArena: null,
    rand: (a, b) => a + Math.random() * (b - a)
  };
  vm.createContext(ctx);
  vm.runInContext(functionSource('clampPointToArena'), ctx);
  vm.runInContext(game.slice(start, end) + `
    globalThis.__blood = { BLOOD_POOL, GROUND_BLOOD, GROUND_BLOOD_STATE, BLOOD_MAX, GROUND_BLOOD_MAX, BLOOD_COL,
      spawnBlood, updateBlood, clearBlood, bloodDropCount, bloodSplatRadius, bloodSplatQuota, bloodPalette };`, ctx);
  return { ctx, B: ctx.__blood };
}

function hexLum(hex) {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * .299 + ((n >> 8) & 255) * .587 + (n & 255) * .114;
}

function boonHarness() {
  const start = game.indexOf('const WEAPONS = {');
  const end = game.indexOf('const sameIdList');
  const code = game.slice(start, end) + `
    globalThis.__api = { UPGRADES, UPGRADE_BY_ID, UPGRADE_IDS, BOON_UPGRADES, statsFor, boonExtraPowerFor, goldUpgradeScale };`;
  const ctx = {
    Math, console, Core, window: {}, escapeHtml: Core.escapeHtml,
    CLASS_BY_ID: { halvar: { id: 'halvar', weapon: 'sword', mods: { dmg: 1.12, hp: 25, armor: .1 } } }
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.__api;
}

test('blood splats anchor at the hit ground point within 16 px and respect the per-hit quota', () => {
  const { B } = bloodHarness();
  const anchor = { x: 640, y: 462 };
  const cases = [
    { name: 'normal', opts: { dmg: 26, kind: 'foe' }, max: 1, minAny: 0 },
    { name: 'heavy', opts: { dmg: 46, heavy: true, kind: 'foe' }, max: 2, minAny: 1 },
    { name: 'crit', opts: { dmg: 30, crit: true, kind: 'foe' }, max: 2, minAny: 1 },
    { name: 'boss', opts: { dmg: 70, heavy: true, crit: true, kind: 'boss' }, max: 3, minAny: 1 }
  ];
  for (const c of cases) {
    for (let i = 0; i < 60; i++) {
      B.clearBlood();
      B.spawnBlood(anchor.x + 45, anchor.y - 90, 1.2, Object.assign({ ax: anchor.x, ay: anchor.y }, c.opts));
      B.updateBlood(1);
      const marks = Array.from(B.GROUND_BLOOD).filter(s => s.on);
      assert.ok(marks.length <= c.max, c.name + ' hit leaves at most ' + c.max + ' splat(s): ' + marks.length);
      assert.ok(marks.length >= c.minAny, c.name + ' hit leaves its floor mark');
      for (const s of marks) {
        const d = Math.hypot(s.x - anchor.x, s.y - anchor.y);
        assert.ok(d <= 16 + 1e-6, c.name + ' splat is within 16 px of the ground point: ' + d);
        assert.ok(d >= 6 - 1e-6, c.name + ' splat keeps at least 6 px jitter: ' + d);
        assert.ok(s.maxLife >= 7 && s.maxLife <= 12, 'ground blood life is 7-12 s: ' + s.maxLife);
        const rMin = c.name === 'boss' ? 16 : (c.name === 'normal' ? 8 : 11);
        const rMax = c.name === 'boss' ? 24 : (c.name === 'normal' ? 13 : 17);
        assert.ok(s.r >= rMin - 1e-9 && s.r <= rMax + 1e-9, c.name + ' splat radius in range: ' + s.r);
      }
    }
  }
  // Landing point never decides the splat position: flying drops travel far
  // from the body hit point, but the mark stays on the enemy ground anchor.
  B.clearBlood();
  const oldRandom = Math.random;
  Math.random = (() => { let x = 0.37; return () => (x = (x * 9301 + 49297) % 233280 / 233280); })();
  try {
    B.spawnBlood(400, 300, 0.2, { dmg: 50, heavy: true, kind: 'foe', ax: 640, ay: 462 });
    B.updateBlood(1);
  } finally {
    Math.random = oldRandom;
  }
  const mark = Array.from(B.GROUND_BLOOD).find(s => s.on);
  assert.ok(mark, 'heavy hit leaves a splat');
  assert.ok(Math.hypot(mark.x - 640, mark.y - 462) <= 16, 'mark is anchored to the enemy feet, not the flying drop');
  assert.ok(Math.hypot(mark.x - 400, mark.y - 300) > 100, 'mark is not at the body hit point');
});

test('blood pools stay bounded, reuse the same objects, stay inside the arena and turn off cleanly', () => {
  const { B, ctx } = bloodHarness();
  const dropRefs = B.BLOOD_POOL.slice();
  const markRefs = B.GROUND_BLOOD.slice();
  B.clearBlood();
  // Long burst of simultaneous hits far beyond both pool sizes.
  for (let i = 0; i < 300; i++) {
    B.spawnBlood(640 + (i % 5) * 3, 400, i * 0.3, { dmg: 60, heavy: true, crit: true, kind: i % 9 === 0 ? 'boss' : 'foe', ax: 640, ay: 462 });
    if (i % 10 === 9) B.updateBlood(1);
    const drops = B.BLOOD_POOL.filter(d => d.on).length;
    assert.ok(drops <= B.BLOOD_MAX, 'drop pool bounded: ' + drops);
    assert.ok(B.GROUND_BLOOD_STATE.alive <= B.GROUND_BLOOD_MAX, 'splat pool bounded: ' + B.GROUND_BLOOD_STATE.alive);
  }
  B.updateBlood(1);
  assert.equal(B.BLOOD_POOL.length, B.BLOOD_MAX);
  assert.equal(B.GROUND_BLOOD.length, B.GROUND_BLOOD_MAX);
  for (let i = 0; i < B.BLOOD_POOL.length; i++) assert.equal(B.BLOOD_POOL[i], dropRefs[i], 'drop pool object reused');
  for (let i = 0; i < B.GROUND_BLOOD.length; i++) assert.equal(B.GROUND_BLOOD[i], markRefs[i], 'ground pool object reused');
  // Edge hits clamp every splat inside the arena floor (same 18 px margin as today).
  for (let i = 0; i < 80; i++) {
    B.clearBlood();
    B.spawnBlood(120, 360, 0.4, { dmg: 60, heavy: true, crit: true, kind: 'boss', ax: 120, ay: 350 });
    B.updateBlood(1);
    const marks = Array.from(B.GROUND_BLOOD).filter(s => s.on);
    assert.ok(marks.length >= 1 && marks.length <= 3);
    for (const s of marks) {
      const nx = (s.x - 640) / (560 - 18), ny = (s.y - 462) / (224 - 18 * .72);
      assert.ok(nx * nx + ny * ny <= 1 + 1e-6, 'splat clamped inside the arena: ' + s.x + ',' + s.y);
    }
  }
  // save.blood off means no drops and no splats.
  ctx.save.blood = false;
  B.clearBlood();
  assert.equal(B.spawnBlood(640, 400, 0, { dmg: 70, heavy: true, crit: true, kind: 'boss', ax: 640, ay: 462 }), 0);
  B.updateBlood(1);
  assert.equal(B.BLOOD_POOL.filter(d => d.on).length, 0, 'no drops when blood is off');
  assert.equal(B.GROUND_BLOOD_STATE.alive, 0, 'no splats when blood is off');
});

test('blood drop counts are reduced and the player blood palette is lighter than the enemy palette', () => {
  const { ctx } = bloodHarness();
  assert.ok(ctx.bloodDropCount('foe', 10, false, false) >= 3 && ctx.bloodDropCount('foe', 10, false, false) <= 5);
  assert.ok(ctx.bloodDropCount('foe', 26, false, false) >= 3 && ctx.bloodDropCount('foe', 26, false, false) <= 5);
  assert.ok(ctx.bloodDropCount('foe', 46, true, false) <= 7);
  assert.ok(ctx.bloodDropCount('foe', 46, true, true) <= 10);
  assert.ok(ctx.bloodDropCount('foe', 999, true, true) <= 10, 'drop cap is at most ten');
  for (const [boss, big, lo, hi] of [[false, false, 8, 13], [false, true, 11, 17], [true, false, 16, 24], [true, true, 16, 24]]) {
    for (let i = 0; i < 80; i++) {
      const r = ctx.bloodSplatRadius(boss, big, 1);
      assert.ok(r >= lo && r <= hi, 'splat radius ' + r + ' in ' + lo + '-' + hi);
    }
  }
  const gm = game.match(/const BLOOD_COL = \{\s*player: \[([^\]]+)\],\s*foe: \[([^\]]+)\],/);
  assert.ok(gm, 'BLOOD_COL found');
  const player = gm[1].split(',').map(s => s.trim().replace(/'/g, ''));
  const foe = gm[2].split(',').map(s => s.trim().replace(/'/g, ''));
  const avg = (arr) => arr.reduce((s, c) => s + hexLum(c), 0) / arr.length;
  assert.ok(avg(player) > avg(foe), 'player blood is lighter than enemy blood');
  const ap = art.match(/player: \{ edge: '([^']+)', dark: '([^']+)', fill: '([^']+)', mid: '([^']+)', hi: '([^']+)', hot: '([^']+)' \}/);
  const af = art.match(/foe: \{ edge: '([^']+)', dark: '([^']+)', fill: '([^']+)', mid: '([^']+)', hi: '([^']+)', hot: '([^']+)' \}/);
  assert.ok(ap && af, 'splat palettes found');
  assert.ok(avg(Array.from(ap).slice(1)) > avg(Array.from(af).slice(1)), 'player splat marks are lighter than enemy marks');
});

test('exponential wave totals: 1.25x per boss, caps hold, co-op and cycle scaling work, every wave ends', () => {
  assert.equal(Core.stageWaveTotal(1, 1, 0, 0), 12, 'boss 1 normal wave total');
  assert.equal(Core.stageWaveTotal(1, 1, 0, 9), 89, 'boss 10 normal wave total');
  for (let wave = 0; wave <= 2; wave++) {
    const base = Math.min(32, 12 + wave * 4);
    for (let b = 0; b < 10; b++) {
      assert.equal(Core.stageWaveSpec(1, 1, wave, b).total, Math.round(base * Math.pow(1.25, b)), 'solo cycle 1 exponential total');
    }
  }
  // The spread stays: wave 0 < wave 1 < wave 2 at every boss and party size.
  for (let b = 0; b < 10; b++) {
    for (let party = 1; party <= 4; party++) {
      const t = [0, 1, 2].map(w => Core.stageWaveSpec(1, party, w, b).total);
      assert.ok(t[0] < t[1] && t[1] < t[2], 'wave spread at boss ' + (b + 1) + ' party ' + party);
      assert.ok(t[1] - t[0] >= 1 && t[2] - t[1] >= 1);
    }
  }
  // Live cap 6 -> 24, opening stays small, replacements rise with the boss.
  assert.equal(Core.STAGE_LIVE_CAP_MAX, 24);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(b => Core.stageLiveCap(b)), [6, 8, 10, 12, 14, 16, 18, 20, 22, 24]);
  let prevGap = Infinity, prevResp = 0;
  for (let b = 0; b < 10; b++) {
    const s = Core.stageWaveSpec(1, 1, 0, b);
    assert.ok(s.count <= s.liveCap && s.count <= 8 && s.count >= 3, 'opening stays small at boss ' + (b + 1));
    assert.ok(s.respawnCap >= prevResp, 'replacement quota rises with boss index');
    assert.ok(s.spawnGap <= prevGap + 1e-9, 'spawn gap shortens with boss index');
    prevGap = s.spawnGap; prevResp = s.respawnCap;
  }
  assert.ok(Core.stageWaveSpawnGap(1, 1, 0, 9) >= .9 - 1e-9, 'spawn gap floors at about 0.9 s');
  assert.equal(Core.stageWaveSpawnGap(1, 1, 2, 9), .9, 'boss 10 final wave reaches the 0.9 s floor');
  assert.equal(Core.stageWaveSpawnGap(1, 1, 0, 0), 3.4, 'boss 1 spawn gap is unchanged');
  // Co-op scaling and cycle scaling stay on top of the exponential curve.
  for (let b = 0; b < 10; b++) {
    const s1 = Core.stageWaveSpec(1, 1, 2, b), s2 = Core.stageWaveSpec(1, 2, 2, b), s3 = Core.stageWaveSpec(1, 3, 2, b), s4 = Core.stageWaveSpec(1, 4, 2, b);
    assert.ok(s2.total > s1.total && s4.total > s2.total, 'party bonus at boss ' + (b + 1));
    assert.equal(s3.total, s2.total, 'three players match two');
    assert.ok(s4.liveCap === s1.liveCap && s4.count <= s4.liveCap);
  }
  assert.ok(Core.stageWaveSpec(2, 1, 0, 9).total > Core.stageWaveSpec(1, 1, 0, 9).total, 'later cycle raises totals');
  assert.ok(Core.stageWaveSpec(1, 1, 0, 9).total <= 240, 'sane upper bound');
  // Every wave ends: total = opening + replacements + scheduled, all bounded.
  for (let cyc = 1; cyc <= 30; cyc++) {
    for (let party = 1; party <= 4; party++) {
      for (let wave = 0; wave <= 2; wave++) {
        for (let b = 0; b < 10; b++) {
          const s = Core.stageWaveSpec(cyc, party, wave, b);
          assert.ok(s.total <= 240 && s.count >= 3 && s.count <= s.liveCap);
          assert.ok(s.respawnCap >= 0 && s.scheduled >= 0 && s.spawnGap >= .9);
          assert.equal(s.total, s.count + s.respawnCap + s.scheduled, 'wave parts add up');
          assert.ok(s.respawnCap <= Core.stageWaveRespawns(cyc, party, wave, b));
          assert.ok(Number.isFinite(s.total * s.spawnGap), 'wave duration is finite');
        }
      }
    }
  }
  for (let b = 1; b < 10; b++) assert.ok(Core.stageWaveRespawns(1, 1, 0, b) > Core.stageWaveRespawns(1, 1, 0, b - 1), 'replacement quota grows');
});

test('boss health and damage rise exponentially, cycle and party scaling stay on top, and gold upgrades grow', () => {
  const num = (name) => Number(game.match(new RegExp('const ' + name + ' = ([0-9.]+);'))[1]);
  const ctx = {
    Math, console,
    BOSS_HP_TUNE: num('BOSS_HP_TUNE'), BOSS_DMG_TUNE: num('BOSS_DMG_TUNE'),
    BOSS_HP_EXP: num('BOSS_HP_EXP'), BOSS_DMG_EXP: num('BOSS_DMG_EXP'),
    cycleHpMul: Core.cycleHpMul, cycleDmgMul: Core.cycleDmgMul
  };
  vm.createContext(ctx);
  vm.runInContext(['bossBaseHp', 'bossDmgMul'].map(n => functionSource(n)).join('\n'), ctx);
  const neutral = { hpMul: 1, dmgMul: 1, speedMul: 1 };
  for (let b = 1; b < 10; b++) {
    const r = ctx.bossBaseHp(1000, 1, neutral, null, b) / ctx.bossBaseHp(1000, 1, neutral, null, b - 1);
    assert.ok(Math.abs(r - 1.18) < 1e-3, 'boss health rises 1.18x per boss: ' + r);
    const rd = ctx.bossDmgMul(b, 1, neutral, null) / ctx.bossDmgMul(b - 1, 1, neutral, null);
    assert.ok(Math.abs(rd - 1.09) < 1e-9, 'boss damage rises 1.09x per boss: ' + rd);
  }
  assert.ok(ctx.bossBaseHp(1850, 2, neutral, null, 9) > ctx.bossBaseHp(1850, 1, neutral, null, 9), 'cycle health scales on top');
  assert.ok(ctx.bossDmgMul(9, 2, neutral, null) > ctx.bossDmgMul(9, 1, neutral, null), 'cycle damage scales on top');
  const boonCtx = boonHarness();
  const p1 = { upgrades: ['whetstone'], boonUpgrades: ['whetstone'] };
  const p3 = { upgrades: ['whetstone'], boonUpgrades: ['whetstone', 'boots', 'vigor'] };
  const one = boonCtx.statsFor(p1.upgrades, 'halvar', p1.boonUpgrades);
  const three = boonCtx.statsFor(p3.upgrades, 'halvar', p3.boonUpgrades);
  assert.ok(three.dmg > one.dmg, 'later gold upgrades hit harder with the boss index');
  assert.ok(three.hp > one.hp, 'later gold upgrades add more health');
  assert.ok(boonCtx.boonExtraPowerFor(p3) > boonCtx.BOON_UPGRADES.whetstone.power + boonCtx.BOON_UPGRADES.boots.power + boonCtx.BOON_UPGRADES.vigor.power - 1e-9, 'boss scaling counts the grown gold upgrades');
  assert.ok(boonCtx.goldUpgradeScale(1) === 1 && boonCtx.goldUpgradeScale(2) > 1 && boonCtx.goldUpgradeScale(9) > boonCtx.goldUpgradeScale(8));
  // Boon power for boss scaling still includes upgrades and synergies.
  const synP = { upgrades: ['whetstone', 'whetstone', 'fury', 'fury'], boonUpgrades: ['whetstone'] };
  const baseP = { upgrades: synP.upgrades, boonUpgrades: [] };
  const withUp = Core.boonScaleFor([synP], boonCtx.UPGRADE_BY_ID, boonCtx.boonExtraPowerFor);
  const noUp = Core.boonScaleFor([baseP], boonCtx.UPGRADE_BY_ID, boonCtx.boonExtraPowerFor);
  assert.ok(withUp.power > noUp.power, 'upgrades and synergies still add to boss scaling power');
});

test('reasonable solo and co-op builds kill every boss in a sensible time across the exponential curve', () => {
  const boonCtx = boonHarness();
  const atkCtx = {};
  vm.createContext(atkCtx);
  vm.runInContext(game.slice(game.indexOf('const ATTACKS = {'), game.indexOf('const ARENAS')), atkCtx);
  const sword = vm.runInContext('ATTACKS.sword', atkCtx);
  const bosses = (game.slice(game.indexOf('const BOSSES = ['), game.indexOf('const KILL_BONUS')).match(/\bhp: (\d+)/g) || []).slice(0, 10).map(s => Number(s.split(' ')[1]));
  assert.equal(bosses.length, 10);
  const waveSeq = ['whetstone', 'ruin', 'fury', 'bane', 'sweep', 'parry', 'vigor', 'thirst', 'wind', 'reach'];
  const goldSeq = ['whetstone', 'ruin', 'fury', 'bane', 'sweep', 'parry', 'vigor', 'thirst', 'wind'];
  function buildFor(b) {
    const upgrades = [];
    for (let i = 0; i < b * 3; i++) upgrades.push(waveSeq[i % waveSeq.length]);
    return { upgrades, boonUpgrades: goldSeq.slice(0, b) };
  }
  function dpsFor(st) {
    let dmg = 0, dur = 0;
    for (const c of [sword[0], sword[1]]) {
      dmg += c.damage * st.dmg * (1 + (st.pierce || 0));
      dur += c.dur / st.atkSpd;
    }
    const crit = 1 + st.crit * (st.critMult - 1);
    return dmg / dur * crit;
  }
  const rows = [];
  for (let b = 0; b < 10; b++) {
    const build = buildFor(b);
    const st = boonCtx.statsFor(build.upgrades, 'halvar', build.boonUpgrades);
    const scale = Core.boonScaleFor([build], boonCtx.UPGRADE_BY_ID, boonCtx.boonExtraPowerFor);
    const hp = Math.round(bosses[b] * 1.32 * Math.pow(1.18, b) * scale.hpMul);
    const dps = dpsFor(st);
    const ttk = hp / (dps * .4); // 40% melee uptime
    assert.ok(ttk >= 5 && ttk <= 90, 'boss ' + (b + 1) + ' kill time stays sensible: ' + ttk.toFixed(1) + 's');
    rows.push({ boss: b + 1, hp, dps, ttk });
  }
  for (let b = 1; b < 10; b++) assert.ok(rows[b].hp > rows[b - 1].hp, 'boss health rises every stage');
  // Co-op: identical build per player, boss HP uses the party factor; per-player time does not get worse.
  const last = buildFor(9);
  const lastSt = boonCtx.statsFor(last.upgrades, 'halvar', last.boonUpgrades);
  const soloTtk = rows[9].ttk;
  const soloDps = dpsFor(lastSt);
  for (let party = 2; party <= 4; party++) {
    const partyHp = Math.round(rows[9].hp * (1 + .65 * (party - 1)));
    const partyTtk = partyHp / (soloDps * party * .4);
    assert.ok(partyTtk <= soloTtk + 1e-9, 'co-op ' + party + ' players is no slower per player');
  }
  // Later cycles add cycle health on top; boss 10 on cycle 2 stays a fair fight.
  const cycle2Ttk = rows[9].ttk * Core.cycleHpMul(2);
  assert.ok(cycle2Ttk <= 120, 'cycle 2 boss 10 kill time stays sensible: ' + cycle2Ttk.toFixed(1) + 's');
});
