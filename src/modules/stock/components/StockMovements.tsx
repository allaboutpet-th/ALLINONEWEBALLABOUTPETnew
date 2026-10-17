import { useState, useEffect, useCallback } from 'react';
import { ArrowLeftRight, ArrowDownToLine, ArrowUpFromLine, Building2, Trash2, AlertTriangle, CheckCircle, LayoutGrid, List, Search, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, StatCard, Modal, Pagination, MultiSelect } from '@/components/ui';
import type { StockMovement, MovementType, Lot } from '@/lib/types';
import { formatBangkokDateTime } from '@/lib/timezone';
import { WITHDRAW_TYPE_OPTIONS, WITHDRAW_TYPE_LABELS } from '../lib/withdrawTypes';
import { MovementForm } from './MovementForm';

const LOT_TAG_OLD = 'rounded-pill bg-surface-200 px-1.5 py-0.5 text-[8px] font-medium text-surface-600';
const LOT_TAG_NEW = 'rounded-pill bg-success-100 px-1.5 py-0.5 text-[8px] font-medium text-success-700';

function getMovementUnitPrice(movement: StockMovement & { lot?: Lot }): number {
  if (Number(movement.unit_price) > 0) return Number(movement.unit_price);
  const lot = movement.lot;
  if (!lot) return 0;
  const channelPrices: Record<string, number> = {
    storefront: Number(lot.price_storefront) || Number(lot.sell_price) || 0,
    online_line: Number(lot.price_storefront) || Number(lot.sell_price) || 0,
    online_tiktok: Number(lot.price_tiktok) || 0,
    online_shopee: Number(lot.price_shopee) || 0,
    online_lazada: Number(lot.price_lazada) || 0,
    express_spx: Number(lot.price_shopee) || 0,
    express_food: Number(lot.price_lazada) || 0,
    credit_partner: Number(lot.cost_price) || 0,
    buddy_credit: Number(lot.cost_price) || 0,
    cost_partner: Number(lot.cost_price) || 0,
    adjust: Number(lot.cost_price) || 0,
    claim: Number(lot.cost_price) || 0,
    refill_storefront: Number(lot.cost_price) || 0,
    pook: Number(lot.cost_price) || 0,
    freebie: Number(lot.cost_price) || 0,
  };
  return movement.withdraw_type ? channelPrices[movement.withdraw_type] ?? 0 : 0;
}

function getMovementTotal(movement: StockMovement & { lot?: Lot }): number {
  const storedTotal = Number(movement.total_amount) || 0;
  if (storedTotal > 0) return storedTotal;
  return Math.abs(Number(movement.quantity) || 0) * getMovementUnitPrice(movement);
}

