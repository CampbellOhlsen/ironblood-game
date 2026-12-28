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

  const ENDPOINT = 'https://ironblood-presence-qga9kt-preview.freebuff.site/leaderboard';
  const TIMEOUT_MS = 7000;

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
      if (!r || typeof r !== 'object' || r.id == null) continue;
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

  async function requestJson(url, init, opts) {
    const o = opts || {};
    const fetchFn = typeof o.fetch === 'function' ? o.fetch : defaultFetch();
    if (!fetchFn) throw new Error('fetch unavailable');
    const timeoutMs = requestTimeout(o);
    const controller = requestController();
    const timer = controller ? setTimeout(function () { controller.abort(); }, timeoutMs) : 0;
    try {
      const res = await fetchFn(url, requestInit(init, controller));
      if (!res || !res.ok) throw new Error('bad status');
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
    const url = o.endpoint || ENDPOINT;
    const data = await requestJson(url, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store',
      credentials: 'omit'
    }, o);
    const runs = parseRunsResponse(data);
    if (!runs) throw new Error('bad leaderboard reply');
    return runs;
  }

  /**
   * Post one finished run to the shared leaderboard. Uses text/plain JSON so
   * the browser sends no CORS preflight; the Worker checks the Origin header.
   * @param {object} run cleaned run record
   * @param {{endpoint?: string, fetch?: Function, timeoutMs?: number}} [opts]
   * @returns {Promise<object>} the accepted run
   */
  function submitInit(run) {
    return {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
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
    const url = o.endpoint || ENDPOINT;
    const data = await requestJson(url, submitInit(run), o);
    if (!validSubmitReply(data)) throw new Error('bad submit reply');
    return data.run;
  }

  const api = {
    ENDPOINT: ENDPOINT,
    TIMEOUT_MS: TIMEOUT_MS,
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
