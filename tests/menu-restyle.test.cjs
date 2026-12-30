'use strict';

// Pixel menu restyle: approved mockup copy, layout order, palette, local
// VT323 font, crest logo asset, overlays and phone-landscape / desktop sizing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const pixelCss = css.slice(css.indexOf('PIXEL SAGA MENU RESTYLE'));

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

function fakeEl(hidden) {
  const classes = new Set(hidden ? ['hidden'] : []);
  return {
    textContent: '', innerHTML: '',
    classList: {
      toggle(c, on) { if (on === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); } else if (on) classes.add(c); else classes.delete(c); },
      add(c) { classes.add(c); }, remove(c) { classes.delete(c); }, contains(c) { return classes.has(c); }
    },
    setAttribute() {}, getAttribute() { return null; }
  };
}

test('menu first screen and setup screen carry the approved pixel mockup copy and order', () => {
  const menuStart = html.indexOf('<section class="screen" id="menu"');
  const menuEnd = html.indexOf('</section>', menuStart);
  assert.ok(menuStart > 0 && menuEnd > menuStart);
  const menu = html.slice(menuStart, menuEnd);
  assert.match(html, /<img class="menu-emblem" src="assets\/logo-1024\.png" alt="Ironblood crest" width="1024" height="1024"/);
  for (const text of [
    'IRONBLOOD', 'A GRIM VIKING BOSS RUSH', '10 LORDS · 5 ARENAS · 4 VIKINGS',
    'MAIN MENU', 'CHOOSE YOUR PATH', 'SOLO SAGA', 'THE FULL RUN', 'MULTIPLAYER', 'PVP · CO-OP',
    'LEADERBOARD', 'HOW TO FIGHT', 'YOUR VIKING NAME',
    'FORGE YOUR VIKING', '1 · CHOOSE YOUR CLASS', '2 · CHOOSE YOUR DIFFICULTY', 'EASY', 'NORMAL', 'HARD',
    'BEGIN THE SAGA', 'BACK', 'ESC TO GO BACK · CLASS AND DIFFICULTY ARE SAVED ON THIS DEVICE',
    'REPLAY A DEFEATED BOSS'
  ]) assert.ok(menu.includes(text), 'menu includes ' + text);
  assert.match(menu, /Sign in with Discord/i);
  assert.ok(html.includes('id="audioToggle"') && html.includes('id="bloodToggle"') && html.includes('aria-label="Sound"') && html.includes('aria-label="Blood"'), 'sound and blood toggles are present in the settings panel');
  // Mode first; class and difficulty stay hidden until a mode is chosen.
  const modePos = menu.indexOf('id="modePick"');
  const setupPos = menu.indexOf('id="menuSetup"');
  const classPos = menu.indexOf('id="classPick"');
  const diffPos = menu.indexOf('id="diffPick"');
  assert.ok(modePos > 0 && setupPos > modePos && classPos > setupPos && diffPos > classPos);
  assert.match(menu, /class="menu-setup hidden" id="menuSetup"/);
  // Replay box sits under solo and the four class cards keep exact roles and notes.
  assert.match(menu, /id="replayBox"/);
  assert.match(game, /id: 'halvar', role: 'SWORD', note: 'Balanced blade, wide sweep'/);
  assert.match(game, /id: 'astrid', role: 'SPEAR', note: 'Long reach, piercing thrust'/);
  assert.match(game, /id: 'sigrun', role: 'DOUBLE AXE', note: 'Heavy arcs, staggers foes'/);
  assert.match(game, /id: 'bjorn', role: 'FISTS', note: 'Fast jabs, counter blows'/);
  const order = ['halvar', 'astrid', 'sigrun', 'bjorn'];
  let at = -1;
  for (const id of order) { const p = game.indexOf("id: '" + id + "'", game.indexOf('const MENU_CLASS_ORDER')); assert.ok(p > at, id + ' order'); at = p; }
  // Crest logo and bundled VT323 font are real local assets.
  assert.ok(fs.statSync(path.join(root, 'assets/logo-1024.png')).size > 1000);
  assert.ok(fs.statSync(path.join(root, 'assets/fonts/VT323-Regular.ttf')).size > 1000);
  assert.match(pixelCss, /@font-face\s*\{\s*font-family: "VT323";\s*src: url\("assets\/fonts\/VT323-Regular\.ttf"\) format\("truetype"\);/);
});

test('pixel palette, square borders, hard shadows and pixel overlays match the mockup', () => {
  for (const token of [
    '#060404', '#0a0606', '#130c0c', '#1c1212', '#46372d', '#8c8377', '#8f1418', '#b5382c',
    '#c4402f', '#efe2c6', '#b09e84', '#d9c49b', '#fff3da'
  ]) assert.ok(pixelCss.includes(token), 'palette token ' + token);
  assert.match(pixelCss, /#menu \.menu-panel \{[^}]*background: #130c0c;[^}]*border: 3px solid #46372d;[^}]*border-radius: 0;[^}]*box-shadow: 8px 8px 0 #000;/s);
  assert.match(pixelCss, /#menu \.menu-class-card \{[^}]*background: #060404;[^}]*border: 2px solid #46372d;[^}]*border-radius: 0;/s);
  assert.match(pixelCss, /#menu \.menu-class-card\.on \{[^}]*background: #1c1212;[^}]*border: 3px solid #b5382c;[^}]*box-shadow: 4px 4px 0 #000;/s);
  assert.match(pixelCss, /#menu \.menu-name-row \.discord-btn \{[^}]*background: #1c1212;[^}]*border: 2px solid #46372d;[^}]*border-radius: 0;[^}]*color: #fff3da;/s);
  // Every menu overlay is re-skinned as one pixel design.
  for (const sel of ['#menu', '#multiplayer', '#joinPick', '#lobby', '#leaderboard', '#controlsIntro', '#pause']) {
    assert.ok(pixelCss.includes(sel + ',' ) || pixelCss.includes(sel + ' {') || pixelCss.includes(sel + ' .'), 'pixel style covers ' + sel);
  }
  assert.match(pixelCss, /#menu \.replay-box \{[^}]*background: #130c0c;[^}]*border: 2px solid #46372d;[^}]*border-radius: 0;[^}]*box-shadow: 4px 4px 0 #000;/s);
  // Hit targets are at least 40px, including on the 844x390 phone-landscape rules.
  assert.ok((pixelCss.match(/min-height:\s*(?:max\()?40px/g) || []).length >= 12, '40px minimum targets across menu and overlays');
  assert.match(pixelCss, /@media \(max-width: 980px\), \(max-height: 470px\)/);
  assert.match(pixelCss, /#menu \.menu-panel \{[^}]*max-width: 100%;/s);
});

test('setup copy switches between solo and multiplayer and keeps the existing start labels', () => {
  const ctx = { console, Math };
  vm.createContext(ctx);
  const elements = {
    menuEl: fakeEl(), menuSetupEl: fakeEl(true), soloModeBtn: fakeEl(), multiModeBtn: fakeEl(),
    startBtn: fakeEl(true), multiplayerBtn: fakeEl(true), replayBoxEl: fakeEl(true),
    menuModeHintEl: fakeEl(), pressHintEl: fakeEl(),
    menuSetupKickerEl: fakeEl(), menuSetupTitleEl: fakeEl(), startBtnLabel: fakeEl(),
    save: { highestBoss: 2 }, game: { state: 'menu' }, BOSS_COUNT: 10, setMenuStatus() {},
    CLASS_BY_ID: {
      halvar: { id: 'halvar', name: 'HALVAR' }, astrid: { id: 'astrid', name: 'ASTRIÐ' },
      sigrun: { id: 'sigrun', name: 'SIGRÚN' }, bjorn: { id: 'bjorn', name: 'BJÖRN' }
    },
    MENU_CLASS_ORDER: [
      { id: 'halvar', role: 'SWORD', note: 'Balanced blade, wide sweep' },
      { id: 'astrid', role: 'SPEAR', note: 'Long reach, piercing thrust' },
      { id: 'sigrun', role: 'DOUBLE AXE', note: 'Heavy arcs, staggers foes' },
      { id: 'bjorn', role: 'FISTS', note: 'Fast jabs, counter blows' }
    ],
    escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  };
  vm.runInContext('var menuMode = "";\n' + [
    'setModeBtn', 'menuModeHintText', 'menuPressHintText', 'replayBoxVisible', 'menuSetupCopy',
    'applyMenuSetupCopy', 'applyMenuModeClass', 'syncMenuModeUi', 'onMenuModeClick', 'menuClassCardsHtml'
  ].map(functionSource).join('\n'), ctx);
  Object.assign(ctx, elements);
  vm.runInContext('syncMenuModeUi();', ctx);
  assert.equal(elements.menuSetupEl.classList.contains('hidden'), true);
  assert.equal(elements.menuEl.classList.contains('menu-mode-on'), false);
  ctx.onMenuModeClick({ target: { closest: () => ({ getAttribute: () => 'solo' }) } });
  assert.equal(elements.menuSetupEl.classList.contains('hidden'), false);
  assert.equal(elements.menuEl.classList.contains('menu-mode-on'), true);
  assert.equal(elements.menuSetupKickerEl.textContent, 'SOLO SAGA');
  assert.equal(elements.menuSetupTitleEl.textContent, 'FORGE YOUR VIKING');
  assert.equal(elements.startBtn.classList.contains('hidden'), false);
  assert.equal(elements.multiplayerBtn.classList.contains('hidden'), false, 'MULTIPLAYER sits beside BEGIN in solo setup');
  assert.equal(elements.replayBoxEl.classList.contains('hidden'), false);
  ctx.onMenuModeClick({ target: { closest: () => ({ getAttribute: () => 'multiplayer' }) } });
  assert.equal(elements.menuSetupKickerEl.textContent, 'MULTIPLAYER');
  assert.equal(elements.menuSetupTitleEl.textContent, 'CHOOSE YOUR VIKING');
  assert.equal(elements.startBtn.classList.contains('hidden'), true);
  assert.equal(elements.multiplayerBtn.classList.contains('hidden'), false);
  assert.equal(elements.replayBoxEl.classList.contains('hidden'), true);
  // Class cards carry exact names, roles and notes and escape text.
  const cards = ctx.menuClassCardsHtml('halvar');
  for (const part of ['HALVAR', 'SWORD', 'Balanced blade, wide sweep', 'ASTRIÐ', 'SPEAR', 'Long reach, piercing thrust', 'SIGRÚN', 'DOUBLE AXE', 'Heavy arcs, staggers foes', 'BJÖRN', 'FISTS', 'Fast jabs, counter blows']) {
    assert.ok(cards.includes(part), 'class card copy ' + part);
  }
  assert.equal((cards.match(/role="radio"/g) || []).length, 4);
  assert.match(cards, /aria-checked="true"[^>]*data-class="halvar"/);
  // Existing multiplayer labels remain wired.
  assert.match(game, /multiplayerBtn\.addEventListener\('click', openMultiplayer\)/);
  assert.match(html, /<button class="btn btn-secondary" id="multiplayerBtn" type="button">/);
});
