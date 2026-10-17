import { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';

interface MultiSelectProps {
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (selected: string[]) => void;
  placeholder?: string;
  className?: string;
}

export function MultiSelect({ options, selected, onChange, placeholder = 'เลือก...', className = '' }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const toggle = (value: string) => {
    if (selected.includes(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const selectedLabels = options.filter((o) => selected.includes(o.value)).map((o) => o.label);
  const displayText = selected.length === 0
    ? placeholder
    : selected.length === options.length
      ? 'ทั้งหมด'
      : selectedLabels.length <= 2
        ? selectedLabels.join(', ')
        : `${selectedLabels.length} ประเภท`;

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-1.5 rounded-card border border-surface-200 bg-white px-3 py-1.5 text-xs text-surface-700 transition hover:border-surface-300 dark:border-surface-600 dark:bg-surface-800"
      >
        <span className={`truncate ${selected.length === 0 ? 'text-surface-400' : ''}`}>{displayText}</span>
        <div className="flex items-center gap-1">
          {selected.length > 0 && (
            <span
              onClick={(e) => { e.stopPropagation(); onChange([]); }}
              className="rounded-pill p-0.5 text-surface-400 hover:bg-surface-100 hover:text-error-500"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <ChevronDown className={`h-3.5 w-3.5 text-surface-400 transition ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-[200px] rounded-card border border-surface-200 bg-white shadow-lg dark:border-surface-600 dark:bg-surface-800">
          <div className="max-h-60 overflow-y-auto p-1">
            {options.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => toggle(opt.value)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-surface-50 dark:hover:bg-surface-700"
              >
                <div className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                  selected.includes(opt.value)
                    ? 'border-primary-500 bg-primary-500 text-white'
                    : 'border-surface-300 bg-white dark:border-surface-500 dark:bg-surface-700'
                }`}>
                  {selected.includes(opt.value) && <Check className="h-3 w-3" />}
                </div>
                <span className="text-surface-700 dark:text-surface-200">{opt.label}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-surface-100 px-2 py-1.5 dark:border-surface-600">
            <button type="button" onClick={() => onChange([])} className="text-[10px] text-surface-400 hover:text-error-500">ล้างทั้งหมด</button>
            <button type="button" onClick={() => onChange(options.map((o) => o.value))} className="text-[10px] text-primary-600 hover:text-primary-700">เลือกทั้งหมด</button>
          </div>
        </div>
      )}
    </div>
  );
}
