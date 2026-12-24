import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Calculator, RefreshCw, ReceiptText, ChevronRight, Info } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { SalaryRecord } from '@/lib/types';
import { Panel } from '@/modules/dashboard/exec';
import { estimate, type PayResult } from './payRules';
import { loadPay, monthRange, thisMonth } from './payData';
import { Breakdown, DeductionList, MonthStepper, NetHero, PayCalendar, Skeleton, StatusPill, baht, payRows } from './ui';
import { SalaryDetailModal } from './components/SalaryDetailModal';

/** Staff view: only my own pay. Live estimate from my check-ins, my saved slips, a what-if calculator. */
export function MySalary() {
  const { profile } = useAuth();
  const [ym, setYm] = useState(thisMonth);
  const [pay, setPay] = useState<PayResult | null>(null);
  const [slips, setSlips] = useState<SalaryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<SalaryRecord | null>(null);
  const { start, label } = monthRange(ym);

  const run = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    const [p, s] = await Promise.all([
      loadPay(profile.id, profile, ym),
      supabase.from('salary_records').select('*').eq('user_id', profile.id).order('period_start', { ascending: false }).limit(12),
    ]);
    setPay(p);
    setSlips((s.data ?? []) as SalaryRecord[]);
    setLoading(false);
  }, [profile, ym]);

  useEffect(() => { run(); }, [run]);

  const slip = slips.find((s) => s.period_start === start);
  if (!profile) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthStepper value={ym} onChange={setYm} />
        <motion.button whileTap={{ scale: 0.95 }} onClick={run} disabled={loading}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--brand)] px-5 font-semibold text-white shadow-[0_6px_16px_rgb(var(--brand-rgb)/.3)] disabled:opacity-70">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />คำนวณเงินเดือนของฉัน
        </motion.button>
      </div>

      {loading || !pay ? <Skeleton rows={3} /> : (
        <>
          <NetHero eyebrow={slip ? `สลิปเดือน${label}` : `ประมาณการเดือน${label}`} value={slip ? Number(slip.net_pay) : pay.net}
            action={slip && <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold">{slip.is_locked ? 'ล็อกแล้ว' : slip.status === 'paid' ? 'จ่ายแล้ว' : 'หัวหน้าคำนวณแล้ว'}</span>}
            note={slip ? `ตามที่หัวหน้าบันทึก · ยอดจากเช็คอินตอนนี้ ${baht(pay.net, 2)}` : 'คิดจากเช็คอินจริงถึงวันนี้ ยอดจริงรอหัวหน้าคำนวณ'}
            chips={[
              { label: 'วันทำงาน', value: `${pay.workDays} วัน` },
              { label: pay.payType === 'daily' ? 'ค่าแรง' : 'เงินเดือน', value: baht(pay.base) },
              { label: 'OT', value: baht(pay.ot) },
              { label: 'หักรวม', value: baht(pay.late + pay.early + pay.advance + pay.loan) },
            ]} />

          {pay.otPending > 0 && (
            <p className="flex items-start gap-2 rounded-2xl bg-violet-500/10 p-3 text-sm text-violet-700 dark:text-violet-300"><Info size={16} className="mt-0.5 shrink-0" />OT รออนุมัติ {baht(pay.otPending, 2)} จะนับเมื่อหัวหน้าอนุมัติ</p>
          )}

          <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
            <Panel eyebrow="แตะวันเพื่อดูเวลา" title="ปฏิทินทำงานของฉัน"><PayCalendar ym={ym} days={pay.days} drawn={pay.drawn} /></Panel>
            <Panel eyebrow={pay.payType === 'daily' ? `วันละ ${baht(pay.baseRate)} · ชม.ละ ${baht(pay.hourly, 2)}` : `เดือนละ ${baht(pay.baseRate)}`} title="ที่มาของยอด">
              <Breakdown rows={payRows(pay)} net={pay.net} />
            </Panel>
          </div>

          <Panel eyebrow="วันไหน เพราะอะไร" title="รายการที่โดนหัก"><DeductionList pay={pay} /></Panel>

          <PayCalc key={`${start}-${pay.net}`} pay={pay} />

          <Panel eyebrow="ย้อนหลัง 12 เดือน" title="สลิปของฉัน">
            {slips.length === 0 ? <p className="py-6 text-center text-sm text-[var(--ink-3)]">ยังไม่มีสลิปที่หัวหน้าบันทึก</p> : (
              <ul className="divide-y divide-[var(--line)]">
                {slips.map((s) => (
                  <li key={s.id}>
                    <button onClick={() => setOpen(s)} className="flex w-full items-center gap-3 rounded-xl px-1 py-3 text-left transition hover:bg-[var(--bg)]">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--brand-50)] text-[var(--brand)]"><ReceiptText size={18} /></span>
                      <span className="min-w-0 flex-1 font-semibold text-[var(--ink)]">{monthRange(s.period_start.slice(0, 7)).label}<span className="block text-xs font-normal text-[var(--ink-3)]">{s.work_days} วันทำงาน</span></span>
                      <span className="flex flex-col items-end gap-1"><span className="num font-extrabold text-[var(--ink)]">{baht(Number(s.net_pay), 2)}</span><StatusPill status={s.is_locked ? 'locked' : s.status} /></span>
                      <ChevronRight size={18} className="text-[var(--ink-3)]" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}

      {open && <SalaryDetailModal record={open} canEdit={false} onClose={() => setOpen(null)} onUpdated={run} />}
    </div>
  );
}

/** What-if calculator: starts from this month's real numbers, staff can change any of them. */
function PayCalc({ pay }: { pay: PayResult }) {
  const { profile } = useAuth();
  const init = { days: pay.workDays, hoursPerDay: 8, otHours: Math.round((pay.days.reduce((s, d) => s + d.att.ot_minutes, 0) / 60) * 10) / 10, lateMinutes: pay.days.reduce((s, d) => s + d.att.late_minutes, 0), deductions: pay.advance + pay.loan };
  const [v, setV] = useState(init);
  const r = estimate(profile ?? {}, v);
  const field = (k: keyof typeof v, labelText: string, step = 1, hide = false) => hide ? null : (
    <label key={k} className="block">
      <span className="text-xs font-semibold text-[var(--ink-3)]">{labelText}</span>
      <div className="mt-1 flex items-center rounded-2xl bg-[var(--bg)] ring-1 ring-inset ring-[var(--line)] focus-within:ring-2 focus-within:ring-[var(--brand)]">
        <button type="button" aria-label={`ลด${labelText}`} onClick={() => setV({ ...v, [k]: Math.max(0, +(v[k] - step).toFixed(2)) })} className="h-11 w-11 shrink-0 text-lg font-bold text-[var(--ink-2)]">−</button>
        <input type="number" inputMode="decimal" min={0} step={step} value={v[k]} onChange={(e) => setV({ ...v, [k]: Math.max(0, Number(e.target.value) || 0) })}
          className="num w-full min-w-0 bg-transparent text-center text-lg font-bold text-[var(--ink)] outline-none" />
        <button type="button" aria-label={`เพิ่ม${labelText}`} onClick={() => setV({ ...v, [k]: +(v[k] + step).toFixed(2) })} className="h-11 w-11 shrink-0 text-lg font-bold text-[var(--ink-2)]">+</button>
      </div>
    </label>
  );
  return (
    <Panel eyebrow="ลองเปลี่ยนตัวเลขดู" title={<><Calculator size={18} className="text-[var(--brand)]" />เครื่องคิดเงินเดือน</>}
      action={<button onClick={() => setV(init)} className="text-sm font-semibold text-[var(--brand)]">รีเซ็ต</button>}>
      <div className="grid gap-5 md:grid-cols-[1fr_16rem]">
        <div className="grid grid-cols-2 gap-3">
          {field('days', 'วันทำงาน', 1, r.payType !== 'daily')}
          {field('hoursPerDay', 'ชั่วโมงต่อวัน', 0.5, r.payType !== 'daily')}
          {field('otHours', 'ชั่วโมง OT', 0.5)}
          {field('lateMinutes', 'นาทีที่สายรวม', 5)}
          {field('deductions', 'งวดเบิก/สินเชื่อ', 100)}
        </div>
        <div className="flex flex-col justify-center rounded-2xl p-4 text-white" style={{ background: 'var(--brand-grad)' }}>
          <p className="text-sm text-white/85">ได้ประมาณ</p>
          <AnimatePresence mode="popLayout">
            <motion.p key={r.net} initial={{ opacity: 0, y: 10, rotateX: -50 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} exit={{ opacity: 0, y: -10 }} className="num text-3xl font-extrabold">{baht(r.net, 2)}</motion.p>
          </AnimatePresence>
          <div className="mt-2 space-y-0.5 text-xs text-white/85">
            <p>{r.payType === 'daily' ? 'ค่าแรง' : 'เงินเดือน'} {baht(r.base, 2)}</p>
            <p>OT +{baht(r.ot, 2)}</p>
            <p>สาย −{baht(r.late)} · งวด −{baht(v.deductions)}</p>
          </div>
        </div>
      </div>
    </Panel>
  );
}
