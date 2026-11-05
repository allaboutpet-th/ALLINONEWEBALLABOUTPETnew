import { useState, useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, CalendarDays, CalendarRange, History as HistoryIcon, Settings2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { CheckInOut } from './components/CheckInOut';
import { LeaveOT } from './components/LeaveOT';
import { History } from './components/History';
import { OTApproval } from './components/OTApproval';
import { Timeline } from './components/Timeline';
import { AttendanceCalendar } from './components/AttendanceCalendar';
import { ShiftManagement } from './components/ShiftManagement';
import { HolidayManagement } from './components/HolidayManagement';
import { setHash } from '@/lib/hash';
import { WorkSchedule, MyLeaves } from '@/modules/schedule/WorkSchedule';
import { MyShiftCard } from '@/modules/schedule/MyShiftCard';

type TabKey = 'checkin' | 'schedule' | 'leaves' | 'leave_ot' | 'history' | 'ot_approval' | 'timeline' | 'calendar' | 'shifts' | 'holidays';
type GroupKey = 'checkin' | 'schedule' | 'records' | 'requests' | 'setup';
type View = { key: TabKey; label: string; managerOnly?: boolean };

// 9 screens folded into at most 5 main tabs; each tab holds its own small view switch.
const GROUPS: { key: GroupKey; label: string; icon: typeof Clock; managerOnly?: boolean; views: View[] }[] = [
  { key: 'checkin', label: 'เช็คอิน', icon: Clock, views: [{ key: 'checkin', label: 'เช็คอิน' }] },
  { key: 'schedule', label: 'ตารางงาน', icon: CalendarRange, views: [{ key: 'schedule', label: 'ตารางงาน' }] },
  {
    key: 'records', label: 'ประวัติ', icon: HistoryIcon, views: [
      { key: 'timeline', label: 'วันนี้ทั้งทีม', managerOnly: true },
      { key: 'history', label: 'รายการ' },
      { key: 'calendar', label: 'ปฏิทิน' },
      { key: 'leaves', label: 'การลา' },
    ],
  },
  {
    key: 'requests', label: 'ลา/OT', icon: CalendarDays, views: [
      { key: 'leave_ot', label: 'คำขอของฉัน' },
      { key: 'ot_approval', label: 'อนุมัติ OT', managerOnly: true },
    ],
  },
  {
    key: 'setup', label: 'ตั้งค่า', icon: Settings2, managerOnly: true, views: [
      { key: 'shifts', label: 'กะทำงาน', managerOnly: true },
      { key: 'holidays', label: 'วันหยุด', managerOnly: true },
    ],
  },
];

export function Attendance() {
  const { access } = useAuth();
  const isManager = access.attendance === 'full';
  const groups = useMemo(
    () => GROUPS.filter((g) => !g.managerOnly || isManager)
      .map((g) => ({ ...g, views: g.views.filter((v) => !v.managerOnly || isManager) })),
    [isManager],
  );
  const [activeTab, setActiveTab] = useState<TabKey>('checkin');
  // Remember the last view per main tab so switching back lands where you were.
  const [lastView, setLastView] = useState<Partial<Record<GroupKey, TabKey>>>({});

  useEffect(() => {
    const hash = window.location.hash.replace('#att-', '') as TabKey;
    if (groups.some((g) => g.views.some((v) => v.key === hash))) setActiveTab(hash);
  }, [groups]);

  if (access.attendance === 'none') return <NoAccess moduleName="เวลาทำงาน" />;

  const group = groups.find((g) => g.views.some((v) => v.key === activeTab)) ?? groups[0];

  const go = (key: TabKey) => {
    setActiveTab(key);
    setHash(`att-${key}`);
    const g = groups.find((x) => x.views.some((v) => v.key === key));
    if (g) setLastView((m) => ({ ...m, [g.key]: key }));
  };

  return (
    <div className="attendance-page space-y-3 sm:space-y-4">
      <nav aria-label="เมนูเวลาทำงาน" className="m-card sticky top-[calc(3.5rem+env(safe-area-inset-top)+0.5rem)] z-20 p-1.5 sm:p-2">
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }}>
          {groups.map((g) => {
            const on = g.key === group.key;
            return (
              <button
                key={g.key}
                onClick={() => go(lastView[g.key] ?? g.views[0].key)}
                aria-current={on ? 'page' : undefined}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[13px] font-semibold transition-colors sm:flex-row sm:gap-2 sm:text-sm ${on ? 'text-white' : 'text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink)]'}`}
              >
                {on && (
                  <motion.span
                    layoutId="att-tab-pill"
                    className="absolute inset-0 rounded-2xl shadow-[0_8px_18px_rgb(var(--brand-rgb)/.28)]"
                    style={{ background: 'var(--brand-grad)' }}
                    transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                  />
                )}
                <g.icon className="relative h-[18px] w-[18px]" />
                <span className="relative whitespace-nowrap">{g.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {group.views.length > 1 && (
        <div role="tablist" aria-label={group.label} className="mx-auto flex w-fit max-w-full gap-1 rounded-full bg-[var(--surface)] p-1 shadow-[inset_0_0_0_1px_var(--line)]">
          {group.views.map((v) => {
            const on = v.key === activeTab;
            return (
              <button
                key={v.key}
                role="tab"
                aria-selected={on}
                onClick={() => go(v.key)}
                className={`relative min-h-[40px] whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors ${on ? 'text-[var(--brand)]' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}
              >
                {on && (
                  <motion.span
                    layoutId={`att-view-${group.key}`}
                    className="absolute inset-0 rounded-full bg-[var(--brand-50)]"
                    transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                  />
                )}
                <span className="relative">{v.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* No perspective/transform left on this wrapper at rest: it would trap fixed-position modals. */}
      <div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, x: 16, scale: 0.985 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -16, scale: 0.985 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === 'checkin' && <MyShiftCard onOpenSchedule={() => go('schedule')}><CheckInOut onRecorded={() => {}} /></MyShiftCard>}
            {activeTab === 'schedule' && <WorkSchedule />}
            {activeTab === 'leaves' && <MyLeaves />}
            {activeTab === 'leave_ot' && <LeaveOT />}
            {activeTab === 'history' && <History />}
            {activeTab === 'calendar' && <AttendanceCalendar />}
            {activeTab === 'ot_approval' && isManager && <OTApproval />}
            {activeTab === 'timeline' && isManager && <Timeline />}
            {activeTab === 'shifts' && isManager && <ShiftManagement />}
            {activeTab === 'holidays' && isManager && <HolidayManagement />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
