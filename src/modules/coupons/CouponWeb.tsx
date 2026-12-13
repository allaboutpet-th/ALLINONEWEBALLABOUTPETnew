import { useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';

/**
 * เว็บคุมคูปอง (Voucher Ledger) — the coupon / discount / budget control app, opened inside the web app.
 * It is a self-contained page served from /voucher-ledger.html; its data stays in this browser (localStorage) and
 * the Excel files imported into it, nothing is sent to our database.
 */
export function CouponWeb() {
  const [ready, setReady] = useState(false);
  const src = `${import.meta.env.BASE_URL}voucher-ledger.html`;
  return (
    <div className="relative flex h-[calc(100dvh-210px)] min-h-[480px] flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700 lg:h-[calc(100dvh-150px)] lg:min-h-[520px]">
      <div className="flex items-center gap-2 border-b border-slate-300 bg-slate-50 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800">
        <span className="font-black">ระบบคุมคูปอง</span>
        <span className="hidden text-slate-500 sm:inline">ข้อมูลเก็บในเครื่องนี้ · นำเข้าไฟล์ Excel ในหน้านี้ได้เลย</span>
        <a href={src} target="_blank" rel="noopener" className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 font-bold text-slate-600 ring-1 ring-slate-300 hover:bg-white"><ExternalLink size={14} />เปิดเต็มจอ</a>
      </div>
      {!ready && <div className="absolute inset-x-0 top-12 flex items-center justify-center gap-2 py-10 text-slate-500"><Loader2 className="animate-spin" size={18} />กำลังเปิดระบบคุมคูปอง…</div>}
      <iframe title="ระบบคุมคูปอง" src={src} onLoad={() => setReady(true)} className="min-h-0 w-full flex-1 border-0" />
    </div>
  );
}
