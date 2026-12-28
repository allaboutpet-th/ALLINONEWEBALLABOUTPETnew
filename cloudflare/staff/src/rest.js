/* The part of PostgREST's address language the staff web uses, written as SQLite for D1.
   Rows are turned into JSON text by the database itself, so the worker only passes text through (the free plan allows little CPU time). */
import META from './meta.js';

export class Bad extends Error { constructor(status, code, message, details = null) { super(message); Object.assign(this, { status, code, details }); } }
const NOW = "strftime('%Y-%m-%dT%H:%M:%f+00:00','now')";
const MAX = 1000; // rows in one answer, as before
const q = (n) => `"${n}"`;
export const table = (t) => { if (!Object.hasOwn(META, t)) throw new Bad(404, 'PGRST205', `Could not find the table 'public.${t}' in the schema cache`); return META[t]; };
const column = (t, c) => { if (!Object.hasOwn(META[t].c, c)) throw new Bad(400, '42703', `column ${t}.${c} does not exist`); return META[t].c[c]; };
/** values collected for one statement */
export class Args { list = []; add(v) { this.list.push(v); return '?' + this.list.length; } }

/* ---------- who may see or change which rows (from the Postgres policies) ---------- */
export function access(u, module) {
  if (!u?.active) return 'none';
  if (module === 'salary') return u.roles.some((r) => r === 'owner' || r === 'super_admin') ? 'full' : 'none';
  if (module === 'user_management' || module === 'system_settings') return u.roles.some((r) => ['owner', 'super_admin', 'admin'].includes(r)) ? 'full' : 'none';
  return 'full';
}
const fill = (e, u) => e.replace(/{(\w):?([\w,]*)}/g, (_, k, v) => k === 'M' ? `'${access(u, v)}'` : k === 'R' ? (u.roles.some((r) => v.split(',').includes(r)) ? '1' : '0') : k === 'U' ? `'${u.id}'` : policy(v, 'S', u));
function policy(t, cmd, u) {
  if (u?.service) return '1';
  const p = META[t].p;
  if (!u) return cmd === 'S' && p.anon ? '1' : '0';
  return p[cmd] ? fill(p[cmd], u) : '0';
}

/* ---------- reading the address ---------- */
/** splits on commas that are outside brackets and quotes */
function parts(s) {
  const out = []; let depth = 0, quote = false, cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) { cur += ch; if (ch === '\\') cur += s[++i] ?? ''; else if (ch === '"') quote = false; continue; }
    if (ch === '"') quote = true; else if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === ',' && !depth) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur !== '' || out.length) out.push(cur);
  return out;
}
const unquote = (v) => /^".*"$/s.test(v) ? v.slice(1, -1).replace(/\\(.)/gs, '$1') : v;

