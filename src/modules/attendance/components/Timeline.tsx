import { useState, useEffect, useCallback } from 'react';
import { motion, MotionConfig } from 'framer-motion';
import { Clock, Radio } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { AttendanceRecord, Profile, Shift } from '@/lib/types';
import { BranchSelect, isBuddy } from './kit';
import { bangkokToday, formatBangkokTime, formatDuration } from '@/lib/timezone';

type Row = AttendanceRecord & { profile?: Profile };

// Day bar spans 06:00–24:00 Bangkok time.
const START_HOUR = 6;
const END_HOUR = 24;
const TOTAL = (END_HOUR - START_HOUR) * 60;
const HOURS = Array.from({ length: (END_HOUR - START_HOUR) / 3 + 1 }, (_, i) => START_HOUR + i * 3);

const bkkMinutes = (d: Date) => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }).format(d).split(':').map(Number);
  return (h % 24) * 60 + m;
};
const pos = (min: number) => Math.min(100, Math.max(0, ((min - START_HOUR * 60) / TOTAL) * 100));
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const initial = (name?: string | null) => {
  const n = (name || '?').trim().replace(/^(พี่|น้อง|นางสาว|นาย|นาง|คุณ)\s*/, '') || '?';
  return (n.match(/^[เแโใไ]?.[ัิ-ฺ็-๎]*/u)?.[0] ?? '?').toUpperCase();
};

