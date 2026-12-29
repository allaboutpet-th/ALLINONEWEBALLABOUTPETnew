import { supabase } from '@/lib/supabase';
import { bangkokToday } from '@/lib/timezone';
import type { WithdrawType } from '@/lib/types';
import { SUPABASE_URL } from '@/lib/supabase';

/** Online platforms, each with its own price. */
export type Plat = 'shopee' | 'tiktok' | 'lazada' | 'line';
export type Online = Record<Plat, number>;
export const PLATS: { key: Plat; label: string; color: string }[] = [
  { key: 'shopee', label: 'Shopee', color: '#EE4D2D' },
  { key: 'tiktok', label: 'TikTok', color: '#FE2C55' },
  { key: 'lazada', label: 'Lazada', color: '#1A3DD8' },
  { key: 'line', label: 'LINE', color: '#06C755' },
];
export const ZERO_ONLINE: Online = { shopee: 0, tiktok: 0, lazada: 0, line: 0 };
export const sameOnline = (n: number): Online => ({ shopee: n, tiktok: n, lazada: n, line: n });
/** Lowest and highest online price, for a compact "฿149–169" label. */
export const onlineRange = (o: Online) => { const v = PLATS.map((p) => o[p.key]).filter((x) => x > 0); return v.length ? [Math.min(...v), Math.max(...v)] : [0, 0]; };

/** One lot of one product in one branch. Prices live on the lot, so a new lot can carry new prices. */
export interface SLot {
  id: string;
  branch_id: string | null;
  name: string;
  qty: number;
  cost: number;
  store: number;
  online: Online;
  expiry: string | null;
  created_at: string;
}

/** A product with all its lots (every branch). */
export interface SItem {
  id: string;
  name: string;
  brand: string;
  category: string;
  sku: string;
  barcode: string;
  image: string | null;
  unit: string;
  min: number;
  lots: SLot[];
}

export interface NewLot { name: string; cost: number; store: number; online: Online; expiry: string | null }
export interface ReceiveLine { item: SItem; qty: number; lotId: string | null; newLot: NewLot | null }
export interface WithdrawLine { item: SItem; qty: number; lotId: string | null }

export const EXPIRY_DAYS = 90;
export const UNIT_TH: Record<string, string> = { piece: 'ชิ้น', pack: 'แพ็ค', box: 'กล่อง', bag: 'ถุง', can: 'กระป๋อง', kg: 'กก.' };
export const unitOf = (i: SItem) => UNIT_TH[i.unit] ?? i.unit;
export const lotLabel = (l: SLot) => (!l.name || l.name === 'DEFAULT' ? 'ล็อตหลัก' : l.name);
/** Suggested name for a new lot: month/Buddhist year, e.g. "11/2569". */
export const suggestLotName = () => { const [y, m] = bangkokToday().split('-'); return `${Number(m)}/${Number(y) + 543}`; };

export const lotsIn = (i: SItem, branch: string | null) => i.lots.filter((l) => !branch || l.branch_id === branch);
export const qtyOf = (i: SItem, branch: string | null) => lotsIn(i, branch).reduce((s, l) => s + l.qty, 0);
export const valueOf = (i: SItem, branch: string | null) => lotsIn(i, branch).reduce((s, l) => s + l.qty * l.cost, 0);
/** The newest lot: its prices are the current selling prices and the default for the next lot. */
export const latestLot = (i: SItem, branch: string | null = null) =>
  [...lotsIn(i, branch)].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? [...i.lots].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
export const priceOf = (i: SItem) => { const l = latestLot(i); return { store: l?.store ?? 0, online: l?.online ?? ZERO_ONLINE, cost: l?.cost ?? 0 }; };

export const daysTo = (date: string) => Math.round((new Date(`${date}T00:00:00`).getTime() - new Date(`${bangkokToday()}T00:00:00`).getTime()) / 86_400_000);
/** Soonest expiry among lots that still have stock. */
export const nearestExpiry = (i: SItem, branch: string | null) =>
  lotsIn(i, branch).filter((l) => l.qty > 0 && l.expiry).map((l) => l.expiry!).sort()[0] ?? null;

