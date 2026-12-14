import { useState, useEffect } from 'react';
import { CalendarDays, ShoppingCart, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { OnlineOrders } from './components/OnlineOrders';
import { OnlineCustomers } from './components/OnlineCustomers';
import { AdPlan } from './adplan/AdPlan';
import { setHash } from '@/lib/hash';
import { TabRail } from '@/components/ui';

type TabKey = 'orders' | 'customers' | 'adplan';

const TABS: { key: TabKey; label: string; icon: typeof ShoppingCart }[] = [
  { key: 'orders', label: 'ออเดอร์', icon: ShoppingCart },
  { key: 'customers', label: 'ลูกค้า', icon: Users },
  { key: 'adplan', label: 'แพลนยิงแอด', icon: CalendarDays },
];

export function Online() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('orders');

  useEffect(() => {
    const hash = window.location.hash.replace('#onl-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.online === 'none') return <NoAccess moduleName="LINE OA" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`onl-${key}`);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <h2 className="section-heading">LINE OA</h2>
      <TabRail id="online" label="เมนู LINE OA" tabs={TABS} active={activeTab} onChange={handleTabChange} />

      {activeTab === 'orders' && <OnlineOrders />}
      {activeTab === 'customers' && <OnlineCustomers />}
      {activeTab === 'adplan' && <AdPlan />}
    </div>
  );
}
