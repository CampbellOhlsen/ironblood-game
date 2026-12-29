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
const DISCORD_AUTHORIZE_URL = 'https://discord.com/api/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DISCORD_ME_URL = 'https://discord.com/api/users/@me';
const DISCORD_SCOPE = 'identify';
const DISCORD_STATE_TTL_MS = 600000;
const DISCORD_CODE_TTL_MS = 120000;
const DISCORD_SESSION_TTL_MS = 2592000000;
const DISCORD_SESSION_MAX = 1200;
const DISCORD_BODY_MAX = 512;
const DISCORD_STATE_RE = /^[A-Za-z0-9_-]{32,128}$/;
const DISCORD_CODE_RE = /^[A-Za-z0-9_-]{32,128}$/;
const DISCORD_NONCE_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DISCORD_ID_RE = /^\d{1,25}$/;
const DISCORD_USER_AGENT = 'IRONBLOOD (https://campbellohlsen.github.io/ironblood-game/, 1.0)';
const DISCORD_MSG_TYPE = 'ironblood-discord-auth';
const CONTROL_ANGLE_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff<>]/g;
const DISCORD_STATE_ERROR = 'Sign-in link is invalid or expired. Close this window and try again.';
const PURGE_UNSIGNED_RUNS_SQL = "DELETE FROM runs WHERE discord_id IS NULL OR TRIM(discord_id) = ''";
const LIST_SIGNED_RUNS_SQL = "SELECT id, name, cls, cycle, diff, score, bosses, party, at, discord_id FROM runs WHERE discord_id IS NOT NULL AND TRIM(discord_id) <> '' ORDER BY score DESC, at DESC, id ASC LIMIT ?";
const COUNT_SIGNED_RUNS_SQL = "SELECT COUNT(*) AS n FROM runs WHERE discord_id IS NOT NULL AND TRIM(discord_id) <> ''";
const ALLOWED_ORIGINS = [
  /^https:\/\/[a-z0-9-]+\.github\.io$/,
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.freebuff\.site$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
];
// Sign-in is narrower than the read/presence API: only the production game
// origin and explicit local dev origins may start or finish a Discord login.
const OAUTH_ORIGINS = [
  /^https:\/\/campbellohlsen\.github\.io$/,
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
    'CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, name TEXT NOT NULL, cls TEXT NOT NULL, cycle INTEGER NOT NULL, diff TEXT NOT NULL, score INTEGER NOT NULL, bosses INTEGER NOT NULL, party TEXT NOT NULL, at INTEGER NOT NULL, discord_id TEXT NOT NULL DEFAULT \'\')'
  ).run();
  try {
    await db.prepare("ALTER TABLE runs ADD COLUMN discord_id TEXT NOT NULL DEFAULT ''").run();
  } catch (err) { /* older tables gain the column once; new tables already have it */ }
  // Unsigned rows are retired from the database as soon as the schema is ready.
  await purgeUnsignedRuns(env);
  await db.prepare(
    'CREATE INDEX IF NOT EXISTS idx_runs_board ON runs(score DESC, at DESC, id ASC)'
  ).run();
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS leaderboard_ips (ip TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)'
  ).run();
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS leaderboard_names (name TEXT PRIMARY KEY, last_at INTEGER NOT NULL)'
  ).run();
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS discord_oauth_states (state TEXT PRIMARY KEY, verifier TEXT NOT NULL, origin TEXT NOT NULL, nonce TEXT NOT NULL, expires_at INTEGER NOT NULL)'
  ).run();
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS discord_login_codes (code TEXT PRIMARY KEY, discord_id TEXT NOT NULL, username TEXT NOT NULL, expires_at INTEGER NOT NULL, origin TEXT NOT NULL DEFAULT \'\')'
  ).run();
  try {
    await db.prepare("ALTER TABLE discord_login_codes ADD COLUMN origin TEXT NOT NULL DEFAULT ''").run();
  } catch (err) { /* older tables gain the issuing origin once */ }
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
function oauthOriginAllowed(origin) {
  if (typeof origin !== 'string' || !origin) return false;
  for (const re of OAUTH_ORIGINS) if (re.test(origin)) return true;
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
    .replace(CONTROL_ANGLE_RE, '')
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

/** True only for a stored row that carries a non-empty Discord id. */
function rowHasDiscordLink(row) {
  return !!(row && typeof row === 'object' && typeof row.discord_id === 'string' && row.discord_id.trim() !== '');
}

/** Remove stored runs with no Discord id; rows with a real Discord id stay. */
async function purgeUnsignedRuns(env) {
  const res = await env.PRESENCE_DB.prepare(PURGE_UNSIGNED_RUNS_SQL).run();
  const n = Number(res && res.meta && res.meta.changes);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

async function listRuns(env) {
  const res = await env.PRESENCE_DB.prepare(LIST_SIGNED_RUNS_SQL).bind(LEADERBOARD_MAX).all();
  const rows = res && Array.isArray(res.results) ? res.results : [];
  return rows.filter(rowHasDiscordLink).map(rowToRun).filter(Boolean);
}

/** Total linked runs for the POST reply, without reading or sanitising rows. */
async function countRuns(env) {
  const row = await env.PRESENCE_DB.prepare(COUNT_SIGNED_RUNS_SQL).first();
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
  return env.PRESENCE_DB.prepare('SELECT id, name, discord_id FROM runs WHERE id = ?').bind(id).first();
}

function runOwnedByOther(existing, discordId) {
  if (!existing) return false;
  const owner = typeof existing.discord_id === 'string' ? existing.discord_id.trim() : '';
  return owner !== (discordId || '');
}

function sameRunUpdate(existing, run, discordId) {
  return !!(existing && existing.id === run.id && existing.name === run.name && existing.discord_id === discordId);
}

// One guarded UPSERT reserves the name atomically: parallel posts from
// different IPs cannot both read a free name and slip past the cooldown.
async function consumeNameSlot(env, key, now, exempt) {
  if (exempt) return true;
  const res = await env.PRESENCE_DB.prepare(
    'INSERT INTO leaderboard_names (name, last_at) VALUES (?, ?) ' +
    'ON CONFLICT(name) DO UPDATE SET last_at = excluded.last_at ' +
    'WHERE typeof(leaderboard_names.last_at) != \'integer\' OR leaderboard_names.last_at <= ?'
  ).bind(key, now, now - NAME_COOLDOWN_MS).run();
  return !!(res && res.meta && res.meta.changes > 0);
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

/** Consume one IP slot and reserve the name; null means allowed. */
async function leaderboardLimitError(request, env, run, now, existing, discordId) {
  if (!(await consumeIpQuota(env, clientIp(request), now))) return { error: 'rate_limited', status: 429 };
  const row = existing === undefined ? await existingRunFor(env, run.id) : existing;
  const key = nameCooldownKey(run.name);
  if (!(await consumeNameSlot(env, key, now, sameRunUpdate(row, run, discordId)))) {
    return { error: 'name_cooldown', status: 429 };
  }
  return null;
}

async function upsertRun(env, run, discordId) {
  const res = await env.PRESENCE_DB.prepare(
    'INSERT INTO runs (id, name, cls, cycle, diff, score, bosses, party, at, discord_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(id) DO UPDATE SET name = excluded.name, cls = excluded.cls, cycle = excluded.cycle, diff = excluded.diff, ' +
    'score = excluded.score, bosses = excluded.bosses, party = excluded.party, at = excluded.at, discord_id = excluded.discord_id ' +
    'WHERE runs.discord_id = excluded.discord_id'
  ).bind(run.id, run.name, run.cls, run.cycle, run.diff, run.score, run.bosses, JSON.stringify(run.party), run.at, discordId || '').run();
  return !!(res && res.meta && res.meta.changes > 0);
}

function bearerToken(request) {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : '';
}

async function handleLeaderboardPost(request, env, now, author) {
  if (declaredTooLarge(request, RUN_BODY_MAX)) return json({ error: 'too_large' }, 413);
  const read = await readBodyLimited(request, RUN_BODY_MAX);
  if (read.error) return json({ error: read.error }, read.status);
  const parsed = parseRunBody(read.raw, now);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const run = parsed.run;
  const existing = await existingRunFor(env, run.id);
  if (runOwnedByOther(existing, author.id)) return json({ error: 'run_owned' }, 403);
  const limited = await leaderboardLimitError(request, env, run, now, existing, author.id);
  if (limited) return json({ error: limited.error }, limited.status);
  const saved = await upsertRun(env, run, author.id);
  if (!saved) return json({ error: 'run_owned' }, 403);
  await markNameSubmitted(env, nameCooldownKey(run.name), now);
  await cleanupRateTables(env, now);
  return json({ ok: true, run, count: await countRuns(env) });
}

async function handleLeaderboard(request, env) {
  if (request.method === 'GET') {
    return json({ runs: await listRuns(env), limit: LEADERBOARD_MAX });
  }
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!originAllowed(request.headers.get('origin') || '')) {
    return json({ error: 'origin_not_allowed' }, 403);
  }
  const now = Date.now();
  const author = await verifyDiscordSession(env, bearerToken(request), now);
  if (!author) {
    return json({ error: 'discord_sign_in_required', message: 'Sign in with Discord to post a score.' }, 401);
  }
  return await handleLeaderboardPost(request, env, now, author);
}

/* ---- Discord sign-in: OAuth2 authorization code flow with state + PKCE ---- */

function discordClientId(env) {
  const raw = env && typeof env.DISCORD_CLIENT_ID === 'string' ? env.DISCORD_CLIENT_ID.trim() : '';
  return DISCORD_ID_RE.test(raw) ? raw : '';
}

function discordClientSecret(env) {
  return env && typeof env.DISCORD_OAUTH2 === 'string' ? env.DISCORD_OAUTH2 : '';
}

function discordConfigured(env) {
  return !!discordClientId(env) && !!discordClientSecret(env);
}

function discordRedirectUri(request) {
  return new URL('/auth/discord/callback', request.url).toString();
}

function base64UrlBytes(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function randomToken(byteLength) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlBytes(bytes);
}

async function pkceChallenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64UrlBytes(new Uint8Array(digest));
}

function redirectResponse(location) {
  return new Response(null, {
    status: 302,
    headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }
  });
}

