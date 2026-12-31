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
  const game = read('js/game.js'), art = read('js/art.js'), fx = read('js/fxart.js'), sprites = read('js/sprites.js');
  assert.match(game, /const CHARGE_HOLD_DELAY = Core\.CHARGE_HOLD_DELAY;/);
  assert.equal(/CHARGE_TAP/.test(game), false);
  assert.equal((game.match(/const hold = Core\.chargeHoldStep\(p\.chargeHoldT \|\| 0, dt, CHARGE_HOLD_DELAY\);/g) || []).length, 2, 'host update and local guest prediction use the same hold step');
  assert.match(game, /CHARGE_HOLD_DELAY \* 1000/);
  // The old ring painter, crouch pose and glow pose are gone. The normal
  // stance stays; a silhouette tint on the same frame shows the charge.
  assert.match(art, /function chargeStateFor\(p, t\)/);
  assert.equal(/chargePose|drawPlayerCharge/.test(art), false, 'old charge pose and outer glow are removed');
  assert.equal(/function chargePose|function drawPlayerCharge/.test(read('js/sprites.js')), false);
  assert.match(art, /const chg = chargeStateFor\(p, t\);/);
  assert.match(art, /IB\.Sprites\.drawPlayer\(c, p, t, chg\)/);
  assert.match(art, /if \(!p \|\| !p\.charging \|\| p\.dead\) return null;/);
  // Every weapon type (one per class) has a charge colour entry in its own colours.
  for (const k of ['sword', 'axe', 'spear', 'unarmed']) assert.match(art, new RegExp(k + ':\\s*\\{ col:'));
  assert.match(art, /const ready = k >= \.999;/);
  assert.match(art, /const remaining = ready \? Math\.max\(0, win - readyT\) : 0;/);
  assert.match(art, /const warn = ready && warnAt > 0 && remaining <= warnAt;/);
  assert.match(art, /function chargeWarningFlash\(warn, t\) \{[\s\S]*?return warn && \(Math\.floor\(\(t \|\| 0\) \* 10\) % 2 === 0\);/);
  assert.match(art, /const flash = chargeWarningFlash\(warn, t\);/);
  assert.match(art, /return \{ readyT, remaining, warn, flash, pulse \};/);
  assert.match(art, /const readyFlash = chargeReadyFlashFor\(p, ready, t\);/);
  assert.match(art, /warn: st\.warn, flash: st\.flash, readyFlash: readyFlash/);
  // One quick sprite pulse when the ready window opens, in the existing weapon colour.
  assert.match(art, /const flashMs = Math\.max\(0, tuneNum\('charge\.readyFlashMs', 220\)\);/);
  assert.match(art, /const flashS = Math\.max\(0, tuneNum\('charge\.readyFlash', 1\)\);/);
  assert.match(art, /const flashAt = p\.chargeReadyFlashAt;/);
  assert.match(art, /IB\.Core\.chargeReadyFlashAlpha\(flashAge, flashMs, flashS\)/);
  assert.match(game, /function markChargeReady\(p\) \{\n  p\.chargeReadyFired = true;\n  p\.chargeReadyFlashAt = game\.time;\n\}/);
  assert.match(game, /function advanceChargeReadyWindow\(p, dt\) \{/);
  assert.match(game, /if \(Core\.chargeReadyFlashStart\(!!p\.chargeReadyFired, wasReadyT, ready\.readyT, ready\.expired\)\) markChargeReady\(p\);/);
  assert.equal((game.match(/Core\.chargeReadyStep\(/g) || []).length, 1, 'one shared ready-window step for host and guest');
  assert.equal((game.match(/const ready = advanceChargeReadyWindow\(p, dt\);/g) || []).length, 2, 'host update and guest prediction both advance the ready window');
  assert.equal((game.match(/if \(hold\.started\) \{ p\.charging = true; p\.chargeT = 0; p\.chargeReadyT = 0; p\.chargeReadyFired = false; p\.chargeReadyFlashAt = -1; \}/g) || []).length, 2, 'a new charge resets the one-shot pulse on host and guest');
  assert.match(game, /chargeReadyFired: false, chargeReadyFlashAt: -1,/);
  assert.match(sprites, /var rf = Math\.max\(0, chg\.readyFlash \|\| 0\);/);
  assert.match(sprites, /var rfPx = Math\.max\(2, Math\.min\(5, Math\.round\(2 \+ 2 \* rfl\)\)\);/);
  assert.match(sprites, /var rfRim = chargeRimFrame\(id, frameImg, f, col, rfPx\);/);
  assert.match(sprites, /var rfCol = chargeTintFrame\(id, frameImg, f, hot\);/);
  assert.match(sprites, /var rfWarm = chargeTintFrame\(id, frameImg, f, col\);/);
  const rfAt = sprites.indexOf('var rf = Math.max(0, chg.readyFlash || 0);');
  const rfBlock = sprites.slice(rfAt, sprites.indexOf('c.restore();', rfAt));
  assert.equal(/arc\(|ellipse\(|translate\(|rotate\(|scale\(|createRadialGradient|moveTo\(/.test(rfBlock), false, 'ready flash paints only the sprite frame (no ground circle, orb or pose change)');
  assert.match(art, /const rf = Math\.max\(0, chg\.readyFlash \|\| 0\);/);
  assert.match(art, /ell\(c, 0, -68, 44, 60, rgba\(col, fl \* \.5\)\);/);
  assert.match(art, /ell\(c, 0, -68, 30, 44, rgba\(hot, Math\.min\(1, fl \* \.72\)\)\);/);
  // The charge draws as an additive colour tint over the same unmodified sprite.
  assert.match(sprites, /function drawPlayer\(c, p, t, chg\)/);
  assert.match(sprites, /var f = frameAt\(a, idx\);/);
  assert.match(sprites, /blit\(c, id, a, idx, tint\);/);
  assert.match(sprites, /if \(chg\) drawChargeTint\(c, id, tint, f, chg\);/);
  // Toned-down build-up tint and edge, with the hard 5 Hz warning flash kept.
  assert.match(sprites, /var orb = Math\.max\(0, tn\('charge\.orbSize', 0\)\);/);
  assert.match(sprites, /if \(orb > 0 && orbA > 0 && strength > 0\) \{/);
  assert.match(sprites, /colA = chg\.flash \? fk : \.06;/);
  assert.match(sprites, /hotA = chg\.flash \? \.78 \* fk : \.01;/);
  assert.match(sprites, /rimA = chg\.flash \? fk : \.02;/);
  assert.match(sprites, /rimPx = chg\.flash \? 3\.2 : \.5;/);
  assert.match(sprites, /colA = \.14 \+ \.34 \* k;/);
  assert.match(sprites, /hotA = \.03 \+ \.13 \* k \* k;/);
  assert.match(sprites, /rimA = \.30 \+ \.32 \* k;/);
  assert.match(sprites, /rimPx = \.6 \+ 1\.3 \* k;/);
  assert.match(sprites, /colA = \.55 \+ \.10 \* pu;/);
  assert.match(sprites, /hotA = \.18 \+ \.10 \* pu;/);
  assert.match(sprites, /rimA = \.62 \+ \.10 \* pu;/);
  assert.match(sprites, /rimPx = 1\.7 \+ \.5 \* pu;/);
  assert.match(sprites, /function tintRgba\(hex, a\)/);
  assert.match(sprites, /function chargeRimFrame\(id, frameImg, f, color, radius\)/);
  assert.match(sprites, /g\.globalCompositeOperation = 'destination-out';/);
  assert.match(sprites, /for \(var e = 0; e < 8; e\+\+\)/);
  assert.match(art, /function drawVectorChargeOrb\(c, chg, col, hot, glow, gOp, gSt, rad, orb\) \{\n\s*if \(orb <= 0\) return;/);
  assert.match(art, /a = chg\.flash \? Math\.min\(1, fk\) : \.06; halo = chg\.flash \? Math\.min\(1, \.85 \* fk\) : \.02;/);
  assert.match(art, /rad = \(chg\.flash \? 58 : 40\) \* Math\.max\(\.2, gSt\);/);
  assert.match(art, /hg\.addColorStop\(0, rgba\(hot, oa \* \.9\)\);/);
  // Full-charge particles are spawned from the player in the weapon colour.
  assert.match(game, /function spawnChargeParticlesFor\(p, dt\)/);
  assert.match(game, /if \(!tuneOn\('charge\.particles', true\)\) return null;/);
  assert.match(game, /for \(const p of players\) spawnChargeParticlesFor\(p, dt\);/);
  assert.match(sprites, /function chargeTintFrame\(id, frameImg, f, color\)/);
  assert.match(sprites, /g\.getImageData\(0, 0, d\.cw, d\.ch\)/);
  assert.match(sprites, /px\[i\] = Math\.round\(px\[i\] \* cr\);/);
  assert.match(sprites, /g\.putImageData\(im, 0, 0\);/);
  assert.equal(/source-in/.test(sprites), false, 'no flat silhouette that wipes out the sprite detail');
  assert.match(sprites, /c\.globalCompositeOperation = 'lighter';/);
  const dp = sprites.match(/function drawPlayer\(c, p, t, chg\) \{[\s\S]*?\n  \}/)[0];
  const tintAt = dp.indexOf('if (chg) drawChargeTint');
  assert.ok(tintAt > 0, 'drawPlayer applies the tint after the normal sprite blit');
  const bodyBeforeTint = dp.slice(dp.indexOf('var d = DATA[id]'), tintAt);
  assert.equal(/\bchg\b/.test(bodyBeforeTint), false, 'no chg-dependent pose logic runs before the tint call');
  const tintFn = sprites.match(/function drawChargeTint\(c, id, frameImg, f, chg\) \{[\s\S]*?\n  \}/);
  assert.ok(tintFn, 'drawChargeTint found');
  assert.equal(/\.scale\(|\.rotate\(|\.translate\(/.test(tintFn[0]), false, 'the charge tint never changes pose, scale or position');
  // 4 s ready window with a 2 s warning, host and guest share the helper.
  assert.match(game, /const CHARGE_READY_WINDOW = Core\.CHARGE_READY_WINDOW;/);
  assert.match(game, /const CHARGE_WARN_TIME = Core\.CHARGE_WARN_TIME;/);
  assert.equal((game.match(/const ready = advanceChargeReadyWindow\(p, dt\);/g) || []).length, 2, 'host update and guest prediction use the shared ready window');
  assert.match(game, /p\.chargeExpiredHold = true; p\.tapQueued = 0;/);
  assert.match(game, /CHARGE FADED/);
  assert.match(game, /if \(p\.chargeExpiredHold\) \{/);
  // Projectiles fly above the floor on the screen travel angle (no floor squash on the sprite), with a ground shadow.
  assert.match(fx, /const ang = \(vx \|\| vy\) \? Math\.atan2\(vy, vx\) : Math\.atan2\(Math\.sin\(p\.ang \|\| 0\) \* GYS, Math\.cos\(p\.ang \|\| 0\)\);/);
  assert.match(fx, /const spec = IB\.Core && IB\.Core\.projectileShadowSpec/);
  assert.match(fx, /const pixelLook = IB\.Draw && IB\.Draw\.pixelateEffect;/);
  assert.match(fx, /pixelLook\(c, sx, sy, \{ x: -96, y: -112, w: 192, h: 224 \}, look/);
  assert.match(fx, /let shadowStamp = null;/);
  assert.match(fx, /c\.drawImage\(stamp, -radius, -radius, radius \* 2, radius \* 2\);/);
  assert.match(fx, /lightning:   \{ src: 'assets\/fx\/lightning\.png'/);
  assert.match(fx, /darkbolt:    \{ src: 'assets\/fx\/darkbolt\.png'/);
});

test('ten-boss saga: arena five, two new lords, stages, counts and cycle trigger', () => {
  const html = read('index.html'), game = read('js/game.js'), art = read('js/art.js'), arenaArt = read('js/arenaart.js'), readme = read('README.md');
  assert.match(game, /const BOSS_COUNT = 10;/);
  assert.match(game, /key: 'hrimgrim', arena: 4, name: 'HRÍMGRIMM THE STORM-SMITH'/);
  assert.match(game, /key: 'nidhogg', arena: 4, name: 'NÍÐHÖGGR THE BARROW-GOD'/);
  assert.match(game, /\{ id: 4, name: 'THE STORM-HOWE'/);
  assert.match(game, /name: 'THE GALEBOUND'[\s\S]{0,220}melee: \{ name: 'WARD STONE', art: 'pebble'/);
  assert.match(game, /name: 'BARROW SWARM'[\s\S]{0,220}melee: \{ name: 'GRAVE RAT', art: 'rat'/);
  assert.match(game, /hrimgrim: \{ smite: hrimgrimSmite, gale: hrimgrimGale, sparks: hrimgrimSparks, stormline: hrimgrimStormline, anvil: hrimgrimAnvil, thunderdome: hrimgrimThunderdome \}/);
  assert.match(game, /nidhogg: \{ rootburst: nidhoggRootburst, gnaw: nidhoggGnaw, darkbolts: nidhoggDarkbolts, sinkring: nidhoggSinkring, barrow: nidhoggBarrow, worldroot: nidhoggWorldroot \}/);
  assert.match(game, /const KILL_BONUS = \[1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 14000\];/);
  // New bosses come after The Ironblood and the cycle finishes after boss 10.
  assert.ok(game.indexOf("key: 'ironblood'") < game.indexOf("key: 'hrimgrim'") && game.indexOf("key: 'hrimgrim'") < game.indexOf("key: 'nidhogg'"));
  assert.match(game, /game\.roundIndex >= BOSSES\.length - 1/);
  assert.match(game, /if \(prac == null && save\.highestBoss >= BOSS_COUNT\) \{\s*save\.cycle\+\+; save\.highestBoss = 0; save\.wave = 0; save\.surges = \[\];\s*writeSave\(\);\s*\}/);
  assert.match(game, /const beaten = coopHost \? 0 : Math\.min\(save\.highestBoss, BOSS_COUNT\);/);
  assert.match(game, /<span class="lb-bosses">\$\{Math\.max\(0, Math\.floor\(finiteOr\(r\.bosses, 0\)\)\)\} \/ \$\{BOSS_COUNT\}<\/span>/);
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
  assert.match(read('js/markers.js'), /hrimgrim:\s*\{ color: '#f2c94c',[^}]*fill: 'galeward',\s*tick: 'bolt' \}/);
  assert.match(read('js/markers.js'), /nidhogg:\s*\{ color: '#9fce58',[^}]*fill: 'barrow',\s*tick: 'root' \}/);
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
  assert.match(dp[1], /clearPeerTimers\(\)/);
  const cpt = game.match(/function clearPeerTimers\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(cpt, 'clearPeerTimers found');
  assert.match(cpt[1], /clearCloseTimers\(\)/);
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
  assert.match(game, /function guestMessageHandler\(type\) \{\n\s*return Object\.prototype\.hasOwnProperty\.call\(HOST_HANDLERS, type\) \? HOST_HANDLERS\[type\] : null;/);
  assert.match(game, /typeof handler === 'function'/);
  assert.match(game, /hasOwnProperty\.call\(SNAPSHOT_SCREENS, s\.st\)/);
  assert.match(game, /typeof fn === 'function'/);
  assert.match(read('js/markers.js'), /hasOwnProperty\.call\(MARKER_STYLES, key\)/);
});

test('party HUD cache uses the tested Core.partyKey key and the victory note uses Core.leaderboardRunNote', () => {
  const game = read('js/game.js');
  assert.match(game, /function partyKeyOf\(\) \{ return Core\.partyKey\(players\); \}/);
  const open = game.match(/function openLeaderboard\(highlightId, mode\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(open, 'openLeaderboard found');
  assert.match(open[1], /const rows = renderRunBoard\(game\.boardHighlight\);\n\s*renderVictoryLedger\(rows, victory\);/);
  const ledger = game.match(/function renderVictoryLedger\(rows, victory\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(ledger && /if \(!lbVictoryEl\) return;/.test(ledger[1]));
  const ledgerHtml = game.match(/function victoryLedgerHtml\(rows\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(ledgerHtml, 'victoryLedgerHtml found');
  assert.match(ledgerHtml[1], /Core\.leaderboardRunNote\(rows, game\.boardHighlight, RUNS_MAX\)/);
  assert.equal(/YOUR RUN IS MARKED BELOW/.test(game), false, 'banner text comes from the helper');
  const render = game.match(/function renderRunBoard\(highlightId, minRows\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(render, 'renderRunBoard found');
  assert.match(render[1], /return rows;/);
});

test('co-op victory screens describe a fresh Cycle 1 raid, not a harder cycle with carried boons', () => {
  const game = read('js/game.js');
  const end = game.match(/function endGame\(victory\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(end, 'endGame found');
  const victoryCopy = game.match(/function victoryEndCopy\(party\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(victoryCopy, 'victoryEndCopy found');
  assert.match(victoryCopy[1], /if \(net\.mode === 'host'\) \{\s*\/\/ Co-op starts every new raid fresh[\s\S]*?Core\.coopVictoryCopy\(BOSSES\.length\)/);
  assert.match(end[1], /endScreenCopy\(victory, practice\)/);
  const show = game.match(/function showEndScreen\(info, guest\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(show, 'showEndScreen found');
  assert.match(game, /function endActionText\(info, guest\) \{[\s\S]*?if \(net\.mode === 'host'\) return Core\.coopVictoryCopy\(BOSSES\.length\)\.again;/);
  assert.match(game, /function endHintText\(info, guest\) \{[\s\S]*?if \(guest\) return 'THE HOST STARTS THE NEXT RAID';[\s\S]*?if \(net\.mode === 'host'\) return 'PRESS ENTER TO BEGIN THE NEXT RAID';/);
  assert.match(show[1], /endActionText\(info, guest\)/);
  assert.match(show[1], /endHintText\(info, guest\)/);
  assert.equal(/THE HOST STARTS THE NEXT CYCLE/.test(game), false);
  assert.equal(/info\.victory \? 'NEW CYCLE' :/.test(game), false);
});

test('ground markers use cached 3 px pixel layers with a plain-context fallback', () => {
  const art = read('js/markers.js');
  for (const fn of ['pixGrid', 'pixRaster', 'pixBoundary', 'pixRuns', 'pixFinishRange', 'pixBuildCircle', 'pixBuildLine', 'pixBuildCone', 'cachedPixelTemplate', 'drawPixelLayers', 'pixAnnulusRow', 'pixAnnulus']) {
    assert.match(art, new RegExp('function ' + fn + '\\('), fn + ' defined');
  }
  assert.match(art, /const markerLayerCache = new Map\(\), markerAnimCache = new Map\(\), markerRimCache = new Map\(\);/);
  assert.match(art, /const MARKER_CACHE_MAX = \d+;/);
  assert.match(art, /const MARKER_PIX = 3, CELL_HALF = MARKER_PIX \/ 2;/);
  assert.match(art, /typeof Path2D !== 'undefined'/);
  const tg = art.match(/function drawTelegraph\(c, tg\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(tg, 'drawTelegraph found');
  assert.match(tg[1], /const draw = TELEGRAPH_PIX\[tg\.shape\];/);
  assert.match(tg[1], /if \(IB\.BossFx && IB\.BossFx\.drawTelegraphUnder\) IB\.BossFx\.drawTelegraphUnder\(c, tg\);/);
  const circ = art.match(/function drawTelegraphCircle\(c, tg, st, p, col, hot\)\s*\{([\s\S]*?)\n  \}/);
  const line = art.match(/function drawTelegraphLine\(c, tg, st, p, col, hot\)\s*\{([\s\S]*?)\n  \}/);
  const cone = art.match(/function drawTelegraphCone\(c, tg, st, p, col, hot\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(circ && line && cone, 'telegraph shape helpers found');
  assert.match(circ[1], /circleTemplate\(st, tg\.r\)/);
  assert.match(circ[1], /drawPixelTimer\(c, tg, st, p, base\)/);
  assert.match(line[1], /lineTemplate\(st, L, W, ang\)/);
  assert.match(line[1], /drawPixelLane\(c, tpl, tg, st, p, base\)/);
  assert.match(cone[1], /coneTemplate\(st, len, half, dir\)/);
  assert.match(cone[1], /coneDynamics\(tpl, dir, len, half, ps\)/);
  assert.match(art, /pixBuildConeDynamics\(tpl, ps \/ 16\)/);
  // Round 18 A5 alphas stay baked into the pixel layers; rim pass stays above fighters.
  assert.equal(/softMarkerCtx/.test(read('js/art.js') + art), false);
  assert.match(art, /MARKER_ALPHA_SCALE = 0\.62, MARKER_WIDTH_SCALE = 0\.55, MARKER_MIN_WIDTH = 1\.4/);
  assert.match(art, /MARKER_RIM_ALPHA = 0\.42/);
  assert.match(art, /pixTick\(pt, st, /);
  assert.match(art, /drawPixelLayers\(c, layers, p, MARKER_RIM_ALPHA\);/);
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
  // Mouse aim and auto-aim convert the target into a floor azimuth from the sprite middle.
  const updateAim = game.match(/function updateAimFor\(p\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(updateAim, 'updateAimFor found');
  const mouseAim = game.match(/function mouseAimFor\(p\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(mouseAim, 'mouseAimFor found');
  assert.match(mouseAim[1], /const o = Core\.playerMidPoint\(p\.x, p\.y\);/);
  assert.match(mouseAim[1], /const dx = input\.mx - o\.x, dy = input\.my - o\.y;/);
  assert.match(mouseAim[1], /return Core\.screenToFloorAngle\(dx, dy\);/);
  assert.match(updateAim[1], /let ang = mouseAimFor\(p\);/);
  assert.match(updateAim[1], /setPlayerAim\(p, ang\);/);
  assert.ok(!/Math\.atan2\(dy, dx\)/.test(mouseAim[1] + updateAim[1]), 'no raw screen atan2 aim');
  assert.match(game, /function aimAngleBetweenMid\(p, tx, ty\) \{\n\s*\/\/ Aim ray runs from the player's sprite middle to the target's sprite middle\.\n\s*const o = Core\.playerMidPoint\(p\.x, p\.y\), t = Core\.playerMidPoint\(tx, ty\);\n\s*return Core\.screenToFloorAngle\(t\.x - o\.x, t\.y - o\.y\);\n\}/);
  assert.match(game, /return tx == null \? null : aimAngleBetweenMid\(p, tx, ty\);/);
  assert.match(game, /function setPlayerAim\(p, ang\) \{\n\s*p\.aimAngle = ang;\n\s*const sd = Core\.aimScreenDir\(ang\);\n\s*p\.aimX = sd\.x; p\.aimY = sd\.y;\n\}/);
  const guestAim = game.match(/function guestUpdateAim\(lp, now\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(guestAim && /Core\.playerMidPoint\(lp\.x, lp\.y\)/.test(guestAim[1]) && /Core\.screenToFloorAngle\(dx, dy\)/.test(guestAim[1]) && /setPlayerAim\(lp, ang\)/.test(guestAim[1]));
  assert.match(game, /setPlayerAim\(p, p\.netAim\);/);
  // Hit tests start at the sprite middle and block facing uses the floor helpers.
  assert.match(game, /function meleeShapeHits\(a, px, py, tx, ty, tr\) \{\n\s*const o = Core\.playerMidPoint\(px, py\), t = Core\.playerMidPoint\(tx, ty\);\n\s*return Core\.floorMeleeHits\(a, o\.x, o\.y, t\.x, t\.y, tr\);\n\}/);
  assert.match(game, /return Core\.floorBlockFaces\(ang, BLOCK_ARC, p\.x, p\.y, sx, sy\);/);
  // Lunge and idle dash follow the projected floor aim; facing stays screen space.
  assert.match(game, /const sd = Core\.aimScreenDir\(a\.angle\);\n\s*p\.x \+= sd\.x \* l; p\.y \+= sd\.y \* l;/);
  assert.match(game, /const sd = Core\.aimScreenDir\(p\.aimAngle\);\n\s*dx = sd\.x; dy = sd\.y;/);
  assert.match(game, /setPlayerFacing\(p, Core\.floorToScreenAngle\(p\.attack\.angle\)\);/);
  // Art draws attacks and the block arc squashed on the floor plane.
  const atk = art.match(/function drawPlayerAttack\(c, p\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(atk, 'drawPlayerAttack found');
  assert.match(atk[1], /pixelateEffect\(c, p\.x, p\.y, \{ x: -320, y: -260, w: 640, h: 400 \}, function \(sc\) \{[\s\S]*?sc\.scale\(1, floorSquash\(\)\);/);
  assert.match(art, /const PLAYER_MID_Y = \(IB\.Core && IB\.Core\.PLAYER_MID_Y\) \|\| 64 \* FS;/);
  const blockArt = read('js/markers.js');
  const blk = blockArt.match(/function drawBlockArc\(c, p, aim, geo, pal\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(blk && /pixBegin\(c, p\.x, p\.y\);/.test(blk[1]));
  const blockAim = art.match(/function blockAim\(p\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(blockAim && /if \(typeof p\.aimAngle === 'number' && isFinite\(p\.aimAngle\)\) return p\.aimAngle;/.test(blockAim[1]));
  assert.equal(/drawPlayerShield|function drawPlayerShield/.test(art), false, 'no blocking shield asset is drawn');
  assert.match(art, /function blockRingPalette\(p\) \{[\s\S]*?CHARGE_WEAPON\[wid\][\s\S]*?markers\.blockColor/);
  assert.match(blockArt, /function drawBlockArc\(c, p, aim, geo, pal\) \{[\s\S]*?Dark backing ring[\s\S]*?pixAnnulus\(c, R, \(12 \+ 3 \* hit\)[\s\S]*?pixArcBand\(c, R, [\s\S]*?aim, half, pal\.hot/);
  assert.match(art, /function drawPlayerBlockArc\(c, p, t\) \{[\s\S]*?IB\.Markers\.drawBlockArc\(c, p, aim, blockArcGeometry\(p\), blockRingPalette\(p\)\);/);
  // Weapon pose keeps floor angles (y squashed once), for thrusts and the resting arm.
  const pose = art.match(/function weaponPose\(p, t\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(pose, 'weaponPose found');
  const thrust = art.match(/function weaponThrustPose\(kind, a\)\s*\{([\s\S]*?)\n  \}/);
  const rest = art.match(/function weaponRestPose\(p, t\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(thrust && rest, 'weapon pose helpers found');
  assert.match(thrust[1], /\/\/ a\.angle is a floor azimuth; sw stays on that plane \(y squashed once below\)\n\s*return \{\n\s*sw: a\.angle,/);
  assert.ok(!/Math\.atan2\(Math\.sin\(a\.angle\) \* GYS, Math\.cos\(a\.angle\)\)/.test(pose[1] + thrust[1] + rest[1]), 'no double squash on thrust');
  assert.match(rest[1], /const aim = \(typeof p\.aimAngle === 'number' && isFinite\(p\.aimAngle\)\)/);
  assert.match(pose[1], /const hy = HAND_CY \+ Math\.sin\(sw\) \* armR \* GYS;/);
  // Halvar and Sigrun sprite frames had a fixed-angle baked slash arc; it is cleared so only the floor swing shows.
  const sprites = read('js/sprites.js');
  assert.match(sprites, /var ATTACK_SLASH = \{\n\s*halvar: \{ minWhite: 150 \},\n\s*sigrun: \{ minWhite: 250 \}\n\s*\};/);
  const cleanFrame = sprites.match(/function cleanedAttackFrame\(id, a, idx\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(cleanFrame, 'cleanedAttackFrame found');
  assert.match(cleanFrame[1], /eraseSlashPixels\(px\);/);
  assert.match(sprites, /function eraseSlashPixels\(px\) \{[\s\S]*?px\[i \+ 3\] = 0;/);
  assert.ok(!/px\[i\] = Math\.round\(px\[i\] \* cfg\.rgb/.test(cleanFrame[1]), 'baked arc is removed, not tinted at the old angle');
  assert.match(sprites, /var tint = p\.attack \? cleanedAttackFrame\(id, a, idx\) : null;/);
  assert.ok(!/tintedFrame|ATTACK_TINT/.test(sprites), 'old fixed-angle slash tint path is gone');
  // Co-op wire keeps floor aimAngle and projected screen aimX/aimY; guest input sends floor a.
  assert.match(game, /hp: r1\(p\.hp\), mhp: p\.maxHp, aa: r2\(p\.aimAngle\), ax: r2\(p\.aimX\), ay: r2\(p\.aimY\),/);
  assert.match(game, /p\.aimAngle = finiteOr\(o\.aa, snapFallback\(p\.aimAngle, 0\)\); p\.aimX = finiteOr\(o\.ax, snapFallback\(p\.aimX, 1\)\); p\.aimY = finiteOr\(o\.ay, snapFallback\(p\.aimY, 0\)\);/);
  assert.match(game, /a: Math\.round\(\(lp \? lp\.aimAngle : -Math\.PI \/ 2\) \* 100\) \/ 100,/);
});

test('unseen boon history is weighted per player, saved locally and synced in co-op', () => {
  const game = read('js/game.js'), core = read('js/core.js');
  assert.match(core, /const BOON_UNSEEN_MULT = 2;/);
  assert.match(core, /function rollUpgradesFor\(classId, n, rng, seen\)/);
  assert.match(core, /const seenSet = boonSet\(seen\);/);
  assert.match(core, /function boonHistoryWeight\(id, seenSet\) \{\n\s*return seenSet\.has\(id\) \? 1 : BOON_UNSEEN_MULT;/);
  assert.match(core, /const id = weightedPick\(boonAvailableEntries\(entries, out, seenSet\), rand\);/);
  assert.match(core, /if \(!boonOwnLeft\(own, out\) \|\| rand\(\) >= \.75\) return boonTakeEither\(takeCommon, takeOwn\);/);
  assert.ok(!/rand\(\) < \.75[^\n]*seen/.test(core), 'common-card rule is unchanged');
  // Save format and migration.
  assert.match(game, /musicVol: 70, sfxVol: 85, boonsSeen: \[\], boonsPicked: \[\], surges: \[\] \};/);
  assert.match(game, /out\.boonsSeen = s\.boonsSeen;\n\s*out\.boonsPicked = s\.boonsPicked;/);
  const fresh = game.match(/function applyFreshSaga\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(fresh, 'applyFreshSaga found');
  assert.ok(!/boonsSeen|boonsPicked/.test(fresh[1]), 'resetSagaProgress keeps boon history');
  assert.match(game, /save\.boonsSeen = ns; save\.boonsPicked = np;\n\s*writeSave\(\);/);
  // Players carry their own history; host seeds the local save and accepts the guest's list.
  assert.match(game, /function rollUpgradesFor\(p, n\) \{ return Core\.rollThreeRailsFor\(p && p\.classId, n, Math\.random, p && p\.boonsSeen, \(p && p\.upgrades\) \|\| \[\]\); \}/);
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
  const picked = game.match(/function applyPickedUpgrades\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(finish && picked, 'finishUpgradePhase and applyPickedUpgrades found');
  assert.match(finish[1], /applyPickedUpgrades\(\)/);
  assert.match(picked[1], /if \(p\.upgradePick\) \{\n\s*markBoonPicked\(p, p\.upgradePick\);/);
  const joinedUp = game.match(/function onGuestJoinedUpgrade\(p\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(joinedUp && /p\.upgradeChoices = rollUpgradesFor\(p, 3\);\n\s*markBoonOffered\(p, p\.upgradeChoices\);/.test(joinedUp[1]));
  assert.match(game, /function onGuestJoined\(p, slot\) \{[\s\S]*?onGuestJoinedUpgrade\(p\);/);
  // Full snapshots carry history for the guest's local save and structure changes force a full snapshot.
  assert.match(game, /o\.bs = p\.boonsSeen \|\| \[\];\n\s*o\.bp = p\.boonsPicked \|\| \[\];/);
  assert.match(game, /\+ \(p\.boonsSeen \? p\.boonsSeen\.join\(','\) : ''\) \+ ':' \+ \(p\.boonsPicked \? p\.boonsPicked\.join\(','\) : ''\)/);
  const boons = game.match(/function applySnapPlayerBoons\(p, o\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(boons && /if \(!\(p\.isLocal && Array\.isArray\(o\.bs\)\)\) return;\n\s*p\.boonsSeen = Core\.cleanBoonList\(o\.bs, UPGRADE_IDS\);\n\s*p\.boonsPicked = Core\.cleanBoonList\(o\.bp, UPGRADE_IDS\);\n\s*saveBoonHistory\(p\.boonsSeen, p\.boonsPicked\);/.test(boons[1]));
  assert.match(game, /applySnapPlayerBoons\(p, o\);/);
});

test('extra hard wave runs after wave 1, uses the boss enemy set and has no wave popup or bar', () => {
  const html = read('index.html'), game = read('js/game.js'), css = read('style.css'), core = read('js/core.js');
  // Pre-boss wave titles, wave markers and stage progress bars are gone.
  assert.equal(/id="waveMarker"|wave-marker/.test(html + game + css), false, 'wave marker and styles removed');
  assert.equal(/HARD WAVE NEXT|WAVE 1 OF 2|WAVE 2 OF 2|WAVE 1 CLEAR|STAGE CLEAR|title: 'HARD WAVE'/.test(game), false, 'wave popup titles removed');
  // The boss popup and boss bar stay.
  assert.match(html, /<div class="bar boss"><i id="bossFill">/);
  assert.match(game, /function bossIntroCardFor\(index, ar, boonOn, boonPct\) \{[\s\S]*?const kicker = `BOSS \$\{index \+ 1\} OF \$\{BOSSES\.length\}`/);
  assert.match(game, /function bossIntroCardFor\(index, ar, boonOn, boonPct\) \{[\s\S]*?title: boss\.name, sub: boss\.sub/);
  assert.match(game, /function beginBossFight\(index\) \{[\s\S]*?bossIntroCardFor\(index, ar, boonOn, boonPct\)/);
  assert.match(game, /hudCentreEl\.classList\.add\('hidden'\);/);
  assert.match(game, /hudCentreEl\.classList\.remove\('hidden'\);/);
  assert.match(game, /const bpct = Math\.max\(0, Math\.round\(boss\.hp \/ boss\.maxHp \* 100\)\);/);
  assert.match(core, /function stageWaveSpec\(cycle, partySize, wave, bossIndex\)/);
  // Enemy stats and spawning take the wave spec without changing the normal wave.
  assert.match(game, /function enemyStatsFor\(kind, index, cycle, partySize, difficultyId, wave\)/);
  assert.match(game, /const spec = Core\.stageWaveSpec\(cyc, party, wave, index\);/);
  assert.match(game, /\* spec\.hpMul;/);
  assert.match(game, /\* spec\.dmgMul;/);
  assert.match(game, /\* spec\.speedMul;/);
  assert.match(game, /windup: base\.windup \* pace \* spec\.windupMul, recover: base\.recover \* pace \* spec\.recoverMul,/);
  assert.match(game, /function spawnStageEnemies\(index, wave\) \{/);
  assert.match(game, /const spec = Core\.stageWaveSpec\(game\.cycle \|\| 1, players\.length \|\| 1, wv, index\);/);
  assert.match(game, /const wv = Core\.stageWaveIndex\(wave\);/);
  assert.match(game, /function spawnStageEnemies\(index, wave\) \{[\s\S]*?const spot = stageEnemySpot\(i\);[\s\S]*?const e = createEnemy\(kind, spot\.x, spot\.y, index, null, wv\);/);
  assert.match(game, /e\.gapMul = spec\.gapMul;/);
  // Three waves -> boss: wave 0 -> 1 -> 2 -> boss, with a snapshot for co-op and no wave banner.
  assert.match(game, /if \(cur \+ 1 < Core\.STAGE_WAVES\) beginStageWave\(cur \+ 1\);\s*\n\s*else beginBossFight\(game\.roundIndex\);/);
  const stageWave = game.match(/function beginStageWave\(wave\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(stageWave, 'beginStageWave found');
  assert.match(stageWave[1], /spawnStageEnemies\(index, wv\)/);
  assert.equal(/game\.banner = \{/.test(stageWave[1]), false, 'pre-boss waves have no intro banner');
  assert.match(stageWave[1], /game\.banner = null; game\.bannerQueue = \[\];/);
  assert.match(stageWave[1], /if \(net\.mode === 'host'\) hostSendSnapshot\(\);/);
  assert.match(game, /spawnStageEnemies\(index, 0\);/);
  assert.match(game, /game\.stageWave = 0;\n\s*spawnStageEnemies\(index, 0\);/);
  assert.match(game, /function startRound\(index, fromDeath\) \{[\s\S]*?game\.bannerQueue = \[\]; game\.banner = null;/);
  // Co-op snapshot carries the wave and the guest applies it.
  assert.match(game, /sg: \{ a: game\.stageActive \? 1 : 0, tot: game\.stageTotal, kil: game\.stageKilled, cl: r2\(game\.stageClearT\), wv: game\.stageWave \|\| 0 \},/);
  assert.match(game, /game\.stageWave = Math\.max\(0, Math\.min\(2, Math\.floor\(finiteOr\(sg\.wv, 0\)\)\)\);/);
  assert.match(game, /createEnemyVisual\(kind, x, y, finiteOr\(o\.sd, 0\), game\.roundIndex, game\.stageWave \|\| 0\)/);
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

test('PvP 1v1 duel uses the shared room flow with two fighters and a separate rematch screen', () => {
  const html = read('index.html'), game = read('js/game.js');
  assert.match(html, /<button class="btn btn-secondary" id="multiplayerBtn" type="button"><svg class="btn-ico"[^>]*>[\s\S]*?<\/svg><span class="btn-label">MULTIPLAYER<\/span><\/button>/);
  assert.equal(/id="(?:pvpBtn|hostBtn)"/.test(html), false, 'no separate PvP or Co-op buttons remain');
  assert.match(html, /<section class="screen hidden" id="duelEnd" role="dialog" aria-modal="true" aria-labelledby="duelEndTitle" aria-label="Duel result">/);
  assert.match(html, /id="duelRematchBtn" type="button"><svg class="btn-ico"[^>]*>[\s\S]*?<\/svg><span class="btn-label">REMATCH<\/span><\/button>/);
  assert.match(html, /id="duelMenuBtn" type="button"><svg class="btn-ico"[^>]*>[\s\S]*?<\/svg><span class="btn-label">RETURN TO MAIN MENU<\/span><\/button>/);
  assert.match(game, /const multiplayerBtn = document\.getElementById\('multiplayerBtn'\);/);
  assert.match(game, /multiplayerBtn\.addEventListener\('click', openMultiplayer\);/);
  assert.match(game, /function maxPlayers\(\) \{ return net\.pvp \? pvpRequiredPlayers\(\) : MAX_PLAYERS; \}/);
  const pvpOpen = game.match(/function pvpOpen\(modeId\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(pvpOpen, 'pvpOpen found');
  assert.match(pvpOpen[1], /goToMenu\('', ''\);/);
  assert.match(pvpOpen[1], /net\.pvp = true;\n\s*net\.modeId = normalizePvpMode\(modeId\);\n\s*net\.mode = 'host'; net\.code = makeRoomCode\(\);/);
  assert.match(pvpOpen[1], /showLobby\(game\.lobbyRoster, true\);/);
  assert.ok(!/resetSagaProgress|applyFreshSaga/.test(pvpOpen[1]), 'hosting a PvP room keeps the solo saga');
  // Lobby: PvP modes wait for their required player count and an open host peer.
  assert.match(game, /setBtnText\(lobbyStartBtn, lobbyStartLabel, lobbyStartText\(\)\);/);
  assert.match(game, /lobbyStartBtn\.disabled = !lobbyStartAllowed\(isHost, list\.length\);/);
  assert.match(game, /function lobbyTitleText\(\) \{ return net\.pvp \? pvpModeInfo\(\)\.title : 'PVE RAID'; \}/);
  assert.match(game, /for \(let i = 0; i < maxPlayers\(\); i\+\+\)/);
  assert.match(game, /for \(let i = 0; i < maxPlayers\(\); i\+\+\) if \(!players\.some\(p => p\.slot === i\)\) return i;/);
  // Welcome tells the guest the room mode before the lobby renders; join waits for welcome to reset PvE.
  assert.match(game, /pv: net\.pvp \? 1 : 0, md: net\.modeId \|\| 'pve' \}\);/);
  assert.match(game, /net\.pvp = !!data\.pv;/);
  assert.match(game, /net\.modeId = net\.pvp \? normalizePvpMode\(data\.md\) : 'pve';/);
  const join = game.match(/function joinRoom\(rawCode, classId\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(join, 'joinRoom found');
  assert.ok(!/resetSagaProgress/.test(join[1]), 'a PvP guest keeps the solo saga; a PvE guest resets when the raid starts');
  assert.match(game, /const lockedSolo = hasRunInProgress\(\);\n\s*if \(!net\.pvp && !lockedSolo\) resetSagaProgress\(\);/);
  // Extra joiners are refused, and a PvP room in progress refuses new joins.
  assert.match(game, /function refuseHostJoin\(conn\) \{\n\s*if \(conn && \(conn\.open === false \|\| conn\._ibRejected\)\) return true;\n\s*if \(net\.pvp && game\.state !== 'lobby'\) \{ safeSend\(conn, \{ t: 'busy', pv: 1 \}\); closeConnSoon\(conn, 160\); return true; \}/);
  assert.match(game, /if \(players\.length >= maxPlayers\(\)\) \{ rejectFullConn\(conn\); return true; \}/);
  assert.match(game, /safeSend\(conn, \{ t: 'full', pv: net\.pvp \? 1 : 0, md: net\.modeId \|\| 'pve' \}\);/);
  assert.match(game, /if \(!data\.pv\) return 'That warband is full \(4 Vikings max\)\.';/);
  assert.match(game, /if \(normalizePvpMode\(data\.md\) === '1v1'\) return 'That duel is already full \(2 fighters max\)\.';/);
  // Start: lobby start goes to the PvP starter, not the PvE run setup.
  assert.match(game, /if \(net\.pvp\) \{ startPvpMatch\(\); return; \}/);
  const start = game.match(/function startPvpMatch\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(start, 'startPvpMatch found');
  assert.match(start[1], /if \(net\.mode !== 'host' \|\| !net\.pvp\) return;/);
  assert.match(start[1], /players\.length < pvpRequiredPlayers\(\) \|\| !hasOpenGuest\(\)/);
  assert.match(start[1], /game\.state = 'playing';/);
  const place = game.match(/function placePvpFighters\(\) \{([\s\S]*?)\n\}/);
  assert.ok(place, 'placePvpFighters found');
  assert.match(place[1], /resetPlayerRunState\(p\);/);
  assert.match(place[1], /const spot = pvpSpawnSpot\(p, i\);/);
  assert.match(place[1], /p\.x = spot\.x; p\.y = spot\.y;/);
  assert.match(start[1], /placePvpFighters\(\);/);
  assert.match(start[1], /hostSendSnapshot\(\);/);
  assert.ok(!/recordEndRun|recordRun|saveBest|resetSagaProgress|applyFreshSaga|writeSave/.test(start[1]), 'starting a duel writes no saga or board data');
});

test('PvP duels are host-authoritative, use class combat on the floor plane and never touch the saga or leaderboards', () => {
  const game = read('js/game.js');
  // Host runs the normal player simulation (charge, block, dash, attacks) with no stage or hazards.
  assert.match(game, /if \(net\.pvp\) \{\n\s*game\.runTime \+= dt;\n\s*for \(const p of players\) updatePlayer\(p, dt\);\n\s*for \(const p of players\) spawnChargeParticlesFor\(p, dt\);\n\s*updateBursts\(dt\);\n\s*return;\n\s*\}/);
  assert.match(game, /function inMud\(p\) \{\n\s*if \(net\.pvp \|\| game\.arena !== 0\) return false;/);
  assert.match(game, /function onIce\(p\) \{\n\s*if \(net\.pvp \|\| game\.arena !== 1\) return false;/);
  assert.match(game, /function pvpAimTarget\(p\) \{\n\s*\/\/ Auto-aim picks the nearest valid rival on the floor plane \(never a teammate\)\./);
  assert.match(game, /for \(const t of pvpValidTargets\(p\)\)/);
  assert.match(game, /return best \? aimAngleBetweenMid\(p, best\.x, best\.y\) : null;/);
  // Duel hits use the same floor-plane swing test and hurtPlayer block/armor/parry/dash rules as PvE.
  assert.match(game, /if \(net\.pvp\) \{ pvpMeleeHit\(p, a\); return; \}/);
  const hit = game.match(/function pvpMeleeHit\(p, a\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(hit, 'pvpMeleeHit found');
  assert.match(game, /function pvpValidTargets\(p\) \{\n\s*return players\.filter\(t => t !== p && !t\.dead && !pvpSameTeam\(p, t\)\);\n\}/);
  assert.match(game, /function pvpSameTeam\(a, b\) \{\n\s*const ta = pvpTeamFor\(a\);\n\s*return ta !== null && ta === pvpTeamFor\(b\);\n\}/);
  assert.match(hit[1], /for \(const target of pvpValidTargets\(p\)\)/);
  assert.match(hit[1], /meleeShapeHits\(a, p\.x, p\.y, target\.x, target\.y, target\.r \|\| 20\)/);
  assert.match(hit[1], /if \(pvpApplyMeleeHit\(p, target, a\)\) fallen = target;/);
  assert.match(hit[1], /if \(fallen\) pvpCheckRoundEnd\(p, fallen\);/);
  const applyHit = game.match(/function pvpApplyMeleeHit\(p, target, a\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(applyHit, 'pvpApplyMeleeHit found');
  assert.match(applyHit[1], /hurtPlayer\(target, dmg, p\.x, p\.y, heavy \? 1 : \.6, src\)/);
  const end = game.match(/function endPvpRound\(winner, loser\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(end, 'endPvpRound found');
  assert.match(end[1], /game\.state = 'ended';/);
  assert.match(end[1], /showDuelEnd\(info, false\);/);
  assert.match(end[1], /hostSendSnapshot\(\);/);
  assert.ok(!/recordEndRun|recordRun|saveBest|resetSagaProgress|applyFreshSaga|writeSave|resetSaga/.test(end[1]), 'a duel round never records a run, best score or saga reset');
  // Guest result handling: duel branch shows the duel overlay and returns before any saga reset.
  const ended = game.match(/function applySnapshotEnded\(s, prevState\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(ended, 'applySnapshotEnded found');
  assert.match(ended[1], /if \(info && info\.pvp\) applyGuestDuelEnded\(info, prevState\);/);
  const duelEnded = game.match(/function applyGuestDuelEnded\(info, prevState\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(duelEnded, 'applyGuestDuelEnded found');
  assert.match(duelEnded[1], /showDuelEnd\(info, true\);/);
  assert.ok(!/resetSagaProgress|showEndScreen|recordEndRun/.test(duelEnded[1]));
  // Rematch: host starts the next round; guest asks the host.
  const rematch = game.match(/function hostHandleRematch\(conn, p, data\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(rematch, 'hostHandleRematch found');
  assert.match(rematch[1], /if \(!net\.pvp \|\| game\.state !== 'ended'\) return;/);
  assert.match(rematch[1], /if \(game\.endInfo && game\.endInfo\.abandoned\) return;/);
  assert.match(rematch[1], /if \(players\.length < pvpRequiredPlayers\(\) \|\| !hasOpenGuest\(\)\) return;/);
  assert.match(rematch[1], /startPvpMatch\(\);/);
  assert.match(game, /const HOST_HANDLERS = \{\n\s*in: hostHandleInput, pick: hostHandlePick, alive: hostHandleAlive, name: hostHandleName, class: hostHandleClass, bye: hostHandleBye, rematch: hostHandleRematch\n\};/);
  assert.match(game, /function duelRematch\(\) \{[\s\S]*?if \(net\.mode === 'guest' && guestCanSend\(\)\) sendGuest\(\{ t: 'rematch' \}\);/);
  // Drops: guest leaving ends in an OPPONENT LEFT screen; host leaving shows THE HOST LEFT.
  const left = game.match(/function onPvpGuestLeftMatch\(p\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(left, 'onPvpGuestLeftMatch found');
  assert.match(left[1], /title: 'OPPONENT LEFT', text: `\$\{p\.name\} left the \$\{pvpRoomWord\(\)\}\.`/);
  assert.match(left[1], /showDuelEnd\(info, false\);/);
  assert.match(left[1], /hostSendSnapshot\(\);/);
  assert.match(game, /function pvpRoomWord\(\) \{\n\s*return pvpModeId\(\) === '1v1' \? 'duel' : 'match';\n\}/);
  assert.match(game, /if \(net\.pvp\) \{ if \(entry\.player\) onPvpGuestLeft\(entry\.player\); return; \}/);
  const closed = game.match(/function onGuestConnClosed\(conn\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(closed, 'onGuestConnClosed found');
  assert.match(closed[1], /const word = pvpRoomWord\(\);/);
  assert.match(closed[1], /title: 'THE HOST LEFT', text: `The host left the \$\{word\}\.`/);
  assert.match(closed[1], /goToMenu\(`The host left the \$\{word\}\.`, ''\);/);
  assert.match(closed[1], /goToMenu\(`The host closed the \$\{word\} room\.`, ''\);/);
  assert.match(game, /title: 'THE HOST LEFT', text: 'The host connection was lost\.'/);
  // Heartbeat fallback if the socket hangs during a duel.
  assert.match(game, /if \(now - \(e\.lastSeen \|\| now\) > 7000\)/);
  assert.match(game, /now - net\.lastHostSeenAt > 7000/);
  // Leaving PvP keeps the solo saga; leaving a co-op raid still resets it,
  // but leaving an unstarted co-op lobby keeps the saved solo run.
  const go = game.match(/function goToMenu\(message, kind\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(go, 'goToMenu found');
  assert.match(go[1], /const wasPvp = !!net\.pvp;/);
  assert.match(go[1], /const coopUnstarted = game\.state === 'lobby' \|\| game\.state === 'connecting';/);
  const leaveReset = game.match(/function shouldResetSagaOnLeave\(wasHost, wasGuest, wasPvp, coopUnstarted\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(leaveReset, 'shouldResetSagaOnLeave found');
  assert.match(leaveReset[1], /return \(wasHost \|\| wasGuest\) && !wasPvp && !coopUnstarted;/);
  assert.match(go[1], /if \(shouldResetSagaOnLeave\(wasHost, wasGuest, wasPvp, coopUnstarted\) \|\| saveCleared\) resetSagaProgress\(\);/);
  assert.match(game, /net\.pvp = false; net\.lastHostSeenAt = 0;/);
  assert.match(game, /if \(net\.mode !== 'guest' && game\.practice == null && !net\.pvp\) resetSagaProgress\(\);/);
});

test('PvP HUD shows both names and health bars, with rematch and safe menu exit on the result screen', () => {
  const game = read('js/game.js'), css = read('style.css');
  const centre = game.match(/function syncHudCentre\(diff\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(centre, 'syncHudCentre found');
  assert.match(centre[1], /if \(net\.pvp\) \{ syncHudCentrePvp\(\); return; \}/);
  const pvpCentre = game.match(/function syncHudCentrePvp\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(pvpCentre, 'syncHudCentrePvp found');
  assert.match(pvpCentre[1], /const foe = pvpFoeFor\(lp\);/);
  assert.match(pvpCentre[1], /bossNameEl\.textContent = foe \? foe\.name : 'WAITING FOR RIVAL';/);
  assert.match(pvpCentre[1], /bossTitleEl\.textContent = foe \? pvpCentreTitle\(foe\) : pvpModeInfo\(\)\.title;/);
  assert.match(game, /function pvpCentreTitle\(foe\) \{\n\s*const status = foe\.dead \? 'DOWN' : `\$\{Math\.max\(0, Math\.ceil\(foe\.hp\)\)\} \/ \$\{foe\.maxHp\} HP`;\n\s*if \(pvpModeId\(\) === '1v1'\) return `PVP DUEL · \$\{status\}`;/);
  assert.match(pvpCentre[1], /if \(hudCache\.boss !== bpct\) \{ hudCache\.boss = bpct; bossFill\.style\.width = bpct \+ '%'; \}/);
  // Local bar + party list carry the local fighter and both names/bars; character labels show in multiplayer.
  assert.match(game, /hudPlayerName\.textContent = lp\.name;/);
  assert.match(game, /hpText\.textContent = `\$\{Math\.max\(0, Math\.ceil\(lp\.hp\)\)\} \/ \$\{lp\.maxHp\}`;/);
  assert.match(game, /function renderPartyList\(\) \{[\s\S]*?<span class="party-name">\$\{escapeHtml\(p\.name\)\}\$\{p\.isLocal \? ' \(YOU\)' : ''\}<\/span>[\s\S]*?<span class="party-bar"><i style="width:\$\{pct\}%;/);
  assert.match(game, /const labelOpts = players\.length > 1 \? labelOptsOn : labelOptsOff;/);
  assert.match(game, /hudDiffEl\.textContent = net\.pvp \? pvpModeInfo\(\)\.label : diff\.label;/);
  assert.match(game, /hudCycleEl\.textContent = net\.pvp \? 'PVP' : \(game\.practice != null \? 'PRACTICE' : `CYCLE \$\{game\.cycle\}`\);/);
  // Result screen text, buttons and styles.
  assert.match(game, /function duelEndTitleText\(info, abandoned, win\) \{\n\s*if \(abandoned\) return info\.title \|\| 'DUEL ENDED';\n\s*return win \? 'VICTORY' : 'DEFEAT';\n\}/);
  assert.match(game, /duelEndTitle\.textContent = duelEndTitleText\(info, abandoned, win\);/);
  assert.match(game, /function duelEndNamesText\(info, abandoned\) \{\n\s*if \(abandoned \|\| !info\.winnerName \|\| !info\.loserName\) return '';\n\s*return `\$\{info\.winnerName\}  vs  \$\{info\.loserName\}`;\n\}/);
  assert.match(game, /duelEndNames\.textContent = duelEndNamesText\(info, abandoned\);/);
  assert.match(game, /duelRematchBtn\.classList\.toggle\('hidden', abandoned\);/);
  assert.match(game, /if \(duelRematchBtn\) duelRematchBtn\.addEventListener\('click', duelRematch\);/);
  assert.match(game, /if \(duelMenuBtn\) duelMenuBtn\.addEventListener\('click', \(\) => goToMenu\('', ''\)\);/);
  assert.match(css, /\.duel-actions \{\n\s*display: flex;\n\s*flex-wrap: wrap;/);
  assert.match(css, /\.lobby-card\.pvp \.lobby-hint span \{ color: #d9c49b; \}/);
  // Keyboard: Enter asks for a rematch, Escape leaves safely.
  const keys = game.match(/function handleDuelEndKey\(e, tag\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(keys, 'handleDuelEndKey found');
  assert.match(keys[1], /if \(!\(game\.state === 'ended' && net\.pvp\)\) return false;/);
  assert.match(keys[1], /if \(e\.repeat\) return true;/);
  assert.match(keys[1], /if \(e\.code === 'Escape'\) \{ e\.preventDefault\(\); goToMenu\('', ''\); return true; \}/);
  assert.match(keys[1], /if \(isEnterKey\(e\)\) \{\n\s*if \(tag === 'button'\) return true;\n\s*e\.preventDefault\(\);\n\s*duelRematch\(\);/);
  assert.match(game, /const KEY_GUARDS = \[[^\]]*handleDuelEndKey\];/);
  // Pause rules: duel pause text keeps the solo saga; guest local pause offers LEAVE THE DUEL.
  assert.match(game, /'You will return to the main menu and leave the duel\. Your solo saga is unchanged\.'/);
  assert.match(game, /if \(quitBtn\) setBtnText\(quitBtn, quitBtnLabel, net\.pvp \? 'LEAVE THE DUEL' : 'LEAVE THE RAID'\);/);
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
  const tunes = ['BOSS_HP_TUNE', 'BOSS_DMG_TUNE', 'BOSS_SPEED_TUNE', 'BOSS_HP_EXP', 'BOSS_DMG_EXP']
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
  assert.deepEqual([d.ENEMY_SETS[8].melee.art, d.ENEMY_SETS[8].ranged.art], ['pebble', 'wraith']);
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
  assert.match(game, /if \(prac == null && save\.highestBoss >= BOSS_COUNT\) \{\s*save\.cycle\+\+; save\.highestBoss = 0; save\.wave = 0; save\.surges = \[\];\s*writeSave\(\);\s*\}/);
  assert.match(game, /if \(save\.highestBoss >= BOSS_COUNT\) \{\s*menuProgressEl\.textContent = `ALL \$\{BOSS_COUNT\} BOSSES SLAIN/);
  // Leaderboard records: cleanRun keeps 10 cleared bosses and clamps anything above the 10-boss cycle.
  const cleanRunSrc = game.slice(game.indexOf('function cleanRunScore(raw) {'), game.indexOf('\nfunction loadRuns() {'));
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
  assert.equal(cleanRun(Object.assign({}, base, { score: Infinity })).score, 0, 'infinite score falls back to 0');
  assert.equal(cleanRun(Object.assign({}, base, { score: NaN })).score, 0);
  assert.equal(cleanRun(Object.assign({}, base, { score: 1e12 })).score, 1e9, 'huge score clamps like the server');
  assert.equal(cleanRun(Object.assign({}, base, { score: 12.6 })).score, 13);
  const sorted = Core.sortRuns([cleanRun(Object.assign({}, base, { id: 'a', score: 100, bosses: 9 })), cleanRun(Object.assign({}, base, { id: 'b', score: 300, bosses: 10 }))]);
  assert.deepEqual(sorted.map(r => r.id), ['b', 'a']);
  assert.equal(sorted[0].bosses, 10);
});

/* ---- seven-change pass: sprite charge tint, real enemy shots, sky rain,
   dash keeps the attack, menu icons, Skarn's real bones and Saga Complete ---- */

function pngInfo(rel) {
  const buf = fs.readFileSync(path.join(root, rel));
  assert.equal(buf.slice(0, 8).toString('hex'), '89504e470d0a1a0a', rel + ' is a PNG');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), bytes: buf.length };
}
function buttonHtml(html, id) {
  const m = html.match(new RegExp('<button[^>]*id="' + id + '"[^>]*>[\\s\\S]*?<\\/button>'));
  assert.ok(m, 'button #' + id + ' found');
  return m[0];
}

test('enemy orbs use the real Pixel Art Spells strips with the same colours, hit area and network sync', () => {
  const game = read('js/game.js'), fx = read('js/fxart.js'), credits = read('CREDITS.md'), sources = read('assets/fx/licenses/SOURCES.md');
  const setsSrc = game.slice(game.indexOf('const ENEMY_SETS = ['), game.indexOf('\n];', game.indexOf('const ENEMY_SETS = [')) + 3);
  const ctx = { Core: require('../js/core.js') };
  vm.runInNewContext(setsSrc + '\nglobalThis.__sets = ENEMY_SETS;', ctx);
  const sets = ctx.__sets;
  assert.equal(sets.length, 10);
  const shots = [];
  sets.forEach((s, i) => {
    assert.match(s.ranged.shot, /^spell_[a-z]+$/, s.name + ' ranged shot sheet');
    shots.push(s.ranged.shot);
    const png = pngInfo('assets/fx/' + s.ranged.shot + '.png');
    assert.equal(png.h, 16, s.ranged.shot + ' frame height');
    assert.equal(png.w % 16, 0, s.ranged.shot + ' strip is whole 16x16 frames');
    assert.ok(png.w / 16 >= 1 && png.w / 16 <= 10, s.ranged.shot + ' frame count is sane');
    assert.ok(png.bytes > 120, s.ranged.shot + ' has real pixel data');
    // The SHEETS entry names the same file and whole frame count.
    const entry = fx.match(new RegExp(s.ranged.shot + '\\s*:\\s*\\{[^}]+\\}'));
    assert.ok(entry, s.ranged.shot + ' sheet entry');
    assert.match(entry[0], new RegExp("src: 'assets/fx/" + s.ranged.shot + "\\.png'"));
    assert.match(entry[0], new RegExp('frames: ' + (png.w / 16) + ','));
    assert.ok(/proj:/.test(entry[0]), s.ranged.shot + ' has a projectile scale');
  });
  assert.equal(new Set(shots).size, 10, 'each ranged set has its own projectile sprite');
  // Colours, hit area, speed and kind are unchanged: the shot still uses the
  // existing ember kind, radius 9 and the enemy's own colour / dark colours.
  assert.match(game, /shotFx: typeDef\.shot \|\| 'spell_orb'/);
  const fire = game.match(/function enemyFireShot\(e\) \{([\s\S]*?)\n\}/);
  assert.ok(fire, 'enemyFireShot found');
  assert.match(fire[1], /kind: 'ember', fx: e\.shotFx \|\| 'spell_orb'/);
  assert.match(fire[1], /r: 9 \* FIGHTER_SCALE, damage: e\.dmg/);
  assert.match(fire[1], /color: e\.color \|\| '#ffd38a', dark: e\.dark \|\| '#5a4028'/);
  assert.equal(/noSprite/.test(fire[1]), false, 'no plain-circle fallback flag');
  assert.equal(/noSprite\s*:/.test(game), false, 'no plain-circle projectiles left');
  // Projectiles still travel on the squashed floor plane and spin per sheet.
  assert.match(fx, /spin: 2\.0/);
  // Network snapshots keep the new sprite id.
  assert.match(game, /x: r1\(p\.x\), y: r1\(p\.y\), vx: r1\(p\.vx\), vy: r1\(p\.vy\), r: p\.r, c: p\.color, d: p\.dark, f: p\.fx \|\| null,/);
  assert.match(game, /k\.kind = 'ember'; k\.fx = typeof p\.f === 'string' \? p\.f : 'fireball'; k\.x = finiteOr\(p\.x, 0\);/);
  // Credits and licence files name the pack and every new strip.
  assert.match(credits, /DevWizard/);
  assert.match(credits, /Pixel Art Spells/);
  assert.match(credits, /opengameart\.org\/content\/pixel-art-spells/);
  assert.match(sources, /DevWizard/);
  assert.match(sources, /Pixel Art Spells/);
  assert.ok(fs.existsSync(path.join(root, 'assets/fx/licenses/CC0-1.0.txt')), 'CC0 licence text exists');
});

test('airborne projectile rendering lifts sprites along the height axis with a shrinking ground shadow', () => {
  const fx = read('js/fxart.js'), art = read('js/art.js'), core = read('js/core.js');
  assert.match(core, /function projectileFlight\(age, seed\)/);
  assert.match(core, /function projectileShadowSpec\(radius, age, seed\)/);
  assert.match(fx, /function drawProjectileShadow\(c, x, y, radius, alpha\)/);
  assert.match(fx, /function projectileShadowStamp\(\)/);
  assert.match(fx, /function projectileGlow\(c, col, vr, gx, gy\)/);
  assert.equal(/createRadialGradient/.test(fx), false, 'no smooth radial gradient glow remains in boss fx');
  const draw = fx.slice(fx.indexOf('function drawProjectile(c, p) {'), fx.indexOf('function drawRing(c, r, t) {'));
  assert.match(draw, /const sx = p\.x, sy = p\.y - flight\.lift;/);
  assert.match(draw, /const pixelLook = IB\.Draw && IB\.Draw\.pixelateEffect;/);
  assert.match(draw, /pixelLook\(c, sx, sy, \{ x: -96, y: -112, w: 192, h: 224 \}, look/);
  assert.match(draw, /drawProjectileShadow\(sc, p\.x, p\.y, geoShadowRadius\(p, sh\), geoShadowAlpha\(p\)\);/);
  assert.match(draw, /projectileGlow\(sc, col, vr, p\.x, sy\);/);
  assert.match(draw, /c\.translate\(sx, sy\);/);
  assert.match(draw, /const ang = \(vx \|\| vy\) \? Math\.atan2\(vy, vx\)/);
  // The old floor-plane squash is gone from the flying sprite (only the shadow uses GYS).
  assert.equal(/c\.scale\(1, GYS\);\n\s*c\.rotate\(ang\)/.test(draw), false);
  // Combat position and hit radius are never modified by the drawing path.
  assert.equal(/p\.x\s*[+\-]?=|p\.y\s*[+\-]?=|p\.r\s*=/.test(draw), false);
  // The vector fallback uses the same lift and shadow.
  const projSpec = art.match(/function projectileDrawSpec\(p\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(projSpec, 'projectileDrawSpec found');
  assert.match(projSpec[1], /projectileShadowSpec\(p\.r, p\.age, p\.seed\)/);
  const fallback = art.slice(art.indexOf('function drawProjectile(c, p) {'), art.indexOf('function drawParticle(c, p) {'));
  assert.match(fallback, /drawProjectileShadow\(c, p\.x, p\.y, spec\.radius, spec\.alpha\);/);
  assert.match(fallback, /const sy = p\.y - lift;/);
  // Snapshot fields carry age and seed, so co-op guests derive the same height.
  const game = read('js/game.js');
  assert.match(game, /l: r2\(p\.life\), a: r2\(p\.age\), tr: tr, sd: r2\(p\.seed \|\| 0\)/);
  assert.match(game, /k\.r = Math\.max\(1, finiteOr\(p\.r, 8\)\); k\.color = snapColor\(p\.c, '#ff8a3a'\); k\.dark = !!p\.d; k\.life = Math\.max\(0, finiteOr\(p\.l, 0\)\); k\.age = Math\.max\(0, finiteOr\(p\.a, 0\)\); k\.seed = finiteOr\(p\.sd, 0\); k\.damage = 0;/);
  assert.match(game, /k\.trail = copySnapshotTrail\(p, k\);/);
});

test('boss death stays exactly at the death spot for every boss and Skarn death frames share the feet anchor', () => {
  const art = read('js/art.js'), game = read('js/game.js'), build = read('tools/build_sprites.py');
  const bossDraw = art.match(/function drawBoss\(c, b, t\) \{([\s\S]*?)\n  \}/);
  assert.ok(bossDraw, 'drawBoss found');
  const alphaFn = art.match(/function bossAlphaFor\(b, introReduced\) \{([\s\S]*?)\n  \}/);
  assert.ok(alphaFn, 'bossAlphaFor found');
  assert.match(alphaFn[1], /if \(b\.state === 'dying'\) \{[\s\S]*?return k > \.72 \? clamp\(\(1 - k\) \/ \.28, 0, 1\) : 1;/);
  assert.equal(/Math\.sin\(t \* 75|xOff|yOff/.test(bossDraw[1] + alphaFn[1]), false, 'no dying slide, hop or dead offset variables');
  assert.equal((bossDraw[1].match(/c\.translate\(b\.x, b\.y\);/g) || []).length, 1, 'boss draws at its own position once');
  assert.match(game, /if \(b\.state === 'dying'\) \{ updateBossDying\(b, dt\); return; \}/);
  const dying = game.match(/function updateBossDying\(b, dt\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(dying && /b\.dieT \+= dt; b\.deathFx -= dt;/.test(dying[1]), 'dying tick lives in updateBossDying');
  assert.equal(/b\.state === 'dying'[\s\S]{0,400}?b\.x\s*\+=|b\.state === 'dying'[\s\S]{0,400}?b\.y\s*\+=/.test(game), false, 'dying never moves the boss position');
  assert.equal(/b\.x\s*[+\-]?=|b\.y\s*[+\-]?=/.test(dying[1]), false, 'updateBossDying never changes boss x or y');
  // Sprites draw every boss at its own feet anchor; Skarn's burn strip is nudged back onto it.
  const sprites = read('js/sprites.js');
  assert.match(sprites, /c\.scale\(b\.faceX \|\| 1, 1\);\n\s*var flame = .*?;\n\s*blit\(c, id, a, idx, flame\);/);
  assert.match(build, /"id": "skarn"[\s\S]*?"nudges": \{"death": \(4, 93\)\}/);
});

test('sky rain projectiles face down along travel for every falling attack and keep the marker', () => {
  const fx = read('js/fxart.js'), game = read('js/game.js'), art = read('js/art.js');
  const fallSrc = fx.slice(fx.indexOf('const FALL_ART = {'), fx.indexOf('\n  };', fx.indexOf('const FALL_ART = {')) + 4);
  const ctx = {};
  vm.runInNewContext(fallSrc.replace('const FALL_ART =', 'globalThis.FALL_ART =') + '\nconst TELL = ' + fx.slice(fx.indexOf('const TELL = {'), fx.indexOf('\n  };', fx.indexOf('const TELL = {')) + 4).replace('const TELL =', 'globalThis.TELL ='), ctx);
  const F = ctx.FALL_ART, T = ctx.TELL;
  // Screen +y is down. Native fireball, water comet (spear) and Firebomb fly
  // right, so +90 deg; lightning is native down; the dark bolt flies up-right,
  // so +135 deg turns it head-first downward.
  assert.equal(F.fireball.rot, Math.PI * .5);
  assert.equal(F.spell_firebomb.rot, Math.PI * .5);
  assert.equal(F.spear.rot, Math.PI * .5);
  assert.equal(F.lightning.rot, 0);
  assert.equal(F.darkbolt.rot, Math.PI * .75);
  // Every sky-fall attack uses a falling sprite: rocks, fireballs, the judge
  // fire, rain of spears, lightning (Hrimgrim) and dark bolts (Nidhogg).
  for (const k of ['fireball', 'rock', 'judge', 'spear', 'lightning', 'darkbolt']) {
    assert.ok(F[T[k].fall], k + ' has a falling sprite');
    assert.ok(F[T[k].fall].last >= F[T[k].fall].first, k + ' flight frame range is valid');
  }
  assert.equal(T.rock.fall, 'spell_firebomb', 'Skarn and Ironblood rock rain uses the real firebomb sprite');
  assert.equal(T.rock.burst, 'rocks', 'the impact burst stays rocks');
  const over = fx.slice(fx.indexOf('function drawTelegraphOver(c, tg) {'), fx.indexOf('function drawTelegraphFloor', fx.indexOf('function drawTelegraphOver(c, tg) {')));
  assert.match(over, /if \(info\.fall && loaded\[info\.fall\]\)/);
  assert.match(over, /const fa = FALL_ART\[info\.fall\] \|\| \{\};/);
  assert.match(over, /const first = fa\.first \|\| 0;/);
  assert.match(over, /const last = fa\.last != null \? fa\.last : sh\.frames - 1;/);
  assert.match(over, /rot: fa\.rot \|\| 0, alpha: \.96/);
  assert.match(over, /Head-first toward the ground/);
  // A soft floor shadow sits under each falling shot and grows as it drops.
  assert.match(over, /drawProjectileShadow\(c, tg\.x, tg\.y, shR, \.22 \+ \.3 \* p\);/);
  assert.match(over, /const shR = clamp\(tg\.r \* \.22, 10, 34\) \* \(\.55 \+ \.45 \* p\);/);
  // The floor marker still draws the untouched circle at (tg.x, tg.y, tg.r).
  assert.match(read('js/markers.js'), /function drawTelegraphCircle\(c, tg, st, p, col, hot\) \{[\s\S]*?circleTemplate\(st, tg\.r\)/);
  assert.match(read('js/markers.js'), /if \(IB\.BossFx && IB\.BossFx\.drawTelegraphOver\) IB\.BossFx\.drawTelegraphOver\(c, tg\);/);
  // Both new bosses with sky rain use circle tells for the fall (smite / darkbolts).
  assert.match(game, /fx: 'lightning'/);
  assert.match(game, /fx: 'darkbolt'/);
});

test('dash keeps an attack that is already running and never starts a new attack mid-dash', () => {
  const game = read('js/game.js');
  const dashSrc = game.slice(game.indexOf('function dashDirectionFor(p, mv) {'), game.indexOf('function tryDash() {'));
  assert.equal(/p\.attack\s*=\s*null/.test(dashSrc), false, 'dash never clears an in-progress attack');
  assert.match(dashSrc, /p\.queued = false; p\.charging = false; p\.chargeT = 0; p\.chargeHoldT = 0; p\.chargeReadyT = 0; p\.chargeExpiredHold = false; p\.tapQueued = 0;/);
  assert.match(game, /function startAttackFor\(p, charge\) \{\n\s*if \(!p \|\| p\.dead \|\| game\.state !== 'playing' \|\| p\.dashT > 0\) return;/);
  assert.match(game, /if \(!p\.attack && p\.dashT <= 0 && !blockHeld\) \{/);
  // Behaviour: run the real tryDashFor with an attack already in progress,
  // for all four weapon types (sword, spear, axe, unarmed).
  const ctx = {
    STILL: { x: 0, y: 0 },
    Core: { aimScreenDir: () => ({ x: 1, y: 0 }) },
    game: { state: 'playing' },
    tuneNum: (k, d) => d,
    setPlayerFacing() {},
    spawnDust() {}, smokePuff() {}, afterimages: [], Math
  };
  vm.runInNewContext(dashSrc + '\nglobalThis.__dash = tryDashFor;', ctx);
  for (const wid of ['sword', 'spear', 'axe', 'unarmed']) {
    const swing = { type: 1, t: .08, dur: .44, hitAt: .17, angle: 0, hitDone: false };
    const p = {
      dead: false, x: 100, y: 100, aimAngle: 0, weapon: { id: wid }, stats: { dashCd: 1 },
      dashCd: 0, dashT: 0, attack: swing, queued: true, charging: true, chargeT: .4, chargeHoldT: .5,
      chargeReadyT: 1.2, chargeExpiredHold: false, tapQueued: 1, netIsRemote: true
    };
    assert.equal(ctx.__dash(p, { x: 1, y: 0 }), true, wid + ' dash starts');
    assert.equal(p.attack, swing, wid + ': the running attack is kept unchanged');
    assert.equal(p.dashT, .2, wid + ': dash runs');
    assert.equal(p.charging, false, wid + ': dash still cancels a charge build, as before');
    assert.equal(p.chargeT, 0); assert.equal(p.tapQueued, 0);
    assert.equal(ctx.__dash(p, { x: 1, y: 0 }), false, wid + ': no second dash mid-dash');
  }
  // While dashT > 0 the attack update is still allowed to finish, and the
  // attack input gate is closed until the dash ends (no queued new swing).
  const upd = game.match(/function advancePlayerAttack\(p, dt\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(upd, 'advancePlayerAttack found');
  assert.match(upd[1], /if \(p\.attack && a\.t >= a\.dur\) finishPlayerAttack\(p\);/);
  assert.equal(/dashT/.test(upd[1]), false, 'the running attack advances even while dashing');
  assert.match(game, /if \(p\.attack\) advancePlayerAttack\(p, dt\);\n\s*stepPlayerChargeInput\(p, dt, blockHeld\);/);
});

test('every title and pause button has a clear inline icon and dynamic labels keep it', () => {
  const html = read('index.html'), game = read('js/game.js'), css = read('style.css');
  const titleAndPause = ['startBtn', 'multiplayerBtn', 'leaderboardBtn', 'resumeBtn', 'quitBtn', 'quitYesBtn', 'quitNoBtn'];
  for (const id of titleAndPause) {
    const b = buttonHtml(html, id);
    assert.match(b, /<svg class="btn-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">[\s\S]*?<\/svg>/, '#' + id + ' has an icon');
    assert.match(b, /<span class="btn-label"[^>]*>[^<]+<\/span>/, '#' + id + ' keeps its text in .btn-label');
  }
  // The extra end-screen / ledger buttons share the same icon style.
  for (const id of ['againBtn', 'endMenuBtn', 'leaveEndBtn', 'lbBackBtn', 'lbSummaryBtn', 'duelRematchBtn', 'duelMenuBtn', 'lobbyStartBtn', 'lobbyLeaveBtn', 'joinPickConfirm', 'joinPickCancel', 'copyLinkBtn', 'endRunBtn', 'endRunYesBtn', 'endRunNoBtn', 'multiBackBtn', 'modeJoinBtn']) {
    assert.match(buttonHtml(html, id), /<svg class="btn-ico"/, '#' + id + ' has an icon');
  }
  assert.match(buttonHtml(html, 'pauseBtn'), /<span class="pause-bar" aria-hidden="true"><\/span><span class="pause-bar" aria-hidden="true"><\/span>/, '#pauseBtn has two pause bars');
  for (const lid of ['startBtnLabel', 'againBtnLabel', 'quitBtnLabel', 'lbBackLabel', 'leaveEndLabel', 'copyLinkLabel', 'lobbyStartLabel', 'joinPickConfirmLabel']) {
    assert.match(html, new RegExp('id="' + lid + '"'), lid + ' exists');
  }
  // Start, again and quit buttons change text at runtime: setBtnText writes
  // only the label span, so the icon stays on every state.
  assert.match(game, /function setBtnText\(btn, labelEl, text\) \{\n  if \(labelEl\) labelEl\.textContent = text;\n  else if \(btn\) btn\.textContent = text;\n\}/);
  assert.equal(/\b(startBtn|againBtn|quitBtn|lbBackBtn|leaveEndBtn|lobbyStartBtn|copyLinkBtn|joinPickConfirm)\.textContent\s*=/.test(game), false, 'dynamic buttons never overwrite their icon markup');
  assert.match(game, /setBtnText\(startBtn, startBtnLabel, /);
  assert.match(game, /setBtnText\(againBtn, againBtnLabel, /);
  assert.match(game, /setBtnText\(quitBtn, quitBtnLabel, /);
  assert.match(game, /setBtnText\(leaveEndBtn, leaveEndLabel, /);
  assert.match(game, /setBtnText\(lobbyStartBtn, lobbyStartLabel, /);
  assert.match(game, /setBtnText\(copyLinkBtn, copyLinkLabel, /);
  assert.match(game, /setBtnText\(joinPickConfirm, joinPickConfirmLabel, /);
  // CSS keeps icons inline, sized with the text and upright inside the skewed buttons.
  assert.match(css, /\.btn \{\n  position: relative;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: \.34em;/);
  assert.match(css, /\.btn-ico \{[^}]*width: 1\.16em;[^}]*height: 1\.16em;[^}]*stroke: currentColor;[^}]*transform: skewX\(3deg\);/);
  assert.match(css, /\.btn-mini \{\n  display: inline-flex;/);
  assert.match(css, /\.hud-score-plate \.pause-bar \{[^}]*width: calc\(var\(--u\) \* 6\);[^}]*height: calc\(var\(--u\) \* 22\);/s);
});

test('a saved solo run locks the Viking picker until death, Saga Complete or an explicit end', () => {
  const html = read('index.html'), css = read('style.css'), game = read('js/game.js'), core = read('js/core.js');
  // Save flag: false by default, copied from the save, set at run start, and cleared on every run end.
  assert.match(game, /cycle: 1, upgrades: \[\], highestBoss: 0, wave: 0, runActive: false,/);
  assert.match(game, /out\.runActive = s\.runActive;/);
  const fresh = game.match(/function applyFreshSaga\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(fresh, 'applyFreshSaga found');
  assert.match(fresh[1], /save\.runActive = false;/);
  assert.match(game, /function hasRunInProgress\(\) \{\n  if \(save\.highestBoss >= BOSS_COUNT\) return false;\n  if \(save\.runActive === true\) return true;\n  \/\/ A saved cycle in progress, partial boss progress or carried boons lock\n  \/\/ the run even when an old or stale save left runActive false\.\n  return save\.highestBoss > 0 \|\| save\.cycle > 1 \|\| \(Array\.isArray\(save\.upgrades\) && save\.upgrades\.length > 0\) \|\| \(Array\.isArray\(save\.boonUpgrades\) && save\.boonUpgrades\.length > 0\);\n\}/);
  const renderCards = game.match(/function renderClassCards\(\) \{([\s\S]*?)\n\}/);
  assert.ok(renderCards && /syncClassLock\(\);/.test(renderCards[1]), 'renderClassCards applies the lock before the menu refresh');
  assert.match(game, /if \(net\.mode === 'solo' && prac == null\) \{ save\.runActive = true; writeSave\(\); \}/);
  const end = game.match(/function endGame\(victory\) \{([\s\S]*?)\n\}/);
  assert.ok(end, 'endGame found');
  const sagaWin = game.match(/function completeSoloSagaWin\(victory, practice\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(sagaWin, 'completeSoloSagaWin found');
  assert.match(sagaWin[1], /if \(!victory \|\| practice \|\| net\.mode !== 'solo'\) return;\n\s*if \(saveCleared\) \{ applyFreshSaga\(\); return; \}\n\s*\/\/ Saga Complete ends the run: the cycle is conquered and the Viking unlocks\.\n\s*save\.highestBoss = BOSS_COUNT;\n\s*save\.runActive = false;\n\s*writeSave\(\);/);
  assert.match(end[1], /completeSoloSagaWin\(victory, practice\);/);
  assert.match(end[1], /if \(!victory && !practice && net\.mode !== 'guest'\) resetSagaProgress\(\);/);
  const quit = game.match(/function confirmQuitRun\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(quit && /if \(net\.mode !== 'guest' && game\.practice == null && !net\.pvp\) resetSagaProgress\(\);/.test(quit[1]));
  // Core rule: a locked run refuses every class change, in every state.
  assert.match(core, /function canChangeClass\(state, runInProgress\) \{\n\s*return !runInProgress && state !== 'paused'/);
  // Title picker: locked label, disabled cards, chosen card marked LOCKED IN, event guard.
  assert.match(html, /<div class="class-pick-label" id="classPickLabel">1 · CHOOSE YOUR CLASS<\/div>/);
  assert.match(game, /function syncClassLock\(\) \{/);
  assert.match(game, /classPickEl\.classList\.toggle\('locked', locked\);/);
  assert.match(game, /VIKING LOCKED FOR THIS RUN · END THE RUN TO CHANGE/);
  assert.match(game, /card\.disabled = locked;/);
  assert.match(game, /card\.setAttribute\('aria-disabled', locked \? 'true' : 'false'\);/);
  assert.match(game, /if \(!cls \|\| !canChangeClass\(game\.state, hasRunInProgress\(\)\)\) return;/);
  assert.match(game, /if \(!card \|\| card\.disabled \|\| !canChangeClass\(game\.state, hasRunInProgress\(\)\)\) return;/);
  assert.match(css, /\.class-pick\.locked \.class-card:not\(\.on\) \{[^}]*opacity: \.4;/);
  assert.match(css, /\.class-card:disabled \{ cursor: not-allowed; \}/);
  assert.match(css, /\.class-pick\.locked \.class-card\.on::after \{ content: "LOCKED IN"; \}/);
  // A duel lobby, unstarted co-op lobby or join picker never overwrites the
  // locked solo Viking; the co-op host's raid pick saves when the raid starts.
  assert.match(game, /if \(!hasRunInProgress\(\)\) \{ save\.class = cls\.id; writeSave\(\); \}/);
  assert.match(game, /if \(!hasRunInProgress\(\)\) \{ save\.class = clsId; writeSave\(\); \}/);
  const host = game.match(/function hostOpen\(\) \{([\s\S]*?)\n\}/);
  assert.ok(host, 'hostOpen found');
  assert.ok(!/resetSagaProgress|applyFreshSaga/.test(host[1]), 'opening a co-op lobby keeps the saved solo run');
  assert.match(host[1], /game\.cycle = 1;/);
  assert.match(game, /if \(coopHost\) \{\n\s*applyFreshSaga\(\);/);
  assert.match(game, /const raidClass = players\[0\] && CLASS_BY_ID\[players\[0\]\.classId\] \? players\[0\]\.classId : null;/);
  assert.match(game, /if \(raidClass && raidClass !== save\.class\) \{ save\.class = raidClass; writeSave\(\); \}/);
  assert.match(game, /const lockedSolo = hasRunInProgress\(\);\n\s*if \(!net\.pvp && !lockedSolo\) resetSagaProgress\(\);\n\s*if \(!net\.pvp && !lockedSolo && net\.pickClass && CLASS_BY_ID\[net\.pickClass\]\) \{ save\.class = net\.pickClass; writeSave\(\); \}/);
  const snapPlay = game.match(/function applySnapshotPlaying\(s, prevState\) \{([\s\S]*?)\n\}/);
  assert.ok(snapPlay, 'applySnapshotPlaying found');
  assert.match(snapPlay[1], /resetGuestRaidOnStart\(prevState\);/);
  const raidReset = game.match(/function resetGuestRaidOnStart\(prevState\) \{([\s\S]*?)\n\}/);
  assert.ok(raidReset, 'resetGuestRaidOnStart found');
  assert.match(raidReset[1], /if \(net\.pvp \|\| !guestArrivedFromLobby\(prevState\)\) return;/);
  assert.match(raidReset[1], /resetSagaProgress\(\);\n\s*if \(raidClass && raidClass !== save\.class\) \{ save\.class = raidClass; writeSave\(\); \}/);
  assert.match(game, /function guestArrivedFromLobby\(prevState\) \{\n\s*return prevState === 'lobby' \|\| prevState === 'menu' \|\| prevState === 'connecting';\n\}/);
});

test('the main menu offers END CURRENT RUN with a plain confirm and keeps leaderboard and records', () => {
  const html = read('index.html'), css = read('style.css'), game = read('js/game.js');
  // END RUN lives in the hidable CURRENT SAGA card, shown only while a run exists.
  assert.match(html, /<div class="saga-current-card hidden" id="currentSagaCard">/);
  assert.match(html, /<button class="btn-mini menu-end-run hidden" id="endRunBtn" type="button" aria-haspopup="dialog" aria-controls="endRunConfirm" title="Clear the saved run so you can pick a new Viking and start fresh\.">[\s\S]*?<span class="btn-label">END RUN<\/span><\/button>/);
  assert.match(html, /<div class="menu-no-run" id="menuNoRun">/);
  assert.equal(html.includes('menuEndNote'), false, 'old note under the end button is gone');
  // Confirm dialog says exactly what is cleared, what stays and what happens to the score.
  assert.match(html, /<div class="run-end-overlay hidden" id="endRunConfirm">\s*<div class="run-end-card" role="alertdialog" aria-modal="true" aria-labelledby="endRunTitle" aria-describedby="endRunText">/);
  assert.match(html, /<div class="quit-title" id="endRunTitle">END CURRENT RUN\?<\/div>/);
  assert.match(html, /id="endRunText">[^<]*clears your saved run: cycle, bosses and boons reset to the start\.[^<]*pick a new Viking and start fresh\.[^<]*leaderboard and best score stay\.[^<]*score is not recorded\.<\/div>/);
  assert.match(html, /id="endRunYesBtn" type="button">[\s\S]*?<span class="btn-label">YES, END CURRENT RUN<\/span>/);
  assert.match(html, /id="endRunNoBtn" type="button">[\s\S]*?<span class="btn-label">KEEP THIS RUN<\/span>/);
  assert.match(css, /\.run-end-overlay \{[^}]*position: absolute;[^}]*inset: 0;[^}]*z-index: 20;/);
  assert.match(css, /\.run-end-card \{[^}]*max-height: 92vh;[^}]*overflow-y: auto;/);
  // The option appears only in the menu while a run is in progress; start says CONTINUE.
  assert.match(game, /const showEnd = game\.state === 'menu' && hasRunInProgress\(\);/);
  assert.match(game, /if \(endRunBtn\) endRunBtn\.classList\.toggle\('hidden', !showEnd\);/);
  assert.match(game, /currentSagaCardEl\.classList\.toggle\('hidden', !showEnd\);/);
  assert.match(game, /menuNoRunEl\.classList\.toggle\('hidden', showEnd\);/);
  assert.match(game, /hasRunInProgress\(\) \|\| save\.highestBoss > 0\) \? 'CONTINUE THE SAGA' : 'PLAY SOLO'/);
  // Confirm clears only the saved saga; it never records a run or changes the best score or board.
  const confirm = game.match(/function confirmEndRun\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(confirm, 'confirmEndRun found');
  assert.match(confirm[1], /if \(game\.state !== 'menu' \|\| !hasRunInProgress\(\)\) \{ showEndRunConfirm\(false\); return; \}/);
  assert.match(confirm[1], /resetSagaProgress\(\);/);
  assert.match(confirm[1], /refreshBestLabels\(\);/);
  assert.match(confirm[1], /syncSecondaryClassPickers\(\);/);
  assert.match(confirm[1], /setMenuStatus\('Current run ended\. Pick a Viking and start fresh\.', 'ok'\);/);
  assert.equal(/recordEndRun|recordRun|saveBest|bestScore\s*=/.test(confirm[1]), false, 'ending a run never touches the leaderboard or records');
  // Wiring: button opens the confirm, No cancels, Yes ends, Save returns focus.
  assert.match(game, /if \(endRunBtn\) endRunBtn\.addEventListener\('click', \(\) => \{ if \(game\.state === 'menu' && hasRunInProgress\(\)\) showEndRunConfirm\(true\); \}\);/);
  assert.match(game, /if \(endRunYesBtn\) endRunYesBtn\.addEventListener\('click', confirmEndRun\);/);
  assert.match(game, /if \(endRunNoBtn\) endRunNoBtn\.addEventListener\('click', \(\) => showEndRunConfirm\(false\)\);/);
  assert.match(game, /if \(endRunConfirmEl\) endRunConfirmEl\.addEventListener\('click', onEndRunDialogClick\);/);
  const endDialog = game.match(/function onEndRunDialogClick\(e\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(endDialog && /if \(e\.target === endRunConfirmEl\) showEndRunConfirm\(false\);/.test(endDialog[1]));
  assert.match(game, /if \(endRunConfirmEl\) endRunConfirmEl\.classList\.add\(\x27hidden\x27\);\n\s*endEl\.classList\.add/);
  // Keyboard guard: Enter cannot start a run behind the dialog; Escape and P cancel it.
  assert.match(game, /function isEndRunConfirmOpen\(\) \{\n  return game\.state === 'menu' && endRunConfirmEl && !endRunConfirmEl\.classList\.contains\('hidden'\);\n\}/);
  const endKey = game.match(/function handleEndRunConfirmKey\(e, tag\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(endKey, 'handleEndRunConfirmKey found');
  assert.match(endKey[1], /if \(!isEndRunConfirmOpen\(\)\) return false;/);
  assert.match(endKey[1], /if \(isPauseKey\(e\.code\)\) \{ e\.preventDefault\(\); showEndRunConfirm\(false\); return true; \}/);
  assert.match(endKey[1], /if \(isEnterKey\(e\) && tag !== 'button'\) \{ e\.preventDefault\(\); return true; \}/);
  assert.match(game, /const KEY_GUARDS = \[[^\]]*handleEndRunConfirmKey[^\]]*\];/);
  // The button keeps its inline icon and label span.
  assert.match(buttonHtml(html, 'endRunBtn'), /<svg class="btn-ico"[\s\S]*?<span class="btn-label">END RUN<\/span>/);
});

test('every co-op snapshot carries the full charge tint state', () => {
  const game = read('js/game.js');
  const snap = game.match(/function snapPlayer\(p, full\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(snap, 'snapPlayer found');
  assert.match(snap[1], /cg: p\.charging \? 1 : 0, cgt: r2\(p\.chargeT \|\| 0\), chd: r2\(p\.chargeHoldT \|\| 0\),/);
  assert.match(snap[1], /crt: r2\(p\.chargeReadyT \|\| 0\), cex: p\.chargeExpiredHold \? 1 : 0,/);
  assert.match(game, /p\.charging = !!o\.cg; p\.chargeT = finiteOr\(o\.cgt, 0\); p\.chargeHoldT = finiteOr\(o\.chd, 0\); p\.chargeReadyT = finiteOr\(o\.crt, 0\); p\.chargeExpiredHold = !!o\.cex;/);
  assert.match(game, /if \(!p\.charging\) \{ p\.chargeReadyFired = false; p\.chargeReadyFlashAt = -1; \}\n  else if \(p\.chargeReadyT > 0 && !p\.chargeReadyFired\) markChargeReady\(p\);/);
  // The guest's local prediction uses the same ready timer, pulse trigger and expired-hold rule.
  const guest = game.slice(game.indexOf('function guestLocalUpdate'), game.indexOf('const lp = getLocalPlayer();', game.indexOf('function guestLocalUpdate')));
  assert.match(guest, /const ready = advanceChargeReadyWindow\(p, dt\);/);
  assert.match(guest, /p\.charging = false; p\.chargeT = 0; p\.chargeHoldT = 0; p\.chargeReadyT = 0; p\.chargeExpiredHold = true;/);
  const snapFn = game.match(/function snapPlayer\(p, full\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(snapFn && /cg: p\.charging \? 1 : 0/.test(snapFn[1]), 'snapPlayer found');
  assert.equal(/chargeReadyFired|chargeReadyFlashAt|readyFlash/.test(snapFn[1]), false, 'ready pulse needs no snapshot wire field');
});

test('Skarn the Bonecrusher spawns real CC0 bone and skeleton sprites with a vector fallback', () => {
  const art = read('js/art.js'), fx = read('js/fxart.js'), credits = read('CREDITS.md'), sources = read('assets/fx/licenses/SOURCES.md');
  const bone = pngInfo('assets/fx/skarn_bone.png');
  const skel = pngInfo('assets/fx/skarn_skeleton.png');
  assert.equal(bone.w, 40); assert.equal(bone.h, 10); // 4 single-bone frames, 10x10 each
  assert.equal(skel.w, 450); assert.equal(skel.h, 50); // 9 frames, 50x50 each
  assert.match(fx, /skarn_bone:\s*\{ src: 'assets\/fx\/skarn_bone\.png',\s*frames: 4, fps: 1,\s*loop: false, fw: 10, fh: 10, fit: 1\.0 \}/);
  assert.match(fx, /skarn_skeleton:\s*\{ src: 'assets\/fx\/skarn_skeleton\.png',\s*frames: 9, fps: 12, loop: false, fw: 50, fh: 50, fit: 2\.6 \}/);
  const spawn = art.match(/function spawnSkarn\(c, it, p, fade, R\) \{([\s\S]*?)\n  \}/);
  assert.ok(spawn, 'spawnSkarn found');
  assert.match(spawn[1], /fx\.ready\('skarn_bone'\)/);
  assert.match(spawn[1], /fx\.ready\('skarn_skeleton'\)/);
  const skelDraw = art.match(/function spawnSkarnSkeleton\(c, p, fade, R, fx\) \{([\s\S]*?)\n  \}/);
  const bones = art.match(/function spawnSkarnBones\(c, p, fade, R, fx, realBones\) \{([\s\S]*?)\n  \}/);
  assert.ok(skelDraw && bones, 'Skarn sprite helpers found');
  assert.match(spawn[1], /if \(realSkel\) spawnSkarnSkeleton\(c, p, fade, R, fx\);/);
  assert.match(spawn[1], /spawnSkarnBones\(c, p, fade, R, fx, realBones\);/);
  assert.match(skelDraw[1], /fx\.draw\(c, 'skarn_skeleton'/);
  assert.match(bones[1], /fx\.draw\(c, 'skarn_bone'/);
  assert.match(bones[1], /frame: i % 4/);
  assert.match(bones[1], /#eadcae/, 'old vector bone fallback stays for image-less runs');
  assert.equal(/telegraphs|rocks\.push|damage/.test(spawn[1] + skelDraw[1] + bones[1]), false, 'Skarn spawn stays visual only; attacks and hit areas are untouched');
  // Credits and the licence record name the real asset source.
  assert.match(credits, /r0ar/);
  assert.match(credits, /Skeleton Sprite/);
  assert.match(credits, /opengameart\.org\/content\/skeleton-sprite/);
  assert.match(sources, /skarn_bone\.png/);
  assert.match(sources, /skarn_skeleton\.png/);
  assert.match(sources, /r0ar/);
  assert.ok(fs.existsSync(path.join(root, 'assets/fx/licenses/r0ar-skeleton-sprite-CC0.txt')), 'r0ar licence record exists');
});

test('Saga Complete and the victory ledger fit, scroll inside the card, and offer a Quit button', () => {
  const html = read('index.html'), css = read('style.css'), game = read('js/game.js');
  // The end screen card has one inner scroll area and a visible Quit button.
  const end = html.slice(html.indexOf('<section class="screen hidden" id="end"'), html.indexOf('</section>', html.indexOf('<section class="screen hidden" id="end"')));
  assert.match(end, /<div class="end-card">\s*<div class="end-scroll">/);
  // The action buttons are pinned in .end-actions below the scrolling body.
  assert.match(end, /<\/div>\s*<div class="end-actions">\s*<button class="btn btn-primary" id="againBtn"/);
  assert.ok(end.indexOf('class="end-actions"') > end.indexOf('id="endBoardRows"'));
  assert.ok(end.indexOf('id="againBtn"') > end.indexOf('class="end-actions"'));
  assert.ok(end.indexOf('id="endMenuBtn"') > end.indexOf('id="againBtn"'));
  assert.ok(end.indexOf('id="endHint"') > end.indexOf('id="endMenuBtn"'));
  assert.ok(end.indexOf('id="leaveEndBtn"') > end.indexOf('id="endHint"'));
  assert.match(end, /id="leaveEndBtn"[^>]*>\s*<svg class="btn-ico"/);
  assert.match(end, /id="leaveEndBtn"[^>]*>[\s\S]*?<span class="btn-label" id="leaveEndLabel">LEAVE PARTY<\/span>/);
  assert.match(end, /id="endMenuBtn"[^>]*>\s*<svg class="btn-ico"/);
  assert.equal(/id="endMenuBtn"[^>]*\bhidden\b/.test(end), false, 'Quit is visible on every end screen');
  // The ledger card keeps its buttons pinned outside the scrolling body.
  const lb = html.slice(html.indexOf('id="leaderboard"'), html.indexOf('</section>', html.indexOf('id="leaderboard"')));
  assert.ok(lb.indexOf('<div class="board-scroll">') > 0);
  assert.ok(lb.indexOf('id="lbRows"') > lb.indexOf('<div class="board-scroll">'));
  assert.ok(lb.indexOf('class="lb-actions"') > lb.indexOf('id="lbRows"'));
  assert.ok(lb.indexOf('</div>\n        <div class="lb-actions">') > 0, 'actions sit outside the scroll area');
  // CSS: cards clip, inner areas scroll, buttons are always reachable.
  assert.match(css, /#end \.end-card \{\n  max-height: 94%;\n  padding: 0;\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n\}/);
  assert.match(css, /\.end-scroll \{\n  position: relative;\n  z-index: 1;\n  flex: 1 1 auto;\n  min-height: 0;\n  width: 100%;\n  overflow-y: auto;/);
  assert.match(css, /\.board-scroll \{[^}]*flex: 1 1 auto;[^}]*min-height: 0;[^}]*overflow-y: auto;[^}]*touch-action: pan-y;/);
  assert.match(css, /\.lb-actions \{[^}]*flex: 0 0 auto;/);
  assert.match(css, /\.end-actions \{[^}]*flex: 0 0 auto;[^}]*display: flex;[^}]*flex-wrap: wrap;/);
  assert.match(css, /\.end-actions \.btn \{ margin-left: 0;/);
  assert.match(css, /\.end-actions \.btn-ghost \{[^}]*min-height: 38px;[^}]*border: 1px solid/);
  assert.match(game, /setBtnText\(leaveEndBtn, leaveEndLabel, net\.mode === 'host' \? 'CLOSE THE LONGHOUSE' : 'LEAVE THE RAID'\);/);
  assert.equal(/\.lb-rows \{[^}]*max-height/.test(css), false, 'rows no longer have their own clipped scroller');
  assert.equal(/\.lb-rows \{[^}]*overflow-y: auto/.test(css), false);
  assert.match(css, /\.end-scroll::-webkit-scrollbar, \.board-scroll::-webkit-scrollbar|\n\.end-scroll::-webkit-scrollbar \{/);
  // JS: Quit is no longer hidden on victory, both cards reset scroll on open,
  // and the victory ledger button says QUIT TO MAIN MENU.
  assert.match(game, /if \(endMenuBtn\) endMenuBtn\.classList\.toggle\('hidden', !!guest\);/);
  assert.equal(/endMenuBtn\.classList\.toggle\('hidden',[^;]*victory/.test(game), false);
  assert.match(game, /if \(lbBackBtn\) setBtnText\(lbBackBtn, lbBackLabel, victory \? 'QUIT TO MAIN MENU' : 'BACK TO MAIN MENU'\);/);
  assert.match(game, /const endScroll = document\.querySelector\('#end \.end-scroll'\);\n\s*if \(endScroll\) endScroll\.scrollTop = 0;/);
  assert.match(game, /if \(lbScrollEl\) lbScrollEl\.scrollTop = 0;/);
  assert.match(game, /if \(lbBackBtn\) lbBackBtn\.addEventListener\('click', closeLeaderboard\);/);
  assert.match(game, /function closeLeaderboard\(\) \{\n  goToMenu\('', ''\);\n  focusEl\(leaderboardBtn\);\n\}/);
  assert.match(game, /if \(endMenuBtn\) endMenuBtn\.addEventListener\('click', onEndMenuButtonClick\);/);
  assert.match(game, /function onEndMenuButtonClick\(\) \{ if \(game\.state === 'ended'\) goToMenu\('', ''\); \}/);
  // Solo victory opens the ledger; SAGA SUMMARY leads to the scrollable end card with Quit.
  assert.match(game, /openLeaderboard\(run\.id, 'victory'\)/);
  assert.match(game, /if \(lbSummaryBtn\) lbSummaryBtn\.classList\.toggle\('hidden', !victory\);/);
});

test('leaderboard stays below the sound and blood buttons with no horizontal overflow or clipped card', () => {
  const css = read('style.css');
  const lbCss = css.slice(css.indexOf('#leaderboard {'), css.indexOf('.lb-victory {'));
  const boardCard = css.match(/\.board-card \{([^}]*)\}/);
  assert.ok(boardCard, '.board-card rule exists');
  assert.match(boardCard[1], /width: min\(94%, calc\(var\(--s\) \* 89\)\);/);
  assert.match(boardCard[1], /max-height: 100%;/, 'card is capped to the padded safe area');
  assert.match(css, /\.lb-row \{[^}]*min-height: calc\(var\(--s\) \* 3\.1\);[^}]*font-size: clamp\(13px, calc\(var\(--s\) \* 1\.2\), 32px\);/);
  assert.match(css, /\.lb-head, \.lb-row \{[^}]*grid-template-columns: calc\(var\(--s\) \* 2\.4\)/, 'leaderboard columns scale with the card');
  assert.equal(/width: min\(88%/.test(css), false, 'old wide card no longer reaches the corner buttons');
  assert.equal(/max-height: 96%/.test(css.slice(css.indexOf('#leaderboard {'), css.indexOf('.lb-victory {'))), false);
  const topPad = lbCss.match(/padding: calc\(var\(--s\) \* ([0-9.]+)\)/);
  assert.ok(topPad, '#leaderboard declares its top safe-zone padding');
  const audio = css.match(/\.audio-toggle \{[^}]*top: calc\(var\(--s\) \* ([0-9.]+)\);[^}]*height: calc\(var\(--s\) \* ([0-9.]+)\)/);
  assert.ok(audio, '.audio-toggle geometry found');
  const audioBottom = Number(audio[1]) + Number(audio[2]);
  const phoneBtn = css.match(/@media \(max-height: 470px\)[\s\S]*?\.audio-toggle \{[^}]*width: calc\(var\(--s\) \* ([0-9.]+)\);[^}]*height: calc\(var\(--s\) \* ([0-9.]+)\)/);
  assert.ok(phoneBtn, 'phone audio/blood touch-button geometry found');
  const phoneBottom = Number(audio[1]) + Number(phoneBtn[2]);
  assert.ok(Number(topPad[1]) > audioBottom, 'desktop leaderboard starts below the buttons (' + topPad[1] + 's > ' + audioBottom + 's)');
  assert.ok(Number(topPad[1]) > phoneBottom, 'phone leaderboard starts below the larger touch buttons (' + topPad[1] + 's > ' + phoneBottom + 's)');
  assert.match(css, /@media \(max-height: 470px\) \{\n  #leaderboard \{ padding: calc\(var\(--s\) \* 6\.6\) calc\(var\(--s\) \* 1\.4\) calc\(var\(--s\) \* 1\.0\); \}/);
  assert.match(css, /@media \(max-height: 470px\)[\s\S]*?\.board-card \{\n    width: 100%;/);
  assert.match(lbCss, /\.board-scroll \{[^}]*overflow-y: auto;/);
  assert.match(lbCss, /\.board-scroll \{[^}]*touch-action: pan-y;/);
  assert.match(css, /#end \{\n  \/\* Keep the run summary and sign-in prompt below the corner toggles too\. \*\/\n  padding: calc\(var\(--s\) \* 6\.6\) calc\(var\(--s\) \* 2\) calc\(var\(--s\) \* 1\.2\);\n\}/, 'end screen shares the safe top zone so its prompt never sits under the toggles');
});

test('leaderboard and run-end screens show a visible Discord sign-in prompt with the same button and logo', () => {
  const html = read('index.html'), css = read('style.css'), game = read('js/game.js');
  const lb = html.slice(html.indexOf('<section class="screen hidden" id="leaderboard"'), html.indexOf('</section>', html.indexOf('<section class="screen hidden" id="leaderboard"')));
  const end = html.slice(html.indexOf('<section class="screen hidden" id="end"'), html.indexOf('</section>', html.indexOf('<section class="screen hidden" id="end"')));
  for (const [screen, id] of [[lb, 'lb'], [end, 'end']]) {
    assert.ok(screen.includes('id="' + id + 'SignInPrompt"'), id + ' prompt block exists');
    const prompt = screen.slice(screen.indexOf('id="' + id + 'SignInPrompt"') - 60, screen.indexOf('id="' + id + 'SignInPrompt"') + 900);
    assert.match(prompt, /class="signin-prompt hidden"/, id + ' prompt starts hidden until JS decides');
    assert.match(prompt, /You need to sign in with Discord to post a score\./);
    assert.match(prompt, /class="discord-btn signin-prompt-btn"/, id + ' prompt reuses the name-field Discord button class');
    assert.match(prompt, /<img class="discord-logo" src="assets\/discord-logo\.svg"/, id + ' prompt uses the Discord logo');
    assert.match(prompt, /<span>Sign in with Discord<\/span>/, id + ' prompt button wording matches the name-field button');
    assert.match(prompt, new RegExp('id="' + id + 'DiscordStatus"[^>]*role="status" aria-live="polite"'));
  }
  assert.match(html, /id="lbSignInPrompt"/);
  assert.match(html, /id="endSignInPrompt"/);
  assert.match(css, /\.signin-prompt \{[^}]*display: flex;[^}]*flex-wrap: wrap;/);
  assert.match(css, /\.signin-prompt-copy \{[^}]*min-width: 0;/);
  assert.match(css, /@media \(max-height: 470px\)[\s\S]*?\.signin-prompt-btn \{ min-height: 36px;/);
  assert.match(game, /function signInPromptShown\(where\)/);
  assert.match(game, /function hasDiscordPostingSession\(\) \{\n  return !discordSessionRefused && !!\(save && save\.discordId && readDiscordToken\(\)\);/);
  assert.match(game, /if \(where === 'leaderboard'\) return !isLocalBoardMode\(\) && !hasDiscordPostingSession\(\);/);
  assert.match(game, /if \(where === 'end'\) return endRunSignInPrompt && !isLocalBoardMode\(\) && !hasDiscordPostingSession\(\);/);
  assert.match(game, /function syncSignInPrompts\(\) \{\n  const boardPrompt = signInPromptShown\('leaderboard'\) && !!game\.boardOpen;/);
  assert.match(game, /lbSignInPrompt\.classList\.toggle\('hidden', !boardPrompt\)/);
  assert.match(game, /endSignInPrompt\.classList\.toggle\('hidden', !endPrompt\)/);
  assert.match(game, /for \(const btn of PROMPT_SIGNIN_BTNS\) syncDiscordButton\(btn, configured, false\);/);
  assert.match(game, /lbEl\.classList\.remove\('hidden'\);[\s\S]{0,220}syncSignInPrompts\(\);/);
  assert.match(game, /fillEndScreenText\(info\);\n  syncSignInPrompts\(\);/);
  assert.match(game, /function showEndSignInPrompt\(refused\) \{\n  if \(refused\) \{\n    discordSessionRefused = true;\n    if \(typeof setDiscordStatus === 'function'\) setDiscordStatus\('Discord sign-in was not accepted\. Sign in again to post a score\.', 'err'\);\n  \}\n  endRunSignInPrompt = true;\n  leaderboardSignInNotice\(\);/);
  assert.match(game, /if \(!save\.discordId \|\| !readDiscordToken\(\)\) \{ pendingEndRun = run; showEndSignInPrompt\(false\); return; \}/);
  assert.match(game, /if \(err && err\.code === 'discord_sign_in_required'\) \{ pendingEndRun = run; writeStoredPendingRun\(run\); showEndSignInPrompt\(true\); return; \}/);
  assert.match(game, /function onDiscordSignInClick\(\) \{\n  if \(discordPendingSignIn\) return;/);
  assert.equal(/function onDiscordSignInClick\(\) \{\n  if \(discordPendingSignIn \|\| discordLocked\(\)\)/.test(game), false, 'prompt button still works when the locked button is hidden');
  assert.match(game, /for \(const btn of PROMPT_SIGNIN_BTNS\) btn\.addEventListener\('click', onDiscordSignInClick\);/);
  assert.match(game, /discordSessionRefused = false;\n  endRunSignInPrompt = false;\n  if \(!writeDiscordToken\(info\.token\)\) \{\n    setDiscordStatus\('[^']+', 'err'\);\n    return false;\n  \}\n  save\.discordId = info\.id;/);
  assert.match(game, /discordSessionRefused = false;\n  endRunSignInPrompt = false;\n  pendingEndRun = null;\n  save\.discordId = '';/);
});

test('main menu shows a real live player count with clear digits and safe fallback text', () => {
  const html = read('index.html'), css = read('style.css'), game = read('js/game.js'), presence = read('js/presence.js');
  const menu = html.slice(html.indexOf('<section class="screen" id="menu"'), html.indexOf('</section>', html.indexOf('<section class="screen" id="menu"')));
  assert.match(menu, /<div class="menu-presence" id="menuPresence" role="status" aria-live="polite" data-state="checking" title="Players with the game open right now">/);
  assert.match(menu, /<span class="presence-dot" aria-hidden="true"><\/span><span class="presence-text" id="menuPresenceText">checking players\.\.\.<\/span>/);
  assert.ok(html.indexOf('js/presence.js') > 0 && html.indexOf('js/presence.js') < html.indexOf('js/game.js'), 'presence loads before the game script');
  assert.match(presence, /const ENDPOINT = 'https:\/\/ironblood-presence-qga9kt\.freebuff\.site\/presence';/);
  assert.match(presence, /const HEARTBEAT_MS = 5000;/);
  assert.match(presence, /const HIDDEN_HEARTBEAT_MS = 15000;/);
  assert.match(presence, /if \(key === lastEmit\) return;/, 'unchanged counts are not re-announced');
  assert.equal(/Math\.random/.test(presence), false, 'the player count never uses random values');
  assert.equal(/localStorage|sessionStorage/.test(presence), false, 'the count is not cached or faked in storage');
  assert.match(presence, /const data = await send\(\{ id: sessionId \}, false\);/);
  assert.match(presence, /if \(n === null\) setOffline\(\); else setOnline\(n\);/);
  assert.match(presence, /textContent = label;/);
  assert.match(presence, /function formatPresence\(state, count\) \{/);
  // The badge uses the condensed UI font (clear 3 vs S) with tabular digits, never the display font.
  const badgeCss = css.slice(css.indexOf('.menu-presence {'), css.indexOf('.menu-kicker {'));
  assert.match(badgeCss, /font-family: var\(--cond\);/);
  assert.equal(/Metal Mania|var\(--display\)/.test(badgeCss), false, 'count digits never use the decorative display font');
  assert.match(badgeCss, /font-size: clamp\(13\.5px, calc\(var\(--s\) \* 1\.15\), 18px\);/);
  assert.match(badgeCss, /\.presence-text \{ font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1; \}/);
  assert.equal(/transform:/.test(badgeCss.slice(0, badgeCss.indexOf('.presence-dot {'))), false, 'count text is never skewed or rotated');
  assert.match(badgeCss, /\.menu-presence\[data-state="online"\] \.presence-dot \{[\s\S]*?background: var\(--moss\);/);
  // Menu return and run start refresh the count at once; the heartbeat keeps running.
  assert.match(game, /function refreshPresence\(\) \{\n  if \(IB\.Presence && typeof IB\.Presence\.refreshNow === 'function'\) IB\.Presence\.refreshNow\(\);\n\}/);
  assert.match(game, /function startGame\(practiceIndex\) \{[\s\S]*?refreshPresence\(\);/);
  assert.match(game, /function showMenu\(\) \{[\s\S]*?refreshPresence\(\);/);
});

test('Sigrún axe boons use matching 32x32 axe icons while other weapons keep the default icons', () => {
  const game = read('js/game.js');
  const names = ['whetstone', 'fury', 'thirst'];
  const crypto = require('node:crypto');
  const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, rel))).digest('hex');
  for (const name of names) {
    const rel = 'assets/icons/boons/axe/' + name + '.png';
    const png = pngInfo(rel);
    assert.equal(png.w, 32, name + ' axe boon width');
    assert.equal(png.h, 32, name + ' axe boon height');
    assert.ok(png.bytes > 120, name + ' axe boon has real pixel data');
    assert.notEqual(sha(rel), sha('assets/icons/boons/' + name + '.png'), name + ' axe boon differs from the default icon');
    assert.notEqual(sha(rel), sha('assets/icons/boons/axe/' + names[(names.indexOf(name) + 1) % 3] + '.png'), name + ' axe boon is a distinct icon');
  }
  const src = game.slice(game.indexOf('const AXE_BOON_ICONS = {'), game.indexOf('function boonNumHtml('));
  const ctx = {};
  vm.runInNewContext(src + '\nglobalThis.__icons = { boonIconSrc, boonIconHtml };', ctx);
  const I = ctx.__icons, W = { sword: { id: 'sword' }, axe: { id: 'axe' }, spear: { id: 'spear' }, unarmed: { id: 'unarmed' } };
  for (const name of names) {
    assert.equal(I.boonIconSrc({ id: name }, W.axe), 'assets/icons/boons/axe/' + name + '.png', 'axe ' + name + ' icon');
    for (const wid of ['sword', 'spear', 'unarmed']) {
      assert.equal(I.boonIconSrc({ id: name }, W[wid]), 'assets/icons/boons/' + name + '.png', wid + ' keeps default ' + name + ' icon');
    }
  }
  assert.equal(I.boonIconSrc({ id: 'boots' }, W.axe), 'assets/icons/boons/boots.png', 'neutral boons keep the shared icon for axe');
  assert.equal(I.boonIconSrc({ id: 'stagger' }, W.axe), 'assets/icons/boons/stagger.png');
  assert.equal(I.boonIconSrc(null, W.axe), '');
  assert.match(I.boonIconHtml({ id: 'whetstone' }, W.axe), /src="assets\/icons\/boons\/axe\/whetstone\.png" alt="" width="32" height="32"/);
  assert.match(I.boonIconHtml({ id: 'whetstone' }, W.sword), /src="assets\/icons\/boons\/whetstone\.png" alt="" width="32" height="32"/);
  assert.match(game, /`<span class="upgrade-rune">\$\{boonIconHtml\(u, weapon\)\}<\/span>` \+/);
  assert.match(game, /`<b class="boon-ico">\$\{boonIconHtml\(u, weapon\)\}<\/b>` \+/);
  assert.match(read('tools/make_axe_boon_icons.py'), /OUT_DIR = os\.path\.join\(SRC_DIR, "axe"\)/);
  assert.match(read('CREDITS.md'), /assets\/icons\/boons\/axe\//);
});

test('Sigrún uses the chosen double-bit axe sheet in every frame with a matching class portrait', () => {
  const fsCrypto = require('node:crypto');
  const sha = (rel) => fsCrypto.createHash('sha256').update(fs.readFileSync(path.join(root, rel))).digest('hex');
  const liveHash = '4cc129915907f3be4d7cb05442129698213139515a384a3b8cf82c1dc907f0d5';
  const baseHash = '8f67d092c54237da2b8520ebc73bde21487f865fd88741a2715d3eee5abc9ea0';
  assert.equal(sha('assets/sprites/sigrun.png'), liveHash, 'live Sigrún sheet is the selected double-bit axe');
  assert.equal(sha('assets/sprites/candidates/sigrun_axe_double.png'), liveHash, 'live sheet matches the chosen candidate');
  assert.equal(sha('assets/sprites/sigrun_sword_base.png'), baseHash, 'original sword source sheet is kept for the tool');
  const names = ['sigrun_axe_bearded.png', 'sigrun_axe_dane.png', 'sigrun_axe_double.png'];
  const hashes = new Set([baseHash]);
  for (const name of names) {
    const rel = 'assets/sprites/candidates/' + name;
    const png = pngInfo(rel);
    assert.equal(png.w, 90, name + ' cell width');
    assert.equal(png.h, 3250, name + ' 50 frames × 65 px');
    assert.ok(png.bytes > 4000, name + ' has real pixel data');
    const h = sha(rel);
    assert.equal(hashes.has(h), false, name + ' is distinct from the base sheet and the other candidates');
    hashes.add(h);
  }
  assert.equal(hashes.size, 4);
  // Every one of the 50 frames carries axe pixels (differs from the sword base),
  // including the white hit-flash frame 38, which must include the axe silhouette.
  const liveImg = decodeRgbaPng('assets/sprites/sigrun.png');
  const baseImg = decodeRgbaPng('assets/sprites/sigrun_sword_base.png');
  const framePixels = (img, frame) => {
    const out = [];
    for (let y = 0; y < 65; y++) for (let x = 0; x < 90; x++) {
      const i = ((frame * 65 + y) * 90 + x) * 4;
      out.push([img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]]);
    }
    return out;
  };
  for (let f = 0; f < 50; f++) {
    const live = framePixels(liveImg, f), base = framePixels(baseImg, f);
    let pixelDiff = 0;
    for (let i = 0; i < live.length; i++) {
      const a = live[i], b = base[i];
      if (a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2] || a[3] !== b[3]) pixelDiff++;
    }
    assert.ok(pixelDiff >= 20, 'frame ' + f + ' shows the axe edit over the sword sheet (diff ' + pixelDiff + ')');
  }
  const live38 = framePixels(liveImg, 38), base38 = framePixels(baseImg, 38);
  let maskDiff = 0, opaque = 0, white = 0;
  for (let i = 0; i < live38.length; i++) {
    const a = live38[i][3] > 0, la = base38[i][3] > 0;
    if (a !== la) maskDiff++;
    if (a) { opaque++; if (live38[i][0] === 255 && live38[i][1] === 255 && live38[i][2] === 255) white++; }
  }
  assert.ok(maskDiff >= 20, 'hit-flash frame 38 replaces the sword silhouette with the axe (diff ' + maskDiff + ')');
  assert.equal(white, opaque, 'hit-flash frame 38 stays a full white silhouette including the axe');
  // Class portrait is cut from the new live sheet's idle frame 0, full body and axe.
  const portrait = pngInfo('assets/classes/sigrun.png');
  assert.equal(portrait.w, 34); assert.equal(portrait.h, 41);
  const portraitImg = decodeRgbaPng('assets/classes/sigrun.png');
  const livePx = liveImg.data, portPx = portraitImg.data;
  let portraitDiff = 0;
  for (let y = 0; y < 41; y++) for (let x = 0; x < 34; x++) {
    const li = ((y + 23) * 90 + (x + 22)) * 4, pi = (y * 34 + x) * 4;
    assert.equal(portPx[pi], livePx[li], 'portrait alpha red ' + x + ',' + y);
    assert.equal(portPx[pi + 1], livePx[li + 1]);
    assert.equal(portPx[pi + 2], livePx[li + 2]);
    assert.equal(portPx[pi + 3], livePx[li + 3]);
    if (portPx[pi + 3] && livePx[li] === 166 && livePx[li + 1] === 193 && livePx[li + 2] === 211) portraitDiff++;
  }
  assert.ok(portraitDiff > 0, 'class portrait contains the axe edge highlight');
  assert.match(read('tools/make_sigrun_axes.py'), /if i == HIT_FLASH_FRAME:[\s\S]*?out\.paste\(white_silhouette\(nxt\), \(0, i \* CH\)\)/);
  const sprites = read('js/sprites.js'), credits = read('CREDITS.md'), game = read('js/game.js'), html = read('index.html');
  assert.match(sprites, /"sigrun":\{"sheet":"assets\/sprites\/sigrun\.png","cw":90,"ch":65,"ax":39\.0,"ay":63,"s":3\.385,/);
  assert.equal(/candidates\//.test(sprites + game + html), false, 'candidates stay out of the live runtime path');
  assert.equal(/sigrun_sword_base/.test(sprites + game + html), false, 'the sword base is source material only');
  for (const name of names) assert.ok(credits.includes(name), name + ' credited');
  assert.match(credits, /tools\/make_sigrun_axes\.py/);
  assert.match(credits, /double-bit axe/);
  assert.match(credits, /sigrun_sword_base\.png/);
  const tool = read('tools/make_sigrun_axes.py');
  assert.match(tool, /SRC = os\.path\.join\(ROOT, "assets", "sprites", "sigrun_sword_base\.png"\)/);
  assert.match(tool, /Image\.open\(SRC\)/);
  assert.match(tool, /LIVE = os\.path\.join\(ROOT, "assets", "sprites", "sigrun\.png"\)/);
  assert.match(tool, /selected\.save\(LIVE, optimize=True\)/);
  assert.match(tool, /PORTRAIT = os\.path\.join\(ROOT, "assets", "classes", "sigrun\.png"\)/);
  assert.equal(/save\(SRC/.test(tool), false, 'tool never overwrites its sword source sheet');
});

test('charge tint and rim caches enforce the 400-entry bound and release old canvases', () => {
  const sprites = read('js/sprites.js');
  assert.equal(/tintCache\[key\] = null;/.test(sprites), false, 'tint cache does not pre-insert a placeholder');
  assert.equal(/rimCache\[key\] = null;/.test(sprites), false, 'rim cache does not pre-insert a placeholder');
  const made = [];
  const fakeCtx = {
    imageSmoothingEnabled: false, globalAlpha: 1, globalCompositeOperation: 'source-over',
    drawImage() {}, save() {}, restore() {}, beginPath() {}, ellipse() {}, arc() {}, fill() {},
    translate() {}, scale() {}, transform() {}, rotate() {},
    createRadialGradient() { return { addColorStop() {} }; },
    getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData() {}
  };
  class FakeImage {
    constructor() { this.naturalWidth = 90; this.naturalHeight = 65; this.onload = null; }
    set src(v) { this._src = v; if (this.onload) this.onload(); }
    get src() { return this._src; }
  }
  const sandbox = {
    window: { IB: { Draw: { chargeStateFor() { return null; } } } },
    Image: FakeImage,
    document: { createElement(tag) {
      if (tag !== 'canvas') return {};
      const cv = { tagName: 'CANVAS', width: 0, height: 0, getContext() { return fakeCtx; } };
      made.push(cv);
      return cv;
    } },
    console
  };
  vm.runInNewContext(sprites + '\nglobalThis.__Sprites = window.IB.Sprites;', sandbox);
  const S = sandbox.__Sprites;
  assert.equal(S.ready('sigrun'), true);
  const target = {
    save() {}, restore() {}, scale() {}, transform() {}, drawImage() {},
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() {}, ellipse() {}, fill() {}
  };
  const player = { classId: 'sigrun', slot: 0, faceX: 1, attack: null, dead: false, moving: false, hurtInvuln: 0, walkT: 0, flashT: 0 };
  for (let i = 0; i < 410; i++) {
    const col = '#' + (0x100000 + i).toString(16).padStart(6, '0');
    S.drawPlayer(target, player, 0, { k: 0.5, ready: false, warn: false, pal: { col: col, hot: '#ffffff' }, pulse: 0 });
  }
  assert.ok(made.length > 800, 'created tint and rim canvases (' + made.length + ')');
  const released = made.filter(cv => cv.width === 0 && cv.height === 0).length;
  assert.ok(released >= 20, 'old cache canvases were released (' + released + ')');
  assert.ok(made.length - released <= 800, 'bounded live canvases (' + (made.length - released) + ')');
});

/** Minimal RGBA PNG decoder (8-bit, non-interlaced) for pixel-anchor tests. */
function decodeRgbaPng(rel) {
  const zlib = require('node:zlib');
  const buf = fs.readFileSync(path.join(root, rel));
  assert.equal(buf.slice(0, 8).toString('hex'), '89504e470d0a1a0a');
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  assert.equal(buf[24], 8, '8-bit depth');
  assert.equal(buf[25], 6, 'RGBA colour type');
  assert.equal(buf[28], 0, 'non-interlaced');
  const idat = [];
  for (let p = 8; p < buf.length;) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8);
    if (type === 'IDAT') idat.push(buf.slice(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * 4, out = Buffer.alloc(stride * h);
  const paeth = (a, b, c) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
  };
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], base = y * (stride + 1) + 1, row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? out[row + x - 4] : 0;
      const b = y > 0 ? out[row - stride + x] : 0;
      const c = (x >= 4 && y > 0) ? out[row - stride + x - 4] : 0;
      let v = raw[base + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += Math.floor((a + b) / 2);
      else if (f === 4) v += paeth(a, b, c);
      out[row + x] = v & 255;
    }
  }
  return { w, h, data: out };
}

test('Skarn shipped death frames sit on the same feet anchor as his idle frames', () => {
  const img = decodeRgbaPng('assets/sprites/skarn.png');
  const cw = 60, ch = 162;
  assert.equal(img.w, cw);
  assert.equal(img.h, ch * 20);
  const box = (frame) => {
    let x0 = cw, y0 = ch, x1 = -1, y1 = -1;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const a = img.data[((frame * ch + y) * cw + x) * 4 + 3];
        if (a === 0) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    return { x0, y0, x1, y1 };
  };
  const idle = [];
  for (let i = 0; i < 6; i++) idle.push(box(i));
  const death = [];
  for (let i = 0; i < 4; i++) death.push(box(16 + i));
  for (const b of idle) assert.equal(b.y1 + 1, 67, 'idle feet rest on row 67');
  for (const b of death) {
    assert.ok(Math.abs((b.y1 + 1) - 67) <= 1, 'death feet stay within 1 px of the idle ground line (got ' + (b.y1 + 1) + ')');
    assert.ok(b.y0 >= 8 && b.y0 <= 24, 'death body stays inside the cell (got top ' + b.y0 + ')');
    assert.ok(b.y1 - b.y0 >= 40, 'death body is not clipped');
  }
  // Without the (-4, -93) source-pixel nudge the old death frames were more than 90 px too low.
  assert.match(read('tools/build_sprites.py'), /"id": "skarn"[\s\S]*?"nudges": \{"death": \(4, 93\)\}/);
});

test('guest wire data is sanitised before it reaches HTML style sinks or state', () => {
  const game = read('js/game.js');
  for (const fn of ['sanitizeBoardRow', 'sanitizeBoard', 'sanitizeRoster', 'sanitizeEndInfo']) {
    assert.match(game, new RegExp('function ' + fn + '\\('), fn + ' exists');
  }
  assert.match(game, /color: r\.color == null \? null : Core\.safeColor\(r\.color, '#b5382c'\),/);
  assert.match(game, /color: Core\.safeColor\(r\.color, '#d9c49b'\),/);
  assert.match(game, /game\.endInfo = sanitizeEndInfo\(s\.en\);/);
  assert.match(game, /game\.fightBoard = sanitizeBoard\(s\.fb\);/);
  assert.match(game, /if \(!Object\.prototype\.hasOwnProperty\.call\(SNAPSHOT_SCREENS, s\.st\)\) return;/);
  assert.match(game, /if \(Array\.isArray\(s\.fx\) && s\.fx\.length\) applyGuestFx\(s\.fx\);/);
  assert.match(game, /game\.lobbyRoster = sanitizeRoster\(s\.ro\);/);
  assert.match(game, /if \(!Array\.isArray\(f\.o\) \|\| !Array\.isArray\(f\.n\)\) continue;/);
  // Every colour that came from stored/wire data passes through Core.safeColor at the sink.
  assert.match(game, /roster-dot" style="background:\$\{Core\.safeColor\(r\.color, '#d9c49b'\)\}/);
  assert.match(game, /party-dot" style="background:\$\{pcol\}"/);
  assert.match(game, /const pcol = Core\.safeColor\(p\.color, '#d9c49b'\);/);
  assert.match(game, /background:\$\{Core\.safeColor\(p\.color, '#d9c49b'\)\}/);
  assert.match(game, /const col = Core\.safeColor\(r\.color, fbCol\);/);
  assert.match(game, /const col = Core\.safeColor\(r\.color, fb\);/);
  assert.match(game, /Core\.safeColor\(acc, '#d9c49b'\)/);
  assert.match(game, /const cyc = Math\.max\(1, Math\.floor\(finiteOr\(info\.cycle, finiteOr\(save\.cycle, 1\)\)\)\);/);
  // A malformed snapshot cannot replace game.state with an unknown state.
  const snap = game.slice(game.indexOf('function applySnapshot(s) {'), game.indexOf('/** True when the guest has an open host connection. */'));
  assert.ok(snap.indexOf('SNAPSHOT_SCREENS, s.st') < snap.indexOf('applySnapshotMeta(s)'));
});

test('connection, audio, tooling and accessibility hardening stays in place', () => {
  const game = read('js/game.js'), audio = read('js/audio.js'), html = read('index.html'), css = read('style.css');
  const bye = game.match(/function hostHandleBye\(conn, p, data\) \{([\s\S]*?)\n\}/);
  assert.ok(bye && /onHostConnClosed\(conn\);/.test(bye[1]) && /conn\.close\(\)/.test(bye[1]), 'host closes the socket after bye');
  const hostLeft = game.slice(game.indexOf('function onGuestConnClosed(conn) {'), game.indexOf('function handleGuestData'));
  assert.ok(/destroyPeer\(\);/.test(hostLeft), 'guest drops PeerJS when the host leaves a duel');
  const tick = game.slice(game.indexOf('function netTick() {'), game.indexOf('/* ---- pause / restart / leaving ---- */'));
  assert.ok(tick.indexOf('destroyPeer();') > tick.indexOf('net.lastHostSeenAt > 7000'), 'guest drops PeerJS on the silent-host timeout');
  const guestUpdate = game.slice(game.indexOf('function guestLocalUpdate(dt) {'), game.indexOf('function netTick() {'));
  assert.match(guestUpdate, /if \(game\.state === 'playing'\) \{\n  for \(const tg of telegraphs\)/);
  assert.match(audio, /rawReady\.clear\(\);/);
  assert.equal((audio.match(/src\.onended = function/g) || []).length >= 2, true, 'one-shot and faded music nodes disconnect when ended');
  assert.match(read('tools/browser-perf.js'), /Number\.isFinite\(rawMs\) && rawMs > 0 \? rawMs : 4000/);
  assert.match(read('tools/browser-perf.js'), /if \(!sorted\.length\)/);
  const discordScript = read('tools/post_discord.sh');
  assert.match(discordScript, /json\.dumps\(\{"content": sys\.argv\[1\], "allowed_mentions": \{"parse": \[\]\}\}\)/);
  assert.match(discordScript, /--form-string "payload_json=\$PAYLOAD_JSON"/);
  assert.match(discordScript, /-F "files\[0\]=@\$IMAGE;type=\$MIME;filename=\$ATTACH"/);
  assert.equal(/--form-string 'allowed_mentions/.test(discordScript), false, 'nested allowed_mentions must go inside payload_json for multipart');
  assert.match(read('tools/build_sprites.py'), /open\(os\.path\.join\(OUT, "sprites_manifest\.json"\), "w"/);
  assert.equal(/open\(os\.path\.join\(SRC, "sprites_manifest\.json"/.test(read('tools/build_sprites.py')), false);
  assert.ok(fs.existsSync(path.join(root, 'js/vendor/peerjs.LICENSE.txt')), 'PeerJS MIT licence text ships with the vendored client');
  assert.match(read('js/vendor/peerjs.LICENSE.txt'), /Copyright \(c\) 2015 Michelle Bu and Eric Zhang/);
  // Toggle buttons keep a stable name and use aria-pressed for state.
  assert.match(audio, /toggleBtn\.setAttribute\('aria-label', 'Sound'\);/);
  assert.match(audio, /toggleBtn\.setAttribute\('aria-pressed', muted \? 'false' : 'true'\);/);
  assert.match(html, /id="bloodToggle" type="button" aria-label="Blood"[^>]*title="Blood on" aria-pressed="true"/);
  assert.equal(/btn\.setAttribute\('aria-label', on \?/.test(game), false);
  assert.match(css, /\.hud:not\(\.show\) \.hud-pause \{ visibility: hidden; \}/);
  assert.match(read('js/enemyart.js'), /const barGrads = new WeakMap\(\);/);
  assert.match(read('js/enemyart.js'), /const animOut = \{ a: null, idx: 0, name: 'idle' \};/);
  assert.match(read('CREDITS.md'), /PeerJS.*MIT License|MIT License.*Copyright \(c\) 2015 Michelle Bu and Eric Zhang/s);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1\.0, viewport-fit=cover">/);
  assert.equal(/user-scalable=no|maximum-scale=1/.test(html), false, 'pinch zoom is not blocked');
  for (const id of ['pauseBtn', 'blockBtn', 'dashBtn', 'axeBtn']) assert.match(buttonHtml(html, id), /type="button"/, '#' + id + ' is an explicit button');
  assert.equal(/hudCache\.(bossPhase|stagePct|wave)\b/.test(game), false, 'dead HUD cache fields removed');
  assert.equal(/\bxOff\b|\byOff\b/.test(read('js/art.js')), false, 'dead boss offset variables removed');
  assert.equal(/function glow\(c, x, y, r, col, a\)/.test(read('js/fxart.js')), false, 'unused fxart glow helper removed');
});


test('online leaderboard merges shared runs, posts finished runs and shows every online player', () => {
  const html = read('index.html'), game = read('js/game.js'), board = read('js/leaderboard.js'), css = read('style.css');
  assert.match(html, /<b>ALL ONLINE VIKINGS<\/b>/);
  assert.match(html, /Runs from every player are shared online\. Sign in with Discord to post a score\./);
  assert.match(html, /id="lbSync"/);
  assert.equal(/<b>RUNS ON THIS DEVICE|Saved in this browser only|not shared between devices/.test(html + game), false, 'old local-only copy is gone');
  assert.match(css, /\.lb-sync \{[^}]*display: block;/);
  assert.match(board, /const ENDPOINT = 'https:\/\/ironblood-presence-qga9kt\.freebuff\.site\/leaderboard';/);
  assert.match(board, /function mergeRuns\(local, remote\)/);
  assert.match(board, /function fetchRuns\(opts\)/);
  assert.match(board, /function submitRun\(run, opts\)/);
  assert.match(board, /const headers = \{ 'Content-Type': 'text\/plain;charset=UTF-8' \};/);
  assert.match(board, /headers\.Authorization = 'Bearer ' \+ token/);
  assert.match(board, /credentials: 'omit'/);
  assert.match(game, /function cleanSharedRuns\(list\)/);
  assert.match(game, /function sharedBoardRows\(\)/);
  assert.match(game, /IB\.Leaderboard\.mergeRuns\(local, sharedRuns\)/);
  assert.match(game, /function refreshSharedBoard\(\)/);
  assert.match(game, /api\.fetchRuns\(\)/);
  assert.match(game, /api\.submitRun\(run, \{ token: readDiscordToken\(\) \}\)/);
  assert.match(game, /submitSharedRun\(run\);/);
  assert.match(game, /function renderRunBoard\(highlightId, minRows\) \{\n  if \(!lbRowsEl\) return \[\];\n  const rows = sharedBoardRows\(\);/);
  const open = game.match(/function openLeaderboard\(highlightId, mode\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(open && /updateLeaderboardSync\(\);\n  globalThis\.retryPendingRunFromBoard\?\.\(\);\n  refreshSharedBoard\(\);/.test(open[1]));
  assert.match(game, /function boot\(\) \{\n  refreshSharedBoard\(\);/);
  const bootIndex = html.indexOf('js/leaderboard.js');
  assert.ok(bootIndex > 0 && bootIndex < html.indexOf('js/game.js'));
  assert.match(game, /'SHARED ONLINE · ' \+ n \+ \(n === 1 \? ' RUN' : ' RUNS'\)/);
  assert.match(game, /SHARED LEDGER UNAVAILABLE — SHOWING SAVED RUNS ON THIS DEVICE/);
  assert.equal(/cleanRun\([^)]*name[^)]*\)\s*\.filter/.test(game), false, 'the board never filters runs by the current player name');
});
