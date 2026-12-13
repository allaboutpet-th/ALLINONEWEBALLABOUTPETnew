import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SheetListMenu } from './SheetListMenu';
import { FullscreenButton } from './FullscreenButton';
import { ChevronLeft, ChevronRight, Eye, EyeOff } from 'lucide-react';

export interface SheetTab { key: string; label: string; now?: boolean; icon?: ReactNode; title?: string; onDouble?: () => void; /** shown on the tab while it is the open one (e.g. a delete button) */ end?: ReactNode }

const read = (k: string): string[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };

/**
 * The sheet tabs along the bottom of a workbook page, like Excel: pick a sheet, hide the one you are on (the eye button on
 * the tab), and bring hidden sheets back from "ซ่อนอยู่". Hidden sheets are remembered on this device, nothing is deleted.
 */
export function SheetTabs({ tabs, active, onPick, storeKey, children }: { tabs: SheetTab[]; active: string; onPick: (k: string) => void; storeKey: string; children?: ReactNode }) {
  const lsKey = `aap:hidden:${storeKey}`;
  const [hidden, setHidden] = useState<string[]>(() => read(lsKey));
  const [menu, setMenu] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const set = (h: string[]) => { setHidden(h); try { localStorage.setItem(lsKey, JSON.stringify(h)); } catch { /* private mode */ } };
  const shown = tabs.filter((t) => !hidden.includes(t.key) || t.key === active);
  const gone = tabs.filter((t) => hidden.includes(t.key) && t.key !== active);
  const hide = (k: string) => {
    const rest = tabs.filter((t) => t.key !== k && !hidden.includes(t.key));
    if (!rest.length) return;
    const i = tabs.findIndex((t) => t.key === k);
    const next = rest.find((t) => tabs.findIndex((x) => x.key === t.key) > i) ?? rest[rest.length - 1];
    set([...hidden, k]); onPick(next.key);
  };
  useEffect(() => { bar.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [active]);
  useEffect(() => {
    if (!menu) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [menu]);

  return (
    <div className="flex items-stretch border-t border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
      {tabs.length > 0 && <SheetListMenu active={active} onPick={onPick} items={tabs.map((t) => ({ key: t.key, label: t.title ?? t.label, hidden: hidden.includes(t.key) && t.key !== active }))} />}
      <button aria-label="แท็บก่อนหน้า" onClick={() => bar.current?.scrollBy({ left: -240, behavior: 'smooth' })} className="px-1.5 text-slate-500 hover:text-slate-900"><ChevronLeft size={18} /></button>
      <div ref={bar} role="tablist" aria-label="แท็บชีต" className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
        {shown.map((t) => {
          const on = t.key === active;
          return (
            <div key={t.key} className={`flex shrink-0 items-center border-r border-slate-300 dark:border-slate-700 ${on ? 'bg-white shadow-[inset_0_-3px_0_#047857] dark:bg-slate-900' : 'hover:bg-white/60'}`}>
              <button role="tab" aria-selected={on} onClick={() => onPick(t.key)} onDoubleClick={t.onDouble} title={t.title}
                className={`flex items-center gap-1 py-2 pl-3.5 text-sm font-semibold ${on ? 'pr-1 text-emerald-700 dark:text-emerald-400' : 'pr-3.5 text-slate-600 dark:text-slate-300'}`}>
                {t.icon}{t.label}{t.now && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" />}
              </button>
              {on && tabs.length - hidden.length > 1 && (
                <button title="ซ่อนชีตนี้" aria-label={`ซ่อนชีต ${t.label}`} onClick={() => hide(t.key)} className="mr-1 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><EyeOff size={14} /></button>
              )}
              {on && t.end}
            </div>
          );
        })}
        {children}
      </div>
      {hidden.length > 0 && (
        <div ref={box} className="relative flex items-stretch border-l border-slate-300 dark:border-slate-700">
          <button onClick={() => setMenu((v) => !v)} aria-expanded={menu} title="ชีตที่ซ่อนไว้" className="flex items-center gap-1 px-2.5 text-sm font-semibold text-slate-500 hover:bg-white/60 hover:text-emerald-700"><Eye size={15} /><span className="tabular-nums">{hidden.length}</span></button>
          {menu && (
            <div role="menu" className="absolute bottom-full right-0 z-30 mb-1 max-h-72 w-60 overflow-auto rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
              <p className="px-2 py-1 text-xs font-bold text-slate-500">ชีตที่ซ่อนไว้ · กดเพื่อแสดง</p>
              {tabs.filter((t) => hidden.includes(t.key)).map((t) => (
                <button key={t.key} role="menuitem" onClick={() => { set(hidden.filter((x) => x !== t.key)); if (gone.length <= 1) setMenu(false); onPick(t.key); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"><Eye size={14} className="text-slate-400" />{t.label}</button>
              ))}
              <button onClick={() => { set([]); setMenu(false); }} className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-sm font-bold text-emerald-700 hover:bg-emerald-50">แสดงทั้งหมด</button>
            </div>
          )}
        </div>
      )}
      <button aria-label="แท็บถัดไป" onClick={() => bar.current?.scrollBy({ left: 240, behavior: 'smooth' })} className="px-1.5 text-slate-500 hover:text-slate-900"><ChevronRight size={18} /></button>
      <FullscreenButton className="flex shrink-0 items-center gap-1 border-l border-slate-300 px-2.5 text-sm font-semibold text-slate-500 hover:bg-white/60 hover:text-emerald-700 dark:border-slate-700" />
    </div>
  );
}
