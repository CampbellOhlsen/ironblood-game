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

let schemaReady = false;
let lastCleanupAt = 0;

async function ensureSchema(env) {
  if (schemaReady) return;
  await env.PRESENCE_DB.prepare(
    'CREATE TABLE IF NOT EXISTS presence (id TEXT PRIMARY KEY, last_seen INTEGER NOT NULL)'
  ).run();
  await env.PRESENCE_DB.prepare(
    'CREATE INDEX IF NOT EXISTS idx_presence_last_seen ON presence(last_seen)'
  ).run();
  schemaReady = true;
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({}, CORS, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    })
  });
}

function originAllowed(origin) {
  if (typeof origin !== 'string' || !origin) return false;
  for (const re of ALLOWED_ORIGINS) if (re.test(origin)) return true;
  return false;
}

async function cleanupStale(env, now) {
  const every = Number(env.PRESENCE_CLEANUP_MS) > 0 ? Number(env.PRESENCE_CLEANUP_MS) : CLEANUP_MS;
  if (lastCleanupAt && now - lastCleanupAt < every) return;
  lastCleanupAt = now;
  await env.PRESENCE_DB.prepare('DELETE FROM presence WHERE last_seen < ?').bind(now - TTL_MS).run();
}

async function liveCount(env, now) {
  await cleanupStale(env, now);
  const row = await env.PRESENCE_DB.prepare(
    'SELECT COUNT(*) AS n FROM presence WHERE last_seen >= ?'
  ).bind(now - TTL_MS).first();
  const n = Number(row && row.n);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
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

  let raw = '';
  try { raw = await request.text(); } catch (err) { return json({ error: 'bad_body' }, 400); }
  if (raw.length > 256) return json({ error: 'too_large' }, 413);
  let data = null;
  try { data = JSON.parse(raw); } catch (err) { return json({ error: 'bad_json' }, 400); }
  const id = data && typeof data.id === 'string' ? data.id : '';
  if (!ID_RE.test(id)) return json({ error: 'bad_id' }, 400);

  if (data.leave === true) {
    await env.PRESENCE_DB.prepare('DELETE FROM presence WHERE id = ?').bind(id).run();
  } else {
    await env.PRESENCE_DB.prepare(
      'INSERT INTO presence (id, last_seen) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen'
    ).bind(id, now).run();
  }
  return json({ count: await liveCount(env, now), ttlMs: TTL_MS });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    try {
      await ensureSchema(env);
      if (url.pathname === '/presence') return await handlePresence(request, env);
      if (url.pathname === '/' || url.pathname === '/health') {
        return json({ ok: true, service: 'ironblood-presence', ttlMs: TTL_MS });
      }
      return json({ error: 'not_found' }, 404);
    } catch (err) {
      return json({ error: 'unavailable' }, 503);
    }
  }
};
