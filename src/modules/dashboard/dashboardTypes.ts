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

export type GroupKey = 'overview' | 'money' | 'goods' | 'market' | 'team';

export const GROUPS: { key: GroupKey; label: string; icon: typeof TrendingUp; views: TabKey[] }[] = [
  { key: 'overview', label: 'ภาพรวม', icon: TrendingUp, views: ['overview'] },
  { key: 'money', label: 'ยอดขาย & เงิน', icon: BarChart3, views: ['sales', 'finance'] },
  { key: 'goods', label: 'สินค้า', icon: Package, views: ['stock'] },
  { key: 'market', label: 'ลูกค้า & ตลาด', icon: UserCircle, views: ['customers', 'marketing', 'store_eval'] },
  { key: 'team', label: 'ทีมงาน', icon: Users, views: ['workforce'] },
];

// Channel colours follow the shared chart palette (brand orange first).
export const PLATFORM_COLORS: Record<string, string> = {
  storefront: 'var(--brand)',
  online_line: 'var(--c-green)',
  online_tiktok: 'var(--c-teal)',
  online_shopee: 'var(--c-amber)',
  online_lazada: 'var(--c-blue)',
};

export const PLATFORM_LABELS: Record<string, string> = {
  storefront: 'หน้าร้าน',
  online_line: 'LINE',
  online_tiktok: 'TikTok',
  online_shopee: 'Shopee',
  online_lazada: 'Lazada',
};

// One colour per branch, fixed order (same as CHART_PALETTE).
export const BRANCH_CHART_COLORS = ['var(--brand)', 'var(--c-blue)', 'var(--c-green)', 'var(--c-violet)', 'var(--c-amber)', 'var(--c-pink)', 'var(--c-teal)', 'var(--c-lime)'];

export const fmtBaht = (n: number) => `฿${n.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`;
export const fmtBaht2 = (n: number) => `฿${n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function pctChange(current: number, prev: number): number | null {
  if (prev === 0) return null;
  return ((current - prev) / prev) * 100;
}
