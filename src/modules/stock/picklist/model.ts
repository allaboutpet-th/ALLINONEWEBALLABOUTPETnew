import { supabase } from '@/lib/supabase';
import type { SItem } from '../data';
import { PLATFORM_LABEL, type PickLine, type Platform } from './parse';

/** What to pick: one product, all its lines summed. `key` = the matched stock product, or the marketplace SKU / name when nothing matches. */
export interface PickProduct {
  key: string; item: SItem | null; qty: number; platforms: Set<Platform>;
  sku: string; name: string; variation: string; orders: Map<string, number>;
}
export interface PackOrder {
  key: string; id: string; platform: Platform; items: Map<string, { key: string; qty: number }>; review: boolean;
}

/** Work log of a round. Flat keys so two people editing at once merge key by key: pick / pack = {by,start,done}, s:<product> = shortage, o:<order> = order checked, a:<product> = stock fixed. null = removed. */
export type Meta = Record<string, unknown>;
export interface Who { by: string[]; start: string; done: string | null }
export interface Short { note: string; by: string; at: string }
export interface OrderLog { by: string; at: string; short?: boolean }
export interface Fix { from: number; to: number; by: string; at: string }
export const metaGet = <T,>(m: Meta | undefined, k: string): T | null => (m?.[k] ?? null) as T | null;

export interface Round {
  id: string; name: string; branch_id: string | null; lines: PickLine[];
  picked: Record<string, number>; packed: Record<string, number>; meta: Meta; status: 'picking' | 'packing' | 'done';
  created_by_name: string; created_at: string; updated_at: string;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '');
/** The key a marketplace line is remembered by: its seller SKU, or its name + variation when it has none. */
export const sourceKey = (l: Pick<PickLine, 'sku' | 'name' | 'variation'>) => (l.sku ? `sku:${norm(l.sku)}` : `name:${norm(l.name)}|${norm(l.variation)}`);

const noZeros = (s: string) => (/^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s);
/** Our product for a marketplace line: a saved link first, then SKU or barcode (leading zeros ignored). */
export function matchItem(l: PickLine, items: SItem[], links: Map<string, string>): SItem | null {
  const linked = links.get(sourceKey(l));
  if (linked) { const i = items.find((x) => x.id === linked); if (i) return i; }
  const code = norm(l.sku);
  if (!code) return null;
  const z = noZeros(code);
  return items.find((i) => [i.sku, i.barcode].some((c) => { const k = norm(c || ''); return k && (k === code || noZeros(k) === z); })) ?? null;
}

export const refsOf = (l: PickLine) => l.orderIds ?? (l.order ? [l.order] : []);

/** Lines of the round → products to pick (same product from any marketplace adds up) and orders to pack. */
export function build(lines: PickLine[], items: SItem[], links: Map<string, string>) {
  const products = new Map<string, PickProduct>();
  const keyOf = new Map<PickLine, string>();
  for (const l of lines) {
    const item = matchItem(l, items, links);
    const key = item ? `p:${item.id}` : sourceKey(l);
    keyOf.set(l, key);
    const p = products.get(key) ?? { key, item, qty: 0, platforms: new Set<Platform>(), sku: l.sku, name: l.name, variation: l.variation, orders: new Map<string, number>() };
    p.qty += l.qty; p.platforms.add(l.platform);
    const refs = refsOf(l);
    const label = refs.length ? `${PLATFORM_LABEL[l.platform]} ${refs.join(' / ')}${l.orderIds ? ' (ยอดรวม)' : ''}` : PLATFORM_LABEL[l.platform];
    p.orders.set(label, (p.orders.get(label) ?? 0) + l.qty);
    products.set(key, p);
  }
  const orders = new Map<string, PackOrder>();
  for (const l of lines) {
    const key = keyOf.get(l)!;
    for (const id of refsOf(l)) {
      const ok = `${l.platform}|${id}`;
      const o = orders.get(ok) ?? { key: ok, id, platform: l.platform, items: new Map(), review: false };
      if (l.orderIds) o.review = true;
      else { const cur = o.items.get(key); o.items.set(key, { key, qty: (cur?.qty ?? 0) + l.qty }); }
      orders.set(ok, o);
    }
  }
  const byName = (a: PickProduct, b: PickProduct) => (a.item?.name ?? a.name).localeCompare(b.item?.name ?? b.name, 'th');
  return { products: [...products.values()].sort(byName), orders: [...orders.values()].sort((a, b) => a.platform.localeCompare(b.platform) || a.id.localeCompare(b.id)) };
}

