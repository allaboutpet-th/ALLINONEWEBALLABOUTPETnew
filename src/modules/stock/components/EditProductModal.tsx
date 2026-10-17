import { useState, useEffect, useCallback } from 'react';
import { Modal, Button, Badge, ProgressBar, ImageUpload } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Plus, Trash2, Copy, Calculator, Sparkles, Package } from 'lucide-react';
import type { Product, ProductVariant, Lot, ProductType, ProductStatus, LotType, PlatformSetting } from '@/lib/types';
import { calcAllPlatformPrices, calcMargin, getEffectiveFeePct, PLATFORM_LABELS } from '../lib/pricing';

interface EditProductModalProps {
  product: Product & { variants?: ProductVariant[] };
  editMode?: 'all' | 'price';
  onClose: () => void;
  onSaved: () => void;
}

interface VariantDraft {
  id?: string;
  name: string;
  barcode: string;
  sku: string;
  price: string;
  costPrice: string;
  imageUrl: string;
  unit: string;
  unitMultiplier: string;
  isActive: boolean;
  stockQty: string;
}

interface LotDraft {
  id?: string;
  lotType: LotType;
  lotNumber: string;
  costPrice: string;
  sellPrice: string;
  quantity: string;
  expiryDate: string;
  platformPrices: Record<string, string>;
}

