import { useState, useEffect, useCallback } from 'react';
import { Plus, Clock, Trash2, Edit2, Users, X, Check, Calendar } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, Modal, EmptyState } from '@/components/ui';
import type { Shift, ShiftAssignment, Profile, Branch } from '@/lib/types';
import { bangkokToday, toBangkokDate } from '@/lib/timezone';

export function ShiftManagement() {
  const { activeBranch, branches, hasRole, user } = useAuth();
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [assignments, setAssignments] = useState<ShiftAssignment[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [allBranches, setAllBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // shift form
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [shiftName, setShiftName] = useState('');
  const [shiftStart, setShiftStart] = useState('08:00');
  const [shiftEnd, setShiftEnd] = useState('17:00');
  const [shiftBranchId, setShiftBranchId] = useState<string | null>(null);

  // assignment form
  const [assignUserId, setAssignUserId] = useState<string | null>(null);
  const [assignShiftId, setAssignShiftId] = useState<string | null>(null);
  const [assignDate, setAssignDate] = useState(bangkokToday());
  const [assignNote, setAssignNote] = useState('');

  const isPrivileged = hasRole(['owner', 'super_admin', 'admin']);

  const loadData = useCallback(async () => {
    setLoading(true);
    let shiftQ = supabase.from('shifts').select('*').order('start_time');
    let profQ = supabase.from('profiles').select('id, full_name, employment_type, status').eq('status', 'active');

    if (activeBranch) {
      shiftQ = shiftQ.eq('branch_id', activeBranch.id);
    }

    const [sh, prof, br] = await Promise.all([
      shiftQ,
      profQ,
      supabase.from('branches').select('*').order('name'),
    ]);

    if (sh.data) setShifts(sh.data as Shift[]);
    if (prof.data) setProfiles(prof.data as Profile[]);
    if (br.data) setAllBranches(br.data as Branch[]);

    // Load recent assignments
    const weekStart = new Date(bangkokToday() + 'T00:00:00+07:00');
    weekStart.setDate(weekStart.getDate() - 7);
    let assignQ = supabase
      .from('shift_assignments')
      .select('*, shift:shifts(*), profile:profiles(id, full_name)')
      .gte('assignment_date', toBangkokDate(weekStart))
      .order('assignment_date', { ascending: false })
      .limit(100);
    if (activeBranch) assignQ = assignQ.eq('branch_id', activeBranch.id);
    const { data: assignData } = await assignQ;
    if (assignData) setAssignments(assignData as ShiftAssignment[]);

    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { loadData(); }, [loadData]);

  const openCreateShift = () => {
    setEditingShiftId(null);
    setShiftName('');
    setShiftStart('08:00');
    setShiftEnd('17:00');
    setShiftBranchId(activeBranch?.id ?? null);
    setShiftModalOpen(true);
  };

  const openEditShift = (shift: Shift) => {
    setEditingShiftId(shift.id);
    setShiftName(shift.name);
    setShiftStart(shift.start_time.slice(0, 5));
    setShiftEnd(shift.end_time.slice(0, 5));
    setShiftBranchId(shift.branch_id);
    setShiftModalOpen(true);
  };

  const [shiftError, setShiftError] = useState<string | null>(null);

  const saveShift = async () => {
    if (!shiftName) { setShiftError('กรุณากรอกชื่อกะ'); return; }
    setSaving(true);
    setShiftError(null);
    const payload = {
      name: shiftName,
      start_time: shiftStart,
      end_time: shiftEnd,
      branch_id: shiftBranchId,
      is_active: true,
    };

    let result;
    if (editingShiftId) {
      result = await supabase.from('shifts').update(payload).eq('id', editingShiftId);
    } else {
      result = await supabase.from('shifts').insert(payload);
    }

    if (result.error) {
      setShiftError(result.error.message);
      setSaving(false);
      return;
    }

    setSaving(false);
    setShiftModalOpen(false);
    loadData();
  };

  const deleteShift = async (id: string) => {
    if (!confirm('ลบกะนี้? การมอบหมายที่ใช้กะนี้จะถูกลบด้วย')) return;
    await supabase.from('shifts').delete().eq('id', id);
    loadData();
  };

  const toggleShiftActive = async (shift: Shift) => {
    await supabase.from('shifts').update({ is_active: !shift.is_active }).eq('id', shift.id);
    loadData();
  };

  const saveAssignment = async () => {
    if (!assignUserId || !assignShiftId || !user) return;
    setSaving(true);
    await supabase.from('shift_assignments').insert({
      user_id: assignUserId,
      shift_id: assignShiftId,
      branch_id: activeBranch?.id ?? shifts.find((s) => s.id === assignShiftId)?.branch_id ?? null,
      assignment_date: assignDate,
      note: assignNote || null,
      created_by: user.id,
    });
    setSaving(false);
    setAssignModalOpen(false);
    setAssignUserId(null);
    setAssignShiftId(null);
    setAssignNote('');
    loadData();
  };

  const deleteAssignment = async (id: string) => {
    await supabase.from('shift_assignments').delete().eq('id', id);
    loadData();
  };

  const branchList = allBranches.length > 0 ? allBranches : branches;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-display text-lg text-primary-900">จัดการกะ</h3>
          <p className="text-xs text-surface-500">สร้างกะ และมอบหมายพนักงานเข้ากะรายวัน</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setAssignModalOpen(true)} leftIcon={<Users className="h-4 w-4" />}>มอบหมายกะ</Button>
          {isPrivileged && (
            <Button onClick={openCreateShift} leftIcon={<Plus className="h-4 w-4" />}>สร้างกะ</Button>
          )}
        </div>
      </div>

      {/* Shifts list */}
      <div>
        <h4 className="mb-2 font-mono text-xs uppercase tracking-wider text-surface-400">รายการกะ</h4>
        {loading ? (
          <p className="py-4 text-center text-sm text-surface-400">กำลังโหลด...</p>
        ) : shifts.length === 0 ? (
          <Card><EmptyState icon={<Clock className="h-6 w-6" />} title="ยังไม่มีกะ" /></Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shifts.map((s) => {
              const sBranch = s.branch_id ? branchList.find((b) => b.id === s.branch_id) : null;
              return (
                <Card key={s.id} animate>
                  <CardBody>
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display text-base text-primary-900">{s.name}</span>
                          {!s.is_active && <Badge tone="neutral">ปิดใช้งาน</Badge>}
                        </div>
                        <p className="mt-1 flex items-center gap-1.5 font-mono text-sm text-surface-500">
                          <Clock className="h-3 w-3" />
                          {s.start_time.slice(0, 5)} - {s.end_time.slice(0, 5)}
                        </p>
                        {sBranch && <p className="mt-0.5 text-xs text-surface-400">{sBranch.name}</p>}
                      </div>
                      {isPrivileged && (
                        <div className="flex gap-1">
                          <button onClick={() => openEditShift(s)} className="rounded-pill p-1.5 text-surface-400 hover:bg-surface-100 hover:text-primary-700">
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => deleteShift(s.id)} className="rounded-pill p-1.5 text-surface-400 hover:bg-error-50 hover:text-error-600">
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
      </div>

      {/* Recent assignments */}
      <div>
        <h4 className="mb-2 font-mono text-xs uppercase tracking-wider text-surface-400">การมอบหมายล่าสุด (7 วัน)</h4>
        {assignments.length === 0 ? (
          <Card><EmptyState icon={<Calendar className="h-6 w-6" />} title="ยังไม่มีการมอบหมาย" /></Card>
        ) : (
          <div className="space-y-2">
            {assignments.map((a) => (
              <Card key={a.id} animate>
                <CardBody className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium text-primary-900">{a.profile?.full_name ?? '—'}</span>
                    {a.shift && (
                      <Badge tone="info" dot>
                        {a.shift.name} ({a.shift.start_time.slice(0, 5)}-{a.shift.end_time.slice(0, 5)})
                      </Badge>
                    )}
                    <span className="font-mono text-xs text-surface-500">
                      {new Date(a.assignment_date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })}
                    </span>
                    {a.note && <span className="text-xs text-surface-400">{a.note}</span>}
                  </div>
                  <button onClick={() => deleteAssignment(a.id)} className="rounded-pill p-1.5 text-surface-400 hover:bg-error-50 hover:text-error-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </CardBody>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit shift modal */}
      <Modal
        open={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        title={editingShiftId ? 'แก้ไขกะ' : 'สร้างกะใหม่'}
        footer={
          <>
            <Button variant="tertiary" onClick={() => setShiftModalOpen(false)}>ยกเลิก</Button>
            <Button onClick={saveShift} loading={saving}>{editingShiftId ? 'บันทึก' : 'สร้าง'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          {shiftError && (
            <div className="rounded-card bg-error-50 px-4 py-2 text-sm text-error-600">{shiftError}</div>
          )}
          <div>
            <label className="label-mono">ชื่อกะ</label>
            <input type="text" value={shiftName} onChange={(e) => setShiftName(e.target.value)} className="input-field mt-1" placeholder="เช่น กะเช้า, กะเย็น" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-mono">เวลาเริ่ม</label>
              <input type="time" value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="label-mono">เวลาเลิก</label>
              <input type="time" value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} className="input-field mt-1" />
            </div>
          </div>
          <div>
            <label className="label-mono">สาขา</label>
            <select value={shiftBranchId ?? ''} onChange={(e) => setShiftBranchId(e.target.value || null)} className="input-field mt-1">
              <option value="">ทุกสาขา</option>
              {branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
        </div>
      </Modal>

      {/* Assign shift modal */}
      <Modal
        open={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        title="มอบหมายกะให้พนักงาน"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setAssignModalOpen(false)}>ยกเลิก</Button>
            <Button onClick={saveAssignment} loading={saving} disabled={!assignUserId || !assignShiftId}>บันทึก</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label-mono">พนักงาน</label>
            <select value={assignUserId ?? ''} onChange={(e) => setAssignUserId(e.target.value || null)} className="input-field mt-1">
              <option value="">เลือกพนักงาน...</option>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
          </div>
          <div>
            <label className="label-mono">กะ</label>
            <select value={assignShiftId ?? ''} onChange={(e) => setAssignShiftId(e.target.value || null)} className="input-field mt-1">
              <option value="">เลือกกะ...</option>
              {shifts.filter((s) => s.is_active).map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.start_time.slice(0, 5)}-{s.end_time.slice(0, 5)})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-mono">วันที่</label>
            <input type="date" value={assignDate} onChange={(e) => setAssignDate(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">หมายเหตุ (ไม่บังคับ)</label>
            <input type="text" value={assignNote} onChange={(e) => setAssignNote(e.target.value)} className="input-field mt-1" placeholder="หมายเหตุ..." />
          </div>
        </div>
      </Modal>
    </div>
  );
}
