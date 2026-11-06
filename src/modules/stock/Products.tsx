import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronRight, LayoutGrid, ListChecks, PackageSearch, Pencil, Plus, Rows3, Search, X } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { EXPIRY_DAYS, PLATS, ZERO_ONLINE, daysTo, lotsIn, nearestExpiry, onlineRange, priceOf, qtyOf, score, statusOf, unitOf, valueOf, type SItem } from './data';
import { Empty, PriceInputs, StatusDot, Thumb, baht, num, toStr, useStock } from './parts';

export type Filter = { status?: 'low' | 'out' | 'expiring' | 'all'; brand?: string };
type View = 'list' | 'grid';
const VIEW_KEY = 'aap:stock-view2';

const STATUS: { key: NonNullable<Filter['status']>; label: string }[] = [
  { key: 'all', label: 'ทั้งหมด' }, { key: 'low', label: 'ใกล้หมด' }, { key: 'out', label: 'หมด' }, { key: 'expiring', label: 'ใกล้หมดอายุ' },
];
const QTY_COLOR = { ok: 'var(--ink)', low: '#B45309', out: 'var(--danger)' } as const;
/** Desktop row columns: product · stock · store · online · value held · expiry · chevron. */
const COLS = 'lg:grid-cols-[minmax(0,1fr)_6rem_6.5rem_8rem_7rem_7.5rem_1.25rem]';

const onlineText = (i: SItem) => { const [lo, hi] = onlineRange(priceOf(i).online); return lo === hi ? baht(lo) : `${baht(lo)}–${hi.toLocaleString('th-TH')}`; };
const expiryText = (date: string | null) => {
  if (!date) return { t: '—', c: 'var(--ink-3)' };
  const d = daysTo(date);
  return { t: d < 0 ? 'หมดอายุแล้ว' : `${d} วัน`, c: d <= 30 ? 'var(--danger)' : d <= EXPIRY_DAYS ? '#B45309' : 'var(--ink-3)' };
};

