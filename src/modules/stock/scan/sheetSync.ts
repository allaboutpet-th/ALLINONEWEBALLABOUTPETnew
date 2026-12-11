import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { SItem } from '../data';
import { IN_CHANNELS, OUT_CHANNELS, type Channel } from './channels';
import {
  applyParts, cancelMove, CANCEL, scanActivity, loadSheetUrls, postSheet, pullSheetCancels, putIn, takeOut, tsTag,
  type Mode, type Part, type SheetCancelled, type SheetSync, type StockRow,
} from './scanDb';

/**
 * Keeps the web and the Google Sheets in step while the stock page is open, once a minute:
 *  1. rows cancelled in the scan sheets → cancel the same scans here (pullSheetCancels)
 *  2. rows scanned in the scan sheets themselves → the same stock change here (pullSheetScans)
 *  3. every 5 minutes, when web stock changed → write it over the stock file (pushStock)
 * Only one open device does this at a time (a lock row in app_settings), so nothing is applied twice.
 */

/** Window event: scans cancelled from the sheet, so open counters show those lines as cancelled. */
export const SHEET_CANCEL = 'aap:sheet-cancel';

const clean = (x: string) => x.replace(/[\s.]/g, '').toLowerCase();
const nz = (c: string) => (/^\d+$/.test(c) ? c.replace(/^0+(?=\d)/, '') : c);
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const device = (() => { let id = ls.get('aap:device'); if (!id) { id = Math.random().toString(36).slice(2); ls.set('aap:device', id); } return id; })();

/** One device at a time: hold the lock for 3 minutes, renewed each cycle. A lock that cannot be written (no permission) is not enforced. */
async function tryLock(): Promise<boolean> {
  const key = 'sheet_sync_lock', now = Date.now();
  const { data, error } = await supabase.from('app_settings').select('value').eq('key', key).maybeSingle();
  if (error) return true;
  try { const v = JSON.parse((data as { value: string } | null)?.value || '{}') as { id?: string; at?: number }; if (v.id && v.id !== device && now - (v.at ?? 0) < 180000) return false; } catch { /* bad value: take it */ }
  const w = await supabase.from('app_settings').upsert({ key, value: JSON.stringify({ id: device, at: now }), updated_at: new Date().toISOString() });
  if (w.error) return true;
  const { data: back } = await supabase.from('app_settings').select('value').eq('key', key).maybeSingle();
  try { return (JSON.parse((back as { value: string } | null)?.value || '{}') as { id?: string }).id === device; } catch { return true; }
}

/** Sheet scans are taken only from this moment on (set the first time), so scans the stock already reflects are not applied again. */
async function scansSince(): Promise<number> {
  const key = 'sheet_scans_since';
  const { data } = await supabase.from('app_settings').select('value').eq('key', key).maybeSingle();
  const v = Number((data as { value: string } | null)?.value);
  if (v > 0) return v;
  const now = Date.now();
  await supabase.from('app_settings').upsert({ key, value: String(now), updated_at: new Date().toISOString() });
  const local = Number(ls.get('aap:sheet-scans-since'));
  if (local > 0) return local;
  ls.set('aap:sheet-scans-since', String(now));
  return now;
}

interface SheetScan { ts: number; branch: string; sku: string; ch: string; qty: number; unit: number; lot: string; user: string; counter: string }
export interface Applied { productId: string; mode: Mode; parts: Part[]; sign: 1 | -1 }