const CAST = {
  ts: (x) => `strftime('%Y-%m-%dT%H:%M:%f+00:00',${x})`, date: (x) => `substr(${x},1,10)`, time: (x) => `time(${x})`, num: (x) => `(${x}+0)`, uuid: (x) => `lower(${x})`,
  bool: (x) => `(case lower(${x}) when 'true' then 1 when 't' then 1 when '1' then 1 else 0 end)`, text: (x) => x, json: (x) => x,
};
function field(t, name) {
  const m = name.match(/^(\w+)(->>?)(.+)$/);
  if (!m) return { sql: `${q(t)}.${q(name)}`, k: column(t, name), nn: META[t].nn.includes(name) };
  column(t, m[1]);
  return { sql: `(${q(t)}.${q(m[1])} ${m[2]} '${m[3].replace(/^'|'$/g, '').replace(/[^\p{L}\p{N}_ -]/gu, '')}')`, k: 'text' };
}
function like(sql, v, fold, a) {
  v = v.replace(/\*/g, '%');
  const s = v.startsWith('%'), e = /(^|[^\\])%$/.test(v), raw = v.replace(/^%+/, '').replace(e ? /%+$/ : /$^/, '');
  const plain = (x) => x.replace(/\\([%_\\])/g, '$1'), mid = plain(raw), col = fold ? `lower(${sql})` : sql;
  if (/(^|[^\\])%/.test(raw)) { // a wildcard in the middle: the pieces one after another, each looked for in what is left
    const bits = raw.split(/(?<!\\)%+/).map(plain).map((b) => a.add(fold ? b.toLowerCase() : b)), tests = [];
    let rest = col;
    bits.forEach((p, i) => {
      if (i === 0 && !s) { tests.push(`substr(${rest},1,length(${p}))=${p}`); rest = `substr(${rest},length(${p})+1)`; }
      else if (i === bits.length - 1 && !e) tests.push(`substr(${rest},-length(${p}))=${p} and length(${rest})>=length(${p})`);
      else { tests.push(`instr(${rest},${p})>0`); rest = `substr(${rest},instr(${rest},${p})+length(${p}))`; }
    });
    return `(${tests.join(' and ')})`;
  }
  const p = a.add(fold ? mid.toLowerCase() : mid);
  if (!mid) return `(${sql} is not null)`;
  if (s && e) return `(instr(${col},${p})>0)`;
  if (e) return fold ? `(substr(${col},1,length(${p}))=${p})` : `(${sql}>=${p} and ${sql}<${p}||char(1114111))`;
  return s ? `(substr(${col},-length(${p}))=${p})` : `(${col}=${p})`;
}
const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
function test(t, name, rest, a) {
  let not = false;
  if (rest.startsWith('not.')) { not = true; rest = rest.slice(4); }
  const dot = rest.indexOf('.'), op = rest.slice(0, dot), val = rest.slice(dot + 1), f = field(t, name);
  let sql;
  if (OPS[op]) sql = `${f.sql}${OPS[op]}${CAST[f.k](a.add(unquote(val)))}`;
  else if (op === 'is') { const w = { null: 'null', true: '1', false: '0' }[val.toLowerCase()]; if (!w) throw new Bad(400, 'PGRST100', `is.${val}`); sql = `${f.sql} is ${w}`; }
  else if (op === 'in') sql = `${f.sql} in (select ${CAST[f.k]('value')} from json_each(${a.add(JSON.stringify(parts(val.replace(/^\(|\)$/g, '')).map(unquote)))}))`;
  else if (op === 'like' || op === 'ilike') sql = like(f.sql, unquote(val), op === 'ilike', a);
  else throw new Bad(400, 'PGRST100', `filter ${op} is not supported`);
  return not ? `(not (${sql}))` : `(${sql})`;
}
/** or=(a.eq.1,and(b.gt.2,c.is.null)) */
function logic(t, kind, body, a) {
  const list = parts(body.replace(/^\(|\)$/g, '')).map((x) => {
    const g = x.match(/^(not\.)?(and|or)(\(.*\))$/s);
    if (g) return (g[1] ? 'not ' : '') + logic(t, g[2], g[3], a);
    const m = x.match(/^("(?:[^"\\]|\\.)*"|[^.]+)\.(.*)$/s);
    if (!m) throw new Bad(400, 'PGRST100', `cannot read filter ${x}`);
    return test(t, unquote(m[1]), m[2], a);
  });
  return `(${list.join(` ${kind} `) || '1'})`;
}
const WORDS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
function where(t, params, a) {
  const out = [];
  for (const [k, v] of params) {
    if (WORDS.has(k)) continue;
    if (k === 'or' || k === 'and') out.push(logic(t, k, v, a));
    else if (k === 'not.or' || k === 'not.and') out.push('not ' + logic(t, k.slice(4), v, a));
    else out.push(test(t, k, v, a));
  }
  return out;
}
function orderBy(t, p) {
  const s = p.get('order');
  if (!s) return '';
  // Pages of a date range sorted by something else: find the range by its index and sort that, instead of walking the whole table (rows read are counted).
  const range = Object.keys(META[t].c).some((c) => (META[t].c[c] === 'ts' || META[t].c[c] === 'date') && !s.startsWith(c) && p.getAll(c).some((v) => /^(gte?|eq)\./.test(v)));
  return ' order by ' + parts(s).map((x) => {
    const [name, ...mods] = x.split('.'), f = field(t, name), desc = mods.includes('desc');
    const nulls = mods.includes('nullsfirst') ? 'first' : mods.includes('nullslast') ? 'last' : desc ? 'first' : 'last';
    return `${range ? '+' : ''}${f.sql}${desc ? ' desc' : ''}${f.nn ? '' : ` nulls ${nulls}`}`;
  }).join(',');
}

