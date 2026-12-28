/* The one-time copy from the old database, sent by that database itself. Open only while IMPORT_HASH (the SHA-256 of the one-time code) is set
   and nothing has been brought in yet. Rows first wait in _import; `finish` (on a timer) puts them in place, parents before children. */
import { Bad, insert } from './rest.js';
import META from './meta.js';
import { sha, write } from './worker.js';

async function door(req, env) {
  const code = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
  if (!env.IMPORT_HASH || await sha(code) !== env.IMPORT_HASH) throw new Bad(404, 'not_found', 'not found');
}
/** the parts that are not ordinary tables: accounts, and the running numbers of orders */
const OWN = {
  _users: "insert into _users (id, email, salt, pw, meta, created_at) select value->>'id', lower(value->>'email'), value->>'salt', value->>'pw', coalesce(value->'meta','{}'), strftime('%Y-%m-%dT%H:%M:%f+00:00', value->>'created_at')",
  _seq: "insert into _seq (name, n) select value->>'name', value->>'n'",
};
/** The free plan writes 100,000 rows a day for the whole account, the shop site included: the copy stops short of that and goes on after midnight UTC. */
const DAY_LIMIT = (day) => day === '2026-12-28' ? 85000 : 70000; // from the second day on people are working in it too
/** long and not needed to start working: these come last, the newest part first */
const late = ({ t, n }) => t === 'stock_movements' ? (n >= 28 ? 1 : 3) : t === 'book_cells' ? 2 : 0;
const enc = new TextEncoder();
const done = (env) => env.DB.prepare("select v from _state where k = 'imported'").first('v');

