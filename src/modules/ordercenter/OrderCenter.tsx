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

type TabKey = 'dashboard' | 'daily_orders' | 'problem_cases' | 'warehouse_damage' | 'packing_results';

const TABS: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'dashboard', label: 'แดชบอร์ดสรุปภาพรวม', icon: LayoutDashboard },
  { key: 'daily_orders', label: 'บันทึกออเดอร์รายวัน', icon: Package },
  { key: 'problem_cases', label: 'เคสปัญหาออนไลน์', icon: AlertTriangle },
  { key: 'warehouse_damage', label: 'ค่าเสียหายคลัง', icon: Wallet },
  { key: 'packing_results', label: 'แพ็คกระป๋อง', icon: PackageCheck },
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

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">บันทึกออเดอร์ / สรุปปัญหา</p>
        <h2 className="section-heading">
          <span className="font-display">ศูนย์คัดแยกออเดอร์และสรุปปัญหา</span>
        </h2>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-surface-100 pb-px">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => handleTabChange(tab.key)}
              className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                isActive ? 'border-primary-900 text-primary-900' : 'border-transparent text-surface-500 hover:text-primary-700'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'dashboard' && <DashboardTab onNavigate={handleTabChange} />}
      {activeTab === 'daily_orders' && <DailyOrdersTab />}
      {activeTab === 'problem_cases' && <ProblemCasesTab />}
      {activeTab === 'warehouse_damage' && <WarehouseDamageTab />}
      {activeTab === 'packing_results' && <PackingResultsTab />}
    </div>
  );
}
