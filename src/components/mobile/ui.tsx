import type { ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center py-16 ${className}`} role="status" aria-label="กำลังโหลด">
      <span className="h-8 w-8 rounded-full border-[3px] border-[var(--brand)] border-t-transparent animate-spin" />
    </div>
  );
}

/** Back-arrow header for pages opened from a tab. */
export function SubHeader({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur safe-top border-b border-[var(--line)]">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-2">
        <button onClick={onBack} aria-label="ย้อนกลับ" className="grid h-11 w-11 place-items-center rounded-full active:bg-black/5">
          <ChevronLeft size={26} />
        </button>
        <h1 className="flex-1 truncate text-center text-[17px] font-bold">{title}</h1>
        <div className="flex h-11 min-w-11 items-center justify-end">{right}</div>
      </div>
    </header>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center">
          <motion.div
            className="absolute inset-0 bg-black/45"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 sm:rounded-[28px]"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-black/10 sm:hidden" />
            {title && <h2 className="mb-3 text-lg font-bold">{title}</h2>}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function MenuGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="mb-2 px-1 text-[15px] font-semibold text-[var(--ink-2)]">{title}</h2>}
      <div className="m-card divide-y divide-[var(--line)] overflow-hidden px-4">{children}</div>
    </section>
  );
}

export function MenuRow({
  icon: Icon,
  label,
  onClick,
  danger,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  danger?: boolean;
  hint?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex min-h-[60px] w-full items-center gap-4 text-left active:opacity-60 ${danger ? 'text-[var(--danger)]' : ''}`}
    >
      <Icon size={24} strokeWidth={1.8} className="shrink-0" />
      <span className="flex-1 text-[16px]">{label}</span>
      {hint && <span className="text-sm text-[var(--ink-3)]">{hint}</span>}
      <ChevronRight size={20} className="shrink-0 text-[var(--ink-3)]" />
    </button>
  );
}

/** Pill bar chart like a wallet's weekly-spend widget. */
export function PillBars({
  data,
  highlight,
  height = 150,
}: {
  data: { label: string; sub?: string; value: number }[];
  highlight?: number;
  height?: number;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="no-scrollbar -mx-1 overflow-x-auto">
      <div className="flex min-w-full items-end justify-between gap-1.5 px-1" style={{ minWidth: data.length > 10 ? data.length * 22 : undefined }}>
        {data.map((d, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
            <div className="relative w-full max-w-[44px] overflow-hidden rounded-full bg-[var(--bg)]" style={{ height }}>
              <motion.div
                className="absolute inset-x-0 bottom-0 rounded-full"
                style={{ background: i === highlight ? 'var(--brand-grad)' : '#FFB98A' }}
                initial={{ height: 0 }}
                animate={{ height: `${(d.value / max) * 100}%` }}
                transition={{ duration: 0.6, delay: i * 0.03, ease: [0.2, 0.8, 0.2, 1] }}
                title={d.value.toLocaleString('th-TH')}
              />
            </div>
            <span className="num text-xs text-[var(--ink-2)]">{d.label}</span>
            {d.sub && <span className="-mt-1 text-[11px] text-[var(--ink-3)]">{d.sub}</span>}
            <span className={`h-1.5 w-1.5 rounded-full ${i === highlight ? 'bg-[var(--brand)]' : 'bg-transparent'}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="relative flex rounded-full bg-[var(--bg)] p-1" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`relative z-10 min-h-[40px] flex-1 rounded-full text-[15px] font-semibold transition-colors ${value === o.value ? 'text-[var(--brand)]' : 'text-[var(--ink-2)]'}`}
        >
          {value === o.value && (
            <motion.span layoutId="seg-pill" className="absolute inset-0 -z-10 rounded-full bg-white shadow-sm" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />
          )}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chips({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`min-h-[36px] shrink-0 rounded-full px-4 text-sm font-semibold transition ${
            value === o.value ? 'bg-[var(--brand)] text-white shadow-sm' : 'bg-white text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
