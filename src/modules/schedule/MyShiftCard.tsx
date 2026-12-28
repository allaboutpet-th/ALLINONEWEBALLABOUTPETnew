import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarRange, ChevronRight, Clock, MapPin, Palmtree } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { bangkokToday, toBangkokDate } from '@/lib/timezone';
import type { AttendanceRecord } from '@/lib/types';
import { loadAttendance, thisMonth, shiftMonth } from '@/modules/salary/payData';
import { CountUp } from '@/modules/dashboard/exec';
import { dayKind, codeColor, type Branch } from './scheduleSheet';
import { useMe, useSchedule } from './useSchedule';
import { ClaimName } from './ClaimName';

const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const ease = [0.22, 1, 0.36, 1] as const;

/**
 * Check-in page frame: a slim "today" banner on top, the check-in itself (children) right under it,
 * then my week and month numbers below, so the check-in button is never pushed down.
 * Shows only the signed-in person.
 */
export function MyShiftCard({ children, onOpenSchedule }: { children: ReactNode; onOpenSchedule?: () => void }) {
  const { profile } = useAuth();
  const ym = thisMonth();
  const today = bangkokToday();
  const cur = useSchedule(ym);
  // the week strip crosses into next month's tab only in the last 6 days of a month: load it only then
  const crosses = new Date(`${today}T12:00:00`).getDate() + 6 > new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
  const next = useSchedule(shiftMonth(ym, 1), crosses);
  const { me, claim, all } = useMe(cur.data);
  const [att, setAtt] = useState<AttendanceRecord[]>([]);

  useEffect(() => { if (profile) loadAttendance(profile.id, ym).then(setAtt); }, [profile, ym]);

  const week = useMemo(() => {
    if (!me) return [];
    const nextRow = next.data?.branches.flatMap((b) => b.people.map((p) => ({ p, b }))).find((x) => x.p.name === me.person.name);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() + i);
      const src = d.getMonth() + 1 === Number(ym.slice(5)) ? me : nextRow ? { person: nextRow.p, branch: nextRow.b } : null;
      return { d, value: src?.person.days[d.getDate() - 1] ?? '', branch: src?.branch ?? me.branch };
    });
  }, [me, next.data, today, ym]);

  const code = week[0]?.value ?? '';
  const kind = dayKind(code);
  const shift = me?.branch.codes.find((c) => c.code === code);

  const worked = new Set(att.filter((a) => a.check_in_at).map((a) => toBangkokDate(new Date(a.check_in_at!)))).size;
  const late = att.filter((a) => a.late_minutes > 0);
  const onTime = att.length ? Math.round(((att.length - late.length) / att.length) * 100) : 0;
  const planned = me ? me.person.days.filter((v) => dayKind(v) === 'work').length : 0;
  const offLeft = me ? me.person.days.slice(Number(today.slice(8))).filter((v) => dayKind(v) === 'off').length : 0;

  const off = kind === 'off';
  const title = cur.loading && !cur.data ? 'กำลังดูตารางงาน…' : !me ? 'วันนี้ต้องมาไหม?' : off ? 'วันนี้หยุด ไม่ต้องมา' : kind === 'work' ? 'วันนี้ต้องมาทำงาน' : 'วันนี้ยังไม่มีตาราง';

  return (
    <div className="space-y-3">
      {/* 1. Today, one line */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ ease }}
        className="m-card relative flex items-center gap-3 overflow-hidden p-2.5 pr-3"
        style={off ? { background: 'linear-gradient(120deg, rgb(20 184 166 / .14), var(--surface) 60%)' } : undefined}>
        <AnimatePresence mode="wait">
          <motion.span key={code || kind} initial={{ rotateY: -90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} exit={{ rotateY: 90, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18 }}
            className="grid h-12 min-w-12 shrink-0 place-items-center rounded-2xl px-2 text-lg font-black text-white shadow-md"
            style={{ background: off ? 'linear-gradient(150deg,#14b8a6,#0f766e)' : kind === 'work' ? codeColor(code, me?.branch.codes ?? []) : 'var(--ink-3)' }}>
            {off ? <motion.span animate={{ rotate: [0, -12, 0, 12, 0] }} transition={{ duration: 3, repeat: Infinity }}><Palmtree size={24} /></motion.span> : kind === 'work' ? code : '?'}
          </motion.span>
        </AnimatePresence>
        <div className="min-w-0 flex-1">
          <p className={`text-[16px] font-extrabold leading-tight ${off ? 'text-teal-700 dark:text-teal-300' : 'text-[var(--ink)]'}`}>{title}{off && ' 🌴'}</p>
          {me && kind === 'work' ? (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-[var(--ink-2)]">
              {shift?.start && <span className="num inline-flex items-center gap-1"><Clock size={13} />{shift.start}–{shift.end}</span>}
              {shift?.note && <span>{shift.note}</span>}
              <span className="inline-flex items-center gap-1"><MapPin size={13} />{me.branch.name}</span>
            </p>
          ) : !me && cur.data ? (
            <ClaimName all={all} claim={claim} label="แตะเพื่อเลือกชื่อของฉันในตาราง"
              className="mt-0.5 max-w-full rounded-full border-0 bg-[var(--brand-50)] py-0.5 pl-2.5 pr-7 text-[13px] font-semibold text-[var(--brand-600)] focus:ring-0" />
          ) : <p className="text-[13px] text-[var(--ink-3)]">{new Date(`${today}T00:00:00`).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })}</p>}
        </div>
        {onOpenSchedule && (
          <button onClick={onOpenSchedule} aria-label="ดูตารางงานทั้งเดือน" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--ink-2)] transition hover:bg-[var(--brand-50)] hover:text-[var(--brand)]">
            <CalendarRange size={20} />
          </button>
        )}
      </motion.div>

      {/* 2. The check-in itself */}
      {children}

      {/* 3. My week + month numbers, one card */}
      {(me || att.length > 0) && (
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, ease }} className="m-card p-4">
          {week.length > 0 && <>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-[var(--ink)]">7 วันข้างหน้า</h3>
              {onOpenSchedule && <button onClick={onOpenSchedule} className="inline-flex min-h-[36px] items-center text-sm font-semibold text-[var(--brand)]">ทั้งเดือน<ChevronRight size={16} /></button>}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {week.map(({ d, value, branch }, i) => <DayPill key={i} d={d} value={value} branch={branch} first={i === 0} i={i} />)}
            </div>
          </>}
          <div className={`grid grid-cols-4 divide-x divide-[var(--line)] ${week.length ? 'mt-4 border-t border-[var(--line)] pt-3' : ''}`}>
            <Num label="มาแล้ว" value={worked} unit={planned ? `/${planned}` : 'วัน'} />
            <Num label="ตรงเวลา" value={onTime} unit="%" tone={onTime >= 90 ? 'var(--success)' : onTime >= 70 ? '#D97706' : 'var(--danger)'} />
            <Num label="สาย" value={late.length} unit="ครั้ง" tone={late.length ? '#D97706' : undefined} />
            <Num label="หยุดเหลือ" value={offLeft} unit="วัน" />
          </div>
        </motion.section>
      )}
    </div>
  );
}

