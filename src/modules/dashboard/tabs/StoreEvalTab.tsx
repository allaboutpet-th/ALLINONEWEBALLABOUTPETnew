import { useEffect, useState, useCallback } from 'react';
import { ClipboardCheck, CheckCircle2, XCircle, BarChart3, PieChart as PieIcon, Trophy } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, StatCard, Badge, EmptyState, DonutChart, BarChart, HelpIcon } from '@/components/ui';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../dashboardTypes';
import { CHART_PALETTE } from '@/components/ui/Charts';
import { ChartEmptyState } from '../dashboardHelpers';

interface StoreEvalTabData {
  totalEvals: number;
  passedCount: number;
  failedCount: number;
  avgPassRate: number;
  byPlatform: { platform: string; count: number; passRate: number }[];
  recentEvals: { id: string; storeName: string; platform: string; date: string; passRate: number; isPassed: boolean }[];
}

const EMPTY: StoreEvalTabData = { totalEvals: 0, passedCount: 0, failedCount: 0, avgPassRate: 0, byPlatform: [], recentEvals: [] };

export function StoreEvalTab({ dateRange, branchId, userBranchIds }: {
  dateRange: { from: string; to: string };
  branchId: string | null;
  userBranchIds: string[] | null;
}) {
  const [data, setData] = useState<StoreEvalTabData>(EMPTY);
  const [loading, setLoading] = useState(true);

  const branchFilter = useCallback((q: any) => {
    if (branchId) return q.eq('branch_id', branchId);
    if (userBranchIds && userBranchIds.length > 0) return q.in('branch_id', userBranchIds);
    return q;
  }, [branchId, userBranchIds]);

  useEffect(() => {
    (async () => {
      setLoading(true);

      let evalQ = supabase.from('store_evaluations')
        .select('id, store_id, brand, platform, evaluation_date, pass_rate, is_passed, store:evaluated_stores(name)')
        .gte('evaluation_date', dateRange.from).lte('evaluation_date', dateRange.to)
        .order('evaluation_date', { ascending: false }).limit(200);
      evalQ = branchFilter(evalQ);
      const { data: evalData } = await evalQ;
      const evals = (evalData ?? []) as any[];

      const totalEvals = evals.length;
      const passedCount = evals.filter((e) => e.is_passed).length;
      const failedCount = totalEvals - passedCount;
      const avgPassRate = totalEvals > 0 ? evals.reduce((s, e) => s + Number(e.pass_rate || 0), 0) / totalEvals : 0;

      // By platform
      const platformMap = new Map<string, { count: number; passed: number; totalRate: number }>();
      for (const e of evals) {
        const p = e.platform ?? 'unknown';
        const entry = platformMap.get(p) ?? { count: 0, passed: 0, totalRate: 0 };
        entry.count += 1;
        entry.passed += e.is_passed ? 1 : 0;
        entry.totalRate += Number(e.pass_rate || 0);
        platformMap.set(p, entry);
      }
      const byPlatform = Array.from(platformMap.entries()).map(([platform, val]) => ({
        platform,
        count: val.count,
        passRate: val.count > 0 ? val.totalRate / val.count : 0,
      }));

      const recentEvals = evals.slice(0, 15).map((e) => ({
        id: e.id,
        storeName: e.store?.name ?? e.brand ?? 'ไม่ระบุ',
        platform: e.platform ?? '—',
        date: e.evaluation_date,
        passRate: Number(e.pass_rate || 0),
        isPassed: e.is_passed,
      }));

      setData({ totalEvals, passedCount, failedCount, avgPassRate, byPlatform, recentEvals });
      setLoading(false);
    })();
  }, [dateRange.from, dateRange.to, branchId, userBranchIds, branchFilter]);

  if (loading) return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /></div>;

  const passFailData = [
    { label: 'ผ่าน', value: data.passedCount, color: CHART_PALETTE[0] },
    { label: 'ไม่ผ่าน', value: data.failedCount, color: CHART_PALETTE[1] },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <div className="dashboard-stat-panel">
      <div className="dashboard-stat-items grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="การประเมินทั้งหมด" value={String(data.totalEvals)} hint="ในช่วงเวลาที่เลือก" icon={<ClipboardCheck className="h-5 w-5" />} animate />
        <StatCard label="ผ่าน" value={String(data.passedCount)} hint="ผ่านเกณฑ์" icon={<CheckCircle2 className="h-5 w-5" />} variant="dark" animate />
        <StatCard label="ไม่ผ่าน" value={String(data.failedCount)} hint="ไม่ผ่านเกณฑ์" icon={<XCircle className="h-5 w-5" />} animate />
        <StatCard label="Pass Rate เฉลี่ย" value={`${data.avgPassRate.toFixed(1)}%`} hint="ค่าเฉลี่ยทุกแพลตฟอร์ม" icon={<BarChart3 className="h-5 w-5" />} animate />
      </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              ผ่าน vs ไม่ผ่าน
              <HelpIcon text="สัดส่วนการประเมินที่ผ่านและไม่ผ่าน จาก store_evaluations.is_passed" />
            </h3>
            {passFailData.length === 0 ? (
              <ChartEmptyState icon={<PieIcon className="h-6 w-6" />} message="จะแสดงเมื่อมีการประเมินในช่วงเวลาที่เลือก" />
            ) : (
              <div className="mt-4">
                <DonutChart data={passFailData} centerLabel="การประเมินทั้งหมด" centerValue={String(data.totalEvals)} valueFormatter={(v) => `${v.toLocaleString('th-TH', { maximumFractionDigits: 0 })} ครั้ง`} />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              จำนวนการประเมินแยกแพลตฟอร์ม
              <HelpIcon text="จำนวนการประเมินแยกตามแพลตฟอร์ม จาก store_evaluations.platform" />
            </h3>
            {data.byPlatform.length === 0 ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมีการประเมินในช่วงเวลาที่เลือก" />
            ) : (
              <div className="mt-4">
                <BarChart data={data.byPlatform.map((p, i) => ({
                  label: PLATFORM_LABELS[p.platform] ?? p.platform,
                  values: [{ value: p.count, color: PLATFORM_COLORS[p.platform] ?? CHART_PALETTE[i % CHART_PALETTE.length] }],
                }))} height={200} valueFormatter={(v) => `${v} ครั้ง`} />
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
            <Trophy className="h-5 w-5 text-warning-500" />
            Pass Rate แยกแพลตฟอร์ม
            <HelpIcon text="Pass Rate เฉลี่ยแยกตามแพลตฟอร์ม จาก store_evaluations.pass_rate" />
          </h3>
          {data.byPlatform.length === 0 ? (
            <ChartEmptyState icon={<Trophy className="h-6 w-6" />} message="จะแสดงเมื่อมีการประเมินในช่วงเวลาที่เลือก" />
          ) : (
            <div className="space-y-3">
              {data.byPlatform.map((p, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-sm text-surface-600">{PLATFORM_LABELS[p.platform] ?? p.platform}</span>
                  <div className="flex-1">
                    <div className="h-2 overflow-hidden rounded-full bg-surface-100">
                      <div className="h-full rounded-full" style={{ width: `${p.passRate}%`, background: PLATFORM_COLORS[p.platform] ?? CHART_PALETTE[i % CHART_PALETTE.length] }} />
                    </div>
                  </div>
                  <span className="w-12 text-right font-mono text-xs text-surface-600">{p.passRate.toFixed(1)}%</span>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
            ผลการประเมินล่าสุด
            <HelpIcon text="15 รายการล่าสุดจาก store_evaluations" />
          </h3>
          {data.recentEvals.length === 0 ? (
            <EmptyState icon={<ClipboardCheck className="h-8 w-8" />} title="ยังไม่มีการประเมิน" description="ข้อมูลจาก store_evaluations จะแสดงที่นี่" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                    <th className="pb-2 pr-4">ร้านค้า</th>
                    <th className="pb-2 pr-4">แพลตฟอร์ม</th>
                    <th className="pb-2 pr-4">วันที่</th>
                    <th className="pb-2 pr-4 text-right">อัตราผ่าน</th>
                    <th className="pb-2">ผล</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentEvals.map((e) => (
                    <tr key={e.id} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                      <td className="py-2 pr-4 text-surface-700">{e.storeName}</td>
                      <td className="py-2 pr-4"><Badge tone="info">{e.platform}</Badge></td>
                      <td className="py-2 pr-4 font-mono text-xs text-surface-600">{e.date}</td>
                      <td className="py-2 pr-4 text-right font-mono text-primary-700">{e.passRate.toFixed(1)}%</td>
                      <td className="py-2">
                        <Badge tone={e.isPassed ? 'success' : 'error'}>{e.isPassed ? 'ผ่าน' : 'ไม่ผ่าน'}</Badge>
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