export function EditProductModal({ product, editMode = 'all', onClose, onSaved }: EditProductModalProps) {
  const { activeBranch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(product.name);
  const [brand, setBrand] = useState(product.brand ?? '');
  const [category, setCategory] = useState(product.category ?? '');
  const [sku, setSku] = useState(product.sku ?? '');
  const [barcode, setBarcode] = useState(product.barcode ?? '');
  const [description, setDescription] = useState(product.description ?? '');
  const [imageUrl, setImageUrl] = useState(product.image_url ?? '');
  const [size, setSize] = useState(product.size ?? '');
  const [baseUnit, setBaseUnit] = useState(product.base_unit ?? 'piece');
  const [minStockAlert, setMinStockAlert] = useState(String(product.min_stock_alert ?? 0));
  const [productType, setProductType] = useState<ProductType>(product.product_type);
  const [status, setStatus] = useState<ProductStatus>(product.status);
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [lots, setLots] = useState<LotDraft[]>([]);
  const [activeLotType, setActiveLotType] = useState<LotType>('new');
  const [platformSettings, setPlatformSettings] = useState<PlatformSetting[]>([]);
  const [showBulkPrice, setShowBulkPrice] = useState(false);
  const [bulkPriceMode, setBulkPriceMode] = useState<'margin' | 'fixed'>('margin');
  const [bulkPriceValue, setBulkPriceValue] = useState('');

  const isPriceMode = editMode === 'price';
  const hasVariants = productType === 'parent' || (variants.length > 0);

  useEffect(() => {
    supabase.from('platform_settings').select('*').then(({ data }) => {
      if (data) setPlatformSettings(data as PlatformSetting[]);
    });
    loadVariantsAndLots();
  }, []);

  const loadVariantsAndLots = useCallback(async () => {
    const [varRes, lotRes] = await Promise.all([
      supabase.from('product_variants').select('*').eq('product_id', product.id).order('created_at'),
      supabase.from('lots').select('*').eq('product_id', product.id).order('created_at'),
    ]);
    if (varRes.data) {
      setVariants((varRes.data as ProductVariant[]).map((v) => ({
        id: v.id,
        name: v.name,
        barcode: v.barcode ?? '',
        sku: v.sku ?? '',
        price: String(v.price),
        costPrice: String(v.cost_price),
        imageUrl: v.image_url ?? '',
        unit: v.unit ?? 'piece',
        unitMultiplier: String(v.unit_multiplier ?? 1),
        isActive: v.is_active,
        stockQty: '',
      })));
    }
    if (lotRes.data) {
      const lotDrafts = (lotRes.data as Lot[]).map((l) => ({
        id: l.id,
        lotType: l.lot_type,
        lotNumber: l.lot_number ?? '',
        costPrice: String(l.cost_price),
        sellPrice: String(l.sell_price),
        quantity: String(l.quantity),
        expiryDate: l.expiry_date ?? '',
        platformPrices: {
          storefront: String(l.price_storefront),
          tiktok: String(l.price_tiktok),
          shopee: String(l.price_shopee),
          lazada: String(l.price_lazada),
          line: String(l.price_line),
        },
      }));
      setLots(lotDrafts);
    }
  }, [product.id]);

  const completeness = (() => {
    let score = 0;
    const total = 10;
    if (name) score++;
    if (brand) score++;
    if (category) score++;
    if (imageUrl) score++;
    if (size) score++;
    if (status) score++;
    if (baseUnit) score++;
    if (!hasVariants && sku) score++;
    if (hasVariants && variants.length > 0) score++;
    if (lots.length > 0) score++;
    return { score, total };
  })();

  const addVariant = () => {
    setVariants([...variants, { name: '', barcode: '', sku: '', price: '', costPrice: '', imageUrl: '', unit: 'piece', unitMultiplier: '1', isActive: true, stockQty: '' }]);
  };

  const removeVariant = (idx: number) => {
    setVariants(variants.filter((_, i) => i !== idx));
  };

  const updateVariant = (idx: number, field: keyof VariantDraft, value: string | boolean) => {
    setVariants(variants.map((v, i) => (i === idx ? { ...v, [field]: value } : v)));
  };

  const duplicateVariant = (idx: number) => {
    const v = variants[idx];
    setVariants([...variants, { ...v, name: `${v.name} (copy)`, id: undefined }]);
  };

  const addLot = () => {
    setLots([...lots, {
      lotType: activeLotType,
      lotNumber: '',
      costPrice: '',
      sellPrice: '',
      quantity: '',
      expiryDate: '',
      platformPrices: {},
    }]);
  };

  const updateLot = (idx: number, field: keyof LotDraft, value: string) => {
    setLots(lots.map((l, i) => (i === idx ? { ...l, [field]: value } : l)));
  };

  const updateLotPlatformPrice = (idx: number, platform: string, value: string) => {
    setLots(lots.map((l, i) => (i === idx ? { ...l, platformPrices: { ...l.platformPrices, [platform]: value } } : l)));
  };

  const autoCalcLotPrices = (idx: number) => {
    const cost = parseFloat(lots[idx].costPrice) || 0;
    if (cost <= 0) return;
    const prices = calcAllPlatformPrices(cost, platformSettings);
    const newPrices: Record<string, string> = {};
    for (const [key, val] of Object.entries(prices)) newPrices[key] = val.toFixed(2);
    setLots(lots.map((l, i) => (i === idx ? { ...l, platformPrices: newPrices, sellPrice: newPrices['storefront'] || l.sellPrice } : l)));
  };

  const applyBulkPrice = () => {
    const val = parseFloat(bulkPriceValue) || 0;
    if (bulkPriceMode === 'fixed') {
      setVariants(variants.map((v) => ({ ...v, price: String(val) })));
    } else {
      setVariants(variants.map((v) => {
        const cost = parseFloat(v.costPrice) || 0;
        const newPrice = cost / (1 - val / 100);
        return { ...v, price: newPrice.toFixed(2) };
      }));
    }
    setShowBulkPrice(false);
    setBulkPriceValue('');
  };

  const filteredLots = lots.filter((l) => l.lotType === activeLotType);
  const hasOldLots = lots.some((l) => l.lotType === 'old');
  const hasNewLots = lots.some((l) => l.lotType === 'new');
  const showLotToggle = hasOldLots && hasNewLots;

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const updates: Record<string, unknown> = {};
      if (!isPriceMode) {
        updates.name = name;
        updates.brand = brand || null;
        updates.category = category || null;
        updates.barcode = barcode || null;
        updates.description = description || null;
        updates.image_url = imageUrl || null;
        updates.size = size || null;
        updates.base_unit = baseUnit;
        updates.min_stock_alert = parseInt(minStockAlert) || 0;
        updates.product_type = hasVariants ? 'parent' : 'plain';
        updates.status = status;
        if (!hasVariants) updates.sku = sku || null;
        else updates.sku = null;
      } else {
        updates.image_url = imageUrl || null;
      }

      const { error: prodErr } = await supabase.from('products').update(updates).eq('id', product.id);
      if (prodErr) throw prodErr;

      if (!isPriceMode) {
        for (const v of variants) {
          const vData = {
            product_id: product.id,
            name: v.name,
            sku: v.sku || null,
            barcode: v.barcode || null,
            price: parseFloat(v.price) || 0,
            cost_price: parseFloat(v.costPrice) || 0,
            image_url: v.imageUrl || null,
            unit: v.unit || 'piece',
            unit_multiplier: parseInt(v.unitMultiplier) || 1,
            is_active: v.isActive,
          };
          if (v.id) {
            await supabase.from('product_variants').update(vData).eq('id', v.id);
          } else {
            await supabase.from('product_variants').insert(vData);
          }
        }

        for (const lot of lots) {
          if (!lot.quantity || parseFloat(lot.quantity) <= 0) continue;
          const lotData = {
            product_id: product.id,
            branch_id: activeBranch?.id ?? null,
            lot_number: lot.lotNumber || null,
            lot_type: lot.lotType,
            cost_price: parseFloat(lot.costPrice) || 0,
            sell_price: parseFloat(lot.sellPrice) || 0,
            quantity: parseInt(lot.quantity) || 0,
            expiry_date: lot.expiryDate || null,
            price_storefront: parseFloat(lot.platformPrices.storefront || lot.sellPrice) || 0,
            price_tiktok: parseFloat(lot.platformPrices.tiktok || '0') || 0,
            price_shopee: parseFloat(lot.platformPrices.shopee || '0') || 0,
            price_lazada: parseFloat(lot.platformPrices.lazada || '0') || 0,
            price_line: parseFloat(lot.platformPrices.line || '0') || 0,
          };
          if (lot.id) {
            await supabase.from('lots').update(lotData).eq('id', lot.id);
          } else {
            await supabase.from('lots').insert(lotData);
          }
        }
      }

      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    }
    setSaving(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isPriceMode ? 'แก้ไขราคา' : 'แก้ไขสินค้า'}
      size="xl"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={submit} loading={saving}>บันทึก</Button>
        </>
      }
    >
      <div className="space-y-5">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}

        {!isPriceMode && (
          <div className="flex items-center gap-3 rounded-card bg-surface-soft p-3">
            <span className="text-xs text-surface-500">ความสมบูรณ์ของข้อมูล</span>
            <ProgressBar value={completeness.score} max={completeness.total} className="flex-1" />
            <span className="font-mono text-xs text-surface-600">{completeness.score}/{completeness.total}</span>
          </div>
        )}

        {!isPriceMode && (
          <div className="space-y-3">
            <p className="label-mono">ข้อมูลพื้นฐาน</p>
            <div>
              <label className="label-mono">ชื่อ *</label>
              <div className="mt-1 flex gap-2">
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field flex-1" />
                <Button size="sm" variant="tertiary" leftIcon={<Sparkles className="h-3.5 w-3.5" />} onClick={() => setName((n) => n + ' (Auto EN)')}>
                  EN อัตโนมัติ
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label-mono">แบรนด์</label><input type="text" value={brand} onChange={(e) => setBrand(e.target.value)} className="input-field mt-1" /></div>
              <div><label className="label-mono">หมวดหมู่</label><input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className="input-field mt-1" /></div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div><label className="label-mono">ขนาด</label><input type="text" value={size} onChange={(e) => setSize(e.target.value)} className="input-field mt-1" placeholder="เช่น 500g" /></div>
              <div><label className="label-mono">หน่วยพื้นฐาน</label>
                <select value={baseUnit} onChange={(e) => setBaseUnit(e.target.value)} className="input-field mt-1">
                  <option value="piece">ชิ้น</option><option value="box">กล่อง</option><option value="crate">ลัง</option><option value="lot">ล็อต</option><option value="kg">กิโลกรัม</option>
                </select>
              </div>
              <div><label className="label-mono">แจ้งเตือนขั้นต่ำ</label><input type="number" value={minStockAlert} onChange={(e) => setMinStockAlert(e.target.value)} className="input-field mt-1" min="0" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {!hasVariants && (
                <div><label className="label-mono">SKU</label><input type="text" value={sku} onChange={(e) => setSku(e.target.value)} className="input-field mt-1" /></div>
              )}
              <div><label className="label-mono">บาร์โค้ด</label><input type="text" value={barcode} onChange={(e) => setBarcode(e.target.value)} className="input-field mt-1" /></div>
            </div>
            {hasVariants && !sku && (
              <p className="rounded-card bg-accent-50 p-2 text-xs text-accent-700">SKU กำหนดที่ระดับตัวเลือกเมื่อสินค้ามีหลายตัวเลือก</p>
            )}
            <div><ImageUpload value={imageUrl} onChange={setImageUrl} label="URL รูปภาพ" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label-mono">ประเภท</label>
                <select value={productType} onChange={(e) => setProductType(e.target.value as ProductType)} className="input-field mt-1">
                  <option value="plain">สินค้าเดี่ยว (ไม่มีตัวเลือก)</option><option value="parent">สินค้าหลัก (มีตัวเลือก)</option>
                </select>
              </div>
              <div><label className="label-mono">สถานะ</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as ProductStatus)} className="input-field mt-1">
                  <option value="active">ใช้งาน</option><option value="inactive">ไม่ใช้งาน</option><option value="discontinued">เลิกขาย</option>
                </select>
              </div>
            </div>
            <div><label className="label-mono">รายละเอียด</label><textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className="input-field mt-1 resize-none" /></div>
          </div>
        )}

        {!isPriceMode && hasVariants && (
          <div className="space-y-3 border-t border-surface-100 pt-4">
            <div className="flex items-center justify-between">
              <p className="label-mono">ตัวเลือก ({variants.length})</p>
              <div className="flex gap-2">
                <Button size="sm" variant="tertiary" onClick={() => setShowBulkPrice(!showBulkPrice)} leftIcon={<Calculator className="h-3.5 w-3.5" />}>แก้ราคาทั้งหมด</Button>
                <Button size="sm" variant="secondary" onClick={addVariant} leftIcon={<Plus className="h-3.5 w-3.5" />}>เพิ่มตัวเลือก</Button>
              </div>
            </div>
            {showBulkPrice && (
              <div className="flex items-center gap-2 rounded-card bg-surface-soft p-3">
                <select value={bulkPriceMode} onChange={(e) => setBulkPriceMode(e.target.value as 'margin' | 'fixed')} className="input-field w-32 text-xs">
                  <option value="margin">กำไร %</option><option value="fixed">ราคาคงที่</option>
                </select>
                <input type="number" value={bulkPriceValue} onChange={(e) => setBulkPriceValue(e.target.value)} className="input-field w-24 text-xs" placeholder="0" />
                <Button size="sm" onClick={applyBulkPrice}>ใช้กับทั้งหมด</Button>
              </div>
            )}
            {variants.length === 0 ? (
              <p className="text-sm text-surface-400">ยังไม่มีตัวเลือก คลิก "เพิ่มตัวเลือก" เพื่อสร้าง</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-surface-100 text-left text-surface-400">
                      <th className="pb-1 pr-2">ชื่อ</th>
                      <th className="pb-1 pr-2">บาร์โค้ด/SKU</th>
                      <th className="pb-1 pr-2">ต้นทุน</th>
                      <th className="pb-1 pr-2">ราคา</th>
                      <th className="pb-1 pr-2">หน่วย</th>
                      <th className="pb-1 pr-2">สัดส่วน</th>
                      <th className="pb-1 pr-2">เปิด</th>
                      <th className="pb-1"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {variants.map((v, idx) => (
                      <tr key={idx} className="border-b border-surface-50">
                        <td className="py-1.5 pr-2"><input type="text" value={v.name} onChange={(e) => updateVariant(idx, 'name', e.target.value)} className="input-field text-xs w-28" /></td>
                        <td className="py-1.5 pr-2"><input type="text" value={v.barcode} onChange={(e) => updateVariant(idx, 'barcode', e.target.value)} className="input-field text-xs w-24" placeholder="บาร์โค้ด" /></td>
                        <td className="py-1.5 pr-2"><input type="number" value={v.costPrice} onChange={(e) => updateVariant(idx, 'costPrice', e.target.value)} className="input-field text-xs w-16" /></td>
                        <td className="py-1.5 pr-2"><input type="number" value={v.price} onChange={(e) => updateVariant(idx, 'price', e.target.value)} className="input-field text-xs w-16" /></td>
                        <td className="py-1.5 pr-2"><input type="text" value={v.unit} onChange={(e) => updateVariant(idx, 'unit', e.target.value)} className="input-field text-xs w-16" /></td>
                        <td className="py-1.5 pr-2"><input type="number" value={v.unitMultiplier} onChange={(e) => updateVariant(idx, 'unitMultiplier', e.target.value)} className="input-field text-xs w-12" /></td>
                        <td className="py-1.5 pr-2">
                          <button onClick={() => updateVariant(idx, 'isActive', !v.isActive)} className={`rounded-pill px-2 py-0.5 text-xs ${v.isActive ? 'bg-success-100 text-success-700' : 'bg-surface-100 text-surface-500'}`}>
                            {v.isActive ? 'เปิด' : 'ปิด'}
                          </button>
                        </td>
                        <td className="py-1.5">
                          <div className="flex gap-1">
                            <button onClick={() => duplicateVariant(idx)} className="text-surface-400 hover:text-primary-700"><Copy className="h-3 w-3" /></button>
                            <button onClick={() => removeVariant(idx)} className="text-surface-400 hover:text-error-500"><Trash2 className="h-3 w-3" /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {!isPriceMode && (
          <div className="space-y-3 border-t border-surface-100 pt-4">
            <div className="flex items-center justify-between">
              <p className="label-mono">ล็อต</p>
              {showLotToggle && (
                <div className="flex rounded-pill bg-surface-soft p-1">
                  {(['new', 'old'] as const).map((t) => (
                    <button key={t} onClick={() => setActiveLotType(t)} className={`rounded-pill px-3 py-1 text-xs font-medium transition ${activeLotType === t ? (t === 'new' ? 'bg-success-500 text-white' : 'bg-accent-500 text-white') : 'text-surface-600'}`}>
                      {t === 'new' ? 'ใหม่' : 'เก่า'}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Button size="sm" variant="secondary" onClick={addLot} leftIcon={<Plus className="h-3.5 w-3.5" />}>เพิ่มล็อต{activeLotType === 'new' ? 'ใหม่' : 'เก่า'}</Button>
            {filteredLots.length === 0 ? (
              <p className="text-sm text-surface-400">ไม่มีล็อต{activeLotType === 'new' ? 'ใหม่' : 'เก่า'} คลิก "เพิ่ม" เพื่อสร้าง</p>
            ) : (
              <div className="space-y-2 max-h-[300px] overflow-y-auto">
                {filteredLots.map((lot, idx) => {
                  const realIdx = lots.indexOf(lot);
                  return (
                    <div key={idx} className="rounded-card border border-surface-100 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <Badge tone={lot.lotType === 'old' ? 'warning' : 'success'} dot>{lot.lotType === 'old' ? 'เก่า' : 'ใหม่'}</Badge>
                        <Button size="sm" variant="tertiary" onClick={() => autoCalcLotPrices(realIdx)} leftIcon={<Calculator className="h-3 w-3" />}>คำนวณอัตโนมัติ</Button>
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        <input type="text" placeholder="เลขล็อต" value={lot.lotNumber} onChange={(e) => updateLot(realIdx, 'lotNumber', e.target.value)} className="input-field text-xs" />
                        <input type="number" placeholder="ต้นทุน" value={lot.costPrice} onChange={(e) => updateLot(realIdx, 'costPrice', e.target.value)} className="input-field text-xs" />
                        <input type="number" placeholder="ขาย" value={lot.sellPrice} onChange={(e) => updateLot(realIdx, 'sellPrice', e.target.value)} className="input-field text-xs" />
                        <input type="number" placeholder="จำนวน" value={lot.quantity} onChange={(e) => updateLot(realIdx, 'quantity', e.target.value)} className="input-field text-xs" />
                      </div>
                      <input type="date" value={lot.expiryDate} onChange={(e) => updateLot(realIdx, 'expiryDate', e.target.value)} className="input-field text-xs w-48" />
                      {Object.keys(lot.platformPrices).length > 0 && (
                        <div className="grid grid-cols-5 gap-2">
                          {Object.entries(lot.platformPrices).map(([pkey, pval]) => (
                            <div key={pkey}>
                              <label className="text-[10px] text-surface-400">{PLATFORM_LABELS[pkey]}</label>
                              <input type="number" value={pval} onChange={(e) => updateLotPlatformPrice(realIdx, pkey, e.target.value)} className="input-field text-xs" />
                              <span className="text-[10px] text-surface-400">กำไร: {calcMargin(parseFloat(pval) || 0, parseFloat(lot.costPrice) || 0, getEffectiveFeePct(parseFloat(lot.costPrice) || 0, pkey, platformSettings)).toFixed(1)}%</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {isPriceMode && (
          <div className="space-y-4">
            <div><ImageUpload value={imageUrl} onChange={setImageUrl} label="URL รูปภาพ" /></div>
            <p className="text-sm text-surface-500">ราคาแพลตฟอร์มแก้ไขที่ระดับล็อต ใช้ส่วนล็อตด้านล่างหรือแท็บล็อตเพื่ออัปเดตราคาของแต่ละช่องทาง</p>
            {filteredLots.length > 0 && (
              <div className="space-y-2">
                {filteredLots.map((lot, idx) => {
                  const realIdx = lots.indexOf(lot);
                  return (
                    <div key={idx} className="rounded-card border border-surface-100 p-3 space-y-2">
                      <Badge tone={lot.lotType === 'old' ? 'warning' : 'success'} dot>{lot.lotType === 'old' ? 'เก่า' : 'ใหม่'} · {lot.lotNumber || 'ไม่มีเลข'}</Badge>
                      <div className="grid grid-cols-5 gap-2">
                        {Object.entries(lot.platformPrices).map(([pkey, pval]) => (
                          <div key={pkey}>
                            <label className="text-[10px] text-surface-400">{PLATFORM_LABELS[pkey]}</label>
                            <input type="number" value={pval} onChange={(e) => updateLotPlatformPrice(realIdx, pkey, e.target.value)} className="input-field text-xs" />
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
