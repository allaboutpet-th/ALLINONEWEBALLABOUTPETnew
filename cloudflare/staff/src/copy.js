/* Every night the main database (COPY_FROM) is asked what changed since the night before; see copy-source.sql for its side.
   Rows are changed here only where they differ. The first time everything comes, over as many days as the free plan's daily writes need. */
import { incoming, insert, select } from './rest.js';
import META from './meta.js';
import { DAY_LIMIT, OWN } from './import.js';
import { write } from './worker.js';

const HOUR = 2; // in Thailand
const q = (s) => `"${s}"`;
/** Tables whose rows both databases made for themselves, with ids of their own: a row with the same natural key takes over the main database's id first. */
const TWIN = { modules: ['key', [['role_permissions', 'module_id']]], roles: ['key', [['role_permissions', 'role_id'], ['user_roles', 'role_id']]], role_permissions: ['role_id,module_id', []], user_roles: ['user_id,role_id', []] };
function adopt(t) {
  if (!TWIN[t]) return [];
  const [key, children] = TWIN[t], same = key.split(',').map((c) => `r.value->>'${c}' = o.${c}`).join(' and ');
  const pairs = `select o.id old, r.value->>'id' new from ${t} o join json_each(?1, '$.rows') r on ${same} where o.id <> r.value->>'id'`;
  return [...children, [t, 'id']].map(([x, c]) => `with p as (${pairs}) update ${x} set ${c} = (select new from p where old = ${x}.${c}) where ${c} in (select old from p)`);
}
const SAME = { _users: ['id', ['email', 'salt', 'pw', 'meta', 'created_at']], _seq: ['name', ['n']] };

