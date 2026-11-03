import { useEffect, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Optional icon shown in a tinted tile beside the title. */
  icon?: ReactNode;
  tone?: 'brand' | 'info' | 'warn' | 'danger' | 'ok';
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closeOnBackdrop?: boolean;
  inline?: boolean;
}

const sizeClasses = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
};

const toneTile = {
  brand: 'bg-[var(--brand-50)] text-[var(--brand)]',
  info: 'bg-blue-500/10 text-[var(--link)]',
  warn: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  danger: 'bg-red-500/10 text-[var(--danger)]',
  ok: 'bg-green-500/10 text-[var(--success)]',
};

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  tone = 'brand',
  children,
  footer,
  size = 'md',
  closeOnBackdrop = true,
  inline = false,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    if (inline) {
      return () => document.removeEventListener('keydown', onKey);
    }
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose, inline]);

  if (!open) return null;

  const header = (title || subtitle) && (
    <div className="flex items-start gap-3 px-5 pt-2 sm:px-6 sm:pt-6">
      {icon && <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${toneTile[tone]}`}>{icon}</span>}
      <div className="min-w-0 flex-1 pt-0.5">
        {title && <h2 className="text-xl font-bold leading-tight text-[var(--ink)]">{title}</h2>}
        {subtitle && <p className="mt-1 text-sm leading-relaxed text-[var(--ink-2)]">{subtitle}</p>}
      </div>
      {!inline && (
        <button
          onClick={onClose}
          className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--ink-3)] transition hover:bg-[var(--bg)] hover:text-[var(--ink)]"
          aria-label="ปิด"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </div>
  );

  if (inline) {
    return (
      <div role="dialog" className="relative w-full animate-fade-in-up">
        {header}
        <div className="p-4 sm:p-6">{children}</div>
        {footer && <div className="flex items-center justify-end gap-3 px-4 py-3 sm:px-6">{footer}</div>}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <motion.div
        className="absolute inset-0 bg-black/40 backdrop-blur-[3px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        onClick={closeOnBackdrop ? onClose : undefined}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        initial={{ y: 48, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        className={`relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[var(--surface)] shadow-[0_-10px_40px_rgba(0,0,0,.18)] sm:max-h-[88vh] sm:rounded-[28px] sm:shadow-[0_24px_60px_rgba(0,0,0,.22)] ${sizeClasses[size]}`}
      >
        <span className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[var(--line)] sm:hidden" aria-hidden />
        {header}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">{children}</div>
        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--line)] px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4 [&>button]:min-h-[48px] max-sm:[&>button]:flex-1">
            {footer}
          </div>
        )}
      </motion.div>
    </div>
  );
}

/** Tinted note block for use inside modals. */
export function Callout({ tone = 'info', icon, title, children }: { tone?: keyof typeof toneTile; icon?: ReactNode; title?: ReactNode; children: ReactNode }) {
  return (
    <div className={`flex gap-3 rounded-2xl p-4 ${toneTile[tone]}`}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 text-sm leading-relaxed">
        {title && <p className="mb-0.5 font-bold">{title}</p>}
        <div className="text-[var(--ink)] opacity-90">{children}</div>
      </div>
    </div>
  );
}
