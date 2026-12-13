import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, FileUp, Image as ImageIcon, LayoutGrid, Loader2, Plus, Rows3, Search, Settings2, Trash2, TriangleAlert, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { SheetListMenu } from '@/modules/ordercenter/book/SheetListMenu';
import { FullscreenButton } from '@/modules/ordercenter/book/FullscreenButton';
import { brandColor } from '@/modules/stock/parts';
import SHEET_IMAGES from '@/modules/stock/sheetImages.json';

/**
 * ใบราคาออนไลน์ — price list per supplier company: cost → Shopee / Lazada / TikTok price from a margin (price = cost ÷ (1 − margin)),
 * minus the platform fee for the profit. Margin can be set for a whole company or per product. Pictures follow the SKU (same pictures as stock).
 */
interface Item { id: string; brand: string; section: string; pos: number; sku: string; sku_box: string; sku_case: string; name: string; size: string; cost: number | null; retail: number | null; m_shopee: number | null; m_lazada: number | null; m_tiktok: number | null; note: string }
interface Brand { name: string; pos: number; m_shopee: number | null; m_lazada: number | null; m_tiktok: number | null }
type PKey = 'shopee' | 'lazada' | 'tiktok';
const PLAT: { k: PKey; m: 'm_shopee' | 'm_lazada' | 'm_tiktok'; name: string; color: string }[] = [
  { k: 'shopee', m: 'm_shopee', name: 'Shopee', color: '#ee4d2d' },
  { k: 'lazada', m: 'm_lazada', name: 'Lazada', color: '#2b3bd4' },
  { k: 'tiktok', m: 'm_tiktok', name: 'TikTok', color: '#111827' },
];
const DEF_FEES: Record<PKey, number> = { shopee: 0.28, lazada: 0.21, tiktok: 0.22 };
const COLS = 'id, brand, section, pos, sku, sku_box, sku_case, name, size, cost, retail, m_shopee, m_lazada, m_tiktok, note';
const ROW_H = 76;
const nf = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 });
const baht = (n: number) => `฿${nf.format(Math.round(n))}`;
const missing = (m: string) => /price_|does not exist|schema cache/i.test(m);
const friendly = (m: string) => /failed to fetch/i.test(m) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง' : missing(m) ? 'ยังไม่มีตาราง — ให้แอดมินรัน SQL ไฟล์ 20261213180000_price_sheet.sql ก่อน' : m;

// pictures: cut out of the stock sheet and served as /sheet-img/<barcode>.webp (barcodes match with or without leading zeros)
const IMG = new Set(SHEET_IMAGES as string[]);
const z0 = (c: string) => c.replace(/^0+/, '');
const IMG_Z = new Map([...IMG].map((c) => [z0(c), c]));
const sheetImg = (codes: string[]) => { for (const c of codes) { if (!c) continue; const k = IMG.has(c) ? c : IMG_Z.get(z0(c)); if (k) return `${import.meta.env.BASE_URL}sheet-img/${k}.webp`; } return ''; };

const calc = (cost: number | null, m: number | null, fee: number) => {
  if (cost == null || m == null || m < 0 || m >= 0.95) return null;
  const price = cost / (1 - m), net = price * (1 - fee);
  return { price, net, profit: net - cost, real: price ? (net - cost) / price : 0 };
};

