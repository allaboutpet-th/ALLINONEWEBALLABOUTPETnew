import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Boxes, Package, TrendingUp } from 'lucide-react';
import { Card, CardBody, DonutChart, MultiLineChart, BarChart } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday, toBangkokDate } from '@/lib/timezone';

interface StockOverviewData {
  products: number;
  units: number;
  lowStock: number;
  expiring: number;
  trend: { label: string; value: number }[];
  sellerTrend: { label: string; color: string; points: { label: string; value: number }[] }[];
  movementBars: { label: string; values: { value: number; color: string; name: string }[] }[];
  status: { label: string; value: number; color: string }[];
  alerts: { name: string; quantity: number; threshold: number; type: 'low' | 'expiry' }[];
  sellerStats: { id: string; name: string; image: string | null; tag: 'hot' | 'medium' | 'cold'; scans: number; units: number }[];
}

const EMPTY: StockOverviewData = { products: 0, units: 0, lowStock: 0, expiring: 0, trend: [], sellerTrend: [], movementBars: [], status: [], alerts: [], sellerStats: [] };

const RECEIVE_LABELS: Record<string, string> = { supplier: 'ซื้อเข้าจากซัพ', supplier_credit: 'ซื้อเข้าจากเครดิต', adjust: 'ปรับสต็อก', transfer_from_storefront: 'โอนจากหน้าร้าน', transfer_from_branch: 'โอนจากสาขา', customer_return: 'ลูกค้าคืนสินค้า', freebie_receive: 'รับของแถม' };
const WITHDRAW_LABELS: Record<string, string> = { storefront: 'ขายหน้าร้าน', online_line: 'ขาย LINE OA', online_tiktok: 'ขาย TikTok', online_shopee: 'ขาย Shopee', online_lazada: 'ขาย Lazada', express_spx: 'ส่งด่วน SPX', express_food: 'ส่งด่วน FOOD', adjust: 'ปรับสต็อก', claim: 'ส่งเคลม', freebie: 'ของแถม' };
const TREND_COLORS = ['#E0554F', '#F59E0B', '#3FA66B', '#3B82F6', '#06B6D4', '#8B5CF6'];

function getPastDates(days: number) {
  const today = bangkokToday();
  const result: string[] = [];
  const date = new Date(`${today}T00:00:00`);
  for (let index = days - 1; index >= 0; index -= 1) {
    const current = new Date(date);
    current.setDate(date.getDate() - index);
    result.push(toBangkokDate(current));
  }
  return result;
}

