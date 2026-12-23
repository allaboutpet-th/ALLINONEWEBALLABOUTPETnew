import { useState, useEffect, useCallback } from 'react';
import { Undo2, Plus, Check, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, StatCard, Modal } from '@/components/ui';
import type { ReturnRecord, Product } from '@/lib/types';
import { isBuddy } from '@/lib/branchKind';

export function Returns() {
  const { activeBranch, branches, access, user } = useAuth();
  const [returns, setReturns] = useState<(ReturnRecord & { product_name?: string; branch_name?: string })[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [productId, setProductId] = useState('');
  const [branchId, setBranchId] = useState(activeBranch?.id ?? '');
  const [amount, setAmount] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [restoreStock, setRestoreStock] = useState(true);

  const canEdit = access.sales === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('returns').select('*, product:products(name), branch:branches(name)').order('created_at', { ascending: false }).limit(50);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) {
      setReturns(data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as ReturnRecord),
        product_name: (d.product as { name?: string } | null)?.name,
        branch_name: (d.branch as { name?: string } | null)?.name,
      })));
    }
    if (canEdit) {
      let pq = supabase.from('products').select('*').eq('status', 'active').order('name').limit(200);
      if (activeBranch) pq = pq.eq('branch_id', activeBranch.id);
      const { data: profData } = await pq;
      if (profData) setProducts(profData as Product[]);
    }
    setLoading(false);
  }, [activeBranch, canEdit]);

  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    if (!branchId || !amount) return;
    setSaving(true);
    const { data, error } = await supabase.from('returns').insert({
      product_id: productId || null,
      branch_id: branchId,
      amount: parseFloat(amount) || 0,
      quantity: parseInt(quantity) || 1,
      reason: reason || null,
      restore_stock: restoreStock,
      status: 'pending',
      created_by: user?.id,
    }).select('*').single();

    if (!error && data && restoreStock && productId) {
      // Restore stock: create a stock movement + update lot
      const { data: lots } = await supabase.from('lots')
        .select('id, quantity')
        .eq('product_id', productId)
        .eq('branch_id', branchId)
        .order('created_at', { ascending: false })
        .limit(1);
      if (lots && lots.length > 0) {
        const lot = lots[0] as { id: string; quantity: number };
        await supabase.from('lots').update({ quantity: lot.quantity + (parseInt(quantity) || 1) }).eq('id', lot.id);
        await supabase.from('stock_movements').insert({
          product_id: productId,
          lot_id: lot.id,
          branch_id: branchId,
          movement_type: 'return',
          quantity: parseInt(quantity) || 1,
          reason: `คืนสินค้า - ${reason || 'ไม่ระบุ'}`,
          reference_type: 'return',
          reference_id: (data as ReturnRecord).id,
          created_by: user?.id,
        });
      }
    }
    setSaving(false);
    setShowModal(false);
    setAmount(''); setReason(''); setQuantity('1'); setProductId('');
    load();
  };

  const approve = async (id: string) => {
    await supabase.from('returns').update({ status: 'processed' }).eq('id', id);
    load();
  };

  const reject = async (id: string) => {
    await supabase.from('returns').update({ status: 'rejected' }).eq('id', id);
    load();
  };

  const totalReturns = returns.filter((r) => r.status === 'processed').reduce((s, r) => s + Number(r.amount), 0);
  const pendingCount = returns.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard label="ยอดคืนรวม" value={`฿${totalReturns.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Undo2 className="h-5 w-5" />} animate />
        <StatCard label="รอดำเนินการ" value={String(pendingCount)} hint="รายการ" icon={<Undo2 className="h-5 w-5" />} variant="dark" animate />
      </div>

      <div className="flex items-center justify-between">
        <p className="label-mono">รายการคืนสินค้า</p>
        {canEdit && <Button size="sm" onClick={() => setShowModal(true)} leftIcon={<Plus className="h-4 w-4" />}>บันทึกคืน</Button>}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : returns.length === 0 ? (
        <Card><EmptyState icon={<Undo2 className="h-8 w-8" />} title="ยังไม่มีรายการคืน" /></Card>
      ) : (
        <div className="space-y-2">
          {returns.map((r) => (
            <Card key={r.id} animate>
              <CardBody className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-primary-900">{r.product_name ?? 'ไม่ระบุสินค้า'}</span>
                    <span className="font-display text-lg text-primary-900">฿{Number(r.amount).toLocaleString('th-TH')}</span>
                    <Badge tone={r.status === 'processed' ? 'success' : r.status === 'rejected' ? 'error' : 'warning'} dot>
                      {r.status === 'processed' ? 'ดำเนินการแล้ว' : r.status === 'rejected' ? 'ปฏิเสธ' : 'รอดำเนินการ'}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-xs text-surface-500">
                    {r.branch_name ?? '—'} · {r.quantity} ชิ้น · {new Date(r.created_at).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                    {r.restore_stock && ' · คืนสต๊อก'}
                  </p>
                  {r.reason && <p className="mt-0.5 text-xs text-surface-400">{r.reason}</p>}
                </div>
                {canEdit && r.status === 'pending' && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => approve(r.id)} leftIcon={<Check className="h-3.5 w-3.5" />}>อนุมัติ</Button>
                    <Button size="sm" variant="danger" onClick={() => reject(r.id)} leftIcon={<X className="h-3.5 w-3.5" />}>ปฏิเสธ</Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {showModal && (
        <Modal
          open
          onClose={() => setShowModal(false)}
          title="บันทึกคืนสินค้า"
          footer={<><Button variant="tertiary" onClick={() => setShowModal(false)}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}
        >
          <div className="space-y-4">
            <div>
              <label className="label-mono">สินค้า</label>
              <select value={productId} onChange={(e) => setProductId(e.target.value)} className="input-field mt-1">
                <option value="">ไม่ระบุสินค้า</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label-mono">สาขา</label>
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="input-field mt-1">
                  <option value="">เลือกสาขา...</option>
                  {branches.filter((b) => b.is_active && !isBuddy(b)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label-mono">จำนวน</label>
                <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="input-field mt-1" min="1" />
              </div>
            </div>
            <div>
              <label className="label-mono">ยอดเงิน</label>
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field mt-1" placeholder="0.00" />
            </div>
            <div>
              <label className="label-mono">เหตุผล</label>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="input-field mt-1 resize-none" />
            </div>
            <label className="flex items-center gap-2 text-sm text-surface-600">
              <input type="checkbox" checked={restoreStock} onChange={(e) => setRestoreStock(e.target.checked)} className="h-4 w-4 rounded" />
              คืนสต๊อกอัตโนมัติ
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}
