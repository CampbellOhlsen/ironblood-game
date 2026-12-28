'use strict';

// Round 2 complexity splits for audio.js, presence.js, leaderboard.js and settings.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../js/core.js');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// Same Part A heuristic: 1 + count of if/for/while/case/catch + &&, ||, ?.
function functionComplexities(src) {
  const out = [];
  const re = /^[ \t]*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm;
  let m;
  while ((m = re.exec(src))) {
    const start = m.index;
    const brace = src.indexOf('{', m.index + m[0].length - 1);
    if (brace < 0) continue;
    let depth = 0, end = -1, quote = null, esc = false, line = false, block = false;
    for (let j = brace; j < src.length; j++) {
      const c = src[j], n = src[j + 1] || '';
      if (line) { if (c === '\n') line = false; continue; }
      if (block) { if (c === '*' && n === '/') { block = false; j++; } continue; }
      if (quote) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === quote) quote = null;
        continue;
      }
      if (c === '/' && n === '/') { line = true; j++; continue; }
      if (c === '/' && n === '*') { block = true; j++; continue; }
      if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { end = j + 1; break; } }
    }
    if (end < 0) continue;
    let body = src.slice(start, end);
    body = body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    body = body.replace(/'(?:\\.|[^'\\])*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/`(?:\\.|[^`\\])*`/g, '``');
    const decisions = 1 + (body.match(/\b(?:if|for|while|case|catch)\b/g) || []).length +
      (body.match(/&&|\|\||\?/g) || []).length;
    out.push({ name: m[1], decisions, line: src.slice(0, start).split('\n').length });
  }
  return out;
}

test('audio, presence, leaderboard and settings functions stay under 10 decisions', () => {
  for (const file of ['js/audio.js', 'js/presence.js', 'js/leaderboard.js', 'js/settings.js']) {
    const fns = functionComplexities(read(file));
    assert.ok(fns.length > 0, file + ' has functions');
    const over = fns.filter((f) => f.decisions >= 10);
    assert.deepEqual(over, [], file + ' functions at or over 10 decisions: ' + JSON.stringify(over));
    for (const name of ['sfx', 'applyMusic', 'unlock', 'syncState']) {
      if (file === 'js/audio.js') assert.ok(fns.some((f) => f.name === name && f.decisions < 10), name + ' split');
    }
    for (const name of ['createPresence', 'init', 'beatPresence']) {
      if (file === 'js/presence.js') assert.ok(fns.some((f) => f.name === name && f.decisions < 10), name + ' split');
    }
    for (const name of ['mergeRuns', 'requestJson', 'submitRun']) {
      if (file === 'js/leaderboard.js') assert.ok(fns.some((f) => f.name === name && f.decisions < 10), name + ' split');
    }
    for (const name of ['normalize', 'formatValue']) {
      if (file === 'js/settings.js') assert.ok(fns.some((f) => f.name === name && f.decisions < 10), name + ' split');
    }
  }
});

test('audio split helpers still unlock, play sounds with cooldown, switch music and apply volumes', async () => {
  const gains = [];
  class FakeGain {
    constructor() {
      this.gain = {
        value: 1,
        cancelScheduledValues() {},
        setValueAtTime(v) { this.value = v; },
        linearRampToValueAtTime(v) { this.value = v; },
        setTargetAtTime(v) { this.value = v; }
      };
      this.connected = [];
    }
    connect(node) { this.connected.push(node); }
    disconnect() {}
  }
  let sources = 0;
  class FakeSource {
    constructor() {
      this.buffer = null; this.loop = false;
      this.playbackRate = { value: 1 };
      this.onended = null; this.started = false;
      sources++;
    }
    connect() {}
    disconnect() {}
    start() { this.started = true; }
    stop() {}
  }
  class FakeAudioContext {
    constructor() { this.state = 'running'; this.currentTime = 1; this.destination = {}; }
    createGain() { const g = new FakeGain(); gains.push(g); return g; }
    createDynamicsCompressor() {
      return { threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 }, connect() {} };
    }
    createBufferSource() { return new FakeSource(); }
    resume() { return Promise.resolve(); }
    decodeAudioData() { return Promise.resolve({ duration: 1 }); }
  }
  const storage = {};
  const fakeWindow = {
    AudioContext: FakeAudioContext,
    addEventListener() {}
  };
  const fakeDocument = {
    readyState: 'complete',
    addEventListener() {},
    getElementById() { return null; }
  };
  const ctx = {
    window: fakeWindow,
    document: fakeDocument,
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
      setItem(k, v) { storage[k] = String(v); }
    },
    fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }),
    IB: { Core }
  };
  vm.createContext(ctx);
  vm.runInContext(read('js/audio.js'), ctx);
  const audio = ctx.IB.Audio;
  audio.unlock();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  let st = audio.state();
  assert.equal(st.unlocked, true);
  assert.equal(st.ready, true);
  assert.equal(st.totalFiles, 13);
  assert.equal(st.loaded >= 1, true);
  assert.equal(st.track, 'menu');

  assert.equal(audio.sfx('swing'), true, 'first swing plays');
  assert.equal(audio.sfx('swing'), false, 'same-frame swing is blocked by the gap');
  assert.equal(audio.sfx('missing'), false, 'unknown effect is refused');
  st = audio.state();
  assert.equal(st.totalPlays, 1);
  assert.equal(st.plays.swing, 1);

  audio.syncState('playing');
  assert.equal(audio.state().track, 'fight');
  audio.syncState('paused');
  assert.equal(audio.state().track, 'fight');
  assert.equal(audio.state().musicDuck, 0.45);
  audio.syncState('menu');
  assert.equal(audio.state().track, 'menu');
  assert.equal(audio.state().musicDuck, 1);

  const volts = audio.setVolumes(55, 40);
  assert.equal(volts.music, 55);
  assert.equal(volts.sfx, 40);
  st = audio.state();
  assert.equal(st.musicVol, 55);
  assert.equal(st.sfxVol, 40);
  assert.equal(st.sfxGain, 0.4);
  assert.equal(st.musicGain, 0.55);
  audio.toggleMute();
  assert.equal(audio.isMuted(), true);
  assert.equal(audio.sfx('swing'), false, 'muted sound does not play');
  audio.toggleMute();
  assert.equal(audio.isMuted(), false);
  assert.ok(sources >= 2, 'music and sound sources were created');
  assert.ok(gains.length >= 3, 'gain helpers ran');
});

test('settings split helpers keep range, toggle, colour and unit formatting rules', () => {
  const store = {};
  const ctx = {
    window: { IB: {}, localStorage: { getItem(k) { return store[k] || null; }, setItem(k, v) { store[k] = String(v); } } },
    localStorage: { getItem(k) { return store[k] || null; }, setItem(k, v) { store[k] = String(v); } }
  };
  vm.createContext(ctx);
  vm.runInContext(read('js/settings.js'), ctx);
  const S = ctx.window.IB.Settings;
  assert.equal(S.validate('charge.orbSize', '1.234'), 1.23);
  assert.equal(S.validate('charge.orbSize', 'NaN'), null);
  assert.equal(S.validate('charge.particles', 'on'), true);
  assert.equal(S.validate('charge.particles', 'off'), false);
  assert.equal(S.validate('charge.particles', 0), false);
  assert.equal(S.validate('charge.tintColor', ' #AABBCC '), '#aabbcc');
  assert.equal(S.validate('charge.tintColor', '#abc'), null);
  assert.equal(S.validate('missing', 1), null);
  const byKey = Object.fromEntries(S.defs.map((d) => [d.key, d]));
  assert.equal(S.formatValue(byKey['charge.orbSize'], 1.5), '1.50×');
  assert.equal(S.formatValue(byKey['camera.height'], 12.6), '13 px');
  assert.equal(S.formatValue(byKey['charge.readyFlashMs'], 220), '220 ms');
  assert.equal(S.formatValue(byKey['charge.fullWindow'], 4), '4.00 s');
  assert.equal(S.formatValue(byKey['charge.particleCount'], 18), '18/s');
  assert.equal(S.formatValue(byKey['charge.tintColor'], '#ffffff'), '#ffffff · auto');
  assert.equal(S.formatValue(byKey['charge.tintColor'], '#112233'), '#112233');
  assert.equal(S.formatValue(byKey['charge.particles'], true), 'ON');
  assert.equal(S.formatValue(byKey['charge.particles'], false), 'OFF');
  assert.equal(S.formatValue(null, 7), '7');
});
