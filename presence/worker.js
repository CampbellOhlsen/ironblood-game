/**
 * IRONBLOOD online player count and shared leaderboard.
 *
 * A tiny Cloudflare Worker with D1 tables. Every open game page sends a
 * heartbeat with a random session id. The service stores the last time it saw
 * each session, drops sessions older than TTL_MS, and returns the number of
 * live sessions. No number is invented: the count comes only from rows that
 * were refreshed by real connections from an allowed game origin. The shared
 * leaderboard stores sanitised runs and applies cheap per-IP and per-name
 * limits before an upsert.
 */

const TTL_MS = 20000;
const CLEANUP_MS = 30000;
const MAX_BODY = 256;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const LEADERBOARD_MAX = 500;
const RUN_BODY_MAX = 4096;
const CLEANUP_BODY_MAX = 8192;
const CLEANUP_IDS_MAX = 500;
const CLEANUP_CHUNK = 100;
const RUN_ID_RE = /^[A-Za-z0-9-]{4,48}$/;
const IP_LIMIT = 10;
const IP_WINDOW_MS = 600000;
const NAME_COOLDOWN_MS = 30000;
const RATE_CLEANUP_MS = 60000;
const CLASS_IDS = ['bjorn', 'halvar', 'astrid', 'sigrun'];
const DIFF_IDS = ['easy', 'normal', 'hard'];
const ALLOWED_ORIGINS = [
  /^https:\/\/[a-z0-9-]+\.github\.io$/,
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.freebuff\.site$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
];
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, authorization',
  'Access-Control-Max-Age': '86400'
};

// Per-database state keeps separate test databases isolated and avoids global
// flags leaking between Worker requests or local test runs.
const schemaReady = new WeakSet();
const lastCleanupAt = new WeakMap();
const rateCleanupAt = new WeakMap();

async function ensureSchema(env) {
  const db = env.PRESENCE_DB;
  if (schemaReady.has(db)) return;
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS presence (id TEXT PRIMARY KEY, last_seen INTEGER NOT NULL)'
  ).run();
  await db.prepare(
    'CREATE INDEX IF NOT EXISTS idx_presence_last_seen ON presence(last_seen)'
  ).run();
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, name TEXT NOT NULL, cls TEXT NOT NULL, cycle INTEGER NOT NULL, diff TEXT NOT NULL, score INTEGER NOT NULL, bosses INTEGER NOT NULL, party TEXT NOT NULL, at INTEGER NOT NULL)'
  ).run();
  await db.prepare(
    'CREATE INDEX IF NOT EXISTS idx_runs_board ON runs(score DESC, at DESC, id ASC)'
  ).run();
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS leaderboard_ips (ip TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)'
  ).run();
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS leaderboard_names (name TEXT PRIMARY KEY, last_at INTEGER NOT NULL)'
  ).run();
  schemaReady.add(db);
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({}, CORS, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    })
  });
}

function originAllowed(origin) {
  if (typeof origin !== 'string' || !origin) return false;
  for (const re of ALLOWED_ORIGINS) if (re.test(origin)) return true;
  return false;
}

