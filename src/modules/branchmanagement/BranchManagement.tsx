import { useState, useEffect } from 'react';
import { Building2, Users, Package, ListTodo, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { StatCard } from '@/components/ui';
import { BranchCards } from './components/BranchCards';

export function BranchManagement() {
  const { access, branches } = useAuth();
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });

  useEffect(() => {
    const active = branches.filter((b) => b.is_active).length;
    setStats({ total: branches.length, active, inactive: branches.length - active });
  }, [branches]);

  if (access.branch_management === 'none') return <NoAccess moduleName="จัดการสาขา" />;

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">จัดการสาขา</p>
        <h2 className="section-heading">
          <span className="font-display">จัดการสาขา</span>
        </h2>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard label="สาขาทั้งหมด" value={stats.total} icon={<Building2 className="h-5 w-5" />} animate />
        <StatCard label="ใช้งานอยู่" value={stats.active} icon={<Building2 className="h-5 w-5" />} animate />
        <StatCard label="ปิดใช้งาน" value={stats.inactive} icon={<Building2 className="h-5 w-5" />} variant="dark" animate />
      </div>

      <BranchCards canEdit={access.branch_management === 'full'} />
    </div>
  );
}
