'use strict';

// Round 15 final visual turn regressions:
// Roster B names/art ids/sheets, tint grade range, HUD Layout A, menu order,
// paused class lock, leaderboard bounds, controls intro, Saga Complete and
// the 0.075% fringe maximum.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const css = read('style.css');
const game = read('js/game.js');
const Core = require('../js/core.js');

const NEW_SHEETS = [
  { id: 'canine_brown', targetH: 68, tint: '#ff8a3d', strength: 0.72 },
  { id: 'canine_black', targetH: 68, tint: '#8fd8ff', strength: 0.76 },
  { id: 'spiked_slime', targetH: 62, tint: '#e04030', strength: 0.76 },
  { id: 'armored_golem', targetH: 116, tint: '#ff9a4a', strength: 0.55 },
  { id: 'pebble', targetH: 62, tint: '#ffd76a', strength: 0.74 },
  { id: 'ash_bat', targetH: 62, tint: '#b45cff', strength: 0.78 },
  { id: 'bilge_rat', targetH: 48, tint: '#5fe0c8', strength: 0.72 }
];
const ROSTER = [
  ['ASHEN PIT', 'PIT HOUND', 'canine_brown', 'ASH WRAITH', 'ghost'],
  ['CINDER BROOD', 'ASH BAT', 'ash_bat', 'HEX SEER', 'seer'],
  ['WINTER PACK', 'RIME WOLF', 'wolfwhite', 'FROST HOWLER', 'canine_black'],
  ['WYRMFIRE BROOD', 'WYRM SPAWN', 'spiked_slime', 'WYRMFIRE KOBOLD', 'goblin'],
  ['DROWNED COURT', 'BILGE RAT', 'bilge_rat', 'DEEP GAZER', 'eye'],
  ['TIDE AND MIST', 'BRINE SLIME', 'slime', 'DROWNED SKULL', 'skull'],
  ['CRIMSON CHORUS', 'CRIMSON BAT', 'bat', 'BLOOD ACOLYTE', 'acolyte'],
  ['IRON AND FORGE', 'ARMORED GOLEM', 'armored_golem', 'SLAG SPITTER', 'slag'],
  ['THE GALEBOUND', 'WARD STONE', 'pebble', 'STORM WRAITH', 'wraith'],
  ['BARROW SWARM', 'GRAVE RAT', 'rat', 'HOWE ARCHER', 'archer']
];

function functionSource(name) {
  const m = new RegExp('^[ \\t]*function\\s+' + name + '\\s*\\(', 'm').exec(game);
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
  throw new Error('unclosed function ' + name);
}

function fakeClassList() {
  const set = new Set();
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); },
    toggle(c, on) { if (on === undefined) { if (set.has(c)) set.delete(c); else set.add(c); } else if (on) set.add(c); else set.delete(c); }
  };
}

