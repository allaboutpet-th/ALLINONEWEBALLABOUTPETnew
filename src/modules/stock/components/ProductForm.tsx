import { useState, useEffect, useCallback } from 'react';
import { Modal, Button, Badge, ImageUpload } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Plus, Trash2, Calculator } from 'lucide-react';
import type { ProductType, ProductStatus, LotType, PlatformSetting } from '@/lib/types';
import { calcPlatformPrice, calcAllPlatformPrices, calcMargin, getEffectiveFeePct, PLATFORM_LABELS } from '../lib/pricing';

interface VariantDraft {
  name: string;
  barcode: string;
  sku: string;
  price: string;
  costPrice: string;
  unit: string;
  unitMultiplier: string;
  imageUrl: string;
}

interface LotDraft {
  lotType: LotType;
  lotNumber: string;
  costPrice: string;
  sellPrice: string;
  quantity: string;
  expiryDate: string;
  platformPrices: Record<string, string>;
}

interface ProductFormProps {
  onClose: () => void;
  onSaved: () => void;
}

export function ProductForm({ onClose, onSaved }: ProductFormProps) {
  const { activeBranch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [size, setSize] = useState('');
  const [baseUnit, setBaseUnit] = useState('piece');
  const [minStockAlert, setMinStockAlert] = useState('0');
  const [productType, setProductType] = useState<ProductType>('plain');
  const [status, setStatus] = useState<ProductStatus>('active');
  const [hasVariants, setHasVariants] = useState(false);
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [lots, setLots] = useState<LotDraft[]>([
    createEmptyLot('new'),
    createEmptyLot('old'),
  ]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSetting[]>([]);

  useEffect(() => {
    supabase.from('platform_settings').select('*').then(({ data }) => {
      if (data) setPlatformSettings(data as PlatformSetting[]);
    });
  }, []);

  const addVariant = () => {
    setVariants([...variants, { name: '', barcode: '', sku: '', price: '', costPrice: '', unit: 'piece', unitMultiplier: '1', imageUrl: '' }]);
  };

  const removeVariant = (idx: number) => {
    setVariants(variants.filter((_, i) => i !== idx));
  };

  const updateVariant = (idx: number, field: keyof VariantDraft, value: string) => {
    setVariants(variants.map((v, i) => (i === idx ? { ...v, [field]: value } : v)));
  };

  const updateLot = (idx: number, field: keyof LotDraft, value: string) => {
    setLots(lots.map((l, i) => (i === idx ? { ...l, [field]: value } : l)));
  };

  const autoCalcPrices = (lotIdx: number) => {
    const cost = parseFloat(lots[lotIdx].costPrice) || 0;
    if (cost <= 0) return;
    const prices = calcAllPlatformPrices(cost, platformSettings);
    const newPrices: Record<string, string> = {};
    for (const [key, val] of Object.entries(prices)) {
      newPrices[key] = String(val.toFixed(2));
    }
    setLots(lots.map((l, i) => (i === lotIdx ? { ...l, platformPrices: newPrices, sellPrice: newPrices['storefront'] || l.sellPrice } : l)));
  };

  const submit = async () => {
    if (!name) { setError('กรุณากรอกชื่อสินค้า'); return; }
    setSaving(true);
    setError('');

    try {
      const { data: product, error: prodErr } = await supabase.from('products').insert({
        name,
        brand: brand || null,
        category: category || null,
        sku: sku || null,
        barcode: barcode || null,
        description: description || null,
        image_url: imageUrl || null,
        product_type: hasVariants ? 'parent' : 'plain',
        status,
        size: size || null,
        base_unit: baseUnit,
        min_stock_alert: parseInt(minStockAlert) || 0,
      }).select().single();

      if (prodErr) throw prodErr;
      const productId = product.id;

      if (hasVariants && variants.length > 0) {
        for (const v of variants) {
          if (!v.name) continue;
          const { data: variant } = await supabase.from('product_variants').insert({
            product_id: productId,
            name: v.name,
            sku: v.sku || null,
            barcode: v.barcode || null,
            price: parseFloat(v.price) || 0,
            cost_price: parseFloat(v.costPrice) || 0,
            image_url: v.imageUrl || null,
            unit: v.unit || 'piece',
            unit_multiplier: parseInt(v.unitMultiplier) || 1,
            is_active: true,
          }).select().single();

          if (variant) {
            for (const lot of lots) {
              if (!lot.quantity || parseFloat(lot.quantity) <= 0) continue;
              await supabase.from('lots').insert({
                product_id: productId,
                variant_id: variant.id,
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
              });
            }
          }
        }
      } else {
        for (const lot of lots) {
          if (!lot.quantity || parseFloat(lot.quantity) <= 0) continue;
          await supabase.from('lots').insert({
            product_id: productId,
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
          });
        }
      }

      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกสินค้าไม่สำเร็จ');
    }
    setSaving(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="เพิ่มสินค้าใหม่"
      size="xl"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={submit} loading={saving}>บันทึกสินค้า</Button>
        </>
      }
    >
      <div className="space-y-5">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}

        <div className="space-y-3">
          <p className="label-mono">ข้อมูลพื้นฐาน</p>
          <div>
            <label className="label-mono">ชื่อ *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" placeholder="ชื่อสินค้า" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-mono">แบรนด์</label>
              <input type="text" value={brand} onChange={(e) => setBrand(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="label-mono">หมวดหมู่</label>
              <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className="input-field mt-1" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-mono">SKU</label>
              <input type="text" value={sku} onChange={(e) => setSku(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="label-mono">บาร์โค้ด</label>
              <input type="text" value={barcode} onChange={(e) => setBarcode(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="label-mono">ขนาด</label>
              <input type="text" value={size} onChange={(e) => setSize(e.target.value)} className="input-field mt-1" placeholder="เช่น 500g" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-mono">หน่วยพื้นฐาน</label>
              <select value={baseUnit} onChange={(e) => setBaseUnit(e.target.value)} className="input-field mt-1">
                <option value="piece">ชิ้น</option>
                <option value="box">กล่อง</option>
                <option value="crate">ลัง</option>
                <option value="lot">ล็อต</option>
                <option value="kg">กิโลกรัม</option>
              </select>
            </div>
            <div>
              <label className="label-mono">แจ้งเตือนขั้นต่ำ</label>
              <input type="number" value={minStockAlert} onChange={(e) => setMinStockAlert(e.target.value)} className="input-field mt-1" min="0" />
            </div>
            <div className="col-span-3 sm:col-span-1">
              <ImageUpload value={imageUrl} onChange={setImageUrl} label="URL รูปภาพ" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-mono">ประเภท</label>
              <select value={productType} onChange={(e) => { setProductType(e.target.value as ProductType); setHasVariants(e.target.value === 'parent'); }} className="input-field mt-1">
                <option value="plain">สินค้าเดี่ยว (ไม่มีตัวเลือก)</option>
                <option value="parent">สินค้าหลัก (มีตัวเลือก)</option>
              </select>
            </div>
            <div>
              <label className="label-mono">สถานะ</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as ProductStatus)} className="input-field mt-1">
                <option value="active">ใช้งาน</option>
                <option value="inactive">ไม่ใช้งาน</option>
                <option value="discontinued">เลิกขาย</option>
              </select>
            </div>
          </div>
        </div>

        {hasVariants && (
          <div className="space-y-3 border-t border-surface-100 pt-4">
            <div className="flex items-center justify-between">
              <p className="label-mono">ตัวเลือก</p>
              <Button size="sm" variant="secondary" onClick={addVariant} leftIcon={<Plus className="h-3.5 w-3.5" />}>เพิ่มตัวเลือก</Button>
            </div>
            {variants.length === 0 && <p className="text-sm text-surface-400">ยังไม่ได้เพิ่มตัวเลือก</p>}
            {variants.map((v, idx) => (
              <div key={idx} className="rounded-card bg-surface-soft p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-surface-500">ตัวเลือก {idx + 1}</span>
                  <button onClick={() => removeVariant(idx)} className="text-surface-400 hover:text-error-500"><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input type="text" placeholder="ชื่อ" value={v.name} onChange={(e) => updateVariant(idx, 'name', e.target.value)} className="input-field text-xs" />
                  <input type="text" placeholder="บาร์โค้ด" value={v.barcode} onChange={(e) => updateVariant(idx, 'barcode', e.target.value)} className="input-field text-xs" />
                  <input type="text" placeholder="SKU" value={v.sku} onChange={(e) => updateVariant(idx, 'sku', e.target.value)} className="input-field text-xs" />
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <input type="number" placeholder="ราคา" value={v.price} onChange={(e) => updateVariant(idx, 'price', e.target.value)} className="input-field text-xs" />
                  <input type="number" placeholder="ต้นทุน" value={v.costPrice} onChange={(e) => updateVariant(idx, 'costPrice', e.target.value)} className="input-field text-xs" />
                  <input type="text" placeholder="หน่วย" value={v.unit} onChange={(e) => updateVariant(idx, 'unit', e.target.value)} className="input-field text-xs" />
                  <input type="number" placeholder="สัดส่วน" value={v.unitMultiplier} onChange={(e) => updateVariant(idx, 'unitMultiplier', e.target.value)} className="input-field text-xs" />
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-3 border-t border-surface-100 pt-4">
          <p className="label-mono">ล็อต (เก่า / ใหม่)</p>
          {lots.map((lot, idx) => (
            <div key={idx} className="rounded-card bg-surface-soft p-3 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex gap-2">
                  {(['new', 'old'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => updateLot(idx, 'lotType', t)}
                      className={`rounded-pill px-3 py-1 text-xs font-medium transition ${lot.lotType === t ? (t === 'new' ? 'bg-success-500 text-white' : 'bg-accent-500 text-white') : 'bg-surface-100 text-surface-600'}`}
                    >
                      {t === 'new' ? 'ล็อตใหม่' : 'ล็อตเก่า'}
                    </button>
                  ))}
                </div>
                <Button size="sm" variant="tertiary" onClick={() => autoCalcPrices(idx)} leftIcon={<Calculator className="h-3 w-3" />}>คำนวณราคาอัตโนมัติ</Button>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <input type="text" placeholder="เลขล็อต" value={lot.lotNumber} onChange={(e) => updateLot(idx, 'lotNumber', e.target.value)} className="input-field text-xs" />
                <input type="number" placeholder="ต้นทุน" value={lot.costPrice} onChange={(e) => updateLot(idx, 'costPrice', e.target.value)} className="input-field text-xs" />
                <input type="number" placeholder="ราคาขาย" value={lot.sellPrice} onChange={(e) => updateLot(idx, 'sellPrice', e.target.value)} className="input-field text-xs" />
                <input type="number" placeholder="จำนวน" value={lot.quantity} onChange={(e) => updateLot(idx, 'quantity', e.target.value)} className="input-field text-xs" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" placeholder="หมดอายุ" value={lot.expiryDate} onChange={(e) => updateLot(idx, 'expiryDate', e.target.value)} className="input-field text-xs" />
              </div>
              {Object.keys(lot.platformPrices).length > 0 && (
                <div className="grid grid-cols-5 gap-2">
                  {Object.entries(lot.platformPrices).map(([pkey, pval]) => (
                    <div key={pkey}>
                      <label className="text-[10px] text-surface-400">{PLATFORM_LABELS[pkey]}</label>
                      <input type="number" value={pval} onChange={(e) => {
                        const np = { ...lot.platformPrices, [pkey]: e.target.value };
                        setLots(lots.map((l, i) => (i === idx ? { ...l, platformPrices: np } : l)));
                      }} className="input-field text-xs" />
                      <span className="text-[10px] text-surface-400">กำไร: {calcMargin(parseFloat(pval) || 0, parseFloat(lot.costPrice) || 0, getEffectiveFeePct(parseFloat(lot.costPrice) || 0, pkey, platformSettings)).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function createEmptyLot(lotType: LotType): LotDraft {
  return {
    lotType,
    lotNumber: '',
    costPrice: '',
    sellPrice: '',
    quantity: '',
    expiryDate: '',
    platformPrices: {},
  };
}