/** Product list. Rows by default: one line per product, numbers aligned, colour only where it matters. */
export function Products({ filter, setFilter }: { filter: Filter; setFilter: (f: Filter) => void }) {
  const { items, branch, setBranch, branchList, open, edit, canEdit } = useStock();
  const [q, setQ] = useState('');
  const [view, setView] = useState<View>(() => { try { return (localStorage.getItem(VIEW_KEY) as View) || 'list'; } catch { return 'list'; } });
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [quick, setQuick] = useState(false);
  const status = filter.status ?? 'all';
  const brands = useMemo(() => [...new Set(items.map((i) => i.brand).filter(Boolean))].sort(), [items]);

  const base = useMemo(() => items.filter((i) => (!branch || lotsIn(i, branch).length > 0) && (filter.brand == null || i.brand === filter.brand)), [items, branch, filter.brand]);
  const counts = useMemo(() => ({
    all: base.length,
    low: base.filter((i) => statusOf(i, branch) !== 'ok').length,
    out: base.filter((i) => statusOf(i, branch) === 'out').length,
    expiring: base.filter((i) => { const e = nearestExpiry(i, branch); return e && daysTo(e) <= EXPIRY_DAYS; }).length,
  }), [base, branch]);
  const shown = useMemo(() => {
    let list = base;
    if (status === 'low') list = list.filter((i) => statusOf(i, branch) !== 'ok');
    if (status === 'out') list = list.filter((i) => statusOf(i, branch) === 'out');
    if (status === 'expiring') list = list.filter((i) => { const e = nearestExpiry(i, branch); return e && daysTo(e) <= EXPIRY_DAYS; })
      .sort((a, b) => nearestExpiry(a, branch)!.localeCompare(nearestExpiry(b, branch)!));
    if (q.trim()) list = list.map((i) => ({ i, s: score(i, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.i);
    return list;
  }, [base, branch, status, q]);

  const setV = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ } };
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const stopPicking = () => { setPicking(false); setSel(new Set()); };
  const click = (i: SItem) => (picking ? toggle(i.id) : open(i));
  const limit = 400;
  const select = 'h-10 rounded-xl border-0 bg-[var(--surface)] py-0 pl-3 pr-8 text-sm font-medium text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] focus:ring-2 focus:ring-[var(--brand)]';

  return (
    <div className="space-y-3">
      {/* Search + create */}
      <div className="flex gap-2">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl bg-[var(--surface)] px-4 ring-1 ring-inset ring-[var(--line)] focus-within:ring-2 focus-within:ring-[var(--brand)]">
          <Search size={18} className="shrink-0 text-[var(--ink-3)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ, SKU, บาร์โค้ด" aria-label="ค้นหาสินค้า"
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-[var(--ink)] !shadow-none !outline-none focus:ring-0" />
          {q && <button onClick={() => setQ('')} aria-label="ล้างคำค้นหา" className="grid h-9 w-9 place-items-center text-[var(--ink-3)]"><X size={18} /></button>}
        </label>
        {canEdit && <Button onClick={() => edit(null)} leftIcon={<Plus size={18} />} className="hidden shrink-0 !rounded-2xl sm:inline-flex">สร้างสินค้า</Button>}
      </div>

      {/* Filters: one tidy line */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="สถานะ" className="no-scrollbar flex max-w-full overflow-x-auto rounded-xl bg-[var(--surface)] p-1 ring-1 ring-inset ring-[var(--line)]">
          {STATUS.map((s) => {
            const on = status === s.key;
            return (
              <button key={s.key} role="tab" aria-selected={on} onClick={() => setFilter({ ...filter, status: s.key })}
                className={`relative min-h-[34px] shrink-0 rounded-lg px-3 text-sm font-medium transition-colors ${on ? 'text-[var(--ink)]' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>
                {on && <motion.span layoutId="stk-status" className="absolute inset-0 rounded-lg bg-[var(--bg)] shadow-sm ring-1 ring-inset ring-[var(--line)]" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                <span className="relative">{s.label} <span className="num text-xs text-[var(--ink-3)]">{counts[s.key]}</span></span>
              </button>
            );
          })}
        </div>
        {branchList.length > 1 && (
          <select value={branch ?? ''} onChange={(e) => setBranch(e.target.value || null)} aria-label="สาขา" className={select}>
            <option value="">ทุกสาขา</option>
            {branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <select value={filter.brand ?? '__all'} onChange={(e) => setFilter({ ...filter, brand: e.target.value === '__all' ? undefined : e.target.value })} aria-label="บริษัท" className={`${select} max-w-[12rem]`}>
          <option value="__all">ทุกบริษัท</option>
          {brands.map((b) => <option key={b} value={b}>{b}</option>)}
          <option value="">ไม่ระบุบริษัท</option>
        </select>
        <div className="ml-auto flex items-center gap-1">
          {canEdit && (
            <button onClick={() => (picking ? stopPicking() : setPicking(true))} aria-pressed={picking}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium transition ${picking ? 'bg-[var(--brand-50)] text-[var(--brand-600)]' : 'text-[var(--ink-2)] hover:bg-[var(--surface)]'}`}>
              <ListChecks size={16} />{picking ? 'เลิกเลือก' : 'เลือกหลายรายการ'}
            </button>
          )}
          <div role="radiogroup" aria-label="มุมมอง" className="flex rounded-xl bg-[var(--surface)] p-1 ring-1 ring-inset ring-[var(--line)]">
            {([['list', Rows3, 'แบบแถว'], ['grid', LayoutGrid, 'แบบบล็อก']] as const).map(([k, Icon, label]) => (
              <button key={k} role="radio" aria-checked={view === k} aria-label={label} title={label} onClick={() => setV(k)}
                className={`grid h-8 w-9 place-items-center rounded-lg transition ${view === k ? 'bg-[var(--bg)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-3)]'}`}><Icon size={16} /></button>
            ))}
          </div>
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="m-card"><Empty icon={<PackageSearch size={28} />} title={items.length ? 'ไม่พบสินค้าที่ตรงกัน' : 'ยังไม่มีสินค้า'} note={items.length ? 'ลองเปลี่ยนคำค้นหรือตัวกรอง' : 'รอเชื่อมชีตรายการสินค้า หรือกดสร้างสินค้า'}
          action={canEdit && !items.length ? <Button onClick={() => edit(null)} leftIcon={<Plus size={18} />}>สร้างสินค้า</Button> : undefined} /></div>
      ) : view === 'list' ? (
        <div className="overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
          {/* Column header (desktop) */}
          <div className={`hidden items-center gap-4 border-b border-[var(--line)] bg-[var(--bg)] px-4 py-2.5 text-xs font-medium text-[var(--ink-3)] lg:grid ${COLS}`}>
            <span>สินค้า <span className="num">({num(shown.length)})</span></span>
            <span className="text-right">คงเหลือ</span>
            <span className="text-right">หน้าร้าน</span>
            <span className="text-right">ออนไลน์</span>
            <span className="text-right">ทุนค้าง</span>
            <span className="text-right">หมดอายุเร็วสุด</span>
            <span />
          </div>
          <ul className="divide-y divide-[var(--line)]">
            {shown.slice(0, limit).map((i) => <Row key={i.id} item={i} picking={picking} picked={sel.has(i.id)} onClick={() => click(i)} />)}
          </ul>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {shown.slice(0, limit).map((i) => <Tile key={i.id} item={i} picking={picking} picked={sel.has(i.id)} onClick={() => click(i)} />)}
        </div>
      )}
      {shown.length > limit && <p className="text-center text-sm text-[var(--ink-3)]">แสดง {limit} รายการแรก ค้นหาเพื่อดูตัวอื่น</p>}

      {/* Selection bar */}
      <AnimatePresence>
        {picking && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+84px)] z-40 mx-auto flex max-w-lg items-center gap-2 rounded-2xl bg-[var(--surface)] p-2 pl-4 shadow-[0_16px_40px_-12px_rgb(0_0_0/.35)] ring-1 ring-[var(--line)] lg:bottom-6">
            <span className="num flex-1 text-sm font-semibold text-[var(--ink)]">เลือกแล้ว {sel.size} รายการ</span>
            <button onClick={() => setSel(sel.size === shown.length ? new Set() : new Set(shown.map((i) => i.id)))} className="h-10 rounded-xl px-3 text-sm font-medium text-[var(--ink-2)] hover:bg-[var(--bg)]">
              {sel.size === shown.length ? 'ไม่เลือกเลย' : 'เลือกทั้งหมด'}
            </button>
            <Button onClick={() => setQuick(true)} disabled={!sel.size} leftIcon={<Pencil size={16} />} className="!rounded-xl">แก้ไขด่วน</Button>
          </motion.div>
        )}
      </AnimatePresence>
      {canEdit && !picking && <button onClick={() => edit(null)} aria-label="สร้างสินค้า" className="fixed bottom-[calc(env(safe-area-inset-bottom)+84px)] right-4 z-30 grid h-14 w-14 place-items-center rounded-full text-white shadow-lg sm:hidden" style={{ background: 'var(--brand-grad)' }}><Plus size={26} /></button>}

      {quick && <QuickEdit ids={[...sel]} onClose={() => setQuick(false)} onDone={() => { setQuick(false); stopPicking(); }} />}
    </div>
  );
}

