import { useState, useEffect, useRef, useCallback } from 'react';
import { Modal, Button, Badge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Plus, Trash2, ScanLine, Upload, Download, Package, StickyNote, Ticket, X, Calendar, Search, Save } from 'lucide-react';
import type { Product, Lot, WithdrawType, ReceiveType, Partner, Promotion, StockMovement, Profile } from '@/lib/types';
import { normalizeBarcode, barcodeMatches, findProductByCode } from '../lib/pricing';
import { bangkokToday, bangkokStartOfDay, bangkokNowISO, formatBangkokDateTime } from '@/lib/timezone';

type Mode = 'receive' | 'withdraw' | 'transfer';

interface LineItem {
  key: string;
  productId: string;
  productName: string;
  productSku: string | null;
  productImage: string | null;
  variantId: string | null;
  lotId: string;
  lotNumber: string;
  quantity: string;
  unit: string;
  receiveType: ReceiveType;
  withdrawType: WithdrawType;
  unitPrice: string;
  discountType: 'percent' | 'fixed';
  discountValue: string;
  lotType: 'new' | 'old';
  costPrice: string;
  partnerName: string;
  partnerId: string;
  appliedPromoId: string | null;
  transactionDate: string;
}

interface StockMoveModalProps {
  mode: Mode;
  onClose: () => void;
  onSaved: () => void;
  inline?: boolean;
}

// === Grouped dropdown options ===

const RECEIVE_TYPE_GROUPS: { group: string; types: { value: ReceiveType; label: string }[] }[] = [
  {
    group: 'รับเข้าราคาทุน',
    types: [
      { value: 'supplier', label: 'ซื้อเข้าจากซัพ' },
      { value: 'supplier_credit', label: 'ซื้อเข้าจากบัตรเครดิต' },
    ],
  },
  {
    group: 'รับเข้าไม่มีมูลค่า / ยอดเป็น 0',
    types: [
      { value: 'adjust', label: 'ปรับสต็อก' },
      { value: 'audit_adjust', label: 'ออดิตปรับสต็อก' },
      { value: 'claim_return', label: 'ของตีกลับ' },
      { value: 'transfer_from_storefront', label: 'โอนย้ายจากหน้าร้าน' },
      { value: 'transfer_from_branch', label: 'โอนย้ายจากสาขาอื่น' },
      { value: 'promo_return', label: 'ของแถมกลับ' },
      { value: 'customer_return', label: 'ลูกค้าหน้าร้านเปลี่ยน/คืนสินค้า' },
      { value: 'pook_return', label: 'กลับจากปุ๊ก' },
      { value: 'cancel_order', label: 'ลูกค้ายกเลิก' },
      { value: 'freebie_receive', label: 'ของแถม' },
    ],
  },
];

const FIXED_WITHDRAW_GROUPS: { group: string; types: { value: WithdrawType; label: string }[] }[] = [
  {
    group: 'ส่งด่วน',
    types: [
      { value: 'express_spx', label: 'ส่งด่วน SPX' },
      { value: 'express_food', label: 'ส่งด่วน FOOD' },
    ],
  },
  {
    group: 'ขายราคาปกติ',
    types: [
      { value: 'storefront', label: 'ขายหน้าร้าน' },
      { value: 'online_line', label: 'ขายไลน์แอด' },
      { value: 'online_tiktok', label: 'ออนไลน์: TikTok' },
      { value: 'online_shopee', label: 'ออนไลน์: Shopee' },
      { value: 'online_lazada', label: 'ออนไลน์: Lazada' },
    ],
  },
  {
    group: 'ไม่มีมูลค่า / ยอดเป็น 0',
    types: [
      { value: 'transfer_to_branch', label: 'เบิกออกโอนย้ายไปให้สาขาอื่น' },
      { value: 'adjust', label: 'ปรับสต็อก' },
      { value: 'claim', label: 'ส่งเคลม' },
      { value: 'refill_storefront', label: 'เติมหน้าร้าน' },
      { value: 'pook', label: 'ออกปุ๊ก' },
      { value: 'freebie', label: 'ของแถม' },
    ],
  },
];

const EXPRESS_WITHDRAW_TYPES: WithdrawType[] = ['express_spx', 'express_food'];
const COST_WITHDRAW_TYPES: WithdrawType[] = ['cost_partner', 'credit_partner', 'buddy_credit'];
const ZERO_WITHDRAW_TYPES: WithdrawType[] = ['transfer_to_branch', 'adjust', 'claim', 'refill_storefront', 'pook', 'freebie'];
const ONLINE_WITHDRAW_TYPES: WithdrawType[] = ['online_tiktok', 'online_shopee', 'online_lazada'];
const STOREFRONT_PRICE_TYPES: WithdrawType[] = ['storefront', 'online_line'];

const ZERO_RECEIVE_TYPES: ReceiveType[] = ['adjust', 'audit_adjust', 'claim_return', 'transfer_from_storefront', 'transfer_from_branch', 'promo_return', 'customer_return', 'pook_return', 'cancel_order', 'freebie_receive'];

function isZeroWithdraw(t: WithdrawType): boolean {
  return ZERO_WITHDRAW_TYPES.includes(t);
}
function isZeroReceive(t: ReceiveType): boolean {
  return ZERO_RECEIVE_TYPES.includes(t);
}
function isCreditWithdraw(t: WithdrawType): boolean {
  return t === 'credit_partner' || t === 'buddy_credit';
}
function isExpressWithdraw(t: WithdrawType): boolean {
  return EXPRESS_WITHDRAW_TYPES.includes(t);
}

const PLATFORM_FIELD_MAP: Record<string, keyof Lot> = {
  online_tiktok: 'price_tiktok',
  online_shopee: 'price_shopee',
  online_lazada: 'price_lazada',
  online_line: 'price_storefront',
  storefront: 'price_storefront',
  express_spx: 'price_shopee',
  express_food: 'price_lazada',
};

const EXPRESS_PLATFORM_LABEL: Record<string, string> = {
  express_spx: 'Shopee',
  express_food: 'Lazada',
};