export function StockOverview() {
  const { activeBranch } = useAuth();
  const [data, setData] = useState<StockOverviewData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [chartMode, setChartMode] = useState<'withdraw' | 'receive'>('withdraw');
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [sellerFilter, setSellerFilter] = useState<'all' | 'hot' | 'medium' | 'cold'>('all');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    const fetchAll = async <T,>(table: string, columns: string, filters: (query: any) => any): Promise<T[]> => {
      const rows: T[] = [];
      for (let offset = 0; ; offset += 1000) {
        let query = supabase.from(table).select(columns).range(offset, offset + 999);
        query = filters(query);
        const { data, error } = await query;
        if (error || !data || data.length === 0) break;
        rows.push(...(data as T[]));
        if (data.length < 1000) break;
      }
      return rows;
    };
    const [productRows, lotRows, movementRows] = await Promise.all([
      fetchAll<{ id: string; name: string; image_url: string | null; min_stock_alert: number; status: string }>('products', 'id, name, image_url, min_stock_alert, status', (query) => query.eq('status', 'active')),
      fetchAll<{ product_id: string | null; quantity: number; expiry_date: string | null }>('lots', 'product_id, quantity, expiry_date, is_active', (query) => activeBranch ? query.eq('is_active', true).eq('branch_id', activeBranch.id) : query.eq('is_active', true)),
      fetchAll<{ product_id: string; created_at: string; movement_type: string; quantity: number; reason: string | null; withdraw_type: string | null }>('stock_movements', 'product_id, created_at, movement_type, quantity, reason, withdraw_type', (query) => { const filtered = query.gte('created_at', `${getPastDates(30)[0]}T00:00:00+07:00`); return activeBranch ? filtered.eq('branch_id', activeBranch.id) : filtered; }),
    ]);
    const quantityByProduct = new Map<string, number>();
    for (const lot of lotRows) if (lot.product_id) quantityByProduct.set(lot.product_id, (quantityByProduct.get(lot.product_id) ?? 0) + Number(lot.quantity || 0));
    const today = bangkokToday();
    const expiryLimit = new Date(`${today}T00:00:00`);
    expiryLimit.setDate(expiryLimit.getDate() + 30);
    const expiringProductIds = new Set(lotRows.filter((lot) => lot.expiry_date && new Date(lot.expiry_date) >= new Date(`${today}T00:00:00`) && new Date(lot.expiry_date) <= expiryLimit).map((lot) => lot.product_id).filter(Boolean) as string[]);
    const lowRows = productRows.filter((product) => product.min_stock_alert > 0 && (quantityByProduct.get(product.id) ?? 0) < product.min_stock_alert);
    const status = [
      { label: 'ปกติ', value: Math.max(0, productRows.length - lowRows.length - expiringProductIds.size), color: '#3FA66B' },
      { label: 'สต็อกต่ำ', value: lowRows.length, color: '#F59E0B' },
      { label: 'ใกล้หมดอายุ', value: expiringProductIds.size, color: '#E0554F' },
    ].filter((item) => item.value > 0);
    const dates = getPastDates(rangeDays);
    const trendMap = new Map(dates.map((date) => [date, 0]));
    const withdrawCountByProduct = new Map<string, number>();
    const sellerScans = new Map<string, { scans: number; units: number }>();
    for (const movement of movementRows) {
      if (movement.movement_type === 'withdraw') {
        withdrawCountByProduct.set(movement.product_id, (withdrawCountByProduct.get(movement.product_id) ?? 0) + Math.abs(Number(movement.quantity || 0)));
        const current = sellerScans.get(movement.product_id) ?? { scans: 0, units: 0 };
        sellerScans.set(movement.product_id, { scans: current.scans + 1, units: current.units + Math.abs(Number(movement.quantity || 0)) });
      }
    }
    const sellerByProduct = new Map<string, 'hot' | 'medium' | 'cold'>();
    for (const product of productRows) {
      const withdrawCount = withdrawCountByProduct.get(product.id) ?? 0;
      sellerByProduct.set(product.id, withdrawCount >= 15 ? 'hot' : withdrawCount > 0 ? 'medium' : 'cold');
    }
    const typeMaps = new Map<string, Map<string, number>>();
    const barMap = new Map(dates.slice(-7).map((date) => [date, { receive: 0, withdraw: 0 }]));
    for (const movement of movementRows) {
      const date = movement.created_at.slice(0, 10);
      const quantity = Math.abs(Number(movement.quantity || 0));
      if (trendMap.has(date)) trendMap.set(date, (trendMap.get(date) ?? 0) + quantity);
      const movementType = chartMode === 'receive' ? (movement.movement_type === 'receive' ? movement.reason : null) : (movement.movement_type === 'withdraw' ? movement.withdraw_type : null);
      if (movementType) {
        if (!typeMaps.has(movementType)) typeMaps.set(movementType, new Map());
        const typeMap = typeMaps.get(movementType)!;
        typeMap.set(date, (typeMap.get(date) ?? 0) + quantity);
      }
      const bar = barMap.get(date);
      if (bar && movement.movement_type === 'receive') bar.receive += quantity;
      if (bar && movement.movement_type === 'withdraw') bar.withdraw += quantity;
    }
    const alerts = [...lowRows.map((product) => ({ name: product.name, quantity: quantityByProduct.get(product.id) ?? 0, threshold: product.min_stock_alert, type: 'low' as const })), ...productRows.filter((product) => expiringProductIds.has(product.id)).map((product) => ({ name: product.name, quantity: quantityByProduct.get(product.id) ?? 0, threshold: 0, type: 'expiry' as const }))].slice(0, 6);
    setData({
      products: productRows.length,
      units: lotRows.reduce((sum, lot) => sum + Number(lot.quantity || 0), 0),
      lowStock: lowRows.length,
      expiring: expiringProductIds.size,
      trend: dates.map((date) => ({ label: date.slice(5), value: trendMap.get(date) ?? 0 })),
      sellerTrend: [...typeMaps.entries()].sort(([, first], [, second]) => [...second.values()].reduce((sum, value) => sum + value, 0) - [...first.values()].reduce((sum, value) => sum + value, 0)).slice(0, 6).map(([type, typeMap], index) => ({ label: (chartMode === 'receive' ? RECEIVE_LABELS[type] : WITHDRAW_LABELS[type]) ?? type, color: TREND_COLORS[index % TREND_COLORS.length], points: dates.map((date) => ({ label: date.slice(5), value: typeMap.get(date) ?? 0 })) })),
      movementBars: [...barMap.entries()].map(([date, values]) => ({ label: date.slice(5), values: [{ value: values.receive, color: '#3FA66B', name: 'รับเข้า' }, { value: values.withdraw, color: '#E0554F', name: 'เบิกออก' }] })),
      status,
      alerts,
      sellerStats: productRows.map((product) => ({ id: product.id, name: product.name, image: product.image_url, tag: sellerByProduct.get(product.id) ?? 'cold', scans: sellerScans.get(product.id)?.scans ?? 0, units: sellerScans.get(product.id)?.units ?? 0 })).sort((first, second) => second.scans - first.scans).slice(0, 30),
    });
    setLoading(false);
  }, [activeBranch, chartMode, rangeDays]);

  useEffect(() => { loadOverview(); }, [loadOverview]);

  const statusTotal = useMemo(() => data.status.reduce((sum, item) => sum + item.value, 0), [data.status]);
  const visibleSellerStats = useMemo(() => sellerFilter === 'all' ? data.sellerStats : data.sellerStats.filter((product) => product.tag === sellerFilter), [data.sellerStats, sellerFilter]);
  if (loading) return <div className="flex justify-center py-20"><div className="h-7 w-7 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /></div>;

  return (
    <div className="stock-overview space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-12">
        <Kpi className="xl:col-span-4" label="สินค้าทั้งหมด" value={data.products.toLocaleString('th-TH')} hint="รายการสินค้าที่เปิดใช้งาน" icon={<Package />} />
        <Kpi className="xl:col-span-3" label="สต็อกรวม" value={data.units.toLocaleString('th-TH')} hint="หน่วยคงเหลือทุกล็อต" icon={<Boxes />} />
        <Kpi className="xl:col-span-3" label="สต็อกต่ำ" value={String(data.lowStock)} hint="รายการที่ต่ำกว่าจุดเตือน" icon={<AlertTriangle />} tone="warning" />
        <Kpi className="xl:col-span-2" label="ใกล้หมดอายุ" value={String(data.expiring)} hint="ภายใน 30 วัน" icon={<TrendingUp />} tone="danger" />
      </div>
      <Card className="seller-status-card"><CardBody><div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><ChartHeading eyebrow="Seller pulse / last 30 days" title="แท็กสถานะการขายสินค้า" description="นับจากจำนวนรอบที่สินค้าเกิดรายการเบิกออกใน 30 วันล่าสุด: 15 รอบขึ้นไป = ขายดี, 1–14 รอบ = ปานกลาง, 0 รอบ = ขายไม่ออก" /><div className="flex flex-wrap gap-1 rounded-lg border border-surface-200 bg-surface-50 p-1">{([{ key: 'all', label: 'ทั้งหมด' }, { key: 'hot', label: 'ขายดี' }, { key: 'medium', label: 'ปานกลาง' }, { key: 'cold', label: 'ขายไม่ออก' }] as const).map((filter) => <button key={filter.key} onClick={() => setSellerFilter(filter.key)} className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition ${sellerFilter === filter.key ? 'bg-white text-primary-900 shadow-sm' : 'text-surface-500 hover:text-primary-900'}`}>{filter.label}</button>)}</div></div><div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">{visibleSellerStats.map((product) => <div key={product.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-surface-100 bg-surface-50/40 p-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-surface-200 bg-white text-primary-500">{product.image ? <img src={product.image} alt="" className="h-full w-full object-contain" referrerPolicy="no-referrer" /> : <Package className="h-4 w-4" />}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-primary-900">{product.name}</p><div className="mt-1 flex items-center gap-1.5"><span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${product.tag === 'hot' ? 'bg-error-50 text-error-700' : product.tag === 'medium' ? 'bg-warning-50 text-warning-700' : 'bg-surface-200 text-surface-600'}`}>{product.tag === 'hot' ? 'ขายดี' : product.tag === 'medium' ? 'ปานกลาง' : 'ขายไม่ออก'}</span><span className="font-mono text-[9px] text-surface-400">{product.scans} รอบ / เดือน</span></div><p className="mt-1 text-[10px] text-surface-500">เบิกออก {product.units.toLocaleString('th-TH')} หน่วย</p></div></div>)}{visibleSellerStats.length === 0 && <div className="col-span-full rounded-xl bg-surface-soft px-4 py-8 text-center text-sm text-surface-400">ไม่พบสินค้าในกลุ่มนี้</div>}</div></CardBody></Card>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-8"><CardBody><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><ChartHeading eyebrow={`${chartMode === 'withdraw' ? 'Withdraw types' : 'Receive types'} / ${rangeDays} days`} title={`แนวโน้มจำนวนหน่วย${chartMode === 'withdraw' ? 'เบิกออก' : 'รับเข้า'}ตามประเภท`} description={`แต่ละเส้นคือจำนวนหน่วย${chartMode === 'withdraw' ? 'ที่เบิกออก' : 'ที่รับเข้า'}ในแต่ละประเภท กดชื่อเส้นด้านล่างเพื่อเปิด/ปิด`} /><div className="flex shrink-0 rounded-lg border border-surface-200 bg-surface-50 p-1"><button onClick={() => setChartMode('withdraw')} className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${chartMode === 'withdraw' ? 'bg-white text-error-700 shadow-sm' : 'text-surface-500'}`}>เบิกออก</button><button onClick={() => setChartMode('receive')} className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${chartMode === 'receive' ? 'bg-white text-success-700 shadow-sm' : 'text-surface-500'}`}>รับเข้า</button></div></div><div className="mb-2 flex items-center gap-1.5"><span className="text-[10px] text-surface-400">ช่วงเวลา</span>{([7, 14, 30] as const).map((days) => <button key={days} onClick={() => setRangeDays(days)} className={`rounded-md px-2 py-1 text-[10px] font-semibold ${rangeDays === days ? 'bg-primary-900 text-white' : 'text-surface-500 hover:bg-surface-50'}`}>{days} วัน</button>)}</div>{data.sellerTrend.length === 0 ? <div className="flex h-[250px] items-center justify-center text-sm text-surface-400">ยังไม่มีข้อมูลในช่วงเวลานี้</div> : <MultiLineChart series={data.sellerTrend} height={250} valueFormatter={(value) => `${value.toLocaleString('th-TH')} หน่วย`} />}</CardBody></Card>
        <Card className="xl:col-span-4"><CardBody><ChartHeading eyebrow="Health / live" title="สถานะสินค้า" description="แบ่งตามระดับความพร้อมของสินค้า" /><DonutChart data={data.status} size={170} centerLabel="รายการ" centerValue={statusTotal.toLocaleString('th-TH')} /></CardBody></Card>
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7"><CardBody><ChartHeading eyebrow="Inbound vs outbound / 7 days" title="รับเข้า เทียบ เบิกออก" description="เปรียบเทียบจำนวนหน่วยของรายการล่าสุด" /><BarChart data={data.movementBars} height={230} valueFormatter={(value) => `${value.toLocaleString('th-TH')} หน่วย`} /></CardBody></Card>
        <Card className="xl:col-span-5"><CardBody><ChartHeading eyebrow="Attention needed" title="รายการที่ควรตรวจสอบ" description="สินค้าต่ำกว่าจุดเตือนหรือใกล้หมดอายุ" /><div className="mt-5 space-y-2">{data.alerts.length === 0 ? <div className="rounded-xl bg-success-50 px-4 py-8 text-center text-sm text-success-700">สต็อกอยู่ในเกณฑ์ดี ไม่มีรายการต้องตรวจสอบ</div> : data.alerts.map((alert) => <div key={`${alert.type}-${alert.name}`} className="flex items-center gap-3 rounded-xl border border-surface-100 px-3 py-2.5"><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${alert.type === 'low' ? 'bg-warning-50 text-warning-600' : 'bg-error-50 text-error-600'}`}><AlertTriangle className="h-4 w-4" /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-primary-900">{alert.name}</p><p className="text-[11px] text-surface-500">{alert.type === 'low' ? `เหลือ ${alert.quantity} / จุดเตือน ${alert.threshold} หน่วย` : `เหลือ ${alert.quantity} หน่วย · ใกล้หมดอายุ`}</p></div><span className="text-xs font-semibold text-surface-400">ตรวจ</span></div>)}</div></CardBody></Card>
      </div>
    </div>
  );
}

function ChartHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="mb-4"><p className="label-mono text-primary-600">{eyebrow}</p><h3 className="mt-1 font-display text-lg font-semibold text-primary-900">{title}</h3><p className="mt-1 text-xs text-surface-500">{description}</p></div>;
}

function Kpi({ label, value, hint, icon, tone = 'default', className = '' }: { label: string; value: string; hint: string; icon: React.ReactNode; tone?: 'default' | 'warning' | 'danger'; className?: string }) {
  return <Card className={`p-4 ${className}`}><div className="flex items-start justify-between"><div><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-surface-500">{label}</p><p className="mt-3 font-display text-3xl font-bold text-primary-900">{value}</p><p className="mt-1 text-xs text-surface-400">{hint}</p></div><span className={`rounded-xl p-2.5 ${tone === 'warning' ? 'bg-warning-50 text-warning-600' : tone === 'danger' ? 'bg-error-50 text-error-600' : 'bg-primary-50 text-primary-600'}`}>{icon}</span></div></Card>;
}