function Pick({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center rounded-md transition ${on ? 'bg-[var(--brand)] text-white' : 'ring-1 ring-inset ring-[var(--ink-3)]'}`}>
      {on && <Check size={14} strokeWidth={3} />}
    </span>
  );
}

/** One product per row. Phone: name left, stock and price right. Desktop: aligned columns. */
function Row({ item, picking, picked, onClick }: { item: SItem; picking: boolean; picked: boolean; onClick: () => void }) {
  const { branch } = useStock();
  const q = qtyOf(item, branch);
  const st = statusOf(item, branch);
  const p = priceOf(item);
  const exp = expiryText(nearestExpiry(item, branch));
  const lots = lotsIn(item, branch).filter((l) => l.qty > 0).length;
  return (
    <li>
      <button onClick={onClick} aria-pressed={picking ? picked : undefined}
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-[var(--bg)] sm:px-4 lg:gap-4 ${COLS} ${picked ? 'bg-[var(--brand-50)]' : ''}`}>
        <span className="flex min-w-0 items-center gap-3">
          {picking && <Pick on={picked} />}
          <Thumb item={item} size={44} className="!rounded-xl" />
          <span className="min-w-0">
            <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-[var(--ink)] lg:line-clamp-1">{item.name}</span>
            <span className="num block truncate text-xs text-[var(--ink-3)]">{item.sku || 'ไม่มี SKU'}{item.brand && ` · ${item.brand}`}{lots > 1 && ` · ${lots} ล็อต`}</span>
          </span>
        </span>

        {/* Phone: stacked numbers on the right */}
        <span className="text-right lg:hidden">
          <span className="num block text-[17px] font-bold leading-tight" style={{ color: QTY_COLOR[st] }}>{num(q)} <span className="text-xs font-normal text-[var(--ink-3)]">{unitOf(item)}</span></span>
          <span className="num block text-xs text-[var(--ink-2)]">{baht(p.store)}</span>
          {exp.t !== '—' && daysTo(nearestExpiry(item, branch)!) <= EXPIRY_DAYS && <span className="num block text-[11px] font-medium" style={{ color: exp.c }}>หมดอายุ {exp.t}</span>}
        </span>

        {/* Desktop columns */}
        <span className="num hidden text-right lg:block"><span className="text-[15px] font-bold" style={{ color: QTY_COLOR[st] }}>{num(q)}</span> <span className="text-xs text-[var(--ink-3)]">{unitOf(item)}</span></span>
        <span className="num hidden text-right text-[15px] text-[var(--ink)] lg:block">{baht(p.store)}</span>
        <span className="num hidden text-right text-[15px] text-[var(--ink-2)] lg:block" title={PLATS.map((x) => `${x.label} ${baht(p.online[x.key])}`).join(' · ')}>{onlineText(item)}</span>
        <span className="num hidden text-right text-sm text-[var(--ink-2)] lg:block">{baht(Math.round(valueOf(item, branch)))}</span>
        <span className="num hidden text-right text-sm lg:block" style={{ color: exp.c }}>{exp.t}</span>
        <ChevronRight size={16} className="hidden text-[var(--ink-3)] lg:block" />
      </button>
    </li>
  );
}

