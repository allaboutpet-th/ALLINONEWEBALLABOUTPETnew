/* The Postgres functions the web calls, one by one. */
import { Bad, access } from './rest.js';
import META from './meta.js';
import { announce, forget, write } from './worker.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%f+00:00','now')";
const audit = (u, t, id, action, before, after) => ({ sql: 'insert into audit_logs (actor_id, table_name, record_id, action, old_value, new_value) values (?, ?, ?, ?, ?, ?) returning id', args: [u.id, t, id ?? null, action, before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after)] });
const admin = (u) => { if (access(u, 'user_management') !== 'full') throw new Bad(400, 'P0001', 'Not authorized'); };
const need = (ok, m) => { if (!ok) throw new Bad(400, 'P0001', m); };
/** `a || b` for objects: the keys of b replace those of a, one level deep */
const merge = (col, p) => `(select json_group_object(key, json(v)) from (select key, ${col} -> fullkey v from json_each(${col}) where key not in (select key from json_each(${p})) union all select key, ${p} -> fullkey from json_each(${p})))`;
const number = (prefix, name) => async (env) => {
  const r = await env.DB.prepare('insert into _seq (name, n) values (?, 1) on conflict(name) do update set n = n + 1 returning n').bind(name).first();
  return `${prefix}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(r.n % 10000).padStart(4, '0')}`;
};
async function patch(env, ctx, u, a, light) {
  need(access(u, 'stock') === 'full', 'Not authorized');
  const obj = (v) => JSON.stringify(v && typeof v === 'object' ? v : {}), cols = Object.entries(META.picklist_rounds.c);
  const row = (c) => `'{'||${c.map(([n, k]) => `'"${n}":'||${k === 'json' ? `coalesce("${n}",'null')` : `json_quote("${n}")`}`).join(`||','||`)}||'}'`;
  const [r] = await write(env, u, [{ sql: `update picklist_rounds set picked = ${merge('picked', '?2')}, packed = ${merge('packed', '?3')}, meta = ${merge('meta', '?4')}, status = coalesce(?5, status), updated_at = ${NOW} where id = ?1
    returning ${row(cols)} j, ${row(cols.filter(([n]) => ['id', 'picked', 'packed', 'meta', 'status', 'updated_at'].includes(n)))} s`, args: [a.p_id, obj(a.p_picked), obj(a.p_packed), obj(a.p_meta), a.p_status ?? null] }]);
  announce(env, ctx, 'picklist_rounds', 'UPDATE', r.results.map((x) => x.j));
  return { raw: r.results.length ? (light ? r.results[0].s : r.results[0].j) : 'null' };
}

