/* Behaviour tests for the local leaderboard: store every finished run and
   display every row, with long lists painted in a virtual window so the page
   stays fast. Run: node --test tests/leaderboard.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const game = read('js/game.js');
const Core = require('../js/core.js');

const CLASS_IDS = ['bjorn', 'astrid', 'halvar', 'sigrun'];
const CLASS_BY_ID = Object.fromEntries(CLASS_IDS.map((id) => [id, { id }]));
const DIFFICULTY_BY_ID = { easy: { id: 'easy' }, normal: { id: 'normal' }, hard: { id: 'hard' } };
const RUNS_KEY = 'ironblood.runs.v1';

class FakeStorage {
  constructor(initial) {
    this.map = new Map(Object.entries(initial || {}));
    this.fail = false;
    this.writes = [];
  }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) {
    if (this.fail) throw new Error('QuotaExceededError');
    this.map.set(k, String(v));
    this.writes.push(String(v));
  }
  removeItem(k) { this.map.delete(k); }
}

function loadRunStore(storage) {
  const start = game.indexOf("const RUNS_KEY = 'ironblood.runs.v1';");
  const end = game.indexOf('function recordEndRun(');
  assert.ok(start >= 0 && end > start, 'run storage block found');
  const ctx = {
    localStorage: storage,
    Core,
    CLASS_BY_ID,
    CLASS_IDS,
    DIFFICULTY_BY_ID,
    BOSS_COUNT: 10,
    cleanPlayerName: Core.cleanPlayerName,
    cleanParty: Core.cleanParty,
    sortRuns: Core.sortRuns,
    Date,
    Math,
    JSON,
    String,
    Number,
    parseInt,
    isFinite,
    console
  };
  vm.createContext(ctx);
  vm.runInContext(game.slice(start, end) +
    '\nglobalThis.__store = { RUNS_KEY, cleanRun, loadRuns, saveRuns, recordRun };', ctx);
  return ctx.__store;
}

function makeRun(i, name, cls, score, extra) {
  return Object.assign({
    id: 'run-' + i,
    name,
    cls,
    cycle: 1 + (i % 3),
    diff: ['easy', 'normal', 'hard'][i % 3],
    score,
    bosses: i % 11 === 0 ? 0 : (i % 10) + 1,
    party: [],
    at: 1790000000000 + i * 1000
  }, extra || {});
}

const NAMES = ['RUNE', 'ASTRI', 'HALVAR', 'SIGRUN', 'BJORN', 'FREYA'];
const CLASSES = ['bjorn', 'astrid', 'halvar', 'sigrun'];

test('leaderboard storage keeps every run past the old top-50 cut, including every player and low scores', () => {
  const storage = new FakeStorage();
  const store = loadRunStore(storage);
  assert.equal('RUNS_MAX' in store, false, 'no global run cap remains');
  const seed = [];
  for (let i = 0; i < 137; i++) {
    const name = NAMES[i % NAMES.length];
    const cls = CLASSES[i % CLASSES.length];
    // Scores descend with i, so the last runs are far down the board.
    seed.push(makeRun(i, name, cls, 20000 - i * 7));
  }
  // Store out of order to prove loading sorts all of them.
  storage.map.set(RUNS_KEY, JSON.stringify(seed.slice().reverse()));
  const loaded = store.loadRuns();
  assert.equal(loaded.length, 137, 'all 137 stored runs load (no 50 cap)');
  assert.equal(loaded[0].id, 'run-0', 'highest score is first');
  assert.equal(loaded[136].id, 'run-136', 'lowest score is still listed');
  assert.deepEqual(loaded.map((r) => r.score), loaded.map((r) => r.score).slice().sort((a, b) => b - a));
  for (const name of NAMES) {
    assert.equal(loaded.filter((r) => r.name === name).length, seed.filter((r) => r.name === name).length, name + ' keeps all scores');
  }
  // Recording another low-scoring run keeps every old run and every player's scores.
  const added = store.recordRun(makeRun(999, 'FREYA', 'halvar', 3));
  assert.ok(added && added.id === 'run-999');
  const stored = JSON.parse(storage.getItem(RUNS_KEY));
  assert.equal(stored.length, 138, 'storage keeps all 138 runs');
  assert.equal(stored[stored.length - 1].id, 'run-999', 'the new low-score run is stored in order');
  assert.deepEqual(new Set(stored.map((r) => r.id)), new Set(seed.map((r) => r.id).concat('run-999')));
  assert.equal(store.loadRuns().length, 138);
  assert.equal(store.loadRuns().filter((r) => r.name === 'RUNE').length, seed.filter((r) => r.name === 'RUNE').length + 0);
  assert.equal(store.loadRuns().filter((r) => r.name === 'FREYA').length, seed.filter((r) => r.name === 'FREYA').length + 1, 'FREYA keeps every score');
  // A larger save also keeps every entry.
  const big = Array.from({ length: 500 }, (_, i) => makeRun(1000 + i, NAMES[i % NAMES.length], CLASSES[i % CLASSES.length], i + 1));
  assert.equal(store.saveRuns(big), true);
  assert.equal(JSON.parse(storage.getItem(RUNS_KEY)).length, 500);
  assert.equal(store.loadRuns().length, 500);
  assert.equal(store.loadRuns()[0].score, 500);
  assert.equal(store.loadRuns()[499].score, 1);
});

test('leaderboard storage reports a refused write without dropping saved runs', () => {
  const storage = new FakeStorage();
  const store = loadRunStore(storage);
  const first = Array.from({ length: 65 }, (_, i) => makeRun(i, NAMES[i % NAMES.length], CLASSES[i % CLASSES.length], 100 + i));
  assert.equal(store.saveRuns(first), true);
  const before = storage.getItem(RUNS_KEY);
  assert.equal(JSON.parse(before).length, 65);
  storage.fail = true;
  const extra = first.concat(makeRun(500, 'RUNE', 'sigrun', 7));
  assert.equal(store.saveRuns(extra), false, 'a refused write returns false');
  assert.equal(storage.getItem(RUNS_KEY), before, 'existing saved runs stay intact');
  const run = store.recordRun(makeRun(501, 'RUNE', 'sigrun', 6));
  assert.ok(run && run.id === 'run-501', 'recordRun still returns the finished run so the ledger can explain it');
  assert.equal(storage.getItem(RUNS_KEY), before, 'a failed record keeps the old list');
  const rows = store.loadRuns();
  assert.equal(rows.length, 65);
  assert.equal(Core.leaderboardRunNote(rows, run.id), 'THIS RUN COULD NOT BE SAVED ON THIS DEVICE');
  storage.fail = false;
  assert.equal(store.recordRun(makeRun(502, 'RUNETWO', 'bjorn', 4)).id, 'run-502');
  assert.equal(JSON.parse(storage.getItem(RUNS_KEY)).length, 66);
  // Malformed storage never breaks the board.
  storage.map.set(RUNS_KEY, '{not json');
  assert.equal(store.loadRuns().length, 0, 'malformed storage loads as an empty board');
});

function loadBoardRenderer(rowsGetter, opts) {
  opts = opts || {};
  const start = game.indexOf('/* ---- leaderboard screen: past runs, kept on this device ---- */');
  const end = game.indexOf('function openLeaderboard(');
  assert.ok(start >= 0 && end > start, 'leaderboard render block found');
  const rafQueue = [];
  const attrs = {};
  const style = {};
  const scrollEl = { scrollTop: 0, clientHeight: opts.clientHeight || 619 };
  let grew = false;
  const body = {
    children: [],
    appendChild(el) { el.parentNode = body; body.children.push(el); return el; },
    removeChild(el) { const i = body.children.indexOf(el); if (i >= 0) body.children.splice(i, 1); el.parentNode = null; return el; }
  };
  function probeNode() {
    const el = {
      style: {}, attrs: {}, children: [], parentNode: null,
      setAttribute(k, v) { el.attrs[k] = String(v); },
      getAttribute(k) { return el.attrs[k] === undefined ? null : el.attrs[k]; }
    };
    Object.defineProperty(el, 'innerHTML', {
      set(html) {
        el._html = String(html);
        // One simulated probe child per sample row. Heights match desktop CSS:
        // solo 31px, party of 2 92.46875px, then 20px for each extra member.
        el.children = String(html).split('<div class="lb-entry').slice(1).map((part) => {
          const members = (part.match(/class="lb-party-member"/g) || []).length;
          const h = members > 1 ? 92.46875 + (members - 2) * 20 : 31;
          return { getBoundingClientRect: () => ({ height: h }) };
        });
      },
      get() { return el._html || ''; }
    });
    return el;
  }
  const document = {
    body,
    createElement() { return probeNode(); },
    querySelector(sel) { return sel === '#leaderboard .board-scroll' ? scrollEl : null; }
  };
  const rowsEl = {
    html: '',
    style: {},
    get innerHTML() { return this.html; },
    set innerHTML(v) {
      this.html = String(v);
      // A real board starts as tall as its empty frame and grows once rows
      // exist; large desktop viewports then show more rows than the empty
      // height suggested.
      if (opts.growTo && !grew && this.html.indexOf('lb-entry') >= 0) {
        grew = true;
        scrollEl.clientHeight = opts.growTo;
      }
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k] === undefined ? null : attrs[k]; },
    removeAttribute(k) { delete attrs[k]; },
    getBoundingClientRect: () => ({ width: 953.5, height: 0 }),
    entries() {
      const out = [];
      const re = /<div class="([^"]*lb-entry[^"]*)"[^>]*aria-posinset="(\d+)"[^>]*aria-setsize="(\d+)"[^>]*>([\s\S]*?)<\/div><\/div>/g;
      let m;
      while ((m = re.exec(this.html))) {
        const inner = m[4];
        const score = (inner.match(/<span class="lb-score">([^<]*)<\/span>/) || [])[1] || '';
        const rank = (inner.match(/<span class="lb-rank">([^<]*)<\/span>/) || [])[1] || '';
        out.push({ cls: m[1], pos: Number(m[2]), size: Number(m[3]), rank: Number(rank), score, inner });
      }
      return out;
    }
  };
  const ctx = {
    Core,
    lbRowsEl: rowsEl,
    loadRuns: rowsGetter,
    document,
    game: { boardOpen: 'menu' },
    escapeHtml: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    classFor: (id) => ({ id, name: 'VIKING-' + String(id).toUpperCase(), palette: 0 }),
    PALETTES: [{ accent: '#e0a84a' }],
    difficultyFor: (id) => ({ id, label: String(id).toUpperCase() }),
    formatScore: (n) => String(Math.round(Number(n) || 0)),
    finiteOr: (v, f) => (Number.isFinite(Number(v)) ? Number(v) : f),
    BOSS_COUNT: 10,
    Date, Math, String, Number, Set,
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    setTimeout,
    console
  };
  vm.createContext(ctx);
  vm.runInContext(game.slice(start, end) +
    '\nglobalThis.__board = { LB_ROWS_OVERSCAN, stopRunBoardRender, renderRunBoard, runRowHtml, rowHeightProbe, buildRunOffsets, runRowIndexAt, paintRunBoardWindow, onRunBoardScroll, onRunBoardResize, refreshRunBoardLayout, getState: function () { return lbState; } };', ctx);
  ctx.__board.rowsEl = rowsEl;
  ctx.__board.scrollEl = scrollEl;
  ctx.__board.rafQueue = rafQueue;
  ctx.__board.pump = () => { while (rafQueue.length) rafQueue.shift()(); };
  return ctx.__board;
}

