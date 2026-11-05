import { motion } from 'framer-motion';
import { History, CalendarDays, ChevronRight } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { useNav } from '@/components/mobile/Layout';
import { CheckInOut } from '@/modules/attendance/components/CheckInOut';
import { MyShiftCard } from '@/modules/schedule/MyShiftCard';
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
      <MyShiftCard onOpenSchedule={() => open('schedule')}>
        <CheckInOut onRecorded={() => navigator.vibrate?.(40)} />
      </MyShiftCard>
      <div className="grid grid-cols-2 gap-3 [perspective:800px]">
        {[
          { tab: 'history', label: 'ประวัติเช็คอิน', sub: 'ย้อนหลัง และการลาของฉัน', icon: History },
          { tab: 'leave_ot', label: 'ลา / OT', sub: 'ยื่นคำขอและดูสถานะ', icon: CalendarDays },
        ].map((r, i) => (
          <motion.button
            key={r.tab}
            onClick={() => open(r.tab)}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 * i, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            whileTap={{ scale: 0.96, rotateX: 8 }}
            className="m-card flex min-h-[112px] flex-col items-start justify-between p-4 text-left"
          >
            <span className="grid h-11 w-11 place-items-center rounded-2xl text-white shadow-[0_8px_18px_rgb(var(--brand-rgb)/.28)]" style={{ background: 'var(--brand-grad)' }}>
              <r.icon size={22} />
            </span>
            <span className="mt-3 w-full">
              <span className="flex items-center justify-between text-[16px] font-bold text-[var(--ink)]">
                {r.label}
                <ChevronRight size={18} className="text-[var(--ink-3)]" />
              </span>
              <span className="block text-xs text-[var(--ink-3)]">{r.sub}</span>
            </span>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
