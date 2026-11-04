import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, EyeOff, Wallet, ChevronRight, TrendingDown, CalendarCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { CountUp } from '@/modules/dashboard/exec';
import { loadPay, monthRange, thisMonth } from '@/modules/salary/payData';
import type { PayResult } from '@/modules/salary/payRules';
import { baht } from '@/modules/salary/ui';

const DOTS = '••••••';

/**
 * Home card: my pay so far this month. Hidden by default like a wallet balance.
 * Daily staff: grows with each worked day. Monthly staff: full salary, drops only when deducted.
 */
export function SalaryCard({ onOpen }: { onOpen: () => void }) {
  const { profile } = useAuth();
  const key = `aap:sal-show:${profile?.id}`;
  const [show, setShow] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  const [pay, setPay] = useState<PayResult | null>(null);
  const ym = thisMonth();

  // Fetch only once revealed: nothing about pay loads while it is hidden.
  useEffect(() => {
    if (show && profile && !pay) loadPay(profile.id, profile, ym).then(setPay).catch(() => setPay(null));
  }, [show, profile, pay, ym]);

  const toggle = () => {
    const next = !show;
    setShow(next);
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* private mode */ }
  };

  const ded = pay ? pay.late + pay.early + pay.advance + pay.loan : 0;
  const ready = show && pay;

  return (
    <motion.div initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="m-card relative overflow-hidden p-5 shadow-[0_6px_24px_rgba(17,24,39,.08)]">
      <div aria-hidden className="pointer-events-none absolute -right-4 -top-4 h-32 w-48 [mask-image:radial-gradient(circle_at_top_right,#000,transparent_70%)]"
        style={{ backgroundImage: 'radial-gradient(rgb(var(--brand-rgb) / .28) 1.3px, transparent 1.4px)', backgroundSize: '10px 10px' }} />

      <div className="relative flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-[var(--brand-50)] text-[var(--brand)]"><Wallet size={18} /></span>
        <span className="text-[15px] font-semibold text-[var(--ink)]">เงินเดือนของฉัน</span>
        <span className="rounded-full bg-[var(--brand-50)] px-2.5 py-0.5 text-xs font-semibold text-[var(--brand-600)]">{monthRange(ym).label}</span>
      </div>

      <div className="relative mt-3 flex items-end justify-between gap-3">
        <button onClick={onOpen} className="group min-w-0 text-left" aria-label="ดูรายละเอียดเงินเดือน">
          <p className="flex items-center gap-1 text-xs text-[var(--ink-2)]">
            {pay?.payType === 'daily' ? 'ค่าแรงสะสมถึงวันนี้' : 'ยอดที่จะได้รับเดือนนี้'}
            <ChevronRight size={14} className="transition group-hover:translate-x-0.5" />
          </p>
          <div className="h-[36px] overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              {ready ? (
                <motion.p key="v" initial={{ y: 28, opacity: 0, filter: 'blur(6px)' }} animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }} exit={{ y: -28, opacity: 0 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="num truncate text-[28px] font-extrabold leading-[36px] text-[var(--ink)]">
                  <CountUp value={pay.net} format={(n) => baht(n, 2)} />
                </motion.p>
              ) : (
                <motion.p key="h" initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -28, opacity: 0 }} transition={{ duration: 0.3 }}
                  className="num flex items-center gap-1 text-[28px] font-extrabold leading-[36px] tracking-[.12em] text-[var(--ink)]">
                  ฿<span className={show ? 'animate-pulse' : ''}>{DOTS}</span>
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--ink-2)]">
            <span className="inline-flex items-center gap-1"><CalendarCheck size={13} />ทำงาน <b className="num text-[var(--ink)]">{ready ? pay.workDays : '•'}</b> วัน</span>
            <span className="inline-flex items-center gap-1"><TrendingDown size={13} />หัก <b className={`num ${ready && ded > 0 ? 'text-[var(--danger)]' : 'text-[var(--ink)]'}`}>{ready ? baht(ded) : '฿•••'}</b></span>
            {ready && pay.otPending > 0 && <span className="text-violet-600 dark:text-violet-300">OT รออนุมัติ {baht(pay.otPending)}</span>}
          </div>
        </button>

        <motion.button whileTap={{ scale: 0.92 }} onClick={toggle} aria-pressed={show}
          className="m-btn relative shrink-0 gap-1.5 overflow-hidden px-4 text-[15px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={show ? 'off' : 'on'} initial={{ rotateX: -90, opacity: 0 }} animate={{ rotateX: 0, opacity: 1 }} exit={{ rotateX: 90, opacity: 0 }} transition={{ duration: 0.2 }}
              className="inline-flex items-center gap-1.5">
              {show ? <EyeOff size={18} /> : <Eye size={18} />}{show ? 'ปิดเงินเดือน' : 'เปิดเงินเดือน'}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      </div>
    </motion.div>
  );
}