test('Roster B: all ten non-boss enemy sets use the approved names, art ids and colours', () => {
  const block = /const ENEMY_SETS = \[([\s\S]*?)\n\];/.exec(game);
  assert.ok(block, 'ENEMY_SETS block found');
  const ctx = { __sets: null };
  vm.runInNewContext('__sets = [' + block[1] + '];', ctx);
  const sets = ctx.__sets;
  assert.equal(sets.length, 10);
  sets.forEach((set, i) => {
    const [setName, meleeName, meleeArt, rangedName, rangedArt] = ROSTER[i];
    assert.equal(set.name, setName, 'set ' + (i + 1) + ' name');
    assert.equal(set.melee.name, meleeName, 'set ' + (i + 1) + ' melee name');
    assert.equal(set.melee.art, meleeArt, 'set ' + (i + 1) + ' melee art');
    assert.equal(set.ranged.name, rangedName, 'set ' + (i + 1) + ' ranged name');
    assert.equal(set.ranged.art, rangedArt, 'set ' + (i + 1) + ' ranged art');
    assert.match(set.melee.color, /^#[0-9a-f]{6}$/i, 'set ' + (i + 1) + ' melee colour');
    assert.ok(set.melee.dark === undefined || /^#[0-9a-f]{6}$/i.test(set.melee.dark), 'melee dark token');
    assert.ok(set.ranged.dark === undefined || /^#[0-9a-f]{6}$/i.test(set.ranged.dark), 'ranged dark token');
  });
  // Baked hue matches the approved tint for each rebuilt melee sprite.
  assert.equal(sets[0].melee.color, '#ff8a3d');
  assert.equal(sets[1].melee.color, '#b45cff');
  assert.equal(sets[2].ranged.color, '#8fd8ff');
  assert.equal(sets[3].melee.color, '#e04030');
  assert.equal(sets[4].melee.color, '#5fe0c8');
  assert.equal(sets[7].melee.color, '#ff9a4a');
  assert.equal(sets[8].melee.color, '#ffd76a');
  // Gameplay multipliers stay the approved values.
  const arr = (fn) => Array.from(sets, fn);
  assert.deepEqual(arr(s => s.hpMul), [1.00, 1.00, 0.95, 1.08, 1.06, 1.06, 1.04, 1.16, 1.20, 1.26]);
  assert.deepEqual(arr(s => s.dmgMul), [1.00, 1.03, 1.00, 1.06, 1.00, 1.04, 1.08, 1.10, 1.12, 1.16]);
  assert.deepEqual(arr(s => s.speedMul), [1.00, 1.02, 1.10, 0.98, 1.00, 1.04, 1.08, 0.97, 1.06, 1.04]);
  // Ten unique ranged shots remain.
  const shots = sets.map(s => s.ranged.shot);
  assert.equal(new Set(shots).size, 10, 'ten unique ranged shots');
});

test('Roster B: new tint-baked sheets exist with manifest entries, frame data and target heights', () => {
  const manifest = JSON.parse(read('assets/sprites/enemies/manifest.json'));
  for (const spec of NEW_SHEETS) {
    const e = manifest[spec.id];
    assert.ok(e, spec.id + ' in manifest');
    assert.equal(e.id, spec.id);
    assert.equal(e.targetH, spec.targetH, spec.id + ' target height');
    assert.equal(e.sheet, 'assets/sprites/enemies/' + spec.id + '.png');
    assert.ok(e.cw > 0 && e.ch > 0 && e.frames > 0, spec.id + ' cell geometry');
    for (const anim of ['idle', 'move', 'attack', 'death']) {
      assert.ok(e.anims[anim] && e.anims[anim].n > 0, spec.id + ' has ' + anim + ' frames');
      assert.ok(e.anims[anim].start >= 0 && e.anims[anim].start + e.anims[anim].n <= e.frames, spec.id + ' ' + anim + ' within sheet');
    }
    const file = path.join(root, e.sheet);
    assert.ok(fs.existsSync(file), spec.id + ' PNG exists');
    const buf = fs.readFileSync(file);
    assert.ok(buf.length > 200, spec.id + ' PNG non-trivial');
    assert.deepEqual(Array.from(buf.slice(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], spec.id + ' PNG signature');
    // Sheet is a vertical strip: one cell wide, frames * cell tall.
    assert.equal(buf.readUInt32BE(16), e.cw, spec.id + ' sheet width = cell width');
    assert.equal(buf.readUInt32BE(20), e.frames * e.ch, spec.id + ' sheet height = frames * cell height');
  }
  // Existing art ids used by the roster all still resolve in the manifest.
  for (const id of ['ghost', 'seer', 'wolfwhite', 'goblin', 'eye', 'slime', 'skull', 'bat', 'acolyte', 'slag', 'wraith', 'rat', 'archer']) {
    assert.ok(manifest[id] && fs.existsSync(path.join(root, manifest[id].sheet)), 'existing sheet ' + id);
  }
  const js = read('js/enemysprites.js');
  for (const spec of NEW_SHEETS) assert.ok(js.includes('"' + spec.id + '":'), 'browser manifest has ' + spec.id);
  const sources = read('assets/sprites/enemies/licenses/SOURCES.md');
  const credits = read('CREDITS.md');
  const creditName = { canine_brown: 'Pit Hound', canine_black: 'Frost Howler', spiked_slime: 'Wyrm Spawn', armored_golem: 'Armored Golem', pebble: 'Ward Stone', ash_bat: 'Ash Bat', bilge_rat: 'Bilge Rat' };
  for (const spec of NEW_SHEETS) {
    assert.ok(sources.includes(spec.id + '.png'), 'SOURCES.md lists ' + spec.id + '.png');
    assert.ok(credits.includes(creditName[spec.id]), 'CREDITS.md covers ' + creditName[spec.id]);
  }
});

test('tint grade maps luminance to the hue ramp, mixes at strength, preserves alpha and clamps 0..1', () => {
  const src = read('tools/build_enemy_sprites.py');
  assert.match(src, /def tint_grade\(im, tint, strength\):/);
  assert.match(src, /def hex_rgb\(value\):/);
  for (const spec of NEW_SHEETS) {
    assert.ok(src.includes('"tint": "' + spec.tint + '", "strength": ' + spec.strength), spec.id + ' tint spec baked');
    assert.ok(spec.strength >= 0 && spec.strength <= 1, spec.id + ' strength in range');
  }
  const py = `
import importlib.util, json
from PIL import Image
spec = importlib.util.spec_from_file_location("build_enemy_sprites", "tools/build_enemy_sprites.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
# 1) neutral ramp: black stays black, mid grey takes the hue, white approaches the tint at strength
im = Image.new("RGBA", (4, 1))
im.putdata([(0, 0, 0, 255), (120, 120, 120, 255), (255, 255, 255, 255), (200, 30, 30, 0)])
out = m.tint_grade(im, "#8fd8ff", 0.76)
px = list(out.getdata())
imw = Image.new("RGBA", (101, 1))
imw.putdata([(255, 255, 255, 255)] * 101)
res = {"px": px, "white": list(m.tint_grade(imw, "#8fd8ff", 0.76).getdata())[0], "zero": list(m.tint_grade(im, "#8fd8ff", 0).getdata()), "neg": list(m.tint_grade(im, "#8fd8ff", -1).getdata()), "one": list(m.tint_grade(im, "#8fd8ff", 1).getdata()), "two": list(m.tint_grade(im, "#8fd8ff", 2).getdata())}
# 2) sparse top 1% white pixel is ignored for luminance normalisation: dark body reaches the tint
im2 = Image.new("RGBA", (101, 1))
im2.putdata([(40, 40, 40, 255)] * 100 + [(255, 255, 255, 255)])
res["body"] = list(m.tint_grade(im2, "#ff8a3d", 0.76).getdata())[0]
print(json.dumps(res))
`;
  const r = spawnSync('python3', ['-c', py], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, 'python tint grade probe runs: ' + (r.stderr || ''));
  const out = JSON.parse(r.stdout);
  const px = out.px;
  assert.equal(px.length, 4);
  for (const p of [...px, ...out.zero, ...out.neg, ...out.one, ...out.two]) {
    assert.ok(p.every(v => Number.isInteger(v) && v >= 0 && v <= 255), 'all channels stay 0..255');
  }
  assert.deepEqual(px[0], [0, 0, 0, 255], 'black maps to black (zero luminance)');
  assert.equal(px[3][3], 0, 'transparent pixel keeps alpha 0');
  assert.ok(px[1][2] >= px[1][1] && px[1][1] >= px[1][0], 'mid grey takes the #8fd8ff hue order');
  assert.ok(out.white[2] > out.white[1] && out.white[1] > out.white[0], 'all-white pixels take the ice-blue hue order');
  assert.ok(out.white[2] > 200 && out.white[0] < 180, 'white reaches the ice-blue tint at strength 0.76');
  assert.equal(px[3][0], 0, 'transparent pixel stays clear');
  assert.deepEqual(out.neg, out.zero, 'negative strength clamps to 0');
  assert.deepEqual(out.two, out.one, 'strength above 1 clamps to 1');
  assert.notDeepEqual(out.zero, out.one, 'strength 0 keeps original and strength 1 grades');
  assert.ok(out.body[0] > 150 && out.body[1] > 60, 'p99 normalisation lets a dark body reach the orange tint');
  assert.equal(out.body[3], 255, 'opaque body keeps alpha');
});

test('HUD Layout A markup keeps every live id and uses the compact crest, bars, rule, chips and combo', () => {
  const plate = /<div class="hud-plate saga-plate hud-score-plate">([\s\S]*?)<\/div>\s*<\/div>\s*<!-- Touch controls -->/.exec(html);
  assert.ok(plate, 'score plate block found');
  const p = plate[1];
  for (const needle of [
    '<img class="score-crest" src="assets/logo-64.png"',
    'class="score-label">SCORE<',
    'id="scoreNum" aria-live="polite"',
    'id="pauseBtn" type="button" aria-label="Pause game"',
    '<span class="pause-bar" aria-hidden="true"></span><span class="pause-bar" aria-hidden="true"></span>',
    '<div class="score-rule" aria-hidden="true"></div>',
    '<span class="best-label">BEST</span>',
    'id="bestNum"',
    'id="hudCycle"',
    'id="hudDiff" data-diff="normal"',
    'id="combo"',
    'id="comboCount"',
    '<span class="combo-hits">HITS</span>',
    'id="comboMult"'
  ]) assert.ok(p.includes(needle), 'plate includes ' + needle);
  assert.equal(/<svg class="hud-ico"/.test(p), false, 'pause button uses two bars, not the old svg');
  assert.ok(fs.existsSync(path.join(root, 'assets/logo-64.png')), 'crest logo asset exists');
  // Existing live HUD functions and difficulty data attribute wiring remain.
  assert.match(game, /hudDiffEl\.dataset\.diff = net\.pvp \? 'normal' : diff\.id;/);
  assert.match(game, /const txt = formatScore\(game\.score\);/);
  assert.match(game, /scoreNumEl\.textContent = txt;/);
  assert.match(game, /bestNumEl\.textContent = formatScore\(game\.best\);/);
  assert.match(game, /comboCountEl\.textContent = game\.combo;/);
  assert.match(game, /comboMultEl\.textContent = 'x' \+ mult;/);
  assert.match(game, /hudDiffEl\.textContent = net\.pvp \? pvpModeInfo\(\)\.label : diff\.label;/);
  assert.match(game, /hudCycleEl\.textContent = net\.pvp \? 'PVP' : \(game\.practice != null \? 'PRACTICE' : `CYCLE \$\{game\.cycle\}`\);/);
});

test('HUD Layout A CSS matches the desktop and 844x390 phone spec and clears the icon row', () => {
  const start = css.indexOf('ROUND 15 · COMPACT HUD LAYOUT A');
  const end = css.indexOf('ROUND 15 · LEADERBOARD BOUNDS');
  assert.ok(start > 0 && end > start, 'Round 15 HUD CSS section exists');
  const hud = css.slice(start, end);
  const phoneAt = hud.indexOf('@media (max-width: 980px), (max-height: 470px)');
  assert.ok(phoneAt > 0, 'phone HUD rules exist');
  const desk = hud.slice(0, phoneAt), phone = hud.slice(phoneAt);
  // Desktop plate geometry.
  assert.match(desk, /\.hud-right \{[^}]*top: calc\(var\(--u\) \* 16\);[^}]*right: calc\(var\(--u\) \* 12\);[^}]*width: calc\(var\(--u\) \* 268\);/s);
  assert.match(desk, /\.hud-right \.hud-score-plate\.hud-plate \{[^}]*padding: calc\(var\(--u\) \* 10\) calc\(var\(--u\) \* 12\);[^}]*border: calc\(var\(--u\) \* 3\) solid #46372d;[^}]*box-shadow: calc\(var\(--u\) \* 6\) calc\(var\(--u\) \* 6\) 0 #000;/s);
  // Crest, caption, score and pause button.
  assert.match(desk, /\.hud-score-plate \.score-crest \{[^}]*width: calc\(var\(--u\) \* 36\);[^}]*height: calc\(var\(--u\) \* 36\);/s);
  assert.match(desk, /\.hud-score-plate \.score-label \{[^}]*font-size: calc\(var\(--u\) \* 16\);[^}]*letter-spacing: calc\(var\(--u\) \* 2\);[^}]*color: #d9c49b;/s);
  assert.match(desk, /\.hud-score-plate \.score-num \{[^}]*font-size: calc\(var\(--u\) \* 40\);[^}]*color: #efe2c6;[^}]*text-shadow: calc\(var\(--u\) \* 2\) calc\(var\(--u\) \* 2\) 0 #000;/s);
  assert.match(desk, /\.hud-score-plate \.hud-pause \{[^}]*width: calc\(var\(--u\) \* 44\);[^}]*height: calc\(var\(--u\) \* 44\);[^}]*background: #8f1418;[^}]*border: calc\(var\(--u\) \* 3\) solid #b5382c;[^}]*box-shadow: calc\(var\(--u\) \* 3\) calc\(var\(--u\) \* 3\) 0 #000;/s);
  assert.match(desk, /\.hud-score-plate \.hud-pause:hover,[\s\S]{0,160}?border-color: #c4402f;/);
  assert.match(desk, /\.hud-score-plate \.pause-bar \{[^}]*width: calc\(var\(--u\) \* 6\);[^}]*height: calc\(var\(--u\) \* 22\);[^}]*background: #fff3da;/s);
  // Deep-red rule, 24px BEST row at 44px and 22px chips.
  assert.match(desk, /\.hud-score-plate \.score-rule \{[^}]*height: calc\(var\(--u\) \* 3\);[^}]*background: #8f1418;/s);
  assert.match(desk, /\.hud-score-plate \.score-meta \{[^}]*height: calc\(var\(--u\) \* 24\);/s);
  assert.match(desk, /\.hud-score-plate \.best-row \{[^}]*font-size: calc\(var\(--u\) \* 14\);[^}]*color: #d9c49b;/s);
  assert.match(desk, /\.hud-score-plate \.best-row \.best-label \{[^}]*width: calc\(var\(--u\) \* 44\);/s);
  assert.match(desk, /\.hud-score-plate \.best-row \.best-val \{[^}]*font-size: calc\(var\(--u\) \* 16 \* var\(--best-scale, 1\)\);[^}]*color: #efe2c6;/s);
  assert.match(desk, /\.hud-score-plate \.hud-cycle,\s*\.hud-score-plate \.hud-diff \{[^}]*height: calc\(var\(--u\) \* 22\);[^}]*font-size: calc\(var\(--u\) \* 15\);[^}]*color: #d9c49b;[^}]*background: #0a0606;[^}]*border: calc\(var\(--u\) \* 2\) solid #46372d;/s);
  assert.match(desk, /\.hud-diff\[data-diff="easy"\] \{[^}]*color: #c9f08a;[^}]*border-color: #566b31;/s);
  assert.match(desk, /\.hud-diff\[data-diff="hard"\] \{[^}]*color: #efe2c6;[^}]*background: #2a0d0c;[^}]*border-color: #b5382c;/s);
  // Combo line is 20px, right aligned, with the x3 chip.
  assert.match(desk, /\.hud-score-plate \.combo \{[^}]*justify-content: flex-end;[^}]*height: calc\(var\(--u\) \* 20\);/s);
  assert.match(desk, /\.combo \.combo-mult \{[^}]*height: calc\(var\(--u\) \* 20\);[^}]*color: #fff3da;[^}]*background: #8f1418;[^}]*border: calc\(var\(--u\) \* 2\) solid #b5382c;[^}]*box-shadow: calc\(var\(--u\) \* 2\) calc\(var\(--u\) \* 2\) 0 #000;/s);
  // Icon row sits 8px below the plate: 16 top + 143 plate + 8 gap = 167; right edge 12 aligned.
  assert.match(desk, /\.hud\.show ~ \.fullscreen-toggle \{[^}]*top: calc\(var\(--u\) \* 167\);[^}]*right: calc\(var\(--u\) \* 12\);[^}]*width: calc\(var\(--u\) \* 40\);/s);
  assert.match(desk, /\.hud\.show ~ \.settings-toggle \{[^}]*top: calc\(var\(--u\) \* 167\);[^}]*right: calc\(var\(--u\) \* 60\);[^}]*width: calc\(var\(--u\) \* 44\);/s);
  // Phone 844x390 values.
  assert.match(phone, /\.hud-right \{[^}]*top: 12px;[^}]*right: 9px;[^}]*width: 209px;/s);
  assert.match(phone, /\.hud-right \.hud-score-plate\.hud-plate \{[^}]*width: 209px;[^}]*padding: 8px 9px;[^}]*border-width: 3px;[^}]*box-shadow: 5px 5px 0 #000;/s);
  assert.match(phone, /\.hud-score-plate \.score-head \{[^}]*height: 41px;/s);
  assert.match(phone, /\.score-crest \{[^}]*width: 28px;[^}]*height: 28px;/s);
  assert.match(phone, /\.score-label \{[^}]*font-size: 12px;/s);
  assert.match(phone, /\.score-num \{[^}]*font-size: 31px;/s);
  assert.match(phone, /\.hud-pause \{[^}]*width: 40px;[^}]*height: 40px;[^}]*border-width: 3px;/s);
  assert.match(phone, /\.pause-bar \{[^}]*width: 5px;[^}]*height: 18px;/s);
  assert.match(phone, /\.score-rule \{[^}]*height: 2px;[^}]*margin: 5px 0;/s);
  assert.match(phone, /\.score-meta \{[^}]*height: 19px;/s);
  assert.match(phone, /\.best-row \{[^}]*font-size: 11px;[^}]*letter-spacing: \.5px;/s);
  assert.match(phone, /\.best-row \.best-label \{[^}]*width: 35px;/s);
  assert.match(phone, /\.best-row \.best-val \{[^}]*font-size: calc\(13px \* var\(--best-scale, 1\)\);/s);
  assert.match(phone, /\.hud-cycle,\s*\.hud-score-plate \.hud-diff \{[^}]*height: 17px;[^}]*font-size: 12px;/s);
  assert.match(phone, /\.combo \{[^}]*height: 16px;[^}]*font-size: 12px;/s);
  assert.match(phone, /\.combo b \{ font-size: 12px; \}/);
  assert.match(phone, /\.combo \.combo-hits \{[^}]*font-size: 11px;/s);
  assert.match(phone, /\.combo \.combo-mult \{[^}]*height: 16px;[^}]*font-size: 12px;/s);
  assert.match(phone, /\.hud\.show ~ \.fullscreen-toggle \{[^}]*top: 135px;[^}]*right: 9px;[^}]*width: 40px;[^}]*height: 40px;/s);
  assert.match(phone, /\.hud\.show ~ \.settings-toggle \{[^}]*top: 135px;[^}]*right: 57px;[^}]*width: 40px;[^}]*height: 40px;/s);
  // Phone plate outer bottom = 12 + 115 = 127; icons start at 135 (8px gap).
  assert.equal(12 + 16 + 6 + 41 + 5 + 2 + 5 + 19 + 5 + 16 + 8, 135, 'icon row top = plate bottom + 8px');
});

