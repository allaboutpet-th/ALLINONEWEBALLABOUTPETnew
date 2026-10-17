import type { PlatformSetting } from '@/lib/types';

export interface PriceCalcInput {
  costPrice: number;
  platform: 'storefront' | 'tiktok' | 'shopee' | 'lazada' | 'line';
  settings: PlatformSetting[];
}

export function getPlatformSetting(platform: string, settings: PlatformSetting[]): PlatformSetting | undefined {
  return settings.find((s) => s.platform === platform);
}

export const ONLINE_PLATFORMS = ['tiktok', 'shopee', 'lazada', 'line'] as const;

export function calcPlatformPrice({ costPrice, platform, settings }: PriceCalcInput): number {
  if (costPrice <= 0) return 0;
  if (platform === 'storefront') return 0;
  const setting = getPlatformSetting(platform, settings);
  if (!setting) return 0;

  const isLowCost = costPrice < setting.low_cost_threshold;
  const marginPct = isLowCost ? setting.low_cost_margin_percent : setting.margin_percent;

  const divisor = 1 - marginPct / 100;
  if (divisor <= 0) return costPrice;
  const sellPrice = costPrice / divisor;
  return Math.round(sellPrice * 100) / 100;
}

export function calcAllPlatformPrices(costPrice: number, settings: PlatformSetting[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const p of ONLINE_PLATFORMS) {
    result[p] = calcPlatformPrice({ costPrice, platform: p, settings });
  }
  return result;
}

export function getEffectiveFeePct(costPrice: number, platform: string, settings: PlatformSetting[]): number {
  const setting = getPlatformSetting(platform, settings);
  if (!setting) return 0;
  const isLowCost = costPrice < setting.low_cost_threshold;
  return isLowCost ? setting.low_cost_fee_percent : setting.fee_percent;
}

export function calcMargin(sellPrice: number, costPrice: number, feePct = 0): number {
  if (sellPrice <= 0) return 0;
  const fee = sellPrice * feePct / 100;
  return ((sellPrice - costPrice - fee) / sellPrice) * 100;
}

export const PLATFORM_LABELS: Record<string, string> = {
  storefront: 'Storefront',
  tiktok: 'TikTok Shop',
  shopee: 'Shopee',
  lazada: 'Lazada',
  line: 'LINE MyShop',
};

export const PLATFORM_COLORS: Record<string, string> = {
  storefront: 'bg-surface-100 text-surface-700',
  tiktok: 'bg-surface-200 text-surface-700',
  shopee: 'bg-orange-100 text-orange-700',
  lazada: 'bg-blue-100 text-blue-700',
  line: 'bg-green-100 text-green-700',
};

export function normalizeBarcode(value: string): string {
  return value
    .replace(/\u200B/g, '')
    .replace(/\u200C/g, '')
    .replace(/\u200D/g, '')
    .replace(/\uFEFF/g, '')
    .replace(/\t/g, '')
    .trim()
    .replace(/^0+/, '')
    .toLowerCase();
}

export function barcodeMatches(search: string, barcode?: string | null): boolean {
  if (!barcode) return false;
  return normalizeBarcode(barcode) === normalizeBarcode(search);
}

export function findProductByCode(term: string, products: { barcode?: string | null; sku?: string | null; variants?: { barcode?: string | null; sku?: string | null }[] }[]): { product: typeof products[0]; variantId: string | null } | undefined {
  const norm = normalizeBarcode(term);
  for (const p of products) {
    if (p.barcode && normalizeBarcode(p.barcode) === norm) return { product: p, variantId: null };
    if (p.sku && normalizeBarcode(p.sku) === norm) return { product: p, variantId: null };
  }
  for (const p of products) {
    if (!p.variants) continue;
    for (const v of p.variants) {
      if (v.barcode && normalizeBarcode(v.barcode) === norm) return { product: p, variantId: (v as { id?: string }).id ?? null };
      if (v.sku && normalizeBarcode(v.sku) === norm) return { product: p, variantId: (v as { id?: string }).id ?? null };
    }
  }
  return undefined;
}
