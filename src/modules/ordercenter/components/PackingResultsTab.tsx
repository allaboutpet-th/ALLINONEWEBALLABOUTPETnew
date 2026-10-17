import { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, X, Search, PackageCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { EmptyState, Pagination, LoadingState } from '@/components/ui';
import { BottomSheetSelect } from '@/components/ui/BottomSheetSelect';
import { useOptionList } from '@/hooks/useOptionList';
import { useDebounce } from '@/hooks/useDebounce';
import type { PackingResult } from '../types';
import { STATUS_BADGE_STYLES } from '../types';

export function PackingResultsTab() {
  const { activeBranch, user, access } = useAuth();
  const { options: statusOptions } = useOptionList('packing_status_options');
  const { options: storeOptions } = useOptionList('packing_store_options');
  const [rows, setRows] = useState<PackingResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  const canManage = access.order_center === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('oc_packing_results').select('*').order('order_date', { ascending: false });
    setRows((data as PackingResult[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setCurrentPage(1); }, [debouncedSearch, statusFilter]);

  const update = async (id: string, field: keyof PackingResult, value: string | number) => {
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, [field]: value } : r));
    await supabase.from('oc_packing_results').update({ [field]: value }).eq('id', id);
  };

  const add = async () => {
    const { data } = await supabase.from('oc_packing_results').insert({
      branch_id: activeBranch?.id ?? null,
      order_date: new Date().toISOString().split('T')[0],
      order_number: '',
      product_detail: '',
      quantity: 0,
      store_name: '',
      status: 'รอคำตอบ',
      created_by: user?.id ?? null,
    }).select().single();
    if (data) setRows((prev) => [data as PackingResult, ...prev]);
  };

  const remove = async (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
    await supabase.from('oc_packing_results').delete().eq('id', id);
  };

  const filtered = useMemo(() => rows.filter((r) => {
    if (statusFilter && r.status !== statusFilter) return false;
    if (debouncedSearch) {
      const s = debouncedSearch.toLowerCase();
      return r.order_number.toLowerCase().includes(s)
        || r.product_detail.toLowerCase().includes(s)
        || r.store_name.toLowerCase().includes(s);
    }
    return true;
  }), [rows, statusFilter, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-primary-900 dark:text-primary-50">บันทึกตามผลการแพ็คกระป๋อง</h3>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหา: รหัสออเดอร์, สินค้า, ร้าน..."
            className="w-full rounded-lg border border-surface-200 py-2 pl-9 pr-3 text-sm dark:border-surface-700 dark:bg-surface-800"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-surface-200 px-3 py-2 text-sm dark:border-surface-700 dark:bg-surface-800"
        >
          <option value="">ทุกสถานะ</option>
          {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <LoadingState loading={loading} label="กำลังโหลดบันทึกแพ็คกระป๋อง..." />

      {!loading && filtered.length === 0 && !debouncedSearch ? (
        <EmptyState icon={<PackageCheck className="h-10 w-10 text-surface-300" />} title="ยังไม่มีบันทึกแพ็คกระป๋อง" description="กดเพิ่มแถวเพื่อเริ่มบันทึก" />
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
                    <th className="px-2 py-2 text-left font-medium text-surface-500">ออเดอร์วันที่</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">รายการ</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">จำนวน</th>
                    <th className="px-2 py-2 text-left font-medium text-surface-500">ร้าน</th>
                    <th className="px-2 py-2 text-center font-medium text-surface-500">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((r) => (
                    <tr key={r.id} className="border-b border-surface-50 hover:bg-surface-50/50 dark:border-surface-800/50 dark:hover:bg-surface-800/30">
                      <td className="px-2 py-1">
                        <button onClick={() => remove(r.id)} className="text-surface-300 hover:text-red-500">
                          <X className="h-4 w-4" />
                        </button>
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="date"
                          value={r.order_date}
                          onChange={(e) => update(r.id, 'order_date', e.target.value)}
                          className="w-full bg-transparent px-2 py-1.5 text-sm focus:bg-surface-50 dark:focus:bg-surface-800 rounded outline-none"
                        />
                      </td>
                      <td className="px-2 py-1 min-w-[180px]">
                        <input
                          value={r.order_number}
                          onChange={(e) => update(r.id, 'order_number', e.target.value)}
                          placeholder="รหัสออเดอร์"
                          className="w-full bg-transparent px-2 py-1 font-semibold text-sm focus:bg-surface-50 dark:focus:bg-surface-800 rounded outline-none"
                        />
                        <textarea
                          value={r.product_detail}
                          onChange={(e) => update(r.id, 'product_detail', e.target.value)}
                          placeholder="ชื่อสินค้า/ปริมาณ"
                          rows={1}
                          className="w-full bg-transparent px-2 py-0.5 text-xs text-surface-500 resize-none focus:bg-surface-50 dark:focus:bg-surface-800 rounded outline-none"
                        />
                      </td>
                      <td className="px-2 py-1 w-20">
                        <input
                          type="number"
                          value={r.quantity}
                          onChange={(e) => update(r.id, 'quantity', parseInt(e.target.value) || 0)}
                          className="w-16 bg-transparent px-2 py-1.5 text-right font-mono text-sm focus:bg-surface-50 dark:focus:bg-surface-800 rounded outline-none"
                        />
                      </td>
                      <td className="px-2 py-1 w-32">
                        <BottomSheetSelect
                          value={r.store_name}
                          options={storeOptions}
                          onChange={(v) => update(r.id, 'store_name', v)}
                          listKey="packing_store_options"
                          canManage={canManage}
                          placeholder="ร้าน..."
                        />
                      </td>
                      <td className="px-2 py-1 text-center w-28">
                        <BottomSheetSelect
                          value={r.status}
                          options={statusOptions}
                          onChange={(v) => update(r.id, 'status', v)}
                          listKey="packing_status_options"
                          canManage={canManage}
                          badgeClass={STATUS_BADGE_STYLES[r.status] ?? 'bg-surface-100 text-surface-600'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 md:hidden">
            {paginated.map((r) => (
              <div key={r.id} className="rounded-xl border border-surface-100 bg-white p-4 dark:border-surface-800 dark:bg-surface-900">
                <div className="mb-2 flex items-center justify-between">
                  <input
                    type="date"
                    value={r.order_date}
                    onChange={(e) => update(r.id, 'order_date', e.target.value)}
                    className="bg-transparent font-mono text-xs text-surface-400 outline-none"
                  />
                  <button onClick={() => remove(r.id)} className="text-surface-300 hover:text-red-500">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  value={r.order_number}
                  onChange={(e) => update(r.id, 'order_number', e.target.value)}
                  placeholder="รหัสออเดอร์"
                  className="w-full bg-transparent font-semibold text-sm outline-none"
                />
                <textarea
                  value={r.product_detail}
                  onChange={(e) => update(r.id, 'product_detail', e.target.value)}
                  placeholder="ชื่อสินค้า/ปริมาณ"
                  rows={2}
                  className="mt-1 w-full bg-transparent text-xs text-surface-500 resize-none outline-none"
                />
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-surface-400">จำนวน:</span>
                    <input
                      type="number"
                      value={r.quantity}
                      onChange={(e) => update(r.id, 'quantity', parseInt(e.target.value) || 0)}
                      className="w-16 bg-transparent font-mono text-sm outline-none"
                    />
                  </div>
                  <div className="flex-1">
                    <span className="text-xs text-surface-400">ร้าน</span>
                    <BottomSheetSelect
                      value={r.store_name}
                      options={storeOptions}
                      onChange={(v) => update(r.id, 'store_name', v)}
                      listKey="packing_store_options"
                      canManage={canManage}
                      placeholder="ร้าน..."
                    />
                  </div>
                  <BottomSheetSelect
                    value={r.status}
                    options={statusOptions}
                    onChange={(v) => update(r.id, 'status', v)}
                    listKey="packing_status_options"
                    canManage={canManage}
                    badgeClass={STATUS_BADGE_STYLES[r.status] ?? 'bg-surface-100 text-surface-600'}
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

      <button
        onClick={add}
        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-surface-200 py-3 text-sm font-medium text-surface-500 transition hover:border-primary-300 hover:text-primary-700 dark:border-surface-700 dark:text-surface-400"
      >
        <Plus className="h-4 w-4" /> เพิ่มแถว
      </button>
    </div>
  );
}
