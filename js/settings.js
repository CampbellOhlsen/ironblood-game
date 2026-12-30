/**
 * @file IRONBLOOD - settings.js
 * Fixed tuning constants used by the simulation and drawing code.
 * Values are frozen defaults. Nothing here reads or writes storage.
 */
(function () {
  'use strict';
  const IB = (window.IB = window.IB || {});
  function freezeTune(table) { return Object.freeze(table); }
  IB.Tune = freezeTune({
    'boss.transformations': true,
    'charge.orbSize': 0,
    'charge.glowStrength': 1,
    'charge.glowOpacity': 1,
    'charge.tintColor': '#ffffff',
    'charge.edgeBrightness': 1,
    'charge.flashStrength': 1,
    'charge.readyFlash': 1,
    'charge.readyFlashMs': 220,
    'charge.particles': true,
    'charge.particleSize': 1,
    'charge.particleSpeed': 1,
    'charge.particleCount': 18,
    'charge.particleLife': .8,
    'charge.particleColor': '#ffffff',
    'charge.time': 1,
    'charge.fullWindow': 4,
    'charge.flashStart': 2,
    'markers.hitColor': '#ffffff',
    'markers.telegraphColor': '#ffffff',
    'markers.dangerColor': '#ffffff',
    'markers.blockColor': '#ffffff',
    'markers.shadowOpacity': 1,
    'markers.shadowSize': 1,
    'fx.trailColor': '#ffffff',
    'fx.trailSize': 1,
    'fx.hitSparkColor': '#ff8a3d',
    'fx.hitSparkSize': 1,
    'fx.deathBurstColor': '#ffffff',
    'fx.deathBurstSize': 1,
    'fx.bloodColor': '#ffffff',
    'fx.bloodSize': 1,
    'fx.dustColor': '#8b7862',
    'fx.dustSize': 1,
    'fx.dustOpacity': .38,
    'fx.pickupColor': '#b7ff5a',
    'fx.pickupSize': 1,
    'fx.levelUpColor': '#ffffff',
    'fx.levelUpSize': 1,
    'fx.screenFlash': 1,
    'projectile.height': 1,
    'projectile.shadowSize': 1,
    'projectile.speed': 1,
    'projectile.size': 1,
    'camera.height': 0,
    'camera.zoom': 1,
    'camera.shake': 1,
    'scene.floorBrightness': 1,
    'speed.player': 1,
    'speed.dash': 1,
    'speed.dashDuration': 1,
    'speed.attackWindup': 1,
    'speed.enemy': 1,
    'speed.boss': 1,
    'spawn.timing': 1
  });
})();
