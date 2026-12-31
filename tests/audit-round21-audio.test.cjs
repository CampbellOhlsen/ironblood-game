'use strict';

// Audit round 21: arena entrance sound, sound effects file coverage, CRT off
// removing the glass warp (picture and pointer), and the docs matching the code.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const audioSrc = read('js/audio.js');
const game = read('js/game.js');
const css = read('style.css');
const docs = read('docs/API.md');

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

function loadAudio() {
  class FakeGain {
    constructor() {
      this.gain = { value: 1, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; } };
    }
    connect() {}
    disconnect() {}
  }
  class FakeSource {
    constructor() { this.buffer = null; this.loop = false; this.playbackRate = { value: 1 }; this.onended = null; }
    connect() {}
    disconnect() {}
    start() {}
    stop() {}
  }
  class FakeAudioContext {
    constructor() { this.state = 'running'; this.currentTime = 1; this.destination = {}; }
    createGain() { return new FakeGain(); }
    createDynamicsCompressor() { return { threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 }, connect() {} }; }
    createBufferSource() { return new FakeSource(); }
    resume() { return Promise.resolve(); }
    decodeAudioData() { return Promise.resolve({ duration: 1 }); }
  }
  const storage = {};
  const ctx = {
    window: { AudioContext: FakeAudioContext, addEventListener() {} },
    document: { readyState: 'complete', addEventListener() {}, getElementById() { return null; } },
    localStorage: { getItem(k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; }, setItem(k, v) { storage[k] = String(v); } },
    fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }),
    IB: { Core }
  };
  vm.createContext(ctx);
  vm.runInContext(audioSrc, ctx);
  return ctx.IB.Audio;
}

test('every listed gameplay sound exists, uses a real audio file and arena entrance plays', async () => {
  const audio = loadAudio();
  audio.unlock();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  const st = audio.state();
  assert.equal(st.ready, true);
  assert.equal(st.totalFiles, 13, 'arenaEntrance reuses an existing file and adds no 14th request');
  assert.equal(st.loaded, 13);
  assert.equal(st.loadErrors.length, 0);
  assert.equal(st.decodeErrors.length, 0);
  for (const name of ['menuClick', 'swing', 'enemyHit', 'hurt', 'enemyDeath', 'bossDeath', 'bossSpawn', 'win', 'death', 'healthPickup', 'boonPickup', 'arenaEntrance']) {
    assert.equal(audio.sfx(name), true, name + ' plays');
    assert.equal(audio.sfx(name), false, name + ' is gap-limited within the same instant');
  }
  const plays = audio.state().plays;
  for (const name of ['menuClick', 'swing', 'enemyHit', 'hurt', 'enemyDeath', 'bossDeath', 'bossSpawn', 'win', 'death', 'healthPickup', 'boonPickup', 'arenaEntrance']) {
    assert.equal(plays[name], 1, name + ' counted once');
  }
  assert.match(audioSrc, /arenaEntrance: \{ file: 'sfx\/bossSpawn\.mp3', gain: 0\.56, gap: 0\.25, rate: 0\.92 \}/);
});

