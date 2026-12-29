import { useState } from 'react';
import { Copy, ExternalLink, TriangleAlert } from 'lucide-react';
import { NEG_SQL } from './scanDb';
import { SUPABASE_URL } from '@/lib/supabase';

const ref = SUPABASE_URL.match(/https:\/\/([^.]+)\./)?.[1];

/** One-time fix when the database still refuses negative stock: copy the SQL, run it in Supabase. */
export function NegCallout({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2 rounded-2xl bg-amber-500/10 p-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-500/30 dark:text-amber-100">
      <p className="flex items-start gap-2 font-semibold"><TriangleAlert size={18} className="mt-0.5 shrink-0" />ฐานข้อมูลยังไม่เปิดให้สต๊อกติดลบ (ทำครั้งเดียว)</p>
      <p>ให้เจ้าของระบบ: กดคัดลอกโค้ด → เปิด Supabase SQL Editor → วาง → กด Run แล้วยิงใหม่ได้เลย</p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => { navigator.clipboard?.writeText(NEG_SQL).then(() => setCopied(true)).catch(() => {}); }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-600 px-3 font-semibold text-white"><Copy size={15} />{copied ? 'คัดลอกแล้ว' : 'คัดลอกโค้ด SQL'}</button>
        {ref && <a href={`https://supabase.com/dashboard/project/${ref}/sql/new`} target="_blank" rel="noreferrer"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/70 px-3 font-semibold text-amber-900 ring-1 ring-inset ring-amber-500/40 dark:bg-white/10 dark:text-amber-100"><ExternalLink size={15} />เปิด SQL Editor</a>}
        <button onClick={onClose} className="min-h-[40px] rounded-xl px-3 font-semibold">ปิด</button>
      </div>
    </div>
  );
}