export function PriceSheet() {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [fees, setFees] = useState<Record<PKey, number>>(DEF_FEES);
  const [stockImg, setStockImg] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);
  const [brand, setBrand] = useState('');
  const [q, setQ] = useState('');
  const [view, setView] = useState<'rows' | 'cards'>(() => (window.matchMedia('(max-width: 700px)').matches ? 'cards' : 'rows'));
  const [only, setOnly] = useState<'' | 'note' | 'nocost'>('');
  const [edit, setEdit] = useState<Item | 'new' | null>(null);
  const [showSet, setShowSet] = useState(false);
  const [importing, setImporting] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let off = false; setLoading(true);
    (async () => {
      try {
        const all: Item[] = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase.from('price_items').select(COLS).order('brand').order('pos').range(from, from + 999);
          if (error) throw new Error(error.message);
          all.push(...((data ?? []) as Item[]));
          if ((data?.length ?? 0) < 1000) break;
        }
        const [b, s] = await Promise.all([supabase.from('price_brands').select('*').order('pos'), supabase.from('price_settings').select('value').eq('key', 'fees').maybeSingle()]);
        if (b.error) throw new Error(b.error.message);
        if (off) return;
        setItems(all); setBrands((b.data ?? []) as Brand[]); setErr('');
        if (s.data?.value) setFees({ ...DEF_FEES, ...(s.data.value as Partial<Record<PKey, number>>) });
      } catch (e) { if (!off) setErr(friendly(e instanceof Error ? e.message : String(e))); }
      finally { if (!off) setLoading(false); }
    })();
    return () => { off = true; };
  }, [tick]);

  // pictures that only exist on the stock products (matched by SKU / barcode)
  useEffect(() => {
    let off = false;
    void (async () => {
      const m = new Map<string, string>();
      for (let from = 0; from < 6000; from += 1000) {
        const { data } = await supabase.from('products').select('sku, barcode, image_url').not('image_url', 'is', null).range(from, from + 999);
        for (const p of (data ?? []) as { sku: string | null; barcode: string | null; image_url: string | null }[]) { if (p.image_url) { if (p.sku) m.set(z0(p.sku), p.image_url); if (p.barcode) m.set(z0(p.barcode), p.image_url); } }
        if ((data?.length ?? 0) < 1000) break;
      }
      if (!off) setStockImg(m);
    })();
    return () => { off = true; };
  }, []);
  const imgOf = useCallback((it: Pick<Item, 'sku' | 'sku_box' | 'sku_case'>) => {
    const codes = [it.sku, it.sku_box, it.sku_case];
    return sheetImg(codes) || codes.map((c) => c && stockImg.get(z0(c))).find(Boolean) || '';
  }, [stockImg]);

  const counts = useMemo(() => { const m = new Map<string, number>(); for (const i of items) m.set(i.brand, (m.get(i.brand) ?? 0) + 1); return m; }, [items]);
  const brandList = useMemo(() => { const names = new Set([...brands.map((b) => b.name), ...counts.keys()]); const pos = new Map(brands.map((b) => [b.name, b.pos])); return [...names].sort((a, b) => (pos.get(a) ?? 999) - (pos.get(b) ?? 999)); }, [brands, counts]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/\s+/g, '');
    const out = items.filter((i) => (!brand || i.brand === brand) && (only === 'note' ? !!i.note : only === 'nocost' ? i.cost == null : true)
      && (!t || `${i.name}${i.size}${i.sku}${i.sku_box}${i.sku_case}${i.note}${i.brand}`.toLowerCase().replace(/\s+/g, '').includes(t)));
    const bp = new Map(brandList.map((b, k) => [b, k]));
    return out.sort((a, b) => (bp.get(a.brand) ?? 0) - (bp.get(b.brand) ?? 0) || a.pos - b.pos);
  }, [items, brand, q, only, brandList]);

  const flash = (t: string) => { setMsg(t); window.setTimeout(() => setMsg(''), 2500); };
  const patch = async (id: string, p: Partial<Item>) => {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
    const { error } = await supabase.from('price_items').update({ ...p, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) { setErr(friendly(error.message)); setTick((t) => t + 1); }
  };

  const runImport = async () => {
    if (!window.confirm('นำข้อมูลจากไฟล์ใบรวมสินค้า MASTER เข้าเว็บ? (ทำครั้งเดียวตอนยังไม่มีข้อมูล)')) return;
    try {
      setImporting('กำลังโหลดไฟล์…');
      const seed = (await import('./seed.json')).default as unknown as { brands: { name: string; pos: number }[]; items: { b: string; s: string; k1: string; k2: string; k3: string; n: string; z: string; c: number | null; r: number | null; ms: number | null; ml: number | null; mt: number | null; note: string }[] };
      const { error: be } = await supabase.from('price_brands').upsert(seed.brands.map((b) => ({ name: b.name, pos: b.pos })), { onConflict: 'name', ignoreDuplicates: true });
      if (be) throw new Error(be.message);
      for (let i = 0; i < seed.items.length; i += 400) {
        const rows = seed.items.slice(i, i + 400).map((x, k) => ({ brand: x.b, section: x.s, pos: i + k, sku: x.k1, sku_box: x.k2, sku_case: x.k3, name: x.n, size: x.z, cost: x.c, retail: x.r, m_shopee: x.ms, m_lazada: x.ml, m_tiktok: x.mt, note: x.note, updated_by: user?.id ?? null }));
        const { error } = await supabase.from('price_items').insert(rows);
        if (error) throw new Error(error.message);
        setImporting(`นำเข้า ${Math.min(i + 400, seed.items.length).toLocaleString()}/${seed.items.length.toLocaleString()} รายการ`);
      }
      setTick((t) => t + 1);
    } catch (e) { setErr(`นำเข้าไม่สำเร็จ: ${friendly(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))}`); setTick((t) => t + 1); }
    finally { setImporting(''); }
  };

  const setBrandMargin = async (name: string, m: Partial<Record<PKey, number>>) => {
    const cols: Partial<Pick<Item, 'm_shopee' | 'm_lazada' | 'm_tiktok'>> = {};
    for (const p of PLAT) if (m[p.k] != null) cols[p.m] = m[p.k] as number;
    if (!Object.keys(cols).length) return;
    const n = items.filter((i) => i.brand === name).length;
    if (!window.confirm(`เปลี่ยนมาร์จิ้นของทุกสินค้าในบริษัท "${name}" (${n} รายการ) ?\nมาร์จิ้นรายตัวที่เคยปรับไว้จะถูกทับ`)) return;
    setItems((xs) => xs.map((x) => (x.brand === name ? { ...x, ...cols } : x)));
    const [a, b] = await Promise.all([
      supabase.from('price_items').update({ ...cols, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }).eq('brand', name),
      supabase.from('price_brands').upsert({ name, pos: brands.find((x) => x.name === name)?.pos ?? 999, ...cols, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'name' }),
    ]);
    const e = a.error ?? b.error;
    if (e) { setErr(friendly(e.message)); setTick((t) => t + 1); } else { flash(`ปรับมาร์จิ้นบริษัท ${name} แล้ว`); setBrands((bs) => (bs.some((x) => x.name === name) ? bs.map((x) => (x.name === name ? { ...x, ...cols } : x)) : [...bs, { name, pos: 999, m_shopee: null, m_lazada: null, m_tiktok: null, ...cols }])); }
  };
  const saveFees = async (f: Record<PKey, number>) => {
    setFees(f);
    const { error } = await supabase.from('price_settings').upsert({ key: 'fees', value: f, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) setErr(friendly(error.message)); else flash('บันทึกค่าแพลตฟอร์มแล้ว');
  };

  return (
    <div className="flex min-h-[calc(100dvh-117px)] flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 focus-within:border-emerald-600 dark:border-slate-600 dark:bg-slate-900">
          <Search size={16} className="text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / SKU / หมายเหตุ" className="min-w-0 flex-1 bg-transparent outline-none" />
          {q && <button aria-label="ล้าง" onClick={() => setQ('')}><X size={15} /></button>}
        </label>
        <select value={only} onChange={(e) => setOnly(e.target.value as typeof only)} className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-600 dark:bg-slate-900" aria-label="กรอง">
          <option value="">ทุกรายการ</option><option value="note">มีหมายเหตุ</option><option value="nocost">ยังไม่มีทุน</option>
        </select>
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="มุมมอง">
          <button onClick={() => setView('rows')} aria-pressed={view === 'rows'} className={`inline-flex h-9 items-center gap-1 rounded-md px-3 text-sm font-bold ${view === 'rows' ? 'bg-white shadow dark:bg-slate-600' : 'text-slate-500'}`}><Rows3 size={15} />แถว</button>
          <button onClick={() => setView('cards')} aria-pressed={view === 'cards'} className={`inline-flex h-9 items-center gap-1 rounded-md px-3 text-sm font-bold ${view === 'cards' ? 'bg-white shadow dark:bg-slate-600' : 'text-slate-500'}`}><LayoutGrid size={15} />ภาพ</button>
        </div>
        <button onClick={() => setEdit('new')} className="inline-flex h-10 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-sm font-bold text-white hover:bg-emerald-800"><Plus size={16} />เพิ่มสินค้า</button>
        <button onClick={() => setShowSet((s) => !s)} className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-bold ring-1 ring-slate-300 hover:bg-slate-50 dark:ring-slate-600"><Settings2 size={15} />ค่าแพลตฟอร์ม / มาร์จิ้น{showSet ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
        {msg && <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700"><Check size={14} />{msg}</span>}
      </div>

      {showSet && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
          <div className="flex flex-wrap items-end gap-3">
            {PLAT.map((p) => <PctField key={p.k} label={`ค่าธรรมเนียม ${p.name} (%)`} value={fees[p.k] * 100} onCommit={(v) => void saveFees({ ...fees, [p.k]: v / 100 })} />)}
            <p className="text-sm text-slate-500">ใช้หักจากราคาขายเพื่อดูกำไรจริง (ราคาขาย = ทุน ÷ (1 − มาร์จิ้น))</p>
          </div>
          {brand ? <BrandMargin key={brand} name={brand} items={items} onApply={(m) => void setBrandMargin(brand, m)} /> : <p className="rounded-lg bg-white px-3 py-2 text-sm text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">อยากปรับมาร์จิ้นทั้งบริษัท เลือกแท็บบริษัทด้านล่างก่อน แล้วกลับมาเปิดตรงนี้</p>}
        </div>
      )}


      {err && <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700"><TriangleAlert size={15} />{err}<button onClick={() => { setErr(''); setTick((t) => t + 1); }} className="ml-auto rounded bg-red-600 px-2 py-0.5 text-white">ลองใหม่</button></p>}
      {!loading && !err && items.length === 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-900">
          <FileUp size={16} />ยังไม่มีข้อมูลใบราคา — นำเข้าจากไฟล์ "ใบรวมเกือบทุกสินค้า MASTER" (ชีต ใบราคาใหม่)
          <button disabled={!!importing} onClick={() => void runImport()} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 font-bold text-white disabled:opacity-70">{importing ? <><Loader2 size={14} className="animate-spin" />{importing}</> : 'นำเข้าจากไฟล์ MASTER'}</button>
        </div>
      )}

      {loading ? <div className="flex items-center justify-center gap-2 py-20 text-slate-500"><Loader2 className="animate-spin" size={18} />กำลังโหลดใบราคา…</div>
        : view === 'rows' ? <RowsView items={shown} fees={fees} imgOf={imgOf} onPatch={patch} onOpen={setEdit} />
        : <CardsView key={`${brand}|${q}|${only}`} items={shown} fees={fees} imgOf={imgOf} onOpen={setEdit} />}
      {!loading && items.length > 0 && <p className="text-sm text-slate-500">{shown.length.toLocaleString()} รายการ{brand ? ` · ${brand}` : ''}</p>}

      <CompanyTabs companies={brandList} counts={counts} total={items.length} value={brand} onPick={setBrand} />

      {edit && <ItemDialog item={edit === 'new' ? null : edit} brands={brandList} defaultBrand={brand} items={items} fees={fees} imgOf={imgOf}
        onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setTick((t) => t + 1); }} userId={user?.id ?? null} onPatch={patch} />}
    </div>
  );
}

