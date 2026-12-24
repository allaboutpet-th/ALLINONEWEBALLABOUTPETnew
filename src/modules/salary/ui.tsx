import { useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Clock, LogIn, LogOut, Timer } from 'lucide-react';
import { formatBangkokTime, formatDuration } from '@/lib/timezone';
import { TiltCard, CountUp } from '@/modules/dashboard/exec';
import type { PayDay, PayResult } from './payRules';
import { monthRange, shiftMonth } from './payData';

export const baht = (n: number, d = 0) => `${n < 0 ? '−' : ''}฿${Math.abs(Number(n) || 0).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: 2 })}`;
const ease = [0.22, 1, 0.36, 1] as const;

/** ‹ พฤศจิกายน 2569 › with the native month picker under the label. */
export function MonthStepper({ value, onChange }: { value: string; onChange: (ym: string) => void }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)] p-1 shadow-[inset_0_0_0_1px_var(--line)]">
      <button aria-label="เดือนก่อน" onClick={() => onChange(shiftMonth(value, -1))} className="grid h-10 w-10 place-items-center rounded-full text-[var(--ink-2)] transition hover:bg-[var(--brand-50)] hover:text-[var(--brand)]"><ChevronLeft size={18} /></button>
      <label className="relative min-w-[9.5rem] cursor-pointer px-2 text-center text-[15px] font-bold text-[var(--ink)]">
        {monthRange(value).label}
        <input type="month" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="เลือกเดือน" className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <button aria-label="เดือนถัดไป" onClick={() => onChange(shiftMonth(value, 1))} className="grid h-10 w-10 place-items-center rounded-full text-[var(--ink-2)] transition hover:bg-[var(--brand-50)] hover:text-[var(--brand)]"><ChevronRight size={18} /></button>
    </div>
  );
}

