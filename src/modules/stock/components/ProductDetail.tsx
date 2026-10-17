import { useState, useEffect, useCallback, useMemo } from 'react';
import { Package, Boxes, ArrowLeftRight, Edit, TrendingUp, ZoomIn, Minus, Plus, Save, X, ChevronLeft, Eye, EyeOff } from 'lucide-react';
import { ZoomImage } from './ZoomImage';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, StatCard, EmptyState } from '@/components/ui';
import type { Product, ProductVariant, Lot, StockMovement, PlatformSetting, ProductImage as ProductImageType } from '@/lib/types';
import { EditProductModal } from './EditProductModal';
import { StatusToggleModal } from './StatusToggleModal';
import { StockMovementChart } from './StockMovementChart';
import { PLATFORM_LABELS, PLATFORM_COLORS, calcPlatformPrice, calcMargin, getEffectiveFeePct } from '../lib/pricing';
import { ProductImage } from './ProductImage';
import { ImageCarousel } from './ImageCarousel';

interface ProductDetailProps {
  productId: string;
  initialVariantId?: string | null;
}

type PlatformKey = 'storefront' | 'tiktok' | 'shopee' | 'lazada' | 'line';
const ALL_PLATFORMS: PlatformKey[] = ['storefront', 'lazada', 'shopee', 'tiktok', 'line'];

