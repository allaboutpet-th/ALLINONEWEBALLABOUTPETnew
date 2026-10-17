import { useState, useEffect, useCallback } from 'react';
import { AlertTriangle, Clock, Wallet, CheckCircle, PackageCheck, ArrowRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { StatCard, BarChart, EmptyState } from '@/components/ui';
import type { ProblemCase, WarehouseDamage, PackingResult } from '../types';
import { LEGEND_COLORS } from '../types';

const CHART_COLOR_HEX: Record<string, string> = {
  แดง: '#EF4444',
  ชมพู: '#EC4899',
  ม่วง: '#8B5CF6',
  ส้ม: '#F97316',
  เหลือง: '#F59E0B',
  เทา: '#94A3B8',
  ฟ้า: '#0EA5E9',
};

interface DashboardTabProps {
  onNavigate: (tab: 'dashboard' | 'daily_orders' | 'problem_cases' | 'warehouse_damage' | 'packing_results') => void;
}

type DateRange = '7d' | '30d' | 'month' | 'all';

const RANGE_LABELS: Record<DateRange, string> = {
  '7d': '7 วัน',
  '30d': '30 วัน',
  month: 'เดือนนี้',
  all: 'ทั้งหมด',
};

function getStartDate(range: DateRange): string | null {
  if (range === 'all') return null;
  const now = new Date();
  if (range === '7d') now.setDate(now.getDate() - 7);
  else if (range === '30d') now.setDate(now.getDate() - 30);
  else if (range === 'month') { now.setDate(1); now.setHours(0, 0, 0, 0); }
  return now.toISOString().split('T')[0];
}

export function DashboardTab({ onNavigate }: DashboardTabProps) {
  const [range, setRange] = useState<DateRange>('30d');
  const [problemCases, setProblemCases] = useState<ProblemCase[]>([]);
  const [warehouseDamages, setWarehouseDamages] = useState<WarehouseDamage[]>([]);
  const [packingResults, setPackingResults] = useState<PackingResult[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const startDate = getStartDate(range);
    const filters = startDate ? `?start=${startDate}` : '';

    const [pcRes, wdRes, prRes] = await Promise.all([
      supabase.from('oc_problem_cases').select('*').order('case_date', { ascending: false }),
      supabase.from('oc_warehouse_damages').select('*').order('damage_date', { ascending: false }),
      supabase.from('oc_packing_results').select('*').order('order_date', { ascending: false }),
    ]);

    let pc = (pcRes.data as ProblemCase[]) ?? [];
    let wd = (wdRes.data as WarehouseDamage[]) ?? [];
    let pr = (prRes.data as PackingResult[]) ?? [];

    if (startDate) {
      pc = pc.filter((r) => r.case_date >= startDate);
      wd = wd.filter((r) => r.damage_date >= startDate);
      pr = pr.filter((r) => r.order_date >= startDate);
    }

    setProblemCases(pc);
    setWarehouseDamages(wd);
    setPackingResults(pr);
    setLoading(false);
  }, [range]);

  useEffect(() => { void loadData(); }, [loadData]);

  const closedStatuses = ['ปิดเคสแล้ว', 'เคลมสำเร็จ'];
  const openCases = problemCases.filter((c) => !closedStatuses.includes(c.claim_status));
  const unpaidDamages = warehouseDamages.filter((d) => d.payment_status === 'ยังไม่ได้จ่าย');
  const now = new Date();
  const paidThisMonth = warehouseDamages.filter((d) => {
    if (d.payment_status !== 'จ่ายแล้ว') return false;
    const dt = new Date(d.damage_date);
    return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear();
  });
  const packingWaiting = packingResults.filter((p) => p.status === 'รอคำตอบ');

  const unpaidTotal = unpaidDamages.reduce((s, d) => s + Number(d.damage_amount), 0);
  const paidTotal = paidThisMonth.reduce((s, d) => s + Number(d.damage_amount), 0);

  // Chart: cases by color category
  const colorCounts: Record<string, number> = {};
  for (const c of problemCases) {
    const color = c.request_type_color || 'เทา';
    colorCounts[color] = (colorCounts[color] || 0) + 1;
  }
  const colorChartData = Object.keys(LEGEND_COLORS).map((key) => ({
    label: key,
    values: [{ value: colorCounts[key] || 0, color: CHART_COLOR_HEX[key] ?? '#94A3B8', name: key }],
  })).filter((d) => d.values[0].value > 0);

  // Chart: cases by store
  const storeCounts: Record<string, number> = {};
  for (const c of problemCases) {
    if (c.store_name) storeCounts[c.store_name] = (storeCounts[c.store_name] || 0) + 1;
  }
  const storeChartData = Object.entries(storeCounts)
    .map(([name, count]) => ({ label: name, values: [{ value: count, color: '#6B7280', name }] }))
    .sort((a, b) => b.values[0].value - a.values[0].value)
    .slice(0, 10);

  // Chart: warehouse damage by month (stacked: paid vs unpaid)
  const monthMap: Record<string, { paid: number; unpaid: number }> = {};
  for (const d of warehouseDamages) {
    const m = d.damage_date.slice(0, 7);
    if (!monthMap[m]) monthMap[m] = { paid: 0, unpaid: 0 };
    if (d.payment_status === 'จ่ายแล้ว') monthMap[m].paid += Number(d.damage_amount);
    else monthMap[m].unpaid += Number(d.damage_amount);
  }
  const monthKeys = Object.keys(monthMap).sort();
  const monthChartData = monthKeys.map((m) => ({
    label: m.slice(5),
    values: [
      { value: monthMap[m].paid, color: '#10B981', name: 'จ่ายแล้ว' },
      { value: monthMap[m].unpaid, color: '#EF4444', name: 'ค้างจ่าย' },
    ],
  }));

  // Latest 5 open cases
  const latestOpen = [...openCases].sort((a, b) => b.case_date.localeCompare(a.case_date)).slice(0, 5);

  // Top 5 unpaid damages
  const topUnpaid = [...unpaidDamages].sort((a, b) => Number(b.damage_amount) - Number(a.damage_amount)).slice(0, 5);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Date range filter */}
      <div className="flex items-center gap-2">
        {(Object.keys(RANGE_LABELS) as DateRange[]).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              range === r
                ? 'bg-primary-900 text-white'
                : 'bg-surface-100 text-surface-600 hover:bg-surface-200 dark:bg-surface-800 dark:text-surface-400'
            }`}
          >
            {RANGE_LABELS[r]}
          </button>
        ))}
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard
          label="เคสปัญหาทั้งหมด"
          value={problemCases.length}
          icon={<AlertTriangle className="h-5 w-5" />}
        />
        <StatCard
          label="เคสที่ยังไม่ปิด"
          value={openCases.length}
          icon={<Clock className="h-5 w-5" />}
          className={openCases.length > 0 ? 'ring-2 ring-amber-300' : ''}
        />
        <StatCard
          label="ค่าเสียหายรอจ่าย"
          value={`฿${unpaidTotal.toLocaleString('th-TH')}`}
          icon={<Wallet className="h-5 w-5" />}
          className={unpaidTotal > 0 ? 'ring-2 ring-red-300' : ''}
        />
        <StatCard
          label="จ่ายแล้ว (เดือนนี้)"
          value={`฿${paidTotal.toLocaleString('th-TH')}`}
          icon={<CheckCircle className="h-5 w-5" />}
        />
        <StatCard
          label="แพ็คกระป๋องรอคำตอบ"
          value={packingWaiting.length}
          icon={<PackageCheck className="h-5 w-5" />}
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {colorChartData.length > 0 && (
          <div className="rounded-xl border border-surface-100 bg-white p-4 dark:border-surface-800 dark:bg-surface-900">
            <h3 className="mb-3 text-sm font-semibold text-surface-700 dark:text-surface-300">เคสปัญหาแยกตามสี/ประเภท</h3>
            <BarChart data={colorChartData} height={200} valueFormatter={(v) => `${v}`} />
          </div>
        )}
        {storeChartData.length > 0 && (
          <div className="rounded-xl border border-surface-100 bg-white p-4 dark:border-surface-800 dark:bg-surface-900">
            <h3 className="mb-3 text-sm font-semibold text-surface-700 dark:text-surface-300">เคสปัญหาแยกตามร้านค้า</h3>
            <BarChart data={storeChartData} height={200} valueFormatter={(v) => `${v}`} />
          </div>
        )}
      </div>

      {/* Monthly damage chart */}
      {monthChartData.length > 0 && (
        <div className="rounded-xl border border-surface-100 bg-white p-4 dark:border-surface-800 dark:bg-surface-900">
          <h3 className="mb-3 text-sm font-semibold text-surface-700 dark:text-surface-300">ค่าเสียหายคลังรายเดือน</h3>
          <BarChart data={monthChartData} height={220} valueFormatter={(v) => `฿${v.toLocaleString('th-TH')}`} />
        </div>
      )}

      {/* Tables row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Latest open cases */}
        <div className="rounded-xl border border-surface-100 bg-white p-4 dark:border-surface-800 dark:bg-surface-900">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-surface-700 dark:text-surface-300">5 เคสล่าสุดที่ยังไม่ปิด</h3>
            <button
              onClick={() => onNavigate('problem_cases')}
              className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-800"
            >
              ดูทั้งหมด <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {latestOpen.length === 0 ? (
            <EmptyState icon={<CheckCircle className="h-8 w-8 text-surface-300" />} title="ไม่มีเคสที่ยังไม่ปิด" />
          ) : (
            <div className="space-y-2">
              {latestOpen.map((c) => (
                <div key={c.id} className="flex items-center gap-3 rounded-lg border border-surface-100 px-3 py-2 dark:border-surface-800">
                  <span className="font-mono text-xs text-surface-400">{c.case_date.slice(5)}</span>
                  <span className="text-sm text-surface-600 dark:text-surface-400">{c.store_name}</span>
                  <span className="ml-auto max-w-[180px] truncate text-xs text-surface-500">{c.case_detail}</span>
                  <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                    {c.claim_status || 'รอดำเนินการ'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top unpaid damages */}
        <div className="rounded-xl border border-surface-100 bg-white p-4 dark:border-surface-800 dark:bg-surface-900">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-surface-700 dark:text-surface-300">5 รายการค่าเสียหายที่ยังไม่จ่ายมากสุด</h3>
            <button
              onClick={() => onNavigate('warehouse_damage')}
              className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-800"
            >
              ดูทั้งหมด <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {topUnpaid.length === 0 ? (
            <EmptyState icon={<CheckCircle className="h-8 w-8 text-surface-300" />} title="ไม่มีค่าเสียหายค้างจ่าย" />
          ) : (
            <div className="space-y-2">
              {topUnpaid.map((d) => (
                <div key={d.id} className="flex items-center gap-3 rounded-lg border border-surface-100 px-3 py-2 dark:border-surface-800">
                  <span className="font-mono text-xs text-surface-400">{d.damage_date.slice(5)}</span>
                  <span className="text-sm text-surface-600 dark:text-surface-400">{d.case_code}</span>
                  <span className="ml-auto font-mono text-sm font-semibold text-red-600">
                    ฿{Number(d.damage_amount).toLocaleString('th-TH')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {problemCases.length === 0 && warehouseDamages.length === 0 && packingResults.length === 0 && (
        <EmptyState
          icon={<AlertTriangle className="h-10 w-10 text-surface-300" />}
          title="ยังไม่มีข้อมูลในระบบ"
          description="เริ่มบันทึกเคสปัญหา ค่าเสียหาย หรือผลแพ็คกระป๋องในแท็บย่อย"
        />
      )}
    </div>
  );
}
