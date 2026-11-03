import { useEffect, useState, useCallback } from 'react';
import { TrendingUp, Package, Users, Wallet, ArrowRight, Trophy, BarChart3, UserMinus, MessageCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, StatCard, HelpIcon, LineChart, DonutChart, BarChart, MultiLineChart, JaggedLineChart } from '@/components/ui';
import { bangkokStartOfDay, bangkokEndOfDay, bangkokToday, toBangkokDate, enumerateDates } from '@/lib/timezone';
import { PLATFORM_COLORS, PLATFORM_LABELS, BRANCH_CHART_COLORS, fmtBaht, pctChange } from '../dashboardTypes';
import { CHART_PALETTE } from '@/components/ui/Charts';
import { ChangeBadge, ChartEmptyState } from '../dashboardHelpers';
import type { TabKey } from '../dashboardTypes';

interface OverviewData {
  totalSales: number;
  prevSales: number;
  stockValue: number;
  staffToday: number;
  staffOnLeave: number;
  lineOaOrderCount: number;
  lineOaSalesValue: number;
  dailyTotals: { date: string; amount: number }[];
  topProducts: { name: string; quantity: number; amount: number }[];
  channelBreakdown: { label: string; value: number; color: string }[];
  branchComparison: { name: string; id: string; color: string; dailyData: { date: string; amount: number }[] }[];
}

