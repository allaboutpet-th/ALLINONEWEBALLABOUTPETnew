import { useState, useEffect, useCallback, useMemo } from 'react';
import { ShoppingCart, Truck, Zap, Search, Calendar, Package, TrendingUp, DollarSign, Clock, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { EmptyState } from '@/components/ui';
import type { OnlineOrder, OnlineOrderItem, OnlinePlatform, OnlineOrderStatus } from '@/lib/types';
import { bangkokToday } from '@/lib/timezone';
import { OnlineOrderModal } from './OnlineOrderModal';
import { QuickOrderModal } from './QuickOrderModal';

const STATUS_FLOW: OnlineOrderStatus[] = ['pending', 'to_ship', 'shipped', 'completed'];

const STATUS_LABELS: Record<OnlineOrderStatus, string> = {
  pending: 'รอดำเนินการ',
  to_ship: 'รอจัดส่ง',
  shipped: 'จัดส่งแล้ว',
  completed: 'สำเร็จ',
  cancelled: 'ยกเลิก',
  returned: 'คืนสินค้า',
};

const PLATFORM_LABELS: Record<string, string> = {
  tiktok: 'TikTok',
  shopee: 'Shopee',
  lazada: 'Lazada',
  line: 'LINE',
};

const fmtBaht = (v: number) => `฿${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`;

export function OnlineOrders() {
  const { activeBranch, access } = useAuth();
  const [orders, setOrders] = useState<(OnlineOrder & { customer_name?: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editOrder, setEditOrder] = useState<OnlineOrder | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showQuick, setShowQuick] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | OnlineOrderStatus>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | OnlinePlatform>('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const canEdit = access.online === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('online_orders')
      .select('*, customer:online_customers(name), items:online_order_items(*)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    if (platformFilter !== 'all') q = q.eq('platform', platformFilter);
    if (statusFilter !== 'all') q = q.eq('status', statusFilter);
    if (dateFrom) q = q.gte('created_at', `${dateFrom}T00:00:00+07:00`);
    if (dateTo) q = q.lte('created_at', `${dateTo}T23:59:59+07:00`);

    const { data } = await q;
    if (data) {
      setOrders(data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as OnlineOrder),
        customer_name: (d.customer as { name?: string } | null)?.name,
        items: (d.items as OnlineOrderItem[] | undefined) ?? [],
      })));
    }
    setLoading(false);
  }, [activeBranch, platformFilter, statusFilter, dateFrom, dateTo]);

  useEffect(() => { load(); }, [load]);

  const filteredOrders = useMemo(() => {
    if (!search) return orders;
    const s = search.toLowerCase();
    return orders.filter((o) =>
      o.order_number.toLowerCase().includes(s) ||
      (o.customer_name ?? '').toLowerCase().includes(s) ||
      (o.tracking_number ?? '').toLowerCase().includes(s) ||
      (o.items ?? []).some((i) => i.product_name.toLowerCase().includes(s))
    );
  }, [orders, search]);

  const totalSales = useMemo(() => filteredOrders.reduce((s, o) => s + Number(o.total_amount), 0), [filteredOrders]);
  const totalProfit = useMemo(() => filteredOrders.reduce((s, o) => s + Number(o.net_profit), 0), [filteredOrders]);
  const toShipCount = useMemo(() => filteredOrders.filter((o) => o.status === 'pending' || o.status === 'to_ship').length, [filteredOrders]);
  const completedCount = useMemo(() => filteredOrders.filter((o) => o.status === 'completed').length, [filteredOrders]);

  const quickUpdateStatus = async (orderId: string, newStatus: OnlineOrderStatus) => {
    setUpdatingId(orderId);
    const { error } = await supabase.from('online_orders').update({ status: newStatus }).eq('id', orderId);
    if (!error) {
      setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, status: newStatus } : o));
    }
    setUpdatingId(null);
  };

  const deleteOrder = async (order: OnlineOrder) => {
    if (!window.confirm(`ยืนยันลบออเดอร์ ${order.order_number} ? รายการสินค้าภายในออเดอร์จะถูกลบด้วย`)) return;
    setDeletingId(order.id);
    const { error } = await supabase.from('online_orders').delete().eq('id', order.id);
    if (error) {
      window.alert(`ลบออเดอร์ไม่สำเร็จ: ${error.message}`);
    } else {
      setOrders((prev) => prev.filter((item) => item.id !== order.id));
    }
    setDeletingId(null);
  };

  const setQuickDateRange = (days: number) => {
    const today = bangkokToday();
    const from = new Date();
    from.setDate(from.getDate() - days);
    setDateFrom(from.toISOString().split('T')[0]);
    setDateTo(today);
  };

  const clearFilters = () => {
    setStatusFilter('all');
    setPlatformFilter('all');
    setSearch('');
    setDateFrom('');
    setDateTo('');
  };

  const hasActiveFilters = statusFilter !== 'all' || platformFilter !== 'all' || search || dateFrom || dateTo;

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-1 sm:space-y-5 sm:px-2">
      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <StatBox icon={<DollarSign className="h-4 w-4 sm:h-5 sm:w-5" />} label="ยอดขาย" value={fmtBaht(totalSales)} />
        <StatBox icon={<ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5" />} label="จำนวนออเดอร์" value={String(filteredOrders.length)} />
        <div
          className="flex min-h-[96px] flex-col justify-between rounded-[16px] p-3 text-white sm:p-4"
          style={{ background: 'linear-gradient(135deg, #06C755 0%, #05A847 100%)', boxShadow: '0 4px 16px rgba(6,199,85,0.25)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold opacity-90 sm:text-xs">กำไรสุทธิ</span>
            <TrendingUp className="h-4 w-4 opacity-90 sm:h-5 sm:w-5" />
          </div>
          <span className="mt-2 text-xl font-bold sm:text-2xl">{fmtBaht(totalProfit)}</span>
        </div>
        <StatBox icon={<Truck className="h-4 w-4 sm:h-5 sm:w-5" />} label="รอจัดส่ง" value={String(toShipCount)} />
      </div>

      {/* Controls */}
      <div className="flex flex-col gap-3 rounded-[16px] border border-[var(--line)] bg-white p-3 shadow-sm sm:p-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]"
            aria-expanded={filtersOpen}
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--ink)]">
              {filtersOpen ? '−' : '+'}
            </span>
            ตัวกรอง
          </button>

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button onClick={clearFilters} className="text-xs font-medium text-[#05A847] transition hover:opacity-70">ล้าง</button>
            )}
            {canEdit && (
              <button
                onClick={() => setShowQuick(true)}
                className="flex items-center justify-center gap-1.5 rounded-[12px] border border-[#06C755] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#06C755] transition hover:opacity-80 sm:text-sm"
              >
                <Zap className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                ยิงออก (POS)
              </button>
            )}
          </div>
        </div>

        {filtersOpen && (
          <div className="flex flex-col gap-2.5">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--ink-3)' }} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-[var(--line)] bg-white pl-9 text-sm text-[var(--ink)] outline-none transition focus:border-[#06C755] focus:ring-2 focus:ring-[#06C755]/15"
                style={{ padding: '9px 12px 9px 36px', fontSize: '13px' }}
                placeholder="ค้นหาเลขออเดอร์, ลูกค้า, พัสดุ, สินค้า..."
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | OnlineOrderStatus)}
                className="w-full rounded-xl border border-[var(--line)] bg-white px-2.5 py-2.5 text-sm text-[var(--ink)] outline-none transition focus:border-[#06C755] focus:ring-2 focus:ring-[#06C755]/15"
              >
                <option value="all">สถานะทั้งหมด</option>
                <option value="pending">รอดำเนินการ</option>
                <option value="to_ship">รอจัดส่ง</option>
                <option value="shipped">จัดส่งแล้ว</option>
                <option value="completed">สำเร็จ</option>
                <option value="cancelled">ยกเลิก</option>
                <option value="returned">คืนสินค้า</option>
              </select>
              <select
                value={platformFilter}
                onChange={(e) => setPlatformFilter(e.target.value as 'all' | OnlinePlatform)}
                className="w-full rounded-xl border border-[var(--line)] bg-white px-2.5 py-2.5 text-sm text-[var(--ink)] outline-none transition focus:border-[#06C755] focus:ring-2 focus:ring-[#06C755]/15"
              >
                <option value="all">ทุกแพลตฟอร์ม</option>
                <option value="line">LINE</option>
                <option value="tiktok">TikTok</option>
                <option value="shopee">Shopee</option>
                <option value="lazada">Lazada</option>
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-2)]">
                <Calendar className="h-4 w-4" style={{ color: 'var(--ink-3)' }} />
                <span>ช่วงเวลา</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full rounded-xl border border-[var(--line)] bg-white px-2.5 py-2.5 text-sm text-[var(--ink)] outline-none transition focus:border-[#06C755] focus:ring-2 focus:ring-[#06C755]/15"
                  placeholder="จาก"
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full rounded-xl border border-[var(--line)] bg-white px-2.5 py-2.5 text-sm text-[var(--ink)] outline-none transition focus:border-[#06C755] focus:ring-2 focus:ring-[#06C755]/15"
                  placeholder="ถึง"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button onClick={() => setQuickDateRange(0)} className="rounded-full bg-[#E7F7EE] px-2.5 py-1 text-[10px] font-medium text-[#05A847] sm:text-xs">วันนี้</button>
                <button onClick={() => setQuickDateRange(7)} className="rounded-full bg-[#E7F7EE] px-2.5 py-1 text-[10px] font-medium text-[#05A847] sm:text-xs">7 วัน</button>
                <button onClick={() => setQuickDateRange(30)} className="rounded-full bg-[#E7F7EE] px-2.5 py-1 text-[10px] font-medium text-[#05A847] sm:text-xs">30 วัน</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Orders list */}
      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-t-transparent" style={{ borderColor: '#06C755', borderTopColor: 'transparent' }} />
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-[16px] p-8" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>
          <EmptyState icon={<ShoppingCart className="h-8 w-8" />} title={hasActiveFilters ? "ไม่พบออเดอร์ที่ตรงกับตัวกรอง" : "ยังไม่มีออเดอร์"} />
        </div>
      ) : (
        <div className="space-y-2">
          {filteredOrders.map((o) => {
            const currentIdx = STATUS_FLOW.indexOf(o.status);
            const nextStatus = currentIdx >= 0 && currentIdx < STATUS_FLOW.length - 1 ? STATUS_FLOW[currentIdx + 1] : null;
            const isUpdating = updatingId === o.id;
            const isCompleted = o.status === 'completed';
            return (
              <div
                key={o.id}
                className="rounded-[16px] border border-[var(--line)] bg-white p-3 shadow-sm sm:p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold sm:text-xs"
                      style={{
                        background: o.platform === 'line' ? '#E7F7EE' : '#FDECE0',
                        color: o.platform === 'line' ? '#2FA86B' : '#E35D25',
                      }}
                    >
                      {PLATFORM_LABELS[o.platform] ?? o.platform}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[var(--ink)]">{o.order_number}</p>
                      <p className="truncate text-[11px] text-[var(--ink-2)] sm:text-xs">
                        {o.customer_name ?? 'ไม่ระบุลูกค้า'} · {new Date(o.created_at).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                      </p>
                      {canEdit && (
                        <button
                          onClick={() => { setEditOrder(o); setShowModal(true); }}
                          className="mt-0.5 text-[11px] font-semibold text-[#06C755] transition hover:opacity-70 sm:text-xs"
                        >
                          แก้ไข
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span
                      className="flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold sm:text-xs"
                      style={{
                        background: isCompleted ? '#E7F7EE' : o.status === 'cancelled' ? '#FCEEED' : '#FDECE0',
                        color: isCompleted ? '#2FA86B' : o.status === 'cancelled' ? '#E0554F' : '#E35D25',
                      }}
                    >
                      {isCompleted && <span className="h-1.5 w-1.5 rounded-full" style={{ background: '#2FA86B' }} />}
                      {STATUS_LABELS[o.status]}
                    </span>
                    <span className="text-base font-bold text-[var(--ink)] sm:text-lg">{fmtBaht(Number(o.total_amount))}</span>
                    {o.items && o.items.length > 0 && (
                      <button
                        onClick={() => setExpanded(expanded === o.id ? null : o.id)}
                        className="flex items-center gap-1 rounded-full bg-[var(--bg)] px-2.5 py-1 text-[10px] text-[var(--ink-2)] transition hover:opacity-70 sm:text-xs"
                      >
                        <Package className="h-3 w-3" />
                        {o.items.length} รายการ
                      </button>
                    )}
                    {canEdit && (
                      <button
                        onClick={() => deleteOrder(o)}
                        disabled={deletingId === o.id}
                        className="rounded-full p-2 transition hover:opacity-70 disabled:opacity-50"
                        style={{ color: '#E0554F', background: '#FCEEED' }}
                        title="ลบออเดอร์"
                        aria-label={`ลบออเดอร์ ${o.order_number}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {canEdit && o.status !== 'completed' && o.status !== 'cancelled' && o.status !== 'returned' && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: 'var(--line)' }}>
                    <span className="flex items-center gap-1 text-[10px] text-[var(--ink-3)] sm:text-xs"><Clock className="h-3 w-3" /> อัปเดตสถานะ:</span>
                    {nextStatus && (
                      <button
                        onClick={() => quickUpdateStatus(o.id, nextStatus)}
                        disabled={isUpdating}
                        className="rounded-full bg-[#06C755] px-3 py-1 text-[10px] font-medium text-white transition hover:opacity-90 disabled:opacity-50 sm:text-xs"
                      >
                        {isUpdating ? 'กำลังอัปเดต...' : STATUS_LABELS[nextStatus]}
                      </button>
                    )}
                    {STATUS_FLOW.filter((s) => s !== o.status && s !== nextStatus).map((s) => (
                      <button
                        key={s}
                        onClick={() => quickUpdateStatus(o.id, s)}
                        disabled={isUpdating}
                        className="rounded-full bg-[var(--bg)] px-3 py-1 text-[10px] text-[var(--ink-2)] transition hover:opacity-70 disabled:opacity-50 sm:text-xs"
                      >
                        {STATUS_LABELS[s]}
                      </button>
                    ))}
                    <button
                      onClick={() => quickUpdateStatus(o.id, 'cancelled')}
                      disabled={isUpdating}
                      className="ml-auto rounded-full px-3 py-1 text-[10px] text-[#E0554F] transition hover:opacity-70 disabled:opacity-50 sm:text-xs"
                      style={{ background: '#FCEEED' }}
                    >
                      ยกเลิก
                    </button>
                  </div>
                )}

                {expanded === o.id && o.items && o.items.length > 0 && (
                  <div className="mt-3 overflow-x-auto border-t pt-3" style={{ borderColor: 'var(--line)' }}>
                    <table className="min-w-[520px] w-full text-sm">
                      <thead>
                        <tr className="text-left text-[10px] text-[var(--ink-3)] sm:text-xs">
                          <th className="pb-2 pr-3">สินค้า</th>
                          <th className="pb-2 pr-3">จำนวน</th>
                          <th className="pb-2 pr-3">ราคา/หน่วย</th>
                          <th className="pb-2 pr-3">ส่วนลด</th>
                          <th className="pb-2">รวม</th>
                        </tr>
                      </thead>
                      <tbody>
                        {o.items.map((item) => (
                          <tr key={item.id} style={{ borderTop: '1px solid var(--bg)' }}>
                            <td className="py-1.5 pr-3 text-[11px] text-[var(--ink)] sm:text-xs">{item.product_name}</td>
                            <td className="py-1.5 pr-3 font-mono text-[10px] sm:text-xs">{item.quantity}</td>
                            <td className="py-1.5 pr-3 font-mono text-[10px] sm:text-xs">{fmtBaht(Number(item.unit_price))}</td>
                            <td className="py-1.5 pr-3 font-mono text-[10px] sm:text-xs">{fmtBaht(Number(item.discount))}</td>
                            <td className="py-1.5 font-mono text-[10px] sm:text-xs">{fmtBaht(Number(item.subtotal))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="mt-2 flex flex-col gap-1 text-[10px] text-[var(--ink-2)] sm:flex-row sm:justify-between sm:text-xs">
                      <span>ค่าส่ง: {fmtBaht(Number(o.shipping_cost))} · ค่าธรรมเนียม: {fmtBaht(Number(o.platform_fee))}</span>
                      <span>กำไรสุทธิ: {fmtBaht(Number(o.net_profit))}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <OnlineOrderModal
          editOrder={editOrder}
          platformFilter={platformFilter}
          onClose={() => setShowModal(false)}
          onSaved={() => { setShowModal(false); load(); }}
        />
      )}
      {showQuick && (
        <QuickOrderModal
          onClose={() => setShowQuick(false)}
          onSaved={() => { setShowQuick(false); load(); }}
        />
      )}
    </div>
  );
}

function StatBox({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex min-h-[96px] flex-col justify-between rounded-[16px] border border-[var(--line)] bg-white p-3 shadow-sm sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold text-[var(--ink-2)] sm:text-xs">{label}</span>
        <span className="text-[var(--ink-3)]">{icon}</span>
      </div>
      <span className="mt-2 text-xl font-bold text-[var(--ink)] sm:text-2xl">{value}</span>
    </div>
  );
}
