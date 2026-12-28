/**
 * IRONBLOOD online player count.
 *
 * A tiny Cloudflare Worker with one D1 table. Every open game page sends a
 * heartbeat with a random session id. The service stores the last time it saw
 * each session, drops sessions older than TTL_MS, and returns the number of
 * live sessions. No number is invented: the count comes only from rows that
 * were refreshed by real connections from an allowed game origin.
 */

const TTL_MS = 20000;
const CLEANUP_MS = 30000;
const MAX_BODY = 256;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const ALLOWED_ORIGINS = [
  /^https:\/\/[a-z0-9-]+\.github\.io$/,
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.freebuff\.site$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
];
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Max-Age': '86400'
};

// Per-database state keeps separate test databases isolated and avoids global
// flags leaking between Worker requests or local test runs.
const schemaReady = new WeakSet();
const lastCleanupAt = new WeakMap();

async function ensureSchema(env) {
  const db = env.PRESENCE_DB;
  if (schemaReady.has(db)) return;
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS presence (id TEXT PRIMARY KEY, last_seen INTEGER NOT NULL)'
  ).run();
  await db.prepare(
    'CREATE INDEX IF NOT EXISTS idx_presence_last_seen ON presence(last_seen)'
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

function declaredTooLarge(request) {
  const raw = request.headers.get('content-length');
  if (raw == null) return false;
  const n = Number(raw);
  return Number.isFinite(n) && n > MAX_BODY;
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

  let raw = '';
  try { raw = await request.text(); } catch (err) { return json({ error: 'bad_body' }, 400); }
  const parsed = parsePresenceBody(raw);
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

export const __test = { originAllowed, cleanupInterval, parsePresenceBody, declaredTooLarge };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    try {
      await ensureSchema(env);
      if (url.pathname === '/presence') return await handlePresence(request, env);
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
