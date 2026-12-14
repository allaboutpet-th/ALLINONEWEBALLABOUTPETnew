import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { TH_MONTH_LONG, thDay } from './model';

/* Pieces shared by the workbook pages (order book, chat log): editable names, + buttons and the day picker. */

/**
 * A name in the sheet that can be typed over like an Excel cell (click, type, Enter).
 * Emptying it removes that row / column / table after a confirm.
 */
export const EditText = ({ v, on, canEdit, label, onRemove, className = '' }: { v: string; on: (s: string) => void; canEdit: boolean; label: string; onRemove?: () => void; className?: string }) => {
  if (!canEdit) return <>{v}</>;
  return (
    <span key={v} role="textbox" tabIndex={0} contentEditable suppressContentEditableWarning aria-label={label} title="คลิกเพื่อแก้ชื่อ · ลบข้อความทั้งหมดเพื่อลบ"
      onFocus={(e) => { const r = document.createRange(); r.selectNodeContents(e.currentTarget); const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.currentTarget.textContent = v; e.currentTarget.blur(); }
      }}
      onBlur={(e) => {
        const t = (e.currentTarget.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (t === v) return;
        if (!t) {
          if (onRemove && window.confirm(`ลบ "${v}" ออกจากตาราง?`)) onRemove();
          else e.currentTarget.textContent = v;
          return;
        }
        on(t);
      }}
      className={`block min-h-[1.2em] cursor-text rounded-sm outline-none hover:bg-white/50 focus:bg-white focus:ring-2 focus:ring-emerald-600 ${className}`}>{v}</span>
  );
};
export const AddBtn = ({ children, onClick, className = '' }: { children: ReactNode; onClick: () => void; className?: string }) => (
  <button type="button" onClick={onClick}
    className={`ob-add inline-flex items-center gap-0.5 rounded border border-dashed border-slate-500/60 bg-white/60 px-1.5 text-[11px] font-bold text-slate-600 hover:border-emerald-600 hover:bg-white hover:text-emerald-700 ${className}`}>
    <Plus size={11} />{children}
  </button>
);
export const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const ask = (q: string) => (window.prompt(q) ?? '').trim();

const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const wday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const longDay = (d: string) => `${['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'][wday(d)]} ${Number(d.slice(8))} ${TH_MONTH_LONG[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(0, 4)) + 543}`;

