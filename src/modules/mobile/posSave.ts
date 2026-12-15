import { supabase } from '@/lib/supabase';
import { saveSalesRecord } from '@/modules/sales/saveSalesRecord';
import type { SalesRecord } from '@/lib/types';
import type { PosFile } from './posImport';

/**
 * Saving a storefront POS file:
 *  1) the day's sales record of the branch (หน้าร้าน = net of the file, จำนวนบิล = bills; LINE amounts kept)
 *  2) the coupon web's "ยอดขายหน้าร้าน" (coupon_records, same dataset/import shape the coupon web writes itself)
 *  3) an undo note, so a file saved on the wrong day / branch can be taken back exactly.
 */
type Json = Record<string, unknown>;
export interface PosDayUndo {
  date: string; amount: number; bills: number;
  saleId: string | null; prevSale: SalesRecord | null;
  datasetKey: string; prevDataset: Json | null; prevImports: Json[]; importId: string;
}
/** one file (one day, or a range split into days) — taken back as a whole */
export interface PosUndo {
  id: string; at: number; by: string; fileName: string;
  branchId: string; branchName: string; from: string; to: string; amount: number; bills: number; days: PosDayUndo[];
}
const UNDO = 'posimport:';
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
/** coupon web's branch id / loose name match (f4 / jh in its code) */
const brId = (name: string) => 'br-' + name.trim().toLowerCase().replace(/\s+/g, '-');
export const loose = (s: string) => s.toLowerCase().replace(/[ัิ-ฺ็-๎\s.\-_]/g, '');

async function getRec(store: string, key: string): Promise<Json | null> {
  const { data, error } = await supabase.from('coupon_records').select('value').eq('store', store).eq('key', key).maybeSingle();
  if (error) throw new Error(`เว็บคุมคูปอง: ${error.message}`);
  return (data as { value: Json } | null)?.value ?? null;
}
async function putRecs(rows: { store: string; key: string; value: unknown }[], userId: string | null) {
  if (!rows.length) return;
  const { error } = await supabase.from('coupon_records').upsert(rows.map((r) => ({ ...r, updated_by: userId, updated_at: new Date().toISOString() })), { onConflict: 'store,key' });
  if (error) throw new Error(`เว็บคุมคูปอง: ${error.message}`);
}
async function delRec(store: string, key: string) {
  const { error } = await supabase.from('coupon_records').delete().eq('store', store).eq('key', key);
  if (error) throw new Error(`เว็บคุมคูปอง: ${error.message}`);
}

/** The coupon web's branch for this file (created the same way the coupon web does when it is new). */
async function couponBranch(name: string, p: PosFile, userId: string | null): Promise<string> {
  const rec = await getRec('meta', 'settings');
  const settings = ((rec?.value as Json | undefined) ?? {}) as Json;
  const list = ((settings.branches as { id: string; name: string }[] | undefined) ?? []);
  const id = brId(name);
  const hit = list.find((b) => b.id === id || b.name.trim() === name.trim()) ?? list.find((b) => loose(b.name) === loose(name));
  if (hit) return hit.id;
  const branches = [...list, { id, name, colorSlot: (list.length + 3) % 8, system: p.summary.system, ...(p.summary.branchLabel ? { label: p.summary.branchLabel } : {}) }];
  await putRecs([{ store: 'meta', key: 'settings', value: { key: 'settings', value: { ...settings, branches } } }], userId);
  return id;
}