export function StockMoveModal({ mode, onClose, onSaved, inline = false }: StockMoveModalProps) {
  const { activeBranch, branches, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [recordMode, setRecordMode] = useState<'adjust' | 'history'>('adjust');
  const [products, setProducts] = useState<Product[]>([]);
  const [allLots, setAllLots] = useState<Lot[]>([]);
  const [toBranchId, setToBranchId] = useState('');
  const [scanInput, setScanInput] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productBrand, setProductBrand] = useState('');
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState(bangkokToday());
  const [historyUser, setHistoryUser] = useState('');
  const [historyUsers, setHistoryUsers] = useState<Profile[]>([]);
  const [productImages, setProductImages] = useState<Record<string, string>>({});
  const [recentMovements, setRecentMovements] = useState<(StockMovement & { product?: { name?: string; image_url?: string | null }; lot?: { lot_number?: string | null }; created_by_profile?: { full_name?: string } })[]>([]);
  const [items, setItems] = useState<LineItem[]>([]);
  const [note, setNote] = useState('');
  const [transactionDate, setTransactionDate] = useState(bangkokToday());
  const [creditPartners, setCreditPartners] = useState<Partner[]>([]);
  const [costPartners, setCostPartners] = useState<Partner[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [csvImportResult, setCsvImportResult] = useState<{ succeeded: { sku: string; name: string }[]; failed: { row: string[]; reason: string }[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [lastWithdrawType, setLastWithdrawType] = useState<WithdrawType>(() =>
    (localStorage.getItem('stock_last_withdraw_type') as WithdrawType) ?? 'storefront'
  );
  const [lastReceiveType, setLastReceiveType] = useState<ReceiveType>(() =>
    (localStorage.getItem('stock_last_receive_type') as ReceiveType) ?? 'supplier'
  );

  const reloadLots = useCallback(async () => {
    let lq = supabase.from('lots').select('*');
    if (activeBranch) lq = lq.eq('branch_id', activeBranch.id);
    const { data: lotData } = await lq;
    if (lotData) setAllLots(lotData as Lot[]);
  }, [activeBranch]);

  useEffect(() => {
    const load = async () => {
      const q = supabase.from('products').select('*, variants:product_variants(*)').order('name');
      const allProducts: Product[] = [];
      let prodOffset = 0;
      for (;;) {
        const { data, error } = await q.range(prodOffset, prodOffset + 999);
        if (error || !data || data.length === 0) break;
        allProducts.push(...(data as Product[]));
        if (data.length < 1000) break;
        prodOffset += 1000;
      }
      setProducts(allProducts);

      await reloadLots();

      const { data: pData } = await supabase.from('partners').select('*').eq('is_active', true).order('name');
      if (pData) {
        const partners = pData as Partner[];
        setCreditPartners(partners.filter((p) => p.is_credit_partner));
        setCostPartners(partners.filter((p) => p.is_cost_partner));
      }

      const { data: promoData } = await supabase.from('promotions').select('*').eq('is_active', true).order('name');
      if (promoData) setPromotions(promoData as Promotion[]);
    };
    load();
  }, [activeBranch, reloadLots]);

  useEffect(() => {
    const date = new Date(`${bangkokToday()}T00:00:00`);
    date.setDate(date.getDate() - 29);
    setHistoryFrom(date.toISOString().slice(0, 10));
    supabase.from('profiles').select('id, full_name').eq('status', 'active').order('full_name')
      .then(({ data }) => setHistoryUsers((data ?? []) as Profile[]));
  }, []);

  useEffect(() => {
    supabase.from('product_images').select('product_id, url').order('sort_order', { ascending: true })
      .then(({ data }) => {
        const imageMap: Record<string, string> = {};
        for (const image of (data ?? []) as { product_id: string; url: string }[]) {
          if (!imageMap[image.product_id]) imageMap[image.product_id] = image.url;
        }
        setProductImages(imageMap);
      });
  }, []);

  useEffect(() => {
    if (!historyFrom || !historyTo) return;
    let query = supabase
      .from('stock_movements')
      .select('*, product:products(name, image_url), lot:lots(lot_number), created_by_profile:profiles(full_name)')
      .eq('movement_type', mode)
      .gte('created_at', `${historyFrom}T00:00:00+07:00`)
      .lte('created_at', `${historyTo}T23:59:59+07:00`)
      .order('created_at', { ascending: false })
      .limit(40);
    if (activeBranch) query = query.eq('branch_id', activeBranch.id);
    if (historyUser) query = query.eq('created_by', historyUser);
    query.then(({ data }) => setRecentMovements((data ?? []) as typeof recentMovements));
  }, [activeBranch, historyFrom, historyTo, historyUser, mode]);

  const getProductLots = (productId: string, variantId: string | null) =>
    allLots.filter((l) => l.product_id === productId && (!variantId || l.variant_id === variantId));

  const getAutoUnitPrice = (item: LineItem, lot: Lot | undefined): number => {
    const effectiveLot = lot ?? allLots
      .filter((candidate) => candidate.product_id === item.productId && candidate.quantity > 0 && Number(candidate.cost_price) > 0)
      .sort((a, b) => {
        if (a.lot_type !== b.lot_type) return a.lot_type === 'old' ? -1 : 1;
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      })[0] ?? allLots
        .filter((candidate) => candidate.product_id === item.productId && Number(candidate.cost_price) > 0)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())[0];
    if (mode === 'receive') {
      if (isZeroReceive(item.receiveType)) return 0;
      return parseFloat(item.costPrice) || 0;
    }
    if (mode === 'transfer') return effectiveLot?.cost_price ?? 0;
    if (mode !== 'withdraw') return 0;
    if (isZeroWithdraw(item.withdrawType)) return 0;
    if (COST_WITHDRAW_TYPES.includes(item.withdrawType)) return effectiveLot?.cost_price ?? 0;
    const field = PLATFORM_FIELD_MAP[item.withdrawType];
    if (field && effectiveLot) return Number(effectiveLot[field]) || (item.withdrawType === 'storefront' || item.withdrawType === 'online_line' ? Number(effectiveLot.sell_price) || 0 : 0);
    return effectiveLot?.price_storefront ?? 0;
  };

  const calcLineTotal = (item: LineItem): number => {
    const qty = parseInt(item.quantity) || 0;
    const price = parseFloat(item.unitPrice) || 0;
    const subtotal = qty * price;
    const discVal = parseFloat(item.discountValue) || 0;
    if (item.discountType === 'percent') return subtotal * (1 - discVal / 100);
    return Math.max(0, subtotal - discVal);
  };

  const grandTotal = items.reduce((sum, item) => sum + calcLineTotal(item), 0);
  const totalDiscount = items.reduce((sum, item) => {
    const qty = parseInt(item.quantity) || 0;
    const price = parseFloat(item.unitPrice) || 0;
    const discVal = parseFloat(item.discountValue) || 0;
    const subtotal = qty * price;
    if (item.discountType === 'percent') return sum + (subtotal * discVal / 100);
    return sum + Math.min(discVal, subtotal);
  }, 0);

  const handleScan = () => {
    if (!scanInput.trim()) return;
    const term = scanInput.trim();
    const termNorm = normalizeBarcode(term);
    const found = products.find((p) =>
      barcodeMatches(term, p.barcode) || (p.sku ? normalizeBarcode(p.sku) === termNorm : false) || p.name.toLowerCase().includes(term.toLowerCase())
    );
    if (found) { addItem(found); setScanInput(''); }
    else { setError(`ไม่พบสินค้า: ${scanInput}`); setTimeout(() => setError(''), 3000); }
  };

  const addItem = async (product: Product) => {
    if (mode === 'withdraw' && product.status !== 'active') {
      setError(`สินค้านี้ปิดใช้งานอยู่ — เหตุผล: ${product.inactive_reason ?? 'ไม่ระบุ'}`);
      setTimeout(() => setError(''), 4000);
      return;
    }
    const existingIdx = items.findIndex((it) => it.productId === product.id && it.lotId === '');
    if (existingIdx >= 0) {
      const newQty = (parseInt(items[existingIdx].quantity) || 0) + 1;
      updateItem(existingIdx, 'quantity', String(newQty));
      return;
    }
    let productLots = getProductLots(product.id, null);
    if (productLots.length === 0) {
      let lotQuery = supabase.from('lots').select('*').eq('product_id', product.id);
      if (activeBranch) lotQuery = lotQuery.eq('branch_id', activeBranch.id);
      const { data: fetchedLots } = await lotQuery;
      productLots = (fetchedLots ?? []) as Lot[];
      if (productLots.length > 0) setAllLots((current) => [...current, ...productLots.filter((lot) => !current.some((existing) => existing.id === lot.id))]);
    }
    const newItem: LineItem = {
      key: crypto.randomUUID(), productId: product.id, productName: product.name, productSku: product.sku ?? null, productImage: product.image_url ?? productImages[product.id] ?? null,
      variantId: null, lotId: '', lotNumber: '', quantity: '1', unit: 'piece',
      receiveType: lastReceiveType, withdrawType: lastWithdrawType,
      unitPrice: '0', discountType: 'percent', discountValue: '0',
      lotType: 'new', costPrice: String(productLots[0]?.cost_price ?? 0),
      partnerName: '', partnerId: '', appliedPromoId: null,
      transactionDate: transactionDate,
    };
    if (mode === 'withdraw') {
      const lot = productLots.filter((l) => l.quantity > 0).find((l) => l.lot_type === 'old') ?? productLots.filter((l) => l.quantity > 0)[0];
      const priceLot = lot ?? productLots.find((l) => Number(l.cost_price) > 0);
      if (lot) { newItem.lotId = lot.id; newItem.lotType = lot.lot_type; }
      newItem.unitPrice = String(getAutoUnitPrice(newItem, priceLot));
    }
    setItems([...items, newItem]);
  };

  const updateItem = (idx: number, field: keyof LineItem, value: string) => {
    setItems(prev => prev.map((it, i) => {
      if (i !== idx) return it;
      const updated = { ...it, [field]: value };
      if (field === 'lotId' && mode === 'withdraw') {
        const lot = allLots.find((l) => l.id === value);
        if (lot) { updated.lotType = lot.lot_type; }
      }
      if (field === 'withdrawType' || field === 'receiveType' || field === 'lotId') {
        const lot = allLots.find((l) => l.id === updated.lotId);
        updated.unitPrice = String(getAutoUnitPrice(updated, lot));
      }
      return updated;
    }));
    if (field === 'withdrawType') { localStorage.setItem('stock_last_withdraw_type', value); setLastWithdrawType(value as WithdrawType); }
    if (field === 'receiveType') { localStorage.setItem('stock_last_receive_type', value); setLastReceiveType(value as ReceiveType); }
  };

  const updateItemFields = (idx: number, fields: Partial<LineItem>) => {
    setItems(prev => prev.map((it, i) => {
      if (i !== idx) return it;
      const updated = { ...it, ...fields };
      if (fields.withdrawType || fields.receiveType || fields.lotId) {
        const lot = allLots.find((l) => l.id === updated.lotId);
        updated.unitPrice = String(getAutoUnitPrice(updated, lot));
      }
      return updated;
    }));
    if (fields.withdrawType) { localStorage.setItem('stock_last_withdraw_type', fields.withdrawType); setLastWithdrawType(fields.withdrawType); }
    if (fields.receiveType) { localStorage.setItem('stock_last_receive_type', fields.receiveType); setLastReceiveType(fields.receiveType); }
  };

  const isPromoExpired = (p: Promotion): boolean => {
    if (!p.end_date) return false;
    return new Date(p.end_date) < new Date();
  };

  const isPromoUsageExceeded = (p: Promotion): boolean => {
    if (!p.usage_limit) return false;
    return p.usage_count >= p.usage_limit;
  };

  const applyPromoToItem = (idx: number, promoId: string | null) => {
    if (!promoId) {
      updateItemFields(idx, { appliedPromoId: null });
      return;
    }
    const promo = promotions.find((p) => p.id === promoId);
    if (!promo) return;
    updateItemFields(idx, {
      appliedPromoId: promo.id,
      discountType: promo.discount_type,
      discountValue: String(promo.discount_value),
    });
  };

  const removeItem = (idx: number) => setItems(items.filter((_, i) => i !== idx));
  const clearAll = () => setItems([]);

  const downloadTemplate = () => {
    const headers = mode === 'receive'
      ? 'barcode,quantity,cost_price,lot_type,lot_id,lot_number,receive_type,date'
      : 'barcode,quantity,lot_id,withdraw_type,discount_type,discount_value,date';
    const blob = new Blob([headers + '\n'], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `stock_${mode}_template.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvImport = async (file: File) => {
    const text = await file.text();
    const lines = text.split('\n').filter((l) => l.trim());
    if (lines.length < 2) return;
    const newItems: LineItem[] = [];
    const succeeded: { sku: string; name: string }[] = [];
    const failed: { row: string[]; reason: string }[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = lines[i].split(',');
      const [barcode, qty, ...rest] = cells;
      const rawSku = (barcode ?? '').trim();
      const rawQty = (qty ?? '').trim();
      const parsedQty = parseInt(rawQty);
      if (!rawSku) { failed.push({ row: cells, reason: 'ไม่พบ SKU/บาร์โค้ด' }); continue; }
      if (!rawQty || isNaN(parsedQty) || parsedQty <= 0) { failed.push({ row: cells, reason: 'จำนวนไม่ถูกต้อง' }); continue; }
      const match = findProductByCode(rawSku, products);
      if (!match) { failed.push({ row: cells, reason: 'ไม่พบ SKU/บาร์โค้ดในระบบ' }); continue; }
      const { product, variantId } = match;
      const item: LineItem = {
        key: crypto.randomUUID(), productId: product.id, productName: product.name, productSku: product.sku ?? null, productImage: product.image_url ?? productImages[product.id] ?? null,
        variantId, lotId: '', lotNumber: '', quantity: rawQty, unit: 'piece',
        receiveType: lastReceiveType, withdrawType: lastWithdrawType,
        unitPrice: '0', discountType: 'percent', discountValue: '0',
        lotType: 'new', costPrice: rest[0]?.trim() || '0',
        partnerName: '', partnerId: '', appliedPromoId: null,
      };
      if (mode === 'receive') {
        const lotNameRaw = (rest[3]?.trim() ?? '').toLowerCase();
        item.lotType = (rest[1]?.trim() as 'new' | 'old') || 'new';
        item.lotId = rest[2]?.trim() || '';
        item.lotNumber = rest[3]?.trim() || '';
        item.receiveType = (rest[4]?.trim() as ReceiveType) || lastReceiveType;
        item.transactionDate = rest[5]?.trim() || transactionDate;
        if (lotNameRaw && lotNameRaw !== 'new') {
          const productLot = allLots.find(l => l.product_id === product.id && l.lot_number?.toLowerCase() === lotNameRaw && l.is_active);
          if (productLot) {
            item.lotId = productLot.id;
            item.lotType = productLot.lot_type;
            item.lotNumber = productLot.lot_number ?? '';
          } else {
            failed.push({ row: cells, reason: `ไม่พบล็อตชื่อ "${rest[3]?.trim()}" สำหรับ SKU นี้` });
            continue;
          }
        }
      } else if (mode === 'withdraw') {
        const lotNameOrId = (rest[0]?.trim() ?? '').toLowerCase();
        if (lotNameOrId && lotNameOrId !== 'auto') {
          const lot = allLots.find(l => l.id === rest[0]?.trim() && l.product_id === product.id)
            || allLots.find(l => l.lot_number?.toLowerCase() === lotNameOrId && l.product_id === product.id && l.quantity > 0);
          if (lot) {
            item.lotId = lot.id;
            item.lotType = lot.lot_type;
          } else {
            failed.push({ row: cells, reason: `ไม่พบล็อต "${rest[0]?.trim()}" สำหรับ SKU นี้` });
            continue;
          }
        } else {
          const fifo = pickFifoLot(product.id);
          if (fifo) { item.lotId = fifo.id; item.lotType = fifo.lot_type; }
        }
        item.withdrawType = (rest[1]?.trim() as WithdrawType) || lastWithdrawType;
        item.discountType = (rest[2]?.trim() as 'percent' | 'fixed') || 'percent';
        item.discountValue = rest[3]?.trim() || '0';
        item.transactionDate = rest[4]?.trim() || transactionDate;
        const selectedLot = allLots.find((lot) => lot.id === item.lotId);
        item.unitPrice = String(getAutoUnitPrice(item, selectedLot));
      }
      newItems.push(item);
      succeeded.push({ sku: rawSku, name: product.name });
    }
    setItems([...items, ...newItems]);
    setCsvImportResult({ succeeded, failed });
    if (fileRef.current) fileRef.current.value = '';
  };

  const downloadFailedRows = () => {
    if (!csvImportResult || csvImportResult.failed.length === 0) return;
    const headers = mode === 'receive'
      ? 'barcode,quantity,cost_price,lot_type,lot_id,lot_number,receive_type,date,เหตุผลที่ล้มเหลว'
      : 'barcode,quantity,lot_id,withdraw_type,discount_type,discount_value,date,เหตุผลที่ล้มเหลว';
    const rows = csvImportResult.failed.map(f => [...f.row, f.reason].join(','));
    const blob = new Blob([headers + '\n' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `failed_import_${mode}_${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const pickFifoLot = (productId: string): Lot | undefined => {
    return allLots
      .filter((l) => l.product_id === productId && l.quantity > 0 && Number(l.cost_price) > 0)
      .sort((a, b) => {
        if (a.lot_type !== b.lot_type) return a.lot_type === 'old' ? -1 : 1;
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      })[0];
  };

  const submit = async () => {
    if (items.length === 0) { setError('เพิ่มอย่างน้อย 1 รายการ'); return; }
    const hasBranchTransfer = mode === 'transfer' || items.some((item) => item.withdrawType === 'transfer_to_branch');
    if (hasBranchTransfer && !toBranchId) { setError('เลือกสาขาปลายทาง'); return; }
    if (hasBranchTransfer && toBranchId === activeBranch?.id) { setError('สาขาต้นทางและปลายทางต้องไม่ใช่สาขาเดียวกัน'); return; }

    setSaving(true);
    setError('');

    try {
      for (const item of items) {
        const qty = parseInt(item.quantity);
        if (qty <= 0) continue;
        if (mode === 'receive' && recordMode === 'adjust' && parseFloat(item.costPrice) <= 0) {
          setError('รับเข้าปรับสต็อกต้องระบุต้นทุนมากกว่า 0');
          setSaving(false);
          return;
        }
        if (mode === 'receive' && recordMode === 'adjust' && !item.lotId && !item.lotNumber.trim()) {
          setError(`กรุณาตั้งชื่อล็อตใหม่สำหรับ ${item.productName}`);
          setSaving(false);
          return;
        }
        let lotId = item.lotId;
        let lot: Lot | undefined;

        lot = lotId ? allLots.find((l) => l.id === lotId) : undefined;
        if (mode === 'withdraw' && !lot) {
          lot = pickFifoLot(item.productId);
          lotId = lot?.id ?? '';
          if (lot) {
            item.lotId = lot.id;
            item.lotType = lot.lot_type;
            item.unitPrice = String(getAutoUnitPrice(item, lot));
          }
        }

        const adjustsStock = recordMode === 'adjust';

        if (mode === 'receive') {
          await supabase.from('stock_movements').insert({
            product_id: item.productId, lot_id: lotId || null, branch_id: activeBranch!.id,
            movement_type: 'receive', quantity: qty, unit_cost: isZeroReceive(item.receiveType) ? 0 : (parseFloat(item.costPrice) || null),
            reason: item.receiveType, created_by: user?.id,
            created_at: item.transactionDate === transactionDate ? bangkokNowISO() : bangkokStartOfDay(item.transactionDate),
            adjusts_stock: adjustsStock,
          });
          if (adjustsStock) {
            if (lotId) {
              const lot = allLots.find((l) => l.id === lotId);
              if (lot) await supabase.from('lots').update({ quantity: lot.quantity + qty }).eq('id', lotId);
            } else {
              await supabase.from('lots').insert({
                product_id: item.productId, branch_id: activeBranch?.id ?? null, lot_type: item.lotType,
                lot_number: item.lotNumber || null,
                cost_price: parseFloat(item.costPrice) || 0, sell_price: 0, quantity: qty,
              });
            }
          }
        } else if (mode === 'withdraw') {
          const product = products.find((p) => p.id === item.productId);
          if (product && product.status !== 'active') {
            setError(`สินค้านี้ปิดใช้งานอยู่ — เหตุผล: ${product.inactive_reason ?? 'ไม่ระบุ'}`);
            setSaving(false); return;
          }
          if (item.variantId) {
            const variant = product?.variants?.find((v) => v.id === item.variantId);
            if (variant && !variant.is_active) {
              setError(`ตัวเลือกย่อยนี้ปิดใช้งานอยู่ — เหตุผล: ${variant.inactive_reason ?? 'ไม่ระบุ'}`);
              setSaving(false); return;
            }
          }
          const unitPrice = parseFloat(item.unitPrice) || 0;
          const totalAmt = calcLineTotal(item);
          if (adjustsStock && lotId && lot && qty > lot.quantity) {
            setError(`สต๊อกไม่พอสำหรับ ${item.productName} (มี ${lot.quantity}) — เปลี่ยนเป็นโหมด "บันทึกประวัติเท่านั้น" เพื่อบันทึกโดยไม่หักสต๊อก`);
            setSaving(false); return;
          }
          const isBranchTransfer = item.withdrawType === 'transfer_to_branch';
          const { data: mvData } = await supabase.from('stock_movements').insert({
            product_id: item.productId, lot_id: lotId || null, branch_id: activeBranch!.id,
            movement_type: 'withdraw', quantity: -qty, unit_cost: lot?.cost_price ?? null,
            to_branch_id: isBranchTransfer ? toBranchId : null,
            withdraw_type: item.withdrawType, partner_id: item.partnerId || null,
            unit_price: unitPrice,
            discount_type: item.discountType, discount_value: parseFloat(item.discountValue) || 0,
            total_amount: totalAmt, reason: isBranchTransfer
              ? `โอนไป ${branches.find((b) => b.id === toBranchId)?.name ?? ''}`
              : item.withdrawType, created_by: user?.id,
            created_at: item.transactionDate === transactionDate ? bangkokNowISO() : bangkokStartOfDay(item.transactionDate),
            adjusts_stock: adjustsStock,
          }).select().single();
          if (adjustsStock && lotId && lot) {
            await supabase.from('lots').update({ quantity: Math.max(0, lot.quantity - qty) }).eq('id', lotId);
            if (isBranchTransfer) {
              const { data: destinationLot } = await supabase.from('lots')
                .select('id, quantity').eq('product_id', item.productId).eq('branch_id', toBranchId)
                .eq('lot_number', lot.lot_number ?? '').maybeSingle();
              if (destinationLot) {
                await supabase.from('lots').update({ quantity: (destinationLot as { quantity: number }).quantity + qty })
                  .eq('id', (destinationLot as { id: string }).id);
              } else {
                await supabase.from('lots').insert({
                  product_id: item.productId, branch_id: toBranchId, lot_number: lot.lot_number,
                  lot_type: lot.lot_type, cost_price: lot.cost_price, sell_price: lot.sell_price,
                  quantity: qty, expiry_date: lot.expiry_date,
                  price_storefront: lot.price_storefront, price_tiktok: lot.price_tiktok,
                  price_shopee: lot.price_shopee, price_lazada: lot.price_lazada, price_line: lot.price_line,
                });
              }
            }
          }
          if (isBranchTransfer) {
            await supabase.from('stock_movements').insert({
              product_id: item.productId, lot_id: lotId || null, branch_id: toBranchId,
              from_branch_id: activeBranch!.id, movement_type: 'receive', quantity: qty,
              unit_cost: lot?.cost_price ?? null, reason: `โอนจาก ${activeBranch?.name ?? ''}`,
              created_by: user?.id, created_at: item.transactionDate === transactionDate ? bangkokNowISO() : bangkokStartOfDay(item.transactionDate),
              adjusts_stock: adjustsStock,
            });
          }

          // Auto-create partner_bill for credit_partner, buddy_credit, or cost_partner withdraw
          // Uses SECURITY DEFINER function to bypass customer_service RLS (stock users may not have CS access)
          if ((isCreditWithdraw(item.withdrawType) || item.withdrawType === 'cost_partner') && mvData) {
            const pool = isCreditWithdraw(item.withdrawType) ? creditPartners : costPartners;
            const partner = pool.find((p) => p.id === item.partnerId);
            const partnerName = partner?.name || item.partnerName || 'พาร์ทเนอร์';
            const { error: billErr } = await supabase.rpc('create_partner_bill_from_stock', {
              p_partner_id: item.partnerId || null,
              p_product_id: item.productId || null,
              p_product_name: item.productName,
              p_product_sku: item.productSku,
              p_product_image_url: item.productImage,
              p_lot_label: item.lotType,
              p_quantity: qty,
              p_unit_price: unitPrice,
              p_total_amount: totalAmt,
              p_branch_id: activeBranch?.id ?? null,
              p_withdraw_type: item.withdrawType,
              p_discount_type: item.discountType,
              p_discount_value: parseFloat(item.discountValue) || 0,
              p_stock_movement_id: mvData.id,
            });
            if (billErr) console.error('Failed to create partner bill:', billErr);
          }
        } else if (mode === 'transfer') {
          if (adjustsStock && lot && qty > lot.quantity) { setError(`สต็อกไม่พอสำหรับ ${item.productName} (มี ${lot.quantity})`); setSaving(false); return; }
          if (adjustsStock && lot) {
            await supabase.from('lots').update({ quantity: Math.max(0, lot.quantity - qty) }).eq('id', lot.id);
            const { data: destLot } = await supabase.from('lots')
              .select('id, quantity').eq('product_id', item.productId).eq('branch_id', toBranchId)
              .eq('lot_number', lot.lot_number ?? '').maybeSingle();
            if (destLot) {
              await supabase.from('lots').update({ quantity: (destLot as { quantity: number }).quantity + qty }).eq('id', (destLot as { id: string }).id);
            } else {
              await supabase.from('lots').insert({
                product_id: item.productId, branch_id: toBranchId, lot_number: lot.lot_number,
                lot_type: lot.lot_type, cost_price: lot.cost_price, sell_price: lot.sell_price,
                quantity: qty, expiry_date: lot.expiry_date,
                price_storefront: lot.price_storefront, price_tiktok: lot.price_tiktok,
                price_shopee: lot.price_shopee, price_lazada: lot.price_lazada, price_line: lot.price_line,
              });
            }
          }
          await supabase.from('stock_movements').insert({
            product_id: item.productId, lot_id: lotId || null, branch_id: activeBranch!.id,
            to_branch_id: toBranchId, movement_type: 'transfer', quantity: -qty,
            unit_cost: lot?.cost_price ?? null, reason: `โอนไป ${branches.find((b) => b.id === toBranchId)?.name ?? ''}`,
            created_by: user?.id, adjusts_stock: adjustsStock,
          });
          await supabase.from('stock_movements').insert({
            product_id: item.productId, lot_id: lotId || null, branch_id: toBranchId,
            from_branch_id: activeBranch!.id, movement_type: 'transfer', quantity: qty,
            unit_cost: lot?.cost_price ?? null, reason: `โอนจาก ${activeBranch?.name ?? ''}`,
            created_by: user?.id, adjusts_stock: adjustsStock,
          });
        }
      }
      await supabase.rpc('auto_maintain_lots');
      setItems([]);
      setNote('');
      await reloadLots();
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    }
    setSaving(false);
  };

  const MODE_LABELS: Record<Mode, string> = { receive: 'รับสินค้าเข้า', withdraw: 'เบิกสินค้าออก', transfer: 'โอนสินค้า' };

  const needsPartnerName = (item: LineItem) => mode === 'withdraw' && (isCreditWithdraw(item.withdrawType) || item.withdrawType === 'cost_partner');
  const isBuddyCredit = (t: WithdrawType) => t === 'buddy_credit';
  const PARTNER_BILL_TYPES: WithdrawType[] = ['credit_partner', 'buddy_credit', 'cost_partner'];
  const productBrands = [...new Set(products.map((product) => product.brand).filter(Boolean))].sort();
  const pickerProducts = products.filter((product) => {
    const term = productSearch.trim().toLowerCase();
    const matchesSearch = !term || `${product.name} ${product.sku ?? ''} ${product.barcode ?? ''}`.toLowerCase().includes(term);
    return matchesSearch && (!productBrand || product.brand === productBrand);
  }).slice(0, 80);

  return (
    <Modal
      open onClose={onClose} title={MODE_LABELS[mode]} size="xl" inline={inline}
      footer={
        <>
          <div className="mr-auto text-sm text-surface-500">
            {items.length} รายการ{mode === 'withdraw' && items.length > 0 && ` · รวม: ฿${grandTotal.toFixed(2)}`}
          </div>
          {!inline && <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>}
        </>
      }
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_300px]">
        {/* Left column: scan + items */}
        <div className="space-y-5">
          {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}

          {/* Recording mode toggle */}
          <div className="rounded-card border border-surface-100 p-4">
            <p className="label-mono mb-3 text-xs">โหมดการบันทึก</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                onClick={() => setRecordMode('adjust')}
                className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition ${
                  recordMode === 'adjust'
                    ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-200 dark:border-primary-500 dark:bg-primary-900/20'
                    : 'border-surface-200 hover:border-surface-300 dark:border-surface-600'
                }`}
              >
                <div className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition ${recordMode === 'adjust' ? 'border-primary-500 bg-primary-500' : 'border-surface-300'}`}>
                  {recordMode === 'adjust' && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <p className="text-sm font-medium text-primary-900 dark:text-primary-50">บันทึกและปรับสต๊อกจริง</p>
                  <p className="mt-0.5 text-xs text-surface-500">อัปเดตยอดสต๊อกสินค้าทันที</p>
                </div>
              </button>
              <button
                onClick={() => setRecordMode('history')}
                className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition ${
                  recordMode === 'history'
                    ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-200 dark:border-primary-500 dark:bg-primary-900/20'
                    : 'border-surface-200 hover:border-surface-300 dark:border-surface-600'
                }`}
              >
                <div className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition ${recordMode === 'history' ? 'border-primary-500 bg-primary-500' : 'border-surface-300'}`}>
                  {recordMode === 'history' && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <p className="text-sm font-medium text-primary-900 dark:text-primary-50">บันทึกประวัติเท่านั้น (ไม่หักสต๊อก)</p>
                  <p className="mt-0.5 text-xs text-surface-500">บันทึกธุรกรรมโดยไม่เปลี่ยนยอดสต๊อก</p>
                </div>
              </button>
            </div>
            {recordMode === 'history' && (
              <div className="mt-2 flex items-center gap-2 rounded-pill bg-warning-50 px-3 py-1.5">
                <Badge tone="warning">ไม่หักสต๊อก</Badge>
                <span className="text-xs text-surface-600">โหมดนี้จะบันทึกธุรกรรมในประวัติโดยไม่เปลี่ยนยอดสต๊อกจริง</span>
              </div>
            )}
          </div>

          {/* Section 1: Scan / Add products */}
          <div className="rounded-card border border-surface-100 p-4">
            <p className="label-mono mb-3 text-xs">1. สแกน / เพิ่มสินค้า</p>
            {mode !== 'transfer' && (
              <div className="mb-3 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-surface-400" />
                <label className="text-xs text-surface-500">วันที่ทำรายการ</label>
                <input
                  type="date" value={transactionDate}
                  onChange={(e) => {
                    setTransactionDate(e.target.value);
                    setItems(prev => prev.map(it => ({ ...it, transactionDate: e.target.value })));
                  }}
                  className="input-field w-auto text-sm"
                />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <ScanLine className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
                <input
                  type="text" value={scanInput} onChange={(e) => setScanInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleScan(); } }}
                  placeholder="สแกนบาร์โค้ดหรือพิมพ์ SKU + Enter" className="input-field pl-9 text-sm"
                />
              </div>
              <select
                onChange={(e) => { const p = products.find((x) => x.id === e.target.value); if (p) addItem(p); e.target.value = ''; }}
                className="input-field w-48 text-sm" defaultValue=""
              >
                <option value="" disabled>เพิ่มสินค้า...</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.status !== 'active' ? ' (ปิดใช้งาน)' : ''}</option>)}
              </select>
              <input ref={fileRef} type="file" accept=".csv" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleCsvImport(f); }} />
              <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()} leftIcon={<Upload className="h-3.5 w-3.5" />}>CSV</Button>
              <Button size="sm" variant="tertiary" onClick={downloadTemplate} leftIcon={<Download className="h-3.5 w-3.5" />}>เทมเพลต</Button>
            </div>
          </div>

          {/* Section 2: Items list */}
          <div className="rounded-card border border-surface-100 p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="label-mono text-xs">2. รายการ ({items.length})</p>
              {items.length > 0 && (
                <button onClick={clearAll} className="text-xs text-surface-400 hover:text-error-500">ล้างทั้งหมด</button>
              )}
            </div>
            {items.length === 0 ? (
              <div className="py-10 text-center text-sm text-surface-400">
                ยังไม่ได้เพิ่มรายการ สแกนบาร์โค้ดหรือเลือกสินค้าด้านบน
              </div>
            ) : (
              <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1">
                {[...items].reverse().map((item, idx) => {
                  const originalIdx = items.length - 1 - idx;
                  const productLots = getProductLots(item.productId, item.variantId).filter((lot) => Number(lot.cost_price) > 0);
                  const isZero = mode === 'withdraw' ? isZeroWithdraw(item.withdrawType) : (mode === 'receive' ? isZeroReceive(item.receiveType) : false);
                  const showsDestinationBranch = mode === 'transfer' || item.withdrawType === 'transfer_to_branch';
                  return (
                    <div key={item.key} className="rounded-card bg-surface-soft p-4 space-y-3">
                      {/* Row 1: product name + remove */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-card bg-white">
                            {item.productImage ? (
                              <img src={item.productImage} alt={item.productName} className="h-full w-full bg-white object-contain" referrerPolicy="no-referrer" />
                            ) : (
                              <Package className="h-5 w-5 text-surface-300" />
                            )}
                          </div>
                          <span className="text-sm font-medium text-primary-900">{item.productName}</span>
                          {isZero && <Badge tone="neutral" className="text-[8px]">ยอด 0</Badge>}
                        </div>
                        <button onClick={() => removeItem(originalIdx)} className="text-surface-400 hover:text-error-500">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      {/* Row 2: main fields */}
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {mode !== 'receive' && (
                          <div>
                            <label className="text-[10px] text-surface-400">ล็อต</label>
                            <select value={item.lotId} onChange={(e) => updateItem(originalIdx, 'lotId', e.target.value)} className="input-field mt-1 text-xs">
                              <option value="">อัตโนมัติ (FIFO)</option>
                              {productLots.map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.lot_type === 'old' ? 'เก่า' : 'ใหม่'} · เหลือ {l.quantity} · ฿{l.cost_price}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        {mode === 'receive' && (
                          <div>
                            <label className="text-[10px] text-surface-400">เพิ่มไปยังล็อต</label>
                            <select value={item.lotId} onChange={(e) => updateItem(originalIdx, 'lotId', e.target.value)} className="input-field mt-1 text-xs">
                              <option value="">สร้างล็อตใหม่</option>
                              {productLots.filter(l => l.quantity > 0 || l.is_active).map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.lot_type === 'old' ? 'เก่า' : 'ใหม่'} · {l.lot_number ?? 'ไม่มีเลข'} · เหลือ {l.quantity} · ฿{l.cost_price}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        {mode === 'receive' && (
                          <div>
                            <label className="text-[10px] text-surface-400">ประเภทล็อต</label>
                            <select value={item.lotType} onChange={(e) => updateItem(originalIdx, 'lotType', e.target.value)} className="input-field mt-1 text-xs" disabled={!!item.lotId}>
                              <option value="new">ใหม่</option><option value="old">เก่า</option>
                            </select>
                          </div>
                        )}
                        <div>
                          <label className="text-[10px] text-surface-400">จำนวน</label>
                          <input type="number" value={item.quantity} onChange={(e) => updateItem(originalIdx, 'quantity', e.target.value)} className="input-field mt-1 text-xs" min="1" />
                        </div>
                        {mode === 'receive' && (
                          <div className="col-span-2">
                            <label className="text-[10px] text-surface-400">ประเภทรับเข้า</label>
                            <select value={item.receiveType} onChange={(e) => updateItem(originalIdx, 'receiveType', e.target.value)} className="input-field mt-1 text-xs">
                              {RECEIVE_TYPE_GROUPS.map((g) => (
                                <optgroup key={g.group} label={g.group}>
                                  {g.types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                                </optgroup>
                              ))}
                            </select>
                          </div>
                        )}
                        {mode === 'withdraw' && (
                          <div className="col-span-2">
                            <label className="text-[10px] text-surface-400">ประเภทเบิกออก</label>
                            <select
                              value={item.partnerId ? `${item.withdrawType}:${item.partnerId}` : item.withdrawType}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val.includes(':')) {
                                  const [wType, pid] = val.split(':');
                                  const pool = wType === 'cost_partner' ? costPartners : creditPartners;
                                  const p = pool.find((pp) => pp.id === pid);
                                  updateItemFields(originalIdx, {
                                    withdrawType: wType as WithdrawType,
                                    partnerId: pid,
                                    partnerName: p?.name ?? '',
                                  });
                                } else {
                                  updateItemFields(originalIdx, {
                                    withdrawType: val as WithdrawType,
                                    partnerId: '',
                                    partnerName: '',
                                  });
                                }
                              }}
                              className="input-field mt-1 text-xs"
                            >
                              {FIXED_WITHDRAW_GROUPS.map((g) => (
                                <optgroup key={g.group} label={g.group}>
                                  {g.types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                                </optgroup>
                              ))}
                              {creditPartners.length > 0 && (
                                <optgroup label="ขายรอวางบิล (พาร์ทเนอร์)">
                                  {creditPartners.map((p) => {
                                    const partnerWithdrawType = p.name.trim().toLowerCase() === 'buddy' ? 'buddy_credit' : 'credit_partner';
                                    return (
                                      <option key={`credit_${p.id}`} value={`${partnerWithdrawType}:${p.id}`} data-partner-id={p.id}>
                                        ขาย {p.name} รอวางบิล
                                      </option>
                                    );
                                  })}
                                </optgroup>
                              )}
                              {costPartners.length > 0 && (
                                <optgroup label="ขายราคาทุน (พาร์ทเนอร์/คลินิก)">
                                  {costPartners.map((p) => (
                                    <option key={`cost_${p.id}`} value={`cost_partner:${p.id}`} data-partner-id={p.id}>
                                      ขาย {p.name} (ราคาทุน)
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                          </div>
                        )}
                      </div>

                      {showsDestinationBranch && (
                        <div className="rounded-lg border border-primary-100 bg-primary-50/60 p-3 dark:border-primary-800 dark:bg-primary-900/20">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                            <div className="shrink-0">
                              <p className="text-xs font-medium text-primary-900 dark:text-primary-50">โอนไปสาขาอื่น</p>
                              <p className="text-[10px] text-surface-500">ต้นทาง: {activeBranch?.name ?? '—'}</p>
                            </div>
                            <select value={toBranchId} onChange={(e) => setToBranchId(e.target.value)} className="input-field flex-1 bg-white text-xs dark:bg-surface-900">
                              <option value="">เลือกสาขาปลายทาง *</option>
                              {branches.filter((b) => b.id !== activeBranch?.id && b.is_active).map((b) => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}

                      {/* Row 3: price + discount (withdraw only) */}
                      {mode === 'withdraw' && (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          <div>
                            <label className="text-[10px] text-surface-400">ราคา/หน่วย{isZero ? ' (บังคับ 0)' : ''}</label>
                            <input
                              type="number" value={item.unitPrice}
                              onChange={(e) => updateItem(originalIdx, 'unitPrice', e.target.value)}
                              className="input-field mt-1 text-xs" disabled={isZero}
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-surface-400">ประเภทส่วนลด</label>
                            <div className="mt-1 flex rounded-pill bg-surface-100 p-0.5">
                              <button
                                onClick={() => updateItem(originalIdx, 'discountType', 'percent')}
                                className={`flex-1 rounded-pill px-2 py-1 text-xs font-medium transition ${item.discountType === 'percent' ? 'bg-primary-900 text-primary-50' : 'text-surface-500'}`}
                              >%</button>
                              <button
                                onClick={() => updateItem(originalIdx, 'discountType', 'fixed')}
                                className={`flex-1 rounded-pill px-2 py-1 text-xs font-medium transition ${item.discountType === 'fixed' ? 'bg-primary-900 text-primary-50' : 'text-surface-500'}`}
                              >฿</button>
                            </div>
                          </div>
                          <div>
                            <label className="text-[10px] text-surface-400">ส่วนลด{item.discountType === 'percent' ? ' (%)' : ' (บาท)'}</label>
                            <input type="number" value={item.discountValue} onChange={(e) => updateItem(originalIdx, 'discountValue', e.target.value)} className="input-field mt-1 text-xs" />
                          </div>
                          <div>
                            <label className="text-[10px] text-surface-400">ยอดบรรทัด</label>
                            <p className="mt-1 font-display text-sm font-semibold text-primary-900">฿{calcLineTotal(item).toFixed(2)}</p>
                          </div>
                        </div>
                      )}

                      {/* Row 2b: promotion picker (withdraw only) */}
                      {mode === 'withdraw' && !isZero && promotions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1.5 text-xs text-surface-500">
                            <Ticket className="h-3.5 w-3.5" />
                            <span>ใช้โปรโมชัน:</span>
                          </div>
                          {item.appliedPromoId ? (
                            <div className="flex items-center gap-1.5 rounded-pill bg-primary-50 px-2.5 py-1 text-xs">
                              <span className="font-medium text-primary-800">
                                {promotions.find((p) => p.id === item.appliedPromoId)?.name ?? '—'}
                              </span>
                              <button
                                onClick={() => applyPromoToItem(originalIdx, null)}
                                className="rounded-full p-0.5 text-surface-400 transition hover:bg-surface-200 hover:text-error-500"
                                aria-label="ยกเลิกโปรโมชัน"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <select
                              value=""
                              onChange={(e) => { applyPromoToItem(originalIdx, e.target.value || null); e.target.value = ''; }}
                              className="input-field flex-1 text-xs"
                              defaultValue=""
                            >
                              <option value="" disabled>เลือกโปรโมชัน...</option>
                              {promotions.map((p) => {
                                const expired = isPromoExpired(p);
                                const exceeded = isPromoUsageExceeded(p);
                                const disabled = expired || exceeded;
                                const label = `${p.name}${p.code ? ` (${p.code})` : ''} — ${p.discount_type === 'percent' ? `${p.discount_value}%` : `฿${p.discount_value}`}${expired ? ' [หมดอายุ]' : ''}${exceeded ? ' [ใช้ครบแล้ว]' : ''}`;
                                return (
                                  <option key={p.id} value={p.id} disabled={disabled}>
                                    {label}
                                  </option>
                                );
                              })}
                            </select>
                          )}
                        </div>
                      )}

                      {/* Row 3b: lot name + cost price (receive only) */}
                      {mode === 'receive' && (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                          <div className="col-span-2 sm:col-span-1">
                            <label className="text-[10px] font-medium text-primary-700">ชื่อล็อต{item.lotId ? ' (เพิ่มไปยังล็อตเดิม)' : ' * (ต้องตั้งชื่อเมื่อสร้างล็อตใหม่)'}</label>
                            <input
                              type="text" value={item.lotNumber}
                              onChange={(e) => updateItem(originalIdx, 'lotNumber', e.target.value)}
                              className="input-field mt-1 text-xs" placeholder={item.lotId ? 'ล็อตเดิม' : 'เช่น LOT-001 หรือ รับเข้า 28-08-2026'} disabled={!!item.lotId}
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-surface-400">ราคาทุน/หน่วย{isZero ? ' (บังคับ 0)' : ''}</label>
                            <input
                              type="number" value={item.costPrice}
                              onChange={(e) => updateItem(originalIdx, 'costPrice', e.target.value)}
                              className="input-field mt-1 text-xs" disabled={isZero}
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-surface-400">ยอดรวม</label>
                            <p className="mt-1 font-display text-sm font-semibold text-primary-900">
                              ฿{((parseInt(item.quantity) || 0) * (isZero ? 0 : (parseFloat(item.costPrice) || 0))).toFixed(2)}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Row 4: partner display (credit/cost_partner only — already selected in dropdown) */}
                      {needsPartnerName(item) && item.partnerName && (
                        <div className="flex items-center gap-2 rounded-pill bg-surface-100 px-3 py-1.5 text-xs">
                          <span className="text-surface-400">พาร์ทเนอร์:</span>
                          <span className="font-medium text-primary-900">{item.partnerName}</span>
                        </div>
                      )}

                      {/* Badges */}
                      {mode === 'withdraw' && (
                        <div className="flex items-center gap-2 text-xs">
                          {isCreditWithdraw(item.withdrawType) && <Badge tone="warning" dot>วางบิล: สร้างบิลพาร์ทเนอร์อัตโนมัติ</Badge>}
                          {item.withdrawType === 'cost_partner' && <Badge tone="info" dot>ทุน: สร้างบิลพาร์ทเนอร์อัตโนมัติ</Badge>}
                          {isExpressWithdraw(item.withdrawType) && <Badge tone="primary" dot>ส่งด่วน</Badge>}
                          {isExpressWithdraw(item.withdrawType) && (parseFloat(item.unitPrice) || 0) === 0 && !isZero && (
                            <Badge tone="warning" dot>ยังไม่ได้ตั้งราคาออนไลน์ {EXPRESS_PLATFORM_LABEL[item.withdrawType] ?? ''}</Badge>
                          )}
                          {isZero && <Badge tone="neutral" dot>ยอด 0 บาท</Badge>}
                          {ONLINE_WITHDRAW_TYPES.includes(item.withdrawType) && <Badge tone="primary" dot>ราคาแพลตฟอร์ม</Badge>}
                          {STOREFRONT_PRICE_TYPES.includes(item.withdrawType) && <Badge tone="success" dot>ราคาหน้าร้าน</Badge>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {csvImportResult && (
            <div className="rounded-card border border-surface-100 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="label-mono text-xs">สรุปผลนำเข้า CSV</p>
                <button onClick={() => setCsvImportResult(null)} className="text-surface-400 hover:text-error-500"><X className="h-4 w-4" /></button>
              </div>
              <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="font-medium text-success-700">สำเร็จ ({csvImportResult.succeeded.length})</p>
                  {csvImportResult.succeeded.length > 0 && (
                    <table className="mt-1 w-full text-xs">
                      <thead><tr className="text-left text-surface-400"><th className="pr-2">SKU</th><th>ชื่อ</th></tr></thead>
                      <tbody>
                        {csvImportResult.succeeded.map((s, i) => (
                          <tr key={i} className="border-t border-surface-50"><td className="pr-2 font-mono">{s.sku}</td><td className="text-surface-600">{s.name}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-error-700">ล้มเหลว ({csvImportResult.failed.length})</p>
                    {csvImportResult.failed.length > 0 && (
                      <Button size="sm" variant="secondary" onClick={downloadFailedRows} leftIcon={<Download className="h-3 w-3" />}>ดาวน์โหลดแถวที่ล้มเหลว</Button>
                    )}
                  </div>
                  {csvImportResult.failed.length > 0 && (
                    <table className="mt-1 w-full text-xs">
                      <thead><tr className="text-left text-surface-400"><th className="pr-2">แถว</th><th>เหตุผล</th></tr></thead>
                      <tbody>
                        {csvImportResult.failed.map((f, i) => (
                          <tr key={i} className="border-t border-surface-50"><td className="pr-2 font-mono">{f.row[0] ?? '—'}</td><td className="text-error-600">{f.reason}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Notes */}
          <div className="rounded-card border border-surface-100 p-4">
            <label className="label-mono mb-2 flex items-center gap-1.5 text-xs">
              <StickyNote className="h-3 w-3" /> หมายเหตุ
            </label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input-field resize-none text-sm" placeholder="หมายเหตุ (ไม่บังคับ)..." />
            <Button onClick={submit} loading={saving} className="mt-3 w-full justify-center" leftIcon={<Save className="h-4 w-4" />}>
              {saving ? 'กำลังบันทึก...' : 'ยิงสินค้าเสร็จแล้ว · บันทึกรายการ'}
            </Button>
          </div>
        </div>

        {/* Right column: sticky summary */}
        <div className="space-y-4 lg:sticky lg:top-0 lg:self-start">
          <div className="rounded-card border border-surface-100 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <div><p className="label-mono text-xs">เลือกสินค้า</p><p className="mt-1 text-sm font-medium text-primary-900">เพิ่มจากรายการได้ทันที</p></div>
              <Package className="h-4 w-4 text-surface-400" />
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-surface-400" />
              <input value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="ค้นชื่อ, SKU, Barcode..." className="input-field pl-9 text-xs" />
            </div>
            <select value={productBrand} onChange={(e) => setProductBrand(e.target.value)} className="input-field mt-2 text-xs">
              <option value="">ทุกแบรนด์</option>
              {productBrands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
            </select>
            <div className="mt-3 max-h-[260px] space-y-1 overflow-y-auto pr-1">
              {pickerProducts.map((product) => (
                <button key={product.id} onClick={() => addItem(product)} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition hover:bg-primary-50">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-surface-200 bg-white text-primary-600">{(product.image_url ?? productImages[product.id]) ? <img src={product.image_url ?? productImages[product.id]} alt="" className="h-full w-full bg-white object-contain" referrerPolicy="no-referrer" /> : <Package className="h-3.5 w-3.5" />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-primary-900">{product.name}</span><span className="block font-mono text-[9px] text-surface-400">{product.sku || product.barcode || 'ไม่มี SKU'}</span></span>
                  <Plus className="h-3.5 w-3.5 shrink-0 text-primary-400" />
                </button>
              ))}
              {pickerProducts.length === 0 && <p className="py-5 text-center text-xs text-surface-400">ไม่พบสินค้า</p>}
            </div>
          </div>
          <div className="rounded-card bg-primary-900 p-5 text-primary-50 space-y-4">
            <p className="label-mono text-primary-300">สรุปยอด</p>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-primary-300">รายการ</span>
                <span className="font-mono">{items.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-primary-300">จำนวนรวม</span>
                <span className="font-mono">{items.reduce((s, i) => s + (parseInt(i.quantity) || 0), 0)}</span>
              </div>
              {mode === 'withdraw' && (
                <>
                  <div className="flex justify-between">
                    <span className="text-primary-300">ก่อนลด</span>
                    <span className="font-mono">฿{(grandTotal + totalDiscount).toFixed(2)}</span>
                  </div>
                  {totalDiscount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-primary-300">ส่วนลด</span>
                      <span className="font-mono text-accent-300">-฿{totalDiscount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="border-t border-primary-700 pt-2">
                    <div className="flex justify-between text-base">
                      <span className="font-medium">ยอดรวม</span>
                      <span className="font-display text-lg">฿{grandTotal.toFixed(2)}</span>
                    </div>
                  </div>
                </>
              )}
              {mode === 'transfer' && toBranchId && (
                <div className="border-t border-primary-700 pt-2">
                  <div className="flex justify-between">
                    <span className="text-primary-300">จาก</span>
                    <span className="font-mono text-xs">{activeBranch?.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-primary-300">ไป</span>
                    <span className="font-mono text-xs">{branches.find((b) => b.id === toBranchId)?.name}</span>
                  </div>
                </div>
              )}
            </div>
            {mode === 'withdraw' && items.some((i) => isCreditWithdraw(i.withdrawType) || i.withdrawType === 'cost_partner') && (
              <div className="rounded-pill bg-accent-500/20 px-3 py-2 text-xs text-accent-300">
                รายการวางบิล/พาร์ทเนอร์จะสร้างบิลในหน้าบิลพาร์ทเนอร์อัตโนมัติ
              </div>
            )}
          </div>
        </div>
      </div>
      <section className="mt-5 rounded-card border border-surface-100 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="label-mono text-xs">Activity log / {mode === 'receive' ? 'Receive' : 'Withdraw'}</p>
            <h3 className="mt-1 font-display text-lg font-semibold text-primary-900">ประวัติ{mode === 'receive' ? 'รับเข้า' : 'เบิกออก'}</h3>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="text-[10px] font-medium text-surface-500">ตั้งแต่<input type="date" value={historyFrom} onChange={(e) => setHistoryFrom(e.target.value)} className="input-field mt-1 h-9 py-1 text-xs" /></label>
            <label className="text-[10px] font-medium text-surface-500">ถึง<input type="date" value={historyTo} onChange={(e) => setHistoryTo(e.target.value)} className="input-field mt-1 h-9 py-1 text-xs" /></label>
            <label className="col-span-2 text-[10px] font-medium text-surface-500 sm:col-span-1">ผู้ทำรายการ<select value={historyUser} onChange={(e) => setHistoryUser(e.target.value)} className="input-field mt-1 h-9 py-1 text-xs"><option value="">ทุกคน</option>{historyUsers.map((profile) => <option key={profile.id} value={profile.id}>{profile.full_name}</option>)}</select></label>
          </div>
        </div>
        {recentMovements.length === 0 ? <div className="rounded-lg bg-surface-soft px-4 py-8 text-center text-xs text-surface-400">ไม่พบประวัติในช่วงวันที่เลือก</div> : <div className="max-h-72 overflow-auto rounded-lg border border-surface-100"><div className="min-w-[720px] divide-y divide-surface-100">{recentMovements.map((movement) => <div key={movement.id} className="grid grid-cols-[minmax(260px,1fr)_110px_150px_150px] items-center gap-3 px-3 py-2.5 text-xs hover:bg-surface-50"><div className="flex min-w-0 items-center gap-2"><span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-surface-200 bg-white text-primary-500">{(movement.product?.image_url ?? productImages[movement.product_id]) ? <img src={movement.product?.image_url ?? productImages[movement.product_id]} alt="" className="h-full w-full bg-white object-contain" referrerPolicy="no-referrer" /> : <Package className="h-3.5 w-3.5" />}</span><div className="min-w-0"><p className="truncate font-medium text-primary-900">{movement.product?.name ?? 'ไม่ระบุสินค้า'}</p><p className="text-[10px] text-surface-400">LOT: {movement.lot?.lot_number ?? 'อัตโนมัติ'}</p></div></div><span className="font-mono text-surface-600">{movement.quantity} หน่วย</span><span className="truncate text-surface-500">{movement.withdraw_type ?? (mode === 'receive' ? 'รับเข้าสินค้า' : 'เบิกสินค้า')}</span><div className="text-right"><p className="font-mono text-[10px] text-surface-400">{formatBangkokDateTime(movement.created_at)}</p><p className="mt-0.5 truncate text-[10px] text-surface-500">โดย {movement.created_by_profile?.full_name ?? 'ไม่ระบุ'}</p></div></div>)}</div></div>}
      </section>
    </Modal>
  );
}
