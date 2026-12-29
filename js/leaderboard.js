/**
 * @file IRONBLOOD — shared online leaderboard client
 * Finished runs are posted to the tiny leaderboard service alongside the
 * presence Worker (Cloudflare Worker + D1). Every player device fetches the
 * same list, so online players can see each other's runs. If the service is
 * unreachable the game keeps working and shows the runs saved on this device.
 * No score or count is invented: a failed request rejects/returns an error.
 */
(function (root) {
  'use strict';

  const ENDPOINT = 'https://ironblood-presence-qga9kt.freebuff.site/leaderboard';
  const TIMEOUT_MS = 7000;
  const BOARD_MODE_KEY = 'ironblood.boardMode';
  const LOCAL_STATUS = 'LOCAL BOARD · AUDIT MODE — NOT SHARED';
  // Known runs created by audit/soak checks before the opt-in local-board flag.
  // They stay hidden from every board until the admin cleanup removes them.
  const KNOWN_TEST_RUN_IDS = Object.freeze([
    'my7ucegd-imef88', 'my7uw7l3-5iy77p', 'my7s8097-px12p4', 'my7r19bq-4xfhyd',
    'my7qr07d-dl8axf', 'my7rbgtr-2np0lk', 'my7q7ak8-12gzxs', 'my7q2936-y8bt8k',
    'my7q4oq4-8z0ise', 'my7qb8zc-ah5pnm', 'my7qifmj-nbcaxq', 'my7rhce3-swr1wv',
    'my7qfn8s-xdfqow', 'my7qcw3y-x7tmxb', 'my7zkijr-t4l6nq', 'my7zjttu-xbumvs',
    'my7pdxf0-42opo5', 'my7pbvuq-vsp4gj', 'my7zkios-zcf6nq', 'my7zjtyv-y21xxr',
    'my7zki67-zzysda', 'my7f5pf7-81iesx', 'my7faaqt-c1pm8s', 'probe-my7ffcow',
    'my7zy142-ga4cn9', 'my7zkiem-su5cq3', 'my7zju5w-1dux9g', 'my7zjthd-33fi8q',
    'my7f95tq-8sgdts', 'my7f7vhq-3yfauq'
  ]);
  const KNOWN_TEST_SET = new Set(KNOWN_TEST_RUN_IDS);

  /** True for an explicitly known audit/soak run id or a probe- run id. */
  function isKnownTestRun(runOrId) {
    const id = typeof runOrId === 'string' ? runOrId : (runOrId && typeof runOrId === 'object' ? runOrId.id : '');
    if (typeof id !== 'string' || !id) return false;
    return KNOWN_TEST_SET.has(id) || id.indexOf('probe-') === 0;
  }

  /** Return a copy of the list without known audit/soak entries. */
  function filterTestRuns(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (r) { return !!r && typeof r === 'object' && !isKnownTestRun(r); });
  }

  function urlLocalBoard() {
    try {
      if (!root.location || !root.location.search) return false;
      return new URLSearchParams(root.location.search).get('board') === 'local';
    } catch (err) { return false; }
  }

  function flagLocalBoard() {
    if (root.IRONBLOOD_LOCAL_BOARD === true || root.IRONBLOOD_BOARD_MODE === 'local') return true;
    try { return !!(root.localStorage && root.localStorage.getItem(BOARD_MODE_KEY) === 'local'); } catch (err) { return false; }
  }

  /**
   * Opt-in local board mode for audits and automation. Normal players use the
   * shared board. Enable with ?board=local, window.IRONBLOOD_LOCAL_BOARD = true,
   * window.IRONBLOOD_BOARD_MODE = 'local', or localStorage ironblood.boardMode = 'local'.
   * @param {{localMode?: boolean}} [opts]
   * @returns {boolean}
   */
  function isLocalMode(opts) {
    if (opts && opts.localMode === true) return true;
    if (opts && opts.localMode === false) return false;
    return urlLocalBoard() || flagLocalBoard();
  }

  /**
   * Merge local runs and shared online runs without duplicates by run id.
   * Shared entries win on an id match. Sorted like Core.sortRuns: highest
   * score first, then newest, then id. Returns a new array.
   * @param {Array<object>} [local] runs saved on this device
   * @param {Array<object>} [remote] runs returned by the shared service
   * @returns {Array<object>}
   */
  function mergeAdd(byId, list) {
    if (!Array.isArray(list)) return;
    for (const r of list) {
      if (!r || typeof r !== 'object' || r.id == null || isKnownTestRun(r)) continue;
      const id = String(r.id);
      if (!id || Object.prototype.hasOwnProperty.call(byId, id)) continue;
      byId[id] = r;
    }
  }

  function compareRuns(a, b) {
    const sd = (Number(b.score) || 0) - (Number(a.score) || 0);
    if (sd) return sd;
    const td = (Number(b.at) || 0) - (Number(a.at) || 0);
    if (td) return td;
    return String(a.id) < String(b.id) ? 1 : -1;
  }

  function mergeRuns(local, remote) {
    const byId = Object.create(null);
    mergeAdd(byId, remote);
    mergeAdd(byId, local);
    return Object.keys(byId).map(function (id) { return byId[id]; }).sort(compareRuns);
  }

  /**
   * Read the run list from a service reply. Null when the reply is not a
   * valid leaderboard response.
   * @param {*} data parsed JSON reply
   * @returns {Array<object>|null}
   */
  function parseRunsResponse(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.runs)) return null;
    return data.runs;
  }

  function defaultFetch() {
    return typeof root.fetch === 'function' ? root.fetch.bind(root) : null;
  }

  function requestInit(init, controller) {
    return controller ? Object.assign({}, init, { signal: controller.signal }) : init;
  }

  function requestTimeout(opts) {
    return opts.timeoutMs > 0 ? opts.timeoutMs : TIMEOUT_MS;
  }

  function requestController() {
    return typeof AbortController !== 'undefined' ? new AbortController() : null;
  }

  async function badStatusError(res) {
    let code = '';
    try {
      const bad = await res.json();
      if (bad && typeof bad.error === 'string') code = bad.error;
    } catch (err) { code = ''; }
    const error = new Error(code === 'discord_sign_in_required' ? 'discord sign-in required' : 'bad status');
    error.code = code;
    error.status = res && res.status;
    return error;
  }

  async function requestJson(url, init, opts) {
    const o = opts || {};
    const fetchFn = typeof o.fetch === 'function' ? o.fetch : defaultFetch();
    if (!fetchFn) throw new Error('fetch unavailable');
    const timeoutMs = requestTimeout(o);
    const controller = requestController();
    const timer = controller ? setTimeout(function () { controller.abort(); }, timeoutMs) : 0;
    try {
      const res = await fetchFn(url, requestInit(init, controller));
      if (!res || !res.ok) throw await badStatusError(res);
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Fetch every shared run shown on the online leaderboard.
   * @param {{endpoint?: string, fetch?: Function, timeoutMs?: number}} [opts]
   * @returns {Promise<Array<object>>}
   */
  async function fetchRuns(opts) {
    const o = opts || {};
    if (isLocalMode(o)) return [];
    const url = o.endpoint || ENDPOINT;
    const data = await requestJson(url, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store',
      credentials: 'omit'
    }, o);
    const runs = parseRunsResponse(data);
    if (!runs) throw new Error('bad leaderboard reply');
    return filterTestRuns(runs);
  }

  /**
   * Post one finished run to the shared leaderboard. Uses text/plain JSON so
   * the browser sends no CORS preflight; the Worker checks the Origin header.
   * @param {object} run cleaned run record
   * @param {{endpoint?: string, fetch?: Function, timeoutMs?: number}} [opts]
   * @returns {Promise<object>} the accepted run
   */
  function submitInit(run, token) {
    const headers = { 'Content-Type': 'text/plain;charset=UTF-8' };
    if (typeof token === 'string' && token) headers.Authorization = 'Bearer ' + token;
    return {
      method: 'POST',
      headers,
      body: JSON.stringify(run),
      cache: 'no-store',
      credentials: 'omit'
    };
  }

  function validSubmitReply(data) {
    return !!data && data.ok === true && !!data.run && typeof data.run === 'object';
  }

  async function submitRun(run, opts) {
    if (!run || typeof run !== 'object' || Array.isArray(run)) throw new Error('bad run');
    const o = opts || {};
    if (isLocalMode(o)) return run;
    const url = o.endpoint || ENDPOINT;
    const data = await requestJson(url, submitInit(run, o.token), o);
    if (!validSubmitReply(data)) throw new Error('bad submit reply');
    return data.run;
  }

  const api = {
    ENDPOINT: ENDPOINT,
    TIMEOUT_MS: TIMEOUT_MS,
    BOARD_MODE_KEY: BOARD_MODE_KEY,
    LOCAL_STATUS: LOCAL_STATUS,
    KNOWN_TEST_RUN_IDS: KNOWN_TEST_RUN_IDS,
    isKnownTestRun: isKnownTestRun,
    filterTestRuns: filterTestRuns,
    isLocalMode: isLocalMode,
    mergeRuns: mergeRuns,
    parseRunsResponse: parseRunsResponse,
    fetchRuns: fetchRuns,
    submitRun: submitRun
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document) return;
  root.IB = root.IB || {};
  root.IB.Leaderboard = api;
})(typeof window !== 'undefined' ? window : globalThis);
