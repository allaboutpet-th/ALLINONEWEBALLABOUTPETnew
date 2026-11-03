import { useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { TrendingUp, Package, Users, Wallet, Trophy, BarChart3, UserMinus, MessageCircle, Store } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { HelpIcon, DonutChart, MultiLineChart, JaggedLineChart } from '@/components/ui';
import { bangkokStartOfDay, bangkokEndOfDay, bangkokToday, toBangkokDate, enumerateDates } from '@/lib/timezone';
import { PLATFORM_COLORS, PLATFORM_LABELS, BRANCH_CHART_COLORS, fmtBaht, pctChange } from '../dashboardTypes';
import { CHART_PALETTE } from '@/components/ui/Charts';
import { ChartEmptyState } from '../dashboardHelpers';
import { TiltCard, CountUp, Sparkline, Delta, Panel } from '../exec';
import type { TabKey } from '../dashboardTypes';

interface OverviewData {
  totalSales: number;
  prevSales: number;
  stockValue: number;
  staffToday: number;
  staffOnLeave: number;
  lineOaOrderCount: number;
  lineOaSalesValue: number;
  prevRangeSales: number;
  dailyTotals: { date: string; amount: number }[];
  topProducts: { name: string; quantity: number; amount: number }[];
  channelBreakdown: { label: string; value: number; color: string }[];
  branchComparison: { name: string; id: string; color: string; dailyData: { date: string; amount: number }[] }[];
}

const EMPTY: OverviewData = {
  totalSales: 0, prevSales: 0, stockValue: 0, staffToday: 0, staffOnLeave: 0,
  lineOaOrderCount: 0, lineOaSalesValue: 0, prevRangeSales: 0, dailyTotals: [], topProducts: [],
  channelBreakdown: [], branchComparison: [],
};

const WITHDRAW_LABELS: Record<string, string> = {
  storefront: 'หน้าร้าน',
  line_branch: 'LINE สาขา',
  online_line: 'LINE OA',
  online_tiktok: 'TikTok',
  online_shopee: 'Shopee',
  online_lazada: 'Lazada',
  credit_partner: 'ขายรอวางบิล',
  cost_partner: 'ขายราคาทุน',
  express_spx: 'ส่งด่วน SPX',
  express_food: 'ส่งด่วนอาหาร',
  adjust: 'ปรับปรุง',
  claim: 'เคลม',
  refill_storefront: 'เติมหน้าร้าน',
  pook: 'ปุ๊ก',
  freebie: 'แถม',
};

const WITHDRAW_COLORS: Record<string, string> = {
  storefront: 'var(--brand)',
  line_branch: 'var(--c-blue)',
  online_line: 'var(--c-green)',
  online_tiktok: 'var(--c-teal)',
  online_shopee: 'var(--c-amber)',
  online_lazada: 'var(--c-pink)',
  credit_partner: 'var(--c-violet)',
  cost_partner: '#E5383B',
  express_spx: 'var(--c-teal)',
  express_food: 'var(--c-lime)',
};

export function OverviewTab({ dateRange, prevRange, branchId, userBranchIds, onNavigate }: {
  dateRange: { from: string; to: string };
  prevRange: { from: string; to: string };
  branchId: string | null;
  userBranchIds: string[] | null;
  onNavigate: (tab: TabKey) => void;
}) {
  const [data, setData] = useState<OverviewData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [filterBrand, setFilterBrand] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [brandOptions, setBrandOptions] = useState<string[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [isAllBranches, setIsAllBranches] = useState(!branchId);

  const branchFilter = useCallback((q: any) => {
    if (branchId) return q.eq('branch_id', branchId);
    if (userBranchIds && userBranchIds.length > 0) return q.in('branch_id', userBranchIds);
    return q;
  }, [branchId, userBranchIds]);

  useEffect(() => {
    setIsAllBranches(!branchId);
  }, [branchId]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const today = bangkokToday();
      const yDate = new Date(today + 'T00:00:00+07:00');
      yDate.setDate(yDate.getDate() - 1);
      const yStr = toBangkokDate(yDate);

      // Today's sales from sales_records
      let salesTodayQ = supabase.from('sales_records').select('total_amount').eq('date', today);
      salesTodayQ = branchFilter(salesTodayQ);
      const { data: salesData } = await salesTodayQ;
      const todaySales = (salesData ?? []).reduce((s, r) => s + Number(r.total_amount), 0);

      // Yesterday's sales
      let salesYQ = supabase.from('sales_records').select('total_amount').eq('date', yStr);
      salesYQ = branchFilter(salesYQ);
      const { data: salesYData } = await salesYQ;
      const prevSales = (salesYData ?? []).reduce((s, r) => s + Number(r.total_amount), 0);

      // Stock value
      let lotsQ = supabase.from('lots').select('quantity, cost_price').eq('is_active', true);
      if (branchId) lotsQ = lotsQ.eq('branch_id', branchId);
      else if (userBranchIds && userBranchIds.length > 0) lotsQ = lotsQ.in('branch_id', userBranchIds);
      const { data: lotsData } = await lotsQ;
      const stockValue = (lotsData ?? []).reduce((s, l) => s + (l.quantity || 0) * Number(l.cost_price || 0), 0);

      // Staff checked in today
      let attQ = supabase.from('attendance').select('id').gte('check_in_at', bangkokStartOfDay(today)).lte('check_in_at', bangkokEndOfDay(today));
      attQ = branchFilter(attQ);
      const { data: attData } = await attQ;
      const staffToday = (attData ?? []).length;

      // Staff on leave today
      const { data: leaveData } = await supabase.from('leave_requests')
        .select('id')
        .eq('status', 'approved')
        .lte('start_date', today)
        .gte('end_date', today);
      const staffOnLeave = (leaveData ?? []).length;

      // LINE OA orders today — from online_orders where platform = 'line'
      let lineOaQ = supabase.from('online_orders')
        .select('id, total_amount, customer_id')
        .eq('platform', 'line')
        .gte('created_at', bangkokStartOfDay(today))
        .lte('created_at', bangkokEndOfDay(today));
      lineOaQ = branchFilter(lineOaQ);
      const { data: lineOaData } = await lineOaQ;
      const lineOaRows = (lineOaData ?? []) as any[];
      const lineOaOrderCount = lineOaRows.length;
      const lineOaSalesValue = lineOaRows.reduce((s, r) => s + Number(r.total_amount || 0), 0);

      // Sales trend for date range from sales_records
      let rangeQ = supabase.from('sales_records').select('date, total_amount, amount_storefront, amount_line_branch, amount_line_oa')
        .gte('date', dateRange.from).lte('date', dateRange.to);
      rangeQ = branchFilter(rangeQ);
      const { data: rangeData } = await rangeQ;
      let prevQ = supabase.from('sales_records').select('total_amount').gte('date', prevRange.from).lte('date', prevRange.to);
      prevQ = branchFilter(prevQ);
      const { data: prevData } = await prevQ;
      const prevRangeSales = (prevData ?? []).reduce((s, r) => s + Number(r.total_amount), 0);
      const allDates = enumerateDates(dateRange.from, dateRange.to);
      const dailyMap = new Map<string, number>();
      for (const r of (rangeData ?? []) as any[]) dailyMap.set(r.date, (dailyMap.get(r.date) ?? 0) + Number(r.total_amount));
      const dailyTotals = allDates.map((d) => ({ date: d, amount: dailyMap.get(d) ?? 0 }));

      // Brand/category options for filters — products are not branch-scoped anymore
      const { data: optsData } = await supabase.from('products').select('brand, category');
      const optsRows = (optsData ?? []) as { brand: string | null; category: string | null }[];
      const brands = [...new Set(optsRows.map((r) => r.brand).filter(Boolean))].sort();
      setBrandOptions(brands);
      const cats = [...new Set(
        optsRows
          .filter((r) => !filterBrand || r.brand === filterBrand)
          .map((r) => r.category)
          .filter(Boolean)
      )].sort();
      setCategoryOptions(cats);

      // Top products from stock_movements (withdraw) with brand/category filter
      let topProdQ = supabase.from('stock_movements')
        .select('product_id, quantity, total_amount, withdraw_type, product:products(name, brand, category)')
        .eq('movement_type', 'withdraw')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to))
        .limit(500);
      topProdQ = branchFilter(topProdQ);
      const { data: topProdData } = await topProdQ;
      const prodMap = new Map<string, { name: string; quantity: number; amount: number }>();
      for (const m of (topProdData ?? []) as any[]) {
        const prod = m.product as any;
        if (filterBrand && prod?.brand !== filterBrand) continue;
        if (filterCategory && prod?.category !== filterCategory) continue;
        const name = prod?.name ?? 'ไม่ระบุ';
        const existing = prodMap.get(m.product_id) ?? { name, quantity: 0, amount: 0 };
        existing.quantity += Math.abs(m.quantity || 0);
        existing.amount += Number(m.total_amount || 0);
        prodMap.set(m.product_id, existing);
      }
      const topProducts = Array.from(prodMap.values()).sort((a, b) => b.amount - a.amount).slice(0, 5);

      // Channel breakdown from sales_records + stock_movements + online_orders
      const SALES_CHANNELS = new Set(['storefront', 'online_line', 'online_tiktok', 'online_shopee', 'online_lazada', 'express_spx', 'express_food', 'credit_partner', 'cost_partner']);
      const channelMap = new Map<string, number>();

      // 1. From sales_records (storefront + LINE OA)
      let totalStorefrontSr = 0;
      let totalLineBranchSr = 0;
      let totalLineOaSr = 0;
      for (const r of (rangeData ?? []) as any[]) {
        totalStorefrontSr += Number(r.amount_storefront || 0);
        totalLineBranchSr += Number(r.amount_line_branch || 0);
        totalLineOaSr += Number(r.amount_line_oa || 0);
      }
      if (totalStorefrontSr > 0) channelMap.set('storefront', totalStorefrontSr);
      // LINE สาขา is part of total_amount too; leaving it out made the donut total smaller than sales.
      if (totalLineBranchSr > 0) channelMap.set('line_branch', totalLineBranchSr);
      if (totalLineOaSr > 0) channelMap.set('online_line', totalLineOaSr);

      // 2. From stock_movements (only sales channels not already covered)
      for (const m of (topProdData ?? []) as any[]) {
        const wt = m.withdraw_type;
        if (!wt || !SALES_CHANNELS.has(wt)) continue;
        if (wt === 'storefront' && totalStorefrontSr > 0) continue;
        if (wt === 'online_line' && totalLineOaSr > 0) continue;
        channelMap.set(wt, (channelMap.get(wt) ?? 0) + Number(m.total_amount || 0));
      }

      // 3. From online_orders (by platform, skip LINE if already from sales_records)
      let onlineOrdersQ = supabase.from('online_orders')
        .select('platform, total_amount')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to));
      onlineOrdersQ = branchFilter(onlineOrdersQ);
      const { data: onlineOrdersData } = await onlineOrdersQ;
      for (const o of (onlineOrdersData ?? []) as any[]) {
        const platform = o.platform ?? 'other';
        const key = platform === 'line' ? 'online_line' : platform === 'tiktok' ? 'online_tiktok' : platform === 'shopee' ? 'online_shopee' : platform === 'lazada' ? 'online_lazada' : 'online_other';
        if (key === 'online_line' && totalLineOaSr > 0) continue;
        channelMap.set(key, (channelMap.get(key) ?? 0) + Number(o.total_amount || 0));
      }

      const channelBreakdown = Array.from(channelMap.entries())
        .filter(([_, v]) => v > 0)
        .map(([type, value]) => ({
          label: WITHDRAW_LABELS[type] ?? (type === 'online_other' ? 'ออนไลน์อื่นๆ' : type),
          value,
          color: WITHDRAW_COLORS[type] ?? '#94A3B8',
        }))
        .sort((a, b) => b.value - a.value);

      // Branch comparison (only when "all branches" selected)
      let branchComparison: OverviewData['branchComparison'] = [];
      if (!branchId) {
        let allBranchQ = supabase.from('sales_records')
          .select('date, total_amount, branch_id, branch:branches(id, name)')
          .gte('date', dateRange.from).lte('date', dateRange.to).limit(500);
        if (userBranchIds && userBranchIds.length > 0) allBranchQ = allBranchQ.in('branch_id', userBranchIds);
        const { data: allBranchData } = await allBranchQ;
        const branchMap = new Map<string, { name: string; id: string; dailyMap: Map<string, number> }>();
        for (const r of (allBranchData ?? []) as any[]) {
          const bId = r.branch_id ?? 'unknown';
          const branchData = Array.isArray(r.branch) ? r.branch[0] : r.branch;
          const bName = branchData?.name ?? 'ไม่ระบุ';
          if (!branchMap.has(bId)) branchMap.set(bId, { name: bName, id: bId, dailyMap: new Map() });
          const entry = branchMap.get(bId)!;
          entry.dailyMap.set(r.date, (entry.dailyMap.get(r.date) ?? 0) + Number(r.total_amount));
        }
        branchComparison = Array.from(branchMap.entries()).map(([id, entry], i) => ({
          name: entry.name, id,
          color: BRANCH_CHART_COLORS[i % BRANCH_CHART_COLORS.length],
          dailyData: allDates.map((d) => ({ date: d, amount: entry.dailyMap.get(d) ?? 0 })),
        }));
      }

      setData({
        totalSales: todaySales, prevSales, stockValue, staffToday, staffOnLeave,
        lineOaOrderCount, lineOaSalesValue, prevRangeSales, dailyTotals, topProducts,
        channelBreakdown, branchComparison,
      });
      setLoading(false);
    })();
  }, [branchId, userBranchIds, branchFilter, dateRange.from, dateRange.to, prevRange.from, prevRange.to, filterBrand, filterCategory]);

  const salesChange = pctChange(data.totalSales, data.prevSales);
  const rangeTotal = data.dailyTotals.reduce((s, d) => s + d.amount, 0);
  const rangeChange = pctChange(rangeTotal, data.prevRangeSales);
  const days = Math.max(1, data.dailyTotals.length);
  const avgDay = rangeTotal / days;
  const best = data.dailyTotals.reduce((b, d) => (d.amount > b.amount ? d : b), { date: '', amount: 0 });
  const spark = data.dailyTotals.map((d) => d.amount);
  const branchRank = data.branchComparison
    .map((b) => ({ name: b.name, color: b.color, total: b.dailyData.reduce((s, d) => s + d.amount, 0) }))
    .sort((a, b) => b.total - a.total);
  const branchMax = Math.max(1, ...branchRank.map((b) => b.total));
  const channelTotal = data.channelBreakdown.reduce((s, c) => s + c.value, 0);
  const topTotal = data.topProducts.reduce((s, x) => s + x.amount, 0) || 1;
  const thDay = (d: string) => new Date(`${d}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' });
  const skeleton = <span className="inline-block h-7 w-24 animate-pulse rounded-lg bg-[var(--bg)]" />;

  const kpis = [
    { label: 'ยอดขายช่วงที่เลือก', value: rangeTotal, fmt: fmtBaht, delta: rangeChange, deltaLabel: 'vs ช่วงก่อน', icon: TrendingUp, go: 'sales' as TabKey, spark: true },
    { label: 'ยอดขายวันนี้', value: data.totalSales, fmt: fmtBaht, delta: salesChange, deltaLabel: 'vs เมื่อวาน', icon: BarChart3, go: 'sales' as TabKey },
    { label: 'เฉลี่ยต่อวัน', value: avgDay, fmt: fmtBaht, sub: best.amount ? `สูงสุด ${thDay(best.date)} · ${fmtBaht(best.amount)}` : undefined, icon: Trophy, go: 'sales' as TabKey },
    { label: 'มูลค่าสต็อก', value: data.stockValue, fmt: fmtBaht, sub: 'คงเหลือ × ต้นทุน', icon: Package, go: 'stock' as TabKey },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* KPI band: the first card is the headline (dark, wide), the rest support it */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpis.map((k, i) => {
          const head = i === 0;
          return (
            <TiltCard key={k.label} delay={i * 0.06} onClick={() => onNavigate(k.go)}
              className={`rounded-[24px] p-4 sm:p-5 ${head ? 'col-span-2 text-white shadow-[0_18px_40px_rgb(var(--brand-rgb)/.3)] lg:col-span-1' : i === 3 ? 'm-card col-span-2 lg:col-span-1' : 'm-card'}`}>
              {head && <span aria-hidden className="absolute inset-0 -z-0" style={{ background: 'linear-gradient(150deg, #1F2430, #2B3142 55%, var(--brand-600))' }} />}
              <div className="relative">
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-sm font-medium ${head ? 'text-white/75' : 'text-[var(--ink-2)]'}`}>{k.label}</p>
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${head ? 'bg-white/15' : 'bg-[var(--brand-50)] text-[var(--brand)]'}`}><k.icon size={18} /></span>
                </div>
                <p className={`num mt-2 whitespace-nowrap text-[clamp(20px,5.4vw,30px)] font-extrabold leading-none tracking-tight ${head ? '' : 'text-[var(--ink)]'}`}>
                  {loading ? skeleton : <CountUp value={k.value} format={k.fmt} />}
                </p>
                <div className="mt-2 flex min-h-[22px] flex-wrap items-center gap-2 text-xs">
                  {!loading && k.delta !== undefined && <Delta pct={k.delta} label={k.deltaLabel} onDark={head} />}
                  {!loading && k.sub && <span className={head ? 'text-white/70' : 'text-[var(--ink-3)]'}>{k.sub}</span>}
                </div>
                {k.spark && !loading && <div className="mt-3 text-[var(--brand)]"><Sparkline values={spark} color="#fff" height={44} /></div>}
              </div>
            </TiltCard>
          );
        })}
      </div>

      {/* Trend (wide) + team today (narrow) */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
        <Panel eyebrow="Sales movement" title={<>แนวโน้มยอดขายรายวัน<HelpIcon text="ยอดขายรวมรายวันในช่วงเวลาที่เลือก จากบันทึกยอดขาย เส้นประคือค่าเฉลี่ย" /></>}
          action={!loading && <Delta pct={rangeChange} label="vs ช่วงก่อน" />} className="lg:col-span-8">
          {loading ? <div className="h-[270px] animate-pulse rounded-2xl bg-[var(--bg)]" />
            : data.dailyTotals.every((d) => d.amount === 0) ? (
              <ChartEmptyState icon={<TrendingUp className="h-6 w-6" />} message="จะแสดงเมื่อมีบันทึกยอดขายในช่วงเวลานี้" />
            ) : (
              <JaggedLineChart data={data.dailyTotals.map((d) => ({ label: thDay(d.date), value: d.amount }))} color="var(--brand)" height={270} valueFormatter={(v) => fmtBaht(v)} metricLabel="ยอดขายรวม" />
            )}
        </Panel>

        <Panel eyebrow="Team today" title="ทีมงานวันนี้" className="lg:col-span-4" delay={0.05}>
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'เข้างานแล้ว', value: data.staffToday, icon: Users, tone: 'var(--success)', go: 'workforce' as TabKey },
              { label: 'ลา / หยุด', value: data.staffOnLeave, icon: UserMinus, tone: 'var(--c-amber)', go: 'workforce' as TabKey },
              { label: 'ออเดอร์ LINE OA', value: data.lineOaOrderCount, icon: MessageCircle, tone: 'var(--c-green)', go: 'customers' as TabKey },
              { label: 'ยอด LINE OA', value: data.lineOaSalesValue, icon: Wallet, tone: 'var(--c-blue)', go: 'customers' as TabKey, baht: true },
            ].map((s) => (
              <button key={s.label} onClick={() => onNavigate(s.go)} className="group rounded-2xl bg-[var(--bg)] p-3 text-left transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(17,24,39,.08)]">
                <span className="grid h-8 w-8 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${s.tone} 14%, transparent)`, color: s.tone }}><s.icon size={16} /></span>
                <p className="mt-2 text-xs text-[var(--ink-2)]">{s.label}</p>
                <p className="num truncate text-xl font-bold text-[var(--ink)]">{loading ? '–' : <CountUp value={s.value} format={(n) => (s.baht ? fmtBaht(n) : Math.round(n).toLocaleString('th-TH'))} />}</p>
              </button>
            ))}
          </div>
        </Panel>
      </div>

      {/* Products (wide) + channel mix */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
        <Panel eyebrow="Best sellers" className="lg:col-span-7"
          title={<><Trophy className="h-4 w-4 text-[var(--c-amber)]" />สินค้าขายดี Top 5<HelpIcon text="สินค้าที่มียอดเบิกขายสูงสุดในช่วงเวลาที่เลือก" /></>}
          action={
            <div className="flex gap-2">
              <select aria-label="แบรนด์" value={filterBrand} onChange={(e) => { setFilterBrand(e.target.value); setFilterCategory(''); }} className="min-h-[36px] max-w-[8.5rem] rounded-full bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--ink-2)] outline-none">
                <option value="">ทุกแบรนด์</option>
                {brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
              <select aria-label="หมวดหมู่" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="min-h-[36px] max-w-[8.5rem] rounded-full bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--ink-2)] outline-none">
                <option value="">ทุกหมวด</option>
                {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          }>
          {loading ? <div className="h-48 animate-pulse rounded-2xl bg-[var(--bg)]" />
            : data.topProducts.length === 0 ? (
              <ChartEmptyState icon={<Trophy className="h-6 w-6" />} message="จะแสดงเมื่อมีรายการขายในช่วงเวลาที่เลือก" />
            ) : (
              <ol className="space-y-2.5">
                {data.topProducts.map((p, i) => (
                  <li key={p.name + i} className="flex items-center gap-3">
                    <span className={`num grid h-8 w-8 shrink-0 place-items-center rounded-xl text-sm font-extrabold ${i === 0 ? 'text-white' : 'bg-[var(--bg)] text-[var(--ink-2)]'}`} style={i === 0 ? { background: 'var(--brand-grad)' } : undefined}>{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[var(--ink)]">{p.name}</p>
                        <p className="num shrink-0 text-sm font-bold text-[var(--ink)]">{fmtBaht(p.amount)}</p>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg)]">
                          <motion.div className="h-full rounded-full" style={{ background: CHART_PALETTE[i % CHART_PALETTE.length] }}
                            initial={{ width: 0 }} whileInView={{ width: `${(p.amount / data.topProducts[0].amount) * 100}%` }} viewport={{ once: true }}
                            transition={{ delay: 0.1 + i * 0.07, duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
                        </div>
                        <span className="num w-24 shrink-0 text-right text-xs text-[var(--ink-3)]">{p.quantity.toLocaleString('th-TH')} ชิ้น · {((p.amount / topTotal) * 100).toFixed(0)}%</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
        </Panel>

        <Panel eyebrow="Channel mix" title={<>สัดส่วนตามช่องทาง<HelpIcon text="ยอดขายแยกตามช่องทาง ซ่อนช่องทางที่ยอดเป็น 0" /></>} className="lg:col-span-5" delay={0.05}>
          {loading ? <div className="h-48 animate-pulse rounded-2xl bg-[var(--bg)]" />
            : data.channelBreakdown.length === 0 ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมียอดขายในช่วงเวลานี้" />
            ) : (
              <DonutChart data={data.channelBreakdown.map((c) => ({ label: c.label, value: c.value, color: c.color }))} centerLabel="ยอดรวม" centerValue={fmtBaht(channelTotal)} />
            )}
        </Panel>
      </div>

      {/* Branch league table + daily comparison, only for "all branches" */}
      {isAllBranches && (
        <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
          <Panel eyebrow="Branch ranking" title="อันดับสาขา" className="lg:col-span-5">
            {loading ? <div className="h-40 animate-pulse rounded-2xl bg-[var(--bg)]" />
              : branchRank.length === 0 ? <ChartEmptyState icon={<Store className="h-6 w-6" />} message="ยังไม่มียอดขายของสาขาในช่วงนี้" />
              : (
                <ol className="space-y-3">
                  {branchRank.map((b, i) => (
                    <li key={b.name}>
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2 font-semibold text-[var(--ink)]">
                          <span className="num text-xs text-[var(--ink-3)]">{String(i + 1).padStart(2, '0')}</span>
                          <span className="truncate">{b.name}</span>
                        </span>
                        <span className="num shrink-0 font-bold text-[var(--ink)]">{fmtBaht(b.total)}</span>
                      </div>
                      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--bg)]">
                        <motion.div className="h-full rounded-full" style={{ background: b.color }} initial={{ width: 0 }} whileInView={{ width: `${(b.total / branchMax) * 100}%` }} viewport={{ once: true }}
                          transition={{ delay: i * 0.08, duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
          </Panel>
          <Panel eyebrow="Branch trend" title={<>ยอดขายรายวันแต่ละสาขา<HelpIcon text="เปรียบเทียบยอดขายรายวันของแต่ละสาขา (สูงสุด 5 สาขา)" /></>} className="lg:col-span-7" delay={0.05}>
            {loading ? <div className="h-[220px] animate-pulse rounded-2xl bg-[var(--bg)]" />
              : data.branchComparison.length === 0 ? <ChartEmptyState icon={<TrendingUp className="h-6 w-6" />} message="จะแสดงเมื่อมียอดขายจากหลายสาขา" />
              : (
                <MultiLineChart series={data.branchComparison.slice(0, 5).map((b) => ({
                  label: b.name, color: b.color,
                  points: b.dailyData.map((d) => ({ label: thDay(d.date), value: d.amount })),
                }))} height={220} valueFormatter={(v) => fmtBaht(v)} />
              )}
          </Panel>
        </div>
      )}
    </div>
  );
}
