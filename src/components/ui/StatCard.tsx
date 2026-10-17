import type { ReactNode } from 'react';
import { Card } from './Card';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  variant?: 'light' | 'dark';
  animate?: boolean;
  className?: string;
  extra?: ReactNode;
  trend?: number;
  trendLabel?: string;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  variant = 'light',
  animate = false,
  className = '',
  extra,
  trend,
  trendLabel,
}: StatCardProps) {
  const isDark = variant === 'dark';
  const isPositive = (trend ?? 0) >= 0;

  return (
    <Card
      variant={variant}
      animate={animate}
      hover
      className={`group relative overflow-hidden border-0 p-3 shadow-none sm:border sm:p-5 sm:shadow-[0_1px_2px_rgba(30,58,138,0.03)] ${className}`}
    >
      <div className={`absolute inset-x-0 top-0 h-0.5 ${isDark ? 'bg-secondary-400' : 'bg-primary-500'}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
            <p className={`text-[10px] font-semibold uppercase tracking-[0.06em] sm:text-[11px] sm:tracking-[0.08em] ${isDark ? 'text-primary-200' : 'text-surface-500'}`}>{label}</p>
            <div className="mt-1.5 flex items-baseline gap-1.5 sm:mt-2 sm:gap-2">
              <p aria-label={`${label}: ${String(value)}`} className={`font-display text-[20px] font-bold leading-none tracking-tight sm:text-[28px] ${
              isDark ? 'text-primary-50' : 'text-primary-900'
            }`}>
              {value}
            </p>
            {trend !== undefined && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                  isPositive
                    ? 'bg-success-50 text-success-700'
                    : 'bg-error-50 text-error-700'
                }`}
              >
                {isPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {isPositive ? '+' : ''}{trend.toFixed(1)}%
              </span>
            )}
          </div>
          {extra && <div className="mt-2">{extra}</div>}
          {hint && (
            <p className={`mt-2 text-xs ${isDark ? 'text-primary-200' : 'text-surface-400'}`}>
              {hint}
            </p>
          )}
        </div>
        {icon && (
              <div
            className={[
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-105 sm:h-10 sm:w-10 sm:rounded-xl',
              isDark ? 'bg-primary-50/10 text-primary-50' : 'bg-surface-soft text-primary-600',
            ].join(' ')}
          >
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}
