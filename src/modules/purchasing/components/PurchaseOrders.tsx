import { useState, useEffect, useCallback } from 'react';
import { Package, ChevronDown, ChevronUp, Check, X, Truck, CreditCard } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, StatCard, Button, EmptyState, Modal } from '@/components/ui';
import type { PurchaseOrder, PurchaseOrderItem, Product } from '@/lib/types';

export function PurchaseOrders() {
  const { activeBranch, access, user } = useAuth();
  const [orders, setOrders] = useState<(PurchaseOrder & { supplier_name?: string; branch_name?: string; items?: PurchaseOrderItem[] })[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [receiveModal, setReceiveModal] = useState<PurchaseOrder | null>(null);
  const [receiveItems, setReceiveItems] = useState<Record<string, number>>({});
  const [payModal, setPayModal] = useState<PurchaseOrder | null>(null);
  const [payAmount, setPayAmount] = useState('0');
  const [payStatus, setPayStatus] = useState<'unpaid' | 'partial' | 'paid' | 'overdue'>('unpaid');

  const canEdit = access.purchasing === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('purchase_orders')
      .select('*, supplier:suppliers(name), branch:branches(name), items:purchase_order_items(*)')
      .order('created_at', { ascending: false })
      .limit(50);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) {
      setOrders(data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as PurchaseOrder),
        supplier_name: (d.supplier as { name?: string } | null)?.name,
        branch_name: (d.branch as { name?: string } | null)?.name,
        items: (d.items as PurchaseOrderItem[] | undefined) ?? [],
      })));
    }
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (id: string, status: PurchaseOrder['status']) => {
    if (status === 'cancelled') {
      // Revert PR status to approved if PO is cancelled
      const po = orders.find((o) => o.id === id);
      if (po?.source_pr_id) {
        await supabase.from('purchase_requests').update({ status: 'approved' }).eq('id', po.source_pr_id);
      }
    }
    await supabase.from('purchase_orders').update({ status }).eq('id', id);
    load();
  };

  const openReceiveModal = (po: PurchaseOrder & { items?: PurchaseOrderItem[] }) => {
    if (!po.items) return;
    const init: Record<string, number> = {};
    po.items.forEach((item) => {
      init[item.id] = item.quantity - item.received_quantity;
    });
    setReceiveItems(init);
    setReceiveModal(po);
  };

  const submitReceive = async () => {
    if (!receiveModal || !receiveModal.items) return;
    const po = receiveModal;

    // Update each item's received_quantity
    for (const item of po.items ?? []) {
      const recv = receiveItems[item.id] ?? 0;
      if (recv > 0) {
        await supabase.from('purchase_order_items')
          .update({ received_quantity: item.received_quantity + recv })
          .eq('id', item.id);

        // Create stock movement (receive) + update lot
        if (item.product_id) {
          // Find or create a lot for this product+branch
          const { data: existingLot } = await supabase.from('lots')
            .select('id, quantity')
            .eq('product_id', item.product_id)
            .eq('branch_id', po.branch_id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (existingLot) {
            const lot = existingLot as { id: string; quantity: number };
            await supabase.from('lots').update({ quantity: lot.quantity + recv }).eq('id', lot.id);
            await supabase.from('stock_movements').insert({
              product_id: item.product_id,
              lot_id: lot.id,
              branch_id: po.branch_id,
              movement_type: 'receive',
              quantity: recv,
              unit_cost: item.unit_price,
              reason: `รับเข้าจาก PO ${po.po_number}`,
              reference_type: 'purchase_order',
              reference_id: po.id,
              created_by: user?.id,
            });
          } else {
            // Create new lot
            const { data: newLot } = await supabase.from('lots').insert({
              product_id: item.product_id,
              branch_id: po.branch_id,
              lot_type: 'new',
              cost_price: item.unit_price,
              sell_price: 0,
              quantity: recv,
            }).select('id').single();

            if (newLot) {
              await supabase.from('stock_movements').insert({
                product_id: item.product_id,
                lot_id: (newLot as { id: string }).id,
                branch_id: po.branch_id,
                movement_type: 'receive',
                quantity: recv,
                unit_cost: item.unit_price,
                reason: `รับเข้าจาก PO ${po.po_number}`,
                reference_type: 'purchase_order',
                reference_id: po.id,
                created_by: user?.id,
              });
            }
          }
        }
      }
    }

    // Determine new PO status
    const poItems = po.items ?? [];
    const allReceived = poItems.every((item) => item.received_quantity + (receiveItems[item.id] ?? 0) >= item.quantity);
    const anyReceived = poItems.some((item) => (receiveItems[item.id] ?? 0) > 0);
    const newStatus = allReceived ? 'received' : anyReceived ? 'partial' : po.status;
    await supabase.from('purchase_orders').update({ status: newStatus }).eq('id', po.id);

    setReceiveModal(null);
    load();
  };

  const pendingCount = orders.filter((o) => o.status === 'pending').length;
  const receivedCount = orders.filter((o) => o.status === 'received').length;
  const totalValue = orders.reduce((s, o) => s + Number(o.total_amount), 0);
  const unpaidTotal = orders.filter((o) => (o.payment_status ?? 'unpaid') !== 'paid').reduce((s, o) => s + Number(o.total_amount) - Number(o.paid_amount || 0), 0);

  const openPayModal = (po: PurchaseOrder) => {
    setPayModal(po);
    setPayAmount(String(Number(po.total_amount) - Number(po.paid_amount || 0)));
    setPayStatus(po.payment_status ?? 'unpaid');
  };

  const submitPayment = async () => {
    if (!payModal) return;
    const amt = parseFloat(payAmount) || 0;
    const newPaid = Number(payModal.paid_amount || 0) + amt;
    const total = Number(payModal.total_amount);
    const newStatus = newPaid >= total ? 'paid' : newPaid > 0 ? 'partial' : payStatus;
    await supabase.from('purchase_orders').update({
      paid_amount: newPaid,
      payment_status: newStatus,
    }).eq('id', payModal.id);
    setPayModal(null);
    load();
  };

  const statusTone = (s: string) =>
    s === 'received' ? 'success' : s === 'cancelled' ? 'error' : s === 'partial' ? 'warning' : s === 'sent' ? 'info' : 'neutral';
  const statusLabel = (s: string) =>
    s === 'pending' ? 'รอดำเนินการ' : s === 'sent' ? 'ส่งแล้ว' : s === 'partial' ? 'รับบางส่วน' : s === 'received' ? 'รับครบแล้ว' : 'ยกเลิก';
  const payTone = (s: string) =>
    s === 'paid' ? 'success' : s === 'partial' ? 'warning' : s === 'overdue' ? 'error' : 'neutral';
  const payLabel = (s: string) =>
    s === 'paid' ? 'จ่ายแล้ว' : s === 'partial' ? 'จ่ายบางส่วน' : s === 'overdue' ? 'เกินกำหนด' : 'ยังไม่จ่าย';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="PO ทั้งหมด" value={String(orders.length)} icon={<Package className="h-5 w-5" />} animate />
        <StatCard label="รอดำเนินการ" value={String(pendingCount)} icon={<Package className="h-5 w-5" />} animate />
        <StatCard label="รับครบแล้ว" value={String(receivedCount)} icon={<Check className="h-5 w-5" />} animate />
        <StatCard label="ค้างชำระ" value={`฿${unpaidTotal.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} variant="dark" icon={<CreditCard className="h-5 w-5" />} animate />
      </div>

      <p className="label-mono">ใบสั่งซื้อ</p>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : orders.length === 0 ? (
        <Card><EmptyState icon={<Package className="h-8 w-8" />} title="ยังไม่มีใบสั่งซื้อ" description="สร้าง PO จากคำขอจัดซื้อที่อนุมัติแล้ว" /></Card>
      ) : (
        <div className="space-y-2">
          {orders.map((o) => (
            <Card key={o.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <Badge tone={statusTone(o.status)} dot>{statusLabel(o.status)}</Badge>
                    <Badge tone={payTone(o.payment_status ?? 'unpaid')} dot>{payLabel(o.payment_status ?? 'unpaid')}</Badge>
                    <div>
                      <p className="text-sm font-medium text-primary-900">{o.po_number}</p>
                      <p className="font-mono text-xs text-surface-500">
                        {o.supplier_name ?? 'ไม่ระบุ'} · {o.branch_name ?? '—'} · {new Date(o.created_at).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                      </p>
                      {o.source_pr_id && <p className="font-mono text-xs text-surface-400">จาก PR</p>}
                      {o.expected_date && <p className="font-mono text-xs text-surface-400">คาดว่าจะได้รับ: {o.expected_date}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-display text-lg text-primary-900">฿{Number(o.total_amount).toLocaleString('th-TH')}</span>
                    {o.items && o.items.length > 0 && (
                      <button onClick={() => setExpanded(expanded === o.id ? null : o.id)} className="rounded-pill bg-surface-soft px-3 py-1 text-xs text-surface-600 hover:bg-surface-100">
                        {o.items.length} รายการ
                      </button>
                    )}
                  </div>
                </div>

                {expanded === o.id && o.items && o.items.length > 0 && (
                  <div className="mt-3 border-t border-surface-100 pt-3">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-surface-400">
                          <th className="pb-1 pr-3">สินค้า</th>
                          <th className="pb-1 pr-3">สั่ง</th>
                          <th className="pb-1 pr-3">รับแล้ว</th>
                          <th className="pb-1 pr-3">ราคา/หน่วย</th>
                          <th className="pb-1">รวม</th>
                        </tr>
                      </thead>
                      <tbody>
                        {o.items.map((item) => (
                          <tr key={item.id} className="border-t border-surface-50">
                            <td className="py-1.5 pr-3 text-primary-900">{item.name}</td>
                            <td className="py-1.5 pr-3 font-mono text-xs">{item.quantity}</td>
                            <td className="py-1.5 pr-3 font-mono text-xs">
                              <span className={item.received_quantity >= item.quantity ? 'text-success-600' : 'text-accent-600'}>
                                {item.received_quantity}
                              </span>
                            </td>
                            <td className="py-1.5 pr-3 font-mono text-xs">฿{Number(item.unit_price).toLocaleString('th-TH')}</td>
                            <td className="py-1.5 font-mono text-xs">฿{Number(item.subtotal).toLocaleString('th-TH')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {o.status === 'pending' && (
                      <Button size="sm" variant="secondary" onClick={() => updateStatus(o.id, 'sent')} leftIcon={<Truck className="h-3.5 w-3.5" />}>ส่งคำสั่งซื้อ</Button>
                    )}
                    {(o.status === 'sent' || o.status === 'partial') && (
                      <Button size="sm" onClick={() => openReceiveModal(o)} leftIcon={<Check className="h-3.5 w-3.5" />}>รับสินค้า</Button>
                    )}
                    {o.status !== 'received' && o.status !== 'cancelled' && (
                      <Button size="sm" variant="danger" onClick={() => updateStatus(o.id, 'cancelled')} leftIcon={<X className="h-3.5 w-3.5" />}>ยกเลิก</Button>
                    )}
                    {(o.payment_status ?? 'unpaid') !== 'paid' && o.status !== 'cancelled' && (
                      <Button size="sm" variant="secondary" onClick={() => openPayModal(o)} leftIcon={<CreditCard className="h-3.5 w-3.5" />}>บันทึกการจ่าย</Button>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {receiveModal && receiveModal.items && (
        <Modal
          open
          onClose={() => setReceiveModal(null)}
          title={`รับสินค้า — ${receiveModal.po_number}`}
          size="lg"
          footer={
            <>
              <Button variant="tertiary" onClick={() => setReceiveModal(null)}>ยกเลิก</Button>
              <Button onClick={submitReceive}>ยืนยันรับสินค้า</Button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-surface-500">ระบุจำนวนที่รับจริงสำหรับแต่ละรายการ สต๊อกจะถูกเพิ่มอัตโนมัติ</p>
            {receiveModal.items.map((item) => {
              const remaining = item.quantity - item.received_quantity;
              return (
                <div key={item.id} className="flex items-center justify-between rounded-card bg-surface-soft p-3">
                  <div>
                    <p className="text-sm text-primary-900">{item.name}</p>
                    <p className="font-mono text-xs text-surface-500">สั่ง {item.quantity} · รับแล้ว {item.received_quantity} · เหลือ {remaining}</p>
                  </div>
                  <input
                    type="number"
                    value={receiveItems[item.id] ?? 0}
                    onChange={(e) => setReceiveItems({ ...receiveItems, [item.id]: parseInt(e.target.value) || 0 })}
                    className="input-field w-20 text-center text-xs"
                    min="0"
                    max={remaining}
                  />
                </div>
              );
            })}
          </div>
        </Modal>
      )}
      {payModal && (
        <Modal
          open
          onClose={() => setPayModal(null)}
          title={`บันทึกการจ่ายเงิน — ${payModal.po_number}`}
          size="md"
          footer={
            <>
              <Button variant="tertiary" onClick={() => setPayModal(null)}>ยกเลิก</Button>
              <Button onClick={submitPayment}>บันทึก</Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="rounded-card bg-surface-soft p-3">
              <div className="flex justify-between text-sm">
                <span className="text-surface-500">มูลค่ารวม</span>
                <span className="font-mono text-primary-900">฿{Number(payModal.total_amount).toLocaleString('th-TH')}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-surface-500">จ่ายแล้ว</span>
                <span className="font-mono text-success-600">฿{Number(payModal.paid_amount || 0).toLocaleString('th-TH')}</span>
              </div>
              <div className="flex justify-between text-sm border-t border-surface-100 mt-1 pt-1">
                <span className="text-surface-500">คงเหลือ</span>
                <span className="font-mono text-error-500">฿{(Number(payModal.total_amount) - Number(payModal.paid_amount || 0)).toLocaleString('th-TH')}</span>
              </div>
            </div>
            <div>
              <label className="label-mono">จำนวนที่จ่าย</label>
              <input type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="input-field mt-1" placeholder="0.00" />
            </div>
            <div>
              <label className="label-mono">สถานะการจ่าย</label>
              <select value={payStatus} onChange={(e) => setPayStatus(e.target.value as typeof payStatus)} className="input-field mt-1">
                <option value="unpaid">ยังไม่จ่าย</option>
                <option value="partial">จ่ายบางส่วน</option>
                <option value="paid">จ่ายครบ</option>
                <option value="overdue">เกินกำหนด</option>
              </select>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
