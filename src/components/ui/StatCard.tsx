import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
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

export function StatCard({ label, value, hint, icon, variant = 'light', animate = false, className = '', extra, trend, trendLabel }: StatCardProps) {
  const isDark = variant === 'dark';
  const up = (trend ?? 0) >= 0;

  return (
    <motion.div
      initial={animate ? { opacity: 0, y: 12 } : false}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className={`group relative overflow-hidden rounded-[18px] p-3.5 sm:p-5 ${isDark ? 'text-white shadow-[0_10px_24px_rgb(var(--brand-rgb)/.25)]' : 'm-card text-[var(--ink)]'} ${className}`}
      style={isDark ? { background: 'var(--brand-grad)' } : undefined}
    >
      {isDark && <span className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-white/10" />}
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className={`line-clamp-2 text-xs font-medium sm:text-sm ${isDark ? 'text-white/85' : 'text-[var(--ink-2)]'}`}>{label}</p>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <p aria-label={`${label}: ${String(value)}`} className="num whitespace-nowrap text-[clamp(15px,4.6vw,28px)] font-bold leading-tight tracking-tight sm:text-[26px] lg:text-[28px]">
              {value}
            </p>
            {trend !== undefined && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                  isDark ? 'bg-white/20 text-white' : up ? 'bg-green-500/10 text-[var(--success)]' : 'bg-red-500/10 text-[var(--danger)]'
                }`}
                title={trendLabel}
              >
                {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {up ? '+' : ''}{trend.toFixed(1)}%
              </span>
            )}
          </div>
          {extra && <div className="mt-2">{extra}</div>}
          {hint && <p className={`mt-2 text-xs ${isDark ? 'text-white/80' : 'text-[var(--ink-3)]'}`}>{hint}</p>}
        </div>
        {icon && (
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl transition-transform duration-200 group-hover:scale-110 sm:h-11 sm:w-11 ${isDark ? 'bg-white/20 text-white' : 'bg-[var(--brand-50)] text-[var(--brand)]'}`}>
            {icon}
          </span>
        )}
      </div>
    </motion.div>
  );
}
