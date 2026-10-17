import { useState, useEffect, useCallback, useMemo } from 'react';
import { Boxes, Plus, AlertTriangle, Edit, Calendar, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, StatCard, Pagination } from '@/components/ui';
import type { Lot, LotType } from '@/lib/types';
import { LotForm } from './LotForm';

export function LotManagement() {
  const { activeBranch, access } = useAuth();
  const [lots, setLots] = useState<(Lot & { product_name?: string; variant_name?: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [filterType, setFilterType] = useState<'all' | LotType>('all');
  const [editingExpiry, setEditingExpiry] = useState<string | null>(null);
  const [expiryValue, setExpiryValue] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [totalItems, setTotalItems] = useState(0);
  const tableTopRef = useCallback(() => document.getElementById('lot-top'), []);

  const canEdit = access.stock === 'full';

  const loadLots = useCallback(async () => {
    setLoading(true);
    const offset = Math.max(0, (page - 1) * pageSize);
    let q = supabase
      .from('lots')
      .select('*, product:products(name), variant:product_variants(name)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    if (filterType !== 'all') q = q.eq('lot_type', filterType);
    const { data, count } = await q;
    if (data) {
      setLots(data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as Lot),
        product_name: (d.product as { name?: string } | null)?.name,
        variant_name: (d.variant as { name?: string } | null)?.name,
      })));
    }
    if (count !== null && count !== undefined) setTotalItems(count);
    setLoading(false);
  }, [activeBranch, filterType, page, pageSize]);

  useEffect(() => { loadLots(); }, [loadLots]);

  useEffect(() => {
    supabase.rpc('auto_maintain_lots').then(({ error }) => {
      if (!error) loadLots();
    });
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel('lot-management-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lots' }, () => {
        loadLots();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadLots]);

  const oldCount = lots.filter((l) => l.lot_type === 'old').length;
  const newCount = lots.filter((l) => l.lot_type === 'new').length;
  const expiringCount = lots.filter((l) => {
    if (!l.expiry_date) return false;
    const days = (new Date(l.expiry_date).getTime() - Date.now()) / 86400000;
    return days <= 30 && days >= 0;
  }).length;

  const sortedLots = useMemo(() => {
    return [...lots].sort((a, b) => {
      const aDays = a.expiry_date ? (new Date(a.expiry_date).getTime() - Date.now()) / 86400000 : Infinity;
      const bDays = b.expiry_date ? (new Date(b.expiry_date).getTime() - Date.now()) / 86400000 : Infinity;
      return aDays - bDays;
    });
  }, [lots]);

  const getExpiryStatus = (expiryDate: string | null): 'normal' | 'expiring' | 'expired' => {
    if (!expiryDate) return 'normal';
    const days = (new Date(expiryDate).getTime() - Date.now()) / 86400000;
    if (days < 0) return 'expired';
    if (days <= 30) return 'expiring';
    return 'normal';
  };

  const formatExpiryShort = (dateStr: string): string => {
    const d = new Date(dateStr);
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`;
  };

  const saveExpiry = async (lotId: string) => {
    await supabase.from('lots').update({ expiry_date: expiryValue || null }).eq('id', lotId);
    setEditingExpiry(null);
    loadLots();
  };

  const handlePageChange = (p: number) => {
    setPage(p);
    document.getElementById('lot-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePageSizeChange = (n: number) => {
    setPageSize(n);
    setPage(1);
    document.getElementById('lot-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      <div id="lot-top" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="ล็อตเก่า" value={String(oldCount)} hint="ในหน้านี้" icon={<Boxes className="h-5 w-5" />} animate />
        <StatCard label="ล็อตใหม่" value={String(newCount)} hint="ในหน้านี้" icon={<Boxes className="h-5 w-5" />} variant="dark" animate />
        <StatCard label="ใกล้หมดอายุ" value={String(expiringCount)} hint="ล็อต (30 วัน)" icon={<AlertTriangle className="h-5 w-5" />} animate />
      </div>

      <div className="flex items-center justify-between">
        <div className="flex rounded-pill bg-surface-soft p-1">
          {(['all', 'old', 'new'] as const).map((t) => (
            <button
              key={t}
              onClick={() => { setFilterType(t); setPage(1); }}
              className={`rounded-pill px-4 py-1.5 text-xs font-medium transition ${
                filterType === t
                  ? t === 'old'
                    ? 'bg-accent-500 text-white shadow-primary-btn'
                    : t === 'new'
                      ? 'bg-success-500 text-white shadow-primary-btn'
                      : 'bg-primary-900 text-primary-50 shadow-primary-btn'
                  : 'text-surface-600 hover:text-primary-700'
              }`}
            >
              {t === 'all' ? 'ทั้งหมด' : t === 'old' ? 'เก่า' : 'ใหม่'}
            </button>
          ))}
        </div>
        <span className="text-xs text-surface-400">ทั้งหมด {totalItems.toLocaleString('th-TH')} ล็อต</span>
        {canEdit && (
          <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มล็อต</Button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
        </div>
      ) : lots.length === 0 ? (
        <Card><EmptyState icon={<Boxes className="h-8 w-8" />} title="ยังไม่มีล็อต" /></Card>
      ) : (
        <div className="space-y-3">
          {sortedLots.map((l, idx) => {
            const isExpiring = l.expiry_date && (new Date(l.expiry_date).getTime() - Date.now()) / 86400000 <= 30;
            const isExpired = l.expiry_date && new Date(l.expiry_date) < new Date();
            const expiryStatus = getExpiryStatus(l.expiry_date);
            const lotLabel = l.lot_number || `ล็อตที่ ${idx + 1}`;
            const lotBadgeClass = expiryStatus === 'expired'
              ? 'bg-error-100 text-error-700'
              : expiryStatus === 'expiring'
                ? 'bg-accent-100 text-accent-700'
                : l.lot_type === 'old'
                  ? 'bg-surface-200 text-surface-600'
                  : 'bg-success-100 text-success-700';
            const expiryTextClass = expiryStatus === 'expired'
              ? 'text-error-600'
              : expiryStatus === 'expiring'
                ? 'text-accent-600'
                : 'text-surface-500';
            return (
              <Card key={l.id} animate>
                <CardBody className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`flex flex-col items-center justify-center rounded-pill px-3 py-1.5 ${lotBadgeClass}`}>
                      <span className="text-xs font-medium">{l.lot_type === 'old' ? 'เก่า' : 'ใหม่'}</span>
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-primary-900">
                        {l.product_name ?? '—'}
                        {l.variant_name ? ` (${l.variant_name})` : ''}
                      </p>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-medium text-surface-600">{lotLabel}</span>
                        <span className="text-surface-300">·</span>
                        <span className="font-mono text-surface-500">ต้นทุน ฿{Number(l.cost_price).toLocaleString('th-TH')}</span>
                        <span className="text-surface-300">·</span>
                        <span className="font-mono text-surface-500">ขาย ฿{Number(l.sell_price).toLocaleString('th-TH')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className={`flex items-center gap-1 ${expiryTextClass}`}>
                          <Calendar className="h-3 w-3" />
                          {editingExpiry === l.id ? (
                            <div className="flex items-center gap-1">
                              <input type="date" value={expiryValue} onChange={(e) => setExpiryValue(e.target.value)} className="input-field text-xs w-36" />
                              <Button size="sm" onClick={() => saveExpiry(l.id)}>บันทึก</Button>
                            </div>
                          ) : (
                            <button
                              onClick={() => { if (canEdit) { setEditingExpiry(l.id); setExpiryValue(l.expiry_date ?? ''); } }}
                              className={`text-xs ${canEdit ? 'cursor-pointer hover:text-primary-700' : ''}`}
                            >
                              {l.expiry_date ? `หมดอายุ ${formatExpiryShort(l.expiry_date)}` : 'ไม่มีวันหมดอายุ'}
                              {canEdit && <Edit className="ml-1 inline h-2.5 w-2.5" />}
                            </button>
                          )}
                        </div>
                        {expiryStatus === 'expiring' && <Badge tone="warning" className="text-[8px]">ใกล้หมดอายุ</Badge>}
                        {expiryStatus === 'expired' && <Badge tone="error" className="text-[8px]">หมดอายุแล้ว</Badge>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge tone={l.quantity > 0 ? 'primary' : 'error'} dot>{l.quantity} หน่วย</Badge>
                    {canEdit && (
                      <button
                        onClick={async () => {
                          if (!confirm(`ลบล็อต "${l.lot_number ?? l.product_name}" ใช่ไหม? ไม่สามารถยกเลิกได้`)) return;
                          await supabase.from('lots').delete().eq('id', l.id);
                          loadLots();
                        }}
                        className="rounded-lg p-1.5 text-surface-400 transition hover:bg-error-50 hover:text-error-600"
                        title="ลบล็อต"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {!loading && totalItems > 0 && (
        <Pagination
          totalItems={totalItems}
          currentPage={page}
          itemsPerPage={pageSize}
          onPageChange={handlePageChange}
          onItemsPerPageChange={handlePageSizeChange}
          pageSizeOptions={[25, 50, 100, 200, 500, 1000]}
          label="ล็อต"
        />
      )}

      {showForm && (
        <LotForm onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); loadLots(); }} />
      )}
    </div>
  );
}
