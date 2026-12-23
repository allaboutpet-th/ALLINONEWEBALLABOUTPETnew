import { useState, useEffect, useCallback } from 'react';
import { AlertCircle, Plus, ChevronDown, ChevronUp } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, StatCard, Modal } from '@/components/ui';
import type { SalesIssue } from '@/lib/types';
import { isBuddy } from '@/lib/branchKind';

export function SalesIssues() {
  const { activeBranch, branches, access, user } = useAuth();
  const [issues, setIssues] = useState<(SalesIssue & { branch_name?: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');

  const canEdit = access.sales === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('sales_issues').select('*, branch:branches(name)').order('created_at', { ascending: false }).limit(50);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) {
      setIssues(data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as SalesIssue),
        branch_name: (d.branch as { name?: string } | null)?.name,
      })));
    }
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    if (!title || !branchId) return;
    setSaving(true);
    await supabase.from('sales_issues').insert({
      branch_id: branchId,
      title,
      description: description || null,
      severity,
      status: 'open',
      created_by: user?.id,
    });
    setSaving(false);
    setShowModal(false);
    setTitle(''); setDescription(''); setSeverity('medium');
    load();
  };

  const updateStatus = async (id: string, status: SalesIssue['status']) => {
    const updates: Record<string, unknown> = { status };
    if (status === 'resolved') updates.resolved_at = new Date().toISOString();
    await supabase.from('sales_issues').update(updates).eq('id', id);
    load();
  };

  const severityTone = (s: string) => s === 'critical' ? 'error' : s === 'high' ? 'warning' : s === 'medium' ? 'info' : 'neutral';
  const statusTone = (s: string) => s === 'resolved' ? 'success' : s === 'escalated' ? 'error' : s === 'in_progress' ? 'info' : 'warning';
  const statusLabel = (s: string) => s === 'open' ? 'เปิด' : s === 'in_progress' ? 'กำลังดำเนินการ' : s === 'resolved' ? 'แก้ไข้แล้ว' : 'เลื่อนระดับ';

  const openCount = issues.filter((i) => i.status === 'open').length;
  const escalatedCount = issues.filter((i) => i.status === 'escalated').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard label="เปิดอยู่" value={String(openCount)} hint="รายการ" icon={<AlertCircle className="h-5 w-5" />} animate />
        <StatCard label="เลื่อนระดับ" value={String(escalatedCount)} hint="รายการ" icon={<AlertCircle className="h-5 w-5" />} variant="dark" animate />
      </div>

      <div className="flex items-center justify-between">
        <p className="label-mono">รายงานปัญหาการขาย</p>
        {canEdit && <Button size="sm" onClick={() => setShowModal(true)} leftIcon={<Plus className="h-4 w-4" />}>แจ้งปัญหา</Button>}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : issues.length === 0 ? (
        <Card><EmptyState icon={<AlertCircle className="h-8 w-8" />} title="ยังไม่มีรายงานปัญหา" /></Card>
      ) : (
        <div className="space-y-2">
          {issues.map((i) => (
            <Card key={i.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <Badge tone={severityTone(i.severity)}>{i.severity}</Badge>
                    <div>
                      <p className="text-sm font-medium text-primary-900">{i.title}</p>
                      <p className="font-mono text-xs text-surface-500">{i.branch_name ?? '—'} · {new Date(i.created_at).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={statusTone(i.status)} dot>{statusLabel(i.status)}</Badge>
                    <button onClick={() => setExpanded(expanded === i.id ? null : i.id)} className="rounded-pill p-1.5 text-surface-400 hover:bg-surface-100">
                      {expanded === i.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                {expanded === i.id && (
                  <div className="mt-3 space-y-2 border-t border-surface-100 pt-3">
                    {i.description && <p className="text-sm text-surface-600">{i.description}</p>}
                    {canEdit && i.status !== 'resolved' && (
                      <div className="flex flex-wrap gap-2">
                        {i.status === 'open' && <Button size="sm" variant="secondary" onClick={() => updateStatus(i.id, 'in_progress')}>เริ่มดำเนินการ</Button>}
                        {i.status === 'in_progress' && <Button size="sm" variant="secondary" onClick={() => updateStatus(i.id, 'escalated')}>เลื่อนระดับ</Button>}
                        <Button size="sm" onClick={() => updateStatus(i.id, 'resolved')}>แก้ไข้แล้ว</Button>
                      </div>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {showModal && (
        <Modal
          open
          onClose={() => setShowModal(false)}
          title="แจ้งปัญหาการขาย"
          footer={<><Button variant="tertiary" onClick={() => setShowModal(false)}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}
        >
          <div className="space-y-4">
            <div>
              <label className="label-mono">สาขา</label>
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="input-field mt-1">
                <option value="">เลือกสาขา...</option>
                {branches.filter((b) => b.is_active && !isBuddy(b)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label-mono">หัวข้อ *</label>
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="label-mono">ระดับความรุนแรง</label>
              <select value={severity} onChange={(e) => setSeverity(e.target.value as 'low' | 'medium' | 'high' | 'critical')} className="input-field mt-1">
                <option value="low">ต่ำ</option>
                <option value="medium">ปานกลาง</option>
                <option value="high">สูง</option>
                <option value="critical">วิกฤต</option>
              </select>
            </div>
            <div>
              <label className="label-mono">รายละเอียด</label>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="input-field mt-1 resize-none" />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
