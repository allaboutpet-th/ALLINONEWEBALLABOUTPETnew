import { useEffect, useState, useCallback } from 'react';
import { Wallet, TrendingUp, TrendingDown, DollarSign, AreaChart as AreaIcon, PieChart as PieIcon, BarChart3, Building2, Truck, CreditCard, Package, ShoppingBag } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, StatCard, ProgressBar, EmptyState, AreaChart, DonutChart, BarChart, MultiLineChart, HelpIcon, Badge } from '@/components/ui';
import { bangkokStartOfDay, bangkokEndOfDay, enumerateDates } from '@/lib/timezone';
import { PLATFORM_COLORS, PLATFORM_LABELS, BRANCH_CHART_COLORS, fmtBaht, pctChange } from '../dashboardTypes';
import { CHART_PALETTE } from '@/components/ui/Charts';
import { ChangeBadge, ChartEmptyState } from '../dashboardHelpers';

interface FinanceTabData {
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  profitMargin: number;
  totalSalary: number;
  netProfit: number;
  prevRevenue: number;
  prevCost: number;
  dailyRevenue: { date: string; value: number }[];
  dailyCost: { date: string; value: number }[];
  revenueByPlatform: { platform: string; amount: number }[];
  expenseBreakdown: { label: string; amount: number }[];
  revenueByBranch: { name: string; amount: number }[];
  onlineRevenue: number;
  storefrontRevenue: number;
  purchasingCost: number;
  shippingCost: number;
  serviceFee: number;
  discountAmount: number;
  otherCost: number;
  paymentStatuses: { status: string; count: number; amount: number }[];
  dailyPurchasing: { date: string; value: number }[];
  monthlyPurchasing: { month: string; amount: number }[];
  purchasingByCategory: { category: string; amount: number }[];
  poSummary: { orderCount: number; totalItems: number; totalPieces: number; totalValue: number };
  buyVsSell: { date: string; buy: number; sell: number }[];
  supplierBreakdown: { name: string; amount: number; count: number }[];
}

const EMPTY: FinanceTabData = {
  totalRevenue: 0, totalCost: 0, grossProfit: 0, profitMargin: 0,
  totalSalary: 0, netProfit: 0, prevRevenue: 0, prevCost: 0, dailyRevenue: [],
  dailyCost: [], revenueByPlatform: [], expenseBreakdown: [], revenueByBranch: [],
  onlineRevenue: 0, storefrontRevenue: 0,
  purchasingCost: 0, shippingCost: 0, serviceFee: 0, discountAmount: 0, otherCost: 0,
  paymentStatuses: [], dailyPurchasing: [],
  monthlyPurchasing: [], purchasingByCategory: [], poSummary: { orderCount: 0, totalItems: 0, totalPieces: 0, totalValue: 0 },
  buyVsSell: [], supplierBreakdown: [],
};

const PAYMENT_LABELS: Record<string, string> = {
  paid: 'จ่ายแล้ว', partial: 'จ่ายบางส่วน', unpaid: 'ยังไม่จ่าย', overdue: 'เกินกำหนด',
};

