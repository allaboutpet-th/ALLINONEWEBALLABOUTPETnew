import { useState, useEffect } from 'react';
import { Modal, Button } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { LotType, Product } from '@/lib/types';

interface LotFormProps {
  onClose: () => void;
  onSaved: () => void;
}

export function LotForm({ onClose, onSaved }: LotFormProps) {
  const { activeBranch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [lotType, setLotType] = useState<LotType>('new');
  const [costPrice, setCostPrice] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [priceStorefront, setPriceStorefront] = useState('');
  const [priceTiktok, setPriceTiktok] = useState('');
  const [priceShopee, setPriceShopee] = useState('');
  const [priceLazada, setPriceLazada] = useState('');
  const [priceLine, setPriceLine] = useState('');
  const [lotCount, setLotCount] = useState(0);

  useEffect(() => {
    const loadProducts = async () => {
      const q = supabase.from('products').select('*, variants:product_variants(*)').order('name');
      const all: Product[] = [];
      let offset = 0;
      for (;;) {
        const { data, error } = await q.range(offset, offset + 999);
        if (error || !data || data.length === 0) break;
        all.push(...(data as Product[]));
        if (data.length < 1000) break;
        offset += 1000;
      }
      setProducts(all);
    };
    loadProducts();
  }, []);

  useEffect(() => {
    if (!productId || !activeBranch) { setLotCount(0); return; }
    const checkCount = async () => {
      const { count } = await supabase
        .from('lots')
        .select('*', { count: 'exact', head: true })
        .eq('product_id', productId)
        .eq('branch_id', activeBranch.id)
        .eq('is_active', true);
      setLotCount(count ?? 0);
    };
    checkCount();
  }, [productId, activeBranch]);

  const selectedProduct = products.find((p) => p.id === productId);
  const variants = selectedProduct?.variants ?? [];
  const maxReached = lotCount >= 10;

  const submit = async () => {
    if (!productId || !quantity) return;
    if (maxReached) return;
    setSaving(true);
    const { error } = await supabase.from('lots').insert({
      product_id: productId || null,
      variant_id: variantId || null,
      branch_id: activeBranch?.id ?? null,
      lot_number: lotNumber || null,
      lot_type: lotType,
      cost_price: parseFloat(costPrice) || 0,
      sell_price: parseFloat(sellPrice) || 0,
      quantity: parseInt(quantity) || 0,
      expiry_date: expiryDate || null,
      price_storefront: parseFloat(priceStorefront) || 0,
      price_tiktok: parseFloat(priceTiktok) || 0,
      price_shopee: parseFloat(priceShopee) || 0,
      price_lazada: parseFloat(priceLazada) || 0,
      price_line: parseFloat(priceLine) || 0,
    });
    setSaving(false);
    if (!error) onSaved();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="เพิ่มล็อตสินค้า"
      size="lg"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={submit} loading={saving} disabled={maxReached}>บันทึก</Button>
        </>
      }
    >
      <div className="space-y-4">
        {maxReached && (
          <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">
            สินค้านี้มีล็อตครบ 10 อันแล้ว ไม่สามารถเพิ่มได้ (กรุณาลบหรือรวมล็อตเก่า)
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label-mono">สินค้า *</label>
            <select value={productId} onChange={(e) => { setProductId(e.target.value); setVariantId(''); }} className="input-field mt-1">
              <option value="">เลือกสินค้า...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.status !== 'active' ? ' (ปิดใช้งาน)' : ''}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-mono">ตัวเลือกย่อย</label>
            <select value={variantId} onChange={(e) => setVariantId(e.target.value)} className="input-field mt-1" disabled={!selectedProduct || variants.length === 0}>
              <option value="">ไม่มี</option>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
          </div>
        </div>

        {productId && (
          <p className="text-xs text-surface-500">
            ล็อตปัจจุบัน: {lotCount} / 10
          </p>
        )}

        <div>
          <label className="label-mono">ประเภทล็อต</label>
          <div className="mt-1 flex rounded-pill bg-surface-soft p-1">
            {(['new', 'old'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setLotType(t)}
                className={`flex-1 rounded-pill px-4 py-2 text-xs font-medium transition ${
                  lotType === t
                    ? t === 'new' ? 'bg-success-500 text-white' : 'bg-accent-500 text-white'
                    : 'text-surface-600'
                }`}
              >
                {t === 'new' ? 'ล็อตใหม่ (เขียว)' : 'ล็อตเก่า (เหลืองอำพัน)'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label-mono">เลขล็อต</label>
          <input type="text" value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} className="input-field mt-1" placeholder="เช่น LOT-2026-001" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">ราคาต้นทุน</label>
            <input type="number" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className="input-field mt-1" placeholder="0.00" />
          </div>
          <div>
            <label className="label-mono">ราคาขาย</label>
            <input type="number" value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} className="input-field mt-1" placeholder="0.00" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">จำนวน *</label>
            <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="input-field mt-1" placeholder="0" min="0" />
          </div>
          <div>
            <label className="label-mono">วันหมดอายุ</label>
            <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="input-field mt-1" />
          </div>
        </div>

        <div>
          <p className="label-mono mb-2">ราคาต่อแพลตฟอร์ม</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs text-surface-500">หน้าร้าน</label>
              <input type="number" value={priceStorefront} onChange={(e) => setPriceStorefront(e.target.value)} className="input-field mt-1 text-xs" placeholder="0" />
            </div>
            <div>
              <label className="text-xs text-surface-500">TikTok</label>
              <input type="number" value={priceTiktok} onChange={(e) => setPriceTiktok(e.target.value)} className="input-field mt-1 text-xs" placeholder="0" />
            </div>
            <div>
              <label className="text-xs text-surface-500">Shopee</label>
              <input type="number" value={priceShopee} onChange={(e) => setPriceShopee(e.target.value)} className="input-field mt-1 text-xs" placeholder="0" />
            </div>
            <div>
              <label className="text-xs text-surface-500">Lazada</label>
              <input type="number" value={priceLazada} onChange={(e) => setPriceLazada(e.target.value)} className="input-field mt-1 text-xs" placeholder="0" />
            </div>
            <div>
              <label className="text-xs text-surface-500">LINE</label>
              <input type="number" value={priceLine} onChange={(e) => setPriceLine(e.target.value)} className="input-field mt-1 text-xs" placeholder="0" />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
