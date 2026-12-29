/**
 * @file IRONBLOOD — online player count
 * Keeps one heartbeat session alive with the tiny presence service while the
 * page is open, and shows the real number of live sessions on the main menu.
 * No count is invented: a successful response with a number is shown as
 * "<n> playing now"; a failed request shows "player count unavailable".
 */
(function (root) {
  'use strict';

  const ENDPOINT = 'https://ironblood-presence-qga9kt.freebuff.site/presence';
  const HEARTBEAT_MS = 5000;
  const HIDDEN_HEARTBEAT_MS = 15000;
  const REQUEST_TIMEOUT_MS = 7000;
  const TEXT_CHECKING = 'checking players...';
  const TEXT_UNAVAILABLE = 'player count unavailable';
  const TEXT_PLAYING = 'playing now';
  const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
  const MAX_PRESENCE_COUNT = 1000000;
  let idCounter = 0;

  /** Plain words for the menu badge for each connection state. */
  function formatPresence(state, count) {
    if (state === 'online' && typeof count === 'number' && isFinite(count) && count >= 0 && count <= MAX_PRESENCE_COUNT) {
      return Math.floor(count) + ' ' + TEXT_PLAYING;
    }
    if (state === 'checking') return TEXT_CHECKING;
    return TEXT_UNAVAILABLE;
  }

  /** Read a count from a service reply; null when the reply is not a usable count. */
  function parsePresenceResponse(data) {
    if (!data || typeof data !== 'object') return null;
    const n = data.count;
    if (typeof n !== 'number' || !isFinite(n) || n < 0 || n > MAX_PRESENCE_COUNT) return null;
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

  function presenceMs(value, fallback) {
    return value > 0 ? value : fallback;
  }

  function presenceFetch(opts) {
    return opts.fetch || (typeof root.fetch === 'function' ? root.fetch.bind(root) : null);
  }

  function presenceActive(opts) {
    return typeof opts.isActive === 'function' ? opts.isActive : defaultActive;
  }

  function presenceOnChange(opts) {
    return typeof opts.onChange === 'function' ? opts.onChange : function () {};
  }

  function presenceConfig(options) {
    const opts = options || {};
    return {
      endpoint: opts.endpoint || ENDPOINT,
      heartbeatMs: presenceMs(opts.heartbeatMs, HEARTBEAT_MS),
      hiddenMs: presenceMs(opts.hiddenHeartbeatMs, HIDDEN_HEARTBEAT_MS),
      timeoutMs: presenceMs(opts.timeoutMs, REQUEST_TIMEOUT_MS),
      isActive: presenceActive(opts),
      fetchFn: presenceFetch(opts),
      onChange: presenceOnChange(opts),
      rawSessionId: opts.sessionId
    };
  }

  function newPresenceState(config) {
    return {
      cfg: config,
      sessionId: null,
      state: 'checking',
      count: null,
      timer: 0,
      inFlight: false,
      activeRequest: null,
      pending: false,
      stopped: true,
      gen: 0,
      lastEmit: '',
      listeners: []
    };
  }

  // Only tell the page when the words, state or number really change, so a
  // polite live region is not re-announced on every unchanged heartbeat.
  function emitPresence(c) {
    const label = formatPresence(c.state, c.count);
    const key = c.state + '|' + (c.count === null ? '' : c.count) + '|' + label;
    const lastEmit = c.lastEmit;
    if (key === lastEmit) return;
    c.lastEmit = key;
    c.cfg.onChange(label, c.state, c.count);
  }

  function setPresenceOnline(c, n) {
    c.state = 'online';
    c.count = n;
    emitPresence(c);
  }

  function setPresenceOffline(c) {
    c.state = 'offline';
    c.count = null;
    emitPresence(c);
  }

  function newPresenceRequest(cfg) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout = controller ? setTimeout(function () { controller.abort(); }, cfg.timeoutMs) : 0;
    return { controller: controller, timeout: timeout };
  }

  function finishPresenceRequest(c, request, tracked) {
    if (request.timeout) clearTimeout(request.timeout);
    if (tracked && c.activeRequest === request) c.activeRequest = null;
  }

  async function sendPresence(c, payload, keepalive, tracked) {
    const cfg = c.cfg;
    if (!cfg.fetchFn) throw new Error('fetch unavailable');
    const request = newPresenceRequest(cfg);
    if (tracked) c.activeRequest = request;
    const controller = request.controller;
    try {
      const res = await cfg.fetchFn(cfg.endpoint, {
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
      finishPresenceRequest(c, request, tracked);
    }
  }

  function cancelActiveRequest(c) {
    const request = c.activeRequest;
    c.activeRequest = null;
    if (!request) return;
    if (request.timeout) clearTimeout(request.timeout);
    if (request.controller) {
      try { request.controller.abort(); } catch (err) { /* ignore */ }
    }
  }

  function schedulePresence(c) {
    if (c.stopped || c.timer) return;
    c.timer = setTimeout(function () { c.timer = 0; beatPresence(c); }, c.cfg.isActive() ? c.cfg.heartbeatMs : c.cfg.hiddenMs);
  }

  function beatAlive(c, gen) {
    return !c.stopped && c.gen === gen;
  }

  function finishPresenceBeat(c, gen) {
    if (c.gen !== gen) return;
    c.inFlight = false;
    if (c.stopped) return;
    if (c.pending) { c.pending = false; beatPresence(c); }
    else schedulePresence(c);
  }

  async function beatPresence(c) {
    if (c.stopped || c.inFlight || !c.sessionId) return;
    c.inFlight = true; c.timer = 0;
    const gen = c.gen;
    const sessionId = c.sessionId;
    const send = function (payload, keepalive) { return sendPresence(c, payload, keepalive, true); };
    const setOffline = function () { setPresenceOffline(c); };
    const setOnline = function (n) { setPresenceOnline(c, n); };
    try {
      const data = await send({ id: sessionId }, false);
      if (!beatAlive(c, gen)) return;
      const n = parsePresenceResponse(data);
      if (n === null) setOffline(); else setOnline(n);
    } catch (err) {
      if (beatAlive(c, gen)) setOffline();
    } finally {
      finishPresenceBeat(c, gen);
    }
  }

  function refreshPresenceNow(c) {
    if (c.stopped) return;
    if (c.timer) { clearTimeout(c.timer); c.timer = 0; }
    if (c.inFlight) { c.pending = true; return; }
    beatPresence(c);
  }

  function leavePresence(c) {
    if (!c.sessionId) return;
    try {
      const done = sendPresence(c, { id: c.sessionId, leave: true }, true);
      if (done && typeof done.catch === 'function') done.catch(function () {});
    } catch (err) { /* leaving is best effort */ }
  }

  function onPresenceVisibility(c) {
    if (root.document && root.document.visibilityState === 'visible') refreshPresenceNow(c);
  }

  function onPresencePageHide(c) { leavePresence(c); }

  function bindPresenceEvents(c) {
    function add(target, type, fn) {
      if (target && typeof target.addEventListener === 'function') {
        target.addEventListener(type, fn);
        c.listeners.push([target, type, fn]);
      }
    }
    add(root.document, 'visibilitychange', function () { onPresenceVisibility(c); });
    add(root, 'focus', function () { refreshPresenceNow(c); });
    add(root, 'pageshow', function () { refreshPresenceNow(c); });
    add(root, 'pagehide', function () { onPresencePageHide(c); });
  }

  function startPresence(c) {
    if (!c.stopped) return;
    c.gen++;
    c.inFlight = false;
    c.sessionId = validSessionId(c.cfg.rawSessionId) ? c.cfg.rawSessionId : makeSessionId();
    c.stopped = false; c.state = 'checking'; c.count = null; c.lastEmit = '';
    emitPresence(c);
    bindPresenceEvents(c);
    beatPresence(c);
  }

  function stopPresence(c) {
    if (c.stopped) return;
    c.gen++;
    c.stopped = true;
    c.inFlight = false;
    cancelActiveRequest(c);
    if (c.timer) { clearTimeout(c.timer); c.timer = 0; }
    c.pending = false;
    for (const item of c.listeners) {
      try { item[0].removeEventListener(item[1], item[2]); } catch (err) { /* ignore */ }
    }
    c.listeners.length = 0;
    leavePresence(c);
  }

  function createPresence(options) {
    const c = newPresenceState(presenceConfig(options));
    return {
      start: function () { startPresence(c); },
      stop: function () { stopPresence(c); },
      refreshNow: function () { refreshPresenceNow(c); },
      getState: function () { return c.state; },
      getCount: function () { return c.count; },
      getText: function () { return formatPresence(c.state, c.count); },
      getSessionId: function () { return c.sessionId; }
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

  function badgeUpdater(badge, textEl) {
    const shown = { state: badge.dataset.state || 'checking', text: textEl.textContent };
    return function (label, state) {
      if (state !== shown.state) { badge.dataset.state = state; shown.state = state; }
      if (label !== shown.text) { textEl.textContent = label; shown.text = label; }
    };
  }

  function presenceFacade() {
    return Object.assign({}, api, {
      start: function () { if (current) current.start(); },
      stop: function () { if (current) current.stop(); },
      refreshNow: function () { if (current) current.refreshNow(); },
      state: function () { return current ? current.getState() : 'offline'; },
      count: function () { return current ? current.getCount() : null; },
      text: function () { return current ? current.getText() : TEXT_UNAVAILABLE; }
    });
  }

  function init() {
    const badge = root.document.getElementById('menuPresence');
    const textEl = root.document.getElementById('menuPresenceText');
    if (!badge || !textEl) return;
    current = createPresence({ onChange: badgeUpdater(badge, textEl) });
    root.IB.Presence = presenceFacade();
    current.start();
  }

  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
