import { useState, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Trash2, Pencil, MapPin, Clock, Navigation, ChevronLeft, ChevronRight, Search, Timer, AlarmClock, Zap, CalendarCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Modal } from '@/components/ui';
import type { AttendanceRecord, Profile, Shift } from '@/lib/types';
import { BranchSelect, isBuddy } from './kit';
import { formatBangkokTime, formatDuration, toBangkokDatetimeLocal, fromBangkokDatetimeLocal } from '@/lib/timezone';

type Row = AttendanceRecord & { profile?: Profile };
type Filter = 'all' | 'working' | 'late' | 'ot' | 'missing';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'working', label: 'กำลังทำงาน' },
  { value: 'late', label: 'มาสาย' },
  { value: 'ot', label: 'มี OT' },
  { value: 'missing', label: 'ข้อมูลไม่ครบ' },
];

const TZ = 'Asia/Bangkok';
const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
const bkkMinutes = (iso: string) => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).split(':').map(Number);
  return (h % 24) * 60 + m;
};
const dayLabel = (key: string) =>
  new Date(`${key}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
// First letter after a Thai honorific, as a whole grapheme so tone marks stay attached.
const initials = (name?: string | null) => {
  const n = (name || '?').trim().replace(/^(พี่|น้อง|นางสาว|นาย|นาง|คุณ)\s*/, '') || '?';
  // Leading vowel (เ แ โ ใ ไ) + consonant + its tone/vowel marks.
  return (n.match(/^[เแโใไ]?.[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]*/u)?.[0] ?? '?').toUpperCase();
};
const HUES = [18, 28, 200, 152, 262, 340, 45, 175];
const hue = (s: string) => HUES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];

// Day bar spans 06:00–24:00; shifts outside that are clamped to the edges.
const BAR_START = 6 * 60;
const BAR_LEN = 18 * 60;
const pct = (min: number) => Math.min(100, Math.max(0, ((min - BAR_START) / BAR_LEN) * 100));

export function History() {
  const { user, access, hasRole, activeBranch, branches } = useAuth();
  const [branchId, setBranchId] = useState(activeBranch?.id ?? '');
  const [records, setRecords] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Row | null>(null);
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [saving, setSaving] = useState(false);
  const [gpsModal, setGpsModal] = useState<Row | null>(null);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [month, setMonth] = useState(() => {
    const [y, m] = dayKey(new Date().toISOString()).split('-').map(Number);
    return { y, m };
  });
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');

  const canManageAll = access.attendance === 'full';
  const canDelete = hasRole(['owner', 'super_admin', 'admin']);

  useEffect(() => {
    supabase.from('shifts').select('*').eq('is_active', true).then(({ data }) => {
      if (data) setShifts(data as Shift[]);
    });
  }, []);

  const LATE_THRESHOLD = 5;
  const OT_THRESHOLD = 60;

  const recomputeAttendance = (checkInISO: string | null, checkOutISO: string | null, shiftId: string | null) => {
    const shift = shifts.find((s) => s.id === shiftId) ?? null;
    const result: { is_late: boolean; late_minutes: number; is_early_leave: boolean; early_leave_minutes: number; work_hours: number; ot_minutes: number } = {
      is_late: false, late_minutes: 0, is_early_leave: false, early_leave_minutes: 0, work_hours: 0, ot_minutes: 0,
    };
    if (!checkInISO || !shift) return result;
    const checkIn = new Date(checkInISO);
    const [sh, sm] = shift.start_time.split(':').map(Number);
    const shiftStart = new Date(checkIn);
    shiftStart.setHours(sh, sm, 0, 0);
    const lateDiff = (checkIn.getTime() - shiftStart.getTime()) / 60000;
    result.late_minutes = lateDiff > LATE_THRESHOLD ? Math.floor(lateDiff) : 0;
    result.is_late = result.late_minutes > 0;
    if (checkOutISO) {
      const checkOut = new Date(checkOutISO);
      result.work_hours = Math.round((checkOut.getTime() - checkIn.getTime()) / 3600000 * 100) / 100;
      const [eh, em] = shift.end_time.split(':').map(Number);
      const shiftEnd = new Date(checkOut);
      shiftEnd.setHours(eh, em, 0, 0);
      const earlyDiff = (shiftEnd.getTime() - checkOut.getTime()) / 60000;
      result.early_leave_minutes = earlyDiff > LATE_THRESHOLD ? Math.floor(earlyDiff) : 0;
      result.is_early_leave = result.early_leave_minutes > 0;
      const otDiff = (checkOut.getTime() - shiftEnd.getTime()) / 60000;
      result.ot_minutes = otDiff > OT_THRESHOLD ? Math.floor(otDiff) : 0;
    }
    return result;
  };

  const loadRecords = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const pad = (n: number) => String(n).padStart(2, '0');
    const from = `${month.y}-${pad(month.m)}-01T00:00:00+07:00`;
    const next = month.m === 12 ? { y: month.y + 1, m: 1 } : { y: month.y, m: month.m + 1 };
    const to = `${next.y}-${pad(next.m)}-01T00:00:00+07:00`;
    // Rows without a check-in are dated by created_at so they land in the right month.
    let query = supabase
      .from('attendance')
      .select('*, profile:profiles(id, full_name)')
      .or(`and(check_in_at.gte.${from},check_in_at.lt.${to}),and(check_in_at.is.null,created_at.gte.${from},created_at.lt.${to})`)
      .order('check_in_at', { ascending: false, nullsFirst: false })
      .limit(2000);
    if (!canManageAll) query = query.eq('user_id', user.id);
    if (branchId) query = query.eq('branch_id', branchId);
    const { data } = await query;
    // "All branches" still leaves out Buddy.
    const buddy = new Set(branches.filter(isBuddy).map((b) => b.id));
    setRecords(((data ?? []) as Row[]).filter((r) => !r.branch_id || !buddy.has(r.branch_id)));
    setLoading(false);
  }, [user, canManageAll, branchId, branches, month]);

  useEffect(() => { loadRecords(); }, [loadRecords]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return records.filter((r) => {
      if (s && !(r.profile?.full_name ?? '').toLowerCase().includes(s)) return false;
      if (filter === 'working') return !!r.check_in_at && !r.check_out_at && dayKey(r.check_in_at) === dayKey(new Date().toISOString());
      if (filter === 'late') return r.is_late;
      if (filter === 'ot') return r.ot_minutes > 0;
      if (filter === 'missing') return !r.check_in_at || !r.check_out_at;
      return true;
    });
  }, [records, filter, q]);

  const groups = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const r of shown) {
      const k = dayKey(r.check_in_at ?? r.created_at);
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [shown]);

  const stats = useMemo(() => ({
    days: new Set(shown.filter((r) => r.check_in_at).map((r) => `${r.user_id}:${dayKey(r.check_in_at!)}`)).size,
    hours: shown.reduce((t, r) => t + (Number(r.work_hours) || 0), 0),
    late: shown.filter((r) => r.is_late).length,
    lateMin: shown.reduce((t, r) => t + (r.late_minutes || 0), 0),
    ot: shown.reduce((t, r) => t + (r.ot_minutes || 0), 0),
  }), [shown]);

  const openEdit = (r: Row) => {
    setEditing(r);
    setEditCheckIn(toBangkokDatetimeLocal(r.check_in_at));
    setEditCheckOut(toBangkokDatetimeLocal(r.check_out_at));
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    const newCheckIn = fromBangkokDatetimeLocal(editCheckIn);
    const newCheckOut = fromBangkokDatetimeLocal(editCheckOut);
    const computed = recomputeAttendance(newCheckIn, newCheckOut, editing.shift_id);
    const { error } = await supabase.from('attendance').update({
      check_in_at: newCheckIn,
      check_out_at: newCheckOut,
      is_late: computed.is_late,
      late_minutes: computed.late_minutes,
      is_early_leave: computed.is_early_leave,
      early_leave_minutes: computed.early_leave_minutes,
      work_hours: computed.work_hours,
      ot_minutes: computed.ot_minutes,
      gps_lat_in: editing.gps_lat_in,
      gps_lng_in: editing.gps_lng_in,
      gps_lat_out: editing.gps_lat_out,
      gps_lng_out: editing.gps_lng_out,
    }).eq('id', editing.id);
    if (!error) {
      await supabase.rpc('log_audit', {
        p_table_name: 'attendance',
        p_record_id: editing.id,
        p_action: 'update',
        p_old_value: JSON.stringify({ check_in_at: editing.check_in_at, check_out_at: editing.check_out_at, is_late: editing.is_late, late_minutes: editing.late_minutes, is_early_leave: editing.is_early_leave, early_leave_minutes: editing.early_leave_minutes, work_hours: editing.work_hours, ot_minutes: editing.ot_minutes }),
        p_new_value: JSON.stringify({ check_in_at: newCheckIn, check_out_at: newCheckOut, ...computed }),
      });
      setEditing(null);
      loadRecords();
    }
    setSaving(false);
  };

  const deleteRecord = async (r: Row) => {
    if (!confirm('ต้องการลบบันทึกการเข้างานนี้?')) return;
    const { error } = await supabase.from('attendance').delete().eq('id', r.id);
    if (!error) {
      await supabase.rpc('log_audit', {
        p_table_name: 'attendance', p_record_id: r.id, p_action: 'delete',
        p_old_value: JSON.stringify(r), p_new_value: null,
      });
      loadRecords();
    }
  };

  const shiftMonth = (d: number) => setMonth(({ y, m }) => {
    const t = (y * 12 + (m - 1)) + d;
    return { y: Math.floor(t / 12), m: (t % 12) + 1 };
  });
  const monthLabel = new Date(`${month.y}-${String(month.m).padStart(2, '0')}-15T12:00:00+07:00`).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });

  const tiles = [
    { icon: CalendarCheck, label: canManageAll ? 'วัน-คนที่เข้างาน' : 'วันที่เข้างาน', value: String(stats.days), tint: '#FF6A13' },
    { icon: Timer, label: 'ชั่วโมงรวม', value: stats.hours.toLocaleString('th-TH', { maximumFractionDigits: 1 }), tint: '#2F7CF6' },
    { icon: AlarmClock, label: 'มาสาย', value: `${stats.late} ครั้ง`, sub: stats.lateMin ? formatDuration(stats.lateMin) : undefined, tint: '#E5383B' },
    { icon: Zap, label: 'OT รวม', value: stats.ot ? formatDuration(stats.ot) : '0', tint: '#12A150' },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-4 sm:space-y-5">
        {/* Toolbar */}
        <section className="m-card overflow-hidden">
          <div className="relative flex items-center gap-2 p-3 text-white sm:p-4" style={{ background: 'var(--brand-grad)' }}>
            <span className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-white/10" />
            <button onClick={() => shiftMonth(-1)} aria-label="เดือนก่อนหน้า" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15 transition hover:bg-white/25 active:scale-95">
              <ChevronLeft size={22} />
            </button>
            <div className="relative min-w-0 flex-1 text-center">
              <p className="text-xs text-white/80">ประวัติการเข้างาน{canManageAll ? ' · ทุกคน' : ''}</p>
              <AnimatePresence mode="wait" initial={false}>
                <motion.p key={monthLabel} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }} className="truncate text-xl font-bold sm:text-2xl">
                  {monthLabel}
                </motion.p>
              </AnimatePresence>
            </div>
            <button onClick={() => shiftMonth(1)} aria-label="เดือนถัดไป" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15 transition hover:bg-white/25 active:scale-95">
              <ChevronRight size={22} />
            </button>
          </div>

          <div className="space-y-3 p-3 sm:p-4">
            <BranchSelect branches={branches} value={branchId} onChange={setBranchId} />
            {canManageAll && (
              <label className="relative block">
                <span className="sr-only">ค้นหาพนักงาน</span>
                <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--ink-3)]" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อพนักงาน" className="m-input !pl-11" />
              </label>
            )}
            <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="ตัวกรอง">
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  role="tab"
                  aria-selected={filter === f.value}
                  onClick={() => setFilter(f.value)}
                  className={`relative min-h-[40px] shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${filter === f.value ? 'text-white' : 'text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)] hover:text-[var(--ink)]'}`}
                >
                  {filter === f.value && (
                    <motion.span layoutId="att-hist-filter" className="absolute inset-0 rounded-full bg-[var(--brand)] shadow-[0_6px_14px_rgb(var(--brand-rgb)/.3)]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
                  )}
                  <span className="relative">{f.label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Stat tiles */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map((t, i) => (
            <motion.div
              key={t.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="m-card flex items-center gap-3 p-3 sm:p-4"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" style={{ background: `${t.tint}1A`, color: t.tint }}>
                <t.icon size={20} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs text-[var(--ink-2)] sm:text-sm">{t.label}</p>
                <p className="num truncate text-lg font-bold text-[var(--ink)] sm:text-xl">{loading ? '–' : t.value}</p>
                {t.sub && !loading && <p className="truncate text-xs text-[var(--ink-3)]">{t.sub}</p>}
              </div>
            </motion.div>
          ))}
        </div>

        {/* Day groups */}
        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="กำลังโหลด">
            {[0, 1, 2].map((i) => <div key={i} className="m-card h-24 animate-pulse" />)}
          </div>
        ) : groups.length === 0 ? (
          <div className="m-card flex flex-col items-center px-6 py-14 text-center">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-[var(--brand-50)] text-[var(--brand)]"><Clock size={28} /></span>
            <p className="mt-4 text-lg font-semibold text-[var(--ink)]">ไม่มีบันทึกในเดือนนี้</p>
            <p className="mt-1 text-sm text-[var(--ink-3)]">ลองเปลี่ยนเดือนหรือตัวกรองด้านบน</p>
          </div>
        ) : (
          <AnimatePresence mode="popLayout">
            {groups.map(([key, rows], gi) => (
              <motion.section
                key={`${key}-${filter}`}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ delay: Math.min(gi, 6) * 0.04, duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              >
                <header className="mb-2 flex items-baseline justify-between px-1 pt-1">
                  <h3 className="text-[15px] font-semibold text-[var(--ink)] sm:text-base">
                    {key === dayKey(new Date().toISOString()) ? 'วันนี้ · ' : ''}{dayLabel(key)}
                  </h3>
                  <span className="num text-xs text-[var(--ink-3)]">{rows.length} รายการ</span>
                </header>
                <div className="m-card divide-y divide-[var(--line)]">
                  {rows.map((r) => (
                    <AttendanceRow
                      key={r.id}
                      r={r}
                      showName={canManageAll}
                      canEdit={canManageAll}
                      canDelete={canManageAll && canDelete}
                      onEdit={() => openEdit(r)}
                      onDelete={() => deleteRecord(r)}
                      onGps={() => setGpsModal(r)}
                    />
                  ))}
                </div>
              </motion.section>
            ))}
          </AnimatePresence>
        )}
      </div>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title="แก้ไขเวลาเข้า-ออก"
        subtitle={editing?.profile?.full_name ?? ''}
        footer={
          <>
            <Button variant="tertiary" onClick={() => setEditing(null)}>ยกเลิก</Button>
            <Button onClick={saveEdit} loading={saving}>บันทึก</Button>
          </>
        }
      >
        <div className="space-y-4">
          {editing?.shift_id && (() => { const s = shifts.find((sh) => sh.id === editing.shift_id); return s ? (
            <div className="rounded-card bg-primary-50 p-3 text-xs text-primary-800">
              กะ: <strong>{s.name}</strong> ({s.start_time.slice(0,5)}-{s.end_time.slice(0,5)} น.) — ระบบจะคำนวณ มาสาย/ออกก่อนเวลา/OT ใหม่อัตโนมัติ
            </div>
          ) : null; })()}
          {!editing?.shift_id && (
            <div className="rounded-card bg-warning-50 p-3 text-xs text-warning-800">
              ไม่มีกะผูกกับรายการนี้ — ระบบจะไม่คำนวณ มาสาย/ออกก่อนเวลา/OT (แอดมินควรตรวจสอบ)
            </div>
          )}
          <div>
            <label className="label-mono">เวลาเข้า</label>
            <input type="datetime-local" value={editCheckIn} onChange={(e) => setEditCheckIn(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">เวลาออก</label>
            <input type="datetime-local" value={editCheckOut} onChange={(e) => setEditCheckOut(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
      </Modal>

      {gpsModal && (
        <Modal open onClose={() => setGpsModal(null)} title="ตำแหน่ง GPS"
          subtitle={gpsModal.profile?.full_name ?? ''}
          footer={<Button variant="tertiary" onClick={() => setGpsModal(null)}>ปิด</Button>}>
          <div className="space-y-4">
            {([['เช็คอิน', gpsModal.gps_lat_in, gpsModal.gps_lng_in], ['เช็คเอาท์', gpsModal.gps_lat_out, gpsModal.gps_lng_out]] as const).map(([label, lat, lng]) =>
              lat != null && lng != null ? (
                <div key={label} className="rounded-card border border-surface-200 p-3">
                  <p className="label-mono mb-1">{label}</p>
                  <p className="font-mono text-xs text-surface-600">{lat.toFixed(6)}, {lng.toFixed(6)}</p>
                  <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-xs text-primary-700 hover:text-primary-900">
                    <Navigation className="h-3 w-3" /> เปิดใน Google Maps
                  </a>
                </div>
              ) : null,
            )}
            {gpsModal.gps_lat_in == null && gpsModal.gps_lat_out == null && (
              <p className="text-sm text-surface-400">ไม่มีข้อมูล GPS</p>
            )}
          </div>
        </Modal>
      )}
    </MotionConfig>
  );
}

function AttendanceRow({ r, showName, canEdit, canDelete, onEdit, onDelete, onGps }: {
  r: Row; showName: boolean; canEdit: boolean; canDelete: boolean;
  onEdit: () => void; onDelete: () => void; onGps: () => void;
}) {
  const name = r.profile?.full_name ?? '—';
  const h = hue(name);
  const isToday = !!r.check_in_at && dayKey(r.check_in_at) === dayKey(new Date().toISOString());
  const working = !!r.check_in_at && !r.check_out_at && isToday;
  const inMin = r.check_in_at ? bkkMinutes(r.check_in_at) : null;
  const outMin = r.check_out_at ? bkkMinutes(r.check_out_at) : working ? bkkMinutes(new Date().toISOString()) : null;
  const hasGps = r.gps_lat_in != null || r.gps_lat_out != null;
  const hours = Number(r.work_hours) || 0;

  return (
    <div className="relative flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-5">
      {/* Who */}
      <div className={`flex min-w-0 items-center gap-3 sm:w-56 sm:shrink-0 sm:pr-0 ${canDelete ? 'pr-[136px]' : canEdit ? 'pr-[92px]' : hasGps ? 'pr-12' : ''}`}>
        {showName ? (
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: `linear-gradient(140deg, hsl(${h} 90% 62%), hsl(${h + 20} 80% 48%))` }} aria-hidden>
            {initials(name)}
          </span>
        ) : (
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--brand-50)] text-[var(--brand)]" aria-hidden><Clock size={20} /></span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-[var(--ink)]">{showName ? name : 'การเข้างาน'}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            {working && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-green-500/10 px-2 py-0.5 text-xs font-semibold text-[var(--success)]">
                <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--success)] opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--success)]" /></span>
                กำลังทำงาน
              </span>
            )}
            {r.is_late && <Pill tone="danger">สาย {formatDuration(r.late_minutes)}</Pill>}
            {r.is_early_leave && <Pill tone="warn">ออกก่อน {formatDuration(r.early_leave_minutes)}</Pill>}
            {r.ot_minutes > 0 && <Pill tone="ok">OT {formatDuration(r.ot_minutes)}</Pill>}
            {!r.check_in_at && <Pill tone="muted">{r.status && r.status !== 'present' ? r.status : 'ไม่มีเวลาเข้า'}</Pill>}
            {r.check_in_at && !r.check_out_at && !working && <Pill tone="warn">ไม่ได้เช็คเอาท์</Pill>}
          </div>
        </div>
      </div>

      {/* Times + day bar */}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="num text-lg font-bold text-[var(--ink)]">
            {r.check_in_at ? formatBangkokTime(r.check_in_at) : '--:--'}
            <span className="mx-1.5 font-normal text-[var(--ink-3)]">→</span>
            {r.check_out_at ? formatBangkokTime(r.check_out_at) : working ? <span className="text-[var(--success)]">ตอนนี้</span> : '--:--'}
          </p>
          <p className="num shrink-0 text-sm text-[var(--ink-2)]">{hours ? `${hours.toLocaleString('th-TH', { maximumFractionDigits: 2 })} ชม.` : ''}</p>
        </div>
        <div className="relative mt-2 h-2 rounded-full bg-[var(--line)]" aria-hidden>
          {inMin != null && outMin != null && (
            <motion.span
              className="absolute inset-y-0 rounded-full"
              style={{ left: `${pct(inMin)}%`, width: `${Math.max(2, pct(outMin) - pct(inMin))}%`, background: r.is_late ? 'linear-gradient(90deg,#E5383B,#FF6A13)' : 'var(--brand-grad)', transformOrigin: 'left' }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            />
          )}
          {inMin != null && outMin == null && <span className="absolute -top-0.5 h-3 w-3 -translate-x-1/2 rounded-full bg-[var(--brand)]" style={{ left: `${pct(inMin)}%` }} />}
        </div>
        <div className="num mt-1 flex justify-between text-[11px] text-[var(--ink-3)]" aria-hidden>
          <span>06</span><span>12</span><span>18</span><span>24</span>
        </div>
      </div>

      {/* Actions */}
      {(hasGps || canEdit) && (
        <div className="absolute right-2 top-2 flex items-center gap-0 sm:static sm:shrink-0 sm:gap-1">
          {hasGps && <IconBtn label="ดูตำแหน่ง GPS" onClick={onGps}><MapPin size={18} /></IconBtn>}
          {canEdit && <IconBtn label="แก้ไขเวลา" onClick={onEdit}><Pencil size={18} /></IconBtn>}
          {canDelete && <IconBtn label="ลบรายการ" danger onClick={onDelete}><Trash2 size={18} /></IconBtn>}
        </div>
      )}
    </div>
  );
}

function Pill({ tone, children }: { tone: 'danger' | 'warn' | 'ok' | 'muted'; children: React.ReactNode }) {
  const cls = {
    danger: 'bg-red-500/10 text-[var(--danger)]',
    warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
    ok: 'bg-green-500/10 text-[var(--success)]',
    muted: 'bg-[var(--line)] text-[var(--ink-2)]',
  }[tone];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}

function IconBtn({ label, danger, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`grid h-11 w-11 place-items-center rounded-full text-[var(--ink-3)] transition active:scale-95 ${danger ? 'hover:bg-red-500/10 hover:text-[var(--danger)]' : 'hover:bg-[var(--brand-50)] hover:text-[var(--brand)]'}`}
    >
      {children}
    </button>
  );
}
