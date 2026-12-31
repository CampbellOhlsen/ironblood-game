'use strict';

// Round 19: eight class passive boons (four homing projectiles, four damage
// zones), passive picker cards, halved chromatic aberration and smoother CRT
// glass warp lines.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const game = read('js/game.js');
const core = read('js/core.js');
const art = read('js/art.js');
const fxart = read('js/fxart.js');
const audio = read('js/audio.js');
const html = read('index.html');
const css = read('style.css');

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

function boonCtx() {
  const ctx = { FIGHTER_SCALE: 0.85, console, Math, Core, window: {}, escapeHtml: Core.escapeHtml,
    CLASS_BY_ID: { halvar: {}, astrid: {}, sigrun: {}, bjorn: {} } };
  vm.createContext(ctx);
  const start = game.indexOf('const WEAPONS = {');
  const end = game.indexOf('const sameIdList');
  assert.ok(start > 0 && end > start, 'boon block found');
  vm.runInContext(game.slice(start, end), ctx);
  const extra = ['upgradeCardClass', 'upgradeCardOpenHtml', 'synergyNamesForBoon', 'synergiesFinishingFor', 'upgradeCardSynergyClass', 'upgradeFormOptionHtml', 'trialNumeral', 'passiveNameHtml', 'passiveNowLineHtml', 'passiveOptionHtml', 'passiveUpgradeOptionHtml', 'upgradeOptionHtml', 'boonUpgradeEffectText', 'bossUpgradeExtra', 'bossUpgradeKindHtml', 'upgradeExtraNowHtml'];
  vm.runInContext("const TRIAL_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];\n" + extra.map(n => functionSource(n)).join('\n'), ctx);
  const api = vm.runInContext('({ WEAPONS, UPGRADES, UPGRADE_BY_ID, statsFor, applyUpgrade, applyBoonUpgrade, upgradeOptionHtml, passiveOptionHtml, passiveUpgradeOptionHtml })', ctx);
  return Object.assign(api, ctx);
}
let ctxCache = null;
function boons() { return ctxCache || (ctxCache = boonCtx()); }

const BASE = {
  skaldsEdge: { cls: 'halvar', type: 'projectile', fx: 'spell_icelance', colour: '#a9c4dc', base: { damage: 14, interval: 1.5, range: 420, knockback: 10 } },
  whirlingSteel: { cls: 'halvar', type: 'zone', fx: 'geyser', colour: '#a9c4dc', base: { damage: 5, interval: 0.7, radius: 210, knockback: 3 } },
  gungnirsShade: { cls: 'astrid', type: 'projectile', fx: 'spell_lightbolt', colour: '#d9b566', base: { damage: 6, interval: 0.7, range: 460, knockback: 5, pierces: 1 } },
  spearGrove: { cls: 'astrid', type: 'zone', fx: 'earth_spike', colour: '#d9b566', base: { damage: 26, interval: 1.6, radius: 80, knockback: 42 } },
  dancingAxe: { cls: 'sigrun', type: 'projectile', fx: 'spell_fireball', colour: '#d16a38', base: { damage: 46, interval: 3.4, range: 420, knockback: 40 } },
  emberAxeRing: { cls: 'sigrun', type: 'zone', fx: 'tornado', colour: '#d16a38', base: { damage: 15, interval: 0.9, radius: 105, knockback: 24 } },
  fenrirsFang: { cls: 'bjorn', type: 'projectile', fx: 'spell_arcanebolt', colour: '#c9655a', base: { damage: 4, interval: 0.38, range: 380, knockback: 3 } },
  stompShockwave: { cls: 'bjorn', type: 'zone', fx: 'rocks', colour: '#c9655a', base: { damage: 7, interval: 0.55, radius: 145, knockback: 14 } }
};
const FLAVOUR = {
  skaldsEdge: 'The dead still sing of steel.',
  whirlingSteel: 'A ring of honed memory.',
  gungnirsShade: 'A spear that never sleeps.',
  spearGrove: 'The ground answers her call.',
  dancingAxe: 'It returns. It always returns.',
  emberAxeRing: 'Embers remember the forge.',
  fenrirsFang: 'The wolf hunts without you.',
  stompShockwave: 'The earth flinches first.'
};

