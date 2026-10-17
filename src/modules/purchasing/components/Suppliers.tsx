import { useState, useEffect, useCallback } from 'react';
import { Truck, Plus, Trash2, Edit, Phone, Mail, MapPin } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, StatCard, Modal } from '@/components/ui';
import type { Supplier } from '@/lib/types';

export function Suppliers() {
  const { activeBranch, branches, access } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editSupplier, setEditSupplier] = useState<Supplier | null>(null);
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [branchId, setBranchId] = useState(activeBranch?.id ?? '');
  const [saving, setSaving] = useState(false);

  const canEdit = access.purchasing === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('suppliers').select('*').order('name').limit(100);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setSuppliers(data as Supplier[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const openForm = (s: Supplier | null) => {
    setEditSupplier(s);
    setName(s?.name ?? '');
    setContactName(s?.contact_name ?? '');
    setPhone(s?.phone ?? '');
    setEmail(s?.email ?? '');
    setAddress(s?.address ?? '');
    setBranchId(s?.branch_id ?? activeBranch?.id ?? '');
    setShowModal(true);
  };

  const submit = async () => {
    if (!name) return;
    setSaving(true);
    if (editSupplier) {
      await supabase.from('suppliers').update({
        name, contact_name: contactName || null, phone: phone || null,
        email: email || null, address: address || null, branch_id: branchId || null,
      }).eq('id', editSupplier.id);
    } else {
      await supabase.from('suppliers').insert({
        name, contact_name: contactName || null, phone: phone || null,
        email: email || null, address: address || null, branch_id: branchId || null,
        is_active: true,
      });
    }
    setSaving(false);
    setShowModal(false);
    load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('ลบซัพพลายเออร์นี้?')) return;
    await supabase.from('suppliers').delete().eq('id', id);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard label="ซัพพลายเออร์ทั้งหมด" value={String(suppliers.length)} icon={<Truck className="h-5 w-5" />} animate />
        <StatCard label="ใช้งานอยู่" value={String(suppliers.filter((s) => s.is_active).length)} icon={<Truck className="h-5 w-5" />} variant="dark" animate />
      </div>

      <div className="flex items-center justify-between">
        <p className="label-mono">ซัพพลายเออร์</p>
        {canEdit && <Button size="sm" onClick={() => openForm(null)} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มซัพพลายเออร์</Button>}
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
                    <Button size="sm" variant="tertiary" onClick={() => openForm(s)} leftIcon={<Edit className="h-3 w-3" />}>แก้ไข</Button>
                    <button onClick={() => handleDelete(s.id)} className="rounded-pill p-2 text-surface-400 hover:bg-error-50 hover:text-error-600"><Trash2 className="h-3.5 w-3.5" /></button>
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
          title={editSupplier ? 'แก้ไขซัพพลายเออร์' : 'เพิ่มซัพพลายเออร์'}
          footer={<><Button variant="tertiary" onClick={() => setShowModal(false)}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}
        >
          <div className="space-y-4">
            <div>
              <label className="label-mono">ชื่อ *</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="label-mono">ผู้ติดต่อ</label>
              <input type="text" value={contactName} onChange={(e) => setContactName(e.target.value)} className="input-field mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label-mono">โทร</label>
                <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="input-field mt-1" />
              </div>
              <div>
                <label className="label-mono">อีเมล</label>
                <input type="text" value={email} onChange={(e) => setEmail(e.target.value)} className="input-field mt-1" />
              </div>
            </div>
            <div>
              <label className="label-mono">ที่อยู่</label>
              <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} className="input-field mt-1 resize-none" />
            </div>
            <div>
              <label className="label-mono">สาขา</label>
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="input-field mt-1">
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
