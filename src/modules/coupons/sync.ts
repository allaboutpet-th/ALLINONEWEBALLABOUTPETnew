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
const FP_KEY = 'aap:coupon:fp';
/** one tiny request: how many rows and when the newest changed — if it is the same as at the last download, nothing needs downloading */
async function fingerprint(): Promise<string> {
  const { data, count, error } = await supabase.from('coupon_records').select('updated_at', { count: 'exact' }).order('updated_at', { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return `${count ?? 0}|${(data?.[0] as { updated_at?: string } | undefined)?.updated_at ?? ''}`;
}

export async function pullShared(userId: string | null): Promise<'pulled' | 'uploaded' | 'empty'> {
  // Downloading every coupon row is the heaviest request of the app (megabytes): only do it when the shared data changed.
  const fp = await fingerprint();
  const db0 = await openLocal();
  let haveLocal = false;
  try { haveLocal = (await req(db0.transaction('datasets').objectStore('datasets').count())) > 0; } finally { db0.close(); }
  try { if (haveLocal && localStorage.getItem(FP_KEY) === fp) return 'pulled'; } catch { /* private mode: just download */ }
  const [db, remote] = await Promise.all([openLocal(), fetchRemote()]);
  try {
    if (remote.length) { await replaceLocal(db, remote); try { localStorage.setItem(FP_KEY, fp); } catch { /* ignore */ } return 'pulled'; }
    const local = await readLocal(db);
    if (local.length) { await pushRows(local, userId); return 'uploaded'; }
    return 'empty';
  } finally { db.close(); }
}

/** kinds whose files cover a whole range and are stored under the range's first day (a newer month-to-date file replaces them) */
const RANGE_KINDS = new Set(['voucher', 'discount', 'product', 'order']);
interface DS { key: string; kind: string; shopId: string; date: string; dateTo?: string }

type Op = { kind: 'put'; rec: Rec } | { kind: 'del'; store: string; key: string } | { kind: 'clear'; store: string };

/** Watches writes made by the coupon app (inside the iframe) and copies them to Supabase a moment later. */
export class Pusher {
  private ops = new Map<string, Op>();
  private timer: number | undefined;
  private busy = false;
  private ranges = new Map<string, DS>();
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
      if (store === 'datasets') {
        const d = value as unknown as DS;
        if (RANGE_KINDS.has(d.kind) && d.dateTo && d.dateTo > d.date) this.ranges.set(key, { key, kind: d.kind, shopId: d.shopId, date: d.date, dateTo: d.dateTo });
      }
    }
    this.onStatus('saving');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), 900);
  }

  /** A newer file for a range replaces older range files it fully covers (e.g. 1–13 Dec replaces an earlier 5–10 Dec file), so nothing is counted twice. */
  private async supersede(n: DS) {
    const db = await openLocal();
    const gone: string[] = [], goneImports: string[] = [];
    try {
      const tx = db.transaction(['datasets', 'imports'], 'readwrite');
      const ds = tx.objectStore('datasets'), im = tx.objectStore('imports');
      const found = await req(ds.index('kindDate').getAll(IDBKeyRange.bound([n.kind, n.date], [n.kind, n.dateTo ?? n.date]))) as DS[];
      for (const o of found) {
        if (o.key === n.key || o.shopId !== n.shopId || !o.dateTo || o.dateTo <= o.date || o.dateTo > (n.dateTo ?? '')) continue;
        ds.delete(o.key); gone.push(o.key);
      }
      for (const i of await req(im.getAll()) as { id: string; datasetKey: string }[]) if (gone.includes(i.datasetKey)) { im.delete(i.id); goneImports.push(i.id); }
      await done(tx);
    } finally { db.close(); }
    for (const k of gone) await supabase.from('coupon_records').delete().eq('store', 'datasets').eq('key', k);
    for (const k of goneImports) await supabase.from('coupon_records').delete().eq('store', 'imports').eq('key', k);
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
      const ranges = [...this.ranges.values()]; this.ranges.clear();
      for (const r of ranges) await this.supersede(r);
      this.onStatus(this.ops.size ? 'saving' : 'saved');
    } catch (e) {
      for (const op of batch) { const k = op.kind === 'put' ? `${op.rec.store}|${op.rec.key}` : op.kind === 'del' ? `${op.store}|${op.key}` : `${op.store}|*`; if (!this.ops.has(k)) this.ops.set(k, op); }
      this.onStatus('error', e instanceof Error ? e.message : String(e));
    } finally { this.busy = false; }
  }
}
