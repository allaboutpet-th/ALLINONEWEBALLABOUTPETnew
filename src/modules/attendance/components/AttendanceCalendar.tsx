import { useState, useEffect, useCallback, useMemo } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays, XCircle, Filter, Star } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, Modal } from '@/components/ui';
import type { AttendanceRecord, Profile, Shift, Branch, Holiday } from '@/lib/types';
import { bangkokToday, toBangkokDate, formatBangkokTime } from '@/lib/timezone';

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
const MAX_VISIBLE_PER_DAY = 3;

function formatThaiFullDate(dateString: string) {
  const d = new Date(`${dateString}T00:00:00+07:00`);
  const weekday = d.toLocaleDateString('th-TH', { weekday: 'long' });
  const day = d.toLocaleDateString('th-TH', { day: 'numeric' });
  const month = d.toLocaleDateString('th-TH', { month: 'long' });
  const year = d.toLocaleDateString('th-TH', { year: 'numeric' });
  return `${weekday}ที่ ${day} ${month} ${year}`;
}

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
  const [hoveredCell, setHoveredCell] = useState<string | null>(null);
  const [dayDetailDate, setDayDetailDate] = useState<string | null>(null);
  const [filterShiftId, setFilterShiftId] = useState<string | null>(null);
  const [filterBranchId, setFilterBranchId] = useState<string | null>(null);
  const [usualShiftMap, setUsualShiftMap] = useState<Record<string, string>>({});
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});

  const isPrivileged = hasRole(['owner', 'super_admin']) || access.attendance === 'full';

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const loadData = useCallback(async () => {
    setLoading(true);
    const monthStartStr = toBangkokDate(new Date(year, month, 1));
    const monthEndStr = toBangkokDate(new Date(year, month + 1, 0));
    const monthStart = `${monthStartStr}T00:00:00+07:00`;
    const monthEnd = `${monthEndStr}T23:59:59+07:00`;

    let attQuery = supabase.from('attendance').select('*').gte('check_in_at', monthStart).lte('check_in_at', monthEnd);
    let profQuery = supabase.from('profiles').select('id, full_name').eq('status', 'active');
    let shiftQuery = supabase.from('shifts').select('*').eq('is_active', true);

    if (activeBranch) {
      attQuery = attQuery.eq('branch_id', activeBranch.id);
      shiftQuery = shiftQuery.eq('branch_id', activeBranch.id);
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
      supabase.from('holidays').select('*').eq('is_active', true).gte('date', toBangkokDate(new Date(year, month, 1))).lte('date', toBangkokDate(new Date(year, month + 1, 0))),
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
  }, [year, month, activeBranch, isPrivileged, profile]);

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

  const daysInMonth = useMemo(() => {
    const first = new Date(year, month, 1);
    const last = new Date(year, month + 1, 0);
    const offset = first.getDay();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= last.getDate(); d++) cells.push(new Date(year, month, d));
    return cells;
  }, [year, month]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (filterShiftId && r.shift_id !== filterShiftId) return false;
      if (filterBranchId && r.branch_id !== filterBranchId) return false;
      return true;
    });
  }, [records, filterShiftId, filterBranchId]);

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
      if (activeBranch && h.branch_id && h.branch_id !== activeBranch.id) continue;
      map.set(h.date, h);
    }
    return map;
  }, [holidays, activeBranch]);

  const todayStr = bangkokToday();

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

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

  const selectedProfile = profiles.find((p) => p.id === selectedUserId);
  const selectedShift = shifts.find((s) => s.id === assignShiftId);

  const hoveredRecords = hoveredCell ? (recordsByDate.get(hoveredCell) ?? []) : [];
  const visibleDates = Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => new Date(year, month, i + 1));
  const visibleDayRecords = visibleDates
    .map((date) => ({
      date,
      dateStr: toBangkokDate(date),
      records: (recordsByDate.get(toBangkokDate(date)) ?? []).slice().sort((a, b) => {
        const aName = profileById.get(a.user_id)?.full_name ?? '';
        const bName = profileById.get(b.user_id)?.full_name ?? '';
        return aName.localeCompare(bName);
      }),
    }))
    .filter(({ records }) => records.length > 0 || holidaysByDate.has(toBangkokDate(new Date(year, month, 1))));

  const toggleDayExpanded = (dateStr: string) => {
    setExpandedDays((prev) => ({ ...prev, [dateStr]: !prev[dateStr] }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-center gap-2 sm:gap-3">
          <button onClick={prevMonth} className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-surface-600 shadow-sm ring-1 ring-surface-200 transition-all duration-200 hover:bg-primary-50 hover:text-primary-700 hover:ring-primary-200">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="rounded-full bg-white px-4 py-2.5 shadow-sm ring-1 ring-surface-200 sm:px-5">
            <h3 className="text-base font-semibold text-primary-900 sm:text-lg" style={{ letterSpacing: '-0.02em' }}>
              {MONTHS[month]} {year + 543}
            </h3>
          </div>
          <button onClick={nextMonth} className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-surface-600 shadow-sm ring-1 ring-surface-200 transition-all duration-200 hover:bg-primary-50 hover:text-primary-700 hover:ring-primary-200">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center justify-center gap-2 sm:justify-end">
          {activeBranch ? (
            <Badge tone="info" dot>{activeBranch.name}</Badge>
          ) : (
            <Badge tone="neutral" dot>ทุกสาขา</Badge>
          )}
          <Button size="sm" variant="secondary" onClick={openManualAdd} leftIcon={<span className="text-sm leading-none">＋</span>}>
            เพิ่มบันทึก
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setCurrentDate(new Date())} leftIcon={<CalendarDays className="h-3.5 w-3.5" />}>
            วันนี้
          </Button>
        </div>
      </div>

      {/* Filter bar + Legend */}
      <div className="flex flex-col gap-3 rounded-2xl bg-white px-3 py-3 shadow-sm ring-1 ring-surface-200 sm:px-4">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="flex items-center gap-1 text-[10px] font-medium text-surface-500 sm:text-xs"><Filter className="h-3 w-3" /> ตัวกรอง:</span>
          {!activeBranch && allBranches.length > 1 && (
            <select value={filterBranchId ?? ''} onChange={(e) => setFilterBranchId(e.target.value || null)} className='rounded-full border border-surface-200 bg-white px-2 py-1 text-[10px] text-surface-600 sm:text-xs'>
              <option value=''>ทุกสาขา</option>
              {allBranches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          {shifts.length > 1 && (
            <select value={filterShiftId ?? ''} onChange={(e) => setFilterShiftId(e.target.value || null)} className='rounded-full border border-surface-200 bg-white px-2 py-1 text-[10px] text-surface-600 sm:text-xs'>
              <option value=''>ทุกกะ</option>
              {shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {(filterShiftId || filterBranchId) && (
            <button onClick={() => { setFilterShiftId(null); setFilterBranchId(null); }} className='text-[10px] text-primary-600 hover:text-primary-800 sm:text-xs'>ล้างตัวกรอง</button>
          )}
        </div>
        <div className='flex flex-wrap items-center gap-2 sm:gap-3'>
          <span className="text-[10px] font-medium text-surface-500 sm:text-xs">สถานะ:</span>
          {Object.entries(STATUS_COLORS).map(([key, val]) => (
            <div key={key} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full sm:h-3 sm:w-3" style={{ background: val.bg, border: `1px solid ${val.text}22` }} />
              <span className="text-[10px] text-surface-600 sm:text-xs">{val.label}</span>
            </div>
          ))}
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full sm:h-3 sm:w-3" style={{ background: '#FEE2E2', border: '1px solid #991B1B22' }} />
            <span className="text-[10px] text-surface-600 sm:text-xs">วันหยุด</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Star className="h-2.5 w-2.5 text-primary-500 sm:h-3 sm:w-3" />
            <span className="text-[10px] text-surface-600 sm:text-xs">กะประจำ</span>
          </div>
        </div>
      </div>

      <Card animate>
        <CardBody className="p-2 sm:p-4">
          {loading ? (
            <p className="py-8 text-center text-sm text-surface-400">กำลังโหลด...</p>
          ) : profiles.length === 0 ? (
            <p className="py-8 text-center text-sm text-surface-400">ไม่มีพนักงานในสาขาที่เลือก</p>
          ) : (
            <div className="space-y-3">
              {visibleDayRecords.filter(({ records }) => records.length > 0).length === 0 ? (
                <div className="rounded-2xl border border-dashed border-surface-200 bg-surface-soft/50 p-6 text-center text-sm text-surface-500">
                  ไม่มีข้อมูลเข้างานในเดือนนี้
                </div>
              ) : (
                visibleDayRecords
                  .filter(({ records }) => records.length > 0)
                  .map(({ date, dateStr, records }) => {
                    const isExpanded = !!expandedDays[dateStr];
                    const visibleRecords = isExpanded ? records : records.slice(0, MAX_VISIBLE_PER_DAY);
                    const remaining = records.length - visibleRecords.length;

                    return (
                      <div key={dateStr} className="rounded-2xl border border-surface-200 bg-gradient-to-br from-white to-surface-soft/50 p-3 shadow-sm sm:p-4">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-200 to-yellow-300 font-mono text-[11px] font-bold text-primary-900 shadow-sm">
                              {date.getDate()}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-[10px] font-medium uppercase tracking-[0.08em] text-surface-500 sm:text-xs">{date.toLocaleDateString('th-TH', { weekday: 'long' })}</p>
                              <p className="truncate text-xs font-semibold text-primary-900 sm:text-sm">{formatThaiFullDate(dateStr)}</p>
                            </div>
                          </div>
                          <span className="rounded-full bg-surface-soft px-2 py-1 text-[10px] font-medium text-surface-600 sm:text-xs">
                            {records.length} คน
                          </span>
                        </div>

                        <div className="space-y-2">
                          {visibleRecords.map((rec) => {
                            const emp = profileById.get(rec.user_id);
                            const shift = rec.shift_id ? shifts.find((s) => s.id === rec.shift_id) : null;
                            const isUsual = rec.shift_id && usualShiftMap[rec.user_id] === rec.shift_id;
                            const statusColor = rec.is_late
                              ? STATUS_COLORS.late
                              : rec.status === 'leave'
                                ? STATUS_COLORS.leave
                                : rec.status === 'absent'
                                  ? STATUS_COLORS.absent
                                  : rec.status === 'holiday'
                                    ? STATUS_COLORS.holiday
                                    : STATUS_COLORS.present;
                            const branchDot = rec.branch_id ? getBranchDot(rec.branch_id, branchColorMap) : null;
                            const statusLabel = rec.is_late ? 'สาย' : rec.status === 'leave' ? 'ลา' : rec.status === 'absent' ? 'ขาด' : rec.status === 'holiday' ? 'หยุด' : 'มาตรงเวลา';

                            return (
                              <button
                                key={rec.id}
                                type="button"
                                onClick={() => { if (isPrivileged) openDay(date, rec.user_id); }}
                                className={`w-full rounded-xl border border-surface-200 bg-white p-2.5 text-left shadow-sm transition ${isPrivileged ? 'cursor-pointer hover:bg-primary-50/40' : 'cursor-default'} `}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2">
                                    {branchDot && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: branchDot }} />}
                                    <span className="truncate text-sm font-medium text-primary-900">{emp?.full_name ?? '—'}</span>
                                    {isUsual && <Star className="h-3 w-3 shrink-0 text-primary-500" />}
                                  </div>
                                  <span className="rounded-full px-2 py-0.5 text-[10px] font-medium" style={{ background: statusColor.bg, color: statusColor.text }}>
                                    {statusLabel}
                                  </span>
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-surface-500 sm:text-xs">
                                  {shift && (
                                    <span className="rounded-full bg-surface-soft px-2 py-0.5 text-surface-600">
                                      {shift.name} • {shift.start_time.slice(0,5)}-{shift.end_time.slice(0,5)}
                                    </span>
                                  )}
                                  <span className="font-mono text-surface-600">
                                    {formatBangkokTime(rec.check_in_at)} - {formatBangkokTime(rec.check_out_at)}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {records.length > MAX_VISIBLE_PER_DAY && (
                          <div className="mt-3 flex justify-center">
                            <button
                              type="button"
                              onClick={() => toggleDayExpanded(dateStr)}
                              className="rounded-full border border-primary-200 bg-primary-50 px-3 py-1.5 text-[10px] font-medium text-primary-700 transition hover:bg-primary-100 sm:text-xs"
                            >
                              {isExpanded ? 'ซ่อนคนเพิ่ม' : `ดูคนเพิ่มอีก ${remaining} คน`}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Day detail popup — shows all employees for a day */}
      {dayDetailDate && (() => {
        const dayRecs = (recordsByDate.get(dayDetailDate) ?? []).slice().sort((a, b) => {
          const aName = profileById.get(a.user_id)?.full_name ?? '';
          const bName = profileById.get(b.user_id)?.full_name ?? '';
          return aName.localeCompare(bName);
        });
        const dayHoliday = holidaysByDate.get(dayDetailDate);
        return (
          <Modal
            open
            onClose={() => setDayDetailDate(null)}
            title={`รายชื่อพนักงาน ${dayDetailDate}`}
            subtitle={`${dayRecs.length} คน${dayHoliday ? ` · วันหยุด: ${dayHoliday.name}` : ''}`}
            footer={<Button variant='tertiary' onClick={() => setDayDetailDate(null)}>ปิด</Button>}
          >
            <div className='space-y-1.5 max-h-[60vh] overflow-y-auto'>
              {dayRecs.map((rec) => {
                const emp = profileById.get(rec.user_id);
                const shift = rec.shift_id ? shifts.find((s) => s.id === rec.shift_id) : null;
                const isUsual = rec.shift_id && usualShiftMap[rec.user_id] === rec.shift_id;
                const statusColor = rec.is_late ? STATUS_COLORS.late : rec.status === 'leave' ? STATUS_COLORS.leave : rec.status === 'absent' ? STATUS_COLORS.absent : rec.status === 'holiday' ? STATUS_COLORS.holiday : STATUS_COLORS.present;
                const branchDot = rec.branch_id ? getBranchDot(rec.branch_id, branchColorMap) : null;
                const statusLabel = rec.is_late ? 'สาย' : rec.status === 'leave' ? 'ลา' : rec.status === 'absent' ? 'ขาด' : rec.status === 'holiday' ? 'หยุด' : 'มาตรงเวลา';
                return (
                  <div key={rec.id} onClick={() => { setDayDetailDate(null); openDay(new Date(dayDetailDate + 'T00:00:00+07:00'), rec.user_id); }} className='flex items-center gap-2 rounded-card border border-surface-100 p-2.5 cursor-pointer hover:bg-primary-50/30 transition'>
                    {branchDot && <span className='h-2 w-2 shrink-0 rounded-full' style={{ background: branchDot }} />}
                    <span className='flex-1 text-sm font-medium text-primary-900'>{emp?.full_name ?? '?'}</span>
                    {isUsual && <Star className='h-3 w-3 text-primary-500' />}
                    {shift && <span className='text-xs text-surface-500'>{shift.name} ({shift.start_time.slice(0,5)}-{shift.end_time.slice(0,5)})</span>}
                    <span className='font-mono text-xs text-surface-400'>{formatBangkokTime(rec.check_in_at)}–{formatBangkokTime(rec.check_out_at)}</span>
                    <span className='rounded-pill px-2 py-0.5 text-[10px] font-medium' style={{ background: statusColor.bg, color: statusColor.text }}>{statusLabel}</span>
                  </div>
                );
              })}
            </div>
          </Modal>
        );
      })()}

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
  );
}
