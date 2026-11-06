import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarClock, Minus, Plus, Search, X } from 'lucide-react';
import type { WithdrawType } from '@/lib/types';
import {
  PLATS, STATUS_UI, daysTo, onlineRange, priceOf, qtyOf, search, statusOf, unitOf,
  type Online, type ProductInput, type ReceiveLine, type SItem, type WithdrawLine,
} from './data';

export const ease = [0.22, 1, 0.36, 1] as const;

export interface StockApi {
  items: SItem[];
  demo: boolean;
  loading: boolean;
  error: string;
  canEdit: boolean;
  /** Branch being viewed; null = every branch. */
  branch: string | null;
  setBranch: (b: string | null) => void;
  branchName: (id: string | null) => string;
  branchList: { id: string; name: string }[];
  reload: () => Promise<void>;
  receive: (branch: string, lines: ReceiveLine[]) => Promise<void>;
  withdraw: (branch: string, channel: WithdrawType, lines: WithdrawLine[]) => Promise<void>;
  saveProduct: (id: string | null, p: ProductInput) => Promise<void>;
  quickEdit: (ids: string[], v: { min?: number; brand?: string; category?: string; store?: number; online?: Partial<Online> }) => Promise<void>;
  open: (item: SItem) => void;
  edit: (item: SItem | null) => void;
}
export const StockCtx = createContext<StockApi | null>(null);
export const useStock = () => useContext(StockCtx)!;

