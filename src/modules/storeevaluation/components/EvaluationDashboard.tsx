import { useState, useEffect, useCallback, useMemo } from 'react';
import { BarChart3, CheckCircle, XCircle, TrendingUp } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, StatCard } from '@/components/ui';
import type { StoreEvaluation, EvaluatedStore, EvaluationResultItem } from '@/lib/types';

const BRAND_LABEL: Record<string, string> = { buddy: 'Buddy', allabout: 'All About', other: 'อื่นๆ' };
const PLATFORM_LABEL: Record<string, string> = {
  tiktok: 'TikTok', shopee: 'Shopee', lazada: 'Lazada', line: 'LINE', storefront: 'หน้าร้าน', other: 'อื่นๆ',
};

export function EvaluationDashboard() {
  const { activeBranch } = useAuth();
  const [evals, setEvals] = useState<StoreEvaluation[]>([]);
  const [stores, setStores] = useState<EvaluatedStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStoreId, setSelectedStoreId] = useState('all');
  const [selectedPlatform, setSelectedPlatform] = useState('all');
  const [selectedDate, setSelectedDate] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('store_evaluations').select('*').order('evaluation_date', { ascending: false }).limit(300);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setEvals(data as StoreEvaluation[]);

    let sq = supabase.from('evaluated_stores').select('*').order('name');
    if (activeBranch) sq = sq.eq('branch_id', activeBranch.id);
    const { data: storeData } = await sq;
    if (storeData) setStores(storeData as EvaluatedStore[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? '—';

  const filtered = useMemo(() => {
    return evals.filter((e) => {
      if (selectedStoreId !== 'all' && e.store_id !== selectedStoreId) return false;
      if (selectedPlatform !== 'all' && e.platform !== selectedPlatform) return false;
      if (selectedDate && e.evaluation_date !== selectedDate) return false;
      return true;
    });
  }, [evals, selectedStoreId, selectedPlatform, selectedDate]);

  // KPIs for the filtered set (latest per store+platform)
  const latestPerStore = useMemo(() => {
    const seen = new Set<string>();
    const latest: StoreEvaluation[] = [];
    for (const e of filtered) {
      const key = `${e.store_id}|${e.platform}`;
      if (!seen.has(key)) {
        seen.add(key);
        latest.push(e);
      }
    }
    return latest;
  }, [filtered]);

  const totalCount = latestPerStore.length;
  const passCount = latestPerStore.filter((e) => e.is_passed).length;
  const failCount = totalCount - passCount;
  const avgPassRate = totalCount > 0 ? latestPerStore.reduce((s, e) => s + e.pass_rate, 0) / totalCount : 0;

  // Failed criteria detail
  const failedCriteria = useMemo(() => {
    const items: { storeName: string; criterionName: string; target: string; current: string }[] = [];
    for (const e of latestPerStore) {
      if (e.is_passed) continue;
      const results = (e.results ?? []) as EvaluationResultItem[];
      for (const r of results) {
        if (!r.is_passed) {
          items.push({ storeName: storeName(e.store_id), criterionName: r.criterion_name, target: r.target_value, current: r.current_value });
        }
      }
    }
    return items;
  }, [latestPerStore, stores]);

  // Chart data: pass rate per date
  const chartData = useMemo(() => {
    const byDate = new Map<string, { total: number; passed: number }>();
    for (const e of filtered) {
      const d = e.evaluation_date;
      if (!byDate.has(d)) byDate.set(d, { total: 0, passed: 0 });
      const entry = byDate.get(d)!;
      entry.total += 1;
      if (e.is_passed) entry.passed += 1;
    }
    return Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, v]) => ({ date, total: v.total, passed: v.passed, rate: v.total > 0 ? (v.passed / v.total) * 100 : 0 }));
  }, [filtered]);

  const maxChartRate = 100;

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card>
        <CardBody>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="label-mono">ร้านค้า</label>
              <select value={selectedStoreId} onChange={(e) => setSelectedStoreId(e.target.value)} className="input-field mt-1 text-sm">
                <option value="all">ร้านทั้งหมด</option>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label-mono">แพลตฟอร์ม</label>
              <select value={selectedPlatform} onChange={(e) => setSelectedPlatform(e.target.value)} className="input-field mt-1 text-sm">
                <option value="all">ทั้งหมด</option>
                <option value="tiktok">TikTok</option>
                <option value="shopee">Shopee</option>
                <option value="lazada">Lazada</option>
                <option value="line">LINE</option>
                <option value="storefront">หน้าร้าน</option>
              </select>
            </div>
            <div>
              <label className="label-mono">วันที่</label>
              <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="input-field mt-1 text-sm" />
            </div>
          </div>
        </CardBody>
      </Card>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : totalCount === 0 ? (
        <Card><EmptyState icon={<BarChart3 className="h-8 w-8" />} title="ไม่มีข้อมูลให้แสดง" /></Card>
      ) : (
        <>
          {/* Banner */}
          <Card variant={failCount === 0 ? 'light' : 'dark'} animate>
            <CardBody>
              <div className="flex items-center justify-between">
                <div>
                  <p className="label-mono mb-1">สรุปผล</p>
                  <p className="font-display text-2xl">
                    {failCount === 0 ? 'ทุกร้านผ่านเกณฑ์' : `${failCount} ร้านไม่ผ่าน`}
                  </p>
                  <p className="text-sm text-surface-400 mt-1">จาก {totalCount} ร้าน · อัตราผ่านเฉลี่ย {avgPassRate.toFixed(0)}%</p>
                </div>
                <div className={`flex h-12 w-12 items-center justify-center rounded-pill ${failCount === 0 ? 'bg-success-100 text-success-700' : 'bg-error-500/20 text-error-300'}`}>
                  {failCount === 0 ? <CheckCircle className="h-6 w-6" /> : <XCircle className="h-6 w-6" />}
                </div>
              </div>
            </CardBody>
          </Card>

          {/* KPI cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="ร้านทั้งหมด" value={totalCount} animate />
            <StatCard label="ผ่าน" value={passCount} icon={<CheckCircle className="h-5 w-5" />} animate />
            <StatCard label="ไม่ผ่าน" value={failCount} icon={<XCircle className="h-5 w-5" />} variant="dark" animate />
          </div>

          {/* Failed criteria detail */}
          {failedCriteria.length > 0 && (
            <Card>
              <CardBody>
                <h3 className="font-display text-lg text-primary-900 mb-3">เกณฑ์ที่ไม่ผ่าน</h3>
                <div className="space-y-1">
                  {failedCriteria.map((f, i) => (
                    <div key={i} className="flex items-center justify-between rounded px-3 py-2 bg-error-50 text-sm">
                      <div>
                        <span className="font-medium text-primary-900">{f.storeName}</span>
                        <span className="text-surface-500"> — {f.criterionName}</span>
                      </div>
                      <span className="font-mono text-xs text-error-700">{f.current || '—'} / {f.target || '—'}</span>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          {/* Chart */}
          {chartData.length > 0 && (
            <Card>
              <CardBody>
                <div className="flex items-center gap-2 mb-4">
                  <TrendingUp className="h-5 w-5 text-primary-700" />
                  <h3 className="font-display text-lg text-primary-900">อัตราผ่านรายวัน</h3>
                </div>
                <div className="flex items-end gap-2 h-48">
                  {chartData.map((d) => (
                    <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                      <div className="flex w-full flex-col justify-end" style={{ height: '100%' }}>
                        <div
                          className={`w-full rounded-t transition-all ${d.rate >= 80 ? 'bg-success-500' : d.rate >= 50 ? 'bg-accent-500' : 'bg-error-500'}`}
                          style={{ height: `${(d.rate / maxChartRate) * 100}%` }}
                          title={`${d.date}: ${d.rate.toFixed(0)}% (${d.passed}/${d.total})`}
                        />
                      </div>
                      <span className="text-[10px] text-surface-400">{d.rate.toFixed(0)}%</span>
                      <span className="text-[10px] text-surface-400">{new Date(d.date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })}</span>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