/** Block view: photo first, then name, stock and store price. */
function Tile({ item, picking, picked, onClick }: { item: SItem; picking: boolean; picked: boolean; onClick: () => void }) {
  const { branch } = useStock();
  const q = qtyOf(item, branch);
  const st = statusOf(item, branch);
  return (
    <button onClick={onClick} aria-pressed={picking ? picked : undefined}
      className={`group relative flex flex-col rounded-2xl bg-[var(--surface)] p-2.5 text-left ring-1 ring-inset transition hover:shadow-md ${picked ? 'ring-2 ring-[var(--brand)]' : 'ring-[var(--line)]'}`}>
      <span className="grid aspect-square place-items-center overflow-hidden rounded-xl bg-[var(--bg)]">
        <Thumb item={item} size={120} className="!h-full !w-full !rounded-none !ring-0" />
      </span>
      {picking && <span className="absolute left-4 top-4"><Pick on={picked} /></span>}
      {st !== 'ok' && <span className="absolute right-4 top-4"><StatusDot item={item} branch={branch} /></span>}
      <span className="mt-2 line-clamp-2 min-h-[2.5em] text-sm font-semibold leading-snug text-[var(--ink)]">{item.name}</span>
      <span className="num mt-1 flex items-baseline justify-between gap-2">
        <span className="text-[17px] font-bold" style={{ color: QTY_COLOR[st] }}>{num(q)} <span className="text-xs font-normal text-[var(--ink-3)]">{unitOf(item)}</span></span>
        <span className="text-sm text-[var(--ink-2)]">{baht(priceOf(item).store)}</span>
      </span>
    </button>
  );
}

/** Change the same fields on every selected product at once. Blank fields are left as they are. */
function QuickEdit({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const { items, quickEdit } = useStock();
  const picked = items.filter((i) => ids.includes(i.id));
  const [f, setF] = useState({ store: '', min: '', brand: '', category: '' });
  const [online, setOnline] = useState(toStr(ZERO_ONLINE));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const n = (s: string) => (s.trim() === '' ? undefined : Number(s));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await quickEdit(ids, { store: n(f.store), online: Object.fromEntries(PLATS.filter((x) => online[x.key].trim() !== '').map((x) => [x.key, Number(online[x.key])])), min: n(f.min), brand: f.brand.trim() || undefined, category: f.category.trim() || undefined });
      onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(false); }
  };
  const field = (k: keyof typeof f, label: string, numeric = true, ph = 'ไม่เปลี่ยน') => (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-[var(--ink-2)]">{label}</span>
      <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} inputMode={numeric ? 'decimal' : undefined} type={numeric ? 'number' : 'text'} placeholder={ph} className="input-field" />
    </label>
  );
  return (
    <Modal open onClose={onClose} title="แก้ไขด่วน" subtitle={`${ids.length} รายการ · ช่องที่เว้นว่างจะไม่เปลี่ยน`} icon={<Pencil size={20} />} size="md"
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={save} loading={busy}>บันทึก {ids.length} รายการ</Button></>}>
      <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1">
        {picked.slice(0, 12).map((i) => <span key={i.id} className="flex shrink-0 items-center gap-2 rounded-full bg-[var(--bg)] py-1 pl-1 pr-3 text-sm"><Thumb item={i} size={26} className="!rounded-full" /><span className="max-w-[10rem] truncate">{i.name}</span></span>)}
        {picked.length > 12 && <span className="shrink-0 self-center text-sm text-[var(--ink-3)]">+{picked.length - 12}</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><PriceInputs store={f.store} online={online} onStore={(v) => setF({ ...f, store: v })} onOnline={setOnline} blankHint="ไม่เปลี่ยน" /></div>
        {field('min', 'แจ้งเตือนเมื่อเหลือไม่เกิน')}
        {field('brand', 'บริษัท / แบรนด์', false)}
        <div className="sm:col-span-2">{field('category', 'หมวดหมู่', false)}</div>
      </div>
      {err && <p className="mt-3 rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}
    </Modal>
  );
}
