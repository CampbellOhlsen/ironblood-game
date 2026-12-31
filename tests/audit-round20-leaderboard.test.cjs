'use strict';
// Audit round 20: victory opens the leaderboard right after endGame starts the
// run post. The board retry must not post the same run a second time while the
// first request is still in flight.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'game.js'), 'utf8');

function functionSource(name) {
  const m = new RegExp('function ' + name + '\\s*\\(').exec(src);
  if (!m) throw new Error('missing function ' + name);
  const start = m.index;
  let depth = 0, i = src.indexOf('{', start);
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

const flush = () => new Promise(resolve => setImmediate(resolve));

function makeEnv(api) {
  const store = new Map();
  let deferred = null;
  const env = {
    console,
    IB: { Leaderboard: api },
    save: { discordId: '123456789012345678' },
    isLocalBoardMode: () => false,
    readDiscordToken: () => 'token',
    writeStoredPendingRun(run) { if (run) store.set('pending', JSON.stringify(run)); else store.delete('pending'); },
    addSharedRun() {},
    refreshSharedBoard() {},
    syncSignInPrompts() {},
    showEndSignInPrompt() {},
    flashGameNotice() {},
    store
  };
  vm.createContext(env);
  vm.runInContext(
    'let pendingEndRun = null;\n' +
    'let endRunSubmitInFlight = null;\n' +
    'function setPendingEndRun(run) { pendingEndRun = run; writeStoredPendingRun(run); }\n' +
    'function getPendingEndRun() { return pendingEndRun; }\n' +
    'function getEndRunSubmitInFlight() { return endRunSubmitInFlight; }\n' +
    ['pendingRunMatches', 'finishSharedSubmit', 'endRunBoardKey', 'beginEndRunSubmit', 'clearEndRunSubmit', 'endRunSubmitPending', 'endRunSubmitFailed', 'submitRemoteRun', 'submitPendingEndRun'].map(functionSource).join('\n'),
    env
  );
  env.setPendingEndRun = env.setPendingEndRun.bind(env);
  env.getPendingEndRun = env.getPendingEndRun.bind(env);
  env.getEndRunSubmitInFlight = env.getEndRunSubmitInFlight.bind(env);
  return env;
}

test('audit round 20: a victory board retry does not double-post an in-flight run', async () => {
  let calls = 0;
  let deferred;
  const api = { submitRun() { calls++; return new Promise((resolve, reject) => { deferred = { resolve, reject }; }); } };
  const env = makeEnv(api);
  const run = { id: 'run-victory', name: 'BROKK', score: 500, at: 1 };

  assert.equal(env.submitRemoteRun(run, api), true, 'endGame starts the first post');
  assert.equal(calls, 1);
  assert.equal(env.getEndRunSubmitInFlight(), 'run-victory');
  assert.equal(env.submitPendingEndRun(), false, 'opening the victory board does not post it again');
  assert.equal(calls, 1, 'only one request is in flight');
  assert.equal(env.getPendingEndRun().id, 'run-victory', 'the pending slot is kept while in flight');

  deferred.resolve(run);
  await flush(); await flush();
  assert.equal(env.getPendingEndRun(), null, 'success consumes the pending slot');
  assert.equal(env.getEndRunSubmitInFlight(), null, 'in-flight marker clears on success');
  assert.equal(env.store.has('pending'), false);

  // A failed request clears the marker so a later board open can retry.
  const run2 = { id: 'run-retry', name: 'BROKK', score: 600, at: 2 };
  assert.equal(env.submitRemoteRun(run2, api), true);
  assert.equal(calls, 2);
  deferred.reject(new Error('network down'));
  await flush(); await flush();
  assert.equal(env.getEndRunSubmitInFlight(), null, 'in-flight marker clears on failure');
  assert.equal(env.getPendingEndRun().id, 'run-retry', 'failed run stays queued');
  assert.equal(env.submitPendingEndRun(), true, 'a later retry posts the queued run');
  assert.equal(calls, 3);
  deferred.resolve(run2);
  await flush(); await flush();
  assert.equal(env.getPendingEndRun(), null);
});
