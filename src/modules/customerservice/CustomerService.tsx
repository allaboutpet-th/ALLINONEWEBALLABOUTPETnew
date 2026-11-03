import { useState, useEffect } from 'react';
import {
  Headphones, RotateCcw, ShieldAlert, MessageSquareWarning, CalendarClock,
  Star, Receipt, Store,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { Returns } from './components/Returns';
import { Claims } from './components/Claims';
import { Complaints } from './components/Complaints';
import { Followups } from './components/Followups';
import { Reviews } from './components/Reviews';
import { PartnerBills } from './components/PartnerBills';
import { StoreEvaluationTab } from './components/StoreEvaluationPlaceholder';
import { setHash } from '@/lib/hash';

type TabKey = 'returns' | 'claims' | 'complaints' | 'followups' | 'reviews' | 'bills' | 'evaluation';

const TABS: { key: TabKey; label: string; icon: typeof Headphones }[] = [
  { key: 'returns', label: 'คืนสินค้า', icon: RotateCcw },
  { key: 'claims', label: 'เคลม', icon: ShieldAlert },
  { key: 'complaints', label: 'ร้องเรียน', icon: MessageSquareWarning },
  { key: 'followups', label: 'ติดตาม', icon: CalendarClock },
  { key: 'reviews', label: 'รีวิว', icon: Star },
  { key: 'bills', label: 'บิลพาร์ทเนอร์', icon: Receipt },
  { key: 'evaluation', label: 'ประเมินร้าน', icon: Store },
];

export function CustomerService() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('returns');

  useEffect(() => {
    const hash = window.location.hash.replace('#cs-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.customer_service === 'none') return <NoAccess moduleName="บริการลูกค้า" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`cs-${key}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">บริการลูกค้า</p>
        <h2 className="section-heading">
          <span className="font-display">บริการลูกค้า</span>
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

      {activeTab === 'returns' && <Returns />}
      {activeTab === 'claims' && <Claims />}
      {activeTab === 'complaints' && <Complaints />}
      {activeTab === 'followups' && <Followups />}
      {activeTab === 'reviews' && <Reviews />}
      {activeTab === 'bills' && <PartnerBills />}
      {activeTab === 'evaluation' && <StoreEvaluationTab />}
    </div>
  );
}
