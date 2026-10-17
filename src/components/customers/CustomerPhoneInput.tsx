import { useState, useEffect, useCallback } from 'react';
import { Phone, Star, Sparkles, X, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Badge } from '@/components/ui';

export interface CustomerLookupResult {
  customerId: string;
  name: string | null;
  isRegular: boolean;
  purchaseCount: number;
  frequentProducts: { product_name: string; frequency: number; product_id: string | null }[];
}

export function CustomerPhoneInput({
  phone,
  onPhoneChange,
  onCustomerResolved,
  onAddFrequentProduct,
}: {
  phone: string;
  onPhoneChange: (v: string) => void;
  onCustomerResolved: (c: CustomerLookupResult | null) => void;
  onAddFrequentProduct?: (productName: string, productId: string | null) => void;
}) {
  const [lookupResult, setLookupResult] = useState<CustomerLookupResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [showFrequent, setShowFrequent] = useState(false);

  const lookup = useCallback(async (phoneVal: string) => {
    if (phoneVal.length < 8) {
      setLookupResult(null);
      onCustomerResolved(null);
      return;
    }
    setLoading(true);
    try {
      // Find or check customer by phone
      const { data: existing } = await supabase
        .from('customers')
        .select('id, name, phone')
        .eq('phone', phoneVal)
        .maybeSingle();

      let customerId = existing?.id as string | null;
      const customerName = existing?.name ?? null;

      // Count online orders by this customer
      let onlineItems: { product_name: string; product_id: string | null }[] = [];
      if (customerId) {
        const { data: orders } = await supabase
          .from('online_orders')
          .select('id')
          .eq('customer_id', customerId);
        const orderIds = (orders ?? []).map((o) => (o as { id: string }).id);
        if (orderIds.length > 0) {
          const { data: items } = await supabase
            .from('online_order_items')
            .select('product_name, product_id')
            .in('online_order_id', orderIds);
          onlineItems = (items ?? []) as { product_name: string; product_id: string | null }[];
        }
      }

      // Also count sales_records by phone
      const { data: salesRecs } = await supabase
        .from('sales_records')
        .select('id, date')
        .eq('customer_phone', phoneVal)
        .order('date', { ascending: false })
        .limit(50);

      const salesCount = salesRecs?.length ?? 0;
      const onlineCount = onlineItems.length > 0 ? new Set(onlineItems.map((i) => i.product_name)).size : 0;
      const totalPurchases = salesCount + (customerId ? onlineItems.length : 0);

      // Compute frequent products from online order items
      const productFreq = new Map<string, { frequency: number; product_id: string | null }>();
      for (const item of onlineItems) {
        const key = item.product_name;
        if (!productFreq.has(key)) productFreq.set(key, { frequency: 0, product_id: item.product_id });
        productFreq.get(key)!.frequency++;
      }
      const frequentProducts = Array.from(productFreq.entries())
        .map(([name, info]) => ({ product_name: name, frequency: info.frequency, product_id: info.product_id }))
        .sort((a, b) => b.frequency - a.frequency)
        .slice(0, 5);

      // Check if regular: 3+ purchases in last 3 months
      const threeMonthsAgo = new Date();
      threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
      const recentSales = (salesRecs ?? []).filter((r) => new Date((r as { date: string }).date) >= threeMonthsAgo).length;
      const isRegular = recentSales >= 3 || totalPurchases >= 5;

      if (customerId) {
        setLookupResult({ customerId, name: customerName, isRegular, purchaseCount: totalPurchases, frequentProducts });
        onCustomerResolved({ customerId, name: customerName, isRegular, purchaseCount: totalPurchases, frequentProducts });
      } else if (totalPurchases > 0) {
        // Has sales history but no customer record yet
        setLookupResult({ customerId: '', name: null, isRegular, purchaseCount: totalPurchases, frequentProducts });
        onCustomerResolved({ customerId: '', name: null, isRegular, purchaseCount: totalPurchases, frequentProducts });
      } else {
        setLookupResult({ customerId: '', name: null, isRegular: false, purchaseCount: 0, frequentProducts: [] });
        onCustomerResolved({ customerId: '', name: null, isRegular: false, purchaseCount: 0, frequentProducts: [] });
      }
    } catch {
      setLookupResult(null);
      onCustomerResolved(null);
    }
    setLoading(false);
  }, [onCustomerResolved]);

  useEffect(() => {
    const timer = setTimeout(() => lookup(phone), 350);
    return () => clearTimeout(timer);
  }, [phone, lookup]);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <label className="label-mono">เบอร์โทรลูกค้า</label>
          <div className="relative mt-1">
            <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
            <input
              type="tel"
              value={phone}
              onChange={(e) => onPhoneChange(e.target.value)}
              className="input-field pl-9"
              placeholder="0812345678"
            />
            {loading && (
              <div className="absolute right-3 top-1/2 h-3 w-3 -translate-y-1/2 animate-spin rounded-full border border-primary-700 border-t-transparent" />
            )}
          </div>
        </div>
      </div>

      {lookupResult && lookupResult.purchaseCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {lookupResult.isRegular ? (
            <Badge tone="primary" dot>
              <Star className="h-3 w-3" /> ลูกค้าประจำ
            </Badge>
          ) : (
            <Badge tone="info" dot>
              ลูกค้าเก่า
            </Badge>
          )}
          <span className="font-mono text-xs text-surface-500">
            ซื้อ {lookupResult.purchaseCount} ครั้ง
          </span>
          {lookupResult.frequentProducts.length > 0 && (
            <button
              onClick={() => setShowFrequent(!showFrequent)}
              className="flex items-center gap-1 rounded-pill bg-surface-soft px-2 py-1 text-xs text-primary-700 transition hover:bg-surface-100"
            >
              <Sparkles className="h-3 w-3" /> สินค้าที่ซื้อประจำ ({lookupResult.frequentProducts.length})
            </button>
          )}
        </div>
      )}

      {lookupResult && lookupResult.purchaseCount === 0 && phone.length >= 8 && !loading && (
        <Badge tone="warning" dot>
          <Sparkles className="h-3 w-3" /> ลูกค้าใหม่
        </Badge>
      )}

      {showFrequent && lookupResult && lookupResult.frequentProducts.length > 0 && onAddFrequentProduct && (
        <div className="rounded-card border border-surface-100 bg-surface-soft p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="font-mono text-xs uppercase tracking-wider text-surface-400">สินค้าที่ลูกค้าซื้อประจำ</p>
            <button onClick={() => setShowFrequent(false)} className="text-surface-400 hover:text-surface-600">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-1.5">
            {lookupResult.frequentProducts.map((fp, i) => (
              <button
                key={i}
                onClick={() => onAddFrequentProduct(fp.product_name, fp.product_id)}
                className="flex w-full items-center justify-between rounded-pill bg-white px-3 py-2 text-left transition hover:bg-primary-50"
              >
                <span className="text-sm text-primary-900">{fp.product_name}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-surface-400">ซื้อ {fp.frequency}x</span>
                  <Plus className="h-3.5 w-3.5 text-primary-600" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Helper: create customer record on first purchase
export async function ensureCustomer(phone: string, name?: string | null, branchId?: string): Promise<string | null> {
  if (!phone || phone.length < 8) return null;
  const { data: existing } = await supabase
    .from('customers')
    .select('id')
    .eq('phone', phone)
    .maybeSingle();
  if (existing) return (existing as { id: string }).id;
  const { data: created } = await supabase
    .from('customers')
    .insert({ phone, name: name ?? null, branch_id: branchId ?? null })
    .select('id')
    .single();
  return created ? (created as { id: string }).id : null;
}
