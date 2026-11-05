import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, Clock, Coffee, MapPin, Timer, TrendingUp, Palmtree } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { bangkokToday, toBangkokDate } from '@/lib/timezone';
import type { AttendanceRecord } from '@/lib/types';
import { loadAttendance, thisMonth, shiftMonth } from '@/modules/salary/payData';
import { CountUp } from '@/modules/dashboard/exec';
import { dayKind, codeColor, type Branch } from './scheduleSheet';
import { useMe, useSchedule } from './useSchedule';
import { LeaveList } from './WorkSchedule';

const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const ease = [0.22, 1, 0.36, 1] as const;

/**
 * Check-in page top: do I work today (from the schedule sheet), my next two weeks,
 * and my own attendance this month. Only ever shows the signed-in person.
 */
export function MyShiftCard({ onOpenSchedule }: { onOpenSchedule?: () => void }) {
  const { profile } = useAuth();
  const ym = thisMonth();
  const today = bangkokToday();
  const cur = useSchedule(ym);
  const next = useSchedule(shiftMonth(ym, 1)); // the two-week strip can cross into next month
  const { me, pick, all } = useMe(cur.data);
  const [att, setAtt] = useState<AttendanceRecord[]>([]);

  useEffect(() => { if (profile) loadAttendance(profile.id, ym).then(setAtt); }, [profile, ym]);

  // Next 14 days of my codes, joined across this month and the next tab.
  const strip = useMemo(() => {
    if (!me) return [];
    const nextRow = next.data?.branches.flatMap((b) => b.people.map((p) => ({ p, b }))).find((x) => x.p.name === me.person.name);
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() + i);
      const inThis = d.getMonth() + 1 === Number(ym.slice(5));
      const src = inThis ? me : nextRow ? { person: nextRow.p, branch: nextRow.b } : null;
      return { d, value: src?.person.days[d.getDate() - 1] ?? '', branch: src?.branch ?? me.branch };
    });
  }, [me, next.data, today, ym]);

  const todayCode = strip[0]?.value ?? '';
  const kind = dayKind(todayCode);
  const shift = me?.branch.codes.find((c) => c.code === todayCode);

  // Month stats from my own check-ins.
  const days = new Set(att.filter((a) => a.check_in_at).map((a) => toBangkokDate(new Date(a.check_in_at!)))).size;
  const late = att.filter((a) => a.late_minutes > 0);
  const onTime = days ? Math.round(((att.length - late.length) / att.length) * 100) : 0;
  const lateMin = late.reduce((s, a) => s + a.late_minutes, 0);
  const otH = att.reduce((s, a) => s + (a.ot_minutes || 0), 0) / 60;
  const restLeft = me ? me.person.days.slice(Number(today.slice(8))).filter((v) => dayKind(v) === 'off').length : 0;
  const planned = me ? me.person.days.filter((v) => dayKind(v) === 'work').length : 0;

  return (
    <div className="space-y-3">
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ease }}
        className={`relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_16px_36px_rgb(var(--brand-rgb)/.28)] sm:p-6 ${kind === 'off' ? '' : ''}`}
        style={{ background: kind === 'off' ? 'linear-gradient(150deg,#14b8a6,#0f766e)' : 'var(--brand-grad)' }}>
        <div aria-hidden className="absolute inset-0 opacity-50 [mask-image:linear-gradient(110deg,transparent_35%,#000)]" style={{ backgroundImage: 'radial-gradient(rgb(255 255 255/.25) 1.2px, transparent 1.3px)', backgroundSize: '11px 11px' }} />
        {kind === 'off' && [0, 1, 2, 3, 4].map((i) => (
          <motion.span key={i} aria-hidden className="absolute text-2xl" style={{ left: `${15 + i * 18}%`, top: '70%' }}
            animate={{ y: [-4, -40, -4], rotate: [0, 18, 0], opacity: [0.4, 1, 0.4] }} transition={{ duration: 4 + i, repeat: Infinity, delay: i * 0.6 }}>{['🌴', '☀️', '🍹', '😴', '🎉'][i]}</motion.span>
        ))}

        <div className="relative flex items-start gap-4">
          <motion.div key={todayCode} initial={{ rotateY: -90, scale: 0.6 }} animate={{ rotateY: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 16 }}
            className="grid h-20 w-20 shrink-0 place-items-center rounded-3xl bg-white/20 text-3xl font-black shadow-[inset_0_0_0_1px_rgb(255_255_255/.35)] backdrop-blur-sm [transform-style:preserve-3d] sm:h-24 sm:w-24 sm:text-4xl">
            {kind === 'off' ? <Palmtree size={40} /> : kind === 'work' ? <span className="max-w-full truncate px-1">{todayCode}</span> : '?'}
          </motion.div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white/85">วันนี้ · {new Date(`${today}T00:00:00`).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            <AnimatePresence mode="wait">
              <motion.p key={kind + todayCode} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-0.5 text-[26px] font-extrabold leading-tight sm:text-[32px]">
                {cur.loading && !cur.data ? 'กำลังดูตารางงาน…' : !me ? 'ยังไม่เจอชื่อคุณในตาราง' : kind === 'off' ? 'วันนี้หยุด ไม่ต้องมา 🎉' : kind === 'work' ? 'วันนี้ต้องมาทำงาน' : 'ยังไม่มีตารางวันนี้'}
              </motion.p>
            </AnimatePresence>
            {me && kind === 'work' && (
              <div className="mt-2 flex flex-wrap gap-2 text-sm font-semibold">
                {shift?.start && <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1"><Clock size={14} />เข้า {shift.start} · เลิก {shift.end}</span>}
                {shift?.note && <span className="rounded-full bg-white/20 px-3 py-1">{shift.note}</span>}
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1"><MapPin size={14} />{me.branch.name}</span>
              </div>
            )}
            {!me && cur.data && (
              <select onChange={(e) => pick(e.target.value || null)} defaultValue="" aria-label="เลือกชื่อของฉันในตาราง" className="mt-2 rounded-full border-0 bg-white/25 py-1.5 pl-3 pr-8 text-sm font-semibold text-white focus:ring-0 [&>option]:text-black">
                <option value="">เลือกชื่อของฉันในตาราง…</option>
                {all.map((p) => <option key={p.row} value={p.name}>{p.name}</option>)}
              </select>
            )}
          </div>
        </div>

        {strip.length > 0 && (
          <div className="no-scrollbar relative mt-5 flex gap-2 overflow-x-auto pb-1">
            {strip.map(({ d, value, branch }, i) => <DayPill key={i} d={d} value={value} branch={branch} first={i === 0} i={i} />)}
          </div>
        )}
        {onOpenSchedule && (
          <button onClick={onOpenSchedule} className="relative mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-white/90 hover:text-white"><CalendarDays size={16} />ดูตารางงานทั้งเดือน ›</button>
        )}
      </motion.div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat i={0} icon={<CalendarDays size={18} />} label="มาทำงานเดือนนี้" value={days} suffix={planned ? ` / ${planned} วัน` : ' วัน'} />
        <Stat i={1} icon={<TrendingUp size={18} />} label="ตรงเวลา" value={onTime} suffix="%" ring={onTime} />
        <Stat i={2} icon={<Timer size={18} />} label="สายรวม" value={lateMin} suffix={` นาที · ${late.length} ครั้ง`} warn={lateMin > 0} />
        <Stat i={3} icon={<Coffee size={18} />} label="วันหยุดที่เหลือ" value={restLeft} suffix={` วัน · OT ${otH.toFixed(1)} ชม.`} />
      </div>
      {me && cur.data && <div className="m-card p-4"><LeaveList data={cur.data} only={me.person.name} /></div>}
    </div>
  );
}

