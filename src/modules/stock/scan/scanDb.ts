import { supabase } from '@/lib/supabase';
import { fifo, latestLot, lotsIn, priceOf, qtyOf, receiveTarget, suggestLotName, type SItem, type SLot } from '../data';
import { BILL_PARTNERS, type BillPartner, type Channel } from './channels';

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

/** Shown when the database still refuses negative stock (migration not run yet). */
export const NEG_SQL = `DO $$ DECLARE c record; BEGIN
  FOR c IN SELECT con.conname FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'lots' AND con.contype = 'c' AND pg_get_constraintdef(con.oid) ILIKE '%quantity%'
  LOOP EXECUTE format('ALTER TABLE public.lots DROP CONSTRAINT %I', c.conname); END LOOP;
END $$;`;
export const NEG_BLOCKED = 'ฐานข้อมูลยังไม่เปิดให้สต๊อกติดลบ';
const lotErr = (m: string) => new Error(/check constraint|quantity_check|violates check/i.test(m) ? NEG_BLOCKED : m);

const setLot = async (id: string, qty: number) => {
  const { error } = await supabase.from('lots').update({ quantity: qty }).eq('id', id);
  if (error) throw lotErr(error.message);
};

/** New lot in a branch, priced like the newest lot. Used when a branch has no lot for the item yet. */
async function newLotFor(item: SItem, branch: string, qty: number): Promise<SLot> {
  const p = priceOf(item), name = suggestLotName();
  const { data, error } = await supabase.from('lots').insert({
    product_id: item.id, branch_id: branch, lot_number: name, lot_type: 'new', quantity: qty, is_active: true,
    cost_price: p.cost, sell_price: p.store, price_storefront: p.store, price_shopee: p.online.shopee, price_tiktok: p.online.tiktok, price_lazada: p.online.lazada, price_line: p.online.line,
  }).select('id, created_at').single();
  if (error) throw lotErr(error.message);
  const row = data as { id: string; created_at: string };
  return { id: row.id, branch_id: branch, name, qty: 0, cost: p.cost, store: p.store, online: p.online, expiry: null, created_at: row.created_at };
}

export interface MoveMeta { type: 'withdraw' | 'receive' | 'adjust'; reason: string; wt?: string | null; unit?: number; partnerId?: string | null; /** ISO time to record the movement at (a withdrawal made later for an earlier day) */ at?: string }

/**
 * Remove `qty` from a branch. Lots with stock go first (soonest expiry); whatever is left
 * comes off the newest lot, which may go below zero (scan now, audit later).
 */
export async function take(item: SItem, branch: string, qty: number, meta: MoveMeta, userId: string | null): Promise<Part[]> {
  const parts: Part[] = [];
  let left = qty;
  for (const lot of fifo(lotsIn(item, branch))) {
    if (left <= 0) break;
    const now = await reread(lot.id, lot.qty);
    const t = Math.min(left, Math.max(0, now));
    if (t <= 0) continue;
    await setLot(lot.id, now - t);
    parts.push({ lotId: lot.id, take: t, moveId: await move(item, branch, lot.id, lot.cost, t, meta, userId) });
    left -= t;
  }
  if (left > 0) {
    let lot = receiveTarget(item, branch), newLot: SLot | undefined;
    if (lot) await setLot(lot.id, (await reread(lot.id, lot.qty)) - left);
    else { newLot = await newLotFor(item, branch, -left); lot = newLot; }
    parts.push({ lotId: lot.id, take: left, newLot, moveId: await move(item, branch, lot.id, lot.cost, left, meta, userId) });
  }
  return parts;
}

/** Add `qty` to a branch: newest lot there, or a new lot named for this month with the latest prices. */
export async function put(item: SItem, branch: string, qty: number, meta: MoveMeta, userId: string | null): Promise<Part[]> {
  const target = receiveTarget(item, branch);
  if (target) {
    await setLot(target.id, (await reread(target.id, target.qty)) + qty);
    return [{ lotId: target.id, take: qty, moveId: await move(item, branch, target.id, target.cost, qty, meta, userId) }];
  }
  const newLot = await newLotFor(item, branch, qty);
  return [{ lotId: newLot.id, take: qty, newLot, moveId: await move(item, branch, newLot.id, newLot.cost, qty, meta, userId) }];
}

