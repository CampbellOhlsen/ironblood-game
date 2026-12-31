/**
 * @file IRONBLOOD — core.js
 * Pure rules and helpers. No DOM, no canvas, no timers, no audio.
 * Loaded as a plain script (published as IB.Core) and also usable
 * from Node for unit tests (module.exports). Keep this file free
 * of browser globals so tests can run with `node --test`.
 */
(function (root, factory) {
  'use strict';
  var Core = factory();
  if (typeof module === 'object' && module.exports) module.exports = Core;
  if (root) {
    root.IB = root.IB || {};
    root.IB.Core = Core;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Ground ellipse squash factor shared with the renderer (IB.GYS). */
  const GYS = 0.62;
  /** Default maximum player-name length. */
  const NAME_MAX = 14;
  /** Seconds an attack input must be held before charging begins (a tap stays a light hit). */
  const CHARGE_HOLD_DELAY = 0.18;
  /** Seconds a full charge stays ready before it expires if no attack is released. */
  const CHARGE_READY_WINDOW = 4;
  /** Last seconds of the ready window in which the sprite flashes as a warning. */
  const CHARGE_WARN_TIME = 2;
  /** Maximum boons kept in one save. */
  const SAVE_UPGRADES_MAX = 500;
  /** Current save format version written into new saves; older saves migrate on read. */
  const SAVE_VERSION = 4;
  /** Discord user ids are numeric snowflakes; empty means no linked account. */
  const DISCORD_ID_RE = /^\d{1,25}$/;
  /** Legacy volume fallback (percent); new saves use the two defaults below. */
  const VOLUME_DEFAULT = 100;
  /** Round 14 default music volume percent. */
  const MUSIC_VOLUME_DEFAULT = 70;
  /** Round 14 default sound effects volume percent. */
  const SFX_VOLUME_DEFAULT = 85;
  /** Round 14 CRT glass warp constants (renderer render_crt_glass.js). */
  const GLASS_K = 0.008;
  const GLASS_K4 = 0.008;
  const GLASS_INSET = 4;
  const GLASS_RADIUS = 40;
  const GLASS_BEZEL = 4;

  /* ------------------------------------------------------------
     MATH AND FORMATTING
     ------------------------------------------------------------ */

  /**
   * Clamp a number to the range [a, b].
   * @param {number} v value
   * @param {number} a low bound
   * @param {number} b high bound
   * @returns {number}
   */
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /**
   * Linear interpolation.
   * @param {number} a start
   * @param {number} b end
   * @param {number} t 0..1
   * @returns {number}
   */
  function lerp(a, b, t) { return a + (b - a) * t; }

  /**
   * Shortest signed angle from b to a, in (-PI, PI].
   * @param {number} a angle in radians
   * @param {number} b angle in radians
   * @returns {number}
   */
  function angDiff(a, b) {
    let d = (a - b + Math.PI) % (Math.PI * 2);
    if (d < 0) d += Math.PI * 2;
    return d - Math.PI;
  }

  /**
   * Round a score to a whole number and format it with US thousands separators.
   * Non-finite values fall back to 0 so a bad wire value never prints NaN.
   * @param {number} n
   * @returns {string}
   */
  function formatScore(n) {
    const v = Number(n);
    return (Number.isFinite(v) ? Math.round(v) : 0).toLocaleString('en-US');
  }

  /**
   * Format seconds as m:ss.
   * @param {number} s seconds
   * @returns {string}
   */
  function formatTime(s) {
    const n = Number(s);
    const total = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    const m = Math.floor(total / 60), r = total % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  /**
   * Escape a value for safe use inside HTML text or a quoted attribute.
   * @param {*} s
   * @returns {string}
   */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>\x22\x27]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  /**
   * Clean a player name: drop control characters and angle brackets, trim,
   * collapse spaces, cap at maxLen characters. Negative or non-finite limits
   * give an empty name instead of a surprising slice from the end.
   * @param {*} raw
   * @param {number} [maxLen=14]
   * @returns {string}
   */
  function cleanPlayerName(raw, maxLen) {
    const n = maxLen == null ? NAME_MAX : Math.floor(Number(maxLen));
    const cap = Number.isFinite(n) && n > 0 ? n : 0;
    const s = String(raw == null ? '' : raw);
    // A huge stored/wire string is scanned only up to a bounded prefix so a
    // malformed name cannot burn the main thread in regex passes.
    const scan = cap > 0 && s.length > cap * 16 + 64 ? s.slice(0, cap * 16 + 64) : s;
    return scan.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, cap);
  }

  /**
   * Accept only a plain hex CSS colour (#rgb, #rgba, #rrggbb or #rrggbbaa).
   * Any value that could break out of a style attribute falls back safely.
   * @param {*} value candidate colour from data, snapshots or storage
   * @param {string} [fallback='#c65a3a'] safe colour returned for bad input
   * @returns {string}
   */
  function safeColor(value, fallback) {
    const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
    const fb = typeof fallback === 'string' && HEX.test(fallback) ? fallback : '#c65a3a';
    return typeof value === 'string' && HEX.test(value) ? value : fb;
  }

  /**
   * Normalise a room code: upper case, A-Z and 0-9 only, at most 6 characters.
   * @param {*} raw
   * @returns {string}
   */
  function normalizeRoomCode(raw) {
    return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }

  /**
   * Resolve a player name for a room: clean it, fall back to the default
   * when the field is empty, and flag a refused name.
   * @param {*} raw typed or sent name
   * @param {*} fallback default name (for example the class name)
   * @param {(name: string) => boolean} [isAllowed] blocked-name check
   * @returns {{name: string, rejected: boolean}}
   */
  function resolvePlayerName(raw, fallback, isAllowed) {
    const fb = cleanPlayerName(fallback) || 'VIKING';
    const clean = cleanPlayerName(raw);
    if (!clean) return { name: fb, rejected: false };
    // Only the bounded, cleaned name can ever be shown, so the filter never
    // scans a huge raw wire string from a guest.
    const allowed = typeof isAllowed === 'function';
    if (allowed && !isAllowed(clean)) return { name: fb, rejected: true };
    return { name: clean, rejected: false };
  }

  /**
   * Copy a list of co-op party members: clean name, valid class id, whole
   * damage, capped at maxPlayers.
   * @param {Array<{name?: string, cls?: string, dmg?: number}>|null|undefined} list
   * @param {string[]} classIds valid class ids
   * @param {number} [maxPlayers=4]
   * @returns {Array<{name: string, cls: string, dmg: number}>}
   */
  function cleanPartyCap(maxPlayers) {
    const cap = maxPlayers == null ? 4 : Math.floor(Number(maxPlayers));
    return cap > 0 ? cap : 0;
  }
  function partyClassIds(classIds) {
    return Array.isArray(classIds) ? classIds : [];
  }
  function cleanPartyMember(m, ids) {
    const name = cleanPlayerName(m.name) || 'VIKING';
    const cls = ids.indexOf(m.cls) !== -1 ? m.cls : (ids[0] || 'bjorn');
    const rawDmg = Number(m.dmg);
    const dmg = isFinite(rawDmg) ? Math.max(0, Math.round(rawDmg)) : 0;
    return { name, cls, dmg };
  }
  function cleanParty(list, classIds, maxPlayers) {
    const out = [];
    if (!Array.isArray(list)) return out;
    const ids = partyClassIds(classIds);
    const cap = cleanPartyCap(maxPlayers);
    if (!cap) return out;
    const scanLimit = Math.min(list.length, cap * 16 + 64);
    for (let i = 0; i < scanLimit; i++) {
      if (out.length >= cap) break;
      const m = list[i];
      if (!m || typeof m !== 'object') continue;
      out.push(cleanPartyMember(m, ids));
    }
    return out;
  }

  /**
   * Build the party list for a finished run from the players and the damage
   * board. A solo run (fewer than two players) gives an empty list.
   * @param {Array<{netId?: number, name?: string, classId?: string}>} playerList
   * @param {{players?: Object<string, {amount?: number}>}} board
   * @returns {Array<{name: string, cls: string, dmg: number}>}
   */
  function partyIsRun(playerList) {
    return Array.isArray(playerList) && playerList.length >= 2;
  }
  function partyDamageMap(board) {
    const raw = board && typeof board === 'object' ? board.players : null;
    return raw && typeof raw === 'object' ? raw : {};
  }
  function partyDamageFor(dmgMap, netId) {
    const e = dmgMap[String(netId)];
    const rawDmg = Number(e && e.amount);
    return Number.isFinite(rawDmg) ? Math.max(0, Math.round(rawDmg)) : 0;
  }
  function partyClassOf(classId) {
    return typeof classId === 'string' && /^[a-z]+$/.test(classId) ? classId : 'bjorn';
  }
  function partyRunMember(p, dmgMap) {
    return {
      name: cleanPlayerName(p.name) || 'VIKING',
      cls: partyClassOf(p.classId),
      dmg: partyDamageFor(dmgMap, p.netId)
    };
  }
  function partyFromRun(playerList, board) {
    const out = [];
    if (!partyIsRun(playerList)) return out;
    const dmgMap = partyDamageMap(board);
    for (const p of playerList) {
      if (!p || typeof p !== 'object') continue;
      out.push(partyRunMember(p, dmgMap));
    }
    return out;
  }

  /**
   * Fresh saga progress after a lost run or a quit: cycle 1, no boons, no
   * boss beaten. Returns new arrays so saves never share state.
   * @returns {{cycle: number, upgrades: string[], highestBoss: number}}
   */
  function freshSaga() { return { cycle: 1, upgrades: [], highestBoss: 0 }; }

  /**
   * May the player change class in this game state? Class picks belong to the
   * title screen, join picker and co-op lobby only. A paused, playing or
   * boon-picking run locks the class, and a saved solo run in progress locks
   * the title picker until the run ends.
   * @param {string} state game.state value
   * @param {boolean} [runInProgress=false] true while a saved solo run is active
   * @returns {boolean}
   */
  function canChangeClass(state, runInProgress) {
    return !runInProgress && state !== 'paused' && state !== 'playing' && state !== 'upgrade';
  }

  /**
   * Difficulty can only change on the title setup or in an unstarted lobby,
   * and never while a saved run is in progress.
   * @param {string} state current game state
   * @param {boolean} [runInProgress=false] true while a saved run is active
   * @returns {boolean}
   */
  function canChangeDifficulty(state, runInProgress) {
    return !runInProgress && (state === 'menu' || state === 'lobby');
  }

  /**
   * Signature of the guest input fields that decide whether a new held-input
   * packet is sent. Booleans are normalised to 0/1 so `true` and `1` match.
   * @param {{x?: number, y?: number, a?: number, atk?: *, blk?: *, tap?: number, d?: *}} msg
   * @returns {string} empty string for a non-object message
   */
  function inputSignature(msg) {
    if (!msg || typeof msg !== 'object') return '';
    return String(msg.x) + '|' + String(msg.y) + '|' + String(msg.a) + '|' +
      (msg.atk ? 1 : 0) + '|' + (msg.blk ? 1 : 0) + '|' +
      (msg.tap == null ? 0 : msg.tap) + '|' + (msg.d ? 1 : 0);
  }

  /**
   * Does the host need a full snapshot now? True when the structure signature
   * changed (state, players, boons, picks) or when the slow refresh elapsed.
   * @param {string} sig current structure signature
   * @param {string} lastSig signature of the last full snapshot
   * @param {number} now current time in ms
   * @param {number} lastFullAt time of the last full snapshot in ms
   * @param {number} [refreshMs=1000] slow refresh period in ms
   * @returns {boolean}
   */
  function needsFullSnapshot(sig, lastSig, now, lastFullAt, refreshMs) {
    if (sig !== lastSig) return true;
    const every = refreshMs == null ? 1000 : Number(refreshMs);
    if (!isFinite(every) || every <= 0) return false;
    const last = Number(lastFullAt) || 0;
    const t = Number(now) || 0;
    return t - last >= every;
  }

  /**
   * Key for the co-op party health list. It changes when a member, name,
   * class, health, max health, down state or local marker changes, so the
   * DOM list is rebuilt only when something it shows changes.
   * @param {Array<object>|null|undefined} list party players
   * @returns {string}
   */
  function partyNumberOrZero(value) {
    return Math.max(0, Math.ceil(Number(value) || 0));
  }
  function partyFlag(value) {
    return value ? 1 : 0;
  }
  function partyRowKey(p) {
    return p.netId + ':' + p.slot + ':' + (p.name || '') + ':' + (p.classId || '') + ':' +
      partyNumberOrZero(p.hp) + ':' + partyNumberOrZero(p.maxHp) + ':' +
      partyFlag(p.dead) + ':' + partyFlag(p.isLocal);
  }
  function partyKey(list) {
    let key = '';
    if (!Array.isArray(list)) return key;
    for (const p of list) {
      if (!p) continue;
      if (key) key += '|';
      key += partyRowKey(p);
    }
    return key;
  }

  /**
   * Banner note for the automatic leaderboard after a victory. The run can
   * miss the board when 50 higher runs are already saved on this device.
   * @param {Array<{id?: string}>|null|undefined} rows runs shown on the board
   * @param {string|null|undefined} highlightId id of the run just finished
   * @param {number} [maxRuns=50] board size
   * @returns {string}
   */
  function leaderboardRunNote(rows, highlightId, maxRuns) {
    const list = Array.isArray(rows) ? rows : [];
    const cap = Math.max(1, parseInt(maxRuns, 10) || 50);
    if (highlightId && list.some(r => r && r.id === highlightId)) return 'YOUR RUN IS MARKED BELOW';
    if (list.length >= cap) return `THIS RUN DID NOT REACH THE TOP ${cap}`;
    return 'THIS RUN COULD NOT BE SAVED ON THIS DEVICE';
  }

  /**
   * Which volume panel to show: '' (hidden), 'menu' or 'pause'. The sliders
   * show only while SOUND is on (not muted), on the title screen or on the
   * pause screen (including a guest's local pause). Hidden sliders keep their
   * levels in the save.
   * @param {string} state game.state value
   * @param {boolean} muted SOUND toggle is off
   * @param {boolean} menuOpen title screen is visible
   * @param {boolean} pauseOpen pause screen is visible
   * @returns {'menu'|'pause'|''}
   */
  function volumePanelKey(state, muted, menuOpen, pauseOpen) {
    if (muted) return '';
    if (pauseOpen) return 'pause';
    if (state === 'menu' && menuOpen) return 'menu';
    return '';
  }

  /* ------------------------------------------------------------
     CYCLE SCALING
     ------------------------------------------------------------ */

  /** @param {number} c cycle number (1-based) @returns {number} boss health multiplier */
  function cycleHpMul(c) { return 1 + 0.5 * (c - 1); }
  /** @param {number} c cycle number (1-based) @returns {number} boss damage multiplier */
  function cycleDmgMul(c) { return 1 + 0.3 * (c - 1); }
  /** @param {number} c cycle number (1-based) @returns {number} boss speed multiplier (capped) */
  function cycleSpeedMul(c) { return Math.min(1.45, 1 + 0.08 * (c - 1)); }

  /** Number of stage waves before every boss: the normal wave, the hard wave and the final wave. */
  const STAGE_WAVES = 3;
  /** Live stage-foe cap before the first boss of a run. */
  const STAGE_LIVE_CAP = 6;
  /** Hard live cap on screen at once: one extra foe per defeated boss, up to fifteen. */
  const STAGE_LIVE_CAP_MAX = 15;
  /** Hard cap for one wave total: one extra foe per defeated boss, capped at 32. */
  const STAGE_WAVE_TOTAL_MAX = 32;
  /** Bosses in one saga run; each defeated boss raises the pre-boss wave size. */
  const STAGE_BOSS_MAX = 10;

  function stageBossIndex(value) {
    return Math.max(0, Math.min(STAGE_BOSS_MAX - 1, Math.floor(Number(value) || 0)));
  }

  /**
   * Live arena cap for the waves before a boss. Boss 1 uses the base cap of
   * six; every defeated boss raises the cap by one, up to fifteen before boss 10.
   * @param {number} [bossIndex=0] zero-based boss order in the run (0..9)
   * @returns {number} maximum live stage foes at once
   */
  function stageLiveCap(bossIndex) {
    return Math.min(STAGE_LIVE_CAP_MAX, STAGE_LIVE_CAP + stageBossIndex(bossIndex));
  }

  /**
   * Clamp a wave number to a valid pre-boss wave index (0, 1 or 2). Anything
   * out of range or malformed falls back to the nearest valid wave.
   * @param {*} wave candidate wave index
   * @returns {number}
   */
  function stageWaveIndex(wave) {
    return Math.max(0, Math.min(STAGE_WAVES - 1, Math.floor(Number(wave) || 0)));
  }

  function stageInputCount(value) {
    return Math.max(1, Number(value) || 1);
  }
  function stageWaveCycleBonus(cyc) {
    return Math.min(10, (cyc - 1) * 2);
  }

  /**
   * Opening group that arrives at the start of a stage wave. Keeping this
   * small leaves most of the wave to arrive as timed reinforcements and
   * kill-triggered replacements instead of a big crowd at the start.
   * @param {number} cycle cycle number (1-based)
   * @param {number} partySize number of players
   * @param {number} [wave=0] 0 = normal, 1 = hard, 2 = final wave
   * @param {number} [bossIndex=0] zero-based boss order in the run (0..9)
   * @returns {number} opening enemy count (capped at the current live cap)
   */
  function stageWaveOpening(cycle, partySize, wave, bossIndex) {
    const cyc = stageInputCount(cycle);
    const nP = stageInputCount(partySize);
    const idx = stageWaveIndex(wave);
    const b = stageBossIndex(bossIndex);
    const extra = (nP >= 2 ? 1 : 0) + (nP >= 4 ? 1 : 0) + (cyc >= 4 ? 1 : 0);
    return Math.min(stageLiveCap(b), 3 + idx + extra + Math.floor(b / 2));
  }

  /**
   * Fixed total enemies for one non-boss wave. The wave/party/cycle base is
   * capped at 32, and every defeated boss adds exactly one enemy on top
   * (boss 1 = 12..20, boss 10 = 21..29 for a solo first-cycle wave).
   * The final total is capped at 32 so every wave still ends.
   * @param {number} cycle cycle number (1-based)
   * @param {number} partySize number of players
   * @param {number} [wave=0] 0 = normal, 1 = hard, 2 = final wave
   * @param {number} [bossIndex=0] zero-based boss order in the run (0..9)
   * @returns {number} total enemies spawned in the wave
   */
  function stageWaveTotal(cycle, partySize, wave, bossIndex) {
    const cyc = stageInputCount(cycle);
    const nP = stageInputCount(partySize);
    const idx = stageWaveIndex(wave);
    const partyBonus = (nP >= 2 ? 2 : 0) + (nP >= 4 ? 2 : 0);
    const base = Math.min(32, 12 + idx * 4 + stageWaveCycleBonus(cyc) + partyBonus);
    return Math.min(STAGE_WAVE_TOTAL_MAX, base + stageBossIndex(bossIndex));
  }

  function stageRangedCount(count, cyc, nP) {
    return Math.min(count - 1, (nP >= 3 || cyc >= 4) ? 2 : 1);
  }

  /**
   * Replacement cap for one stage wave. Every kill can trigger one planned
   * replacement until this quota is spent; the quota rises with the wave,
   * party size, later cycles and the boss index (+1 per defeated boss). It
   * never exceeds the wave total minus its opening group, so a wave can
   * never spawn past its planned total.
   * @param {number} cycle cycle number (1-based)
   * @param {number} partySize number of players
   * @param {number} [wave=0] 0 = normal, 1 = hard, 2 = final wave
   * @param {number} [bossIndex=0] zero-based boss order in the run (0..9)
   * @returns {number} replacement count
   */
  function stageWaveRespawns(cycle, partySize, wave, bossIndex) {
    const cyc = stageInputCount(cycle);
    const nP = stageInputCount(partySize);
    const step = stageWaveIndex(wave);
    const b = stageBossIndex(bossIndex);
    const extra = (step >= 1 ? 1 : 0) + (step >= 2 ? 1 : 0) + (nP >= 2 ? 1 : 0) + (nP >= 4 ? 1 : 0) + (cyc >= 3 ? 1 : 0) + (cyc >= 6 ? 1 : 0);
    const room = stageWaveTotal(cyc, nP, step, b) - stageWaveOpening(cyc, nP, step, b);
    return Math.min(room, 7 + extra + b);
  }

  /** Timed reinforcements left after the opening group and the replacement quota. */
  function stageWaveScheduled(cycle, partySize, wave, bossIndex) {
    return Math.max(0, stageWaveTotal(cycle, partySize, wave, bossIndex) - stageWaveOpening(cycle, partySize, wave, bossIndex) - stageWaveRespawns(cycle, partySize, wave, bossIndex));
  }

  /** Seconds between timed reinforcements; later waves, bigger parties and later bosses arrive faster. */
  function stageWaveSpawnGap(cycle, partySize, wave, bossIndex) {
    const cyc = stageInputCount(cycle);
    const nP = stageInputCount(partySize);
    const idx = stageWaveIndex(wave);
    const b = stageBossIndex(bossIndex);
    const partyPace = Math.min(.6, (nP - 1) * .18);
    const runPace = Math.min(.9, (cyc - 1) * .08);
    const floor = b > 0 ? .9 : 1.4;
    return Math.max(floor, 3.4 - idx * .35 - runPace - partyPace - b * .28);
  }

  /**
   * Enemies and tuning for one stage wave. Wave 0 is the normal stage; wave 1
   * is the hard wave and wave 2 is the final wave before the boss. The opening
   * count, fixed total, timed reinforcements, replacement cap and spawn gap
   * all come from the pacing helpers above, while the existing health, damage,
   * speed and attack-pace multipliers stay tied to the wave index.
   * @param {number} cycle cycle number (1-based)
   * @param {number} partySize number of players
   * @param {number} [wave=0] 0 = normal, 1 = hard, 2 = final wave
   * @param {number} [bossIndex=0] zero-based boss order in the run (0..9)
   * @returns {{wave: number, boss: number, liveCap: number, count: number, rangedCount: number, total: number, respawnCap: number, scheduled: number, spawnGap: number, firstSpawn: number, hpMul: number, dmgMul: number, speedMul: number, windupMul: number, recoverMul: number, gapMul: number}}
   */
  function stageWaveSpec(cycle, partySize, wave, bossIndex) {
    const cyc = stageInputCount(cycle);
    const nP = stageInputCount(partySize);
    const idx = stageWaveIndex(wave);
    const b = stageBossIndex(bossIndex);
    const count = stageWaveOpening(cyc, nP, idx, b);
    const spawnGap = stageWaveSpawnGap(cyc, nP, idx, b);
    const shared = {
      wave: idx, boss: b, liveCap: stageLiveCap(b), count, rangedCount: stageRangedCount(count, cyc, nP),
      total: stageWaveTotal(cyc, nP, idx, b), respawnCap: stageWaveRespawns(cyc, nP, idx, b),
      scheduled: stageWaveScheduled(cyc, nP, idx, b), spawnGap, firstSpawn: spawnGap * .75
    };
    if (idx === 0) {
      return { ...shared, hpMul: 1, dmgMul: 1, speedMul: 1, windupMul: 1, recoverMul: 1, gapMul: 1 };
    }
    const hard = idx === 1;
    return {
      ...shared,
      hpMul: hard ? 1.24 : 1.46, dmgMul: hard ? 1.12 : 1.22, speedMul: hard ? 1.08 : 1.14,
      windupMul: hard ? 0.88 : 0.8, recoverMul: hard ? 0.92 : 0.86, gapMul: hard ? 0.85 : 0.74
    };
  }

  /**
   * Text shown on the victory screen for the next cycle.
   * @param {number} c current cycle number
   * @returns {string}
   */
  function cycleUpText(c) {
    const hp = Math.round((cycleHpMul(c + 1) / cycleHpMul(c) - 1) * 100);
    const dm = Math.round((cycleDmgMul(c + 1) / cycleDmgMul(c) - 1) * 100);
    return `Cycle ${c + 1} is harder: bosses gain +${hp}% health, +${dm}% damage, faster attacks and one more attack pattern. Your boons carry over.`;
  }

  /**
   * Copy for a host's co-op victory. Co-op never carries boons into a new
   * cycle and the next raid always starts fresh at Cycle 1.
   * @param {number} [total] Number of bosses in a cycle (defaults to 10).
   * @returns {{text: string, next: string, again: string}}
   */
  function coopVictoryCopy(total) {
    const lords = (Number.isFinite(total) && total > 0) ? Math.floor(total) : 10;
    return {
      text: `All ${lords} cursed lords lie broken in the mud. The skalds will sing of this warband until the world burns. The next raid starts fresh at Cycle 1: every boon is cleared, and names and classes stay.`,
      next: 'CYCLE 1 · NO BOONS CARRIED · NAMES AND CLASSES STAY',
      again: 'NEW RAID'
    };
  }

  /* ------------------------------------------------------------
     BOON SCALING (the boss grows with the party's boons)
     ------------------------------------------------------------ */

  const BOON_SCALE = { hp: 0.40, dmg: 0.28, speed: 0.07 };

  /**
   * Sum of boon power for one upgrade list.
   * @param {string[]|null|undefined} list boon ids
   * @param {Object<string, {power?: number}>} upgradeById lookup table
   * @returns {number}
   */
  function boonPowerOf(list, upgradeById) {
    let p = 0;
    if (Array.isArray(list)) for (const id of list) {
      const u = upgradeById && Object.prototype.hasOwnProperty.call(upgradeById, id) ? upgradeById[id] : null;
      if (u) {
        const pw = Number(u.power);
        p += Number.isFinite(pw) ? pw : 0.15;
      }
    }
    return p;
  }

  /**
   * Average boon power in the party and the boss multipliers it causes.
   * @param {Array<{upgrades?: string[]}>|null|undefined} playerList
   * @param {Object<string, {power?: number}>} upgradeById
   * @returns {{power: number, stacks: number, hpMul: number, dmgMul: number, speedMul: number}}
   */
  function boonScaleFor(playerList, upgradeById, extraPowerFor) {
    let sum = 0, n = 0, stacks = 0;
    const list = Array.isArray(playerList) ? playerList : [];
    for (const p of list) {
      if (!p) continue;
      const ups = Array.isArray(p.upgrades) ? p.upgrades : [];
      const extra = typeof extraPowerFor === 'function' ? Number(extraPowerFor(p)) : 0;
      sum += boonPowerOf(ups, upgradeById) + (Number.isFinite(extra) ? extra : 0);
      stacks += ups.length; n++;
    }
    const power = n ? sum / n : 0;
    return {
      power, stacks: n ? stacks / n : 0,
      hpMul: 1 + BOON_SCALE.hp * power,
      dmgMul: 1 + BOON_SCALE.dmg * power,
      speedMul: 1 + BOON_SCALE.speed * power
    };
  }

  /**
   * Percent numbers shown in the HUD hint.
   * @param {{hpMul: number, dmgMul: number, speedMul: number}} scale
   * @returns {{hp: number, dmg: number, speed: number}}
   */
  function boonScalePct(scale) {
    const s = scale && typeof scale === 'object' ? scale : {};
    const pct = (mul) => (Number.isFinite(mul) ? Math.round((mul - 1) * 100) : 0);
    return { hp: pct(s.hpMul), dmg: pct(s.dmgMul), speed: pct(s.speedMul) };
  }

  /**
   * True when a boon scale is large enough to show the HUD hint.
   * @param {{power: number}|null|undefined} scale
   * @returns {boolean}
   */
  function hasBoonScale(scale) { return !!scale && Number.isFinite(scale.power) && scale.power >= 0.02; }

  /* ------------------------------------------------------------
     BOON CARD ROLLS
     ------------------------------------------------------------ */

  /* Class boon pools: the first cards of a roll come from the class's own
     fighting style, and the last card is a common boon 1 time in 4. Every
     boon in every pool still works with every weapon. */
  const BOON_POOLS = {
    halvar: { own: [['sweep', 5], ['parry', 4], ['whetstone', 2], ['ruin', 2], ['skaldsEdge', 3], ['whirlingSteel', 3]], common: ['vigor', 'boots', 'wind', 'thirst', 'bane', 'fury', 'knockback', 'cinderEdge', 'ashenHeart', 'rimeTouch', 'wintersGrip', 'stormCall', 'thunderhead', 'stoneSkin', 'faultLine', 'tidecall', 'undercurrent'] },
    astrid: { own: [['pierce', 5], ['reach', 4], ['ruin', 2], ['fury', 2], ['wind', 2], ['gungnirsShade', 3], ['spearGrove', 3]], common: ['vigor', 'hide', 'boots', 'thirst', 'bane', 'knockback', 'cinderEdge', 'ashenHeart', 'rimeTouch', 'wintersGrip', 'stormCall', 'thunderhead', 'stoneSkin', 'faultLine', 'tidecall', 'undercurrent'] },
    sigrun: { own: [['stagger', 5], ['whetstone', 4], ['ruin', 2], ['reach', 2], ['dancingAxe', 3], ['emberAxeRing', 3]], common: ['vigor', 'hide', 'boots', 'wind', 'thirst', 'fury', 'knockback', 'cinderEdge', 'ashenHeart', 'rimeTouch', 'wintersGrip', 'stormCall', 'thunderhead', 'stoneSkin', 'faultLine', 'tidecall', 'undercurrent'] },
    bjorn: { own: [['counter', 5], ['fury', 4], ['boots', 3], ['wind', 2], ['thirst', 2], ['fenrirsFang', 3], ['stompShockwave', 3]], common: ['vigor', 'hide', 'ruin', 'bane', 'reach', 'knockback', 'cinderEdge', 'ashenHeart', 'rimeTouch', 'wintersGrip', 'stormCall', 'thunderhead', 'stoneSkin', 'faultLine', 'tidecall', 'undercurrent'] }
  };

  /* B4: one boon per stat per character. Boon stat sets list every stat a
     boon changes. A character's own + common pool has no stat in two boons,
     and boss upgrades stay inside their base boon's own stat set. */
  const BOON_STATS = {
    whetstone: ['damage'], pierce: ['damage'], counter: ['damage'],
    sweep: ['reach', 'area'], reach: ['reach', 'area'],
    parry: ['armour'], hide: ['armour'],
    fury: ['attackSpeed'], boots: ['moveSpeed'], vigor: ['maxHealth'],
    wind: ['dashRecharge'], thirst: ['healing'], ruin: ['criticalChance'],
    bane: ['bossDamage'], stagger: ['stagger', 'bossDamage'], knockback: ['knockback'],
    skaldsEdge: ['passiveProjectile'], gungnirsShade: ['passiveProjectile'], dancingAxe: ['passiveProjectile'], fenrirsFang: ['passiveProjectile'],
    whirlingSteel: ['passiveZone'], spearGrove: ['passiveZone'], emberAxeRing: ['passiveZone'], stompShockwave: ['passiveZone'],
    cinderEdge: ['elementBurn'], ashenHeart: ['elementBurnAmp'], rimeTouch: ['elementChill'], wintersGrip: ['elementChillCrit'],
    stormCall: ['elementStorm'], thunderhead: ['elementThunder'], stoneSkin: ['elementStone'], faultLine: ['elementFault'],
    tidecall: ['elementTide'], undercurrent: ['elementUnder']
  };
  const BOON_UPGRADE_STATS = {
    whetstone: ['damage'], pierce: ['damage'], counter: ['damage'],
    sweep: ['reach', 'area'], reach: ['reach', 'area'],
    parry: ['armour'], hide: ['armour'],
    fury: ['attackSpeed'], boots: ['moveSpeed'], vigor: ['maxHealth'],
    wind: ['dashRecharge'], thirst: ['healing'], ruin: ['criticalChance'],
    bane: ['bossDamage'], stagger: ['stagger', 'bossDamage'], knockback: ['knockback'],
    skaldsEdge: ['passiveProjectile'], gungnirsShade: ['passiveProjectile'], dancingAxe: ['passiveProjectile'], fenrirsFang: ['passiveProjectile'],
    whirlingSteel: ['passiveZone'], spearGrove: ['passiveZone'], emberAxeRing: ['passiveZone'], stompShockwave: ['passiveZone'],
    cinderEdge: [], ashenHeart: [], rimeTouch: [], wintersGrip: [], stormCall: [], thunderhead: [], stoneSkin: [], faultLine: [], tidecall: [], undercurrent: []
  };
  /* Eight passive boons, two per class: one homing projectile and one damage
     zone. Stats stay far apart by class. Stack formulas (s = new stack):
     damage base*(1+.40*(s-1)); interval base*max(.40,1-.12*(s-1));
     radius base*(1+.07*(s-1)); knockback base*(1+.10*(s-1)). */
  const PASSIVE_BOONS = {
    skaldsEdge: { id: 'skaldsEdge', name: "SKALD'S EDGE", classId: 'halvar', type: 'projectile', fx: 'spell_icelance', color: '#a9c4dc',
      flavour: 'The dead still sing of steel.', base: { damage: 14, interval: 1.5, range: 420, knockback: 10 } },
    whirlingSteel: { id: 'whirlingSteel', name: 'WHIRLING STEEL', classId: 'halvar', type: 'zone', fx: 'geyser', color: '#a9c4dc',
      flavour: 'A ring of honed memory.', base: { damage: 5, interval: 0.7, radius: 210, knockback: 3 } },
    gungnirsShade: { id: 'gungnirsShade', name: "GUNGNIR'S SHADE", classId: 'astrid', type: 'projectile', fx: 'spell_lightbolt', color: '#d9b566',
      flavour: 'A spear that never sleeps.', base: { damage: 6, interval: 0.7, range: 460, knockback: 5, pierces: 1 } },
    spearGrove: { id: 'spearGrove', name: 'SPEAR GROVE', classId: 'astrid', type: 'zone', fx: 'earth_spike', color: '#d9b566',
      flavour: 'The ground answers her call.', base: { damage: 26, interval: 1.6, radius: 80, knockback: 42 } },
    dancingAxe: { id: 'dancingAxe', name: 'DANCING AXE', classId: 'sigrun', type: 'projectile', fx: 'spell_fireball', color: '#d16a38',
      flavour: 'It returns. It always returns.', base: { damage: 46, interval: 3.4, range: 420, knockback: 40 } },
    emberAxeRing: { id: 'emberAxeRing', name: 'EMBER AXE RING', classId: 'sigrun', type: 'zone', fx: 'tornado', color: '#d16a38',
      flavour: 'Embers remember the forge.', base: { damage: 15, interval: 0.9, radius: 105, knockback: 24 } },
    fenrirsFang: { id: 'fenrirsFang', name: "FENRIR'S FANG", classId: 'bjorn', type: 'projectile', fx: 'spell_arcanebolt', color: '#c9655a', tint: '#c9655a',
      flavour: 'The wolf hunts without you.', base: { damage: 4, interval: 0.38, range: 380, knockback: 3 } },
    stompShockwave: { id: 'stompShockwave', name: 'STOMP SHOCKWAVE', classId: 'bjorn', type: 'zone', fx: 'rocks', color: '#c9655a',
      flavour: 'The earth flinches first.', base: { damage: 7, interval: 0.55, radius: 145, knockback: 14 } }
  };
  const PASSIVE_BOON_IDS = Object.keys(PASSIVE_BOONS);
  function passiveBoonIs(id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(PASSIVE_BOONS, id); }
  function passiveBoonBase(id) { return passiveBoonIs(id) ? PASSIVE_BOONS[id] : null; }
  function passiveBoonStats(id, stacks) {
    const def = passiveBoonBase(id);
    if (!def) return null;
    const s = Math.max(1, Number(stacks) || 1), b = def.base;
    const out = {
      stacks: s, type: def.type, fx: def.fx, color: def.color, classId: def.classId, tint: def.tint || null,
      damage: b.damage * (1 + 0.40 * (s - 1)),
      interval: b.interval * Math.max(0.40, 1 - 0.12 * (s - 1)),
      knockback: b.knockback * (1 + 0.10 * (s - 1))
    };
    if (b.range) out.range = b.range;
    if (b.radius) out.radius = b.radius * (1 + 0.07 * (s - 1));
    out.pierces = b.pierces || 0;
    return out;
  }
  function passiveBoonStacks(list, upgraded, id) {
    let n = 0;
    if (Array.isArray(list)) for (const x of list) if (x === id) n++;
    if (Array.isArray(upgraded)) for (const x of upgraded) if (x === id) n++;
    return n;
  }
  /* Removed duplicates for each class. Old saves map the removed id to the
     kept boon for that class and keep every stack. */
  const BOON_MERGES = {
    halvar: { reach: 'sweep', hide: 'parry' },
    astrid: { whetstone: 'pierce' },
    sigrun: { bane: 'stagger' },
    bjorn: { whetstone: 'counter' }
  };
  function boonStats(id) {
    return Object.prototype.hasOwnProperty.call(BOON_STATS, id) ? BOON_STATS[id].slice() : [];
  }
  function remapBoonId(classId, id) {
    const map = BOON_MERGES[classId];
    return map && typeof id === 'string' && Object.prototype.hasOwnProperty.call(map, id) ? map[id] : id;
  }
  function remapBoonList(classId, list) {
    return Array.isArray(list) ? list.map(id => remapBoonId(classId, id)) : [];
  }

  /* A boon the player has not been offered yet is this many times as likely
     as one already seen. The base pool weights and the common-card rule stay
     exactly as before, so a fully experienced player sees the old odds. */
  /* Five elements, ten elemental boons, ten pair combo synergies. Element
     boons join every class common pool. Holding at least one boon of an
     element turns it on; extra copies do not add another element stack. */
  const ELEMENTS = {
    ember: { id: 'ember', name: 'EMBER', color: '#e8612e', tagline: 'Burns foes over time', sigil: 'assets/icons/elements/ember.png' },
    frost: { id: 'frost', name: 'FROST', color: '#8fd8ff', tagline: 'Chills and slows foes', sigil: 'assets/icons/elements/frost.png' },
    storm: { id: 'storm', name: 'STORM', color: '#f2c94c', tagline: 'Calls lightning on foes', sigil: 'assets/icons/elements/storm.png' },
    earth: { id: 'earth', name: 'EARTH', color: '#9fb56b', tagline: 'Knockback and stagger', sigil: 'assets/icons/elements/earth.png' },
    tide: { id: 'tide', name: 'TIDE', color: '#5fe0c8', tagline: 'Heals you as you fight', sigil: 'assets/icons/elements/tide.png' }
  };
  const ELEMENT_ORDER = ['ember', 'frost', 'storm', 'earth', 'tide'];
  const ELEMENT_BOONS = {
    cinderEdge: { id: 'cinderEdge', element: 'ember', name: 'CINDER EDGE', desc: 'Your hits set foes alight: 3 damage/s for 3 s. Stacks up to 3 times.', big: '3', label: 'DMG/S · FOR 3 S', detail: 'STACKS UP TO 3 · 9 DMG/S MAX', flavour: 'The blade remembers the pyre.' },
    ashenHeart: { id: 'ashenHeart', element: 'ember', name: 'ASHEN HEART', desc: 'Burning foes take 15% more damage from your hits.', big: '+15%', label: 'DAMAGE TAKEN · HITS', detail: 'ON BURNING FOES', flavour: 'What burns, feeds the fire.' },
    rimeTouch: { id: 'rimeTouch', element: 'frost', name: 'RIME TOUCH', desc: 'Your hits chill foes: 20% slower moves and attacks for 2 s.', big: '-20%', label: 'MOVE + ATTACK SPEED', detail: 'FOR 2 S · CHILL', flavour: 'Winter follows your hand.' },
    wintersGrip: { id: 'wintersGrip', element: 'frost', name: "WINTER'S GRIP", desc: 'Your hits on a chilled foe have 15% more critical chance. Bosses chill at half strength.', big: '+15%', label: 'CRIT CHANCE', detail: 'ON CHILLED FOES · BOSSES CHILL HALF', flavour: 'The cold finds every seam.' },
    stormCall: { id: 'stormCall', element: 'storm', name: 'STORM CALL', desc: 'Every 5th hit calls lightning on 2 nearby foes for 12 damage.', big: '12', label: 'DMG · EVERY 5TH HIT', detail: '2 NEARBY FOES · LIGHTNING', flavour: 'The sky answers steel.' },
    thunderhead: { id: 'thunderhead', element: 'storm', name: 'THUNDERHEAD', desc: 'Your critical hits call a second bolt for 60% damage.', big: '60%', label: 'DAMAGE · 2ND BOLT', detail: 'ON CRITICAL HITS', flavour: 'A second bolt for the bold.' },
    stoneSkin: { id: 'stoneSkin', element: 'earth', name: 'STONE SKIN', desc: 'Take 4 less damage from each hit (min 1) and 30% less knockback.', big: '-4', label: 'DAMAGE PER HIT', detail: 'MIN 1 · -30% KNOCKBACK', flavour: 'The mountain does not flinch.' },
    faultLine: { id: 'faultLine', element: 'earth', name: 'FAULT LINE', desc: 'Your knockback pushes 30% farther and staggers foes for 0.35 s.', big: '+30%', label: 'KNOCKBACK', detail: 'STAGGERS FOES 0.35 S', flavour: 'The ground gives way.' },
    tidecall: { id: 'tidecall', element: 'tide', name: 'TIDECALL', desc: 'Every 8th hit restores 2 health.', big: '+2', label: 'HEALTH · EVERY 8TH HIT', detail: 'HEALS ON HIT', flavour: 'The sea gives back.' },
    undercurrent: { id: 'undercurrent', element: 'tide', name: 'UNDERCURRENT', desc: 'Killing a foe you hit in the last 3 s restores 3 health.', big: '+3', label: 'HEALTH · ON KILL', detail: 'FOE HIT WITHIN 3 S', flavour: 'The deep takes its due.' }
  };
  const ELEMENT_BOON_IDS = Object.keys(ELEMENT_BOONS);
  function elementBoonDef(id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(ELEMENT_BOONS, id) ? ELEMENT_BOONS[id] : null; }
  function elementBoonOf(id) { const d = elementBoonDef(id); return d ? d.element : null; }
  function elementCounts(list) {
    const els = Object.create(null);
    if (!Array.isArray(list)) return els;
    for (const id of list) { const el = elementBoonOf(id); if (el) els[el] = (els[el] || 0) + 1; }
    return els;
  }
  function elementPresence(list, out) {
    const res = out || [];
    res.length = 0;
    if (!Array.isArray(list)) return res;
    for (const el of ELEMENT_ORDER) {
      for (let i = 0; i < list.length; i++) {
        if (elementBoonOf(list[i]) === el) { res.push(el); break; }
      }
    }
    return res;
  }
  function elementComboMet(combo, els) { return combo.els.every(el => (els[el] || 0) >= 1); }
  /* Named boon synergies. Each turns on when the player holds the listed
     stacks of every required boon. power is added to the boss scaling.
     The effects live in js/game.js; the rules are pure data for tests. */
  const BOON_SYNERGIES = [
    { id: 'grindstoneFury', name: 'GRINDSTONE FURY', req: [['whetstone', 2], ['fury', 2]], power: .30 },
    { id: 'redFrenzy', name: 'RED FRENZY', req: [['thirst', 2], ['fury', 2]], power: .25 },
    { id: 'shieldWall', name: 'SHIELD WALL', req: [['parry', 4]], power: .25 },
    { id: 'kingsbane', name: 'KINGSBANE', req: [['ruin', 2], ['bane', 2]], power: .30 },
    { id: 'whirlwind', name: 'WHIRLWIND', req: [['sweep', 6]], power: .25 },
    { id: 'giantFeller', name: 'GIANT FELLER', req: [['stagger', 4]], power: .25 },
    { id: 'windrider', name: 'WINDRIDER', req: [['boots', 2], ['wind', 2]], power: .25 },
    { id: 'riposteMaster', name: 'RIPOSTE MASTER', req: [['counter', 4]], power: .25 },
    { id: 'skewer', name: 'SKEWER', req: [['pierce', 3], ['reach', 3]], power: .25 },
    { id: 'jarlsBulwark', name: "JARL'S BULWARK", req: [['vigor', 3], ['hide', 3]], power: .35 },
    { id: 'doomgrinder', name: 'DOOMGRINDER', req: [['whetstone', 2], ['fury', 2], ['ruin', 2]], power: .30 },
    { id: 'lastStand', name: 'LAST STAND', req: [['vigor', 2], ['hide', 2], ['thirst', 2]], power: .25 }
  ];
  /* Ten pair combos: any one boon of each element turns the pair on.
     More copies of an element do not add another stack for combos. */
  const ELEMENT_COMBOS = [
    { id: 'steamBurst', name: 'STEAM BURST', els: ['ember', 'frost'], power: .15, effect: 'HITTING A BURNING, CHILLED FOE BLASTS STEAM: 20 DAMAGE IN A 110 PX CIRCLE. ONCE PER FOE EVERY 2 S.' },
    { id: 'wildfire', name: 'WILDFIRE', els: ['ember', 'storm'], power: .15, effect: 'STORM CALL BOLTS SET FOES ALIGHT AND SPREAD ANY BURN THEY CARRY TO EVERY FOE THE ARC JUMPS TO.' },
    { id: 'moltenCore', name: 'MOLTEN CORE', els: ['ember', 'earth'], power: .15, effect: 'KNOCKING BACK A BURNING FOE LEAVES A MOLTEN PATCH: 60 PX RADIUS, 8 DMG/S, 3 S.' },
    { id: 'scaldingMist', name: 'SCALDING MIST', els: ['ember', 'tide'], power: .15, effect: '30% OF ALL BURN DAMAGE HEALS YOU.' },
    { id: 'blizzard', name: 'BLIZZARD', els: ['frost', 'storm'], power: .15, effect: 'STORM CALL CHILLS ITS TARGETS FOR 2 S. CHILLED FOES TAKE 30% MORE DAMAGE FROM STORM CALL.' },
    { id: 'permafrost', name: 'PERMAFROST', els: ['frost', 'earth'], power: .15, effect: 'KNOCKING BACK A CHILLED FOE FREEZES IT SOLID FOR 0.6 S. BOSSES ARE IMMUNE.' },
    { id: 'blackIce', name: 'BLACK ICE', els: ['frost', 'tide'], power: .15, effect: 'DASHING LEAVES AN ICE SLICK FOR 2 S: 70 PX RADIUS, CHILLS FOES INSIDE.' },
    { id: 'earthshock', name: 'EARTHSHOCK', els: ['storm', 'earth'], power: .15, effect: 'STORM CALL SHAKES THE GROUND: STRUCK FOES KNOCK BACK AND STAGGER OTHER FOES WITHIN 90 PX FOR 0.4 S.' },
    { id: 'tempest', name: 'TEMPEST', els: ['storm', 'tide'], power: .15, effect: 'STORM CALL STRIKES ONE MORE FOE: 3 TOTAL. HEAL 1 HEALTH PER FOE STRUCK.' },
    { id: 'quagmire', name: 'QUAGMIRE', els: ['earth', 'tide'], power: .15, effect: 'KNOCKED-BACK FOES ARE SLOWED 30% AND TAKE 10% MORE DAMAGE FOR 2 S. BOSSES TAKE THE DAMAGE ONLY.' }
  ];
  for (const c of ELEMENT_COMBOS) { c.req = c.els.map(el => [el, 1]); c.elementCombo = true; }
  function elementComboById(id) { return ELEMENT_COMBOS.find(c => c.id === id) || null; }
  /* Three Rails families (Round 23): every boon belongs to one family.
     TEMPER = the 16 basic stat boons, ART = the 8 class passives,
     RUNE = the 10 elemental boons. */
  const BOON_FAMILIES = {
    temper: { id: 'temper', name: 'TEMPER', color: '#e3a55e', tagline: 'Body & weapon stats' },
    art: { id: 'art', name: 'ART', color: '#a9c4dc', tagline: 'Auto strikes' },
    rune: { id: 'rune', name: 'RUNE', color: '#d9c49b', tagline: 'Elements & combos' }
  };
  const TEMPER_BOON_IDS = ['whetstone', 'fury', 'boots', 'vigor', 'wind', 'thirst', 'ruin', 'bane', 'stagger', 'knockback', 'pierce', 'reach', 'counter', 'hide', 'sweep', 'parry'];
  const TEMPER_STACK_CAP = 3, ART_STACK_CAP = 3;
  function classArtIds(classId) {
    const id = classId && typeof classId === 'string' ? classId : 'halvar';
    if (typeof PASSIVE_BOONS === 'undefined' || !PASSIVE_BOONS) return [];
    return Object.keys(PASSIVE_BOONS).filter(k => PASSIVE_BOONS[k].classId === id);
  }
  function boonFamily(id) {
    if (elementBoonDef(id)) return 'rune';
    if (typeof passiveBoonIs === 'function' && passiveBoonIs(id)) return 'art';
    if (TEMPER_BOON_IDS.indexOf(id) !== -1) return 'temper';
    return null;
  }
  /* Combo Surge copy for the ten pair combos. The first activation in a run
     fires the burst once; the active combo stays on for the rest of the run. */
  const ELEMENT_SURGES = {
    steamBurst: { id: 'steamBurst', text: 'BLAST ALL FOES WITHIN 180 PX FOR 30 DMG AND CHILL THEM FOR 3 S.' },
    wildfire: { id: 'wildfire', text: 'LIGHTNING STRIKES UP TO 5 FOES ON SCREEN FOR 20 DMG AND IGNITES THEM.' },
    moltenCore: { id: 'moltenCore', text: 'A MOLTEN RING BURSTS AROUND YOU: 160 PX, 25 DMG, 120 PX KNOCKBACK, 3 SLAG PATCHES.' },
    scaldingMist: { id: 'scaldingMist', text: 'HEAL 30 HEALTH AND SCORCH EVERY FOE WITHIN 160 PX FOR 15 DMG.' },
    blizzard: { id: 'blizzard', text: 'CHILL EVERY FOE ON SCREEN FOR 4 S AND CALL 3 BOLTS ON THE NEAREST FOES FOR 20 DMG EACH.' },
    permafrost: { id: 'permafrost', text: 'FREEZE EVERY REGULAR FOE WITHIN 200 PX FOR 1.2 S AND KNOCK THEM BACK 80 PX.' },
    blackIce: { id: 'blackIce', text: 'LEAVE A LARGE ICE SLICK (140 PX, 4 S) UNDER EVERY FOE WITHIN 200 PX AND HEAL 10 HEALTH.' },
    earthshock: { id: 'earthshock', text: 'A 220 PX SHOCKWAVE STAGGERS ALL FOES 0.8 S, KNOCKS THEM BACK 140 PX AND DEALS 15 DMG.' },
    tempest: { id: 'tempest', text: 'CHAIN LIGHTNING HITS UP TO 6 FOES FOR 18 DMG EACH AND HEALS 2 HEALTH PER FOE HIT.' },
    quagmire: { id: 'quagmire', text: 'ALL FOES ON SCREEN ARE SLOWED 40% AND TAKE 15% MORE DAMAGE FOR 4 S. HEAL 8 HEALTH.' }
  };
  function elementSurgeById(id) { return Object.prototype.hasOwnProperty.call(ELEMENT_SURGES, id) ? ELEMENT_SURGES[id] : null; }
  function boonCountMap(list) {
    const counts = Object.create(null);
    if (!Array.isArray(list)) return counts;
    for (const id of list) if (typeof id === 'string' && id) counts[id] = (counts[id] || 0) + 1;
    return counts;
  }
  function synergyReqMet(req, counts) {
    return req.every(r => (counts[r[0]] || 0) >= r[1]);
  }
  function allSynergyDefs() { return BOON_SYNERGIES.concat(ELEMENT_COMBOS); }
  function synergyActiveFor(def, counts, els) {
    if (def.elementCombo) return elementComboMet(def, els);
    return synergyReqMet(def.req, counts);
  }
  /** Active synergy definitions for a boon id list, including element pairs. */
  function activeSynergiesFromCounts(counts, els) {
    const e = els || Object.create(null);
    return allSynergyDefs().filter(s => synergyActiveFor(s, counts, e));
  }
  function activeSynergies(list) {
    return activeSynergiesFromCounts(boonCountMap(list), elementCounts(list));
  }
  function synergyById(id) {
    return allSynergyDefs().find(s => s.id === id) || null;
  }
  /** Synergies that one more copy of boon id would finish right now. */
  function synergiesFinishedBy(list, id) {
    if (typeof id !== 'string' || !id || id.indexOf('up:') === 0) return [];
    const counts = boonCountMap(list), els = elementCounts(list);
    const before = new Set(activeSynergiesFromCounts(counts, els).map(s => s.id));
    const next = Object.assign(Object.create(null), counts);
    next[id] = (next[id] || 0) + 1;
    const nextEls = Object.assign(Object.create(null), els);
    const el = elementBoonOf(id);
    if (el) nextEls[el] = (nextEls[el] || 0) + 1;
    return activeSynergiesFromCounts(next, nextEls).filter(s => {
      if (before.has(s.id)) return false;
      return s.elementCombo ? s.els.indexOf(el) !== -1 : s.req.some(r => r[0] === id);
    });
  }
  /** Power added by active synergies for one boon id list. */
  function synergyPowerOf(list) {
    return activeSynergies(list).reduce((sum, s) => sum + (Number(s.power) || 0), 0);
  }

  const BOON_UNSEEN_MULT = 2;

  /**
   * Build a set of boon ids from a seen/picked history. Accepts an array, a
   * Set or nothing; non-string entries and duplicates are ignored.
   * @param {Iterable<string>|null|undefined} list
   * @returns {Set<string>}
   */
  function boonSet(list) {
    const set = new Set();
    if (!list || typeof list === 'string' || typeof list[Symbol.iterator] !== 'function') return set;
    for (const id of list) if (typeof id === 'string' && id) set.add(id);
    return set;
  }

  /**
   * Sanitise one boon history list for saves and network messages. Keeps
   * valid ids only, removes duplicates and preserves first-seen order.
   * @param {*} raw raw stored value
   * @param {string[]} [validIds] valid boon ids; omitted means any non-empty string
   * @param {number} [cap=500] maximum list length
   * @returns {string[]}
   */
  function cleanBoonValidSet(validIds) {
    return Array.isArray(validIds) ? new Set(validIds) : null;
  }
  function cleanBoonLimit(cap) {
    return Math.max(0, cap == null ? SAVE_UPGRADES_MAX : parseInt(cap, 10) || 0);
  }
  function boonIdUsable(id, valid, seen) {
    if (typeof id !== 'string' || !id || seen.has(id)) return false;
    return !valid || valid.has(id);
  }
  function cleanBoonList(raw, validIds, cap) {
    if (!Array.isArray(raw)) return [];
    const valid = cleanBoonValidSet(validIds);
    const limit = cleanBoonLimit(cap);
    const seen = new Set(), out = [];
    // Bound the scan as well as the result: a giant hostile array of invalid
    // entries must not keep the main thread busy.
    const scanLimit = Math.min(raw.length, limit * 4 + 64);
    for (let i = 0; i < scanLimit; i++) {
      if (out.length >= limit) break;
      const id = raw[i];
      if (!boonIdUsable(id, valid, seen)) continue;
      seen.add(id); out.push(id);
    }
    return out;
  }

  /**
   * Pick one id from weighted [id, weight] entries.
   * @param {Array<[string, number]>} entries
   * @param {() => number} [rng] random source returning 0..1
   * @returns {string|null} null when no entry has positive weight
   */
  function weightedPick(entries, rng) {
    const rand = rng || Math.random;
    let total = 0;
    for (const e of entries) total += e[1];
    if (total <= 0) return null;
    let roll = rand() * total;
    for (const e of entries) { roll -= e[1]; if (roll < 0) return e[0]; }
    return entries[entries.length - 1][0];
  }

  /**
   * Draw n distinct ids from a plain id list (used for practice/test rolls).
   * @param {string[]} ids
   * @param {number} n
   * @param {() => number} [rng]
   * @returns {string[]}
   */
  function rollPool(ids, n, rng) {
    const rand = rng || Math.random;
    const pool = ids.slice(), out = [];
    const want = Math.max(0, n | 0);
    while (out.length < want && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    return out;
  }

  /**
   * Roll the n boon cards shown to a player of the given class.
   * The first card always comes from the class pool, the second too when two
   * or more cards are drawn, and the last card is a common boon 1 time in 4.
   * A boon missing from the player's seen history is BOON_UNSEEN_MULT times
   * as likely as an already seen boon; base weights are unchanged.
   * @param {string} classId class id ('bjorn' | 'astrid' | 'halvar' | 'sigrun')
   * @param {number} n number of cards
   * @param {() => number} [rng] random source returning 0..1
   * @param {Iterable<string>|null} [seen] boon ids this player has been offered
   * @returns {string[]} distinct boon ids
   */
  function boonPoolFor(classId) {
    return Object.prototype.hasOwnProperty.call(BOON_POOLS, classId) ? BOON_POOLS[classId] : BOON_POOLS.halvar;
  }
  function boonIsOwned(id, own) {
    for (const e of own) if (e[0] === id) return true;
    return false;
  }
  function boonCommonEntries(pool) {
    const common = [];
    for (const id of pool.common) if (!boonIsOwned(id, pool.own)) common.push([id, 1]);
    return common;
  }
  function boonHistoryWeight(id, seenSet) {
    return seenSet.has(id) ? 1 : BOON_UNSEEN_MULT;
  }
  function boonAvailableEntries(entries, out, seenSet) {
    return entries
      .filter(e => out.indexOf(e[0]) === -1)
      .map(e => [e[0], e[1] * boonHistoryWeight(e[0], seenSet)]);
  }
  function boonOwnLeft(own, out) {
    return own.some(e => out.indexOf(e[0]) === -1);
  }
  function boonTakeFrom(entries, out, seenSet, rand) {
    const id = weightedPick(boonAvailableEntries(entries, out, seenSet), rand);
    if (id) out.push(id);
    return !!id;
  }
  function boonTakeEither(takeOwn, takeCommon) {
    return takeOwn() || takeCommon();
  }
  function boonTakeTwoLeft(own, out, takeOwn, takeCommon) {
    if (boonOwnLeft(own, out) && takeOwn()) return true;
    return takeCommon();
  }
  function boonTakeLastCard(own, out, takeOwn, takeCommon, rand) {
    if (!boonOwnLeft(own, out) || rand() >= .75) return boonTakeEither(takeCommon, takeOwn);
    return takeOwn();
  }
  function rollUpgradesFor(classId, n, rng, seen) {
    const rand = rng || Math.random;
    const pool = boonPoolFor(classId);
    const own = pool.own;
    const common = boonCommonEntries(pool);
    const seenSet = boonSet(seen);
    const out = [];
    const takeOwn = () => boonTakeFrom(own, out, seenSet, rand);
    const takeCommon = () => boonTakeFrom(common, out, seenSet, rand);
    while (out.length < n) {
      let ok;
      if (out.length === 0) ok = boonTakeEither(takeOwn, takeCommon);
      else if (n - out.length >= 2) ok = boonTakeTwoLeft(own, out, takeOwn, takeCommon);
      else ok = boonTakeLastCard(own, out, takeOwn, takeCommon, rand);
      if (!ok) break;
    }
    return out;
  }

  /* Three Rails offer builder: row 1 Temper, row 2 Art, row 3 Rune.
     Each rail offers only boons under its stack cap (or an unowned Rune);
     a capped/owned rail returns nothing so the picker can show fewer rows.
     If a class has no Art to offer, the Art row becomes a second Temper. */
  function classTemperIds(classId) {
    const pool = boonPoolFor(classId), out = [];
    const add = (id) => { if (TEMPER_BOON_IDS.indexOf(id) !== -1 && out.indexOf(id) === -1) out.push(id); };
    for (const e of pool.own) add(e[0]);
    for (const id of pool.common) add(id);
    return out;
  }
  function railWeightedPick(ids, rand, seenSet) {
    const entries = [];
    for (const id of ids) entries.push([id, boonHistoryWeight(id, seenSet)]);
    return weightedPick(entries, rand);
  }
  function railReadyPick(ids, counts, rand, seenSet, cap) {
    const ready = ids.filter(id => (counts[id] || 0) < cap);
    return ready.length ? railWeightedPick(ready, rand, seenSet) : null;
  }
  function rollRailTemper(classId, counts, rand, seenSet) {
    return railReadyPick(classTemperIds(classId), counts, rand, seenSet, TEMPER_STACK_CAP);
  }
  function rollRailArt(classId, counts, rand, seenSet, temper) {
    const arts = classArtIds(classId);
    const art = railReadyPick(arts, counts, rand, seenSet, ART_STACK_CAP);
    if (art) return art;
    const alt = classTemperIds(classId).filter(id => id !== temper);
    return railReadyPick(alt, counts, rand, seenSet, TEMPER_STACK_CAP);
  }
  function rollRailRune(counts, rand, seenSet) {
    const unownedRunes = ELEMENT_BOON_IDS.filter(id => !(counts[id] > 0));
    return unownedRunes.length ? railWeightedPick(unownedRunes, rand, seenSet) : null;
  }
  function threeRailArgs(n, rng) {
    return { rand: typeof rng === 'function' ? rng : Math.random, want: n == null ? 3 : Math.max(0, Math.floor(n) || 0) };
  }
  function rollThreeRailsFor(classId, n, rng, seen, upgrades) {
    const args = threeRailArgs(n, rng), rand = args.rand, want = args.want;
    if (!want) return [];
    const seenSet = boonSet(seen), counts = boonCountMap(upgrades), out = [];
    const temper = rollRailTemper(classId, counts, rand, seenSet);
    if (temper) out.push(temper);
    if (want < 2) return out;
    const art = rollRailArt(classId, counts, rand, seenSet, temper);
    if (art) out.push(art);
    if (want < 3) return out;
    const rune = rollRailRune(counts, rand, seenSet);
    if (rune) out.push(rune);
    return out;
  }

  /* ------------------------------------------------------------
     FLOOR-PLANE AIM — player attacks follow the arena floor axes
     ------------------------------------------------------------
     An aim angle is an azimuth on the floor plane. On screen the same
     direction is squashed by GYS (the arena's floor perspective), so the
     attack arcs, lunges, blocks and hit tests all use that one plane.
     Player attacks and aim rays start at the middle of the sprite, 64 px
     above the feet; ground markers stay on the feet point. */

  /** One shared size factor for players, enemies, bosses and everything they
   *  hit with, draw with or stand on. 0.85 makes the arena feel bigger. */
  const FIGHTER_SCALE = 0.85;

  /** Screen height of the middle of a player sprite above its feet anchor. */
  const PLAYER_MID_Y = 64 * FIGHTER_SCALE;

  /**
   * Screen point at the middle of a sprite anchored at feet (x, y).
   * @param {number} x feet x
   * @param {number} y feet y
   * @returns {{x: number, y: number}}
   */
  function playerMidPoint(x, y) {
    return { x: Number(x) || 0, y: (Number(y) || 0) - PLAYER_MID_Y };
  }

  /**
   * Unit screen direction of a floor-plane aim angle. The y axis is squashed
   * by GYS, so e.g. straight down the floor is (0, 1) on screen after
   * normalising, and a 45 degree floor diagonal is flatter than 45 on screen.
   * @param {number} angle floor azimuth in radians
   * @returns {{x: number, y: number}}
   */
  function aimScreenDir(angle) {
    const a = isFinite(angle) ? Number(angle) : 0;
    const x = Math.cos(a), y = Math.sin(a) * GYS;
    const l = Math.hypot(x, y);
    return { x: x / l, y: y / l };
  }

  /**
   * Floor azimuth from a screen-space offset (dx, dy): undo the GYS squash.
   * @param {number} dx screen x offset
   * @param {number} dy screen y offset
   * @returns {number} floor azimuth in radians
   */
  function screenToFloorAngle(dx, dy) {
    const x = Number(dx) || 0, y = Number(dy) || 0;
    return Math.atan2(y / GYS, x);
  }

  /**
   * Screen-space angle of a floor azimuth (for sprite facing, 8-way turns).
   * @param {number} angle floor azimuth in radians
   * @returns {number} screen angle in radians
   */
  function floorToScreenAngle(angle) {
    const a = isFinite(angle) ? Number(angle) : 0;
    return Math.atan2(Math.sin(a) * GYS, Math.cos(a));
  }

  /**
   * Melee hit test in floor coordinates, matching the attack shape drawn on
   * the squashed floor plane by Art.drawPlayerAttack. The target offset is
   * un-squashed by GYS, and the target's ground circle radius is a floor
   * radius, so what the visible swing covers is exactly what it hits.
   * @param {{shape: string, angle: number, range: number, arc?: number, width?: number}} a attack
   * @param {number} px attacker foot x
   * @param {number} py attacker foot y
   * @param {number} tx target foot x
   * @param {number} ty target foot y
   * @param {number} tr target ground radius
   * @returns {boolean}
   */
  function meleeLineHit(a, dx, dy, ux, uy, R) {
    const L = a.range || 0, hw = (a.width || 0) * .5;
    if (L <= 0 || hw <= 0) return false;
    const along = dx * ux + dy * uy, perp = Math.abs(-dx * uy + dy * ux);
    const ca = clamp(along, 0, L), cp = Math.min(perp, hw);
    return Math.hypot(along - ca, perp - cp) <= R;
  }
  function meleeArcShape(a) {
    return { L: a.range || 0, half: Math.min(Math.PI, a.arc || 0) };
  }
  function meleeEdgeReach(dx, dy, angle, half, L, R) {
    for (const s of [-1, 1]) {
      const ea = angle + s * half;
      const ex = Math.cos(ea) * L, ey = Math.sin(ea) * L;
      const t = clamp((dx * ex + dy * ey) / (L * L), 0, 1);
      if (Math.hypot(dx - ex * t, dy - ey * t) <= R) return true;
    }
    return false;
  }
  function meleeTargetRadius(tr) {
    return Math.max(0, tr || 0);
  }
  function meleeAimAngle(a) {
    return Number(a.angle) || 0;
  }
  function floorMeleeHits(a, px, py, tx, ty, tr) {
    if (!a) return false;
    const dx = tx - px, dy = (ty - py) / GYS, d = Math.hypot(dx, dy);
    const R = meleeTargetRadius(tr);
    const angle = meleeAimAngle(a);
    const ux = Math.cos(angle), uy = Math.sin(angle);
    if (a.shape === 'line') return meleeLineHit(a, dx, dy, ux, uy, R);
    const shape = meleeArcShape(a);
    const L = shape.L, half = shape.half;
    if (L <= 0 || half <= 0) return false;
    if (d <= R) return true;
    if (d > L + R) return false;
    const phi = angDiff(Math.atan2(dy, dx), angle);
    if (Math.abs(phi) <= half) return true;
    // The target centre is outside the arc: its body circle can still reach an edge.
    return meleeEdgeReach(dx, dy, angle, half, L, R);
  }

  /**
   * Does a block facing this floor azimuth guard a hit coming from (sx, sy)?
   * The hit offset is un-squashed by GYS so the tested front arc matches the
   * ground arc drawn around the guard.
   * @param {number} angle floor facing azimuth
   * @param {number} halfArc half-width of the guarded front arc in radians
   * @param {number} px blocker foot x
   * @param {number} py blocker foot y
   * @param {number} sx hit source x
   * @param {number} sy hit source y
   * @returns {boolean}
   */
  function floorBlockFaces(angle, halfArc, px, py, sx, sy) {
    const dx = sx - px, dy = (sy - py) / GYS, d = Math.hypot(dx, dy);
    if (d < 2) return true;
    const a = Number(angle) || 0;
    return (dx * Math.cos(a) + dy * Math.sin(a)) / d >= Math.cos(halfArc);
  }

  /**
   * Advance the pre-charge hold timer. A tap shorter than the hold delay never
   * starts a charge; once the held time reaches the delay the charge begins
   * and the next frame builds charge from zero.
   * @param {number} holdT seconds held so far before charging
   * @param {number} dt frame step in seconds
   * @param {number} [delay] hold delay in seconds
   * @returns {{holdT: number, started: boolean}}
   */
  function chargeHoldStep(holdT, dt, delay) {
    const d = delay == null ? CHARGE_HOLD_DELAY : Math.max(0, Number(delay) || 0);
    const t = Math.max(0, Number(holdT) || 0) + Math.max(0, Number(dt) || 0);
    if (t >= d) return { holdT: 0, started: true };
    return { holdT: t, started: false };
  }

  /**
   * Advance the full-charge ready window. A full charge lasts `window`
   * seconds; the last `warn` seconds are the flashing warning and reaching
   * the end of the window expires the charge instead of firing it.
   * @param {number} readyT seconds the charge has been full so far
   * @param {number} dt frame step in seconds
   * @param {number} [window] seconds a full charge stays ready (default 4)
   * @param {number} [warn] seconds of flashing warning at the end (default 2)
   * @returns {{readyT: number, remaining: number, warning: boolean, expired: boolean}}
   */
  function chargeReadyStep(readyT, dt, window, warn) {
    const w = window == null ? CHARGE_READY_WINDOW : Math.max(0, Number(window) || 0);
    const wr = warn == null ? CHARGE_WARN_TIME : Math.max(0, Number(warn) || 0);
    const t = Math.max(0, Number(readyT) || 0) + Math.max(0, Number(dt) || 0);
    if (t >= w) return { readyT: w, remaining: 0, warning: false, expired: true };
    const remaining = w - t;
    return { readyT: t, remaining: remaining, warning: remaining <= wr, expired: false };
  }

  /**
   * Fade envelope for the short sprite pulse at the charge-ready moment.
   * Age is seconds since the ready window opened; ms is the pulse length
   * (charge.readyFlashMs) and strength is charge.readyFlash (0 turns it off).
   * The pulse starts at full strength and fades quickly with a quadratic
   * curve, reaching zero at ms.
   * @param {number} age seconds since the ready moment
   * @param {number} [ms=220] pulse length in milliseconds
   * @param {number} [strength=1] pulse strength (0 = off)
   * @returns {number} 0 at or after ms; strength at age 0; fades quadratically
   */
  function validFlashInput(age, len, strength) {
    return isFinite(strength) && strength > 0 && isFinite(len) && len > 0 && isFinite(age) && age >= 0 && age < len;
  }
  function chargeReadyFlashAlpha(age, ms, strength) {
    const s = strength == null ? 1 : Number(strength);
    const len = (ms == null ? 220 : Number(ms)) / 1000;
    const a = Number(age);
    if (!validFlashInput(a, len, s)) return 0;
    const left = 1 - a / len;
    return s * left * left;
  }

  /**
   * True only on the step that opens the ready window for one charge cycle.
   * The caller sets its own fired marker; later steps while the window stays
   * open have prevReadyT > 0 (or fired true) and return false.
   * @param {boolean} fired already fired in this charge cycle
   * @param {number} prevReadyT ready-window time before the step
   * @param {number} nextReadyT ready-window time after the step
   * @param {boolean} expired the step ended the window instead of opening it
   * @returns {boolean}
   */
  function chargeReadyFlashStart(fired, prevReadyT, nextReadyT, expired) {
    const prev = Number(prevReadyT) || 0;
    const next = Number(nextReadyT) || 0;
    return !fired && !expired && prev <= 0 && next > 0;
  }

  /**
   * Visual flight height and ground-shadow scale for a projectile. The arena
   * uses a tilted floor (GYS): height is the screen-vertical axis, so the
   * shot is drawn lifted above its floor point and its shadow stays on the
   * floor under it. Purely deterministic from the shot's age and seed so
   * co-op guests draw the same height without extra network fields. Combat
   * never reads this; hitboxes, speed and timing stay on the floor point.
   * @param {number} age seconds since the shot spawned
   * @param {number} [seed] per-shot random seed
   * @returns {{lift: number, shadow: number}} lift in screen px and shadow radius scale
   */
  function projectileFlight(age, seed) {
    const a = Number.isFinite(age) && age > 0 ? age : 0;
    const sd = Number.isFinite(seed) ? seed : 0;
    // Rise for the first 1.4 s, then settle, with a small hover bob.
    const rise = Math.sin(clamp(a / 1.4, 0, 1) * Math.PI);
    const bob = Math.sin(a * 6.2 + sd * 1.7);
    const lift = 38 + 20 * rise + 4 * bob;
    // The higher the shot, the smaller and fainter its ground shadow.
    const shadow = clamp(1 - (lift - 26) * .0095, .58, .94);
    return { lift, shadow };
  }

  /**
   * Shared radius and alpha for a projectile's floor shadow, derived from the
   * same flight helper the renderer uses. Both the real sprite path and the
   * vector fallback call this so their shadow geometry cannot drift apart.
   * @param {number} radius projectile hit radius
   * @param {number} age seconds since the shot spawned
   * @param {number} [seed] per-shot random seed
   * @returns {{lift: number, scale: number, radius: number, alpha: number}}
   */
  function projectileShadowSpec(radius, age, seed) {
    const r = Number.isFinite(radius) && radius > 0 ? radius : 12;
    const flight = projectileFlight(age, seed);
    return {
      lift: flight.lift,
      scale: flight.shadow,
      radius: Math.max(10, (r + 4) * flight.shadow),
      alpha: clamp(.56 - (flight.lift - 38) * .004, .36, .56)
    };
  }

  /**
   * Point inside a line marker drawn on the floor plane (scaled by GYS and
   * rotated by floor azimuth angle). The marker rectangle starts at (x, y)
   * and runs length floor units along angle, width floor units across it.
   * @param {number} px target foot x
   * @param {number} py target foot y
   * @param {number} x start x
   * @param {number} y start y
   * @param {number} angle floor azimuth in radians
   * @param {number} length
   * @param {number} width full width
   * @returns {boolean}
   */
  function inFloorLine(px, py, x, y, angle, length, width) {
    const a = Number(angle) || 0, c = Math.cos(a), s = Math.sin(a);
    const dx = px - x, dy = (py - y) / GYS;
    const along = dx * c + dy * s;
    const perp = Math.abs(-dx * s + dy * c);
    return along >= 0 && along <= length && perp <= width * .5;
  }

  /**
   * Point inside a cone marker drawn on the floor plane. The apex is at
   * (x, y), the centre line is floor azimuth angle, half is the half-angle
   * and length is the reach in floor units.
   * @param {number} px target foot x
   * @param {number} py target foot y
   * @param {number} x apex x
   * @param {number} y apex y
   * @param {number} angle floor azimuth in radians
   * @param {number} half half angle in radians
   * @param {number} length reach in floor units
   * @returns {boolean}
   */
  function inFloorCone(px, py, x, y, angle, half, length) {
    const dx = px - x, dy = (py - y) / GYS, d = Math.hypot(dx, dy);
    if (d > length) return false;
    if (d < 1e-6) return true;
    return Math.abs(angDiff(Math.atan2(dy, dx), Number(angle) || 0)) <= half;
  }

  /* ------------------------------------------------------------
     GROUND HIT SHAPES — must match the drawn ground markers exactly
     ------------------------------------------------------------ */

  /* ------------------------------------------------------------
     STAGE SPAWN PLACEMENT
     ------------------------------------------------------------ */

  /* Arena floor ellipse (same geometry as IB.ARENA) used to keep boss
     projectiles and attached effects inside the fighting floor. */
  const ARENA_FLOOR_DEFAULT = { cx: 640, cy: 462, rx: 560, ry: 224 };
  function arenaFloorSpec(arena) {
    const a = arena && typeof arena === 'object' ? arena : ARENA_FLOOR_DEFAULT;
    return {
      cx: Number.isFinite(a.cx) ? a.cx : ARENA_FLOOR_DEFAULT.cx,
      cy: Number.isFinite(a.cy) ? a.cy : ARENA_FLOOR_DEFAULT.cy,
      rx: Number.isFinite(a.rx) && a.rx > 0 ? a.rx : ARENA_FLOOR_DEFAULT.rx,
      ry: Number.isFinite(a.ry) && a.ry > 0 ? a.ry : ARENA_FLOOR_DEFAULT.ry
    };
  }
  /**
   * Squared, normalized distance from the arena centre. Values above 1 are
   * outside the floor ellipse.
   */
  function arenaFloorNorm(x, y, inset, arena) {
    const a = arenaFloorSpec(arena);
    const pad = Math.max(0, Number(inset) || 0);
    const rx = Math.max(1, a.rx - pad), ry = Math.max(1, a.ry - pad * .72);
    const nx = ((Number(x) || 0) - a.cx) / rx, ny = ((Number(y) || 0) - a.cy) / ry;
    return nx * nx + ny * ny;
  }
  function inArenaFloor(x, y, inset, arena) {
    return arenaFloorNorm(x, y, inset, arena) <= 1;
  }
  /** Clamp a point to the arena floor ellipse (inset keeps a sprite radius inside). */
  function clampToArenaFloor(x, y, inset, arena) {
    const a = arenaFloorSpec(arena);
    const pad = Math.max(0, Number(inset) || 0);
    const rx = Math.max(1, a.rx - pad), ry = Math.max(1, a.ry - pad * .72);
    const nx = ((Number(x) || 0) - a.cx) / rx, ny = ((Number(y) || 0) - a.cy) / ry;
    const l = Math.hypot(nx, ny);
    if (l > 1) {
      // Pull a hair inside (1e-9 of the radius) so rounding cannot leave the
      // clamped point a few ulps outside inArenaFloor on the next frame.
      const k = (1 - 1e-9) / l;
      return { x: a.cx + nx * k * rx, y: a.cy + ny * k * ry, hit: true };
    }
    return { x: Number(x) || 0, y: Number(y) || 0, hit: false };
  }

  const SPAWN_ARENA_DEFAULT = { cx: 640, cy: 462, rx: 560, ry: 224 };
  const SPAWN_PLAYER_CLEAR = 150;
  const SPAWN_ENEMY_GAP = 24;
  const SPAWN_TRY_LIMIT = 48;
  const SPAWN_WALL_PAD = 4;
  const SPAWN_FALLBACK_STEP = 16;

  function spawnList(value) { return Array.isArray(value) ? value : []; }
  function spawnNumber(value, fallback) { return Number.isFinite(value) ? value : fallback; }
  function spawnRadiusOf(value) { return Number.isFinite(value) && value > 0 ? value : 22; }

  function spawnContext(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    return {
      arena: o.arena || SPAWN_ARENA_DEFAULT,
      players: spawnList(o.players),
      radii: spawnList(o.radii),
      obstacles: spawnList(o.obstacles),
      blockers: spawnList(o.blockers),
      placed: [],
      minPlayerDist: spawnNumber(o.minPlayerDist, SPAWN_PLAYER_CLEAR),
      gap: spawnNumber(o.gap, SPAWN_ENEMY_GAP),
      tries: Math.max(1, Math.floor(spawnNumber(o.tries, SPAWN_TRY_LIMIT))),
      random: typeof o.random === 'function' ? o.random : Math.random
    };
  }

  function spawnInsideArena(x, y, r, arena) {
    const rx = arena.rx - r - SPAWN_WALL_PAD;
    const ry = arena.ry - r - SPAWN_WALL_PAD;
    if (!(rx > 0 && ry > 0)) return false;
    const nx = (x - arena.cx) / rx, ny = (y - arena.cy) / ry;
    return nx * nx + ny * ny <= 1;
  }

  function spawnClearOfObstacles(x, y, r, obstacles) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const reach = r + (o.r || 0);
      if (Math.hypot(x - o.x, y - o.y) < reach) return false;
    }
    return true;
  }

  function spawnClearOfPlaced(x, y, r, placed, gap) {
    for (let i = 0; i < placed.length; i++) {
      const s = placed[i];
      const reach = r + s.r + gap;
      if (Math.hypot(x - s.x, y - s.y) < reach) return false;
    }
    return true;
  }

  function spawnNearestPlayerDist(x, y, players) {
    let best = Infinity;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < best) best = d;
    }
    return best;
  }

  function spawnSpotOpen(x, y, r, ctx) {
    if (!spawnInsideArena(x, y, r, ctx.arena)) return false;
    if (!spawnClearOfObstacles(x, y, r, ctx.obstacles)) return false;
    if (!spawnClearOfPlaced(x, y, r, ctx.blockers, ctx.gap)) return false;
    if (!spawnClearOfPlaced(x, y, r, ctx.placed, ctx.gap)) return false;
    return spawnNearestPlayerDist(x, y, ctx.players) >= ctx.minPlayerDist;
  }

  function spawnRandomPoint(r, arena, random) {
    const rx = Math.max(1, arena.rx - r - SPAWN_WALL_PAD);
    const ry = Math.max(1, arena.ry - r - SPAWN_WALL_PAD);
    const a = clamp(Number(random()) || 0, 0, 1) * Math.PI * 2;
    const rr = Math.sqrt(clamp(Number(random()) || 0, 0, 1));
    return { x: arena.cx + Math.cos(a) * rx * rr, y: arena.cy + Math.sin(a) * ry * rr };
  }

  function spawnFurthestOpen(r, ctx) {
    const rx = Math.max(0, ctx.arena.rx - r - SPAWN_WALL_PAD);
    const ry = Math.max(0, ctx.arena.ry - r - SPAWN_WALL_PAD);
    const nx = Math.max(1, Math.ceil(2 * rx / SPAWN_FALLBACK_STEP));
    const ny = Math.max(1, Math.ceil(2 * ry / SPAWN_FALLBACK_STEP));
    const dx = 2 * rx / nx, dy = 2 * ry / ny;
    let best = null, bestDist = -1;
    for (let iy = 0; iy <= ny; iy++) {
      const y = ctx.arena.cy - ry + iy * dy;
      for (let ix = 0; ix <= nx; ix++) {
        const x = ctx.arena.cx - rx + ix * dx;
        if (!spawnSpotOpen(x, y, r, ctx)) continue;
        const d = spawnNearestPlayerDist(x, y, ctx.players);
        if (d > bestDist) { bestDist = d; best = { x, y }; }
      }
    }
    return best;
  }

  function pickSpawnSpot(r, ctx) {
    for (let i = 0; i < ctx.tries; i++) {
      const pt = spawnRandomPoint(r, ctx.arena, ctx.random);
      if (spawnSpotOpen(pt.x, pt.y, r, ctx)) return pt;
    }
    const fallback = spawnFurthestOpen(r, ctx);
    return fallback || spawnRandomPoint(r, ctx.arena, ctx.random);
  }

  /**
   * Place stage-foe spawn points inside the arena's open floor. Each point
   * keeps a clear distance from every live player, stays farther apart than
   * the enemies' body sizes, and avoids floor obstacles. Tries a bounded
   * number of random open points per enemy, then falls back to the furthest
   * open point from the players instead of spawning near a player.
   * @param {object} opts placement options
   * @param {{cx:number, cy:number, rx:number, ry:number}} opts.arena floor ellipse
   * @param {Array<{x:number, y:number}>} opts.players every player's live position
   * @param {number[]} opts.radii body radius for each enemy in spawn order
   * @param {Array<{x:number, y:number, r:number}>} [opts.obstacles] static floor obstacles (no extra gap)
   * @param {Array<{x:number, y:number, r:number}>} [opts.blockers] live enemies to keep the gap away from
   * @param {number} [opts.minPlayerDist=150] clear distance from every player
   * @param {number} [opts.gap=24] clear gap beyond both enemy body radii for spawns and blockers
   * @param {number} [opts.tries=48] bounded random attempts per enemy
   * @param {() => number} [opts.random] random source returning 0..1
   * @returns {Array<{x:number, y:number}>} spawn points in spawn order
   */
  function placeStageSpawns(opts) {
    const ctx = spawnContext(opts);
    const out = [];
    for (let i = 0; i < ctx.radii.length; i++) {
      const r = spawnRadiusOf(ctx.radii[i]);
      const pt = pickSpawnSpot(r, ctx);
      ctx.placed.push({ x: pt.x, y: pt.y, r });
      out.push({ x: pt.x, y: pt.y });
    }
    return out;
  }

  /**
   * Point inside an elliptical ground circle (squashed by GYS).
   * @param {number} px foot x
   * @param {number} py foot y
   * @param {number} x marker x
   * @param {number} y marker y
   * @param {number} r radius in x
   * @returns {boolean}
   */
  function inCircle(px, py, x, y, r) {
    if (!(r > 0)) return false;
    const ry = r * GYS;
    return ((px - x) / r) ** 2 + ((py - y) / ry) ** 2 <= 1;
  }

  /**
   * Point inside a line (rectangle) marker from (x, y) along unit dir.
   * @param {number} px
   * @param {number} py
   * @param {number} x start x
   * @param {number} y start y
   * @param {{x: number, y: number}} dir unit direction
   * @param {number} length
   * @param {number} width full width
   * @returns {boolean}
   */
  function inLine(px, py, x, y, dir, length, width) {
    const dx = px - x, dy = py - y;
    const along = dx * dir.x + dy * dir.y;
    const perp = Math.abs(-dx * dir.y + dy * dir.x);
    return along >= 0 && along <= length && perp <= width * .5;
  }

  /**
   * Point inside a cone marker (apex at x, y, facing dir, half-angle half).
   * @param {number} px
   * @param {number} py
   * @param {number} x
   * @param {number} y
   * @param {number} dir centre angle in radians
   * @param {number} half half angle in radians
   * @param {number} length reach
   * @returns {boolean}
   */
  function inCone(px, py, x, y, dir, half, length) {
    const dx = px - x, dy = py - y, d = Math.hypot(dx, dy);
    if (d > length) return false;
    if (d < 1e-6) return true;
    return Math.abs(angDiff(Math.atan2(dy, dx), dir)) <= half;
  }

  /**
   * Point inside a ground ring band (ellipse radius r, thickness).
   * @param {number} px
   * @param {number} py
   * @param {number} x
   * @param {number} y
   * @param {number} r
   * @param {number} thickness
   * @returns {boolean}
   */
  function inRing(px, py, x, y, r, thickness) {
    if (!(r > 0)) return false;
    const er = Math.hypot((px - x) / r, (py - y) / (r * GYS));
    return Math.abs(er - 1) * r <= thickness * .5;
  }

  /* ------------------------------------------------------------
     RUN RECORDS
     ------------------------------------------------------------ */

  /**
   * Sort run records: highest score first, then newest, then id (stable).
   * Returns a new array; the input list is not changed.
   * @param {Array<{score?: number, at?: number, id?: string}>} list
   * @returns {Array<object>}
   */
  function sortRuns(list) {
    return list.slice().sort((a, b) => (b.score - a.score) || (b.at - a.at) || (a.id < b.id ? 1 : -1));
  }

  /* ------------------------------------------------------------
     SAVE DATA
     ------------------------------------------------------------ */

  /**
   * Parse a saved volume percent.
   * @param {*} v raw stored value (number or string)
   * @returns {number} whole percent 0..100; missing or invalid input gives 100
   */
  function parseVolume(v, fallback) {
    const n = parseInt(v, 10);
    return isFinite(n) ? clamp(n, 0, 100) : (fallback == null ? VOLUME_DEFAULT : fallback);
  }

  /**
   * Inverse CRT glass warp: map a point on screen (logical 1280x720, or the
   * given size) back to the source pixel sampled there. The centre is fixed
   * and the edges pull outward with f = 1 + k*r^2 + 0.008*r^4 inside the
   * 4 px inset glass. Used by the post-pass map and mouse/touch aim.
   * @param {number} x screen x in logical pixels
   * @param {number} y screen y in logical pixels
   * @param {number} [w=1280] logical width
   * @param {number} [h=720] logical height
   * @returns {number[]} [sourceX, sourceY]
   */
  function glassWarpPoint(x, y, w, h) {
    const gw = w || 1280, gh = h || 720;
    const hw = gw / 2, hh = gh / 2;
    const bx = Math.max(1, hw - GLASS_INSET), by = Math.max(1, hh - GLASS_INSET);
    const u = (x - hw) / bx, v = (y - hh) / by;
    const r2 = u * u + v * v;
    const f = 1 + GLASS_K * r2 + GLASS_K4 * r2 * r2;
    return [clamp(hw + u * f * hw, 0, gw), clamp(hh + v * f * hh, 0, gh)];
  }

  /**
   * Parse and validate a saved saga from its JSON string.
   * Never throws. Unknown or out-of-range fields fall back to the defaults.
   * @param {string|null|undefined} raw JSON from localStorage
   * @param {object} [opts]
   * @param {string[]} [opts.upgradeIds] valid boon ids
   * @param {string[]} [opts.classIds] valid class ids
   * @param {string[]} [opts.difficultyIds] valid difficulty ids
   * @param {number} [opts.bossCount=10] highest boss index allowed
   * @param {number} [opts.nameMax=14] name length cap
   * @param {(name: string) => boolean} [opts.nameAllowed] blocked-name check
   * @returns {{cycle: number, highestBoss: number, runActive: boolean, upgrades: string[], name: string, nameRejected: boolean, class: string, difficulty: string, blood: boolean, crt: boolean, fringe: boolean, glass: boolean, bloom: boolean, bestScore: number, musicVol: number, sfxVol: number}|null}
   *   null when there is no usable save
   */
  function parseSaveJson(raw) {
    try {
      const s = JSON.parse(raw);
      return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
    } catch (e) { return null; }
  }
  function parseSaveNumberValue(v) {
    if (typeof v === 'number') return Number.isFinite(v);
    return typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v));
  }
  function saveFieldWrongType(s, key, want) {
    if (!Object.prototype.hasOwnProperty.call(s, key)) return false;
    const v = s[key];
    if (want === 'number') return !parseSaveNumberValue(v);
    if (want === 'array') return !Array.isArray(v);
    return typeof v !== want;
  }
  /** True when a stored object has fields with corrupt value types. */
  function parseSaveVersion(raw) {
    if (raw == null) return 0;
    if (typeof raw === 'number') return Number.isFinite(raw) ? Math.floor(raw) : -1;
    if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) return Math.floor(Number(raw));
    return -1;
  }
  function saveFieldsDamaged(s) {
    const specs = [
      ['cycle', 'number'], ['highestBoss', 'number'], ['wave', 'number'], ['bestScore', 'number'],
      ['musicVol', 'number'], ['sfxVol', 'number'],
      ['upgrades', 'array'], ['boonsSeen', 'array'], ['boonsPicked', 'array'], ['surges', 'array'],
      ['class', 'string'], ['difficulty', 'string'], ['name', 'string'], ['discordId', 'string'],
      ['runActive', 'boolean'], ['blood', 'boolean'], ['crt', 'boolean'], ['fringe', 'boolean'], ['glass', 'boolean'], ['bloom', 'boolean'], ['controlsShown', 'boolean'], ['boonUpgrades', 'array']
    ];
    for (const [key, want] of specs) if (saveFieldWrongType(s, key, want)) return true;
    if (Object.prototype.hasOwnProperty.call(s, 'version') && (s.version == null || parseSaveVersion(s.version) < 0)) return true;
    return false;
  }
  function parseSaveBossCount(raw) {
    const n = Number(raw);
    return raw != null && Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
  }
  function parseSaveOptions(opts) {
    const o = opts || {};
    const ids = Array.isArray(o.upgradeIds) ? o.upgradeIds : null;
    return {
      validUpgrades: new Set(ids || []),
      validIds: ids,
      classIds: Array.isArray(o.classIds) ? o.classIds : [],
      diffIds: Array.isArray(o.difficultyIds) ? o.difficultyIds : [],
      bossCount: parseSaveBossCount(o.bossCount),
      allowed: typeof o.nameAllowed === 'function' ? o.nameAllowed : null,
      nameMax: o.nameMax
    };
  }
  function parseSaveMergeMap(o, classId) {
    const map = BOON_MERGES[classId] || {};
    const out = Object.create(null);
    for (const from of Object.keys(map)) {
      const to = map[from];
      if (o.validUpgrades.has(to)) out[from] = to;
    }
    return out;
  }
  function mappedBoonId(id, mergeMap) {
    return typeof id === 'string' && mergeMap && mergeMap[id] ? mergeMap[id] : id;
  }
  function parseSaveUpgrades(raw, validUpgrades, mergeMap) {
    const out = [], seenRunes = new Set();
    if (!Array.isArray(raw)) return out;
    const scanLimit = Math.min(raw.length, SAVE_UPGRADES_MAX * 4 + 64);
    for (let i = 0; i < scanLimit && out.length < SAVE_UPGRADES_MAX; i++) {
      const id = mappedBoonId(raw[i], mergeMap);
      if (!validUpgrades.has(id)) continue;
      // Runes do not stack. Older saves may hold duplicate copies; keep one.
      if (elementBoonDef(id)) {
        if (seenRunes.has(id)) continue;
        seenRunes.add(id);
      }
      out.push(id);
    }
    return out;
  }
  function parseSaveBoonUpgrades(raw, validIds, cap, mergeMap, upgrades) {
    if (!Array.isArray(raw)) return null;
    const owned = new Set(Array.isArray(upgrades) ? upgrades : []);
    const scan = raw.slice(0, Math.min(raw.length, cap * 4 + 64)).map(id => mappedBoonId(id, mergeMap));
    return cleanBoonList(scan, validIds, cap).filter(id => !passiveBoonIs(id) && owned.has(id));
  }
  function parseSaveName(o, s) {
    const oldName = typeof s.name === 'string' ? cleanPlayerName(s.name, o.nameMax) : '';
    const rejected = !!oldName && !!o.allowed && !o.allowed(oldName);
    return { oldName, nameRejected: rejected };
  }
  function parseSaveCycle(raw) {
    return clamp(parseInt(raw, 10) || 1, 1, 999);
  }
  function parseSaveHighestBoss(raw, bossCount) {
    return clamp(parseInt(raw, 10) || 0, 0, bossCount);
  }
  function parseSaveWave(raw) {
    return clamp(parseInt(raw, 10) || 0, 0, 3);
  }
  function parseSaveRunActive(s, highestBoss, bossCount, cycle) {
    const legacyActive = highestBoss < bossCount && (highestBoss > 0 || cycle > 1);
    if (typeof s.runActive === 'boolean') return s.runActive && highestBoss < bossCount;
    return legacyActive;
  }
  function parseSaveChoice(value, ids, fallback) {
    return ids.indexOf(value) !== -1 ? value : fallback;
  }
  function parseSaveBestScore(raw) {
    const n = parseInt(raw, 10);
    return Number.isFinite(n) ? clamp(n, 0, 1e9) : 0;
  }
  function cleanDiscordId(raw) {
    return typeof raw === 'string' && DISCORD_ID_RE.test(raw) ? raw : '';
  }
  function buildParsedSave(o, s) {
    const nameInfo = parseSaveName(o, s);
    const classId = parseSaveChoice(s.class, o.classIds, 'bjorn');
    const mergeMap = parseSaveMergeMap(o, classId);
    const upgrades = parseSaveUpgrades(s.upgrades, o.validUpgrades, mergeMap);
    const boonsSeen = cleanBoonList(s.boonsSeen, o.validIds, SAVE_UPGRADES_MAX);
    const boonsPicked = cleanBoonList(s.boonsPicked, o.validIds, SAVE_UPGRADES_MAX);
    const cycle = parseSaveCycle(s.cycle);
    const highestBoss = parseSaveHighestBoss(s.highestBoss, o.bossCount);
    const wave = parseSaveWave(s.wave);
    const out = {
      cycle,
      highestBoss,
      wave,
      runActive: parseSaveRunActive(s, highestBoss, o.bossCount, cycle),
      upgrades,
      name: nameInfo.nameRejected ? '' : nameInfo.oldName,
      nameRejected: nameInfo.nameRejected,
      discordId: nameInfo.nameRejected ? '' : cleanDiscordId(s.discordId),
      class: classId,
      difficulty: parseSaveChoice(s.difficulty, o.diffIds, 'normal'),
      blood: s.blood !== false,
      crt: s.crt !== false,
      fringe: s.fringe !== false,
      glass: s.glass !== false,
      bloom: s.bloom !== false,
      bestScore: parseSaveBestScore(s.bestScore),
      musicVol: parseVolume(s.musicVol, MUSIC_VOLUME_DEFAULT),
      sfxVol: parseVolume(s.sfxVol, SFX_VOLUME_DEFAULT),
      boonsSeen,
      boonsPicked
    };
    if (typeof s.controlsShown === 'boolean') out.controlsShown = s.controlsShown;
    const boonUpgrades = parseSaveBoonUpgrades(s.boonUpgrades, o.validIds, 64, mergeMap, upgrades);
    if (boonUpgrades) out.boonUpgrades = boonUpgrades;
    if (Array.isArray(s.surges)) {
      const validSurges = new Set(ELEMENT_COMBOS.map(c => c.id));
      out.surges = cleanBoonList(s.surges, null, ELEMENT_COMBOS.length).filter(id => validSurges.has(id));
    }
    return out;
  }
  /**
   * Parse a stored save and report whether the stored data was damaged or
   * came from a newer save version. Missing input and saves without a version
   * field are healthy (old versions migrate on read); unreadable JSON, arrays
   * and objects with wrong field types are flagged as damaged. A numeric
   * version above SAVE_VERSION returns `{ value: null, damaged: false,
   * future: true }` so the caller can preserve it and warn the player.
   * @param {string|null|undefined} raw JSON from localStorage
   * @param {object} [opts] same options as parseSave
   * @returns {{value: object|null, damaged: boolean, future?: boolean}}
   */
  function parseSaveState(raw, opts) {
    if (raw == null) return { value: null, damaged: false };
    const s = parseSaveJson(raw);
    if (!s) return { value: null, damaged: true };
    if (parseSaveVersion(s.version) > SAVE_VERSION) return { value: null, damaged: false, future: true };
    return { value: buildParsedSave(parseSaveOptions(opts), s), damaged: saveFieldsDamaged(s) };
  }
  function parseSave(raw, opts) {
    return parseSaveState(raw, opts).value;
  }

  // Ground-marker strips for each boss beyond the base three.
  const FX_BOSS_EXTRA = {
    skarn: ['rocks', 'spell_firebomb'], syldr: ['fireball'], vargr: ['earth_spike'],
    fafnir: ['earth_spike'], mordred: ['earth_spike', 'geyser'],
    ran: ['geyser', 'tornado'], eirvig: ['spear'], ironblood: ['rocks', 'fireball', 'spell_firebomb'],
    hrimgrim: ['lightning', 'fireball'], nidhogg: ['darkbolt', 'earth_spike']
  };
  const FX_FOE_EXTRA = ['earth_spike', 'geyser', 'lightning'];
  const FX_BOSS_FIXED = {
    skarn: [['explosion', '#ff5a32'], ['explosion', '#ff8a3d'], ['explosion', '#ff6a32'], ['explosion', '#8b7862'], ['rocks', '#ff8a3d']],
    syldr: [],
    vargr: [['earth_spike', '#8fd8ff'], ['earth_spike', '#9fe6ff'], ['explosion', '#c8d8e8']],
    fafnir: [],
    mordred: [['wind', '#5fe0c8'], ['water', '#5fe0c8'], ['geyser', '#5fe0c8'], ['geyser', '#a8fff0'], ['earth_spike', '#5fe0c8']],
    ran: [['geyser', '#4fd0ff'], ['geyser', '#a8ecff'], ['water', '#4fd0ff'], ['tornado', '#4fd0ff']],
    eirvig: [['explosion', '#ff6a4a'], ['explosion', '#ffb04d'], ['explosion', '#c88a7a'], ['wind', '#ff6a4a'], ['spear', '#ff6a4a']],
    ironblood: [['wind', '#ff5a2e'], ['explosion', '#ff5a2e'], ['explosion', '#ffb04d'], ['explosion', '#ff8a3d'], ['explosion', '#b08a7a'], ['rocks', '#ff7a33'], ['fireball', '#ff5a2e']],
    hrimgrim: [['lightning', '#ffe07a'], ['lightning', '#fff6d0'], ['fireball', '#f2c94c'], ['explosion', '#ffd76a'], ['wind', '#ffe07a']],
    nidhogg: [['darkbolt', '#9fce58'], ['darkbolt', '#c8ea7a'], ['earth_spike', '#9fce58'], ['explosion', '#b4dc66'], ['wind', '#c8ea7a']]
  };
  const FX_PREWARM_FIXED = [
    ['fireball', '#ff5a2e'], ['water', '#5fe0c8'], ['water', '#4fd0ff'],
    ['spear', '#ff6a4a'], ['tornado', '#4fd0ff'], ['lightning', '#f2c94c'],
    ['lightning', '#ffe07a'], ['lightning', '#fff6d0'], ['darkbolt', '#9fce58'],
    ['darkbolt', '#c8ea7a'], ['fireball', '#f2c94c']
  ];
  const FX_PREWARM_EXPLOSIONS = [
    '#ff8a3d', '#8b7862', '#ff6a32', '#ffb04d', '#ff5a2e', '#ff6a4a', '#ff7a33', '#a24cff',
    '#8fd8ff', '#38d8c0', '#4fd0ff', '#ff3b2e', '#ffb066', '#bfeaff', '#ff9a7a', '#ff7a6a',
    '#c8d8e8', '#c88a7a', '#b08a7a', '#ffd76a', '#ffe07a', '#f2c94c', '#b4dc66', '#9fce58'
  ];
  const FX_PREWARM_SMALL = [
    ['rocks', '#ff8a3d'], ['rocks', '#ff7a33'],
    ['earth_spike', '#8fd8ff'], ['earth_spike', '#9fe6ff'], ['earth_spike', '#5fe0c8'], ['earth_spike', '#ff7a33'],
    ['geyser', '#5fe0c8'], ['geyser', '#a8fff0'], ['geyser', '#a8ecff'], ['geyser', '#4fd0ff'],
    ['wind', '#5fe0c8'], ['wind', '#7fe8ff'], ['wind', '#ff6a4a'], ['wind', '#ff5a2e'],
    ['wind', '#ffe07a'], ['wind', '#c8ea7a'], ['earth_spike', '#9fce58'], ['fireball', '#f2c94c']
  ];
  const FX_PREWARM_SHOTS = [
    ['spell_orb', '#ffd38a'], ['spell_fireball', '#ffb24a'], ['spell_icelance', '#d8f2ff'],
    ['spell_firebomb', '#e8ff8a'], ['spell_darkorb', '#8fe8d8'], ['spell_waterorb', '#a8e4ff'],
    ['spell_arcanebolt', '#ff8a7a'], ['spell_rocksling', '#ffc06a'], ['spell_lightbolt', '#f2c94c'],
    ['spell_plantmissile', '#c8ea7a']
  ];
  function addFxPair(out, seen, id, color) {
    if (!id || !color) return;
    const key = id + '|' + color;
    if (seen[key]) return;
    seen[key] = 1;
    out.push([id, color]);
  }
  function fxSafeObject(value) {
    return value && typeof value === 'object' ? value : {};
  }
  function fxPalPart(pal, key) {
    return pal && pal[key] ? pal[key] : {};
  }
  function fxAddBaseStyles(add, color, foe) {
    add('portal', color); add('explosion', color); add('wind', color);
    add('portal', foe); add('explosion', foe); add('wind', foe);
  }
  function fxAddPairs(add, pairs) {
    for (let i = 0; i < pairs.length; i++) add(pairs[i][0], pairs[i][1]);
  }
  function fxAddPairsWithColor(add, ids, color) {
    for (let i = 0; i < ids.length; i++) add(ids[i], color);
  }
  function fxAddMany(add, id, colors) {
    for (let i = 0; i < colors.length; i++) add(id, colors[i]);
  }
  function fxAddBossDynamic(key, add, syl, faf) {
    if (key === 'syldr') { add('portal', syl.mid); add('explosion', syl.hot); }
    else if (key === 'fafnir') add('fireball', faf.color);
  }
  function fxAddArenaHazards(add, inf, foe) {
    if (inf.arena === 2) { add('geyser', foe); add('geyser', '#5fe0c8'); }
    else if (inf.arena === 3) { add('earth_spike', foe); add('earth_spike', '#ff7a33'); }
    else if (inf.arena === 4) { add('lightning', foe); add('lightning', '#f2c94c'); }
  }
  function fxWarmStyleColors(add, extra, sc) {
    for (const style of Object.keys(extra)) {
      const color = sc[style];
      if (!color) continue;
      add('portal', color); add('explosion', color); add('wind', color);
      fxAddPairsWithColor(add, extra[style], color);
    }
  }

  /**
   * Tint keys needed by one round: the current boss, its stage foes and its
   * arena hazards. Warming only this small set (and evicting strips from the
   * previous round) keeps canvas memory low without cold-strip hitches.
   * @param {Object<string, string>} styleColors marker style id -> colour
   * @param {{syldr?: {mid?: string, hot?: string}, fafnir?: {color?: string}}} [pal] boss palette
   * @param {{key: string, aura?: string, arena?: number, stageColor?: string, stageShot?: string, stageShotColor?: string}} info round info
   * @returns {Array<[string, string]>} unique [sheetId, colour] pairs
   */
  function fxFightPlan(styleColors, pal, info) {
    const out = [];
    const seen = Object.create(null);
    const add = (id, color) => addFxPair(out, seen, id, color);
    const sc = fxSafeObject(styleColors);
    const inf = fxSafeObject(info);
    const key = inf.key;
    const color = key ? sc[key] : null;
    if (!key || !color) return out;
    const foe = sc.foe;
    fxAddBaseStyles(add, color, foe);
    fxAddPairsWithColor(add, FX_BOSS_EXTRA[key] || [], color);
    // The ranged stage foe's real projectile strip in its own attack colour.
    if (inf.stageShot) add(inf.stageShot, inf.stageShotColor);
    const syl = fxPalPart(pal, 'syldr');
    const faf = fxPalPart(pal, 'fafnir');
    if (inf.aura) add('explosion', inf.aura);
    fxAddPairs(add, FX_BOSS_FIXED[key] || []);
    fxAddBossDynamic(key, add, syl, faf);
    add('explosion', inf.stageColor);
    fxAddArenaHazards(add, inf, foe);
    return out;
  }

  /**
   * Full tint plan for every boss. The boot path uses fxFightPlan(0); this
   * complete list stays available for diagnostics and tests.
   * @param {Object<string, string>} styleColors marker style id -> colour
   * @param {{syldr?: {mid?: string, hot?: string}, fafnir?: {color?: string}}} [pal] boss palette
   * @returns {Array<[string, string]>} unique [sheetId, colour] pairs
   */
  function fxPrewarmPlan(styleColors, pal) {
    const out = [];
    const seen = Object.create(null);
    const add = (id, color) => addFxPair(out, seen, id, color);
    const extra = Object.assign({ foe: FX_FOE_EXTRA }, FX_BOSS_EXTRA);
    const sc = fxSafeObject(styleColors);
    fxWarmStyleColors(add, extra, sc);
    const syl = fxPalPart(pal, 'syldr');
    const faf = fxPalPart(pal, 'fafnir');
    // Projectiles and extra bursts use colours that differ from marker styles.
    add('fireball', faf.color);
    fxAddPairs(add, FX_PREWARM_FIXED);
    add('portal', syl.mid);
    add('explosion', syl.hot);
    // Impact bursts, boss auras, arena hazards and stage foes use their own
    // colours. Warm them too so the first hit of a fight reuses the cache.
    fxAddMany(add, 'explosion', FX_PREWARM_EXPLOSIONS);
    fxAddPairs(add, FX_PREWARM_SMALL);
    // Real projectile strips for the ten ranged stage-foe sets.
    fxAddPairs(add, FX_PREWARM_SHOTS);
    return out;
  }

  return {
    GYS, NAME_MAX, CHARGE_HOLD_DELAY, CHARGE_READY_WINDOW, CHARGE_WARN_TIME, BOON_SCALE, BOON_POOLS, BOON_STATS, BOON_UPGRADE_STATS, BOON_MERGES, PASSIVE_BOONS, PASSIVE_BOON_IDS, passiveBoonIs, passiveBoonBase, passiveBoonStats, passiveBoonStacks, boonStats, remapBoonId, remapBoonList, BOON_UNSEEN_MULT, SAVE_VERSION, SAVE_UPGRADES_MAX, VOLUME_DEFAULT, MUSIC_VOLUME_DEFAULT, SFX_VOLUME_DEFAULT, GLASS_K, GLASS_K4, GLASS_INSET, GLASS_RADIUS, GLASS_BEZEL, STAGE_WAVES, STAGE_LIVE_CAP, STAGE_LIVE_CAP_MAX, STAGE_WAVE_TOTAL_MAX, STAGE_BOSS_MAX, stageBossIndex, stageLiveCap, stageWaveIndex, FIGHTER_SCALE, PLAYER_MID_Y, playerMidPoint,
    clamp, lerp, angDiff, formatScore, formatTime, escapeHtml, cleanPlayerName, cleanDiscordId, safeColor, normalizeRoomCode,
    resolvePlayerName, cleanParty, partyFromRun, freshSaga, canChangeClass, canChangeDifficulty, volumePanelKey,
    partyKey, leaderboardRunNote, inputSignature, needsFullSnapshot,
    cycleHpMul, cycleDmgMul, cycleSpeedMul, cycleUpText, coopVictoryCopy, stageWaveSpec, stageWaveRespawns, stageWaveTotal, stageWaveOpening, stageWaveScheduled, stageWaveSpawnGap, stageLiveCap,
    ARENA_FLOOR_DEFAULT, arenaFloorNorm, inArenaFloor, clampToArenaFloor,
    fxFightPlan, fxPrewarmPlan,
    boonPowerOf, boonScaleFor, boonScalePct, hasBoonScale,
    BOON_SYNERGIES, ELEMENTS, ELEMENT_ORDER, ELEMENT_BOONS, ELEMENT_BOON_IDS, ELEMENT_COMBOS, elementBoonDef, elementBoonOf, elementCounts, elementPresence, elementComboById, activeSynergies, synergyById, synergiesFinishedBy, synergyPowerOf,
    BOON_FAMILIES, TEMPER_BOON_IDS, TEMPER_STACK_CAP, ART_STACK_CAP, classArtIds, boonFamily, ELEMENT_SURGES, elementSurgeById,
    weightedPick, rollPool, rollUpgradesFor, rollThreeRailsFor, classTemperIds, boonSet, cleanBoonList,
    inCircle, inLine, inCone, inRing, inFloorLine, inFloorCone, placeStageSpawns,
    aimScreenDir, screenToFloorAngle, floorToScreenAngle, floorMeleeHits, floorBlockFaces, chargeHoldStep, chargeReadyStep, chargeReadyFlashAlpha, chargeReadyFlashStart,
    projectileFlight, projectileShadowSpec,
    glassWarpPoint,
    sortRuns, parseSave, parseSaveState, parseVolume
  };
});