function DayPill({ d, value, branch, first, i }: { d: Date; value: string; branch: Branch; first: boolean; i: number }) {
  const k = dayKind(value);
  const col = k === 'work' ? codeColor(value, branch.codes) : undefined;
  return (
    <motion.div initial={{ opacity: 0, y: 16, rotateX: -70 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ delay: 0.15 + i * 0.04, ease }}
      className={`flex w-[3.6rem] shrink-0 flex-col items-center rounded-2xl py-2 ${first ? 'bg-white text-[var(--ink)] shadow-lg' : k === 'off' ? 'bg-black/15' : 'bg-white/15'}`}>
      <span className={`text-[11px] font-semibold ${first ? 'text-[var(--brand)]' : 'text-white/80'}`}>{first ? 'วันนี้' : WD[d.getDay()]}</span>
      <span className="num text-lg font-extrabold leading-tight">{d.getDate()}</span>
      <span className="mt-0.5 max-w-full truncate rounded-full px-1.5 text-[11px] font-bold"
        style={first && col ? { background: `${col}1f`, color: col } : undefined}>{k === 'off' ? 'หยุด' : k === 'work' ? value : '–'}</span>
    </motion.div>
  );
}

function Stat({ icon, label, value, suffix, ring, warn, i }: { icon: React.ReactNode; label: string; value: number; suffix: string; ring?: number; warn?: boolean; i: number }) {
  const c = 2 * Math.PI * 16;
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06, ease }} whileHover={{ y: -3 }}
      className="m-card flex items-center gap-3 p-3 sm:p-4">
      {ring !== undefined ? (
        <span className="relative grid h-11 w-11 shrink-0 place-items-center">
          <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90"><circle cx="20" cy="20" r="16" fill="none" stroke="var(--line)" strokeWidth="5" />
            <motion.circle cx="20" cy="20" r="16" fill="none" stroke="var(--success)" strokeWidth="5" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - ring / 100) }} transition={{ duration: 1, ease }} /></svg>
          <span className="text-[var(--success)]">{icon}</span>
        </span>
      ) : <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${warn ? 'bg-amber-500/15 text-amber-600' : 'bg-[var(--brand-50)] text-[var(--brand)]'}`}>{icon}</span>}
      <span className="min-w-0">
        <span className="block text-xs text-[var(--ink-3)]">{label}</span>
        <span className="num block text-xl font-extrabold text-[var(--ink)]"><CountUp value={value} format={(n) => String(Math.round(n))} /><span className="text-xs font-semibold text-[var(--ink-3)]">{suffix}</span></span>
      </span>
    </motion.div>
  );
}