async function move(item: SItem, branch: string, lotId: string, cost: number, qty: number, m: MoveMeta, userId: string | null) {
  const { data } = await supabase.from('stock_movements').insert({
    product_id: item.id, lot_id: lotId, branch_id: branch, movement_type: m.type, quantity: qty, unit_cost: cost, reason: m.reason, created_by: userId,
    ...(m.type === 'withdraw' ? { withdraw_type: m.wt ?? 'adjust', unit_price: m.unit ?? 0, total_amount: (m.unit ?? 0) * qty } : {}),
    ...(m.partnerId ? { partner_id: m.partnerId } : {}),
    ...(m.at ? { created_at: m.at } : {}),
  }).select('id').single();
  return (data as { id: string } | null)?.id ?? null;
}

// ---------- ขายรอวางบิล (Buddy at กม.9, Nikke at เอกมัย): every withdrawal also becomes an unpaid partner bill ----------

const partnerIds: Partial<Record<BillPartner, Promise<string | null>>> = {};
/** The partner row for Buddy / Nikke (created once if the shop does not have it yet). */
export function partnerId(p: BillPartner): Promise<string | null> {
  partnerIds[p] ??= (async () => {
    const { data } = await supabase.from('partners').select('id, name').ilike('name', BILL_PARTNERS[p].match).order('created_at').limit(1);
    if (data?.[0]) return (data[0] as { id: string }).id;
    const { data: made } = await supabase.from('partners').insert({ name: BILL_PARTNERS[p].label, is_credit_partner: true, is_active: true }).select('id').single();
    return (made as { id: string } | null)?.id ?? null;
  })();
  return partnerIds[p]!;
}
export const buddyId = () => partnerId('buddy');

async function billParts(item: SItem, branch: string, parts: Part[], unit: number, lot: string, ch: Channel, pid: string | null) {
  const rows = parts.filter((p) => p.moveId).map((p) => ({
    partner: ch.bill, partner_id: pid, product_id: item.id, product_name: item.name, product_sku: item.sku || item.barcode, product_image_url: item.image,
    lot_label: lot === 'เก่า' ? 'old' : 'new', quantity: p.take, unit_price: unit, discount_type: null, discount_value: 0, total_amount: unit * p.take,
    branch_id: branch, withdraw_type: ch.wt, stock_movement_id: p.moveId, bill_status: 'unpaid', is_billed: false,
  }));
  if (rows.length) await supabase.from('partner_bills').insert(rows);
}

/** Tag that ties a web scan to its row in the scan sheet (the sheet keeps the scan time to the second). */
export const tsTag = (ts: number) => `#${Math.floor(ts / 1000)}`;

/** Extra facts kept in a scan's reason: when (ties it to the sheet row), who, at which counter, and whether it was scanned in the sheet. */
export interface ScanOpts { ts?: number; who?: string; counter?: string; sheet?: boolean; unit?: number }
/** "ยิงเบิก · Shopee · ล็อตใหม่ · นิด · เคาต์เตอร์ Store · ชีต · #1763700000" */
const scanReason = (verb: string, ch: Channel, lot: string, o: ScanOpts) =>
  [verb, ch.name, `ล็อต${lot}`, o.who?.replace(/·/g, '').trim(), o.counter && `เคาต์เตอร์ ${o.counter}`, o.sheet && 'ชีต', o.ts && tsTag(o.ts)].filter(Boolean).join(' · ');

/** When a scan was last saved or undone: the background sheet check waits while scanning goes on. */
export const scanActivity = { at: 0 };