test('arena entrance sound fires once per new arena on host start and on guest snapshot transitions', () => {
  const sfx = [];
  const sandbox = {
    console, Math, finiteOr: (v, d) => Number.isFinite(Number(v)) ? Number(v) : d, Sound: { sfx(name) { sfx.push(name); return true; } },
    IB: { ArenaEntrance: { isNewArena: (last, arena) => last !== arena } },
    game: { arenaIntroActive: false, arenaIntroT: 0, arenaIntroLast: -1, shake: 4, redFlash: 1, blockFlash: 1 },
    resetInput() {}
  };
  vm.createContext(sandbox);
  const names = ['arenaEntranceSound', 'clearArenaEntrance', 'arenaEntranceActive', 'beginArenaEntranceForRound', 'applySnapshotArenaEntrance'];
  vm.runInContext(names.map((n) => functionSource(game, n)).join('\n'), sandbox);
  assert.equal(sandbox.arenaEntranceSound(), undefined, 'helper tolerates a loaded audio module');
  assert.deepEqual(sfx, ['arenaEntrance']);
  sfx.length = 0;
  assert.equal(sandbox.beginArenaEntranceForRound(0), true);
  assert.equal(sandbox.beginArenaEntranceForRound(0), false, 'same arena does not replay or re-sound');
  assert.deepEqual(sfx, ['arenaEntrance']);
  assert.equal(sandbox.beginArenaEntranceForRound(1), true, 'new arena plays');
  assert.deepEqual(sfx, ['arenaEntrance', 'arenaEntrance']);
  sfx.length = 0;
  // Guest snapshots: only the inactive -> active transition sounds.
  sandbox.clearArenaEntrance();
  sandbox.applySnapshotArenaEntrance({ ai: 1, aif: 6 });
  sandbox.applySnapshotArenaEntrance({ ai: 1, aif: 7 });
  sandbox.applySnapshotArenaEntrance({ ai: 1, aif: 20 });
  assert.deepEqual(sfx, ['arenaEntrance'], 'guest hears one entrance sound per new arena');
  sandbox.applySnapshotArenaEntrance({ ai: 0, aif: 0 });
  sandbox.applySnapshotArenaEntrance({ ai: 1, aif: 0 });
  assert.deepEqual(sfx, ['arenaEntrance', 'arenaEntrance']);
  // Missing Sound global is safe in test/legacy sandboxes.
  const bare = { console, Math };
  vm.createContext(bare);
  vm.runInContext(functionSource(game, 'arenaEntranceSound'), bare);
  assert.doesNotThrow(() => bare.arenaEntranceSound());
  assert.match(functionSource(game, 'beginArenaEntranceForRound'), /arenaEntranceSound\(\);/);
  assert.match(functionSource(game, 'applySnapshotArenaEntrance'), /game\.arenaIntroT = f \/ 30; arenaEntranceSound\(\);/);
});

test('CRT off removes the glass warp layer and pointer unwarping; CRT on keeps the warp', () => {
  assert.match(css, /body\.crt-off \.glass-frame \{ display: none !important; \}/);
  assert.match(game, /function glassUnwarpPoint\(clientX, clientY\) \{\s*if \(save\.glass === false \|\| save\.crt === false\)/);
  assert.match(game, /function glassRedirectTarget\(e\) \{\s*if \(save\.glass === false \|\| save\.crt === false\)/);
  assert.match(game, /function glassTouchEnabled\(e\) \{ return e\.isTrusted && e\.pointerType !== 'mouse' && save\.glass !== false && save\.crt !== false; \}/);
  assert.match(game, /glassOn: function \(\) \{ return save\.glass !== false && save\.crt !== false; \}/);
  const frame = { getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; } };
  const canvas = { getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; } };
  const ctx = {
    console, Math, Core, W: 1280, H: 720, save: { glass: true, crt: true }, canvas, input: {},
    cameraView() { return { zoom: 1, y: 0 }; },
    document: { getElementById(id) { return id === 'glassFrame' ? frame : null; } }
  };
  vm.createContext(ctx);
  const names = ['glassPointerGamePoint', 'glassUnwarpPoint', 'canvasPos', 'glassRedirectTarget'];
  vm.runInContext(names.map((n) => functionSource(game, n)).join('\n'), ctx);
  const warped = ctx.glassPointerGamePoint(960, 360);
  assert.ok(Math.abs(warped[0] - 962.829825) < 1e-5, 'CRT on still unwraps the glass edge');
  ctx.save.crt = false;
  assert.deepEqual(Array.from(ctx.glassPointerGamePoint(960, 360)), [960, 360], 'CRT off maps the pointer straight');
  ctx.canvasPos({ clientX: 960, clientY: 360 });
  assert.equal(ctx.input.mx, 960, 'aim matches the unwarped picture with CRT off');
  ctx.save.crt = true; ctx.save.glass = false;
  assert.deepEqual(Array.from(ctx.glassPointerGamePoint(960, 360)), [960, 360], 'GLASS WARP off alone still maps straight');
});

test('audio docs match the shipped defaults, names and CRT/reduced-motion rules', () => {
  assert.match(docs, /`syncState\(state\)` \| Match music track and pause duck/);
  assert.equal(/`'hit'`/.test(docs), false, 'stale hit sound name is gone');
  assert.match(docs, /'arenaEntrance'/);
  assert.match(docs, /stable accessible name `Sound`/);
  assert.match(docs, /load as `musicVol` 70 and `sfxVol` 85/);
  assert.match(docs, /old saves without them load as 70 \/ 85/);
  assert.match(docs, /With CRT off, `body\.crt-off` hides the CRT overlay and the glass warp\/bloom layer/);
  assert.match(docs, /skips the arena entrance's full-screen white strike flash/);
  assert.match(read('CREDITS.md'), /source sheet `element-icons\.json`, not bundled/);
});