/* ---------- rows as JSON text ---------- */
/** joins with || as a balanced tree: D1 allows only 100 levels */
const glue = (l) => l.length === 1 ? l[0] : `(${glue(l.slice(0, l.length >> 1))}||${glue(l.slice(l.length >> 1))})`;
const asJson = (sql, k) => k === 'json' ? `coalesce(${sql},'null')` : k === 'bool' ? `(case ${sql} when 1 then 'true' when 0 then 'false' else 'null' end)` : `json_quote(${sql})`;
function rowJson(t, sel, u) {
  const bits = [];
  for (const item of parts(sel || '*').map((x) => x.trim()).filter(Boolean)) {
    const emb = item.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?(?:!(\w+))?\s*\((.*)\)$/s);
    if (emb) { bits.push([emb[1] || emb[2], embed(t, emb[2], [emb[3], emb[4]].filter(Boolean), emb[5], u)]); continue; }
    if (item === '*') { for (const [n, k] of Object.entries(META[t].c)) bits.push([n, asJson(`${q(t)}.${q(n)}`, k)]); continue; }
    const m = item.match(/^(?:(\w+):)?(.+?)(?:::\w+)?$/s), f = field(t, m[2]);
    bits.push([m[1] || (m[2].includes('->') ? m[2].split(/->>?/).pop() : m[2]), asJson(f.sql, m[2].includes('->') && !m[2].includes('->>') ? 'json' : f.k)]);
  }
  if (!bits.length) return `'{}'`;
  return glue([...bits.map(([n, sql], i) => `'${i ? ',' : '{'}"${n}":'||${sql}`), `'}'`]);
}
function embed(t, target, hints, sel, u) {
  table(target);
  const hit = (f) => !hints.length || hints.every((h) => h === 'left' || h === 'inner' || h === f[0] || h === f[1]);
  const one = META[t].fk.filter((f) => f[2] === target && hit(f)), many = META[target].fk.filter((f) => f[2] === t && hit(f));
  if (one.length + many.length !== 1) throw new Bad(one.length + many.length ? 300 : 400, one.length + many.length ? 'PGRST201' : 'PGRST200', `Could not find one relationship between '${t}' and '${target}'`);
  const row = rowJson(target, sel, u), may = policy(target, 'S', u);
  if (one.length) return `coalesce((select ${row} from ${q(target)} where ${q(target)}.${q(one[0][3])}=${q(t)}.${q(one[0][1])} and ${may}),'null')`;
  return `coalesce((select '['||group_concat(${row},',')||']' from ${q(target)} where ${q(target)}.${q(many[0][1])}=${q(t)}.${q(many[0][3])} and ${may}),'[]')`;
}

/* ---------- the four verbs ---------- */
export function select(t, url, u, { count, head }) {
  table(t);
  const p = url.searchParams, list = [];
  const build = (what, tail) => { const a = new Args(); const w = [...where(t, p, a), policy(t, 'S', u)].join(' and '); return { sql: `select ${what} from ${q(t)} where ${w}${tail(a)}`, args: a.list }; };
  const offset = Math.max(0, parseInt(p.get('offset')) || 0), limit = Math.min(MAX, p.has('limit') ? Math.max(0, parseInt(p.get('limit')) || 0) : MAX);
  if (!head) list.push(build(`${rowJson(t, p.get('select'), u)} j`, (a) => `${orderBy(t, p)} limit ${limit} offset ${offset}`));
  if (count) list.push(build('count(*) n', () => ''));
  return { list, offset };
}

/** how a value from the JSON body `value` becomes a column */
export function incoming(name, k, src) {
  const at = `'$."${name}"'`, v = `json_extract(${src},${at})`;
  if (k === 'json') return `nullif(${src}->${at},'null')`;
  if (k === 'num') return `nullif(${v},'')`;
  if (k === 'bool') return `(case ${v} when 'true' then 1 when 'false' then 0 else ${v} end)`;
  return k === 'text' ? v : CAST[k](v);
}
/** the policy's check for a new row: column names are replaced by the values that are about to be written */
const checkOf = (t, e, val) => e.replace(new RegExp(`(?<![\\w.'])(?:${t}\\.)?(\\w+)\\b(?!\\.)`, 'g'), (m, c) => Object.hasOwn(META[t].c, c) ? val(c) ?? m : m);
const DENY = (t) => `'RLS:${t}'`;
const refuse = (cond, t, from) => `select case when exists(select 1 ${from ?? ''} where ${cond}) then json(${DENY(t)}) end`; // json() of a non-JSON text stops the whole batch

/** what the old triggers did on every update */
function extras(t, set, val) {
  const m = META[t];
  if (m.touch) set.set('updated_at', NOW);
  if (t === 'lots') { const n = val('quantity') ?? 'lots."quantity"'; set.set('emptied_at', `case when ${n}=0 and (lots."quantity">0 or lots."emptied_at" is null) then ${NOW} when ${n}>0 then null else ${val('emptied_at') ?? 'lots."emptied_at"'} end`); }
}

