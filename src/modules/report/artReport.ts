import * as XLSX from 'xlsx';
import { supabase } from '@/lib/supabase';
import { parseCsv, sheetDate } from '@/modules/ordercenter/sheetImport';

/**
 * รายงานพี่อาร์ท: storefront report built only from what the shop already records:
 *  - sales_records: the daily totals staff key in (บันทึกยอดขาย)
 *  - coupon_records datasets "store|<shop>|<date>": the POS files staff import (bills with their lines)
 *  - price_items + LINE OA sheet "02_Product_Master": cost / retail price by product code
 *  - LINE OA sheet (MPL-R01) "01_Order_Header_Entry" + "10_Target": LINE OA bills and the daily target
 * Nothing new is asked from staff; every figure is computed here.
 */

export const LINE_OA_SHEET_ID = '1lILkWwlUKYCQtj1p7LEVUrM4yS7Flt59D61RAQ6q408';
export const LINE_OA_SHEET_URL = `https://docs.google.com/spreadsheets/d/${LINE_OA_SHEET_ID}/edit`;
const GID = { header: '2089611706', target: '1101533558', master: '1454630128' };

export type Line = [string, string, number, number, number]; // code, name, qty, unit price, amount
export interface Bill { no: string; pay?: string; staff?: string; disc: number; net: number; lines: Line[]; date: string; shop: string }
export interface StoreDay { shop: string; date: string; net: number; bills: number; discount: number; detail: boolean; billList: Bill[] }
export interface SaleRec { branch_id: string; date: string; total_amount: number | null; bill_count: number | null; amount_storefront: number | null; amount_line_branch: number | null; amount_line_oa: number | null; target_amount: number | null }
export interface MasterItem { cost: number; retail: number; name: string }
export interface OaRow { date: string; branch: string; bill: string; amount: number; method: string }

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(String(v ?? '').replace(/,/g, '')) || 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
export const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const monthLabel = (ym: string) => `${TH_M[Number(ym.slice(5, 7)) - 1]} ${String(Number(ym.slice(0, 4)) + 543).slice(2)}`;
const daysIn = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
const shiftMonth = (ym: string, d: number) => { const t = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };
const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);

// ---------------- loading ----------------