test('eight passive boons have the exact base stats, class colours, flavours and only own-class weight 3', () => {
  assert.equal(Core.PASSIVE_BOON_IDS.length, 8);
  const byClass = { halvar: [], astrid: [], sigrun: [], bjorn: [] };
  for (const id of Core.PASSIVE_BOON_IDS) {
    const def = Core.PASSIVE_BOONS[id];
    assert.equal(def.id, id);
    assert.ok(BASE[id], id + ' expected id');
    const e = BASE[id];
    assert.equal(def.classId, e.cls, id + ' class');
    assert.equal(def.type, e.type, id + ' type');
    assert.equal(def.fx, e.fx, id + ' fx strip');
    assert.equal(def.color, e.colour, id + ' class colour');
    assert.equal(def.flavour, FLAVOUR[id], id + ' flavour line');
    assert.deepEqual(JSON.parse(JSON.stringify(def.base)), e.base, id + ' base stats');
    assert.equal(Core.passiveBoonIs(id), true);
    assert.equal(Core.passiveBoonIs('fury'), false);
    assert.equal(Core.passiveBoonIs('__proto__'), false);
    byClass[e.cls].push(id);
  }
  for (const cls of Object.keys(byClass)) {
    assert.equal(byClass[cls].length, 2, cls + ' has two passives');
    const types = byClass[cls].map(id => BASE[id].type).sort();
    assert.deepEqual(types, ['projectile', 'zone'], cls + ' has one projectile and one zone');
    const own = Core.BOON_POOLS[cls].own;
    for (const id of byClass[cls]) {
      assert.equal(own.filter(e => e[0] === id && e[1] === 3).length, 1, id + ' own weight 3');
    }
  }
  for (const cls of Object.keys(Core.BOON_POOLS)) {
    for (const id of Core.PASSIVE_BOON_IDS) {
      const inOwn = Core.BOON_POOLS[cls].own.some(e => e[0] === id);
      assert.equal(inOwn, BASE[id].cls === cls, id + ' only in ' + BASE[id].cls + ' pool, checked ' + cls);
      assert.equal(Core.BOON_POOLS[cls].common.includes(id), false, id + ' never common');
    }
  }
  // Stack formulas: damage base*(1+.4*(s-1)); interval base*max(.4,1-.12*(s-1));
  // radius base*(1+.07*(s-1)); knockback base*(1+.10*(s-1)).
  for (const id of Core.PASSIVE_BOON_IDS) {
    const b = BASE[id].base;
    for (const s of [1, 2, 3, 4, 8]) {
      const st = Core.passiveBoonStats(id, s);
      assert.ok(Math.abs(st.damage - b.damage * (1 + 0.40 * (s - 1))) < 1e-9, id + ' damage stack ' + s);
      assert.ok(Math.abs(st.interval - b.interval * Math.max(0.40, 1 - 0.12 * (s - 1))) < 1e-9, id + ' interval stack ' + s);
      assert.ok(Math.abs(st.knockback - b.knockback * (1 + 0.10 * (s - 1))) < 1e-9, id + ' knockback stack ' + s);
      if (b.radius) assert.ok(Math.abs(st.radius - b.radius * (1 + 0.07 * (s - 1))) < 1e-9, id + ' radius stack ' + s);
      else assert.equal(st.radius, undefined, id + ' has no zone radius');
      assert.equal(st.pierces, b.pierces || 0, id + ' pierce count constant');
      assert.equal(st.type, BASE[id].type);
      assert.equal(st.color, BASE[id].colour);
    }
  }
  const many = Core.passiveBoonStats('fenrirsFang', 20);
  assert.ok(Math.abs(many.interval - 0.38 * 0.40) < 1e-9, 'interval stops at 40% of base');
  const api = boons();
  const st = api.statsFor(['skaldsEdge', 'whirlingSteel'], 'halvar', []);
  assert.equal(st.passiveProjectile.id, 'skaldsEdge');
  assert.equal(st.passiveZone.id, 'whirlingSteel');
  assert.equal(st.passiveStacks.skaldsEdge.stacks, 1);
  assert.equal(st.passiveStacks.whirlingSteel.stacks, 1);
});

