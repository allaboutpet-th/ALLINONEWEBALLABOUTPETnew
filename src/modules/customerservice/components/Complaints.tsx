import { useState, useEffect, useCallback } from 'react';
import { MessageSquareWarning, Plus, AlertTriangle, History, Phone } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
import { CustomerPhoneInput, ensureCustomer } from '@/components/customers/CustomerPhoneInput';
import type { CSComplaint, CSComplaintStatus, Customer } from '@/lib/types';
import { formatBangkokDate } from '@/lib/timezone';

const STATUS_FLOW: CSComplaintStatus[] = ['open', 'resolved', 'escalated'];
const STATUS_LABEL: Record<CSComplaintStatus, string> = {
  open: 'รอดำเนินการ', resolved: 'แก้ไขแล้ว', escalated: 'ส่งต่อ',
};
const statusTone = (s: CSComplaintStatus) =>
  s === 'resolved' ? 'success' : s === 'escalated' ? 'error' : 'warning';

const SEVERITY_LABEL: Record<string, string> = { low: 'เล็กน้อย', medium: 'ปานกลาง', high: 'รุนแรง' };
const severityTone = (s: string) => s === 'high' ? 'error' : s === 'medium' ? 'warning' : 'neutral';

export function Complaints() {
  const { activeBranch, access } = useAuth();
  const [items, setItems] = useState<CSComplaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [historyPhone, setHistoryPhone] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<CSComplaint[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const canEdit = access.customer_service === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('cs_complaints').select('*').order('created_at', { ascending: false }).limit(100);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setItems(data as CSComplaint[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (item: CSComplaint, status: CSComplaintStatus) => {
    const patch: Record<string, unknown> = { status };
    if (status === 'resolved') patch.resolved_at = new Date().toISOString();
    if (status === 'escalated') patch.is_escalated = true;
    await supabase.from('cs_complaints').update(patch).eq('id', item.id);
    await supabase.rpc('log_audit', {
      p_table_name: 'cs_complaints', p_record_id: item.id, p_action: 'update',
      p_old_value: JSON.stringify(item), p_new_value: JSON.stringify(patch),
    });
    load();
  };

  const toggleEscalation = async (item: CSComplaint) => {
    await supabase.from('cs_complaints').update({ is_escalated: !item.is_escalated }).eq('id', item.id);
    load();
  };

  const remove = async (item: CSComplaint) => {
    if (!confirm('ลบรายการนี้?')) return;
    await supabase.from('cs_complaints').delete().eq('id', item.id);
    load();
  };

  const lookupHistory = async (phone: string) => {
    if (!phone || phone.length < 8) return;
    setHistoryPhone(phone);
    setHistoryLoading(true);
    const { data } = await supabase
      .from('cs_complaints')
      .select('*')
      .eq('customer_phone', phone)
      .order('created_at', { ascending: false })
      .limit(50);
    setHistoryItems((data ?? []) as CSComplaint[]);
    setHistoryLoading(false);
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>บันทึกข้อร้องเรียน</Button>
        </div>
      )}
      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : items.length === 0 ? (
        <Card><EmptyState icon={<MessageSquareWarning className="h-8 w-8" />} title="ยังไม่มีข้อร้องเรียน" /></Card>
      ) : (
        <div className="space-y-2">
          {items.map((c) => (
            <Card key={c.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-primary-900">{c.customer_name}</p>
                      {c.customer_phone && (
                        <button onClick={() => lookupHistory(c.customer_phone!)} className="flex items-center gap-0.5 font-mono text-xs text-primary-600 hover:text-primary-800">
                          <Phone className="h-3 w-3" /> {c.customer_phone}
                        </button>
                      )}
                      <Badge tone={severityTone(c.severity)}>{SEVERITY_LABEL[c.severity]}</Badge>
                      {c.is_escalated && <Badge tone="error" dot><AlertTriangle className="h-3 w-3" /> ส่งต่อ</Badge>}
                    </div>
                    {c.description && <p className="mt-1 text-xs text-surface-500">{c.description}</p>}
                    {c.resolution_note && <p className="mt-1 rounded-pill bg-success-50 px-2 py-1 text-xs text-success-700">การแก้ไข: {c.resolution_note}</p>}
                    <p className="mt-1 text-xs text-surface-400">{formatBangkokDate(c.created_at)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={statusTone(c.status)} dot>{STATUS_LABEL[c.status]}</Badge>
                    {canEdit && (
                      <button onClick={() => remove(c)} className="rounded-pill p-1.5 text-surface-400 hover:bg-error-50 hover:text-error-600">
                        <AlertTriangle className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {STATUS_FLOW.filter((s) => s !== c.status).map((s) => (
                      <Button key={s} size="sm" variant="tertiary" onClick={() => updateStatus(c, s)}>{STATUS_LABEL[s]}</Button>
                    ))}
                    <Button size="sm" variant="tertiary" onClick={() => toggleEscalation(c)}>
                      {c.is_escalated ? 'ยกเลิกส่งต่อ' : 'ส่งต่อ'}
                    </Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      {showForm && <ComplaintFormModal onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />}

      {/* Customer history modal */}
      <Modal
        open={!!historyPhone}
        onClose={() => setHistoryPhone(null)}
        title={`ประวัติร้องเรียน: ${historyPhone ?? ''}`}
        size="lg"
        footer={<Button variant="tertiary" onClick={() => setHistoryPhone(null)}>ปิด</Button>}
      >
        {historyLoading ? (
          <p className="py-4 text-center text-sm text-surface-400">กำลังโหลด...</p>
        ) : historyItems.length === 0 ? (
          <p className="py-4 text-center text-sm text-surface-400">ไม่มีประวัติร้องเรียนสำหรับเบอร์นี้</p>
        ) : (
          <div className="space-y-2">
            {historyItems.map((h) => (
              <div key={h.id} className="rounded-card border border-surface-100 p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <History className="h-3.5 w-3.5 text-surface-400" />
                    <Badge tone={severityTone(h.severity)}>{SEVERITY_LABEL[h.severity]}</Badge>
                    <Badge tone={statusTone(h.status)} dot>{STATUS_LABEL[h.status]}</Badge>
                  </div>
                  <span className="font-mono text-xs text-surface-400">{formatBangkokDate(h.created_at)}</span>
                </div>
                {h.description && <p className="mt-1 text-xs text-surface-500">{h.description}</p>}
                {h.resolution_note && <p className="mt-1 rounded-pill bg-success-50 px-2 py-1 text-xs text-success-700">การแก้ไข: {h.resolution_note}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}

interface ComplaintFormModalProps {
  onClose: () => void;
  onSaved: () => void;
}

function ComplaintFormModal({ onClose, onSaved }: ComplaintFormModalProps) {
  const { activeBranch, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high'>('medium');
  const [description, setDescription] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);

  const submit = async () => {
    if (!customerName || !activeBranch) { setError('กรุณากรอกชื่อลูกค้า'); return; }
    setSaving(true);
    setError('');
    try {
      let cId = customerId;
      if (customerPhone && !cId) {
        cId = await ensureCustomer(customerPhone, customerName, activeBranch.id);
      }

      const { error: insErr } = await supabase.from('cs_complaints').insert({
        customer_name: customerName,
        customer_phone: customerPhone || null,
        customer_id: cId || null,
        severity,
        description: description || null,
        resolution_note: resolutionNote || null,
        branch_id: activeBranch.id,
        created_by: user?.id,
      });
      if (insErr) throw insErr;
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title="บันทึกข้อร้องเรียน"
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div>
          <label className="label-mono">ชื่อลูกค้า *</label>
          <input type="text" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="input-field mt-1" />
        </div>
        <CustomerPhoneInput
          phone={customerPhone}
          onPhoneChange={setCustomerPhone}
          onCustomerResolved={(c) => { if (c?.customerId) setCustomerId(c.customerId); if (c?.name && !customerName) setCustomerName(c.name); }}
        />
        <div>
          <label className="label-mono">ความรุนแรง</label>
          <select value={severity} onChange={(e) => setSeverity(e.target.value as 'low' | 'medium' | 'high')} className="input-field mt-1">
            <option value="low">เล็กน้อย</option>
            <option value="medium">ปานกลาง</option>
            <option value="high">รุนแรง</option>
          </select>
        </div>
        <div>
          <label className="label-mono">รายละเอียดปัญหา</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="input-field mt-1" rows={3} />
        </div>
        <div>
          <label className="label-mono">หมายเหตุการแก้ไข</label>
          <textarea value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)} className="input-field mt-1" rows={2} placeholder="บันทึกวิธีการแก้ไข (ถ้ามี)" />
        </div>
      </div>
    </Modal>
  );
}