export async function takeOut(item: SItem, branch: string, qty: number, ch: Channel, lot: string, userId: string | null, o: ScanOpts = {}) {
  const pid = ch.bill ? await partnerId(ch.bill) : null;
  const unit = o.unit ?? unitPrice(item, ch);
  const parts = await take(item, branch, qty, { type: 'withdraw', wt: ch.wt, unit, reason: scanReason('ยิงเบิก', ch, lot, o), partnerId: pid }, userId);
  if (ch.bill) await billParts(item, branch, parts, unit, lot, ch, pid);
  return parts;
}
export const putIn = (item: SItem, branch: string, qty: number, ch: Channel, lot: string, userId: string | null, o: ScanOpts = {}) =>
  put(item, branch, qty, { type: 'receive', reason: scanReason('ยิงรับ', ch, lot, o) }, userId);

/** Counter-entry reasons: a cancel adds a row that puts the stock back, shown in the history next to the struck-through scan. */
export const RETURN_OUT = 'คืนจากยกเลิก';   // a cancelled เบิกออก: + back into stock
export const RETURN_IN = 'หักจากยกเลิก';    // a cancelled รับเข้า: − out of stock

/**
 * Mark a movement cancelled and log the stock put back:
 * the scan row stays (0 pieces, ฿0, "ยกเลิก(n) โดย … · …") and a new 'adjust' row records the n pieces returned,
 * "คืนจากยกเลิก · โดย … · <scan reason>", so the history shows both.
 */
async function markCancelled(id: string, n: number, by: string) {
  const { data } = await supabase.from('stock_movements').select('product_id, lot_id, branch_id, movement_type, reason, unit_cost').eq('id', id).maybeSingle();
  const m = data as { product_id: string; lot_id: string | null; branch_id: string; movement_type: string; reason: string | null; unit_cost: number | null } | null;
  if (!m) return;
  await supabase.from('stock_movements').update({ quantity: 0, total_amount: 0, reason: `${cancelTag(n, by)} · ${m.reason ?? ''}` }).eq('id', id);
  const { data: s } = await supabase.auth.getSession();
  await supabase.from('stock_movements').insert({
    product_id: m.product_id, lot_id: m.lot_id, branch_id: m.branch_id, movement_type: 'adjust', quantity: n, unit_cost: m.unit_cost,
    reason: `${m.movement_type === 'receive' ? RETURN_IN : RETURN_OUT}${by ? ` · โดย ${by.replace(/·/g, '')}` : ''} · ${m.reason ?? ''}`,
    created_by: s.session?.user.id ?? null,
  });
}

/** Cancel one saved movement as if undone in the web: stock back to its lot, row kept as "ยกเลิก(n) · …" at 0 pieces, bill removed. */
export async function cancelMove(id: string, by = ''): Promise<{ productId: string; lotId: string | null; qty: number; mode: Mode } | null> {
  const { data } = await supabase.from('stock_movements').select('id, product_id, lot_id, quantity, movement_type, reason').eq('id', id).maybeSingle();
  const m = data as { product_id: string; lot_id: string | null; quantity: number; movement_type: string; reason: string | null } | null;
  if (!m || !m.quantity || (m.reason ?? '').startsWith(CANCEL)) return null;
  const mode: Mode = m.movement_type === 'receive' ? 'in' : 'out';
  if (m.lot_id) { const now = await reread(m.lot_id, 0); await setLot(m.lot_id, mode === 'out' ? now + m.quantity : now - m.quantity); }
  await supabase.from('partner_bills').delete().eq('stock_movement_id', id);
  await markCancelled(id, m.quantity, by);
  return { productId: m.product_id, lotId: m.lot_id, qty: m.quantity, mode };
}

/**
 * Change the channel of a scan that is already saved (picked the wrong one): no cancel needed.
 * Stock does not move. The row gets the new channel's type and price, the reason names the new channel,
 * and a bill for Buddy / Nikke is removed or made to match. Out scans only get a new price; receipts just change name.
 * Returns the new reason, or null when the row cannot be changed (cancelled, not a scan).
 */