export type Status = 'out' | 'low' | 'ok';
export const statusOf = (i: SItem, branch: string | null): Status => {
  const q = qtyOf(i, branch);
  return q <= 0 ? 'out' : i.min > 0 && q <= i.min ? 'low' : 'ok';
};
export const STATUS_UI: Record<Status, { label: string; color: string }> = {
  out: { label: 'หมด', color: 'var(--danger)' },
  low: { label: 'ใกล้หมด', color: '#D97706' },
  ok: { label: 'พร้อมขาย', color: 'var(--success)' },
};

/** First-expiry-first-out: lots that expire soonest (then oldest) are used first. */
export const fifo = (lots: SLot[]) =>
  [...lots].filter((l) => l.qty > 0).sort((a, b) => (a.expiry ?? '9999').localeCompare(b.expiry ?? '9999') || a.created_at.localeCompare(b.created_at));

/** How a withdrawal splits across lots. Throws when there is not enough stock. */
export function planWithdraw(item: SItem, branch: string, qty: number, lotId: string | null): { lot: SLot; take: number }[] {
  const lots = lotId ? item.lots.filter((l) => l.id === lotId) : fifo(lotsIn(item, branch));
  const plan: { lot: SLot; take: number }[] = [];
  let left = qty;
  for (const lot of lots) {
    if (left <= 0) break;
    const take = Math.min(left, lot.qty);
    if (take > 0) { plan.push({ lot, take }); left -= take; }
  }
  if (left > 0) throw new Error(`${item.name}: มีไม่พอ (ขาด ${left} ${unitOf(item)})`);
  return plan;
}

/** Which lot a receive goes into when no lot is picked: the newest lot in that branch. */
export const receiveTarget = (item: SItem, branch: string) =>
  [...lotsIn(item, branch)].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;

