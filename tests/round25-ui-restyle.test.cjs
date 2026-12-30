'use strict';

// Round 25: setup, multiplayer mode picker and leaderboard restyle.
// Checks the VT323-only menu font, panel/card states, class/difficulty pick
// colours, join row, sign-in strip, sticky ledger header and pixel scrollbar.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');

function sliceBetween(src, start, end) {
  const from = src.indexOf(start);
  assert.ok(from >= 0, 'start marker found: ' + start);
  const to = src.indexOf(end, from);
  assert.ok(to > from, 'end marker found: ' + end);
  return src.slice(from, to);
}

function round25Css() {
  const from = css.indexOf('ROUND 25');
  assert.ok(from > 0, 'Round 25 CSS section exists');
  return css.slice(from);
}

function rule(source, selector) {
  const at = source.indexOf(selector);
  assert.ok(at >= 0, 'rule found: ' + selector);
  const open = source.indexOf('{', at);
  const close = source.indexOf('}', open);
  assert.ok(open > 0 && close > open, 'closed rule: ' + selector);
  return source.slice(open + 1, close);
}

test('setup panel, labels and class cards use VT323 and the Round 25 palette', () => {
  const r25 = round25Css();
  assert.match(html, /id="menuSetup"[\s\S]*id="menuSetupKicker">SOLO SAGA<[\s\S]*id="menuSetupTitle">FORGE YOUR VIKING<\/h2>[\s\S]*id="menuBackBtn"[\s\S]*aria-hidden="true"[\s\S]*BACK/);
  assert.match(html, /id="classCards" role="radiogroup" aria-label="Class"/);
  assert.match(html, /id="diffButtons" role="radiogroup" aria-label="Difficulty"/);
  assert.match(html, /id="classPickLabel">1 · CHOOSE YOUR CLASS<\/div>/);
  assert.match(html, /id="diffPickLabel">2 · CHOOSE YOUR DIFFICULTY<\/div>/);
  // Panel and labels: gold small caps, no red label text.
  assert.match(css, /#menu \.menu-panel \{[\s\S]*?background: #130c0c;[\s\S]*?border: 3px solid #46372d;[\s\S]*?box-shadow: 8px 8px 0 #000;/);
  assert.match(css, /#menu \.menu-setup \.class-pick-label,\n#menu #diffPickLabel \{[\s\S]*?font-family: "VT323", "Courier New", monospace;[\s\S]*?color: #d9c49b;/);
  // Idle cards: #0a0606, 2px #46372d frame. Picked: class-colour frame, top bar, #1a1214 fill.
  assert.match(r25, /#menu #classCards \.menu-class-card,\n#joinPick \.class-cards\.compact \.class-card \{[\s\S]*?background: #0a0606;[\s\S]*?border: 2px solid #46372d;/);
  assert.match(r25, /#menu #classCards \.menu-class-card\.on,\n#joinPick \.class-cards\.compact \.class-card\.on \{[\s\S]*?background: #1a1214;[\s\S]*?border: 3px solid var\(--cls\);[\s\S]*?inset 0 4px 0 var\(--cls\)/);
  for (const [id, color] of [['halvar', '#a9c4dc'], ['astrid', '#d9b566'], ['sigrun', '#d16a38'], ['bjorn', '#c9655a']]) {
    assert.match(r25, new RegExp('data-class="' + id + '"\\][\\s\\S]{0,80}--cls: ' + color + ';'), 'class colour for ' + id);
  }
  assert.match(r25, /#menu #classCards \.menu-class-card \.class-name,[\s\S]*?font-family: "VT323", "Courier New", monospace;[\s\S]*?color: #efe2c6;/);
  assert.match(r25, /#menu #classCards \.menu-class-card\.on \.class-name,[\s\S]*?\{ color: var\(--cls\); \}/);
  // Locked tag is a square gold-bordered #0e0708 tag, not the red pill.
  const tag = rule(r25, '#menu #classPick.locked .menu-class-card.on::after,');
  assert.match(tag, /background: #0e0708;/);
  assert.match(tag, /border: 2px solid #d9c49b;/);
  assert.match(tag, /color: #d9c49b;/);
  assert.match(tag, /border-radius: 0;/);
  assert.match(game, /function syncClassLock\(\)[\s\S]*?card\.disabled = locked;[\s\S]*?aria-disabled/);
});

test('difficulty buttons, actions and join class picker follow the new menu states', () => {
  const r25 = round25Css();
  const diff = rule(r25, '#menu .diff-btn {');
  assert.match(diff, /height: 54px;/);
  assert.match(diff, /min-height: 54px;/);
  assert.match(diff, /background: #0a0606;/);
  assert.match(diff, /border: 2px solid #46372d;/);
  assert.match(diff, /color: #d9c49b;/);
  const picked = rule(r25, '#menu .diff-btn.on,');
  assert.match(picked, /background: #8f1418;/);
  assert.match(picked, /border: 3px solid #b5382c;/);
  assert.match(picked, /color: #fff3da;/);
  assert.match(picked, /box-shadow: 5px 5px 0 #000;/);
  assert.match(r25, /#menu \.diff-btn\.on::before \{ content: none; \}/);
  assert.match(r25, /#menu \.diff-pick\.locked \.diff-btn\.on \{[\s\S]*?background: #1c1212;[\s\S]*?filter: grayscale/);
  assert.match(html, /id="diffLockNote" role="note">DIFFICULTY LOCKED UNTIL THE RUN ENDS<\/div>/);
  // Primary BEGIN/CONTINUE and quiet outline MULTIPLAYER.
  assert.match(r25, /#menu \.menu-actions #startBtn,\n#menu \.menu-actions \.btn-primary \{[\s\S]*?background: #8f1418;[\s\S]*?border: 3px solid #b5382c;[\s\S]*?box-shadow: 5px 5px 0 #000;/);
  assert.match(r25, /#menu \.menu-actions #startBtn \.btn-ico \{\n  width: 1\.25em;/);
  assert.match(game, /if \(startBtn\) startBtn\.classList\.toggle\('hidden', mode !== 'solo'\);\n  if \(multiplayerBtn\) multiplayerBtn\.classList\.toggle\('hidden', !mode\);/, 'solo setup keeps MULTIPLAYER visible beside BEGIN');
  assert.match(r25, /#menu \.menu-actions #multiplayerBtn \{[\s\S]*?background: #0a0606;[\s\S]*?border: 2px solid #46372d;[\s\S]*?color: #d9c49b;/);
  // Existing IDs and labels stay intact.
  for (const id of ['startBtn', 'startBtnLabel', 'multiplayerBtn', 'menuBackBtn', 'classPick', 'diffPick', 'diffDesc', 'menuModeHint']) {
    assert.match(html, new RegExp('id="' + id + '"'), 'kept id ' + id);
  }
  // Join picker cards reuse VT323 and class colours.
  assert.match(r25, /#joinPick \.join-card \{[\s\S]*?background: #130c0c;[\s\S]*?border: 3px solid #46372d;[\s\S]*?box-shadow: 8px 8px 0 #000;/);
  assert.match(r25, /#joinPick \.class-cards\.compact \.class-card \.class-name \{[\s\S]*?font-family: "VT323", "Courier New", monospace;/);
  assert.match(html, /id="joinClassCards" role="radiogroup" aria-label="Class for the room"/);
});

test('multiplayer mode picker has flat cards, square chips, join row and calm outline back', () => {
  const r25 = round25Css();
  const multi = sliceBetween(html, '<section class="screen hidden" id="multiplayer"', '<\/section>');
  assert.match(multi, /<h3>PVP<\/h3>[\s\S]*<span>FIGHT OTHER VIKINGS<\/span>/);
  assert.match(multi, /<h3>PVE<\/h3>[\s\S]*<span>RAID THE CURSED LORDS TOGETHER<\/span>/);
  for (const id of ['mode1v1Btn', 'modeFfaBtn', 'mode2v2Btn', 'modePveBtn', 'modeJoinCode', 'modeJoinBtn', 'multiBackBtn']) {
    assert.match(multi, new RegExp('id="' + id + '"'), 'kept id ' + id);
  }
  assert.match(multi, /id="modeJoinCode" type="text" maxlength="6" placeholder="ABC123"/);
  assert.match(multi, /id="modeJoinBtn" type="button"><svg class="btn-ico"[\s\S]*?<span class="btn-label">JOIN ROOM<\/span>/);
  assert.match(r25, /#multiplayer \.multi-card \{[\s\S]*?background: #130c0c;[\s\S]*?border: 3px solid #46372d;[\s\S]*?box-shadow: 8px 8px 0 #000;/);
  assert.match(r25, /#multiplayer \.multi-group-head h3 \{[\s\S]*?color: #d9c49b;/);
  assert.match(r25, /#multiplayer \.multi-group-head span \{[\s\S]*?color: #b09e84;/);
  assert.match(r25, /#multiplayer \.mode-card,\n#multiplayer \.mode-card:hover,\n#multiplayer \.mode-card:focus,\n#multiplayer \.mode-card:focus-visible,\n#multiplayer \.mode-card\.on \{[\s\S]*?background: #0a0606;[\s\S]*?border: 2px solid #46372d;/);
  assert.match(r25, /#multiplayer \.mode-card:hover,\n#multiplayer \.mode-card:focus,\n#multiplayer \.mode-card:focus-visible,\n#multiplayer \.mode-card\.on \{[\s\S]*?background: #1f1315;[\s\S]*?border: 3px solid #b5382c;/);
  const chip = rule(r25, '#multiplayer .mode-count {');
  assert.match(chip, /background: #0e0708;/);
  assert.match(chip, /border: 2px solid #46372d;/);
  assert.match(chip, /border-radius: 0;/);
  assert.match(chip, /color: #d9c49b;/);
  assert.match(r25, /#multiplayer \.mode-card:focus \.mode-count,[\s\S]*?border-color: #b5382c;/);
  assert.match(r25, /#multiplayer \.mode-card-wide \{ justify-content: flex-start; text-align: left;/);
  const input = rule(r25, '#multiplayer #modeJoinCode {');
  assert.match(input, /background: #060404;/);
  assert.match(input, /border: 2px solid #46372d;/);
  assert.match(input, /height: 40px;/);
  const joinBtn = rule(r25, '#multiplayer #modeJoinBtn {');
  assert.match(joinBtn, /background: #0a0606;/);
  assert.match(joinBtn, /border: 2px solid #46372d;/);
  assert.match(joinBtn, /color: #d9c49b;/);
  const back = rule(r25, '#multiplayer #multiBackBtn {');
  assert.match(back, /background: #0a0606;/);
  assert.match(back, /border: 2px solid #46372d;/);
  assert.match(back, /color: #d9c49b;/);
  assert.match(r25, /#multiplayer \.join-row \{[\s\S]*?color: #b09e84;/);
});

test('leaderboard has gold-edged sign-in strip, blue button, sticky header and pixel scrollbar', () => {
  const r25 = round25Css();
  const lb = sliceBetween(html, '<section class="screen hidden" id="leaderboard"', '<\/section>');
  assert.match(lb, /id="lbSignInPrompt" role="region" aria-label="Discord sign-in required"/);
  assert.match(lb, /id="lbDiscordBtn" type="button"><img class="discord-logo"/);
  assert.match(lb, /id="lbRows" tabindex="0" role="list" aria-label="Past runs"/);
  assert.match(lb, /id="lbBackBtn"[\s\S]*id="lbBackLabel">BACK TO MAIN MENU<\/span>/);
  assert.match(lb, /id="lbSummaryBtn"[\s\S]*SAGA SUMMARY<\/span>/);
  const prompt = rule(r25, '#leaderboard .signin-prompt {');
  assert.match(prompt, /background: #0a0606;/);
  assert.match(prompt, /border: 2px solid #46372d;/);
  assert.match(prompt, /inset 4px 0 0 #d9c49b/);
  assert.match(prompt, /text-align: left;/);
  const discord = rule(r25, '#leaderboard #lbDiscordBtn {');
  assert.match(discord, /background: #5865f2;/);
  assert.match(discord, /color: #fff3da;/);
  assert.match(discord, /min-height: 40px;/);
  const head = rule(r25, '#leaderboard .lb-head {');
  assert.match(head, /position: sticky;/);
  assert.match(head, /top: 0;/);
  assert.match(head, /background: #0e0808;/);
  assert.match(head, /border-bottom: 2px solid #46372d;/);
  assert.match(head, /color: #d9c49b;/);
  assert.match(r25, /#leaderboard \.lb-entry:nth-child\(odd\) \{ background: #0e0808; \}/);
  assert.match(r25, /#leaderboard \.lb-entry,[\s\S]*?border-bottom: 1px solid #2a1f19;/);
  const row = rule(r25, '#leaderboard .lb-row {');
  assert.match(row, /min-height: 46px;/);
  assert.match(r25, /#leaderboard \.lb-rank \{ color: #d9c49b;/);
  assert.match(r25, /#leaderboard \.lb-score \{[\s\S]*?color: #d9c49b;[\s\S]*?font-size: 1\.12em;[\s\S]*?text-align: right;/);
  assert.match(r25, /#leaderboard \.lb-name \{ color: #efe2c6;[\s\S]*?text-transform: uppercase; \}/);
  for (const [id, color] of [['halvar', '#a9c4dc'], ['astrid', '#d9b566'], ['sigrun', '#d16a38'], ['bjorn', '#c9655a']]) {
    assert.match(r25, new RegExp('#leaderboard \\.lb-class\\[data-cls="' + id + '"\\] \\{ color: ' + color + '; \\}'));
  }
  assert.match(r25, /#leaderboard \.lb-cycle, #leaderboard \.lb-diff, #leaderboard \.lb-bosses, #leaderboard \.lb-date \{ color: #b09e84; \}/);
  // No bright red focus frame; slim 8px game-palette scrollbar with no arrows.
  assert.match(r25, /#leaderboard \.lb-rows:focus-visible,\n#leaderboard \.lb-rows:focus \{\n  outline: 1px solid #46372d !important;/);
  assert.match(r25, /#leaderboard \.board-scroll::-webkit-scrollbar \{ width: 8px; height: 8px; \}/);
  assert.match(r25, /::-webkit-scrollbar-track \{ background: #0a0606; \}/);
  assert.match(r25, /::-webkit-scrollbar-thumb \{ background: #46372d; border: 0; border-radius: 0; \}/);
  assert.match(r25, /::-webkit-scrollbar-button \{ display: none;/);
  assert.match(r25, /#leaderboard #lbBackBtn \{[\s\S]*?background: #8f1418;[\s\S]*?border: 3px solid #b5382c;[\s\S]*?box-shadow: 5px 5px 0 #000;/);
  assert.match(r25, /#leaderboard #lbSummaryBtn \{[\s\S]*?background: #0a0606;[\s\S]*?border: 2px solid #46372d;/);
  // Row markup gets the class id for colour styling without changing visible text.
  assert.match(game, /const clsAttr = isParty \? '' : ` data-cls="\$\{escapeHtml\(cls\.id\)\}"`;/);
  assert.match(game, /<span class="lb-class"\$\{clsAttr\}>\$\{escapeHtml\(clsCell\)\}<\/span>/);
});

test('phone media rules keep 40px targets and compact leaderboard columns', () => {
  const r25 = round25Css();
  const phone = r25.slice(r25.indexOf('/* Phone 844x390'));
  assert.match(phone, /#menu \.diff-btn \{ height: 44px; min-height: 44px;/);
  assert.match(phone, /#menu \.menu-actions \.btn \{ min-height: 44px;/);
  assert.match(phone, /#multiplayer #modeJoinCode \{ height: 40px; min-height: 40px;/);
  assert.match(phone, /#multiplayer #modeJoinBtn \{ min-height: 40px;/);
  assert.match(phone, /#multiplayer #multiBackBtn \{ min-height: 40px;/);
  assert.match(phone, /#leaderboard #lbDiscordBtn \{ min-height: 40px;/);
  assert.match(phone, /#leaderboard .board-card \{\n    width: 94%;\n    max-width: 94%;/);
  assert.match(phone, /#leaderboard \.lb-head, #leaderboard \.lb-row \{\n    grid-template-columns: 20px minmax\(62px, 1\.5fr\)/);
  assert.match(phone, /#leaderboard #lbBackBtn, #leaderboard #lbSummaryBtn \{ min-height: 40px;/);
});
