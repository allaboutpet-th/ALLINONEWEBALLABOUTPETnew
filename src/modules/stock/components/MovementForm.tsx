import { useState, useEffect, useCallback } from 'react';
import { Modal, Button, Badge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { MovementType, Product, Lot } from '@/lib/types';

interface MovementFormProps {
  onClose: () => void;
  onSaved: () => void;
  defaultMode?: 'adjust' | 'history';
}

export function MovementForm({ onClose, onSaved, defaultMode = 'adjust' }: MovementFormProps) {
  const { activeBranch, branches, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [movementType, setMovementType] = useState<MovementType>('receive');
  const [recordMode, setRecordMode] = useState<'adjust' | 'history'>(defaultMode);
  const [productId, setProductId] = useState('');
  const [lotId, setLotId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [reason, setReason] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);

  useEffect(() => {
    const load = async () => {
      const q = supabase.from('products').select('*').eq('status', 'active').order('name').limit(200);
      const { data } = await q;
      if (data) setProducts(data as Product[]);
    };
    load();
  }, [activeBranch]);

  const loadLots = useCallback(async () => {
    if (!productId) { setLots([]); return; }
    let q = supabase.from('lots').select('*').eq('product_id', productId).gt('quantity', 0).order('created_at');
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    setLots((data ?? []) as Lot[]);
  }, [productId, activeBranch]);

  useEffect(() => { loadLots(); }, [loadLots]);

  const submit = async () => {
    if (!productId || !quantity) { setError('กรุณาเลือกสินค้าและจำนวน'); return; }
    const qty = parseInt(quantity);
    if (qty <= 0) { setError('จำนวนต้องมากกว่า 0'); return; }

    if (movementType === 'transfer' && !toBranchId) { setError('กรุณาเลือกสาขาปลายทาง'); return; }
    if (movementType === 'transfer' && toBranchId === activeBranch?.id) { setError('สาขาต้นทางและปลายทางต้องไม่เดียวกัน'); return; }

    const adjustsStock = recordMode === 'adjust';

    // Stock validation for withdraw in adjust mode
    if (adjustsStock && movementType === 'withdraw') {
      const sourceStock = lots.filter((l) => !lotId || l.id === lotId).reduce((s, l) => s + l.quantity, 0);
      if (qty > sourceStock) {
        setError(`สต๊อกไม่เพียงพอ (มี ${sourceStock} ชิ้น) — หากต้องการบันทึกโดยไม่หักสต๊อก ให้เลือกโหมด "บันทึกประวัติเท่านั้น"`);
        return;
      }
    }

    setSaving(true);
    setError('');

    try {
      if (movementType === 'transfer') {
        if (!adjustsStock) {
          // History-only transfer: log both legs without touching lot quantities
          const { error: withdrawErr } = await supabase.from('stock_movements').insert({
            product_id: productId,
            lot_id: lotId || null,
            branch_id: activeBranch!.id,
            to_branch_id: toBranchId,
            movement_type: 'transfer',
            quantity: -qty,
            unit_cost: parseFloat(unitCost) || null,
            reason: reason || `โอนย้ายไปสาขา ${branches.find((b) => b.id === toBranchId)?.name ?? ''}`,
            created_by: user?.id,
            adjusts_stock: false,
          });
          if (withdrawErr) throw withdrawErr;

          const { error: receiveErr } = await supabase.from('stock_movements').insert({
            product_id: productId,
            lot_id: lotId || null,
            branch_id: toBranchId,
            from_branch_id: activeBranch!.id,
            movement_type: 'transfer',
            quantity: qty,
            unit_cost: parseFloat(unitCost) || null,
            reason: reason || `รับโอนย้ายจากสาขา ${activeBranch?.name ?? ''}`,
            created_by: user?.id,
            adjusts_stock: false,
          });
          if (receiveErr) throw receiveErr;
        } else {
          // Adjust-stock transfer (original logic)
          const sourceStock = lots.filter((l) => !lotId || l.id === lotId).reduce((s, l) => s + l.quantity, 0);
          if (qty > sourceStock) { setError(`สต๊อกไม่เพียงพอ (มี ${sourceStock} ชิ้น)`); setSaving(false); return; }

          const { error: withdrawErr } = await supabase.from('stock_movements').insert({
            product_id: productId,
            lot_id: lotId || null,
            branch_id: activeBranch!.id,
            to_branch_id: toBranchId,
            movement_type: 'transfer',
            quantity: -qty,
            unit_cost: parseFloat(unitCost) || null,
            reason: reason || `โอนย้ายไปสาขา ${branches.find((b) => b.id === toBranchId)?.name ?? ''}`,
            created_by: user?.id,
            adjusts_stock: true,
          });
          if (withdrawErr) throw withdrawErr;

          const { error: receiveErr } = await supabase.from('stock_movements').insert({
            product_id: productId,
            lot_id: lotId || null,
            branch_id: toBranchId,
            from_branch_id: activeBranch!.id,
            movement_type: 'transfer',
            quantity: qty,
            unit_cost: parseFloat(unitCost) || null,
            reason: reason || `รับโอนย้ายจากสาขา ${activeBranch?.name ?? ''}`,
            created_by: user?.id,
            adjusts_stock: true,
          });
          if (receiveErr) throw receiveErr;

          if (lotId) {
            const lot = lots.find((l) => l.id === lotId);
            if (lot) {
              await supabase.from('lots').update({ quantity: Math.max(0, lot.quantity - qty) }).eq('id', lotId);
              const { data: destLot } = await supabase.from('lots')
                .select('id, quantity')
                .eq('product_id', productId)
                .eq('branch_id', toBranchId)
                .eq('lot_number', lot.lot_number ?? '')
                .maybeSingle();
              if (destLot) {
                await supabase.from('lots').update({ quantity: (destLot as { quantity: number }).quantity + qty }).eq('id', (destLot as { id: string }).id);
              } else {
                await supabase.from('lots').insert({
                  product_id: productId,
                  branch_id: toBranchId,
                  lot_number: lot.lot_number,
                  lot_type: lot.lot_type,
                  cost_price: lot.cost_price,
                  sell_price: lot.sell_price,
                  quantity: qty,
                  expiry_date: lot.expiry_date,
                  price_storefront: lot.price_storefront,
                  price_tiktok: lot.price_tiktok,
                  price_shopee: lot.price_shopee,
                  price_lazada: lot.price_lazada,
                  price_line: lot.price_line,
                });
              }
            }
          }
        }
      } else {
        // Non-transfer: single movement
        const { error: mvErr } = await supabase.from('stock_movements').insert({
          product_id: productId,
          lot_id: lotId || null,
          branch_id: activeBranch!.id,
          movement_type: movementType,
          quantity: movementType === 'withdraw' ? -qty : qty,
          unit_cost: parseFloat(unitCost) || null,
          reason: reason || null,
          created_by: user?.id,
          adjusts_stock: adjustsStock,
        });
        if (mvErr) throw mvErr;

        // Only update lot quantity if in adjust mode
        if (adjustsStock) {
          if (lotId) {
            const lot = lots.find((l) => l.id === lotId);
            if (lot) {
              const newQty = movementType === 'receive' || movementType === 'return'
                ? lot.quantity + qty
                : Math.max(0, lot.quantity - qty);
              await supabase.from('lots').update({ quantity: newQty }).eq('id', lotId);
            }
          } else if (movementType === 'receive') {
            await supabase.from('lots').insert({
              product_id: productId,
              branch_id: activeBranch?.id ?? null,
              lot_type: 'new',
              cost_price: parseFloat(unitCost) || 0,
              sell_price: 0,
              quantity: qty,
            });
          }
        }
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  const typeOptions: { value: MovementType; label: string }[] = [
    { value: 'receive', label: 'รับเข้า' },
    { value: 'withdraw', label: 'เบิกออก' },
    { value: 'transfer', label: 'โอนย้าย' },
    { value: 'adjust', label: 'ปรับสต๊อก' },
    { value: 'return', label: 'คืนสต็อก' },
  ];

  return (
    <Modal
      open
      onClose={onClose}
      title="บันทึกการเคลื่อนไหวสต๊อก"
      size="lg"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={submit} loading={saving}>บันทึก</Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>
        )}

        {/* Recording mode toggle */}
        <div>
          <label className="label-mono">โหมดการบันทึก</label>
          <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              onClick={() => setRecordMode('adjust')}
              className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition ${
                recordMode === 'adjust'
                  ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-200 dark:border-primary-500 dark:bg-primary-900/20'
                  : 'border-surface-200 hover:border-surface-300 dark:border-surface-600'
              }`}
            >
              <div className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition ${
                recordMode === 'adjust' ? 'border-primary-500 bg-primary-500' : 'border-surface-300'
              }`}>
                {recordMode === 'adjust' && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
              </div>
              <div>
                <p className="text-sm font-medium text-primary-900 dark:text-primary-50">บันทึกและปรับสต๊อกจริง</p>
                <p className="mt-0.5 text-xs text-surface-500">อัปเดตยอดสต๊อกสินค้าทันที</p>
              </div>
            </button>
            <button
              onClick={() => setRecordMode('history')}
              className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition ${
                recordMode === 'history'
                  ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-200 dark:border-primary-500 dark:bg-primary-900/20'
                  : 'border-surface-200 hover:border-surface-300 dark:border-surface-600'
              }`}
            >
              <div className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition ${
                recordMode === 'history' ? 'border-primary-500 bg-primary-500' : 'border-surface-300'
              }`}>
                {recordMode === 'history' && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
              </div>
              <div>
                <p className="text-sm font-medium text-primary-900 dark:text-primary-50">บันทึกประวัติเท่านั้น (ไม่หักสต๊อก)</p>
                <p className="mt-0.5 text-xs text-surface-500">บันทึกธุรกรรมโดยไม่เปลี่ยนยอดสต๊อก</p>
              </div>
            </button>
          </div>
        </div>

        <div>
          <label className="label-mono">ประเภทการเคลื่อนไหว</label>
          <div className="mt-1 flex flex-wrap gap-1 rounded-pill bg-surface-soft p-1">
            {typeOptions.map((t) => (
              <button
                key={t.value}
                onClick={() => setMovementType(t.value)}
                className={`rounded-pill px-3 py-1.5 text-xs font-medium transition ${
                  movementType === t.value ? 'bg-primary-900 text-primary-50 shadow-primary-btn' : 'text-surface-600 hover:text-primary-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label-mono">สินค้า *</label>
          <select value={productId} onChange={(e) => { setProductId(e.target.value); setLotId(''); }} className="input-field mt-1">
            <option value="">เลือกสินค้า...</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ''}</option>)}
          </select>
        </div>

        {productId && lots.length > 0 && (
          <div>
            <label className="label-mono">ล็อต (ถ้ามี)</label>
            <select value={lotId} onChange={(e) => setLotId(e.target.value)} className="input-field mt-1">
              <option value="">ไม่เลือกล็อต</option>
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lot_number ?? 'ไม่มีเลข'} · {l.lot_type === 'old' ? 'เก่า' : 'ใหม่'} · เหลือ {l.quantity} ชิ้น
                </option>
              ))}
            </select>
          </div>
        )}

        {movementType === 'transfer' && (
          <div>
            <label className="label-mono">สาขาปลายทาง *</label>
            <select value={toBranchId} onChange={(e) => setToBranchId(e.target.value)} className="input-field mt-1">
              <option value="">เลือกสาขา...</option>
              {branches.filter((b) => b.id !== activeBranch?.id && b.is_active).map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">จำนวน *</label>
            <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="input-field mt-1" min="1" placeholder="0" />
          </div>
          <div>
            <label className="label-mono">ต้นทุนต่อหน่วย</label>
            <input type="number" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} className="input-field mt-1" placeholder="0.00" />
          </div>
        </div>

        <div>
          <label className="label-mono">หมายเหตุ</label>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="input-field mt-1 resize-none" placeholder="ระบุเหตุผล..." />
        </div>

        {lotId && (
          <div className="flex items-center gap-2 rounded-card bg-surface-soft p-3">
            <Badge tone="info">ล็อตที่เลือก</Badge>
            <span className="font-mono text-xs text-surface-500">
              {lots.find((l) => l.id === lotId)?.lot_number ?? '—'} · เหลือ {lots.find((l) => l.id === lotId)?.quantity ?? 0} ชิ้น
            </span>
          </div>
        )}

        {recordMode === 'history' && (
          <div className="flex items-center gap-2 rounded-card bg-warning-50 p-3">
            <Badge tone="warning">ไม่หักสต๊อก</Badge>
            <span className="text-xs text-surface-600">โหมดนี้จะบันทึกธุรกรรมในประวัติโดยไม่เปลี่ยนยอดสต๊อกจริง</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
