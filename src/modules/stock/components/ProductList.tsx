import { Fragment, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Search, Plus, Package, Copy, Clipboard, LayoutGrid, List, AlertTriangle, Trash2, CheckSquare, Square, X, ImagePlus, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, StatCard, Pagination } from '@/components/ui';
import type { Product, ProductVariant, Lot, PlatformSetting } from '@/lib/types';
import { ProductForm } from './ProductForm';
import { EditProductModal } from './EditProductModal';
import { PriceHoverPopup } from './PriceHoverPopup';
import { StatusToggleModal } from './StatusToggleModal';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { PLATFORM_LABELS, PLATFORM_COLORS, normalizeBarcode, barcodeMatches } from '../lib/pricing';
import { ProductImage } from './ProductImage';
import { QuickStockModal } from './QuickStockModal';

interface ProductListProps {
  onSelectProduct: (id: string, variantId?: string) => void;
}

const PLATFORM_KEYS = ['storefront', 'tiktok', 'shopee', 'lazada', 'line'] as const;
type PlatformKey = typeof PLATFORM_KEYS[number];

const LOT_TAG_OLD = 'rounded-pill bg-surface-200 px-1.5 py-0.5 text-[8px] font-medium text-surface-600';
const LOT_TAG_NEW = 'rounded-pill bg-success-100 px-1.5 py-0.5 text-[8px] font-medium text-success-700';

type SellerTag = 'hot' | 'medium' | 'cold';

const SELLER_TAG_STYLES: Record<SellerTag, { label: string; className: string }> = {
  hot: { label: 'ขายดี', className: 'bg-success-100 text-success-700' },
  medium: { label: 'ปานกลาง', className: 'bg-accent-100 text-accent-700' },
  cold: { label: 'ขายไม่ออก', className: 'bg-surface-200 text-surface-500' },
};

function SellerTagBadge({ tag }: { tag: SellerTag | undefined }) {
  if (!tag) return null;
  const s = SELLER_TAG_STYLES[tag];
  return <span className={`rounded-pill px-1.5 py-0.5 text-[8px] font-medium ${s.className}`}>{s.label}</span>;
}

function computeSellerTags(withdraws: { product_id: string; created_at: string }[]): Record<string, SellerTag> {
  const cutoff = Date.now() - 60 * 24 * 60 * 60 * 1000;
  const monthly: Record<string, Record<string, number>> = {};
  for (const w of withdraws) {
    const timestamp = new Date(w.created_at).getTime();
    if (!Number.isFinite(timestamp) || timestamp < cutoff) continue;
    if (!monthly[w.product_id]) monthly[w.product_id] = {};
    const m = w.created_at.slice(0, 7);
    monthly[w.product_id][m] = (monthly[w.product_id][m] ?? 0) + 1;
  }
  const tags: Record<string, SellerTag> = {};
  for (const [pid, months] of Object.entries(monthly)) {
    const maxMonthly = Math.max(...Object.values(months));
    tags[pid] = maxMonthly >= 15 ? 'hot' : 'medium';
  }
  return tags;
}

function readUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const p = parseInt(params.get('page') ?? '', 10);
  const ps = parseInt(params.get('perPage') ?? '', 10);
  return {
    page: !isNaN(p) && p >= 1 ? p : 1,
    pageSize: !isNaN(ps) && [25, 50, 100, 200, 500, 1000].includes(ps) ? ps : 50,
    search: params.get('search') ?? '',
    brand: params.get('brand') ?? '',
    category: params.get('category') ?? '',
    status: params.get('status') ?? '',
    lot: params.get('lot') ?? '',
    lowStock: params.get('lowStock') === '1',
    view: (params.get('view') === 'list' ? 'list' : 'grid') as 'grid' | 'list',
  };
}

