import { useState, useEffect } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { Modal, Button } from '@/components/ui';
import { ImageUpload } from '@/components/ui/ImageUpload';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { Supplier, Product } from '@/lib/types';

interface PurchaseOrderFormProps {
  onClose: () => void;
  onSaved: () => void;
}

interface LineItem {
  product_id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  unit_price: number;
  discount: number;
  subtotal: number;
}

export function PurchaseOrderForm({ onClose, onSaved }: PurchaseOrderFormProps) {
  const { activeBranch, branches, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [supplierId, setSupplierId] = useState('');
  const [branchId, setBranchId] = useState(activeBranch?.id ?? '');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [expectedDate, setExpectedDate] = useState('');
  const [status, setStatus] = useState<'pending' | 'sent' | 'received' | 'cancelled'>('pending');
  const [note, setNote] = useState('');

  const [items, setItems] = useState<LineItem[]>([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemUnit, setItemUnit] = useState('ชิ้น');
  const [itemPrice, setItemPrice] = useState('');
  const [itemDiscount, setItemDiscount] = useState('0');

  const [shippingCost, setShippingCost] = useState('0');
  const [otherCost, setOtherCost] = useState('0');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [vatAmount, setVatAmount] = useState('0');

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'transfer' | 'credit' | ''>('');
  const [paymentStatus, setPaymentStatus] = useState<'unpaid' | 'partial' | 'paid'>('unpaid');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentDueDate, setPaymentDueDate] = useState('');

  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [deliveryNoteNumber, setDeliveryNoteNumber] = useState('');
  const [billImageUrl, setBillImageUrl] = useState('');

  useEffect(() => {
    const load = async () => {
      let sq = supabase.from('suppliers').select('*').eq('is_active', true).order('name');
      if (activeBranch) sq = sq.eq('branch_id', activeBranch.id);
      const { data: supData } = await sq;
      if (supData) setSuppliers(supData as Supplier[]);

      const { data: prodData } = await supabase
        .from('products').select('*').eq('status', 'active').order('name').limit(500);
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
    const disc = parseFloat(itemDiscount) || 0;
    const subtotal = Math.max(0, qty * price - disc);
    setItems([...items, {
      product_id: product.id,
      name: product.name,
      category: product.category ?? 'ไม่ระบุ',
      quantity: qty,
      unit: itemUnit,
      unit_price: price,
      discount: disc,
      subtotal,
    }]);
    setSelectedProduct('');
    setItemQty('1');
    setItemUnit('ชิ้น');
    setItemPrice('');
    setItemDiscount('0');
  };

  const removeItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const itemsTotal = items.reduce((s, i) => s + i.subtotal, 0);
  const shipping = parseFloat(shippingCost) || 0;
  const other = parseFloat(otherCost) || 0;
  const billDiscount = parseFloat(discountAmount) || 0;
  const vat = parseFloat(vatAmount) || 0;
  const netTotal = Math.max(0, itemsTotal + shipping + other + vat - billDiscount);

  const submit = async () => {
    if (!branchId) { setError('กรุณาเลือกสาขา'); return; }
    if (items.length === 0) { setError('กรุณาเพิ่มอย่างน้อย 1 รายการสินค้า'); return; }
    setSaving(true);
    setError('');

    const { data: poNum } = await supabase.rpc('generate_po_number');
    if (!poNum) { setError('ไม่สามารถสร้างเลขที่ใบสั่งซื้อได้'); setSaving(false); return; }

    const { data: po, error: poErr } = await supabase.from('purchase_orders').insert({
      po_number: poNum,
      supplier_id: supplierId || null,
      branch_id: branchId,
      expected_date: expectedDate || null,
      status,
      total_amount: netTotal,
      shipping_cost: shipping,
      other_cost: other,
      discount_amount: billDiscount,
      vat_amount: vat,
      payment_method: paymentMethod || null,
      payment_status: paymentStatus,
      paid_amount: parseFloat(paidAmount) || 0,
      payment_due_date: paymentDueDate || null,
      invoice_number: invoiceNumber || null,
      delivery_note_number: deliveryNoteNumber || null,
      bill_image_url: billImageUrl || null,
      note: note || null,
      created_by: user?.id,
    }).select('*').single();

    if (poErr) { setError(poErr.message); setSaving(false); return; }

    const poId = (po as { id: string }).id;
    const { error: itemsErr } = await supabase.from('purchase_order_items').insert(
      items.map((item) => ({
        purchase_order_id: poId,
        product_id: item.product_id || null,
        name: item.name,
        quantity: item.quantity,
        received_quantity: 0,
        unit_price: item.unit_price,
        discount: item.discount,
        unit: item.unit,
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
      title="สร้างใบสั่งซื้อใหม่"
      size="xl"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={submit} loading={saving}>บันทึกใบสั่งซื้อ</Button>
        </>
      }
    >
      <div className="space-y-5">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}

        {/* 5.1 ข้อมูลการสั่งซื้อ */}
        <div>
          <p className="label-mono mb-2">ข้อมูลการสั่งซื้อ</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs text-surface-500">เลขที่ PO</label>
              <input type="text" value="ระบบสร้างอัตโนมัติ" disabled className="input-field mt-1 bg-surface-50 text-xs" />
            </div>
            <div>
              <label className="text-xs text-surface-500">วันที่สั่งซื้อ</label>
              <input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div>
              <label className="text-xs text-surface-500">กำหนดรับสินค้า</label>
              <input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div>
              <label className="text-xs text-surface-500">ซัพพลายเออร์</label>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="input-field mt-1 text-xs">
                <option value="">ไม่ระบุ</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-surface-500">สาขา</label>
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="input-field mt-1 text-xs">
                <option value="">เลือกสาขา...</option>
                {branches.filter((b) => b.is_active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-surface-500">สถานะ</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="input-field mt-1 text-xs">
                <option value="pending">รอสั่ง</option>
                <option value="sent">สั่งแล้ว</option>
                <option value="received">รับแล้ว</option>
                <option value="cancelled">ยกเลิก</option>
              </select>
            </div>
          </div>
        </div>

        {/* 5.2 รายการสินค้า */}
        <div>
          <p className="label-mono mb-2">รายการสินค้าที่สั่ง</p>
          <div className="rounded-card bg-surface-soft p-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[180px] flex-1">
                <label className="text-[10px] text-surface-500">เลือกสินค้า</label>
                <select value={selectedProduct} onChange={(e) => setSelectedProduct(e.target.value)} className="input-field mt-1 text-xs">
                  <option value="">เลือกสินค้า...</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ''}</option>)}
                </select>
              </div>
              <div className="w-16">
                <label className="text-[10px] text-surface-500">จำนวน</label>
                <input type="number" value={itemQty} onChange={(e) => setItemQty(e.target.value)} className="input-field mt-1 text-xs" min="1" />
              </div>
              <div className="w-20">
                <label className="text-[10px] text-surface-500">หน่วย</label>
                <input type="text" value={itemUnit} onChange={(e) => setItemUnit(e.target.value)} className="input-field mt-1 text-xs" />
              </div>
              <div className="w-24">
                <label className="text-[10px] text-surface-500">ราคา/หน่วย</label>
                <input type="number" value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} className="input-field mt-1 text-xs" placeholder="0.00" />
              </div>
              <div className="w-20">
                <label className="text-[10px] text-surface-500">ส่วนลด</label>
                <input type="number" value={itemDiscount} onChange={(e) => setItemDiscount(e.target.value)} className="input-field mt-1 text-xs" placeholder="0" />
              </div>
              <Button size="sm" variant="secondary" onClick={addItem} leftIcon={<Plus className="h-3.5 w-3.5" />}>เพิ่ม</Button>
            </div>
          </div>

          {items.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                    <th className="pb-2 pr-3">สินค้า</th>
                    <th className="pb-2 pr-3">หมวด</th>
                    <th className="pb-2 pr-3 text-right">จำนวน</th>
                    <th className="pb-2 pr-3">หน่วย</th>
                    <th className="pb-2 pr-3 text-right">ราคา/หน่วย</th>
                    <th className="pb-2 pr-3 text-right">ส่วนลด</th>
                    <th className="pb-2 pr-3 text-right">รวม</th>
                    <th className="pb-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, i) => (
                    <tr key={i} className="border-b border-surface-50">
                      <td className="py-2 pr-3 text-primary-900">{item.name}</td>
                      <td className="py-2 pr-3 text-xs text-surface-500">{item.category}</td>
                      <td className="py-2 pr-3 text-right font-mono text-xs">{item.quantity}</td>
                      <td className="py-2 pr-3 text-xs text-surface-500">{item.unit}</td>
                      <td className="py-2 pr-3 text-right font-mono text-xs">฿{item.unit_price.toLocaleString('th-TH')}</td>
                      <td className="py-2 pr-3 text-right font-mono text-xs text-success-600">-฿{item.discount.toLocaleString('th-TH')}</td>
                      <td className="py-2 pr-3 text-right font-mono text-xs">฿{item.subtotal.toLocaleString('th-TH')}</td>
                      <td className="py-2"><button onClick={() => removeItem(i)} className="text-surface-400 hover:text-error-600"><Trash2 className="h-3.5 w-3.5" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 flex justify-end">
                <span className="font-mono text-xs text-surface-500">รวมค่าสินค้า: <span className="font-medium text-primary-900">฿{itemsTotal.toLocaleString('th-TH')}</span></span>
              </div>
            </div>
          )}
        </div>

        {/* 5.3 ค่าใช้จ่ายเพิ่มเติม */}
        <div>
          <p className="label-mono mb-2">ค่าใช้จ่ายเพิ่มเติม</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="text-xs text-surface-500">ค่าขนส่ง</label>
              <input type="number" value={shippingCost} onChange={(e) => setShippingCost(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div>
              <label className="text-xs text-surface-500">ค่าใช้จ่ายอื่น</label>
              <input type="number" value={otherCost} onChange={(e) => setOtherCost(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div>
              <label className="text-xs text-surface-500">ส่วนลดท้ายบิล</label>
              <input type="number" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div>
              <label className="text-xs text-surface-500">ภาษี/VAT</label>
              <input type="number" value={vatAmount} onChange={(e) => setVatAmount(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
          </div>
        </div>

        {/* 5.4 การชำระเงิน */}
        <div>
          <p className="label-mono mb-2">การชำระเงิน</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="text-xs text-surface-500">ยอดสุทธิ</label>
              <input type="text" value={`฿${netTotal.toLocaleString('th-TH', { maximumFractionDigits: 2 })}`} disabled className="input-field mt-1 bg-primary-50 text-xs font-medium text-primary-900" />
            </div>
            <div>
              <label className="text-xs text-surface-500">สถานะการจ่าย</label>
              <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)} className="input-field mt-1 text-xs">
                <option value="unpaid">ยังไม่จ่าย</option>
                <option value="partial">จ่ายบางส่วน</option>
                <option value="paid">จ่ายแล้ว</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-surface-500">จำนวนเงินที่จ่าย</label>
              <input type="number" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div>
              <label className="text-xs text-surface-500">วิธีชำระ</label>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)} className="input-field mt-1 text-xs">
                <option value="">ไม่ระบุ</option>
                <option value="cash">เงินสด</option>
                <option value="transfer">โอน</option>
                <option value="credit">เครดิต</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-surface-500">วันครบกำหนดชำระ</label>
              <input type="date" value={paymentDueDate} onChange={(e) => setPaymentDueDate(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
          </div>
        </div>

        {/* 5.6 เอกสาร */}
        <div>
          <p className="label-mono mb-2">เอกสาร</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-surface-500">เลขที่ใบกำกับภาษี</label>
              <input type="text" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div>
              <label className="text-xs text-surface-500">เลขที่ใบส่งของ</label>
              <input type="text" value={deliveryNoteNumber} onChange={(e) => setDeliveryNoteNumber(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
          </div>
          <div className="mt-3">
            <ImageUpload value={billImageUrl} onChange={setBillImageUrl} label="แนบรูปบิล/ใบเสร็จ" />
          </div>
        </div>

        {/* หมายเหตุ */}
        <div>
          <label className="label-mono">หมายเหตุ</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input-field mt-1 resize-none text-xs" />
        </div>
      </div>
    </Modal>
  );
}
