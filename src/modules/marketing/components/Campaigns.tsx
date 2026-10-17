import { useState, useEffect, useCallback, useMemo } from 'react';
import { Rocket, Plus, TrendingUp } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, StatCard, Button, EmptyState, Modal, ProgressBar } from '@/components/ui';
import type { Campaign, CampaignStatus } from '@/lib/types';
import { bangkokToday, formatBangkokDate } from '@/lib/timezone';

export function Campaigns() {
  const { activeBranch, access } = useAuth();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editCampaign, setEditCampaign] = useState<Campaign | null>(null);

  const canEdit = access.marketing === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('campaigns').select('*').order('created_at', { ascending: false });
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setCampaigns(data as Campaign[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const totalBudget = useMemo(() => campaigns.reduce((s, c) => s + Number(c.budget), 0), [campaigns]);
  const totalSpend = useMemo(() => campaigns.reduce((s, c) => s + Number(c.spend), 0), [campaigns]);
  const totalRevenue = useMemo(() => campaigns.reduce((s, c) => s + Number(c.revenue), 0), [campaigns]);
  const roi = totalSpend > 0 ? ((totalRevenue - totalSpend) / totalSpend * 100) : 0;

  const statusTone = (s: CampaignStatus) =>
    s === 'active' ? 'success' : s === 'paused' ? 'warning' : s === 'ended' ? 'neutral' : 'error';
  const statusLabel = (s: CampaignStatus) =>
    s === 'active' ? 'กำลังทำ' : s === 'paused' ? 'หยุดชั่วคราว' : s === 'ended' ? 'จบแล้ว' : 'ยกเลิก';

  const platformLabel = (p: string | null) => p ?? '—';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="งบรวม" value={`฿${totalBudget.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Rocket className="h-5 w-5" />} animate />
        <StatCard label="ยอดใช้จ่ายรวม" value={`฿${totalSpend.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Rocket className="h-5 w-5" />} animate />
        <StatCard label="ยอดขายรวม" value={`฿${totalRevenue.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<TrendingUp className="h-5 w-5" />} animate />
        <StatCard label="ROI รวม" value={`${roi.toFixed(1)}%`} icon={<TrendingUp className="h-5 w-5" />} variant="dark" animate />
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => { setEditCampaign(null); setShowForm(true); }} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มแคมเปญ</Button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : campaigns.length === 0 ? (
        <Card><EmptyState icon={<Rocket className="h-8 w-8" />} title="ยังไม่มีแคมเปญ" /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {campaigns.map((c) => {
            const spendPct = Number(c.budget) > 0 ? Math.min(100, (Number(c.spend) / Number(c.budget)) * 100) : 0;
            const campROI = Number(c.spend) > 0 ? ((Number(c.revenue) - Number(c.spend)) / Number(c.spend) * 100) : 0;
            return (
              <Card key={c.id} animate>
                <CardBody>
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-sm font-medium text-primary-900">{c.name}</p>
                      <p className="text-xs text-surface-400">{platformLabel(c.platform)} · {formatBangkokDate(c.start_date)} - {c.end_date ? formatBangkokDate(c.end_date) : 'ไม่กำหนด'}</p>
                    </div>
                    <Badge tone={statusTone(c.status)} dot>{statusLabel(c.status)}</Badge>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div className="flex justify-between text-xs text-surface-500">
                      <span>งบ: ฿{Number(c.budget).toLocaleString('th-TH', { maximumFractionDigits: 0 })}</span>
                      <span>ใช้: ฿{Number(c.spend).toLocaleString('th-TH', { maximumFractionDigits: 0 })}</span>
                    </div>
                    <ProgressBar value={spendPct} tone={spendPct > 90 ? 'error' : 'primary'} />
                    <div className="flex justify-between text-xs">
                      <span className="text-surface-500">ยอดขาย: ฿{Number(c.revenue).toLocaleString('th-TH', { maximumFractionDigits: 0 })}</span>
                      <span className={campROI >= 0 ? 'text-success-600' : 'text-error-600'}>ROI: {campROI.toFixed(1)}%</span>
                    </div>
                  </div>

                  {canEdit && (
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" variant="tertiary" onClick={() => { setEditCampaign(c); setShowForm(true); }}>แก้ไข</Button>
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {showForm && (
        <CampaignFormModal editCampaign={editCampaign} onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />
      )}
    </div>
  );
}

interface CampaignFormModalProps {
  editCampaign: Campaign | null;
  onClose: () => void;
  onSaved: () => void;
}

function CampaignFormModal({ editCampaign, onClose, onSaved }: CampaignFormModalProps) {
  const { activeBranch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(editCampaign?.name ?? '');
  const [platform, setPlatform] = useState(editCampaign?.platform ?? 'tiktok');
  const [budget, setBudget] = useState(String(editCampaign?.budget ?? '0'));
  const [spend, setSpend] = useState(String(editCampaign?.spend ?? '0'));
  const [revenue, setRevenue] = useState(String(editCampaign?.revenue ?? '0'));
  const [startDate, setStartDate] = useState(editCampaign?.start_date ?? bangkokToday());
  const [endDate, setEndDate] = useState(editCampaign?.end_date ?? '');
  const [status, setStatus] = useState<CampaignStatus>(editCampaign?.status ?? 'active');
  const [note, setNote] = useState(editCampaign?.note ?? '');
  const [contentDetail, setContentDetail] = useState(editCampaign?.content_detail ?? '');
  const [responseResult, setResponseResult] = useState(editCampaign?.response_result ?? '');

  const submit = async () => {
    if (!name) { setError('กรุณากรอกชื่อ'); return; }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name,
        platform,
        budget: parseFloat(budget) || 0,
        spend: parseFloat(spend) || 0,
        revenue: parseFloat(revenue) || 0,
        start_date: startDate,
        end_date: endDate || null,
        status,
        note: note || null,
        content_detail: contentDetail || null,
        response_result: responseResult || null,
        branch_id: activeBranch?.id ?? null,
      };
      if (editCampaign) {
        const { error: updErr } = await supabase.from('campaigns').update(payload).eq('id', editCampaign.id);
        if (updErr) throw updErr;
        await supabase.rpc('log_audit', {
          p_table_name: 'campaigns', p_record_id: editCampaign.id, p_action: 'update',
          p_old_value: JSON.stringify(editCampaign), p_new_value: JSON.stringify(payload),
        });
      } else {
        const { error: insErr } = await supabase.from('campaigns').insert(payload);
        if (insErr) throw insErr;
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title={editCampaign ? 'แก้ไขแคมเปญ' : 'เพิ่มแคมเปญ'}
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div>
          <label className="label-mono">ชื่อแคมเปญ *</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">แพลตฟอร์ม</label>
            <select value={platform ?? ''} onChange={(e) => setPlatform(e.target.value)} className="input-field mt-1">
              <option value="tiktok">TikTok</option>
              <option value="shopee">Shopee</option>
              <option value="lazada">Lazada</option>
              <option value="line">LINE</option>
              <option value="facebook">Facebook</option>
              <option value="instagram">Instagram</option>
              <option value="other">อื่นๆ</option>
            </select>
          </div>
          <div>
            <label className="label-mono">งบ</label>
            <input type="number" value={budget} onChange={(e) => setBudget(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">ยอดใช้จ่าย</label>
            <input type="number" value={spend} onChange={(e) => setSpend(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">ยอดขาย</label>
            <input type="number" value={revenue} onChange={(e) => setRevenue(e.target.value)} className="input-field mt-1" />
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
        <div>
          <label className="label-mono">สถานะ</label>
          <select value={status} onChange={(e) => setStatus(e.target.value as CampaignStatus)} className="input-field mt-1">
            <option value="active">กำลังทำ</option>
            <option value="paused">หยุดชั่วคราว</option>
            <option value="ended">จบแล้ว</option>
            <option value="cancelled">ยกเลิก</option>
          </select>
        </div>
        <div>
          <label className="label-mono">หมายเหตุ</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} className="input-field mt-1" rows={2} />
        </div>
        <div>
          <label className="label-mono">รายละเอียดเนื้อหา/โปรโมท</label>
          <textarea value={contentDetail} onChange={(e) => setContentDetail(e.target.value)} className="input-field mt-1" rows={3} placeholder="เนื้อหาที่ใช้โปรโมท คอนเทนต์ ข้อความโฆษณา..." />
        </div>
        <div>
          <label className="label-mono">ผลตอบรับ</label>
          <textarea value={responseResult} onChange={(e) => setResponseResult(e.target.value)} className="input-field mt-1" rows={2} placeholder="ยอดวิว ยอดคลิก ยอดแชร์ ผลลัพธ์..." />
        </div>
      </div>
    </Modal>
  );
}
