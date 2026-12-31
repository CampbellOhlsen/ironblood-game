'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const tail = css.slice(css.indexOf('MOCKUP PASS — VALHALLA WAITS'));

function rule(sel) {
  const m = tail.match(new RegExp('(?:^|\\n)' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}'));
  return m ? m[1] : '';
}

test('end card uses the exact new-UI card CSS from the spec', () => {
  const r = rule('#end .end-card');
  assert.match(r, /width:min\(80%,calc\(var\(--s\)\*64\)\)/);
  assert.match(r, /background:#130c0c/);
  assert.match(r, /border:3px solid #46372d/);
  assert.match(r, /border-radius:0/);
  assert.match(r, /box-shadow:8px 8px 0 #000/);
  assert.match(r, /clip-path:none/);
  assert.match(r, /animation:none/);
  assert.match(r, /padding:0/);
  assert.match(r, /overflow:hidden/);
  assert.match(r, /max-height:94%/);
  assert.match(rule('#end .end-card::before'), /display:none/);
  // Title stays bone on every end screen.
  const t = rule('#end .end-title');
  assert.match(t, /-webkit-text-fill-color:#efe2c6/);
  assert.match(t, /color:#efe2c6/);
  assert.match(t, /background:none/);
  assert.match(t, /filter:none/);
  assert.match(t, /transform:none/);
  assert.match(t, /text-shadow:2px 2px 0 #000/);
  assert.match(rule('#end .end-title.defeat'), /filter:none/);
});

test('NEW HIGHEST SAGA chip is a flat gold tag with the pulse off', () => {
  const r = rule('#end .new-best');
  assert.match(r, /background:#d9c49b/);
  assert.match(r, /color:#130c0c/);
  assert.match(r, /font-weight:700/);
  assert.match(r, /letter-spacing:\.2em/);
  assert.match(r, /transform:none/);
  assert.match(r, /border-radius:0/);
  assert.match(r, /box-shadow:3px 3px 0 #000/);
  assert.match(r, /animation:none/);
  assert.ok(html.includes('id="newBest">NEW HIGHEST SAGA</div>'));
});

test('end screen stat tiles, score, board rows and buttons match the spec block', () => {
  assert.match(rule('#end .end-kicker'), /color:#d9c49b;font-weight:700;letter-spacing:\.24em/);
  assert.match(rule('#end .end-next'), /box-shadow:inset 4px 0 0 #d9c49b,3px 3px 0 #000/);
  assert.match(rule('#end .end-score-num'), /color:#efe2c6;text-shadow:3px 3px 0 #000/);
  assert.match(rule('#end .stats'), /background:none;border:0/);
  assert.match(rule('#end .stats div'), /background:#0a0606;border:2px solid #46372d;border-radius:0;box-shadow:3px 3px 0 #000/);
  assert.match(rule('#end .end-board'), /background:#0a0606;border:2px solid #46372d;border-radius:0;box-shadow:none/);
  assert.match(rule('#end .board-row'), /color:#efe2c6;font-family:"VT323",monospace/);
  assert.match(rule('#end .board-row.players'), /background:#1c1212;box-shadow:inset 3px 0 0 #d9c49b/);
  assert.match(rule('#end #againBtn'), /background:#8f1418;border:3px solid #b5382c;color:#fff3da;box-shadow:5px 5px 0 #000/);
  assert.match(rule('#end #endMenuBtn'), /background:#0a0606;border:2px solid #46372d;color:#d9c49b;box-shadow:4px 4px 0 #000/);
  assert.match(rule('#end #endMenuBtn:hover'), /background:#130c0c;border-color:#d9c49b;color:#efe2c6/);
});

test('leave-party ghost button follows the QUIT TO MAIN MENU style', () => {
  assert.match(html, /id="leaveEndBtn"[^>]*class="btn-ghost hidden"|class="btn-ghost hidden"[^>]*id="leaveEndBtn"/);
  const r = rule('#end .end-actions .btn-ghost');
  assert.match(r, /background:#0a0606/);
  assert.match(r, /border:2px solid #46372d/);
  assert.match(r, /border-radius:0/);
  assert.match(r, /box-shadow:4px 4px 0 #000/);
  assert.match(r, /color:#d9c49b/);
  assert.match(r, /font-family:"VT323",monospace/);
  assert.match(r, /font-weight:700/);
  assert.match(tail, /#end \.end-actions \.btn-ghost:hover,#end \.end-actions \.btn-ghost:focus-visible\{background:#130c0c;border-color:#d9c49b;color:#efe2c6\}/);
  // The old base ghost rule is kept for other screens.
  assert.match(css, /\.end-actions \.btn-ghost \{[^}]*min-height: 38px;[^}]*border: 1px solid/);
});

test('responsive pass gives 2x2 stat tiles and a smaller title on phone and short screens', () => {
  const iShort = tail.indexOf('@media (max-height: 470px)');
  const iPhone = tail.indexOf('@media (max-width: 980px), (max-height: 470px)');
  assert.ok(iShort > 0 && iPhone > iShort, 'responsive blocks exist after the spec block');
  const shortBlock = tail.slice(iShort, iPhone);
  const phoneBlock = tail.slice(iPhone);
  assert.match(shortBlock, /#end \.stats \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(shortBlock, /#end \.end-title \{[^}]*font-size: clamp\(24px/);
  assert.match(shortBlock, /#end \.end-actions \{ padding:/);
  assert.match(phoneBlock, /#end \.end-title \{[^}]*font-size: clamp\(24px/);
  assert.match(phoneBlock, /#end \.stats \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(phoneBlock, /#end \.end-card \{ width: 94%; \}/);
  // New rules come after the old responsive rules so they win at equal specificity.
  assert.ok(css.lastIndexOf('#end .end-card { width: 94%; }') > css.indexOf('/* Run end */'));
});
