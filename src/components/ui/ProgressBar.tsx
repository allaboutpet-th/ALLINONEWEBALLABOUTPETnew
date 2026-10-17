interface ProgressBarProps {
  value: number;
  max?: number;
  tone?: 'primary' | 'success' | 'warning' | 'error' | 'info';
  size?: 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
}

const toneClasses = {
  primary: 'bg-primary-900',
  success: 'bg-success-500',
  warning: 'bg-accent-500',
  error: 'bg-error-500',
  info: 'bg-info-500',
};

const sizeClasses = {
  sm: 'h-1.5',
  md: 'h-2.5',
};

export function ProgressBar({
  value,
  max = 100,
  tone = 'primary',
  size = 'md',
  showLabel = false,
  className = '',
}: ProgressBarProps) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div className={className}>
      <div className={`w-full overflow-hidden rounded-pill bg-surface-100 ${sizeClasses[size]}`}>
        <div
          className={`h-full rounded-pill transition-all duration-500 ease-out ${toneClasses[tone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <p className="mt-1 text-right font-mono text-xs text-surface-500">
          {pct.toFixed(0)}%
        </p>
      )}
    </div>
  );
}
