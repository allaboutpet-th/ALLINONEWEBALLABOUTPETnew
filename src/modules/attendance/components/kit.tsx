import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

/** Shared look for the attendance tabs: same card, header, pills and buttons as History / Calendar. */

export function Section({ icon, title, sub, action, children, className = '' }: {
  icon?: ReactNode; title: string; sub?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className={`m-card overflow-hidden ${className}`}
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--line)] p-4">
        {icon && <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]">{icon}</span>}
        <div className="min-w-[9rem] flex-1">
          <h3 className="truncate text-lg font-bold text-[var(--ink)]">{title}</h3>
          {sub && <p className="truncate text-sm text-[var(--ink-3)]">{sub}</p>}
        </div>
        {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
      </header>
      {children}
    </motion.section>
  );
}

export function PrimaryBtn({ children, onClick, icon }: { children: ReactNode; onClick: () => void; icon?: ReactNode }) {
  return (
    <button onClick={onClick} className="m-btn inline-flex min-h-[44px] items-center gap-1.5 !rounded-full px-4 text-sm">
      {icon}{children}
    </button>
  );
}

export function GhostBtn({ children, onClick, icon }: { children: ReactNode; onClick: () => void; icon?: ReactNode }) {
  return (
    <button onClick={onClick} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)] transition hover:text-[var(--ink)]">
      {icon}{children}
    </button>
  );
}

export function IconBtn({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--ink-3)] transition active:scale-95 ${danger ? 'hover:bg-red-500/10 hover:text-[var(--danger)]' : 'hover:bg-[var(--brand-50)] hover:text-[var(--brand)]'}`}
    >
      {children}
    </button>
  );
}

const PILL = {
  pending: ['รออนุมัติ', 'bg-amber-500/15 text-amber-700 dark:text-amber-400'],
  approved: ['อนุมัติแล้ว', 'bg-green-500/10 text-[var(--success)]'],
  rejected: ['ไม่อนุมัติ', 'bg-red-500/10 text-[var(--danger)]'],
} as const;

export function StatusPill({ status }: { status: string }) {
  const [label, cls] = PILL[status as keyof typeof PILL] ?? [status, 'bg-[var(--line)] text-[var(--ink-2)]'];
  return <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{label}</span>;
}

export function Tag({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'brand' | 'danger' | 'ok' | 'info' }) {
  const cls = {
    muted: 'bg-[var(--bg)] text-[var(--ink-2)]',
    brand: 'bg-[var(--brand-50)] text-[var(--brand)]',
    danger: 'bg-red-500/10 text-[var(--danger)]',
    ok: 'bg-green-500/10 text-[var(--success)]',
    info: 'bg-blue-500/10 text-[var(--link)]',
  }[tone];
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}

/** Calendar-leaf tile for a YYYY-MM-DD date (read on the Bangkok calendar day). */
export function DateTile({ date, tone = 'brand' }: { date: string; tone?: 'brand' | 'danger' }) {
  const d = new Date(`${date.slice(0, 10)}T12:00:00+07:00`);
  const opt = { timeZone: 'Asia/Bangkok' } as const;
  return (
    <span className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl ${tone === 'danger' ? 'bg-red-500/10 text-[var(--danger)]' : 'bg-[var(--brand-50)] text-[var(--brand)]'}`} aria-hidden>
      <span className="num text-xl font-bold leading-none">{d.toLocaleDateString('th-TH', { ...opt, day: 'numeric' })}</span>
      <span className="mt-0.5 text-[11px] font-semibold">{d.toLocaleDateString('th-TH', { ...opt, month: 'short' })}</span>
    </span>
  );
}

export const thaiDate = (date: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date(`${date.slice(0, 10)}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', ...o });

export function Empty({ icon, title, sub }: { icon: ReactNode; title: string; sub?: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-full bg-[var(--brand-50)] text-[var(--brand)]">{icon}</span>
      <p className="mt-4 text-lg font-semibold text-[var(--ink)]">{title}</p>
      {sub && <p className="mt-1 text-sm text-[var(--ink-3)]">{sub}</p>}
    </div>
  );
}

export function Loading() {
  return <div className="space-y-2 p-4" aria-busy="true" aria-label="กำลังโหลด">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-[var(--bg)]" />)}</div>;
}

/** Row container with stagger-in. */
export function Item({ i = 0, children }: { i?: number; children: ReactNode }) {
  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i, 8) * 0.04, duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="flex items-center gap-3 px-4 py-3"
    >
      {children}
    </motion.li>
  );
}

/** Buddy is a partner store, not one of our branches: never listed or counted in attendance. */
export const isBuddy = (b: { name: string }) => /บัดดี้|buddy/i.test(b.name);

/** Pill-shaped branch picker with an "all branches" option ('' = all). */
export function BranchSelect({ branches, value, onChange }: { branches: { id: string; name: string }[]; value: string; onChange: (id: string) => void }) {
  const list = branches.filter((b) => !isBuddy(b));
  if (list.length < 2) return null;
  return (
    <select
      aria-label="เลือกสาขา"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-h-[40px] max-w-full rounded-full bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)] outline-none"
    >
      <option value="">ทุกสาขา</option>
      {list.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </select>
  );
}