export function insert(t, url, u, body, { merge, ignore, sel, anyway }) {
  const m = table(t), given = url.searchParams.get('columns');
  let cols;
  const single = /^\s*\{/.test(body), src = single ? `(select ?1 value) jr` : 'json_each(?1) jr';
  if (given) cols = parts(given).map(unquote);
  else { const x = JSON.parse(body); cols = [...new Set((Array.isArray(x) ? x : [x]).flatMap(Object.keys))]; }
  cols.forEach((c) => { if (!Object.hasOwn(m.c, c)) throw new Bad(400, 'PGRST204', `Could not find the '${c}' column of '${t}' in the schema cache`); });
  const val = new Map(cols.map((c) => [c, incoming(c, m.c[c], 'jr.value')]));
  if (!u?.service) for (const c of m.uid) if (!val.has(c)) val.set(c, `'${u?.id}'`);
  const names = [...val.keys()], list = [], write = policy(t, 'IC', u);
  const checked = checkOf(t, write, (c) => val.get(c) ?? m.d[c] ?? 'null');
  list.push({ sql: refuse(`not coalesce(${checked},0)`, t, `from ${src}`), args: [body] });
  let conflict = '';
  if (merge || ignore) {
    const on = url.searchParams.get('on_conflict') ? parts(url.searchParams.get('on_conflict')).map(unquote) : m.pk;
    on.forEach((c) => column(t, c));
    const set = new Map(names.filter((c) => !on.includes(c)).map((c) => [c, `excluded.${q(c)}`]));
    if (merge && !u?.service) extras(t, set, (c) => set.has(c) ? `excluded.${q(c)}` : null);
    conflict = ` on conflict(${on.map(q)}) do ${merge && set.size ? 'update set ' + [...set].map(([c, v]) => `${q(c)}=${v}`).join(',') + (u?.service ? ` where (${[...set.keys()].map((c) => `${q(t)}.${q(c)}`)}) is not (${[...set.keys()].map((c) => `excluded.${q(c)}`)})` : '') : 'nothing'}`; // the copy leaves equal rows alone: writes are what the free plan counts
    if (merge && !anyway) list.push({ sql: refuse(`not coalesce(${policy(t, 'U', u)},0)`, t, `from ${q(t)} join ${src} on ${on.map((c) => `${q(t)}.${q(c)}=${val.get(c) ?? 'null'}`).join(' and ')}`), args: [body] });
  }
  const what = names.length ? `(${names.map(q)}) select ${[...val.values()]} from ${src} where 1` : ' default values';
  list.push({ sql: `insert into ${q(t)}${what}${conflict} returning ${rowJson(t, sel, u)} j`, args: names.length ? [body] : [] });
  return list;
}

export function update(t, url, u, body, { sel }) {
  const m = table(t), x = JSON.parse(body), cols = Object.keys(x);
  cols.forEach((c) => { if (!Object.hasOwn(m.c, c)) throw new Bad(400, 'PGRST204', `Could not find the '${c}' column of '${t}' in the schema cache`); });
  if (!cols.length) return [];
  const make = (pre) => { const a = new Args(); if (pre) a.add(body); const w = [...where(t, url.searchParams, a), policy(t, 'U', u), policy(t, 'S', u)].join(' and '); return { a, w }; };
  const val = (c) => cols.includes(c) ? incoming(c, m.c[c], '?1') : null, list = [];
  const check = checkOf(t, policy(t, 'UC', u), val);
  { const { a, w } = make(true); list.push({ sql: refuse(`${w} and ?1 is not null and not coalesce(${check},0)`, t, `from ${q(t)}`), args: a.list }); }
  const set = new Map(cols.map((c) => [c, val(c)])); extras(t, set, val);
  const { a, w } = make(true);
  list.push({ sql: `update ${q(t)} set ${[...set].map(([c, v]) => `${q(c)}=${v}`)} where ${w} returning ${rowJson(t, sel, u)} j`, args: a.list });
  return list;
}

export function remove(t, url, u, { sel }) {
  table(t);
  const a = new Args(), w = [...where(t, url.searchParams, a), policy(t, 'D', u), policy(t, 'S', u)].join(' and ');
  return [{ sql: `delete from ${q(t)} where ${w} returning ${rowJson(t, sel, u)} j`, args: a.list }];
}
