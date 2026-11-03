import { useState, useEffect } from 'react';
import { Megaphone, Ticket, Rocket, CalendarDays } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { Promotions } from './components/Promotions';
import { Campaigns } from './components/Campaigns';
import { ContentPlans } from './components/ContentPlans';
import { setHash } from '@/lib/hash';
import { TabRail } from '@/components/ui';

type TabKey = 'promotions' | 'campaigns' | 'content';

const TABS: { key: TabKey; label: string; icon: typeof Megaphone }[] = [
  { key: 'promotions', label: 'โปรโมชัน', icon: Ticket },
  { key: 'campaigns', label: 'แคมเปญ', icon: Rocket },
  { key: 'content', label: 'แผนคอนเทนต์', icon: CalendarDays },
];

export function Marketing() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('promotions');

  useEffect(() => {
    const hash = window.location.hash.replace('#mkt-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.marketing === 'none') return <NoAccess moduleName="การตลาด" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`mkt-${key}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">การตลาด</p>
        <h2 className="section-heading">
          <span className="font-display">การตลาด</span>
        </h2>
      </div>

      <TabRail id="marketing" label="เมนู" tabs={TABS} active={activeTab} onChange={handleTabChange} />

      {activeTab === 'promotions' && <Promotions />}
      {activeTab === 'campaigns' && <Campaigns />}
      {activeTab === 'content' && <ContentPlans />}
    </div>
  );
}
