import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ImageIcon, PackagePlus, Pencil } from 'lucide-react';
import { Button, ImageUpload, Modal } from '@/components/ui';
import { UNIT_TH, ZERO_ONLINE, imageSearchUrl, priceOf, type ProductInput, type SItem } from './data';
import { PriceInputs, Prices, Thumb, toNum, toStr, useStock } from './parts';

/** Create or edit a product, with a live preview card of how it will look in the list. */
export function ProductForm({ item, onClose, preset }: { item: SItem | null; onClose: () => void; /** prefill for a new product, e.g. the company it was added in */ preset?: { brand?: string } }) {
  const { items, saveProduct } = useStock();
  const p = item ? priceOf(item) : { cost: 0, store: 0, online: ZERO_ONLINE };
  const [f, setF] = useState<ProductInput>({
    name: item?.name ?? '', brand: item?.brand ?? preset?.brand ?? '', category: item?.category ?? '', sku: item?.sku ?? '', barcode: item?.barcode ?? '',
    image: item?.image ?? '', unit: item?.unit ?? 'piece', min: item?.min ?? 0, cost: p.cost, store: p.store, online: p.online,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const brands = useMemo(() => [...new Set(items.map((i) => i.brand).filter(Boolean))].sort(), [items]);
  const cats = useMemo(() => [...new Set(items.map((i) => i.category).filter(Boolean))].sort(), [items]);
  const dupe = f.sku.trim() && items.find((i) => i.id !== item?.id && (i.sku === f.sku.trim() || (f.barcode.trim() && i.barcode === f.barcode.trim())));
  const margin = f.cost > 0 && f.store > 0 ? Math.round(((f.store - f.cost) / f.store) * 100) : null;
  const set = <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    if (!f.name.trim()) return setErr('ใส่ชื่อสินค้า');
    if (dupe) return setErr(`SKU/บาร์โค้ดซ้ำกับ "${dupe.name}"`);
    setBusy(true); setErr('');
    try { await saveProduct(item?.id ?? null, f); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(false); }
  };

  const preview: SItem = { id: 'preview', name: f.name || 'ชื่อสินค้า', brand: f.brand, category: f.category, sku: f.sku, barcode: f.barcode, image: f.image || null, unit: f.unit, min: f.min,
    lots: [{ id: 'p', branch_id: null, name: '', qty: 0, cost: f.cost, store: f.store, online: f.online, expiry: null, created_at: '' }] };

  const text = (k: 'name' | 'brand' | 'category' | 'sku' | 'barcode', label: string, opts?: { list?: string; ph?: string; mode?: 'numeric' }) => (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-[var(--ink-2)]">{label}</span>
      <input value={f[k]} onChange={(e) => set(k, e.target.value)} list={opts?.list} placeholder={opts?.ph} inputMode={opts?.mode} className="input-field" />
    </label>
  );
  const money = (k: 'cost', label: string, tint: string) => (
    <label className="block rounded-2xl p-3" style={{ background: tint }}>
      <span className="block text-xs font-bold text-[var(--ink-2)]">{label}</span>
      <span className="flex items-baseline gap-1"><span className="text-lg font-bold text-[var(--ink-3)]">฿</span>
        <input type="number" inputMode="decimal" min={0} value={f[k] || ''} onChange={(e) => set(k, Number(e.target.value) || 0)} placeholder="0"
          className="num w-full border-0 bg-transparent p-0 text-2xl font-black text-[var(--ink)] focus:ring-0" /></span>
    </label>
  );

  return (
    <Modal open onClose={onClose} title={item ? 'แก้ไขสินค้า' : 'สร้างสินค้าใหม่'} icon={item ? <Pencil size={20} /> : <PackagePlus size={20} />} size="xl"
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={save} loading={busy}>{item ? 'บันทึก' : 'สร้างสินค้า'}</Button></>}>
      <div className="grid gap-5 lg:grid-cols-[1fr_17rem]">
        <div className="space-y-4">
          <section className="space-y-3">
            {text('name', 'ชื่อสินค้า *', { ph: 'เช่น Royal Canin Kitten 2 kg' })}
            <div className="grid gap-3 sm:grid-cols-2">
              {text('brand', 'บริษัท / แบรนด์', { list: 'stk-brands' })}
              {text('category', 'หมวดหมู่', { list: 'stk-cats' })}
              {text('sku', 'SKU', { mode: 'numeric' })}
              {text('barcode', 'บาร์โค้ด', { mode: 'numeric' })}
            </div>
            <datalist id="stk-brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
            <datalist id="stk-cats">{cats.map((b) => <option key={b} value={b} />)}</datalist>
          </section>

          <section>
            <p className="mb-2 text-sm font-semibold text-[var(--ink-2)]">ราคา {item ? '(เปลี่ยนแล้วใช้กับทุกล็อต)' : '(เป็นราคาตั้งต้นของล็อตแรก)'}</p>
            <div className="space-y-2">
              {money('cost', 'ทุน', 'var(--bg)')}
              <PriceInputs store={f.store ? String(f.store) : ''} online={toStr(f.online)} onStore={(v) => set('store', Number(v) || 0)} onOnline={(v) => set('online', toNum(v))} />
            </div>
            {margin != null && <p className={`num mt-1.5 text-sm font-semibold ${margin < 0 ? 'text-[var(--danger)]' : 'text-[var(--success)]'}`}>กำไรหน้าร้าน {margin}% ต่อชิ้น</p>}
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-[var(--ink-2)]">หน่วย</span>
              <select value={f.unit} onChange={(e) => set('unit', e.target.value)} className="input-field">
                {Object.entries(UNIT_TH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                {!UNIT_TH[f.unit] && <option value={f.unit}>{f.unit}</option>}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-[var(--ink-2)]">แจ้งเตือนเมื่อเหลือไม่เกิน</span>
              <input type="number" inputMode="numeric" min={0} value={f.min || ''} placeholder="0 = ไม่แจ้ง" onChange={(e) => set('min', Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="input-field" />
            </label>
          </section>

          <section>
            <ImageUpload value={f.image} onChange={(v) => set('image', v)} label="รูปสินค้า" />
            {f.name.trim() && (
              <div className="mt-2 flex flex-wrap gap-2 text-sm">
                <a href={imageSearchUrl(f)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--bg)] px-3 font-semibold text-[var(--ink-2)] hover:text-[var(--brand)]"><ImageIcon size={15} />หารูปจากเว็บไทย</a>
                <a href={imageSearchUrl(f, true)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--bg)] px-3 font-semibold text-[var(--ink-2)] hover:text-[var(--brand)]"><ImageIcon size={15} />ต่างประเทศ</a>
                <span className="self-center text-xs text-[var(--ink-3)]">เจอรูปแล้ว คัดลอกลิงก์รูปมาวางด้านบน</span>
              </div>
            )}
          </section>
          {err && <p className="rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}
        </div>

        {/* Live preview */}
        <div className="hidden lg:block">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[.08em] text-[var(--ink-3)]">ตัวอย่างการ์ด</p>
          <motion.div layout className="m-card sticky top-0 p-3">
            <div className="grid aspect-square place-items-center overflow-hidden rounded-2xl bg-[var(--bg)]"><Thumb item={preview} size={200} className="!h-full !w-full !rounded-none !ring-0" /></div>
            <p className="mt-2.5 text-xs font-semibold text-[var(--ink-3)]">{f.brand || '—'}</p>
            <p className="line-clamp-2 text-[15px] font-bold leading-snug text-[var(--ink)]">{preview.name}</p>
            <p className="num text-[11px] text-[var(--ink-3)]">SKU {f.sku || '—'}</p>
            <div className="mt-2"><Prices item={preview} /></div>
          </motion.div>
        </div>
      </div>
    </Modal>
  );
}
