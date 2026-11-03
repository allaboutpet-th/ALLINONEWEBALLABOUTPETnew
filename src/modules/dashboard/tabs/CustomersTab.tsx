import { useEffect, useState, useCallback } from 'react';
import { UserCircle, ShoppingBag, Star, Users, Trophy, TrendingUp, BarChart3, Package } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, StatCard, Badge, EmptyState, LineChart, BarChart, HelpIcon } from '@/components/ui';
import { bangkokStartOfDay, bangkokEndOfDay, enumerateDates, formatBangkokDateTime } from '@/lib/timezone';
import { PLATFORM_LABELS, fmtBaht, pctChange } from '../dashboardTypes';
import { CHART_PALETTE } from '@/components/ui/Charts';
import { ChangeBadge, ChartEmptyState } from '../dashboardHelpers';

interface CustomersTabData {
  totalCustomers: number;
  newCustomers: number;
  lineOaSales: number;
  totalOrders: number;
  topCustomers: { id: string; name: string; platform: string; totalSpent: number; orderCount: number }[];
  lineOrdersDaily: { date: string; amount: number }[];
  popularProducts: { name: string; quantity: number; amount: number }[];
  recentOrders: {
    id: string;
    order_number: string;
    platform: string;
    total_amount: number;
    status: string;
    created_at: string;
  }[];
  prevNewCustomers: number;
}

const EMPTY: CustomersTabData = {
  totalCustomers: 0,
  newCustomers: 0,
  lineOaSales: 0,
  totalOrders: 0,
  topCustomers: [],
  lineOrdersDaily: [],
  popularProducts: [],
  recentOrders: [],
  prevNewCustomers: 0,
};

function statusTone(status: string): 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info' {
  const s = (status || '').toLowerCase();
  if (s === 'paid' || s === 'completed' || s === 'delivered' || s === 'fulfilled') return 'success';
  if (s === 'pending' || s === 'processing' || s === 'to_ship') return 'warning';
  if (s === 'cancelled' || s === 'failed' || s === 'refunded' || s === 'returned') return 'error';
  if (s === 'shipped' || s === 'in_transit') return 'info';
  return 'neutral';
}

