import { History, CalendarDays, ChevronRight } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { useNav } from '@/components/mobile/Layout';
import { CheckInOut } from '@/modules/attendance/components/CheckInOut';
import { setHash } from '@/lib/hash';

export function CheckInPage() {
  const { access } = useAuth();
  const { go } = useNav();
  if (access.attendance === 'none') return <NoAccess moduleName="เวลาทำงาน" />;

  const open = (tab: string) => {
    setHash(`att-${tab}`);
    go('attendance');
  };

  return (
    <div className="space-y-4 px-4 pt-4 safe-top">
      <h1 className="px-1 text-[26px] font-bold text-[var(--ink)]">เช็คอิน</h1>
      <CheckInOut onRecorded={() => navigator.vibrate?.(40)} />
      <div className="m-card divide-y divide-[var(--line)] px-4">
        {[
          { tab: 'history', label: 'ประวัติเช็คอิน', icon: History },
          { tab: 'leave_ot', label: 'ลา / OT', icon: CalendarDays },
        ].map((r) => (
          <button key={r.tab} onClick={() => open(r.tab)} className="flex min-h-[60px] w-full items-center gap-3 active:opacity-60">
            <r.icon size={22} className="text-[var(--brand)]" />
            <span className="flex-1 text-left text-[16px] text-[var(--ink)]">{r.label}</span>
            <ChevronRight size={20} className="text-[var(--ink-3)]" />
          </button>
        ))}
      </div>
    </div>
  );
}
