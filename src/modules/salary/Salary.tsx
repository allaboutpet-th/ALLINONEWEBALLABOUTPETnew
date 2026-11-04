import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { setHash } from '@/lib/hash';
import { SubSwitch } from '@/modules/dashboard/exec';
import { SalaryOverview } from './SalaryOverview';
import { MySalary } from './MySalary';
import { Advances } from './components/Advances';
import { Loans } from './components/Loans';

type TabKey = 'overview' | 'advances' | 'loans';

export function Salary() {
  const { access, hasRole } = useAuth();
  // Full access runs payroll for everyone; anyone else only ever sees their own pay.
  const admin = access.salary === 'full' || hasRole(['owner', 'super_admin']);
  const tabs: { key: TabKey; label: string }[] = [
    { key: 'overview', label: admin ? 'เงินเดือนทีม' : 'เงินเดือนของฉัน' },
    { key: 'advances', label: 'เบิกล่วงหน้า' },
    { key: 'loans', label: 'สินเชื่อ' },
  ];
  const [tab, setTab] = useState<TabKey>(() => {
    const h = window.location.hash.replace('#sal-', '') as TabKey;
    return tabs.some((t) => t.key === h) ? h : 'overview';
  });

  if (access.salary === 'none') return <NoAccess moduleName="เงินเดือน" />;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.08em] text-[var(--brand)]">{admin ? 'ฝ่ายบริหาร' : 'ของฉัน'}</p>
        <h2 className="text-[28px] font-extrabold leading-tight text-[var(--ink)]">เงินเดือน</h2>
      </div>
      <SubSwitch id="salary" label="เมนูเงินเดือน" views={tabs} active={tab} onChange={(k) => { setTab(k); setHash(`sal-${k}`); }} />
      {tab === 'overview' && (admin ? <SalaryOverview /> : <MySalary />)}
      {tab === 'advances' && <Advances />}
      {tab === 'loans' && <Loans />}
    </div>
  );
}
