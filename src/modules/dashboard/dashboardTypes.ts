import { TrendingUp, TrendingDown, Package, Users, UserCircle, Megaphone, Wallet, Settings as SettingsIcon, ClipboardCheck } from 'lucide-react';

export type TabKey = 'overview' | 'sales' | 'stock' | 'workforce' | 'customers' | 'marketing' | 'finance' | 'store_eval' | 'settings';

export interface TabDef { key: TabKey; label: string; icon: typeof TrendingUp }

export const TABS: TabDef[] = [
  { key: 'overview', label: 'ภาพรวม', icon: TrendingUp },
  { key: 'sales', label: 'ยอดขาย', icon: TrendingUp },
  { key: 'stock', label: 'สต็อก', icon: Package },
  { key: 'workforce', label: 'พนักงาน', icon: Users },
  { key: 'customers', label: 'ลูกค้า', icon: UserCircle },
  { key: 'marketing', label: 'การตลาด', icon: Megaphone },
  { key: 'finance', label: 'การเงิน', icon: Wallet },
  { key: 'store_eval', label: 'ประเมินร้านค้า', icon: ClipboardCheck },
  { key: 'settings', label: 'ตั้งค่า', icon: SettingsIcon },
];

// Pink-yellow pastel palette for platform colors
export const PLATFORM_COLORS: Record<string, string> = {
  storefront: '#EC4899',
  online_line: '#3FA66B',
  online_tiktok: '#44403C',
  online_shopee: '#F59E0B',
  online_lazada: '#FB7185',
};

export const PLATFORM_LABELS: Record<string, string> = {
  storefront: 'หน้าร้าน',
  online_line: 'LINE',
  online_tiktok: 'TikTok',
  online_shopee: 'Shopee',
  online_lazada: 'Lazada',
};

// Multi-series chart colors (pink-yellow pastel spectrum)
export const BRANCH_CHART_COLORS = ['#EC4899', '#F59E0B', '#F472B6', '#FBBF24', '#FB7185', '#FCD34D', '#E11D48', '#D97706'];

export const fmtBaht = (n: number) => `฿${n.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`;
export const fmtBaht2 = (n: number) => `฿${n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function pctChange(current: number, prev: number): number | null {
  if (prev === 0) return null;
  return ((current - prev) / prev) * 100;
}
