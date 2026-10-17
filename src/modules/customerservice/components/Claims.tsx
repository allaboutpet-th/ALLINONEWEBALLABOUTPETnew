import { useState, useEffect, useCallback } from 'react';
import { ShieldAlert, Plus } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
import type { CSClaim, CSClaimStatus, Product } from '@/lib/types';
import { formatBangkokDate } from '@/lib/timezone';

const STATUS_FLOW: CSClaimStatus[] = ['open', 'in_progress', 'resolved', 'rejected'];
const STATUS_LABEL: Record<CSClaimStatus, string> = {
  open: 'เปิด', in_progress: 'กำลังดำเนินการ', resolved: 'แก้ไขแล้ว', rejected: 'ปฏิเสธ',
};
const statusTone = (s: CSClaimStatus) =>
  s === 'resolved' ? 'success' : s === 'rejected' ? 'error' : s === 'in_progress' ? 'info' : 'warning';

const platformLabel = (p: string | null) =>
  p === 'tiktok' ? 'TikTok' : p === 'shopee' ? 'Shopee' : p === 'lazada' ? 'Lazada' : p === 'line' ? 'LINE' : p === 'storefront' ? 'หน้าร้าน' : 'อื่นๆ';

export function Claims() {
  const { activeBranch, access } = useAuth();
  const [claims, setClaims] = useState<CSClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const canEdit = access.customer_service === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('cs_claims').select('*').order('created_at', { ascending: false }).limit(100);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setClaims(data as CSClaim[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (item: CSClaim, status: CSClaimStatus) => {
    await supabase.from('cs_claims').update({ status }).eq('id', item.id);
    await supabase.rpc('log_audit', {
      p_table_name: 'cs_claims', p_record_id: item.id, p_action: 'update',
      p_old_value: JSON.stringify(item), p_new_value: JSON.stringify({ status }),
    });
    load();
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>บันทึก Claim</Button>
        </div>
      )}
      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : claims.length === 0 ? (
        <Card><EmptyState icon={<ShieldAlert className="h-8 w-8" />} title="ยังไม่มี Claims" /></Card>
      ) : (
        <div className="space-y-2">
          {claims.map((c) => (
            <Card key={c.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-primary-900">{c.customer_name}</p>
                    <p className="text-xs text-surface-400">{c.product_name ?? '—'}{c.platform ? ` · ${platformLabel(c.platform)}` : ''}</p>
                    {c.description && <p className="mt-1 text-xs text-surface-500">{c.description}</p>}
                    <p className="mt-1 text-xs text-surface-400">{formatBangkokDate(c.created_at)}</p>
                  </div>
                  <Badge tone={statusTone(c.status)} dot>{STATUS_LABEL[c.status]}</Badge>
                </div>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {STATUS_FLOW.filter((s) => s !== c.status).map((s) => (
                      <Button key={s} size="sm" variant="tertiary" onClick={() => updateStatus(c, s)}>{STATUS_LABEL[s]}</Button>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      {showForm && <ClaimFormModal onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />}
    </div>
  );
}

interface ClaimFormModalProps {
  onClose: () => void;
  onSaved: () => void;
}

function ClaimFormModal({ onClose, onSaved }: ClaimFormModalProps) {
  const { activeBranch, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [platform, setPlatform] = useState('storefront');
  const [productId, setProductId] = useState('');
  const [description, setDescription] = useState('');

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
      const { error: insErr } = await supabase.from('cs_claims').insert({
        customer_name: customerName, customer_phone: customerPhone || null, platform,
        product_id: productId || null, product_name: product?.name ?? null,
        description: description || null, branch_id: activeBranch.id, created_by: user?.id,
      });
      if (insErr) throw insErr;
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title="บันทึก Claim"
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
        <div>
          <label className="label-mono">รายละเอียดปัญหา</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="input-field mt-1" rows={3} />
        </div>
      </div>
    </Modal>
  );
}
