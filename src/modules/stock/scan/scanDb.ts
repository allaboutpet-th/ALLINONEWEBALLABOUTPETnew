import { supabase } from '@/lib/supabase';
import { latestLot, planWithdraw, priceOf, receiveTarget, suggestLotName, type SItem, type SLot } from '../data';
import type { Channel } from './channels';

export type Mode = 'out' | 'in';

/** One write to one lot, kept so it can be reversed exactly. */
export interface Part { lotId: string; take: number; moveId: string | null; newLot?: SLot }

/** Unit selling price of an item on a channel (falls back to the store price when the platform price is missing). */
export function unitPrice(item: SItem, ch: Channel) {
  const p = priceOf(item);
  const by: Record<string, number> = { store: p.store, shopee: p.online.shopee, lazada: p.online.lazada, tiktok: p.online.tiktok, cost: p.cost, none: 0 };
  const v = by[ch.price ?? 'store'] ?? 0;
  return v || (ch.price === 'none' || ch.price === 'cost' ? v : p.store);
}

const reread = async (lotId: string, fallback: number) => {
  const { data } = await supabase.from('lots').select('quantity').eq('id', lotId).single();
  return Number((data as { quantity: number } | null)?.quantity ?? fallback);
};

/** Take `qty` out of a branch (soonest expiry first). Throws before writing when there is not enough. */
export async function takeOut(item: SItem, branch: string, qty: number, ch: Channel, lot: string, userId: string | null): Promise<Part[]> {
  const plan = planWithdraw(item, branch, qty, null);
  const unit = unitPrice(item, ch);
  const parts: Part[] = [];
  for (const { lot, take } of plan) {
    const now = await reread(lot.id, lot.qty);
    if (now < take) throw new Error(`เหลือ ${now} ไม่พอ (มีคนเบิกไปก่อน)`);
    const { error } = await supabase.from('lots').update({ quantity: now - take }).eq('id', lot.id);
    if (error) throw new Error(error.message);
    const { data } = await supabase.from('stock_movements').insert({
      product_id: item.id, lot_id: lot.id, branch_id: branch, movement_type: 'withdraw', quantity: take, unit_cost: lot.cost,
      withdraw_type: ch.wt ?? 'adjust', unit_price: unit, total_amount: unit * take, reason: `ยิงเบิก · ${ch.name} · ล็อต${lot}`, created_by: userId,
    }).select('id').single();
    parts.push({ lotId: lot.id, take, moveId: (data as { id: string } | null)?.id ?? null });
  }
  return parts;
}

/** Put `qty` into a branch: newest lot there, or a new lot named for this month with the latest prices. */
export async function putIn(item: SItem, branch: string, qty: number, ch: Channel, lot: string, userId: string | null): Promise<Part[]> {
  const target = receiveTarget(item, branch);
  let lotId: string, cost: number, newLot: SLot | undefined;
  if (target) {
    const now = await reread(target.id, target.qty);
    const { error } = await supabase.from('lots').update({ quantity: now + qty }).eq('id', target.id);
    if (error) throw new Error(error.message);
    lotId = target.id; cost = target.cost;
  } else {
    const p = priceOf(item), name = suggestLotName();
    const { data, error } = await supabase.from('lots').insert({
      product_id: item.id, branch_id: branch, lot_number: name, lot_type: 'new', quantity: qty, is_active: true,
      cost_price: p.cost, sell_price: p.store, price_storefront: p.store, price_shopee: p.online.shopee, price_tiktok: p.online.tiktok, price_lazada: p.online.lazada, price_line: p.online.line,
    }).select('id, created_at').single();
    if (error) throw new Error(error.message);
    const row = data as { id: string; created_at: string };
    lotId = row.id; cost = p.cost;
    newLot = { id: row.id, branch_id: branch, name, qty: 0, cost: p.cost, store: p.store, online: p.online, expiry: null, created_at: row.created_at };
  }
  const { data } = await supabase.from('stock_movements').insert({
    product_id: item.id, lot_id: lotId, branch_id: branch, movement_type: 'receive', quantity: qty, unit_cost: cost, reason: `ยิงรับ · ${ch.name} · ล็อต${lot}`, created_by: userId,
  }).select('id').single();
  return [{ lotId, take: qty, moveId: (data as { id: string } | null)?.id ?? null, newLot }];
}

