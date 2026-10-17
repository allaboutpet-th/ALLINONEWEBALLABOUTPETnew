import { useState, useEffect, useCallback, useMemo } from 'react';
import { Star, Plus, Star as StarIcon } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, StatCard, Button, EmptyState, Modal } from '@/components/ui';
import type { CSReview, CSReviewStatus } from '@/lib/types';
import { formatBangkokDate } from '@/lib/timezone';

const STATUS_FLOW: CSReviewStatus[] = ['new', 'responded', 'ignored'];
const STATUS_LABEL: Record<CSReviewStatus, string> = {
  new: 'ใหม่', responded: 'ตอบแล้ว', ignored: 'ไม่สนใจ',
};
const statusTone = (s: CSReviewStatus) =>
  s === 'responded' ? 'success' : s === 'ignored' ? 'neutral' : 'warning';

const platformLabel = (p: string | null) =>
  p === 'tiktok' ? 'TikTok' : p === 'shopee' ? 'Shopee' : p === 'lazada' ? 'Lazada' : p === 'line' ? 'LINE' : p === 'google' ? 'Google' : 'อื่นๆ';

export function Reviews() {
  const { activeBranch, access } = useAuth();
  const [reviews, setReviews] = useState<CSReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const canEdit = access.customer_service === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('cs_reviews').select('*').order('created_at', { ascending: false }).limit(100);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setReviews(data as CSReview[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    return reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  }, [reviews]);

  const updateStatus = async (item: CSReview, status: CSReviewStatus) => {
    await supabase.from('cs_reviews').update({ status }).eq('id', item.id);
    await supabase.rpc('log_audit', {
      p_table_name: 'cs_reviews', p_record_id: item.id, p_action: 'update',
      p_old_value: JSON.stringify(item), p_new_value: JSON.stringify({ status }),
    });
    load();
  };

  const toggleNegative = async (item: CSReview) => {
    await supabase.from('cs_reviews').update({ is_negative: !item.is_negative }).eq('id', item.id);
    load();
  };

  return (
    <div className="space-y-4">
      <StatCard label="คะแนนรีวิวเฉลี่ย" value={avgRating.toFixed(1)} icon={<Star className="h-5 w-5" />} animate />

      {canEdit && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มรีวิว</Button>
        </div>
      )}
      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : reviews.length === 0 ? (
        <Card><EmptyState icon={<Star className="h-8 w-8" />} title="ยังไม่มีรีวิว" /></Card>
      ) : (
        <div className="space-y-2">
          {reviews.map((r) => (
            <Card key={r.id} animate>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-primary-900">{r.customer_name ?? 'ไม่ระบุชื่อ'}</p>
                      {r.platform && <Badge tone="neutral">{platformLabel(r.platform)}</Badge>}
                      {r.is_negative && <Badge tone="error" dot>ลบ</Badge>}
                    </div>
                    <div className="mt-1 flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <StarIcon key={n} className={`h-3.5 w-3.5 ${n <= r.rating ? 'fill-accent-500 text-accent-500' : 'text-surface-200'}`} />
                      ))}
                    </div>
                    {r.comment && <p className="mt-1 text-xs text-surface-500">{r.comment}</p>}
                    <p className="mt-1 text-xs text-surface-400">{formatBangkokDate(r.created_at)}</p>
                  </div>
                  <Badge tone={statusTone(r.status)} dot>{STATUS_LABEL[r.status]}</Badge>
                </div>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {STATUS_FLOW.filter((s) => s !== r.status).map((s) => (
                      <Button key={s} size="sm" variant="tertiary" onClick={() => updateStatus(r, s)}>{STATUS_LABEL[s]}</Button>
                    ))}
                    <Button size="sm" variant="tertiary" onClick={() => toggleNegative(r)}>
                      {r.is_negative ? 'ยกเลิกการระบุว่าเป็นรีวิวลบ' : 'ระบุว่าเป็นรีวิวลบ'}
                    </Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      {showForm && <ReviewFormModal onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />}
    </div>
  );
}

interface ReviewFormModalProps {
  onClose: () => void;
  onSaved: () => void;
}

function ReviewFormModal({ onClose, onSaved }: ReviewFormModalProps) {
  const { activeBranch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [platform, setPlatform] = useState('google');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [isNegative, setIsNegative] = useState(false);

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const { error: insErr } = await supabase.from('cs_reviews').insert({
        customer_name: customerName || null, platform,
        rating, comment: comment || null, is_negative: isNegative,
        branch_id: activeBranch?.id ?? null,
      });
      if (insErr) throw insErr;
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title="เพิ่มรีวิว"
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">ชื่อลูกค้า</label>
            <input type="text" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">แพลตฟอร์ม</label>
            <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="input-field mt-1">
              <option value="google">Google</option>
              <option value="tiktok">TikTok</option>
              <option value="shopee">Shopee</option>
              <option value="lazada">Lazada</option>
              <option value="line">LINE</option>
              <option value="other">อื่นๆ</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label-mono">คะแนน</label>
          <div className="mt-1 flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => setRating(n)} type="button">
                <StarIcon className={`h-6 w-6 ${n <= rating ? 'fill-accent-500 text-accent-500' : 'text-surface-200'}`} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label-mono">ความคิดเห็น</label>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} className="input-field mt-1" rows={3} />
        </div>
        <label className="flex items-center gap-2 text-sm text-surface-600">
          <input type="checkbox" checked={isNegative} onChange={(e) => setIsNegative(e.target.checked)} className="rounded" />
          รีวิวเชิงลบ
        </label>
      </div>
    </Modal>
  );
}
