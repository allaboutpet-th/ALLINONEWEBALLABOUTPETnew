import { useState, useEffect } from 'react';
import { TrendingUp, Target, Undo2, AlertCircle, BarChart3 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { SalesOverview } from './components/SalesOverview';
import { SalesRecords } from './components/SalesRecords';
import { SalesTargets } from './components/SalesTargets';
import { Returns } from './components/Returns';
import { SalesIssues } from './components/SalesIssues';
import { setHash } from '@/lib/hash';

type TabKey = 'overview' | 'records' | 'targets' | 'returns' | 'issues';

const TABS: { key: TabKey; label: string; icon: typeof TrendingUp }[] = [
  { key: 'overview', label: 'ภาพรวม', icon: BarChart3 },
  { key: 'records', label: 'บันทึกยอดขาย', icon: TrendingUp },
  { key: 'targets', label: 'เป้าหมาย', icon: Target },
  { key: 'returns', label: 'คืนสินค้า', icon: Undo2 },
  { key: 'issues', label: 'ปัญหาการขาย', icon: AlertCircle },
];

export function Sales() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('records');

  useEffect(() => {
    const hash = window.location.hash.replace('#sal-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.sales === 'none') return <NoAccess moduleName="ยอดขาย" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`sal-${key}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">ยอดขาย</p>
        <h2 className="section-heading">
          <span className="font-display">การขาย</span>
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

      {activeTab === 'overview' && <SalesOverview />}
      {activeTab === 'records' && <SalesRecords />}
      {activeTab === 'targets' && <SalesTargets />}
      {activeTab === 'returns' && <Returns />}
      {activeTab === 'issues' && <SalesIssues />}
    </div>
  );
}