/** Scans made in the scan sheets → the same stock change on the web. Tagged #ts, so each sheet row is applied once; a quantity changed in the sheet is followed. */
async function pullSheetScans(urls: { out: string; in: string }, items: SItem[], branches: { id: string; name: string }[], userId: string | null) {
  const code = new Map<string, SItem>();
  for (const i of items) for (const c of [i.barcode, i.sku]) { const k = (c || '').trim(); if (k) { code.set(k, i); if (!code.has(nz(k))) code.set(nz(k), i); } }
  const since = await scansSince();
  const applied: Applied[] = [];
  const status: Partial<Record<Mode, { ok: boolean; msg: string; rows?: number; applied?: number; skipped?: number }>> = {};
  for (const m of ['out', 'in'] as const) {
    const url = urls[m].trim();
    if (!url) continue;
    let rows: SheetScan[];
    try {
      const r = await postSheet(url, { act: 'sheetScans', since }) as unknown as { rows?: SheetScan[] };
      if (!r.rows) { status[m] = { ok: false, msg: 'โค้ด Apps Script ยังเก่า (ต้อง v11)' }; continue; }
      rows = r.rows;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      status[m] = { ok: false, msg: /ไม่พบชีตยิงของสาขา ""/.test(msg) ? 'โค้ด Apps Script ยังเก่า (ต้อง v11)' : msg || 'ติดต่อชีตไม่ได้' };
      continue;
    }
    let done = 0, skipped = 0;
    const chans = m === 'out' ? OUT_CHANNELS : IN_CHANNELS, type = m === 'out' ? 'withdraw' : 'receive';
    for (const r of rows) {
      const item = code.get(r.sku) ?? code.get(nz(r.sku));
      const b = branches.find((x) => clean(x.name) === clean(r.branch));
      if (!item || !b || r.qty <= 0) { skipped++; continue; }
      const { data, error } = await supabase.from('stock_movements').select('id, quantity, reason')
        .eq('product_id', item.id).eq('branch_id', b.id).eq('movement_type', type).like('reason', `%${tsTag(r.ts)}%`);
      if (error) { status[m] = { ok: false, msg: `ค้นในเว็บไม่สำเร็จ: ${error.message}` }; break; }
      const mine = (data ?? []) as { id: string; quantity: number; reason: string | null }[];
      const live = mine.filter((x) => !(x.reason ?? '').startsWith(`${CANCEL}(`));
      const have = live.reduce((s, x) => s + x.quantity, 0);
      if (have === r.qty || (have === 0 && mine.length)) continue; // already applied / cancelled on the web
      const ch: Channel = chans.find((c) => clean(c.name) === clean(r.ch)) ?? { name: r.ch || '-', bg: '#9CA3AF', fg: '#FFFFFF', price: 'store', wt: m === 'out' ? 'storefront' : undefined };
      const lot = /เก่า/.test(r.lot) ? 'เก่า' : 'ใหม่';
      const opts = { ts: r.ts, who: r.user, counter: r.counter, sheet: true, unit: m === 'out' && r.unit ? r.unit : undefined };
      let add = r.qty - have;
      if (add < 0) { // fewer in the sheet now: cancel what was applied, then apply the new quantity
        for (const x of live) { const c = await cancelMove(x.id, `${r.user} (แก้จำนวนในชีต)`); if (c?.lotId) applied.push({ productId: c.productId, mode: c.mode, parts: [{ lotId: c.lotId, take: c.qty, moveId: null }], sign: -1 }); }
        add = r.qty;
      }
      const parts = m === 'out' ? await takeOut(item, b.id, add, ch, lot, userId, opts) : await putIn(item, b.id, add, ch, lot, userId, opts);
      applied.push({ productId: item.id, mode: m, parts, sign: 1 });
      done++;
    }
    status[m] ??= { ok: true, msg: '', rows: rows.length, applied: done, skipped };
  }
  return { applied, status };
}