export async function loadStoreMonth(month: string): Promise<StoreDay[]> {
  const { data, error } = await supabase.from('coupon_records').select('value').eq('store', 'datasets').like('key', `store|%|${month}-%`);
  if (error) throw new Error(error.message);
  const out: StoreDay[] = [];
  for (const { value: v } of (data ?? []) as { value: Record<string, unknown> }[]) {
    if (!v || v.kind !== 'store' || typeof v.date !== 'string' || !v.date.startsWith(month)) continue;
    const s = (v.summary ?? {}) as Record<string, unknown>;
    const shop = String(v.shopId ?? '');
    const raw = Array.isArray(v.bills) ? (v.bills as Omit<Bill, 'date' | 'shop'>[]) : null;
    out.push({
      shop, date: v.date, net: n(s.net), bills: n(s.bills), discount: n(s.discount), detail: !!raw,
      billList: (raw ?? []).map((b) => ({ ...b, lines: Array.isArray(b.lines) ? b.lines : [], date: v.date as string, shop })),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export async function loadShopNames(): Promise<Record<string, string>> {
  const { data } = await supabase.from('coupon_records').select('value').eq('store', 'meta').eq('key', 'settings').maybeSingle();
  const brs = (data as { value?: { value?: { branches?: { id: string; name: string }[] } } } | null)?.value?.value?.branches ?? [];
  return Object.fromEntries(brs.map((b) => [b.id, b.name]));
}

/** daily totals from the start of last year to the end of `month` (for MoM, YoY, YTD) */
export async function loadSales(month: string): Promise<{ recs: SaleRec[]; branches: Record<string, string> }> {
  const from = `${Number(month.slice(0, 4)) - 1}-01-01`, to = `${month}-${daysIn(month)}`;
  const recs: SaleRec[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await supabase.from('sales_records').select('branch_id, date, total_amount, bill_count, amount_storefront, amount_line_branch, amount_line_oa, target_amount')
      .gte('date', from).lte('date', to).order('date').range(i, i + 999);
    if (error) throw new Error(error.message);
    recs.push(...((data ?? []) as SaleRec[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  const { data: br } = await supabase.from('branches').select('id, name');
  return { recs, branches: Object.fromEntries(((br ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name])) };
}

async function sheetCsv(gid: string): Promise<string[][]> {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${LINE_OA_SHEET_ID}/export?format=csv&gid=${gid}`);
  if (!res.ok) throw new Error('เปิดชีต LINE OA ไม่ได้ (ชีตต้องแชร์แบบ "ทุกคนที่มีลิงก์ดูได้")');
  const t = await res.text();
  if (/^\s*<!doctype html|<html/i.test(t)) throw new Error('เปิดชีต LINE OA ไม่ได้ (ชีตต้องแชร์แบบ "ทุกคนที่มีลิงก์ดูได้")');
  return parseCsv(t).map((r) => r.map((c) => c.trim()));
}

/** cost / retail by product code: the shop's price sheet first, the LINE OA product master fills the gaps */
export async function loadMaster(): Promise<Map<string, MasterItem>> {
  const m = new Map<string, MasterItem>();
  try {
    for (let i = 0; ; i += 1000) {
      const { data, error } = await supabase.from('price_items').select('sku, name, cost, retail').range(i, i + 999);
      if (error) break;
      for (const r of (data ?? []) as { sku: string | null; name: string | null; cost: number | null; retail: number | null }[]) {
        const k = (r.sku ?? '').trim();
        if (k && (n(r.cost) || n(r.retail))) m.set(k, { cost: n(r.cost), retail: n(r.retail), name: r.name ?? '' });
      }
      if ((data?.length ?? 0) < 1000) break;
    }
  } catch { /* price sheet not reachable: LINE OA master only */ }
  try {
    for (const r of (await sheetCsv(GID.master)).slice(1)) {
      const k = r[0];
      if (!k || m.has(k)) continue;
      const cost = n(r[1]), retail = n(r[2]);
      if (cost || retail) m.set(k, { cost, retail, name: r[3] ?? '' });
    }
  } catch { /* sheet not shared: price sheet only */ }
  return m;
}

export async function loadLineOa(): Promise<{ rows: OaRow[]; target: number }> {
  const [h, t] = await Promise.all([sheetCsv(GID.header), sheetCsv(GID.target).catch(() => [] as string[][])]);
  const hi = h.findIndex((r) => r.includes('POS_Bill_No'));
  const hd = h[hi] ?? [];
  const c = (k: string) => hd.indexOf(k);
  const C = { date: c('Date'), branch: c('Branch'), bill: c('POS_Bill_No'), amount: c('POS_Bill_Amount'), method: c('Fulfillment_Method') };
  const rows: OaRow[] = [];
  for (const r of h.slice(hi + 1)) {
    const date = sheetDate(r[C.date] ?? '');
    if (!date) continue;
    rows.push({ date, branch: r[C.branch] ?? '', bill: (r[C.bill] ?? '').toUpperCase(), amount: n(r[C.amount]), method: r[C.method] ?? '' });
  }
  const tr = t.find((r) => /line oa daily sales target/i.test(r[0] ?? '') && /active/i.test(r[4] ?? 'active'));
  return { rows, target: tr ? n(tr[1]) || 12000 : 12000 };
}

// ---------------- 1. sales by branch ----------------

export interface BranchSales {
  id: string; name: string; month: number; bills: number; aov: number; target: number; targetPct: number | null;
  store: number; lineBranch: number; lineOa: number;
  prevSameDays: number; prevMonth: number; momPct: number | null;
  lastYearSameDays: number; lastYearMonth: number; yoyPct: number | null;
  ytd: number; lastYtd: number; ytdPct: number | null; lastDay: string; lastDayAmount: number; days: number;
}
const amt = (r: SaleRec) => n(r.total_amount) || n(r.amount_storefront) + n(r.amount_line_branch) + n(r.amount_line_oa);

export function salesByBranch(recs: SaleRec[], names: Record<string, string>, month: string) {
  const y = month.slice(0, 4), ly = String(Number(y) - 1), prev = shiftMonth(month, -1);
  const inMonth = recs.filter((r) => r.date.startsWith(month));
  const cut = inMonth.reduce((m, r) => (r.date > m ? r.date : m), `${month}-01`).slice(8); // last day keyed in this month
  const ids = [...new Set(recs.filter((r) => r.date.slice(0, 4) >= ly).map((r) => r.branch_id))];
  const sum = (rs: SaleRec[]) => rs.reduce((t, r) => t + amt(r), 0);
  const rows: BranchSales[] = ids.map((id) => {
    const mine = recs.filter((r) => r.branch_id === id);
    const cur = mine.filter((r) => r.date.startsWith(month));
    const m = sum(cur), bills = cur.reduce((t, r) => t + n(r.bill_count), 0), target = cur.reduce((t, r) => t + n(r.target_amount), 0);
    const prevAll = mine.filter((r) => r.date.startsWith(prev));
    const prevSame = prevAll.filter((r) => r.date.slice(8) <= cut);
    const lyAll = mine.filter((r) => r.date.startsWith(`${ly}${month.slice(4)}`));
    const lySame = lyAll.filter((r) => r.date.slice(8) <= cut);
    const ytd = sum(mine.filter((r) => r.date.startsWith(y) && r.date <= `${month}-${cut}`));
    const lastYtd = sum(mine.filter((r) => r.date.startsWith(ly) && r.date <= `${ly}${month.slice(4)}-${cut}`));
    const last = cur.reduce<SaleRec | null>((b, r) => (!b || r.date > b.date ? r : b), null);
    return {
      id, name: names[id] ?? id, month: m, bills, aov: bills ? m / bills : 0, target, targetPct: pct(m, target),
      store: cur.reduce((t, r) => t + n(r.amount_storefront), 0), lineBranch: cur.reduce((t, r) => t + n(r.amount_line_branch), 0), lineOa: cur.reduce((t, r) => t + n(r.amount_line_oa), 0),
      prevSameDays: sum(prevSame), prevMonth: sum(prevAll), momPct: pct(m - sum(prevSame), sum(prevSame)),
      lastYearSameDays: sum(lySame), lastYearMonth: sum(lyAll), yoyPct: pct(m - sum(lySame), sum(lySame)),
      ytd, lastYtd, ytdPct: pct(ytd - lastYtd, lastYtd), lastDay: last?.date ?? '', lastDayAmount: last ? amt(last) : 0, days: new Set(cur.map((r) => r.date)).size,
    };
  }).filter((r) => r.month || r.prevMonth || r.ytd).sort((a, b) => b.month - a.month);
  const dates = [...new Set(inMonth.map((r) => r.date))].sort();
  const daily = dates.map((d) => ({ date: d, by: Object.fromEntries(rows.map((b) => [b.id, sum(inMonth.filter((r) => r.date === d && r.branch_id === b.id))])), bills: inMonth.filter((r) => r.date === d).reduce((t, r) => t + n(r.bill_count), 0) }));
  return { rows, daily, cutDay: Number(cut) };
}

// ---------------- helpers on POS lines ----------------

export const PROMO_RE = /^([A-Z]{3})(\d{2})-\d+$/;
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** DEC26-044 → 2026-12 */
export const promoMonth = (code: string) => { const m = code.match(PROMO_RE); if (!m) return null; const i = MON.indexOf(m[1]); return i < 0 ? null : `20${m[2]}-${String(i + 1).padStart(2, '0')}`; };
const isBillDisc = (l: Line) => l[4] < 0 && (l[0] === '-' || /ส่วนลดบิล/.test(l[1]));
/** the baht value written in a coupon / marker name: "LINE OA ส่วนลด 50.-", "ลด30บาท", "รับส่วนลด100บาท" */
const discInName = (s: string) => { const m = [...s.matchAll(/(?:ส่วนลด|ลด)\s*([\d,]+)/g)].pop(); return m ? n(m[1]) : null; };
/** "ซื้อครบ 800 บาท" → 800 */
const minSpend = (s: string) => { const m = s.match(/ครบ\s*([\d,]+)\s*(?:บาท|฿|\.-)/); return m ? n(m[1]) : null; };
/** the promo price written in its name: "jerhigh 3ซอง 120บาท", "4 กป.115", "10แถม2(160)" */
export function priceInName(s: string): number | null {
  const m = s.trim().match(/(?:^|[\s.(])(\d{2,5})(?:\s*(?:บาท|฿|\.-))?\)?$/);
  if (!m) return null;
  const v = Number(m[1]);
  return v >= 20 ? v : null;
}

// ---------------- 2. promotions ----------------

export interface PromoRow {
  code: string; name: string; codeMonth: string | null; bills: number; qty: number; sales: number; discount: number;
  cost: number | null; profit: number | null; margin: number | null; shops: string[]; prices: number[]; advice: string; why: string;
}

export function promoAnalysis(days: StoreDay[], master: Map<string, MasterItem>, month: string, shopName: (id: string) => string): PromoRow[] {
  const m = new Map<string, { name: string; bills: Set<string>; qty: number; sales: number; discount: number; cost: number; costMiss: boolean; shops: Set<string>; prices: Map<number, number> }>();
  for (const d of days) for (const b of d.billList) for (const l of b.lines) {
    if (!PROMO_RE.test(l[0])) continue;
    const it = m.get(l[0]) ?? { name: l[1], bills: new Set(), qty: 0, sales: 0, discount: 0, cost: 0, costMiss: false, shops: new Set(), prices: new Map() };
    it.bills.add(`${b.shop}|${b.no}`); it.shops.add(shopName(b.shop));
    if (l[4] < 0) it.discount += -l[4];
    else {
      it.qty += l[2]; it.sales += l[4];
      const unit = l[2] ? r2(l[4] / l[2]) : l[3];
      it.prices.set(unit, (it.prices.get(unit) ?? 0) + l[2]);
      const c = master.get(l[0]);
      if (c?.cost) it.cost += c.cost * l[2]; else it.costMiss = true;
    }
    m.set(l[0], it);
  }
  return [...m.entries()].map(([code, it]) => {
    const codeMonth = promoMonth(code);
    const cost = it.costMiss || !it.qty ? null : it.cost;
    const profit = cost == null ? null : it.sales - it.discount - cost;
    const margin = profit == null || !it.sales ? null : (profit / it.sales) * 100;
    const bills = it.bills.size;
    let advice = 'ทำต่อ', why = '';
    if (codeMonth && codeMonth < month) { advice = 'หยุด / เช็ค'; why = `เป็นโปรเดือน ${monthLabel(codeMonth)} แต่ยังถูกขายเดือนนี้`; }
    else if (margin != null && margin < 0) { advice = 'หยุด'; why = 'ขาดทุน'; }
    else if (margin != null && margin < 10) { advice = 'ปรับ'; why = `กำไรต่ำ ${margin.toFixed(1)}%`; }
    else if (bills < 3 && it.sales < 1000) { advice = 'ปรับ / หยุด'; why = 'ขายได้น้อย (ต่ำกว่า 3 บิล)'; }
    else if (it.prices.size > 1) { advice = 'ทำต่อ (เช็คราคา)'; why = 'ขายหลายราคา'; }
    else why = margin == null ? 'ขายได้ดี · ยังไม่มีต้นทุนโปรในระบบ' : `กำไร ${margin.toFixed(1)}%`;
    return {
      code, name: it.name, codeMonth, bills, qty: it.qty, sales: r2(it.sales), discount: r2(it.discount), cost: cost == null ? null : r2(cost), profit: profit == null ? null : r2(profit), margin,
      shops: [...it.shops], prices: [...it.prices.keys()].sort((a, b) => a - b), advice, why,
    };
  }).sort((a, b) => b.sales - a.sales);
}

// ---------------- 3. discount audit ----------------

export interface DiscRow { date: string; shop: string; bill: string; staff: string; kind: string; code: string; name: string; amount: number; expected: number | null; ok: boolean; reason: string; billGross: number }

export function discountAudit(days: StoreDay[], month: string, shopName: (id: string) => string) {
  const rows: DiscRow[] = [];
  for (const d of days) for (const b of d.billList) {
    const gross = b.lines.reduce((t, l) => t + (l[4] > 0 ? l[4] : 0), 0);
    const markers = b.lines.filter((l) => l[4] === 0 && l[3] === 0 && !/^\d{8,}$/.test(l[0]) && discInName(l[1]) != null);
    const markSum = markers.reduce((t, l) => t + (discInName(l[1]) ?? 0) * (l[2] || 1), 0);
    const base = { date: b.date, shop: shopName(b.shop), bill: b.no, staff: b.staff ?? '', billGross: r2(gross) };
    let total = 0;
    if (b.disc > 0.009) {
      total += b.disc;
      const promo = b.lines.some((l) => PROMO_RE.test(l[0]));
      const ref = markers.map((l) => `${l[0]} ${l[1]}`).join(', ');
      if (markers.length) {
        const ok = Math.abs(markSum - b.disc) < 1;
        rows.push({ ...base, kind: 'ส่วนลดท้ายบิล', code: markers.map((l) => l[0]).join(', '), name: ref, amount: r2(b.disc), expected: markSum, ok, reason: ok ? 'ตรงตามที่ระบุ' : `ระบุไว้ ${markSum} แต่ลดจริง ${r2(b.disc)}` });
      } else rows.push({ ...base, kind: 'ส่วนลดท้ายบิล', code: '-', name: promo ? 'มีสินค้าโปรในบิล แต่ไม่มีรหัสส่วนลดอ้างอิง' : 'ไม่มีรหัสโปร/คูปองอ้างอิง', amount: r2(b.disc), expected: null, ok: false, reason: 'ส่วนลดนอกโปร (ไม่มีรหัสอ้างอิง)' });
    }
    for (const l of b.lines) {
      if (l[4] >= 0 || isBillDisc(l)) continue;
      const v = -l[4];
      total += v;
      const want = discInName(l[1]), min = minSpend(l[1]), pm = promoMonth(l[0]);
      const per = l[2] ? v / l[2] : v;
      let ok = true, reason = 'ตรงเงื่อนไข';
      if (want != null && Math.abs(want - per) >= 1) { ok = false; reason = `ชื่อคูปองลด ${want} แต่ลดจริง ${r2(per)}`; }
      else if (min != null && gross < min) { ok = false; reason = `ยอดซื้อ ${r2(gross)} ไม่ถึงเงื่อนไข ครบ ${min}`; }
      else if (pm && pm < month) { ok = false; reason = `ใช้รหัสโปรเดือน ${monthLabel(pm)} (หมดแล้ว)`; }
      else if (want == null && !pm && !/^VCH/i.test(l[0])) { ok = false; reason = 'ไม่ระบุมูลค่า/เงื่อนไขในรหัส'; }
      rows.push({ ...base, kind: /^VCH/i.test(l[0]) ? 'คูปอง (VCH)' : pm ? 'ส่วนลดรหัสโปร' : 'ส่วนลดรายการ', code: l[0], name: l[1], amount: r2(v), expected: want, ok, reason });
    }
    if (gross > 0 && total / gross > 0.3) rows.push({ ...base, kind: 'ทั้งบิล', code: '', name: `ลดรวม ${r2(total)} จากยอด ${r2(gross)}`, amount: 0, expected: null, ok: false, reason: `ส่วนลดสูงผิดปกติ ${((total / gross) * 100).toFixed(0)}% ของบิล` });
  }
  const sum = (rs: DiscRow[]) => r2(rs.reduce((t, r) => t + r.amount, 0));
  const bad = rows.filter((r) => !r.ok);
  return { rows, bad, total: sum(rows), badTotal: sum(bad), okTotal: sum(rows.filter((r) => r.ok)) };
}

// ---------------- 4. price check ----------------

export interface PriceRow { date: string; shop: string; bill: string; code: string; name: string; qty: number; unit: number; expected: number; source: string; diff: number; value: number; profitImpact: number }

export function priceCheck(days: StoreDay[], master: Map<string, MasterItem>, shopName: (id: string) => string) {
  // the usual price of each promo code this month (for codes whose name carries no price)
  const seen = new Map<string, Map<number, number>>();
  for (const d of days) for (const b of d.billList) for (const l of b.lines) {
    if (l[4] <= 0 || !l[2] || !PROMO_RE.test(l[0])) continue;
    const u = r2(l[4] / l[2]), m = seen.get(l[0]) ?? new Map<number, number>();
    m.set(u, (m.get(u) ?? 0) + 1); seen.set(l[0], m);
  }
  const mode = (code: string) => { const m = seen.get(code); if (!m) return null; const all = [...m.entries()].sort((a, b) => b[1] - a[1]); const cnt = all.reduce((t, x) => t + x[1], 0); return cnt >= 3 && all[0][1] / cnt >= 0.6 ? all[0][0] : null; };
  const rows: PriceRow[] = [];
  for (const d of days) for (const b of d.billList) for (const l of b.lines) {
    if (l[4] <= 0 || !l[2]) continue;
    const unit = r2(l[4] / l[2]);
    let expected: number | null = null, source = '';
    if (PROMO_RE.test(l[0])) {
      const p = priceInName(l[1]);
      if (p != null) { expected = p; source = 'ราคาในชื่อโปร'; }
      else { const md = mode(l[0]); if (md != null) { expected = md; source = 'ราคาที่ขายส่วนใหญ่ของโปรนี้'; } }
    } else {
      const mi = master.get(l[0]);
      if (mi?.retail) { expected = mi.retail; source = 'ราคาขายในใบราคา'; }
    }
    if (expected == null) continue;
    const diff = r2(unit - expected);
    if (Math.abs(diff) < 1) continue;
    const value = r2(diff * l[2]);
    rows.push({ date: b.date, shop: shopName(b.shop), bill: b.no, code: l[0], name: l[1], qty: l[2], unit, expected, source, diff, value, profitImpact: value });
  }
  rows.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const over = rows.filter((r) => r.diff > 0), under = rows.filter((r) => r.diff < 0);
  const s = (rs: PriceRow[]) => r2(rs.reduce((t, r) => t + r.value, 0));
  // grouped by code for reading on screen
  const g = new Map<string, { code: string; name: string; expected: number; source: string; prices: Set<number>; lines: number; qty: number; value: number }>();
  for (const r of rows) {
    const it = g.get(r.code) ?? { code: r.code, name: r.name, expected: r.expected, source: r.source, prices: new Set<number>(), lines: 0, qty: 0, value: 0 };
    it.prices.add(r.unit); it.lines += 1; it.qty += r.qty; it.value = r2(it.value + r.value); g.set(r.code, it);
  }
  return { rows, over, under, overValue: s(over), underValue: s(under), byCode: [...g.values()].sort((a, b) => Math.abs(b.value) - Math.abs(a.value)) };
}

// ---------------- 5. LINE OA ----------------

/** LINE OA branch label → the coupon web shop id, by the usual short names */
export function oaShop(label: string, shopIds: string[], shopName: (id: string) => string): string | null {
  const keys: [RegExp, RegExp][] = [[/fashion/i, /แฟชั่น/], [/chula/i, /จุฬา/], [/ekkamai|ekamai/i, /เอกมัย/], [/ramintra|km\.?\s*9/i, /กม|รามอินทรา/]];
  for (const [a, b] of keys) if (a.test(label)) return shopIds.find((id) => b.test(shopName(id)) || b.test(id)) ?? null;
  return null;
}

export function lineOaReport(oa: { rows: OaRow[]; target: number }, month: string, days: StoreDay[], recs: SaleRec[], shopName: (id: string) => string) {
  const rows = oa.rows.filter((r) => r.date.startsWith(month));
  const total = rows.reduce((t, r) => t + r.amount, 0);
  const billSet = new Set(rows.map((r) => r.bill).filter(Boolean));
  const lastDate = rows.reduce((m, r) => (r.date > m ? r.date : m), '');
  const daysElapsed = lastDate ? Number(lastDate.slice(8)) : 0;
  const daily = [...new Set(rows.map((r) => r.date))].sort().map((d) => {
    const rs = rows.filter((r) => r.date === d), s = rs.reduce((t, r) => t + r.amount, 0);
    return { date: d, sales: s, bills: rs.length, aov: rs.length ? s / rs.length : 0, target: oa.target, pct: pct(s, oa.target) };
  });
  const branches = [...new Set(rows.map((r) => r.branch))].map((b) => {
    const rs = rows.filter((r) => r.branch === b), s = rs.reduce((t, r) => t + r.amount, 0);
    return { branch: b || '-', sales: s, bills: rs.length, aov: rs.length ? s / rs.length : 0, share: pct(s, total) };
  }).sort((a, b) => b.sales - a.sales);
  const months = [...new Set(oa.rows.map((r) => r.date.slice(0, 7)))].sort().map((m) => {
    const rs = oa.rows.filter((r) => r.date.startsWith(m)), s = rs.reduce((t, r) => t + r.amount, 0);
    const last = rs.reduce((x, r) => (r.date > x ? r.date : x), '');
    const dd = m === month ? Number(last.slice(8) || 0) : daysIn(m);
    return { month: m, sales: s, bills: rs.length, aov: rs.length ? s / rs.length : 0, target: dd * oa.target, pct: pct(s, dd * oa.target), fullTarget: daysIn(m) * oa.target };
  });
  // double counting: the same POS bill in the LINE OA sheet and in the storefront POS file
  const posBills = new Map<string, Bill>();
  for (const d of days) for (const b of d.billList) posBills.set(b.no.toUpperCase(), b);
  const inPos = rows.filter((r) => posBills.has(r.bill)).map((r) => { const b = posBills.get(r.bill)!; return { ...r, posShop: shopName(b.shop), posDate: b.date, posNet: b.net, diff: r2(r.amount - b.net) }; });
  const dupSheet = [...billSet].filter((b) => rows.filter((r) => r.bill === b).length > 1);
  const storeNet = days.reduce((t, d) => t + d.net, 0);
  const inPosValue = inPos.reduce((t, r) => t + r.posNet, 0);
  const recOa = recs.filter((r) => r.date.startsWith(month)).reduce((t, r) => t + n(r.amount_line_oa), 0);
  const hasDetail = days.some((d) => d.detail);
  return {
    total, bills: rows.length, aov: rows.length ? total / rows.length : 0, target: oa.target, daysElapsed,
    targetToDate: daysElapsed * oa.target, targetMonth: daysIn(month) * oa.target, pctToDate: pct(total, daysElapsed * oa.target),
    daily, branches, months, inPos, inPosValue, dupSheet, storeNet, storeNetExOa: storeNet - inPosValue, recOa, hasDetail, rows,
  };
}

// ---------------- Excel ----------------

type Sheet = { name: string; rows: (string | number | null)[][]; widths?: number[] };
const pctTxt = (v: number | null) => (v == null ? '-' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`);
const ofTxt = (v: number | null) => (v == null ? '-' : `${v.toFixed(1)}%`);

export interface Report {
  month: string;
  sales: ReturnType<typeof salesByBranch> | null;
  promos: PromoRow[];
  disc: ReturnType<typeof discountAudit>;
  price: ReturnType<typeof priceCheck>;
  oa: ReturnType<typeof lineOaReport> | null;
  oaError: string;
  store: { shops: { name: string; net: number; bills: number; days: number; detailDays: number }[]; net: number; bills: number };
}

export function downloadExcel(r: Report) {
  const S: Sheet[] = [];
  const s = r.sales;
  const sum = (k: keyof BranchSales) => (s?.rows ?? []).reduce((t, x) => t + (Number(x[k]) || 0), 0);
  S.push({ name: 'สรุป', widths: [44, 18, 50], rows: [
    [`รายงานพี่อาร์ท · หน้าร้าน · ${monthLabel(r.month)}`], [],
    ['หัวข้อ', 'ตัวเลข', 'หมายเหตุ'],
    ['ยอดขายรวมทุกสาขา (บันทึกยอดขาย)', sum('month'), s ? `ถึงวันที่ ${s.cutDay}` : 'โหลดไม่ได้'],
    ['จำนวนบิล', sum('bills'), ''],
    ['เฉลี่ยต่อบิล', sum('bills') ? r2(sum('month') / sum('bills')) : 0, ''],
    ['เป้าเดือนนี้ (ตามที่บันทึก)', sum('target'), `ทำได้ ${ofTxt(pct(sum('month'), sum('target')))} ของเป้า`],
    ['เทียบเดือนก่อน (ช่วงวันเดียวกัน)', sum('prevSameDays'), pctTxt(pct(sum('month') - sum('prevSameDays'), sum('prevSameDays')))],
    ['เทียบปีก่อน (ช่วงวันเดียวกัน)', sum('lastYearSameDays'), pctTxt(pct(sum('month') - sum('lastYearSameDays'), sum('lastYearSameDays')))],
    [],
    ['ยอดตามไฟล์เครื่องขาย (ออเดอร์ที่นำเข้า)', r2(r.store.net), `${r.store.bills} บิล`],
    ['โปรโมชั่นที่ขายในเดือน', r.promos.length, `ยอดขายโปร ${r2(r.promos.reduce((t, p) => t + p.sales, 0))}`],
    ['ส่วนลดทั้งหมด', r.disc.total, ''],
    ['ส่วนลดไม่ตรงเงื่อนไข / นอกโปร', r.disc.badTotal, `${r.disc.bad.length} รายการ`],
    ['ขายเกินราคา (มูลค่า)', r.price.overValue, `${r.price.over.length} บรรทัด`],
    ['ขายต่ำกว่าราคา (มูลค่า · กระทบกำไร)', r.price.underValue, `${r.price.under.length} บรรทัด`],
    ['ยอด LINE OA', r.oa ? r2(r.oa.total) : '-', r.oa ? `${r.oa.bills} บิล · ทำได้ ${ofTxt(r.oa.pctToDate)} ของเป้าถึงวันนี้` : r.oaError],
    ['บิล LINE OA ที่อยู่ในยอดหน้าร้านด้วย', r.oa ? r2(r.oa.inPosValue) : '-', r.oa ? `${r.oa.inPos.length} บิล` : ''],
  ] });
  if (s) {
    S.push({ name: '1 ยอดขายรายสาขา', widths: [22, 14, 9, 11, 14, 9, 14, 14, 14, 14, 9, 14, 9, 14, 14, 9], rows: [
      ['สาขา', 'ยอดเดือนนี้', 'บิล', 'เฉลี่ย/บิล', 'เป้า', '% เป้า', 'หน้าร้าน', 'LINE สาขา', 'LINE OA', 'เดือนก่อน (วันเดียวกัน)', 'MoM', 'ปีก่อน (วันเดียวกัน)', 'YoY', 'ยอดสะสมปีนี้', 'ยอดสะสมปีก่อน', 'YTD'],
      ...s.rows.map((b) => [b.name, r2(b.month), b.bills, r2(b.aov), r2(b.target), ofTxt(b.targetPct), r2(b.store), r2(b.lineBranch), r2(b.lineOa), r2(b.prevSameDays), pctTxt(b.momPct), r2(b.lastYearSameDays), pctTxt(b.yoyPct), r2(b.ytd), r2(b.lastYtd), pctTxt(b.ytdPct)]),
    ] });
    S.push({ name: '1 ยอดรายวัน', rows: [['วันที่', ...s.rows.map((b) => b.name), 'รวม', 'บิล'], ...s.daily.map((d) => [d.date, ...s.rows.map((b) => r2(d.by[b.id] ?? 0)), r2(Object.values(d.by).reduce((t, v) => t + v, 0)), d.bills])] });
  }
  S.push({ name: '2 โปรโมชั่น', widths: [14, 40, 10, 7, 8, 12, 10, 12, 12, 9, 22, 14, 36], rows: [
    ['รหัสโปร', 'ชื่อ', 'เดือนโปร', 'บิล', 'จำนวน', 'ยอดขาย', 'ส่วนลด', 'ต้นทุน', 'กำไร', '% กำไร', 'สาขา', 'คำแนะนำ', 'เหตุผล'],
    ...r.promos.map((p) => [p.code, p.name, p.codeMonth ? monthLabel(p.codeMonth) : '', p.bills, p.qty, p.sales, p.discount, p.cost ?? 'ยังไม่มีต้นทุน', p.profit ?? '-', p.margin == null ? '-' : `${p.margin.toFixed(1)}%`, p.shops.join(', '), p.advice, p.why]),
  ] });
  S.push({ name: '3 ส่วนลดผิดปกติ', widths: [11, 16, 16, 8, 16, 14, 40, 10, 10, 36], rows: [
    ['วันที่', 'สาขา', 'เลขบิล', 'พนักงาน', 'ประเภท', 'รหัส', 'รายละเอียด', 'ส่วนลด', 'ควรเป็น', 'เหตุผล'],
    ...r.disc.bad.map((d) => [d.date, d.shop, d.bill, d.staff || '-', d.kind, d.code, d.name, d.amount, d.expected ?? '', d.reason]),
    [], ['รวมส่วนลดไม่ตรงเงื่อนไข', '', '', '', '', '', '', r.disc.badTotal],
  ] });
  S.push({ name: '3 ส่วนลดทั้งหมด', rows: [['วันที่', 'สาขา', 'เลขบิล', 'พนักงาน', 'ประเภท', 'รหัส', 'รายละเอียด', 'ส่วนลด', 'ยอดบิลก่อนลด', 'ผล'], ...r.disc.rows.filter((d) => d.amount).map((d) => [d.date, d.shop, d.bill, d.staff || '-', d.kind, d.code, d.name, d.amount, d.billGross, d.ok ? 'ผ่าน' : d.reason])] });
  S.push({ name: '4 ราคาไม่ตรง', widths: [11, 16, 16, 16, 40, 7, 10, 10, 22, 9, 11, 12], rows: [
    ['วันที่', 'สาขา', 'เลขบิล', 'รหัส', 'สินค้า', 'จำนวน', 'ราคาที่ขาย', 'ราคาที่ควรเป็น', 'อ้างอิง', 'ต่าง/ชิ้น', 'มูลค่าต่าง', 'ผลต่อกำไร'],
    ...r.price.rows.map((p) => [p.date, p.shop, p.bill, p.code, p.name, p.qty, p.unit, p.expected, p.source, p.diff, p.value, p.profitImpact]),
    [], ['ขายเกินราคา', '', '', '', '', '', '', '', '', '', r.price.overValue], ['ขายต่ำกว่าราคา', '', '', '', '', '', '', '', '', '', r.price.underValue],
  ] });
  if (r.oa) {
    const o = r.oa;
    S.push({ name: '5 LINE OA', widths: [40, 16, 30], rows: [
      ['หัวข้อ', 'ตัวเลข', 'หมายเหตุ'],
      ['ยอดขาย LINE OA', r2(o.total), `${o.bills} บิล`], ['เฉลี่ยต่อบิล', r2(o.aov), ''],
      ['เป้าถึงวันนี้', o.targetToDate, `${o.target}/วัน × ${o.daysElapsed} วัน · ทำได้ ${ofTxt(o.pctToDate)}`], ['เป้าทั้งเดือน', o.targetMonth, `ทำได้ ${ofTxt(pct(o.total, o.targetMonth))}`],
      ['LINE OA ที่บันทึกในบันทึกยอดขาย', r2(o.recOa), 'ช่อง LINE OA ของหน้าบันทึกยอดขาย'],
      ['บิล LINE OA ที่อยู่ในไฟล์เครื่องขายหน้าร้านด้วย', r2(o.inPosValue), `${o.inPos.length} บิล · อย่านับซ้ำ`],
      ['ยอดหน้าร้าน (ไฟล์เครื่องขาย)', r2(o.storeNet), ''], ['ยอดหน้าร้านหลังหักบิล LINE OA', r2(o.storeNetExOa), ''],
      ['เลขบิลซ้ำในชีต LINE OA', o.dupSheet.length, o.dupSheet.join(', ')],
      [], ['สาขา', 'ยอด', 'บิล', 'เฉลี่ย/บิล', 'สัดส่วน'], ...o.branches.map((b) => [b.branch, r2(b.sales), b.bills, r2(b.aov), ofTxt(b.share)]),
      [], ['เดือน', 'ยอด', 'บิล', 'เฉลี่ย/บิล', 'เป้า', '% เป้า'], ...o.months.map((m) => [monthLabel(m.month), r2(m.sales), m.bills, r2(m.aov), m.target, ofTxt(m.pct)]),
    ] });
    S.push({ name: '5 LINE OA รายวัน', rows: [['วันที่', 'ยอด', 'บิล', 'เฉลี่ย/บิล', 'เป้า', '% เป้า'], ...o.daily.map((d) => [d.date, r2(d.sales), d.bills, r2(d.aov), d.target, ofTxt(d.pct)])] });
    S.push({ name: '5 บิลซ้ำหน้าร้าน', rows: [['วันที่ (LINE OA)', 'สาขา (LINE OA)', 'เลขบิล', 'ยอด LINE OA', 'อยู่ในไฟล์สาขา', 'วันที่ในไฟล์', 'ยอดในไฟล์', 'ต่าง'], ...o.inPos.map((x) => [x.date, x.branch, x.bill, x.amount, x.posShop, x.posDate, x.posNet, x.diff])] });
  }
  const wb = XLSX.utils.book_new();
  for (const sh of S) {
    const ws = XLSX.utils.aoa_to_sheet(sh.rows);
    ws['!cols'] = (sh.widths ?? sh.rows[0]?.map(() => 14) ?? []).map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
  }
  XLSX.writeFile(wb, `รายงานพี่อาร์ท-หน้าร้าน-${r.month}.xlsx`);
}
