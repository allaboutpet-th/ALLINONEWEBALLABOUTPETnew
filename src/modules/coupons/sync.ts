import { supabase } from '@/lib/supabase';

/**
 * Keeps the coupon app's browser database ("voucher-ledger" in IndexedDB) in step with our Supabase table `coupon_records`,
 * so everyone sees the same coupon data while it stays separate from the shop's own tables.
 */
export const DB_NAME = 'voucher-ledger';
const STORES: Record<string, string> = { shops: 'id', datasets: 'key', imports: 'id', budgets: 'id', meta: 'key' };
export interface Rec { store: string; key: string; value: unknown }

const req = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
const done = (t: IDBTransaction) => new Promise<void>((ok, bad) => { t.oncomplete = () => ok(); t.onerror = () => bad(t.error); t.onabort = () => bad(t.error); });

/** same schema as the coupon app creates, so whichever opens it first is fine */
function openLocal(): Promise<IDBDatabase> {
  return new Promise((ok, bad) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('shops', { keyPath: 'id' });
      db.createObjectStore('datasets', { keyPath: 'key' }).createIndex('kindDate', ['kind', 'date']);
      db.createObjectStore('imports', { keyPath: 'id' }).createIndex('importedAt', 'importedAt');
      db.createObjectStore('budgets', { keyPath: 'id' });
      db.createObjectStore('meta', { keyPath: 'key' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => bad(r.error);
  });
}

async function readLocal(db: IDBDatabase): Promise<Rec[]> {
  const out: Rec[] = [];
  for (const [store, path] of Object.entries(STORES)) {
    for (const value of await req(db.transaction(store).objectStore(store).getAll()) as Record<string, unknown>[]) out.push({ store, key: String(value[path]), value });
  }
  return out;
}

async function replaceLocal(db: IDBDatabase, rows: Rec[]) {
  const tx = db.transaction(Object.keys(STORES), 'readwrite');
  for (const s of Object.keys(STORES)) tx.objectStore(s).clear();
  for (const r of rows) if (STORES[r.store]) tx.objectStore(r.store).put(r.value);
  await done(tx);
}

async function fetchRemote(): Promise<Rec[]> {
  const out: Rec[] = [];
  for (let from = 0; ; from += 200) {
    const { data, error } = await supabase.from('coupon_records').select('store, key, value').order('store').order('key').range(from, from + 199);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Rec[]));
    if ((data?.length ?? 0) < 200) break;
  }
  return out;
}

/** upsert in chunks small enough for one request */
async function pushRows(rows: Rec[], userId: string | null) {
  let chunk: Rec[] = [], size = 0;
  const send = async () => {
    if (!chunk.length) return;
    const { error } = await supabase.from('coupon_records').upsert(chunk.map((r) => ({ ...r, updated_by: userId, updated_at: new Date().toISOString() })), { onConflict: 'store,key' });
    if (error) throw new Error(error.message);
    chunk = []; size = 0;
  };
  for (const r of rows) {
    const n = JSON.stringify(r.value).length;
    if (size + n > 1_500_000 || chunk.length >= 100) await send();
    chunk.push(r); size += n;
  }
  await send();
}

/** Before the coupon app opens: make this browser's copy equal the shared one (or, the very first time, upload what is here). */
export async function pullShared(userId: string | null): Promise<'pulled' | 'uploaded' | 'empty'> {
  const [db, remote] = await Promise.all([openLocal(), fetchRemote()]);
  try {
    if (remote.length) { await replaceLocal(db, remote); return 'pulled'; }
    const local = await readLocal(db);
    if (local.length) { await pushRows(local, userId); return 'uploaded'; }
    return 'empty';
  } finally { db.close(); }
}

type Op = { kind: 'put'; rec: Rec } | { kind: 'del'; store: string; key: string } | { kind: 'clear'; store: string };

/** Watches writes made by the coupon app (inside the iframe) and copies them to Supabase a moment later. */
export class Pusher {
  private ops = new Map<string, Op>();
  private timer: number | undefined;
  private busy = false;
  constructor(private userId: string | null, private onStatus: (s: 'idle' | 'saving' | 'saved' | 'error', msg?: string) => void) {}

  attach(frame: Window) {
    const w = frame as unknown as { IDBObjectStore: { prototype: Record<string, unknown> }; IDBKeyRange: unknown };
    const proto = w.IDBObjectStore.prototype as Record<string, (...a: unknown[]) => unknown> & { __vl?: boolean };
    if (proto.__vl) return;
    proto.__vl = true;
    const hook = (st: IDBObjectStore, m: string, a: unknown[]) => this.note(m, st, a);
    for (const m of ['put', 'add', 'delete', 'clear'] as const) {
      const orig = proto[m];
      proto[m] = function (this: IDBObjectStore, ...a: unknown[]) {
        const r = orig.apply(this, a);
        try { if (this.transaction.db.name === DB_NAME && STORES[this.name]) hook(this, m, a); } catch { /* never break the app */ }
        return r;
      };
    }
  }

  private note(m: string, st: IDBObjectStore, a: unknown[]) {
    const store = st.name;
    if (m === 'clear') { for (const k of [...this.ops.keys()]) if (k.startsWith(`${store}|`)) this.ops.delete(k); this.ops.set(`${store}|*`, { kind: 'clear', store }); }
    else if (m === 'delete') {
      const k = a[0];
      if (typeof k === 'string' || typeof k === 'number') this.ops.set(`${store}|${k}`, { kind: 'del', store, key: String(k) });
    } else {
      const value = JSON.parse(JSON.stringify(a[0])) as Record<string, unknown>;
      const key = String(a[1] ?? value[STORES[store]]);
      this.ops.set(`${store}|${key}`, { kind: 'put', rec: { store, key, value } });
    }
    this.onStatus('saving');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), 900);
  }

  async flush() {
    if (this.busy) { this.timer = window.setTimeout(() => void this.flush(), 500); return; }
    const batch = [...this.ops.values()]; this.ops.clear();
    if (!batch.length) return;
    this.busy = true;
    try {
      const puts: Rec[] = [];
      for (const op of batch) {
        if (op.kind === 'clear') { const { error } = await supabase.from('coupon_records').delete().eq('store', op.store); if (error) throw new Error(error.message); }
        else if (op.kind === 'del') { const { error } = await supabase.from('coupon_records').delete().eq('store', op.store).eq('key', op.key); if (error) throw new Error(error.message); }
        else puts.push(op.rec);
      }
      await pushRows(puts, this.userId);
      this.onStatus(this.ops.size ? 'saving' : 'saved');
    } catch (e) {
      for (const op of batch) { const k = op.kind === 'put' ? `${op.rec.store}|${op.rec.key}` : op.kind === 'del' ? `${op.store}|${op.key}` : `${op.store}|*`; if (!this.ops.has(k)) this.ops.set(k, op); }
      this.onStatus('error', e instanceof Error ? e.message : String(e));
    } finally { this.busy = false; }
  }
}
