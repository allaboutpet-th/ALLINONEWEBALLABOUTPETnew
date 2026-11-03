import { useState, useEffect, useCallback } from 'react';
import { Plus, Clock, Trash2, Edit2, Users, X, Calendar } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Modal } from '@/components/ui';
import { Section, PrimaryBtn, GhostBtn, DateTile, Empty, Loading, Item, Tag, IconBtn } from './kit';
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

  const SHIFT_COLORS = ['#FF6A13', '#2F7CF6', '#12A150', '#8B5CF6', '#E5383B', '#0EA5E9'];
  const shiftColor = (id: string) => SHIFT_COLORS[Math.max(0, shifts.findIndex((x) => x.id === id)) % SHIFT_COLORS.length];
  const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

  return (
    <div className="space-y-4 sm:space-y-5">
      <Section
        icon={<Clock size={22} />}
        title="จัดการกะ"
        sub="สร้างกะ และมอบหมายพนักงานเข้ากะรายวัน"
        action={<>
          <GhostBtn onClick={() => setAssignModalOpen(true)} icon={<Users size={16} />}>มอบหมายกะ</GhostBtn>
          {isPrivileged && <PrimaryBtn onClick={openCreateShift} icon={<Plus size={16} />}>สร้างกะ</PrimaryBtn>}
        </>}
      >
        {loading ? <Loading /> : shifts.length === 0 ? (
          <Empty icon={<Clock size={28} />} title="ยังไม่มีกะ" />
        ) : (
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {shifts.map((s) => {
              const sBranch = s.branch_id ? branchList.find((b) => b.id === s.branch_id) : null;
              const c = shiftColor(s.id);
              const a = mins(s.start_time), b = mins(s.end_time);
              const left = Math.max(0, ((a - 360) / 1080) * 100);
              const width = Math.max(3, (((b > a ? b : b + 1440) - a) / 1080) * 100);
              return (
                <div key={s.id} className={`relative overflow-hidden rounded-2xl bg-[var(--bg)] p-4 ${s.is_active ? '' : 'opacity-60'}`}>
                  <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: c }} />
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-base font-bold text-[var(--ink)]">{s.name}</span>
                        {!s.is_active && <Tag>ปิดใช้งาน</Tag>}
                      </div>
                      <p className="num mt-1 text-2xl font-bold" style={{ color: c }}>{s.start_time.slice(0, 5)}<span className="mx-1 text-base font-normal text-[var(--ink-3)]">–</span>{s.end_time.slice(0, 5)}</p>
                      {sBranch && <p className="text-sm text-[var(--ink-3)]">{sBranch.name}</p>}
                    </div>
                    {isPrivileged && (
                      <div className="-mr-2 -mt-2 flex">
                        <IconBtn label="แก้ไขกะ" onClick={() => openEditShift(s)}><Edit2 size={18} /></IconBtn>
                        <IconBtn label="ลบกะ" danger onClick={() => deleteShift(s.id)}><Trash2 size={18} /></IconBtn>
                      </div>
                    )}
                  </div>
                  <div className="relative mt-3 h-2 rounded-full bg-[var(--line)]" aria-hidden>
                    <span className="absolute inset-y-0 rounded-full" style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%`, background: c }} />
                  </div>
                  <div className="num mt-1 flex justify-between text-[11px] text-[var(--ink-3)]" aria-hidden><span>06</span><span>12</span><span>18</span><span>24</span></div>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section icon={<Calendar size={22} />} title="การมอบหมายล่าสุด" sub="7 วันที่ผ่านมา">
        {assignments.length === 0 ? (
          <Empty icon={<Calendar size={28} />} title="ยังไม่มีการมอบหมาย" />
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {assignments.map((a, i) => (
              <Item key={a.id} i={i}>
                <DateTile date={a.assignment_date} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-[var(--ink)]">{a.profile?.full_name ?? '—'}</p>
                  {a.shift && (
                    <p className="num flex items-center gap-1.5 truncate text-sm text-[var(--ink-2)]">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: shiftColor(a.shift.id) }} />
                      {a.shift.name} · {a.shift.start_time.slice(0, 5)}–{a.shift.end_time.slice(0, 5)}
                    </p>
                  )}
                  {a.note && <p className="truncate text-sm text-[var(--ink-3)]">{a.note}</p>}
                </div>
                <IconBtn label="ลบการมอบหมาย" danger onClick={() => deleteAssignment(a.id)}><X size={18} /></IconBtn>
              </Item>
            ))}
          </ul>
        )}
      </Section>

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
