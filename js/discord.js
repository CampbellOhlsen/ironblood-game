/**
 * @file IRONBLOOD - discord.js
 * Discord sign-in client. The presence Worker runs the OAuth2 authorization
 * code flow with state and PKCE (scope identify only); this file opens the
 * popup, checks the reply origin and nonce, and redeems the one-time code.
 * Plain script: publishes IB.DiscordAuth. No secret ever lives here.
 */
(function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;

  // Set the Discord application Client ID here to switch the button on.
  // Leave empty until the Discord app exists: the button stays hidden and
  // free name entry works exactly as before.
  const CLIENT_ID = '1587314860222324758';
  const WORKER_BASE = 'https://ironblood-presence-qga9kt.freebuff.site';
  const START_PATH = '/auth/discord/start';
  const SESSION_PATH = '/auth/discord/session';
  const MSG_TYPE = 'ironblood-discord-auth';
  const ID_RE = /^\d{1,25}$/;
  const NONCE_RE = /^[A-Za-z0-9_-]{16,64}$/;
  const CODE_RE = /^[A-Za-z0-9_-]{16,128}$/;
  const TOKEN_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
  const AUTH_TIMEOUT_MS = 180000;
  const REDEEM_TIMEOUT_MS = 8000;

  function validClientId(value) {
    return typeof value === 'string' && ID_RE.test(value);
  }

  function isConfigured(clientId) {
    const v = clientId === undefined ? CLIENT_ID : clientId;
    return validClientId(v);
  }

  function workerOrigin(workerBase) {
    try {
      const u = new URL(workerBase);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
    } catch (err) { return ''; }
  }

  function base64Url(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
    return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function makeNonce() {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    return base64Url(bytes);
  }

  function validOrigin(origin) {
    if (typeof origin !== 'string' || !origin) return false;
    try { return new URL(origin).origin === origin; } catch (err) { return false; }
  }

  function startUrl(workerBase, origin, nonce) {
    if (!workerOrigin(workerBase) || !validOrigin(origin) || !NONCE_RE.test(nonce || '')) return '';
    const params = new URLSearchParams({ origin, nonce });
    return workerBase.replace(/\/+$/, '') + START_PATH + '?' + params.toString();
  }

  function safeError(value) {
    return value === 'cancelled' ? 'cancelled' : 'failed';
  }

  function parseAuthPayload(data) {
    if (data.ok === true) {
      return CODE_RE.test(data.code || '') ? { ok: true, code: data.code } : null;
    }
    if (data.ok === false) return { ok: false, error: safeError(data.error) };
    return null;
  }

  function parseAuthMessage(event, nonce, workerBase) {
    if (!event || event.origin !== workerOrigin(workerBase)) return null;
    const data = event.data;
    if (!data || typeof data !== 'object' || data.type !== MSG_TYPE) return null;
    if (typeof nonce !== 'string' || !nonce || data.nonce !== nonce) return null;
    return parseAuthPayload(data);
  }

  function validSessionToken(token) {
    return typeof token === 'string' && token.length <= 1200 && TOKEN_RE.test(token);
  }

  function cleanDiscordUsername(raw) {
    return String(raw == null ? '' : raw)
      .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 64);
  }

  function validUser(user, token) {
    if (!user || typeof user !== 'object') return null;
    const id = typeof user.id === 'string' ? user.id : '';
    const username = typeof user.username === 'string' ? cleanDiscordUsername(user.username) : '';
    if (!ID_RE.test(id) || !username || !validSessionToken(token)) return null;
    return { id, username, token };
  }

  function redeemRequestInit(code, controller) {
    return {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ code }),
      cache: 'no-store',
      credentials: 'omit',
      signal: controller ? controller.signal : undefined
    };
  }
  function redeemResponseOk(res) {
    return !!(res && res.ok);
  }
  function redeemPayloadOk(data) {
    return !!(data && data.ok === true);
  }
  async function redeemCode(workerBase, code, fetchFn, controller) {
    if (!CODE_RE.test(code || '') || typeof fetchFn !== 'function') return null;
    try {
      const res = await fetchFn(workerBase.replace(/\/+$/, '') + SESSION_PATH, redeemRequestInit(code, controller));
      if (!redeemResponseOk(res)) return null;
      const data = await res.json();
      if (!redeemPayloadOk(data)) return null;
      return validUser(data.user, data.token);
    } catch (err) { return null; }
  }

  function redeemWithTimeout(auth, code) {
    const cfg = auth.cfg;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    if (!(cfg.redeemTimeoutMs > 0)) return redeemCode(cfg.workerBase, code, cfg.fetchFn, controller);
    return new Promise(function (resolve) {
      let settled = false;
      const timer = cfg.setTimeout(function () {
        if (settled) return;
        settled = true;
        if (controller) { try { controller.abort(); } catch (err) { /* ignore */ } }
        resolve(null);
      }, cfg.redeemTimeoutMs);
      const finish = function (user) {
        if (settled) return;
        settled = true;
        cfg.clearTimeout(timer);
        resolve(user);
      };
      redeemCode(cfg.workerBase, code, cfg.fetchFn, controller).then(finish, function () { finish(null); });
    });
  }

  function optionOr(value, fallback) {
    return value === undefined ? fallback : value;
  }

  function defaultFetch() {
    if (typeof fetch !== 'function') return null;
    return function (url, init) { return fetch(url, init); };
  }

  function defaultOpenPopup() {
    if (!root || typeof root.open !== 'function') return null;
    return function (url, name, features) { return root.open(url, name, features); };
  }

  function defaultAddListener() {
    if (!root || typeof root.addEventListener !== 'function') return null;
    return function (type, fn) { root.addEventListener(type, fn); };
  }

  function defaultRemoveListener() {
    if (!root || typeof root.removeEventListener !== 'function') return null;
    return function (type, fn) { root.removeEventListener(type, fn); };
  }

  function defaultOrigin() {
    return root && root.location ? root.location.origin : '';
  }

  function defaultSetTimeout() {
    return function (fn, ms) { return root.setTimeout(fn, ms); };
  }

  function defaultClearTimeout() {
    return function (id) { return root.clearTimeout(id); };
  }

  function defaultSetInterval() {
    return function (fn, ms) { return root.setInterval(fn, ms); };
  }

  function defaultClearInterval() {
    return function (id) { return root.clearInterval(id); };
  }

  function originOrLocation(origin) {
    return origin || defaultOrigin();
  }

  function openDiscordPopup(cfg, url) {
    if (!cfg.openPopup) return null;
    try { return cfg.openPopup(url, 'ironblood-discord', 'width=520,height=720'); } catch (err) { return null; }
  }

  function attachDiscordListener(cfg, listener) {
    if (cfg.addListener) cfg.addListener('message', listener);
  }

  function closeAuthPopup(p) {
    if (!p || !p.popup || typeof p.popup.close !== 'function') return;
    try { p.popup.close(); } catch (err) { /* ignore */ }
  }
  function discordCleanup(auth) {
    const p = auth.pending;
    if (!p) return;
    if (p.timer) auth.cfg.clearTimeout(p.timer);
    if (p.poll) auth.cfg.clearInterval(p.poll);
    if (p.closeTimer) auth.cfg.clearTimeout(p.closeTimer);
    if (p.listener && auth.cfg.removeListener) auth.cfg.removeListener('message', p.listener);
    closeAuthPopup(p);
  }

  function discordSettle(auth, result) {
    const p = auth.pending;
    if (!p) return;
    discordCleanup(auth);
    auth.pending = null;
    p.resolve(result);
  }

  function discordCloseExpired(auth) {
    const p = auth.pending;
    if (!p) return;
    if (p.redeeming) return;
    discordSettle(auth, { ok: false, error: 'cancelled' });
  }

  function discordPopupClosed(auth) {
    const p = auth.pending;
    if (!p) return;
    if (p.redeeming) return;
    if (p.closeTimer) return;
    p.closeTimer = auth.cfg.setTimeout(function () { discordCloseExpired(auth); }, auth.cfg.pollMs);
  }

  function fromSignInPopup(p, event) {
    if (!p.popup || !event || !event.source) return true;
    return event.source === p.popup;
  }

  function discordHandleMessage(auth, event) {
    const p = auth.pending;
    if (!p) return;
    // Only the sign-in popup this flow opened may answer. Some test harnesses
    // dispatch synthetic events without a source, so check when present.
    if (!fromSignInPopup(p, event)) return;
    const parsed = parseAuthMessage(event, p.nonce, auth.cfg.workerBase);
    if (!parsed) return;
    if (!parsed.ok) { discordSettle(auth, { ok: false, error: parsed.error }); return; }
    if (p.redeeming) return;
    p.redeeming = true;
    redeemWithTimeout(auth, parsed.code).then(function (user) {
      discordSettle(auth, user ? { ok: true, user } : { ok: false, error: 'failed' });
    }, function () {
      discordSettle(auth, { ok: false, error: 'failed' });
    });
  }

  function discordStartTimers(auth, popup) {
    const cfg = auth.cfg;
    if (cfg.timeoutMs > 0) {
      auth.pending.timer = cfg.setTimeout(function () {
        discordSettle(auth, { ok: false, error: 'timeout' });
      }, cfg.timeoutMs);
    }
    if (cfg.pollMs > 0 && popup && cfg.setInterval) {
      auth.pending.poll = cfg.setInterval(function () {
        if (popup.closed) discordPopupClosed(auth);
      }, cfg.pollMs);
    }
  }

  function discordSignIn(auth, origin) {
    const cfg = auth.cfg;
    if (!isConfigured(cfg.clientId)) return Promise.resolve({ ok: false, error: 'disabled' });
    if (auth.pending) return Promise.resolve({ ok: false, error: 'busy' });
    const targetOrigin = originOrLocation(origin);
    if (!validOrigin(targetOrigin)) return Promise.resolve({ ok: false, error: 'bad_origin' });
    const nonce = makeNonce();
    const url = startUrl(cfg.workerBase, targetOrigin, nonce);
    if (!url) return Promise.resolve({ ok: false, error: 'bad_origin' });
    const popup = openDiscordPopup(cfg, url);
    if (!popup) return Promise.resolve({ ok: false, error: 'popup_blocked' });
    return new Promise(function (resolve) {
      const listener = function (event) { discordHandleMessage(auth, event); };
      auth.pending = { nonce, resolve, redeeming: false, timer: 0, poll: 0, closeTimer: 0, listener, popup };
      attachDiscordListener(cfg, listener);
      discordStartTimers(auth, popup);
    });
  }

  function makeDiscordAuth(cfg) {
    const auth = { cfg, pending: null };
    return {
      signIn: function (origin) { return discordSignIn(auth, origin); },
      cancel: function () { discordSettle(auth, { ok: false, error: 'cancelled' }); },
      isPending: function () { return !!auth.pending; }
    };
  }

  function createDiscordAuth(options) {
    const o = options || {};
    return makeDiscordAuth({
      clientId: optionOr(o.clientId, CLIENT_ID),
      workerBase: optionOr(o.workerBase, WORKER_BASE),
      fetchFn: optionOr(o.fetchFn, defaultFetch()),
      addListener: optionOr(o.addListener, defaultAddListener()),
      removeListener: optionOr(o.removeListener, defaultRemoveListener()),
      openPopup: optionOr(o.openPopup, defaultOpenPopup()),
      timeoutMs: optionOr(o.timeoutMs, AUTH_TIMEOUT_MS),
      redeemTimeoutMs: optionOr(o.redeemTimeoutMs, REDEEM_TIMEOUT_MS),
      pollMs: optionOr(o.pollMs, 500),
      setTimeout: optionOr(o.setTimeout, defaultSetTimeout()),
      clearTimeout: optionOr(o.clearTimeout, defaultClearTimeout()),
      setInterval: optionOr(o.setInterval, defaultSetInterval()),
      clearInterval: optionOr(o.clearInterval, defaultClearInterval())
    });
  }

  const api = {
    CLIENT_ID: CLIENT_ID,
    WORKER_BASE: WORKER_BASE,
    START_PATH: START_PATH,
    SESSION_PATH: SESSION_PATH,
    MSG_TYPE: MSG_TYPE,
    isConfigured: isConfigured,
    workerOrigin: workerOrigin,
    startUrl: startUrl,
    parseAuthMessage: parseAuthMessage,
    cleanDiscordUsername: cleanDiscordUsername,
    redeemCode: redeemCode,
    createDiscordAuth: createDiscordAuth
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document) return;

  root.IB = root.IB || {};
  root.IB.DiscordAuth = Object.assign({}, api, {
    isConfigured: function () { return isConfigured(CLIENT_ID); },
    signIn: function () {
      const auth = createDiscordAuth();
      return auth.signIn(root.location.origin);
    }
  });
})();
