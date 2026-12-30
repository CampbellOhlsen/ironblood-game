'use strict';

// Shared board state transitions in js/game.js, run in a small VM context.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const gameSrc = fs.readFileSync(path.join(root, 'js/game.js'), 'utf8');
const flush = () => new Promise((resolve) => setImmediate(resolve));

function fakeEl() {
  const el = { hidden: false, classList: { toggle(cls, on) { el.hidden = !!on; } } };
  return el;
}
function loadBoard(api, overrides) {
  const start = gameSrc.indexOf('let sharedRuns = [];');
  const end = gameSrc.indexOf('\nconst game = {', start);
  const promptStart = gameSrc.indexOf('function syncSignInPrompts()');
  const promptEnd = gameSrc.indexOf('\nfunction syncDiscordUi()', promptStart);
  assert.ok(start > 0 && end > start, 'shared board block found');
  assert.ok(promptStart > 0 && promptEnd > promptStart, 'sign-in prompt sync block found');
  const promptBtn = fakeEl();
  const statuses = [];
  const ctx = Object.assign({
    IB: { Leaderboard: api },
    SHARED_RUNS_MAX: 500,
    save: { discordId: '123456789012345678', name: 'RUNE' },
    localStorage: { getItem: (k) => (k === 'ironblood.discord.session' ? 'c'.repeat(32) + '.' + 's'.repeat(32) : null) },
    game: { boardOpen: null, boardHighlight: null, endInfo: null },
    net: { mode: 'host' },
    lbSyncEl: { textContent: '' },
    lbScrollEl: { scrollTop: 0 },
    lbRenderedRows: 0,
    renderRunBoard: () => {},
    lbSignInPrompt: fakeEl(),
    endSignInPrompt: fakeEl(),
    PROMPT_SIGNIN_BTNS: [promptBtn],
    discordConfigured: () => true,
    syncDiscordButton: (btn, configured, locked) => btn.classList.toggle('hidden', !configured || locked),
    statuses,
    setDiscordStatus: (text, kind) => statuses.push({ text, kind }),
    loadRuns: () => [],
    cleanRun: (r) => (r && typeof r === 'object' ? r : null)
  }, overrides || {});
  vm.createContext(ctx);
  vm.runInContext(
    gameSrc.slice(start, end) + '\n' + gameSrc.slice(promptStart, promptEnd) +
      '\nglobalThis.__board = { getRuns: () => sharedRuns, getState: () => sharedBoardState, getStatuses: () => statuses, refreshSharedBoard, addSharedRun, submitSharedRun, syncSignInPrompts, signInPromptShown, endScreenCanPost, hasDiscordPostingSession, submitPendingEndRun, getPendingEndRun: () => pendingEndRun };',
    ctx
  );
  return { ctx, B: ctx.__board };
}

const run = (id, score) => ({ id, name: 'RUNE', cls: 'bjorn', score, bosses: 1, party: [], at: 1700000000000 });

test('a failed shared board fetch clears stale shared runs and reports offline', async () => {
  const api = {
    mergeRuns: (local, remote) => local.concat(remote),
    fetchRuns: async () => [run('r-1', 100)]
  };
  const { ctx, B } = loadBoard(api);

  B.refreshSharedBoard();
  await flush();
  assert.equal(B.getState(), 'online');
  assert.equal(B.getRuns().length, 1);
  assert.equal(ctx.lbSyncEl.textContent, 'SHARED ONLINE · 1 RUN');

  api.fetchRuns = async () => { throw new Error('network down'); };
  B.refreshSharedBoard();
  await flush();
  assert.equal(B.getState(), 'offline');
  assert.equal(B.getRuns().length, 0, 'stale shared runs are not shown while offline');
  assert.equal(ctx.lbSyncEl.textContent, 'SHARED LEDGER UNAVAILABLE — SHOWING SAVED RUNS ON THIS DEVICE');

  // Put runs back online, then cover a synchronous throw and a non-promise return.
  api.fetchRuns = async () => [run('r-2', 200)];
  B.refreshSharedBoard();
  await flush();
  assert.equal(B.getRuns().length, 1);
  api.fetchRuns = () => { throw new Error('sync boom'); };
  B.refreshSharedBoard();
  assert.equal(B.getState(), 'offline');
  assert.equal(B.getRuns().length, 0);
  api.fetchRuns = async () => [run('r-3', 300)];
  B.refreshSharedBoard();
  await flush();
  api.fetchRuns = () => null;
  B.refreshSharedBoard();
  assert.equal(B.getState(), 'offline');
  assert.equal(B.getRuns().length, 0);
});

