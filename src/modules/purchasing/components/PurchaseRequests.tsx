import { useState, useEffect, useCallback } from 'react';
import { FileText, Plus, Check, X, Package, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, StatCard, Button, EmptyState, Modal } from '@/components/ui';
import type { PurchaseRequest, PurchaseRequestItem, Supplier, Product } from '@/lib/types';
import { PurchaseRequestForm } from './PurchaseRequestForm';

export function PurchaseRequests() {
  const { activeBranch, access, user } = useAuth();
  const [requests, setRequests] = useState<(PurchaseRequest & { supplier_name?: string; branch_name?: string; items?: PurchaseRequestItem[] })[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const canEdit = access.purchasing === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('purchase_requests')
      .select('*, supplier:suppliers(name), branch:branches(name), items:purchase_request_items(*)')
      .order('created_at', { ascending: false })
      .limit(50);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) {
      setRequests(data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as PurchaseRequest),
        supplier_name: (d.supplier as { name?: string } | null)?.name,
        branch_name: (d.branch as { name?: string } | null)?.name,
        items: (d.items as PurchaseRequestItem[] | undefined) ?? [],
      })));
    }
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const approve = async (id: string) => {
    await supabase.from('purchase_requests').update({
      status: 'approved',
      approved_by: user?.id,
      approved_at: new Date().toISOString(),
    }).eq('id', id);
    load();
  };

  const reject = async (id: string) => {
    await supabase.from('purchase_requests').update({ status: 'rejected' }).eq('id', id);
    load();
  };

  const createPO = async (pr: PurchaseRequest & { items?: PurchaseRequestItem[] }) => {
    // Generate PO number
    const { data: poNum } = await supabase.rpc('generate_po_number');
    if (!poNum) return;

    const { data: po } = await supabase.from('purchase_orders').insert({
      po_number: poNum,
      source_pr_id: pr.id,
      supplier_id: pr.supplier_id,
      branch_id: pr.branch_id,
      expected_date: pr.expected_date,
      status: 'pending',
      total_amount: pr.total_amount,
      note: pr.note,
      created_by: user?.id,
    }).select('*').single();

    if (po && pr.items && pr.items.length > 0) {
      const poItems = pr.items.map((item) => ({
        purchase_order_id: (po as { id: string }).id,
        product_id: item.product_id,
        name: item.name,
        quantity: item.quantity,
        received_quantity: 0,
        unit_price: item.unit_price,
        subtotal: item.subtotal,
      }));
      await supabase.from('purchase_order_items').insert(poItems);
    }

    // Check if PR should be closed (all items converted to POs)
    // For simplicity, mark as closed after first PO creation
    await supabase.from('purchase_requests').update({ status: 'closed' }).eq('id', pr.id);
    load();
  };

  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const approvedCount = requests.filter((r) => r.status === 'approved').length;
  const totalValue = requests.reduce((s, r) => s + Number(r.total_amount), 0);

  const statusTone = (s: string) => s === 'approved' ? 'success' : s === 'rejected' ? 'error' : s === 'closed' ? 'neutral' : 'warning';
  const statusLabel = (s: string) => s === 'pending' ? 'รออนุมัติ' : s === 'approved' ? 'อนุมัติแล้ว' : s === 'rejected' ? 'ปฏิเสธ' : 'ปิดแล้ว';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="คำขอทั้งหมด" value={String(requests.length)} icon={<FileText className="h-5 w-5" />} animate />
        <StatCard label="รออนุมัติ" value={String(pendingCount)} icon={<FileText className="h-5 w-5" />} animate />
        <StatCard label="อนุมัติแล้ว" value={String(approvedCount)} icon={<Check className="h-5 w-5" />} animate />
        <StatCard label="มูลค่ารวม" value={`฿${totalValue.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} variant="dark" icon={<Package className="h-5 w-5" />} animate />
      </div>

      <div className="flex items-center justify-between">
        <p className="label-mono">คำขอจัดซื้อ</p>
        {canEdit && <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>สร้างคำขอ</Button>}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : requests.length === 0 ? (
        <Card><EmptyState icon={<FileText className="h-8 w-8" />} title="ยังไม่มีคำขอจัดซื้อ" /></Card>
      ) : (
        <div className="space-y-2">
          {requests.map((r) => (
            <Card key={r.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <Badge tone={statusTone(r.status)} dot>{statusLabel(r.status)}</Badge>
                    <div>
                      <p className="text-sm font-medium text-primary-900">{r.pr_number}</p>
                      <p className="font-mono text-xs text-surface-500">
                        {r.supplier_name ?? 'ไม่ระบุซัพพลายเออร์'} · {r.branch_name ?? '—'} · {new Date(r.created_at).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                      </p>
                      {r.expected_date && <p className="font-mono text-xs text-surface-400">คาดว่าจะได้รับ: {r.expected_date}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-display text-lg text-primary-900">฿{Number(r.total_amount).toLocaleString('th-TH')}</span>
                    {r.items && r.items.length > 0 && (
                      <button onClick={() => setExpanded(expanded === r.id ? null : r.id)} className="rounded-pill bg-surface-soft px-3 py-1 text-xs text-surface-600 hover:bg-surface-100">
                        {r.items.length} รายการ
                      </button>
                    )}
                  </div>
                </div>

                {expanded === r.id && r.items && r.items.length > 0 && (
                  <div className="mt-3 border-t border-surface-100 pt-3">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-surface-400">
                          <th className="pb-1 pr-3">สินค้า</th>
                          <th className="pb-1 pr-3">จำนวน</th>
                          <th className="pb-1 pr-3">ราคา/หน่วย</th>
                          <th className="pb-1">รวม</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.items.map((item) => (
                          <tr key={item.id} className="border-t border-surface-50">
                            <td className="py-1.5 pr-3 text-primary-900">{item.name}</td>
                            <td className="py-1.5 pr-3 font-mono text-xs">{item.quantity}</td>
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
                    {r.status === 'pending' && (
                      <>
                        <Button size="sm" onClick={() => approve(r.id)} leftIcon={<Check className="h-3.5 w-3.5" />}>อนุมัติ</Button>
                        <Button size="sm" variant="danger" onClick={() => reject(r.id)} leftIcon={<X className="h-3.5 w-3.5" />}>ปฏิเสธ</Button>
                      </>
                    )}
                    {r.status === 'approved' && (
                      <Button size="sm" variant="secondary" onClick={() => createPO(r)} leftIcon={<Package className="h-3.5 w-3.5" />}>สร้าง PO</Button>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {showForm && (
        <PurchaseRequestForm
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); load(); }}
        />
      )}
    </div>
  );
}