/** Fresh counts from the database (not this screen's copy, which another device may have changed). */
async function freshCounts(): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('lots').select('product_id, branch_id, quantity').eq('is_active', true).order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const l of (data ?? []) as { product_id: string; branch_id: string; quantity: number }[]) {
      const m = out.get(l.product_id) ?? new Map<string, number>();
      m.set(l.branch_id, (m.get(l.branch_id) ?? 0) + Number(l.quantity || 0));
      out.set(l.product_id, m);
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

const PUSH_KEY = 'aap:stock-push';
/** Write web stock over the stock file when it changed since this device last did (Apps Script v8+). */
async function pushStock(urls: { out: string; in: string }, items: SItem[], branches: { id: string; name: string }[]) {
  const url = (urls.out || urls.in).trim();
  if (!url) return null;
  const counts = await freshCounts();
  const rows: StockRow[] = items.filter((i) => i.sku || i.barcode).map((i) => ({
    sku: i.sku || i.barcode, alt: i.sku && i.barcode && i.barcode !== i.sku ? i.barcode : '',
    qty: Object.fromEntries(branches.map((b) => [b.name, counts.get(i.id)?.get(b.id) ?? 0])),
  }));
  const body = JSON.stringify(rows);
  let h = 0; for (let k = 0; k < body.length; k++) h = (h * 31 + body.charCodeAt(k)) | 0;
  if (ls.get(PUSH_KEY) === String(h)) return { at: Date.now(), changed: 0, skipped: true };
  const r = await postSheet(url, { act: 'syncStock', rows });
  ls.set(PUSH_KEY, String(h));
  return { at: Date.now(), changed: r.changed ?? 0, skipped: false };
}

/** What the last sync did, for the line under the scan history. */
export interface SyncState {
  at: number; checking?: boolean; error?: string; waiting?: boolean;
  status: Partial<Record<Mode, SheetSync>>;
  scans?: Partial<Record<Mode, { ok: boolean; msg: string; rows?: number; applied?: number; skipped?: number }>>;
  push?: { at: number; changed: number; skipped: boolean } | null; pushError?: string;
  /** Goes up whenever something changed, so lists reload. */
  bump: number;
}
export const SheetSyncCtx = createContext<{ sync: SyncState | null; checkNow: () => void }>({ sync: null, checkNow: () => {} });
export const useSheetSyncState = () => useContext(SheetSyncCtx);

/** Runs the sync while `on` (stock page open, real data). */
export function useSheetSync(on: boolean, items: SItem[], branches: { id: string; name: string }[], mutate: (fn: (it: SItem[]) => SItem[]) => void, userId: string | null) {
  const [sync, setSync] = useState<SyncState | null>(null);
  const ref = useRef({ items, branches, mutate, userId });
  ref.current = { items, branches, mutate, userId };
  const busy = useRef(false), lastPush = useRef(0), run = useRef<(force?: boolean) => void>(() => {});

  useEffect(() => {
    if (!on) return;
    run.current = async (force = false) => {
      if (busy.current || document.hidden) return;
      // Scanning comes first: while someone is scanning, wait (try again in 10 s) so the background check never competes with scans.
      if (!force && Date.now() - scanActivity.at < 20000) { window.setTimeout(() => run.current(), 10000); return; }
      const { items: it, branches: br, mutate: mu, userId: uid } = ref.current;
      if (!it.length) return;
      busy.current = true;
      setSync((o) => ({ at: o?.at ?? 0, status: o?.status ?? {}, scans: o?.scans, push: o?.push, bump: o?.bump ?? 0, checking: true }));
      try {
        const urls = await loadSheetUrls();
        if (!urls.out.trim() && !urls.in.trim()) { setSync((o) => ({ at: Date.now(), status: {}, bump: o?.bump ?? 0 })); return; }
        if (!(await tryLock())) { setSync((o) => ({ ...(o ?? { status: {}, bump: 0 }), at: Date.now(), checking: false, waiting: true, error: undefined })); return; }
        const cancels = await pullSheetCancels(urls, it, br);
        const scans = await pullSheetScans(urls, it, br, uid);
        const changes: SheetCancelled[] = cancels.changes;
        if (changes.length || scans.applied.length) {
          mu((list) => {
            let acc = changes.reduce((a, c) => (c.lotId ? applyParts(a, c.productId, c.mode, [{ lotId: c.lotId, take: c.qty }], -1) : a), list);
            for (const x of scans.applied) acc = applyParts(acc, x.productId, x.mode, x.parts, x.sign);
            return acc;
          });
          if (changes.length) window.dispatchEvent(new CustomEvent(SHEET_CANCEL, { detail: changes }));
        }
        let push: SyncState['push'] = null, pushError = '';
        if (Date.now() - lastPush.current > 5 * 60000 || changes.length || scans.applied.length) {
          try { push = await pushStock(urls, ref.current.items, br); lastPush.current = Date.now(); } catch (e) { pushError = e instanceof Error ? e.message : 'ส่งยอดไม่สำเร็จ'; }
        }
        setSync((o) => ({
          at: Date.now(), status: cancels.status, scans: scans.status, push: push ?? o?.push ?? null, pushError,
          bump: (o?.bump ?? 0) + changes.length + scans.applied.length, checking: false,
        }));
      } catch (e) {
        setSync((o) => ({ ...(o ?? { status: {}, bump: 0 }), at: Date.now(), checking: false, error: e instanceof Error ? e.message : 'ซิงก์ชีตไม่สำเร็จ' }));
      } finally { busy.current = false; }
    };
    const first = window.setTimeout(() => run.current(), 3000), every = window.setInterval(() => run.current(), 60000);
    const onShow = () => { if (!document.hidden) run.current(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { window.clearTimeout(first); window.clearInterval(every); document.removeEventListener('visibilitychange', onShow); };
  }, [on]);

  const checkNow = useCallback(() => run.current(true), []);
  return { sync, checkNow };
}

/**
 * Write the database's stock over the stock file right now, from anywhere (no stock page needed): every product,
 * every branch. Used after ล้างสต๊อก so the sheet goes to 0 too. Needs the stock-page sheet link and Apps Script v8+.
 */
export async function pushStockNow(branches: { id: string; name: string }[]): Promise<{ ok: boolean; msg: string }> {
  const urls = await loadSheetUrls();
  const url = (urls.out || urls.in).trim();
  if (!url) return { ok: false, msg: 'ยังไม่ได้เชื่อมชีต (หน้า ยิงสินค้า → ⚙)' };
  const products: { id: string; sku: string | null; barcode: string | null }[] = [];
  for (let k = 0; ; k += 1000) {
    const { data, error } = await supabase.from('products').select('id, sku, barcode').neq('status', 'inactive').order('id').range(k, k + 999);
    if (error) return { ok: false, msg: error.message };
    products.push(...((data ?? []) as typeof products));
    if (!data || data.length < 1000) break;
  }
  const counts = await freshCounts();
  const rows: StockRow[] = products.filter((p) => p.sku || p.barcode).map((p) => ({
    sku: (p.sku || p.barcode)!, alt: p.sku && p.barcode && p.barcode !== p.sku ? p.barcode : '',
    qty: Object.fromEntries(branches.map((b) => [b.name, counts.get(p.id)?.get(b.id) ?? 0])),
  }));
  try {
    const r = await postSheet(url, { act: 'syncStock', rows });
    ls.set(PUSH_KEY, '');
    return { ok: true, msg: `ไฟล์สต๊อกอัปเดตแล้ว ${r.updated ?? 0} สินค้า (เปลี่ยน ${r.changed ?? 0} ช่อง)` };
  } catch (e) { return { ok: false, msg: e instanceof Error ? e.message : 'ส่งยอดไม่สำเร็จ' }; }
}
