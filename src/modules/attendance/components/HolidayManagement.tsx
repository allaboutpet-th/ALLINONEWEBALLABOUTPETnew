import { useState, useEffect, useCallback } from 'react';
import { CalendarPlus, Trash2, Edit2, CalendarHeart } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, Modal, EmptyState } from '@/components/ui';
import type { Holiday, HolidayType } from '@/lib/types';
import { bangkokToday } from '@/lib/timezone';

const TYPE_LABELS: Record<HolidayType, string> = {
  national: 'วันหยุดนักขัตฤกษ์',
  religious: 'วันหยุดทางศาสนา',
  company: 'วันหยุดบริษัท',
};

const TYPE_TONES: Record<HolidayType, 'error' | 'info' | 'primary'> = {
  national: 'error',
  religious: 'info',
  company: 'primary',
};

export function HolidayManagement() {
  const { activeBranch, branches, hasRole } = useAuth();
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editHoliday, setEditHoliday] = useState<Holiday | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [date, setDate] = useState(bangkokToday());
  const [type, setType] = useState<HolidayType>('national');
  const [branchId, setBranchId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const isPrivileged = hasRole(['owner', 'super_admin', 'admin']);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('holidays').select('*').order('date', { ascending: true });
    if (activeBranch) {
      q = q.or(`branch_id.is.null,branch_id.eq.${activeBranch.id}`);
    }
    const { data } = await q;
    if (data) setHolidays(data as Holiday[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditHoliday(null);
    setName('');
    setDate(bangkokToday());
    setType('national');
    setBranchId(activeBranch?.id ?? null);
    setNote('');
    setError('');
    setShowForm(true);
  };

  const openEdit = (h: Holiday) => {
    setEditHoliday(h);
    setName(h.name);
    setDate(h.date);
    setType(h.type);
    setBranchId(h.branch_id);
    setNote(h.note ?? '');
    setError('');
    setShowForm(true);
  };

  const save = async () => {
    if (!name) { setError('กรุณากรอกชื่อวันหยุด'); return; }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name,
        date,
        type,
        branch_id: branchId,
        note: note || null,
        is_active: true,
      };
      if (editHoliday) {
        const { error: updErr } = await supabase.from('holidays').update(payload).eq('id', editHoliday.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from('holidays').insert(payload);
        if (insErr) throw insErr;
      }
      setShowForm(false);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  const remove = async (id: string) => {
    if (!confirm('ลบวันหยุดนี้?')) return;
    await supabase.from('holidays').delete().eq('id', id);
    load();
  };

  const branchList = branches;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-display text-lg text-primary-900">จัดการวันหยุด</h3>
          <p className="text-xs text-surface-500">กำหนดวันหยุดนักขัตฤกษ์ วันหยุดศาสนา และวันหยุดบริษัท</p>
        </div>
        {isPrivileged && (
          <Button onClick={openCreate} leftIcon={<CalendarPlus className="h-4 w-4" />}>เพิ่มวันหยุด</Button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : holidays.length === 0 ? (
        <Card><EmptyState icon={<CalendarHeart className="h-8 w-8" />} title="ยังไม่มีวันหยุด" description="เพิ่มวันหยุดเพื่อแสดงในปฏิทินเข้า-ออกงาน" /></Card>
      ) : (
        <div className="space-y-2">
          {holidays.map((h) => {
            const hBranch = h.branch_id ? branchList.find((b) => b.id === h.branch_id) : null;
            return (
              <Card key={h.id} animate>
                <CardBody className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-pill bg-error-50 text-error-600">
                      <CalendarHeart className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-primary-900">{h.name}</p>
                      <p className="font-mono text-xs text-surface-400">
                        {new Date(h.date).toLocaleDateString('th-TH', { day: '2-digit', month: 'long', year: '2-digit' })}
                      </p>
                      {h.note && <p className="mt-0.5 text-xs text-surface-500">{h.note}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={TYPE_TONES[h.type]} dot>{TYPE_LABELS[h.type]}</Badge>
                    {hBranch && <Badge tone="neutral">{hBranch.name}</Badge>}
                    {!hBranch && <Badge tone="neutral">ทุกสาขา</Badge>}
                    {isPrivileged && (
                      <div className="flex gap-1">
                        <button onClick={() => openEdit(h)} className="rounded-pill p-1.5 text-surface-400 hover:bg-surface-100 hover:text-primary-700">
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => remove(h.id)} className="rounded-pill p-1.5 text-surface-400 hover:bg-error-50 hover:text-error-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {showForm && (
        <Modal
          open
          onClose={() => setShowForm(false)}
          title={editHoliday ? 'แก้ไขวันหยุด' : 'เพิ่มวันหยุด'}
          footer={
            <>
              <Button variant="tertiary" onClick={() => setShowForm(false)}>ยกเลิก</Button>
              <Button onClick={save} loading={saving}>บันทึก</Button>
            </>
          }
        >
          <div className="space-y-4">
            {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
            <div>
              <label className="label-mono">ชื่อวันหยุด *</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" placeholder="เช่น วันสงกรานต์" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label-mono">วันที่</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input-field mt-1" />
              </div>
              <div>
                <label className="label-mono">ประเภท</label>
                <select value={type} onChange={(e) => setType(e.target.value as HolidayType)} className="input-field mt-1">
                  <option value="national">วันหยุดนักขัตฤกษ์</option>
                  <option value="religious">วันหยุดทางศาสนา</option>
                  <option value="company">วันหยุดบริษัท</option>
                </select>
              </div>
            </div>
            <div>
              <label className="label-mono">สาขา</label>
              <select value={branchId ?? ''} onChange={(e) => setBranchId(e.target.value || null)} className="input-field mt-1">
                <option value="">ทุกสาขา</option>
                {branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label-mono">หมายเหตุ (ไม่บังคับ)</label>
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className="input-field mt-1" placeholder="หมายเหตุ..." />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
