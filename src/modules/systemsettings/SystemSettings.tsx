import { useState, useEffect } from 'react';
import { Settings, SlidersHorizontal, Download, Upload, Archive, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { PlatformsTab } from './components/PlatformsTab';
import { ExportTab } from './components/ExportTab';
import { ImportTab } from './components/ImportTab';
import { BackupTab } from './components/BackupTab';
import { ClearStockTab } from './components/ClearStockTab';
import type { ModuleKey } from '@/lib/types';
import { setHash } from '@/lib/hash';

type TabKey = 'platforms' | 'export' | 'import' | 'backup' | 'clear_stock';

const TABS: { key: TabKey; label: string; icon: typeof Settings; adminOnly?: boolean }[] = [
  { key: 'platforms', label: 'แพลตฟอร์ม', icon: SlidersHorizontal },
  { key: 'export', label: 'ส่งออก', icon: Download },
  { key: 'import', label: 'นำเข้า', icon: Upload },
  { key: 'backup', label: 'สำรองข้อมูล', icon: Archive, adminOnly: true },
  { key: 'clear_stock', label: 'ล้างสต๊อก', icon: AlertTriangle, adminOnly: true },
];

interface Props {
  onNavigate?: (key: ModuleKey) => void;
}

export function SystemSettings({ onNavigate }: Props) {
  const { access, hasRole } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('platforms');

  useEffect(() => {
    const hash = window.location.hash.replace('#ss-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.system_settings === 'none') return <NoAccess moduleName="ตั้งค่าระบบ" />;

  const isAdmin = hasRole(['owner', 'super_admin', 'admin']);
  const canEdit = access.system_settings === 'full' && isAdmin;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`ss-${key}`);
  };

  const visibleTabs = TABS.filter((t) => !t.adminOnly || isAdmin);

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">ตั้งค่าระบบ</p>
        <h2 className="section-heading">
          <span className="font-display">ตั้งค่าระบบ</span>
        </h2>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-surface-100 pb-px">
        {visibleTabs.map((tab) => {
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

      {activeTab === 'platforms' && <PlatformsTab canEdit={canEdit} onNavigate={onNavigate} />}
      {activeTab === 'export' && <ExportTab />}
      {activeTab === 'import' && <ImportTab canEdit={canEdit} />}
      {activeTab === 'backup' && isAdmin && <BackupTab canEdit={canEdit} />}
      {activeTab === 'clear_stock' && isAdmin && <ClearStockTab canEdit={canEdit} />}
    </div>
  );
}
