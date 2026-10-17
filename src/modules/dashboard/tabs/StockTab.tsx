import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Package, AlertTriangle, TrendingDown, ArrowDownToLine, ArrowUpFromLine, BarChart3, AreaChart as AreaIcon, PieChart as PieIcon, MapPin, Trophy, Clock, Filter, TrendingUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, StatCard, Badge, EmptyState, BarChart, AreaChart, DonutChart, HelpIcon, MultiLineChart, MultiSelect } from '@/components/ui';
import { bangkokStartOfDay, bangkokEndOfDay, bangkokToday, enumerateDates } from '@/lib/timezone';
import { BRANCH_CHART_COLORS, PLATFORM_COLORS, PLATFORM_LABELS, fmtBaht } from '../dashboardTypes';
import { CHART_PALETTE } from '@/components/ui/Charts';
import { ChartEmptyState } from '../dashboardHelpers';
import { WITHDRAW_TYPE_OPTIONS, WITHDRAW_TYPE_LABELS } from '../../stock/lib/withdrawTypes';

// Withdraw type labels — now imported from shared module
const WITHDRAW_LABELS = WITHDRAW_TYPE_LABELS;

// Withdraw types that are "real" sales channels (not zero-value)
const CHANNEL_WITHDRAW_TYPES = [
  'storefront', 'online_line', 'online_tiktok', 'online_shopee', 'online_lazada',
  'express_spx', 'express_food', 'credit_partner', 'cost_partner',
];

type SellTag = 'ขายดี' | 'ปานกลาง' | 'ขายไม่ออก';

interface StockTabData {
  totalValue: number;
  totalProducts: number;
  lowStockCount: number;
  nearExpiryCount: number;
  receiveCount: number;
  receiveValue: number;
  withdrawCount: number;
  withdrawValue: number;
  platformGrossValue: number;
  platformFeeValue: number;
  platformNetValue: number;
  transferCount: number;
  recentMovements: { id: string; movement_type: string; quantity: number; total_amount: number; product_name: string; created_at: string; withdraw_type: string | null; branch_name: string }[];
  movementByChannel: { type: string; label: string; count: number; amount: number; color: string }[];
  dailyStockValue: { date: string; value: number }[];
  lowStockProducts: { name: string; quantity: number; branch_name: string; brand: string | null; sellTag: SellTag }[];
  stockByBranch: { name: string; value: number }[];
  stockByBrand: { name: string; value: number }[];
  topProducts: { name: string; quantity: number; amount: number; brand: string | null; category: string | null; sellTag: SellTag }[];
  forecast: { name: string; pastQty: number; predictedQty: number }[];
  brandOptions: string[];
  categoryOptions: string[];
}

const EMPTY: StockTabData = {
  totalValue: 0, totalProducts: 0, lowStockCount: 0, nearExpiryCount: 0,
  receiveCount: 0, receiveValue: 0, withdrawCount: 0, withdrawValue: 0,
  transferCount: 0, platformGrossValue: 0, platformFeeValue: 0, platformNetValue: 0,
  recentMovements: [], movementByChannel: [], dailyStockValue: [],
  lowStockProducts: [], stockByBranch: [], stockByBrand: [], topProducts: [], forecast: [],
  brandOptions: [], categoryOptions: [],
};

