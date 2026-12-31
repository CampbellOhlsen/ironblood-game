/**
 * @file IRONBLOOD — audio.js
 * Music and sound effects powered by the Web Audio API.
 * Real licensed tracks from OpenGameArt and Kenney (CC0 / CC-BY 4.0).
 * See CREDITS.md and assets/audio/licenses/.
 */
(function () {
  'use strict';

  const BASE = 'assets/audio/';
  const MUTE_KEY = 'ironblood.muted';

  const MUSIC = {
    menu: { file: 'music/menu.mp3', gain: 0.32 },
    fight: { file: 'music/fight.mp3', gain: 0.26 }
  };

  // Every effect is a real recorded/licensed file. Volumes keep the music
  // bed under the effects; gaps stop repeated swings and hits from stacking.
  const SFX = {
    swing: { file: 'sfx/swing.mp3', gain: 0.38, gap: 0.045, rateVar: 0.07 },
    enemyHit: { file: 'sfx/enemyHit.mp3', gain: 0.28, gap: 0.04, rateVar: 0.05 },
    hurt: { file: 'sfx/hurt.mp3', gain: 0.78, gap: 0.09 },
    enemyDeath: { file: 'sfx/enemyDeath.mp3', gain: 0.58, gap: 0.06, rateVar: 0.05 },
    healthPickup: { file: 'sfx/healthPickup.mp3', gain: 0.64, gap: 0.09 },
    boonPickup: { file: 'sfx/boonPickup.mp3', gain: 0.68, gap: 0.09 },
    bossSpawn: { file: 'sfx/bossSpawn.mp3', gain: 0.72, gap: 0.25, rate: 0.78 },
    // Arena entrance reuses the boss bell at a softer level and rate; it plays
    // once when a new arena entrance starts (host start or guest snapshot).
    arenaEntrance: { file: 'sfx/bossSpawn.mp3', gain: 0.56, gap: 0.25, rate: 0.92 },
    bossDeath: { file: 'sfx/bossDeath.mp3', gain: 0.9, gap: 0.25, rate: 0.82 },
    menuClick: { file: 'sfx/menuClick.mp3', gain: 0.42, gap: 0.035 },
    win: { file: 'sfx/win.mp3', gain: 0.9, gap: 0.5 },
    death: { file: 'sfx/death.mp3', gain: 0.82, gap: 0.5 },
    // Passive boons reuse quiet licensed effects: a soft fire, a zone tick and a small hit.
    passiveFire: { file: 'sfx/swing.mp3', gain: 0.16, gap: 0.05, rateVar: 0.12 },
    passiveTick: { file: 'sfx/menuClick.mp3', gain: 0.10, gap: 0.06, rateVar: 0.08 },
    passiveHit: { file: 'sfx/enemyHit.mp3', gain: 0.15, gap: 0.04, rateVar: 0.10 }
  };

  const ALL_PATHS = [];
  for (const k in MUSIC) if (ALL_PATHS.indexOf(MUSIC[k].file) < 0) ALL_PATHS.push(MUSIC[k].file);
  for (const k in SFX) if (ALL_PATHS.indexOf(SFX[k].file) < 0) ALL_PATHS.push(SFX[k].file);

  const rawReady = new Map();
  const buffers = new Map();
  const lastPlay = {};
  const plays = {};
  const loadErrors = [];
  const decodeErrors = [];

  let actx = null;
  let master = null;
  let sfxBus = null;
  let musicBus = null;
  let musicDuckGain = null;
  let musicNodes = null;
  let wantedMusic = 'menu';
  let currentDuck = 1;
  let unlocked = false;
  let unlocking = false;
  let unlockFailed = false;
  let ready = false;
  let muted = false;
  let musicPct = 70;
  let sfxPct = 85;
  let totalPlays = 0;
  let toggleBtn = null;
  let labelEl = null;
  let volPanel = null;
  let menuEl = null;
  let pauseEl = null;
  let musicSlider = null;
  let sfxSlider = null;
  let musicValEl = null;
  let sfxValEl = null;
  let panelKey = null;
  let lastPanelState = null;

  function loadMuted() {
    try { return localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { return false; }
  }
  function saveMuted() {
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* private mode */ }
  }

  function reflectMute() {
    if (!toggleBtn) return;
    // Round 14 switch: aria-pressed true means SOUND is on. Keep .muted for
    // any legacy hook, and .off drives the deep off-state switch style.
    toggleBtn.classList.toggle('muted', muted);
    toggleBtn.classList.toggle('off', muted);
    toggleBtn.setAttribute('aria-pressed', muted ? 'false' : 'true');
    toggleBtn.setAttribute('aria-label', 'Sound');
    toggleBtn.title = muted ? 'Sound off' : 'Sound on';
    if (labelEl) labelEl.textContent = muted ? 'SOUND: OFF' : 'SOUND: ON';
  }

  function applyMuteGain() {
    if (!master || !actx) return;
    const now = actx.currentTime;
    const g = master.gain;
    try { g.cancelScheduledValues(now); } catch (e) { /* ignore */ }
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(muted ? 0 : 1, now + 0.08);
  }

  function setMuted(next) {
    muted = !!next;
    saveMuted();
    applyMuteGain();
    reflectMute();
    syncPanel(lastPanelState);
  }

  function onMuteStorage(e) {
    if (!e || e.key !== MUTE_KEY) return;
    muted = e.newValue === '1';
    applyMuteGain();
    reflectMute();
  }

  function toggleMute() {
    setMuted(!muted);
    if (!muted) sfx('menuClick');
    return muted;
  }

  function errorText(err) {
    return err && err.message ? err.message : String(err);
  }

  function fetchAudioFile(path) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, 8000) : 0;
    const init = ctrl ? { signal: ctrl.signal } : undefined;
    return fetch(BASE + path, init).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    }).catch((err) => {
      loadErrors.push(path + ': ' + errorText(err));
      return null;
    }).finally(() => { if (timer) clearTimeout(timer); });
  }
  function preload() {
    for (const path of ALL_PATHS) rawReady.set(path, fetchAudioFile(path));
  }
  function reportAudioError() {
    if (!loadErrors.length && !decodeErrors.length) return;
    if (typeof api.onAudioError === 'function') { try { api.onAudioError(); } catch (e) { /* ignore */ } }
  }

  function setupGraph() {
    master = actx.createGain();
    master.gain.value = muted ? 0 : 1;
    const comp = actx.createDynamicsCompressor ? actx.createDynamicsCompressor() : null;
    if (comp) {
      comp.threshold.value = -12;
      comp.knee.value = 14;
      comp.ratio.value = 4;
      comp.attack.value = 0.003;
      comp.release.value = 0.22;
      master.connect(comp);
      comp.connect(actx.destination);
    } else {
      master.connect(actx.destination);
    }

    sfxBus = actx.createGain();
    sfxBus.gain.value = sfxPct / 100;
    sfxBus.connect(master);

    // Music chain: track gain -> pause duck gain -> music volume bus -> master.
    // Track gains, sounds and the compressor are unchanged; the two buses add
    // the player's volume levels at 1.0 (100%) by default.
    musicBus = actx.createGain();
    musicBus.gain.value = musicPct / 100;
    musicBus.connect(master);

    musicDuckGain = actx.createGain();
    musicDuckGain.gain.value = currentDuck;
    musicDuckGain.connect(musicBus);
  }

  async function decodeAll() {
    await Promise.all(ALL_PATHS.map(async (path) => {
      const raw = await rawReady.get(path);
      if (!raw) return;
      try {
        const buf = await actx.decodeAudioData(raw.slice(0));
        if (buf) buffers.set(path, buf);
        else decodeErrors.push(path + ': empty buffer');
      } catch (err) {
        decodeErrors.push(path + ': ' + errorText(err));
      }
    }));
    // Decoded AudioBuffers are kept; the raw fetched copies are not needed any more.
    rawReady.clear();
    ready = true;
    unlocking = false;
    applyMusic();
    reportAudioError();
  }

  function startAudioContext(AC) {
    actx = new AC();
    unlocked = true;
    setupGraph();
    const resumed = actx.resume ? actx.resume() : Promise.resolve();
    if (resumed && resumed.catch) resumed.catch(() => { /* browser decides */ });
    decodeAll();
  }

  function unlock() {
    if (unlocked || unlocking || unlockFailed) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      unlockFailed = true;
      loadErrors.push('Web Audio API is not available');
      reportAudioError();
      return;
    }
    unlocking = true;
    try {
      startAudioContext(AC);
    } catch (err) {
      unlocking = false;
      unlocked = false;
      unlockFailed = true;
      loadErrors.push('AudioContext: ' + errorText(err));
      reportAudioError();
    }
  }

  function canResumeAudio() {
    if (!unlocked || !actx) return false;
    if (actx.state !== 'suspended' || !actx.resume) return false;
    return true;
  }

  function resumeAudioContext() {
    if (!canResumeAudio()) return false;
    try {
      const p = actx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => { /* browser decides */ });
      return true;
    } catch (e) { return false; }
  }

  function onGesture() {
    if (!unlocked) unlock();
    else resumeAudioContext();
  }

  function onAudioVisibility() {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') resumeAudioContext();
  }

  function fadeOutMusic(old, now) {
    try {
      const og = old.gain.gain;
      og.cancelScheduledValues(now);
      og.setValueAtTime(og.value, now);
      og.linearRampToValueAtTime(0, now + 0.5);
      old.src.onended = function () {
        try { old.src.disconnect(); } catch (e) { /* ignore */ }
        try { old.gain.disconnect(); } catch (e) { /* ignore */ }
      };
      old.src.stop(now + 0.6);
    } catch (e) { /* ignore */ }
  }

  function startMusicNode(def, buf, now) {
    try {
      const src = actx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = actx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(def.gain, now + 0.8);
      src.connect(gain);
      gain.connect(musicDuckGain);
      src.start(now);
      return { key: wantedMusic, src, gain };
    } catch (err) {
      decodeErrors.push('music start: ' + errorText(err));
      return null;
    }
  }

  function applyMusic() {
    if (!ready || !actx) return;
    const def = MUSIC[wantedMusic];
    if (!def) return;
    if (musicNodes && musicNodes.key === wantedMusic) return;
    const now = actx.currentTime;
    if (musicNodes) fadeOutMusic(musicNodes, now);
    musicNodes = null;
    const buf = buffers.get(def.file);
    if (!buf) return;
    musicNodes = startMusicNode(def, buf, now);
  }

  function applyDuck(duck) {
    if (Math.abs(duck - currentDuck) <= 0.01) return;
    currentDuck = duck;
    if (musicDuckGain && actx) {
      try { musicDuckGain.gain.setTargetAtTime(duck, actx.currentTime, 0.12); } catch (e) { /* ignore */ }
    } else if (musicDuckGain) {
      musicDuckGain.gain.value = duck;
    }
  }

  function syncState(state) {
    if (typeof state !== 'string') return;
    syncPanel(state);
    const fight = state === 'playing' || state === 'paused';
    const want = fight ? 'fight' : 'menu';
    if (want !== wantedMusic) {
      wantedMusic = want;
      applyMusic();
    }
    applyDuck(state === 'paused' ? 0.45 : 1);
  }

  function resumeSfxContext() {
    resumeAudioContext();
  }

  function sfxPlaybackRate(def, opts) {
    let rate = (def.rate || 1) * (opts && opts.rate ? opts.rate : 1);
    if (def.rateVar) rate *= 1 + (Math.random() * 2 - 1) * def.rateVar;
    return Math.max(0.5, Math.min(2, rate));
  }

  function sfxGainLevel(def, opts) {
    return def.gain * (opts && opts.gain ? opts.gain : 1);
  }

  function playSfxNode(def, buf, now, opts) {
    try {
      const src = actx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = sfxPlaybackRate(def, opts);
      const gain = actx.createGain();
      gain.gain.value = sfxGainLevel(def, opts);
      src.connect(gain);
      gain.connect(sfxBus);
      // Release the one-shot nodes as soon as playback ends so they do not pile up.
      src.onended = function () {
        try { src.disconnect(); } catch (e) { /* ignore */ }
        try { gain.disconnect(); } catch (e) { /* ignore */ }
      };
      src.start(now);
      return true;
    } catch (err) {
      return false;
    }
  }

  function sfxCooldownPassed(def, name, now) {
    const gap = def.gap || 0;
    const previous = lastPlay[name] == null ? -99 : lastPlay[name];
    return now - previous >= gap;
  }

  function sfx(name, opts) {
    if (!ready || !actx || muted) return false;
    const def = SFX[name];
    if (!def) return false;
    resumeSfxContext();
    const now = actx.currentTime;
    if (!sfxCooldownPassed(def, name, now)) return false;
    const buf = buffers.get(def.file);
    if (!buf) return false;
    lastPlay[name] = now;
    if (!playSfxNode(def, buf, now, opts)) return false;
    plays[name] = (plays[name] || 0) + 1;
    totalPlays++;
    return true;
  }

  function onMenuClick(e) {
    if (!e.target || !e.target.closest) return;
    if (e.target.closest('#audioToggle')) return;
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.classList.contains('tbtn') || btn.classList.contains('upgrade-card')) return;
    sfx('menuClick');
  }

  function state() {
    return {
      unlocked,
      ready,
      context: actx ? actx.state : 'none',
      track: musicNodes ? musicNodes.key : null,
      wantedTrack: wantedMusic,
      muted,
      musicVol: musicPct,
      sfxVol: sfxPct,
      masterGain: master ? Math.round(master.gain.value * 100) / 100 : (muted ? 0 : 1),
      sfxGain: sfxBus ? Math.round(sfxBus.gain.value * 100) / 100 : sfxPct / 100,
      musicGain: musicBus ? Math.round(musicBus.gain.value * 100) / 100 : musicPct / 100,
      musicDuck: musicDuckGain ? Math.round(musicDuckGain.gain.value * 100) / 100 : currentDuck,
      trackGain: musicNodes ? Math.round(musicNodes.gain.gain.value * 1000) / 1000 : 0,
      loaded: buffers.size,
      totalFiles: ALL_PATHS.length,
      loadErrors: loadErrors.slice(),
      decodeErrors: decodeErrors.slice(),
      totalPlays,
      plays: Object.assign({}, plays)
    };
  }

  /* ---- volume sliders: one for music, one for effects (0..100) ---- */

  function toPct(v) {
    const n = parseInt(v, 10);
    return isFinite(n) ? Math.max(0, Math.min(100, n)) : 100;
  }

  function getVolumes() {
    return { music: musicPct, sfx: sfxPct };
  }

  function applyVolumes() {
    if (sfxBus) {
      try { if (actx) sfxBus.gain.cancelScheduledValues(actx.currentTime); } catch (e) { /* ignore */ }
      sfxBus.gain.value = sfxPct / 100;
    }
    if (musicBus) {
      try { if (actx) musicBus.gain.cancelScheduledValues(actx.currentTime); } catch (e) { /* ignore */ }
      musicBus.gain.value = musicPct / 100;
    }
  }

  function reflectSlider(slider, valEl, pct) {
    if (slider) {
      const s = String(pct);
      if (slider.value !== s) slider.value = s;
      slider.style.setProperty('--fill', pct + '%');
      slider.setAttribute('aria-valuetext', pct + '%');
    }
    if (valEl) {
      const t = pct + '%';
      if (valEl.textContent !== t) valEl.textContent = t;
    }
  }

  function reflectVolumes() {
    reflectSlider(musicSlider, musicValEl, musicPct);
    reflectSlider(sfxSlider, sfxValEl, sfxPct);
  }

  /**
   * Set both volume levels (whole percent 0..100). Applies to the audio graph
   * at once when it exists, updates the sliders, and does not save.
   * @param {number} music music level percent
   * @param {number} sfx effects level percent
   * @returns {{music: number, sfx: number}} the clamped levels
   */
  function setVolumes(music, sfx) {
    musicPct = toPct(music);
    sfxPct = toPct(sfx);
    applyVolumes();
    reflectVolumes();
    return getVolumes();
  }

  function notifyVolumeChange() {
    if (typeof api.onVolumeChange === 'function') api.onVolumeChange(musicPct, sfxPct);
  }

  function onSliderInput(which) {
    if (which === 'music') {
      musicPct = toPct(musicSlider.value);
      reflectSlider(musicSlider, musicValEl, musicPct);
    } else {
      sfxPct = toPct(sfxSlider.value);
      reflectSlider(sfxSlider, sfxValEl, sfxPct);
    }
    applyVolumes();
    notifyVolumeChange();
  }

  function sliderKeyDelta(key) {
    if (key === 'ArrowRight' || key === 'ArrowUp') return 1;
    if (key === 'ArrowLeft' || key === 'ArrowDown') return -1;
    return 0;
  }

  /* Arrow keys step 5%, Home/End jump 0/100 (SPEC_SETTINGS.md). */
  function onSliderKey(e, which) {
    let next = null;
    const d = sliderKeyDelta(e.key);
    if (d) next = (which === 'music' ? musicPct : sfxPct) + d * 5;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 100;
    if (next == null) return;
    e.preventDefault();
    const pct = toPct(next);
    const slider = which === 'music' ? musicSlider : sfxSlider;
    if (slider) slider.value = String(pct);
    onSliderInput(which);
  }

  function initVolumeControls() {
    // Cache every element once: syncPanel() runs every animation frame.
    volPanel = document.getElementById('volPanel');
    menuEl = document.getElementById('menu');
    pauseEl = document.getElementById('pause');
    musicSlider = document.getElementById('musicVol');
    sfxSlider = document.getElementById('sfxVol');
    musicValEl = document.getElementById('musicVolVal');
    sfxValEl = document.getElementById('sfxVolVal');
    reflectVolumes();
    if (musicSlider) {
      musicSlider.addEventListener('input', () => onSliderInput('music'));
      musicSlider.addEventListener('keydown', (e) => onSliderKey(e, 'music'));
    }
    if (sfxSlider) {
      sfxSlider.addEventListener('input', () => onSliderInput('sfx'));
      sfxSlider.addEventListener('keydown', (e) => onSliderKey(e, 'sfx'));
    }
  }

  /* Show the sliders only while SOUND is on and the title screen or the pause
     screen is open. When SOUND is off the panel is hidden; the saved levels
     stay in the save and come back when SOUND is on again. */
  function syncPanel(state) {
    if (typeof state === 'string') lastPanelState = state;
    if (!volPanel) return;
    const menuOpen = !!menuEl && !menuEl.classList.contains('hidden');
    const pauseOpen = !!pauseEl && !pauseEl.classList.contains('hidden');
    const key = IB.Core.volumePanelKey(state, muted, menuOpen, pauseOpen);
    if (key === panelKey) return;
    panelKey = key;
    volPanel.classList.toggle('hidden', !key);
    volPanel.classList.toggle('in-pause', key === 'pause');
    volPanel.setAttribute('aria-hidden', key ? 'false' : 'true');
  }

  function init() {
    muted = loadMuted();
    toggleBtn = document.getElementById('audioToggle');
    labelEl = toggleBtn ? toggleBtn.querySelector('.audio-toggle-label') : null;
    reflectMute();
    initVolumeControls();
    if (toggleBtn) {
      toggleBtn.addEventListener('click', (e) => {
        e.preventDefault();
        toggleMute();
      });
    }
    const events = ['pointerdown', 'touchstart', 'mousedown', 'keydown'];
    for (const ev of events) {
      window.addEventListener(ev, onGesture, { capture: true, passive: true });
    }
    document.addEventListener('click', onMenuClick);
    window.addEventListener('focus', resumeAudioContext);
    document.addEventListener('visibilitychange', onAudioVisibility);
    window.addEventListener('storage', onMuteStorage);
    preload();
  }

  const api = {
    unlock,
    resume: resumeAudioContext,
    syncState,
    sfx,
    toggleMute,
    isMuted: () => muted,
    state,
    setVolumes,
    getVolumes,
    onVolumeChange: null,
    onAudioError: null
  };
  IB.Audio = api;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