const inkOn = (hex: string) => { const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#111827' : '#FFFFFF'; };

/** Excel-style company sheet tabs pinned to the bottom, like the stock page: "ทั้งหมด", then one coloured tab per company. */
function CompanyTabs({ companies, counts, total, value, onPick }: { companies: string[]; counts: Map<string, number>; total: number; value: string; onPick: (c: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const by = (d: number) => box.current?.scrollBy({ left: d, behavior: 'smooth' });
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [value]);
  const arrow = 'grid h-10 w-9 shrink-0 place-items-center bg-white text-slate-500 hover:bg-slate-100 dark:bg-slate-900';
  return (
    <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+76px)] z-30 -mx-1.5 mt-auto border-t-2 md:-mb-8 border-slate-300 bg-white lg:bottom-0 dark:border-slate-600 dark:bg-slate-900">
      <div className="flex items-stretch">
        <SheetListMenu active={value} onPick={onPick} items={[{ key: '', label: 'ทั้งหมด', count: total }, ...companies.map((c) => ({ key: c, label: c, count: counts.get(c) ?? 0, color: brandColor(c) }))]} />
        <button onClick={() => by(-400)} aria-label="เลื่อนซ้าย" className={arrow}><ChevronLeft size={18} /></button>
        <div ref={box} role="tablist" aria-label="เลือกบริษัท" className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[{ name: '', label: 'ทั้งหมด', n: total, color: '#334155' }, ...companies.map((c) => ({ name: c, label: c, n: counts.get(c) ?? 0, color: brandColor(c) }))].map((t) => {
            const on = value === t.name;
            return (
              <button key={t.name || 'all'} role="tab" aria-selected={on} onClick={() => onPick(t.name)}
                className="flex h-10 shrink-0 items-center gap-1.5 border-r border-slate-200 px-3.5 text-sm"
                style={on ? { background: t.color, color: inkOn(t.color), fontWeight: 800 } : { background: `color-mix(in srgb, ${t.color} 16%, white)`, color: '#111827', borderTop: `3px solid ${t.color}`, fontWeight: 600 }}>
                <span className="max-w-[200px] truncate">{t.label}</span><span className="text-[11px] opacity-70">{t.n}</span>
              </button>
            );
          })}
        </div>
        <button onClick={() => by(400)} aria-label="เลื่อนขวา" className={arrow}><ChevronRight size={18} /></button>
        <FullscreenButton className="flex shrink-0 items-center gap-1 border-l border-[var(--line)] px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]" />
      </div>
    </div>
  );
}

