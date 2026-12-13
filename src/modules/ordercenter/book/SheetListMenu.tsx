import { useEffect, useRef, useState } from 'react';
import { Check, Menu } from 'lucide-react';

export interface SheetListItem { key: string; label: string; count?: number; color?: string; hidden?: boolean }

/** The "all sheets" button pinned at the left of a tab bar (like Google Sheets' ≡): lists every sheet so a tab can be found without scrolling. */
export function SheetListMenu({ items, active, onPick }: { items: SheetListItem[]; active: string; onPick: (k: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  useEffect(() => { if (open) box.current?.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' }); }, [open]);
  return (
    <div ref={box} className="relative flex shrink-0 items-stretch border-r border-slate-300 dark:border-slate-700">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="รายชื่อชีตทั้งหมด" title="รายชื่อชีตทั้งหมด" className="grid w-10 place-items-center text-slate-600 hover:bg-white/70 hover:text-emerald-700 dark:text-slate-300"><Menu size={18} /></button>
      {open && (
        <div role="menu" className="absolute bottom-full left-0 z-50 mb-1 max-h-[60vh] w-72 max-w-[85vw] overflow-auto rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
          {items.map((t) => (
            <button key={t.key || 'all'} role="menuitemradio" aria-checked={t.key === active} onClick={() => { onPick(t.key); setOpen(false); }}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800 ${t.key === active ? 'font-black' : 'font-semibold'} ${t.hidden ? 'opacity-60' : ''}`}>
              <span className="grid w-4 shrink-0 place-items-center">{t.key === active && <Check size={14} />}</span>
              {t.color && <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.color }} />}
              <span className="min-w-0 flex-1 truncate">{t.label}</span>
              {t.hidden && <span className="text-xs text-slate-400">ซ่อน</span>}
              {t.count != null && <span className="text-xs tabular-nums text-slate-400">{t.count}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
