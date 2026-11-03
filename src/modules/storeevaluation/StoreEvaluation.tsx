import { useState, useEffect } from 'react';
import { ClipboardCheck, Plus, History, BarChart3 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { NewEvaluation } from './components/NewEvaluation';
import { EvaluationHistory } from './components/EvaluationHistory';
import { EvaluationDashboard } from './components/EvaluationDashboard';
import { setHash } from '@/lib/hash';
import { TabRail } from '@/components/ui';

type TabKey = 'new' | 'history' | 'dashboard';

const TABS: { key: TabKey; label: string; icon: typeof ClipboardCheck }[] = [
  { key: 'new', label: 'ประเมินใหม่', icon: Plus },
  { key: 'history', label: 'ประวัติ', icon: History },
  { key: 'dashboard', label: 'แดชบอร์ด', icon: BarChart3 },
];

export function StoreEvaluation() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('new');

  useEffect(() => {
    const hash = window.location.hash.replace('#eval-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.store_evaluation === 'none') return <NoAccess moduleName="ประเมินร้านค้า" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`eval-${key}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">ประเมินร้านค้า</p>
        <h2 className="section-heading">
          <span className="font-display">ประเมินร้านค้า</span>
        </h2>
      </div>

      <TabRail id="storeevaluation" label="เมนู" tabs={TABS} active={activeTab} onChange={handleTabChange} />

      {activeTab === 'new' && <NewEvaluation />}
      {activeTab === 'history' && <EvaluationHistory />}
      {activeTab === 'dashboard' && <EvaluationDashboard />}
    </div>
  );
}
