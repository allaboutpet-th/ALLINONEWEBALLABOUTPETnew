import { useState, useEffect } from 'react';
import { Users, UserCheck, Clock, Shield, KeyRound } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { StatCard } from '@/components/ui';
import { ActiveUsers } from './components/ActiveUsers';
import { PendingApproval } from './components/PendingApproval';
import { BulkCreate } from './components/BulkCreate';
import { RoleManager } from './components/RoleManager';
import { setHash } from '@/lib/hash';

type TabKey = 'active' | 'pending' | 'bulk' | 'roles';

const TABS: { key: TabKey; label: string; icon: typeof Users }[] = [
  { key: 'active', label: 'ผู้ใช้ที่ใช้งาน', icon: Users },
  { key: 'pending', label: 'รออนุมัติ', icon: Clock },
  { key: 'bulk', label: 'สร้างหลายคน', icon: UserCheck },
  { key: 'roles', label: 'จัดการบทบาท', icon: KeyRound },
];

export function UserManagement() {
  const { access, allRoles } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('active');
  const [stats, setStats] = useState({ total: 0, active: 0, pending: 0, admin: 0 });

  useEffect(() => {
    const hash = window.location.hash.replace('#um-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.user_management === 'none') return <NoAccess moduleName="จัดการผู้ใช้" />;

  const canEdit = access.user_management === 'full';

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`um-${key}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">จัดการผู้ใช้</p>
        <h2 className="section-heading">
          <span className="font-display">จัดการผู้ใช้</span>
        </h2>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="ผู้ใช้ทั้งหมด" value={stats.total} icon={<Users className="h-5 w-5" />} animate />
        <StatCard label="ใช้งานอยู่" value={stats.active} icon={<UserCheck className="h-5 w-5" />} animate />
        <StatCard label="รออนุมัติ" value={stats.pending} icon={<Clock className="h-5 w-5" />} animate />
        <StatCard label="แอดมิน" value={stats.admin} icon={<Shield className="h-5 w-5" />} variant="dark" animate />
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

      {activeTab === 'active' && <ActiveUsers canEdit={canEdit} roles={allRoles} onStatsUpdate={setStats} />}
      {activeTab === 'pending' && <PendingApproval canEdit={canEdit} roles={allRoles} />}
      {activeTab === 'bulk' && <BulkCreate canEdit={canEdit} roles={allRoles} />}
      {activeTab === 'roles' && <RoleManager canEdit={canEdit} />}
    </div>
  );
}
