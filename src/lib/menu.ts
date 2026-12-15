import { useMemo, useState } from 'react';
import * as Icons from 'lucide-react';
import { Receipt, Fingerprint, History, BarChart3, Globe, ShieldCheck, TicketPercent, ClipboardCheck, Building2, ScrollText, FileSpreadsheet, Calculator, Tags, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/lib/auth';

export interface MenuItem {
  key: string;
  label: string;
  icon: LucideIcon;
  tint: string;
  cat: CategoryKey;
  soon?: boolean;
}

export type CategoryKey = 'daily' | 'selling' | 'goods' | 'growth' | 'admin' | 'other' | 'service' | 'stockrec' | 'content' | 'backstage';

export const CATEGORIES: { key: CategoryKey; label: string; note?: string }[] = [
  { key: 'daily', label: 'งานประจำวัน' },
  { key: 'service', label: 'บริการและบันทึก', note: 'ผู้ใช้งาน: เบล อุ้ม กอย กรุง' },
  { key: 'stockrec', label: 'สต๊อก/บันทึก', note: 'ผู้ใช้งาน: กอย กรุง พิม ตาล เนย บำรุง' },
  { key: 'selling', label: 'ขาย ออเดอร์ ลูกค้า' },
  { key: 'goods', label: 'สินค้า จัดซื้อ' },
  { key: 'content', label: 'คอนเทนต์', note: 'ผู้ใช้งาน: แทน เอ ตาล เบล เคน' },
  { key: 'backstage', label: 'ข้อมูล/เบื้องหลัง', note: 'ผู้ใช้งาน: เคน อาร์ท ดัชมิลล์' },
  { key: 'growth', label: 'การตลาด ประเมินร้าน' },
  { key: 'admin', label: 'บริหาร ตั้งค่า' },
  { key: 'other', label: 'อื่นๆ' },
];

const CAT_OF: Record<string, CategoryKey> = {
  activity: 'backstage', my_day: 'daily', attendance: 'daily', calculator: 'daily',
  sales: 'selling', online: 'selling', order_center: 'service', customer_service: 'service',
  stock: 'stockrec', purchasing: 'stockrec',
  marketing: 'other', store_evaluation: 'service',
  dashboard: 'admin', salary: 'backstage', user_management: 'backstage', branch_management: 'admin', data_tables: 'backstage', system_settings: 'backstage',
};

// One tint per category keeps each section visually grouped.
const CAT_TINT: Record<CategoryKey, string> = {
  daily: '#12A150', selling: '#FF6A13', goods: '#2F7CF6', service: '#E0457B', stockrec: '#0EA5E9', content: '#D946EF', backstage: '#475569', growth: '#8B5CF6', admin: '#0F766E', other: '#64748B',
};

/** Outside websites in "อื่นๆ" (from the shop's link register sheet). Opened in a new tab by App's go(). */
export const EXTERNAL_LINKS: Record<string, string> = {
  'ext-shop': 'https://allaboutpet.co.th/',
  'ext-shop-admin': 'https://allaboutpet.co.th/admin/',
};

/** Every page this role can open: mobile pages first, then modules. */
export function useMenu(): MenuItem[] {
  const { modules, access, hasRole } = useAuth();
  return useMemo(() => {
    const mods = modules
      .filter((m) => access[m.key] && access[m.key] !== 'none')
      .map((m) => {
        const cat = CAT_OF[m.key] ?? 'other';
        return {
          key: m.key === 'sales' ? 'sales_module' : m.key,
          label: m.key === 'store_evaluation' ? 'ประเมินแพลตฟอร์ม' : m.key === 'purchasing' ? 'ประวัติจัดซื้อ' : m.name,
          soon: m.key === 'purchasing' || m.key === 'marketing',
          icon: (Icons as unknown as Record<string, LucideIcon>)[m.icon] ?? Icons.Circle,
          tint: CAT_TINT[cat],
          cat,
        };
      });
    return [
      { key: 'sales', label: 'บันทึกยอดขาย', icon: Receipt, tint: CAT_TINT.daily, cat: 'daily' as const },
      { key: 'checkin', label: 'เช็คอิน', icon: Fingerprint, tint: CAT_TINT.daily, cat: 'daily' as const },
      { key: 'sales-history', label: 'ประวัติการบันทึก', icon: History, tint: CAT_TINT.daily, cat: 'daily' as const },
      { key: 'sales-stats', label: 'สรุปยอดขาย', icon: BarChart3, tint: CAT_TINT.selling, cat: 'selling' as const },
      { key: 'sales-v2', label: 'รายงานยอดขาย V.2', icon: FileSpreadsheet, tint: CAT_TINT.selling, cat: 'selling' as const },
      ...mods,
      ...(access.branch_management && access.branch_management !== 'none' ? [{ key: 'company', label: 'ข้อมูลบริษัท', icon: Building2, tint: CAT_TINT.backstage, cat: 'backstage' as const }] : []),
      ...(hasRole(['owner', 'super_admin', 'admin', 'manager']) || access.sales === 'full' ? [{ key: 'report-art', label: 'รายงานพี่อาร์ท', icon: Icons.FileChartColumn, tint: CAT_TINT.backstage, cat: 'backstage' as const }] : []),
      ...(access.user_management === 'full' ? [{ key: 'activity', label: 'ประวัติการใช้งาน', icon: ScrollText, tint: CAT_TINT.backstage, cat: 'backstage' as const }] : []),
      { key: 'online-price', label: 'ใบราคาออนไลน์', icon: Tags, tint: CAT_TINT.service, cat: 'service' as const },
      { key: 'onl-adplan', label: 'แพลน LINE OA', icon: Icons.CalendarRange, tint: CAT_TINT.content, cat: 'content' as const },
      { key: 'content-engagement', label: 'สรุปยอด Engagement', icon: Icons.HeartPulse, tint: CAT_TINT.content, cat: 'content' as const },
      { key: 'scan', label: 'ยิงออกขายหน้าร้าน', icon: Icons.ScanLine, tint: CAT_TINT.stockrec, cat: 'stockrec' as const },
      { key: 'online-price@stk', label: 'ใบราคาออนไลน์', icon: Tags, tint: CAT_TINT.stockrec, cat: 'stockrec' as const },
      { key: 'sales@stk', label: 'บันทึกยอดขาย', icon: Receipt, tint: CAT_TINT.stockrec, cat: 'stockrec' as const },
      { key: 'store-orders', label: 'ดูออเดอร์หน้าร้าน', icon: Icons.ReceiptText, tint: CAT_TINT.stockrec, cat: 'stockrec' as const },
      { key: 'sales-v2@stk', label: 'รายงานยอดขาย V.2', icon: FileSpreadsheet, tint: CAT_TINT.stockrec, cat: 'stockrec' as const },
      ...(access.sales && access.sales !== 'none' ? [{ key: 'sales_module@stk', label: 'รายงานยอดขาย', icon: BarChart3, tint: CAT_TINT.stockrec, cat: 'stockrec' as const }] : []),
      ...(access.order_center && access.order_center !== 'none' ? [{ key: 'order_center@stk', label: 'บันทึกออเดอร์/สรุปปัญหา', icon: Icons.ClipboardList, tint: CAT_TINT.stockrec, cat: 'stockrec' as const }] : []),
      { key: 'online-price-c', label: 'ใบราคาออนไลน์', icon: Tags, tint: CAT_TINT.other, cat: 'other' as const },
      ...(access.stock && access.stock !== 'none' ? [{ key: 'picklist', label: 'ใบหยิบสินค้า', icon: ClipboardCheck, tint: CAT_TINT.stockrec, cat: 'stockrec' as const }] : []),
      { key: 'ext-shop', label: 'เว็บไซต์ร้าน', icon: Globe, tint: CAT_TINT.other, cat: 'other' as const },
      { key: 'ext-shop-admin', label: 'หลังบ้านเว็บไซต์ร้าน', icon: ShieldCheck, tint: CAT_TINT.other, cat: 'other' as const },
      { key: 'coupon-calc', label: 'เครื่องคิดเลขคูปอง', icon: Calculator, tint: CAT_TINT.other, cat: 'other' as const },
      { key: 'ext-coupons', label: 'เว็บคุมคูปอง', icon: TicketPercent, tint: CAT_TINT.service, cat: 'service' as const },
    ];
  }, [modules, access, hasRole]);
}

export const FAV_MAX = 7;
const DEFAULT_FAVS = ['sales', 'checkin', 'dashboard', 'sales-history', 'attendance', 'stock', 'my_day'];

/** Home-screen favourites, remembered per account on this device. */
export function useFavourites(menu: MenuItem[]): [MenuItem[], (key: string) => void] {
  const { user } = useAuth();
  const storeKey = `aap:favs:${user?.id}`;
  const [keys, setKeys] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storeKey);
      return raw ? (JSON.parse(raw) as string[]) : DEFAULT_FAVS;
    } catch {
      return DEFAULT_FAVS;
    }
  });
  const toggle = (key: string) => {
    setKeys((all) => {
      const prev = all.filter((k) => menu.some((m) => m.key === k));
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : prev.length >= FAV_MAX ? prev : [...prev, key];
      try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch { /* private mode: this session only */ }
      return next;
    });
  };
  // Keep saved order; drop items this role can no longer open.
  const favs = keys.map((k) => menu.find((m) => m.key === k)).filter((m): m is MenuItem => !!m);
  return [favs, toggle];
}
