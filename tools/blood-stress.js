/* IRONBLOOD blood-on stress check.
   In-page, repeatable: load this file in the page (console, Playwright
   addScriptTag or page.evaluate(source)), then call
   IB.bloodStressCheck({ label, enemies, total, players, hitsPerFrame, frames, bossIndex, wave })
   It runs real updateGame(1/60) + render() frames with blood ON, spawns many
   blood hits at once on live enemies, and returns loop time stats and heap. */
(function (root) {
  'use strict';
  function mb(v) { return v == null ? null : Math.round(v / 104857.6) / 10; }
  function percentile(sorted, p) {
    if (!sorted.length) return 0;
    const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
    return sorted[i];
  }
  function heapNow() {
    const m = root.performance && root.performance.memory;
    if (!m) return null;
    return mb(m.usedJSHeapSize);
  }
  function setupScene(cfg) {
    if (root.hideAllOverlays) root.hideAllOverlays();
    if (root.hideControlsIntro) root.hideControlsIntro(false);
    save.blood = true;
    net.mode = 'solo'; net.pvp = false;
    if (typeof boss !== 'undefined') boss = null;
    game.state = 'playing';
    game.paused = false;
    game.practice = null;
    game.arena = 0;
    game.arenaIntroActive = false;
    game.roundIndex = cfg.bossIndex;
    game.cycle = cfg.cycle;
    game.stageWave = cfg.wave;
    game.stageActive = true;
    game.stageClearT = 0;
    game.upgradeKind = '';
    const nP = cfg.players;
    players = [];
    for (let i = 0; i < nP; i++) {
      const p = createPlayer(i, i, i === 0, i === 0 ? save.class : ['bjorn', 'halvar', 'astrid', 'sigrun'][i % 4]);
      if (i === 0 && root.prepareSoloStartPlayer) prepareSoloStartPlayer(p);
      else if (root.prepareOtherStartPlayer) prepareOtherStartPlayer(p);
      p.x = 520 + i * 80; p.y = 540 + (i % 2) * 34;
      p.hp = p.maxHp = 1e9; p.dead = false; p.hurtInvuln = 999; p.attack = null;
      players.push(p);
    }
    enemies = [];
    const count = cfg.enemies;
    for (let i = 0; i < count; i++) {
      const col = i % 6, row = Math.floor(i / 6);
      const x = 300 + col * 135 + (row % 2 ? 28 : 0);
      const y = 360 + row * 66;
      const e = createEnemy(i % 5 === 0 ? 'ranged' : 'melee', x, y, cfg.bossIndex, null, cfg.wave);
      e.freezeT = 999; e.cd = 999; e.state = 'idle'; e.stateT = 0; e.spawnT = 0;
      e.x = x; e.y = y; e.hp = e.maxHp = 1e9;
      enemies.push(e);
    }
    game.stageTotal = cfg.total;
    game.stageKilled = 0;
    game.stageScheduledLeft = Math.max(0, cfg.total - count);
    game.stageRespawnsLeft = 0;
    game.stageSpawnT = 9999;
    clearBlood();
  }
  root.IB = root.IB || {};
  root.IB.bloodStressCheck = function (opts) {
    const cfg = Object.assign({ label: 'stress', enemies: 24, total: 89, players: 1, hitsPerFrame: 8, hitsEvery: 30, frames: 1800, bossIndex: 9, wave: 2, cycle: 1 }, opts || {});
    cfg.wave = Math.max(0, Math.min(2, cfg.wave | 0));
    cfg.bossIndex = Math.max(0, Math.min(9, cfg.bossIndex | 0));
    cfg.playerCount = Math.max(1, Math.min(4, cfg.players | 0));
    cfg.players = cfg.playerCount;
    setupScene(cfg);
    const timings = new Float64Array(cfg.frames);
    let maxDrops = 0, maxGround = 0, maxGroundEver = 0;
    const heaps = [];
    const heapStart = heapNow();
    cfg.hitsEvery = Math.max(1, cfg.hitsEvery | 0);
    for (let f = 0; f < cfg.frames; f++) {
      for (let h = 0; f % cfg.hitsEvery === 0 && h < cfg.hitsPerFrame; h++) {
        const e = enemies[(f * cfg.hitsPerFrame + h) % enemies.length];
        if (!e) continue;
        const heavy = (f + h) % 4 === 0;
        spawnBlood(e.x + Math.sin(f + h) * 6, e.y - 52, (f * 0.7 + h * 1.9) % 6.283, {
          dmg: heavy ? 58 : 27, heavy: heavy, crit: (f + h) % 5 === 0,
          kind: (f + h) % 11 === 0 ? 'boss' : 'foe', ax: e.x, ay: e.y
        });
      }
      const t0 = root.performance.now();
      updateGame(1 / 60);
      render();
      timings[f] = root.performance.now() - t0;
      let drops = 0;
      for (let i = 0; i < BLOOD_POOL.length; i++) if (BLOOD_POOL[i].on) drops++;
      if (drops > maxDrops) maxDrops = drops;
      if (GROUND_BLOOD_STATE.alive > maxGroundEver) maxGroundEver = GROUND_BLOOD_STATE.alive;
      if (GROUND_BLOOD_STATE.alive > maxGround) maxGround = GROUND_BLOOD_STATE.alive;
      if (f % Math.max(1, Math.floor(cfg.frames / 8)) === 0) heaps.push(heapNow());
    }
    heaps.push(heapNow());
    const sorted = Array.from(timings).sort((a, b) => a - b);
    let sum = 0, over16 = 0, max = 0;
    for (let i = 0; i < timings.length; i++) {
      sum += timings[i];
      if (timings[i] > 16) over16++;
      if (timings[i] > max) max = timings[i];
    }
    const activeDrops = BLOOD_POOL.reduce((n, d) => n + (d.on ? 1 : 0), 0);
    return {
      label: cfg.label, enemies: cfg.enemies, total: cfg.total, players: players.length, frames: cfg.frames,
      blood: !!save.blood, pool: BLOOD_POOL.length, groundPool: GROUND_BLOOD.length,
      avgMs: Math.round(sum / timings.length * 1000) / 1000,
      p95Ms: Math.round(percentile(sorted, 0.95) * 1000) / 1000,
      p99Ms: Math.round(percentile(sorted, 0.99) * 1000) / 1000,
      maxMs: Math.round(max * 1000) / 1000,
      over16, maxDrops, maxGround: maxGroundEver, groundAliveEnd: GROUND_BLOOD_STATE.alive, activeDropsEnd: activeDrops,
      heapStartMB: heapStart, heapEndMB: heapNow(), heapSamplesMB: heaps
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
