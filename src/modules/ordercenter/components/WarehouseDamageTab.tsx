import { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, X, Search, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { EmptyState, Pagination, LoadingState } from '@/components/ui';
import { BottomSheetSelect } from '@/components/ui/BottomSheetSelect';
import { useOptionList } from '@/hooks/useOptionList';
import { useDebounce } from '@/hooks/useDebounce';
import type { WarehouseDamage } from '../types';
import { STATUS_BADGE_STYLES } from '../types';

export function WarehouseDamageTab() {
  const { activeBranch, user, access } = useAuth();
  const { options: paymentOptions } = useOptionList('payment_options');
  const [damages, setDamages] = useState<WarehouseDamage[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  const canManage = access.order_center === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('oc_warehouse_damages').select('*').order('damage_date', { ascending: false });
    setDamages((data as WarehouseDamage[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setCurrentPage(1); }, [debouncedSearch, statusFilter]);

  const update = async (id: string, field: keyof WarehouseDamage, value: string | number) => {
    setDamages((prev) => prev.map((d) => d.id === id ? { ...d, [field]: value } : d));
    await supabase.from('oc_warehouse_damages').update({ [field]: value }).eq('id', id);
  };

  const add = async () => {
    const { data } = await supabase.from('oc_warehouse_damages').insert({
      branch_id: activeBranch?.id ?? null,
      damage_date: new Date().toISOString().split('T')[0],
      case_code: '',
      product_detail: '',
      problem_description: '',
      damage_amount: 0,
      payment_status: 'ยังไม่ได้จ่าย',
      created_by: user?.id ?? null,
    }).select().single();
    if (data) setDamages((prev) => [data as WarehouseDamage, ...prev]);
  };

  const remove = async (id: string) => {
    setDamages((prev) => prev.filter((d) => d.id !== id));
    await supabase.from('oc_warehouse_damages').delete().eq('id', id);
  };

  const filtered = useMemo(() => damages.filter((d) => {
    if (statusFilter && d.payment_status !== statusFilter) return false;
    if (debouncedSearch) {
      const s = debouncedSearch.toLowerCase();
      return d.case_code.toLowerCase().includes(s)
        || d.product_detail.toLowerCase().includes(s)
        || d.problem_description.toLowerCase().includes(s);
    }
    return true;
  }), [damages, statusFilter, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  const unpaidTotal = filtered
    .filter((d) => d.payment_status === 'ยังไม่ได้จ่าย')
    .reduce((s, d) => s + Number(d.damage_amount), 0);

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-primary-900 dark:text-primary-50">บันทึกบัญชีค่าเสียหายคลัง</h3>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหา: รหัสเคส, สินค้า, ปัญหา..."
            className="w-full rounded-lg border border-surface-200 py-2 pl-9 pr-3 text-sm dark:border-surface-700 dark:bg-surface-800"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-surface-200 px-3 py-2 text-sm dark:border-surface-700 dark:bg-surface-800"
        >
          <option value="">ทุกสถานะ</option>
          {paymentOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <LoadingState loading={loading} label="กำลังโหลดบันทึกค่าเสียหาย..." />

      {!loading && filtered.length === 0 && !debouncedSearch ? (
        <EmptyState icon={<Wallet className="h-10 w-10 text-surface-300" />} title="ยังไม่มีบันทึกค่าเสียหาย" description="กดเพิ่มแถวเพื่อเริ่มบันทึก" />
      ) : !loading && filtered.length === 0 ? (
        <EmptyState icon={<Search className="h-10 w-10 text-surface-300" />} title="ไม่พบบันทึกที่ตรงกับการค้นหา" description="ลองเปลี่ยนคำค้นหาหรือตัวกรอง" />
      ) : !loading && (
        <>
          <div className="hidden md:block">
            <div className="overflow-x-auto rounded-xl border border-surface-100 dark:border-surface-800">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 bg-surface-50 dark:border-surface-800 dark:bg-surface-900/50">
                    <th className="w-8 px-2 py-2"></th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">วันที่</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">รายการเคส</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">ปัญหาที่เกิด</th>
                    <th className="px-2 py-2 text-right font-medium text-surface-500">ค่าเสียหาย</th>
                    <th className="px-2 py-2 text-center font-medium text-surface-500">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((d) => (
                    <tr
                      key={d.id}
                      className={`border-b border-surface-50 hover:bg-surface-50/50 dark:border-surface-800/50 dark:hover:bg-surface-800/30 ${
                        d.payment_status === 'ยังไม่ได้จ่าย' ? 'bg-red-50/40 dark:bg-red-900/10' : ''
                      }`}
                    >
                      <td className="px-2 py-1">
                        <button onClick={() => remove(d.id)} className="text-surface-300 hover:text-red-500">
                          <X className="h-4 w-4" />
                        </button>
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="date"
                          value={d.damage_date}
                          onChange={(e) => update(d.id, 'damage_date', e.target.value)}
                          className="w-full bg-transparent px-2 py-1.5 text-sm focus:bg-surface-50 dark:focus:bg-surface-800 rounded outline-none"
                        />
                      </td>
                      <td className="px-2 py-1 min-w-[180px]">
                        <input
                          value={d.case_code}
                          onChange={(e) => update(d.id, 'case_code', e.target.value)}
                          placeholder="รหัสเคส/ออเดอร์"
                          className="w-full bg-transparent px-2 py-1 font-semibold text-sm focus:bg-surface-50 dark:focus:bg-surface-800 rounded outline-none"
                        />
                        <textarea
                          value={d.product_detail}
                          onChange={(e) => update(d.id, 'product_detail', e.target.value)}
                          placeholder="ชื่อสินค้าและรายละเอียด"
                          rows={1}
                          className="w-full bg-transparent px-2 py-0.5 text-xs text-surface-500 resize-none focus:bg-surface-50 dark:focus:bg-surface-800 rounded outline-none"
                        />
                      </td>
                      <td className="px-2 py-1 min-w-[150px]">
                        <textarea
                          value={d.problem_description}
                          onChange={(e) => update(d.id, 'problem_description', e.target.value)}
                          rows={2}
                          className="w-full bg-transparent px-2 py-1.5 text-sm resize-none focus:bg-surface-50 dark:focus:bg-surface-800 rounded outline-none"
                        />
                      </td>
                      <td className="px-2 py-1 text-right">
                        <input
                          type="number"
                          value={d.damage_amount}
                          onChange={(e) => update(d.id, 'damage_amount', parseFloat(e.target.value) || 0)}
                          className="w-24 bg-transparent px-2 py-1.5 text-right font-mono text-sm focus:bg-surface-50 dark:focus:bg-surface-800 rounded outline-none"
                        />
                        <span className="text-xs text-surface-400">.-</span>
                      </td>
                      <td className="px-2 py-1 text-center w-32">
                        <BottomSheetSelect
                          value={d.payment_status}
                          options={paymentOptions}
                          onChange={(v) => update(d.id, 'payment_status', v)}
                          listKey="payment_options"
                          canManage={canManage}
                          badgeClass={STATUS_BADGE_STYLES[d.payment_status] ?? 'bg-surface-100 text-surface-600'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 md:hidden">
            {paginated.map((d) => (
              <div
                key={d.id}
                className={`rounded-xl border p-4 ${
                  d.payment_status === 'ยังไม่ได้จ่าย'
                    ? 'border-red-200 bg-red-50/40 dark:border-red-900/30 dark:bg-red-900/10'
                    : 'border-surface-100 bg-white dark:border-surface-800 dark:bg-surface-900'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <input
                    type="date"
                    value={d.damage_date}
                    onChange={(e) => update(d.id, 'damage_date', e.target.value)}
                    className="bg-transparent font-mono text-xs text-surface-400 outline-none"
                  />
                  <button onClick={() => remove(d.id)} className="text-surface-300 hover:text-red-500">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  value={d.case_code}
                  onChange={(e) => update(d.id, 'case_code', e.target.value)}
                  placeholder="รหัสเคส/ออเดอร์"
                  className="w-full bg-transparent font-semibold text-sm outline-none"
                />
                <textarea
                  value={d.product_detail}
                  onChange={(e) => update(d.id, 'product_detail', e.target.value)}
                  placeholder="ชื่อสินค้าและรายละเอียด"
                  rows={1}
                  className="w-full bg-transparent text-xs text-surface-500 resize-none outline-none"
                />
                <textarea
                  value={d.problem_description}
                  onChange={(e) => update(d.id, 'problem_description', e.target.value)}
                  placeholder="ปัญหาที่เกิด"
                  rows={2}
                  className="mt-2 w-full bg-transparent text-sm resize-none outline-none"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <input
                    type="number"
                    value={d.damage_amount}
                    onChange={(e) => update(d.id, 'damage_amount', parseFloat(e.target.value) || 0)}
                    className="w-28 bg-transparent font-mono text-lg font-semibold text-right outline-none"
                  />
                  <span className="text-sm text-surface-400">บาท</span>
                  <BottomSheetSelect
                    value={d.payment_status}
                    options={paymentOptions}
                    onChange={(v) => update(d.id, 'payment_status', v)}
                    listKey="payment_options"
                    canManage={canManage}
                    badgeClass={STATUS_BADGE_STYLES[d.payment_status] ?? 'bg-surface-100 text-surface-600'}
                  />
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
              label="รายการ"
            />
          )}
        </>
      )}

      {unpaidTotal > 0 && (
        <div className="flex items-center justify-between rounded-xl bg-red-50 px-4 py-3 dark:bg-red-900/20">
          <span className="text-sm font-medium text-red-700 dark:text-red-300">ค่าเสียหายที่ยังไม่ได้จ่ายทั้งหมด</span>
          <span className="font-mono text-2xl font-bold text-red-600 dark:text-red-400">
            ฿{unpaidTotal.toLocaleString('th-TH')}
          </span>
        </div>
      )}

      <button
        onClick={add}
        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-surface-200 py-3 text-sm font-medium text-surface-500 transition hover:border-primary-300 hover:text-primary-700 dark:border-surface-700 dark:text-surface-400"
      >
        <Plus className="h-4 w-4" /> เพิ่มแถว
      </button>
    </div>
  );
}
