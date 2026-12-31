'use strict';

// Round 24: Option A main-menu home panel.
// Covers the header icon buttons, CURRENT SAGA card visibility, live menu copy,
// END RUN confirm wiring, and the room-code join location on the multiplayer screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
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
  throw new Error('function ' + name + ' has no closing brace');
}

function sliceBetween(src, start, end) {
  const from = src.indexOf(start);
  assert.ok(from >= 0, 'start marker found: ' + start);
  const to = src.indexOf(end, from);
  assert.ok(to > from, 'end marker found: ' + end);
  return src.slice(from, to);
}

function menuMarkup() {
  return sliceBetween(html, '<section class="screen" id="menu"', '</section>');
}

function fakeEl() {
  return { textContent: '', title: '', className: '' };
}

function loadSagaCopy(save) {
  const els = {
    menuCycleEl: fakeEl(), menuCycleIdleEl: fakeEl(), menuProgressEl: fakeEl(),
    menuProgressShortEl: fakeEl(), menuBoonsEl: fakeEl(), menuBoonsShortEl: fakeEl()
  };
  const ctx = Object.assign({
    save, BOSS_COUNT: 10,
    BOSSES: [
      { name: 'SKARN THE BONECRUSHER', arena: 0 },
      { name: 'SYLDR THE ASH-PRIESTESS', arena: 0 },
      { name: 'VARGR THE WINTER-FANG', arena: 1 }
    ],
    ARENAS: [{ name: 'THE ASHEN PIT' }, { name: 'THE FROZEN PASS' }],
    classFor: (id) => ({ name: id.toUpperCase() }),
    difficultyFor: (id) => ({ label: id.toUpperCase() })
  }, els);
  vm.createContext(ctx);
  const names = ['menuSagaShortNext', 'menuSagaArenaLabel', 'menuSagaBuildCopy', 'menuSagaProgressText', 'updateMenuSagaText'];
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  ctx.updateMenuSagaText();
  return { ctx, els };
}