export function ProductDetail({ productId, initialVariantId }: ProductDetailProps) {
  const { activeBranch, branches, access } = useAuth();
  const [product, setProduct] = useState<(Product & { variants?: ProductVariant[] }) | null>(null);
  const [lots, setLots] = useState<Lot[]>([]);
  const [movements, setMovements] = useState<(StockMovement & { product_name?: string })[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(initialVariantId ?? null);
  const [lotFilter, setLotFilter] = useState<'all' | 'old' | 'new'>('all');
  const [showEdit, setShowEdit] = useState(false);
  const [showPriceEdit, setShowPriceEdit] = useState(false);
  const [editingExpiry, setEditingExpiry] = useState<string | null>(null);
  const [expiryValue, setExpiryValue] = useState('');
  const [flowData, setFlowData] = useState<{ date: string; inflow: number; outflow: number }[]>([]);
  const [inlinePriceEdit, setInlinePriceEdit] = useState(false);
  const [inlinePriceValues, setInlinePriceValues] = useState<Record<string, string>>({});
  const [stockAdjustLot, setStockAdjustLot] = useState<string | null>(null);
  const [stockAdjustValue, setStockAdjustValue] = useState('');
  const [toggleTarget, setToggleTarget] = useState<{ type: 'product' | 'variant'; id: string; name: string; reason: string | null } | null>(null);
  const [lotImages, setLotImages] = useState<Record<string, string[]>>({});
  const [showEmptyOldLots, setShowEmptyOldLots] = useState(false);

  const canEdit = access.stock === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [prodRes, lotsRes, mvRes, settingsRes, flowRes, imgRes] = await Promise.all([
      supabase.from('products').select('*, variants:product_variants(*)').eq('id', productId).maybeSingle(),
      supabase.from('lots').select('*').eq('product_id', productId).order('created_at', { ascending: false })
        .then(({ data }) => {
          let rows = (data as Lot[] ?? []).filter((lot) => Number(lot.cost_price) > 0);
          if (activeBranch) rows = rows.filter((l) => l.branch_id === activeBranch.id);
          return { data: rows };
        }),
      supabase.from('stock_movements').select('*, product:products(name)').eq('product_id', productId).order('created_at', { ascending: false }).limit(20),
      supabase.from('platform_settings').select('*'),
      supabase.from('stock_movements')
        .select('quantity, movement_type, created_at')
        .eq('product_id', productId)
        .gte('created_at', thirtyDaysAgo.toISOString())
        .order('created_at', { ascending: true }),
      supabase.from('product_images')
        .select('*')
        .eq('product_id', productId)
        .order('sort_order', { ascending: true }),
    ]);

    if (prodRes.data) {
      const prod = prodRes.data as Product & { variants?: ProductVariant[] };
      setProduct(prod);
      if (prod.variants && prod.variants.length > 0 && !selectedVariantId) {
        const initV = initialVariantId && prod.variants.some((v) => v.id === initialVariantId)
          ? initialVariantId
          : prod.variants[0].id;
        setSelectedVariantId(initV);
      }
    }
    if (lotsRes.data) setLots(lotsRes.data as Lot[]);
    if (mvRes.data) {
      setMovements(mvRes.data.map((d: Record<string, unknown>) => ({
        ...(d as unknown as StockMovement),
        product_name: (d.product as { name?: string } | null)?.name,
      })));
    }
    if (settingsRes.data) setPlatformSettings(settingsRes.data as PlatformSetting[]);
    if (imgRes.data) {
      const imgRows = imgRes.data as ProductImageType[];
      const byLot: Record<string, string[]> = {};
      for (const img of imgRows) {
        if (img.lot_id) {
          if (!byLot[img.lot_id]) byLot[img.lot_id] = [];
          byLot[img.lot_id].push(img.url);
        }
      }
      setLotImages(byLot);
    }
    if (flowRes.data) {
      const byDate = new Map<string, { inflow: number; outflow: number }>();
      for (const m of flowRes.data as { quantity: number; movement_type: string; created_at: string }[]) {
        const dateKey = m.created_at.slice(0, 10);
        const existing = byDate.get(dateKey) ?? { inflow: 0, outflow: 0 };
        const qty = Math.abs(m.quantity);
        if (m.movement_type === 'receive' || m.movement_type === 'return') {
          existing.inflow += qty;
        } else if (m.movement_type === 'withdraw') {
          existing.outflow += qty;
        } else if (m.movement_type === 'adjust') {
          if (m.quantity > 0) existing.inflow += qty;
          else existing.outflow += qty;
        }
        byDate.set(dateKey, existing);
      }
      const trend: { date: string; inflow: number; outflow: number }[] = [];
      for (let i = 29; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const data = byDate.get(key);
        trend.push({ date: key, inflow: data?.inflow ?? 0, outflow: data?.outflow ?? 0 });
      }
      setFlowData(trend);
    }
    setLoading(false);
  }, [productId, selectedVariantId, initialVariantId]);

  useEffect(() => { load(); }, [load]);

  // Realtime: listen for changes to products, lots, stock_movements, and platform_settings
  useEffect(() => {
    const channel = supabase
      .channel('product-detail-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, (payload) => {
        if (payload.new && (payload.new as { id?: string }).id === productId) load();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lots' }, () => {
        load();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_movements' }, () => {
        load();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'platform_settings' }, () => {
        supabase.from('platform_settings').select('*').then(({ data }) => {
          if (data) setPlatformSettings(data as PlatformSetting[]);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, () => {
        load();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [productId, load]);

  const hasVariants = (product?.variants?.length ?? 0) > 0;
  const selectedVariant = hasVariants ? product?.variants?.find((v) => v.id === selectedVariantId) ?? null : null;

  // Filter lots by selected variant
  const variantLots = useMemo(() => {
    if (hasVariants && selectedVariantId) {
      return lots.filter((l) => l.variant_id === selectedVariantId);
    }
    return lots.filter((l) => l.variant_id === null);
  }, [lots, hasVariants, selectedVariantId]);

  const hasOldLots = variantLots.some((l) => l.lot_type === 'old');
  const hasNewLots = variantLots.some((l) => l.lot_type === 'new');
  const showLotToggle = hasOldLots && hasNewLots;
  const filteredLots = variantLots.filter((l) => lotFilter === 'all' || l.lot_type === lotFilter);
  const emptyOldLots = variantLots.filter((l) => l.lot_type === 'old' && l.quantity === 0);
  const hiddenEmptyOldLotIds = new Set(emptyOldLots.map((l) => l.id));
  const visibleFilteredLots = filteredLots.filter((l) =>
    showEmptyOldLots || !hiddenEmptyOldLotIds.has(l.id)
  );
  const hiddenCount = filteredLots.length - visibleFilteredLots.length;
  const totalStock = variantLots.reduce((s, l) => s + l.quantity, 0);
  const stockByBranch = branches.map((b) => ({
    branch: b,
    quantity: variantLots.filter((l) => l.branch_id === b.id).reduce((s, l) => s + l.quantity, 0),
  }));

  // Cost data — split by lot type
  const oldLots = variantLots.filter((l) => l.lot_type === 'old');
  const newLots = variantLots.filter((l) => l.lot_type === 'new');

  const oldCostPrices = oldLots.map((l) => l.cost_price).filter((v) => v > 0);
  const newCostPrices = newLots.map((l) => l.cost_price).filter((v) => v > 0);
  const oldMinCost = oldCostPrices.length > 0 ? Math.min(...oldCostPrices) : 0;
  const oldMaxCost = oldCostPrices.length > 0 ? Math.max(...oldCostPrices) : 0;
  const newMinCost = newCostPrices.length > 0 ? Math.min(...newCostPrices) : 0;
  const newMaxCost = newCostPrices.length > 0 ? Math.max(...newCostPrices) : 0;

  const allCostPrices = variantLots.map((l) => l.cost_price).filter((v) => v > 0);
  const minCost = allCostPrices.length > 0 ? Math.min(...allCostPrices) : 0;
  const maxCost = allCostPrices.length > 0 ? Math.max(...allCostPrices) : 0;
  const costRange = minCost === maxCost ? `฿${minCost.toLocaleString('th-TH')}` : `฿${minCost.toLocaleString('th-TH')} – ฿${maxCost.toLocaleString('th-TH')}`;

  // Sell prices — split by lot type
  const oldSellPrices = oldLots.map((l) => l.sell_price).filter((v) => v > 0);
  const newSellPrices = newLots.map((l) => l.sell_price).filter((v) => v > 0);
  const oldMinSell = oldSellPrices.length > 0 ? Math.min(...oldSellPrices) : 0;
  const oldMaxSell = oldSellPrices.length > 0 ? Math.max(...oldSellPrices) : 0;
  const newMinSell = newSellPrices.length > 0 ? Math.min(...newSellPrices) : 0;
  const newMaxSell = newSellPrices.length > 0 ? Math.max(...newSellPrices) : 0;

  const formatRange = (lo: number, hi: number) => lo === 0 ? '—' : lo === hi ? `฿${lo.toLocaleString('th-TH')}` : `฿${lo.toLocaleString('th-TH')} – ฿${hi.toLocaleString('th-TH')}`;

  // For variant products, use variant cost_price; for plain products, use lot cost
  const effectiveCost = hasVariants && selectedVariant ? selectedVariant.cost_price : minCost;

  // Connected platforms only
  const connectedPlatforms = useMemo(() => {
    return ALL_PLATFORMS.filter((pkey) => {
      if (pkey === 'storefront') return true;
      const setting = platformSettings.find((s) => s.platform === pkey);
      return setting?.is_connected ?? false;
    });
  }, [platformSettings]);

  // Auto-calculated prices from platform settings (online platforms only; storefront is manual)
  const autoPrices = useMemo(() => {
    const prices: Record<string, number> = {};
    for (const pkey of connectedPlatforms) {
      if (pkey === 'storefront') { prices[pkey] = 0; continue; }
      if (effectiveCost > 0) {
        prices[pkey] = calcPlatformPrice({ costPrice: effectiveCost, platform: pkey as 'storefront' | 'tiktok' | 'shopee' | 'lazada' | 'line', settings: platformSettings });
      } else {
        prices[pkey] = 0;
      }
    }
    return prices;
  }, [connectedPlatforms, effectiveCost, platformSettings]);

  // Determine displayed price: storefront always uses stored price (manual), online platforms use stored or auto-calc
  const displayPrices = useMemo(() => {
    const result: Record<string, { price: number; isAuto: boolean }> = {};
    const lot = variantLots[0];
    for (const pkey of connectedPlatforms) {
      if (pkey === 'storefront') {
        const stored = lot ? (lot.price_storefront as number) : 0;
        const sell = lot ? (lot.sell_price as number) : 0;
        result[pkey] = { price: stored > 0 ? stored : sell, isAuto: false };
      } else {
        const priceField = `price_${pkey}` as keyof Lot;
        const storedPrice = lot ? (lot[priceField] as number) : 0;
        if (storedPrice > 0) {
          result[pkey] = { price: storedPrice, isAuto: false };
        } else {
          result[pkey] = { price: autoPrices[pkey] ?? 0, isAuto: true };
        }
      }
    }
    return result;
  }, [connectedPlatforms, variantLots, autoPrices]);

  const allSellPrices = variantLots.map((l) => l.sell_price).filter((v) => v > 0);
  const minSell = allSellPrices.length > 0 ? Math.min(...allSellPrices) : 0;
  const maxSell = allSellPrices.length > 0 ? Math.max(...allSellPrices) : 0;
  const sellRange = minSell === maxSell ? `฿${minSell.toLocaleString('th-TH')}` : `฿${minSell.toLocaleString('th-TH')} – ฿${maxSell.toLocaleString('th-TH')}`;

  const avgPlatformPrice = Object.values(displayPrices).map((d) => d.price).filter((v) => v > 0);
  const avgSell = avgPlatformPrice.length > 0 ? avgPlatformPrice.reduce((a, b) => a + b, 0) / avgPlatformPrice.length : 0;
  const avgFeePct = connectedPlatforms.length > 0
    ? connectedPlatforms.reduce((sum, p) => sum + getEffectiveFeePct(effectiveCost, p, platformSettings), 0) / connectedPlatforms.length
    : 0;
  const approxMargin = avgSell > 0 && effectiveCost > 0 ? calcMargin(avgSell, effectiveCost, avgFeePct) : 0;

  // Variant stock data for progress bars
  const variantStockData = useMemo(() => {
    if (!hasVariants || !product?.variants) return [];
    return product.variants.map((v) => {
      const vLots = lots.filter((l) => l.variant_id === v.id);
      const vStock = vLots.reduce((s, l) => s + l.quantity, 0);
      return { variant: v, stock: vStock, isActive: v.id === selectedVariantId };
    });
  }, [hasVariants, product, lots, selectedVariantId]);

  const saveExpiry = async (lotId: string) => {
    await supabase.from('lots').update({ expiry_date: expiryValue || null }).eq('id', lotId);
    setEditingExpiry(null);
    load();
  };

  const saveStockAdjust = async (lotId: string) => {
    const newQty = Math.max(0, parseInt(stockAdjustValue) || 0);
    const lot = variantLots.find((l) => l.id === lotId);
    if (!lot) return;
    const diff = newQty - lot.quantity;
    if (diff !== 0) {
      await supabase.from('lots').update({ quantity: newQty }).eq('id', lotId);
      await supabase.from('stock_movements').insert({
        product_id: productId,
        lot_id: lotId,
        variant_id: selectedVariantId,
        branch_id: activeBranch?.id ?? null,
        movement_type: 'adjust',
        quantity: diff,
        reason: 'Stock set',
      });
    }
    setStockAdjustLot(null);
    setStockAdjustValue('');
    load();
  };

  const startInlinePriceEdit = () => {
    const lot = variantLots[0];
    setInlinePriceEdit(true);
    const vals: Record<string, string> = {};
    for (const pkey of connectedPlatforms) {
      const priceField = `price_${pkey}` as keyof Lot;
      vals[pkey] = lot ? String(lot[priceField] as number || '') : '';
    }
    setInlinePriceValues(vals);
  };

  const saveInlinePrices = async () => {
    const lot = variantLots[0];
    if (!lot) return;
    const updates: Record<string, number> = {};
    for (const pkey of connectedPlatforms) {
      updates[`price_${pkey}`] = parseFloat(inlinePriceValues[pkey] || '0') || 0;
    }
    await supabase.from('lots').update(updates).eq('id', lot.id);
    setInlinePriceEdit(false);
    setInlinePriceValues({});
    load();
  };

  const doToggle = async (type: 'product' | 'variant', id: string, activate: boolean, reason: string) => {
    if (type === 'product') {
      await supabase.from('products').update({
        status: activate ? 'active' : 'inactive',
        inactive_reason: activate ? null : reason,
      }).eq('id', id);
    } else {
      await supabase.from('product_variants').update({
        is_active: activate,
        inactive_reason: activate ? null : reason,
      }).eq('id', id);
    }
    setToggleTarget(null);
    load();
  };

  const handleToggleRequest = (type: 'product' | 'variant', id: string, name: string, isActive: boolean, reason: string | null) => {
    if (isActive) {
      setToggleTarget({ type, id, name, reason });
    } else {
      doToggle(type, id, true, '');
    }
  };

  const recalcAllPrices = async () => {
    const lot = variantLots[0];
    if (!lot || effectiveCost <= 0) return;
    const updates: Record<string, number> = {};
    for (const pkey of connectedPlatforms) {
      if (pkey === 'storefront') continue;
      updates[`price_${pkey}`] = calcPlatformPrice({ costPrice: effectiveCost, platform: pkey as 'storefront' | 'tiktok' | 'shopee' | 'lazada' | 'line', settings: platformSettings });
    }
    await supabase.from('lots').update(updates).eq('id', lot.id);
    load();
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
      </div>
    );
  }

  if (!product) {
    return <Card><EmptyState icon={<Package className="h-8 w-8" />} title="ไม่พบสินค้า" /></Card>;
  }

  // Breadcrumb info
  const displayName = hasVariants && selectedVariant ? selectedVariant.name : product.name;
  const displaySku = hasVariants && selectedVariant ? selectedVariant.sku : product.sku;
  const displayImage = hasVariants && selectedVariant?.image_url ? selectedVariant.image_url : product.image_url;
  const displayCost = hasVariants && selectedVariant ? selectedVariant.cost_price : effectiveCost;

  const productImages = [
    product.image_url,
    ...(product.variants ?? []).map((v) => v.image_url).filter(Boolean),
  ].filter(Boolean) as string[];

  const maxVariantStock = Math.max(...variantStockData.map((v) => v.stock), 1);

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 text-sm text-surface-500">
        <span>จัดการสินค้า</span>
        <ChevronLeft className="h-3 w-3 rotate-180 text-surface-300" />
        <span>{product.category ?? 'สินค้า'}</span>
        <ChevronLeft className="h-3 w-3 rotate-180 text-surface-300" />
        <span>{product.brand ?? '—'}</span>
        {hasVariants && selectedVariant && (
          <>
            <ChevronLeft className="h-3 w-3 rotate-180 text-surface-300" />
            <span className="font-medium text-primary-900">{selectedVariant.name}</span>
          </>
        )}
      </div>

      {/* === Variant Tab Selector === */}
      {hasVariants && (
        <div className="space-y-3">
          {/* Scrollable variant tabs */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {product.variants!.map((v) => {
              const isSelected = v.id === selectedVariantId;
              return (
                <button
                  key={v.id}
                  onClick={() => setSelectedVariantId(v.id)}
                  className={`shrink-0 rounded-pill px-4 py-2 text-sm font-medium transition-all duration-200 ${
                    isSelected
                      ? 'bg-primary-900 text-primary-50 shadow-sm'
                      : 'bg-surface-soft text-surface-600 hover:bg-surface-100'
                  }`}
                >
                  {v.name}
                </button>
              );
            })}
          </div>

          {/* Variant stock progress bars */}
          <div className="rounded-card bg-white p-4 shadow-card">
            <h4 className="mb-3 border-b border-surface-100 pb-2 font-display text-sm font-semibold text-primary-900">จำนวนคงเหลือตามตัวเลือกย่อย</h4>
            <div className="space-y-2.5">
              {variantStockData.map(({ variant, stock, isActive }) => (
                <button
                  key={variant.id}
                  onClick={() => setSelectedVariantId(variant.id)}
                  className={`flex w-full items-center gap-3 rounded-card p-2.5 text-left transition-all duration-200 ${
                    isActive ? 'bg-primary-50 ring-1 ring-primary-200' : 'bg-surface-soft hover:bg-surface-100'
                  }`}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-white">
                    <ProductImage src={variant.image_url} alt={variant.name} className="h-full w-full object-cover" iconClassName="h-4 w-4 text-surface-300" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className={`truncate text-sm ${isActive ? 'font-semibold text-primary-900' : 'text-surface-700'}`}>{variant.name}</span>
                        {!variant.is_active && (
                          <span className="shrink-0 rounded-pill bg-surface-100 px-1.5 py-0.5 text-[8px] text-surface-400" title={variant.inactive_reason ?? ''}>
                            ปิด{variant.inactive_reason ? `: ${variant.inactive_reason}` : ''}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {canEdit && (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleToggleRequest('variant', variant.id, variant.name, variant.is_active, variant.inactive_reason); }}
                            className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full transition-colors duration-200 ${variant.is_active ? 'bg-success-500' : 'bg-surface-300'}`}
                            title={variant.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                          >
                            <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${variant.is_active ? 'translate-x-3.5' : 'translate-x-0.5'}`} />
                          </button>
                        )}
                        <span className={`font-mono text-xs ${isActive ? 'font-semibold text-primary-900' : 'text-surface-500'}`}>{stock} หน่วย</span>
                      </div>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-pill bg-surface-100">
                      <div
                        className={`h-full rounded-pill transition-all duration-500 ${isActive ? 'bg-primary-700' : 'bg-surface-300'}`}
                        style={{ width: `${(stock / maxVariantStock) * 100}%` }}
                      />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* === Main Layout: Image Left (sticky) + Info Right === */}
      <div key={selectedVariantId ?? 'default'} className="animate-variant-fade grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        {/* Left: Sticky Product Image Column */}
        <div className="lg:sticky lg:top-6 lg:self-start space-y-3">
          <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-card bg-surface-soft shadow-card">
            {displayImage ? (
              <ZoomImage src={displayImage} alt={displayName} className="absolute inset-0 h-full w-full" />
            ) : (
              <Package className="h-24 w-24 text-surface-300" />
            )}
          </div>
          {/* Thumbnails */}
          {productImages.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">
              {productImages.map((img, i) => (
                <button
                  key={i}
                  className="h-16 w-16 shrink-0 overflow-hidden rounded-card border-2 border-surface-200 bg-surface-soft transition hover:border-primary-300"
                >
                  <ProductImage src={img} alt={`${product.name} ${i + 1}`} className="h-full w-full object-cover" iconClassName="h-5 w-5 text-surface-300" />
                </button>
              ))}
            </div>
          )}
          {/* Quick stats under image */}
          <div className="grid grid-cols-3 gap-2">
            <StatCard label="สต็อกรวม" value={String(totalStock)} hint="หน่วย" icon={<Package className="h-4 w-4" />} animate />
            <StatCard label="ล็อต" value={String(variantLots.length)} hint="ล็อต" icon={<Boxes className="h-4 w-4" />} animate />
            <StatCard label="เคลื่อนไหว" value={String(movements.length)} hint="20 ล่าสุด" icon={<ArrowLeftRight className="h-4 w-4" />} variant="dark" animate />
          </div>
        </div>

        {/* Right: Info Sections */}
        <div className="space-y-5">
          {/* Header */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="font-display text-2xl text-primary-900">{displayName}</h3>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge tone={hasVariants ? 'primary' : 'neutral'}>
                  {hasVariants ? `สินค้าหลัก (${product.variants!.length} ตัวเลือก)` : 'สินค้าเดี่ยว'}
                </Badge>
                {canEdit ? (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleToggleRequest('product', product.id, product.name, product.status === 'active', product.inactive_reason)}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${product.status === 'active' ? 'bg-success-500' : 'bg-surface-300'}`}
                      title={product.status === 'active' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                    >
                      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${product.status === 'active' ? 'translate-x-4' : 'translate-x-1'}`} />
                    </button>
                    {product.status !== 'active' && (
                      <span className="rounded-pill bg-surface-100 px-2 py-0.5 text-[10px] text-surface-500" title={product.inactive_reason ?? ''}>
                        ปิดใช้งาน{product.inactive_reason ? `: ${product.inactive_reason}` : ''}
                      </span>
                    )}
                  </div>
                ) : (
                  <Badge tone={product.status === 'active' ? 'success' : 'neutral'} dot>
                    {product.status === 'active' ? 'ใช้งาน' : product.status === 'inactive' ? 'ไม่ใช้งาน' : 'เลิกขาย'}
                  </Badge>
                )}
                {displaySku && <span className="font-mono text-xs text-surface-500">SKU: {displaySku}</span>}
                {product.barcode && <span className="font-mono text-xs text-surface-500">บาร์โค้ด: {product.barcode}</span>}
              </div>
              {product.brand && (
                <p className="mt-1.5 text-sm text-surface-500">
                  แบรนด์: {product.brand} · หมวดหมู่: {product.category ?? '—'} · ขนาด: {product.size ?? '—'}
                </p>
              )}
            </div>
            {canEdit && (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setShowEdit(true)} leftIcon={<Edit className="h-3.5 w-3.5" />}>แก้ไขสินค้า</Button>
              </div>
            )}
          </div>

          {/* === Section: Platform Prices (auto-calculated) === */}
          <div className="rounded-card bg-white p-4 shadow-card">
            <div className="mb-4 flex items-center justify-between border-b border-surface-100 pb-2">
              <div className="flex items-center gap-2">
                <h4 className="font-display text-sm font-semibold text-primary-900">ราคาที่แสดงบนแพลตฟอร์ม</h4>
                <span className="rounded-pill bg-primary-50 px-2 py-0.5 text-[10px] font-medium text-primary-600">อัตโนมัติจากตั้งค่าระบบ</span>
              </div>
              <div className="flex gap-1.5">
                {canEdit && !inlinePriceEdit && (
                  <>
                    <Button size="sm" variant="tertiary" onClick={recalcAllPrices} leftIcon={<TrendingUp className="h-3 w-3" />}>รีคำนวณ</Button>
                    <Button size="sm" variant="tertiary" onClick={startInlinePriceEdit} leftIcon={<Edit className="h-3 w-3" />}>แก้ไขราคา</Button>
                  </>
                )}
              </div>
            </div>
            {variantLots.length > 0 || effectiveCost > 0 ? (
              <div className="space-y-3">
                {connectedPlatforms.map((pkey) => {
                  const info = displayPrices[pkey] ?? { price: 0, isAuto: true };
                  const feePct = getEffectiveFeePct(displayCost, pkey, platformSettings);
                  const margin = info.price > 0 && displayCost > 0 ? calcMargin(info.price, displayCost, feePct) : 0;
                  return (
                    <div key={pkey} className="flex flex-col gap-2 rounded-card bg-surface-soft px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className={`rounded-pill px-3 py-1.5 text-xs font-semibold ${PLATFORM_COLORS[pkey]}`}>
                          {PLATFORM_LABELS[pkey]}
                        </span>
                        {info.isAuto ? (
                          <span className="rounded-pill bg-primary-50 px-2 py-0.5 text-[10px] font-medium text-primary-500">อัตโนมัติ</span>
                        ) : (
                          <span className="rounded-pill bg-accent-100 px-2 py-0.5 text-[10px] font-medium text-accent-700">กำหนดเอง</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        {inlinePriceEdit ? (
                          <input
                            type="number"
                            value={inlinePriceValues[pkey] ?? ''}
                            onChange={(e) => setInlinePriceValues({ ...inlinePriceValues, [pkey]: e.target.value })}
                            className="input-field w-28 py-1.5 text-base"
                            placeholder="0"
                          />
                        ) : (
                          <>
                            <span className="rounded-card bg-primary-900/5 px-4 py-1.5 font-mono text-lg font-bold text-primary-900">
                              ฿{info.price > 0 ? info.price.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : '—'}
                            </span>
                            {info.price > 0 && displayCost > 0 && (
                              <span className="hidden whitespace-nowrap text-xs text-surface-400 md:inline">มาร์จิ้น {margin.toFixed(0)}%</span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
                {inlinePriceEdit && (
                  <div className="flex justify-end gap-2 pt-2">
                    <Button size="sm" variant="tertiary" onClick={() => { setInlinePriceEdit(false); setInlinePriceValues({}); }} leftIcon={<X className="h-3 w-3" />}>ยกเลิก</Button>
                    <Button size="sm" onClick={saveInlinePrices} leftIcon={<Save className="h-3 w-3" />}>บันทึกราคา</Button>
                  </div>
                )}
                {ALL_PLATFORMS.length > connectedPlatforms.length && (
                  <p className="pt-1 text-[10px] text-surface-400">
                    แพลตฟอร์มที่ปิดการเชื่อมต่อ: {ALL_PLATFORMS.filter((p) => !connectedPlatforms.includes(p)).map((p) => PLATFORM_LABELS[p]).join(', ')}
                  </p>
                )}
              </div>
            ) : (
              <p className="py-4 text-center text-sm text-surface-400">กรอกต้นทุนเพื่อคำนวณราคาอัตโนมัติ</p>
            )}
          </div>

          {/* === Section: Cost & Margin (with lot-type split) === */}
          <div className="rounded-card bg-white p-4 shadow-card">
            <h4 className="mb-3 border-b border-surface-100 pb-2 font-display text-sm font-semibold text-primary-900">ราคาทุนและกำไร</h4>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-card bg-surface-soft p-3">
                <p className="text-xs text-surface-500">ต้นทุน{hasVariants ? '' : ' (ช่วง)'}</p>
                <p className="mt-1 font-display text-base font-semibold text-primary-900">
                  {hasVariants && displayCost > 0 ? `฿${displayCost.toLocaleString('th-TH')}` : costRange}
                </p>
              </div>
              <div className="rounded-card bg-surface-soft p-3">
                <p className="text-xs text-surface-500">ราคาขาย{hasVariants ? '' : ' (ช่วง)'}</p>
                <p className="mt-1 font-display text-base font-semibold text-primary-900">{sellRange}</p>
              </div>
              <div className="rounded-card bg-surface-soft p-3">
                <p className="text-xs text-surface-500">กำไรเฉลี่ย</p>
                <p className="mt-1 font-display text-base font-semibold text-success-600">{approxMargin.toFixed(1)}%</p>
              </div>
              <div className="rounded-card bg-surface-soft p-3">
                <p className="text-xs text-surface-500">แจ้งเตือนขั้นต่ำ</p>
                <p className="mt-1 font-display text-base font-semibold text-primary-900">{product.min_stock_alert} หน่วย</p>
              </div>
            </div>

            {/* Lot-type price breakdown */}
            {(hasOldLots || hasNewLots) && (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {hasOldLots && (
                  <div className="rounded-card border border-warning-200 bg-warning-50/50 p-3">
                    <div className="mb-2 flex items-center gap-2">
                      <Badge tone="warning" dot>ล็อตเก่า</Badge>
                      <span className="text-[10px] text-surface-400">{oldLots.length} ล็อต</span>
                    </div>
                    <div className="space-y-1 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-surface-500">ต้นทุน</span>
                        <span className="font-mono font-semibold text-primary-900">{formatRange(oldMinCost, oldMaxCost)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-surface-500">ราคาขาย</span>
                        <span className="font-mono font-semibold text-primary-900">{formatRange(oldMinSell, oldMaxSell)}</span>
                      </div>
                    </div>
                  </div>
                )}
                {hasNewLots && (
                  <div className="rounded-card border border-success-200 bg-success-50/50 p-3">
                    <div className="mb-2 flex items-center gap-2">
                      <Badge tone="success" dot>ล็อตใหม่</Badge>
                      <span className="text-[10px] text-surface-400">{newLots.length} ล็อต</span>
                    </div>
                    <div className="space-y-1 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-surface-500">ต้นทุน</span>
                        <span className="font-mono font-semibold text-primary-900">{formatRange(newMinCost, newMaxCost)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-surface-500">ราคาขาย</span>
                        <span className="font-mono font-semibold text-primary-900">{formatRange(newMinSell, newMaxSell)}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {approxMargin > 0 && (
              <p className="mt-3 rounded-pill bg-success-50 px-3 py-2 text-xs text-success-700">
                มาร์จิ้นเฉลี่ยบนแพลตฟอร์ม ≈ {approxMargin.toFixed(0)}%
                {displayCost > 0 && avgSell > 0 && ` (ทุน ฿${displayCost.toLocaleString('th-TH')} → ขายเฉลี่ย ฿${avgSell.toFixed(0).toLocaleString('th-TH')})`}
              </p>
            )}
          </div>

          {/* === Section: Stock Management === */}
          <div className="rounded-card bg-white p-4 shadow-card">
            <h4 className="mb-3 border-b border-surface-100 pb-2 font-display text-sm font-semibold text-primary-900">จัดการสต็อกสินค้านี้</h4>
            <div className="space-y-2">
              {visibleFilteredLots.length === 0 && hiddenCount === 0 ? (
                <p className="py-4 text-center text-sm text-surface-400">ไม่มีล็อต</p>
              ) : (
                <>
                  {visibleFilteredLots.map((l) => {
                    const isExpiring = l.expiry_date && (new Date(l.expiry_date).getTime() - Date.now()) / 86400000 <= 30;
                    const isExpired = l.expiry_date && new Date(l.expiry_date) < new Date();
                    const isLowStock = product.min_stock_alert > 0 && l.quantity < product.min_stock_alert;
                    const isStockEditing = stockAdjustLot === l.id;
                    const images = lotImages[l.id] ?? [];
                    return (
                    <div key={l.id} className="rounded-card bg-surface-soft p-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <Badge tone={l.lot_type === 'old' ? 'warning' : 'success'} dot>{l.lot_type === 'old' ? 'เก่า' : 'ใหม่'}</Badge>
                          <div>
                            <p className="text-sm font-medium text-primary-900">{l.lot_number ?? 'ไม่มีเลขล็อต'}</p>
                            <p className="font-mono text-xs text-surface-500">
                              ทุน ฿{Number(l.cost_price).toLocaleString('th-TH')} · ขาย ฿{Number(l.sell_price).toLocaleString('th-TH')}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {canEdit && isStockEditing ? (
                            <div className="flex items-center gap-1">
                              <button onClick={() => setStockAdjustValue(String(Math.max(0, (parseInt(stockAdjustValue) || 0) - 1)))} className="rounded-pill bg-surface-200 p-1.5 transition hover:bg-surface-300">
                                <Minus className="h-3 w-3" />
                              </button>
                              <input type="number" value={stockAdjustValue} onChange={(e) => setStockAdjustValue(e.target.value)} className="input-field w-16 py-1 text-center text-sm" />
                              <button onClick={() => setStockAdjustValue(String((parseInt(stockAdjustValue) || 0) + 1))} className="rounded-pill bg-surface-200 p-1.5 transition hover:bg-surface-300">
                                <Plus className="h-3 w-3" />
                              </button>
                              <Button size="sm" onClick={() => saveStockAdjust(l.id)}>บันทึกสต็อก</Button>
                              <button onClick={() => { setStockAdjustLot(null); setStockAdjustValue(''); }} className="rounded-pill bg-surface-200 p-1.5 text-surface-500 transition hover:bg-surface-300">
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <Badge tone={l.quantity > 0 ? 'primary' : 'error'} dot>{l.quantity} หน่วย</Badge>
                              {canEdit && (
                                <button onClick={() => { setStockAdjustLot(l.id); setStockAdjustValue(String(l.quantity)); }} className="text-surface-400 transition hover:text-primary-700" title="ปรับสต็อก">
                                  <Edit className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <span className="text-xs text-surface-400">หมดอายุ:</span>
                        {editingExpiry === l.id ? (
                          <div className="flex items-center gap-1">
                            <input type="date" value={expiryValue} onChange={(e) => setExpiryValue(e.target.value)} className="input-field w-36 py-1 text-xs" />
                            <Button size="sm" onClick={() => saveExpiry(l.id)}>บันทึก</Button>
                          </div>
                        ) : (
                          <button
                            onClick={() => { if (canEdit) { setEditingExpiry(l.id); setExpiryValue(l.expiry_date ?? ''); } }}
                            className={`text-xs ${canEdit ? 'cursor-pointer hover:text-primary-700' : ''} ${isExpired ? 'text-error-600' : isExpiring ? 'text-accent-600' : 'text-surface-500'}`}
                          >
                            {l.expiry_date ?? 'ไม่มีวันหมดอายุ'}
                            {isExpired && <Badge tone="error" className="ml-1 text-[8px]">หมดอายุแล้ว</Badge>}
                            {isExpiring && !isExpired && <Badge tone="warning" className="ml-1 text-[8px]">ใกล้หมดอายุ</Badge>}
                            {canEdit && <span className="ml-1 text-[10px] text-surface-400">(คลิกเพื่อแก้ไข)</span>}
                          </button>
                        )}
                        {isLowStock && <Badge tone="error" className="text-[8px]">สต็อกต่ำ</Badge>}
                      </div>
                      {images.length > 0 && (
                        <div className="mt-2 flex gap-1.5 overflow-x-auto">
                          {images.map((img, i) => (
                            <div key={i} className="h-14 w-14 shrink-0 overflow-hidden rounded-card border border-surface-200 bg-white">
                              <img src={img} alt={`ล็อต ${l.lot_number ?? ''} ${i + 1}`} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                  })}
                  {hiddenCount > 0 && (
                    <button
                      onClick={() => setShowEmptyOldLots((v) => !v)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-card border border-dashed border-surface-200 py-2 text-xs text-surface-400 transition hover:bg-surface-50 hover:text-surface-600"
                    >
                      {showEmptyOldLots ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {showEmptyOldLots ? `ซ่อนล็อตเก่าที่หมดแล้ว (${hiddenCount} ล็อต)` : `แสดงล็อตเก่าที่หมดแล้ว (${hiddenCount} ล็อต)`}
                    </button>
                  )}
                </>
              )}
            </div>
            {showLotToggle && (
              <div className="mt-3 flex justify-center">
                <div className="flex rounded-pill bg-surface-soft p-1">
                  {(['all', 'new', 'old'] as const).map((f) => (
                    <button key={f} onClick={() => setLotFilter(f)} className={`rounded-pill px-3 py-1 text-xs font-medium transition ${lotFilter === f ? 'bg-primary-900 text-primary-50' : 'text-surface-600'}`}>
                      {f === 'all' ? 'ทั้งหมด' : f === 'new' ? 'ใหม่' : 'เก่า'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* === Section: Stock Movement Chart === */}
          <div className="rounded-card bg-white p-4 shadow-card">
            <h4 className="mb-3 border-b border-surface-100 pb-2 font-display text-sm font-semibold text-primary-900">การเข้า-ออกสต็อก 30 วัน</h4>
            <StockMovementChart data={flowData} />
          </div>

          {/* === Section: Stock by Branch === */}
          <div className="rounded-card bg-white p-4 shadow-card">
            <h4 className="mb-3 border-b border-surface-100 pb-2 font-display text-sm font-semibold text-primary-900">สต็อกตามสาขา</h4>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stockByBranch.map((s) => {
                const isCurrent = s.branch.id === activeBranch?.id;
                const isLow = product.min_stock_alert > 0 && s.quantity < product.min_stock_alert;
                return (
                  <div key={s.branch.id} className="rounded-card bg-surface-soft p-3 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <p className="text-xs text-surface-500">{s.branch.name}</p>
                      {isCurrent && <Badge tone="primary" className="text-[8px]">ปัจจุบัน</Badge>}
                    </div>
                    <p className={`mt-1 font-display text-lg font-semibold ${isLow ? 'text-error-600' : 'text-primary-900'}`}>{s.quantity}</p>
                    <p className="font-mono text-xs text-surface-400">หน่วย</p>
                    {isLow && <Badge tone="error" className="mt-1 text-[8px]">ต่ำ</Badge>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* === Movement History === */}
      <Card animate>
        <CardBody>
          <p className="label-mono mb-3">ประวัติการเคลื่อนไหว (20 ล่าสุด)</p>
          {movements.length === 0 ? (
            <p className="py-4 text-center text-sm text-surface-400">ไม่มีบันทึก</p>
          ) : (
            <div className="space-y-2">
              {movements.map((m) => (
                <div key={m.id} className="flex items-center justify-between rounded-pill bg-surface-soft px-4 py-2">
                  <div className="flex items-center gap-3">
                    <Badge tone={m.movement_type === 'receive' || m.movement_type === 'return' ? 'success' : m.movement_type === 'withdraw' ? 'error' : 'info'}>
                      {m.movement_type === 'receive' ? 'รับเข้า' : m.movement_type === 'withdraw' ? 'เบิก' : m.movement_type === 'transfer' ? 'โอน' : m.movement_type === 'adjust' ? 'ปรับ' : 'คืน'}
                    </Badge>
                    <span className="font-mono text-xs text-surface-500">{m.quantity > 0 ? '+' : ''}{m.quantity} หน่วย</span>
                    {m.reason && <span className="text-xs text-surface-400">{m.reason}</span>}
                  </div>
                  <span className="font-mono text-xs text-surface-400">
                    {new Date(m.created_at).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {showEdit && product && (
        <EditProductModal product={product} onClose={() => setShowEdit(false)} onSaved={() => { setShowEdit(false); load(); }} />
      )}
      {showPriceEdit && product && (
        <EditProductModal product={product} editMode="price" onClose={() => setShowPriceEdit(false)} onSaved={() => { setShowPriceEdit(false); load(); }} />
      )}
      {toggleTarget && (
        <StatusToggleModal
          open
          itemName={toggleTarget.name}
          currentReason={toggleTarget.reason}
          onClose={() => setToggleTarget(null)}
          onConfirm={(reason) => doToggle(toggleTarget.type, toggleTarget.id, false, reason)}
        />
      )}

      {/* === Image Lightbox === */}

    </div>
  );
}
