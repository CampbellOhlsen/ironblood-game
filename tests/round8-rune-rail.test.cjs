'use strict';

// ROUND 8 — Rune Rail boon / upgrade screen: palette, row colours, stat
// plates, synergy banner text and boss upgrade rows. Boon data is unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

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

function load(names, extra) {
  const ctx = Object.assign({ console, Math }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

function boonVm() {
  const ctx = { console, Math, Core, window: {}, escapeHtml: Core.escapeHtml };
  vm.createContext(ctx);
  const start = game.indexOf('const WEAPONS = {');
  const end = game.indexOf('const sameIdList');
  assert.ok(start > 0 && end > start, 'boon block found');
  vm.runInContext(game.slice(start, end), ctx);
  ctx.api = vm.runInContext('({ WEAPONS, UPGRADES, UPGRADE_BY_ID, UPGRADE_IDS, BOON_UPGRADES })', ctx);
  return ctx;
}
let boonCtx = null;
function boons() {
  if (!boonCtx) boonCtx = boonVm();
  return boonCtx;
}

function optionsCtx() {
  const ctx = boons();
  const names = [
    'upgradeCardClass', 'upgradeCardOpenHtml', 'synergyNamesForBoon', 'synergiesFinishingFor',
    'upgradeCardSynergyClass', 'upgradeFormOptionHtml', 'trialNumeral',
    'passiveNameHtml', 'passiveNowLineHtml', 'passiveOptionHtml', 'passiveUpgradeOptionHtml',
    'upgradeOptionHtml', 'boonUpgradeEffectText', 'bossUpgradeExtra', 'bossUpgradeKindHtml', 'upgradeExtraNowHtml'
  ];
  vm.runInContext(names.map(n => functionSource(n)).join('\n'), ctx);
  return ctx;
}

test('Rune Rail uses the approved palette, sizes and hard shadows on desktop and phone', () => {
  const rail = css.slice(css.indexOf('ROUND 8 — RUNE RAIL'));
  assert.ok(rail.length > 4000, 'Rune Rail CSS block exists');
  for (const hex of ['#060404', '#0a0606', '#0e0808', '#130c0c', '#1c1212', '#46372d', '#8c8377', '#8f1418', '#b5382c', '#c4402f', '#efe2c6', '#b09e84', '#d9c49b', '#fff3da']) {
    assert.ok(rail.includes(hex), 'palette colour ' + hex);
  }
  assert.match(rail, /font-family: "VT323", "Courier New", monospace;/);
  assert.match(rail, /#upgrade #upgradeKicker \{[^}]*font-size: calc\(var\(--s\) \* 1\.5625\);[^}]*color: #d9c49b;/);
  assert.match(rail, /#upgrade #upgradeTitle \{[^}]*font-size: calc\(var\(--s\) \* 4\.0625\);[^}]*color: #efe2c6;/);
  assert.match(rail, /#upgrade \.upgrade-head-right \{[^}]*text-align: right;/);
  assert.match(rail, /#upgrade \.up-chip-class \{[^}]*background: #1c1212; border: 3px solid #b5382c;/);
  assert.match(rail, /#upgrade \.up-chip-weapon \{[^}]*background: #130c0c; border: 3px solid #46372d; color: #d9c49b;/);
  assert.match(rail, /#upgrade \.up-chip-synergy \{[^}]*border: 3px solid #d9c49b; color: #d9c49b;/);
  // Row geometry at 1280x720 (--s = 12.8px): 44px key, 8px bar, 84px well, 460px values, 150x48 button, 14px gaps.
  assert.match(rail, /#upgrade \.upgrade-options \{[^}]*gap: calc\(var\(--s\) \* 1\.09375\);/);
  assert.match(rail, /#upgrade \.upgrade-card \{[^}]*flex-direction: row;[^}]*background: #130c0c;[^}]*border: 3px solid var\(--u-col, #d9c49b\);[^}]*border-radius: 0;/);
  assert.match(rail, /#upgrade \.upgrade-card\.selected,[\s\S]*?background: #1c1212;[\s\S]*?border: 3px solid var\(--u-col, #d9c49b\);[\s\S]*?box-shadow: 7px 7px 0 #000;/);
  assert.match(rail, /#upgrade \.upgrade-key \{[^}]*width: calc\(var\(--s\) \* 3\.4375\);[^}]*height: calc\(var\(--s\) \* 3\.4375\);/);
  assert.match(rail, /#upgrade \.upgrade-card\.selected \.upgrade-key,[\s\S]*?background: var\(--u-col, #d9c49b\);/);
  assert.match(rail, /#upgrade \.upgrade-bar \{[^}]*width: calc\(var\(--s\) \* \.625\);[^}]*background: var\(--u-col, #d9c49b\);/);
  assert.match(rail, /#upgrade \.upgrade-rune \{\s*flex: 0 0 auto;\s*width: calc\(var\(--s\) \* 6\.5625\);\s*height: calc\(var\(--s\) \* 6\.5625\);[^}]*background: #0a0606;\s*border: 2px solid var\(--u-col, #d9c49b\);/);
  assert.match(rail, /#upgrade \.upgrade-name \{[^}]*font-size: clamp\(24px, calc\(var\(--s\) \* 2\.65625\), 72px\);[^}]*color: #efe2c6;/);
  assert.match(rail, /#upgrade \.upgrade-values \{[^}]*flex: 0 0 calc\(var\(--s\) \* 35\.9375\);/);
  assert.match(rail, /#upgrade \.upgrade-cta \{[^}]*flex: 0 0 calc\(var\(--s\) \* 11\.71875\);[^}]*width: calc\(var\(--s\) \* 11\.71875\);[^}]*height: calc\(var\(--s\) \* 3\.75\);/);
  assert.match(rail, /#upgrade \.upgrade-card\.selected \.upgrade-cta,[\s\S]*?background: #8f1418;[\s\S]*?border: 3px solid #b5382c;/);
  assert.match(rail, /#upgrade \.upgrade-hint \{[^}]*text-align: center;/);
  // Phone 844x390 keeps three rows on screen with >= 40px tap targets and no scroll.
  const phone = rail.slice(rail.indexOf('@media (max-width: 980px), (max-height: 470px)'));
  assert.match(phone, /#upgrade \.upgrade-wrap \{[^}]*max-height: 390px;/);
  assert.match(phone, /#upgrade \.upgrade-card \{[^}]*min-height: 62px;/);
  assert.match(phone, /#upgrade \.upgrade-cta \{[\s\S]*?height: 42px;[\s\S]*?min-height: 40px;/);
  assert.match(phone, /#upgrade \.upgrade-key \{ width: 26px; height: 26px;/);
  assert.match(phone, /#upgrade \.upgrade-rune \{ width: 46px; height: 46px;/);
  assert.match(phone, /overflow: hidden;/);
  // Markup and hint copy.
  assert.match(html, /id="upgradeKicker">TRIAL I SURVIVED · TRIAL II AWAITS</);
  assert.match(html, /id="upgradeTitle">CHOOSE YOUR BOON</);
  assert.match(html, /id="upgradeSub">Pick one boon before the next lord wakes\.</);
  assert.match(html, /id="upgradeHint">PRESS 1, 2 OR 3 · OR CLICK A ROW</);
  assert.match(game, /upgradeHint\.textContent = 'PRESS 1, 2 OR 3 · OR CLICK A ROW';/);
  assert.match(rail, /#upgrade \.upgrade-card::before \{ display: none; content: none; \}/);
});

test('every row uses its boon colour from UPGRADES[].color for the bar, border, icon well and big number', () => {
  const expected = {
    whetstone: '#ffb066', fury: '#ff8a4a', boots: '#b7e36b', reach: '#7fd6ff', vigor: '#ffd166',
    wind: '#d9c8ff', thirst: '#ff7777', ruin: '#ffe27a', hide: '#a9b6bf', bane: '#ff9d5c',
    sweep: '#ffe08a', parry: '#9fd8ff', pierce: '#7ff0d0', stagger: '#ffb56a', counter: '#b7e36b',
    knockback: '#f0a35e',
    skaldsEdge: '#a9c4dc', whirlingSteel: '#a9c4dc', gungnirsShade: '#d9b566', spearGrove: '#d9b566',
    dancingAxe: '#d16a38', emberAxeRing: '#d16a38', fenrirsFang: '#c9655a', stompShockwave: '#c9655a',
    cinderEdge: '#e8612e', ashenHeart: '#e8612e', rimeTouch: '#8fd8ff', wintersGrip: '#8fd8ff',
    stormCall: '#f2c94c', thunderhead: '#f2c94c', stoneSkin: '#9fb56b', faultLine: '#9fb56b',
    tidecall: '#5fe0c8', undercurrent: '#5fe0c8'
  };
  const api = boons().api;
  const sword = api.WEAPONS.sword;
  const ctx = optionsCtx();
  assert.equal(api.UPGRADES.length, 34);
  for (const u of api.UPGRADES) {
    assert.equal(u.color, expected[u.id], u.id + ' keeps its colour');
    const out = ctx.upgradeOptionHtml(u.id, 0, { upgrades: [], upgradePick: null }, sword, false);
    // Round 23: the 16 Temper rows use the shared TEMPER family colour #e3a55e.
    const rowCol = Core.boonFamily(u.id) === 'temper' ? '#e3a55e' : u.color;
    assert.match(out, new RegExp('style="--u-col:' + rowCol + '"'), u.id + ' sets --u-col');
    assert.match(out, /class="upgrade-key">1<\/span>/, u.id + ' has key box');
    assert.match(out, /class="upgrade-bar"><\/span>/, u.id + ' has colour bar');
    assert.match(out, /class="upgrade-rune">.*?<img class="boon-img" src="assets\/icons\/boons\/.*?"/, u.id + ' keeps its existing icon');
    assert.match(out, /class="upgrade-plate-big">/, u.id + ' has stat plate big number');
    assert.match(out, /class="upgrade-cta">CHOOSE 1<\/span>/, u.id + ' has CHOOSE n button');
  }
  const rail = css.slice(css.indexOf('ROUND 8 — RUNE RAIL'));
  assert.match(rail, /#upgrade \.upgrade-bar \{[^}]*background: var\(--u-col/);
  assert.match(rail, /#upgrade \.upgrade-card \{[^}]*border: 3px solid var\(--u-col/);
  assert.match(rail, /#upgrade \.upgrade-rune \{[^}]*border: 2px solid var\(--u-col/);
  assert.match(rail, /#upgrade \.upgrade-plate-big \{[^}]*color: var\(--u-col/);
  // Weapon-specific names and stacking still come from the existing data.
  const axe = api.WEAPONS.axe;
  const un = api.WEAPONS.unarmed;
  assert.match(ctx.upgradeOptionHtml('whetstone', 0, { upgrades: ['whetstone'], upgradePick: null }, axe, false), /AXE WHETSTONE/);
  assert.match(ctx.upgradeOptionHtml('whetstone', 0, { upgrades: ['whetstone'], upgradePick: null }, un, false), /WAR PAINT/);
  const stacked = ctx.upgradeOptionHtml('whetstone', 1, { upgrades: ['whetstone'], upgradePick: null }, sword, false);
  assert.match(stacked, /TEMPER · WEAPON BOON · STACK 2 OF 3/);
});

test('stat plate shows the result value, gold label and detail line, and the current line is bold bone', () => {
  const sword = boons().api.WEAPONS.sword;
  const ctx = optionsCtx();
  // Fresh pick and second stack.
  const fresh = ctx.upgradeOptionHtml('whetstone', 0, { upgrades: [], upgradePick: null }, sword, false);
  assert.match(fresh, /class="upgrade-now">NOW NONE<\/span>/);
  assert.match(fresh, /class="upgrade-plate-big">\+25%<\/b><span class="upgrade-plate-label">WEAPON DAMAGE<\/span>/);
  assert.match(fresh, /class="upgrade-plate-detail upgrade-desc">PER STACK<\/span>/);
  const stack = ctx.upgradeOptionHtml('whetstone', 0, { upgrades: ['whetstone'], upgradePick: null }, sword, false);
  assert.match(stack, /class="upgrade-now">NOW \+25% sword damage<\/span>/);
  assert.match(stack, /class="upgrade-plate-big">\+50%<\/b><span class="upgrade-plate-label">WEAPON DAMAGE<\/span>/);
  assert.match(stack, /NOW \+25% sword damage/);
  const fury = ctx.upgradeOptionHtml('fury', 1, { upgrades: [], upgradePick: null }, sword, false);
  assert.match(fury, /class="upgrade-plate-big">\+20%<\/b><span class="upgrade-plate-label">ATTACK SPEED<\/span>/);
  const boots = ctx.upgradeOptionHtml('boots', 2, { upgrades: [], upgradePick: null }, sword, false);
  assert.match(boots, /class="upgrade-plate-big">\+15%<\/b><span class="upgrade-plate-label">MOVE SPEED<\/span>/);
  const reach = ctx.upgradeOptionHtml('reach', 0, { upgrades: [], upgradePick: null }, sword, false);
  assert.match(reach, /class="upgrade-plate-big">\+18%<\/b><span class="upgrade-plate-label">REACH<\/span>/);
  assert.match(reach, /class="upgrade-plate-detail upgrade-desc">\+12% wider swings<\/span>/);
  // Plate CSS: deep well fill, 2px boon-colour border, boon-colour big number, gold label and detail.
  const rail = css.slice(css.indexOf('ROUND 8 — RUNE RAIL'));
  assert.match(rail, /#upgrade \.upgrade-plate \{[^}]*background: #0a0606;[^}]*border: 2px solid var\(--u-col, #d9c49b\);[^}]*border-radius: 0;/);
  assert.match(rail, /#upgrade \.upgrade-plate-big \{[^}]*font-size: clamp\(22px, calc\(var\(--s\) \* 2\.34375\), 66px\);[^}]*color: var\(--u-col/);
  assert.match(rail, /#upgrade \.upgrade-plate-label \{[^}]*color: #d9c49b;/);
  assert.match(rail, /#upgrade \.upgrade-plate-detail \{[^}]*color: #d9c49b;/);
  assert.match(rail, /#upgrade \.upgrade-now \{[^}]*font-weight: 700;[^}]*color: #efe2c6;/);
});

test('synergy banner shows the caption, name, effect and coloured requirement chips, and kind lines read UNLOCKS', () => {
  assert.match(game, /grindstoneFury: 'EVERY 5TH STRIKE DEALS \+50%'/);
  assert.match(game, /SYNERGY UNLOCKED/);
  assert.match(game, /SYNERGY READY:/);
  assert.match(game, /UNLOCKS \$\{escapeHtml\(near\.map\(s => s\.name\)\.join\(' · '\)\)\}/);
  const api = boons().api;
  const ctx = boons();
  const synStart = game.indexOf('const SYNERGY_EFFECTS = {');
  const synEnd = game.indexOf('function trialNumeral');
  vm.runInContext(game.slice(synStart, synEnd) + '\n' + functionSource('synergyBannerHtml'), ctx);
  const banner = ctx.synergyBannerHtml({ id: 'grindstoneFury', name: 'GRINDSTONE FURY', req: [['whetstone', 2], ['fury', 2]] }, api.WEAPONS.sword);
  assert.match(banner, /class="synergy-banner"/);
  assert.match(banner, /class="synergy-banner-spark"[^>]*><svg viewBox="0 0 24 24"/);
  assert.match(banner, /class="synergy-banner-cap synergy-group-label">SYNERGY UNLOCKED<\/span>/);
  assert.match(banner, /class="synergy-banner-name">GRINDSTONE FURY<\/span>/);
  assert.match(banner, /class="synergy-banner-eff">EVERY 5TH STRIKE DEALS \+50%<\/span>/);
  assert.match(banner, /class="synergy-req" style="--u-col:#ffb066">SWORD WHETSTONE ×2<\/span>/);
  assert.match(banner, /class="synergy-req" style="--u-col:#ff8a4a">BERSERKER FURY ×2<\/span>/);
  assert.match(banner, /class="synergy-req-plus">\+<\/span>/);
  const rail = css.slice(css.indexOf('ROUND 8 — RUNE RAIL'));
  assert.match(rail, /#upgrade \.synergy-banner \{[^}]*border: 3px solid #d9c49b;[^}]*box-shadow: 6px 6px 0 #000;/);
  assert.match(rail, /#upgrade \.synergy-req \{[^}]*color: var\(--u-col, #d9c49b\);[^}]*border: 2px solid var\(--u-col, #d9c49b\);/);
  assert.match(rail, /#upgrade \.upgrade-kind\.finishes-synergy \{ color: #d9c49b; \}/);
  // Ready chip names the synergy a pick would complete.
  const ready = load(['upgradeSynergyReadyNames'], { synergiesFinishingFor: Core.synergiesFinishedBy });
  const lp = { upgrades: ['whetstone', 'whetstone', 'fury'], upgradeChoices: ['fury', 'boots', 'vigor'], upgradePick: null };
  assert.deepEqual(Array.from(ready.upgradeSynergyReadyNames(lp)), ['GRINDSTONE FURY']);
  // Near-finish row shows the gold UNLOCKS line in the values column; no boss scaling numbers leak into the boon UI.
  const sword = api.WEAPONS.sword;
  const near = { upgrades: ['whetstone', 'whetstone', 'fury'], upgradePick: null };
  const nearHtml = optionsCtx().upgradeOptionHtml('fury', 0, near, sword, false);
  assert.match(nearHtml, /class="upgrade-now upgrade-unlocks finishes-synergy">UNLOCKS GRINDSTONE FURY<\/span>/);
  for (const fn of ['renderUpgradeHeader', 'renderUpgradeSynergies', 'upgradeHeaderSub', 'upgradeHeaderKicker', 'upgradeOptionHtml', 'upgradeFormOptionHtml']) {
    const src = functionSource(fn);
    assert.ok(!/power bonus|boss scaling|boonScale|\+30% power/i.test(src), fn + ' shows no boss scaling numbers');
  }
});

test('boss upgrade rows show stack kind line, CURRENT line, upgraded plate and UPGRADE button', () => {
  const sword = boons().api.WEAPONS.sword;
  const ctx = optionsCtx();
  const lp = { upgrades: ['whetstone', 'whetstone', 'fury', 'ruin'], upgradePick: null };
  const whet = ctx.upgradeOptionHtml('up:whetstone', 0, lp, sword, false);
  assert.match(whet, /class="upgrade-card boon-upgrade[^"]*"/);
  assert.match(whet, /BOSS UPGRADE · YOUR ×2 STACKS/);
  assert.match(whet, /class="upgrade-now">CURRENT · \+50% sword damage<\/span>/);
  assert.match(whet, /class="upgrade-plate-big">4TH<\/b><span class="upgrade-plate-label">HIT STRIKES TWICE<\/span>/);
  assert.match(whet, /class="upgrade-plate-detail upgrade-desc upgrade-new-effect"><b class="upgrade-new-tag">UPGRADED<\/b> · \+50% WEAPON DAMAGE<\/span>/);
  assert.match(whet, /class="upgrade-cta">UPGRADE<\/span>/);
  assert.match(whet, /UPGRADE OF SWORD WHETSTONE/);
  const fury = ctx.upgradeOptionHtml('up:fury', 1, lp, sword, false);
  assert.match(fury, /BOSS UPGRADE · YOUR ×1 STACKS/);
  assert.match(fury, /class="upgrade-now">CURRENT · \+20% attack speed<\/span>/);
  assert.match(fury, /class="upgrade-plate-big">\+45%<\/b><span class="upgrade-plate-label">ATTACK SPEED<\/span>/);
  assert.match(fury, /UPGRADED<\/b> · PER STACK<\/span>/);
  const ruin = ctx.upgradeOptionHtml('up:ruin', 2, lp, sword, false);
  assert.match(ruin, /class="upgrade-plate-big">×3<\/b><span class="upgrade-plate-label">CRITICAL DAMAGE<\/span>/);
  assert.match(ruin, /BOSS UPGRADE · YOUR ×1 STACKS/);
  assert.match(ruin, /class="upgrade-cta">UPGRADE<\/span>/);
  // Boss row still keeps the key box, colour bar, icon well and values column.
  assert.match(whet, /class="upgrade-key">1<\/span>/);
  assert.match(whet, /class="upgrade-bar"><\/span>/);
  assert.match(whet, /class="upgrade-rune">/);
  assert.match(whet, /class="upgrade-values">/);
});