async function ask(env, args, fn = 'aap_copy') {
  const r = await fetch(`${env.COPY_FROM}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: env.COPY_KEY, authorization: `Bearer ${env.COPY_KEY}`, 'content-type': 'application/json' }, body: typeof args === 'string' ? args : JSON.stringify({ p_code: env.COPY_CODE, ...args }) });
  const body = await r.text();
  if (!r.ok) throw Object.assign(new Error(`${r.status} ${body.slice(0, 200)}`), { missing: body.includes('PGRST202') });
  return body;
}
function placing(t, op, body) {
  const from = "json_each(?1, '$.rows') r";
  if (op === 'd') {
    const pk = SAME[t] ? [SAME[t][0]] : META[t].pk;
    return `delete from ${q(t)} where (${pk.map(q)}) in (select ${pk.map((c) => SAME[t] ? `r.value->>'${c}'` : incoming(c, META[t].c[c], 'r.value'))} from ${from})`;
  }
  if (SAME[t]) {
    const [key, rest] = SAME[t];
    return `${OWN[t]} from ${from} where 1 on conflict(${key}) do update set ${rest.map((c) => `${c}=excluded.${c}`)} where (${rest.map((c) => `${t}.${c}`)}) is not (${rest.map((c) => `excluded.${c}`)})`;
  }
  const u = new URL('https://x/?'); u.searchParams.set('columns', body.filter((c) => Object.hasOwn(META[t].c, c)).map(q).join(',')); u.searchParams.set('on_conflict', META[t].pk.join(','));
  return insert(t, u, { service: true }, '[]', { merge: true, sel: META[t].pk.join(','), anyway: true }).at(-1).sql.replace('json_each(?1) jr', "json_each(?1, '$.rows') jr").replace(/ returning .*$/s, '');
}

export async function copy(env, origin) {
  if (!env.COPY_FROM || !env.COPY_CODE) return { idle: true };
  const st = Object.fromEntries((await env.DB.prepare("select k, v from _state where k in ('copy', 'writes')").all()).results.map((x) => [x.k, x.v]));
  const now = new Date(), thai = new Date(now.getTime() + 7 * 36e5), night = thai.toISOString().slice(0, 10), today = now.toISOString().slice(0, 10);
  const put = (k, v) => env.DB.prepare('insert or replace into _state values (?, ?)').bind(k, v).run();
  const [day, used] = (st.writes || '').split(' ');
  let spent = day === today ? Number(used) : 0, ack = {}, did = 0, trouble = null;
  const [mode, last] = (st.copy || '').split(' ');
  if (mode !== 'running') {
    if (mode === 'done' && (last === night || thai.getUTCHours() < HOUR)) return { idle: true };
    if (spent >= DAY_LIMIT()) return { resting: spent };
    let r;
    try { r = await ask(env, { p_begin: [['_users', 'id'], ['_seq', 'name'], ...Object.entries(META).map(([t, m]) => [t, ...m.pk])], p_fresh: !mode }); }
    catch (e) { if (e.missing) return { waiting_for: 'copy-source.sql' }; throw e; }
    await put('copy', `running ${night}`);
    return { begun: JSON.parse(r).begun };
  }
  while (did < 4 && spent < DAY_LIMIT()) {
    let body = await ask(env, ack); ack = {};
    const head = /^\{"batch":(\d+),"t":"(\w+)","op":"(\w)"/.exec(body);
    if (!head) {
      const end = JSON.parse(body), names = Object.keys(end.counts).filter((t) => SAME[t] || Object.hasOwn(META, t)), here = {};
      for (let i = 0; i < names.length; i += 50) Object.assign(here, await env.DB.prepare(`select ${names.slice(i, i + 50).map((t) => `(select count(*) from ${q(t)}) ${q(t)}`)}`).first());
      const note = { at: now.toISOString(), failed: end.failed, differ: names.filter((t) => here[t] !== end.counts[t]).map((t) => ({ t, main: end.counts[t], here: here[t] })) };
      await put('copy_note', JSON.stringify(note)); await put('copy', `done ${last}`);
      return { running: true, done: note };
    }
    const [, batch, t, op] = head;
    for (const o of [env.COPY_FROM, env.OLD_FILES]) if (o && origin) body = body.replaceAll(`${o}/storage/`, `${origin}/storage/`);
    let ok = true;
    if (!body.includes('"rows":[]')) try {
      const cols = op === 'u' && !SAME[t] ? JSON.parse(await env.DB.prepare("select json_group_array(k.key) c from json_each(json_extract(?1, '$.rows[0]')) k").bind(body).first('c')) : [];
      const r = await write(env, null, [{ sql: 'pragma defer_foreign_keys = on' }, ...(op === 'u' ? adopt(t) : []).map((sql) => ({ sql, args: [body] })), { sql: placing(t, op, cols), args: [body] }]);
      spent += 1 + r.reduce((s, x) => s + (x.meta?.rows_written || 0), 0);
    } catch (e) {
      const m = String(e?.message ?? e);
      if (/limit|exceeded|overloaded|timeout|network|internal/i.test(m)) throw e; // not this batch's fault: it is asked for again next minute
      ok = false; trouble = `${t}: ${m.slice(0, 200)}`;
    }
    ack = { p_ack: Number(batch), p_ok: ok }; did++;
    if (ok) await put('writes', `${today} ${spent}`); else await put('copy_error', `${now.toISOString()} ${trouble}`);
  }
  if (ack.p_ack) await ask(env, { ...ack, p_next: false });
  return { running: true, did, spent, trouble };
}

/** Once: the pick rounds from before the move, which the main database did not get (rounds-back.sql is its side). A few a minute; ones it has are left alone. */
export async function roundsBack(env) {
  const at = await env.DB.prepare("select v from _state where k = 'rounds_back'").first('v');
  if (at == null || at === 'done') return null;
  const ids = (await env.DB.prepare("select id from picklist_rounds where created_at < '2026-12-27' and id > ? order by id limit 6").bind(at).all()).results.map((x) => x.id);
  const put = (v) => env.DB.prepare("update _state set v = ? where k = 'rounds_back'").bind(v).run();
  let added = 0;
  for (const id of ids) {
    const s = select('picklist_rounds', new URL(`https://x/?id=eq.${id}`), { service: true }, {}).list[0];
    const row = await env.DB.prepare(s.sql).bind(...s.args).first('j');
    try { added += Number(await ask(env, `{"p_code":${JSON.stringify(env.COPY_CODE)},"p_rows":[${row}]}`, 'aap_rounds_back')); }
    catch (e) { if (e.missing) return { waiting_for: 'rounds-back.sql' }; throw e; }
    await put(id);
  }
  if (ids.length < 6) await put('done');
  return { rounds: ids.length, added };
}
