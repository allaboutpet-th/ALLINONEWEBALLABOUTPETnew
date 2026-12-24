import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { isBuddy } from '@/lib/branchKind';
import { brId, loose } from '@/modules/mobile/posSave';

/**
 * Days (a chosen month, up to yesterday; today too after 20:00) where a branch has no sales record (บันทึกยอดขาย)
 * and/or no storefront POS file imported. A branch that was closed that day can be marked "ร้านหยุด".
 */
export interface Missing { branchId: string; branchName: string; date: string; sales: boolean; pos: boolean }
const bkk = (d: Date) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => new Date(new Date(`${iso}T12:00:00Z`).getTime() + n * 86400e3).toISOString().slice(0, 10);

export function useMissingRecords(ym?: string) {
  const { user, branches, userBranchIds, hasRole } = useAuth();
  const [items, setItems] = useState<Missing[]>([]);
  const [tick, setTick] = useState(0);
  const senior = hasRole(['owner', 'super_admin', 'admin', 'manager']);

  useEffect(() => {
    if (!user) return;
    let off = false;
    void (async () => {
      const mine = branches.filter((b) => b.is_active && !isBuddy(b) && (senior || !userBranchIds?.length || userBranchIds.includes(b.id)));
      if (!mine.length) { setItems([]); return; }
      const now = new Date(), today = bkk(now);
      const last = Number(new Date(now.getTime() + 7 * 3600e3).toISOString().slice(11, 13)) >= 20 ? today : addDays(today, -1);
      // the chosen month (default: this month so far), never later than "last"
      const month = ym ?? today.slice(0, 7);
      const from = `${month}-01`;
      const monthEnd = addDays(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10), 0);
      const to = monthEnd < last ? monthEnd : last;
      const days: string[] = [];
      for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
      if (!days.length) { setItems([]); return; }
      try {
        const [sales, imps, set, closed] = await Promise.all([
          supabase.from('sales_records').select('branch_id, date').gte('date', from).lte('date', to).in('branch_id', mine.map((b) => b.id)),
          supabase.from('coupon_records').select('value').eq('store', 'imports').filter('value->>kind', 'eq', 'store').gte('value->>date', addDays(from, -62)).lte('value->>date', to),
          supabase.from('coupon_records').select('value').eq('store', 'meta').eq('key', 'settings').maybeSingle(),
          supabase.from('coupon_records').select('key').eq('store', 'meta').like('key', 'nosales:%'),
        ]);
        if (off || sales.error) return;
        const hasSale = new Set(((sales.data ?? []) as { branch_id: string; date: string }[]).map((r) => `${r.branch_id}|${r.date}`));
        const hasPos = new Set(((imps.data ?? []) as { value: { shopId: string; date: string; dateTo?: string } }[]).flatMap((r) => {
          const out: string[] = [];
          for (let d = r.value.date; d <= (r.value.dateTo || r.value.date) && out.length < 62; d = addDays(d, 1)) out.push(`${r.value.shopId}|${d}`);
          return out;
        }));
        const shops = (((set.data as { value?: { value?: { branches?: { id: string; name: string }[] } } } | null)?.value?.value?.branches) ?? []);
        const shopOf = (name: string) => (shops.find((s) => s.id === brId(name) || s.name.trim() === name.trim()) ?? shops.find((s) => loose(s.name) === loose(name)))?.id ?? brId(name);
        const skip = new Set(((closed.data ?? []) as { key: string }[]).map((r) => r.key.slice('nosales:'.length)));
        const out: Missing[] = [];
        for (const d of [...days].reverse()) for (const b of mine) {
          if (skip.has(`${b.id}|${d}`)) continue;
          const s = !hasSale.has(`${b.id}|${d}`), p = !hasPos.has(`${shopOf(b.name)}|${d}`);
          if (s || p) out.push({ branchId: b.id, branchName: b.name, date: d, sales: s, pos: p });
        }
        setItems(out);
      } catch { /* offline: no reminder */ }
    })();
    return () => { off = true; };
  }, [user, branches, userBranchIds, senior, tick, ym]);

  const markClosed = useCallback(async (m: Missing) => {
    const key = `nosales:${m.branchId}|${m.date}`;
    setItems((all) => all.filter((x) => !(x.branchId === m.branchId && x.date === m.date)));
    const { error } = await supabase.from('coupon_records').upsert({ store: 'meta', key, value: { key, value: { at: Date.now() } }, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'store,key' });
    if (error) setTick((t) => t + 1);
  }, [user]);

  return { items, markClosed, reload: () => setTick((t) => t + 1) };
}