const EMPTY: OverviewData = {
  totalSales: 0, prevSales: 0, stockValue: 0, staffToday: 0, staffOnLeave: 0,
  lineOaOrderCount: 0, lineOaSalesValue: 0, dailyTotals: [], topProducts: [],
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

export function OverviewTab({ dateRange, branchId, userBranchIds, onNavigate }: {
  dateRange: { from: string; to: string };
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
        lineOaOrderCount, lineOaSalesValue, dailyTotals, topProducts,
        channelBreakdown, branchComparison,
      });
      setLoading(false);
    })();
  }, [branchId, userBranchIds, branchFilter, dateRange.from, dateRange.to, filterBrand, filterCategory]);

  if (loading) return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /></div>;

  const salesChange = pctChange(data.totalSales, data.prevSales);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="label-mono text-primary-600">Today at a glance</p>
          <h3 className="mt-1 font-display text-lg font-semibold text-primary-900 dark:text-primary-50">ตัวเลขสำคัญของวันนี้</h3>
        </div>
        <p className="hidden text-xs text-surface-400 sm:block">กดดูรายละเอียดจากการ์ดทางลัดด้านล่าง</p>
      </div>

      {/* Asymmetric hero row: compact metrics + larger trend canvas */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="h-full rounded-2xl border border-surface-200 bg-white p-4 shadow-[0_8px_30px_rgba(30,58,138,0.04)] dark:border-surface-700 dark:bg-surface-900">
            <div className="grid grid-cols-2 gap-3">
              <CompactMetric label="ยอดขายวันนี้" value={fmtBaht(data.totalSales)} icon={<TrendingUp className="h-4 w-4" />} trend={salesChange} trendLabel="vs เมื่อวาน" hint={fmtBaht(data.prevSales)} />
              <CompactMetric label="มูลค่าสต็อก" value={fmtBaht(data.stockValue)} icon={<Package className="h-4 w-4" />} hint="คงเหลือ × ต้นทุน" />
              <CompactMetric label="เข้างานวันนี้" value={String(data.staffToday)} icon={<Users className="h-4 w-4" />} hint="คนเช็คอินแล้ว" />
              <CompactMetric label="ลา/หยุดวันนี้" value={String(data.staffOnLeave)} icon={<UserMinus className="h-4 w-4" />} hint="วันลาอนุมัติแล้ว" />
              <CompactMetric label="LINE OA วันนี้" value={String(data.lineOaOrderCount)} icon={<MessageCircle className="h-4 w-4" />} hint="คำสั่งซื้อผ่าน LINE" />
              <CompactMetric label="ยอดขาย OA" value={fmtBaht(data.lineOaSalesValue)} icon={<Wallet className="h-4 w-4" />} hint="มูลค่าจาก LINE OA" />
            </div>
          </div>
        </div>

        <div className="lg:col-span-8">
          <div className="h-full rounded-2xl border border-surface-200 bg-white p-5 shadow-[0_8px_30px_rgba(30,58,138,0.04)] dark:border-surface-700 dark:bg-surface-900">
            <div className="flex items-center justify-between">
              <div>
                <p className="label-mono text-primary-600">Sales movement / {dateRange.from} — {dateRange.to}</p>
                <h3 className="mt-1 font-display text-lg font-semibold text-primary-900 dark:text-primary-50 flex items-center gap-1.5">
                  แนวโน้มยอดขายรวมรายวัน
                <HelpIcon text="ยอดขายรวมรายวันในช่วงเวลาที่เลือก จากบันทึกยอดขาย (บันทึกยอดขาย)" />
                </h3>
              </div>
              {salesChange !== null && (
                <span className={`inline-flex items-center gap-1 text-xs font-medium ${salesChange >= 0 ? 'text-success-600' : 'text-error-500'}`}>
                  {salesChange >= 0 ? '+' : ''}{salesChange.toFixed(1)}% vs last week
                </span>
              )}
            </div>
            {data.dailyTotals.every((d) => d.amount === 0) ? (
              <ChartEmptyState icon={<TrendingUp className="h-6 w-6" />} message="จะแสดงเมื่อมีบันทึกยอดขายในช่วงเวลานี้" />
            ) : (
              <div className="mt-4">
                <JaggedLineChart
                  data={data.dailyTotals.map((d) => ({ label: d.date.slice(5), value: d.amount }))}
                  color="#FF6A13"
                  height={270}
                  valueFormatter={(v) => fmtBaht(v)}
                  metricLabel="ยอดขายรวมรายวัน"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ranked products get more room than the channel summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-7">
        <Card animate className="lg:col-span-4">
          <CardBody>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-primary-900 dark:text-primary-50 flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-warning-500" />
                สินค้าขายดี Top 5
                <HelpIcon text="สินค้าที่มียอดเบิกออกสูงสุดในช่วงเวลาที่เลือก จากการเคลื่อนไหวสต็อก (withdraw)" />
              </h3>
              <div className="flex gap-2">
                <select value={filterBrand} onChange={(e) => { setFilterBrand(e.target.value); setFilterCategory(''); }} className="input-field w-28 text-xs">
                  <option value="">แบรนด์ทั้งหมด</option>
                  {brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
                <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="input-field w-28 text-xs" disabled={!filterBrand && categoryOptions.length === 0}>
                  <option value="">หมวดหมู่ทั้งหมด</option>
                  {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            {data.topProducts.length === 0 ? (
              <ChartEmptyState icon={<Trophy className="h-6 w-6" />} message="จะแสดงเมื่อมีรายการขายในช่วงเวลาที่เลือก" />
            ) : (
              <div className="mt-4">
                {/* Share bar */}
                <div className="mb-4 flex h-2 w-full overflow-hidden rounded-full">
                  {data.topProducts.map((p, i) => {
                    const totalAmount = data.topProducts.reduce((s, x) => s + x.amount, 0) || 1;
                    const share = (p.amount / totalAmount) * 100;
                    const colors = ['var(--brand)', 'var(--c-amber)', 'var(--c-green)', 'var(--c-teal)', 'var(--c-violet)'];
                    return (
                      <div key={i} style={{ width: `${share}%`, backgroundColor: colors[i] ?? '#94A3B8' }} />
                    );
                  })}
                </div>
                {/* Table rows */}
                <div className="space-y-1">
                  {data.topProducts.map((p, i) => {
                    const totalAmount = data.topProducts.reduce((s, x) => s + x.amount, 0) || 1;
                    const share = (p.amount / totalAmount) * 100;
                    const colors = ['var(--brand)', 'var(--c-amber)', 'var(--c-green)', 'var(--c-teal)', 'var(--c-violet)'];
                    return (
                      <div key={i} className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-surface-50 dark:hover:bg-surface-800">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colors[i] ?? '#94A3B8' }} />
                        <span className="flex-1 truncate text-sm text-surface-700 dark:text-surface-300">{p.name}</span>
                        <span className="font-mono text-xs text-surface-400">{share.toFixed(1)}%</span>
                        <span className="font-mono text-xs text-surface-500">{p.quantity} ชิ้น</span>
                        <span className="font-mono text-sm font-medium text-primary-700 dark:text-primary-300">{fmtBaht(p.amount)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate className="lg:col-span-3">
          <CardBody>
            <p className="label-mono text-primary-600">Mix / channel share</p>
            <h3 className="mt-1 font-display text-lg font-semibold text-primary-900 dark:text-primary-50 flex items-center gap-1.5">
              สัดส่วนยอดขายตามช่องทาง
              <HelpIcon text="แยกตามประเภทช่องทางที่เบิกออก จากการเคลื่อนไหวสต็อก ซ่อนช่องทางที่ยอดเป็น 0" />
            </h3>
            {data.channelBreakdown.length === 0 ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมีการเบิกสินค้าออกในช่วงเวลานี้" />
            ) : (
              <div className="mt-4">
                <DonutChart
                  data={data.channelBreakdown.map((c) => ({ label: c.label, value: c.value, color: c.color }))}
                  centerLabel="ยอดรวม"
                  centerValue={fmtBaht(data.channelBreakdown.reduce((s, c) => s + c.value, 0))}
                />
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Branch comparison + a narrow action rail */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {isAllBranches && (
          <Card animate className="lg:col-span-8">
            <CardBody>
              <h3 className="font-display text-base font-semibold text-primary-900 dark:text-primary-50 flex items-center gap-1.5">
                เปรียบเทียบยอดขายแต่ละสาขา
                <HelpIcon text="กราฟเส้นเปรียบเทียบยอดขายรายวันของแต่ละสาขา จากบันทึกยอดขาย (แสดงเฉพาะเมื่อเลือก 'ทุกสาขา')" />
              </h3>
              {data.branchComparison.length === 0 ? (
                <ChartEmptyState icon={<TrendingUp className="h-6 w-6" />} message="จะแสดงเมื่อเลือก 'ทุกสาขา' และมียอดขายจากหลายสาขา" />
              ) : (
                <div className="mt-4">
                  <MultiLineChart series={data.branchComparison.slice(0, 5).map((b) => ({
                    label: b.name, color: b.color,
                    points: b.dailyData.map((d) => ({ label: d.date.slice(5), value: d.amount })),
                  }))} height={220} valueFormatter={(v) => fmtBaht(v)} />
                </div>
              )}
            </CardBody>
          </Card>
        )}

        <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${isAllBranches ? 'lg:col-span-4' : 'lg:col-span-12'}`}>
          {[
            { tab: 'sales' as TabKey, label: 'ยอดขายวันนี้', icon: TrendingUp, value: fmtBaht(data.totalSales), hint: `เทียบเมื่อวาน ${fmtBaht(data.prevSales)}`, color: 'text-primary-700' },
            { tab: 'stock' as TabKey, label: 'มูลค่าสต็อก', icon: Package, value: fmtBaht(data.stockValue), hint: 'คงเหลือ × ต้นทุน', color: 'text-warning-600' },
            { tab: 'workforce' as TabKey, label: 'พนักงานวันนี้', icon: Users, value: String(data.staffToday), hint: 'คนเช็คอินแล้ว', color: 'text-success-700' },
            { tab: 'customers' as TabKey, label: 'ออเดอร์ออนไลน์', icon: Wallet, value: String(data.lineOaOrderCount), hint: 'คำสั่งซื้อ LINE OA วันนี้', color: 'text-primary-600' },
          ].map((qc) => {
            const Icon = qc.icon;
            return (
              <Card key={qc.tab} animate className="cursor-pointer transition-shadow hover:shadow-lg">
                <CardBody className="!p-4">
                  <button onClick={() => onNavigate(qc.tab)} className="flex w-full items-center justify-between text-left">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-50 dark:bg-surface-800">
                        <Icon className={`h-4 w-4 ${qc.color}`} />
                      </div>
                      <div>
                        <p className="label-mono">{qc.label}</p>
                        <p className="font-display text-lg text-primary-900 dark:text-primary-50">{qc.value}</p>
                        <p className="mt-0.5 text-xs text-surface-500">{qc.hint}</p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-surface-300" />
                  </button>
                </CardBody>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CompactMetric({
  label,
  value,
  icon,
  hint,
  trend,
  trendLabel,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  hint?: string;
  trend?: number | null;
  trendLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-surface-100 bg-surface-50/50 p-3 dark:border-surface-700 dark:bg-surface-800/50">
      <div className="flex items-start justify-between">
        <p className="text-[11px] font-medium text-surface-500 dark:text-surface-400">{label}</p>
        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-100 text-surface-500 dark:bg-surface-700 dark:text-surface-400">
          {icon}
        </div>
      </div>
      <p className="font-display text-xl font-bold leading-none text-primary-900 dark:text-primary-50">{value}</p>
      {trend !== undefined && trend !== null && trendLabel && (
        <p className={`text-[11px] font-medium ${trend >= 0 ? 'text-success-600' : 'text-error-500'}`}>
          {trend >= 0 ? '+' : ''}{trend.toFixed(1)}% {trendLabel}
        </p>
      )}
      {hint && trend === undefined && (
        <p className="text-[11px] text-surface-400">{hint}</p>
      )}
    </div>
  );
}