/** POST /import/rows?t=products&n=3 with a JSON array of rows */
export async function stage(req, env, url, { json }) {
  await door(req, env);
  if (await done(env) === '1') throw new Bad(409, 'done', 'already imported');
  const t = url.searchParams.get('t'), n = Number(url.searchParams.get('n')), body = await req.text();
  if (!/^\w+$/.test(t || '') || !Number.isInteger(n)) throw new Bad(400, 'bad', `unknown table ${t}`);
  if (enc.encode(body).length > 1.95e6) throw new Bad(413, 'big', 'too big');
  await env.DB.prepare('insert into _import (t, n, body) values (?, ?, ?) on conflict(t, n) do update set body = excluded.body').bind(t, n, body).run();
  return json({ ok: true });
}
export async function importStatus(req, env, url, { json }) {
  await door(req, env);
  return json({ done: await done(env), state: Object.fromEntries((await env.DB.prepare('select k, v from _state').all()).results.map((x) => [x.k, x.v])), waiting: (await env.DB.prepare("select t, count(*) chunks, sum(length(body)) size, sum(case when t <> '_schema' then json_array_length(body) end) rows from _import group by t").all()).results });
}
/** Runs every minute until everything is in place: a few waiting chunks per run, and only once the database has said how many there are. */
export async function finish(env, origin) {
  // Tables this backup does not know stay in _import and are thrown away at the end; the old database keeps them.
  const last = await env.DB.prepare("select (select v from _state where k = 'imported') done, (select body from _import where t = '_count') want, (select count(*) from _import where t <> '_count') waiting, (select v from _state where k = 'chunks') started, (select v from _state where k = 'writes') writes, (select v from _state where k = 'import_note') note, (select v from _state where k = 'go') go").first();
  if (last.done === '1' || !last.want) return { idle: true };
  if (last.go !== '1') return { waiting_for: 'go' }; // set by hand in _state once what came has been looked over (_schema: the old columns and policies)
  if (last.note && !last.waiting) return { stopped: 'counts differ', note: last.note }; // counting again every minute would use up the day's reads
  const today = new Date().toISOString().slice(0, 10), [day, used] = (last.writes || '').split(' ');
  let spent = day === today ? Number(used) : 0;
  if (spent >= DAY_LIMIT(today)) return { resting: spent };
  const want = JSON.parse(last.want), chunks = want.reduce((s, x) => s + x.chunks, 0), say = [];
  if (!last.started) {
    if (last.waiting < chunks + 1) return { waiting: last.waiting, of: chunks };
    await env.DB.prepare("insert into _state values ('chunks', ?)").bind(String(chunks)).run();
  }
  const order = [...Object.keys(OWN), ...Object.keys(META)];
  const waiting = (await env.DB.prepare("select t, n from _import where t <> '_count'").all()).results.filter((x) => order.includes(x.t)).sort((a, b) => late(a) - late(b) || order.indexOf(a.t) - order.indexOf(b.t) || (late(a) ? b.n - a.n : a.n - b.n));
  let placed = 0;
  for (const { t, n } of waiting.slice(0, 6)) {
    if (spent >= DAY_LIMIT(today)) break;
    const from = '(select r.value from _import i, json_each(i.body) r where i.t = ?1 and i.n = ?2)';
    let sql;
    if (t in OWN) sql = `${OWN[t]} from ${from} where 1 on conflict do nothing`;
    else {
      const cols = JSON.parse(await env.DB.prepare('select json_group_array(distinct k.key) c from _import i, json_each(i.body) r, json_each(r.value) k where i.t = ? and i.n = ?').bind(t, n).first('c'));
      const known = cols.filter((c) => Object.hasOwn(META[t].c, c)), extra = cols.filter((c) => !known.includes(c));
      if (extra.length) say.push(`${t}: no place for ${extra}`);
      const u = new URL('https://x/?'); u.searchParams.set('columns', known.map((c) => `"${c}"`).join(',')); u.searchParams.set('on_conflict', META[t].pk.join(','));
      sql = insert(t, u, { service: true }, '[]', { ignore: true, sel: META[t].pk.join(','), anyway: true }).at(-1).sql.replace('json_each(?1) jr', from + ' jr').replace(/ returning .*$/s, '');
    }
    const did = await write(env, null, [{ sql: 'pragma defer_foreign_keys = on' },
      ...(env.OLD_FILES && origin ? [{ sql: 'update _import set body = replace(body, ?3, ?4) where t = ?1 and n = ?2 and instr(body, ?3)', args: [t, n, `${env.OLD_FILES}/storage/`, `${origin}/storage/`] }] : []),
      { sql, args: [t, n] }, { sql: 'delete from _import where t = ? and n = ?', args: [t, n] }]);
    spent += did.reduce((s, x) => s + (x.meta?.rows_written || 0), 0); placed++;
    await env.DB.prepare("insert or replace into _state values ('writes', ?)").bind(`${today} ${spent}`).run();
  }
  const note = (o) => env.DB.prepare("insert or replace into _state values ('import_note', ?)").bind(JSON.stringify(o)).run();
  if (say.length) await env.DB.prepare("insert into _state values ('import_lost', ?1) on conflict(k) do update set v = v || ' / ' || ?1").bind(say.join(' / ')).run();
  if (waiting.length > placed) return { left: waiting.length - placed, spent };
  // the old database's own counts, table by table, against what is here now
  const known = want.filter((x) => x.t in OWN || Object.hasOwn(META, x.t)), here = {};
  for (let i = 0; i < known.length; i += 50) Object.assign(here, await env.DB.prepare(`select ${known.slice(i, i + 50).map((x) => `(select count(*) from "${x.t}") "${x.t}"`)}`).first());
  const wrong = known.filter((x) => !(here[x.t] >= x.n)).map((x) => ({ t: x.t, old: x.n, new: here[x.t] }));
  await note({ tables: known.length, rows: known.reduce((s, x) => s + x.n, 0), wrong });
  if (!wrong.length) await env.DB.batch([env.DB.prepare("insert or replace into _state values ('imported', '1')"), env.DB.prepare('delete from _import'), env.DB.prepare('pragma optimize')]);
  return { left: 0, wrong };
}
