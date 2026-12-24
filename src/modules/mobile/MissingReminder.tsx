import { useState } from 'react';
import { BellRing, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMissingRecords } from '@/lib/missingRecords';
import { useNav } from '@/components/mobile/Layout';

const thDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' });

const Chip = ({ ok, okText, badText }: { ok: boolean; okText: string; badText: string }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${ok ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/15 text-red-700 dark:text-red-300'}`}>{ok ? '✓ ' : '✗ '}{ok ? okText : badText}</span>
);

/** Reminder card: days without a sales record or POS file. Shown on the home page and the sales page. */
export function MissingReminder() {
  const nowYm = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
  const [ym, setYm] = useState(nowYm);
  const { items, markClosed } = useMissingRecords(ym);
  const shift = (n: number) => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); setYm(d.toISOString().slice(0, 7)); };
  const monthName = new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const { go } = useNav();
  return (
    <section className="m-card border-l-4 border-[var(--danger)] p-4" aria-label="วันที่ยังไม่ได้บันทึก">
      <p className="flex items-center gap-2 text-[15px] font-bold text-[var(--ink)]"><BellRing size={18} className="text-[var(--danger)]" />{items.length ? `ยังไม่ได้บันทึก ${items.length} รายการ` : 'บันทึกครบแล้ว'}</p>
      <div className="mt-2 flex items-center justify-between rounded-xl bg-[var(--bg)] px-1">
        <button aria-label="เดือนก่อนหน้า" onClick={() => shift(-1)} className="grid h-9 w-9 place-items-center text-[var(--ink-2)]"><ChevronLeft size={18} /></button>
        <span className="text-sm font-bold text-[var(--ink)]">{monthName}</span>
        <button aria-label="เดือนถัดไป" disabled={ym >= nowYm} onClick={() => shift(1)} className="grid h-9 w-9 place-items-center text-[var(--ink-2)] disabled:opacity-30"><ChevronRight size={18} /></button>
      </div>
      {!items.length && <p className="mt-2 text-sm text-[var(--ink-3)]">เดือนนี้ไม่มีวันที่ขาดยอดขายหรือไฟล์ POS</p>}
      <div className="mt-2 max-h-[340px] space-y-2 overflow-y-auto">
        {items.map((m) => (
          <div key={`${m.branchId}|${m.date}`} className="flex items-center gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
            <button className="min-w-0 flex-1 text-left" onClick={() => go('sales')}>
              <span className="block text-[15px] font-bold text-[var(--ink)]">{thDate(m.date)} · {m.branchName}</span>
              <span className="mt-1 flex flex-wrap gap-1.5">
                <Chip ok={!m.sales} okText="บันทึกยอดขายแล้ว" badText="ยังไม่ได้บันทึกยอดขาย" />
                <Chip ok={!m.pos} okText="อัปไฟล์ POS แล้ว" badText="ยังไม่ได้อัปไฟล์ POS" />
              </span>
            </button>
            <button onClick={() => void markClosed(m)} className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--ink-3)] ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--surface)]" title="วันนี้ร้านหยุด ไม่ต้องบันทึก">ร้านหยุด</button>
          </div>
        ))}
      </div>
    </section>
  );
}
