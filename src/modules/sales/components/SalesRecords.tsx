import { useState, useEffect, useCallback, useMemo } from 'react';
import { TrendingUp, Plus, Lock, Edit, Trash2, Receipt } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, StatCard, Button, EmptyState, ProgressBar } from '@/components/ui';
import type { SalesRecord } from '@/lib/types';
import { bangkokToday, bangkokStartOfDay, bangkokEndOfDay } from '@/lib/timezone';
import { RecordSalesModal } from './RecordSalesModal';

export function SalesRecords() {
  const { activeBranch, access, user } = useAuth();
  const [records, setRecords] = useState<(SalesRecord & { branch_name?: string; updater_name?: string | null })[]>([]);
  const [returns, setReturns] = useState<{ amount: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editRecord, setEditRecord] = useState<SalesRecord | null>(null);
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [dateFilter, setDateFilter] = useState(() => bangkokToday());

  const canEdit = access.sales === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('sales_records')
      .select('*, branch:branches(name), updater:profiles!updated_by(full_name)')
      .order('date', { ascending: false })
      .limit(50);

    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    if (dateFilter) q = q.eq('date', dateFilter);

    const { data } = await q;
    if (data) {
      setRecords(data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as SalesRecord),
        branch_name: (d.branch as { name?: string } | null)?.name,
        updater_name: (d.updater as { full_name?: string } | null)?.full_name ?? null,
      })));
    }

    // Load returns for summary
    let rq = supabase.from('returns').select('amount').eq('status', 'processed');
    if (activeBranch) rq = rq.eq('branch_id', activeBranch.id);
    if (dateFilter) rq = rq.gte('created_at', bangkokStartOfDay(dateFilter)).lte('created_at', bangkokEndOfDay(dateFilter));
    const { data: retData } = await rq;
    setReturns((retData ?? []) as { amount: number }[]);

    setLoading(false);
  }, [activeBranch, dateFilter]);

  useEffect(() => { load(); }, [load]);

  const totalSales = useMemo(() => records.reduce((s, r) => s + Number(r.total_amount), 0), [records]);
  const totalBills = useMemo(() => records.reduce((s, r) => s + r.bill_count, 0), [records]);
  const avgPerBill = totalBills > 0 ? totalSales / totalBills : 0;
  const totalReturns = returns.reduce((s, r) => s + Number(r.amount), 0);
  const totalTarget = useMemo(() => records.reduce((s, r) => s + Number(r.target_amount), 0), [records]);
  const targetPct = totalTarget > 0 ? (totalSales / totalTarget) * 100 : 0;

  const handleDelete = async (id: string) => {
    if (!confirm('ลบบันทึกยอดขายนี้?')) return;
    const old = records.find((r) => r.id === id);
    await supabase.from('sales_records').delete().eq('id', id);
    if (old) {
      await supabase.rpc('log_audit', {
        p_table_name: 'sales_records', p_record_id: id, p_action: 'delete',
        p_old_value: JSON.stringify(old), p_new_value: null,
      });
    }
    load();
  };

  const handleCloseDay = async (id: string) => {
    await supabase.from('sales_records').update({ is_closed: true, updated_by: user?.id }).eq('id', id);
    load();
  };

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="ยอดขายรวม" value={`฿${totalSales.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<TrendingUp className="h-5 w-5" />} animate />
        <StatCard label="จำนวนบิล" value={String(totalBills)} hint="บิล" icon={<Receipt className="h-5 w-5" />} animate />
        <StatCard label="เฉลี่ยต่อบิล" value={`฿${avgPerBill.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<TrendingUp className="h-5 w-5" />} animate />
        <StatCard label="ยอดคืน" value={`฿${totalReturns.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} variant="dark" icon={<TrendingUp className="h-5 w-5" />} animate />
      </div>

      {/* Target progress */}
      {totalTarget > 0 && (
        <Card animate>
          <CardBody>
            <div className="flex items-center justify-between">
              <p className="label-mono">% เทียบเป้า</p>
              <span className="font-display text-lg text-primary-900">{targetPct.toFixed(1)}%</span>
            </div>
            <ProgressBar value={targetPct} tone={targetPct >= 100 ? 'success' : 'primary'} className="mt-2" />
            <p className="mt-1 font-mono text-xs text-surface-500">
              ฿{totalSales.toLocaleString('th-TH', { maximumFractionDigits: 0 })} / ฿{totalTarget.toLocaleString('th-TH', { maximumFractionDigits: 0 })}
            </p>
          </CardBody>
        </Card>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input type="date" aria-label="วันที่" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="input-field num basis-full sm:basis-auto sm:w-44" />
        <div className="flex items-center gap-2">
          <div className="flex rounded-pill bg-surface-soft p-1">
            {(['card', 'table'] as const).map((v) => (
              <button key={v} onClick={() => setViewMode(v)}
                className={`rounded-pill px-4 py-1.5 text-xs font-medium transition ${viewMode === v ? 'bg-primary-900 text-primary-50' : 'text-surface-600'}`}>
                {v === 'card' ? 'การ์ด' : 'ตาราง'}
              </button>
            ))}
          </div>
          {canEdit && <Button size="sm" onClick={() => { setEditRecord(null); setShowModal(true); }} leftIcon={<Plus className="h-4 w-4" />}>บันทึกยอด</Button>}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : records.length === 0 ? (
        <Card><EmptyState icon={<TrendingUp className="h-8 w-8" />} title="ยังไม่มีบันทึกยอดขาย" action={canEdit ? <Button onClick={() => setShowModal(true)} leftIcon={<Plus className="h-4 w-4" />}>บันทึกยอด</Button> : undefined} /></Card>
      ) : viewMode === 'card' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {records.map((r) => (
            <Card key={r.id} animate hover>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-primary-900">{r.branch_name ?? '—'}</p>
                    <p className="font-mono text-xs text-surface-500">{r.date}</p>
                  </div>
                  {r.is_closed ? <Badge tone="neutral" dot>ปิดวันแล้ว</Badge> : <Badge tone="success" dot>เปิด</Badge>}
                </div>
                <div className="mt-3 space-y-1">
                  <div className="flex justify-between text-xs"><span className="text-surface-500">หน้าร้าน</span><span className="font-mono">฿{Number(r.amount_storefront).toLocaleString('th-TH')}</span></div>
                  <div className="flex justify-between text-xs"><span className="text-surface-500">LINE สาขา</span><span className="font-mono">฿{Number(r.amount_line_branch).toLocaleString('th-TH')}</span></div>
                  <div className="flex justify-between text-xs"><span className="text-surface-500">LINE OA</span><span className="font-mono">฿{Number(r.amount_line_oa).toLocaleString('th-TH')}</span></div>
                </div>
                <div className="mt-2 border-t border-surface-100 pt-2">
                  <div className="flex justify-between"><span className="text-sm font-medium text-primary-900">รวม</span><span className="font-display text-lg text-primary-900">฿{Number(r.total_amount).toLocaleString('th-TH')}</span></div>
                  <p className="font-mono text-xs text-surface-400">{r.bill_count} บิล · เฉลี่ย ฿{r.bill_count > 0 ? (Number(r.total_amount) / r.bill_count).toLocaleString('th-TH', { maximumFractionDigits: 0 }) : 0}</p>
                </div>
                {(r.updater_name || r.updated_at) && (
                  <p className="mt-1 font-mono text-[11px] text-surface-400">
                    อัปเดตล่าสุด{r.updater_name ? ` โดย ${r.updater_name}` : ''}{r.updated_at ? ` · ${new Date(r.updated_at).toLocaleString('th-TH', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
                  </p>
                )}
                {Number(r.target_amount) > 0 && (
                  <div className="mt-2">
                    <ProgressBar value={(Number(r.total_amount) / Number(r.target_amount)) * 100} size="sm" tone={Number(r.total_amount) >= Number(r.target_amount) ? 'success' : 'primary'} />
                  </div>
                )}
                {canEdit && !r.is_closed && (
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="tertiary" onClick={() => { setEditRecord(r); setShowModal(true); }} leftIcon={<Edit className="h-3 w-3" />}>แก้ไข</Button>
                    <Button size="sm" variant="secondary" onClick={() => handleCloseDay(r.id)} leftIcon={<Lock className="h-3 w-3" />}>ปิดวัน</Button>
                    <button onClick={() => handleDelete(r.id)} className="rounded-pill p-2 text-surface-400 hover:bg-error-50 hover:text-error-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <Card animate>
          <CardBody>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left">
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">สาขา</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">วันที่</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">หน้าร้าน</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">LINE สาขา</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">LINE OA</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">บิล</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">รวม</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">ผู้รับผิดชอบ</th>
                    <th className="pb-2 font-mono text-xs text-surface-400">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => (
                    <tr key={r.id} className="cursor-pointer border-b border-surface-50 hover:bg-surface-soft" onClick={() => { setEditRecord(r); setShowModal(true); }}>
                      <td className="py-2.5 pr-3 text-primary-900">{r.branch_name ?? '—'}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{r.date}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">฿{Number(r.amount_storefront).toLocaleString('th-TH')}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">฿{Number(r.amount_line_branch).toLocaleString('th-TH')}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">฿{Number(r.amount_line_oa).toLocaleString('th-TH')}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{r.bill_count}</td>
                      <td className="py-2.5 pr-3 font-display text-base">฿{Number(r.total_amount).toLocaleString('th-TH')}</td>
                      <td className="py-2.5 pr-3 text-xs text-surface-600">{r.updater_name ?? '—'}{r.updated_at ? <div className="font-mono text-[10px] text-surface-400">{new Date(r.updated_at).toLocaleString('th-TH', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div> : null}</td>
                      <td className="py-2.5">{r.is_closed ? <Badge tone="neutral" dot>ปิด</Badge> : <Badge tone="success" dot>เปิด</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {showModal && (
        <RecordSalesModal
          editRecord={editRecord}
          onClose={() => setShowModal(false)}
          onSaved={() => { setShowModal(false); load(); }}
        />
      )}
    </div>
  );
}
