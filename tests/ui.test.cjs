/* Static checks for the pause-screen class lock and the sound-gated volume panel.
   Run: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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

test('pause screen has no name field while title and lobby keep theirs', () => {
  const html = read('index.html'), game = read('js/game.js'), css = read('style.css');
  assert.equal(/pauseName|pause-name-row/.test(html), false);
  assert.equal(/pauseNameEl|pauseNameError|pause-name-row/.test(game), false);
  assert.equal(/pause-name-row/.test(css), false);
  assert.match(html, /id="menuName"/);
  assert.match(html, /id="lobbyName"/);
  assert.match(game, /const NAME_FIELDS = \[menuNameEl, lobbyNameEl\]\.filter\(Boolean\);/);
  assert.match(game, /bindNameInput\(menuNameEl\);/);
  assert.match(game, /bindNameInput\(lobbyNameEl\);/);
  // Pause still keeps its return, volume/toggles and quit controls.
  for (const id of ['resumeBtn', 'quitBtn', 'volPanel', 'audioToggle']) assert.match(html, new RegExp('id="' + id + '"'));
});

test('stamina bar sits directly under the health bar and there is no on-model stamina circle', () => {
  const html = read('index.html'), css = read('style.css'), game = read('js/game.js'), art = read('js/art.js');
  assert.match(html, /<div class="bar hp"><i id="hpFill"><\/i><\/div>\s*<div class="bar stam" aria-label="Stamina"><i id="stamFill"><\/i><\/div>/);
  assert.match(css, /\.bar\.stam \{[^}]*height: calc\(var\(--s\) \* \.72\)/);
  assert.match(css, /\.bar\.stam i \{[^}]*transition: width \.1s linear;/);
  assert.match(css, /\.bar\.stam\.low i \{/);
  assert.match(game, /const stamFill = document\.getElementById\('stamFill'\);/);
  assert.match(game, /const stamBar = stamFill \? stamFill\.parentElement : null;/);
  assert.match(game, /if \(stamFill\) stamFill\.style\.width = stPct \+ '%';/);
  assert.match(game, /if \(stamBar\) stamBar\.classList\.toggle\('low', stLow\);/);
  assert.equal(/drawStamina|staminaCircle/.test(art + game), false, 'no stamina ring is drawn on the model');
});

test('charged attacks wait for the hold delay and the model shows charging and ready states', () => {
  const game = read('js/game.js'), art = read('js/art.js'), fx = read('js/fxart.js');
  assert.match(game, /const CHARGE_HOLD_DELAY = Core\.CHARGE_HOLD_DELAY;/);
  assert.equal(/CHARGE_TAP/.test(game), false);
  assert.equal((game.match(/const hold = Core\.chargeHoldStep\(p\.chargeHoldT \|\| 0, dt, CHARGE_HOLD_DELAY\);/g) || []).length, 2, 'host update and local guest prediction use the same hold step');
  assert.match(game, /CHARGE_HOLD_DELAY \* 1000/);
  // The old ring painter is gone; the model itself is drawn in its charge state.
  assert.match(art, /function chargeStateFor\(p, t\)/);
  assert.match(art, /function chargePose\(c, p, t, ch\)/);
  assert.match(art, /function drawPlayerCharge\(c, p, t, ch\)/);
  assert.equal(/drawPlayerCharge\(c, p, t\);/.test(art), false, 'old outer ring call removed');
  assert.match(art, /const chg = chargeStateFor\(p, t\);/);
  assert.match(art, /if \(chg\) chargePose\(c, p, t, chg\);/);
  assert.match(art, /if \(chg\) drawPlayerCharge\(c, p, t, chg\);/);
  assert.match(art, /if \(!p \|\| !p\.charging \|\| p\.dead\) return null;/);
  // Every weapon type (one per class) has a charge colour entry in its own colours.
  for (const k of ['sword', 'axe', 'spear', 'unarmed']) assert.match(art, new RegExp(k + ':\\s*\\{ col:'));
  assert.match(art, /const ready = k >= \.999;/);
  // Projectiles draw on the squashed floor plane using the floor azimuth.
  assert.match(fx, /const ang = p\.ang != null \? p\.ang : Math\.atan2\(\(p\.vy \|\| 0\) \/ GYS, p\.vx \|\| 0\);/);
  assert.match(fx, /c\.scale\(1, GYS\);/);
  assert.match(fx, /lightning:   \{ src: 'assets\/fx\/lightning\.png'/);
  assert.match(fx, /darkbolt:    \{ src: 'assets\/fx\/darkbolt\.png'/);
});

test('ten-boss saga: arena five, two new lords, stages, counts and cycle trigger', () => {
  const html = read('index.html'), game = read('js/game.js'), art = read('js/art.js'), arenaArt = read('js/arenaart.js'), readme = read('README.md');
  assert.match(game, /const BOSS_COUNT = 10;/);
  assert.match(game, /key: 'hrimgrim', arena: 4, name: 'HRÍMGRIMM THE STORM-SMITH'/);
  assert.match(game, /key: 'nidhogg', arena: 4, name: 'NÍÐHÖGGR THE BARROW-GOD'/);
  assert.match(game, /\{ id: 4, name: 'THE STORM-HOWE'/);
  assert.match(game, /name: 'THE GALEBOUND'[\s\S]{0,220}melee: \{ name: 'STORM SKULL', art: 'skull'/);
  assert.match(game, /name: 'BARROW SWARM'[\s\S]{0,220}melee: \{ name: 'GRAVE RAT', art: 'rat'/);
  assert.match(game, /hrimgrim: \{ smite: hrimgrimSmite, gale: hrimgrimGale, sparks: hrimgrimSparks, stormline: hrimgrimStormline, anvil: hrimgrimAnvil, thunderdome: hrimgrimThunderdome \}/);
  assert.match(game, /nidhogg: \{ rootburst: nidhoggRootburst, gnaw: nidhoggGnaw, darkbolts: nidhoggDarkbolts, sinkring: nidhoggSinkring, barrow: nidhoggBarrow, worldroot: nidhoggWorldroot \}/);
  assert.match(game, /const KILL_BONUS = \[1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 14000\];/);
  // New bosses come after The Ironblood and the cycle finishes after boss 10.
  assert.ok(game.indexOf("key: 'ironblood'") < game.indexOf("key: 'hrimgrim'") && game.indexOf("key: 'hrimgrim'") < game.indexOf("key: 'nidhogg'"));
  assert.match(game, /game\.roundIndex >= BOSSES\.length - 1/);
  assert.match(game, /if \(prac == null && save\.highestBoss >= BOSS_COUNT\) \{ save\.cycle\++; save\.highestBoss = 0; writeSave\(\); \}/);
  assert.match(game, /const beaten = coopHost \? 0 : Math\.min\(save\.highestBoss, BOSS_COUNT\);/);
  assert.match(game, /<span class="lb-bosses">\$\{r\.bosses\} \/ \$\{BOSS_COUNT\}<\/span>/);
  assert.match(game, /ALL \$\{BOSS_COUNT\} LORDS BROKEN/);
  // Storm-Howe hazard runs on a timer on its ward stones, with the storm-gold marker style.
  assert.match(game, /else if \(game\.arena === 4\) \{[\s\S]{0,1400}fx: 'lightning', style: 'hrimgrim', src: \{ cat: 'env', key: 'stormstones', name: 'WARD STONES'/);
  assert.match(game, /style: opts\.style \|\| \(\(opts\.src && opts\.src\.cat === 'env'\) \? 'foe' : null\),/);
  assert.match(game, /IB\.ENV\.stormstones/);
  // Co-op victory copy uses the live boss total and the guest clears charge on release.
  assert.match(game, /Core\.coopVictoryCopy\(BOSSES\.length\)/);
  assert.match(game, /Release returns the guest's model to normal at once/);
  assert.equal(/b\.chargeAng\b/.test(game), false, 'dead charge angle field removed');
  // Art and arena art lists know arena 4 and the two new spawn themes.
  assert.match(art, /hrimgrim: spawnHrimgrim, nidhogg: spawnNidhogg/);
  assert.match(art, /function spawnHrimgrim\(/);
  assert.match(art, /function spawnNidhogg\(/);
  assert.match(art, /hrimgrim:\s*\{ color: '#f2c94c',[^}]*fill: 'galeward',\s*tick: 'bolt' \}/);
  assert.match(art, /nidhogg:\s*\{ color: '#9fce58',[^}]*fill: 'barrow',\s*tick: 'root' \}/);
  assert.match(arenaArt, /function buildStorm\(c\)/);
  assert.match(arenaArt, /const canvases = \[null, null, null, null, null\];/);
  assert.match(arenaArt, /for \(let id = 1; id <= 4; id\+\+\)/);
  assert.match(arenaArt, /else if \(arena === 4\) weatherStorm\(c, t\);/);
  assert.match(arenaArt, /else if \(arena === 4\) stormStoneFx\(c, t\);/);
  // UI copy counts 10 bosses everywhere it shows the boss total.
  assert.equal(/OF 8\b|\/ 8\b|Eight bosses|8 bosses/i.test(html + readme), false);
  assert.match(html, /TEN CURSED LORDS|Ten cursed lords/i);
  assert.match(html, /BOSS 1 OF 10/);
  assert.match(html, /NEXT: BOSS 1 OF 10/);
  assert.match(html, /id="statKills">0 \/ 10</);
  for (const name of ['hrímgrim', 'níðhögg', 'the storm-howe']) assert.ok(readme.toLowerCase().includes(name), 'README lists ' + name);
});

test('co-op host ignores guest class changes outside the lobby', () => {
  const game = read('js/game.js');
  const m = game.match(/function hostHandleClass\(conn, p, data\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(m, 'guest class handler found');
  assert.match(m[1], /game\.state !== 'lobby'/);
});

test('malformed co-op names use the fallback and never become object text', () => {
  const game = read('js/game.js');
  const rr = game.match(/function resolveRoomName\(dataName, fallback\) \{([\s\S]*?)\n\}/);
  assert.ok(rr, 'resolveRoomName found');
  assert.match(rr[1], /typeof dataName === 'string' \? dataName : ''/);
  const hn = game.match(/function hostHandleName\(conn, p, data\) \{([\s\S]*?)\n\}/);
  assert.ok(hn, 'hostHandleName found');
  assert.match(hn[1], /if \(typeof data\.name !== 'string'\) return;/);
  const hc = game.match(/function hostHandleClass\(conn, p, data\) \{([\s\S]*?)\n\}/);
  assert.ok(hc, 'hostHandleClass found');
  assert.match(hc[1], /if \(typeof data\.name === 'string'\) \{/);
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

test('new co-op helpers are wired: input signature, snapshot refresh, buffers', () => {
  const game = read('js/game.js');
  assert.match(game, /SNAP_MS = 50, INPUT_MS = 50, MAX_PLAYERS = 4, FULL_SNAP_MS = 1000/);
  assert.match(game, /const sig = inputSignature\(msg\);/);
  assert.match(game, /needsFullSnapshot\(structSigBuf, net\.structSig, now, net\.lastFullSnapAt, FULL_SNAP_MS\)/);
  for (const fn of ['applySnapshotPlayers', 'applySnapshotBoss', 'applySnapshotEnemies', 'applySnapshotScreen', 'findReusableSnapEnemy', 'snapList']) {
    assert.match(game, new RegExp('function ' + fn + '\\('));
  }
  assert.match(game, /const SNAPSHOT_SCREENS = \{/);
  assert.match(game, /const snapPlayerBufs = \[\[\], \[\]\];/);
  assert.match(game, /if \(Array\.isArray\(b\.events\)\) b\.events\.length = 0; else b\.events = \[\];/);
});

test('snapProjectile builds the last six trail points without slice or map', () => {
  const game = read('js/game.js');
  const m = game.match(/function snapProjectile\(p\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(m, 'snapProjectile found');
  assert.equal(/\.slice\(|\.map\(/.test(m[1]), false);
  assert.match(m[1], /Math\.max\(0, trail\.length - 6\)/);
});

test('audio caches the menu and pause elements for syncPanel', () => {
  const audio = read('js/audio.js');
  const init = audio.match(/function initVolumeControls\(\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(init, 'initVolumeControls found');
  assert.match(init[1], /menuEl = document\.getElementById\('menu'\)/);
  assert.match(init[1], /pauseEl = document\.getElementById\('pause'\)/);
  const sync = audio.match(/function syncPanel\(state\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(sync, 'syncPanel found');
  assert.equal(/getElementById/.test(sync[1]), false);
});

test('delayed host connection closes are tracked and cleared, sends are guarded', () => {
  const game = read('js/game.js');
  assert.match(game, /closeTimers: new Set\(\)/);
  assert.match(game, /closeConnSoon\(conn, 160\)/);
  assert.match(game, /closeConnSoon\(conn, 220\)/);
  const dp = game.match(/function destroyPeer\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(dp, 'destroyPeer found');
  assert.match(dp[1], /clearCloseTimers\(\)/);
  assert.match(game, /for \(const timer of net\.closeTimers\) clearTimeout\(timer\);/);
  const ss = game.match(/function safeSend\(conn, msg\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(ss, 'safeSend found');
  assert.match(ss[1], /conn\.send\(msg\)/);
  assert.equal((game.match(/\.send\(/g) || []).length, 1, 'all sends go through safeSend/sendGuest');
});

test('boss palette is exported once and the effect tint table is named', () => {
  assert.equal((read('js/art.js').match(/IB\.BOSS_PAL\s*=/g) || []).length, 1);
  const fx = read('js/fxart.js');
  assert.match(fx, /const STRONG_TINT = \{ '#b45cff': \.42, '#d62828': \.18, '#f2c94c': \.34, '#9fce58': \.32 \};/);
});

test('fafnir flame recolour uses a single pixel pass', () => {
  const sprites = read('js/sprites.js');
  const m = sprites.match(/function fafnirFlameFrame\(a, idx\)\s*\{([\s\S]*?)\n  \}\n  function flash/);
  assert.ok(m, 'fafnirFlameFrame found');
  assert.equal((m[1].match(/\bfor\s*\(/g) || []).length, 1);
  assert.match(m[1], /n\+\+;/);
});

test('leaderboard party rows escape every name and class label', () => {
  const game = read('js/game.js');
  const m = game.match(/function runPartyHtml\(party\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(m, 'runPartyHtml found');
  assert.match(m[1], /escapeHtml\(m\.name\)/);
  assert.match(m[1], /escapeHtml\(mc\.name\)/);
  assert.equal(/\$\{m\.name\}|\$\{mc\.name\}/.test(m[1]), false);
  assert.match(m[1], /\(PALETTES\[mc\.palette\] \|\| PALETTES\[0\]\)\.accent/);
});

test('static site security: no inline handlers, external scripts, unsafe sinks or webhook URLs', () => {
  const html = read('index.html');
  assert.equal(/\son[a-z]+\s*=/i.test(html), false, 'no inline event handlers');
  const scripts = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]);
  assert.ok(scripts.length > 0, 'scripts found');
  for (const s of scripts) assert.equal(/^(https?:)?\/\//.test(s), false, 'script is local: ' + s);
  assert.equal(scripts.some(s => /vendor\/peerjs\.min\.js$/.test(s)), true);
  const jsFiles = fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.js'));
  const files = ['index.html', 'style.css', ...jsFiles.map(f => 'js/' + f), 'README.md', 'CHANGELOG.md', 'docs/API.md', 'docs/ARCHITECTURE.md'];
  for (const rel of files) {
    assert.equal(/\bdiscord(?:app)?\.com\/api\/webhooks\/\d+/.test(read(rel)), false, 'no webhook URL in ' + rel);
  }
  for (const f of jsFiles) {
    const txt = read('js/' + f);
    assert.equal(/\beval\s*\(|\bnew Function\s*\(|document\.write\s*\(/.test(txt), false, 'no unsafe sink in js/' + f);
  }
});

test('guest snapshot handlers take (s, prevState) so playing snapshots keep guest input and menus', () => {
  const game = read('js/game.js');
  for (const fn of ['applySnapshotLobby', 'applySnapshotPlaying', 'applySnapshotUpgrade', 'applySnapshotPaused', 'applySnapshotEnded']) {
    assert.match(game, new RegExp('function ' + fn + '\\(s, prevState\\)'), fn + ' signature');
  }
  const m = game.match(/function applySnapshotPlaying\(s, prevState\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(m, 'applySnapshotPlaying found');
  assert.match(m[1], /^\s*if \(prevState === 'playing'\) return;/, 'playing snapshots return before resetInput/hideAllOverlays');
  assert.match(m[1], /resetInput\(\)/);
});

test('untrusted message keys and ids cannot hit prototype lookups', () => {
  const game = read('js/game.js');
  for (const name of ['DIFFICULTY_BY_ID', 'CLASS_BY_ID', 'UPGRADE_BY_ID']) {
    assert.match(game, new RegExp('const ' + name + ' = Object\\.create\\(null\\);'), name + ' has no prototype');
  }
  assert.match(game, /hasOwnProperty\.call\(HOST_HANDLERS, data\.t\)/);
  assert.match(game, /typeof handler === 'function'/);
  assert.match(game, /hasOwnProperty\.call\(SNAPSHOT_SCREENS, s\.st\)/);
  assert.match(game, /typeof fn === 'function'/);
  assert.match(read('js/art.js'), /hasOwnProperty\.call\(MARKER_STYLES, key\)/);
});

test('party HUD cache uses the tested Core.partyKey key and the victory note uses Core.leaderboardRunNote', () => {
  const game = read('js/game.js');
  assert.match(game, /function partyKeyOf\(\) \{ return Core\.partyKey\(players\); \}/);
  const open = game.match(/function openLeaderboard\(highlightId, mode\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(open, 'openLeaderboard found');
  assert.match(open[1], /const rows = renderRunBoard\(game\.boardHighlight\);\s*\n\s*if \(lbVictoryEl\)/);
  assert.match(open[1], /Core\.leaderboardRunNote\(rows, game\.boardHighlight, RUNS_MAX\)/);
  assert.equal(/YOUR RUN IS MARKED BELOW/.test(open[1]), false, 'banner text comes from the helper');
  const render = game.match(/function renderRunBoard\(highlightId\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(render, 'renderRunBoard found');
  assert.match(render[1], /return rows;/);
});

test('co-op victory screens describe a fresh Cycle 1 raid, not a harder cycle with carried boons', () => {
  const game = read('js/game.js');
  const end = game.match(/function endGame\(victory\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(end, 'endGame found');
  assert.match(end[1], /if \(net\.mode === 'host'\) \{\s*\/\/ Co-op starts every new raid fresh[\s\S]*?Core\.coopVictoryCopy\(BOSSES\.length\)/);
  const show = game.match(/function showEndScreen\(info, guest\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(show, 'showEndScreen found');
  assert.match(show[1], /Core\.coopVictoryCopy\(BOSSES\.length\)\.again/);
  assert.match(show[1], /THE HOST STARTS THE NEXT RAID/);
  assert.match(show[1], /PRESS ENTER TO BEGIN THE NEXT RAID/);
  assert.equal(/THE HOST STARTS THE NEXT CYCLE/.test(show[1]), false);
  assert.equal(/info\.victory \? 'NEW CYCLE' :/.test(show[1]), false);
});

test('ground markers use cached Path2D layers with a plain-context fallback', () => {
  const art = read('js/art.js');
  for (const fn of ['makePathRecorder', 'combineLayers', 'cachedLayers', 'circleTextureLayers', 'circleRimLayers', 'lineTextureLayers', 'lineRimLayers', 'coneTextureLayers', 'coneRimLayers', 'drawMarkerLayers']) {
    assert.match(art, new RegExp('function ' + fn + '\\('), fn + ' defined');
  }
  assert.match(art, /const markerLayerCache = new Map\(\);/);
  assert.match(art, /const MARKER_CACHE_MAX = \d+;/);
  assert.match(art, /typeof Path2D === 'undefined'/);
  const tg = art.match(/function drawTelegraph\(c, tg\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(tg, 'drawTelegraph found');
  assert.match(tg[1], /circleTextureLayers\(st, tg\.r\)/);
  assert.match(tg[1], /circleRimLayers\(st, tg\.r\)/);
  assert.match(tg[1], /lineTextureLayers\(st, tg\.length, tg\.width\)/);
  assert.match(tg[1], /lineRimLayers\(st, tg\.length, tg\.width\)/);
  assert.match(tg[1], /coneTextureLayers\(st, len, half\)/);
  assert.match(tg[1], /coneRimLayers\(st, len, half\)/);
  assert.match(tg[1], /markerTexture\(c, st, tg, p, 'circle'\)/);
  assert.match(tg[1], /markerTexture\(c, st, tg, p, 'line'\)/);
  assert.match(tg[1], /markerTexture\(c, st, tg, p, 'cone'\)/);
  assert.match(tg[1], /rimTick\(c, st, /);
  assert.match(art, /g\.path\.addPath\(oa\.path\)/);
});

test('loading prewarm builds arena backdrops and only the first round FX plan before play', () => {
  const game = read('js/game.js'), fx = read('js/fxart.js'), art = read('js/art.js');
  assert.match(fx, /function warm\(id, color\)/);
  assert.match(fx, /function prewarm\(plan\)/);
  assert.match(fx, /function prewarmStatus\(\)/);
  assert.match(fx, /if \(seen\[key\]\) continue;/);
  assert.match(fx, /if \(wanted\[cached\[i\]\]\) continue;/);
  assert.match(fx, /releaseTint\(tints\[cached\[i\]\]\);/);
  assert.match(fx, /delete tints\[cached\[i\]\];/);
  assert.match(fx, /cv\.width = 0; cv\.height = 0;/);
  assert.match(fx, /if \(planKeys && !planKeys\[key\]\) offPlan\[key\] = 1;/);
  assert.match(fx, /setTimeout\(step, 0\);/);
  assert.match(fx, /cached: Object\.keys\(tints\)\.length, offPlan: Object\.keys\(offPlan\)\.length/);
  assert.match(fx, /warm,\n    prewarm,\n    prewarmStatus,/);
  assert.match(game, /function fxStyleColors\(\)/);
  assert.match(game, /function fxFightPlan\(index\)/);
  assert.match(game, /Core\.fxFightPlan\(fxStyleColors\(\), IB\.BOSS_PAL, \{/);
  assert.match(game, /function applyFxPlan\(index\)/);
  assert.match(game, /function syncFxWarmPlan\(\)/);
  assert.match(game, /if \(IB\.BossFx && IB\.BossFx\.prewarm\) IB\.BossFx\.prewarm\(fxFightPlan\(i\)\);/);
  assert.match(game, /const want = game\.state === 'upgrade' \? Math\.min\(BOSSES\.length - 1, r \+ 1\) : r;/);
  assert.match(game, /function prewarmCaches\(\)/);
  assert.match(game, /applyFxPlan\(0\);/);
  assert.equal(game.includes('IB.BossFx.prewarm(fxPrewarmPlan())'), false, 'boot no longer warms all 79 tints');
  assert.match(game, /if \(IB\.ArenaArt && IB\.ArenaArt\.buildAll\) IB\.ArenaArt\.buildAll\(\);/);
  const frame = game.match(/function frame\(now\) \{([\s\S]*?)\n\}/);
  assert.ok(frame, 'frame found');
  assert.ok(frame[1].indexOf('syncFxWarmPlan();') !== -1 && frame[1].indexOf('render();') !== -1);
  assert.ok(frame[1].indexOf('syncFxWarmPlan();') < frame[1].indexOf('render();'), 'plan sync runs before the frame draws');
  const snap = game.match(/function applySnapshot\(s\) \{([\s\S]*?)\n\}/);
  assert.ok(snap && snap[1].includes('syncFxWarmPlan();'), 'guest plan sync runs on every snapshot');
  const boot = game.match(/function boot\(\) \{([\s\S]*?)\n\}/);
  assert.ok(boot, 'boot found');
  assert.ok(boot[1].indexOf('render();') !== -1 && boot[1].indexOf('prewarmCaches();') !== -1);
  assert.ok(boot[1].indexOf('render();') < boot[1].indexOf('prewarmCaches();'), 'title draws before the prewarm queue starts');
  assert.match(art, /build\(\) \{ buildBackground\(\); buildGrunge\(\); if \(IB\.ArenaArt && IB\.ArenaArt\.buildAll\) IB\.ArenaArt\.buildAll\(\); buildGrungeOverlays\(\); \}/);
});

test('BossFx prewarm releases tints outside the new plan and leaves on-demand fallback working', async () => {
  const vm = require('node:vm');
  const code = read('js/fxart.js');
  const made = [];
  function makeCanvas() {
    const cv = {
      tagName: 'CANVAS', width: 0, height: 0,
      getContext() {
        return {
          imageSmoothingEnabled: true, drawImage() {}, putImageData() {},
          getImageData() { return { data: new Uint8ClampedArray(0) }; }
        };
      }
    };
    made.push(cv);
    return cv;
  }
  function FakeImage() {
    const img = { naturalWidth: 64, naturalHeight: 64, onload: null, onerror: null };
    Object.defineProperty(img, 'src', { set() { setTimeout(() => { if (img.onload) img.onload(); }, 0); } });
    return img;
  }
  const IB = { TAU: Math.PI * 2, GYS: 0.56, Draw: { rgba: () => 'rgba(0,0,0,0)' } };
  const sandbox = {
    window: { IB }, IB, document: { createElement: () => makeCanvas() }, Image: FakeImage,
    setTimeout, clearTimeout, Uint8ClampedArray, Math, Object, String, parseInt, isFinite, Promise, console
  };
  vm.runInNewContext(code, sandbox);
  const boss = IB.BossFx;
  await boss.prewarm([['portal', '#101010'], ['wind', '#202020']]);
  let st = boss.prewarmStatus();
  assert.equal(st.ready, true);
  assert.equal(st.cached, 2);
  assert.equal(st.offPlan, 0);
  const portalCv = made.find(c => c.width === 6400 && c.height === 100);
  assert.ok(portalCv, 'portal tint canvas was built');
  await boss.prewarm([['wind', '#202020'], ['explosion', '#303030']]);
  st = boss.prewarmStatus();
  assert.equal(st.cached, 2, 'old portal tint was dropped, new explosion tint added');
  assert.equal(st.offPlan, 0);
  assert.equal(portalCv.width, 0, 'evicted canvas backing store is released');
  assert.equal(portalCv.height, 0);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(boss.warm('portal', '#101010'), true, 'on-demand build still works');
  st = boss.prewarmStatus();
  assert.equal(st.cached, 3);
  assert.equal(st.offPlan, 1, 'an unplanned tint built on demand is counted');
  await boss.prewarm([['wind', '#202020'], ['explosion', '#303030']]);
  st = boss.prewarmStatus();
  assert.equal(st.cached, 2, 're-applying the same plan evicts the unplanned tint');
  await boss.prewarm(null);
  assert.equal(boss.prewarmStatus().cached, 2, 'a null plan leaves the current cache alone');
  await boss.prewarm([]);
  st = boss.prewarmStatus();
  assert.equal(st.cached, 0, 'an empty plan clears the cache');
  assert.equal(st.offPlan, 1);
});

test('player attacks, aim, dash, lunge, block and weapon pose use the floor plane', () => {
  const game = read('js/game.js'), art = read('js/art.js'), core = read('js/core.js');
  // Pure helpers exported and tested.
  assert.match(core, /function aimScreenDir\(angle\)/);
  assert.match(core, /function screenToFloorAngle\(dx, dy\)/);
  assert.match(core, /function floorToScreenAngle\(angle\)/);
  assert.match(core, /function floorMeleeHits\(a, px, py, tx, ty, tr\)/);
  assert.match(core, /function floorBlockFaces\(angle, halfArc, px, py, sx, sy\)/);
  assert.match(core, /const dx = tx - px, dy = \(ty - py\) \/ GYS, d = Math\.hypot\(dx, dy\);/);
  assert.match(core, /const dx = sx - px, dy = \(sy - py\) \/ GYS, d = Math\.hypot\(dx, dy\);/);
  // Mouse aim and auto-aim convert the target into a floor azimuth from the feet.
  const updateAim = game.match(/function updateAimFor\(p\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(updateAim, 'updateAimFor found');
  assert.match(updateAim[1], /const dx = input\.mx - p\.x, dy = input\.my - p\.y;/);
  assert.match(updateAim[1], /ang = Core\.screenToFloorAngle\(dx, dy\);/);
  assert.match(updateAim[1], /setPlayerAim\(p, ang\);/);
  assert.ok(!/Math\.atan2\(dy, dx\)/.test(updateAim[1]), 'no raw screen atan2 aim');
  assert.match(game, /return tx == null \? null : Core\.screenToFloorAngle\(tx - p\.x, ty - p\.y\);/);
  assert.match(game, /function setPlayerAim\(p, ang\) \{\n\s*p\.aimAngle = ang;\n\s*const sd = Core\.aimScreenDir\(ang\);\n\s*p\.aimX = sd\.x; p\.aimY = sd\.y;\n\}/);
  const guestAim = game.match(/function guestUpdateAim\(lp, now\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(guestAim && /Core\.screenToFloorAngle\(dx, dy\)/.test(guestAim[1]) && /setPlayerAim\(lp, ang\)/.test(guestAim[1]));
  assert.match(game, /setPlayerAim\(p, p\.netAim\);/);
  // Hit tests and block facing use the floor helpers.
  assert.match(game, /function meleeShapeHits\(a, px, py, tx, ty, tr\) \{\n\s*return Core\.floorMeleeHits\(a, px, py, tx, ty, tr\);\n\}/);
  assert.match(game, /return Core\.floorBlockFaces\(ang, BLOCK_ARC, p\.x, p\.y, sx, sy\);/);
  // Lunge and idle dash follow the projected floor aim; facing stays screen space.
  assert.match(game, /const sd = Core\.aimScreenDir\(a\.angle\);\n\s*p\.x \+= sd\.x \* l; p\.y \+= sd\.y \* l;/);
  assert.match(game, /const sd = Core\.aimScreenDir\(p\.aimAngle\);\n\s*dx = sd\.x; dy = sd\.y;/);
  assert.match(game, /setPlayerFacing\(p, Core\.floorToScreenAngle\(p\.attack\.angle\)\);/);
  // Art draws attacks and the block arc squashed on the floor plane.
  const atk = art.match(/function drawPlayerAttack\(c, p\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(atk, 'drawPlayerAttack found');
  assert.match(atk[1], /c\.translate\(p\.x, p\.y\);\n\s*\/\/ Draw the attack on the arena floor plane[\s\S]{0,160}c\.scale\(1, GYS\);/);
  const blk = art.match(/function drawPlayerBlockArc\(c, p, t\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(blk && /c\.translate\(p\.x, p\.y\);\n\s*c\.scale\(1, GYS\);/.test(blk[1]));
  const blockAim = art.match(/function blockAim\(p\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(blockAim && /if \(typeof p\.aimAngle === 'number' && isFinite\(p\.aimAngle\)\) return p\.aimAngle;/.test(blockAim[1]));
  assert.match(art, /const aim = Math\.atan2\(Math\.sin\(blockAim\(p\)\) \* GYS, Math\.cos\(blockAim\(p\)\)\);/);
  // Weapon pose keeps floor angles (y squashed once), for thrusts and the resting arm.
  const pose = art.match(/function weaponPose\(p, t\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(pose, 'weaponPose found');
  assert.match(pose[1], /\/\/ a\.angle is a floor azimuth; sw stays on that plane \(y squashed once below\)\n\s*sw = a\.angle;/);
  assert.ok(!/Math\.atan2\(Math\.sin\(a\.angle\) \* GYS, Math\.cos\(a\.angle\)\)/.test(pose[1]), 'no double squash on thrust');
  assert.match(pose[1], /const aim = \(typeof p\.aimAngle === 'number' && isFinite\(p\.aimAngle\)\)/);
  assert.match(pose[1], /const hy = HAND_CY \+ Math\.sin\(sw\) \* armR \* GYS;/);
  // Halvar and Sigrun sprite frames had a fixed-angle baked slash arc; it is cleared so only the floor swing shows.
  const sprites = read('js/sprites.js');
  assert.match(sprites, /var ATTACK_SLASH = \{\n\s*halvar: \{ minWhite: 150 \},\n\s*sigrun: \{ minWhite: 250 \}\n\s*\};/);
  const cleanFrame = sprites.match(/function cleanedAttackFrame\(id, a, idx\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(cleanFrame, 'cleanedAttackFrame found');
  assert.match(cleanFrame[1], /px\[i \+ 3\] = 0;/);
  assert.ok(!/px\[i\] = Math\.round\(px\[i\] \* cfg\.rgb/.test(cleanFrame[1]), 'baked arc is removed, not tinted at the old angle');
  assert.match(sprites, /var tint = p\.attack \? cleanedAttackFrame\(id, a, idx\) : null;/);
  assert.ok(!/tintedFrame|ATTACK_TINT/.test(sprites), 'old fixed-angle slash tint path is gone');
  // Co-op wire keeps floor aimAngle and projected screen aimX/aimY; guest input sends floor a.
  assert.match(game, /hp: r1\(p\.hp\), mhp: p\.maxHp, aa: r2\(p\.aimAngle\), ax: r2\(p\.aimX\), ay: r2\(p\.aimY\),/);
  assert.match(game, /p\.aimAngle = o\.aa; p\.aimX = o\.ax; p\.aimY = o\.ay;/);
  assert.match(game, /a: Math\.round\(\(lp \? lp\.aimAngle : -Math\.PI \/ 2\) \* 100\) \/ 100,/);
});

test('unseen boon history is weighted per player, saved locally and synced in co-op', () => {
  const game = read('js/game.js'), core = read('js/core.js');
  assert.match(core, /const BOON_UNSEEN_MULT = 2;/);
  assert.match(core, /function rollUpgradesFor\(classId, n, rng, seen\)/);
  assert.match(core, /const seenSet = boonSet\(seen\);/);
  assert.match(core, /const leftOf = \(entries\) => withHistory\(entries\.filter\(e => out\.indexOf\(e\[0\]\) === -1\)\);/);
  assert.match(core, /else if \(ownLeft\(\) && rand\(\) < \.75\)/);
  assert.ok(!/rand\(\) < \.75[^\n]*seen/.test(core), 'common-card rule is unchanged');
  // Save format and migration.
  assert.match(game, /musicVol: 100, sfxVol: 100, boonsSeen: \[\], boonsPicked: \[\] \};/);
  assert.match(game, /out\.boonsSeen = s\.boonsSeen;\n\s*out\.boonsPicked = s\.boonsPicked;/);
  const fresh = game.match(/function applyFreshSaga\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(fresh, 'applyFreshSaga found');
  assert.ok(!/boonsSeen|boonsPicked/.test(fresh[1]), 'resetSagaProgress keeps boon history');
  assert.match(game, /save\.boonsSeen = ns; save\.boonsPicked = np;\n\s*writeSave\(\);/);
  // Players carry their own history; host seeds the local save and accepts the guest's list.
  assert.match(game, /function rollUpgradesFor\(p, n\) \{ return Core\.rollUpgradesFor\(p && p\.classId, n, Math\.random, p && p\.boonsSeen\); \}/);
  assert.match(game, /boonsSeen: \[\], boonsPicked: \[\],/);
  assert.match(game, /const p = createPlayer\(nextNetId\+\+, slot, false, data\.cl\);\n\s*p\.name = joinRes\.name;\n[\s\S]{0,220}p\.boonsSeen = Core\.cleanBoonList\(data\.bs, UPGRADE_IDS\);\n\s*p\.boonsPicked = Core\.cleanBoonList\(data\.bp, UPGRADE_IDS\);/);
  assert.match(game, /safeSend\(conn, \{ t: 'join', name: save\.name \|\| '', cl: net\.pickClass \|\| 'bjorn', bs: save\.boonsSeen \|\| \[\], bp: save\.boonsPicked \|\| \[\] \}\);/);
  assert.match(game, /seedPlayerBoonHistory\(p\);/);
  // Offered cards are marked when rolled; picks are marked when chosen or auto-picked.
  const upgrade = game.match(/function beginUpgradePhase\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(upgrade && /p\.upgradeChoices = rollUpgradesFor\(p, 3\);\n\s*markBoonOffered\(p, p\.upgradeChoices\);/.test(upgrade[1]));
  const pick = game.match(/function hostSetPick\(p, i\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(pick && /p\.upgradePick = choice;\n\s*markBoonPicked\(p, choice\);/.test(pick[1]));
  const finish = game.match(/function finishUpgradePhase\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(finish && /if \(p\.upgradePick\) \{\n\s*markBoonPicked\(p, p\.upgradePick\);/.test(finish[1]));
  const joined = game.match(/function onGuestJoined\(p, slot\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(joined && /p\.upgradeChoices = rollUpgradesFor\(p, 3\);\n\s*markBoonOffered\(p, p\.upgradeChoices\);/.test(joined[1]));
  // Full snapshots carry history for the guest's local save and structure changes force a full snapshot.
  assert.match(game, /o\.bs = p\.boonsSeen \|\| \[\];\n\s*o\.bp = p\.boonsPicked \|\| \[\];/);
  assert.match(game, /\+ \(p\.boonsSeen \? p\.boonsSeen\.join\(','\) : ''\) \+ ':' \+ \(p\.boonsPicked \? p\.boonsPicked\.join\(','\) : ''\)/);
  assert.match(game, /if \(p\.isLocal && Array\.isArray\(o\.bs\)\) \{\n\s*p\.boonsSeen = Core\.cleanBoonList\(o\.bs, UPGRADE_IDS\);\n\s*p\.boonsPicked = Core\.cleanBoonList\(o\.bp, UPGRADE_IDS\);\n\s*saveBoonHistory\(p\.boonsSeen, p\.boonsPicked\);/);
});

test('extra hard wave runs after wave 1, uses the boss enemy set and has its own HUD marker', () => {
  const html = read('index.html'), game = read('js/game.js'), css = read('style.css'), core = read('js/core.js');
  assert.match(html, /id="waveMarker"/);
  assert.match(html, /WAVE 1 OF 2 · HARD WAVE NEXT/);
  assert.match(css, /\.wave-marker\.hard/);
  assert.match(core, /function stageWaveSpec\(cycle, partySize, wave\)/);
  // Enemy stats and spawning take the wave spec without changing the normal wave.
  assert.match(game, /function enemyStatsFor\(kind, index, cycle, partySize, difficultyId, wave\)/);
  assert.match(game, /const spec = Core\.stageWaveSpec\(cyc, party, wave\);/);
  assert.match(game, /\* spec\.hpMul;/);
  assert.match(game, /\* spec\.dmgMul;/);
  assert.match(game, /\* spec\.speedMul;/);
  assert.match(game, /windup: base\.windup \* pace \* spec\.windupMul, recover: base\.recover \* pace \* spec\.recoverMul,/);
  assert.match(game, /function spawnStageEnemies\(index, wave\) \{/);
  assert.match(game, /const spec = Core\.stageWaveSpec\(game\.cycle \|\| 1, players\.length \|\| 1, wv\);/);
  assert.match(game, /const e = createEnemy\(kind, x, y, index, null, wv\);/);
  assert.match(game, /e\.gapMul = spec\.gapMul;/);
  // Wave 1 -> hard wave -> boss, with a banner and a snapshot for co-op.
  assert.match(game, /if \(\(game\.stageWave \|\| 0\) === 0\) beginHardWave\(\);\s*\n\s*else beginBossFight\(game\.roundIndex\);/);
  const hard = game.match(/function beginHardWave\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(hard, 'beginHardWave found');
  assert.match(hard[1], /spawnStageEnemies\(index, 1\)/);
  assert.match(hard[1], /title: 'HARD WAVE'/);
  assert.match(hard[1], /if \(net\.mode === 'host'\) hostSendSnapshot\(\);/);
  assert.match(game, /spawnStageEnemies\(index, 0\);/);
  assert.match(game, /game\.stageWave = 0;\n\s*spawnStageEnemies\(index, 0\);/);
  // HUD wave marker shows both waves and hides for the boss.
  assert.match(game, /const waveText = wave > 0 \? 'WAVE 2 OF 2 · HARD WAVE' : 'WAVE 1 OF 2 · HARD WAVE NEXT';/);
  assert.match(game, /waveMarkerEl\.classList\.toggle\('hard', wave > 0\);/);
  // Co-op snapshot carries the wave and the guest applies it.
  assert.match(game, /sg: \{ a: game\.stageActive \? 1 : 0, tot: game\.stageTotal, kil: game\.stageKilled, cl: r2\(game\.stageClearT\), wv: game\.stageWave \|\| 0 \},/);
  assert.match(game, /game\.stageWave = sg\.wv \|\| 0;/);
  assert.match(game, /createEnemyVisual\(kind, o\.x, o\.y, o\.sd \|\| 0, game\.roundIndex, game\.stageWave \|\| 0\)/);
  // Pickup timer carries across both waves and resets for the boss; boons stay once per boss.
  assert.match(game, /game\.pickupT = rand\(10, 16\);/);
  assert.match(game, /game\.pickupT = rand\(20, 27\);/);
});

test('arena grade and grunge overlay is baked once and drawn as one image', () => {
  const art = read('js/art.js'), arenaArt = read('js/arenaart.js');
  assert.match(arenaArt, /function drawWeatherGrade\(c, arena\)/);
  assert.match(arenaArt, /drawWeather, drawWeatherGrade \};/);
  assert.match(art, /const grungeOverlays = \[null, null, null, null, null\];/);
  assert.match(art, /function buildGrungeOverlays\(\)/);
  assert.match(art, /IB\.ArenaArt\.drawWeatherGrade\(c, arena\);/);
  assert.match(art, /c\.globalAlpha = \.82; c\.drawImage\(grungeCanvas, 0, 0\);/);
  assert.match(art, /const arenaOverlay = arena >= 1 && arena <= 4 \? grungeOverlays\[arena\] : null;/);
  assert.match(art, /if \(arenaOverlay\) c\.drawImage\(arenaOverlay, 0, 0\);/);
  const frozen = arenaArt.match(/function weatherFrozen\(c, t\) \{[\s\S]*?\n  \}/);
  assert.ok(frozen && !frozen[0].includes('createRadialGradient'), 'frozen live weather has no static vignette');
  const drowned = arenaArt.match(/function weatherDrowned\(c, t\) \{[\s\S]*?\n  \}/);
  assert.ok(drowned && !drowned[0].includes('rgba(10,60,60,0)'), 'drowned live weather has no static vignette');
  const doom = arenaArt.match(/function weatherDoom\(c, t\) \{[\s\S]*?\n  \}/);
  assert.ok(doom && !doom[0].includes('createLinearGradient') && !doom[0].includes('rgba(60,8,4,.3)'), 'doom live weather has no static grade');
});

test('PvP 1v1 duel uses the co-op room flow with two fighters and a separate rematch screen', () => {
  const html = read('index.html'), game = read('js/game.js');
  assert.match(html, /<button class="btn btn-secondary" id="pvpBtn" type="button">PVP 1V1<\/button>/);
  assert.match(html, /<section class="screen hidden" id="duelEnd" aria-label="Duel result">/);
  assert.match(html, /id="duelRematchBtn" type="button">REMATCH</);
  assert.match(html, /id="duelMenuBtn" type="button">RETURN TO MAIN MENU</);
  assert.match(game, /const pvpBtn = document\.getElementById\('pvpBtn'\);/);
  assert.match(game, /if \(pvpBtn\) pvpBtn\.addEventListener\('click', pvpOpen\);/);
  assert.match(game, /function maxPlayers\(\) \{ return net\.pvp \? 2 : MAX_PLAYERS; \}/);
  const pvpOpen = game.match(/function pvpOpen\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(pvpOpen, 'pvpOpen found');
  assert.match(pvpOpen[1], /goToMenu\('', ''\);/);
  assert.match(pvpOpen[1], /net\.pvp = true;\n\s*net\.mode = 'host'; net\.code = makeRoomCode\(\);/);
  assert.match(pvpOpen[1], /showLobby\(game\.lobbyRoster, true\);/);
  assert.ok(!/resetSagaProgress|applyFreshSaga/.test(pvpOpen[1]), 'hosting a duel keeps the solo saga');
  // Lobby: two slots, duel title/hint, start needs two fighters and an open host peer.
  assert.match(game, /lobbyStartBtn\.textContent = net\.pvp \? 'START THE DUEL' : 'BEGIN THE RAID';/);
  assert.match(game, /lobbyStartBtn\.disabled = !\(isHost && net\.status === 'ready' && \(!net\.pvp \|\| list\.length >= 2\)\);/);
  assert.match(game, /lobbyTitle\.textContent = net\.pvp \? 'PVP DUEL 1V1' : 'CO-OP RAID';/);
  assert.match(game, /for \(let i = 0; i < maxPlayers\(\); i\+\+\)/);
  assert.match(game, /for \(let i = 0; i < maxPlayers\(\); i\+\+\) if \(!players\.some\(p => p\.slot === i\)\) return i;/);
  // Welcome tells the guest this is a duel before the lobby renders; join waits for welcome to reset co-op.
  assert.match(game, /pv: net\.pvp \? 1 : 0 \}\);/);
  assert.match(game, /net\.pvp = !!data\.pv;/);
  const join = game.match(/function joinRoom\(rawCode, classId\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(join, 'joinRoom found');
  assert.ok(!/resetSagaProgress/.test(join[1]), 'a PvP guest keeps the solo saga; co-op resets on welcome');
  assert.match(game, /if \(!net\.pvp\) resetSagaProgress\(\);/);
  // Third joiner is refused, and a duel in progress refuses new joins.
  assert.match(game, /if \(net\.pvp && game\.state !== 'lobby'\) \{ safeSend\(conn, \{ t: 'busy', pv: 1 \}\); closeConnSoon\(conn, 160\); return; \}/);
  assert.match(game, /if \(players\.length >= maxPlayers\(\)\) \{ rejectFullConn\(conn\); return; \}/);
  assert.match(game, /safeSend\(conn, \{ t: 'full', pv: net\.pvp \? 1 : 0 \}\);/);
  assert.match(game, /goToMenu\(data\.pv \? 'That duel is already full \(2 fighters max\)\.' : 'That warband is full \(4 Vikings max\)\.', 'err'\);/);
  // Start: lobby start goes to the duel starter, not the co-op run setup.
  assert.match(game, /if \(net\.pvp\) \{ startPvpMatch\(\); return; \}/);
  const start = game.match(/function startPvpMatch\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(start, 'startPvpMatch found');
  assert.match(start[1], /if \(net\.mode !== 'host' \|\| !net\.pvp\) return;/);
  assert.match(start[1], /players\.length < 2 \|\| !hasOpenGuest\(\)/);
  assert.match(start[1], /game\.state = 'playing';/);
  assert.match(start[1], /resetPlayerRunState\(p\);/);
  assert.match(start[1], /p\.x = xs\[i\] != null \? xs\[i\] : ARENA\.cx; p\.y = ARENA\.cy;/);
  assert.match(start[1], /hostSendSnapshot\(\);/);
  assert.ok(!/recordEndRun|recordRun|saveBest|resetSagaProgress|applyFreshSaga|writeSave/.test(start[1]), 'starting a duel writes no saga or board data');
});

test('PvP duels are host-authoritative, use class combat on the floor plane and never touch the saga or leaderboards', () => {
  const game = read('js/game.js');
  // Host runs the normal player simulation (charge, block, dash, attacks) with no stage or hazards.
  assert.match(game, /if \(net\.pvp\) \{\n\s*game\.runTime \+= dt;\n\s*for \(const p of players\) updatePlayer\(p, dt\);\n\s*updateBursts\(dt\);\n\s*return;\n\s*\}/);
  assert.match(game, /function inMud\(p\) \{\n\s*if \(net\.pvp \|\| game\.arena !== 0\) return false;/);
  assert.match(game, /function onIce\(p\) \{\n\s*if \(net\.pvp \|\| game\.arena !== 1\) return false;/);
  assert.match(game, /\/\/ Duel auto-aim always points at the other fighter on the floor plane\.[\s\S]{0,240}Core\.screenToFloorAngle\(t\.x - p\.x, t\.y - p\.y\)/);
  // Duel hits use the same floor-plane swing test and hurtPlayer block/armor/parry/dash rules as PvE.
  assert.match(game, /if \(net\.pvp\) \{ pvpMeleeHit\(p, a\); return; \}/);
  const hit = game.match(/function pvpMeleeHit\(p, a\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(hit, 'pvpMeleeHit found');
  assert.match(hit[1], /const target = players\.find\(t => t !== p && !t\.dead\);/);
  assert.match(hit[1], /meleeShapeHits\(a, p\.x, p\.y, target\.x, target\.y, target\.r \|\| 20\)/);
  assert.match(hit[1], /hurtPlayer\(target, dmg, p\.x, p\.y, heavy \? 1 : \.6, src\)/);
  assert.match(hit[1], /if \(target\.dead\) \{ endPvpRound\(p, target\); return; \}/);
  const end = game.match(/function endPvpRound\(winner, loser\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(end, 'endPvpRound found');
  assert.match(end[1], /game\.state = 'ended';/);
  assert.match(end[1], /showDuelEnd\(info, false\);/);
  assert.match(end[1], /hostSendSnapshot\(\);/);
  assert.ok(!/recordEndRun|recordRun|saveBest|resetSagaProgress|applyFreshSaga|writeSave|resetSaga/.test(end[1]), 'a duel round never records a run, best score or saga reset');
  // Guest result handling: duel branch shows the duel overlay and returns before any saga reset.
  const ended = game.match(/function applySnapshotEnded\(s, prevState\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(ended, 'applySnapshotEnded found');
  assert.match(ended[1], /if \(info && info\.pvp\) \{[\s\S]*?showDuelEnd\(info, true\);\n\s*return;\n\s*\}/);
  const pvpEndedBranch = ended[1].match(/if \(info && info\.pvp\) \{([\s\S]*?)return;/);
  assert.ok(pvpEndedBranch && !/resetSagaProgress|showEndScreen|recordEndRun/.test(pvpEndedBranch[1]));
  // Rematch: host starts the next round; guest asks the host.
  const rematch = game.match(/function hostHandleRematch\(conn, p, data\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(rematch, 'hostHandleRematch found');
  assert.match(rematch[1], /if \(!net\.pvp \|\| game\.state !== 'ended'\) return;/);
  assert.match(rematch[1], /if \(game\.endInfo && game\.endInfo\.abandoned\) return;/);
  assert.match(rematch[1], /startPvpMatch\(\);/);
  assert.match(game, /const HOST_HANDLERS = \{\n\s*in: hostHandleInput, pick: hostHandlePick, name: hostHandleName, class: hostHandleClass, bye: hostHandleBye, rematch: hostHandleRematch\n\};/);
  assert.match(game, /function duelRematch\(\) \{[\s\S]*?else if \(net\.mode === 'guest' && guestCanSend\(\)\) \{\n\s*sendGuest\(\{ t: 'rematch' \}\);/);
  // Drops: guest leaving ends in an OPPONENT LEFT screen; host leaving shows THE HOST LEFT.
  const left = game.match(/function onPvpGuestLeft\(p\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(left, 'onPvpGuestLeft found');
  assert.match(left[1], /title: 'OPPONENT LEFT', text: `\$\{p\.name\} left the duel\.`/);
  assert.match(left[1], /showDuelEnd\(info, false\);/);
  assert.match(game, /if \(net\.pvp\) \{ if \(entry\.player\) onPvpGuestLeft\(entry\.player\); return; \}/);
  const closed = game.match(/function onGuestConnClosed\(conn\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(closed, 'onGuestConnClosed found');
  assert.match(closed[1], /title: 'THE HOST LEFT', text: 'The host left the duel\.'/);
  assert.match(closed[1], /goToMenu\('The host left the duel\.', ''\);/);
  assert.match(game, /title: 'THE HOST LEFT', text: 'The host connection was lost\.'/);
  // Heartbeat fallback if the socket hangs during a duel.
  assert.match(game, /if \(now - \(e\.lastSeen \|\| now\) > 7000\)/);
  assert.match(game, /now - net\.lastHostSeenAt > 7000/);
  // Leaving PvP keeps the solo saga; co-op leaving still resets it.
  const go = game.match(/function goToMenu\(message, kind\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(go, 'goToMenu found');
  assert.match(go[1], /const wasPvp = !!net\.pvp;/);
  assert.match(go[1], /if \(\(wasHost \|\| wasGuest\) && !wasPvp\) resetSagaProgress\(\);/);
  assert.match(go[1], /net\.pvp = false; net\.lastHostSeenAt = 0;/);
  assert.match(game, /if \(net\.mode !== 'guest' && game\.practice == null && !net\.pvp\) resetSagaProgress\(\);/);
});

test('PvP HUD shows both names and health bars, with rematch and safe menu exit on the result screen', () => {
  const game = read('js/game.js'), css = read('style.css');
  const centre = game.match(/function syncHudCentre\(diff\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(centre, 'syncHudCentre found');
  assert.match(centre[1], /if \(net\.pvp\) \{\n\s*\/\/ Centre bar shows the rival's health and name; the left bar is the local fighter\./);
  assert.match(centre[1], /let foe = null;\n\s*for \(const p of players\) \{ if \(p !== lp\) \{ foe = p; break; \} \}/);
  assert.match(centre[1], /bossNameEl\.textContent = foe \? foe\.name : 'WAITING FOR RIVAL';/);
  assert.match(centre[1], /PVP DUEL · \$\{foe\.dead \? 'DOWN' : Math\.max\(0, Math\.ceil\(foe\.hp\)\) \+ ' \/ ' \+ foe\.maxHp \+ ' HP'\}/);
  assert.match(centre[1], /if \(hudCache\.boss !== bpct\) \{ hudCache\.boss = bpct; bossFill\.style\.width = bpct \+ '%'; \}/);
  // Local bar + party list carry the local fighter and both names/bars; character labels show in multiplayer.
  assert.match(game, /hudPlayerName\.textContent = lp\.name;/);
  assert.match(game, /hpText\.textContent = `\$\{Math\.max\(0, Math\.ceil\(lp\.hp\)\)\} \/ \$\{lp\.maxHp\}`;/);
  assert.match(game, /function renderPartyList\(\) \{[\s\S]*?<span class="party-name">\$\{escapeHtml\(p\.name\)\}\$\{p\.isLocal \? ' \(YOU\)' : ''\}<\/span>[\s\S]*?<span class="party-bar"><i style="width:\$\{pct\}%;/);
  assert.match(game, /const labelOpts = players\.length > 1 \? labelOptsOn : labelOptsOff;/);
  assert.match(game, /hudDiffEl\.textContent = net\.pvp \? 'PVP · 1V1' :/);
  assert.match(game, /hudCycleEl\.textContent = net\.pvp \? 'PVP 1V1' :/);
  // Result screen text, buttons and styles.
  assert.match(game, /duelEndTitle\.textContent = abandoned \? \(info\.title \|\| 'DUEL ENDED'\) : \(win \? 'VICTORY' : 'DEFEAT'\);/);
  assert.match(game, /duelEndNames\.textContent = \(!abandoned && info\.winnerName && info\.loserName\) \? `\$\{info\.winnerName\}  vs  \$\{info\.loserName\}` : '';/);
  assert.match(game, /duelRematchBtn\.classList\.toggle\('hidden', abandoned\);/);
  assert.match(game, /if \(duelRematchBtn\) duelRematchBtn\.addEventListener\('click', duelRematch\);/);
  assert.match(game, /if \(duelMenuBtn\) duelMenuBtn\.addEventListener\('click', \(\) => goToMenu\('', ''\)\);/);
  assert.match(css, /\.duel-actions \{\n\s*display: flex;\n\s*flex-wrap: wrap;/);
  assert.match(css, /\.lobby-card\.pvp \.lobby-hint span \{ color: #ffb066; \}/);
  // Keyboard: Enter asks for a rematch, Escape leaves safely.
  const keys = game.match(/function onKeyDown\(e\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(keys, 'onKeyDown found');
  assert.match(keys[1], /if \(game\.state === 'ended' && net\.pvp\) \{\n\s*if \(e\.repeat\) return;\n\s*if \(e\.code === 'Escape'\) \{ e\.preventDefault\(\); goToMenu\('', ''\); return; \}/);
  assert.match(keys[1], /if \(e\.code === 'Enter' \|\| e\.code === 'NumpadEnter'\) \{\n\s*if \(tag === 'button'\) return;\n\s*e\.preventDefault\(\);\n\s*duelRematch\(\);/);
  // Pause rules: duel pause text keeps the solo saga; guest local pause offers LEAVE THE DUEL.
  assert.match(game, /'You will return to the main menu and leave the duel\. Your solo saga is unchanged\.'/);
  assert.match(game, /if \(quitBtn\) quitBtn\.textContent = net\.pvp \? 'LEAVE THE DUEL' : 'LEAVE THE RAID';/);
  assert.match(game, /goToMenu\(net\.pvp \? 'You left the duel\.' : 'You left the raid\.', ''\);/);
  // hideAllOverlays includes the duel overlay so menu/rematch transitions clear it.
  const hide = game.match(/function hideAllOverlays\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(hide && /if \(duelEndEl\) duelEndEl\.classList\.add\('hidden'\);/.test(hide[1]));
});

test('new bosses behave: rotation, stage sets, scaling, 10-boss cycle finish and leaderboard records', () => {
  const game = read('js/game.js');
  const Core = require('../js/core.js');
  const pal = {
    syldr: { color: '#b45cff', aura: '#8b3dff' },
    fafnir: { color: '#d62828', aura: '#ff3b2e', breathPal: [], breathP: [], breathCore: '#000', smoke: '#000' },
    hrimgrim: { color: '#f2c94c', aura: '#f2c94c' },
    nidhogg: { color: '#9fce58', aura: '#9fce58' }
  };
  const block = (start, end) => {
    const i = game.indexOf(start), j = game.indexOf(end, i);
    assert.ok(i >= 0 && j > i, 'missing source block ' + start);
    return game.slice(i, j + end.length);
  };
  const arenas = block('const ARENAS = [', '\n];');
  const bosses = block('const BOSSES = [', '\n];');
  const sets = block('const ENEMY_SETS = [', '\n];');
  const bonus = game.match(/const KILL_BONUS = \[[^\]]+\];/)[0];
  const bossCount = game.match(/const BOSS_COUNT = (\d+);/)[1];
  const tunes = ['BOSS_HP_TUNE', 'BOSS_DMG_TUNE', 'BOSS_SPEED_TUNE']
    .map(n => game.match(new RegExp('const ' + n + ' = [^;]+;'))[0]).join('\n');
  // One-line scaling functions, evaluated from the real game source with the real Core multipliers.
  const fns = ['bossBaseHp', 'bossDmgMul', 'bossSpeedMul', 'bossCastMul', 'bossExtra']
    .map(n => game.match(new RegExp('function ' + n + '\\([^\\n]+'))[0]).join('\n');
  const ctx = { IB: { BOSS_PAL: pal }, Core };
  vm.runInNewContext(`
    const SYL = IB.BOSS_PAL.syldr, FAF = IB.BOSS_PAL.fafnir, HRI = IB.BOSS_PAL.hrimgrim, NID = IB.BOSS_PAL.nidhogg;
    const cycleHpMul = Core.cycleHpMul, cycleDmgMul = Core.cycleDmgMul, cycleSpeedMul = Core.cycleSpeedMul;
    ${arenas}
    ${bosses}
    ${bonus}
    ${sets}
    const BOSS_COUNT = ${bossCount};
    ${tunes}
    ${fns}
    globalThis.__saga = { ARENAS, BOSSES, KILL_BONUS, ENEMY_SETS, BOSS_COUNT, bossBaseHp, bossDmgMul, bossSpeedMul, bossCastMul, bossExtra };
  `, ctx);
  const d = ctx.__saga;
  assert.equal(d.BOSS_COUNT, 10);
  assert.equal(d.BOSSES.length, 10);
  assert.equal(d.ENEMY_SETS.length, 10);
  assert.equal(d.ARENAS.length, 5);
  // Rotation: two bosses per arena, the arena changes every two bosses, new lords hold the fifth arena.
  assert.deepEqual(Array.from(d.BOSSES, b => b.key), ['skarn', 'syldr', 'vargr', 'fafnir', 'mordred', 'ran', 'eirvig', 'ironblood', 'hrimgrim', 'nidhogg']);
  d.BOSSES.forEach((b, i) => assert.equal(b.arena, Math.floor(i / 2), b.key + ' arena'));
  for (let a = 0; a < 5; a++) assert.equal(d.BOSSES.filter(b => b.arena === a).length, 2, 'arena ' + a + ' holds two bosses');
  assert.equal(d.ARENAS[4].name, 'THE STORM-HOWE');
  assert.deepEqual([d.BOSSES[8].key, d.BOSSES[9].key], ['hrimgrim', 'nidhogg']);
  // New stages: themed melee and ranged foe sets with the same wave/pickup rules.
  assert.equal(d.ENEMY_SETS[8].name, 'THE GALEBOUND');
  assert.deepEqual([d.ENEMY_SETS[8].melee.art, d.ENEMY_SETS[8].ranged.art], ['skull', 'seer']);
  assert.equal(d.ENEMY_SETS[9].name, 'BARROW SWARM');
  assert.deepEqual([d.ENEMY_SETS[9].melee.art, d.ENEMY_SETS[9].ranged.art], ['rat', 'archer']);
  assert.ok(d.ENEMY_SETS[8].hpMul > d.ENEMY_SETS[7].hpMul && d.ENEMY_SETS[9].hpMul > d.ENEMY_SETS[8].hpMul);
  // Rewards and patterns: ten entries, growing, new bosses have an enrage-only pattern.
  assert.equal(d.KILL_BONUS.length, 10);
  for (let i = 1; i < 10; i++) assert.ok(d.KILL_BONUS[i] > d.KILL_BONUS[i - 1], 'kill bonus grows at ' + i);
  for (const i of [8, 9]) {
    assert.ok(d.BOSSES[i].rage.length > d.BOSSES[i].baseCount, d.BOSSES[i].key + ' rage pattern');
    assert.ok(d.BOSSES[i].rage.length > d.BOSSES[i].patterns.length, d.BOSSES[i].key + ' rage extends the pattern list');
    assert.notDeepEqual(Array.from(d.BOSSES[i].rage).slice(0, d.BOSSES[i].patterns.length), Array.from(d.BOSSES[i].patterns), 'rage changes the attack order');
  }
  // Scaling: all ten bosses, including 9 and 10, grow with cycle, boons and boss order with the same formulas.
  const neutral = { hpMul: 1, dmgMul: 1, speedMul: 1 };
  const boon = Core.boonScaleFor([{ upgrades: ['vigor', 'sweep'] }], { vigor: { power: .30 }, sweep: { power: .14 } });
  assert.ok(boon.hpMul > 1 && boon.dmgMul > 1 && boon.speedMul > 1);
  d.BOSSES.forEach((b, i) => {
    const hp1 = d.bossBaseHp(b.hp, 1, neutral, null), hp2 = d.bossBaseHp(b.hp, 2, neutral, null), hpb = d.bossBaseHp(b.hp, 1, boon, null);
    assert.ok(hp2 > hp1, b.key + ' cycle health');
    assert.ok(hpb > hp1, b.key + ' boon health');
    assert.ok(d.bossDmgMul(i, 2, neutral, null) > d.bossDmgMul(i, 1, neutral, null), b.key + ' cycle damage');
    assert.ok(d.bossDmgMul(i, 1, boon, null) > d.bossDmgMul(i, 1, neutral, null), b.key + ' boon damage');
    assert.ok(d.bossSpeedMul(i, 2, neutral, null) > d.bossSpeedMul(i, 1, neutral, null), b.key + ' cycle speed');
    assert.ok(d.bossSpeedMul(i, 1, boon, null) > d.bossSpeedMul(i, 1, neutral, null), b.key + ' boon speed');
  });
  assert.ok(d.bossBaseHp(d.BOSSES[8].hp, 1, neutral, null) > d.bossBaseHp(d.BOSSES[7].hp, 1, neutral, null), 'Hrimgrim is tougher than The Ironblood');
  assert.ok(d.bossBaseHp(d.BOSSES[9].hp, 1, neutral, null) > d.bossBaseHp(d.BOSSES[8].hp, 1, neutral, null), 'Nidhogg is the toughest');
  assert.ok(d.bossCastMul(2, boon, null) < d.bossCastMul(1, neutral, null), 'cast speed grows with cycle and boons');
  assert.ok(d.bossCastMul(9, boon, null) >= 1 / 1.6 - 1e-9, 'cast speed stays within the 1.6x cap');
  assert.equal(d.bossExtra(9, 1), 4, 'boss 9 extra projectiles follow the existing order rule');
  assert.equal(d.bossExtra(10, 1), 4, 'boss 10 extra projectiles follow the existing order rule');
  assert.equal(d.bossExtra(10, 9), 5, 'extra projectiles cap at 5');
  // The cycle finishes on boss 10 (roundIndex 9) and New Cycle resets progress for a fresh saga.
  assert.match(game, /if \(game\.practice != null \|\| game\.roundIndex >= BOSSES\.length - 1\) \{\s*endGame\(true\);/);
  assert.match(game, /if \(prac == null && save\.highestBoss >= BOSS_COUNT\) \{ save\.cycle\+\+; save\.highestBoss = 0; writeSave\(\); \}/);
  assert.match(game, /if \(save\.highestBoss >= BOSS_COUNT\) \{\s*menuProgressEl\.textContent = `ALL \$\{BOSS_COUNT\} BOSSES SLAIN/);
  // Leaderboard records: cleanRun keeps 10 cleared bosses and clamps anything above the 10-boss cycle.
  const cleanRunSrc = game.slice(game.indexOf('function cleanRun(r) {'), game.indexOf('\nfunction loadRuns() {'));
  const classIds = ['bjorn', 'halvar', 'astrid', 'sigrun'];
  const lctx = {
    Core, CLASS_BY_ID: Object.fromEntries(classIds.map(id => [id, { id }])), CLASS_IDS: classIds,
    DIFFICULTY_BY_ID: { easy: { id: 'easy' }, normal: { id: 'normal' }, hard: { id: 'hard' } }, BOSS_COUNT: 10,
    cleanPlayerName: Core.cleanPlayerName, cleanParty: Core.cleanParty
  };
  vm.runInNewContext(cleanRunSrc + '\nglobalThis.__cleanRun = cleanRun;', lctx);
  const cleanRun = lctx.__cleanRun;
  const base = { at: 1790000000000, id: 'run-1', name: 'RUNE', cls: 'halvar', cycle: 1, diff: 'normal', score: 27100, party: [], bosses: 10 };
  assert.equal(cleanRun(base).bosses, 10, 'a ten-boss victory is kept');
  assert.equal(cleanRun(Object.assign({}, base, { bosses: 12 })).bosses, 10, 'bosses clamp to 10');
  assert.equal(cleanRun(Object.assign({}, base, { bosses: 9 })).bosses, 9, 'boss 9 progress is kept');
  assert.equal(cleanRun(Object.assign({}, base, { bosses: 8 })).bosses, 8, 'old eight-boss record still loads');
  assert.equal(cleanRun(Object.assign({}, base, { bosses: -3 })).bosses, 0);
  assert.equal(cleanRun(Object.assign({}, base, { bosses: 'ten' })).bosses, 0);
  const sorted = Core.sortRuns([cleanRun(Object.assign({}, base, { id: 'a', score: 100, bosses: 9 })), cleanRun(Object.assign({}, base, { id: 'b', score: 300, bosses: 10 }))]);
  assert.deepEqual(sorted.map(r => r.id), ['b', 'a']);
  assert.equal(sorted[0].bosses, 10);
});
