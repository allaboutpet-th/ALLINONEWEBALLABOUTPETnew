import { useState, useEffect } from 'react';
import { ShoppingCart, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { OnlineOrders } from './components/OnlineOrders';
import { OnlineCustomers } from './components/OnlineCustomers';
import { setHash } from '@/lib/hash';

type TabKey = 'orders' | 'customers';

const TABS: { key: TabKey; label: string; icon: typeof ShoppingCart }[] = [
  { key: 'orders', label: 'ออเดอร์', icon: ShoppingCart },
  { key: 'customers', label: 'ลูกค้า', icon: Users },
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
    <div className="space-y-6">
      {/* Breadcrumb + heading */}
      <div>
        <p style={{ fontSize: '12px', color: 'var(--ink-3)', letterSpacing: '0.04em', textTransform: 'uppercase', fontWeight: 600 }}>
          LINE OA
        </p>
        <h1 style={{ fontSize: '28px', fontWeight: 700, color: 'var(--ink)', marginTop: '2px', lineHeight: 1.2 }}>
          LINE OA
        </h1>
      </div>

      {/* Tab bar */}
      <div className="flex items-center gap-1 overflow-x-auto border-b pb-px" style={{ borderColor: 'var(--line)' }}>
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => handleTabChange(tab.key)}
              className="flex items-center gap-2 whitespace-nowrap px-4 py-2.5 text-sm font-medium transition"
              style={{
                borderBottom: isActive ? '2px solid #06C755' : '2px solid transparent',
                color: isActive ? '#06C755' : 'var(--ink-2)',
              }}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'orders' && <OnlineOrders />}
      {activeTab === 'customers' && <OnlineCustomers />}
    </div>
  );
}