export async function changeChannel(id: string, item: SItem | undefined, ch: Channel, mode: Mode): Promise<{ reason: string; unit: number } | null> {
  const { data } = await supabase.from('stock_movements').select('id, branch_id, lot_id, quantity, reason').eq('id', id).maybeSingle();
  const m = data as { branch_id: string; lot_id: string | null; quantity: number; reason: string | null } | null;
  if (!m || !m.quantity || /^(ยกเลิก\(|คืนจากยกเลิก|หักจากยกเลิก)/.test(m.reason ?? '')) return null;
  const parts = (m.reason ?? '').split(' · ');
  if (!/^ยิง/.test(parts[0] ?? '') || parts.length < 2) return null;
  parts[1] = ch.name;
  const reason = parts.join(' · ');
  if (mode === 'in') { await supabase.from('stock_movements').update({ reason }).eq('id', id); return { reason, unit: 0 }; }
  const unit = item ? unitPrice(item, ch) : 0;
  const pid = ch.bill ? await partnerId(ch.bill) : null;
  const { error } = await supabase.from('stock_movements').update({ reason, withdraw_type: ch.wt ?? 'adjust', unit_price: unit, total_amount: unit * m.quantity, partner_id: pid }).eq('id', id);
  if (error) throw new Error(error.message);
  await supabase.from('partner_bills').delete().eq('stock_movement_id', id);
  if (ch.bill && item) await billParts(item, m.branch_id, [{ lotId: m.lot_id ?? '', take: m.quantity, moveId: id }], unit, (parts.find((x) => x.startsWith('ล็อต')) ?? '').slice(4), ch, pid);
  return { reason, unit };
}

export interface SheetCancel { ts: number; branch: string; sku: string; qty: number; by?: string }
export interface SheetCancelled { productId: string; lotId: string | null; qty: number; mode: Mode; ts: number; branch: string }
/** Result of one check of a scan sheet: rows = cancelled rows it holds (14 days), matched = web scans cancelled this time, missed = rows with no web scan found yet. */
export interface SheetSync { ok: boolean; msg: string; rows?: number; matched?: number; missed?: number }
/** Sheet rows already handled (v2: the first version gave up on rows it could not match), and failed tries per row. */
const DONE_KEY = 'aap:sheet-cancels-done:v2';
const TRIES_KEY = 'aap:sheet-cancels-tries';

/**
 * Rows cancelled in the scan sheets (Apps Script v10+) → cancel the same scans in the web.
 * Matched by the #ts tag, or for older scans by product + branch + type within ±30 s. Safe to run often: handled rows are remembered,
 * and a scan already cancelled is skipped. Returns what changed so the screen can update.
 */
export async function pullSheetCancels(
  urls: { out: string; in: string }, items: SItem[], branches: { id: string; name: string }[],
): Promise<{ changes: SheetCancelled[]; status: Partial<Record<Mode, SheetSync>> }> {
  const clean = (x: string) => x.replace(/[\s.]/g, '').toLowerCase();
  const nz = (c: string) => (/^\d+$/.test(c) ? c.replace(/^0+(?=\d)/, '') : c);
  const code = new Map<string, SItem>();
  for (const i of items) for (const c of [i.barcode, i.sku]) { const k = (c || '').trim(); if (k) { code.set(k, i); if (!code.has(nz(k))) code.set(nz(k), i); } }
  let done: string[] = [];
  try { done = JSON.parse(localStorage.getItem(DONE_KEY) || '[]'); } catch { /* private mode */ }
  const seen = new Set(done);
  let tries: Record<string, number> = {};
  try { tries = JSON.parse(localStorage.getItem(TRIES_KEY) || '{}'); } catch { /* private mode */ }
  const out: SheetCancelled[] = [];
  const status: Partial<Record<Mode, SheetSync>> = {};
  for (const m of ['out', 'in'] as const) {
    const url = urls[m].trim();
    if (!url) continue;
    let rows: SheetCancel[] = [];
    try {
      const r = await postSheet(url, { act: 'cancelled', days: 14 });
      if (!r.rows) { status[m] = { ok: false, msg: 'โค้ด Apps Script ยังเก่า (ต้อง v10)' }; continue; }
      rows = r.rows;
    } catch (e) {
      // A script older than v10 treats 'cancelled' as a scan with no branch and answers this error.
      const msg = e instanceof Error ? e.message : '';
      status[m] = { ok: false, msg: /ไม่พบชีตยิงของสาขา ""/.test(msg) ? 'โค้ด Apps Script ยังเก่า (ต้อง v10)' : msg || 'ติดต่อชีตไม่ได้' };
      continue;
    }
    let matched = 0, missed = 0, qErr = '';
    for (const r of rows) {
      const key = `${m}|${r.ts}|${r.sku}|${r.branch}`;
      if (seen.has(key) || (tries[key] ?? 0) >= 5) continue;
      if (/^เว็บ:/.test(r.by ?? '')) { seen.add(key); continue; } // cancelled by the web itself: already done here, never cancel again
      const item = code.get(r.sku) ?? code.get(nz(r.sku));
      const b = branches.find((x) => clean(x.name) === clean(r.branch));
      if (!item || !b) { seen.add(key); continue; } // product or branch not on the web: nothing to cancel
      const type = m === 'out' ? 'withdraw' : 'receive';
      // Already-cancelled rows are found too, so a scan cancelled on the web (and so in the sheet) counts as done.
      const base = (cols = 'id') => supabase.from('stock_movements').select(cols).eq('product_id', item.id).eq('branch_id', b.id).eq('movement_type', type);
      // Fuzzy match (older scans without #tag): same quantity only, one row only. A copy already cancelled on the web counts as done.
      const near = async (ms: number) => {
        const { data, error } = await base('id, created_at, quantity, reason').not('reason', 'like', '%#%').gte('created_at', new Date(r.ts - ms).toISOString()).lte('created_at', new Date(r.ts + ms).toISOString());
        if (error) qErr = error.message;
        return (data ?? []) as unknown as { id: string; created_at: string; quantity: number; reason: string | null }[];
      };
      const closest = (xs: { id: string; created_at: string }[]) => xs.sort((a, z) => Math.abs(+new Date(a.created_at) - r.ts) - Math.abs(+new Date(z.created_at) - r.ts))[0];
      const tagged = await base().like('reason', `%${tsTag(r.ts)}%`);
      if (tagged.error) qErr = tagged.error.message;
      let ids = ((tagged.data ?? []) as unknown as { id: string }[]).map((x) => x.id);
      if (!ids.length) {
        for (const ms of [30000, 180000]) {
          const c = await near(ms);
          if (c.some((x) => (x.reason ?? '').startsWith(`${CANCEL}(${r.qty})`))) { ids = []; seen.add(key); break; } // already cancelled here
          const live = closest(c.filter((x) => Number(x.quantity) === r.qty));
          if (live) { ids = [live.id]; break; }
        }
        if (seen.has(key)) continue;
      }
      if (!ids.length) { tries[key] = (tries[key] ?? 0) + 1; missed++; continue; } // try again next time (5 times)
      for (const id of ids) { const c = await cancelMove(id, r.by ? `${r.by} (ชีต)` : 'ชีต'); if (c) { out.push({ ...c, ts: r.ts, branch: b.id }); matched++; } }
      seen.add(key);
    }
    if (qErr) { status[m] = { ok: false, msg: `ค้นในเว็บไม่สำเร็จ: ${qErr}`, rows: rows.length, matched, missed }; continue; }
    status[m] = { ok: true, msg: '', rows: rows.length, matched, missed };
  }
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify([...seen].slice(-3000)));
    localStorage.setItem(TRIES_KEY, JSON.stringify(Object.fromEntries(Object.entries(tries).slice(-2000))));
  } catch { /* private mode */ }
  return { changes: out, status };
}

