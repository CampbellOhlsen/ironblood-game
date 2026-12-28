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
const LEADERBOARD_MAX = 500;
const RUN_BODY_MAX = 4096;
const RUN_ID_RE = /^[A-Za-z0-9-]{4,48}$/;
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
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, name TEXT NOT NULL, cls TEXT NOT NULL, cycle INTEGER NOT NULL, diff TEXT NOT NULL, score INTEGER NOT NULL, bosses INTEGER NOT NULL, party TEXT NOT NULL, at INTEGER NOT NULL)'
  ).run();
  await db.prepare(
    'CREATE INDEX IF NOT EXISTS idx_runs_board ON runs(score DESC, at DESC, id ASC)'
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

function sanitizeRun(raw, now) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (!RUN_ID_RE.test(id)) return null;
  const clock = Number.isFinite(now) ? now : Date.now();
  const cycleRaw = Math.floor(Number(raw.cycle));
  const cycle = Number.isFinite(cycleRaw) ? Math.max(1, Math.min(999, cycleRaw)) : 1;
  const diff = DIFF_IDS.indexOf(raw.diff) !== -1 ? raw.diff : 'normal';
  const cls = CLASS_IDS.indexOf(raw.cls) !== -1 ? raw.cls : 'bjorn';
  const scoreRaw = Number(raw.score);
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.min(1e9, Math.round(scoreRaw))) : 0;
  const bossRaw = Math.floor(Number(raw.bosses));
  const bosses = Number.isFinite(bossRaw) ? Math.max(0, Math.min(10, bossRaw)) : 0;
  const atRaw = Number(raw.at);
  const at = Number.isFinite(atRaw) && atRaw > 0 ? Math.min(clock + 300000, Math.round(atRaw)) : Math.floor(clock);
  return {
    id, name: cleanRunName(raw.name), cls, cycle, diff, score, bosses,
    party: sanitizeParty(raw.party), at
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
  const parsed = parseRunBody(read.raw, Date.now());
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const run = parsed.run;
  await env.PRESENCE_DB.prepare(
    'INSERT INTO runs (id, name, cls, cycle, diff, score, bosses, party, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(id) DO UPDATE SET name = excluded.name, cls = excluded.cls, cycle = excluded.cycle, diff = excluded.diff, ' +
    'score = excluded.score, bosses = excluded.bosses, party = excluded.party, at = excluded.at'
  ).bind(run.id, run.name, run.cls, run.cycle, run.diff, run.score, run.bosses, JSON.stringify(run.party), run.at).run();
  return json({ ok: true, run, count: await countRuns(env) });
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

export const __test = { originAllowed, cleanupInterval, readBodyLimited, parsePresenceBody, parseRunBody, sanitizeRun, rowToRun, declaredTooLarge, countRuns, LEADERBOARD_MAX, RUN_BODY_MAX };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    try {
      await ensureSchema(env);
      if (url.pathname === '/presence') return await handlePresence(request, env);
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
