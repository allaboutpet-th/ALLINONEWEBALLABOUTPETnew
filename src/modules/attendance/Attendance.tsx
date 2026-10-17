import { useState, useEffect } from 'react';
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
    window.location.hash = `att-${key}`;
  };

  return (
    <div className="attendance-page space-y-5 sm:space-y-6">
      <div className="flex items-start gap-3 border-b border-surface-100 pb-4 sm:items-center sm:justify-between sm:pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-900 text-primary-50 shadow-primary-btn">
            <Clock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="label-mono">เวลาทำงาน / WORKSPACE</p>
            <h2 className="section-heading truncate">
              <span className="font-display">เวลาการทำงาน</span>
            </h2>
          </div>
        </div>
        <div className="hidden rounded-pill bg-success-50 px-3 py-1.5 text-xs font-medium text-success-700 sm:block">
          ระบบพร้อมใช้งาน
        </div>
      </div>

      <div className="border-b border-surface-200 bg-transparent pb-1 sm:rounded-2xl sm:border sm:border-surface-100 sm:bg-surface-soft/60 sm:p-2">
        {(['บันทึกเวลา', 'จัดการ'] as TabGroup[]).map((group, groupIndex) => {
          const groupTabs = visibleTabs.filter((tab) => tab.group === group);
          if (groupTabs.length === 0) return null;
          return (
            <div key={group} className={`flex flex-col gap-1.5 sm:flex-row sm:items-center ${groupIndex > 0 ? 'mt-1.5 border-t border-surface-200 pt-1.5 dark:border-surface-700' : ''}`}>
              <div className="flex shrink-0 items-center gap-2 px-2 sm:w-[92px]">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-surface-400">{group}</p>
                <span className="font-mono text-[10px] text-surface-400 sm:hidden">{groupTabs.length}</span>
              </div>
              <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto pb-0.5">
                {groupTabs.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      onClick={() => handleTabChange(tab.key)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`group relative flex min-w-[92px] shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] font-medium transition sm:min-w-0 sm:px-2.5 sm:text-xs ${
                        isActive
                          ? 'bg-primary-900 text-primary-50 shadow-primary-btn'
                          : 'text-surface-600 hover:bg-white hover:text-primary-900 hover:shadow-sm dark:text-surface-400 dark:hover:bg-surface-800 dark:hover:text-primary-50'
                      }`}
                    >
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition sm:h-6 sm:w-6 ${isActive ? 'bg-white/10 text-accent-300' : 'bg-surface-100 text-surface-400 group-hover:bg-primary-50 group-hover:text-accent-600 dark:bg-surface-700'}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1 whitespace-nowrap">{tab.label}</span>
                      {isActive && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-300 shadow-[0_0_0_3px_rgba(197,115,142,0.18)]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {activeTab === 'checkin' && <CheckInOut onRecorded={() => {}} />}
      {activeTab === 'leave_ot' && <LeaveOT />}
      {activeTab === 'history' && <History />}
      {activeTab === 'ot_approval' && isManager && <OTApproval />}
      {activeTab === 'timeline' && isManager && <Timeline />}
      {activeTab === 'calendar' && (isPrivileged || attAccess !== 'none') && <AttendanceCalendar />}
      {activeTab === 'shifts' && isManager && <ShiftManagement />}
      {activeTab === 'holidays' && isManager && <HolidayManagement />}
    </div>
  );
}