/** Reason prefix of a cancelled scan: "ยกเลิก(3) · ยิงเบิก · Shopee · ล็อตใหม่". */
export const CANCEL = 'ยกเลิก';
/** "ยกเลิก(3) โดย นิด" */
const cancelTag = (n: number, by: string) => `${CANCEL}(${n})${by ? ` โดย ${by.replace(/·/g, '')}` : ''}`;

/** Undo parts (newest first) up to `qty` pieces. Returns the parts actually undone (whole or split). Stock may go negative. */
export async function reverse(mode: Mode, parts: Part[], qty: number, by = ''): Promise<{ lotId: string; take: number }[]> {
  const done: { lotId: string; take: number }[] = [];
  let left = qty;
  for (let i = parts.length - 1; i >= 0 && left > 0; i--) {
    const p = parts[i];
    const back = Math.min(left, p.take);
    const now = await reread(p.lotId, 0);
    await setLot(p.lotId, mode === 'out' ? now + back : now - back);
    if (p.moveId) {
      if (back === p.take) {
        await supabase.from('partner_bills').delete().eq('stock_movement_id', p.moveId); // Buddy / Nikke bill, if any
        // Keep the row as a cancelled record (shown struck through in the history): 0 pieces and ฿0 so no report counts it,
        // the original quantity kept in the reason as "ยกเลิก(n) · …".
        await markCancelled(p.moveId, p.take, by);
      } else {
        await supabase.from('stock_movements').update({ quantity: p.take - back }).eq('id', p.moveId);
        const { data: b } = await supabase.from('partner_bills').select('id, unit_price').eq('stock_movement_id', p.moveId).maybeSingle();
        if (b) await supabase.from('partner_bills').update({ quantity: p.take - back, total_amount: Number((b as { unit_price: number }).unit_price) * (p.take - back) }).eq('id', (b as { id: string }).id);
      }
    }
    done.push({ lotId: p.lotId, take: back });
    left -= back;
  }
  return done;
}