test('passive cards carry only the gold PASSIVE tag, kind, flavour, stack numeral, NOW line and next-stack plate', () => {
  const api = boons();
  const sword = api.WEAPONS.sword;
  // Fresh Skald's Edge: no numeral, no NOW line; next stack from the formula.
  const fresh = api.upgradeOptionHtml('skaldsEdge', 0, { upgrades: [], upgradePick: null }, sword, false);
  assert.match(fresh, /class="upgrade-card passive-card[^"]*"/, 'reuses the live upgrade row');
  assert.match(fresh, /style="--u-col:#a9c4dc"/, 'class colour on the row');
  assert.match(fresh, /SKALD&#39;S EDGE/, 'name (HTML-escaped apostrophe)');
  assert.equal(/upgrade-passive-tag|upgrade-stack-num/.test(fresh), false, 'fresh Art row has no PASSIVE tag and no stack numeral');
  assert.equal(/upgrade-now/.test(fresh), false, 'no NOW line when not owned');
  assert.match(fresh, /ART · HOMING PROJECTILE · NEW/, 'family kind line');
  assert.match(fresh, /The dead still sing of steel\./, 'flavour line');
  assert.match(fresh, /upgrade-plate-big">14<\/b>/, 'offered stack damage big number');
  assert.match(fresh, /DMG · EVERY 1\.5 S/, 'plate label');
  assert.match(fresh, /KNOCKBACK 10 · NEXT 19\.6 DMG · 1\.32 S · KD 11/, 'projectile detail and next stack');
  assert.match(fresh, /upgrade-cta">CHOOSE 1</, 'CTA');
  // Owned Whirling Steel (offered stack 2): numeral II, NOW line, next stack.
  const owned = api.upgradeOptionHtml('whirlingSteel', 1, { upgrades: ['whirlingSteel'], upgradePick: null }, sword, false);
  assert.match(owned, /WHIRLING STEEL <i class="upgrade-plus upgrade-stack-num"[^>]*>II<\/i>/, 'stack numeral II after name');
  assert.equal(/upgrade-passive-tag/.test(owned), false, 'no PASSIVE tag on Art rows');
  assert.match(owned, /upgrade-now">NOW: 5 DMG · 0\.7 S · RADIUS 210</, 'NOW line shows current stack');
  assert.match(owned, /upgrade-plate-big">7<\/b>/, 'offered stack 2 damage');
  assert.match(owned, /DMG · EVERY 0\.62 S/, 'stack 2 interval');
  assert.match(owned, /RADIUS 225 · KNOCKBACK 3\.3 · NEXT 9 DMG · 0\.53 S/, 'zone detail with next stack');
  assert.match(owned, /ART · DAMAGE ZONE · STACK 2 OF 3/, 'zone kind line');
  assert.match(owned, /A ring of honed memory\./, 'zone flavour');
  assert.match(owned, /style="--u-col:#a9c4dc"/);
  assert.match(owned, /upgrade-cta">CHOOSE 2</);
  // Stack 3 shows III and follows the formulas for the offered and next stack.
  const third = api.upgradeOptionHtml('whirlingSteel', 0, { upgrades: ['whirlingSteel', 'whirlingSteel'], upgradePick: null }, sword, false);
  assert.match(third, /upgrade-stack-num"[^>]*>III<\/i>/, 'stack numeral III');
  assert.match(third, /upgrade-now">NOW: 7 DMG · 0\.62 S · RADIUS 225</, 'NOW stack 2');
  assert.match(third, /upgrade-plate-big">9<\/b>/, 'stack 3 damage 5*1.8=9');
  assert.match(third, /DMG · EVERY 0\.53 S/, 'stack 3 interval 0.532 -> 0.53');
  assert.match(third, /RADIUS 239 · KNOCKBACK 3\.6 · NEXT 11 DMG · 0\.45 S/, 'stack 3 detail and stack 4 next');
  // Every passive has its kind, flavour and class colour.
  const expected = {
    skaldsEdge: ['#a9c4dc', 'HOMING PROJECTILE', 'The dead still sing of steel.'],
    whirlingSteel: ['#a9c4dc', 'DAMAGE ZONE', 'A ring of honed memory.'],
    gungnirsShade: ['#d9b566', 'HOMING PROJECTILE', 'A spear that never sleeps.'],
    spearGrove: ['#d9b566', 'DAMAGE ZONE', 'The ground answers her call.'],
    dancingAxe: ['#d16a38', 'HOMING PROJECTILE', 'It returns. It always returns.'],
    emberAxeRing: ['#d16a38', 'DAMAGE ZONE', 'Embers remember the forge.'],
    fenrirsFang: ['#c9655a', 'HOMING PROJECTILE', 'The wolf hunts without you.'],
    stompShockwave: ['#c9655a', 'DAMAGE ZONE', 'The earth flinches first.']
  };
  for (const id of Core.PASSIVE_BOON_IDS) {
    const out = api.upgradeOptionHtml(id, 0, { upgrades: [], upgradePick: null }, sword, false);
    const [col, kind, flavour] = expected[id];
    assert.match(out, new RegExp('style="--u-col:' + col + '"'), id + ' class colour');
    assert.match(out, new RegExp('ART · ' + kind), id + ' kind line');
    assert.ok(out.includes(flavour), id + ' flavour line');
    assert.match(out, /assets\/icons\/boons\/.*?\.png/, id + ' icon in rune well');
    assert.match(out, /upgrade-plate-big">/, id + ' value plate');
  }
  const gung = api.upgradeOptionHtml('gungnirsShade', 0, { upgrades: [], upgradePick: null }, sword, false);
  assert.match(gung, /PIERCES 1 · KNOCKBACK 5 · NEXT 8\.4 DMG · 0\.62 S/);
  assert.equal(/KD /.test(gung), false, 'Gungnir plate omits KD next');
  // Normal boons are unchanged: no PASSIVE tag, numeral or passive card class.
  const fury = api.upgradeOptionHtml('fury', 2, { upgrades: ['fury'], upgradePick: null }, sword, false);
  assert.equal(/passive-card|upgrade-passive-tag|upgrade-stack-num/.test(fury), false, 'normal row has no passive additions');
  assert.match(fury, /NOW /, 'normal NOW line unchanged');
  assert.match(fury, /BERSERKER FURY/);
  // Chosen row keeps the real CHOSEN CTA and selected style.
  const chosen = api.upgradeOptionHtml('skaldsEdge', 0, { upgrades: [], upgradePick: 'skaldsEdge' }, sword, false);
  assert.match(chosen, /class="upgrade-card chosen passive-card[^"]*"/);
  assert.match(chosen, /upgrade-cta">CHOSEN</);
});

test('passive boss upgrades add one stack, stay repeatable and follow the stack formulas', () => {
  const api = boons();
  const p = { upgrades: ['skaldsEdge'], boonUpgrades: [], classId: 'halvar', stats: null, maxHp: 100, hp: 100, dead: false };
  p.stats = api.statsFor(p.upgrades, p.classId, p.boonUpgrades);
  api.applyUpgrade(p, 'up:skaldsEdge');
  assert.deepEqual(JSON.parse(JSON.stringify(p.upgrades)), ['skaldsEdge', 'skaldsEdge'], 'boss upgrade adds a stack in upgrades');
  assert.deepEqual(JSON.parse(JSON.stringify(p.boonUpgrades)), [], 'passives never go into boonUpgrades');
  assert.equal(p.stats.passiveProjectile.stacks, 2);
  assert.ok(Math.abs(p.stats.passiveProjectile.damage - 19.6) < 1e-9);
  api.applyUpgrade(p, 'up:skaldsEdge');
  assert.equal(p.stats.passiveProjectile.stacks, 3, 'a second boss upgrade adds a third stack');
  assert.ok(Math.abs(p.stats.passiveProjectile.damage - 25.2) < 1e-9);
  // Boss offer list keeps passives available after they were upgraded, and still hides normal upgraded boons.
  const upBy = {};
  for (const id of Core.PASSIVE_BOON_IDS) upBy[id] = { passive: true };
  upBy.whetstone = {}; upBy.fury = {};
  const ctx = { FIGHTER_SCALE: 0.85, console, Math, Core, UPGRADE_BY_ID: upBy };
  vm.createContext(ctx);
  vm.runInContext(functionSource('bossUpgradeOfferable') + '\n' + functionSource('bossUpgradeChoicesFor'), ctx);
  const holder = { classId: 'halvar', upgrades: ['skaldsEdge', 'skaldsEdge', 'whetstone'], boonUpgrades: ['whetstone'] };
  for (let i = 0; i < 20; i++) {
    const ups = ctx.bossUpgradeChoicesFor(holder);
    assert.ok(ups.includes('up:skaldsEdge'), 'passive boss upgrade stays repeatable');
    assert.equal(ups.includes('up:whetstone'), false, 'normal upgraded boon is not offered again');
    assert.equal(new Set(ups).size, ups.length);
  }
  // Boss passive card shows the next stack and its actual formula values.
  const up = api.upgradeOptionHtml('up:skaldsEdge', 0, { upgrades: ['skaldsEdge'], upgradePick: null }, api.WEAPONS.sword, false);
  assert.match(up, /passive-upgrade/);
  assert.match(up, /passive-card/);
  assert.match(up, /SKALD&#39;S EDGE <i class="upgrade-plus upgrade-stack-num"[^>]*>II<\/i> <i class="upgrade-plus upgrade-passive-tag">PASSIVE<\/i> <i class="upgrade-plus">UPGRADED<\/i>/, 'boss passive card shows stack numeral and PASSIVE tag');
  assert.match(up, /ADD ONE STACK/);
  assert.match(up, /CURRENT · 14 DMG · 1\.5 S · KNOCKBACK 10/);
  assert.match(up, /KNOCKBACK 11 · NEXT 25\.2 DMG · 1\.14 S · KD 12/);
});

test('passive icons are 32 x 32 PNGs in the boon icon style; passive sounds reuse quiet existing SFX', () => {
  for (const id of Core.PASSIVE_BOON_IDS) {
    const rel = 'assets/icons/boons/' + id + '.png';
    assert.ok(fs.existsSync(path.join(root, rel)), rel + ' exists');
    const buf = fs.readFileSync(path.join(root, rel));
    assert.equal(buf.slice(1, 4).toString('ascii'), 'PNG', rel + ' is a PNG');
    assert.equal(buf.readUInt32BE(16), 32, rel + ' width 32');
    assert.equal(buf.readUInt32BE(20), 32, rel + ' height 32');
  }
  assert.match(audio, /passiveFire: \{ file: 'sfx\/swing\.mp3', gain: 0\.16/);
  assert.match(audio, /passiveTick: \{ file: 'sfx\/menuClick\.mp3', gain: 0\.10/);
  assert.match(audio, /passiveHit: \{ file: 'sfx\/enemyHit\.mp3', gain: 0\.15/);
  for (const f of ['swing.mp3', 'menuClick.mp3', 'enemyHit.mp3']) {
    assert.ok(fs.existsSync(path.join(root, 'assets/audio/sfx', f)), 'licensed SFX file exists: ' + f);
  }
  // Every passive event goes through Sound.sfx so the volume/mute settings apply.
  assert.match(game, /Sound\.sfx\('passiveFire'/);
  assert.match(game, /Sound\.sfx\('passiveTick'/);
  assert.match(game, /Sound\.sfx\('passiveHit'/);
});

test('passive simulation keeps fixed pools, scaled hitbox, 0.40 zone squash, knockback, pierce and the draw order', () => {
  assert.match(game, /const PASSIVE_PROJ_MAX = 32, PASSIVE_ZONE_MAX = 8, PASSIVE_HIT_R = 16 \* FIGHTER_SCALE, PASSIVE_DRAW_LIFT = 52 \* FIGHTER_SCALE, PASSIVE_ZONE_GY = 0\.40;/);
  assert.match(core, /PASSIVE_BOONS/);
  // Projectile spawns in front of the player and homes; Gungnir gets one extra pierce; hits die otherwise.
  assert.match(game, /function passiveSpawnPoint\(p, ang\)[\s\S]*?\* 26/);
  assert.match(game, /pr\.pierceLeft = ps\.pierces \|\| 0/);
  assert.match(game, /function passiveProjectileApplyHit\(pr, owner, hit\) \{[\s\S]*?if \(pr\.pierceLeft <= 0\) return true;[\s\S]*?pr\.pierceLeft--;[\s\S]*?pr\.target = passiveProjectileRetarget\(pr, owner\);/);
  assert.match(game, /if \(hit === boss\) passiveDamageBoss\(owner, hit, pr\.damage, pr\.knockback, true\);\s*else passiveDamageEnemy\(owner, hit, pr\.damage, pr\.knockback, true\);/);
  // Knockback goes through the shared push system and Ramshead's st.knockback bonus.
  assert.match(game, /function passiveKnockback\(p, target, kb, isBoss\) \{[\s\S]*?\(1 \+ \(st\.knockback \|\| 0\)\)[\s\S]*?pushTargetFromPoint\(p, target, dist\);/);
  assert.match(game, /passiveZoneContains\(p, pz, e\.x, e\.y, e\.r \|\| 20\)/);
  assert.match(game, /passiveZoneContains\(p, pz, b\.x, b\.y, pad\)/);
  // Zone tick pulses and follows the player; reduced motion drops the pulse in art.
  assert.match(game, /p\.passiveZonePulse = 1;\s*tickPassiveZone\(p, pz\);/);
  assert.match(game, /v\.owner = p\.netId; v\.id = pz\.id; v\.x = p\.x; v\.y = p\.y;/);
  assert.match(art, /const pulse = calm \? 0 : clamp\(z\.pulse \|\| 0, 0, 1\);/);
  assert.match(art, /const gy = \.40, r = look\.r/);
  assert.match(art, /passiveZoneBladeMarks|passiveZoneSpearMarks|passiveZoneAxeMarks|passiveZoneCrackMarks/);
  // Projectile fx: real 32x32 nearest sprite, cached palette map for Fenrir's crimson tint.
  // Round 23: each element touching the owner's runes adds one coloured tint and a small trail.
  assert.match(fxart, /function drawPassiveProjectile\(c, p\) \{[\s\S]*?c\.imageSmoothingEnabled = false;[\s\S]*?c\.drawImage\(sheet, f \* sh\.fw, 0, sh\.fw, sh\.fh, -16, -16, 32, 32\);/);
  assert.match(fxart, /const sheet = sheetFor\(id, p\.tint \|\| null\);/);
  assert.match(functionSource('drawPassiveProjectile', fxart), /drawPassiveElementTrail\(c, p, ang\)/);
  assert.match(functionSource('drawPassiveProjectile', fxart), /drawPassiveElementAura\(c, p\)/);
  assert.match(functionSource('drawPassiveElementTrail', fxart), /els\.length/);
  assert.match(functionSource('drawPassiveElementAura', fxart), /passiveElementLook\(p, i\)/);
  // Render order: zones on the floor under blood/markers/fighters; projectiles after fighters; arena tint after all.
  const ground = functionSource('drawGroundLayer');
  assert.ok(ground.indexOf('drawPassiveZone') < ground.indexOf('drawGroundBlood'), 'zones under ground blood');
  assert.ok(ground.indexOf('drawPassiveZone') < ground.indexOf('drawTelegraph'), 'zones under markers');
  const overlay = functionSource('drawOverlayLayer');
  assert.ok(overlay.indexOf('drawPassiveProjectile') >= 0, 'projectiles in overlay');
  const render = functionSource('render');
  assert.ok(render.indexOf('drawFighterLayer') < render.indexOf('drawOverlayLayer'), 'overlay projectiles after fighters');
  assert.ok(render.indexOf('drawOverlayLayer') < render.indexOf('drawArenaTint'), 'arena tint covers projectiles and zones');
  // Host-authoritative snapshots carry both passive lists and guest apply rebuilds them.
  assert.match(game, /if \(passiveProjectiles\.length\) s\.pp = passiveProjectiles\.map\(snapPassiveProjectile\);/);
  assert.match(game, /if \(passiveZones\.length\) s\.pz = passiveZones\.map\(snapPassiveZone\);/);
  assert.match(game, /applySnapshotPassiveProjectiles\(s\.pp\);/);
  assert.match(game, /applySnapshotPassiveZones\(s\.pz\);/);
  assert.match(game, /function applySnapshotPassiveZones\(pz\) \{[\s\S]*?k\.color = Core\.PASSIVE_BOONS\[id\]\.color;/);
  // Passive output counts toward damage/score through the normal scoring + damage record path.
  assert.match(game, /function passiveDamageEnemy\(p, e, dmg, kb, heavy\) \{[\s\S]*?scoreMeleeHit\(d, 4\);[\s\S]*?recordPlayerDamage\(p, dealt\);/);
  assert.match(game, /function passiveDamageBoss\(p, b, dmg, kb, heavy\) \{[\s\S]*?bossTransformDamage\(b, Math\.max\(1, Math\.round\(dmg\)\)\)[\s\S]*?recordPlayerDamage\(p, dealt\);/);
  // Stage and boss resets clear passive state.
  assert.match(game, /function clearPassiveEffects\(\) \{[\s\S]*?clearPassiveProjectiles\(\);[\s\S]*?passiveZones\.length = 0;/);
  // A boss kill from a passive hit defers the pool clear to the end of the tick (no duplicate release or stale view).
  assert.match(game, /function clearPassivesOnBossDeath\(\) \{[\s\S]*?if \(passiveTickActive\) \{ passiveClearPending = true; return; \}[\s\S]*?clearPassiveEffectsNow\(\);/);
  assert.match(game, /if \(game\.state !== 'playing' \|\| \(boss && boss\.state === 'dying'\)\) \{ passiveZones\.length = 0; return; \}/);
  assert.match(game, /math.min\(4096, finiteOr\(z\.r, 80\)\)/i);
  // Zone art is clipped to the arena floor so the ring never draws over the rim.
  assert.match(art, /function drawPassiveZone\(c, z, t\) \{[\s\S]*?c\.ellipse\(ARENA\.cx, ARENA\.cy, ARENA\.rx, ARENA\.ry, 0, 0, TAU\);\s*c\.clip\(\);/);
  // Boss passive rows share the passive-card phone rules and show PASSIVE + stack numeral.
  assert.match(game, /' boon-upgrade passive-card passive-upgrade family-art'/);
  assert.match(css, /#upgrade \.upgrade-card\.passive-upgrade \.upgrade-name/);
  assert.match(css, /#upgrade \.upgrade-card\.passive-upgrade \.upgrade-plate-detail/);
});

test('chromatic aberration is cut to 0.075% with zero centre, reduced motion half and unchanged toggle', () => {
  assert.match(game, /const FRINGE_MAX_SPLIT = 0\.00075;/);
  const filter = /<filter id="ibFringeFilter"[\s\S]*?<\/filter>/.exec(html);
  assert.ok(filter, 'fringe filter exists');
  const scales = Array.from(filter[0].matchAll(/id="ibFringe(?:Red|Blue)"[^>]*scale="([^"]+)"/g)).map(m => m[1]);
  assert.deepEqual(scales, ['0.96', '-0.96'], '1280-wide edge split is 0.96 px (0.075% of 1280)');
  assert.equal(/feGaussianBlur|blur\(/.test(filter[0]), false, 'no blur in the fringe filter');
  assert.equal(/@keyframes[^{]*fringe|fringe[A-Za-z-]*burst/i.test(css + game), false, 'no fringe bursts');
  assert.match(html, /id="fringeToggle"/, 'fringe on/off toggle unchanged');
  assert.match(game, /function initFringeToggle\(\) \{ bindFxToggle\('fringeToggle', 'fringe', reflectFringeOverlay\); \}/);
  const canvasStore = {};
  const fakeCanvas = {
    width: 0, height: 0,
    getContext() { return { createImageData(w, h) { const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; canvasStore.img = img; return img; }, putImageData(img) { canvasStore.pasted = img; } }; },
    toDataURL() { return 'data:image/png;base64,FRINGE'; }
  };
  const els = {};
  const mk = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, setAttributeNS(ns, k, v) { this.attrs[k] = String(v); } });
  for (const id of ['ibFringeMap', 'ibFringeRed', 'ibFringeBlue', 'ibFringeFilter']) els[id] = mk();
  const body = { classList: { set: {}, add(c) { this.set[c] = 1; }, contains(c) { return !!this.set[c]; } } };
  let calm = false;
  const c2 = { FIGHTER_SCALE: 0.85,
    Math, console,
    window: { innerWidth: 1280, innerHeight: 720, matchMedia() { return { matches: calm, addEventListener() {} }; } },
    document: { body, createElement() { return fakeCanvas; }, getElementById(id) { return els[id] || null; } }
  };
  vm.createContext(c2);
  vm.runInContext('const FRINGE_MAX_SPLIT = 0.00075;\n' + ['fringeReducedMotion', 'fringeSplitScale', 'fringeMapDataUrl', 'updateFringeFilter'].map(n => functionSource(n)).join('\n'), c2);
  assert.equal(c2.updateFringeFilter(), true);
  assert.equal(els.ibFringeRed.attrs.scale, '0.96');
  assert.equal(els.ibFringeBlue.attrs.scale, '-0.96');
  assert.equal(els.ibFringeFilter.attrs['data-split'], '0.96');
  calm = true;
  assert.equal(c2.updateFringeFilter(), true);
  assert.equal(els.ibFringeRed.attrs.scale, '0.48', 'reduced motion = half of 0.96 at 1280');
  assert.equal(els.ibFringeBlue.attrs.scale, '-0.48');
  calm = false;
  c2.window.innerWidth = 844; c2.window.innerHeight = 390;
  assert.equal(c2.updateFringeFilter(), true);
  assert.equal(els.ibFringeRed.attrs.scale, '0.63', '844 wide = 0.075% of 844');
  c2.window.innerWidth = 2560; c2.window.innerHeight = 1440;
  assert.equal(c2.updateFringeFilter(), true);
  assert.equal(els.ibFringeRed.attrs.scale, '1.92');
  const d = canvasStore.pasted.data, w = canvasStore.pasted.width, h = canvasStore.pasted.height;
  const centre = ((Math.floor(h / 2) * w) + Math.floor(w / 2)) * 4;
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(d[centre + k] - 128) <= 1, 'zero displacement at centre');
  assert.ok(d[0] < 128 && d[(Math.floor(h / 2) * w + w - 1) * 4] > 128, 'edges pull outward');
});

test('glass warp keeps its strength but encodes the full 8-bit range at 640x360 for smooth straight lines', () => {
  assert.equal(Core.GLASS_K, 0.008);
  assert.equal(Core.GLASS_K4, 0.008);
  assert.equal(Core.GLASS_RADIUS, 40);
  assert.equal(Core.GLASS_BEZEL, 4);
  assert.match(game, /const GLASS_MAP_W = 640, GLASS_MAP_H = 360, GLASS_MAP_RANGE = 64;/);
  assert.match(html, /<feDisplacementMap id="ibGlassDispWB" in="SourceGraphic" in2="map" scale="64"/);
  assert.match(html, /<feDisplacementMap id="ibGlassDispW" in="SourceGraphic" in2="map" scale="64"/);
  assert.match(html, /<feDisplacementMap id="ibGlassDispWB"[^>]*edgeMode="duplicate"/);
  let maxDx = 0, maxDy = 0;
  for (let y = 0; y <= 720; y += 4) {
    for (let x = 0; x <= 1280; x += 4) {
      const s = Core.glassWarpPoint(x, y, 1280, 720);
      maxDx = Math.max(maxDx, Math.abs(s[0] - x));
      maxDy = Math.max(maxDy, Math.abs(s[1] - y));
    }
  }
  assert.ok(Math.abs(maxDx - 31.65) < 0.2, 'warp strength unchanged at ~31.66 px logical');
  assert.ok(Math.abs(maxDy - 19.30) < 0.2, 'vertical warp strength unchanged at ~19.30 px logical');

  let pasted = null;
  const fakeCanvas = {
    width: 0, height: 0,
    getContext() { return { createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }, putImageData(img) { pasted = img; } }; },
    toDataURL() { return 'data:image/png;base64,GLASS'; }
  };
  const els = {};
  for (const id of ['ibGlassWarpBloom', 'ibGlassWarp', 'ibGlassBloom', 'ibGlassMapWB', 'ibGlassMapW', 'ibGlassMapB', 'ibGlassDispWB', 'ibGlassDispW', 'ibGlassBlurWB', 'ibGlassBlurB', 'glassFrame']) {
    els[id] = { attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, setAttributeNS(ns, k, v) { this.attrs[k] = String(v); } };
  }
  const body = { classList: { set: {}, add(c) { this.set[c] = 1; }, contains(c) { return !!this.set[c]; } } };
  const ctx = { FIGHTER_SCALE: 0.85,
    console, Math, Core,
    document: { body, createElement() { return fakeCanvas; }, getElementById(id) { return els[id] || null; } },
    window: { innerWidth: 1280, innerHeight: 720 }
  };
  vm.createContext(ctx);
  const names = ['glassByte', 'glassMapScale', 'glassPostMapDataUrl', 'setGlassFilter', 'updateGlassPost'];
  vm.runInContext('const GLASS_MAP_W = 640, GLASS_MAP_H = 360, GLASS_MAP_RANGE = 64;\n' + names.map(n => functionSource(n)).join('\n'), ctx);
  assert.equal(ctx.updateGlassPost(), true);
  assert.equal(els.ibGlassDispWB.attrs.scale, '64.000');
  assert.equal(els.ibGlassDispW.attrs.scale, '64.000');
  assert.equal(pasted.width, 640);
  assert.equal(pasted.height, 360);
  const data = pasted.data, W = 640, H = 360, disp = 64;
  const off = (x, y) => {
    const i = (y * W + x) * 4;
    return { dx: (data[i] - 127.5) / 255 * disp, dy: (data[i + 1] - 127.5) / 255 * disp, b: data[i], g: data[i + 1] };
  };
  let minByte = 255, maxByte = 0, maxErrX = 0, maxErrY = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const p = off(x, y);
      minByte = Math.min(minByte, p.b, p.g);
      maxByte = Math.max(maxByte, p.b, p.g);
      const lx = (x + 0.5) / W * 1280, ly = (y + 0.5) / H * 720;
      const s = Core.glassWarpPoint(lx, ly, 1280, 720);
      maxErrX = Math.max(maxErrX, Math.abs(p.dx - (s[0] - lx)));
      maxErrY = Math.max(maxErrY, Math.abs(p.dy - (s[1] - ly)));
    }
  }
  assert.ok(minByte <= 6 && maxByte >= 249, 'full 8-bit range used: ' + minByte + '..' + maxByte);
  assert.ok(maxErrX < 0.26 && maxErrY < 0.26, 'map reconstructs the barrel offset to sub-pixel precision');
  const centre = off(320, 180);
  assert.ok(Math.abs(centre.dx) < 0.13 && Math.abs(centre.dy) < 0.13, 'centre displacement stays ~zero');
  // Straight-line smoothness probe: a vertical line's sampled source x changes smoothly down the screen.
  for (const lx of [72, 140, 640, 1140, 1208]) {
    let worst = 0, prev = null, prev2 = null;
    for (let ly = 60; ly <= 660; ly += 2) {
      const mx = Math.min(W - 1, Math.floor(lx / 1280 * W));
      const my = Math.min(H - 1, Math.floor(ly / 720 * H));
      const p = off(mx, my);
      const srcX = lx + p.dx;
      if (prev2 !== null) worst = Math.max(worst, Math.abs(srcX - 2 * prev + prev2));
      prev2 = prev; prev = srcX;
    }
    assert.ok(worst <= 0.55, 'straight vertical line at x=' + lx + ' stays smooth (max second step ' + worst.toFixed(3) + ' px)');
  }
  let maxAdj = 0;
  for (let y = 40; y < 320; y += 8) {
    for (let x = 48; x < 592; x++) {
      const a = off(x, y), b = off(x + 1, y);
      maxAdj = Math.max(maxAdj, Math.abs(b.dx - a.dx), Math.abs(b.dy - a.dy));
    }
  }
  assert.ok(maxAdj < 0.6, '640x360 map varies smoothly between neighbour pixels (' + maxAdj.toFixed(3) + ' px)');
  ctx.window.innerWidth = 844; ctx.window.innerHeight = 390;
  ctx.updateGlassPost();
  assert.equal(els.ibGlassDispWB.attrs.scale, (64 * 844 / 1280).toFixed(3));
  assert.equal(els.ibGlassMapWB.attrs.width, '844');
  assert.equal(els.ibGlassMapWB.attrs.height, '390');
});
