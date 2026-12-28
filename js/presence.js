/**
 * @file IRONBLOOD — online player count
 * Keeps one heartbeat session alive with the tiny presence service while the
 * page is open, and shows the real number of live sessions on the main menu.
 * No count is invented: a successful response with a number is shown as
 * "<n> playing now"; a failed request shows "player count unavailable".
 */
(function (root) {
  'use strict';

  const ENDPOINT = 'https://ironblood-presence-qga9kt-preview.freebuff.site/presence';
  const HEARTBEAT_MS = 5000;
  const HIDDEN_HEARTBEAT_MS = 15000;
  const REQUEST_TIMEOUT_MS = 7000;
  const TEXT_CHECKING = 'checking players...';
  const TEXT_UNAVAILABLE = 'player count unavailable';
  const TEXT_PLAYING = 'playing now';
  const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
  let idCounter = 0;

  /** Plain words for the menu badge for each connection state. */
  function formatPresence(state, count) {
    if (state === 'online' && typeof count === 'number' && isFinite(count) && count >= 0) {
      return Math.floor(count) + ' ' + TEXT_PLAYING;
    }
    if (state === 'checking') return TEXT_CHECKING;
    return TEXT_UNAVAILABLE;
  }

  /** Read a count from a service reply; null when the reply is not a usable count. */
  function parsePresenceResponse(data) {
    if (!data || typeof data !== 'object') return null;
    const n = data.count;
    if (typeof n !== 'number' || !isFinite(n) || n < 0) return null;
    return Math.floor(n);
  }

  /** Session ids are random and safe to put in the service body. */
  function validSessionId(id) {
    return typeof id === 'string' && ID_RE.test(id);
  }

  function makeSessionId() {
    try {
      if (root.crypto && typeof root.crypto.randomUUID === 'function') return root.crypto.randomUUID();
    } catch (err) { /* fall through */ }
    const bytes = new Uint8Array(16);
    let filled = false;
    try {
      if (root.crypto && typeof root.crypto.getRandomValues === 'function') {
        root.crypto.getRandomValues(bytes); filled = true;
      }
    } catch (err) { filled = false; }
    let out = '';
    for (let i = 0; i < 16; i++) out += ((filled ? bytes[i] : ((Date.now() + idCounter * 31 + i * 17) & 255)) + 256).toString(16).slice(1);
    return 's-' + out;
  }

  /** The count runs at full speed while the main menu is visible, slower otherwise. */
  function defaultActive() {
    const doc = root.document;
    if (!doc) return true;
    if (doc.visibilityState === 'hidden') return false;
    const menu = doc.getElementById('menu');
    return !menu || !menu.classList.contains('hidden');
  }

  function createPresence(options) {
    const opts = options || {};
    const endpoint = opts.endpoint || ENDPOINT;
    const heartbeatMs = opts.heartbeatMs > 0 ? opts.heartbeatMs : HEARTBEAT_MS;
    const hiddenMs = opts.hiddenHeartbeatMs > 0 ? opts.hiddenHeartbeatMs : HIDDEN_HEARTBEAT_MS;
    const timeoutMs = opts.timeoutMs > 0 ? opts.timeoutMs : REQUEST_TIMEOUT_MS;
    const isActive = typeof opts.isActive === 'function' ? opts.isActive : defaultActive;
    const fetchFn = opts.fetch || (typeof root.fetch === 'function' ? root.fetch.bind(root) : null);
    const onChange = typeof opts.onChange === 'function' ? opts.onChange : function () {};

    let sessionId = null;
    let state = 'checking';
    let count = null;
    let timer = 0;
    let inFlight = false;
    let pending = false;
    let stopped = true;
    let lastEmit = '';

    function text() { return formatPresence(state, count); }

    // Only tell the page when the words, state or number really change, so a
    // polite live region is not re-announced on every unchanged heartbeat.
    function emit() {
      const label = text();
      const key = state + '|' + (count === null ? '' : count) + '|' + label;
      if (key === lastEmit) return;
      lastEmit = key;
      onChange(label, state, count);
    }
    function setOnline(n) { state = 'online'; count = n; emit(); }
    function setOffline() { state = 'offline'; count = null; emit(); }

    async function send(payload, keepalive) {
      if (!fetchFn) throw new Error('fetch unavailable');
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeout = controller ? setTimeout(function () { controller.abort(); }, timeoutMs) : 0;
      try {
        const res = await fetchFn(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify(payload),
          cache: 'no-store',
          credentials: 'omit',
          keepalive: !!keepalive,
          signal: controller ? controller.signal : undefined
        });
        if (!res || !res.ok) throw new Error('bad status');
        return await res.json();
      } finally {
        if (timeout) clearTimeout(timeout);
      }
    }

    function schedule() {
      if (stopped || timer) return;
      timer = setTimeout(function () { timer = 0; beat(); }, isActive() ? heartbeatMs : hiddenMs);
    }

    async function beat() {
      if (stopped || inFlight || !sessionId) return;
      inFlight = true; timer = 0;
      try {
        const data = await send({ id: sessionId }, false);
        if (stopped) return;
        const n = parsePresenceResponse(data);
        if (n === null) setOffline(); else setOnline(n);
      } catch (err) {
        if (!stopped) setOffline();
      } finally {
        inFlight = false;
        if (!stopped) {
          if (pending) { pending = false; beat(); }
          else schedule();
        }
      }
    }

    function refreshNow() {
      if (stopped) return;
      if (timer) { clearTimeout(timer); timer = 0; }
      if (inFlight) { pending = true; return; }
      beat();
    }

    function leave() {
      if (!sessionId) return;
      try {
        const done = send({ id: sessionId, leave: true }, true);
        if (done && typeof done.catch === 'function') done.catch(function () {});
      } catch (err) { /* leaving is best effort */ }
    }

    function handleVisibility() {
      if (root.document && root.document.visibilityState === 'visible') refreshNow();
    }

    function handlePageHide() { leave(); }

    const listeners = [];
    function bind(target, type, fn) {
      if (target && typeof target.addEventListener === 'function') {
        target.addEventListener(type, fn);
        listeners.push([target, type, fn]);
      }
    }

    function start() {
      if (!stopped) return;
      const given = validSessionId(opts.sessionId) ? opts.sessionId : null;
      sessionId = given || makeSessionId();
      stopped = false; state = 'checking'; count = null; lastEmit = '';
      emit();
      bind(root.document, 'visibilitychange', handleVisibility);
      bind(root, 'focus', refreshNow);
      bind(root, 'pageshow', refreshNow);
      bind(root, 'pagehide', handlePageHide);
      beat();
    }

    function stop() {
      if (stopped) return;
      stopped = true;
      if (timer) { clearTimeout(timer); timer = 0; }
      pending = false;
      for (const item of listeners) {
        try { item[0].removeEventListener(item[1], item[2]); } catch (err) { /* ignore */ }
      }
      listeners.length = 0;
      leave();
    }

    return {
      start: start,
      stop: stop,
      refreshNow: refreshNow,
      getState: function () { return state; },
      getCount: function () { return count; },
      getText: text,
      getSessionId: function () { return sessionId; }
    };
  }

  const api = {
    ENDPOINT: ENDPOINT,
    HEARTBEAT_MS: HEARTBEAT_MS,
    HIDDEN_HEARTBEAT_MS: HIDDEN_HEARTBEAT_MS,
    formatPresence: formatPresence,
    parsePresenceResponse: parsePresenceResponse,
    validSessionId: validSessionId,
    createPresence: createPresence
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document) return;

  root.IB = root.IB || {};
  let current = null;

  function init() {
    const badge = root.document.getElementById('menuPresence');
    const textEl = root.document.getElementById('menuPresenceText');
    if (!badge || !textEl) return;
    let shownState = badge.dataset.state || 'checking';
    let shownText = textEl.textContent;
    current = createPresence({
      onChange: function (label, state) {
        if (state !== shownState) { badge.dataset.state = state; shownState = state; }
        if (label !== shownText) { textEl.textContent = label; shownText = label; }
      }
    });
    root.IB.Presence = Object.assign({}, api, {
      start: function () { if (current) current.start(); },
      stop: function () { if (current) current.stop(); },
      refreshNow: function () { if (current) current.refreshNow(); },
      state: function () { return current ? current.getState() : 'offline'; },
      count: function () { return current ? current.getCount() : null; },
      text: function () { return current ? current.getText() : TEXT_UNAVAILABLE; }
    });
    current.start();
  }

  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