function PctField({ label, value, onCommit, placeholder }: { label: string; value: number | null; onCommit: (v: number) => void; placeholder?: string }) {
  const [v, setV] = useState(value == null ? '' : String(Math.round(value * 100) / 100));
  useEffect(() => { setV(value == null ? '' : String(Math.round(value * 100) / 100)); }, [value]);
  return (
    <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">{label}</span>
      <input type="number" inputMode="decimal" step="any" min={0} max={94} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)}
        onBlur={() => { const n = Number(v); if (v !== '' && Number.isFinite(n) && n !== value) onCommit(n); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        className="h-10 w-32 rounded-lg border border-slate-300 bg-white px-2.5 outline-none focus:border-emerald-600 dark:border-slate-600 dark:bg-slate-900" /></label>
  );
}

/** one margin for the whole company: type it once, press apply */
function BrandMargin({ name, items, onApply }: { name: string; items: Item[]; onApply: (m: Partial<Record<PKey, number>>) => void }) {
  const mine = items.filter((i) => i.brand === name);
  const common = (k: 'm_shopee' | 'm_lazada' | 'm_tiktok') => { const c = new Map<number, number>(); for (const i of mine) if (i[k] != null) c.set(i[k] as number, (c.get(i[k] as number) ?? 0) + 1); const top = [...c].sort((a, b) => b[1] - a[1])[0]; return top ? Math.round(top[0] * 1000) / 10 : null; };
  const [v, setV] = useState<Record<PKey, string>>({ shopee: '', lazada: '', tiktok: '' });
  const go = () => { const o: Partial<Record<PKey, number>> = {}; for (const p of PLAT) if (v[p.k] !== '' && Number.isFinite(Number(v[p.k]))) o[p.k] = Number(v[p.k]) / 100; onApply(o); };
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:ring-emerald-900">
      <div className="text-sm"><b className="block">ปรับมาร์จิ้นทั้งบริษัท · {name}</b><span className="text-slate-500">{mine.length} รายการ · เว้นว่างช่องที่ไม่อยากเปลี่ยน</span></div>
      {PLAT.map((p) => (
        <label key={p.k} className="block text-sm"><span className="mb-1 block font-semibold">{p.name} (%){common(p.m) != null && <span className="font-normal text-slate-500"> · ตอนนี้ส่วนใหญ่ {common(p.m)}%</span>}</span>
          <input type="number" inputMode="decimal" step="any" min={0} max={94} value={v[p.k]} onChange={(e) => setV((c) => ({ ...c, [p.k]: e.target.value }))} placeholder="เช่น 28" className="h-10 w-28 rounded-lg border border-slate-300 bg-white px-2.5 outline-none focus:border-emerald-600 dark:border-slate-600 dark:bg-slate-900" /></label>
      ))}
      <button onClick={go} disabled={!PLAT.some((p) => v[p.k] !== '')} className="h-10 rounded-lg bg-emerald-700 px-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">ใช้กับทั้งบริษัท</button>
    </div>
  );
}

