import { useState, useEffect, useCallback, useMemo } from 'react';
import { TrendingUp, Receipt, Undo2, Target } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, StatCard, EmptyState } from '@/components/ui';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, Legend } from 'recharts';
import type { SalesRecord } from '@/lib/types';
import { bangkokToday } from '@/lib/timezone';

const CHANNEL_COLORS = ['#1E40AF', '#0EA5E9', '#F97316'];

const MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export function SalesOverview() {
  const { activeBranch } = useAuth();
  const [records, setRecords] = useState<SalesRecord[]>([]);
  const [returns, setReturns] = useState<{ amount: number; created_at: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');

  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;

  const load = useCallback(async () => {
    setLoading(true);
    const endDate = bangkokToday();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    const startStr = startDate.toISOString().split('T')[0];

    let q = supabase
      .from('sales_records')
      .select('*, branch:branches(name)')
      .gte('date', startStr)
      .lte('date', endDate)
      .order('date', { ascending: true });

    if (activeBranch) q = q.eq('branch_id', activeBranch.id);

    let rq = supabase
      .from('returns')
      .select('amount, created_at')
      .eq('status', 'processed')
      .gte('created_at', `${startStr}T00:00:00`)
      .lte('created_at', `${endDate}T23:59:59`);

    if (activeBranch) rq = rq.eq('branch_id', activeBranch.id);

    const [salesRes, returnsRes] = await Promise.all([q, rq]);
    if (salesRes.data) setRecords(salesRes.data as SalesRecord[]);
    if (returnsRes.data) setReturns(returnsRes.data as { amount: number; created_at: string }[]);
    setLoading(false);
  }, [activeBranch, days]);

  useEffect(() => { load(); }, [load]);

  const totalSales = useMemo(() => records.reduce((s, r) => s + Number(r.total_amount), 0), [records]);
  const totalBills = useMemo(() => records.reduce((s, r) => s + r.bill_count, 0), [records]);
  const avgPerBill = totalBills > 0 ? totalSales / totalBills : 0;
  const totalReturns = returns.reduce((s, r) => s + Number(r.amount), 0);
  const netSales = totalSales - totalReturns;

  const channelData = useMemo(() => {
    const storefront = records.reduce((s, r) => s + Number(r.amount_storefront), 0);
    const lineBranch = records.reduce((s, r) => s + Number(r.amount_line_branch), 0);
    const lineOa = records.reduce((s, r) => s + Number(r.amount_line_oa), 0);
    return [
      { name: 'หน้าร้าน', value: storefront },
      { name: 'LINE สาขา', value: lineBranch },
      { name: 'LINE OA', value: lineOa },
    ].filter((d) => d.value > 0);
  }, [records]);

  const trendData = useMemo(() => {
    const grouped = new Map<string, { date: string; storefront: number; lineBranch: number; lineOa: number; total: number }>();
    for (const r of records) {
      const key = r.date;
      const existing = grouped.get(key) ?? { date: key, storefront: 0, lineBranch: 0, lineOa: 0, total: 0 };
      existing.storefront += Number(r.amount_storefront);
      existing.lineBranch += Number(r.amount_line_branch);
      existing.lineOa += Number(r.amount_line_oa);
      existing.total += Number(r.total_amount);
      grouped.set(key, existing);
    }
    return Array.from(grouped.values()).sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({
      ...d,
      label: new Date(d.date).getDate().toString(),
    }));
  }, [records]);

  const branchComparison = useMemo(() => {
    const grouped = new Map<string, { name: string; total: number }>();
    for (const r of records) {
      const key = r.branch_id ?? 'unknown';
      const branch = (r as SalesRecord & { branch?: { name?: string } | { name?: string }[] }).branch;
      const branchName = Array.isArray(branch) ? branch[0]?.name : branch?.name;
      const existing = grouped.get(key) ?? { name: branchName ?? 'ไม่ระบุสาขา', total: 0 };
      existing.total += Number(r.total_amount);
      grouped.set(key, existing);
    }
    return Array.from(grouped.values()).sort((a, b) => b.total - a.total).slice(0, 10);
  }, [records]);

  if (loading) {
    return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>;
  }

  if (records.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<TrendingUp className="h-8 w-8" />}
          title="ยังไม่มีข้อมูลยอดขาย"
          description="บันทึกยอดขายเพื่อดูภาพรวมที่นี่"
        />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Range selector */}
      <div className="flex rounded-pill bg-surface-soft p-1 w-fit">
        {(['7d', '30d', '90d'] as const).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={`rounded-pill px-4 py-1.5 text-xs font-medium transition ${range === r ? 'bg-primary-900 text-primary-50 shadow-primary-btn' : 'text-surface-600 hover:text-primary-700'}`}
          >
            {r === '7d' ? '7 วัน' : r === '30d' ? '30 วัน' : '90 วัน'}
          </button>
        ))}
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="ยอดขายรวม" value={`฿${totalSales.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<TrendingUp className="h-5 w-5" />} animate />
        <StatCard label="จำนวนบิล" value={String(totalBills)} hint="บิล" icon={<Receipt className="h-5 w-5" />} animate />
        <StatCard label="เฉลี่ยต่อบิล" value={`฿${avgPerBill.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Target className="h-5 w-5" />} animate />
        <StatCard label="ยอดสุทธิ (หักคืน)" value={`฿${netSales.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} hint={`คืน ฿${totalReturns.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} variant="dark" icon={<Undo2 className="h-5 w-5" />} animate />
      </div>

      {/* Trend chart */}
      <Card animate>
        <CardBody>
          <p className="label-mono mb-4">แนวโน้มยอดขายรายวัน</p>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}K`} />
              <Tooltip
                contentStyle={{ borderRadius: 12, border: '1px solid #E5E7EB', fontSize: 12 }}
                formatter={(v: number) => `฿${v.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="storefront" name="หน้าร้าน" stroke={CHANNEL_COLORS[0]} strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="lineBranch" name="LINE สาขา" stroke={CHANNEL_COLORS[1]} strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="lineOa" name="LINE OA" stroke={CHANNEL_COLORS[2]} strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Channel breakdown */}
        {channelData.length > 0 && (
          <Card animate>
            <CardBody>
              <p className="label-mono mb-4">สัดส่วนช่องทางขาย</p>
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie data={channelData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} innerRadius={40}>
                    {channelData.map((_, i) => <Cell key={i} fill={CHANNEL_COLORS[i % CHANNEL_COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => `฿${v.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} contentStyle={{ borderRadius: 12, border: '1px solid #E5E7EB', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </CardBody>
          </Card>
        )}

        {/* Branch comparison */}
        {branchComparison.length > 0 && (
          <Card animate>
            <CardBody>
              <p className="label-mono mb-4">{activeBranch ? 'ยอดขายตามสาขาที่เลือก' : 'เปรียบเทียบยอดขายตามสาขา'}</p>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={branchComparison} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}K`} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} width={80} />
                  <Tooltip formatter={(v: number) => `฿${v.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} contentStyle={{ borderRadius: 12, border: '1px solid #E5E7EB', fontSize: 12 }} />
                  <Bar dataKey="total" fill="#1E40AF" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
