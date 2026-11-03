import { useEffect, useState, useCallback } from 'react';
import { TrendingUp, ShoppingBag, RotateCcw, BarChart3, PieChart as PieIcon, Trophy, Clock, Tag, MessageCircle, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, StatCard, ProgressBar, EmptyState, LineChart, DonutChart, BarChart, MultiLineChart, HelpIcon, Badge } from '@/components/ui';
import { bangkokStartOfDay, bangkokEndOfDay, enumerateDates, formatBangkokTime, toBangkokDate } from '@/lib/timezone';
import { PLATFORM_COLORS, PLATFORM_LABELS, BRANCH_CHART_COLORS, fmtBaht, pctChange } from '../dashboardTypes';
import { CHART_PALETTE } from '@/components/ui/Charts';
import { ChangeBadge, ChartEmptyState } from '../dashboardHelpers';

interface SalesTabData {
  totalAmount: number;
  totalBills: number;
  avgPerBill: number;
  totalReturns: number;
  lineOaBills: number;
  lineOaAmount: number;
  storefrontAmount: number;
  lineBranchAmount: number;
  dailyStorefront: { date: string; amount: number }[];
  dailyLineOa: { date: string; amount: number }[];
  dailyTotals: { date: string; amount: number }[];
  prevDailyTotals: { date: string; amount: number }[];
  byBranchDaily: { name: string; id: string; color: string; dailyData: { date: string; amount: number }[] }[];
  byBranch: { name: string; amount: number }[];
  lineOaCustomers: { id: string; name: string; phone: string; order_count: number; total_spent: number; created_at: string }[];
  lineOaTopProducts: { name: string; quantity: number; amount: number }[];
  lineOaByCategory: { category: string; amount: number; quantity: number }[];
  byHourLineOa: { hour: string; amount: number }[];
  recentRecords: { id: string; date: string; total_amount: number; bill_count: number; branch_name: string; created_at: string }[];
  recentLineOaMovements: { id: string; product_name: string; quantity: number; total_amount: number; created_at: string }[];
  prevTotalAmount: number;
  prevTotalBills: number;
  prevTotalReturns: number;
  totalTarget: number;
}

const EMPTY: SalesTabData = {
  totalAmount: 0, totalBills: 0, avgPerBill: 0, totalReturns: 0, lineOaBills: 0,
  lineOaAmount: 0, storefrontAmount: 0, lineBranchAmount: 0,
  dailyStorefront: [], dailyLineOa: [], dailyTotals: [], prevDailyTotals: [], byBranchDaily: [], byBranch: [],
  lineOaCustomers: [], lineOaTopProducts: [], lineOaByCategory: [], byHourLineOa: [],
  recentRecords: [], recentLineOaMovements: [],
  prevTotalAmount: 0, prevTotalBills: 0, prevTotalReturns: 0, totalTarget: 0,
};

