import { TrendingUp, BarChart3, Package, Users, UserCircle, Megaphone, Wallet, Settings as SettingsIcon, ClipboardCheck } from 'lucide-react';

export type TabKey = 'overview' | 'sales' | 'stock' | 'workforce' | 'customers' | 'marketing' | 'finance' | 'store_eval' | 'settings';

export interface TabDef { key: TabKey; label: string; icon: typeof TrendingUp }

export const TABS: TabDef[] = [
  { key: 'overview', label: 'ภาพรวม', icon: TrendingUp },
  { key: 'sales', label: 'ยอดขาย', icon: BarChart3 },
  { key: 'stock', label: 'สต็อก', icon: Package },
  { key: 'workforce', label: 'พนักงาน', icon: Users },
  { key: 'customers', label: 'ลูกค้า', icon: UserCircle },
  { key: 'marketing', label: 'การตลาด', icon: Megaphone },
  { key: 'finance', label: 'การเงิน', icon: Wallet },
  { key: 'store_eval', label: 'ประเมินร้านค้า', icon: ClipboardCheck },
  { key: 'settings', label: 'ตั้งค่า', icon: SettingsIcon },
];

// Channel colours follow the shared chart palette (brand orange first).
export const PLATFORM_COLORS: Record<string, string> = {
  storefront: 'var(--brand)',
  online_line: '#12A150',
  online_tiktok: '#0FA3B1',
  online_shopee: '#E5A50A',
  online_lazada: '#2F7CF6',
};

export const PLATFORM_LABELS: Record<string, string> = {
  storefront: 'หน้าร้าน',
  online_line: 'LINE',
  online_tiktok: 'TikTok',
  online_shopee: 'Shopee',
  online_lazada: 'Lazada',
};

// One colour per branch, fixed order (same as CHART_PALETTE).
export const BRANCH_CHART_COLORS = ['var(--brand)', '#2F7CF6', '#12A150', '#8B5CF6', '#E5A50A', '#E8488B', '#0FA3B1', '#84CC16'];

export const fmtBaht = (n: number) => `฿${n.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`;
export const fmtBaht2 = (n: number) => `฿${n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function pctChange(current: number, prev: number): number | null {
  if (prev === 0) return null;
  return ((current - prev) / prev) * 100;
}