test('local board mode skips shared fetch and submit and keeps the audit status', async () => {
  let fetches = 0, submits = 0;
  const api = {
    isLocalMode: () => true,
    LOCAL_STATUS: 'LOCAL BOARD · AUDIT MODE — NOT SHARED',
    mergeRuns: (local, remote) => local.concat(remote),
    fetchRuns: async () => { fetches++; return [run('shared-1', 900)]; },
    submitRun: async () => { submits++; return run('new-1', 500); }
  };
  const { ctx, B } = loadBoard(api);
  B.refreshSharedBoard();
  await flush();
  assert.equal(fetches, 0, 'local mode never fetches the shared board');
  assert.equal(B.getState(), 'local');
  assert.equal(ctx.lbSyncEl.textContent, 'LOCAL BOARD · AUDIT MODE — NOT SHARED');
  B.submitSharedRun(run('new-1', 500));
  await flush();
  assert.equal(submits, 0, 'local mode never posts a run');
  assert.equal(B.getState(), 'local');
  assert.deepEqual(Array.from(B.getRuns(), (r) => r.id), ['new-1']);
  assert.equal(ctx.lbSyncEl.textContent, 'LOCAL BOARD · AUDIT MODE — NOT SHARED');
});

test('a successful run submit refreshes the full shared board so the count is complete', async () => {
  const saved = run('new-run', 500);
  const other = run('other-run', 300);
  let fetchCount = 0;
  const api = {
    mergeRuns: (local, remote) => {
      const seen = new Set();
      return remote.concat(local).filter((r) => {
        if (!r || seen.has(r.id)) return false;
        seen.add(r.id);
        return true;
      });
    },
    fetchRuns: async () => {
      fetchCount++;
      return [saved, other];
    },
    submitRun: async () => saved
  };
  const { ctx, B } = loadBoard(api);

  B.submitSharedRun(run('new-run', 500));
  await flush();
  await flush();
  assert.equal(fetchCount, 1, 'submit success reloads the list once');
  assert.equal(B.getState(), 'online');
  assert.deepEqual(Array.from(B.getRuns(), (r) => r.id).sort(), ['new-run', 'other-run']);
  assert.equal(ctx.lbSyncEl.textContent, 'SHARED ONLINE · 2 RUNS');

  // A failed submit leaves the current state and list untouched.
  const before = Array.from(B.getRuns(), (r) => r.id);
  api.submitRun = async () => { throw new Error('rejected'); };
  B.submitSharedRun(run('failed-run', 400));
  await flush();
  assert.equal(B.getState(), 'online');
  assert.deepEqual(Array.from(B.getRuns(), (r) => r.id), before);
  assert.equal(fetchCount, 1, 'failed submit does not fetch');
});

test('signed-out players and expired sessions are told to sign in with Discord before posting', async () => {
  const notices = [];
  let posted = 0;
  const api = {
    mergeRuns: (local, remote) => local.concat(remote),
    fetchRuns: async () => [],
    submitRun: async () => { posted++; return run('new-run', 500); }
  };
  const signedOut = loadBoard(api, {
    save: { discordId: '', name: 'RUNE' },
    flashGameNotice: (msg) => notices.push(msg)
  });
  signedOut.B.submitSharedRun(run('guest-run', 100));
  await flush();
  assert.equal(posted, 0, 'a signed-out player makes no shared POST');
  assert.match(notices[0], /SIGN IN WITH DISCORD TO POST A SCORE/);

  notices.length = 0;
  const expired = loadBoard(api, {
    save: { discordId: '123456789012345678', name: 'RUNE' },
    flashGameNotice: (msg) => notices.push(msg)
  });
  expired.ctx.IB.Leaderboard.submitRun = async () => { const err = new Error('discord sign-in required'); err.code = 'discord_sign_in_required'; throw err; };
  expired.B.submitSharedRun(run('expired-run', 100));
  await flush();
  assert.match(notices[0], /SIGN IN WITH DISCORD TO POST A SCORE/);
  assert.equal(posted, 0, 'a refused token is not counted as posted');
});

