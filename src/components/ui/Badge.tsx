import type { ReactNode } from 'react';

type Tone =
  | 'neutral'
  | 'primary'
  | 'success'
  | 'warning'
  | 'error'
  | 'info'
  | 'accent';

interface BadgeProps {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-[var(--bg)] text-[var(--ink-2)]',
  primary: 'bg-[var(--brand-50)] text-[var(--brand)]',
  success: 'bg-green-500/10 text-[var(--success)]',
  warning: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  error: 'bg-red-500/10 text-[var(--danger)]',
  info: 'bg-blue-500/10 text-[var(--link)]',
  accent: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
};

const dotToneClasses: Record<Tone, string> = {
  neutral: 'bg-[var(--ink-3)]',
  primary: 'bg-[var(--brand)]',
  success: 'bg-[var(--success)]',
  warning: 'bg-amber-500',
  error: 'bg-[var(--danger)]',
  info: 'bg-[var(--link)]',
  accent: 'bg-sky-500',
};

export function Badge({ tone = 'neutral', children, className = '', dot = false }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-pill px-3 py-1 font-mono text-xs font-medium',
        toneClasses[tone],
        className,
      ].join(' ')}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dotToneClasses[tone]}`} />}
      {children}
    </span>
  );
}
