import type { ComponentType } from 'react';
import { motion } from 'framer-motion';

export interface RailTab<K extends string> {
  key: K;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  badge?: number;
}

/** Sticky pill tab bar with an animated gradient indicator; scrolls sideways on phones. */
export function TabRail<K extends string>({ tabs, active, onChange, id, label }: {
  tabs: RailTab<K>[];
  active: K;
  onChange: (key: K) => void;
  /** Unique per page so two rails never share an indicator. */
  id: string;
  label: string;
}) {
  return (
    <nav aria-label={label} className="m-card sticky top-[calc(3.5rem+env(safe-area-inset-top)+0.5rem)] z-20 p-1.5 sm:p-2">
      <div className="no-scrollbar flex gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const on = active === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => onChange(tab.key)}
              aria-current={on ? 'page' : undefined}
              className={`relative flex min-h-[44px] shrink-0 items-center gap-2 rounded-2xl px-3.5 text-sm font-semibold transition-colors ${on ? 'text-white' : 'text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink)]'}`}
            >
              {on && (
                <motion.span
                  layoutId={`rail-${id}`}
                  className="absolute inset-0 rounded-2xl shadow-[0_8px_18px_rgb(var(--brand-rgb)/.28)]"
                  style={{ background: 'var(--brand-grad)' }}
                  transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                />
              )}
              {Icon && <Icon className="relative h-[18px] w-[18px]" />}
              <span className="relative whitespace-nowrap">{tab.label}</span>
              {tab.badge !== undefined && (
                <span className={`num relative grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold ${on ? 'bg-white/25 text-white' : 'bg-[var(--bg)] text-[var(--ink-3)]'}`}>{tab.badge}</span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