export function ProductList({ onSelectProduct }: ProductListProps) {
  const { activeBranch, access } = useAuth();
  const urlInit = useRef(readUrlParams());
  const [products, setProducts] = useState<(Product & { lots?: Lot[]; allLots?: Lot[]; variants?: ProductVariant[] })[]>([]);
  const [statsProducts, setStatsProducts] = useState<{ id: string; min_stock_alert: number; lots: Lot[] }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(urlInit.current.search);
  const [debouncedSearch, setDebouncedSearch] = useState(urlInit.current.search);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(urlInit.current.view);
  const [filterBrand, setFilterBrand] = useState(urlInit.current.brand);
  const [filterCategory, setFilterCategory] = useState(urlInit.current.category);
  const [brandOptions, setBrandOptions] = useState<string[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [filterStatus, setFilterStatus] = useState(urlInit.current.status);
  const [filterLot, setFilterLot] = useState(urlInit.current.lot);
  const [filterLowStock, setFilterLowStock] = useState(urlInit.current.lowStock);
  const [sellerTags, setSellerTags] = useState<Record<string, SellerTag>>({});
  const [filterSeller, setFilterSeller] = useState<'' | SellerTag>('');
  const [showFilters, setShowFilters] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showQuickStock, setShowQuickStock] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedVariants, setExpandedVariants] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(urlInit.current.page);
  const [pageSize, setPageSize] = useState(urlInit.current.pageSize);
  const [totalItems, setTotalItems] = useState(0);
  const [totalStockAll, setTotalStockAll] = useState(0);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<{ type: 'product' | 'variant'; id: string; name: string; parentId?: string; reason: string | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ product: Product; refCount: number; refDetails: string[] } | null>(null);
  const [checkingRefs, setCheckingRefs] = useState(false);
  const [platformSettings, setPlatformSettings] = useState<PlatformSetting[]>([]);
  const [dragOverImageId, setDragOverImageId] = useState<string | null>(null);
  const [imageOverrides, setImageOverrides] = useState<Record<string, string>>({});
  const [brokenImageIds, setBrokenImageIds] = useState<Set<string>>(new Set());
  const isInitialMount = useRef(true);

  const canEdit = access.stock === 'full';
  const tableTopRef = useRef<HTMLDivElement>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    const offset = Math.max(0, (page - 1) * pageSize);
    let q = supabase
      .from('products')
      .select('*, lots(*), variants:product_variants(*)', { count: 'exact' })
      .order('name', { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (filterStatus) q = q.eq('status', filterStatus);
    if (filterBrand) q = q.eq('brand', filterBrand);
    if (filterCategory) q = q.eq('category', filterCategory);
    if (debouncedSearch) {
      const s = debouncedSearch.trim();
      q = q.or(`name.ilike.%${s}%,sku.ilike.%${s}%,barcode.ilike.%${s}%`);
    }

    const { data, count, error } = await q;
    if (error) {
      console.error('Failed to load products:', error);
    } else {
      if (data) {
        const mapped = (data as (Product & { lots?: Lot[]; variants?: ProductVariant[] })[]).map((p) => ({
          ...p,
          allLots: (p.lots ?? []).filter((l) => Number(l.cost_price) > 0),
          lots: activeBranch ? (p.lots ?? []).filter((l) => l.branch_id === activeBranch.id && Number(l.cost_price) > 0) : (p.lots ?? []).filter((l) => Number(l.cost_price) > 0),
        }));
        setProducts(mapped);
      }
      if (count !== null && count !== undefined) setTotalItems(count);
    }

    // Load all product stock summaries for accurate dashboard stats, independently of the paged list.
    const statsRows: { id: string; min_stock_alert: number; lots: Lot[] }[] = [];
    for (let statsOffset = 0; ; statsOffset += 1000) {
      const { data: statsData, error: statsError } = await supabase
        .from('products')
        .select('id, min_stock_alert, lots(quantity, branch_id, expiry_date)')
        .range(statsOffset, statsOffset + 999);
      if (statsError) break;
      statsRows.push(...((statsData ?? []) as { id: string; min_stock_alert: number; lots: Lot[] }[]).map((product) => ({
        ...product,
        lots: (product.lots ?? []).filter((lot) => !activeBranch || lot.branch_id === activeBranch.id),
      })));
      if (!statsData || statsData.length < 1000) break;
    }
    setStatsProducts(statsRows);

    // Fetch total stock across ALL products matching the same filter (not just current page)
    let stockQ = supabase.from('lots')
      .select('quantity')
      .eq('is_active', true);
    if (activeBranch) stockQ = stockQ.eq('branch_id', activeBranch.id);
    if (filterStatus) {
      const { data: filteredProdIds } = await supabase.from('products').select('id').eq('status', filterStatus);
      const ids = (filteredProdIds ?? []).map((p: { id: string }) => p.id);
      if (ids.length === 0) { setTotalStockAll(0); setLoading(false); return; }
      stockQ = stockQ.in('product_id', ids);
    }
    if (filterBrand || filterCategory || debouncedSearch) {
      let prodIdQ = supabase.from('products').select('id');
      if (filterBrand) prodIdQ = prodIdQ.eq('brand', filterBrand);
      if (filterCategory) prodIdQ = prodIdQ.eq('category', filterCategory);
      if (debouncedSearch) {
        const s = debouncedSearch.trim();
        prodIdQ = prodIdQ.or(`name.ilike.%${s}%,sku.ilike.%${s}%,barcode.ilike.%${s}%`);
      }
      const { data: filteredProdIds } = await prodIdQ;
      const ids = (filteredProdIds ?? []).map((p: { id: string }) => p.id);
      if (ids.length === 0) { setTotalStockAll(0); setLoading(false); return; }
      stockQ = stockQ.in('product_id', ids);
    }
    const { data: stockData } = await stockQ;
    const totalStock = (stockData ?? []).reduce((s, l) => s + (l.quantity || 0), 0);
    setTotalStockAll(totalStock);

    setLoading(false);
  }, [activeBranch, page, pageSize, filterStatus, filterBrand, filterCategory, debouncedSearch]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  useEffect(() => {
    if (isInitialMount.current) { isInitialMount.current = false; return; }
    const params = new URLSearchParams();
    if (page > 1) params.set('page', String(page));
    if (pageSize !== 50) params.set('perPage', String(pageSize));
    if (search) params.set('search', search);
    if (filterBrand) params.set('brand', filterBrand);
    if (filterCategory) params.set('category', filterCategory);
    if (filterStatus) params.set('status', filterStatus);
    if (filterLot) params.set('lot', filterLot);
    if (filterLowStock) params.set('lowStock', '1');
    if (viewMode === 'list') params.set('view', 'list');
    const qs = params.toString();
    const newUrl = qs ? `${window.location.pathname}?${qs}${window.location.hash}` : `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, '', newUrl);
  }, [page, pageSize, search, filterBrand, filterCategory, filterStatus, filterLot, filterLowStock, viewMode]);

  const handlePageChange = (p: number) => {
    setPage(p);
    tableTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePageSizeChange = (n: number) => {
    setPageSize(n);
    setPage(1);
    tableTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    supabase.from('platform_settings').select('*').then(({ data }) => {
      if (data) setPlatformSettings(data as PlatformSetting[]);
    });
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel('stock-products-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        loadProducts();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lots' }, () => {
        loadProducts();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_movements' }, () => {
        loadProducts();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, () => {
        loadProducts();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadProducts]);

  useEffect(() => {
    supabase
      .from('stock_movements')
      .select('product_id, created_at')
      .eq('movement_type', 'withdraw')
      .then(({ data }) => {
        if (data) setSellerTags(computeSellerTags(data as { product_id: string; created_at: string }[]));
      });
  }, []);

  useEffect(() => {
    const loadFilterOptions = async () => {
      const q = supabase.from('products').select('brand, category');
      const { data } = await q;
      const rows = (data ?? []) as { brand: string | null; category: string | null }[];
      const brands = [...new Set(rows.map((r) => r.brand).filter((value): value is string => Boolean(value)))].sort();
      setBrandOptions(brands);
      const categories = [...new Set(
        rows
          .filter((r) => !filterBrand || r.brand === filterBrand)
          .map((r) => r.category)
          .filter((value): value is string => Boolean(value))
      )].sort();
      setCategoryOptions(categories);
    };
    loadFilterOptions();
  }, [activeBranch, filterBrand]);

  const searchLower = debouncedSearch.toLowerCase();
  const searchNorm = normalizeBarcode(debouncedSearch);

  const filtered = useMemo(() => {
    let result = products;
    if (filterLot) {
      result = result.filter((p) => p.lots?.some((l) => l.lot_type === filterLot));
    }
    if (filterLowStock) {
      result = result.filter((p) => {
        const lotsToCheck = filterLot ? (p.lots?.filter((l) => l.lot_type === filterLot) ?? []) : (p.lots ?? []);
        const stock = lotsToCheck.reduce((s, l) => s + l.quantity, 0);
        return stock < (p.min_stock_alert ?? 0);
      });
    }
    if (filterSeller) {
      result = result.filter((p) => (sellerTags[p.id] ?? 'cold') === filterSeller);
    }
    return result;
  }, [products, searchLower, searchNorm, filterLot, filterLowStock, filterSeller, sellerTags]);

  const lowStockProducts = useMemo(() => {
    return statsProducts.filter((p) => {
      const stock = (p.lots ?? []).reduce((s, l) => s + l.quantity, 0);
      return p.min_stock_alert > 0 && stock < p.min_stock_alert;
    });
  }, [statsProducts]);

  const lowStockByTag = useMemo(() => {
    const counts = { hot: 0, medium: 0, cold: 0 };
    for (const p of lowStockProducts) {
      counts[sellerTags[p.id] ?? 'cold']++;
    }
    return counts;
  }, [lowStockProducts, sellerTags]);

  const totalStock = totalStockAll;

  const expiringSoon = useMemo(() => {
    const now = new Date();
    const threshold = new Date();
    threshold.setDate(threshold.getDate() + 30);
    return statsProducts.filter((p) =>
      p.lots?.some((l) => l.expiry_date && new Date(l.expiry_date) <= threshold && new Date(l.expiry_date) >= now)
    ).length;
  }, [statsProducts]);

  const getMatchTerm = (p: Product & { variants?: ProductVariant[] }): string | undefined => {
    if (!debouncedSearch) return undefined;
    if (p.sku && normalizeBarcode(p.sku) === searchNorm) return p.sku;
    if (p.barcode && barcodeMatches(debouncedSearch, p.barcode)) return p.barcode;
    if (p.name?.toLowerCase().includes(searchLower)) return p.name;
    return undefined;
  };

  const getVariantMatchTerm = (v: ProductVariant): string | undefined => {
    if (!debouncedSearch) return undefined;
    if (v.sku && normalizeBarcode(v.sku) === searchNorm) return v.sku;
    if (v.barcode && barcodeMatches(debouncedSearch, v.barcode)) return v.barcode;
    if (v.name?.toLowerCase().includes(searchLower)) return v.name;
    return undefined;
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleVariants = (id: string) => {
    setExpandedVariants((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyCode = async (code: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await navigator.clipboard.writeText(code);
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1600);
  };

  const copyProduct = async (p: Product, e: React.MouseEvent) => {
    e.stopPropagation();
    const { data } = await supabase.from('products').insert({
      name: `${p.name} (copy)`,
      brand: p.brand,
      category: p.category,
      sku: null,
      barcode: null,
      description: p.description,
      image_url: p.image_url,
      product_type: 'plain',
      status: 'inactive',
      size: p.size,
      base_unit: p.base_unit,
      min_stock_alert: p.min_stock_alert,
    }).select().single();
    if (data) loadProducts();
  };

  const handleImageDrop = async (productId: string, e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverImageId(null);
    const file = e.dataTransfer.files?.[0];
    let imageUrl = '';

    if (file && file.type.startsWith('image/')) {
      const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('product-images').upload(path, file, { cacheControl: '3600', upsert: false });
      if (uploadError) return;
      imageUrl = supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl;
    } else {
      const uriList = e.dataTransfer.getData('text/uri-list').split('\n').map((value) => value.trim()).find((value) => /^https?:\/\//i.test(value)) ?? '';
      const html = e.dataTransfer.getData('text/html');
      const htmlImageUrl = html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? '';
      const textUrl = e.dataTransfer.getData('text/plain').trim();
      imageUrl = htmlImageUrl || uriList || textUrl;
    }

    if (!/^https?:\/\//i.test(imageUrl)) return;
    const { error } = await supabase.from('products').update({ image_url: imageUrl }).eq('id', productId);
    if (!error) {
      setImageOverrides((previous) => ({ ...previous, [productId]: imageUrl }));
      loadProducts();
    }
  };

  const hasUsableImage = (product: Product) => Boolean((imageOverrides[product.id] ?? product.image_url) && !brokenImageIds.has(product.id));

  const handleToggleRequest = (type: 'product' | 'variant', id: string, name: string, isActive: boolean, parentId: string | undefined, reason: string | null, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isActive) {
      setToggleTarget({ type, id, name, parentId, reason });
    } else {
      doToggle(type, id, true, '', parentId);
    }
  };

  const doToggle = async (type: 'product' | 'variant', id: string, activate: boolean, reason: string, parentId?: string) => {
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
    loadProducts();
  };

  const checkRefsAndDelete = async (p: Product, e: React.MouseEvent) => {
    e.stopPropagation();
    setCheckingRefs(true);
    const tables = [
      { table: 'stock_movements', label: 'ประวัติการเคลื่อนไหวสต็อก' },
      { table: 'returns', label: 'การคืนสินค้า' },
      { table: 'cs_returns', label: 'การคืนสินค้า CS' },
      { table: 'cs_claims', label: 'เคลมสินค้า' },
      { table: 'partner_bills', label: 'บิลพาร์ทเนอร์' },
      { table: 'purchase_request_items', label: 'รายการขอซื้อ' },
      { table: 'purchase_order_items', label: 'รายการสั่งซื้อ' },
      { table: 'online_order_items', label: 'รายการคำสั่งออนไลน์' },
    ];
    const results = await Promise.all(
      tables.map((t) => supabase.from(t.table).select('id', { count: 'exact', head: true }).eq('product_id', p.id))
    );
    const details: string[] = [];
    let total = 0;
    results.forEach((r, i) => {
      const count = r.count ?? 0;
      if (count > 0) {
        details.push(`${tables[i].label}: ${count} รายการ`);
        total += count;
      }
    });
    setCheckingRefs(false);
    setDeleteTarget({ product: p, refCount: total, refDetails: details });
  };

  const confirmHardDelete = async () => {
    if (!deleteTarget) return;
    await supabase.from('products').delete().eq('id', deleteTarget.product.id);
    setDeleteTarget(null);
    loadProducts();
  };

  const bulkDelete = async () => {
    if (!confirm(`ลบ ${selectedIds.size} สินค้าถาวร? การลบไม่สามารถย้อนกลับได้`)) return;
    for (const id of selectedIds) {
      await supabase.from('products').delete().eq('id', id);
    }
    setSelectedIds(new Set());
    loadProducts();
  };

  const getLotTags = (lots: Lot[] | undefined, lotFilter: string) => {
    if (!lots || lots.length === 0) return null;
    const hasOld = lots.some((l) => l.lot_type === 'old');
    const hasNew = lots.some((l) => l.lot_type === 'new');
    if (lotFilter === 'old') return <span className={LOT_TAG_OLD}>ล็อตเก่า</span>;
    if (lotFilter === 'new') return <span className={LOT_TAG_NEW}>ล็อตใหม่</span>;
    return (
      <>
        {hasOld && <span className={LOT_TAG_OLD}>ล็อตเก่า</span>}
        {hasNew && <span className={LOT_TAG_NEW}>ล็อตใหม่</span>}
      </>
    );
  };

  const getPlatformPrices = (lot: Lot | undefined): { key: PlatformKey; price: number }[] => {
    if (!lot) return [];
    return PLATFORM_KEYS.map((pkey) => {
      const field = `price_${pkey}` as keyof Lot;
      const storedPrice = Number(lot[field]) || 0;
      return { key: pkey, price: storedPrice || (pkey === 'storefront' ? Number(lot.sell_price) || 0 : 0) };
    }).filter((p) => p.price > 0);
  };

  const getShortLabel = (key: PlatformKey): string => {
    const labels: Record<PlatformKey, string> = {
      storefront: 'หน้าร้าน',
      tiktok: 'TikTok',
      shopee: 'Shopee',
      lazada: 'Lazada',
      line: 'LINE',
    };
    return labels[key];
  };

  return (
    <div className="space-y-6">
      <div ref={tableTopRef} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard className="h-full" label="สินค้าทั้งหมด" value={totalItems.toLocaleString('th-TH')} hint="รายการ" icon={<Package className="h-5 w-5" />} animate />
        <StatCard className="h-full" label="สต็อกรวม" value={totalStock.toLocaleString('th-TH')} hint="หน่วย" icon={<Package className="h-5 w-5" />} animate />
        <StatCard
            className="h-full"
            label="สต็อกต่ำ"
            value={String(lowStockProducts.length)}
            hint="รายการ"
            icon={<AlertTriangle className="h-5 w-5" />}
            extra={(
              <div className="flex flex-wrap items-center gap-1 text-[9px] text-surface-500">
                <span className="rounded-pill bg-success-100 px-1.5 py-0.5 font-medium text-success-700">ดี {lowStockByTag.hot}</span>
                <span className="rounded-pill bg-accent-100 px-1.5 py-0.5 font-medium text-accent-700">กลาง {lowStockByTag.medium}</span>
                <span className="rounded-pill bg-surface-200 px-1.5 py-0.5 font-medium text-surface-500">ไม่ออก {lowStockByTag.cold}</span>
              </div>
            )}
            animate
          />
        <StatCard className="h-full" label="ใกล้หมดอายุ" value={String(expiringSoon)} hint="รายการ (30 วัน)" icon={<AlertTriangle className="h-5 w-5" />} variant="dark" animate />
      </div>

      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="relative w-full xl:max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="ค้นหาชื่อ, SKU, บาร์โค้ด..."
            className="input-field pl-9"
          />
          {search && (
            <button onClick={() => { setSearch(''); setPage(1); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-surface-400 hover:text-surface-700">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          <button
            onClick={() => setShowFilters((visible) => !visible)}
            className={`inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-medium transition ${showFilters || filterBrand || filterCategory || filterStatus || filterLot || filterLowStock || filterSeller ? 'bg-primary-900 text-primary-50' : 'bg-surface-soft text-surface-500 hover:bg-surface-100'}`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            ตัวกรอง{[filterBrand, filterCategory, filterStatus, filterLot, filterSeller].filter(Boolean).length + (filterLowStock ? 1 : 0) > 0 ? ` (${[filterBrand, filterCategory, filterStatus, filterLot, filterSeller].filter(Boolean).length + (filterLowStock ? 1 : 0)})` : ''}
          </button>
          <div className="flex rounded-pill bg-surface-soft p-1">
            {(['grid', 'list'] as const).map((v) => {
              const Icon = v === 'grid' ? LayoutGrid : List;
              return (
                <button key={v} onClick={() => setViewMode(v)} className={`rounded-pill p-1.5 transition ${viewMode === v ? 'bg-primary-900 text-primary-50' : 'text-surface-500 hover:text-primary-700'}`}>
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
          {canEdit && (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setShowQuickStock(true)} leftIcon={<Clipboard className="h-4 w-4" />}>จัดการคงเหลือด่วน</Button>
              <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มสินค้า</Button>
            </div>
          )}
        </div>
      </div>

      {showFilters && (
        <div className="flex flex-wrap items-center gap-2 rounded-card border border-surface-100 bg-surface-soft/60 p-3">
          <select value={filterBrand} onChange={(e) => { setFilterBrand(e.target.value); setFilterCategory(''); setPage(1); }} className="input-field w-full text-xs sm:w-40">
            <option value="">แบรนด์ทั้งหมด</option>
            {brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <select value={filterCategory} onChange={(e) => { setFilterCategory(e.target.value); setPage(1); }} className="input-field w-full text-xs sm:w-40" disabled={!filterBrand && categoryOptions.length === 0}>
            <option value="">หมวดหมู่ทั้งหมด</option>
            {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }} className="input-field w-full text-xs sm:w-32">
            <option value="">สถานะทั้งหมด</option><option value="active">ใช้งาน</option><option value="inactive">ไม่ใช้งาน</option><option value="discontinued">เลิกขาย</option>
          </select>
          <select value={filterLot} onChange={(e) => { setFilterLot(e.target.value); setPage(1); }} className="input-field w-full text-xs sm:w-28">
            <option value="">ล็อตทั้งหมด</option><option value="new">ใหม่เท่านั้น</option><option value="old">เก่าเท่านั้น</option>
          </select>
          <button onClick={() => { setFilterLowStock(!filterLowStock); setPage(1); }} className={`rounded-pill px-3 py-1.5 text-xs font-medium transition ${filterLowStock ? 'bg-error-100 text-error-700' : 'bg-white text-surface-500 ring-1 ring-surface-200'}`}>สต็อกต่ำ</button>
          <select value={filterSeller} onChange={(e) => { setFilterSeller(e.target.value as '' | SellerTag); setPage(1); }} className="input-field w-full text-xs sm:w-32">
            <option value="">การขายทั้งหมด</option><option value="hot">ขายดี</option><option value="medium">ปานกลาง</option><option value="cold">ขายไม่ออก</option>
          </select>
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between rounded-card bg-primary-50 p-3">
          <span className="text-sm text-primary-700">เลือก {selectedIds.size} รายการ</span>
          <div className="flex gap-2">
            <Button size="sm" variant="tertiary" onClick={() => setSelectedIds(new Set())}>ล้าง</Button>
            {canEdit && <Button size="sm" variant="secondary" onClick={bulkDelete} leftIcon={<Trash2 className="h-3.5 w-3.5" />}>ลบที่เลือก</Button>}
          </div>
        </div>
      )}

      {copiedCode && (
        <div className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-pill bg-primary-900 px-4 py-2 text-sm text-primary-50 shadow-lg">
          คัดลอกแล้ว: {copiedCode}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Package className="h-8 w-8" />}
            title="ยังไม่มีสินค้า"
            description="เริ่มเพิ่มสินค้าเพื่อจัดการสต็อก"
            action={canEdit ? <Button onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มสินค้า</Button> : undefined}
          />
        </Card>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((p) => {
            const filteredLots = filterLot ? (p.lots?.filter((l) => l.lot_type === filterLot) ?? []) : (p.lots ?? []);
            const allFilteredLots = filterLot ? (p.allLots?.filter((l) => l.lot_type === filterLot) ?? []) : (p.allLots ?? []);
            const stock = filteredLots.reduce((s, l) => s + l.quantity, 0);
            const hasVariants = (p.variants?.length ?? 0) > 0;
            const costPrices = allFilteredLots.map((l) => l.cost_price).filter((v) => v > 0);
            const minCost = costPrices.length > 0 ? Math.min(...costPrices) : 0;
            const isLowStock = p.min_stock_alert > 0 && stock < p.min_stock_alert;
            const matchTerm = getMatchTerm(p);
            const lotTags = getLotTags(p.allLots, filterLot);
            const priceLot = allFilteredLots.find((lot) =>
              PLATFORM_KEYS.some((pkey) => Number(lot[`price_${pkey}` as keyof Lot]) > 0 || (pkey === 'storefront' && Number(lot.sell_price) > 0))
            ) ?? allFilteredLots[0];
            const platformPrices = hasVariants ? [] : getPlatformPrices(priceLot);
            return (
              <div
                key={p.id}
                className="group flex flex-col overflow-hidden rounded-card border border-surface-100 bg-white shadow-card transition-all duration-300 hover:shadow-lg hover:border-primary-200"
              >
                <div
                  className={`relative aspect-[4/3] w-full shrink-0 cursor-pointer overflow-hidden bg-surface-soft ${dragOverImageId === p.id ? 'ring-2 ring-inset ring-primary-500' : ''}`}
                  onClick={() => onSelectProduct(p.id)}
                  onDragOver={(e) => { if (!hasUsableImage(p)) { e.preventDefault(); e.stopPropagation(); setDragOverImageId(p.id); } }}
                  onDragLeave={() => setDragOverImageId(null)}
                  onDrop={(e) => { if (!hasUsableImage(p)) handleImageDrop(p.id, e); }}
                >
                  <ProductImage src={imageOverrides[p.id] ?? p.image_url} alt={p.name} onImageError={() => setBrokenImageIds((previous) => new Set(previous).add(p.id))} className="h-full w-full object-contain bg-white p-1 transition-transform duration-300 group-hover:scale-105" />
                  {!hasUsableImage(p) && canEdit && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-primary-900/75 px-2 py-1.5 text-[10px] text-white">
                      <ImagePlus className="h-3 w-3" />ลากรูปมาวาง
                    </div>
                  )}
                  <div className="absolute left-2 top-2 flex gap-1">
                    {hasVariants && <Badge tone="primary">{p.variants!.length} ตัวเลือก</Badge>}
                  </div>
                  <div className="absolute right-2 top-2 flex gap-1">
                    {stock === 0 && <Badge tone="error">หมด</Badge>}
                    {isLowStock && stock > 0 && <Badge tone="warning">ต่ำ</Badge>}
                  </div>
                </div>

                <div className="flex min-h-[290px] flex-1 flex-col space-y-2.5 p-3">
                  <div className="min-h-[42px]">
                    <div className="flex items-center gap-1.5">
                      <p className="cursor-pointer truncate text-sm font-medium text-primary-900" title={p.name} onClick={() => onSelectProduct(p.id)}>{p.name}</p>
                      <SellerTagBadge tag={sellerTags[p.id] ?? 'cold'} />
                    </div>
                    {matchTerm && (
                      <span className="mt-0.5 inline-block rounded-pill bg-accent-100 px-1.5 py-0.5 text-[8px] text-accent-700">Match: {matchTerm}</span>
                    )}
                  </div>

                  {!hasVariants && p.sku && (
                    <div className="flex items-center gap-1">
                      <span className="font-mono text-[11px] text-surface-500">{p.sku}</span>
                      <button onClick={(e) => copyCode(p.sku!, e)} className="rounded p-0.5 text-surface-400 transition hover:bg-primary-50 hover:text-primary-700" title="คัดลอก SKU">
                        <Clipboard className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                  {hasVariants && (
                    <span className="font-mono text-xs text-surface-400">หลายตัวเลือก — กดเพื่อดู</span>
                  )}

                  <div className="min-h-[76px] rounded-card bg-surface-50 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-medium uppercase tracking-wide text-surface-400">ต้นทุน</span>
                      {lotTags && <div className="flex items-center gap-1">{lotTags}</div>}
                    </div>
                    <p className="mt-0.5 font-display text-base font-bold text-primary-900 tabular-nums">
                      ฿{minCost.toLocaleString('th-TH')}
                    </p>
                    <div className="mt-1">
                      <Badge tone={stock > 0 ? 'success' : 'error'} dot>{stock} หน่วย</Badge>
                    </div>
                  </div>

                  <div className="min-h-[86px]">
                  {platformPrices.length > 0 && (
                    <div className="rounded-card bg-white p-2.5 ring-1 ring-surface-100">
                      <span className="text-[10px] font-medium uppercase tracking-wide text-surface-400">ราคาขาย</span>
                      <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1">
                        {platformPrices.map(({ key, price }) => (
                          <div key={key} className="flex items-center justify-between">
                            <span className={`rounded-pill px-1.5 py-0.5 text-[8px] font-medium ${PLATFORM_COLORS[key]}`}>{getShortLabel(key)}</span>
                            <span className="font-mono text-xs font-medium text-primary-900 tabular-nums">฿{price.toLocaleString('th-TH')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  </div>

                  {hasVariants && (
                    <div className="flex flex-wrap gap-1">
                      {p.variants!.slice(0, 3).map((v) => (
                        <span key={v.id} className="rounded-pill bg-surface-100 px-1.5 py-0.5 text-[8px] text-surface-500">{v.name}</span>
                      ))}
                      {p.variants!.length > 3 && (
                        <span className="text-[8px] text-surface-400">+{p.variants!.length - 3}</span>
                      )}
                    </div>
                  )}

                  {canEdit && (
                    <div className="mt-auto flex min-h-[28px] items-center justify-between border-t border-surface-50 pt-2">
                      <button
                        onClick={(e) => handleToggleRequest('product', p.id, p.name, p.status === 'active', undefined, p.inactive_reason, e)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${p.status === 'active' ? 'bg-success-500' : 'bg-surface-300'}`}
                        title={p.status === 'active' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                      >
                        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${p.status === 'active' ? 'translate-x-4' : 'translate-x-1'}`} />
                      </button>
                      <div className="flex items-center gap-1">
                        <button onClick={(e) => { e.stopPropagation(); setEditingProduct(p); }} className="rounded-pill bg-surface-soft px-2 py-1 text-[10px] font-medium text-surface-600 transition hover:bg-primary-50 hover:text-primary-700">แก้ไข</button>
                        <button onClick={(e) => { e.stopPropagation(); copyProduct(p, e); }} className="rounded-pill p-1.5 text-surface-400 transition hover:bg-primary-50 hover:text-primary-700" title="คัดลอกสินค้า"><Copy className="h-3.5 w-3.5" /></button>
                        <button onClick={(e) => checkRefsAndDelete(p, e)} className="rounded-pill p-1.5 text-surface-400 transition hover:bg-error-50 hover:text-error-500" title="ลบสินค้า"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card animate>
          <CardBody>
            {/* Compact list view for narrow screens — card layout, no horizontal scroll */}
            <div className="space-y-2 xl:hidden">
              {filtered.map((p) => {
                const filteredLots = filterLot ? (p.lots?.filter((l) => l.lot_type === filterLot) ?? []) : (p.lots ?? []);
                const allFilteredLots = filterLot ? (p.allLots?.filter((l) => l.lot_type === filterLot) ?? []) : (p.allLots ?? []);
                const stock = filteredLots.reduce((s, l) => s + l.quantity, 0);
                const hasVariants = (p.variants?.length ?? 0) > 0;
                const isLowStock = p.min_stock_alert > 0 && stock < p.min_stock_alert;
                const earliestExpiry = filteredLots?.filter((l) => l.expiry_date).map((l) => l.expiry_date!).sort()[0];
                const isExpiring = earliestExpiry && (new Date(earliestExpiry).getTime() - Date.now()) / 86400000 <= 30;
                const matchTerm = getMatchTerm(p);
                const lotTags = getLotTags(p.allLots, filterLot);
                const costPrice = !hasVariants ? Number(allFilteredLots[0]?.cost_price ?? 0) : 0;
                const storefrontPrice = !hasVariants ? Number(allFilteredLots[0]?.price_storefront ?? 0) : 0;
                return (
                  <div key={p.id} className="rounded-card border border-surface-100 bg-white p-3 shadow-card">
                    <div className="flex items-start gap-2.5">
                      {canEdit && (
                        <button onClick={() => toggleSelect(p.id)} className="mt-1 shrink-0">
                          {selectedIds.has(p.id) ? <CheckSquare className="h-4 w-4 text-primary-700" /> : <Square className="h-4 w-4 text-surface-300" />}
                        </button>
                      )}
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-card bg-surface-soft">
                        <div
                          className={`h-full w-full ${dragOverImageId === p.id ? 'ring-2 ring-inset ring-primary-500' : ''}`}
                          onDragOver={(e) => { if (!hasUsableImage(p)) { e.preventDefault(); e.stopPropagation(); setDragOverImageId(p.id); } }}
                          onDragLeave={() => setDragOverImageId(null)}
                          onDrop={(e) => { if (!hasUsableImage(p)) handleImageDrop(p.id, e); }}
                        >
                          <ProductImage src={imageOverrides[p.id] ?? p.image_url} alt={p.name} onImageError={() => setBrokenImageIds((previous) => new Set(previous).add(p.id))} className="h-full w-full object-cover" iconClassName="h-5 w-5 text-surface-300" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="cursor-pointer text-sm font-medium text-primary-900" onClick={() => hasVariants ? toggleVariants(p.id) : onSelectProduct(p.id)}>{p.name}</span>
                            <SellerTagBadge tag={sellerTags[p.id] ?? 'cold'} />
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {stock === 0 && <Badge tone="error">หมด</Badge>}
                            {isLowStock && stock > 0 && <Badge tone="warning">ต่ำ</Badge>}
                          </div>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {!hasVariants && p.sku && <span className="font-mono text-[11px] text-surface-500">{p.sku}</span>}
                          {hasVariants && <span className="text-[10px] text-surface-400">({p.variants!.length} ตัวเลือก — กดเพื่อดู)</span>}
                          {matchTerm && <span className="rounded-pill bg-accent-100 px-1.5 py-0.5 text-[8px] text-accent-700">Match: {matchTerm}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-surface-50 pt-2.5">
                      <div className="rounded-card bg-surface-50 px-2.5 py-1.5">
                        <p className="text-[9px] uppercase tracking-wide text-surface-400">ต้นทุน</p>
                        <p className="font-mono text-xs font-semibold text-primary-900 tabular-nums">{!hasVariants ? `฿${Number(allFilteredLots[0]?.cost_price ?? 0).toLocaleString('th-TH')}` : '—'}</p>
                        {lotTags && <div className="mt-0.5 flex items-center gap-1">{lotTags}</div>}
                      </div>
                      <div className="rounded-card bg-surface-50 px-2.5 py-1.5">
                        <p className="text-[9px] uppercase tracking-wide text-surface-400">หน้าร้าน</p>
                        <div className="font-mono text-xs font-semibold text-primary-900 tabular-nums">
                          {!hasVariants && allFilteredLots.length > 0 ? (
                            <PriceHoverPopup lots={allFilteredLots} canEdit={canEdit} onEdit={() => setEditingProduct(p)} matchTerm={matchTerm} settings={platformSettings} />
                          ) : (
                            <span className="text-surface-400">—</span>
                          )}
                        </div>
                      </div>
                      <div className="rounded-card bg-surface-50 px-2.5 py-1.5">
                        <p className="text-[9px] uppercase tracking-wide text-surface-400">สต็อก</p>
                        <p className={`font-mono text-xs font-semibold tabular-nums ${isLowStock ? 'text-error-600' : 'text-primary-900'}`}>{stock} หน่วย</p>
                      </div>
                      <div className="rounded-card bg-surface-50 px-2.5 py-1.5">
                        <p className="text-[9px] uppercase tracking-wide text-surface-400">หมดอายุ</p>
                        <p className={`text-xs ${earliestExpiry ? (isExpiring ? 'text-accent-600' : 'text-surface-500') : 'text-surface-400'}`}>{earliestExpiry ?? '—'}</p>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-surface-50 pt-2">
                      <button
                        onClick={(e) => handleToggleRequest('product', p.id, p.name, p.status === 'active', undefined, p.inactive_reason, e)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${p.status === 'active' ? 'bg-success-500' : 'bg-surface-300'}`}
                        title={p.status === 'active' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                      >
                        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${p.status === 'active' ? 'translate-x-4' : 'translate-x-1'}`} />
                      </button>
                      <div className="flex items-center gap-1">
                        {canEdit && <button onClick={(e) => { e.stopPropagation(); setEditingProduct(p); }} className="rounded-pill bg-surface-soft px-2 py-1 text-[10px] font-medium text-surface-600 transition hover:bg-primary-50 hover:text-primary-700">แก้ไข</button>}
                        {canEdit && <button onClick={(e) => copyProduct(p, e)} className="rounded-pill p-1.5 text-surface-400 transition hover:bg-primary-50 hover:text-primary-700"><Copy className="h-3.5 w-3.5" /></button>}
                        {canEdit && <button onClick={(e) => checkRefsAndDelete(p, e)} className="rounded-pill p-1.5 text-surface-400 transition hover:bg-error-50 hover:text-error-500"><Trash2 className="h-3.5 w-3.5" /></button>}
                      </div>
                    </div>

                    {hasVariants && expandedVariants.has(p.id) && p.variants!.map((v) => {
                      const vLots = filterLot ? (p.lots?.filter((l) => l.variant_id === v.id && l.lot_type === filterLot) ?? []) : (p.lots?.filter((l) => l.variant_id === v.id) ?? []);
                      const vStock = vLots.reduce((s, l) => s + l.quantity, 0);
                      const vMatch = getVariantMatchTerm(v);
                      return (
                        <div key={v.id} className="mt-2 rounded-card bg-surface-soft/50 p-2" onClick={(e) => { e.stopPropagation(); onSelectProduct(p.id, v.id); }}>
                          <div className="flex items-center gap-2">
                            <div className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-pill bg-white">
                              <ProductImage src={v.image_url} alt={v.name} className="h-full w-full object-cover" iconClassName="h-3.5 w-3.5 text-surface-300" />
                            </div>
                            <span className="text-xs text-primary-700">{v.name}</span>
                            {vMatch && <span className="rounded-pill bg-accent-100 px-1.5 py-0.5 text-[8px] text-accent-700">Match: {vMatch}</span>}
                          </div>
                          <div className="mt-1 flex items-center gap-3 pl-9 text-[10px] text-surface-500">
                            <span>ทุน ฿{Number(v.cost_price).toLocaleString('th-TH')}</span>
                            <span>สต็อก {vStock}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Wide list view — full table */}
            <div className="hidden overflow-x-auto rounded-card border border-surface-100 xl:block">
              <table className="w-full table-fixed text-sm" style={{ minWidth: canEdit ? '1120px' : '1080px', borderCollapse: 'separate', borderSpacing: 0 }}>
                <colgroup>
                  {canEdit && <col style={{ width: '44px' }} />}
                  <col style={{ width: '34%' }} />
                  <col style={{ width: '17%' }} />
                  <col style={{ width: '10%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '10%' }} />
                  <col style={{ width: '9%' }} />
                  {canEdit && <col style={{ width: '116px' }} />}
                </colgroup>
                <thead className="bg-surface-soft/70">
                  <tr className="text-left">
                    {canEdit && <th className="w-10 px-3 py-3"></th>}
                    <th className="sticky left-0 z-10 bg-surface-soft/70 px-3 py-3 text-[10px] font-semibold uppercase tracking-wider text-surface-400">สินค้า</th>
                    <th className="px-3 py-3 text-[10px] font-semibold uppercase tracking-wider text-surface-400">รหัส / บาร์โค้ด</th>
                    <th className="px-3 py-3 text-[10px] font-semibold uppercase tracking-wider text-surface-400">ต้นทุน</th>
                    <th className="px-3 py-3 text-[10px] font-semibold uppercase tracking-wider text-surface-400">หน้าร้าน</th>
                    <th className="px-3 py-3 text-[10px] font-semibold uppercase tracking-wider text-surface-400">สต็อก</th>
                    <th className="px-3 py-3 text-[10px] font-semibold uppercase tracking-wider text-surface-400">หมดอายุ</th>
                    <th className="px-3 py-3 text-[10px] font-semibold uppercase tracking-wider text-surface-400">สถานะ</th>
                    {canEdit && <th className="px-3 py-3 text-[10px] font-semibold uppercase tracking-wider text-surface-400">การจัดการ</th>}
                  </tr>
                  <tr><td colSpan={canEdit ? 9 : 8} className="border-b border-surface-200 p-0" /></tr>
                </thead>
                <tbody>
                  {filtered.map((p) => {
                    const filteredLots = filterLot ? (p.lots?.filter((l) => l.lot_type === filterLot) ?? []) : (p.lots ?? []);
                    const allFilteredLots = filterLot ? (p.allLots?.filter((l) => l.lot_type === filterLot) ?? []) : (p.allLots ?? []);
                    const stock = filteredLots.reduce((s, l) => s + l.quantity, 0);
                    const hasVariants = (p.variants?.length ?? 0) > 0;
                    const isExpanded = expandedVariants.has(p.id);
                    const isLowStock = p.min_stock_alert > 0 && stock < p.min_stock_alert;
                    const earliestExpiry = filteredLots
                      ?.filter((l) => l.expiry_date)
                      .map((l) => l.expiry_date!)
                      .sort()[0];
                    const isExpiring = earliestExpiry && (new Date(earliestExpiry).getTime() - Date.now()) / 86400000 <= 30;
                    const matchTerm = getMatchTerm(p);
                    const lotTags = getLotTags(p.allLots, filterLot);
                    return (
                      <Fragment key={p.id}>
                        <tr className="group h-[76px] cursor-pointer border-b border-surface-50 transition-colors duration-200 odd:bg-white even:bg-surface-soft/25 hover:bg-primary-50/40" onClick={() => hasVariants ? toggleVariants(p.id) : onSelectProduct(p.id)}>
                          {canEdit && (
                            <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                              <button onClick={() => toggleSelect(p.id)} className="transition-transform hover:scale-110">
                                {selectedIds.has(p.id) ? <CheckSquare className="h-4 w-4 text-primary-700" /> : <Square className="h-4 w-4 text-surface-300 transition group-hover:text-surface-400" />}
                              </button>
                            </td>
                          )}
                          <td className="sticky left-0 z-10 bg-inherit px-3 py-3 transition-colors duration-200 group-hover:bg-primary-50/40" onClick={(e) => e.stopPropagation()}>
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-card bg-surface-soft ring-1 ring-surface-100 transition group-hover:ring-primary-200">
                                <ProductImage src={p.image_url} alt={p.name} className="h-full w-full object-cover" iconClassName="h-5 w-5 text-surface-300" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="block max-w-full truncate cursor-pointer text-sm font-medium leading-tight text-primary-900 transition group-hover:text-primary-700" title={p.name} onClick={() => onSelectProduct(p.id)}>{p.name}</span>
                                  <SellerTagBadge tag={sellerTags[p.id] ?? 'cold'} />
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                  {matchTerm && <span className="rounded-pill bg-accent-100 px-1.5 py-0.5 text-[8px] text-accent-700">Match: {matchTerm}</span>}
                                  {hasVariants && <span className="text-[9px] font-medium text-surface-400">({p.variants!.length} ตัวเลือก — กดเพื่อดู)</span>}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            {!hasVariants && p.sku ? (
                              <span className="inline-flex items-center gap-1.5">
                                <span className="font-mono text-xs text-surface-500">{p.sku}</span>
                                <button onClick={(e) => copyCode(p.sku!, e)} className="rounded p-0.5 text-surface-300 transition hover:bg-primary-100 hover:text-primary-700" title="คัดลอกรหัสสินค้า">
                                  <Clipboard className="h-3 w-3" />
                                </button>
                              </span>
                            ) : hasVariants ? <span className="text-xs text-surface-300">กดเพื่อดูตัวเลือก</span> : <span className="text-surface-300">—</span>}
                          </td>
                          <td className="px-3 py-3">
                            {!hasVariants ? (
                              <div className="flex flex-col items-start gap-1.5">
                                <span className="font-mono text-xs font-medium text-surface-600 tabular-nums">฿{Number(allFilteredLots[0]?.cost_price ?? 0).toLocaleString('th-TH')}</span>
                                {lotTags && <div className="flex items-center gap-1">{lotTags}</div>}
                              </div>
                            ) : <span className="text-surface-300 text-xs">—</span>}
                          </td>
                          <td className="px-3 py-3">
                            {hasVariants ? (
                              <span className="text-xs text-surface-300">เลื่อนเมาส์ดูราคาตามตัวเลือก</span>
                            ) : (
                              <PriceHoverPopup lots={allFilteredLots} canEdit={canEdit} onEdit={() => setEditingProduct(p)} matchTerm={matchTerm} settings={platformSettings} />
                            )}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <span className={`font-mono text-xs tabular-nums ${hasVariants ? 'text-surface-400' : isLowStock ? 'text-error-600 font-semibold' : 'text-surface-600'}`}>{stock}</span>
                              {isLowStock && stock > 0 && <Badge tone="error" className="text-[8px]">ต่ำ</Badge>}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-xs">
                            {earliestExpiry ? (
                              <span className={isExpiring ? 'font-medium text-accent-600' : 'text-surface-500'}>{earliestExpiry}</span>
                            ) : <span className="text-surface-300">—</span>}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={(e) => handleToggleRequest('product', p.id, p.name, p.status === 'active', undefined, p.inactive_reason, e)}
                                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${p.status === 'active' ? 'bg-success-500' : 'bg-surface-300'}`}
                                title={p.status === 'active' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                              >
                                <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${p.status === 'active' ? 'translate-x-4' : 'translate-x-1'}`} />
                              </button>
                              {p.status !== 'active' && p.inactive_reason && (
                                <span className="max-w-[80px] truncate text-[9px] text-surface-400" title={p.inactive_reason}>{p.inactive_reason}</span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center justify-start gap-1">
                              {canEdit && <button onClick={(e) => { e.stopPropagation(); setEditingProduct(p); }} className="rounded-card px-2.5 py-1 text-xs font-medium text-surface-500 transition hover:bg-primary-100 hover:text-primary-700">แก้ไข</button>}
                              {canEdit && <button onClick={(e) => copyProduct(p, e)} className="rounded-card p-1.5 text-surface-400 transition hover:bg-surface-100 hover:text-primary-700" title="คัดลอกสินค้า"><Copy className="h-3.5 w-3.5" /></button>}
                              {canEdit && <button onClick={(e) => checkRefsAndDelete(p, e)} className="rounded-card p-1.5 text-surface-400 transition hover:bg-error-50 hover:text-error-500" title="ลบสินค้า"><Trash2 className="h-3.5 w-3.5" /></button>}
                            </div>
                          </td>
                        </tr>
                        {hasVariants && isExpanded && p.variants!.map((v) => {
                          const vLots = (filterLot ? (p.lots?.filter((l) => l.variant_id === v.id && l.lot_type === filterLot) ?? []) : (p.lots?.filter((l) => l.variant_id === v.id) ?? []));
                          const vStock = vLots.reduce((s, l) => s + l.quantity, 0);
                          const vMatch = getVariantMatchTerm(v);
                          return (
                            <tr key={v.id} className="border-b border-surface-50 bg-surface-soft/40 cursor-pointer transition-colors duration-200 hover:bg-primary-50/60" onClick={(e) => { e.stopPropagation(); onSelectProduct(p.id, v.id); }}>
                              {canEdit && <td onClick={(e) => e.stopPropagation()} className="bg-surface-soft/40"></td>}
                              <td className="sticky left-0 z-10 bg-surface-soft/40 py-3 pr-4 pl-8">
                                <div className="flex items-center gap-2.5">
                                  <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-white ring-1 ring-surface-100">
                                    <ProductImage src={v.image_url} alt={v.name} className="h-full w-full object-cover" iconClassName="h-3.5 w-3.5 text-surface-300" />
                                  </div>
                                  <span className="text-xs font-medium text-primary-700">{v.name}</span>
                                  {vMatch && <span className="rounded-pill bg-accent-100 px-1.5 py-0.5 text-[8px] text-accent-700">Match: {vMatch}</span>}
                                  <span className="text-[9px] text-surface-400">→ ดูรายละเอียด</span>
                                </div>
                              </td>
                              <td className="py-3 pr-4">
                                {v.sku ?? v.barcode ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <span className="font-mono text-xs text-surface-500">{v.sku ?? v.barcode}</span>
                                    <button onClick={(e) => copyCode(v.sku ?? v.barcode!, e)} className="rounded p-0.5 text-surface-300 transition hover:bg-primary-100 hover:text-primary-700" title="คัดลอกรหัสตัวเลือก">
                                      <Clipboard className="h-3 w-3" />
                                    </button>
                                  </span>
                                ) : <span className="text-surface-300">—</span>}
                              </td>
                              <td className="py-3 pr-3 font-mono text-xs font-medium text-surface-600 tabular-nums">฿{Number(v.cost_price).toLocaleString('th-TH')}</td>
                              <td className="py-3 pr-4"><PriceHoverPopup lots={vLots} canEdit={canEdit} matchTerm={vMatch} settings={platformSettings} /></td>
                              <td className="py-3 pr-4 font-mono text-xs text-surface-600 tabular-nums">{vStock}</td>
                              <td className="py-3 pr-4 text-xs text-surface-500">{vLots[0]?.expiry_date ?? <span className="text-surface-300">—</span>}</td>
                              <td className="py-3 pr-4">
                                <div className="flex items-center gap-2">
                                  <button
                                    onClick={(e) => handleToggleRequest('variant', v.id, v.name, v.is_active, p.id, v.inactive_reason, e)}
                                    className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full transition-colors duration-200 ${v.is_active ? 'bg-success-500' : 'bg-surface-300'}`}
                                    title={v.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                                  >
                                    <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${v.is_active ? 'translate-x-3.5' : 'translate-x-0.5'}`} />
                                  </button>
                                  {v.is_active && (
                                    <span className="text-[9px] text-surface-400" title={v.inactive_reason ?? ''}>{v.inactive_reason}</span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3"></td>
                            </tr>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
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
          pageSizeOptions={[25, 50, 100, 200, 500, 1000]}
        />
      )}

      {showForm && (
        <ProductForm onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); loadProducts(); }} />
      )}
      {showQuickStock && (
        <QuickStockModal onClose={() => setShowQuickStock(false)} onSaved={() => { setShowQuickStock(false); loadProducts(); }} />
      )}
      {editingProduct && (
        <EditProductModal
          product={editingProduct as Product & { variants?: ProductVariant[] }}
          onClose={() => setEditingProduct(null)}
          onSaved={() => { setEditingProduct(null); loadProducts(); }}
        />
      )}
      {toggleTarget && (
        <StatusToggleModal
          open
          itemName={toggleTarget.name}
          currentReason={toggleTarget.reason}
          onClose={() => setToggleTarget(null)}
          onConfirm={(reason) => doToggle(toggleTarget.type, toggleTarget.id, false, reason, toggleTarget.parentId)}
        />
      )}
      {deleteTarget && (
        <DeleteConfirmModal
          open
          productName={deleteTarget.product.name}
          refCount={deleteTarget.refCount}
          refDetails={deleteTarget.refDetails}
          onClose={() => setDeleteTarget(null)}
          onConfirm={confirmHardDelete}
          onToggleOff={() => {
            doToggle('product', deleteTarget.product.id, false, 'เลิกขาย');
          }}
        />
      )}
      {checkingRefs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
        </div>
      )}
    </div>
  );
}
