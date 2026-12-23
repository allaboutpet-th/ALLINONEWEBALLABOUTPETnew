import { useState, useEffect, useCallback } from 'react';
import { Target, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, StatCard } from '@/components/ui';
import type { SalesTarget } from '@/lib/types';
import { bangkokToday } from '@/lib/timezone';
import { isBuddy } from '@/lib/branchKind';

export function SalesTargets() {
  const { activeBranch, branches, access } = useAuth();
  const [targets, setTargets] = useState<(SalesTarget & { branch_name?: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [targetType, setTargetType] = useState<'daily' | 'monthly'>('daily');
  const [branchId, setBranchId] = useState(activeBranch?.id ?? '');
  const [targetDate, setTargetDate] = useState(bangkokToday());
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  const canEdit = access.sales === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('sales_targets').select('*, branch:branches(name)').order('target_date', { ascending: false }).limit(50);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) {
      setTargets(data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as SalesTarget),
        branch_name: (d.branch as { name?: string } | null)?.name,
      })));
    }
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    if (!branchId || !amount) return;
    setSaving(true);
    const { error } = await supabase.from('sales_targets').upsert({
      branch_id: branchId,
      target_type: targetType,
      target_date: targetDate,
      amount: parseFloat(amount) || 0,
    }, { onConflict: 'branch_id,target_type,target_date' });
    setSaving(false);
    if (!error) { setShowForm(false); setAmount(''); load(); }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('ลบเป้าหมายนี้?')) return;
    await supabase.from('sales_targets').delete().eq('id', id);
    load();
  };

  const totalDaily = targets.filter((t) => t.target_type === 'daily').reduce((s, t) => s + Number(t.amount), 0);
  const totalMonthly = targets.filter((t) => t.target_type === 'monthly').reduce((s, t) => s + Number(t.amount), 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard label="เป้ารายวัน (รวม)" value={`฿${totalDaily.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Target className="h-5 w-5" />} animate />
        <StatCard label="เป้ารายเดือน (รวม)" value={`฿${totalMonthly.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Target className="h-5 w-5" />} variant="dark" animate />
      </div>

      <div className="flex items-center justify-between">
        <p className="label-mono">เป้าหมายทั้งหมด</p>
        {canEdit && <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>ตั้งเป้า</Button>}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : targets.length === 0 ? (
        <Card><EmptyState icon={<Target className="h-8 w-8" />} title="ยังไม่มีเป้าหมาย" /></Card>
      ) : (
        <div className="space-y-2">
          {targets.map((t) => (
            <Card key={t.id} animate>
              <CardBody className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Badge tone={t.target_type === 'daily' ? 'primary' : 'accent'}>{t.target_type === 'daily' ? 'รายวัน' : 'รายเดือน'}</Badge>
                  <div>
                    <p className="text-sm font-medium text-primary-900">{t.branch_name ?? '—'}</p>
                    <p className="font-mono text-xs text-surface-500">{t.target_date}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-display text-lg text-primary-900">฿{Number(t.amount).toLocaleString('th-TH')}</span>
                  {canEdit && <button onClick={() => handleDelete(t.id)} className="rounded-pill p-2 text-surface-400 hover:bg-error-50 hover:text-error-600"><Trash2 className="h-3.5 w-3.5" /></button>}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {showForm && (
        <Card>
          <CardBody>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="label-mono">ตั้งเป้าหมายใหม่</p>
                <Button size="sm" variant="tertiary" onClick={() => setShowForm(false)}>ยกเลิก</Button>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label-mono">ประเภท</label>
                  <select value={targetType} onChange={(e) => setTargetType(e.target.value as 'daily' | 'monthly')} className="input-field mt-1">
                    <option value="daily">รายวัน</option>
                    <option value="monthly">รายเดือน</option>
                  </select>
                </div>
                <div>
                  <label className="label-mono">สาขา</label>
                  <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="input-field mt-1">
                    <option value="">เลือกสาขา...</option>
                    {branches.filter((b) => b.is_active && !isBuddy(b)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label-mono">วันที่</label>
                  <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="input-field mt-1" />
                </div>
                <div>
                  <label className="label-mono">ยอดเป้า</label>
                  <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field mt-1" placeholder="0" />
                </div>
              </div>
              <Button onClick={submit} loading={saving}>บันทึก</Button>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
