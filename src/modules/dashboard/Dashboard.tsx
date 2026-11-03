import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { TabRail } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { getDateRange, getPreviousRange } from '@/lib/timezone';
import { TABS, GROUPS, type TabKey, type GroupKey } from './dashboardTypes';
import { SubSwitch } from './exec';
import { Settings as SettingsIcon } from 'lucide-react';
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
  const { access, hasRole, activeBranch, userBranchIds, user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [lastView, setLastView] = useState<Partial<Record<GroupKey, TabKey>>>({});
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

  const can: Record<TabKey, boolean> = {
    overview: isTopAdmin, sales: isTopAdmin, finance: canSeeFinance, store_eval: canSeeStoreEval,
    customers: canSeeCustomers, marketing: canSeeMarketing, stock: canSeeStock, workforce: canSeeWorkforce, settings: canSeeSettings,
  };
  const label = (k: TabKey) => TABS.find((t) => t.key === k)!.label;
  // 9 screens grouped into 5 main tabs; settings lives behind the gear in the hero.
  const groups = GROUPS
    .map((g) => ({ ...g, views: g.views.filter((k) => can[k]).map((k) => ({ key: k, label: label(k) })) }))
    .filter((g) => g.views.length > 0);
  const allowed = (k: string): k is TabKey => k in can && can[k as TabKey];

  useEffect(() => {
    const hash = window.location.hash.replace('#', '');
    if (allowed(hash)) setActiveTab(hash);
    else if (!can[activeTab]) {
      const first = groups[0]?.views[0]?.key ?? (canSeeSettings ? 'settings' : null);
      if (first) setActiveTab(first);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- permissions are derived from auth state
  }, [isTopAdmin, canSeeStock, canSeeWorkforce, canSeeCustomers, canSeeSettings]);

  if (access.dashboard === 'none') return <NoAccess moduleName="แดชบอร์ด" />;

  const handleTabChange = (key: TabKey) => {
    if (!can[key]) return;
    setActiveTab(key);
    setHash(key);
    const g = groups.find((x) => x.views.some((v) => v.key === key));
    if (g) setLastView((m) => ({ ...m, [g.key]: key }));
  };

  const dateRange = getDateRange(datePreset, customFrom, customTo);
  const prevRange = getPreviousRange(datePreset, dateRange.from, dateRange.to);
  const branchId = activeBranch?.id ?? null;
  const branchIds = userBranchIds;

  const tabProps = { dateRange, prevRange, branchId, userBranchIds: branchIds };
  const workforceProps = { dateRange, branchId, userBranchIds: branchIds, isTopAdmin, userId: user?.id ?? null };

  const group = groups.find((g) => g.views.some((v) => v.key === activeTab));
  const fmtD = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' });
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hour12: false }).format(new Date()));
  const greet = hour < 12 ? 'อรุณสวัสดิ์' : hour < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
  const first = (profile?.full_name ?? '').trim().split(/\s+/)[0];

  return (
    <div className="dashboard-view space-y-4 sm:space-y-5">
      {/* Executive hero */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_20px_50px_rgba(17,24,39,.22)] sm:p-7"
        style={{ background: 'radial-gradient(120% 140% at 100% 0%, var(--brand) 0%, transparent 55%), linear-gradient(160deg, #1A1F2B, #262C3A)' }}
      >
        <span className="pointer-events-none absolute -left-20 -bottom-28 h-72 w-72 rounded-full bg-white/[.05]" />
        <Cube />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-[70%] sm:max-w-none">
            <p className="text-sm text-white/70">{greet}{first ? ` คุณ${first}` : ''} · {activeBranch?.name ?? 'ทุกสาขา'}</p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.h2 key={activeTab} initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}
                className="mt-1 text-[30px] font-extrabold leading-[1.05] tracking-tight sm:text-[44px]">
                {activeTab === 'overview' ? 'สรุปผู้บริหาร' : label(activeTab)}
              </motion.h2>
            </AnimatePresence>
            <p className="num mt-2 text-sm text-white/75">{fmtD(dateRange.from)} – {fmtD(dateRange.to)}</p>
          </div>
          {canSeeSettings && (
            <button onClick={() => handleTabChange('settings')} aria-label="ตั้งค่าแดชบอร์ด"
              className={`relative z-10 grid h-11 w-11 place-items-center rounded-full transition hover:rotate-45 ${activeTab === 'settings' ? 'bg-white text-[var(--ink)]' : 'bg-white/15 hover:bg-white/25'}`}>
              <SettingsIcon size={20} />
            </button>
          )}
        </div>

        {/* Date presets */}
        <div className="relative mt-6 -mx-1 flex gap-1 overflow-x-auto rounded-full bg-white/10 p-1 no-scrollbar sm:mx-0 sm:inline-flex">
          {DATE_PRESETS.map((p) => {
            const on = datePreset === p.key;
            return (
              <button key={p.key} onClick={() => setDatePreset(p.key)} aria-pressed={on}
                className={`relative min-h-[40px] shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${on ? 'text-[#1F2430]' : 'text-white/80 hover:text-white'}`}>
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

      {groups.length > 1 && (
        <TabRail id="dash" label="หมวดแดชบอร์ด"
          tabs={groups.map((g) => ({ key: g.key, label: g.label, icon: g.icon }))}
          active={group?.key ?? ('' as GroupKey)}
          onChange={(k) => { const g = groups.find((x) => x.key === k)!; handleTabChange(lastView[g.key] ?? g.views[0].key); }} />
      )}
      {group && <SubSwitch id={`dash-${group.key}`} label={group.label} views={group.views} active={activeTab} onChange={handleTabChange} />}

      <AnimatePresence mode="wait" initial={false}>
      <motion.div key={activeTab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }} className="space-y-4 sm:space-y-5">
      {/* Tab content — each tab fetches its own data independently */}
      {activeTab === 'overview' && isTopAdmin && <OverviewTab dateRange={dateRange} prevRange={prevRange} branchId={branchId} userBranchIds={branchIds} onNavigate={handleTabChange} />}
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
    <div aria-hidden className="pointer-events-none absolute right-[4.5rem] top-5 h-11 w-11 sm:right-24 sm:top-8 sm:h-28 sm:w-28" style={{ perspective: 600 }}>
      <div className="dash-cube relative h-full w-full" style={{ transformStyle: 'preserve-3d' }}>
        {faces.map((f, i) => (
          <span key={i} className="absolute inset-0 rounded-2xl border border-white/40 bg-white/10 backdrop-blur-[1px]"
            style={{ transform: `${f} translateZ(var(--cube-half))` }} />
        ))}
      </div>
    </div>
  );
}
