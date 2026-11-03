import { useState, useEffect, useCallback, useMemo } from 'react';
import { MapPin, MapPinOff, Fingerprint, LogOut, AlertTriangle, CheckCircle, ShieldCheck, LogOut as LogOutIcon, PenLine, ArrowDown, Wallet, Timer } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { toBangkokDate, formatDuration } from '@/lib/timezone';
import { motion } from 'framer-motion';
import { Button, Badge, Modal, Callout } from '@/components/ui';
import type { Shift, AttendanceRecord, OTRequest } from '@/lib/types';

const LATE_THRESHOLD_MINUTES = 5;
const OT_THRESHOLD_MINUTES = 60;
const LATE_DEDUCTION_PER_5MIN = 10;

interface CheckInProps {
  onRecorded: () => void;
}

export function CheckInOut({ onRecorded }: CheckInProps) {
  const { user, activeBranch, branches, profile } = useAuth();
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [todayRecord, setTodayRecord] = useState<AttendanceRecord | null>(null);
  const [pendingOT, setPendingOT] = useState<OTRequest | null>(null);
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [gpsLat, setGpsLat] = useState<number | null>(null);
  const [, setGpsLng] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [now, setNow] = useState(new Date());
  const [actionLoading, setActionLoading] = useState(false);
  const [liveWorkDuration, setLiveWorkDuration] = useState('00:00:00');
  const [timeRemainingShift, setTimeRemainingShift] = useState('00:00:00');

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Calculate live work duration
  useEffect(() => {
    if (todayRecord?.check_in_at && !todayRecord?.check_out_at) {
      const checkInTime = new Date(todayRecord.check_in_at);
      const duration = now.getTime() - checkInTime.getTime();
      const hours = Math.floor(duration / 3600000);
      const minutes = Math.floor((duration % 3600000) / 60000);
      const seconds = Math.floor((duration % 60000) / 1000);
      setLiveWorkDuration(`${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`);
    }
  }, [now, todayRecord]);

  // Calculate time remaining in shift
  useEffect(() => {
    if (!todayRecord?.check_out_at) {
      const shiftId = todayRecord?.shift_id || selectedShiftId;
      const shift = shifts.find(s => s.id === shiftId);
      if (shift) {
        const [endHours, endMinutes] = shift.end_time.split(':').map(Number);
        const shiftEnd = new Date(now);
        shiftEnd.setHours(endHours, endMinutes, 0, 0);
        
        if (now < shiftEnd) {
          const remaining = shiftEnd.getTime() - now.getTime();
          const hours = Math.floor(remaining / 3600000);
          const minutes = Math.floor((remaining % 3600000) / 60000);
          const seconds = Math.floor((remaining % 60000) / 1000);
          setTimeRemainingShift(`${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`);
        } else {
          setTimeRemainingShift('00:00:00');
        }
      }
    }
  }, [now, todayRecord, selectedShiftId, shifts]);

  const loadShifts = useCallback(async () => {
    const { data } = await supabase.from('shifts').select('*').eq('is_active', true);
    if (data) setShifts(data as Shift[]);
  }, []);

  const loadToday = useCallback(async () => {
    if (!user) return;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const { data } = await supabase
      .from('attendance')
      .select('*')
      .eq('user_id', user.id)
      .gte('created_at', todayStart.toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) setTodayRecord(data as AttendanceRecord);
  }, [user]);

  useEffect(() => {
    loadShifts();
    loadToday();
  }, [loadShifts, loadToday]);

  useEffect(() => {
    if (activeBranch) setSelectedBranchId(activeBranch.id);
  }, [activeBranch]);

  const getGPS = useCallback((): Promise<GeolocationCoordinates> => {
    if (!navigator.geolocation) {
      setGpsError('เบราว์เซอร์ไม่รองรับ GPS');
      return Promise.reject(new Error('เบราว์เซอร์ไม่รองรับ GPS'));
    }
    return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(pos.coords.latitude);
        setGpsLng(pos.coords.longitude);
        setGpsError(null);
        resolve(pos.coords);
      },
      (err) => {
        setGpsError(err.code === err.PERMISSION_DENIED ? 'ไม่ได้อนุญาตตำแหน่ง' : 'หาตำแหน่งไม่ได้');
        reject(err);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    ));
  }, []);

  useEffect(() => {
    getGPS().catch(() => {});
  }, [getGPS]);

  const selectedShift = shifts.find((s) => s.id === selectedShiftId) ?? null;

  const filteredShifts = useMemo(
    () => (selectedBranchId ? shifts.filter((s) => !s.branch_id || s.branch_id === selectedBranchId) : []),
    [shifts, selectedBranchId],
  );

  const autoMatchShift = useCallback((): Shift | null => {
    if (filteredShifts.length === 0) return null;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    let best: Shift | null = null;
    let bestDiff = Infinity;
    for (const s of filteredShifts) {
      const [sh, sm] = s.start_time.split(':').map(Number);
      const shiftStartMin = sh * 60 + sm;
      const diff = Math.abs(nowMin - shiftStartMin);
      if (diff < bestDiff) { bestDiff = diff; best = s; }
    }
    return best;
  }, [filteredShifts, now]);

  const currentShift = selectedShift ?? autoMatchShift();

  const [shiftConfirm, setShiftConfirm] = useState<{ chosen: Shift; usual: Shift } | null>(null);
  const [usualShiftId, setUsualShiftId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    // Admin-set usual shift takes priority
    if (profile?.usual_shift_id) {
      setUsualShiftId(profile.usual_shift_id);
      return;
    }
    // Auto-detect: 3 consecutive same shifts in last 30 days
    const since = new Date();
    since.setDate(since.getDate() - 30);
    supabase
      .from('attendance')
      .select('shift_id, check_in_at')
      .eq('user_id', user.id)
      .not('shift_id', 'is', null)
      .gte('check_in_at', since.toISOString())
      .order('check_in_at', { ascending: false })
      .limit(10)
      .then(({ data }) => {
        if (!data || data.length < 3) return;
        const rows = data as { shift_id: string; check_in_at: string }[];
        let consecutive = 1;
        for (let i = 1; i < rows.length; i++) {
          if (rows[i].shift_id === rows[0].shift_id) consecutive++;
          else break;
        }
        if (consecutive >= 3) {
          setUsualShiftId(rows[0].shift_id);
        }
      });
  }, [user, profile]);

  const isCheckedIn = !!todayRecord?.check_in_at;
  const isCheckedOut = !!todayRecord?.check_out_at;

  useEffect(() => {
    if (usualShiftId && !selectedShiftId && !isCheckedIn && filteredShifts.some((s) => s.id === usualShiftId)) {
      setSelectedShiftId(usualShiftId);
    }
  }, [usualShiftId, selectedShiftId, isCheckedIn, filteredShifts]);

  useEffect(() => {
    if (isCheckedIn || !selectedBranchId) return;
    if (selectedShiftId && !filteredShifts.some((s) => s.id === selectedShiftId)) {
      setSelectedShiftId(null);
    }
  }, [selectedBranchId, filteredShifts, selectedShiftId, isCheckedIn]);

  const computeLateMinutes = (checkInTime: Date, shift: Shift | null): number => {
    if (!shift) return 0;
    const [sh, sm] = shift.start_time.split(':').map(Number);
    const shiftStart = new Date(checkInTime);
    shiftStart.setHours(sh, sm, 0, 0);
    const diff = (checkInTime.getTime() - shiftStart.getTime()) / 60000;
    return diff > LATE_THRESHOLD_MINUTES ? Math.floor(diff) : 0;
  };

  const computeEarlyLeaveMinutes = (checkOutTime: Date, shift: Shift | null): number => {
    if (!shift) return 0;
    const [eh, em] = shift.end_time.split(':').map(Number);
    const shiftEnd = new Date(checkOutTime);
    shiftEnd.setHours(eh, em, 0, 0);
    const diff = (shiftEnd.getTime() - checkOutTime.getTime()) / 60000;
    return diff > LATE_THRESHOLD_MINUTES ? Math.floor(diff) : 0;
  };

  const computeWorkHours = (checkIn: Date, checkOut: Date): number => {
    const diffMs = checkOut.getTime() - checkIn.getTime();
    return Math.floor((diffMs / 3600000) * 100) / 100;
  };

  const computeOTMinutes = (checkOut: Date, shift: Shift | null): number => {
    if (!shift) return 0;
    const [eh, em] = shift.end_time.split(':').map(Number);
    const shiftEnd = new Date(checkOut);
    shiftEnd.setHours(eh, em, 0, 0);
    const diff = (checkOut.getTime() - shiftEnd.getTime()) / 60000;
    return diff > OT_THRESHOLD_MINUTES ? Math.floor(diff) : 0;
  };

  const [noShiftError, setNoShiftError] = useState(false);
  const [earlyCheckOutConfirm, setEarlyCheckOutConfirm] = useState<{ earlyMinutes: number; shiftEndTime: string } | null>(null);
  const [gpsNoticeOpen, setGpsNoticeOpen] = useState(false);
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [manualEntryDate, setManualEntryDate] = useState(() => toBangkokDate(new Date()));
  const [manualEntryTime, setManualEntryTime] = useState(() => getBangkokTimeString(new Date()));
  const [manualEntryConfirmed, setManualEntryConfirmed] = useState(false);

  const openManualEntry = useCallback(() => {
    const now = new Date();
    setManualEntryDate(toBangkokDate(now));
    setManualEntryTime(getBangkokTimeString(now));
    setManualEntryConfirmed(false);
    setManualEntryOpen(true);
  }, []);

  function getBangkokTimeString(date: Date) {
    const formatted = new Intl.DateTimeFormat('th-TH', {
      timeZone: 'Asia/Bangkok',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);

    const [hour, minute] = formatted.split(':');
    return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  }

  useEffect(() => {
    const hasSeenGpsNotice = localStorage.getItem('attendance-gps-notice-seen');
    if (!hasSeenGpsNotice) {
      setGpsNoticeOpen(true);
    }
  }, []);

  const [clockHM, clockS] = (() => {
    const t = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour12: false });
    return [t.slice(0, 5), t.slice(6, 8)];
  })();

  const handleCheckIn = async () => {
    if (!user) return;

    const shiftToUse = selectedShiftId ?? currentShift?.id ?? null;
    if (!shiftToUse) {
      setNoShiftError(true);
      return;
    }
    setNoShiftError(false);

    if (selectedShiftId && usualShiftId && selectedShiftId !== usualShiftId) {
      const chosen = shifts.find((s) => s.id === selectedShiftId);
      const usual = shifts.find((s) => s.id === usualShiftId);
      if (chosen && usual) {
        setShiftConfirm({ chosen, usual });
        return;
      }
    }

    doCheckIn();
  };

  const doCheckIn = async () => {
    setActionLoading(true);
    // GPS is best-effort: staff who deny location can still check in (coords stay null).
    const coordinates = await getGPS().catch(() => null);

    const checkInTime = new Date();
    const shiftToUse = shifts.find((s) => s.id === (selectedShiftId ?? currentShift?.id)) ?? null;
    const lateMin = computeLateMinutes(checkInTime, shiftToUse);

    const { data, error } = await supabase
      .from('attendance')
      .insert({
        user_id: user!.id,
        shift_id: selectedShiftId ?? currentShift?.id ?? null,
        branch_id: selectedBranchId,
        check_in_at: checkInTime.toISOString(),
        gps_lat_in: coordinates?.latitude ?? null,
        gps_lng_in: coordinates?.longitude ?? null,
        is_late: lateMin > 0,
        late_minutes: lateMin,
        status: 'present',
      })
      .select('*')
      .single();

    if (!error && data) {
      const rec = data as AttendanceRecord;
      setTodayRecord(rec);
      if (rec.shift_id) setSelectedShiftId(rec.shift_id);
      onRecorded();
    }
    setActionLoading(false);
  };

  const handleCheckOut = async () => {
    if (!todayRecord) return;

    const checkOutTime = new Date();
    const shiftForRecord = shifts.find((s) => s.id === (todayRecord.shift_id ?? selectedShiftId)) ?? null;

    if (shiftForRecord) {
      const [eh, em] = shiftForRecord.end_time.split(':').map(Number);
      const shiftEnd = new Date(checkOutTime);
      shiftEnd.setHours(eh, em, 0, 0);

      if (checkOutTime < shiftEnd) {
        const earlyMinutes = Math.max(0, Math.floor((shiftEnd.getTime() - checkOutTime.getTime()) / 60000));
        setEarlyCheckOutConfirm({
          earlyMinutes,
          shiftEndTime: shiftForRecord.end_time
        });
        return;
      }
    }

    await doCheckOut();
  };

  const handleManualCheckIn = async () => {
    if (!user || !manualEntryConfirmed) return;

    const effectiveDate = manualEntryDate || toBangkokDate(new Date());
    const effectiveTime = manualEntryTime || new Date().toTimeString().slice(0, 5);
    const shiftToUse = selectedShiftId ?? currentShift?.id ?? null;
    const manualDateTime = new Date(`${effectiveDate}T${effectiveTime}:00+07:00`);
    const lateMin = computeLateMinutes(manualDateTime, shifts.find((s) => s.id === shiftToUse) ?? null);

    const { error } = await supabase
      .from('attendance')
      .insert({
        user_id: user.id,
        shift_id: shiftToUse,
        branch_id: selectedBranchId ?? activeBranch?.id ?? null,
        check_in_at: manualDateTime.toISOString(),
        gps_lat_in: null,
        gps_lng_in: null,
        is_late: lateMin > 0,
        late_minutes: lateMin,
        status: 'present',
      });

    if (!error) {
      setManualEntryOpen(false);
      setManualEntryConfirmed(false);
      setManualEntryDate(toBangkokDate(new Date()));
      setManualEntryTime(new Date().toTimeString().slice(0, 5));
      onRecorded();
      loadToday();
    }
  };

  const doCheckOut = async () => {
    if (!todayRecord) return;
    setActionLoading(true);

    const checkOutTime = new Date();
    const checkInTime = new Date(todayRecord.check_in_at!);
    const workHrs = computeWorkHours(checkInTime, checkOutTime);
    const shiftForRecord = shifts.find((s) => s.id === (todayRecord.shift_id ?? selectedShiftId)) ?? null;
    const earlyLeaveMin = computeEarlyLeaveMinutes(checkOutTime, shiftForRecord);
    const otMin = computeOTMinutes(checkOutTime, shiftForRecord);

    let otRequestId: string | null = null;

    if (otMin > 0) {
      const { data: otData } = await supabase
        .from('ot_requests')
        .insert({
          user_id: user!.id,
          date: toBangkokDate(checkOutTime),
          start_time: shiftForRecord?.end_time ?? '17:00',
          end_time: checkOutTime.toTimeString().slice(0, 5),
          reason: 'OT อัตโนมัติ - ทำงานเกินเวลา',
          status: 'pending',
        })
        .select('*')
        .single();

      if (otData) {
        otRequestId = (otData as OTRequest).id;
        setPendingOT(otData as OTRequest);
      }
    }

    const { error } = await supabase
      .from('attendance')
      .update({
        check_out_at: checkOutTime.toISOString(),
        gps_lat_out: todayRecord.gps_lat_out,
        gps_lng_out: todayRecord.gps_lng_out,
        is_early_leave: earlyLeaveMin > 0,
        early_leave_minutes: earlyLeaveMin,
        work_hours: workHrs,
        ot_minutes: otMin,
        ot_request_id: otRequestId,
      })
      .eq('id', todayRecord.id);

    if (!error) {
      setTodayRecord({
        ...todayRecord,
        check_out_at: checkOutTime.toISOString(),
        gps_lat_out: todayRecord.gps_lat_out,
        gps_lng_out: todayRecord.gps_lng_out,
        is_early_leave: earlyLeaveMin > 0,
        early_leave_minutes: earlyLeaveMin,
        work_hours: workHrs,
        ot_minutes: otMin,
        ot_request_id: otRequestId,
      });
      onRecorded();
    }
    setActionLoading(false);
    setEarlyCheckOutConfirm(null);
  };


  return (
    <div className="space-y-5">
      {/* Hero: clock + big check-in button */}
      <div className="relative overflow-hidden rounded-[32px] px-4 pb-8 pt-6 text-white shadow-[0_14px_36px_rgb(var(--brand-rgb)/.28)]" style={{ background: 'var(--brand-grad)' }}>
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -left-10 bottom-24 h-40 w-40 rounded-full bg-white/[.07]" />

        <div className="relative text-center">
          <p className="num text-[clamp(48px,15vw,76px)] font-extrabold leading-none tracking-tight">
            {clockHM}
            <span className="ml-1 align-top text-[0.42em] font-bold text-white/75">{clockS}</span>
          </p>
          <p className="mt-2 text-[16px] font-medium">
            {now.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>

        <div className="relative mt-7 grid place-items-center">
          {!isCheckedOut && (
            <>
              <span className="animate-ring absolute h-[clamp(190px,56vw,230px)] w-[clamp(190px,56vw,230px)] rounded-full bg-white/35" />
              <span className="animate-ring absolute h-[clamp(190px,56vw,230px)] w-[clamp(190px,56vw,230px)] rounded-full bg-white/25 [animation-delay:1.1s]" />
            </>
          )}
          <button
            onClick={!isCheckedIn ? handleCheckIn : !isCheckedOut ? handleCheckOut : undefined}
            disabled={actionLoading || isCheckedOut}
            aria-label={!isCheckedIn ? 'กดเพื่อเช็คอิน' : !isCheckedOut ? 'กดเพื่อเช็คเอาท์' : 'วันนี้เช็คเอาท์แล้ว'}
            className="relative grid h-[clamp(190px,56vw,230px)] w-[clamp(190px,56vw,230px)] place-items-center rounded-full bg-white p-3 shadow-[0_18px_40px_rgba(0,0,0,.18)] transition-transform active:scale-95"
          >
            <span
              className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-full text-white"
              style={{
                background: !isCheckedIn
                  ? 'var(--brand-grad)'
                  : !isCheckedOut
                    ? 'linear-gradient(160deg,#3B4256,#1F2430)'
                    : 'linear-gradient(160deg,#22C55E,#12A150)',
              }}
            >
              {actionLoading ? (
                <span className="h-12 w-12 animate-spin rounded-full border-4 border-white/40 border-t-white" />
              ) : !isCheckedIn ? (
                <Fingerprint className="h-16 w-16" strokeWidth={1.6} />
              ) : !isCheckedOut ? (
                <LogOut className="h-14 w-14" strokeWidth={1.8} />
              ) : (
                <CheckCircle className="h-14 w-14" strokeWidth={1.8} />
              )}
              <span className="text-[26px] font-extrabold leading-tight">{!isCheckedIn ? 'เช็คอิน' : !isCheckedOut ? 'เช็คเอาท์' : 'เรียบร้อย'}</span>
              <span className="text-[13px] text-white/85">{!isCheckedIn ? 'แตะเพื่อเข้างาน' : !isCheckedOut ? `ทำแล้ว ${liveWorkDuration}` : 'วันนี้ครบแล้ว'}</span>
            </span>
          </button>
        </div>

        {/* GPS state — check-in works either way */}
        <div className="relative mt-6 flex flex-wrap items-center justify-center gap-2 text-sm">
          {gpsLat ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 font-medium text-[var(--success)]">
              <MapPin className="h-4 w-4" /> ยืนยันตำแหน่งแล้ว
            </span>
          ) : gpsError ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 font-medium text-amber-700">
                <MapPinOff className="h-4 w-4" /> {gpsError} · เช็คอินได้ตามปกติ
              </span>
              <button onClick={() => getGPS().catch(() => {})} className="min-h-[40px] px-2 font-semibold underline underline-offset-2">
                ลองอีกครั้ง
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-2">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> กำลังหาตำแหน่ง…
            </span>
          )}
        </div>
      </div>

      {/* Before check-in: pick branch + shift. After: a summary card replaces it. */}
      {!isCheckedIn ? (
        <div className="m-card grid grid-cols-1 gap-3 p-4 min-[420px]:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm text-[var(--ink-2)]">สาขา</span>
            <select value={selectedBranchId ?? ''} onChange={(e) => setSelectedBranchId(e.target.value || null)} className="m-input">
              <option value="">เลือกสาขา</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-[var(--ink-2)]">กะ</span>
            <select
              value={selectedShiftId ?? ''}
              onChange={(e) => { setSelectedShiftId(e.target.value || null); setNoShiftError(false); }}
              className={`m-input ${noShiftError ? '!border-[var(--danger)]' : ''}`}
              disabled={!selectedBranchId}
            >
              <option value="">{selectedBranchId ? 'ไม่ระบุกะ' : 'กรุณาเลือกสาขาก่อน'}</option>
              {filteredShifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.start_time.slice(0, 5)}-{s.end_time.slice(0, 5)}){s.id === usualShiftId ? ' — กะประจำ' : ''}
                </option>
              ))}
            </select>
          </label>
          {noShiftError && <p className="text-sm text-[var(--danger)] min-[420px]:col-span-2">กรุณาเลือกสาขาและกะก่อนเช็คอิน</p>}
          <button onClick={openManualEntry} className="min-h-[40px] text-left text-sm font-semibold text-[var(--link)] min-[420px]:col-span-2">
            + เพิ่มเวลาเช็คอินเอง (กรณีระบบมีปัญหา)
          </button>
        </div>
      ) : todayRecord && (() => {
        const sh = shifts.find((s) => s.id === todayRecord.shift_id);
        const br = branches.find((b) => b.id === todayRecord.branch_id);
        const hm = (iso: string) => new Date(iso).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
        const mins = (iso: string) => { const [h, m] = hm(iso).split(':').map(Number); return h * 60 + m; };
        const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
        // Progress through the shift: check-in → check-out (or now) against shift start → end.
        const s0 = sh ? toMin(sh.start_time) : null;
        const s1 = sh ? toMin(sh.end_time) : null;
        const endIso = todayRecord.check_out_at ?? now.toISOString();
        const progress = s0 != null && s1 != null && s1 > s0
          ? Math.min(100, Math.max(0, ((mins(endIso) - s0) / (s1 - s0)) * 100))
          : null;
        const hours = todayRecord.check_out_at
          ? Number(todayRecord.work_hours) || (new Date(todayRecord.check_out_at).getTime() - new Date(todayRecord.check_in_at!).getTime()) / 3600000
          : null;
        const cells = [
          { label: 'เข้า', value: hm(todayRecord.check_in_at!), color: todayRecord.is_late ? 'var(--danger)' : 'var(--success)' },
          { label: 'ออก', value: todayRecord.check_out_at ? hm(todayRecord.check_out_at) : '--:--', color: todayRecord.is_early_leave ? '#D97706' : 'var(--ink)' },
          { label: 'ทำงาน', value: hours != null ? `${hours.toLocaleString('th-TH', { maximumFractionDigits: 1 })} ชม.` : liveWorkDuration.slice(0, 5), color: 'var(--brand)' },
        ];
        return (
          <motion.section
            initial={{ opacity: 0, y: 14, rotateX: -8 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformPerspective: 900 }}
            className="m-card p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[15px] font-bold text-[var(--ink)]">วันนี้</p>
              <p className="truncate text-xs text-[var(--ink-3)]">
                {br?.name ?? ''}{sh ? ` · ${sh.start_time.slice(0, 5)}–${sh.end_time.slice(0, 5)}` : ''}
              </p>
            </div>
            <div className="mt-3 grid grid-cols-3 divide-x divide-[var(--line)] rounded-2xl bg-[var(--bg)] py-3">
              {cells.map((c, i) => (
                <motion.div key={c.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06 }} className="px-2 text-center">
                  <p className="text-xs text-[var(--ink-3)]">{c.label}</p>
                  <p className="num mt-0.5 text-[20px] font-bold leading-tight" style={{ color: c.color }}>{c.value}</p>
                </motion.div>
              ))}
            </div>
            {progress != null && (
              <div className="mt-3">
                <div className="h-2 overflow-hidden rounded-full bg-[var(--bg)]">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ background: 'var(--brand-grad)' }}
                    initial={{ width: 0 }}
                    animate={{ width: `${progress}%` }}
                    transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-[var(--ink-3)]">
                  {isCheckedOut ? `ทำงานไป ${Math.round(progress)}% ของกะ` : <>เหลือเวลาในกะ <span className="num font-semibold text-[var(--ink)]">{formatDuration(Math.max(0, s1! - mins(now.toISOString())))}</span></>}
                </p>
              </div>
            )}
            {(todayRecord.is_late || todayRecord.is_early_leave || todayRecord.ot_minutes > 0 || isCheckedOut) && (
              <div className="mt-3 flex flex-wrap gap-2">
                {todayRecord.is_late && (
                  <Badge tone="error" dot>มาสาย {formatDuration(todayRecord.late_minutes)} · หัก ฿{Math.floor(todayRecord.late_minutes / 5) * LATE_DEDUCTION_PER_5MIN}</Badge>
                )}
                {todayRecord.is_early_leave && <Badge tone="warning" dot>ออกก่อน {formatDuration(todayRecord.early_leave_minutes)}</Badge>}
                {todayRecord.ot_minutes > 0 && <Badge tone="info" dot>OT {formatDuration(todayRecord.ot_minutes)}</Badge>}
                {isCheckedOut && !todayRecord.is_late && !todayRecord.is_early_leave && <Badge tone="success" dot>ตรงเวลา</Badge>}
              </div>
            )}
          </motion.section>
        );
      })()}

      {pendingOT && (
        <Callout tone="info" icon={<AlertTriangle className="h-5 w-5" />} title="OT อัตโนมัติ">
          {pendingOT.start_time} - {pendingOT.end_time} รอการอนุมัติ
        </Callout>
      )}
      {gpsNoticeOpen && (
        <Modal
          open
          onClose={() => {
            localStorage.setItem('attendance-gps-notice-seen', '1');
            setGpsNoticeOpen(false);
          }}
          title="ทำไมต้องขอตำแหน่ง?"
          subtitle="ขอแค่ตอนเช็คอินเท่านั้น"
          icon={<MapPin size={24} />}
          size="sm"
          footer={
            <Button
              onClick={() => {
                localStorage.setItem('attendance-gps-notice-seen', '1');
                setGpsNoticeOpen(false);
              }}
            >
              เข้าใจแล้ว
            </Button>
          }
        >
          <div className="space-y-3">
            <Callout tone="info" icon={<ShieldCheck size={20} />} title="ยืนยันว่าอยู่ที่ร้านจริง">
              ใช้ตำแหน่งตอนกดเช็คอิน เพื่อกันการเช็คอินจากที่อื่น
            </Callout>
            <Callout tone="ok" icon={<LogOutIcon size={20} />} title="เช็คเอาท์ไม่ต้องขอ">
              ตอนเลิกงานกดได้เลย ไม่มีหน้าต่างขอตำแหน่งซ้ำ
            </Callout>
          </div>
        </Modal>
      )}

      {manualEntryOpen && (
        <Modal
          open
          onClose={() => {
            setManualEntryOpen(false);
            setManualEntryConfirmed(false);
          }}
          title="บันทึกเวลาเข้างานเอง"
          subtitle="ใช้เมื่อไม่ได้อนุญาตตำแหน่ง หรือระบบหาตำแหน่งไม่เจอ"
          icon={<PenLine size={24} />}
          tone="warn"
          footer={
            <>
              <Button variant="tertiary" onClick={() => { setManualEntryOpen(false); setManualEntryConfirmed(false); }}>ยกเลิก</Button>
              <Button onClick={handleManualCheckIn} loading={actionLoading} disabled={!manualEntryConfirmed || !selectedBranchId}>บันทึกเวลา</Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-[var(--ink-2)]">วันที่</span>
                <input type="date" lang="th-TH" value={manualEntryDate} onChange={(e) => setManualEntryDate(e.target.value)} className="m-input num" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-[var(--ink-2)]">เวลาเข้างาน</span>
                <input type="time" lang="th-TH" value={manualEntryTime} onChange={(e) => setManualEntryTime(e.target.value)} className="m-input num" />
              </label>
            </div>
            <p className="-mt-2 text-xs text-[var(--ink-3)]">ตั้งเป็นเวลาตอนนี้ไว้ให้ แก้ได้ถ้าเข้างานก่อนหน้านี้</p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-[var(--ink-2)]">สาขา</span>
                <select value={selectedBranchId ?? ''} onChange={(e) => setSelectedBranchId(e.target.value || null)} className="m-input">
                  <option value="">เลือกสาขา</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-[var(--ink-2)]">กะ</span>
                <select value={selectedShiftId ?? ''} onChange={(e) => setSelectedShiftId(e.target.value || null)} className="m-input disabled:opacity-50" disabled={!selectedBranchId}>
                  <option value="">{selectedBranchId ? 'เลือกกะ' : 'เลือกสาขาก่อน'}</option>
                  {filteredShifts.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.start_time.slice(0, 5)}-{s.end_time.slice(0, 5)})</option>
                  ))}
                </select>
              </label>
            </div>

            <label className={`flex cursor-pointer items-start gap-3 rounded-2xl p-4 transition-colors ${manualEntryConfirmed ? 'bg-[var(--brand-50)] ring-2 ring-[var(--brand)]' : 'bg-[var(--bg)]'}`}>
              <input
                type="checkbox"
                checked={manualEntryConfirmed}
                onChange={(e) => setManualEntryConfirmed(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 rounded accent-[var(--brand)]"
              />
              <span className="text-sm leading-relaxed text-[var(--ink)]">
                ยืนยันว่าไม่ได้ใช้ตำแหน่ง GPS และเวลาที่กรอกเป็นเวลาเข้างานจริง
              </span>
            </label>
          </div>
        </Modal>
      )}

      {/* Shift Confirmation Modal */}
      {shiftConfirm && (
        <Modal
          open
          onClose={() => setShiftConfirm(null)}
          title="เปลี่ยนกะวันนี้?"
          subtitle="กะที่เลือกไม่ตรงกับกะประจำของคุณ"
          icon={<Timer size={24} />}
          size="sm"
          footer={
            <>
              <Button variant="tertiary" onClick={() => setShiftConfirm(null)}>ยกเลิก</Button>
              <Button onClick={() => { setShiftConfirm(null); doCheckIn(); }}>ใช้กะใหม่</Button>
            </>
          }
        >
          <div className="space-y-2">
            <div className="rounded-2xl bg-[var(--bg)] p-4">
              <p className="text-xs font-semibold text-[var(--ink-3)]">กะประจำ</p>
              <p className="mt-0.5 text-lg font-bold text-[var(--ink)]">{shiftConfirm.usual.name}</p>
              <p className="num text-sm text-[var(--ink-2)]">{shiftConfirm.usual.start_time.slice(0,5)} – {shiftConfirm.usual.end_time.slice(0,5)} น.</p>
            </div>
            <div className="flex justify-center text-[var(--ink-3)]" aria-hidden><ArrowDown size={20} /></div>
            <div className="rounded-2xl bg-[var(--brand-50)] p-4 ring-2 ring-[var(--brand)]">
              <p className="text-xs font-semibold text-[var(--brand)]">กะใหม่</p>
              <p className="mt-0.5 text-lg font-bold text-[var(--ink)]">{shiftConfirm.chosen.name}</p>
              <p className="num text-sm text-[var(--ink-2)]">{shiftConfirm.chosen.start_time.slice(0,5)} – {shiftConfirm.chosen.end_time.slice(0,5)} น.</p>
            </div>
          </div>
        </Modal>
      )}

      {/* Early Checkout Confirmation Modal */}
      {earlyCheckOutConfirm && (
        <Modal
          open
          onClose={() => setEarlyCheckOutConfirm(null)}
          title="เลิกงานก่อนเวลา?"
          subtitle={`กะนี้เลิก ${earlyCheckOutConfirm.shiftEndTime} น.`}
          icon={<AlertTriangle size={24} />}
          tone="warn"
          size="sm"
          footer={
            <>
              <Button variant="tertiary" onClick={() => setEarlyCheckOutConfirm(null)}>ยกเลิก</Button>
              <Button onClick={doCheckOut} loading={actionLoading}>เช็คเอาท์</Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="rounded-2xl bg-[var(--bg)] p-4 text-center">
              <p className="text-sm text-[var(--ink-2)]">ยังเหลือเวลางานอีก</p>
              <p className="num mt-1 text-3xl font-bold text-[var(--ink)]">
                {Math.floor(earlyCheckOutConfirm.earlyMinutes / 60)} <span className="text-base font-semibold">ชม.</span> {earlyCheckOutConfirm.earlyMinutes % 60} <span className="text-base font-semibold">นาที</span>
              </p>
            </div>
            <Callout tone="ok" icon={<Wallet size={20} />} title="ไม่โดนหักเงิน">
              ได้ค่าแรงตามชั่วโมงที่ทำจริง
            </Callout>
            <Callout tone="info" icon={<Timer size={20} />} title="ไม่ปัดเวลาขึ้น">
              เช่น ออก 16:59:59 จะนับเป็น 16:59 ไม่ใช่ 17:00
            </Callout>
          </div>
        </Modal>
      )}
    </div>
  );
}
