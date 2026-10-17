import { useState, useEffect, useCallback } from 'react';
import { Package, Plus, Check, X, Truck, CreditCard, ChevronDown, ChevronUp, Trash2, Edit, Phone, Mail, MapPin, FileText } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { NoAccess } from '@/components/NoAccess';
import { Card, CardBody, Badge, StatCard, Button, EmptyState, Modal } from '@/components/ui';
import type { PurchaseOrder, PurchaseOrderItem, Supplier } from '@/lib/types';
import { PurchaseOrderForm } from './components/PurchaseOrderForm';

type SectionKey = 'orders' | 'suppliers';

export function Purchasing() {
  const { access, activeBranch, branches, user } = useAuth();
  const [activeSection, setActiveSection] = useState<SectionKey>('orders');
  const [orders, setOrders] = useState<(PurchaseOrder & { supplier_name?: string; branch_name?: string; items?: PurchaseOrderItem[] })[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPOForm, setShowPOForm] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  // Receive modal state
  const [receiveModal, setReceiveModal] = useState<PurchaseOrder | null>(null);
  const [receiveItems, setReceiveItems] = useState<Record<string, number>>({});
  const [receiveNote, setReceiveNote] = useState('');

  // Pay modal state
  const [payModal, setPayModal] = useState<PurchaseOrder | null>(null);
  const [payAmount, setPayAmount] = useState('0');
  const [payStatus, setPayStatus] = useState<'unpaid' | 'partial' | 'paid' | 'overdue'>('unpaid');

  // Supplier modal state
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [editSupplier, setEditSupplier] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supBranchId, setSupBranchId] = useState(activeBranch?.id ?? '');
  const [supSaving, setSupSaving] = useState(false);

  const canEdit = access.purchasing === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('purchase_orders')
      .select('*, supplier:suppliers(name), branch:branches(name), items:purchase_order_items(*)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data: poData } = await q;
    if (poData) {
      setOrders(poData.map((d: Record<string, unknown>) => ({
        ...(d as unknown as PurchaseOrder),
        supplier_name: (d.supplier as { name?: string } | null)?.name,
        branch_name: (d.branch as { name?: string } | null)?.name,
        items: (d.items as PurchaseOrderItem[] | undefined) ?? [],
      })));
    }

    let sq = supabase.from('suppliers').select('*').order('name').limit(200);
    if (activeBranch) sq = sq.eq('branch_id', activeBranch.id);
    const { data: supData } = await sq;
    if (supData) setSuppliers(supData as Supplier[]);

    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (id: string, status: PurchaseOrder['status']) => {
    if (status === 'cancelled') {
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
    setReceiveNote('');
    setReceiveModal(po);
  };

  const submitReceive = async () => {
    if (!receiveModal || !receiveModal.items) return;
    const po = receiveModal;

    for (const item of po.items ?? []) {
      const recv = receiveItems[item.id] ?? 0;
      if (recv > 0) {
        await supabase.from('purchase_order_items')
          .update({ received_quantity: item.received_quantity + recv })
          .eq('id', item.id);

        if (item.product_id) {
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
              reason: `รับเข้าจาก PO ${po.po_number}${receiveNote ? ' — ' + receiveNote : ''}`,
              reference_type: 'purchase_order',
              reference_id: po.id,
              created_by: user?.id,
            });
          } else {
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
                reason: `รับเข้าจาก PO ${po.po_number}${receiveNote ? ' — ' + receiveNote : ''}`,
                reference_type: 'purchase_order',
                reference_id: po.id,
                created_by: user?.id,
              });
            }
          }
        }
      }
    }

    const poItems = po.items ?? [];
    const allReceived = poItems.every((item) => item.received_quantity + (receiveItems[item.id] ?? 0) >= item.quantity);
    const anyReceived = poItems.some((item) => (receiveItems[item.id] ?? 0) > 0);
    const newStatus = allReceived ? 'received' : anyReceived ? 'partial' : po.status;
    await supabase.from('purchase_orders').update({ status: newStatus }).eq('id', po.id);

    setReceiveModal(null);
    load();
  };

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

  // Supplier CRUD
  const openSupplierForm = (s: Supplier | null) => {
    setEditSupplier(s);
    setSupName(s?.name ?? '');
    setSupContact(s?.contact_name ?? '');
    setSupPhone(s?.phone ?? '');
    setSupEmail(s?.email ?? '');
    setSupAddress(s?.address ?? '');
    setSupBranchId(s?.branch_id ?? activeBranch?.id ?? '');
    setShowSupplierModal(true);
  };

  const submitSupplier = async () => {
    if (!supName) return;
    setSupSaving(true);
    if (editSupplier) {
      await supabase.from('suppliers').update({
        name: supName, contact_name: supContact || null, phone: supPhone || null,
        email: supEmail || null, address: supAddress || null, branch_id: supBranchId || null,
      }).eq('id', editSupplier.id);
    } else {
      await supabase.from('suppliers').insert({
        name: supName, contact_name: supContact || null, phone: supPhone || null,
        email: supEmail || null, address: supAddress || null, branch_id: supBranchId || null,
        is_active: true,
      });
    }
    setSupSaving(false);
    setShowSupplierModal(false);
    load();
  };

  const deleteSupplier = async (id: string) => {
    if (!confirm('ลบซัพพลายเออร์นี้?')) return;
    await supabase.from('suppliers').delete().eq('id', id);
    load();
  };

  if (access.purchasing === 'none') return <NoAccess moduleName="จัดซื้อ" />;

  const pendingCount = orders.filter((o) => o.status === 'pending').length;
  const receivedCount = orders.filter((o) => o.status === 'received').length;
  const totalValue = orders.reduce((s, o) => s + Number(o.total_amount), 0);
  const unpaidTotal = orders.filter((o) => (o.payment_status ?? 'unpaid') !== 'paid').reduce((s, o) => s + Number(o.total_amount) - Number(o.paid_amount || 0), 0);

  const statusTone = (s: string) =>
    s === 'received' ? 'success' : s === 'cancelled' ? 'error' : s === 'partial' ? 'warning' : s === 'sent' ? 'info' : 'neutral';
  const statusLabel = (s: string) =>
    s === 'pending' ? 'รอสั่ง' : s === 'sent' ? 'สั่งแล้ว' : s === 'partial' ? 'รับบางส่วน' : s === 'received' ? 'รับครบแล้ว' : 'ยกเลิก';
  const payTone = (s: string) =>
    s === 'paid' ? 'success' : s === 'partial' ? 'warning' : s === 'overdue' ? 'error' : 'neutral';
  const payLabel = (s: string) =>
    s === 'paid' ? 'จ่ายแล้ว' : s === 'partial' ? 'จ่ายบางส่วน' : s === 'overdue' ? 'เกินกำหนด' : 'ยังไม่จ่าย';
  const payMethodLabel = (m: string | null) =>
    m === 'cash' ? 'เงินสด' : m === 'transfer' ? 'โอน' : m === 'credit' ? 'เครดิต' : '—';

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">จัดซื้อ</p>
        <h2 className="section-heading">
          <span className="font-display">ระบบจัดซื้อ</span>
        </h2>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="PO ทั้งหมด" value={String(orders.length)} icon={<Package className="h-5 w-5" />} animate />
        <StatCard label="รอสั่ง" value={String(pendingCount)} icon={<FileText className="h-5 w-5" />} animate />
        <StatCard label="รับครบแล้ว" value={String(receivedCount)} icon={<Check className="h-5 w-5" />} animate />
        <StatCard label="ค้างชำระ" value={`฿${unpaidTotal.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} variant="dark" icon={<CreditCard className="h-5 w-5" />} animate />
      </div>

      {/* Section toggle */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-surface-100 pb-px">
        <button
          onClick={() => setActiveSection('orders')}
          className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            activeSection === 'orders' ? 'border-primary-900 text-primary-900' : 'border-transparent text-surface-500 hover:text-primary-700'
          }`}
        >
          <Package className="h-4 w-4" />
          ใบสั่งซื้อ
        </button>
        <button
          onClick={() => setActiveSection('suppliers')}
          className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            activeSection === 'suppliers' ? 'border-primary-900 text-primary-900' : 'border-transparent text-surface-500 hover:text-primary-700'
          }`}
        >
          <Truck className="h-4 w-4" />
          ซัพพลายเออร์
        </button>
      </div>

      {/* === Orders section === */}
      {activeSection === 'orders' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="label-mono">ใบสั่งซื้อทั้งหมด</p>
            {canEdit && <Button size="sm" onClick={() => setShowPOForm(true)} leftIcon={<Plus className="h-4 w-4" />}>สร้างใบสั่งซื้อ</Button>}
          </div>

          {loading ? (
            <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
          ) : orders.length === 0 ? (
            <Card><EmptyState icon={<Package className="h-8 w-8" />} title="ยังไม่มีใบสั่งซื้อ" description="กดปุ่ม 'สร้างใบสั่งซื้อ' เพื่อเริ่มต้น" /></Card>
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
                            {o.supplier_name ?? 'ไม่ระบุซัพพลายเออร์'} · {o.branch_name ?? '—'} · {new Date(o.created_at).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                          </p>
                          {o.expected_date && <p className="font-mono text-xs text-surface-400">กำหนดรับ: {o.expected_date}</p>}
                          {o.invoice_number && <p className="font-mono text-xs text-surface-400">ใบกำกับภาษี: {o.invoice_number}</p>}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-display text-lg text-primary-900">฿{Number(o.total_amount).toLocaleString('th-TH')}</span>
                        {o.items && o.items.length > 0 && (
                          <button onClick={() => setExpanded(expanded === o.id ? null : o.id)} className="flex items-center gap-1 rounded-pill bg-surface-soft px-3 py-1 text-xs text-surface-600 hover:bg-surface-100">
                            {o.items.length} รายการ
                            {expanded === o.id ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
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
                              <th className="pb-1 pr-3 text-right">สั่ง</th>
                              <th className="pb-1 pr-3 text-right">รับแล้ว</th>
                              <th className="pb-1 pr-3 text-right">ค้างรับ</th>
                              <th className="pb-1 pr-3 text-right">ราคา/หน่วย</th>
                              <th className="pb-1 pr-3 text-right">ส่วนลด</th>
                              <th className="pb-1 text-right">รวม</th>
                            </tr>
                          </thead>
                          <tbody>
                            {o.items.map((item) => {
                              const pending = item.quantity - item.received_quantity;
                              return (
                                <tr key={item.id} className="border-t border-surface-50">
                                  <td className="py-1.5 pr-3 text-primary-900">{item.name}{item.unit ? ` (${item.unit})` : ''}</td>
                                  <td className="py-1.5 pr-3 text-right font-mono text-xs">{item.quantity}</td>
                                  <td className="py-1.5 pr-3 text-right font-mono text-xs">
                                    <span className={item.received_quantity >= item.quantity ? 'text-success-600' : 'text-accent-600'}>
                                      {item.received_quantity}
                                    </span>
                                  </td>
                                  <td className="py-1.5 pr-3 text-right font-mono text-xs">
                                    {pending > 0 ? <span className="text-error-500">{pending}</span> : <span className="text-surface-300">0</span>}
                                  </td>
                                  <td className="py-1.5 pr-3 text-right font-mono text-xs">฿{Number(item.unit_price).toLocaleString('th-TH')}</td>
                                  <td className="py-1.5 pr-3 text-right font-mono text-xs text-success-600">{Number(item.discount || 0) > 0 ? `-฿${Number(item.discount).toLocaleString('th-TH')}` : '—'}</td>
                                  <td className="py-1.5 text-right font-mono text-xs">฿{Number(item.subtotal).toLocaleString('th-TH')}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        <div className="mt-2 flex flex-wrap justify-end gap-4 text-xs text-surface-500">
                          <span>ค่าขนส่ง: ฿{Number(o.shipping_cost || 0).toLocaleString('th-TH')}</span>
                          <span>ค่าอื่น: ฿{Number(o.other_cost || 0).toLocaleString('th-TH')}</span>
                          <span>VAT: ฿{Number(o.vat_amount || 0).toLocaleString('th-TH')}</span>
                          <span>ส่วนลดท้ายบิล: -฿{Number(o.discount_amount || 0).toLocaleString('th-TH')}</span>
                          <span className="font-medium text-primary-900">ยอดสุทธิ: ฿{Number(o.total_amount).toLocaleString('th-TH')}</span>
                        </div>
                        {o.bill_image_url && (
                          <div className="mt-2">
                            <a href={o.bill_image_url} target="_blank" rel="noopener noreferrer" className="inline-block">
                              <img src={o.bill_image_url} alt="บิล" className="h-20 w-20 rounded-card border border-surface-200 object-cover" referrerPolicy="no-referrer" />
                            </a>
                          </div>
                        )}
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
        </div>
      )}

      {/* === Suppliers section === */}
      {activeSection === 'suppliers' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="label-mono">ซัพพลายเออร์</p>
            {canEdit && <Button size="sm" onClick={() => openSupplierForm(null)} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มซัพพลายเออร์</Button>}
          </div>

          {loading ? (
            <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
          ) : suppliers.length === 0 ? (
            <Card><EmptyState icon={<Truck className="h-8 w-8" />} title="ยังไม่มีซัพพลายเออร์" /></Card>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {suppliers.map((s) => (
                <Card key={s.id} animate hover>
                  <CardBody>
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-medium text-primary-900">{s.name}</p>
                        {s.contact_name && <p className="text-xs text-surface-500">{s.contact_name}</p>}
                      </div>
                      <Badge tone={s.is_active ? 'success' : 'neutral'} dot>{s.is_active ? 'ใช้งาน' : 'ไม่ใช้งาน'}</Badge>
                    </div>
                    <div className="mt-2 space-y-1">
                      {s.phone && <p className="flex items-center gap-1.5 text-xs text-surface-500"><Phone className="h-3 w-3" />{s.phone}</p>}
                      {s.email && <p className="flex items-center gap-1.5 text-xs text-surface-500"><Mail className="h-3 w-3" />{s.email}</p>}
                      {s.address && <p className="flex items-center gap-1.5 text-xs text-surface-500"><MapPin className="h-3 w-3" />{s.address}</p>}
                    </div>
                    {canEdit && (
                      <div className="mt-3 flex gap-2">
                        <Button size="sm" variant="tertiary" onClick={() => openSupplierForm(s)} leftIcon={<Edit className="h-3 w-3" />}>แก้ไข</Button>
                        <button onClick={() => deleteSupplier(s.id)} className="rounded-pill p-2 text-surface-400 hover:bg-error-50 hover:text-error-600"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    )}
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* === PO Form Modal === */}
      {showPOForm && (
        <PurchaseOrderForm
          onClose={() => setShowPOForm(false)}
          onSaved={() => { setShowPOForm(false); load(); }}
        />
      )}

      {/* === Receive Modal === */}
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
            <p className="text-sm text-surface-500">ระบุจำนวนที่รับจริงสำหรับแต่ละรายการ สต๊อกจะถูกเพิ่มอัตโนมัติตามสาขาที่สั่ง</p>
            {receiveModal.items.map((item) => {
              const remaining = item.quantity - item.received_quantity;
              return (
                <div key={item.id} className="flex items-center justify-between rounded-card bg-surface-soft p-3">
                  <div>
                    <p className="text-sm text-primary-900">{item.name}</p>
                    <p className="font-mono text-xs text-surface-500">สั่ง {item.quantity} · รับแล้ว {item.received_quantity} · ค้างรับ {remaining}</p>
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
            <div>
              <label className="label-mono">หมายเหตุการรับ</label>
              <input type="text" value={receiveNote} onChange={(e) => setReceiveNote(e.target.value)} className="input-field mt-1 text-xs" placeholder="เช่น รับไม่ครบ ของเสีย ฯลฯ" />
            </div>
          </div>
        </Modal>
      )}

      {/* === Pay Modal === */}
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
              <div className="flex justify-between text-sm mt-1">
                <span className="text-surface-500">วิธีชำระ</span>
                <span className="font-mono text-surface-600">{payMethodLabel(payModal.payment_method ?? null)}</span>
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

      {/* === Supplier Modal === */}
      {showSupplierModal && (
        <Modal
          open
          onClose={() => setShowSupplierModal(false)}
          title={editSupplier ? 'แก้ไขซัพพลายเออร์' : 'เพิ่มซัพพลายเออร์'}
          footer={<><Button variant="tertiary" onClick={() => setShowSupplierModal(false)}>ยกเลิก</Button><Button onClick={submitSupplier} loading={supSaving}>บันทึก</Button></>}
        >
          <div className="space-y-4">
            <div>
              <label className="label-mono">ชื่อ *</label>
              <input type="text" value={supName} onChange={(e) => setSupName(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="label-mono">ผู้ติดต่อ</label>
              <input type="text" value={supContact} onChange={(e) => setSupContact(e.target.value)} className="input-field mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label-mono">โทร</label>
                <input type="text" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className="input-field mt-1" />
              </div>
              <div>
                <label className="label-mono">อีเมล</label>
                <input type="text" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className="input-field mt-1" />
              </div>
            </div>
            <div>
              <label className="label-mono">ที่อยู่</label>
              <textarea value={supAddress} onChange={(e) => setSupAddress(e.target.value)} rows={2} className="input-field mt-1 resize-none" />
            </div>
            <div>
              <label className="label-mono">สาขา</label>
              <select value={supBranchId} onChange={(e) => setSupBranchId(e.target.value)} className="input-field mt-1">
                <option value="">ไม่ระบุ</option>
                {branches.filter((b) => b.is_active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