test('the Discord sign-in prompt shows for signed-out and expired sessions and hides when signed in or local', async () => {
  const api = {
    mergeRuns: (local, remote) => local.concat(remote),
    fetchRuns: async () => [],
    submitRun: async () => run('new-run', 500)
  };
  const signedOut = loadBoard(api, {
    save: { discordId: '', name: 'RUNE' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }
  });
  signedOut.ctx.game.boardOpen = 'menu';
  signedOut.ctx.game.endInfo = { practice: false, pvp: false };
  signedOut.B.syncSignInPrompts();
  assert.equal(signedOut.B.signInPromptShown('leaderboard'), true);
  assert.equal(signedOut.ctx.lbSignInPrompt.hidden, false, 'leaderboard prompt is visible when signed out');
  assert.equal(signedOut.ctx.endSignInPrompt.hidden, true, 'end prompt waits for a finished run');

  signedOut.B.submitSharedRun(run('guest-run', 100));
  await flush();
  signedOut.B.syncSignInPrompts();
  assert.equal(signedOut.B.signInPromptShown('end'), true);
  assert.equal(signedOut.ctx.endSignInPrompt.hidden, false, 'end prompt appears when an unsigned run finishes');
  assert.equal(signedOut.ctx.PROMPT_SIGNIN_BTNS[0].hidden, false, 'prompt button is usable');

  const signedIn = loadBoard(api);
  signedIn.ctx.game.boardOpen = 'menu';
  signedIn.ctx.game.endInfo = { practice: false, pvp: false };
  signedIn.B.syncSignInPrompts();
  assert.equal(signedIn.B.signInPromptShown('leaderboard'), false);
  assert.equal(signedIn.ctx.lbSignInPrompt.hidden, true, 'leaderboard prompt hides for a signed-in session');
  assert.equal(signedIn.ctx.endSignInPrompt.hidden, true, 'end prompt hides for a signed-in session');

  const local = loadBoard(Object.assign({}, api, { isLocalMode: () => true }), {
    save: { discordId: '', name: 'RUNE' },
    localStorage: { getItem: () => null }
  });
  local.ctx.game.boardOpen = 'menu';
  local.B.syncSignInPrompts();
  assert.equal(local.B.signInPromptShown('leaderboard'), false, 'local audit mode never shows the shared sign-in prompt');
  assert.equal(local.ctx.lbSignInPrompt.hidden, true);
});

test('a 401 discord_sign_in_required response shows the prompt instead of failing silently', async () => {
  const api = {
    mergeRuns: (local, remote) => local.concat(remote),
    fetchRuns: async () => [],
    submitRun: async () => { const err = new Error('discord sign-in required'); err.code = 'discord_sign_in_required'; throw err; }
  };
  const { ctx, B } = loadBoard(api);
  ctx.game.boardOpen = 'menu';
  ctx.game.endInfo = { practice: false, pvp: false };
  B.syncSignInPrompts();
  assert.equal(ctx.lbSignInPrompt.hidden, true, 'signed-in prompt starts hidden');
  B.submitSharedRun(run('expired-run', 100));
  await flush();
  B.syncSignInPrompts();
  assert.equal(B.hasDiscordPostingSession(), false, 'a refused session no longer counts as signed in for posting');
  assert.equal(B.signInPromptShown('leaderboard'), true);
  assert.equal(B.signInPromptShown('end'), true);
  assert.equal(ctx.lbSignInPrompt.hidden, false);
  assert.equal(ctx.endSignInPrompt.hidden, false);
  assert.equal(ctx.PROMPT_SIGNIN_BTNS[0].hidden, false);
  assert.ok(B.getStatuses().some(s => /not accepted\. Sign in again/.test(s.text) && s.kind === 'err'), 'a refused 401 replaces any stale signed-in status');
  // End-screen eligibility: only a real online run that would post gets the prompt.
  assert.equal(B.endScreenCanPost(null, 'host'), false);
  assert.equal(B.endScreenCanPost({ practice: true }, 'host'), false);
  assert.equal(B.endScreenCanPost({ pvp: true }, 'host'), false);
  assert.equal(B.endScreenCanPost({ practice: false, pvp: false }, 'guest'), false);
  assert.equal(B.endScreenCanPost({ practice: false, pvp: false }, 'host'), true);
});

