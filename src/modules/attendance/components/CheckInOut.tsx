import { useState, useEffect, useCallback, useMemo } from 'react';
import { Clock, MapPin, LogIn, LogOut, AlertTriangle, CheckCircle, Timer } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { toBangkokDate, formatDuration } from '@/lib/timezone';
import { Button, Card, CardBody, Badge, StatCard, Modal } from '@/components/ui';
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
  const [gpsLng, setGpsLng] = useState<number | null>(null);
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
        setGpsError(`กรุณากดยอมรับการเข้าถึง GPS เพื่อเช็คอิน: ${err.message}`);
        reject(err);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    ));
  }, []);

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
    let coordinates: GeolocationCoordinates;
    try {
      coordinates = await getGPS();
    } catch {
      setActionLoading(false);
      return;
    }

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
        gps_lat_in: coordinates.latitude,
        gps_lng_in: coordinates.longitude,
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
      {/* Main Clock and Control Section */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-gray-50 via-white to-gray-50 border-2 border-gray-300 shadow-xl">
        {/* Background animated decoration */}
        <div className="absolute inset-0 opacity-15">
          <div className="absolute top-0 right-0 h-96 w-96 rounded-full bg-gradient-to-br from-cyan-400 to-blue-400 blur-3xl" />
          <div className="absolute bottom-0 left-0 h-80 w-80 rounded-full bg-gradient-to-tr from-blue-300 to-cyan-300 blur-3xl" />
        </div>

        <div className="relative z-10 px-3 py-6 sm:px-10 sm:py-12">
          {/* Current Time Display */}
          <div className="text-center mb-8">
            <p className="text-stone-700 text-[11px] sm:text-sm font-black tracking-widest mb-1 sm:mb-2 uppercase">เวลาปัจจุบัน</p>
            <p className="font-display text-4xl sm:text-7xl text-transparent bg-clip-text bg-gradient-to-r from-stone-700 via-stone-600 to-stone-700 font-black tracking-tight">
              {now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
            <p className="text-stone-800 text-xs sm:text-sm font-bold mt-2">
              {now.toLocaleDateString('th-TH', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' })}
            </p>
          </div>

          {/* Work Status Section - Only show when checked in */}
          {isCheckedIn && !isCheckedOut && (
            <div className="grid grid-cols-3 gap-1 sm:gap-4 mb-8">
              <div className="rounded-2xl bg-gradient-to-br from-green-100 to-emerald-100 px-2 py-3 sm:px-5 sm:py-6 text-center border-2 border-green-300 shadow-sm hover:shadow-md transition-shadow">
                <p className="text-green-700 text-[10px] sm:text-xs font-black mb-1 sm:mb-2 uppercase tracking-wider">เข้า</p>
                <p className="text-green-900 text-base sm:text-3xl font-black font-mono">
                  {new Date(todayRecord!.check_in_at!).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              <div className="rounded-2xl bg-gradient-to-br from-sky-100 to-cyan-100 px-2 py-3 sm:px-5 sm:py-6 text-center border-2 border-sky-300 shadow-sm hover:shadow-md transition-shadow">
                <p className="text-sky-700 text-[10px] sm:text-xs font-black mb-1 sm:mb-2 uppercase tracking-wider">ทำแล้ว</p>
                <p className="text-sky-900 text-base sm:text-3xl font-black font-mono">{liveWorkDuration}</p>
              </div>
              <div className="rounded-2xl bg-gradient-to-br from-orange-100 to-amber-100 px-2 py-3 sm:px-5 sm:py-6 text-center border-2 border-orange-300 shadow-sm hover:shadow-md transition-shadow">
                <p className="text-orange-700 text-[10px] sm:text-xs font-black mb-1 sm:mb-2 uppercase tracking-wider">เหลือ</p>
                <p className="text-orange-900 text-base sm:text-3xl font-black font-mono">{timeRemainingShift}</p>
              </div>
            </div>
          )}

          {/* Shift and Branch Selectors */}
          <div className="grid grid-cols-1 gap-2 mb-5 sm:grid-cols-2 sm:gap-4">
            <div>
              <label className="block text-stone-800 text-[10px] sm:text-xs font-black mb-1 sm:mb-2 uppercase tracking-widest">สาขา</label>
              <select
                value={selectedBranchId ?? ''}
                onChange={(e) => setSelectedBranchId(e.target.value || null)}
                className="w-full rounded-xl bg-white border-2 border-stone-300 text-stone-900 px-3 py-2 sm:px-4 sm:py-3 text-xs sm:text-sm placeholder-stone-400 hover:border-stone-400 focus:outline-none focus:ring-2 focus:ring-stone-400 focus:border-transparent disabled:opacity-60 disabled:cursor-not-allowed transition-all font-semibold"
                disabled={isCheckedIn}
              >
                <option value="">เลือกสาขา</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-stone-800 text-[10px] sm:text-xs font-black mb-1 sm:mb-2 uppercase tracking-widest">กะ</label>
              <select
                value={selectedShiftId ?? ''}
                onChange={(e) => { setSelectedShiftId(e.target.value || null); setNoShiftError(false); }}
                className={`w-full rounded-xl bg-white text-stone-900 px-3 py-2 sm:px-4 sm:py-3 text-xs sm:text-sm placeholder-stone-400 hover:border-stone-400 focus:outline-none focus:ring-2 focus:ring-stone-400 focus:border-transparent disabled:opacity-60 disabled:cursor-not-allowed transition-all font-semibold ${
                  noShiftError ? 'border-2 border-red-500' : 'border-2 border-stone-300'
                }`}
                disabled={isCheckedIn || !selectedBranchId}
              >
                <option value="">{selectedBranchId ? 'ไม่ระบุกะ' : 'กรุณาเลือกสาขาก่อน'}</option>
                {filteredShifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.start_time.slice(0, 5)}-{s.end_time.slice(0, 5)}){s.id === usualShiftId ? ' — กะประจำ' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Current Shift Info */}
          {isCheckedIn && todayRecord?.shift_id && (
            <div className="mb-5 rounded-2xl bg-gradient-to-r from-stone-100 to-stone-50 border-2 border-stone-300 px-3 py-3 sm:px-6 sm:py-5">
              <p className="text-stone-700 text-[10px] sm:text-xs font-black uppercase tracking-wider mb-1">กะการทำงาน</p>
              <p className="text-stone-900 text-sm sm:text-lg font-black">
                {(() => { const s = shifts.find((s) => s.id === todayRecord.shift_id); return s ? `${s.name} (${s.start_time.slice(0,5)}-${s.end_time.slice(0,5)})` : '—'; })()}
              </p>
            </div>
          )}

          {/* GPS Status */}
          <div className="flex items-center gap-2 text-[10px] sm:text-sm mb-5 text-stone-700 font-semibold px-2 py-1">
            <MapPin className={`h-4 w-4 sm:h-5 sm:w-5 ${gpsLat ? 'text-green-600' : 'text-stone-400'}`} />
            {gpsError ? (
              <span className="text-red-600 font-black">{gpsError}</span>
            ) : gpsLat ? (
              <span className="font-mono text-stone-800">
                GPS: {gpsLat.toFixed(4)}, {gpsLng?.toFixed(4)}
              </span>
            ) : (
              <span className="text-stone-600">กำลังรอ GPS...</span>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center sm:gap-4">
            {!isCheckedIn ? (
              <>
                <Button 
                  size="lg" 
                  onClick={handleCheckIn} 
                  loading={actionLoading} 
                  leftIcon={<LogIn className="h-5 w-5" />}
                  className="flex-1 bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white shadow-lg hover:shadow-xl font-black text-sm sm:text-lg"
                >
                  เช็คอิน
                </Button>
                <Button
                  size="lg"
                  variant="secondary"
                  onClick={openManualEntry}
                  leftIcon={<span className="text-lg leading-none">＋</span>}
                  className="min-w-[110px] font-black text-sm sm:text-lg"
                >
                  เพิ่ม
                </Button>
              </>
            ) : !isCheckedOut ? (
              <Button 
                size="lg" 
                variant="danger" 
                onClick={handleCheckOut} 
                loading={actionLoading} 
                leftIcon={<LogOut className="h-5 w-5" />}
                className="flex-1 shadow-lg hover:shadow-xl font-black text-sm sm:text-lg"
              >
                เช็คเอาท์
              </Button>
            ) : (
              <div className="flex items-center justify-center gap-2 text-white bg-gradient-to-r from-green-500 to-emerald-500 rounded-xl px-4 py-3 sm:px-6 sm:py-5 font-black shadow-lg text-sm sm:text-base">
                <CheckCircle className="h-5 w-5 sm:h-6 sm:w-6" />
                <span>ทำงานเสร็จ</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Status Details Section */}
      {todayRecord && (
        <Card>
          <CardBody>
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3">
                {todayRecord.check_in_at && (
                  <div className="flex items-center justify-between rounded-xl bg-gradient-to-r from-green-50 to-emerald-50 px-4 py-3 border-2 border-green-300">
                    <span className="text-xs font-black text-green-700 uppercase">เข้า</span>
                    <span className="font-black text-green-900 text-base sm:text-lg">
                      {new Date(todayRecord.check_in_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                )}
                {todayRecord.check_out_at && (
                  <div className="flex items-center justify-between rounded-xl bg-gradient-to-r from-red-50 to-pink-50 px-4 py-3 border-2 border-red-300">
                    <span className="text-xs font-black text-red-700 uppercase">ออก</span>
                    <span className="font-black text-red-900 text-base sm:text-lg">
                      {new Date(todayRecord.check_out_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                )}
                {todayRecord.work_hours && (
                  <div className="flex items-center justify-between rounded-xl bg-gradient-to-r from-blue-50 to-cyan-50 px-4 py-3 border-2 border-blue-300">
                    <span className="text-xs font-black text-blue-700 uppercase">ทำงาน</span>
                    <span className="font-black text-blue-900 text-base sm:text-lg">{todayRecord.work_hours} ชม.</span>
                  </div>
                )}
              </div>

              {/* Status Indicators */}
              {(todayRecord.is_late || todayRecord.is_early_leave || todayRecord.ot_minutes > 0 || (!todayRecord.is_late && !todayRecord.is_early_leave && !isCheckedIn)) && (
                <div className="flex flex-wrap gap-2">
                  {todayRecord.is_late && (
                    <Badge tone="error" dot>
                      มาสาย {formatDuration(todayRecord.late_minutes)} (หัก ฿{(Math.floor(todayRecord.late_minutes / 5) * LATE_DEDUCTION_PER_5MIN).toFixed(0)})
                    </Badge>
                  )}
                  {todayRecord.is_early_leave && (
                    <Badge tone="warning" dot>
                      ออกก่อน {formatDuration(todayRecord.early_leave_minutes)}
                    </Badge>
                  )}
                  {todayRecord.ot_minutes > 0 && (
                    <Badge tone="info" dot>
                      OT {formatDuration(todayRecord.ot_minutes)}
                    </Badge>
                  )}
                  {!todayRecord.is_late && !todayRecord.is_early_leave && !isCheckedIn && (
                    <Badge tone="success" dot>ตรงเวลา</Badge>
                  )}
                </div>
              )}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Auto OT Notification */}
      {pendingOT && (
        <div className="flex items-start gap-3 rounded-2xl bg-gradient-to-r from-cyan-50 to-blue-50 border-2 border-cyan-300 p-4">
          <AlertTriangle className="h-5 w-5 text-cyan-600 shrink-0 mt-0.5 font-black" />
          <div>
            <p className="font-black text-cyan-900 text-sm sm:text-base">OT อัตโนมัติ</p>
            <p className="text-xs sm:text-sm text-cyan-700 mt-1 font-semibold">
              {pendingOT.start_time} - {pendingOT.end_time} รอการอนุมัติ
            </p>
          </div>
        </div>
      )}

      {gpsNoticeOpen && (
        <Modal
          open
          onClose={() => {
            localStorage.setItem('attendance-gps-notice-seen', '1');
            setGpsNoticeOpen(false);
          }}
          title="เหตุผลในการขอ GPS"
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
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-blue-200 bg-blue-50 p-4">
              <p className="text-sm text-blue-800 font-semibold leading-relaxed">
                ระบบขอ GPS เฉพาะตอนเช็คอิน เพื่อยืนยันว่าคุณอยู่ที่ทำงานจริง และช่วยป้องกันการเช็คอินจากระยะไกลที่ไม่ตรงกับสถานที่ทำงาน
              </p>
            </div>
            <p className="text-sm text-gray-700 font-medium leading-relaxed">
              การเช็คเอาท์ไม่ต้องขอ GPS อีกต่อไป เพื่อความไม่รำคาญและลดการแจ้งเตือนซ้ำซ้อนในระหว่างทำงาน
            </p>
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
          title="เพิ่มเวลาเช็คอินแบบ manual"
          subtitle="สำหรับกรณีพนักงานกดยกเลิก GPS หรือไม่สามารถยืนยัน GPS ได้"
          footer={
            <>
              <Button variant="tertiary" onClick={() => { setManualEntryOpen(false); setManualEntryConfirmed(false); }}>ยกเลิก</Button>
              <Button onClick={handleManualCheckIn} loading={actionLoading} disabled={!manualEntryConfirmed}>ยืนยันบันทึก</Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              ระบบจะบันทึกเวลาเช็คอินแบบ manual โดยใช้วันที่และเวลาปัจจุบันของประเทศไทย และยังสามารถปรับได้ทันที
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label-mono">วันที่</label>
                <input type="date" lang="th-TH" value={manualEntryDate} onChange={(e) => setManualEntryDate(e.target.value)} className="input-field mt-1" />
              </div>
              <div>
                <label className="label-mono">เวลา</label>
                <input type="time" lang="th-TH" value={manualEntryTime} onChange={(e) => setManualEntryTime(e.target.value)} className="input-field mt-1" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label-mono">สาขา</label>
                <select
                  value={selectedBranchId ?? ''}
                  onChange={(e) => setSelectedBranchId(e.target.value || null)}
                  className="input-field mt-1"
                >
                  <option value="">เลือกสาขา</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-mono">กะ</label>
                <select
                  value={selectedShiftId ?? ''}
                  onChange={(e) => setSelectedShiftId(e.target.value || null)}
                  className="input-field mt-1"
                  disabled={!selectedBranchId}
                >
                  <option value="">เลือกกะ</option>
                  {filteredShifts.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.start_time.slice(0, 5)}-{s.end_time.slice(0, 5)})</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              ค่าเริ่มต้นจะเป็นวันและเวลาปัจจุบันของไทย หากต้องการใส่เวลาเช้า 09:00 หรือเปลี่ยนกะ ให้เลือกเองได้ทันที
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <label className="flex items-start gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={manualEntryConfirmed}
                  onChange={(e) => setManualEntryConfirmed(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-green-600 focus:ring-green-500"
                />
                <span>
                  ข้าพเจ้าได้แจ้งและยืนยันว่าพนักงานนี้ไม่ได้ยืนยัน GPS หรือกดยกเลิกการขอ GPS แล้ว และต้องการบันทึกเวลาเช็คอินด้วยตนเอง
                </span>
              </label>
            </div>
          </div>
        </Modal>
      )}

      {/* Shift Confirmation Modal */}
      {shiftConfirm && (
        <Modal
          open
          onClose={() => setShiftConfirm(null)}
          title="ยืนยันการเลือกกะ"
          footer={
            <>
              <Button variant="tertiary" onClick={() => setShiftConfirm(null)}>ยกเลิก</Button>
              <Button onClick={() => { setShiftConfirm(null); doCheckIn(); }}>ยืนยัน</Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="rounded-xl bg-gradient-to-r from-blue-50 to-cyan-50 p-4 border-2 border-blue-200">
              <p className="text-xs font-black text-blue-600 uppercase mb-2">กะปกติ</p>
              <p className="text-lg font-black text-blue-900">
                {shiftConfirm.usual.name}
              </p>
              <p className="text-sm text-blue-700 mt-1 font-semibold">
                {shiftConfirm.usual.start_time.slice(0,5)}-{shiftConfirm.usual.end_time.slice(0,5)} น.
              </p>
            </div>

            <div className="text-center py-2">
              <p className="text-sm text-gray-600 font-bold">เปลี่ยนเป็น</p>
            </div>

            <div className="rounded-xl bg-gradient-to-r from-orange-50 to-amber-50 p-4 border-2 border-orange-200">
              <p className="text-xs font-black text-orange-600 uppercase mb-2">กะใหม่</p>
              <p className="text-lg font-black text-orange-900">
                {shiftConfirm.chosen.name}
              </p>
              <p className="text-sm text-orange-700 mt-1 font-semibold">
                {shiftConfirm.chosen.start_time.slice(0,5)}-{shiftConfirm.chosen.end_time.slice(0,5)} น.
              </p>
            </div>

            <p className="text-sm text-gray-700 text-center font-black bg-gray-100 rounded-lg py-3">
              ใช่ไหม?
            </p>
          </div>
        </Modal>
      )}

      {/* Early Checkout Confirmation Modal */}
      {earlyCheckOutConfirm && (
        <Modal
          open
          onClose={() => setEarlyCheckOutConfirm(null)}
          title="ยืนยันเช็คเอาท์ก่อนเวลา"
          footer={
            <>
              <Button variant="tertiary" onClick={() => setEarlyCheckOutConfirm(null)}>ยกเลิก</Button>
              <Button onClick={doCheckOut} loading={actionLoading}>ยืนยันเช็คเอาท์</Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-orange-300 bg-gradient-to-r from-orange-50 to-red-50 p-4">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle className="h-5 w-5 text-orange-600" />
                <p className="text-sm font-black text-orange-900">ออกจากงานก่อนเวลาปกติ</p>
              </div>
              <p className="text-lg font-black text-red-700 mb-2">
                เหลือเวลาอีก {Math.floor(earlyCheckOutConfirm.earlyMinutes / 60)} ชม. {earlyCheckOutConfirm.earlyMinutes % 60} นาที
              </p>
              <p className="text-sm text-orange-700 font-semibold">
                เวลาปกติที่กำหนดคือ {earlyCheckOutConfirm.shiftEndTime} น.
              </p>
            </div>

            <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs font-black text-emerald-700 uppercase mb-1">การจ่ายเงิน</p>
              <p className="text-sm text-emerald-900 font-semibold leading-relaxed">
                หากออกก่อนเวลา จะไม่ถูกหักเงิน แต่รับเงินเท่าชั่วโมงที่ทำจริงเท่านั้น
              </p>
            </div>

            <div className="rounded-xl border-2 border-yellow-200 bg-yellow-50 p-3">
              <p className="text-xs font-black text-yellow-700 uppercase mb-1">กติกาเวลา</p>
              <p className="text-sm text-yellow-900 font-semibold leading-relaxed">
                ตัวอย่าง: ออกเวลา 16:59:59 จะไม่ถูกปัดเป็น 17:00 ระบบจะนับเฉพาะชั่วโมงที่ทำจริง ไม่ปัดขึ้น
              </p>
            </div>

            <p className="text-center text-base font-black text-gray-800">
              ยืนยันการออกจากงานก่อนเวลา?
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
