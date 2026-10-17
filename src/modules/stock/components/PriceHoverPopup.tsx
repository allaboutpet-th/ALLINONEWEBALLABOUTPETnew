import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Edit } from 'lucide-react';
import { PLATFORM_LABELS, PLATFORM_COLORS, calcMargin, getEffectiveFeePct } from '../lib/pricing';
import type { Lot, PlatformSetting } from '@/lib/types';

interface PriceHoverPopupProps {
  lots: Lot[];
  canEdit?: boolean;
  onEdit?: () => void;
  matchTerm?: string;
  settings?: PlatformSetting[];
}

type PriceValue = number | number[];
type PopupPosition = { top: number; left: number };

const PLATFORMS = ['storefront', 'tiktok', 'shopee', 'lazada', 'line'] as const;
const VIEWPORT_GAP = 12;
const ANCHOR_GAP = 8;

const formatPrice = (value: PriceValue): string => {
  if (Array.isArray(value)) {
    const min = Math.min(...value);
    const max = Math.max(...value);
    return min === max
      ? `฿${min.toLocaleString('th-TH')}`
      : `฿${min.toLocaleString('th-TH')} – ฿${max.toLocaleString('th-TH')}`;
  }
  return `฿${value.toLocaleString('th-TH')}`;
};

const getLotPrices = (lots: Lot[], lotType: 'old' | 'new', platform: string): PriceValue => {
  const field = `price_${platform}` as keyof Lot;
  const prices = lots
    .filter((lot) => lot.lot_type === lotType)
    .map((lot) => platform === 'storefront'
      ? Number(lot[field]) || Number(lot.sell_price) || 0
      : Number(lot[field]) || 0)
    .filter((price) => price > 0);
  if (prices.length === 0) return 0;
  if (prices.length === 1 || Math.min(...prices) === Math.max(...prices)) return prices[0];
  return prices;
};

export function PriceHoverPopup({ lots, canEdit, onEdit, matchTerm, settings }: PriceHoverPopupProps) {
  const [showPopup, setShowPopup] = useState(false);
  const [position, setPosition] = useState<PopupPosition>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);

  if (lots.length === 0) return <span className="text-xs text-surface-400">—</span>;

  const getPrices = (platform: string): PriceValue => {
    const field = `price_${platform}` as keyof Lot;
    const prices = lots.map((lot) => platform === 'storefront'
      ? Number(lot[field]) || Number(lot.sell_price) || 0
      : Number(lot[field]) || 0).filter((price) => price > 0);
    if (prices.length === 0) return 0;
    if (prices.length === 1) return prices[0];
    return prices;
  };

  const updatePosition = () => {
    const trigger = triggerRef.current?.getBoundingClientRect();
    const popup = popupRef.current?.getBoundingClientRect();
    if (!trigger || !popup) return;

    let left = trigger.left;
    let top = trigger.bottom + ANCHOR_GAP;

    if (left + popup.width > window.innerWidth - VIEWPORT_GAP) {
      left = trigger.right - popup.width;
    }
    if (top + popup.height > window.innerHeight - VIEWPORT_GAP) {
      top = trigger.top - popup.height - ANCHOR_GAP;
    }

    left = Math.min(
      Math.max(VIEWPORT_GAP, left),
      Math.max(VIEWPORT_GAP, window.innerWidth - popup.width - VIEWPORT_GAP),
    );
    top = Math.min(
      Math.max(VIEWPORT_GAP, top),
      Math.max(VIEWPORT_GAP, window.innerHeight - popup.height - VIEWPORT_GAP),
    );

    setPosition({ top, left });
  };

  useLayoutEffect(() => {
    if (!showPopup) return;
    updatePosition();
    const handleViewportChange = () => updatePosition();
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [showPopup]);

  const openPopup = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setShowPopup(true);
  };

  const scheduleClose = () => {
    closeTimer.current = window.setTimeout(() => setShowPopup(false), 180);
  };

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setShowPopup((prev) => !prev);
  };

  const storefrontPrice = getPrices('storefront');

  const popup = showPopup ? (
    <div
      ref={popupRef}
      className="fixed z-[100] w-72 max-w-[calc(100vw-24px)] rounded-card border border-surface-100 bg-white p-4 shadow-xl animate-price-popup"
      style={{ top: position.top, left: position.left }}
      onMouseEnter={() => { if (closeTimer.current) window.clearTimeout(closeTimer.current); }}
      onMouseLeave={scheduleClose}
    >
      <p className="mb-3 text-xs font-semibold text-surface-500">ราคาทุกช่องทาง</p>
      <div className="space-y-2.5">
        {PLATFORMS.map((platform) => {
          const prices = getPrices(platform);
          const costPrice = lots[0]?.cost_price ?? 0;
          const feePct = settings ? getEffectiveFeePct(costPrice, platform, settings) : 0;
          const margin = calcMargin(Array.isArray(prices) ? prices[0] : prices, costPrice, feePct);
          const oldPrice = getLotPrices(lots, 'old', platform);
          const newPrice = getLotPrices(lots, 'new', platform);
          return (
            <div key={platform} className="rounded-card bg-surface-soft px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className={`shrink-0 rounded-pill px-2 py-1 text-[10px] font-medium ${PLATFORM_COLORS[platform]}`}>
                  {PLATFORM_LABELS[platform]}
                </span>
                {!Array.isArray(prices) && prices > 0 && (
                  <span className="whitespace-nowrap text-[10px] text-surface-400">{margin.toFixed(0)}% M</span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-sm font-semibold text-primary-900">
                {oldPrice !== 0 && <span className="whitespace-nowrap"><span className="mr-1 text-[10px] font-sans font-normal text-warning-700">เก่า</span>{formatPrice(oldPrice)}</span>}
                {newPrice !== 0 && <span className="whitespace-nowrap"><span className="mr-1 text-[10px] font-sans font-normal text-success-700">ใหม่</span>{formatPrice(newPrice)}</span>}
                {oldPrice === 0 && newPrice === 0 && <span className="text-surface-400">—</span>}
              </div>
            </div>
          );
        })}
      </div>
      {lots[0]?.cost_price !== undefined && (
        <div className="mt-3 border-t border-surface-100 pt-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-surface-400">ต้นทุน/หน่วย</span>
            <span className="font-mono text-sm font-medium text-surface-600">฿{Number(lots[0].cost_price).toLocaleString('th-TH')}</span>
          </div>
        </div>
      )}
    </div>
  ) : null;

  return (
    <>
      <div
        ref={triggerRef}
        className="relative inline-flex max-w-full items-center"
        onMouseEnter={openPopup}
        onMouseLeave={scheduleClose}
        onClick={handleToggle}
      >
        <span className="cursor-help whitespace-nowrap font-mono text-sm font-medium text-primary-900 underline decoration-dotted underline-offset-2">
          {formatPrice(storefrontPrice)}
        </span>
        {matchTerm && (
          <span className="ml-1 rounded-pill bg-accent-100 px-1.5 py-0.5 text-[8px] text-accent-700">
            Match: {matchTerm}
          </span>
        )}
        {canEdit && onEdit && (
          <button
            onClick={(event) => { event.stopPropagation(); onEdit(); }}
            className="ml-1 shrink-0 text-surface-400 hover:text-primary-700"
            title="แก้ไขราคา"
          >
            <Edit className="inline h-3 w-3" />
          </button>
        )}
      </div>
      {typeof document !== 'undefined' && popup ? createPortal(popup, document.body) : null}
    </>
  );
}