/** Undo parts (newest first) up to `qty` pieces. Returns the parts actually undone (whole or split). */
export async function reverse(mode: Mode, parts: Part[], qty: number): Promise<{ lotId: string; take: number }[]> {
  const done: { lotId: string; take: number }[] = [];
  let left = qty;
  for (let i = parts.length - 1; i >= 0 && left > 0; i--) {
    const p = parts[i];
    const back = Math.min(left, p.take);
    const now = await reread(p.lotId, 0);
    const next = mode === 'out' ? now + back : now - back;
    if (next < 0) throw new Error('ของในล็อตถูกเบิกไปแล้ว ยกเลิกไม่ได้');
    const { error } = await supabase.from('lots').update({ quantity: next }).eq('id', p.lotId);
    if (error) throw new Error(error.message);
    if (p.moveId) {
      if (back === p.take) await supabase.from('stock_movements').delete().eq('id', p.moveId);
      else await supabase.from('stock_movements').update({ quantity: p.take - back }).eq('id', p.moveId);
    }
    done.push({ lotId: p.lotId, take: back });
    left -= back;
  }
  return done;
}

/** Apply lot changes to the in-memory list so the screen updates without a reload. */
export function applyParts(items: SItem[], itemId: string, mode: Mode, parts: { lotId: string; take: number; newLot?: SLot }[], sign: 1 | -1): SItem[] {
  return items.map((it) => {
    if (it.id !== itemId) return it;
    let lots = it.lots;
    for (const p of parts) if (p.newLot && !lots.some((l) => l.id === p.lotId)) lots = [...lots, p.newLot];
    const d = (p: { take: number }) => (mode === 'out' ? -p.take : p.take) * sign;
    lots = lots.map((l) => { const mine = parts.filter((p) => p.lotId === l.id); return mine.length ? { ...l, qty: l.qty + mine.reduce((s, p) => s + d(p), 0) } : l; });
    return { ...it, lots };
  });
}

export const costOf = (item: SItem) => latestLot(item)?.cost ?? 0;

// ---------- Google Sheet (เบิกออก / รับเข้า) ----------

export const SHEET_KEYS = { out: 'stock_scan_out_url', in: 'stock_scan_in_url' } as const;

export async function loadSheetUrls(): Promise<{ out: string; in: string }> {
  const { data } = await supabase.from('app_settings').select('key, value').in('key', [SHEET_KEYS.out, SHEET_KEYS.in]);
  const get = (k: string) => (data ?? []).find((r) => r.key === k)?.value ?? '';
  return { out: get(SHEET_KEYS.out), in: get(SHEET_KEYS.in) };
}

export async function saveSheetUrls(v: { out: string; in: string }) {
  const now = new Date().toISOString();
  const { error } = await supabase.from('app_settings').upsert([
    { key: SHEET_KEYS.out, value: v.out.trim(), updated_at: now },
    { key: SHEET_KEYS.in, value: v.in.trim(), updated_at: now },
  ]);
  if (error) throw new Error(error.message.includes('app_settings') ? 'ฐานข้อมูลยังไม่มีตาราง app_settings' : error.message);
}

export interface SheetMsg { act: 'set' | 'cancel' | 'ping'; ts?: number; branch?: string; ch?: string; lot?: string; sku?: string; qty?: number; user?: string }

/** Post to the sheet's Apps Script. text/plain keeps it a simple request (Apps Script cannot answer a CORS preflight). */
export async function postSheet(url: string, msg: SheetMsg): Promise<{ ok: boolean; error?: string; after?: number; sheet?: string }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('กรุณาเข้าสู่ระบบใหม่');
  const res = await fetch(url, { method: 'POST', body: JSON.stringify({ token, ...msg }) });
  const out = await res.json().catch(() => ({ ok: false, error: 'สคริปต์ตอบกลับผิดรูปแบบ (ลิงก์ถูกไหม? ต้องลงท้าย /exec)' }));
  if (!out.ok) throw new Error(out.error || 'บันทึกลงชีตไม่สำเร็จ');
  return out;
}
