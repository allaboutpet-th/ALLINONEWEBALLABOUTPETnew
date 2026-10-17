import { useState, useEffect, useCallback } from 'react';
import { Plus, Check, X, Trash2, Calendar, ChevronDown, ChevronUp, HandCoins, Wallet, Clock, Info } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { toBangkokDate, formatBangkokTime, formatDuration } from '@/lib/timezone';
import { Card, CardBody, Badge, Button, Modal, EmptyState, StatCard } from '@/components/ui';
import type { Advance, AdvanceInstallment, Profile, AttendanceRecord } from '@/lib/types';

const WEEKDAYS = ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'];
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export function Advances() {
  const { user, access, hasRole, profile: myProfile } = useAuth();
  const [advances, setAdvances] = useState<(Advance & { profile?: Profile })[]>([]);
  const [installments, setInstallments] = useState<Record<string, AdvanceInstallment[]>>({});
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  // form
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [installmentCount, setInstallmentCount] = useState('1');
  const [selectedDates, setSelectedDates] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [reasonError, setReasonError] = useState(false);

  // overview mini calendar
  const [calMonth, setCalMonth] = useState(new Date());
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [calEntries, setCalEntries] = useState<Record<string, { amount: number; status: string }>>({});
  const [calAttendance, setCalAttendance] = useState<Record<string, AttendanceRecord[]>>({});

  // modal calendar (for daily employees)
  const [modalCalMonth, setModalCalMonth] = useState(new Date());
  const [modalHoveredDate, setModalHoveredDate] = useState<string | null>(null);
  const [modalAttendance, setModalAttendance] = useState<Record<string, AttendanceRecord[]>>({});
  const [modalAdvancedDates, setModalAdvancedDates] = useState<Set<string>>(new Set());
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null);

  const canApprove = access.salary === 'full';
  const isAdmin = hasRole(['owner', 'super_admin', 'admin']);

  const isDailyEmployee = selectedProfile?.employment_type === 'daily' || (!canApprove && myProfile?.employment_type === 'daily');
  const dailyRate = selectedProfile?.base_salary_rate || myProfile?.base_salary_rate || 400;

  const loadData = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('advances').select('*, profile:profiles(id, full_name, employment_type)').order('created_at', { ascending: false }).limit(50);
    if (!canApprove) q = q.eq('user_id', user?.id ?? '');
    const { data } = await q;
    if (data) {
      const advanceList = data as (Advance & { profile?: Profile })[];
      setAdvances(advanceList);

      const instMap: Record<string, AdvanceInstallment[]> = {};
      for (const a of advanceList) {
        const { data: inst } = await supabase.from('advance_installments').select('*').eq('advance_id', a.id).order('installment_number', { ascending: true });
        if (inst) instMap[a.id] = inst as AdvanceInstallment[];
      }
      setInstallments(instMap);

      const entries: Record<string, { amount: number; status: string }> = {};
      for (const insts of Object.values(instMap)) {
        for (const inst of insts) {
          entries[inst.due_date] = { amount: Number(inst.amount), status: inst.is_paid ? 'paid' : inst.status };
        }
      }
      setCalEntries(entries);

      const calYear = calMonth.getFullYear();
      const calMonthIdx = calMonth.getMonth();
      const calStart = `${calYear}-${String(calMonthIdx + 1).padStart(2, '0')}-01`;
      const calEnd = toBangkokDate(new Date(calYear, calMonthIdx + 1, 0));
      const userIds = canApprove
        ? (advanceList.map((a) => a.user_id).filter((v, i, arr) => arr.indexOf(v) === i))
        : [user?.id ?? ''];
      if (userIds.length > 0) {
        const { data: attData } = await supabase
          .from('attendance')
          .select('*')
          .in('user_id', userIds)
          .gte('check_in_at', `${calStart}T00:00:00`)
          .lte('check_in_at', `${calEnd}T23:59:59`);
        if (attData) {
          const attMap: Record<string, AttendanceRecord[]> = {};
          for (const a of attData as AttendanceRecord[]) {
            const dateKey = a.check_in_at ? a.check_in_at.slice(0, 10) : '';
            if (!attMap[dateKey]) attMap[dateKey] = [];
            attMap[dateKey].push(a);
          }
          setCalAttendance(attMap);
        }
      }
    }

    if (canApprove) {
      const { data: prof } = await supabase.from('profiles').select('id, full_name, employment_type, status').eq('status', 'active');
      if (prof) setProfiles(prof as Profile[]);
    }
    setLoading(false);
  }, [user, canApprove, calMonth]);

  useEffect(() => { loadData(); }, [loadData]);

  // Load attendance + already-advanced dates for modal calendar
  const loadModalCalendar = useCallback(async (userId: string) => {
    const calYear = modalCalMonth.getFullYear();
    const calMonthIdx = modalCalMonth.getMonth();
    const calStart = `${calYear}-${String(calMonthIdx + 1).padStart(2, '0')}-01`;
    const calEnd = toBangkokDate(new Date(calYear, calMonthIdx + 1, 0));

    const [attRes, advRes] = await Promise.all([
      supabase.from('attendance').select('*').eq('user_id', userId)
        .gte('check_in_at', `${calStart}T00:00:00`).lte('check_in_at', `${calEnd}T23:59:59`),
      supabase.from('advances').select('date').eq('user_id', userId),
    ]);

    if (attRes.data) {
      const attMap: Record<string, AttendanceRecord[]> = {};
      for (const a of attRes.data as AttendanceRecord[]) {
        const dateKey = a.check_in_at ? a.check_in_at.slice(0, 10) : '';
        if (!attMap[dateKey]) attMap[dateKey] = [];
        attMap[dateKey].push(a);
      }
      setModalAttendance(attMap);
    }

    if (advRes.data) {
      setModalAdvancedDates(new Set(advRes.data.map((a: any) => a.date)));
    }
  }, [modalCalMonth]);

  useEffect(() => {
    if (modalOpen) {
      const userId = canApprove ? selectedUser : user?.id;
      if (userId) loadModalCalendar(userId);
    }
  }, [modalOpen, selectedUser, modalCalMonth, loadModalCalendar, canApprove, user]);

  // Update selectedProfile when user changes
  useEffect(() => {
    if (canApprove) {
      setSelectedProfile(profiles.find((p) => p.id === selectedUser) ?? null);
    } else {
      setSelectedProfile(myProfile ?? null);
    }
  }, [selectedUser, profiles, canApprove, myProfile]);

  const submitAdvance = async () => {
    if (!user) return;
    if (!reason.trim()) { setReasonError(true); return; }

    const targetUserId = canApprove ? selectedUser : user.id;
    if (!targetUserId) return;

    const inst = parseInt(installmentCount) || 1;
    const isAdminCreated = isAdmin && selectedUser !== user.id;

    if (isDailyEmployee) {
      if (selectedDates.size === 0) return;
      setSaving(true);
      const datesToInsert = Array.from(selectedDates).sort();
      const advancesToInsert = datesToInsert.map((d) => ({
        user_id: targetUserId,
        amount: dailyRate,
        date: d,
        reason: reason.trim(),
        installment_count: inst,
        status: isAdminCreated ? 'approved' : 'pending',
        approved_by: isAdminCreated ? user.id : null,
        approved_at: isAdminCreated ? new Date().toISOString() : null,
      }));
      const { data: insertedData, error: insertError } = await supabase.from('advances').insert(advancesToInsert).select('*');
      if (!insertError && insertedData) {
        const allInstallments: any[] = [];
        for (const adv of insertedData as Advance[]) {
          const perInstallment = Math.round((dailyRate / inst) * 100) / 100;
          for (let i = 1; i <= inst; i++) {
            const dueDate = new Date();
            dueDate.setMonth(dueDate.getMonth() + i);
            allInstallments.push({
              advance_id: adv.id,
              user_id: targetUserId,
              installment_number: i,
              amount: perInstallment,
              due_date: toBangkokDate(dueDate),
              status: 'pending',
              is_paid: false,
            });
          }
        }
        await supabase.from('advance_installments').insert(allInstallments);
      }
      setSaving(false);
      if (!insertError) {
        setModalOpen(false);
        setAmount(''); setReason(''); setInstallmentCount('1'); setReasonError(false);
        setSelectedDates(new Set());
        loadData();
      }
      return;
    }

    if (!amount) return;
    const amt = parseFloat(amount);
    setSaving(true);

    const { data, error } = await supabase.from('advances').insert({
      user_id: targetUserId,
      amount: amt,
      date: toBangkokDate(new Date()),
      reason: reason.trim(),
      installment_count: inst,
      status: isAdminCreated ? 'approved' : 'pending',
      approved_by: isAdminCreated ? user.id : null,
      approved_at: isAdminCreated ? new Date().toISOString() : null,
    }).select('*').single();

    if (!error && data) {
      const newInstallments = [];
      const perInstallment = Math.round((amt / inst) * 100) / 100;
      for (let i = 1; i <= inst; i++) {
        const dueDate = new Date();
        dueDate.setMonth(dueDate.getMonth() + i);
        newInstallments.push({
          advance_id: (data as Advance).id,
          user_id: targetUserId,
          installment_number: i,
          amount: perInstallment,
          due_date: toBangkokDate(dueDate),
          status: 'pending',
          is_paid: false,
        });
      }
      await supabase.from('advance_installments').insert(newInstallments);

      setModalOpen(false);
      setAmount(''); setReason(''); setInstallmentCount('1'); setReasonError(false);
      setSelectedDates(new Set());
      loadData();
    }
    setSaving(false);
  };

  const approve = async (id: string) => {
    await supabase.from('advances').update({
      status: 'approved',
      approved_by: user?.id,
      approved_at: new Date().toISOString(),
    }).eq('id', id);
    loadData();
  };

  const reject = async (id: string) => {
    await supabase.from('advances').update({ status: 'rejected' }).eq('id', id);
    loadData();
  };

  const remove = async (id: string) => {
    if (!confirm('ลบคำขอเบิกนี้?')) return;
    await supabase.from('advances').delete().eq('id', id);
    loadData();
  };

  const markInstallmentPaid = async (instId: string, undo = false) => {
    if (!user) return;
    if (undo) {
      await supabase.from('advance_installments').update({
        is_paid: false,
        paid_undo_by: user.id,
        paid_undo_at: new Date().toISOString(),
      }).eq('id', instId);
    } else {
      await supabase.from('advance_installments').update({
        is_paid: true,
        paid_by: user.id,
        paid_at: new Date().toISOString(),
      }).eq('id', instId);
    }
    loadData();
  };

  const statusTone = (s: string) => s === 'approved' ? 'success' : s === 'rejected' ? 'error' : s === 'paid' ? 'neutral' : 'warning';
  const statusLabel = (s: string) => s === 'approved' ? 'อนุมัติ' : s === 'rejected' ? 'ปฏิเสธ' : s === 'paid' ? 'จ่ายแล้ว' : 'รออนุมัติ';

  // Overview mini calendar
  const calYear = calMonth.getFullYear();
  const calMonthIdx = calMonth.getMonth();
  const daysInCal = new Date(calYear, calMonthIdx + 1, 0).getDate();
  const firstOffset = new Date(calYear, calMonthIdx, 1).getDay();

  const calCells: (number | null)[] = [];
  for (let i = 0; i < firstOffset; i++) calCells.push(null);
  for (let d = 1; d <= daysInCal; d++) calCells.push(d);

  // Modal calendar
  const mCalYear = modalCalMonth.getFullYear();
  const mCalMonthIdx = modalCalMonth.getMonth();
  const mDaysInCal = new Date(mCalYear, mCalMonthIdx + 1, 0).getDate();
  const mFirstOffset = new Date(mCalYear, mCalMonthIdx, 1).getDay();

  const mCalCells: (number | null)[] = [];
  for (let i = 0; i < mFirstOffset; i++) mCalCells.push(null);
  for (let d = 1; d <= mDaysInCal; d++) mCalCells.push(d);

  const computeDailyWage = (a: AttendanceRecord): number => {
    const workHrs = a.work_hours
      ? Number(a.work_hours)
      : a.check_out_at
        ? Math.max(0, (new Date(a.check_out_at).getTime() - new Date(a.check_in_at!).getTime()) / 3600000)
        : 8;
    const proportional = Math.min(1, workHrs / 8);
    return Math.round(dailyRate * proportional);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-display text-lg text-primary-900">เบิกล่วงหน้า</h3>
          <p className="text-xs text-surface-500">คำขอเบิกเงินล่วงหน้าและค่างวดผ่อน</p>
        </div>
        <Button onClick={() => { setModalOpen(true); setModalCalMonth(new Date()); }} leftIcon={<Plus className="h-4 w-4" />}>เบิกใหม่</Button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="รายวัน"
          value={`฿${advances.filter((a) => a.profile?.employment_type === 'daily').reduce((s, a) => s + Number(a.amount), 0).toLocaleString('th-TH')}`}
          hint={`${advances.filter((a) => a.profile?.employment_type === 'daily').length} คำขอ`}
          icon={<Clock className="h-5 w-5" />}
          animate
        />
        <StatCard
          label="ประจำ"
          value={`฿${advances.filter((a) => a.profile?.employment_type !== 'daily').reduce((s, a) => s + Number(a.amount), 0).toLocaleString('th-TH')}`}
          hint={`${advances.filter((a) => a.profile?.employment_type !== 'daily').length} คำขอ`}
          icon={<Wallet className="h-5 w-5" />}
          animate
        />
        <StatCard
          label="รอหักงวด"
          value={String(Object.values(installments).flat().filter((i) => !i.is_paid && i.status === 'pending').length)}
          hint="งวดที่ยังไม่ถูกหัก"
          icon={<HandCoins className="h-5 w-5" />}
          variant="dark"
          animate
        />
      </div>

      {/* Overview mini calendar */}
      <Card animate>
        <CardBody>
          <div className="mb-3 flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-surface-400">
              <Calendar className="h-3 w-3" /> ปฏิทินงวดเบิก
            </h4>
            <div className="flex items-center gap-1">
              <button onClick={() => setCalMonth(new Date(calYear, calMonthIdx - 1, 1))} className="rounded-pill p-1 text-surface-400 hover:bg-surface-100">
                <ChevronDown className="h-3.5 w-3.5 rotate-90" />
              </button>
              <span className="text-xs font-medium text-surface-600">{MONTHS[calMonthIdx]} {calYear + 543}</span>
              <button onClick={() => setCalMonth(new Date(calYear, calMonthIdx + 1, 1))} className="rounded-pill p-1 text-surface-400 hover:bg-surface-100">
                <ChevronUp className="h-3.5 w-3.5 rotate-90" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAYS.map((d, i) => (
              <div key={i} className="py-1 text-center font-mono text-[9px] text-surface-400">{d}</div>
            ))}
            {calCells.map((d, i) => {
              if (d === null) return <div key={i} className="min-h-[48px]" />;
              const dateStr = `${calYear}-${String(calMonthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
              const entry = calEntries[dateStr];
              const atts = calAttendance[dateStr] ?? [];
              const presentCount = atts.filter((a) => a.check_in_at && a.status !== 'leave' && a.status !== 'absent' && a.status !== 'holiday').length;
              const lateCount = atts.filter((a) => a.is_late).length;
              return (
                <div
                  key={i}
                  className="relative min-h-[48px] rounded-lg p-1 transition hover:bg-surface-soft"
                  onMouseEnter={() => setHoveredDate(dateStr)}
                  onMouseLeave={() => setHoveredDate(null)}
                >
                  <span className={`font-mono text-[10px] ${entry || atts.length > 0 ? 'font-bold text-primary-700' : 'text-surface-400'}`}>{d}</span>
                  <div className="mt-0.5 flex flex-col gap-0.5">
                    {entry && (
                      <span className={`h-1.5 w-1.5 rounded-full ${entry.status === 'paid' ? 'bg-success-500' : 'bg-warning-500'}`} />
                    )}
                    {atts.length > 0 && (
                      <span className="h-1.5 w-1.5 rounded-full bg-primary-500" />
                    )}
                  </div>
                  {hoveredDate === dateStr && (entry || atts.length > 0) && (
                    <div className="absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-pill bg-primary-900 px-2 py-1 text-[10px] text-primary-50 shadow-lg">
                      {entry && <div>งวด: ฿{entry.amount.toLocaleString('th-TH')} · {entry.status === 'paid' ? 'จ่ายแล้ว' : 'รอหัก'}</div>}
                      {atts.length > 0 && <div>เข้างาน {presentCount} คน{lateCount > 0 ? ` · สาย ${lateCount}` : ''}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex items-center gap-4 text-[10px] text-surface-400">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-warning-500" /> งวดรอหัก</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-success-500" /> งวดจ่ายแล้ว</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary-500" /> มีคนเข้างาน</span>
          </div>
        </CardBody>
      </Card>

      {loading ? (
        <p className="py-8 text-center text-sm text-surface-400">กำลังโหลด...</p>
      ) : advances.length === 0 ? (
        <Card><EmptyState icon={<Plus className="h-6 w-6" />} title="ยังไม่มีคำขอเบิก" /></Card>
      ) : (
        <div className="space-y-2">
          {advances.map((a) => {
            const insts = installments[a.id] ?? [];
            const isExpanded = expanded === a.id;
            return (
              <Card key={a.id} animate>
                <CardBody>
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        {canApprove && <span className="text-sm font-medium text-primary-900">{a.profile?.full_name ?? '—'}</span>}
                        <span className="font-display text-lg text-primary-900">฿{Number(a.amount).toLocaleString('th-TH')}</span>
                        <Badge tone={statusTone(a.status)} dot>{statusLabel(a.status)}</Badge>
                      </div>
                      <p className="mt-1 font-mono text-xs text-surface-500">
                        {new Date(a.date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })} · {a.installment_count} งวด
                      </p>
                      {a.reason && <p className="mt-0.5 text-xs text-surface-500">{a.reason}</p>}
                    </div>
                    <div className="flex gap-2">
                      {canApprove && a.status === 'pending' && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => approve(a.id)} leftIcon={<Check className="h-3.5 w-3.5" />}>อนุมัติ</Button>
                          <Button size="sm" variant="danger" onClick={() => reject(a.id)} leftIcon={<X className="h-3.5 w-3.5" />}>ปฏิเสธ</Button>
                        </>
                      )}
                      {canApprove && (a.status === 'pending' || isAdmin) && (
                        <button onClick={() => remove(a.id)} className="rounded-pill p-2 text-surface-400 hover:bg-error-50 hover:text-error-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {insts.length > 0 && (
                        <button onClick={() => setExpanded(isExpanded ? null : a.id)} className="rounded-pill p-1.5 text-surface-400 hover:bg-surface-100">
                          {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && insts.length > 0 && (
                    <div className="mt-4 space-y-1 border-t border-surface-100 pt-3">
                      {insts.map((inst) => (
                        <div key={inst.id} className="flex items-center justify-between rounded-pill bg-surface-soft px-3 py-2">
                          <span className="font-mono text-xs text-surface-500">งวดที่ {inst.installment_number}</span>
                          <span className="font-mono text-xs text-surface-500">
                            ครบ {new Date(inst.due_date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                          </span>
                          <span className="font-mono text-sm">฿{Number(inst.amount).toLocaleString('th-TH')}</span>
                          <div className="flex items-center gap-2">
                            {inst.is_paid ? (
                              <>
                                <Badge tone="success" dot>จ่ายแล้ว</Badge>
                                {canApprove && (
                                  <button onClick={() => markInstallmentPaid(inst.id, true)} className="text-xs text-surface-400 hover:text-warning-600">
                                    เลิกทำเครื่องหมาย
                                  </button>
                                )}
                              </>
                            ) : (
                              <>
                                <Badge tone={inst.status === 'deducted' ? 'info' : 'neutral'} dot>
                                  {inst.status === 'deducted' ? 'หักแล้ว' : 'รอหัก'}
                                </Badge>
                                {canApprove && (
                                  <button onClick={() => markInstallmentPaid(inst.id, false)} className="flex items-center gap-0.5 text-xs text-surface-400 hover:text-success-600">
                                    <HandCoins className="h-3 w-3" /> ทำเครื่องหมายจ่าย
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create modal */}
      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setReasonError(false); }}
        title="เบิกล่วงหน้า"
        size={isDailyEmployee ? 'lg' : 'md'}
        footer={
          <>
            <Button variant="tertiary" onClick={() => { setModalOpen(false); setReasonError(false); }}>ยกเลิก</Button>
            <Button onClick={submitAdvance} loading={saving}>บันทึก</Button>
          </>
        }
      >
        <div className="space-y-4">
          {canApprove && (
            <div>
              <label className="label-mono">พนักงาน</label>
              <select
                value={selectedUser ?? ''}
                onChange={(e) => { setSelectedUser(e.target.value || null); setModalCalMonth(new Date()); }}
                className="input-field mt-1"
              >
                <option value="">เลือกพนักงาน...</option>
                {profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name} ({p.employment_type === 'daily' ? 'รายวัน' : 'ประจำ'})</option>)}
              </select>
            </div>
          )}

          {isDailyEmployee ? (
            <>
              {/* Daily employee: calendar view */}
              <div className="rounded-card bg-success-50/50 border border-success-100 p-3">
                <div className="flex items-start gap-2">
                  <Info className="h-4 w-4 shrink-0 text-success-600 mt-0.5" />
                  <p className="text-xs text-surface-600">
                    พนักงานรายวัน: วันที่มีการเช็คอินจะถูกไฮไลต์สีเขียว <br />
                     hover เพื่อดูรายละเอียดเวลาและค่าจ้าง วันที่เบิกแล้วจะเป็นสีเทา กดเบิกซ้ำไม่ได้
                  </p>
                </div>
              </div>

              <div className="rounded-card border border-surface-100 p-3">
                <div className="mb-3 flex items-center justify-between">
                  <h4 className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-surface-400">
                    <Calendar className="h-3 w-3" /> ปฏิทินเข้างาน
                  </h4>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setModalCalMonth(new Date(mCalYear, mCalMonthIdx - 1, 1))} className="rounded-pill p-1 text-surface-400 hover:bg-surface-100">
                      <ChevronDown className="h-3.5 w-3.5 rotate-90" />
                    </button>
                    <span className="text-xs font-medium text-surface-600">{MONTHS[mCalMonthIdx]} {mCalYear + 543}</span>
                    <button onClick={() => setModalCalMonth(new Date(mCalYear, mCalMonthIdx + 1, 1))} className="rounded-pill p-1 text-surface-400 hover:bg-surface-100">
                      <ChevronUp className="h-3.5 w-3.5 rotate-90" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAYS.map((d, i) => (
                    <div key={i} className="py-1 text-center font-mono text-[9px] text-surface-400">{d}</div>
                  ))}
                  {mCalCells.map((d, i) => {
                    if (d === null) return <div key={i} className="min-h-[56px]" />;
                    const dateStr = `${mCalYear}-${String(mCalMonthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                    const atts = modalAttendance[dateStr] ?? [];
                    const hasAttendance = atts.length > 0 && atts.some((a) => a.check_in_at && a.status !== 'leave' && a.status !== 'absent' && a.status !== 'holiday');
                    const alreadyAdvanced = modalAdvancedDates.has(dateStr);
                    const isSelected = selectedDates.has(dateStr);
                    return (
                      <div
                        key={i}
                        className={`relative min-h-[56px] rounded-lg p-1 transition cursor-pointer border ${
                          isSelected ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-300'
                          : alreadyAdvanced ? 'border-transparent bg-surface-100 opacity-50 cursor-not-allowed'
                          : hasAttendance ? 'border-success-200 bg-success-50 hover:bg-success-100'
                          : 'border-transparent hover:bg-surface-soft'
                        }`}
                        onMouseEnter={() => setModalHoveredDate(dateStr)}
                        onMouseLeave={() => setModalHoveredDate(null)}
                        onClick={() => {
                        if (alreadyAdvanced) return;
                        const next = new Set(selectedDates);
                        if (next.has(dateStr)) next.delete(dateStr);
                        else next.add(dateStr);
                        setSelectedDates(next);
                      }}
                      >
                        <span className={`font-mono text-[10px] ${
                          isSelected ? 'font-bold text-primary-700'
                          : alreadyAdvanced ? 'text-surface-400'
                          : hasAttendance ? 'font-bold text-success-700'
                          : 'text-surface-400'
                        }`}>{d}</span>
                        {hasAttendance && !alreadyAdvanced && (
                          <span className="absolute bottom-1 left-1 h-1.5 w-1.5 rounded-full bg-success-500" />
                        )}
                        {alreadyAdvanced && (
                          <span className="absolute bottom-1 left-1 h-1.5 w-1.5 rounded-full bg-surface-400" />
                        )}
                        {modalHoveredDate === dateStr && hasAttendance && (
                          <div className="absolute bottom-full left-1/2 z-20 mb-1 -translate-x-1/2 whitespace-nowrap rounded-lg bg-primary-900 px-3 py-2 text-[10px] text-primary-50 shadow-xl">
                            {atts.map((a, idx) => {
                              const wage = computeDailyWage(a);
                              return (
                                <div key={idx} className="space-y-0.5">
                                  <div className="font-medium">{dateStr.slice(8)}/{MONTHS[parseInt(dateStr.slice(5, 7)) - 1]}</div>
                                  <div>เข้า: {formatBangkokTime(a.check_in_at)} · ออก: {formatBangkokTime(a.check_out_at)}</div>
                                  <div>ค่าจ้างเต็มวัน: ฿{dailyRate.toLocaleString('th-TH')}</div>
                                  <div className="text-success-300">ยอดรับ: ฿{wage.toLocaleString('th-TH')}</div>
                                  {a.is_late && <div className="text-warning-300">สาย {formatDuration(a.late_minutes)}</div>}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex items-center gap-4 text-[10px] text-surface-400">
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-success-500" /> เข้างาน</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-surface-400" /> เบิกแล้ว</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary-500" /> วันที่เลือก</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-mono">วันที่เบิก ({selectedDates.size} วัน)</label>
                  <div className="input-field mt-1 min-h-[44px] bg-surface-50">
                    {selectedDates.size === 0 ? (
                      <span className="text-sm text-surface-400">กดเลือกวันในปฏิทินด้านบน</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {Array.from(selectedDates).sort().map((d) => (
                          <span key={d} className="inline-flex items-center gap-1 rounded-pill bg-primary-100 px-2 py-0.5 text-xs text-primary-700">
                            {d.slice(8)}/{d.slice(5, 7)}
                            <button onClick={() => {
                              const next = new Set(selectedDates);
                              next.delete(d);
                              setSelectedDates(next);
                            }} className="text-primary-400 hover:text-error-500">
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div>
                  <label className="label-mono">ยอดเบิกรวม (อัตโนมัติ)</label>
                  <div className="input-field mt-1 bg-surface-50 font-display text-lg text-primary-900">
                    ฿{(dailyRate * selectedDates.size).toLocaleString('th-TH')}
                    {selectedDates.size > 0 && (
                      <span className="ml-2 text-xs font-normal text-surface-500">฿{dailyRate.toLocaleString('th-TH')} × {selectedDates.size} วัน</span>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="label-mono">จำนวนงวด</label>
                <input type="number" value={installmentCount} onChange={(e) => setInstallmentCount(e.target.value)} className="input-field mt-1" min="1" />
              </div>
            </>
          ) : (
            <>
              {/* Monthly employee: original form */}
              <div>
                <label className="label-mono">จำนวนเงิน</label>
                <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field mt-1" placeholder="0.00" />
              </div>

              <div>
                <label className="label-mono">จำนวนงวด</label>
                <input type="number" value={installmentCount} onChange={(e) => setInstallmentCount(e.target.value)} className="input-field mt-1" min="1" />
              </div>
            </>
          )}

          <div>
            <label className="label-mono">เหตุผล/หมายเหตุ <span className="text-error-500">*</span></label>
            <textarea
              value={reason}
              onChange={(e) => { setReason(e.target.value); if (e.target.value.trim()) setReasonError(false); }}
              rows={2}
              className={`input-field mt-1 resize-none ${reasonError ? 'border-error-400' : ''}`}
              placeholder="ระบุเหตุผล (จำเป็นต้องระบุ)"
            />
            {reasonError && <p className="mt-1 text-xs text-error-500">กรุณาระบุเหตุผล</p>}
          </div>
        </div>
      </Modal>
    </div>
  );
}
