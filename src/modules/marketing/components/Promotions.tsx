import { useState, useEffect, useCallback, useMemo } from 'react';
import { Ticket, Plus, Power, Trash2, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, StatCard, Button, EmptyState, Modal } from '@/components/ui';
import type { Promotion, DiscountType } from '@/lib/types';
import { bangkokToday, formatBangkokDate } from '@/lib/timezone';

export function Promotions() {
  const { activeBranch, access } = useAuth();
  const [promos, setPromos] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editPromo, setEditPromo] = useState<Promotion | null>(null);

  const [search, setSearch] = useState('');

  const canEdit = access.marketing === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('promotions').select('*').order('created_at', { ascending: false });
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setPromos(data as Promotion[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const activeCount = useMemo(() => promos.filter((p) => p.is_active).length, [promos]);
  const totalBudget = useMemo(() => promos.reduce((s, p) => s + Number(p.revenue_generated), 0), [promos]);

  const toggleActive = async (promo: Promotion) => {
    await supabase.from('promotions').update({ is_active: !promo.is_active }).eq('id', promo.id);
    await supabase.rpc('log_audit', {
      p_table_name: 'promotions', p_record_id: promo.id, p_action: 'update',
      p_old_value: JSON.stringify(promo), p_new_value: JSON.stringify({ is_active: !promo.is_active }),
    });
    load();
  };

  const handleDelete = async (promo: Promotion) => {
    if (!confirm(`ลบโปรโมชัน "${promo.name}"?`)) return;
    await supabase.from('promotions').delete().eq('id', promo.id);
    await supabase.rpc('log_audit', {
      p_table_name: 'promotions', p_record_id: promo.id, p_action: 'delete',
      p_old_value: JSON.stringify(promo), p_new_value: null,
    });
    load();
  };

  const isExpired = (p: Promotion) => p.end_date && new Date(p.end_date) < new Date();

  const filtered = useMemo(() => {
    if (!search) return promos;
    const q = search.toLowerCase();
    return promos.filter((p) => p.name.toLowerCase().includes(q) || (p.code ?? '').toLowerCase().includes(q));
  }, [promos, search]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="โปรโมชันใช้งานอยู่" value={String(activeCount)} icon={<Ticket className="h-5 w-5" />} animate />
        <StatCard label="โปรโมชันทั้งหมด" value={String(promos.length)} icon={<Ticket className="h-5 w-5" />} animate />
        <StatCard label="ยอดขายจากโปร" value={`฿${totalBudget.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Ticket className="h-5 w-5" />} variant="dark" animate />
      </div>

      {canEdit && (
        <div className="flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาโปรโมชัน..." className="input-field pl-9 text-sm" />
          </div>
          <Button size="sm" onClick={() => { setEditPromo(null); setShowForm(true); }} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มโปรโมชัน</Button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Ticket className="h-8 w-8" />} title={search ? 'ไม่พบโปรโมชัน' : 'ยังไม่มีโปรโมชัน'} /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <Card key={p.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-primary-900">{p.name}</p>
                    {p.code && <p className="font-mono text-xs text-surface-400">โค้ด: {p.code}</p>}
                  </div>
                  {canEdit && (
                    <button onClick={() => toggleActive(p)} className={`rounded-pill p-2 transition ${p.is_active ? 'bg-success-50 text-success-600' : 'bg-surface-100 text-surface-400'}`}>
                      <Power className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Badge tone={p.discount_type === 'percent' ? 'primary' : 'info'}>
                    {p.discount_type === 'percent' ? `${p.discount_value}%` : `฿${Number(p.discount_value).toLocaleString('th-TH')}`}
                  </Badge>
                  {p.is_active ? <Badge tone="success" dot>เปิด</Badge> : <Badge tone="neutral" dot>ปิด</Badge>}
                  {isExpired(p) && <Badge tone="warning">หมดอายุ</Badge>}
                </div>
                <div className="mt-3 text-xs text-surface-500">
                  <p>{formatBangkokDate(p.start_date)} - {p.end_date ? formatBangkokDate(p.end_date) : 'ไม่กำหนด'}</p>
                  <p className="mt-1">ใช้แล้ว {p.usage_count} ครั้ง{p.usage_limit ? ` / ${p.usage_limit}` : ''}</p>
                  {Number(p.revenue_generated) > 0 && <p className="mt-1 text-primary-700">ยอดขาย: ฿{Number(p.revenue_generated).toLocaleString('th-TH', { maximumFractionDigits: 0 })}</p>}
                </div>
                {canEdit && (
                  <div className="mt-3 flex items-center gap-2">
                    <Button size="sm" variant="tertiary" onClick={() => { setEditPromo(p); setShowForm(true); }}>แก้ไข</Button>
                    <button onClick={() => handleDelete(p)} className="rounded-pill p-2 text-surface-400 hover:bg-error-50 hover:text-error-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {showForm && (
        <PromotionFormModal editPromo={editPromo} onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />
      )}
    </div>
  );
}

interface PromotionFormModalProps {
  editPromo: Promotion | null;
  onClose: () => void;
  onSaved: () => void;
}

function PromotionFormModal({ editPromo, onClose, onSaved }: PromotionFormModalProps) {
  const { activeBranch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(editPromo?.name ?? '');
  const [code, setCode] = useState(editPromo?.code ?? '');
  const [discountType, setDiscountType] = useState<DiscountType>(editPromo?.discount_type ?? 'percent');
  const [discountValue, setDiscountValue] = useState(String(editPromo?.discount_value ?? '10'));
  const [startDate, setStartDate] = useState(editPromo?.start_date ?? bangkokToday());
  const [endDate, setEndDate] = useState(editPromo?.end_date ?? '');
  const [usageLimit, setUsageLimit] = useState(editPromo?.usage_limit ? String(editPromo.usage_limit) : '');
  const [isActive, setIsActive] = useState(editPromo?.is_active ?? true);

  const submit = async () => {
    if (!name) { setError('กรุณากรอกชื่อ'); return; }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name,
        code: code || null,
        discount_type: discountType,
        discount_value: parseFloat(discountValue) || 0,
        start_date: startDate,
        end_date: endDate || null,
        usage_limit: usageLimit ? parseInt(usageLimit) : null,
        is_active: isActive,
        branch_id: activeBranch?.id ?? null,
      };
      if (editPromo) {
        const { error: updErr } = await supabase.from('promotions').update(payload).eq('id', editPromo.id);
        if (updErr) throw updErr;
        await supabase.rpc('log_audit', {
          p_table_name: 'promotions', p_record_id: editPromo.id, p_action: 'update',
          p_old_value: JSON.stringify(editPromo), p_new_value: JSON.stringify(payload),
        });
      } else {
        const { error: insErr } = await supabase.from('promotions').insert(payload);
        if (insErr) throw insErr;
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title={editPromo ? 'แก้ไขโปรโมชัน' : 'เพิ่มโปรโมชัน'}
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div>
          <label className="label-mono">ชื่อโปรโมชัน *</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" />
        </div>
        <div>
          <label className="label-mono">โค้ด</label>
          <input type="text" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="input-field mt-1 font-mono" placeholder="SUMMER10" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">ประเภทส่วนลด</label>
            <select value={discountType} onChange={(e) => setDiscountType(e.target.value as DiscountType)} className="input-field mt-1">
              <option value="percent">เปอร์เซ็นต์ (%)</option>
              <option value="fixed">คงที่ (฿)</option>
            </select>
          </div>
          <div>
            <label className="label-mono">ค่าส่วนลด</label>
            <input type="number" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">วันเริ่ม</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">วันสิ้นสุด</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">จำกัดการใช้</label>
            <input type="number" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} className="input-field mt-1" placeholder="ไม่จำกัด" />
          </div>
          <div>
            <label className="label-mono">สถานะ</label>
            <select value={isActive ? '1' : '0'} onChange={(e) => setIsActive(e.target.value === '1')} className="input-field mt-1">
              <option value="1">เปิดใช้งาน</option>
              <option value="0">ปิดใช้งาน</option>
            </select>
          </div>
        </div>
      </div>
    </Modal>
  );
}