function Thumb({ src, name, size = 48 }: { src: string; name: string; size?: number }) {
  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); }, [src]);
  if (src && !bad) return <img src={src} alt={name} loading="lazy" onError={() => setBad(true)} style={{ width: size, height: size }} className="shrink-0 rounded-xl bg-white object-contain ring-1 ring-inset ring-slate-200" />;
  return <span aria-hidden style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-300 dark:bg-slate-800"><ImageIcon size={size * 0.4} /></span>;
}

const Skus = ({ it, compact }: { it: Item; compact?: boolean }) => (
  <span className={`flex flex-col font-mono text-slate-500 ${compact ? 'text-[11px] leading-4' : 'text-xs'}`}>
    {it.sku && <span>เดี่ยว {it.sku}</span>}{it.sku_box && <span>กล่อง {it.sku_box}</span>}{it.sku_case && <span>ลัง {it.sku_case}</span>}
  </span>
);

function PriceCell({ it, p, fees, onPatch }: { it: Item; p: (typeof PLAT)[number]; fees: Record<PKey, number>; onPatch: (id: string, x: Partial<Item>) => void }) {
  const m = it[p.m], r = calc(it.cost, m, fees[p.k]);
  const [ed, setEd] = useState(false);
  return (
    <div className="flex flex-col gap-0.5 leading-tight">
      <b className="text-base tabular-nums" title={r ? `${nf.format(r.price)} บาท` : ''}>{r ? baht(r.price) : '–'}</b>
      {ed ? (
        <input autoFocus type="number" step="any" defaultValue={m != null ? Math.round(m * 1000) / 10 : ''} onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => { setEd(false); const n = Number(e.currentTarget.value); if (e.currentTarget.value !== '' && Number.isFinite(n) && n / 100 !== m) onPatch(it.id, { [p.m]: n / 100 } as Partial<Item>); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEd(false); }} className="h-6 w-16 rounded border border-emerald-600 px-1 text-xs" />
      ) : (
        <button onClick={() => setEd(true)} title="กดเพื่อปรับมาร์จิ้นสินค้านี้" className="w-fit rounded bg-slate-100 px-1.5 text-xs font-bold text-slate-600 hover:bg-emerald-100 hover:text-emerald-800 dark:bg-slate-700 dark:text-slate-200">มาร์จิ้น {m != null ? `${Math.round(m * 1000) / 10}%` : '–'}</button>
      )}
      <span className={`text-xs tabular-nums ${r && r.profit < 0 ? 'text-red-600' : 'text-slate-500'}`}>{r ? `กำไร ${baht(r.profit)}` : ''}</span>
    </div>
  );
}

