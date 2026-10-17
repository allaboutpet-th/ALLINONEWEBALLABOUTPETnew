import { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, Store, Trash2, Save, CheckCircle, XCircle, AlertTriangle, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
import { bangkokToday } from '@/lib/timezone';
import type {
  EvaluatedStore,
  EvaluationCriterion,
  EvaluationResultItem,
  StoreBrand,
  RecommendedStoreStatus,
  EvalSection,
} from '@/lib/types';

const BRAND_LABEL: Record<string, string> = { buddy: 'Buddy', allabout: 'All About', other: 'อื่นๆ' };
const PLATFORM_LABEL: Record<string, string> = {
  tiktok: 'TikTok', shopee: 'Shopee', lazada: 'Lazada', line: 'LINE', storefront: 'หน้าร้าน', other: 'อื่นๆ',
};

const STATUS_OPTIONS: { value: RecommendedStoreStatus; label: string; color: string; bg: string }[] = [
  { value: 'not_recommended', label: 'ไม่ผ่านร้านค้าแนะนำ', color: 'text-error-700', bg: 'bg-error-100' },
  { value: 'pending', label: 'รอแจ้งผลร้านค้าแนะนำ', color: 'text-accent-700', bg: 'bg-accent-100' },
  { value: 'recommended', label: 'ร้านค้าแนะนำ', color: 'text-success-700', bg: 'bg-success-100' },
];

function statusBadgeClass(status: RecommendedStoreStatus | null): string {
  const opt = STATUS_OPTIONS.find((o) => o.value === status);
  if (!opt) return 'bg-surface-100 text-surface-500';
  return `${opt.bg} ${opt.color}`;
}

function statusLabel(status: RecommendedStoreStatus | null): string {
  const opt = STATUS_OPTIONS.find((o) => o.value === status);
  return opt?.label ?? '—';
}

function parseNumeric(value: string): number | null {
  if (!value || value.trim() === '' || value.trim() === '-') return null;
  const cleaned = value.replace(/[^0-9.]/g, '');
  const n = parseFloat(cleaned);
  return isNaN(n) ? null : n;
}

function autoCheckPassed(
  currentValue: string,
  targetNumeric: number | null,
  comparison: string | null,
): boolean | null {
  if (targetNumeric === null || !comparison) return null;
  const current = parseNumeric(currentValue);
  if (current === null) return null;
  switch (comparison) {
    case 'lt': return current < targetNumeric;
    case 'lte': return current <= targetNumeric;
    case 'gt': return current > targetNumeric;
    case 'gte': return current >= targetNumeric;
    case 'eq': return current === targetNumeric;
    default: return null;
  }
}

export function NewEvaluation() {
  const { activeBranch, access, profile } = useAuth();
  const canEdit = access.store_evaluation === 'full';

  const [stores, setStores] = useState<EvaluatedStore[]>([]);
  const [showStoreForm, setShowStoreForm] = useState(false);
  const [selectedStore, setSelectedStore] = useState<EvaluatedStore | null>(null);
  const [evalDate, setEvalDate] = useState(bangkokToday());
  const [criteria, setCriteria] = useState<EvaluationCriterion[]>([]);
  const [currentValues, setCurrentValues] = useState<Record<string, string>>({});
  const [passChecks, setPassChecks] = useState<Record<string, boolean>>({});
  const [improvementNotes, setImprovementNotes] = useState<Record<string, string>>({});
  const [recommendedStatus, setRecommendedStatus] = useState<RecommendedStoreStatus>('pending');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadStores = useCallback(async () => {
    let q = supabase.from('evaluated_stores').select('*').eq('is_active', true).order('name');
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setStores(data as EvaluatedStore[]);
  }, [activeBranch]);

  useEffect(() => { loadStores(); }, [loadStores]);

  const loadCriteria = useCallback(async (platform: string) => {
    const { data } = await supabase
      .from('evaluation_criteria')
      .select('*')
      .eq('platform', platform)
      .eq('is_active', true)
      .order('section')
      .order('sort_order');
    if (data) {
      const crits = data as EvaluationCriterion[];
      setCriteria(crits);
      const initValues: Record<string, string> = {};
      const initChecks: Record<string, boolean> = {};
      const initNotes: Record<string, string> = {};
      crits.forEach((c) => {
        initValues[c.id] = '';
        initChecks[c.id] = true;
        initNotes[c.id] = '';
      });
      setCurrentValues(initValues);
      setPassChecks(initChecks);
      setImprovementNotes(initNotes);
    }
  }, []);

  const onStoreSelect = (store: EvaluatedStore) => {
    setSelectedStore(store);
    setSaveMsg(null);
    setRecommendedStatus('pending');
    loadCriteria(store.platform);
  };

  const healthCriteria = useMemo(() => criteria.filter((c) => c.section === 'health'), [criteria]);
  const recommendedCriteria = useMemo(() => criteria.filter((c) => c.section === 'recommended'), [criteria]);

  const results: EvaluationResultItem[] = useMemo(() => {
    return criteria.map((c) => ({
      criterion_id: c.id,
      criterion_name: c.criterion_name,
      target_value: c.target_value ?? '',
      current_value: currentValues[c.id] ?? '',
      is_passed: passChecks[c.id] ?? true,
      section: c.section ?? 'health',
      is_sub_item: c.is_sub_item,
      main_topic: c.main_topic,
      improvement_note: improvementNotes[c.id] || undefined,
    }));
  }, [criteria, currentValues, passChecks, improvementNotes]);

  const passCount = results.filter((r) => r.is_passed).length;
  const failCount = results.length - passCount;
  const isOverallPassed = failCount === 0;

  const failedItems = useMemo(() => results.filter((r) => !r.is_passed), [results]);

  const saveEvaluation = async () => {
    if (!selectedStore) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const { error } = await supabase.from('store_evaluations').insert({
        store_id: selectedStore.id,
        brand: selectedStore.brand,
        platform: selectedStore.platform,
        evaluation_date: evalDate,
        results: JSON.parse(JSON.stringify(results)),
        total_score: passCount,
        max_total: results.length,
        pass_rate: results.length > 0 ? (passCount / results.length) * 100 : 0,
        is_passed: isOverallPassed,
        recommended_store_status: recommendedStatus,
        branch_id: activeBranch?.id ?? null,
        created_by: profile?.id ?? null,
      });
      if (error) throw error;
      setSaveMsg({ ok: true, text: `บันทึกผลสำเร็จ — ${isOverallPassed ? 'ผ่าน' : 'ไม่ผ่าน'} (${passCount}/${results.length} เกณฑ์)` });
    } catch (e) {
      setSaveMsg({ ok: false, text: e instanceof Error ? e.message : 'เกิดข้อผิดพลาด' });
    }
    setSaving(false);
  };

  const deleteStore = async (store: EvaluatedStore) => {
    if (!confirm(`ลบร้าน "${store.name}"?`)) return;
    await supabase.from('evaluated_stores').update({ is_active: false }).eq('id', store.id);
    loadStores();
    if (selectedStore?.id === store.id) setSelectedStore(null);
  };

  const renderCriterionRow = (c: EvaluationCriterion) => {
    const currentValue = currentValues[c.id] ?? '';
    const userChecked = passChecks[c.id] ?? true;
    const autoResult = autoCheckPassed(currentValue, c.target_numeric, c.comparison);
    const mismatch = autoResult !== null && autoResult !== userChecked;

    return (
      <div
        key={c.id}
        className={`rounded-card border p-3 transition ${
          c.is_sub_item ? 'ml-6 border-surface-100 bg-surface-soft/50' : 'border-surface-200 bg-white'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {c.is_sub_item && <span className="text-surface-400 text-xs">—</span>}
              <p className={`text-sm ${c.is_sub_item ? 'text-surface-600' : 'font-medium text-primary-900'}`}>
                {c.criterion_name}
              </p>
            </div>
            {c.target_value && (
              <p className="mt-0.5 font-mono text-[10px] text-surface-400">
                เป้าหมาย: {c.target_value}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={currentValue}
              onChange={(e) => setCurrentValues({ ...currentValues, [c.id]: e.target.value })}
              disabled={!canEdit}
              placeholder="คะแนนรอบปัจจุบัน"
              className="w-28 rounded-pill border border-surface-200 bg-white px-2.5 py-1 text-center text-xs text-primary-900 placeholder:text-surface-300 focus:border-primary-400 focus:ring-1 focus:ring-primary-200 disabled:opacity-60"
            />
            <label className="flex items-center gap-1 text-xs text-surface-600 cursor-pointer">
              <input
                type="checkbox"
                checked={userChecked}
                onChange={(e) => setPassChecks({ ...passChecks, [c.id]: e.target.checked })}
                disabled={!canEdit}
                className="h-4 w-4 rounded border-surface-300 text-primary-600 focus:ring-primary-500"
              />
              ผ่านเกณฑ์
            </label>
          </div>
        </div>

        {mismatch && (
          <div className="mt-2 flex items-center gap-1.5 rounded-pill bg-accent-50 px-3 py-1.5 text-xs text-accent-700">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              {autoResult
                ? `⚠️ ตามค่าที่กรอก ควรจะ "ผ่านเกณฑ์" นะ ต้องการแก้ไขติ๊กหรือไม่?`
                : `⚠️ ตามค่าที่กรอก ควรจะ "ไม่ผ่านเกณฑ์" นะ`}
            </span>
          </div>
        )}
      </div>
    );
  };

  const groupByTopic = (items: EvaluationCriterion[]): [string, EvaluationCriterion[]][] => {
    const map = new Map<string, EvaluationCriterion[]>();
    items.forEach((c) => {
      const topic = c.main_topic ?? '';
      if (!map.has(topic)) map.set(topic, []);
      map.get(topic)!.push(c);
    });
    return Array.from(map.entries());
  };

  const renderColumn = (section: EvalSection, title: string, items: EvaluationCriterion[]) => {
    const sectionResults = results.filter((r) => r.section === section);
    const sectionPass = sectionResults.filter((r) => r.is_passed).length;
    const sectionFail = sectionResults.length - sectionPass;

    const topics = groupByTopic(items);

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-display text-base text-primary-900">{title}</h4>
          <Badge tone={sectionFail === 0 ? 'success' : 'error'}>
            ผ่าน {sectionPass} / ไม่ผ่าน {sectionFail}
          </Badge>
        </div>
        {topics.map(([topic, topicItems]) => (
          <div key={topic} className="space-y-2">
            {topic && (
              <p className="label-mono text-xs text-surface-500 border-b border-surface-100 pb-1">
                {topic}
              </p>
            )}
            {topicItems.map(renderCriterionRow)}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Store selection */}
      <Card animate>
        <CardBody>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-lg text-primary-900">เลือกร้านค้า</h3>
            {canEdit && (
              <Button size="sm" onClick={() => setShowStoreForm(true)} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มร้าน</Button>
            )}
          </div>
          {stores.length === 0 ? (
            <EmptyState icon={<Store className="h-8 w-8" />} title="ยังไม่มีร้านค้า" description="กดเพิ่มร้านเพื่อเริ่มประเมิน" />
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {stores.map((s) => (
                <div
                  key={s.id}
                  onClick={() => onStoreSelect(s)}
                  className={`cursor-pointer rounded-card border p-3 transition ${selectedStore?.id === s.id ? 'border-primary-600 bg-primary-50' : 'border-surface-200 hover:border-primary-300'}`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-primary-900 truncate">{s.name}</p>
                    {canEdit && (
                      <button onClick={(e) => { e.stopPropagation(); deleteStore(s); }} className="text-surface-400 hover:text-error-500">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="mt-1 flex gap-1">
                    <Badge tone="neutral">{BRAND_LABEL[s.brand]}</Badge>
                    <Badge tone="primary">{PLATFORM_LABEL[s.platform]}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Evaluation form */}
      {selectedStore && (
        <Card animate>
          <CardBody>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div>
                  <h3 className="font-display text-lg text-primary-900">{selectedStore.name}</h3>
                  <p className="text-xs text-surface-400">{BRAND_LABEL[selectedStore.brand]} · {PLATFORM_LABEL[selectedStore.platform]}</p>
                </div>
                <Badge className={statusBadgeClass(recommendedStatus)}>
                  {statusLabel(recommendedStatus)}
                </Badge>
              </div>
              <div className="flex items-center gap-3">
                <input type="date" value={evalDate} onChange={(e) => setEvalDate(e.target.value)} className="input-field w-40" />
                {canEdit && (
                  <Button onClick={saveEvaluation} loading={saving} leftIcon={<Save className="h-4 w-4" />}>บันทึกผล</Button>
                )}
              </div>
            </div>

            {/* Recommended store status selector */}
            <div className="mb-4 flex items-center gap-3 rounded-card border border-surface-200 p-3">
              <ShieldCheck className="h-5 w-5 text-primary-700 shrink-0" />
              <div className="flex-1">
                <p className="text-xs font-medium text-primary-900">สถานะร้านค้าแนะนำ</p>
                <p className="text-[10px] text-surface-400">เลือกสถานะโดยรวมของร้าน (แยกจากผลแต่ละตัวชี้วัด)</p>
              </div>
              <select
                value={recommendedStatus}
                onChange={(e) => setRecommendedStatus(e.target.value as RecommendedStoreStatus)}
                disabled={!canEdit}
                className="input-field w-52 text-sm"
              >
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>

            {saveMsg && (
              <div className={`mb-4 rounded-card p-3 text-sm ${saveMsg.ok ? 'bg-success-50 text-success-700' : 'bg-error-50 text-error-700'}`}>
                {saveMsg.text}
              </div>
            )}

            {/* Live summary */}
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-card bg-surface-soft p-3 text-center">
                <p className="label-mono">เกณฑ์ทั้งหมด</p>
                <p className="font-display text-2xl text-primary-900">{results.length}</p>
              </div>
              <div className="rounded-card bg-success-50 p-3 text-center">
                <p className="label-mono">ผ่าน</p>
                <p className="font-display text-2xl text-success-700">{passCount}</p>
              </div>
              <div className="rounded-card bg-error-50 p-3 text-center">
                <p className="label-mono">ไม่ผ่าน</p>
                <p className="font-display text-2xl text-error-700">{failCount}</p>
              </div>
              <div className={`rounded-card p-3 text-center ${isOverallPassed ? 'bg-success-100' : 'bg-error-100'}`}>
                <p className="label-mono">ผลรวม</p>
                <div className="flex items-center justify-center gap-1.5">
                  {isOverallPassed ? <CheckCircle className="h-6 w-6 text-success-700" /> : <XCircle className="h-6 w-6 text-error-700" />}
                  <p className={`font-display text-xl ${isOverallPassed ? 'text-success-700' : 'text-error-700'}`}>{isOverallPassed ? 'ผ่าน' : 'ไม่ผ่าน'}</p>
                </div>
              </div>
            </div>

            {/* Two-column criteria */}
            {criteria.length === 0 ? (
              <p className="text-sm text-surface-400">ไม่มีเกณฑ์สำหรับแพลตฟอร์มนี้</p>
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div>
                  {renderColumn('health', 'เกณฑ์การประเมินสุขภาพร้านค้า', healthCriteria)}
                </div>
                <div>
                  {renderColumn('recommended', 'เกณฑ์การประเมินสมัครร้านค้าแนะนำ', recommendedCriteria)}
                </div>
              </div>
            )}

            {/* Failed criteria summary table */}
            {failedItems.length > 0 && (
              <div className="mt-6 rounded-card border border-error-200 p-4">
                <h4 className="font-display text-base text-error-700 mb-3">สรุปรายงานตัวชี้วัดไม่ผ่านเกณฑ์</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-surface-200 text-left text-xs text-surface-500">
                        <th className="pb-2 pr-3 font-medium">ลำดับที่</th>
                        <th className="pb-2 pr-3 font-medium">หัวข้อ</th>
                        <th className="pb-2 pr-3 font-medium">ขาดอีก</th>
                        <th className="pb-2 font-medium">เสนอแนวทางปรับปรุงแก้ไข</th>
                      </tr>
                    </thead>
                    <tbody>
                      {failedItems.map((r, i) => {
                        const c = criteria.find((c) => c.id === r.criterion_id);
                        const current = parseNumeric(r.current_value);
                        const target = c?.target_numeric ?? null;
                        let gap = '';
                        if (current !== null && target !== null && c?.comparison) {
                          if (c.comparison === 'lt' || c.comparison === 'lte') gap = `${(current - target).toFixed(2)} ${c.unit ?? ''}`;
                          else if (c.comparison === 'gt' || c.comparison === 'gte') gap = `${(target - current).toFixed(2)} ${c.unit ?? ''}`;
                        }
                        return (
                          <tr key={r.criterion_id} className="border-b border-surface-100">
                            <td className="py-2 pr-3 text-surface-500">{i + 1}</td>
                            <td className="py-2 pr-3 text-primary-900">{r.criterion_name}</td>
                            <td className="py-2 pr-3 text-error-700 font-mono text-xs">{gap || '—'}</td>
                            <td className="py-2">
                              <input
                                type="text"
                                value={improvementNotes[r.criterion_id] ?? ''}
                                onChange={(e) => setImprovementNotes({ ...improvementNotes, [r.criterion_id]: e.target.value })}
                                disabled={!canEdit}
                                placeholder="แนวทางแก้ไข..."
                                className="w-full rounded-pill border border-surface-200 bg-white px-2.5 py-1 text-xs text-surface-700 placeholder:text-surface-300 focus:border-primary-400 focus:ring-1 focus:ring-primary-200 disabled:opacity-60"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {showStoreForm && <StoreFormModal onClose={() => setShowStoreForm(false)} onSaved={() => { setShowStoreForm(false); loadStores(); }} />}
    </div>
  );
}

interface StoreFormModalProps {
  onClose: () => void;
  onSaved: () => void;
}

function StoreFormModal({ onClose, onSaved }: StoreFormModalProps) {
  const { activeBranch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState<StoreBrand>('buddy');
  const [platform, setPlatform] = useState('shopee');

  const submit = async () => {
    if (!name) { setError('กรุณากรอกชื่อร้าน'); return; }
    setSaving(true);
    setError('');
    try {
      const { error: insErr } = await supabase.from('evaluated_stores').insert({
        name, brand, platform, is_active: true,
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
    <Modal open onClose={onClose} title="เพิ่มร้านค้า"
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div>
          <label className="label-mono">ชื่อร้าน *</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">แบรนด์</label>
            <select value={brand} onChange={(e) => setBrand(e.target.value as StoreBrand)} className="input-field mt-1">
              <option value="buddy">Buddy</option>
              <option value="allabout">All About</option>
              <option value="other">อื่นๆ</option>
            </select>
          </div>
          <div>
            <label className="label-mono">แพลตฟอร์ม</label>
            <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="input-field mt-1">
              <option value="shopee">Shopee</option>
              <option value="tiktok">TikTok</option>
              <option value="lazada">Lazada</option>
              <option value="line">LINE</option>
              <option value="storefront">หน้าร้าน</option>
              <option value="other">อื่นๆ</option>
            </select>
          </div>
        </div>
      </div>
    </Modal>
  );
}
