import { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, X, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { EmptyState, Pagination, LoadingState } from '@/components/ui';
import { BottomSheetSelect } from '@/components/ui/BottomSheetSelect';
import { useOptionList } from '@/hooks/useOptionList';
import { useDebounce } from '@/hooks/useDebounce';
import type { ProblemCase } from '../types';
import { LEGEND_COLORS, STATUS_BADGE_STYLES } from '../types';

const COLOR_KEYS = Object.keys(LEGEND_COLORS);

const DEFAULT_LEGEND: { color: string; meaning: string }[] = [
  { color: 'แดง', meaning: 'เคสเร่งด่วน ส่งผิด และอื่นๆ ที่ต้องรีบประสานงานลูกค้า — ดำเนินการเคลมสินค้า' },
  { color: 'ชมพู', meaning: 'จัดส่งไม่สำเร็จเนื่องจากลูกค้า ติดต่อไม่ได้ ไม่รับสาย ข้อมูลผิด รอสินค้ากลับร้าน' },
  { color: 'ม่วง', meaning: 'จัดส่งไม่สำเร็จเนื่องจากขนส่ง ปัญหาทางโลจิสติกส์ รอสินค้ากลับร้าน' },
  { color: 'ส้ม', meaning: 'ลูกค้ายกเลิก สินค้ายังอยู่ในร้าน' },
  { color: 'เหลือง', meaning: 'เคสลูกค้าติดตามสถานะ สอบถามข้อมูล รอคำตอบ' },
  { color: 'เทา', meaning: 'เคสเก่า ปิดเคสแล้ว ได้รับการแก้ไขแล้ว' },
  { color: 'ฟ้า', meaning: 'ปิดเคสแล้ว' },
];

function EditableCell({
  value, onChange, type = 'text', className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'number' | 'date' | 'textarea';
  className?: string;
}) {
  const baseClass = 'w-full bg-transparent px-2 py-1.5 text-sm text-surface-700 dark:text-surface-300 focus:bg-surface-50 dark:focus:bg-surface-800 rounded transition outline-none';

  if (type === 'textarea') {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        className={`${baseClass} resize-none ${className}`}
      />
    );
  }

  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${baseClass} ${className}`}
    />
  );
}

export function ProblemCasesTab() {
  const { activeBranch, user, access } = useAuth();
  const { options: platformOptions } = useOptionList('platforms');
  const { options: carrierOptions } = useOptionList('carriers');
  const { options: actionOptions } = useOptionList('action_options');
  const { options: conditionOptions } = useOptionList('condition_options');
  const { options: evidenceOptions } = useOptionList('evidence_options');
  const { options: claimInfoOptions } = useOptionList('claim_info_options');
  const { options: claimStatusOptions } = useOptionList('claim_status_options');

  const [cases, setCases] = useState<ProblemCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [legend, setLegend] = useState(DEFAULT_LEGEND);
  const [storeLabel, setStoreLabel] = useState('allaboutpet Fashion Island');
  const [editingLegend, setEditingLegend] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  const canManage = access.order_center === 'full';

  const loadCases = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('oc_problem_cases').select('*').order('case_date', { ascending: false });
    setCases((data as ProblemCase[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { void loadCases(); }, [loadCases]);

  useEffect(() => { setCurrentPage(1); }, [debouncedSearch, statusFilter]);

  const updateCase = async (id: string, field: keyof ProblemCase, value: string | number) => {
    setCases((prev) => prev.map((c) => c.id === id ? { ...c, [field]: value } : c));
    await supabase.from('oc_problem_cases').update({ [field]: value }).eq('id', id);
  };

  const addCase = async () => {
    const { data } = await supabase.from('oc_problem_cases').insert({
      branch_id: activeBranch?.id ?? null,
      case_date: new Date().toISOString().split('T')[0],
      platform: 'Shopee',
      store_name: '',
      carrier: '',
      order_number: '',
      request_type: '',
      request_type_color: 'เหลือง',
      product_name: '',
      quantity: 0,
      case_detail: '',
      damage_amount: 0,
      action_taken: '',
      product_condition: '',
      claim_evidence: '',
      claim_info_status: '',
      claim_status: '',
      return_address: '',
      created_by: user?.id ?? null,
    }).select().single();
    if (data) setCases((prev) => [data as ProblemCase, ...prev]);
  };

  const deleteCase = async (id: string) => {
    setCases((prev) => prev.filter((c) => c.id !== id));
    await supabase.from('oc_problem_cases').delete().eq('id', id);
  };

  const filtered = useMemo(() => cases.filter((c) => {
    if (statusFilter && c.claim_status !== statusFilter) return false;
    if (debouncedSearch) {
      const s = debouncedSearch.toLowerCase();
      return c.order_number.toLowerCase().includes(s)
        || c.store_name.toLowerCase().includes(s)
        || c.product_name.toLowerCase().includes(s)
        || c.case_detail.toLowerCase().includes(s);
    }
    return true;
  }), [cases, statusFilter, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <input
          value={storeLabel}
          onChange={(e) => setStoreLabel(e.target.value)}
          className="border-b-2 border-primary-900 bg-transparent text-lg font-semibold text-primary-900 outline-none dark:text-primary-50"
        />
        <button
          onClick={() => setEditingLegend(!editingLegend)}
          className="rounded-lg bg-surface-100 px-3 py-1.5 text-sm text-surface-600 hover:bg-surface-200 dark:bg-surface-800 dark:text-surface-400"
        >
          {editingLegend ? 'ปิดตารางสี' : 'แก้ไขตารางสี'}
        </button>
      </div>

      {editingLegend && (
        <div className="rounded-xl border border-surface-200 bg-white p-4 dark:border-surface-700 dark:bg-surface-900">
          <h3 className="mb-3 text-sm font-semibold text-surface-700 dark:text-surface-300">ตารางสีสถานะ (Legend)</h3>
          <div className="space-y-2">
            {legend.map((row, i) => (
              <div key={i} className="flex items-center gap-3">
                <select
                  value={row.color}
                  onChange={(e) => setLegend(prev => prev.map((r, j) => j === i ? { ...r, color: e.target.value } : r))}
                  className="w-24 rounded-lg border border-surface-200 px-2 py-1 text-sm dark:border-surface-700 dark:bg-surface-800"
                >
                  {COLOR_KEYS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <span className={`h-6 w-6 rounded ${LEGEND_COLORS[row.color]?.bg ?? 'bg-surface-200'}`} />
                <input
                  value={row.meaning}
                  onChange={(e) => setLegend(prev => prev.map((r, j) => j === i ? { ...r, meaning: e.target.value } : r))}
                  className="flex-1 rounded-lg border border-surface-200 px-2 py-1 text-sm dark:border-surface-700 dark:bg-surface-800"
                />
                <button onClick={() => setLegend(prev => prev.filter((_, j) => j !== i))} className="text-surface-400 hover:text-red-500">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
            <button
              onClick={() => setLegend(prev => [...prev, { color: 'เทา', meaning: '' }])}
              className="flex items-center gap-1 text-sm text-primary-600 hover:text-primary-800"
            >
              <Plus className="h-4 w-4" /> เพิ่มสี
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหา: รหัสออเดอร์, ร้าน, สินค้า, รายละเอียด..."
            className="w-full rounded-lg border border-surface-200 py-2 pl-9 pr-3 text-sm dark:border-surface-700 dark:bg-surface-800"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-surface-200 px-3 py-2 text-sm dark:border-surface-700 dark:bg-surface-800"
        >
          <option value="">ทุกสถานะ</option>
          {claimStatusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <LoadingState loading={loading} label="กำลังโหลดเคสปัญหา..." />

      {!loading && filtered.length === 0 && !debouncedSearch ? (
        <EmptyState
          icon={<Plus className="h-10 w-10 text-surface-300" />}
          title="ยังไม่มีเคสปัญหาในระบบ"
          description="กดเพิ่มแถวเพื่อเริ่มบันทึกเคสปัญหาออนไลน์"
        />
      ) : !loading && filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-10 w-10 text-surface-300" />}
          title="ไม่พบเคสที่ตรงกับการค้นหา"
          description="ลองเปลี่ยนคำค้นหาหรือตัวกรอง"
        />
      ) : !loading && (
        <>
          <div className="hidden lg:block">
            <div className="overflow-x-auto rounded-xl border border-surface-100 dark:border-surface-800">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 bg-surface-50 dark:border-surface-800 dark:bg-surface-900/50">
                    <th className="w-8 px-2 py-2"></th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">วันที่</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">แพลตฟอร์ม</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">ร้านค้า</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">ขนส่ง</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">รหัสออเดอร์</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">ประเภทคำขอ</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">สินค้า</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">จำนวน</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">รายละเอียด</th>
                    <th className="px-2 py-2 text-right font-medium text-surface-500">ค่าเสียหาย</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">การดำเนินการ</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">สภาพสินค้า</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">หลักฐาน</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">เคลมครบ?</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">สถานะเคลม</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">ที่อยู่กลับ</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((c) => (
                    <tr key={c.id} className="border-b border-surface-50 hover:bg-surface-50/50 dark:border-surface-800/50 dark:hover:bg-surface-800/30">
                      <td className="px-2 py-1">
                        <button onClick={() => deleteCase(c.id)} className="text-surface-300 hover:text-red-500">
                          <X className="h-4 w-4" />
                        </button>
                      </td>
                      <td className="px-2 py-1"><EditableCell type="date" value={c.case_date} onChange={(v) => updateCase(c.id, 'case_date', v)} /></td>
                      <td className="px-2 py-1 w-28">
                        <BottomSheetSelect
                          value={c.platform}
                          options={platformOptions}
                          onChange={(v) => updateCase(c.id, 'platform', v)}
                          listKey="platforms"
                          canManage={canManage}
                        />
                      </td>
                      <td className="px-2 py-1"><EditableCell value={c.store_name} onChange={(v) => updateCase(c.id, 'store_name', v)} /></td>
                      <td className="px-2 py-1 w-28">
                        <BottomSheetSelect
                          value={c.carrier}
                          options={carrierOptions}
                          onChange={(v) => updateCase(c.id, 'carrier', v)}
                          listKey="carriers"
                          canManage={canManage}
                        />
                      </td>
                      <td className="px-2 py-1"><EditableCell value={c.order_number} onChange={(v) => updateCase(c.id, 'order_number', v)} /></td>
                      <td className="px-2 py-1">
                        <div className="flex flex-col gap-1">
                          <select
                            value={c.request_type_color}
                            onChange={(e) => updateCase(c.id, 'request_type_color', e.target.value)}
                            className={`w-full rounded-full px-2 py-1 text-xs ${LEGEND_COLORS[c.request_type_color]?.bg ?? 'bg-surface-100'} ${LEGEND_COLORS[c.request_type_color]?.text ?? 'text-surface-600'}`}
                          >
                            {COLOR_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
                          </select>
                          <EditableCell value={c.request_type} onChange={(v) => updateCase(c.id, 'request_type', v)} />
                        </div>
                      </td>
                      <td className="px-2 py-1 min-w-[120px]"><EditableCell type="textarea" value={c.product_name} onChange={(v) => updateCase(c.id, 'product_name', v)} /></td>
                      <td className="px-2 py-1 w-16"><EditableCell type="number" value={String(c.quantity)} onChange={(v) => updateCase(c.id, 'quantity', parseInt(v) || 0)} /></td>
                      <td className="px-2 py-1 min-w-[150px]"><EditableCell type="textarea" value={c.case_detail} onChange={(v) => updateCase(c.id, 'case_detail', v)} /></td>
                      <td className="px-2 py-1 text-right"><EditableCell type="number" value={String(c.damage_amount)} onChange={(v) => updateCase(c.id, 'damage_amount', parseFloat(v) || 0)} className="text-right font-mono" /></td>
                      <td className="px-2 py-1 w-32">
                        <BottomSheetSelect
                          value={c.action_taken}
                          options={actionOptions}
                          onChange={(v) => updateCase(c.id, 'action_taken', v)}
                          listKey="action_options"
                          canManage={canManage}
                          badgeClass={STATUS_BADGE_STYLES[c.action_taken] || 'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-400'}
                        />
                      </td>
                      <td className="px-2 py-1 w-28">
                        <BottomSheetSelect
                          value={c.product_condition}
                          options={conditionOptions}
                          onChange={(v) => updateCase(c.id, 'product_condition', v)}
                          listKey="condition_options"
                          canManage={canManage}
                          badgeClass={STATUS_BADGE_STYLES[c.product_condition] || 'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-400'}
                        />
                      </td>
                      <td className="px-2 py-1 w-24">
                        <BottomSheetSelect
                          value={c.claim_evidence}
                          options={evidenceOptions}
                          onChange={(v) => updateCase(c.id, 'claim_evidence', v)}
                          listKey="evidence_options"
                          canManage={canManage}
                          badgeClass={STATUS_BADGE_STYLES[c.claim_evidence] || 'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-400'}
                        />
                      </td>
                      <td className="px-2 py-1 w-24">
                        <BottomSheetSelect
                          value={c.claim_info_status}
                          options={claimInfoOptions}
                          onChange={(v) => updateCase(c.id, 'claim_info_status', v)}
                          listKey="claim_info_options"
                          canManage={canManage}
                          badgeClass={STATUS_BADGE_STYLES[c.claim_info_status] || 'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-400'}
                        />
                      </td>
                      <td className="px-2 py-1 w-32">
                        <BottomSheetSelect
                          value={c.claim_status}
                          options={claimStatusOptions}
                          onChange={(v) => updateCase(c.id, 'claim_status', v)}
                          listKey="claim_status_options"
                          canManage={canManage}
                          badgeClass={STATUS_BADGE_STYLES[c.claim_status] || 'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-400'}
                        />
                      </td>
                      <td className="px-2 py-1 min-w-[150px]"><EditableCell type="textarea" value={c.return_address} onChange={(v) => updateCase(c.id, 'return_address', v)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 lg:hidden">
            {paginated.map((c) => (
              <div key={c.id} className="rounded-xl border border-surface-100 bg-white p-4 dark:border-surface-800 dark:bg-surface-900">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-xs text-surface-400">{c.case_date}</span>
                  <button onClick={() => deleteCase(c.id)} className="text-surface-300 hover:text-red-500">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div>
                    <span className="text-xs text-surface-400">แพลตฟอร์ม</span>
                    <BottomSheetSelect value={c.platform} options={platformOptions} onChange={(v) => updateCase(c.id, 'platform', v)} listKey="platforms" canManage={canManage} />
                  </div>
                  <div>
                    <span className="text-xs text-surface-400">ขนส่ง</span>
                    <BottomSheetSelect value={c.carrier} options={carrierOptions} onChange={(v) => updateCase(c.id, 'carrier', v)} listKey="carriers" canManage={canManage} />
                  </div>
                  <div><span className="text-surface-400">ร้านค้า: </span><EditableCell value={c.store_name} onChange={(v) => updateCase(c.id, 'store_name', v)} /></div>
                  <div><span className="text-surface-400">รหัสออเดอร์: </span><EditableCell value={c.order_number} onChange={(v) => updateCase(c.id, 'order_number', v)} /></div>
                </div>
                <div className="mt-2 text-sm">
                  <span className="text-surface-400">สินค้า: </span>
                  <EditableCell type="textarea" value={c.product_name} onChange={(v) => updateCase(c.id, 'product_name', v)} />
                </div>
                <div className="mt-2 text-sm">
                  <span className="text-surface-400">รายละเอียด: </span>
                  <EditableCell type="textarea" value={c.case_detail} onChange={(v) => updateCase(c.id, 'case_detail', v)} />
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-xs text-surface-400">การดำเนินการ</span>
                    <BottomSheetSelect value={c.action_taken} options={actionOptions} onChange={(v) => updateCase(c.id, 'action_taken', v)} listKey="action_options" canManage={canManage} badgeClass={STATUS_BADGE_STYLES[c.action_taken] || 'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-400'} />
                  </div>
                  <div>
                    <span className="text-xs text-surface-400">สถานะเคลม</span>
                    <BottomSheetSelect value={c.claim_status} options={claimStatusOptions} onChange={(v) => updateCase(c.id, 'claim_status', v)} listKey="claim_status_options" canManage={canManage} badgeClass={STATUS_BADGE_STYLES[c.claim_status] || 'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-400'} />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {filtered.length > itemsPerPage && (
            <Pagination
              totalItems={filtered.length}
              currentPage={safePage}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={setItemsPerPage}
              label="เคส"
            />
          )}
        </>
      )}

      <button
        onClick={addCase}
        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-surface-200 py-3 text-sm font-medium text-surface-500 transition hover:border-primary-300 hover:text-primary-700 dark:border-surface-700 dark:text-surface-400"
      >
        <Plus className="h-4 w-4" /> เพิ่มแถว
      </button>
    </div>
  );
}