/** Audit: set a branch's count to `target`. Returns the change made (+ in, − out). */
/** What the branch really holds right now (other people may have scanned since this screen loaded). */
export async function freshBranchQty(productId: string, branch: string, fallback: number): Promise<number> {
  const { data, error } = await supabase.from('lots').select('quantity').eq('product_id', productId).eq('branch_id', branch).eq('is_active', true);
  if (error || !data) return fallback;
  return (data as { quantity: number }[]).reduce((t, l) => t + Number(l.quantity || 0), 0);
}

export async function auditSet(item: SItem, branch: string, target: number, userId: string | null): Promise<{ diff: number; parts: Part[] }> {
  // The difference is worked out from the live number, not the one on screen: with several people scanning, the screen can be stale.
  const now = await freshBranchQty(item.id, branch, qtyOf(item, branch));
  const diff = target - now;
  if (!diff) return { diff, parts: [] };
  const meta: MoveMeta = { type: 'adjust', reason: `ออดิตปรับสต๊อก (${now} → ${target})` };
  const parts = diff > 0 ? await put(item, branch, diff, meta, userId) : await take(item, branch, -diff, meta, userId);
  return { diff, parts };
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

/** One history row for the sheet's bulk import (Apps Script v7+). unit = price (out) / cost (in) from the file, else the sheet works it out. */
export interface BulkRow { ts: number; branch: string; sku: string; ch: string; qty: number; unit: number | null; lot: string; user: string }
/** One product's count per branch name, for the sheet's syncStock (Apps Script v8+). alt = the other code (barcode) the sheet may use. */
export interface StockRow { sku: string; alt: string; qty: Record<string, number> }
export interface SheetMsg { act: 'set' | 'cancel' | 'ping' | 'bulk' | 'bulkClear' | 'syncStock' | 'cancelled' | 'sheetScans' | 'clearHistory'; days?: number; since?: number; ts?: number; counter?: number; branch?: string; ch?: string; lot?: string; sku?: string; qty?: number; user?: string; tag?: string; rows?: BulkRow[] | StockRow[] }
export interface SheetReply { ok: boolean; error?: string; after?: number; sheet?: string; version?: number; added?: number; dup?: number; noSku?: number; noBranch?: number; removed?: number; updated?: number; changed?: number; missing?: number; missingSample?: string[]; unknownBranch?: string[]; rows?: SheetCancel[] }

/** Post to the sheet's Apps Script. text/plain keeps it a simple request (Apps Script cannot answer a CORS preflight). */
export async function postSheet(url: string, msg: SheetMsg): Promise<SheetReply> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('กรุณาเข้าสู่ระบบใหม่');
  const res = await fetch(url, { method: 'POST', body: JSON.stringify({ token, ...msg }) });
  const out = await res.json().catch(() => ({ ok: false, error: 'สคริปต์ตอบกลับผิดรูปแบบ (ลิงก์ถูกไหม? ต้องลงท้าย /exec)' }));
  if (!out.ok) throw new Error(out.error || 'บันทึกลงชีตไม่สำเร็จ');
  return out;
}

