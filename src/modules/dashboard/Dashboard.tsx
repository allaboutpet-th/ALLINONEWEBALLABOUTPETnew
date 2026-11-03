import { useEffect, useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { getDateRange, getPreviousRange } from '@/lib/timezone';
import { TABS, type TabKey } from './dashboardTypes';
import { OverviewTab } from './tabs/OverviewTab';
import { SalesTab } from './tabs/SalesTab';
import { StockTab } from './tabs/StockTab';
import { WorkforceTab } from './tabs/WorkforceTab';
import { CustomersTab } from './tabs/CustomersTab';
import { MarketingTab } from './tabs/MarketingTab';
import { FinanceTab } from './tabs/FinanceTab';
import { StoreEvalTab } from './tabs/StoreEvalTab';
import { SettingsTab } from './tabs/SettingsTab';
import { NoAccess } from '@/components/NoAccess';
import { setHash } from '@/lib/hash';

type DatePreset = 'today' | '7d' | '30d' | 'this_week' | 'last_week' | 'custom';

const DATE_PRESETS: { key: DatePreset; label: string }[] = [
  { key: 'today', label: 'วันนี้' },
  { key: '7d', label: '7 วัน' },
  { key: '30d', label: '30 วัน' },
  { key: 'this_week', label: 'สัปดาห์นี้' },
  { key: 'last_week', label: 'สัปดาห์ที่แล้ว' },
  { key: 'custom', label: 'กำหนดเอง' },
];

export function Dashboard({ onNavigateModule }: { onNavigateModule?: (key: string) => void }) {
  const { access, hasRole, activeBranch, userBranchIds, user } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [datePreset, setDatePreset] = useState<DatePreset>('7d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const isTopAdmin = hasRole(['owner', 'super_admin']);
  const isEmployee = hasRole(['employee']);
  const isMarketing = hasRole(['marketing']);
  const isOnline = hasRole(['online']);
  const canSeeFinance = isTopAdmin;
  const canSeeStoreEval = hasRole(['super_admin', 'cs']);
  const canSeeSettings = access.system_settings !== 'none';
  const canSeeCustomers = isTopAdmin || isMarketing || isOnline;
  const canSeeMarketing = isTopAdmin || isMarketing;
  const canSeeStock = access.stock !== 'none';
  const canSeeWorkforce = isTopAdmin || isEmployee;

  const visibleTabs = TABS.filter((t) => {
    if (t.key === 'overview') return isTopAdmin;
    if (t.key === 'sales') return isTopAdmin;
    if (t.key === 'finance') return canSeeFinance;
    if (t.key === 'store_eval') return canSeeStoreEval;
    if (t.key === 'customers') return canSeeCustomers;
    if (t.key === 'marketing') return canSeeMarketing;
    if (t.key === 'stock') return canSeeStock;
    if (t.key === 'workforce') return canSeeWorkforce;
    if (t.key === 'settings') return canSeeSettings;
    return true;
  });

  useEffect(() => {
    const hash = window.location.hash.replace('#', '') as TabKey;
    if (hash && visibleTabs.some((t) => t.key === hash)) {
      setActiveTab(hash);
    } else if (!visibleTabs.some((t) => t.key === activeTab)) {
      const firstTab = visibleTabs[0];
      if (firstTab) {
        setActiveTab(firstTab.key);
        setHash(firstTab.key);
      }
    }
  }, [visibleTabs, activeTab]);

  if (access.dashboard === 'none') return <NoAccess moduleName="แดชบอร์ด" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(key);
  };

  const dateRange = getDateRange(datePreset, customFrom, customTo);
  const prevRange = getPreviousRange(datePreset, dateRange.from, dateRange.to);
  const branchId = activeBranch?.id ?? null;
  const branchIds = userBranchIds;

  const tabProps = { dateRange, prevRange, branchId, userBranchIds: branchIds };
  const workforceProps = { dateRange, branchId, userBranchIds: branchIds, isTopAdmin, userId: user?.id ?? null };

  return (
    <div className="dashboard-view space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 border-b border-surface-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="label-mono mb-2 text-primary-600">Business intelligence / 01</p>
          <h2 className="font-display text-[30px] font-bold leading-tight tracking-tight text-primary-900">
            ภาพรวมธุรกิจ
          </h2>
          <p className="mt-1 text-sm text-surface-500">สรุปข้อมูลและสถิติของธุรกิจในช่วงเวลาที่เลือก</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-surface-500">
          <CalendarDays className="h-4 w-4" />
          <span>ช่วงข้อมูล</span>
          <span className="rounded-lg border border-surface-200 bg-white px-3 py-1.5 font-medium text-primary-900">{DATE_PRESETS.find((p) => p.key === datePreset)?.label}<ChevronDown className="ml-2 inline h-3 w-3" /></span>
        </div>
      </div>

      {/* Date range selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => setDatePreset(p.key)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                datePreset === p.key ? 'bg-surface-100 text-primary-900' : 'text-surface-500 hover:bg-surface-100/60'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {datePreset === 'custom' && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="input-field text-sm"
            />
            <span className="text-surface-400">—</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="input-field text-sm"
            />
          </div>
        )}
        {activeBranch && (
          <span className="rounded-lg bg-surface-100 px-3 py-1 text-sm font-medium text-surface-700">
            {activeBranch.name}
          </span>
        )}
      </div>

      {/* Tab bar */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-surface-200 pb-0">
        {visibleTabs.map((tab) => {
          const isActive = activeTab === tab.key;
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              onClick={() => handleTabChange(tab.key)}
              className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm transition ${
                isActive ? 'border-primary-900 font-semibold text-primary-900' : 'border-transparent text-surface-500 hover:text-primary-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab content — each tab fetches its own data independently */}
      {activeTab === 'overview' && isTopAdmin && <OverviewTab dateRange={dateRange} branchId={branchId} userBranchIds={branchIds} onNavigate={handleTabChange} />}
      {activeTab === 'sales' && isTopAdmin && <SalesTab {...tabProps} />}
      {activeTab === 'stock' && canSeeStock && <StockTab dateRange={dateRange} branchId={branchId} userBranchIds={branchIds} />}
      {activeTab === 'workforce' && canSeeWorkforce && <WorkforceTab {...workforceProps} />}
      {activeTab === 'customers' && canSeeCustomers && <CustomersTab {...tabProps} />}
      {activeTab === 'marketing' && canSeeMarketing && <MarketingTab dateRange={dateRange} branchId={branchId} userBranchIds={branchIds} />}
      {activeTab === 'finance' && canSeeFinance && <FinanceTab {...tabProps} />}
      {activeTab === 'store_eval' && canSeeStoreEval && <StoreEvalTab dateRange={dateRange} branchId={branchId} userBranchIds={branchIds} />}
      {activeTab === 'settings' && canSeeSettings && <SettingsTab onNavigate={handleTabChange} onNavigateModule={onNavigateModule} />}
    </div>
  );
}