/** The same PDF twice (or one order in two PDFs) must not count twice: lines are the same when platform, order, SKU, name, variation, parcel and qty match. */
export const lineId = (l: PickLine) => JSON.stringify([l.platform, l.orderIds ?? l.order ?? l.file, l.parcel, l.sku, l.name, l.variation, l.qty]);

// ---------- database ----------
export async function loadLinks(): Promise<Map<string, string>> {
  const { data, error } = await supabase.from('picklist_links').select('source_key, product_id');
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((r: { source_key: string; product_id: string }) => [r.source_key, r.product_id]));
}
export async function saveLink(key: string, productId: string | null) {
  const { error } = productId
    ? await supabase.from('picklist_links').upsert({ source_key: key, product_id: productId })
    : await supabase.from('picklist_links').delete().eq('source_key', key);
  if (error) throw new Error(error.message);
}
export async function listRounds(): Promise<Round[]> {
  const { data, error } = await supabase.from('picklist_rounds').select('*').order('created_at', { ascending: false }).limit(40);
  if (error) throw new Error(error.message);
  return (data ?? []) as Round[];
}
export async function createRound(r: { name: string; branch_id: string | null; lines: PickLine[]; by: string; uid: string | null }): Promise<Round> {
  const { data, error } = await supabase.from('picklist_rounds').insert({ name: r.name, branch_id: r.branch_id, lines: r.lines, created_by: r.uid, created_by_name: r.by }).select('*').single();
  if (error) throw new Error(error.message);
  return data as Round;
}
export const isTrial = (id: string) => id.startsWith('trial-');

/** Made-up round from real products in stock, only in memory: to learn the screens without PDFs or saving anything. */
export function trialRound(items: SItem[], branchId: string | null): Round {
  const pool = items.filter((i) => i.sku || i.barcode).sort((a, b) => Number(!!b.image) - Number(!!a.image)).slice(0, 6);
  const plats: Platform[] = ['shopee', 'lazada', 'tiktok'];
  const lines: PickLine[] = [];
  pool.forEach((i, n) => {
    const pl = plats[n % 3];
    lines.push({ platform: pl, name: i.name, sku: i.sku || i.barcode, variation: '', qty: 2 + (n % 3), order: `TRIAL${pl.toUpperCase()}${1000 + n}`, parcel: '1', file: 'ทดลอง' });
    if (n % 2 === 0) lines.push({ platform: pl, name: i.name, sku: i.sku || i.barcode, variation: '', qty: 1, order: `TRIAL${pl.toUpperCase()}${2000 + n}`, parcel: '1', file: 'ทดลอง' });
  });
  if (pool[0]) lines.push({ platform: 'shopee', name: 'สินค้าตัวอย่างที่ไม่มีในสต๊อก', sku: 'TEST-0001', variation: '', qty: 2, order: 'TRIALSHOPEE3000', parcel: '1', file: 'ทดลอง' });
  const now = new Date().toISOString();
  return { id: `trial-${Date.now()}`, name: 'ทดลองใช้ (ข้อมูลตัวอย่าง ไม่บันทึก)', branch_id: branchId, lines, picked: {}, packed: {}, meta: {}, status: 'picking', created_by_name: '', created_at: now, updated_at: now };
}

export interface Patch { picked?: Record<string, number>; packed?: Record<string, number>; meta?: Meta; status?: Round['status'] }
/** Merge a change into the round on the server (key by key), return the merged round. Trial rounds stay in memory. */
export async function patchRound(id: string, p: Patch): Promise<Round | null> {
  if (isTrial(id)) return null;
  const { data, error } = await supabase.rpc('picklist_patch', { p_id: id, p_picked: p.picked ?? {}, p_packed: p.packed ?? {}, p_meta: p.meta ?? {}, p_status: p.status ?? null });
  if (error) throw new Error(error.message);
  return data as Round;
}
export async function deleteRound(id: string) {
  const { error } = await supabase.from('picklist_rounds').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
