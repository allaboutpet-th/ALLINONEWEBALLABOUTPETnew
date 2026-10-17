import { useState, useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal, Button } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { Supplier, Product } from '@/lib/types';

interface PurchaseRequestFormProps {
  onClose: () => void;
  onSaved: () => void;
}

interface LineItem {
  product_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export function PurchaseRequestForm({ onClose, onSaved }: PurchaseRequestFormProps) {
  const { activeBranch, branches, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [branchId, setBranchId] = useState(activeBranch?.id ?? '');
  const [expectedDate, setExpectedDate] = useState('');
  const [note, setNote] = useState('');
  const [items, setItems] = useState<LineItem[]>([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemPrice, setItemPrice] = useState('');

  useEffect(() => {
    const load = async () => {
      let sq = supabase.from('suppliers').select('*').eq('is_active', true).order('name');
      if (activeBranch) sq = sq.eq('branch_id', activeBranch.id);
      const { data: supData } = await sq;
      if (supData) setSuppliers(supData as Supplier[]);

      let pq = supabase.from('products').select('*').eq('status', 'active').order('name').limit(200);
      const { data: prodData } = await pq;
      if (prodData) setProducts(prodData as Product[]);
    };
    load();
  }, [activeBranch]);

  const addItem = () => {
    if (!selectedProduct) return;
    const product = products.find((p) => p.id === selectedProduct);
    if (!product) return;
    const qty = parseInt(itemQty) || 1;
    const price = parseFloat(itemPrice) || 0;
    setItems([...items, {
      product_id: product.id,
      name: product.name,
      quantity: qty,
      unit_price: price,
      subtotal: qty * price,
    }]);
    setSelectedProduct('');
    setItemQty('1');
    setItemPrice('');
  };

  const removeItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const total = items.reduce((s, i) => s + i.subtotal, 0);

  const submit = async () => {
    if (!branchId) { setError('กรุณาเลือกสาขา'); return; }
    if (items.length === 0) { setError('กรุณาเพิ่มอย่างน้อย 1 รายการ'); return; }
    setSaving(true);
    setError('');

    const { data: prNum } = await supabase.rpc('generate_pr_number');
    if (!prNum) { setError('ไม่สามารถสร้างเลขที่คำขอได้'); setSaving(false); return; }

    const { data: pr, error: prErr } = await supabase.from('purchase_requests').insert({
      pr_number: prNum,
      supplier_id: supplierId || null,
      branch_id: branchId,
      expected_date: expectedDate || null,
      status: 'pending',
      total_amount: total,
      note: note || null,
      created_by: user?.id,
    }).select('*').single();

    if (prErr) { setError(prErr.message); setSaving(false); return; }

    const prId = (pr as { id: string }).id;
    const { error: itemsErr } = await supabase.from('purchase_request_items').insert(
      items.map((item) => ({
        purchase_request_id: prId,
        product_id: item.product_id || null,
        name: item.name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        subtotal: item.subtotal,
      }))
    );

    if (itemsErr) { setError(itemsErr.message); setSaving(false); return; }
    setSaving(false);
    onSaved();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="สร้างคำขอจัดซื้อ"
      size="xl"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={submit} loading={saving}>บันทึก</Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">ซัพพลายเออร์</label>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="input-field mt-1">
              <option value="">ไม่ระบุ</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label-mono">สาขา (ตรวจจับอัตโนมัติ)</label>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="input-field mt-1">
              <option value="">เลือกสาขา...</option>
              {branches.filter((b) => b.is_active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">วันที่คาดว่าจะได้รับ</label>
            <input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">หมายเหตุ</label>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className="input-field mt-1" />
          </div>
        </div>

        {/* Add item row */}
        <div className="rounded-card bg-surface-soft p-4">
          <p className="label-mono mb-2">เพิ่มรายการสินค้า</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[200px]">
              <label className="text-xs text-surface-500">สินค้า</label>
              <select value={selectedProduct} onChange={(e) => setSelectedProduct(e.target.value)} className="input-field mt-1 text-xs">
                <option value="">เลือกสินค้า...</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ''}</option>)}
              </select>
            </div>
            <div className="w-20">
              <label className="text-xs text-surface-500">จำนวน</label>
              <input type="number" value={itemQty} onChange={(e) => setItemQty(e.target.value)} className="input-field mt-1 text-xs" min="1" />
            </div>
            <div className="w-24">
              <label className="text-xs text-surface-500">ราคา/หน่วย</label>
              <input type="number" value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} className="input-field mt-1 text-xs" placeholder="0.00" />
            </div>
            <Button size="sm" variant="secondary" onClick={addItem}>เพิ่ม</Button>
          </div>
        </div>

        {/* Items list */}
        {items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                  <th className="pb-2 pr-3">สินค้า</th>
                  <th className="pb-2 pr-3">จำนวน</th>
                  <th className="pb-2 pr-3">ราคา/หน่วย</th>
                  <th className="pb-2 pr-3">รวม</th>
                  <th className="pb-2"></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => (
                  <tr key={i} className="border-b border-surface-50">
                    <td className="py-2 pr-3 text-primary-900">{item.name}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{item.quantity}</td>
                    <td className="py-2 pr-3 font-mono text-xs">฿{item.unit_price.toLocaleString('th-TH')}</td>
                    <td className="py-2 pr-3 font-mono text-xs">฿{item.subtotal.toLocaleString('th-TH')}</td>
                    <td className="py-2"><button onClick={() => removeItem(i)} className="text-surface-400 hover:text-error-600"><Trash2 className="h-3.5 w-3.5" /></button></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-surface-100">
                  <td colSpan={3} className="pt-2 text-right text-sm font-medium text-primary-900">รวมทั้งหมด</td>
                  <td className="pt-2 font-display text-lg text-primary-900">฿{total.toLocaleString('th-TH')}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
