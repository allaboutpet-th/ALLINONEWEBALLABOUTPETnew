import { useState, useEffect, useCallback } from 'react';
import { CalendarClock, Plus } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
import type { CSFollowup, CSFollowupStatus } from '@/lib/types';
import { bangkokToday, formatBangkokDate } from '@/lib/timezone';

const STATUS_FLOW: CSFollowupStatus[] = ['pending', 'done', 'skipped'];
const STATUS_LABEL: Record<CSFollowupStatus, string> = {
  pending: 'รอดำเนินการ', done: 'เสร็จแล้ว', skipped: 'ข้าม',
};
const statusTone = (s: CSFollowupStatus) =>
  s === 'done' ? 'success' : s === 'skipped' ? 'neutral' : 'warning';

export function Followups() {
  const { activeBranch, access } = useAuth();
  const [items, setItems] = useState<CSFollowup[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const canEdit = access.customer_service === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('cs_followups').select('*').order('followup_date', { ascending: false }).limit(100);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setItems(data as CSFollowup[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (item: CSFollowup, status: CSFollowupStatus) => {
    await supabase.from('cs_followups').update({ status }).eq('id', item.id);
    await supabase.rpc('log_audit', {
      p_table_name: 'cs_followups', p_record_id: item.id, p_action: 'update',
      p_old_value: JSON.stringify(item), p_new_value: JSON.stringify({ status }),
    });
    load();
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>นัดติดตาม</Button>
        </div>
      )}
      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : items.length === 0 ? (
        <Card><EmptyState icon={<CalendarClock className="h-8 w-8" />} title="ยังไม่มีนัดติดตาม" /></Card>
      ) : (
        <div className="space-y-2">
          {items.map((f) => (
            <Card key={f.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-primary-900">{f.customer_name}</p>
                    <p className="text-xs text-surface-400">{formatBangkokDate(f.followup_date)}</p>
                    {f.note && <p className="mt-1 text-xs text-surface-500">{f.note}</p>}
                  </div>
                  <Badge tone={statusTone(f.status)} dot>{STATUS_LABEL[f.status]}</Badge>
                </div>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {STATUS_FLOW.filter((s) => s !== f.status).map((s) => (
                      <Button key={s} size="sm" variant="tertiary" onClick={() => updateStatus(f, s)}>{STATUS_LABEL[s]}</Button>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      {showForm && <FollowupFormModal onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />}
    </div>
  );
}

interface FollowupFormModalProps {
  onClose: () => void;
  onSaved: () => void;
}

function FollowupFormModal({ onClose, onSaved }: FollowupFormModalProps) {
  const { activeBranch, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [followupDate, setFollowupDate] = useState(bangkokToday());
  const [note, setNote] = useState('');

  const submit = async () => {
    if (!customerName || !activeBranch) { setError('กรุณากรอกชื่อลูกค้า'); return; }
    setSaving(true);
    setError('');
    try {
      const { error: insErr } = await supabase.from('cs_followups').insert({
        customer_name: customerName, customer_phone: customerPhone || null,
        followup_date: followupDate, note: note || null, branch_id: activeBranch.id, created_by: user?.id,
      });
      if (insErr) throw insErr;
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title="นัดติดตาม"
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">ชื่อลูกค้า *</label>
            <input type="text" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">เบอร์โทร</label>
            <input type="text" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
        <div>
          <label className="label-mono">วันที่นัด</label>
          <input type="date" value={followupDate} onChange={(e) => setFollowupDate(e.target.value)} className="input-field mt-1" />
        </div>
        <div>
          <label className="label-mono">หมายเหตุ</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} className="input-field mt-1" rows={2} />
        </div>
      </div>
    </Modal>
  );
}