export function CustomersTab({ dateRange, prevRange, branchId, userBranchIds }: {
  dateRange: { from: string; to: string };
  prevRange: { from: string; to: string };
  branchId: string | null;
  userBranchIds: string[] | null;
}) {
  const [data, setData] = useState<CustomersTabData>(EMPTY);
  const [loading, setLoading] = useState(true);

  const branchFilter = useCallback((q: any) => {
    if (branchId) return q.eq('branch_id', branchId);
    if (userBranchIds && userBranchIds.length > 0) return q.in('branch_id', userBranchIds);
    return q;
  }, [branchId, userBranchIds]);

  useEffect(() => {
    (async () => {
      setLoading(true);

      let customersQ = supabase.from('online_customers')
        .select('id, name, platform, total_spent, order_count, created_at');
      customersQ = branchFilter(customersQ);
      const { data: customersData } = await customersQ;
      const customers = (customersData ?? []) as any[];

      const totalCustomers = customers.length;

      let newCustomersQ = supabase.from('online_customers')
        .select('id, created_at')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to));
      newCustomersQ = branchFilter(newCustomersQ);
      const { data: newCustomersData } = await newCustomersQ;
      const newCustomers = (newCustomersData ?? []).length;

      let prevNewCustomersQ = supabase.from('online_customers')
        .select('id, created_at')
        .gte('created_at', bangkokStartOfDay(prevRange.from))
        .lte('created_at', bangkokEndOfDay(prevRange.to));
      prevNewCustomersQ = branchFilter(prevNewCustomersQ);
      const { data: prevNewCustomersData } = await prevNewCustomersQ;
      const prevNewCustomers = (prevNewCustomersData ?? []).length;

      // LINE OA orders for this period
      let lineOrdersQ = supabase.from('online_orders')
        .select('id, total_amount, created_at')
        .eq('platform', 'line')
        .gte('created_at', bangkokStartOfDay(dateRange.from))
        .lte('created_at', bangkokEndOfDay(dateRange.to));
      lineOrdersQ = branchFilter(lineOrdersQ);
      const { data: lineOrdersData } = await lineOrdersQ;
      const lineOrders = (lineOrdersData ?? []) as any[];

      const lineOaSales = lineOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
      const totalOrders = lineOrders.length;

      // Top customers by total spent
      const topCustomers = customers
        .map((c) => ({
          id: c.id,
          name: c.name ?? 'ไม่ระบุ',
          platform: c.platform ?? 'other',
          totalSpent: Number(c.total_spent || 0),
          orderCount: c.order_count || 0,
        }))
        .filter((c) => c.totalSpent > 0)
        .sort((a, b) => b.totalSpent - a.totalSpent)
        .slice(0, 10);

      // LINE OA orders daily trend
      const allDates = enumerateDates(dateRange.from, dateRange.to);
      const lineMap = new Map<string, number>();
      for (const o of lineOrders) {
        if (!o.created_at) continue;
        const d = o.created_at.slice(0, 10);
        lineMap.set(d, (lineMap.get(d) ?? 0) + Number(o.total_amount || 0));
      }
      const lineOrdersDaily = allDates.map((d) => ({ date: d, amount: lineMap.get(d) ?? 0 }));

      // Popular products from LINE OA orders
      const orderIds = lineOrders.map((o) => o.id);
      let popularProducts: { name: string; quantity: number; amount: number }[] = [];
      if (orderIds.length > 0) {
        const { data: itemsData } = await supabase.from('online_order_items')
          .select('product_name, quantity, subtotal')
          .in('online_order_id', orderIds.slice(0, 100))
          .limit(500);
        const prodMap = new Map<string, { quantity: number; amount: number }>();
        for (const item of (itemsData ?? []) as any[]) {
          const name = item.product_name ?? 'ไม่ระบุ';
          const e = prodMap.get(name) ?? { quantity: 0, amount: 0 };
          e.quantity += Number(item.quantity || 0);
          e.amount += Number(item.subtotal || 0);
          prodMap.set(name, e);
        }
        popularProducts = Array.from(prodMap.entries())
          .map(([name, v]) => ({ name, ...v }))
          .sort((a, b) => b.quantity - a.quantity)
          .slice(0, 10);
      }

      // Recent LINE OA orders
      const recentOrders = lineOrders.slice(0, 10).map((o) => ({
        id: o.id,
        order_number: o.order_number ?? '—',
        platform: 'line',
        total_amount: Number(o.total_amount || 0),
        status: o.status ?? '—',
        created_at: o.created_at ?? '',
      }));

      // Fetch order_number + status for recent orders
      if (orderIds.length > 0) {
        const { data: recentData } = await supabase.from('online_orders')
          .select('id, order_number, status, total_amount, created_at')
          .in('id', orderIds.slice(0, 10))
          .order('created_at', { ascending: false });
        const recent = (recentData ?? []) as any[];
        popularProducts = popularProducts;
        for (let i = 0; i < recentOrders.length; i++) {
          const r = recent.find((x) => x.id === recentOrders[i].id);
          if (r) {
            recentOrders[i].order_number = r.order_number ?? '—';
            recentOrders[i].status = r.status ?? '—';
          }
        }
      }

      setData({
        totalCustomers,
        newCustomers,
        lineOaSales,
        totalOrders,
        topCustomers,
        lineOrdersDaily,
        popularProducts,
        recentOrders,
        prevNewCustomers,
      });
      setLoading(false);
    })();
  }, [dateRange.from, dateRange.to, prevRange.from, prevRange.to, branchId, userBranchIds, branchFilter]);

  if (loading) return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /></div>;

  const newCustomersChange = pctChange(data.newCustomers, data.prevNewCustomers);

  return (
    <div className="space-y-6">
      <div className="dashboard-stat-panel">
      <div className="dashboard-stat-items grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="ลูกค้าทั้งหมด"
          value={data.totalCustomers.toLocaleString('th-TH')}
          hint="ลูกค้าในระบบทั้งหมด"
          icon={<UserCircle className="h-5 w-5" />}
          animate
          extra={<HelpIcon text="จำนวนลูกค้าออนไลน์ทั้งหมดในระบบ จาก online_customers" />}
        />
        <StatCard
          label="ลูกค้าใหม่"
          value={data.newCustomers.toLocaleString('th-TH')}
          hint={`เทียบช่วงก่อน ${data.prevNewCustomers} คน`}
          icon={<Users className="h-5 w-5" />}
          variant="dark"
          animate
          extra={newCustomersChange !== null ? <ChangeBadge pct={newCustomersChange} /> : undefined}
        />
        <StatCard
          label="มูลค่าขายออก LINE OA"
          value={fmtBaht(data.lineOaSales)}
          hint="ในช่วงเวลาที่เลือก"
          icon={<ShoppingBag className="h-5 w-5" />}
          animate
          extra={<HelpIcon text="ยอดขายรวมจากคำสั่งซื้อผ่าน LINE OA ในช่วงเวลาที่เลือก จากคำสั่งซื้อออนไลน์ (platform = line)" />}
        />
        <StatCard
          label="จำนวนคำสั่งซื้อ"
          value={data.totalOrders.toLocaleString('th-TH')}
          hint="คำสั่งซื้อ LINE OA"
          icon={<ShoppingBag className="h-5 w-5" />}
          animate
          extra={<HelpIcon text="จำนวนคำสั่งซื้อผ่าน LINE OA ในช่วงเวลาที่เลือก" />}
        />
      </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <Trophy className="h-5 w-5 text-warning-500" />
              ลูกค้า Top 10
              <HelpIcon text="เรียงตามยอดใช้จ่ายรวมตลอดชีพ จาก online_customers.total_spent" />
            </h3>
            {data.topCustomers.length === 0 ? (
              <ChartEmptyState icon={<Trophy className="h-6 w-6" />} message="จะแสดงเมื่อมีลูกค้าที่มียอดใช้จ่าย" />
            ) : (
              <div className="mt-4 space-y-2">
                {data.topCustomers.map((c, i) => (
                  <div key={c.id} className="flex items-center gap-3 rounded-card bg-surface-50/50 px-3 py-2 transition hover:bg-surface-50">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-100 font-mono text-xs text-primary-700">{i + 1}</span>
                    <span className="flex-1 truncate text-sm text-surface-700">{c.name}</span>
                    <span className="font-mono text-xs text-surface-500">{PLATFORM_LABELS[`online_${c.platform}`] ?? c.platform}</span>
                    <span className="font-mono text-xs text-surface-500">{c.orderCount} คำสั่ง</span>
                    <span className="font-mono text-sm text-primary-700">{fmtBaht(c.totalSpent)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <TrendingUp className="h-5 w-5 text-success-500" />
              แนวโน้มยอดขาย LINE OA
              <HelpIcon text="ยอดคำสั่งซื้อรายวันจากแพลตฟอร์ม LINE ในช่วงเวลาที่เลือก" />
            </h3>
            {data.lineOrdersDaily.every((d) => d.amount === 0) ? (
              <ChartEmptyState icon={<TrendingUp className="h-6 w-6" />} message="จะแสดงเมื่อมีคำสั่งซื้อจาก LINE ในช่วงเวลานี้" />
            ) : (
              <div className="mt-4">
                <LineChart data={data.lineOrdersDaily.map((d) => ({ label: d.date.slice(5), value: d.amount }))} color="#12A150"
                  valueFormatter={(v) => fmtBaht(v)} />
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Popular products from LINE OA */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
            <Package className="h-5 w-5 text-success-500" />
            สินค้าที่ลูกค้า LINE OA สั่งบ่อย
            <HelpIcon text="สินค้าที่ถูกสั่งซื้อผ่าน LINE OA เรียงตามจำนวนสั่ง จากรายการสินค้าออนไลน์" />
          </h3>
          {data.popularProducts.length === 0 ? (
            <ChartEmptyState icon={<Package className="h-6 w-6" />} message="จะแสดงเมื่อมีคำสั่งซื้อผ่าน LINE OA" />
          ) : (
            <div className="mt-4">
              <BarChart data={data.popularProducts.map((p, i) => ({
                label: p.name.length > 15 ? p.name.slice(0, 13) + '..' : p.name,
                values: [{ value: p.quantity, color: CHART_PALETTE[i % CHART_PALETTE.length] }],
              }))} height={220} valueFormatter={(v) => `${v} ชิ้น`} />
            </div>
          )}
        </CardBody>
      </Card>

      {/* Recent LINE OA orders */}
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
            คำสั่งซื้อล่าสุด (LINE OA)
            <HelpIcon text="10 รายการล่าสุดจากคำสั่งซื้อออนไลน์ ที่เป็น LINE OA" />
          </h3>
          {data.recentOrders.length === 0 ? (
            <EmptyState
              icon={<ShoppingBag className="h-8 w-8" />}
              title="ยังไม่มีคำสั่งซื้อ"
              description="ข้อมูลจากคำสั่งซื้อออนไลน์ จะแสดงที่นี่"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                    <th className="pb-2 pr-4">เลขคำสั่งซื้อ</th>
                    <th className="pb-2 pr-4">ช่องทาง</th>
                    <th className="pb-2 pr-4 text-right">ยอดรวม</th>
                    <th className="pb-2 pr-4">สถานะ</th>
                    <th className="pb-2">วันที่</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentOrders.map((o) => (
                    <tr key={o.id} className="border-b border-surface-50">
                      <td className="py-2 pr-4 font-mono text-xs text-surface-700">{o.order_number}</td>
                      <td className="py-2 pr-4 text-surface-700">
                        {PLATFORM_LABELS[`online_${o.platform}`] ?? o.platform}
                      </td>
                      <td className="py-2 pr-4 text-right font-mono text-primary-700">{fmtBaht(o.total_amount)}</td>
                      <td className="py-2 pr-4">
                        <Badge tone={statusTone(o.status)}>{o.status}</Badge>
                      </td>
                      <td className="py-2 font-mono text-xs text-surface-600">
                        {o.created_at ? formatBangkokDateTime(o.created_at) : '—'}
                      </td>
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