// ---------- Lot expiry ----------

/** Set (or clear) the expiry date of one lot. "YYYY-MM-DD" or null. */
export async function setLotExpiry(lotId: string, date: string | null) {
  const { error } = await supabase.from('lots').update({ expiry_date: date }).eq('id', lotId);
  if (error) throw new Error(error.message);
}
/** The same change on the in-memory list. */
export const withExpiry = (items: SItem[], itemId: string, lotId: string, date: string | null): SItem[] =>
  items.map((i) => (i.id !== itemId ? i : { ...i, lots: i.lots.map((l) => (l.id === lotId ? { ...l, expiry: date } : l)) }));

// ---------- Transfer between branches ----------

export interface TransferLine { item: SItem; qty: number }
/**
 * Move stock from one branch to another: a withdrawal "โอนไปสาขาอื่น" at `from` and a receipt "โอนย้ายจากสาขาอื่น" at `to`,
 * tagged with the same time so both are found together. The scan sheets get the same two rows (เบิกออก / รับเข้า).
 * Returns the lot changes to apply on screen.
 */
export async function transferStock(lines: TransferLine[], from: { id: string; name: string }, to: { id: string; name: string }, who: string, userId: string | null) {
  const urls = await loadSheetUrls();
  const out: { item: SItem; taken: Part[]; put: Part[] }[] = [];
  const sheetErr: string[] = [];
  for (const ln of lines) {
    const ts = Date.now();
    const chOut: Channel = { name: 'โอนไปสาขาอื่น', bg: '', fg: '', price: 'none', wt: 'transfer_to_branch' };
    const chIn: Channel = { name: 'โอนย้ายจากสาขาอื่น', bg: '', fg: '' };
    const taken = await take(ln.item, from.id, ln.qty, { type: 'withdraw', wt: 'transfer_to_branch', unit: 0, reason: `ยิงเบิก · ${chOut.name} · ล็อตใหม่ · ${who} · ไป ${to.name} · ${tsTag(ts)}` }, userId);
    const putParts = await put(ln.item, to.id, ln.qty, { type: 'receive', reason: `ยิงรับ · ${chIn.name} · ล็อตใหม่ · ${who} · จาก ${from.name} · ${tsTag(ts)}` }, userId);
    out.push({ item: ln.item, taken, put: putParts });
    const sku = ln.item.sku || ln.item.barcode;
    // A short wait between lines keeps each sheet row's time (to the second) different.
    if (urls.out.trim()) await postSheet(urls.out.trim(), { act: 'set', ts, counter: 1, branch: from.name, ch: chOut.name, lot: 'ใหม่', sku, qty: ln.qty, user: `เว็บ:${who}` }).catch((e) => sheetErr.push(`เบิกออก ${ln.item.name}: ${e instanceof Error ? e.message : ''}`));
    if (urls.in.trim()) await postSheet(urls.in.trim(), { act: 'set', ts, counter: 1, branch: to.name, ch: chIn.name, lot: 'ใหม่', sku, qty: ln.qty, user: `เว็บ:${who}` }).catch((e) => sheetErr.push(`รับเข้า ${ln.item.name}: ${e instanceof Error ? e.message : ''}`));
    await new Promise((r) => setTimeout(r, 1100));
  }
  return { moved: out, sheetErr };
}
