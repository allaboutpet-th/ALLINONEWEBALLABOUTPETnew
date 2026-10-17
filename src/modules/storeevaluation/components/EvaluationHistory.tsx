import { useState, useEffect, useCallback, useMemo } from 'react';
import { History, ChevronDown, ChevronRight, Trash2, CheckCircle, XCircle, Filter } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState } from '@/components/ui';
import type { StoreEvaluation, EvaluatedStore, EvaluationResultItem, RecommendedStoreStatus } from '@/lib/types';
import { formatBangkokDate } from '@/lib/timezone';

const BRAND_LABEL: Record<string, string> = { buddy: 'Buddy', allabout: 'All About', other: 'อื่นๆ' };
const PLATFORM_LABEL: Record<string, string> = {
  tiktok: 'TikTok', shopee: 'Shopee', lazada: 'Lazada', line: 'LINE', storefront: 'หน้าร้าน', other: 'อื่นๆ',
};

const STATUS_LABELS: Record<string, string> = {
  not_recommended: 'ไม่ผ่านร้านค้าแนะนำ',
  pending: 'รอแจ้งผลร้านค้าแนะนำ',
  recommended: 'ร้านค้าแนะนำ',
};
const STATUS_COLORS: Record<string, string> = {
  not_recommended: 'bg-error-100 text-error-700',
  pending: 'bg-accent-100 text-accent-700',
  recommended: 'bg-success-100 text-success-700',
};

export function EvaluationHistory() {
  const { activeBranch, access } = useAuth();
  const canEdit = access.store_evaluation === 'full';
  const [evals, setEvals] = useState<StoreEvaluation[]>([]);
  const [stores, setStores] = useState<EvaluatedStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filters, setFilters] = useState({ brand: 'all', platform: 'all', storeId: 'all', status: 'all', from: '', to: '' });

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('store_evaluations').select('*').order('evaluation_date', { ascending: false }).limit(200);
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

  const filtered = useMemo(() => {
    return evals.filter((e) => {
      if (filters.brand !== 'all' && e.brand !== filters.brand) return false;
      if (filters.platform !== 'all' && e.platform !== filters.platform) return false;
      if (filters.storeId !== 'all' && e.store_id !== filters.storeId) return false;
      if (filters.status === 'passed' && !e.is_passed) return false;
      if (filters.status === 'failed' && e.is_passed) return false;
      if (filters.from && e.evaluation_date < filters.from) return false;
      if (filters.to && e.evaluation_date > filters.to) return false;
      return true;
    });
  }, [evals, filters]);

  // Group by store+platform+date
  const grouped = useMemo(() => {
    const map = new Map<string, StoreEvaluation[]>();
    for (const e of filtered) {
      const key = `${e.store_id}|${e.platform}|${e.evaluation_date}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? '—';

  const deleteEval = async (id: string) => {
    if (!confirm('ลบผลประเมินนี้?')) return;
    await supabase.from('store_evaluations').delete().eq('id', id);
    load();
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card>
        <CardBody>
          <div className="flex items-center gap-2 mb-3">
            <Filter className="h-4 w-4 text-surface-400" />
            <span className="label-mono">ตัวกรอง</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <select value={filters.brand} onChange={(e) => setFilters({ ...filters, brand: e.target.value })} className="input-field text-xs">
              <option value="all">แบรนด์ทั้งหมด</option>
              <option value="buddy">Buddy</option>
              <option value="allabout">All About</option>
              <option value="other">อื่นๆ</option>
            </select>
            <select value={filters.platform} onChange={(e) => setFilters({ ...filters, platform: e.target.value })} className="input-field text-xs">
              <option value="all">แพลตฟอร์มทั้งหมด</option>
              <option value="tiktok">TikTok</option>
              <option value="shopee">Shopee</option>
              <option value="lazada">Lazada</option>
              <option value="line">LINE</option>
              <option value="storefront">หน้าร้าน</option>
            </select>
            <select value={filters.storeId} onChange={(e) => setFilters({ ...filters, storeId: e.target.value })} className="input-field text-xs">
              <option value="all">ร้านทั้งหมด</option>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="input-field text-xs">
              <option value="all">สถานะทั้งหมด</option>
              <option value="passed">ผ่าน</option>
              <option value="failed">ไม่ผ่าน</option>
            </select>
            <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className="input-field text-xs" />
            <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className="input-field text-xs" />
          </div>
        </CardBody>
      </Card>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : grouped.length === 0 ? (
        <Card><EmptyState icon={<History className="h-8 w-8" />} title="ไม่มีประวัติการประเมิน" /></Card>
      ) : (
        <div className="space-y-2">
          {grouped.map(([key, items]) => {
            const first = items[0];
            const isOpen = expanded === key;
            const results = (first.results ?? []) as EvaluationResultItem[];
            const failedFirst = results.sort((a, b) => {
              if (a.is_passed !== b.is_passed) return a.is_passed ? 1 : -1;
              return 0;
            });
            return (
              <Card key={key} animate>
                <CardBody>
                  <button
                    onClick={() => setExpanded(isOpen ? null : key)}
                    className="flex w-full items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      {isOpen ? <ChevronDown className="h-4 w-4 text-surface-400" /> : <ChevronRight className="h-4 w-4 text-surface-400" />}
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-primary-900">{storeName(first.store_id)}</p>
                          {first.recommended_store_status && (
                            <span className={`rounded-pill px-2 py-0.5 text-[10px] font-medium ${STATUS_COLORS[first.recommended_store_status] ?? ''}`}>
                              {STATUS_LABELS[first.recommended_store_status] ?? first.recommended_store_status}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-surface-400">
                          {BRAND_LABEL[first.brand]} · {PLATFORM_LABEL[first.platform]} · {formatBangkokDate(first.evaluation_date)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">{items.length} ครั้ง</Badge>
                      <Badge tone={first.is_passed ? 'success' : 'error'} dot>
                        {first.is_passed ? 'ผ่าน' : 'ไม่ผ่าน'} · {first.total_score}/{first.max_total}
                      </Badge>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="mt-4 space-y-2">
                      {items.map((ev) => {
                        const evResults = (ev.results ?? []) as EvaluationResultItem[];
                        const sorted = [...evResults].sort((a, b) => {
                          if (a.is_passed !== b.is_passed) return a.is_passed ? 1 : -1;
                          return 0;
                        });
                        return (
                          <div key={ev.id} className="rounded-card border border-surface-200 p-3">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <Badge tone={ev.is_passed ? 'success' : 'error'} dot>
                                  {ev.is_passed ? 'ผ่าน' : 'ไม่ผ่าน'}
                                </Badge>
                                <span className="text-xs text-surface-400">
                                  {ev.total_score}/{ev.max_total} · ผ่าน {evResults.filter(r => r.is_passed).length}/{evResults.length}
                                </span>
                              </div>
                              {canEdit && (
                                <button onClick={() => deleteEval(ev.id)} className="text-surface-400 hover:text-error-500">
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                            <div className="space-y-1">
                              {sorted.map((r, i) => (
                                <div key={i} className={`flex items-center justify-between rounded px-2 py-1 text-xs ${r.is_passed ? 'bg-success-50' : 'bg-error-50'}`}>
                                  <span className="text-surface-700">{r.criterion_name}</span>
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[10px] text-surface-400">{r.current_value || '—'}</span>
                                    {r.is_passed ? <CheckCircle className="h-3.5 w-3.5 text-success-500" /> : <XCircle className="h-3.5 w-3.5 text-error-500" />}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