const F = {
  log_audit: async (env, u, a) => {
    const v = (x) => x ?? null;
    return (await write(env, null, [audit(u, a.p_table_name, a.p_record_id, a.p_action, v(a.p_old_value), v(a.p_new_value))]))[0].results[0].id;
  },
  purge_activity_log: async (env, u, a) => {
    need(u.roles.some((r) => ['owner', 'super_admin', 'admin'].includes(r)), 'not allowed');
    const before = new Date(a.p_before);
    need(before < Date.now() - 7 * 864e5, 'keep at least the last 7 days');
    return (await write(env, null, [{ sql: `delete from audit_logs where created_at < strftime('%Y-%m-%dT%H:%M:%f+00:00', ?)`, args: [before.toISOString()] }]))[0].meta.changes;
  },
  ensure_default_lot_for_product: async (env, u, a) => {
    need(access(u, 'stock') === 'full', 'Not authorized');
    await write(env, u, [{ sql: "insert into lots (product_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, is_active) select ?1, b.id, 'DEFAULT', 'new', 0, 0, 0, 1 from branches b where (b.id = ?2 or (?2 is null and b.is_active = 1)) and not exists (select 1 from lots l where l.product_id = ?1 and l.branch_id = b.id and l.is_active = 1)", args: [a.p_product_id, a.p_branch_id ?? null] }]);
    return null;
  },
  create_partner_bill_from_stock: async (env, u, a) => {
    need(access(u, 'stock') === 'full', 'Not authorized'); need(a.p_quantity >= 1, 'Invalid quantity');
    const c = ['partner_id', 'product_id', 'product_name', 'product_image_url', 'lot_label', 'quantity', 'unit_price', 'total_amount', 'branch_id', 'withdraw_type', 'discount_type', 'discount_value', 'stock_movement_id', ...(a.p_sku !== undefined && META.partner_bills.c.sku ? ['sku'] : [])];
    return (await write(env, u, [{ sql: `insert into partner_bills (partner, ${c}) values ('other', ${c.map((_, i) => '?' + (i + 1))}) returning id`, args: c.map((n) => a['p_' + n] ?? null) }]))[0].results[0].id;
  },
  generate_online_order_number: number('ON', 'online_order_seq'), generate_po_number: number('PO', 'po_seq'), generate_pr_number: number('PR', 'pr_seq'),
  set_user_roles: async (env, u, a) => {
    admin(u);
    const keys = JSON.stringify(a.p_role_keys ?? []);
    await write(env, u, [{ sql: 'delete from user_roles where user_id = ?', args: [a.p_user_id] },
      { sql: 'insert into user_roles (user_id, role_id) select ?1, id from roles where key in (select value from json_each(?2))', args: [a.p_user_id, keys] },
      { sql: "update profiles set status = 'active' where id = ?1 and status = 'pending' and ?2 <> '[]'", args: [a.p_user_id, keys] }, audit(u, 'user_roles', a.p_user_id, 'update', null, { role_keys: a.p_role_keys })]);
    forget(); return null;
  },
  set_user_status: async (env, u, a) => {
    admin(u); need(['active', 'inactive'].includes(a.p_status), 'Invalid status');
    const old = await env.DB.prepare('select status from profiles where id = ?').bind(a.p_user_id).first('status');
    await write(env, u, [{ sql: 'update profiles set status = ? where id = ?', args: [a.p_status, a.p_user_id] }, audit(u, 'profiles', a.p_user_id, 'update', { status: old }, { status: a.p_status })]);
    forget(); return null;
  },
  snapshot_stock_value: async (env, u, a) => {
    const day = a.p_date ?? new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10), b = a.p_branch_id ?? null;
    await write(env, null, [...(b ? [] : [{ sql: 'delete from stock_value_snapshots where branch_id is null and snapshot_date = ?', args: [day] }]),
      { sql: `insert into stock_value_snapshots (branch_id, snapshot_date, total_value, total_quantity, lot_count) select ?1, ?2, coalesce(sum(quantity * cost_price), 0), coalesce(sum(quantity), 0), count(*) from lots where is_active = 1 and (?1 is null or branch_id = ?1)
        on conflict(branch_id, snapshot_date) do update set total_value = excluded.total_value, total_quantity = excluded.total_quantity, lot_count = excluded.lot_count, created_at = ${NOW}`, args: [b, day] }]);
    return null;
  },
  storage_usage: async (env) => {
    const r = await env.DB.batch([env.DB.prepare('select min(created_at) a from stock_movements'), env.DB.prepare('select min(created_at) a from picklist_rounds')]);
    const oldest = r.map((x) => x.results[0].a).filter(Boolean).sort()[0] ?? new Date().toISOString();
    return { db_bytes: r[0].meta.size_after ?? 0, tables: [], oldest };
  },
};

export async function rpc(req, env, ctx, name, u, { json, text }) {
  if (!Object.hasOwn(F, name) && !name.startsWith('picklist_patch')) throw new Bad(404, 'PGRST202', `Could not find the function public.${name} in the schema cache`);
  if (!u?.active) throw new Bad(403, '42501', `permission denied for function ${name}`);
  const a = await req.json().catch(() => ({}));
  if (name === 'picklist_patch' || name === 'picklist_patch_light') return text((await patch(env, ctx, u, a, name.endsWith('light'))).raw);
  const v = await F[name](env, u, a);
  return v === null ? text(null, 204) : json(v);
}
