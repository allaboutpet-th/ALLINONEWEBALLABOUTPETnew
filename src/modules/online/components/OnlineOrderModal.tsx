import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Zap, Search, Plus, UserPlus, History, ScanLine, ShoppingCart,
  Minus, X, Package, Truck, Gift, Camera, Check, Save, Trash2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { OnlineCustomer, OnlineOrder, OnlineOrderItem, OnlinePlatform, OnlineOrderStatus, Product, Lot, Promotion } from '@/lib/types';
import { bangkokToday } from '@/lib/timezone';

interface QuickOrderModalProps {
  onClose: () => void;
  onSaved: () => void;
}

interface OnlineOrderModalProps {
  editOrder: OnlineOrder | null;
  platformFilter: 'all' | OnlinePlatform;
  onClose: () => void;
  onSaved: () => void;
}

const STATUS_OPTIONS: { value: OnlineOrderStatus; label: string }[] = [
  { value: 'pending', label: 'รอดำเนินการ' },
  { value: 'to_ship', label: 'รอจัดส่ง' },
  { value: 'shipped', label: 'จัดส่งแล้ว' },
  { value: 'completed', label: 'สำเร็จ' },
  { value: 'cancelled', label: 'ยกเลิก' },
  { value: 'returned', label: 'คืนสินค้า' },
];

interface CartItem {
  product_id: string;
  product_name: string;
  product_sku: string | null;
  product_barcode: string | null;
  quantity: number;
  unit_price: number;
  cost_price: number;
  discount: number;
  discount_type: 'baht' | 'percent';
  subtotal: number;
  stock_after: number | null;
}

const EMBER = '#06C755';
const EMBER_WASH = '#E7F7EE';
const INK = 'var(--ink)';
const INK_SOFT = 'var(--ink-2)';
const INK_FAINT = 'var(--ink-3)';
const LINE_COLOR = 'var(--line)';
const GREEN = '#05A847';
const PAPER = 'var(--bg)';
const PANEL = 'var(--surface)';