/** Big gradient card with the net amount counting up. */
export function NetHero({ eyebrow, value, note, chips, action }: {
  eyebrow: string; value: number; note?: ReactNode; chips?: { label: string; value: string }[]; action?: ReactNode;
}) {
  return (
    <TiltCard className="rounded-[24px] p-5 text-white shadow-[0_18px_40px_rgb(var(--brand-rgb)/.35)] sm:p-7" >
      <div className="absolute inset-0" style={{ background: 'var(--brand-grad)' }} />
      <div className="sal-pixels absolute inset-0 opacity-60 [mask-image:linear-gradient(120deg,transparent_30%,#000)]" />
      <motion.div aria-hidden className="absolute -right-10 -top-10 h-44 w-44 rounded-[38px] border border-white/30 bg-white/10"
        animate={{ rotate: [12, 24, 12], y: [0, 8, 0] }} transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }} />
      <div className="relative">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="text-sm font-semibold text-white/85">{eyebrow}</p>
          {action}
        </div>
        <p className="num mt-1 text-[40px] font-extrabold leading-tight tracking-tight sm:text-[52px]">
          <CountUp value={value} format={(n) => baht(n, 2)} />
        </p>
        {note && <div className="mt-1 text-sm text-white/85">{note}</div>}
        {chips && (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {chips.map((c) => (
              <div key={c.label} className="rounded-2xl bg-white/15 px-3 py-2 backdrop-blur-sm">
                <p className="text-xs text-white/80">{c.label}</p>
                <p className="num text-base font-bold">{c.value}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </TiltCard>
  );
}

/** Income/deduction rows; each bar shows its share of gross pay. */
export function Breakdown({ rows, net }: { rows: { label: string; value: number; minus?: boolean; hint?: string }[]; net: number }) {
  const gross = rows.filter((r) => !r.minus).reduce((s, r) => s + r.value, 0) || 1;
  return (
    <div className="space-y-2.5">
      {rows.filter((r) => r.value > 0 || !r.minus).map((r, i) => (
        <div key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-[var(--ink-2)]">{r.label}{r.hint && <span className="ml-1 text-xs text-[var(--ink-3)]">{r.hint}</span>}</span>
            <span className={`num shrink-0 font-bold ${r.minus ? 'text-[var(--danger)]' : 'text-[var(--ink)]'}`}>{r.minus ? '−' : ''}{baht(r.value, 2)}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
            <motion.div className={`h-full rounded-full ${r.minus ? 'bg-[var(--danger)]' : 'bg-[var(--brand)]'}`}
              initial={{ width: 0 }} animate={{ width: `${Math.min(100, (r.value / gross) * 100)}%` }} transition={{ delay: 0.1 + i * 0.06, duration: 0.7, ease }} />
          </div>
        </div>
      ))}
      <div className="flex items-baseline justify-between border-t border-dashed border-[var(--line)] pt-3">
        <span className="font-bold text-[var(--ink)]">รับสุทธิ</span>
        <span className="num text-xl font-extrabold text-[var(--brand)]">{baht(net, 2)}</span>
      </div>
    </div>
  );
}

const STATUS: Record<string, [string, string]> = {
  draft: ['ร่าง', 'bg-slate-500/10 text-[var(--ink-2)]'],
  calculated: ['คำนวณแล้ว', 'bg-amber-500/15 text-amber-700 dark:text-amber-300'],
  paid: ['จ่ายแล้ว', 'bg-green-500/15 text-[var(--success)]'],
  locked: ['ล็อกแล้ว', 'bg-slate-800/10 text-[var(--ink)] dark:bg-white/10'],
  pending: ['รออนุมัติ', 'bg-amber-500/15 text-amber-700 dark:text-amber-300'],
  approved: ['อนุมัติ', 'bg-green-500/15 text-[var(--success)]'],
  active: ['กำลังผ่อน', 'bg-blue-500/15 text-[var(--link)]'],
  rejected: ['ปฏิเสธ', 'bg-red-500/10 text-[var(--danger)]'],
  closed: ['ปิดบัญชี', 'bg-slate-500/10 text-[var(--ink-2)]'],
  deducted: ['หักแล้ว', 'bg-blue-500/15 text-[var(--link)]'],
};
export function StatusPill({ status }: { status: string }) {
  const [label, cls] = STATUS[status] ?? [status, STATUS.draft[1]];
  return <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${cls}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{label}</span>;
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="กำลังโหลด">
      <div className="sal-skel h-40" />
      {Array.from({ length: rows }, (_, i) => <div key={i} className="sal-skel h-16" style={{ animationDelay: `${i * 0.12}s` }} />)}
    </div>
  );
}

const WEEK = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

type Tone = 'ok' | 'late' | 'ot' | 'wait' | 'off';
const TONE: Record<Tone, string> = {
  ok: 'bg-green-500/12 text-green-700 dark:text-green-300 ring-green-500/25',
  late: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-500/30',
  ot: 'bg-[var(--brand-50)] text-[var(--brand)] ring-[rgb(var(--brand-rgb)/.35)]',
  wait: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 ring-violet-500/30',
  off: 'text-[var(--ink-3)] ring-transparent',
};
const toneOf = (d?: PayDay): Tone => !d ? 'off' : d.otPending > 0 ? 'wait' : d.att.late_minutes > 0 ? 'late' : d.ot > 0 ? 'ot' : 'ok';

/**
 * Month grid of one person's work days with pay per day. Tap a day for its times.
 * With `pick`, days become toggles (used to choose days for an advance).
 */
export function PayCalendar({ ym, days, pick, drawn }: {
  ym: string; days: PayDay[]; drawn?: Record<string, { amount: number; pending: boolean }>;
  pick?: { selected: Set<string>; blocked: Set<string>; onToggle: (date: string) => void };
}) {
  const [open, setOpen] = useState<string | null>(null);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const count = new Date(y, m, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)];
  const sel = open ? byDate.get(open) : undefined;
  const selDrawn = open ? drawn?.[open] : undefined;

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {WEEK.map((w, i) => <div key={w} className={`pb-1 text-center text-xs font-semibold ${i === 0 ? 'text-[var(--danger)]' : 'text-[var(--ink-3)]'}`}>{w}</div>)}
        {cells.map((date, i) => {
          if (!date) return <div key={`e${i}`} />;
          const d = byDate.get(date);
          const tone = toneOf(d);
          const picked = pick?.selected.has(date);
          const blocked = pick?.blocked.has(date);
          const dr = drawn?.[date];
          return (
            <motion.button key={date} type="button" disabled={!!blocked || (!pick && !d && !dr)}
              initial={{ opacity: 0, scale: 0.6, rotateX: -60 }} animate={{ opacity: 1, scale: 1, rotateX: 0 }}
              transition={{ delay: Math.min(i * 0.012, 0.4), duration: 0.35, ease }}
              whileHover={d || pick ? { y: -2, scale: 1.04 } : undefined} whileTap={{ scale: 0.94 }}
              onClick={() => (pick ? pick.onToggle(date) : setOpen(open === date ? null : date))}
              className={`relative flex aspect-square min-h-[42px] flex-col items-center justify-center rounded-xl text-sm ring-1 ring-inset transition-colors sm:aspect-[1.15] ${TONE[tone]}
                ${picked ? '!bg-[var(--brand)] !text-white !ring-[var(--brand)] shadow-[0_6px_14px_rgb(var(--brand-rgb)/.35)]' : ''}
                ${blocked ? 'opacity-40 line-through' : ''} ${open === date ? 'ring-2 !ring-[var(--brand)]' : ''}`}>
              <span className="num font-bold leading-none">{Number(date.slice(8))}</span>
              {d && <span className="num mt-0.5 hidden text-[10px] font-semibold leading-none opacity-80 sm:block">{d.base > 0 ? baht(d.base) : `${d.hours.toFixed(1)}ชม.`}</span>}
              {d && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-current sm:hidden" />}
              {dr && !pick && <span title={`เบิกแล้ว ${baht(dr.amount)}`} className={`absolute right-0.5 top-0.5 rounded px-1 text-[9px] font-black leading-tight ${dr.pending ? 'bg-slate-300 text-slate-700' : 'bg-amber-400 text-amber-950'}`}>เบิก</span>}
            </motion.button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ink-3)]">
        {([['ok', 'มาทำงาน'], ['late', 'สาย'], ['ot', 'มี OT'], ['wait', 'OT รออนุมัติ']] as [Tone, string][]).map(([t, l]) => (
          <span key={t} className="flex items-center gap-1.5"><span className={`h-3 w-3 rounded ring-1 ring-inset ${TONE[t]}`} />{l}</span>
        ))}
      </div>

      <AnimatePresence>
        {(sel || selDrawn) && !pick && (
          <motion.div key={open} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="mt-3 rounded-2xl bg-[var(--bg)] p-4 ring-1 ring-inset ring-[var(--line)]">
              <p className="font-bold text-[var(--ink)]">{new Date(`${open}T00:00:00`).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              {selDrawn && <p className="mt-2 rounded-xl bg-amber-400/20 px-3 py-2 text-sm font-bold text-amber-900 dark:text-amber-200">เบิกไปแล้วในวันนี้ {baht(selDrawn.amount, 2)}{selDrawn.pending ? ' (รออนุมัติ)' : ' · ถูกหักตามงวดที่ตั้งไว้'}</p>}
              {sel && <><div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <Fact icon={<LogIn size={14} />} label="เข้า" value={formatBangkokTime(sel.att.check_in_at!)} />
                <Fact icon={<LogOut size={14} />} label="ออก" value={sel.att.check_out_at ? formatBangkokTime(sel.att.check_out_at) : 'ไม่ได้เช็คเอาท์'} />
                <Fact icon={<Clock size={14} />} label="ชั่วโมง" value={`${sel.hours.toFixed(2)} ชม.`} />
                {sel.base > 0 && <Fact icon={<Timer size={14} />} label="ค่าแรงวันนี้" value={baht(sel.base, 2)} />}
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                {sel.att.late_minutes > 0 && <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-amber-700 dark:text-amber-300">สาย {formatDuration(sel.att.late_minutes)} · หัก {baht(sel.late)}</span>}
                {sel.att.early_leave_minutes > 0 && <span className="rounded-full bg-slate-500/10 px-2.5 py-1 text-[var(--ink-2)]">ออกก่อน {formatDuration(sel.att.early_leave_minutes)} · ไม่หักเงิน</span>}
                {sel.ot > 0 && <span className="rounded-full bg-[var(--brand-50)] px-2.5 py-1 text-[var(--brand)]">OT {formatDuration(sel.att.ot_minutes)} · +{baht(sel.ot, 2)}</span>}
                {sel.otPending > 0 && <span className="rounded-full bg-violet-500/12 px-2.5 py-1 text-violet-700 dark:text-violet-300">OT รออนุมัติ +{baht(sel.otPending, 2)} (ยังไม่นับ)</span>}
              </div></>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[var(--surface)] px-3 py-2 ring-1 ring-inset ring-[var(--line)]">
      <p className="flex items-center gap-1 text-xs text-[var(--ink-3)]">{icon}{label}</p>
      <p className="num font-bold text-[var(--ink)]">{value}</p>
    </div>
  );
}

/** Standard rows for a pay result or a saved salary record. */
export function payRows(x: { base: number; ot: number; late: number; early: number; advance: number; loan: number; payType?: string }) {
  return [
    { label: x.payType === 'daily' ? 'ค่าแรงตามชั่วโมง' : 'เงินเดือน', value: x.base },
    { label: 'OT', value: x.ot },
    { label: 'มาสาย', value: x.late, minus: true, hint: '฿10 / 5 นาที' },
    { label: 'ออกก่อนเวลา', value: x.early, minus: true },
    { label: 'งวดเบิกล่วงหน้า', value: x.advance, minus: true },
    { label: 'งวดสินเชื่อ', value: x.loan, minus: true },
  ];
}

/** Every deduction of the month: which day, why, how much. */
export function DeductionList({ pay }: { pay: PayResult }) {
  const rows = [
    ...pay.days.flatMap((d) => [
      d.late > 0 && { key: `l${d.att.id}`, date: d.date, kind: 'มาสาย', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
        why: `เข้างาน ${formatBangkokTime(d.att.check_in_at!)} สาย ${formatDuration(d.att.late_minutes)} (฿10 × ${Math.floor(d.att.late_minutes / 5)})`, amount: d.late },
      d.early > 0 && { key: `e${d.att.id}`, date: d.date, kind: 'ออกก่อน', tone: 'bg-slate-500/10 text-[var(--ink-2)]',
        why: `ออก ${d.att.check_out_at ? formatBangkokTime(d.att.check_out_at) : '—'} ก่อนเวลา ${formatDuration(d.att.early_leave_minutes)}`, amount: d.early },
    ]),
    ...pay.advanceItems.map((i) => ({ key: i.id, date: i.date ?? '', kind: 'เบิก', tone: 'bg-[var(--brand-50)] text-[var(--brand)]', why: i.label ?? 'งวดเบิกล่วงหน้า', amount: Number(i.amount) })),
    ...pay.loanItems.map((i) => ({ key: i.id, date: i.date ?? '', kind: 'สินเชื่อ', tone: 'bg-blue-500/15 text-[var(--link)]', why: i.label ?? 'งวดสินเชื่อ', amount: Number(i.amount) })),
  ].filter(Boolean) as { key: string; date: string; kind: string; tone: string; why: string; amount: number }[];
  rows.sort((a, b) => a.date.localeCompare(b.date));

  if (!rows.length) return <p className="py-4 text-center text-sm text-[var(--ink-3)]">เดือนนี้ไม่โดนหักเลย 🎉</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r, i) => (
        <motion.li key={r.key} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i * 0.04, 0.4) }}
          className="flex items-center gap-3 rounded-2xl bg-[var(--bg)] p-3 ring-1 ring-inset ring-[var(--line)]">
          <span className="grid w-11 shrink-0 place-items-center rounded-xl bg-[var(--surface)] py-1 text-center ring-1 ring-inset ring-[var(--line)]">
            <span className="num text-base font-extrabold leading-tight text-[var(--ink)]">{r.date ? Number(r.date.slice(8, 10)) : '—'}</span>
            <span className="text-[10px] text-[var(--ink-3)]">{r.date ? new Date(`${r.date}T00:00:00`).toLocaleDateString('th-TH', { month: 'short' }) : ''}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${r.tone}`}>{r.kind}</span>
            <span className="mt-0.5 block text-sm text-[var(--ink-2)]">{r.why}</span>
          </span>
          <span className="num shrink-0 font-bold text-[var(--danger)]">−{baht(r.amount, 2)}</span>
        </motion.li>
      ))}
      <li className="flex justify-between px-1 pt-1 text-sm font-bold text-[var(--ink)]"><span>รวมหัก {rows.length} รายการ</span><span className="num text-[var(--danger)]">−{baht(rows.reduce((s, r) => s + r.amount, 0), 2)}</span></li>
    </ul>
  );
}