export function FinanceTab({ dateRange, prevRange, branchId, userBranchIds }: {
  dateRange: { from: string; to: string };
  prevRange: { from: string; to: string };
  branchId: string | null;
  userBranchIds: string[] | null;
}) {
  const [data, setData] = useState<FinanceTabData>(EMPTY);
  const [loading, setLoading] = useState(true);

  const branchFilter = useCallback((q: any) => {
    if (branchId) return q.eq('branch_id', branchId);
    if (userBranchIds && userBranchIds.length > 0) return q.in('branch_id', userBranchIds);
    return q;
  }, [branchId, userBranchIds]);

  useEffect(() => {
    (async () => {
      setLoading(true);

      const allDates = enumerateDates(dateRange.from, dateRange.to);

      // Revenue
      let revQ = supabase.from('sales_records').select('date, total_amount, amount_storefront, amount_line_branch, amount_line_oa, branch_id, branch:branches(id, name)')
        .gte('date', dateRange.from).lte('date', dateRange.to);
      revQ = branchFilter(revQ);
      const { data: revData } = await revQ;
      const revenueRecords = (revData ?? []) as any[];
      const totalRevenue = revenueRecords.reduce((s, r) => s + Number(r.total_amount), 0);
      const onlineRevenue = revenueRecords.reduce((s, r) => s + Number(r.amount_line_branch || 0) + Number(r.amount_line_oa || 0), 0);
      const storefrontRevenue = revenueRecords.reduce((s, r) => s + Number(r.amount_storefront || 0), 0);

      const branchRevMap = new Map<string, { name: string; amount: number }>();
      for (const r of revenueRecords) {
        const bId = r.branch_id ?? 'unknown';
        const branchData = Array.isArray(r.branch) ? r.branch[0] : r.branch;
        const bName = branchData?.name ?? 'ไม่ระบุ';
        const e = branchRevMap.get(bId) ?? { name: bName, amount: 0 };
        e.amount += Number(r.total_amount);
        branchRevMap.set(bId, e);
      }
      const revenueByBranch = Array.from(branchRevMap.values()).sort((a, b) => b.amount - a.amount);

      let prevRevQ = supabase.from('sales_records').select('total_amount')
        .gte('date', prevRange.from).lte('date', prevRange.to);
      prevRevQ = branchFilter(prevRevQ);
      const { data: prevRevData } = await prevRevQ;
      const prevRevenue = (prevRevData ?? []).reduce((s, r) => s + Number(r.total_amount), 0);

      // Cost from stock movements (receive)
      let costQ = supabase.from('stock_movements').select('total_amount, created_at, movement_type')
        .eq('movement_type', 'receive')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to));
      costQ = branchFilter(costQ);
      const { data: costData } = await costQ;
      const totalCost = (costData ?? []).reduce((s, r) => s + Number(r.total_amount || 0), 0);

      let prevCostQ = supabase.from('stock_movements').select('total_amount')
        .eq('movement_type', 'receive')
        .gte('created_at', bangkokStartOfDay(prevRange.from))
        .lte('created_at', bangkokEndOfDay(prevRange.to));
      prevCostQ = branchFilter(prevCostQ);
      const { data: prevCostData } = await prevCostQ;
      const prevCost = (prevCostData ?? []).reduce((s, r) => s + Number(r.total_amount || 0), 0);

      // Salary
      let salQ = supabase.from('salary_records').select('net_pay, period_start, period_end')
        .gte('period_start', dateRange.from).lte('period_end', dateRange.to);
      salQ = branchFilter(salQ);
      const { data: salData } = await salQ;
      const totalSalary = (salData ?? []).reduce((s, r) => s + Number(r.net_pay || 0), 0);

      // Purchase orders with supplier
      let poQ = supabase.from('purchase_orders')
        .select('id, total_amount, shipping_cost, service_fee, discount_amount, other_cost, payment_status, paid_amount, created_at, supplier_id, supplier:suppliers(name)')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to));
      poQ = branchFilter(poQ);
      const { data: poData } = await poQ;
      const poRows = (poData ?? []) as any[];
      const purchasingCost = poRows.reduce((s, r) => s + Number(r.total_amount || 0), 0);
      const shippingCost = poRows.reduce((s, r) => s + Number(r.shipping_cost || 0), 0);
      const serviceFee = poRows.reduce((s, r) => s + Number(r.service_fee || 0), 0);
      const discountAmount = poRows.reduce((s, r) => s + Number(r.discount_amount || 0), 0);
      const otherCost = poRows.reduce((s, r) => s + Number(r.other_cost || 0), 0);

      // Payment status
      const payMap = new Map<string, { count: number; amount: number }>();
      for (const r of poRows) {
        const st = r.payment_status ?? 'unpaid';
        const e = payMap.get(st) ?? { count: 0, amount: 0 };
        e.count += 1; e.amount += Number(r.total_amount || 0);
        payMap.set(st, e);
      }
      const paymentStatuses = Array.from(payMap.entries()).map(([status, val]) => ({ status, count: val.count, amount: val.amount }));

      // Daily purchasing
      const poDailyMap = new Map<string, number>();
      for (const r of poRows) {
        if (!r.created_at) continue;
        const d = r.created_at.slice(0, 10);
        poDailyMap.set(d, (poDailyMap.get(d) ?? 0) + Number(r.total_amount || 0));
      }
      const dailyPurchasing = allDates.map((d) => ({ date: d, value: poDailyMap.get(d) ?? 0 }));

      // Monthly purchasing (last 6 months from end of dateRange)
      const endMonth = new Date(dateRange.to);
      const monthLabels: string[] = [];
      for (let i = 5; i >= 0; i--) {
        const m = new Date(endMonth.getFullYear(), endMonth.getMonth() - i, 1);
        monthLabels.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`);
      }
      const sixMonthsAgoStart = `${monthLabels[0]}-01`;
      let monthlyPoQ = supabase.from('purchase_orders')
        .select('total_amount, created_at')
        .gte('created_at', sixMonthsAgoStart)
        .lte('created_at', bangkokEndOfDay(dateRange.to));
      monthlyPoQ = branchFilter(monthlyPoQ);
      const { data: monthlyPoData } = await monthlyPoQ;
      const monthMap = new Map<string, number>();
      for (const r of (monthlyPoData ?? []) as any[]) {
        if (!r.created_at) continue;
        const m = r.created_at.slice(0, 7);
        monthMap.set(m, (monthMap.get(m) ?? 0) + Number(r.total_amount || 0));
      }
      const monthlyPurchasing = monthLabels.map((m) => ({ month: m, amount: monthMap.get(m) ?? 0 }));

      // Purchasing by category from purchase_order_items
      const poIds = poRows.map((r) => r.id);
      let purchasingByCategory: { category: string; amount: number }[] = [];
      let poSummary = { orderCount: poRows.length, totalItems: 0, totalPieces: 0, totalValue: purchasingCost };
      if (poIds.length > 0) {
        const { data: poItemsData } = await supabase.from('purchase_order_items')
          .select('quantity, subtotal, product_id, product:products(category)')
          .in('purchase_order_id', poIds)
          .limit(2000);
        const items = (poItemsData ?? []) as any[];
        poSummary.totalItems = items.length;
        poSummary.totalPieces = items.reduce((s, i) => s + Number(i.quantity || 0), 0);
        const catMap = new Map<string, number>();
        for (const item of items) {
          const prodData = Array.isArray(item.product) ? item.product[0] : item.product;
          const cat = prodData?.category ?? 'ไม่ระบุ';
          catMap.set(cat, (catMap.get(cat) ?? 0) + Number(item.subtotal || 0));
        }
        purchasingByCategory = Array.from(catMap.entries())
          .map(([category, amount]) => ({ category, amount }))
          .sort((a, b) => b.amount - a.amount);
      }

      // Buy vs Sell comparison (daily)
      const revMap = new Map<string, number>();
      for (const r of revenueRecords) revMap.set(r.date, (revMap.get(r.date) ?? 0) + Number(r.total_amount));
      const buyVsSell = allDates.map((d) => ({
        date: d,
        buy: poDailyMap.get(d) ?? 0,
        sell: revMap.get(d) ?? 0,
      }));

      // Supplier breakdown
      const supplierMap = new Map<string, { amount: number; count: number }>();
      for (const r of poRows) {
        const supplierData = Array.isArray(r.supplier) ? r.supplier[0] : r.supplier;
        const sName = supplierData?.name ?? 'ไม่ระบุซัพพลายเออร์';
        const e = supplierMap.get(sName) ?? { amount: 0, count: 0 };
        e.amount += Number(r.total_amount || 0);
        e.count += 1;
        supplierMap.set(sName, e);
      }
      const supplierBreakdown = Array.from(supplierMap.entries())
        .map(([name, val]) => ({ name, amount: val.amount, count: val.count }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 10);

      const grossProfit = totalRevenue - totalCost;
      const profitMargin = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
      const netProfit = grossProfit - totalSalary;

      const platformMap = new Map<string, number>();
      for (const r of revenueRecords) {
        const sf = Number(r.amount_storefront || 0);
        const lb = Number(r.amount_line_branch || 0);
        const loa = Number(r.amount_line_oa || 0);
        if (sf > 0) platformMap.set('storefront', (platformMap.get('storefront') ?? 0) + sf);
        if (lb > 0) platformMap.set('online_line', (platformMap.get('online_line') ?? 0) + lb);
        if (loa > 0) platformMap.set('online_line', (platformMap.get('online_line') ?? 0) + loa);
      }
      const revenueByPlatform = Array.from(platformMap.entries()).map(([platform, amount]) => ({ platform, amount }));

      const expenseBreakdown = [
        { label: 'ต้นทุนสินค้า', amount: totalCost },
        { label: 'เงินเดือน', amount: totalSalary },
      ].filter((e) => e.amount > 0);

      const dailyRevenue = allDates.map((d) => ({ date: d, value: revMap.get(d) ?? 0 }));
      const costMap = new Map<string, number>();
      for (const c of (costData ?? []) as any[]) {
        if (!c.created_at) continue;
        const d = c.created_at.slice(0, 10);
        costMap.set(d, (costMap.get(d) ?? 0) + Number(c.total_amount || 0));
      }
      const dailyCost = allDates.map((d) => ({ date: d, value: costMap.get(d) ?? 0 }));

      setData({
        totalRevenue, totalCost, grossProfit, profitMargin, totalSalary, netProfit,
        prevRevenue, prevCost, dailyRevenue, dailyCost, revenueByPlatform,
        expenseBreakdown, revenueByBranch, onlineRevenue, storefrontRevenue,
        purchasingCost, shippingCost, serviceFee, discountAmount, otherCost,
        paymentStatuses, dailyPurchasing, monthlyPurchasing, purchasingByCategory,
        poSummary, buyVsSell, supplierBreakdown,
      });
      setLoading(false);
    })();
  }, [dateRange.from, dateRange.to, prevRange.from, prevRange.to, branchId, userBranchIds, branchFilter]);

  if (loading) return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /></div>;

  const revChange = pctChange(data.totalRevenue, data.prevRevenue);
  const costChange = pctChange(data.totalCost, data.prevCost);

  return (
    <div className="space-y-6">
      <div className="dashboard-stat-panel">
      <div className="dashboard-stat-items grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="รายได้รวม" value={fmtBaht(data.totalRevenue)} hint="จาก sales_records" icon={<TrendingUp className="h-5 w-5" />} animate
          extra={revChange !== null ? <ChangeBadge pct={revChange} /> : undefined} />
        <StatCard label="ต้นทุนรวม" value={fmtBaht(data.totalCost)} hint="รับเข้าจาก stock_movements" icon={<TrendingDown className="h-5 w-5" />} variant="dark" animate
          extra={costChange !== null ? <ChangeBadge pct={costChange} /> : undefined} />
        <StatCard label="กำไรขั้นต้น" value={fmtBaht(data.grossProfit)} hint={`margin ${data.profitMargin.toFixed(1)}%`} icon={<DollarSign className="h-5 w-5" />} animate />
        <StatCard label="เงินเดือนรวม" value={fmtBaht(data.totalSalary)} hint="จาก salary_records" icon={<Wallet className="h-5 w-5" />} animate />
      </div>
      </div>

      <Card animate>
        <CardBody>
          <div className="flex items-center justify-between">
            <p className="label-mono flex items-center gap-1.5">
              กำไรสุทธิ (ประมาณ)
              <HelpIcon text="คำนวณจาก รายได้รวม − ต้นทุนสินค้า − เงินเดือนรวม ในช่วงเวลาที่เลือก" />
            </p>
            <span className={`font-display text-2xl ${data.netProfit >= 0 ? 'text-success-600' : 'text-error-500'}`}>{fmtBaht(data.netProfit)}</span>
          </div>
          {data.totalRevenue > 0 && (
            <>
              <ProgressBar value={Math.max(0, data.profitMargin)} tone={data.profitMargin >= 20 ? 'success' : 'primary'} className="mt-3" />
              <p className="mt-1 font-mono text-xs text-surface-500">Profit margin: {data.profitMargin.toFixed(1)}%</p>
            </>
          )}
        </CardBody>
      </Card>

      {/* Monthly purchasing — most important per spec */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
            <Truck className="h-5 w-5 text-warning-500" />
            ยอดสั่งซื้อเข้าสต็อกรายเดือน
            <HelpIcon text="แนวโน้มมูลค่าการสั่งซื้อจาก purchase_orders ใน 6 เดือนล่าสุด แสดงว่าแต่ละเดือนใช้เงินไปกับสต็อกเท่าไร" />
          </h3>
          {data.monthlyPurchasing.every((m) => m.amount === 0) ? (
            <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมีใบสั่งซื้อในช่วงเวลานี้" />
          ) : (
            <div className="mt-4">
              <BarChart data={data.monthlyPurchasing.map((m, i) => ({
                label: m.month,
                values: [{ value: m.amount, color: CHART_PALETTE[i % CHART_PALETTE.length] }],
              }))} height={220} valueFormatter={(v) => fmtBaht(v)} />
            </div>
          )}
        </CardBody>
      </Card>

      {/* Purchasing by category + PO summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <Package className="h-5 w-5 text-primary-500" />
              ยอดจัดซื้อแยกหมวดหมู่สินค้า
              <HelpIcon text="มูลค่าการสั่งซื้อแยกตามหมวดหมู่สินค้า จาก purchase_order_items + products.category" />
            </h3>
            {data.purchasingByCategory.length === 0 ? (
              <ChartEmptyState icon={<Package className="h-6 w-6" />} message="จะแสดงเมื่อมีใบสั่งซื้อที่มีรายการสินค้า" />
            ) : (
              <div className="mt-4">
                <BarChart data={data.purchasingByCategory.slice(0, 8).map((c, i) => ({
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
              <ShoppingBag className="h-5 w-5 text-success-500" />
              สรุปมูลค่าที่สั่งซื้อเข้าสต็อก
              <HelpIcon text="สรุปจำนวนใบสั่งซื้อ จำนวนรายการสินค้า จำนวนชิ้นรวม และมูลค่ารวม ในช่วงเวลาที่เลือก" />
            </h3>
            {data.poSummary.orderCount === 0 ? (
              <ChartEmptyState icon={<ShoppingBag className="h-6 w-6" />} message="จะแสดงเมื่อมีใบสั่งซื้อในช่วงเวลานี้" />
            ) : (
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between rounded-card bg-surface-50/50 px-3 py-2">
                  <span className="text-sm text-surface-700">จำนวนใบสั่งซื้อ</span>
                  <span className="font-mono text-sm text-primary-700">{data.poSummary.orderCount} ใบ</span>
                </div>
                <div className="flex items-center justify-between rounded-card bg-surface-50/50 px-3 py-2">
                  <span className="text-sm text-surface-700">จำนวนรายการสินค้า</span>
                  <span className="font-mono text-sm text-surface-600">{data.poSummary.totalItems} รายการ</span>
                </div>
                <div className="flex items-center justify-between rounded-card bg-surface-50/50 px-3 py-2">
                  <span className="text-sm text-surface-700">จำนวนชิ้นรวม</span>
                  <span className="font-mono text-sm text-surface-600">{data.poSummary.totalPieces} ชิ้น</span>
                </div>
                <div className="flex items-center justify-between rounded-card bg-primary-50 px-3 py-2">
                  <span className="text-sm font-medium text-primary-900">มูลค่ารวม</span>
                  <span className="font-mono text-sm font-bold text-primary-700">{fmtBaht(data.poSummary.totalValue)}</span>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Buy vs Sell comparison */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
            ซื้อเข้า vs ขายออก
            <HelpIcon text="เปรียบเทียบมูลค่าซื้อเข้า (purchase_orders) กับมูลค่าขายออก (sales_records) รายวัน ในช่วงเวลาเดียวกัน" />
          </h3>
          {data.buyVsSell.every((d) => d.buy === 0 && d.sell === 0) ? (
            <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมีข้อมูลซื้อเข้าหรือขายออก" />
          ) : (
            <div className="mt-4">
              <MultiLineChart series={[
                { label: 'ซื้อเข้า', color: '#F59E0B', points: data.buyVsSell.map((d) => ({ label: d.date.slice(5), value: d.buy })) },
                { label: 'ขายออก', color: '#EC4899', points: data.buyVsSell.map((d) => ({ label: d.date.slice(5), value: d.sell })) },
              ]} height={220} valueFormatter={(v) => fmtBaht(v)} />
            </div>
          )}
        </CardBody>
      </Card>

      {/* Cost breakdown + Payment status */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <Truck className="h-5 w-5 text-warning-500" />
              ค่าใช้จ่ายการสั่งซื้อ
              <HelpIcon text="แยกเป็น ค่าสินค้า ค่าขนส่ง ค่าบริการ ส่วนลด และค่าใช้จ่ายอื่น จาก purchase_orders" />
            </h3>
            {data.purchasingCost === 0 ? (
              <ChartEmptyState icon={<Truck className="h-6 w-6" />} message="จะแสดงเมื่อมีใบสั่งซื้อในช่วงเวลานี้" />
            ) : (
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between rounded-card bg-surface-50/50 px-3 py-2">
                  <span className="text-sm text-surface-700">ค่าสินค้า</span>
                  <span className="font-mono text-sm text-primary-700">{fmtBaht(data.purchasingCost)}</span>
                </div>
                <div className="flex items-center justify-between rounded-card bg-surface-50/50 px-3 py-2">
                  <span className="text-sm text-surface-700">ค่าขนส่ง</span>
                  <span className="font-mono text-sm text-surface-600">{fmtBaht(data.shippingCost)}</span>
                </div>
                <div className="flex items-center justify-between rounded-card bg-surface-50/50 px-3 py-2">
                  <span className="text-sm text-surface-700">ค่าบริการ</span>
                  <span className="font-mono text-sm text-surface-600">{fmtBaht(data.serviceFee)}</span>
                </div>
                <div className="flex items-center justify-between rounded-card bg-surface-50/50 px-3 py-2">
                  <span className="text-sm text-surface-700">ส่วนลด</span>
                  <span className="font-mono text-sm text-success-600">- {fmtBaht(data.discountAmount)}</span>
                </div>
                <div className="flex items-center justify-between rounded-card bg-surface-50/50 px-3 py-2">
                  <span className="text-sm text-surface-700">ค่าใช้จ่ายอื่น</span>
                  <span className="font-mono text-sm text-surface-600">{fmtBaht(data.otherCost)}</span>
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <CreditCard className="h-5 w-5 text-primary-500" />
              สถานะการจ่ายเงินซัพพลายเออร์
              <HelpIcon text="แยกตามสถานะการชำระเงินของใบสั่งซื้อ (จ่ายแล้ว, ยังไม่จ่าย, จ่ายบางส่วน, เกินกำหนด)" />
            </h3>
            {data.paymentStatuses.length === 0 ? (
              <ChartEmptyState icon={<CreditCard className="h-6 w-6" />} message="จะแสดงเมื่อมีใบสั่งซื้อในช่วงเวลานี้" />
            ) : (
              <div className="mt-4 space-y-2">
                {data.paymentStatuses.map((p) => {
                  const tone = p.status === 'paid' ? 'success' : p.status === 'partial' ? 'warning' : p.status === 'overdue' ? 'error' : 'neutral';
                  return (
                    <div key={p.status} className="flex items-center justify-between rounded-card bg-surface-50/50 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className={`inline-block h-2 w-2 rounded-full ${tone === 'success' ? 'bg-success-500' : tone === 'warning' ? 'bg-warning-500' : tone === 'error' ? 'bg-error-500' : 'bg-surface-300'}`} />
                        <span className="text-sm text-surface-700">{PAYMENT_LABELS[p.status] ?? p.status}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs text-surface-500">{p.count} ใบ</span>
                        <span className="font-mono text-sm text-primary-700">{fmtBaht(p.amount)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Supplier breakdown */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
            <Building2 className="h-5 w-5 text-primary-500" />
            ซื้อจากซัพพลายเออร์เจ้าไหนเยอะสุด
            <HelpIcon text="มูลค่าและจำนวนใบสั่งซื้อแยกตามซัพพลายเออร์ จาก purchase_orders + suppliers" />
          </h3>
          {data.supplierBreakdown.length === 0 ? (
            <ChartEmptyState icon={<Building2 className="h-6 w-6" />} message="จะแสดงเมื่อมีใบสั่งซื้อที่ระบุซัพพลายเออร์" />
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                    <th className="pb-2 pr-4">ซัพพลายเออร์</th>
                    <th className="pb-2 pr-4 text-right">จำนวนใบ</th>
                    <th className="pb-2 text-right">มูลค่ารวม</th>
                  </tr>
                </thead>
                <tbody>
                  {data.supplierBreakdown.map((s, i) => (
                    <tr key={i} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                      <td className="py-2 pr-4 text-surface-700">
                        <span className="mr-2 font-mono text-xs text-surface-400">{i + 1}</span>
                        {s.name}
                      </td>
                      <td className="py-2 pr-4 text-right font-mono text-surface-600">{s.count} ใบ</td>
                      <td className="py-2 text-right font-mono text-primary-700">{fmtBaht(s.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Daily purchasing trend + Revenue vs Cost */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <Truck className="h-5 w-5 text-warning-500" />
              แนวโน้มการสั่งซื้อรายวัน
              <HelpIcon text="มูลค่าการสั่งซื้อรายวันจาก purchase_orders ในช่วงเวลาที่เลือก" />
            </h3>
            {data.dailyPurchasing.every((d) => d.value === 0) ? (
              <ChartEmptyState icon={<AreaIcon className="h-6 w-6" />} message="จะแสดงเมื่อมีใบสั่งซื้อในช่วงเวลานี้" />
            ) : (
              <div className="mt-4">
                <AreaChart data={data.dailyPurchasing.map((d) => ({ label: d.date.slice(5), value: d.value }))} color="#F59E0B"
                  valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              รายได้ vs ต้นทุน รายวัน
              <HelpIcon text="เปรียบเทียบรายได้และต้นทุนสินค้ารายวัน ในช่วงเวลาที่เลือก" />
            </h3>
            {data.dailyRevenue.every((d) => d.value === 0) && data.dailyCost.every((d) => d.value === 0) ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมีข้อมูลรายได้หรือต้นทุน" />
            ) : (
              <div className="mt-4">
                <MultiLineChart series={[
                  { label: 'รายได้', color: CHART_PALETTE[0], points: data.dailyRevenue.map((d) => ({ label: d.date.slice(5), value: d.value })) },
                  { label: 'ต้นทุน', color: CHART_PALETTE[1], points: data.dailyCost.map((d) => ({ label: d.date.slice(5), value: d.value })) },
                ]} height={220} valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Revenue by platform + Revenue by branch + Expense breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              รายได้แยกช่องทาง
              <HelpIcon text="สัดส่วนรายได้ตามช่องทางขาย จาก sales_records (หน้าร้าน, LINE)" />
            </h3>
            {data.revenueByPlatform.length === 0 ? (
              <ChartEmptyState icon={<PieIcon className="h-6 w-6" />} message="จะแสดงเมื่อมียอดขายในช่วงเวลานี้" />
            ) : (
              <div className="mt-4">
                <DonutChart
                  data={data.revenueByPlatform.map((p) => ({
                    label: PLATFORM_LABELS[p.platform] ?? p.platform,
                    value: p.amount,
                    color: PLATFORM_COLORS[p.platform] ?? '#94A3B8',
                  }))}
                  centerLabel="รายได้รวม"
                  centerValue={fmtBaht(data.totalRevenue)}
                />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <Building2 className="h-5 w-5 text-primary-500" />
              รายได้แยกสาขา
              <HelpIcon text="เปรียบเทียบรายได้แยกตามสาขา จาก sales_records" />
            </h3>
            {data.revenueByBranch.length === 0 ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมียอดขายจากสาขา" />
            ) : (
              <div className="mt-4">
                <BarChart data={data.revenueByBranch.slice(0, 6).map((b, i) => ({
                  label: b.name,
                  values: [{ value: b.amount, color: BRANCH_CHART_COLORS[i % BRANCH_CHART_COLORS.length] }],
                }))} height={200} valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              โครงสร้างค่าใช้จ่าย
              <HelpIcon text="สัดส่วนค่าใช้จ่าย: ต้นทุนสินค้า + เงินเดือน" />
            </h3>
            {data.expenseBreakdown.length === 0 ? (
              <ChartEmptyState icon={<PieIcon className="h-6 w-6" />} message="จะแสดงเมื่อมีค่าใช้จ่ายในช่วงเวลานี้" />
            ) : (
              <div className="mt-4">
                <DonutChart
                  data={data.expenseBreakdown.map((e, i) => ({
                    label: e.label,
                    value: e.amount,
                    color: CHART_PALETTE[i % CHART_PALETTE.length],
                  }))}
                  centerLabel="ค่าใช้จ่ายรวม"
                  centerValue={fmtBaht(data.expenseBreakdown.reduce((s, e) => s + e.amount, 0))}
                />
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Summary table */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
            สรุปการเงิน
            <HelpIcon text="สรุปรายได้ ต้นทุน กำไรขั้นต้น เงินเดือน และกำไรสุทธิ" />
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                  <th className="pb-2 pr-4">รายการ</th>
                  <th className="pb-2 text-right">มูลค่า</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-surface-50"><td className="py-2 pr-4 text-surface-700">รายได้รวม</td><td className="py-2 text-right font-mono text-primary-700">{fmtBaht(data.totalRevenue)}</td></tr>
                <tr className="border-b border-surface-50"><td className="py-2 pr-4 text-surface-700">ต้นทุนสินค้า</td><td className="py-2 text-right font-mono text-error-500">- {fmtBaht(data.totalCost)}</td></tr>
                <tr className="border-b border-surface-50"><td className="py-2 pr-4 font-medium text-surface-700">กำไรขั้นต้น</td><td className="py-2 text-right font-mono font-medium text-success-600">{fmtBaht(data.grossProfit)}</td></tr>
                <tr className="border-b border-surface-50"><td className="py-2 pr-4 text-surface-700">เงินเดือน</td><td className="py-2 text-right font-mono text-error-500">- {fmtBaht(data.totalSalary)}</td></tr>
                <tr className="border-b border-surface-100"><td className="py-2 pr-4 font-medium text-primary-900">กำไรสุทธิ</td><td className="py-2 text-right font-mono font-bold text-primary-900">{fmtBaht(data.netProfit)}</td></tr>
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