function NoteCell({ it, onPatch }: { it: Item; onPatch: (id: string, x: Partial<Item>) => void }) {
  const [ed, setEd] = useState(false);
  if (ed) return <input autoFocus defaultValue={it.note} onBlur={(e) => { setEd(false); if (e.currentTarget.value !== it.note) onPatch(it.id, { note: e.currentTarget.value }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEd(false); }} className="h-8 w-full rounded border border-emerald-600 px-1.5 text-sm" />;
  return <button onClick={() => setEd(true)} title="กดเพื่อแก้หมายเหตุ" className={`line-clamp-2 w-full text-left text-sm ${it.note ? 'rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800' : 'text-slate-300 hover:text-slate-500'}`}>{it.note || '+ หมายเหตุ'}</button>;
}

function RowsView({ items, fees, imgOf, onPatch, onOpen }: { items: Item[]; fees: Record<PKey, number>; imgOf: (i: Item) => string; onPatch: (id: string, x: Partial<Item>) => void; onOpen: (i: Item) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [h, setH] = useState(700);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setH(el.clientHeight)); ro.observe(el); setH(el.clientHeight); return () => ro.disconnect(); }, []);
  useEffect(() => { box.current?.scrollTo({ top: 0 }); }, [items.length]);
  const first = Math.max(0, Math.floor(top / ROW_H) - 6), last = Math.min(items.length, Math.ceil((top + h) / ROW_H) + 6);
  const grid = 'grid grid-cols-[56px_minmax(230px,1.6fr)_84px_84px_repeat(3,128px)_minmax(180px,1fr)] items-center gap-x-3 px-3';
  return (
    <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
      <div className="min-w-[1080px]">
        <div className={`${grid} sticky top-0 z-10 h-10 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800`}>
          <span>รูป</span><span>สินค้า / SKU</span><span>ทุน</span><span>แนะนำ</span>{PLAT.map((p) => <span key={p.k} className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}</span>)}<span>หมายเหตุ</span>
        </div>
        <div ref={box} onScroll={(e) => setTop(e.currentTarget.scrollTop)} className="max-h-[calc(100dvh-380px)] md:max-h-[calc(100dvh-268px)] min-h-[320px] overflow-y-auto">
          <div style={{ height: items.length * ROW_H, position: 'relative' }}>
            {items.slice(first, last).map((it, k) => (
              <div key={it.id} style={{ position: 'absolute', top: (first + k) * ROW_H, height: ROW_H, left: 0, right: 0 }} className={`${grid} border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50`}>
                <button onClick={() => onOpen(it)} aria-label="เปิดรายละเอียด"><Thumb src={imgOf(it)} name={it.name} size={48} /></button>
                <button onClick={() => onOpen(it)} className="min-w-0 text-left"><b className="line-clamp-1 text-sm">{it.name || '(ไม่มีชื่อ)'}</b><span className="text-xs text-slate-500">{it.size}{it.section ? ` · ${it.section}` : ''}</span><Skus it={it} compact /></button>
                <span className="text-sm tabular-nums">{it.cost != null ? nf.format(it.cost) : <span className="text-slate-300">–</span>}</span>
                <span className="text-sm tabular-nums text-slate-500">{it.retail != null ? nf.format(Math.round(it.retail)) : ''}</span>
                {PLAT.map((p) => <PriceCell key={p.k} it={it} p={p} fees={fees} onPatch={onPatch} />)}
                <NoteCell it={it} onPatch={onPatch} />
              </div>
            ))}
          </div>
          {items.length === 0 && <p className="py-14 text-center text-slate-500">ไม่พบสินค้า</p>}
        </div>
      </div>
    </div>
  );
}

function CardsView({ items, fees, imgOf, onOpen }: { items: Item[]; fees: Record<PKey, number>; imgOf: (i: Item) => string; onOpen: (i: Item) => void }) {
  const [limit, setLimit] = useState(60);
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {items.slice(0, limit).map((it) => (
          <button key={it.id} onClick={() => onOpen(it)} className="flex flex-col overflow-hidden rounded-2xl bg-white text-left ring-1 ring-slate-200 transition hover:shadow-md dark:bg-slate-900 dark:ring-slate-700">
            <div className="relative aspect-[4/3] bg-white dark:bg-slate-800"><CardImg src={imgOf(it)} name={it.name} /></div>
            <div className="flex flex-1 flex-col gap-1 p-2.5">
              <span className="text-[11px] font-bold text-slate-400">{it.brand}{it.size ? ` · ${it.size}` : ''}</span>
              <b className="line-clamp-2 text-sm leading-snug">{it.name || '(ไม่มีชื่อ)'}</b>
              <Skus it={it} compact />
              <div className="mt-1 space-y-0.5">
                {PLAT.map((p) => { const r = calc(it.cost, it[p.m], fees[p.k]); return <div key={p.k} className="flex items-center justify-between text-xs"><span className="flex items-center gap-1 text-slate-500"><i className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}</span><b className="tabular-nums">{r ? baht(r.price) : '–'}</b></div>; })}
              </div>
              {it.note && <span className="mt-1 w-fit rounded bg-amber-50 px-1.5 text-xs font-semibold text-amber-800">{it.note}</span>}
            </div>
          </button>
        ))}
      </div>
      {limit < items.length && <button onClick={() => setLimit((l) => l + 60)} className="mx-auto mt-3 block rounded-lg px-4 py-2 text-sm font-bold ring-1 ring-slate-300 hover:bg-slate-50">แสดงเพิ่ม ({(items.length - limit).toLocaleString()} รายการ)</button>}
      {items.length === 0 && <p className="py-14 text-center text-slate-500">ไม่พบสินค้า</p>}
    </div>
  );
}
function CardImg({ src, name }: { src: string; name: string }) {
  const [bad, setBad] = useState(false);
  if (src && !bad) return <img src={src} alt={name} loading="lazy" onError={() => setBad(true)} className="absolute inset-0 h-full w-full object-contain p-2" />;
  return <span className="absolute inset-0 grid place-items-center"><ImageIcon size={34} className="text-slate-300" /></span>;
}

