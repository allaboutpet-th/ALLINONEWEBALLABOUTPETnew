import { useState, useEffect } from 'react';
import { Wallet, TrendingUp, HandCoins, Landmark } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { SalaryOverview } from './SalaryOverview';
import { Advances } from './components/Advances';
import { Loans } from './components/Loans';
import { setHash } from '@/lib/hash';

type TabKey = 'overview' | 'advances' | 'loans';

const TABS: { key: TabKey; label: string; icon: typeof Wallet }[] = [
  { key: 'overview', label: 'ภาพรวม', icon: Wallet },
  { key: 'advances', label: 'เบิกล่วงหน้า', icon: HandCoins },
  { key: 'loans', label: 'สินเชื่อ', icon: Landmark },
];

export function Salary() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('overview');

  useEffect(() => {
    const hash = window.location.hash.replace('#sal-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.salary === 'none') return <NoAccess moduleName="เงินเดือน" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`sal-${key}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">เงินเดือน</p>
        <h2 className="section-heading">
          <span className="font-display">เงินเดือน</span>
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

      {activeTab === 'overview' && <SalaryOverview />}
      {activeTab === 'advances' && <Advances />}
      {activeTab === 'loans' && <Loans />}
    </div>
  );
}
