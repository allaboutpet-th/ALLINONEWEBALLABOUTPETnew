import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { ChatBook } from './chat/ChatBook';

/**
 * บริการลูกค้า: the chat workbook ("บันทึกเวลาตอบแชท"), laid out like the Excel file (sheet tabs at the bottom).
 * The older tools (returns, claims, complaints, follow-ups, reviews, partner bills) stay in ./components.
 */
export function CustomerService() {
  const { access } = useAuth();
  if (access.customer_service === 'none') return <NoAccess moduleName="บริการลูกค้า" />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="shrink-0">
          <p className="text-sm text-[var(--ink-3)]">บริการลูกค้า</p>
          <h2 className="text-[26px] font-extrabold leading-tight text-[var(--ink)] sm:text-[32px]">บันทึกเวลาตอบแชท</h2>
        </div>
        {/* the month tab's day picker is put here (beside the title) */}
        <div id="cb-day-slot" className="w-full min-w-0 empty:hidden lg:w-auto lg:flex-1" />
      </div>
      <ChatBook />
    </div>
  );
}