const PARTY_TWO = [{ name: 'RUNE', cls: 'sigrun', dmg: 900 }, { name: 'ASTRI', cls: 'astrid', dmg: 600 }];

test('leaderboard virtual window paints only visible rows and reaches every row up to the last', () => {
  const rows = Array.from({ length: 500 }, (_, i) => makeRun(i, NAMES[i % NAMES.length], CLASSES[i % CLASSES.length], 5000 - i * 3, { party: i === 499 ? PARTY_TWO : [] }));
  const board = loadBoardRenderer(() => rows);
  const returned = board.renderRunBoard('run-499');
  assert.equal(returned, rows, 'renderRunBoard still returns the full row list');
  const st = board.getState();
  assert.equal(st.rows.length, 500);
  assert.equal(st.total, 499 * 31 + 92.46875, 'total height includes the party row');
  const first = board.rowsEl.entries();
  assert.ok(first.length >= 15 && first.length < 80, 'only a window of rows is in the DOM, got ' + first.length);
  assert.equal(first[0].rank, 1);
  assert.equal(first[0].pos, 1);
  assert.equal(first[0].size, 500);
  assert.equal(board.rowsEl.style.paddingTop, '0px');
  assert.ok(parseFloat(board.rowsEl.style.paddingBottom) > 10000, 'bottom padding keeps the full scroll height');
  assert.equal(/#500|>500<\/span>/.test(board.rowsEl.innerHTML), false, 'the lowest row is not painted at the top');
  // Scrolling to the bottom paints the last window: rank 500, its highlight and party details.
  board.scrollEl.scrollTop = st.total;
  board.onRunBoardScroll();
  assert.equal(board.rafQueue.length, 1, 'scroll paints on the next animation frame');
  board.onRunBoardScroll();
  assert.equal(board.rafQueue.length, 1, 'several scroll events share one frame');
  board.pump();
  const lastWin = board.rowsEl.entries();
  assert.equal(lastWin[lastWin.length - 1].rank, 500);
  assert.equal(lastWin[lastWin.length - 1].score, '3503');
  assert.match(lastWin[lastWin.length - 1].cls, /\bmine\b/);
  assert.match(lastWin[lastWin.length - 1].inner, /ONE PARTY · EACH VIKING'S DAMAGE/);
  assert.match(lastWin[lastWin.length - 1].inner, />RUNE<\/span>[\s\S]*?>900 DMG</);
  assert.ok(parseFloat(board.rowsEl.style.paddingTop) > 10000);
  assert.equal(board.rowsEl.style.paddingBottom, '0px');
  // Scrolling through the board in steps reaches every rank exactly as expected.
  const seen = new Set();
  for (let y = 0; y <= st.total + 619; y += 450) {
    board.scrollEl.scrollTop = y;
    board.onRunBoardScroll();
    board.pump();
    for (const e of board.rowsEl.entries()) {
      seen.add(e.rank);
      assert.equal(e.size, 500);
      assert.equal(e.pos, e.rank, 'aria-posinset matches rank');
      assert.equal(/\bodd\b/.test(e.cls), (e.rank - 1) % 2 === 0, 'row striping keeps whole-list parity for rank ' + e.rank);
      const expected = 5000 - (e.rank - 1) * 3;
      if (e.rank !== 500) assert.equal(e.score, String(expected), 'score kept for rank ' + e.rank);
    }
  }
  assert.equal(seen.size, 500, 'every row 1..500 is reachable by scrolling');
  for (let r = 1; r <= 500; r++) assert.ok(seen.has(r), 'rank ' + r + ' listed');
  // Small boards paint every row at once with no spacers; empty boards keep their message.
  const small = loadBoardRenderer(() => rows.slice(0, 3));
  assert.equal(small.renderRunBoard(null).length, 3);
  assert.equal(small.rowsEl.entries().length, 3);
  assert.equal(small.rowsEl.style.paddingTop, '0px');
  assert.equal(small.rowsEl.style.paddingBottom, '0px');
  assert.equal(small.rafQueue.length, 0);
  const empty = loadBoardRenderer(() => []);
  assert.deepEqual(empty.renderRunBoard(null), []);
  assert.match(empty.rowsEl.innerHTML, /NO RUNS YET/);
  assert.equal(empty.getState(), null);
});

test('leaderboard window cancels stale scroll frames on close or reopen and keeps party heights', () => {
  const rows = Array.from({ length: 600 }, (_, i) => makeRun(i, NAMES[i % NAMES.length], CLASSES[i % CLASSES.length], 1000 - i, { party: i === 4 ? PARTY_TWO : [] }));
  const board = loadBoardRenderer(() => rows);
  board.renderRunBoard('run-599');
  const before = board.rowsEl.innerHTML;
  assert.equal(board.rowsEl.style.paddingTop, '0px');
  board.scrollEl.scrollTop = 12000;
  board.onRunBoardScroll();
  const stalePump = board.rafQueue.shift();
  board.stopRunBoardRender();
  assert.equal(board.getState(), null);
  assert.equal(board.rowsEl.style.paddingTop, '');
  assert.equal(board.rowsEl.style.paddingBottom, '');
  stalePump();
  assert.equal(board.rowsEl.innerHTML, before, 'a closed board stops painting');
  assert.equal(board.rafQueue.length, 0);
  // Reopening with a new highlight starts fresh at the top; an old queued frame is ignored.
  board.scrollEl.scrollTop = 0;
  board.renderRunBoard('run-10');
  const first = board.rowsEl.entries();
  assert.equal(first[0].rank, 1);
  assert.match(board.rowsEl.innerHTML, /\bmine\b/, 'new highlight is in the first window');
  assert.match(board.rowsEl.innerHTML, /ONE PARTY · EACH VIKING'S DAMAGE/, 'party row in the first window keeps its details');
  board.scrollEl.scrollTop = 12000;
  board.onRunBoardScroll();
  const stale = board.rafQueue.shift();
  board.scrollEl.scrollTop = 0;
  board.renderRunBoard('run-0');
  assert.equal(board.rowsEl.entries()[0].rank, 1);
  stale();
  assert.equal(board.rowsEl.entries()[0].rank, 1, 'stale frame from the previous open did not paint');
  board.scrollEl.scrollTop = 12000;
  board.onRunBoardScroll();
  board.pump();
  assert.ok(board.rowsEl.entries().some((e) => e.rank > 380), 'the new board still paints after scrolling');
  // Party height probe is driven by party size (solo 31, party of 2 adds one row).
  const metrics = board.rowHeightProbe(rows, 900);
  assert.equal(metrics.solo, 31);
  assert.ok(metrics.party[2] > metrics.solo + 40);
  const off = board.buildRunOffsets(rows, metrics);
  assert.equal(off.ends.length, 600);
  assert.equal(off.total, 599 * 31 + metrics.party[2]);
  assert.equal(board.runRowIndexAt(off.ends, 0), 0);
  assert.equal(board.runRowIndexAt(off.ends, off.total), 600);
});

test('leaderboard first paint covers a large scroll port after rows grow the card, and resize repaints', () => {
  const rows30 = Array.from({ length: 30 }, (_, i) => makeRun(i, NAMES[i % NAMES.length], CLASSES[i % CLASSES.length], 900 - i));
  const large = loadBoardRenderer(() => rows30, { clientHeight: 124, growTo: 1223 });
  large.renderRunBoard(null);
  const all30 = large.rowsEl.entries();
  assert.equal(all30.length, 30, 'every row is painted when a large viewport fits all 30');
  assert.deepEqual(all30.map((e) => e.rank), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.equal(large.rowsEl.style.paddingTop, '0px');
  assert.equal(large.rowsEl.style.paddingBottom, '0px');
  assert.equal(large.scrollEl.clientHeight, 1223);
  // A long list also repaints to cover the newly revealed viewport rows at once.
  const mixed = Array.from({ length: 600 }, (_, i) => makeRun(i, NAMES[i % NAMES.length], CLASSES[i % CLASSES.length], 5000 - i, {
    party: i === 3 ? PARTY_TWO.concat([{ name: 'TORVI', cls: 'halvar', dmg: 300 }]) : (i === 4 ? PARTY_TWO.concat([{ name: 'TORVI', cls: 'halvar', dmg: 300 }, { name: 'FREYA', cls: 'bjorn', dmg: 200 }]) : [])
  }));
  const board = loadBoardRenderer(() => mixed, { clientHeight: 124, growTo: 1223 });
  board.renderRunBoard('run-599');
  const st = board.getState();
  assert.equal(board.scrollEl.clientHeight, 1223);
  const first = board.rowsEl.entries();
  const needLast = board.runRowIndexAt(st.ends, 1223);
  assert.ok(needLast >= 30, 'a 1223px port shows at least 30 mixed rows, got ' + needLast);
  assert.equal(first.length, Math.min(600, needLast + board.LB_ROWS_OVERSCAN), 'window covers the grown viewport plus overscan, got ' + first.length + ' for ' + needLast + ' visible rows');
  assert.equal(first[0].rank, 1);
  assert.deepEqual(first.map((e) => e.rank), Array.from({ length: first.length }, (_, i) => i + 1), 'first window is contiguous from rank 1');
  assert.equal(board.rowsEl.style.paddingTop, '0px');
  assert.ok(Math.abs(parseFloat(board.rowsEl.style.paddingBottom) - (st.total - st.ends[first.length - 1])) < 0.01, 'bottom padding keeps the full height');
  const probe = board.rowHeightProbe(mixed, 900);
  assert.ok(probe.party[3] > probe.solo && probe.party[4] > probe.party[3], 'party of 3 and 4 probes have distinct growing heights');
  // Resize: the scroll port shrinks; one animation frame repaints around the current position.
  board.scrollEl.scrollTop = st.ends[50] - 10;
  board.scrollEl.clientHeight = 300;
  board.onRunBoardResize();
  assert.equal(board.rafQueue.length, 1, 'resize schedules one layout refresh');
  board.onRunBoardResize();
  assert.equal(board.rafQueue.length, 1, 'several resize events share one frame');
  board.pump();
  const top = board.scrollEl.scrollTop;
  const rankAt = (y) => { let i = 0; while (st.ends[i] <= y) i++; return i + 1; };
  const topRank = rankAt(top);
  const bottomRank = rankAt(top + 300 - 1);
  const after = board.rowsEl.entries().map((e) => e.rank);
  assert.ok(after.includes(topRank), 'visible top rank ' + topRank + ' is in the DOM after resize');
  assert.ok(after.includes(bottomRank), 'visible bottom rank ' + bottomRank + ' is in the DOM after resize');
  assert.equal(after.includes(1), false, 'resize keeps the scrolled-to area, not the top');
  assert.equal(board.rafQueue.length, 0);
  // Closing while a resize frame is pending cancels it cleanly.
  board.scrollEl.clientHeight = 500;
  board.onRunBoardResize();
  const pending = board.rafQueue.shift();
  board.stopRunBoardRender();
  assert.equal(board.getState(), null);
  pending();
  assert.equal(board.getState(), null, 'a stale resize frame does not rebuild a closed board');
});