/** Day picker: big current-day label with ‹ › arrows, a "today" button, a month calendar pop-up and a strip of the month's days. */
export function DayPicker({ slotId, unit, ym, list, totals, today, current, onPick }: { slotId: string; unit: string; ym: string; list: string[]; totals: Record<string, number>; today: string; current: string; onPick: (d: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const i = Math.max(0, list.indexOf(current));
  useEffect(() => { strip.current?.querySelector<HTMLElement>('[aria-current="date"]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }, [current]);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const pick = (d: string) => { setOpen(false); onPick(d); };
  const inMonth = today.slice(0, 7) === ym;
  // sits beside the page title when the page has the slot, else on top of the sheet
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(slotId)), [slotId]);
  const arrow = 'grid h-9 w-9 place-items-center rounded-lg text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800';
  const body = (
    <div className={slot ? 'relative z-30 flex min-w-0 flex-col gap-1.5 lg:flex-row lg:items-center lg:gap-3' : 'sticky top-0 z-20 -mx-3 border-b border-slate-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/95'}>
      <div className={`flex items-center gap-1.5 sm:gap-2 ${slot ? 'shrink-0' : 'flex-wrap'}`}>
        <button aria-label="วันก่อนหน้า" disabled={i === 0} onClick={() => pick(list[i - 1])} className={arrow}><ChevronLeft size={18} /></button>
        <div ref={box} className="relative">
          <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
            className="flex h-9 items-center gap-2 whitespace-nowrap rounded-lg bg-[#FFEAFD] px-2.5 text-[14px] font-black sm:px-3 sm:text-base text-slate-800 ring-1 ring-inset ring-[#FFA6C8] hover:bg-[#ffd9f2]">
            <CalendarDays size={17} className="text-pink-600" />
            <span className="text-left sm:min-w-[190px]">{longDay(list[i])}</span>
            <span className="hidden rounded bg-white sm:inline px-1.5 text-xs font-bold tabular-nums text-pink-700">{(totals[list[i]] ?? 0).toLocaleString()} {unit}</span>
          </button>
          {open && (
            <div role="dialog" aria-label="เลือกวัน" className="absolute left-0 top-11 z-30 w-[min(330px,calc(100vw-24px))] rounded-xl bg-white p-3 shadow-xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
              <p className="mb-2 text-center font-black">{TH_MONTH_LONG[Number(ym.slice(5, 7)) - 1]} {Number(ym.slice(0, 4)) + 543}</p>
              <div className="grid grid-cols-7 gap-1 text-center">
                {WD.map((w, k) => <span key={w} className={`pb-1 text-[11px] font-bold ${k === 0 ? 'text-red-500' : k === 6 ? 'text-violet-500' : 'text-slate-400'}`}>{w}</span>)}
                {Array.from({ length: wday(list[0]) }, (_, k) => <span key={`b${k}`} />)}
                {list.map((d) => {
                  const t = totals[d] ?? 0, on = d === list[i], now = d === today, wk = wday(d);
                  return (
                    <button key={d} onClick={() => pick(d)} title={thDay(d)}
                      className={`flex h-11 flex-col items-center justify-center rounded-lg text-sm font-bold leading-none transition ${on ? 'bg-pink-600 text-white shadow' : t ? 'bg-[#FFEAFD] text-slate-800 hover:bg-[#ffd9f2]' : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'} ${now && !on ? 'ring-2 ring-inset ring-[var(--brand)]' : ''} ${!on && !t && (wk === 0 || wk === 6) ? 'bg-slate-50 dark:bg-slate-800/50' : ''}`}>
                      {Number(d.slice(8))}
                      <span className={`mt-1 text-[9px] font-semibold tabular-nums ${on ? 'text-white/85' : 'text-pink-700/80'}`}>{t ? t.toLocaleString() : ''}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800">
                <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded bg-[#FFEAFD] ring-1 ring-[#FFA6C8]" />มีข้อมูล (ตัวเลข = {unit}ทั้งวัน)</span>
                {inMonth && <button onClick={() => pick(today)} className="rounded-md bg-[var(--brand)] px-2 py-1 font-bold text-white">ไปวันนี้</button>}
              </div>
            </div>
          )}
        </div>
        <button aria-label="วันถัดไป" disabled={i === list.length - 1} onClick={() => pick(list[i + 1])} className={arrow}><ChevronRight size={18} /></button>
        {inMonth && current !== today && <button onClick={() => pick(today)} className="h-9 shrink-0 rounded-lg bg-[var(--brand)] px-3 text-sm font-bold text-white">วันนี้</button>}
      </div>
      {/* the month's days in a row */}
      <div ref={strip} className={`flex gap-1 overflow-x-auto pb-1 [scrollbar-width:thin] ${slot ? 'min-w-0 lg:flex-1 lg:pt-1' : 'mt-1.5'}`}>
        {list.map((d) => {
          const t = totals[d] ?? 0, on = d === list[i], now = d === today, wk = wday(d);
          return (
            <button key={d} onClick={() => pick(d)} title={thDay(d)} aria-current={on ? 'date' : undefined}
              className={`flex w-[42px] shrink-0 flex-col items-center rounded-lg py-1 leading-none ring-1 ring-inset transition ${on ? 'bg-pink-600 text-white ring-pink-600 shadow' : t ? 'bg-[#FFEAFD] text-slate-800 ring-[#FFA6C8] hover:bg-[#ffd9f2]' : 'bg-white text-slate-400 ring-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:ring-slate-700'} ${now && !on ? '!ring-2 !ring-[var(--brand)]' : ''}`}>
              <span className={`text-[10px] font-semibold ${on ? 'text-white/85' : wk === 0 ? 'text-red-500' : wk === 6 ? 'text-violet-500' : ''}`}>{WD[wk]}</span>
              <span className="mt-0.5 text-[15px] font-black">{Number(d.slice(8))}</span>
              <span className={`mt-0.5 text-[9px] font-semibold tabular-nums ${on ? 'text-white/85' : 'opacity-75'}`}>{t ? t.toLocaleString() : '–'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
  return slot ? createPortal(body, slot) : body;
}

