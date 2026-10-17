import { type ReactNode } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { pctChange } from './dashboardTypes';

export function ChangeBadge({ pct }: { pct: number | null }) {
  if (pct === null) return null;
  const isUp = pct >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${isUp ? 'text-success-600' : 'text-error-500'}`}>
      {isUp ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

export function ChartEmptyState({ icon, message }: { icon: ReactNode; message: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card bg-surface-50/50 py-12 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-primary-50 to-warning-50 text-primary-300">
        {icon}
      </div>
      <p className="max-w-xs text-sm text-surface-400 leading-relaxed">{message}</p>
    </div>
  );
}

export { pctChange };
