/* IRONBLOOD - character sprite art.
   Real pixel-art sprites replace the code-drawn fighters when their sheet loads.
   Source packs, authors and licences are listed in CREDITS.md.
   If a sheet is missing or fails to load, the original vector draw is used. */
(function () {
  'use strict';
  var IB = window.IB = window.IB || {};
  var DATA = {"bjorn":{"anims":{"idle":{"start":0,"n":8,"fps":8,"loop":true},"run":{"start":8,"n":8,"fps":12,"loop":true},"attack1":{"start":16,"n":4,"fps":12,"loop":false},"attack2":{"start":20,"n":4,"fps":12,"loop":false},"attack3":{"start":24,"n":4,"fps":12,"loop":false},"hit":{"start":28,"n":4,"fps":14,"loop":false},"death":{"start":32,"n":6,"fps":12,"loop":false}},"sheet":"assets/sprites/bjorn.png","cw":74,"ch":54,"ax":43.0,"ay":52,"s":3.22,"frames":38,"idleH":41,"targetH":132},"astrid":{"anims":{"idle":{"start":0,"n":8,"fps":8,"loop":true},"run":{"start":8,"n":8,"fps":12,"loop":true},"attack1":{"start":16,"n":5,"fps":12,"loop":false},"attack2":{"start":21,"n":5,"fps":12,"loop":false},"attack3":{"start":26,"n":7,"fps":12,"loop":false},"hit":{"start":33,"n":3,"fps":14,"loop":false},"death":{"start":36,"n":8,"fps":12,"loop":false}},"sheet":"assets/sprites/astrid.png","cw":95,"ch":70,"ax":44.0,"ay":68,"s":3.143,"frames":44,"idleH":42,"targetH":132},"halvar":{"sheet":"assets/sprites/halvar.png","cw":121,"ch":128,"ax":60.36,"ay":107.19,"s":1.514,"frames":54,"idleH":87.2,"targetH":132,"dirs":["E","SE","S","SW","W","NW","N","NE"],"anims":{"idle":{"start":0,"n":12,"fps":8,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"run":{"start":12,"n":12,"fps":12,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"attack1":{"start":24,"n":6,"fps":12,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"attack2":{"start":30,"n":6,"fps":12,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"attack3":{"start":36,"n":6,"fps":12,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"hit":{"start":42,"n":6,"fps":14,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"death":{"start":48,"n":6,"fps":12,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}}}},"sigrun":{"sheet":"assets/sprites/sigrun.png","cw":121,"ch":128,"ax":60.36,"ay":107.19,"s":1.514,"frames":54,"idleH":87.2,"targetH":132,"dirs":["E","SE","S","SW","W","NW","N","NE"],"anims":{"idle":{"start":0,"n":12,"fps":8,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"run":{"start":12,"n":12,"fps":12,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"attack1":{"start":24,"n":6,"fps":12,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"attack2":{"start":30,"n":6,"fps":12,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"attack3":{"start":36,"n":6,"fps":12,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"hit":{"start":42,"n":6,"fps":14,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}},"death":{"start":48,"n":6,"fps":12,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":121},"S":{"x":242},"SW":{"x":363},"W":{"x":484},"NW":{"x":605},"N":{"x":726},"NE":{"x":847}}}}},"skarn":{"sheet":"assets/sprites/skarn.png","cw":142,"ch":128,"ax":70.98,"ay":107.19,"s":2.015,"frames":48,"idleH":105.2,"targetH":212,"dirs":["E","SE","S","SW","W","NW","N","NE"],"anims":{"idle":{"start":0,"n":12,"fps":8,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":142},"S":{"x":284},"SW":{"x":426},"W":{"x":568},"NW":{"x":710},"N":{"x":852},"NE":{"x":994}}},"run":{"start":12,"n":12,"fps":11,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":142},"S":{"x":284},"SW":{"x":426},"W":{"x":568},"NW":{"x":710},"N":{"x":852},"NE":{"x":994}}},"attack":{"start":24,"n":12,"fps":9,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":142},"S":{"x":284},"SW":{"x":426},"W":{"x":568},"NW":{"x":710},"N":{"x":852},"NE":{"x":994}}},"death":{"start":36,"n":12,"fps":7,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":142},"S":{"x":284},"SW":{"x":426},"W":{"x":568},"NW":{"x":710},"N":{"x":852},"NE":{"x":994}}}}},"syldr":{"anims":{"idle":{"start":0,"n":10,"fps":8,"loop":true},"run":{"start":10,"n":8,"fps":11,"loop":true},"attack":{"start":18,"n":13,"fps":11,"loop":false},"hit":{"start":31,"n":3,"fps":14,"loop":false},"death":{"start":34,"n":18,"fps":10,"loop":false}},"sheet":"assets/sprites/syldr.png","cw":92,"ch":70,"ax":26.5,"ay":68,"s":3.057,"frames":52,"idleH":53,"targetH":162},"vargr":{"sheet":"assets/sprites/vargr.png","cw":142,"ch":128,"ax":70.98,"ay":107.19,"s":1.331,"frames":48,"idleH":105.2,"targetH":140,"dirs":["E","SE","S","SW","W","NW","N","NE"],"anims":{"idle":{"start":0,"n":12,"fps":8,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":142},"S":{"x":284},"SW":{"x":426},"W":{"x":568},"NW":{"x":710},"N":{"x":852},"NE":{"x":994}}},"run":{"start":12,"n":12,"fps":13,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":142},"S":{"x":284},"SW":{"x":426},"W":{"x":568},"NW":{"x":710},"N":{"x":852},"NE":{"x":994}}},"attack":{"start":24,"n":12,"fps":12,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":142},"S":{"x":284},"SW":{"x":426},"W":{"x":568},"NW":{"x":710},"N":{"x":852},"NE":{"x":994}}},"death":{"start":36,"n":12,"fps":9,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":142},"S":{"x":284},"SW":{"x":426},"W":{"x":568},"NW":{"x":710},"N":{"x":852},"NE":{"x":994}}}}},"fafnir":{"anims":{"idle":{"start":0,"n":6,"fps":7,"loop":true},"run":{"start":6,"n":8,"fps":10,"loop":true},"attack":{"start":14,"n":7,"fps":9,"loop":false},"death":{"start":21,"n":6,"fps":5,"loop":true}},"sheet":"assets/sprites/fafnir.png","cw":124,"ch":59,"ax":82.0,"ay":57,"s":4.7,"frames":27,"idleH":40,"targetH":188},"mordred":{"anims":{"idle":{"start":0,"n":8,"fps":8,"loop":true},"run":{"start":8,"n":8,"fps":11,"loop":true},"attack1":{"start":16,"n":4,"fps":10,"loop":false},"attack2":{"start":20,"n":4,"fps":10,"loop":false},"attack3":{"start":24,"n":4,"fps":10,"loop":false},"hit":{"start":28,"n":4,"fps":14,"loop":false},"death":{"start":32,"n":6,"fps":10,"loop":false}},"sheet":"assets/sprites/mordred.png","cw":109,"ch":72,"ax":63.5,"ay":70,"s":3.481,"frames":38,"idleH":54,"targetH":188},"ran":{"anims":{"idle":{"start":0,"n":8,"fps":8,"loop":true},"run":{"start":8,"n":10,"fps":12,"loop":true},"attack":{"start":18,"n":7,"fps":9,"loop":false},"hit":{"start":25,"n":7,"fps":14,"loop":false},"death":{"start":32,"n":14,"fps":14,"loop":false}},"sheet":"assets/sprites/ran.png","cw":89,"ch":51,"ax":30.5,"ay":49,"s":4.526,"frames":46,"idleH":38,"targetH":172},"eirvig":{"sheet":"assets/sprites/eirvig.png","cw":147,"ch":128,"ax":72.33,"ay":109.56,"s":3.048,"frames":34,"idleH":69.6,"targetH":212,"dirs":["E","SE","S","SW","W","NW","N","NE"],"anims":{"idle":{"start":0,"n":4,"fps":8,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":147},"S":{"x":294},"SW":{"x":441},"W":{"x":588},"NW":{"x":735},"N":{"x":882},"NE":{"x":1029}}},"run":{"start":4,"n":6,"fps":11,"loop":true,"dirs":{"E":{"x":0},"SE":{"x":147},"S":{"x":294},"SW":{"x":441},"W":{"x":588},"NW":{"x":735},"N":{"x":882},"NE":{"x":1029}}},"attack1":{"start":10,"n":6,"fps":10,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":147},"S":{"x":294},"SW":{"x":441},"W":{"x":588},"NW":{"x":735},"N":{"x":882},"NE":{"x":1029}}},"attack2":{"start":16,"n":6,"fps":10,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":147},"S":{"x":294},"SW":{"x":441},"W":{"x":588},"NW":{"x":735},"N":{"x":882},"NE":{"x":1029}}},"attack3":{"start":22,"n":6,"fps":10,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":147},"S":{"x":294},"SW":{"x":441},"W":{"x":588},"NW":{"x":735},"N":{"x":882},"NE":{"x":1029}}},"death":{"start":28,"n":6,"fps":10,"loop":false,"dirs":{"E":{"x":0},"SE":{"x":147},"S":{"x":294},"SW":{"x":441},"W":{"x":588},"NW":{"x":735},"N":{"x":882},"NE":{"x":1029}}}}},"ironblood":{"anims":{"idle":{"start":0,"n":6,"fps":7,"loop":true},"run":{"start":6,"n":6,"fps":10,"loop":true},"attack":{"start":12,"n":8,"fps":9,"loop":false},"death":{"start":20,"n":6,"fps":4,"loop":true}},"sheet":"assets/sprites/ironblood.png","cw":177,"ch":172,"ax":80.0,"ay":126,"s":2.194,"frames":26,"idleH":124,"targetH":272}};
  var PLAYER_IDS = ['bjorn', 'astrid', 'halvar', 'sigrun'];
  // 8-way facing keys, clockwise from right: sector k covers k*45deg +/- 22.5deg.
  // An animation may carry a 'dirs' map of rows (x offset in the sheet) for
  // these keys; when a key is missing the old side-view sprite is used.
  var DIR_KEYS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  function dirKey(ang) {
    if (ang == null || !isFinite(ang)) return null;
    return DIR_KEYS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
  }
  function dirRow(a, ang, faceX) {
    if (!a || !a.dirs) return null;
    var k = dirKey(ang == null ? ((faceX || 1) < 0 ? Math.PI : 0) : ang);
    return k && a.dirs[k] ? a.dirs[k] : null;
  }
  var images = {}, loaded = {};
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  Object.keys(DATA).forEach(function (id) {
    var img = new Image();
    img.onload = function () { loaded[id] = true; };
    img.onerror = function () { loaded[id] = false; };
    img.src = DATA[id].sheet;
    images[id] = img;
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
  function blit(c, id, a, idx, row, frameImg) {
    var d = DATA[id], img = frameImg || images[id];
    var sx = row && row.x ? row.x : 0;
    var sy = frameImg ? 0 : frameAt(a, idx) * d.ch;
    var ax = row && row.ax != null ? row.ax : d.ax;
    var ay = row && row.ay != null ? row.ay : d.ay;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, sx, sy, d.cw, d.ch, -ax * d.s, -ay * d.s, d.cw * d.s, d.ch * d.s);
  }
  // Some attack frames of Halvar and Sigrun have a plain white slash arc baked
  // into the sheet. Tint those light slash pixels to the class colour (and make
  // them a bit see-through) so each swing reads in its class colour, keeps the
  // arena and enemy ground markers visible, and the charge still scales it.
  var ATTACK_TINT = {
    halvar: { rgb: [176, 210, 242], minWhite: 150, alpha: .72 }, // pale steel
    sigrun: { rgb: [255, 134, 58], minWhite: 250, alpha: .72 }   // ember orange
  };
  var tintedFrames = {};
  function isSlashPixel(r, g, b) {
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return mn > 140 && mx - mn < 80;
  }
  function tintedFrame(id, a, idx, row) {
    var cfg = ATTACK_TINT[id];
    if (!cfg || !ok(id)) return null;
    var d = DATA[id], f = frameAt(a, idx), key = id + ':' + f;
    if (key in tintedFrames) return tintedFrames[key];
    tintedFrames[key] = null;
    var cv = document.createElement('canvas'); cv.width = d.cw; cv.height = d.ch;
    var g = cv.getContext('2d');
    if (!g) return null;
    g.drawImage(images[id], (row && row.x) || 0, f * d.ch, d.cw, d.ch, 0, 0, d.cw, d.ch);
    var data;
    try { data = g.getImageData(0, 0, d.cw, d.ch); } catch (err) { return null; }
    var px = data.data, i, n = 0;
    for (i = 0; i < px.length; i += 4) {
      if (px[i + 3] > 100 && isSlashPixel(px[i], px[i + 1], px[i + 2])) n++;
    }
    if (n < cfg.minWhite) return null;
    for (i = 0; i < px.length; i += 4) {
      if (px[i + 3] <= 100 || !isSlashPixel(px[i], px[i + 1], px[i + 2])) continue;
      px[i] = Math.round(px[i] * cfg.rgb[0] / 255);
      px[i + 1] = Math.round(px[i + 1] * cfg.rgb[1] / 255);
      px[i + 2] = Math.round(px[i + 2] * cfg.rgb[2] / 255);
      px[i + 3] = Math.round(px[i + 3] * cfg.alpha);
    }
    try { g.putImageData(data, 0, 0); } catch (err) { return null; }
    tintedFrames[key] = cv;
    return cv;
  }
  function flash(c, id, a, idx, k, row) {
    // cheap additive redraw of the same frame; no canvas filters
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = k;
    blit(c, id, a, idx, row);
    c.restore();
  }

  function drawPlayer(c, p, t) {
    var id = playerId(p);
    if (!ok(id)) return false;
    var d = DATA[id], a, idx;
    if (p.dead) {
      a = d.anims.death || d.anims.idle;
      idx = Math.min(a.n - 1, Math.floor(clamp(p.deathT / 0.62, 0, 1) * a.n));
    } else if (p.attack) {
      var kind = p.attack.type === 2 ? 'attack3' : (p.attack.type === 1 ? 'attack2' : 'attack1');
      a = d.anims[kind] || d.anims.attack1 || d.anims.idle;
      // Frame timing follows the weapon attack: wind-up frames over hitAt, a
      // fast strike that lands at hitAt, then the recovery frames.
      var at = p.attack, hitAt = Math.max(0.02, at.hitAt || at.dur * 0.35), dur = Math.max(hitAt + 0.02, at.dur);
      var u = at.t < hitAt ? (at.t / hitAt) * 0.55 : 0.55 + 0.45 * (1 - Math.pow(1 - clamp((at.t - hitAt) / (dur - hitAt), 0, 1), 3));
      idx = Math.min(a.n - 1, Math.floor(clamp(u, 0, 0.999) * a.n));
    } else if (p.hurtInvuln > 0.74 && d.anims.hit) {
      a = d.anims.hit;
      idx = Math.min(a.n - 1, Math.floor(clamp((1 - p.hurtInvuln) / 0.26, 0, 1) * a.n));
    } else if (p.moving) {
      a = d.anims.run || d.anims.idle;
      idx = Math.floor(p.walkT * (a.fps || 12)) % a.n;
    } else {
      a = d.anims.idle;
      idx = Math.floor(t * (a.fps || 8) + (p.slot | 0) * 2.3) % a.n;
    }
    c.save();
    var fa = p.faceAng == null ? (p.faceX < 0 ? Math.PI : 0) : p.faceAng;
    // 8-way sheet: draw the row for the nearest of the 8 directions as it is.
    var row = dirRow(a, fa, p.faceX);
    if (row) {
      var tint8 = p.attack ? tintedFrame(id, a, idx, row) : null;
      blit(c, id, a, idx, row, tint8);
      if (p.flashT > 0.03) flash(c, id, a, idx, Math.min(1, p.flashT / 0.12) * 0.3, row);
      c.restore();
      return true;
    }
    // No direction row for this fighter: keep the side-view sheet and hint the
    // turn. Mirror left/right only. Facing the camera or turning away widens
    // the shoulders a little and changes height; diagonals lean into the walk.
    // The model is never flipped upside down.
    var fdx = Math.cos(fa), fdy = Math.sin(fa), turn = 1 - Math.abs(fdx);
    var down = Math.max(0, fdy), up = Math.max(0, -fdy);
    // toward the camera: wider and taller (front view); away: slimmer and shorter (back view)
    var wid = 1 + 0.30 * turn * down - 0.10 * turn * up;
    var hgt = 1 + 0.10 * turn * down - 0.14 * turn * up;
    var lean = -0.10 * Math.abs(fdx) * Math.abs(fdy);
    c.scale(p.faceX || 1, 1);
    c.transform(wid, 0, lean, hgt, 0, 0);
    var tint = p.attack ? tintedFrame(id, a, idx) : null;
    blit(c, id, a, idx, null, tint);
    if (p.flashT > 0.03) flash(c, id, a, idx, Math.min(1, p.flashT / 0.12) * 0.3);
    c.restore();
    return true;
  }

  function drawBoss(c, b, t) {
    var id = b.key;
    if (!DATA[id] || !ok(id)) return false;
    var d = DATA[id];
    // is the boss really sliding along the floor this frame? (idleBoss moves b.x/b.y in place)
    var step = (b.__sprX == null) ? 0 : Math.hypot(b.x - b.__sprX, b.y - b.__sprY);
    b.__sprX = b.x; b.__sprY = b.y;
    var wantMove = b.state === 'dash' || (b.state === 'idle' && step > 0.55);
    b.__sprMv = clamp((b.__sprMv || 0) + (wantMove ? 0.34 : -0.22), 0, 1);
    var moving = b.__sprMv > 0.35;
    var a, idx;
    if (b.state === 'dying') {
      var hasDeath = !!d.anims.death;
      a = d.anims.death || d.anims.idle;
      idx = hasDeath
        ? Math.min(a.n - 1, Math.floor(clamp(b.dieT / 1.05, 0, 1) * a.n))
        : Math.floor(t * (a.fps || 8)) % a.n;
    } else if (b.state === 'cast') {
      var atk = d.anims.attack;
      if (!atk) {
        var vars = ['attack1', 'attack2', 'attack3'].filter(function (k) { return !!d.anims[k]; });
        if (vars.length) {
          if (b.__sprAct !== b.act || (b.__sprCastT || 0) > b.castT) {
            b.__sprAct = b.act;
            b.__sprVar = ((b.__sprVar || 0) + 1) % vars.length;
          }
          b.__sprCastT = b.castT;
          atk = d.anims[vars[b.__sprVar]];
        }
      }
      a = atk || d.anims.idle;
      idx = Math.min(a.n - 1, Math.floor(clamp(b.castT / Math.max(0.05, b.castDur), 0, 1) * a.n));
    } else if (b.state === 'dash') {
      a = d.anims.run || d.anims.idle;
      idx = Math.floor(b.dashT * 16) % a.n;
    } else if (moving && b.state === 'idle') {
      a = d.anims.run || d.anims.idle;
      var ph = Math.floor((b.moveT || 0) * (a.fps || 10) * 0.85);
      idx = ((ph % a.n) + a.n) % a.n;
    } else {
      a = d.anims.idle;
      idx = Math.floor(t * (a.fps || 8) + (b.order || 0) * 1.7) % a.n;
    }
    c.save();
    var row = dirRow(a, b.faceAng == null ? ((b.faceX || 1) < 0 ? Math.PI : 0) : b.faceAng, b.faceX);
    if (!row) c.scale(b.faceX || 1, 1);
    blit(c, id, a, idx, row);
    // the shared boss wrapper already adds the warm hit glow, so no second additive pass here
    c.restore();
    return true;
  }

  IB.Sprites = {
    data: DATA,
    dirKey: dirKey,
    dirRow: dirRow,
    ready: ok,
    playerReady: function (p) { return ok(playerId(p)); },
    drawPlayer: drawPlayer,
    drawBoss: drawBoss
  };
})();
