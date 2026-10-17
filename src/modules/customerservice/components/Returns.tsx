import { useState, useEffect, useCallback } from 'react';
import { RotateCcw, Plus } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
import type { CSReturn, CSReturnStatus, Product } from '@/lib/types';
import { formatBangkokDate } from '@/lib/timezone';

const STATUS_FLOW: CSReturnStatus[] = ['pending', 'reviewing', 'approved', 'refunded', 'rejected'];
const STATUS_LABEL: Record<CSReturnStatus, string> = {
  pending: 'รอดำเนินการ', reviewing: 'กำลังตรวจสอบ', approved: 'อนุมัติ', refunded: 'คืนเงินแล้ว', rejected: 'ปฏิเสธ',
};
const statusTone = (s: CSReturnStatus) =>
  s === 'refunded' || s === 'approved' ? 'success' : s === 'rejected' ? 'error' : s === 'reviewing' ? 'info' : 'warning';

const platformLabel = (p: string | null) =>
  p === 'tiktok' ? 'TikTok' : p === 'shopee' ? 'Shopee' : p === 'lazada' ? 'Lazada' : p === 'line' ? 'LINE' : p === 'storefront' ? 'หน้าร้าน' : 'อื่นๆ';

export function Returns() {
  const { activeBranch, access } = useAuth();
  const [returns, setReturns] = useState<CSReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const canEdit = access.customer_service === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('cs_returns').select('*').order('created_at', { ascending: false }).limit(100);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setReturns(data as CSReturn[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (item: CSReturn, status: CSReturnStatus) => {
    await supabase.from('cs_returns').update({ status }).eq('id', item.id);
    await supabase.rpc('log_audit', {
      p_table_name: 'cs_returns', p_record_id: item.id, p_action: 'update',
      p_old_value: JSON.stringify(item), p_new_value: JSON.stringify({ status }),
    });
    // When approved/refunded, restock the product
    if ((status === 'approved' || status === 'refunded') && item.product_id) {
      let lq = supabase.from('lots').select('id, quantity').eq('product_id', item.product_id).gt('quantity', 0).order('created_at', { ascending: true }).limit(1);
      if (activeBranch) lq = lq.eq('branch_id', activeBranch.id);
      const { data: lotData } = await lq;
      if (lotData && lotData.length > 0) {
        const lot = lotData[0] as { id: string; quantity: number };
        await supabase.from('lots').update({ quantity: lot.quantity + item.quantity }).eq('id', lot.id);
        await supabase.from('stock_movements').insert({
          product_id: item.product_id, lot_id: lot.id, branch_id: activeBranch!.id,
          movement_type: 'return', quantity: item.quantity, unit_cost: 0,
          reason: `คืนสินค้า CS - ${item.customer_name}`, reference_type: 'cs_return', reference_id: item.id,
        });
      }
    }
    load();
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>บันทึกคืนสินค้า</Button>
        </div>
      )}
      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : returns.length === 0 ? (
        <Card><EmptyState icon={<RotateCcw className="h-8 w-8" />} title="ยังไม่มีรายการคืนสินค้า" /></Card>
      ) : (
        <div className="space-y-2">
          {returns.map((r) => (
            <Card key={r.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-primary-900">{r.customer_name}</p>
                    <p className="text-xs text-surface-400">
                      {r.product_name ?? '—'} · จำนวน {r.quantity} · ฿{Number(r.amount).toLocaleString('th-TH', { maximumFractionDigits: 0 })}
                    </p>
                    {r.reason && <p className="mt-1 text-xs text-surface-500">เหตุผล: {r.reason}</p>}
                    <p className="mt-1 text-xs text-surface-400">{formatBangkokDate(r.created_at)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.platform && <Badge tone="neutral">{platformLabel(r.platform)}</Badge>}
                    <Badge tone={statusTone(r.status)} dot>{STATUS_LABEL[r.status]}</Badge>
                  </div>
                </div>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {STATUS_FLOW.filter((s) => s !== r.status).map((s) => (
                      <Button key={s} size="sm" variant="tertiary" onClick={() => updateStatus(r, s)}>{STATUS_LABEL[s]}</Button>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      {showForm && <ReturnFormModal onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />}
    </div>
  );
}

interface ReturnFormModalProps {
  onClose: () => void;
  onSaved: () => void;
}

function ReturnFormModal({ onClose, onSaved }: ReturnFormModalProps) {
  const { activeBranch, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [platform, setPlatform] = useState<string>('storefront');
  const [productId, setProductId] = useState('');
  const [amount, setAmount] = useState('0');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');

  useEffect(() => {
    let q = supabase.from('products').select('*').eq('status', 'active').order('name').limit(200);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    q.then(({ data }) => { if (data) setProducts(data as Product[]); });
  }, [activeBranch]);

  const submit = async () => {
    if (!customerName || !activeBranch) { setError('กรุณากรอกชื่อลูกค้า'); return; }
    setSaving(true);
    setError('');
    try {
      const product = products.find((p) => p.id === productId);
      const { error: insErr } = await supabase.from('cs_returns').insert({
        customer_name: customerName,
        customer_phone: customerPhone || null,
        platform,
        product_id: productId || null,
        product_name: product?.name ?? null,
        amount: parseFloat(amount) || 0,
        quantity: parseInt(quantity) || 1,
        reason: reason || null,
        branch_id: activeBranch.id,
        created_by: user?.id,
      });
      if (insErr) throw insErr;
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title="บันทึกคืนสินค้า"
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">ชื่อลูกค้า *</label>
            <input type="text" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">เบอร์โทร</label>
            <input type="text" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">แพลตฟอร์ม</label>
            <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="input-field mt-1">
              <option value="storefront">หน้าร้าน</option>
              <option value="tiktok">TikTok</option>
              <option value="shopee">Shopee</option>
              <option value="lazada">Lazada</option>
              <option value="line">LINE</option>
              <option value="other">อื่นๆ</option>
            </select>
          </div>
          <div>
            <label className="label-mono">สินค้า</label>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className="input-field mt-1">
              <option value="">เลือกสินค้า...</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">จำนวน</label>
            <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="input-field mt-1" min="1" />
          </div>
          <div>
            <label className="label-mono">จำนวนเงิน</label>
            <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
        <div>
          <label className="label-mono">เหตุผล</label>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} className="input-field mt-1" rows={2} />
        </div>
      </div>
    </Modal>
  );
}
