import { useState, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { ChevronLeft, ChevronRight, CalendarDays, XCircle, Star, Plus, PartyPopper, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Modal } from '@/components/ui';
import type { AttendanceRecord, Profile, Shift, Branch, Holiday } from '@/lib/types';
import { bangkokToday, toBangkokDate, formatBangkokTime } from '@/lib/timezone';
import { BranchSelect, isBuddy } from './kit';

const WEEKDAYS = ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'];
const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

const STATUS_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  present: { bg: '#DBEAFE', text: '#1E40AF', label: 'มา' },
  late: { bg: '#FEF3C7', text: '#92400E', label: 'สาย' },
  leave: { bg: '#E0E7FF', text: '#3730A3', label: 'ลา' },
  absent: { bg: '#FEE2E2', text: '#991B1B', label: 'ขาด' },
  holiday: { bg: '#D1FAE5', text: '#166534', label: 'หยุด' },
};

const BRANCH_DOT_COLORS = ['#3D7BF5', '#0EA5E9', '#F97316', '#3FA66B', '#8B5CF6', '#06B6D4'];

// Calendar days are plain Y-M-D strings; noon +07:00 keeps them on the same Bangkok day in any browser time zone.
const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const bkkNoon = (dateStr: string) => new Date(`${dateStr}T12:00:00+07:00`);
const fullThai = (dateStr: string) =>
  bkkNoon(dateStr).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const initial = (name?: string | null) => {
  const n = (name || '?').trim().replace(/^(พี่|น้อง|นางสาว|นาย|นาง|คุณ)\s*/, '') || '?';
  return (n.match(/^[เแโใไ]?.[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]*/u)?.[0] ?? '?').toUpperCase();
};
const statusOf = (rec: AttendanceRecord) =>
  rec.is_late ? 'late' : rec.status === 'leave' || rec.status === 'absent' || rec.status === 'holiday' ? rec.status : 'present';
const STATUS_LABEL: Record<string, string> = { present: 'มาตรงเวลา', late: 'สาย', leave: 'ลา', absent: 'ขาด', holiday: 'หยุด' };

function getBranchDot(branchId: string, branchColorMap: Map<string, number>) {
  const idx = branchColorMap.get(branchId) ?? 0;
  return BRANCH_DOT_COLORS[idx % BRANCH_DOT_COLORS.length];
}

