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
  neutral: 'bg-surface-100 text-surface-700',
  primary: 'bg-primary-100 text-primary-800',
  success: 'bg-success-100 text-success-700',
  warning: 'bg-accent-100 text-accent-800',
  error: 'bg-error-100 text-error-700',
  info: 'bg-info-100 text-info-700',
  accent: 'bg-accent-100 text-accent-800',
};

const dotToneClasses: Record<Tone, string> = {
  neutral: 'bg-surface-400',
  primary: 'bg-primary-500',
  success: 'bg-success-500',
  warning: 'bg-accent-500',
  error: 'bg-error-500',
  info: 'bg-info-500',
  accent: 'bg-accent-500',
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