export function SalesTab({ dateRange, prevRange, branchId, userBranchIds }: {
  dateRange: { from: string; to: string };
  prevRange: { from: string; to: string };
  branchId: string | null;
  userBranchIds: string[] | null;
}) {
  const [data, setData] = useState<SalesTabData>(EMPTY);
  const [loading, setLoading] = useState(true);

  const branchFilter = useCallback((q: any) => {
    if (branchId) return q.eq('branch_id', branchId);
    if (userBranchIds && userBranchIds.length > 0) return q.in('branch_id', userBranchIds);
    return q;
  }, [branchId, userBranchIds]);

  useEffect(() => {
    (async () => {
      setLoading(true);

      // Sales records with platform breakdown
      let salesQ = supabase.from('sales_records')
        .select('id, date, total_amount, bill_count, target_amount, branch_id, amount_storefront, amount_line_branch, amount_line_oa, created_at, branch:branches(id, name)')
        .gte('date', dateRange.from).lte('date', dateRange.to)
        .order('date', { ascending: false }).limit(500);
      salesQ = branchFilter(salesQ);
      const { data: salesData } = await salesQ;

      // All branches for comparison
      let allBranchQ = supabase.from('sales_records')
        .select('date, total_amount, branch_id, branch:branches(id, name)')
        .gte('date', dateRange.from).lte('date', dateRange.to).limit(1000);
      if (userBranchIds && userBranchIds.length > 0) allBranchQ = allBranchQ.in('branch_id', userBranchIds);
      const { data: allBranchData } = await allBranchQ;

      // Previous period
      let prevSalesQ = supabase.from('sales_records')
        .select('total_amount, bill_count, date')
        .gte('date', prevRange.from).lte('date', prevRange.to);
      prevSalesQ = branchFilter(prevSalesQ);
      const { data: prevSalesData } = await prevSalesQ;

      // Returns
      let returnsQ = supabase.from('returns')
        .select('amount, status, created_at')
        .eq('status', 'processed')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to));
      returnsQ = branchFilter(returnsQ);
      const { data: returnsData } = await returnsQ;

      let prevReturnsQ = supabase.from('returns')
        .select('amount')
        .eq('status', 'processed')
        .gte('created_at', bangkokStartOfDay(prevRange.from))
        .lte('created_at', bangkokEndOfDay(prevRange.to));
      prevReturnsQ = branchFilter(prevReturnsQ);
      const { data: prevReturnsData } = await prevReturnsQ;

      // LINE OA orders + items for this period
      let lineOaOrdersQ = supabase.from('online_orders')
        .select('id, total_amount, customer_id, created_at, customer:online_customers(id, name, phone, order_count, total_spent, created_at)')
        .eq('platform', 'line')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to))
        .order('created_at', { ascending: false }).limit(200);
      lineOaOrdersQ = branchFilter(lineOaOrdersQ);
      const { data: lineOaOrdersData } = await lineOaOrdersQ;
      const lineOaOrders = (lineOaOrdersData ?? []) as any[];

      // LINE OA order items for top products + category
      const orderIds = lineOaOrders.map((o) => o.id);
      let lineOaItems: any[] = [];
      if (orderIds.length > 0) {
        const { data: itemsData } = await supabase.from('online_order_items')
          .select('product_id, product_name, quantity, unit_price, subtotal, product:products(category, brand)')
          .in('online_order_id', orderIds.slice(0, 100))
          .limit(500);
        lineOaItems = (itemsData ?? []) as any[];
      }

      // LINE OA stock movements for peak hours
      let lineOaMovementsQ = supabase.from('stock_movements')
        .select('id, product:products(name), quantity, total_amount, created_at')
        .eq('movement_type', 'withdraw')
        .eq('withdraw_type', 'online_line')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to))
        .order('created_at', { ascending: false }).limit(500);
      lineOaMovementsQ = branchFilter(lineOaMovementsQ);
      const { data: lineOaMovementsData } = await lineOaMovementsQ;
      const lineOaMovements = (lineOaMovementsData ?? []) as any[];

      // Process sales records
      const records = (salesData ?? []) as any[];
      const totalAmount = records.reduce((s, r) => s + Number(r.total_amount), 0);
      const totalBills = records.reduce((s, r) => s + (r.bill_count || 0), 0);
      const totalTarget = records.reduce((s, r) => s + Number(r.target_amount || 0), 0);
      const avgPerBill = totalBills > 0 ? totalAmount / totalBills : 0;
      const storefrontAmount = records.reduce((s, r) => s + Number(r.amount_storefront || 0), 0);
      const lineOaAmount = records.reduce((s, r) => s + Number(r.amount_line_oa || 0), 0);
      const lineBranchAmount = records.reduce((s, r) => s + Number(r.amount_line_branch || 0), 0);

      const totalReturns = (returnsData ?? []).reduce((s, r) => s + Number(r.amount), 0);
      const prevTotalReturns = (prevReturnsData ?? []).reduce((s, r) => s + Number(r.amount), 0);

      const prevRecords = (prevSalesData ?? []) as any[];
      const prevTotalAmount = prevRecords.reduce((s, r) => s + Number(r.total_amount), 0);
      const prevTotalBills = prevRecords.reduce((s, r) => s + (r.bill_count || 0), 0);

      // LINE OA bills count (from online_orders where platform = line)
      const lineOaBills = lineOaOrders.length;

      // Daily storefront vs LINE OA from sales_records
      const allDates = enumerateDates(dateRange.from, dateRange.to);
      const prevDates = enumerateDates(prevRange.from, prevRange.to);

      const sfDailyMap = new Map<string, number>();
      const loaDailyMap = new Map<string, number>();
      const totalDailyMap = new Map<string, number>();
      for (const r of records) {
        sfDailyMap.set(r.date, (sfDailyMap.get(r.date) ?? 0) + Number(r.amount_storefront || 0));
        loaDailyMap.set(r.date, (loaDailyMap.get(r.date) ?? 0) + Number(r.amount_line_oa || 0));
        totalDailyMap.set(r.date, (totalDailyMap.get(r.date) ?? 0) + Number(r.total_amount));
      }
      const dailyStorefront = allDates.map((d) => ({ date: d, amount: sfDailyMap.get(d) ?? 0 }));
      const dailyLineOa = allDates.map((d) => ({ date: d, amount: loaDailyMap.get(d) ?? 0 }));
      const dailyTotals = allDates.map((d) => ({ date: d, amount: totalDailyMap.get(d) ?? 0 }));

      const prevDailyMap = new Map<string, number>();
      for (const r of prevRecords) prevDailyMap.set(r.date, (prevDailyMap.get(r.date) ?? 0) + Number(r.total_amount));
      const prevDailyTotals = prevDates.map((d, i) => ({
        date: allDates[i] ?? d,
        amount: prevDailyMap.get(d) ?? 0,
      }));

      // Branch comparison
      const allBranchRecords = (allBranchData ?? []) as any[];
      const branchMap = new Map<string, { name: string; id: string; dailyMap: Map<string, number> }>();
      for (const r of allBranchRecords) {
        const bId = r.branch_id ?? 'unknown';
        const branchData = Array.isArray(r.branch) ? r.branch[0] : r.branch;
        const bName = branchData?.name ?? 'ไม่ระบุ';
        if (!branchMap.has(bId)) branchMap.set(bId, { name: bName, id: bId, dailyMap: new Map() });
        const entry = branchMap.get(bId)!;
        entry.dailyMap.set(r.date, (entry.dailyMap.get(r.date) ?? 0) + Number(r.total_amount));
      }
      const byBranchDaily = Array.from(branchMap.entries()).map(([id, entry], i) => ({
        name: entry.name, id,
        color: BRANCH_CHART_COLORS[i % BRANCH_CHART_COLORS.length],
        dailyData: allDates.map((d) => ({ date: d, amount: entry.dailyMap.get(d) ?? 0 })),
      }));
      const byBranch = Array.from(branchMap.entries()).map(([_, entry]) => ({
        name: entry.name,
        amount: Array.from(entry.dailyMap.values()).reduce((s, v) => s + v, 0),
      })).sort((a, b) => b.amount - a.amount);

      // LINE OA customers (latest)
      const customerMap = new Map<string, { id: string; name: string; phone: string; order_count: number; total_spent: number; created_at: string }>();
      for (const o of lineOaOrders) {
        const c = o.customer as any;
        if (!c) continue;
        const cid = c.id ?? o.customer_id;
        if (!customerMap.has(cid)) {
          customerMap.set(cid, {
            id: cid, name: c.name ?? 'ไม่ระบุ', phone: c.phone ?? '',
            order_count: c.order_count ?? 0, total_spent: Number(c.total_spent ?? 0),
            created_at: o.created_at,
          });
        }
      }
      const lineOaCustomers = Array.from(customerMap.values()).slice(0, 10);

      // LINE OA top products from online_order_items
      const prodMap = new Map<string, { name: string; quantity: number; amount: number }>();
      for (const item of lineOaItems) {
        const prodData = Array.isArray(item.product) ? item.product[0] : item.product;
        const name = item.product_name ?? prodData?.name ?? 'ไม่ระบุ';
        const existing = prodMap.get(item.product_id ?? name) ?? { name, quantity: 0, amount: 0 };
        existing.quantity += Number(item.quantity || 0);
        existing.amount += Number(item.subtotal || 0);
        prodMap.set(item.product_id ?? name, existing);
      }
      const lineOaTopProducts = Array.from(prodMap.values()).sort((a, b) => b.amount - a.amount).slice(0, 10);

      // LINE OA category breakdown from online_order_items (joined with products)
      const catMap = new Map<string, { amount: number; quantity: number }>();
      for (const item of lineOaItems) {
        const prodCat = Array.isArray(item.product) ? item.product[0] : item.product;
        const cat = prodCat?.category ?? 'ไม่ระบุ';
        const e = catMap.get(cat) ?? { amount: 0, quantity: 0 };
        e.amount += Number(item.subtotal || 0);
        e.quantity += Number(item.quantity || 0);
        catMap.set(cat, e);
      }
      const lineOaByCategory = Array.from(catMap.entries()).map(([category, val]) => ({ category, ...val }))
        .sort((a, b) => b.amount - a.amount);

      // Peak hours from LINE OA stock movements
      const hourMap = new Map<number, number>();
      for (const m of lineOaMovements) {
        if (!m.created_at) continue;
        const hour = new Date(m.created_at).getHours();
        hourMap.set(hour, (hourMap.get(hour) ?? 0) + Number(m.total_amount || 0));
      }
      const byHourLineOa = Array.from({ length: 24 }, (_, h) => ({
        hour: `${String(h).padStart(2, '0')}:00`,
        amount: hourMap.get(h) ?? 0,
      })).filter((h) => h.amount > 0);

      // Recent records
      const recentRecords = records.slice(0, 10).map((r) => ({
        id: r.id, date: r.date, total_amount: Number(r.total_amount),
        bill_count: r.bill_count, branch_name: (Array.isArray(r.branch) ? r.branch[0]?.name : r.branch?.name) ?? 'ไม่ระบุ',
        created_at: r.created_at,
      }));

      // Recent LINE OA movements
      const recentLineOaMovements = lineOaMovements.slice(0, 10).map((m) => ({
        id: m.id,
        product_name: (Array.isArray(m.product) ? m.product[0]?.name : m.product?.name) ?? 'ไม่ระบุ',
        quantity: Math.abs(m.quantity || 0),
        total_amount: Number(m.total_amount || 0),
        created_at: m.created_at,
      }));

      setData({
        totalAmount, totalBills, avgPerBill, totalReturns, lineOaBills,
        lineOaAmount, storefrontAmount, lineBranchAmount,
        dailyStorefront, dailyLineOa, dailyTotals, prevDailyTotals, byBranchDaily, byBranch,
        lineOaCustomers, lineOaTopProducts, lineOaByCategory, byHourLineOa,
        recentRecords, recentLineOaMovements,
        prevTotalAmount, prevTotalBills, prevTotalReturns, totalTarget,
      });
      setLoading(false);
    })();
  }, [dateRange.from, dateRange.to, prevRange.from, prevRange.to, branchId, userBranchIds, branchFilter]);

  if (loading) return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /></div>;

  const salesChange = pctChange(data.totalAmount, data.prevTotalAmount);
  const billsChange = pctChange(data.totalBills, data.prevTotalBills);
  const returnsChange = pctChange(data.totalReturns, data.prevTotalReturns);
  const targetPct = data.totalTarget > 0 ? (data.totalAmount / data.totalTarget) * 100 : 0;
  const isAllBranches = !branchId;

  // Daily trend: ยอดขายรวม + ยอดขาย LINE OA (extensible for future channels)
  const trendSeries = [
    { label: 'ยอดขายรวม', color: 'var(--brand)', points: data.dailyTotals.map((d) => ({ label: d.date, value: d.amount })) },
    { label: 'ยอดขาย LINE OA', color: '#06C755', points: data.dailyLineOa.map((d) => ({ label: d.date, value: d.amount })) },
  ];

  // Channel breakdown: storefront vs LINE OA (or branch comparison if all branches)
  const channelData = [
    { label: 'หน้าร้าน', value: data.storefrontAmount, color: PLATFORM_COLORS.storefront },
    { label: 'LINE สาขา', value: data.lineBranchAmount, color: 'var(--c-blue)' },
    { label: 'LINE OA', value: data.lineOaAmount, color: PLATFORM_COLORS.online_line },
  ].filter((c) => c.value > 0);

  // Bar chart: LINE OA vs Storefront
  const vsBarData = [{
    label: 'ยอดขาย',
    values: [
      { value: data.lineOaAmount, color: 'var(--c-green)', name: 'LINE OA' },
      { value: data.storefrontAmount, color: 'var(--brand)', name: 'หน้าร้าน' },
    ],
  }];

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="dashboard-stat-panel">
      <div className="dashboard-stat-items grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="ยอดขายรวม" value={fmtBaht(data.totalAmount)} hint={`${data.totalBills} บิล`} icon={<TrendingUp className="h-5 w-5" />} animate
          extra={salesChange !== null ? <ChangeBadge pct={salesChange} /> : undefined} />
        <StatCard label="ยอดเฉลี่ย/บิล" value={fmtBaht(data.avgPerBill)} hint="ต่อบิล" icon={<ShoppingBag className="h-5 w-5" />} variant="dark" animate />
        <StatCard label="จำนวนบิล" value={String(data.totalBills)} hint={`เทียบก่อนหน้า ${data.prevTotalBills} บิล`} icon={<ShoppingBag className="h-5 w-5" />} animate
          extra={billsChange !== null ? <ChangeBadge pct={billsChange} /> : undefined} />
        <StatCard label="ยอดคืนสินค้า" value={fmtBaht(data.totalReturns)} hint="ยอดที่คืนแล้ว" icon={<RotateCcw className="h-5 w-5" />} animate
          extra={returnsChange !== null ? <ChangeBadge pct={returnsChange} /> : undefined} />
        <StatCard label="บิลจาก LINE OA" value={String(data.lineOaBills)} hint="คำสั่งซื้อผ่าน LINE OA เท่านั้น" icon={<MessageCircle className="h-5 w-5" />} animate />
        <StatCard label="ยอดขาย LINE OA" value={fmtBaht(data.lineOaAmount)} hint="จากบันทึกยอดขาย" icon={<MessageCircle className="h-5 w-5" />} variant="dark" animate />
      </div>
      </div>

      {data.totalTarget > 0 && (
        <Card animate>
          <CardBody>
            <div className="flex items-center justify-between">
              <p className="label-mono flex items-center gap-1.5">
                เป้าหมายยอดขาย
                <HelpIcon text="เปอร์เซ็นต์ยอดขายจริงเทียบกับเป้าหมายที่ตั้งไว้ในแต่ละวัน" />
              </p>
              <span className="font-display text-lg text-primary-700">{targetPct.toFixed(1)}%</span>
            </div>
            <ProgressBar value={targetPct} tone={targetPct >= 100 ? 'success' : 'primary'} className="mt-2" />
            <p className="mt-1 font-mono text-xs text-surface-500">{fmtBaht(data.totalAmount)} / {fmtBaht(data.totalTarget)}</p>
          </CardBody>
        </Card>
      )}

      {/* Daily trend: LINE OA vs Storefront with toggle legend */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
            แนวโน้มยอดขายรายวัน
            <HelpIcon text="กราฟเส้นแสดงยอดขายรวมและยอดขายจาก LINE OA กดที่ legend เพื่อเปิด/ปิดเส้นได้ ข้อมูลจากบันทึกยอดขาย" />
          </h3>
          {data.dailyTotals.every((d) => d.amount === 0) ? (
            <ChartEmptyState icon={<TrendingUp className="h-6 w-6" />} message="จะแสดงเมื่อมีบันทึกยอดขายในช่วงเวลานี้" />
          ) : (
            <div className="mt-4">
              <MultiLineChart series={trendSeries} height={260} valueFormatter={(v) => fmtBaht(v)} labelFormatter={(l) => l} />
            </div>
          )}
        </CardBody>
      </Card>

      {/* Channel breakdown OR branch comparison */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              {isAllBranches ? 'ยอดขายแยกรายสาขา' : 'สัดส่วนยอดขายตามช่องทาง'}
              <HelpIcon text={isAllBranches
                ? "เมื่อเลือก 'ทุกสาขา' แสดงยอดขายแยกรายสาขา จากบันทึกยอดขาย"
                : "แบ่งเป็น หน้าร้าน, LINE สาขา และ LINE OA จากบันทึกยอดขาย"} />
            </h3>
          {isAllBranches ? (
            data.byBranch.length === 0 ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมียอดขายจากสาขา" />
            ) : (
              <div className="mt-4">
                <BarChart data={data.byBranch.slice(0, 6).map((b, i) => ({
                  label: b.name,
                  values: [{ value: b.amount, color: BRANCH_CHART_COLORS[i % BRANCH_CHART_COLORS.length] }],
                }))} height={220} valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )
          ) : (
            channelData.length === 0 ? (
              <ChartEmptyState icon={<PieIcon className="h-6 w-6" />} message="จะแสดงเมื่อมียอดขายแยกตามช่องทาง" />
            ) : (
              <div className="mt-4">
                <DonutChart
                  data={channelData}
                  centerLabel="ยอดขายรวม"
                  centerValue={fmtBaht(data.totalAmount)}
                />
              </div>
            )
          )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              เปรียบเทียบยอดขายสาขา (รายวัน)
              <HelpIcon text="กราฟเส้นเปรียบเทียบยอดขายรายวันของแต่ละสาขา จากบันทึกยอดขาย" />
            </h3>
            {data.byBranchDaily.length === 0 ? (
              <ChartEmptyState icon={<TrendingUp className="h-6 w-6" />} message="จะแสดงเมื่อมียอดขายจากหลายสาขา" />
            ) : (
              <div className="mt-4">
                <MultiLineChart series={data.byBranchDaily.slice(0, 5).map((b) => ({
                  label: b.name, color: b.color,
                  points: b.dailyData.map((d) => ({ label: d.date.slice(5), value: d.amount })),
                }))} height={220} valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* LINE OA customers + Top 10 products */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
              <Users className="h-5 w-5 text-success-600" />
              ลูกค้าที่ซื้อจาก LINE OA (ล่าสุด)
              <HelpIcon text="รายชื่อลูกค้าที่สั่งซื้อผ่าน LINE OA จากคำสั่งซื้อออนไลน์ + online_customers" />
            </h3>
            {data.lineOaCustomers.length === 0 ? (
              <EmptyState icon={<Users className="h-8 w-8" />} title="ยังไม่มีลูกค้า LINE OA" description="ข้อมูลจากคำสั่งซื้อออนไลน์ จะแสดงที่นี่" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                      <th className="pb-2 pr-4">ชื่อ</th>
                      <th className="pb-2 pr-4">เบอร์โทร</th>
                      <th className="pb-2 pr-4 text-right">คำสั่งซื้อ</th>
                      <th className="pb-2 text-right">ยอดซื้อรวม</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.lineOaCustomers.map((c) => (
                      <tr key={c.id} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                        <td className="py-2 pr-4 text-surface-700">{c.name}</td>
                        <td className="py-2 pr-4 font-mono text-xs text-surface-600">{c.phone || '—'}</td>
                        <td className="py-2 pr-4 text-right font-mono text-surface-600">{c.order_count}</td>
                        <td className="py-2 text-right font-mono text-success-600">{fmtBaht(c.total_spent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <Trophy className="h-5 w-5 text-success-500" />
              สินค้า Top 10 จาก LINE OA
              <HelpIcon text="สินค้าที่ขายผ่าน LINE OA เรียงตามมูลค่า จากรายการสินค้าออนไลน์" />
            </h3>
            {data.lineOaTopProducts.length === 0 ? (
              <ChartEmptyState icon={<Trophy className="h-6 w-6" />} message="จะแสดงเมื่อมีคำสั่งซื้อผ่าน LINE OA" />
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                      <th className="pb-2 pr-4">สินค้า</th>
                      <th className="pb-2 pr-4 text-right">จำนวน</th>
                      <th className="pb-2 text-right">ยอดขาย</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.lineOaTopProducts.map((p, i) => (
                      <tr key={i} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                        <td className="py-2 pr-4 text-surface-700">
                          <span className="mr-2 font-mono text-xs text-success-400">{i + 1}</span>
                          {p.name}
                        </td>
                        <td className="py-2 pr-4 text-right font-mono text-surface-600">{p.quantity}</td>
                        <td className="py-2 text-right font-mono text-success-600">{fmtBaht(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* LINE OA category + Peak hours */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <Tag className="h-5 w-5 text-success-500" />
              ยอดขายแยกหมวดหมู่ — LINE OA
              <HelpIcon text="ข้อมูลจากรายการสินค้าออนไลน์ เท่านั้น ไม่ปนกับสต็อก/เบิกออก" />
            </h3>
            {data.lineOaByCategory.length === 0 ? (
              <ChartEmptyState icon={<Tag className="h-6 w-6" />} message="จะแสดงเมื่อมีคำสั่งซื้อผ่าน LINE OA" />
            ) : (
              <div className="mt-4">
                <BarChart data={data.lineOaByCategory.slice(0, 8).map((c, i) => ({
                  label: c.category,
                  values: [{ value: c.amount, color: CHART_PALETTE[i % CHART_PALETTE.length] }],
                }))} height={200} valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <Clock className="h-5 w-5 text-success-500" />
              ช่วงเวลาที่ขายดี — LINE OA
              <HelpIcon text="ยอดขายแยกตามชั่วโมง จากการเคลื่อนไหวสต็อก ประเภทขาย LINE OA" />
            </h3>
            {data.byHourLineOa.length === 0 ? (
              <ChartEmptyState icon={<Clock className="h-6 w-6" />} message="จะแสดงเมื่อมีการยิงออกช่องทาง LINE OA" />
            ) : (
              <div className="mt-4">
                <BarChart data={data.byHourLineOa.map((h, i) => ({
                  label: h.hour,
                  values: [{ value: h.amount, color: CHART_PALETTE[i % CHART_PALETTE.length] }],
                }))} height={200} valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* LINE OA vs Storefront bar chart */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
            ยอดขาย LINE OA vs หน้าร้าน
            <HelpIcon text="เปรียบเทียบยอดขาย LINE OA กับหน้าร้าน จากบันทึกยอดขาย" />
          </h3>
          {data.lineOaAmount === 0 && data.storefrontAmount === 0 ? (
            <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมีบันทึกยอดขายในช่วงเวลาที่เลือก" />
          ) : (
            <div className="mt-4">
              <BarChart data={vsBarData} height={200} valueFormatter={(v) => fmtBaht(v)} />
            </div>
          )}
        </CardBody>
      </Card>

      {/* Recent sales records + Recent LINE OA movements */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
              บันทึกยอดขายล่าสุด
              <HelpIcon text="10 รายการล่าสุดจากบันทึกยอดขาย" />
            </h3>
            {data.recentRecords.length === 0 ? (
              <EmptyState icon={<ShoppingBag className="h-8 w-8" />} title="ยังไม่มีบันทึกยอดขาย" description="ข้อมูลจากบันทึกยอดขาย จะแสดงที่นี่" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                      <th className="pb-2 pr-4">วันที่</th>
                      <th className="pb-2 pr-4">สาขา</th>
                      <th className="pb-2 pr-4 text-right">บิล</th>
                      <th className="pb-2 text-right">ยอดรวม</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentRecords.map((r) => (
                      <tr key={r.id} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                        <td className="py-2 pr-4 font-mono text-xs text-surface-600">{r.date}</td>
                        <td className="py-2 pr-4 text-surface-700">{r.branch_name}</td>
                        <td className="py-2 pr-4 text-right font-mono text-surface-600">{r.bill_count}</td>
                        <td className="py-2 text-right font-mono text-primary-700">{fmtBaht(r.total_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
              <MessageCircle className="h-5 w-5 text-success-600" />
              การยิงออกช่องทาง LINE OA ล่าสุด
              <HelpIcon text="10 รายการล่าสุดจากการเคลื่อนไหวสต็อก ประเภทขาย LINE OA" />
            </h3>
            {data.recentLineOaMovements.length === 0 ? (
              <EmptyState icon={<MessageCircle className="h-8 w-8" />} title="ยังไม่มีการยิงออก LINE OA" description="ข้อมูลจากการเคลื่อนไหวสต็อก จะแสดงที่นี่" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                      <th className="pb-2 pr-4">สินค้า</th>
                      <th className="pb-2 pr-4 text-right">จำนวน</th>
                      <th className="pb-2 pr-4 text-right">มูลค่า</th>
                      <th className="pb-2">เวลา</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentLineOaMovements.map((m) => (
                      <tr key={m.id} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                        <td className="py-2 pr-4 text-surface-700">{m.product_name}</td>
                        <td className="py-2 pr-4 text-right font-mono text-surface-600">{m.quantity}</td>
                        <td className="py-2 pr-4 text-right font-mono text-success-600">{fmtBaht(m.total_amount)}</td>
                        <td className="py-2 font-mono text-xs text-surface-500">{formatBangkokTime(m.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