/** Search score: name, SKU, barcode, brand. Every word must match somewhere. */
export function score(i: SItem, q: string): number {
  const t = q.trim().toLowerCase();
  if (!t) return 1;
  if (i.sku.toLowerCase() === t || i.barcode === t) return 100;
  const hay = `${i.name} ${i.brand} ${i.sku} ${i.barcode} ${i.category}`.toLowerCase();
  const words = t.split(/\s+/);
  if (!words.every((w) => hay.includes(w))) return 0;
  return (i.name.toLowerCase().startsWith(t) ? 30 : 0) + (i.name.toLowerCase().includes(t) ? 20 : 0) + 10;
}
export const search = (items: SItem[], q: string) =>
  items.map((i) => ({ i, s: score(i, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.i);

/** Google Images search, Thai results first, for finding a product photo by brand + name. */
export const imageSearchUrl = (i: Pick<SItem, 'name' | 'brand'>, abroad = false) =>
  `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${i.brand} ${i.name}`.trim())}${abroad ? '' : '&gl=th&hl=th&cr=countryTH'}`;

/** Guess the sales channel from pick-list text. Express vs. food cannot be told apart from the PDF, so staff confirm it. */
export function detectChannel(text: string): WithdrawType | null {
  if (/shopee/i.test(text)) return 'online_shopee';
  if (/tiktok/i.test(text)) return 'online_tiktok';
  if (/lazada/i.test(text)) return 'online_lazada';
  if (/grab|lineman|line man|robinhood|food/i.test(text)) return 'express_food';
  if (/spx|express/i.test(text)) return 'express_spx';
  return null;
}

export const CHANNELS: { key: WithdrawType; label: string; group: 'sell' | 'other' }[] = [
  { key: 'storefront', label: 'หน้าร้าน', group: 'sell' },
  { key: 'online_shopee', label: 'Shopee', group: 'sell' },
  { key: 'online_tiktok', label: 'TikTok', group: 'sell' },
  { key: 'online_lazada', label: 'Lazada', group: 'sell' },
  { key: 'online_line', label: 'LINE OA', group: 'sell' },
  { key: 'express_spx', label: 'ส่งด่วน SPX', group: 'sell' },
  { key: 'express_food', label: 'ส่งด่วน Food', group: 'sell' },
  { key: 'claim', label: 'เคลม', group: 'other' },
  { key: 'freebie', label: 'แถม', group: 'other' },
  { key: 'refill_storefront', label: 'เติมหน้าร้าน', group: 'other' },
  { key: 'adjust', label: 'ปรับปรุง', group: 'other' },
];
/** Selling price of a lot for a channel: each platform its own price, everything else the store price. */
export const priceFor = (l: Pick<SLot, 'store' | 'online'>, c: WithdrawType) =>
  c === 'online_shopee' ? l.online.shopee : c === 'online_tiktok' ? l.online.tiktok : c === 'online_lazada' ? l.online.lazada : c === 'online_line' ? l.online.line : l.store;

// ---------- local (demo) writes: the same rules applied to in-memory data ----------

let seq = 0;
const localId = () => `local-${Date.now()}-${++seq}`;

export function applyReceive(items: SItem[], branch: string, lines: ReceiveLine[]): SItem[] {
  const now = new Date().toISOString();
  return items.map((it) => {
    const mine = lines.filter((l) => l.item.id === it.id);
    if (!mine.length) return it;
    let lots = it.lots;
    for (const ln of mine) {
      const target = ln.newLot ? null : ln.lotId ? lots.find((l) => l.id === ln.lotId) : receiveTarget({ ...it, lots }, branch);
      if (target) lots = lots.map((l) => (l.id === target.id ? { ...l, qty: l.qty + ln.qty } : l));
      else {
        const n = ln.newLot ?? { name: suggestLotName(), ...priceOf(it), expiry: null };
        lots = [...lots, { id: localId(), branch_id: branch, name: n.name, qty: ln.qty, cost: n.cost, store: n.store, online: n.online, expiry: n.expiry, created_at: now }];
      }
    }
    return { ...it, lots };
  });
}

export function applyWithdraw(items: SItem[], branch: string, lines: WithdrawLine[]): SItem[] {
  let out = items;
  for (const ln of lines) {
    const it = out.find((x) => x.id === ln.item.id)!;
    const plan = planWithdraw(it, branch, ln.qty, ln.lotId);
    out = out.map((x) => (x.id !== it.id ? x : { ...x, lots: x.lots.map((l) => { const p = plan.find((y) => y.lot.id === l.id); return p ? { ...l, qty: l.qty - p.take } : l; }) }));
  }
  return out;
}

// ---------- database ----------

/** One page after another (slow but gentle). */
async function allSeq<T>(table: string, cols: string, f: (q: any) => any): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await f(supabase.from(table).select(cols)).range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data as T[]));
    if (!data || data.length < 1000) return rows;
  }
}

/**
 * All rows of a table, 3 pages at a time (no row count, so no extra heavy query). If anything fails the
 * gentle one-page-at-a-time way is used instead, so a busy database can never make the page worse than before.
 */
async function all<T>(table: string, cols: string, f: (q: any) => any = (q) => q): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    const rows: T[] = [];
    for (let wave = 0; ; wave += 3) {
      const got = await Promise.all([0, 1, 2].map(async (k) => {
        const from = (wave + k) * 1000;
        const { data, error } = await f(supabase.from(table).select(cols)).range(from, from + 999);
        if (error) throw new Error(error.message);
        return (data ?? []) as T[];
      }));
      for (const g of got) rows.push(...g);
      if (got.some((g) => g.length < 1000)) return rows;
    }
  } catch { return allSeq<T>(table, cols, f); }
}

interface LotRow { id: string; product_id: string; branch_id: string | null; lot_number: string | null; quantity: number; cost_price: number; sell_price: number; price_storefront: number | null; price_shopee: number | null; price_tiktok: number | null; price_lazada: number | null; price_line: number | null; expiry_date: string | null; created_at: string }

interface ProductRow { id: string; name: string; brand: string | null; category: string | null; sku: string | null; barcode: string | null; image_url: string | null; base_unit: string; min_stock_alert: number; status: string; updated_at: string }
type LotFull = LotRow & { is_active: boolean; updated_at: string };
interface StockRows { v: 1; db: string; fullAt: number; products: ProductRow[]; lots: LotFull[] }
const P_COLS = 'id, name, brand, category, sku, barcode, image_url, base_unit, min_stock_alert, status, updated_at';
const L_COLS = 'id, product_id, branch_id, lot_number, quantity, cost_price, sell_price, price_storefront, price_shopee, price_tiktok, price_lazada, price_line, expiry_date, created_at, is_active, updated_at';
const FULL_EVERY = 12 * 3600_000, OVERLAP = 5 * 60_000;
const allProducts = () => all<ProductRow>('products', P_COLS, (q) => q.neq('status', 'inactive').order('name').order('id'));

/** Rows from the last load on this device (memory first, then IndexedDB), so a reload only fetches what changed since. */
let held: StockRows | null = null;

/** Changed since the newest row held, with an overlap because a slow save carries the time it started. */
const since = (rows: { updated_at: string }[]) => new Date(Math.max(...rows.map((r) => Date.parse(r.updated_at))) - OVERLAP).toISOString();

async function countOf(table: string, f: (q: any) => any): Promise<number> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { count, error } = await f(supabase.from(table).select('id', { count: 'exact', head: true }));
  if (error || count == null) throw new Error(error?.message ?? 'count');
  return count;
}

/** The held rows brought up to date, or null when a full load is needed (nothing held, too old, or the row counts disagree, e.g. rows were deleted). */
async function refreshRows(o: StockRows): Promise<StockRows | null> {
  if (Date.now() - o.fullAt > FULL_EVERY || !o.products.length || !o.lots.length) return null;
  const [dp, dl, np, nl] = await Promise.all([
    all<ProductRow>('products', P_COLS, (q) => q.gte('updated_at', since(o.products)).order('id')),
    all<LotFull>('lots', L_COLS, (q) => q.gte('updated_at', since(o.lots)).order('id')),
    countOf('products', (q) => q.neq('status', 'inactive')),
    countOf('lots', (q) => q.eq('is_active', true)),
  ]);
  const pm = new Map(o.products.map((r) => [r.id, r])), lm = new Map(o.lots.map((r) => [r.id, r]));
  // A new or renamed product changes the list order, which the database decides: fetch the (small) product list again.
  const reorder = dp.some((r) => r.status !== 'inactive' && pm.get(r.id)?.name !== r.name);
  for (const r of dp) if (r.status === 'inactive') pm.delete(r.id); else pm.set(r.id, r);
  for (const r of dl) if (r.is_active) lm.set(r.id, r); else lm.delete(r.id);
  const products = reorder ? await allProducts() : [...pm.values()];
  if (products.length !== np || lm.size !== nl) return null;
  return { ...o, products, lots: [...lm.values()] };
}

async function stockRows(): Promise<StockRows> {
  const db = SUPABASE_URL;
  const o = held ?? (await readRows());
  let next: StockRows | null = null;
  if (o?.v === 1 && o.db === db) { try { next = await refreshRows(o); } catch { next = null; } }
  if (!next) {
    const [products, lots] = await Promise.all([allProducts(), all<LotFull>('lots', L_COLS, (q) => q.eq('is_active', true).order('id'))]);
    next = { v: 1, db, fullAt: Date.now(), products, lots };
  }
  held = next; writeRows(next);
  return next;
}

export async function loadStock(): Promise<SItem[]> {
  const [{ products, lots }, images] = await Promise.all([
    stockRows(),
    all<{ product_id: string; url: string }>('product_images', 'product_id, url', (q) => q.order('sort_order')),
  ]);
  const byProduct = new Map<string, SLot[]>();
  for (const l of lots) {
    if (!l.product_id) continue;
    const list = byProduct.get(l.product_id) ?? [];
    list.push({
      id: l.id, branch_id: l.branch_id, name: l.lot_number ?? '', qty: Number(l.quantity) || 0, cost: Number(l.cost_price) || 0,
      store: Number(l.price_storefront) || Number(l.sell_price) || 0,
      online: { shopee: Number(l.price_shopee) || 0, tiktok: Number(l.price_tiktok) || 0, lazada: Number(l.price_lazada) || 0, line: Number(l.price_line) || 0 },
      expiry: l.expiry_date, created_at: l.created_at,
    });
    byProduct.set(l.product_id, list);
  }
  const img = new Map<string, string>();
  for (const i of images) if (!img.has(i.product_id)) img.set(i.product_id, i.url);
  return products.map((p) => ({
    id: p.id, name: p.name, brand: p.brand ?? '', category: p.category ?? '', sku: p.sku ?? '', barcode: p.barcode ?? '',
    image: p.image_url || img.get(p.id) || null, unit: p.base_unit || 'piece', min: Number(p.min_stock_alert) || 0, lots: byProduct.get(p.id) ?? [],
  }));
}

const onlineCols = (o: Partial<Online>) => Object.fromEntries(PLATS.filter((p) => o[p.key] != null).map((p) => [`price_${p.key}`, o[p.key]]));
const lotPrices = (n: { cost: number; store: number; online: Online }) => ({
  cost_price: n.cost, sell_price: n.store, price_storefront: n.store, ...onlineCols(n.online),
});

/** Receive into the database. Validates every line first so a half-done receive is rare. */
export async function receiveDb(branch: string, lines: ReceiveLine[], userId: string | null) {
  for (const ln of lines) {
    if (!(ln.qty > 0)) throw new Error(`${ln.item.name}: จำนวนต้องมากกว่า 0`);
    if (ln.newLot && !ln.newLot.name.trim()) throw new Error(`${ln.item.name}: ล็อตใหม่ต้องมีชื่อ`);
  }
  for (const ln of lines) {
    let lotId = ln.lotId;
    let cost = 0;
    if (ln.newLot || (!lotId && !receiveTarget(ln.item, branch))) {
      const n = ln.newLot ?? { name: suggestLotName(), ...priceOf(ln.item), expiry: null };
      const { data, error } = await supabase.from('lots').insert({
        product_id: ln.item.id, branch_id: branch, lot_number: n.name.trim(), lot_type: 'new', quantity: ln.qty, expiry_date: n.expiry, is_active: true, ...lotPrices(n),
      }).select('id').single();
      if (error) throw new Error(`${ln.item.name}: ${error.message}`);
      lotId = (data as { id: string }).id;
      cost = n.cost;
    } else {
      const lot = lotId ? ln.item.lots.find((l) => l.id === lotId)! : receiveTarget(ln.item, branch)!;
      // Re-read the quantity so two people receiving at once do not overwrite each other.
      const { data: cur } = await supabase.from('lots').select('quantity').eq('id', lot.id).single();
      const { error } = await supabase.from('lots').update({ quantity: Number((cur as { quantity: number } | null)?.quantity ?? lot.qty) + ln.qty }).eq('id', lot.id);
      if (error) throw new Error(`${ln.item.name}: ${error.message}`);
      lotId = lot.id; cost = lot.cost;
    }
    await supabase.from('stock_movements').insert({
      product_id: ln.item.id, lot_id: lotId, branch_id: branch, movement_type: 'receive', quantity: ln.qty, unit_cost: cost, reason: 'รับเข้า', created_by: userId,
    });
  }
}

export async function withdrawDb(branch: string, channel: WithdrawType, lines: WithdrawLine[], userId: string | null) {
  const plans = lines.map((ln) => ({ ln, plan: planWithdraw(ln.item, branch, ln.qty, ln.lotId) })); // throws before any write
  for (const { ln, plan } of plans) {
    for (const { lot, take } of plan) {
      const { data: cur } = await supabase.from('lots').select('quantity').eq('id', lot.id).single();
      const now = Number((cur as { quantity: number } | null)?.quantity ?? lot.qty);
      if (now < take) throw new Error(`${ln.item.name}: ล็อต ${lotLabel(lot)} เหลือ ${now} ไม่พอ (มีคนเบิกไปก่อน) โหลดใหม่แล้วลองอีกครั้ง`);
      const { error } = await supabase.from('lots').update({ quantity: now - take }).eq('id', lot.id);
      if (error) throw new Error(`${ln.item.name}: ${error.message}`);
      const price = priceFor(lot, channel);
      await supabase.from('stock_movements').insert({
        product_id: ln.item.id, lot_id: lot.id, branch_id: branch, movement_type: 'withdraw', quantity: take, unit_cost: lot.cost,
        withdraw_type: channel, unit_price: price, total_amount: price * take, reason: 'เบิกออก', created_by: userId,
      });
    }
  }
}

export interface ProductInput { name: string; brand: string; category: string; sku: string; barcode: string; image: string; unit: string; min: number; cost: number; store: number; online: Online }

/** Create or edit a product. Prices go on its newest lot in each branch (a new product gets one empty lot per branch from a DB trigger). */
export async function saveProductDb(id: string | null, p: ProductInput): Promise<string> {
  const row = { name: p.name.trim(), brand: p.brand.trim() || null, category: p.category.trim() || null, sku: p.sku.trim() || null, barcode: p.barcode.trim() || null, image_url: p.image || null, base_unit: p.unit, min_stock_alert: p.min };
  const res = id
    ? await supabase.from('products').update(row).eq('id', id).select('id').single()
    : await supabase.from('products').insert({ ...row, status: 'active', product_type: 'plain' }).select('id').single();
  if (res.error) throw new Error(res.error.message.includes('duplicate') ? 'SKU หรือบาร์โค้ดนี้มีอยู่แล้ว' : res.error.message);
  const pid = (res.data as { id: string }).id;
  if (!id) await supabase.from('lots').update(lotPrices(p)).eq('product_id', pid);
  else await setPricesDb([pid], { store: p.store, online: p.online, cost: p.cost });
  return pid;
}

/** Selling prices apply to every active lot (the shelf has one price); cost only when given. */
export async function setPricesDb(ids: string[], v: { store?: number; online?: Partial<Online>; cost?: number }) {
  const patch: Record<string, number> = {};
  if (v.store != null) Object.assign(patch, { sell_price: v.store, price_storefront: v.store });
  if (v.online) Object.assign(patch, onlineCols(v.online));
  if (v.cost != null) patch.cost_price = v.cost;
  if (!Object.keys(patch).length) return;
  const { error } = await supabase.from('lots').update(patch).in('product_id', ids).eq('is_active', true);
  if (error) throw new Error(error.message);
}

export async function quickEditDb(ids: string[], v: { min?: number; brand?: string; category?: string; store?: number; online?: Partial<Online> }) {
  const row: Record<string, unknown> = {};
  if (v.min != null) row.min_stock_alert = v.min;
  if (v.brand) row.brand = v.brand;
  if (v.category) row.category = v.category;
  if (Object.keys(row).length) {
    const { error } = await supabase.from('products').update(row).in('id', ids);
    if (error) throw new Error(error.message);
  }
  await setPricesDb(ids, { store: v.store, online: v.online });
}

/** Receive history of one product: the only history kept (one row per receive into a lot). */
export async function receiveHistory(productId: string) {
  const { data } = await supabase.from('stock_movements').select('id, lot_id, branch_id, quantity, unit_cost, created_at, creator:profiles!stock_movements_created_by_fkey(full_name)')
    .eq('product_id', productId).eq('movement_type', 'receive').order('created_at', { ascending: false }).limit(100);
  return (data ?? []) as unknown as { id: string; lot_id: string | null; branch_id: string; quantity: number; unit_cost: number | null; created_at: string; creator: { full_name: string } | null }[];
}

// ---------- local copy of the last load, so the page opens at once and refreshes behind ----------
const IDB = 'aap-stock-cache', KEY = 'items';
const idb = (): Promise<IDBDatabase> => new Promise((ok, no) => { const r = indexedDB.open(IDB, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function readStockCache(): Promise<SItem[] | null> {
  try { const db = await idb(); return await new Promise((ok) => { const g = db.transaction('kv').objectStore('kv').get(KEY); g.onsuccess = () => ok((g.result as SItem[] | undefined) ?? null); g.onerror = () => ok(null); }); } catch { return null; }
}
export async function writeStockCache(items: SItem[]): Promise<void> {
  try { const db = await idb(); db.transaction('kv', 'readwrite').objectStore('kv').put(items, KEY); } catch { /* private mode / full */ }
}
async function readRows(): Promise<StockRows | null> {
  try { const db = await idb(); return await new Promise((ok) => { const g = db.transaction('kv').objectStore('kv').get('rows'); g.onsuccess = () => ok((g.result as StockRows | undefined) ?? null); g.onerror = () => ok(null); }); } catch { return null; }
}
async function writeRows(r: StockRows): Promise<void> {
  try { const db = await idb(); db.transaction('kv', 'readwrite').objectStore('kv').put(r, 'rows'); } catch { /* private mode / full */ }
}
