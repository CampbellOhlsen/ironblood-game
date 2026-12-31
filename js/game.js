/**
 * @file IRONBLOOD — game.js
 * Solo and online co-op boss rush. Host-authoritative simulation,
 * player-to-player connections through PeerJS, shared score.
 * Depends on IB.Core, IB.Art, IB.Audio and the draw modules loaded before it.
 */
'use strict';

const W = IB.W, H = IB.H, TAU = IB.TAU, GYS = IB.GYS, ARENA = IB.ARENA;
const Art = IB.Art;
const Sound = IB.Audio;
const Core = IB.Core;
const FIGHTER_SCALE = Core.FIGHTER_SCALE;
const STEP = 1 / 60;
const SNAP_MS = 50, INPUT_MS = 50, MAX_PLAYERS = 4, FULL_SNAP_MS = 1000;

/* Pure rules and helpers live in js/core.js so they can be unit tested in Node. */
const { clamp, lerp, angDiff, formatScore, formatTime, escapeHtml, normalizeRoomCode, sortRuns, resolvePlayerName, cleanParty, partyFromRun, freshSaga, canChangeClass, canChangeDifficulty, inputSignature, needsFullSnapshot } = Core;
const rand = (a, b) => a + Math.random() * (b - a);
const PLAYER_SPEED = 258;
const DASH_SPEED = 850;
const COMBO_WINDOW = 2.8;
const SPAWN_POINTS = [[640, 606], [470, 600], [810, 600], [640, 628]];

/* ---- difficulty: changes boss health, damage, speed and attack pace ----
   attackGap is the hard cap on the boss attack rate: the minimum number of
   seconds between two boss attack starts, in every phase, cycle and boon level. */
const DIFFICULTIES = [
  { id: 'easy', label: 'EASY', desc: 'Bosses are slower, weaker and attack less often.', hpMul: .78, dmgMul: .72, speedMul: .9, castMul: 1.16, attackGap: 2.6 },
  { id: 'normal', label: 'NORMAL', desc: 'The intended saga. Bosses fight at full strength.', hpMul: 1, dmgMul: 1, speedMul: 1, castMul: 1, attackGap: 2.1 },
  { id: 'hard', label: 'HARD', desc: 'Bosses are faster, stronger and attack more often.', hpMul: 1.28, dmgMul: 1.28, speedMul: 1.12, castMul: .9, attackGap: 1.7 }
];
const DIFFICULTY_BY_ID = Object.create(null);
for (const d of DIFFICULTIES) DIFFICULTY_BY_ID[d.id] = d;
function difficultyFor(id) { return DIFFICULTY_BY_ID[id] || DIFFICULTY_BY_ID.normal; }

/* ---- stage foes: small enemies that guard each boss ----
   Every stage has its own melee and ranged foe set, themed to that boss.
   Art sheets are built from real CC0 / CC-BY packs by tools/build_enemy_sprites.py. */
const ENEMY_BASE = {
  melee: { hp: 70, dmg: 9, speed: 112, r: 22, meleeR: 58, windup: .46, recover: .68, color: '#ff8a3d' },
  ranged: { hp: 50, dmg: 6, speed: 96, r: 20, rangeMin: 210, rangeMax: 360, windup: .55, recover: .92, projSpeed: 300, shotRange: 560, color: '#ffd38a', dark: '#5a4028' }
};
const ENEMY_SETS = [
  {
    name: 'ASHEN PIT', accent: '#ff8a3d', hpMul: 1.00, dmgMul: 1.00, speedMul: 1.00,
    melee: { name: 'PIT HOUND', art: 'canine_brown', color: '#ff8a3d', dark: '#6a2410' },
    ranged: { name: 'ASH WRAITH', art: 'ghost', color: '#ffd38a', dark: '#5a4028', shotY: 64, shot: 'spell_orb' }
  },
  {
    name: 'CINDER BROOD', accent: '#b45cff', hpMul: 1.00, dmgMul: 1.03, speedMul: 1.02,
    melee: { name: 'ASH BAT', art: 'ash_bat', color: '#b45cff', dark: '#3a1f5a' },
    ranged: { name: 'HEX SEER', art: 'seer', color: '#b45cff', dark: '#3a1f5a', shotY: 52, shot: 'spell_lightbolt' }
  },
  {
    name: 'WINTER PACK', accent: '#9fe6ff', hpMul: 0.95, dmgMul: 1.00, speedMul: 1.10,
    melee: { name: 'RIME WOLF', art: 'wolfwhite', color: '#bfeaff' },
    ranged: { name: 'FROST HOWLER', art: 'canine_black', color: '#8fd8ff', dark: '#2a4f6a', shotY: 36, shot: 'spell_icelance' }
  },
  {
    name: 'WYRMFIRE BROOD', accent: '#e04030', hpMul: 1.08, dmgMul: 1.06, speedMul: 0.98,
    melee: { name: 'WYRM SPAWN', art: 'spiked_slime', color: '#e04030', dark: '#6a1410' },
    ranged: { name: 'WYRMFIRE KOBOLD', art: 'goblin', color: '#ff8a3d', dark: '#6a2410', shotY: 46, shot: 'spell_firebomb' }
  },
  {
    name: 'DROWNED COURT', accent: '#7fe8d8', hpMul: 1.06, dmgMul: 1.00, speedMul: 1.00,
    melee: { name: 'BILGE RAT', art: 'bilge_rat', color: '#5fe0c8', dark: '#1f5a5a' },
    ranged: { name: 'DEEP GAZER', art: 'eye', color: '#8fe8d8', dark: '#1f5a5a', shotY: 64, shot: 'spell_darkorb' }
  },
  {
    name: 'TIDE AND MIST', accent: '#8fd8ff', hpMul: 1.06, dmgMul: 1.04, speedMul: 1.04,
    melee: { name: 'BRINE SLIME', art: 'slime', color: '#8fd8ff' },
    ranged: { name: 'DROWNED SKULL', art: 'skull', color: '#a8e4ff', dark: '#2a5f8a', shotY: 52, shot: 'spell_waterorb' }
  },
  {
    name: 'CRIMSON CHORUS', accent: '#ff6a5a', hpMul: 1.04, dmgMul: 1.08, speedMul: 1.08,
    melee: { name: 'CRIMSON BAT', art: 'bat', color: '#ff7a6a' },
    ranged: { name: 'BLOOD ACOLYTE', art: 'acolyte', color: '#ff8a7a', dark: '#6a1e1e', shotY: 54, shot: 'spell_arcanebolt' }
  },
  {
    name: 'IRON AND FORGE', accent: '#ffb066', hpMul: 1.16, dmgMul: 1.10, speedMul: 0.97,
    melee: { name: 'ARMORED GOLEM', art: 'armored_golem', color: '#ff9a4a', dark: '#6a3410' },
    ranged: { name: 'SLAG SPITTER', art: 'slag', color: '#ffc06a', dark: '#6a2c10', shotY: 42, shot: 'spell_rocksling' }
  },
  {
    name: 'THE GALEBOUND', accent: '#ffe07a', hpMul: 1.20, dmgMul: 1.12, speedMul: 1.06,
    melee: { name: 'WARD STONE', art: 'pebble', color: '#ffd76a', dark: '#6a5a2a' },
    ranged: { name: 'STORM WRAITH', art: 'wraith', color: '#ffe07a', dark: '#5a4210', shotY: 56, shot: 'spell_fireball' }
  },
  {
    name: 'BARROW SWARM', accent: '#b4dc66', hpMul: 1.26, dmgMul: 1.16, speedMul: 1.04,
    melee: { name: 'GRAVE RAT', art: 'rat', color: '#b4dc66' },
    ranged: { name: 'HOWE ARCHER', art: 'archer', color: '#c8ea7a', dark: '#2f4012', shotY: 52, shot: 'spell_plantmissile' }
  }
];
const STAGE_FOE_SRC = { cat: 'enemies', key: 'stage', name: 'STAGE FOES', color: '#c65a3a' };

/* ---- health pickups: occasional, limited, and more when more players raid ---- */
const MAX_PICKUPS = 4, PICKUP_HEAL = 22, PICKUP_LIFE = 14;

const PALETTES = [
  {
    name: 'BJORN', title: 'SHIELD-BROTHER OF THE FJORD', accent: '#ffb066',
    art: { cape: '#481512', tunic: '#32464a', fur: '#7b6e5d', shield: '#6d3b25', rune: '#691c14', beard: '#8c3a1d', beardHi: '#c2682e', accent: '#ffb066' }
  },
  {
    name: 'ASTRIÐ', title: 'SHIELD-SISTER OF THE PINES', accent: '#b7e36b',
    art: { cape: '#2f4a2c', tunic: '#5c4326', fur: '#8f8672', shield: '#3b4c6e', rune: '#d9c28f', beard: '#c98f3e', beardHi: '#f0c777', accent: '#b7e36b', maiden: true }
  },
  {
    name: 'HALVAR', title: 'IRON-BOUND SKALD', accent: '#ffd166',
    art: { cape: '#3b2a4a', tunic: '#4c4c4c', fur: '#6f5c4c', shield: '#3f3a33', rune: '#e0a84a', beard: '#3d2a1e', beardHi: '#6b4a33', accent: '#ffd166' }
  },
  {
    name: 'SIGRÚN', title: 'RAVEN-EYED HUNTRESS', accent: '#7fd6ff',
    art: { cape: '#1f3f4d', tunic: '#5b2f3a', fur: '#8d7c6a', shield: '#6b5224', rune: '#1e2d33', beard: '#5a2c1d', beardHi: '#a35636', accent: '#7fd6ff', maiden: true }
  }
];

/* ---- classes: sprite, weapon and strengths picked before a run ---- */
const CLASSES = [
  { id: 'bjorn', name: 'BJORN', role: 'BERZERKER', weapon: 'unarmed', palette: 0,
    desc: 'Bare-knuckle brawler. +35 health, +15% attack speed, +10% movement speed.',
    mods: { hp: 35, atkSpd: 1.15, speed: 1.10, knockback: 190 } },
  { id: 'astrid', name: 'ASTRIÐ', role: 'SPEAR HUNTRESS', weapon: 'spear', palette: 1,
    desc: 'Reach fighter. +18% reach, +10% movement speed, +10% critical chance.',
    mods: { range: 1.18, speed: 1.10, critAdd: .10, knockback: 90 } },
  { id: 'halvar', name: 'HALVAR', role: 'SWORD-SKALD', weapon: 'sword', palette: 2,
    desc: 'Hardy swordsman. +12% damage, +25 health, takes 10% less damage.',
    mods: { dmg: 1.12, hp: 25, armor: .10, knockback: 120 } },
  { id: 'sigrun', name: 'SIGRÚN', role: 'RUNE-KNIGHT', weapon: 'axe', palette: 3,
    desc: 'Swift duelist. +25% critical chance, +12% attack speed, dash recharges 20% faster.',
    mods: { critAdd: .25, atkSpd: 1.12, dashCd: .8, knockback: 150 } }
];
const CLASS_BY_ID = Object.create(null);
for (const c of CLASSES) CLASS_BY_ID[c.id] = c;
const CLASS_IDS = CLASSES.map(c => c.id);
function classFor(id) { return CLASS_BY_ID[id] || CLASSES[0]; }
function applyClassBaseStats(p, cls) {
  const pal = PALETTES[cls.palette] || PALETTES[0];
  p.classId = cls.id; p.title = cls.role; p.weapon = WEAPONS[cls.weapon] || WEAPONS.unarmed;
  p.color = pal.accent; p.palette = pal.art;
  p.upgrades = p.upgrades || [];
  p.stats = statsFor(p.upgrades, cls.id);
}
function applyClassSwapHealth(p, newMax, oldMax) {
  p.maxHp = newMax;
  if (p.dead) p.hp = 0;
  else if (newMax >= oldMax) p.hp = Math.min(newMax, (p.hp == null ? oldMax : p.hp) + (newMax - oldMax));
  else p.hp = Math.min(p.hp == null ? newMax : p.hp, newMax);
}
function shouldRenameForClass(p, renameDefault, oldDefault) {
  return !!(renameDefault && p.name === oldDefault && !(p.isLocal && save.name));
}
function applyClassToPlayer(p, cls, renameDefault) {
  if (!p || !cls) return;
  const oldDefault = classFor(p.classId).name;
  applyClassBaseStats(p, cls);
  const newMax = 100 + p.stats.hp;
  const oldMax = p.maxHp == null ? newMax : p.maxHp;
  applyClassSwapHealth(p, newMax, oldMax);
  const renaming = shouldRenameForClass(p, renameDefault, oldDefault);
  if (!p.name || renaming) p.name = cls.name;
}

/* Weapon attack chains: three hits in a row (light, second hit, heavy finisher).
   Each entry sets the hit area shape, the timing and the damage:
     shape 'cone' — an arc in front of the player (range = reach, arc = half-angle in rad)
     shape 'line' — a narrow forward rectangle (length = reach, width = full width)
     dur    total attack time, split into wind-up (0..hitAt), strike (at hitAt,
            when the hit lands) and recovery (hitAt..dur).
     lunge  how far the feet move forward at the start of the attack.
     slow   movement speed multiplier while the attack runs.
   The three-hit cycles stay close to the old damage per second for every
   weapon; the spear is faster and longer but narrow, the axe slower and wider. */
const ATTACKS = {
  sword: [
    { shape: 'cone', dur: .34, hitAt: .10, damage: 26, range: 118, arc: 1.32, lunge: 12, slow: .48 },
    { shape: 'cone', dur: .34, hitAt: .10, damage: 28, range: 118, arc: 1.32, lunge: 12, slow: .48 },
    { shape: 'cone', dur: .52, hitAt: .18, damage: 46, range: 142, arc: 2.05, lunge: 18, slow: .24, heavy: true }
  ],
  axe: [
    { shape: 'cone', dur: .44, hitAt: .17, damage: 32, range: 106, arc: 1.15, lunge: 10, slow: .40 },
    { shape: 'cone', dur: .46, hitAt: .18, damage: 34, range: 106, arc: 1.15, lunge: 10, slow: .40 },
    { shape: 'cone', dur: .66, hitAt: .27, damage: 58, range: 122, arc: 1.45, lunge: 16, slow: .18, heavy: true }
  ],
  spear: [
    { shape: 'line', dur: .30, hitAt: .07, damage: 22, range: 136, width: 42, lunge: 14, slow: .48 },
    { shape: 'line', dur: .30, hitAt: .07, damage: 24, range: 136, width: 42, lunge: 14, slow: .48 },
    { shape: 'line', dur: .42, hitAt: .11, damage: 38, range: 164, width: 54, lunge: 26, slow: .30, heavy: true }
  ],
  unarmed: [
    { shape: 'cone', dur: .26, hitAt: .06, damage: 20, range: 88, arc: .82, lunge: 10, slow: .48 },
    { shape: 'cone', dur: .26, hitAt: .06, damage: 22, range: 88, arc: .82, lunge: 10, slow: .48 },
    { shape: 'cone', dur: .42, hitAt: .14, damage: 36, range: 104, arc: 1.15, lunge: 16, slow: .26, heavy: true }
  ]
};

const ARENAS = [
  { id: 0, name: 'THE ASHEN PIT', short: 'ASHEN PIT', sub: 'MUD POOLS: HEAVY STEPS SLOW YOU BY 35%', accent: '#ff8a45' },
  { id: 1, name: 'THE FROZEN PASS', short: 'FROZEN PASS', sub: 'BLACK ICE: YOU SLIDE ON THE ICE SHEETS', accent: '#8fd8ff' },
  { id: 2, name: 'THE DROWNED HALL', short: 'DROWNED HALL', sub: 'RUNE VENTS: THE FLOOR ERUPTS ON A TIMER', accent: '#5fe0c8' },
  { id: 3, name: 'THE DOOMSPIRE', short: 'DOOMSPIRE', sub: 'LAVA FISSURES: THE CRACKS ERUPT ON A TIMER', accent: '#ff6a3a' },
  { id: 4, name: 'THE STORM-HOWE', short: 'STORM-HOWE', sub: 'WARD STONES: LIGHTNING STRIKES THEM ON A TIMER', accent: '#f2c94c' }
];
const BOSS_COUNT = 10;

/* Boss colour families (js/art.js IB.BOSS_PAL): Syldr's attacks, effects and
   ground markers are violet; Fafnir's are deep red. */
const SYL = IB.BOSS_PAL.syldr, FAF = IB.BOSS_PAL.fafnir;
const HRI = IB.BOSS_PAL.hrimgrim, NID = IB.BOSS_PAL.nidhogg;

/* Ten bosses in fixed order. Bosses 1-2 fight in arena A, 3-4 in B,
   5-6 in C, 7-8 in D and 9-10 in the new fifth arena, The Storm-Howe.
   Each boss has its own attack patterns, an enrage sequence and growing stats. */
const BOSSES = [
  {
    key: 'skarn', arena: 0, name: 'SKARN THE BONECRUSHER', title: 'JOTUNN WARLORD',
    sub: 'HE WHO SPLITS THE MOUNTAINS', rageText: 'THE JOTUNN RAGES',
    hp: 560, radius: 64, speed: 108, color: '#ff7a33', aura: '#ff7a33', auraR: 112, shadowR: 82, top: 166,
    patterns: ['slam', 'charge', 'rocks', 'quake', 'tripleslam'], baseCount: 2,
    rage: ['slam', 'rocks', 'charge', 'quake', 'slam', 'rocks', 'tripleslam']
  },
  {
    key: 'syldr', arena: 0, name: 'SYLDR THE ASH-PRIESTESS', title: 'HEARTH OF CURSES',
    sub: 'SHE WHO BURNS THE BRAVE', rageText: 'ASHEN VEIL',
    hp: 640, radius: 46, speed: 82, color: SYL.color, aura: SYL.aura, auraR: 88, shadowR: 46, top: 150,
    patterns: ['fan', 'meteor', 'nova', 'barrage', 'ringstorm'], baseCount: 3,
    rage: ['fan', 'meteor', 'nova', 'barrage', 'fan', 'ringstorm', 'meteor']
  },
  {
    key: 'vargr', arena: 1, name: 'VARGR THE WINTER-FANG', title: 'HUNTER OF THE FROZEN PASS',
    sub: 'HE WHO HOWLS AT THE MOON', rageText: "WINTER'S HUNGER",
    hp: 720, radius: 58, speed: 150, color: '#9fe6ff', aura: '#8fd8ff', shadowR: 88, top: 160, mouthY: 86,
    breathPal: ['140,220,255', '225,246,255', '255,255,255'], breathP: ['#e8fbff', '#9fe6ff', '#4fa8e6'],
    patterns: ['pounce', 'howl', 'spikes', 'breath', 'doublepounce'], baseCount: 4,
    rage: ['pounce', 'howl', 'spikes', 'breath', 'doublepounce', 'pounce', 'spikes']
  },
  {
    key: 'fafnir', arena: 1, name: 'FÁFNIR THE GRAVEWYRM', title: 'TERROR OF THE DEEP',
    sub: 'THE JAW BENEATH THE FJORD', rageText: 'WYRMFIRE AWAKENS',
    hp: 820, radius: 66, speed: 104, color: FAF.color, aura: FAF.aura, shadowR: 106, top: 176, mouthY: 108,
    breathPal: FAF.breathPal, breathP: FAF.breathP, breathCore: FAF.breathCore, smokeC: FAF.smoke,
    patterns: ['breath', 'sweep', 'eruption', 'flamewave', 'fangfire'], baseCount: 4,
    rage: ['breath', 'sweep', 'eruption', 'flamewave', 'breath', 'fangfire', 'eruption']
  },
  {
    key: 'mordred', arena: 2, name: 'MORDRED THE DROWNED KING', title: 'CROWNED IN KELP AND RUST',
    sub: 'THE KING WHO WOULD NOT DIE', rageText: 'THE DEEP ANSWERS',
    hp: 960, radius: 60, speed: 104, color: '#5fe0c8', aura: '#38d8c0', shadowR: 66, top: 170,
    patterns: ['cleave', 'anchor', 'tidewave', 'graves', 'anchorstorm'], baseCount: 4,
    rage: ['cleave', 'tidewave', 'anchor', 'graves', 'anchorstorm', 'cleave', 'tidewave']
  },
  {
    key: 'ran', arena: 2, name: 'RÁN THE TIDE-WEAVER', title: 'MISTRESS OF THE DROWNED HALL',
    sub: 'SHE WHO DRAGS THE DROWNED HOME', rageText: 'THE TIDE TAKES ALL',
    hp: 1060, radius: 50, speed: 96, color: '#7fe8ff', aura: '#4fd0ff', auraR: 96, shadowR: 54, top: 160, mouthY: 100,
    breathPal: ['90,200,255', '170,236,255', '240,252,255'], breathP: ['#e8fbff', '#7fe8ff', '#2f8fd8'],
    patterns: ['trident', 'tidal', 'volley', 'tentacles', 'maelstrom'], baseCount: 4,
    rage: ['trident', 'tidal', 'volley', 'maelstrom', 'tentacles', 'tidal', 'trident']
  },
  {
    key: 'eirvig', arena: 3, name: 'EIRVÍG THE CRIMSON VALKYRIE', title: 'HERALD OF THE DOOMSPIRE',
    sub: 'SHE WHO CHOOSES THE SLAIN', rageText: 'WINGS OF RUIN',
    hp: 1200, radius: 52, speed: 142, color: '#ff6a4a', aura: '#ff3b2e', shadowR: 66, top: 170,
    patterns: ['dive', 'spears', 'sweep', 'gust', 'rain', 'divedouble'], baseCount: 4,
    rage: ['dive', 'spears', 'sweep', 'gust', 'rain', 'divedouble', 'dive', 'gust']
  },
  {
    key: 'ironblood', arena: 3, name: 'THE IRONBLOOD', title: 'SOVEREIGN OF THE SAGA',
    sub: 'THE LAST KING OF THE FJORD', rageText: 'IRONBLOOD UNCHAINED',
    hp: 1450, radius: 72, speed: 118, color: '#ff4a2e', aura: '#ff3b2e', auraR: 150, shadowR: 106, top: 190,
    patterns: ['cleave', 'rings', 'rain', 'charge', 'barrage', 'judgment'], baseCount: 5,
    rage: ['cleave', 'rings', 'rain', 'charge', 'barrage', 'judgment', 'cleave', 'rings']
  },
  {
    key: 'hrimgrim', arena: 4, name: 'HRÍMGRIMM THE STORM-SMITH', title: 'SMITH OF THE GALEBOUND SKY',
    sub: 'HE WHO FORGES THE THUNDER', rageText: 'THE SKY SPLITS',
    hp: 1600, radius: 68, speed: 110, color: HRI.color, aura: HRI.aura, auraR: 132, shadowR: 98, top: 188,
    patterns: ['smite', 'gale', 'sparks', 'stormline', 'anvil'], baseCount: 4,
    rage: ['smite', 'sparks', 'stormline', 'gale', 'anvil', 'thunderdome', 'smite']
  },
  {
    key: 'nidhogg', arena: 4, name: 'NÍÐHÖGGR THE BARROW-GOD', title: 'DREAMER BENEATH THE HOWE',
    sub: 'THE ROOT-EATER WHO NEVER SLEEPS', rageText: 'THE HOWE BREAKS OPEN',
    hp: 1850, radius: 76, speed: 102, color: NID.color, aura: NID.aura, auraR: 150, shadowR: 114, top: 224,
    patterns: ['rootburst', 'gnaw', 'darkbolts', 'sinkring', 'barrow'], baseCount: 4,
    rage: ['rootburst', 'darkbolts', 'sinkring', 'gnaw', 'barrow', 'worldroot', 'darkbolts']
  }
];
const KILL_BONUS = [1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 14000];

/* ---- cycle scaling: every new cycle is harder (js/core.js) ---- */
const cycleHpMul = Core.cycleHpMul, cycleDmgMul = Core.cycleDmgMul, cycleSpeedMul = Core.cycleSpeedMul, cycleUpText = Core.cycleUpText;

/* ---- boon scaling: the boss grows with the party's boons. It is
   recalculated for every fight, so a boon picked in the upgrade
   screen makes the next boss stronger (js/core.js). ---- */
const boonPowerOf = (list) => Core.boonPowerOf(list, UPGRADE_BY_ID);
const boonScaleFor = (playerList) => Core.boonScaleFor(playerList, UPGRADE_BY_ID, boonExtraPowerFor);
const boonScalePct = Core.boonScalePct;
const hasBoonScale = Core.hasBoonScale;

/* ------------------------------------------------------------
   WEAPONS — every Viking fights with the weapon shown on their sprite.
   Each weapon has its own attack chain (see ATTACKS below): a forward
   spear thrust, a wide sword swing, a heavy overhead axe chop and quick
   unarmed jabs. Weapon boons take their name and text from here.
   ------------------------------------------------------------ */
const WEAPONS = {
  sword: { id: 'sword', label: 'SWORD', noun: 'sword', hit: 'sword hit' },
  axe: { id: 'axe', label: 'AXE', noun: 'axe', hit: 'axe hit' },
  spear: { id: 'spear', label: 'SPEAR', noun: 'spear', hit: 'spear hit' },
  unarmed: { id: 'unarmed', label: 'UNARMED', noun: 'unarmed', hit: 'unarmed strike' }
};

/* ------------------------------------------------------------
   BOONS — choose one upgrade after every boss (rogue-like).
   Every copy stacks. desc(weapon, n) gives the total effect at n copies.
   Icons are free human-made pixel art from Shikashi's Fantasy Icons Pack
   (CC BY 4.0, credit Matt Firth (shikashipx) and game-icons.net).
   The file for each boon is assets/icons/boons/<id>.png; see CREDITS.md.
   ------------------------------------------------------------ */
const UPGRADES = [
  { id: 'whetstone', color: '#ffb066', power: .25,
    name: (w) => (w.id === 'unarmed' ? 'WAR PAINT' : `${w.label} WHETSTONE`),
    desc: (w, n) => `+${25 * n}% ${w.noun} damage`,
    apply: (st) => { st.dmg += .25; } },
  { id: 'fury', name: 'BERSERKER FURY', color: '#ff8a4a', power: .20,
    desc: (w, n) => `+${20 * n}% attack speed`,
    apply: (st) => { st.atkSpd += .2; } },
  { id: 'boots', name: 'WOLFHIDE BOOTS', color: '#b7e36b', power: .08,
    desc: (w, n) => `+${15 * n}% movement speed`,
    apply: (st) => { st.speed += .15; } },
  { id: 'reach', name: 'LONG REACH', color: '#7fd6ff', power: .10,
    desc: (w, n) => `+${18 * n}% reach · +${12 * n}% wider swings`,
    apply: (st) => { st.range += .18; st.arc += .12; } },
  { id: 'vigor', name: "JARL'S VIGOR", color: '#ffd166', power: .13,
    desc: (w, n) => `+${30 * n} max health`,
    apply: (st) => { st.hp += 30; } },
  { id: 'wind', name: 'SECOND WIND', color: '#d9c8ff', power: .10,
    desc: (w, n) => `Dash recharges ${Math.round((1 - Math.pow(.82, n)) * 100)}% faster`,
    apply: (st) => { st.dashN += 1; } },
  { id: 'thirst', name: 'BLOODTHIRST', color: '#ff7777', power: .20,
    desc: (w, n) => `Heal ${3 * n} health with every ${w.hit}`,
    apply: (st) => { st.lifesteal += 3; } },
  { id: 'ruin', name: 'RUNE OF RUIN', color: '#ffe27a', power: .20,
    desc: (w, n) => (n > 5
      ? `Always critical hits · critical damage ×${Math.round((2 + .5 * (n - 5)) * 10) / 10}`
      : `+${20 * n}% chance to deal double damage`),
    apply: (st) => { st.critN += 1; } },
  { id: 'hide', name: 'IRON HIDE', color: '#a9b6bf', power: .15,
    desc: (w, n) => `Take ${Math.round((1 - Math.pow(.82, n)) * 100)}% less damage`,
    apply: (st) => { st.armorN += 1; } },
  { id: 'bane', name: "GIANT'S BANE", color: '#ff9d5c', power: .14,
    desc: (w, n) => `+${35 * n}% damage to a boss below half health`,
    apply: (st) => { st.bane += .35; } },
  { id: 'sweep', name: (w) => (w.id === 'sword' ? 'SWEEPING EDGE' : `${w.label} SWEEP`), color: '#ffe08a', power: .14,
    desc: (w, n) => `+${18 * n}% reach · +${22 * n}% wider attack area`,
    apply: (st) => { st.range += .18; st.arc += .22; } },
  { id: 'parry', name: (w) => (w.id === 'sword' ? 'SWORD PARRY' : 'GUARD STANCE'), color: '#9fd8ff', power: .12,
    desc: (w, n) => `Take ${Math.min(60, 12 * n)}% less damage`,
    apply: (st) => { st.parry += .12; } },
  { id: 'pierce', name: (w) => (w.id === 'spear' ? 'PIERCING THRUST' : 'PIERCING BLOW'), color: '#7ff0d0', power: .15,
    desc: (w, n) => `+${18 * n}% damage`,
    apply: (st) => { st.pierce += .18; } },
  { id: 'stagger', name: (w) => (w.id === 'axe' ? 'STAGGERING CLEAVE' : 'STAGGERING BLOW'), color: '#ffb56a', power: .16,
    desc: (w, n) => `+${Math.min(90, 18 * n)}% chance to stagger a foe · +${8 * n}% boss damage · +${35 * n}% damage to a boss below half health`,
    apply: (st) => { st.stagger += .18; st.staggerBoss += .08; st.bane += .35; } },
  { id: 'counter', name: (w) => (w.id === 'unarmed' ? 'COUNTER STRIKE' : 'RIPOSTE'), color: '#b7e36b', power: .14,
    desc: (w, n) => `+${25 * n}% damage for 2.5 s after you are hit`,
    apply: (st) => { st.counter += .25; } },
  { id: 'knockback', name: 'RAMSHEAD CHARGE', color: '#f0a35e', power: .14,
    desc: (w, n) => `+${25 * n}% knockback on melee hits`,
    apply: (st) => { st.knockback += .25; } }
];
/* Eight passive boons, two per class: one homing projectile and one damage
   zone. Their stack numbers live in Core.PASSIVE_BOONS; statsFor() reads
   them from the boon list, so every copy and boss upgrade adds one stack. */
for (const pid of Core.PASSIVE_BOON_IDS) {
  const pd = Core.PASSIVE_BOONS[pid];
  UPGRADES.push({
    id: pid, name: pd.name, color: pd.color, power: .12, passive: true, passiveType: pd.type, passiveClass: pd.classId,
    desc: (w, n) => {
      const st = Core.passiveBoonStats(pid, Math.max(1, n || 1));
      return pd.type === 'zone'
        ? `${passiveFmtDamage(st.damage)} dmg · every ${passiveFmtSecs(st.interval)} s · radius ${Math.round(st.radius)}`
        : `${passiveFmtDamage(st.damage)} dmg · every ${passiveFmtSecs(st.interval)} s · range ${st.range}`;
    },
    apply: () => {}
  });
}
/* Ten elemental boons: each carries one element and joins every class
   common pool (Core.BOON_POOLS). They are a separate stat axis, so they
   never collide with the one-boon-per-stat rule of the base pools. */
function applyElementBoonStats(st, id) {
  if (!st.elements) st.elements = {};
  st.elements[id] = true;
  if (id === 'stoneSkin') { st.flatArmor = (st.flatArmor || 0) + 4; st.knockTakenMul = (st.knockTakenMul || 1) * .7; }
  if (id === 'faultLine') st.knockback += .30;
  if (id === 'stormCall') st.stormCall = true;
  if (id === 'tidecall') st.tidecall = true;
}
for (const eid of Core.ELEMENT_BOON_IDS) {
  const ed = Core.ELEMENT_BOONS[eid];
  const el = Core.ELEMENTS[ed.element];
  UPGRADES.push({
    id: eid, name: ed.name, color: el.color, power: .14, element: ed.element, elementBoon: true,
    desc: () => ed.desc,
    apply: (st) => { applyElementBoonStats(st, eid); }
  });
}
const UPGRADE_BY_ID = Object.create(null);
for (const u of UPGRADES) UPGRADE_BY_ID[u.id] = u;
const UPGRADE_IDS = UPGRADES.map(u => u.id);
/* Upgraded boss-reward forms for every one of the 16 boons. Each upgrade
   stays inside its boon's own stat (and any unique proc), so a boss upgrade
   never adds a second boon for a stat a character already has. */
const BOON_UPGRADES = {
  whetstone: { power: .36, desc: () => '+50% weapon damage · every 4th hit hits twice' },
  fury: { power: .36, desc: () => '+45% attack speed' },
  boots: { power: .30, desc: () => '+30% movement speed' },
  reach: { power: .30, desc: () => '+35% reach · +25% wider swings' },
  vigor: { power: .34, desc: () => '+60 max health' },
  wind: { power: .30, desc: () => 'Dash recharges 45% faster' },
  thirst: { power: .36, desc: () => 'Heal the whole party for 8% of melee damage dealt' },
  ruin: { power: .38, desc: () => 'Critical hits deal 3 times damage' },
  hide: { power: .36, desc: () => 'Blocks one big hit every 10 s' },
  bane: { power: .30, desc: () => '+50% damage to a boss below half health' },
  sweep: { power: .28, desc: () => '+35% wider attack area · +15% reach' },
  parry: { power: .28, desc: () => 'Take 20% less damage · blocked hits cost 50% less stamina' },
  pierce: { power: .30, desc: () => '+40% damage' },
  stagger: { power: .30, desc: () => '+30% stagger chance · +15% boss damage · +50% damage to a boss below half health' },
  counter: { power: .30, desc: () => '+40% damage for 4 s after you are struck' },
  knockback: { power: .30, desc: () => '+60% knockback · briefly staggers small foes' }
};
/* Passive boss upgrades add one stack and follow the same stack formulas.
   They stay in BOON_UPGRADES so the gold boss-reward picker can offer them. */
for (const pid of Core.PASSIVE_BOON_IDS) {
  BOON_UPGRADES[pid] = { power: 0, desc: (w, n) => `+1 stack · ${Core.PASSIVE_BOONS[pid].name}` };
}
/* Ten Rune gold upgrades: a boss reward can now target a Rune too. Each one
   strengthens that rune's existing effect by one small step; the gold frame
   and numbers stay separate from the Temper and Art upgrades. */
const RUNE_UPGRADE_DESC = {
  cinderEdge: 'Burn 4 dmg/s for 3 s · max 3 stacks',
  ashenHeart: 'Burning foes take 20% more damage from your hits.',
  rimeTouch: 'Your hits chill foes: 20% slower for 3 s.',
  wintersGrip: 'Hits on chilled foes have 25% more critical chance.',
  stormCall: 'Every 5th hit calls lightning on 2 nearby foes for 16 damage.',
  thunderhead: 'Critical hits call a second bolt for 80% damage.',
  stoneSkin: 'Take 6 less damage from each hit (min 1) and 40% less knockback.',
  faultLine: 'Knockback pushes 40% farther and staggers foes for 0.45 s.',
  tidecall: 'Every 8th hit restores 3 health.',
  undercurrent: 'Killing a foe hit in the last 3 s restores 5 health.'
};
for (const rid of Core.ELEMENT_BOON_IDS) {
  BOON_UPGRADES[rid] = { power: .22, desc: () => RUNE_UPGRADE_DESC[rid] };
}
const UPGRADE_CHOICE_IDS = UPGRADE_IDS.concat(UPGRADE_IDS.filter(id => !!boonUpgradeDef(id)).map(id => 'up:' + id));
function isBoonUpgradeChoice(id) {
  return typeof id === 'string' && id.indexOf('up:') === 0 && !!boonUpgradeDef(id.slice(3));
}
function boonUpgradeDef(id) {
  return Object.prototype.hasOwnProperty.call(BOON_UPGRADES, id) ? BOON_UPGRADES[id] : null;
}
function boonExtraPowerFor(p) {
  let power = 0;
  const ups = p && Array.isArray(p.boonUpgrades) ? p.boonUpgrades : [];
  const goldScale = goldUpgradeScale(ups.length);
  for (const id of ups) {
    const u = boonUpgradeDef(id);
    power += (u && Number.isFinite(u.power) ? u.power : .35) * goldScale;
  }
  if (typeof Core.synergyPowerOf === 'function') power += Core.synergyPowerOf(p && p.upgrades);
  return power;
}

function boonName(u, w) {
  if (!u) return '';
  const wp = w || WEAPONS.sword;
  return typeof u.name === 'function' ? u.name(wp) : u.name;
}
function boonDesc(u, w, n) {
  if (!u) return '';
  const wp = w || WEAPONS.sword;
  return typeof u.desc === 'function' ? u.desc(wp, Math.max(1, n || 1)) : u.desc;
}
// 32x32 pixel-art boon icon from assets/icons/boons/<id>.png. Sigrun's
// double-bit axe uses matching axe icons for the weapon-shaped boons.
const AXE_BOON_ICONS = {
  whetstone: 'assets/icons/boons/axe/whetstone.png',
  fury: 'assets/icons/boons/axe/fury.png',
  thirst: 'assets/icons/boons/axe/thirst.png'
};
function boonIconSrc(u, w) {
  if (!u) return '';
  const wid = (w && w.id) || 'sword';
  if (wid === 'axe' && AXE_BOON_ICONS[u.id]) return AXE_BOON_ICONS[u.id];
  return `assets/icons/boons/${u.id}.png`;
}
function boonIconHtml(u, w) {
  if (!u) return '';
  return `<img class="boon-img" src="${boonIconSrc(u, w)}" alt="" width="32" height="32" draggable="false">`;
}
// Wrap every number in a boon effect (with its + or × and its trailing unit)
// so it can be shown big and bright gold: +15 is large, % is smaller.
function boonNumHtml(text) {
  return escapeHtml(String(text == null ? '' : text)).replace(/([+×-]?)(\d+(?:\.\d+)?)(%?)/g, (m, sign, num, unit) =>
    `<span class="bn"><span class="bn-num">${sign}${num}</span>${unit ? `<span class="bn-unit">${unit}</span>` : ''}</span>`);
}

/* Display-only Rune Rail flavour, labels and stat plates. Boon names,
   effects, stacking and upgrades stay in UPGRADES and BOON_UPGRADES. */
const BOON_FLAVOUR = {
  whetstone: 'A keener edge bites deeper.',
  fury: 'Strike first. Strike again.',
  boots: 'The wolf runs before the storm.',
  reach: 'Keep them at the edge of steel.',
  vigor: 'The jarl\'s blood runs hot.',
  wind: 'The second breath comes fast.',
  thirst: 'Every wound feeds you.',
  ruin: 'Ruin favours the bold.',
  hide: 'Iron skin turns the blade.',
  bane: 'Giants fall the hardest.',
  sweep: 'Make the whole line bleed.',
  parry: 'Turn the blow aside.',
  pierce: 'Drive it through.',
  stagger: 'Knock them off balance.',
  counter: 'Answer every hit.',
  knockback: 'The wall remembers your name.',
  skaldsEdge: 'The dead still sing of steel.',
  whirlingSteel: 'A ring of honed memory.',
  gungnirsShade: 'A spear that never sleeps.',
  spearGrove: 'The ground answers her call.',
  dancingAxe: 'It returns. It always returns.',
  emberAxeRing: 'Embers remember the forge.',
  fenrirsFang: 'The wolf hunts without you.',
  stompShockwave: 'The earth flinches first.'
};
const BOON_PLATE_LABELS = {
  whetstone: 'WEAPON DAMAGE', fury: 'ATTACK SPEED', boots: 'MOVE SPEED', reach: 'REACH',
  vigor: 'MAX HEALTH', wind: 'DASH RECHARGE', thirst: 'HEAL PER HIT', ruin: 'CRITICAL CHANCE',
  hide: 'LESS DAMAGE', bane: 'BOSS DAMAGE', sweep: 'ATTACK AREA', parry: 'LESS DAMAGE',
  pierce: 'WEAPON DAMAGE', stagger: 'STAGGER CHANCE', counter: 'COUNTER DAMAGE',
  knockback: 'KNOCKBACK'
};
const BOON_PLATE_DETAILS = {
  whetstone: 'PER STACK', fury: 'PER STACK', boots: 'PER STACK', reach: '',
  vigor: 'PER STACK', wind: 'FASTER RECHARGE', thirst: 'PER HIT', ruin: 'DEAL DOUBLE DAMAGE',
  hide: 'FROM ALL HITS', bane: 'BELOW HALF HEALTH', sweep: 'WIDER SWINGS', parry: 'BLOCK REDUCTION',
  pierce: 'PER STACK', stagger: 'BOSS DAMAGE', counter: 'FOR 2.5 S AFTER A HIT',
  knockback: 'ON MELEE HITS'
};
const BOON_UPGRADE_PLATES = {
  whetstone: { big: '4TH', label: 'HIT STRIKES TWICE', detail: '+50% WEAPON DAMAGE' },
  fury: { big: '+45%', label: 'ATTACK SPEED', detail: 'PER STACK' },
  boots: { big: '+30%', label: 'MOVE SPEED', detail: 'PER STACK' },
  reach: { big: '+35%', label: 'REACH', detail: '+25% WIDER SWINGS' },
  vigor: { big: '+60', label: 'MAX HEALTH', detail: 'PER STACK' },
  wind: { big: '45%', label: 'DASH RECHARGE', detail: 'FASTER RECHARGE' },
  thirst: { big: '8%', label: 'PARTY HEAL', detail: 'HEALS THE WHOLE PARTY' },
  ruin: { big: '×3', label: 'CRITICAL DAMAGE', detail: 'CRITICAL HITS DEAL 3 TIMES DAMAGE' },
  hide: { big: '1', label: 'BIG HIT BLOCKED', detail: 'EVERY 10 S' },
  bane: { big: '+50%', label: 'BOSS DAMAGE', detail: 'BELOW HALF HEALTH' },
  sweep: { big: '+35%', label: 'ATTACK AREA', detail: '+15% REACH' },
  parry: { big: '20%', label: 'LESS DAMAGE', detail: 'BLOCKED HITS COST 50% LESS STAMINA' },
  pierce: { big: '+40%', label: 'WEAPON DAMAGE', detail: 'PER STACK' },
  stagger: { big: '+30%', label: 'STAGGER CHANCE', detail: '+15% BOSS DAMAGE · +50% BELOW HALF HEALTH' },
  counter: { big: '+40%', label: 'COUNTER DAMAGE', detail: 'FOR 4 S AFTER YOU ARE STRUCK' },
  knockback: { big: '+60%', label: 'KNOCKBACK', detail: 'BRIEFLY STAGGERS SMALL FOES' }
};
function boonFlavourFor(id) { const e = Core.elementBoonDef(id); return BOON_FLAVOUR[id] || (e && e.flavour) || ''; }
/* ---- passive boon card numbers (stack formulas from Core.PASSIVE_BOONS) ---- */
function passiveFmtDamage(v) {
  const r = Math.round(v);
  return Math.abs(v - r) < 0.05 ? String(r) : v.toFixed(1);
}
function passiveFmtSecs(v) { return String(parseFloat(v.toFixed(2))); }
function passiveFmtKb(v) { return passiveFmtDamage(v); }
function passiveFmtRadius(v) { return String(Math.round(v)); }
function passiveNowText(ps) {
  if (!ps) return '';
  const dmg = passiveFmtDamage(ps.damage), secs = passiveFmtSecs(ps.interval);
  return ps.type === 'zone'
    ? `${dmg} DMG · ${secs} S · RADIUS ${passiveFmtRadius(ps.radius)}`
    : `${dmg} DMG · ${secs} S · KNOCKBACK ${passiveFmtKb(ps.knockback)}`;
}
function passiveCardData(id, stacks) {
  const ps = Core.passiveBoonStats(id, stacks);
  if (!ps) return null;
  const next = Core.passiveBoonStats(id, stacks + 1);
  const isZone = ps.type === 'zone';
  const nextDmg = passiveFmtDamage(next.damage), nextSecs = passiveFmtSecs(next.interval);
  const kb = passiveFmtKb(ps.knockback);
  let detail;
  if (isZone) {
    detail = `RADIUS ${passiveFmtRadius(ps.radius)} · KNOCKBACK ${kb} · NEXT ${nextDmg} DMG · ${nextSecs} S`;
  } else if (ps.pierces > 0) {
    detail = `PIERCES ${ps.pierces} · KNOCKBACK ${kb} · NEXT ${nextDmg} DMG · ${nextSecs} S`;
  } else {
    detail = `KNOCKBACK ${kb} · NEXT ${nextDmg} DMG · ${nextSecs} S · KD ${passiveFmtKb(next.knockback)}`;
  }
  return { stats: ps, label: `DMG · EVERY ${passiveFmtSecs(ps.interval)} S`, big: passiveFmtDamage(ps.damage), detail: detail };
}
function passiveKindText(ps, owned) {
  const base = ps.type === 'zone' ? 'DAMAGE ZONE' : 'HOMING PROJECTILE';
  return stackRailText('ART', base, owned || 0);
}
function boonBigFromText(text) {
  const tokens = String(text || '').split(' ');
  for (const tok of tokens) {
    const clean = tok.replace(/[^0-9+×.%\-]/g, '');
    if (clean && /[0-9]/.test(clean)) return clean;
  }
  return '—';
}
function boonBasePlateFor(id, text) {
  const clauses = String(text || '').split(' · ');
  if (id === 'ruin' && clauses.length > 1) {
    return { big: boonBigFromText(text), label: 'CRITICAL DAMAGE', detail: 'ALWAYS CRITICAL HITS' };
  }
  const rest = clauses.slice(1).join(' · ');
  const label = BOON_PLATE_LABELS[id] || 'BOON';
  return { big: boonBigFromText(text), label, detail: rest || BOON_PLATE_DETAILS[id] || '' };
}
function boonUpgradePlateFor(id, text) {
  const known = BOON_UPGRADE_PLATES[id];
  if (known) return known;
  return { big: boonBigFromText(text), label: 'UPGRADED', detail: String(text || '').toUpperCase() };
}
function upgradeKindHtml(near, active, owned) {
  if (near.length) return `<span class="upgrade-kind finishes-synergy">UNLOCKS ${escapeHtml(near.map(s => s.name).join(' · '))}</span>`;
  if (active.length) return `<span class="upgrade-kind synergy-active">ACTIVE · ${escapeHtml(active.join(' · '))}</span>`;
  if (owned) return `<span class="upgrade-kind upgrade-own">STACK ×${owned} → ×${owned + 1}</span>`;
  return `<span class="upgrade-kind upgrade-own">NEW BOON</span>`;
}
function upgradeExtraNowHtml(elDef, owned, now) { return elDef ? '' : upgradeNowLine(owned, now); }
function upgradeRowTitle(near) {
  if (!near.length) return '';
  return `FINISHES SYNERGY · ${near.map(s => s.name).join(' · ')}`;
}
function upgradeNowLine(owned, now) {
  return `<span class="upgrade-now">NOW ${owned ? escapeHtml(now) : 'NONE'}</span>`;
}
function upgradeCtaHtml(mine, i) {
  return `<span class="upgrade-cta">${mine ? 'CHOSEN' : `CHOOSE ${i + 1}`}</span>`;
}

function emptyStats() {
  return { dmg: 1, atkSpd: 1, speed: 1, range: 1, arc: 1, hp: 0, dashCd: 1, dashN: 0, lifesteal: 0, crit: 0, critN: 0, critMult: 2, armor: 0, armorN: 0, bane: 0, pierce: 0, parry: 0, stagger: 0, staggerBoss: 0, counter: 0, knockback: 0, knockStagger: false, knockbackBase: 120,
    boonUp: {}, syn: {}, dashCdMul: 1, blockStamMul: 1, dashStamGain: 0, partyHeal: 0, hideBlock: false, hideBlockCdMax: 10, counterTUp: false,
    elements: {}, flatArmor: 0, knockTakenMul: 1,
    passiveStacks: {}, passiveProjectile: null, passiveZone: null };
}
/* Gold boss upgrades grow with the saga: the first keeps its base strength
   and every extra boss reward held makes each gold upgrade stronger. */
function goldUpgradeScale(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  return n > 1 ? Math.pow(1.16, n - 1) : 1;
}
const BOON_UPGRADE_EFFECTS = {
  whetstone: (st, g) => { st.dmg += .5 * g; },
  fury: (st, g) => { st.atkSpd += .45 * g; },
  boots: (st, g) => { st.speed += .30 * g; },
  reach: (st, g) => { st.range += .35 * g; st.arc += .25 * g; },
  vigor: (st, g) => { st.hp += 60 * g; },
  wind: (st, g) => { st.dashCdMul *= Math.pow(.55, g); },
  thirst: (st, g) => { st.partyHeal = .08 * g; },
  bane: (st, g) => { st.bane += .5 * g; },
  sweep: (st, g) => { st.arc += .35 * g; st.range += .15 * g; },
  hide: (st, g) => { st.hideBlock = true; st.armorN += Math.max(0, g - 1); },
  parry: (st, g) => { st.parry += .2 * g; st.blockStamMul *= Math.pow(.5, g); },
  pierce: (st, g) => { st.pierce += .4 * g; },
  stagger: (st, g) => { st.stagger += .3 * g; st.staggerBoss += .15 * g; st.bane += .5 * g; },
  counter: (st, g) => { st.counter += .4 * g; st.counterTUp = true; },
  ruin: (st, g) => { st.boonUp.ruin = true; st.ruinUpBonus = g; },
  knockback: (st, g) => { st.knockback += .6 * g; st.knockStagger = true; },
  stoneSkin: (st, g) => { st.flatArmor += 2 * g; st.knockTakenMul *= Math.pow(.6 / .7, g); },
  faultLine: (st, g) => { st.knockback += .10 * g; }
};
function applyBoonUpgradeStats(st, upgraded) {
  if (!Array.isArray(upgraded)) return;
  const g = goldUpgradeScale(upgraded.length);
  for (const id of upgraded) {
    const def = boonUpgradeDef(id);
    if (!def || !UPGRADE_BY_ID[id] || st.boonUp[id]) continue;
    st.boonUp[id] = true;
    const fx = BOON_UPGRADE_EFFECTS[id];
    if (fx) fx(st, g);
  }
}
function applyBoonSynergies(st, list) {
  const active = typeof Core.activeSynergies === 'function' ? Core.activeSynergies(list) : [];
  for (const s of active) st.syn[s.id] = true;
  if (st.syn.whirlwind) {
    // Merged Sweeping Edge carries reach; old saves may still carry reach.
    let copies = 0;
    for (const id of (Array.isArray(list) ? list : [])) if (id === 'reach' || id === 'sweep') copies++;
    st.syn.whirlwindArea = 1 + .10 * Math.min(6, copies);
  }
}
function applyBoonStats(st, list) {
  if (!list) return;
  for (const id of list) {
    const u = UPGRADE_BY_ID[id];
    if (!u) continue;
    // A Rune is one effect; legacy saves with duplicate copies apply it once.
    if (u.elementBoon && st.elements && st.elements[id]) continue;
    u.apply(st);
  }
}
function finalizeBoonStats(st) {
  // Every copy stacks: dash and armour use repeated multipliers, crit stacks
  // as chance and then as extra critical damage.
  st.dashCd = Math.max(.12, Math.pow(.82, st.dashN) * (st.dashCdMul || 1));
  st.armor = Math.min(.9, 1 - Math.pow(.82, st.armorN));
  st.crit = Math.min(1, .2 * st.critN);
  st.critMult = 2 + .5 * Math.max(0, st.critN - 5);
  if (st.boonUp.ruin) { const g = st.ruinUpBonus || 1; st.critMult = Math.max(2 + g, st.critMult + g); }
  st.parry = Math.min(.6, st.parry);
  st.stagger = Math.min(.9, st.stagger);
}
function applyClassOffenseMods(st, m) {
  if (m.dmg) st.dmg *= m.dmg;
  if (m.atkSpd) st.atkSpd *= m.atkSpd;
  if (m.speed) st.speed *= m.speed;
  if (m.range) st.range *= m.range;
  if (m.hp) st.hp += m.hp;
  if (m.knockback) st.knockbackBase = m.knockback;
}
function applyClassDefenseMods(st, m) {
  if (m.armor) st.armor = Math.min(.9, 1 - (1 - st.armor) * (1 - m.armor));
  if (m.critAdd) st.crit = Math.min(1, st.crit + m.critAdd);
  if (m.dashCd) st.dashCd = Math.max(.12, st.dashCd * m.dashCd);
}
function applyPassiveBoons(st, list, upgraded) {
  const src = Array.isArray(list) ? list : [];
  for (let i = 0; i < Core.PASSIVE_BOON_IDS.length; i++) {
    const id = Core.PASSIVE_BOON_IDS[i];
    const n = Core.passiveBoonStacks(src, upgraded, id);
    if (n <= 0) continue;
    const ps = Core.passiveBoonStats(id, n);
    if (ps.radius) ps.radius *= FIGHTER_SCALE;
    if (ps.range) ps.range *= FIGHTER_SCALE;
    ps.id = id;
    st.passiveStacks[id] = ps;
    if (ps.type === 'zone') st.passiveZone = ps;
    else st.passiveProjectile = ps;
  }
}
function statsFor(list, classId) {
  const upgraded = arguments.length > 2 && Array.isArray(arguments[2]) ? arguments[2] : [];
  const st = emptyStats();
  applyBoonStats(st, list);
  applyBoonUpgradeStats(st, upgraded);
  applyPassiveBoons(st, list, upgraded);
  applyBoonSynergies(st, list);
  finalizeBoonStats(st);
  // Class strengths sit on top of the boons.
  const cls = classId ? CLASS_BY_ID[classId] : null;
  if (cls && cls.mods) {
    applyClassOffenseMods(st, cls.mods);
    applyClassDefenseMods(st, cls.mods);
  }
  // Gold boss upgrades scale smoothly, but max health is always a whole number.
  st.hp = Math.round(st.hp);
  return st;
}
function attackChainFor(p) {
  const id = p && p.weapon && ATTACKS[p.weapon.id] ? p.weapon.id : 'sword';
  return ATTACKS[id];
}
function attackCounterBonus(st, p) {
  return (st.counter || 0) > 0 && p.counterT > 0 ? st.counter : 0;
}
function attackDamageFor(cfg, p, st) {
  return Math.max(1, Math.round(cfg.damage * st.dmg * (1 + (st.pierce || 0)) * (1 + attackCounterBonus(st, p))));
}
function attackShapeRange(out, cfg, st, shape) {
  const area = st.syn && st.syn.whirlwindArea ? st.syn.whirlwindArea : 1;
  out.range = cfg.range * st.range * area * FIGHTER_SCALE;
  if (shape === 'line') out.width = cfg.width * st.arc * area * FIGHTER_SCALE;
  else out.arc = Math.min(3.05, cfg.arc * st.arc * area);
}
function attackSpeedMulFor(p, st) {
  let m = 1;
  if (st.syn && st.syn.redFrenzy && p && p.hp < p.maxHp * .5) m *= 1.3;
  if (p && p.doomT > 0) m *= 1.25;
  return m;
}
function attackStats(p, type) {
  const chain = attackChainFor(p);
  const cfg = chain[type] || chain[0];
  const st = (p && p.stats) || emptyStats();
  const shape = cfg.shape === 'line' ? 'line' : 'cone';
  const wu = Math.max(.05, tuneNum('speed.attackWindup', 1));
  const spd = st.atkSpd * attackSpeedMulFor(p, st);
  const out = {
    shape,
    dur: cfg.dur / spd * wu,
    hitAt: cfg.hitAt / spd * wu,
    damage: attackDamageFor(cfg, p, st),
    range: 0, arc: 0, width: 0,
    heavy: !!cfg.heavy, lunge: cfg.lunge * FIGHTER_SCALE, slow: cfg.slow
  };
  // LONG REACH stretches the thrust and widens it a little.
  attackShapeRange(out, cfg, st, shape);
  return out;
}

/* Charged attack: press and hold the attack to charge. A quick tap is the
   normal light attack, a part charge releases a medium hit, and a full charge
   releases a heavy hit with more damage, reach and hit reaction. Charged hits
   keep the weapon's heavy shape (spear thrust stays a thrust, axe chop stays
   an overhead chop). Each weapon's charge time suits its weight: unarmed is
   fastest, the axe is slowest. Charging slowly drains stamina; when stamina
   runs out the charge cancels into a normal light attack. A full charge stays
   ready for 4 seconds and never auto attacks; the last 2 seconds flash on the
   sprite, and if the window passes the charge fades until the button is
   released and pressed again. */
const CHARGE_CFG = {
  unarmed: { full: .42 },
  spear: { full: .58 },
  sword: { full: .74 },
  axe: { full: .96 }
};
const CHARGE_HOLD_DELAY = Core.CHARGE_HOLD_DELAY; // hold this long before a charge begins; shorter is a light tap
const CHARGE_READY_WINDOW = Core.CHARGE_READY_WINDOW; // seconds a full charge stays ready before fading
const CHARGE_WARN_TIME = Core.CHARGE_WARN_TIME;       // last seconds of the window: sprite flashes a warning
const STAM_MAX = 100;
const STAM_DRAIN = 26;  // stamina per second while charging
const STAM_REGEN = 24;  // stamina per second when not charging
const STAM_DELAY = .35; // pause before stamina starts to come back
/* Block: hold the right mouse button (or the phone BLOCK button) to guard the
   front. A hit from the front loses 75% damage and does not stagger; a hit
   from behind ignores the block. Each blocked hit costs a little stamina, and
   the block drops when stamina reaches zero. Blocking cancels a charge, and a
   new charge cannot start while the block is held. */
const BLOCK_CUT = .75;
const BLOCK_ARC = Math.PI * .55;   // guarded front is about 200 degrees around the aim
const BLOCK_STAM_COST = 12;        // stamina per normal blocked hit
const BLOCK_STAM_HEAVY = 18;       // stamina per heavy (charged) blocked hit
const BLOCK_HEAVY_DMG = 22;        // raw damage at or above this counts as a heavy hit
if (window.IB) { window.IB.CHARGE_CFG = CHARGE_CFG; window.IB.STAM_MAX = STAM_MAX; window.IB.CHARGE_HOLD_DELAY = CHARGE_HOLD_DELAY; window.IB.CHARGE_READY_WINDOW = CHARGE_READY_WINDOW; window.IB.CHARGE_WARN_TIME = CHARGE_WARN_TIME; }
function chargeFullFor(p) {
  const id = p && p.weapon && CHARGE_CFG[p.weapon.id] ? p.weapon.id : 'sword';
  return CHARGE_CFG[id].full * Math.max(.05, tuneNum('charge.time', 1));
}
// tier 2 = full heavy hit; tier 1 = medium hit with k (0..1) toward full.
function chargedAttackStats(p, tier, k) {
  const base = attackStats(p, 2);
  const kk = clamp(tier >= 2 ? 1 : (k || 0), 0, 1);
  const wind = 1 + .12 * kk;
  return {
    shape: base.shape, heavy: true,
    dur: base.dur * wind, hitAt: base.hitAt * wind,
    damage: Math.max(1, Math.round(base.damage * (1.12 + .42 * kk))),
    range: base.range * (1.08 + .16 * kk),
    arc: base.arc ? Math.min(3.05, base.arc * (1.05 + .14 * kk)) : 0,
    width: base.width ? base.width * (1.05 + .14 * kk) : 0,
    slow: base.slow, lunge: base.lunge * (1 + .3 * kk)
  };
}
function remapBoonIdFor(p, id) {
  return typeof Core.remapBoonId === 'function' ? Core.remapBoonId(p && p.classId, id) : id;
}
function applyPassiveBossStack(p, baseId) {
  // A boss upgrade for a passive adds one stack to the boon list.
  if (!Array.isArray(p.upgrades)) p.upgrades = [];
  p.upgrades.push(baseId);
}
function applyBoonUpgrade(p, baseId) {
  baseId = remapBoonIdFor(p, baseId);
  if (!p || !UPGRADE_BY_ID[baseId]) return;
  if (Core.passiveBoonIs(baseId)) applyPassiveBossStack(p, baseId);
  else {
    if (!Array.isArray(p.boonUpgrades)) p.boonUpgrades = [];
    if (p.boonUpgrades.indexOf(baseId) === -1) p.boonUpgrades.push(baseId);
  }
  p.stats = statsFor(p.upgrades, p.classId, p.boonUpgrades);
  const newMax = 100 + p.stats.hp;
  const gain = Math.max(0, newMax - (p.maxHp || 0));
  p.maxHp = newMax;
  if (!p.dead && gain > 0) p.hp = Math.min(p.maxHp, p.hp + gain);
}
function remapUpgradeChoiceFor(p, id) {
  if (typeof id !== 'string') return id;
  const classId = p && p.classId;
  if (typeof Core.remapBoonId !== 'function') return id;
  if (id.indexOf('up:') === 0) return 'up:' + Core.remapBoonId(classId, id.slice(3));
  return Core.remapBoonId(classId, id);
}
function applyUpgrade(p, id) {
  if (!p) return;
  id = remapUpgradeChoiceFor(p, id);
  if (isBoonUpgradeChoice(id)) { applyBoonUpgrade(p, id.slice(3)); return; }
  const u = UPGRADE_BY_ID[id];
  if (!u) return;
  p.upgrades.push(id);
  p.stats = statsFor(p.upgrades, p.classId, p.boonUpgrades);
  const newMax = 100 + p.stats.hp;
  const gain = Math.max(0, newMax - p.maxHp);
  p.maxHp = newMax;
  if (!p.dead && gain > 0) p.hp = Math.min(p.maxHp, p.hp + gain);
}
/* Three Rails offer builder: row 1 Temper, row 2 Art, row 3 Rune.
   Each player's own offered history lifts the chance of unseen boons. */
function rollUpgradesFor(p, n) { return Core.rollThreeRailsFor(p && p.classId, n, Math.random, p && p.boonsSeen, (p && p.upgrades) || []); }
function synergyReqChipHtml(r, weapon, elementCombo) {
  if (elementCombo) {
    const el = Core.ELEMENTS[r[0]];
    if (!el) return '';
    return `<span class="synergy-req element-req" style="--u-col:${el.color}"><img class="synergy-req-sigil" src="${el.sigil}" alt="" width="16" height="16" draggable="false">${escapeHtml(el.name)} ×${r[1]}</span>`;
  }
  const u = UPGRADE_BY_ID[r[0]];
  const nm = u ? boonName(u, weapon) : r[0].toUpperCase();
  const col = u ? u.color : '#d9c49b';
  return `<span class="synergy-req" style="--u-col:${col}">${escapeHtml(nm)} ×${r[1]}</span>`;
}
function elementChipHtml(def) {
  const el = Core.ELEMENTS[def.element];
  return `<span class="element-chip" style="--el-col:${el.color}">` +
    `<img class="element-sigil" src="${el.sigil}" alt="" width="16" height="16" draggable="false"><span>${escapeHtml(el.name)}</span></span>`;
}
/* ---- Three Rails family labels (Round 23) ---- */
function boonFamilyOf(id) { return Core.boonFamily ? Core.boonFamily(id) : null; }
function familyRowColor(id, u) {
  const fam = boonFamilyOf(id);
  if (fam === 'temper') return Core.BOON_FAMILIES.temper.color;
  return (u && u.color) || (Core.BOON_FAMILIES[fam] && Core.BOON_FAMILIES[fam].color) || '#d9c49b';
}
function familyRowClass(id) {
  const fam = boonFamilyOf(id);
  return fam ? ' family-' + fam : '';
}
function familyLegendHtml(lp) {
  const f = Core.BOON_FAMILIES;
  const artId = lp && lp.classId ? Core.classArtIds(lp.classId)[0] : null;
  const artCol = artId && Core.PASSIVE_BOONS[artId] ? Core.PASSIVE_BOONS[artId].color : ((lp && lp.color) || f.art.color);
  const col = { temper: f.temper.color, art: artCol, rune: f.rune.color };
  const chips = ['temper', 'art', 'rune'].map(k =>
    `<span class="upgrade-legend-chip family-legend-${k}" style="--fam-col:${col[k]}">${escapeHtml(f[k].name)}</span>`).join('');
  const rule = game.upgradeKind === 'wave' ? 'ONE OF EACH · PICK ONE' : 'BOSS REWARD · GOLD UPGRADES';
  return `<span class="upgrade-legend-chips">${chips}</span><span class="upgrade-legend-rule">${rule}</span>`;
}
function elementTouchHtml(lp) {
  const list = (lp && lp.upgrades) || [];
  const els = Core.elementPresence ? Core.elementPresence(list) : [];
  if (!els.length) return '';
  const chips = els.map(id => {
    const def = Core.ELEMENTS[id];
    return `<span class="rune-touch-chip" style="--el-col:${def.color}"><img class="element-sigil" src="${def.sigil}" alt="" width="16" height="16" draggable="false"><span>${escapeHtml(def.name)}</span></span>`;
  }).join('');
  return `<span class="upgrade-rune-touched"><b class="rune-touched-label">RUNE-TOUCHED</b>${chips}</span>`;
}
function stackRailText(family, label, owned) {
  if (!owned) return `${family} · ${label} · NEW`;
  if (owned < 3) return `${family} · ${label} · STACK ${owned + 1} OF 3`;
  return `${family} · ${label} · STACK ×${owned} → ×${owned + 1}`;
}
function runeKindText(def, owned) {
  const el = Core.ELEMENTS[def.element].name;
  return stackRailText('RUNE', el, owned);
}
function runeUpgradeLineHtml(near, active) {
  if (near.length) return `<span class="upgrade-now upgrade-unlocks finishes-synergy">UNLOCKS ${escapeHtml(near.map(s => s.name).join(' · '))}</span>`;
  if (active.length) return `<span class="upgrade-now upgrade-active-combo synergy-active">ACTIVE · ${escapeHtml(active.join(' · '))}</span>`;
  return '';
}
function elementKindHtml(def, own) {
  return `<span class="upgrade-kind element-kind">${escapeHtml(runeKindText(def, own || 0))}</span>`;
}
function elementCardPartsFor(id, nm, myList, near, active, owned, weapon, total) {
  const elDef = Core.elementBoonDef(id);
  if (!elDef) return { plate: boonBasePlateFor(id, total), extra: upgradeCardSynergyClass(myList, id), name: escapeHtml(nm), kind: '' };
  const plate = near.length ? Object.assign({}, elDef, { detail: elDef.detail + ' · SURGE READY' }) : elDef;
  const extra = upgradeCardSynergyClass(myList, id) + (near.length ? ' surge-ready' : '') + ' element-card family-rune';
  return { plate: plate, extra: extra,
    name: `${escapeHtml(nm)}${elementChipHtml(elDef)}`, kind: elementKindHtml(elDef, owned) };
}
const sameIdList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
/** Persist one device's boon history (seen + picked) into the saga save. */
function saveBoonHistory(seen, picked) {
  // A practice replay is self-contained: its offers and picks never touch the
  // saved saga (including boon weighting history or the save file).
  if (game.practice != null) return false;
  const ns = Core.cleanBoonList(seen, UPGRADE_IDS);
  const np = Core.cleanBoonList(picked, UPGRADE_IDS);
  if (sameIdList(save.boonsSeen, ns) && sameIdList(save.boonsPicked, np)) return false;
  save.boonsSeen = ns; save.boonsPicked = np;
  writeSave();
  return true;
}
/** Give a local player this device's saved boon history (class-independent). */
function seedPlayerBoonHistory(p) {
  if (!p) return;
  p.boonsSeen = Core.cleanBoonList(save.boonsSeen, UPGRADE_IDS);
  p.boonsPicked = Core.cleanBoonList(save.boonsPicked, UPGRADE_IDS);
}
/** Add the offered cards to this player's seen history. */
function rememberOfferedBoon(p, id) {
  if (!id || id.indexOf('up:') === 0 || p.boonsSeen.indexOf(id) !== -1) return;
  p.boonsSeen.push(id);
}
function markBoonOffered(p, ids) {
  if (!p || !Array.isArray(ids)) return;
  if (!Array.isArray(p.boonsSeen)) p.boonsSeen = [];
  for (const id of ids) rememberOfferedBoon(p, id);
  if (net.mode !== 'guest' && p === players[0]) saveBoonHistory(p.boonsSeen, p.boonsPicked);
}
/** Add the chosen boon to this player's picked history. */
function markBoonPicked(p, id) {
  if (!p || !id) return;
  if (!Array.isArray(p.boonsPicked)) p.boonsPicked = [];
  if (id.indexOf('up:') !== 0 && p.boonsPicked.indexOf(id) === -1) p.boonsPicked.push(id);
  if (net.mode !== 'guest' && p === players[0]) saveBoonHistory(p.boonsSeen, p.boonsPicked);
}

/* ------------------------------------------------------------
   DOM
   ------------------------------------------------------------ */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const hud = document.getElementById('hud');
const stageEl = document.getElementById('stage');
const hpFill = document.getElementById('hpFill');
const hpBar = hpFill.parentElement;
const hpText = document.getElementById('hpText');
const stamFill = document.getElementById('stamFill');
const stamBar = stamFill ? stamFill.parentElement : null;
const hudPlayerName = document.getElementById('hudPlayerName');
const hudSub = document.getElementById('hudSub');
const combatStateEl = document.getElementById('combatState');
const partyList = document.getElementById('partyList');
const bossNameEl = document.getElementById('bossName');
const bossTitleEl = document.getElementById('bossTitle');
const bossTrialEl = document.getElementById('bossTrial');
const hudCentreEl = hud.querySelector('.hud-center');
const hudLeftPlate = hud.querySelector('.hud-left .hud-plate');
const bossFill = document.getElementById('bossFill');
const scoreNumEl = document.getElementById('scoreNum');
const bestNumEl = document.getElementById('bestNum');
const comboEl = document.getElementById('combo');
const comboCountEl = document.getElementById('comboCount');
const comboMultEl = document.getElementById('comboMult');
const menuEl = document.getElementById('menu');
const endEl = document.getElementById('end');
const pauseEl = document.getElementById('pause');
const sagaEl = document.getElementById('saga');
const sagaSubEl = document.getElementById('sagaSub');
const sagaChipsEl = document.getElementById('sagaChips');
const sagaColsEl = document.getElementById('sagaCols');
const sagaResEl = document.getElementById('sagaRes');
const sagaBtn = document.getElementById('sagaBtn');
const sagaCloseBtn = document.getElementById('sagaCloseBtn');
const settingsOverlay = document.getElementById('settingsOverlay');
const settingsBtn = document.getElementById('settingsBtn');
const hudSettingsBtn = document.getElementById('hudSettingsBtn');
const settingsCloseBtn = document.getElementById('settingsCloseBtn');
const lobbyEl = document.getElementById('lobby');
const lobbyCard = document.getElementById('lobbyCard');
const lobbyCodeEl = document.getElementById('lobbyCode');
const shareLinkEl = document.getElementById('shareLink');
const copyLinkBtn = document.getElementById('copyLinkBtn');
const lobbyRosterEl = document.getElementById('lobbyRoster');
const lobbyStatusEl = document.getElementById('lobbyStatus');
const lobbyStartBtn = document.getElementById('lobbyStartBtn');
const lobbyLeaveBtn = document.getElementById('lobbyLeaveBtn');
const lobbyHintEl = document.getElementById('lobbyHint');
const startBtn = document.getElementById('startBtn');
const multiplayerBtn = document.getElementById('multiplayerBtn');
const multiplayerEl = document.getElementById('multiplayer');
const modeJoinCodeEl = document.getElementById('modeJoinCode');
const modeJoinBtn = document.getElementById('modeJoinBtn');
const modeStatusEl = document.getElementById('modeStatus');
const mode1v1Btn = document.getElementById('mode1v1Btn');
const multiBackBtn = document.getElementById('multiBackBtn');
const menuStatusEl = document.getElementById('menuStatus');
const joinRetryBtn = document.getElementById('joinRetryBtn');
const saveWarningEl = document.getElementById('saveWarning');
const saveWarningTitleEl = document.getElementById('saveWarningTitle');
const saveWarningTextEl = document.getElementById('saveWarningText');
const gameNoticeEl = document.getElementById('gameNotice');
const endTitle = document.getElementById('endTitle');
const endKicker = document.getElementById('endKicker');
const endText = document.getElementById('endText');
const endScore = document.getElementById('endScore');
const endHint = document.getElementById('endHint');
const newBestEl = document.getElementById('newBest');
const statBest = document.getElementById('statBest');
const statKills = document.getElementById('statKills');
const statCombo = document.getElementById('statCombo');
const statTime = document.getElementById('statTime');
const menuBestEl = document.getElementById('menuBest');
const menuBestIdleEl = document.getElementById('menuBestIdle');
const pauseBtn = document.getElementById('pauseBtn');
const againBtn = document.getElementById('againBtn');
const endMenuBtn = document.getElementById('endMenuBtn');
const duelEndEl = document.getElementById('duelEnd');
const duelEndKicker = document.getElementById('duelEndKicker');
const duelEndTitle = document.getElementById('duelEndTitle');
const duelEndText = document.getElementById('duelEndText');
const duelEndNames = document.getElementById('duelEndNames');
const duelRematchBtn = document.getElementById('duelRematchBtn');
const duelMenuBtn = document.getElementById('duelMenuBtn');
const duelEndHint = document.getElementById('duelEndHint');
const leaveEndBtn = document.getElementById('leaveEndBtn');
const touchUI = document.getElementById('touchUI');
const upgradeEl = document.getElementById('upgrade');
const upgradeKicker = document.getElementById('upgradeKicker');
const upgradeSub = document.getElementById('upgradeSub');
const upgradePool = document.getElementById('upgradePool');
const upgradeLegendEl = document.getElementById('upgradeLegend');
const upgradeSynergiesEl = document.getElementById('upgradeSynergies');
const upgradeOptions = document.getElementById('upgradeOptions');
const upgradePicks = document.getElementById('upgradePicks');
const upgradeHint = document.getElementById('upgradeHint');
const synergiesOverlayEl = document.getElementById('synergiesOverlay');
const synergiesCloseBtn = document.getElementById('synergiesCloseBtn');
const boonsEl = document.getElementById('boons');
const hudCycleEl = document.getElementById('hudCycle');
const menuCycleEl = document.getElementById('menuCycle');
const menuCycleIdleEl = document.getElementById('menuCycleIdle');
const menuProgressEl = document.getElementById('menuProgress');
const menuProgressShortEl = document.getElementById('menuProgressShort');
const menuBoonsEl = document.getElementById('menuBoons');
const menuBoonsShortEl = document.getElementById('menuBoonsShort');
const currentSagaCardEl = document.getElementById('currentSagaCard');
const menuNoRunEl = document.getElementById('menuNoRun');
const practiceRowEl = document.getElementById('practiceRow');
const practiceChipsEl = document.getElementById('practiceChips');
const modePickEl = document.getElementById('modePick');
const modeCardsEl = document.getElementById('modeCards');
const soloModeBtn = document.getElementById('soloModeBtn');
const multiModeBtn = document.getElementById('multiModeBtn');
const menuSetupEl = document.getElementById('menuSetup');
const menuModeHintEl = document.getElementById('menuModeHint');
const menuBackBtn = document.getElementById('menuBackBtn');
const howToFightBtn = document.getElementById('howToFightBtn');
const menuSetupKickerEl = document.getElementById('menuSetupKicker');
const menuSetupTitleEl = document.getElementById('menuSetupTitle');
const replayBoxEl = document.getElementById('replayBox');
const pressHintEl = document.querySelector('#menu .press-hint');
const controlsIntroEl = document.getElementById('controlsIntro');
const controlsDismissBtn = document.getElementById('controlsDismissBtn');
let menuMode = '';
const endNextEl = document.getElementById('endNext');
const boonHintEl = document.getElementById('boonHint');
const endBoardRowsEl = document.getElementById('endBoardRows');
const endBoardTotalEl = document.getElementById('endBoardTotal');
const lbEl = document.getElementById('leaderboard');
const lbSyncEl = document.getElementById('lbSync');
const lbVictoryEl = document.getElementById('lbVictory');
const lbRowsEl = document.getElementById('lbRows');
const lbScrollEl = document.querySelector('#leaderboard .board-scroll');
const LB_ROW_CHUNK = 40;
let lbRowsData = [];
let lbRenderedRows = 0;
let lbRowHighlight = null;
const lbBackBtn = document.getElementById('lbBackBtn');
const lbSummaryBtn = document.getElementById('lbSummaryBtn');
const lbSignInPrompt = document.getElementById('lbSignInPrompt');
const lbDiscordBtn = document.getElementById('lbDiscordBtn');
const lbDiscordStatus = document.getElementById('lbDiscordStatus');
const endSignInPrompt = document.getElementById('endSignInPrompt');
const endDiscordBtn = document.getElementById('endDiscordBtn');
const endDiscordStatus = document.getElementById('endDiscordStatus');
const PROMPT_SIGNIN_BTNS = [lbDiscordBtn, endDiscordBtn].filter(Boolean);
const leaderboardBtn = document.getElementById('leaderboardBtn');
const upgradeBoardEl = document.getElementById('upgradeBoard');
const lobbyNameEl = document.getElementById('lobbyName');
const menuNameEl = document.getElementById('menuName');
const NAME_FIELDS = [menuNameEl, lobbyNameEl].filter(Boolean);
const menuDiscordBtn = document.getElementById('menuDiscordBtn');
const lobbyDiscordBtn = document.getElementById('lobbyDiscordBtn');
const DISCORD_SIGNIN_BTNS = [menuDiscordBtn, lobbyDiscordBtn].filter(Boolean);
const menuDiscordLock = document.getElementById('menuDiscordLock');
const lobbyDiscordLock = document.getElementById('lobbyDiscordLock');
const DISCORD_LOCK_ELS = [menuDiscordLock, lobbyDiscordLock].filter(Boolean);
const menuDiscordStatus = document.getElementById('menuDiscordStatus');
const lobbyDiscordStatus = document.getElementById('lobbyDiscordStatus');
const DISCORD_STATUS_ELS = [menuDiscordStatus, lobbyDiscordStatus, lbDiscordStatus, endDiscordStatus].filter(Boolean);
const classCardsEl = document.getElementById('classCards');
const classPickEl = document.getElementById('classPick');
const classPickLabel = document.getElementById('classPickLabel');
const endRunBtn = document.getElementById('endRunBtn');
const endRunConfirmEl = document.getElementById('endRunConfirm');
const endRunYesBtn = document.getElementById('endRunYesBtn');
const endRunNoBtn = document.getElementById('endRunNoBtn');
const hudDiffEl = document.getElementById('hudDiff');
const diffPickEl = document.getElementById('diffPick');
const diffPickLabelEl = document.getElementById('diffPickLabel');
const diffButtonsEl = document.getElementById('diffButtons');
const diffDescEl = document.getElementById('diffDesc');
const diffLockNoteEl = document.getElementById('diffLockNote');
const joinPickEl = document.getElementById('joinPick');
const joinClassCardsEl = document.getElementById('joinClassCards');
const joinPickConfirm = document.getElementById('joinPickConfirm');
const joinPickCancel = document.getElementById('joinPickCancel');
const joinPickText = document.getElementById('joinPickText');
const lobbyKicker = document.getElementById('lobbyKicker');
const lobbyTitle = document.getElementById('lobbyTitle');
const lobbyDifficultyEl = document.getElementById('lobbyDifficulty');
const lobbyClassCardsEl = document.getElementById('lobbyClassCards');
const quitBtn = document.getElementById('quitBtn');
const quitConfirmEl = document.getElementById('quitConfirm');
const quitYesBtn = document.getElementById('quitYesBtn');
const quitNoBtn = document.getElementById('quitNoBtn');
const startBtnLabel = document.getElementById('startBtnLabel');
const againBtnLabel = document.getElementById('againBtnLabel');
const quitBtnLabel = document.getElementById('quitBtnLabel');
const lbBackLabel = document.getElementById('lbBackLabel');
const leaveEndLabel = document.getElementById('leaveEndLabel');
const copyLinkLabel = document.getElementById('copyLinkLabel');
const lobbyStartLabel = document.getElementById('lobbyStartLabel');
const joinPickConfirmLabel = document.getElementById('joinPickConfirmLabel');
/** Update only the text of a button that also holds an icon. */
function setBtnText(btn, labelEl, text) {
  if (labelEl) labelEl.textContent = text;
  else if (btn) btn.textContent = text;
}
/** Ask the live player count to refresh at once (menu return, run start). */
function refreshPresence() {
  if (IB.Presence && typeof IB.Presence.refreshNow === 'function') IB.Presence.refreshNow();
}

const isTouch = (window.matchMedia && (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(any-pointer: coarse)').matches || window.matchMedia('(hover: none)').matches)) || (navigator.maxTouchPoints || 0) > 0 || ('ontouchstart' in window);
if (isTouch) document.body.classList.add('touch');

/* ------------------------------------------------------------
   STATE
   ------------------------------------------------------------ */
function loadBest() {
  try {
    const n = parseInt(localStorage.getItem('ironblood.best') || '0', 10);
    return Number.isFinite(n) ? Math.max(0, Math.min(1e9, n)) : 0;
  } catch (e) { return 0; }
}
function saveBest(v) {
  const n = Math.max(0, Math.min(1e9, Math.floor(Number(v) || 0)));
  try { localStorage.setItem('ironblood.best', String(n)); return true; } catch (e) { noteSaveFailure(); return false; }
}

/* ---- saga save: cycle, highest boss beaten, stacked boons ---- */
const SAVE_KEY = 'ironblood.save.v2';
const FUTURE_SAVE_KEY = 'ironblood.save.future';
const SAVE_FAIL_NOTE = 'SAVE UNAVAILABLE — STORAGE IS FULL OR BLOCKED. PROGRESS IS NOT SAVED ON THIS DEVICE.';
const OFFLINE_NOTE = 'OFFLINE — NO CONNECTION. PROGRESS SAVES ON THIS DEVICE.';
const BROKER_FAIL_NOTE = 'Could not reach the online service. Check your connection and leave to try again.';
const JOIN_BLOCKED_NOTE = 'Could not join the room: the network blocked the connection. Turn off your VPN or try another network, then press RETRY JOIN.';
/* ---- WebRTC network config: STUN first for direct play, then TURN relays ----
   TURN entries are fetched at runtime from a browser-safe credential endpoint
   (Metered global relay: UDP/TCP 80, UDP 443, TLS 443). No static TURN
   username or credential is stored in this repo. */
const NET_STUN_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' }
];
const NET_TURN_CREDENTIALS_URL = 'https://asctestingserver.metered.live/api/v1/turn/credentials?apiKey=b97a551b5d5bb985efaed053f5a17e7b548a';
let netIceServers = NET_STUN_SERVERS.slice();
let netIceLoaded = false;
let netIcePromise = null;
let saveWriteFailed = false;
let saveDamaged = false;
let saveFuture = false;
let saveFutureProtected = false;
let saveCleared = false;
let browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
let offlineMessage = OFFLINE_NOTE;
const noticeTemp = { text: '', kind: 'err', until: 0 };
let noticeTimer = 0;
function noteSaveFailure() {
  saveWriteFailed = true;
  if (menuStatusEl) { menuStatusEl.textContent = SAVE_FAIL_NOTE; menuStatusEl.style.color = '#efe2c6'; }
  if (typeof renderGameNotice === 'function') renderGameNotice();
}
const cleanPlayerName = Core.cleanPlayerName;
const NAME_REJECT_MSG = 'That name is not allowed. Please pick another.';
// Every player name goes through the blocked-word file (js/namefilter.js).
// The word list stays in that one file and is never shown in the game.
function nameAllowed(raw) {
  const f = window.IBNameFilter;
  return !f || typeof f.isAllowed !== 'function' || f.isAllowed(raw);
}
// Set when an old saved name fails the filter: a new name is needed before play.
let nameMustPick = false;
function defaultPlayerName(slot, classId) {
  if (classId && CLASS_BY_ID[classId]) return CLASS_BY_ID[classId].name;
  return CLASSES[(((slot | 0) % CLASSES.length) + CLASSES.length) % CLASSES.length].name;
}
function defaultSave() {
  return { cycle: 1, upgrades: [], highestBoss: 0, wave: 0, runActive: false, bestScore: 0, name: '', discordId: '', class: 'bjorn', difficulty: 'normal', blood: true, crt: true, fringe: true, glass: true, bloom: true, controlsShown: false, boonUpgrades: [], musicVol: 70, sfxVol: 85, boonsSeen: [], boonsPicked: [], surges: [] };
}
function saveParseOpts() {
  return {
    upgradeIds: UPGRADE_IDS,
    classIds: CLASSES.map(c => c.id),
    difficultyIds: DIFFICULTIES.map(d => d.id),
    bossCount: BOSS_COUNT,
    nameAllowed: nameAllowed
  };
}
function applyParsedSave(out, s) {
  out.cycle = s.cycle;
  out.highestBoss = s.highestBoss;
  out.wave = s.wave || 0;
  out.runActive = s.runActive;
  out.upgrades = s.upgrades;
  out.nameRejected = s.nameRejected;
  out.name = s.name;
  out.discordId = s.discordId || '';
  out.class = s.class;
  out.difficulty = s.difficulty;
  out.blood = s.blood;
  out.crt = s.crt !== false;
  out.fringe = s.fringe !== false;
  out.glass = s.glass !== false;
  out.bloom = s.bloom !== false;
  out.musicVol = s.musicVol;
  out.sfxVol = s.sfxVol;
  out.boonsSeen = s.boonsSeen;
  out.boonsPicked = s.boonsPicked;
  out.boonUpgrades = Array.isArray(s.boonUpgrades) ? s.boonUpgrades : [];
  out.surges = Array.isArray(s.surges) ? s.surges.slice() : [];
  out.controlsShown = typeof s.controlsShown === 'boolean' ? s.controlsShown : true;
  out.bestScore = Math.max(out.bestScore || 0, s.bestScore);
  return out;
}
function backupFutureSave(raw) {
  try {
    localStorage.setItem(FUTURE_SAVE_KEY, raw);
    localStorage.removeItem(SAVE_KEY);
    return true;
  } catch (e) { return false; }
}
function loadSave() {
  const out = defaultSave();
  out.bestScore = loadBest();
  let raw = null;
  try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { return out; }
  if (raw == null) return out;
  const res = Core.parseSaveState(raw, saveParseOpts());
  if (res && res.future) {
    saveFuture = true;
    saveFutureProtected = !backupFutureSave(raw);
    return out;
  }
  if (!res || !res.value || res.damaged) {
    saveDamaged = true;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* storage blocked */ }
    return out;
  }
  return applyParsedSave(out, res.value);
}
function writeSave() {
  if (saveFutureProtected) return false;
  try {
    const version = Core && typeof Core.SAVE_VERSION === 'number' ? Core.SAVE_VERSION : 4;
    localStorage.setItem(SAVE_KEY, JSON.stringify(Object.assign({}, save, { version })));
    if (saveWriteFailed) {
      saveWriteFailed = false;
      if (menuStatusEl && menuStatusEl.textContent === SAVE_FAIL_NOTE) setMenuStatus('', '');
      if (typeof renderGameNotice === 'function') renderGameNotice();
    }
    return true;
  } catch (e) { noteSaveFailure(); return false; }
}
const save = loadSave();
nameMustPick = !!save.nameRejected;
delete save.nameRejected;
// Quitting a run or dying ends the saga: cycle, boons and boss progress reset.
// The chosen name, class and all-time best score stay.
/** Reset the saved saga (cycle 1, no boons, no boss beaten) and its HUD cache. */
function applyFreshSaga() {
  const fresh = freshSaga();
  if (typeof clearPendingPick === 'function') clearPendingPick();
  save.cycle = fresh.cycle;
  save.upgrades = fresh.upgrades;
  save.boonUpgrades = [];
  save.wave = 0;
  save.surges = [];
  surgeQueue = [];
  save.highestBoss = fresh.highestBoss;
  save.runActive = false;
  writeSave();
  game.cycle = fresh.cycle;
  hudCache.boss = -1; hudCache.trial = ''; hudCache.boons = ''; hudCache.cycle = ''; hudCache.boonHint = ''; hudCache.bossName = '';
}
function resetSagaProgress() {
  if (typeof guestKeptSoloSave !== 'undefined' && guestKeptSoloSave) {
    guestKeptSoloSave = false;
    saveCleared = false;
    applyParsedSave(save, loadSave());
    return;
  }
  applyFreshSaga();
}
/** True while a saved run is under way (cycles, bosses or boons) and its Viking and difficulty are locked. */
function hasRunInProgress() {
  if (save.highestBoss >= BOSS_COUNT) return false;
  if (save.runActive === true) return true;
  // A saved cycle in progress, partial boss progress or carried boons lock
  // the run even when an old or stale save left runActive false.
  return save.highestBoss > 0 || save.cycle > 1 || (Array.isArray(save.upgrades) && save.upgrades.length > 0) || (Array.isArray(save.boonUpgrades) && save.boonUpgrades.length > 0);
}
/** True while difficulty must stay fixed: a saved run is mid-cycle or a guest lobby is locked by the host's run. */
function difficultyLocked() {
  if (hasRunInProgress()) return true;
  return !!(net.mode === 'guest' && net.hostRunLocked);
}

/* Clear one player's run state: boons, leftover picks, health, stamina and
   combat leftovers. Name, class and weapon stay. Used when a co-op party
   loses, starts a new run or cycle, or when a guest leaves. */
function resetPlayerRunState(p) {
  if (!p) return;
  p.upgrades = [];
  p.boonUpgrades = [];
  p.firedSurges = [];
  p.elemHits = 0;
  if (typeof surgeQueue !== 'undefined') surgeQueue = surgeQueue.filter(q => q && q.p !== p);
  resetPlayerPassiveTimers(p);
  p.stats = statsFor([], p.classId);
  p.maxHp = 100 + p.stats.hp;
  p.hp = p.maxHp;
  p.stam = STAM_MAX; p.stamDelay = 0;
  p.meleeHits = 0; p.doomT = 0; p.hideBlockCd = 0; p.bulwarkUsed = false; p.dashHitIds = {};
  p.upgradePick = null; p.upgradeChoices = null;
  p.counterT = 0; p.attack = null; p.queued = false; p.tapQueued = 0;
  p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false;
  p.blocking = false; p.blockT = 0; p.blockHitT = 0; p.blockBroken = false;
  p.dashT = 0; p.dashCd = 0; p.hurtInvuln = 0; p.flashT = 0; p.dead = false; p.deathT = 0;
  p.comboIndex = 0; p.lastAttackEnd = -10; p.lastAttackAt = -10; p.ghostT = 0;
  p.knockX = 0; p.knockY = 0; p.slideX = 0; p.slideY = 0;
  p.netMove.x = 0; p.netMove.y = 0; p.netAtk = false; p.netPrevAtk = false; p.netBlk = false; p.netDash = false;
}

/** Hide and clear the boon strip and the party list HUD elements. */
function hideBoonHud() {
  if (boonsEl) { boonsEl.classList.add('hidden'); boonsEl.innerHTML = ''; }
  if (partyList) { partyList.classList.add('hidden'); partyList.innerHTML = ''; }
}

/* Clear the whole party's run state on a co-op loss. Called on the host
   before the end snapshot goes out, so every screen clears together. */
function clearPartyRunState() {
  for (const p of players) resetPlayerRunState(p);
  game.score = 0; game.kills = 0; game.combo = 0; game.comboTimer = 0; game.maxCombo = 0;
  game.runTime = 0; game.allDownT = 0;
  game.upgradeChoices = []; game.upgradeAt = 0;
  game.damage = emptyBoard(); game.fightDamage = emptyBoard(); game.fightBoard = null;
  hudCache.hp = -1; hudCache.name = ''; hudCache.party = ''; hudCache.boons = '';
  hudCache.score = -1; hudCache.combo = -1; hudCache.mult = -1;
  hideBoonHud();
}

/* ---- run history: past runs saved on this device, merged with the shared board
   Finished runs live in this browser's localStorage next to the save and the
   best score, and are also posted to the shared online leaderboard service so
   every online player can see them. */
const RUNS_KEY = 'ironblood.runs.v1';
const RUNS_MAX = 50;
const SHARED_RUNS_MAX = 500;
function cleanRunScore(raw) {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.min(1e9, Math.round(n))) : 0;
}
function cleanRunId(raw) {
  return String(raw || '').replace(/[^a-z0-9-]/gi, '').slice(0, 48);
}
function cleanRunName(raw) {
  return cleanPlayerName(raw) || 'VIKING';
}
function cleanRun(r) {
  if (!r || typeof r !== 'object') return null;
  const at = Number(r.at);
  if (!isFinite(at) || at <= 0) return null;
  return {
    id: cleanRunId(r.id),
    name: cleanRunName(r.name),
    cls: CLASS_BY_ID[r.cls] ? r.cls : 'bjorn',
    cycle: Math.max(1, Math.min(999, parseInt(r.cycle, 10) || 1)),
    diff: DIFFICULTY_BY_ID[r.diff] ? r.diff : 'normal',
    score: cleanRunScore(r.score),
    bosses: Math.max(0, Math.min(BOSS_COUNT, parseInt(r.bosses, 10) || 0)),
    party: cleanParty(r.party, CLASS_IDS),
    at: Math.round(at)
  };
}
function loadRuns() {
  let out = [];
  try {
    const raw = localStorage.getItem(RUNS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) out = arr.slice(0, RUNS_MAX * 8).map(cleanRun).filter(Boolean);
    }
  } catch (e) { out = []; }
  return sortRuns(out).slice(0, RUNS_MAX);
}
function saveRuns(list) {
  try { localStorage.setItem(RUNS_KEY, JSON.stringify(sortRuns(list).slice(0, RUNS_MAX))); return true; } catch (e) { noteSaveFailure(); return false; }
}
function recordRun(entry) {
  const run = cleanRun(entry);
  if (!run) return null;
  if (!run.id) run.id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const list = loadRuns();
  list.push(run);
  saveRuns(list);
  submitSharedRun(run);
  return run;
}
function recordEndRunName(lp) {
  return (lp && lp.name) || save.name || classFor(save.class).name;
}
function recordEndRunClass(lp) {
  return (lp && lp.classId) || save.class;
}
// Save the local player's finished run. Practice runs are not recorded.
function recordEndRun(info, cycle) {
  if (!info || info.practice) return null;
  const lp = getLocalPlayer();
  return recordRun({
    name: recordEndRunName(lp),
    cls: recordEndRunClass(lp),
    cycle: cycle || game.cycle || 1,
    diff: difficultyFor(game.difficulty).id,
    score: info.score,
    bosses: info.kills,
    party: cleanParty(info.party, CLASS_IDS),
    at: Date.now()
  });
}

/* ---- shared online leaderboard: every player device reads the same list ----
   Finished runs are saved on this device first and then posted to the
   leaderboard service in presence/. When the service answers, all shared runs
   are merged with the local list by run id. If it is unreachable the screen
   keeps showing the local runs and says so; the game stays playable. */
let sharedRuns = [];
const PENDING_RUN_KEY = 'ironblood.pending-run.v1';
let sharedBoardState = 'idle';
let sharedFetchSeq = 0;
let endRunSignInPrompt = false;
let pendingEndRun = readStoredPendingRun();
let endRunSubmitInFlight = null;
let discordSessionRefused = false;
function isLocalBoardMode() {
  return !!(IB.Leaderboard && typeof IB.Leaderboard.isLocalMode === 'function' && IB.Leaderboard.isLocalMode());
}
function hasDiscordPostingSession() {
  return !discordSessionRefused && !!(save && save.discordId && readDiscordToken());
}
function signInPromptShown(where) {
  if (where === 'leaderboard') return !isLocalBoardMode() && !hasDiscordPostingSession();
  if (where === 'end') return endRunSignInPrompt && !isLocalBoardMode() && !hasDiscordPostingSession();
  return false;
}
function endScreenCanPost(info, mode) {
  return !!info && !info.practice && !info.pvp && mode !== 'guest';
}
function showEndSignInPrompt(refused) {
  if (refused) {
    discordSessionRefused = true;
    if (typeof setDiscordStatus === 'function') setDiscordStatus('Discord sign-in was not accepted. Sign in again to post a score.', 'err');
  }
  endRunSignInPrompt = true;
  leaderboardSignInNotice();
  if (typeof syncSignInPrompts === 'function') syncSignInPrompts();
}
function cleanSharedRuns(list) {
  if (!Array.isArray(list)) return [];
  const api = IB.Leaderboard;
  const filtered = api && typeof api.filterTestRuns === 'function' ? api.filterTestRuns(list) : list;
  const src = filtered.length > SHARED_RUNS_MAX ? filtered.slice(0, SHARED_RUNS_MAX) : filtered;
  return src.map(cleanRun).filter(Boolean);
}
function sharedBoardRows() {
  const local = loadRuns();
  const rows = (IB.Leaderboard && typeof IB.Leaderboard.mergeRuns === 'function')
    ? IB.Leaderboard.mergeRuns(local, sharedRuns) : local;
  return rows.length > SHARED_RUNS_MAX ? rows.slice(0, SHARED_RUNS_MAX) : rows;
}
function updateLeaderboardSync() {
  if (!lbSyncEl) return;
  if (sharedBoardState === 'checking') lbSyncEl.textContent = 'LOADING SHARED LEDGER...';
  else if (sharedBoardState === 'local') lbSyncEl.textContent = (IB.Leaderboard && IB.Leaderboard.LOCAL_STATUS) || 'LOCAL BOARD · AUDIT MODE — NOT SHARED';
  else if (sharedBoardState === 'online') {
    const n = sharedBoardRows().length;
    lbSyncEl.textContent = 'SHARED ONLINE · ' + n + (n === 1 ? ' RUN' : ' RUNS');
  } else lbSyncEl.textContent = 'SHARED LEDGER UNAVAILABLE — SHOWING SAVED RUNS ON THIS DEVICE';
}
function paintSharedBoard() {
  if (game.boardOpen) {
    const top = lbScrollEl ? lbScrollEl.scrollTop : 0;
    renderRunBoard(game.boardHighlight, lbRenderedRows);
    if (lbScrollEl) lbScrollEl.scrollTop = top;
    // The victory ledger note depends on the merged rows, so refresh it too.
    if (game.boardOpen === 'victory' && typeof renderVictoryLedger === 'function') renderVictoryLedger(sharedBoardRows(), true);
  }
  updateLeaderboardSync();
}
function sharedBoardOffline() {
  sharedRuns = [];
  sharedBoardState = 'offline';
  paintSharedBoard();
}
function localBoardOnly() {
  sharedRuns = [];
  sharedBoardState = 'local';
  paintSharedBoard();
}
function beginSharedFetch(api) {
  if (!api || typeof api.fetchRuns !== 'function') return null;
  try {
    const pending = api.fetchRuns();
    return pending && typeof pending.then === 'function' ? pending : null;
  } catch (err) { return null; }
}
function refreshSharedBoard() {
  if (isLocalBoardMode()) { localBoardOnly(); return; }
  const seq = ++sharedFetchSeq;
  sharedBoardState = 'checking';
  updateLeaderboardSync();
  const pending = beginSharedFetch(IB.Leaderboard);
  if (!pending) { sharedBoardOffline(); return; }
  pending.then(function (list) {
    if (seq !== sharedFetchSeq) return;
    sharedRuns = cleanSharedRuns(list);
    sharedBoardState = 'online';
    paintSharedBoard();
  }).catch(function () {
    if (seq !== sharedFetchSeq) return;
    sharedBoardOffline();
  });
}
function addSharedRun(run) {
  const clean = cleanRun(run);
  if (!clean) return;
  const merged = (IB.Leaderboard && typeof IB.Leaderboard.mergeRuns === 'function')
    ? IB.Leaderboard.mergeRuns([clean], sharedRuns) : [clean].concat(sharedRuns);
  sharedRuns = merged.length > SHARED_RUNS_MAX ? merged.slice(0, SHARED_RUNS_MAX) : merged;
  if (sharedBoardState !== 'online' && sharedBoardState !== 'local') sharedBoardState = 'online';
  paintSharedBoard();
}
function submitLocalRun(run) {
  const clean = cleanRun(run);
  if (clean) addSharedRun(clean);
}
const DISCORD_SESSION_KEY = 'ironblood.discord.session';
const DISCORD_TOKEN_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
function discordTokenFresh(token) {
  if (typeof atob !== 'function') return true;
  try {
    let text = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    while (text.length % 4) text += '=';
    const data = JSON.parse(atob(text));
    return !(typeof data.exp === 'number' && data.exp <= Date.now());
  } catch (err) { return true; }
}
function readDiscordToken() {
  try {
    const token = localStorage.getItem(DISCORD_SESSION_KEY) || '';
    const valid = token.length <= 1200 && DISCORD_TOKEN_RE.test(token);
    return valid && discordTokenFresh(token) ? token : '';
  } catch (err) { return ''; }
}
function readStoredPendingRun() {
  try {
    const raw = localStorage.getItem(PENDING_RUN_KEY);
    return raw ? cleanRun(JSON.parse(raw)) : null;
  } catch (err) { return null; }
}
function writeStoredPendingRun(run) {
  try {
    if (run) localStorage.setItem(PENDING_RUN_KEY, JSON.stringify(run));
    else localStorage.removeItem(PENDING_RUN_KEY);
  } catch (err) { /* storage full or blocked: keep the in-memory copy */ }
}
function setPendingEndRun(run) {
  pendingEndRun = run;
  writeStoredPendingRun(run);
}
function writeDiscordToken(token) {
  try {
    if (token) localStorage.setItem(DISCORD_SESSION_KEY, token);
    else localStorage.removeItem(DISCORD_SESSION_KEY);
    return true;
  } catch (err) { return false; }
}
function leaderboardSignInNotice() {
  if (pendingEndRun) writeStoredPendingRun(pendingEndRun);
  if (typeof flashGameNotice === 'function') flashGameNotice('SIGN IN WITH DISCORD TO POST A SCORE TO THE SHARED LEDGER.');
}
function pendingRunMatches(run) {
  return !pendingEndRun || !run || pendingEndRun.id === run.id;
}
function endRunBoardKey(run) {
  return run && run.id ? String(run.id) : '';
}
function beginEndRunSubmit(run) {
  const rid = endRunBoardKey(run);
  if (rid && endRunSubmitInFlight === rid) return false;
  if (rid) endRunSubmitInFlight = rid;
  return true;
}
function clearEndRunSubmit(run) {
  const rid = endRunBoardKey(run);
  if (rid && endRunSubmitInFlight === rid) endRunSubmitInFlight = null;
}
function endRunSubmitPending(run) {
  const rid = endRunBoardKey(run);
  return !!rid && endRunSubmitInFlight === rid;
}
function endRunSubmitFailed(run, err) {
  clearEndRunSubmit(run);
  if (!pendingRunMatches(run)) return;
  if (err && err.code === 'discord_sign_in_required') { pendingEndRun = run; writeStoredPendingRun(run); showEndSignInPrompt(true); return; }
  setPendingEndRun(run);
  if (typeof flashGameNotice === 'function') flashGameNotice('SHARED LEDGER UNAVAILABLE — THIS RUN IS SAVED ON THIS DEVICE.');
}
function finishSharedSubmit(saved, run) {
  clearEndRunSubmit(run);
  endRunSignInPrompt = false;
  if (pendingRunMatches(run)) setPendingEndRun(null);
  addSharedRun(saved || run);
  // Reload the full board so a run posted while offline (or after a failed
  // boot fetch) brings the other shared runs and the real count back too.
  refreshSharedBoard();
  if (typeof syncSignInPrompts === 'function') syncSignInPrompts();
}
function submitRemoteRun(run, api) {
  // Write the run to the pending slot before the request starts, so a reload
  // while the post is in flight still retries the same run id on boot.
  if (!beginEndRunSubmit(run)) return false;
  setPendingEndRun(run);
  let pending;
  try { pending = api.submitRun(run, { token: readDiscordToken() }); } catch (err) { endRunSubmitFailed(run, err); return false; }
  if (!pending || typeof pending.then !== 'function') { endRunSubmitFailed(run, null); return false; }
  pending.then(function (saved) { finishSharedSubmit(saved, run); }).catch(function (err) { endRunSubmitFailed(run, err); });
  return true;
}
function submitSharedRun(run) {
  const api = IB.Leaderboard;
  if (!api || typeof api.submitRun !== 'function') return;
  if (isLocalBoardMode()) { submitLocalRun(run); return; }
  if (!save.discordId || !readDiscordToken()) { pendingEndRun = run; showEndSignInPrompt(false); return; }
  submitRemoteRun(run, api);
}
function submitPendingEndRun() {
  const run = pendingEndRun;
  if (!run) return false;
  // A retry posts the same run id; the Worker upserts, so it cannot duplicate.
  // Never start a second retry while that same run is already in flight
  // (the victory board opens right after endGame starts the first post).
  if (endRunSubmitPending(run)) return false;
  const api = IB.Leaderboard;
  if (!api || typeof api.submitRun !== 'function' || isLocalBoardMode()) return false;
  if (!save.discordId || !readDiscordToken()) return false;
  setPendingEndRun(null);
  submitRemoteRun(run, api);
  return true;
}

const game = {
  state: 'menu',
  time: 0, realT: 0, runTime: 0,
  roundIndex: 0,
  cycle: save.cycle,
  practice: null,
  arena: 0, arenaT: 0, arenaNext: 0, fissureFlip: 0, arenaFxT: 0,
  arenaIntroActive: false, arenaIntroT: 0, arenaIntroLast: -1,
  score: 0, best: Math.max(loadBest(), save.bestScore),
  kills: 0, combo: 0, comboTimer: 0, maxCombo: 0,
  hitstop: 0, shake: 0, redFlash: 0, blockFlash: 0,
  banner: null, bannerQueue: [], endInfo: null, boardOpen: null, boardHighlight: null, lobbyRoster: [],
  allDownT: 0,
  difficulty: save.difficulty,
  stageActive: false, stageTotal: 0, stageKilled: 0, stageClearT: 0, pickupT: 0, stageWave: 0,
  stageRespawnsLeft: 0, stageScheduledLeft: 0, stageSpawnSeq: 0, pendingStageWave: 0,
  upgradeChoices: [], upgradeKind: '', upgradeAt: 0,
  damage: emptyBoard(), fightDamage: emptyBoard(), fightBoard: null
};

// net.mode: 'solo' | 'host' | 'guest'
const net = {
  mode: 'solo', code: null, peer: null, conns: new Map(), conn: null,
  myId: 0, hostId: null, status: 'offline', welcome: false,
  joinAttempts: 0, hostTries: 0, retryTimer: null, timeoutTimer: null, closeTimers: new Set(),
  lastSnapAt: 0, lastInputAt: 0, dashRequest: false,
  structSig: '', lastFullSnapAt: 0, lastInputSig: '', lastInputSentAt: 0,
  snapSeq: 0, lastSnapSeq: 0, inputSeq: 0,
  ackSupported: false, lastAckedInputSeq: 0, lastInputSentSeq: 0, inputUnackedSince: 0,
  pvp: false, modeId: 'pve', lastHostSeenAt: 0, hostRunLocked: false, pickerBeatAt: 0
};
let lastJoinCode = null;
let lastJoinClass = null;
/* PvP room modes reuse the same host-authoritative netcode. 1v1 is the
   original two-player duel; 2v2 and ffa (1v1v1v1) add two more fighters. */
const PVP_MODES = {
  '1v1': {
    id: '1v1', label: '1V1', players: 2, title: 'PVP DUEL 1V1', kicker: 'TWO ENTER · ONE LEAVES',
    startLabel: 'START THE DUEL', introKicker: 'PVP DUEL · 1V1', introSub: 'DROP YOUR RIVAL TO WIN THE ROUND',
    hint: 'Send this link to your rival. Two fighters enter, one walks away.<br><span>Normal class attacks, charge, block and dash. First to fall loses the round.</span>'
  },
  '2v2': {
    id: '2v2', label: '2V2', players: 4, title: 'PVP TEAMS 2V2', kicker: 'TWO TEAMS · TWO VIKINGS EACH',
    startLabel: 'START THE MATCH', introKicker: 'PVP · 2V2', introSub: 'BREAK THE OTHER TEAM TO WIN THE ROUND',
    hint: 'Send this link to your team and rivals. Four fighters, two teams of two.<br><span>No friendly fire. Clear the other team to win the round.</span>'
  },
  ffa: {
    id: 'ffa', label: '1V1V1V1', players: 4, title: 'PVP FREE-FOR-ALL', kicker: 'FOUR VIKINGS · ONE SURVIVOR',
    startLabel: 'START THE BRAWL', introKicker: 'PVP · 1V1V1V1', introSub: 'LAST VIKING STANDING WINS',
    hint: 'Send this link to your rivals. Four fighters enter, one walks away.<br><span>Every Viking fights alone. Last player standing wins the round.</span>'
  }
};
const PVP_MODE_IDS = ['1v1', 'ffa', '2v2'];
function normalizePvpMode(id) {
  return Object.prototype.hasOwnProperty.call(PVP_MODES, id) ? id : '1v1';
}
function pvpModeId() { return normalizePvpMode(net.modeId); }
function pvpModeInfo() { return PVP_MODES[pvpModeId()]; }
function pvpRequiredPlayers() { return pvpModeInfo().players; }
function maxPlayers() { return net.pvp ? pvpRequiredPlayers() : MAX_PLAYERS; }
/** True when the host may start the lobby: PvP modes wait for a full room. */
function lobbyStartAllowed(isHost, count) {
  if (!isHost || net.status !== 'ready') return false;
  if (!net.pvp) return true;
  return count >= pvpRequiredPlayers();
}
/** Plain lobby status line with the room count and how many players are still needed. */
function pvpLobbyStatus(n, guest) {
  const mode = pvpModeInfo();
  if (n >= mode.players) {
    if (guest) return ['Room full. Waiting for the host to start...', 'ok'];
    return [`Room full (${n} / ${mode.players}). Press Start when ready.`, 'ok'];
  }
  return [`Waiting for players: ${n} / ${mode.players}. Need ${mode.players - n} more to start.`, ''];
}

let players = [];
let boss = null;
let enemies = [];
let pickups = [];
let particles = [];
let projectiles = [];
/* Passive boons: fixed pools for homing projectiles and one damage zone per
   player. Zones are rebuilt from the players on the host and mirrored from
   the snapshot on guests. */
let passiveProjectiles = [];
let passiveZones = [];
const passiveProjPool = [];
let passiveTickActive = false, passiveClearPending = false;
const PASSIVE_PROJ_MAX = 32, PASSIVE_ZONE_MAX = 8, PASSIVE_HIT_R = 16 * FIGHTER_SCALE, PASSIVE_DRAW_LIFT = 52 * FIGHTER_SCALE, PASSIVE_ZONE_GY = 0.40;
const PASSIVE_PROJ_SPEED = { skaldsEdge: 560, gungnirsShade: 610, dancingAxe: 500, fenrirsFang: 590 };
let telegraphs = [];
let rings = [];
let texts = [];
let afterimages = [];
let netFx = [];
let bursts = [];

const input = {
  keys: new Set(),
  mx: W / 2, my: H / 2,
  mouseDown: false, mouseMovedAt: -1e9,
  touchMoveX: 0, touchMoveY: 0, touchAttack: false,
  mouseBlock: false, touchBlock: false
};
const touchPointerIds = { axe: null, block: null };

const hudCache = { hp: -1, boss: -1, score: -1, best: -1, combo: -1, mult: -1, name: '', low: null, party: '', trial: '', boons: '', bossName: '', cycle: '', boonHint: '', diff: '', combat: '' };

/* ------------------------------------------------------------
   HELPERS
   ------------------------------------------------------------ */
const isGuest = () => net.mode === 'guest';
const isOnline = () => net.mode === 'host' || net.mode === 'guest';

function getLocalPlayer() {
  if (!players.length) return null;
  if (net.mode !== 'guest') return players[0];
  for (const p of players) if (p.netId === net.myId) return p;
  return players[0];
}
function alivePlayers() { return players.filter(p => !p.dead); }
/** True when at least one player is alive. No array allocation. */
function anyAlive() { for (const p of players) if (!p.dead) return true; return false; }
function randomAlive() {
  let n = 0;
  for (const p of players) if (!p.dead) n++;
  if (!n) return null;
  let k = Math.floor(Math.random() * n);
  for (const p of players) {
    if (p.dead) continue;
    if (k-- === 0) return p;
  }
  return null;
}
function nearestAlive(x, y) {
  let best = null, bd = 1e9;
  for (const p of players) {
    if (p.dead) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

const comboMult = () => Math.min(5, 1 + Math.floor(game.combo / 4));
const isBossAlive = () => boss && boss.state !== 'dying';

function partyFactor(n) { return 1 + 0.65 * (Math.max(1, n) - 1); }
function scaledBossHp(base, n) { return Math.round(base * partyFactor(n)); }
function partyFactorText(n) { return String(Math.round(partyFactor(n) * 100) / 100); }
// Boss attack damage grows with the boss order number, the cycle and the
// transformed (phase 2) damage-output bump.
function bossTransformOutMul(b) { return bossTfActive(b) ? BOSS_TRANSFORM_DMG_MUL : 1; }
function bd(b, base) { return Math.max(1, Math.round(base * ((b && b.dmgMul) || 1) * bossTransformOutMul(b))); }
function arenaForBoss(index) { return (BOSSES[index] && BOSSES[index].arena) || 0; }

/* ---- boss attack hit bursts drawn with pixel-art sprites (js/fxart.js) ---- */
function spawnBurst(id, x, y, opts) {
  opts = opts || {};
  const sh = IB.BossFx && IB.BossFx.sheet(id);
  if (!sh) return;
  const dur = opts.dur || (sh.frames / sh.fps) + .08;
  bursts.push({ id, x, y, age: 0, dur, scale: opts.scale || 1.6, rot: opts.rot || 0, color: opts.color || null });
  if (bursts.length > 40) bursts.shift();
}
const TELEGRAPH_BURST = {
  explosion: (r) => ({ id: 'explosion', scale: Math.min(4.2, Math.max(1.6, r / 32)) }),
  rock: (r) => ({ id: 'rocks', scale: Math.max(1.5, r / 30) }),
  rocks: (r) => ({ id: 'rocks', scale: Math.max(1.5, r / 30) }),
  spike: (r) => ({ id: 'earth_spike', scale: Math.max(1.7, r / 28) }),
  geyser: (r) => ({ id: 'geyser', scale: Math.max(1.7, r / 26) }),
  wind: () => ({ id: 'wind', scale: 2.8 }),
  spear: (r) => ({ id: 'explosion', scale: Math.max(1.5, r / 34) }),
  lightning: (r) => ({ id: 'lightning', scale: Math.max(1.35, Math.min(2.6, r / 46)) }),
  darkbolt: (r) => ({ id: 'darkbolt', scale: Math.max(1.45, Math.min(2.8, r / 42)) })
};
function spawnTelegraphBurst(fx, x, y, r, color) {
  if (!IB.BossFx) return;
  const pick = (TELEGRAPH_BURST[fx] || TELEGRAPH_BURST.explosion)(r);
  spawnBurst(pick.id, x, y, { scale: pick.scale, color });
}
function updateBursts(dt) {
  let w = 0;
  for (let i = 0; i < bursts.length; i++) {
    const b = bursts[i];
    b.age += dt;
    if (b.age < b.dur) bursts[w++] = b;
  }
  bursts.length = w;
}

/* ---- damage tracking for the end-of-run leaderboard ---- */
function emptyBoard() { return { players: {}, enemies: {}, env: {} }; }
function boardEnsure(board, cat, key, name, color) {
  if (!board || !board[cat]) return null;
  if (!board[cat][key]) board[cat][key] = { name, color: color || null, amount: 0 };
  return board[cat][key];
}
function boardAdd(board, cat, key, name, color, amount) {
  if (!board || !(amount > 0)) return;
  const e = boardEnsure(board, cat, key, name, color);
  if (e) { e.name = name || e.name; e.amount += amount; }
}
function recordPlayerDamage(p, amount) {
  if (!p || !(amount > 0)) return;
  const key = String(p.netId);
  boardAdd(game.damage, 'players', key, p.name, p.color, amount);
  boardAdd(game.fightDamage, 'players', key, p.name, p.color, amount);
}
function currentDamageSource() {
  if (boss) return { cat: 'enemies', key: boss.key, name: boss.name, color: boss.color };
  return { cat: 'env', key: 'arena', name: 'THE ARENA', color: '#8d8476' };
}
function recordSourceDamage(src, amount) {
  if (!(amount > 0)) return;
  const s = src || currentDamageSource();
  boardAdd(game.damage, s.cat, s.key, s.name, s.color, amount);
  boardAdd(game.fightDamage, s.cat, s.key, s.name, s.color, amount);
}
function pushLeaderboardRows(rows, cat, g) {
  if (!g) return;
  for (const key of Object.keys(g)) {
    const e = g[key];
    rows.push({ kind: cat, name: e.name || key, color: e.color || null, amount: Math.round(e.amount || 0) });
  }
}
function finishLeaderboardRows(rows) {
  rows.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  // Only sources that actually dealt damage make the board.
  const shown = rows.filter(r => r.amount > 0);
  const total = shown.reduce((s, r) => s + r.amount, 0);
  for (const r of shown) r.share = total > 0 ? r.amount / total : 0;
  return { rows: shown, total };
}
function leaderboardRows(board) {
  const rows = [];
  for (const cat of ['players', 'enemies', 'env']) pushLeaderboardRows(rows, cat, board && board[cat]);
  return finishLeaderboardRows(rows);
}

function clampPointToArena(x, y, margin) {
  const rx = ARENA.rx - margin, ry = ARENA.ry - margin * .72;
  const nx = (x - ARENA.cx) / rx, ny = (y - ARENA.cy) / ry;
  const l = Math.hypot(nx, ny);
  if (l > 1) return { x: ARENA.cx + nx / l * rx, y: ARENA.cy + ny / l * ry, hit: true };
  return { x, y, hit: false };
}
function clampObjToArena(obj, margin) {
  const rx = ARENA.rx - margin, ry = ARENA.ry - margin * .72;
  const nx = (obj.x - ARENA.cx) / rx, ny = (obj.y - ARENA.cy) / ry;
  const l = Math.hypot(nx, ny);
  if (l <= 1) return false;
  obj.x = ARENA.cx + nx / l * rx;
  obj.y = ARENA.cy + ny / l * ry;
  return true;
}
/* ---- attack areas match their ground indicators exactly ----
   Each test uses the player's foot point (p.x, p.y) and the exact shape
   drawn by Art.drawTelegraph / Art.drawRing. No extra margin is added, so a
   player standing outside the indicator takes no damage. */
/* Ground hit tests are pure geometry and live in js/core.js (unit tested).
   Each test uses the player's foot point (p.x, p.y) and the exact shape
   drawn by Art.drawTelegraph / Art.drawRing. No extra margin is added, so a
   player standing outside the indicator takes no damage. */
const inGroundCircle = Core.inCircle;
const inGroundCone = Core.inFloorCone;
const inGroundRing = Core.inRing;
// Attack lines store a floor-plane unit direction {x, y}; hit tests and markers
// both use the same floor azimuth.
function floorDirAngle(dir) {
  if (dir && typeof dir === 'object') return Math.atan2(Number(dir.y) || 0, Number(dir.x) || 0);
  return Number(dir) || 0;
}
const inGroundLine = (px, py, x, y, dir, length, width) => Core.inFloorLine(px, py, x, y, floorDirAngle(dir), length, width);
// Screen offset of a floor-plane step: x uses the azimuth, y is squashed by GYS.
function floorOffset(angle, dist) { return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist * GYS }; }
// Floor-plane azimuth from (x, y) to (tx, ty), measured on the squashed arena.
function floorAim(x, y, tx, ty) { return Core.screenToFloorAngle(tx - x, ty - y); }
function floorDist(x, y, tx, ty) { return Math.hypot(tx - x, (ty - y) / GYS); }

/* ------------------------------------------------------------
   FACTORIES
   ------------------------------------------------------------ */
function safeSpawnSlot(slot) {
  const n = SPAWN_POINTS.length;
  return Math.max(0, Math.min(n - 1, Math.floor(finiteOr(slot, 0))));
}
function createPlayer(netId, slot, isLocal, classId) {
  slot = safeSpawnSlot(slot);
  const fallback = CLASSES[(((slot | 0) % CLASSES.length) + CLASSES.length) % CLASSES.length];
  const cls = (classId && CLASS_BY_ID[classId]) || fallback;
  const pal = PALETTES[cls.palette] || PALETTES[0];
  const wp = WEAPONS[cls.weapon] || WEAPONS.unarmed;
  const ownName = isLocal ? (save.name || cls.name) : cls.name;
  return {
    netId, slot, classId: cls.id, name: ownName, title: cls.role, color: pal.accent, palette: pal.art, weapon: wp,
    isLocal: !!isLocal, netIsRemote: !isLocal,
    upgrades: [], boonUpgrades: [], stats: statsFor([], cls.id), upgradePick: null, upgradeChoices: null, counterT: 0,
    passiveProjT: 0, passiveZoneT: 0, passiveZonePulse: 0, passiveZoneView: null,
    meleeHits: 0, elemHits: 0, firedSurges: [], doomT: 0, hideBlockCd: 0, bulwarkUsed: false, dashHitIds: {},
    boonsSeen: [], boonsPicked: [],
    x: SPAWN_POINTS[slot][0], y: SPAWN_POINTS[slot][1], knockX: 0, knockY: 0,
    hp: 100 + (statsFor([], cls.id).hp || 0), maxHp: 100 + (statsFor([], cls.id).hp || 0), r: 20 * FIGHTER_SCALE,
    aimAngle: -Math.PI / 2, aimX: 0, aimY: -1, faceX: 1, faceAng: 0,
    walkT: 0, moving: false, slideX: 0, slideY: 0,
    attack: null, comboIndex: 0, lastAttackEnd: -10, queued: false,
    stam: STAM_MAX, stamDelay: 0, charging: false, chargeT: 0, chargeHoldT: 0, chargeReadyT: 0, chargeExpiredHold: false, tapQueued: 0,
    chargeReadyFired: false, chargeReadyFlashAt: -1,
    blocking: false, blockT: 0, blockHitT: 0, blockBroken: false,
    dashT: 0, dashCd: 0, dashDir: { x: 0, y: -1 }, ghostT: 0,
    hurtInvuln: 0, dead: false, deathT: 0, flashT: 0,
    netMove: { x: 0, y: 0 }, netAim: -Math.PI / 2, netAtk: false, netPrevAtk: false, netBlk: false, netDash: false
  };
}

/* ------------------------------------------------------------
   STAGE FOES + HEALTH PICKUPS
   ------------------------------------------------------------ */
let nextEnemyId = 1;
let nextPickupId = 1;
function enemySetForIndex(index) {
  const i = clamp(Math.round(Number(index) || 0), 0, ENEMY_SETS.length - 1);
  return ENEMY_SETS[i] || ENEMY_SETS[0];
}
function enemyStageTier(index) {
  const i = clamp(Math.round(Number(index) || 0), 0, ENEMY_SETS.length - 1);
  return { hp: 1 + .075 * i, dmg: 1 + .055 * i, speed: 1 + .02 * i };
}
function enemyStatScales(set, tier, cyc, party, diff, spec) {
  const hpScale = (set.hpMul || 1) * tier.hp * (1 + .22 * (cyc - 1)) * (1 + .18 * (party - 1)) * diff.hpMul * spec.hpMul;
  const dmgScale = (set.dmgMul || 1) * tier.dmg * (1 + .14 * (cyc - 1)) * diff.dmgMul * spec.dmgMul;
  const speedScale = (set.speedMul || 1) * tier.speed * (1 + .05 * (cyc - 1)) * diff.speedMul * spec.speedMul;
  return { hp: hpScale, dmg: dmgScale, speed: speedScale };
}
function enemyOptionalStats(base) {
  return {
    meleeR: base.meleeR || 56,
    rangeMin: base.rangeMin || 0, rangeMax: base.rangeMax || 0,
    projSpeed: base.projSpeed || 0, shotRange: base.shotRange || 0
  };
}
function enemyStatsFor(kind, index, cycle, partySize, difficultyId, wave) {
  const base = kind === 'ranged' ? ENEMY_BASE.ranged : ENEMY_BASE.melee;
  const set = enemySetForIndex(index);
  const diff = difficultyFor(difficultyId || game.difficulty || save.difficulty);
  const cyc = Math.max(1, cycle || 1);
  const party = Math.max(1, partySize || 1);
  const tier = enemyStageTier(index);
  const spec = Core.stageWaveSpec(cyc, party, wave, index);
  const sc = enemyStatScales(set, tier, cyc, party, diff, spec);
  const pace = diff.castMul;
  const opt = enemyOptionalStats(base);
  return {
    hp: Math.max(1, Math.round(base.hp * sc.hp)), dmg: Math.max(1, Math.round(base.dmg * sc.dmg)),
    speed: base.speed * sc.speed, r: base.r * FIGHTER_SCALE, meleeR: opt.meleeR * FIGHTER_SCALE,
    windup: base.windup * pace * spec.windupMul, recover: base.recover * pace * spec.recoverMul,
    rangeMin: opt.rangeMin * FIGHTER_SCALE, rangeMax: opt.rangeMax * FIGHTER_SCALE, projSpeed: opt.projSpeed, shotRange: opt.shotRange * FIGHTER_SCALE
  };
}
function enemyVisualParts(kind, setIndex, wave) {
  const ranged = kind === 'ranged';
  const idx = clamp(setIndex == null ? (game.roundIndex || 0) : Math.round(setIndex), 0, ENEMY_SETS.length - 1);
  const set = enemySetForIndex(idx);
  const typeDef = ranged ? set.ranged : set.melee;
  const stats = enemyStatsFor(ranged ? 'ranged' : 'melee', idx, game.cycle || 1, players.length || 1, game.difficulty, wave);
  return { ranged, idx, set, typeDef, stats };
}
function enemyVisualLook(typeDef, set) {
  return {
    color: typeDef.color || set.accent || '#ff8a3d',
    dark: typeDef.dark || '#5a3a24',
    shotY: typeDef.shotY || 46,
    shotFx: typeDef.shot || 'spell_orb'
  };
}
function enemyVisualOrbit(seed) {
  return (Math.floor(seed * 3.7) % 2) ? -1 : 1;
}
function createEnemyVisual(kind, x, y, seed, setIndex, wave) {
  const parts = enemyVisualParts(kind, setIndex, wave);
  const typeDef = parts.typeDef, stats = parts.stats;
  const look = enemyVisualLook(typeDef, parts.set);
  const s = seed == null ? rand(0, 6) : seed;
  return {
    id: nextEnemyId++, kind: parts.ranged ? 'ranged' : 'melee', name: typeDef.name, art: typeDef.art,
    setIndex: parts.idx, color: look.color, dark: look.dark, shotY: look.shotY,
    shotFx: look.shotFx,
    x, y, r: stats.r, hp: stats.hp, maxHp: stats.hp, faceX: 1, state: 'idle', stateT: 0, windup: stats.windup, recover: stats.recover,
    spawnT: 0, staggerT: 0, pushX: 0, pushY: 0,
    walkT: 0, moving: false, flashT: 0, seed: s, meleeR: stats.meleeR, speed: stats.speed, dmg: stats.dmg,
    rangeMin: stats.rangeMin, rangeMax: stats.rangeMax, projSpeed: stats.projSpeed, shotRange: stats.shotRange, cd: 0, attackTg: null,
    orbit: enemyVisualOrbit(s)
  };
}
function createEnemy(kind, x, y, index, seed, wave) {
  const e = createEnemyVisual(kind, x, y, seed, index, wave);
  const spec = Core.stageWaveSpec(game.cycle || 1, players.length || 1, wave, index);
  e.gapMul = spec.gapMul;
  e.cd = rand(.35, .95) * spec.gapMul;
  return e;
}
function stageEnemySpot(i) {
  return stageSpawnPlan[i];
}
let stageSpawnPlan = [];
/** Body radii in spawn order: ranged foes are slightly smaller than melee foes. */
function stageSpawnRadii(count, rangedCount) {
  const radii = [];
  for (let i = 0; i < count; i++) radii.push(i < rangedCount ? ENEMY_BASE.ranged.r : ENEMY_BASE.melee.r);
  return radii;
}
/** Standing ward stones and grave slabs inside the Storm-Howe floor. */
function stageSpawnObstacles() {
  if (game.arena !== 4) return [];
  const env = IB.ENV || {};
  const stones = (env.stormstones || []).map((s) => ({ x: s.x, y: s.y, r: 34 }));
  const slabs = [[468, 566], [806, 592], [612, 620]].map((p) => ({ x: p[0], y: p[1], r: 18 }));
  return stones.concat(slabs);
}
/** Plan the whole wave once at spawn time, away from every player, obstacle and live blocker. */
function planStageSpawns(count, rangedCount, blockers) {
  return Core.placeStageSpawns({
    arena: ARENA, players, radii: stageSpawnRadii(count, rangedCount),
    obstacles: stageSpawnObstacles(), blockers: blockers || [], minPlayerDist: 150, gap: 24, tries: 48, random: Math.random
  });
}
function spawnStageEnemies(index, wave) {
  if (game.arenaIntroActive) return;
  enemies = [];
  const wv = Core.stageWaveIndex(wave);
  game.stageWave = wv;
  const spec = Core.stageWaveSpec(game.cycle || 1, players.length || 1, wv, index);
  const count = spec.count;
  const rangedCount = spec.rangedCount;
  stageSpawnPlan = planStageSpawns(count, rangedCount);
  for (let i = 0; i < count; i++) {
    const spot = stageEnemySpot(i);
    const kind = i < rangedCount ? 'ranged' : 'melee';
    // The hard wave uses the same boss-themed enemy set as the normal wave.
    const e = createEnemy(kind, spot.x, spot.y, index, null, wv);
    e.cd = (rand(.35, .9) + i * .18) * spec.gapMul;
    e.spawnT = -0.05 * i; // quick one-after-another entrance
    enemies.push(e);
  }
  game.stageTotal = enemies.length;
  game.stageKilled = 0;
  game.stageRespawnsLeft = spec.respawnCap;
  game.stageScheduledLeft = spec.scheduled;
  game.stageSpawnSeq = 0;
}
function stageWaveIdNow() { return Core.stageWaveIndex(game.stageWave); }
function stageSpawnBlockers() { return enemies.filter(Boolean).map(o => ({ x: o.x, y: o.y, r: o.r || 22 })); }
function stageScheduledKind() { const seq = game.stageSpawnSeq || 0; return seq % 3 === 0 ? 'ranged' : 'melee'; }
function stageScheduledSpec() { return Core.stageWaveSpec(game.cycle || 1, players.length || 1, stageWaveIdNow(), game.roundIndex); }
function stageScheduledAllowed() {
  return stageSpawnAllowed();
}
function spawnStageScheduledFoe() {
  if (!stageSpawnAllowed()) return null;
  const kind = stageScheduledKind();
  const pts = planStageSpawns(1, kind === 'ranged' ? 1 : 0, stageSpawnBlockers());
  const spot = pts[0] || { x: ARENA.cx, y: ARENA.cy };
  const spec = stageScheduledSpec();
  const e = createEnemy(kind, spot.x, spot.y, game.roundIndex, null, stageWaveIdNow());
  e.spawnT = -.35; e.cd = rand(.4, .9); e.gapMul = spec.gapMul;
  enemies.push(e);
  // Timed reinforcements spend the scheduled pool first; after it is empty
  // the same timer spends the replacement quota at the same pace and gap.
  if ((game.stageScheduledLeft || 0) > 0) game.stageScheduledLeft = Math.max(0, game.stageScheduledLeft - 1);
  else game.stageRespawnsLeft = Math.max(0, (game.stageRespawnsLeft || 0) - 1);
  game.stageSpawnSeq = (game.stageSpawnSeq || 0) + 1;
  game.stageTotal += 1;
  addFloating(spot.x, Math.max(200, spot.y - 124), 'REINFORCEMENT', '#ffb066', 22, 800, .8);
  return e;
}
function stageSpawnQuotaLeft() { return (game.stageScheduledLeft || 0) + (game.stageRespawnsLeft || 0); }
function stageSpawnAllowed() {
  if (!game.stageActive) return false;
  if (stageSpawnQuotaLeft() <= 0) return false;
  return !(typeof net !== 'undefined' && (net.pvp || net.mode === 'guest'));
}
function enemyStartMelee(e, tgt) {
  e.state = 'wind'; e.stateT = 0; e.moving = false;
  e.cd = e.windup + e.recover + rand(.16, .4) * (e.gapMul || 1);
  const dx = tgt.x - e.x, dy = tgt.y - e.y;
  e.faceX = dx < 0 ? -1 : 1;
  // Aim on the floor plane, then step to the reach point along the same axis.
  const ang = floorAim(e.x, e.y, tgt.x, tgt.y);
  const reach = Math.min(floorDist(e.x, e.y, tgt.x, tgt.y), 54 * FIGHTER_SCALE);
  const off = floorOffset(ang, reach);
  const pt = clampPointToArena(e.x + off.x, e.y + off.y, 28);
  e.attackTg = addGroundHit(pt.x, pt.y, e.meleeR / FIGHTER_SCALE, e.windup, e.dmg, e.color || '#ff8a3d', { force: .65, fx: 'explosion', src: STAGE_FOE_SRC });
  const startSlow = typeof enemyActionSlow === 'function' ? enemyActionSlow(e) : 1;
  if (startSlow < 1) e.attackTg.delay = e.attackTg.t + e.windup / Math.max(.05, startSlow);
}
function enemyStartShot(e, tgt) {
  e.state = 'wind'; e.stateT = 0; e.moving = false;
  e.cd = e.windup + e.recover + rand(.22, .5) * (e.gapMul || 1);
  const dx = tgt.x - e.x, dy = tgt.y - e.y;
  e.faceX = dx < 0 ? -1 : 1;
}
function enemyFireShot(e) {
  const tgt = nearestAlive(e.x, e.y);
  if (!tgt) return;
  // Ranged foes shoot from their feet along the floor-plane aim angle.
  const ox = e.x, oy = e.y;
  const ang = floorAim(ox, oy, tgt.x, tgt.y), off = floorOffset(ang, 18 * FIGHTER_SCALE);
  projectiles.push({
    kind: 'ember', fx: e.shotFx || 'spell_orb', x: ox + off.x, y: oy + off.y, ang,
    vx: Math.cos(ang) * e.projSpeed, vy: Math.sin(ang) * e.projSpeed * GYS, r: 9 * FIGHTER_SCALE, damage: e.dmg,
    color: e.color || '#ffd38a', dark: e.dark || '#5a4028', life: 4.2, age: 0, trail: [], seed: rand(0, 6), src: STAGE_FOE_SRC
  });
  emberBurst(ox, oy, e.color || '#e8e0b0', 5, 160);
}
const enemySteer = { x: 0, y: 0 };

function tickEnemyTimers(e, dt) {
  e.flashT = Math.max(0, e.flashT - dt);
  if (e.cd > 0) e.cd -= dt;
}

function advanceEnemySpawn(e, dt) {
  if (e.spawnT >= ENEMY_SPAWN_T * Math.max(.05, tuneNum('spawn.timing', 1))) return false;
  // Clawing out of the ground: harmless and does not act yet. Its first-attack
  // timer still ticks, so the first strike lands at about the old time.
  const was = e.spawnT;
  e.spawnT += dt;
  e.moving = false;
  if (was < 0 && e.spawnT >= 0) enemyErupt(e);
  return true;
}

function handleEnemyWind(e) {
  e.moving = false;
  if (e.stateT < e.windup) return;
  if (e.kind === 'ranged') enemyFireShot(e);
  e.attackTg = null;
  e.state = 'recover'; e.stateT = 0;
}

function handleEnemyRecover(e) {
  e.moving = false;
  if (e.stateT >= e.recover) { e.state = 'idle'; e.stateT = 0; }
}

function steerMeleeEnemy(e, nx, ny, d, tgt) {
  if (e.cd <= 0 && d <= e.meleeR + 8) {
    enemyStartMelee(e, tgt);
    return;
  }
  const dir = e.orbit || 1;
  if (d > e.meleeR - 2) {
    // Curve in around the target, so packs flank instead of lining up.
    const bend = dir * Math.sin((game.time + e.seed) * .85 + e.seed) * .55;
    enemySteer.x = nx - ny * bend; enemySteer.y = ny + nx * bend;
    if (d > 260) { enemySteer.x += nx * .25; enemySteer.y += ny * .25; }
    return;
  }
  // Stalk and circle while the next strike is prepared: no passive standing.
  const radial = clamp((d - (e.meleeR + 20)) / 34, -1, 1);
  enemySteer.x = -ny * dir * .95 + nx * radial * .75;
  enemySteer.y = nx * dir * .95 + ny * radial * .75;
}

function fillRangedSteer(e, nx, ny, d, minR, maxR) {
  const dir = Math.sin((game.time + e.seed) * .55 + e.seed * 2.1) >= 0 ? 1 : -1;
  if (d < minR) {
    // Backpedal fast when crowded and slide sideways along the arena edge.
    const back = d < minR * .55 ? 1.25 : 1;
    enemySteer.x = -nx * back - ny * dir * .6; enemySteer.y = -ny * back + nx * dir * .6;
    return;
  }
  if (d > maxR) {
    enemySteer.x = nx - ny * dir * .4; enemySteer.y = ny + nx * dir * .4;
    return;
  }
  // Circle at range inside the band and keep drifting between shots.
  const band = clamp((d - (minR + maxR) * .5) / ((maxR - minR) * .5 || 1), -1, 1);
  enemySteer.x = -ny * dir - nx * band * .35; enemySteer.y = nx * dir - ny * band * .35;
}

function steerRangedEnemy(e, nx, ny, d, tgt) {
  const minR = e.rangeMin || 210, maxR = e.rangeMax || 360;
  fillRangedSteer(e, nx, ny, d, minR, maxR);
  if (e.cd <= 0 && d < (e.shotRange || 560)) enemyStartShot(e, tgt);
}

function moveEnemyBySteer(e, dt) {
  if (e.state !== 'idle') return;
  const mx = enemySteer.x, my = enemySteer.y;
  const ml = Math.hypot(mx, my);
  if (ml <= .001) { e.moving = false; return; }
  e.x += mx / ml * e.speed * dt; e.y += my / ml * e.speed * dt;
  e.walkT += dt; e.moving = true;
}

function updateEnemyCombat(e, tgt, dt) {
  const dx = tgt.x - e.x, dy = tgt.y - e.y, d = Math.hypot(dx, dy) || 1;
  if (e.state === 'wind') { handleEnemyWind(e); return; }
  if (e.state === 'recover') { handleEnemyRecover(e); return; }
  e.faceX = dx < 0 ? -1 : 1;
  const nx = dx / d, ny = dy / d;
  enemySteer.x = 0; enemySteer.y = 0;
  if (e.kind === 'melee') steerMeleeEnemy(e, nx, ny, d, tgt);
  else steerRangedEnemy(e, nx, ny, d, tgt);
  moveEnemyBySteer(e, dt);
}

function separateEnemy(e, dt) {
  // Keep foes from stacking on each other.
  for (const o of enemies) {
    if (o === e) continue;
    const sx = e.x - o.x, sy = (e.y - o.y) / .7, sd = Math.hypot(sx, sy) || 1;
    if (sd < 56) { const push = (56 - sd) / 56 * 78 * dt; e.x += sx / sd * push; e.y += sy / sd * push * .7; }
  }
}

function syncEnemyAttackDelay(e, frame) {
  if (!e.attackTg || e.attackTg.dead || e.state !== 'wind') return;
  e.attackTg.delay = e.attackTg.t + Math.max(0, e.windup - e.stateT) / Math.max(.05, frame.slow);
}
function updateEnemy(e, dt) {
  const frame = typeof enemyElementFrame === 'function' ? enemyElementFrame(e, dt) : { dead: false, stopped: false, slow: 1, cdSlow: 1 };
  if (frame.dead) { killEnemy(e); return; }
  tickEnemyTimers(e, dt * frame.cdSlow);
  if (advanceEnemySpawn(e, dt)) return;
  stepPushVelocity(e, dt, 30);
  dt *= Math.max(.05, tuneNum('speed.enemy', 1)) * frame.slow;
  syncEnemyAttackDelay(e, frame);
  if (frame.stopped) { e.moving = false; return; }
  if (e.staggerT > 0) { e.staggerT -= dt; e.moving = false; return; }
  e.stateT += dt;
  const tgt = nearestAlive(e.x, e.y);
  if (!tgt) { e.moving = false; return; }
  updateEnemyCombat(e, tgt, dt);
  separateEnemy(e, dt);
  clampObjToArena(e, 30);
}

function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e && !e._killed) updateEnemy(e, dt);
  }
}
function stageWaveDelay() {
  return ((game.stageWave || 0) === 0 ? .8 : .9) * Math.max(.05, tuneNum('spawn.timing', 1));
}
function clearStageForWave() {
  game.stageClearT = stageWaveDelay();
  projectiles = []; telegraphs = []; rings = [];
  if (typeof clearPassiveProjectiles === 'function') clearPassiveProjectiles();
  if (net.mode === 'host') hostSendSnapshot();
}
function stageLiveCapNow() { return Core.stageLiveCap ? Core.stageLiveCap(game.roundIndex) : Core.STAGE_LIVE_CAP; }
function stageSpawnTick(dt) {
  if (!stageSpawnAllowed()) return;
  const cap = stageLiveCapNow();
  let guard = cap;
  while (enemies.length < cap && stageSpawnQuotaLeft() > 0 && guard-- > 0) {
    spawnStageScheduledFoe();
  }
}
function stageWavePending() { return stageSpawnQuotaLeft() > 0; }
function updateStage(dt) {
  if (!game.stageActive) return;
  stageSpawnTick(dt);
  if (enemies.length > 0 || stageWavePending()) { game.stageClearT = 0; return; }
  if (game.stageClearT <= 0) { clearStageForWave(); return; }
  game.stageClearT -= dt;
  if (game.stageClearT > 0) return;
  beginWaveUpgradePhase();
}

/* Start one pre-boss wave (0 = normal, 1 = hard, 2 = final). Every wave uses
   the next boss's own enemy set and the tuning from Core.stageWaveSpec. The
   host runs each wave once for the whole party. */
function beginStageWave(wave) {
  const index = game.roundIndex;
  const wv = Core.stageWaveIndex(wave);
  game.stageClearT = 0;
  game.stageActive = true;
  // Pre-boss waves have no popup title; the boss keeps its own intro banner.
  game.banner = null; game.bannerQueue = [];
  spawnStageEnemies(index, wv);
  hudCache.bossName = ''; hudCache.trial = '';
  setTouchVisible(true);
  syncHud();
  if (net.mode === 'host') hostSendSnapshot();
}
/* Compatibility wrapper used by older callers and tests. */
function spawnPickup(x, y) {
  const k = { id: nextPickupId++, x, y, heal: PICKUP_HEAL, t: 0, life: PICKUP_LIFE, maxLife: PICKUP_LIFE, seed: rand(0, 6) };
  pickups.push(k);
  sparkBurst(x, y - 20, '#b7ff5a', 8, 180);
  addFloating(x, Math.max(230, y - 76), 'HEALING RUNE', '#b7ff5a', 22, 800, .8);
  return k;
}
function pickPickupSpot() {
  for (let tries = 0; tries < 28; tries++) {
    const a = rand(0, TAU), rr = Math.sqrt(Math.random());
    const x = ARENA.cx + Math.cos(a) * (ARENA.rx - 120) * rr;
    const y = ARENA.cy + Math.sin(a) * (ARENA.ry - 80) * rr;
    let ok = true;
    if (boss && boss.state !== 'dying' && Math.hypot(x - boss.x, y - boss.y) < 170) ok = false;
    for (const k of pickups) if (Math.hypot(x - k.x, y - k.y) < 95) ok = false;
    if (ok) return { x, y };
  }
  return { x: ARENA.cx, y: ARENA.cy + 112 };
}
function spawnPickupWave() {
  const hurt = alivePlayers().filter(p => p.hp < p.maxHp - 1);
  if (!hurt.length) return;
  // One object for each hurt Viking (up to the party size), so each can get one.
  const want = Math.min(hurt.length, players.length, MAX_PICKUPS - pickups.length);
  for (let i = 0; i < want; i++) {
    const pt = pickPickupSpot();
    spawnPickup(pt.x, pt.y);
  }
}
function collectPickup(k, p) {
  if (p.dead || p.hp >= p.maxHp) return false;
  if (Math.hypot(p.x - k.x, p.y - k.y) >= 46 * FIGHTER_SCALE) return false;
  const heal = Math.min(k.heal, p.maxHp - p.hp);
  if (heal <= 0) return false;
  p.hp += heal;
  Sound.sfx('healthPickup');
  fx('pickup', { w: p.netId });
  addFloating(p.x, p.y - 124, `+${Math.round(heal)} HEALTH`, '#b7ff5a', 28);
  sparkBurst(p.x, p.y - 40, '#b7ff5a', 12, 260);
  emberBurst(p.x, p.y - 56, '#ff6a5a', 8, 200);
  return true;
}
function pickupsCanSpawn() {
  if (boss && boss.state === 'dying') return false;
  if (game.stageActive && enemies.length === 0) return false;
  return true;
}
function maybeSpawnPickup(dt) {
  if (!pickupsCanSpawn()) return;
  game.pickupT -= dt;
  if (game.pickupT <= 0) {
    game.pickupT = rand(20, 27);
    if (pickups.length < MAX_PICKUPS) spawnPickupWave();
  }
}
function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const k = pickups[i];
    k.t += dt; k.life -= dt;
    if (k.life <= 0) { pickups.splice(i, 1); continue; }
    for (const p of players) {
      if (collectPickup(k, p)) { pickups.splice(i, 1); break; }
    }
  }
  maybeSpawnPickup(dt);
}

/* ---- boss difficulty tuning (boon and cycle scaling stack on top) ---- */
const BOSS_HP_TUNE = 1.32;
const BOSS_DMG_TUNE = 1.02;
const BOSS_HP_EXP = 1.18;   // boss health rises 1.18x per boss already beaten
const BOSS_DMG_EXP = 1.09;  // boss damage rises 1.09x per boss already beaten
const BOSS_SPEED_TUNE = 0.95;
/* ---- 50% transformation balance (always on in phase 2) ----
   One tuning block for the whole phase change. The boss is immune while the
   trigger is pending and during the rage cast; after the cast it takes less
   damage, deals more damage and chases slightly faster. Cast times, recovery
   windows and ground markers are not changed. */
const BOSS_TRANSFORM_TAKEN_MUL = 0.75;  // damage the transformed boss takes
const BOSS_TRANSFORM_DMG_MUL = 1.15;    // damage the transformed boss deals
const BOSS_TRANSFORM_SPEED_MUL = 1.06;  // chase speed only; tells and recovery unchanged
// Attack rate ceiling: the minimum time between two boss attack starts.
// It applies in every phase, cycle and boon level; each difficulty sets its
// own value (see DIFFICULTIES.attackGap). Health, damage and projectile
// scaling are not capped.
const BOSS_ATTACK_MIN_GAP = 2.1;
// Teleporting bosses (Syldr) wait at least this long between teleports and
// a hard minimum gap is enforced in every phase, cycle and difficulty.
const BOSS_TELEPORT_INTERVAL = 8.5;
const BOSS_TELEPORT_MIN_GAP = 6.0;
function bossBaseHp(defHp, cyc, scale, diff, index) { const b = Math.max(0, Math.min(9, Math.floor(Number(index) || 0))); return Math.round(defHp * BOSS_HP_TUNE * Math.pow(BOSS_HP_EXP, b) * cycleHpMul(cyc) * scale.hpMul * ((diff && diff.hpMul) || 1)); }
function bossDmgMul(index, cyc, scale, diff) { const b = Math.max(0, Math.min(9, Math.floor(Number(index) || 0))); return BOSS_DMG_TUNE * Math.pow(BOSS_DMG_EXP, b) * cycleDmgMul(cyc) * scale.dmgMul * ((diff && diff.dmgMul) || 1); }
function bossSpeedMul(index, cyc, scale, diff) { return (1 + .032 * index) * cycleSpeedMul(cyc) * scale.speedMul * BOSS_SPEED_TUNE * ((diff && diff.speedMul) || 1); }
// Attack cast speed: never faster than the base pattern; cycles, boons and
// Hard shorten casts a little, capped at 1.6x.
function bossCastMul(cyc, scale, diff) { return ((diff && diff.castMul) || 1) / Math.min(1.6, cycleSpeedMul(cyc) * scale.speedMul); }
function bossExtra(order, cyc) { return Math.min(5, (cyc - 1) + Math.floor((order - 1) / 2)); }

function bossCycleArg(cycle) { return Math.max(1, cycle || 1); }
function bossDefaultDifficulty(difficultyId) {
  return difficultyFor(difficultyId || game.difficulty || save.difficulty);
}
function bossArenaColor(def) {
  return (ARENAS[def.arena || 0] || ARENAS[0]).accent;
}
function bossSmokeColor(def) {
  return def.smokeC || (def.breathP ? def.breathP[1] : '#8fdc4a');
}
function bossPatternsFor(def, cyc) {
  return def.patterns.slice(0, Math.min(def.patterns.length, def.baseCount + (cyc - 1)));
}
function bossTfActive(b) {
  return !!b && b.phase === 2;
}
// The boss is immune from the 50% trigger (pendingRage) until the rage cast ends.
function bossTfImmune(b) {
  if (!b || b.state === 'dying') return false;
  if (b.pendingRage) return true;
  return b.phase === 2 && b.state === 'cast' && b.act === 'rage';
}
function bossTfHpFloor(b) { return Math.max(1, Math.floor(b.maxHp * .5)); }
// Fractional boss damage after the phase-2 0.75x multiplier and the phase-1
// 50% floor. Damage-over-time ticks use this without per-tick rounding.
function bossFractionalDamage(b, raw) {
  let dmg = bossTfActive(b) ? raw * BOSS_TRANSFORM_TAKEN_MUL : raw;
  if (b.phase === 1) {
    // The hit that reaches 50% can only take the boss down to the threshold,
    // so a burst of charged hits cannot skip or kill through the phase change.
    dmg = Math.min(dmg, Math.max(0, b.hp - bossTfHpFloor(b)));
  }
  return Math.max(0, dmg);
}
// Damage the transformed boss takes (all melee, charged hits and boon damage
// go through this function). Returns 0 while the boss is immune.
function bossTransformDamage(b, raw) {
  if (bossTfImmune(b)) return 0;
  return Math.max(b.phase === 1 ? 0 : 1, Math.round(bossFractionalDamage(b, raw)));
}
function bossTransformImmuneHit(b) {
  if (game.time - (b.tfBlockT == null ? -9 : b.tfBlockT) > .4) {
    b.tfBlockT = game.time;
    const col = b.aura || b.color || '#ffd27a';
    const hy = Math.max(200, b.y - 96);
    addFloating(b.x + rand(-12, 12), hy, 'IMMUNE', '#ffd27a', 24, 800, .55);
    sparkBurst(b.x + rand(-34, 34), b.y - 84, col, 5, 220);
    fx('tfImmune', { x: b.x, y: hy, c: col });
  }
}
function bossBlockedByTransform(b) {
  if (!bossTfImmune(b)) return false;
  bossTransformImmuneHit(b);
  return true;
}
function meleeSynergyFlags(p, st) {
  p.meleeHits = (p.meleeHits || 0) + 1;
  const n = p.meleeHits;
  // Elemental hit counters also count Art hits; Temper Bonds use meleeHits only.
  p.elemHits = p.elemHits == null ? n : p.elemHits + 1;
  const e = p.elemHits;
  return { grind: !!(st.syn && st.syn.grindstoneFury && n % 5 === 0), second: !!(st.boonUp && st.boonUp.whetstone && n % 4 === 0), storm: !!(st.stormCall && e % 5 === 0), tide: !!(st.tidecall && e % 8 === 0) };
}
function bossCritModifiers(rolled, b, st, p) {
  if (!rolled.crit || !st.syn) return rolled;
  if (st.syn.kingsbane && b.hp <= b.maxHp * .5) rolled.dmg = Math.round(rolled.dmg * 1.25);
  if (st.syn.doomgrinder) p.doomT = 2.2;
  return rolled;
}
function meleeBossShake(heavy, cg) { return heavy ? (cg >= 2 ? 20 : 13) : 5; }
function enemyMeleeShake(heavy, cg) { return heavy ? (cg >= 2 ? 13 : 9) : 3; }
function meleeHitCallouts(target, flags, yMin, y1, y2) {
  if (flags.grind) addFloating(target.x + rand(-12, 12), Math.max(yMin, target.y - y1), 'GRINDSTONE +50%', '#ffd27a', 24);
  if (flags.second) addFloating(target.x + rand(-12, 12), Math.max(yMin, target.y - y2), 'DOUBLE HIT!', '#ffe6ae', 26);
}
/* ------------------------------------------------------------
   ELEMENTAL BOONS & PAIR COMBO SYNERGIES (Round 22)
   Pure data lives in Core.ELEMENT_BOONS / Core.ELEMENT_COMBOS.
   Status fields live on stage foes and the boss; the host owns
   them and syncs them in snapshots. Numbers follow ELEMENT-BOONS.md.
   ------------------------------------------------------------ */
const BURN_DPS = 3, BURN_MAX = 3, BURN_DUR = 3;
const STORM_DMG = 12, STORM_RANGE = 320;
let elementPatches = [];
let surgeQueue = [];
function cleanSurgeList(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const id of raw) {
    if (typeof id !== 'string' || out.indexOf(id) !== -1) continue;
    if (!Core.elementComboById(id)) continue;
    out.push(id);
    if (out.length >= Core.ELEMENT_COMBOS.length) break;
  }
  return out;
}

function hasSyn(st, id) { return !!(st && st.syn && st.syn[id]); }
function hasEl(st, id) { return !!(st && st.elements && st.elements[id]); }
function hasRuneUp(st, id) { return !!(st && st.boonUp && st.boonUp[id]); }
function targetIsBoss(t) { return !!(t && t === boss); }
function winterCritBonus(st, target) {
  if (!hasEl(st, 'wintersGrip')) return 0;
  if (!((target.chillT || 0) > 0)) return 0;
  return hasRuneUp(st, 'wintersGrip') ? .25 : .15;
}
function quagmireDamageMul(target) {
  if (target && (target.quagSurgeT || 0) > 0) return 1.15;
  return target && (target.quagT || 0) > 0 ? 1.10 : 1;
}
function elementHitMul(st, target) {
  let m = 1;
  if (hasEl(st, 'ashenHeart') && (target.burnT || 0) > 0) m *= hasRuneUp(st, 'ashenHeart') ? 1.20 : 1.15;
  if (hasSyn(st, 'quagmire') || (target.quagSurgeT || 0) > 0) m *= quagmireDamageMul(target);
  return m;
}

function recordElementHit(p, target) {
  if (!p || !target) return;
  if (!target.elHitters) target.elHitters = {};
  const k = p.netId == null ? 'local' : String(p.netId);
  target.elHitters[k] = { p: p, t: game.time };
}
function undercurrentKillHeal(e) {
  const hitters = e && e.elHitters;
  if (!hitters) return;
  for (const k in hitters) {
    const h = hitters[k], p = h && h.p;
    if (!p || p.dead || !hasEl(p.stats, 'undercurrent')) continue;
    if (game.time - h.t <= 3.0001) healPlayerBy(p, undercurrentHealAmount(p.stats), 'UNDERCURRENT');
  }
}
function undercurrentHealAmount(stats) {
  return hasRuneUp(stats, 'undercurrent') ? 5 : 3;
}

function igniteFx(target) {
  const y = target.y - (targetIsBoss(target) ? 86 : 46);
  emberBurst(target.x, y, '#e8612e', 7, 180);
  addFloating(target.x, target.y - (targetIsBoss(target) ? 176 : 108), 'BURN', '#e8612e', 20, 800, .55);
}
function chillFx(target) {
  const y = target.y - (targetIsBoss(target) ? 86 : 46);
  sparkBurst(target.x, y, '#8fd8ff', 7, 180);
  addFloating(target.x, target.y - (targetIsBoss(target) ? 176 : 108), 'CHILL', '#8fd8ff', 20, 800, .55);
}
function burnDpsFor(p) {
  return hasRuneUp(p && p.stats, 'cinderEdge') ? 4 : BURN_DPS;
}
function setBurnPower(p, target) {
  const dps = burnDpsFor(p);
  if (dps < (target.burnDps || 0)) return;
  target.burnDps = dps;
  if (p) target.burnOwner = p;
}
function applyBurn(p, target, add, dur) {
  const prev = target.burnT || 0;
  target.burnStacks = Math.min(BURN_MAX, (prev > 0 ? (target.burnStacks || 0) : 0) + (add || 1));
  target.burnT = Math.max(prev, dur || BURN_DUR);
  setBurnPower(p, target);
  recordElementHit(p, target);
  if (prev <= 0) igniteFx(target);
}
function applyBurnExact(p, target, stacks, dur) {
  const s = Math.min(BURN_MAX, Math.max(1, stacks || 1));
  const prev = target.burnT || 0;
  const cur = prev > 0 ? (target.burnStacks || 0) : 0;
  target.burnStacks = Math.max(s, cur);
  target.burnT = Math.max(prev, dur || BURN_DUR);
  setBurnPower(p, target);
  recordElementHit(p, target);
  if (prev <= 0) igniteFx(target);
}
function applyChill(p, target, dur) {
  const prev = target.chillT || 0;
  target.chillT = Math.max(prev, dur || 2);
  target.chillSlow = targetIsBoss(target) ? .9 : .8;
  target.chillOwner = p || target.chillOwner;
  if (prev <= 0) chillFx(target);
}

function burnTickFx(target, raw) {
  target._burnAcc = (target._burnAcc || 0) + raw;
  if (target._burnAcc < 1) return;
  const n = Math.floor(target._burnAcc);
  target._burnAcc -= n;
  addFloating(target.x + rand(-10, 10), target.y - (targetIsBoss(target) ? 156 : 98), `-${n}`, '#e8612e', 19, 700, .5);
  emberBurst(target.x, target.y - 40, '#e8612e', 1, 70, Math.PI, -Math.PI / 2, .7);
}
function scaldingMistHeal(owner, raw) {
  if (!owner || owner.dead || !hasSyn(owner.stats, 'scaldingMist') || !(raw > 0)) return;
  const heal = raw * .3;
  owner.hp = Math.min(owner.maxHp, owner.hp + heal);
  owner._scaldAcc = (owner._scaldAcc || 0) + heal;
  if (owner._scaldAcc >= 2) {
    const n = Math.floor(owner._scaldAcc);
    owner._scaldAcc -= n;
    addFloating(owner.x, owner.y - 118, `+${n} SCALDING MIST`, '#e8612e', 20, 800, .6);
  }
}
function tickEnemyBurn(e, dt) {
  if (!e || !(e.burnT > 0) || e.hp <= 0) return false;
  const stacks = Math.min(BURN_MAX, e.burnStacks || 1);
  const step = Math.min(dt, e.burnT);
  const dps = e.burnDps || BURN_DPS;
  e.burnT -= dt;
  if (e.burnT <= 0) { e.burnT = 0; e.burnStacks = 0; }
  const raw = stacks * dps * step * quagmireDamageMul(e);
  const hp0 = e.hp;
  e.hp = Math.max(0, e.hp - raw);
  recordPlayerDamage(e.burnOwner, Math.min(raw, hp0));
  scaldingMistHeal(e.burnOwner, raw);
  if (e.burnT <= 0) { e.burnDps = 0; e.burnOwner = null; }
  burnTickFx(e, raw);
  return e.hp <= 0;
}
function bossBurnTickRaw(b, dt) {
  // Burn time holds during the transformation immunity window.
  if (bossTfImmune(b)) return 0;
  const stacks = Math.min(BURN_MAX, b.burnStacks || 1);
  const step = Math.min(dt, b.burnT);
  const dps = b.burnDps || BURN_DPS;
  b.burnT -= dt;
  if (b.burnT <= 0) { b.burnT = 0; b.burnStacks = 0; }
  return stacks * dps * step * quagmireDamageMul(b);
}
function tickBossBurn(b, dt) {
  if (!b || !(b.burnT > 0) || b.hp <= 0) return false;
  const owner = b.burnOwner;
  const dmg = bossFractionalDamage(b, bossBurnTickRaw(b, dt));
  if (dmg <= 0) {
    if (!(b.burnT > 0)) { b.burnDps = 0; b.burnOwner = null; }
    return false;
  }
  const hp0 = b.hp;
  b.hp = Math.max(0, b.hp - dmg);
  recordPlayerDamage(owner, Math.min(dmg, hp0));
  scaldingMistHeal(owner, dmg);
  if (!(b.burnT > 0)) { b.burnDps = 0; b.burnOwner = null; }
  burnTickFx(b, dmg);
  if (b.hp <= 0) return true;
  checkPhase(b);
  return false;
}

function elementTargetHittable(target) {
  if (!target || target.hp <= 0) return false;
  if (targetIsBoss(target)) return !(bossBlockedByTransform(target) || target.state === 'intro' || target.state === 'dying');
  return !passiveEnemySpawnImmune(target);
}
function dealElementDamage(p, target, isBoss, raw) {
  if (!elementTargetHittable(target)) return 0;
  const scaled = raw * quagmireDamageMul(target);
  const dmg = targetIsBoss(target) ? bossTransformDamage(target, scaled) : Math.max(1, Math.round(scaled));
  if (dmg <= 0) { if (targetIsBoss(target)) checkPhase(target); return 0; }
  const hp0 = target.hp;
  target.hp = Math.max(0, target.hp - dmg);
  recordPlayerDamage(p, Math.min(dmg, hp0));
  recordElementHit(p, target);
  target.flashT = Math.max(target.flashT || 0, .08);
  if (target.hp <= 0) {
    if (targetIsBoss(target)) killBoss(); else killEnemy(target);
  } else if (targetIsBoss(target)) checkPhase(target);
  return dmg;
}

function stormBossEntry(ox, oy) {
  if (!boss || boss.hp <= 0 || boss.state === 'intro' || boss.state === 'dying' || bossTfImmune(boss)) return null;
  return { t: boss, boss: true, d: floorDist(ox, oy, boss.x, boss.y) };
}
function livingStormFoes(ox, oy) {
  const out = [];
  for (const e of enemies) if (e && e.hp > 0 && !passiveEnemySpawnImmune(e)) out.push({ t: e, boss: false, d: floorDist(ox, oy, e.x, e.y) });
  const be = stormBossEntry(ox, oy);
  if (be) out.push(be);
  out.sort((a, b) => a.d - b.d);
  return out;
}
function stormTargets(ox, oy, limit) {
  const all = livingStormFoes(ox, oy), out = [];
  for (const en of all) if (en.d <= STORM_RANGE && out.length < limit) out.push(en);
  return out;
}
function stormBoltFx(target, isBoss) {
  const y = target.y - (isBoss ? 96 : 50);
  addParticle({ x: target.x + rand(-8, 8), y: target.y - (isBoss ? 250 : 170), vx: rand(-30, 30), vy: 900, life: .16, size: 7, color: '#fff3b0', shape: 'spark', grav: 0, drag: 0 });
  spawnBurst('lightning', target.x, y, { scale: isBoss ? 1.35 : 1.05, color: '#f2c94c' });
  sparkBurst(target.x, y, '#f2c94c', 8, 320);
  addFloating(target.x + rand(-8, 8), target.y - (isBoss ? 184 : 116), 'LIGHTNING', '#f2c94c', 21, 800, .55);
}
function stormBoltDamage(st, target, base) {
  let dmg = base;
  if (hasSyn(st, 'blizzard') && (target.chillT || 0) > 0) dmg *= 1.3;
  return Math.round(dmg);
}
function pushFoeFromPoint(p, target, dist) {
  let d = dist;
  if (targetIsBoss(target)) d = Math.min(KNOCKBACK_BOSS_CAP, d * KNOCKBACK_BOSS_RESIST);
  pushTargetFromPoint(p, target, d);
}
function staggerFoe(e, dur) {
  if (!e || e.hp <= 0) return;
  if (e.attackTg) { e.attackTg.dead = true; e.attackTg = null; }
  e.state = 'idle'; e.stateT = 0; e.moving = false;
  e.staggerT = Math.max(e.staggerT || 0, dur);
  e.cd = Math.max(e.cd || 0, dur);
}
function earthshockOtherFoe(o, target, tx, ty) {
  if (o === target || o.hp <= 0 || passiveEnemySpawnImmune(o)) return;
  if (floorDist(o.x, o.y, tx, ty) > 90) return;
  staggerFoe(o, .4);
  addFloating(o.x, o.y - 108, 'STAGGERED', '#9fb56b', 18, 700, .45);
}
function earthshockStrike(p, target, isBoss) {
  const tx = target.x, ty = target.y;
  if (target.hp > 0) pushFoeFromPoint(p, target, isBoss ? 18 : 70);
  for (const o of enemies.slice()) earthshockOtherFoe(o, target, tx, ty);
  shardBurst(tx, ty - 36, '#9fb56b', 8, 240);
  addFloating(tx, ty - (isBoss ? 178 : 110), 'EARTHSHOCK', '#9fb56b', 21, 800, .55);
}
function wildfireSource(p, st, primaryEntry) {
  if (!hasSyn(st, 'wildfire')) return null;
  const t = primaryEntry && primaryEntry.t;
  if (!t) return { stacks: 1, dur: BURN_DUR };
  if (!((t.burnT || 0) > 0)) applyBurnExact(p, t, 1, BURN_DUR);
  return { stacks: t.burnStacks || 1, dur: t.burnT || BURN_DUR };
}
function stormCallOne(p, st, en, primaryEntry, spread) {
  const t = en.t;
  if (!t || t.hp <= 0) return 0;
  if (spread && en !== primaryEntry) applyBurnExact(p, t, spread.stacks, spread.dur);
  if (hasSyn(st, 'blizzard')) applyChill(p, t, 2);
  stormBoltFx(t, en.boss);
  const base = hasRuneUp(st, 'stormCall') ? 16 : STORM_DMG;
  const dealt = dealElementDamage(p, t, en.boss, stormBoltDamage(st, t, base));
  stormCallEarthshock(p, st, t, en.boss, dealt);
  return dealt > 0 ? 1 : 0;
}
function stormCallEarthshock(p, st, t, isBoss, dealt) {
  if (dealt > 0 && hasSyn(st, 'earthshock')) earthshockStrike(p, t, isBoss);
}
function stormCallStrike(p, st, primary, ox, oy) {
  const count = hasSyn(st, 'tempest') ? 3 : 2;
  const entries = stormTargets(ox, oy, count);
  if (!entries.length) return 0;
  const primaryEntry = entries.find(en => en.t === primary) || null;
  const spread = wildfireSource(p, st, primaryEntry);
  let struck = 0;
  for (const en of entries) struck += stormCallOne(p, st, en, primaryEntry, spread);
  if (struck > 0 && hasSyn(st, 'tempest')) healPlayerBy(p, struck, 'TEMPEST');
  return struck;
}
function thunderheadStrike(p, st, primary) {
  const entries = stormTargets(primary.x, primary.y, 2);
  const en = entries[0];
  if (!en) return 0;
  stormBoltFx(en.t, en.boss);
  const dmg = stormBoltDamage(st, en.t, STORM_DMG * (hasRuneUp(st, 'thunderhead') ? .8 : .6));
  const dealt = dealElementDamage(p, en.t, en.boss, dmg);
  addFloating(en.t.x, en.t.y - (en.boss ? 208 : 138), 'THUNDERHEAD', '#f2c94c', 19, 800, .55);
  return dealt;
}

function steamBlastHit(p, en, center) {
  if (!elementTargetHittable(en.t)) return;
  const dealt = dealElementDamage(p, en.t, en.boss, 20);
  if (dealt > 0) addFloating(en.t.x, en.t.y - (en.boss ? 208 : 132), '-20', '#d8f3ff', 24, 800, .55);
}
function steamBlast(p, st, center) {
  const targets = elementAreaTargets(center.x, center.y, 110);
  for (const en of targets) steamBlastHit(p, en, center);
  addSmoke(center.x, center.y - 30, '#d8f3ff', 8, 62);
  sparkBurst(center.x, center.y - 40, '#8fd8ff', 12, 300);
  addFloating(center.x, center.y - 112, 'STEAM BURST', '#d8f3ff', 25, 800, .7);
}
function checkSteamBurst(p, st, target) {
  if (!hasSyn(st, 'steamBurst') || target.hp <= 0 || (target.steamCd || 0) > 0) return;
  if (!((target.burnT || 0) > 0 && (target.chillT || 0) > 0)) return;
  target.steamCd = 2;
  steamBlast(p, st, target);
}
function elementAreaTargets(x, y, r) {
  const out = [];
  for (const e of enemies) {
    if (e && e.hp > 0 && !passiveEnemySpawnImmune(e) && Core.inCircle(e.x, e.y, x, y, r)) out.push({ t: e, boss: false });
  }
  const be = stormBossEntry(x, y);
  if (be && Core.inCircle(be.t.x, be.t.y, x, y, r)) out.push(be);
  return out;
}
function elementalStatusOnHit(p, st, target) {
  if (hasEl(st, 'cinderEdge')) applyBurn(p, target, 1, BURN_DUR);
  if (hasEl(st, 'rimeTouch')) applyChill(p, target, rimeChillDur(st));
}
function rimeChillDur(st) { return hasRuneUp(st, 'rimeTouch') ? 3 : 2; }
function tideHealOnHit(p, st, flags) {
  if (!hasEl(st, 'tidecall') || !flags || !flags.tide) return;
  healPlayerBy(p, hasRuneUp(st, 'tidecall') ? 3 : 2, 'TIDECALL');
}
function stormOnHit(p, st, target, flags) {
  if (flags && flags.storm) stormCallStrike(p, st, target, target.x, target.y);
}
function thunderheadOnCrit(p, st, target, crit) {
  if (crit && hasEl(st, 'thunderhead')) thunderheadStrike(p, st, target);
}
function applyElementalOnHit(p, st, target, isBoss, crit, flags) {
  elementalStatusOnHit(p, st, target);
  tideHealOnHit(p, st, flags);
  recordElementHit(p, target);
  checkSteamBurst(p, st, target);
  stormOnHit(p, st, target, flags);
  thunderheadOnCrit(p, st, target, crit);
}

function applyFreeze(p, target, isBoss) {
  // Rule A: a regular hit must never stop or interrupt a boss attack.
  // Bosses are immune to freeze, stagger and telegraph cancels.
  if (isBoss) return;
  target.freezeT = Math.max(target.freezeT || 0, .6);
  if (target.attackTg) target.attackTg.dead = true;
  target.attackTg = null; target.state = 'idle'; target.stateT = 0; target.moving = false;
  sparkBurst(target.x, target.y - 48, '#8fd8ff', 10, 260);
  addFloating(target.x, target.y - 120, 'FROZEN', '#8fd8ff', 22, 800, .65);
}
function faultLineStagger(target, dur) {
  const t = dur || .35;
  if (target.attackTg) target.attackTg.dead = true;
  target.attackTg = null; target.state = 'idle'; target.stateT = 0; target.moving = false;
  target.staggerT = Math.max(target.staggerT || 0, t);
  target.cd = Math.max(target.cd || 0, t);
}
function applyQuagmire(target, isBoss) {
  target.quagT = Math.max(target.quagT || 0, 2);
  if (!isBoss) { target.quagSlow = true; addFloating(target.x, target.y - 112, 'QUAGMIRE', '#5fe0c8', 19, 700, .5); }
}
function knockbackFault(st, target, isBoss) {
  if (hasEl(st, 'faultLine') && !isBoss) faultLineStagger(target, hasRuneUp(st, 'faultLine') ? .45 : .35);
}
function knockbackMolten(p, st, target) {
  if (!hasSyn(st, 'moltenCore') || !((target.burnT || 0) > 0)) return;
  addElementPatch('molten', target.x, target.y, 60, 3, p, 8);
  addFloating(target.x, target.y - 116, 'MOLTEN CORE', '#e8612e', 21, 800, .55);
}
function knockbackPermafrost(p, st, target, isBoss) {
  if (hasSyn(st, 'permafrost') && (target.chillT || 0) > 0) applyFreeze(p, target, isBoss);
}
function knockbackQuagmire(st, target, isBoss) {
  if (hasSyn(st, 'quagmire')) applyQuagmire(target, isBoss);
}
function applyKnockbackCombos(p, st, target, isBoss) {
  if (!p || !target || target.hp <= 0) return;
  knockbackFault(st, target, isBoss);
  knockbackMolten(p, st, target);
  knockbackPermafrost(p, st, target, isBoss);
  knockbackQuagmire(st, target, isBoss);
}

/* ------------------------------------------------------------
   COMBO SURGES (Round 23)
   The first time a Rune Combo turns on in a run, each pair fires one
   burst from the approved table, then stays active. The host owns the
   fired list and syncs it; the save keeps it across reloads.
   ------------------------------------------------------------ */
function surgeBanner(name, text) {
  const b = { type: 'surge', kicker: 'COMBO SURGE', title: name, sub: text, age: 0, dur: 2.4 };
  if (!Array.isArray(game.bannerQueue)) game.bannerQueue = [];
  if (game.banner && game.banner.type !== 'surge') game.bannerQueue.unshift(b);
  else if (game.banner) game.bannerQueue.push(b);
  else game.banner = b;
}
function surgeFxShake() {
  game.shake = Math.max(game.shake || 0, 8);
  game.blockFlash = Math.max(game.blockFlash || 0, .22);
}
function staggerSurgeFoe(en, dur) {
  // Rule A: bosses keep their running attack; only regular foes stagger.
  if (en.boss) return;
  staggerFoe(en.t, dur);
}
function surgeFreezeFoe(p, e, dur) {
  e.freezeT = Math.max(e.freezeT || 0, dur);
  if (e.attackTg) e.attackTg.dead = true;
  e.attackTg = null; e.state = 'idle'; e.stateT = 0; e.moving = false;
  sparkBurst(e.x, e.y - 48, '#8fd8ff', 10, 260);
  addFloating(e.x, e.y - 118, 'FROZEN', '#8fd8ff', 21, 800, .6);
}
const SURGE_EFFECT = {
  steamBurst(p) {
    let n = 0;
    for (const en of elementAreaTargets(p.x, p.y, 180)) {
      if (!elementTargetHittable(en.t)) continue;
      if (dealElementDamage(p, en.t, en.boss, 30) > 0) n++;
      applyChill(p, en.t, 3);
    }
    addSmoke(p.x, p.y - 34, '#d8f3ff', 10, 76);
    sparkBurst(p.x, p.y - 38, '#8fd8ff', 16, 360);
    spawnBurst('explosion', p.x, p.y - 34, { scale: 1.18, color: '#d8f3ff' });
    addFloating(p.x, p.y - 132, 'STEAM SURGE', '#d8f3ff', 25, 800, .8);
    surgeFxShake();
    surgeBanner('STEAM BURST', Core.elementSurgeById('steamBurst').text);
    return n;
  },
  wildfire(p) {
    const targets = livingStormFoes(p.x, p.y).slice(0, 5);
    let n = 0;
    for (const en of targets) {
      if (!elementTargetHittable(en.t)) continue;
      stormBoltFx(en.t, en.boss);
      if (dealElementDamage(p, en.t, en.boss, 20) > 0) { n++; applyBurn(p, en.t, 1, BURN_DUR); }
    }
    emberBurst(p.x, p.y - 44, '#e8612e', 14, 300);
    spawnBurst('explosion', p.x, p.y - 34, { scale: 1.1, color: '#f2c94c' });
    addFloating(p.x, p.y - 132, 'WILDFIRE SURGE', '#ffd27a', 25, 800, .8);
    surgeFxShake();
    surgeBanner('WILDFIRE', Core.elementSurgeById('wildfire').text);
    return n;
  },
  moltenCore(p) {
    let n = 0;
    for (const en of elementAreaTargets(p.x, p.y, 160)) {
      if (!elementTargetHittable(en.t)) continue;
      if (dealElementDamage(p, en.t, en.boss, 25) > 0) n++;
      pushFoeFromPoint(p, en.t, 120);
    }
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3 + .5;
      addElementPatch('molten', p.x + Math.cos(a) * 90, p.y + Math.sin(a) * 90 * GYS, 60, 3, p, 8);
    }
    emberBurst(p.x, p.y - 36, '#e8612e', 18, 360);
    addSmoke(p.x, p.y - 30, '#6b2a1a', 8, 70);
    spawnBurst('explosion', p.x, p.y - 34, { scale: 1.45, color: '#e8612e' });
    addFloating(p.x, p.y - 132, 'MOLTEN CORE SURGE', '#e8612e', 25, 800, .8);
    surgeFxShake();
    surgeBanner('MOLTEN CORE', Core.elementSurgeById('moltenCore').text);
    return n;
  },
  scaldingMist(p) {
    let n = 0;
    healPlayerBy(p, 30, 'SCALDING MIST');
    for (const en of elementAreaTargets(p.x, p.y, 160)) {
      if (!elementTargetHittable(en.t)) continue;
      if (dealElementDamage(p, en.t, en.boss, 15) > 0) n++;
    }
    addSmoke(p.x, p.y - 34, '#9fe6d8', 10, 78);
    emberBurst(p.x, p.y - 40, '#e8612e', 12, 280);
    addFloating(p.x, p.y - 132, 'SCALDING MIST SURGE', '#9fe6d8', 25, 800, .8);
    surgeFxShake();
    surgeBanner('SCALDING MIST', Core.elementSurgeById('scaldingMist').text);
    return n;
  },
  blizzard(p) {
    const all = livingStormFoes(p.x, p.y);
    for (const en of all) applyChill(p, en.t, 4);
    let n = 0;
    for (const en of all.slice(0, 3)) {
      if (!elementTargetHittable(en.t)) continue;
      stormBoltFx(en.t, en.boss);
      if (dealElementDamage(p, en.t, en.boss, 20) > 0) n++;
    }
    sparkBurst(p.x, p.y - 42, '#8fd8ff', 18, 320);
    addSmoke(p.x, p.y - 36, '#bfeaff', 10, 80);
    spawnBurst('explosion', p.x, p.y - 34, { scale: 1.2, color: '#8fd8ff' });
    addFloating(p.x, p.y - 132, 'BLIZZARD SURGE', '#8fd8ff', 25, 800, .8);
    surgeFxShake();
    surgeBanner('BLIZZARD', Core.elementSurgeById('blizzard').text);
    return n;
  },
  permafrost(p) {
    let n = 0;
    for (const e of enemies.slice()) {
      if (!e || e.hp <= 0 || passiveEnemySpawnImmune(e)) continue;
      if (!Core.inCircle(e.x, e.y, p.x, p.y, 200)) continue;
      surgeFreezeFoe(p, e, 1.2);
      pushFoeFromPoint(p, e, 80);
      n++;
    }
    shardBurst(p.x, p.y - 34, '#8fd8ff', 16, 320);
    addSmoke(p.x, p.y - 36, '#bfeaff', 8, 74);
    addFloating(p.x, p.y - 132, 'PERMAFROST SURGE', '#8fd8ff', 25, 800, .8);
    surgeFxShake();
    surgeBanner('PERMAFROST', Core.elementSurgeById('permafrost').text);
    return n;
  },
  blackIce(p) {
    const targets = elementAreaTargets(p.x, p.y, 200);
    for (const en of targets) addElementPatch('ice', en.t.x, en.t.y, 140, 4, p, 0);
    healPlayerBy(p, 10, 'BLACK ICE');
    shardBurst(p.x, p.y - 32, '#8fd8ff', 14, 280);
    sparkBurst(p.x, p.y - 40, '#5fe0c8', 10, 240);
    addFloating(p.x, p.y - 132, 'BLACK ICE SURGE', '#8fd8ff', 25, 800, .8);
    surgeFxShake();
    surgeBanner('BLACK ICE', Core.elementSurgeById('blackIce').text);
    return targets.length;
  },
  earthshock(p) {
    let n = 0;
    for (const en of elementAreaTargets(p.x, p.y, 220)) {
      if (!elementTargetHittable(en.t)) continue;
      if (dealElementDamage(p, en.t, en.boss, 15) > 0) n++;
      pushFoeFromPoint(p, en.t, 140);
      staggerSurgeFoe(en, .8);
    }
    shardBurst(p.x, p.y - 30, '#9fb56b', 18, 360);
    addSmoke(p.x, p.y - 28, '#5a4a32', 10, 82);
    spawnBurst('explosion', p.x, p.y - 32, { scale: 1.35, color: '#9fb56b' });
    addFloating(p.x, p.y - 132, 'EARTHSHOCK SURGE', '#9fb56b', 25, 800, .8);
    surgeFxShake();
    surgeBanner('EARTHSHOCK', Core.elementSurgeById('earthshock').text);
    return n;
  },
  tempest(p) {
    let hit = 0;
    for (const en of livingStormFoes(p.x, p.y).slice(0, 6)) {
      if (!elementTargetHittable(en.t)) continue;
      stormBoltFx(en.t, en.boss);
      if (dealElementDamage(p, en.t, en.boss, 18) > 0) hit++;
    }
    if (hit > 0) healPlayerBy(p, hit * 2, 'TEMPEST');
    sparkBurst(p.x, p.y - 42, '#f2c94c', 16, 340);
    spawnBurst('explosion', p.x, p.y - 34, { scale: 1.15, color: '#5fe0c8' });
    addFloating(p.x, p.y - 132, 'TEMPEST SURGE', '#5fe0c8', 25, 800, .8);
    surgeFxShake();
    surgeBanner('TEMPEST', Core.elementSurgeById('tempest').text);
    return hit;
  },
  quagmire(p) {
    const all = livingStormFoes(p.x, p.y);
    for (const en of all) en.t.quagSurgeT = Math.max(en.t.quagSurgeT || 0, 4);
    healPlayerBy(p, 8, 'QUAGMIRE');
    addSmoke(p.x, p.y - 30, '#5fe0c8', 12, 86);
    sparkBurst(p.x, p.y - 40, '#9fb56b', 12, 280);
    addFloating(p.x, p.y - 132, 'QUAGMIRE SURGE', '#5fe0c8', 25, 800, .8);
    surgeFxShake();
    surgeBanner('QUAGMIRE', Core.elementSurgeById('quagmire').text);
    return all.length;
  }
};
function fireComboSurge(p, id) {
  if (!p || p.dead) return 0;
  const fn = SURGE_EFFECT[id];
  return fn ? fn(p) : 0;
}
function activeComboIdsForPlayer(p) {
  return Core.activeSynergies((p && p.upgrades) || []).filter(s => s.elementCombo).map(s => s.id);
}
function queueFreshSurges(p, fresh) {
  let delay = .28;
  for (const id of fresh) {
    if (surgeQueue.some(q => q && q.p === p && q.id === id)) continue;
    surgeQueue.push({ p: p, id: id, t: delay });
    delay += .55;
  }
}
function shouldSaveSurges(p) { return net.mode === 'solo' && p === players[0] && game.practice == null; }
function recordNewComboSurges(p) {
  if (!p) return [];
  const fired = cleanSurgeList(p.firedSurges);
  const fresh = activeComboIdsForPlayer(p).filter(id => fired.indexOf(id) === -1);
  if (!fresh.length) { p.firedSurges = fired; return []; }
  p.firedSurges = fired.concat(fresh);
  queueFreshSurges(p, fresh);
  if (shouldSaveSurges(p)) {
    save.surges = cleanSurgeList(p.firedSurges);
    writeSave();
  }
  return fresh;
}
function updatePendingSurges(dt) {
  if (net.mode === 'guest' || !surgeQueue.length) return;
  for (let i = surgeQueue.length - 1; i >= 0; i--) {
    const q = surgeQueue[i];
    if (!q || !q.p || q.p.dead) { surgeQueue.splice(i, 1); continue; }
    q.t -= dt;
    if (q.t > 0) continue;
    // Hold the burst until a fight target is present, so a surge picked
    // before a boss intro lands when the arena is live.
    if (!livingStormFoes(q.p.x, q.p.y).length) continue;
    fireComboSurge(q.p, q.id);
    surgeQueue.splice(i, 1);
  }
}

function addElementPatch(kind, x, y, r, dur, owner, dps) {
  elementPatches.push({ kind: kind, x: x, y: y, r: r * FIGHTER_SCALE, t: dur, dur: dur, owner: owner, dps: dps || 0 });
  if (elementPatches.length > 18) elementPatches.shift();
}
const patchHitEnemies = [];
let patchHitBoss = false;
function patchBossHittable(x, y, r) {
  if (!boss || boss.hp <= 0 || boss.state === 'intro' || boss.state === 'dying' || bossTfImmune(boss)) return false;
  return Core.inCircle(boss.x, boss.y, x, y, r);
}
function collectPatchHits(x, y, r) {
  patchHitEnemies.length = 0;
  for (const e of enemies) {
    if (e && e.hp > 0 && !passiveEnemySpawnImmune(e) && Core.inCircle(e.x, e.y, x, y, r)) patchHitEnemies.push(e);
  }
  patchHitBoss = patchBossHittable(x, y, r);
}
function patchEnemyCandidates(x, y, r, out) {
  for (const e of enemies) {
    if (e && e.hp > 0 && !passiveEnemySpawnImmune(e) && Core.inCircle(e.x, e.y, x, y, r)) out.push({ t: e, boss: false });
  }
}
function patchBossCandidate(x, y, r, out) {
  if (!patchBossHittable(x, y, r)) return;
  out.push({ t: boss, boss: true });
}
function patchTargets(x, y, r) {
  const out = [];
  patchEnemyCandidates(x, y, r, out);
  patchBossCandidate(x, y, r, out);
  return out;
}
function patchDamageAmount(en, raw) {
  if (!en.boss) return raw;
  if (bossTfImmune(en.t)) return 0;
  return bossFractionalDamage(en.t, raw);
}
function patchDamageForTarget(t, isBoss, raw) {
  if (!isBoss) return raw;
  if (bossTfImmune(t)) return 0;
  return bossFractionalDamage(t, raw);
}
function patchDamageFx(t, dmg, isBoss) {
  t._moltenAcc = (t._moltenAcc || 0) + dmg;
  if (t._moltenAcc < 8) return;
  t._moltenAcc -= 8;
  addFloating(t.x, t.y - (isBoss ? 166 : 100), '-8', '#e8612e', 19, 700, .5);
}
function finishPatchDamage(t, isBoss) {
  if (t.hp <= 0) { if (isBoss) killBoss(); else killEnemy(t); }
  else if (isBoss) checkPhase(t);
}
function damagePatchTarget(patch, t, isBoss, raw) {
  if (t.hp <= 0) return;
  const dmg = patchDamageForTarget(t, isBoss, raw);
  if (dmg <= 0) { if (isBoss) checkPhase(t); return; }
  const hp0 = t.hp;
  t.hp = Math.max(0, t.hp - dmg);
  recordPlayerDamage(patch.owner, Math.min(dmg, hp0));
  recordElementHit(patch.owner, t);
  patchDamageFx(t, dmg, isBoss);
  finishPatchDamage(t, isBoss);
}
function stepIcePatch(patch, dt) {
  collectPatchHits(patch.x, patch.y, patch.r);
  for (let i = 0; i < patchHitEnemies.length; i++) applyChill(patch.owner, patchHitEnemies[i], 2);
  if (patchHitBoss) applyChill(patch.owner, boss, 2);
  if (Math.random() < dt * 6) sparkBurst(patch.x + rand(-patch.r, patch.r), patch.y - rand(0, 14), '#8fd8ff', 1, 90);
}
function stepMoltenPatch(patch, dt) {
  const raw = patch.dps * dt;
  collectPatchHits(patch.x, patch.y, patch.r);
  for (let i = 0; i < patchHitEnemies.length; i++) {
    const t = patchHitEnemies[i];
    damagePatchTarget(patch, t, false, raw * quagmireDamageMul(t));
  }
  if (patchHitBoss) damagePatchTarget(patch, boss, true, raw * quagmireDamageMul(boss));
  if (Math.random() < dt * 8) emberBurst(patch.x + rand(-patch.r * .8, patch.r * .8), patch.y + rand(-18, 10), '#e8612e', 1, 70);
}
function stepElementPatch(patch, dt) {
  if (patch.kind === 'ice') stepIcePatch(patch, dt);
  else if (patch.kind === 'molten') stepMoltenPatch(patch, dt);
}
function updateElementEffects(dt) {
  if (game.state !== 'playing') { elementPatches.length = 0; return; }
  for (let i = elementPatches.length - 1; i >= 0; i--) {
    const patch = elementPatches[i];
    stepElementPatch(patch, dt);
    patch.t -= dt;
    if (patch.t <= 0) elementPatches.splice(i, 1);
  }
}
function paintElementPatch(c, patch, r, sq, k, bayer) {
  const i0 = Math.floor((patch.x - r) / 4), i1 = Math.ceil((patch.x + r) / 4);
  const j0 = Math.floor((patch.y - r * sq) / 4), j1 = Math.ceil((patch.y + r * sq) / 4);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const dx = (i * 4 + 2 - patch.x) / r, dy = (j * 4 + 2 - patch.y) / (r * sq);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1) continue;
      const rim = d >= .80;
      if (bayer(i, j) > (rim ? .55 + .3 * k : .42)) continue;
      c.globalAlpha = (rim ? .85 : .30) * (.55 + .45 * k);
      c.fillRect(i * 4, j * 4, 4, 4);
    }
  }
}
const ELEMENT_PATCH_FILL = { ice: 'rgb(143,216,255)', molten: 'rgb(232,97,46)' };
function drawElementPatches(c) {
  if (!elementPatches.length) return;
  const D = IB.Draw || {};
  const sq = D.floorSquash ? D.floorSquash() : GYS;
  const bayer = D.bayer4 || function () { return .5; };
  const k = (.20 + .07 * Math.sin(game.time * 10)) / .27;
  for (const patch of elementPatches) {
    c.save();
    c.fillStyle = ELEMENT_PATCH_FILL[patch.kind] || ELEMENT_PATCH_FILL.molten;
    paintElementPatch(c, patch, patch.r, sq, k, bayer);
    c.restore();
  }
}

function tickEnemyStatusTimers(e, dt) {
  if (e.chillT > 0) { e.chillT = Math.max(0, e.chillT - dt); if (e.chillT <= 0) e.chillSlow = 1; }
  if (e.quagT > 0) e.quagT = Math.max(0, e.quagT - dt);
  if (e.quagSurgeT > 0) e.quagSurgeT = Math.max(0, e.quagSurgeT - dt);
  if (e.freezeT > 0) e.freezeT = Math.max(0, e.freezeT - dt);
}
function tickBossStatusTimers(b, dt) {
  if (b.chillT > 0) { b.chillT = Math.max(0, b.chillT - dt); if (b.chillT <= 0) b.chillSlow = 1; }
  if (b.quagT > 0) b.quagT = Math.max(0, b.quagT - dt);
  if (b.quagSurgeT > 0) b.quagSurgeT = Math.max(0, b.quagSurgeT - dt);
  if (b.freezeT > 0) b.freezeT = Math.max(0, b.freezeT - dt);
  b.steamCd = Math.max(0, (b.steamCd || 0) - dt);
}
function enemyActionSlow(e) {
  let m = 1;
  if ((e.chillT || 0) > 0) m *= e.chillSlow || .8;
  if ((e.quagSurgeT || 0) > 0) m *= .6;
  else if ((e.quagT || 0) > 0) m *= .7;
  return m;
}
function bossActionSlow(b) {
  const ice = (b.chillT || 0) > 0 ? (b.chillSlow || .9) : 1;
  return (b.quagSurgeT || 0) > 0 ? ice * .6 : ice;
}

function addBlackIceOnDash(p) {
  if (hasSyn(p && p.stats, 'blackIce')) addElementPatch('ice', p.x, p.y, 70, 2, p, 0);
}
function enemyElementFrame(e, dt) {
  e.steamCd = Math.max(0, (e.steamCd || 0) - dt);
  tickEnemyStatusTimers(e, dt);
  const f = enemyElementFrame._frame || (enemyElementFrame._frame = { dead: false, stopped: false, stop: false, slow: 1, cdSlow: 1 });
  if (tickEnemyBurn(e, dt)) { f.dead = true; f.stopped = true; f.slow = 1; f.cdSlow = 1; return f; }
  const slow = enemyActionSlow(e);
  f.dead = false; f.stopped = (e.freezeT || 0) > 0; f.slow = slow; f.cdSlow = slow;
  return f;
}
function bossElementFrame(b, dt) {
  tickBossStatusTimers(b, dt);
  const f = bossElementFrame._frame || (bossElementFrame._frame = { dead: false, stopped: false, stop: false, slow: 1, cdSlow: 1 });
  if (tickBossBurn(b, dt)) { f.dead = true; f.stop = true; f.slow = 1; return f; }
  const slow = bossActionSlow(b);
  if (b.hp > 0) checkPhase(b);
  // Rule A: a boss attack never stops for freeze or stagger. Only death
  // (burn kill above) ends an attack.
  f.dead = false; f.stop = false; f.slow = slow;
  return f;
}
function enemyMeleeRoll(p, e, a, st) {
  const flags = meleeSynergyFlags(p, st);
  let bonus = 0;
  if (st.elements) bonus = winterCritBonus(st, e);
  const elMul = elementHitMul(st, e);
  const rolled = rollMeleeCrit(a.damage * (flags.grind ? 1.5 : 1), st, false, bonus);
  let dmg = rolled.dmg;
  const syn = st.syn;
  if (syn) {
    if (syn.giantFeller && e.staggerT > 0) dmg = Math.round(dmg * 1.2);
    if (rolled.crit && syn.doomgrinder) p.doomT = 2.2;
  }
  if (flags.second) dmg *= 2;
  dmg = Math.round(dmg * elMul);
  return { dmg, crit: rolled.crit, grind: flags.grind, second: flags.second, storm: flags.storm, tide: flags.tide };
}
function syncBossTransformFlag() {
  if (!boss || net.mode === 'guest') return;
  boss.tfImmune = bossTfImmune(boss);
}
function makeBoss(index, partySize, cycle, partyPlayers, difficultyId) {
  const def = BOSSES[index];
  const n = Math.max(1, partySize || 1);
  const cyc = bossCycleArg(cycle);
  const diff = bossDefaultDifficulty(difficultyId);
  // Boons are counted again here, right before the fight starts.
  const scale = boonScaleFor(partyPlayers || players || []);
  const baseHp = bossBaseHp(def.hp, cyc, scale, diff, index);
  const maxHp = scaledBossHp(baseHp, n);
  const speedMul = bossSpeedMul(index, cyc, scale, diff);
  const attackGap = diff.attackGap || BOSS_ATTACK_MIN_GAP;
  const sizeDef = Object.assign({}, def);
  for (const k of ['radius', 'auraR', 'shadowR', 'top', 'mouthY']) {
    if (typeof sizeDef[k] === 'number' && isFinite(sizeDef[k])) sizeDef[k] = sizeDef[k] * FIGHTER_SCALE;
  }
  return Object.assign({}, sizeDef, {
    baseHp, defHp: def.hp, partySize: n, order: index + 1, cycle: cyc, boonScale: scale,
    arena: def.arena || 0, arenaCol: bossArenaColor(def),
    difficulty: diff.id, diffMoveMul: diff.speedMul,
    dmgMul: bossDmgMul(index, cyc, scale, diff),
    speedMul, pace: 1 / Math.min(2.1, speedMul * 1.12),
    castMul: bossCastMul(cyc, scale, diff),
    attackGap, sinceAttack: attackGap,
    moveMul: Math.min(1.6, 1 + .022 * index + .06 * (cyc - 1)),
    projMul: Math.min(1.6, 1 + .015 * index + .04 * (cyc - 1) + .04 * scale.power),
    extra: bossExtra(index + 1, cyc),
    patterns: bossPatternsFor(def, cyc),
    smokeC: bossSmokeColor(def),
    x: 640, y: 322,
    hp: maxHp, maxHp, phase: 1, tfImmune: false, tfBlockT: -10,
    state: 'intro', introT: 0,
    castT: 0, castDur: 0, events: [], recover: 0, timer: 0, cd: .25, act: null, attackCount: 0,
    sinceTeleport: BOSS_TELEPORT_MIN_GAP, teleportCd: 0, teleportCount: 0, lastTeleportAt: -999, teleportLog: [],
    dashLine: null, dashDist: 0, dashTg: null,
    dieT: 0, deathFx: 0, finisher: false, pendingRage: false, followUp: null, forceAct: null,
    breathT: 0, breathDir: 0, breathLen: 440 * FIGHTER_SCALE, breathHalf: .36 * FIGHTER_SCALE, fireAcc: 0,
    faceX: 1, moveT: 0, chargeDir: null, chargeHitIds: {}, dashT: 0, dashDur: 0, dashSpeed: 0, trailT: 0,
    dashHitR: 84 * FIGHTER_SCALE, dashDmg: 26, dashCol: '#8b7862',
    slamTarget: null, blockT: -10, rageChain: 0, pushX: 0, pushY: 0
  });
}

function rescaleBossForParty(oldN, newN) {
  if (!boss || boss.state === 'dying' || (game.state !== 'playing' && game.state !== 'paused')) return;
  oldN = Math.max(1, oldN); newN = Math.max(1, newN);
  // A Viking joined or left: recalculate the boon scaling for the party.
  const scale = boonScaleFor(players);
  const cyc = boss.cycle || 1;
  const diff = difficultyFor(boss.difficulty || game.difficulty);
  const newBase = bossBaseHp(boss.defHp || 500, cyc, scale, diff, boss.order - 1);
  const newMax = scaledBossHp(newBase, newN);
  const ratio = newMax / Math.max(1, boss.maxHp);
  boss.hp = Math.max(1, Math.min(newMax, Math.round(boss.hp * ratio)));
  boss.maxHp = newMax; boss.baseHp = newBase; boss.partySize = newN; boss.boonScale = scale;
  if (typeof checkPhase === 'function') checkPhase(boss);
  boss.dmgMul = bossDmgMul(boss.order - 1, cyc, scale, diff);
  const speedMul = bossSpeedMul(boss.order - 1, cyc, scale, diff);
  boss.speedMul = speedMul; boss.pace = 1 / Math.min(2.1, speedMul * 1.12);
  boss.castMul = bossCastMul(cyc, scale, diff);
  boss.projMul = Math.min(1.6, 1 + .015 * (boss.order - 1) + .04 * (cyc - 1) + .04 * scale.power);
  hudCache.trial = ''; hudCache.boss = -1; hudCache.boonHint = '';
}

// Mud pools (arena A) slow footwork; ice sheets (arena B) make you slide.
function inMud(p) {
  if (net.pvp || game.arena !== 0) return false;
  for (const m of IB.ENV.mud) {
    const dx = (p.x - m.x) / (m.rx * .86), dy = (p.y - m.y) / (m.ry * .86);
    if (dx * dx + dy * dy < 1) return true;
  }
  return false;
}
function onIce(p) {
  if (net.pvp || game.arena !== 1) return false;
  for (const m of IB.ENV.ice) {
    const dx = (p.x - m.x) / (m.rx * .88), dy = (p.y - m.y) / (m.ry * .88);
    if (dx * dx + dy * dy < 1) return true;
  }
  return false;
}

function rosterOf() {
  return players.map(p => ({ id: p.netId, slot: p.slot, name: p.name, color: p.color, cl: p.classId || 'bjorn' }));
}

/* ------------------------------------------------------------
   INPUT HELPERS
   ------------------------------------------------------------ */
// One reused move vector: the update loop reads x/y at once, so no per-frame object is needed.
const MOVE_IN = { x: 0, y: 0 };
const STILL = { x: 0, y: 0 };
function keyAxis(negA, negB, posA, posB) {
  let d = 0;
  if (input.keys.has(negA) || input.keys.has(negB)) d -= 1;
  if (input.keys.has(posA) || input.keys.has(posB)) d += 1;
  return d;
}
function getMoveInput() {
  let x = keyAxis('KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight');
  let y = keyAxis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown');
  x += input.touchMoveX; y += input.touchMoveY;
  const l = Math.hypot(x, y);
  if (l > 1) { x /= l; y /= l; }
  MOVE_IN.x = x; MOVE_IN.y = y;
  return MOVE_IN;
}

function attackHeldLocal() {
  return input.mouseDown || input.touchAttack || input.keys.has('KeyJ') || input.keys.has('KeyK');
}
function blockHeldLocal() {
  return input.mouseBlock || input.touchBlock || input.keys.has('KeyB');
}
function blockHeldFor(p) { return p.netIsRemote ? p.netBlk : blockHeldLocal(); }
// True when the hit source is inside the guarded front arc around the aim.
// Tested on the floor plane (offset y un-squashed) to match the drawn arc.
function blockFacesHit(p, sx, sy) {
  const ang = typeof p.aimAngle === 'number' && isFinite(p.aimAngle)
    ? p.aimAngle
    : Core.screenToFloorAngle(p.aimX == null ? 1 : p.aimX, p.aimY == null ? 0 : p.aimY);
  return Core.floorBlockFaces(ang, BLOCK_ARC, p.x, p.y, sx, sy);
}
function moveFor(p) { return p.netIsRemote ? p.netMove : getMoveInput(); }
function attackHeldFor(p) { return p.netIsRemote ? p.netAtk : attackHeldLocal(); }
function aimAngleBetweenMid(p, tx, ty) {
  // Aim ray runs from the player's sprite middle to the target's sprite middle.
  const o = Core.playerMidPoint(p.x, p.y), t = Core.playerMidPoint(tx, ty);
  return Core.screenToFloorAngle(t.x - o.x, t.y - o.y);
}
function pvpAimTarget(p) {
  // Auto-aim picks the nearest valid rival on the floor plane (never a teammate).
  let best = null, bd = 1e9;
  for (const t of pvpValidTargets(p)) {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < bd) { bd = d; best = t; }
  }
  return best ? aimAngleBetweenMid(p, best.x, best.y) : null;
}
function nearestAimTarget(p) {
  let tx = null, ty = null, bd = 1e9;
  if (boss && boss.state !== 'dying') {
    const d = Math.hypot(boss.x - p.x, boss.y - p.y);
    if (d < bd) { bd = d; tx = boss.x; ty = boss.y; }
  }
  for (const e of enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bd) { bd = d; tx = e.x; ty = e.y; }
  }
  // Auto-aim returns a floor azimuth, the same kind of angle as mouse aim.
  return tx == null ? null : aimAngleBetweenMid(p, tx, ty);
}
function aimAtTargetFrom(p) {
  if (net.pvp) return pvpAimTarget(p);
  return nearestAimTarget(p);
}
/** Store a floor aim angle and its matching squashed screen direction. */
function setPlayerAim(p, ang) {
  p.aimAngle = ang;
  const sd = Core.aimScreenDir(ang);
  p.aimX = sd.x; p.aimY = sd.y;
}

/* Facing: the player model turns to the 8-way direction of its last walk, dash
   or attack, and keeps it when standing still. faceX mirrors the side-view
   sheet only when the facing points left or right; straight up or down keeps
   the current mirror, so the weapon stays on the same side. */
function setPlayerFacing(p, ang) {
  if (!p || !isFinite(ang)) return;
  const quarter = Math.PI / 4;
  const snapped = Math.round(ang / quarter) * quarter;
  p.faceAng = snapped;
  const dx = Math.cos(snapped);
  if (Math.abs(dx) > .14) p.faceX = dx < 0 ? -1 : 1;
}

function mouseAimFor(p) {
  // Mouse aim: the floor azimuth from the player's sprite middle to the cursor.
  // The attack shape is drawn from that same middle point toward the cursor.
  if (p.netIsRemote || performance.now() - input.mouseMovedAt >= 2600) return null;
  const o = Core.playerMidPoint(p.x, p.y);
  const dx = input.mx - o.x, dy = input.my - o.y;
  if (Math.hypot(dx, dy) > 5) return Core.screenToFloorAngle(dx, dy);
  return null;
}
function updateAimFor(p) {
  if (!p || p.dead) return;
  let ang = mouseAimFor(p);
  if (ang === null && p.netIsRemote) ang = p.netAim;
  if (ang === null) ang = aimAtTargetFrom(p);
  if (ang === null) ang = p.aimAngle;
  if (!isFinite(ang)) ang = p.aimAngle;
  setPlayerAim(p, ang);
}

function resetInput() {
  input.keys.clear();
  input.mouseDown = false;
  input.touchAttack = false;
  input.mouseBlock = false;
  input.touchBlock = false;
  input.touchMoveX = 0; input.touchMoveY = 0;
  net.dashRequest = false;
  input.tapQueued = 0;
  touchPointerIds.axe = null; touchPointerIds.block = null;
  if (joyState.id !== null) {
    const oldId = joyState.id; joyState.id = null;
    try { joyState.zone.releasePointerCapture(oldId); } catch (err) { /* ignore */ }
  }
  for (const p of players) {
    if (!p) continue;
    // Only the local fighter loses its charge on blur: in co-op, a host who
    // alt-tabs must not cancel a guest's charge (the guest's input still drives it).
    if (!p.netIsRemote) { p.tapQueued = 0; p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false; p.blocking = false; p.blockT = 0; }
  }
  const knob = document.getElementById('joyKnob');
  if (knob) knob.style.transform = 'translate(0px, 0px)';
  const axe = document.getElementById('axeBtn');
  if (axe) axe.classList.remove('down');
  const blk = document.getElementById('blockBtn');
  if (blk) blk.classList.remove('down');
}

/* A host pause also stops guest inputs: clear every fighter's held charge and
   block and the remote input flags, so a guest charge held at the pause is not
   auto-released on the first frame after the host resumes. */
function clearPlayerHeldInput(p) {
  if (!p) return;
  p.tapQueued = 0;
  p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false;
  p.blocking = false; p.blockT = 0;
  if (p.netIsRemote) {
    p.netAtk = false; p.netPrevAtk = false; p.netBlk = false; p.netDash = false;
    if (p.netMove) { p.netMove.x = 0; p.netMove.y = 0; }
  }
}
function clearPartyHeldInput() {
  for (const p of players) clearPlayerHeldInput(p);
}

// A very short press can start and end between two simulation frames, so the
// release queues a light tap instead of a charge.
function queueLocalTap() {
  if (game.state !== 'playing' || arenaEntranceActive()) return;
  if (net.mode === 'guest') { input.tapQueued = Math.min(3, (input.tapQueued || 0) + 1); return; }
  const lp = getLocalPlayer();
  if (!lp || lp.netIsRemote || lp.dead) return;
  lp.tapQueued = Math.min(3, (lp.tapQueued || 0) + 1);
}

/* ------------------------------------------------------------
   EFFECTS (local particles; host forwards compact fx to guests)
   ------------------------------------------------------------ */

function fx(type, data) {
  if (net.mode === 'host' && net.conns.size > 0) {
    netFx.push(Object.assign({ t: type }, data));
    if (netFx.length > 56) netFx.shift();
  }
}

/** Defaults for one particle. Copied onto each new particle (no shared refs). */
const PARTICLE_DEFAULTS = { x: 0, y: 0, vx: 0, vy: 0, life: .5, maxLife: .5, size: 3, color: '#ffb04d', shape: 'ember', grav: 0, drag: 1.5, rot: 0, vr: 0, alpha: 1, blend: 'lighter' };

/** Spawn one particle. One object literal per particle instead of three. */
function addParticle(opt) {
  const p = {};
  for (const k in PARTICLE_DEFAULTS) p[k] = PARTICLE_DEFAULTS[k];
  for (const k in opt) p[k] = opt[k];
  const life = opt.life == null ? .5 : opt.life;
  p.life = life; p.maxLife = life;
  particles.push(p);
  if (particles.length > 680) particles.splice(0, particles.length - 680);
  return p;
}

function sparkBurst(x, y, color, count, speed, sizeMul) {
  speed = speed || 420;
  const sm = sizeMul == null ? 1 : sizeMul;
  for (let i = 0; i < count; i++) {
    const a = rand(0, TAU), s = rand(speed * .3, speed);
    addParticle({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(.22, .5), size: rand(2, 5.2) * sm,
      color: Math.random() < .35 ? '#fff1cf' : color, shape: 'spark', grav: 430, drag: 2.4
    });
  }
}

function emberBurst(x, y, color, count, speed, spread, dir, sizeMul) {
  speed = speed || 320; spread = spread == null ? TAU : spread; dir = dir || 0;
  const sm = sizeMul == null ? 1 : sizeMul;
  for (let i = 0; i < count; i++) {
    const a = spread >= TAU ? rand(0, TAU) : dir + rand(-spread / 2, spread / 2);
    const s = rand(speed * .25, speed);
    addParticle({
      x: x + rand(-5, 5), y: y + rand(-5, 5), vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: rand(.3, .8), size: rand(3, 7) * sm, color: i % 3 === 0 ? '#ffe4a3' : color, shape: 'ember', grav: -90, drag: 2.2
    });
  }
}

function smokePuff(x, y, color, count, size) {
  size = size || 34;
  for (let i = 0; i < count; i++) {
    addParticle({
      x: x + rand(-14, 14), y: y + rand(-12, 10), vx: rand(-48, 48), vy: rand(-64, -10),
      life: rand(.4, .9), size: rand(size * .5, size), color, shape: 'smoke', alpha: .55, drag: 2
    });
  }
}

function shardBurst(x, y, color, count, speed, sizeMul) {
  speed = speed || 360;
  const sm = sizeMul == null ? 1 : sizeMul;
  for (let i = 0; i < count; i++) {
    const a = rand(0, TAU), s = rand(80, speed);
    addParticle({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 110, life: rand(.4, .85), size: rand(4, 10) * sm,
      color: Math.random() < .42 ? '#3b2c21' : color, shape: 'shard', grav: 720, drag: .7, rot: rand(0, TAU), vr: rand(-9, 9)
    });
  }
}

function impactBurst(x, y, color, count) {
  count = count || 12;
  fx('impact', { x, y, c: color || '#ff8a3d', n: count });
  sparkBurst(x, y - 4, color || '#ff8a3d', count, 460);
  smokePuff(x, y - 6, '#7d6a57', 4, 28);
  shardBurst(x, y - 4, '#4a3a2e', Math.max(4, Math.floor(count * .45)), 300);
}

function addFloating(x, y, text, color, size, weight, life) {
  life = life || 1.05;
  texts.push({ x, y, vx: rand(-8, 8), vy: -46, text, color: color || '#f2e6cc', size: size || 26, weight: weight || 800, life, maxLife: life });
  if (texts.length > 28) texts.shift();
}

function addSmoke(x, y, color, count, size) { smokePuff(x, y, color || '#6f5c4c', count || 6, size || 38); }

function spawnDust(x, y, count) {
  const dCol = tuneColor('fx.dustColor', '#8b7862');
  const dSz = Math.max(.05, tuneNum('fx.dustSize', 1));
  const dOp = Math.max(0, tuneNum('fx.dustOpacity', .38));
  for (let i = 0; i < (count || 2); i++) {
    addParticle({
      x: x + rand(-12, 12), y: y + rand(-3, 4), vx: rand(-45, 45), vy: rand(-36, -8),
      life: rand(.25, .5), size: rand(9, 20) * dSz, color: dCol, shape: 'smoke', alpha: dOp, drag: 3
    });
  }
}

/* Spawn-in entrances: a stage foe claws out of the ground and a boss bursts
   up from a hot rift. Both stay harmless for the whole entrance. */
const ENEMY_SPAWN_T = .55, BOSS_SPAWN_T = 1.35;
IB.ENEMY_SPAWN_T = ENEMY_SPAWN_T;
function reducedMotion() { return !!(IB.Draw && IB.Draw.reducedMotion && IB.Draw.reducedMotion()); }
// Dirt, shards and embers for an entrance. Skipped with reduced motion.
function eruptLocal(big, x, y, color) {
  if (reducedMotion()) return;
  if (big) {
    smokePuff(x, y, '#6f5c4c', 10, 64);
    shardBurst(x, y - 4, '#5a4533', 26, 560);
    emberBurst(x, y - 8, color || '#ffb04d', 24, 420);
    emberBurst(x, y - 20, '#ffe4a3', 12, 520);
    spawnDust(x, y, 8);
  } else {
    // Stage foes claw out of the ground with dirt and dust only (no fire ring).
    smokePuff(x, y, '#6f5c4c', 3, 30);
    shardBurst(x, y - 2, '#5a4533', 9, 300);
    spawnDust(x, y, 4);
  }
}
// Host plays the burst and sends the same burst to guests.
function eruptFx(big, x, y, color) {
  fx('erupt', { x, y, c: color || null, b: big ? 1 : 0 });
  eruptLocal(big, x, y, color);
}
function enemyErupt(e) { eruptFx(false, e.x, e.y, e.color); }
function bossErupt(b) {
  // No fire ring, no hot ground ring and no ward. The boss's own spawn
  // animation (js/art.js drawBossSpawnFx) is drawn from the synced boss key
  // and intro clock, so the host's snapshot drives it and every player sees
  // the same entrance. Only the brief screen shake is left here.
  if (reducedMotion()) return;
  game.shake = Math.max(game.shake, 13);
}

function hitSparks(x, y, angle, heavy) {
  const n = heavy ? 16 : 9;
  const hs = Math.max(.05, tuneNum('fx.hitSparkSize', 1));
  const scol = tuneColor('fx.hitSparkColor', '#ff8a3d');
  for (let i = 0; i < n; i++) {
    const a = angle + rand(-1.25, 1.25), s = rand(140, heavy ? 620 : 480);
    addParticle({
      x: x + rand(-8, 8), y: y + rand(-8, 8), vx: Math.cos(a) * s, vy: Math.sin(a) * s - 70,
      life: rand(.2, .48), size: rand(2.4, heavy ? 6 : 4.6) * hs, color: Math.random() < .42 ? '#ffe9b8' : scol,
      shape: 'spark', grav: 460, drag: 2.6
    });
  }
  emberBurst(x, y, scol, heavy ? 8 : 4, 300, 1.8, angle, hs);
}

// Clang spark and light screen pulse for a blocked hit. A heavy (charged) hit
// gets a bigger burst and a stronger pulse. Host plays it and sends the same
// effect to every guest so all screens show the block the same way.
function blockSparkParticle(x, y, ang, big) {
  const a = ang + rand(-1.5, 1.5) * (big ? 1.1 : 1), s = rand(160, big ? 640 : 420);
  addParticle({
    x: x + rand(-6, 6), y: y + rand(-6, 6), vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60,
    life: rand(.18, .42), size: rand(2.4, big ? 6.4 : 4.6),
    color: Math.random() < .5 ? '#fff6dc' : '#ffd45a', shape: 'spark', grav: 420, drag: 2.5
  });
}
function blockClangLocal(x, y, ang, big) {
  game.blockFlash = Math.max(game.blockFlash || 0, big ? .56 : .3);
  if (reducedMotion()) return;
  const n = big ? 22 : 12;
  for (let i = 0; i < n; i++) blockSparkParticle(x, y, ang, big);
  emberBurst(x, y, '#ffe08a', big ? 8 : 4, big ? 340 : 240, 1.7, ang);
}
function blockClang(p, sx, sy, big) {
  const ang = Math.atan2(sy - p.y, sx - p.x);
  const bx = p.x + Math.cos(ang) * 34, by = p.y - 58 + Math.sin(ang) * 12;
  fx('block', { x: bx, y: by, a: ang, b: big ? 1 : 0, w: p.netId });
  blockClangLocal(bx, by, ang, big);
  if (p.isLocal) Sound.sfx('enemyHit', { rate: big ? .82 : 1.34 });
}

function spawnGhost(p) {
  afterimages.push({ x: p.x, y: p.y, life: .26, maxLife: .26 });
  if (afterimages.length > 16) afterimages.shift();
}

function guestFxHit(f) {
  const angle = f.a || 0;
  Sound.sfx('enemyHit', { gain: f.h ? .9 : .8 });
  hitSparks(f.x, f.y, angle, !!f.h);
  spawnBlood(f.x, f.y, angle + Math.PI, { dmg: f.d || 0, crit: !!f.c, heavy: !!f.h, kind: f.k || 'foe', ax: f.gx, ay: f.gy });
}
function guestFxHurt(f) {
  Sound.sfx('hurt');
  sparkBurst(f.x, f.y, '#ff6a3a', 10, 380);
  shardBurst(f.x, f.y + 6, '#8c2a1c', 4, 260);
  spawnBlood(f.x, f.y + 2, f.a == null ? 0 : f.a, { dmg: f.d || 0, kind: 'player', ax: f.gx, ay: f.gy });
}
function guestKillBurst() {
  const col = tuneAuto('fx.deathBurstColor', '');
  return {
    smoke: col || '#3a2c24',
    shard: col || '#8c7a66',
    size: Math.max(.05, tuneNum('fx.deathBurstSize', 1))
  };
}
function guestFxKill(f) {
  if (BOSSES.some(b => b.key === f.k)) Sound.sfx('bossDeath');
  else Sound.sfx('enemyDeath');
  const burst = guestKillBurst();
  smokePuff(f.x, f.y + 25, burst.smoke, 5, 48 * burst.size);
  shardBurst(f.x, f.y, burst.shard, 8, 300, burst.size);
  if (f.ek && IB.EnemyArt && IB.EnemyArt.death) {
    IB.EnemyArt.death({ art: f.ek, x: f.ex == null ? f.x : f.ex, y: f.ey == null ? f.y : f.ey, seed: f.sd || 0, faceX: f.f || 1, kind: f.k });
  }
}
function guestFxTele(f) {
  for (const f of [f]) {
    if (!Array.isArray(f.o) || !Array.isArray(f.n)) continue;
    const tc = f.c || SYL.color, th = f.hc || SYL.hot, ts = f.sm || SYL.smoke;
    smokePuff(f.o[0], f.o[1], ts, 7, 42);
    emberBurst(f.o[0], f.o[1] - 10, tc, 10, 250);
    smokePuff(f.n[0], f.n[1], tc, 5, 38);
    emberBurst(f.n[0], f.n[1] - 10, th, 12, 260);
  }
}
function guestFxRage(f) {
  sparkBurst(f.x, f.y, f.c, 20, 520);
  emberBurst(f.x, f.y, f.c, 22, 400);
  smokePuff(f.x, f.y + 10, '#6e4030', 7, 48);
}
function guestFxTfImmune(f) {
  addFloating(f.x, f.y, 'IMMUNE', '#ffd27a', 24, 800, .55);
}
function guestFxBlock(f) {
  blockClangLocal(f.x, f.y, f.a == null ? 0 : f.a, !!f.b);
  if (f.w != null && f.w === net.myId) Sound.sfx('enemyHit', { rate: f.b ? .82 : 1.34 });
}
function guestFxBossSpawn() { Sound.sfx('bossSpawn'); }
function guestFxPickup(f) { if (f.w != null && f.w === net.myId) Sound.sfx('healthPickup'); }
const GUEST_FX_HANDLERS = {
  hit: guestFxHit,
  bossSpawn: guestFxBossSpawn,
  pickup: guestFxPickup,
  impact: (f) => impactBurst(f.x, f.y, f.c, f.n),
  hurt: guestFxHurt,
  kill: guestFxKill,
  tele: guestFxTele,
  erupt: (f) => eruptLocal(!!f.b, f.x, f.y, f.c),
  rage: guestFxRage,
  tfImmune: guestFxTfImmune,
  block: guestFxBlock
};
function guestFxHandler(type) {
  return Object.prototype.hasOwnProperty.call(GUEST_FX_HANDLERS, type) ? GUEST_FX_HANDLERS[type] : null;
}
function applyGuestFx(list) {
  for (const f of snapList(list, SNAP_FX_MAX)) {
    if (!f || typeof f !== 'object') continue;
    const handler = guestFxHandler(f.t);
    if (typeof handler === 'function') handler(f);
  }
}

function breathParticleSpot(b) {
  const spread = b.breathHalf || .36, len = b.breathLen || 440, dir = b.breathDir || 0;
  const a = dir + rand(-spread, spread) * .85, d = rand(20, len * .86);
  return {
    a,
    px: b.x + Math.cos(a) * d,
    py: b.y + Math.sin(a) * d * GYS
  };
}
function spawnBreathSmoke(b, spot) {
  addParticle({
    x: spot.px, y: spot.py, vx: Math.cos(spot.a) * 170 + rand(-50, 50), vy: Math.sin(spot.a) * 170 * GYS - rand(10, 70),
    life: rand(.25, .5), size: rand(16, 34), color: b.smokeC || '#8fdc4a', shape: 'smoke', alpha: .32, drag: 2
  });
}
function breathEmberColor(pal) {
  return Math.random() < .45 ? pal[0] : (Math.random() < .5 ? pal[1] : pal[2]);
}
function spawnBreathEmber(spot, pal) {
  addParticle({
    x: spot.px, y: spot.py, vx: Math.cos(spot.a) * rand(180, 420) + rand(-60, 60), vy: Math.sin(spot.a) * rand(180, 420) * GYS - rand(20, 100),
    life: rand(.22, .55), size: rand(4, 11), color: breathEmberColor(pal),
    shape: 'ember', grav: -60, drag: 2.4
  });
}
function spawnBreathParticles(b, dt) {
  b.fireAcc += dt * 70;
  // Breath leaves the boss's feet on the floor plane and travels along the
  // same squashed axes as the cone marker.
  const pal = b.breathP || ['#e7ffa3', '#b7ff5a', '#ff9a3c'];
  while (b.fireAcc >= 1) {
    b.fireAcc -= 1;
    const spot = breathParticleSpot(b);
    if (Math.random() < .3) spawnBreathSmoke(b, spot);
    else spawnBreathEmber(spot, pal);
  }
}

function spawnDeathBurst(b) {
  const cx = b.x + rand(-44, 44), cy = b.y - rand(20, 150);
  const lvCol = tuneAuto('fx.levelUpColor', '');
  const lvSz = Math.max(.05, tuneNum('fx.levelUpSize', 1));
  const col = lvCol || b.color || (b.key === 'fafnir' ? FAF.color : (b.key === 'syldr' ? SYL.color : '#ffb04d'));
  sparkBurst(cx, cy, col, 9, 520, lvSz);
  emberBurst(cx, cy, col, 8, 320, undefined, undefined, lvSz);
  if (Math.random() < .5) smokePuff(cx, cy + 20, '#4d3d32', 2, 44 * lvSz);
  if (Math.random() < .35) addParticle({
    x: cx, y: cy, vx: rand(-150, 150), vy: rand(-300, -120), life: rand(.5, .9), size: rand(5, 10) * lvSz,
    color: '#3a2c23', shape: 'shard', grav: 700, drag: .6, rot: rand(0, TAU), vr: rand(-8, 8)
  });
}

/* ---- blood: a fixed pool of drops, reused on every hit (no new objects) ----
   Drawn on the ground plane under the attack markers and the fighters, so it
   never covers the HUD, boss bars or telegraphs. Life is short (about 0.3 s). */
const BLOOD_MAX = 96;
const BLOOD_POOL = [];
for (let i = 0; i < BLOOD_MAX; i++) {
  BLOOD_POOL.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, col: '#b3170f', grav: 780, kind: 'foe', big: false, splatR: 20, floor: false, floorX: 0, floorY: 560, landsAng: 0 });
}
let bloodNext = 0, bloodAlive = 0;
/* ---- pixel ground blood (HANDOFF A2): a fixed pool of 80 floor splats,
   oldest replaced first. Marks live 12-20 s and fade in stepped bands. ---- */
const GROUND_BLOOD_MAX = 80;
const GROUND_BLOOD = [];
for (let i = 0; i < GROUND_BLOOD_MAX; i++) {
  GROUND_BLOOD.push({ on: false, x: 0, y: 0, r: 20, ang: 0, seed: 1, kind: 'foe', life: 0, maxLife: 1, band: 0 });
}
const GROUND_BLOOD_STATE = { next: 0, alive: 0, serial: 0, bandSum: 0, rev: 0 };
const BLOOD_COL = {
  player: ['#a5352c', '#bd463a', '#8a2a23'],
  foe: ['#7a1e19', '#8a2820', '#5c1512'],
  boss: ['#5a1714', '#6a1f1a', '#46110f']
};
function bloodPalette(kind) {
  const custom = tuneAuto('fx.bloodColor', '');
  if (!custom) return BLOOD_COL[kind];
  return [custom, mixHexColor(custom, '#ffffff', .35), mixHexColor(custom, '#000000', .3)];
}
function clearBlood() {
  for (let i = 0; i < BLOOD_MAX; i++) BLOOD_POOL[i].on = false;
  bloodAlive = 0; bloodNext = 0;
  for (let i = 0; i < GROUND_BLOOD_MAX; i++) GROUND_BLOOD[i].on = false;
  GROUND_BLOOD_STATE.next = 0; GROUND_BLOOD_STATE.alive = 0; GROUND_BLOOD_STATE.bandSum = 0;
  GROUND_BLOOD_STATE.serial++; GROUND_BLOOD_STATE.rev++;
  if (IB.Art && IB.Art.clearGroundBlood) IB.Art.clearGroundBlood();
}
function groundBloodBand(life, maxLife) {
  const k = Math.max(0, Math.min(1, life / maxLife));
  return k > 0.85 ? 0 : (k > 0.68 ? 1 : (k > 0.51 ? 2 : (k > 0.34 ? 3 : (k > 0.17 ? 4 : 5))));
}
function addGroundBlood(x, y, d) {
  const s = GROUND_BLOOD[GROUND_BLOOD_STATE.next];
  GROUND_BLOOD_STATE.next = (GROUND_BLOOD_STATE.next + 1) % GROUND_BLOOD_MAX;
  if (s.on) GROUND_BLOOD_STATE.bandSum -= s.band;
  else GROUND_BLOOD_STATE.alive++;
  const pt = clampPointToArena(x, y, 18);
  s.on = true; s.x = pt.x; s.y = pt.y; s.r = d.splatR; s.ang = d.landsAng != null ? d.landsAng : Math.atan2(d.vy, d.vx);
  s.seed = 1 + ((Math.random() * 997) | 0); s.kind = d.kind || 'foe';
  s.maxLife = rand(7, 12); s.life = s.maxLife; s.band = 0;
  GROUND_BLOOD_STATE.serial++; GROUND_BLOOD_STATE.rev++;
  return s;
}
function updateGroundBlood(dt) {
  for (let i = 0; i < GROUND_BLOOD_MAX; i++) {
    const s = GROUND_BLOOD[i];
    if (!s.on) continue;
    s.life -= dt;
    if (s.life <= 0) { s.on = false; if (GROUND_BLOOD_STATE.alive > 0) GROUND_BLOOD_STATE.alive--; GROUND_BLOOD_STATE.bandSum -= s.band; s.band = 0; GROUND_BLOOD_STATE.rev++; continue; }
    const b = groundBloodBand(s.life, s.maxLife);
    if (b !== s.band) { GROUND_BLOOD_STATE.bandSum += b - s.band; s.band = b; GROUND_BLOOD_STATE.rev++; }
  }
}
function bloodKind(raw) {
  if (raw === 'player') return 'player';
  if (raw === 'boss') return 'boss';
  return 'foe';
}
function bloodDropCount(kind, dmg, heavy, crit) {
  // small hits spray 3 to 5 drops; heavy hits and crits add a few; cap at 10
  let n = 3 + (dmg >= 22 ? 1 : 0) + (dmg >= 45 ? 1 : 0);
  if (heavy) n += 2;
  if (crit) n += 2;
  if (kind === 'player') n -= 1;
  return Math.min(10, Math.max(3, n));
}
function bloodSplatQuota(big, boss) {
  // normal hit leaves 0 or 1 splat; heavy/crit 1 or 2; boss 1 to 3
  if (boss) return 1 + ((Math.random() * 3) | 0);
  if (big) return 1 + ((Math.random() * 2) | 0);
  return Math.random() < .5 ? 1 : 0;
}
function bloodDropSize(boss, kind, big, bloodSz) {
  const size = boss ? rand(4.4, 8.2) : (kind === 'player' ? rand(3.2, 5.6) : rand(3.6, 6.6));
  return size * (big ? 1.15 : 1) * bloodSz;
}
function bloodGravity(boss) {
  return boss ? 860 : 780;
}
function bloodSpawnOpts(opts) {
  const o = opts || {};
  return { dmg: Math.max(1, o.dmg || 10), heavy: !!o.heavy, crit: !!o.crit, kind: bloodKind(o.kind) };
}
function bloodSplatRadius(boss, big, bloodSz) {
  const base = boss ? rand(16, 24) : (big ? rand(11, 17) : rand(8, 13));
  return base * Math.max(.5, Math.min(1.25, bloodSz));
}
function spawnOneBloodDrop(x, y, dir, o, pal, boss, big, speedK, bloodSz, floor, ax, ay) {
  const d = BLOOD_POOL[bloodNext]; bloodNext = (bloodNext + 1) % BLOOD_MAX;
  if (!d.on) bloodAlive++;
  const a = dir + rand(-.62, .62);
  const s = rand(90, 380) * speedK * (big ? 1.22 : 1);
  d.on = true;
  d.x = x + rand(-7, 7); d.y = y + rand(-7, 7);
  d.vx = Math.cos(a) * s;
  d.vy = Math.sin(a) * s * .6 - rand(80, 210) * (big ? 1.15 : 1);
  d.life = rand(.3, .5); d.maxLife = d.life;
  d.size = bloodDropSize(boss, o.kind, big, bloodSz);
  d.col = pal[(Math.random() * pal.length) | 0];
  d.grav = bloodGravity(boss);
  d.kind = o.kind; d.big = big;
  d.splatR = bloodSplatRadius(boss, big, bloodSz);
  d.landsAng = a;
  d.floor = !!floor;
  d.floorX = ax; d.floorY = ay;
}
function spawnBlood(x, y, dir, opts) {
  if (!save.blood) return 0;
  const o = bloodSpawnOpts(opts);
  const pal = bloodPalette(o.kind);
  const bloodSz = Math.max(.05, tuneNum('fx.bloodSize', 1));
  const n = bloodDropCount(o.kind, o.dmg, o.heavy, o.crit);
  const boss = o.kind === 'boss';
  const speedK = 1 + Math.min(.9, o.dmg / 110);
  const big = o.heavy || o.crit;
  const quota = bloodSplatQuota(big, boss);
  const ax = opts && Number.isFinite(opts.ax) ? opts.ax : x;
  const ay = opts && Number.isFinite(opts.ay) ? opts.ay : y + 52;
  for (let i = 0; i < n; i++) spawnOneBloodDrop(x, y, dir, o, pal, boss, big, speedK, bloodSz, i < quota, ax, ay);
  return n;
}
function updateBloodDrop(d, dt) {
  d.life -= dt;
  const damp = Math.exp(-.7 * dt);
  d.vx *= damp; d.vy = d.vy * damp + d.grav * dt;
  d.x += d.vx * dt; d.y += d.vy * dt;
  const land = d.life <= 0 || (d.floor && d.vy > 0 && d.y >= d.floorY);
  if (!land) return;
  if (save.blood && d.floor) {
    // Only the few floor-marked drops leave a mark, always near the hit's ground point.
    const ja = rand(0, TAU), jr = rand(6, 16);
    addGroundBlood(d.floorX + Math.cos(ja) * jr, d.floorY + Math.sin(ja) * jr, d);
  }
  d.on = false;
  if (bloodAlive > 0) bloodAlive--;
}
function updateBlood(dt) {
  for (let i = 0; i < BLOOD_MAX; i++) {
    if (!BLOOD_POOL[i].on) continue;
    updateBloodDrop(BLOOD_POOL[i], dt);
  }
  updateGroundBlood(dt);
}

function updateParticles(dt) {
  // In-place compaction: no splice per dead particle, no new array.
  let w = 0;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) continue;
    const damp = Math.exp(-(p.drag || 0) * dt);
    p.vx *= damp; p.vy = p.vy * damp + (p.grav || 0) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.rot = (p.rot || 0) + (p.vr || 0) * dt;
    particles[w++] = p;
  }
  particles.length = w;
}

function updateTexts(dt) {
  let w = 0;
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    t.life -= dt;
    if (t.life <= 0) continue;
    t.y += t.vy * dt; t.x += t.vx * dt; t.vy *= Math.exp(-2.2 * dt);
    texts[w++] = t;
  }
  texts.length = w;
}

function updateAfterimages(dt) {
  let w = 0;
  for (let i = 0; i < afterimages.length; i++) {
    const a = afterimages[i];
    a.life -= dt;
    if (a.life > 0) afterimages[w++] = a;
  }
  afterimages.length = w;
}

/* ------------------------------------------------------------
   PLAYER ACTIONS
   ------------------------------------------------------------ */
function dashDirectionFor(p, mv) {
  const m = mv || STILL;
  let dx = m.x, dy = m.y;
  if (Math.hypot(dx, dy) < .15) {
    // Idle dash follows the floor aim: projected onto the screen plane so it
    // travels along the same arena line as the attack.
    const sd = Core.aimScreenDir(p.aimAngle);
    dx = sd.x; dy = sd.y;
  }
  const l = Math.hypot(dx, dy) || 1;
  return { x: dx / l, y: dy / l };
}
function tryDashFor(p, mv) {
  if (!p || p.dead || game.state !== 'playing' || p.dashCd > 0 || p.dashT > 0) return false;
  p.dashDir = dashDirectionFor(p, mv);
  p.dashT = .2 * Math.max(.05, tuneNum('speed.dashDuration', 1)); p.dashCd = 1.05 * (p.stats ? p.stats.dashCd : 1); p.ghostT = 0;
  p.dashHitIds = {};
  dashStaminaGain(p);
  // A dash never cancels a swing already in progress: the attack plays out to
  // the end. startAttackFor blocks any new attack while dashT > 0.
  p.queued = false; p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false; p.tapQueued = 0;
  setPlayerFacing(p, Math.atan2(p.dashDir.y, p.dashDir.x));
  if (!p.netIsRemote) {
    spawnDust(p.x, p.y, 5);
    smokePuff(p.x, p.y - 30, '#a69b8b', 2, 24);
    afterimages.push({ x: p.x, y: p.y, life: .26, maxLife: .26 });
  }
  if (typeof addBlackIceOnDash === 'function') addBlackIceOnDash(p);
  return true;
}
function dashStaminaGain(p) {
  if (!(p.stats && p.stats.dashStamGain > 0)) return;
  p.stam = Math.min(STAM_MAX, (p.stam == null ? STAM_MAX : p.stam) + p.stats.dashStamGain);
}

function tryDash() {
  if (game.state === 'playing' && arenaEntranceActive()) return false;
  if (game.state !== 'playing' || isGuest()) {
    if (isGuest() && game.state === 'playing') net.dashRequest = true;
    return false;
  }
  return tryDashFor(getLocalPlayer(), getMoveInput());
}

function attackChargeTier(charge) {
  return charge ? charge.tier : 0;
}
function attackChargeK(charge) {
  if (!charge) return 0;
  if (charge.tier >= 2) return 1;
  return clamp(charge.k || 0, 0, 1);
}
function meleeChainFor(p, charge) {
  // Charged hits use the weapon's heavy shape; taps keep the light chain.
  if (charge) return 2;
  if (game.time - p.lastAttackEnd < .58 && p.comboIndex < 2) return p.comboIndex + 1;
  return 0;
}
function attackStatsFor(p, charge, tier, k, chain) {
  if (charge) return chargedAttackStats(p, tier, k);
  return attackStats(p, chain);
}
function swingRateFor(p, tier, chain) {
  const wid = (p.weapon && p.weapon.id) || 'sword';
  const base = wid === 'axe' ? .72 : wid === 'spear' ? 1.28 : wid === 'unarmed' ? 1.12 : 1;
  return base * (tier >= 2 ? .7 : (chain === 2 ? .84 : 1));
}
function playLocalSwing(p, tier, chain) {
  if (!p.isLocal) return;
  Sound.sfx('swing', { rate: swingRateFor(p, tier, chain) });
}
function startAttackFor(p, charge) {
  if (!p || p.dead || game.state !== 'playing' || p.dashT > 0) return;
  const tier = attackChargeTier(charge);
  const k = attackChargeK(charge);
  const chain = meleeChainFor(p, charge);
  p.comboIndex = chain;
  const ast = attackStatsFor(p, charge, tier, k, chain);
  p.attack = {
    type: chain, t: 0, dur: ast.dur, hitAt: ast.hitAt, damage: ast.damage, range: ast.range, arc: ast.arc, width: ast.width,
    shape: ast.shape, heavy: ast.heavy, slow: ast.slow, lunge: ast.lunge,
    angle: p.aimAngle, hitDone: false, lunged: false, charge: tier, chargeK: k
  };
  // faceAng stays a screen-space direction for the 8-way sprite/model turn.
  setPlayerFacing(p, Core.floorToScreenAngle(p.attack.angle));
  p.queued = false;
  playLocalSwing(p, tier, chain);
}

function healMulFor(p) {
  if (!p || !p.stats || !p.stats.syn) return 1;
  const below = p.hp < p.maxHp * .5;
  let m = 1;
  if (below && p.stats.syn.redFrenzy) m += .3;
  if (below && p.stats.syn.lastStand) m += .3;
  return m;
}
function healPlayerBy(p, amount, label) {
  if (!p || p.dead || amount <= 0) return 0;
  const heal = Math.min(Math.round(amount), p.maxHp - p.hp);
  if (heal <= 0) return 0;
  p.hp += heal;
  addFloating(p.x + rand(-6, 6), p.y - 112, `+${heal}${label ? ' ' + label : ''}`, '#9fdd6a', 22);
  return heal;
}
function partyHealFromHit(st, damageDealt, mul) {
  if (!(st.partyHeal > 0) || !(damageDealt > 0)) return;
  const share = Math.max(1, damageDealt * st.partyHeal * mul);
  for (const ally of players) {
    if (ally && !ally.dead && ally.hp < ally.maxHp) healPlayerBy(ally, share);
  }
}
function meleeLifestealAndCombo(p, st, damageDealt) {
  const mul = healMulFor(p);
  if (st.lifesteal > 0 && !p.dead && p.hp < p.maxHp) {
    healPlayerBy(p, st.lifesteal * mul);
  }
  partyHealFromHit(st, damageDealt, mul);
  const prevCombo = game.combo - 1;
  if (comboMult() > Math.min(5, 1 + Math.floor(prevCombo / 4))) {
    addFloating(p.x, p.y - 136, `${comboMult()}x FURY`, '#ffd27a', 32);
  }
}
function rollMeleeCrit(dmg, st, roundResult, bonusCrit) {
  const chance = Math.min(1, (st.crit || 0) + (bonusCrit || 0));
  if (chance > 0 && Math.random() < chance) {
    const raw = dmg * (st.critMult || 2);
    return { dmg: roundResult ? Math.round(raw) : raw, crit: true };
  }
  return { dmg, crit: false };
}
function bossBaneDamage(dmg, b, st) {
  if (st.bane > 0 && b.hp <= b.maxHp * .5) dmg = Math.round(dmg * (1 + st.bane));
  if (st.staggerBoss > 0) dmg = Math.round(dmg * (1 + st.staggerBoss));
  return dmg;
}
function scoreMeleeHit(dmg, factor) {
  game.combo++;
  game.comboTimer = COMBO_WINDOW;
  game.maxCombo = Math.max(game.maxCombo, game.combo);
  const pts = Math.round(dmg * factor * comboMult());
  game.score += pts;
  return pts;
}
function bossStrikeFx(b, d, ang, heavy, cg, dmg, crit) {
  const hx = b.x - Math.cos(ang) * Math.min(d, b.radius * .7);
  const hy = b.y - 68 - Math.sin(ang) * 18;
  hitSparks(hx, hy, ang + Math.PI, heavy);
  if (cg >= 2) { sparkBurst(hx, hy, '#ffe6b0', 10, 460); shardBurst(hx, hy, '#ffd27a', 5, 320); }
  spawnBlood(hx, hy, ang, { dmg, crit, heavy, kind: 'boss', ax: b.x, ay: b.y });
  fx('hit', { x: hx, y: hy, a: ang + Math.PI, h: heavy ? 1 : 0, d: dmg, c: crit ? 1 : 0, k: 'boss', gx: b.x, gy: b.y });
  Sound.sfx('enemyHit', { gain: heavy ? (cg >= 2 ? 1 : .9) : 0.8 });
}
function bossHitTag(crit, heavy, cg) {
  if (crit) return heavy ? 'CRITICAL CLEAVE!' : 'CRIT!';
  if (cg >= 2) return 'MIGHTY BLOW!';
  return heavy ? 'CLEAVE!' : '';
}
function bossStrikeNumbers(b, pts, heavy, cg, crit) {
  const textY = Math.max(195, b.y - (b.top || 166));
  addFloating(b.x + rand(-20, 20), textY + rand(-8, 8),
    `+${formatScore(pts)}`, heavy ? '#ffd27a' : '#f2e6cc', heavy ? (cg >= 2 ? 38 : 34) : 27);
  const tag = bossHitTag(crit, heavy, cg);
  if (tag) addFloating(b.x + rand(-14, 14), textY - 36, tag, crit ? '#ffe27a' : '#ff8f4a', crit ? 29 : (cg >= 2 ? 30 : 25));
}
function hitBossWithMelee(p, b, a, st, heavy) {
  // Immune during the transformation trigger and rage cast: no health drop,
  // no combo, no score, no damage numbers; only the small IMMUNE cue.
  if (bossBlockedByTransform(b)) return;
  const cg = a.charge || 0; // 2 = full charged heavy hit, 1 = medium charged hit
  const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const flags = meleeSynergyFlags(p, st);
  const rolled = bossCritModifiers(rollMeleeCrit(bossBaneDamage(a.damage * (flags.grind ? 1.5 : 1), b, st), st, false, winterCritBonus(st, b)), b, st, p);
  rolled.dmg = Math.round(rolled.dmg * elementHitMul(st, b));
  const dmg = bossTransformDamage(b, flags.second ? rolled.dmg * 2 : rolled.dmg), crit = rolled.crit;
  if (dmg <= 0) { checkPhase(b); return; }
  const pts = scoreMeleeHit(dmg, 10);
  const dealt = Math.min(dmg, b.hp);
  b.hp = Math.max(0, b.hp - dmg);
  recordPlayerDamage(p, dealt);
  game.shake = Math.max(game.shake, meleeBossShake(heavy, cg));
  bossStrikeFx(b, d, ang, heavy, cg, dmg, crit);
  bossStrikeNumbers(b, pts, heavy, cg, crit);
  meleeHitCallouts(b, flags, 196, 170, 198);
  meleeLifestealAndCombo(p, st, dealt);
  if (typeof applyElementalOnHit === 'function') applyElementalOnHit(p, st, b, true, crit, flags);
  if (b.hp > 0) applyMeleeKnockback(p, b, st, heavy, true);
  if (b.hp <= 0) killBoss();
  else checkPhase(b);
}
function enemyStrikeFx(e, ang, heavy, cg, dmg, crit) {
  const hx = e.x - Math.cos(ang) * 8, hy = e.y - 52 - Math.sin(ang) * 6;
  hitSparks(hx, hy, ang + Math.PI, heavy);
  if (cg >= 2) { sparkBurst(hx, hy, '#ffe6b0', 8, 400); shardBurst(hx, hy, '#ffd27a', 4, 280); }
  spawnBlood(hx, hy, ang, { dmg, crit, heavy, kind: 'foe', ax: e.x, ay: e.y });
  fx('hit', { x: hx, y: hy, a: ang + Math.PI, h: heavy ? 1 : 0, d: dmg, c: crit ? 1 : 0, k: 'foe', gx: e.x, gy: e.y });
  Sound.sfx('enemyHit', { gain: heavy ? (cg >= 2 ? 1 : .9) : 0.8 });
}
function enemyStrikeNumbers(e, pts, heavy, cg, crit) {
  addFloating(e.x + rand(-12, 12), e.y - 108, `+${formatScore(pts)}`, heavy ? '#ffd27a' : '#f2e6cc', heavy ? (cg >= 2 ? 32 : 28) : 22);
  if (crit) addFloating(e.x + rand(-10, 10), e.y - 136, 'CRIT!', '#ffe27a', 24);
  if (cg >= 2) addFloating(e.x + rand(-10, 10), e.y - (crit ? 162 : 136), 'CRUSH!', '#ffb04a', 26);
}
function applyEnemyStagger(e, st, cg) {
  // A full charged hit always staggers a stage foe: bigger hit reaction.
  if (e.hp > 0 && cg >= 2) {
    e.staggerT = Math.max(e.staggerT || 0, .7); e.state = 'idle'; e.stateT = 0; e.cd = Math.max(e.cd || 0, .5);
  }
  if (e.hp > 0 && st.stagger > 0 && Math.random() < st.stagger) {
    e.staggerT = Math.max(e.staggerT, .6); e.state = 'idle'; e.stateT = 0; e.cd = Math.max(e.cd || 0, .45);
    addFloating(e.x + rand(-8, 8), e.y - 132, 'STAGGER', '#ffe27a', 22);
  }
}
const KNOCKBACK_DECAY = 9.5;
const KNOCKBACK_HEAVY_MUL = 1.2;
const KNOCKBACK_BOSS_RESIST = .18;
const KNOCKBACK_BOSS_CAP = 46;
function meleeKnockbackDistance(p, st, heavy) {
  const base = (p && p.stats && p.stats.knockbackBase) || (classFor(p && p.classId).mods.knockback || 120);
  const bonus = 1 + ((st && st.knockback) || 0);
  return base * bonus * (heavy ? KNOCKBACK_HEAVY_MUL : 1);
}
/** Push target away from a point on the floor plane. Sets decaying velocity. */
function pushTargetFromPoint(p, target, dist) {
  let fx = target.x - p.x, fy = (target.y - p.y) / GYS;
  let d = Math.hypot(fx, fy);
  if (d < .001) { const a = (p && p.aimAngle) || 0; fx = Math.cos(a); fy = Math.sin(a); d = 1; }
  const v = dist * KNOCKBACK_DECAY;
  target.pushX = (target.pushX || 0) + fx / d * v;
  target.pushY = (target.pushY || 0) + fy / d * v * GYS;
  return { x: fx / d, y: fy / d };
}
const KNOCKBACK_CANCEL_RECOVER = .22;
const KNOCKBACK_CANCEL_CD = .55;
function isBossKnockbackTarget(target, isBoss) {
  return !!(isBoss || target.isBoss || target.kind === 'boss' || target.boss);
}
function cancelEnemyAttackOnKnockback(target, st) {
  // A knockback cancels a regular foe's windup or swing. Drop its pending
  // ground marker, reset it to idle with a short recovery and a cooldown.
  if (target.state !== 'wind' && target.state !== 'recover') return false;
  if (target.attackTg && !target.attackTg.dead) target.attackTg.dead = true;
  target.attackTg = null;
  target.state = 'idle'; target.stateT = 0; target.moving = false;
  target.staggerT = Math.max(target.staggerT || 0, KNOCKBACK_CANCEL_RECOVER);
  // A cancelled attack gets the short cancel cooldown, never the rest of its
  // original windup + recover + gap cycle.
  target.cd = KNOCKBACK_CANCEL_CD;
  if (st && st.knockStagger) target.staggerT = Math.max(target.staggerT, .28);
  return true;
}
function applyKnockbackStagger(target, st, isBoss) {
  if (!target || target.hp <= 0) return false;
  if (isBossKnockbackTarget(target, isBoss)) return false;
  if (target.state === 'idle') {
    const stagger = st && st.knockStagger ? .28 : .12;
    target.staggerT = Math.max(target.staggerT || 0, stagger);
    return false;
  }
  return cancelEnemyAttackOnKnockback(target, st);
}
function applyMeleeKnockback(p, target, st, heavy, isBoss) {
  if (!p || !target || target.hp <= 0) return 0;
  let dist = meleeKnockbackDistance(p, st, heavy);
  if (isBoss) dist = Math.min(KNOCKBACK_BOSS_CAP, dist * KNOCKBACK_BOSS_RESIST);
  pushTargetFromPoint(p, target, dist);
  if (!isBoss) applyKnockbackStagger(target, st, false);
  if (typeof applyKnockbackCombos === 'function') applyKnockbackCombos(p, st, target, isBoss);
  return dist;
}
function stepPushVelocity(obj, dt, margin) {
  const px = obj.pushX || 0, py = obj.pushY || 0;
  if (Math.abs(px) < .5 && Math.abs(py) < .5) { obj.pushX = 0; obj.pushY = 0; return; }
  obj.x += px * dt; obj.y += py * dt;
  const k = Math.exp(-KNOCKBACK_DECAY * dt);
  obj.pushX = px * k; obj.pushY = py * k;
  if (clampObjToArena(obj, margin)) { obj.pushX *= .15; obj.pushY *= .15; }
}
function hitEnemyWithMelee(p, e, a, st, heavy) {
  const cg = a.charge || 0;
  const dx = e.x - p.x, dy = e.y - p.y, ang = Math.atan2(dy, dx);
  const rolled = enemyMeleeRoll(p, e, a, st);
  const dmg = rolled.dmg, crit = rolled.crit;
  const pts = scoreMeleeHit(dmg, 6);
  const dealt = Math.min(dmg, e.hp);
  e.hp = Math.max(0, e.hp - dmg);
  recordPlayerDamage(p, dealt);
  e.flashT = cg >= 2 ? .18 : .1;
  game.shake = Math.max(game.shake, enemyMeleeShake(heavy, cg));
  enemyStrikeFx(e, ang, heavy, cg, dmg, crit);
  enemyStrikeNumbers(e, pts, heavy, cg, crit);
  meleeHitCallouts(e, rolled, 0, 150, 174);
  meleeLifestealAndCombo(p, st, dealt);
  if (typeof applyElementalOnHit === 'function') applyElementalOnHit(p, st, e, false, crit, rolled);
  if (e.hp > 0) applyMeleeKnockback(p, e, st, heavy, false);
  applyEnemyStagger(e, st, cg);
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  if (!e || e._killed) return;
  e._killed = true;
  undercurrentKillHeal(e);
  Sound.sfx('enemyDeath');
  if (IB.EnemyArt && IB.EnemyArt.death) IB.EnemyArt.death(e);
  const idx = enemies.indexOf(e);
  if (idx >= 0) enemies.splice(idx, 1);
  game.stageKilled = Math.min(game.stageTotal, game.stageKilled + 1);
  // No ring of fire on death: only a little dust and falling debris.
  const dbCol = tuneAuto('fx.deathBurstColor', '');
  const dbSz = Math.max(.05, tuneNum('fx.deathBurstSize', 1));
  killEnemyDust(e, dbCol, dbSz);
  spawnDust(e.x, e.y, 4);
  game.shake = Math.max(game.shake, 8);
  addFloating(e.x, e.y - 84, 'FOE SLAIN', '#ffd27a', 24, 800, .8);
  killEnemyFx(e);
}
function killEnemyDust(e, dbCol, dbSz) {
  smokePuff(e.x, e.y - 30, dbCol || '#3a2c24', 4, 34 * dbSz);
  shardBurst(e.x, e.y - 40, dbCol || '#8c7a66', 6, 280, dbSz);
}
function killEnemyFx(e) {
  fx('kill', { x: e.x, y: e.y - 50, k: e.kind, ek: e.art, ex: e.x, ey: e.y, sd: e.seed || 0, f: e.faceX || 1 });
}
/* Weapon hit test: exact overlap between the attack's hit area (drawn by
   Art.drawPlayerAttack from the middle of the player sprite along a.angle)
   and the target's circle of radius tr at its sprite middle. A cone is a
   circular sector; a line is a forward rectangle. Both anchors move up by
   the same sprite-middle offset, so hit reach stays the same while the swing
   starts at the body instead of the feet. Ground markers are not moved. */
function meleeShapeHits(a, px, py, tx, ty, tr) {
  const o = Core.playerMidPoint(px, py), t = Core.playerMidPoint(tx, ty);
  return Core.floorMeleeHits(a, o.x, o.y, t.x, t.y, tr);
}
function bossIntroImmune(b) {
  if (game.time - b.blockT > .4) {
    b.blockT = game.time;
    addFloating(b.x, Math.max(200, b.y - (b.top || 166) + 6), 'SPAWNING · IMMUNE', '#9fd8ff', 26, 800, .75);
    sparkBurst(b.x + rand(-34, 34), b.y - 84, b.aura || '#9fd8ff', 5, 220);
  }
  game.shake = Math.max(game.shake, 2);
}
function spawnEnemyImmune(e) {
  if (e.spawnT >= ENEMY_SPAWN_T * Math.max(.05, tuneNum('spawn.timing', 1))) return false;
  // Still clawing out of the ground: cannot be hit and takes no damage.
  if (game.time - (e.blockT == null ? -9 : e.blockT) > .4) {
    e.blockT = game.time;
    addFloating(e.x, e.y - 120, 'SPAWNING · IMMUNE', '#9fd8ff', 20, 800, .55);
  }
  return true;
}
function applyMeleeToBoss(p, a, st, heavy) {
  const b = boss;
  if (!isBossAlive() || !b) return;
  // While the boss spawns in it cannot be hit or affected by anything:
  // no damage, no combo, no score, no damage numbers and no hit effects.
  if (b.state === 'intro') { bossIntroImmune(b); return; }
  if (meleeShapeHits(a, p.x, p.y, b.x, b.y, b.radius)) hitBossWithMelee(p, b, a, st, heavy);
}
function applyMeleeToEnemy(p, e, a, st, heavy) {
  if (spawnEnemyImmune(e)) return;
  if (meleeShapeHits(a, p.x, p.y, e.x, e.y, e.r || 20)) hitEnemyWithMelee(p, e, a, st, heavy);
}
function trySkewerMelee(p, a, st, heavy) {
  if (a.shape !== 'line' || !st.syn || !st.syn.skewer) return false;
  if (!applySkewerLine(p, a, st, heavy)) return false;
  addFloating(p.x, p.y - 136, 'SKEWER!', '#7ff0d0', 24);
  return true;
}
function skewerAlong(p, e, c, s) {
  const o = Core.playerMidPoint(p.x, p.y), t = Core.playerMidPoint(e.x, e.y);
  const dx = t.x - o.x, dy = (t.y - o.y) / GYS;
  return { along: dx * c + dy * s, perp: Math.abs(-dx * s + dy * c) };
}
function skewerTargetAt(p, e, c, s, maxAlong, halfW) {
  const q = skewerAlong(p, e, c, s);
  return q.along >= 0 && q.along <= maxAlong && q.perp <= halfW;
}
function skewerLineTargets(p, a) {
  const angle = a.angle || 0, c = Math.cos(angle), s = Math.sin(angle);
  const maxAlong = (a.range || 120) * 1.35, halfW = Math.max(16, (a.width || 26) * .75);
  const out = [];
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e || spawnEnemyImmune(e)) continue;
    if (skewerTargetAt(p, e, c, s, maxAlong, halfW)) out.push({ e, along: skewerAlong(p, e, c, s).along });
  }
  out.sort((u, v) => u.along - v.along);
  return out;
}
function applySkewerLine(p, a, st, heavy) {
  const hits = skewerLineTargets(p, a);
  for (let i = 0; i < Math.min(2, hits.length); i++) hitEnemyWithMelee(p, hits[i].e, a, st, heavy);
  return hits.length > 0;
}
function doMeleeHit(p, a) {
  if (game.state !== 'playing') return;
  if (net.pvp) { pvpMeleeHit(p, a); return; }
  const heavy = !!a.heavy || a.type === 2;
  const st = p.stats || emptyStats();
  applyMeleeToBoss(p, a, st, heavy);
  if (trySkewerMelee(p, a, st, heavy)) return;
  // Stage foes use the same weapon hit area.
  for (let ei = enemies.length - 1; ei >= 0; ei--) {
    const e = enemies[ei];
    if (e) applyMeleeToEnemy(p, e, a, st, heavy);
  }
}

/* PvP duels use the same floor-plane swing test against the rival fighter.
   A hit goes through the normal hurtPlayer guard: front block, armor, parry,
   dash i-frames and stamina all behave like the rest of the game. The duel
   only shortens the post-hit mercy window so back-and-forth exchanges land. */
function pvpBaseDamage(a) {
  return Math.max(1, Math.round(a.damage || 10));
}
function pvpHeavyAttack(a) {
  return !!a.heavy || a.type === 2;
}
function pvpPlayerStats(p) {
  return p.stats || emptyStats();
}
function pvpMeleeFx(p, target, heavy, dmg, crit) {
  const ang = Math.atan2(target.y - p.y, target.x - p.x);
  const hx = target.x - Math.cos(ang) * 8, hy = target.y - 52 - Math.sin(ang) * 6;
  hitSparks(hx, hy, ang + Math.PI, heavy);
  if (crit) { sparkBurst(hx, hy, '#ffe6b0', 8, 400); addFloating(target.x + rand(-10, 10), target.y - 136, 'CRIT!', '#ffe27a', 24); }
  spawnBlood(hx, hy, ang, { dmg, crit, heavy, kind: 'foe', ax: target.x, ay: target.y });
  fx('hit', { x: hx, y: hy, a: ang + Math.PI, h: heavy ? 1 : 0, d: dmg, c: crit ? 1 : 0, k: 'foe', gx: target.x, gy: target.y });
  Sound.sfx('enemyHit', { gain: heavy ? .9 : .8 });
}
function pvpAttackAllowed(p) {
  return !!(p && game.state === 'playing');
}
function shortenPvpInvuln(target) {
  // Short block/back-to-back window: blocked hits keep no invulnerability.
  if (target.hurtInvuln > .16) target.hurtInvuln = .16;
}
/** 2v2 team index (0 = TEAM A, 1 = TEAM B); null in other modes. */
function pvpTeamFor(p) {
  if (!net.pvp || pvpModeId() !== '2v2' || !p) return null;
  return (p.slot | 0) < 2 ? 0 : 1;
}
function pvpSameTeam(a, b) {
  const ta = pvpTeamFor(a);
  return ta !== null && ta === pvpTeamFor(b);
}
/** Living rivals this fighter may hit: never a teammate in 2v2. */
function pvpValidTargets(p) {
  return players.filter(t => t !== p && !t.dead && !pvpSameTeam(p, t));
}
function pvpApplyMeleeHit(p, target, a) {
  const heavy = pvpHeavyAttack(a);
  const rolled = rollMeleeCrit(pvpBaseDamage(a), pvpPlayerStats(p), true);
  const dmg = rolled.dmg;
  const src = { cat: 'players', key: 'pvp' + p.netId, name: p.name, color: p.color };
  if (!hurtPlayer(target, dmg, p.x, p.y, heavy ? 1 : .6, src)) return false;
  pvpMeleeFx(p, target, heavy, dmg, rolled.crit);
  if (!target.dead) shortenPvpInvuln(target);
  return target.dead;
}
function pvpCheckRoundEnd(p, fallen) {
  if (net.mode !== 'host' || !net.pvp) return false;
  if (game.state !== 'playing') return false;
  if (pvpModeId() === '2v2') {
    if (players.some(t => !t.dead && !pvpSameTeam(t, p))) return false;
    endPvpRound(p, fallen);
    return true;
  }
  const alive = players.filter(t => !t.dead);
  if (alive.length > 1 || !alive.length) return false;
  endPvpRound(alive[0], fallen);
  return true;
}
function pvpMeleeHit(p, a) {
  if (!pvpAttackAllowed(p)) return;
  let fallen = null;
  for (const target of pvpValidTargets(p)) {
    if (!meleeShapeHits(a, p.x, p.y, target.x, target.y, target.r || 20)) continue;
    if (pvpApplyMeleeHit(p, target, a)) fallen = target;
  }
  if (fallen) pvpCheckRoundEnd(p, fallen);
}

/** End one PvP round on the host and show the result on both screens. */
function endPvpRound(winner, loser) {
  if (net.mode !== 'host' || !net.pvp) return;
  if (game.state !== 'playing') return;
  game.state = 'ended';
  resetInput();
  setTouchVisible(false);
  const info = {
    pvp: true, abandoned: false,
    winnerId: winner.netId, winnerName: winner.name,
    loserId: loser ? loser.netId : null, loserName: loser ? loser.name : '',
    winnerTeam: pvpModeId() === '2v2' ? pvpTeamFor(winner) : null
  };
  game.endInfo = info;
  showDuelEnd(info, false);
  hostSendSnapshot();
}

/* ------------------------------------------------------------
   HAZARDS
   ------------------------------------------------------------ */
function addTelegraph(tg) {
  tg.t = 0;
  tg.delay = Math.max(.05, tg.delay);
  // One shared fighter scale: every ground marker and its hit test use the
  // same scaled geometry. Line attacks scale their own len/width at source.
  if (tg.shape === 'circle') tg.r *= FIGHTER_SCALE;
  else if (tg.shape === 'cone') { tg.length *= FIGHTER_SCALE; tg.half *= FIGHTER_SCALE; }
  if (!tg.fx) tg.fx = tg.shape === 'circle' ? 'explosion' : 'wind';
  // Marker style = the boss that owns the attack, so every marker of one boss
  // looks the same on every screen. Stage foes and arena hazards use 'foe'.
  if (!tg.style) tg.style = (boss && boss.key) ? boss.key : 'foe';
  tg.dead = false;
  telegraphs.push(tg);
  return tg;
}

function groundHitFx(pt, r, color, opts, fx) {
  spawnTelegraphBurst(fx, pt.x, pt.y, r, color);
  impactBurst(pt.x, pt.y, color, opts.big ? 16 : 11);
  if (opts.rock) shardBurst(pt.x, pt.y, '#514238', 8, 380);
  game.shake = Math.max(game.shake, opts.big ? 16 : 8);
}
function groundHitOnHit(pt, r, dmg, color, opts, fx) {
  if (boss && boss.state === 'dying') return;
  for (const p of players) {
    if (p.dead) continue;
    if (inGroundCircle(p.x, p.y, pt.x, pt.y, r)) hurtPlayer(p, dmg, pt.x, pt.y, opts.force || .95, opts.src);
  }
  groundHitFx(pt, r, color, opts, fx);
}
function addGroundHit(x, y, r, delay, dmg, color, opts) {
  opts = opts || {};
  const pt = clampPointToArena(x, y, 34);
  const fx = opts.fx || 'explosion';
  const tg = addTelegraph({
    shape: 'circle', x: pt.x, y: pt.y, r, delay, color, fx,
    style: opts.style || ((opts.src && opts.src.cat === 'env') ? 'foe' : null),
    onHit: null
  });
  tg.onHit = () => groundHitOnHit(pt, tg.r, dmg, color, opts, fx);
  return tg;
}

function makeEmber(x, y, ang, speed, dmg, color, dark, fx) {
  // ang is a floor-plane azimuth: velocity follows the squashed floor axes.
  return {
    kind: 'ember', fx: fx || 'fireball', x, y, ang, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed * GYS, r: 12 * FIGHTER_SCALE,
    damage: dmg, color: color || '#ff8a3a', dark: dark || '#8a2a12', life: 4.8, age: 0, trail: [], seed: rand(0, 6)
  };
}

function addRing(x, y, speed, thickness, damage, color, maxR, bound, style) {
  const st = style || ((boss && boss.key) ? boss.key : 'foe');
  rings.push({ x, y, r: 14 * FIGHTER_SCALE, speed, thickness: thickness * FIGHTER_SCALE, damage, color, maxR: (maxR || 360) * FIGHTER_SCALE, bound: (bound || 0) * FIGHTER_SCALE, hitIds: {}, age: 0, style: st });
}
// Expanding shockwave rings must stay inside the ground marker that released
// them: the ring stops at (marker radius - half its thickness) and damage is
// also clamped to the marker circle, so nothing outside the marker is hit.
function addBoundedRing(x, y, speed, thickness, damage, color, markerR) {
  return addRing(x, y, speed, thickness, damage, color, Math.max(1, markerR - thickness * .5), markerR);
}

function telegraphPull(t, dt) {
  // Maelstrom-style hazards drag players toward their centre while they charge.
  if (!t.pull) return;
  for (const p of players) {
    if (p.dead || p.dashT > 0) continue;
    const dx = t.pull.x - p.x, fdy = (t.pull.y - p.y) / GYS, d = Math.hypot(dx, fdy);
    if (d < t.pull.r && d > 14) {
      const k = t.pull.force * (1 - d / t.pull.r * .55);
      p.x += dx / d * k * dt; p.y += fdy / d * GYS * k * dt;
    }
  }
}
function updateTelegraphs(dt) {
  let w = 0;
  for (let i = 0; i < telegraphs.length; i++) {
    const t = telegraphs[i];
    if (!t.dead) {
      t.t += dt;
      telegraphPull(t, dt);
      if (t.t >= t.delay) {
        t.dead = true;
        if (t.onHit) t.onHit();
      }
    }
    if (!t.dead) telegraphs[w++] = t;
  }
  telegraphs.length = w;
}
function emitRingParticle(r) {
  const a = rand(0, TAU);
  addParticle({
    x: r.x + Math.cos(a) * r.r, y: r.y + Math.sin(a) * r.r * GYS, vx: Math.cos(a) * 60, vy: rand(-80, -20),
    life: rand(.25, .5), size: rand(2.5, 5), color: r.color, shape: 'ember', grav: -40, drag: 1.8
  });
}
function ringDamagesPlayer(r, p) {
  if (!inGroundRing(p.x, p.y, r.x, r.y, r.r, r.thickness)) return;
  if (r.bound && !inGroundCircle(p.x, p.y, r.x, r.y, r.bound)) return;
  if (hurtPlayer(p, r.damage, r.x, r.y, .7)) r.hitIds[p.netId] = true;
  else if (p.dashT > 0) r.hitIds[p.netId] = true;
}
function ringDamagePlayers(r) {
  if (r.damage <= 0) return;
  for (const p of players) {
    if (p.dead || r.hitIds[p.netId]) continue;
    ringDamagesPlayer(r, p);
  }
}
function updateRings(dt) {
  let w = 0;
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    r.age += dt;
    r.r += r.speed * dt;
    if (r.r > r.maxR) continue;
    if (Math.random() < dt * 34) emitRingParticle(r);
    ringDamagePlayers(r);
    rings[w++] = r;
  }
  rings.length = w;
}

function updateProjectileTrail(p) {
  // Reuse the oldest trail point instead of allocating a new object per frame.
  if (p.trail.length >= 9) { const q = p.trail.shift(); q.x = p.x; q.y = p.y; p.trail.push(q); }
  else p.trail.push({ x: p.x, y: p.y });
}
function emitProjectileTrail(p, dt, phgt) {
  if (Math.random() >= dt * 38) return;
  // Trail embers leave the airborne sprite, not its floor shadow point.
  const fl = Core.projectileFlight(p.age, p.seed);
  addParticle({
    x: p.x + rand(-4, 4), y: p.y - fl.lift * phgt + rand(-4, 4), vx: rand(-26, 26) - p.vx * .08, vy: rand(-60, -10),
    life: rand(.2, .45), size: rand(2, 4.5), color: p.color, shape: 'ember', grav: -30, drag: 2
  });
}
function projectileOutOfBounds(p) {
  return p.age > p.life || p.x < -70 || p.x > W + 70 || p.y < -90 || p.y > H + 70;
}
function projectileArenaOut(p) {
  return !Core.inArenaFloor(p.x, p.y, Math.max(0, Number(p.r) || 0), ARENA);
}
function projectileEdgePoint(p) {
  return Core.clampToArenaFloor(p.x, p.y, Math.max(0, Number(p.r) || 0), ARENA);
}
function projectileHitsPlayer(p, pl) {
  if (!inGroundCircle(pl.x, pl.y, p.x, p.y, p.r + 22)) return false;
  if (pl.dashT > 0) {
    addFloating(pl.x, pl.y - 118, 'DODGED', '#d9e6d2', 24);
    sparkBurst(p.x, p.y, '#e8dcc0', 5, 260);
    return true;
  }
  if (hurtPlayer(pl, p.damage, p.x, p.y, .75, p.src)) return true;
  return pl.hurtInvuln > 0;
}
function projectileHitAnyPlayer(p) {
  if (game.state !== 'playing') return false;
  for (const pl of players) {
    if (pl.dead) continue;
    // Projectiles travel on the floor plane: match their ground circle to
    // the player's foot circle on the same squashed plane.
    if (projectileHitsPlayer(p, pl)) return true;
  }
  return false;
}
function updateProjectiles(dt) {
  let w = 0;
  const pspeed = Math.max(.05, tuneNum('projectile.speed', 1));
  const phgt = Math.max(0, tuneNum('projectile.height', 1));
  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    p.age += dt;
    p.x += p.vx * pspeed * dt; p.y += p.vy * pspeed * dt;
    updateProjectileTrail(p);
    emitProjectileTrail(p, dt, phgt);
    const edgeOut = projectileArenaOut(p);
    const gone = edgeOut || projectileOutOfBounds(p) || projectileHitAnyPlayer(p);
    if (gone) {
      const a = Math.atan2(p.vy, p.vx);
      // Projectiles stop at the arena rim: clamp the burst to the edge so no
      // orb sprite or its impact ever sits or travels outside the floor.
      const at = edgeOut ? projectileEdgePoint(p) : p;
      p.x = at.x; p.y = at.y;
      emberBurst(p.x, p.y, p.color, 5, 200, 1.4, a);
      continue;
    }
    projectiles[w++] = p;
  }
  projectiles.length = w;
}

/* ------------------------------------------------------------
   PASSIVE BOONS — HOMING PROJECTILES + DAMAGE ZONES
   ------------------------------------------------------------ */
function takePassiveProj() {
  const o = passiveProjPool.pop() || { hitIds: {} };
  if (!o.hitIds) o.hitIds = {};
  for (const k in o.hitIds) delete o.hitIds[k];
  return o;
}
function releasePassiveProj(pr) {
  if (pr && passiveProjPool.length < PASSIVE_PROJ_MAX) passiveProjPool.push(pr);
}
function clearPassiveProjectiles() {
  for (let i = 0; i < passiveProjectiles.length; i++) releasePassiveProj(passiveProjectiles[i]);
  passiveProjectiles.length = 0;
}
function clearPassiveEffects() {
  clearPassiveProjectiles();
  passiveZones.length = 0;
  passiveClearPending = false;
  for (const p of players) resetPlayerPassiveTimers(p);
}
function resetPlayerPassiveTimers(p) {
  if (!p) return;
  p.passiveProjT = 0; p.passiveZoneT = 0; p.passiveZonePulse = 0;
  if (p.passiveZoneView) { p.passiveZoneView = null; }
}
function passiveFloorDist(ax, ay, bx, by) { return Math.hypot(ax - bx, (ay - by) / GYS); }
function passiveEnemySpawnImmune(e) {
  return !!(e && e.spawnT < ENEMY_SPAWN_T * Math.max(.05, tuneNum('spawn.timing', 1)));
}
function passiveHitFx(x, y, color, count, heavy) {
  sparkBurst(x, y, color || '#f2e6cc', count || 4, heavy ? 300 : 210);
  if (heavy) shardBurst(x, y, color || '#f2e6cc', 3, 200);
}
function passiveKnockback(p, target, kb, isBoss) {
  if (!p || !target || target.hp <= 0) return 0;
  const st = p.stats || emptyStats();
  let dist = Math.max(0, Number(kb)) * (1 + (st.knockback || 0));
  if (isBoss) dist = Math.min(KNOCKBACK_BOSS_CAP, dist * KNOCKBACK_BOSS_RESIST);
  pushTargetFromPoint(p, target, dist);
  if (!isBoss) applyKnockbackStagger(target, st, false);
  if (typeof applyKnockbackCombos === 'function') applyKnockbackCombos(p, st, target, isBoss);
  return dist;
}
function passiveFloatingColor(p) {
  const pz = p && p.stats && (p.stats.passiveZone || p.stats.passiveProjectile);
  return (pz && pz.color) || (p && p.color) || '#f2e6cc';
}
function passiveEnemyVisual(p, e, d, col, heavy) {
  addFloating(e.x + rand(-8, 8), e.y - (heavy ? 118 : 104), `-${d}`, col, heavy ? 24 : 20, 800, .55);
  passiveHitFx(e.x, e.y - 46, col, heavy ? 6 : 4, !!heavy);
  if (p && p.isLocal) Sound.sfx('passiveHit', { gain: heavy ? .50 : .34, rate: heavy ? .92 : 1.08 });
}
/* Art hits count as the player's hits for every elemental boon and Rune
   Combo, but never for Temper Bonds or Temper counters. */
function artElementalHit(p, target, isBoss) {
  const st = p && p.stats;
  if (!st || !st.elements || !target) return;
  p.elemHits = (p.elemHits || 0) + 1;
  const flags = { storm: !!(hasEl(st, 'stormCall') && p.elemHits % 5 === 0), tide: !!(hasEl(st, 'tidecall') && p.elemHits % 8 === 0) };
  applyElementalOnHit(p, st, target, isBoss, false, flags);
}
function elementIdsForPlayer(p, out) {
  if (!Core.elementPresence) { if (out) out.length = 0; return out || []; }
  return Core.elementPresence((p && p.upgrades) || [], out);
}
function parseElementIds(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const out = [];
  for (const id of list) if (Core.ELEMENTS[id] && out.indexOf(id) === -1) out.push(id);
  return out;
}
function passiveDamageEnemy(p, e, dmg, kb, heavy) {
  if (!e || e.hp <= 0) return 0;
  const scaled = p && p.stats ? dmg * elementHitMul(p.stats, e) : dmg;
  const d = Math.max(1, Math.round(scaled));
  scoreMeleeHit(d, 4);
  const dealt = Math.min(d, e.hp);
  e.hp = Math.max(0, e.hp - d);
  recordPlayerDamage(p, dealt);
  e.flashT = Math.max(e.flashT || 0, .09);
  passiveEnemyVisual(p, e, d, passiveFloatingColor(p), heavy);
  artElementalHit(p, e, false);
  if (e.hp <= 0) { killEnemy(e); return dealt; }
  if (kb > 0) passiveKnockback(p, e, kb, false);
  return dealt;
}
function passiveBossVisual(p, b, finalDmg, col, heavy) {
  const ty = Math.max(196, b.y - (b.top || 166));
  addFloating(b.x + rand(-16, 16), ty + rand(-6, 6), `-${finalDmg}`, col, heavy ? 28 : 23, 800, .6);
  passiveHitFx(b.x, b.y - 84, col, heavy ? 7 : 4, !!heavy);
  if (p && p.isLocal) Sound.sfx('passiveHit', { gain: heavy ? .52 : .36, rate: heavy ? .9 : 1.05 });
}
function passiveBossAfterHit(p, b, kb) {
  if (b.hp <= 0) { killBoss(); return; }
  if (kb > 0) passiveKnockback(p, b, kb, true);
  checkPhase(b);
}
function passiveDamageBoss(p, b, dmg, kb, heavy) {
  if (!b || b.hp <= 0 || b.state === 'intro' || bossTfImmune(b)) return 0;
  dmg = artElementDamage(p, dmg, b);
  const finalDmg = bossTransformDamage(b, Math.max(1, Math.round(dmg)));
  if (finalDmg <= 0) { checkPhase(b); return 0; }
  scoreMeleeHit(finalDmg, 8);
  const dealt = Math.min(finalDmg, b.hp);
  b.hp = Math.max(0, b.hp - finalDmg);
  recordPlayerDamage(p, dealt);
  passiveBossVisual(p, b, finalDmg, passiveFloatingColor(p), heavy);
  artElementalHit(p, b, true);
  passiveBossAfterHit(p, b, kb);
  return dealt;
}
function artElementDamage(p, dmg, target) {
  if (!p || !p.stats) return dmg;
  return dmg * elementHitMul(p.stats, target);
}
function passiveBossAvailable(b, hitIds) {
  if (!b || b.hp <= 0 || b.state === 'intro' || b.state === 'dying' || bossTfImmune(b)) return false;
  return !(hitIds && hitIds.boss);
}
function passiveNearestEnemy(p, x, y, maxRange) {
  let best = null, bestD = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e || e.hp <= 0 || passiveEnemySpawnImmune(e)) continue;
    if (passiveFloorDist(p.x, p.y, e.x, e.y) > maxRange) continue;
    const d = passiveFloorDist(x, y, e.x, e.y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}
function passiveNearestTarget(p, x, y, maxRange) {
  // Nearest living enemy on the floor plane, inside the boon's range of the owner.
  const e = passiveNearestEnemy(p, x, y, maxRange);
  const bestD = e ? passiveFloorDist(x, y, e.x, e.y) : Infinity;
  if (!passiveBossAvailable(boss, null)) return e;
  const pad = maxRange + (boss.radius || 40) * .5;
  if (passiveFloorDist(p.x, p.y, boss.x, boss.y) > pad) return e;
  if (passiveFloorDist(x, y, boss.x, boss.y) < bestD) return boss;
  return e;
}
function passiveTargetId(t) { return t === boss ? 'boss' : String(t.id); }
function passiveSpawnPoint(p, ang) {
  // Floor-plane spawn in front of the player; the renderer lifts the 32 px
  // sprite to weapon height so it reads as leaving the hand.
  return { x: p.x + Math.cos(ang) * 26 * FIGHTER_SCALE, y: p.y + Math.sin(ang) * 26 * FIGHTER_SCALE * GYS };
}
function passiveFireSound(p, ps) {
  if (!p.isLocal) return;
  const rate = ps.id === 'dancingAxe' ? .84 : 1.06;
  Sound.sfx('passiveFire', { gain: .38, rate: rate });
}
function spawnPassiveProjectile(p, ps, target) {
  if (passiveProjectiles.length >= PASSIVE_PROJ_MAX) return null;
  const ang = Math.atan2((target.y - p.y) / GYS, target.x - p.x);
  const at = passiveSpawnPoint(p, ang);
  const pr = takePassiveProj();
  pr.owner = p; pr.ownerId = p.netId; pr.id = ps.id; pr.fx = ps.fx; pr.color = ps.color; pr.tint = ps.tint || null;
  pr.els = elementIdsForPlayer(p);
  pr.x = at.x; pr.y = at.y; pr.ang = ang; pr.target = target;
  pr.speed = PASSIVE_PROJ_SPEED[ps.id] || 550; pr.turnRate = 8.5;
  pr.range = ps.range; pr.damage = ps.damage; pr.knockback = ps.knockback;
  pr.pierceLeft = ps.pierces || 0; pr.age = 0; pr.life = 4; pr.seed = rand(0, 6);
  pr.hitIds = pr.hitIds || {};
  for (const k in pr.hitIds) delete pr.hitIds[k];
  passiveProjectiles.push(pr);
  passiveFireSound(p, ps);
  return pr;
}
function passiveProjectileFor(p) {
  if (!p || p.dead) return null;
  return p.stats ? p.stats.passiveProjectile : null;
}
function updatePassiveSpawnForPlayer(p, dt) {
  const ps = passiveProjectileFor(p);
  if (!ps) { p.passiveProjT = 0; return; }
  p.passiveProjT = (p.passiveProjT || 0) - dt;
  if (p.passiveProjT > 0) return;
  const tgt = passiveNearestTarget(p, p.x, p.y, ps.range);
  if (!tgt) { p.passiveProjT = 0; return; }
  if (!spawnPassiveProjectile(p, ps, tgt)) { p.passiveProjT = 0.08; return; }
  p.passiveProjT = Math.max(.05, ps.interval);
}
function updatePassiveProjectileSpawns(dt) {
  for (const p of players) updatePassiveSpawnForPlayer(p, dt);
}
function passiveRetargetEnemy(pr, owner) {
  let best = null, bestD = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e || e.hp <= 0 || passiveEnemySpawnImmune(e) || pr.hitIds[String(e.id)]) continue;
    if (passiveFloorDist(owner.x, owner.y, e.x, e.y) > pr.range) continue;
    const d = passiveFloorDist(pr.x, pr.y, e.x, e.y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}
function passiveRetargetBoss(pr, owner) {
  if (!passiveBossAvailable(boss, pr.hitIds)) return null;
  const pad = pr.range + (boss.radius || 40) * .5;
  if (passiveFloorDist(owner.x, owner.y, boss.x, boss.y) > pad) return null;
  return boss;
}
function passiveProjectileRetarget(pr, owner) {
  const e = passiveRetargetEnemy(pr, owner);
  if (!e) return passiveRetargetBoss(pr, owner);
  const b = passiveRetargetBoss(pr, owner);
  if (!b) return e;
  return passiveFloorDist(pr.x, pr.y, b.x, b.y) < passiveFloorDist(pr.x, pr.y, e.x, e.y) ? b : e;
}
function passiveProjectileHitTest(pr, target) {
  if (!target || target.hp <= 0) return false;
  const tr = target === boss ? Math.max(26 * FIGHTER_SCALE, (target.radius || 40 * FIGHTER_SCALE) * .5) : (target.r || 20 * FIGHTER_SCALE);
  return passiveFloorDist(pr.x, pr.y, target.x, target.y) <= PASSIVE_HIT_R + tr;
}
function passiveProjectileOwnerValid(owner) {
  return !!(owner && !owner.dead && owner.stats && owner.stats.passiveProjectile && players.indexOf(owner) !== -1);
}
function passiveProjectileTargetValid(pr, target) {
  if (!target) return false;
  if (target !== boss) return target.hp > 0 && target.state !== 'dying' && enemies.indexOf(target) !== -1;
  return target.hp > 0 && target.state !== 'dying' && !bossTfImmune(target);
}
function passiveProjectileSteer(pr, dt) {
  const target = pr.target;
  if (!target) return;
  const want = Math.atan2((target.y - pr.y) / GYS, target.x - pr.x);
  const diff = Core.angDiff(want, pr.ang);
  const maxTurn = pr.turnRate * dt;
  pr.ang += Math.max(-maxTurn, Math.min(maxTurn, diff));
}
function passiveProjectileMove(pr, dt) {
  pr.x += Math.cos(pr.ang) * pr.speed * dt;
  pr.y += Math.sin(pr.ang) * pr.speed * GYS * dt;
}
function passiveProjectileGone(pr, owner) {
  if (pr.age > pr.life) return true;
  if (passiveFloorDist(owner.x, owner.y, pr.x, pr.y) > pr.range + 30) return true;
  return !Core.inArenaFloor(pr.x, pr.y, 4, ARENA);
}
function passiveFindEnemyHit(pr) {
  for (let j = 0; j < enemies.length; j++) {
    const e = enemies[j];
    if (!e || pr.hitIds[String(e.id)]) continue;
    if (e.hp <= 0 || passiveEnemySpawnImmune(e)) continue;
    if (passiveProjectileHitTest(pr, e)) return e;
  }
  return null;
}
function passiveFindProjectileHit(pr) {
  const e = passiveFindEnemyHit(pr);
  if (e) return e;
  if (!passiveBossAvailable(boss, pr.hitIds)) return null;
  if (!passiveProjectileHitTest(pr, boss)) return null;
  return boss;
}
function passiveProjectileApplyHit(pr, owner, hit) {
  pr.hitIds[passiveTargetId(hit)] = 1;
  if (hit === boss) passiveDamageBoss(owner, hit, pr.damage, pr.knockback, true);
  else passiveDamageEnemy(owner, hit, pr.damage, pr.knockback, true);
  if (pr.pierceLeft <= 0) return true;
  pr.pierceLeft--;
  pr.target = passiveProjectileRetarget(pr, owner);
  return false;
}
function updatePassiveProjectiles(dt) {
  let w = 0;
  for (let i = 0; i < passiveProjectiles.length; i++) {
    const pr = passiveProjectiles[i];
    const owner = pr.owner;
    if (!passiveProjectileOwnerValid(owner)) { releasePassiveProj(pr); continue; }
    pr.age += dt;
    if (!passiveProjectileTargetValid(pr, pr.target)) pr.target = passiveProjectileRetarget(pr, owner);
    passiveProjectileSteer(pr, dt);
    passiveProjectileMove(pr, dt);
    let dead = passiveProjectileGone(pr, owner);
    if (!dead) {
      const hit = passiveFindProjectileHit(pr);
      if (hit) dead = passiveProjectileApplyHit(pr, owner, hit);
    }
    if (dead) { releasePassiveProj(pr); continue; }
    passiveProjectiles[w++] = pr;
  }
  passiveProjectiles.length = w;
}
function passiveZoneContains(p, pz, tx, ty, extra) {
  return Math.hypot(tx - p.x, (ty - p.y) / PASSIVE_ZONE_GY) <= pz.radius + (extra || 0);
}
function passiveZoneEnemyPass(p, pz) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (!e || e.hp <= 0 || passiveEnemySpawnImmune(e)) continue;
    if (!passiveZoneContains(p, pz, e.x, e.y, e.r || 20)) continue;
    passiveDamageEnemy(p, e, pz.damage, pz.knockback, false);
  }
}
function passiveZoneBossPass(p, pz) {
  const b = boss;
  if (!passiveBossAvailable(b, null)) return;
  const pad = Math.max(24, (b.radius || 40) * .5);
  if (!passiveZoneContains(p, pz, b.x, b.y, pad)) return;
  passiveDamageBoss(p, b, pz.damage, pz.knockback, false);
}
function tickPassiveZone(p, pz) {
  if (p.isLocal) Sound.sfx('passiveTick', { gain: .30 });
  passiveZoneEnemyPass(p, pz);
  passiveZoneBossPass(p, pz);
  if (p.isLocal && pz.color) addParticle({ x: p.x + rand(-12, 12), y: p.y + rand(-4, 4), vx: 0, vy: -24, life: .28, size: 3, color: pz.color, shape: 'spark', grav: 0, drag: 2 });
  const els = elementIdsForPlayer(p);
  for (const id of els) {
    if (Math.random() > .55) continue;
    const el = Core.ELEMENTS[id];
    addParticle({ x: p.x + rand(-pz.radius, pz.radius), y: p.y + rand(-pz.radius * .35, pz.radius * .35), vx: rand(-8, 8), vy: -rand(14, 32), life: .38, size: 3, color: el ? el.color : '#f2e6cc', shape: 'spark', grav: 0, drag: 1.5 });
  }
}
function passiveZoneFor(p) {
  if (!p || p.dead) return null;
  return p.stats ? p.stats.passiveZone : null;
}
function syncPassiveZoneView(p, pz) {
  let v = p.passiveZoneView;
  if (!v) { v = {}; p.passiveZoneView = v; }
  v.owner = p.netId; v.id = pz.id; v.x = p.x; v.y = p.y; v.r = pz.radius; v.pulse = p.passiveZonePulse || 0; v.color = pz.color;
  if (!v.els) v.els = [];
  elementIdsForPlayer(p, v.els);
  return v;
}
function updatePassiveZoneForPlayer(p, dt) {
  p.passiveZonePulse = Math.max(0, (p.passiveZonePulse || 0) - dt * 4.2);
  const pz = passiveZoneFor(p);
  if (!pz) {
    p.passiveZoneT = 0;
    if (p.passiveZoneView) p.passiveZoneView.dead = true;
    return null;
  }
  p.passiveZoneT = (p.passiveZoneT || 0) - dt;
  let guard = 0;
  while (p.passiveZoneT <= 0 && guard++ < 3 && game.state === 'playing') {
    p.passiveZoneT += Math.max(.12, pz.interval);
    p.passiveZonePulse = 1;
    tickPassiveZone(p, pz);
  }
  if (game.state !== 'playing') return null;
  return syncPassiveZoneView(p, pz);
}
function updatePassiveZones(dt) {
  let w = 0;
  for (const p of players) {
    const v = updatePassiveZoneForPlayer(p, dt);
    if (v && w < PASSIVE_ZONE_MAX) passiveZones[w++] = v;
  }
  passiveZones.length = w;
}
function updatePassiveCombat(dt) {
  if (net.mode === 'guest') return;
  if (game.state !== 'playing' || (boss && boss.state === 'dying')) { passiveZones.length = 0; return; }
  passiveTickActive = true;
  updatePassiveZones(dt);
  if (!passiveClearPending && game.state === 'playing') {
    updatePassiveProjectileSpawns(dt);
    updatePassiveProjectiles(dt);
  }
  passiveTickActive = false;
  if (passiveClearPending) clearPassiveEffectsNow();
  if (game.state !== 'playing') passiveZones.length = 0;
}

/* ------------------------------------------------------------
   DAMAGE + SCORE
   ------------------------------------------------------------ */
function playerCanBeHit(p) {
  if (!p) return false;
  if (game.state !== 'playing' || p.dead || p.hurtInvuln > 0 || p.dashT > 0) return false;
  return true;
}
function mitigatedHitAmount(amount, p, frontBlock) {
  let out = amount;
  // Front block: cut the damage and skip the hit reaction. A hit from behind
  // (outside the guarded front arc) ignores the block completely.
  if (frontBlock) out = Math.max(1, Math.round(out * (1 - BLOCK_CUT)));
  const armor = p.stats ? p.stats.armor : 0;
  const parry = p.stats ? Math.min(.6, p.stats.parry || 0) : 0;
  const guard = 1 - (1 - armor) * (1 - parry);
  if (guard > 0) out = Math.max(1, Math.round(out * (1 - guard)));
  const flat = p.stats && p.stats.flatArmor ? p.stats.flatArmor : 0;
  if (flat > 0) out = Math.max(1, out - flat);
  return out;
}
function killPlayerFromHit(p, guardBroken) {
  p.dead = true; p.deathT = 0; p.attack = null; p.queued = false; p.dashT = 0;
  p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false; p.tapQueued = 0; p.blocking = false; p.blockT = 0;
  if (guardBroken) p.blockBroken = true;
  game.shake = Math.max(game.shake, 22);
  addFloating(p.x, p.y - 142, `${p.name} FALLS`, '#efe2c6', 34);
  shardBurst(p.x, p.y - 50, p.color || '#8c2a1c', 14, 430);
  smokePuff(p.x, p.y - 20, '#5a3a30', 5, 36);
}
function blockStamMulFor(p) { return p.stats && p.stats.blockStamMul ? p.stats.blockStamMul : 1; }
function triggerShieldWall(p, rawAmount, sx, sy, src) {
  if (p.stats && p.stats.syn && p.stats.syn.shieldWall) shieldWallReflect(p, rawAmount, sx, sy, src);
}
function blockedHitEffects(p, amount, rawAmount, force, sx, sy, src) {
  // Blocked: no knockback, no hurt flash, no red flash and no combo reset.
  const big = rawAmount >= BLOCK_HEAVY_DMG || force >= 1;
  const cost = Math.round((big ? BLOCK_STAM_HEAVY : BLOCK_STAM_COST) * blockStamMulFor(p));
  p.stam = Math.max(0, (p.stam == null ? STAM_MAX : p.stam) - cost);
  p.stamDelay = STAM_DELAY;
  p.blockHitT = big ? .34 : .26;
  if (p.stam <= 0) {
    p.blockBroken = true; p.blocking = false;
    addFloating(p.x, p.y - 152, 'GUARD BROKEN', '#ffb09a', 22, 800, .7);
  }
  addFloating(p.x + rand(-6, 6), p.y - 122, `BLOCKED -${amount}`, '#ffe9a6', big ? 34 : 26);
  blockClang(p, sx, sy, big);
  triggerShieldWall(p, rawAmount, sx, sy, src);
  if (p.hp <= 0) killPlayerFromHit(p, true);
}
function applyUnblockedHit(p, amount, force, sx, sy) {
  p.hurtInvuln = .9; p.flashT = .12;
  game.combo = 0; game.comboTimer = 0;
  game.redFlash = Math.max(game.redFlash, .56);
  game.shake = Math.max(game.shake, 14);
  const dx = p.x - sx, dy = p.y - sy, d = Math.hypot(dx, dy) || 1;
  const kbMul = (p.stats && p.stats.knockTakenMul) || 1;
  p.knockX += dx / d * 300 * force * kbMul;
  p.knockY += dy / d * 300 * force * kbMul;
  if (d < 8) { p.knockX += rand(-1, 1) * 220; p.knockY += 200; }
  addFloating(p.x + rand(-8, 8), p.y - 118, `-${amount}`, '#ff7a5a', 32);
  sparkBurst(p.x, p.y - 50, '#ff6a3a', 10, 380);
  shardBurst(p.x, p.y - 44, '#8c2a1c', 4, 260);
  const hAng = Math.atan2(dy, dx);
  spawnBlood(p.x, p.y - 52, hAng, { dmg: amount, kind: 'player', ax: p.x, ay: p.y });
  fx('hurt', { x: p.x, y: p.y - 50, a: hAng, d: amount, gx: p.x, gy: p.y });
  if (p.isLocal) Sound.sfx('hurt');
  if (p.hp <= 0) killPlayerFromHit(p, false);
}
function counterWindowFor(p) {
  return p && p.stats && p.stats.counterTUp ? 4 : 2.5;
}
function tryRiposteParry(p, st, rand) {
  if (!st || !st.syn || !st.syn.riposteMaster || !(st.counter > 0)) return false;
  return (rand || Math.random)() < Math.min(.6, st.counter * .6);
}
function parryHitEffects(p, sx, sy) {
  const mul = blockStamMulFor(p);
  p.stam = Math.max(0, (p.stam == null ? STAM_MAX : p.stam) - Math.round(BLOCK_STAM_COST * .5 * mul));
  p.stamDelay = STAM_DELAY; p.blockHitT = .26;
  addFloating(p.x, p.y - 128, 'PARRY! · RIPOSTE', '#d9f7ff', 30);
  blockClang(p, sx, sy, false);
}
function ironHideBlock(p, sx, sy) {
  p.hideBlockCd = (p.stats && p.stats.hideBlockCdMax) || 10;
  p.hurtInvuln = Math.max(p.hurtInvuln || 0, .45); p.blockHitT = .3;
  addFloating(p.x, p.y - 138, 'IRON HIDE · BLOCKED', '#ffe9a6', 28);
  sparkBurst(p.x, p.y - 58, '#ffe9a6', 10, 330);
  blockClang(p, sx, sy, true);
}
function jarlsBulwarkSave(p) {
  p.bulwarkUsed = true;
  const heal = Math.round(p.maxHp * .15 * healMulFor(p));
  p.hp = Math.min(p.maxHp, p.hp + heal);
  p.hurtInvuln = Math.max(p.hurtInvuln || 0, .45); p.flashT = 0;
  addFloating(p.x, p.y - 140, `JARL'S BULWARK +${heal}`, '#ffe27a', 30);
  sparkBurst(p.x, p.y - 56, '#ffe27a', 14, 380);
  Sound.sfx('healthPickup');
}
function canIronHideBlock(p, st, big, frontBlock) {
  return !frontBlock && st.hideBlock && (p.hideBlockCd || 0) <= 0 && big;
}
function shouldJarlsBulwark(p, st, amount) {
  return !!(st.syn && st.syn.jarlsBulwark && !p.bulwarkUsed && p.hp - amount < p.maxHp * .25);
}
function playerHitSpecial(p, amount, rawAmount, force, sx, sy, frontBlock, src) {
  const st = p.stats;
  if (!st) return false;
  if (frontBlock && tryRiposteParry(p, st, null)) { p.counterT = counterWindowFor(p); parryHitEffects(p, sx, sy); return true; }
  if (canIronHideBlock(p, st, rawAmount >= BLOCK_HEAVY_DMG, frontBlock)) { ironHideBlock(p, sx, sy); return true; }
  if (shouldJarlsBulwark(p, st, amount)) { jarlsBulwarkSave(p); return true; }
  return false;
}
function shieldWallReady(p, src) {
  const st = p && p.stats;
  if (!st || !st.syn || !st.syn.shieldWall) return false;
  if (src && src.cat === 'env') return false;
  return true;
}
function nearestReflectEnemy(sx, sy) {
  let enemy = null, best = 99999;
  for (const e of enemies) {
    if (!e || spawnEnemyImmune(e)) continue;
    const d = Math.hypot(e.x - sx, (e.y - sy) / GYS);
    if (d < best) { best = d; enemy = e; }
  }
  return enemy;
}
function shieldWallCanHitBoss() {
  return !!(boss && boss.state !== 'dying' && boss.state !== 'intro' && !bossTfImmune(boss));
}
function reflectEnemyHit(p, enemy, dmg) {
  dmg = Math.max(1, Math.round(dmg * elementHitMul(p && p.stats, enemy)));
  addFloating(enemy.x, enemy.y - 126, `SHIELD WALL -${dmg}`, '#9fd8ff', 26);
  const dealt = Math.min(dmg, enemy.hp);
  enemy.hp = Math.max(0, enemy.hp - dmg);
  recordPlayerDamage(p, dealt);
  if (enemy.hp <= 0) killEnemy(enemy);
}
function reflectBossHit(p, dmg) {
  dmg = Math.max(1, Math.round(dmg * elementHitMul(p && p.stats, boss)));
  const finalDmg = bossTransformDamage(boss, dmg);
  if (finalDmg <= 0) { checkPhase(boss); return; }
  addFloating(boss.x, Math.max(200, boss.y - 150), `SHIELD WALL -${finalDmg}`, '#9fd8ff', 28);
  const dealt = Math.min(finalDmg, boss.hp);
  boss.hp = Math.max(0, boss.hp - finalDmg);
  recordPlayerDamage(p, dealt);
  if (boss.hp <= 0) killBoss();
  else checkPhase(boss);
}
function shieldWallReflect(p, rawAmount, sx, sy, src) {
  if (!shieldWallReady(p, src)) return;
  const dmg = Math.max(1, Math.round(rawAmount * .15));
  const enemy = nearestReflectEnemy(sx, sy);
  if (enemy) { reflectEnemyHit(p, enemy, dmg); return; }
  if (shieldWallCanHitBoss()) reflectBossHit(p, dmg);
}
function hurtPlayer(p, amount, sx, sy, force, src) {
  if (!playerCanBeHit(p)) return false;
  force = force == null ? 1 : force;
  const frontBlock = !!p.blocking && p.stam > 0 && blockFacesHit(p, sx, sy);
  const rawAmount = amount;
  amount = mitigatedHitAmount(amount, p, frontBlock);
  if (p.stats && p.stats.counter > 0) p.counterT = counterWindowFor(p);
  if (playerHitSpecial(p, amount, rawAmount, force, sx, sy, frontBlock, src)) return true;
  const hpBefore = p.hp;
  p.hp = Math.max(0, p.hp - amount);
  recordSourceDamage(src, Math.min(amount, hpBefore));
  if (frontBlock) {
    blockedHitEffects(p, amount, rawAmount, force, sx, sy, src);
    return true;
  }
  applyUnblockedHit(p, amount, force, sx, sy);
  return true;
}

function checkPhase(b) {
  if (b.phase !== 1 || b.hp <= 0 || b.hp > b.maxHp * .5) return;
  b.pendingRage = true;
  b.tfImmune = bossTfImmune(b);
}

function startRage(b) {
  b.phase = 2;
  b.pendingRage = false;
  startCast(b, 'rage', 1.2, [
    {
      t: .32, fn: () => {
        game.shake = Math.max(game.shake, 22);
        const col = b.aura || '#ff7a33';
        sparkBurst(b.x, b.y - 90, col, 24, 560);
        emberBurst(b.x, b.y - 90, col, 26, 420);
        addSmoke(b.x, b.y - 80, col, 9, 50);
        addFloating(W / 2, 192, b.rageText, b.color || '#ff8a45', 42);
        addRing(b.x, b.y, 300, 12, 0, col, 150);
        fx('rage', { x: b.x, y: b.y - 90, c: col });
        for (const p of players) {
          if (p.dead) continue;
          const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1;
          if (d < 320) {
            const k = (1 - d / 320) * 310 + 80;
            p.knockX += dx / d * k; p.knockY += dy / d * k;
          }
        }
        b.fireAcc = 0;
      }
    }
  ], .35);
  b.tfImmune = bossTfImmune(b);
}

function killBoss() {
  const b = boss;
  if (!b || b.state === 'dying') return;
  b.hp = 0; b.state = 'dying'; b.dieT = 0; b.deathFx = 0; b.finisher = false;
  globalThis.undercurrentKillHeal?.(b);
  Sound.sfx('bossDeath');
  b.events = []; b.pendingRage = false; b.act = null; b.breathT = 0; b.chargeDir = null; b.followUp = null; b.forceAct = null; b.dashLine = null; b.dashDist = 0;
  if (b.dashTg) { b.dashTg.dead = true; b.dashTg = null; }
  const mult = comboMult();
  const bonus = Math.round(KILL_BONUS[game.roundIndex] * mult);
  game.score += bonus;
  game.kills = Math.min(BOSSES.length, game.kills + 1);
  game.shake = Math.max(game.shake, 26);
  const killY = Math.max(234, b.y - 130);
  addFloating(b.x, killY, `+${formatScore(bonus)}`, '#ffd27a', 48);
  addFloating(b.x, killY - 56, 'SLAIN', '#f2e6cc', 56);
  fx('kill', { x: b.x, y: b.y - 80, k: b.key });
  for (const pr of projectiles) {
    const fl = Core.projectileFlight(pr.age || 0, pr.seed || 0);
    emberBurst(pr.x, pr.y - fl.lift, pr.color || '#ff8a3a', 3, 160);
  }
  projectiles = []; telegraphs = []; rings = [];
  clearPassivesOnBossDeath();
  // No ring of fire on death: smoke, falling debris and the death frames only.
  smokePuff(b.x, b.y - 50, '#3a2c24', 9, 58);
  shardBurst(b.x, b.y - 60, '#8c7a66', 12, 340);
  spawnDust(b.x, b.y, 8);
}

function clearPassiveEffectsNow() {
  passiveClearPending = false;
  if (typeof passiveZones !== 'undefined') passiveZones.length = 0;
  if (typeof clearPassiveProjectiles === 'function') clearPassiveProjectiles();
  if (typeof resetPlayerPassiveTimers !== 'function') return;
  for (const p of players) resetPlayerPassiveTimers(p);
}
function clearPassivesOnBossDeath() {
  // A passive projectile or zone tick can kill the boss while its update loop
  // is still running: defer the clear to the end of that combat tick so pool
  // objects are released once and no stale view is written back.
  if (passiveTickActive) { passiveClearPending = true; return; }
  clearPassiveEffectsNow();
}
function finishBossDeath(b) {
  if (b !== boss || b.state !== 'dying' || game.state !== 'playing') return;
  if (game.practice != null || game.roundIndex >= BOSSES.length - 1) {
    endGame(true);
  } else {
    beginUpgradePhase();
  }
}

/* ------------------------------------------------------------
   UPGRADE PHASE — pick one boon after each boss
   ------------------------------------------------------------ */
function bossUpgradeOfferable(id, doneMapped) {
  if (Core.passiveBoonIs(id)) return true;
  return doneMapped.indexOf(id) === -1;
}
function bossUpgradeChoicesFor(p) {
  if (!p || !Array.isArray(p.upgrades)) return [];
  const done = Array.isArray(p.boonUpgrades) ? p.boonUpgrades : [];
  const held = [];
  const doneMapped = done.map(id => Core.remapBoonId(p.classId, id));
  for (const rawId of p.upgrades) {
    const id = Core.remapBoonId(p.classId, rawId);
    if (UPGRADE_BY_ID[id] && held.indexOf('up:' + id) === -1 && bossUpgradeOfferable(id, doneMapped)) held.push('up:' + id);
  }
  for (let i = held.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = held[i]; held[i] = held[j]; held[j] = tmp;
  }
  return held.slice(0, 3);
}
function applyBossUpgradeOffers(p) {
  const ups = bossUpgradeChoicesFor(p);
  if (!ups.length) return;
  p.upgradeChoices = ups;
  markBoonOffered(p, ups);
}
function beginWaveUpgradePhase() {
  game.upgradeKind = 'wave';
  beginUpgradePhase();
}

function beginUpgradePhase() {
  if (net.mode === 'guest') return;
  const waveKind = game.upgradeKind === 'wave';
  game.state = 'upgrade';
  if (!waveKind) {
    game.upgradeKind = 'boss';
    game.banner = null;
    enemies = []; pickups = []; game.stageActive = false; game.stageClearT = 0;
  }
  // Wave picks draw one Temper, one Art and one Rune; boss rewards keep
  // three gold upgrade rows that may target a Temper, an Art or a Rune.
  for (const p of players) {
    p.upgradePick = null;
    p.upgradeChoices = [];
    if (!waveKind) applyBossUpgradeOffers(p);
    if (!p.upgradeChoices.length) {
      p.upgradeChoices = rollUpgradesFor(p, 3);
      markBoonOffered(p, p.upgradeChoices);
    }
  }
  globalThis.autoFinishEmptyUpgrade?.();
  const [firstPlayer = { upgradeChoices: [] }] = players;
  game.upgradeChoices = firstPlayer.upgradeChoices;
  upgradeSelIndex = -1;
  upgradeRenderKey = '';
  elementPatches = [];
  resetInput();
  setTouchVisible(false);
  renderUpgradeScreen();
  upgradeEl.classList.remove('hidden');
  globalThis.focusUpgradeDialog?.();
  // B2: the picker opens greyed and locked for 1.0 s once it is fully shown.
  const shownAt = performance.now();
  game.upgradeAt = shownAt;
  beginUpgradeLock(shownAt);
  if (net.mode === 'host') hostSendSnapshot();
}

let upgradeRenderKey = '';
let upgradeSelIndex = -1;
/* ---- B2: one-second picker lock ----
   Every boon / boss upgrade picker opens greyed and ignores clicks, taps,
   number keys and Enter/Space for 1.0 s. The timer counts
   only visible, unpaused time; hidden tab or paused state holds it. */
const UPGRADE_LOCK_MS = 1000;
const upgradeLock = { left: 0, last: 0, active: false };
function upgradeLockNow() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}
function syncUpgradeLockUi() {
  if (upgradeEl && upgradeEl.classList) upgradeEl.classList.toggle('upgrade-locked', !!upgradeLock.active);
}
function beginUpgradeLock(now) {
  upgradeLock.left = UPGRADE_LOCK_MS;
  upgradeLock.last = typeof now === 'number' ? now : upgradeLockNow();
  upgradeLock.active = true;
  syncUpgradeLockUi();
  globalThis.rememberSoloPicker?.();
}
function autoFinishEmptyUpgrade() {
  if (game.state === 'upgrade' && players.length && !players.some(p => (p.upgradeChoices || []).length)) finishUpgradePhase();
}
function endUpgradeLock() {
  upgradeLock.left = 0; upgradeLock.active = false;
  syncUpgradeLockUi();
}
function holdUpgradeLock(now) {
  upgradeLock.last = typeof now === 'number' ? now : upgradeLockNow();
}
function tickUpgradeLock(now) {
  if (!upgradeLock.active) return false;
  if (game.state === 'paused') { holdUpgradeLock(now); return true; }
  if (game.state !== 'upgrade') { endUpgradeLock(); return false; }
  if (detailDocHidden()) { holdUpgradeLock(now); return true; }
  const dt = Math.max(0, now - upgradeLock.last);
  upgradeLock.last = now;
  upgradeLock.left = Math.max(0, upgradeLock.left - dt);
  if (upgradeLock.left <= 0) { endUpgradeLock(); return false; }
  return true;
}
function upgradeInputLocked(now) {
  const t = typeof now === 'number' ? now : upgradeLockNow();
  if (game.state !== 'upgrade') return false;
  return tickUpgradeLock(t);
}
function upgradeWeaponFor(lp) { return (lp && lp.weapon) || WEAPONS.sword; }
function upgradeChoicesFor(lp) { return (lp && lp.upgradeChoices) || []; }
function upgradeFightBoard() {
  if (net.mode === 'guest') return game.fightBoard || { rows: [], total: 0 };
  return leaderboardRows(game.fightDamage);
}
function upgradeBoardRows(fb) { return Array.isArray(fb.rows) ? fb.rows : []; }

function upgradeBuffKey(lp) { return lp && Array.isArray(lp.boonUpgrades) ? lp.boonUpgrades.join(',') : ''; }
function upgradeKindKey() { return (game.upgradeKind || '') + ':' + (game.stageWave || 0); }
function upgradeRenderStateKey(lp, choices, weapon, cls, fbRows) {
  const pick = lp ? (lp.upgradePick || '-') : '-';
  const upgrades = lp && lp.upgrades ? lp.upgrades.join(',') : '';
  const picks = players.map(p => p.upgradePick || '-').join('|');
  const fbKey = fbRows.map(r => r.name + ':' + r.amount).join(',');
  // Rebuild the cards only when something changed, so hover and clicks stay steady between snapshots.
  return [choices.join(','), players.length, pick, upgrades, upgradeBuffKey(lp), upgradeKindKey(), picks, isTouch ? 1 : 0, weapon.id, cls.id, fbKey].join(';');
}

const TRIAL_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const SYNERGY_EFFECTS = {
  grindstoneFury: 'EVERY 5TH STRIKE DEALS +50%',
  redFrenzy: 'BELOW HALF HEALTH: +30% ATTACK SPEED · +30% HEALING',
  shieldWall: 'BLOCKED HITS REFLECT 15% DAMAGE',
  kingsbane: 'CRITICAL HITS DEAL +25% TO A BOSS BELOW HALF HEALTH',
  whirlwind: 'SWEEPING EDGE GRANTS +10% AREA PER COPY',
  giantFeller: 'STAGGERED FOES TAKE +20% DAMAGE',
  windrider: 'DASHES STRIKE FOES AND BOSSES FOR 60% DAMAGE',
  riposteMaster: 'BLOCKS CAN PARRY: NO DAMAGE, FULL COUNTER WINDOW',
  skewer: 'SPEAR THRUSTS SKEWER UP TO TWO FOES',
  jarlsBulwark: 'ONCE PER FIGHT, A HIT THAT WOULD CROSS 25% HEALTH HEALS 15% INSTEAD',
  doomgrinder: 'CRITICAL HITS START A +25% ATTACK SPEED BURST',
  lastStand: 'BELOW HALF HEALTH: +30% HEALING'
};
const SYNERGY_SPARK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 1l1.9 5.4L17 8.5l-5.1 2.1L10 16l-1.9-5.4L3 8.5l5.1-2.1L10 1zm8 9l1.2 3.3L22.5 14.5l-3.3 1.2L18 19l-1.2-3.3-3.3-1.2 3.3-1.2L18 10zM5 16l.9 2.4L8.3 19l-2.4.9L5 22.3l-.9-2.4L1.7 19l2.4-.6L5 16z"/></svg>';
/* ---- Synergies button + read-only window (local UI only) ---- */
const SYNERGY_STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l2.3 8.7L23 12l-8.7 2.3L12 23l-2.3-8.7L1 12l8.7-2.3L12 1z"/></svg>';
const SYNERGY_DIAMOND_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 9-9 9-9-9 9-9z" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>';
const SYNERGY_SPARK_FOUR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l2.4 8.6L23 12l-8.6 2.4L12 23l-2.4-8.6L1 12l8.6-2.4L12 1z"/></svg>';
let synergiesOpen = false;
let synergiesTab = 'boon';
let synergiesRenderKey = '';
function synergyBoonCounts(list) {
  const counts = {};
  for (const id of (list || [])) counts[id] = (counts[id] || 0) + 1;
  return counts;
}
function synergyHeldElements(list) {
  if (typeof Core.elementPresence === 'function') return Core.elementPresence(list || []);
  return [];
}
function countActiveSynergyDefs(defs, ids) {
  let n = 0;
  for (const s of defs) if (ids.indexOf(s.id) !== -1) n++;
  return n;
}
function synergiesViewData(lp) {
  const list = (lp && lp.upgrades) || [];
  const active = activeSynergyListFor(lp);
  const ids = active.map(s => s.id);
  const boonDefs = Core.BOON_SYNERGIES || [];
  const elemDefs = Core.ELEMENT_COMBOS || [];
  return {
    total: boonDefs.length + elemDefs.length,
    activeCount: active.length, activeIds: ids,
    boonActive: countActiveSynergyDefs(boonDefs, ids), elemActive: countActiveSynergyDefs(elemDefs, ids),
    boonTotal: boonDefs.length, elemTotal: elemDefs.length,
    counts: synergyBoonCounts(list), heldEls: synergyHeldElements(list)
  };
}
function synergyReqPartHtml(r, weapon, counts) {
  const u = UPGRADE_BY_ID[r[0]];
  const nm = u ? boonName(u, weapon) : String(r[0]).toUpperCase();
  const have = counts[r[0]] || 0, need = r[1];
  const state = have >= need ? 'met' : (have > 0 ? 'held' : 'missing');
  return `<span class="syn-req-part ${state}" data-boon="${escapeHtml(r[0])}" data-have="${have}" data-need="${need}">${escapeHtml(nm)} ${have}/${need}</span>`;
}
function synergyBoonReqHtml(s, weapon, counts) {
  return (s.req || []).map(r => synergyReqPartHtml(r, weapon, counts)).join('<span class="syn-req-plus" aria-hidden="true"> + </span>');
}
function synergyBoonRowHtml(s, active, weapon, counts) {
  const mark = active ? SYNERGY_STAR_SVG : SYNERGY_DIAMOND_SVG;
  const cls = 'syn-row syn-boon-row' + (active ? ' active' : '');
  const tag = active ? '<span class="syn-tag">ACTIVE</span>' : '';
  return `<div class="${cls}" data-synergy="${escapeHtml(s.id)}" data-active="${active ? 1 : 0}">` +
    `<span class="syn-mark" aria-hidden="true">${mark}</span>` +
    `<span class="syn-row-name">${escapeHtml(s.name)}</span>` +
    `<span class="syn-req">${synergyBoonReqHtml(s, weapon, counts)}</span>${tag}</div>`;
}
function synergyElementMeta(el) {
  return Core.ELEMENTS[el] || { name: String(el).toUpperCase(), color: '#b09e84' };
}
function synergyElemChipHtml(el, held) {
  const meta = synergyElementMeta(el);
  const isHeld = held.indexOf(el) !== -1;
  const cls = isHeld ? 'held' : 'miss';
  const tick = isHeld ? '<b class="syn-el-tick" aria-hidden="true">✓</b>' : '';
  return `<span class="syn-el ${cls}" style="--el:${meta.color}" data-el="${escapeHtml(el)}" data-held="${isHeld ? 1 : 0}">${escapeHtml(meta.name)}${tick}</span>`;
}
function synergyElemRowHtml(s, active, heldEls) {
  const held = heldEls || [];
  const pair = (s.els || []).map(el => synergyElemChipHtml(el, held)).join('<span class="syn-el-plus" aria-hidden="true">+</span>');
  const cls = 'syn-row syn-elem-row' + (active ? ' active' : '');
  const tag = active ? '<span class="syn-tag">ACTIVE</span>' : '';
  const on = active ? 1 : 0;
  return `<div class="${cls}" data-synergy="${escapeHtml(s.id)}" data-active="${on}">` +
    `<div class="syn-elem-top"><span class="syn-row-name">${escapeHtml(s.name)}</span>` +
    `<span class="syn-elem-meta">${tag}<span class="syn-el-pair">${pair}</span></span></div>` +
    `<div class="syn-elem-effect">${escapeHtml(s.effect || '')}</div></div>`;
}
function synergyCarryChipsHtml(heldEls) {
  return (heldEls || []).map(el => {
    const meta = synergyElementMeta(el);
    return `<span class="syn-carry-chip" style="--el:${meta.color}" data-el="${escapeHtml(el)}">${escapeHtml(meta.name)}</span>`;
  }).join('');
}
function synergyRenderDataKey(lp) {
  const cls = (lp && lp.classId) || '';
  const ups = (lp && lp.upgrades) || [];
  return cls + '|' + ups.join(',');
}
function setSynergiesText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}
function setSynergiesHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}
function applySynergiesTabState() {
  const panels = document.querySelectorAll('[data-syn-panel]');
  for (const panel of panels) {
    const on = panel.getAttribute('data-syn-panel') === synergiesTab;
    panel.classList.toggle('syn-mobile-on', on);
  }
  const tabs = document.querySelectorAll('[data-syn-tab]');
  for (const t of tabs) {
    const on = t.getAttribute('data-syn-tab') === synergiesTab;
    t.classList.toggle('on', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  }
}
function setSynergiesTab(tab) {
  synergiesTab = tab === 'elem' ? 'elem' : 'boon';
  applySynergiesTabState();
}
function renderSynergiesWindow(lp, weapon) {
  const data = synergiesViewData(lp);
  const boonDefs = Core.BOON_SYNERGIES || [];
  const elemDefs = Core.ELEMENT_COMBOS || [];
  synergiesRenderKey = synergyRenderDataKey(lp);
  setSynergiesText('synergiesAllChip', 'ALL ' + data.total);
  setSynergiesText('synergiesActiveChip', 'ACTIVE ' + data.activeCount);
  setSynergiesText('synTabBoonCount', data.boonActive + '/' + data.boonTotal);
  setSynergiesText('synTabElemCount', data.elemActive + '/' + data.elemTotal);
  setSynergiesText('synBoonHeadingCount', data.boonActive + ' / ' + data.boonTotal);
  setSynergiesText('synElemHeadingCount', data.elemActive + ' / ' + data.elemTotal);
  setSynergiesHtml('synBoonList', boonDefs.map(s => synergyBoonRowHtml(s, data.activeIds.indexOf(s.id) !== -1, weapon, data.counts)).join(''));
  setSynergiesHtml('synElemList', elemDefs.map(s => synergyElemRowHtml(s, data.activeIds.indexOf(s.id) !== -1, data.heldEls)).join(''));
  setSynergiesHtml('synCarryChips', synergyCarryChipsHtml(data.heldEls));
  applySynergiesTabState();
}
function refreshSynergiesWindow(lp, weapon) {
  if (!synergiesOpen) return;
  if (synergyRenderDataKey(lp) === synergiesRenderKey) return;
  renderSynergiesWindow(lp, weapon);
}
function openSynergiesWindow() {
  if (typeof game === 'undefined' || game.state !== 'upgrade') return;
  const overlay = document.getElementById('synergiesOverlay');
  if (!overlay) return;
  const lp = getLocalPlayer();
  synergiesOpen = true;
  globalThis.__ibSynergiesOpen = true;
  synergiesTab = 'boon';
  renderSynergiesWindow(lp, upgradeWeaponFor(lp));
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');
  const closeBtn = document.getElementById('synergiesCloseBtn');
  if (closeBtn && closeBtn.focus) closeBtn.focus();
}
function closeSynergiesWindow() {
  const overlay = document.getElementById('synergiesOverlay');
  const wasOpen = synergiesOpen;
  synergiesOpen = false;
  globalThis.__ibSynergiesOpen = false;
  if (overlay) {
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
  }
  if (wasOpen && game.state === 'upgrade') {
    const btn = document.getElementById('synergiesBtn');
    if (btn && btn.focus) btn.focus();
  }
}
function onSynergiesOverlayClick(e) {
  const target = e && e.target;
  if (!target || !target.closest) return;
  if (target.closest('#synergiesCloseBtn, #synergiesScrim, [data-syn-close]')) {
    e.preventDefault();
    closeSynergiesWindow();
    return;
  }
  const tabEl = target.closest('[data-syn-tab]');
  if (tabEl) {
    e.preventDefault();
    setSynergiesTab(tabEl.getAttribute('data-syn-tab'));
  }
}
function trialNumeral(n) { return TRIAL_NUMERALS[n - 1] || String(n); }
function upgradeHeaderKicker() {
  if (game.upgradeKind === 'wave') {
    const labels = ['WAVE I', 'WAVE II', 'WAVE III'];
    const wv = Core.stageWaveIndex(game.stageWave);
    return `${labels[wv] || 'WAVE III'} FELLED · CHOOSE A BOON` + (game.practice != null ? ' · PRACTICE' : '');
  }
  const next = Math.min(BOSSES.length, game.roundIndex + 2);
  return `TRIAL ${trialNumeral(game.roundIndex + 1)} SURVIVED · TRIAL ${trialNumeral(next)} AWAITS` + (game.practice != null ? ' · PRACTICE' : '');
}
function upgradeHeaderSub() {
  return game.upgradeKind === 'wave'
    ? 'Pick one boon before the next wave wakes.'
    : 'Pick one boon before the next lord wakes.';
}
function activeSynergyListFor(lp) {
  if (typeof Core.activeSynergies !== 'function') return [];
  return Core.activeSynergies((lp && lp.upgrades) || []);
}
function synergyBannerHtml(s, weapon) {
  const reqs = (s.req || []).map(r => synergyReqChipHtml(r, weapon, !!s.elementCombo)).join('<span class="synergy-req-plus">+</span>');
  const combo = s.elementCombo ? Core.elementComboById(s.id) : null;
  const eff = SYNERGY_EFFECTS[s.id] || (combo && combo.effect) || 'SYNERGY POWER RISES';
  return `<div class="synergy-banner" data-synergy="${escapeHtml(s.id)}">` +
    `<span class="synergy-banner-spark" aria-hidden="true">${SYNERGY_SPARK_SVG}</span>` +
    `<span class="synergy-banner-main">` +
      `<span class="synergy-banner-cap synergy-group-label">SYNERGY UNLOCKED</span>` +
      `<span class="synergy-banner-name">${escapeHtml(s.name)}</span>` +
      `<span class="synergy-banner-eff">${escapeHtml(eff)}</span>` +
    `</span>` +
    `<span class="synergy-banner-reqs">${reqs}</span>` +
  `</div>`;
}
function renderUpgradeSynergies(lp) {
  // ACTIVE SYNERGIES banner(s): one gold-outlined rail above the rows.
  if (!upgradeSynergiesEl) return;
  const active = activeSynergyListFor(lp);
  const weapon = upgradeWeaponFor(lp);
  upgradeSynergiesEl.innerHTML = active.map(s => synergyBannerHtml(s, weapon)).join('');
}
function upgradeSynergyReadyNames(lp) {
  const list = (lp && lp.upgrades) || [];
  const choices = (lp && lp.upgradeChoices) || [];
  const names = [];
  for (const id of choices) {
    for (const s of synergiesFinishingFor(list, id)) {
      if (names.indexOf(s.name) === -1) names.push(s.name);
    }
  }
  return names;
}
function renderUpgradeHeader(lp, weapon, cls) {
  if (upgradePool) {
    const ready = upgradeSynergyReadyNames(lp);
    const synChip = ready.length ? `<span class="up-chip up-chip-synergy">SYNERGY READY: ${escapeHtml(ready.join(' · '))}</span>` : '';
    const activeCount = activeSynergyListFor(lp).length;
    const synButton = `<button class="up-chip up-chip-synergies" id="synergiesBtn" type="button" aria-haspopup="dialog" aria-controls="synergiesOverlay" aria-label="Open synergies, ${activeCount} active">` +
      `<span class="up-chip-syn-spark" aria-hidden="true">${SYNERGY_SPARK_FOUR_SVG}</span><span>SYNERGIES ${activeCount}</span></button>`;
    upgradePool.innerHTML = `<span class="up-chip up-chip-class">${escapeHtml(cls.name)}</span>` +
      `<span class="up-chip up-chip-weapon">${escapeHtml(weapon.label)}</span>` + synChip + synButton;
  }
  if (upgradeLegendEl) upgradeLegendEl.innerHTML = familyLegendHtml(lp);
  upgradeKicker.textContent = upgradeHeaderKicker();
  upgradeSub.textContent = upgradeHeaderSub();
  renderUpgradeSynergies(lp);
}

function upgradeCardClass(lpPicked, mine) {
  if (mine) return lpPicked ? 'upgrade-card locked chosen' : 'upgrade-card chosen';
  return lpPicked ? 'upgrade-card locked' : 'upgrade-card';
}

function upgradeCardOpenHtml(i, lpPicked, mine, color, extra, title) {
  const disabled = lpPicked && !mine ? ' disabled' : '';
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
  return `<button class="${upgradeCardClass(lpPicked, mine)}${extra || ''}" data-i="${i}" type="button"${disabled}${titleAttr} style="--u-col:${color}">`;
}
function synergyNamesForBoon(list, id) {
  const active = typeof Core.activeSynergies === 'function' ? Core.activeSynergies(list) : [];
  const el = Core.elementBoonOf(id);
  return active.filter(s => {
    if (s.elementCombo) return el ? s.els.indexOf(el) !== -1 : false;
    return s.req && s.req.some(r => r[0] === id);
  }).map(s => s.name);
}

function synergiesFinishingFor(list, id) {
  return typeof Core.synergiesFinishedBy === 'function' ? Core.synergiesFinishedBy(list, id) : [];
}
function upgradeCardSynergyClass(list, id) {
  let cls = synergyNamesForBoon(list, id).length ? ' synergy-active' : '';
  if (synergiesFinishingFor(list, id).length) cls += ' finishes-synergy';
  return cls;
}
function passiveUpgradeOptionHtml(id, i, lp, weapon, lpPicked) {
  const baseId = id.slice(3), u = UPGRADE_BY_ID[baseId];
  if (!u || !u.passive) return '';
  const mine = !!(lp && lp.upgradePick === id);
  const myList = (lp && lp.upgrades) || [];
  const owned = Math.max(1, myList.filter(x => x === baseId).length);
  const nm = boonName(u, weapon);
  const cur = Core.passiveBoonStats(baseId, owned);
  const card = passiveCardData(baseId, owned + 1);
  return upgradeCardOpenHtml(i, lpPicked, mine, u.color, ' boon-upgrade passive-card passive-upgrade family-art', `UPGRADE OF ${nm} · BOSS REWARD · ADDS ONE STACK`) +
    `<span class="upgrade-key">${i + 1}</span>` +
    `<span class="upgrade-bar"></span>` +
    `<span class="upgrade-rune">${boonIconHtml(u, weapon)}</span>` +
    `<span class="upgrade-info">` +
      `<span class="upgrade-name">${passiveNameHtml(nm, owned + 1)} <i class="upgrade-plus">UPGRADED</i></span>` +
      `<span class="upgrade-kind upgrade-own">ART · BOSS UPGRADE · ADD ONE STACK</span>` +
      `<span class="upgrade-desc upgrade-flavour">${escapeHtml(boonFlavourFor(baseId))}</span>` +
      elementTouchHtml(lp) +
    `</span>` +
    `<span class="upgrade-values">` +
      `<span class="upgrade-now">CURRENT · ${escapeHtml(passiveNowText(cur))}</span>` +
      `<span class="upgrade-plate">` +
        `<span class="upgrade-plate-head"><b class="upgrade-plate-big">${escapeHtml(card.big)}</b><span class="upgrade-plate-label">${escapeHtml(card.label)}</span></span>` +
        `<span class="upgrade-plate-detail upgrade-desc">${escapeHtml(card.detail)}</span>` +
      `</span>` +
    `</span>` +
    `<span class="upgrade-cta">UPGRADE</span>` +
  `</button>`;
}
function passiveNameHtml(nm, offered, showTag) {
  const stack = offered >= 2 ? ` <i class="upgrade-plus upgrade-stack-num" aria-label="stack ${offered}">${trialNumeral(offered)}</i>` : '';
  const tag = showTag === false ? '' : ' <i class="upgrade-plus upgrade-passive-tag">PASSIVE</i>';
  return `${escapeHtml(nm)}${stack}${tag}`;
}
function passiveNowLineHtml(id, owned) {
  if (!owned) return '';
  const now = passiveNowText(Core.passiveBoonStats(id, owned));
  return `<span class="upgrade-now">NOW: ${escapeHtml(now)}</span>`;
}
function passiveOptionHtml(id, i, lp, weapon, lpPicked) {
  const u = UPGRADE_BY_ID[id];
  if (!u || !u.passive) return '';
  const myList = (lp && lp.upgrades) || [];
  const owned = myList.filter(x => x === id).length;
  const offered = owned + 1;
  const mine = !!(lp && lp.upgradePick === id);
  const nm = boonName(u, weapon);
  const card = passiveCardData(id, offered);
  if (!card) return '';
  const nowHtml = passiveNowLineHtml(id, owned);
  const touch = elementTouchHtml(lp);
  return upgradeCardOpenHtml(i, lpPicked, mine, u.color, ' passive-card family-art' + (touch ? ' rune-touched' : '') + upgradeCardSynergyClass(myList, id), '') +
    `<span class="upgrade-key">${i + 1}</span>` +
    `<span class="upgrade-bar"></span>` +
    `<span class="upgrade-rune">${boonIconHtml(u, weapon)}</span>` +
    `<span class="upgrade-info">` +
      `<span class="upgrade-name">${passiveNameHtml(nm, offered, false)}</span>` +
      `<span class="upgrade-kind upgrade-own passive-kind">${escapeHtml(passiveKindText(card.stats, owned))}</span>` +
      `<span class="upgrade-desc upgrade-flavour">${escapeHtml(boonFlavourFor(id))}</span>` +
      touch +
    `</span>` +
    `<span class="upgrade-values">` +
      nowHtml +
      `<span class="upgrade-plate">` +
        `<span class="upgrade-plate-head"><b class="upgrade-plate-big">${escapeHtml(card.big)}</b><span class="upgrade-plate-label">${escapeHtml(card.label)}</span></span>` +
        `<span class="upgrade-plate-detail upgrade-desc">${escapeHtml(card.detail)}</span>` +
      `</span>` +
    `</span>` +
    upgradeCtaHtml(mine, i) +
  `</button>`;
}
function bossUpgradeKindHtml(baseId, owned) {
  const elDef = Core.elementBoonDef(baseId), fam = boonFamilyOf(baseId);
  if (elDef) return `RUNE · ${Core.ELEMENTS[elDef.element].name} · BOSS UPGRADE · UPGRADED`;
  if (fam === 'temper') return `TEMPER · BOSS UPGRADE · YOUR ×${owned} STACKS`;
  return `BOSS UPGRADE · YOUR ×${owned} STACKS`;
}
function bossUpgradeExtra(baseId) {
  const elDef = Core.elementBoonDef(baseId);
  return (elDef ? ' boon-upgrade element-card' : ' boon-upgrade') + familyRowClass(baseId);
}
function upgradeFormOptionHtml(id, i, lp, weapon, lpPicked) {
  const baseId = id.slice(3), u = UPGRADE_BY_ID[baseId], ud = boonUpgradeDef(baseId);
  if (!u || !ud) return '';
  if (u.passive) return passiveUpgradeOptionHtml(id, i, lp, weapon, lpPicked);
  const mine = !!(lp && lp.upgradePick === id);
  const myList = (lp && lp.upgrades) || [];
  const nm = boonName(u, weapon);
  const owned = Math.max(1, myList.filter(x => x === baseId).length);
  const cur = boonDesc(u, weapon, owned);
  const next = typeof ud.desc === 'function' ? ud.desc(weapon) : ud.desc;
  const plate = boonUpgradePlateFor(baseId, next);
  const elDef = Core.elementBoonDef(baseId);
  const color = familyRowColor(baseId, u);
  const extra = bossUpgradeExtra(baseId);
  const kind = bossUpgradeKindHtml(baseId, owned);
  const name = elDef ? `${escapeHtml(nm)}${elementChipHtml(elDef)}` : escapeHtml(nm);
  return upgradeCardOpenHtml(i, lpPicked, mine, color, extra, `UPGRADE OF ${nm} · BOSS REWARD · PERMANENT UPGRADE`) +
    `<span class="upgrade-key">${i + 1}</span>` +
    `<span class="upgrade-bar"></span>` +
    `<span class="upgrade-rune">${boonIconHtml(u, weapon)}</span>` +
    `<span class="upgrade-info">` +
      `<span class="upgrade-name">${name} <i class="upgrade-plus">UPGRADED</i></span>` +
      `<span class="upgrade-kind upgrade-own">${escapeHtml(kind)}</span>` +
      `<span class="upgrade-desc upgrade-flavour">${escapeHtml(boonFlavourFor(baseId))}</span>` +
    `</span>` +
    `<span class="upgrade-values">` +
      `<span class="upgrade-now">CURRENT · ${escapeHtml(cur)}</span>` +
      `<span class="upgrade-plate">` +
        `<span class="upgrade-plate-head"><b class="upgrade-plate-big">${escapeHtml(plate.big)}</b><span class="upgrade-plate-label">${escapeHtml(plate.label)}</span></span>` +
        `<span class="upgrade-plate-detail upgrade-desc upgrade-new-effect"><b class="upgrade-new-tag">UPGRADED</b> · ${escapeHtml(plate.detail)}</span>` +
      `</span>` +
    `</span>` +
    `<span class="upgrade-cta">UPGRADE</span>` +
  `</button>`;
}

function upgradeOptionHtml(id, i, lp, weapon, lpPicked) {
  if (isBoonUpgradeChoice(id)) return upgradeFormOptionHtml(id, i, lp, weapon, lpPicked);
  const u = UPGRADE_BY_ID[id];
  if (!u) return '';
  if (u.passive) return passiveOptionHtml(id, i, lp, weapon, lpPicked);
  const myList = (lp && lp.upgrades) || [];
  const owned = myList.filter(x => x === id).length;
  const mine = !!(lp && lp.upgradePick === id);
  const nm = boonName(u, weapon);
  const total = boonDesc(u, weapon, owned + 1);
  const now = owned ? boonDesc(u, weapon, owned) : '';
  const near = synergiesFinishingFor(myList, id);
  const active = synergyNamesForBoon(myList, id);
  const parts = elementCardPartsFor(id, nm, myList, near, active, owned, weapon, total);
  const elDef = Core.elementBoonDef(id);
  const color = familyRowColor(id, u);
  const kind = parts.kind || `<span class="upgrade-kind upgrade-own">${escapeHtml(stackRailText('TEMPER', 'WEAPON BOON', owned))}</span>`;
  const extra = familyRowClass(id) + parts.extra;
  return upgradeCardOpenHtml(i, lpPicked, mine, color, extra, upgradeRowTitle(near)) +
    `<span class="upgrade-key">${i + 1}</span>` +
    `<span class="upgrade-bar"></span>` +
    `<span class="upgrade-rune">${boonIconHtml(u, weapon)}</span>` +
    `<span class="upgrade-info">` +
      `<span class="upgrade-name">${parts.name}</span>` +
      kind +
      `<span class="upgrade-desc upgrade-flavour">${escapeHtml(boonFlavourFor(id))}</span>` +
    `</span>` +
    `<span class="upgrade-values">` +
      runeUpgradeLineHtml(near, active) + upgradeExtraNowHtml(elDef, owned, now) +
      `<span class="upgrade-plate">` +
        `<span class="upgrade-plate-head"><b class="upgrade-plate-big">${escapeHtml(parts.plate.big)}</b><span class="upgrade-plate-label">${escapeHtml(parts.plate.label)}</span></span>` +
        `<span class="upgrade-plate-detail upgrade-desc">${escapeHtml(parts.plate.detail)}</span>` +
      `</span>` +
    `</span>` +
    upgradeCtaHtml(mine, i) +
  `</button>`;
}

function upgradeRowList() {
  if (!upgradeOptions || !upgradeOptions.querySelectorAll) return [];
  return Array.from(upgradeOptions.querySelectorAll('.upgrade-card'));
}
function upgradeRowCanSelect(row) {
  if (!row) return false;
  if (row.disabled) return false;
  return !!row.classList;
}
function renderUpgradeOptions(lp, weapon, choices) {
  const lpPicked = !!(lp && lp.upgradePick);
  upgradeOptions.innerHTML = choices.map((id, i) => upgradeOptionHtml(id, i, lp, weapon, lpPicked)).join('');
  upgradeSelIndex = -1;
  if (upgradeOptions.classList) upgradeOptions.classList.remove('hover-armed');
}
function markUpgradeRowSelected(row) {
  const rows = upgradeRowList();
  const can = upgradeRowCanSelect(row);
  const sel = can ? rows.indexOf(row) : -1;
  for (const el of rows) {
    if (el.classList) el.classList.toggle('selected', can && el === row);
  }
  upgradeSelIndex = sel;
  return sel;
}
function onUpgradeOptionsHover(e) {
  const row = e.target && e.target.closest ? e.target.closest('.upgrade-card') : null;
  markUpgradeRowSelected(row);
}
function onUpgradeOptionsMouseOver(e) {
  if (!upgradeOptions.classList || !upgradeOptions.classList.contains('hover-armed')) return;
  onUpgradeOptionsHover(e);
}
function onUpgradeOptionsPointerMove(e) {
  if (e && e.pointerType === 'touch') return;
  if (upgradeOptions.classList) upgradeOptions.classList.add('hover-armed');
  onUpgradeOptionsHover(e);
}
function upgradeEnabledRows() { return upgradeRowList().filter(row => !row.disabled); }
function upgradeRowChoiceIndex(row) { return upgradeRowList().indexOf(row); }
function upgradeSelectedRowPos(rows) {
  for (let i = 0; i < rows.length; i++) {
    if (upgradeRowChoiceIndex(rows[i]) === upgradeSelIndex) return i;
  }
  return -1;
}
function wrapRowIndex(idx, len) { return ((idx % len) + len) % len; }
function selectUpgradeRowByIndex(idx) {
  const rows = upgradeRowList();
  if (idx < 0 || idx >= rows.length) return false;
  const row = rows[idx];
  if (!upgradeRowCanSelect(row)) return false;
  markUpgradeRowSelected(row);
  return true;
}
function moveUpgradeSelection(step) {
  const rows = upgradeEnabledRows();
  if (!rows.length) return -1;
  const cur = upgradeSelectedRowPos(rows);
  const next = cur < 0 ? (step > 0 ? 0 : rows.length - 1) : wrapRowIndex(cur + step, rows.length);
  const row = rows[next];
  markUpgradeRowSelected(row);
  if (row && row.focus) { try { row.focus(); } catch (err) { /* ignore */ } }
  return next;
}
function takeSelectedUpgradeRow() {
  if (upgradeSelIndex < 0) return;
  pickUpgrade(upgradeSelIndex);
}

function upgradePickInfo(p) {
  const raw = p.upgradePick;
  if (!raw) return { label: 'choosing...', up: false };
  const baseId = raw.indexOf('up:') === 0 ? raw.slice(3) : raw;
  const u = UPGRADE_BY_ID[baseId];
  if (!u) return { label: 'READY', up: false };
  return { label: escapeHtml(boonName(u, p.weapon || WEAPONS.sword)) + (raw.indexOf('up:') === 0 ? ' ↑' : ''), up: raw.indexOf('up:') === 0 };
}
function upgradePickChipHtml(p) {
  const info = upgradePickInfo(p);
  return `<span class="upgrade-pick${p.upgradePick ? ' done' : ''}"><i style="background:${Core.safeColor(p.color, '#d9c49b')}"></i>${escapeHtml(p.name)}: ${info.label}</span>`;
}

function renderUpgradePicks() {
  upgradePicks.innerHTML = players.length > 1 ? players.map(upgradePickChipHtml).join('') : '';
}

function upgradeBoardRowHtml(r) {
  const fbCol = r.kind === 'players' ? '#d9c49b' : (r.kind === 'env' ? '#8c8377' : '#b5382c');
  const col = Core.safeColor(r.color, fbCol);
  return `<span class="ub-row"><i style="background:${col}"></i>${escapeHtml(r.name)} <b>${formatScore(r.amount)}</b> <em>${Math.round(finiteOr(r.share, 0) * 100)}%</em></span>`;
}

function renderUpgradeBoard(fbRows) {
  if (!upgradeBoardEl) return;
  upgradeBoardEl.innerHTML = fbRows.length
    ? `<span class="ub-label">DAMAGE · BOSS ${game.roundIndex + 1}</span>` + fbRows.map(upgradeBoardRowHtml).join('')
    : '';
}

function renderUpgradeHint(lpPicked) {
  if (lpPicked) {
    const waiting = players.filter(p => !p.upgradePick);
    upgradeHint.textContent = players.length > 1 && waiting.length ? `WAITING FOR ${waiting.map(p => p.name).join(', ')}...` : 'THE NEXT LORD WAKES...';
    return;
  }
  upgradeHint.textContent = 'PRESS 1, 2 OR 3 · OR CLICK A ROW';
}

function renderUpgradeScreen() {
  if (game.state !== 'upgrade') return;
  const lp = getLocalPlayer();
  const weapon = upgradeWeaponFor(lp);
  const cls = classFor(lp && lp.classId);
  const choices = upgradeChoicesFor(lp);
  const fbRows = upgradeBoardRows(upgradeFightBoard());
  const key = upgradeRenderStateKey(lp, choices, weapon, cls, fbRows);
  if (key === upgradeRenderKey) return;
  upgradeRenderKey = key;
  renderUpgradeHeader(lp, weapon, cls);
  renderUpgradeOptions(lp, weapon, choices);
  renderUpgradePicks();
  renderUpgradeBoard(fbRows);
  renderUpgradeHint(!!(lp && lp.upgradePick));
  if (typeof refreshSynergiesWindow === 'function') refreshSynergiesWindow(lp, weapon);
}

function guestPickUpgrade(lp, choice, i) {
  if (!net.conn || !net.conn.open) return;
  lp.upgradePick = choice; // show the pick at once; the host confirms it
  renderUpgradeScreen();
  sendGuest({ t: 'pick', i });
}
function pickUpgrade(i) {
  if (game.state !== 'upgrade') return;
  if (upgradeInputLocked()) return;
  const lp = getLocalPlayer();
  const choice = ((lp && lp.upgradeChoices) || [])[i];
  if (!choice || !lp || lp.upgradePick) return;
  Sound.sfx('boonPickup');
  if (isGuest()) { guestPickUpgrade(lp, choice, i); return; }
  hostSetPick(lp, i);
}

function hostPickChoice(p, i) {
  if (net.mode === 'guest' || game.state !== 'upgrade') return null;
  if (upgradeInputLocked()) return null;
  const choice = ((p && p.upgradeChoices) || [])[i];
  return p && choice && !p.upgradePick ? choice : null;
}
function hostSetPick(p, i) {
  const choice = hostPickChoice(p, i);
  if (!choice) return;
  p.upgradePick = choice;
  markBoonPicked(p, choice);
  if (hostCheckUpgradeDone()) return;
  renderUpgradeScreen();
  if (net.mode === 'host') hostSendSnapshot();
}

function hostCheckUpgradeDone() {
  if (game.state !== 'upgrade') return false;
  if (players.length && players.every(p => p.upgradePick || !(p.upgradeChoices || []).length)) {
    finishUpgradePhase();
    return true;
  }
  return false;
}

function applyPickedUpgrades() {
  const local = net.mode !== 'guest' ? players[0] : null;
  let keptPick = null;
  for (const p of players) {
    if (p.upgradePick) {
      markBoonPicked(p, p.upgradePick);
      applyUpgrade(p, p.upgradePick);
      if (typeof recordNewComboSurges === 'function' && net.mode !== 'guest') recordNewComboSurges(p);
      if (p === local) keptPick = p.upgradePick;
    }
    p.upgradePick = null;
    p.upgradeChoices = null;
  }
  return keptPick;
}
/** Append one boon to the carried saga list, capped like Core.parseSave. */
function pushSavedUpgrade(id) {
  if (save.upgrades.length >= Core.SAVE_UPGRADES_MAX) return false;
  save.upgrades.push(id);
  return true;
}
function localPickerFor() {
  return typeof players !== 'undefined' && players.length ? players[0] : null;
}
function saveSoloBossUpgrade(base) {
  if (!UPGRADE_BY_ID[base]) return;
  save.wave = 0;
  if (Core.passiveBoonIs(base)) {
    pushSavedUpgrade(base);
    save.highestBoss = Math.min(BOSS_COUNT, Math.max(save.highestBoss, game.roundIndex + 1));
    writeSave();
    return;
  }
  if (!Array.isArray(save.boonUpgrades)) save.boonUpgrades = [];
  if (save.boonUpgrades.indexOf(base) === -1) save.boonUpgrades.push(base);
  save.highestBoss = Math.min(BOSS_COUNT, Math.max(save.highestBoss, game.roundIndex + 1));
  writeSave();
}
function saveSoloKeptPick(keptPick) {
  // Only a solo run stacks the pick into the saga save. Co-op boons live for
  // one run only and never rise into the host's saved saga.
  if (!keptPick || game.practice != null || net.mode !== 'solo') return;
  keptPick = remapUpgradeChoiceFor(localPickerFor(), keptPick);
  if (keptPick.indexOf('up:') === 0) {
    saveSoloBossUpgrade(keptPick.slice(3));
    return;
  }
  if (!UPGRADE_BY_ID[keptPick]) return;
  pushSavedUpgrade(keptPick);
  save.wave = 0;
  save.highestBoss = Math.min(BOSS_COUNT, Math.max(save.highestBoss, game.roundIndex + 1));
  writeSave();
}
function saveSoloWavePick(keptPick) {
  keptPick = remapUpgradeChoiceFor(localPickerFor(), keptPick);
  if (!keptPick || game.practice != null || net.mode !== 'solo' || !UPGRADE_BY_ID[keptPick]) return;
  pushSavedUpgrade(keptPick);
  save.wave = Core.stageWaveIndex(game.stageWave) + 1;
  writeSave();
}
/* A solo picker is a saved checkpoint: the cleared wave or boss must not replay
   on reload, and the offered cards plus the run totals stay exact. */
const PENDING_PICK_KEY = 'ironblood.pending-pick.v1';
const PENDING_PICK_CHOICES_MAX = 3;
function clearPendingPick() {
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(PENDING_PICK_KEY); } catch (err) { /* storage blocked */ }
}
function cleanPendingPickChoice(kind, raw) {
  if (typeof raw !== 'string' || raw.length > 64) return '';
  if (kind === 'boss') {
    if (raw.indexOf('up:') !== 0) return '';
    return UPGRADE_BY_ID[raw.slice(3)] ? raw : '';
  }
  if (kind !== 'wave' || raw.indexOf('up:') === 0) return '';
  return UPGRADE_BY_ID[raw] ? raw : '';
}
function cleanPendingPickChoices(kind, raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const limit = Math.min(raw.length, 12);
  for (let i = 0; i < limit && out.length < PENDING_PICK_CHOICES_MAX; i++) {
    const id = cleanPendingPickChoice(kind, raw[i]);
    if (id && out.indexOf(id) === -1) out.push(id);
  }
  return out;
}
function pendingPickNumber(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}
const PENDING_PICK_NUMBERS = [['round', 0, BOSS_COUNT - 1], ['wave', 0, Core.STAGE_WAVES], ['cycle', 1, 999], ['score', 0, 1e9], ['kills', 0, BOSS_COUNT], ['runTime', 0, 864000], ['maxCombo', 0, 1000000]];
function pendingPickNumbers(data) {
  const out = {};
  for (let i = 0; i < PENDING_PICK_NUMBERS.length; i++) {
    const s = PENDING_PICK_NUMBERS[i];
    const n = pendingPickNumber(data[s[0]], s[1], s[2]);
    if (n == null) return null;
    out[s[0]] = n;
  }
  return out;
}
function pendingPickObject(data) {
  return !!(data && typeof data === 'object' && !Array.isArray(data));
}
function pendingPickKind(data) {
  if (data.kind === 'wave') return 'wave';
  if (data.kind === 'boss') return 'boss';
  return '';
}
function pendingPickMatchesSave(kind, nums) {
  if (!save) return false;
  if (save.highestBoss >= BOSS_COUNT) return false;
  if (save.highestBoss !== nums.round || save.cycle !== nums.cycle) return false;
  if (kind === 'boss') return nums.wave === Core.STAGE_WAVES;
  return nums.wave === save.wave;
}
function normalizePendingPick(data) {
  if (!pendingPickObject(data)) return null;
  const kind = pendingPickKind(data);
  if (!kind) return null;
  const choices = cleanPendingPickChoices(kind, data.choices);
  if (!choices.length) return null;
  const nums = pendingPickNumbers(data);
  if (!nums) return null;
  if (!pendingPickMatchesSave(kind, nums)) return null;
  return { kind: kind, round: nums.round, wave: nums.wave, choices: choices, cycle: nums.cycle, score: nums.score, kills: nums.kills, runTime: nums.runTime, maxCombo: nums.maxCombo };
}
function storePendingPick(pending) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(PENDING_PICK_KEY, JSON.stringify(pending));
    return true;
  } catch (err) { return false; }
}
function rememberSoloPicker() {
  if (net.mode !== 'solo' || game.practice != null || game.state !== 'upgrade') return false;
  const lp = localPickerFor();
  if (!lp) return false;
  const waveKind = game.upgradeKind === 'wave';
  const pending = normalizePendingPick({
    kind: waveKind ? 'wave' : 'boss', round: game.roundIndex,
    wave: waveKind ? Core.stageWaveIndex(game.stageWave) : Core.STAGE_WAVES,
    choices: lp.upgradeChoices, cycle: save.cycle,
    score: game.score, kills: game.kills, runTime: game.runTime, maxCombo: game.maxCombo
  });
  if (!pending) return false;
  return storePendingPick(pending);
}
function readPendingPick() {
  if (net.mode !== 'solo' || game.practice != null) return null;
  let raw = null;
  try { if (typeof localStorage !== 'undefined') raw = localStorage.getItem(PENDING_PICK_KEY); } catch (err) { return null; }
  if (!raw) return null;
  let data = null;
  try { data = JSON.parse(raw); } catch (err) { data = null; }
  const pending = normalizePendingPick(data);
  if (!pending) { clearPendingPick(); return null; }
  return pending;
}
function resumeSoloPendingPick() {
  if (net.mode !== 'solo' || game.practice != null) return false;
  const pending = readPendingPick();
  const lp = localPickerFor();
  if (!pending || !lp) return false;
  game.roundIndex = pending.round;
  game.arena = arenaForBoss(pending.round);
  game.arenaIntroLast = game.arena;
  game.cycle = save.cycle;
  game.difficulty = save.difficulty;
  game.score = pending.score; game.kills = pending.kills; game.runTime = pending.runTime; game.maxCombo = pending.maxCombo;
  game.combo = 0; game.comboTimer = 0; game.allDownT = 0;
  game.upgradeKind = pending.kind;
  game.state = 'upgrade';
  game.banner = null; game.bannerQueue = [];
  game.stageActive = pending.kind === 'wave';
  game.stageWave = pending.kind === 'wave' ? pending.wave : 0;
  game.stageClearT = 0; game.stageTotal = 0; game.stageKilled = 0;
  game.stageRespawnsLeft = 0; game.stageScheduledLeft = 0; game.stageSpawnSeq = 0; game.pendingStageWave = 0;
  enemies = []; pickups = []; boss = null; projectiles = []; telegraphs = []; rings = []; elementPatches = [];
  if (typeof clearPassiveEffects === 'function') clearPassiveEffects();
  for (const p of players) { p.upgradePick = null; p.upgradeChoices = []; }
  lp.upgradeChoices = pending.choices.slice();
  game.upgradeChoices = lp.upgradeChoices;
  upgradeSelIndex = -1; upgradeRenderKey = ''; elementPatches = [];
  resetInput(); setTouchVisible(false);
  renderUpgradeScreen();
  upgradeEl.classList.remove('hidden');
  globalThis.focusUpgradeDialog?.();
  const shownAt = performance.now();
  game.upgradeAt = shownAt;
  beginUpgradeLock(shownAt);
  hudCache.hp = -1; hudCache.boss = -1; hudCache.boonHint = ''; hudCache.bossName = ''; hudCache.trial = '';
  syncHud();
  return true;
}
function resumeAfterWaveUpgrade() {
  game.state = 'playing';
  game.stageActive = true;
  const cur = Core.stageWaveIndex(game.stageWave);
  if (cur + 1 < Core.STAGE_WAVES) beginStageWave(cur + 1);
  else beginBossFight(game.roundIndex);
}
function finishWaveUpgrade(keptPick) {
  if (typeof closeSynergiesWindow === 'function') closeSynergiesWindow();
  if (net.mode === 'solo' && game.practice == null && typeof clearPendingPick === 'function') clearPendingPick();
  saveSoloWavePick(keptPick);
  game.upgradeChoices = [];
  game.upgradeKind = '';
  upgradeRenderKey = '';
  endUpgradeLock();
  upgradeEl.classList.add('hidden');
  resumeAfterWaveUpgrade();
}
function finishUpgradePhase() {
  if (game.state !== 'upgrade') return;
  // Picker time never counts as guest silence. For co-op the idle clock was
  // paused on every tick (see refreshHostPeerSeen(now, true)), so active
  // silence gathered before the picker still adds up after it. A PvP duel
  // restarts the rival clock on resume instead.
  if (net.pvp && typeof refreshHostPeerSeen === 'function') refreshHostPeerSeen();
  if (typeof closeSynergiesWindow === 'function') closeSynergiesWindow();
  const keptPick = applyPickedUpgrades();
  if (game.upgradeKind === 'wave') { finishWaveUpgrade(keptPick); return; }
  if (net.mode === 'solo' && game.practice == null && typeof clearPendingPick === 'function') clearPendingPick();
  saveSoloKeptPick(keptPick);
  game.upgradeChoices = [];
  upgradeRenderKey = '';
  endUpgradeLock();
  upgradeEl.classList.add('hidden');
  game.roundIndex++;
  startRound(game.roundIndex, true);
}

function hostAutoPick() {
  if (game.state !== 'upgrade' || net.mode !== 'host') return;
  if (!players.length) return;
  for (const p of players) {
    const choices = p.upgradeChoices || [];
    if (!p.upgradePick && choices.length) p.upgradePick = choices[Math.floor(Math.random() * choices.length)];
  }
  finishUpgradePhase();
}

/* ------------------------------------------------------------
   ROUND FLOW
   ------------------------------------------------------------ */
function resetPlayerAtSpawn(p) {
  const sp = SPAWN_POINTS[p.slot % SPAWN_POINTS.length];
  p.x = sp[0]; p.y = sp[1]; p.knockX = 0; p.knockY = 0;
  p.attack = null; p.queued = false; p.dashT = 0; p.dashCd = 0; p.comboIndex = 0;
  p.lastAttackEnd = -10; p.hurtInvuln = 1.0; p.dead = false; p.deathT = 0; p.faceX = 1; p.faceAng = 0;
  p.aimAngle = -Math.PI / 2; p.aimX = 0; p.aimY = -1; p.moving = false; p.flashT = 0;
  p.slideX = 0; p.slideY = 0;
  p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false; p.stam = STAM_MAX; p.stamDelay = 0; p.tapQueued = 0;
  p.blocking = false; p.blockT = 0; p.blockHitT = 0; p.blockBroken = false;
  p.meleeHits = 0; p.elemHits = 0; p.doomT = 0; p.hideBlockCd = 0; p.bulwarkUsed = false; p.dashHitIds = {};
  p.netMove.x = 0; p.netMove.y = 0; p.netAtk = false; p.netPrevAtk = false; p.netBlk = false; p.netDash = false; p.netAim = -Math.PI / 2;
}

function clearArenaEntrance() {
  game.arenaIntroActive = false;
  game.arenaIntroT = 0;
}
function arenaEntranceActive() {
  return !!(game.arenaIntroActive && IB.ArenaEntrance);
}
function arenaEntranceFrame() {
  if (!arenaEntranceActive()) return -1;
  return IB.ArenaEntrance.frameAt(game.arenaIntroT);
}
function resetArenaEntranceForFreshRun(keepMarker) {
  if (!keepMarker) game.arenaIntroLast = -1;
}
function consumeArenaEntranceMarkerRetry() {
  var keep = !!(game.entranceMarkerRetry && game.state === 'ended' && game.endInfo && !game.endInfo.victory && !game.endInfo.practice);
  game.entranceMarkerRetry = false;
  return keep;
}
function arenaEntranceSound() {
  if (typeof Sound !== 'undefined' && Sound && typeof Sound.sfx === 'function') Sound.sfx('arenaEntrance');
}
function beginArenaEntranceForRound(arena) {
  if (!IB.ArenaEntrance) return false;
  if (!IB.ArenaEntrance.isNewArena(game.arenaIntroLast, arena)) { clearArenaEntrance(); return false; }
  game.arenaIntroLast = arena;
  game.arenaIntroActive = true;
  game.arenaIntroT = 0;
  game.shake = 0; game.redFlash = 0; game.blockFlash = 0;
  arenaEntranceSound();
  resetInput();
  return true;
}
function tickArenaEntrance(dt) {
  if (!arenaEntranceActive()) return false;
  game.arenaIntroT += dt;
  if (game.arenaIntroT < IB.ArenaEntrance.DURATION) return true;
  clearArenaEntrance();
  input.mouseDown = false; input.touchAttack = false; input.mouseBlock = false; input.touchBlock = false;
  input.tapQueued = 0; net.dashRequest = false;
  releaseArenaEntranceSpawns();
  return false;
}
function releaseArenaEntranceSpawns() {
  if (typeof spawnStageEnemies !== 'function') return;
  if (!game.stageActive || game.stageWave !== 0 || game.stageTotal > 0 || enemies.length) return;
  // A saved solo run can resume on wave II or III. The first arena entrance
  // holds the wave spawn (spawnStageEnemies returns while it plays), so start
  // the queued saved wave now instead of falling back to wave I.
  if (game.pendingStageWave > 0 && typeof beginStageWave === 'function') {
    const w = game.pendingStageWave;
    game.pendingStageWave = 0;
    beginStageWave(w);
    return;
  }
  spawnStageEnemies(game.roundIndex, 0);
}
function advanceGuestArenaEntrance(dt) {
  if (!game.arenaIntroActive) return;
  game.arenaIntroT = Math.min(IB.ArenaEntrance.DURATION, game.arenaIntroT + dt);
}
function applySnapshotArenaEntrance(s) {
  if (typeof s.ai === 'undefined') return;
  var f = Math.max(0, Math.floor(finiteOr(s.aif, 0)));
  if (!s.ai) { clearArenaEntrance(); return; }
  if (!game.arenaIntroActive) { game.arenaIntroActive = true; game.arenaIntroT = f / 30; arenaEntranceSound(); return; }
  if (Math.abs(game.arenaIntroT - f / 30) > 0.08) game.arenaIntroT = f / 30;
}
function syncArenaEntranceHud(active, frame) {
  if (!hudLeftPlate) return;
  var flash = active && frame >= 14 && frame <= 19;
  hudLeftPlate.classList.toggle('arena-strike', flash);
}
function arenaEntranceClassId(lp) {
  if (lp && lp.classId) return lp.classId;
  return save.class || 'bjorn';
}
/* Each player's entrance anchors to that player's real spawn point. */
function arenaEntranceSpawnSlot(p) {
  if (!p || p.slot == null || typeof SPAWN_POINTS === 'undefined' || !SPAWN_POINTS.length) return null;
  var n = SPAWN_POINTS.length;
  return SPAWN_POINTS[((p.slot % n) + n) % n] || null;
}
function arenaEntranceSpawnPoint(p) {
  var sp = arenaEntranceSpawnSlot(p);
  if (sp) return { x: sp[0], y: sp[1] };
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: p.x, y: p.y };
  return { x: 640, y: 552 };
}
function arenaEntranceSpawnAnchor(p) {
  var sp = arenaEntranceSpawnPoint(p);
  if (typeof cameraView !== 'function') return sp;
  var cam = cameraView();
  return { x: W / 2 + (sp.x - W / 2) * cam.zoom, y: H / 2 + cam.y + (sp.y - H / 2) * cam.zoom };
}
function arenaEntranceDrawPlayers(lp) {
  var out = [];
  if (typeof players !== 'undefined' && players && players.length) {
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      if (!p) continue;
      var a = arenaEntranceSpawnAnchor(p);
      out.push({ classId: p.classId || arenaEntranceClassId(null), x: a.x, y: a.y, player: p, isLocal: !!p.isLocal });
    }
  }
  if (!out.length) {
    var fallback = arenaEntranceSpawnAnchor(lp || null);
    out.push({ classId: arenaEntranceClassId(lp), x: fallback.x, y: fallback.y, player: lp, isLocal: true });
  }
  return out;
}
function drawArenaEntranceOverlay(c, active) {
  var frame = active ? arenaEntranceFrame() : -1;
  syncArenaEntranceHud(active, frame);
  if (!active || !IB.ArenaEntrance) return;
  if (stageEl) stageEl.classList.remove('boss-card-up');
  var lp = getLocalPlayer();
  var ar = ARENAS[game.arena] || ARENAS[0];
  IB.ArenaEntrance.draw(c, {
    frame: frame, classId: arenaEntranceClassId(lp),
    arenaId: game.arena || 0, arenaName: ar.name, player: lp,
    players: arenaEntranceDrawPlayers(lp),
    reducedMotion: typeof reducedMotion !== 'undefined' && reducedMotion()
  });
}
function startRound(index, fromDeath) {
  telegraphs = []; projectiles = []; rings = []; afterimages = []; bursts = []; if (typeof clearPassiveEffects === 'function') clearPassiveEffects();
  if (IB.EnemyArt && IB.EnemyArt.clearDeaths) IB.EnemyArt.clearDeaths();
  enemies = []; pickups = []; boss = null;
  game.fightDamage = emptyBoard();
  game.fightBoard = null;
  game.roundIndex = index;
  game.arena = arenaForBoss(index);
  beginArenaEntranceForRound(game.arena);
  game.arenaT = 0; game.arenaNext = 3.2; game.fissureFlip = 0;
  for (const p of players) {
    if (fromDeath) {
      if (p.dead) {
        p.hp = 55;
        addFloating(p.x, p.y - 128, '+55 REVIVED', '#b7ff5a', 30);
      } else {
        p.hp = Math.min(p.maxHp, p.hp + 35);
        addFloating(p.x, p.y - 128, '+35 VIGOR', '#b7ff5a', 28);
      }
    } else {
      p.hp = p.maxHp;
    }
    resetPlayerAtSpawn(p);
    p.hurtInvuln = 1.0;
  }
  boardEnsure(game.damage, 'enemies', 'stage', 'STAGE FOES', '#b5382c');
  boardEnsure(game.fightDamage, 'enemies', 'stage', 'STAGE FOES', '#b5382c');
  // Every boss is preceded by three longer waves of smaller foes: normal,
  // hard and final. The pickup timer carries across all three waves and
  // resets when the boss arrives, so the extra waves do not change boon pacing.
  game.stageRespawnsLeft = 0; game.stageScheduledLeft = 0; game.stageSpawnSeq = 0; game.pendingStageWave = 0;
  game.stageActive = true; game.stageClearT = 0; game.stageKilled = 0; game.stageTotal = 0; game.stageWave = 0;
  spawnStageEnemies(index, 0);
  game.pickupT = rand(10, 16);
  // The three pre-boss waves start without a popup title; the first boss keeps
  // its arena and boss intro cards when it arrives.
  game.bannerQueue = []; game.banner = null;
  game.state = 'playing';
  game.combo = 0; game.comboTimer = 0; game.hitstop = 0; game.allDownT = 0;
  if (!arenaEntranceActive()) game.shake = Math.max(game.shake, 5);
  hudCache.hp = -1; hudCache.boss = -1; hudCache.name = ''; hudCache.party = ''; hudCache.trial = ''; hudCache.cycle = ''; hudCache.boonHint = ''; hudCache.bossName = ''; hudCache.boons = ''; hudCache.diff = '';
  setTouchVisible(true);
  syncHud();
  if (net.mode === 'host') hostSendSnapshot();
}

function bossArenaCardFor(index, ar) {
  return index % 2 === 0 ? {
    type: 'intro', kicker: 'NOW ENTERING', title: ar.name, sub: ar.sub, accent: ar.accent, age: 0, dur: 1.5
  } : null;
}
function bossIntroCardFor(index, ar, boonOn, boonPct) {
  const many = players.length > 1;
  const kicker = `BOSS ${index + 1} OF ${BOSSES.length}` +
    (game.cycle > 1 ? ` · CYCLE ${game.cycle}` : '') +
    (game.practice != null ? ' · PRACTICE' : '') +
    (many ? ` · ${players.length} VIKINGS` : '') +
    (boonOn ? ` · BOONS +${boonPct.hp}% HEALTH` : '');
  return {
    type: 'intro', kicker,
    title: boss.name, sub: boss.sub, accent: ar.accent, age: 0, dur: 1.95
  };
}
function beginBossFight(index) {
  if (!game.stageActive) return;
  game.stageActive = false; game.stageClearT = 0;
  game.stageRespawnsLeft = 0; game.stageScheduledLeft = 0; game.stageSpawnSeq = 0; game.pendingStageWave = 0;
  enemies = []; pickups = []; telegraphs = []; projectiles = []; rings = []; elementPatches = []; if (typeof clearPassiveEffects === 'function') clearPassiveEffects();
  boss = makeBoss(index, players.length, game.cycle, players, game.difficulty);
  clampObjToArena(boss, bossArenaMargin(boss));
  Sound.sfx('bossSpawn');
  fx('bossSpawn', { x: boss.x, y: boss.y });
  const boonScale = boss.boonScale || boonScaleFor(players);
  const boonPct = boonScalePct(boonScale);
  const boonOn = hasBoonScale(boonScale);
  boardEnsure(game.damage, 'enemies', boss.key, boss.name, boss.color);
  boardEnsure(game.fightDamage, 'enemies', boss.key, boss.name, boss.color);
  const ar = ARENAS[game.arena] || ARENAS[0];
  const arenaCard = bossArenaCardFor(index, ar);
  const introCard = bossIntroCardFor(index, ar, boonOn, boonPct);
  game.bannerQueue = arenaCard ? [introCard] : [];
  game.banner = arenaCard || introCard;
  // Keep the spawn animation running until just after the intro banner clears,
  // so the player sees the ward and the SPAWNING label before the fight starts.
  const bannerTotal = (arenaCard ? arenaCard.dur : 0) + introCard.dur;
  boss.introT = -(bannerTotal - .45);
  game.combo = 0; game.comboTimer = 0; game.allDownT = 0;
  game.pickupT = rand(10, 16);
  hudCache.hp = -1; hudCache.boss = -1; hudCache.name = ''; hudCache.party = ''; hudCache.trial = ''; hudCache.cycle = ''; hudCache.boonHint = ''; hudCache.bossName = '';
  setTouchVisible(true);
  syncHud();
  if (net.mode === 'host') hostSendSnapshot();
}

function prepareCoopHostRun(coopHost) {
  if (coopHost) {
    applyFreshSaga();
    // A host who picked a raid class while a solo run was locked keeps that
    // class once the raid starts and the solo run has ended.
    const raidClass = players[0] && CLASS_BY_ID[players[0].classId] ? players[0].classId : null;
    if (raidClass && raidClass !== save.class) { save.class = raidClass; writeSave(); }
  }
}
function resolvePracticeIndex(coopHost, practiceIndex, beaten) {
  const ok = !coopHost && typeof practiceIndex === 'number' && practiceIndex >= 0 && practiceIndex < beaten;
  return ok ? practiceIndex : null;
}
function sagaForRunStart(prac) {
  // All bosses beaten: pressing play starts a fresh cycle from boss 1.
  if (prac == null && save.highestBoss >= BOSS_COUNT) {
    save.cycle++; save.highestBoss = 0; save.wave = 0; save.surges = [];
    writeSave();
  }
  // A real solo run locks its Viking from the first step until death, Saga
  // Complete, or the player ends the run from the pause or main menu.
  if (net.mode === 'solo' && prac == null) { save.runActive = true; writeSave(); }
}
function resetStartRunState(prac) {
  resetInput();
  game.score = 0; game.kills = 0; game.combo = 0; game.comboTimer = 0; game.maxCombo = 0;
  game.runTime = 0; game.time = 0; game.hitstop = 0; game.shake = 0; game.redFlash = 0; game.blockFlash = 0;
  game.allDownT = 0; game.endInfo = null;
  endRunSignInPrompt = false;
  if (typeof setPendingEndRun === 'function') setPendingEndRun(null);
  saveCleared = false;
  game.practice = prac; game.cycle = save.cycle;
  if (net.mode === 'solo') game.difficulty = save.difficulty;
  game.stageActive = false; game.stageClearT = 0; game.stageTotal = 0; game.stageKilled = 0; game.stageWave = 0;
  game.stageRespawnsLeft = 0; game.stageScheduledLeft = 0; game.stageSpawnSeq = 0; game.pendingStageWave = 0;
  game.banner = null; game.bannerQueue = [];
  surgeQueue = []; elementPatches = [];
  particles = []; projectiles = []; telegraphs = []; rings = []; texts = []; afterimages = []; netFx = []; bursts = []; enemies = []; pickups = []; if (typeof clearPassiveEffects === 'function') clearPassiveEffects(); clearBlood();
  game.damage = emptyBoard(); game.fightDamage = emptyBoard(); game.fightBoard = null;
}
function prepareCoopStartPlayer(p) {
  resetPlayerRunState(p);
  // The host keeps this device's boon history; guests brought theirs on join.
  if (p.isLocal && p.slot === 0) seedPlayerBoonHistory(p);
}
function prepareSoloStartPlayer(p) {
  const cls = classFor(save.class);
  const pal = PALETTES[cls.palette] || PALETTES[0];
  p.classId = cls.id; p.title = cls.role; p.weapon = WEAPONS[cls.weapon] || WEAPONS.unarmed;
  p.color = pal.accent; p.palette = pal.art;
  p.name = save.name || cls.name;
  p.upgrades = save.upgrades.slice();
  p.boonUpgrades = Array.isArray(save.boonUpgrades) ? save.boonUpgrades.slice() : [];
  p.firedSurges = cleanSurgeList(save.surges);
  if (game.practice != null) p.firedSurges = [];
  seedPlayerBoonHistory(p);
  p.stats = statsFor(p.upgrades, p.classId, p.boonUpgrades);
  p.maxHp = 100 + p.stats.hp; p.hp = p.maxHp; p.upgradePick = null; p.upgradeChoices = null; p.counterT = 0;
  if (typeof recordNewComboSurges === 'function') recordNewComboSurges(p);
}
function prepareOtherStartPlayer(p) {
  if (!Array.isArray(p.upgrades)) p.upgrades = [];
  p.stats = statsFor(p.upgrades, p.classId, p.boonUpgrades);
  p.maxHp = 100 + p.stats.hp; p.hp = p.maxHp; p.upgradePick = null; p.upgradeChoices = null; p.counterT = 0;
}
function initStartPlayers(coopHost) {
  if (net.mode === 'solo' || !players.length) {
    players = [createPlayer(0, 0, true, save.class)];
  }
  // Solo keeps every saga boon from earlier bosses and cycles. A co-op host
  // and every guest start with no boons, full health and full stamina.
  for (const p of players) {
    if (coopHost) prepareCoopStartPlayer(p);
    else if (p.isLocal && p.slot === 0 && net.mode !== 'guest') prepareSoloStartPlayer(p);
    else prepareOtherStartPlayer(p);
  }
}
function runStartIndex(prac, coopHost) {
  if (prac != null) return prac;
  return coopHost ? 0 : Math.min(BOSS_COUNT - 1, save.highestBoss);
}
function finishStartGame(prac, coopHost) {
  game.upgradeChoices = []; game.upgradeAt = 0;
  markControlsSeen(); hideControlsIntro(false);
  hideAllOverlays();
  hud.classList.add('show');
  hud.setAttribute('aria-hidden', 'false');
  hud.classList.toggle('guest', false);
  setTouchVisible(true);
  if (net.mode === 'solo' && prac == null && typeof resumeSoloPendingPick === 'function' && resumeSoloPendingPick()) return;
  startRound(runStartIndex(prac, coopHost), false);
  resumeSavedStageWave();
  if (net.mode === 'host') hostSendSnapshot();
}
function resumeSavedStageWave() {
  if (net.mode !== 'solo' || game.practice != null) return;
  const w = Math.max(0, Math.min(3, Math.floor(finiteOr(save.wave, 0))));
  if (w >= 3) beginBossFight(game.roundIndex);
  else if (w > 0) {
    // The arena entrance blocks the first wave spawn; queue the saved wave
    // and releaseArenaEntranceSpawns() starts it when the entrance ends.
    if (typeof arenaEntranceActive === 'function' && arenaEntranceActive()) game.pendingStageWave = w;
    else beginStageWave(w);
  }
}
function startGame(practiceIndex) {
  if (game.state === 'playing' || game.state === 'paused') return;
  if (net.mode === 'guest') return;
  if (namePickNeeded()) { promptForName(); return; }
  if (net.pvp) { startPvpMatch(); return; }
  refreshPresence();
  const coopHost = net.mode === 'host';
  const retryEntrance = consumeArenaEntranceMarkerRetry();
  prepareCoopHostRun(coopHost);
  const beaten = coopHost ? 0 : Math.min(save.highestBoss, BOSS_COUNT);
  const prac = resolvePracticeIndex(coopHost, practiceIndex, beaten);
  sagaForRunStart(prac);
  resetStartRunState(prac);
  initStartPlayers(coopHost);
  resetArenaEntranceForFreshRun(retryEntrance);
  finishStartGame(prac, coopHost);
}

function endFoeName() {
  return boss ? boss.name : ((BOSSES[game.roundIndex] || {}).name || 'the fjord');
}
function applyVictorySurvivorBonus() {
  const totalHp = players.reduce((sum, p) => sum + Math.max(0, p.hp), 0);
  const bonus = Math.round(totalHp * 20);
  if (bonus <= 0) return;
  game.score += bonus;
  const lp = getLocalPlayer();
  if (lp) addFloating(lp.x, lp.y - 140, `+${formatScore(bonus)} SURVIVOR'S BONUS`, '#ffd27a', 30);
}
function completeSoloSagaWin(victory, practice) {
  if (!victory || practice || net.mode !== 'solo') return;
  if (saveCleared) { applyFreshSaga(); return; }
  // Saga Complete ends the run: the cycle is conquered and the Viking unlocks.
  save.highestBoss = BOSS_COUNT;
  save.runActive = false;
  writeSave();
}
function recordBestScore(practice) {
  game.newBest = !practice && game.score > game.best;
  if (!game.newBest) return;
  game.best = game.score;
  if (net.mode !== 'guest' && !practice) {
    saveBest(game.best);
    save.bestScore = Math.max(save.bestScore || 0, game.best);
    writeSave();
  }
  refreshBestLabels();
}
function practiceEndCopy(victory) {
  const foe = endFoeName();
  const title = victory ? 'PRACTICE COMPLETE' : 'VALHALLA WAITS';
  const kicker = victory ? 'A WORTHY SPARRING PARTNER' : 'THE FJORD CLAIMS ANOTHER';
  const where = boss ? `to ${foe}` : `in the stage before ${foe}`;
  if (victory) {
    return { title, kicker, text: `You bested ${foe} in practice. No spoils were won, and your saga is unchanged.`, next: '' };
  }
  return { title, kicker, text: `You fell ${where} in practice. Your saga is unchanged. Try again.`, next: '' };
}
function soloVictoryText(party) {
  const total = BOSSES.length;
  const carried = save.upgrades.length;
  if (party) return `All ${total} cursed lords lie broken in the mud. The skalds will sing of this warband until the world burns. ${carried} boons are carried into the next cycle.`;
  return `All ${total} cursed lords lie broken in the mud. The skalds will sing of your name until the world burns. ${carried} boons are carried into the next cycle.`;
}
function victoryEndCopy(party) {
  const total = BOSSES.length;
  const title = 'SAGA COMPLETE';
  const kicker = `ALL ${total} LORDS BROKEN · CYCLE ${save.cycle} CONQUERED`;
  if (net.mode === 'host') {
    // Co-op starts every new raid fresh at Cycle 1 with no boons carried.
    const coopCopy = Core.coopVictoryCopy(BOSSES.length);
    return { title, kicker, text: coopCopy.text, next: coopCopy.next };
  }
  return { title, kicker, text: soloVictoryText(party), next: cycleUpText(save.cycle) };
}
function defeatEndCopy(party) {
  const total = BOSSES.length;
  const foe = endFoeName();
  const where = boss ? `to ${foe}` : `in the stage before ${foe}`;
  const tail = `(Boss ${game.roundIndex + 1} of ${total}). The run is over: progress is reset to Cycle 1 and all boons are cleared. Your name and class stay.`;
  const text = party ? `The warband fell ${where} ${tail}` : `You fell ${where} ${tail}`;
  return { title: 'VALHALLA WAITS', kicker: 'THE RUN IS OVER', text, next: 'CYCLE 1 · NO BOONS CARRIED · YOUR NAME AND CLASS STAY' };
}
function endScreenCopy(victory, practice) {
  const party = players.length > 1;
  if (practice) return practiceEndCopy(victory);
  if (victory) return victoryEndCopy(party);
  return defeatEndCopy(party);
}
function buildEndInfo(victory, practice, copy) {
  return {
    victory, practice, cycle: save.cycle, roundIndex: game.roundIndex,
    title: copy.title, kicker: copy.kicker, text: copy.text, next: copy.next,
    score: game.score, best: game.best, newBest: game.newBest,
    kills: game.kills, maxCombo: game.maxCombo, runTime: game.runTime,
    boons: save.upgrades.length,
    board: leaderboardRows(game.damage),
    // Co-op runs list every party member with class and own damage on the board.
    party: (net.mode === 'host' && players.length > 1) ? cleanParty(partyFromRun(players, game.damage), CLASS_IDS) : [],
    runId: null
  };
}
function enterEndState(victory) {
  game.state = 'ended';
  if (typeof clearPendingPick === 'function' && net.mode === 'solo' && game.practice == null) clearPendingPick();
  // A death during the opening arena entrance must drop the queued saved wave
  // and the entrance overlay so the end screen and the next run start clean.
  game.pendingStageWave = 0;
  game.arenaIntroActive = false; game.arenaIntroT = 0;
  Sound.sfx(victory ? 'win' : 'death');
  game.stageActive = false; game.stageClearT = 0;
  resetInput();
  hud.classList.remove('show');
  hud.setAttribute('aria-hidden', 'true');
  touchUI.classList.add('hidden');
}
function recordEndRunForInfo(info, runCycle, practice) {
  // A guest's device does not write the board: the host's device records the raid.
  const run = (practice || net.mode === 'guest') ? null : recordEndRun(info, runCycle);
  if (run) info.runId = run.id;
  return run;
}
function finishEndScreen(info, victory, run) {
  // After the final boss, the leaderboard opens by itself with this run marked.
  if (victory && run) openLeaderboard(run.id, 'victory');
  else showEndScreen(info, net.mode === 'guest');
  if (net.mode === 'host') hostSendSnapshot();
}
function endGame(victory) {
  if (game.state === 'ended') return;
  releaseSoloRunLock();
  // Save the run cycle before a defeat resets the saga to cycle 1.
  const runCycle = game.cycle;
  setTouchVisible(false);
  const practice = game.practice != null;
  // A real defeat ends the run and resets the saga (practice leaves it unchanged).
  if (!victory && !practice && net.mode !== 'guest') resetSagaProgress();
  if (victory) applyVictorySurvivorBonus();
  completeSoloSagaWin(victory, practice);
  recordBestScore(practice);
  enterEndState(victory);
  const info = buildEndInfo(victory, practice, endScreenCopy(victory, practice));
  const run = recordEndRunForInfo(info, runCycle, practice);
  game.endInfo = info;
  // A lost co-op run clears every player's boons, health, stamina, score and
  // leftover picks on the host before the end snapshot goes out to all guests.
  if (!victory && net.mode === 'host') clearPartyRunState();
  finishEndScreen(info, victory, run);
}

/* ------------------------------------------------------------
   BOSS ATTACKS
   ------------------------------------------------------------ */
function startCast(b, act, dur, events, recover) {
  // Casts and recoveries still shorten with the cycle and the party's boons.
  // The boss loop enforces BOSS_ATTACK_MIN_GAP between attack starts.
  const cm = b.castMul || 1;
  b.sinceAttack = 0;
  b.state = 'cast'; b.act = act; b.castT = 0; b.castDur = dur * cm; b.recover = Math.max(.12, recover * (b.pace || 1)); b.timer = 0;
  b.events = events.map(e => ({ t: e.t * cm, fn: e.fn, done: false }));
  const tgt = nearestAlive(b.x, b.y) || players[0];
  if (tgt && Math.abs(tgt.x - b.x) > 8) b.faceX = tgt.x < b.x ? -1 : 1;
  b.fireAcc = 0;
}

function setBossFace(b) {
  if (b.state === 'dash' && b.chargeDir) { b.faceX = b.chargeDir.x < 0 ? -1 : 1; return; }
  if (b.state === 'cast' || b.state === 'recover') return;
  const tgt = nearestAlive(b.x, b.y);
  if (tgt && Math.abs(tgt.x - b.x) > 8) b.faceX = tgt.x < b.x ? -1 : 1;
}

const BOSS_ATTACKS = {
  skarn: { slam: skarnSlam, charge: skarnCharge, rocks: skarnRocks, quake: skarnQuake, tripleslam: skarnTripleslam },
  syldr: { fan: syldrFan, meteor: syldrMeteor, nova: syldrNova, barrage: syldrBarrage, ringstorm: syldrRingstorm },
  vargr: { pounce: vargrPounce, howl: vargrHowl, spikes: vargrSpikes, breath: vargrBreath, doublepounce: vargrDoublePounce },
  fafnir: { breath: fafnirBreath, sweep: fafnirSweep, eruption: fafnirEruption, flamewave: fafnirFlamewave, fangfire: fafnirFangfire },
  mordred: { cleave: mordredCleave, anchor: mordredAnchor, tidewave: mordredTidewave, graves: mordredGraves, anchorstorm: mordredAnchorstorm },
  ran: { trident: ranTrident, tidal: ranTidal, volley: ranVolley, tentacles: ranTentacles, maelstrom: ranMaelstrom },
  eirvig: { dive: eirvigDive, spears: eirvigSpears, sweep: eirvigSweep, gust: eirvigGust, rain: eirvigRain, divedouble: eirvigDoubleDive },
  ironblood: { cleave: ironCleave, rings: ironRings, rain: ironRain, charge: ironCharge, barrage: ironBarrage, judgment: ironJudgment },
  hrimgrim: { smite: hrimgrimSmite, gale: hrimgrimGale, sparks: hrimgrimSparks, stormline: hrimgrimStormline, anvil: hrimgrimAnvil, thunderdome: hrimgrimThunderdome },
  nidhogg: { rootburst: nidhoggRootburst, gnaw: nidhoggGnaw, darkbolts: nidhoggDarkbolts, sinkring: nidhoggSinkring, barrow: nidhoggBarrow, worldroot: nidhoggWorldroot }
};

function runBossAct(b, act) {
  const fn = BOSS_ATTACKS[b.key] && BOSS_ATTACKS[b.key][act];
  if (fn) fn(b);
  else BOSS_ATTACKS.skarn[act in BOSS_ATTACKS.skarn ? act : 'slam'](b);
}

function chooseBossAttack(b) {
  if (b.forceAct) {
    const forced = b.forceAct; b.forceAct = null;
    runBossAct(b, forced);
    return;
  }
  b.attackCount++;
  const seq = b.phase === 2 ? b.rage : b.patterns;
  const act = seq[(b.attackCount - 1) % seq.length];
  runBossAct(b, act);
}

/* ---- Skarn ---- */
function skarnSlam(b) {
  startCast(b, 'slam', 1.05, [
    {
      t: .12, fn: () => {
        const tgt = randomAlive();
        if (!tgt) return;
        const pt = clampPointToArena(tgt.x, tgt.y, 30);
        const tx = pt.x, ty = pt.y;
        b.slamTarget = { x: tx, y: ty };
        const tg = addTelegraph({
          shape: 'circle', x: tx, y: ty, r: 124, delay: .8, color: '#ff5a32', fx: 'explosion',
          onHit: () => {
            if (b.state === 'dying') return;
            for (const p of players) {
              if (!p.dead && inGroundCircle(p.x, p.y, tx, ty, tg.r)) hurtPlayer(p, bd(b, 24), tx, ty, 1.05);
            }
            spawnTelegraphBurst('explosion', tx, ty, tg.r, '#ff5a32');
            impactBurst(tx, ty, '#ff7a33', 16);
            game.shake = Math.max(game.shake, 15);
            if (b.phase === 2 && b.state !== 'dying') {
              addGroundHit(tx - 88, ty, 64, .4, bd(b, 14), '#ff8a3d', { fx: 'explosion' });
              addGroundHit(tx + 88, ty, 64, .4, bd(b, 14), '#ff8a3d', { fx: 'explosion' });
              addGroundHit(tx, ty - 54, 60, .48, bd(b, 14), '#ff8a3d', { fx: 'explosion' });
            }
          }
        });
      }
    },
    { t: .93, fn: () => { game.shake = Math.max(game.shake, 10); } }
  ], .85);
}

function skarnCharge(b) {
  startCast(b, 'charge', .8, [
    {
      t: .08, fn: () => {
        const tgt = randomAlive();
        if (!tgt) return;
        const ang = floorAim(b.x, b.y, tgt.x, tgt.y);
        const dir = { x: Math.cos(ang), y: Math.sin(ang) };
        b.chargeDir = dir;
        b.faceX = dir.x < 0 ? -1 : 1;
        b.dashHitR = 84 * FIGHTER_SCALE; b.dashDmg = 26; b.dashCol = '#8b7862';
        const len = 760 * FIGHTER_SCALE, width = 84 * FIGHTER_SCALE;
        b.dashLine = { x: b.x, y: b.y, dir: { x: dir.x, y: dir.y }, length: len, width };
        b.dashDist = 0;
        // The line stays lit until the dash finishes: (.8-.08) is the cast time
        // from this event to the dash event and both scale with castMul.
        const cm = b.castMul || 1;
        b.dashTg = addTelegraph({ shape: 'line', x: b.x, y: b.y, dir, length: len, width, delay: (.8 - .08) * cm + .8 + .08, color: '#ff5a32', fx: 'wind', onHit: () => {} });
      }
    },
    {
      t: .8, fn: () => {
        b.state = 'dash'; b.dashT = 0; b.dashDist = 0; b.dashDur = .8; b.dashSpeed = (b.phase === 2 ? 960 : 850) * Math.min(1.25, b.projMul || 1);
        b.chargeHitIds = {}; b.trailT = 0;
        smokePuff(b.x, b.y, '#7b6855', 7, 42);
      }
    }
  ], .95);
}

function emitSkarnDashTrail(b, dir) {
  if (b.trailT > 0) return;
  b.trailT = .035;
  spawnDust(b.x - dir.x * 24, b.y, 2);
  addParticle({
    x: b.x + rand(-22, 22), y: b.y - rand(0, 60), vx: -dir.x * rand(20, 90), vy: rand(-40, 0),
    life: rand(.25, .5), size: rand(16, 30), color: b.dashCol || '#8b7862', shape: 'smoke', alpha: .36, drag: 2
  });
}
function skarnDashHitsPlayer(b, p, ln) {
  if (p.dead || b.chargeHitIds[p.netId]) return false;
  if (!inGroundLine(p.x, p.y, ln.x, ln.y, ln.dir, ln.length, ln.width)) return false;
  if (p.dashT > 0) {
    b.chargeHitIds[p.netId] = true;
    addFloating(p.x, p.y - 118, 'DODGED', '#d9e6d2', 24);
    return true;
  }
  if (hurtPlayer(p, bd(b, b.dashDmg || 26), b.x, b.y, 1.15)) {
    b.chargeHitIds[p.netId] = true;
    return true;
  }
  return false;
}
function finishSkarnDash(b) {
  b.state = 'recover'; b.timer = b.recover; b.act = 'charge';
  b.chargeDir = null; b.chargeHitIds = {}; b.dashLine = null; b.dashDist = 0;
  if (b.dashTg) { b.dashTg.dead = true; b.dashTg = null; }
  game.shake = Math.max(game.shake, 12);
  spawnTelegraphBurst('explosion', b.x, b.y, 70, b.dashCol || '#d0a878');
  impactBurst(b.x, b.y, '#d0a878', 9);
  smokePuff(b.x, b.y - 10, '#7b6855', 5, 36);
}
function updateSkarnDash(b, dt) {
  b.dashT += dt; b.trailT -= dt;
  const dir = b.chargeDir;
  if (!dir) { b.state = 'recover'; b.timer = b.recover; b.act = 'charge'; return; }
  const step = b.dashSpeed * dt;
  // Travel along the same floor-plane line the marker is drawn on.
  b.x += dir.x * step;
  b.y += dir.y * GYS * step;
  b.dashDist = (b.dashDist || 0) + step;
  emitSkarnDashTrail(b, dir);
  // Damage only inside the exact line indicator drawn at the start of the charge.
  const ln = b.dashLine;
  if (ln) for (const p of players) skarnDashHitsPlayer(b, p, ln);
  const hitEdge = clampObjToArena(b, bossArenaMargin(b));
  const reachedEnd = ln && b.dashDist >= ln.length;
  if (hitEdge || reachedEnd || b.dashT >= b.dashDur) finishSkarnDash(b);
}

function skarnRocks(b) {
  startCast(b, 'rocks', 1.15, [
    {
      t: .12, fn: () => {
        const count = (b.phase === 2 ? 7 : 6) + (b.extra || 0);
        for (let i = 0; i < count; i++) {
          const tgt = randomAlive();
          if (!tgt) break;
          let x, y;
          if (i === 0) { x = tgt.x; y = tgt.y; }
          else {
            const a = rand(0, TAU), rr = 60 + rand(0, 150);
            x = tgt.x + Math.cos(a) * rr; y = tgt.y + Math.sin(a) * rr * .72;
          }
          addGroundHit(x, y, 60, .42 + i * .15 + rand(0, .06), bd(b, 16), '#ff8a3d', { rock: true, force: .9, fx: 'rock' });
        }
      }
    }
  ], .95);
}

/* ---- Syldr ---- */
function teleportReady(b) {
  // Teleport cooldown plus a hard minimum gap: applies in every phase, cycle and difficulty.
  return !((b.teleportCd || 0) > 0 || (b.sinceTeleport || 0) < BOSS_TELEPORT_MIN_GAP);
}
function teleportSpot(old, alive) {
  let best = null, bestScore = 1e9;
  for (let i = 0; i < 44; i++) {
    const a = rand(0, TAU), rr = Math.sqrt(Math.random());
    const x = ARENA.cx + Math.cos(a) * (ARENA.rx - 96) * rr;
    const y = ARENA.cy + Math.sin(a) * (ARENA.ry - 62) * rr;
    let dmin = 1e9;
    for (const p of alive) dmin = Math.min(dmin, Math.hypot(x - p.x, y - p.y));
    const dOld = Math.hypot(x - old.x, y - old.y);
    let sc = Math.abs(dmin - 285);
    if (dmin < 210) sc += 600;
    if (dOld < 90) sc += 220;
    if (sc < bestScore) { bestScore = sc; best = { x, y }; }
  }
  return best;
}
function recordTeleport(b) {
  if (!Array.isArray(b.teleportLog)) b.teleportLog = [];
  b.teleportLog.push(Math.round((game.time || 0) * 1000) / 1000);
  if (b.teleportLog.length > 32) b.teleportLog.shift();
}
function teleportBoss(b) {
  if (!b || b.state === 'dying') return false;
  if (!teleportReady(b)) return false;
  const old = { x: b.x, y: b.y };
  const alive = alivePlayers();
  if (!alive.length) return false;
  const best = teleportSpot(old, alive);
  spawnBurst('portal', old.x, old.y - 46, { scale: 1.9, color: SYL.color });
  smokePuff(old.x, old.y - 64, SYL.smoke, 8, 42);
  emberBurst(old.x, old.y - 74, SYL.color, 12, 260);
  b.x = best.x; b.y = best.y;
  clampObjToArena(b, bossArenaMargin(b));
  spawnBurst('portal', b.x, b.y - 46, { scale: 2.1, color: SYL.mid });
  smokePuff(b.x, b.y - 64, SYL.color, 5, 38);
  emberBurst(b.x, b.y - 74, SYL.hot, 14, 280);
  sparkBurst(b.x, b.y - 76, SYL.hot, 8, 240);
  fx('tele', { o: [old.x, old.y - 64], n: [b.x, b.y - 64], c: SYL.color, hc: SYL.hot, sm: SYL.smoke });
  b.teleportCd = BOSS_TELEPORT_INTERVAL;
  b.sinceTeleport = 0;
  b.lastTeleportAt = game.time;
  b.teleportCount = (b.teleportCount || 0) + 1;
  recordTeleport(b);
  return true;
}

function syldrFan(b) {
  startCast(b, 'fan', .9, [
    { t: .02, fn: () => teleportBoss(b) },
    {
      t: .74, fn: () => {
        const tgt = randomAlive();
        if (!tgt) return;
        const ox = b.x, oy = b.y;
        const base = floorAim(ox, oy, tgt.x, tgt.y);
        const n = (b.phase === 2 ? 7 : 5) + (b.extra || 0), spread = b.phase === 2 ? .88 : .68, speed = (b.phase === 2 ? 330 : 280) * (b.projMul || 1);
        for (let i = 0; i < n; i++) {
          const ang = base + lerp(-spread / 2, spread / 2, i / (n - 1));
          projectiles.push(makeEmber(ox, oy, ang, speed, bd(b, b.phase === 2 ? 17 : 15), SYL.color, SYL.dark, 'fireball'));
        }
        emberBurst(ox, oy, SYL.hot, 12, 280);
        game.shake = Math.max(game.shake, 5);
      }
    }
  ], .9);
}

function syldrMeteor(b) {
  startCast(b, 'meteor', 1.05, [
    { t: .02, fn: () => teleportBoss(b) },
    {
      t: .24, fn: () => {
        const count = (b.phase === 2 ? 8 : 5) + (b.extra || 0);
        for (let i = 0; i < count; i++) {
          const tgt = randomAlive();
          if (!tgt) break;
          let x, y;
          if (i === 0) { x = tgt.x; y = tgt.y; }
          else { x = tgt.x + rand(-190, 190); y = tgt.y + rand(-110, 110); }
          addGroundHit(x, y, 58, .6 + i * .14, bd(b, b.phase === 2 ? 18 : 16), SYL.color, { force: .9, fx: 'fireball' });
        }
      }
    }
  ], .95);
}

function syldrNova(b) {
  startCast(b, 'nova', 1.2, [
    { t: .02, fn: () => teleportBoss(b) },
    {
      t: .2, fn: () => {
        const nx = b.x, ny = b.y, strong = b.phase === 2;
        addTelegraph({
          shape: 'circle', x: nx, y: ny, r: 320, delay: .9, color: SYL.color, fx: 'explosion',
          onHit: () => {
            if (b.state === 'dying') return;
            spawnTelegraphBurst('explosion', nx, ny, 320, SYL.color);
            addBoundedRing(nx, ny, strong ? 500 : 440, 26, bd(b, strong ? 25 : 22), SYL.mid, 320);
            game.shake = Math.max(game.shake, 12);
            emberBurst(nx, ny - 40, SYL.hot, 18, 360);
          }
        });
        if (strong) {
          addTelegraph({
            shape: 'circle', x: nx, y: ny, r: 320, delay: 1.38, color: SYL.color, fx: 'explosion',
            onHit: () => {
              if (b.state === 'dying') return;
              spawnTelegraphBurst('explosion', nx, ny, 280, SYL.hot);
              addBoundedRing(nx, ny, 545, 22, bd(b, 20), SYL.hot, 320);
              game.shake = Math.max(game.shake, 10);
            }
          });
        }
      }
    },
    { t: 1.08, fn: () => { game.shake = Math.max(game.shake, 8); } }
  ], 1.0);
}

/* ---- Fáfnir ---- */
function coneHits(tg, p) {
  // Exact cone indicator, tested at the player's feet.
  return inGroundCone(p.x, p.y, tg.x, tg.y, tg.dir, tg.half, tg.length);
}

function fafnirBreathHit(b, tg, mouth, dir, half, len) {
  if (b.state === 'dying') return;
  for (const p of players) {
    if (!p.dead && coneHits(tg, p)) hurtPlayer(p, bd(b, 26), mouth.x, mouth.y, 1.0);
  }
  b.breathT = .56; b.breathDir = dir; b.breathHalf = half * FIGHTER_SCALE; b.breathLen = len * FIGHTER_SCALE; b.fireAcc = 0;
  emberBurst(mouth.x + Math.cos(dir) * 46, mouth.y + Math.sin(dir) * 34 * GYS, FAF.hot, 24, 560, .9, dir);
  smokePuff(mouth.x + Math.cos(dir) * 60, mouth.y + Math.sin(dir) * 40 * GYS, FAF.smoke, 6, 42);
  game.shake = Math.max(game.shake, 13);
}
function fafnirBreathStart(b) {
  const tgt = randomAlive();
  if (!tgt) return;
  // Cone starts at the feet and is aimed on the floor plane.
  const mouth = { x: b.x, y: b.y };
  const dir = floorAim(b.x, b.y, tgt.x, tgt.y);
  const half = b.phase === 2 ? .42 : .36, len = (b.phase === 2 ? 500 : 440) + (b.extra || 0) * 12;
  b.breathDir = dir; b.breathHalf = half * FIGHTER_SCALE; b.breathLen = len * FIGHTER_SCALE;
  const tg = {
    shape: 'cone', x: mouth.x, y: mouth.y, dir, half, length: len, delay: .95, color: FAF.color, fx: 'wind',
    onHit: () => fafnirBreathHit(b, tg, mouth, dir, half, len)
  };
  addTelegraph(tg);
}
function fafnirBreathEmbers(b) {
  if (b.phase !== 2 || b.state !== 'cast') return;
  const tgt = randomAlive();
  if (!tgt) return;
  const ox = b.x, oy = b.y;
  const base = floorAim(ox, oy, tgt.x, tgt.y);
  for (let i = -1; i <= 1; i++) {
    projectiles.push(makeEmber(ox + Math.cos(base) * 30, oy + Math.sin(base) * 30 * GYS, base + i * .2, 250 * (b.projMul || 1), bd(b, 14), FAF.color, FAF.dark, 'fireball'));
  }
  emberBurst(ox + Math.cos(base) * 30, oy + Math.sin(base) * 30 * GYS, FAF.hot, 9, 240);
}
function fafnirBreath(b) {
  startCast(b, 'breath', 1.7, [
    { t: .12, fn: () => fafnirBreathStart(b) },
    { t: 1.55, fn: () => fafnirBreathEmbers(b) }
  ], .95);
}

function fafnirSweep(b) {
  startCast(b, 'sweep', .95, [
    {
      t: .1, fn: () => {
        const sx = b.x, sy = b.y;
        const tg = addTelegraph({
          shape: 'circle', x: sx, y: sy, r: 186, delay: .72, color: FAF.color, fx: 'explosion',
          onHit: () => {
            if (b.state === 'dying') return;
            for (const p of players) {
              if (!p.dead && inGroundCircle(p.x, p.y, sx, sy, tg.r)) hurtPlayer(p, bd(b, 22), sx, sy, 1.12);
            }
            spawnTelegraphBurst('explosion', sx, sy, tg.r, FAF.color);
            impactBurst(sx, sy, FAF.hot, 18);
            for (let i = 0; i < 3; i++) {
              const a = rand(0, TAU);
              addParticle({
                x: sx + Math.cos(a) * 150, y: sy + Math.sin(a) * 150 * GYS, vx: Math.cos(a) * 260, vy: -rand(80, 200),
                life: .55, size: 10, color: '#43553f', shape: 'shard', grav: 620, drag: 1, rot: rand(0, TAU), vr: rand(-6, 6)
              });
            }
            game.shake = Math.max(game.shake, 17);
          }
        });
      }
    }
  ], .9);
}

function fafnirEruption(b) {
  startCast(b, 'eruption', 1.05, [
    {
      t: .1, fn: () => {
        const n = (b.phase === 2 ? 8 : 6) + (b.extra || 0);
        for (let i = 0; i < n; i++) {
          const tgt = randomAlive();
          if (!tgt) break;
          let x, y;
          if (i === 0) { x = tgt.x; y = tgt.y; }
          else {
            const a = rand(0, TAU), rr = i === 1 ? 46 : rand(72, 190);
            x = tgt.x + Math.cos(a) * rr; y = tgt.y + Math.sin(a) * rr * .72;
          }
          addGroundHit(x, y, 58, .56 + i * .13 + rand(0, .05), bd(b, b.phase === 2 ? 18 : 16), FAF.color, { rock: true, force: .95, fx: 'spike' });
        }
      }
    }
  ], 1.0);
}

// Shared helper: damage every player inside a cone telegraph shape at once.
function coneHitPlayers(tg, dmg, force) {
  for (const p of players) {
    if (p.dead) continue;
    if (inGroundCone(p.x, p.y, tg.x, tg.y, tg.dir, tg.half, tg.length)) hurtPlayer(p, dmg, tg.x, tg.y, force);
  }
}

/* ---- Skarn: extra patterns unlocked by cycle and enrage ---- */
function skarnQuake(b) {
  startCast(b, 'quake', 1.25, [
    { t: .16, fn: () => {
      const nx = b.x, ny = b.y;
      addTelegraph({
        shape: 'circle', x: nx, y: ny, r: 250, delay: .92, color: '#ff8a3d', fx: 'explosion',
        onHit: () => {
          if (b.state === 'dying') return;
          spawnTelegraphBurst('explosion', nx, ny, 250, '#ff8a3d');
          addBoundedRing(nx, ny, 520 * Math.min(1.2, b.projMul || 1), 26, bd(b, 22), '#ff8a3d', 250);
          if (b.phase === 2) addBoundedRing(nx, ny, 640, 20, bd(b, 18), '#ffb04d', 250);
          impactBurst(nx, ny, '#ff8a3d', 16);
          game.shake = Math.max(game.shake, 18);
        }
      });
    } }
  ], 1.0);
}

function skarnTripleslam(b) {
  startCast(b, 'tripleslam', 1.1, [
    { t: .1, fn: () => {
      const n = 3 + ((b.extra || 0) > 0 ? 1 : 0) + (b.phase === 2 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const tgt = randomAlive();
        if (!tgt) break;
        const x = tgt.x + rand(-30, 30), y = tgt.y + rand(-20, 20);
        addGroundHit(x, y, 94, .5 + i * .26, bd(b, 20), '#ff6a32', { force: 1.0, big: i === 0, fx: 'explosion' });
        if (i === 0) b.slamTarget = { x, y };
      }
    } }
  ], .95);
}

/* ---- Syldr: extra patterns ---- */
function syldrBarrage(b) {
  startCast(b, 'barrage', 1.3, [
    { t: .02, fn: () => teleportBoss(b) },
    ...[0, 1, 2].map(i => ({ t: .3 + i * .26, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ox = b.x, oy = b.y;
      const base = floorAim(ox, oy, tgt.x, tgt.y);
      const n = 3 + (b.phase === 2 ? 2 : 0);
      for (let k = 0; k < n; k++) {
        const ang = base + (k - (n - 1) / 2) * .22;
        projectiles.push(makeEmber(ox, oy, ang, 330 * (b.projMul || 1), bd(b, 14), SYL.color, SYL.dark, 'fireball'));
      }
      emberBurst(ox, oy, SYL.hot, 8, 240);
      game.shake = Math.max(game.shake, 5);
    } }))
  ], 1.0);
}

function syldrRingstorm(b) {
  startCast(b, 'ringstorm', 1.35, [
    { t: .02, fn: () => teleportBoss(b) },
    { t: .26, fn: () => {
      const nx = b.x, ny = b.y, n = b.phase === 2 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        addTelegraph({
          shape: 'circle', x: nx, y: ny, r: 320, delay: .8 + i * .42, color: SYL.color, fx: 'explosion',
          onHit: () => {
            if (b.state === 'dying') return;
            spawnTelegraphBurst('explosion', nx, ny, 260, i % 2 ? SYL.hot : SYL.color);
            addBoundedRing(nx, ny, 470, 24, bd(b, 20), i % 2 ? SYL.hot : SYL.mid, 320);
            game.shake = Math.max(game.shake, 10);
            emberBurst(nx, ny - 40, SYL.hot, 14, 320);
          }
        });
      }
    } }
  ], 1.0);
}

/* ---- Vargr the Winter-Fang (arena B) ---- */
function vargrPounce(b) {
  startCast(b, 'pounce', .72, [
    { t: .06, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ang = floorAim(b.x, b.y, tgt.x, tgt.y);
      const dir = { x: Math.cos(ang), y: Math.sin(ang) };
      b.chargeDir = dir; b.faceX = dir.x < 0 ? -1 : 1;
      b.dashSpeed = (b.phase === 2 ? 1120 : 1020) * Math.min(1.25, b.projMul || 1);
      const d = floorDist(b.x, b.y, tgt.x, tgt.y);
      const len = Math.min(760, d + 170) * FIGHTER_SCALE, width = 78 * FIGHTER_SCALE;
      b.dashDur = Math.min(.85, len / b.dashSpeed + .08);
      b.dashHitR = 72 * FIGHTER_SCALE; b.dashDmg = 22; b.dashCol = '#c8d8e8';
      b.dashLine = { x: b.x, y: b.y, dir: { x: dir.x, y: dir.y }, length: len, width };
      b.dashDist = 0;
      const cm = b.castMul || 1;
      b.dashTg = addTelegraph({ shape: 'line', x: b.x, y: b.y, dir, length: len, width, delay: (.72 - .06) * cm + b.dashDur + .08, color: '#7fd6ff', fx: 'wind', onHit: () => {} });
    } },
    { t: .72, fn: () => {
      b.state = 'dash'; b.dashT = 0; b.dashDist = 0; b.chargeHitIds = {}; b.trailT = 0;
      smokePuff(b.x, b.y, '#c8d8e8', 7, 40);
    } }
  ], .55);
}

function vargrDoublePounce(b) {
  vargrPounce(b);
  b.followUp = 'pounce';
}

function vargrHowl(b) {
  startCast(b, 'howl', 1.2, [
    { t: .2, fn: () => {
      game.shake = Math.max(game.shake, 8);
      addFloating(b.x, Math.max(204, b.y - 196), 'HOWL!', '#bfeaff', 30);
      addRing(b.x, b.y, 300, 10, 0, '#9fe6ff', 190);
      const count = 6 + (b.extra || 0) + (b.phase === 2 ? 2 : 0);
      for (let i = 0; i < count; i++) {
        const tgt = randomAlive();
        if (!tgt) break;
        let x, y;
        if (i < 2) { x = tgt.x + rand(-26, 26); y = tgt.y + rand(-16, 16); }
        else { const a = rand(0, TAU), rr = rand(70, 200); x = tgt.x + Math.cos(a) * rr; y = tgt.y + Math.sin(a) * rr * .72; }
        addGroundHit(x, y, 56, .5 + i * .12, bd(b, 15), '#8fd8ff', { rock: true, force: .9, fx: 'spike' });
      }
    } }
  ], .95);
}

function vargrSpikes(b) {
  startCast(b, 'spikes', 1.05, [
    { t: .08, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ang = floorAim(b.x, b.y, tgt.x, tgt.y);
      const ux = Math.cos(ang), uy = Math.sin(ang);
      const d = floorDist(b.x, b.y, tgt.x, tgt.y);
      const n = Math.max(4, Math.round(d / 76)) + 2;
      for (let i = 0; i < n; i++) {
        const dd = 70 + i * 74;
        addGroundHit(b.x + ux * dd, b.y + uy * dd * GYS, 48, .46 + i * .07, bd(b, 16), '#9fe6ff', { rock: true, force: .85, fx: 'spike' });
      }
    } }
  ], .9);
}

function vargrBreath(b) {
  startCast(b, 'breath', 1.6, [
    { t: .12, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      // Cone starts at the feet and is aimed on the floor plane.
      const mouth = { x: b.x, y: b.y };
      const dir = floorAim(b.x, b.y, tgt.x, tgt.y);
      const half = b.phase === 2 ? .4 : .33, len = (b.phase === 2 ? 470 : 410) + (b.extra || 0) * 14;
      b.breathDir = dir; b.breathHalf = half * FIGHTER_SCALE; b.breathLen = len * FIGHTER_SCALE;
      const tg = {
        shape: 'cone', x: mouth.x, y: mouth.y, dir, half, length: len, delay: .9, color: '#9fe6ff', fx: 'wind',
        onHit: () => {
          if (b.state === 'dying') return;
          for (const p of players) {
            if (!p.dead && coneHits(tg, p)) hurtPlayer(p, bd(b, 22), mouth.x, mouth.y, 1.0);
          }
          b.breathT = .6; b.breathDir = dir; b.breathHalf = half * FIGHTER_SCALE; b.breathLen = len * FIGHTER_SCALE; b.fireAcc = 0;
          emberBurst(mouth.x + Math.cos(dir) * 60, mouth.y + Math.sin(dir) * 44 * GYS, '#bfeaff', 26, 520, .9, dir);
          smokePuff(mouth.x + Math.cos(dir) * 72, mouth.y + Math.sin(dir) * 48 * GYS, '#9fe6ff', 6, 40);
          game.shake = Math.max(game.shake, 12);
        }
      };
      addTelegraph(tg);
    } }
  ], .95);
}

/* ---- Fáfnir: extra patterns ---- */
function fafnirFlamewave(b) {
  startCast(b, 'flamewave', 1.2, [
    { t: .14, fn: () => {
      const nx = b.x, ny = b.y;
      addTelegraph({
        shape: 'circle', x: nx, y: ny, r: 200, delay: .85, color: FAF.color, fx: 'explosion',
        onHit: () => {
          if (b.state === 'dying') return;
          spawnTelegraphBurst('explosion', nx, ny, 200, FAF.color);
          addBoundedRing(nx, ny, 500, 28, bd(b, 22), FAF.color, 200);
          addBoundedRing(nx, ny, 600, 22, bd(b, 16), FAF.deep, 200);
          emberBurst(nx, ny - 40, FAF.hot, 20, 360);
          game.shake = Math.max(game.shake, 13);
        }
      });
    } }
  ], 1.0);
}

function fafnirFangfire(b) {
  startCast(b, 'fangfire', 1.05, [
    { t: .18, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ox = b.x, oy = b.y;
      const base = floorAim(ox, oy, tgt.x, tgt.y);
      const n = 5 + (b.extra || 0) + (b.phase === 2 ? 2 : 0), spread = 1.0;
      for (let i = 0; i < n; i++) {
        const ang = base + lerp(-spread / 2, spread / 2, i / (n - 1)) + rand(-.04, .04);
        projectiles.push(makeEmber(ox, oy, ang, 300 * (b.projMul || 1), bd(b, 15), FAF.color, FAF.dark, 'fireball'));
      }
      emberBurst(ox, oy, FAF.hot, 12, 280);
      game.shake = Math.max(game.shake, 6);
    } }
  ], .95);
}

/* ---- Mordred the Drowned King (arena C) ---- */
function mordredCleave(b) {
  startCast(b, 'cleave', 1.05, [
    { t: .1, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const dir = floorAim(b.x, b.y, tgt.x, tgt.y);
      b.faceX = Math.cos(dir) < 0 ? -1 : 1;
      const half = 1.15, len = 250;
      const tg = {
        shape: 'cone', x: b.x, y: b.y, dir, half, length: len, delay: .82, color: '#5fe0c8', fx: 'wind',
        onHit: () => {
          if (b.state === 'dying') return;
          coneHitPlayers(tg, bd(b, 28), 1.15);
          spawnBurst('wind', tg.x + Math.cos(dir) * 132, tg.y + Math.sin(dir) * 96 * GYS - 10, { scale: 3.6, rot: Core.floorToScreenAngle(dir), color: '#5fe0c8' });
          impactBurst(tg.x + Math.cos(dir) * 150, tg.y + Math.sin(dir) * 100 * GYS, '#5fe0c8', 16);
          game.shake = Math.max(game.shake, 16);
        }
      };
      addTelegraph(tg);
    } }
  ], .9);
}

function mordredAnchor(b) {
  startCast(b, 'anchor', .95, [
    { t: .14, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ox = b.x, oy = b.y;
      const base = floorAim(ox, oy, tgt.x, tgt.y);
      const n = 4 + (b.extra || 0) + (b.phase === 2 ? 2 : 0), spread = .9;
      for (let i = 0; i < n; i++) {
        const ang = base + lerp(-spread / 2, spread / 2, i / (n - 1));
        projectiles.push(makeEmber(ox, oy, ang, 300 * (b.projMul || 1), bd(b, 16), '#5fe0c8', '#14524e', 'water'));
      }
      emberBurst(ox, oy, '#7ff0dc', 10, 260);
      game.shake = Math.max(game.shake, 5);
    } }
  ], .9);
}

function mordredTidewave(b) {
  startCast(b, 'tidewave', 1.2, [
    { t: .14, fn: () => {
      const nx = b.x, ny = b.y;
      addTelegraph({
        shape: 'circle', x: nx, y: ny, r: 190, delay: .86, color: '#5fe0c8', fx: 'geyser',
        onHit: () => {
          if (b.state === 'dying') return;
          spawnTelegraphBurst('geyser', nx, ny, 190, '#5fe0c8');
          addBoundedRing(nx, ny, 470, 26, bd(b, 22), '#5fe0c8', 190);
          if (b.phase === 2) {
            addTelegraph({
              shape: 'circle', x: nx, y: ny, r: 190, delay: .42, color: '#5fe0c8', fx: 'geyser',
              onHit: () => { if (b.state !== 'dying') { spawnTelegraphBurst('geyser', nx, ny, 190, '#a8fff0'); addBoundedRing(nx, ny, 560, 22, bd(b, 18), '#a8fff0', 190); } }
            });
          }
          emberBurst(nx, ny - 30, '#7ff0dc', 18, 360);
          game.shake = Math.max(game.shake, 12);
        }
      });
    } }
  ], .95);
}

function mordredGraves(b) {
  startCast(b, 'graves', 1.15, [
    { t: .12, fn: () => {
      const count = 7 + (b.extra || 0) + (b.phase === 2 ? 2 : 0);
      for (let i = 0; i < count; i++) {
        const tgt = randomAlive();
        if (!tgt) break;
        let x, y;
        if (i < 2) { x = tgt.x + rand(-22, 22); y = tgt.y + rand(-14, 14); }
        else { const a = rand(0, TAU), rr = rand(60, 190); x = tgt.x + Math.cos(a) * rr; y = tgt.y + Math.sin(a) * rr * .72; }
        addGroundHit(x, y, 60, .5 + i * .12, bd(b, 16), '#5fe0c8', { force: .9, fx: 'spike' });
      }
    } }
  ], .95);
}

function mordredAnchorstorm(b) {
  startCast(b, 'anchorstorm', 1.05, [
    { t: .2, fn: () => {
      const ox = b.x, oy = b.y;
      const n = 10 + (b.extra || 0) * 2 + (b.phase === 2 ? 4 : 0), off = rand(0, TAU);
      for (let i = 0; i < n; i++) {
        const ang = off + i / n * TAU;
        projectiles.push(makeEmber(ox, oy, ang, 260 * (b.projMul || 1), bd(b, 15), '#5fe0c8', '#14524e', 'water'));
      }
      emberBurst(ox, oy, '#7ff0dc', 14, 300);
      game.shake = Math.max(game.shake, 7);
    } }
  ], .95);
}

/* ---- Rán the Tide-Weaver (arena C) ---- */
function ranTrident(b) {
  startCast(b, 'trident', .95, [
    { t: .08, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      // Trident line starts at the feet, on the floor plane.
      const x1 = b.x, y1 = b.y;
      const dir = floorAim(x1, y1, tgt.x, tgt.y);
      b.faceX = Math.cos(dir) < 0 ? -1 : 1;
      const len = 420 * FIGHTER_SCALE, width = 64 * FIGHTER_SCALE, ux = Math.cos(dir), uy = Math.sin(dir);
      const tg = {
        shape: 'line', x: x1, y: y1, dir: { x: ux, y: uy }, length: len, width, delay: .76, color: '#7fe8ff', fx: 'wind',
        onHit: () => {
          if (b.state === 'dying') return;
          for (const p of players) {
            if (p.dead) continue;
            if (inGroundLine(p.x, p.y, x1, y1, { x: ux, y: uy }, len, width)) hurtPlayer(p, bd(b, 26), x1, y1, 1.15);
          }
          spawnBurst('wind', x1 + ux * len * .82, y1 + uy * len * .82 * GYS - 10, { scale: 3.2, rot: Core.floorToScreenAngle(dir), color: '#7fe8ff' });
          impactBurst(x1 + ux * len * .8, y1 + uy * len * .6 * GYS, '#7fe8ff', 14);
          game.shake = Math.max(game.shake, 12);
        }
      };
      addTelegraph(tg);
    } }
  ], .9);
}

function ranTidal(b) {
  startCast(b, 'tidal', 1.2, [
    { t: .12, fn: () => {
      const nx = b.x, ny = b.y;
      const waves = b.phase === 2 ? 3 : 2;
      for (let i = 0; i < waves; i++) {
        addTelegraph({
          shape: 'circle', x: nx, y: ny, r: 170, delay: .8 + i * .36, color: '#4fd0ff', fx: 'geyser',
          onHit: () => {
            if (b.state === 'dying') return;
            spawnTelegraphBurst('geyser', nx, ny, 170 + i * 12, i % 2 ? '#a8ecff' : '#4fd0ff');
            addBoundedRing(nx, ny, 450 + i * 40, 24, bd(b, 20), i % 2 ? '#a8ecff' : '#4fd0ff', 170);
            game.shake = Math.max(game.shake, 9);
            emberBurst(nx, ny - 30, '#7fe8ff', 12, 300);
          }
        });
      }
    } }
  ], 1.0);
}

function ranVolley(b) {
  startCast(b, 'volley', 1.0, [
    { t: .2, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ox = b.x, oy = b.y;
      const base = floorAim(ox, oy, tgt.x, tgt.y);
      const n = 5 + (b.extra || 0) + (b.phase === 2 ? 2 : 0), spread = .8;
      for (let i = 0; i < n; i++) {
        const ang = base + lerp(-spread / 2, spread / 2, i / (n - 1));
        projectiles.push(makeEmber(ox, oy, ang, 320 * (b.projMul || 1), bd(b, 15), '#4fd0ff', '#124a70', 'water'));
      }
      emberBurst(ox, oy, '#9fe8ff', 12, 280);
    } }
  ], .9);
}

function ranTentacles(b) {
  startCast(b, 'tentacles', 1.15, [
    { t: .12, fn: () => {
      const count = 6 + (b.extra || 0) + (b.phase === 2 ? 2 : 0);
      for (let i = 0; i < count; i++) {
        const tgt = randomAlive();
        if (!tgt) break;
        let x, y;
        if (i < 3) { x = tgt.x + (i === 0 ? 0 : rand(-70, 70)); y = tgt.y + (i === 0 ? 0 : rand(-40, 40)); }
        else { const a = rand(0, TAU), rr = rand(80, 210); x = tgt.x + Math.cos(a) * rr; y = tgt.y + Math.sin(a) * rr * .72; }
        addGroundHit(x, y, 62, .5 + i * .1, bd(b, 16), '#4fd0ff', { force: .95, fx: 'geyser' });
      }
    } }
  ], .95);
}

function ranMaelstrom(b) {
  startCast(b, 'maelstrom', 1.6, [
    { t: .12, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const pt = clampPointToArena(tgt.x, tgt.y, 90);
      const mx = pt.x, my = pt.y, r = 190;
      addFloating(mx, Math.max(210, my - 110), 'MAELSTROM', '#9fe8ff', 30, 800, 1.0);
      const tg = addTelegraph({
        shape: 'circle', x: mx, y: my, r, delay: 1.45, color: '#4fd0ff', fx: 'tornado',
        pull: { x: mx, y: my, r: (r + 120) * FIGHTER_SCALE, force: 240 },
        onHit: () => {
          if (b.state === 'dying') return;
          for (const p of players) {
            if (!p.dead && inGroundCircle(p.x, p.y, mx, my, tg.r)) hurtPlayer(p, bd(b, 30), mx, my, 1.2);
          }
          spawnBurst('tornado', mx, my, { scale: 2.8, color: '#4fd0ff', dur: .9 });
          addRing(mx, my, 420, 24, 0, '#7fe8ff', 240);
          emberBurst(mx, my - 10, '#9fe8ff', 26, 420);
          smokePuff(mx, my - 10, '#3f8fb0', 6, 44);
          game.shake = Math.max(game.shake, 16);
        }
      });
    } }
  ], 1.0);
}

/* ---- Eirvíg the Crimson Valkyrie (arena D) ---- */
function eirvigDive(b) {
  startCast(b, 'dive', .8, [
    { t: .08, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ang = floorAim(b.x, b.y, tgt.x, tgt.y);
      const dir = { x: Math.cos(ang), y: Math.sin(ang) };
      b.chargeDir = dir; b.faceX = dir.x < 0 ? -1 : 1;
      b.dashSpeed = (b.phase === 2 ? 1120 : 1040) * Math.min(1.25, b.projMul || 1);
      const len = 780 * FIGHTER_SCALE, width = 76 * FIGHTER_SCALE;
      b.dashDur = .8; b.dashHitR = 74 * FIGHTER_SCALE; b.dashDmg = 24; b.dashCol = '#c88a7a';
      b.dashLine = { x: b.x, y: b.y, dir: { x: dir.x, y: dir.y }, length: len, width };
      b.dashDist = 0;
      const cm = b.castMul || 1;
      b.dashTg = addTelegraph({ shape: 'line', x: b.x, y: b.y, dir, length: len, width, delay: (.8 - .08) * cm + .8 + .08, color: '#ff6a4a', fx: 'wind', onHit: () => {} });
    } },
    { t: .8, fn: () => {
      b.state = 'dash'; b.dashT = 0; b.dashDist = 0; b.chargeHitIds = {}; b.trailT = 0;
      smokePuff(b.x, b.y, '#c88a7a', 7, 40);
    } }
  ], .8);
}

function eirvigDoubleDive(b) {
  eirvigDive(b);
  b.followUp = 'dive';
}

function eirvigSpears(b) {
  startCast(b, 'spears', .95, [
    { t: .16, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ox = b.x, oy = b.y;
      const base = floorAim(ox, oy, tgt.x, tgt.y);
      const n = 5 + (b.extra || 0) + (b.phase === 2 ? 2 : 0), spread = .7;
      for (let i = 0; i < n; i++) {
        const ang = base + lerp(-spread / 2, spread / 2, i / (n - 1));
        projectiles.push(makeEmber(ox, oy, ang, 350 * (b.projMul || 1), bd(b, 16), '#ff6a4a', '#701a12', 'spear'));
      }
      emberBurst(ox, oy, '#ffb04d', 10, 280);
    } }
  ], .9);
}

function eirvigSweep(b) {
  startCast(b, 'sweep', 1.0, [
    { t: .1, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const dir = floorAim(b.x, b.y, tgt.x, tgt.y);
      b.faceX = Math.cos(dir) < 0 ? -1 : 1;
      const half = 1.2, len = 250;
      const tg = {
        shape: 'cone', x: b.x, y: b.y, dir, half, length: len, delay: .78, color: '#ff6a4a', fx: 'wind',
        onHit: () => {
          if (b.state === 'dying') return;
          coneHitPlayers(tg, bd(b, 26), 1.12);
          spawnBurst('wind', tg.x + Math.cos(dir) * 132, tg.y + Math.sin(dir) * 96 * GYS - 10, { scale: 3.6, rot: Core.floorToScreenAngle(dir), color: '#ff6a4a' });
          impactBurst(tg.x + Math.cos(dir) * 150, tg.y + Math.sin(dir) * 100 * GYS, '#ff8a5a', 14);
          game.shake = Math.max(game.shake, 14);
        }
      };
      addTelegraph(tg);
    } }
  ], .85);
}

function eirvigGust(b) {
  startCast(b, 'gust', 1.2, [
    { t: .14, fn: () => {
      const nx = b.x, ny = b.y;
      addTelegraph({
        shape: 'circle', x: nx, y: ny, r: 200, delay: .84, color: '#ffb04d', fx: 'explosion',
        onHit: () => {
          if (b.state === 'dying') return;
          spawnTelegraphBurst('explosion', nx, ny, 200, '#ffb04d');
          addBoundedRing(nx, ny, 520, 26, bd(b, 20), '#ffb04d', 200);
          const n = 8 + (b.extra || 0) * 2;
          for (let i = 0; i < n; i++) {
            const ang = i / n * TAU + .2;
            projectiles.push(makeEmber(nx, ny, ang, 280 * (b.projMul || 1), bd(b, 14), '#ff6a4a', '#701a12', 'spear'));
          }
          game.shake = Math.max(game.shake, 13);
        }
      });
    } }
  ], 1.0);
}

function eirvigRain(b) {
  startCast(b, 'rain', 1.2, [
    { t: .12, fn: () => {
      const count = 8 + (b.extra || 0) + (b.phase === 2 ? 2 : 0);
      for (let i = 0; i < count; i++) {
        const tgt = randomAlive();
        if (!tgt) break;
        let x, y;
        if (i < 2) { x = tgt.x + rand(-24, 24); y = tgt.y + rand(-14, 14); }
        else { const a = rand(0, TAU), rr = rand(60, 210); x = tgt.x + Math.cos(a) * rr; y = tgt.y + Math.sin(a) * rr * .72; }
        addGroundHit(x, y, 54, .46 + i * .1, bd(b, 15), '#ff6a4a', { force: .9, fx: 'spear' });
      }
    } }
  ], .9);
}

/* ---- The Ironblood (arena D, final boss) ---- */
function ironCleave(b) {
  startCast(b, 'cleave', 1.1, [
    { t: .12, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const dir = floorAim(b.x, b.y, tgt.x, tgt.y);
      b.faceX = Math.cos(dir) < 0 ? -1 : 1;
      const half = 1.05, len = 300;
      const tg = {
        shape: 'cone', x: b.x, y: b.y, dir, half, length: len, delay: .85, color: '#ff5a2e', fx: 'wind',
        onHit: () => {
          if (b.state === 'dying') return;
          coneHitPlayers(tg, bd(b, 30), 1.2);
          spawnBurst('wind', tg.x + Math.cos(dir) * 158, tg.y + Math.sin(dir) * 102 * GYS - 10, { scale: 4.0, rot: Core.floorToScreenAngle(dir), color: '#ff5a2e' });
          impactBurst(tg.x + Math.cos(dir) * 180, tg.y + Math.sin(dir) * 110 * GYS, '#ff7a33', 18);
          emberBurst(tg.x + Math.cos(dir) * 160, tg.y + Math.sin(dir) * 100 * GYS, '#ffb04d', 14, 360);
          game.shake = Math.max(game.shake, 18);
        }
      };
      addTelegraph(tg);
    } }
  ], .9);
}

function ironRings(b) {
  startCast(b, 'rings', 1.35, [
    { t: .14, fn: () => {
      const nx = b.x, ny = b.y;
      const waves = 2 + (b.phase === 2 ? 1 : 0);
      for (let i = 0; i < waves; i++) {
        addTelegraph({
          shape: 'circle', x: nx, y: ny, r: 210, delay: .85 + i * .42, color: '#ff5a2e', fx: 'explosion',
          onHit: () => {
            if (b.state === 'dying') return;
            spawnTelegraphBurst('explosion', nx, ny, 210, i % 2 ? '#ffb04d' : '#ff5a2e');
            addBoundedRing(nx, ny, 470 + i * 30, 26, bd(b, 22), i % 2 ? '#ffb04d' : '#ff5a2e', 210);
            game.shake = Math.max(game.shake, 11);
            emberBurst(nx, ny - 40, '#ff8a3d', 14, 320);
          }
        });
      }
    } }
  ], 1.0);
}

function ironRain(b) {
  startCast(b, 'rain', 1.25, [
    { t: .12, fn: () => {
      const count = 9 + (b.extra || 0) + (b.phase === 2 ? 3 : 0);
      for (let i = 0; i < count; i++) {
        const tgt = randomAlive();
        if (!tgt) break;
        let x, y;
        if (i < 2) { x = tgt.x + rand(-26, 26); y = tgt.y + rand(-16, 16); }
        else { const a = rand(0, TAU), rr = rand(70, 220); x = tgt.x + Math.cos(a) * rr; y = tgt.y + Math.sin(a) * rr * .72; }
        addGroundHit(x, y, 60, .5 + i * .1, bd(b, 17), '#ff7a33', { force: .95, rock: true, fx: 'rock' });
      }
    } }
  ], 1.0);
}

function ironCharge(b) {
  startCast(b, 'charge', .85, [
    { t: .08, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ang = floorAim(b.x, b.y, tgt.x, tgt.y);
      const dir = { x: Math.cos(ang), y: Math.sin(ang) };
      b.chargeDir = dir; b.faceX = dir.x < 0 ? -1 : 1;
      b.dashSpeed = (b.phase === 2 ? 1060 : 980) * Math.min(1.25, b.projMul || 1);
      const len = 800 * FIGHTER_SCALE, width = 100 * FIGHTER_SCALE;
      b.dashDur = .82; b.dashHitR = 92 * FIGHTER_SCALE; b.dashDmg = 30; b.dashCol = '#b08a7a';
      b.dashLine = { x: b.x, y: b.y, dir: { x: dir.x, y: dir.y }, length: len, width };
      b.dashDist = 0;
      const cm = b.castMul || 1;
      b.dashTg = addTelegraph({ shape: 'line', x: b.x, y: b.y, dir, length: len, width, delay: (.85 - .08) * cm + .82 + .08, color: '#ff5a2e', fx: 'wind', onHit: () => {} });
    } },
    { t: .85, fn: () => {
      b.state = 'dash'; b.dashT = 0; b.dashDist = 0; b.chargeHitIds = {}; b.trailT = 0;
      smokePuff(b.x, b.y, '#8a6a5a', 8, 44);
    } }
  ], .85);
}

function ironBarrage(b) {
  startCast(b, 'barrage', 1.1, [
    { t: .2, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const ox = b.x, oy = b.y;
      const base = floorAim(ox, oy, tgt.x, tgt.y);
      const n = 7 + (b.extra || 0) + (b.phase === 2 ? 2 : 0), spread = 1.0;
      for (let i = 0; i < n; i++) {
        const ang = base + lerp(-spread / 2, spread / 2, i / (n - 1));
        projectiles.push(makeEmber(ox, oy, ang, 330 * (b.projMul || 1), bd(b, 16), '#ff5a2e', '#701a12', 'fireball'));
      }
      emberBurst(ox, oy, '#ffb04d', 14, 300);
      game.shake = Math.max(game.shake, 7);
    } }
  ], .95);
}

function ironJudgment(b) {
  startCast(b, 'judgment', 1.6, [
    { t: .14, fn: () => {
      const tgt = randomAlive();
      if (!tgt) return;
      const pt = clampPointToArena(tgt.x, tgt.y, 80);
      addFloating(pt.x, Math.max(210, pt.y - 120), 'JUDGMENT', '#ff8a45', 32, 800, .95);
      addGroundHit(pt.x, pt.y, 175, 1.25, bd(b, 34), '#ff5a2e', { force: 1.25, big: true, rock: true, fx: 'judge' });
      const n = 4 + (b.extra || 0);
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + .4;
        addGroundHit(pt.x + Math.cos(a) * 210, pt.y + Math.sin(a) * 210 * .72, 70, 1.4 + i * .06, bd(b, 18), '#ff8a3d', { force: 1.0, fx: 'explosion' });
      }
    } }
  ], 1.15);
}

/* ---- Hrímgrim the Storm-Smith (arena E, boss 9) ----
   Storm-gold markers and lightning effects. Every attack is aimed and tested
   on the floor plane: ground strikes, a gale cone, spark fan, storm line, anvil
   ring and a rage-only thunderdome. */
function hrimgrimSmite(b) {
  startCast(b, 'smite', 1.45, [
    {
      t: .12, fn: () => {
        const count = 4 + (b.extra || 0) + (b.phase === 2 ? 2 : 0);
        for (let i = 0; i < count; i++) {
          const tgt = randomAlive();
          if (!tgt) break;
          let x = tgt.x + rand(-18, 18), y = tgt.y + rand(-12, 12);
          if (i >= 2) { const a = rand(0, TAU), rr = rand(76, 210); x = tgt.x + Math.cos(a) * rr; y = tgt.y + Math.sin(a) * rr * GYS; }
          addGroundHit(x, y, 64, .66 + i * .1 + rand(0, .05), bd(b, b.phase === 2 ? 19 : 16), '#ffe07a', { force: 1.0, fx: 'lightning' });
        }
        addFloating(b.x, Math.max(200, b.y - 190), 'SMITE!', '#fff6d0', 28, 700, .8);
      }
    },
    { t: 1.25, fn: () => { game.shake = Math.max(game.shake, 9); } }
  ], .95);
}

function hrimgrimGale(b) {
  startCast(b, 'gale', 1.25, [
    {
      t: .12, fn: () => {
        const tgt = randomAlive();
        if (!tgt) return;
        const dir = floorAim(b.x, b.y, tgt.x, tgt.y);
        b.faceX = Math.cos(dir) < 0 ? -1 : 1;
        const half = b.phase === 2 ? .44 : .38, len = (b.phase === 2 ? 520 : 470) + (b.extra || 0) * 14;
        const tg = {
          shape: 'cone', x: b.x, y: b.y, dir, half, length: len, delay: .8, color: '#f2c94c', fx: 'wind',
          onHit: () => {
            if (b.state === 'dying') return;
            coneHitPlayers(tg, bd(b, 22), .9);
            const ex = b.x + Math.cos(dir) * len * .72, ey = b.y + Math.sin(dir) * len * .72 * GYS;
            spawnBurst('wind', ex, ey - 10, { scale: 3.8, rot: Core.floorToScreenAngle(dir), color: '#ffe07a' });
            spawnBurst('lightning', b.x + Math.cos(dir) * len * .44, b.y + Math.sin(dir) * len * .44 * GYS - 8, { scale: 1.05, color: '#ffe07a' });
            emberBurst(ex, ey, '#fff6d0', 12, 300, .9, Core.floorToScreenAngle(dir));
            if (b.phase === 2) addGroundHit(b.x + Math.cos(dir) * len * .72, b.y + Math.sin(dir) * len * .72 * GYS, 72, .36, bd(b, 16), '#ffe07a', { fx: 'lightning', force: .95 });
            game.shake = Math.max(game.shake, 12);
          }
        };
        addTelegraph(tg);
      }
    }
  ], .9);
}

function hrimgrimSparks(b) {
  startCast(b, 'sparks', 1.15, [
    {
      t: .18, fn: () => {
        const tgt = randomAlive();
        if (!tgt) return;
        const ox = b.x, oy = b.y, base = floorAim(ox, oy, tgt.x, tgt.y);
        const n = 5 + (b.extra || 0) + (b.phase === 2 ? 3 : 0), spread = b.phase === 2 ? 1.12 : .95;
        const speed = (b.phase === 2 ? 340 : 300) * (b.projMul || 1);
        for (let i = 0; i < n; i++) {
          const ang = base + lerp(-spread / 2, spread / 2, i / (n - 1));
          projectiles.push(makeEmber(ox, oy, ang, speed, bd(b, 14), '#f2c94c', '#b8861e', 'fireball'));
        }
        emberBurst(ox, oy, '#fff6d0', 12, 280);
        game.shake = Math.max(game.shake, 6);
      }
    }
  ], .9);
}

function hrimgrimStormlineHit(b, ux, uy, len, width) {
  if (b.state === 'dying') return;
  for (const p of players) {
    if (p.dead) continue;
    if (inGroundLine(p.x, p.y, b.x, b.y, { x: ux, y: uy }, len, width)) hurtPlayer(p, bd(b, 26), b.x + ux * len * .5, b.y + uy * len * .5 * GYS, 1.1);
  }
  for (let k = 0; k < 3; k++) {
    const d = len * (.34 + k * .25);
    spawnBurst('lightning', b.x + ux * d, b.y + uy * d * GYS - 10, { scale: 1.15, color: k === 1 ? '#fff6d0' : '#ffe07a' });
  }
  impactBurst(b.x + ux * len * .8, b.y + uy * len * .8 * GYS, '#ffe07a', 14);
  game.shake = Math.max(game.shake, 14);
}
function hrimgrimStormlineStart(b) {
  const tgt = randomAlive();
  if (!tgt) return;
  const ang = floorAim(b.x, b.y, tgt.x, tgt.y);
  b.faceX = Math.cos(ang) < 0 ? -1 : 1;
  const len = (620 + (b.extra || 0) * 20) * FIGHTER_SCALE, width = 86 * FIGHTER_SCALE, ux = Math.cos(ang), uy = Math.sin(ang);
  const tg = {
    shape: 'line', x: b.x, y: b.y, dir: { x: ux, y: uy }, length: len, width, delay: .76, color: '#f2c94c', fx: 'wind',
    onHit: () => hrimgrimStormlineHit(b, ux, uy, len, width)
  };
  addTelegraph(tg);
}
function hrimgrimStormline(b) {
  startCast(b, 'stormline', 1.2, [
    { t: .1, fn: () => hrimgrimStormlineStart(b) }
  ], .9);
}

function hrimgrimAnvil(b) {
  startCast(b, 'anvil', 1.45, [
    {
      t: .14, fn: () => {
        const nx = b.x, ny = b.y, strong = b.phase === 2;
        addTelegraph({
          shape: 'circle', x: nx, y: ny, r: 210, delay: .9, color: '#f2c94c', fx: 'lightning',
          onHit: () => {
            if (b.state === 'dying') return;
            spawnTelegraphBurst('lightning', nx, ny, 210, '#ffe07a');
            addBoundedRing(nx, ny, strong ? 560 : 490, 28, bd(b, strong ? 26 : 22), '#ffd76a', 210);
            if (strong) {
              addTelegraph({
                shape: 'circle', x: nx, y: ny, r: 210, delay: .46, color: '#f2c94c', fx: 'lightning',
                onHit: () => {
                  if (b.state === 'dying') return;
                  spawnTelegraphBurst('lightning', nx, ny, 210, '#fff6d0');
                  addBoundedRing(nx, ny, 610, 22, bd(b, 18), '#fff6d0', 210);
                }
              });
            }
            emberBurst(nx, ny - 12, '#fff6d0', 16, 340);
            game.shake = Math.max(game.shake, 15);
          }
        });
        addFloating(nx, Math.max(200, ny - 180), 'THE ANVIL FALLS', '#ffe07a', 28, 700, .85);
      }
    }
  ], 1.0);
}

function hrimgrimThunderdome(b) {
  startCast(b, 'thunderdome', 1.8, [
    {
      t: .16, fn: () => {
        const nx = b.x, ny = b.y;
        addTelegraph({
          shape: 'circle', x: nx, y: ny, r: 250, delay: 1.05, color: '#f2c94c', fx: 'lightning',
          onHit: () => {
            if (b.state === 'dying') return;
            spawnTelegraphBurst('lightning', nx, ny, 250, '#ffe07a');
            addBoundedRing(nx, ny, 560, 30, bd(b, 26), '#ffd76a', 250);
            addBoundedRing(nx, ny, 680, 20, bd(b, 20), '#fff6d0', 250);
            emberBurst(nx, ny - 12, '#fff6d0', 20, 380);
            game.shake = Math.max(game.shake, 17);
          }
        });
        const n = 5 + (b.extra || 0);
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU + .3 + rand(-.12, .12), rr = 185 + (i % 2) * 95 + rand(-24, 24);
          const pt = clampPointToArena(nx + Math.cos(a) * rr, ny + Math.sin(a) * rr * GYS, 40);
          addGroundHit(pt.x, pt.y, 62, 1.15 + i * .06, bd(b, 18), '#f2c94c', { force: .95, fx: 'lightning' });
        }
        addFloating(W / 2, 206, 'THE SKY SPLITS', '#ffe07a', 32, 800, 1.0);
      }
    },
    { t: 1.4, fn: () => { game.shake = Math.max(game.shake, 12); } }
  ], 1.15);
}

/* ---- Níðhöggr the Barrow-God (arena E, boss 10 and final lord) ----
   Barrow-moss markers, root bursts and dark-bolt magic. Every shape is on the
   floor plane; the rage finisher sends three rows of roots toward the Vikings. */
function nidhoggRootburst(b) {
  startCast(b, 'rootburst', 1.4, [
    {
      t: .12, fn: () => {
        const count = 4 + (b.extra || 0) + (b.phase === 2 ? 2 : 0);
        for (let i = 0; i < count; i++) {
          const tgt = randomAlive();
          if (!tgt) break;
          let x = tgt.x + rand(-24, 24), y = tgt.y + rand(-16, 16);
          if (i >= 2) { const a = rand(0, TAU), rr = rand(64, 190); x = tgt.x + Math.cos(a) * rr; y = tgt.y + Math.sin(a) * rr * GYS; }
          addGroundHit(x, y, b.phase === 2 ? 78 : 70, .62 + i * .12 + rand(0, .05), bd(b, b.phase === 2 ? 20 : 17), '#9fce58', { force: 1.0, fx: 'spike' });
        }
        addFloating(b.x, Math.max(200, b.y - 190), 'ROOTS STIR', '#c8ea7a', 28, 700, .85);
      }
    }
  ], .95);
}

function nidhoggGnaw(b) {
  startCast(b, 'gnaw', 1.15, [
    {
      t: .1, fn: () => {
        const tgt = randomAlive();
        if (!tgt) return;
        const dir = floorAim(b.x, b.y, tgt.x, tgt.y);
        b.faceX = Math.cos(dir) < 0 ? -1 : 1;
        const half = b.phase === 2 ? .66 : .58, len = 300 + (b.extra || 0) * 12;
        const tg = {
          shape: 'cone', x: b.x, y: b.y, dir, half, length: len, delay: .8, color: '#9fce58', fx: 'wind',
          onHit: () => {
            if (b.state === 'dying') return;
            coneHitPlayers(tg, bd(b, 30), 1.15);
            const ex = b.x + Math.cos(dir) * len * .66, ey = b.y + Math.sin(dir) * len * .66 * GYS;
            spawnBurst('wind', ex, ey - 10, { scale: 3.9, rot: Core.floorToScreenAngle(dir), color: '#c8ea7a' });
            spawnBurst('darkbolt', ex, ey - 10, { scale: 1.5, color: '#9fce58' });
            impactBurst(ex, ey, '#c8ea7a', 15);
            game.shake = Math.max(game.shake, 15);
          }
        };
        addTelegraph(tg);
      }
    }
  ], .9);
}

function nidhoggDarkboltFirst(b) {
  const n = 7 + (b.extra || 0) + (b.phase === 2 ? 3 : 0), off = rand(0, TAU);
  for (let i = 0; i < n; i++) {
    const ang = off + i / n * TAU;
    projectiles.push(makeEmber(b.x, b.y, ang, (b.phase === 2 ? 310 : 280) * (b.projMul || 1), bd(b, 15), '#9fce58', '#2f4012', 'darkbolt'));
  }
  emberBurst(b.x, b.y, '#c8ea7a', 14, 300);
  game.shake = Math.max(game.shake, 7);
}
function nidhoggDarkboltSecond(b) {
  const n = 6 + (b.extra || 0), off = rand(0, TAU);
  for (let i = 0; i < n; i++) {
    const ang = off + (i + .5) / n * TAU;
    projectiles.push(makeEmber(b.x, b.y, ang, 320 * (b.projMul || 1), bd(b, 15), '#c8ea7a', '#2f4012', 'darkbolt'));
  }
  emberBurst(b.x, b.y, '#f4ffd0', 12, 280);
}
function nidhoggDarkbolts(b) {
  const casts = [{ t: .16, fn: () => nidhoggDarkboltFirst(b) }];
  if (b.phase === 2) casts.push({ t: .62, fn: () => nidhoggDarkboltSecond(b) });
  startCast(b, 'darkbolts', 1.35, casts, .95);
}

function nidhoggSinkring(b) {
  startCast(b, 'sinkring', 1.45, [
    {
      t: .14, fn: () => {
        const nx = b.x, ny = b.y, waves = 2 + (b.phase === 2 ? 1 : 0);
        for (let i = 0; i < waves; i++) {
          addTelegraph({
            shape: 'circle', x: nx, y: ny, r: 230, delay: .86 + i * .4, color: '#9fce58', fx: 'darkbolt',
            onHit: () => {
              if (b.state === 'dying') return;
              const col = i % 2 ? '#c8ea7a' : '#9fce58';
              spawnTelegraphBurst('darkbolt', nx, ny, 230, col);
              addBoundedRing(nx, ny, 480 + i * 44, 30, bd(b, 23), col, 230);
              emberBurst(nx, ny - 10, '#f4ffd0', 14, 330);
              game.shake = Math.max(game.shake, 12);
            }
          });
        }
      }
    }
  ], .95);
}

function nidhoggBarrow(b) {
  startCast(b, 'barrow', 1.35, [
    {
      t: .12, fn: () => {
        const tgt = randomAlive();
        if (!tgt) return;
        const ang = floorAim(b.x, b.y, tgt.x, tgt.y), ux = Math.cos(ang), uy = Math.sin(ang);
        const d = floorDist(b.x, b.y, tgt.x, tgt.y);
        const n = Math.min(8, Math.max(4, Math.round(d / 120)) + (b.phase === 2 ? 1 : 0) + Math.min(2, b.extra || 0));
        const step = Math.max(74, (d + 70) / Math.max(1, n - 1));
        for (let i = 0; i < n; i++) {
          const dd = Math.min(d + 90, 90 + i * step);
          addGroundHit(b.x + ux * dd, b.y + uy * dd * GYS, 66, .52 + i * .1, bd(b, 17), '#9fce58', { force: .95, fx: 'darkbolt' });
        }
        addFloating(b.x, Math.max(200, b.y - 180), 'THE HOWE OPENS', '#c8ea7a', 28, 700, .85);
      }
    }
  ], .95);
}

function nidhoggWorldroot(b) {
  startCast(b, 'worldroot', 2.0, [
    {
      t: .16, fn: () => {
        const tgt = randomAlive();
        if (!tgt) return;
        const dir = floorAim(b.x, b.y, tgt.x, tgt.y), ux = Math.cos(dir), uy = Math.sin(dir), px = -uy, py = ux;
        for (let row = -1; row <= 1; row++) {
          for (let i = 0; i < 5; i++) {
            const dd = 140 + i * 108, lat = row * 142;
            addGroundHit(b.x + ux * dd + px * lat, b.y + (uy * dd + py * lat) * GYS, 62, .62 + i * .12 + (row + 1) * .05, bd(b, 19), '#9fce58', { force: 1.05, fx: 'spike' });
          }
        }
        addFloating(W / 2, 206, 'THE ROOTS RISE', '#c8ea7a', 32, 800, 1.0);
      }
    },
    { t: 1.55, fn: () => { game.shake = Math.max(game.shake, 14); } }
  ], 1.2);
}

/* ------------------------------------------------------------
   BOSS LOOP
   ------------------------------------------------------------ */
function bossArenaMargin(b) {
  const key = b && b.key;
  // Syldr's staff orb and Rán's water orb are held well away from their feet;
  // keep those bosses far enough from the rim that the orb stays on the floor.
  if (key === 'syldr' || key === 'ran') return 160;
  return 58;
}
function idleBossSpeed(b) {
  // b.speedMul already holds the boss-order, cycle, boon and difficulty speed
  // scaling (including BOSS_SPEED_TUNE). Use it so those steps really reach
  // chase movement; the fallback keeps bare test bosses working.
  const speedMul = b.speedMul || BOSS_SPEED_TUNE * (b.diffMoveMul || 1);
  return b.speed * speedMul * (b.phase === 2 ? 1.22 : 1) * (bossTfActive(b) ? BOSS_TRANSFORM_SPEED_MUL : 1) * (b.moveMul || 1);
}
function regularBossMove(b, dt, dx, dy, d) {
  b.moveT += dt;
  const keep = b.phase === 2 ? 165 : 215;
  let mx = 0, my = 0, spMul = 1;
  if (d < keep) { mx = -dx / d; my = -dy / d; spMul = 1.3; }
  else if (d > 345) { mx = dx / d; my = dy / d; spMul = .9; }
  const sw = Math.sin((b.moveT || 0) * (b.phase === 2 ? 1.55 : 1.25));
  mx += -dy / d * sw * .7; my += dx / d * sw * .38;
  const l = Math.hypot(mx, my);
  if (l > .02) { mx /= l; my /= l; } else { mx = 0; my = 0; }
  return { mx, my, spMul };
}
function idleBossMove(b, tgt, dt) {
  const dx = tgt.x - b.x, dy = tgt.y - b.y, d = Math.hypot(dx, dy) || 1;
  const sp = idleBossSpeed(b);
  if (b.key === 'skarn' || b.key === 'fafnir') {
    const keep = b.key === 'skarn' ? 94 : 104;
    return { mx: d > keep ? dx / d : 0, my: d > keep ? dy / d : 0, sp };
  }
  const mv = regularBossMove(b, dt, dx, dy, d);
  return { mx: mv.mx, my: mv.my, sp: sp * mv.spMul };
}
function idleBoss(b, dt) {
  const tgt = nearestAlive(b.x, b.y);
  if (!tgt) return;
  const mv = idleBossMove(b, tgt, dt);
  const mx = mv.mx, my = mv.my, sp = mv.sp;
  if (mx !== 0 || my !== 0) {
    b.x += mx * sp * dt; b.y += my * sp * dt;
    clampObjToArena(b, bossArenaMargin(b));
    if (b.key !== 'syldr') b.moveT += dt;
  }
}

function tickBossTimers(b, dt) {
  const attackGap = b.attackGap || BOSS_ATTACK_MIN_GAP;
  b.sinceAttack = Math.min(attackGap, (b.sinceAttack || 0) + dt);
  b.sinceTeleport = (b.sinceTeleport || 0) + dt;
  if (b.teleportCd > 0) b.teleportCd = Math.max(0, b.teleportCd - dt);
}

function updateBossIntro(b, dt) {
  const wasIntro = b.introT;
  b.introT += dt;
  // The moment the lord breaks through the ground: dirt, embers, shake and a ground ring.
  if (wasIntro < 0 && b.introT >= 0) bossErupt(b);
  if (b.introT >= BOSS_SPAWN_T * Math.max(.05, tuneNum('spawn.timing', 1))) { b.state = 'idle'; b.cd = .25; }
  setBossFace(b);
}

function updateBossDying(b, dt) {
  b.dieT += dt; b.deathFx -= dt;
  if (b.deathFx <= 0 && b.dieT < 1.3) { b.deathFx = .075; spawnDeathBurst(b); }
  if (!b.finisher && b.dieT >= 1.12) {
    // Boss defeat moment: a heavy collapse of smoke and debris (no fire ring).
    b.finisher = true;
    game.shake = Math.max(game.shake, 26);
    smokePuff(b.x, b.y - 60, '#3a2c24', 9, 62);
    shardBurst(b.x, b.y - 70, '#8c7a66', 14, 380);
    spawnDust(b.x, b.y, 10);
  }
  if (b.dieT >= 1.55) finishBossDeath(b);
}

function updateBossBreath(b, dt) {
  if (b.breathT <= 0) return;
  b.breathT -= dt;
  spawnBreathParticles(b, dt);
}

function tryStartPendingRage(b) {
  const gap = b.attackGap || BOSS_ATTACK_MIN_GAP;
  if (!b.pendingRage) return false;
  if (b.state !== 'idle' && b.state !== 'recover') return false;
  if (b.sinceAttack < gap) return false;
  startRage(b);
  return true;
}

function updateBossCast(b, dt) {
  b.castT += dt;
  for (let i = 0; i < b.events.length; i++) {
    const e = b.events[i];
    if (!e.done && b.castT >= e.t) {
      e.done = true;
      e.fn();
      if (b.state !== 'cast') break;
    }
  }
  if (b.state === 'cast' && b.castT >= b.castDur) {
    b.state = 'recover'; b.timer = b.recover;
  }
  setBossFace(b);
  b.tfImmune = bossTfImmune(b);
}

function tryBossRageBurst(b) {
  b.rageChain++;
  if (b.rageChain % 2 !== 0) return;
  const tg = nearestAlive(b.x, b.y);
  if (tg) addGroundHit(tg.x + rand(-24, 24), tg.y + rand(-14, 14), 58, .5, bd(b, 13), b.aura || b.color || '#ff8a3d', { force: .9, fx: 'explosion' });
}

function updateBossRecover(b, dt) {
  b.timer -= dt;
  if (b.timer <= 0) {
    b.state = 'idle'; b.act = null; b.cd = (b.phase === 2 ? .18 : .38) * (b.pace || 1);
    if (b.followUp) { b.forceAct = b.followUp; b.followUp = null; b.cd = .04; }
    // Enraged bosses keep the pressure on: every other attack in phase 2
    // is followed by a quick aimed ground burst under the nearest Viking.
    if (b.phase === 2 && !b.forceAct) tryBossRageBurst(b);
  }
  setBossFace(b);
}

function updateBossIdle(b, dt) {
  idleBoss(b, dt);
  setBossFace(b);
  b.cd -= dt;
  const attackGap = b.attackGap || BOSS_ATTACK_MIN_GAP;
  if (b.cd <= 0 && b.sinceAttack >= attackGap) chooseBossAttack(b);
}

const BOSS_STATE_STEPS = {
  cast: updateBossCast, dash: updateSkarnDash, recover: updateBossRecover, idle: updateBossIdle
};

function updateBoss(b, dt) {
  tickBossTimers(b, dt);
  if (b.state === 'intro') { updateBossIntro(b, dt); return; }
  if (b.state === 'dying') { updateBossDying(b, dt); return; }
  const frame = typeof bossElementFrame === 'function' ? bossElementFrame(b, dt) : { dead: false, stop: false, slow: 1 };
  if (frame.dead) { killBoss(); return; }
  if (frame.stop) { setBossFace(b); return; }
  const stepDt = dt * frame.slow;
  stepPushVelocity(b, stepDt, bossArenaMargin(b));
  dt = stepDt * Math.max(.05, tuneNum('speed.boss', 1));
  updateBossBreath(b, dt);
  if (tryStartPendingRage(b)) return;
  const step = BOSS_STATE_STEPS[b.state];
  if (step) step(b, dt);
}

/* ------------------------------------------------------------
   UPDATE
   ------------------------------------------------------------ */
function tickPlayerTimers(p, dt) {
  p.hurtInvuln = Math.max(0, p.hurtInvuln - dt);
  if (p.counterT > 0) p.counterT = Math.max(0, p.counterT - dt);
  p.flashT = Math.max(0, p.flashT - dt);
  if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
  if (p.doomT > 0) p.doomT = Math.max(0, p.doomT - dt);
  if (p.hideBlockCd > 0) p.hideBlockCd = Math.max(0, p.hideBlockCd - dt);
}

/* Tuning readers (IB.Tune holds frozen defaults; optional for isolated test sandboxes). */
function tuneNum(key, def) {
  const T = (typeof IB !== 'undefined' && IB && IB.Tune) || null;
  const v = T ? T[key] : undefined;
  return typeof v === 'number' && isFinite(v) ? v : def;
}
function tuneOn(key, def) {
  const T = (typeof IB !== 'undefined' && IB && IB.Tune) || null;
  const v = T ? T[key] : undefined;
  return typeof v === 'boolean' ? v : def;
}
function tuneColor(key, def) {
  const T = (typeof IB !== 'undefined' && IB && IB.Tune) || null;
  const v = T ? T[key] : undefined;
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def;
}
function tuneAuto(key, def) {
  const v = tuneColor(key, '#ffffff');
  return v === '#ffffff' ? def : v;
}
function mixHexColor(a, b, t) {
  const pa = String(a || '#ffffff').replace('#', ''), pb = String(b || '#ffffff').replace('#', '');
  const na = parseInt(pa.length === 3 ? pa[0] + pa[0] + pa[1] + pa[1] + pa[2] + pa[2] : pa, 16);
  const nb = parseInt(pb.length === 3 ? pb[0] + pb[0] + pb[1] + pb[1] + pb[2] + pb[2] : pb, 16);
  if (!isFinite(na) || !isFinite(nb)) return a;
  const k = Math.max(0, Math.min(1, t));
  const ch = (s) => Math.round(((na >> s) & 255) + (((nb >> s) & 255) - ((na >> s) & 255)) * k);
  return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
function chargeWindowFor() {
  return Math.max(.1, tuneNum('charge.fullWindow', CHARGE_READY_WINDOW));
}
function chargeWarnFor() {
  return Math.max(0, Math.min(chargeWindowFor(), tuneNum('charge.flashStart', CHARGE_WARN_TIME)));
}
function markChargeReady(p) {
  p.chargeReadyFired = true;
  p.chargeReadyFlashAt = game.time;
}
function advanceChargeReadyWindow(p, dt) {
  const wasReadyT = p.chargeReadyT || 0;
  const ready = Core.chargeReadyStep(wasReadyT, dt, chargeWindowFor(), chargeWarnFor());
  p.chargeReadyT = ready.readyT;
  if (Core.chargeReadyFlashStart(!!p.chargeReadyFired, wasReadyT, ready.readyT, ready.expired)) markChargeReady(p);
  return ready;
}
function chargeParticleSpec(chg) {
  if (!chg || !chg.ready) return null;
  if (!tuneOn('charge.particles', true)) return null;
  const rate = Math.max(0, tuneNum('charge.particleCount', 18));
  if (rate <= 0) return null;
  const custom = tuneAuto('charge.particleColor', '');
  return {
    rate: rate,
    size: Math.max(.05, tuneNum('charge.particleSize', 1)),
    speed: Math.max(.05, tuneNum('charge.particleSpeed', 1)),
    life: Math.max(.05, tuneNum('charge.particleLife', .8)),
    color: custom || chg.weaponCol || (chg.pal && chg.pal.col) || '#ffffff'
  };
}
function canEmitChargeParticles(p) {
  return !!(p && !p.dead && p.charging && IB.Draw && typeof IB.Draw.chargeStateFor === 'function');
}
function chargeParticleColor(spec, bright) {
  return bright ? mixHexColor(spec.color, '#ffffff', .45) : spec.color;
}
function addChargeParticle(p, spec) {
  const bright = Math.random() < .3;
  addParticle({
    x: p.x + rand(-28, 28), y: p.y - rand(18, 112),
    vx: rand(-16, 16), vy: -rand(28, 64) * spec.speed,
    life: spec.life * rand(.75, 1.15),
    size: rand(3.6, 6.4) * spec.size,
    color: chargeParticleColor(spec, bright),
    shape: 'ember', grav: -14, drag: .55, alpha: .95
  });
}
function spawnChargeParticlesFor(p, dt) {
  if (!p) return;
  if (!canEmitChargeParticles(p)) { p.chargeFxAcc = 0; return; }
  const spec = chargeParticleSpec(IB.Draw.chargeStateFor(p, game.time));
  if (!spec) { p.chargeFxAcc = 0; return; }
  p.chargeFxAcc = (p.chargeFxAcc || 0) + dt * spec.rate;
  let n = Math.floor(p.chargeFxAcc);
  if (n > 12) { n = 12; p.chargeFxAcc = 0; } else p.chargeFxAcc -= n;
  for (let i = 0; i < n; i++) addChargeParticle(p, spec);
}

function updatePlayerAim(p) {
  if (p.netIsRemote) {
    setPlayerAim(p, p.netAim);
    if (p.netDash) { p.netDash = false; tryDashFor(p, p.netMove); }
    return;
  }
  updateAimFor(p);
}

function playerCanGuard(p, blockHeld) {
  if (!blockHeld || p.blockBroken || p.stam <= 0) return false;
  return p.dashT <= 0 && !p.attack && !p.dead;
}

function startPlayerBlock(p) {
  if (p.blocking) return;
  p.blocking = true; p.blockT = 0;
}

function updatePlayerBlock(p, dt, blockHeld) {
  // block: guard the front while B, the right mouse button or touch BLOCK is
  // held. Blocking cancels a charge and holds off a new charge until dropped.
  if (!blockHeld) p.blockBroken = false;
  if (playerCanGuard(p, blockHeld)) startPlayerBlock(p);
  else p.blocking = false;
  p.blockT = p.blocking ? (p.blockT || 0) + dt : 0;
  if (p.blockHitT > 0) p.blockHitT = Math.max(0, p.blockHitT - dt);
  if (blockHeld) { p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false; p.tapQueued = 0; }
}

function startPlayerLunge(p, a) {
  if (a.lunge != null) return a.lunge;
  return a.type === 2 ? 20 : 12;
}

function finishPlayerAttack(p) {
  p.attack = null;
  p.lastAttackEnd = game.time;
  p.queued = false;
  // a buffered tap fires after the swing; holding starts a fresh charge next
  if (!attackHeldFor(p) && p.tapQueued > 0) { p.tapQueued--; startAttackFor(p); }
  else if (attackHeldFor(p)) p.tapQueued = 0;
}

function advancePlayerAttack(p, dt) {
  // attack state
  const a = p.attack;
  a.t += dt;
  if (!a.lunged && a.t >= .02) {
    a.lunged = true;
    const l = startPlayerLunge(p, a);
    // Step along the same floor line the swing is drawn on.
    const sd = Core.aimScreenDir(a.angle);
    p.x += sd.x * l; p.y += sd.y * l;
  }
  if (!a.hitDone && a.t >= a.hitAt) { a.hitDone = true; doMeleeHit(p, a); }
  if (p.attack && a.t >= a.dur) finishPlayerAttack(p);
}

function cancelExhaustedCharge(p) {
  // Out of stamina: the charge cancels into a normal light attack.
  p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.tapQueued = 0;
  startAttackFor(p);
  addFloating(p.x, p.y - 136, 'OUT OF BREATH', '#ffb09a', 22, 800, .7);
  sparkBurst(p.x, p.y - 70, '#ff8f7a', 6, 200);
}

function expireFullCharge(p) {
  // Full charge: 4 s to release the heavy hit. The last 2 s flash on the
  // sprite; if the window runs out the charge fades and the player must
  // release and press again for a new attack.
  p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0;
  p.chargeExpiredHold = true; p.tapQueued = 0;
  addFloating(p.x, p.y - 136, 'CHARGE FADED', '#e6d6b4', 22, 800, .7);
  sparkBurst(p.x, p.y - 70, '#b9a98e', 6, 180);
}

function advanceHeldCharge(p, dt) {
  const full = chargeFullFor(p);
  if (p.chargeT < full) {
    p.chargeT = Math.min(full, p.chargeT + dt);
    p.chargeReadyT = 0;
    p.stam = Math.max(0, p.stam - STAM_DRAIN * dt);
    p.stamDelay = STAM_DELAY;
    if (p.stam <= 0) cancelExhaustedCharge(p);
    return;
  }
  const ready = advanceChargeReadyWindow(p, dt);
  if (ready.expired) expireFullCharge(p);
}

function updateHeldCharge(p, dt) {
  if (!p.charging) {
    if (p.chargeExpiredHold) {
      // A full charge expired while the button stayed held: wait for a
      // fresh press before charging again (a new tap is a light hit).
      p.chargeHoldT = 0; p.chargeReadyT = 0;
    } else {
      const hold = Core.chargeHoldStep(p.chargeHoldT || 0, dt, CHARGE_HOLD_DELAY);
      p.chargeHoldT = hold.holdT;
      if (hold.started) { p.charging = true; p.chargeT = 0; p.chargeReadyT = 0; p.chargeReadyFired = false; p.chargeReadyFlashAt = -1; }
    }
  }
  if (p.charging) advanceHeldCharge(p, dt);
}

function releaseChargedAttack(p) {
  // released: medium for a part charge (charging only began after the hold
  // delay, so even a short charge is a real charged hit), heavy at full
  const chargeT = p.chargeT;
  const full = chargeFullFor(p);
  p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false; p.stamDelay = STAM_DELAY; p.tapQueued = 0;
  const ratio = clamp(chargeT / full, 0, 1);
  if (ratio >= 1) startAttackFor(p, { tier: 2, k: 1 });
  else startAttackFor(p, { tier: 1, k: ratio });
}

function stepPlayerChargeInput(p, dt, blockHeld) {
  // hold-to-charge: a short hold delay must pass before the charge begins, so a
  // quick tap is always a normal light attack. A charge in progress drains
  // stamina and releases as medium (part charge) or heavy (full).
  if (!p.attack && p.dashT <= 0 && !blockHeld) {
    const held = attackHeldFor(p);
    if (held && p.tapQueued > 0) {
      // a sampled tap arrived on the same frame the button is held: let the tap hit first
      p.tapQueued--;
      p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false;
      startAttackFor(p);
    } else if (held) {
      updateHeldCharge(p, dt);
    } else if (p.charging) {
      releaseChargedAttack(p);
    } else {
      // A quick tap (or a release before the hold delay elapsed) is a light hit.
      p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false;
      if (p.tapQueued > 0) { p.tapQueued--; startAttackFor(p); }
    }
  }
}

function regenPlayerStamina(p, dt) {
  // stamina comes back after a short pause and keeps recovering while not charging
  if (p.charging) return;
  if (p.stamDelay > 0) p.stamDelay = Math.max(0, p.stamDelay - dt);
  else if (p.stam < STAM_MAX) p.stam = Math.min(STAM_MAX, p.stam + STAM_REGEN * dt);
}

function dashPassDamage(p) { return Math.max(1, Math.round(attackStats(p, 0).damage * .6)); }
function dashPassEnemies(p, base) {
  if (!p.dashHitIds) p.dashHitIds = {};
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (!e || spawnEnemyImmune(e)) continue;
    const key = 'e' + (e.id != null ? e.id : i);
    if (p.dashHitIds[key] || Math.hypot(e.x - p.x, (e.y - p.y) / GYS) > 46) continue;
    p.dashHitIds[key] = 1;
    const dmg = Math.max(1, Math.round(base * elementHitMul(p.stats, e)));
    const dealt = Math.min(dmg, e.hp);
    e.hp = Math.max(0, e.hp - dmg);
    recordPlayerDamage(p, dealt);
    recordElementHit(p, e);
    addFloating(e.x, e.y - 120, `WINDRIDER -${dmg}`, '#d9c8ff', 24);
    if (e.hp <= 0) killEnemy(e);
  }
}
function dashPassBoss(p, base) {
  if (!p.dashHitIds) p.dashHitIds = {};
  if (!boss || p.dashHitIds.boss || !shieldWallCanHitBoss()) return;
  if (Math.hypot(boss.x - p.x, (boss.y - p.y) / GYS) >= boss.radius + 28) return;
  const boosted = Math.max(1, Math.round(base * elementHitMul(p && p.stats, boss)));
  const dmg = bossTransformDamage(boss, boosted);
  if (dmg <= 0) { checkPhase(boss); return; }
  p.dashHitIds.boss = 1;
  const dealt = Math.min(dmg, boss.hp);
  boss.hp = Math.max(0, boss.hp - dmg);
  recordPlayerDamage(p, dealt);
  recordElementHit(p, boss);
  addFloating(boss.x, Math.max(200, boss.y - 150), `WINDRIDER -${dmg}`, '#d9c8ff', 26);
  if (boss.hp <= 0) killBoss();
  else checkPhase(boss);
}
function dashPassThrough(p) {
  const st = p && p.stats;
  if (!st || !st.syn || !st.syn.windrider) return;
  const base = dashPassDamage(p);
  dashPassEnemies(p, base);
  dashPassBoss(p, base);
}
function updateDashMotion(p, dt) {
  const dashSp = DASH_SPEED * Math.max(.05, tuneNum('speed.dash', 1));
  p.dashT -= dt;
  p.ghostT -= dt;
  p.x += p.dashDir.x * dashSp * dt;
  p.y += p.dashDir.y * dashSp * dt;
  if (typeof dashPassThrough === 'function') dashPassThrough(p);
  if (p.ghostT <= 0) {
    p.ghostT = .035;
    if (!p.netIsRemote) { spawnGhost(p); spawnDust(p.x, p.y, 1); }
  }
  if (p.dashT <= 0) { p.dashT = 0; if (!p.netIsRemote) spawnDust(p.x, p.y, 3); }
}

function playerAttackSlow(p) {
  if (!p.attack) return 1;
  if (p.attack.slow != null) return p.attack.slow;
  return p.attack.type === 2 ? .22 : .48;
}

function playerMoveSpeed(p) {
  const stats = p.stats ? p.stats.speed : 1;
  return PLAYER_SPEED * stats * playerAttackSlow(p) * Math.max(.05, tuneNum('speed.player', 1));
}

function movePlayerOnIce(p, mv, sp, dt) {
  // Black ice: poor grip, so you build speed slowly and keep sliding.
  const k = 1 - Math.exp(-3.0 * dt);
  p.slideX += (mv.x * sp - p.slideX) * k;
  p.slideY += (mv.y * sp - p.slideY) * k;
  p.x += p.slideX * dt; p.y += p.slideY * dt;
}

function movePlayerOnGround(p, mv, sp, dt) {
  if (inMud(p)) sp *= .65;
  if (p.slideX || p.slideY) {
    p.x += p.slideX * dt; p.y += p.slideY * dt;
    const k = Math.exp(-9 * dt);
    p.slideX *= k; p.slideY *= k;
    if (Math.abs(p.slideX) < 5) p.slideX = 0;
    if (Math.abs(p.slideY) < 5) p.slideY = 0;
  }
  p.x += mv.x * sp * dt; p.y += mv.y * sp * dt;
}

function updateWalkMotion(p, dt) {
  const mv = moveFor(p);
  const sp = playerMoveSpeed(p);
  if (onIce(p)) movePlayerOnIce(p, mv, sp, dt);
  else movePlayerOnGround(p, mv, sp, dt);
  const mvLen = Math.hypot(mv.x, mv.y);
  p.moving = mvLen > .12 || Math.hypot(p.slideX, p.slideY) > 70;
  if (mvLen > .12) {
    p.walkT += dt;
    if (!p.attack) setPlayerFacing(p, Math.atan2(mv.y, mv.x));
  }
}

function updatePlayer(p, dt) {
  tickPlayerTimers(p, dt);
  if (p.dead) { p.deathT += dt; return; }
  updatePlayerAim(p);
  const blockHeld = blockHeldFor(p);
  updatePlayerBlock(p, dt, blockHeld);
  if (p.attack) advancePlayerAttack(p, dt);
  stepPlayerChargeInput(p, dt, blockHeld);
  regenPlayerStamina(p, dt);
  if (p.dashT > 0) updateDashMotion(p, dt);
  else updateWalkMotion(p, dt);
  if (p.dashT > 0) p.moving = false;
  p.x += p.knockX * dt; p.y += p.knockY * dt;
  const kd = Math.exp(-6.2 * dt);
  p.knockX *= kd; p.knockY *= kd;
  clampObjToArena(p, 22);
}

// Arena hazards driven by a timer: rune vents (arena C) and lava fissures (arena D).
// Arena A has mud pools and arena B has ice sheets; those work through movement.
function arenaWaveCount(cyc) {
  return 2 + (cyc > 1 ? 1 : 0) + (players.length > 2 ? 1 : 0);
}
function pickArenaSpots(list, n, alive, yScale) {
  const used = [];
  const spots = [];
  for (let k = 0; k < n; k++) {
    let bestV = null, bestSc = -1e9;
    for (const v of list) {
      if (used.indexOf(v) !== -1) continue;
      let sc = rand(0, 60);
      for (const p of alive) sc += Math.max(0, 280 - Math.hypot(p.x - v.x, (p.y - v.y) * yScale)) * .35;
      if (sc > bestSc) { bestSc = sc; bestV = v; }
    }
    if (!bestV) break;
    used.push(bestV);
    spots.push(bestV);
  }
  return spots;
}
function updateRunVents(cyc, dt) {
  game.arenaNext -= dt;
  if (game.arenaNext > 0) return;
  game.arenaNext = Math.max(2.6, 4.6 - .15 * (cyc - 1));
  const n = arenaWaveCount(cyc);
  const dmg = Math.round(12 * (1 + .25 * (cyc - 1)));
  const spots = pickArenaSpots(IB.ENV.vents, n, alivePlayers(), 1);
  const src = { cat: 'env', key: 'vents', name: 'RUNE VENTS', color: '#5fe0c8' };
  for (const v of spots) addGroundHit(v.x, v.y, 68, 1.0, dmg, '#5fe0c8', { force: .85, fx: 'geyser', src });
  addFloating(W / 2, 206, 'THE RUNES ERUPT', '#7fe8ff', 30, 800, .9);
}
function buildFissurePoints(line) {
  const pts = [];
  for (let s = 0; s < line.length - 1; s++) {
    const a = line[s], b2 = line[s + 1];
    for (let k = 0; k < 2; k++) pts.push([lerp(a[0], b2[0], k / 2), lerp(a[1], b2[1], k / 2)]);
  }
  pts.push(line[line.length - 1]);
  return pts;
}
function updateLavaFissures(cyc, dt) {
  game.arenaNext -= dt;
  if (game.arenaNext > 0) return;
  game.arenaNext = Math.max(3.2, 5.6 - .2 * (cyc - 1));
  const line = IB.ENV.fissures[game.fissureFlip++ % IB.ENV.fissures.length];
  const dmg = Math.round(14 * (1 + .25 * (cyc - 1)));
  const pts = buildFissurePoints(line);
  for (let i = 0; i < pts.length; i++) {
    addGroundHit(pts[i][0], pts[i][1], 62, 1.0 + i * .09, dmg, '#ff7a33', { force: .95, fx: 'spike', src: { cat: 'env', key: 'fissures', name: 'LAVA FISSURES', color: '#ff7a33' } });
  }
  addFloating(W / 2, 206, 'THE FISSURE STIRS', '#ff8a45', 30, 800, .9);
}
function updateStormStones(cyc, dt, hitOpts) {
  // The Storm-Howe: the standing ward stones call lightning down on a timer.
  game.arenaNext -= dt;
  if (game.arenaNext > 0) return;
  game.arenaNext = Math.max(2.8, 5.0 - .18 * (cyc - 1));
  const n = arenaWaveCount(cyc);
  const dmg = Math.round(13 * (1 + .25 * (cyc - 1)));
  const spots = pickArenaSpots(IB.ENV.stormstones, n, alivePlayers(), 1 / GYS);
  for (const v of spots) addGroundHit(v.x, v.y, 66, 1.0, dmg, '#f2c94c', hitOpts);
  addFloating(W / 2, 206, 'THE WARD STONES CRACKLE', '#ffe07a', 30, 800, .9);
}
function updateArena(dt) {
  if (game.state !== 'playing') return;
  game.arenaT += dt;
  const cyc = game.cycle || 1;
  if (game.arena === 2) updateRunVents(cyc, dt);
  else if (game.arena === 3) updateLavaFissures(cyc, dt);
  else if (game.arena === 4) {
    // The Storm-Howe: the standing ward stones call lightning down on a timer.
    updateStormStones(cyc, dt, { force: .9, fx: 'lightning', style: 'hrimgrim', src: { cat: 'env', key: 'stormstones', name: 'WARD STONES', color: '#f2c94c' } });
  }
}

function tickGameBanner(dt) {
  if (game.banner) {
    game.banner.age += dt;
    if (game.banner.age >= game.banner.dur) game.banner = null;
  }
  if (!game.banner && game.bannerQueue && game.bannerQueue.length) {
    game.banner = game.bannerQueue.shift();
    game.banner.age = 0;
  }
}
function tickGameScreenFx(dt) {
  game.redFlash = Math.max(0, game.redFlash - dt * 2.2);
  game.blockFlash = Math.max(0, game.blockFlash - dt * 2.2);
  game.shake *= Math.exp(-11 * dt);
  if (game.shake < .05) game.shake = 0;
  // Never pause the simulation on a hit: hits only add shake, sparks and flash.
  game.hitstop = 0;
}
function tickGameAmbient(dt) {
  updateAfterimages(dt);
  updateTexts(dt);
  updateParticles(dt);
  updateBlood(dt);
}
function tickGameCombo(dt) {
  if (game.combo <= 0) return;
  game.comboTimer -= dt;
  if (game.comboTimer <= 0) { game.combo = 0; game.comboTimer = 0; }
}
function updateCombatPlayers(dt) {
  for (const p of players) updatePlayer(p, dt);
  for (const p of players) spawnChargeParticlesFor(p, dt);
  if (game.stageActive) updateEnemies(dt);
  if (boss) updateBoss(boss, dt);
  updateElementEffects(dt);
}
function updateHazardsFrame(dt) {
  updateArena(dt);
  if (game.state !== 'playing') return;
  updateTelegraphs(dt);
  updateRings(dt);
}
function updateFieldFrame(dt) {
  updatePassiveCombat(dt);
  if (game.state !== 'playing') return;
  updateProjectiles(dt);
  updateStage(dt);
  if (game.state !== 'playing') return;
  updatePickups(dt);
  updateBursts(dt);
}
function updateAllDownState(dt) {
  // A boss already in its death animation has been killed: the pending kill
  // must resolve to the upgrade/victory screen even if every player is down or
  // the last teammate quits during the animation.
  if (game.state === 'playing' && players.length > 0 && !anyAlive() && !(boss && boss.state === 'dying')) {
    game.allDownT += dt;
    if (game.allDownT >= 1.25) endGame(false);
  } else {
    game.allDownT = 0;
  }
}
function updateGame(dt) {
  game.time += dt;
  if (tickArenaEntrance(dt)) return;
  tickGameBanner(dt);
  tickGameScreenFx(dt);
  tickGameAmbient(dt);
  // PvP duels run only the two fighters: no stage, boss, pickups or hazards.
  if (net.pvp) {
    game.runTime += dt;
    for (const p of players) updatePlayer(p, dt);
    for (const p of players) spawnChargeParticlesFor(p, dt);
    updateBursts(dt);
    return;
  }
  game.runTime += dt;
  tickGameCombo(dt);
  updateCombatPlayers(dt);
  if (game.state !== 'playing') return;
  updatePendingSurges(dt);
  if (game.state !== 'playing') return;
  updateHazardsFrame(dt);
  if (game.state !== 'playing') return;
  updateFieldFrame(dt);
  updateAllDownState(dt);
}

/* ============================================================
   MULTIPLAYER — PEERJS HOST-AUTHORITATIVE CO-OP
   ============================================================ */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let nextNetId = 1;
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function makeRoomCode() {
  let s = '';
  const buf = new Uint32Array(6);
  try { (window.crypto || window.msCrypto).getRandomValues(buf); } catch (e) { for (let i = 0; i < 6; i++) buf[i] = Math.floor(Math.random() * 1e9); }
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[buf[i] % CODE_ALPHABET.length];
  return s;
}
function hostPeerId(code) { return 'ironblood-' + String(code).toLowerCase(); }
function shareLinkFor(code) { return location.origin + location.pathname + '?room=' + code; }
function roomCodeFromUrl() {
  try {
    const c = new URLSearchParams(location.search).get('room');
    if (!c) return null;
    const k = c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    return k.length >= 4 ? k : null;
  } catch (e) { return null; }
}
function clearRoomParam() {
  if (location.search.indexOf('room=') === -1) return;
  try {
    const u = new URL(location.href);
    u.searchParams.delete('room');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  } catch (e) { /* ignore */ }
}
function setMenuStatus(msg, kind) {
  if (saveWriteFailed && !msg) { msg = SAVE_FAIL_NOTE; kind = 'err'; }
  menuStatusEl.textContent = msg || '';
  menuStatusEl.style.color = kind === 'err' ? '#efe2c6' : (kind === 'ok' ? '#d9c49b' : '');
  if (typeof joinRetryBtn !== 'undefined' && joinRetryBtn) joinRetryBtn.classList.toggle('hidden', msg !== JOIN_BLOCKED_NOTE);
}
function setModeStatus(msg, kind) {
  if (!modeStatusEl) return;
  modeStatusEl.textContent = msg || '';
  modeStatusEl.style.color = kind === 'err' ? '#efe2c6' : (kind === 'ok' ? '#d9c49b' : '');
}
function focusEl(el) {
  if (!el || typeof el.focus !== 'function') return;
  try { el.focus(); } catch (err) { /* ignore */ }
}
function focusQuietly(el) {
  if (!el || typeof el.focus !== 'function') return;
  try { el.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
}
/** Copy for the persistent title-screen save alert (damaged, future or cleared). */
function saveAlertCopy() {
  if (saveCleared) return { title: 'SAVED PROGRESS WAS CLEARED', text: 'Your saved saga was removed from this browser in another tab. The game has started a fresh saga.' };
  if (saveFuture) {
    const kept = saveFutureProtected ? 'It was left untouched, and the game started a fresh saga; this session will not overwrite it.' : 'A backup copy was kept on this device, and the game has started a fresh saga.';
    return { title: 'SAVE FROM A NEWER VERSION', text: 'Your saved saga was made by a newer version of IRONBLOOD and cannot be read here. ' + kept };
  }
  if (saveDamaged) return { title: 'SAVED PROGRESS WAS DAMAGED', text: 'Your saved saga could not be read and was reset. Old progress was lost, so the game has started a fresh saga.' };
  return null;
}
/** Show the persistent title-screen note after a damaged, future or cleared save. */
function showSaveDamageWarning() {
  if (!saveWarningEl) return;
  const copy = saveAlertCopy();
  if (copy) {
    saveWarningTitleEl.textContent = copy.title;
    saveWarningTextEl.textContent = copy.text;
  }
  saveWarningEl.classList.toggle('hidden', !copy);
}
function activeNotice() {
  if (saveWriteFailed) return { text: SAVE_FAIL_NOTE, kind: 'err' };
  if (browserOffline) return { text: offlineMessage, kind: 'warn' };
  if (noticeTemp.text && noticeTemp.until > Date.now()) return { text: noticeTemp.text, kind: noticeTemp.kind };
  return { text: '', kind: 'err' };
}
/** Pick and paint the one current play notice: save failure, offline, then a flash. */
function renderGameNotice() {
  if (!gameNoticeEl) return;
  const n = activeNotice();
  let msg = n.text;
  // The title screen has its own status line for a save failure; avoid a duplicate.
  if (msg === SAVE_FAIL_NOTE && menuEl && !menuEl.classList.contains('hidden')) msg = '';
  gameNoticeEl.textContent = msg;
  gameNoticeEl.classList.toggle('warn', !!msg && n.kind === 'warn');
  gameNoticeEl.classList.toggle('ok', !!msg && n.kind === 'ok');
  gameNoticeEl.classList.toggle('hidden', !msg);
}
/** Show a short non-blocking notice above the game screen. */
function flashGameNotice(text, kind, ms) {
  if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = 0; }
  const dur = ms > 0 ? ms : 4500;
  noticeTemp.text = text || '';
  noticeTemp.kind = kind || 'err';
  noticeTemp.until = text ? Date.now() + dur : 0;
  if (text) noticeTimer = setTimeout(() => { noticeTimer = 0; noticeTemp.until = 0; renderGameNotice(); }, dur);
  renderGameNotice();
}
function guestOfflineMessage() {
  if (game.state === 'lobby' || game.state === 'connecting') return 'OFFLINE — COULD NOT JOIN THE ROOM. CHECK YOUR CONNECTION AND TRY AGAIN.';
  return net.pvp ? 'OFFLINE — THE DUEL ENDED. YOUR SOLO SAGA IS UNCHANGED.' : 'OFFLINE — THE RAID ENDED. YOU CAN PLAY SOLO UNTIL YOU RECONNECT.';
}
function hostContinueNote() {
  if (!net.pvp) return 'OFFLINE — CONNECTION LOST. THE RAID CONTINUES ON THIS DEVICE.';
  const mode = pvpModeId() === '1v1' ? 'DUEL' : 'MATCH';
  return `OFFLINE — CONNECTION LOST. THE ${mode} CONTINUES ON THIS DEVICE.`;
}
function onBrowserOffline() {
  browserOffline = true;
  offlineMessage = OFFLINE_NOTE;
  if (net.mode === 'guest' && game.state !== 'menu') {
    offlineMessage = guestOfflineMessage();
    goToMenu('', '');
  } else if (net.mode === 'host' && game.state !== 'playing' && game.state !== 'paused') {
    offlineMessage = 'OFFLINE — THE ROOM CLOSED. YOU CAN PLAY SOLO UNTIL YOU RECONNECT.';
    goToMenu('', '');
  } else if (net.mode === 'host' && (game.state === 'playing' || game.state === 'paused')) {
    offlineMessage = hostContinueNote();
  }
  renderGameNotice();
}
function onBrowserOnline() {
  if (!browserOffline) return;
  browserOffline = false;
  offlineMessage = OFFLINE_NOTE;
  refreshPresence();
  if (typeof refreshSharedBoard === 'function') refreshSharedBoard();
  flashGameNotice('BACK ONLINE.', 'ok', 2600);
}
function setLobbyStatus(msg, kind) {
  lobbyStatusEl.textContent = msg || '';
  lobbyStatusEl.classList.toggle('ok', kind === 'ok');
  lobbyStatusEl.classList.toggle('err', kind === 'err');
}
function nameErrorEl(el) {
  if (el === lobbyNameEl) return document.getElementById('lobbyNameError');
  return document.getElementById('menuNameError');
}
function setNameError(el, on) {
  if (!el) return;
  el.classList.toggle('invalid', !!on);
  el.setAttribute('aria-invalid', on ? 'true' : 'false');
  if (el === menuNameEl && menuEl) menuEl.classList.toggle('name-err', !!on);
  const msg = nameErrorEl(el);
  if (msg) {
    msg.textContent = on ? NAME_REJECT_MSG : '';
    msg.classList.toggle('show', !!on);
  }
}
// True while a name must be fixed before play: an old saved name failed the
// filter, or the name field on the main page holds a refused name.
function namePickNeeded() {
  return nameMustPick || !!(menuNameEl && menuNameEl.classList.contains('invalid'));
}
function promptForName() {
  if (game.state !== 'menu') goToMenu(NAME_REJECT_MSG, 'err');
  if (menuNameEl) {
    setNameError(menuNameEl, true);
    try { menuNameEl.focus(); } catch (err) { /* ignore */ }
  }
}
function syncOneNameInput(el, nm, ph, locked) {
  el.placeholder = ph;
  if (locked) { el.value = nm; return; }
  // A refused draft stays in its field so the player can edit it.
  if (document.activeElement !== el && !el.classList.contains('invalid')) el.value = nm;
}
function syncNameInputs() {
  const lp = getLocalPlayer();
  const nm = save.name || '';
  const ph = lp && lp.isLocal ? defaultPlayerName(lp.slot, lp.classId) : defaultPlayerName(0, save.class);
  const locked = discordLocked();
  for (const el of NAME_FIELDS) syncOneNameInput(el, nm, ph, locked);
  if (nameMustPick && menuNameEl) setNameError(menuNameEl, true);
}
/** True when a typed name and its cleaned form both pass the name filter. */
function nameDraftAllowed(raw) {
  return nameAllowed(raw) && nameAllowed(cleanPlayerName(raw));
}
// Check the name as it is typed. A valid draft clears the message; the name is
// saved on blur or Enter (change), so a refused word never leaves a partial
// version of itself in the save.
function checkNameInput(el) {
  if (!el) return false;
  if (discordLocked()) return true;
  const ok = nameDraftAllowed(el.value);
  setNameError(el, !ok);
  return ok;
}
/** Clear the name error on every name field and sync the other fields. */
function syncNameFields(nm, el) {
  for (const field of NAME_FIELDS) {
    setNameError(field, false);
    if (field !== el && document.activeElement !== field) field.value = nm;
  }
}
/** Update the guest's own lobby roster row (name, class, colour) and redraw it. */
function updateGuestRoster(props, alwaysRender) {
  const list = Array.isArray(game.lobbyRoster) ? game.lobbyRoster : [];
  if (!list.length) {
    if (alwaysRender) renderLobby(list, false);
    return;
  }
  game.lobbyRoster = list.map(r => r.id === net.myId ? Object.assign({}, r, props) : r);
  if (alwaysRender || game.state === 'lobby') renderLobby(game.lobbyRoster, false);
}
/** Apply a confirmed name to the local player and tell the room about it. */
function applyLocalName(lp, nm) {
  // An empty field uses the default name (the class name).
  lp.name = nm || defaultPlayerName(lp.slot, lp.classId);
  if (net.mode === 'guest') {
    if (net.conn && net.conn.open) sendGuest({ t: 'name', name: nm });
    updateGuestRoster({ name: lp.name }, false);
  } else if (game.state === 'lobby') {
    game.lobbyRoster = rosterOf();
    renderLobby(game.lobbyRoster, true);
  }
  hudCache.name = ''; hudCache.party = '';
  if (net.mode === 'host') hostSendSnapshot();
  if (game.state === 'playing' || game.state === 'paused') syncHud();
}
function setSavedName(raw, el) {
  if (discordLocked()) { syncNameInputs(); return false; }
  const nm = cleanPlayerName(raw);
  if (!nameDraftAllowed(raw)) {
    // Refuse the name. Keep the typed text and the focus so it can be edited;
    // the saved name, class and other choices stay as they were.
    const field = el || menuNameEl;
    setNameError(field, true);
    if (field && document.activeElement !== field) { try { field.focus(); } catch (err) { /* ignore */ } }
    return false;
  }
  nameMustPick = false;
  syncNameFields(nm, el);
  save.name = nm;
  writeSave();
  const lp = getLocalPlayer();
  if (lp && lp.isLocal) applyLocalName(lp, nm);
  syncNameInputs();
  return true;
}

/* ---- Discord sign-in: verified name lock, save link and sign-out ---- */
function discordLocked() {
  return !!(save && save.discordId && save.name && readDiscordToken());
}
function discordDisplayName(username) {
  const text = String(username == null ? '' : username).trim();
  const nm = cleanPlayerName(text);
  if (!nm || !nameAllowed(text) || !nameAllowed(nm)) return '';
  return nm;
}
function setDiscordStatus(text, kind) {
  for (const el of DISCORD_STATUS_ELS) {
    el.textContent = text || '';
    el.classList.toggle('show', !!text);
    el.classList.toggle('ok', kind === 'ok');
    el.classList.toggle('err', kind === 'err');
  }
}
function discordConfigured() {
  const DA = typeof IB !== 'undefined' ? IB.DiscordAuth : null;
  return !!(DA && typeof DA.isConfigured === 'function' && DA.isConfigured());
}
function syncDiscordButton(btn, configured, locked) {
  btn.classList.toggle('hidden', !configured || locked);
  btn.disabled = locked || !configured;
}
function syncDiscordField(field, locked) {
  field.readOnly = locked;
  field.classList.toggle('discord-locked-input', locked);
  field.setAttribute('aria-readonly', locked ? 'true' : 'false');
  field.title = locked ? 'Name from Discord · locked' : '';
  if (locked) field.value = save.name;
}
function syncSignInPrompts() {
  const boardPrompt = signInPromptShown('leaderboard') && !!game.boardOpen;
  if (lbSignInPrompt) lbSignInPrompt.classList.toggle('hidden', !boardPrompt);
  const endPrompt = endScreenCanPost(game.endInfo, net.mode) && signInPromptShown('end');
  if (endSignInPrompt) endSignInPrompt.classList.toggle('hidden', !endPrompt);
  const configured = discordConfigured();
  for (const btn of PROMPT_SIGNIN_BTNS) syncDiscordButton(btn, configured, false);
}
function syncDiscordUi() {
  const locked = discordLocked();
  const configured = discordConfigured();
  for (const btn of DISCORD_SIGNIN_BTNS) syncDiscordButton(btn, configured, locked);
  for (const el of DISCORD_LOCK_ELS) el.classList.toggle('hidden', !locked);
  for (const field of NAME_FIELDS) syncDiscordField(field, locked);
  if (menuEl) menuEl.classList.toggle('discord-locked-state', locked);
  if (typeof syncSignInPrompts === 'function') syncSignInPrompts();
}
function validDiscordUser(user) {
  if (!user || typeof user !== 'object') return null;
  const id = Core.cleanDiscordId(user.id);
  const nm = discordDisplayName(user.username);
  const token = typeof user.token === 'string' ? user.token : '';
  if (!id || !nm || token.length > 1200 || !DISCORD_TOKEN_RE.test(token) || !discordTokenFresh(token)) return null;
  return { id, nm, token };
}
function applyLinkedNameLocal(nm) {
  const lp = getLocalPlayer();
  if (lp && lp.isLocal) applyLocalName(lp, nm);
}
function applyDiscordSignIn(user) {
  const info = validDiscordUser(user);
  if (!info) return false;
  discordSessionRefused = false;
  endRunSignInPrompt = false;
  if (!writeDiscordToken(info.token)) {
    setDiscordStatus('Could not save the Discord session on this device. Free name entry still works.', 'err');
    return false;
  }
  save.discordId = info.id;
  save.name = info.nm;
  nameMustPick = false;
  if (menuEl) menuEl.classList.remove('name-err');
  for (const field of NAME_FIELDS) setNameError(field, false);
  if (typeof writeSave === 'function') writeSave();
  applyLinkedNameLocal(info.nm);
  syncNameInputs();
  syncDiscordUi();
  submitPendingEndRun();
  return true;
}
function signOutDiscord() {
  if (!save || !save.discordId) return false;
  discordSessionRefused = false;
  endRunSignInPrompt = false;
  pendingEndRun = null;
  save.discordId = '';
  writeStoredPendingRun(null);
  writeDiscordToken('');
  if (typeof writeSave === 'function') writeSave();
  syncNameInputs();
  syncDiscordUi();
  setDiscordStatus('Signed out. Pick any free name.', 'ok');
  return true;
}

/* ---- class pickers: title screen, pause menu, lobby and join picker ---- */
let pendingJoinCode = null, pendingJoinClass = null, pendingJoinFromModes = false;
const MENU_CLASS_ORDER = [
  { id: 'halvar', role: 'SWORD', note: 'Balanced blade, wide sweep' },
  { id: 'astrid', role: 'SPEAR', note: 'Long reach, piercing thrust' },
  { id: 'sigrun', role: 'DOUBLE AXE', note: 'Heavy arcs, staggers foes' },
  { id: 'bjorn', role: 'FISTS', note: 'Fast jabs, counter blows' }
];
function menuClassCardsHtml(onId) {
  return MENU_CLASS_ORDER.map(entry => {
    const c = CLASS_BY_ID[entry.id];
    if (!c) return '';
    const on = c.id === onId;
    return `<button class="class-card menu-class-card${on ? ' on' : ''}" type="button" role="radio" aria-checked="${on ? 'true' : 'false'}" data-class="${c.id}" title="${escapeHtml(entry.role + ' · ' + entry.note)}">` +
      `<span class="class-portrait"><img src="assets/classes/${c.id}.png" alt="" draggable="false"></span>` +
      `<span class="class-info">` +
      `<span class="class-name">${escapeHtml(c.name)}</span>` +
      `<span class="class-role">${escapeHtml(entry.role)}</span>` +
      `<span class="class-desc">${escapeHtml(entry.note)}</span>` +
      `</span></button>`;
  }).join('');
}
function classCardsHtml(onId) {
  return CLASSES.map(c => {
    const w = WEAPONS[c.weapon] || WEAPONS.unarmed;
    const on = c.id === onId;
    return `<button class="class-card${on ? ' on' : ''}" type="button" role="radio" aria-checked="${on ? 'true' : 'false'}" data-class="${c.id}" title="${escapeHtml(c.desc)}">` +
      `<span class="class-portrait"><img src="assets/classes/${c.id}.png" alt="" draggable="false"></span>` +
      `<span class="class-info">` +
      `<span class="class-name">${escapeHtml(c.name)}</span>` +
      `<span class="class-role">${escapeHtml(w.label)} · ${escapeHtml(c.role)}</span>` +
      `<span class="class-desc">${escapeHtml(c.desc)}</span>` +
      `</span></button>`;
  }).join('');
}
function fillClassCards(el, onId) {
  if (!el) return;
  if (typeof classCardsEl !== 'undefined' && el === classCardsEl) { el.innerHTML = menuClassCardsHtml(onId); return; }
  el.innerHTML = classCardsHtml(onId);
}
function syncClassCardsIn(el, onId) {
  if (!el) return;
  for (const card of el.querySelectorAll('.class-card')) {
    const hit = card.getAttribute('data-class') === onId;
    card.classList.toggle('on', hit);
    card.setAttribute('aria-checked', hit ? 'true' : 'false');
  }
}
function classLockLabel(locked) {
  return locked ? 'VIKING LOCKED FOR THIS RUN · END THE RUN TO CHANGE' : '1 · CHOOSE YOUR CLASS';
}
function classCardLockTitle(cls, locked) {
  if (locked) return (cls ? cls.desc + ' ' : '') + 'Locked for this run. End the run to change Viking.';
  return cls ? cls.desc : '';
}
/** Lock or unlock the title-screen class picker for the current run. */
function syncClassLock() {
  const locked = hasRunInProgress();
  if (classPickEl) classPickEl.classList.toggle('locked', locked);
  if (classPickLabel) classPickLabel.textContent = classLockLabel(locked);
  if (!classCardsEl) return;
  for (const card of classCardsEl.querySelectorAll('.class-card')) {
    const cls = CLASS_BY_ID[card.getAttribute('data-class')];
    card.disabled = locked;
    card.setAttribute('aria-disabled', locked ? 'true' : 'false');
    card.title = classCardLockTitle(cls, locked);
  }
}
function difficultyLockTitleFor(diff, locked) {
  if (!locked) return diff ? diff.desc : '';
  return (diff ? diff.desc + ' ' : '') + 'Locked until the run ends. End the run to change difficulty.';
}
/** Lock or unlock the title-screen difficulty picker while a run is in progress. */
function syncDifficultyLock() {
  const locked = difficultyLocked();
  if (diffPickEl) diffPickEl.classList.toggle('locked', locked);
  if (diffPickLabelEl) diffPickLabelEl.textContent = '2 · CHOOSE YOUR DIFFICULTY';
  if (diffDescEl) diffDescEl.classList.toggle('hidden', locked);
  if (diffLockNoteEl) diffLockNoteEl.classList.toggle('hidden', !locked);
  if (!diffButtonsEl) return;
  for (const el of diffButtonsEl.querySelectorAll('.diff-btn')) {
    const diff = DIFFICULTY_BY_ID[el.getAttribute('data-diff')];
    el.disabled = locked;
    el.setAttribute('aria-disabled', locked ? 'true' : 'false');
    el.title = difficultyLockTitleFor(diff, locked);
  }
}
/** Show the main-menu END CURRENT RUN button only while a saved run exists. */
function syncRunControls() {
  const showEnd = game.state === 'menu' && hasRunInProgress();
  if (typeof currentSagaCardEl !== 'undefined' && currentSagaCardEl) currentSagaCardEl.classList.toggle('hidden', !showEnd);
  if (typeof menuNoRunEl !== 'undefined' && menuNoRunEl) menuNoRunEl.classList.toggle('hidden', showEnd);
  if (endRunBtn) endRunBtn.classList.toggle('hidden', !showEnd);
  syncClassLock();
  if (typeof syncDifficultyLock === 'function') syncDifficultyLock();
}
function showEndRunConfirm(on) {
  if (!endRunConfirmEl) return;
  endRunConfirmEl.classList.toggle('hidden', !on);
  if (on) {
    if (endRunNoBtn) { try { endRunNoBtn.focus(); } catch (err) { /* ignore */ } }
  } else if (endRunBtn && !endRunBtn.classList.contains('hidden')) {
    try { endRunBtn.focus(); } catch (err) { /* ignore */ }
  }
}
/** End the saved run from the main menu: clear progress, keep records. */
function focusAfterEndRun() {
  const card = classCardsEl && classCardsEl.querySelector ? classCardsEl.querySelector('.class-card.on') : null;
  const cardShown = !!(card && !card.disabled && card.getBoundingClientRect && card.getBoundingClientRect().width > 0);
  const target = cardShown ? card : soloModeBtn;
  if (target) { try { target.focus(); } catch (err) { /* ignore */ } }
}
function confirmEndRun() {
  if (game.state !== 'menu' || !hasRunInProgress()) { showEndRunConfirm(false); return; }
  showEndRunConfirm(false);
  const finish = () => {
    // Leaderboard, best score, name, difficulty and boon history stay untouched.
    resetSagaProgress();
    refreshBestLabels();
    syncSecondaryClassPickers();
    setMenuStatus('Current run ended. Pick a Viking and start fresh.', 'ok');
    if (typeof focusAfterEndRun === 'function') focusAfterEndRun();
  };
  if (typeof withSoloRunLock === 'function') withSoloRunLock(finish);
  else finish();
}
function renderClassCards() {
  fillClassCards(classCardsEl, save.class || 'bjorn');
  fillClassCards(lobbyClassCardsEl, save.class || 'bjorn');
  fillClassCards(joinClassCardsEl, pendingJoinClass);
  syncClassLock();
}
function syncSecondaryClassPickers() {
  const lp = getLocalPlayer();
  syncClassCardsIn(classCardsEl, save.class || 'bjorn');
  syncClassCardsIn(lobbyClassCardsEl, (game.state === 'lobby' && lp && lp.isLocal) ? lp.classId : (save.class || 'bjorn'));
  syncClassCardsIn(joinClassCardsEl, pendingJoinClass);
}
function setSavedClass(id) {
  const cls = CLASS_BY_ID[id];
  if (!cls || !canChangeClass(game.state, hasRunInProgress())) return;
  save.class = cls.id;
  writeSave();
  syncSecondaryClassPickers();
  syncNameInputs();
  if (typeof updateMenuSagaText === 'function') updateMenuSagaText();
}
function syncDifficultyPicker() {
  if (typeof syncDifficultyLock === 'function') syncDifficultyLock();
  if (!diffButtonsEl) return;
  const on = difficultyFor(save.difficulty).id;
  for (const el of diffButtonsEl.querySelectorAll('.diff-btn')) {
    const hit = el.getAttribute('data-diff') === on;
    el.classList.toggle('on', hit);
    el.setAttribute('aria-checked', hit ? 'true' : 'false');
  }
  if (diffDescEl) diffDescEl.textContent = difficultyFor(on).desc;
}
function setSavedDifficulty(id) {
  const diff = DIFFICULTY_BY_ID[id];
  if (!diff || !canChangeDifficulty(game.state, difficultyLocked())) return;
  save.difficulty = diff.id;
  writeSave();
  if (net.mode === 'solo' || net.mode === 'host') game.difficulty = diff.id;
  syncDifficultyPicker();
  if (net.mode === 'host' && game.state === 'lobby' && typeof renderLobby === 'function') {
    renderLobby(game.lobbyRoster, true);
    if (typeof hostSendSnapshot === 'function') hostSendSnapshot();
  }
}
/** Send a lobby class pick and refresh the roster on the guest or the host. */
function publishLobbyClass(cls, lp) {
  if (net.mode === 'guest') {
    if (net.conn && net.conn.open) sendGuest({ t: 'class', cl: cls.id, name: lp ? lp.name : '' });
    updateGuestRoster(lp ? { cl: cls.id, color: lp.color, name: lp.name } : {}, true);
  } else {
    game.lobbyRoster = rosterOf();
    renderLobby(game.lobbyRoster, true);
    if (net.mode === 'host') hostSendSnapshot();
  }
}
  // Class picker in the co-op lobby: host updates the roster, guest tells the host.
function pickLobbyClass(id) {
  const cls = CLASS_BY_ID[id];
  if (!cls || game.state !== 'lobby') return;
  // A duel or unstarted co-op lobby never overwrites the Viking of a saved
  // solo run in progress; the raid class only saves once the raid begins.
  if (!hasRunInProgress()) { save.class = cls.id; writeSave(); }
  const lp = getLocalPlayer();
  if (lp && lp.isLocal) applyClassToPlayer(lp, cls, true);
  publishLobbyClass(cls, lp);
  hudCache.name = ''; hudCache.party = ''; hudCache.boons = '';
  syncNameInputs();
}

function restoreMenuButtons() {
  startBtn.disabled = false; multiplayerBtn.disabled = false;
  if (modeJoinBtn) modeJoinBtn.disabled = false;
  if (modeJoinCodeEl) modeJoinCodeEl.disabled = false;
}

function openMultiplayer() {
  if (game.state !== 'menu') return;
  hideAllOverlays();
  multiplayerEl.classList.remove('hidden');
  game.state = 'modes';
  setMenuStatus('', '');
  setModeStatus('', '');
  focusEl(mode1v1Btn);
}
function closeMultiplayer() {
  if (game.state !== 'modes') return;
  hideAllOverlays();
  setModeStatus('', '');
  menuEl.classList.remove('hidden');
  game.state = 'menu';
  restoreMenuButtons();
  syncNameInputs();
  syncSecondaryClassPickers();
  focusEl(multiplayerBtn);
}
function onMultiplayerModeClick(e) {
  const card = e.target && e.target.closest ? e.target.closest('.mode-card') : null;
  if (!card || game.state !== 'modes') return;
  const mode = card.getAttribute('data-mode');
  if (mode === 'pve') hostOpen();
  else if (PVP_MODES[mode]) pvpOpen(mode);
}

function hideAllOverlays() {
  try {
    hideSettingsPanel();
    sagaEl.classList.add('hidden');
    closeSynergiesWindow();
  } catch (err) { /* helper or overlay not present in a stripped test sandbox */ }
  menuEl.classList.add('hidden');
  if (typeof multiplayerEl !== 'undefined') multiplayerEl.classList.add('hidden');
  if (endRunConfirmEl) endRunConfirmEl.classList.add('hidden');
  endEl.classList.add('hidden');
  if (duelEndEl) duelEndEl.classList.add('hidden');
  pauseEl.classList.add('hidden');
  lobbyEl.classList.add('hidden');
  upgradeEl.classList.add('hidden');
  if (lbEl) lbEl.classList.add('hidden');
  if (joinPickEl) joinPickEl.classList.add('hidden');
  const pauseCard = pauseEl.querySelector('.pause-card');
  if (pauseCard) pauseCard.classList.remove('guest', 'local-pause');
  if (quitBtn) setBtnText(quitBtn, quitBtnLabel, 'QUIT RUN');
  renderGameNotice();
}
function controlsIntroOpen() {
  return !!(controlsIntroEl && !controlsIntroEl.classList.contains('hidden'));
}
function markControlsSeen() {
  if (save.controlsShown) return;
  save.controlsShown = true;
  writeSave();
}
function restoreDialogFocusSoon(back) {
  // Closing a dialog from a keydown can move focus to BODY after the handler
  // because the focused button becomes hidden. Put focus back on the trigger
  // on the next task, but only if nothing else took focus meanwhile.
  if (!back || typeof setTimeout !== 'function') return;
  setTimeout(function () {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    if (!active || active === document.body) { try { back.focus(); } catch (err) { /* ignore */ } }
  }, 0);
}
function hideControlsIntro(mark) {
  if (!controlsIntroEl) return;
  const back = controlsIntroEl._ibReturnFocus;
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  const inside = !!(active && controlsIntroEl.contains(active));
  controlsIntroEl.classList.add('hidden');
  controlsIntroEl._ibReturnFocus = null;
  if (mark) markControlsSeen();
  if (inside && back) {
    try { back.focus(); } catch (err) { /* ignore */ }
    if (typeof restoreDialogFocusSoon === 'function') restoreDialogFocusSoon(back);
  }
}
function showControlsIntroIfNeeded() {
  if (!controlsIntroEl || save.controlsShown) return false;
  controlsIntroEl._ibReturnFocus = (typeof soloModeBtn !== 'undefined' && soloModeBtn) ? soloModeBtn : null;
  controlsIntroEl.classList.remove('hidden');
  if (controlsDismissBtn) { try { controlsDismissBtn.focus(); } catch (err) { /* ignore */ } }
  return true;
}
function onControlsDismissClick() { hideControlsIntro(true); }
function openHowToFight() {
  if (!controlsIntroEl) return;
  controlsIntroEl._ibReturnFocus = (typeof howToFightBtn !== 'undefined' && howToFightBtn) ? howToFightBtn : null;
  controlsIntroEl.classList.remove('hidden');
  if (controlsDismissBtn) { try { controlsDismissBtn.focus(); } catch (err) { /* ignore */ } }
}
function onMenuBackClick() {
  if (game.state !== 'menu' || !menuMode) return;
  menuMode = '';
  if (typeof updateMenuSagaText === 'function') updateMenuSagaText();
  syncMenuModeUi();
  setMenuStatus('', '');
  focusEl(soloModeBtn);
}
function focusMenuSetupStart() {
  const target = classCardsEl && classCardsEl.querySelector ? classCardsEl.querySelector('.class-card.on:not([disabled])') : null;
  const fallback = target || menuBackBtn;
  if (fallback) { try { fallback.focus(); } catch (err) { /* ignore */ } }
}
function onMenuModeClick(e) {
  const card = e.target && e.target.closest ? e.target.closest('[data-menu-mode]') : null;
  if (!card || game.state !== 'menu') return;
  const mode = card.getAttribute('data-menu-mode');
  if (mode !== 'solo' && mode !== 'multiplayer') return;
  menuMode = mode;
  syncMenuModeUi();
  setMenuStatus('', '');
  if (typeof focusMenuSetupStart === 'function') focusMenuSetupStart();
}
function selectMenuModeCard(card) {
  if (!card) return;
  onMenuModeClick({ target: { closest: () => card } });
}
function setModeBtn(el, on) {
  if (!el) return;
  el.classList.toggle('on', on);
  el.setAttribute('aria-checked', on ? 'true' : 'false');
}
function menuModeHintText(mode) {
  if (mode === 'multiplayer') return 'Class and difficulty chosen. Press MULTIPLAYER to choose a room mode.';
  if (mode === 'solo') return 'Class and difficulty chosen. Press BEGIN THE SAGA to begin the saga.';
  return 'Choose SOLO SAGA or MULTIPLAYER first.';
}
function menuPressHintText(mode) {
  if (mode) return 'ESC TO GO BACK · CLASS AND DIFFICULTY ARE SAVED ON THIS DEVICE';
  return 'CHOOSE A MODE TO BEGIN';
}
function menuSetupCopy(mode) {
  return mode === 'multiplayer' ? ['MULTIPLAYER', 'CHOOSE YOUR VIKING'] : ['SOLO SAGA', 'FORGE YOUR VIKING'];
}
function applyMenuSetupCopy(mode) {
  const copy = menuSetupCopy(mode);
  if (menuSetupKickerEl) menuSetupKickerEl.textContent = copy[0];
  if (menuSetupTitleEl) menuSetupTitleEl.textContent = copy[1];
  if (typeof startBtnLabel !== 'undefined' && startBtnLabel && startBtnLabel.textContent === 'PLAY SOLO') startBtnLabel.textContent = 'BEGIN THE SAGA';
}
function applyMenuModeClass(mode) {
  if (typeof menuEl === 'undefined' || !menuEl) return;
  menuEl.classList.toggle('menu-mode-on', !!mode);
}
function replayBoxVisible(mode) {
  return mode === 'solo' && Math.min(save.highestBoss || 0, BOSS_COUNT) > 0;
}
function syncMenuModeUi() {
  const mode = menuMode;
  if (menuSetupEl) menuSetupEl.classList.toggle('hidden', !mode);
  setModeBtn(soloModeBtn, mode === 'solo');
  setModeBtn(multiModeBtn, mode === 'multiplayer');
  if (startBtn) startBtn.classList.toggle('hidden', mode !== 'solo');
  if (multiplayerBtn) multiplayerBtn.classList.toggle('hidden', !mode);
  if (replayBoxEl) replayBoxEl.classList.toggle('hidden', !replayBoxVisible(mode));
  if (menuModeHintEl) menuModeHintEl.textContent = menuModeHintText(mode);
  if (pressHintEl) pressHintEl.textContent = menuPressHintText(mode);
  applyMenuModeClass(mode);
  applyMenuSetupCopy(mode);
}
function showMenu() {
  menuMode = '';
  game.boardOpen = null; game.boardHighlight = null;
  hideAllOverlays();
  menuEl.classList.remove('hidden');
  hud.classList.remove('show');
  hud.setAttribute('aria-hidden', 'true');
  touchUI.classList.add('hidden');
  game.state = 'menu';
  refreshPresence();
  syncRunControls();
  syncNameInputs();
  syncSecondaryClassPickers();
  syncDifficultyPicker();
  syncMenuModeUi();
  showControlsIntroIfNeeded();
  renderGameNotice();
}
function menuSagaShortNext() {
  if (save.highestBoss >= BOSS_COUNT) return `ALL ${BOSS_COUNT} BOSSES SLAIN`;
  const nb = BOSSES[Math.min(BOSS_COUNT - 1, save.highestBoss)];
  const first = String(nb.name || '').split(' ')[0];
  return `NEXT: BOSS ${save.highestBoss + 1} OF ${BOSS_COUNT} · ${first}`;
}
function menuSagaArenaLabel() {
  if (save.highestBoss >= BOSS_COUNT) return '';
  const nb = BOSSES[Math.min(BOSS_COUNT - 1, save.highestBoss)];
  return ARENAS[nb.arena] ? 'ARENA: ' + ARENAS[nb.arena].name : '';
}
function menuSagaBuildCopy(short) {
  const n = save.upgrades.length;
  const cls = classFor(save.class).name;
  const diff = difficultyFor(save.difficulty).label;
  let boons = 'NO BOONS CARRIED YET';
  if (n) boons = `${n} BOON${n === 1 ? '' : 'S'} CARRIED`;
  if (short) boons = n ? `${n} BOON${n === 1 ? '' : 'S'}` : 'NO BOONS';
  return `${cls} · ${diff} · ${boons}`;
}
function menuSagaProgressText() {
  if (save.highestBoss >= BOSS_COUNT) {
    menuProgressEl.textContent = `ALL ${BOSS_COUNT} BOSSES SLAIN · CYCLE ${save.cycle + 1} AWAITS`;
    return;
  }
  const nb = BOSSES[Math.min(BOSS_COUNT - 1, save.highestBoss)];
  menuProgressEl.textContent = `NEXT: BOSS ${save.highestBoss + 1} OF ${BOSS_COUNT} · ${nb.name}`;
}
function updateMenuSagaText() {
  // Main-menu saga summary: cycle, highest saga, next boss/arena, build and boons.
  const cycleText = 'CYCLE ' + save.cycle;
  if (menuCycleEl) menuCycleEl.textContent = cycleText;
  if (menuCycleIdleEl) menuCycleIdleEl.textContent = cycleText;
  if (menuProgressEl) menuSagaProgressText();
  if (menuProgressShortEl) menuProgressShortEl.textContent = menuSagaShortNext();
  if (menuBoonsEl) menuBoonsEl.textContent = menuSagaBuildCopy(false);
  if (menuBoonsShortEl) menuBoonsShortEl.textContent = menuSagaBuildCopy(true);
  if (menuProgressEl) menuProgressEl.title = menuSagaArenaLabel();
}
function updatePracticeChips() {
  if (!practiceRowEl) return;
  const beaten = Math.min(save.highestBoss, BOSS_COUNT);
  practiceRowEl.classList.toggle('hidden', beaten <= 0);
  if (practiceChipsEl) {
    practiceChipsEl.innerHTML = beaten > 0 ? BOSSES.slice(0, beaten).map((b, i) =>
      `<button class="practice-chip" type="button" data-practice="${i}" title="Replay: ${escapeHtml(b.name)}">${i + 1} · ${escapeHtml(b.name.replace(/^THE\s+/i, '').split(' ')[0])}</button>`).join('') : '';
  }
}
function refreshBestLabels() {
  const bestText = 'HIGHEST SAGA: ' + formatScore(game.best);
  if (menuBestEl) menuBestEl.textContent = bestText;
  if (menuBestIdleEl) menuBestIdleEl.textContent = bestText;
  bestNumEl.textContent = formatScore(game.best);
  updateMenuSagaText();
  if (startBtn) {
    setBtnText(startBtn, startBtnLabel, save.highestBoss >= BOSS_COUNT ? `BEGIN CYCLE ${save.cycle + 1}` : ((hasRunInProgress() || save.highestBoss > 0) ? 'CONTINUE THE SAGA' : 'PLAY SOLO'));
  }
  syncRunControls();
  updatePracticeChips();
  syncMenuModeUi();
}
function setTouchVisible(on) {
  const show = !!(on && isTouch);
  touchUI.classList.toggle('hidden', !show);
  touchUI.setAttribute('aria-hidden', show ? 'false' : 'true');
}
function touchControlsWanted() {
  if (!isTouch || game.state !== 'playing') return false;
  if (settingsPanelOpen() || controlsIntroOpen()) return false;
  if (!pauseEl.classList.contains('hidden') || !sagaEl.classList.contains('hidden')) return false;
  return true;
}
function syncTouchControlsVisibility() {
  if (!isTouch) return;
  const show = touchControlsWanted();
  if (show === !touchUI.classList.contains('hidden')) return;
  setTouchVisible(show);
}

/* Keep two open tabs from overwriting each other's saved name, Viking, difficulty,
   volume or saga progress. Storage events come from the other tab only. */
function refreshStorageFx() {
  if (typeof reflectBloodToggle === 'function') reflectBloodToggle();
  if (typeof reflectCrtOverlay === 'function') reflectCrtOverlay();
  if (typeof reflectFringeOverlay === 'function') reflectFringeOverlay();
  if (typeof reflectGlassWarp === 'function') reflectGlassWarp();
  if (typeof reflectBloom === 'function') reflectBloom();
}
function applyExternalSaveLive(s) {
  save.musicVol = s.musicVol; save.sfxVol = s.sfxVol; save.blood = s.blood;
  save.crt = s.crt !== false; save.fringe = s.fringe !== false;
  save.glass = s.glass !== false; save.bloom = s.bloom !== false;
  if (typeof Sound !== 'undefined' && Sound && typeof Sound.setVolumes === 'function') Sound.setVolumes(save.musicVol, save.sfxVol);
  if (typeof refreshStorageFx === 'function') refreshStorageFx();
}
function refreshMenuAfterStorageSync() {
  if (typeof refreshStorageFx === 'function') refreshStorageFx();
  if (typeof Sound !== 'undefined' && Sound && typeof Sound.setVolumes === 'function') Sound.setVolumes(save.musicVol, save.sfxVol);
  syncDifficultyPicker();
  syncNameInputs();
  if (typeof syncDiscordUi === 'function') syncDiscordUi();
  syncSecondaryClassPickers();
  refreshBestLabels();
}
function freshSaveAfterClear() {
  const fresh = defaultSave();
  applyParsedSave(save, fresh);
  save.bestScore = loadBest();
  game.best = save.bestScore;
  nameMustPick = false;
  delete save.nameRejected;
  saveDamaged = false; saveFuture = false; saveFutureProtected = false;
  saveCleared = true;
  refreshMenuAfterStorageSync();
  showSaveDamageWarning();
}
function handleExternalSaveCleared() {
  if (game.state === 'menu') { freshSaveAfterClear(); return; }
  saveCleared = true;
  if (typeof flashGameNotice === 'function') flashGameNotice('SAVED PROGRESS WAS CLEARED IN ANOTHER TAB. THIS RUN CONTINUES; SAVED PROGRESS WILL RESET WHEN IT ENDS.', 'warn', 5200);
}
function applyExternalFutureSave() {
  saveFuture = true; saveFutureProtected = true; saveCleared = false; saveDamaged = false;
  if (game.state === 'menu') showSaveDamageWarning();
}
function applyExternalDamagedSave() {
  // Another tab wrote an unreadable save: reset the menu saga and warn, the
  // same way a damaged save at boot is handled.
  const fresh = defaultSave();
  applyParsedSave(save, fresh);
  save.bestScore = loadBest();
  game.best = Math.max(game.best || 0, save.bestScore);
  nameMustPick = false;
  delete save.nameRejected;
  saveDamaged = true; saveFuture = false; saveFutureProtected = false; saveCleared = false;
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* storage blocked */ }
  showSaveDamageWarning();
  refreshMenuAfterStorageSync();
}
function handleExternalParseFailure() {
  if (game.state === 'menu') applyExternalDamagedSave();
}
function readFutureSaveBackup() {
  try {
    const raw = localStorage.getItem(FUTURE_SAVE_KEY);
    if (!raw) return false;
    const res = Core.parseSaveState(raw, saveParseOpts());
    return !!(res && res.future);
  } catch (e) { return false; }
}
function handleExternalSaveNull() {
  if (readFutureSaveBackup()) { applyExternalFutureSave(); return; }
  handleExternalSaveCleared();
}
function handleExternalSaveValue(raw) {
  if (raw == null) handleExternalSaveNull(); else applyExternalSave(raw);
}
function handleStorageClearEvent() {
  handleExternalSaveCleared();
  if (game.boardOpen) paintSharedBoard();
}
function handleExternalBest(raw) {
  if (raw == null) { save.bestScore = 0; game.best = 0; refreshBestLabels(); return; }
  const b = loadBest();
  if (b > game.best) { game.best = b; refreshBestLabels(); }
}
function applyExternalSave(raw) {
  if (raw == null) { handleExternalSaveNull(); return; }
  const res = Core.parseSaveState(raw, saveParseOpts());
  if (res && res.future) { applyExternalFutureSave(); return; }
  if (!res || !res.value || res.damaged) { handleExternalParseFailure(); return; }
  const s = res.value;
  if (game.state !== 'menu') {
    applyExternalSaveLive(s);
    return;
  }
  applyParsedSave(save, s);
  save.bestScore = Math.max(loadBest(), s.bestScore);
  game.best = Math.max(game.best || 0, save.bestScore);
  nameMustPick = !!s.nameRejected;
  delete save.nameRejected;
  saveDamaged = false; saveFuture = false; saveFutureProtected = false; saveCleared = false;
  showSaveDamageWarning();
  refreshMenuAfterStorageSync();
}
function onStorageSync(e) {
  if (!e) return;
  if (e.key === null) { handleStorageClearEvent(); return; }
  if (e.key === SAVE_KEY) { handleExternalSaveValue(e.newValue); return; }
  if (e.key === 'ironblood.best') { handleExternalBest(e.newValue); return; }
  if (e.key === RUNS_KEY && game.boardOpen) paintSharedBoard();
}
function bindStorageSync() { window.addEventListener('storage', onStorageSync); }

/* ---- lobby / end / party UI ---- */
function setLobbyDifficulty() {
  if (!lobbyDifficultyEl) return;
  if (net.pvp) {
    const mode = pvpModeInfo();
    lobbyDifficultyEl.textContent = (mode.id === '1v1' ? 'DUEL · 1V1' : 'PVP · ' + mode.label) + ' · NO BOONS';
    lobbyDifficultyEl.dataset.diff = 'normal';
  } else {
    const diff = difficultyFor(game.difficulty);
    lobbyDifficultyEl.textContent = 'DIFFICULTY · ' + diff.label;
    lobbyDifficultyEl.dataset.diff = diff.id;
  }
}
function lobbyKickerText() { return net.pvp ? pvpModeInfo().kicker : 'THE WARBAND GATHERS'; }
function lobbyTitleText() { return net.pvp ? pvpModeInfo().title : 'PVE RAID'; }
function lobbyStartText() { return net.pvp ? pvpModeInfo().startLabel : 'BEGIN THE RAID'; }
function lobbyHintHtml() {
  return net.pvp
    ? pvpModeInfo().hint
    : 'Send this link to your friends. Up to 4 Vikings can raid together.<br><span>Each extra Viking adds 65% to boss health.</span>';
}
function rosterTeamTag(slot) {
  if (!net.pvp || pvpModeId() !== '2v2') return '';
  const team = (slot | 0) < 2 ? 0 : 1;
  return `<span class="roster-team team-${team ? 'b' : 'a'}">TEAM ${team ? 'B' : 'A'}</span>`;
}
function rosterRowHtml(r, i) {
  if (!r) return `<div class="roster-row empty"><span class="roster-dot"></span><span>OPEN SLOT</span>${rosterTeamTag(i)}</div>`;
  let tag = '';
  if (i === 0) tag = '<span class="roster-tag host">HOST</span>';
  else if (r.id === net.myId) tag = '<span class="roster-tag">YOU</span>';
  const cls = r.cl ? classFor(r.cl) : null;
  const clsTag = cls ? `<span class="roster-class">${escapeHtml(cls.name)}</span>` : '';
  return `<div class="roster-row"><span class="roster-dot" style="background:${Core.safeColor(r.color, '#d9c49b')}"></span><span class="roster-name">${escapeHtml(r.name)}</span>${clsTag}${rosterTeamTag(r.slot)}${tag}</div>`;
}
function lobbyRosterHtml(list) {
  let html = '';
  for (let i = 0; i < maxPlayers(); i++) html += rosterRowHtml(list.find(x => x.slot === i), i);
  return html;
}
/** Lobby difficulty badge: locked until the run ends while a saved run is mid-cycle. */
function syncLobbyDifficultyLock() {
  if (!lobbyDifficultyEl) return;
  const locked = !net.pvp && difficultyLocked();
  lobbyDifficultyEl.classList.toggle('locked', locked);
  lobbyDifficultyEl.title = locked ? 'Difficulty is locked until the run ends.' : '';
  if (locked) lobbyDifficultyEl.textContent = 'DIFFICULTY · ' + difficultyFor(game.difficulty).label + ' · LOCKED UNTIL THE RUN ENDS';
  else setLobbyDifficulty();
}
function renderLobby(roster, isHost) {
  const list = Array.isArray(roster) ? roster : [];
  lobbyCodeEl.textContent = net.code || '------';
  if (net.code) shareLinkEl.value = shareLinkFor(net.code);
  lobbyCard.classList.toggle('guest', !isHost);
  lobbyCard.classList.toggle('pvp', !!net.pvp);
  lobbyStartBtn.classList.toggle('hidden', !isHost);
  setBtnText(lobbyStartBtn, lobbyStartLabel, lobbyStartText());
  lobbyStartBtn.disabled = !lobbyStartAllowed(isHost, list.length);
  syncLobbyDifficultyLock();
  if (lobbyHintEl) lobbyHintEl.innerHTML = lobbyHintHtml();
  lobbyRosterEl.innerHTML = lobbyRosterHtml(list);
  syncSecondaryClassPickers();
  syncNameInputs();
}
function showLobby(roster, isHost) {
  hideAllOverlays();
  lobbyEl.classList.remove('hidden');
  hud.classList.remove('show');
  hud.setAttribute('aria-hidden', 'true');
  touchUI.classList.add('hidden');
  lobbyKicker.textContent = lobbyKickerText();
  lobbyTitle.textContent = lobbyTitleText();
  renderLobby(roster, isHost);
  focusEl(isHost ? copyLinkBtn : lobbyLeaveBtn);
}
function partyHpText(p) {
  const team = pvpTeamFor(p);
  const label = team === null ? '' : `TEAM ${team ? 'B' : 'A'} · `;
  return label + (p.dead ? 'DOWN' : Math.max(0, Math.ceil(finiteOr(p.hp, 0))) + ' HP');
}

function renderPartyList() {
  if (players.length < 2) {
    partyList.classList.add('hidden');
    partyList.innerHTML = '';
    return;
  }
  partyList.classList.remove('hidden');
  let html = '';
  for (const p of players) {
    const pct = Math.max(0, Math.min(100, Math.round(finiteOr(p.hp / p.maxHp * 100, 0))));
    const pcol = Core.safeColor(p.color, '#d9c49b');
    html += `<div class="party-row${p.isLocal ? ' self' : ''}${p.dead ? ' down' : ''}">` +
      `<span class="party-dot" style="background:${pcol}"></span>` +
      `<span class="party-name">${escapeHtml(p.name)}${p.isLocal ? ' (YOU)' : ''}</span>` +
      `<span class="party-hp">${partyHpText(p)}</span>` +
      `<span class="party-bar"><i style="width:${pct}%;background:${p.dead ? '#46372d' : pcol}"></i></span>` +
      `</div>`;
  }
  partyList.innerHTML = html;
}

function boonCountsFor(list) {
  const counts = {};
  for (const id of list) counts[id] = (counts[id] || 0) + 1;
  return counts;
}
function upgradedListFor(lp) {
  return Array.isArray(lp && lp.boonUpgrades) ? lp.boonUpgrades : [];
}
function boonUpgradeEffectText(up, weapon) {
  if (!up) return '';
  return typeof up.desc === 'function' ? up.desc(weapon) : up.desc;
}
function boonTipText(nm, n, eff, up, syn, weapon) {
  const upText = up ? ` · UPGRADED: ${boonUpgradeEffectText(up, weapon)}` : '';
  const synText = syn.length ? ` · SYNERGY: ${syn.join(', ')}` : '';
  return `${nm} ×${n}: ${eff}${upText}${synText}`;
}
/** Compact Saga Plate boon slot: 48px framed icon with stack count and full tooltip. */
function boonSlotHtml(id, n, list, upgraded, weapon) {
  const u = UPGRADE_BY_ID[id];
  if (!u) return '';
  const nm = boonName(u, weapon);
  const baseEff = boonDesc(u, weapon, n);
  const syn = synergyNamesForBoon(list, id);
  const up = upgraded.indexOf(id) !== -1 ? boonUpgradeDef(id) : null;
  const eff = boonUpgradeEffectText(up, weapon) || baseEff;
  const tip = boonTipText(nm, n, eff, up, syn, weapon);
  const cls = 'boon-slot' + (syn.length ? ' synergy-active' : '') + (up ? ' boon-upgraded' : '');
  return `<span class="${cls}" style="--u-col:${u.color}" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}">` +
    `<b class="boon-ico">${boonIconHtml(u, weapon)}</b>` +
    `<i class="boon-count">×${n}</i></span>`;
}
function renderBoons(lp) {
  const list = (lp && lp.upgrades) || [];
  const weapon = (lp && lp.weapon) || WEAPONS.sword;
  const counts = boonCountsFor(list);
  const ids = Object.keys(counts);
  if (!ids.length) { boonsEl.classList.add('hidden'); boonsEl.innerHTML = ''; return; }
  boonsEl.classList.remove('hidden');
  const upgraded = upgradedListFor(lp);
  boonsEl.innerHTML = ids.map(id => boonSlotHtml(id, counts[id], list, upgraded, weapon)).join('');
}

/**
 * Key for the party health list. Changes only when a member, class, HP or
 * down state changes, so the DOM list is rebuilt only then.
 * @returns {string}
 */
function partyKeyOf() { return Core.partyKey(players); }

/**
 * Sync the centre HUD: PvP rival health or the boss health bar/title/trial.
 * Pre-boss stages hide the centre HUD entirely (no wave popup or bar).
 * DOM writes happen only when a cached value changes.
 * @param {object} diff current difficulty entry
 */
function pvpFoePercent(foe) {
  return foe ? Math.max(0, Math.min(100, Math.round(foe.hp / foe.maxHp * 100))) : 0;
}
function pvpFoeKey(foe) {
  if (!foe) return 'pvp:none';
  return `pvp:${foe.netId}:${foe.name}:${foe.hp}:${foe.maxHp}:${foe.dead ? 1 : 0}`;
}
function pvpCentreTrial() {
  const m = pvpModeInfo();
  if (m.id === '2v2') return 'PVP 2V2 · TEAM A LEFT · TEAM B RIGHT · NO FRIENDLY FIRE';
  if (m.id === 'ffa') return 'PVP 1V1V1V1 · LAST VIKING STANDING WINS';
  return 'PVP DUEL 1V1 · BOTH BARS ABOVE · LAST VIKING STANDING WINS';
}
function pvpCentreTitle(foe) {
  const status = foe.dead ? 'DOWN' : `${Math.max(0, Math.ceil(foe.hp))} / ${foe.maxHp} HP`;
  if (pvpModeId() === '1v1') return `PVP DUEL · ${status}`;
  return `PVP ${pvpModeInfo().label} · ${status}`;
}
function pvpFoeFor(lp) {
  let best = null, bd = 1e9;
  for (const t of pvpValidTargets(lp)) {
    const d = Math.hypot(t.x - lp.x, t.y - lp.y);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
function syncPvpCentreExtras() {
  const trialKey = `pvp:${pvpModeId()}:${players.length}`;
  if (hudCache.trial !== trialKey) {
    hudCache.trial = trialKey;
    bossTrialEl.textContent = pvpCentreTrial();
  }
  if (hudCache.boonHint !== '') {
    hudCache.boonHint = '';
    if (boonHintEl) { boonHintEl.classList.add('hidden'); boonHintEl.textContent = ''; }
  }
}
function syncHudCentrePvp() {
  // Centre bar shows the nearest rival's health and name; the left bar is the local fighter.
  showHudCentre();
  const lp = getLocalPlayer();
  const foe = pvpFoeFor(lp);
  const bpct = pvpFoePercent(foe);
  if (hudCache.boss !== bpct) { hudCache.boss = bpct; bossFill.style.width = bpct + '%'; }
  const foeKey = pvpFoeKey(foe) + '|' + pvpModeId();
  if (hudCache.bossName !== foeKey) {
    hudCache.bossName = foeKey;
    bossNameEl.textContent = foe ? foe.name : 'WAITING FOR RIVAL';
    bossTitleEl.textContent = foe ? pvpCentreTitle(foe) : pvpModeInfo().title;
    bossNameEl.classList.remove('rage');
  }
  syncPvpCentreExtras();
}
function bossCentreTitle(b) {
  if (b.state === 'intro') return 'SPAWNING · IMMUNE TO DAMAGE';
  if (b.phase === 2) return 'ENRAGED · ' + b.title;
  return (ARENAS[game.arena] || ARENAS[0]).short + ' · ' + b.title;
}
function bossTrialText() {
  const base = `BOSS ${game.roundIndex + 1} OF ${BOSSES.length} · ` + (game.practice != null ? 'PRACTICE' : `CYCLE ${game.cycle}`);
  return base + (players.length > 1 ? ` · ${players.length} VIKINGS · BOSS HEALTH ×${partyFactorText(players.length)}` : '');
}
function updateBossBoonHint(b) {
  const bs = b.boonScale || boonScaleFor(players);
  const bp = boonScalePct(bs);
  const hintKey = hasBoonScale(bs) ? `${bp.hp}:${bp.dmg}:${bp.speed}` : '';
  if (hudCache.boonHint === hintKey) return;
  hudCache.boonHint = hintKey;
  if (!boonHintEl) return;
  boonHintEl.classList.toggle('hidden', !hintKey);
  boonHintEl.textContent = hintKey ? `BOONS EMPOWER THE BOSS · +${bp.hp}% HEALTH · +${bp.dmg}% DAMAGE · +${bp.speed}% SPEED` : '';
}
function syncHudBossCentre(diff) {
  const bpct = Math.max(0, Math.round(boss.hp / boss.maxHp * 100));
  if (hudCache.boss !== bpct) {
    hudCache.boss = bpct;
    bossFill.style.width = bpct + '%';
  }
  const bossKey = `${boss.name}:${boss.phase}:${game.arena}:${boss.title}:${boss.state === 'intro' ? 'spawn' : 'live'}`;
  if (hudCache.bossName !== bossKey) {
    hudCache.bossName = bossKey;
    bossNameEl.textContent = boss.name;
    bossTitleEl.textContent = bossCentreTitle(boss);
    bossNameEl.classList.toggle('rage', boss.phase === 2);
  }
  const trialKey = `${game.roundIndex}:${boss.maxHp}:${players.length}:${boss.name}:${game.cycle}:${game.arena}:${game.practice}:${diff.id}`;
  if (hudCache.trial !== trialKey) {
    hudCache.trial = trialKey;
    bossTrialEl.textContent = bossTrialText();
  }
  updateBossBoonHint(boss);
}
function syncHudCentreForBoss(diff) {
  if (game.stageActive) {
    // The two pre-boss waves have no popup title and no progress bar. Hide
    // the centre HUD (stage name, wave marker, stage bar, trial line) until
    // the boss arrives; the boss popup and boss bar stay unchanged.
    if (hudCentreEl) hudCentreEl.classList.add('hidden');
    hudCache.bossName = ''; hudCache.trial = ''; hudCache.boonHint = '';
    return;
  }
  if (hudCentreEl && hudCentreEl.classList.contains('hidden')) hudCentreEl.classList.remove('hidden');
  if (boss) syncHudBossCentre(diff);
}
function showHudCentre() {
  if (hudCentreEl) hudCentreEl.classList.remove('hidden');
}

/**
 * Sync the centre HUD: PvP rival health or the boss health bar/title/trial.
 * Pre-boss stages hide the centre HUD entirely (no wave popup or bar).
 * DOM writes happen only when a cached value changes.
 * @param {object} diff current difficulty entry
 */
function syncHudCentre(diff) {
  if (net.pvp) { syncHudCentrePvp(); return; }
  syncHudCentreForBoss(diff);
}

function boonsCacheHit(ups, wid) {
  return !!(hudCache.boons && hudCache.boonsRef === ups && hudCache.boonsLen === ups.length && hudCache.boonsW === wid);
}
function syncHudBoons(lp) {
  const ups = lp.upgrades || [];
  const wid = lp.weapon ? lp.weapon.id : '';
  const buKey = upgradeBuffKey(lp);
  if (boonsCacheHit(ups, wid) && hudCache.boonsUp === buKey) return;
  const boonsKey = ups.join(',') + '|' + wid + '|' + buKey;
  if (hudCache.boons !== boonsKey) {
    hudCache.boons = boonsKey; hudCache.boonsUp = buKey; renderBoons(lp);
    const atkBtn = document.getElementById('axeBtn');
    if (atkBtn && lp.weapon) atkBtn.textContent = lp.weapon.id === 'unarmed' ? 'STRIKE' : lp.weapon.label;
  }
  hudCache.boonsRef = ups; hudCache.boonsLen = ups.length; hudCache.boonsW = wid;
}
function syncHudHealth(lp) {
  const hpPct = Math.max(0, Math.round(lp.hp / lp.maxHp * 100));
  if (hudCache.hp !== hpPct) {
    hudCache.hp = hpPct;
    hpFill.style.width = hpPct + '%';
    hpText.textContent = `${Math.max(0, Math.ceil(lp.hp))} / ${lp.maxHp}`;
    const low = hpPct <= 30;
    if (hudCache.low !== low) { hudCache.low = low; hpBar.classList.toggle('low', low); }
  }
}
function syncHudStamina(lp) {
  const stMax = (IB && IB.STAM_MAX) || 100;
  const stPct = Math.round(Math.max(0, Math.min(1, (lp.stam == null ? stMax : lp.stam) / stMax)) * 200) / 2;
  if (hudCache.stam !== stPct) {
    hudCache.stam = stPct;
    if (stamFill) stamFill.style.width = stPct + '%';
    const stLow = stPct <= 25;
    if (hudCache.stamLow !== stLow) { hudCache.stamLow = stLow; if (stamBar) stamBar.classList.toggle('low', stLow); }
  }
}
function syncHudIdentity(lp) {
  if (hudCache.name && hudCache.idName === lp.name && hudCache.idTitle === lp.title && hudCache.idColor === lp.color && hudCache.idClass === lp.classId) return;
  const nameKey = `${lp.name}|${lp.title}|${lp.color}|${lp.classId}`;
  if (hudCache.name !== nameKey) {
    hudCache.name = nameKey;
    hudPlayerName.textContent = lp.name;
    hudPlayerName.style.color = '#efe2c6';
    hudSub.textContent = lp.title;
  }
  hudCache.idName = lp.name; hudCache.idTitle = lp.title; hudCache.idColor = lp.color; hudCache.idClass = lp.classId;
}
function syncHudParty() {
  const partyKey = players.length > 1 ? partyKeyOf() : '';
  if (partyKey !== hudCache.party) {
    hudCache.party = partyKey;
    renderPartyList();
  }
}
function diffCacheHit(diff, pvp, prac, stage) {
  return !!(hudCache.diff && hudCache.diffId === diff.id && hudCache.diffPvp === pvp && hudCache.diffPrac === prac && hudCache.diffStage === stage);
}
function diffKeyFor(diff, pvp, prac, stage) {
  const p = prac ? 'p' : '', s = stage ? 's' : 'b', v = pvp ? 'pvp' : 'pve';
  return diff.id + '|' + p + '|' + s + '|' + v;
}
function updateDiffText(diff) {
  if (!hudDiffEl) return;
  hudDiffEl.textContent = net.pvp ? pvpModeInfo().label : diff.label;
  hudDiffEl.dataset.diff = net.pvp ? 'normal' : diff.id;
}
function syncHudDifficulty(diff) {
  const pvp = net.pvp ? 1 : 0, prac = game.practice != null ? 1 : 0, stage = game.stageActive ? 1 : 0;
  if (diffCacheHit(diff, pvp, prac, stage)) return;
  const diffKey = diffKeyFor(diff, pvp, prac, stage);
  if (hudCache.diff !== diffKey) {
    hudCache.diff = diffKey;
    updateDiffText(diff);
  }
  hudCache.diffId = diff.id; hudCache.diffPvp = pvp; hudCache.diffPrac = prac; hudCache.diffStage = stage;
}
function cycleCacheHit(c, p, v) {
  return !!(hudCache.cycle && hudCache.cycN === c && hudCache.cycP === p && hudCache.cycPvp === v);
}
function cycleKeyFor(c, p, v) {
  return c + ':' + (p ? game.practice : '') + ':' + (v ? 'pvp' : '');
}
function updateCycleText(p) {
  hudCycleEl.textContent = net.pvp ? 'PVP' : (game.practice != null ? 'PRACTICE' : `CYCLE ${game.cycle}`);
}
function syncHudCycle() {
  const p = game.practice != null ? 1 : 0, v = net.pvp ? 1 : 0;
  if (cycleCacheHit(game.cycle, p, v)) return;
  const key = cycleKeyFor(game.cycle, p, v);
  if (hudCache.cycle !== key) {
    hudCache.cycle = key;
    updateCycleText(p);
  }
  hudCache.cycN = game.cycle; hudCache.cycP = p; hudCache.cycPvp = v;
}
/* Shrink the HUD score just enough to keep 7+ digit totals (and their
   thousands separators) inside the fixed plate at every viewport. */
function scoreFitScale(txt) {
  return Math.min(1, 7.5 / Math.max(1, String(txt == null ? '' : txt).length));
}
function syncHudScores() {
  if (hudCache.score !== game.score) {
    hudCache.score = game.score;
    const txt = formatScore(game.score);
    scoreNumEl.textContent = txt;
    if (scoreNumEl.style && scoreNumEl.style.setProperty) scoreNumEl.style.setProperty('--score-scale', String(scoreFitScale(txt)));
  }
  if (hudCache.best !== game.best) {
    hudCache.best = game.best;
    const btxt = formatScore(game.best);
    bestNumEl.textContent = btxt;
    if (bestNumEl.style && bestNumEl.style.setProperty) bestNumEl.style.setProperty('--best-scale', String(scoreFitScale(btxt)));
  }
  syncHudCycle();
  const mult = comboMult();
  if (hudCache.combo !== game.combo) {
    hudCache.combo = game.combo;
    comboCountEl.textContent = game.combo;
    comboEl.classList.toggle('show', game.combo >= 2);
  }
  if (hudCache.mult !== mult) { hudCache.mult = mult; comboMultEl.textContent = 'x' + mult; }
}
function localChargeCombatText(lp) {
  const chg = IB.Draw && typeof IB.Draw.chargeStateFor === 'function' ? IB.Draw.chargeStateFor(lp, game.time) : null;
  return chg && chg.ready ? 'CHARGE READY · RELEASE' : 'CHARGING';
}
function localCombatStateText(lp) {
  if (!lp) return '';
  if (lp.dead) return 'DOWN';
  if (lp.blockBroken) return 'GUARD BROKEN';
  if (lp.blocking) return 'GUARDING FRONT';
  if (lp.charging) return localChargeCombatText(lp);
  return '';
}
function syncHudCombat(lp) {
  if (!combatStateEl) return;
  const text = localCombatStateText(lp);
  if (hudCache.combat === text) return;
  hudCache.combat = text;
  combatStateEl.textContent = text;
  combatStateEl.classList.toggle('show', !!text);
}
function syncHud() {
  const lp = getLocalPlayer();
  if (!lp) return;
  syncHudBoons(lp);
  syncHudHealth(lp);
  syncHudStamina(lp);
  syncHudIdentity(lp);
  syncHudCombat(lp);
  syncHudParty();
  const diff = difficultyFor(game.difficulty);
  syncHudDifficulty(diff);
  syncHudCentre(diff);
  syncHudScores();
}
function boardRowHtml(r, i) {
  const fb = r.kind === 'players' ? '#d9c49b' : (r.kind === 'env' ? '#8c8377' : '#b5382c');
  const col = Core.safeColor(r.color, fb);
  const pct = Math.round((finiteOr(r.share, 0)) * 100);
  const kindTag = r.kind === 'players' ? 'VIKING' : (r.kind === 'env' ? 'ARENA' : 'BOSS');
  return `<div class="board-row ${r.kind}">` +
    `<span class="board-rank">${i + 1}</span>` +
    `<span class="board-dot" style="background:${col}"></span>` +
    `<span class="board-name">${escapeHtml(r.name)}<em>${kindTag}</em></span>` +
    `<span class="board-bar"><i style="width:${Math.max(2, Math.min(100, pct))}%;background:${col}"></i></span>` +
    `<span class="board-dmg">${formatScore(r.amount)}</span>` +
    `<span class="board-pct">${pct}%</span></div>`;
}
function renderEndBoard(board) {
  if (!endBoardRowsEl) return;
  const rows = (board && board.rows) || [];
  endBoardRowsEl.innerHTML = rows.length ? rows.map(boardRowHtml).join('') : '<div class="board-empty">NO DAMAGE RECORDED</div>';
  if (endBoardTotalEl) endBoardTotalEl.textContent = 'TOTAL ' + formatScore(board ? board.total : 0);
}

/* ---- leaderboard screen: shared online runs plus this device's runs ---- */
function leaderboardDate(at) {
  try {
    return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch (e) { return ''; }
}
/** Name cell of a leaderboard row: WARBAND + party badge for co-op runs. */
function runNameCell(r, party, mine) {
  const badge = mine ? '<em>YOUR RUN</em>' : '';
  if (party.length > 1) {
    return `<span class="lb-name"><span class="lb-name-text">WARBAND</span><em class="lb-party-badge">PARTY OF ${party.length}</em>${badge}</span>`;
  }
  return `<span class="lb-name"><span class="lb-name-text">${escapeHtml(r.name)}</span>${badge}</span>`;
}
/** Class names of a co-op party, in party order (plain text header). */
function runPartyClasses(party) {
  return party.map(m => classFor(m.cls).name).join(' · ');
}
/** Member rows below a co-op leaderboard entry: dot, name, class, own damage. */
function runPartyHtml(party) {
  return '<div class="lb-party">' +
    '<span class="lb-party-tag">ONE PARTY · EACH VIKING\'S DAMAGE</span>' +
    party.map(m => {
      const mc = classFor(m.cls);
      const acc = (PALETTES[mc.palette] || PALETTES[0]).accent;
      return `<span class="lb-party-member">` +
        `<span class="lb-party-name"><i style="background:${Core.safeColor(acc, '#d9c49b')}"></i>${escapeHtml(m.name)}</span>` +
        `<span class="lb-party-cls">${escapeHtml(mc.name)}</span>` +
        `<span class="lb-party-dmg">${formatScore(m.dmg)} DMG</span>` +
        `</span>`;
    }).join('') +
    '</div>';
}
// Solo rows keep the original single line. A co-op row shows the party on
// its own line and lists each Viking with class and own damage below it.
function runRowHtml(r, i, highlightId) {
  const mine = !!highlightId && r.id === highlightId;
  const cls = classFor(r.cls);
  const diff = difficultyFor(r.diff);
  const party = Array.isArray(r.party) ? r.party : [];
  const isParty = party.length > 1;
  const nameCell = runNameCell(r, party, mine);
  const clsCell = isParty ? runPartyClasses(party) : cls.name;
  const partyHtml = isParty ? runPartyHtml(party) : '';
  const mineCls = mine ? ' mine' : '';
  const mineAria = mine ? ' aria-current="true"' : '';
  const clsAttr = isParty ? '' : ` data-cls="${escapeHtml(cls.id)}"`;
  return `<div class="lb-entry${mineCls}" role="listitem"${mineAria}>` +
    `<div class="lb-row">` +
    `<span class="lb-rank">${i + 1}</span>` +
    nameCell +
    `<span class="lb-class"${clsAttr}>${escapeHtml(clsCell)}</span>` +
    `<span class="lb-cycle">${Math.max(1, Math.floor(finiteOr(r.cycle, 1)))}</span>` +
    `<span class="lb-diff" data-diff="${diff.id}">${escapeHtml(diff.label)}</span>` +
    `<span class="lb-score">${formatScore(r.score)}</span>` +
    `<span class="lb-bosses">${Math.max(0, Math.floor(finiteOr(r.bosses, 0)))} / ${BOSS_COUNT}</span>` +
    `<span class="lb-date">${escapeHtml(leaderboardDate(r.at))}</span>` +
    `</div>${partyHtml}</div>`;
}
function runRowChunkHtml(rows, start, end, highlightId) {
  return rows.slice(start, end).map((r, i) => runRowHtml(r, start + i, highlightId)).join('');
}
function renderRunBoard(highlightId, minRows) {
  if (!lbRowsEl) return [];
  const rows = sharedBoardRows();
  if (!rows.length) {
    lbRowsData = []; lbRenderedRows = 0; lbRowHighlight = null;
    lbRowsEl.innerHTML = '<div class="lb-empty">NO RUNS YET. FINISH A RUN TO WRITE YOUR NAME IN THE LEDGER.</div>';
    return rows;
  }
  lbRowsData = rows;
  lbRowHighlight = highlightId || null;
  const keep = Math.min(rows.length, Math.max(LB_ROW_CHUNK, finiteOr(minRows, 0)));
  lbRowsEl.innerHTML = runRowChunkHtml(rows, 0, keep, highlightId);
  lbRenderedRows = keep;
  return rows;
}
function appendLeaderboardRows() {
  if (!lbRowsEl || lbRenderedRows >= lbRowsData.length) return 0;
  const start = lbRenderedRows;
  const end = Math.min(lbRowsData.length, start + LB_ROW_CHUNK);
  lbRowsEl.insertAdjacentHTML('beforeend', runRowChunkHtml(lbRowsData, start, end, lbRowHighlight));
  lbRenderedRows = end;
  return end - start;
}
function onLeaderboardScroll() {
  if (!game.boardOpen || !lbScrollEl || lbRenderedRows >= lbRowsData.length) return;
  if (lbScrollEl.scrollHeight - lbScrollEl.scrollTop - lbScrollEl.clientHeight <= lbScrollEl.clientHeight * 1.5) {
    appendLeaderboardRows();
  }
}
function victoryLedgerHtml(rows) {
  const info = game.endInfo || {};
  const note = Core.leaderboardRunNote(rows, game.boardHighlight, RUNS_MAX);
  const cyc = Math.max(1, Math.floor(finiteOr(info.cycle, finiteOr(save.cycle, 1))));
  return `<b>SAGA COMPLETE</b><span>CYCLE ${cyc} CONQUERED · ALL ${BOSS_COUNT} LORDS BROKEN · FINAL SCORE ${formatScore(info.score || 0)} · ${escapeHtml(note)}</span>`;
}
function renderVictoryLedger(rows, victory) {
  if (!lbVictoryEl) return;
  lbVictoryEl.classList.toggle('hidden', !victory);
  lbVictoryEl.innerHTML = victory ? victoryLedgerHtml(rows) : '';
}
function resetLeaderboardScroll() {
  if (lbScrollEl) lbScrollEl.scrollTop = 0;
}
function openLeaderboard(highlightId, mode) {
  hideAllOverlays();
  game.boardOpen = mode || 'menu';
  game.boardHighlight = highlightId || null;
  const victory = game.boardOpen === 'victory';
  lbEl.classList.remove('hidden');
  hud.classList.remove('show');
  hud.setAttribute('aria-hidden', 'true');
  touchUI.classList.add('hidden');
  syncSignInPrompts();
  const rows = renderRunBoard(game.boardHighlight);
  renderVictoryLedger(rows, victory);
  if (lbSummaryBtn) lbSummaryBtn.classList.toggle('hidden', !victory);
  // The victory ledger's main button is a clear quit option back to the menu.
  if (lbBackBtn) setBtnText(lbBackBtn, lbBackLabel, victory ? 'QUIT TO MAIN MENU' : 'BACK TO MAIN MENU');
  resetLeaderboardScroll();
  focusQuietly(rows.length ? lbRowsEl : lbBackBtn);
  updateLeaderboardSync();
  globalThis.retryPendingRunFromBoard?.();
  refreshSharedBoard();
}
function retryPendingRunFromBoard() {
  if (pendingEndRun && save.discordId && readDiscordToken()) submitPendingEndRun();
}
function closeLeaderboard() {
  goToMenu('', '');
  focusEl(leaderboardBtn);
}

function fillEndScreenText(info) {
  endKicker.textContent = info.kicker;
  endTitle.textContent = info.title;
  endText.textContent = info.text;
  endScore.textContent = formatScore(info.score);
  newBestEl.classList.toggle('hidden', !info.newBest);
  statBest.textContent = formatScore(info.best);
  statKills.textContent = `${info.kills} / ${BOSSES.length}`;
  statCombo.textContent = info.maxCombo;
  statTime.textContent = formatTime(info.runTime);
  renderEndBoard(info.board);
  endTitle.classList.toggle('victory', !!info.victory);
  endTitle.classList.toggle('defeat', !info.victory);
  if (endNextEl) {
    endNextEl.textContent = info.next || '';
    endNextEl.classList.toggle('hidden', !info.next);
  }
}
function endActionText(info, guest) {
  if (guest) return 'WAITING FOR HOST';
  if (info.practice) return 'RETURN TO TITLE';
  if (!info.victory) return 'TRY AGAIN';
  if (net.mode === 'host') return Core.coopVictoryCopy(BOSSES.length).again;
  return 'NEW CYCLE';
}
function endHintText(info, guest) {
  if (guest) return 'THE HOST STARTS THE NEXT RAID';
  if (info.practice) return 'PRESS ENTER TO RETURN';
  if (!info.victory) return 'PRESS ENTER TO FIGHT AGAIN';
  if (net.mode === 'host') return 'PRESS ENTER TO BEGIN THE NEXT RAID';
  return 'PRESS ENTER TO BEGIN THE NEXT CYCLE';
}
function firstUsableButton(list) {
  let target = null;
  for (const b of list) {
    if (target || !b || b.disabled || b.classList.contains('hidden')) continue;
    target = b;
  }
  return target;
}
function focusButtonSafe(target) {
  if (!target) return;
  try { target.focus(); } catch (err) { /* ignore */ }
}
function focusEndScreen() {
  focusButtonSafe(firstUsableButton([againBtn, endMenuBtn, leaveEndBtn]));
}
function focusDuelEndScreen() {
  focusButtonSafe(firstUsableButton([duelRematchBtn, duelMenuBtn]));
}
function focusUpgradeDialog() {
  const card = upgradeOptions && upgradeOptions.querySelector ? upgradeOptions.querySelector('.upgrade-card:not([disabled])') : null;
  focusButtonSafe(card);
}
function showEndScreen(info, guest) {
  if (!info) return;
  game.boardOpen = null; game.boardHighlight = null;
  // The run is over: clear leftover boon and party HUD elements on every screen.
  hudCache.boons = ''; hudCache.party = ''; hudCache.hp = -1; hudCache.name = '';
  hideBoonHud();
  hideAllOverlays();
  endEl.classList.remove('hidden');
  hud.classList.remove('show');
  hud.setAttribute('aria-hidden', 'true');
  touchUI.classList.add('hidden');
  fillEndScreenText(info);
  syncSignInPrompts();
  againBtn.disabled = !!guest;
  setBtnText(againBtn, againBtnLabel, endActionText(info, guest));
  // A clear way back to the main menu sits next to the main action on every
  // end screen, including Saga Complete. Guests use LEAVE THE RAID instead.
  if (endMenuBtn) endMenuBtn.classList.toggle('hidden', !!guest);
  const endScroll = document.querySelector('#end .end-scroll');
  if (endScroll) endScroll.scrollTop = 0;
  endHint.textContent = endHintText(info, guest);
  leaveEndBtn.classList.toggle('hidden', !isOnline());
  setBtnText(leaveEndBtn, leaveEndLabel, net.mode === 'host' ? 'CLOSE THE LONGHOUSE' : 'LEAVE THE RAID');
  refreshBestLabels();
  focusEndScreen();
}

/* PvP duel result screen: victory, defeat, opponent left / connection lost.
   It never records a run, touches the best score or resets saga progress. */
function duelEndTitleText(info, abandoned, win) {
  if (abandoned) return info.title || 'DUEL ENDED';
  return win ? 'VICTORY' : 'DEFEAT';
}
function duelEndBodyText(info, abandoned, win) {
  if (abandoned) return info.text || '';
  if (win) return `${info.loserName || 'Your rival'} falls. The pit is yours.`;
  return `${info.winnerName || 'Your rival'} stands alone. Take the next round.`;
}
function duelEndNamesText(info, abandoned) {
  if (abandoned || !info.winnerName || !info.loserName) return '';
  return `${info.winnerName}  vs  ${info.loserName}`;
}
function pvpEndKicker(abandoned) {
  const m = net.pvp ? pvpModeInfo() : PVP_MODES['1v1'];
  const suffix = abandoned ? 'ABANDONED' : 'ROUND OVER';
  if (m.id === '1v1') return `PVP DUEL · ${suffix}`;
  return `${m.introKicker} · ${suffix}`;
}
function pvpLocalWon(info, lp) {
  if (!lp) return false;
  if (info.winnerId === lp.netId) return true;
  return info.winnerTeam != null && pvpTeamFor(lp) === info.winnerTeam;
}
function fillDuelEndText(info, abandoned, win) {
  duelEndKicker.textContent = pvpEndKicker(abandoned);
  duelEndTitle.textContent = duelEndTitleText(info, abandoned, win);
  duelEndTitle.classList.toggle('victory', win);
  duelEndTitle.classList.toggle('defeat', !win);
  duelEndText.textContent = duelEndBodyText(info, abandoned, win);
  duelEndNames.textContent = duelEndNamesText(info, abandoned);
  duelEndHint.textContent = abandoned ? 'PRESS ESC FOR THE MAIN MENU' : 'PRESS ENTER FOR A REMATCH · ESC FOR THE MENU';
}
function pvpRematchReady() {
  if (players.length < pvpRequiredPlayers()) return false;
  if (net.mode === 'host') return hasOpenGuest();
  return true;
}
function applyDuelRematchAvailability(abandoned) {
  const canRematch = !abandoned && (!net.pvp || pvpRematchReady());
  duelRematchBtn.classList.toggle('hidden', !canRematch);
  duelRematchBtn.disabled = !canRematch;
  if (!canRematch) duelEndHint.textContent = 'PRESS ESC FOR THE MAIN MENU';
}
function showDuelEnd(info, guest) {
  if (!info) return;
  game.boardOpen = null; game.boardHighlight = null;
  hudCache.boons = ''; hudCache.party = ''; hudCache.hp = -1; hudCache.name = '';
  hideBoonHud();
  hideAllOverlays();
  duelEndEl.classList.remove('hidden');
  hud.classList.remove('show');
  hud.setAttribute('aria-hidden', 'true');
  touchUI.classList.add('hidden');
  const lp = getLocalPlayer();
  const abandoned = !!info.abandoned;
  const win = !abandoned && pvpLocalWon(info, lp);
  fillDuelEndText(info, abandoned, win);
  duelRematchBtn.classList.toggle('hidden', abandoned);
  duelRematchBtn.disabled = abandoned;
  applyDuelRematchAvailability(abandoned);
  focusDuelEndScreen();
  if (!info.silent) Sound.sfx(abandoned ? 'death' : (win ? 'win' : 'death'));
}

/* Start one PvP round on the host: both fighters reset to class base stats
   with no boons, spawn apart, and the host runs the normal combat simulation. */
function resetPvpRoundState() {
  game.time = 0; game.runTime = 0; game.score = 0; game.kills = 0; game.combo = 0; game.comboTimer = 0; game.maxCombo = 0;
  game.hitstop = 0; game.shake = 0; game.redFlash = 0; game.blockFlash = 0; game.allDownT = 0;
  game.endInfo = null; game.practice = null; game.cycle = 1; game.roundIndex = 0;
  game.arena = 0; game.arenaT = 0; game.arenaNext = 0; game.fissureFlip = 0;
  game.difficulty = 'normal';
  game.pendingStageWave = 0; game.arenaIntroActive = false; game.arenaIntroT = 0;
  game.stageActive = false; game.stageTotal = 0; game.stageKilled = 0; game.stageClearT = 0; game.stageWave = 0;
  game.stageRespawnsLeft = 0; game.stageScheduledLeft = 0; game.stageSpawnSeq = 0;
  game.banner = null; game.bannerQueue = [];
  enemies = []; boss = null; pickups = []; particles = []; projectiles = []; telegraphs = []; rings = []; texts = []; afterimages = []; netFx = []; bursts = []; elementPatches = []; surgeQueue = []; if (typeof clearPassiveEffects === 'function') clearPassiveEffects(); clearBlood();
  game.damage = emptyBoard(); game.fightDamage = emptyBoard(); game.fightBoard = null;
}
function pvpSpawnSpot(p, i) {
  if (pvpModeId() === '1v1') {
    const left = i === 0;
    return { x: ARENA.cx + (left ? -190 : 190), y: ARENA.cy, aim: left ? 0 : Math.PI };
  }
  const spots = [[-170, -78], [-170, 78], [170, -78], [170, 78]];
  const slot = Math.max(0, Math.min(3, p.slot | 0));
  const dx = spots[slot][0], dy = spots[slot][1];
  return { x: ARENA.cx + dx, y: ARENA.cy + dy, aim: Math.atan2(-dy, -dx) };
}
function placePvpFighters() {
  const order = players.slice().sort((a, b) => a.netId - b.netId);
  for (let i = 0; i < order.length; i++) {
    const p = order[i];
    resetPlayerRunState(p);
    const spot = pvpSpawnSpot(p, i);
    p.x = spot.x; p.y = spot.y;
    setPlayerAim(p, spot.aim);
    p.netAim = spot.aim;
    p.faceX = Math.cos(spot.aim) >= 0 ? 1 : -1;
    setPlayerFacing(p, spot.aim);
    p.hurtInvuln = .6;
  }
}
function showPvpIntro() {
  const ar = ARENAS[0] || { accent: '#ffb066' };
  const mode = pvpModeInfo();
  game.banner = {
    type: 'intro', kicker: mode.introKicker, title: 'FIGHT',
    sub: mode.introSub, accent: ar.accent, age: 0, dur: 1.3
  };
}
function startPvpMatch() {
  if (net.mode !== 'host' || !net.pvp) return;
  if (game.state === 'playing' || game.state === 'paused') return;
  if (players.length < pvpRequiredPlayers() || !hasOpenGuest()) {
    const st = pvpLobbyStatus(players.length, false);
    setLobbyStatus(st[0], '');
    return;
  }
  resetInput();
  game.state = 'playing';
  resetPvpRoundState();
  placePvpFighters();
  showPvpIntro();
  hudCache.hp = -1; hudCache.name = ''; hudCache.boss = -1; hudCache.bossName = '';
  hudCache.party = ''; hudCache.trial = ''; hudCache.boons = ''; hudCache.boonHint = ''; hudCache.cycle = ''; hudCache.diff = '';
  hudCache.score = -1; hudCache.combo = -1; hudCache.mult = -1;
  hideAllOverlays();
  hud.classList.add('show'); hud.setAttribute('aria-hidden', 'false'); hud.classList.toggle('guest', false);
  setTouchVisible(true);
  syncHud();
  refreshHostPeerSeen();
  hostSendSnapshot();
}

/* ---- peer cleanup / navigation ---- */
/**
 * Drop one PeerJS Peer handle: remove its listeners first so late events from
 * a replaced or closed peer cannot reach the game, then destroy it.
 * @param {object|null} peer
 */
function disposePeer(peer) {
  if (!peer) return;
  try { if (peer.removeAllListeners) peer.removeAllListeners(); } catch (err) { /* ignore */ }
  try { peer.destroy(); } catch (err) { /* ignore */ }
}

/** Close the peer, every connection and all connect and close timers. Safe to repeat. */
function clearPeerTimers() {
  if (net.retryTimer) { clearTimeout(net.retryTimer); net.retryTimer = null; }
  if (net.timeoutTimer) { clearTimeout(net.timeoutTimer); net.timeoutTimer = null; }
  clearCloseTimers();
}
function closePeerConnections() {
  if (net.conns && net.conns.size) {
    for (const e of net.conns.values()) { try { e.conn.close(); } catch (err) { /* ignore */ } }
  }
  if (net.conn) { try { net.conn.close(); } catch (err) { /* ignore */ } }
  net.conns = new Map(); net.conn = null;
}
function destroyPeer() {
  clearPeerTimers();
  closePeerConnections();
  if (net.peer) {
    const p = net.peer; net.peer = null;
    disposePeer(p);
  }
}

/** Close a connection after a short delay (hot-join full / bad name replies). */
function closeConnSoon(conn, ms) {
  const timer = setTimeout(() => {
    net.closeTimers.delete(timer);
    try { conn.close(); } catch (err) { /* ignore */ }
  }, ms);
  net.closeTimers.add(timer);
}

/** Cancel every pending delayed connection close (leaving or resetting a room). */
function clearCloseTimers() {
  for (const timer of net.closeTimers) clearTimeout(timer);
  net.closeTimers.clear();
}

function clearRaidVisuals() {
  players = []; boss = null; enemies = []; pickups = []; particles = []; projectiles = []; telegraphs = []; rings = []; texts = []; afterimages = []; netFx = []; bursts = []; elementPatches = []; surgeQueue = []; if (typeof clearPassiveEffects === 'function') clearPassiveEffects(); clearBlood();
  game.banner = null; game.bannerQueue = []; game.endInfo = null; game.lobbyRoster = [];
  game.damage = emptyBoard(); game.fightDamage = emptyBoard(); game.fightBoard = null;
  game.hitstop = 0; game.shake = 0; game.redFlash = 0; game.blockFlash = 0; game.allDownT = 0;
  game.upgradeChoices = []; game.upgradeAt = 0;
  game.arena = 0; game.arenaT = 0; game.arenaNext = 0; game.fissureFlip = 0;
  clearArenaEntrance();
  game.practice = null; game.cycle = save.cycle;
  game.difficulty = save.difficulty;
  game.stageActive = false; game.stageTotal = 0; game.stageKilled = 0; game.stageClearT = 0; game.pickupT = 0; game.stageWave = 0;
  game.stageRespawnsLeft = 0; game.stageScheduledLeft = 0; game.stageSpawnSeq = 0; game.pendingStageWave = 0;
  nextEnemyId = 1; nextPickupId = 1;
  pendingJoinCode = null; pendingJoinClass = null; pendingJoinFromModes = false;
  hudCache.diff = ''; hudCache.bossName = ''; hudCache.boons = '';
  if (hudCentreEl) hudCentreEl.classList.remove('hidden');
}

function notifyLeavingRoom(wasHost, wasGuest) {
  if (wasGuest && net.conn) sendGuest({ t: 'bye' });
  if (wasHost) {
    for (const e of net.conns.values()) { try { e.conn.close(); } catch (err) { /* ignore */ } }
  }
}
function resetNetToSolo() {
  net.mode = 'solo'; net.code = null; net.hostId = null; net.welcome = false; net.status = 'offline'; net.myId = 0; net.joinAttempts = 0; net.hostTries = 0;
  net.structSig = ''; net.lastFullSnapAt = 0; net.lastInputSig = ''; net.lastInputSentAt = 0;
  net.snapSeq = 0; net.lastSnapSeq = 0; net.inputSeq = 0;
  net.ackSupported = false; net.lastAckedInputSeq = 0; net.lastInputSentSeq = 0; net.inputUnackedSince = 0;
  net.pvp = false; net.lastHostSeenAt = 0; net.hiddenAt = 0; net.pickerBeatAt = 0; net.peerHoldAt = null;
  net.modeId = 'pve'; net.hostRunLocked = false;
  nextNetId = 1;
}
function shouldResetSagaOnLeave(wasHost, wasGuest, wasPvp, coopUnstarted) {
  return (wasHost || wasGuest) && !wasPvp && !coopUnstarted;
}
function goToMenu(message, kind) {
  releaseSoloRunLock();
  const wasHost = net.mode === 'host';
  const wasGuest = net.mode === 'guest';
  const wasPvp = !!net.pvp;
  // Leaving a lobby before a co-op raid starts must not clear a saved solo run.
  const coopUnstarted = game.state === 'lobby' || game.state === 'connecting';
  notifyLeavingRoom(wasHost, wasGuest);
  destroyPeer();
  resetNetToSolo();
  // Leaving a co-op raid ends that run for this device. A duel never touches
  // the local solo saga, so leaving PvP keeps all solo progress and boons.
  // An unstarted co-op lobby keeps the solo save too; the raid only resets it
  // when the host actually starts the raid.
  if (shouldResetSagaOnLeave(wasHost, wasGuest, wasPvp, coopUnstarted) || saveCleared) resetSagaProgress();
  if (copyLinkTimer) { clearTimeout(copyLinkTimer); copyLinkTimer = 0; }
  clearRaidVisuals();
  resetInput();
  if (wasGuest) game.best = loadBest();
  clearRoomParam();
  setTouchVisible(false);
  hud.classList.remove('show'); hud.setAttribute('aria-hidden', 'true');
  showMenu();
  refreshBestLabels();
  restoreMenuButtons();
  setMenuStatus(message || '', kind || '');
}

/* ---- clipboard ---- */
let copyLinkTimer = 0;
async function writeClipboardText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch (err) { /* fall back below */ }
  return false;
}
function copyShareFallback(text) {
  try {
    shareLinkEl.focus(); shareLinkEl.select(); shareLinkEl.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch (err) { return false; }
}
function selectShareLink() {
  try { shareLinkEl.focus(); shareLinkEl.select(); } catch (err) { /* ignore */ }
}
function showCopyResult(ok) {
  setBtnText(copyLinkBtn, copyLinkLabel, ok ? 'COPIED!' : 'SELECT & COPY');
  if (copyLinkTimer) clearTimeout(copyLinkTimer);
  copyLinkTimer = setTimeout(() => { copyLinkTimer = 0; setBtnText(copyLinkBtn, copyLinkLabel, 'COPY LINK'); }, 1700);
}
async function copyInvite() {
  if (!net.code) return;
  const text = shareLinkFor(net.code);
  const ok = (await writeClipboardText(text)) || copyShareFallback(text);
  if (!ok) selectShareLink();
  showCopyResult(ok);
}

/* ---- hosting ---- */
function setRoomOpenError(msg) {
  if (game.state === 'modes') setModeStatus(msg, 'err');
  else setMenuStatus(msg, 'err');
}
function pvpOpen(modeId) {
  if (game.state === 'playing' || game.state === 'paused' || game.state === 'connecting') return;
  if (namePickNeeded()) { promptForName(); return; }
  if (typeof Peer === 'undefined') { setRoomOpenError('Could not load the multiplayer library. Check your connection and reload.'); return; }
  goToMenu('', '');
  // Every PvP mode uses the same room flow and never resets the solo saga.
  net.pvp = true;
  net.modeId = normalizePvpMode(modeId);
  net.mode = 'host'; net.code = makeRoomCode(); net.myId = 0; net.hostId = hostPeerId(net.code);
  net.status = 'opening'; net.hostTries = 0; net.welcome = true; net.conns = new Map(); net.structSig = ''; net.lastFullSnapAt = 0; net.snapSeq = 0; net.lastSnapSeq = 0; net.inputSeq = 0; nextNetId = 1;
  resetInput();
  players = [createPlayer(0, 0, true, save.class)];
  game.state = 'lobby'; game.lobbyRoster = rosterOf(); game.score = 0; game.kills = 0; game.combo = 0; game.maxCombo = 0; game.runTime = 0; game.roundIndex = 0;
  game.cycle = 1; game.practice = null; game.arena = 0; game.banner = null; game.bannerQueue = []; game.endInfo = null;
  setMenuStatus('', '');
  showLobby(game.lobbyRoster, true);
  setLobbyStatus('Opening the room...');
  lobbyStartBtn.disabled = true;
  connectAsHost();
}

function hostOpen() {
  if (game.state === 'playing' || game.state === 'paused' || game.state === 'connecting') return;
  if (namePickNeeded()) { promptForName(); return; }
  if (typeof Peer === 'undefined') { setRoomOpenError('Could not load the multiplayer library. Check your connection and reload.'); return; }
  goToMenu('', '');
  net.pvp = false; net.modeId = 'pve';
  // The lobby shows Cycle 1 and starts a fresh PvE saga without touching a
  // saved solo run yet: leaving before the raid starts keeps that run locked.
  net.mode = 'host'; net.code = makeRoomCode(); net.myId = 0; net.hostId = hostPeerId(net.code);
  net.status = 'opening'; net.hostTries = 0; net.welcome = true; net.conns = new Map(); net.structSig = ''; net.lastFullSnapAt = 0; net.snapSeq = 0; net.lastSnapSeq = 0; net.inputSeq = 0; nextNetId = 1;
  resetInput();
  players = [createPlayer(0, 0, true, save.class)];
  game.state = 'lobby'; game.lobbyRoster = rosterOf(); game.score = 0; game.kills = 0; game.combo = 0; game.maxCombo = 0; game.runTime = 0; game.roundIndex = 0;
  game.cycle = 1; game.practice = null; game.arena = 0; game.banner = null; game.bannerQueue = [];
  setMenuStatus('', '');
  showLobby(game.lobbyRoster, true);
  setLobbyStatus('Opening the longhouse...');
  lobbyStartBtn.disabled = true;
  connectAsHost();
}

function clearHostOpenTimer() {
  if (net.timeoutTimer) { clearTimeout(net.timeoutTimer); net.timeoutTimer = null; }
}
function retryHostRoomCode() {
  net.hostTries++;
  clearHostOpenTimer();
  disposePeer(net.peer); net.peer = null;
  net.code = makeRoomCode(); net.hostId = hostPeerId(net.code);
  connectAsHost();
}
function retryHostSignalling() {
  net.hostTries++;
  clearHostOpenTimer();
  if (net.retryTimer) { clearTimeout(net.retryTimer); net.retryTimer = null; }
  setLobbyStatus('Could not reach the signalling server. Retrying...', 'err');
  net.retryTimer = setTimeout(() => {
    net.retryTimer = null;
    if (net.mode === 'host' && game.state === 'lobby') {
      disposePeer(net.peer); net.peer = null;
      connectAsHost();
    }
  }, 1800);
}
function isRetryableHostError(type) {
  return type === 'unavailable-id' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed' || type === 'network';
}
function hostOpenFailed() {
  net.status = 'offline';
  if (lobbyStartBtn) lobbyStartBtn.disabled = true;
  setLobbyStatus(BROKER_FAIL_NOTE, 'err');
}
function cloneIceServer(s) {
  if (!s || typeof s !== 'object') return null;
  const raw = Array.isArray(s.urls) ? s.urls.slice(0, 8) : [s.urls];
  const urls = raw.filter((u) => typeof u === 'string' && /^(stun|stuns|turn|turns):[^\s\x00-\x1f\x7f]{1,250}$/i.test(u));
  if (!urls.length) return null;
  const out = { urls: Array.isArray(s.urls) ? urls : urls[0] };
  for (const k of ['username', 'credential']) {
    if (typeof s[k] === 'string') out[k] = s[k].slice(0, 256);
  }
  return out;
}
function isTurnIceServer(s) {
  if (!s || typeof s !== 'object') return false;
  const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
  for (let i = 0; i < urls.length && i < 8; i++) {
    if (typeof urls[i] === 'string' && /^turns?:/i.test(urls[i])) return true;
  }
  return false;
}
function turnPriority(s) {
  const text = Array.isArray(s.urls) ? s.urls.join(' ') : String(s.urls);
  if (/^turns:/i.test(text) && /:443(\?|$)/.test(text)) return 0;
  if (/:80\?transport=tcp/i.test(text)) return 1;
  return 2;
}
function mergeNetIceServers(list) {
  if (!Array.isArray(list)) throw new Error('turn payload is not an array');
  const merged = NET_STUN_SERVERS.map(cloneIceServer).filter(Boolean);
  const source = list.slice(0, 64);
  const turns = [];
  for (const s of source) {
    if (!isTurnIceServer(s)) continue;
    const c = cloneIceServer(s);
    if (c) turns.push(c);
  }
  turns.sort((a, b) => turnPriority(a) - turnPriority(b));
  return merged.concat(turns.slice(0, 12));
}
function netTurnCredentialsUrl() {
  return (typeof window !== 'undefined' && window.IRONBLOOD_TURN_CREDENTIALS_URL) || NET_TURN_CREDENTIALS_URL;
}
function loadNetIceServers() {
  if (netIcePromise) return netIcePromise;
  if (typeof fetch !== 'function') { netIceLoaded = true; return Promise.resolve(netIceServers); }
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const opts = { cache: 'no-store' };
  let timer = 0;
  if (ctrl) { opts.signal = ctrl.signal; timer = setTimeout(() => ctrl.abort(), 5000); }
  const promise = fetch(netTurnCredentialsUrl(), opts)
    .then((r) => r.ok ? r.json() : Promise.reject(new Error('turn fetch ' + r.status)))
    .then((list) => {
      const merged = mergeNetIceServers(list);
      if (merged.length <= NET_STUN_SERVERS.length) throw new Error('turn entries missing');
      netIceServers = merged; netIceLoaded = true; return netIceServers;
    })
    .catch(() => { netIceLoaded = true; netIcePromise = null; return netIceServers; })
    .then((out) => { if (timer) clearTimeout(timer); return out; });
  netIcePromise = promise;
  return promise;
}
function netPeerOptions(relayOnly) {
  const raw = (typeof netIceServers !== 'undefined' && netIceServers && netIceServers.length) ? netIceServers : NET_STUN_SERVERS;
  const list = raw.map(cloneIceServer).filter(Boolean);
  const safe = list.length ? list : NET_STUN_SERVERS;
  const config = { iceServers: safe };
  if (relayOnly || (typeof window !== 'undefined' && window.IRONBLOOD_FORCE_RELAY === true)) config.iceTransportPolicy = 'relay';
  return { debug: 0, config };
}
function failHostPeer(peer, type) {
  if (net.peer !== peer || net.mode !== 'host' || game.state !== 'lobby') return;
  clearHostOpenTimer();
  disposePeer(peer); net.peer = null;
  if (type === 'unavailable-id' && net.hostTries < 5) { retryHostRoomCode(); return; }
  if (isRetryableHostError(type) && net.hostTries < 3) { retryHostSignalling(); return; }
  hostOpenFailed();
}
function onHostPeerError(err) {
  if (net.mode !== 'host' || game.state !== 'lobby') return;
  failHostPeer(net.peer, err && err.type);
}
function onHostOpenTimeout(peer) {
  if (net.peer !== peer || net.mode !== 'host' || game.state !== 'lobby') return;
  clearHostOpenTimer();
  disposePeer(peer); net.peer = null;
  hostOpenFailed();
}

function hostRoomOpenStatus() {
  const cap = maxPlayers();
  if (net.pvp) return pvpLobbyStatus(players.length, false);
  if (players.length >= cap) return ['The warband is full. Press Begin when ready.', 'ok'];
  if (players.length > 1) return [`Vikings gathered: ${players.length} / ${cap}`, 'ok'];
  return ['The longhouse is open. Waiting for Vikings...', 'ok'];
}
function onHostPeerOpen(peer) {
  if (net.peer !== peer || net.mode !== 'host') return;
  clearHostOpenTimer();
  net.status = 'ready';
  if (game.state !== 'lobby') return;
  game.lobbyRoster = rosterOf();
  renderLobby(game.lobbyRoster, true);
  const status = hostRoomOpenStatus();
  setLobbyStatus(status[0], status[1]);
}
function onHostPeerConnection(peer, conn) {
  if (net.peer !== peer || net.mode !== 'host') { try { conn.close(); } catch (e) { /* ignore */ } return; }
  handleHostConnection(conn);
}
function onHostPeerDisconnected(peer) {
  if (net.peer !== peer || net.mode !== 'host') return;
  if (game.state === 'lobby') setLobbyStatus('Connection lost. Reconnecting...', 'err');
  if (!peer.destroyed) { try { peer.reconnect(); } catch (err) { /* ignore */ } }
}
function onHostPeerErrorEvent(peer, err) {
  if (net.peer !== peer) return;
  failHostPeer(peer, err && err.type);
}
function connectAsHost() {
  if (net.mode !== 'host' || !net.code) return;
  if (typeof loadNetIceServers === 'function') loadNetIceServers();
  let peer;
  try { peer = new Peer(hostPeerId(net.code), netPeerOptions()); } catch (err) { onHostPeerError({ type: 'network' }); return; }
  net.peer = peer;
  net.status = 'opening';
  peer.on('open', () => onHostPeerOpen(peer));
  peer.on('connection', (conn) => onHostPeerConnection(peer, conn));
  peer.on('disconnected', () => onHostPeerDisconnected(peer));
  peer.on('error', (err) => onHostPeerErrorEvent(peer, err));
  clearHostOpenTimer();
  net.timeoutTimer = setTimeout(() => onHostOpenTimeout(peer), 8000);
}

function nextFreeSlot() {
  for (let i = 0; i < maxPlayers(); i++) if (!players.some(p => p.slot === i)) return i;
  return 0;
}

function registerHostConn(conn) {
  if (net.mode !== 'host') { try { conn.close(); } catch (e) { /* ignore */ } return; }
  const existing = net.conns.get(conn.peer);
  if (existing && existing.conn !== conn) {
    // A live peer cannot take over an active PvP room. For PvE, keep the old
    // link and player until the replacement join passes name validation.
    if (net.pvp && game.state !== 'lobby') {
      safeSend(conn, { t: 'busy', pv: 1 });
      closeConnSoon(conn, 160);
    }
    return;
  }
  const now = performance.now();
  if (!existing) net.conns.set(conn.peer, { conn, player: null, lastSeen: now });
  else existing.lastSeen = now;
}
function handleHostConnection(conn) {
  conn.on('open', () => registerHostConn(conn));
  conn.on('data', (data) => { if (net.mode === 'host' && conn.open !== false) onHostData(conn, data); });
  conn.on('close', () => { if (net.mode === 'host') onHostConnClosed(conn); });
  conn.on('error', () => { if (net.mode === 'host') onHostConnClosed(conn); });
}

/** Send a message on a PeerJS connection; null, closed or throwing sends are ignored. */
function safeSend(conn, msg) {
  if (!conn) return false;
  try { conn.send(msg); return true; } catch (err) { return false; }
}
/** Send one message from the guest to the host connection. */
function sendGuest(msg) { return safeSend(net.conn, msg); }

function resendWelcome(conn, p) {
  safeSend(conn, { t: 'welcome', id: p.netId, slot: p.slot, code: net.code, name: p.name, cl: p.classId || 'bjorn', df: game.difficulty, pv: net.pvp ? 1 : 0, md: net.modeId || 'pve', ak: 1, rl: (typeof hasRunInProgress === 'function' && hasRunInProgress()) ? 1 : 0 });
}

/** Refresh the lobby roster list and its status line. */
function refreshLobbyStatus() {
  game.lobbyRoster = rosterOf();
  renderLobby(game.lobbyRoster, true);
  const cap = maxPlayers();
  if (net.pvp) {
    const st = pvpLobbyStatus(players.length, false);
    setLobbyStatus(st[0], st[1]);
    return;
  }
  setLobbyStatus(players.length > 1 ? `Vikings gathered: ${players.length} / ${cap}` : 'Waiting for Vikings...', players.length > 1 ? 'ok' : '');
}
/** Refuse a join because the room is full; close the socket shortly after. */
function rejectFullConn(conn) {
  if (conn) conn._ibRejected = true;
  safeSend(conn, { t: 'full', pv: net.pvp ? 1 : 0, md: net.modeId || 'pve' });
  closeConnSoon(conn, 160);
}
/** Refuse a name: tell the guest and optionally close the socket shortly after. */
function rejectGuestName(conn, close) {
  if (conn) conn._ibRejected = true;
  safeSend(conn, { t: 'namebad' });
  if (close) closeConnSoon(conn, 220);
}
/** Resolve a guest-supplied name with the class default as fallback. */
function resolveRoomName(dataName, fallback) {
  // Only strings are names. Objects or numbers from a malformed message use
  // the fallback instead of becoming text like "[object Object]".
  return resolvePlayerName(typeof dataName === 'string' ? dataName : '', fallback, nameAllowed);
}

/** Drop a stale connection and its player when the same peer joins again. */
function replaceStaleConn(conn, entry) {
  const oldPlayer = entry.player;
  net.conns.delete(conn.peer);
  try { entry.conn.close(); } catch (err) { /* ignore */ }
  if (!oldPlayer) return;
  if (net.pvp) onPvpGuestLeft(oldPlayer);
  else removePlayerFromRaid(oldPlayer);
}

function refuseHostJoin(conn) {
  if (conn && (conn.open === false || conn._ibRejected)) return true;
  if (net.pvp && game.state !== 'lobby') { safeSend(conn, { t: 'busy', pv: 1 }); closeConnSoon(conn, 160); return true; }
  if (players.length >= maxPlayers()) { rejectFullConn(conn); return true; }
  return false;
}
function addGuestPlayer(conn, data, slot, joinRes) {
  const p = createPlayer(nextNetId++, slot, false, data.cl);
  p.name = joinRes.name;
  // The guest brings its own seen/picked history so weighting is personal.
  p.boonsSeen = Core.cleanBoonList(data.bs, UPGRADE_IDS);
  p.boonsPicked = Core.cleanBoonList(data.bp, UPGRADE_IDS);
  players.push(p);
  net.conns.set(conn.peer, { conn, player: p, lastSeen: performance.now() });
  resendWelcome(conn, p);
  onGuestJoined(p, slot);
}
function allowPeerReplace(conn, data, entry) {
  if (conn && (conn.open === false || conn._ibRejected)) return false;
  if (net.pvp && game.state !== 'lobby') { safeSend(conn, { t: 'busy', pv: 1 }); closeConnSoon(conn, 160); return false; }
  if (!entry.player) return true;
  const checkName = resolveRoomName(data.name, defaultPlayerName(entry.player.slot, data.cl));
  if (checkName.rejected) { rejectGuestName(conn, true); return false; }
  return true;
}
function hostHandleJoin(conn, data, entry) {
  if (entry && entry.conn === conn && entry.player) { resendWelcome(conn, entry.player); return; }
  // A fresh connection from the same peer is validated before it replaces
  // the old link, so a bad join can never evict a live raid player.
  if (entry && entry.conn !== conn) {
    if (!allowPeerReplace(conn, data, entry)) return;
    replaceStaleConn(conn, entry);
  }
  if (refuseHostJoin(conn)) return;
  const slot = nextFreeSlot();
  // Empty field: use the default class name. Blocked names are refused.
  const joinRes = resolveRoomName(data.name, defaultPlayerName(slot, data.cl));
  if (joinRes.rejected) { rejectGuestName(conn, true); return; }
  addGuestPlayer(conn, data, slot, joinRes);
}

function inputSeqStale(p, data) {
  if (typeof data.sq !== 'number' || !isFinite(data.sq)) return false;
  const sq = data.sq;
  if (sq <= (p.netInputSeq || 0)) return true;
  p.netInputSeq = sq;
  return false;
}
function moveNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
function hostHandleInput(conn, p, data) {
  if (inputSeqStale(p, data)) return;
  if (data.c) {
    // Hidden or blurred guest: drop its held charge without firing it.
    p.netMove.x = 0; p.netMove.y = 0;
    clearPlayerHeldInput(p);
    return;
  }
  let nx = clamp(moveNum(data.x), -1, 1), ny = clamp(moveNum(data.y), -1, 1);
  const l = Math.hypot(nx, ny);
  if (l > 1) { nx /= l; ny /= l; }
  p.netMove.x = nx; p.netMove.y = ny;
  if (typeof data.a === 'number' && isFinite(data.a)) p.netAim = data.a;
  p.netAtk = !!data.atk;
  p.netBlk = !!data.blk;
  const taps = Math.min(3, Math.max(0, Number(data.tap) | 0));
  if (taps > 0) p.tapQueued = Math.min(3, (p.tapQueued || 0) + taps);
  if (data.d) p.netDash = true;
}
function hostHandlePick(conn, p, data) {
  hostSetPick(p, Number(data.i) | 0);
}
/** Keepalive from a guest on the picker: refreshes entry.lastSeen without gameplay input. */
function hostHandleAlive(conn, p, data) {}
function hostHandleName(conn, p, data) {
  if (typeof data.name !== 'string') return;
  const res = resolveRoomName(data.name, defaultPlayerName(p.slot, p.classId));
  if (res.rejected) {
    // The host checks every guest name, so a modified client cannot slip one in.
    rejectGuestName(conn, false);
    return;
  }
  p.name = res.name;
  if (game.state === 'lobby') { game.lobbyRoster = rosterOf(); renderLobby(game.lobbyRoster, true); }
  hudCache.party = ''; hudCache.name = '';
  hostSendSnapshot();
}
function hostHandleClass(conn, p, data) {
  const cls = CLASS_BY_ID[data.cl];
  if (!cls) return;
  // A class switch is only valid in the lobby. Ignore it during a run or pause.
  if (game.state !== 'lobby') return;
  applyClassToPlayer(p, cls, false);
  if (typeof data.name === 'string') {
    const res = resolveRoomName(data.name, defaultPlayerName(p.slot, cls.id));
    if (res.rejected) rejectGuestName(conn, false);
    else p.name = res.name;
  }
  refreshLobbyStatus();
  hostSendSnapshot();
}
function hostHandleBye(conn, p, data) {
  onHostConnClosed(conn);
  // A guest saying bye gets its socket closed at once, not left half-open.
  try { if (conn && conn.close) conn.close(); } catch (err) { /* ignore */ }
}
function hostHandleRematch(conn, p, data) {
  if (!net.pvp || game.state !== 'ended') return;
  if (game.endInfo && game.endInfo.abandoned) return;
  if (players.length < pvpRequiredPlayers() || !hasOpenGuest()) return;
  startPvpMatch();
}

/* Per-connection message budget: a flooding peer cannot drive unbounded
   snapshots, input handling or effect spawns on the other side. */
const NET_MSG_WINDOW_MS = 1000, HOST_MSG_MAX = 120, GUEST_MSG_MAX = 240;
const netMsgBudget = new WeakMap();
function allowNetMessage(conn, limit) {
  if (!conn || typeof conn !== 'object') return true;
  const now = performance.now();
  let rec = netMsgBudget.get(conn);
  if (!rec || now - rec.start >= NET_MSG_WINDOW_MS) { rec = { start: now, count: 0 }; netMsgBudget.set(conn, rec); }
  if (rec.count >= limit) return false;
  rec.count++;
  return true;
}

/** Post-join guest message handlers, keyed by message type. */
const HOST_HANDLERS = {
  in: hostHandleInput, pick: hostHandlePick, alive: hostHandleAlive, name: hostHandleName, class: hostHandleClass, bye: hostHandleBye, rematch: hostHandleRematch
};

function guestMessageHandler(type) {
  return Object.prototype.hasOwnProperty.call(HOST_HANDLERS, type) ? HOST_HANDLERS[type] : null;
}
function dispatchHostMessage(conn, p, data) {
  const handler = guestMessageHandler(data.t);
  if (typeof handler !== 'function') return;
  try { handler(conn, p, data); } catch (err) { /* malformed guest message: ignore and stay playable */ }
}
/** Route one message from a guest connection (host side). */
function acceptHostMessage(conn, data) {
  if (!data || typeof data !== 'object') return false;
  return allowNetMessage(conn, HOST_MSG_MAX);
}
function onHostData(conn, data) {
  if (!acceptHostMessage(conn, data)) return;
  const entry = net.conns.get(conn.peer);
  if (data.t === 'join') {
    if (entry && entry.conn === conn) entry.lastSeen = performance.now();
    hostHandleJoin(conn, data, entry);
    return;
  }
  // Only the live link for this peer may refresh its clock or away flag; a
  // stale or duplicate connection with the same peer id is ignored here.
  if (!entry || entry.conn !== conn || !entry.player) return;
  entry.lastSeen = performance.now();
  if (data.t === 'in') entry.guestHidden = !!data.c;
  dispatchHostMessage(conn, entry.player, data);
}

function pvpRoomWord() {
  return pvpModeId() === '1v1' ? 'duel' : 'match';
}
function removePvpPlayer(p) {
  const idx = players.indexOf(p);
  if (idx >= 0) players.splice(idx, 1);
  hudCache.party = '';
}
function onPvpGuestLeftLobby(p) {
  removePvpPlayer(p);
  game.lobbyRoster = rosterOf();
  renderLobby(game.lobbyRoster, true);
  const st = pvpLobbyStatus(players.length, false);
  setLobbyStatus(st[0], '');
}
function onPvpGuestLeftMatch(p) {
  removePvpPlayer(p);
  game.state = 'ended';
  resetInput();
  const info = {
    pvp: true, abandoned: true, title: 'OPPONENT LEFT', text: `${p.name} left the ${pvpRoomWord()}.`,
    winnerId: null, winnerName: '', loserId: null, loserName: ''
  };
  game.endInfo = info;
  showDuelEnd(info, false);
  hostSendSnapshot();
}
function onPvpGuestLeftEnded(p) {
  removePvpPlayer(p);
  if (game.endInfo && !game.endInfo.abandoned) applyDuelRematchAvailability(false);
  hostSendSnapshot();
}
/** A PvP rival left: back to waiting in the lobby, or a clear 'opponent left' screen in a match. */
function onPvpGuestLeft(p) {
  if (net.mode !== 'host' || !net.pvp) return;
  if (game.state === 'lobby') { onPvpGuestLeftLobby(p); return; }
  if (game.state === 'playing' || game.state === 'paused') { onPvpGuestLeftMatch(p); return; }
  if (game.state === 'ended') onPvpGuestLeftEnded(p);
}

function onHostConnClosed(conn) {
  const entry = net.conns.get(conn.peer);
  if (!entry || entry.conn !== conn) return;
  net.conns.delete(conn.peer);
  if (net.pvp) { if (entry.player) onPvpGuestLeft(entry.player); return; }
  if (entry.player) removePlayerFromRaid(entry.player);
}

function onGuestJoinedLobby(n) {
  game.lobbyRoster = rosterOf();
  renderLobby(game.lobbyRoster, true);
  const cap = maxPlayers();
  if (net.pvp) {
    const st = pvpLobbyStatus(n, false);
    setLobbyStatus(st[0], st[1]);
  } else {
    setLobbyStatus(n >= cap ? 'The warband is full. Press Begin when ready.' : `Vikings gathered: ${n} / ${cap}`, 'ok');
  }
  hostSendSnapshot();
}
function onGuestJoinedPlaying(p, n) {
  rescaleBossForParty(n - 1, n);
  p.hurtInvuln = 1.6;
  addFloating(p.x, p.y - 140, `${p.name} JOINS THE RAID`, p.color, 30);
  addFloating(p.x, p.y - 172, `BOSS HEALTH ×${partyFactorText(n)}`, '#ffd27a', 24);
  addSmoke(p.x, p.y - 20, '#8b7862', 5, 34);
  hudCache.party = ''; hudCache.trial = ''; hudCache.boss = -1;
  syncHud();
  hostSendSnapshot();
}
function onGuestJoinedPaused(n) {
  rescaleBossForParty(n - 1, n);
  hudCache.party = ''; hudCache.trial = ''; hudCache.boss = -1;
  hostSendSnapshot();
}
function onGuestJoinedUpgrade(p) {
  p.upgradePick = null;
  p.upgradeChoices = [];
  if (game.upgradeKind !== 'wave') applyBossUpgradeOffers(p);
  if (!p.upgradeChoices.length) {
    p.upgradeChoices = rollUpgradesFor(p, 3);
    markBoonOffered(p, p.upgradeChoices);
  }
  renderUpgradeScreen();
  hostSendSnapshot();
}
function onGuestJoined(p, slot) {
  const n = players.length;
  if (game.state === 'lobby') onGuestJoinedLobby(n);
  else if (game.state === 'playing') onGuestJoinedPlaying(p, n);
  else if (game.state === 'paused') onGuestJoinedPaused(n);
  else if (game.state === 'upgrade') onGuestJoinedUpgrade(p);
  else if (game.state === 'ended') hostSendSnapshot();
}

function clearPlayerAttachedEffects(p) {
  surgeQueue = surgeQueue.filter(q => q && q.p !== p);
  for (let i = passiveProjectiles.length - 1; i >= 0; i--) {
    if (passiveProjectiles[i].owner !== p) continue;
    releasePassiveProj(passiveProjectiles[i]);
    passiveProjectiles.splice(i, 1);
  }
}
function removePlayerBoardRows(p) {
  // A guest who leaves during the raid must not leave a stale player row on
  // the damage board, the current fight board, or the next guest's fight board.
  const key = String(p.netId);
  for (const board of [game.damage, game.fightDamage, game.fightBoard]) {
    if (board && board.players && Object.prototype.hasOwnProperty.call(board.players, key)) delete board.players[key];
  }
}
function removePlayerFromRaid(p) {
  const idx = players.indexOf(p);
  if (idx < 0) return;
  const oldN = players.length;
  removePlayerBoardRows(p);
  players.splice(idx, 1);
  clearPlayerAttachedEffects(p);
  if (game.state === 'lobby') {
    refreshLobbyStatus();
  } else if (game.state === 'playing') {
    rescaleBossForParty(oldN, players.length);
    addFloating(p.x, Math.max(200, p.y - 140), `${p.name} LEFT`, '#d6c6aa', 28);
    hudCache.party = ''; hudCache.trial = ''; hudCache.boss = -1;
    if (alivePlayers().length === 0) game.allDownT = Math.max(game.allDownT, 1.15);
    syncHud();
    hostSendSnapshot();
  } else if (game.state === 'upgrade') {
    hudCache.party = '';
    if (hostCheckUpgradeDone()) return;
    renderUpgradeScreen();
    hostSendSnapshot();
  } else if (game.state === 'paused') {
    rescaleBossForParty(oldN, players.length);
    hudCache.party = ''; hudCache.trial = ''; hudCache.boss = -1;
    syncHud();
    hostSendSnapshot();
  } else if (game.state === 'ended') {
    hudCache.party = '';
    hostSendSnapshot();
  }
}

/* ---- snapshots ----
   buildSnapshot() defines the host -> guest wire format. Each entity has a
   small mapper below so the format stays easy to read and extend. */

/** @param {object} e stage foe @returns {object} compact wire record */
function snapEnemy(e) {
  return {
    i: e.id, k: e.kind, x: r1(e.x), y: r1(e.y), hp: r1(e.hp), mhp: e.maxHp, fx: e.faceX, st: e.state,
    stt: r2(e.stateT), mv: e.moving ? 1 : 0, wt: r2(e.walkT), fl: r2(e.flashT), sd: r2(e.seed || 0), sp: r2(e.spawnT || 0),
    kx: r1(e.pushX || 0), ky: r1(e.pushY || 0), bu: r2(e.burnT), bs: r2(e.burnStacks), ch: r2(e.chillT), cs: r2(e.chillSlow || 1),
    fz: r2(e.freezeT), qg: r2(e.quagT), qs: r2(e.quagSurgeT), sc: r2(e.steamCd)
  };
}

function snapFlag(v) { return v ? 1 : 0; }
function snapInputSeq(p) { return p.netInputSeq || 0; }
function snapR2(v) { return r2(v || 0); }
function snapStam(p) { return r1(p.stam == null ? STAM_MAX : p.stam); }
function snapPlayerAttack(p) {
  const a = p.attack;
  if (!a) return null;
  return { ty: a.type, t: r2(a.t), dur: r2(a.dur), hitAt: r2(a.hitAt), angle: r2(a.angle), h: snapFlag(a.hitDone), cg: a.charge || 0, ck: r2(a.chargeK || 0) };
}
function addSnapPlayerFull(o, p) {
  // Boons, picks and upgrade choices change rarely: send them only on full
  // snapshots (state change, party change or boon change) and on a slow refresh.
  o.up = p.upgrades || [];
  o.pk = p.upgradePick || null;
  o.uc = p.upgradeChoices || null;
  o.bs = p.boonsSeen || [];
  o.bp = p.boonsPicked || [];
  o.bu = p.boonUpgrades || [];
  o.surge = p.firedSurges || [];
}
/** @param {object} p player (host or guest) @param {boolean} full include slow-changing fields (boons, picks, choices) @returns {object} wire record */
function snapPlayer(p, full) {
  const o = {
    i: p.netId, sl: p.slot, nm: p.name, cl: p.classId || 'bjorn', sq: snapInputSeq(p), x: r1(p.x), y: r1(p.y), kx: r1(p.knockX), ky: r1(p.knockY),
    hp: r1(p.hp), mhp: p.maxHp, aa: r2(p.aimAngle), ax: r2(p.aimX), ay: r2(p.aimY), fx: p.faceX, fa: r2(p.faceAng == null ? 0 : p.faceAng),
    wt: r2(p.walkT), mv: snapFlag(p.moving),
    atk: snapPlayerAttack(p),
    cg: p.charging ? 1 : 0, cgt: r2(p.chargeT || 0), chd: r2(p.chargeHoldT || 0),
    crt: r2(p.chargeReadyT || 0), cex: p.chargeExpiredHold ? 1 : 0, stm: snapStam(p),
    bl: snapFlag(p.blocking), bh: snapR2(p.blockHitT), bt: snapR2(p.blockT), bb: snapFlag(p.blockBroken),
    ci: p.comboIndex, la: r2(p.lastAttackEnd), dt: r2(p.dashT), dc: r2(p.dashCd),
    dd: [r2(p.dashDir.x), r2(p.dashDir.y)], hi: r2(p.hurtInvuln), de: snapFlag(p.dead), det: r2(p.deathT), fl: r2(p.flashT)
  };
  if (full) addSnapPlayerFull(o, p);
  return o;
}

/** @param {object} b current boss @returns {object} wire record */
function snapBoss(b) {
  return {
    k: b.key, x: r1(b.x), y: r1(b.y), hp: r1(b.hp), mhp: b.maxHp, ph: b.phase, tf: 1, im: bossTfImmune(b) ? 1 : 0, st: b.state,
    it: r2(b.introT), ct: r2(b.castT), cd: r2(b.castDur), ac: b.act || null, rc: r2(b.recover), tm: r2(b.timer),
    dsh: r2(b.dashT), f: b.faceX, det: r2(b.dieT), bt: r2(b.breathT), bd: r2(b.breathDir),
    bl: Math.round(b.breathLen), bh: r2(b.breathHalf), mt: r2(b.moveT),
    cdv: b.chargeDir ? [r2(b.chargeDir.x), r2(b.chargeDir.y)] : null,
    kx: r1(b.pushX || 0), ky: r1(b.pushY || 0), bu: r2(b.burnT), bs: r2(b.burnStacks), ch: r2(b.chillT), cs: r2(b.chillSlow || 1),
    fz: r2(b.freezeT), qg: r2(b.quagT), qs: r2(b.quagSurgeT), sc: r2(b.steamCd)
  };
}

function telegraphDirValue(dir) {
  if (dir == null) return 0;
  return typeof dir === 'object' ? Math.atan2(dir.y, dir.x) : r2(dir);
}
/** @param {object} g ground marker. Line markers carry a unit vector, sent as an angle. */
function snapTelegraph(g) {
  return {
    sh: g.shape, x: r1(g.x), y: r1(g.y), r: g.r || 0,
    dr: telegraphDirValue(g.dir),
    ha: g.half == null ? 0 : r2(g.half),
    le: g.length == null ? 0 : Math.round(g.length), w: g.width || 0, dl: g.delay, t: r2(g.t), c: g.color || null, f: g.fx || null, sk: g.style || null
  };
}

/** @param {object} r expanding ring @returns {object} */
function snapRing(r) {
  return { x: Math.round(r.x), y: Math.round(r.y), r: r1(r.r), sp: r1(r.speed || 0), mx: r1(r.maxR || 0), th: r.thickness, c: r.color || null, age: r2(r.age), sk: r.style || null };
}

/** @param {object} p projectile @returns {object} */
function snapProjectile(p) {
  // Last six trail points, built in one loop (no slice copy or closure).
  const trail = Array.isArray(p.trail) ? p.trail : [];
  const tr = [];
  for (let i = Math.max(0, trail.length - 6); i < trail.length; i++) {
    const q = trail[i];
    if (q) tr.push([r1(q.x), r1(q.y)]);
  }
  return {
    x: r1(p.x), y: r1(p.y), vx: r1(p.vx), vy: r1(p.vy), r: p.r, c: p.color, d: p.dark, f: p.fx || null,
    l: r2(p.life), a: r2(p.age), tr: tr, sd: r2(p.seed || 0)
  };
}

/** @param {object} pr passive homing projectile @returns {object} */
function snapPassiveProjectile(pr) {
  return {
    x: r1(pr.x), y: r1(pr.y), an: r2(pr.ang), fx: pr.fx, c: pr.color || null, tn: pr.tint || null,
    a: r2(pr.age || 0), sd: r2(pr.seed || 0), r: pr.r || PASSIVE_HIT_R, id: pr.id || '',
    el: Array.isArray(pr.els) ? pr.els.join(',') : ''
  };
}

/** @param {object} z passive damage zone @returns {object} */
function snapPassiveZone(z) {
  return { o: z.owner, id: z.id, x: r1(z.x), y: r1(z.y), r: r1(z.r), pu: r2(z.pulse || 0), el: Array.isArray(z.els) ? z.els.join(',') : '' };
}

/** @param {object} k health pickup @returns {object} */
function snapPickup(k) {
  return { i: k.id, x: r1(k.x), y: r1(k.y), t: r2(k.t), life: r2(k.life), sd: r2(k.seed || 0) };
}

/** @param {object} b pixel-art burst @returns {object} */
function snapBurst(b) {
  return { i: b.id, x: r1(b.x), y: r1(b.y), a: r2(b.age), d: r2(b.dur), s: r2(b.scale), r: r2(b.rot || 0), c: b.color || null };
}

/** @param {object} t floating combat text @returns {object} */
function snapText(t) {
  return { x: r1(t.x), y: r1(t.y), vx: r1(t.vx), vy: r1(t.vy), tx: t.text, c: t.color, s: t.size, w: t.weight, l: r2(t.life), ml: r2(t.maxLife) };
}

/**
 * Build one state snapshot for guests. Empty lists and slow-changing fields
 * are left out to keep the message small; hostSendSnapshot() builds a full
 * snapshot when structure changes.
 * @param {boolean} full include boons, picks and upgrade choices
 * @returns {object} snapshot payload (see docs/API.md for the field table)
 */
function snapBanner(b) {
  if (!b) return null;
  return { ty: b.type, k: b.kicker, ti: b.title, sb: b.sub || '', a: r2(b.age), d: b.dur };
}
function addSnapshotPassives(s) {
  if (passiveProjectiles.length) s.pp = passiveProjectiles.map(snapPassiveProjectile);
  if (passiveZones.length) s.pz = passiveZones.map(snapPassiveZone);
}
function addSnapshotEntities(s) {
  if (enemies.length) s.fo = enemies.map(snapEnemy);
  if (pickups.length) s.pk = pickups.map(snapPickup);
  // Every ground marker goes over the wire with its full shape, place, size
  // and timing (age + charge time) so each client draws the same tell.
  if (telegraphs.length) s.tg = telegraphs.map(snapTelegraph);
  if (rings.length) s.rg = rings.map(snapRing);
  if (projectiles.length) s.pj = projectiles.map(snapProjectile);
  addSnapshotPassives(s);
  if (bursts.length) s.bs = bursts.map(snapBurst);
  if (texts.length) s.tx = texts.map(snapText);
}
function addSnapshotStateSections(s) {
  if (game.state === 'upgrade') s.fb = leaderboardRows(game.fightDamage);
  if (game.state === 'lobby') s.ro = rosterOf();
  if (game.state === 'ended' && game.endInfo) s.en = game.endInfo;
  if (netFx.length) s.fx = netFx;
  s.ai = game.arenaIntroActive ? 1 : 0;
  if (game.arenaIntroActive) s.aif = arenaEntranceFrame();
}
/**
 * Build one state snapshot for guests. Empty lists and slow-changing fields
 * are left out to keep the message small; hostSendSnapshot() builds a full
 * snapshot when structure changes.
 * @param {boolean} full include boons, picks and upgrade choices
 * @returns {object} snapshot payload (see docs/API.md for the field table)
 */
function buildSnapshot(full) {
  const s = {
    st: game.state, t: r2(game.time), ri: game.roundIndex, sc: game.score, be: game.best, nb: !!game.newBest,
    ki: game.kills, co: game.combo, ct: r2(game.comboTimer), mc: game.maxCombo, rt: r2(game.runTime),
    shake: r1(game.shake), rf: r2(game.redFlash), bf: r2(game.blockFlash || 0),
    cy: game.cycle, ar: game.arena, pr: game.practice == null ? -1 : game.practice,
    df: difficultyFor(game.difficulty).id, rl: (typeof hasRunInProgress === 'function' && hasRunInProgress()) ? 1 : 0, uk: game.upgradeKind || '',
    sg: { a: game.stageActive ? 1 : 0, tot: game.stageTotal, kil: game.stageKilled, cl: r2(game.stageClearT), wv: game.stageWave || 0 },
    ps: players.map(p => snapPlayer(p, full)),
    b: boss ? snapBoss(boss) : null,
    bn: snapBanner(game.banner)
  };
  addSnapshotEntities(s);
  addSnapshotStateSections(s);
  return s;
}

/** Signature of the slow-changing snapshot fields (state, players, boons, picks). */
let structSigBuf = '';
function snapSigList(list) { return list ? list.join(',') : ''; }
function snapSigCore(p) {
  return [p.netId, p.slot, p.name, p.classId || '', snapSigList(p.upgrades), snapSigList(p.boonUpgrades), snapSigList(p.firedSurges), p.upgradePick || '', snapSigList(p.upgradeChoices)].join(':');
}
function snapSigBoonHistory(p) {
  return ':' + (p.boonsSeen ? p.boonsSeen.join(',') : '') + ':' + (p.boonsPicked ? p.boonsPicked.join(',') : '');
}
function structSigNow() {
  let sig = game.state + '|';
  for (const p of players) sig += snapSigCore(p) + snapSigBoonHistory(p) + '|';
  return sig + 'uk=' + (game.upgradeKind || '');
}

function hasOpenGuest() {
  for (const e of net.conns.values()) { if (e.player && e.conn && e.conn.open) return true; }
  return false;
}

function hostSendSnapshot() {
  if (net.mode !== 'host') return;
  const now = performance.now();
  if (!hasOpenGuest()) { netFx = []; net.lastSnapAt = now; return; }
  // Full snapshot when the party, state, boons or picks change, plus a 1 Hz
  // refresh so late or missed data heals itself.
  structSigBuf = structSigNow();
  const full = needsFullSnapshot(structSigBuf, net.structSig, now, net.lastFullSnapAt, FULL_SNAP_MS);
  if (full) { net.structSig = structSigBuf; net.lastFullSnapAt = now; }
  const payload = { t: 'snap', q: ++net.snapSeq, s: buildSnapshot(full) };
  for (const e of net.conns.values()) {
    if (!e.player || !e.conn || !e.conn.open) continue;
    safeSend(e.conn, payload);
  }
  netFx = [];
  net.lastSnapAt = now;
}

/* ---- guest side ---- */
// Invite links and the Join button open the class picker first: a guest always
// chooses a class before joining, so they never get the host's class.
function setJoinPickError(fromModes, msg) {
  if (fromModes) {
    setModeStatus(msg, 'err');
    focusEl(modeJoinCodeEl);
    return;
  }
  setMenuStatus(msg, 'err');
}
function canOpenJoinPick(fromModes) {
  if (game.state !== 'menu' && game.state !== 'modes') return false;
  if (namePickNeeded()) { promptForName(); return false; }
  if (typeof Peer === 'undefined') { setJoinPickError(fromModes, 'Could not load the multiplayer library. Check your connection and reload.'); return false; }
  return true;
}
function armJoinClassPicker(code) {
  pendingJoinCode = code;
  // Keep the Viking already chosen on the title screen ready to join; the
  // guest can still switch class in the picker before confirming.
  const preset = CLASS_BY_ID[save.class] ? save.class : 'bjorn';
  pendingJoinClass = preset;
  fillClassCards(joinClassCardsEl, preset);
  if (joinPickText) joinPickText.textContent = `ROOM ${code} · YOUR VIKING IS READY · CHANGE CLASS OR JOIN`;
  if (joinPickConfirm) { joinPickConfirm.disabled = false; setBtnText(joinPickConfirm, joinPickConfirmLabel, `JOIN AS ${classFor(preset).name}`); }
  menuEl.classList.add('hidden');
  if (multiplayerEl) multiplayerEl.classList.add('hidden');
  if (joinPickEl) joinPickEl.classList.remove('hidden');
  game.state = 'joining';
  try { const first = joinClassCardsEl && joinClassCardsEl.querySelector('.class-card.on'); if (first) first.focus(); } catch (err) { /* ignore */ }
}
function openJoinPick(rawCode, fromModes) {
  const modes = !!fromModes;
  if (!canOpenJoinPick(modes)) return;
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) { setJoinPickError(modes, 'Enter the room code from your friend.'); return; }
  pendingJoinFromModes = modes;
  if (modes) setModeStatus('', '');
  armJoinClassPicker(code);
}
function chooseJoinClass(id) {
  const cls = CLASS_BY_ID[id];
  if (!cls || game.state !== 'joining') return;
  pendingJoinClass = cls.id;
  syncClassCardsIn(joinClassCardsEl, cls.id);
  if (joinPickConfirm) { joinPickConfirm.disabled = false; setBtnText(joinPickConfirm, joinPickConfirmLabel, `JOIN AS ${cls.name}`); }
}
function cancelJoinPick() {
  if (game.state !== 'joining') return;
  const backToModes = pendingJoinFromModes;
  pendingJoinFromModes = false;
  pendingJoinCode = null; pendingJoinClass = null;
  if (joinPickEl) joinPickEl.classList.add('hidden');
  if (backToModes && multiplayerEl) {
    multiplayerEl.classList.remove('hidden'); game.state = 'modes'; setModeStatus('', '');
    focusEl(mode1v1Btn);
    return;
  }
  menuEl.classList.remove('hidden');
  game.state = 'menu';
  restoreMenuButtons();
  setMenuStatus('', '');
}
function confirmJoinPick() {
  if (game.state !== 'joining' || !pendingJoinCode || !pendingJoinClass) return;
  const code = pendingJoinCode, clsId = pendingJoinClass;
  // Keep the locked solo Viking intact; a PvE welcome saves the picked class.
  if (!hasRunInProgress()) { save.class = clsId; writeSave(); }
  pendingJoinCode = null; pendingJoinClass = null;
  pendingJoinFromModes = false;
  if (joinPickEl) joinPickEl.classList.add('hidden');
  joinRoom(code, clsId);
}
function joinRoomBlocked() {
  if (namePickNeeded()) { promptForName(); return true; }
  if (typeof Peer === 'undefined') { setMenuStatus('Could not load the co-op library. Check your connection and reload.', 'err'); return true; }
  return game.state === 'connecting';
}
function resetGuestRoomNet(code, pickedCls) {
  destroyPeer();
  resetInput();
  // The host's welcome says whether this is PvE or PvP. A PvE guest
  // starts clean (reset happens on welcome); a PvP guest keeps the solo saga.
  net.pvp = false; net.lastHostSeenAt = 0; net.pickerBeatAt = 0;
  net.modeId = 'pve';
  net.snapSeq = 0; net.lastSnapSeq = 0; net.inputSeq = 0;
  net.ackSupported = false; net.lastAckedInputSeq = 0; net.lastInputSentSeq = 0; net.inputUnackedSince = 0;
  net.mode = 'guest'; net.code = code; net.myId = 0; net.hostId = hostPeerId(code);
  net.welcome = false; net.status = 'connecting'; net.joinAttempts = 0; net.conn = null; net.conns = new Map();
  net.pickClass = pickedCls.id;
  lastJoinCode = code; lastJoinClass = pickedCls.id;
  clearRaidVisuals();
  hideAllOverlays();
  menuEl.classList.remove('hidden');
  game.state = 'connecting';
  startBtn.disabled = true; multiplayerBtn.disabled = true;
  if (modeJoinBtn) modeJoinBtn.disabled = true;
  if (modeJoinCodeEl) modeJoinCodeEl.disabled = true;
  setMenuStatus(`Reaching room ${code}...`, '');
}
function onGuestPeerOpenEvent(peer) {
  if (net.peer === peer && net.mode === 'guest' && !net.welcome) connectGuestToHost();
}
function onGuestPeerErrorEvent(peer, err) {
  if (net.peer === peer) onGuestPeerError(err);
}
function onGuestPeerDisconnectedEvent(peer) {
  if (net.peer !== peer || net.welcome || peer.destroyed) return;
  try { peer.reconnect(); } catch (err) { /* ignore */ }
}
function guestJoinFailed() {
  goToMenu(JOIN_BLOCKED_NOTE, 'err');
}
function retryGuestJoin() {
  if (game.state === 'connecting') return;
  if (!lastJoinCode || !lastJoinClass) return;
  if (typeof loadNetIceServers === 'function') loadNetIceServers();
  joinRoom(lastJoinCode, lastJoinClass);
}
function openGuestPeer(code) {
  if (typeof loadNetIceServers === 'function') loadNetIceServers();
  try {
    const peer = new Peer(netPeerOptions());
    net.peer = peer;
    peer.on('open', () => onGuestPeerOpenEvent(peer));
    peer.on('error', (err) => onGuestPeerErrorEvent(peer, err));
    peer.on('disconnected', () => onGuestPeerDisconnectedEvent(peer));
  } catch (err) {
    guestJoinFailed();
    return false;
  }
  net.timeoutTimer = setTimeout(() => {
    if (net.mode === 'guest' && !net.welcome) guestJoinFailed();
  }, 12000);
  return true;
}
function joinRoom(rawCode, classId) {
  if (joinRoomBlocked()) return;
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) { setMenuStatus('Enter the room code from your friend.', 'err'); try { modeJoinCodeEl.focus(); } catch (e) { /* ignore */ } return; }
  const pickedCls = CLASS_BY_ID[classId];
  if (!pickedCls) { openJoinPick(code); return; }
  resetGuestRoomNet(code, pickedCls);
  openGuestPeer(code);
}

function dropHalfOpenGuestConn() {
  if (!net.conn) return;
  const old = net.conn; net.conn = null;
  try { old.close(); } catch (err) { /* ignore */ }
}
function openGuestDataConn() {
  try { return net.peer.connect(net.hostId, { reliable: true }); } catch (err) { handleGuestConnectFail(); return null; }
}
function onGuestConnOpen(conn) {
  if (net.conn !== conn || net.mode !== 'guest') return;
  safeSend(conn, { t: 'join', name: save.name || '', cl: net.pickClass || 'bjorn', bs: save.boonsSeen || [], bp: save.boonsPicked || [] });
  setMenuStatus(`Reaching room ${net.code}...`, '');
}
function onGuestConnData(conn, data) {
  if (net.conn !== conn || net.mode !== 'guest') return;
  handleGuestData(data, conn);
}
function bindGuestConn(conn) {
  conn.on('open', () => onGuestConnOpen(conn));
  conn.on('data', (data) => onGuestConnData(conn, data));
  conn.on('close', () => { onGuestConnClosed(conn); });
  conn.on('error', () => { onGuestConnClosed(conn); });
}
function connectGuestToHost() {
  if (net.mode !== 'guest' || !net.peer || net.welcome) return;
  // Drop a half-open connection from an earlier attempt before retrying.
  dropHalfOpenGuestConn();
  const conn = openGuestDataConn();
  if (!conn) return;
  net.conn = conn;
  net.joinAttempts++;
  bindGuestConn(conn);
}

function handleGuestConnectFail() {
  if (net.mode !== 'guest' || net.welcome) return;
  if (net.joinAttempts >= 8) { guestJoinFailed(); return; }
  if (net.retryTimer) return;
  net.retryTimer = setTimeout(() => {
    net.retryTimer = null;
    if (net.mode === 'guest' && !net.welcome && net.peer && !net.peer.destroyed) connectGuestToHost();
  }, 650);
}

function onGuestPeerError(err) {
  if (net.mode !== 'guest' || net.welcome) return;
  const type = err && err.type;
  if (type === 'peer-unavailable') { handleGuestConnectFail(); return; }
  if (isRetryableHostError(type)) guestJoinFailed();
}

function onGuestConnClosed(conn) {
  if (net.mode !== 'guest' || net.conn !== conn) return;
  if (net.welcome) {
    if (net.pvp) {
      const word = pvpRoomWord();
      if (game.state === 'lobby') { goToMenu(`The host closed the ${word} room.`, ''); return; }
      if (game.state === 'playing' || game.state === 'paused') {
        net.conn = null;
        // No rematch is possible after the host left: drop the PeerJS handle
        // and its timers now instead of keeping the connection alive.
        destroyPeer();
        const info = {
          pvp: true, abandoned: true, title: 'THE HOST LEFT', text: `The host left the ${word}.`,
          winnerId: null, winnerName: '', loserId: null, loserName: ''
        };
        game.state = 'ended'; game.endInfo = info;
        resetInput();
        showDuelEnd(info, true);
        return;
      }
      goToMenu(`The host left the ${word}.`, '');
      return;
    }
    goToMenu('The host closed the raid.', ''); return;
  }
  handleGuestConnectFail();
}

function fullRoomMessage(data) {
  if (!data.pv) return 'That warband is full (4 Vikings max).';
  if (normalizePvpMode(data.md) === '1v1') return 'That duel is already full (2 fighters max).';
  return 'That room is already full (4 fighters max).';
}
function guestHandleFull(data) {
  goToMenu(fullRoomMessage(data), 'err');
}
function guestHandleBusy() {
  goToMenu('That duel is already in progress.', 'err');
}
function guestHandleNameBad() {
  // The host refused this name. Drop a refused saved name and ask for a new one.
  if (!nameAllowed(save.name)) { save.name = ''; writeSave(); }
  goToMenu(NAME_REJECT_MSG, 'err');
  if (menuNameEl) { setNameError(menuNameEl, true); try { menuNameEl.focus(); } catch (err) { /* ignore */ } }
}
function applyGuestWelcomeSaga() {
  // A duel guest keeps every bit of solo progress. A co-op guest starts
  // clean once the raid begins; joining the lobby keeps a saved solo run and
  // its locked Viking until the host actually starts.
  const lockedSolo = hasRunInProgress();
  if (!net.pvp && !lockedSolo) resetSagaProgress();
  if (!net.pvp && !lockedSolo && net.pickClass && CLASS_BY_ID[net.pickClass]) { save.class = net.pickClass; writeSave(); }
}
function clearGuestJoinTimers() {
  if (net.timeoutTimer) { clearTimeout(net.timeoutTimer); net.timeoutTimer = null; }
  if (net.retryTimer) { clearTimeout(net.retryTimer); net.retryTimer = null; }
}
function guestWelcomeRoster(data) {
  const slot = Math.max(0, Math.floor(finiteOr(data.slot, 0)));
  const wcls = classFor(data.cl || net.pickClass || save.class);
  const wpal = PALETTES[wcls.palette] || PALETTES[0];
  const nm = cleanPlayerName(typeof data.name === 'string' ? data.name : '', 32) || wcls.name;
  const wel = [{ id: net.myId, slot, name: nm, color: wpal.accent, cl: wcls.id }];
  game.lobbyRoster = wel;
  return wel;
}
function guestHandleWelcome(data) {
  if (net.welcome) return;
  net.pvp = !!data.pv;
  net.modeId = net.pvp ? normalizePvpMode(data.md) : 'pve';
  net.welcome = true; net.myId = finiteOr(data.id, 0); net.status = 'joined';
  net.lastSnapSeq = 0; net.inputSeq = 0;
  net.ackSupported = data.ak === 1; net.lastAckedInputSeq = 0; net.lastInputSentSeq = 0; net.inputUnackedSince = 0;
  net.lastHostSeenAt = performance.now();
  applyGuestWelcomeSaga();
  clearGuestJoinTimers();
  if (data.code) net.code = normalizeRoomCode(data.code);
  resetInput();
  restoreMenuButtons();
  game.state = 'lobby';
  game.difficulty = difficultyFor(data.df).id;
  net.hostRunLocked = !!data.rl;
  const wel = guestWelcomeRoster(data);
  showLobby(wel, false);
  setLobbyStatus(net.pvp ? 'Joining the duel room...' : 'Joining the warband...', 'ok');
}
function noteGuestInputAck(seq) {
  if (!net.ackSupported) return;
  const sq = finiteOr(seq, 0);
  if (sq <= (net.lastAckedInputSeq || 0)) return;
  net.lastAckedInputSeq = sq;
  net.inputUnackedSince = 0;
}
function noteGuestInputSent(now, seq) {
  if (!net.ackSupported) return;
  net.lastInputSentSeq = seq;
  if (!net.inputUnackedSince) net.inputUnackedSince = now;
}
function guestHandleSnap(data) {
  if (!net.welcome) return;
  if (typeof data.q === 'number' && isFinite(data.q)) {
    if (data.q <= (net.lastSnapSeq || 0)) return;
    net.lastSnapSeq = data.q;
  }
  applySnapshot(data.s);
  if (game.state === 'playing' || game.state === 'paused') syncHud();
  // A hidden guest (including one that enters play while already hidden) keeps
  // answering snapshots with a neutral cancel packet so the host knows it is away.
  guestAnswerAwayIfHidden();
}
const GUEST_DATA_HANDLERS = {
  full: guestHandleFull,
  busy: guestHandleBusy,
  namebad: guestHandleNameBad,
  welcome: guestHandleWelcome,
  snap: guestHandleSnap
};
function guestDataHandler(type) {
  return Object.prototype.hasOwnProperty.call(GUEST_DATA_HANDLERS, type) ? GUEST_DATA_HANDLERS[type] : null;
}
function handleGuestData(data, conn) {
  if (!data || typeof data !== 'object') return;
  if (!allowNetMessage(conn, GUEST_MSG_MAX)) return;
  net.lastHostSeenAt = performance.now();
  const handler = guestDataHandler(data.t);
  if (typeof handler !== 'function') return;
  try { handler(data, conn); } catch (err) { /* malformed host message: ignore and stay playable */ }
}

function showGuestPause(show) {
  const card = pauseEl.querySelector('.pause-card');
  if (!card) return;
  if (show) { card.classList.remove('local-pause'); card.classList.add('guest'); pauseEl.classList.remove('hidden'); }
  else if (card.classList.contains('guest') || card.classList.contains('local-pause')) {
    card.classList.remove('guest', 'local-pause');
    pauseEl.classList.add('hidden');
    if (quitBtn) setBtnText(quitBtn, quitBtnLabel, 'QUIT RUN');
  }
}

/* Guest snapshot scratch space. Two buffers per list swap each snapshot so
   the previous list stays readable while the next one is filled. Every object
   (and projectile trail array/point) is reused by position; the old buffer is
   cleared after its live objects move to the next buffer, so no list grows
   past the current wire count. Players and enemies also reuse by id. */
const snapPlayerBufs = [[], []];
const snapEnemyBufs = [[], []];
const snapPickupBufs = [[], []];
const snapTelegraphBufs = [[], []];
const snapRingBufs = [[], []];
const snapProjectileBufs = [[], []];
const snapBurstBufs = [[], []];
const snapTextBufs = [[], []];
const snapPassiveProjBufs = [[], []];
const snapPassiveZoneBufs = [[], []];
const snapPickupFree = [], snapTelegraphFree = [], snapRingFree = [];
const snapProjectileFree = [], snapBurstFree = [], snapTextFree = [], snapPassiveProjFree = [], snapPassiveZoneFree = [];
const snapTrailPointFree = [];
let snapPlayerBufIdx = 0, snapEnemyBufIdx = 0;
let snapPickupBufIdx = 0, snapTelegraphBufIdx = 0, snapRingBufIdx = 0;
let snapProjectileBufIdx = 0, snapBurstBufIdx = 0, snapTextBufIdx = 0, snapPassiveProjBufIdx = 0, snapPassiveZoneBufIdx = 0;

/* Hard caps on wire snapshot lists and effects: a hostile host cannot make a
   guest allocate or draw an unbounded crowd. Caps sit far above real fights. */
const SNAP_PLAYERS_MAX = 4, SNAP_ENEMIES_MAX = 64, SNAP_PICKUPS_MAX = 24,
  SNAP_TELEGRAPHS_MAX = 64, SNAP_RINGS_MAX = 48, SNAP_PROJECTILES_MAX = 160,
  SNAP_BURSTS_MAX = 96, SNAP_TEXTS_MAX = 96, SNAP_FX_MAX = 32, SNAP_TRAIL_MAX = 12,
  SNAP_PASSIVE_PROJECTILES_MAX = 32, SNAP_PASSIVE_ZONES_MAX = 8;
/** Treat a missing or non-array snapshot list as empty and cap its length. */
function snapshotProjectileInArena(p) {
  if (typeof ARENA !== 'object' || !ARENA) return true;
  const arena = ARENA;
  const pad = Math.max(0, Number(p.r)) || 0;
  const rx = Math.max(1, arena.rx - pad), ry = Math.max(1, arena.ry - pad * .72);
  const nx = ((Number(p.x) || 0) - arena.cx) / rx, ny = ((Number(p.y) || 0) - arena.cy) / ry;
  return nx * nx + ny * ny <= 1;
}
function snapList(v, cap) {
  if (!Array.isArray(v)) return [];
  if (cap == null) return v;
  return v.length > cap ? v.slice(0, cap) : v;
}

/** Finite number or a fallback; keeps NaN/objects from a malformed message out of state. */
function finiteOr(v, fb) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

/** Sanitise one damage-board row from a guest snapshot or host message. */
function sanitizeBoardRow(r) {
  if (!r || typeof r !== 'object') return null;
  const kind = (r.kind === 'players' || r.kind === 'enemies' || r.kind === 'env') ? r.kind : 'env';
  const share = Math.max(0, Math.min(1, finiteOr(r.share, 0)));
  return {
    kind,
    name: Core.cleanPlayerName(typeof r.name === 'string' ? r.name : '', 80),
    color: r.color == null ? null : Core.safeColor(r.color, '#b5382c'),
    amount: Math.max(0, Math.round(finiteOr(r.amount, 0))),
    share
  };
}

/** Copy a damage board with a bounded row count and safe colours. */
function sanitizeBoard(b) {
  if (!b || typeof b !== 'object' || !Array.isArray(b.rows)) return null;
  const rows = [];
  for (const r of b.rows.slice(0, 64)) {
    const row = sanitizeBoardRow(r);
    if (row) rows.push(row);
  }
  const total = Math.max(0, Math.round(finiteOr(b.total, rows.reduce((sum, r) => sum + r.amount, 0))));
  return { rows, total };
}

function sanitizeRosterRow(r, cap) {
  const slot = Math.floor(finiteOr(r.slot, -1));
  if (slot < 0 || slot >= cap) return null;
  return {
    slot,
    id: finiteOr(r.id, -1),
    name: cleanPlayerName(typeof r.name === 'string' ? r.name : '', 32),
    color: Core.safeColor(r.color, '#d9c49b'),
    cl: CLASS_BY_ID[r.cl] ? r.cl : null
  };
}
/** Copy a lobby roster, keeping only valid slots and safe colours. */
function sanitizeRoster(ro) {
  const out = [];
  if (!Array.isArray(ro)) return out;
  const cap = maxPlayers();
  for (const r of ro.slice(0, cap)) {
    if (!r || typeof r !== 'object') continue;
    const row = sanitizeRosterRow(r, cap);
    if (!row) continue;
    if (out.some(x => x.slot === row.slot)) continue;
    out.push(row);
  }
  return out;
}

function endCopyText(raw, max, fallback) {
  return typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff<>]/g, '').slice(0, max) : fallback;
}
function endRunId(raw) {
  return typeof raw === 'string' ? raw.replace(/[^a-z0-9-]/gi, '').slice(0, 32) : null;
}
function endBoardCopy(raw) {
  return sanitizeBoard(raw) || { rows: [], total: 0 };
}
function sanitizeEndCore(en) {
  return {
    victory: !!en.victory,
    practice: !!en.practice,
    newBest: !!en.newBest,
    pvp: false,
    cycle: Math.max(1, Math.floor(finiteOr(en.cycle, 1))),
    roundIndex: Math.max(0, Math.floor(finiteOr(en.roundIndex, 0))),
    title: endCopyText(en.title, 120, ''),
    kicker: endCopyText(en.kicker, 120, ''),
    text: endCopyText(en.text, 1200, ''),
    next: endCopyText(en.next, 300, ''),
    score: finiteOr(en.score, 0),
    best: finiteOr(en.best, 0),
    kills: Math.max(0, Math.floor(finiteOr(en.kills, 0))),
    maxCombo: Math.max(0, Math.floor(finiteOr(en.maxCombo, 0))),
    runTime: Math.max(0, finiteOr(en.runTime, 0)),
    boons: Math.max(0, Math.floor(finiteOr(en.boons, 0))),
    board: endBoardCopy(en.board),
    party: cleanParty(en.party, CLASS_IDS),
    runId: endRunId(en.runId)
  };
}
function sanitizeDuelEndInfo(en) {
  return {
    pvp: true,
    abandoned: !!en.abandoned,
    silent: !!en.silent,
    title: endCopyText(en.title, 120, ''),
    text: endCopyText(en.text, 300, ''),
    winnerId: en.winnerId == null ? null : finiteOr(en.winnerId, null),
    loserId: en.loserId == null ? null : finiteOr(en.loserId, null),
    winnerName: endCopyText(en.winnerName, 32, ''),
    loserName: endCopyText(en.loserName, 32, ''),
    winnerTeam: en.winnerTeam == null ? null : finiteOr(en.winnerTeam, null)
  };
}
/** Validate the end/duel result payload a host sends to its guests. */
function sanitizeEndInfo(en) {
  if (!en || typeof en !== 'object') return null;
  return en.pvp ? sanitizeDuelEndInfo(en) : sanitizeEndCore(en);
}

/** Apply the scalar game fields of a guest snapshot. */
function applySnapshotMeta(s) {
  game.time = finiteOr(s.t, game.time); game.roundIndex = Math.max(0, Math.floor(finiteOr(s.ri, game.roundIndex)));
  game.score = finiteOr(s.sc, game.score); game.best = finiteOr(s.be, game.best); game.newBest = !!s.nb;
  game.kills = Math.max(0, Math.floor(finiteOr(s.ki, game.kills))); game.combo = Math.max(0, Math.floor(finiteOr(s.co, game.combo)));
  game.comboTimer = Math.max(0, finiteOr(s.ct, game.comboTimer)); game.maxCombo = Math.max(0, Math.floor(finiteOr(s.mc, game.maxCombo)));
  game.runTime = Math.max(0, finiteOr(s.rt, game.runTime));
  game.shake = Math.max(0, finiteOr(s.shake, 0)); game.redFlash = Math.max(0, finiteOr(s.rf, 0)); game.blockFlash = Math.max(0, finiteOr(s.bf, 0));
  game.cycle = Math.max(1, Math.floor(finiteOr(s.cy, 1))); game.arena = Math.max(0, Math.floor(finiteOr(s.ar, 0)));
  game.practice = (typeof s.pr === 'number' && s.pr >= 0) ? Math.floor(s.pr) : null;
  game.difficulty = difficultyFor(s.df || game.difficulty).id;
  net.hostRunLocked = !!s.rl;
  game.upgradeKind = typeof s.uk === 'string' ? s.uk : '';
  const sg = (s.sg && typeof s.sg === 'object') ? s.sg : {};
  game.stageActive = !!sg.a; game.stageTotal = Math.max(0, finiteOr(sg.tot, 0)); game.stageKilled = Math.max(0, finiteOr(sg.kil, 0));
  game.stageClearT = Math.max(0, finiteOr(sg.cl, 0)); game.stageWave = Math.max(0, Math.min(2, Math.floor(finiteOr(sg.wv, 0))));
  game.endInfo = sanitizeEndInfo(s.en);
  game.fightBoard = sanitizeBoard(s.fb);
  applySnapshotArenaEntrance(s);
}

/** Rebuild the guest player list, reusing player objects and the dashDir object. */
function applySnapPlayerIdentity(p, o, cls, pal, myId) {
  const nm = cleanPlayerName(typeof o.nm === 'string' ? o.nm : '', 14);
  p.classId = cls.id; p.slot = safeSpawnSlot(finiteOr(o.sl, p.slot || 0));
  p.name = nm || cls.name; p.title = cls.role; p.color = pal.accent; p.palette = pal.art;
  p.weapon = WEAPONS[cls.weapon] || WEAPONS.unarmed;
  if (Array.isArray(o.bu)) p.boonUpgrades = Core.cleanBoonList(o.bu, UPGRADE_IDS);
  if (Array.isArray(o.surge)) p.firedSurges = cleanSurgeList(o.surge);
  if (Array.isArray(o.up)) { p.upgrades = Core.cleanBoonList(o.up, UPGRADE_IDS); p.stats = statsFor(p.upgrades, p.classId, p.boonUpgrades); }
  else if (!Array.isArray(p.upgrades)) { p.upgrades = []; p.stats = statsFor(p.upgrades, p.classId, p.boonUpgrades); }
  p.isLocal = (o.i === myId); p.netIsRemote = false;
}
function snapFallback(v, fb) { return v == null ? fb : v; }
function applySnapPlayerMotion(p, o) {
  const sx = finiteOr(o.x, snapFallback(p.x, 0)), sy = finiteOr(o.y, snapFallback(p.y, 0));
  // Keep synced players on the arena floor ellipse, never a host-sent corner
  // outside it (the fallback keeps bare test contexts working).
  if (Core && typeof Core.clampToArenaFloor === 'function' && typeof ARENA !== 'undefined') {
    const pt = Core.clampToArenaFloor(sx, sy, 22, ARENA);
    p.x = pt.x; p.y = pt.y;
  } else { p.x = clamp(sx, 0, W); p.y = clamp(sy, 0, H); }
  p.knockX = finiteOr(o.kx, 0); p.knockY = finiteOr(o.ky, 0);
  p.hp = finiteOr(o.hp, p.hp); p.maxHp = Math.max(1, finiteOr(o.mhp, snapFallback(p.maxHp, 1)));
  p.aimAngle = finiteOr(o.aa, snapFallback(p.aimAngle, 0)); p.aimX = finiteOr(o.ax, snapFallback(p.aimX, 1)); p.aimY = finiteOr(o.ay, snapFallback(p.aimY, 0));
  p.faceX = finiteOr(o.fx, snapFallback(p.faceX, 1));
  if (o.fa != null) p.faceAng = finiteOr(o.fa, snapFallback(p.faceAng, 0));
  p.walkT = finiteOr(o.wt, snapFallback(p.walkT, 0)); p.moving = !!o.mv;
  p.comboIndex = finiteOr(o.ci, 0); p.lastAttackEnd = finiteOr(o.la, -10);
  p.dashT = finiteOr(o.dt, 0); p.dashCd = finiteOr(o.dc, 0);
}
function applySnapPlayerDash(p, o) {
  const dd = snapList(o.dd, 2);
  const dx = finiteOr(dd[0], 0), dy = finiteOr(dd[1], 0);
  if (p.dashDir && typeof p.dashDir === 'object') { p.dashDir.x = dx; p.dashDir.y = dy; }
  else p.dashDir = { x: dx, y: dy };
  p.hurtInvuln = finiteOr(o.hi, 0); p.dead = !!o.de; p.deathT = finiteOr(o.det, 0); p.flashT = finiteOr(o.fl, 0);
  p.queued = false; p.tapQueued = 0;
}
function applySnapPlayerCharge(p, o) {
  p.charging = !!o.cg; p.chargeT = finiteOr(o.cgt, 0); p.chargeHoldT = finiteOr(o.chd, 0); p.chargeReadyT = finiteOr(o.crt, 0); p.chargeExpiredHold = !!o.cex;
  if (!p.charging) { p.chargeReadyFired = false; p.chargeReadyFlashAt = -1; }
  else if (p.chargeReadyT > 0 && !p.chargeReadyFired) markChargeReady(p);
}
function applySnapPlayerBlock(p, o) {
  p.blocking = !!o.bl; p.blockBroken = !!o.bb; p.blockHitT = finiteOr(o.bh, 0);
  if (o.bt != null) p.blockT = finiteOr(o.bt, p.blockT || 0);
  if (typeof o.stm === 'number') p.stam = finiteOr(o.stm, p.stam);
}
function localSnapPickOverride(p, old, o, s) {
  return !!(p.isLocal && old && old.upgradePick && !o.pk && s.st === 'upgrade');
}
function resolveSnapUpgradePick(p, old, o, s) {
  if (localSnapPickOverride(p, old, o, s)) return old.upgradePick; // keep the local pick until the host confirms it
  if (typeof o.pk !== 'string') return null;
  if (UPGRADE_IDS.indexOf(o.pk) !== -1) return o.pk;
  return o.pk.indexOf('up:') === 0 && UPGRADE_IDS.indexOf(o.pk.slice(3)) !== -1 ? o.pk : null;
}
function resolveSnapUpgradeChoices(old, o) {
  // uc is sent only on full snapshots; an explicit null clears leftover choices.
  if (Object.prototype.hasOwnProperty.call(o, 'uc')) {
    const valid = typeof UPGRADE_CHOICE_IDS !== 'undefined' ? UPGRADE_CHOICE_IDS : UPGRADE_IDS;
    return Array.isArray(o.uc) ? Core.cleanBoonList(o.uc, valid, 3) : null;
  }
  return old ? old.upgradeChoices : null;
}
function applySnapPlayerUpgrades(p, o, old, s) {
  if (o.pk !== undefined) p.upgradePick = resolveSnapUpgradePick(p, old, o, s);
  else p.upgradePick = old ? old.upgradePick : null;
  p.upgradeChoices = resolveSnapUpgradeChoices(old, o);
}
function applySnapPlayerBoons(p, o) {
  // The host owns each player's boon history; keep this device's save in step.
  if (!(p.isLocal && Array.isArray(o.bs))) return;
  p.boonsSeen = Core.cleanBoonList(o.bs, UPGRADE_IDS);
  p.boonsPicked = Core.cleanBoonList(o.bp, UPGRADE_IDS);
  saveBoonHistory(p.boonsSeen, p.boonsPicked);
}
function snapPlayerAttackStats(p, atk, cgTier) {
  if (cgTier) return chargedAttackStats(p, cgTier, atk.ck || 0);
  return attackStats(p, atk.ty);
}
function applySnapPlayerAttack(p, o) {
  if (!o.atk || typeof o.atk !== 'object') { p.attack = null; return; }
  const cgTier = finiteOr(o.atk.cg, 0);
  const ck = finiteOr(o.atk.ck, 0);
  const ty = finiteOr(o.atk.ty, 1);
  const ast = snapPlayerAttackStats(p, { ty, ck }, cgTier);
  p.attack = { type: ty, t: finiteOr(o.atk.t, 0), dur: Math.max(.05, finiteOr(o.atk.dur, .3)), hitAt: Math.max(0, finiteOr(o.atk.hitAt, .1)), damage: ast.damage, range: ast.range, arc: ast.arc, width: ast.width, shape: ast.shape, heavy: ast.heavy, slow: ast.slow, lunge: ast.lunge, angle: finiteOr(o.atk.angle, 0), hitDone: !!o.atk.h, lunged: true, charge: cgTier, chargeK: ck };
}
function snapEaseFactor(dist) {
  if (dist < 120) return .78;
  return dist < 280 ? .3 : 0;
}
function canEaseLocalSnap(p, old) {
  return !p.dead && !old.dead && old.dashT <= 0 && p.dashT <= 0;
}
function shouldKeepLocalSwing(p, o, old) {
  return !o.atk && !!old.attack && !p.dead && old.attack.t < old.attack.dur - .06;
}
function easeLocalSnapPlayer(p, o, old) {
  if (!p.isLocal || !old) return;
  // keep the local swing animation smooth between snapshots
  if (shouldKeepLocalSwing(p, o, old)) p.attack = old.attack;
  if (!canEaseLocalSnap(p, old)) return;
  // ease toward the host position instead of snapping
  const dx = old.x - o.x, dy = old.y - o.y, dist = Math.hypot(dx, dy);
  const k = snapEaseFactor(dist);
  if (k) { p.x = o.x + dx * k; p.y = o.y + dy * k; }
}
function applySnapshotPlayer(o, old, s, myId) {
  const cls = classFor(o.cl || (old && old.classId));
  const pal = PALETTES[cls.palette] || PALETTES[0];
  const p = old || createPlayer(o.i, o.sl, false, cls.id);
  applySnapPlayerIdentity(p, o, cls, pal, myId);
  if (p.isLocal) noteGuestInputAck(o.sq);
  applySnapPlayerMotion(p, o);
  applySnapPlayerDash(p, o);
  applySnapPlayerCharge(p, o);
  applySnapPlayerBlock(p, o);
  applySnapPlayerUpgrades(p, o, old, s);
  applySnapPlayerBoons(p, o);
  applySnapPlayerAttack(p, o);
  easeLocalSnapPlayer(p, o, old);
  return p;
}
/** Rebuild the guest player list, reusing player objects and the dashDir object. */
function applySnapshotPlayers(s, myId) {
  const prevPlayers = Array.isArray(players) ? players : [];
  const nextPlayers = snapPlayerBufs[snapPlayerBufIdx ^= 1];
  nextPlayers.length = 0;
  for (const o of snapList(s.ps, SNAP_PLAYERS_MAX)) {
    if (!o || typeof o !== 'object') continue;
    const old = prevPlayers.find(x => x.netId === o.i);
    nextPlayers.push(applySnapshotPlayer(o, old, s, myId));
  }
  return nextPlayers;
}

function reusableSnapBoss(sb) {
  const sameBoss = boss && boss.key === sb.k && boss.cycle === game.cycle && boss.partySize === players.length && boss.difficulty === game.difficulty;
  if (sameBoss) return boss;
  const idx = Math.max(0, BOSSES.findIndex(d => d.key === sb.k));
  return makeBoss(idx, players.length, game.cycle, players, game.difficulty);
}
function applySnapshotBossFields(b, sb) {
  b.x = finiteOr(sb.x, b.x); b.y = finiteOr(sb.y, b.y);
  if (typeof clampObjToArena === 'function') clampObjToArena(b, typeof bossArenaMargin === 'function' ? bossArenaMargin(b) : 58);
  b.maxHp = Math.max(1, finiteOr(sb.mhp, b.maxHp)); b.hp = Math.max(0, finiteOr(sb.hp, b.hp));
  b.phase = Math.max(1, Math.min(2, Math.floor(finiteOr(sb.ph, b.phase))));
  b.tfImmune = sb.im === 1; b.state = typeof sb.st === 'string' ? sb.st : 'idle';
  b.introT = finiteOr(sb.it, 0); b.castT = finiteOr(sb.ct, 0); b.castDur = Math.max(.05, finiteOr(sb.cd, .05));
  b.act = typeof sb.ac === 'string' ? sb.ac : ''; b.recover = Math.max(0, finiteOr(sb.rc, 0)); b.timer = finiteOr(sb.tm, 0);
  b.dashT = Math.max(0, finiteOr(sb.dsh, 0)); b.faceX = finiteOr(sb.f, b.faceX) || 1; b.dieT = Math.max(0, finiteOr(sb.det, 0));
  b.breathT = Math.max(0, finiteOr(sb.bt, 0)); b.breathDir = finiteOr(sb.bd, 0); b.breathLen = Math.max(0, finiteOr(sb.bl, 0)); b.breathHalf = Math.max(0, finiteOr(sb.bh, 0)); b.moveT = finiteOr(sb.mt, 0);
  b.chargeDir = Array.isArray(sb.cdv) ? { x: finiteOr(sb.cdv[0], 0), y: finiteOr(sb.cdv[1], 0) } : null;
  b.pushX = finiteOr(sb.kx, 0); b.pushY = finiteOr(sb.ky, 0);
  b.burnT = Math.max(0, finiteOr(sb.bu, 0)); b.burnStacks = Math.max(0, Math.min(3, Math.floor(finiteOr(sb.bs, 0))));
  b.chillT = Math.max(0, finiteOr(sb.ch, 0)); b.chillSlow = finiteOr(sb.cs, 1);
  b.freezeT = Math.max(0, finiteOr(sb.fz, 0)); b.quagT = Math.max(0, finiteOr(sb.qg, 0)); b.quagSurgeT = Math.max(0, finiteOr(sb.qs, 0)); b.steamCd = Math.max(0, finiteOr(sb.sc, 0));
  b.pendingRage = false;
  if (Array.isArray(b.events)) b.events.length = 0; else b.events = [];
}
/** Sync the guest boss, reusing the boss object while key, cycle, party and difficulty match. */
function applySnapshotBoss(sb) {
  if (!sb || typeof sb !== 'object') { boss = null; return; }
  const b = reusableSnapBoss(sb);
  applySnapshotBossFields(b, sb);
  boss = b;
}

/** Find an enemy from the previous snapshot with the same id and kind. */
function findReusableSnapEnemy(list, id, kind) {
  for (let i = 0; i < list.length; i++) {
    const pe = list[i];
    if (pe && pe.id === id && pe.kind === kind) return pe;
  }
  return null;
}

/** Sync stage foes, reusing enemy objects by id and kind. */
function applySnapEnemyFields(e, o) {
  e.id = finiteOr(o.i, e.id); e.seed = finiteOr(o.sd, 0); e.x = finiteOr(o.x, e.x); e.y = finiteOr(o.y, e.y);
  e.maxHp = Math.max(1, finiteOr(o.mhp, e.maxHp)); e.hp = Math.max(0, finiteOr(o.hp, e.hp));
  e.faceX = finiteOr(o.fx, e.faceX) || 1; e.state = typeof o.st === 'string' ? o.st : 'idle'; e.stateT = Math.max(0, finiteOr(o.stt, 0));
  e.moving = !!o.mv; e.walkT = finiteOr(o.wt, 0); e.flashT = Math.max(0, finiteOr(o.fl, 0));
  e.spawnT = typeof o.sp === 'number' && isFinite(o.sp) ? o.sp : ENEMY_SPAWN_T * Math.max(.05, tuneNum('spawn.timing', 1));
  e.pushX = finiteOr(o.kx, 0); e.pushY = finiteOr(o.ky, 0);
  e.burnT = Math.max(0, finiteOr(o.bu, 0)); e.burnStacks = Math.max(0, Math.min(3, Math.floor(finiteOr(o.bs, 0))));
  e.chillT = Math.max(0, finiteOr(o.ch, 0)); e.chillSlow = finiteOr(o.cs, 1);
  e.freezeT = Math.max(0, finiteOr(o.fz, 0)); e.quagT = Math.max(0, finiteOr(o.qg, 0)); e.quagSurgeT = Math.max(0, finiteOr(o.qs, 0)); e.steamCd = Math.max(0, finiteOr(o.sc, 0));
}
function buildSnapEnemy(prevEnemies, o) {
  const kind = o.k === 'ranged' ? 'ranged' : 'melee';
  const x = finiteOr(o.x, ARENA.cx), y = finiteOr(o.y, ARENA.cy);
  const e = findReusableSnapEnemy(prevEnemies, o.i, kind) || createEnemyVisual(kind, x, y, finiteOr(o.sd, 0), game.roundIndex, game.stageWave || 0);
  e.kind = kind;
  applySnapEnemyFields(e, o);
  return e;
}
function applySnapshotEnemies(fo) {
  const prevEnemies = Array.isArray(enemies) ? enemies : [];
  const nextEnemies = snapEnemyBufs[snapEnemyBufIdx ^= 1];
  nextEnemies.length = 0;
  for (const o of snapList(fo, SNAP_ENEMIES_MAX)) {
    if (!o || typeof o !== 'object') continue;
    nextEnemies.push(buildSnapEnemy(prevEnemies, o));
  }
  enemies = nextEnemies;
}

function takeSnapItem(prev, n, free) {
  return prev[n] || free.pop() || {};
}

function releaseSnapTail(prev, live, free) {
  for (let i = live; i < prev.length; i++) free.push(prev[i]);
  prev.length = 0;
}

function snapDirForTelegraph(t, g) {
  if (g.sh === 'line') {
    const dir = t.lineDir && typeof t.lineDir === 'object' ? t.lineDir : (t.lineDir = {});
    dir.x = Math.cos(g.dr || 0); dir.y = Math.sin(g.dr || 0);
    return dir;
  }
  return g.sh === 'cone' ? (g.dr || 0) : 0;
}

function applySnapshotPickups(pk) {
  const prev = snapPickupBufs[snapPickupBufIdx];
  const next = snapPickupBufs[snapPickupBufIdx ^= 1];
  next.length = 0;
  let n = 0;
  for (const o of snapList(pk, SNAP_PICKUPS_MAX)) {
    if (!o || typeof o !== 'object') continue;
    const k = takeSnapItem(prev, n, snapPickupFree);
    n++;
    k.id = finiteOr(o.i, 0); k.x = finiteOr(o.x, 0); k.y = finiteOr(o.y, 0); k.heal = PICKUP_HEAL; k.t = Math.max(0, finiteOr(o.t, 0));
    k.life = Math.max(0, finiteOr(o.life, PICKUP_LIFE)); k.maxLife = PICKUP_LIFE; k.seed = finiteOr(o.sd, 0);
    next.push(k);
  }
  releaseSnapTail(prev, n, snapPickupFree);
  pickups = next;
}

function snapColor(value, fallback) {
  return typeof Core !== 'undefined' && Core && typeof Core.safeColor === 'function' ? Core.safeColor(value, fallback) : fallback;
}
function fillSnapshotTelegraphCore(t, g) {
  t.shape = (g.sh === 'circle' || g.sh === 'line' || g.sh === 'cone') ? g.sh : 'circle';
  t.x = finiteOr(g.x, 0); t.y = finiteOr(g.y, 0); t.r = Math.max(0, finiteOr(g.r, 0));
  t.dir = snapDirForTelegraph(t, { sh: t.shape, dr: finiteOr(g.dr, 0) });
  t.half = Math.max(0, finiteOr(g.ha, 0)); t.length = Math.max(0, finiteOr(g.le, 0)); t.width = Math.max(0, finiteOr(g.w, 0));
}

function fillSnapshotTelegraphFx(t, g) {
  t.delay = Math.max(.05, finiteOr(g.dl, .05)); t.t = Math.max(0, finiteOr(g.t, 0)); t.color = snapColor(g.c, '#ff5a32');
  t.fx = typeof g.f === 'string' ? g.f : null; t.style = typeof g.sk === 'string' ? g.sk : 'foe'; t.dead = false; t.onHit = null;
}

function applySnapshotTelegraphs(tg) {
  const prev = snapTelegraphBufs[snapTelegraphBufIdx];
  const next = snapTelegraphBufs[snapTelegraphBufIdx ^= 1];
  next.length = 0;
  let n = 0;
  for (const g of snapList(tg, SNAP_TELEGRAPHS_MAX)) {
    if (!g || typeof g !== 'object') continue;
    const t = takeSnapItem(prev, n, snapTelegraphFree);
    n++;
    fillSnapshotTelegraphCore(t, g);
    fillSnapshotTelegraphFx(t, g);
    next.push(t);
  }
  releaseSnapTail(prev, n, snapTelegraphFree);
  telegraphs = next;
}

function clearHitIds(hitIds) {
  for (const key in hitIds) delete hitIds[key];
}

function fillSnapshotRing(k, r) {
  k.x = finiteOr(r.x, 0); k.y = finiteOr(r.y, 0); k.r = Math.max(0, finiteOr(r.r, 0)); k.thickness = Math.max(0, finiteOr(r.th, 0)); k.color = snapColor(r.c, '#ff8a3a');
  k.age = Math.max(0, finiteOr(r.age, 0)); k.speed = finiteOr(r.sp, 0); k.damage = 0; k.maxR = Math.max(1, finiteOr(r.mx, 1e9)); k.style = typeof r.sk === 'string' ? r.sk : 'foe';
  if (!k.hitIds || typeof k.hitIds !== 'object') k.hitIds = {};
  else clearHitIds(k.hitIds);
}

function applySnapshotRings(rg) {
  const prev = snapRingBufs[snapRingBufIdx];
  const next = snapRingBufs[snapRingBufIdx ^= 1];
  next.length = 0;
  let n = 0;
  for (const r of snapList(rg, SNAP_RINGS_MAX)) {
    if (!r || typeof r !== 'object') continue;
    const k = takeSnapItem(prev, n, snapRingFree);
    n++;
    fillSnapshotRing(k, r);
    next.push(k);
  }
  releaseSnapTail(prev, n, snapRingFree);
  rings = next;
}

function copySnapshotTrail(p, out) {
  const trail = Array.isArray(out.trail) ? out.trail : [];
  let tn = 0;
  for (const q of snapList(p.tr, SNAP_TRAIL_MAX)) {
    if (!Array.isArray(q)) continue;
    const pt = trail[tn] || snapTrailPointFree.pop() || {};
    pt.x = finiteOr(q[0], 0); pt.y = finiteOr(q[1], 0); trail[tn] = pt; tn++;
  }
  for (let i = tn; i < trail.length; i++) snapTrailPointFree.push(trail[i]);
  trail.length = tn;
  return trail;
}

function applySnapshotProjectiles(pj) {
  const prev = snapProjectileBufs[snapProjectileBufIdx];
  const next = snapProjectileBufs[snapProjectileBufIdx ^= 1];
  next.length = 0;
  let n = 0;
  for (const p of snapList(pj, SNAP_PROJECTILES_MAX)) {
    if (!p || typeof p !== 'object') continue;
    if (!snapshotProjectileInArena(p)) continue;
    const k = takeSnapItem(prev, n, snapProjectileFree);
    n++;
    k.kind = 'ember'; k.fx = typeof p.f === 'string' ? p.f : 'fireball'; k.x = finiteOr(p.x, 0); k.y = finiteOr(p.y, 0); k.vx = finiteOr(p.vx, 0); k.vy = finiteOr(p.vy, 0);
    k.r = Math.max(1, finiteOr(p.r, 8)); k.color = snapColor(p.c, '#ff8a3a'); k.dark = !!p.d; k.life = Math.max(0, finiteOr(p.l, 0)); k.age = Math.max(0, finiteOr(p.a, 0)); k.seed = finiteOr(p.sd, 0); k.damage = 0;
    k.trail = copySnapshotTrail(p, k);
    next.push(k);
  }
  releaseSnapTail(prev, n, snapProjectileFree);
  projectiles = next;
}

function applySnapshotPassiveProjectiles(pp) {
  const prev = snapPassiveProjBufs[snapPassiveProjBufIdx];
  const next = snapPassiveProjBufs[snapPassiveProjBufIdx ^= 1];
  next.length = 0;
  let n = 0;
  for (const p of snapList(pp, SNAP_PASSIVE_PROJECTILES_MAX)) {
    if (!p || typeof p !== 'object') continue;
    if (!snapshotProjectileInArena(p)) continue;
    const k = takeSnapItem(prev, n, snapPassiveProjFree);
    n++;
    k.passive = true; k.x = finiteOr(p.x, 0); k.y = finiteOr(p.y, 0); k.ang = finiteOr(p.an, 0);
    k.fx = typeof p.fx === 'string' ? p.fx : 'spell_icelance'; k.color = p.c ? snapColor(p.c, '#a9c4dc') : null;
    k.tint = p.tn ? snapColor(p.tn, '#c9655a') : null; k.age = Math.max(0, finiteOr(p.a, 0)); k.seed = finiteOr(p.sd, 0);
    k.r = Math.max(4, Math.min(64, finiteOr(p.r, PASSIVE_HIT_R))); k.id = typeof p.id === 'string' ? p.id : '';
    k.els = parseElementIds(p.el);
    next.push(k);
  }
  releaseSnapTail(prev, n, snapPassiveProjFree);
  passiveProjectiles = next;
}

function applySnapshotPassiveZones(pz) {
  const prev = snapPassiveZoneBufs[snapPassiveZoneBufIdx];
  const next = snapPassiveZoneBufs[snapPassiveZoneBufIdx ^= 1];
  next.length = 0;
  let n = 0;
  for (const z of snapList(pz, SNAP_PASSIVE_ZONES_MAX)) {
    if (!z || typeof z !== 'object') continue;
    const id = typeof z.id === 'string' && Core.passiveBoonIs(z.id) ? z.id : '';
    if (!id) continue;
    const k = takeSnapItem(prev, n, snapPassiveZoneFree);
    n++;
    k.owner = finiteOr(z.o, 0); k.id = id; k.x = finiteOr(z.x, 0); k.y = finiteOr(z.y, 0);
    k.r = Math.max(10, Math.min(4096, finiteOr(z.r, 80))); k.pulse = Math.max(0, Math.min(1, finiteOr(z.pu, 0)));
    k.color = Core.PASSIVE_BOONS[id].color; k.els = parseElementIds(z.el);
    next.push(k);
  }
  releaseSnapTail(prev, n, snapPassiveZoneFree);
  passiveZones = next;
}

function applySnapshotBursts(bs) {
  const prev = snapBurstBufs[snapBurstBufIdx];
  const next = snapBurstBufs[snapBurstBufIdx ^= 1];
  next.length = 0;
  let n = 0;
  for (const b of snapList(bs, SNAP_BURSTS_MAX)) {
    if (!b || typeof b !== 'object') continue;
    const k = takeSnapItem(prev, n, snapBurstFree);
    n++;
    k.id = finiteOr(b.i, 0); k.x = finiteOr(b.x, 0); k.y = finiteOr(b.y, 0); k.age = Math.max(0, finiteOr(b.a, 0)); k.dur = Math.max(.01, finiteOr(b.d, .3)); k.scale = Math.max(0, finiteOr(b.s, 1)); k.rot = finiteOr(b.r, 0); k.color = b.c ? snapColor(b.c, '#ff8a3a') : null;
    next.push(k);
  }
  releaseSnapTail(prev, n, snapBurstFree);
  bursts = next;
}

function applySnapshotTexts(tx) {
  const prev = snapTextBufs[snapTextBufIdx];
  const next = snapTextBufs[snapTextBufIdx ^= 1];
  next.length = 0;
  let n = 0;
  for (const t of snapList(tx, SNAP_TEXTS_MAX)) {
    if (!t || typeof t !== 'object') continue;
    const k = takeSnapItem(prev, n, snapTextFree);
    n++;
    k.x = finiteOr(t.x, 0); k.y = finiteOr(t.y, 0); k.vx = finiteOr(t.vx, 0); k.vy = finiteOr(t.vy, 0); k.text = typeof t.tx === 'string' ? t.tx.slice(0, 80) : ''; k.color = snapColor(t.c, '#e8dcc0');
    k.size = Math.max(1, finiteOr(t.s, 16)); k.weight = finiteOr(t.w, 600); k.life = Math.max(0, finiteOr(t.l, 0)); k.maxLife = Math.max(.01, finiteOr(t.ml, .6));
    next.push(k);
  }
  releaseSnapTail(prev, n, snapTextFree);
  texts = next;
}

/** Lobby roster echo and one-shot guest effects from a snapshot. */
function applySnapshotEvents(s) {
  if (Array.isArray(s.fx) && s.fx.length) applyGuestFx(s.fx);
  if (Array.isArray(s.ro)) {
    game.lobbyRoster = sanitizeRoster(s.ro);
    if (s.st === 'lobby') renderLobby(game.lobbyRoster, false);
  }
}

function applySnapshotLobby(s, prevState) {
  showGuestPause(false);
  setTouchVisible(false);
  const roster = Array.isArray(s.ro) ? sanitizeRoster(s.ro) : game.lobbyRoster;
  if (prevState !== 'lobby') showLobby(roster, false);
  const n = Array.isArray(s.ro) ? roster.length : players.length;
  const cap = maxPlayers();
  if (net.pvp) {
    const st = pvpLobbyStatus(n, true);
    setLobbyStatus(st[0], st[1]);
    return;
  }
  setLobbyStatus(n >= cap ? 'The warband is full. Waiting for the host...' : (n > 1 ? `Vikings gathered: ${n} / ${cap}. Waiting for the host...` : 'Waiting for the host...'), 'ok');
}

function guestArrivedFromLobby(prevState) {
  return prevState === 'lobby' || prevState === 'menu' || prevState === 'connecting';
}
function guestRaidClass() {
  const glp = getLocalPlayer();
  return glp && CLASS_BY_ID[glp.classId] ? glp.classId : null;
}
function clearGuestMemorySaga() {
  save.cycle = 1; save.upgrades = []; save.boonUpgrades = []; save.wave = 0;
  save.surges = []; save.highestBoss = 0;
  surgeQueue = []; game.cycle = 1;
  hudCache.boss = -1; hudCache.trial = ''; hudCache.boons = ''; hudCache.cycle = ''; hudCache.boonHint = ''; hudCache.bossName = '';
}
function resetGuestRaidOnStart(prevState) {
  if (net.pvp || !guestArrivedFromLobby(prevState)) return;
  // Starting a co-op raid ends any solo run the guest kept while in the lobby
  // and saves the raid class they picked there. If a solo run is active on
  // disk (another tab holds its Web Lock), keep that save and reset only the
  // in-memory guest fields so the solo run is not overwritten.
  const raidClass = guestRaidClass();
  if (save.runActive) {
    guestKeptSoloSave = true;
    clearGuestMemorySaga();
    return;
  }
  guestKeptSoloSave = false;
  resetSagaProgress();
  if (raidClass && raidClass !== save.class) { save.class = raidClass; writeSave(); }
}
function applySnapshotPlaying(s, prevState) {
  if (prevState === 'playing') return;
  resetGuestRaidOnStart(prevState);
  markControlsSeen(); hideControlsIntro(false);
  showGuestPause(false);
  hideAllOverlays();
  hud.classList.add('show'); hud.setAttribute('aria-hidden', 'false'); hud.classList.add('guest');
  setTouchVisible(true);
  resetInput();
  hudCache.hp = -1; hudCache.boss = -1; hudCache.name = ''; hudCache.bossName = ''; hudCache.party = ''; hudCache.trial = ''; hudCache.cycle = '';
  hudCache.diff = ''; hudCache.boons = ''; hudCache.boonHint = '';
}

function applySnapshotUpgrade(s, prevState) {
  if (prevState !== 'upgrade' && typeof closeSynergiesWindow === 'function') closeSynergiesWindow();
  if (prevState !== 'upgrade') resetGuestRaidOnStart(prevState);
  showGuestPause(false);
  setTouchVisible(false);
  const glp = getLocalPlayer();
  game.upgradeChoices = (glp && glp.upgradeChoices) || [];
  if (prevState !== 'upgrade') {
    resetInput();
    upgradeRenderKey = '';
    menuEl.classList.add('hidden'); endEl.classList.add('hidden'); pauseEl.classList.add('hidden'); lobbyEl.classList.add('hidden');
    hud.classList.add('show'); hud.setAttribute('aria-hidden', 'false'); hud.classList.add('guest');
    hudCache.hp = -1; hudCache.boss = -1; hudCache.party = '';
  }
  upgradeEl.classList.remove('hidden');
  renderUpgradeScreen();
  // B2: guests get the same 1.0 s lock from the moment their picker is shown.
  if (prevState !== 'upgrade') { beginUpgradeLock(performance.now()); globalThis.focusUpgradeDialog?.(); }
}

function applySnapshotPaused(s, prevState) {
  if (prevState !== 'paused') resetGuestRaidOnStart(prevState);
  if (prevState !== 'playing' && prevState !== 'paused') {
    hideAllOverlays();
    hud.classList.add('show'); hud.setAttribute('aria-hidden', 'false'); hud.classList.add('guest');
    hudCache.hp = -1; hudCache.boss = -1; hudCache.name = ''; hudCache.bossName = ''; hudCache.party = ''; hudCache.trial = '';
  }
  setTouchVisible(false);
  resetInput();
  showGuestPause(true);
  if (prevState === 'paused') pauseEl.classList.remove('hidden');
}

function applyGuestDuelEnded(info, prevState) {
  // Duel result: never resets the guest's solo saga, never writes a board run.
  if (prevState === 'ended' && duelEndEl && !duelEndEl.classList.contains('hidden')) {
    if (game.endInfo && !game.endInfo.abandoned && info && !info.abandoned) applyDuelRematchAvailability(false);
    return;
  }
  resetInput();
  showDuelEnd(info, true);
}
function applyGuestRaidEnded(info, prevState) {
  if (prevState === 'ended' && !endEl.classList.contains('hidden')) return;
  resetInput();
  // The party lost: clear this device's saga progress too, so a later solo
  // run or a rejoin cannot bring old boons back.
  if (info && !info.victory && !info.practice) resetSagaProgress();
  showEndScreen(info, true);
}
function applySnapshotEnded(s, prevState) {
  showGuestPause(false);
  setTouchVisible(false);
  const info = s.en || game.endInfo;
  if (info && info.pvp) applyGuestDuelEnded(info, prevState);
  else applyGuestRaidEnded(info, prevState);
}

/** Screen transitions for one guest snapshot, keyed by game.state. */
const SNAPSHOT_SCREENS = {
  lobby: applySnapshotLobby, playing: applySnapshotPlaying, upgrade: applySnapshotUpgrade,
  paused: applySnapshotPaused, ended: applySnapshotEnded
};
function applySnapshotScreen(s, prevState) {
  const fn = Object.prototype.hasOwnProperty.call(SNAPSHOT_SCREENS, s.st) ? SNAPSHOT_SCREENS[s.st] : null;
  if (typeof fn === 'function') fn(s, prevState);
}

/** Apply one host snapshot on a guest (see docs/API.md for the wire fields). */
function applySnapshot(s) {
  if (net.mode !== 'guest' || !net.welcome || !s || typeof s !== 'object') return;
  if (!Object.prototype.hasOwnProperty.call(SNAPSHOT_SCREENS, s.st)) return;
  const prevState = game.state;
  applySnapshotMeta(s);
  players = applySnapshotPlayers(s, net.myId);
  applySnapshotBoss(s.b);
  applySnapshotEnemies(snapList(s.fo));
  applySnapshotPickups(s.pk);
  applySnapshotTelegraphs(s.tg);
  applySnapshotRings(s.rg);
  applySnapshotProjectiles(s.pj);
  applySnapshotPassiveProjectiles(s.pp);
  applySnapshotPassiveZones(s.pz);
  applySnapshotBursts(s.bs);
  applySnapshotTexts(s.tx);
  game.banner = s.bn ? { type: s.bn.ty, kicker: s.bn.k, title: s.bn.ti, sub: s.bn.sb || '', age: s.bn.a, dur: s.bn.d } : null;
  applySnapshotEvents(s);
  game.state = s.st;
  applySnapshotScreen(s, prevState);
  // A guest warms the active or next round's FX plan straight from the
  // snapshot, even when the tab is throttled and frames run slowly.
  syncFxWarmPlan();
}

/** True when the guest has an open host connection. */
function guestCanSend() { return net.mode === 'guest' && !!net.conn && net.conn.open; }
/** Update the local guest's aim: mouse direction while active, else auto-aim. */
function guestUpdateAim(lp, now) {
  let ang = lp.aimAngle;
  if (now - input.mouseMovedAt < 2600) {
    // Guests aim from the middle of their sprite, just like the host.
    const o = Core.playerMidPoint(lp.x, lp.y);
    const dx = input.mx - o.x, dy = input.my - o.y;
    if (Math.hypot(dx, dy) > 5) ang = Core.screenToFloorAngle(dx, dy);
  } else {
    const auto = aimAtTargetFrom(lp);
    if (auto != null) ang = auto;
  }
  if (!isFinite(ang)) ang = lp.aimAngle;
  setPlayerAim(lp, ang);
}
/** Build the guest input packet; booleans are normalised by Core.inputSignature. */
function buildGuestInput(lp, mv, tap, dash, cancel) {
  const alive = game.state === 'playing' && !!lp && !lp.dead;
  const msg = {
    t: 'in', x: Math.round(mv.x * 100) / 100, y: Math.round(mv.y * 100) / 100,
    a: Math.round((lp ? lp.aimAngle : -Math.PI / 2) * 100) / 100,
    atk: alive && attackHeldLocal(),
    blk: alive && blockHeldLocal(),
    tap: tap,
    d: !!dash
  };
  if (cancel) msg.c = 1;
  return msg;
}
/** Urgent packets always go; held input goes on a 200 ms heartbeat or change. */
function guestInputDue(urgent, now, sig) {
  if (urgent) return true;
  if (now - (net.lastInputSentAt || 0) >= 200) return true;
  return sig !== net.lastInputSig;
}
/** One-shot actions (tap, dash) go out at once and skip the held-input cap. */
function guestInputUrgent(force, tap) {
  return !!force || tap > 0 || !!net.dashRequest;
}
function guestSendInput(force, cancel) {
  if (!guestCanSend()) return;
  const now = performance.now();
  const tap = input.tapQueued || 0;
  const urgent = guestInputUrgent(force, tap);
  if (!urgent && now - net.lastInputAt < INPUT_MS) return;
  const lp = getLocalPlayer();
  if (lp && !lp.dead) guestUpdateAim(lp, now);
  const dash = net.dashRequest;
  net.dashRequest = false;
  const msg = buildGuestInput(lp, getMoveInput(), tap, dash, cancel);
  msg.sq = ++net.inputSeq;
  input.tapQueued = 0;
  // Held input is sent only when it changes, with a 5 Hz heartbeat so a lost
  // packet cannot leave a key stuck. The rate cap is 20 Hz (INPUT_MS).
  const sig = inputSignature(msg);
  if (!guestInputDue(urgent, now, sig)) return;
  net.lastInputAt = now; net.lastInputSentAt = now; net.lastInputSig = sig;
  if (net.ackSupported) noteGuestInputSent(now, msg.sq);
  sendGuest(msg);
}

function guestUpdateRings(dt) {
  for (const r of rings) { if (r.speed > 0) r.r = Math.min(r.maxR || 1e9, r.r + r.speed * dt); }
}
function guestCanStartCharge(p) {
  // Local guest feel: a held attack only begins charging after the same hold
  // delay the host uses. The host stays the judge of every hit.
  return !!(p.isLocal && game.state === 'playing' && !p.dead && p.dashT <= 0 && !p.attack && !blockHeldLocal());
}
function guestApplyChargeInput(p, held, dt) {
  if (held && !p.charging) {
    if (p.chargeExpiredHold) p.chargeHoldT = 0;
    else {
      const hold = Core.chargeHoldStep(p.chargeHoldT || 0, dt, CHARGE_HOLD_DELAY);
      p.chargeHoldT = hold.holdT;
      if (hold.started) { p.charging = true; p.chargeT = 0; p.chargeReadyT = 0; p.chargeReadyFired = false; p.chargeReadyFlashAt = -1; }
    }
  } else if (!held) {
    p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = false;
    // Release returns the guest's model to normal at once; the host snapshot settles the hit.
    if (p.charging) { p.charging = false; p.chargeT = 0; }
  }
}
function guestUpdateChargeInput(p, dt) {
  if (!guestCanStartCharge(p)) return;
  guestApplyChargeInput(p, attackHeldLocal(), dt);
}
function guestUpdateBlockTimers(p, dt) {
  p.blockT = p.blocking ? (p.blockT || 0) + dt : 0;
  if (p.blockHitT > 0) p.blockHitT = Math.max(0, p.blockHitT - dt);
}
function guestTickPlayerAttack(p, dt) {
  if (p.attack) {
    p.attack.t += dt;
    if (p.attack.t >= p.attack.dur) { p.lastAttackEnd = game.time; p.attack = null; }
  }
}
function guestTickPlayerTimers(p, dt) {
  if (p.hurtInvuln > 0) p.hurtInvuln = Math.max(0, p.hurtInvuln - dt);
  if (p.counterT > 0) p.counterT = Math.max(0, p.counterT - dt);
  if (p.flashT > 0) p.flashT = Math.max(0, p.flashT - dt);
  if (p.dead) p.deathT += dt;
  if (p.dashT > 0) p.dashT = Math.max(0, p.dashT - dt);
  if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
}
function guestUpdatePlayer(p, dt) {
  guestUpdateBlockTimers(p, dt);
  guestTickPlayerAttack(p, dt);
  guestUpdateChargeInput(p, dt);
  guestFillCharge(p, dt);
  guestTickPlayerTimers(p, dt);
}
function guestLocalPlaying(lp) {
  return !!(lp && !lp.dead && game.state === 'playing');
}
function guestCanMoveLocal(lp) {
  return !!(guestLocalPlaying(lp) && lp.dashT <= 0);
}
function guestMoveLocal(lp, dt) {
  if (!guestCanMoveLocal(lp)) return;
  const mv = getMoveInput();
  const sp = PLAYER_SPEED * Math.max(.05, tuneNum('speed.player', 1)) * (lp.stats ? lp.stats.speed : 1) * (lp.attack ? (lp.attack.slow != null ? lp.attack.slow : (lp.attack.type === 2 ? .22 : .48)) : 1);
  const floorPt = Core.clampToArenaFloor(lp.x + mv.x * sp * dt, lp.y + mv.y * sp * dt, 22, ARENA);
  lp.x = floorPt.x; lp.y = floorPt.y;
  lp.moving = Math.hypot(mv.x, mv.y) > .12;
  if (lp.moving) {
    lp.walkT += dt;
    if (!lp.attack) setPlayerFacing(lp, Math.atan2(mv.y, mv.x));
  }
}
function guestCanHoldGuard(lp, bh) {
  return !!(bh && !lp.blockBroken && lp.stam > 0 && lp.dashT <= 0 && !lp.attack);
}
function guestGuardLocal(lp) {
  // the local guest shows the guard at once; the host stays the judge of hits
  if (!guestLocalPlaying(lp)) return;
  const bh = blockHeldLocal();
  if (!bh) lp.blockBroken = false;
  if (guestCanHoldGuard(lp, bh)) {
    if (!lp.blocking) { lp.blocking = true; lp.blockT = 0; }
    if (lp.charging) { lp.charging = false; lp.chargeT = 0; lp.chargeHoldT = 0; lp.chargeReadyT = 0; }
  } else lp.blocking = false;
}
function guestUpdateLocalControl(dt) {
  const lp = getLocalPlayer();
  if (lp && game.state === 'playing') spawnChargeParticlesFor(lp, dt);
  guestMoveLocal(lp, dt);
  guestGuardLocal(lp);
}
function guestUpdateAmbientFx(dt) {
  updateParticles(dt);
  updateBlood(dt);
  updateTexts(dt);
  updateAfterimages(dt);
  game.shake *= Math.exp(-11 * dt); if (game.shake < .05) game.shake = 0;
  game.redFlash = Math.max(0, game.redFlash - dt * 2.2);
  game.blockFlash = Math.max(0, (game.blockFlash || 0) - dt * 2.2);
}
function guestLocalUpdate(dt) {
  if (game.state === 'playing' && arenaEntranceActive()) {
    advanceGuestArenaEntrance(dt);
    return;
  }
  // Keep the host's ground markers running on the same clock between snapshots.
  // Host pause snapshots freeze the whole fight, so local combat timers stop too.
  if (game.state === 'playing') {
  for (const tg of telegraphs) { if (tg.t < tg.delay + .12) tg.t += dt; }
  guestUpdateRings(dt);
  for (const p of players) guestUpdatePlayer(p, dt);
  }
  guestUpdateLocalControl(dt);
  guestUpdateAmbientFx(dt);
}
function guestFillCharge(p, dt) {
  // smooth local fill for the model charge state between snapshots
  if (!(p.charging && !p.dead)) return;
  const full = chargeFullFor(p);
  if (p.chargeT < full) {
    p.chargeT = Math.min(full, p.chargeT + dt);
    p.chargeReadyT = 0;
    p.stam = Math.max(0, (p.stam == null ? STAM_MAX : p.stam) - STAM_DRAIN * dt);
  } else {
    const ready = advanceChargeReadyWindow(p, dt);
    if (ready.expired) {
      p.charging = false; p.chargeT = 0; p.chargeHoldT = 0; p.chargeReadyT = 0; p.chargeExpiredHold = true;
    }
  }
}

function netTick() {
  const now = performance.now();
  if (net.mode === 'host') hostNetTick(now);
  else if (net.mode === 'guest') guestNetTick(now);
}
function closeConnQuietly(conn) {
  try { conn.close(); } catch (err) { /* ignore */ }
}
function checkSilentPvpRivals(now) {
  // A silent rival during a duel is treated as gone, even if the socket hangs.
  if (!net.pvp || game.state !== 'playing') return;
  // Close the first silent rival link; the round then ends as abandoned, so
  // stop instead of allocating an array from the map every frame.
  for (const e of net.conns.values()) {
    if (!e.player || !e.conn) continue;
    if (now - (e.lastSeen || now) > 7000) {
      const deadConn = e.conn;
      closeConnQuietly(deadConn);
      onHostConnClosed(deadConn);
      break;
    }
  }
}
/** True during the arena entrance; entrance time pauses every guest clock. */
function coopEntranceClock(now) {
  if (!arenaEntranceActive()) return false;
  refreshHostPeerSeen(now, true);
  return true;
}
/** Close and remove the first visible guest silent for over 30 s of active play. */
function dropSilentCoopGuest(now) {
  for (const e of net.conns.values()) {
    if (!e.player || !e.conn || e.guestHidden) continue;
    // 30 s: a co-op guest must be silent with no traffic of any kind for this
    // long in active play before the host treats a still-open link as dead.
    if (now - (e.lastSeen || now) > 30000) {
      const deadConn = e.conn;
      closeConnQuietly(deadConn);
      onHostConnClosed(deadConn);
      return;
    }
  }
}
function checkSilentCoopGuests(now) {
  // Only active play counts. Lobby, upgrade, pause, entrance and away time
  // never count as silence, and they pause the clock instead of resetting it:
  // active silence gathered before a picker still adds up across waves.
  if (net.pvp || game.state !== 'playing') return;
  if (coopEntranceClock(now)) return;
  net.peerHoldAt = null;
  dropSilentCoopGuest(now);
}
/** True when the host is outside active play; that time never counts as silence. */
function coopGuestClockIdle() {
  return game.state !== 'playing' || arenaEntranceActive();
}
function hostUpgradeAutoPick(now) {
  if (game.state === 'upgrade' && !detailDocHidden() && now - game.upgradeAt > 30000) hostAutoPick();
}
function hostNetTick(now) {
  if (net.pvp) {
    hostUpgradeAutoPick(now);
    checkSilentPvpRivals(now);
  } else if (net.conns.size > 0) {
    if (coopGuestClockIdle()) {
      refreshHostPeerSeen(now, true);
      hostUpgradeAutoPick(now);
    } else {
      net.peerHoldAt = null;
      checkSilentCoopGuests(now);
    }
  } else {
    hostUpgradeAutoPick(now);
  }
  if (net.conns.size > 0 && now - net.lastSnapAt >= SNAP_MS) hostSendSnapshot();
}
function isPvpHostSilent(now) {
  // A host who hides the tab pauses the duel and stops sending snapshots;
  // a paused guest must stay paused, not be told the host left.
  return !!(net.pvp && (game.state === 'playing' || game.state === 'lobby' || game.state === 'upgrade') && now - net.lastHostSeenAt > 7000);
}
function isCoopHostSilent(now) {
  // Lost after 7 s without snapshots in live play or lobby, or 7 s with no
  // input acknowledgment during play. Picker time (boon or boss upgrade) is
  // never silence, so a slow host (even hidden on the picker) cannot drop a guest.
  if (net.pvp) return false;
  if (game.state !== 'playing' && game.state !== 'lobby') return false;
  if (now - net.lastHostSeenAt > 7000) return true;
  return !!(game.state === 'playing' && net.inputUnackedSince && now - net.inputUnackedSince > 7000);
}
function handlePvpHostLost() {
  net.conn = null;
  destroyPeer();
  const info = {
    pvp: true, abandoned: true, title: 'THE HOST LEFT', text: 'The host connection was lost.',
    winnerId: null, winnerName: '', loserId: null, loserName: ''
  };
  game.state = 'ended'; game.endInfo = info;
  resetInput();
  showDuelEnd(info, true);
}
function handleCoopHostLost() {
  goToMenu('The host connection was lost.', 'err');
}
function guestPickerKeepalive(now) {
  // A guest on the picker sends no input frames; tell the host it is present
  // every 2 s so a host that is playing never counts picker time as silence.
  if (game.state !== 'upgrade') return;
  if (now - (net.pickerBeatAt || 0) < 2000) return;
  net.pickerBeatAt = now;
  if (guestCanSend()) sendGuest({ t: 'alive' });
}
function guestNetTick(now) {
  if (!net.welcome) return;
  if (!net.lastHostSeenAt) net.lastHostSeenAt = now;
  // Snapshots arrive every 50 ms; a 7 s silence in a live fight means the host is gone.
  if (isPvpHostSilent(now)) { handlePvpHostLost(); return; }
  if (isCoopHostSilent(now)) { handleCoopHostLost(); return; }
  if (typeof guestPickerKeepalive === 'function') guestPickerKeepalive(now);
  if (game.state !== 'playing') net.inputUnackedSince = 0;
  if (game.state === 'playing') guestSendInput(false, typeof detailDocHidden === 'function' && detailDocHidden());
}

/* ---- YOUR SAGA: read-only build overview in the pause menu ---- */
function sagaBoardOpen() { return !!(sagaEl && !sagaEl.classList.contains('hidden')); }
function sagaSweep(weapon) { return weapon || WEAPONS.sword; }
function sagaElementChips(els) {
  return els.map(id => {
    const def = Core.ELEMENTS[id];
    return `<span class="element-chip saga-element-chip" style="--el-col:${def.color}"><img class="element-sigil" src="${def.sigil}" alt="" width="16" height="16" draggable="false"><span>${escapeHtml(def.name)}</span></span>`;
  }).join('');
}
function sagaTemperRowHtml(id, n, up, weapon) {
  const u = UPGRADE_BY_ID[id];
  const nm = boonName(u, weapon), total = boonDesc(u, weapon, n);
  const desc = up ? `${total} · UPGRADED` : total;
  const big = boonBasePlateFor(id, total).big;
  const goldClass = up ? ' gold' : '';
  const goldTag = up ? ' <em class="saga-gold-tag">GOLD</em>' : '';
  return `<div class="saga-row saga-temper-row${goldClass}" data-boon="${escapeHtml(id)}">` +
    `<span class="saga-row-ico">${boonIconHtml(u, weapon)}</span>` +
    `<span class="saga-row-main"><b class="saga-row-name">${escapeHtml(nm)} <i class="saga-stack">×${n}</i>${goldTag}</b>` +
    `<span class="saga-row-desc">${escapeHtml(desc)}</span></span>` +
    `<span class="saga-row-val">${escapeHtml(big)}</span></div>`;
}
function sagaTempersFoot(n) {
  if (n >= Core.TEMPER_BOON_IDS.length) return 'ALL TEMPERS CARRIED';
  return `${n} TEMPER${n === 1 ? '' : 'S'} CARRIED · NEXT PICK OFFERS A NEW ONE`;
}
function sagaTemperCounts(p) {
  const counts = {};
  for (const id of p.upgrades || []) {
    if (Core.TEMPER_BOON_IDS.indexOf(id) === -1) continue;
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}
function sagaTempersHtml(p, weapon) {
  const counts = sagaTemperCounts(p);
  const ids = Core.TEMPER_BOON_IDS.filter(id => counts[id] > 0);
  const upgraded = Array.isArray(p.boonUpgrades) ? p.boonUpgrades : [];
  const rows = ids.map(id => sagaTemperRowHtml(id, counts[id], upgraded.indexOf(id) !== -1, weapon)).join('');
  return `<section class="saga-col saga-col-temper"><h3 class="saga-col-title">TEMPERS</h3><div class="saga-col-sub">body &amp; weapon stats</div>` +
    `<div class="saga-col-body">${rows || '<div class="saga-none">NO TEMPERS CARRIED</div>'}</div><div class="saga-col-foot">${escapeHtml(sagaTempersFoot(ids.length))}</div></section>`;
}
function sagaArtsHtml(p, weapon) {
  const src = p.upgrades || [];
  const arts = Core.classArtIds(p.classId);
  const touch = elementTouchHtml(p);
  const rows = arts.map(id => {
    const def = Core.PASSIVE_BOONS[id], n = src.filter(x => x === id).length;
    if (!n) {
      const base = Core.passiveBoonStats(id, 1);
      const kind = def.type === 'zone' ? 'DAMAGE ZONE' : 'HOMING PROJECTILE';
      return `<div class="saga-row saga-art-row saga-art-open" data-boon="${escapeHtml(id)}">` +
        `<span class="saga-row-ico">${boonIconHtml(UPGRADE_BY_ID[id], weapon)}</span>` +
        `<span class="saga-row-main"><b class="saga-row-name">${escapeHtml(def.name)}</b>` +
        `<span class="saga-row-desc">NOT TAKEN · ${escapeHtml(kind)} · ${escapeHtml(passiveNowText(base))}</span></span></div>`;
    }
    const ps = Core.passiveBoonStats(id, n);
    const kind = def.type === 'zone' ? 'DAMAGE ZONE' : 'HOMING PROJECTILE';
    return `<div class="saga-row saga-art-row${touch ? ' rune-touched' : ''}" data-boon="${escapeHtml(id)}">` +
      `<span class="saga-row-ico">${boonIconHtml(UPGRADE_BY_ID[id], weapon)}</span>` +
      `<span class="saga-row-main"><b class="saga-row-name">${escapeHtml(def.name)}</b>` +
      `<span class="saga-row-sub">×${n} · ${escapeHtml(kind)}</span>` +
      `<span class="saga-row-desc">${escapeHtml(passiveNowText(ps))}</span>` +
      (touch ? `<span class="saga-art-touch">${touch}</span>` : '') + `</span></div>`;
  }).join('');
  return `<section class="saga-col saga-col-art"><h3 class="saga-col-title">ARTS</h3><div class="saga-col-sub">auto strikes</div>` +
    `<div class="saga-col-body">${rows}</div><div class="saga-col-foot">ART HITS COUNT AS YOUR HITS FOR ELEMENTS &amp; COMBOS</div></section>`;
}
function sagaRunesHtml(p) {
  const src = p.upgrades || [];
  const counts = {}, heldEls = [];
  for (const id of Core.ELEMENT_BOON_IDS) {
    const n = src.filter(x => x === id).length;
    if (!n) continue;
    counts[id] = n;
    const el = Core.elementBoonOf(id);
    if (heldEls.indexOf(el) === -1) heldEls.push(el);
  }
  const upgraded = Array.isArray(p.boonUpgrades) ? p.boonUpgrades : [];
  const rows = Core.ELEMENT_BOON_IDS.filter(id => counts[id] > 0).map(id => {
    const def = Core.elementBoonDef(id), el = Core.ELEMENTS[def.element];
    const up = upgraded.indexOf(id) !== -1;
    const desc = up ? (RUNE_UPGRADE_DESC[id] || def.desc) : def.desc;
    const goldTag = up ? ' <em class="saga-gold-tag">GOLD</em>' : '';
    return `<div class="saga-rune-row${up ? ' gold' : ''}" data-boon="${escapeHtml(id)}" style="--el-col:${el.color}">` +
      `<span class="saga-rune-sigil"><img src="${el.sigil}" alt="" width="16" height="16" draggable="false"><img src="${el.sigil}" alt="" width="24" height="24" draggable="false"></span>` +
      `<span class="saga-rune-main"><b class="saga-rune-name">${escapeHtml(def.name)} <i class="saga-stack">×${counts[id]}</i>${goldTag}</b>` +
      `<span class="saga-rune-desc">${escapeHtml(desc)}</span></span>` +
      `<span class="saga-rune-ico">${boonIconHtml(UPGRADE_BY_ID[id], WEAPONS.sword)}</span></div>`;
  }).join('');
  const open = Core.ELEMENT_ORDER.filter(el => heldEls.indexOf(el) === -1).map(el =>
    `<div class="saga-open-slot" style="--el-col:${Core.ELEMENTS[el].color}"><span>${escapeHtml(Core.ELEMENTS[el].name)} · OPEN</span></div>`).join('');
  return `<section class="saga-col saga-col-rune"><h3 class="saga-col-title">RUNES</h3><div class="saga-col-sub">elements &amp; combos</div>` +
    `<div class="saga-col-body saga-rune-grid">${rows}${open}</div><div class="saga-col-foot">EACH NEW ELEMENT PAIRS WITH EVERY OTHER</div></section>`;
}
function sagaActiveComboIds(p) {
  return Core.activeSynergies((p && p.upgrades) || []).filter(s => s.elementCombo).map(s => s.id);
}
function sagaComboChipHtml(combo) {
  const sigs = combo.els.map(el => `<img src="${Core.ELEMENTS[el].sigil}" alt="" width="16" height="16" draggable="false">`).join('');
  return `<span class="saga-combo-chip" data-combo="${escapeHtml(combo.id)}">${sigs}<b>${escapeHtml(combo.name)}</b></span>`;
}
function sagaUpgradeCounts(p) {
  const counts = {};
  for (const id of (p && p.upgrades) || []) counts[id] = (counts[id] || 0) + 1;
  return counts;
}
function sagaBondProgress(s, counts) {
  let need = 0, have = 0;
  for (const r of s.req) { need += r[1]; have += Math.min(r[1], counts[r[0]] || 0); }
  return { need: need, have: have, ratio: need ? have / need : 0, deficit: need - have };
}
function sagaBondIsBetter(pr, best) {
  if (!best) return true;
  if (pr.ratio > best.ratio + 1e-9) return true;
  return Math.abs(pr.ratio - best.ratio) <= 1e-9 && pr.deficit < best.deficit;
}
function sagaPickNextBond(p) {
  const active = new Set(Core.activeSynergies((p && p.upgrades) || []).map(s => s.id));
  const counts = sagaUpgradeCounts(p);
  let best = null;
  for (const s of Core.BOON_SYNERGIES) {
    if (active.has(s.id)) continue;
    const pr = sagaBondProgress(s, counts);
    if (!sagaBondIsBetter(pr, best)) continue;
    best = { s: s, ratio: pr.ratio, deficit: pr.deficit };
  }
  return best ? best.s : null;
}
function sagaBondPipsHtml(unmet) {
  let pips = '';
  for (let i = 0; i < unmet.need; i++) pips += `<i class="saga-pip${i < unmet.have ? ' on' : ''}"></i>`;
  return pips;
}
function sagaBondNextLine(bond, unmet) {
  const left = unmet.need - unmet.have;
  const more = left === 1 ? `ONE MORE ${escapeHtml(unmet.name)} TEMPER` : `${left} MORE ${escapeHtml(unmet.name)} TEMPERS`;
  return `NEXT: TAKE ${more} TO TURN ON ${escapeHtml(bond.name)}`;
}
function sagaNextBond(p, weapon) {
  const bond = sagaPickNextBond(p);
  if (!bond) return { allDone: true, html: '<span class="saga-none">ALL TEMPER BONDS ACTIVE</span>' };
  const counts = sagaUpgradeCounts(p);
  const reqs = bond.req.map(r => ({ id: r[0], name: boonName(UPGRADE_BY_ID[r[0]], weapon), need: r[1], have: Math.min(r[1], counts[r[0]] || 0) }));
  const reqText = reqs.map(r => `${escapeHtml(r.name)} ×${r.need}`).join(' + ');
  const unmet = reqs.find(r => r.have < r.need) || reqs[reqs.length - 1];
  const pips = sagaBondPipsHtml(unmet);
  const eff = SYNERGY_EFFECTS[bond.id] || 'TEMPER BOND';
  return { allDone: false, id: bond.id, name: bond.name,
    html: `<div class="saga-bond-main"><span class="saga-bond-cap">TEMPER BOND · NEXT</span><div class="saga-bond-row"><b class="saga-bond-name">${escapeHtml(bond.name)}</b><span class="saga-bond-req">${reqText}</span><span class="saga-bond-pips">${pips}</span><span class="saga-bond-prog">${unmet.have} OF ${unmet.need} ${escapeHtml(unmet.name)}</span></div></div>` +
      `<div class="saga-bond-side"><span class="saga-bond-eff">${escapeHtml(eff)}</span><span class="saga-bond-next">${sagaBondNextLine(bond, unmet)}</span></div>` };
}
function sagaResonancesHtml(p, weapon) {
  const ids = sagaActiveComboIds(p);
  const combos = Core.ELEMENT_COMBOS.filter(c => ids.indexOf(c.id) !== -1);
  const chips = combos.map(sagaComboChipHtml).join('');
  const fired = cleanSurgeList(p.firedSurges).length;
  const bond = sagaNextBond(p, weapon);
  const heldEls = Core.elementPresence((p && p.upgrades) || []);
  const openEls = Core.ELEMENT_ORDER.filter(el => heldEls.indexOf(el) === -1);
  const elFoot = openEls.length ? `${heldEls.length} OF 5 ELEMENTS · ADD ${openEls.map(e => Core.ELEMENTS[e].name).join(' OR ')} TO OPEN NEW PAIRS` : 'ALL 5 ELEMENTS HELD · EVERY PAIR OPEN';
  return `<section class="saga-res-card"><div class="saga-res-head"><div class="saga-res-left"><span class="saga-res-cap">RESONANCES</span><div class="saga-combo-chips">${chips || '<span class="saga-none">NO RUNE COMBOS YET</span>'}</div></div><div class="saga-res-right"><span class="saga-res-cap">RUNES · ACTIVE</span><span class="saga-surge-count">${fired} COMBO SURGE${fired === 1 ? '' : 'S'} FIRED</span></div></div>` +
    `<div class="saga-bond">${bond.html}</div><div class="saga-res-foot">${escapeHtml(elFoot)}</div></section>`;
}
function sagaWaveLabel() {
  if (!game.stageActive) return 'BOSS ' + trialNumeral((game.roundIndex | 0) + 1);
  return (['WAVE I', 'WAVE II', 'WAVE III'])[Core.stageWaveIndex(game.stageWave)] || 'WAVE III';
}
function sagaHeadText(lp, weapon) {
  const cls = classFor(lp.classId);
  const arena = (ARENAS[game.arena] || ARENAS[0]).short || 'ASHEN PIT';
  return {
    sub: `${cls.name} · ${weapon.label} · ${sagaWaveLabel()} · ${arena}`,
    chips: `<span class="saga-chip">${escapeHtml(cls.name)}</span><span class="saga-chip">${escapeHtml(weapon.label)}</span>`
  };
}
function renderSagaBoard() {
  if (!sagaEl) return;
  const lp = getLocalPlayer();
  if (!lp) return;
  const weapon = sagaSweep(upgradeWeaponFor(lp));
  const head = sagaHeadText(lp, weapon);
  if (sagaSubEl) sagaSubEl.textContent = head.sub;
  if (sagaChipsEl) sagaChipsEl.innerHTML = head.chips;
  if (sagaColsEl) sagaColsEl.innerHTML = sagaTempersHtml(lp, weapon) + sagaArtsHtml(lp, weapon) + sagaRunesHtml(lp);
  if (sagaResEl) sagaResEl.innerHTML = sagaResonancesHtml(lp, weapon);
}
function openSagaBoard() {
  if (game.state === 'playing' && !isGuest()) pauseHostGame();
  renderSagaBoard();
  if (pauseEl) pauseEl.classList.add('hidden');
  if (sagaEl) sagaEl.classList.remove('hidden');
  setTouchVisible(false);
  if (sagaCloseBtn) { try { sagaCloseBtn.focus(); } catch (err) { /* ignore */ } }
}
function restoreAfterSaga() {
  if (game.state === 'paused') {
    if (isGuest()) { if (pauseEl) pauseEl.classList.remove('hidden'); showGuestPause(true); }
    else resumeHostGame();
    return;
  }
  if (!isGuest() || !pauseEl) return;
  const card = pauseEl.querySelector('.pause-card');
  if (card && (card.classList.contains('guest') || card.classList.contains('local-pause'))) closeGuestLocalPause(card);
}
function focusPauseAfterSaga() {
  if (game.state !== 'paused' || !pauseEl || pauseEl.classList.contains('hidden')) return;
  const target = quitBtn && !quitBtn.classList.contains('hidden') ? quitBtn : (sagaBtn || resumeBtn);
  if (target) { try { target.focus(); } catch (err) { /* ignore */ } }
}
function closeSagaBoard() {
  if (sagaEl) sagaEl.classList.add('hidden');
  releasePauseFocus();
  restoreAfterSaga();
  focusPauseAfterSaga();
}
function handleSagaKey(e) {
  if (!sagaBoardOpen()) return false;
  e.preventDefault();
  if (e.code === 'Escape') { closeSagaBoard(); return true; }
  return true;
}

/* ---- pause / restart / leaving ---- */
function showQuitConfirm(on) {
  if (!quitConfirmEl) return;
  const qt = quitConfirmEl.querySelector('.quit-text');
  if (qt) qt.textContent = net.pvp
    ? 'You will return to the main menu and leave the duel. Your solo saga is unchanged.'
    : (game.practice != null
      ? 'You will return to the main menu and this practice ends. Your saga is unchanged.'
      : 'You will return to the main menu and this run ends. Progress resets: cycle 1, boons cleared. Your name, class and difficulty stay.');
  quitConfirmEl.classList.toggle('hidden', !on);
  if (quitBtn) quitBtn.classList.toggle('hidden', !!on);
  if (on) focusQuitConfirmDefault();
  else restorePauseFocusFromConfirm();
}
function focusQuitConfirmDefault() {
  try { quitNoBtn.focus(); } catch (err) { /* ignore */ }
}
function restorePauseFocusFromConfirm() {
  if (!quitConfirmEl || !quitConfirmEl.contains(document.activeElement)) return;
  const showQuit = quitBtn && !quitBtn.classList.contains('hidden');
  const target = showQuit ? quitBtn : resumeBtn;
  try { target.focus(); } catch (err) { /* ignore */ }
}
function confirmQuitRun() {
  if (game.state !== 'paused') return;
  showQuitConfirm(false);
  if (net.mode !== 'guest' && game.practice == null && !net.pvp) resetSagaProgress();
  goToMenu('', '');
}

function releasePauseFocus() {
  const active = document.activeElement;
  const inPause = active && pauseEl && pauseEl.contains(active);
  const inSaga = typeof sagaEl !== 'undefined' && active && sagaEl && sagaEl.contains(active);
  if (inPause || inSaga) {
    try { active.blur(); } catch (err) { /* ignore */ }
  }
}
function closeGuestLocalPause(card) {
  card.classList.remove('guest', 'local-pause');
  pauseEl.classList.add('hidden');
  releasePauseFocus();
  if (quitBtn) setBtnText(quitBtn, quitBtnLabel, 'QUIT RUN');
  resetInput();
  setTouchVisible(true);
}
function openGuestLocalPause(card) {
  resetInput();
  card.classList.add('guest', 'local-pause');
  pauseEl.classList.remove('hidden');
  showQuitConfirm(false);
  if (quitBtn) setBtnText(quitBtn, quitBtnLabel, net.pvp ? 'LEAVE THE DUEL' : 'LEAVE THE RAID');
  syncNameInputs();
  setTouchVisible(false);
  try { resumeBtn.focus(); } catch (err) { /* ignore */ }
}
function toggleGuestPause() {
  // A guest cannot pause the host's raid. The pause button opens a local
  // menu so the guest can step out and leave the party.
  if (game.state !== 'playing') return;
  const card = pauseEl.querySelector('.pause-card');
  if (!card) return;
  if (card.classList.contains('local-pause')) closeGuestLocalPause(card);
  else openGuestLocalPause(card);
}
function pauseHostGame() {
  game.state = 'paused';
  resetInput();
  const card = pauseEl.querySelector('.pause-card');
  if (card) card.classList.remove('guest', 'local-pause');
  pauseEl.classList.remove('hidden');
  showQuitConfirm(false);
  clearPartyHeldInput();
  if (quitBtn) setBtnText(quitBtn, quitBtnLabel, 'QUIT RUN');
  syncNameInputs();
  setTouchVisible(false);
  if (net.mode === 'host') hostSendSnapshot();
  try { resumeBtn.focus(); } catch (err) { /* ignore */ }
}
function refreshHostPeerSeen(now, pause) {
  // A paused duel stops guest input; restart the rival silence clock on resume
  // so the first check does not kick a rival who was only paused with the host.
  // With pause=true the clock is held instead: idle time is added to lastSeen
  // on every tick, so only active play counts and earlier active silence stays.
  if (net.mode !== 'host') return;
  const at = typeof now === 'number' ? now : performance.now();
  if (pause) {
    const prev = net.peerHoldAt;
    net.peerHoldAt = at;
    if (prev == null || at <= prev) return;
    const dt = at - prev;
    for (const e of net.conns.values()) e.lastSeen = (e.lastSeen || 0) + dt;
    return;
  }
  net.peerHoldAt = null;
  for (const e of net.conns.values()) e.lastSeen = at;
}
function shiftHostPeerSeen(ms) {
  // Exclude only the stalled part of a frame gap, not the active part, so a
  // permanently slow host still times out a guest who really went silent.
  if (net.mode !== 'host') return;
  for (const e of net.conns.values()) e.lastSeen = (e.lastSeen || 0) + ms;
}
function shiftGuestStallClock(missedMs, now) {
  // The same active-time rule for a stalled guest: skip the stalled excess so
  // host silence and input ack timeouts can still fire under 1 FPS play.
  net.lastHostSeenAt = (net.lastHostSeenAt || 0) + missedMs;
  if (net.inputUnackedSince) net.inputUnackedSince += missedMs;
  net.pickerBeatAt = now;
}
function resumeHostGame() {
  game.state = 'playing';
  refreshHostPeerSeen();
  pauseEl.classList.add('hidden');
  releasePauseFocus();
  showQuitConfirm(false);
  resetInput();
  setTouchVisible(true);
  if (net.mode === 'host') hostSendSnapshot();
}
function togglePause() {
  if (isGuest()) { toggleGuestPause(); return; }
  if (game.state === 'playing') pauseHostGame();
  else if (game.state === 'paused') resumeHostGame();
}

/* A saved solo run has one owner across all tabs of this browser. Web Locks
   releases automatically when a tab closes or reloads, so a crashed tab can
   never leave the saga locked. A second tab may still launch practice runs. */
const SOLO_RUN_LOCK = 'ironblood-solo-run';
let guestKeptSoloSave = false;
let soloRunLockHeld = false;
let soloRunLockPending = false;
let soloRunLockRelease = null;
function soloRunLockAvailable() {
  return typeof navigator !== 'undefined' && !!navigator.locks && typeof navigator.locks.request === 'function';
}
function releaseSoloRunLock() {
  const done = soloRunLockRelease;
  soloRunLockRelease = null;
  soloRunLockHeld = false;
  if (done) done();
}
function showSoloRunLockBusy() {
  const msg = 'A run is already active in another tab. Close that tab to continue here.';
  if (menuEl && !menuEl.classList.contains('hidden')) setMenuStatus(msg, 'err');
  else flashGameNotice(msg, 'warn', 5200);
}
function soloRunLockNeeded() {
  return (net.mode === 'solo' || (net.mode === 'host' && !net.pvp)) && soloRunLockAvailable();
}
function beginHeldSoloRun(resolve, start) {
  soloRunLockHeld = true;
  soloRunLockRelease = resolve;
  start();
  if (game.state !== 'playing' && game.state !== 'paused') releaseSoloRunLock();
}
function withSoloRunLock(start) {
  if (!soloRunLockNeeded() || soloRunLockHeld) { start(); return; }
  if (soloRunLockPending) return;
  soloRunLockPending = true;
  navigator.locks.request(SOLO_RUN_LOCK, { ifAvailable: true }, function (lock) {
    soloRunLockPending = false;
    if (!lock) { showSoloRunLockBusy(); return null; }
    return new Promise(function (resolve) { beginHeldSoloRun(resolve, start); });
  }).catch(function () {
    soloRunLockPending = false;
    if (soloRunLockHeld) { releaseSoloRunLock(); return; }
    start();
  });
}

function onNewCycle() {
  if (game.state !== 'ended' || isGuest() || net.pvp) return;
  if (net.mode === 'host') {
    // Co-op runs never carry boons into a new cycle.
    applyFreshSaga();
  } else if (net.mode !== 'guest') {
    save.cycle++; save.highestBoss = 0; save.wave = 0; save.surges = []; writeSave();
  }
  startGame();
}

function hostStartDuelRematch() {
  if (players.length >= pvpRequiredPlayers() && hasOpenGuest()) startPvpMatch();
}
/* Host starts the next duel round; guest asks the host to start it. */
function duelRematch() {
  if (!net.pvp || game.state !== 'ended') return;
  const info = game.endInfo || {};
  if (info.abandoned) return;
  if (net.mode === 'host') { hostStartDuelRematch(); return; }
  if (!pvpRematchReady()) return;
  if (net.mode === 'guest' && guestCanSend()) sendGuest({ t: 'rematch' });
}

function onAgain() {
  if (game.state !== 'ended' || isGuest()) return;
  if (net.pvp) { duelRematch(); return; }
  const info = game.endInfo || {};
  if (info.practice) { goToMenu('', ''); return; }
  if (info.victory) { withSoloRunLock(onNewCycle); return; }
  // Defeat: start again from boss 1 with the party's names and classes kept
  // and every boon cleared (fresh saga). TRY AGAIN keeps the last arena
  // marker so the entrance does not replay in the same arena.
  if (net.mode === 'host' && players.length === 0) players = [createPlayer(0, 0, true)];
  game.entranceMarkerRetry = true;
  withSoloRunLock(() => startGame());
}

/* ============================================================
   RENDER
   ============================================================ */
// Keep a fixed 1280x720 backing store. High-DPI scaling made the canvas 4x
// heavier and caused hitches on weaker GPUs; the art is painterly so 1x is fine.
const DPR = 1;
function sizeCanvas() {
  canvas.width = W;
  canvas.height = H;
}

/* Reused between frames: depth-sort refs (no per-frame wrapper objects) and
   the two label option objects passed to Art.drawPlayer. */
const drawList = [];
const labelOptsOn = { showLabel: true };
const labelOptsOff = { showLabel: false };
const byFeetY = (a, b) => a.y - b.y;
// Reused weather options: render() fills it each frame, Art reads it at once.
const weatherOpts = { lowHp: false, redFlash: 0, blockFlash: 0, arena: 0 };

/**
 * Draw players, stage foes and the boss sorted by their feet (y), so whoever
 * stands lower is drawn in front. Reuses the drawList array every frame.
 * @param {CanvasRenderingContext2D} c
 * @param {object|null} EA enemy art module (IB.EnemyArt)
 */
function drawFighters(c, EA) {
  const labelOpts = players.length > 1 ? labelOptsOn : labelOptsOff;
  drawList.length = 0;
  for (const p of players) drawList.push(p);
  for (const e of enemies) drawList.push(e);
  if (boss) drawList.push(boss);
  drawList.sort(byFeetY);
  for (const it of drawList) {
    if (it === boss) Art.drawBoss(c, it, game.time);
    else if (it.slot != null) Art.drawPlayer(c, it, game.time, labelOpts);
    else if (EA) EA.drawEnemy(c, it, game.time);
  }
}

const CAMERA_VIEW = { zoom: 1, y: 0, shake: 1 };
function cameraView() {
  CAMERA_VIEW.zoom = Math.max(.5, tuneNum('camera.zoom', 1));
  CAMERA_VIEW.y = tuneNum('camera.height', 0);
  CAMERA_VIEW.shake = Math.max(0, tuneNum('camera.shake', 1));
  return CAMERA_VIEW;
}

function drawFloorBackdrop(c, floorB) {
  const fxT = reducedMotion() ? 0 : game.time;
  if (floorB !== 1 && 'filter' in c) {
    c.save();
    c.filter = 'brightness(' + floorB.toFixed(3) + ')';
    Art.drawBackdrop(c, game.time, game.arena);
    Art.drawGroundFx(c, game.arena, fxT);
    c.restore();
  } else {
    Art.drawBackdrop(c, game.time, game.arena);
    Art.drawGroundFx(c, game.arena, fxT);
  }
}
function drawGroundLayer(c) {
  // Passive damage zones sit on the floor, under blood, markers and fighters.
  for (let i = 0; i < passiveZones.length; i++) Art.drawPassiveZone(c, passiveZones[i], game.time);
  drawElementPatches(c);
  Art.drawGroundBlood(c, GROUND_BLOOD, GROUND_BLOOD_STATE, game.arena);
  for (let i = 0; i < telegraphs.length; i++) Art.drawTelegraph(c, telegraphs[i]);
  for (let i = 0; i < rings.length; i++) Art.drawRing(c, rings[i], game.time);
  for (let i = 0; i < afterimages.length; i++) Art.drawGhost(c, afterimages[i]);
  for (let i = 0; i < projectiles.length; i++) Art.drawProjectile(c, projectiles[i]);
  const EA = IB.EnemyArt;
  if (EA) {
    for (let i = 0; i < pickups.length; i++) EA.drawPickup(c, pickups[i], game.time);
  }
}
function drawMarkerRims(c) {
  // Crisp marker outline above the fighters (below particles and text), so the
  // danger edge stays readable when a body or blood covers the marker fill.
  for (let i = 0; i < telegraphs.length; i++) Art.drawMarkerRim(c, telegraphs[i]);
  for (let i = 0; i < rings.length; i++) Art.drawMarkerRingRim(c, rings[i]);
}
function drawFighterLayer(c, EA) {
  drawFighters(c, EA);
  if (EA && EA.drawDeaths) EA.drawDeaths(c);
  drawMarkerRims(c);
  if (boss) Art.drawBreath(c, boss, game.time);
  if (IB.BossFx && IB.BossFx.drawBursts) IB.BossFx.drawBursts(c, bursts);
}
function drawOverlayLayer(c) {
  // Passive homing projectiles fly above the fighters, below floating text.
  if (IB.BossFx && IB.BossFx.drawPassiveProjectile) {
    for (let i = 0; i < passiveProjectiles.length; i++) IB.BossFx.drawPassiveProjectile(c, passiveProjectiles[i]);
  }
  Art.drawBloodAir(c, BLOOD_POOL);
  Art.drawParticles(c, particles);
  Art.drawFloatingTexts(c, texts);
  Art.drawBanner(c, game.banner, game.time);
  // Keep the corner settings/fullscreen buttons clear of the pixel boss card
  // on short landscape screens, where they would otherwise cover the title.
  if (stageEl) stageEl.classList.toggle('boss-card-up', !!(game.banner && game.banner.type === 'intro' && /^BOSS /.test(game.banner.kicker || '')));
}
function drawWeatherOverlay(c) {
  const lp = getLocalPlayer();
  weatherOpts.lowHp = !!(lp && !lp.dead && lp.hp <= lp.maxHp * .3);
  const flashK = reducedMotion() ? 0 : Math.max(0, tuneNum('fx.screenFlash', 1));
  weatherOpts.redFlash = Math.min(1.25, game.redFlash * flashK);
  weatherOpts.blockFlash = Math.min(1, (game.blockFlash || 0) * flashK);
  weatherOpts.arena = game.arena;
  weatherOpts.reducedMotion = reducedMotion();
  Art.drawWeather(c, game.time, weatherOpts);
}
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const cam = cameraView();
  const floorB = Math.max(.1, tuneNum('scene.floorBrightness', 1));
  ctx.save();
  if (game.shake > 0 && cam.shake > 0 && !reducedMotion()) {
    const sh = game.shake * cam.shake;
    ctx.translate(rand(-sh, sh), rand(-sh, sh) * .75);
  }
  ctx.translate(W / 2, H / 2 + cam.y);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-W / 2, -H / 2);
  const entranceOn = arenaEntranceActive();
  drawFloorBackdrop(ctx, floorB);
  if (!entranceOn) {
    drawGroundLayer(ctx);
    drawFighterLayer(ctx, IB.EnemyArt);
    drawOverlayLayer(ctx);
  }
  ctx.restore();
  drawWeatherOverlay(ctx);
  drawArenaTint(ctx);
  drawArenaEntranceOverlay(ctx, entranceOn);
}

/* A4: arena tint follows the current arena; switching cross-fades the wash in
   0.4 s (reduced motion jumps straight to the static wash). Drawn at the end
   of render(), so DOM HUD, boon UI and CRT glass stay above it and untinted. */
const TINT_STATE = { arena: -1, prev: 0, start: 0, color: '#ff8a45' };
const TINT_ACCENTS_FALLBACK = ['#ff8a45', '#8fd8ff', '#5fe0c8', '#ff6a3a', '#f2c94c'];
function tintMixHex(a, b, k) {
  const hp = (h) => {
    let s = String(h || '').replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    return [parseInt(s.slice(0, 2), 16) || 0, parseInt(s.slice(2, 4), 16) || 0, parseInt(s.slice(4, 6), 16) || 0];
  };
  const ca = hp(a), cb = hp(b), t = Math.max(0, Math.min(1, k));
  const h2 = (n) => Math.round(n).toString(16).padStart(2, '0');
  return '#' + h2(ca[0] + (cb[0] - ca[0]) * t) + h2(ca[1] + (cb[1] - ca[1]) * t) + h2(ca[2] + (cb[2] - ca[2]) * t);
}
function tintAccentsList() {
  const art = IB.Art || {};
  return art.ARENA_TINT_ACCENTS || TINT_ACCENTS_FALLBACK;
}
function tintFadeMs() {
  const art = IB.Art || {};
  return art.TINT_FADE_MS || 400;
}
function tintBeginArena(arena, now, accents) {
  if (TINT_STATE.arena === arena) return;
  if (TINT_STATE.arena < 0) {
    TINT_STATE.arena = arena; TINT_STATE.prev = arena; TINT_STATE.color = accents[arena] || accents[0]; TINT_STATE.start = now;
    return;
  }
  // start the fade from whatever colour is on screen right now
  TINT_STATE.blendFrom = TINT_STATE.color || accents[TINT_STATE.arena] || accents[0];
  TINT_STATE.prev = -1;
  TINT_STATE.arena = arena; TINT_STATE.start = now;
}
function tintProgress(now) {
  if (reducedMotion()) return 1;
  return Math.max(0, Math.min(1, (now - TINT_STATE.start) / tintFadeMs()));
}
function arenaTintColorNow(arena, now) {
  const accents = tintAccentsList();
  const to = accents[arena] || accents[0];
  tintBeginArena(arena, now, accents);
  if (TINT_STATE.prev !== -1) { TINT_STATE.color = to; return TINT_STATE.color; }
  const k = tintProgress(now);
  TINT_STATE.color = k >= 1 ? to : tintMixHex(TINT_STATE.blendFrom || to, to, k);
  return TINT_STATE.color;
}
function drawArenaTint(c) {
  if (!IB.Art || !IB.Art.drawArenaTint) return;
  const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  IB.Art.drawArenaTint(c, arenaTintColorNow(game.arena || 0, now));
}

/* ============================================================
   INPUT
   ============================================================ */
/* Round 14: map a client point through the inverse glass warp back to the
   layout point that the player sees under the cursor. With GLASS WARP off this
   is the identity. Used for aim and for warped UI hit targets. */
function glassUnwarpPoint(clientX, clientY) {
  if (save.glass === false || save.crt === false) return { x: clientX, y: clientY };
  const frame = document.getElementById('glassFrame');
  if (!frame) return { x: clientX, y: clientY };
  const fr = frame.getBoundingClientRect();
  const fw = fr.width, fh = fr.height;
  if (!fw || !fh) return { x: clientX, y: clientY };
  const vx = (clientX - fr.left) / fw * W;
  const vy = (clientY - fr.top) / fh * H;
  const src = Core.glassWarpPoint(vx, vy, W, H);
  return { x: fr.left + src[0] / W * fw, y: fr.top + src[1] / H * fh };
}
function glassPointerGamePoint(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const p = glassUnwarpPoint(clientX, clientY);
  return [(p.x - r.left) / r.width * W, (p.y - r.top) / r.height * H];
}
/* Warped UI hit targets: a control drawn near the glass edge is painted closer
   to the centre than its layout box. When a click or touch lands on empty
   layout at the cursor but a button is drawn there, forward it to that button.
   Native/layout clicks (keyboard, automation, centred controls) stay untouched. */
const GLASS_HIT_SELECTOR = 'button, a[href], [role="button"]';
const glassTouchTargets = new Map();
function glassRedirectTarget(e) {
  if (save.glass === false || save.crt === false) return null;
  const native = e.target && e.target.closest ? e.target.closest(GLASS_HIT_SELECTOR) : null;
  if (native) return null;
  const p = glassUnwarpPoint(e.clientX, e.clientY);
  const hit = document.elementFromPoint(p.x, p.y);
  if (!hit || !hit.closest) return null;
  return hit.closest(GLASS_HIT_SELECTOR);
}
function glassForwardPointer(e, target) {
  const p = glassUnwarpPoint(e.clientX, e.clientY);
  e.preventDefault();
  e.stopPropagation();
  if (typeof PointerEvent !== 'function') return;
  target.dispatchEvent(new PointerEvent(e.type, {
    bubbles: true, cancelable: true, composed: true, pointerId: e.pointerId,
    pointerType: e.pointerType, isPrimary: e.isPrimary, clientX: p.x, clientY: p.y,
    button: e.button, buttons: e.buttons
  }));
}
function glassTouchEnabled(e) { return e.isTrusted && e.pointerType !== 'mouse' && save.glass !== false && save.crt !== false; }
function glassTouchDown(e) {
  const target = glassRedirectTarget(e);
  if (!target) return;
  glassTouchTargets.set(e.pointerId, target);
  glassForwardPointer(e, target);
}
function onGlassPointerCapture(e) {
  if (!glassTouchEnabled(e)) return;
  if (e.type === 'pointerdown') { glassTouchDown(e); return; }
  const target = glassTouchTargets.get(e.pointerId);
  if (!target) return;
  if (e.type !== 'pointermove') glassTouchTargets.delete(e.pointerId);
  glassForwardPointer(e, target);
}
function onGlassClickCapture(e) {
  if (!e.isTrusted) return;
  const target = glassRedirectTarget(e);
  if (!target) return;
  e.preventDefault(); e.stopPropagation();
  target.click();
}
function clearGlassTouchTargets() { glassTouchTargets.clear(); }
function bindGlassHitRouting() {
  document.addEventListener('click', onGlassClickCapture, true);
  window.addEventListener('blur', clearGlassTouchTargets);
  const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'];
  for (const type of types) document.addEventListener(type, onGlassPointerCapture, true);
}
function exposePostFx() {
  if (!window.IB) return;
  window.IB.PostFX = {
    glassWarpPoint: Core.glassWarpPoint,
    glassUnwarpPoint: glassUnwarpPoint,
    glassPointerGamePoint: glassPointerGamePoint,
    glassOn: function () { return save.glass !== false && save.crt !== false; },
    bloomOn: function () { return save.bloom !== false; }
  };
}
function canvasPos(e) {
  const p = glassPointerGamePoint(e.clientX, e.clientY);
  if (!p) return;
  const cam = cameraView();
  input.mx = (p[0] - W / 2) / cam.zoom + W / 2;
  input.my = (p[1] - H / 2 - cam.y) / cam.zoom + H / 2;
}

function isModifiedKey(e) { return e.ctrlKey || e.metaKey || e.altKey; }
function activeKeyTag(e) { return (e.target && e.target.tagName || '').toLowerCase(); }
function isTextFieldTag(tag) { return tag === 'input' || tag === 'textarea' || tag === 'select'; }
function isEnterKey(e) { return e.code === 'Enter' || e.code === 'NumpadEnter'; }
function isPauseKey(code) { return code === 'KeyP' || code === 'Escape'; }

function clickRoomJoinOnEnter(e, field, btn) {
  if (e.code !== 'Enter' || e.target !== field || !btn || btn.disabled) return false;
  e.preventDefault(); btn.click(); return true;
}
function handleTextFieldEscape(e) {
  if (e.code !== 'Escape') return false;
  if (game.state === 'menu' && menuMode) { e.preventDefault(); onMenuBackClick(); return true; }
  if (game.state === 'modes') { e.preventDefault(); closeMultiplayer(); return true; }
  if (game.state === 'joining') { e.preventDefault(); cancelJoinPick(); return true; }
  return false;
}
function handleTextFieldKey(e, tag) {
  if (handleTextFieldEscape(e)) return;
  if (clickRoomJoinOnEnter(e, modeJoinCodeEl, modeJoinBtn)) return;
  if (e.code === 'Enter' && (e.target === menuNameEl || e.target === lobbyNameEl)) { e.preventDefault(); e.target.blur(); }
}

function isQuitConfirmOpen() {
  return game.state === 'paused' && quitConfirmEl && !quitConfirmEl.classList.contains('hidden');
}

function handleQuitConfirmKey(e) {
  // Escape and P cancel the quit confirmation and keep the run, even when a
  // button in the confirmation has focus.
  if (!isQuitConfirmOpen()) return false;
  if (isPauseKey(e.code)) { e.preventDefault(); showQuitConfirm(false); return true; }
  return false;
}

function isEndRunConfirmOpen() {
  return game.state === 'menu' && endRunConfirmEl && !endRunConfirmEl.classList.contains('hidden');
}

function handleEndRunConfirmKey(e, tag) {
  // The main-menu end-run confirmation takes the keyboard until it closes.
  if (!isEndRunConfirmOpen()) return false;
  if (isPauseKey(e.code)) { e.preventDefault(); showEndRunConfirm(false); return true; }
  if (isEnterKey(e) && tag !== 'button') { e.preventDefault(); return true; }
  return true;
}

function handleJoiningKey(e, tag) {
  if (game.state !== 'joining') return false;
  if (e.code === 'Escape') { e.preventDefault(); cancelJoinPick(); return true; }
  if (e.repeat) return true;
  if (tag !== 'button' && isEnterKey(e) && pendingJoinClass) { e.preventDefault(); confirmJoinPick(); }
  return true;
}

function handleLeaderboardKey(e, tag) {
  // Leaderboard screen: Escape or Enter goes back to the main menu.
  if (!game.boardOpen) return false;
  if (e.repeat) return true;
  if (e.code === 'Escape') { e.preventDefault(); closeLeaderboard(); }
  else if (isEnterKey(e) && tag !== 'button') { e.preventDefault(); closeLeaderboard(); }
  return true;
}

function handleDuelEndKey(e, tag) {
  // Duel result: Enter asks for a rematch, Escape returns safely to the menu.
  if (!(game.state === 'ended' && net.pvp)) return false;
  if (e.repeat) return true;
  if (e.code === 'Escape') { e.preventDefault(); goToMenu('', ''); return true; }
  if (isEnterKey(e)) {
    if (tag === 'button') return true;
    e.preventDefault();
    duelRematch();
  }
  return true;
}

function guestLocalPauseOpen() {
  return isGuest() && pauseEl && !pauseEl.classList.contains('hidden') && pauseEl.querySelector('.pause-card.local-pause');
}

function handleGuestPauseKey(e) {
  if (!guestLocalPauseOpen()) return false;
  if (isPauseKey(e.code)) { e.preventDefault(); togglePause(); }
  return true;
}

const UPGRADE_CHOICE_KEYS = { Digit1: 0, Numpad1: 0, Digit2: 1, Numpad2: 1, Digit3: 2, Numpad3: 2 };

function upgradeArrowStep(code) {
  if (code === 'ArrowDown' || code === 'ArrowRight') return 1;
  if (code === 'ArrowUp' || code === 'ArrowLeft') return -1;
  return 0;
}
function isUpgradeTakeKey(code) { return code === 'Enter' || code === 'NumpadEnter' || code === 'Space'; }
function handleUpgradeChoiceKey(e) {
  if (e.repeat) return;
  if (globalThis.__ibSynergiesOpen) return;
  const idx = UPGRADE_CHOICE_KEYS[e.code];
  if (idx != null) {
    e.preventDefault();
    if (upgradeInputLocked()) return;
    selectUpgradeRowByIndex(idx);
    pickUpgrade(idx);
    return;
  }
  const step = upgradeArrowStep(e.code);
  if (step) { e.preventDefault(); moveUpgradeSelection(step); return; }
  if (isUpgradeTakeKey(e.code)) {
    if (upgradeSelIndex < 0) return;
    e.preventDefault();
    if (upgradeInputLocked()) return;
    takeSelectedUpgradeRow();
  }
}

function menuEnterReady() {
  return !!(startBtn && !startBtn.disabled && !startBtn.classList.contains('hidden'));
}
function handleNonPlayingEnterKey(e) {
  if (controlsIntroOpen()) { e.preventDefault(); hideControlsIntro(true); return; }
  if (game.state === 'menu' && menuEnterReady()) { e.preventDefault(); withSoloRunLock(() => startGame()); return; }
  if (game.state === 'ended' && !againBtn.disabled) { e.preventDefault(); onAgain(); return; }
  if (game.state === 'paused' && !isGuest()) { e.preventDefault(); togglePause(); }
}

function handleNonPlayingPauseKey(e) {
  if (!isPauseKey(e.code)) return;
  if (isGuest() || game.state !== 'paused') return;
  e.preventDefault(); togglePause();
}

function handleNonPlayingKey(e) {
  if (e.repeat) return;
  if (isQuitConfirmOpen() && isEnterKey(e)) { e.preventDefault(); showQuitConfirm(false); return; }
  if (game.state === 'modes' && e.code === 'Escape') { e.preventDefault(); closeMultiplayer(); return; }
  if (game.state === 'upgrade') { handleUpgradeChoiceKey(e); return; }
  if (isEnterKey(e)) { handleNonPlayingEnterKey(e); return; }
  handleNonPlayingPauseKey(e);
}

function isDashKey(code) { return code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight'; }
function isArrowKey(code) { return ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code); }
function isAttackKey(code) { return code === 'KeyJ' || code === 'KeyK'; }

function handlePlayingRepeat(e) {
  if (e.code === 'Space' || isArrowKey(e.code)) e.preventDefault();
}

function tryHandlePlayingAction(e) {
  if (isDashKey(e.code)) { e.preventDefault(); tryDash(); return true; }
  if (isPauseKey(e.code)) {
    e.preventDefault();
    if (!isGuest() || game.state === 'playing') togglePause();
    return true;
  }
  return false;
}

function handlePlayingKey(e) {
  if (e.repeat) { handlePlayingRepeat(e); return; }
  input.keys.add(e.code);
  if (isAttackKey(e.code)) input.keyAtkAt = performance.now();
  if (tryHandlePlayingAction(e)) return;
  if (isArrowKey(e.code) || isAttackKey(e.code)) e.preventDefault();
}

function handleMultiplayerKey(e, tag) {
  // Mode picker: Escape goes back to the main menu; Enter on a card opens it.
  if (game.state !== 'modes') return false;
  if (isPauseKey(e.code)) { e.preventDefault(); closeMultiplayer(); return true; }
  if (e.repeat) return true;
  if (isEnterKey(e) && tag !== 'button') { e.preventDefault(); return true; }
  return true;
}

function extraModalDialog() {
  if (typeof synergiesOpen !== 'undefined' && synergiesOpen && synergiesOverlayEl) return synergiesOverlayEl;
  for (const d of [upgradeEl, duelEndEl, endEl]) {
    if (d && !d.classList.contains('hidden')) return d;
  }
  return null;
}
function modalDialogEl() {
  if (typeof settingsPanelOpen === 'function' && settingsPanelOpen()) return settingsOverlay;
  if (controlsIntroOpen()) return controlsIntroEl;
  if (typeof sagaBoardOpen === 'function' && sagaBoardOpen()) return sagaEl;
  if (isQuitConfirmOpen()) return quitConfirmEl;
  if (isEndRunConfirmOpen()) return endRunConfirmEl;
  return typeof extraModalDialog === 'function' ? extraModalDialog() : null;
}
function modalFocusableItems(dialog) {
  const list = dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]');
  return Array.prototype.filter.call(list, function (el) {
    if (el.disabled || el.tabIndex < 0 || el.classList.contains('hidden')) return false;
    return el.getClientRects().length > 0;
  });
}
function modalTabTarget(dialog, active, items, backwards) {
  const first = items[0], last = items[items.length - 1];
  const inside = dialog.contains(active);
  if (backwards) return !inside || active === first ? last : null;
  return !inside || active === last ? first : null;
}
function handleModalTabKey(e) {
  if (e.code !== 'Tab' && e.key !== 'Tab') return false;
  const dialog = modalDialogEl();
  if (!dialog) return false;
  const items = modalFocusableItems(dialog);
  if (!items.length) { e.preventDefault(); return true; }
  const target = modalTabTarget(dialog, document.activeElement, items, e.shiftKey);
  if (target) { e.preventDefault(); target.focus(); }
  return true;
}
function handleSynergiesOverlayKey(e) {
  if (!synergiesOpen) return false;
  const tag = activeKeyTag(e);
  if (e.code === 'Escape' || e.key === 'Escape') { e.preventDefault(); closeSynergiesWindow(); return true; }
  if (e.code === 'Tab' || e.key === 'Tab') return false;
  if (tag === 'button' && (isEnterKey(e) || e.code === 'Space')) return true;
  e.preventDefault();
  return true;
}
const KEY_GUARDS = [handleModalTabKey, handleSettingsKey, handleSynergiesOverlayKey, handleSagaKey, handleQuitConfirmKey, handleEndRunConfirmKey, handleMultiplayerKey, handleJoiningKey, handleLeaderboardKey, handleDuelEndKey];

function handleButtonPauseKey(e) {
  if (typeof synergiesOpen !== 'undefined' && synergiesOpen) return true;
  if (game.state === 'upgrade') { handleUpgradeChoiceKey(e); return true; }
  if (!isPauseKey(e.code)) return false;
  if (game.state === 'playing') {
    e.preventDefault();
    togglePause();
    return true;
  }
  if (game.state === 'paused') {
    e.preventDefault();
    if (!handleGuestPauseKey(e)) handleNonPlayingPauseKey(e);
    return true;
  }
  return false;
}
function handleRangeKey(e, tag) {
  if (tag !== 'input' || !e.target || e.target.type !== 'range') return false;
  for (const guard of KEY_GUARDS) if (guard(e, tag)) return true;
  return true;
}
function onKeyDown(e) {
  if (isModifiedKey(e)) return;
  const tag = activeKeyTag(e);
  if (handleRangeKey(e, tag)) return;
  if (isTextFieldTag(tag)) { handleTextFieldKey(e, tag); return; }
  for (const guard of KEY_GUARDS) if (guard(e, tag)) return;
  if (tag === 'button') { handleButtonPauseKey(e); return; }
  if (handleGuestPauseKey(e)) return;
  if (game.state !== 'playing') { handleNonPlayingKey(e); return; }
  handlePlayingKey(e);
}

function onKeyUp(e) {
  if ((e.code === 'KeyJ' || e.code === 'KeyK') && input.keys.has(e.code) && performance.now() - (input.keyAtkAt || 0) < CHARGE_HOLD_DELAY * 1000) queueLocalTap();
  input.keys.delete(e.code);
}

function pauseOnFocusLoss() {
  if (game.state !== 'playing' || net.mode === 'guest') return;
  pauseHostGame();
}
function guestIsAway() {
  return net.mode === 'guest' && detailDocHidden();
}
/** Hidden guest tells the host it is away with a neutral cancel packet. */
function guestSendAway() {
  if (!guestIsAway() || !net.welcome) return;
  guestSendInput(true, true);
}
/** Answer one snapshot with a cancel packet only while the guest tab is hidden. */
function guestAnswerAwayIfHidden() {
  if (typeof detailDocHidden !== 'function' || !detailDocHidden()) return;
  guestSendAway();
}
function flushGuestNeutralInput() {
  // A hidden guest stops sending frames at once; send one neutral packet now
  // so the host does not keep walking or charging the guest while it sleeps.
  // This works in every guest state, including when a raid starts while hidden.
  if (net.mode === 'guest' && net.welcome && typeof guestSendInput === 'function') guestSendInput(true, true);
}
function onWindowBlur() {
  resetInput();
  flushGuestNeutralInput();
  pauseOnFocusLoss();
}
function noteVisibleWake() {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // Give a waking guest the full 7 s silence window to receive fresh snapshots
  // instead of kicking the raid because the sleep outlasted lastHostSeenAt.
  if (net.mode === 'guest' && net.welcome) {
    net.lastHostSeenAt = now;
    net.inputUnackedSince = 0;
    // Clear the host's away flag as soon as the tab is visible again.
    guestSendInput(true, false);
  }
  // Hidden time must not count toward the host's 30 s upgrade auto-pick.
  if (net.hiddenAt) {
    if (game.state === 'upgrade' && net.mode === 'host') game.upgradeAt += now - net.hiddenAt;
    net.hiddenAt = 0;
    // Hidden time is already shifted here, so the next frame must not treat
    // the same gap as a second stall and shift the deadline twice.
    if (typeof lastFrame === 'number') lastFrame = now;
  }
  // B2: hidden time does not count toward the picker lock.
  if (game.state === 'upgrade') holdUpgradeLock(now);
}
function onWindowFocus() { noteVisibleWake(); }
function onVisibilityChange() {
  if (detailDocHidden()) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!net.hiddenAt) net.hiddenAt = now;
    if (game.state === 'upgrade') holdUpgradeLock(now);
    resetInput();
    flushGuestNeutralInput();
    pauseOnFocusLoss();
    return;
  }
  noteVisibleWake();
}
function detailDocHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

function onWindowMouseMove(e) {
  canvasPos(e);
  input.mouseMovedAt = performance.now();
}

function onWindowMouseDown(e) {
  if (game.state !== 'playing' || e.target !== canvas) return;
  if (arenaEntranceActive()) return;
  if (e.button === 2) {
    // right mouse button: hold to block, release to drop the block
    e.preventDefault();
    canvasPos(e);
    input.mouseBlock = true;
    return;
  }
  if (e.button !== 0) return;
  e.preventDefault();
  canvasPos(e);
  input.mouseDown = true; input.mouseDownAt = performance.now();
}

function onWindowMouseUp(e) {
  if (e.button === 2) { input.mouseBlock = false; return; }
  if (e.button !== 0) return;
  if (input.mouseDown && performance.now() - (input.mouseDownAt || 0) < CHARGE_HOLD_DELAY * 1000) queueLocalTap();
  input.mouseDown = false;
}

function bindKeyboardAndMouse() {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('focus', onWindowFocus);
  window.addEventListener('mousemove', onWindowMouseMove, { passive: true });
  window.addEventListener('mousedown', onWindowMouseDown);
  window.addEventListener('mouseup', onWindowMouseUp);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

function onStartButtonClick() { if (game.state === 'menu' || game.state === 'ended') withSoloRunLock(() => startGame()); }
function onLobbyLeaveClick() { goToMenu('', ''); focusEl(multiplayerBtn); }
function openLeaderboardFromMenu() { if (game.state === 'menu' && !game.boardOpen) openLeaderboard(null, 'menu'); }

function onEndRunDialogClick(e) {
  if (e.target === endRunConfirmEl) showEndRunConfirm(false);
}

function onLbSummaryClick() {
  if (!game.boardOpen) return;
  const info = game.endInfo;
  if (info && info.victory) showEndScreen(info, false);
  else goToMenu('', '');
}

function onDiffButtonsClick(e) {
  const btn = e.target && e.target.closest ? e.target.closest('.diff-btn') : null;
  if (!btn || btn.disabled || game.state !== 'menu') return;
  setSavedDifficulty(btn.getAttribute('data-diff'));
}

function syncJoinCodeInput(el) {
  if (el) el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}
function onModeJoinCodeInput() {
  syncJoinCodeInput(modeJoinCodeEl);
  if (game.state === 'modes') setModeStatus('', '');
}

function bindMenuModeButtons() {
  if (modeCardsEl) modeCardsEl.addEventListener('click', onMenuModeClick);
}
function bindMenuEvent(el, ev, fn, opts) { if (el) el.addEventListener(ev, fn, opts); }
function onMenuOverlayKeydown(e) {
  if (settingsPanelOpen()) return;
  if (isTextFieldTag(activeKeyTag(e)) || e.repeat || e.code !== 'Escape') return;
  if (controlsIntroOpen()) { e.preventDefault(); hideControlsIntro(true); return; }
  if (game.state === 'menu' && menuMode) { e.preventDefault(); onMenuBackClick(); }
}
function bindMenuOverlayButtons() {
  bindMenuEvent(multiplayerEl, 'click', onMultiplayerModeClick);
  bindMenuEvent(multiBackBtn, 'click', closeMultiplayer);
  bindMenuEvent(modeJoinBtn, 'click', () => openJoinPick(modeJoinCodeEl.value, true));
  bindMenuEvent(joinRetryBtn, 'click', retryGuestJoin);
  bindMenuEvent(modeJoinCodeEl, 'input', onModeJoinCodeInput);
  bindMenuEvent(leaderboardBtn, 'click', openLeaderboardFromMenu);
  bindMenuEvent(howToFightBtn, 'click', openHowToFight);
  bindMenuEvent(menuBackBtn, 'click', onMenuBackClick);
  bindMenuEvent(lbScrollEl, 'scroll', onLeaderboardScroll, { passive: true });
  window.addEventListener('keydown', onMenuOverlayKeydown);
}
function bindMenuSetupControls() {
  if (diffButtonsEl) diffButtonsEl.addEventListener('click', onDiffButtonsClick);
  bindRadioGroupArrows(modeCardsEl, selectMenuModeCard);
  bindRadioGroupArrows(classCardsEl, selectClassCard);
  bindRadioGroupArrows(diffButtonsEl, selectDiffCard);
  if (practiceChipsEl) practiceChipsEl.addEventListener('click', onPracticeChipsClick);
  bindMenuModeButtons();
}
function bindPrimaryMenuButtons() {
  startBtn.addEventListener('click', onStartButtonClick);
  multiplayerBtn.addEventListener('click', openMultiplayer);
  bindMenuOverlayButtons();
  bindMenuSetupControls();
}

function bindDuelResultButtons() {
  if (duelRematchBtn) duelRematchBtn.addEventListener('click', duelRematch);
  if (duelMenuBtn) duelMenuBtn.addEventListener('click', () => goToMenu('', ''));
  if (lbBackBtn) lbBackBtn.addEventListener('click', closeLeaderboard);
  if (lbSummaryBtn) lbSummaryBtn.addEventListener('click', onLbSummaryClick);
}

function bindEndRunButtons() {
  if (endRunBtn) endRunBtn.addEventListener('click', () => { if (game.state === 'menu' && hasRunInProgress()) showEndRunConfirm(true); });
  if (endRunYesBtn) endRunYesBtn.addEventListener('click', confirmEndRun);
  if (endRunNoBtn) endRunNoBtn.addEventListener('click', () => showEndRunConfirm(false));
  if (endRunConfirmEl) endRunConfirmEl.addEventListener('click', onEndRunDialogClick);
}

function onLobbyClassClick(e) {
  const card = e.target && e.target.closest ? e.target.closest('.class-card') : null;
  if (!card || game.state !== 'lobby') return;
  pickLobbyClass(card.getAttribute('data-class'));
}

function onJoinClassClick(e) {
  const card = e.target && e.target.closest ? e.target.closest('.class-card') : null;
  if (!card || game.state !== 'joining') return;
  chooseJoinClass(card.getAttribute('data-class'));
}

function onLobbyStartClick() {
  if (net.mode === 'host' && game.state === 'lobby') withSoloRunLock(startGame);
}

function onShareLinkFocus() { try { shareLinkEl.select(); } catch (e) { /* ignore */ } }

function bindNameInput(el) {
  if (!el) return;
  el.addEventListener('beforeinput', (e) => { if (discordLocked()) e.preventDefault(); });
  el.addEventListener('input', () => { if (discordLocked()) { syncNameInputs(); return; } checkNameInput(el); });
  el.addEventListener('change', () => { if (setSavedName(el.value, el)) { try { el.blur(); } catch (err) { /* ignore */ } } });
}

function bindNameInputs() {
  bindNameInput(menuNameEl);
  bindNameInput(lobbyNameEl);
}

function discordSignInFailure(result) {
  const err = result && result.error;
  if (err === 'disabled') { setDiscordStatus('', ''); syncDiscordUi(); return; }
  if (err === 'cancelled') { setDiscordStatus('Discord sign-in cancelled.', ''); return; }
  if (err === 'popup_blocked') { setDiscordStatus('Allow pop-ups to sign in with Discord.', 'err'); return; }
  setDiscordStatus('Discord sign-in did not finish. Try again.', 'err');
}
function discordSignInDone(result) {
  discordPendingSignIn = false;
  if (!result || !result.ok) { discordSignInFailure(result); return; }
  if (applyDiscordSignIn(result.user)) setDiscordStatus('Signed in with Discord.', 'ok');
  else setDiscordStatus('That Discord username cannot be used in IRONBLOOD. Sign out or try another account.', 'err');
}
function discordSignInError() {
  discordPendingSignIn = false;
  setDiscordStatus('Discord sign-in did not finish. Try again.', 'err');
}
function onDiscordSignInClick() {
  if (discordPendingSignIn) return;
  const DA = typeof IB !== 'undefined' ? IB.DiscordAuth : null;
  if (!DA || typeof DA.signIn !== 'function' || typeof DA.isConfigured !== 'function' || !DA.isConfigured()) {
    syncDiscordUi();
    return;
  }
  discordPendingSignIn = true;
  setDiscordStatus('Opening Discord sign-in...', '');
  Promise.resolve(DA.signIn(window.location.origin)).then(discordSignInDone, discordSignInError);
}
function onDiscordSignOutClick() { signOutDiscord(); }
function bindDiscordButtons() {
  for (const btn of DISCORD_SIGNIN_BTNS) btn.addEventListener('click', onDiscordSignInClick);
  for (const btn of PROMPT_SIGNIN_BTNS) btn.addEventListener('click', onDiscordSignInClick);
  const menuOut = document.getElementById('menuDiscordSignout');
  const lobbyOut = document.getElementById('lobbyDiscordSignout');
  if (menuOut) menuOut.addEventListener('click', onDiscordSignOutClick);
  if (lobbyOut) lobbyOut.addEventListener('click', onDiscordSignOutClick);
}

function onPauseButtonClick() { if (game.state === 'playing' || game.state === 'paused') togglePause(); }

function onQuitButtonClick() {
  if (isGuest()) {
    if (game.state === 'playing' && pauseEl.querySelector('.pause-card.local-pause')) goToMenu(net.pvp ? 'You left the duel.' : 'You left the raid.', '');
    return;
  }
  if (game.state === 'paused') showQuitConfirm(true);
}

function onClassCardsClick(e) {
  const card = e.target && e.target.closest ? e.target.closest('.class-card') : null;
  if (!card || card.disabled || !canChangeClass(game.state, hasRunInProgress())) return;
  setSavedClass(card.getAttribute('data-class'));
}

const RADIO_STEP_KEYS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
function radioNextIndex(key, idx, len) {
  if (key === 'Home') return 0;
  if (key === 'End') return len - 1;
  const step = RADIO_STEP_KEYS[key];
  if (!step) return -1;
  return (idx + step + len) % len;
}
function onRadioGroupKey(e) {
  const el = e.currentTarget;
  const select = el && el._radioSelect;
  if (typeof select !== 'function') return;
  const items = Array.from(el.querySelectorAll('[role="radio"]:not([disabled])'));
  const idx = items.indexOf(document.activeElement);
  if (idx < 0) return;
  const next = radioNextIndex(e.key, idx, items.length);
  if (next < 0) return;
  e.preventDefault();
  const item = items[next];
  try { item.focus(); } catch (err) { /* ignore */ }
  select(item);
}
function bindRadioGroupArrows(el, select) {
  if (!el) return;
  el._radioSelect = select;
  el.addEventListener('keydown', onRadioGroupKey);
}
function selectClassCard(card) { setSavedClass(card.getAttribute('data-class')); }
function selectDiffCard(card) { setSavedDifficulty(card.getAttribute('data-diff')); }
function selectJoinCard(card) { chooseJoinClass(card.getAttribute('data-class')); }
function selectLobbyCard(card) { pickLobbyClass(card.getAttribute('data-class')); }

function onAgainButtonClick() { if (game.state === 'ended' && !isGuest()) onAgain(); }
function onEndMenuButtonClick() { if (game.state === 'ended') goToMenu('', ''); }

function onUpgradePoolClick(e) {
  const btn = e.target && e.target.closest ? e.target.closest('#synergiesBtn') : null;
  if (!btn) return;
  e.preventDefault();
  openSynergiesWindow();
}
function onUpgradeOptionsClick(e) {
  if (typeof synergiesOpen !== 'undefined' && synergiesOpen) return;
  const btn = e.target && e.target.closest ? e.target.closest('.upgrade-card') : null;
  if (!btn || btn.disabled) return;
  if (upgradeInputLocked()) return;
  markUpgradeRowSelected(btn);
  pickUpgrade(parseInt(btn.getAttribute('data-i'), 10) || 0);
}

function onPracticeChipsClick(e) {
  const btn = e.target && e.target.closest ? e.target.closest('.practice-chip') : null;
  if (!btn || game.state !== 'menu') return;
  const idx = parseInt(btn.getAttribute('data-practice'), 10);
  if (!isNaN(idx)) startGame(idx);
}

function bindLobbyScreenButtons() {
  if (lobbyClassCardsEl) lobbyClassCardsEl.addEventListener('click', onLobbyClassClick);
  if (joinClassCardsEl) joinClassCardsEl.addEventListener('click', onJoinClassClick);
  bindRadioGroupArrows(lobbyClassCardsEl, selectLobbyCard);
  bindRadioGroupArrows(joinClassCardsEl, selectJoinCard);
  if (joinPickConfirm) joinPickConfirm.addEventListener('click', confirmJoinPick);
  if (joinPickCancel) joinPickCancel.addEventListener('click', cancelJoinPick);
  lobbyStartBtn.addEventListener('click', onLobbyStartClick);
  lobbyLeaveBtn.addEventListener('click', onLobbyLeaveClick);
  copyLinkBtn.addEventListener('click', copyInvite);
  shareLinkEl.addEventListener('focus', onShareLinkFocus);
}

function bindSynergiesWindowEvents() {
  const pool = document.getElementById('upgradePool');
  if (pool) pool.addEventListener('click', onUpgradePoolClick);
  const overlay = document.getElementById('synergiesOverlay');
  if (overlay) overlay.addEventListener('click', onSynergiesOverlayClick);
}
function bindPauseAndEndButtons() {
  bindSynergiesWindowEvents();
  pauseBtn.addEventListener('click', onPauseButtonClick);
  resumeBtn.addEventListener('click', togglePause);
  if (sagaBtn) sagaBtn.addEventListener('click', openSagaBoard);
  if (sagaCloseBtn) sagaCloseBtn.addEventListener('click', closeSagaBoard);
  if (quitBtn) quitBtn.addEventListener('click', onQuitButtonClick);
  if (quitYesBtn) quitYesBtn.addEventListener('click', confirmQuitRun);
  if (quitNoBtn) quitNoBtn.addEventListener('click', () => showQuitConfirm(false));
  if (classCardsEl) classCardsEl.addEventListener('click', onClassCardsClick);
  againBtn.addEventListener('click', onAgainButtonClick);
  if (endMenuBtn) endMenuBtn.addEventListener('click', onEndMenuButtonClick);
  leaveEndBtn.addEventListener('click', () => goToMenu('', ''));
  upgradeOptions.addEventListener('click', onUpgradeOptionsClick);
  upgradeOptions.addEventListener('mouseover', onUpgradeOptionsMouseOver);
  upgradeOptions.addEventListener('pointermove', onUpgradeOptionsPointerMove);
  upgradeOptions.addEventListener('focusin', onUpgradeOptionsHover);
}

function blurButtonSoon(btn) {
  // keep keyboard hotkeys working after a button is clicked
  setTimeout(() => { try { btn.blur(); } catch (err) { /* ignore */ } }, 0);
}

function onDocumentClick(e) {
  const btn = e.target && e.target.closest ? e.target.closest('button') : null;
  if (btn) blurButtonSoon(btn);
}

function bindDocumentClickBlur() {
  document.addEventListener('click', onDocumentClick);
}

/* Save a valid name that is still focused when the tab closes; normal name
   saves only run on blur/Enter, so closing a tab right after typing could
   otherwise lose the name. */
function flushPendingNameSave() {
  if (typeof discordLocked === 'function' && discordLocked()) return false;
  const field = document.activeElement;
  const naming = field === menuNameEl || field === lobbyNameEl;
  if (!naming || !nameDraftAllowed(field.value)) return false;
  const nm = cleanPlayerName(field.value);
  if (nm === save.name) return false;
  nameMustPick = false;
  save.name = nm;
  syncNameFields(nm, field);
  return true;
}
function onPageHide() {
  // Tell the host this guest is leaving, then run the full teardown so no
  // timers, listeners or peer handles stay alive while the page unloads.
  if (net.mode === 'guest' && net.conn && net.conn.open) sendGuest({ t: 'bye' });
  if (copyLinkTimer) { clearTimeout(copyLinkTimer); copyLinkTimer = 0; }
  if (typeof flushPendingNameSave === 'function' && flushPendingNameSave() && typeof writeSave === 'function') writeSave();
  destroyPeer();
}
function onPageShow(e) {
  if (!e || !e.persisted) return;
  resetInput();
  // A page restored from the back/forward cache has no live peer link; return
  // online modes to a clean menu instead of leaving a frozen raid behind.
  if (net.mode === 'host' || net.mode === 'guest') goToMenu('The online session ended while the page was away.', '');
}

function bindPageHide() {
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
}

const joyState = { id: null, baseX: 0, baseY: 0, r: 48, zone: null, knob: null };

function joyMove(e) {
  if (e.pointerId !== joyState.id) return;
  const zone = joyState.zone;
  if (zone && typeof zone.getBoundingClientRect === 'function') {
    const rect = zone.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      joyState.baseX = rect.left + rect.width / 2; joyState.baseY = rect.top + rect.height / 2;
      joyState.r = Math.max(24, Math.min(rect.width, rect.height) * .32);
    }
  }
  let dx = e.clientX - joyState.baseX, dy = e.clientY - joyState.baseY;
  const l = Math.hypot(dx, dy) || 1;
  if (l > joyState.r) { dx = dx / l * joyState.r; dy = dy / l * joyState.r; }
  input.touchMoveX = dx / joyState.r; input.touchMoveY = dy / joyState.r;
  joyState.knob.style.transform = `translate(${dx}px, ${dy}px)`;
}

function joyStart(e) {
  if (joyState.id !== null) return;
  joyState.id = e.pointerId;
  const r = joyState.zone.getBoundingClientRect();
  joyState.baseX = r.left + r.width / 2; joyState.baseY = r.top + r.height / 2;
  joyState.r = Math.max(24, Math.min(r.width, r.height) * .32);
  try { joyState.zone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  joyMove(e);
  e.preventDefault();
}

function joyEnd(e) {
  if (e.pointerId !== joyState.id) return;
  joyState.id = null; input.touchMoveX = 0; input.touchMoveY = 0;
  joyState.knob.style.transform = 'translate(0px, 0px)';
}

function bindTouchJoystick() {
  const joyZone = document.getElementById('joyZone');
  if (!joyZone) return;
  joyState.zone = joyZone; joyState.knob = document.getElementById('joyKnob');
  joyZone.addEventListener('pointerdown', joyStart);
  joyZone.addEventListener('pointermove', joyMove);
  joyZone.addEventListener('pointerup', joyEnd);
  joyZone.addEventListener('pointercancel', joyEnd);
  joyZone.addEventListener('lostpointercapture', joyEnd);
}

function onAxePointerDown(e) {
  e.preventDefault();
  if (touchPointerIds.axe !== null) return;
  touchPointerIds.axe = e.pointerId;
  input.touchAttack = true; document.getElementById('axeBtn').classList.add('down');
  input.touchAtkAt = performance.now();
  try { document.getElementById('axeBtn').setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
}

function axeEnd(e) {
  if (e && e.pointerId != null && touchPointerIds.axe !== e.pointerId) return;
  touchPointerIds.axe = null;
  input.touchAttack = false;
  const axeBtn = document.getElementById('axeBtn');
  if (axeBtn) axeBtn.classList.remove('down');
}

function onAxePointerUp(e) {
  if (e && touchPointerIds.axe !== null && e.pointerId !== touchPointerIds.axe) return;
  if (input.touchAttack && performance.now() - (input.touchAtkAt || 0) < CHARGE_HOLD_DELAY * 1000) queueLocalTap();
  axeEnd(e);
}

function onDashPointerDown(e) { e.preventDefault(); tryDash(); }

function onBlockPointerDown(e) {
  e.preventDefault();
  if (touchPointerIds.block !== null) return;
  touchPointerIds.block = e.pointerId;
  input.touchBlock = true; document.getElementById('blockBtn').classList.add('down');
  try { document.getElementById('blockBtn').setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
}

function blockEnd(e) {
  if (e && e.pointerId != null && touchPointerIds.block !== e.pointerId) return;
  touchPointerIds.block = null;
  input.touchBlock = false;
  const blockBtn = document.getElementById('blockBtn');
  if (blockBtn) blockBtn.classList.remove('down');
}

function bindTouchAttackButtons() {
  const axeBtn = document.getElementById('axeBtn'), dashBtn = document.getElementById('dashBtn');
  axeBtn.addEventListener('pointerdown', onAxePointerDown);
  axeBtn.addEventListener('pointerup', onAxePointerUp);
  axeBtn.addEventListener('pointercancel', axeEnd);
  axeBtn.addEventListener('lostpointercapture', axeEnd);
  dashBtn.addEventListener('pointerdown', onDashPointerDown);
  const blockBtn = document.getElementById('blockBtn');
  if (!blockBtn) return;
  blockBtn.addEventListener('pointerdown', onBlockPointerDown);
  blockBtn.addEventListener('pointerup', blockEnd);
  blockBtn.addEventListener('pointercancel', blockEnd);
  blockBtn.addEventListener('lostpointercapture', blockEnd);
}

function bindEvents() {
  window.addEventListener('offline', onBrowserOffline);
  window.addEventListener('online', onBrowserOnline);
  document.addEventListener('visibilitychange', onVisibilityChange);
  bindKeyboardAndMouse();
  bindPrimaryMenuButtons();
  bindDuelResultButtons();
  bindEndRunButtons();
  bindLobbyScreenButtons();
  bindPauseAndEndButtons();
  bindSettingsPanel();
  bindNameInputs();
  bindDiscordButtons();
  bindDocumentClickBlur();
  bindPageHide();
  bindTouchJoystick();
  bindTouchAttackButtons();
  bindStorageSync();
  bindGlassHitRouting();
  if (controlsDismissBtn) controlsDismissBtn.addEventListener('click', onControlsDismissClick);
}

/* ============================================================
   BOOT + LOOP
   ============================================================ */
let lastFrame = performance.now();
let acc = 0;
let discordPendingSignIn = false;
// A frame gap longer than this is a stall (debugger, device sleep, frozen
// tab), not play time: keep picker deadlines, lock time and peer silence
// clocks fair. One second is slow but plausible play (1 FPS, or a 0.5-1 s
// frame pattern), so it still counts as active time.
const STALL_FRAME_S = 1;
function noteLongFrameStall(rawDt, now) {
  if (!(rawDt > STALL_FRAME_S)) return false;
  // Each frame gap counts at most STALL_FRAME_S of active time. Only the
  // excess is stall time. Shifting by the full gap would let repeated slow
  // frames push deadlines, silence clocks and the picker lock forward forever.
  const missedMs = (rawDt - STALL_FRAME_S) * 1000;
  if (net.mode === 'host') {
    shiftHostPeerSeen(missedMs);
    if (game.state === 'upgrade') game.upgradeAt += missedMs;
  } else if (net.mode === 'guest' && net.welcome) {
    shiftGuestStallClock(missedMs, now);
  }
  // Keep the active part of this frame (up to STALL_FRAME_S) on the lock
  // clock; the excess stall time is skipped.
  if (game.state === 'upgrade' && typeof holdUpgradeLock === 'function') holdUpgradeLock(now - STALL_FRAME_S * 1000);
  return true;
}

function guestFrameSimulation(dt) {
  if (game.state === 'playing' || game.state === 'paused') {
    guestLocalUpdate(dt);
    syncHud();
  }
}
function hostFrameSimulation(dt) {
  // Paused, menu, upgrade and end screens do not simulate. Drop any leftover
  // time so resuming or starting a run cannot burst catch-up steps into the
  // boss timers and status effects.
  if (game.state !== 'playing') {
    acc = 0;
  } else {
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 5) {
      acc -= STEP; steps++;
      updateGame(STEP);
    }
    if (steps === 5) acc = 0;
  }
  if (game.state === 'playing' || game.state === 'paused' || game.state === 'ended') syncHud();
}
function updateFrameSimulation(dt) {
  if (net.mode === 'guest') { guestFrameSimulation(dt); return; }
  hostFrameSimulation(dt);
}
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastFrame) / 1000;
  lastFrame = now;
  if (typeof noteLongFrameStall === 'function') noteLongFrameStall(dt, now);
  if (dt > .1) dt = .1;
  if (dt < 0) dt = 0;

  netTick();
  syncBossTransformFlag();
  if (game.state === 'upgrade') tickUpgradeLock(now);

  updateFrameSimulation(dt);
  syncTouchControlsVisibility();

  Sound.syncState(game.state);
  syncFxWarmPlan();
  render();
}

/* ---- fullscreen + web app manifest helpers ---- */
function fullscreenUnsupportedDevice() {
  const ua = (navigator && navigator.userAgent) || '';
  return /iPhone|iPod/i.test(ua);
}
function fullscreenApiRequest() {
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  return req ? req.bind(el) : null;
}
function fullscreenApiExit() {
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  return exit ? exit.bind(document) : null;
}
function fullscreenTarget() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}
function fullscreenAvailable() {
  if (fullscreenUnsupportedDevice()) return false;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) return false;
  const enabled = document.fullscreenEnabled !== undefined ? document.fullscreenEnabled : el.webkitFullscreenEnabled;
  return enabled !== false;
}
function lockLandscapeInFullscreen() {
  try {
    if (!screen.orientation || typeof screen.orientation.lock !== 'function') return;
    const lock = screen.orientation.lock('landscape');
    if (lock && typeof lock.catch === 'function') lock.catch(() => {});
  } catch (err) { /* screen orientation lock is optional */ }
}
function unlockLandscapeInFullscreen() {
  try {
    if (screen.orientation && typeof screen.orientation.unlock === 'function') screen.orientation.unlock();
  } catch (err) { /* ignore */ }
}
function fullscreenButtonEls() {
  if (typeof document.querySelectorAll === 'function') {
    const all = Array.from(document.querySelectorAll('.fullscreen-toggle'));
    if (all.length) return all;
  }
  const one = document.getElementById('fullscreenBtn');
  return one ? [one] : [];
}
function syncFullscreenUi() {
  let btns = typeof fullscreenButtonEls === 'function' ? fullscreenButtonEls() : [];
  if (!btns.length) {
    const one = document.getElementById('fullscreenBtn');
    btns = one ? [one] : [];
  }
  if (!btns.length) return;
  const on = !!fullscreenTarget();
  for (const btn of btns) {
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? 'Exit fullscreen' : 'Fullscreen';
  }
  document.body.classList.toggle('is-fullscreen', on);
}
function onFullscreenChange() {
  syncFullscreenUi();
  if (fullscreenTarget()) lockLandscapeInFullscreen();
  else unlockLandscapeInFullscreen();
}
async function toggleFullscreenMode() {
  if (!fullscreenAvailable()) { syncFullscreenUi(); return; }
  try {
    if (fullscreenTarget()) {
      const exit = fullscreenApiExit();
      if (exit) await exit();
    } else {
      const request = fullscreenApiRequest();
      if (request) await request({ navigationUI: 'hide' });
    }
  } catch (err) { /* fullscreen can be refused by the browser */ }
  onFullscreenChange();
}
function initFullscreenButton() {
  let btns = typeof fullscreenButtonEls === 'function' ? fullscreenButtonEls() : [];
  if (!btns.length) {
    const one = document.getElementById('fullscreenBtn');
    btns = one ? [one] : [];
  }
  if (!btns.length) return;
  const available = fullscreenAvailable();
  for (const btn of btns) {
    btn.classList.toggle('hidden', !available);
    if (available) btn.addEventListener('click', (e) => { e.preventDefault(); toggleFullscreenMode(); });
  }
  document.body.classList.toggle('no-fullscreen', !available);
  if (!available) return;
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  syncFullscreenUi();
}
function reflectBloodToggle() {
  const btn = document.getElementById('bloodToggle');
  if (!btn) return;
  const on = save.blood !== false;
  btn.classList.toggle('off', !on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  // Keep the toggle label stable; aria-pressed carries the on/off state.
  btn.title = on ? 'Blood on' : 'Blood off';
  const lab = btn.querySelector('.audio-toggle-label');
  if (lab) lab.textContent = on ? 'BLOOD: ON' : 'BLOOD: OFF';
}
function initBloodToggle() {
  const btn = document.getElementById('bloodToggle');
  reflectBloodToggle();
  if (!btn) return;
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    save.blood = save.blood === false;
    writeSave();
    if (!save.blood) clearBlood();
    reflectBloodToggle();
  });
}

/* ---- round 12: CRT overlay and colour fringe (both on by default) ---- */
const FRINGE_MAX_SPLIT = 0.00075;
/** Build the radial RGB displacement map for the fringe filter: R/G hold the
 *  outward vector from the screen centre, zero at the centre and maximum at
 *  the corners. Small (128 px wide) and rebuilt only on resize. */
function fringeMapDataUrl(cw, ch) {
  if (typeof document === 'undefined' || !document.createElement) return '';
  const cv = document.createElement('canvas');
  if (!cv || !cv.getContext) return '';
  cv.width = cw;
  cv.height = ch;
  const ctx = cv.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(cw, ch);
  const data = img.data;
  const norm = Math.SQRT1_2;
  for (let y = 0; y < ch; y++) {
    const ny = ((y + 0.5) / ch * 2 - 1) * norm;
    for (let x = 0; x < cw; x++) {
      const nx = ((x + 0.5) / cw * 2 - 1) * norm;
      const i = (y * cw + x) * 4;
      data[i] = Math.round(128 + nx * 127);
      data[i + 1] = Math.round(128 + ny * 127);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL ? cv.toDataURL('image/png') : '';
}
function fringeReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
function fringeSplitScale(w, h) {
  const mul = fringeReducedMotion() ? 0.5 : 1;
  return Math.max(0.25, Math.max(w, h) * FRINGE_MAX_SPLIT * mul).toFixed(2);
}
function updateFringeFilter() {
  const mapEl = document.getElementById('ibFringeMap');
  const redEl = document.getElementById('ibFringeRed');
  const blueEl = document.getElementById('ibFringeBlue');
  const filterEl = document.getElementById('ibFringeFilter');
  if (!mapEl || !redEl || !blueEl || !filterEl) return false;
  const w = Math.max(1, window.innerWidth || 1280);
  const h = Math.max(1, window.innerHeight || 720);
  const cw = 128;
  const ch = Math.max(8, Math.round(cw * h / w));
  const url = fringeMapDataUrl(cw, ch);
  if (!url) return false;
  const scale = fringeSplitScale(w, h);
  mapEl.setAttribute('href', url);
  if (mapEl.setAttributeNS) mapEl.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
  redEl.setAttribute('scale', scale);
  blueEl.setAttribute('scale', '-' + scale);
  filterEl.setAttribute('data-split', scale);
  document.body.classList.add('fringe-ready');
  return true;
}
/* ---- round 14: GLASS WARP + BLOOM, one whole-frame SVG post pass ----
   backdrop-filter on #glassFrame samples the stage UI and effects below it
   once. The warp map encodes the inverse barrel sampling offset; bloom is a
   threshold -> 9 px blur -> 60% screen composite after the warp. The map is
   smooth (640x360, half a map pixel per logical pixel at 1280x720) and uses
   the full 8-bit range for the real ±32 px logical barrel offset (64 px map
   range) instead of the old 192 px scale that spent only ~17% of the levels:
   displacement steps drop from 0.75 px to 0.25 px, so straight UI and arena
   edges stay clean instead of stair-stepping. The blur/warp pixel scale is
   capped at 2x (2560x1440) so the pass stays cheap on high-DPI screens and
   holds 60 fps. Core.glassWarpPoint keeps the exact warp strength. */
const GLASS_MAP_W = 640, GLASS_MAP_H = 360, GLASS_MAP_RANGE = 64;
function glassByte(v) { return Math.max(0, Math.min(255, Math.round(v))); }
function glassMapScale(scaleX, scaleY) {
  return Math.max(0.25, Math.min(2, Math.max(scaleX, scaleY)));
}
function glassPostMapDataUrl(cw, ch, vw, vh) {
  if (typeof document === 'undefined' || !document.createElement) return '';
  const cv = document.createElement('canvas');
  if (!cv || !cv.getContext) return '';
  cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(cw, ch);
  const data = img.data;
  const scaleX = vw / 1280, scaleY = vh / 720;
  const disp = GLASS_MAP_RANGE * glassMapScale(scaleX, scaleY);
  for (let y = 0; y < ch; y++) {
    const outY = (y + 0.5) / ch * vh;
    for (let x = 0; x < cw; x++) {
      const outX = (x + 0.5) / cw * vw;
      const src = Core.glassWarpPoint(outX / scaleX, outY / scaleY, 1280, 720);
      const dx = src[0] * scaleX - outX, dy = src[1] * scaleY - outY;
      const i = (y * cw + x) * 4;
      data[i] = glassByte(128 + dx / disp * 255);
      data[i + 1] = glassByte(128 + dy / disp * 255);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL ? cv.toDataURL('image/png') : '';
}
function setGlassFilter(filterId, mapId, dispId, blurId, w, h, disp, blur, url) {
  const f = document.getElementById(filterId);
  if (!f) return false;
  f.setAttribute('x', '0'); f.setAttribute('y', '0');
  f.setAttribute('width', String(w)); f.setAttribute('height', String(h));
  const map = document.getElementById(mapId);
  if (map) {
    map.setAttribute('x', '0'); map.setAttribute('y', '0');
    map.setAttribute('width', String(w)); map.setAttribute('height', String(h));
    map.setAttribute('preserveAspectRatio', 'none');
    map.setAttribute('href', url);
    if (map.setAttributeNS) map.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
  }
  const d = document.getElementById(dispId);
  if (d) d.setAttribute('scale', disp);
  const b = document.getElementById(blurId);
  if (b) b.setAttribute('stdDeviation', blur);
  return true;
}
function updateGlassPost() {
  const w = Math.max(1, window.innerWidth || 1280);
  const h = Math.max(1, window.innerHeight || 720);
  const disp = (GLASS_MAP_RANGE * glassMapScale(w / 1280, h / 720)).toFixed(3);
  const blurScale = Math.max(0.25, Math.min(2, w / 1280));
  const blur = (9 * blurScale).toFixed(3);
  const url = glassPostMapDataUrl(GLASS_MAP_W, GLASS_MAP_H, w, h);
  if (!url) return false;
  setGlassFilter('ibGlassWarpBloom', 'ibGlassMapWB', 'ibGlassDispWB', 'ibGlassBlurWB', w, h, disp, blur, url);
  setGlassFilter('ibGlassWarp', 'ibGlassMapW', 'ibGlassDispW', null, w, h, disp, blur, url);
  setGlassFilter('ibGlassBloom', 'ibGlassMapB', null, 'ibGlassBlurB', w, h, disp, blur, url);
  const f = document.getElementById('glassFrame');
  if (f) f.setAttribute('data-post', Math.round(w) + 'x' + Math.round(h));
  if (document.body && document.body.classList) document.body.classList.add('glass-ready');
  return true;
}
function reflectFxToggleBtn(id, on, label, titleName) {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.classList.toggle('off', !on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.title = titleName + (on ? ' on' : ' off');
  const lab = btn.querySelector('.audio-toggle-label');
  if (lab) lab.textContent = label + (on ? ': ON' : ': OFF');
}
/* ---- round 13: one settings panel for menu, play and pause ---- */
function settingsPanelOpen() {
  return !!settingsOverlay && !settingsOverlay.classList.contains('hidden');
}
function updateSettingsAria(expanded) {
  const on = expanded ? 'true' : 'false';
  if (settingsBtn) settingsBtn.setAttribute('aria-expanded', on);
  if (typeof hudSettingsBtn !== 'undefined' && hudSettingsBtn) hudSettingsBtn.setAttribute('aria-expanded', on);
}
function rememberSettingsTrigger() {
  if (typeof document === 'undefined' || !document.activeElement) return;
  const el = document.activeElement;
  if (el.classList && el.classList.contains('settings-toggle')) settingsOverlay._settingsTrigger = el;
}
function hideSettingsPanel() {
  if (!settingsOverlay) return;
  settingsOverlay.classList.add('hidden');
  document.body.classList.remove('settings-open');
  if (typeof updateSettingsAria === 'function') updateSettingsAria(false);
}
function openSettingsPanel() {
  if (!settingsOverlay || settingsPanelOpen()) return;
  const allowed = { menu: 1, playing: 1, paused: 1 };
  if (!allowed[game.state]) return;
  if (typeof rememberSettingsTrigger === 'function') rememberSettingsTrigger();
  if (game.state === 'playing') {
    if (isGuest()) openGuestLocalPause(pauseEl.querySelector('.pause-card'));
    else pauseHostGame();
  }
  settingsOverlay.classList.remove('hidden');
  document.body.classList.add('settings-open');
  if (typeof updateSettingsAria === 'function') updateSettingsAria(true);
  reflectBloodToggle();
  reflectCrtOverlay();
  reflectFringeOverlay();
  reflectGlassWarp();
  reflectBloom();
  syncSettingsSoundPanel();
  try { settingsCloseBtn.focus(); } catch (err) { /* ignore */ }
}
function syncSettingsSoundPanel() {
  if (typeof Sound === 'undefined' || !Sound || typeof Sound.syncState !== 'function') return;
  Sound.syncState(game.state);
}
function settingsCloseFocusTarget(trigger) {
  // Settings opened during play pauses the game; the pause card is now on top,
  // so return focus to its Resume control instead of the covered HUD trigger.
  const pauseVisible = typeof pauseEl !== 'undefined' && pauseEl && pauseEl.classList && !pauseEl.classList.contains('hidden');
  if (pauseVisible) return typeof resumeBtn !== 'undefined' ? resumeBtn : null;
  return trigger && typeof trigger.focus === 'function' ? trigger : settingsBtn;
}
function closeSettingsPanel() {
  if (!settingsPanelOpen()) return;
  const trigger = settingsOverlay && settingsOverlay._settingsTrigger;
  hideSettingsPanel();
  const target = settingsCloseFocusTarget(trigger);
  if (target) { try { target.focus(); } catch (err) { /* ignore */ } }
}
function handleSettingsKey(e) {
  if (!settingsPanelOpen()) return false;
  if (e.code === 'Escape' || e.key === 'Escape') { e.preventDefault(); closeSettingsPanel(); return true; }
  if (e.code === 'Tab' || e.key === 'Tab') return false;
  const tag = activeKeyTag(e);
  if (tag === 'button' || tag === 'input') {
    if (isPauseKey(e.code)) { e.preventDefault(); return true; }
    return false;
  }
  e.preventDefault();
  return true;
}
function onSettingsScrimClick(e) {
  if (e.target === settingsOverlay) closeSettingsPanel();
}
function bindSettingsPanel() {
  if (settingsBtn) settingsBtn.addEventListener('click', openSettingsPanel);
  if (typeof hudSettingsBtn !== 'undefined' && hudSettingsBtn) hudSettingsBtn.addEventListener('click', openSettingsPanel);
  if (settingsCloseBtn) settingsCloseBtn.addEventListener('click', closeSettingsPanel);
  if (settingsOverlay) settingsOverlay.addEventListener('click', onSettingsScrimClick);
}

function reflectCrtOverlay() {
  const on = save.crt !== false;
  const body = document.body;
  if (body && body.classList) body.classList.toggle('crt-off', !on);
  reflectFxToggleBtn('crtToggle', on, 'CRT', 'CRT screen');
}
function reflectFringeOverlay() {
  const on = save.fringe !== false;
  const body = document.body;
  if (body && body.classList) body.classList.toggle('fringe-off', !on);
  reflectFxToggleBtn('fringeToggle', on, 'FRINGE', 'Colour fringe');
}
function reflectGlassWarp() {
  const on = save.glass !== false;
  const body = document.body;
  if (body && body.classList) {
    body.classList.toggle('glass-on', on);
    body.classList.toggle('glass-off', !on);
  }
  reflectFxToggleBtn('glassToggle', on, 'GLASS WARP', 'Glass warp');
  updateGlassPost();
}
function reflectBloom() {
  const on = save.bloom !== false;
  const body = document.body;
  if (body && body.classList) {
    body.classList.toggle('bloom-on', on);
    body.classList.toggle('bloom-off', !on);
  }
  reflectFxToggleBtn('bloomToggle', on, 'BLOOM', 'Bloom');
}
function bindFxToggle(id, key, reflect) {
  reflect();
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    save[key] = save[key] === false;
    writeSave();
    reflect();
  });
}
function initCrtToggle() { bindFxToggle('crtToggle', 'crt', reflectCrtOverlay); }
function initFringeToggle() { bindFxToggle('fringeToggle', 'fringe', reflectFringeOverlay); }
function initGlassToggle() { bindFxToggle('glassToggle', 'glass', reflectGlassWarp); }
function initBloomToggle() { bindFxToggle('bloomToggle', 'bloom', reflectBloom); }
function bindFringeReducedMotionListener() {
  if (!window.matchMedia) return;
  const rmq = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (rmq && rmq.addEventListener) rmq.addEventListener('change', updateFringeFilter);
}
function initFxToggles() {
  initCrtToggle();
  initFringeToggle();
  initGlassToggle();
  initBloomToggle();
  updateFringeFilter();
  updateGlassPost();
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', updateFringeFilter);
    window.addEventListener('resize', updateGlassPost);
    try { bindFringeReducedMotionListener(); } catch (err) { /* ignore */ }
  }
  if (typeof ResizeObserver === 'function' && document.documentElement) {
    try { new ResizeObserver(updateGlassPost).observe(document.documentElement); } catch (err) { /* ignore */ }
  }
}
/* Volume levels live in the saga save (musicVol, sfxVol as percent 0..100).
   The sliders apply to the audio buses at once and save on every change. */
/** Connect the audio sliders to the save and apply the saved levels at boot. */
function bindVolumeSave() {
  if (!Sound || typeof Sound.setVolumes !== 'function') return;
  Sound.onVolumeChange = (music, sfx) => {
    save.musicVol = music;
    save.sfxVol = sfx;
    writeSave();
  };
  Sound.onAudioError = () => {
    if (typeof flashGameNotice === 'function') flashGameNotice('SOUND UNAVAILABLE — SOME AUDIO FILES DID NOT LOAD. THE GAME KEEPS PLAYING WITHOUT SOUND.', 'warn', 5200);
  };
  Sound.setVolumes(save.musicVol, save.sfxVol);
}
/* Tinted FX strips used by boss ground markers and projectiles. Only the
   current round's plan is warmed (one tint per task); when the round or arena
   changes the old strips are released and the next round's strips are built
   while the upgrade screen or boss intro is on screen. */
function fxStyleColors() {
  const styles = {};
  const keys = ['foe'].concat(BOSSES.map(b => b.key));
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (IB.Draw && IB.Draw.markerStyle) styles[key] = IB.Draw.markerStyle(key).color;
  }
  return styles;
}
function fxFightPlan(index) {
  const i = Math.max(0, Math.min(BOSSES.length - 1, index | 0));
  const b = BOSSES[i];
  const set = ENEMY_SETS[i] || {};
  const rng = set.ranged || {};
  return Core.fxFightPlan(fxStyleColors(), IB.BOSS_PAL, {
    key: b.key, aura: b.aura, arena: b.arena || 0,
    stageColor: (set.melee && set.melee.color) || '#ffb066',
    stageShot: rng.shot || 'spell_orb', stageShotColor: rng.color || '#ffd38a'
  });
}
let fxPlanRound = -1;
function applyFxPlan(index) {
  const i = Math.max(0, Math.min(BOSSES.length - 1, index | 0));
  fxPlanRound = i;
  if (IB.BossFx && IB.BossFx.prewarm) IB.BossFx.prewarm(fxFightPlan(i));
}
function syncFxWarmPlan() {
  const r = Math.max(0, Math.min(BOSSES.length - 1, (game.roundIndex || 0) | 0));
  const want = game.state === 'upgrade' ? Math.min(BOSSES.length - 1, r + 1) : r;
  if (fxPlanRound !== want) applyFxPlan(want);
}
function prewarmCaches() {
  // Arena backdrops are built here (and by Art.build) before any arena appears.
  if (IB.ArenaArt && IB.ArenaArt.buildAll) IB.ArenaArt.buildAll();
  applyFxPlan(0);
}
function boot() {
  refreshSharedBoard();
  if (typeof submitPendingEndRun === 'function') submitPendingEndRun();
  exposePostFx();
  sizeCanvas();
  if (Art.build) Art.build();
  bindEvents();
  initBloodToggle();
  initFxToggles();
  initFullscreenButton();
  bindVolumeSave();
  renderClassCards();
  syncDifficultyPicker();
  syncNameInputs();
  syncDiscordUi();
  if (nameMustPick) {
    setNameError(menuNameEl, true);
    try { menuNameEl.focus(); } catch (err) { /* ignore */ }
  }
  showSaveDamageWarning();
  renderGameNotice();
  refreshBestLabels();
  if (!roomCodeFromUrl()) showControlsIntroIfNeeded();
  render();
  prewarmCaches();
  requestAnimationFrame(frame);

  const autoRoom = roomCodeFromUrl();
  if (autoRoom) {
    if (modeJoinCodeEl) modeJoinCodeEl.value = autoRoom;
    openJoinPick(autoRoom);
  }
}

loadNetIceServers();
boot();

