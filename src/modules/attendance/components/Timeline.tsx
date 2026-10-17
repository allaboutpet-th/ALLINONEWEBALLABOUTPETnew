import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, EmptyState } from '@/components/ui';
import type { AttendanceRecord, Profile, Shift } from '@/lib/types';
import { Clock } from 'lucide-react';
import { formatDuration } from '@/lib/timezone';

export function Timeline() {
  const { activeBranch } = useAuth();
  const [records, setRecords] = useState<(AttendanceRecord & { profile?: Profile })[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    let attendanceQuery = supabase.from('attendance')
      .select('*, profile:profiles(id, full_name)')
      .gte('check_in_at', todayStart.toISOString())
      .order('check_in_at', { ascending: true });
    if (activeBranch?.id) attendanceQuery = attendanceQuery.eq('branch_id', activeBranch.id);
    const [att, sh] = await Promise.all([
      attendanceQuery,
      supabase.from('shifts').select('*').eq('is_active', true),
    ]);
    if (att.data) setRecords(att.data as (AttendanceRecord & { profile?: Profile })[]);
    if (sh.data) setShifts(sh.data as Shift[]);
    setLoading(false);
  }, [activeBranch?.id]);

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

  // Timeline: 6:00 - 24:00 (18 hours)
  const START_HOUR = 6;
  const END_HOUR = 24;
  const totalMinutes = (END_HOUR - START_HOUR) * 60;

  const toMinutes = (iso: string | null): number | null => {
    if (!iso) return null;
    const d = new Date(iso);
    const mins = d.getHours() * 60 + d.getMinutes() - START_HOUR * 60;
    return mins < 0 ? 0 : mins > totalMinutes ? totalMinutes : mins;
  };

  const fmtHM = (mins: number) => {
    const h = Math.floor(mins / 60) + START_HOUR;
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const liveTimeMinutes = now.getHours() * 60 + now.getMinutes();
  const liveLinePercent = ((liveTimeMinutes - START_HOUR * 60) / totalMinutes) * 100;

  return (
    <Card animate>
      <CardBody className="overflow-hidden">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="label-mono text-[10px] uppercase tracking-[0.18em] text-surface-500">LIVE ATTENDANCE / TODAY</p>
            <h3 className="mt-1 font-display text-xl font-semibold text-primary-900 sm:text-2xl">Timeline วันนี้</h3>
          </div>
          <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium ${realtimeConnected ? 'bg-success-50 text-success-700' : 'bg-surface-soft text-surface-400'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${realtimeConnected ? 'animate-pulse bg-success-500' : 'bg-surface-300'}`} />
            {realtimeConnected ? 'LIVE อัปเดตเรียลไทม์' : 'กำลังเชื่อมต่อ'}
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-surface-400">กำลังโหลด...</p>
        ) : records.length === 0 ? (
          <EmptyState icon={<Clock className="h-6 w-6" />} title="ยังไม่มีการเข้างานวันนี้" />
        ) : (
          <div className="space-y-3">
            <div className="relative ml-0 sm:ml-28">
              <div className="relative h-5 rounded-xl bg-surface-soft/70">
                {Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => i + START_HOUR).map((h) => (
                  <span
                    key={h}
                    className="absolute top-1/2 -translate-y-1/2 font-mono text-[9px] text-surface-400"
                    style={{ left: `${((h - START_HOUR) / (END_HOUR - START_HOUR)) * 100}%`, transform: 'translate(-50%, -50%)' }}
                  >
                    {String(h).padStart(2, '0')}
                  </span>
                ))}
                <div
                  className="absolute inset-y-0 z-10 w-[2px] rounded-full bg-gradient-to-b from-emerald-300 via-emerald-500 to-green-600 shadow-[0_0_10px_rgba(16,185,129,0.7)]"
                  style={{ left: `${Math.max(0, Math.min(100, liveLinePercent))}%` }}
                >
                  <span className="absolute -top-1 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white bg-emerald-500 shadow-[0_0_16px_rgba(16,185,129,0.85)]" />
                </div>
              </div>
            </div>

            {shifts.length > 0 && (
              <div className="relative ml-0 sm:ml-28 mb-1 h-2.5 rounded-full bg-surface-soft/80">
                {shifts.map((s) => {
                  const [sh, sm] = s.start_time.split(':').map(Number);
                  const [eh, em] = s.end_time.split(':').map(Number);
                  const startMin = (sh * 60 + sm) - START_HOUR * 60;
                  const endMin = (eh * 60 + em) - START_HOUR * 60;
                  const left = Math.max(0, (startMin / totalMinutes) * 100);
                  const width = Math.min(100, ((endMin - startMin) / totalMinutes) * 100);
                  return (
                    <div
                      key={s.id}
                      className="absolute top-0 h-full rounded-full border border-primary-100 bg-primary-100/80"
                      style={{ left: `${left}%`, width: `${Math.max(width, 6)}%` }}
                      title={`${s.name} ${s.start_time}-${s.end_time}`}
                    />
                  );
                })}
              </div>
            )}

            {records.map((r) => {
              const inMin = toMinutes(r.check_in_at);
              const outMin = toMinutes(r.check_out_at);
              const barLeft = inMin != null ? (inMin / totalMinutes) * 100 : 0;
              const barWidth = inMin != null && outMin != null ? ((outMin - inMin) / totalMinutes) * 100 : 0;

              return (
                <div key={r.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <div className="w-full shrink-0 truncate text-sm font-medium text-primary-900 sm:w-28">
                    {r.profile?.full_name ?? '—'}
                  </div>
                  <div className="relative h-12 flex-1 overflow-hidden rounded-2xl border border-surface-200 bg-surface-soft/80 shadow-sm">
                    {shifts.filter((s) => s.id === r.shift_id).map((s) => {
                      const [sh, sm] = s.start_time.split(':').map(Number);
                      const [eh, em] = s.end_time.split(':').map(Number);
                      const sMin = (sh * 60 + sm) - START_HOUR * 60;
                      const eMin = (eh * 60 + em) - START_HOUR * 60;
                      return (
                        <div
                          key={s.id}
                          className="absolute inset-y-1 rounded-xl border border-primary-100 bg-primary-50/80"
                          style={{
                            left: `${Math.max(0, (sMin / totalMinutes) * 100)}%`,
                            width: `${Math.min(100, ((eMin - sMin) / totalMinutes) * 100)}%`,
                          }}
                        />
                      );
                    })}

                    {inMin != null && (
                      <div
                        className={`absolute inset-y-1.5 rounded-full border border-white/70 ${
                          r.is_late ? 'bg-gradient-to-r from-red-400 to-red-500' : r.is_early_leave ? 'bg-gradient-to-r from-amber-400 to-orange-400' : 'bg-gradient-to-r from-emerald-400 to-green-500'
                        } shadow-[0_3px_10px_rgba(16,185,129,0.25)]`}
                        style={{ left: `${barLeft}%`, width: `${Math.max(8, barWidth)}%` }}
                      >
                        <span className="absolute -top-4 left-0 text-[8px] font-mono text-surface-500 sm:text-[9px]">
                          {fmtHM(inMin)}
                        </span>
                        {outMin != null && (
                          <span className="absolute -top-4 right-0 text-[8px] font-mono text-surface-500 sm:text-[9px]">
                            {fmtHM(outMin)}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="absolute inset-y-0 z-10 w-[2px] bg-gradient-to-b from-emerald-200 via-emerald-500 to-green-600 shadow-[0_0_10px_rgba(16,185,129,0.7)]" style={{ left: `${Math.max(0, Math.min(100, liveLinePercent))}%` }} />

                    <div className="absolute right-1 top-1/2 z-20 flex -translate-y-1/2 gap-1">
                      {r.is_late && <Badge tone="error" className="text-[8px] py-0">สาย</Badge>}
                      {r.ot_minutes > 0 && <Badge tone="info" className="text-[8px] py-0">OT {formatDuration(r.ot_minutes)}</Badge>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