const fmtBaht = (v: number) => `฿${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function normalizeSearch(s: string): string {
  return s.trim().toLowerCase().replace(/^0+/, '');
}

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const normalized = normalizeSearch(query);
  const idx = text.toLowerCase().indexOf(normalized);
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span style={{ color: EMBER, fontWeight: 600 }}>{text.slice(idx, idx + normalized.length)}</span>
      {text.slice(idx + normalized.length)}
    </>
  );
}

export function QuickOrderModal({ onClose, onSaved }: QuickOrderModalProps) {
  const { activeBranch, user } = useAuth();
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [customers, setCustomers] = useState<OnlineCustomer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [lots, setLots] = useState<Record<string, Lot[]>>({});
  const [stockMap, setStockMap] = useState<Record<string, number>>({});
  const [cart, setCart] = useState<CartItem[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [exactMatchAdded, setExactMatchAdded] = useState(false);
  const [billDiscount, setBillDiscount] = useState('0');
  const [billDiscountType, setBillDiscountType] = useState<'baht' | 'percent'>('baht');
  const [customerOrders, setCustomerOrders] = useState<(OnlineOrder & { items?: OnlineOrderItem[] })[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [appliedPromoId, setAppliedPromoId] = useState<string | null>(null);
  const [shippingCarrier, setShippingCarrier] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [shippingCost, setShippingCost] = useState('0');
  const [freeShipping, setFreeShipping] = useState(false);
  const [customerAvatarUrl, setCustomerAvatarUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    let cq = supabase.from('online_customers').select('*').order('name').limit(100);
    if (activeBranch) cq = cq.eq('branch_id', activeBranch.id);
    const { data: custData } = await cq;
    if (custData) setCustomers(custData as OnlineCustomer[]);

    let pmq = supabase.from('promotions').select('*').eq('is_active', true).gte('start_date', '2000-01-01').or(`end_date.is.null,end_date.gte.${bangkokToday()}`);
    if (activeBranch) pmq = pmq.eq('branch_id', activeBranch.id);
    const { data: promoData } = await pmq;
    if (promoData) setPromotions(promoData as Promotion[]);

    let pq = supabase.from('products').select('*').eq('status', 'active').order('name').limit(200);
    const { data: prodData } = await pq;
    if (prodData) {
      setProducts(prodData as Product[]);
      const lotMap: Record<string, Lot[]> = {};
      const sMap: Record<string, number> = {};
      for (const p of prodData as Product[]) {
        let lq = supabase.from('lots').select('*').eq('product_id', p.id).gt('quantity', 0).order('created_at', { ascending: true });
        if (activeBranch) lq = lq.eq('branch_id', activeBranch.id);
        const { data: lotData } = await lq;
        if (lotData && lotData.length > 0) {
          lotMap[p.id] = lotData as Lot[];
          sMap[p.id] = lotData.reduce((sum, l) => sum + Number(l.quantity), 0);
        } else {
          sMap[p.id] = 0;
        }
      }
      setLots(lotMap);
      setStockMap(sMap);
    }
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!selectedCustomerId) { setCustomerOrders([]); return; }
    supabase.from('online_orders').select('*, items:online_order_items(*)').eq('customer_id', selectedCustomerId).order('created_at', { ascending: false }).limit(5)
      .then(({ data }) => { if (data) setCustomerOrders(data as (OnlineOrder & { items?: OnlineOrderItem[] })[]); });
  }, [selectedCustomerId]);

  const reorder = (order: OnlineOrder & { items?: OnlineOrderItem[] }) => {
    if (!order.items || order.items.length === 0) return;
    const newCart: CartItem[] = [];
    for (const item of order.items) {
      const existing = newCart.find((c) => c.product_id === item.product_id);
      if (existing) {
        existing.quantity += item.quantity;
        existing.subtotal = existing.quantity * existing.unit_price - existing.discount;
      } else {
        const prod = products.find((p) => p.id === item.product_id);
        newCart.push({
          product_id: item.product_id,
          product_name: item.product_name,
          product_sku: prod?.sku ?? null,
          product_barcode: prod?.barcode ?? null,
          quantity: item.quantity,
          unit_price: Number(item.unit_price),
          cost_price: Number(item.cost_price),
          discount: Number(item.discount),
          discount_type: 'baht',
          subtotal: Number(item.subtotal),
          stock_after: stockMap[item.product_id ?? ''] ?? null,
        });
      }
    }
    setCart(newCart);
  };

  const applyPromotion = (promo: Promotion) => {
    setBillDiscount(String(promo.discount_value));
    setBillDiscountType(promo.discount_type === 'percent' ? 'percent' : 'baht');
    setAppliedPromoId(promo.id);
  };

  const filteredCustomers = customers.filter((c) =>
    c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
    (c.phone ?? '').includes(customerSearch)
  );

  const { exactMatch, fuzzyMatches, hasNoExactMatch } = useMemo(() => {
    const normalized = normalizeSearch(productSearch);
    if (!normalized) return { exactMatch: null, fuzzyMatches: [], hasNoExactMatch: false };
    const exact = products.find((p) =>
      normalizeSearch(p.barcode ?? '') === normalized ||
      normalizeSearch(p.sku ?? '') === normalized ||
      normalizeSearch(p.name) === normalized
    );
    const fuzzy = products.filter((p) => {
      if (exact && p.id === exact.id) return false;
      return normalizeSearch(p.name).includes(normalized) ||
        normalizeSearch(p.sku ?? '').includes(normalized) ||
        normalizeSearch(p.barcode ?? '').includes(normalized);
    }).slice(0, 8);
    return { exactMatch: exact ?? null, fuzzyMatches: fuzzy, hasNoExactMatch: !exact && productSearch.length > 0 };
  }, [products, productSearch]);

  const getLinePrice = (productId: string): number => {
    const productLots = lots[productId];
    if (!productLots || productLots.length === 0) return 0;
    return Number(productLots[0].price_line);
  };

  const getCostPrice = (productId: string): number => {
    const productLots = lots[productId];
    if (!productLots || productLots.length === 0) return 0;
    return Number(productLots[0].cost_price);
  };

  const addToCart = useCallback((product: Product) => {
    const stock = stockMap[product.id] ?? 0;
    if (stock <= 0) return;
    const price = getLinePrice(product.id);
    const cost = getCostPrice(product.id);
    setCart((prev) => {
      const existing = prev.find((c) => c.product_id === product.id);
      const newStockAfter = stock - (existing ? existing.quantity + 1 : 1);
      if (existing) {
        return prev.map((c) => c.product_id === product.id
          ? { ...c, quantity: c.quantity + 1, subtotal: (c.quantity + 1) * c.unit_price - c.discount, stock_after: newStockAfter }
          : c
        );
      }
      return [...prev, {
        product_id: product.id,
        product_name: product.name,
        product_sku: product.sku,
        product_barcode: product.barcode,
        quantity: 1,
        unit_price: price,
        cost_price: cost,
        discount: 0,
        discount_type: 'baht',
        subtotal: price,
        stock_after: stock - 1,
      }];
    });
  }, [stockMap, lots]);

  // Auto-add exact match on scan (Enter key or search change)
  useEffect(() => {
    if (exactMatch && productSearch && !exactMatchAdded) {
      addToCart(exactMatch);
      setExactMatchAdded(true);
      // Auto-select text for continuous scanning
      setTimeout(() => {
        if (searchInputRef.current) {
          searchInputRef.current.select();
        }
      }, 0);
    }
    if (!exactMatch) {
      setExactMatchAdded(false);
    }
  }, [exactMatch, productSearch, exactMatchAdded, addToCart]);

  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && exactMatch) {
      e.preventDefault();
      addToCart(exactMatch);
      setExactMatchAdded(true);
      setTimeout(() => {
        if (searchInputRef.current) searchInputRef.current.select();
      }, 0);
    }
  };

  const updateQty = (index: number, qty: number) => {
    if (qty < 1) return;
    setCart(cart.map((c, i) => {
      if (i !== index) return c;
      const stock = stockMap[c.product_id] ?? 0;
      return { ...c, quantity: qty, subtotal: qty * c.unit_price - c.discount, stock_after: stock - qty };
    }));
  };

  const removeItem = (index: number) => {
    setCart(cart.filter((_, i) => i !== index));
  };

  const subtotal = cart.reduce((s, i) => s + i.subtotal, 0);
  const billDiscountValue = parseFloat(billDiscount) || 0;
  const billDiscountAmount = billDiscountType === 'percent' ? (subtotal * billDiscountValue / 100) : billDiscountValue;
  const totalAfterDiscount = subtotal - billDiscountAmount;
  const totalCost = cart.reduce((s, i) => s + i.cost_price * i.quantity, 0);
  const platformFee = subtotal * 0.02;
  const actualShippingCost = freeShipping ? 0 : (parseFloat(shippingCost) || 0);
  const grandTotal = totalAfterDiscount + actualShippingCost;
  const netProfitWithShipping = grandTotal - totalCost - platformFee - actualShippingCost;

  const addCustomer = async () => {
    if (!newCustomerName) return;
    const { data, error } = await supabase.from('online_customers').insert({
      name: newCustomerName,
      phone: newCustomerPhone || null,
      platform: 'line',
      branch_id: activeBranch?.id ?? null,
    }).select('*').single();
    if (!error && data) {
      setCustomers([...customers, data as OnlineCustomer]);
      setSelectedCustomerId((data as OnlineCustomer).id);
      setShowAddCustomer(false);
      setNewCustomerName('');
      setNewCustomerPhone('');
    }
  };

  const handleAvatarUpload = async (file: File) => {
    if (!selectedCustomerId || !activeBranch) return;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const path = `${activeBranch.id}/${selectedCustomerId}.${ext}`;
    const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { upsert: true });
    if (upErr) { setError('อัปโหลดรูปไม่สำเร็จ'); return; }
    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
    const url = urlData.publicUrl;
    await supabase.from('online_customers').update({ avatar_url: url }).eq('id', selectedCustomerId);
    setCustomerAvatarUrl(url);
  };

  const submit = async () => {
    if (savingRef.current) return;
    if (!activeBranch) { setError('ไม่ได้เลือกสาขา'); return; }
    if (cart.length === 0) { setError('กรุณาเพิ่มสินค้าในตะกร้า'); return; }
    savingRef.current = true;
    setSaving(true);
    setError('');

    try {
      const { data: orderNum } = await supabase.rpc('generate_online_order_number');
      if (!orderNum) throw new Error('Cannot generate order number');

      const { data: newOrder, error: orderErr } = await supabase.from('online_orders').insert({
        order_number: orderNum,
        customer_id: selectedCustomerId || null,
        platform: 'line',
        branch_id: activeBranch.id,
        status: 'completed',
        subtotal,
        discount: billDiscountAmount,
        shipping_cost: actualShippingCost,
        shipping_carrier: shippingCarrier || null,
        tracking_number: trackingNumber || null,
        platform_fee: platformFee,
        total_amount: grandTotal,
        net_profit: netProfitWithShipping,
        created_by: user?.id,
      }).select('*').single();

      if (orderErr) throw orderErr;
      const orderId = (newOrder as { id: string }).id;

      const { error: itemsErr } = await supabase.from('online_order_items').insert(
        cart.map((item) => ({
          online_order_id: orderId,
          product_id: item.product_id,
          product_name: item.product_name,
          quantity: item.quantity,
          unit_price: item.unit_price,
          cost_price: item.cost_price,
          discount: item.discount,
          subtotal: item.subtotal,
        }))
      );
      if (itemsErr) throw itemsErr;

      for (const item of cart) {
        let lq = supabase.from('lots').select('id, quantity').eq('product_id', item.product_id).gt('quantity', 0).order('created_at', { ascending: true }).limit(1);
        if (activeBranch) lq = lq.eq('branch_id', activeBranch.id);
        const { data: lotData } = await lq;
        if (lotData && lotData.length > 0) {
          const lot = lotData[0] as { id: string; quantity: number };
          await supabase.from('lots').update({ quantity: Math.max(0, lot.quantity - item.quantity) }).eq('id', lot.id);
          await supabase.from('stock_movements').insert({
            product_id: item.product_id,
            lot_id: lot.id,
            branch_id: activeBranch.id,
            movement_type: 'withdraw',
            quantity: -item.quantity,
            unit_cost: item.cost_price,
            reason: `ยิงออก LINE POS - ${orderNum}`,
            reference_type: 'online_order',
            reference_id: orderId,
            created_by: user?.id,
          });
        }
      }

      if (selectedCustomerId) {
        const cust = customers.find((c) => c.id === selectedCustomerId);
        if (cust) {
          await supabase.from('online_customers').update({
            total_spent: Number(cust.total_spent) + totalAfterDiscount,
            order_count: cust.order_count + 1,
          }).eq('id', selectedCustomerId);
        }
      }

      if (appliedPromoId) {
        const promo = promotions.find((p) => p.id === appliedPromoId);
        if (promo) {
          await supabase.from('promotions').update({
            usage_count: (promo.usage_count ?? 0) + 1,
            revenue_generated: Number(promo.revenue_generated ?? 0) + totalAfterDiscount,
          }).eq('id', appliedPromoId);
        }
      }

      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    savingRef.current = false;
    setSaving(false);
  };

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

  const inputBase = {
    fontFamily: 'inherit',
    fontSize: '14px',
    color: INK,
    background: PANEL,
    border: `1px solid ${LINE_COLOR}`,
    borderRadius: '10px',
    padding: '8px 12px',
    outline: 'none',
    transition: 'border-color 0.15s',
  } as React.CSSProperties;

  const labelStyle: React.CSSProperties = {
    fontSize: '11px',
    fontWeight: 600,
    color: INK_SOFT,
    letterSpacing: '0.04em',
    textTransform: 'uppercase' as const,
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-0 backdrop-blur-[3px] sm:p-4"
        style={{ background: 'rgba(0,0,0,0.4)' }}
        onClick={onClose}
      >
        {/* Modal panel */}
        <div
          className="relative w-full max-w-5xl h-full sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden animate-fade-in-up sm:rounded-[28px] sm:shadow-[0_24px_60px_rgba(0,0,0,.22)]"
          style={{ background: PAPER, border: `1px solid ${LINE_COLOR}` }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Hidden file input for avatar upload */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleAvatarUpload(f); }}
          />

          {/* Header */}
          <div className="flex items-start justify-between px-6 pt-5 pb-4" style={{ background: PANEL, borderBottom: `1px solid ${LINE_COLOR}` }}>
            <div>
              <p style={{ fontSize: '10px', fontWeight: 700, color: EMBER, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                POS · LINE OA
              </p>
              <h2 style={{ fontSize: '22px', fontWeight: 700, color: INK, marginTop: '2px' }}>
                ยิงออกออเดอร์
              </h2>
            </div>
            <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-surface-100" style={{ color: INK_SOFT }}>
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Error banner */}
          {error && (
            <div className="mx-6 mt-4 rounded-[10px] px-4 py-3 text-sm" style={{ background: EMBER_WASH, color: EMBER, border: `1px solid color-mix(in srgb, ${EMBER} 20%, transparent)` }}>
              {error}
            </div>
          )}

          {/* Body — 2 column grid */}
          <div className="flex-1 overflow-y-auto" style={{ background: PAPER }}>
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_1px_1.18fr] min-h-full">
              {/* ─── LEFT COLUMN: Customer + Scan ─── */}
              <div className="p-5 space-y-5">
                {/* Customer search */}
                <div>
                  <label style={labelStyle}>ค้นหาลูกค้า</label>
                  <div className="relative mt-1.5">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2" style={{ width: 16, height: 16, color: INK_FAINT }} />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      style={{ ...inputBase, paddingLeft: '36px' }}
                      placeholder="ชื่อหรือเบอร์โทรลูกค้า..."
                    />
                  </div>
                  {customerSearch && (
                    <div className="mt-1.5 max-h-36 overflow-y-auto rounded-[10px]" style={{ background: PANEL, border: `1px solid ${LINE_COLOR}` }}>
                      {filteredCustomers.slice(0, 6).map((c) => (
                        <button
                          key={c.id}
                          onClick={() => { setSelectedCustomerId(c.id); setCustomerSearch(''); setCustomerAvatarUrl(null); }}
                          className="flex w-full items-center justify-between px-3 py-2 text-left transition hover:bg-surface-50"
                          style={{ borderBottom: `1px solid ${LINE_COLOR}` }}
                        >
                          <span style={{ fontSize: '13px', color: INK }}>{c.name}</span>
                          <span style={{ fontSize: '11px', color: INK_SOFT, fontFamily: 'monospace' }}>
                            {c.phone ?? '—'} · {c.order_count} ออเดอร์
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      onClick={() => setShowAddCustomer(!showAddCustomer)}
                      className="flex items-center gap-1 text-xs transition hover:opacity-70"
                      style={{ color: EMBER, fontWeight: 600 }}
                    >
                      <UserPlus style={{ width: 13, height: 13 }} /> เพิ่มลูกค้าใหม่
                    </button>
                  </div>
                  {showAddCustomer && (
                    <div className="mt-2 flex gap-2">
                      <input type="text" value={newCustomerName} onChange={(e) => setNewCustomerName(e.target.value)} style={{ ...inputBase, flex: 1, fontSize: '12px' }} placeholder="ชื่อลูกค้า" />
                      <input type="text" value={newCustomerPhone} onChange={(e) => setNewCustomerPhone(e.target.value)} style={{ ...inputBase, width: '100px', fontSize: '12px' }} placeholder="เบอร์" />
                      <button onClick={addCustomer} className="shrink-0 rounded-[10px] px-3 py-2 text-xs font-semibold text-white transition hover:opacity-90" style={{ background: INK }}>
                        เพิ่ม
                      </button>
                    </div>
                  )}
                </div>

                {/* Selected customer card */}
                {selectedCustomer && (
                  <div className="rounded-[12px] p-3.5" style={{ background: PANEL, border: `1px solid ${LINE_COLOR}` }}>
                    <div className="flex items-center gap-3">
                      {/* Avatar with camera badge */}
                      <div className="relative shrink-0">
                        <div className="flex items-center justify-center overflow-hidden rounded-full" style={{ width: 38, height: 38, background: customerAvatarUrl ? PANEL : EMBER_WASH }}>
                          {customerAvatarUrl ? (
                            <img src={customerAvatarUrl} alt={selectedCustomer.name} className="h-full w-full object-cover" />
                          ) : (
                            <span style={{ fontSize: '13px', fontWeight: 700, color: EMBER }}>{getInitials(selectedCustomer.name)}</span>
                          )}
                        </div>
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full"
                          style={{ width: 16, height: 16, background: INK, border: `2px solid ${PANEL}` }}
                        >
                          <Camera style={{ width: 8, height: 8, color: PANEL }} />
                        </button>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span style={{ fontSize: '14px', fontWeight: 600, color: INK }}>{selectedCustomer.name}</span>
                          {selectedCustomer.order_count >= 10 && (
                            <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: EMBER_WASH, color: EMBER }}>
                              ลูกค้าประจำ
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-3" style={{ fontSize: '11px', color: INK_SOFT }}>
                          <span>{selectedCustomer.order_count} ออเดอร์</span>
                          <span>ยอดสะสม {fmtBaht(Number(selectedCustomer.total_spent))}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Recent orders */}
                {selectedCustomerId && customerOrders.length > 0 && (
                  <div>
                    <div className="mb-2">
                      <p style={labelStyle}>ออเดอร์ล่าสุด</p>
                      <p style={{ fontSize: '11px', color: INK_FAINT, marginTop: '2px' }}>คลิกเพื่อเพิ่มลงตะกร้า</p>
                    </div>
                    <div className="space-y-1">
                      {customerOrders.map((o) => (
                        <button
                          key={o.id}
                          onClick={() => reorder(o)}
                          className="group flex w-full items-center justify-between rounded-[10px] px-3 py-2.5 text-left transition"
                          style={{ background: PANEL, border: `1px solid ${LINE_COLOR}` }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = EMBER_WASH; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = PANEL; }}
                        >
                          <div className="min-w-0 flex-1">
                            <span style={{ fontSize: '11px', color: INK_SOFT, fontFamily: 'monospace' }}>{o.order_number}</span>
                            {o.items && o.items.length > 0 && (
                              <span style={{ marginLeft: '8px', fontSize: '12px', color: INK }}>
                                {o.items.slice(0, 2).map((i) => i.product_name).join(', ')}{o.items.length > 2 ? ` +${o.items.length - 2}` : ''}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span style={{ fontSize: '12px', fontWeight: 600, color: INK, fontFamily: 'monospace' }}>{fmtBaht(Number(o.total_amount))}</span>
                            <span
                              className="flex items-center justify-center rounded-full opacity-0 transition group-hover:opacity-100"
                              style={{ width: 22, height: 22, background: EMBER }}
                            >
                              <Plus style={{ width: 13, height: 13, color: '#fff' }} />
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Laser scan line + product search */}
                <div className="relative pt-5">
                  {/* Laser line — extends beyond padding */}
                  <div className="absolute left-[-20px] right-[-20px] top-0 hidden lg:flex items-center" style={{ height: '1px' }}>
                    <div className="relative" style={{ width: '100%', height: '1px', background: EMBER }}>
                      <div
                        className="absolute rounded-full"
                        style={{
                          width: '6px', height: '6px', background: EMBER,
                          left: '-3px', top: '-2.5px',
                          boxShadow: `0 0 6px 2px color-mix(in srgb, ${EMBER} 40%, transparent)`,
                        }}
                      />
                    </div>
                  </div>
                  {/* Mobile laser line (within column) */}
                  <div className="absolute left-0 right-0 top-0 flex items-center lg:hidden" style={{ height: '1px' }}>
                    <div className="relative" style={{ width: '100%', height: '1px', background: EMBER }}>
                      <div className="absolute rounded-full" style={{ width: '6px', height: '6px', background: EMBER, left: '-3px', top: '-2.5px', boxShadow: `0 0 6px 2px color-mix(in srgb, ${EMBER} 40%, transparent)` }} />
                    </div>
                  </div>

                  <label style={labelStyle}>สแกน / ค้นหาสินค้า</label>
                  <div className="relative mt-1.5">
                    <ScanLine className="absolute left-3 top-1/2 -translate-y-1/2" style={{ width: 18, height: 18, color: EMBER }} />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={productSearch}
                      onChange={(e) => { setProductSearch(e.target.value); setExactMatchAdded(false); }}
                      onKeyDown={handleSearchKeyDown}
                      style={{ ...inputBase, paddingLeft: '38px', borderWidth: '1.5px', borderColor: INK, fontSize: '15px', fontWeight: 500 }}
                      placeholder="สแกน/ค้นหาสินค้า (ชื่อ, SKU, บาร์โค้ด)..."
                    />
                  </div>

                  {/* Suggestion box for fuzzy matches when no exact match */}
                  {hasNoExactMatch && fuzzyMatches.length > 0 && (
                    <div className="mt-2 rounded-[12px] overflow-hidden" style={{ background: PANEL, border: `1px solid ${LINE_COLOR}` }}>
                      <div className="px-3 py-2" style={{ background: EMBER_WASH }}>
                        <p style={{ fontSize: '12px', fontWeight: 600, color: EMBER }}>
                          ไม่เจอที่ตรงเป๊ะ แต่นี่คือรายการใกล้เคียงในระบบ
                        </p>
                        <p style={{ fontSize: '10px', color: EMBER, marginTop: '2px', opacity: 0.8 }}>
                          ตรวจสอบว่าเปิดขายช่องทาง LINE OA ของสินค้านั้นหรือยัง
                        </p>
                      </div>
                      <div className="max-h-64 overflow-y-auto">
                        {fuzzyMatches.map((p) => {
                          const stock = stockMap[p.id] ?? 0;
                          const hasStock = stock > 0;
                          return (
                            <button
                              key={p.id}
                              onClick={() => { if (hasStock) { addToCart(p); setProductSearch(''); setExactMatchAdded(false); } }}
                              disabled={!hasStock}
                              className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition"
                              style={{ borderBottom: `1px solid ${LINE_COLOR}`, opacity: hasStock ? 1 : 0.5, cursor: hasStock ? 'pointer' : 'not-allowed' }}
                              onMouseEnter={(e) => { if (hasStock) e.currentTarget.style.background = EMBER_WASH; }}
                              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                            >
                              <div className="flex shrink-0 items-center justify-center rounded-[8px]" style={{ width: 32, height: 32, background: PAPER }}>
                                {p.image_url ? (
                                  <img src={p.image_url} alt={p.name} className="h-full w-full rounded-[8px] object-cover" />
                                ) : (
                                  <Package style={{ width: 14, height: 14, color: INK_FAINT }} />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p style={{ fontSize: '13px', color: INK }}>
                                  {highlightMatch(p.name, productSearch)}
                                </p>
                                <p style={{ fontSize: '10px', color: INK_SOFT, fontFamily: 'monospace' }}>
                                  {highlightMatch(p.sku ?? '', productSearch)} {p.barcode ? `· ${highlightMatch(p.barcode, productSearch)}` : ''}
                                </p>
                              </div>
                              <span
                                className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                style={{
                                  background: hasStock ? `color-mix(in srgb, ${GREEN} 10%, transparent)` : `color-mix(in srgb, ${EMBER} 10%, transparent)`,
                                  color: hasStock ? GREEN : EMBER,
                                }}
                              >
                                {hasStock ? `มี ${stock} ชิ้น` : 'หมดสต็อก'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* No results at all */}
                  {hasNoExactMatch && fuzzyMatches.length === 0 && productSearch.length > 0 && (
                    <div className="mt-2 rounded-[10px] px-4 py-3" style={{ background: EMBER_WASH, border: `1px solid ${LINE_COLOR}` }}>
                      <p style={{ fontSize: '12px', fontWeight: 600, color: EMBER }}>ไม่พบสินค้าที่ตรงกับ "{productSearch}"</p>
                      <p style={{ fontSize: '11px', color: INK_SOFT, marginTop: '2px' }}>
                        ลองตรวจสอบ SKU หรือบาร์โค้ดอีกครั้ง หรือเช็คว่าเปิดขายช่องทาง LINE OA แล้วหรือยัง
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* ─── VERTICAL HAIRLINE DIVIDER ─── */}
              <div className="hidden lg:block" style={{ background: LINE_COLOR, width: '1px' }} />

              {/* ─── RIGHT COLUMN: Cart + Checkout ─── */}
              <div className="flex flex-col" style={{ background: PANEL }}>
                {/* Cart header */}
                <div className="flex items-center justify-between px-5 pt-5 pb-3" style={{ borderBottom: `1px solid ${LINE_COLOR}` }}>
                  <div className="flex items-center gap-2">
                    <ShoppingCart style={{ width: 16, height: 16, color: INK }} />
                    <span style={{ fontSize: '15px', fontWeight: 600, color: INK }}>ตะกร้า</span>
                    <span style={{ fontSize: '12px', color: INK_SOFT }}>
                      {cart.length > 0 ? `${cart.length} รายการ` : ''}
                    </span>
                  </div>
                  {cart.length > 0 && (
                    <button onClick={() => setCart([])} className="text-xs transition hover:opacity-70" style={{ color: INK_SOFT }}>
                      ล้าง
                    </button>
                  )}
                </div>

                {/* Cart items */}
                {cart.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center py-16">
                    <ShoppingCart style={{ width: 32, height: 32, color: INK_FAINT }} />
                    <p style={{ fontSize: '13px', color: INK_SOFT, marginTop: '8px' }}>ยังไม่มีสินค้าในตะกร้า</p>
                    <p style={{ fontSize: '11px', color: INK_FAINT, marginTop: '2px' }}>สแกนหรือค้นหาสินค้าด้านซ้าย</p>
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto px-5 py-3" style={{ maxHeight: '280px' }}>
                    {cart.map((item, i) => (
                      <div key={i} className="flex items-start gap-3 py-3" style={{ borderBottom: `1px solid ${LINE_COLOR}` }}>
                        <div className="min-w-0 flex-1">
                          <p style={{ fontSize: '13px', fontWeight: 600, color: INK }}>{item.product_name}</p>
                          <p style={{ fontSize: '10px', color: INK_FAINT, fontFamily: 'monospace', marginTop: '1px' }}>
                            {item.product_sku ?? item.product_barcode ?? '—'}
                          </p>
                          {/* Stock movement line */}
                          {item.stock_after !== null && (
                            <p style={{ fontSize: '10px', color: INK_SOFT, marginTop: '3px' }}>
                              ตัดสต็อก −{item.quantity} · เหลือ {item.stock_after}
                            </p>
                          )}
                        </div>
                        {/* Stepper */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => updateQty(i, item.quantity - 1)}
                            className="flex items-center justify-center rounded-[6px] transition hover:opacity-70"
                            style={{ width: 24, height: 24, border: `1px solid ${LINE_COLOR}`, color: INK }}
                          >
                            <Minus style={{ width: 12, height: 12 }} />
                          </button>
                          <span style={{ width: '28px', textAlign: 'center', fontSize: '13px', fontWeight: 600, color: INK, fontFamily: 'monospace' }}>
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateQty(i, item.quantity + 1)}
                            className="flex items-center justify-center rounded-[6px] transition hover:opacity-70"
                            style={{ width: 24, height: 24, border: `1px solid ${LINE_COLOR}`, color: INK }}
                          >
                            <Plus style={{ width: 12, height: 12 }} />
                          </button>
                        </div>
                        {/* Row total */}
                        <div className="shrink-0 text-right" style={{ width: '72px' }}>
                          <p style={{ fontSize: '13px', fontWeight: 700, color: INK }}>{fmtBaht(item.subtotal)}</p>
                        </div>
                        <button onClick={() => removeItem(i)} className="shrink-0 transition hover:opacity-70" style={{ color: INK_FAINT }}>
                          <X style={{ width: 14, height: 14 }} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Checkout section */}
                {cart.length > 0 && (
                  <div className="px-5 pb-5 pt-3" style={{ borderTop: `1px solid ${LINE_COLOR}` }}>
                    {/* Bill discount */}
                    <div className="flex items-center justify-between py-2">
                      <span style={{ fontSize: '13px', color: INK }}>ส่วนลดท้ายบิล</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          value={billDiscount}
                          onChange={(e) => setBillDiscount(e.target.value)}
                          style={{ ...inputBase, width: '72px', textAlign: 'right', fontSize: '12px', padding: '4px 8px' }}
                        />
                        <button
                          onClick={() => setBillDiscountType('baht')}
                          className="rounded-[6px] px-2 py-1 text-xs font-semibold transition"
                          style={{
                            border: `1px solid ${billDiscountType === 'baht' ? EMBER : LINE_COLOR}`,
                            color: billDiscountType === 'baht' ? EMBER : INK_SOFT,
                          }}
                        >
                          ฿
                        </button>
                        <button
                          onClick={() => setBillDiscountType('percent')}
                          className="rounded-[6px] px-2 py-1 text-xs font-semibold transition"
                          style={{
                            border: `1px solid ${billDiscountType === 'percent' ? EMBER : LINE_COLOR}`,
                            color: billDiscountType === 'percent' ? EMBER : INK_SOFT,
                          }}
                        >
                          %
                        </button>
                      </div>
                    </div>

                    {/* Promotions */}
                    {promotions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 py-1.5">
                        {promotions.slice(0, 5).map((pm) => (
                          <button
                            key={pm.id}
                            onClick={() => applyPromotion(pm)}
                            className="rounded-full px-2.5 py-0.5 text-[11px] transition"
                            style={{
                              background: appliedPromoId === pm.id ? EMBER : PAPER,
                              border: `1px solid ${appliedPromoId === pm.id ? EMBER : LINE_COLOR}`,
                              color: appliedPromoId === pm.id ? '#fff' : INK_SOFT,
                            }}
                          >
                            {pm.name} {pm.discount_type === 'percent' ? `-${pm.discount_value}%` : `-${fmtBaht(Number(pm.discount_value))}`}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Subtotal (computed, no input styling) */}
                    <div className="flex items-center justify-between py-2" style={{ borderTop: `1px solid ${LINE_COLOR}` }}>
                      <span style={{ fontSize: '13px', color: INK_SOFT }}>ยอดรวมสินค้า</span>
                      <span style={{ fontSize: '14px', fontWeight: 600, color: INK }}>{fmtBaht(subtotal)}</span>
                    </div>

                    {/* Shipping carrier */}
                    <div className="flex items-center justify-between py-2">
                      <span className="flex items-center gap-1.5" style={{ fontSize: '13px', color: INK }}>
                        <Truck style={{ width: 14, height: 14, color: INK_SOFT }} /> ผู้ขนส่ง
                      </span>
                      <select
                        value={shippingCarrier}
                        onChange={(e) => setShippingCarrier(e.target.value)}
                        style={{ ...inputBase, width: '140px', fontSize: '12px', padding: '4px 8px', cursor: 'pointer' }}
                      >
                        <option value="">เลือก...</option>
                        <option value="flash">Flash</option>
                        <option value="kerry">Kerry</option>
                        <option value="thailand_post">ไปรษณีย์ไทย</option>
                        <option value="pickup">รับเองที่ร้าน</option>
                      </select>
                    </div>

                    {/* Tracking number */}
                    <div className="flex items-center justify-between py-2">
                      <span style={{ fontSize: '13px', color: INK }}>เลขพัสดุ</span>
                      <input
                        type="text"
                        value={trackingNumber}
                        onChange={(e) => setTrackingNumber(e.target.value)}
                        style={{ ...inputBase, width: '140px', textAlign: 'right', fontSize: '12px', padding: '4px 8px', fontFamily: 'monospace' }}
                        placeholder="TRACK123"
                      />
                    </div>

                    {/* Shipping cost */}
                    <div className="flex items-center justify-between py-2">
                      <span style={{ fontSize: '13px', color: INK }}>ค่าส่ง</span>
                      <div className="flex items-center gap-2">
                        {freeShipping ? (
                          <span className="flex items-center gap-1 text-xs font-semibold" style={{ color: GREEN }}>
                            <Gift style={{ width: 12, height: 12 }} /> ฟรี
                          </span>
                        ) : (
                          <input
                            type="number"
                            value={shippingCost}
                            onChange={(e) => setShippingCost(e.target.value)}
                            disabled={freeShipping}
                            style={{ ...inputBase, width: '72px', textAlign: 'right', fontSize: '12px', padding: '4px 8px', opacity: freeShipping ? 0.5 : 1 }}
                          />
                        )}
                        <button
                          onClick={() => setFreeShipping(!freeShipping)}
                          className="rounded-[6px] px-2 py-1 text-[11px] font-semibold transition"
                          style={{
                            background: freeShipping ? GREEN : 'transparent',
                            border: `1px solid ${freeShipping ? GREEN : LINE_COLOR}`,
                            color: freeShipping ? '#fff' : INK_SOFT,
                          }}
                        >
                          {freeShipping ? <Check style={{ width: 12, height: 12 }} /> : 'ฟรีค่าส่ง'}
                        </button>
                      </div>
                    </div>

                    {/* Grand total — heavy divider */}
                    <div className="my-2" style={{ borderTop: `2px solid ${INK}` }} />
                    <div className="flex items-center justify-between py-1">
                      <span style={{ fontSize: '15px', fontWeight: 600, color: INK }}>ยอดชำระ</span>
                      <span style={{ fontSize: '24px', fontWeight: 700, color: INK }}>{fmtBaht(grandTotal)}</span>
                    </div>

                    {/* Net profit */}
                    <div className="flex items-center justify-between py-1">
                      <span style={{ fontSize: '11px', color: INK_SOFT }}>
                        กำไรสุทธิ <span style={{ color: INK_FAINT }}>(หักค่าธรรมเนียม 2% + ค่าส่ง)</span>
                      </span>
                      <span style={{ fontSize: '13px', fontWeight: 600, color: GREEN }}>
                        {fmtBaht(netProfitWithShipping)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer buttons */}
          <div className="flex items-center justify-end gap-3 px-6 py-4" style={{ background: PANEL, borderTop: `1px solid ${LINE_COLOR}` }}>
            <button onClick={onClose} className="text-sm transition hover:opacity-70" style={{ color: INK_SOFT, fontWeight: 500 }}>
              ยกเลิก
            </button>
            <button
              onClick={submit}
              disabled={saving || cart.length === 0}
              className="flex items-center gap-2 rounded-[12px] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-40"
              style={{ background: EMBER }}
            >
              <Zap style={{ width: 16, height: 16 }} />
              {saving ? 'กำลังบันทึก...' : 'บันทึกออเดอร์'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export function OnlineOrderModal({ editOrder, platformFilter, onClose, onSaved }: OnlineOrderModalProps) {
  const { activeBranch, user } = useAuth();
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [items, setItems] = useState<OnlineOrderItem[]>([]);
  const [customers, setCustomers] = useState<OnlineCustomer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(editOrder?.customer_id ?? '');
  const [status, setStatus] = useState<OnlineOrderStatus>(editOrder?.status ?? 'pending');
  const [platform, setPlatform] = useState<OnlinePlatform>(editOrder?.platform ?? (platformFilter !== 'all' ? platformFilter : 'line'));
  const [trackingNumber, setTrackingNumber] = useState(editOrder?.tracking_number ?? '');
  const [shippingCarrier, setShippingCarrier] = useState(editOrder?.shipping_provider ?? '');
  const [shippingCost, setShippingCost] = useState(String(editOrder?.shipping_cost ?? 0));
  const [discount, setDiscount] = useState(String(editOrder?.discount ?? 0));
  const [note, setNote] = useState(editOrder?.note ?? '');
  const [productSearch, setProductSearch] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [showAddProduct, setShowAddProduct] = useState(false);

  const isEdit = !!editOrder;

  const load = useCallback(async () => {
    let cq = supabase.from('online_customers').select('*').order('name').limit(200);
    if (activeBranch) cq = cq.eq('branch_id', activeBranch.id);
    const { data: custData } = await cq;
    if (custData) setCustomers(custData as OnlineCustomer[]);

    const { data: prodData } = await supabase.from('products').select('*').eq('status', 'active').order('name').limit(200);
    if (prodData) setProducts(prodData as Product[]);

    if (editOrder) {
      const { data: itemData } = await supabase.from('online_order_items').select('*').eq('online_order_id', editOrder.id).order('created_at');
      if (itemData) setItems(itemData as OnlineOrderItem[]);
    }
  }, [activeBranch, editOrder]);

  useEffect(() => { load(); }, [load]);

  const filteredProducts = useMemo(() => {
    if (!productSearch) return [];
    const s = productSearch.toLowerCase();
    return products.filter((p) =>
      p.name.toLowerCase().includes(s) ||
      (p.sku ?? '').toLowerCase().includes(s) ||
      (p.barcode ?? '').toLowerCase().includes(s)
    ).slice(0, 5);
  }, [products, productSearch]);

  const addItem = (product: Product) => {
    const price = Number(product.price_line ?? 0);
    setItems((prev) => [...prev, {
      id: crypto.randomUUID(),
      online_order_id: editOrder?.id ?? '',
      product_id: product.id,
      product_name: product.name,
      quantity: 1,
      unit_price: price,
      cost_price: Number(product.cost_price ?? 0),
      discount: 0,
      subtotal: price,
    }]);
    setProductSearch('');
    setShowAddProduct(false);
  };

  const updateItem = (index: number, field: keyof OnlineOrderItem, value: string | number) => {
    setItems((prev) => prev.map((it, i) => {
      if (i !== index) return it;
      const updated = { ...it, [field]: value };
      if (field === 'quantity' || field === 'unit_price' || field === 'discount') {
        updated.subtotal = Number(updated.quantity) * Number(updated.unit_price) - Number(updated.discount);
      }
      return updated;
    }));
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const subtotal = items.reduce((s, i) => s + Number(i.subtotal), 0);
  const discountValue = parseFloat(discount) || 0;
  const shippingValue = parseFloat(shippingCost) || 0;
  const totalCost = items.reduce((s, i) => s + Number(i.cost_price) * Number(i.quantity), 0);
  const platformFee = subtotal * 0.02;
  const total = subtotal - discountValue + shippingValue;
  const netProfit = total - totalCost - platformFee - shippingValue;

  const submit = async () => {
    if (savingRef.current) return;
    if (!activeBranch) { setError('ไม่ได้เลือกสาขา'); return; }
    if (items.length === 0) { setError('กรุณาเพิ่มสินค้า'); return; }
    savingRef.current = true;
    setSaving(true);
    setError('');

    try {
      if (isEdit && editOrder) {
        const { error: orderErr } = await supabase.from('online_orders').update({
          customer_id: selectedCustomerId || null,
          status,
          platform,
          tracking_number: trackingNumber || null,
          shipping_provider: shippingCarrier || null,
          shipping_cost: shippingValue,
          discount: discountValue,
          note: note || null,
          subtotal,
          platform_fee: platformFee,
          total_amount: total,
          net_profit: netProfit,
        }).eq('id', editOrder.id);
        if (orderErr) throw orderErr;

        const { error: delErr } = await supabase.from('online_order_items').delete().eq('online_order_id', editOrder.id);
        if (delErr) throw delErr;

        if (items.length > 0) {
          const { error: itemsErr } = await supabase.from('online_order_items').insert(
            items.map((it) => ({
              online_order_id: editOrder.id,
              product_id: it.product_id,
              product_name: it.product_name,
              quantity: it.quantity,
              unit_price: it.unit_price,
              cost_price: it.cost_price,
              discount: it.discount,
              subtotal: it.subtotal,
            }))
          );
          if (itemsErr) throw itemsErr;
        }
      } else {
        const { data: orderNum } = await supabase.rpc('generate_online_order_number');
        if (!orderNum) throw new Error('Cannot generate order number');

        const { data: newOrder, error: orderErr } = await supabase.from('online_orders').insert({
          order_number: orderNum,
          customer_id: selectedCustomerId || null,
          platform,
          branch_id: activeBranch.id,
          status,
          subtotal,
          discount: discountValue,
          shipping_cost: shippingValue,
          shipping_provider: shippingCarrier || null,
          tracking_number: trackingNumber || null,
          platform_fee: platformFee,
          total_amount: total,
          net_profit: netProfit,
          note: note || null,
          created_by: user?.id,
        }).select('*').single();
        if (orderErr) throw orderErr;
        const orderId = (newOrder as { id: string }).id;

        const { error: itemsErr } = await supabase.from('online_order_items').insert(
          items.map((it) => ({
            online_order_id: orderId,
            product_id: it.product_id,
            product_name: it.product_name,
            quantity: it.quantity,
            unit_price: it.unit_price,
            cost_price: it.cost_price,
            discount: it.discount,
            subtotal: it.subtotal,
          }))
        );
        if (itemsErr) throw itemsErr;
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    savingRef.current = false;
    setSaving(false);
  };

  const inputStyle: React.CSSProperties = {
    fontSize: '14px',
    color: INK,
    background: PANEL,
    border: `1px solid ${LINE_COLOR}`,
    borderRadius: '10px',
    padding: '8px 12px',
    outline: 'none',
  };

  const labelStyle2: React.CSSProperties = {
    fontSize: '11px',
    fontWeight: 600,
    color: INK_SOFT,
    letterSpacing: '0.04em',
    textTransform: 'uppercase' as const,
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-4" style={{ background: 'rgba(0,0,0,0.35)' }} onClick={onClose}>
      <div className="relative w-full max-w-3xl h-full sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden animate-fade-in-up sm:rounded-[28px] sm:shadow-[0_24px_60px_rgba(0,0,0,.22)]" style={{ background: PAPER, border: `1px solid ${LINE_COLOR}` }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-5 pb-4" style={{ background: PANEL, borderBottom: `1px solid ${LINE_COLOR}` }}>
          <div>
            <p style={{ fontSize: '10px', fontWeight: 700, color: EMBER, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
              {isEdit ? 'แก้ไขออเดอร์' : 'สร้างออเดอร์ใหม่'}
            </p>
            <h2 style={{ fontSize: '22px', fontWeight: 700, color: INK, marginTop: '2px' }}>
              {isEdit ? editOrder?.order_number : 'ออเดอร์ใหม่'}
            </h2>
          </div>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-surface-100" style={{ color: INK_SOFT }}>
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-4 rounded-[10px] px-4 py-3 text-sm" style={{ background: EMBER_WASH, color: EMBER, border: `1px solid color-mix(in srgb, ${EMBER} 20%, transparent)` }}>
            {error}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5" style={{ background: PAPER }}>
          {/* Customer + Platform row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label style={labelStyle2}>ลูกค้า</label>
              <select value={selectedCustomerId} onChange={(e) => setSelectedCustomerId(e.target.value)} style={{ ...inputStyle, width: '100%', marginTop: '6px', cursor: 'pointer' }}>
                <option value="">ไม่ระบุลูกค้า</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle2}>แพลตฟอร์ม</label>
              <select value={platform} onChange={(e) => setPlatform(e.target.value as OnlinePlatform)} style={{ ...inputStyle, width: '100%', marginTop: '6px', cursor: 'pointer' }}>
                <option value="line">LINE</option>
                <option value="tiktok">TikTok</option>
                <option value="shopee">Shopee</option>
                <option value="lazada">Lazada</option>
              </select>
            </div>
          </div>

          {/* Status row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label style={labelStyle2}>สถานะ</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as OnlineOrderStatus)} style={{ ...inputStyle, width: '100%', marginTop: '6px', cursor: 'pointer' }}>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle2}>ผู้ขนส่ง</label>
              <select value={shippingCarrier} onChange={(e) => setShippingCarrier(e.target.value)} style={{ ...inputStyle, width: '100%', marginTop: '6px', cursor: 'pointer' }}>
                <option value="">เลือก...</option>
                <option value="flash">Flash</option>
                <option value="kerry">Kerry</option>
                <option value="thailand_post">ไปรษณีย์ไทย</option>
                <option value="pickup">รับเองที่ร้าน</option>
              </select>
            </div>
            <div>
              <label style={labelStyle2}>เลขพัสดุ</label>
              <input type="text" value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} style={{ ...inputStyle, width: '100%', marginTop: '6px', fontFamily: 'monospace' }} placeholder="TRACK123" />
            </div>
          </div>

          {/* Items section */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label style={labelStyle2}>รายการสินค้า</label>
              <button onClick={() => setShowAddProduct(!showAddProduct)} className="flex items-center gap-1 text-xs transition hover:opacity-70" style={{ color: EMBER, fontWeight: 600 }}>
                <Plus style={{ width: 13, height: 13 }} /> เพิ่มสินค้า
              </button>
            </div>

            {showAddProduct && (
              <div className="mb-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2" style={{ width: 16, height: 16, color: INK_FAINT }} />
                  <input type="text" value={productSearch} onChange={(e) => setProductSearch(e.target.value)} style={{ ...inputStyle, paddingLeft: '36px', width: '100%' }} placeholder="ค้นหาสินค้า..." autoFocus />
                </div>
                {filteredProducts.length > 0 && (
                  <div className="mt-1.5 max-h-40 overflow-y-auto rounded-[10px]" style={{ background: PANEL, border: `1px solid ${LINE_COLOR}` }}>
                    {filteredProducts.map((p) => (
                      <button key={p.id} onClick={() => addItem(p)} className="flex w-full items-center justify-between px-3 py-2 text-left transition hover:bg-surface-50" style={{ borderBottom: `1px solid ${LINE_COLOR}` }}>
                        <span style={{ fontSize: '13px', color: INK }}>{p.name}</span>
                        <span style={{ fontSize: '11px', color: INK_SOFT, fontFamily: 'monospace' }}>{fmtBaht(Number(p.price_line ?? 0))}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {items.length === 0 ? (
              <div className="rounded-[10px] py-8 text-center" style={{ background: PANEL, border: `1px solid ${LINE_COLOR}` }}>
                <Package style={{ width: 24, height: 24, color: INK_FAINT, margin: '0 auto' }} />
                <p style={{ fontSize: '12px', color: INK_SOFT, marginTop: '4px' }}>ยังไม่มีสินค้า คลิก "เพิ่มสินค้า"</p>
              </div>
            ) : (
              <div className="space-y-2">
                {items.map((it, i) => (
                  <div key={i} className="flex items-center gap-2 rounded-[10px] p-2.5" style={{ background: PANEL, border: `1px solid ${LINE_COLOR}` }}>
                    <div className="min-w-0 flex-1">
                      <p style={{ fontSize: '13px', fontWeight: 600, color: INK }} className="truncate">{it.product_name}</p>
                    </div>
                    <input type="number" value={it.quantity} onChange={(e) => updateItem(i, 'quantity', parseInt(e.target.value) || 1)} style={{ ...inputStyle, width: '56px', textAlign: 'center', fontSize: '12px', padding: '4px 6px' }} min={1} />
                    <span style={{ fontSize: '10px', color: INK_FAINT }}>×</span>
                    <input type="number" value={it.unit_price} onChange={(e) => updateItem(i, 'unit_price', parseFloat(e.target.value) || 0)} style={{ ...inputStyle, width: '80px', textAlign: 'right', fontSize: '12px', padding: '4px 6px', fontFamily: 'monospace' }} />
                    <span style={{ fontSize: '11px', color: INK_SOFT, width: '80px', textAlign: 'right', fontFamily: 'monospace' }}>{fmtBaht(Number(it.subtotal))}</span>
                    <button onClick={() => removeItem(i)} className="shrink-0 transition hover:opacity-70" style={{ color: INK_FAINT }}>
                      <Trash2 style={{ width: 14, height: 14 }} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Discount + Shipping */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label style={labelStyle2}>ส่วนลด (฿)</label>
              <input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} style={{ ...inputStyle, width: '100%', marginTop: '6px' }} />
            </div>
            <div>
              <label style={labelStyle2}>ค่าส่ง (฿)</label>
              <input type="number" value={shippingCost} onChange={(e) => setShippingCost(e.target.value)} style={{ ...inputStyle, width: '100%', marginTop: '6px' }} />
            </div>
          </div>

          {/* Note */}
          <div>
            <label style={labelStyle2}>หมายเหตุ</label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} style={{ ...inputStyle, width: '100%', marginTop: '6px', minHeight: '60px', resize: 'vertical' }} placeholder="หมายเหตุออเดอร์..." />
          </div>

          {/* Summary */}
          <div className="rounded-[12px] p-4 space-y-2" style={{ background: PANEL, border: `1px solid ${LINE_COLOR}` }}>
            <div className="flex justify-between" style={{ fontSize: '13px', color: INK_SOFT }}>
              <span>ยอดรวมสินค้า</span><span style={{ fontFamily: 'monospace' }}>{fmtBaht(subtotal)}</span>
            </div>
            <div className="flex justify-between" style={{ fontSize: '13px', color: INK_SOFT }}>
              <span>ส่วนลด</span><span style={{ fontFamily: 'monospace' }}>−{fmtBaht(discountValue)}</span>
            </div>
            <div className="flex justify-between" style={{ fontSize: '13px', color: INK_SOFT }}>
              <span>ค่าส่ง</span><span style={{ fontFamily: 'monospace' }}>{fmtBaht(shippingValue)}</span>
            </div>
            <div className="flex justify-between" style={{ fontSize: '13px', color: INK_SOFT }}>
              <span>ค่าธรรมเนียมแพลตฟอร์ม (2%)</span><span style={{ fontFamily: 'monospace' }}>{fmtBaht(platformFee)}</span>
            </div>
            <div style={{ borderTop: `1px solid ${LINE_COLOR}` }} />
            <div className="flex justify-between" style={{ fontSize: '16px', fontWeight: 700, color: INK }}>
              <span>ยอดชำระ</span><span style={{ fontFamily: 'monospace' }}>{fmtBaht(total)}</span>
            </div>
            <div className="flex justify-between" style={{ fontSize: '12px', color: GREEN }}>
              <span>กำไรสุทธิ</span><span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{fmtBaht(netProfit)}</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4" style={{ background: PANEL, borderTop: `1px solid ${LINE_COLOR}` }}>
          <button onClick={onClose} className="text-sm transition hover:opacity-70" style={{ color: INK_SOFT, fontWeight: 500 }}>
            ยกเลิก
          </button>
          <button onClick={submit} disabled={saving || items.length === 0} className="flex items-center gap-2 rounded-[12px] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-40" style={{ background: EMBER }}>
            <Save style={{ width: 16, height: 16 }} />
            {saving ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
      </div>
    </div>
  );
}