export function StockMovements() {
  const { activeBranch, access, branches } = useAuth();
  const [movements, setMovements] = useState<(StockMovement & { product_name?: string; lot?: Lot; created_by_name?: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [filterType, setFilterType] = useState<'all' | MovementType>('all');
  const [filterWithdrawTypes, setFilterWithdrawTypes] = useState<string[]>([]);
  const [filterMode, setFilterMode] = useState<'all' | 'adjust' | 'history'>('all');
  const [filterBranch, setFilterBranch] = useState<'all' | string>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [deleteTarget, setDeleteTarget] = useState<StockMovement | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [totalItems, setTotalItems] = useState(0);
  const [summaryCounts, setSummaryCounts] = useState({ receive: 0, withdraw: 0, transfer: 0 });
  const [summaryAmounts, setSummaryAmounts] = useState({ receive: 0, withdraw: 0, transfer: 0 });

  const canEdit = access.stock === 'full';

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  const loadMovements = useCallback(async () => {
    setLoading(true);
    const offset = Math.max(0, (page - 1) * pageSize);
    let q = supabase
      .from('stock_movements')
      .select('*, product:products(name), lot:lots(*), created_by_profile:profiles(full_name)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (filterBranch !== 'all') {
      q = q.eq('branch_id', filterBranch);
    } else if (activeBranch) {
      q = q.eq('branch_id', activeBranch.id);
    }
    if (filterType !== 'all') q = q.eq('movement_type', filterType);
    if (filterWithdrawTypes.length > 0) q = q.in('withdraw_type', filterWithdrawTypes);
    if (filterMode === 'adjust') q = q.eq('adjusts_stock', true);
    else if (filterMode === 'history') q = q.eq('adjusts_stock', false);
    if (debouncedSearch) {
      q = q.or(`reason.ilike.%${debouncedSearch}%,product.name.ilike.%${debouncedSearch}%`);
    }

    const { data, count } = await q;
    if (data) {
      const missingLotProductIds = data
        .filter((d: Record<string, unknown>) => !d.lot)
        .map((d: Record<string, unknown>) => d.product_id as string)
        .filter(Boolean);
      let fallbackLots: Lot[] = [];
      if (missingLotProductIds.length > 0) {
        let fallbackQuery = supabase
          .from('lots')
          .select('*')
          .in('product_id', [...new Set(missingLotProductIds)])
          .gt('cost_price', 0)
          .order('quantity', { ascending: false })
          .order('created_at', { ascending: false });
        if (filterBranch !== 'all') fallbackQuery = fallbackQuery.eq('branch_id', filterBranch);
        else if (activeBranch) fallbackQuery = fallbackQuery.eq('branch_id', activeBranch.id);
        const { data: lotRows } = await fallbackQuery;
        fallbackLots = (lotRows ?? []) as Lot[];
      }
      setMovements(data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as StockMovement),
        product_name: (d.product as { name?: string } | null)?.name,
        lot: (d.lot as Lot | undefined) ?? fallbackLots.find((lot) => lot.product_id === d.product_id),
        created_by_name: (d.created_by_profile as { full_name?: string } | null)?.full_name,
      })));
    }
    if (count !== null && count !== undefined) setTotalItems(count);

    const countMovements = async (movementType: MovementType) => {
      let countQuery = supabase.from('stock_movements').select('quantity, total_amount, unit_price, withdraw_type, lot:lots(*)').eq('movement_type', movementType);
      if (filterBranch !== 'all') countQuery = countQuery.eq('branch_id', filterBranch);
      else if (activeBranch) countQuery = countQuery.eq('branch_id', activeBranch.id);
      if (filterWithdrawTypes.length > 0) countQuery = countQuery.in('withdraw_type', filterWithdrawTypes);
      if (filterMode === 'adjust') countQuery = countQuery.eq('adjusts_stock', true);
      else if (filterMode === 'history') countQuery = countQuery.eq('adjusts_stock', false);
      const { data: movementRows } = await countQuery;
      return {
        quantity: (movementRows ?? []).reduce((sum, movement) => sum + Math.abs(Number(movement.quantity) || 0), 0),
        amount: (movementRows ?? []).reduce((sum, movement) => sum + getMovementTotal(movement as StockMovement & { lot?: Lot }), 0),
      };
    };
    const [receiveTotal, withdrawTotal, transferTotal] = await Promise.all([
      countMovements('receive'), countMovements('withdraw'), countMovements('transfer'),
    ]);
    setSummaryCounts({ receive: receiveTotal.quantity, withdraw: withdrawTotal.quantity, transfer: transferTotal.quantity });
    setSummaryAmounts({ receive: receiveTotal.amount, withdraw: withdrawTotal.amount, transfer: transferTotal.amount });
    setLoading(false);
  }, [activeBranch, filterType, filterWithdrawTypes, filterMode, filterBranch, debouncedSearch, page, pageSize]);

  useEffect(() => {
    const t = window.setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => { loadMovements(); }, [loadMovements]);

  useEffect(() => {
    const channel = supabase
      .channel('stock-movements-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_movements' }, () => {
        loadMovements();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadMovements]);

  const typeIcon = (type: MovementType) => {
    switch (type) {
      case 'receive': return <ArrowDownToLine className="h-4 w-4 text-success-600" />;
      case 'withdraw': return <ArrowUpFromLine className="h-4 w-4 text-error-600" />;
      case 'transfer': return <Building2 className="h-4 w-4 text-info-600" />;
      case 'adjust': return <ArrowLeftRight className="h-4 w-4 text-accent-600" />;
      case 'return': return <ArrowDownToLine className="h-4 w-4 text-primary-600" />;
    }
  };

  const typeLabel = (type: MovementType) => {
    const map: Record<MovementType, string> = {
      receive: 'รับเข้า', withdraw: 'เบิกออก', transfer: 'โอนย้าย', adjust: 'ปรับสต๊อก', return: 'คืนสต๊อก',
    };
    return map[type];
  };

  const typeTone = (type: MovementType): 'success' | 'error' | 'info' | 'warning' | 'primary' => {
    const map: Record<MovementType, 'success' | 'error' | 'info' | 'warning' | 'primary'> = {
      receive: 'success', withdraw: 'error', transfer: 'info', adjust: 'warning', return: 'primary',
    };
    return map[type];
  };

  const branchName = (id: string | null) => branches.find((b) => b.id === id)?.name ?? '—';

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const mv = deleteTarget;
      const absQty = Math.abs(mv.quantity);

      // Only reverse stock if the movement originally adjusted stock
      if (mv.adjusts_stock && mv.lot_id) {
        const { data: lotData } = await supabase.from('lots').select('quantity').eq('id', mv.lot_id).maybeSingle();
        const lot = lotData as { quantity: number } | null;
        if (lot) {
          let newQty: number;
          if (mv.movement_type === 'receive' || mv.movement_type === 'return') {
            newQty = Math.max(0, lot.quantity - absQty);
          } else if (mv.movement_type === 'withdraw') {
            newQty = lot.quantity + absQty;
          } else if (mv.movement_type === 'adjust') {
            newQty = Math.max(0, lot.quantity - mv.quantity);
          } else {
            newQty = lot.quantity;
          }
          const { error: lotErr } = await supabase.from('lots').update({ quantity: newQty }).eq('id', mv.lot_id);
          if (lotErr) throw new Error(`ไม่สามารถปรับยอดสต๊อก: ${lotErr.message}`);
        }
      }

      const { error: delErr } = await supabase.from('stock_movements').delete().eq('id', mv.id);
      if (delErr) throw new Error(`ไม่สามารถลบได้: ${delErr.message}`);

      await supabase.rpc('log_audit', {
        p_table_name: 'stock_movements', p_record_id: mv.id, p_action: 'delete',
        p_old_value: JSON.stringify(mv), p_new_value: null,
      }).then(({ error }) => {
        if (error) console.warn('audit log failed:', error.message);
      });

      showToast('success', mv.adjusts_stock ? 'ลบรายการสำเร็จ และปรับยอดสต๊อกกลับแล้ว' : 'ลบรายการสำเร็จ');
      setDeleteTarget(null);
      loadMovements();
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'เกิดข้อผิดพลาดในการลบ');
    } finally {
      setDeleting(false);
    }
  };

  const handlePageChange = (p: number) => {
    setPage(p);
    document.getElementById('mv-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePageSizeChange = (n: number) => {
    setPageSize(n);
    setPage(1);
    document.getElementById('mv-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      <div id="mv-top" />

      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 rounded-card px-4 py-3 text-sm shadow-lg animate-in ${
          toast.type === 'success' ? 'bg-success-50 text-success-700' : 'bg-error-50 text-error-700'
        }`}>
          {toast.type === 'success' ? <CheckCircle className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          {toast.msg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="รับเข้า" value={`${summaryCounts.receive.toLocaleString('th-TH')} ชิ้น`} hint="รวมทั้งหมด" icon={<ArrowDownToLine className="h-5 w-5" />} animate />
        <StatCard label="เบิกออก" value={`${summaryCounts.withdraw.toLocaleString('th-TH')} ชิ้น`} hint={`มูลค่า ฿${summaryAmounts.withdraw.toLocaleString('th-TH')}`} icon={<ArrowUpFromLine className="h-5 w-5" />} animate />
        <StatCard label="โอนย้าย" value={String(summaryCounts.transfer)} hint="รวมทั้งหมด" icon={<Building2 className="h-5 w-5" />} variant="dark" animate />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-pill bg-surface-soft p-1">
            {(['all', 'receive', 'withdraw', 'transfer', 'adjust', 'return'] as const).map((t) => (
              <button
                key={t}
                onClick={() => { setFilterType(t); setPage(1); }}
                className={`rounded-pill px-3 py-1.5 text-xs font-medium transition ${
                  filterType === t ? 'bg-primary-900 text-primary-50 shadow-primary-btn' : 'text-surface-600 hover:text-primary-700'
                }`}
              >
                {t === 'all' ? 'ทั้งหมด' : typeLabel(t)}
              </button>
            ))}
          </div>
          <MultiSelect
            options={WITHDRAW_TYPE_OPTIONS}
            selected={filterWithdrawTypes}
            onChange={(v) => { setFilterWithdrawTypes(v); setPage(1); }}
            placeholder="ประเภทเบิกออก"
            className="w-40"
          />
          <select value={filterBranch} onChange={(e) => { setFilterBranch(e.target.value); setPage(1); }} className="input-field w-32 text-xs">
            <option value="all">ทุกสาขา</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select value={filterMode} onChange={(e) => { setFilterMode(e.target.value as 'all' | 'adjust' | 'history'); setPage(1); }} className="input-field w-36 text-xs">
            <option value="all">ทุกโหมด</option>
            <option value="adjust">ปรับสต๊อกจริง</option>
            <option value="history">ประวัติเท่านั้น</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาสินค้า, เหตุผล..."
              className="input-field pl-9 text-xs"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-surface-400 hover:text-surface-700">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex rounded-pill bg-surface-soft p-1">
            {(['list', 'grid'] as const).map((v) => {
              const Icon = v === 'grid' ? LayoutGrid : List;
              return (
                <button key={v} onClick={() => setViewMode(v)} className={`rounded-pill p-1.5 transition ${viewMode === v ? 'bg-primary-900 text-primary-50' : 'text-surface-500 hover:text-primary-700'}`}>
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
          {canEdit && (
            <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<ArrowLeftRight className="h-4 w-4" />}>
              บันทึก
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
        </div>
      ) : movements.length === 0 ? (
        <Card><EmptyState icon={<ArrowLeftRight className="h-8 w-8" />} title="ยังไม่มีบันทึกการเคลื่อนไหว" /></Card>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {movements.map((m) => {
            const lotTag = m.lot?.lot_type === 'old' ? <span className={LOT_TAG_OLD}>ล็อตเก่า</span> : m.lot?.lot_type === 'new' ? <span className={LOT_TAG_NEW}>ล็อตใหม่</span> : null;
            return (
              <div key={m.id} className="flex flex-col overflow-hidden rounded-card border border-surface-100 bg-white shadow-card transition-all duration-300 hover:shadow-lg hover:border-primary-200">
                <div className="flex items-center gap-2 border-b border-surface-50 px-3 py-2">
                  {typeIcon(m.movement_type)}
                  <Badge tone={typeTone(m.movement_type)}>{typeLabel(m.movement_type)}</Badge>
                  {lotTag}
                  {!m.adjusts_stock && <Badge tone="warning">ไม่หักสต๊อก</Badge>}
                </div>
                <div className="flex-1 space-y-2 p-3">
                  <p className="truncate text-sm font-medium text-primary-900" title={m.product_name ?? ''}>{m.product_name ?? '—'}</p>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-lg font-bold text-primary-900 tabular-nums">
                      {m.movement_type === 'receive' || m.movement_type === 'return' ? '+' : m.movement_type === 'withdraw' ? '-' : ''}{Math.abs(m.quantity)}
                    </span>
                    <span className="text-xs text-surface-400">ชิ้น</span>
                  </div>
                  {m.movement_type === 'withdraw' && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-surface-400">ขาย/หน่วย</span>
                          <span className="font-mono font-medium text-primary-900">฿{getMovementUnitPrice(m).toLocaleString('th-TH')}</span>
                    </div>
                  )}
                  {m.movement_type === 'withdraw' && (
                    <div className="flex items-center justify-between border-t border-surface-50 pt-1 text-xs">
                      <span className="text-surface-400">ยอดขายรวม</span>
                      <span className="font-mono font-semibold text-primary-900">฿{getMovementTotal(m).toLocaleString('th-TH')}</span>
                    </div>
                  )}
                  <div className="space-y-0.5 text-xs text-surface-500">
                    <p>สาขา: {branchName(m.branch_id)}{m.created_by_name ? ` · โดย: ${m.created_by_name}` : ''}</p>
                    {m.movement_type === 'transfer' && <p>{branchName(m.from_branch_id)} → {branchName(m.to_branch_id)}</p>}
                    {m.reason && <p className="text-surface-400">เหตุผล: {m.reason}</p>}
                    {m.withdraw_type && <p className="text-surface-400">ช่องทาง: {WITHDRAW_TYPE_LABELS[m.withdraw_type as keyof typeof WITHDRAW_TYPE_LABELS] ?? m.withdraw_type}</p>}
                  </div>
                  <p className="font-mono text-[10px] text-surface-400">{formatBangkokDateTime(m.created_at)}</p>
                </div>
                {canEdit && (
                  <div className="border-t border-surface-50 px-3 py-1.5">
                    <button onClick={() => setDeleteTarget(m)} className="rounded-pill p-1.5 text-surface-400 transition hover:bg-error-50 hover:text-error-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <Card animate>
          <CardBody>
            <div className="space-y-2">
              {movements.map((m) => {
                const lotTag = m.lot?.lot_type === 'old' ? <span className={LOT_TAG_OLD}>ล็อตเก่า</span> : m.lot?.lot_type === 'new' ? <span className={LOT_TAG_NEW}>ล็อตใหม่</span> : null;
                return (
                  <div key={m.id} className="flex items-center justify-between rounded-card border border-surface-50 p-3 transition-colors duration-200 hover:bg-primary-50/40">
                    <div className="flex items-center gap-3">
                      {typeIcon(m.movement_type)}
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-medium text-primary-900">{m.product_name ?? '—'}</p>
                          {lotTag}
                          {!m.adjusts_stock && <Badge tone="warning">ไม่หักสต๊อก</Badge>}
                        </div>
                        <p className="font-mono text-xs text-surface-500">
                          {typeLabel(m.movement_type)} · {Math.abs(m.quantity)} ชิ้น · สาขา: {branchName(m.branch_id)}{m.created_by_name ? ` · โดย: ${m.created_by_name}` : ''}
                          {m.movement_type === 'transfer' && ` · ${branchName(m.from_branch_id)} → ${branchName(m.to_branch_id)}`}
                        </p>
                        {m.reason && <p className="mt-0.5 text-xs text-surface-400">{m.reason}</p>}
                        {m.withdraw_type && <p className="mt-0.5 text-xs text-surface-400">ช่องทาง: {WITHDRAW_TYPE_LABELS[m.withdraw_type as keyof typeof WITHDRAW_TYPE_LABELS] ?? m.withdraw_type}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <Badge tone={typeTone(m.movement_type)}>
                          {m.movement_type === 'receive' || m.movement_type === 'return' ? '+' : m.movement_type === 'withdraw' ? '-' : ''}{Math.abs(m.quantity)}
                        </Badge>
                        {m.movement_type === 'withdraw' && (
                          <div className="mt-1 text-xs text-surface-500">
                            <p>ขาย/หน่วย ฿{getMovementUnitPrice(m).toLocaleString('th-TH')}</p>
                            <p className="font-medium text-primary-900">รวม ฿{getMovementTotal(m).toLocaleString('th-TH')}</p>
                          </div>
                        )}
                        <p className="mt-1 font-mono text-[10px] text-surface-400">{formatBangkokDateTime(m.created_at)}</p>
                      </div>
                      {canEdit && (
                        <button onClick={() => setDeleteTarget(m)} className="rounded-pill p-2 text-surface-400 transition hover:bg-error-50 hover:text-error-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}

      {!loading && totalItems > 0 && (
        <Pagination
          totalItems={totalItems}
          currentPage={page}
          itemsPerPage={pageSize}
          onPageChange={handlePageChange}
          onItemsPerPageChange={handlePageSizeChange}
          pageSizeOptions={[25, 50, 100, 200]}
          label="รายการ"
        />
      )}

      {showForm && (
        <MovementForm
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); loadMovements(); }}
        />
      )}

      {deleteTarget && (
        <Modal
          open
          onClose={() => !deleting && setDeleteTarget(null)}
          title="ยืนยันการลบ"
          size="sm"
          footer={
            <>
              <Button variant="tertiary" onClick={() => setDeleteTarget(null)} disabled={deleting}>ยกเลิก</Button>
              <Button variant="danger" onClick={handleDelete} loading={deleting} leftIcon={<Trash2 className="h-3.5 w-3.5" />}>ลบรายการ</Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-card bg-error-50 p-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-error-600" />
              <div className="text-sm text-error-700">
                <p className="font-medium">
                  {deleteTarget.adjusts_stock
                    ? 'การลบรายการนี้จะปรับยอดสต๊อกกลับอัตโนมัติ'
                    : 'การลบรายการนี้จะไม่มีผลต่อยอดสต๊อก'}
                </p>
                <p className="mt-1 text-xs">รายการที่ลบ: {typeLabel(deleteTarget.movement_type)} {deleteTarget.quantity} ชิ้น — {deleteTarget.product_name ?? '—'}</p>
                {!deleteTarget.adjusts_stock && (
                  <p className="mt-1 text-xs text-surface-500">รายการนี้บันทึกเป็นประวัติเท่านั้น ยอดสต๊อกไม่เปลี่ยนแปลง</p>
                )}
                {deleteTarget.adjusts_stock && deleteTarget.lot_id && (
                  <p className="mt-1 text-xs">ระบบจะคืน/ลดยอดสต๊อกของล็อตที่เกี่ยวข้องให้ถูกต้อง</p>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