export function AttendanceCalendar() {
  const { activeBranch, branches, hasRole, profile, access } = useAuth();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [allBranches, setAllBranches] = useState<Branch[]>([]);
  const [userBranchMap, setUserBranchMap] = useState<Record<string, string[]>>({});
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [assignShiftId, setAssignShiftId] = useState<string | null>(null);
  const [assignStatus, setAssignStatus] = useState('present');
  const [manualRecordId, setManualRecordId] = useState<string | null>(null);
  const [assignBranchId, setAssignBranchId] = useState<string | null>(null);
  const [manualIn, setManualIn] = useState('');
  const [manualOut, setManualOut] = useState('');
  const [saving, setSaving] = useState(false);
  const [filterShiftId, setFilterShiftId] = useState<string | null>(null);
  const [filterBranchId, setFilterBranchId] = useState<string | null>(activeBranch?.id ?? null);
  const [usualShiftMap] = useState<Record<string, string>>({});
  const [pickedDay, setPickedDay] = useState<string | null>(null);

  const isPrivileged = hasRole(['owner', 'super_admin']) || access.attendance === 'full';

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const loadData = useCallback(async () => {
    setLoading(true);
    const monthStartStr = ymd(year, month, 1);
    const monthEndStr = ymd(year, month, new Date(year, month + 1, 0).getDate());
    const monthStart = `${monthStartStr}T00:00:00+07:00`;
    const monthEnd = `${monthEndStr}T23:59:59+07:00`;

    let attQuery = supabase.from('attendance').select('*').gte('check_in_at', monthStart).lte('check_in_at', monthEnd);
    let profQuery = supabase.from('profiles').select('id, full_name').eq('status', 'active');
    let shiftQuery = supabase.from('shifts').select('*').eq('is_active', true);

    if (filterBranchId) {
      attQuery = attQuery.eq('branch_id', filterBranchId);
      shiftQuery = shiftQuery.eq('branch_id', filterBranchId);
    }

    if (!isPrivileged && profile) {
      profQuery = profQuery.eq('id', profile.id);
      attQuery = attQuery.eq('user_id', profile.id);
    }

    const [att, prof, sh, br, ub, hol] = await Promise.all([
      attQuery,
      profQuery,
      shiftQuery,
      supabase.from('branches').select('*').order('name'),
      supabase.from('user_branches').select('user_id, branch_id'),
      supabase.from('holidays').select('*').eq('is_active', true).gte('date', monthStartStr).lte('date', monthEndStr),
    ]);

    if (att.data) setRecords(att.data as AttendanceRecord[]);
    if (prof.data) setProfiles(prof.data as Profile[]);
    if (sh.data) setShifts(sh.data as Shift[]);
    if (br.data) setAllBranches(br.data as Branch[]);
    if (hol.data) setHolidays(hol.data as Holiday[]);

    if (ub.data) {
      const map: Record<string, string[]> = {};
      for (const ubRow of ub.data as { user_id: string; branch_id: string }[]) {
        if (!map[ubRow.user_id]) map[ubRow.user_id] = [];
        map[ubRow.user_id].push(ubRow.branch_id);
      }
      setUserBranchMap(map);
    }

    setLoading(false);
  }, [year, month, filterBranchId, isPrivileged, profile]);

  useEffect(() => { loadData(); }, [loadData]);

  const branchById = useMemo(() => {
    const map = new Map<string, Branch>();
    for (const b of allBranches.length > 0 ? allBranches : branches) map.set(b.id, b);
    return map;
  }, [allBranches, branches]);

  const branchColorMap = useMemo(() => {
    const map = new Map<string, number>();
    const branchList = allBranches.length > 0 ? allBranches : branches;
    branchList.forEach((b, i) => map.set(b.id, i));
    return map;
  }, [allBranches, branches]);

  const profileById = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const p of profiles) map.set(p.id, p);
    return map;
  }, [profiles]);

  const gridCells = useMemo(() => {
    const offset = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
    const last = new Date(year, month + 1, 0).getDate();
    const cells: (string | null)[] = Array(offset).fill(null);
    for (let d = 1; d <= last; d++) cells.push(ymd(year, month, d));
    while (cells.length % 7) cells.push(null);
    return cells;
  }, [year, month]);

  const buddyIds = useMemo(() => new Set((allBranches.length > 0 ? allBranches : branches).filter(isBuddy).map((b) => b.id)), [allBranches, branches]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (filterShiftId && r.shift_id !== filterShiftId) return false;
      if (filterBranchId && r.branch_id !== filterBranchId) return false;
      if (!filterBranchId && r.branch_id && buddyIds.has(r.branch_id)) return false;
      return true;
    });
  }, [records, filterShiftId, filterBranchId, buddyIds]);

  const recordsByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const r of filteredRecords) {
      if (!r.check_in_at) continue;
      const key = toBangkokDate(new Date(r.check_in_at));
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return map;
  }, [filteredRecords]);

  const holidaysByDate = useMemo(() => {
    const map = new Map<string, Holiday>();
    for (const h of holidays) {
      if (filterBranchId && h.branch_id && h.branch_id !== filterBranchId) continue;
      map.set(h.date, h);
    }
    return map;
  }, [holidays, filterBranchId]);

  const todayStr = bangkokToday();

  const prevMonth = () => { setPickedDay(null); setCurrentDate(new Date(year, month - 1, 1)); };
  const nextMonth = () => { setPickedDay(null); setCurrentDate(new Date(year, month + 1, 1)); };

  const openDay = (date: Date, userId?: string) => {
    const dateStr = toBangkokDate(date);
    setSelectedDate(dateStr);
    setSelectedUserId(userId ?? null);
    setManualIn('');
    setManualOut('');
    setManualRecordId(null);

    const userBranches = userId ? (userBranchMap[userId] ?? []) : [];
    if (activeBranch) {
      setAssignBranchId(activeBranch.id);
    } else if (userBranches.length === 1) {
      setAssignBranchId(userBranches[0]);
    } else {
      setAssignBranchId(null);
    }

    const existing = records.find((r) => r.user_id === userId && r.check_in_at && toBangkokDate(new Date(r.check_in_at)) === dateStr);
    if (existing) {
      setManualRecordId(existing.id);
      setAssignShiftId(existing.shift_id);
      setAssignStatus(existing.status);
      if (existing.check_in_at) {
        setManualIn(formatBangkokTime(existing.check_in_at));
      }
      if (existing.check_out_at) {
        setManualOut(formatBangkokTime(existing.check_out_at));
      }
    } else {
      setAssignShiftId(null);
      setAssignStatus('present');
    }
  };

  const openManualAdd = () => {
    const today = toBangkokDate(new Date());
    setSelectedDate(today);
    setSelectedUserId(null);
    setManualRecordId(null);
    setManualIn('');
    setManualOut('');
    setAssignShiftId(null);
    setAssignStatus('present');
    setAssignBranchId(activeBranch?.id ?? null);
    setSaveError('');
  };

  const [saveError, setSaveError] = useState('');

  const saveAssignment = async () => {
    if (!selectedDate || !selectedUserId) {
      setSaveError('กรุณาเลือกพนักงาน');
      return;
    }
    setSaving(true);
    setSaveError('');
    const existing = records.find((r) => r.user_id === selectedUserId && r.check_in_at && toBangkokDate(new Date(r.check_in_at)) === selectedDate) ?? null;

    const checkInIso = manualIn ? new Date(`${selectedDate}T${manualIn}:00+07:00`).toISOString() : existing?.check_in_at ?? null;
    const checkOutIso = manualOut ? new Date(`${selectedDate}T${manualOut}:00+07:00`).toISOString() : existing?.check_out_at ?? null;
    const workHrs = (checkInIso && checkOutIso)
      ? Math.max(0, (new Date(checkOutIso).getTime() - new Date(checkInIso).getTime()) / 3600000)
      : (existing?.work_hours ?? 0);

    const payload = {
      shift_id: assignShiftId,
      status: assignStatus,
      branch_id: assignBranchId,
      check_in_at: checkInIso,
      check_out_at: checkOutIso,
      work_hours: workHrs,
      is_late: false,
      late_minutes: 0,
      is_early_leave: false,
      early_leave_minutes: 0,
      ot_minutes: 0,
      ...(existing ? { gps_lat_in: existing.gps_lat_in, gps_lng_in: existing.gps_lng_in, gps_lat_out: existing.gps_lat_out, gps_lng_out: existing.gps_lng_out } : {}),
    };

    let error = null;
    if (existing) {
      const res = await supabase.from('attendance').update(payload).eq('id', existing.id);
      error = res.error;
    } else {
      const res = await supabase.from('attendance').insert({ user_id: selectedUserId, ...payload });
      error = res.error;
    }

    if (error) {
      setSaveError(`บันทึกไม่สำเร็จ: ${error.message}`);
    } else {
      setSelectedDate(null);
      setSelectedUserId(null);
      setManualRecordId(null);
      loadData();
    }
    setSaving(false);
  };

  const deleteAssignment = async () => {
    if (!selectedDate || !selectedUserId) return;
    const existing = records.find((r) => r.user_id === selectedUserId && r.check_in_at && toBangkokDate(new Date(r.check_in_at)) === selectedDate);
    if (!existing) return;

    const { error } = await supabase.from('attendance').delete().eq('id', existing.id);
    if (!error) {
      setSelectedDate(null);
      setSelectedUserId(null);
      setManualRecordId(null);
      loadData();
    } else {
      setSaveError(`ลบไม่สำเร็จ: ${error.message}`);
    }
  };

  const availableBranchesForUser = useMemo(() => {
    if (!selectedUserId) return [];
    const userBranchIds = userBranchMap[selectedUserId] ?? [];
    const branchList = allBranches.length > 0 ? allBranches : branches;
    if (userBranchIds.length > 0) return branchList.filter((b) => userBranchIds.includes(b.id));
    return branchList;
  }, [selectedUserId, userBranchMap, allBranches, branches]);

  const availableShiftsForBranch = useMemo(() => {
    if (!assignBranchId) return shifts;
    return shifts.filter((s) => !s.branch_id || s.branch_id === assignBranchId);
  }, [shifts, assignBranchId]);

  const selectedShift = shifts.find((s) => s.id === assignShiftId);

  const sortByName = (list: AttendanceRecord[]) =>
    list.slice().sort((a, b) => (profileById.get(a.user_id)?.full_name ?? '').localeCompare(profileById.get(b.user_id)?.full_name ?? ''));
  const inMonth = todayStr.startsWith(ymd(year, month, 1).slice(0, 8));
  const activeDay = pickedDay ?? (inMonth ? todayStr : ymd(year, month, 1));
  const dayRecs = sortByName(recordsByDate.get(activeDay) ?? []);
  const dayHoliday = holidaysByDate.get(activeDay);
  const monthCount = filteredRecords.filter((r) => r.check_in_at).length;
  const monthLate = filteredRecords.filter((r) => r.is_late).length;

  return (
    <MotionConfig reducedMotion="user">
    <div className="space-y-4 sm:space-y-5">
      {/* Month header */}
      <section className="m-card overflow-hidden">
        <div className="relative flex items-center gap-2 p-3 text-white sm:p-4" style={{ background: 'var(--brand-grad)' }}>
          <span className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-white/10" />
          <button onClick={prevMonth} aria-label="เดือนก่อนหน้า" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15 transition hover:bg-white/25 active:scale-95"><ChevronLeft size={22} /></button>
          <div className="relative min-w-0 flex-1 text-center">
            <p className="text-xs text-white/80">ปฏิทินกะ · {(allBranches.length > 0 ? allBranches : branches).find((b) => b.id === filterBranchId)?.name ?? 'ทุกสาขา'}</p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p key={`${year}-${month}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }} className="truncate text-xl font-bold sm:text-2xl">
                {MONTHS[month]} {year + 543}
              </motion.p>
            </AnimatePresence>
          </div>
          <button onClick={nextMonth} aria-label="เดือนถัดไป" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15 transition hover:bg-white/25 active:scale-95"><ChevronRight size={22} /></button>
        </div>
        <div className="flex flex-wrap items-center gap-2 p-3 sm:p-4">
          <button onClick={() => { setPickedDay(null); setCurrentDate(new Date()); }} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)] transition hover:text-[var(--ink)]">
            <CalendarDays size={16} /> วันนี้
          </button>
          <BranchSelect branches={allBranches.length > 0 ? allBranches : branches} value={filterBranchId ?? ''} onChange={(id) => setFilterBranchId(id || null)} />
          {shifts.length > 1 && (
            <select aria-label="กรองกะ" value={filterShiftId ?? ''} onChange={(e) => setFilterShiftId(e.target.value || null)} className="min-h-[40px] rounded-full bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)] outline-none">
              <option value="">ทุกกะ</option>
              {shifts.map((sh) => <option key={sh.id} value={sh.id}>{sh.name}</option>)}
            </select>
          )}
          {(filterShiftId || filterBranchId) && (
            <button onClick={() => { setFilterShiftId(null); setFilterBranchId(null); }} className="min-h-[40px] px-2 text-sm font-medium text-[var(--link)]">ล้างตัวกรอง</button>
          )}
          <span className="num ml-auto hidden text-sm text-[var(--ink-3)] sm:inline">{monthCount} รายการ · สาย {monthLate}</span>
          {isPrivileged && (
            <button onClick={openManualAdd} className="m-btn inline-flex min-h-[40px] items-center gap-1.5 !rounded-full px-4 text-sm"><Plus size={16} /> เพิ่มบันทึก</button>
          )}
        </div>
      </section>

      {loading ? (
        <div className="m-card h-[420px] animate-pulse" aria-busy="true" aria-label="กำลังโหลด" />
      ) : profiles.length === 0 ? (
        <p className="m-card py-12 text-center text-[var(--ink-3)]">ไม่มีพนักงานในสาขาที่เลือก</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
          {/* Month grid */}
          <section className="m-card p-2 sm:p-4" aria-label="ปฏิทิน">
            <div className="grid grid-cols-7 pb-2 text-center text-xs font-semibold text-[var(--ink-3)] sm:text-sm">
              {WEEKDAYS.map((w, i) => <span key={w} className={i >= 5 ? 'text-[var(--brand)]' : ''}>{w}</span>)}
            </div>
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {gridCells.map((d, i) => {
                if (!d) return <span key={`e${i}`} />;
                const recs = recordsByDate.get(d) ?? [];
                const hol = holidaysByDate.get(d);
                const late = recs.filter((r) => r.is_late).length;
                const isToday = d === todayStr;
                const isActive = d === activeDay;
                return (
                  <motion.button
                    key={d}
                    type="button"
                    onClick={() => setPickedDay(d)}
                    whileTap={{ scale: 0.95 }}
                    aria-pressed={isActive}
                    aria-label={`${fullThai(d)} ${recs.length} คน${hol ? ` วันหยุด ${hol.name}` : ''}`}
                    className={`relative flex min-h-[56px] min-w-0 flex-col items-center overflow-hidden rounded-xl p-1 text-left transition-colors sm:min-h-[96px] sm:items-stretch sm:rounded-2xl sm:p-2 ${
                      isActive ? 'text-white' : hol ? 'bg-red-500/[.06] hover:bg-red-500/10' : 'hover:bg-[var(--bg)]'
                    }`}
                  >
                    {isActive && <motion.span layoutId="cal-active" className="absolute inset-0 rounded-xl shadow-[0_8px_18px_rgb(var(--brand-rgb)/.28)] sm:rounded-2xl" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
                    <span className={`num relative grid h-7 w-7 place-items-center rounded-full text-sm font-bold ${isToday && !isActive ? 'bg-[var(--brand-50)] text-[var(--brand)] ring-2 ring-[var(--brand)]' : ''} ${!isActive && hol ? 'text-[var(--danger)]' : ''}`}>
                      {Number(d.slice(8))}
                    </span>
                    {hol && <span className={`relative mt-0.5 hidden truncate text-[11px] font-medium sm:block ${isActive ? 'text-white/90' : 'text-[var(--danger)]'}`}>{hol.name}</span>}
                    {recs.length > 0 && (
                      <>
                        {/* phone: dots */}
                        <span className="relative mt-1 flex gap-0.5 sm:hidden" aria-hidden>
                          <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-white' : 'bg-[var(--brand)]'}`} />
                          {late > 0 && <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-white/70' : 'bg-[var(--danger)]'}`} />}
                        </span>
                        {/* desktop: avatar stack + count */}
                        <span className="relative mt-auto hidden items-center gap-1.5 pt-1 sm:flex" aria-hidden>
                          <span className="flex -space-x-2">
                            {recs.slice(0, 2).map((r) => (
                              <span key={r.id} className={`grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold ring-2 ${isActive ? 'bg-white/25 text-white ring-transparent' : r.is_late ? 'bg-red-500/15 text-[var(--danger)] ring-[var(--surface)]' : 'bg-[var(--brand-50)] text-[var(--brand)] ring-[var(--surface)]'}`}>
                                {initial(profileById.get(r.user_id)?.full_name)}
                              </span>
                            ))}
                          </span>
                          <span className={`num text-xs font-semibold ${isActive ? 'text-white' : 'text-[var(--ink-2)]'}`}>{recs.length > 2 ? `+${recs.length - 2}` : ''}</span>
                        </span>
                      </>
                    )}
                  </motion.button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-[var(--ink-3)]">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--brand)]" /> มีคนเข้างาน</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--danger)]" /> มีคนสาย</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-red-500/20 ring-1 ring-[var(--danger)]" /> วันหยุด</span>
              <span className="flex items-center gap-1.5"><Star size={12} className="text-[var(--brand)]" /> กะประจำ</span>
            </div>
          </section>

          {/* Day panel */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.section
              key={activeDay}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="m-card overflow-hidden lg:sticky lg:top-[calc(3.5rem+env(safe-area-inset-top)+5.5rem)]"
              aria-live="polite"
            >
              <header className="border-b border-[var(--line)] p-4">
                <p className="text-sm text-[var(--ink-3)]">{activeDay === todayStr ? 'วันนี้' : 'วันที่เลือก'}</p>
                <h3 className="text-lg font-bold text-[var(--ink)]">{fullThai(activeDay)}</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-2)]"><Users size={13} /> {dayRecs.length} คน</span>
                  {dayHoliday && <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-[var(--danger)]"><PartyPopper size={13} /> {dayHoliday.name}</span>}
                </div>
              </header>
              {dayRecs.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-12 text-center">
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-[var(--brand-50)] text-[var(--brand)]"><CalendarDays size={24} /></span>
                  <p className="mt-3 font-semibold text-[var(--ink)]">ยังไม่มีบันทึกวันนี้</p>
                  {isPrivileged && <button onClick={() => { openManualAdd(); setSelectedDate(activeDay); }} className="mt-3 min-h-[44px] px-3 text-sm font-semibold text-[var(--link)]">+ เพิ่มบันทึก</button>}
                </div>
              ) : (
                <ul className="max-h-[60vh] divide-y divide-[var(--line)] overflow-y-auto">
                  {dayRecs.map((rec) => {
                    const emp = profileById.get(rec.user_id);
                    const shift = rec.shift_id ? shifts.find((sh) => sh.id === rec.shift_id) : null;
                    const st = statusOf(rec);
                    const color = STATUS_COLORS[st];
                    const branchDot = rec.branch_id ? getBranchDot(rec.branch_id, branchColorMap) : null;
                    return (
                      <li key={rec.id}>
                        <button
                          type="button"
                          disabled={!isPrivileged}
                          onClick={() => openDay(bkkNoon(activeDay), rec.user_id)}
                          className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition enabled:hover:bg-[var(--bg)]"
                        >
                          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--brand-50)] text-sm font-bold text-[var(--brand)]">
                            {initial(emp?.full_name)}
                            {branchDot && <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-[var(--surface)]" style={{ background: branchDot }} />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate font-semibold text-[var(--ink)]">{emp?.full_name ?? '—'}</span>
                              {rec.shift_id && usualShiftMap[rec.user_id] === rec.shift_id && <Star size={13} className="shrink-0 text-[var(--brand)]" />}
                            </span>
                            <span className="num block truncate text-sm text-[var(--ink-3)]">
                              {rec.check_in_at ? formatBangkokTime(rec.check_in_at) : '--:--'} – {rec.check_out_at ? formatBangkokTime(rec.check_out_at) : '--:--'}{shift ? ` · ${shift.name}` : ''}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: color.bg, color: color.text }}>{STATUS_LABEL[st]}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </motion.section>
          </AnimatePresence>
        </div>
      )}

      {/* Assignment modal */}
      <Modal
        open={!!selectedDate}
        onClose={() => setSelectedDate(null)}
        title={manualRecordId ? 'แก้ไข / ลบบันทึกการเข้างาน' : 'กำหนดกะ/สถานะ'}
        subtitle={selectedDate ? `${selectedDate}` : 'เลือกวันทำงาน'}
        footer={
          <>
            {manualRecordId && (
              <Button variant="danger" onClick={deleteAssignment} loading={saving} className="min-w-[88px]">ลบ</Button>
            )}
            <Button variant="tertiary" onClick={() => { setSelectedDate(null); setSelectedUserId(null); setManualRecordId(null); }} className="min-w-[90px]">ยกเลิก</Button>
            <Button onClick={saveAssignment} loading={saving} className="min-w-[110px]">บันทึก</Button>
          </>
        }
      >
        <div className="space-y-5">
          {saveError && (
            <div className="flex items-center gap-2 rounded-2xl border border-error-200 bg-error-50 px-3 py-2.5 text-sm text-error-700">
              <XCircle className="h-4 w-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          <div className="rounded-2xl border border-surface-200 bg-gradient-to-br from-white to-primary-50/30 p-4 shadow-sm">
            <div className="space-y-4">
              {!selectedUserId && isPrivileged && (
                <div>
                  <label className="label-mono block text-surface-500">พนักงาน</label>
                  <select
                    value={selectedUserId ?? ''}
                    onChange={(e) => {
                      setSelectedUserId(e.target.value || null);
                      setSaveError('');
                    }}
                    className="input-field mt-1.5 h-12 rounded-xl border-surface-200 bg-white/90 text-sm shadow-sm"
                  >
                    <option value="">— เลือกพนักงาน —</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>{p.full_name}</option>
                    ))}
                  </select>
                </div>
              )}

              {availableBranchesForUser.length > 0 && (
                <div>
                  <label className="label-mono block text-surface-500">สาขา</label>
                  <select
                    value={assignBranchId ?? ''}
                    onChange={(e) => setAssignBranchId(e.target.value || null)}
                    className="input-field mt-1.5 h-12 rounded-xl border-surface-200 bg-white/90 text-sm shadow-sm"
                  >
                    <option value="">ไม่ระบุ</option>
                    {availableBranchesForUser.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="label-mono block text-surface-500">กะ</label>
                <select
                  value={assignShiftId ?? ''}
                  onChange={(e) => setAssignShiftId(e.target.value || null)}
                  className="input-field mt-1.5 h-12 rounded-xl border-surface-200 bg-white/90 text-sm shadow-sm"
                >
                  <option value="">ไม่ระบุ</option>
                  {availableShiftsForBranch.map((s) => {
                    const sBranch = s.branch_id ? branchById.get(s.branch_id) : null;
                    return (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.start_time}-{s.end_time}){sBranch ? ` · ${sBranch.name}` : ''}
                      </option>
                    );
                  })}
                </select>
                {selectedShift && (
                  <p className="mt-2 text-xs text-surface-500">เวลาปกติ: {selectedShift.start_time} - {selectedShift.end_time}</p>
                )}
              </div>

              <div>
                <label className="label-mono block text-surface-500">สถานะ</label>
                <select
                  value={assignStatus}
                  onChange={(e) => setAssignStatus(e.target.value)}
                  className="input-field mt-1.5 h-12 rounded-xl border-surface-200 bg-white/90 text-sm shadow-sm"
                >
                  <option value="present">มาทำงาน</option>
                  <option value="leave">ลา</option>
                  <option value="absent">ขาด</option>
                  <option value="holiday">วันหยุด</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="label-mono block text-surface-500">เวลาเข้าจริง</label>
                  <input
                    type="time"
                    value={manualIn}
                    onChange={(e) => setManualIn(e.target.value)}
                    className="input-field mt-1.5 h-12 rounded-xl border-surface-200 bg-white/90 text-sm shadow-sm"
                  />
                </div>
                <div>
                  <label className="label-mono block text-surface-500">เวลาออกจริง</label>
                  <input
                    type="time"
                    value={manualOut}
                    onChange={(e) => setManualOut(e.target.value)}
                    className="input-field mt-1.5 h-12 rounded-xl border-surface-200 bg-white/90 text-sm shadow-sm"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
    </MotionConfig>
  );
}