function DayPill({ d, value, branch, first, i }: { d: Date; value: string; branch: Branch; first: boolean; i: number }) {
  const k = dayKind(value);
  const col = k === 'work' ? codeColor(value, branch.codes) : '#94A3B8';
  return (
    <motion.div initial={{ opacity: 0, y: 12, rotateX: -70 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ delay: 0.2 + i * 0.05, ease }}
      className={`flex min-w-0 flex-col items-center rounded-2xl py-2 ${first ? 'text-white shadow-[0_8px_18px_rgb(var(--brand-rgb)/.3)]' : 'bg-[var(--bg)]'}`}
      style={first ? { background: 'var(--brand-grad)' } : undefined}>
      <span className={`text-[11px] font-semibold ${first ? 'text-white/85' : d.getDay() === 0 ? 'text-[var(--danger)]' : 'text-[var(--ink-3)]'}`}>{first ? 'วันนี้' : WD[d.getDay()]}</span>
      <span className={`num text-[17px] font-extrabold leading-tight ${first ? '' : 'text-[var(--ink)]'}`}>{d.getDate()}</span>
      <span className="mt-1 max-w-full truncate rounded-md px-1 text-[11px] font-bold"
        style={first ? { background: 'rgb(255 255 255 / .25)' } : { background: `${col}1f`, color: col }}>
        {k === 'off' ? 'หยุด' : k === 'work' ? value : '–'}
      </span>
    </motion.div>
  );
}

function Num({ label, value, unit, tone }: { label: string; value: number; unit: string; tone?: string }) {
  return (
    <div className="px-1 text-center">
      <p className="num text-[22px] font-extrabold leading-tight" style={{ color: tone ?? 'var(--ink)' }}>
        <CountUp value={value} format={(n) => String(Math.round(n))} /><span className="text-xs font-semibold text-[var(--ink-3)]">{unit}</span>
      </p>
      <p className="text-xs text-[var(--ink-3)]">{label}</p>
    </div>
  );
}
