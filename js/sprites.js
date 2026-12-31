/**
 * @file IRONBLOOD - character sprite art.
 * Real pixel-art sprites replace the code-drawn fighters when their sheet loads.
 * Source packs, authors and licences are listed in CREDITS.md.
 * If a sheet is missing or fails to load, the original vector draw is used.
 * Publishes IB.Sprites.
 */
(function () {
  'use strict';
  var IB = window.IB = window.IB || {};
  var FS = (IB.Core && IB.Core.FIGHTER_SCALE) || 0.85;
  var DATA = {"bjorn":{"sheet":"assets/sprites/bjorn.png","cw":74,"ch":54,"ax":43.0,"ay":52,"s":3.22,"anims":{"idle":{"start":0,"n":8,"fps":8,"loop":true},"run":{"start":8,"n":8,"fps":12,"loop":true},"attack1":{"start":16,"n":4,"fps":12,"loop":false},"attack2":{"start":20,"n":4,"fps":12,"loop":false},"attack3":{"start":24,"n":4,"fps":12,"loop":false},"hit":{"start":28,"n":4,"fps":14,"loop":false},"death":{"start":32,"n":6,"fps":12,"loop":false}}},"astrid":{"sheet":"assets/sprites/astrid.png","cw":95,"ch":70,"ax":44.0,"ay":68,"s":3.143,"anims":{"idle":{"start":0,"n":8,"fps":8,"loop":true},"run":{"start":8,"n":8,"fps":12,"loop":true},"attack1":{"start":16,"n":5,"fps":12,"loop":false,"frames":[16,25,27,28,30]},"attack2":{"start":21,"n":5,"fps":12,"loop":false,"frames":[17,25,27,29,31]},"attack3":{"start":26,"n":7,"fps":12,"loop":false,"frames":[16,17,25,27,28,29,30]},"hit":{"start":33,"n":3,"fps":14,"loop":false},"death":{"start":36,"n":8,"fps":12,"loop":false}}},"halvar":{"sheet":"assets/sprites/halvar.png","cw":121,"ch":75,"ax":53.0,"ay":73,"s":3.474,"anims":{"idle":{"start":0,"n":10,"fps":8,"loop":true},"run":{"start":10,"n":6,"fps":12,"loop":true},"attack1":{"start":16,"n":4,"fps":12,"loop":false},"attack2":{"start":20,"n":4,"fps":12,"loop":false},"attack3":{"start":24,"n":5,"fps":12,"loop":false},"hit":{"start":29,"n":3,"fps":14,"loop":false},"death":{"start":32,"n":9,"fps":12,"loop":false}}},"sigrun":{"sheet":"assets/sprites/sigrun.png","cw":90,"ch":65,"ax":39.0,"ay":63,"s":3.385,"anims":{"idle":{"start":0,"n":11,"fps":8,"loop":true},"run":{"start":11,"n":8,"fps":12,"loop":true},"attack1":{"start":19,"n":6,"fps":12,"loop":false},"attack2":{"start":25,"n":6,"fps":12,"loop":false},"attack3":{"start":31,"n":6,"fps":12,"loop":false},"hit":{"start":37,"n":4,"fps":14,"loop":false},"death":{"start":41,"n":9,"fps":12,"loop":false}}},"skarn":{"sheet":"assets/sprites/skarn.png","cw":60,"ch":162,"ax":26.5,"ay":67,"s":3.926,"anims":{"idle":{"start":0,"n":6,"fps":8,"loop":true},"run":{"start":6,"n":6,"fps":11,"loop":true},"attack":{"start":12,"n":4,"fps":8,"loop":false},"death":{"start":16,"n":4,"fps":6,"loop":false}}},"syldr":{"sheet":"assets/sprites/syldr.png","cw":92,"ch":70,"ax":26.5,"ay":68,"s":3.057,"anims":{"idle":{"start":0,"n":10,"fps":8,"loop":true},"run":{"start":10,"n":8,"fps":11,"loop":true},"attack":{"start":18,"n":13,"fps":11,"loop":false},"hit":{"start":31,"n":3,"fps":14,"loop":false},"death":{"start":34,"n":18,"fps":10,"loop":false}}},"vargr":{"sheet":"assets/sprites/vargr.png","cw":49,"ch":30,"ax":20.5,"ay":28,"s":6.087,"anims":{"idle":{"start":0,"n":4,"fps":8,"loop":true},"run":{"start":4,"n":6,"fps":13,"loop":true},"attack":{"start":10,"n":7,"fps":12,"loop":false},"hit":{"start":17,"n":4,"fps":14,"loop":false},"death":{"start":21,"n":8,"fps":10,"loop":false}}},"fafnir":{"sheet":"assets/sprites/fafnir.png","cw":124,"ch":59,"ax":82.0,"ay":57,"s":4.7,"anims":{"idle":{"start":0,"n":6,"fps":7,"loop":true},"run":{"start":6,"n":8,"fps":10,"loop":true},"attack":{"start":14,"n":7,"fps":9,"loop":false},"death":{"start":21,"n":6,"fps":5,"loop":true}}},"mordred":{"sheet":"assets/sprites/mordred.png","cw":109,"ch":72,"ax":63.5,"ay":70,"s":3.481,"anims":{"idle":{"start":0,"n":8,"fps":8,"loop":true},"run":{"start":8,"n":8,"fps":11,"loop":true},"attack1":{"start":16,"n":4,"fps":10,"loop":false},"attack2":{"start":20,"n":4,"fps":10,"loop":false},"attack3":{"start":24,"n":4,"fps":10,"loop":false},"hit":{"start":28,"n":4,"fps":14,"loop":false},"death":{"start":32,"n":6,"fps":10,"loop":false}}},"ran":{"sheet":"assets/sprites/ran.png","cw":89,"ch":51,"ax":30.5,"ay":49,"s":4.526,"anims":{"idle":{"start":0,"n":8,"fps":8,"loop":true},"run":{"start":8,"n":10,"fps":12,"loop":true},"attack":{"start":18,"n":7,"fps":9,"loop":false},"hit":{"start":25,"n":7,"fps":14,"loop":false},"death":{"start":32,"n":14,"fps":14,"loop":false}}},"eirvig":{"sheet":"assets/sprites/eirvig.png","cw":100,"ch":117,"ax":50.0,"ay":110,"s":1.963,"anims":{"idle":{"start":0,"n":8,"fps":7,"loop":true},"run":{"start":8,"n":8,"fps":11,"loop":true},"attack":{"start":16,"n":3,"fps":8,"loop":false},"death":{"start":19,"n":8,"fps":5,"loop":true}}},"ironblood":{"sheet":"assets/sprites/ironblood.png","cw":177,"ch":172,"ax":80.0,"ay":126,"s":2.194,"anims":{"idle":{"start":0,"n":6,"fps":7,"loop":true},"run":{"start":6,"n":6,"fps":10,"loop":true},"attack":{"start":12,"n":8,"fps":9,"loop":false},"death":{"start":20,"n":6,"fps":4,"loop":true}}},"hrimgrim":{"anims":{"idle":{"start":0,"n":6,"fps":8,"loop":true},"run":{"start":6,"n":10,"fps":11,"loop":true},"attack":{"start":16,"n":14,"fps":11,"loop":false},"hit":{"start":30,"n":7,"fps":14,"loop":false},"death":{"start":37,"n":16,"fps":10,"loop":false}},"sheet":"assets/sprites/hrimgrim.png","cw":188,"ch":100,"ax":94.5,"ay":95,"s":2.565,"frames":53,"idleH":92,"targetH":236},"nidhogg":{"anims":{"idle":{"start":0,"n":15,"fps":7,"loop":true},"run":{"start":15,"n":12,"fps":10,"loop":true},"attack":{"start":27,"n":7,"fps":10,"loop":false},"hit":{"start":34,"n":5,"fps":14,"loop":false},"death":{"start":39,"n":11,"fps":9,"loop":false}},"sheet":"assets/sprites/nidhogg.png","cw":138,"ch":71,"ax":42.0,"ay":69,"s":4.469,"frames":50,"idleH":64,"targetH":286}};
  var PLAYER_IDS = ['bjorn', 'astrid', 'halvar', 'sigrun'];
  var images = {}, loaded = {};
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  var HEX6 = /^#[0-9a-f]{6}$/i;
  function tuneNum(key, def) {
    var T = IB.Tune || {};
    var v = T[key];
    return typeof v === 'number' && isFinite(v) ? v : def;
  }
  Object.keys(DATA).forEach(function (id) {
    var img = new Image();
    img.onload = function () { loaded[id] = true; };
    img.onerror = function () { loaded[id] = false; };
    img.src = DATA[id].sheet;
    images[id] = img;
    // Precompute the multi-attack variants once instead of filtering every cast.
    DATA[id].atkVariants = ['attack1', 'attack2', 'attack3'].filter(function (k) { return !!DATA[id].anims[k]; });
  });
  function ok(id) { return loaded[id] === true && images[id] && images[id].naturalWidth > 0; }
  function playerId(p) {
    // The chosen class decides the sprite; slot order is only the fallback.
    var cid = p && p.classId;
    if (cid && DATA[cid] && PLAYER_IDS.indexOf(cid) !== -1) return cid;
    return PLAYER_IDS[(p.slot | 0) & 3];
  }

  function frameAt(a, idx) {
    // Some attack animations list explicit sheet frames (e.g. the spear thrust skips baked slash arcs).
    if (a.frames) return a.frames[Math.min(idx, a.frames.length - 1)];
    return a.start + idx;
  }
  function blit(c, id, a, idx, frameImg) {
    var d = DATA[id], img = frameImg || images[id];
    var sy = frameImg ? 0 : frameAt(a, idx) * d.ch;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, 0, sy, d.cw, d.ch, -d.ax * d.s, -d.ay * d.s, d.cw * d.s, d.ch * d.s);
  }
  // Some attack frames of Halvar and Sigrun have a plain white slash arc baked
  // into the sheet at a fixed screen angle. The real swing now lives on the
  // arena floor plane (Art.drawPlayerAttack along the aim angle), so the baked
  // arc would point the wrong way. Clear those slash pixels from the frame so
  // the body pose remains and the visible swing is the floor-aligned one that
  // matches the hit shape.
  var ATTACK_SLASH = {
    halvar: { minWhite: 150 },
    sigrun: { minWhite: 250 }
  };
  var cleanedFrames = {};
  function isSlashPixel(r, g, b) {
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return mn > 140 && mx - mn < 80;
  }
  function sheetFrameCanvas(id, f) {
    var d = DATA[id];
    var cv = document.createElement('canvas'); cv.width = d.cw; cv.height = d.ch;
    var g = cv.getContext('2d');
    if (!g) return null;
    g.drawImage(images[id], 0, f * d.ch, d.cw, d.ch, 0, 0, d.cw, d.ch);
    var data;
    try { data = g.getImageData(0, 0, d.cw, d.ch); } catch (err) { return null; }
    return { cv: cv, g: g, data: data };
  }
  function countSlashPixels(px) {
    var i, n = 0;
    for (i = 0; i < px.length; i += 4) {
      if (px[i + 3] > 100 && isSlashPixel(px[i], px[i + 1], px[i + 2])) n++;
    }
    return n;
  }
  function eraseSlashPixels(px) {
    for (var i = 0; i < px.length; i += 4) {
      if (px[i + 3] <= 100 || !isSlashPixel(px[i], px[i + 1], px[i + 2])) continue;
      px[i + 3] = 0;
    }
  }
  function cleanedAttackFrame(id, a, idx) {
    var cfg = ATTACK_SLASH[id];
    if (!cfg || !ok(id)) return null;
    var f = frameAt(a, idx), key = id + ':' + f;
    if (key in cleanedFrames) return cleanedFrames[key];
    cleanedFrames[key] = null;
    var fr = sheetFrameCanvas(id, f);
    if (!fr) return null;
    var px = fr.data.data;
    if (countSlashPixels(px) < cfg.minWhite) return null;
    eraseSlashPixels(px);
    try { fr.g.putImageData(fr.data, 0, 0); } catch (err) { return null; }
    cleanedFrames[key] = fr.cv;
    return fr.cv;
  }
  // Fafnir's attack frames have an orange breath flame baked into the sheet.
  // Recolour only those flame pixels to his deep red, so the attack art matches
  // his red effects and ground markers; the body art is unchanged.
  var flameFrames = {};
  // Every sheet colour with R >= 225 in this sheet belongs to the baked flame
  // (the body art tops out at R 219), so this catches all four flame tones.
  function isFlamePixel(r, g, b) {
    return r >= 225 && r > g;
  }
  function fafnirFlameFrame(a, idx) {
    if (!ok('fafnir')) return null;
    var f = frameAt(a, idx), key = 'fafnir:' + f;
    if (key in flameFrames) return flameFrames[key];
    flameFrames[key] = null;
    var fr = sheetFrameCanvas('fafnir', f);
    if (!fr) return null;
    var px = fr.data.data, i, n = 0;
    // One pass: recolour each flame pixel and count it. No flame pixels means
    // no tinted frame (null is cached too).
    for (i = 0; i < px.length; i += 4) {
      if (px[i + 3] <= 100) continue;
      var r = px[i], gg = px[i + 1], b = px[i + 2];
      if (!isFlamePixel(r, gg, b)) continue;
      px[i] = Math.min(255, Math.round(r * 0.94));
      px[i + 1] = Math.round(gg * 0.34);
      px[i + 2] = Math.min(110, Math.round(b * 0.5 + 15));
      n++;
    }
    if (!n) return null;
    try { fr.g.putImageData(fr.data, 0, 0); } catch (err) { return null; }
    flameFrames[key] = fr.cv;
    return fr.cv;
  }
  function flash(c, id, a, idx, k) {
    // cheap additive redraw of the same frame; no canvas filters
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = k;
    blit(c, id, a, idx);
    c.restore();
  }

  // ---- charge tint: tint the sprite itself, with no pose or stance change.
  // Each cached tint copy is the exact same frame with its own pixels
  // multiplied by the weapon colour, so every highlight and shadow of the
  // sprite stays readable. The copy is added over the normal sprite with
  // 'lighter', so brightness and colour grow with the charge instead of
  // replacing the sprite with a flat silhouette. A soft outer glow and a
  // cached colour rim draw only around the edge of the sprite, so the build-up
  // and ready state are clearly visible without washing out the class art.
  // In the last 2 s of the ready window the sprite and glow flash hard
  // between white-hot and dim as a warning.
  var tintCache = {};
  var rimCache = {};
  // Bound the per-frame charge tint/rim canvases; old entries are released.
  function cacheStore(store, key, val, limit) {
    if (!(key in store)) {
      var keys = Object.keys(store);
      if (keys.length >= limit) {
        var old = keys[0], cv = store[old];
        if (cv && cv.tagName === 'CANVAS') { try { cv.width = 0; cv.height = 0; } catch (e) { /* ignore */ } }
        delete store[old];
      }
    }
    store[key] = val;
    return val;
  }
  function tintRgba(hex, a) {
    var h = String(hex || '#ffffff');
    if (!/^#[0-9a-f]{6}$/i.test(h)) return 'rgba(255,255,255,' + (a || 0) + ')';
    return 'rgba(' + parseInt(h.slice(1, 3), 16) + ',' + parseInt(h.slice(3, 5), 16) + ',' + parseInt(h.slice(5, 7), 16) + ',' + (a || 0) + ')';
  }
  function tintableColor(color) {
    return !!(color && color.toLowerCase() !== '#ffffff' && HEX6.test(color));
  }
  function multiplyTintPixels(g, d, color) {
    // Multiply each opaque pixel by the weapon colour, keeping alpha and
    // all of the frame's own light and dark shading.
    try {
      var im = g.getImageData(0, 0, d.cw, d.ch), px = im.data;
      var cr = parseInt(color.slice(1, 3), 16) / 255;
      var cg = parseInt(color.slice(3, 5), 16) / 255;
      var cb = parseInt(color.slice(5, 7), 16) / 255;
      for (var i = 0; i < px.length; i += 4) {
        if (px[i + 3]) {
          px[i] = Math.round(px[i] * cr); px[i + 1] = Math.round(px[i + 1] * cg); px[i + 2] = Math.round(px[i + 2] * cb);
        }
      }
      g.putImageData(im, 0, 0);
    } catch (err) { /* tainted canvas: keep the plain frame copy */ }
  }
  function chargeTintFrame(id, frameImg, f, color) {
    var d = DATA[id];
    if (!d) return null;
    var key = id + ':' + (frameImg ? 'c' : 'r') + f + ':' + (color || 'w');
    if (key in tintCache) return tintCache[key];
    var cv = document.createElement('canvas');
    cv.width = d.cw; cv.height = d.ch;
    var g = cv.getContext('2d');
    if (!g) return null;
    g.imageSmoothingEnabled = false;
    if (frameImg) g.drawImage(frameImg, 0, 0);
    else g.drawImage(images[id], 0, f * d.ch, d.cw, d.ch, 0, 0, d.cw, d.ch);
    if (tintableColor(color)) multiplyTintPixels(g, d, color);
    return cacheStore(tintCache, key, cv, 400);
  }
  // A cached rim copy: the tinted frame shifted in 8 directions, with the
  // original silhouette punched out, so only an outline outside the sprite is
  // drawn. The radius is a whole source-pixel step (1..3), which keeps the
  // cache small and lets the outline grow and flash with the charge.
  function chargeRimFrame(id, frameImg, f, color, radius) {
    var d = DATA[id];
    if (!d) return null;
    var r = Math.max(1, Math.min(5, Math.round(radius || 1)));
    var key = id + ':' + (frameImg ? 'c' : 'r') + f + ':' + (color || 'w') + ':' + r;
    if (key in rimCache) return rimCache[key];
    var base = chargeTintFrame(id, frameImg, f, color);
    if (!base) return null;
    var cv = document.createElement('canvas');
    cv.width = d.cw; cv.height = d.ch;
    var g = cv.getContext('2d');
    if (!g) return null;
    g.imageSmoothingEnabled = false;
    for (var e = 0; e < 8; e++) {
      var ea = e * Math.PI / 4;
      g.drawImage(base, Math.round(Math.cos(ea) * r), Math.round(Math.sin(ea) * r));
    }
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(base, 0, 0);
    g.globalCompositeOperation = 'source-over';
    return cacheStore(rimCache, key, cv, 400);
  }
  function chargePalette(chg) {
    var pal = chg.pal || {};
    return { col: pal.col || '#ffffff', hot: pal.hot || '#ffffff' };
  }
  function chargeWarnLevels(chg, flashS, strength) {
    // Last seconds of the ready window: hard 5 Hz flash between white-hot and dim.
    var fk = Math.min(1, flashS);
    var colA, hotA, rimA, rimPx, orbA, orbR;
    colA = chg.flash ? fk : .06;
    hotA = chg.flash ? .78 * fk : .01;
    rimA = chg.flash ? fk : .02;
    rimPx = chg.flash ? 3.2 : .5;
    orbA = (chg.flash ? .9 : .05) * fk;
    orbR = (chg.flash ? .55 : .32) * strength;
    return { colA: colA, hotA: hotA, rimA: rimA, rimPx: rimPx, orbA: orbA, orbR: orbR };
  }
  function chargeReadyLevels(chg) {
    var pu = chg.pulse || 0;
    var colA, hotA, rimA, rimPx, orbA, orbR;
    colA = .55 + .10 * pu;
    hotA = .18 + .10 * pu;
    rimA = .62 + .10 * pu;
    rimPx = 1.7 + .5 * pu;
    orbA = .55 + .12 * pu;
    orbR = .48 + .06 * pu;
    return { colA: colA, hotA: hotA, rimA: rimA, rimPx: rimPx, orbA: orbA, orbR: orbR };
  }
  function chargeBuildLevels(k) {
    var colA, hotA, rimA, rimPx, orbA, orbR;
    colA = .14 + .34 * k;
    hotA = .03 + .13 * k * k;
    rimA = .30 + .32 * k;
    rimPx = .6 + 1.3 * k;
    orbA = .20 + .35 * k;
    orbR = .42 + .12 * k;
    return { colA: colA, hotA: hotA, rimA: rimA, rimPx: rimPx, orbA: orbA, orbR: orbR };
  }
  function chargeLevels(chg, strength, edge, opacity, flashS) {
    var k = clamp(chg.k || 0, 0, 1);
    var out;
    if (chg.warn) out = chargeWarnLevels(chg, flashS, strength);
    else if (chg.ready) out = chargeReadyLevels(chg);
    else out = chargeBuildLevels(k);
    out.colA = Math.min(1, out.colA * opacity);
    out.hotA = Math.min(1, out.hotA * opacity * edge);
    out.rimA = Math.min(1, out.rimA * opacity * edge);
    out.rimPx = Math.max(.5, out.rimPx * strength * (.75 + .25 * edge));
    out.orbA = Math.min(1, out.orbA * opacity);
    return out;
  }
  function drawChargeOrb(c, d, gx, gy, orb, orbR, orbA, strength, col, hot, baseAlpha) {
    var gr = Math.max(d.cw, d.ch) * d.s * orbR * orb;
    var grad = c.createRadialGradient(gx, gy, gr * .10, gx, gy, gr);
    grad.addColorStop(0, tintRgba(col, Math.min(1, orbA * .92)));
    grad.addColorStop(.38, tintRgba(hot, Math.min(1, orbA * .58)));
    grad.addColorStop(.72, tintRgba(col, Math.min(1, orbA * .32)));
    grad.addColorStop(1, tintRgba(col, 0));
    c.globalAlpha = baseAlpha;
    c.fillStyle = grad;
    c.beginPath(); c.ellipse(gx, gy, gr, gr * .88, 0, 0, Math.PI * 2); c.fill();
  }
  function drawChargeLayers(c, frames, lv, baseAlpha, ox, oy, dw, dh) {
    // Colour rim outside the silhouette, then the toned-down body tint on top.
    if (frames.rimCv && lv.rimA > 0) {
      c.globalAlpha = baseAlpha * lv.rimA;
      c.drawImage(frames.rimCv, ox, oy, dw, dh);
    }
    if (frames.colCv && lv.colA > 0) {
      c.globalAlpha = baseAlpha * lv.colA;
      c.drawImage(frames.colCv, ox, oy, dw, dh);
    }
    if (frames.hotCv && lv.hotA > 0) {
      c.globalAlpha = baseAlpha * lv.hotA;
      c.drawImage(frames.hotCv, ox, oy, dw, dh);
    }
  }
  function chargeTargetReady(d, chg) {
    return !!d && !!chg;
  }
  function drawReadyLayers(c, rfRim, rfWarm, rfCol, baseAlpha, rf, ox, oy, dw, dh) {
    if (rfRim) {
      c.globalAlpha = baseAlpha * Math.min(1, rf * .95);
      c.drawImage(rfRim, ox, oy, dw, dh);
    }
    if (rfWarm) {
      c.globalAlpha = baseAlpha * Math.min(1, rf * .5);
      c.drawImage(rfWarm, ox, oy, dw, dh);
    }
    if (rfCol) {
      c.globalAlpha = baseAlpha * Math.min(1, rf * .72);
      c.drawImage(rfCol, ox, oy, dw, dh);
    }
  }
  function drawChargeTint(c, id, frameImg, f, chg) {
    var d = DATA[id];
    if (!chargeTargetReady(d, chg)) return;
    var tn = tuneNum;
    var pal = chargePalette(chg), col = pal.col, hot = pal.hot;
    var opacity = Math.max(0, tn('charge.glowOpacity', 1));
    var strength = Math.max(0, tn('charge.glowStrength', 1));
    var edge = Math.max(0, tn('charge.edgeBrightness', 1));
    var flashS = Math.max(0, tn('charge.flashStrength', 1));
    var orb = Math.max(0, tn('charge.orbSize', 0));
    var lv = chargeLevels(chg, strength, edge, opacity, flashS);
    var colA = lv.colA, hotA = lv.hotA, rimA = lv.rimA, rimPx = lv.rimPx, orbA = lv.orbA, orbR = lv.orbR;
    var baseAlpha = c.globalAlpha;
    var colCv = chargeTintFrame(id, frameImg, f, col);
    var hotCv = chargeTintFrame(id, frameImg, f, hot);
    var rimCv = chargeRimFrame(id, frameImg, f, col, rimPx);
    c.save();
    c.imageSmoothingEnabled = false;
    c.globalCompositeOperation = 'lighter';
    var gx = (d.cw * 0.5 - d.ax) * d.s, gy = (d.ch * 0.5 - d.ay) * d.s;
    // Optional big orb: off by default (orbSize 0); the slider adds it back.
    if (orb > 0 && orbA > 0 && strength > 0) {
      drawChargeOrb(c, d, gx, gy, orb, orbR, orbA, strength, col, hot, baseAlpha);
    }
    var ox = -d.ax * d.s, oy = -d.ay * d.s, dw = d.cw * d.s, dh = d.ch * d.s;
    drawChargeLayers(c, { rimCv: rimCv, colCv: colCv, hotCv: hotCv }, lv, baseAlpha, ox, oy, dw, dh);
    var rf = Math.max(0, chg.readyFlash || 0);
    if (rf > 0) {
      // Ready moment: one quick bright pulse on the sprite itself in the weapon
      // colour: a thicker rim and white-hot/colour tint over the same frame.
      // No pose change, no ground ring, no big orb.
      var rfl = Math.min(1, rf);
      var rfPx = Math.max(2, Math.min(5, Math.round(2 + 2 * rfl)));
      var rfRim = chargeRimFrame(id, frameImg, f, col, rfPx);
      var rfCol = chargeTintFrame(id, frameImg, f, hot);
      var rfWarm = chargeTintFrame(id, frameImg, f, col);
      drawReadyLayers(c, rfRim, rfWarm, rfCol, baseAlpha, rf, ox, oy, dw, dh);
    }
    c.restore();
  }

  function playerAttackFrame(d, at) {
    var kind = at.type === 2 ? 'attack3' : (at.type === 1 ? 'attack2' : 'attack1');
    var a = d.anims[kind] || d.anims.attack1 || d.anims.idle;
    // Frame timing follows the weapon attack: wind-up frames over hitAt, a
    // fast strike that lands at hitAt, then the recovery frames.
    var hitAt = Math.max(0.02, at.hitAt || at.dur * 0.35), dur = Math.max(hitAt + 0.02, at.dur);
    var u = at.t < hitAt ? (at.t / hitAt) * 0.55 : 0.55 + 0.45 * (1 - Math.pow(1 - clamp((at.t - hitAt) / (dur - hitAt), 0, 1), 3));
    return { a: a, idx: Math.min(a.n - 1, Math.floor(clamp(u, 0, 0.999) * a.n)) };
  }
  function animOr(anims, key, fallback) {
    return anims[key] || anims[fallback];
  }
  function playerPose(d, p, t) {
    if (p.dead) {
      var da = animOr(d.anims, 'death', 'idle');
      return { a: da, idx: Math.min(da.n - 1, Math.floor(clamp(p.deathT / 0.62, 0, 1) * da.n)) };
    }
    if (p.attack) return playerAttackFrame(d, p.attack);
    if (p.hurtInvuln > 0.74 && d.anims.hit) {
      var ha = d.anims.hit;
      return { a: ha, idx: Math.min(ha.n - 1, Math.floor(clamp((1 - p.hurtInvuln) / 0.26, 0, 1) * ha.n)) };
    }
    if (p.moving) {
      var ra = animOr(d.anims, 'run', 'idle');
      return { a: ra, idx: Math.floor(p.walkT * (ra.fps || 12)) % ra.n };
    }
    var ia = d.anims.idle;
    return { a: ia, idx: Math.floor(t * (ia.fps || 8) + (p.slot | 0) * 2.3) % ia.n };
  }
  function playerTurn(p) {
    // 8-way facing on the side-view sheet: mirror left/right only. Facing the
    // camera or turning away widens the shoulders a little and changes height;
    // diagonals lean into the walk. The model is never flipped upside down.
    var fa = p.faceAng == null ? (p.faceX < 0 ? Math.PI : 0) : p.faceAng;
    var fdx = Math.cos(fa), fdy = Math.sin(fa), turn = 1 - Math.abs(fdx);
    var down = Math.max(0, fdy), up = Math.max(0, -fdy);
    // toward the camera: wider and taller (front view); away: slimmer and shorter (back view)
    var wid = 1 + 0.30 * turn * down - 0.10 * turn * up;
    var hgt = 1 + 0.10 * turn * down - 0.14 * turn * up;
    var lean = -0.10 * Math.abs(fdx) * Math.abs(fdy);
    return { wid: wid, hgt: hgt, lean: lean };
  }
  function drawPlayer(c, p, t, chg) {
    var id = playerId(p);
    if (!ok(id)) return false;
    if (!chg && IB.Draw && IB.Draw.chargeStateFor) chg = IB.Draw.chargeStateFor(p, t);
    var d = DATA[id];
    var pose = playerPose(d, p, t), a = pose.a, idx = pose.idx;
    c.save();
    c.scale(FS, FS);
    var tr = playerTurn(p);
    c.scale(p.faceX || 1, 1);
    c.transform(tr.wid, 0, tr.lean, tr.hgt, 0, 0);
    var tint = p.attack ? cleanedAttackFrame(id, a, idx) : null;
    var f = frameAt(a, idx);
    blit(c, id, a, idx, tint);
    // The charge tint goes on the same frame: no crouch, no glow pose, no
    // scale or stance change. Hurt flash stays on top.
    if (chg) drawChargeTint(c, id, tint, f, chg);
    if (p.flashT > 0.03) flash(c, id, a, idx, Math.min(1, p.flashT / 0.12) * 0.3);
    c.restore();
    return true;
  }
  function bossDyingPose(d, b, t) {
    var hasDeath = !!d.anims.death;
    var a = d.anims.death || d.anims.idle;
    var idx = hasDeath
      ? Math.min(a.n - 1, Math.floor(clamp(b.dieT / 1.05, 0, 1) * a.n))
      : Math.floor(t * (a.fps || 8)) % a.n;
    return { a: a, idx: idx };
  }
  function bossCastAnim(d, b) {
    var atk = d.anims.attack;
    if (!atk) {
      var vars = d.atkVariants || [];
      if (vars.length) {
        if (b.__sprAct !== b.act || (b.__sprCastT || 0) > b.castT) {
          b.__sprAct = b.act;
          b.__sprVar = ((b.__sprVar || 0) + 1) % vars.length;
        }
        b.__sprCastT = b.castT;
        atk = d.anims[vars[b.__sprVar]];
      }
    }
    return atk || d.anims.idle;
  }
  function bossCastPose(d, b) {
    var a = bossCastAnim(d, b);
    return { a: a, idx: Math.min(a.n - 1, Math.floor(clamp(b.castT / Math.max(0.05, b.castDur), 0, 1) * a.n)) };
  }
  function bossDashPose(d, b) {
    var a = d.anims.run || d.anims.idle;
    return { a: a, idx: Math.floor(b.dashT * 16) % a.n };
  }
  function bossMovePose(d, b) {
    var a = d.anims.run || d.anims.idle;
    var ph = Math.floor((b.moveT || 0) * (a.fps || 10) * 0.85);
    return { a: a, idx: ((ph % a.n) + a.n) % a.n };
  }
  function bossIdlePose(d, b, t) {
    var a = d.anims.idle;
    return { a: a, idx: Math.floor(t * (a.fps || 8) + (b.order || 0) * 1.7) % a.n };
  }
  function bossPose(d, b, t, moving) {
    if (b.state === 'dying') return bossDyingPose(d, b, t);
    if (b.state === 'cast') return bossCastPose(d, b);
    if (b.state === 'dash') return bossDashPose(d, b);
    if (moving && b.state === 'idle') return bossMovePose(d, b);
    return bossIdlePose(d, b, t);
  }
  function bossMoving(b) {
    // is the boss really sliding along the floor this frame? (idleBoss moves b.x/b.y in place)
    var step = (b.__sprX == null) ? 0 : Math.hypot(b.x - b.__sprX, b.y - b.__sprY);
    b.__sprX = b.x; b.__sprY = b.y;
    var wantMove = b.state === 'dash' || (b.state === 'idle' && step > 0.55);
    b.__sprMv = clamp((b.__sprMv || 0) + (wantMove ? 0.34 : -0.22), 0, 1);
    return b.__sprMv > 0.35;
  }
  function bossTransformTint(c, id, d, b, a, idx, flame, t) {
    if (b.phase !== 2 || b.state === 'dying') return;
    if (!IB.BossTransform || typeof IB.BossTransform.tintSprite !== 'function') return;
    var f = frameAt(a, idx);
    var src = flame || images[id];
    var sy = flame ? 0 : f * d.ch;
    var key = (flame ? 'flame' : 'sheet') + f;
    IB.BossTransform.tintSprite(c, id, d, src, sy, key, b, t);
  }
  function drawBoss(c, b, t) {
    var id = b.key;
    if (!DATA[id] || !ok(id)) return false;
    var d = DATA[id];
    var moving = bossMoving(b);
    var pose = bossPose(d, b, t, moving), a = pose.a, idx = pose.idx;
    c.save();
    c.scale(FS, FS);
    c.scale(b.faceX || 1, 1);
    var flame = (id === 'fafnir' && b.state === 'cast') ? fafnirFlameFrame(a, idx) : null;
    blit(c, id, a, idx, flame);
    bossTransformTint(c, id, d, b, a, idx, flame, t);
    // the shared boss wrapper already adds the warm hit glow, so no second additive pass here
    c.restore();
    return true;
  }

  function drawArenaEntrancePlayer(c, classId, idleOffset, x, y, sx, sy) {
    var id = DATA[classId] ? classId : 'bjorn';
    if (!ok(id)) return false;
    var d = DATA[id], a = d.anims.idle;
    var idx = a.start + (idleOffset % 6);
    if (idx >= a.start + a.n) idx = a.start;
    c.save();
    c.translate(x, y);
    c.scale(sx * FS, sy * FS);
    blit(c, id, a, idx, null);
    c.restore();
    return true;
  }

  IB.Sprites = {
    data: DATA,
    ready: ok,
    playerReady: function (p) { return ok(playerId(p)); },
    drawPlayer: drawPlayer,
    drawArenaEntrancePlayer: drawArenaEntrancePlayer,
    drawBoss: drawBoss
  };
})();
