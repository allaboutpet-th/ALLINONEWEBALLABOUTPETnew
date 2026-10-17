import { useState, useEffect, useCallback } from 'react';
import { CalendarDays, Plus, Video, Image, Radio, Film, FileText } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
import type { ContentPlan, ContentType, ContentPlanStatus } from '@/lib/types';
import { bangkokToday } from '@/lib/timezone';

export function ContentPlans() {
  const { activeBranch, access } = useAuth();
  const [plans, setPlans] = useState<ContentPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editPlan, setEditPlan] = useState<ContentPlan | null>(null);

  const canEdit = access.marketing === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('content_plans').select('*').order('publish_date', { ascending: false });
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setPlans(data as ContentPlan[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const statusTone = (s: ContentPlanStatus) =>
    s === 'published' ? 'success' : s === 'in_progress' ? 'info' : s === 'cancelled' ? 'error' : 'neutral';
  const statusLabel = (s: ContentPlanStatus) =>
    s === 'planned' ? 'วางแผน' : s === 'in_progress' ? 'กำลังทำ' : s === 'published' ? 'เผยแพร่แล้ว' : 'ยกเลิก';

  const contentTypeIcon = (t: ContentType) => {
    switch (t) {
      case 'video': return <Video className="h-4 w-4" />;
      case 'image': return <Image className="h-4 w-4" />;
      case 'live': return <Radio className="h-4 w-4" />;
      case 'reel': return <Film className="h-4 w-4" />;
      default: return <FileText className="h-4 w-4" />;
    }
  };
  const contentTypeLabel = (t: ContentType) =>
    t === 'video' ? 'วิดีโอ' : t === 'image' ? 'รูปภาพ' : t === 'live' ? 'ไลฟ์' : t === 'story' ? 'สตอรี่' : t === 'reel' ? 'รีล' : t === 'post' ? 'โพสต์' : 'อื่นๆ';

  const platformLabel = (p: string | null) => p ?? '—';

  return (
    <div className="space-y-6">
      {canEdit && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => { setEditPlan(null); setShowForm(true); }} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มแผนคอนเทนต์</Button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : plans.length === 0 ? (
        <Card><EmptyState icon={<CalendarDays className="h-8 w-8" />} title="ยังไม่มีแผนคอนเทนต์" /></Card>
      ) : (
        <div className="space-y-2">
          {plans.map((p) => (
            <Card key={p.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-pill bg-primary-50 text-primary-700">
                      {contentTypeIcon(p.content_type)}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-primary-900">{p.title}</p>
                      <p className="text-xs text-surface-400">
                        {contentTypeLabel(p.content_type)} · {platformLabel(p.platform)} · {new Date(p.publish_date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                      </p>
                      {p.note && <p className="mt-1 text-xs text-surface-500">{p.note}</p>}
                    </div>
                  </div>
                  <Badge tone={statusTone(p.status)} dot>{statusLabel(p.status)}</Badge>
                </div>
                {canEdit && (
                  <div className="mt-3">
                    <Button size="sm" variant="tertiary" onClick={() => { setEditPlan(p); setShowForm(true); }}>แก้ไข</Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {showForm && (
        <ContentPlanFormModal editPlan={editPlan} onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />
      )}
    </div>
  );
}

interface ContentPlanFormModalProps {
  editPlan: ContentPlan | null;
  onClose: () => void;
  onSaved: () => void;
}

function ContentPlanFormModal({ editPlan, onClose, onSaved }: ContentPlanFormModalProps) {
  const { activeBranch, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState(editPlan?.title ?? '');
  const [platform, setPlatform] = useState(editPlan?.platform ?? 'tiktok');
  const [contentType, setContentType] = useState<ContentType>(editPlan?.content_type ?? 'video');
  const [publishDate, setPublishDate] = useState(editPlan?.publish_date ?? bangkokToday());
  const [status, setStatus] = useState<ContentPlanStatus>(editPlan?.status ?? 'planned');
  const [note, setNote] = useState(editPlan?.note ?? '');

  const submit = async () => {
    if (!title) { setError('กรุณากรอกหัวข้อ'); return; }
    setSaving(true);
    setError('');
    try {
      const payload = {
        title,
        platform,
        content_type: contentType,
        publish_date: publishDate,
        status,
        note: note || null,
        branch_id: activeBranch?.id ?? null,
        created_by: user?.id,
      };
      if (editPlan) {
        const { error: updErr } = await supabase.from('content_plans').update(payload).eq('id', editPlan.id);
        if (updErr) throw updErr;
        await supabase.rpc('log_audit', {
          p_table_name: 'content_plans', p_record_id: editPlan.id, p_action: 'update',
          p_old_value: JSON.stringify(editPlan), p_new_value: JSON.stringify(payload),
        });
      } else {
        const { error: insErr } = await supabase.from('content_plans').insert(payload);
        if (insErr) throw insErr;
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title={editPlan ? 'แก้ไขแผนคอนเทนต์' : 'เพิ่มแผนคอนเทนต์'}
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div>
          <label className="label-mono">หัวข้อ *</label>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="input-field mt-1" />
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
              <option value="youtube">YouTube</option>
              <option value="other">อื่นๆ</option>
            </select>
          </div>
          <div>
            <label className="label-mono">ประเภท</label>
            <select value={contentType} onChange={(e) => setContentType(e.target.value as ContentType)} className="input-field mt-1">
              <option value="video">วิดีโอ</option>
              <option value="image">รูปภาพ</option>
              <option value="live">ไลฟ์</option>
              <option value="story">สตอรี่</option>
              <option value="reel">รีล</option>
              <option value="post">โพสต์</option>
              <option value="other">อื่นๆ</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">วันที่เผยแพร่</label>
            <input type="date" value={publishDate} onChange={(e) => setPublishDate(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">สถานะ</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as ContentPlanStatus)} className="input-field mt-1">
              <option value="planned">วางแผน</option>
              <option value="in_progress">กำลังทำ</option>
              <option value="published">เผยแพร่แล้ว</option>
              <option value="cancelled">ยกเลิก</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label-mono">หมายเหตุ</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} className="input-field mt-1" rows={2} />
        </div>
      </div>
    </Modal>
  );
}
