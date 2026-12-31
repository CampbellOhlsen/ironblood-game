'use strict';

// Round 6: phone fullscreen + web app manifest, touch pause controls, pixel
// rotate screen and the approved "Saga Plates" HUD with menu-look boon slots.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const game = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');

function sliceBetween(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + startMarker.length);
  assert.ok(a >= 0 && b > a, 'found section ' + startMarker);
  return src.slice(a, b);
}

function functionSource(src, name) {
  const m = new RegExp('^[ \\t]*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm').exec(src);
  assert.ok(m, 'function ' + name + ' found');
  const start = m.index;
  const brace = src.indexOf('{', m.index + m[0].length - 1);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = brace; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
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
    else if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('unclosed function ' + name);
}

function classList(initial) {
  const set = new Set(initial || []);
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); },
    toggle(c, on) {
      if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); return set.has(c); }
      if (on) set.add(c); else set.delete(c);
      return !!on;
    }
  };
}

function fakeFullscreenEnv(opts) {
  const o = opts || {};
  const btn = {
    classList: classList(), attributes: {}, listeners: {}, title: '',
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  };
  const body = { classList: classList() };
  const docListeners = {};
  const calls = { request: [], exit: 0, lock: [], unlock: 0 };
  const doc = {
    documentElement: {},
    fullscreenEnabled: o.enabled !== undefined ? o.enabled : true,
    fullscreenElement: null,
    body,
    getElementById(id) { return id === 'fullscreenBtn' ? btn : null; },
    addEventListener(ev, fn) { docListeners[ev] = fn; }
  };
  const webkitOnly = !!o.webkitOnly;
  doc.documentElement.requestFullscreen = o.noApi ? undefined : function (optsArg) {
    calls.request.push(optsArg);
    doc.fullscreenElement = doc.documentElement;
    if (docListeners.fullscreenchange) docListeners.fullscreenchange();
    return Promise.resolve();
  };
  if (webkitOnly) {
    doc.documentElement.webkitRequestFullscreen = doc.documentElement.requestFullscreen;
    doc.documentElement.requestFullscreen = undefined;
    doc.exitFullscreen = undefined;
    doc.webkitExitFullscreen = function () {
      calls.exit++;
      doc.fullscreenElement = null;
      if (docListeners.webkitfullscreenchange) docListeners.webkitfullscreenchange();
    };
  } else if (!o.noApi) {
    doc.exitFullscreen = function () {
      calls.exit++;
      doc.fullscreenElement = null;
      if (docListeners.fullscreenchange) docListeners.fullscreenchange();
      return Promise.resolve();
    };
  }
  const screen = {
    orientation: {
      lock(orientation) { calls.lock.push(orientation); return Promise.resolve(); },
      unlock() { calls.unlock++; }
    }
  };
  const navigator = { userAgent: o.ua || 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' };
  return { btn, doc, screen, navigator, calls, docListeners, body };
}

function loadFullscreen(env) {
  const names = [
    'fullscreenUnsupportedDevice', 'fullscreenApiRequest', 'fullscreenApiExit', 'fullscreenTarget',
    'fullscreenAvailable', 'lockLandscapeInFullscreen', 'unlockLandscapeInFullscreen',
    'syncFullscreenUi', 'onFullscreenChange', 'toggleFullscreenMode', 'initFullscreenButton'
  ];
  const ctx = { document: env.doc, navigator: env.navigator, screen: env.screen, console, Promise };
  vm.createContext(ctx);
  vm.runInContext(names.map((n) => functionSource(game, n)).join('\n'), ctx);
  ctx.api = {};
  for (const n of names) ctx.api[n] = ctx[n];
  return ctx;
}

test('fullscreen button toggles state, locks sideways and hides when unsupported', async () => {
  const env = fakeFullscreenEnv();
  const ctx = loadFullscreen(env);
  assert.equal(ctx.fullscreenAvailable(), true);
  ctx.initFullscreenButton();
  assert.equal(env.btn.classList.contains('hidden'), false, 'supported browser shows the button');
  assert.equal(env.body.classList.contains('no-fullscreen'), false);
  assert.equal(typeof env.btn.listeners.click, 'function', 'button click is wired');
  assert.equal(typeof env.docListeners.fullscreenchange, 'function');
  assert.equal(typeof env.docListeners.webkitfullscreenchange, 'function');
  assert.equal(env.btn.getAttribute('aria-pressed'), 'false');

  let prevented = false;
  env.btn.listeners.click({ preventDefault() { prevented = true; } });
  await new Promise((r) => setImmediate(r));
  assert.equal(prevented, true, 'button click prevents default');
  assert.equal(env.calls.request.length, 1, 'requestFullscreen called once');
  assert.equal(env.calls.request[0].navigationUI, 'hide');
  assert.equal(env.doc.fullscreenElement, env.doc.documentElement);
  assert.equal(env.btn.classList.contains('on'), true, 'button shows exit state');
  assert.equal(env.btn.getAttribute('aria-pressed'), 'true');
  assert.equal(env.btn.title, 'Exit fullscreen');
  assert.equal(env.body.classList.contains('is-fullscreen'), true);
  assert.ok(env.calls.lock.length >= 1 && env.calls.lock.every((o) => o === 'landscape'), 'Android fullscreen locks sideways');

  await ctx.toggleFullscreenMode();
  assert.equal(env.calls.exit, 1, 'exitFullscreen called');
  assert.equal(env.doc.fullscreenElement, null);
  assert.equal(env.btn.classList.contains('on'), false);
  assert.equal(env.btn.getAttribute('aria-pressed'), 'false');
  assert.equal(env.btn.title, 'Fullscreen');
  assert.equal(env.body.classList.contains('is-fullscreen'), false);
  assert.ok(env.calls.unlock >= 1, 'orientation lock releases on exit');

  // WebKit-prefixed Android browsers use the prefixed request/exit names.
  const webkit = fakeFullscreenEnv({ webkitOnly: true });
  const wctx = loadFullscreen(webkit);
  wctx.initFullscreenButton();
  await wctx.toggleFullscreenMode();
  assert.equal(webkit.doc.fullscreenElement, webkit.doc.documentElement);
  assert.equal(webkit.btn.classList.contains('on'), true);
  await wctx.toggleFullscreenMode();
  assert.equal(webkit.calls.exit, 1);
  assert.equal(webkit.btn.classList.contains('on'), false);
});

test('fullscreen button hides itself on iPhone Safari and when the API is missing', () => {
  const iphone = fakeFullscreenEnv({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1' });
  const ictx = loadFullscreen(iphone);
  assert.equal(ictx.fullscreenAvailable(), false, 'iPhone Safari cannot truly fullscreen a page');
  ictx.initFullscreenButton();
  assert.equal(iphone.btn.classList.contains('hidden'), true);
  assert.equal(iphone.body.classList.contains('no-fullscreen'), true);
  assert.equal(iphone.btn.listeners.click, undefined, 'no handler on the hidden button');
  const cssBlock = sliceBetween(css, '/* ---------- small fullscreen button', '/* ---------- Saga Plates HUD');
  assert.match(cssBlock, /body\.no-fullscreen \.fullscreen-toggle \{ display: none !important; \}/);

  const old = fakeFullscreenEnv({ noApi: true });
  const octx = loadFullscreen(old);
  assert.equal(octx.fullscreenAvailable(), false);
  octx.initFullscreenButton();
  assert.equal(old.btn.classList.contains('hidden'), true);

  const disabled = fakeFullscreenEnv({ enabled: false });
  const dctx = loadFullscreen(disabled);
  assert.equal(dctx.fullscreenAvailable(), false, 'blocked fullscreen policies hide the button');
  // Missing button element is safe.
  const none = fakeFullscreenEnv();
  none.doc.getElementById = () => null;
  const nctx = loadFullscreen(none);
  assert.doesNotThrow(() => nctx.initFullscreenButton());
});

test('web app manifest opens fullscreen, locks landscape and uses the crest logo icons', () => {
  const manifestPath = path.join(root, 'manifest.webmanifest');
  assert.ok(fs.existsSync(manifestPath), 'manifest.webmanifest exists');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.name, 'IRONBLOOD');
  assert.equal(manifest.short_name, 'IRONBLOOD');
  assert.equal(manifest.display, 'fullscreen');
  assert.deepEqual(manifest.display_override, ['fullscreen', 'standalone']);
  assert.equal(manifest.orientation, 'landscape');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.background_color, '#060404');
  assert.equal(manifest.theme_color, '#060404');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 1, 'manifest lists icons');
  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png');
    assert.match(icon.sizes, /^\d+x\d+$/);
    const file = path.join(root, icon.src);
    assert.ok(fs.existsSync(file), 'icon exists locally: ' + icon.src);
    assert.ok(fs.statSync(file).size > 1000, 'icon is a real image: ' + icon.src);
    assert.ok(icon.src === 'assets/logo-512.png' || icon.src === 'assets/logo-192.png', 'uses the approved crest logo icons');
    assert.equal(icon.src, 'assets/logo-' + icon.sizes.split('x')[0] + '.png', 'icon file matches its declared size');
  }
  const iconSizes = manifest.icons.map((i) => i.sizes);
  assert.ok(iconSizes.includes('512x512'), 'manifest includes 512px crest');
  assert.ok(iconSizes.includes('192x192'), 'manifest includes 192px crest');
  assert.ok(manifest.icons.some((i) => i.purpose === 'any' && i.sizes === '512x512'));
  assert.ok(manifest.icons.some((i) => i.purpose === 'any' && i.sizes === '192x192'));
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '192x192'));
  // Head wiring for install, standalone fullscreen and safe areas.
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1\.0, viewport-fit=cover">/);
  assert.match(html, /<meta name="theme-color" content="#060404">/);
  assert.match(html, /<meta name="mobile-web-app-capable" content="yes">/);
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="IRONBLOOD">/);
  assert.match(html, /<link rel="apple-touch-icon" sizes="192x192" href="assets\/logo-192\.png">/);
  // Safe-area insets keep the stage clear of notches and rounded corners.
  const safe = sliceBetween(css, '/* Safe areas: keep the 16:9 stage', '/* ---------- small fullscreen button');
  for (const side of ['top', 'right', 'bottom', 'left']) {
    assert.ok(safe.includes('env(safe-area-inset-' + side + ', 0px)'), 'safe-area-inset-' + side);
  }
  assert.match(safe, /body \{[^}]*padding: var\(--sat\) var\(--sar\) var\(--sab\) var\(--sal\);/s);
  // Fullscreen button lives outside screens so it keeps working after pause and the run end.
  assert.match(html, /<button class="fullscreen-toggle hidden" id="fullscreenBtn" type="button" aria-label="Toggle fullscreen" title="Fullscreen" aria-pressed="false">/);
  const btnPos = html.indexOf('id="fullscreenBtn"');
  assert.ok(btnPos > html.indexOf('id="settingsBtn"'), 'main-menu fullscreen button sits after settings in the menu header');
  assert.ok(btnPos < html.indexOf('id="pause"'), 'main-menu fullscreen button is inside the menu home header');
  const hudFsPos = html.indexOf('id="hudFullscreenBtn"');
  assert.ok(hudFsPos > html.indexOf('id="saga"') && hudFsPos < html.indexOf('id="settingsOverlay"'), 'HUD fullscreen copy sits outside screens for pause and play');
  assert.ok(html.indexOf('id="settingsOverlay"') > btnPos, 'settings panel is a full-viewport layer below the glass pass');
  const fsCss = sliceBetween(css, '/* ---------- small fullscreen button', '/* ---------- Saga Plates HUD');
  assert.match(fsCss, /#menu:not\(\.hidden\):not\(\.menu-mode-on\) ~ \.fullscreen-toggle \{/);
  assert.match(fsCss, /#menu:not\(\.hidden\)\.menu-mode-on ~ \.fullscreen-toggle \{ display: none; \}/);
  assert.match(fsCss, /\.hud\.show ~ \.fullscreen-toggle \{/);
  const phoneBlock = css.slice(css.indexOf('/* ---------- phone landscape (844x390) and narrow viewports ---------- */', css.lastIndexOf('/* ---------- phone landscape')));
  assert.match(phoneBlock, /#pause:not\(\.hidden\) ~ \.fullscreen-toggle \{\s*top: 8px;\s*right: 108px;/);
  assert.match(phoneBlock, /#end:not\(\.hidden\) ~ \.fullscreen-toggle/);
  assert.match(phoneBlock, /\.hud\.show ~ \.fullscreen-toggle \{ right: 155px; \}/);
  // Menu-mode hides toggles only while the menu itself is visible.
  assert.match(css, /#menu:not\(\.hidden\)\.menu-mode-on ~ \.audio-toggle,\n#menu:not\(\.hidden\)\.menu-mode-on ~ \.blood-toggle,/);
  assert.equal(/#menu\.menu-mode-on ~ \.audio-toggle/.test(css), false);
});

test('phone pause screen shows touch controls instead of keyboard and mouse keys', () => {
  const pause = sliceBetween(html, '<!-- Pause screen -->', '<button class="settings-toggle hud-settings-toggle" id="hudSettingsBtn"');
  assert.match(pause, /<div class="pause-keys desktop-keys">/);
  assert.match(pause, /<div class="pause-keys touch-keys" aria-label="Touch controls">/);
  const desktopKeys = sliceBetween(pause, '<div class="pause-keys desktop-keys">', '<div class="pause-keys touch-keys"');
  for (const key of ['<kbd>W</kbd>', '<kbd>J</kbd>', '<kbd>LMB</kbd>', '<kbd>B</kbd>', '<kbd>RMB</kbd>', '<kbd>SHIFT</kbd>', '<kbd>SPACE</kbd>']) {
    assert.ok(desktopKeys.includes(key), 'desktop key ' + key);
  }
  const touchKeys = sliceBetween(pause, '<div class="pause-keys touch-keys"', '<div class="pause-actions">');
  assert.equal(/<kbd>/.test(touchKeys), false, 'no keyboard keys in the touch control list');
  assert.equal((touchKeys.match(/<div>/g) || []).length, 5, 'five touch control rows');
  for (const text of ['JOYSTICK', 'Drag on the left', 'MOVE', 'Tap', 'STRIKE', 'ATTACK', 'Hold', 'and release', 'CHARGED ATTACK', 'BLOCK', 'DASH']) {
    assert.ok(touchKeys.includes(text), 'touch copy ' + text);
  }
  assert.match(touchKeys, /<span class="ctrl-touch">JOYSTICK<\/span>/);
  assert.match(touchKeys, /<span class="ctrl-touch">STRIKE<\/span>/);
  assert.match(touchKeys, /<span class="ctrl-touch">BLOCK<\/span>/);
  assert.match(touchKeys, /<span class="ctrl-touch">DASH<\/span>/);
  const pauseCss = sliceBetween(css, '/* ---------- phone pause menu', '/* ---------- pixel rotate screen');
  assert.match(pauseCss, /#pause \.pause-keys\.touch-keys \{ display: none; \}/);
  assert.match(pauseCss, /body\.touch #pause \.pause-keys\.desktop-keys \{ display: none; \}/);
  assert.match(pauseCss, /body\.touch #pause \.pause-keys\.touch-keys \{\s*display: grid;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(pauseCss, /body\.touch #pause \.pause-keys\.touch-keys > div \{[^}]*min-height: 40px;/s);
  assert.match(pauseCss, /body\.touch #pause \.press-hint \{ display: none; \}/);
  assert.match(pauseCss, /#pause \.pause-card \{ overflow-x: hidden; \}/);
  const phoneCss = css.slice(css.lastIndexOf('/* ---------- phone landscape'));
  assert.match(phoneCss, /#pause \.pause-card \{ width: 88%; max-height: 96%; padding: 10px 16px; overflow-y: auto; overflow-x: hidden; \}/);
  assert.match(phoneCss, /body\.touch #pause \.pause-keys\.touch-keys > div \{ font-size: 12px; min-height: 40px; \}/);
  assert.match(css, /#controlsIntro \.btn, #pause \.btn \{ font-size: 16px; min-height: 40px;/);
  assert.match(css, /#menu \.btn, #multiplayer \.btn, #joinPick \.btn, #lobby \.btn, #leaderboard \.btn, #controlsIntro \.btn, #pause \.btn \{[^}]*min-height: 40px;/);
});

test('rotate screen uses the pixel menu colours, fonts and square panel', () => {
  const block = sliceBetween(css, '/* ---------- pixel rotate screen', '/* ---------- phone landscape');
  assert.match(block, /\.rotate-hint \{\s*background: #060404;/);
  assert.match(block, /\.rotate-inner \{[^}]*background: #130c0c;[^}]*border: 3px solid #46372d;[^}]*border-radius: 0;[^}]*box-shadow: 8px 8px 0 #000;[^}]*color: #efe2c6;/s);
  assert.match(block, /\.rotate-kicker \{[^}]*font-family: "VT323", "Courier New", monospace;[^}]*color: #d9c49b;/s);
  assert.match(block, /\.rotate-title \{[^}]*font-family: "VT323", "Courier New", monospace;[^}]*font-weight: 700;[^}]*letter-spacing: \.12em;[^}]*color: #efe2c6;/s);
  assert.match(block, /\.rotate-sub \{[^}]*font-family: "VT323", "Courier New", monospace;[^}]*letter-spacing: \.08em;[^}]*color: #efe2c6;/s);
  assert.match(block, /\.rotate-sigil \{[^}]*border: 3px solid #efe2c6;[^}]*border-radius: 0;/s);
  const hintHtml = sliceBetween(html, '<div class="rotate-hint" aria-hidden="true">', '</div>\n  </main>');
  assert.ok(hintHtml.includes('rotate-kicker'), 'kicker line present');
  assert.ok(hintHtml.includes('TURN YOUR PHONE SIDEWAYS'), 'current heading copy kept');
  assert.ok(hintHtml.includes('The raid needs a wider shield wall.'), 'current caption copy kept');
  assert.ok(hintHtml.includes('ᛉ'), 'rune glyph still in markup');
  assert.match(css, /@media \(orientation: portrait\) and \(pointer: coarse\) \{\s*body\.touch \.rotate-hint \{ display: flex; \}\s*\}/);
  assert.match(css, /\.rotate-hint \{\s*display: none;/);
});

test('Saga Plates HUD groups one left plate, boss centre and one score plate with menu-look bars', () => {
  const hud = sliceBetween(html, '<div class="hud" id="hud"', '<!-- Touch controls -->');
  const left = sliceBetween(hud, '<div class="hud-left">', '<div class="hud-center">');
  assert.equal((left.match(/class="hud-plate/g) || []).length, 1, 'one left plate');
  for (const id of ['hudPlayerName', 'hpText', 'hpFill', 'stamFill', 'hudSub', 'combatState']) {
    assert.ok(left.includes('id="' + id + '"'), 'left plate keeps #' + id);
  }
  const plateEnd = left.indexOf('</div>\n        <div class="party');
  assert.ok(left.indexOf('id="hpFill"') < plateEnd && left.indexOf('id="combatState"') < plateEnd, 'name, HP, bars, class and state are inside the plate');
  assert.ok(left.indexOf('id="partyList"') > plateEnd, 'party list sits right under the plate');
  assert.ok(left.indexOf('id="boons"') > left.indexOf('id="partyList"'), 'boon slots sit under the plate and party list');

  const centre = sliceBetween(hud, '<div class="hud-center">', '<div class="hud-right">');
  for (const part of ['class="boss-trial" id="bossTrial"', 'class="boss-name" id="bossName"', 'class="bar boss"', 'class="phase-tick"', 'class="boss-title" id="bossTitle"', 'class="boon-hint hidden" id="boonHint"']) {
    assert.ok(centre.includes(part), 'boss centre keeps ' + part);
  }
  const right = hud.slice(hud.indexOf('<div class="hud-right">'));
  assert.ok(right.length > 0, 'hud right exists');
  assert.equal((right.match(/class="hud-plate/g) || []).length, 1, 'one score plate');
  for (const part of ['class="score-label"', 'id="scoreNum"', 'class="best-row"', 'id="bestNum"', 'id="hudCycle"', 'id="hudDiff"', 'id="pauseBtn"', 'id="combo"', 'id="comboCount"', 'id="comboMult"']) {
    assert.ok(right.includes(part), 'score plate keeps ' + part);
  }
  assert.ok(right.indexOf('id="pauseBtn"') < right.indexOf('</div>\n        </div>\n      </div>'), 'pause button is inside the score plate');
  assert.ok(right.indexOf('id="combo"') > right.indexOf('id="hudDiff"'), 'combo line sits in the score plate');

  const block = sliceBetween(css, '/* ---------- Saga Plates HUD', '/* ---------- phone pause menu');
  assert.match(block, /\.hud \{\s*font-family: "VT323", "Courier New", monospace;\s*color: #efe2c6;/);
  assert.match(block, /\.hud-plate \{[^}]*padding: [^;]+;[^}]*background: #130c0c;[^}]*border: 3px solid #46372d;[^}]*border-radius: 0;[^}]*box-shadow: 6px 6px 0 #000;[^}]*clip-path: none;/s);
  assert.match(block, /\.bar \{[^}]*background: #060404;[^}]*border: 2px solid #b5382c;[^}]*border-radius: 0;[^}]*box-shadow: 2px 2px 0 #000;[^}]*overflow: hidden;[^}]*transform: none;/s);
  assert.match(block, /\.bar i \{[^}]*background: #8f1418;/s);
  assert.match(block, /\.bar\.boss \{ height: [^;]+; margin-top: [^;]+; border-color: #b5382c; \}/);
  assert.match(block, /\.bar\.hp\.low i \{ animation: lowPulse /);
  assert.match(block, /\.bar\.stam\.low i \{ background: #8f1418; animation: lowPulse /);
  assert.match(block, /\.hud-pause \{[^}]*flex: 0 0 44px;[^}]*width: 44px;[^}]*height: 44px;/s);
  assert.match(block, /\.hud-state \{[^}]*color: #d9c49b;/s);
  assert.match(block, /\.boss-trial \{[^}]*color: #d9c49b;/s);
  assert.match(block, /\.boss-name\.rage \{ color: #d9c49b; \}/);
  assert.match(block, /\.boss-title \{[^}]*color: #d9c49b;/s);
  assert.match(block, /\.score-label \{[^}]*color: #d9c49b;/s);
  assert.match(block, /\.score-num \{[^}]*color: #efe2c6;/s);
  assert.match(block, /\.best-row \{[^}]*color: #d9c49b;/s);
  assert.match(block, /\.boon-slot \{[^}]*flex: 0 0 auto;[^}]*width: 48px;[^}]*height: 48px;[^}]*background: #130c0c;[^}]*border: 3px solid #46372d;[^}]*border-radius: 0;[^}]*box-shadow: 3px 3px 0 #000;/s);
  assert.match(block, /\.boon-slot \.boon-count \{[^}]*font-family: "VT323", "Courier New", monospace;/s);
  assert.match(block, /\.party-row \{[^}]*background: #130c0c;[^}]*border: 2px solid #46372d;/s);
  assert.match(block, /\.boons \{[^}]*flex-direction: row;[^}]*flex-wrap: wrap;/s);
  // Phone scaling and clearance from joystick / STRIKE / DASH / BLOCK.
  const phoneCss = css.slice(css.lastIndexOf('/* ---------- phone landscape'));
  assert.match(phoneCss, /\.hud-left \{ left: calc\(var\(--s\) \* 2\.6\); width: 30%; \}/);
  assert.match(phoneCss, /\.hud-center \{ width: 32%; \}/);
  assert.match(phoneCss, /\.hud-right \{ right: calc\(var\(--s\) \* 2\.6\); width: 23%; \}/);
  assert.match(phoneCss, /\.hud-plate \{ padding: 5px 8px 6px; box-shadow: 4px 4px 0 #000; \}/);
  assert.match(phoneCss, /\.boons \{ gap: 4px; max-height: 80px; margin-top: 4px; \}/);
  assert.match(phoneCss, /\.boon-slot \{ width: 36px; height: 36px; border-width: 2px; box-shadow: 2px 2px 0 #000; \}/);
  assert.match(phoneCss, /\.hud\.show ~ \.audio-toggle, \.hud\.show ~ \.blood-toggle, \.hud\.show ~ \.fullscreen-toggle \{\s*top: 188px;/);
  assert.equal((phoneCss.match(/\.hud\.show ~ \.audio-toggle \{ right: 63px; \}/g) || []).length, 1);
  assert.equal((phoneCss.match(/\.hud\.show ~ \.blood-toggle \{ right: 109px; \}/g) || []).length, 1);
  assert.equal((phoneCss.match(/\.hud\.show ~ \.fullscreen-toggle \{ right: 155px; \}/g) || []).length, 1);
});

test('boon slots render square icons with stack count, upgraded, synergy and tooltip', () => {
  const ctx = {
    UPGRADE_BY_ID: { whetstone: { id: 'whetstone', color: '#ffb066' } },
    boonName: () => 'WHETSTONE',
    boonDesc: () => '+25% damage',
    synergyNamesForBoon: (list) => (list.length > 1 ? ['FURY'] : []),
    boonUpgradeDef: (id) => (id === 'whetstone' ? { id: 'whetstone' } : null),
    boonUpgradeEffectText: () => '+40% damage',
    boonTipText: (nm, n, eff, up, syn) => nm + ' ×' + n + ': ' + eff + (up ? ' · UPGRADED' : '') + (syn.length ? ' · SYNERGY: ' + syn.join(', ') : ''),
    boonIconHtml: (u, w) => '<img class="boon-img" src="assets/icons/boons/whetstone.png" alt="" width="32" height="32">',
    escapeHtml: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
  };
  vm.createContext(ctx);
  vm.runInContext(functionSource(game, 'boonSlotHtml'), ctx);
  const slot = ctx.boonSlotHtml('whetstone', 3, ['whetstone', 'whetstone', 'whetstone'], ['whetstone'], { id: 'sword' });
  assert.match(slot, /^<span class="boon-slot synergy-active boon-upgraded" style="--u-col:#ffb066" title="WHETSTONE ×3: \+40% damage · UPGRADED · SYNERGY: FURY" aria-label="WHETSTONE ×3: \+40% damage · UPGRADED · SYNERGY: FURY">/);
  assert.ok(slot.includes('<b class="boon-ico"><img class="boon-img"'), 'framed icon inside the slot');
  assert.ok(slot.includes('<i class="boon-count">×3</i>'), 'stack count is shown');
  assert.equal(ctx.boonSlotHtml('unknown', 1, [], [], {}), '', 'unknown boons render nothing');
  const plain = ctx.boonSlotHtml('whetstone', 1, ['whetstone'], [], { id: 'sword' });
  assert.equal(plain.includes('boon-upgraded'), false);
  assert.equal(plain.includes('synergy-active'), false);
  assert.ok(plain.includes('<i class="boon-count">×1</i>'));
  assert.match(game, /boonsEl\.innerHTML = ids\.map\(id => boonSlotHtml\(id, counts\[id\], list, upgraded, weapon\)\)\.join\(''\);/);
});