export function StockTab({ dateRange, branchId, userBranchIds }: {
  dateRange: { from: string; to: string };
  branchId: string | null;
  userBranchIds: string[] | null;
}) {
  const [data, setData] = useState<StockTabData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const hasLoaded = useRef(false);
  const [filterBrand, setFilterBrand] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterSellTag, setFilterSellTag] = useState<'' | SellTag>('');
  const [filterWithdrawTypes, setFilterWithdrawTypes] = useState<string[]>([]);
  const [lowStockFilterBrand, setLowStockFilterBrand] = useState('');
  const [lowStockFilterSellTag, setLowStockFilterSellTag] = useState<'' | SellTag>('');

  const branchFilter = useCallback((q: any) => {
    if (branchId) return q.eq('branch_id', branchId);
    if (userBranchIds && userBranchIds.length > 0) return q.in('branch_id', userBranchIds);
    return q;
  }, [branchId, userBranchIds]);

  const isAllBranches = !branchId;

  useEffect(() => {
    (async () => {
      if (!hasLoaded.current) setLoading(true);

      // Lots with product info for brand breakdown
      let lotsQ = supabase.from('lots')
        .select('id, quantity, cost_price, sell_price, price_storefront, price_tiktok, price_shopee, price_lazada, price_line, expiry_date, is_active, product_id, branch_id, product:products(name, brand)')
        .eq('is_active', true);
      if (branchId) lotsQ = lotsQ.eq('branch_id', branchId);
      else if (userBranchIds && userBranchIds.length > 0) lotsQ = lotsQ.in('branch_id', userBranchIds);
      const { data: lotsData } = await lotsQ;

      // All lots for branch comparison
      let allLotsQ = supabase.from('lots')
        .select('quantity, cost_price, branch_id, product:products(brand)')
        .eq('is_active', true);
      if (userBranchIds && userBranchIds.length > 0) allLotsQ = allLotsQ.in('branch_id', userBranchIds);
      const { data: allLotsData } = await allLotsQ;

      // Products count — use head count to avoid 1000-row default limit
      const { count: productCount } = await supabase.from('products').select('id', { count: 'exact', head: true });
      const prodQ = supabase.from('products').select('id, name, status, min_stock_alert, brand, category').limit(10000);
      const { data: productsData } = await prodQ;

      // Movements
      let movementsQ = supabase.from('stock_movements')
        .select('id, movement_type, quantity, total_amount, unit_price, withdraw_type, lot_id, created_at, product_id, branch_id, lot:lots(*) , product:products(name, brand, category)')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to))
        .order('created_at', { ascending: false }).limit(500);
      if (filterWithdrawTypes.length > 0) movementsQ = movementsQ.in('withdraw_type', filterWithdrawTypes);
      movementsQ = branchFilter(movementsQ);
      const { data: movementsData } = await movementsQ;

      const movementProductIds = [...new Set((movementsData ?? []).map((movement: any) => movement.product_id).filter(Boolean))];
      let priceLotsQ = supabase.from('lots')
        .select('id, quantity, cost_price, sell_price, price_storefront, price_tiktok, price_shopee, price_lazada, price_line, product_id, branch_id')
        .in('product_id', movementProductIds.length > 0 ? movementProductIds : ['00000000-0000-0000-0000-000000000000']);
      if (branchId) priceLotsQ = priceLotsQ.eq('branch_id', branchId);
      else if (userBranchIds && userBranchIds.length > 0) priceLotsQ = priceLotsQ.in('branch_id', userBranchIds);
      const { data: priceLotsData } = await priceLotsQ;

      // Withdraw movements for sell-tag calculation (last 2 months)
      const twoMonthsAgo = new Date();
      twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);
      let withdrawHistoryQ = supabase.from('stock_movements')
        .select('product_id, created_at, movement_type, withdraw_type')
        .eq('movement_type', 'withdraw')
        .gte('created_at', twoMonthsAgo.toISOString())
        .order('created_at', { ascending: false }).limit(5000);
      withdrawHistoryQ = branchFilter(withdrawHistoryQ);
      const { data: withdrawHistoryData } = await withdrawHistoryQ;

      // Branch names
      const { data: branchNames } = await supabase.from('branches').select('id, name');
      const branchNameMap = new Map((branchNames ?? []).map((b: any) => [b.id, b.name]));
      const { data: platformSettingsData } = await supabase.from('platform_settings').select('platform, fee_percent');
      const platformFeeMap = new Map((platformSettingsData ?? []).map((setting: any) => [setting.platform, Number(setting.fee_percent) || 0]));

      // Brand/category options
      const allProducts = (productsData ?? []) as any[];
      const brandOptions = [...new Set(allProducts.map((p) => p.brand).filter(Boolean))].sort();
      const categoryOptions = [...new Set(allProducts.map((p) => p.category).filter(Boolean))].sort();

      // Compute sell tags
      const now = new Date();
      const oneMonthAgo = new Date(); oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
      const twoMonthsAgoDate = new Date(); twoMonthsAgoDate.setMonth(twoMonthsAgoDate.getMonth() - 2);
      const withdrawCountByProduct = new Map<string, { last30: number; last60: number }>();
      for (const m of (withdrawHistoryData ?? []) as any[]) {
        if (!m.product_id) continue;
        const entry = withdrawCountByProduct.get(m.product_id) ?? { last30: 0, last60: 0 };
        const mDate = new Date(m.created_at);
        if (mDate >= oneMonthAgo) entry.last30 += 1;
        if (mDate >= twoMonthsAgoDate) entry.last60 += 1;
        withdrawCountByProduct.set(m.product_id, entry);
      }
      const computeSellTag = (productId: string | null): SellTag => {
        if (!productId) return 'ขายไม่ออก';
        const e = withdrawCountByProduct.get(productId);
        if (!e || e.last60 === 0) return 'ขายไม่ออก';
        if (e.last30 >= 15) return 'ขายดี';
        return 'ปานกลาง';
      };

      const lots = (lotsData ?? []) as any[];
      const priceLots = (priceLotsData ?? []) as any[];
      const stockValue = lots.reduce((s, l) => s + (l.quantity || 0) * Number(l.cost_price || 0), 0);
      const totalProducts = productCount ?? allProducts.filter((p) => p.status === 'active').length;

      // Stock by branch (all branches) or by brand (specific branch)
      const allLots = (allLotsData ?? []) as any[];
      let stockByBranch: { name: string; value: number }[] = [];
      let stockByBrand: { name: string; value: number }[] = [];

      if (isAllBranches) {
        const branchStockMap = new Map<string, number>();
        for (const l of allLots) {
          const bName = branchNameMap.get(l.branch_id) ?? 'ไม่ระบุ';
          branchStockMap.set(bName, (branchStockMap.get(bName) ?? 0) + (l.quantity || 0) * Number(l.cost_price || 0));
        }
        stockByBranch = Array.from(branchStockMap.entries()).map(([name, value]) => ({ name, value }))
          .sort((a, b) => b.value - a.value);
      } else {
        const brandStockMap = new Map<string, number>();
        for (const l of lots) {
          const brand = l.product?.brand ?? 'ไม่ระบุแบรนด์';
          brandStockMap.set(brand, (brandStockMap.get(brand) ?? 0) + (l.quantity || 0) * Number(l.cost_price || 0));
        }
        stockByBrand = Array.from(brandStockMap.entries()).map(([name, value]) => ({ name, value }))
          .sort((a, b) => b.value - a.value).slice(0, 12);
      }

      // Low stock with sell tags
      const lowStockLots = lots.filter((l) => l.quantity <= 5 && l.quantity > 0);
      const lowStockProducts = lowStockLots.map((l) => ({
        name: l.product?.name ?? 'ไม่ระบุ',
        quantity: l.quantity,
        branch_name: branchNameMap.get(l.branch_id) ?? '',
        brand: l.product?.brand ?? null,
        sellTag: computeSellTag(l.product_id),
      }));

      // Near expiry
      const now7d = new Date(); now7d.setDate(now7d.getDate() + 7);
      const nearExpiryCount = lots.filter((l) => l.expiry_date && new Date(l.expiry_date) <= now7d && l.quantity > 0).length;

      // Movements
      const movements = (movementsData ?? []) as any[];
      const receiveMovements = movements.filter((m) => m.movement_type === 'receive');
      const withdrawMovements = movements.filter((m) => m.movement_type === 'withdraw');
      const transferMovements = movements.filter((m) => m.movement_type === 'transfer');
      const receiveValue = receiveMovements.reduce((s, m) => s + Number(m.total_amount || 0), 0);
      const getWithdrawUnitPrice = (movement: any): number => {
        if (Number(movement.unit_price) > 0) return Number(movement.unit_price);
        const relatedLot = Array.isArray(movement.lot) ? movement.lot[0] : movement.lot;
        const lot = relatedLot ?? priceLots.find((candidate) => candidate.id === movement.lot_id) ?? priceLots.find((candidate) => candidate.product_id === movement.product_id && candidate.branch_id === movement.branch_id && Number(candidate.cost_price) > 0);
        if (!lot) return 0;
        const prices: Record<string, number> = {
          storefront: Number(lot.price_storefront) || Number(lot.sell_price) || 0,
          online_line: Number(lot.price_storefront) || Number(lot.sell_price) || 0,
          online_tiktok: Number(lot.price_tiktok) || 0,
          online_shopee: Number(lot.price_shopee) || 0,
          online_lazada: Number(lot.price_lazada) || 0,
          express_spx: Number(lot.price_shopee) || 0,
          express_food: Number(lot.price_lazada) || 0,
          credit_partner: Number(lot.cost_price) || 0,
          buddy_credit: Number(lot.cost_price) || 0,
          cost_partner: Number(lot.cost_price) || 0,
        };
        return prices[movement.withdraw_type] ?? 0;
      };
      const getWithdrawAmount = (movement: any): number => {
        const storedAmount = Number(movement.total_amount) || 0;
        return storedAmount > 0 ? storedAmount : Math.abs(Number(movement.quantity) || 0) * getWithdrawUnitPrice(movement);
      };
      const withdrawValue = withdrawMovements.reduce((s, m) => s + getWithdrawAmount(m), 0);
      const platformMap: Record<string, string> = {
        storefront: 'storefront', online_line: 'line', online_tiktok: 'tiktok',
        online_shopee: 'shopee', online_lazada: 'lazada', express_spx: 'shopee', express_food: 'lazada',
      };
      const platformGrossValue = withdrawMovements.reduce((sum, movement) => sum + (platformMap[movement.withdraw_type] ? getWithdrawAmount(movement) : 0), 0);
      const platformFeeValue = withdrawMovements.reduce((sum, movement) => {
        const platform = platformMap[movement.withdraw_type];
        return sum + (platform ? getWithdrawAmount(movement) * (platformFeeMap.get(platform) ?? 0) / 100 : 0);
      }, 0);
      const platformNetValue = platformGrossValue - platformFeeValue;

      // Movement by channel (withdraw_type) — filter out zero-amount
      const channelMap = new Map<string, { count: number; amount: number }>();
      for (const m of withdrawMovements) {
        const t = m.withdraw_type ?? 'unknown';
        const e = channelMap.get(t) ?? { count: 0, amount: 0 };
        e.count += 1; e.amount += getWithdrawAmount(m);
        channelMap.set(t, e);
      }
      const movementByChannel = CHANNEL_WITHDRAW_TYPES
        .map((t) => ({
          type: t,
          label: WITHDRAW_LABELS[t] ?? t,
          count: channelMap.get(t)?.count ?? 0,
          amount: channelMap.get(t)?.amount ?? 0,
          color: PLATFORM_COLORS[t] ?? CHART_PALETTE[CHANNEL_WITHDRAW_TYPES.indexOf(t) % CHART_PALETTE.length],
        }))
        .filter((c) => c.count > 0); // hide zero-count channels

      // Top products with filters
      const filteredWithdrawMovements = withdrawMovements.filter((m) => {
        const p = m.product as any;
        if (filterBrand && p?.brand !== filterBrand) return false;
        if (filterCategory && p?.category !== filterCategory) return false;
        return true;
      });
      const prodMoveMap = new Map<string, { name: string; quantity: number; amount: number; brand: string | null; category: string | null; productId: string | null }>();
      for (const m of filteredWithdrawMovements) {
        const p = m.product as any;
        const pid = m.product_id ?? m.product?.name ?? 'unknown';
        const name = p?.name ?? 'ไม่ระบุ';
        const e = prodMoveMap.get(pid) ?? { name, quantity: 0, amount: 0, brand: p?.brand ?? null, category: p?.category ?? null, productId: m.product_id };
        e.quantity += Math.abs(m.quantity || 0);
        e.amount += getWithdrawAmount(m);
        prodMoveMap.set(pid, e);
      }
      let topProducts = Array.from(prodMoveMap.values())
        .map((p) => ({ ...p, sellTag: computeSellTag(p.productId) }))
        .sort((a, b) => b.amount - a.amount);
      if (filterSellTag) topProducts = topProducts.filter((p) => p.sellTag === filterSellTag);
      topProducts = topProducts.slice(0, 10);

      // Forecast: simple linear projection from last 2 months withdraw data
      // Group by product, compute avg monthly withdraws, project next month
      const monthlyAvgByProduct = new Map<string, { name: string; avgQty: number }>();
      for (const [pid, counts] of withdrawCountByProduct.entries()) {
        const avgQty = counts.last60 / 2; // per month
        const prod = allProducts.find((p) => p.id === pid);
        if (avgQty > 0 && prod) monthlyAvgByProduct.set(pid, { name: prod.name, avgQty });
      }
      const forecast = Array.from(monthlyAvgByProduct.entries())
        .map(([_, v]) => ({ name: v.name, pastQty: Math.round(v.avgQty), predictedQty: Math.round(v.avgQty * 1.05) }))
        .sort((a, b) => b.predictedQty - a.predictedQty)
        .slice(0, 10);

      // Daily stock value snapshots
      const today = bangkokToday();
      const { data: snapData } = await supabase
        .from('stock_value_snapshots')
        .select('snapshot_date, total_value, branch_id')
        .gte('snapshot_date', dateRange.from)
        .lte('snapshot_date', dateRange.to)
        .order('snapshot_date');
      const snaps = (snapData ?? []) as any[];
      const snapMap = new Map<string, number>();
      if (branchId) {
        for (const s of snaps) if (s.branch_id === branchId) snapMap.set(s.snapshot_date, Number(s.total_value));
      } else {
        for (const s of snaps) snapMap.set(s.snapshot_date, (snapMap.get(s.snapshot_date) ?? 0) + Number(s.total_value));
      }
      await supabase.rpc('snapshot_stock_value', { p_date: today, p_branch_id: branchId ?? null });
      const allDates = enumerateDates(dateRange.from, dateRange.to);
      const dailyStockValue = allDates.map((d) => ({
        date: d,
        value: d === today ? stockValue : (snapMap.get(d) ?? 0),
      }));

      // Recent movements with branch name
      const recentMovements = movements.slice(0, 15).map((m) => ({
        id: m.id, movement_type: m.movement_type, quantity: m.quantity,
        total_amount: Number(m.total_amount || 0),
        product_name: m.product?.name ?? 'ไม่ระบุ',
        created_at: m.created_at,
        withdraw_type: m.withdraw_type,
        branch_name: branchNameMap.get(m.branch_id) ?? '',
      }));

      setData({
        totalValue: stockValue, totalProducts, lowStockCount: lowStockLots.length, nearExpiryCount,
        receiveCount: receiveMovements.length, receiveValue,
        withdrawCount: withdrawMovements.length, withdrawValue,
        platformGrossValue, platformFeeValue, platformNetValue,
        transferCount: transferMovements.length,
        recentMovements, movementByChannel, dailyStockValue,
        lowStockProducts, stockByBranch, stockByBrand, topProducts, forecast,
        brandOptions, categoryOptions,
      });
      hasLoaded.current = true;
      setLoading(false);
    })();
  }, [dateRange.from, dateRange.to, branchId, userBranchIds, branchFilter, filterBrand, filterCategory, filterSellTag, filterWithdrawTypes, isAllBranches]);

  // Filter low stock products by brand and sell tag
  const filteredLowStock = useMemo(() => {
    let result = data.lowStockProducts;
    if (lowStockFilterBrand) result = result.filter((p) => p.brand === lowStockFilterBrand);
    if (lowStockFilterSellTag) result = result.filter((p) => p.sellTag === lowStockFilterSellTag);
    return result;
  }, [data.lowStockProducts, lowStockFilterBrand, lowStockFilterSellTag]);

  if (loading) return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /></div>;

  const sellTagColor = (tag: SellTag) => tag === 'ขายดี' ? 'success' : tag === 'ปานกลาง' ? 'warning' : 'default';

  return (
    <div className="space-y-6">
      {/* Withdraw type filter */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-surface-500">กรองตามประเภทเบิกออก:</span>
        <MultiSelect
          options={WITHDRAW_TYPE_OPTIONS}
          selected={filterWithdrawTypes}
          onChange={setFilterWithdrawTypes}
          placeholder="ทั้งหมด"
          className="w-56"
        />
        {filterWithdrawTypes.length > 0 && (
          <span className="text-xs text-surface-400">{filterWithdrawTypes.length} ประเภทที่เลือก</span>
        )}
      </div>

      {/* Summary cards */}
      <div className="dashboard-stat-panel">
      <div className="dashboard-stat-items grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="มูลค่าสต็อก" value={fmtBaht(data.totalValue)} hint="คงเหลือ × ต้นทุน" icon={<Package className="h-5 w-5" />} animate />
        <StatCard label="สินค้าทั้งหมด" value={String(data.totalProducts)} hint="รายการที่ใช้งาน" icon={<Package className="h-5 w-5" />} variant="dark" animate />
        <StatCard label="สต็อกต่ำ" value={String(data.lowStockCount)} hint="≤ 5 ชิ้น" icon={<AlertTriangle className="h-5 w-5" />} animate />
        <StatCard label="ใกล้หมดอายุ" value={String(data.nearExpiryCount)} hint="ภายใน 7 วัน" icon={<AlertTriangle className="h-5 w-5" />} animate />
      </div>

      <div className="dashboard-stat-items mt-3 grid grid-cols-1 gap-3 sm:mt-4 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
        <StatCard label="รับเข้า" value={fmtBaht(data.receiveValue)} hint={`${data.receiveCount} รายการ`} icon={<ArrowDownToLine className="h-5 w-5" />} animate />
        <StatCard label="เบิกออก" value={fmtBaht(data.withdrawValue)} hint={`${data.withdrawCount} รายการ`} icon={<ArrowUpFromLine className="h-5 w-5" />} animate />
        <StatCard label="ยอดสุทธิหลังหักแพลตฟอร์ม" value={fmtBaht(data.platformNetValue ?? 0)} hint={`ยอดขาย ${fmtBaht(data.platformGrossValue ?? 0)} · ค่าธรรมเนียม ${fmtBaht(data.platformFeeValue ?? 0)}`} icon={<TrendingUp className="h-5 w-5" />} variant="dark" animate />
        <StatCard label="โอนย้าย" value={String(data.transferCount)} hint="รายการโอน" icon={<TrendingDown className="h-5 w-5" />} animate />
      </div>
      </div>

      {/* Stock value chart + branch/brand breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              มูลค่าสต็อก
              <HelpIcon text="คำนวณจาก lot ที่ใช้งานอยู่: จำนวน × ราคาทุน (cost_price)" />
            </h3>
            {data.totalValue === 0 ? (
              <ChartEmptyState icon={<AreaIcon className="h-6 w-6" />} message="จะแสดงเมื่อมีสินค้าในสต็อก" />
            ) : (
              <div className="mt-4">
                <AreaChart data={data.dailyStockValue.map((d) => ({ label: d.date.slice(5), value: d.value }))} color="#F59E0B"
                  valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <MapPin className="h-5 w-5 text-primary-500" />
              {isAllBranches ? 'มูลค่าสต็อกแยกสาขา' : 'มูลค่าสต็อกแยกแบรนด์'}
              <HelpIcon text={isAllBranches
                ? "เมื่อเลือก 'ทุกสาขา' แสดงมูลค่าสต็อกรวมแยกตามสาขา"
                : "เมื่อเลือกสาขาเจาะจง แสดงสัดส่วนมูลค่าสต็อกแยกตามแบรนด์ของสาขานั้น"} />
            </h3>
            {isAllBranches ? (
              data.stockByBranch.length === 0 ? (
                <ChartEmptyState icon={<PieIcon className="h-6 w-6" />} message="จะแสดงเมื่อมีสินค้าในสต็อก" />
              ) : (
                <div className="mt-4">
                  <DonutChart
                    data={data.stockByBranch.map((b, i) => ({ label: b.name, value: b.value, color: CHART_PALETTE[i % CHART_PALETTE.length] }))}
                    centerLabel="มูลค่ารวม" centerValue={fmtBaht(data.totalValue)}
                  />
                </div>
              )
            ) : (
              data.stockByBrand.length === 0 ? (
                <ChartEmptyState icon={<PieIcon className="h-6 w-6" />} message="จะแสดงเมื่อมีสินค้าในสต็อก" />
              ) : (
                <div className="mt-4">
                  <DonutChart
                    data={data.stockByBrand.map((b, i) => ({ label: b.name, value: b.value, color: CHART_PALETTE[i % CHART_PALETTE.length] }))}
                    centerLabel="มูลค่ารวม" centerValue={fmtBaht(data.totalValue)}
                  />
                </div>
              )
            )}
          </CardBody>
        </Card>
      </div>

      {/* Movement by channel (hide zero) + Movement value by channel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              สัดส่วนการเบิกออกแยกช่องทาง
              <HelpIcon text="จำนวนรายการเบิกออกแยกตามช่องทาง (withdraw_type) ช่องทางที่ไม่มียอดจะไม่แสดง" />
            </h3>
            {data.movementByChannel.length === 0 ? (
              <ChartEmptyState icon={<PieIcon className="h-6 w-6" />} message="จะแสดงเมื่อมีการเบิกออกในช่วงเวลาที่เลือก" />
            ) : (
              <div className="mt-4">
                <DonutChart
                  data={data.movementByChannel.map((c) => ({ label: c.label, value: c.count, color: c.color }))}
                  centerLabel="รายการทั้งหมด"
                  centerValue={String(data.movementByChannel.reduce((s, c) => s + c.count, 0))}
                  valueFormatter={(v) => `${v.toLocaleString('th-TH', { maximumFractionDigits: 0 })} รายการ`}
                />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              มูลค่าการเบิกออกแยกช่องทาง
              <HelpIcon text="มูลค่ารวมแยกตามช่องทาง (withdraw_type) ช่องทางที่ไม่มียอดจะไม่แสดง" />
            </h3>
            {data.movementByChannel.length === 0 ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมีการเบิกออก" />
            ) : (
              <div className="mt-4">
                <BarChart data={data.movementByChannel.map((c) => ({
                  label: c.label,
                  values: [{ value: c.amount, color: c.color }],
                }))} height={200} valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Top 10 products with filters + sell tags */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
            <Trophy className="h-5 w-5 text-warning-500" />
            สินค้า Top 10 ที่ออกเยอะและมูลค่าสูง
            <HelpIcon text="เรียงตามมูลค่าเบิกออก มีตัวกรองแบรนด์ หมวดหมู่ และแท็กขายดี/ปานกลาง/ขายไม่ออก" />
          </h3>
          {/* Filters */}
          <div className="mt-3 flex flex-wrap gap-2">
            <select value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)}
              className="rounded-card border border-surface-200 bg-white px-3 py-1.5 text-xs text-surface-700">
              <option value="">ทุกแบรนด์</option>
              {data.brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}
              className="rounded-card border border-surface-200 bg-white px-3 py-1.5 text-xs text-surface-700">
              <option value="">ทุกหมวดหมู่</option>
              {data.categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={filterSellTag} onChange={(e) => setFilterSellTag(e.target.value as '' | SellTag)}
              className="rounded-card border border-surface-200 bg-white px-3 py-1.5 text-xs text-surface-700">
              <option value="">ทุกประเภท</option>
              <option value="ขายดี">ขายดี</option>
              <option value="ปานกลาง">ปานกลาง</option>
              <option value="ขายไม่ออก">ขายไม่ออก</option>
            </select>
          </div>
          {data.topProducts.length === 0 ? (
            <ChartEmptyState icon={<Trophy className="h-6 w-6" />} message="จะแสดงเมื่อมีการเบิกออกในช่วงเวลาที่เลือก" />
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                    <th className="pb-2 pr-4">#</th>
                    <th className="pb-2 pr-4">สินค้า</th>
                    <th className="pb-2 pr-4">แท็ก</th>
                    <th className="pb-2 pr-4 text-right">จำนวน</th>
                    <th className="pb-2 text-right">มูลค่า</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.map((p, i) => (
                    <tr key={i} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                      <td className="py-2 pr-4 font-mono text-xs text-surface-400">{i + 1}</td>
                      <td className="py-2 pr-4 text-surface-700">{p.name}</td>
                      <td className="py-2 pr-4"><Badge tone={sellTagColor(p.sellTag)}>{p.sellTag}</Badge></td>
                      <td className="py-2 pr-4 text-right font-mono text-surface-600">{p.quantity}</td>
                      <td className="py-2 text-right font-mono text-primary-700">{fmtBaht(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Forecast chart */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
            <TrendingUp className="h-5 w-5 text-success-500" />
            คาดการณ์สินค้าที่จะขายออกล่วงหน้า
            <HelpIcon text="คาดการณ์จากแนวโน้มการเบิกออกย้อนหลัง 2 เดือน (เฉลี่ยรายเดือน × 1.05)" />
          </h3>
          {data.forecast.length === 0 ? (
            <ChartEmptyState icon={<TrendingUp className="h-6 w-6" />} message="จะแสดงเมื่อมีข้อมูลการเบิกออกเพียงพอ" />
          ) : (
            <div className="mt-4">
              <BarChart data={data.forecast.map((f, i) => ({
                label: f.name.length > 15 ? f.name.slice(0, 13) + '..' : f.name,
                values: [
                  { value: f.pastQty, color: '#94A3B8', name: 'เฉลี่ยเดือนที่แล้ว' },
                  { value: f.predictedQty, color: '#3FA66B', name: 'คาดการณ์เดือนหน้า' },
                ],
              }))} height={220} valueFormatter={(v) => `${v} ชิ้น`} />
            </div>
          )}
        </CardBody>
      </Card>

      {/* Low stock with filters */}
      {data.lowStockProducts.length > 0 && (
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
              สินค้าสต็อกต่ำ
              <HelpIcon text="สินค้าที่เหลือ ≤ 5 ชิ้น กรองตามแบรนด์และแท็กขายดีได้" />
            </h3>
            <div className="mb-3 flex flex-wrap gap-2">
              <select value={lowStockFilterBrand} onChange={(e) => setLowStockFilterBrand(e.target.value)}
                className="rounded-card border border-surface-200 bg-white px-3 py-1.5 text-xs text-surface-700">
                <option value="">ทุกแบรนด์</option>
                {data.brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
              <select value={lowStockFilterSellTag} onChange={(e) => setLowStockFilterSellTag(e.target.value as '' | SellTag)}
                className="rounded-card border border-surface-200 bg-white px-3 py-1.5 text-xs text-surface-700">
                <option value="">ทุกประเภท</option>
                <option value="ขายดี">ขายดี</option>
                <option value="ปานกลาง">ปานกลาง</option>
                <option value="ขายไม่ออก">ขายไม่ออก</option>
              </select>
            </div>
            {filteredLowStock.length === 0 ? (
              <p className="text-sm text-surface-400 py-4 text-center">ไม่มีสินค้าที่ตรงกับตัวกรอง</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                      <th className="pb-2 pr-4">สินค้า</th>
                      <th className="pb-2 pr-4">สาขา</th>
                      <th className="pb-2 pr-4">แท็ก</th>
                      <th className="pb-2 text-right">คงเหลือ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLowStock.map((p, i) => (
                      <tr key={i} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                        <td className="py-2 pr-4 text-surface-700">{p.name}</td>
                        <td className="py-2 pr-4 text-surface-500">{p.branch_name}</td>
                        <td className="py-2 pr-4"><Badge tone={sellTagColor(p.sellTag)}>{p.sellTag}</Badge></td>
                        <td className="py-2 text-right"><Badge tone="warning">{p.quantity}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Recent movements */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
            การเคลื่อนไหวล่าสุด
            <HelpIcon text={isAllBranches ? "15 รายการล่าสุดจากทุกสาขารวมกัน" : "15 รายการล่าสุดจากสาขาที่เลือก"} />
          </h3>
          {data.recentMovements.length === 0 ? (
            <EmptyState icon={<Package className="h-8 w-8" />} title="ยังไม่มีการเคลื่อนไหวสต็อก" description="ข้อมูลจาก stock_movements จะแสดงที่นี่" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                    <th className="pb-2 pr-4">ประเภท</th>
                    {isAllBranches && <th className="pb-2 pr-4">สาขา</th>}
                    <th className="pb-2 pr-4">สินค้า</th>
                    <th className="pb-2 pr-4 text-right">จำนวน</th>
                    <th className="pb-2 pr-4 text-right">มูลค่า</th>
                    <th className="pb-2">วันที่</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentMovements.map((m) => (
                    <tr key={m.id} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                      <td className="py-2 pr-4">
                        <Badge tone={m.movement_type === 'receive' ? 'success' : m.movement_type === 'withdraw' ? 'warning' : 'info'}>
                          {m.withdraw_type ? (WITHDRAW_LABELS[m.withdraw_type] ?? m.withdraw_type) : m.movement_type === 'receive' ? 'รับเข้า' : m.movement_type === 'transfer' ? 'โอน' : m.movement_type}
                        </Badge>
                      </td>
                      {isAllBranches && <td className="py-2 pr-4 text-surface-500">{m.branch_name}</td>}
                      <td className="py-2 pr-4 text-surface-700">{m.product_name}</td>
                      <td className="py-2 pr-4 text-right font-mono text-surface-600">{m.quantity}</td>
                      <td className="py-2 pr-4 text-right font-mono text-primary-700">{fmtBaht(m.total_amount)}</td>
                      <td className="py-2 font-mono text-xs text-surface-500">{new Date(m.created_at).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