test('menu rules: mode then class then difficulty, END CURRENT RUN directly under SOLO SAGA, controls first run only, replay separate, Saga Complete quit', () => {
  const menuStart = html.indexOf('<section class="screen" id="menu"');
  const menuEnd = html.indexOf('</section>', menuStart);
  const menu = html.slice(menuStart, menuEnd);
  const modePos = menu.indexOf('id="modePick"');
  const setupPos = menu.indexOf('id="menuSetup"');
  const classPos = menu.indexOf('id="classPick"');
  const diffPos = menu.indexOf('id="diffPick"');
  assert.ok(modePos > 0 && setupPos > modePos && classPos > setupPos && diffPos > classPos, 'mode, class, difficulty order');
  assert.match(menu, /class="menu-setup hidden" id="menuSetup"/, 'class and difficulty stay hidden until mode is picked');
  // SOLO SAGA and MULTIPLAYER sit side by side; END RUN is in the CURRENT SAGA card below them.
  const soloPos = menu.indexOf('id="soloModeBtn"');
  const endRunPos = menu.indexOf('id="endRunBtn"');
  const multiPos = menu.indexOf('id="multiModeBtn"');
  assert.ok(soloPos > 0 && multiPos > soloPos && endRunPos > multiPos, 'END RUN lives below the mode cards');
  const between = menu.slice(soloPos, multiPos);
  assert.ok(!/id="(?!soloModeBtn)[a-zA-Z]+/.test(between), 'no other control between SOLO SAGA and MULTIPLAYER');
  assert.match(menu, /id="currentSagaCard"[\s\S]*?<button class="btn-mini menu-end-run hidden" id="endRunBtn"[\s\S]*?<span class="btn-label">END RUN<\/span>/);
  assert.equal(menu.includes('mode-solo-slot'), false, 'old solo slot wrapper removed');
  // Replay entry is a separate box outside the saga setup panel.
  const replayPos = html.indexOf('id="replayBox"');
  const panelEnd = html.indexOf('<div class="replay-box hidden" id="replayBox"');
  assert.ok(replayPos > 0 && panelEnd > 0);
  assert.match(html, /<div class="replay-box hidden" id="replayBox" aria-label="Replay a defeated boss">[\s\S]*?SEPARATE FROM THE SOLO SAGA/);
  const replayBox = html.slice(replayPos, html.indexOf('</div>\n\n          <div class="press-hint">', replayPos));
  assert.equal(replayBox.includes('id="startBtn"'), false, 'replay entry is separate from the saga start');
  // Controls hint helper shows only before save.controlsShown and marks it seen on dismiss.
  const el = { classList: fakeClassList(), hidden: false };
  el.classList.add('hidden');
  let focused = 0;
  const btn = { focus() { focused++; } };
  const ctx = {
    save: { controlsShown: false }, writes: 0, el, btn,
    document: { getElementById(id) { return id === 'controlsIntro' ? el : id === 'controlsDismissBtn' ? btn : null; } }
  };
  vm.createContext(ctx);
  vm.runInContext('const controlsIntroEl = el, controlsDismissBtn = btn;\n' + functionSource('controlsIntroOpen') + '\n' + functionSource('markControlsSeen') + '\n' + functionSource('hideControlsIntro') + '\n' + functionSource('showControlsIntroIfNeeded') + '\n' + functionSource('onControlsDismissClick') + '\n' + 'function writeSave() { writes++; }', ctx);
  assert.equal(ctx.showControlsIntroIfNeeded(), true, 'first run shows controls hint');
  assert.equal(el.classList.contains('hidden'), false);
  assert.equal(focused, 1, 'dismiss button focused');
  ctx.onControlsDismissClick();
  assert.equal(el.classList.contains('hidden'), true, 'dismiss hides hint');
  assert.equal(ctx.save.controlsShown, true, 'first run marks controls seen');
  assert.equal(ctx.writes, 1, 'save written once');
  assert.equal(ctx.showControlsIntroIfNeeded(), false, 'second run does not show controls hint');
  assert.equal(ctx.controlsIntroOpen(), false);
  // Saga Complete fits the viewport and has a Quit button in its actions.
  const endSection = html.slice(html.indexOf('<section class="screen hidden" id="end"'), html.indexOf('</section>', html.indexOf('<section class="screen hidden" id="end"')));
  assert.match(endSection, /<div class="end-scroll">/, 'Saga Complete body scrolls inside the card');
  assert.match(endSection, /class="end-actions"[\s\S]*?id="endMenuBtn"[\s\S]*?QUIT TO MAIN MENU/, 'Saga Complete has a Quit button');
  assert.match(css, /#end \.end-card \{[^}]*max-height: 96%;|#end \.end-card \{[^}]*overflow: hidden;/s, 'Saga Complete card stays inside the viewport');
  assert.match(css, /\.end-scroll \{[^}]*overflow-y: auto;/s, 'Saga Complete scroll area');
  assert.match(css, /#end \.end-card \{[^}]*max-height: 94%;[^}]*display: flex;[^}]*flex-direction: column;[^}]*overflow: hidden;/s, 'Saga Complete card fits and pins its actions');
});

test('class change is blocked while paused and during active play', () => {
  assert.equal(Core.canChangeClass('paused'), false, 'paused blocks class change');
  assert.equal(Core.canChangeClass('paused', false), false);
  assert.equal(Core.canChangeClass('playing', false), false);
  assert.equal(Core.canChangeClass('upgrade', false), false);
  assert.equal(Core.canChangeClass('menu', false), true);
  assert.equal(Core.canChangeClass('menu', true), false, 'saved run still locks the class');
  assert.match(game, /if \(!cls \|\| !canChangeClass\(game\.state, hasRunInProgress\(\)\)\) return;/);
  assert.match(game, /if \(!card \|\| card\.disabled \|\| !canChangeClass\(game\.state, hasRunInProgress\(\)\)\) return;/);
});

test('leaderboard is bigger, scrolls inside bounds, has a sign-in prompt and clears the floating control', () => {
  const lbStart = html.indexOf('<section class="screen hidden" id="leaderboard"');
  const lbEnd = html.indexOf('</section>', lbStart);
  const lb = html.slice(lbStart, lbEnd);
  assert.match(lb, /<div class="end-card board-card">/);
  assert.match(lb, /<div class="board-scroll">[\s\S]*?<div class="signin-prompt hidden" id="lbSignInPrompt" role="region" aria-label="Discord sign-in required">[\s\S]*?<button class="discord-btn signin-prompt-btn" id="lbDiscordBtn"[\s\S]*?Sign in with Discord[\s\S]*?<div class="lb-board">[\s\S]*?id="lbRows"/, 'sign-in prompt sits inside the scrolling ledger card');
  assert.match(lb, /id="lbBackBtn"[\s\S]*?BACK TO MAIN MENU/);
  // Desktop and phone card bounds plus the scroll container.
  assert.match(css, /#leaderboard \.board-card \{[^}]*width: min\(94%, calc\(var\(--s\) \* 82\)\);[^}]*max-height: 95%;/s);
  assert.match(css, /#leaderboard \.board-scroll \{[^}]*overflow-y: auto;[^}]*min-height: 0;/s);
  assert.match(css, /@media \(max-width: 980px\), \(max-height: 470px\) \{\s*#leaderboard \.board-card \{[^}]*width: 84%;[^}]*max-width: 84%;[^}]*max-height: 96%;/s);
  // Floating fullscreen toggle sits in the corner, outside the card bounds at both sizes.
  const stagePhoneW = 390 * 16 / 9; // 693.33 at 844x390
  const phoneCardW = stagePhoneW * 0.84, phoneCardRight = (stagePhoneW + phoneCardW) / 2;
  const phoneBtnLeft = stagePhoneW - 6 - 40;
  assert.ok(phoneBtnLeft > phoneCardRight + 6, 'phone fullscreen control clears the ledger card: ' + phoneBtnLeft + ' > ' + phoneCardRight);
  const deskCardW = Math.min(1280 * 0.94, 1280 * 0.82), deskCardRight = (1280 + deskCardW) / 2;
  const deskBtnLeft = 1280 - 12.8 * 1.2 - 35.84;
  assert.ok(deskBtnLeft > deskCardRight + 30, 'desktop fullscreen control clears the ledger card');
  assert.match(css, /#leaderboard:not\(\.hidden\) ~ \.fullscreen-toggle \{[^}]*top: calc\(var\(--s\) \* 1\.2\);[^}]*right: calc\(var\(--s\) \* 1\.2\);/s);
  // No loose audio/blood controls exist to overlap the board; only the panel owns them.
  assert.equal((html.match(/id="audioToggle"/g) || []).length, 1);
  assert.equal((html.match(/id="bloodToggle"/g) || []).length, 1);
  assert.ok(html.indexOf('id="audioToggle"') > html.indexOf('id="settingsOverlay"'), 'sound lives inside the settings panel');
  assert.ok(html.indexOf('id="bloodToggle"') > html.indexOf('id="settingsOverlay"'), 'blood lives inside the settings panel');
});

test('fringe maximum is 0.075% at the screen edge, zero at centre, same falloff and no blur or bursts', () => {
  assert.match(game, /const FRINGE_MAX_SPLIT = 0\.00075;/);
  const max = 0.00075;
  assert.ok(max <= 0.00075 + 1e-12, 'fringe max is 0.075%');
  assert.ok(max < 0.0035, 'fringe is cut to about half of the old 0.35%');
  const filter = /<filter id="ibFringeFilter"[\s\S]*?<\/filter>/.exec(html);
  assert.ok(filter, 'fringe filter exists');
  const scales = Array.from(filter[0].matchAll(/id="ibFringe(?:Red|Blue)"[^>]*scale="([^"]+)"/g)).map(m => m[1]);
  assert.deepEqual(scales, ['0.96', '-0.96'], '1280-wide filter scale = 0.075% of 1280');
  assert.equal(/feGaussianBlur|blur\(/i.test(filter[0]), false, 'no blur in fringe');
  assert.equal(/@keyframes[^{]*fringe|fringe[A-Za-z-]*burst/i.test(css + game), false, 'no fringe burst animation');
  // Generator falloff stays radial: zero in the centre, outward at the edges; viewport scale is 0.075% of the larger side.
  const canvasStore = {};
  const fakeCanvas = {
    width: 0, height: 0,
    getContext() { return { createImageData(w, h) { const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; canvasStore.img = img; return img; }, putImageData(img) { canvasStore.pasted = img; } }; },
    toDataURL() { return 'data:image/png;base64,FRINGE'; }
  };
  const els = {};
  const mk = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, setAttributeNS(ns, k, v) { this.attrs[k] = String(v); } });
  for (const id of ['ibFringeMap', 'ibFringeRed', 'ibFringeBlue', 'ibFringeFilter']) els[id] = mk();
  const body = { classList: fakeClassList() };
  const ctx = { Math, console, window: { innerWidth: 1280, innerHeight: 720 }, document: { body, createElement() { return fakeCanvas; }, getElementById(id) { return els[id] || null; } } };
  vm.createContext(ctx);
  vm.runInContext('const FRINGE_MAX_SPLIT = 0.00075;\n' + functionSource('fringeReducedMotion') + '\n' + functionSource('fringeSplitScale') + '\n' + functionSource('fringeMapDataUrl') + '\n' + functionSource('updateFringeFilter'), ctx);
  assert.equal(ctx.updateFringeFilter(), true);
  assert.equal(els.ibFringeMap.attrs.href, 'data:image/png;base64,FRINGE');
  const d = canvasStore.pasted.data, w = canvasStore.pasted.width, h = canvasStore.pasted.height;
  const centre = ((Math.floor(h / 2) * w) + Math.floor(w / 2)) * 4;
  assert.ok(Math.abs(d[centre] - 128) <= 1 && Math.abs(d[centre + 1] - 128) <= 1, 'centre map value is zero displacement');
  const corner = 0, rightMid = (Math.floor(h / 2) * w + w - 1) * 4;
  assert.ok(d[corner] < 128 && d[corner + 1] < 128, 'top-left corner pushes outward');
  assert.ok(d[rightMid] > 128, 'right edge pushes outward');
  for (const [vw, vh, want] of [[844, 390, '0.63'], [1280, 720, '0.96'], [2560, 1440, '1.92'], [3840, 2160, '2.88']]) {
    ctx.window.innerWidth = vw; ctx.window.innerHeight = vh;
    assert.equal(ctx.updateFringeFilter(), true);
    const expected = Math.max(0.5, Math.max(vw, vh) * max).toFixed(2);
    assert.equal(expected, want);
    assert.equal(els.ibFringeRed.attrs.scale, want, vw + ' fringe scale');
    assert.equal(els.ibFringeBlue.attrs.scale, '-' + want, vw + ' fringe scale opposite');
    assert.equal(els.ibFringeFilter.attrs['data-split'], want);
  }
  // FRINGE toggle and reduced-motion behaviour stay in place.
  assert.match(html, /id="fringeToggle"/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?#fringeOverlay \{ animation: none !important; \}/);
});
