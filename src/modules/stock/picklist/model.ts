import { ON_CLOUDFLARE, supabase } from '@/lib/supabase';
import type { SItem } from '../data';
import { PLATFORM_LABEL, type PickLine, type Platform } from './parse';

/** What to pick: one product, all its lines summed. Everything comes from the PDF itself (name, SKU, picture), nothing is matched to stock. */
export interface PickProduct {
  key: string; qty: number; platforms: Set<Platform>;
  sku: string; name: string; variation: string; orders: Map<string, number>;
  photo?: string; nameImg?: { url: string; width: number };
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
/** What makes one thing to pick: seller SKU + product name + variation (same SKU with a different name, e.g. "(12 กระป๋อง)" vs "(1 กระป๋อง)", stays separate; the option sold, e.g. "Renalof 30ml"), or name + variation when there is no SKU. */
export const sourceKey = (l: Pick<PickLine, 'sku' | 'name' | 'variation'>) => `${l.sku ? 'sku:' + norm(l.sku) : 'name'}|${norm(l.name)}|${norm(l.variation)}`;

export const refsOf = (l: PickLine) => l.orderIds ?? (l.order ? [l.order] : []);

/** Lines of the round → products to pick (same SKU from any marketplace adds up) and orders to pack. */
export function build(lines: PickLine[]) {
  const products = new Map<string, PickProduct>();
  for (const l of lines) {
    const key = sourceKey(l);
    const p = products.get(key) ?? { key, qty: 0, platforms: new Set<Platform>(), sku: l.sku, name: l.name, variation: l.variation, orders: new Map<string, number>() };
    p.qty += l.qty; p.platforms.add(l.platform);
    p.photo ||= l.photo; p.nameImg ||= l.nameImg;
    const refs = refsOf(l);
    const label = refs.length ? `${PLATFORM_LABEL[l.platform]} ${refs.join(' / ')}${l.orderIds ? ' (ยอดรวม)' : ''}` : PLATFORM_LABEL[l.platform];
    p.orders.set(label, (p.orders.get(label) ?? 0) + l.qty);
    products.set(key, p);
  }
  const orders = new Map<string, PackOrder>();
  for (const l of lines) {
    const key = sourceKey(l);
    for (const id of refsOf(l)) {
      const ok = `${l.platform}|${id}`;
      const o = orders.get(ok) ?? { key: ok, id, platform: l.platform, items: new Map(), review: false };
      if (l.orderIds) o.review = true;
      else { const cur = o.items.get(key); o.items.set(key, { key, qty: (cur?.qty ?? 0) + l.qty }); }
      orders.set(ok, o);
    }
  }
  const byName = (a: PickProduct, b: PickProduct) => a.name.localeCompare(b.name, 'th') || a.variation.localeCompare(b.variation, 'th');
  return { products: [...products.values()].sort(byName), orders: [...orders.values()].sort((a, b) => a.platform.localeCompare(b.platform) || a.id.localeCompare(b.id)) };
}

/** Keep each product's picture once per round (the same SKU on many lines would store the same picture many times). */
export function slimImages(lines: PickLine[]): PickLine[] {
  const have = new Set<string>();
  return lines.map((l) => {
    const k = sourceKey(l);
    if (have.has(k) || (!l.photo && !l.nameImg)) return have.has(k) ? { ...l, photo: undefined, nameImg: undefined } : l;
    have.add(k); return l;
  });
}

/** The same PDF twice (or one order in two PDFs) must not count twice: lines are the same when platform, order, SKU, name, variation, parcel and qty match. */
export const lineId = (l: PickLine) => JSON.stringify([l.platform, l.orderIds ?? l.order ?? l.file, l.parcel, l.sku, l.name, l.variation, l.qty]);

// ---------- database ----------
const LIGHT = 'id, name, branch_id, picked, packed, meta, status, created_by, created_by_name, created_at, updated_at';
/** The round list WITHOUT the lines (they carry the PDF pictures and can weigh megabytes per round): open a round with getRound. */
export async function listRounds(limit = 40): Promise<Round[]> {
  const { data, error } = await supabase.from('picklist_rounds').select(LIGHT).order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Omit<Round, 'lines'>[]).map((r) => ({ ...r, lines: [] }));
}
/** One round with everything in it (lines and pictures). */
export async function getRound(id: string): Promise<Round> {
  const { data, error } = await supabase.from('picklist_rounds').select('*').eq('id', id).single();
  if (error) throw new Error(error.message);
  return data as Round;
}
/** PDF text can carry NUL / stray control characters, which Postgres refuses ("unsupported Unicode escape sequence"): drop them everywhere. */
const clean = <T,>(v: T): T => {
  if (typeof v === 'string') return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '') as T;
  if (Array.isArray(v)) return v.map(clean) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) as T;
  return v;
};
/** The Cloudflare backup holds at most 2 MB a row: a round with more pictures than that is saved without them (names first, then photos). */
function fitted(lines: PickLine[]): PickLine[] {
  const big = (l: PickLine[]) => ON_CLOUDFLARE && new Blob([JSON.stringify(l)]).size > 1_600_000;
  if (!big(lines)) return lines;
  const noNames = lines.map((l) => ({ ...l, nameImg: undefined }));
  return big(noNames) ? noNames.map((l) => ({ ...l, photo: undefined })) : noNames;
}
export async function createRound(r: { name: string; branch_id: string | null; lines: PickLine[]; by: string; uid: string | null }): Promise<Round> {
  const meta = { total: r.lines.reduce((s, l) => s + l.qty, 0) };
  const { data, error } = await supabase.from('picklist_rounds').insert({ name: clean(r.name), branch_id: r.branch_id, lines: fitted(clean(slimImages(r.lines))), meta, created_by: r.uid, created_by_name: r.by }).select('*').single();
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
    lines.push({ platform: pl, name: i.name, sku: i.sku || i.barcode, variation: '', qty: 2 + (n % 3), order: `TRIAL${pl.toUpperCase()}${1000 + n}`, parcel: '1', file: 'ทดลอง', photo: i.image ?? undefined });
    if (n % 2 === 0) lines.push({ platform: pl, name: i.name, sku: i.sku || i.barcode, variation: '', qty: 1, order: `TRIAL${pl.toUpperCase()}${2000 + n}`, parcel: '1', file: 'ทดลอง' });
  });
  if (pool[0]) lines.push({ platform: 'shopee', name: 'สินค้าตัวอย่างที่ไม่มีรูป', sku: 'TEST-0001', variation: '', qty: 2, order: 'TRIALSHOPEE3000', parcel: '1', file: 'ทดลอง' });
  const now = new Date().toISOString();
  return { id: `trial-${Date.now()}`, name: 'ทดลองใช้ (ข้อมูลตัวอย่าง ไม่บันทึก)', branch_id: branchId, lines, picked: {}, packed: {}, meta: {}, status: 'picking', created_by_name: '', created_at: now, updated_at: now };
}

export interface Patch { picked?: Record<string, number>; packed?: Record<string, number>; meta?: Meta; status?: Round['status'] }
/** Merge a change into the round on the server (key by key), return the merged round. Trial rounds stay in memory. */
let lightRpc = true;
export async function patchRound(id: string, p: Patch): Promise<Round | null> {
  if (isTrial(id)) return null;
  const args = { p_id: id, p_picked: p.picked ?? {}, p_packed: p.packed ?? {}, p_meta: p.meta ?? {}, p_status: p.status ?? null };
  if (lightRpc) {
    // new function: answers with the counters only (the old one sends the whole round with every picture back on each tap)
    const { data, error } = await supabase.rpc('picklist_patch_light', args);
    if (!error) return data as Round;
    if (!/picklist_patch_light|schema cache|does not exist/i.test(error.message)) throw new Error(error.message);
    lightRpc = false;
  }
  const { data, error } = await supabase.rpc('picklist_patch', args);
  if (error) throw new Error(error.message);
  return data as Round;
}
export async function deleteRound(id: string) {
  const { error } = await supabase.from('picklist_rounds').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
