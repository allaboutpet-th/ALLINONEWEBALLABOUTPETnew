import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, CalendarDays, History as HistoryIcon, GanttChart, Calendar, CheckSquare, CalendarHeart } from 'lucide-react';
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

type TabKey = 'checkin' | 'leave_ot' | 'history' | 'ot_approval' | 'timeline' | 'calendar' | 'shifts' | 'holidays';
type TabGroup = 'บันทึกเวลา' | 'จัดการ';

const TABS: { key: TabKey; label: string; icon: typeof Clock; group: TabGroup; managerOnly?: boolean }[] = [
  { key: 'checkin', label: 'เช็คอิน', icon: Clock, group: 'บันทึกเวลา' },
  { key: 'leave_ot', label: 'ลา/OT', icon: CalendarDays, group: 'บันทึกเวลา' },
  { key: 'history', label: 'ประวัติ', icon: HistoryIcon, group: 'บันทึกเวลา' },
  { key: 'ot_approval', label: 'อนุมัติ OT', icon: CheckSquare, group: 'จัดการ', managerOnly: true },
  { key: 'timeline', label: 'ไทม์ไลน์', icon: GanttChart, group: 'จัดการ', managerOnly: true },
  { key: 'calendar', label: 'ปฏิทินกะ', icon: Calendar, group: 'จัดการ' },
  { key: 'shifts', label: 'จัดการกะ', icon: Clock, group: 'จัดการ', managerOnly: true },
  { key: 'holidays', label: 'วันหยุด', icon: CalendarHeart, group: 'จัดการ', managerOnly: true },
];

export function Attendance() {
  const { access, hasRole } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('checkin');

  const attAccess = access.attendance;
  const isManager = attAccess === 'full';
  const isPrivileged = isManager || hasRole(['owner', 'super_admin']);
  const visibleTabs = TABS.filter((t) => !t.managerOnly || isManager);

  useEffect(() => {
    const hash = window.location.hash.replace('#att-', '') as TabKey;
    if (hash && visibleTabs.some((t) => t.key === hash)) setActiveTab(hash);
  }, [visibleTabs]);

  if (attAccess === 'none') return <NoAccess moduleName="เวลาทำงาน" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`att-${key}`);
  };

  const current = visibleTabs.find((t) => t.key === activeTab);

  return (
    <div className="attendance-page space-y-4 sm:space-y-5">
      {/* Tab bar: one scrollable rail on phones, two labelled groups side by side on wide screens */}
      <nav aria-label="เมนูเวลาทำงาน" className="m-card sticky top-[calc(3.5rem+env(safe-area-inset-top)+0.5rem)] z-20 p-1.5 sm:p-2">
        <div className="no-scrollbar flex gap-1 overflow-x-auto lg:gap-2">
          {(['บันทึกเวลา', 'จัดการ'] as TabGroup[]).map((group, gi) => {
            const groupTabs = visibleTabs.filter((tab) => tab.group === group);
            if (groupTabs.length === 0) return null;
            return (
              <div key={group} className={`flex shrink-0 items-center gap-1 ${gi > 0 ? 'ml-1 border-l border-[var(--line)] pl-2 lg:ml-2 lg:pl-3' : ''}`}>
                <span className="hidden px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)] lg:inline">{group}</span>
                {groupTabs.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      onClick={() => handleTabChange(tab.key)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative flex min-h-[44px] shrink-0 items-center gap-2 rounded-2xl px-3.5 text-sm font-semibold transition-colors ${
                        isActive ? 'text-white' : 'text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="att-tab-pill"
                          className="absolute inset-0 rounded-2xl shadow-[0_8px_18px_rgb(var(--brand-rgb)/.28)]"
                          style={{ background: 'var(--brand-grad)' }}
                          transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                        />
                      )}
                      <Icon className="relative h-[18px] w-[18px]" />
                      <span className="relative whitespace-nowrap">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </nav>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          aria-label={current?.label}
        >
      {activeTab === 'checkin' && <CheckInOut onRecorded={() => {}} />}
      {activeTab === 'leave_ot' && <LeaveOT />}
      {activeTab === 'history' && <History />}
      {activeTab === 'ot_approval' && isManager && <OTApproval />}
      {activeTab === 'timeline' && isManager && <Timeline />}
      {activeTab === 'calendar' && (isPrivileged || attAccess !== 'none') && <AttendanceCalendar />}
      {activeTab === 'shifts' && isManager && <ShiftManagement />}
      {activeTab === 'holidays' && isManager && <HolidayManagement />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
