import { LogoPlaceholder } from '@/components/ui';

export function PendingApprovalScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-soft px-4">
      <div className="w-full max-w-sm animate-fade-in-up text-center">
        <div className="mb-6 flex justify-center">
          <LogoPlaceholder size={64} />
        </div>
        <div className="card-surface p-8">
          <h1 className="font-display text-xl text-primary-900">รอการอนุมัติ</h1>
          <p className="mt-3 text-sm text-surface-500">
            บัญชีของคุณสร้างเรียบร้อยแล้ว แต่ยังไม่ได้รับการกำหนดบทบาท
            กรุณารอให้ผู้ดูแลระบบอนุมัติและกำหนดสิทธิ์ให้ก่อนเริ่มใช้งาน
          </p>
          <p className="mt-4 font-mono text-xs text-surface-400">
            หากมีคำถาม ติดต่อผู้ดูแลระบบของสาขา
          </p>
        </div>
      </div>
    </div>
  );
}