export function Timeline() {
  const { activeBranch, branches } = useAuth();
  const [branchId, setBranchId] = useState(activeBranch?.id ?? '');
  const [records, setRecords] = useState<Row[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    let attendanceQuery = supabase.from('attendance')
      .select('*, profile:profiles(id, full_name)')
      .gte('check_in_at', `${bangkokToday()}T00:00:00+07:00`)
      .order('check_in_at', { ascending: true });
    if (branchId) attendanceQuery = attendanceQuery.eq('branch_id', branchId);
    const [att, sh] = await Promise.all([
      attendanceQuery,
      supabase.from('shifts').select('*').eq('is_active', true),
    ]);
    const buddy = new Set(branches.filter(isBuddy).map((b) => b.id));
    if (att.data) setRecords((att.data as Row[]).filter((r) => !r.branch_id || !buddy.has(r.branch_id)));
    if (sh.data) setShifts(sh.data as Shift[]);
    setLoading(false);
  }, [branchId, branches]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    const channel = supabase
      .channel('attendance-timeline')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, () => { void loadData(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shifts' }, () => { void loadData(); })
      .subscribe((status) => { setRealtimeConnected(status === 'SUBSCRIBED'); });

    return () => {
      setRealtimeConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [loadData]);

  const nowMin = bkkMinutes(now);
  const livePct = pos(nowMin);
  const working = records.filter((r) => r.check_in_at && !r.check_out_at).length;
  const late = records.filter((r) => r.is_late).length;

  const Axis = () => (
    <div className="relative h-5">
      {HOURS.map((h) => (
        <span key={h} className="num absolute top-0 -translate-x-1/2 text-[11px] text-[var(--ink-3)]" style={{ left: `${pos(h * 60)}%` }}>
          {String(h).padStart(2, '0')}
        </span>
      ))}
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-4 sm:space-y-5">
        <section className="m-card relative overflow-hidden p-4 text-white sm:p-5" style={{ background: 'var(--brand-grad)' }}>
          <span className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-white/10" />
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm text-white/80">ไทม์ไลน์วันนี้ · {branches.find((b) => b.id === branchId)?.name ?? 'ทุกสาขา'}</p>
              <p className="num mt-1 text-3xl font-bold">{formatBangkokTime(now.toISOString())}</p>
            </div>
            <span className={`inline-flex min-h-[32px] items-center gap-2 rounded-full px-3 text-xs font-semibold ${realtimeConnected ? 'bg-[#fff] text-[var(--success)]' : 'bg-white/20 text-white'}`}>
              {realtimeConnected ? (
                <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--success)] opacity-60" /><span className="relative h-2 w-2 rounded-full bg-[var(--success)]" /></span>
              ) : <Radio size={14} />}
              {realtimeConnected ? 'LIVE' : 'กำลังเชื่อมต่อ'}
            </span>
          </div>
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {[['เข้างาน', records.length], ['กำลังทำงาน', working], ['มาสาย', late]].map(([label, v]) => (
              <div key={label} className="rounded-2xl bg-white/15 px-3 py-2">
                <p className="text-xs text-white/80">{label}</p>
                <p className="num text-xl font-bold">{v}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="m-card p-3 sm:p-5">
          <div className="mb-3 empty:hidden"><BranchSelect branches={branches} value={branchId} onChange={setBranchId} /></div>
          {loading ? (
            <div className="space-y-3" aria-busy="true" aria-label="กำลังโหลด">{[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-2xl bg-[var(--bg)]" />)}</div>
          ) : records.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-[var(--brand-50)] text-[var(--brand)]"><Clock size={28} /></span>
              <p className="mt-4 text-lg font-semibold text-[var(--ink)]">ยังไม่มีการเข้างานวันนี้</p>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="sm:ml-44"><Axis /></div>
              {records.map((r, i) => {
                const inMin = r.check_in_at ? bkkMinutes(new Date(r.check_in_at)) : null;
                const outMin = r.check_out_at ? bkkMinutes(new Date(r.check_out_at)) : nowMin;
                const shift = shifts.find((s) => s.id === r.shift_id);
                const open = !r.check_out_at;
                return (
                  <motion.div
                    key={r.id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: Math.min(i, 10) * 0.03, duration: 0.28 }}
                    className="flex flex-col gap-1.5 rounded-2xl px-1 py-2 sm:flex-row sm:items-center sm:gap-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5 sm:w-44 sm:shrink-0">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold ${r.is_late ? 'bg-red-500/10 text-[var(--danger)]' : 'bg-[var(--brand-50)] text-[var(--brand)]'}`} aria-hidden>{initial(r.profile?.full_name)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[var(--ink)]">{r.profile?.full_name ?? '—'}</p>
                        <p className="num truncate text-xs text-[var(--ink-3)]">
                          {r.check_in_at ? formatBangkokTime(r.check_in_at) : '--:--'} – {r.check_out_at ? formatBangkokTime(r.check_out_at) : 'ตอนนี้'}
                          {r.is_late && <span className="text-[var(--danger)]"> · สาย {formatDuration(r.late_minutes)}</span>}
                          {r.ot_minutes > 0 && <span className="text-[var(--success)]"> · OT {formatDuration(r.ot_minutes)}</span>}
                        </p>
                      </div>
                    </div>
                    <div className="relative h-9 w-full rounded-xl bg-[var(--bg)] sm:w-auto sm:flex-1">
                      {HOURS.slice(1, -1).map((h) => <span key={h} className="absolute inset-y-1 w-px bg-[var(--line)]" style={{ left: `${pos(h * 60)}%` }} aria-hidden />)}
                      {shift && (
                        <span
                          className="absolute inset-y-1.5 rounded-lg border border-dashed border-[var(--brand)]/40"
                          style={{ left: `${pos(clock(shift.start_time))}%`, width: `${pos(clock(shift.end_time)) - pos(clock(shift.start_time))}%` }}
                          title={`${shift.name} ${shift.start_time.slice(0, 5)}–${shift.end_time.slice(0, 5)}`}
                          aria-hidden
                        />
                      )}
                      {inMin != null && (
                        <motion.span
                          className="absolute inset-y-2.5 rounded-full"
                          style={{
                            left: `${pos(inMin)}%`,
                            width: `${Math.max(1.5, pos(outMin) - pos(inMin))}%`,
                            background: r.is_late ? 'linear-gradient(90deg,#E5383B,#FF6A13)' : r.is_early_leave ? 'linear-gradient(90deg,#F59E0B,#FB923C)' : 'var(--brand-grad)',
                            transformOrigin: 'left',
                          }}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ delay: Math.min(i, 10) * 0.03 + 0.1, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                        >
                          {open && <span className="absolute -right-1 top-1/2 h-3 w-3 -translate-y-1/2 animate-pulse rounded-full bg-[var(--brand)] ring-2 ring-[var(--surface)]" />}
                        </motion.span>
                      )}
                      <span className="absolute -inset-y-1 w-0.5 rounded-full bg-[var(--success)]" style={{ left: `${livePct}%` }} aria-hidden />
                    </div>
                  </motion.div>
                );
              })}
              <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 pt-3 text-xs text-[var(--ink-3)] sm:ml-44">
                <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full" style={{ background: 'var(--brand-grad)' }} /> เวลาทำงาน</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-[var(--danger)]" /> มาสาย</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-4 rounded border border-dashed border-[var(--brand)]/60" /> เวลากะ</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-0.5 bg-[var(--success)]" /> เวลาปัจจุบัน</span>
              </div>
            </div>
          )}
        </section>
      </div>
    </MotionConfig>
  );
}
