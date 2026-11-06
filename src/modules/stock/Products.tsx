import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckSquare, LayoutGrid, Layers, PackageSearch, Pencil, Plus, Rows3, Search, Square, X, Zap } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { EXPIRY_DAYS, PLATS, ZERO_ONLINE, daysTo, lotsIn, nearestExpiry, priceOf, qtyOf, score, statusOf, unitOf, valueOf, type SItem } from './data';
import { BranchChips, Empty, ExpiryChip, PriceInputs, Prices, toStr, StatusDot, Thumb, baht, ease, num, useStock } from './parts';

export type Filter = { status?: 'low' | 'out' | 'expiring' | 'all'; brand?: string };
type View = 'grid' | 'table';
const VIEW_KEY = 'aap:stock-view';

const STATUS: { key: NonNullable<Filter['status']>; label: string }[] = [
  { key: 'all', label: 'ทั้งหมด' }, { key: 'low', label: 'ใกล้หมด/หมด' }, { key: 'out', label: 'หมดแล้ว' }, { key: 'expiring', label: 'ใกล้หมดอายุ' },
];

/** Product list: search, filters, grid or table, select several for a quick edit. */
export function Products({ filter, setFilter }: { filter: Filter; setFilter: (f: Filter) => void }) {
  const { items, branch, setBranch, open, edit, canEdit } = useStock();
  const [q, setQ] = useState('');
  const [view, setView] = useState<View>(() => { try { return (localStorage.getItem(VIEW_KEY) as View) || 'grid'; } catch { return 'grid'; } });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [quick, setQuick] = useState(false);
  const status = filter.status ?? 'all';
  const brands = useMemo(() => [...new Set(items.map((i) => i.brand).filter(Boolean))].sort(), [items]);

  const shown = useMemo(() => {
    let list = items.filter((i) => !branch || lotsIn(i, branch).length > 0);
    if (filter.brand != null) list = list.filter((i) => i.brand === filter.brand);
    if (status === 'low') list = list.filter((i) => statusOf(i, branch) !== 'ok');
    if (status === 'out') list = list.filter((i) => statusOf(i, branch) === 'out');
    if (status === 'expiring') list = list.filter((i) => { const e = nearestExpiry(i, branch); return e && daysTo(e) <= EXPIRY_DAYS; })
      .sort((a, b) => nearestExpiry(a, branch)!.localeCompare(nearestExpiry(b, branch)!));
    if (q.trim()) list = list.map((i) => ({ i, s: score(i, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.i);
    return list;
  }, [items, branch, filter.brand, status, q]);

  const setV = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ } };
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const selecting = sel.size > 0;
  const click = (i: SItem) => (selecting ? toggle(i.id) : open(i));

  return (
    <div className="space-y-3">
      <BranchChips id="pl" value={branch} onChange={setBranch} allowAll />

      <div className="flex gap-2">
        <label className="m-card flex h-12 min-w-0 flex-1 items-center gap-2 px-4 focus-within:ring-2 focus-within:ring-[var(--brand)]">
          <Search size={20} className="shrink-0 text-[var(--ink-3)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / SKU / บาร์โค้ด / บริษัท" aria-label="ค้นหาสินค้า"
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-[var(--ink)] outline-none focus:ring-0" />
          {q && <button onClick={() => setQ('')} aria-label="ล้าง" className="grid h-9 w-9 place-items-center"><X size={18} /></button>}
        </label>
        <div role="radiogroup" aria-label="มุมมอง" className="m-card flex shrink-0 p-1">
          {([['grid', LayoutGrid, 'แบบบล็อก'], ['table', Rows3, 'แบบแถว']] as const).map(([k, Icon, label]) => (
            <button key={k} role="radio" aria-checked={view === k} aria-label={label} title={label} onClick={() => setV(k)}
              className={`relative grid h-10 w-10 place-items-center rounded-xl ${view === k ? 'text-[var(--brand)]' : 'text-[var(--ink-3)]'}`}>
              {view === k && <motion.span layoutId="stock-view" className="absolute inset-0 rounded-xl bg-[var(--brand-50)]" />}
              <Icon size={18} className="relative" />
            </button>
          ))}
        </div>
        {canEdit && <Button onClick={() => edit(null)} leftIcon={<Plus size={18} />} className="hidden shrink-0 sm:inline-flex">สร้างสินค้า</Button>}
      </div>

      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
        {STATUS.map((s) => (
          <button key={s.key} onClick={() => setFilter({ ...filter, status: s.key })}
            className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-sm font-semibold transition ${status === s.key ? 'bg-[var(--ink)] text-[var(--surface)]' : 'bg-[var(--surface)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]'}`}>{s.label}</button>
        ))}
        <span className="mx-1 h-6 w-px shrink-0 bg-[var(--line)]" />
        <select value={filter.brand ?? '__all'} onChange={(e) => setFilter({ ...filter, brand: e.target.value === '__all' ? undefined : e.target.value })} aria-label="บริษัท"
          className="min-h-[36px] shrink-0 rounded-full border-0 bg-[var(--surface)] py-0 pl-3.5 pr-8 text-sm font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] focus:ring-[var(--brand)]">
          <option value="__all">ทุกบริษัท</option>
          {brands.map((b) => <option key={b} value={b}>{b}</option>)}
          <option value="">ไม่ระบุบริษัท</option>
        </select>
        {canEdit && <button onClick={() => setSel(selecting ? new Set() : new Set(shown.map((i) => i.id)))}
          className="ml-auto inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[var(--brand)] hover:bg-[var(--brand-50)]">
          {selecting ? <><X size={16} />ยกเลิกเลือก</> : <><CheckSquare size={16} />เลือกเพื่อแก้ด่วน</>}
        </button>}
      </div>

      <p className="num px-1 text-sm text-[var(--ink-3)]">{num(shown.length)} รายการ · ทุนรวม {baht(Math.round(shown.reduce((t, i) => t + valueOf(i, branch), 0)))}</p>

      {shown.length === 0 ? (
        <div className="m-card"><Empty icon={<PackageSearch size={28} />} title={items.length ? 'ไม่พบสินค้าที่ตรงกัน' : 'ยังไม่มีสินค้า'} note={items.length ? 'ลองเปลี่ยนคำค้นหรือตัวกรอง' : 'รอเชื่อมชีตรายการสินค้า หรือกดสร้างสินค้า'}
          action={canEdit && !items.length ? <Button onClick={() => edit(null)} leftIcon={<Plus size={18} />}>สร้างสินค้า</Button> : undefined} /></div>
      ) : view === 'grid' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {shown.slice(0, 240).map((i, n) => <Card key={i.id} item={i} n={n} picked={sel.has(i.id)} selecting={selecting} onClick={() => click(i)} onPick={canEdit ? () => toggle(i.id) : undefined} />)}
        </div>
      ) : (
        <Table rows={shown.slice(0, 500)} sel={sel} selecting={selecting} onClick={click} onPick={canEdit ? toggle : undefined} />
      )}
      {shown.length > (view === 'grid' ? 240 : 500) && <p className="text-center text-sm text-[var(--ink-3)]">แสดง {view === 'grid' ? 240 : 500} รายการแรก ค้นหาเพื่อดูตัวอื่น</p>}

      {/* Floating bar for the selection */}
      <AnimatePresence>
        {selecting && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+84px)] z-40 mx-auto flex max-w-md items-center gap-2 rounded-full bg-[var(--ink)] p-2 pl-5 text-[var(--surface)] shadow-2xl lg:bottom-6">
            <span className="num flex-1 font-bold">เลือก {sel.size} รายการ</span>
            <button onClick={() => setQuick(true)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-5 font-bold text-white" style={{ background: 'var(--brand-grad)' }}><Zap size={16} />แก้ไขด่วน</button>
          </motion.div>
        )}
      </AnimatePresence>
      {canEdit && <button onClick={() => edit(null)} aria-label="สร้างสินค้า" className="fixed bottom-[calc(env(safe-area-inset-bottom)+84px)] right-4 z-30 grid h-14 w-14 place-items-center rounded-full text-white shadow-xl sm:hidden" style={{ background: 'var(--brand-grad)' }}><Plus size={26} /></button>}

      {quick && <QuickEdit ids={[...sel]} onClose={() => setQuick(false)} onDone={() => { setQuick(false); setSel(new Set()); }} />}
    </div>
  );
}

function Card({ item, n, picked, selecting, onClick, onPick }: { item: SItem; n: number; picked: boolean; selecting: boolean; onClick: () => void; onPick?: () => void }) {
  const { branch } = useStock();
  const q = qtyOf(item, branch);
  const st = statusOf(item, branch);
  const lots = lotsIn(item, branch).filter((l) => l.qty > 0).length;
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(n, 16) * 0.025, ease }} whileHover={{ y: -4 }}
      className={`m-card group relative flex flex-col overflow-hidden p-3 transition-shadow hover:shadow-[0_18px_40px_-18px_rgb(var(--brand-rgb)/.45)] ${picked ? 'ring-2 ring-[var(--brand)]' : ''}`}>
      <button onClick={onClick} className="flex flex-1 flex-col text-left" aria-label={item.name}>
        <div className="relative grid aspect-square place-items-center overflow-hidden rounded-2xl bg-[var(--bg)]">
          <Thumb item={item} size={140} className="!h-full !w-full !rounded-none !ring-0 transition duration-500 group-hover:scale-105" />
          <span className="absolute left-2 top-2"><StatusDot item={item} branch={branch} /></span>
          {lots > 1 && <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm"><Layers size={11} />{lots} ล็อต</span>}
        </div>
        <p className="mt-2.5 text-xs font-semibold text-[var(--ink-3)]">{item.brand || '—'}</p>
        <p className="line-clamp-2 min-h-[2.6em] text-[15px] font-bold leading-snug text-[var(--ink)]">{item.name}</p>
        <p className="num text-[11px] text-[var(--ink-3)]">SKU {item.sku || '—'}</p>
        <div className="mt-2 flex items-end justify-between gap-2">
          <p className="num text-[26px] font-black leading-none" style={{ color: st === 'ok' ? 'var(--ink)' : st === 'low' ? '#D97706' : 'var(--danger)' }}>
            {num(q)}<span className="ml-1 text-xs font-semibold text-[var(--ink-3)]">{unitOf(item)}</span>
          </p>
          <ExpiryChip date={nearestExpiry(item, branch)} />
        </div>
        <div className="mt-2"><Prices item={item} /></div>
      </button>
      {onPick && (
        <button onClick={onPick} aria-label={picked ? 'ยกเลิกเลือก' : 'เลือก'} aria-pressed={picked}
          className={`absolute right-1 top-1 grid h-11 w-11 place-items-center transition ${selecting || picked ? 'opacity-100' : 'opacity-0 focus:opacity-100 group-hover:opacity-100'}`}>
          <span className={`grid h-7 w-7 place-items-center rounded-lg shadow ${picked ? 'text-white' : 'bg-[var(--surface)] text-[var(--ink-3)]'}`} style={picked ? { background: 'var(--brand-grad)' } : undefined}>
            {picked ? <CheckSquare size={16} /> : <Square size={16} />}
          </span>
        </button>
      )}
    </motion.div>
  );
}

function Table({ rows, sel, selecting, onClick, onPick }: { rows: SItem[]; sel: Set<string>; selecting: boolean; onClick: (i: SItem) => void; onPick?: (id: string) => void }) {
  const { branch } = useStock();
  return (
    <div className="m-card overflow-x-auto">
      <table className="w-full min-w-[980px] text-sm">
        <thead>
          <tr className="border-b border-[var(--line)] text-left text-xs text-[var(--ink-3)]">
            {onPick && <th className="w-10 p-3" />}
            <th className="p-3 font-semibold">สินค้า</th>
            <th className="p-3 text-right font-semibold">คงเหลือ</th>
            <th className="p-3 text-right font-semibold">หน้าร้าน</th>
            {PLATS.map((x) => <th key={x.key} className="p-3 text-right font-semibold"><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: x.color }} />{x.label}</span></th>)}
            <th className="p-3 text-right font-semibold">ทุนค้าง</th>
            <th className="p-3 font-semibold">ล็อต / หมดอายุ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((i, n) => {
            const p = priceOf(i);
            const st = statusOf(i, branch);
            return (
              <motion.tr key={i.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(n, 20) * 0.015 }}
                onClick={() => onClick(i)} className={`cursor-pointer border-b border-[var(--line)] last:border-0 hover:bg-[var(--bg)] ${sel.has(i.id) ? 'bg-[var(--brand-50)]' : ''}`}>
                {onPick && <td className="p-3" onClick={(e) => { e.stopPropagation(); onPick(i.id); }}>
                  <span className={`grid h-6 w-6 place-items-center rounded-md ${sel.has(i.id) ? 'text-white' : 'text-[var(--ink-3)] ring-1 ring-inset ring-[var(--line)]'} ${selecting || sel.has(i.id) ? '' : 'opacity-60'}`}
                    style={sel.has(i.id) ? { background: 'var(--brand-grad)' } : undefined}>{sel.has(i.id) && <CheckSquare size={14} />}</span>
                </td>}
                <td className="p-3">
                  <span className="flex items-center gap-3">
                    <Thumb item={i} size={44} />
                    <span className="min-w-0">
                      <span className="block font-bold text-[var(--ink)]">{i.name}</span>
                      <span className="num text-xs text-[var(--ink-3)]">{i.brand || '—'} · SKU {i.sku || '—'}</span>
                    </span>
                  </span>
                </td>
                <td className="num p-3 text-right"><span className="text-[17px] font-black" style={{ color: st === 'ok' ? 'var(--ink)' : st === 'low' ? '#D97706' : 'var(--danger)' }}>{num(qtyOf(i, branch))}</span> <span className="text-xs text-[var(--ink-3)]">{unitOf(i)}</span></td>
                <td className="num p-3 text-right font-bold text-[var(--ink)]">{baht(p.store)}</td>
                {PLATS.map((x) => <td key={x.key} className="num p-3 text-right font-bold text-[var(--ink)]">{p.online[x.key] ? baht(p.online[x.key]) : '—'}</td>)}
                <td className="num p-3 text-right text-[var(--ink-2)]">{baht(Math.round(valueOf(i, branch)))}</td>
                <td className="p-3"><span className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-[var(--ink-3)]">{lotsIn(i, branch).filter((l) => l.qty > 0).length} ล็อต</span><ExpiryChip date={nearestExpiry(i, branch)} /></span></td>
              </motion.tr>
            );
          })}
        </tbody>
      </table>
    </div>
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
