import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { TabRail } from '@/components/ui';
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

  const current = visibleTabs.find((t) => t.key === activeTab);
  const fmtD = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' });

  return (
    <div className="dashboard-view space-y-4 sm:space-y-5">
      {/* Hero */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_16px_40px_rgb(var(--brand-rgb)/.28)] sm:p-7"
        style={{ background: 'var(--brand-grad)' }}
      >
        <span className="pointer-events-none absolute -left-16 -bottom-24 h-64 w-64 rounded-full bg-white/[.07]" />
        <Cube />
        <div className="relative max-w-[70%]">
          <p className="text-sm text-white/80">แดชบอร์ด · {activeBranch?.name ?? 'ทุกสาขา'}</p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.h2 key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}
              className="mt-0.5 text-[28px] font-bold leading-tight sm:text-4xl">
              {current?.label ?? 'ภาพรวม'}
            </motion.h2>
          </AnimatePresence>
          <p className="num mt-1 text-sm text-white/85">{fmtD(dateRange.from)} – {fmtD(dateRange.to)}</p>
        </div>

        {/* Date presets */}
        <div className="relative mt-5 -mx-1 flex gap-1 overflow-x-auto rounded-full bg-white/15 p-1 no-scrollbar sm:mx-0 sm:inline-flex">
          {DATE_PRESETS.map((p) => {
            const on = datePreset === p.key;
            return (
              <button key={p.key} onClick={() => setDatePreset(p.key)} aria-pressed={on}
                className={`relative min-h-[40px] shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${on ? 'text-[var(--brand-600)]' : 'text-white/90 hover:text-white'}`}>
                {on && <motion.span layoutId="dash-range" className="absolute inset-0 rounded-full bg-[#fff] shadow" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
                <span className="relative">{p.label}</span>
              </button>
            );
          })}
        </div>
        <AnimatePresence initial={false}>
          {datePreset === 'custom' && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="relative overflow-hidden">
              <div className="mt-3 flex items-center gap-2">
                <input type="date" aria-label="จากวันที่" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="m-input num !min-h-[44px] max-w-[11rem] !border-0" />
                <span className="text-white/80">–</span>
                <input type="date" aria-label="ถึงวันที่" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="m-input num !min-h-[44px] max-w-[11rem] !border-0" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      <TabRail id="dash" label="หมวดแดชบอร์ด" tabs={visibleTabs} active={activeTab} onChange={handleTabChange} />

      <AnimatePresence mode="wait" initial={false}>
      <motion.div key={activeTab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }} className="space-y-4 sm:space-y-5">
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
      </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Small CSS-3D cube that slowly turns in the hero (pure CSS, paused for reduced motion). */
function Cube() {
  const faces = ['rotateY(0deg)', 'rotateY(90deg)', 'rotateY(180deg)', 'rotateY(-90deg)', 'rotateX(90deg)', 'rotateX(-90deg)'];
  return (
    <div aria-hidden className="pointer-events-none absolute right-5 top-5 h-20 w-20 sm:right-10 sm:top-8 sm:h-28 sm:w-28" style={{ perspective: 600 }}>
      <div className="dash-cube relative h-full w-full" style={{ transformStyle: 'preserve-3d' }}>
        {faces.map((f, i) => (
          <span key={i} className="absolute inset-0 rounded-2xl border border-white/40 bg-white/10 backdrop-blur-[1px]"
            style={{ transform: `${f} translateZ(var(--cube-half))` }} />
        ))}
      </div>
    </div>
  );
}