export const baht = (n: number, d = 0) => `฿${n.toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const num = (n: number) => n.toLocaleString('th-TH');

const PALETTE = ['#FF6A13', '#2F7CF6', '#12A150', '#8B5CF6', '#E11D48', '#0EA5E9', '#D97706', '#0F766E'];
export const brandColor = (s: string) => PALETTE[[...s].reduce((h, c) => h + c.charCodeAt(0), 0) % PALETTE.length];

/** Product photo, or a brand-coloured tile with the first letter while there is no photo yet. */
export function Thumb({ item, size = 48, className = '' }: { item: Pick<SItem, 'name' | 'brand' | 'image'>; size?: number; className?: string }) {
  const [bad, setBad] = useState(false);
  const col = brandColor(item.brand || item.name);
  if (item.image && !bad) {
    return <img src={item.image} alt={item.name} loading="lazy" onError={() => setBad(true)} width={size} height={size}
      className={`shrink-0 rounded-2xl bg-white object-contain ring-1 ring-inset ring-[var(--line)] ${className}`} style={{ width: size, height: size }} />;
  }
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-2xl font-black ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.38, color: col, background: `linear-gradient(145deg, ${col}26, ${col}0d)` }}>
      {(item.brand || item.name).charAt(0).toUpperCase()}
    </span>
  );
}

export function StatusDot({ item, branch }: { item: SItem; branch: string | null }) {
  const s = STATUS_UI[statusOf(item, branch)];
  return <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: s.color, background: `color-mix(in srgb, ${s.color} 12%, transparent)` }}>
    <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />{s.label}
  </span>;
}

export function ExpiryChip({ date }: { date: string | null }) {
  if (!date) return null;
  const d = daysTo(date);
  const col = d < 0 ? 'var(--danger)' : d <= 30 ? 'var(--danger)' : d <= 90 ? '#D97706' : 'var(--ink-3)';
  return <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color: col, background: `color-mix(in srgb, ${col} 10%, transparent)` }}>
    <CalendarClock size={12} />{d < 0 ? `หมดอายุแล้ว ${-d} วัน` : d === 0 ? 'หมดอายุวันนี้' : `อีก ${d} วัน`}
  </span>;
}

/**
 * Prices at a glance. Compact (cards): store price plus the online range. Full: store plus every platform.
 */
export function Prices({ item, size = 'md' }: { item: SItem; size?: 'md' | 'lg' }) {
  const p = priceOf(item);
  const [lo, hi] = onlineRange(p.online);
  if (size === 'md') {
    return (
      <div className="grid grid-cols-2 gap-1.5">
        <span className="min-w-0 rounded-xl bg-[var(--brand-50)] px-2 py-1">
          <span className="block text-[10px] font-semibold text-[var(--brand-600)]">หน้าร้าน</span>
          <span className="num block truncate text-[15px] font-extrabold text-[var(--ink)]">{baht(p.store)}</span>
        </span>
        <span className="min-w-0 rounded-xl bg-sky-500/10 px-2 py-1" title={PLATS.map((x) => `${x.label} ${baht(p.online[x.key])}`).join(' · ')}>
          <span className="block text-[10px] font-semibold text-sky-700 dark:text-sky-300">ออนไลน์ {lo !== hi && <span className="font-normal">{PLATS.length} ที่</span>}</span>
          <span className="num block truncate text-[15px] font-extrabold text-[var(--ink)]">{lo === hi ? baht(lo) : `${baht(lo)}–${hi.toLocaleString('th-TH')}`}</span>
        </span>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.3fr_repeat(4,minmax(0,1fr))]">
      <span className="col-span-2 rounded-2xl bg-[var(--brand-50)] px-3 py-2 sm:col-span-1">
        <span className="block text-xs font-bold text-[var(--brand-600)]">หน้าร้าน</span>
        <span className="num block text-[28px] font-black leading-tight text-[var(--ink)]">{baht(p.store)}</span>
      </span>
      {PLATS.map((x) => <PlatPrice key={x.key} label={x.label} color={x.color} value={p.online[x.key]} />)}
    </div>
  );
}

export function PlatPrice({ label, color, value, small }: { label: string; color: string; value: number; small?: boolean }) {
  return (
    <span className={`min-w-0 rounded-2xl bg-[var(--bg)] ${small ? 'px-2 py-1' : 'px-3 py-2'}`}>
      <span className="flex items-center gap-1 text-[11px] font-bold text-[var(--ink-2)]"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />{label}</span>
      <span className={`num block truncate font-extrabold text-[var(--ink)] ${small ? 'text-sm' : 'text-xl'}`}>{value ? baht(value) : '—'}</span>
    </span>
  );
}

/**
 * Store + per-platform price inputs. "ใช้ราคาเดียวกัน" copies one price to every platform.
 * Values are strings so a blank can mean "no change" (quick edit).
 */
export function PriceInputs({ store, online, onStore, onOnline, old, blankHint }: {
  store: string; online: Record<keyof Online, string>; onStore: (v: string) => void; onOnline: (v: Record<keyof Online, string>) => void;
  old?: { store: number; online: Online }; blankHint?: string;
}) {
  const first = PLATS.map((p) => online[p.key]).find((v) => v.trim() !== '') ?? store;
  const box = (label: string, value: string, set: (v: string) => void, color: string | null, was?: number) => (
    <label className="block min-w-0 rounded-2xl bg-[var(--surface)] p-2.5 ring-1 ring-inset ring-[var(--line)] focus-within:ring-2 focus-within:ring-[var(--brand)]">
      <span className="flex items-center gap-1 text-[11px] font-bold text-[var(--ink-2)]">{color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />}{label}</span>
      <span className="flex items-baseline gap-0.5"><span className="text-sm font-bold text-[var(--ink-3)]">฿</span>
        <input type="number" inputMode="decimal" min={0} value={value} placeholder={blankHint ?? '0'} onChange={(e) => set(e.target.value)}
          className="num w-full min-w-0 border-0 bg-transparent p-0 text-lg font-black text-[var(--ink)] focus:ring-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" /></span>
      {was != null && value.trim() !== '' && Number(value) !== was && <span className="num block text-[11px] font-semibold" style={{ color: Number(value) > was ? 'var(--danger)' : 'var(--success)' }}>เดิม {baht(was)}</span>}
    </label>
  );
  return (
    <div className="space-y-2">
      {box('หน้าร้าน', store, onStore, null, old?.store)}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[var(--ink-2)]">ราคาออนไลน์แต่ละแพลตฟอร์ม</span>
        <button type="button" disabled={!first} onClick={() => onOnline(Object.fromEntries(PLATS.map((p) => [p.key, first])) as Record<keyof Online, string>)}
          className="min-h-[36px] rounded-full px-3 text-xs font-semibold text-[var(--brand)] hover:bg-[var(--brand-50)] disabled:opacity-40">ใช้ราคาเดียวกันทุกที่</button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PLATS.map((p) => box(p.label, online[p.key], (v) => onOnline({ ...online, [p.key]: v }), p.color, old?.online[p.key]))}
      </div>
    </div>
  );
}

export const toStr = (o: Online) => Object.fromEntries(PLATS.map((p) => [p.key, o[p.key] ? String(o[p.key]) : ''])) as Record<keyof Online, string>;
export const toNum = (o: Record<keyof Online, string>) => Object.fromEntries(PLATS.map((p) => [p.key, Number(o[p.key]) || 0])) as Online;

export function Stepper({ value, onChange, max, min = 1 }: { value: number; onChange: (n: number) => void; max?: number; min?: number }) {
  const clamp = (n: number) => Math.max(min, max != null ? Math.min(max, n) : n);
  return (
    <div className="inline-flex items-center rounded-full bg-[var(--bg)] p-1 ring-1 ring-inset ring-[var(--line)]">
      <button type="button" aria-label="ลด" onClick={() => onChange(clamp(value - 1))} className="grid h-9 w-9 place-items-center rounded-full text-[var(--ink-2)] hover:bg-[var(--surface)]"><Minus size={16} /></button>
      <input type="number" inputMode="numeric" aria-label="จำนวน" value={value} onChange={(e) => onChange(clamp(Math.floor(Number(e.target.value) || 0)))}
        className="num w-14 border-0 bg-transparent p-0 text-center text-[17px] font-extrabold text-[var(--ink)] focus:ring-0" />
      <button type="button" aria-label="เพิ่ม" onClick={() => onChange(clamp(value + 1))} className="grid h-9 w-9 place-items-center rounded-full text-[var(--ink-2)] hover:bg-[var(--surface)]"><Plus size={16} /></button>
    </div>
  );
}

/**
 * Search box that answers "is it this one?" while typing: photo, name, SKU, stock and price for the top matches.
 * Enter or a scanned barcode picks the best match.
 */
export function FindProduct({ onPick, placeholder = 'ค้นหาชื่อ / SKU / บาร์โค้ด', autoFocus, branch, keepOpen }: {
  onPick: (i: SItem) => void; placeholder?: string; autoFocus?: boolean; branch: string | null; keepOpen?: boolean;
}) {
  const { items } = useStock();
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const [focus, setFocus] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const hits = useMemo(() => (q.trim() ? search(items, q).slice(0, 6) : []), [items, q]);
  useEffect(() => setHi(0), [q]);
  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setFocus(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const pick = (i: SItem) => { onPick(i); if (!keepOpen) setQ(''); setFocus(false); };
  const show = focus && q.trim().length > 0;

  return (
    <div ref={box} className="relative">
      <label className="m-card flex h-14 items-center gap-2 px-4 focus-within:ring-2 focus-within:ring-[var(--brand)]">
        <Search size={20} className="shrink-0 text-[var(--ink-3)]" />
        <input value={q} autoFocus={autoFocus} onFocus={() => setFocus(true)} onChange={(e) => { setQ(e.target.value); setFocus(true); }} placeholder={placeholder} aria-label={placeholder}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, hits.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            if (e.key === 'Enter' && hits[hi]) { e.preventDefault(); pick(hits[hi]); }
            if (e.key === 'Escape') setFocus(false);
          }}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-[var(--ink)] !shadow-none !outline-none focus:ring-0" />
        {q && <button type="button" onClick={() => setQ('')} aria-label="ล้างคำค้นหา" className="grid h-9 w-9 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--bg)]"><X size={18} /></button>}
      </label>
      <AnimatePresence>
        {show && (
          <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}
            className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-3xl bg-[var(--surface)] shadow-2xl ring-1 ring-[var(--line)]">
            {hits.length ? <>
              <p className="px-4 pt-3 text-xs font-semibold text-[var(--ink-3)]">ใช่อันนี้ไหม?</p>
              <ul role="listbox" className="max-h-[22rem] overflow-y-auto p-2">
                {hits.map((i, n) => (
                  <li key={i.id} role="option" aria-selected={n === hi}>
                    <button type="button" onMouseEnter={() => setHi(n)} onClick={() => pick(i)}
                      className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition ${n === hi ? 'bg-[var(--brand-50)]' : ''}`}>
                      <Thumb item={i} size={52} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-bold leading-snug text-[var(--ink)]">{i.name}</span>
                        <span className="num block text-xs text-[var(--ink-3)]">{i.brand && `${i.brand} · `}SKU {i.sku || '—'}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="num block text-[15px] font-extrabold text-[var(--ink)]">{num(qtyOf(i, branch))} <span className="text-xs font-semibold text-[var(--ink-3)]">{unitOf(i)}</span></span>
                        <span className="num block text-xs text-[var(--ink-3)]">{baht(priceOf(i).store)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </> : <p className="p-5 text-center text-sm text-[var(--ink-3)]">ไม่พบ "{q}"</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Branch chips with a sliding highlight. `allowAll` adds "ทุกสาขา". */
export function BranchChips({ value, onChange, allowAll, id }: { value: string | null; onChange: (b: string | null) => void; allowAll?: boolean; id: string }) {
  const { branchList } = useStock();
  const opts = [...(allowAll ? [{ id: null as string | null, name: 'ทุกสาขา' }] : []), ...branchList];
  if (opts.length < 2) return null;
  return (
    <div role="radiogroup" aria-label="สาขา" className="no-scrollbar flex gap-1.5 overflow-x-auto">
      {opts.map((b) => {
        const on = b.id === value;
        return (
          <button key={b.id ?? 'all'} role="radio" aria-checked={on} onClick={() => onChange(b.id)}
            className={`relative min-h-[40px] shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${on ? 'text-white' : 'bg-[var(--surface)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:text-[var(--ink)]'}`}>
            {on && <motion.span layoutId={`br-${id}`} className="absolute inset-0 rounded-full" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <span className="relative">{b.name}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Empty({ icon, title, note, action }: { icon: ReactNode; title: string; note?: string; action?: ReactNode }) {
  return (
    <div className="py-12 text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-[var(--brand-50)] text-[var(--brand)]">{icon}</div>
      <p className="mt-3 font-bold text-[var(--ink)]">{title}</p>
      {note && <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ink-3)]">{note}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}


/** Big tick that pops after a save, then fades out by itself. */
export function SuccessBurst({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => { const t = setTimeout(onDone, 1600); return () => clearTimeout(t); }, [onDone]);
  return (
    <motion.div role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] grid place-items-center bg-black/25 backdrop-blur-sm" onClick={onDone}>
      <motion.div initial={{ scale: 0.6, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 18 }}
        className="rounded-[32px] bg-[var(--surface)] px-10 py-8 text-center shadow-2xl">
        <motion.svg viewBox="0 0 52 52" className="mx-auto h-20 w-20">
          <motion.circle cx="26" cy="26" r="24" fill="none" stroke="var(--success)" strokeWidth="3" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5 }} />
          <motion.path d="M15 27 l7 7 l15 -16" fill="none" stroke="var(--success)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.35, duration: 0.35 }} />
        </motion.svg>
        <p className="mt-3 text-lg font-extrabold text-[var(--ink)]">{text}</p>
      </motion.div>
    </motion.div>
  );
}
