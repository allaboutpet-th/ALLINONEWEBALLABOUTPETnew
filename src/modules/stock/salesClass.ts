import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { parseReason } from './scan/reason';

/**
 * What counts as a real sale: stock going OUT for money.
 * Left out: transfers, audits and freebies (0 baht), cancelled scans (quantity 0), and sales to Buddy / Nikke (bill partners).
 */
export interface SaleRow { product_id: string; branch_id: string; quantity: number; total_amount: number; created_at: string }

export async function fetchSales(fromISO: string, toISO?: string): Promise<SaleRow[]> {
  const page = (k: number, count?: 'exact') => {
    let q = supabase.from('stock_movements').select('id, product_id, branch_id, quantity, total_amount, created_at, reason', count ? { count } : undefined)
      .eq('movement_type', 'withdraw').gt('total_amount', 0).gt('quantity', 0)
      .or('withdraw_type.is.null,withdraw_type.not.in.(buddy_credit,transfer_to_branch)')
      .gte('created_at', fromISO);
    if (toISO) q = q.lt('created_at', toISO);
    return q.order('id').range(k, k + 999);
  };
  const first = await page(0, 'exact');
  if (first.error) throw new Error(first.error.message);
  const total = first.count ?? (first.data?.length ?? 0);
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(total / 1000) - 1) }, async (_, k) => {
    const r = await page((k + 1) * 1000);
    if (r.error) throw new Error(r.error.message);
    return r.data ?? [];
  }));
  const out: SaleRow[] = [];
  for (const data of [first.data ?? [], ...rest]) {
    for (const r of data as (SaleRow & { reason: string | null })[]) {
      if (/บัดดี้|buddy|nik/i.test(parseReason(r.reason).ch)) continue;
      out.push({ product_id: r.product_id, branch_id: r.branch_id, quantity: Number(r.quantity), total_amount: Number(r.total_amount), created_at: r.created_at });
    }
  }
  return out;
}

export type Tier = 'best' | 'mid' | 'dead';
export const BEST_SHOTS = 15;
export const TIERS: { key: Tier; label: string; short: string; color: string; hint: string }[] = [
  { key: 'best', label: 'ขายดี', short: 'ขายดี', color: '#16A34A', hint: `ยิงออก ${BEST_SHOTS} ครั้งขึ้นไปใน 30 วัน` },
  { key: 'mid', label: 'ปานกลาง', short: 'กลาง', color: '#D97706', hint: 'มียิงออกภายใน 2 เดือน (60 วัน)' },
  { key: 'dead', label: 'ค้างคลัง', short: 'ค้าง', color: '#DC2626', hint: 'มีของแต่ไม่มียิงออกเลย 2 เดือน' },
];
export const tierUi = (t: Tier) => TIERS.find((x) => x.key === t)!;

/** Sales of one product: scans (ครั้ง), pieces and baht, for 30 and 60 days. */
export interface Sales { shots30: number; qty30: number; baht30: number; shots60: number; qty60: number; last: string }
const ZERO: Sales = { shots30: 0, qty30: 0, baht30: 0, shots60: 0, qty60: 0, last: '' };

let cache: { at: number; rows: SaleRow[] } | null = null;

/** 60 days of sales once (kept 5 minutes), then per product / per branch tiers. */
export function useSalesTiers(on = true) {
  const [rows, setRows] = useState<SaleRow[] | null>(cache && Date.now() - cache.at < 3e5 ? cache.rows : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const reload = useCallback(async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetchSales(new Date(Date.now() - 60 * 864e5).toISOString());
      cache = { at: Date.now(), rows: r }; setRows(r);
    } catch (e) { setErr(e instanceof Error ? e.message : 'โหลดยอดขายไม่สำเร็จ'); } finally { setBusy(false); }
  }, []);
  useEffect(() => { if (on && !rows) reload(); }, [on, rows, reload]);

  const by = useMemo(() => {
    const m = new Map<string, Map<string, Sales>>();
    const cut = Date.now() - 30 * 864e5;
    for (const r of rows ?? []) {
      const b = m.get(r.product_id) ?? new Map<string, Sales>();
      const s = b.get(r.branch_id) ?? { ...ZERO };
      const recent = new Date(r.created_at).getTime() >= cut;
      s.shots60++; s.qty60 += r.quantity;
      if (recent) { s.shots30++; s.qty30 += r.quantity; s.baht30 += r.total_amount; }
      if (r.created_at > s.last) s.last = r.created_at;
      b.set(r.branch_id, s); m.set(r.product_id, b);
    }
    return m;
  }, [rows]);

  const sales = useCallback((pid: string, branch: string | null): Sales => {
    const b = by.get(pid); if (!b) return ZERO;
    if (branch) return b.get(branch) ?? ZERO;
    const t = { ...ZERO };
    for (const s of b.values()) { t.shots30 += s.shots30; t.qty30 += s.qty30; t.baht30 += s.baht30; t.shots60 += s.shots60; t.qty60 += s.qty60; if (s.last > t.last) t.last = s.last; }
    return t;
  }, [by]);
  /** null = no sales and no stock (nothing to say). Dead stock only counts when there is stock. */
  const tier = useCallback((pid: string, branch: string | null, stock: number): Tier | null => {
    const s = sales(pid, branch);
    if (s.shots30 >= BEST_SHOTS) return 'best';
    if (s.shots60 > 0) return 'mid';
    return stock > 0 ? 'dead' : null;
  }, [sales]);
  return { ready: !!rows, busy, err, reload, sales, tier };
}
