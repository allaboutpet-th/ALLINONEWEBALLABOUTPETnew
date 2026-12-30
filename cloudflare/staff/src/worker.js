/* The staff web's backend on Cloudflare's free plan. It answers the same addresses as Supabase (rest, auth, storage, functions, realtime),
   so the web keeps using supabase-js. Data: D1 (DB). Pictures: KV (FILES). Live updates: a Durable Object (LIVE). Secret: JWT_SECRET. */
import { Bad, access, insert, remove, select, table, update } from './rest.js';
import META from './meta.js';
import { rpc } from './rpc.js';
import { copy, roundsBack } from './copy.js';
import { finish, importStatus, stage } from './import.js';
export { Live } from './live.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, prefer, range, x-client-info, x-upsert, accept-profile, content-profile, cache-control, x-supabase-api-version',
  'access-control-allow-methods': 'GET, HEAD, POST, PATCH, PUT, DELETE, OPTIONS', 'access-control-expose-headers': 'content-range, x-supabase-api-version', 'access-control-max-age': '86400' };
const text = (s, status = 200, h = {}) => new Response(status === 204 ? null : s, { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS, ...h } });
const json = (v, status, h) => text(JSON.stringify(v), status, h);

/* ---------- signing ---------- */
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('');
let key;
const hmac = (env) => key ??= crypto.subtle.importKey('raw', enc.encode(env.JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
async function sign(env, claims) {
  const body = `${b64(enc.encode('{"alg":"HS256","typ":"JWT"}'))}.${b64(enc.encode(JSON.stringify(claims)))}`;
  return `${body}.${b64(await crypto.subtle.sign('HMAC', await hmac(env), enc.encode(body)))}`;
}
export async function verify(env, token) {
  const [h, p, s] = String(token || '').split('.');
  if (!s) return null;
  try {
    if (!await crypto.subtle.verify('HMAC', await hmac(env), unb64(s), enc.encode(`${h}.${p}`))) return null;
    const c = JSON.parse(new TextDecoder().decode(unb64(p)));
    return c.exp > Date.now() / 1000 && /^[0-9a-f-]{36}$/.test(c.sub) ? c : null;
  } catch { return null; }
}

/* ---------- who is asking ---------- */
const seen = new Map(); // id → person, for a minute, so roles are not read again on every request
export async function person(env, id) {
  const c = seen.get(id);
  if (c && c.until > Date.now()) return c.u;
  const r = await env.DB.prepare("select p.status, p.full_name, (select json_group_array(r.key) from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = p.id) roles from profiles p where p.id = ?").bind(id).first();
  const u = r && { id, active: r.status === 'active', name: r.full_name, roles: JSON.parse(r.roles) };
  if (u) seen.set(id, { u, until: Date.now() + 6e4 });
  return u;
}
export const forget = () => seen.clear();
async function caller(env, req) {
  const c = await verify(env, (req.headers.get('authorization') || '').replace(/^Bearer /i, ''));
  return c && await person(env, c.sub);
}

/* ---------- the database ---------- */
/** every change says who makes it first: the activity log's triggers read it. One batch is one transaction. */
export const actor = (env, u) => env.DB.prepare('update _ctx set uid = ?, name = ?, mgr = ?').bind(u?.id ?? null, u?.name ?? '', access(u, 'user_management') === 'full' ? 1 : 0);
export const write = async (env, u, list) => (await env.DB.batch([actor(env, u), ...list.map((s) => s.sql ? env.DB.prepare(s.sql).bind(...(s.args ?? [])) : s)])).slice(1);

export function explain(e) {
  if (e instanceof Bad) return [e.status, { code: e.code, message: e.message, details: e.details, hint: null }];
  const m = String(e?.message ?? e).replace(/^D1_ERROR: /, '').replace(/: SQLITE_\w+.*$/s, '');
  const out = (status, code, message, details = null) => [status, { code, message, details, hint: null }];
  let x;
  if (/malformed JSON/.test(m)) return out(403, '42501', 'new row violates row-level security policy');
  if ((x = m.match(/^(P0001|42501):(.*)$/s))) return out(x[1] === '42501' ? 403 : 400, x[1], x[2]);
  if ((x = m.match(/UNIQUE constraint failed: (.*)/))) return out(409, '23505', `duplicate key value violates unique constraint (${x[1]})`, x[1]);
  if (/FOREIGN KEY constraint failed/.test(m)) return out(409, '23503', 'violates foreign key constraint');
  if ((x = m.match(/NOT NULL constraint failed: \w+\.(\w+)/))) return out(400, '23502', `null value in column "${x[1]}" violates not-null constraint`);
  if (/CHECK constraint failed/.test(m)) return out(400, '23514', `new row violates check constraint (${m.slice(25)})`);
  if (/daily|quota|limit exceeded|free (tier|plan)/i.test(m)) return out(503, 'quota', 'โควตาฟรีของ Cloudflare วันนี้เต็มแล้ว ใช้ได้อีกครั้งหลัง 07:00 น.');
  console.error(m);
  return out(500, 'XX000', m);
}

const LIVE = new Set(['attendance', 'shifts', 'picklist_rounds', 'notifications', 'table_columns', 'table_rows']);
export function announce(env, ctx, t, type, rows) {
  if (!LIVE.has(t) || !rows.length) return;
  const cols = JSON.stringify(Object.entries(META[t].c).map(([name, type]) => ({ name, type: { ts: 'timestamptz', num: 'numeric', json: 'jsonb' }[type] ?? type })));
  ctx.waitUntil(env.LIVE.get(env.LIVE.idFromName('room')).fetch('https://live/changes', { method: 'POST', body: `{"table":"${t}","type":"${type}","columns":${cols},"rows":[${rows.join(',')}]}` }).catch(() => {}));
}

async function rest(req, env, ctx, url, u) {
  const t = decodeURIComponent(url.pathname.slice(9)), prefer = req.headers.get('prefer') || '', one = /pgrst\.object/.test(req.headers.get('accept') || '');
  if (t.startsWith('rpc/')) return rpc(req, env, ctx, t.slice(4), u, { json, text });
  const count = /count=(exact|planned|estimated)/.test(prefer), sel = url.searchParams.get('select');
  const answer = (rows, status, range) => {
    const h = { 'content-range': range };
    if (one) {
      if (rows.length !== 1) throw new Bad(406, 'PGRST116', 'Cannot coerce the result to a single JSON object', `The result contains ${rows.length} rows`);
      return text(rows[0], status, h);
    }
    return text(`[${rows.join(',')}]`, status, h);
  };
  if (req.method === 'GET' || req.method === 'HEAD') {
    const head = req.method === 'HEAD', { list, offset } = select(t, url, u, { count, head });
    const got = await env.DB.batch(list.map((s) => env.DB.prepare(s.sql).bind(...s.args)));
    const rows = head ? [] : got[0].results.map((r) => r.j), n = count ? got.at(-1).results[0].n : '*';
    const range = `${rows.length ? `${offset}-${offset + rows.length - 1}` : '*'}/${n}`;
    return head ? new Response(null, { status: 200, headers: { ...CORS, 'content-range': range } }) : answer(rows, 200, range);
  }
  if (!u) throw new Bad(401, '42501', `permission denied for table ${t}`);
  const rep = /return=representation/.test(prefer), live = LIVE.has(t), opt = { sel: rep && !live ? sel : live ? '*' : META[table(t) && t].pk.join(','), merge: /merge-duplicates/.test(prefer), ignore: /ignore-duplicates/.test(prefer) };
  let list, type;
  if (req.method === 'POST') { list = insert(t, url, u, await req.text(), opt); type = 'INSERT'; }
  else if (req.method === 'PATCH') { list = update(t, url, u, await req.text(), opt); type = 'UPDATE'; }
  else if (req.method === 'DELETE') { list = remove(t, url, u, opt); type = 'DELETE'; }
  else throw new Bad(405, 'PGRST117', 'method');
  let rows = list.length ? (await write(env, u, list)).at(-1).results.map((r) => r.j) : [];
  if (['user_roles', 'roles', 'profiles', 'role_permissions'].includes(t)) forget();
  announce(env, ctx, t, type, rows);
  if (t === 'advances' && type !== 'DELETE') ctx.waitUntil(env.DB.prepare("select json_object('id',id,'user_id',user_id,'entity_type',entity_type,'entity_id',entity_id,'event_type',event_type,'title',title,'body',body,'link',link,'is_read',json('false'),'created_at',created_at) j from notifications where created_at > ? and entity_type = 'advance'").bind(new Date(Date.now() - 3000).toISOString()).all().then((r) => announce(env, ctx, 'notifications', 'INSERT', r.results.map((x) => x.j))));
  const n = `*/${count ? rows.length : '*'}`;
  if (!rep) return text(null, type === 'INSERT' ? 201 : 204, { 'content-range': n });
  if (live && sel && sel !== '*' && rows.length) { // the live rooms needed whole rows; the caller asked for some columns
    const ids = rows.map((r) => JSON.parse(r)), pk = META[t].pk[0], back = new URL(url.origin); back.searchParams.set('select', sel); back.searchParams.set(pk, `in.(${ids.map((x) => x[pk])})`);
    if (type !== 'DELETE') { const s = select(t, back, u, {}).list[0]; rows = (await env.DB.prepare(s.sql).bind(...s.args).all()).results.map((r) => r.j); }
  }
  return answer(rows, type === 'INSERT' ? 201 : 200, n);
}

/* ---------- signing in ----------
   The browser does the slow password hashing (bcrypt with the account's own salt) and sends the result; only its SHA-256 is kept here. */
const uuid = () => crypto.randomUUID();
const wrong = () => new Bad(400, 'invalid_credentials', 'Invalid login credentials');
const authUser = (r) => ({ id: r.id, aud: 'authenticated', role: 'authenticated', email: r.email, email_confirmed_at: r.created_at, phone: '', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: JSON.parse(r.meta), identities: [], created_at: r.created_at, updated_at: r.created_at });
async function session(env, r, refresh, sid) {
  const now = Math.floor(Date.now() / 1000);
  const access_token = await sign(env, { sub: r.id, aud: 'authenticated', role: 'authenticated', email: r.email, session_id: sid, iat: now, exp: now + 3600 });
  return { access_token, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: refresh, user: authUser(r) };
}
async function open(env, r) {
  const refresh = b64(crypto.getRandomValues(new Uint8Array(24))), sid = uuid();
  await env.DB.prepare('insert into _sessions (token, id, user_id, seen) values (?, ?, ?, ?)').bind(await sha(refresh), sid, r.id, Date.now()).run();
  return session(env, r, refresh, sid);
}
async function slow(env, who, max, minutes) {
  const n = await env.DB.prepare('select count(*) n from _tries where who = ? and at > ?').bind(who, Date.now() - minutes * 6e4).first('n');
  if (n >= max) throw new Bad(429, 'over_request_rate_limit', 'ลองหลายครั้งเกินไป รอสักครู่แล้วลองใหม่');
}
const tried = (env, who) => env.DB.prepare('insert into _tries (who, at) values (?, ?)').bind(who, Date.now());
const SALT = /^\$2[aby]\$\d\d\$[./A-Za-z0-9]{22}$/, PROOF = /^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/;
const secret = (proof) => { if (!PROOF.test(proof || '')) throw new Bad(422, 'weak_password', 'เว็บรุ่นเก่า กรุณารีเฟรชหน้าแล้วลองใหม่'); return proof; };
const mail = (s) => { const e = String(s || '').trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(e) || e.length > 200) throw new Bad(400, 'validation_failed', 'Unable to validate email address: invalid format'); return e; };

async function createUser(env, { email, proof, full_name, phone }, extra = [], by = null) {
  const e = mail(email), pf = secret(proof), id = uuid(), at = new Date().toISOString().replace('Z', '+00:00'), meta = JSON.stringify({ full_name: full_name || '', ...(phone && { phone }) });
  try {
    await write(env, by, [
      { sql: 'insert into _users (id, email, salt, pw, meta, created_at) values (?, ?, ?, ?, ?, ?)', args: [id, e, pf.slice(0, 29), await sha(pf), meta, at] },
      { sql: "insert into profiles (id, full_name, email, status) values (?, ?, ?, 'pending')", args: [id, full_name || '', e] }, ...extra.map((f) => f(id))]);
  } catch (err) { if (/UNIQUE/.test(err.message)) throw new Bad(422, 'user_already_exists', 'User already registered'); throw err; }
  return { id, email: e, meta, created_at: at };
}

async function auth(req, env, url) {
  const at = url.pathname.slice(9), ip = 'ip:' + (req.headers.get('cf-connecting-ip') || '-');
  const body = req.method === 'POST' || req.method === 'PUT' ? await req.json().catch(() => ({})) : {};
  if (at === 'salt') {
    const e = mail(body.email), r = await env.DB.prepare('select salt from _users where email = ?').bind(e).first();
    // an unknown address gets a steady made-up salt, so nobody can find out who has an account
    return json({ salt: r?.salt ?? '$2a$10$' + (await sha(env.JWT_SECRET + e)).slice(0, 21) + 'O' });
  }
  if (at === 'token' && url.searchParams.get('grant_type') === 'password') {
    const e = mail(body.email);
    await slow(env, e, 10, 10); await slow(env, ip, 60, 10);
    const r = await env.DB.prepare('select * from _users where email = ?').bind(e).first();
    if (!r || !PROOF.test(body.proof || '') || await sha(body.proof) !== r.pw) { await env.DB.batch([tried(env, e), tried(env, ip)]); throw wrong(); }
    return json(await open(env, r));
  }
  if (at === 'token') {
    const h = await sha(String(body.refresh_token || ''));
    const r = await env.DB.prepare('select u.*, s.id sid, s.seen from _sessions s join _users u on u.id = s.user_id where s.token = ?').bind(h).first();
    if (!r || r.seen < Date.now() - 60 * 864e5) throw new Bad(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    if (r.seen < Date.now() - 864e5) await env.DB.prepare('update _sessions set seen = ? where token = ?').bind(Date.now(), h).run();
    return json(await session(env, r, body.refresh_token, r.sid));
  }
  if (at === 'signup') {
    if (await env.DB.prepare("select v from _state where k = 'imported'").first('v') !== '1') throw new Bad(403, 'signup_disabled', 'ยังไม่เปิดให้สมัคร');
    await slow(env, 'new:' + ip, 5, 60); await tried(env, 'new:' + ip).run();
    return json(await open(env, await createUser(env, { ...body, full_name: String(body.data?.full_name || '').slice(0, 100) })));
  }
  const c = await verify(env, (req.headers.get('authorization') || '').replace(/^Bearer /i, ''));
  if (!c) throw new Bad(at === 'logout' ? 401 : 403, 'bad_jwt', 'invalid JWT');
  if (at === 'logout') {
    const scope = url.searchParams.get('scope') || 'global';
    await env.DB.prepare(scope === 'local' ? 'delete from _sessions where user_id = ? and id = ?' : scope === 'others' ? 'delete from _sessions where user_id = ? and id <> ?' : 'delete from _sessions where user_id = ? and ? is not null').bind(c.sub, c.session_id).run();
    return text(null, 204);
  }
  if (at === 'user') {
    if (req.method === 'PUT' && (body.proof || body.password)) {
      const p = secret(body.proof);
      await env.DB.batch([env.DB.prepare('update _users set salt = ?, pw = ? where id = ?').bind(p.slice(0, 29), await sha(p), c.sub), env.DB.prepare('delete from _sessions where user_id = ? and id <> ?').bind(c.sub, c.session_id)]);
    }
    const r = await env.DB.prepare('select * from _users where id = ?').bind(c.sub).first();
    if (!r) throw new Bad(403, 'user_not_found', 'User not found');
    return json(authUser(r));
  }
  throw new Bad(404, 'not_found', 'not found');
}

async function createUsers(req, env, u) {
  if (access(u, 'user_management') !== 'full') return json({ error: 'Not authorized to create users' }, 403);
  const { users } = await req.json();
  if (!Array.isArray(users) || !users.length) return json({ error: 'No users provided' }, 400);
  const results = [];
  for (const x of users.slice(0, 8)) {
    try {
      const roles = JSON.stringify(Array.isArray(x.roles) ? x.roles : []);
      const made = await createUser(env, x, [
        (id) => ({ sql: 'insert into user_roles (user_id, role_id) select ?1, id from roles where key in (select value from json_each(?2))', args: [id, roles] }),
        (id) => ({ sql: "update profiles set status = case when ?2 <> '[]' then 'active' else status end, phone = nullif(?3, ''), employment_type = coalesce(?4, employment_type), default_branch_id = ?5 where id = ?1", args: [id, roles, String(x.phone || ''), x.employment_type ?? null, x.default_branch_id ?? null] })], u);
      results.push({ full_name: x.full_name, email: x.email, success: true, userId: made.id });
    } catch (e) { results.push({ full_name: x.full_name, email: x.email, success: false, error: explain(e)[1].message }); }
  }
  return json({ results });
}

/* ---------- pictures ---------- */
const BUCKETS = ['avatars', 'product-images'];
async function storage(req, env, url, u) {
  const path = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
  if (path.startsWith('public/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const k = path.slice(7), h = { ...CORS, 'cache-control': 'public, max-age=604800', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" };
    const f = await env.FILES.getWithMetadata(k, { type: 'stream', cacheTtl: 86400 });
    if (f.value) return new Response(f.value, { headers: { ...h, 'content-type': f.metadata?.type || 'application/octet-stream' } });
    // not copied yet: fetch it once from the old project and keep it
    for (const from of BUCKETS.includes(k.split('/')[0]) ? [env.COPY_FROM, env.OLD_FILES].filter(Boolean) : []) {
      const old = await fetch(`${from}/storage/v1/object/public/${k.split('/').map(encodeURIComponent).join('/')}`).catch(() => null);
      const type = old?.headers.get('content-type') || '';
      if (old?.ok && type.startsWith('image/')) { const data = await old.arrayBuffer(); await env.FILES.put(k, data, { metadata: { type } }).catch(() => {}); return new Response(data, { headers: { ...h, 'content-type': type } }); }
    }
    return json({ statusCode: '404', error: 'not_found', message: 'Object not found' }, 404);
  }
  if (!u?.active) throw new Bad(403, 'Unauthorized', 'new row violates row-level security policy');
  const boss = access(u, 'user_management') === 'full', mine = (k) => boss || k.startsWith('product-images/') || k.startsWith(`avatars/${u.id}/`);
  if (path.startsWith('list/')) {
    const b = path.slice(5), { prefix = '', limit = 100 } = await req.json(), full = `${b}/${prefix ? prefix.replace(/\/+$/, '') + '/' : ''}`;
    const r = await env.FILES.list({ prefix: full, limit: Math.min(1000, limit) });
    return json(r.keys.map((k) => ({ name: k.name.slice(full.length), id: k.name, metadata: { mimetype: k.metadata?.type } })));
  }
  const bucket = path.split('/')[0];
  if (!BUCKETS.includes(bucket)) throw new Bad(404, 'Bucket not found', 'Bucket not found');
  if (req.method === 'DELETE') {
    const { prefixes = [] } = await req.json(), keys = prefixes.slice(0, 40).map((p) => `${bucket}/${p}`).filter(mine);
    await Promise.all(keys.map((k) => env.FILES.delete(k)));
    return json(keys.map((name) => ({ name })));
  }
  if (req.method !== 'POST' && req.method !== 'PUT') throw new Bad(405, 'method', 'method');
  if (/(^|\/)\.\.?(\/|$)/.test(path) || path.length > 400) throw new Bad(400, 'InvalidKey', 'Invalid key');
  const data = await req.arrayBuffer(), type = (req.headers.get('content-type') || '').split(';')[0]; // the web sends the picture itself, not a form
  if (!data.byteLength || data.byteLength > 1e7) throw new Bad(413, 'Payload too large', 'ไฟล์ว่างหรือใหญ่เกิน 10 MB');
  if (!/^image\/[\w.+-]+$/.test(type)) throw new Bad(415, 'invalid_mime_type', 'รับเฉพาะไฟล์รูป');
  const there = await env.FILES.getWithMetadata(path, { type: 'stream' }); await there.value?.cancel();
  if (there.value && req.method === 'POST' && req.headers.get('x-upsert') !== 'true') throw new Bad(409, 'Duplicate', 'The resource already exists');
  if (there.value && !mine(path) && there.metadata?.by !== u.id) throw new Bad(403, 'Unauthorized', 'new row violates row-level security policy');
  await env.FILES.put(path, data, { metadata: { type, by: u.id } });
  return json({ Id: path, Key: path });
}

export default {
  async scheduled(ev, env) {
    const c = await copy(env, env.SELF_URL).catch((e) => ({ copy: 'error', message: String(e?.message ?? e).slice(0, 300) }));
    const back = await roundsBack(env).catch((e) => ({ rounds: 'error', message: String(e?.message ?? e).slice(0, 300) }));
    if (back) console.log(JSON.stringify(back));
    if (!c.idle) console.log(JSON.stringify(c));
    if (env.IMPORT_HASH && !c.begun && !c.running) console.log(JSON.stringify(await finish(env, env.SELF_URL)));
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url), p = url.pathname;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const isAuth = p.startsWith('/auth/v1/'), isFile = p.startsWith('/storage/v1/');
    try {
      if (isAuth) return await auth(req, env, url);
      if (p.startsWith('/storage/v1/object/public/')) return await storage(req, env, url, null);
      if (p === '/realtime/v1/websocket') return env.LIVE.get(env.LIVE.idFromName('room')).fetch(req);
      if (p.startsWith('/import/')) return await (p === '/import/status' ? importStatus : stage)(req, env, url, { json });
      const u = await caller(env, req);
      if (!u && req.headers.get('authorization') && /^Bearer eyJ/.test(req.headers.get('authorization'))) throw new Bad(401, 'PGRST301', 'JWT expired');
      if (p.startsWith('/rest/v1/')) return await rest(req, env, ctx, url, u);
      if (isFile) return await storage(req, env, url, u);
      if (p === '/functions/v1/create-user') return await createUsers(req, env, u);
      return json({ ok: true, name: 'aap-staff' }, p === '/' ? 200 : 404);
    } catch (e) {
      const [status, b] = explain(e);
      return json(isAuth ? { code: status, error_code: b.code, msg: b.message } : isFile ? { statusCode: String(status), error: b.code, message: b.message } : b, status);
    }
  },
};
