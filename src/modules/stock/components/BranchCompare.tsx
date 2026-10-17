import { useState, useEffect, useCallback } from 'react';
import { GitCompare, Package, AlertTriangle, TrendingUp } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, StatCard, EmptyState } from '@/components/ui';
import type { Branch, Lot } from '@/lib/types';

interface BranchStock {
  branch: Branch;
  totalProducts: number;
  totalQuantity: number;
  totalValue: number;
  lowStockCount: number;
  expiringSoon: number;
}

export function BranchCompare() {
  const { branches } = useAuth();
  const [data, setData] = useState<BranchStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'quantity' | 'value' | 'products' | 'lowStock'>('value');

  const load = useCallback(async () => {
    setLoading(true);
    const { data: lots } = await supabase.from('lots').select('*, product:products(name, min_stock_alert)');
    const { count: productCount } = await supabase.from('products').select('id', { count: 'exact' }).limit(1);

    const lotList = (lots ?? []) as (Lot & { product?: { name: string; min_stock_alert: number } })[];
    const totalProducts = productCount ?? 0;

    const result: BranchStock[] = branches.map((b) => {
      const branchLots = lotList.filter((l) => l.branch_id === b.id);
      const totalQuantity = branchLots.reduce((s, l) => s + l.quantity, 0);
      const totalValue = branchLots.reduce((s, l) => s + l.quantity * Number(l.cost_price), 0);
      const lowStockCount = branchLots.filter((l) => {
        return l.product && l.product.min_stock_alert > 0 && l.quantity < l.product.min_stock_alert;
      }).length;
      const now = new Date();
      const threshold = new Date();
      threshold.setDate(threshold.getDate() + 30);
      const expiringSoon = branchLots.filter((l) =>
        l.expiry_date && new Date(l.expiry_date) <= threshold && new Date(l.expiry_date) >= now,
      ).length;

      return {
        branch: b,
        totalProducts,
        totalQuantity,
        totalValue,
        lowStockCount,
        expiringSoon,
      };
    });

    setData(result);
    setLoading(false);
  }, [branches]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel('branch-compare-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lots' }, () => {
        load();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        load();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [load]);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
      </div>
    );
  }

  if (branches.length <= 1) {
    return (
      <Card>
        <EmptyState
          icon={<GitCompare className="h-8 w-8" />}
          title="ต้องมีอย่างน้อย 2 สาขา"
          description="เปรียบเทียบสต็อกข้ามสาขาได้เมื่อมีหลายสาขาที่คุณเข้าถึงได้"
        />
      </Card>
    );
  }

  const sorted = [...data].sort((a, b) => {
    switch (sortBy) {
      case 'quantity': return b.totalQuantity - a.totalQuantity;
      case 'value': return b.totalValue - a.totalValue;
      case 'products': return b.totalProducts - a.totalProducts;
      case 'lowStock': return a.lowStockCount - b.lowStockCount;
    }
  });

  const maxQuantity = Math.max(...data.map((d) => d.totalQuantity), 1);
  const maxValue = Math.max(...data.map((d) => d.totalValue), 1);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="label-mono">เปรียบเทียบสต็อกข้ามสาขา</p>
          <p className="mt-1 text-sm text-surface-500">เปรียบเทียบสต็อกทั้งหมด {branches.length} สาขาในหน้าเดียว</p>
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="input-field w-40 text-sm"
        >
          <option value="value">เรียงตามมูลค่า</option>
          <option value="quantity">เรียงตามจำนวน</option>
          <option value="products">เรียงตามจำนวนสินค้า</option>
          <option value="lowStock">เรียงตามสต็อกต่ำ</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="สาขาทั้งหมด" value={String(branches.length)} hint="สาขา" icon={<GitCompare className="h-5 w-5" />} animate />
        <StatCard label="สต็อกรวม" value={data.reduce((s, d) => s + d.totalQuantity, 0).toLocaleString('th-TH')} hint="หน่วย" icon={<Package className="h-5 w-5" />} animate />
        <StatCard label="มูลค่ารวม" value={`฿${data.reduce((s, d) => s + d.totalValue, 0).toLocaleString('th-TH')}`} hint="บาท" icon={<TrendingUp className="h-5 w-5" />} animate />
        <StatCard label="สต็อกต่ำรวม" value={String(data.reduce((s, d) => s + d.lowStockCount, 0))} hint="รายการ" icon={<AlertTriangle className="h-5 w-5" />} variant="dark" animate />
      </div>

      <Card animate>
        <CardBody>
          <p className="label-mono mb-4">สต็อกตามสาขา</p>
          <div className="space-y-4">
            {sorted.map((d, idx) => {
              const qtyPct = (d.totalQuantity / maxQuantity) * 100;
              const valPct = (d.totalValue / maxValue) * 100;
              return (
                <div key={d.branch.id} className="rounded-card border border-surface-100 p-4">
                  {/* Branch header: name on left, out-of-stock badge on right */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-100 font-mono text-sm font-medium text-primary-700">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-primary-900 truncate">{d.branch.name}</p>
                        <p className="font-mono text-xs text-surface-400">{d.branch.short_code}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {d.lowStockCount > 0 && <Badge tone="error" dot>{d.lowStockCount} ต่ำ</Badge>}
                      {d.expiringSoon > 0 && <Badge tone="warning" dot>{d.expiringSoon} ใกล้หมดอายุ</Badge>}
                    </div>
                  </div>

                  {/* Stats: 3-col grid to prevent overflow on mobile */}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-card bg-surface-50 px-2 py-1.5 text-center">
                      <p className="text-[9px] uppercase tracking-wide text-surface-400">สินค้า</p>
                      <p className="font-mono text-xs font-semibold text-primary-900 tabular-nums break-all">{d.totalProducts.toLocaleString('th-TH')}</p>
                    </div>
                    <div className="rounded-card bg-surface-50 px-2 py-1.5 text-center">
                      <p className="text-[9px] uppercase tracking-wide text-surface-400">หน่วย</p>
                      <p className="font-mono text-xs font-semibold text-primary-900 tabular-nums break-all">{d.totalQuantity.toLocaleString('th-TH')}</p>
                    </div>
                    <div className="rounded-card bg-surface-50 px-2 py-1.5 text-center">
                      <p className="text-[9px] uppercase tracking-wide text-surface-400">มูลค่า</p>
                      <p className="font-mono text-xs font-semibold text-primary-900 tabular-nums break-all">฿{d.totalValue.toLocaleString('th-TH')}</p>
                    </div>
                  </div>

                  {/* Progress bars */}
                  <div className="mt-3 space-y-2">
                    <div>
                      <div className="flex justify-between text-xs text-surface-400">
                        <span>จำนวนสต็อก</span>
                        <span className="font-mono text-[10px] sm:text-xs break-all">{d.totalQuantity.toLocaleString('th-TH')}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-100">
                        <div className="h-full rounded-full bg-primary-500 transition-all duration-500" style={{ width: `${qtyPct}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-surface-400">
                        <span>มูลค่าสต็อก</span>
                        <span className="font-mono text-[10px] sm:text-xs break-all">฿{d.totalValue.toLocaleString('th-TH')}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-100">
                        <div className="h-full rounded-full bg-success-500 transition-all duration-500" style={{ width: `${valPct}%` }} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