function htmlNonce() {
  return randomToken(18);
}

function htmlResponse(body, status, nonce) {
  const scriptNonce = nonce || htmlNonce();
  return new Response(body, {
    status: status || 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; script-src 'nonce-" + scriptNonce + "'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    }
  });
}

function escapeHtmlText(raw) {
  return String(raw).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

const POPUP_SCRIPT = "try{var r=document.getElementById('ib-auth-result');if(r){var d=JSON.parse(r.getAttribute('data-payload')||'{}');var t=r.getAttribute('data-origin')||'';if(window.opener&&t)window.opener.postMessage(d,t);}}catch(e){}window.close();";
const ERROR_SCRIPT = 'setTimeout(function(){try{window.close();}catch(e){}},2500);';

/** Strict allowlist for the auth popup payload: known fields and regex-safe values only. */
function cleanPopupNonce(raw) {
  return typeof raw === 'string' && DISCORD_NONCE_RE.test(raw) ? raw : '';
}
function cleanPopupCode(raw) {
  return typeof raw === 'string' && DISCORD_CODE_RE.test(raw) ? raw : '';
}
function cleanPopupPayload(payload) {
  const src = payload && typeof payload === 'object' ? payload : {};
  const out = { type: DISCORD_MSG_TYPE, ok: src.ok === true };
  const nonce = cleanPopupNonce(src.nonce);
  if (nonce) out.nonce = nonce;
  if (!out.ok) { out.error = src.error === 'cancelled' ? 'cancelled' : 'failed'; return out; }
  const code = cleanPopupCode(src.code);
  if (code) { out.code = code; return out; }
  out.ok = false; out.error = 'failed';
  return out;
}

/** Escape text for a single-quoted HTML attribute (JSON keeps raw double quotes). */
function escapeAttrSingle(raw) {
  return String(raw).replace(/[&<>']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;' }[ch]));
}
/** Escape text for a double-quoted HTML attribute. */
function escapeAttrDouble(raw) {
  return String(raw).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

/**
 * Popup page that hands the one-time login code to the opener game window.
 * The inline script is constant: the sanitized payload and validated origin
 * travel in HTML-escaped data attributes, never as script source text.
 */
function popupResultPage(origin, payload) {
  if (!oauthOriginAllowed(origin)) return authErrorPage(400, DISCORD_STATE_ERROR);
  const safe = cleanPopupPayload(payload);
  const nonce = htmlNonce();
  const dataPayload = escapeAttrSingle(JSON.stringify(safe));
  const dataOrigin = escapeAttrDouble(origin);
  return htmlResponse(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>IRONBLOOD sign-in</title><style>body{margin:0;padding:24px;background:#0b0c0c;color:#eadcc0;font:700 16px/1.5 Arial,sans-serif;text-align:center}' +
    '</style></head><body><p>' + (safe.ok ? 'Signed in with Discord. You can close this window.' : 'Discord sign-in did not finish. You can close this window.') + '</p>' +
    "<div id='ib-auth-result' data-payload='" + dataPayload + "' data-origin=\"" + dataOrigin + "\" hidden></div>" +
    '<script nonce="' + nonce + '">' + POPUP_SCRIPT + '</script></body></html>',
    200, nonce
  );
}

function authErrorPage(status, message) {
  const nonce = htmlNonce();
  return htmlResponse(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>IRONBLOOD sign-in</title><style>body{margin:0;padding:24px;background:#0b0c0c;color:#eadcc0;font:700 16px/1.5 Arial,sans-serif;text-align:center}' +
    '</style></head><body><p>' + escapeHtmlText(message) + '</p><script nonce="' + nonce + '">' + ERROR_SCRIPT + '</script></body></html>',
    status, nonce
  );
}

function cleanDiscordUsername(raw) {
  return String(raw == null ? '' : raw)
    .replace(CONTROL_ANGLE_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

async function purgeExpiredOAuth(env, now) {
  const db = env.PRESENCE_DB;
  await db.prepare('DELETE FROM discord_oauth_states WHERE expires_at < ?').bind(now).run();
  await db.prepare('DELETE FROM discord_login_codes WHERE expires_at < ?').bind(now).run();
}

async function handleDiscordStart(request, env) {
  if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
  if (!discordConfigured(env)) return json({ error: 'discord_disabled' }, 503);
  const url = new URL(request.url);
  const origin = url.searchParams.get('origin') || '';
  const nonce = url.searchParams.get('nonce') || '';
  if (!oauthOriginAllowed(origin) || !DISCORD_NONCE_RE.test(nonce)) return json({ error: 'bad_request' }, 400);
  const now = Date.now();
  await purgeExpiredOAuth(env, now);
  const state = randomToken(32);
  const verifier = randomToken(48);
  const challenge = await pkceChallenge(verifier);
  await env.PRESENCE_DB.prepare(
    'INSERT INTO discord_oauth_states (state, verifier, origin, nonce, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(state, verifier, origin, nonce, now + DISCORD_STATE_TTL_MS).run();
  const params = new URLSearchParams({
    client_id: discordClientId(env),
    redirect_uri: discordRedirectUri(request),
    response_type: 'code',
    scope: DISCORD_SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  });
  return redirectResponse(DISCORD_AUTHORIZE_URL + '?' + params.toString());
}

async function discordTokenExchange(env, request, code, verifier) {
  const body = new URLSearchParams({
    client_id: discordClientId(env),
    client_secret: discordClientSecret(env),
    grant_type: 'authorization_code',
    code,
    redirect_uri: discordRedirectUri(request),
    code_verifier: verifier
  }).toString();
  const res = await fetch(DISCORD_TOKEN_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'accept': 'application/json',
      'user-agent': DISCORD_USER_AGENT
    },
    body
  });
  if (!res || !res.ok) return null;
  const data = await res.json().catch(() => null);
  return data && typeof data.access_token === 'string' && data.access_token ? data.access_token : null;
}

async function discordProfile(accessToken) {
  const res = await fetch(DISCORD_ME_URL, {
    headers: {
      'authorization': 'Bearer ' + accessToken,
      'accept': 'application/json',
      'user-agent': DISCORD_USER_AGENT
    }
  });
  if (!res || !res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== 'object') return null;
  const id = typeof data.id === 'string' ? data.id : '';
  const username = cleanDiscordUsername(data.username);
  if (!DISCORD_ID_RE.test(id) || !username) return null;
  return { id, username };
}

async function consumeDiscordState(env, state, now) {
  const db = env.PRESENCE_DB;
  const row = await db.prepare(
    'SELECT state, verifier, origin, nonce, expires_at FROM discord_oauth_states WHERE state = ?'
  ).bind(state).first();
  if (!row) return null;
  const deleted = await db.prepare(
    'DELETE FROM discord_oauth_states WHERE state = ? AND expires_at >= ?'
  ).bind(state, now).run();
  if (!(deleted && deleted.meta && deleted.meta.changes > 0)) return null;
  return row;
}

function discordReturnTarget(row) {
  if (!row || typeof row !== 'object') return null;
  const origin = oauthOriginAllowed(row.origin) ? row.origin : '';
  const nonce = DISCORD_NONCE_RE.test(row.nonce) ? row.nonce : '';
  if (!origin || !nonce) return null;
  return { origin, nonce };
}

function discordErrorCode(oauthError) {
  return oauthError === 'access_denied' ? 'cancelled' : 'failed';
}

function discordPopupError(origin, nonce, error) {
  return popupResultPage(origin, { type: DISCORD_MSG_TYPE, ok: false, error, nonce });
}

async function fetchDiscordUser(env, request, code, verifier) {
  try {
    const accessToken = await discordTokenExchange(env, request, code, verifier);
    if (!accessToken) return null;
    return await discordProfile(accessToken);
  } catch (err) { return null; }
}

async function finishDiscordCallback(request, env, url, target, verifier) {
  const code = url.searchParams.get('code') || '';
  if (!/^[A-Za-z0-9._-]{1,512}$/.test(code)) return discordPopupError(target.origin, target.nonce, 'failed');
  const user = await fetchDiscordUser(env, request, code, verifier);
  if (!user) return discordPopupError(target.origin, target.nonce, 'failed');
  const loginCode = randomToken(32);
  await env.PRESENCE_DB.prepare(
    'INSERT INTO discord_login_codes (code, discord_id, username, expires_at, origin) VALUES (?, ?, ?, ?, ?)'
  ).bind(loginCode, user.id, user.username, Date.now() + DISCORD_CODE_TTL_MS, target.origin).run();
  return popupResultPage(target.origin, { type: DISCORD_MSG_TYPE, ok: true, code: loginCode, nonce: target.nonce });
}

async function handleDiscordCallback(request, env) {
  if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
  if (!discordConfigured(env)) return authErrorPage(503, 'Discord sign-in is not switched on yet.');
  const url = new URL(request.url);
  const state = url.searchParams.get('state') || '';
  if (!DISCORD_STATE_RE.test(state)) return authErrorPage(400, DISCORD_STATE_ERROR);
  const row = await consumeDiscordState(env, state, Date.now());
  if (!row) return authErrorPage(400, DISCORD_STATE_ERROR);
  const target = discordReturnTarget(row);
  if (!target) return authErrorPage(400, DISCORD_STATE_ERROR);
  const oauthError = url.searchParams.get('error');
  if (oauthError) return discordPopupError(target.origin, target.nonce, discordErrorCode(oauthError));
  return await finishDiscordCallback(request, env, url, target, row.verifier);
}

function parseDiscordSessionBody(raw) {
  if (typeof raw !== 'string') return { error: 'bad_body', status: 400 };
  if (raw.length > DISCORD_BODY_MAX || new TextEncoder().encode(raw).length > DISCORD_BODY_MAX) {
    return { error: 'too_large', status: 413 };
  }
  let data = null;
  try { data = JSON.parse(raw); } catch (err) { return { error: 'bad_json', status: 400 }; }
  const code = data && typeof data === 'object' && typeof data.code === 'string' ? data.code : '';
  if (!DISCORD_CODE_RE.test(code)) return { error: 'bad_code', status: 400 };
  return { code };
}

async function readDiscordSessionCode(request) {
  if (declaredTooLarge(request, DISCORD_BODY_MAX)) return { error: 'too_large', status: 413 };
  const read = await readBodyLimited(request, DISCORD_BODY_MAX);
  if (read.error) return { error: read.error, status: read.status };
  return parseDiscordSessionBody(read.raw);
}

function parseDiscordUserRow(row) {
  if (!row || typeof row !== 'object') return null;
  const id = typeof row.discord_id === 'string' ? row.discord_id : '';
  const username = cleanDiscordUsername(row.username);
  if (!DISCORD_ID_RE.test(id) || !username) return null;
  return { id, username };
}

async function consumeDiscordLoginCode(env, code, origin, now) {
  const db = env.PRESENCE_DB;
  const row = await db.prepare(
    'SELECT code, discord_id, username, expires_at, origin FROM discord_login_codes WHERE code = ?'
  ).bind(code).first();
  if (!row) return null;
  // A login code is bound to the origin that started the sign-in. A different
  // origin cannot redeem it and cannot burn the code for the real opener.
  if (row.origin !== origin) return null;
  const deleted = await db.prepare(
    'DELETE FROM discord_login_codes WHERE code = ? AND expires_at >= ? AND origin = ?'
  ).bind(code, now, origin).run();
  if (!(deleted && deleted.meta && deleted.meta.changes > 0)) return null;
  return parseDiscordUserRow(row);
}

async function handleDiscordSession(request, env) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!discordConfigured(env)) return json({ error: 'discord_disabled' }, 503);
  const origin = request.headers.get('origin') || '';
  if (!oauthOriginAllowed(origin)) return json({ error: 'origin_not_allowed' }, 403);
  const parsed = await readDiscordSessionCode(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const now = Date.now();
  const user = await consumeDiscordLoginCode(env, parsed.code, origin, now);
  if (!user) return json({ error: 'invalid_code' }, 400);
  const token = await signDiscordSession(env, user, now);
  if (!token) return json({ error: 'discord_disabled' }, 503);
  return json({ ok: true, user, token });
}

function base64UrlToBytes(segment) {
  if (typeof segment !== 'string' || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;
  let text = segment.replace(/-/g, '+').replace(/_/g, '/');
  while (text.length % 4) text += '=';
  try {
    const bin = atob(text);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch (err) { return null; }
}

async function discordSessionKey(env) {
  const secret = discordClientSecret(env);
  if (!secret) return null;
  try {
    return await crypto.subtle.importKey(
      'raw', new TextEncoder().encode('ironblood-discord-session:' + secret),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
    );
  } catch (err) { return null; }
}

async function signDiscordSession(env, user, now) {
  if (!user || !DISCORD_ID_RE.test(user.id || '') || !user.username) return '';
  const key = await discordSessionKey(env);
  if (!key) return '';
  const iat = Number.isFinite(now) ? now : Date.now();
  const payload = base64UrlBytes(new TextEncoder().encode(JSON.stringify({
    sub: user.id, name: user.username, iat, exp: iat + DISCORD_SESSION_TTL_MS
  })));
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return payload + '.' + base64UrlBytes(new Uint8Array(sig));
}

function sessionTokenParts(token) {
  if (typeof token !== 'string' || !token || token.length > DISCORD_SESSION_MAX) return null;
  const parts = token.split('.');
  return parts.length === 2 ? parts : null;
}

function sessionPayload(data, clock) {
  if (!data || !DISCORD_ID_RE.test(data.sub || '')) return null;
  if (!Number.isFinite(data.exp) || data.exp <= clock) return null;
  const username = cleanDiscordUsername(data.name);
  return username ? { id: data.sub, username } : null;
}

async function verifyDiscordSession(env, token, now) {
  const parts = sessionTokenParts(token);
  if (!parts) return null;
  const key = await discordSessionKey(env);
  if (!key) return null;
  const expected = base64UrlBytes(new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(parts[0]))
  ));
  if (!constantTimeEqual(parts[1], expected)) return null;
  const raw = base64UrlToBytes(parts[0]);
  if (!raw) return null;
  let data = null;
  try { data = JSON.parse(new TextDecoder().decode(raw)); } catch (err) { return null; }
  return sessionPayload(data, Number.isFinite(now) ? now : Date.now());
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
  originAllowed, oauthOriginAllowed, cleanupInterval, readBodyLimited, parsePresenceBody, parseRunBody, sanitizeRun, rowToRun,
  rowHasDiscordLink, purgeUnsignedRuns, PURGE_UNSIGNED_RUNS_SQL, LIST_SIGNED_RUNS_SQL, COUNT_SIGNED_RUNS_SQL,
  existingRunFor, sameRunUpdate, runOwnedByOther, consumeNameSlot,
  declaredTooLarge, countRuns, clientIp, leaderboardLimitError, cleanupRateTables,
  constantTimeEqual, cleanupAuthorized, cleanupIdsList, parseCleanupBody, deleteRunsByIds, handleLeaderboardCleanup,
  LEADERBOARD_MAX, RUN_BODY_MAX, CLEANUP_BODY_MAX, CLEANUP_IDS_MAX, CLEANUP_CHUNK,
  IP_LIMIT, IP_WINDOW_MS, NAME_COOLDOWN_MS, RATE_CLEANUP_MS,
  discordConfigured, discordRedirectUri, pkceChallenge, popupResultPage, authErrorPage, cleanPopupPayload, cleanPopupNonce, cleanPopupCode, cleanRunName, parseDiscordSessionBody,
  cleanDiscordUsername, handleDiscordStart, handleDiscordCallback, handleDiscordSession,
  signDiscordSession, verifyDiscordSession, bearerToken,
  DISCORD_SCOPE, DISCORD_STATE_TTL_MS, DISCORD_CODE_TTL_MS, DISCORD_SESSION_TTL_MS, DISCORD_BODY_MAX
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
      if (url.pathname === '/auth/discord/start') return await handleDiscordStart(request, env);
      if (url.pathname === '/auth/discord/callback') return await handleDiscordCallback(request, env);
      if (url.pathname === '/auth/discord/session') return await handleDiscordSession(request, env);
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
