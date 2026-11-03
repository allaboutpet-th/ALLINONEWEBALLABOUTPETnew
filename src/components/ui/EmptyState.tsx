import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className = '' }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center px-6 py-14 text-center animate-fade-in-up ${className}`}>
      {icon && (
        <div className="relative mb-4 grid h-16 w-16 place-items-center rounded-full bg-[var(--brand-50)] text-[var(--brand)]">
          <span className="absolute inset-0 animate-ping rounded-full bg-[var(--brand-50)] opacity-60 [animation-duration:2.4s] motion-reduce:hidden" />
          <span className="relative">{icon}</span>
        </div>
      )}
      <h3 className="text-lg font-semibold text-[var(--ink)]">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm text-[var(--ink-3)]">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
