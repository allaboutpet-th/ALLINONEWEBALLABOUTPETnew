import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { OrderBook } from './book/OrderBook';

/** บันทึกออเดอร์ / สรุปปัญหา: the shop's order workbook, laid out like the Excel file (sheet tabs at the bottom). */
export function OrderCenter() {
  const { access } = useAuth();
  if (access.order_center === 'none') return <NoAccess moduleName="บันทึกออเดอร์ / สรุปปัญหา" />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="shrink-0">
          <p className="text-sm text-[var(--ink-3)]">บันทึกออเดอร์ / สรุปปัญหา</p>
          <h2 className="text-[26px] font-extrabold leading-tight text-[var(--ink)] sm:text-[32px]">ศูนย์คัดแยกออเดอร์</h2>
        </div>
        {/* the month tab's day picker is put here (beside the title) */}
        <div id="ob-day-slot" className="w-full min-w-0 empty:hidden lg:w-auto lg:flex-1" />
      </div>
      <OrderBook />
    </div>
  );
}