test('signing in after a finished run posts the waiting run once and hides the prompt', async () => {
  const submitted = [];
  const api = {
    mergeRuns: (local, remote) => local.concat(remote),
    fetchRuns: async () => [],
    submitRun: async (r, opts) => { submitted.push({ run: r, token: opts && opts.token }); return r; }
  };
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  const { ctx, B } = loadBoard(api, {
    save: { discordId: '', name: 'RUNE' },
    localStorage,
    loadRuns: () => []
  });
  ctx.game.boardOpen = 'menu';
  ctx.game.endInfo = { practice: false, pvp: false };
  B.syncSignInPrompts();
  B.submitSharedRun(run('waiting-run', 500));
  await flush();
  assert.equal(submitted.length, 0, 'a signed-out run is not posted yet');
  assert.equal(B.getPendingEndRun().id, 'waiting-run', 'the finished run waits for sign-in');
  assert.equal(ctx.endSignInPrompt.hidden, false, 'the end prompt asks for sign-in');
  // applyDiscordSignIn stores the verified id and token before calling the helper.
  ctx.save.discordId = '123456789012345678';
  const token = 'c'.repeat(32) + '.' + 's'.repeat(32);
  localStorage.setItem('ironblood.discord.session', token);
  assert.equal(B.submitPendingEndRun(), true, 'sign-in posts the waiting run');
  await flush();
  await flush();
  assert.equal(submitted.length, 1, 'the waiting run is posted exactly once');
  assert.equal(submitted[0].run.id, 'waiting-run');
  assert.equal(submitted[0].token, token);
  assert.equal(B.getPendingEndRun(), null, 'the waiting run is consumed');
  assert.equal(ctx.endSignInPrompt.hidden, true, 'the prompt hides after the post');
  assert.equal(B.submitPendingEndRun(), false, 'calling the helper again does nothing');
  const signIn = gameSrc.slice(gameSrc.indexOf('function applyDiscordSignIn(user)'), gameSrc.indexOf('function signOutDiscord()'));
  assert.match(signIn, /syncDiscordUi\(\);\s*submitPendingEndRun\(\);/, 'Discord sign-in drains the waiting run');
});

test('a 401 refusal keeps the finished run so a fresh sign-in can retry the post', async () => {
  let mode = 'refuse';
  const api = {
    mergeRuns: (local, remote) => local.concat(remote),
    fetchRuns: async () => [],
    submitRun: async (r) => {
      if (mode === 'refuse') { const err = new Error('discord sign-in required'); err.code = 'discord_sign_in_required'; throw err; }
      return r;
    }
  };
  const { ctx, B } = loadBoard(api);
  ctx.game.boardOpen = 'menu';
  ctx.game.endInfo = { practice: false, pvp: false };
  B.submitSharedRun(run('refused-run', 400));
  await flush();
  assert.equal(ctx.endSignInPrompt.hidden, false, 'the refused run shows the prompt');
  assert.equal(B.getPendingEndRun().id, 'refused-run', 'the refused run stays queued');
  mode = 'ok';
  assert.equal(B.submitPendingEndRun(), true, 'a fresh session retries the queued run');
  await flush();
  await flush();
  assert.equal(B.getPendingEndRun(), null, 'a successful retry consumes the run');
  assert.equal(ctx.endSignInPrompt.hidden, true, 'the prompt hides after the successful retry');
});
