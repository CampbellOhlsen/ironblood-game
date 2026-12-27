/* ============================================================
   IRONBLOOD — audio.js
   Music and sound effects powered by the Web Audio API.
   Real licensed tracks from OpenGameArt and Kenney (CC0 / CC-BY 4.0).
   See CREDITS.md and assets/audio/licenses/.
   ============================================================ */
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
    bossDeath: { file: 'sfx/bossDeath.mp3', gain: 0.9, gap: 0.25, rate: 0.82 },
    menuClick: { file: 'sfx/menuClick.mp3', gain: 0.42, gap: 0.035 },
    win: { file: 'sfx/win.mp3', gain: 0.9, gap: 0.5 },
    death: { file: 'sfx/death.mp3', gain: 0.82, gap: 0.5 }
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
  let musicDuckGain = null;
  let musicNodes = null;
  let wantedMusic = 'menu';
  let currentDuck = 1;
  let unlocked = false;
  let unlocking = false;
  let ready = false;
  let muted = false;
  let totalPlays = 0;
  let toggleBtn = null;
  let labelEl = null;

  function loadMuted() {
    try { return localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { return false; }
  }
  function saveMuted() {
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* private mode */ }
  }

  function reflectMute() {
    if (!toggleBtn) return;
    toggleBtn.classList.toggle('muted', muted);
    toggleBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    toggleBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    toggleBtn.title = muted ? 'Sound off' : 'Sound on';
    if (labelEl) labelEl.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  }

  function setMuted(next) {
    muted = !!next;
    saveMuted();
    if (master && actx) {
      const now = actx.currentTime;
      const g = master.gain;
      try { g.cancelScheduledValues(now); } catch (e) { /* ignore */ }
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(muted ? 0 : 1, now + 0.08);
    }
    reflectMute();
  }

  function toggleMute() {
    setMuted(!muted);
    if (!muted) sfx('menuClick');
    return muted;
  }

  function preload() {
    for (const path of ALL_PATHS) {
      const p = fetch(BASE + path).then((r) => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      }).catch((err) => {
        loadErrors.push(path + ': ' + (err && err.message ? err.message : String(err)));
        return null;
      });
      rawReady.set(path, p);
    }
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
    sfxBus.gain.value = 1;
    sfxBus.connect(master);

    musicDuckGain = actx.createGain();
    musicDuckGain.gain.value = currentDuck;
    musicDuckGain.connect(master);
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
        decodeErrors.push(path + ': ' + (err && err.message ? err.message : String(err)));
      }
    }));
    ready = true;
    unlocking = false;
    applyMusic();
  }

  function unlock() {
    if (unlocked || unlocking) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      loadErrors.push('Web Audio API is not available');
      return;
    }
    unlocking = true;
    try {
      actx = new AC();
      unlocked = true;
      setupGraph();
      const resumed = actx.resume ? actx.resume() : Promise.resolve();
      if (resumed && resumed.catch) resumed.catch(() => { /* browser decides */ });
      decodeAll();
    } catch (err) {
      unlocking = false;
      unlocked = false;
      loadErrors.push('AudioContext: ' + (err && err.message ? err.message : String(err)));
    }
  }

  function onGesture() {
    if (!unlocked) unlock();
    else if (actx && actx.state === 'suspended' && actx.resume) {
      try { actx.resume(); } catch (e) { /* ignore */ }
    }
  }

  function applyMusic() {
    if (!ready || !actx) return;
    const def = MUSIC[wantedMusic];
    if (!def) return;
    if (musicNodes && musicNodes.key === wantedMusic) return;

    const now = actx.currentTime;
    const old = musicNodes;
    if (old) {
      try {
        const og = old.gain.gain;
        og.cancelScheduledValues(now);
        og.setValueAtTime(og.value, now);
        og.linearRampToValueAtTime(0, now + 0.5);
        old.src.stop(now + 0.6);
      } catch (e) { /* ignore */ }
    }
    musicNodes = null;

    const buf = buffers.get(def.file);
    if (!buf) return;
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
      musicNodes = { key: wantedMusic, src, gain };
    } catch (err) {
      decodeErrors.push('music start: ' + (err && err.message ? err.message : String(err)));
    }
  }

  function syncState(state) {
    if (typeof state !== 'string') return;
    const fight = state === 'playing' || state === 'paused';
    const want = fight ? 'fight' : 'menu';
    const duck = state === 'paused' ? 0.45 : 1;
    if (want !== wantedMusic) {
      wantedMusic = want;
      applyMusic();
    }
    if (Math.abs(duck - currentDuck) > 0.01) {
      currentDuck = duck;
      if (musicDuckGain && actx) {
        try { musicDuckGain.gain.setTargetAtTime(duck, actx.currentTime, 0.12); } catch (e) { /* ignore */ }
      } else if (musicDuckGain) {
        musicDuckGain.gain.value = duck;
      }
    }
  }

  function sfx(name, opts) {
    if (!ready || !actx || muted) return false;
    const def = SFX[name];
    if (!def) return false;
    if (actx.state === 'suspended' && actx.resume) {
      try { actx.resume(); } catch (e) { /* ignore */ }
    }
    const now = actx.currentTime;
    const gap = def.gap || 0;
    if (now - (lastPlay[name] == null ? -99 : lastPlay[name]) < gap) return false;
    const buf = buffers.get(def.file);
    if (!buf) return false;
    lastPlay[name] = now;
    try {
      const src = actx.createBufferSource();
      src.buffer = buf;
      let rate = (def.rate || 1) * (opts && opts.rate ? opts.rate : 1);
      if (def.rateVar) rate *= 1 + (Math.random() * 2 - 1) * def.rateVar;
      src.playbackRate.value = Math.max(0.5, Math.min(2, rate));
      const gain = actx.createGain();
      gain.gain.value = def.gain * (opts && opts.gain ? opts.gain : 1);
      src.connect(gain);
      gain.connect(sfxBus);
      src.start(now);
    } catch (err) {
      return false;
    }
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
      masterGain: master ? Math.round(master.gain.value * 100) / 100 : (muted ? 0 : 1),
      sfxGain: sfxBus ? Math.round(sfxBus.gain.value * 100) / 100 : 1,
      musicGain: musicDuckGain ? Math.round(musicDuckGain.gain.value * 100) / 100 : 1,
      trackGain: musicNodes ? Math.round(musicNodes.gain.gain.value * 1000) / 1000 : 0,
      loaded: buffers.size,
      totalFiles: ALL_PATHS.length,
      loadErrors: loadErrors.slice(),
      decodeErrors: decodeErrors.slice(),
      totalPlays,
      plays: Object.assign({}, plays)
    };
  }

  function init() {
    muted = loadMuted();
    toggleBtn = document.getElementById('audioToggle');
    labelEl = toggleBtn ? toggleBtn.querySelector('.audio-toggle-label') : null;
    reflectMute();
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
    preload();
  }

  IB.Audio = {
    unlock,
    syncState,
    sfx,
    toggleMute,
    isMuted: () => muted,
    state
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
