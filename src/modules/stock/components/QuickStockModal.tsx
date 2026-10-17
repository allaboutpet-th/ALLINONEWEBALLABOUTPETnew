import { useEffect, useState } from 'react';
import { Modal, Button } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { Lot, Product } from '@/lib/types';
import { Search, Save, ChevronLeft, ChevronRight } from 'lucide-react';
import { ProductImage } from './ProductImage';

interface QuickStockModalProps {
  onClose: () => void;
  onSaved: () => void;
}

type ProductWithLots = Product & { lots: Lot[] };

export function QuickStockModal({ onClose, onSaved }: QuickStockModalProps) {
  const { activeBranch } = useAuth();
  const [products, setProducts] = useState<ProductWithLots[]>([]);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [selectedLotIds, setSelectedLotIds] = useState<Record<string, string>>({});
  const [lotNames, setLotNames] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cleaningDefaults, setCleaningDefaults] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      if (!activeBranch) return;
      const rows: ProductWithLots[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error: loadError } = await supabase
          .from('products')
          .select('*, lots(*)')
          .order('name')
          .range(offset, offset + 999);
        if (loadError) {
          setError(loadError.message);
          break;
        }
        rows.push(...((data ?? []) as ProductWithLots[]).map((product) => ({
          ...product,
          lots: (product.lots ?? []).filter((lot) => lot.branch_id === activeBranch.id),
        })));
        if (!data || data.length < 1000) break;
      }
      if (rows.length > 0) {
        setProducts(rows);
        setQuantities(Object.fromEntries(rows.flatMap((product) => product.lots.length > 0
          ? product.lots.map((lot) => [lot.id, String(Number(lot.quantity || 0))])
          : [[product.id, '0']])));
        setSelectedLotIds(Object.fromEntries(rows.flatMap((product) => product.lots.length > 0
          ? [[product.id, product.lots[0].id]]
          : [])));
      }
      setLoading(false);
    };
    load();
  }, [activeBranch]);

  const brandOptions = [...new Set(products.map((product) => product.brand).filter(Boolean))].sort();
  const categoryOptions = [...new Set(
    products
      .filter((product) => !brand || product.brand === brand)
      .map((product) => product.category)
      .filter(Boolean)
  )].sort();

  const visibleProducts = products.filter((product) => {
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || `${product.name} ${product.sku ?? ''} ${product.barcode ?? ''}`.toLowerCase().includes(term);
    return matchesSearch && (!brand || product.brand === brand) && (!category || product.category === category);
  });
  const pageCount = Math.max(1, Math.ceil(visibleProducts.length / 50));
  const pagedProducts = visibleProducts.slice((page - 1) * 50, page * 50);

  const selectFilter = (nextBrand: string) => {
    setBrand(nextBrand);
    setCategory('');
    setPage(1);
  };

  const getSelectedLot = (product: ProductWithLots) => product.lots.find((lot) => lot.id === selectedLotIds[product.id]);
  const isCreatingLot = (product: ProductWithLots) => selectedLotIds[product.id] === '__new__';

  const removeDefaultLots = async () => {
    if (!activeBranch || !confirm('ลบล็อตชื่อ Default ของสินค้าทั้งหมดในสาขานี้หรือไม่? ยอดในล็อตนี้จะถูกลบ แต่ประวัติการเคลื่อนไหวยังคงอยู่')) return;
    setCleaningDefaults(true);
    setError('');
    const { data, error: findError } = await supabase.from('lots').select('id').eq('branch_id', activeBranch.id).ilike('lot_number', 'default');
    if (findError) {
      setError(findError.message);
    } else if (data && data.length > 0) {
      for (let offset = 0; offset < data.length; offset += 100) {
        const batch = data.slice(offset, offset + 100).map((lot) => lot.id);
        const { error: deleteError } = await supabase.from('lots').delete().in('id', batch);
        if (deleteError) {
          setError(deleteError.message);
          setCleaningDefaults(false);
          return;
        }
      }
      onSaved();
    }
    setCleaningDefaults(false);
  };

  const save = async () => {
    if (!activeBranch) return;
    setSaving(true);
    setError('');
    try {
      for (const product of products) {
        const selectedLot = getSelectedLot(product);
        const creatingLot = isCreatingLot(product) || (!selectedLot && product.lots.length === 0);
        const quantityKey = selectedLot?.id ?? product.id;
        const target = Number(quantities[quantityKey]);
        if (!Number.isFinite(target) || target < 0) throw new Error(`ยอดคงเหลือไม่ถูกต้อง: ${product.name}`);
        if (creatingLot && target > 0 && !lotNames[product.id]?.trim()) throw new Error(`กรุณาตั้งชื่อล็อตใหม่: ${product.name}`);
        const current = selectedLot ? Number(selectedLot.quantity || 0) : 0;
        if (selectedLot && target === current) continue;

        if (selectedLot) {
          const { error: updateError } = await supabase.from('lots')
            .update({ quantity: target })
            .eq('id', selectedLot.id);
          if (updateError) throw updateError;
        } else if (creatingLot && target > 0) {
          const { error: insertError } = await supabase.from('lots').insert({
            product_id: product.id,
            branch_id: activeBranch.id,
            lot_type: 'new',
            lot_number: lotNames[product.id].trim(),
            quantity: target,
            cost_price: 0,
            sell_price: 0,
          });
          if (insertError) throw insertError;
        }
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title="จัดการคงเหลือด่วน" size="xl" footer={(
      <>
        <span className="mr-auto text-xs text-surface-500">สาขา: {activeBranch?.name ?? '—'} · {products.length} สินค้า</span>
        <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
        <Button onClick={save} disabled={saving || loading} leftIcon={<Save className="h-4 w-4" />}>{saving ? 'กำลังบันทึก...' : 'บันทึกยอดทั้งหมด'}</Button>
      </>
    )}>
      <div className="space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="input-field pl-9" placeholder="ค้นหาสินค้า, SKU, บาร์โค้ด..." autoFocus />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select value={brand} onChange={(e) => selectFilter(e.target.value)} className="input-field text-xs">
            <option value="">แบรนด์ทั้งหมด</option>
            {brandOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="input-field text-xs" disabled={!brand && categoryOptions.length === 0}>
            <option value="">หมวดหมู่ทั้งหมด</option>
            {categoryOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        {loading ? (
          <div className="py-12 text-center text-sm text-surface-400">กำลังโหลดสินค้าทั้งหมด...</div>
        ) : (
          <div className="rounded-card border border-surface-100">
            <div className="grid grid-cols-[minmax(0,1fr)_100px_120px] gap-3 border-b border-surface-100 bg-surface-soft px-3 py-2 text-[10px] font-medium text-surface-500">
              <span>สินค้า / ล็อต</span><span>คงเหลือเดิม</span><span>ยอดใหม่</span>
            </div>
            <div className="max-h-[52vh] overflow-y-auto">
            {pagedProducts.map((product) => {
              const selectedLot = getSelectedLot(product);
              const creatingLot = isCreatingLot(product);
              const current = selectedLot ? Number(selectedLot.quantity || 0) : 0;
              const quantityKey = selectedLot?.id ?? product.id;
              return (
                <div key={product.id} className="grid grid-cols-[minmax(0,1fr)_100px_120px] items-center gap-3 border-b border-surface-50 px-3 py-2 last:border-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-card bg-surface-soft"><ProductImage src={product.image_url} alt={product.name} className="h-full w-full object-contain" iconClassName="h-4 w-4 text-surface-300" /></div>
                    <div className="min-w-0 space-y-1"><p className="truncate text-xs font-medium text-primary-900">{product.name}</p><p className="truncate text-[10px] text-surface-400">{product.sku || product.barcode || 'ไม่มี SKU'}</p>
                      {product.lots.length > 0 && <select value={selectedLotIds[product.id] ?? ''} onChange={(e) => setSelectedLotIds((previous) => ({ ...previous, [product.id]: e.target.value }))} className="input-field h-7 max-w-full py-0 text-[10px]"><option value="">เลือกล็อต...</option>{product.lots.map((lot) => <option key={lot.id} value={lot.id}>{lot.lot_number || 'ไม่มีชื่อล็อต'} · เหลือ {lot.quantity}</option>)}<option value="__new__">+ สร้างล็อตใหม่</option></select>}
                      {(creatingLot || product.lots.length === 0) && <input value={lotNames[product.id] ?? ''} onChange={(e) => setLotNames((previous) => ({ ...previous, [product.id]: e.target.value }))} className="input-field h-7 text-[10px]" placeholder="ชื่อล็อตใหม่ (จำเป็นเมื่อเพิ่มยอด)" />}
                    </div>
                  </div>
                  <span className="text-sm tabular-nums text-surface-500">{current.toLocaleString('th-TH')}</span>
                  <input type="number" min="0" value={quantities[quantityKey] ?? '0'} onChange={(e) => setQuantities((previous) => ({ ...previous, [quantityKey]: e.target.value }))} className="input-field text-right text-sm" />
                </div>
              );
            })}
            {visibleProducts.length === 0 && <div className="py-10 text-center text-sm text-surface-400">ไม่พบสินค้า</div>}
            </div>
            {visibleProducts.length > 0 && <div className="flex items-center justify-between border-t border-surface-100 px-3 py-2 text-xs text-surface-500"><span>หน้า {page} / {pageCount} · แสดง 50 รายการต่อหน้า</span><div className="flex items-center gap-1"><button type="button" disabled={page === 1} onClick={() => setPage((currentPage) => currentPage - 1)} className="rounded p-1.5 hover:bg-surface-100 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button><button type="button" disabled={page === pageCount} onClick={() => setPage((currentPage) => currentPage + 1)} className="rounded p-1.5 hover:bg-surface-100 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button></div></div>}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-100 pt-3">
          <p className="text-xs text-surface-400">เลือกล็อตเพื่อแก้ยอดเฉพาะล็อตนั้น หรือเลือก “สร้างล็อตใหม่” แล้วตั้งชื่อพร้อมใส่ยอด</p>
          <Button size="sm" variant="tertiary" onClick={removeDefaultLots} disabled={cleaningDefaults}>{cleaningDefaults ? 'กำลังลบล็อต Default...' : 'ลบล็อต Default ทั้งหมด'}</Button>
        </div>
      </div>
    </Modal>
  );
}