function cleanupInterval(env) {
  const raw = Number(env.PRESENCE_CLEANUP_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : CLEANUP_MS;
}

async function cleanupStale(env, now) {
  const db = env.PRESENCE_DB;
  const every = cleanupInterval(env);
  const last = lastCleanupAt.get(db) || 0;
  if (last && now - last < every) return;
  lastCleanupAt.set(db, now);
  await db.prepare('DELETE FROM presence WHERE last_seen < ?').bind(now - TTL_MS).run();
}

async function liveCount(env, now) {
  await cleanupStale(env, now);
  const row = await env.PRESENCE_DB.prepare(
    'SELECT COUNT(*) AS n FROM presence WHERE last_seen >= ?'
  ).bind(now - TTL_MS).first();
  const n = Number(row && row.n);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function declaredTooLarge(request, maxBytes) {
  const raw = request.headers.get('content-length');
  if (raw == null) return false;
  const n = Number(raw);
  const cap = maxBytes == null ? MAX_BODY : maxBytes;
  return Number.isFinite(n) && n > cap;
}

function bodyChunkBytes(value) {
  if (typeof value === 'string') return new TextEncoder().encode(value).byteLength;
  return (value && value.byteLength) || 0;
}

async function cancelBodyReader(reader) {
  try { await reader.cancel(); } catch (err) { /* already closed */ }
}

async function readStreamBody(body, cap) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let raw = '';
  try {
    for (;;) {
      const part = await reader.read();
      if (!part || part.done) break;
      const value = part.value;
      if (value == null) continue;
      const size = bodyChunkBytes(value);
      if (bytes + size > cap) {
        await cancelBodyReader(reader);
        return { error: 'too_large', status: 413 };
      }
      bytes += size;
      raw += typeof value === 'string' ? value : decoder.decode(value, { stream: true });
    }
    return { raw: raw + decoder.decode() };
  } catch (err) {
    return { error: 'bad_body', status: 400 };
  } finally {
    try { reader.releaseLock(); } catch (err) { /* already released */ }
  }
}

async function readBodyLimited(request, maxBytes) {
  const cap = maxBytes == null ? MAX_BODY : maxBytes;
  const body = request && request.body;
  if (body && typeof body.getReader === 'function') return readStreamBody(body, cap);
  try {
    const raw = await request.text();
    return new TextEncoder().encode(raw).length > cap ? { error: 'too_large', status: 413 } : { raw };
  } catch (err) {
    return { error: 'bad_body', status: 400 };
  }
}

function parsePresenceBody(raw) {
  if (raw.length > MAX_BODY || new TextEncoder().encode(raw).length > MAX_BODY) {
    return { error: 'too_large', status: 413 };
  }
  let data = null;
  try { data = JSON.parse(raw); } catch (err) { return { error: 'bad_json', status: 400 }; }
  const id = data && typeof data === 'object' && typeof data.id === 'string' ? data.id : '';
  if (!ID_RE.test(id)) return { error: 'bad_id', status: 400 };
  return { data, id };
}

/* ---- shared leaderboard: runs from every player on every device ---- */

function cleanRunName(raw) {
  return String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 14) || 'VIKING';
}

function sanitizeParty(raw) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  for (const m of raw) {
    if (out.length >= 4) break;
    if (!m || typeof m !== 'object') continue;
    const name = cleanRunName(m.name);
    const cls = CLASS_IDS.indexOf(m.cls) !== -1 ? m.cls : 'bjorn';
    const rawDmg = Number(m.dmg);
    const dmg = Number.isFinite(rawDmg) ? Math.max(0, Math.min(1e9, Math.round(rawDmg))) : 0;
    out.push({ name, cls, dmg });
  }
  return out;
}