test('main menu header carries the 40px settings and fullscreen icon buttons', () => {
  const menu = menuMarkup();
  const head = sliceBetween(menu, '<div class="menu-panel-head">', '<div class="mode-pick"');
  assert.match(head, /<div class="menu-panel-titles">[\s\S]*MAIN MENU[\s\S]*CHOOSE YOUR PATH/);
  assert.match(head, /<div class="menu-head-actions" aria-label="Menu controls">/);
  const settingsPos = head.indexOf('id="settingsBtn"');
  const fsPos = head.indexOf('id="fullscreenBtn"');
  assert.ok(settingsPos > 0 && fsPos > settingsPos, 'settings then fullscreen inside header actions');
  assert.match(head, /class="settings-toggle" id="settingsBtn" type="button" aria-label="Settings" title="Settings" aria-haspopup="dialog" aria-controls="settingsOverlay" aria-expanded="false"/);
  assert.match(head, /class="fullscreen-toggle hidden" id="fullscreenBtn" type="button" aria-label="Toggle fullscreen" title="Fullscreen" aria-pressed="false"/);
  assert.equal((html.match(/id="settingsBtn"/g) || []).length, 1, 'one settingsBtn id, moved into the header');
  assert.equal((html.match(/id="fullscreenBtn"/g) || []).length, 1, 'one fullscreenBtn id, moved into the header');
  // Pause and gameplay keep their own copies outside the screens.
  assert.match(html, /class="settings-toggle hud-settings-toggle" id="hudSettingsBtn"/);
  assert.match(html, /class="fullscreen-toggle hidden hud-fullscreen-toggle" id="hudFullscreenBtn"/);
  const hudPos = html.indexOf('id="hudSettingsBtn"');
  assert.ok(hudPos > html.indexOf('id="saga"') && html.indexOf('id="hudFullscreenBtn"') > hudPos, 'HUD copies follow the saga panel');
  // CSS: 40x40 square buttons with a 10px gap; 40px tap targets on phone.
  const actions = /#menu:not\(\.menu-mode-on\) \.menu-head-actions \{([^}]*)\}/.exec(css);
  assert.ok(actions && /gap: calc\(var\(--s\) \* \.78125\);/.test(actions[1]), 'desktop gap is 10px at 1280');
  const btnRule = /#menu:not\(\.menu-mode-on\) \.menu-head-actions \.settings-toggle,\n#menu:not\(\.menu-mode-on\) \.menu-head-actions \.fullscreen-toggle \{([^}]*)\}/.exec(css);
  assert.ok(btnRule, 'header icon button rule');
  assert.match(btnRule[1], /width: calc\(var\(--s\) \* 3\.125\);/);
  assert.match(btnRule[1], /height: calc\(var\(--s\) \* 3\.125\);/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.menu-head-actions \.settings-toggle,\n  #menu:not\(\.menu-mode-on\) \.menu-head-actions \.fullscreen-toggle \{\n    width: 40px;\n    height: 40px;/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.menu-head-actions \{\n    gap: 10px;\n    padding-top: 0;\n  \}/, 'phone header gap stays 10px');
  // Main menu hides the HUD sibling copies.
  assert.match(css, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.hud-settings-toggle,\n#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.hud-fullscreen-toggle \{ display: none !important; \}/);
});

test('mode cards stay radio buttons side by side with crossed-weapon icons', () => {
  const menu = menuMarkup();
  const group = sliceBetween(menu, '<div class="mode-pick-cards" id="modeCards" role="radiogroup" aria-label="Game mode">', '<div class="menu-save"');
  assert.equal((group.match(/role="radio"/g) || []).length, 2, 'two radio cards');
  assert.match(group, /<button class="mode-card menu-mode-card menu-mode-solo" id="soloModeBtn" type="button" role="radio" aria-checked="false" data-menu-mode="solo">[\s\S]*?<svg class="mode-ico"[\s\S]*?<span class="mode-name">SOLO SAGA<\/span><span class="mode-note">THE FULL RUN<\/span>/);
  assert.match(group, /<button class="mode-card menu-mode-card menu-mode-multi" id="multiModeBtn" type="button" role="radio" aria-checked="false" data-menu-mode="multiplayer">[\s\S]*?<svg class="mode-ico"[\s\S]*?<span class="mode-name">MULTIPLAYER<\/span><span class="mode-note">PVP · CO-OP<\/span>/);
  assert.equal(group.includes('mode-solo-slot'), false, 'old stacked solo slot wrapper is gone');
  assert.ok(group.indexOf('id="soloModeBtn"') < group.indexOf('id="multiModeBtn"'), 'solo left, multiplayer right');
  const cards = /#menu:not\(\.menu-mode-on\) \.mode-pick-cards \{([^}]*)\}/.exec(css);
  assert.ok(cards, 'mode card row rule');
  assert.match(cards[1], /flex-direction: row;/);
  assert.match(cards[1], /gap: calc\(var\(--s\) \* 1\.09375\);/);
  const card = /#menu:not\(\.menu-mode-on\) \.menu-mode-card,\n#menu:not\(\.menu-mode-on\) \.menu-mode-card\.menu-mode-multi \{([^}]*)\}/.exec(css);
  assert.ok(card, 'mode card size rule');
  assert.match(card[1], /flex: 1 1 0;/);
  assert.match(card[1], /height: calc\(var\(--s\) \* 7\.65625\);/);
  assert.match(card[1], /min-height: 98px;/);
  assert.match(css, /#menu \.menu-mode-card\.menu-mode-multi \{\s*background: #1c1212;\s*border: 3px solid #b5382c;/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.menu-mode-card \.mode-name \{\n  font-size: clamp\(20px, calc\(var\(--s\) \* 2\.05\), 40px\);\n  line-height: \.9;\n  letter-spacing: \.05em;\n  text-shadow: 2px 2px 0 #000;\n  white-space: nowrap;\n\}/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.mode-pick-cards \{ gap: 14px; \}/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.menu-mode-card,\n  #menu:not\(\.menu-mode-on\) \.menu-mode-card\.menu-mode-multi \{\n    height: calc\(var\(--s\) \* 9\.52\);\n    min-height: 66px;/);
  assert.match(game, /function onMenuModeClick\(e\) \{[\s\S]*?card\.getAttribute\('data-menu-mode'\)/);
  assert.match(game, /function setModeBtn\(el, on\) \{[\s\S]*?setAttribute\('aria-checked'/);
});

test('CURRENT SAGA card shows only with an active run, and the idle line shows instead', () => {
  const menu = menuMarkup();
  const saveBlock = sliceBetween(menu, '<div class="menu-save" id="menuSave" aria-live="polite">', '<div class="menu-util-row">');
  assert.match(saveBlock, /<div class="saga-current-card hidden" id="currentSagaCard">/);
  assert.match(saveBlock, /<span class="saga-current-kicker">CURRENT SAGA<\/span>/);
  assert.match(saveBlock, /class="menu-cycle" id="menuCycle">CYCLE 1<\/span> · <span class="menu-best" id="menuBest">HIGHEST SAGA: 0<\/span>/);
  assert.match(saveBlock, /class="menu-progress saga-next-full" id="menuProgress">NEXT: BOSS 1 OF 10 · SKARN THE BONECRUSHER<\/span><span class="saga-next-short" id="menuProgressShort">NEXT: BOSS 1 OF 10 · SKARN<\/span>/);
  assert.match(saveBlock, /class="menu-boons saga-build-full" id="menuBoons">HALVAR · NORMAL · NO BOONS CARRIED YET<\/span><span class="saga-build-short" id="menuBoonsShort">HALVAR · NORMAL · NO BOONS<\/span>/);
  assert.match(saveBlock, /<button class="btn-mini menu-end-run hidden" id="endRunBtn" type="button" aria-haspopup="dialog" aria-controls="endRunConfirm"[\s\S]*?<span class="btn-label">END RUN<\/span><\/button>/);
  assert.match(saveBlock, /<div class="menu-no-run" id="menuNoRun"><span class="menu-cycle" id="menuCycleIdle">CYCLE 1<\/span> · <span class="menu-best" id="menuBestIdle">HIGHEST SAGA: 0<\/span><\/div>/);
  assert.equal(menu.includes('menuEndNote'), false, 'old end-run note removed');

  const sync = functionSource('syncRunControls');
  assert.match(sync, /const showEnd = game\.state === 'menu' && hasRunInProgress\(\);/);
  assert.match(sync, /currentSagaCardEl\.classList\.toggle\('hidden', !showEnd\)/);
  assert.match(sync, /menuNoRunEl\.classList\.toggle\('hidden', showEnd\)/);
  assert.match(sync, /endRunBtn\.classList\.toggle\('hidden', !showEnd\)/);

  // CSS geometry: 104px desktop / 74px phone, gold left bar, quiet end button.
  const saga = /#menu:not\(\.menu-mode-on\) \.saga-current-card \{([^}]*)\}/.exec(css);
  assert.ok(saga, 'CURRENT SAGA card rule');
  assert.match(saga[1], /background: #0a0606;/);
  assert.match(saga[1], /border: 2px solid #46372d;/);
  assert.match(saga[1], /height: calc\(var\(--s\) \* 8\.125\);/);
  assert.match(saga[1], /min-height: 104px;/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.saga-current-card::before \{[^}]*width: 4px;[^}]*background: #d9c49b;/s);
  const end = /#menu:not\(\.menu-mode-on\) \.saga-current-card \.menu-end-run \{([^}]*)\}/.exec(css);
  assert.ok(end, 'END RUN rule');
  assert.match(end[1], /background: #130c0c;/);
  assert.match(end[1], /border: 2px solid #b5382c;/);
  assert.match(end[1], /color: #d9c49b;/);
  assert.match(end[1], /width: calc\(var\(--s\) \* 8\.28125\);/);
  assert.match(end[1], /height: calc\(var\(--s\) \* 2\.65625\);/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.saga-current-card \.menu-end-run \{\n    width: 90px;\n    min-width: 90px;\n    height: 40px;\n    min-height: 40px;/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.saga-current-card \{\n    height: calc\(var\(--s\) \* 10\.67\);\n    min-height: 74px;/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.saga-next-full,\n  #menu:not\(\.menu-mode-on\) \.saga-build-full \{ display: none; \}/);
});

test('menu saga copy reads live save values and has desktop and short phone forms', () => {
  const fresh = loadSagaCopy({ cycle: 1, highestBoss: 0, class: 'halvar', difficulty: 'normal', upgrades: [] });
  assert.equal(fresh.els.menuCycleEl.textContent, 'CYCLE 1');
  assert.equal(fresh.els.menuCycleIdleEl.textContent, 'CYCLE 1');
  assert.equal(fresh.els.menuProgressEl.textContent, 'NEXT: BOSS 1 OF 10 · SKARN THE BONECRUSHER');
  assert.equal(fresh.els.menuProgressShortEl.textContent, 'NEXT: BOSS 1 OF 10 · SKARN');
  assert.equal(fresh.els.menuBoonsEl.textContent, 'HALVAR · NORMAL · NO BOONS CARRIED YET');
  assert.equal(fresh.els.menuBoonsShortEl.textContent, 'HALVAR · NORMAL · NO BOONS');
  assert.equal(fresh.els.menuProgressEl.title, 'ARENA: THE ASHEN PIT');

  const mid = loadSagaCopy({ cycle: 3, highestBoss: 2, class: 'halvar', difficulty: 'hard', upgrades: ['whetstone', 'whirlingSteel'] });
  assert.equal(mid.els.menuCycleEl.textContent, 'CYCLE 3');
  assert.equal(mid.els.menuProgressEl.textContent, 'NEXT: BOSS 3 OF 10 · VARGR THE WINTER-FANG');
  assert.equal(mid.els.menuProgressShortEl.textContent, 'NEXT: BOSS 3 OF 10 · VARGR');
  assert.equal(mid.els.menuBoonsEl.textContent, 'HALVAR · HARD · 2 BOONS CARRIED');
  assert.equal(mid.els.menuBoonsShortEl.textContent, 'HALVAR · HARD · 2 BOONS');
  assert.equal(mid.els.menuProgressEl.title, 'ARENA: THE FROZEN PASS');

  const done = loadSagaCopy({ cycle: 1, highestBoss: 10, class: 'sigrun', difficulty: 'easy', upgrades: ['whetstone'] });
  assert.equal(done.els.menuProgressEl.textContent, 'ALL 10 BOSSES SLAIN · CYCLE 2 AWAITS');
  assert.equal(done.els.menuProgressShortEl.textContent, 'ALL 10 BOSSES SLAIN');
  assert.equal(done.els.menuBoonsEl.textContent, 'SIGRUN · EASY · 1 BOON CARRIED');
  assert.equal(done.els.menuProgressEl.title, '');

  // Real boss and arena tables feed the copy; both best labels refresh from the live best score.
  assert.match(game, /name: 'SKARN THE BONECRUSHER'/);
  assert.match(game, /name: 'VARGR THE WINTER-FANG'/);
  assert.match(functionSource('refreshBestLabels'), /const bestText = 'HIGHEST SAGA: ' \+ formatScore\(game\.best\);/);
  assert.match(functionSource('refreshBestLabels'), /menuBestEl\.textContent = bestText;/);
  assert.match(functionSource('refreshBestLabels'), /menuBestIdleEl\.textContent = bestText;/);
  // Returning from setup refreshes the card with the chosen class and difficulty.
  assert.match(functionSource('onMenuBackClick'), /updateMenuSagaText\(\);/);
});

test('header and HUD settings buttons share state and focus returns to the trigger', () => {
  function fakeBtn() {
    return {
      attrs: {}, handlers: {}, focused: 0,
      classList: { classes: new Set(), add(c) { this.classes.add(c); }, remove(c) { this.classes.delete(c); }, contains(c) { return this.classes.has(c); }, toggle(c, on) { if (on) this.classes.add(c); else this.classes.delete(c); } },
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
      addEventListener(t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); }, focus() { this.focused++; }
    };
  }
  const settingsBtn = fakeBtn();
  const hudSettingsBtn = fakeBtn();
  settingsBtn.classList.add('settings-toggle');
  hudSettingsBtn.classList.add('settings-toggle');
  const settingsCloseBtn = fakeBtn();
  const overlay = fakeBtn();
  overlay.classList.add('hidden');
  const body = { classList: fakeBtn().classList };
  const ctx = {
    console, settingsOverlay: overlay, settingsBtn, hudSettingsBtn, settingsCloseBtn, document: { body, activeElement: null },
    game: { state: 'menu' }, isGuest: () => false, pauseEl: { querySelector() { return {}; } },
    reflectBloodToggle() {}, reflectCrtOverlay() {}, reflectFringeOverlay() {}, reflectGlassWarp() {}, reflectBloom() {},
    syncSettingsSoundPanel() {}
  };
  vm.createContext(ctx);
  const names = ['settingsPanelOpen', 'updateSettingsAria', 'rememberSettingsTrigger', 'hideSettingsPanel', 'openSettingsPanel', 'syncSettingsSoundPanel', 'settingsCloseFocusTarget', 'closeSettingsPanel', 'onSettingsScrimClick', 'bindSettingsPanel'];
  vm.runInContext(names.map(functionSource).join('\n'), ctx);
  ctx.bindSettingsPanel();
  assert.match(functionSource('bindSettingsPanel'), /if \(settingsBtn\) settingsBtn\.addEventListener\('click', openSettingsPanel\);/);
  assert.match(functionSource('bindSettingsPanel'), /hudSettingsBtn\.addEventListener\('click', openSettingsPanel\)/);
  ctx.document.activeElement = hudSettingsBtn;
  hudSettingsBtn.handlers.click[0]({ preventDefault() {} });
  assert.equal(ctx.settingsPanelOpen(), true, 'HUD settings button opens the panel');
  assert.equal(settingsBtn.getAttribute('aria-expanded'), 'true');
  assert.equal(hudSettingsBtn.getAttribute('aria-expanded'), 'true');
  ctx.closeSettingsPanel();
  assert.equal(ctx.settingsPanelOpen(), false);
  assert.equal(settingsBtn.getAttribute('aria-expanded'), 'false');
  assert.equal(hudSettingsBtn.getAttribute('aria-expanded'), 'false');
  assert.equal(hudSettingsBtn.focused, 1, 'focus returns to the HUD settings trigger');
  ctx.document.activeElement = settingsBtn;
  settingsBtn.handlers.click[0]({ preventDefault() {} });
  ctx.closeSettingsPanel();
  assert.equal(settingsBtn.focused, 1, 'focus returns to the header settings trigger');
});

test('END RUN opens the same confirm dialog and clears the saved run', () => {
  assert.match(html, /<div class="run-end-overlay hidden" id="endRunConfirm">/);
  assert.match(game, /if \(endRunBtn\) endRunBtn\.addEventListener\('click', \(\) => \{ if \(game\.state === 'menu' && hasRunInProgress\(\)\) showEndRunConfirm\(true\); \}\);/);
  assert.match(game, /if \(endRunNoBtn\) endRunNoBtn\.addEventListener\('click', \(\) => showEndRunConfirm\(false\)\);/);
  assert.match(game, /if \(endRunYesBtn\) endRunYesBtn\.addEventListener\('click', confirmEndRun\);/);
  const confirm = functionSource('confirmEndRun');
  assert.match(confirm, /resetSagaProgress\(\);/);
  assert.match(confirm, /refreshBestLabels\(\);/);
  assert.match(confirm, /syncSecondaryClassPickers\(\);/);
  assert.equal(/recordEndRun|recordRun|saveBest|bestScore\s*=/.test(confirm), false, 'ending a run never touches leaderboard or records');
  // Confirm dialog closes before returning to the menu; focus returns to END RUN.
  assert.match(functionSource('showEndRunConfirm'), /endRunBtn/);
});

test('main menu has no room-code join; joining stays on the multiplayer screen', () => {
  const menu = menuMarkup();
  assert.equal(menu.includes('id="joinCode"'), false, 'main menu join field removed');
  assert.equal(menu.includes('id="joinBtn"'), false, 'main menu join button removed');
  assert.equal(menu.includes('HAVE A ROOM CODE?'), false, 'main menu join row removed');
  const multi = sliceBetween(html, '<section class="screen hidden" id="multiplayer"', '</section>');
  assert.match(multi, /<div class="join-row multi-join">[\s\S]*HAVE A ROOM CODE\?/);
  assert.match(multi, /<input id="modeJoinCode"[^>]*aria-label="Room code">/);
  assert.match(multi, /<button class="btn-mini" id="modeJoinBtn" type="button">[\s\S]*?<span class="btn-label">JOIN ROOM<\/span><\/button>/);
  assert.match(game, /bindMenuEvent\(modeJoinBtn, 'click', \(\) => openJoinPick\(modeJoinCodeEl\.value, true\)\);/);
  assert.match(game, /bindMenuEvent\(modeJoinCodeEl, 'input', onModeJoinCodeInput\);/);
  assert.match(game, /function joinRoom\(rawCode, classId\) \{/);
  assert.match(functionSource('joinRoom'), /openJoinPick\(code\)/);
});

test('menu utility row, divider, profile row and phone layout match Option A sizes', () => {
  const menu = menuMarkup();
  assert.match(menu, /<div class="menu-util-row">[\s\S]*id="leaderboardBtn"[\s\S]*LEADERBOARD[\s\S]*id="howToFightBtn"[\s\S]*HOW TO FIGHT[\s\S]*<\/div>\n\n              <div class="menu-divider" aria-hidden="true"><\/div>/);
  assert.equal(menu.includes('menu-join-row'), false, 'old join row gone');
  const panel = /#menu:not\(\.menu-mode-on\) \.menu-panel \{([^}]*)\}/.exec(css);
  assert.ok(panel, 'menu panel rule');
  assert.match(panel[1], /width: calc\(var\(--s\) \* 39\.0625\);/);
  assert.match(panel[1], /height: auto;/);
  assert.match(panel[1], /padding: calc\(var\(--s\) \* 2\.34375\);/);
  assert.match(panel[1], /background: #130c0c;/);
  assert.match(panel[1], /border: 3px solid #46372d;/);
  assert.match(panel[1], /box-shadow: 8px 8px 0 #000;/);
  assert.match(panel[1], /overflow: visible;/);
  const util = /#menu:not\(\.menu-mode-on\) \.menu-util-row \.btn \{([^}]*)\}/.exec(css);
  assert.ok(util, 'utility button rule');
  assert.match(util[1], /height: calc\(var\(--s\) \* 3\.28125\);/);
  assert.match(util[1], /background: #0a0606;/);
  assert.match(util[1], /border: 2px solid #46372d;/);
  assert.match(util[1], /color: #d9c49b;/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.menu-divider \{\n  width: 100%;\n  height: 2px;/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.menu-name-row \.name-input \{\n  flex: 0 0 calc\(var\(--s\) \* 17\.03125\);\n  width: calc\(var\(--s\) \* 17\.03125\);/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.menu-name-row \.name-input \{[\s\S]*?background: #060404;[\s\S]*?border: 2px solid #46372d;/);
  assert.match(css, /#menu:not\(\.menu-mode-on\) \.menu-name-row \.discord-btn \{\n  flex: 1 1 auto;/);
  // Phone block: 18px padding, cards 66px, card 74px, END RUN 90x40, util/name/header 40px taps.
  const phone = css.slice(css.lastIndexOf('/* ============================================================\n   ROUND 24 · OPTION A MAIN MENU HOME'));
  assert.match(phone, /@media \(max-width: 980px\), \(max-height: 470px\)/);
  assert.match(phone, /padding: calc\(var\(--s\) \* 2\.6\);/);
  assert.match(phone, /#menu:not\(\.menu-mode-on\) \.mode-pick-cards \{ gap: 14px; \}/);
  assert.match(phone, /#menu:not\(\.menu-mode-on\) \.menu-util-row \.btn \{\n    height: 40px;\n    min-height: 40px;/);
  assert.match(phone, /#menu:not\(\.menu-mode-on\) \.menu-name-row \.name-input \{\n    flex: 0 0 146px;\n    width: 146px;\n    min-height: 40px;/);
  assert.match(phone, /#menu:not\(\.menu-mode-on\) \.menu-name-row \.discord-btn \{\n    min-height: 40px;/);
  assert.match(phone, /#menu:not\(\.menu-mode-on\) \.menu-no-run \{\n    font-size: 12px;/);
});