/** one product: all fields, margins per platform, and "type a SKU → pull the name / cost / picture" */
function ItemDialog({ item, brands, defaultBrand, items, fees, imgOf, onClose, onSaved, userId, onPatch }: { item: Item | null; brands: string[]; defaultBrand: string; items: Item[]; fees: Record<PKey, number>; imgOf: (i: Item) => string; onClose: () => void; onSaved: () => void; userId: string | null; onPatch: (id: string, x: Partial<Item>) => void }) {
  const [f, setF] = useState(() => item ? { ...item } : { id: '', brand: defaultBrand || brands[0] || '', section: '', pos: 0, sku: '', sku_box: '', sku_case: '', name: '', size: '', cost: null, retail: null, m_shopee: 0.3, m_lazada: 0.28, m_tiktok: 0.28, note: '' } as Item);
  const [found, setFound] = useState('');
  const [pic, setPic] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (p: Partial<Item>) => setF((c) => ({ ...c, ...p }));
  const lookup = async (code: string, field: 'sku' | 'sku_box' | 'sku_case') => {
    const c = code.replace(/\s+/g, '');
    set({ [field]: c } as Partial<Item>);
    if (!c || item) return;
    const dup = items.find((i) => i.sku === c || i.sku_box === c || i.sku_case === c);
    if (dup) { setFound(`มี SKU นี้ในใบราคาแล้ว: ${dup.name} (${dup.brand})`); return; }
    const { data } = await supabase.from('products').select('name, brand, cost_price, image_url').or(`sku.eq.${c},barcode.eq.${c}`).limit(1);
    const p = (data as { name: string; brand: string | null; cost_price: number | null; image_url: string | null }[] | null)?.[0];
    if (p) {
      setFound(`ดึงจากสินค้าในสต๊อก: ${p.name}`); setPic(p.image_url ?? '');
      setF((cur) => ({ ...cur, [field]: c, name: cur.name || p.name, cost: cur.cost ?? (p.cost_price || null), brand: cur.brand || p.brand || '' }));
    } else setFound('ไม่พบ SKU นี้ในสต๊อก — กรอกข้อมูลเอง');
  };
  const save = async () => {
    if (!f.name.trim() || !f.brand.trim()) { setErr('ต้องใส่ชื่อสินค้าและบริษัท'); return; }
    setBusy(true);
    const row = { brand: f.brand.trim(), section: f.section, sku: f.sku, sku_box: f.sku_box, sku_case: f.sku_case, name: f.name.trim(), size: f.size, cost: f.cost, retail: f.retail, m_shopee: f.m_shopee, m_lazada: f.m_lazada, m_tiktok: f.m_tiktok, note: f.note, updated_by: userId, updated_at: new Date().toISOString() };
    if (item) { onPatch(item.id, row as Partial<Item>); setBusy(false); onSaved(); return; }
    const maxPos = Math.max(0, ...items.filter((i) => i.brand === row.brand).map((i) => i.pos)) + 1;
    const { error } = await supabase.from('price_items').insert({ ...row, pos: maxPos });
    if (!error && !brands.includes(row.brand)) await supabase.from('price_brands').upsert({ name: row.brand, pos: 999 }, { onConflict: 'name' });
    setBusy(false);
    if (error) setErr(friendly(error.message)); else onSaved();
  };
  const del = async () => {
    if (!item || !window.confirm(`ลบ "${item.name}" ออกจากใบราคา?`)) return;
    const { error } = await supabase.from('price_items').delete().eq('id', item.id);
    if (error) setErr(friendly(error.message)); else onSaved();
  };
  const inp = 'h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 outline-none focus:border-emerald-600 dark:border-slate-600 dark:bg-slate-800';
  const lab = (t: string) => <span className="mb-1 block text-sm font-semibold text-slate-600 dark:text-slate-300">{t}</span>;
  const num = (v: string) => (v === '' ? null : Number(v));
  const image = pic || imgOf(f);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl dark:bg-slate-900 sm:rounded-2xl" role="dialog" aria-label="สินค้า">
        <div className="mb-3 flex items-start gap-3">
          <Thumb src={image} name={f.name} size={72} />
          <div className="min-w-0 flex-1"><h3 className="text-lg font-black">{item ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า'}</h3><p className="text-sm text-slate-500">พิมพ์ SKU แล้วระบบดึงชื่อ ทุน และรูปจากสต๊อกให้</p></div>
          <button onClick={onClose} aria-label="ปิด" className="rounded-lg p-1.5 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {([['sku', 'SKU เดี่ยว'], ['sku_box', 'SKU กล่อง'], ['sku_case', 'SKU ลัง']] as const).map(([k, t]) => (
            <label key={k} className="block">{lab(t)}<div className="flex gap-1"><input value={f[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<Item>)} onBlur={(e) => void lookup(e.target.value, k)} onKeyDown={(e) => { if (e.key === 'Enter') void lookup((e.target as HTMLInputElement).value, k); }} className={`${inp} font-mono text-sm`} />
              {f[k] && <button type="button" aria-label="คัดลอก" onClick={() => void navigator.clipboard?.writeText(f[k])} className="rounded-lg px-2 ring-1 ring-slate-300 hover:bg-slate-50"><Copy size={14} /></button>}</div></label>
          ))}
        </div>
        {found && <p className="mt-2 rounded-lg bg-sky-50 px-3 py-1.5 text-sm font-semibold text-sky-800">{found}</p>}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block sm:col-span-2">{lab('ชื่อสินค้า')}<input value={f.name} onChange={(e) => set({ name: e.target.value })} className={inp} /></label>
          <label className="block">{lab('ขนาด')}<input value={f.size} onChange={(e) => set({ size: e.target.value })} className={inp} /></label>
          <label className="block sm:col-span-2">{lab('บริษัท')}<input list="pb-list" value={f.brand} onChange={(e) => set({ brand: e.target.value })} className={inp} /><datalist id="pb-list">{brands.map((b) => <option key={b} value={b} />)}</datalist></label>
          <label className="block">{lab('ทุน (บาท)')}<input type="number" step="any" value={f.cost ?? ''} onChange={(e) => set({ cost: num(e.target.value) })} className={inp} /></label>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {PLAT.map((p) => { const r = calc(f.cost, f[p.m], fees[p.k]); return (
            <div key={p.k} className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
              <span className="mb-1 flex items-center gap-1 text-sm font-bold"><i className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}</span>
              <label className="block text-xs text-slate-500">มาร์จิ้น (%)<input type="number" step="any" value={f[p.m] != null ? Math.round((f[p.m] as number) * 1000) / 10 : ''} onChange={(e) => set({ [p.m]: e.target.value === '' ? null : Number(e.target.value) / 100 } as Partial<Item>)} className={`${inp} mt-0.5`} /></label>
              <b className="mt-1.5 block text-xl tabular-nums">{r ? baht(r.price) : '–'}</b>
              <span className="text-xs text-slate-500">{r ? `หักแพลตฟอร์ม ${Math.round(fees[p.k] * 100)}% → ได้ ${baht(r.net)} · กำไร ${baht(r.profit)}` : 'ใส่ทุนและมาร์จิ้น'}</span>
            </div>); })}
        </div>
        <label className="mt-3 block">{lab('หมายเหตุ')}<textarea value={f.note} onChange={(e) => set({ note: e.target.value })} rows={2} placeholder="เช่น ปรับทุน ลดราคาทุน ไม่ลงขาย สินค้าเลิกจัดจำหน่าย" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 outline-none focus:border-emerald-600 dark:border-slate-600 dark:bg-slate-800" /></label>
        {err && <p className="mt-2 rounded-lg bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-700">{err}</p>}
        <div className="mt-4 flex items-center gap-2">
          {item && <button onClick={() => void del()} className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-bold text-red-600 ring-1 ring-red-200 hover:bg-red-50"><Trash2 size={15} />ลบ</button>}
          <button onClick={onClose} className="ml-auto h-10 rounded-lg px-4 text-sm font-bold ring-1 ring-slate-300 hover:bg-slate-50">ยกเลิก</button>
          <button disabled={busy} onClick={() => void save()} className="inline-flex h-10 items-center gap-1 rounded-lg bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60">{busy && <Loader2 size={14} className="animate-spin" />}บันทึก</button>
        </div>
      </div>
    </div>
  );
}
