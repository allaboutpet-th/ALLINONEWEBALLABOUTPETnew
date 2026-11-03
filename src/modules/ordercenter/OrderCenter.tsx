import { useState, useEffect } from 'react';
import {
  LayoutDashboard, Package, AlertTriangle, Wallet, PackageCheck,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { DashboardTab } from './components/DashboardTab';
import { DailyOrdersTab } from './components/DailyOrdersTab';
import { ProblemCasesTab } from './components/ProblemCasesTab';
import { WarehouseDamageTab } from './components/WarehouseDamageTab';
import { PackingResultsTab } from './components/PackingResultsTab';
import { setHash } from '@/lib/hash';
import { TabRail } from '@/components/ui';
import { AnimatePresence, motion } from 'framer-motion';
import { SubSwitch } from '@/modules/dashboard/exec';

type TabKey = 'dashboard' | 'daily_orders' | 'problem_cases' | 'warehouse_damage' | 'packing_results';

const TABS: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'dashboard', label: 'ภาพรวม', icon: LayoutDashboard },
  { key: 'daily_orders', label: 'ออเดอร์รายวัน', icon: Package },
  { key: 'problem_cases', label: 'เคสปัญหาออนไลน์', icon: AlertTriangle },
  { key: 'warehouse_damage', label: 'ค่าเสียหายคลัง', icon: Wallet },
  { key: 'packing_results', label: 'แพ็คกระป๋อง', icon: PackageCheck },
];
type Group = 'overview' | 'orders' | 'cases';
// Five screens, three main tabs: the three record lists share one tab with a view switch.
const GROUPS: { key: Group; label: string; icon: typeof LayoutDashboard; views: TabKey[] }[] = [
  { key: 'overview', label: 'ภาพรวม', icon: LayoutDashboard, views: ['dashboard'] },
  { key: 'orders', label: 'ออเดอร์รายวัน', icon: Package, views: ['daily_orders'] },
  { key: 'cases', label: 'เคส & ติดตาม', icon: AlertTriangle, views: ['problem_cases', 'warehouse_damage', 'packing_results'] },
];

export function OrderCenter() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');

  useEffect(() => {
    const hash = window.location.hash.replace('#oc-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.order_center === 'none') return <NoAccess moduleName="บันทึกออเดอร์ / สรุปปัญหา" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`oc-${key}`);
  };

  const group = GROUPS.find((g) => g.views.includes(activeTab)) ?? GROUPS[0];

  return (
    <div className="space-y-4 sm:space-y-5">
      <div>
        <p className="text-sm text-[var(--ink-3)]">บันทึกออเดอร์ / สรุปปัญหา</p>
        <h2 className="text-[26px] font-extrabold leading-tight text-[var(--ink)] sm:text-[32px]">ศูนย์คัดแยกออเดอร์</h2>
      </div>

      <TabRail id="ordercenter" label="เมนู" tabs={GROUPS.map((g) => ({ key: g.key, label: g.label, icon: g.icon }))} active={group.key}
        onChange={(k) => { const g = GROUPS.find((x) => x.key === k)!; handleTabChange(g.views.includes(activeTab) ? activeTab : g.views[0]); }} />
      <SubSwitch id="oc" label={group.label} views={group.views.map((v) => ({ key: v, label: TABS.find((t) => t.key === v)!.label }))} active={activeTab} onChange={handleTabChange} />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={activeTab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}>
          {activeTab === 'dashboard' && <DashboardTab onNavigate={handleTabChange} />}
          {activeTab === 'daily_orders' && <DailyOrdersTab />}
          {activeTab === 'problem_cases' && <ProblemCasesTab />}
          {activeTab === 'warehouse_damage' && <WarehouseDamageTab />}
          {activeTab === 'packing_results' && <PackingResultsTab />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