async function saveDay(p: PosFile, date: string, shopId: string, o: { branchId: string; userId: string }): Promise<PosDayUndo> {
  // 1) sales record
  const { data: ex } = await supabase.from('sales_records').select('*').eq('branch_id', o.branchId).eq('date', date).maybeSingle();
  const prev = (ex as SalesRecord | null) ?? null;
  let target = Number(prev?.target_amount) || 0;
  if (!prev) {
    const { data: t } = await supabase.from('sales_records').select('target_amount').eq('branch_id', o.branchId).order('date', { ascending: false }).limit(1).maybeSingle();
    target = Number((t as { target_amount: number } | null)?.target_amount) || 0;
  }
  const line = Number(prev?.amount_line_branch) || 0, oa = Number(prev?.amount_line_oa) || 0;
  const net = Math.round(p.summary.net * 100) / 100;
  await saveSalesRecord({
    branch_id: o.branchId, date, total_amount: net + line + oa, bill_count: p.summary.bills,
    amount_storefront: net, amount_line_branch: line, amount_line_oa: oa, target_amount: target,
    note: prev?.note || `นำเข้าไฟล์ ${p.fileName}`, updated_by: o.userId, ...(prev ? {} : { created_by: o.userId }),
  }, prev);
  const { data: now } = await supabase.from('sales_records').select('id').eq('branch_id', o.branchId).eq('date', date).maybeSingle();

  // 2) coupon web (one store dataset per day, like the coupon web keeps them)
  const datasetKey = `store|${shopId}|${date}`;
  const prevDataset = await getRec('datasets', datasetKey);
  const { data: oldImp, error: e1 } = await supabase.from('coupon_records').select('key, value').eq('store', 'imports').filter('value->>datasetKey', 'eq', datasetKey);
  if (e1) throw new Error(`เว็บคุมคูปอง: ${e1.message}`);
  const prevImports = ((oldImp ?? []) as { value: Json }[]).map((r) => r.value);
  for (const i of prevImports) await delRec('imports', String(i.id));
  const at = Date.now(), importId = rid();
  await putRecs([
    { store: 'datasets', key: datasetKey, value: { key: datasetKey, shopId, date, dateTo: date, fileName: p.fileName, importedAt: at, kind: 'store', rows: p.rows, summary: p.summary } },
    { store: 'imports', key: importId, value: { id: importId, datasetKey, shopId, kind: 'store', date, dateTo: date, fileName: p.fileName, importedAt: at, rowCount: p.rows.length, replaced: !!prevDataset } },
  ], o.userId);
  return { date, amount: net, bills: p.summary.bills, saleId: (now as { id: string } | null)?.id ?? null, prevSale: prev, datasetKey, prevDataset, prevImports, importId };
}

/** Save every day of one file; if a day fails, the days already saved are taken back so nothing is half done. */
export async function savePos(days: { p: PosFile; date: string }[], o: { branchId: string; branchName: string; couponName: string; userId: string; userName: string }): Promise<PosUndo> {
  const shopId = await couponBranch(o.couponName, days[0].p, o.userId);
  const done: PosDayUndo[] = [];
  try {
    for (const d of days) done.push(await saveDay(d.p, d.date, shopId, o));
  } catch (e) {
    for (const d of done.reverse()) await undoDay(d, o.userId).catch(() => {});
    throw e;
  }
  const dates = done.map((d) => d.date).sort();
  const u: PosUndo = {
    id: rid(), at: Date.now(), by: o.userName, fileName: days[0].p.fileName, branchId: o.branchId, branchName: o.branchName,
    from: dates[0], to: dates[dates.length - 1], amount: done.reduce((t, d) => t + d.amount, 0), bills: done.reduce((t, d) => t + d.bills, 0), days: done,
  };
  await putRecs([{ store: 'meta', key: UNDO + u.id, value: { key: UNDO + u.id, value: u } }], o.userId);
  return u;
}

export async function recentPos(): Promise<PosUndo[]> {
  const { data, error } = await supabase.from('coupon_records').select('value').eq('store', 'meta').like('key', `${UNDO}%`).order('updated_at', { ascending: false }).limit(30);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { value: { value: PosUndo } }[]).map((r) => r.value.value).filter((u) => Array.isArray(u?.days) && u.days.length).sort((a, b) => b.at - a.at);
}

async function undoDay(d: PosDayUndo, userId: string | null) {
  if (d.saleId) {
    if (d.prevSale) {
      const s = d.prevSale;
      const { error } = await supabase.from('sales_records').update({
        total_amount: s.total_amount, bill_count: s.bill_count, amount_storefront: s.amount_storefront, amount_line_branch: s.amount_line_branch,
        amount_line_oa: s.amount_line_oa, target_amount: s.target_amount, note: s.note, updated_by: userId,
      }).eq('id', d.saleId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('sales_records').delete().eq('id', d.saleId);
      if (error) throw new Error(error.message);
    }
  }
  await delRec('imports', d.importId);
  if (d.prevDataset) await putRecs([{ store: 'datasets', key: d.datasetKey, value: d.prevDataset }, ...d.prevImports.map((i) => ({ store: 'imports', key: String(i.id), value: i }))], userId);
  else await delRec('datasets', d.datasetKey);
}

/** Put both places back the way they were before this file was saved (every day of it). */
export async function undoPos(u: PosUndo, userId: string | null) {
  for (const d of [...u.days].reverse()) await undoDay(d, userId);
  await delRec('meta', UNDO + u.id);
}
