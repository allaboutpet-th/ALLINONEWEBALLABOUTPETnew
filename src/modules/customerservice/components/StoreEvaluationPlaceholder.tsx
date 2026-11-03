import { useState, useEffect } from 'react';
import { Store, ClipboardCheck, Plus, History, BarChart3 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { NewEvaluation } from '@/modules/storeevaluation/components/NewEvaluation';
import { EvaluationHistory } from '@/modules/storeevaluation/components/EvaluationHistory';
import { EvaluationDashboard } from '@/modules/storeevaluation/components/EvaluationDashboard';
import { setHash } from '@/lib/hash';
import { TabRail } from '@/components/ui';

type EvalTabKey = 'new' | 'history' | 'dashboard';

const EVAL_TABS: { key: EvalTabKey; label: string; icon: typeof ClipboardCheck }[] = [
  { key: 'new', label: 'ประเมินใหม่', icon: Plus },
  { key: 'history', label: 'ประวัติ', icon: History },
  { key: 'dashboard', label: 'แดชบอร์ด', icon: BarChart3 },
];

export function StoreEvaluationTab() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<EvalTabKey>('new');

  useEffect(() => {
    const hash = window.location.hash.replace('#eval-', '') as EvalTabKey;
    if (hash && EVAL_TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.store_evaluation === 'none') return <NoAccess moduleName="ประเมินร้านค้า" />;

  const handleTabChange = (key: EvalTabKey) => {
    setActiveTab(key);
    setHash(`eval-${key}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">ประเมินร้านค้า</p>
        <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
          <Store className="h-5 w-5 text-primary-500" />
          ประเมินร้านค้า
        </h3>
      </div>

      <TabRail id="customerservice-eval" label="เมนู" tabs={EVAL_TABS} active={activeTab} onChange={handleTabChange} />

      {activeTab === 'new' && <NewEvaluation />}
      {activeTab === 'history' && <EvaluationHistory />}
      {activeTab === 'dashboard' && <EvaluationDashboard />}
    </div>
  );
}