function isRunObject(raw) {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

function clampedInt(raw, min, max, fallback) {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function clampedScore(raw) {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.max(0, Math.min(1e9, n)) : 0;
}

function runAtTime(raw, clock) {
  const at = Number(raw);
  return Number.isFinite(at) && at > 0 ? Math.min(clock + 300000, Math.round(at)) : Math.floor(clock);
}

function sanitizeRun(raw, now) {
  if (!isRunObject(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (!RUN_ID_RE.test(id)) return null;
  const clock = Number.isFinite(now) ? now : Date.now();
  return {
    id, name: cleanRunName(raw.name),
    cls: CLASS_IDS.indexOf(raw.cls) !== -1 ? raw.cls : 'bjorn',
    cycle: clampedInt(raw.cycle, 1, 999, 1),
    diff: DIFF_IDS.indexOf(raw.diff) !== -1 ? raw.diff : 'normal',
    score: clampedScore(raw.score),
    bosses: clampedInt(raw.bosses, 0, 10, 0),
    party: sanitizeParty(raw.party),
    at: runAtTime(raw.at, clock)
  };
}

function parseRunBody(raw, now) {
  if (typeof raw !== 'string') return { error: 'bad_body', status: 400 };
  if (raw.length > RUN_BODY_MAX || new TextEncoder().encode(raw).length > RUN_BODY_MAX) {
    return { error: 'too_large', status: 413 };
  }
  let data = null;
  try { data = JSON.parse(raw); } catch (err) { return { error: 'bad_json', status: 400 }; }
  const run = sanitizeRun(data, now);
  if (!run) return { error: 'bad_run', status: 400 };
  return { run };
}

function rowToRun(row) {
  if (!row || typeof row !== 'object') return null;
  let party = [];
  try { party = JSON.parse(row.party); } catch (err) { party = []; }
  return sanitizeRun({
    id: row.id, name: row.name, cls: row.cls, cycle: row.cycle, diff: row.diff,
    score: row.score, bosses: row.bosses, party, at: row.at
  }, Date.now());
}

async function listRuns(env) {
  const res = await env.PRESENCE_DB.prepare(
    'SELECT id, name, cls, cycle, diff, score, bosses, party, at FROM runs ORDER BY score DESC, at DESC, id ASC LIMIT ?'
  ).bind(LEADERBOARD_MAX).all();
  const rows = res && Array.isArray(res.results) ? res.results : [];
  return rows.map(rowToRun).filter(Boolean);
}

/** Total stored runs for the POST reply, without reading or sanitising rows. */
async function countRuns(env) {
  const row = await env.PRESENCE_DB.prepare('SELECT COUNT(*) AS n FROM runs').first();
  const n = Number(row && row.n);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

/* ---- cheap leaderboard spam protection ---- */

/** Client IP used for the fixed-window quota; Cloudflare sets this header. */
function clientIp(request) {
  const raw = request.headers.get('cf-connecting-ip') || '';
  return raw.slice(0, 64) || 'unknown';
}

function nameCooldownKey(name) {
  return cleanRunName(name).toLowerCase();
}

/**
 * Consume one IP slot atomically. Every state change is a single guarded D1
 * statement, so parallel posts from one IP cannot all read the same count and
 * bypass the limit. The first statement increments a live window; the second
 * resets only an expired, out-of-range or malformed row (never a live row at
 * the limit). `meta.changes` tells us whether this request won the slot.
 */
async function consumeIpQuota(env, ip, now) {
  const db = env.PRESENCE_DB;
  const floor = now - IP_WINDOW_MS;
  const inc = await db.prepare(
    'INSERT INTO leaderboard_ips (ip, window_start, count) VALUES (?, ?, 1) ' +
    'ON CONFLICT(ip) DO UPDATE SET count = leaderboard_ips.count + 1 ' +
    'WHERE typeof(leaderboard_ips.window_start) = \'integer\' AND typeof(leaderboard_ips.count) = \'integer\' ' +
    'AND leaderboard_ips.window_start >= ? AND leaderboard_ips.window_start <= ? ' +
    'AND leaderboard_ips.count >= 0 AND leaderboard_ips.count < ?'
  ).bind(ip, now, floor, now, IP_LIMIT).run();
  if (inc && inc.meta && inc.meta.changes > 0) return true;
  const reset = await db.prepare(
    'INSERT INTO leaderboard_ips (ip, window_start, count) VALUES (?, ?, 1) ' +
    'ON CONFLICT(ip) DO UPDATE SET window_start = excluded.window_start, count = 1 ' +
    'WHERE typeof(leaderboard_ips.window_start) != \'integer\' OR typeof(leaderboard_ips.count) != \'integer\' ' +
    'OR leaderboard_ips.window_start < ? OR leaderboard_ips.window_start > ? OR leaderboard_ips.count < 0'
  ).bind(ip, now, floor, now).run();
  return !!(reset && reset.meta && reset.meta.changes > 0);
}

async function existingRunFor(env, id) {
  return env.PRESENCE_DB.prepare('SELECT id, name FROM runs WHERE id = ?').bind(id).first();
}

function sameRunUpdate(existing, run) {
  return !!(existing && existing.id === run.id && existing.name === run.name);
}

async function isNameCoolingDown(env, key, now, exempt) {
  if (exempt) return false;
  const row = await env.PRESENCE_DB.prepare('SELECT last_at FROM leaderboard_names WHERE name = ?').bind(key).first();
  if (!row) return false;
  const last = Number(row.last_at);
  return Number.isFinite(last) && now - last < NAME_COOLDOWN_MS;
}

async function markNameSubmitted(env, key, now) {
  await env.PRESENCE_DB.prepare(
    'INSERT INTO leaderboard_names (name, last_at) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET last_at = excluded.last_at'
  ).bind(key, now).run();
}

/** Delete stale limit rows, throttled per database. */
async function cleanupRateTables(env, now) {
  const db = env.PRESENCE_DB;
  const last = rateCleanupAt.get(db) || 0;
  if (last && now - last < RATE_CLEANUP_MS) return;
  rateCleanupAt.set(db, now);
  await db.prepare('DELETE FROM leaderboard_ips WHERE window_start < ?').bind(now - IP_WINDOW_MS * 2).run();
  await db.prepare('DELETE FROM leaderboard_names WHERE last_at < ?').bind(now - NAME_COOLDOWN_MS * 2).run();
}

/** Consume one IP slot and check the name cooldown; null means allowed. */
async function leaderboardLimitError(request, env, run, now) {
  if (!(await consumeIpQuota(env, clientIp(request), now))) return { error: 'rate_limited', status: 429 };
  const existing = await existingRunFor(env, run.id);
  const key = nameCooldownKey(run.name);
  if (await isNameCoolingDown(env, key, now, sameRunUpdate(existing, run))) {
    return { error: 'name_cooldown', status: 429 };
  }
  return null;
}

async function upsertRun(env, run) {
  await env.PRESENCE_DB.prepare(
    'INSERT INTO runs (id, name, cls, cycle, diff, score, bosses, party, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(id) DO UPDATE SET name = excluded.name, cls = excluded.cls, cycle = excluded.cycle, diff = excluded.diff, ' +
    'score = excluded.score, bosses = excluded.bosses, party = excluded.party, at = excluded.at'
  ).bind(run.id, run.name, run.cls, run.cycle, run.diff, run.score, run.bosses, JSON.stringify(run.party), run.at).run();
}

async function handleLeaderboard(request, env) {
  if (request.method === 'GET') {
    return json({ runs: await listRuns(env), limit: LEADERBOARD_MAX });
  }
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!originAllowed(request.headers.get('origin') || '')) {
    return json({ error: 'origin_not_allowed' }, 403);
  }
  if (declaredTooLarge(request, RUN_BODY_MAX)) return json({ error: 'too_large' }, 413);
  const read = await readBodyLimited(request, RUN_BODY_MAX);
  if (read.error) return json({ error: read.error }, read.status);
  const now = Date.now();
  const parsed = parseRunBody(read.raw, now);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const run = parsed.run;
  const limited = await leaderboardLimitError(request, env, run, now);
  if (limited) return json({ error: limited.error }, limited.status);
  await upsertRun(env, run);
  await markNameSubmitted(env, nameCooldownKey(run.name), now);
  await cleanupRateTables(env, now);
  return json({ ok: true, run, count: await countRuns(env) });
}

/* ---- guarded admin cleanup for known test/audit runs ---- */

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function cleanupAuthorized(request, env) {
  const token = env && typeof env.LEADERBOARD_ADMIN_TOKEN === 'string' ? env.LEADERBOARD_ADMIN_TOKEN : '';
  if (!token) return false;
  const header = request.headers.get('authorization') || '';
  if (!/^Bearer\s+/i.test(header)) return false;
  return constantTimeEqual(header.replace(/^Bearer\s+/i, ''), token);
}

function cleanupBodyShapeOk(data) {
  if (!data || typeof data !== 'object') return false;
  if (Array.isArray(data) || !Array.isArray(data.ids)) return false;
  return data.ids.length > 0 && data.ids.length <= CLEANUP_IDS_MAX;
}

function cleanupIdsList(data) {
  if (!cleanupBodyShapeOk(data)) return null;
  const ids = [];
  for (const id of data.ids) {
    if (typeof id !== 'string' || !RUN_ID_RE.test(id)) return null;
    if (ids.indexOf(id) === -1) ids.push(id);
  }
  return ids;
}

function parseCleanupBody(raw) {
  if (typeof raw !== 'string') return { error: 'bad_body', status: 400 };
  if (raw.length > CLEANUP_BODY_MAX || new TextEncoder().encode(raw).length > CLEANUP_BODY_MAX) {
    return { error: 'too_large', status: 413 };
  }
  let data = null;
  try { data = JSON.parse(raw); } catch (err) { return { error: 'bad_json', status: 400 }; }
  const ids = cleanupIdsList(data);
  if (!ids) return { error: 'bad_ids', status: 400 };
  return { ids };
}

async function deleteRunsByIds(env, ids) {
  let deleted = 0;
  for (let i = 0; i < ids.length; i += CLEANUP_CHUNK) {
    const chunk = ids.slice(i, i + CLEANUP_CHUNK);
    const marks = chunk.map(() => '?').join(', ');
    const res = await env.PRESENCE_DB.prepare('DELETE FROM runs WHERE id IN (' + marks + ')').bind(...chunk).run();
    const n = Number(res && res.meta && res.meta.changes);
    if (Number.isFinite(n) && n > 0) deleted += n;
  }
  return deleted;
}

async function handleLeaderboardCleanup(request, env) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const token = env && typeof env.LEADERBOARD_ADMIN_TOKEN === 'string' ? env.LEADERBOARD_ADMIN_TOKEN : '';
  if (!token) return json({ error: 'cleanup_disabled' }, 503);
  if (!cleanupAuthorized(request, env)) return json({ error: 'forbidden' }, 403);
  if (declaredTooLarge(request, CLEANUP_BODY_MAX)) return json({ error: 'too_large' }, 413);
  const read = await readBodyLimited(request, CLEANUP_BODY_MAX);
  if (read.error) return json({ error: read.error }, read.status);
  const parsed = parseCleanupBody(read.raw);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const deleted = await deleteRunsByIds(env, parsed.ids);
  return json({ ok: true, deleted, count: await countRuns(env) });
}

async function handlePresence(request, env) {
  const now = Date.now();
  if (request.method === 'GET') {
    return json({ count: await liveCount(env, now), ttlMs: TTL_MS });
  }
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!originAllowed(request.headers.get('origin') || '')) {
    return json({ error: 'origin_not_allowed' }, 403);
  }
  if (declaredTooLarge(request)) return json({ error: 'too_large' }, 413);

  const read = await readBodyLimited(request, MAX_BODY);
  if (read.error) return json({ error: read.error }, read.status);
  const parsed = parsePresenceBody(read.raw);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const { data, id } = parsed;

  if (data.leave === true) {
    await env.PRESENCE_DB.prepare('DELETE FROM presence WHERE id = ?').bind(id).run();
  } else {
    await env.PRESENCE_DB.prepare(
      'INSERT INTO presence (id, last_seen) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen'
    ).bind(id, now).run();
  }
  return json({ count: await liveCount(env, now), ttlMs: TTL_MS });
}

export const __test = {
  originAllowed, cleanupInterval, readBodyLimited, parsePresenceBody, parseRunBody, sanitizeRun, rowToRun,
  declaredTooLarge, countRuns, clientIp, leaderboardLimitError, cleanupRateTables,
  constantTimeEqual, cleanupAuthorized, cleanupIdsList, parseCleanupBody, deleteRunsByIds, handleLeaderboardCleanup,
  LEADERBOARD_MAX, RUN_BODY_MAX, CLEANUP_BODY_MAX, CLEANUP_IDS_MAX, CLEANUP_CHUNK,
  IP_LIMIT, IP_WINDOW_MS, NAME_COOLDOWN_MS, RATE_CLEANUP_MS
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    try {
      await ensureSchema(env);
      if (url.pathname === '/presence') return await handlePresence(request, env);
      if (url.pathname === '/leaderboard/cleanup') return await handleLeaderboardCleanup(request, env);
      if (url.pathname === '/leaderboard') return await handleLeaderboard(request, env);
      if (url.pathname === '/' || url.pathname === '/health') {
        if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
        return json({ ok: true, service: 'ironblood-presence', ttlMs: TTL_MS });
      }
      return json({ error: 'not_found' }, 404);
    } catch (err) {
      return json({ error: 'unavailable' }, 503);
    }
  }
};
